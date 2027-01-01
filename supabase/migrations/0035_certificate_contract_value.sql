-- A certificate is measured on سعر المقايسة, never on the takeoff.
--
-- 0034 fell back to the project's takeoff total when the caller sent no contract
-- value. That was the old model: the takeoff is the app's own estimate, not the
-- price the owner pays. The screen now always sends the project's current
-- contract value, and this migration makes the database agree with it: the
-- fallback is the current value (base + changes), and only when no base value
-- exists at all does it fall back to the takeoff — a project with a contract
-- value and no takeoff can no longer be refused for the wrong reason.
--
-- The company list also carries the contract value now, so the certificates
-- screen shows the price it measures against instead of the takeoff.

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
    v_base numeric;
    v_changes numeric;
    v_current_contract numeric;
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
    select p.org_id, p.owner_id, coalesce(p.total, 0), p.contract_value
      into v_org, v_owner, v_total, v_base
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

    -- سعر المقايسة الحالي = الأساسية + مجموع التغييرات. اللي بيتبعت من الشاشة
    -- هو ده؛ ولو مفيش، الدالة بتحسبه بنفسها قبل ما تفكر في الحصر
    select coalesce(sum(c.amount), 0) into v_changes
      from public.project_contract_changes c
     where c.project_id = p_project;
    v_current_contract := case when v_base is null then null else round(v_base + v_changes, 2) end;

    v_contract := round(coalesce(nullif(p_contract, 0), v_current_contract, v_total), 2);
    if v_contract <= 0 then
        raise exception 'سعر المقايسة مش محدد للمشروع: حدده من شاشة التكلفة الأول' using errcode = '22023';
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

-- the company list carries the price each project's certificates measure on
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
                   'contract_base', p.contract_value,
                   'contract_value', case when p.contract_value is null then null
                                          else round(p.contract_value + coalesce(cc.total, 0), 2) end,
                   'updated_at', p.updated_at,
                   'count', coalesce(c.count, 0),
                   'executed_total', round(coalesce(c.executed, 0), 2),
                   'net_total', round(coalesce(c.net, 0), 2),
                   'last_seq', c.last_seq,
                   'last_on', c.last_on
               ) as row
          from public.projects p
          left join (
              select cc2.project_id, sum(cc2.amount) as total
                from public.project_contract_changes cc2
               group by cc2.project_id
          ) cc on cc.project_id = p.id
          left join (
              select c2.project_id,
                     count(*) as count,
                     sum(c2.executed) as executed,
                     sum(c2.net) as net,
                     max(c2.seq) as last_seq,
                     max(c2.issued_on) as last_on
                from public.project_certificates c2
               group by c2.project_id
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
