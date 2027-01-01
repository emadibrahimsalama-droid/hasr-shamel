-- سعر المقايسة: the price he sold the project at, and the profit that follows.
--
-- The cost screen was comparing the actual cost with the takeoff (المقايسة
-- التقديرية), which is the app's own estimate, not what the owner pays. Emad
-- corrected that: he enters the contract price, the actual cost is what he
-- really spent, and the difference is the project's profit.
--
-- The price is not one fixed number. He answered «بيتغير»: it moves with the
-- certificates and the variation orders. So the project keeps a base value he
-- types, and every change to it is its own row — a date, what it was for, a
-- signed amount and a kind. The current value is the base plus the changes, and
-- that is the figure the actual cost is measured against. A variation order
-- approved later (item 3) writes one of these rows itself; `source_id` is there
-- so a row can point at the order or certificate that produced it.
--
-- The takeoff stays as a reference figure, apart from the profit.

alter table public.projects
    add column if not exists contract_value numeric(14, 2);

alter table public.projects
    drop constraint if exists projects_contract_value_check;
alter table public.projects
    add constraint projects_contract_value_check
    check (contract_value is null or contract_value >= 0);

comment on column public.projects.contract_value is
    'قيمة العقد الأساسية: السعر المتفق عليه مع العميل قبل التغييرات. null يعني مش محدد.';

-- --------------------------------------------------- what changed the value
create table if not exists public.project_contract_changes (
    id               uuid primary key default gen_random_uuid(),
    org_id           uuid not null references public.organisations (id) on delete cascade,
    project_id       uuid not null references public.projects (id) on delete cascade,
    changed_on       date not null default current_date,
    -- what the change was for: «أعمال إضافية بالدور الأرضي»، «خصم متفق عليه» …
    label            text not null,
    -- signed: a positive amount adds to the contract, a negative one takes off
    amount           numeric(14, 2) not null,
    kind             text not null default 'variation'
                     check (kind in ('variation', 'certificate', 'other')),
    note             text,
    -- the order or certificate that produced the row, when there is one
    source_id        uuid,
    created_by       uuid not null references auth.users (id),
    created_by_email text,
    created_at       timestamptz not null default now(),
    constraint project_contract_changes_label_not_blank check (length(btrim(label)) > 0),
    constraint project_contract_changes_amount_not_zero check (amount <> 0)
);

create index if not exists project_contract_changes_project_idx
    on public.project_contract_changes (project_id, changed_on desc, created_at desc);

alter table public.project_contract_changes enable row level security;

drop policy if exists project_contract_changes_select on public.project_contract_changes;
create policy project_contract_changes_select on public.project_contract_changes
    for select to authenticated
    using (
        public.is_org_member(org_id)
        and exists (
            select 1 from public.projects p
            where p.id = project_id
              and (p.owner_id = auth.uid() or public.is_org_manager(p.org_id))
        )
    );

drop policy if exists project_contract_changes_insert on public.project_contract_changes;
create policy project_contract_changes_insert on public.project_contract_changes
    for insert to authenticated
    with check (
        created_by = auth.uid()
        and exists (
            select 1 from public.projects p
            where p.id = project_id
              and (p.owner_id = auth.uid() or public.is_org_manager(p.org_id))
        )
    );

drop policy if exists project_contract_changes_delete on public.project_contract_changes;
create policy project_contract_changes_delete on public.project_contract_changes
    for delete to authenticated
    using (created_by = auth.uid() or public.is_org_manager(org_id));

grant select, insert, delete on public.project_contract_changes to authenticated;

