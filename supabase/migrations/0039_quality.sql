-- 0039: قسم الجودة وطلبات الفحص
--
-- A site engineer raises an inspection request (عنوان، العنصر أو الموقع، وصف،
-- ملفات), a consultant reviews it and answers with a decision, and the request
-- keeps every version of every file and every state change with a name and a
-- time.
--
-- Two things make this a section of its own rather than another screen of the
-- takeoff:
--   * a **consultant** is a role, not a member: he is invited to a project by
--     email, he sees only the projects he was invited to, and every money and
--     quantity surface in the app (takeoff sections, lines, reports, warehouse,
--     cost, certificates, variations) stays closed to him because all of them
--     are gated on the owner or the manager, and he is neither;
--   * a request is a record, not a message: files are never replaced, a new
--     round is a new version, and `qc_events` holds the audit trail the report
--     prints.

-- --------------------------------------------------------------- the role
alter table public.memberships drop constraint if exists memberships_role_check;
alter table public.memberships
    add constraint memberships_role_check
    check (role in ('owner', 'manager', 'member', 'consultant'));

-- --------------------------------------------------------------- helpers
-- A consultant is a member of the company on paper and nothing more: he is not
-- one of the people who run the work. Every read path that used to say "anybody
-- in the company" — the warehouse, the reports, the cost rows, the certificates,
-- the variations, the audit log — went through this one function, so narrowing it
-- here closes all of them at once and leaves the consultant with the quality
-- section, which asks its own question (`qc_can_read`). A disabled membership is
-- not a membership either.
create or replace function public.is_org_member(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.memberships m
        where m.org_id = p_org
          and m.user_id = auth.uid()
          and m.disabled_at is null
          and m.role <> 'consultant'
    );
$$;

revoke all on function public.is_org_member(uuid) from anon;
grant execute on function public.is_org_member(uuid) to authenticated;

create or replace function public.is_org_consultant(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.memberships m
        where m.org_id = p_org
          and m.user_id = auth.uid()
          and m.role = 'consultant'
          and m.disabled_at is null
    );
$$;

