-- سعر المقايسة بيسيب اسم ووقت: the base contract value is the number the whole
-- profit hangs on, and until now it was the one money figure that could move
-- without leaving a trace behind it. The audit trigger on the money tables
-- covered a certificate, an expense, a contract change, a variation, an item
-- price and a lock — but not the base value itself, which `project_set_contract`
-- writes straight onto the project row.
--
-- So: the same `audit_row()` learns what a project row is, and a trigger on
-- `projects` fires only when `contract_value` actually changes.

create or replace function public.audit_row()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
    v_project uuid;
    v_entity text := tg_table_name;
    v_action text := lower(tg_op);
    v_id text;
    v_summary text;
    v_details jsonb;
    v_email text;
    r record;
begin
    if tg_op = 'DELETE' then
        r := old;
    else
        r := new;
    end if;

    v_org := (to_jsonb(r) ->> 'org_id')::uuid;
    v_project := (to_jsonb(r) ->> 'project_id')::uuid;
    v_id := to_jsonb(r) ->> 'id';
    -- a project row carries the project's own id, not a project_id column
    if v_entity = 'projects' then
        v_project := (to_jsonb(r) ->> 'id')::uuid;
    end if;

    select u.email into v_email from auth.users u where u.id = auth.uid();

    if v_entity = 'project_certificates' then
        v_summary := format('مستخلص رقم %s بتاريخ %s — صافي %s',
            to_jsonb(r) ->> 'seq', to_jsonb(r) ->> 'issued_on', to_jsonb(r) ->> 'net');
    elsif v_entity = 'project_expenses' then
        v_summary := format('%s: %s — %s ج.م',
            case when (to_jsonb(r) ->> 'kind') = 'labour' then 'مصنعية' else 'مصروف' end,
            to_jsonb(r) ->> 'label', to_jsonb(r) ->> 'amount');
    elsif v_entity = 'project_contract_changes' then
        v_summary := format('تغيير قيمة العقد: %s — %s ج.م',
            to_jsonb(r) ->> 'label', to_jsonb(r) ->> 'amount');
    elsif v_entity = 'project_variations' then
        v_summary := format('أمر تغيير %s: %s — %s ج.م (%s)',
            to_jsonb(r) ->> 'seq', to_jsonb(r) ->> 'title',
            round((to_jsonb(r) ->> 'amount')::numeric, 2),
            case to_jsonb(r) ->> 'status'
                when 'approved' then 'معتمد' when 'rejected' then 'مرفوض' else 'معلق' end);
    elsif v_entity = 'warehouse_items' then
        v_summary := format('سعر الصنف %s: %s', to_jsonb(r) ->> 'name',
            coalesce(round((to_jsonb(r) ->> 'price')::numeric, 2)::text, 'مش محدد'));
    elsif v_entity = 'projects' then
        v_summary := format('سعر المقايسة: %s ج.م',
            coalesce(round((to_jsonb(r) ->> 'contract_value')::numeric, 2)::text, 'اتشال'));
    elsif v_entity = 'price_locks' then
        v_summary := format('قفل سعر صنف على %s', round((to_jsonb(r) ->> 'price')::numeric, 2));
        v_project := null;
    else
        v_summary := v_entity;
    end if;

    v_details := jsonb_build_object('op', tg_op, 'row', to_jsonb(r));

    insert into public.audit_log (org_id, project_id, entity, entity_id, action, summary, details, actor, actor_email)
    values (v_org, v_project, v_entity, v_id, v_action, v_summary, v_details, auth.uid(), v_email);

    return null;
end;
$$;

-- the base value of a project is a money row too
drop trigger if exists audit_projects_contract on public.projects;
create trigger audit_projects_contract
    after update of contract_value on public.projects
    for each row
    when (old.contract_value is distinct from new.contract_value)
    execute function public.audit_row();
