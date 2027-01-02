-- أكتر من جهاز في نفس الوقت: several devices stay signed in at once.
--
-- The app used to keep one session row per account: whoever signed in last owned
-- it and every other copy of the app closed itself. Emad works from a phone and a
-- laptop, so being thrown out of one because the other opened is a nuisance, not
-- a safeguard. Now every session keeps its own row, nothing closes another
-- device on its own, and the person can end the other sessions when they mean to.
--
-- The sign-in notice stays: a new device is still recorded, so the owner still
-- hears about a sign-in he did not make.

-- ------------------------------------------------- one row per session
-- the account was the primary key; the session becomes the identity instead
alter table public.active_sessions drop constraint if exists active_sessions_pkey;
alter table public.active_sessions
    add constraint active_sessions_pkey primary key (user_id, session_id);

create index if not exists active_sessions_user_idx on public.active_sessions (user_id);

-- ------------------------------------------------------- signing in
-- No claim, no takeover: this device registers itself and leaves the rest alone.
-- A device that has never been seen here still leaves a sign-in event behind, so
-- the notice the owner gets is unchanged.
create or replace function public.start_session(
    p_session_id text,
    p_device text default null,
    p_device_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_uid uuid := auth.uid();
    v_org uuid;
    v_account text;
    v_seen boolean := false;
    v_event uuid;
begin
    if v_uid is null then
        raise exception 'not signed in' using errcode = '42501';
    end if;
    if coalesce(btrim(p_session_id), '') = '' then
        raise exception 'missing session id' using errcode = '22023';
    end if;

    -- this device, or one like it, has signed in before
    select exists (
        select 1 from public.active_sessions s
        where s.user_id = v_uid
          and (
              s.device_id = p_device_id
              or (p_device_id is null and s.device = p_device and s.session_id <> p_session_id)
          )
    ) into v_seen;

    insert into public.active_sessions (user_id, session_id, device, device_id, signed_in_at, updated_at)
    values (v_uid, p_session_id, p_device, p_device_id, now(), now())
    on conflict (user_id, session_id) do update
        set device = coalesce(excluded.device, public.active_sessions.device),
            device_id = coalesce(excluded.device_id, public.active_sessions.device_id),
            updated_at = now();

    if not v_seen then
        v_org := public.my_org_id();
        select coalesce(nullif(btrim(p.username), ''), u.email)
          into v_account
          from auth.users u
          left join public.profiles p on p.id = u.id
         where u.id = v_uid;
        insert into public.signin_events (user_id, org_id, account, device, device_id, kind)
        values (v_uid, v_org, v_account, p_device, p_device_id, 'new_device')
        returning id into v_event;
    end if;

    -- `replaced` stays in the reply so an older copy of the app does not break;
    -- it is always false now, because nothing was replaced
    return jsonb_build_object('replaced', false, 'event_id', v_event, 'device_seen', v_seen);
end;
$$;

-- --------------------------------------------------- is this device still in?
-- True while this session has its own row. It stops being true only when the
-- person (or the owner) ended this session on purpose.
create or replace function public.my_session_alive(p_session_id text)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
    select exists (
        select 1 from public.active_sessions s
        where s.user_id = auth.uid() and s.session_id = p_session_id
    );
$$;

-- --------------------------------------------------------- leaving
create or replace function public.end_session(p_session_id text)
returns void
language sql
security definer
set search_path = public
as $$
    delete from public.active_sessions s
    where s.user_id = auth.uid() and s.session_id = p_session_id;
$$;

-- the button in «حسابي»: end every other device, keep this one
create or replace function public.end_other_sessions(p_session_id text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_uid uuid := auth.uid();
    v_count integer;
begin
    if v_uid is null then
        raise exception 'not signed in' using errcode = '42501';
    end if;
    delete from public.active_sessions s
    where s.user_id = v_uid and s.session_id <> p_session_id;
    get diagnostics v_count = row_count;
    return v_count;
end;
$$;

-- which devices are open now, for the account panel
create or replace function public.my_sessions(p_session_id text default null)
returns table (session_id text, device text, device_id text, signed_in_at timestamptz, updated_at timestamptz, is_current boolean)
language sql
security definer
stable
set search_path = public
as $$
    select s.session_id, s.device, s.device_id, s.signed_in_at, s.updated_at,
           s.session_id = p_session_id as is_current
    from public.active_sessions s
    where s.user_id = auth.uid()
    order by s.signed_in_at desc;
$$;

revoke all on function public.start_session(text, text, text) from anon;
revoke all on function public.end_other_sessions(text) from anon;
revoke all on function public.my_sessions(text) from anon;
grant execute on function public.start_session(text, text, text) to authenticated;
grant execute on function public.end_other_sessions(text) to authenticated;
grant execute on function public.my_sessions(text) to authenticated;

-- a session row is no longer a lock: the live watch stays for the case where the
-- person ends this device on purpose, and the sign-in notice keeps its shape
comment on table public.active_sessions is
    'one row per open session; several devices per account are expected';

-- ---------------------------------------- the report header's sign-in time
-- record_report() read "the account's session" as a single row. Now that there
-- are several, the read has to say which one: the latest sign-in, so a printed
-- report keeps a time the owner can recognise. Everything else is 0021's body.
create or replace function public.record_report(
    p_kind text,
    p_project_id uuid,
    p_project_name text,
    p_method text default '',
    p_regions text default '',
    p_total text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_uid uuid := auth.uid();
    v_org uuid := public.my_org_id();
    v_author text;
    v_signed_in timestamptz;
    v_id uuid;
begin
    if v_uid is null then
        raise exception 'not signed in' using errcode = '42501';
    end if;
    if v_org is null then
        raise exception 'no organisation' using errcode = '42501';
    end if;
    select coalesce(
             nullif(btrim(p.full_name), ''),
             nullif(btrim(p.username), ''),
             nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
             u.email,
             ''
           )
      into v_author
      from auth.users u
      left join public.profiles p on p.id = u.id
     where u.id = v_uid;
    select s.signed_in_at
      into v_signed_in
      from public.active_sessions s
     where s.user_id = v_uid
     order by s.signed_in_at desc
     limit 1;
    insert into public.reports (org_id, user_id, author, kind, project_id, project_name, method, regions, total, signed_in_at)
    values (v_org, v_uid, coalesce(v_author, ''), coalesce(p_kind, 'pdf'), p_project_id, coalesce(p_project_name, ''), coalesce(p_method, ''), coalesce(p_regions, ''), coalesce(p_total, ''), v_signed_in)
    returning id into v_id;
    return v_id;
end;
$$;

grant execute on function public.record_report(text, uuid, text, text, text, text) to authenticated;