create or replace function public.qc_project_org(p_project uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
    select p.org_id from public.projects p
    where p.id = p_project and p.deleted_at is null;
$$;

-- who may raise and answer requests on the engineer's side: the project's own
-- author, a manager, and the owner of the company
create or replace function public.qc_engineer(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.projects p
        where p.id = p_project
          and p.deleted_at is null
          and (p.owner_id = auth.uid() or public.is_org_manager(p.org_id))
    );
$$;

-- ------------------------------------------------- consultants on a project
create table if not exists public.project_consultants (
    id             uuid primary key default gen_random_uuid(),
    org_id         uuid not null references public.organisations (id) on delete cascade,
    project_id     uuid not null references public.projects (id) on delete cascade,
    email          text not null,
    user_id        uuid references auth.users (id) on delete set null,
    added_by       uuid references auth.users (id) on delete set null,
    added_by_name  text,
    created_at     timestamptz not null default now()
);

create unique index if not exists project_consultants_email_uidx
    on public.project_consultants (project_id, lower(email));
create index if not exists project_consultants_user_idx
    on public.project_consultants (user_id);
create index if not exists project_consultants_project_idx
    on public.project_consultants (project_id, created_at);

alter table public.project_consultants enable row level security;

drop policy if exists project_consultants_select on public.project_consultants;
create policy project_consultants_select on public.project_consultants
    for select to authenticated
    using (user_id = auth.uid() or public.qc_engineer(project_id));

-- a consultant on a project: the row is the permission, and it is claimed by
-- the account whose email matches the invitation
create or replace function public.is_project_consultant(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from public.project_consultants c
        where c.project_id = p_project and c.user_id = auth.uid()
    );
$$;

create or replace function public.qc_can_read(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select public.qc_engineer(p_project) or public.is_project_consultant(p_project);
$$;

-- a person's name as every screen and every report prints it: the profile's
-- full name, the account's address only when there is no name
create or replace function public.qc_name(p_user uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(
        nullif(btrim(p.full_name), ''),
        (select u.email from auth.users u where u.id = p_user),
        ''
    )
    from public.profiles p
    where p.id = p_user;
$$;

revoke all on function public.is_org_consultant(uuid) from anon;
revoke all on function public.qc_project_org(uuid) from anon;
revoke all on function public.is_project_consultant(uuid) from anon;
revoke all on function public.qc_engineer(uuid) from anon;
revoke all on function public.qc_can_read(uuid) from anon;
revoke all on function public.qc_name(uuid) from anon;
grant execute on function public.is_org_consultant(uuid) to authenticated;
grant execute on function public.qc_project_org(uuid) to authenticated;
grant execute on function public.is_project_consultant(uuid) to authenticated;
grant execute on function public.qc_engineer(uuid) to authenticated;
grant execute on function public.qc_can_read(uuid) to authenticated;
grant execute on function public.qc_name(uuid) to authenticated;

-- ------------------------------------------------------------ the requests
create table if not exists public.qc_requests (
    id                   uuid primary key default gen_random_uuid(),
    org_id               uuid not null references public.organisations (id) on delete cascade,
    project_id           uuid not null references public.projects (id) on delete cascade,
    seq                  integer not null,
    title                text not null,
    element              text,
    description          text,
    -- ملاحظات المهندس: خانة قائمة بذاتها، مش جزء من الوصف
    notes                text,
    -- new: عند المهندس لسه، review: تحت الفحص، needs_edit: رجع بملاحظات،
    -- accepted / rejected: القرار، closed: الاستشاري قفله
    status               text not null default 'new'
                         check (status in ('new', 'review', 'needs_edit', 'accepted', 'rejected', 'closed')),
    version              integer not null default 1,
    created_by           uuid not null references auth.users (id) on delete cascade,
    created_by_name      text,
    created_at           timestamptz not null default now(),
    updated_at           timestamptz not null default now(),
    last_decision        text check (last_decision in ('accept', 'accept_notes', 'reject')),
    last_decision_note   text,
    last_decision_by     uuid references auth.users (id) on delete set null,
    last_decision_by_name text,
    last_decision_at     timestamptz,
    closed_by            uuid references auth.users (id) on delete set null,
    closed_by_name       text,
    closed_at            timestamptz,
    closed_reason        text,
    constraint qc_requests_title_not_blank check (length(btrim(title)) > 0)
);

create unique index if not exists qc_requests_seq_uidx on public.qc_requests (project_id, seq);
create index if not exists qc_requests_project_idx on public.qc_requests (project_id, created_at desc);
create index if not exists qc_requests_status_idx on public.qc_requests (org_id, status, created_at desc);

drop trigger if exists qc_requests_touch on public.qc_requests;
create trigger qc_requests_touch before update on public.qc_requests
    for each row execute function public.touch_updated_at();

-- ------------------------------------------------------------------- files
-- One row per uploaded object. A version is a round: the engineer's files of
-- round 1, the consultant's answer to them, the engineer's corrected files of
-- round 2. Nothing is ever replaced or deleted.
create table if not exists public.qc_files (
    id               uuid primary key default gen_random_uuid(),
    org_id           uuid not null references public.organisations (id) on delete cascade,
    request_id       uuid not null references public.qc_requests (id) on delete cascade,
    version          integer not null,
    side             text not null check (side in ('engineer', 'consultant')),
    path             text not null,
    thumb_path       text,
    file_name        text not null,
    mime_type        text not null,
    byte_size        integer,
    uploaded_by      uuid not null references auth.users (id) on delete cascade,
    uploaded_by_name text,
    created_at       timestamptz not null default now()
);

create index if not exists qc_files_request_idx on public.qc_files (request_id, version, created_at);

-- -------------------------------------------------------- the audit trail
-- Every state change, every upload and every decision, with a name and a time.
-- request_id is null on the project-level rows (a consultant added or removed).
create table if not exists public.qc_events (
    id          uuid primary key default gen_random_uuid(),
    org_id      uuid not null references public.organisations (id) on delete cascade,
    project_id  uuid not null references public.projects (id) on delete cascade,
    request_id  uuid references public.qc_requests (id) on delete cascade,
    kind        text not null,
    status_from text,
    status_to   text,
    note        text,
    actor       uuid references auth.users (id) on delete set null,
    actor_name  text,
    actor_role  text,
    created_at  timestamptz not null default now()
);

create index if not exists qc_events_request_idx on public.qc_events (request_id, created_at);
create index if not exists qc_events_project_idx on public.qc_events (project_id, created_at desc);

-- ---------------------------------------------------------- notifications
create table if not exists public.qc_notifications (
    id          uuid primary key default gen_random_uuid(),
    org_id      uuid not null references public.organisations (id) on delete cascade,
    user_id     uuid not null references auth.users (id) on delete cascade,
    project_id  uuid references public.projects (id) on delete cascade,
    request_id  uuid references public.qc_requests (id) on delete cascade,
    kind        text not null,
    title       text not null,
    body        text,
    created_at  timestamptz not null default now(),
    read_at     timestamptz
);

create index if not exists qc_notifications_user_idx on public.qc_notifications (user_id, created_at desc);

-- --------------------------------------------------------------------- RLS
alter table public.qc_requests enable row level security;
alter table public.qc_files enable row level security;
alter table public.qc_events enable row level security;
alter table public.qc_notifications enable row level security;

drop policy if exists qc_requests_select on public.qc_requests;
create policy qc_requests_select on public.qc_requests
    for select to authenticated using (public.qc_can_read(project_id));

drop policy if exists qc_files_select on public.qc_files;
create policy qc_files_select on public.qc_files
    for select to authenticated
    using (exists (
        select 1 from public.qc_requests r
        where r.id = request_id and public.qc_can_read(r.project_id)
    ));

drop policy if exists qc_events_select on public.qc_events;
create policy qc_events_select on public.qc_events
    for select to authenticated using (public.qc_can_read(project_id));

drop policy if exists qc_notifications_select on public.qc_notifications;
create policy qc_notifications_select on public.qc_notifications
    for select to authenticated using (user_id = auth.uid());

drop policy if exists qc_notifications_read on public.qc_notifications;
create policy qc_notifications_read on public.qc_notifications
    for update to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

-- every write goes through a function below: the browser never inserts a row
-- that claims a state the workflow did not reach
revoke insert, update, delete, truncate on public.project_consultants from authenticated, anon;
revoke insert, update, delete, truncate on public.qc_requests from authenticated, anon;
revoke insert, update, delete, truncate on public.qc_files from authenticated, anon;
revoke insert, update, delete, truncate on public.qc_events from authenticated, anon;
revoke insert, update, delete, truncate on public.qc_notifications from authenticated, anon;
grant select on public.project_consultants to authenticated;
grant select on public.qc_requests to authenticated;
grant select on public.qc_files to authenticated;
grant select on public.qc_events to authenticated;
grant select, update on public.qc_notifications to authenticated;

-- the consultant sees the projects he was invited to, and nothing else of the
-- company's work
drop policy if exists projects_select_consultant on public.projects;
create policy projects_select_consultant on public.projects
    for select to authenticated
    using (public.is_project_consultant(id));

-- a consultant is not a member who writes takeoffs: he cannot create a project
drop policy if exists projects_insert_own on public.projects;
create policy projects_insert_own on public.projects
    for insert to authenticated
    with check (
        owner_id = auth.uid()
        and not exists (
            select 1 from public.memberships m
            where m.user_id = auth.uid() and m.role = 'consultant' and m.disabled_at is null
        )
    );

-- ------------------------------------------------------------------ bucket
insert into storage.buckets (id, name, public)
values ('qc-files', 'qc-files', false)
on conflict (id) do nothing;

-- the path is organisation / project / request / file, so the policy can read
-- the project out of the object's name and ask the same question the tables ask
create or replace function public.qc_path_project(p_name text)
returns uuid
language plpgsql
stable
as $$
declare
    v_part text;
begin
    v_part := (storage.foldername(p_name))[2];
    if v_part is null or v_part !~ '^[0-9a-fA-F-]{36}$' then
        return null;
    end if;
    return v_part::uuid;
exception when others then
    return null;
end;
$$;

grant execute on function public.qc_path_project(text) to authenticated;

drop policy if exists qc_files_read on storage.objects;
create policy qc_files_read on storage.objects
    for select to authenticated
    using (bucket_id = 'qc-files' and public.qc_can_read(public.qc_path_project(name)));

drop policy if exists qc_files_write on storage.objects;
create policy qc_files_write on storage.objects
    for insert to authenticated
    with check (bucket_id = 'qc-files' and public.qc_can_read(public.qc_path_project(name)));

drop policy if exists qc_files_delete on storage.objects;
create policy qc_files_delete on storage.objects
    for delete to authenticated
    using (
        bucket_id = 'qc-files'
        and public.is_org_manager(((storage.foldername(name))[1])::uuid)
    );

-- --------------------------------------------------------------- notifying
create or replace function public.qc_notify(
    p_org uuid,
    p_user uuid,
    p_project uuid,
    p_request uuid,
    p_kind text,
    p_title text,
    p_body text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if p_user is null then
        return;
    end if;
    insert into public.qc_notifications (org_id, user_id, project_id, request_id, kind, title, body)
    values (p_org, p_user, p_project, p_request, p_kind, p_title, p_body);
end;
$$;

revoke all on function public.qc_notify(uuid, uuid, uuid, uuid, text, text, text) from anon, authenticated;

-- the consultant's side of the news: a new request, or a corrected one back
create or replace function public.qc_notify_consultants(p_request public.qc_requests, p_kind text, p_title text, p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_row record;
begin
    for v_row in
        select distinct c.user_id
        from public.project_consultants c
        where c.project_id = p_request.project_id and c.user_id is not null
    loop
        perform public.qc_notify(p_request.org_id, v_row.user_id, p_request.project_id, p_request.id, p_kind, p_title, p_body);
    end loop;
end;
$$;

revoke all on function public.qc_notify_consultants(public.qc_requests, text, text, text) from anon, authenticated;

-- the engineer and the project's owner hear the consultant's answer; one row
-- per person, never a duplicate when the engineer is the owner
create or replace function public.qc_notify_engineers(p_request public.qc_requests, p_kind text, p_title text, p_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_owner uuid;
begin
    select p.owner_id into v_owner from public.projects p where p.id = p_request.project_id;
    perform public.qc_notify(p_request.org_id, p_request.created_by, p_request.project_id, p_request.id, p_kind, p_title, p_body);
    if v_owner is not null and v_owner <> p_request.created_by then
        perform public.qc_notify(p_request.org_id, v_owner, p_request.project_id, p_request.id, p_kind, p_title, p_body);
    end if;
end;
$$;

revoke all on function public.qc_notify_engineers(public.qc_requests, text, text, text) from anon, authenticated;

create or replace function public.qc_event(
    p_request public.qc_requests,
    p_kind text,
    p_status_from text,
    p_status_to text,
    p_note text,
    p_role text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.qc_events
        (org_id, project_id, request_id, kind, status_from, status_to, note, actor, actor_name, actor_role)
    values
        (p_request.org_id, p_request.project_id, p_request.id, p_kind, p_status_from, p_status_to, p_note,
         auth.uid(), public.qc_name(auth.uid()), p_role);
end;
$$;

revoke all on function public.qc_event(public.qc_requests, text, text, text, text, text) from anon, authenticated;

-- ------------------------------------------------------ the engineer's side
create or replace function public.qc_create_request(
    p_project uuid,
    p_title text,
    p_element text default null,
    p_description text default null,
    p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
    v_seq integer;
    v_request public.qc_requests;
begin
    if auth.uid() is null then
        raise exception 'الجلسة انتهت. سجّل الدخول تاني.' using errcode = '28000';
    end if;
    if public.qc_project_org(p_project) is null then
        raise exception 'المشروع مش موجود.' using errcode = '22023';
    end if;
    if not public.qc_engineer(p_project) then
        raise exception 'مش مسموح لك تفتح طلب فحص على المشروع ده.' using errcode = '42501';
    end if;
    if coalesce(btrim(p_title), '') = '' then
        raise exception 'اكتب عنوان الطلب.' using errcode = '22023';
    end if;
    v_org := public.qc_project_org(p_project);
    select coalesce(max(seq), 0) + 1 into v_seq from public.qc_requests where project_id = p_project;
    insert into public.qc_requests (org_id, project_id, seq, title, element, description, notes, status, created_by, created_by_name)
    values (v_org, p_project, v_seq, btrim(p_title), nullif(btrim(coalesce(p_element, '')), ''),
            nullif(btrim(coalesce(p_description, '')), ''), nullif(btrim(coalesce(p_notes, '')), ''),
            'new', auth.uid(), public.qc_name(auth.uid()))
    returning * into v_request;
    perform public.qc_event(v_request, 'created', null, 'new', v_request.title, 'engineer');
    if v_request.notes is not null then
        perform public.qc_event(v_request, 'notes', null, 'new', v_request.notes, 'engineer');
    end if;
    return jsonb_build_object('id', v_request.id, 'seq', v_request.seq);
end;
$$;

create or replace function public.qc_update_request(
    p_request uuid,
    p_title text,
    p_element text default null,
    p_description text default null,
    p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_row public.qc_requests;
begin
    select * into v_row from public.qc_requests where id = p_request;
    if v_row.id is null then
        raise exception 'الطلب مش موجود.' using errcode = '22023';
    end if;
    if not public.qc_engineer(v_row.project_id) then
        raise exception 'مش مسموح لك تعدّل الطلب ده.' using errcode = '42501';
    end if;
    if v_row.status not in ('new', 'needs_edit') then
        raise exception 'الطلب خرج من إيد المهندس خلاص، مش هينفع يتعدّل.' using errcode = '22023';
    end if;
    if coalesce(btrim(p_title), '') = '' then
        raise exception 'اكتب عنوان الطلب.' using errcode = '22023';
    end if;
    update public.qc_requests
       set title = btrim(p_title),
           element = nullif(btrim(coalesce(p_element, '')), ''),
           description = nullif(btrim(coalesce(p_description, '')), ''),
           notes = nullif(btrim(coalesce(p_notes, '')), '')
     where id = p_request;
    if nullif(btrim(coalesce(p_notes, '')), '') is distinct from v_row.notes then
        perform public.qc_event(v_row, 'notes', v_row.status, v_row.status,
            nullif(btrim(coalesce(p_notes, '')), ''), 'engineer');
    end if;
    return jsonb_build_object('ok', true);
end;
$$;

-- The browser uploads the object first (it holds the bytes), then records it
-- here. The path has to sit under this request's own folder, and the side is
-- decided by who is uploading, not by what the browser says.
create or replace function public.qc_attach_files(p_request uuid, p_files jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_row public.qc_requests;
    v_item jsonb;
    v_side text;
    v_version integer;
    v_prefix text;
    v_count integer := 0;
begin
    select * into v_row from public.qc_requests where id = p_request;
    if v_row.id is null then
        raise exception 'الطلب مش موجود.' using errcode = '22023';
    end if;
    if v_row.status = 'closed' then
        raise exception 'الطلب مقفول، مفيش رفع عليه تاني.' using errcode = '22023';
    end if;
    if public.is_project_consultant(v_row.project_id) then
        v_side := 'consultant';
        if v_row.status <> 'review' then
            raise exception 'الطلب مش تحت الفحص دلوقتي، مفيش رفع عليه.' using errcode = '22023';
        end if;
        v_version := v_row.version;
    elsif public.qc_engineer(v_row.project_id) then
        v_side := 'engineer';
        if v_row.status not in ('new', 'needs_edit') then
            raise exception 'الطلب مش في إيد المهندس دلوقتي، مفيش رفع عليه.' using errcode = '22023';
        end if;
        -- files added after a «مقبول بملاحظات» belong to the next round
        v_version := case when v_row.status = 'needs_edit' then v_row.version + 1 else v_row.version end;
    else
        raise exception 'مش مسموح لك ترفع على الطلب ده.' using errcode = '42501';
    end if;

    v_prefix := v_row.org_id::text || '/' || v_row.project_id::text || '/' || v_row.id::text || '/';
    for v_item in select * from jsonb_array_elements(coalesce(p_files, '[]'::jsonb))
    loop
        if coalesce(v_item ->> 'path', '') = '' or left(v_item ->> 'path', length(v_prefix)) <> v_prefix then
            raise exception 'مسار الملف لازم يكون جوه مجلد الطلب.' using errcode = '22023';
        end if;
        if coalesce(btrim(v_item ->> 'file_name'), '') = '' then
            raise exception 'اسم الملف مطلوب.' using errcode = '22023';
        end if;
        insert into public.qc_files
            (org_id, request_id, version, side, path, thumb_path, file_name, mime_type, byte_size, uploaded_by, uploaded_by_name)
        values
            (v_row.org_id, v_row.id, v_version, v_side,
             v_item ->> 'path', nullif(v_item ->> 'thumb_path', ''), v_item ->> 'file_name',
             coalesce(nullif(v_item ->> 'mime_type', ''), 'application/octet-stream'),
             nullif(v_item ->> 'byte_size', '')::integer,
             auth.uid(), public.qc_name(auth.uid()));
        v_count := v_count + 1;
    end loop;
    if v_count > 0 then
        perform public.qc_event(v_row, 'file', v_row.status, v_row.status,
            format('%s ملف في الإصدار %s', v_count, v_version), v_side);
    end if;
    return jsonb_build_object('count', v_count, 'version', v_version, 'side', v_side);
end;
$$;

create or replace function public.qc_send(p_request uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_row public.qc_requests;
begin
    select * into v_row from public.qc_requests where id = p_request;
    if v_row.id is null then
        raise exception 'الطلب مش موجود.' using errcode = '22023';
    end if;
    if not public.qc_engineer(v_row.project_id) then
        raise exception 'مش مسموح لك تبعت الطلب ده.' using errcode = '42501';
    end if;
    if v_row.status <> 'new' then
        raise exception 'الطلب اتبعت قبل كده.' using errcode = '22023';
    end if;
    if not exists (select 1 from public.qc_files f where f.request_id = v_row.id and f.side = 'engineer') then
        raise exception 'ارفع صورة أو ملف واحد على الأقل قبل ما تبعته للاستشاري.' using errcode = '22023';
    end if;
    update public.qc_requests set status = 'review' where id = v_row.id;
    perform public.qc_event(v_row, 'submitted', 'new', 'review', null, 'engineer');
    perform public.qc_notify_consultants(v_row, 'new', 'طلب فحص جديد',
        format('طلب رقم %s: %s', v_row.seq, v_row.title));
    return jsonb_build_object('ok', true, 'status', 'review');
end;
$$;

-- a corrected round after «مقبول بملاحظات»: the version moves, the consultant
-- is told, and the old files stay exactly where they were
create or replace function public.qc_resubmit(p_request uuid, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_row public.qc_requests;
    v_next integer;
begin
    select * into v_row from public.qc_requests where id = p_request;
    if v_row.id is null then
        raise exception 'الطلب مش موجود.' using errcode = '22023';
    end if;
    if not public.qc_engineer(v_row.project_id) then
        raise exception 'مش مسموح لك تبعت الطلب ده.' using errcode = '42501';
    end if;
    if v_row.status <> 'needs_edit' then
        raise exception 'الطلب مش محتاج تعديل دلوقتي.' using errcode = '22023';
    end if;
    v_next := v_row.version + 1;
    if not exists (
        select 1 from public.qc_files f
        where f.request_id = v_row.id and f.side = 'engineer' and f.version = v_next
    ) then
        raise exception 'ارفع الملفات المصححة الأول، وبعدها ابعت تاني.' using errcode = '22023';
    end if;
    update public.qc_requests set status = 'review', version = v_next where id = v_row.id;
    perform public.qc_event(v_row, 'resubmitted', 'needs_edit', 'review',
        nullif(btrim(coalesce(p_note, '')), ''), 'engineer');
    perform public.qc_notify_consultants(v_row, 'resubmitted', 'إعادة إرسال بعد تعديل',
        format('طلب رقم %s: %s — الإصدار %s', v_row.seq, v_row.title, v_next));
    return jsonb_build_object('ok', true, 'status', 'review', 'version', v_next);
end;
$$;

-- ---------------------------------------------------- the consultant's side
create or replace function public.qc_decide(p_request uuid, p_decision text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_row public.qc_requests;
    v_status text;
    v_label text;
begin
    select * into v_row from public.qc_requests where id = p_request;
    if v_row.id is null then
        raise exception 'الطلب مش موجود.' using errcode = '22023';
    end if;
    if not public.is_project_consultant(v_row.project_id) then
        raise exception 'القرار للاستشاري المضاف على المشروع بس.' using errcode = '42501';
    end if;
    if v_row.status <> 'review' then
        raise exception 'الطلب مش تحت الفحص، مفيش قرار عليه دلوقتي.' using errcode = '22023';
    end if;
    if p_decision not in ('accept', 'accept_notes', 'reject') then
        raise exception 'اختار قرار: مقبول، مقبول بملاحظات، أو مرفوض.' using errcode = '22023';
    end if;
    if p_decision in ('accept_notes', 'reject') and coalesce(btrim(p_note), '') = '' then
        raise exception 'اكتب الملاحظات أو سبب الرفض.' using errcode = '22023';
    end if;
    if not exists (
        select 1 from public.qc_files f
        where f.request_id = v_row.id and f.side = 'consultant' and f.version = v_row.version
    ) and p_decision = 'accept' then
        -- an acceptance with no paper is allowed, but the consultant's answer
        -- still needs to say something
        if coalesce(btrim(p_note), '') = '' then
            raise exception 'ارفع ردك (ملف أو نص) قبل القرار.' using errcode = '22023';
        end if;
    end if;
    v_status := case p_decision when 'accept' then 'accepted' when 'accept_notes' then 'needs_edit' else 'rejected' end;
    v_label := case p_decision when 'accept' then 'مقبول' when 'accept_notes' then 'مقبول بملاحظات' else 'مرفوض' end;
    update public.qc_requests
       set status = v_status,
           last_decision = p_decision,
           last_decision_note = nullif(btrim(coalesce(p_note, '')), ''),
           last_decision_by = auth.uid(),
           last_decision_by_name = public.qc_name(auth.uid()),
           last_decision_at = now()
     where id = v_row.id;
    perform public.qc_event(v_row, 'replied', 'review', v_status,
        coalesce(v_label, '') || case when coalesce(btrim(p_note), '') <> '' then ' — ' || btrim(p_note) else '' end,
        'consultant');
    perform public.qc_notify_engineers(v_row, 'decision', 'قرار الاستشاري: ' || v_label,
        format('طلب رقم %s: %s', v_row.seq, v_row.title));
    return jsonb_build_object('ok', true, 'status', v_status, 'decision', p_decision);
end;
$$;

create or replace function public.qc_close(p_request uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_row public.qc_requests;
begin
    select * into v_row from public.qc_requests where id = p_request;
    if v_row.id is null then
        raise exception 'الطلب مش موجود.' using errcode = '22023';
    end if;
    if not public.is_project_consultant(v_row.project_id) then
        raise exception 'إغلاق الطلب للاستشاري المضاف على المشروع بس.' using errcode = '42501';
    end if;
    if v_row.status = 'closed' then
        raise exception 'الطلب مقفول خلاص.' using errcode = '22023';
    end if;
    if coalesce(btrim(p_reason), '') = '' then
        raise exception 'اكتب سبب الإغلاق.' using errcode = '22023';
    end if;
    update public.qc_requests
       set status = 'closed',
           closed_by = auth.uid(),
           closed_by_name = public.qc_name(auth.uid()),
           closed_at = now(),
           closed_reason = btrim(p_reason)
     where id = v_row.id;
    perform public.qc_event(v_row, 'closed', v_row.status, 'closed', btrim(p_reason), 'consultant');
    perform public.qc_notify_engineers(v_row, 'closed', 'الاستشاري قفل الطلب',
        format('طلب رقم %s: %s — %s', v_row.seq, v_row.title, btrim(p_reason)));
    return jsonb_build_object('ok', true, 'status', 'closed');
end;
$$;

revoke all on function public.qc_create_request(uuid, text, text, text, text) from anon;
revoke all on function public.qc_update_request(uuid, text, text, text, text) from anon;
revoke all on function public.qc_attach_files(uuid, jsonb) from anon;
revoke all on function public.qc_send(uuid) from anon;
revoke all on function public.qc_resubmit(uuid, text) from anon;
revoke all on function public.qc_decide(uuid, text, text) from anon;
revoke all on function public.qc_close(uuid, text) from anon;
grant execute on function public.qc_create_request(uuid, text, text, text, text) to authenticated;
grant execute on function public.qc_update_request(uuid, text, text, text, text) to authenticated;
grant execute on function public.qc_attach_files(uuid, jsonb) to authenticated;
grant execute on function public.qc_send(uuid) to authenticated;
grant execute on function public.qc_resubmit(uuid, text) to authenticated;
grant execute on function public.qc_decide(uuid, text, text) to authenticated;
grant execute on function public.qc_close(uuid, text) to authenticated;

-- ------------------------------------------------------- managing the list
create or replace function public.qc_consultants(p_project uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id,
        'email', c.email,
        'user_id', c.user_id,
        'joined', c.user_id is not null,
        'added_by_name', c.added_by_name,
        'created_at', c.created_at
    ) order by c.created_at), '[]'::jsonb)
    from public.project_consultants c
    where c.project_id = p_project
      and public.qc_can_read(p_project);
$$;

-- The owner adds a consultant by the address the consultant will sign up with.
-- An address that already belongs to somebody working in the company is refused
-- rather than quietly turning their account into a consultant's: that would take
-- the takeoff away from a person who is using it.
create or replace function public.qc_add_consultant(p_project uuid, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
    v_email text := lower(btrim(coalesce(p_email, '')));
    v_user uuid;
    v_role text;
    v_owns integer;
    v_id uuid;
begin
    if auth.uid() is null then
        raise exception 'الجلسة انتهت. سجّل الدخول تاني.' using errcode = '28000';
    end if;
    v_org := public.qc_project_org(p_project);
    if v_org is null then
        raise exception 'المشروع مش موجود.' using errcode = '22023';
    end if;
    if not public.qc_engineer(p_project) then
        raise exception 'إضافة الاستشاريين لصاحب المشروع أو المدير.' using errcode = '42501';
    end if;
    if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
        raise exception 'اكتب إيميل صحيح للاستشاري.' using errcode = '22023';
    end if;
    if exists (select 1 from public.project_consultants c where c.project_id = p_project and lower(c.email) = v_email) then
        raise exception 'الإيميل ده مضاف على المشروع قبل كده.' using errcode = '23505';
    end if;

    select u.id into v_user from auth.users u where lower(u.email) = v_email limit 1;
    if v_user is not null then
        select m.role into v_role from public.memberships m
        where m.org_id = v_org and m.user_id = v_user;
        if v_role in ('owner', 'manager') then
            raise exception 'الإيميل ده لحساب مالك أو مدير في الشركة، مش ينفع يبقى استشاري.' using errcode = '22023';
        end if;
        if v_role = 'member' then
            select count(*) into v_owns from public.projects p
            where p.owner_id = v_user and p.deleted_at is null;
            if v_owns > 0 then
                raise exception 'الإيميل ده لحساب شغال على مشاريع في الشركة؛ ضيف إيميل تاني للاستشاري.' using errcode = '22023';
            end if;
            update public.memberships set role = 'consultant'
            where org_id = v_org and user_id = v_user and role = 'member';
        elsif v_role is null then
            insert into public.memberships (org_id, user_id, role)
            values (v_org, v_user, 'consultant')
            on conflict (org_id, user_id) do update set role = 'consultant';
        end if;
    end if;

    insert into public.project_consultants (org_id, project_id, email, user_id, added_by, added_by_name)
    values (v_org, p_project, v_email, v_user, auth.uid(), public.qc_name(auth.uid()))
    returning id into v_id;

    insert into public.qc_events (org_id, project_id, request_id, kind, note, actor, actor_name, actor_role)
    values (v_org, p_project, null, 'consultant_added', v_email, auth.uid(), public.qc_name(auth.uid()), 'engineer');

    if v_user is not null then
        perform public.qc_notify(v_org, v_user, p_project, null, 'invited', 'تم إضافتك استشاري على مشروع',
            (select p.name from public.projects p where p.id = p_project));
    end if;

    return jsonb_build_object('id', v_id, 'email', v_email, 'joined', v_user is not null);
end;
$$;

create or replace function public.qc_remove_consultant(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_row public.project_consultants;
begin
    select * into v_row from public.project_consultants where id = p_id;
    if v_row.id is null then
        raise exception 'الاستشاري مش موجود على المشروع.' using errcode = '22023';
    end if;
    if not public.qc_engineer(v_row.project_id) then
        raise exception 'إزالة الاستشاريين لصاحب المشروع أو المدير.' using errcode = '42501';
    end if;
    delete from public.project_consultants where id = p_id;
    insert into public.qc_events (org_id, project_id, request_id, kind, note, actor, actor_name, actor_role)
    values (v_row.org_id, v_row.project_id, null, 'consultant_removed', v_row.email, auth.uid(), public.qc_name(auth.uid()), 'engineer');
    return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.qc_consultants(uuid) from anon;
revoke all on function public.qc_add_consultant(uuid, text) from anon;
revoke all on function public.qc_remove_consultant(uuid) from anon;
grant execute on function public.qc_consultants(uuid) to authenticated;
grant execute on function public.qc_add_consultant(uuid, text) to authenticated;
grant execute on function public.qc_remove_consultant(uuid) to authenticated;

-- ------------------------------------------------------------- reading it
create or replace function public.qc_state(p_project uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_org uuid := public.my_org_id();
    v_is_consultant boolean := false;
    v_projects jsonb;
    v_requests jsonb;
begin
    if v_org is null then
        return jsonb_build_object('projects', '[]'::jsonb, 'requests', '[]'::jsonb, 'unread', 0,
                                  'is_consultant', false, 'can_manage', false);
    end if;
    v_is_consultant := public.is_org_consultant(v_org);

    select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name), '[]'::jsonb)
      into v_projects
      from public.projects p
     where p.deleted_at is null
       and p.org_id = v_org
       and (
            case when v_is_consultant then public.is_project_consultant(p.id)
                 else (p.owner_id = auth.uid() or public.is_org_manager(v_org))
            end
       )
       and (p_project is null or p.id = p_project);

    select coalesce(jsonb_agg(row_json order by created_at desc), '[]'::jsonb)
      into v_requests
      from (
        select jsonb_build_object(
            'id', r.id,
            'seq', r.seq,
            'project_id', r.project_id,
            'project_name', (select p.name from public.projects p where p.id = r.project_id),
            'title', r.title,
            'element', r.element,
            'description', r.description,
            'notes', r.notes,
            'status', r.status,
            'version', r.version,
            'created_by', r.created_by,
            'created_by_name', r.created_by_name,
            'created_at', r.created_at,
            'updated_at', r.updated_at,
            'last_decision', r.last_decision,
            'last_decision_note', r.last_decision_note,
            'last_decision_by', r.last_decision_by,
            'last_decision_by_name', r.last_decision_by_name,
            'last_decision_at', r.last_decision_at,
            'closed_by_name', r.closed_by_name,
            'closed_at', r.closed_at,
            'closed_reason', r.closed_reason,
            'files', coalesce((
                select jsonb_agg(jsonb_build_object(
                    'id', f.id, 'version', f.version, 'side', f.side, 'path', f.path,
                    'thumb_path', f.thumb_path, 'file_name', f.file_name, 'mime_type', f.mime_type,
                    'byte_size', f.byte_size, 'uploaded_by_name', f.uploaded_by_name, 'created_at', f.created_at
                ) order by f.version, f.created_at)
                from public.qc_files f where f.request_id = r.id
            ), '[]'::jsonb),
            'events', coalesce((
                select jsonb_agg(jsonb_build_object(
                    'id', e.id, 'kind', e.kind, 'status_from', e.status_from, 'status_to', e.status_to,
                    'note', e.note, 'actor_name', e.actor_name, 'actor_role', e.actor_role, 'created_at', e.created_at
                ) order by e.created_at)
                from public.qc_events e where e.request_id = r.id
            ), '[]'::jsonb)
        ) as row_json, r.created_at
        from public.qc_requests r
        where r.org_id = v_org
          and public.qc_can_read(r.project_id)
          and (p_project is null or r.project_id = p_project)
    ) as rows_list;

    return jsonb_build_object(
        'projects', v_projects,
        'requests', v_requests,
        'unread', (select count(*) from public.qc_notifications n where n.user_id = auth.uid() and n.read_at is null),
        'is_consultant', v_is_consultant,
        'can_manage', (not v_is_consultant)
    );
end;
$$;

revoke all on function public.qc_state(uuid) from anon;
grant execute on function public.qc_state(uuid) to authenticated;

-- ------------------------------------------------------------------ notices
create or replace function public.qc_notice_list(p_limit integer default 50)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', n.id,
        'kind', n.kind,
        'title', n.title,
        'body', n.body,
        'project_id', n.project_id,
        'project_name', (select p.name from public.projects p where p.id = n.project_id),
        'request_id', n.request_id,
        'created_at', n.created_at,
        'read_at', n.read_at
    ) order by n.created_at desc), '[]'::jsonb)
    from (
        select * from public.qc_notifications
        where user_id = auth.uid()
        order by created_at desc
        limit greatest(1, least(coalesce(p_limit, 50), 200))
    ) n;
$$;

create or replace function public.qc_mark_read(p_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_count integer;
begin
    update public.qc_notifications
       set read_at = now()
     where user_id = auth.uid()
       and read_at is null
       and (p_ids is null or id = any(p_ids));
    get diagnostics v_count = row_count;
    return jsonb_build_object('read', v_count);
end;
$$;

revoke all on function public.qc_notice_list(integer) from anon;
revoke all on function public.qc_mark_read(uuid[]) from anon;
grant execute on function public.qc_notice_list(integer) to authenticated;
grant execute on function public.qc_mark_read(uuid[]) to authenticated;

-- -------------------------------------------------------- the company list
create or replace function public.qc_unread()
returns integer
language sql
stable
security definer
set search_path = public
as $$
    select count(*)::integer from public.qc_notifications n
    where n.user_id = auth.uid() and n.read_at is null;
$$;

revoke all on function public.qc_unread() from anon;
grant execute on function public.qc_unread() to authenticated;

-- ------------------------------------------------------------ the profile
create or replace function public.my_access()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
    v_job text;
    v_role text;
begin
    v_org := public.my_org_id();
    if v_org is null then
        return jsonb_build_object('is_owner', false, 'is_manager', false, 'is_consultant', false,
                                  'role', null, 'job', null, 'warehouse', false);
    end if;
    select m.job, m.role into v_job, v_role from public.memberships m
    where m.org_id = v_org and m.user_id = auth.uid();
    return jsonb_build_object(
        'is_owner', public.is_org_owner(v_org),
        'is_manager', public.is_org_manager(v_org),
        'is_consultant', v_role = 'consultant',
        'role', v_role,
        'job', v_job,
        'warehouse', public.warehouse_allowed(v_org)
    );
end;
$$;

revoke all on function public.my_access() from anon;
grant execute on function public.my_access() to authenticated;

-- a consultant's role can be changed back by the owner from the panel
create or replace function public.admin_set_member_role(p_user_id uuid, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
begin
    if p_role not in ('manager', 'member', 'consultant') then
        raise exception 'role must be manager, member or consultant' using errcode = '22023';
    end if;
    v_org := public.admin_guard(p_user_id);
    update public.memberships m
    set role = p_role
    where m.org_id = v_org and m.user_id = p_user_id and m.role <> 'owner';
    return jsonb_build_object('ok', true, 'role', p_role);
end;
$$;

revoke all on function public.admin_set_member_role(uuid, text) from anon;
grant execute on function public.admin_set_member_role(uuid, text) to authenticated;

-- ------------------------------------------------- an invitation is claimed
-- A consultant signs up with the address he was invited by. The trigger links
-- that account to every open invitation for it and gives him the consultant
-- role instead of the member role every other signup gets.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
begin
    insert into public.profiles (id, full_name, phone)
    values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', ''), new.raw_user_meta_data ->> 'phone')
    on conflict (id) do nothing;

    for v_org in
        select distinct c.org_id from public.project_consultants c
        where c.user_id is null and lower(c.email) = lower(coalesce(new.email, ''))
    loop
        insert into public.memberships (org_id, user_id, role)
        values (v_org, new.id, 'consultant')
        on conflict (org_id, user_id) do update set role = 'consultant';
    end loop;

    if exists (
        select 1 from public.project_consultants c
        where c.user_id is null and lower(c.email) = lower(coalesce(new.email, ''))
    ) then
        update public.project_consultants c
           set user_id = new.id
         where c.user_id is null and lower(c.email) = lower(coalesce(new.email, ''));
        return new;
    end if;

    insert into public.memberships (org_id, user_id, role)
    select o.id, new.id, 'member'
    from public.organisations o
    order by o.created_at
    limit 1
    on conflict (org_id, user_id) do nothing;

    return new;
end;
$$;