-- ------------------------------------------------------- setting the base value
create or replace function public.project_set_contract(
    p_project uuid,
    p_value numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
    v_owner uuid;
    v_new numeric;
begin
    select p.org_id, p.owner_id into v_org, v_owner
      from public.projects p
     where p.id = p_project and p.deleted_at is null;
    if v_org is null then
        raise exception 'المشروع مش موجود' using errcode = '22023';
    end if;
    if not (public.is_org_manager(v_org) or v_owner = auth.uid()) then
        raise exception 'مش مسموح لك تحدد سعر المقايسة للمشروع ده' using errcode = '42501';
    end if;

    v_new := case when p_value is null then null else round(p_value, 2) end;
    if v_new is not null and v_new < 0 then
        raise exception 'سعر المقايسة مش ينفع يكون بالسالب' using errcode = '22023';
    end if;

    update public.projects p
       set contract_value = v_new, updated_at = now()
     where p.id = p_project;

    return jsonb_build_object('project_id', p_project, 'contract_value', v_new);
end;
$$;

revoke all on function public.project_set_contract(uuid, numeric) from anon;
grant execute on function public.project_set_contract(uuid, numeric) to authenticated;

-- ------------------------------------------------------- adding a change
create or replace function public.project_add_contract_change(
    p_project uuid,
    p_amount numeric,
    p_kind text default 'variation',
    p_label text default null,
    p_changed_on date default null,
    p_note text default null,
    p_source uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
    v_owner uuid;
    v_amount numeric;
    v_kind text;
    v_label text;
    v_email text;
    v_row public.project_contract_changes;
begin
    select p.org_id, p.owner_id into v_org, v_owner
      from public.projects p
     where p.id = p_project and p.deleted_at is null;
    if v_org is null then
        raise exception 'المشروع مش موجود' using errcode = '22023';
    end if;
    if not (public.is_org_manager(v_org) or v_owner = auth.uid()) then
        raise exception 'مش مسموح لك تعدّل قيمة العقد للمشروع ده' using errcode = '42501';
    end if;

    v_amount := round(coalesce(p_amount, 0), 2);
    if v_amount = 0 then
        raise exception 'اكتب مبلغ التغيير، موجب للزيادة أو سالب للخصم' using errcode = '22023';
    end if;
    v_kind := coalesce(nullif(btrim(coalesce(p_kind, '')), ''), 'variation');
    if v_kind not in ('variation', 'certificate', 'other') then
        raise exception 'نوع التغيير مش معروف' using errcode = '22023';
    end if;
    v_label := nullif(btrim(coalesce(p_label, '')), '');
    if v_label is null then
        raise exception 'اكتب البيان: التغيير ده عن إيه' using errcode = '22023';
    end if;

    select u.email into v_email from auth.users u where u.id = auth.uid();

    insert into public.project_contract_changes (
        org_id, project_id, changed_on, label, amount, kind, note, source_id,
        created_by, created_by_email
    ) values (
        v_org, p_project, coalesce(p_changed_on, current_date), v_label, v_amount,
        v_kind, nullif(btrim(coalesce(p_note, '')), ''), p_source, auth.uid(), v_email
    ) returning * into v_row;

    return to_jsonb(v_row);
end;
$$;

revoke all on function public.project_add_contract_change(uuid, numeric, text, text, date, text, uuid) from anon;
grant execute on function public.project_add_contract_change(uuid, numeric, text, text, date, text, uuid) to authenticated;

create or replace function public.project_delete_contract_change(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_row public.project_contract_changes;
    v_owner uuid;
begin
    select * into v_row from public.project_contract_changes c where c.id = p_id;
    if v_row.id is null then
        raise exception 'التغيير مش موجود' using errcode = 'P0002';
    end if;
    select p.owner_id into v_owner from public.projects p where p.id = v_row.project_id;
    if not (public.is_org_manager(v_row.org_id) or v_owner = auth.uid() or v_row.created_by = auth.uid()) then
        raise exception 'مش مسموح لك تحذف التغيير ده' using errcode = '42501';
    end if;
    delete from public.project_contract_changes c where c.id = p_id;
    return jsonb_build_object('deleted', true);
end;
$$;

revoke all on function public.project_delete_contract_change(uuid) from anon;
grant execute on function public.project_delete_contract_change(uuid) to authenticated;

-- ------------------------------------------------- the changes of one project
create or replace function public.project_contract_changes(p_project uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
    v_owner uuid;
    v_base numeric;
    v_total numeric;
    v_rows jsonb;
begin
    select p.org_id, p.owner_id, p.contract_value into v_org, v_owner, v_base
      from public.projects p where p.id = p_project;
    if v_org is null then
        raise exception 'المشروع مش موجود' using errcode = '22023';
    end if;
    if not (public.is_org_manager(v_org) or v_owner = auth.uid()) then
        raise exception 'not allowed' using errcode = '42501';
    end if;

    select coalesce(jsonb_agg(to_jsonb(c) order by c.changed_on desc, c.created_at desc), '[]'::jsonb),
           coalesce(sum(c.amount), 0)
      into v_rows, v_total
      from public.project_contract_changes c
     where c.project_id = p_project;

    return jsonb_build_object(
        'project_id', p_project,
        'base', v_base,
        'changes_total', round(v_total, 2),
        -- القيمة الحالية = الأساسية + مجموع التغييرات
        'current', case when v_base is null then null else round(v_base + v_total, 2) end,
        'rows', v_rows
    );
end;
$$;

revoke all on function public.project_contract_changes(uuid) from anon;
grant execute on function public.project_contract_changes(uuid) to authenticated;

-- ------------------------------------- one project: value, cost, profit
-- Same function as 0032 with the selling side added. `contract_value` is the
-- current value (base + changes); `contract_base` and `contract_changes` say how
-- it got there. `profit` is null — never zero — when no base value is entered.
-- `takeoff` and `difference` stay as the reference figure they are.
create or replace function public.project_cost(p_project uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
    v_owner uuid;
    v_takeoff numeric := 0;
    v_base numeric;
    v_changes numeric := 0;
    v_contract numeric;
    v_material numeric := 0;
    v_labour numeric := 0;
    v_expense numeric := 0;
    v_unlinked numeric := 0;
    v_unpriced numeric := 0;
    v_actual numeric := 0;
    v_profit numeric;
    v_profit_pct numeric;
    v_rows jsonb;
begin
    select p.org_id, p.owner_id, coalesce(p.total, 0), p.contract_value
      into v_org, v_owner, v_takeoff, v_base
      from public.projects p where p.id = p_project;
    if v_org is null then
        raise exception 'project not found' using errcode = '22023';
    end if;
    if not (public.is_org_manager(v_org) or v_owner = auth.uid()) then
        raise exception 'not allowed' using errcode = '42501';
    end if;

    select coalesce(sum(c.amount), 0) into v_changes
      from public.project_contract_changes c
     where c.project_id = p_project;
    v_contract := case when v_base is null then null else round(v_base + v_changes, 2) end;

    select coalesce(sum(c.qty * coalesce(c.price, 0)), 0) into v_material
      from public.warehouse_issue_cost c
     where c.project_id = p_project;

    -- issues whose batch had no price at all: they are in the total at zero,
    -- which is a number that would read as free material unless it is said
    select count(distinct c.movement_id) into v_unpriced
      from public.warehouse_issue_cost c
     where c.project_id = p_project and c.price is null;

    select
        coalesce(sum(case when e.kind = 'labour' then e.amount else 0 end), 0),
        coalesce(sum(case when e.kind = 'expense' then e.amount else 0 end), 0)
      into v_labour, v_expense
      from public.project_expenses e
     where e.project_id = p_project;

    select coalesce(count(*), 0) into v_unlinked
      from public.warehouse_movements m
     where m.org_id = v_org and m.kind = 'out' and m.project_id is null;

    v_actual := round(v_material + v_labour + v_expense, 2);
    if v_contract is not null then
        v_profit := round(v_contract - v_actual, 2);
        v_profit_pct := case when v_contract > 0 then round(((v_contract - v_actual) / v_contract) * 100, 2) else null end;
    end if;

    select coalesce(jsonb_agg(row order by row->>'item'), '[]'::jsonb) into v_rows
      from (
        select jsonb_build_object(
                   'item', i.name,
                   'unit', i.unit,
                   'qty', round(sum(c.qty), 3),
                   'cost', round(sum(c.qty * coalesce(c.price, 0)), 2)
               ) as row
          from public.warehouse_issue_cost c
          join public.warehouse_items i on i.id = c.item_id
         where c.project_id = p_project
         group by i.name, i.unit
      ) s;

    return jsonb_build_object(
        'project_id', p_project,
        -- سعر المقايسة الحالي = الأساسية + التغييرات
        'contract_value', v_contract,
        'contract_base', v_base,
        'contract_changes', round(v_changes, 2),
        'actual', v_actual,
        'profit', v_profit,
        'profit_pct', v_profit_pct,
        -- المقايسة التقديرية: the app's own takeoff, kept as a reference
        'takeoff', round(v_takeoff, 2),
        'material', round(v_material, 2),
        'labour', round(v_labour, 2),
        'expenses', round(v_expense, 2),
        'difference', round(v_actual - v_takeoff, 2),
        'percent', case when v_takeoff > 0 then round(((v_actual - v_takeoff) / v_takeoff) * 100, 2) else null end,
        'unlinked_issues', v_unlinked,
        'unpriced_issues', v_unpriced,
        'items', v_rows
    );
end;
$$;

revoke all on function public.project_cost(uuid) from anon;
grant execute on function public.project_cost(uuid) to authenticated;

-- ------------------------------------------- every project: value, cost, profit
create or replace function public.project_costs()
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
                   'owner_email', u.email,
                   'updated_at', p.updated_at,
                   'contract_base', p.contract_value,
                   'contract_changes', round(coalesce(cc.total, 0), 2),
                   'contract_value', case when p.contract_value is null then null
                                          else round(p.contract_value + coalesce(cc.total, 0), 2) end,
                   'actual', round(coalesce(m.material, 0) + coalesce(e.labour, 0) + coalesce(e.expense, 0), 2),
                   'profit', case when p.contract_value is null then null
                                  else round(p.contract_value + coalesce(cc.total, 0)
                                             - (coalesce(m.material, 0) + coalesce(e.labour, 0) + coalesce(e.expense, 0)), 2) end,
                   'profit_pct', case when coalesce(p.contract_value, 0) + coalesce(cc.total, 0) > 0
                                      then round(((p.contract_value + coalesce(cc.total, 0)
                                                   - (coalesce(m.material, 0) + coalesce(e.labour, 0) + coalesce(e.expense, 0)))
                                                  / (p.contract_value + coalesce(cc.total, 0))) * 100, 2)
                                      else null end,
                   'takeoff', round(coalesce(p.total, 0), 2),
                   'material', round(coalesce(m.material, 0), 2),
                   'labour', round(coalesce(e.labour, 0), 2),
                   'expenses', round(coalesce(e.expense, 0), 2)
               ) as row
          from public.projects p
          join auth.users u on u.id = p.owner_id
          left join (
              select c.project_id, sum(c.qty * coalesce(c.price, 0)) as material
                from public.warehouse_issue_cost c
               group by c.project_id
          ) m on m.project_id = p.id
          left join (
              select e2.project_id,
                     sum(case when e2.kind = 'labour' then e2.amount else 0 end) as labour,
                     sum(case when e2.kind = 'expense' then e2.amount else 0 end) as expense
                from public.project_expenses e2
               group by e2.project_id
          ) e on e.project_id = p.id
          left join (
              select cc2.project_id, sum(cc2.amount) as total
                from public.project_contract_changes cc2
               group by cc2.project_id
          ) cc on cc.project_id = p.id
         where p.org_id = v_org
           and p.deleted_at is null
           and (p.owner_id = auth.uid() or public.is_org_manager(v_org))
      ) s;
    return v;
end;
$$;

revoke all on function public.project_costs() from anon;
grant execute on function public.project_costs() to authenticated;
