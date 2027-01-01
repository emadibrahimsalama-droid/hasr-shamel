-- المستخلصات: what the project has earned, certificate by certificate.
--
-- The cost side (0032) says what the work cost him. A مستخلص says what he billed
-- for it: a share of the contract value, the previous certificates taken off,
-- the consultant's deductions taken off, and what is left to collect. The number
-- he hands the owner has to agree with the figures the app already holds, so the
-- contract value defaults to the project's stored takeoff total and every
-- certificate stores its own snapshot: a later change to the takeoff never
-- rewrites a certificate that was already issued.
--
-- The arithmetic is done here, once, when the certificate is saved, and the row
-- keeps the result. The screen only displays what this function computed, so no
-- two screens can disagree about a number he signed.

create table if not exists public.project_certificates (
    id                uuid primary key default gen_random_uuid(),
    org_id            uuid not null references public.organisations (id) on delete cascade,
    project_id        uuid not null references public.projects (id) on delete cascade,
    -- the certificate's number inside its project: 1, 2, 3 … in issue order
    seq               integer not null check (seq > 0),
    issued_on         date not null default current_date,
    -- the contract value the certificate is measured against, as it stood when
    -- it was issued
    contract_value    numeric(14, 2) not null check (contract_value >= 0),
    progress_pct      numeric(6, 2) not null check (progress_pct >= 0 and progress_pct <= 100),
    -- contract value × progress: the work executed up to this certificate
    executed          numeric(14, 2) not null check (executed >= 0),
    -- the executed value of every earlier certificate of this project
    previous          numeric(14, 2) not null default 0 check (previous >= 0),
    -- executed − previous: what this certificate bills for
    current_value     numeric(14, 2) not null check (current_value >= 0),
    -- the consultant's deductions, each its own figure so the printed
    -- certificate can show them apart
    retention_pct     numeric(6, 2) not null default 0 check (retention_pct >= 0 and retention_pct <= 100),
    retention         numeric(14, 2) not null default 0 check (retention >= 0),
    advance_deduction numeric(14, 2) not null default 0 check (advance_deduction >= 0),
    penalty           numeric(14, 2) not null default 0 check (penalty >= 0),
    other_deduction   numeric(14, 2) not null default 0 check (other_deduction >= 0),
    other_label       text,
    deductions        numeric(14, 2) not null default 0 check (deductions >= 0),
    -- current value − deductions: the cheque
    net               numeric(14, 2) not null,
    note              text,
    created_by        uuid not null references auth.users (id),
    created_by_email  text,
    created_at        timestamptz not null default now(),
    constraint project_certificates_seq_uniq unique (project_id, seq)
);

create index if not exists project_certificates_project_idx
    on public.project_certificates (project_id, seq);
create index if not exists project_certificates_org_idx
    on public.project_certificates (org_id, issued_on desc);

alter table public.project_certificates enable row level security;

-- the company reads its own certificates; the owner and a manager see every
-- project in it, a member sees the projects that are theirs
drop policy if exists project_certificates_select on public.project_certificates;
create policy project_certificates_select on public.project_certificates
    for select to authenticated
    using (
        public.is_org_member(org_id)
        and exists (
            select 1 from public.projects p
            where p.id = project_id
              and (p.owner_id = auth.uid() or public.is_org_manager(p.org_id))
        )
    );

-- a certificate is written through project_certificate_add(), which is the only
-- place that computes its figures; the insert policy still keeps the row on the
-- caller and on a project they may write
drop policy if exists project_certificates_insert on public.project_certificates;
create policy project_certificates_insert on public.project_certificates
    for insert to authenticated
    with check (
        created_by = auth.uid()
        and exists (
            select 1 from public.projects p
            where p.id = project_id
              and (p.owner_id = auth.uid() or public.is_org_manager(p.org_id))
        )
    );

-- a certificate has no edit: a wrong one is deleted and reissued, so the number
-- that was handed over is either there as it was issued or not there at all
drop policy if exists project_certificates_delete on public.project_certificates;
create policy project_certificates_delete on public.project_certificates
    for delete to authenticated
    using (created_by = auth.uid() or public.is_org_manager(org_id));

grant select, insert, delete on public.project_certificates to authenticated;

-- ------------------------------------------------------- issuing a certificate
-- One function so the previous total, the current value, the retention and the
-- net are computed from the rows that exist at that moment, never from numbers
-- the browser worked out for itself.
create or replace function public.project_certificate_add(
    p_project uuid,
    p_progress numeric,
    p_issued_on date default null,
    p_contract numeric default null,
    p_retention_pct numeric default 0,
    p_advance numeric default 0,
    p_penalty numeric default 0,
    p_other numeric default 0,
    p_other_label text default null,
    p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
    v_owner uuid;
    v_total numeric;
    v_contract numeric;
    v_progress numeric;
    v_executed numeric;
    v_previous numeric;
    v_current numeric;
    v_retention_pct numeric;
    v_retention numeric;
    v_advance numeric;
    v_penalty numeric;
    v_other numeric;
    v_deductions numeric;
    v_seq integer;
    v_email text;
    v_row public.project_certificates;
begin
    select p.org_id, p.owner_id, coalesce(p.total, 0)
      into v_org, v_owner, v_total
      from public.projects p
     where p.id = p_project and p.deleted_at is null;
    if v_org is null then
        raise exception 'المشروع مش موجود' using errcode = '22023';
    end if;
    if not (public.is_org_manager(v_org) or v_owner = auth.uid()) then
        raise exception 'مش مسموح لك تعمل مستخلص للمشروع ده' using errcode = '42501';
    end if;

    -- two people issuing at the same moment must not take the same number
    perform pg_advisory_xact_lock(hashtextextended(p_project::text, 0));

    v_progress := round(coalesce(p_progress, 0), 2);
    if v_progress < 0 or v_progress > 100 then
        raise exception 'نسبة الإنجاز لازم تكون بين 0 و 100' using errcode = '22023';
    end if;
    -- a certificate with no contract value cannot say what a share of it is;
    -- the stored takeoff total is the figure the cost screen measures against
    v_contract := round(coalesce(nullif(p_contract, 0), v_total), 2);
    if v_contract <= 0 then
        raise exception 'قيمة الأعمال صفر: اكتب قيمة المقايسة على المشروع الأول' using errcode = '22023';
    end if;

    v_executed := round(v_contract * v_progress / 100, 2);

    select coalesce(sum(c.executed), 0) into v_previous
      from public.project_certificates c
     where c.project_id = p_project;

    v_current := round(v_executed - v_previous, 2);
    if v_current < 0 then
        raise exception 'نسبة الإنجاز دي أقل من اللي اعتمدته في مستخلصات قبل كده: المنفذ % واللي سبق %',
            v_executed, v_previous using errcode = '22023';
    end if;

    v_retention_pct := round(coalesce(p_retention_pct, 0), 2);
    if v_retention_pct < 0 or v_retention_pct > 100 then
        raise exception 'نسبة المحتجز لازم تكون بين 0 و 100' using errcode = '22023';
    end if;
    v_retention := round(v_current * v_retention_pct / 100, 2);
    v_advance := round(greatest(coalesce(p_advance, 0), 0), 2);
    v_penalty := round(greatest(coalesce(p_penalty, 0), 0), 2);
    v_other := round(greatest(coalesce(p_other, 0), 0), 2);
    v_deductions := round(v_retention + v_advance + v_penalty + v_other, 2);

    if v_deductions > v_current then
        raise exception 'الخصومات (%) أكبر من قيمة الأعمال الجارية (%)',
            v_deductions, v_current using errcode = '22023';
    end if;

    select coalesce(max(c.seq), 0) + 1 into v_seq
      from public.project_certificates c
     where c.project_id = p_project;

    select u.email into v_email from auth.users u where u.id = auth.uid();

    insert into public.project_certificates (
        org_id, project_id, seq, issued_on, contract_value, progress_pct,
        executed, previous, current_value, retention_pct, retention,
        advance_deduction, penalty, other_deduction, other_label, deductions,
        net, note, created_by, created_by_email
    ) values (
        v_org, p_project, v_seq, coalesce(p_issued_on, current_date), v_contract, v_progress,
        v_executed, v_previous, v_current, v_retention_pct, v_retention,
        v_advance, v_penalty, v_other, nullif(btrim(coalesce(p_other_label, '')), ''),
        v_deductions, round(v_current - v_deductions, 2),
        nullif(btrim(coalesce(p_note, '')), ''), auth.uid(), v_email
    ) returning * into v_row;

    return to_jsonb(v_row);
end;
$$;

revoke all on function public.project_certificate_add(uuid, numeric, date, numeric, numeric, numeric, numeric, numeric, text, text) from anon;
grant execute on function public.project_certificate_add(uuid, numeric, date, numeric, numeric, numeric, numeric, numeric, text, text) to authenticated;

-- ------------------------------------------------- the certificates of a project
-- The list screen and the cost screen read the same call: the rows in issue
-- order, and the totals over them. `takeoff` is the project's stored total, so
-- the screen can say how much of the contract is still uncertified.
create or replace function public.project_certificates(p_project uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
    v_owner uuid;
    v_name text;
    v_total numeric;
    v_rows jsonb;
    v_count integer;
    v_executed numeric;
    v_deductions numeric;
    v_net numeric;
    v_last jsonb;
begin
    select p.org_id, p.owner_id, p.name, coalesce(p.total, 0)
      into v_org, v_owner, v_name, v_total
      from public.projects p
     where p.id = p_project;
    if v_org is null then
        raise exception 'المشروع مش موجود' using errcode = '22023';
    end if;
    if not (public.is_org_manager(v_org) or v_owner = auth.uid()) then
        raise exception 'مش مسموح لك تشوف مستخلصات المشروع ده' using errcode = '42501';
    end if;

    select
        coalesce(jsonb_agg(to_jsonb(c) order by c.seq), '[]'::jsonb),
        coalesce(count(*), 0),
        coalesce(sum(c.executed), 0),
        coalesce(sum(c.deductions), 0),
        coalesce(sum(c.net), 0)
      into v_rows, v_count, v_executed, v_deductions, v_net
      from public.project_certificates c
     where c.project_id = p_project;

    select to_jsonb(c) into v_last
      from public.project_certificates c
     where c.project_id = p_project
     order by c.seq desc
     limit 1;

    return jsonb_build_object(
        'project_id', p_project,
        'project', v_name,
        'takeoff', round(v_total, 2),
        'count', v_count,
        'executed_total', round(v_executed, 2),
        'deductions_total', round(v_deductions, 2),
        'net_total', round(v_net, 2),
        'last', v_last,
        'rows', v_rows
    );
end;
$$;

revoke all on function public.project_certificates(uuid) from anon;
grant execute on function public.project_certificates(uuid) to authenticated;

-- --------------------------------------------- the certificate list of the company
-- The list screen opens on the projects that have certificates, with what each
-- has earned so far, so he does not have to open a project to see where it
-- stands.
create or replace function public.project_certificate_overview()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
    v jsonb;
begin
    v_org := public.my_org_id();
    if v_org is null or not public.is_org_member(v_org) then
        raise exception 'not a member' using errcode = '42501';
    end if;
    select coalesce(jsonb_agg(row order by row->>'updated_at' desc), '[]'::jsonb) into v
      from (
        select jsonb_build_object(
                   'id', p.id,
                   'name', p.name,
                   'takeoff', round(coalesce(p.total, 0), 2),
                   'updated_at', p.updated_at,
                   'count', coalesce(c.count, 0),
                   'executed_total', round(coalesce(c.executed, 0), 2),
                   'net_total', round(coalesce(c.net, 0), 2),
                   'last_seq', c.last_seq,
                   'last_on', c.last_on
               ) as row
          from public.projects p
          left join (
              select cc.project_id,
                     count(*) as count,
                     sum(cc.executed) as executed,
                     sum(cc.net) as net,
                     max(cc.seq) as last_seq,
                     max(cc.issued_on) as last_on
                from public.project_certificates cc
               group by cc.project_id
          ) c on c.project_id = p.id
         where p.org_id = v_org
           and p.deleted_at is null
           and (p.owner_id = auth.uid() or public.is_org_manager(v_org))
      ) s;
    return v;
end;
$$;

revoke all on function public.project_certificate_overview() from anon;
grant execute on function public.project_certificate_overview() to authenticated;
