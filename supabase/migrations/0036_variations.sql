-- أوامر التغيير: a signed order that moves the contract value.
--
-- An approved variation order is a change to the price he agreed with the owner,
-- so it writes its own row into `project_contract_changes` — the ledger the cost
-- screen already measures the profit on. A pending one is recorded and shown but
-- does not move the price until it is approved, and rejecting an approved order
-- takes its row back out. Every variation keeps its status, who decided it and
-- when, so the screen can show what is approved and what is still hanging.

create table if not exists public.project_variations (
    id               uuid primary key default gen_random_uuid(),
    org_id           uuid not null references public.organisations (id) on delete cascade,
    project_id       uuid not null references public.projects (id) on delete cascade,
    seq              integer not null check (seq > 0),
    issued_on        date not null default current_date,
    title            text not null,
    note             text,
    -- signed: a positive amount adds to the contract, a negative one takes off
    amount           numeric(14, 2) not null,
    status           text not null default 'pending' check (status in ('approved', 'pending', 'rejected')),
    decided_by       uuid references auth.users (id),
    decided_by_email text,
    decided_at       timestamptz,
    decision_note    text,
    created_by       uuid not null references auth.users (id),
    created_by_email text,
    created_at       timestamptz not null default now(),
    constraint project_variations_title_not_blank check (length(btrim(title)) > 0),
    constraint project_variations_amount_not_zero check (amount <> 0),
    constraint project_variations_seq_uniq unique (project_id, seq)
);

create index if not exists project_variations_project_idx
    on public.project_variations (project_id, issued_on desc, created_at desc);

alter table public.project_variations enable row level security;

drop policy if exists project_variations_select on public.project_variations;
create policy project_variations_select on public.project_variations
    for select to authenticated
    using (
        public.is_org_member(org_id)
        and exists (
            select 1 from public.projects p
            where p.id = project_id
              and (p.owner_id = auth.uid() or public.is_org_manager(p.org_id))
        )
    );

drop policy if exists project_variations_insert on public.project_variations;
create policy project_variations_insert on public.project_variations
    for insert to authenticated
    with check (
        created_by = auth.uid()
        and exists (
            select 1 from public.projects p
            where p.id = project_id
              and (p.owner_id = auth.uid() or public.is_org_manager(p.org_id))
        )
    );

drop policy if exists project_variations_delete on public.project_variations;
create policy project_variations_delete on public.project_variations
    for delete to authenticated
    using (created_by = auth.uid() or public.is_org_manager(org_id));

grant select, insert, delete on public.project_variations to authenticated;

-- the ledger row an approved order owns. One place, so an order can never have
-- two rows and a rejected order can never leave one behind.
create or replace function public.project_variation_sync(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v public.project_variations;
    v_label text;
    v_email text;
begin
    select * into v from public.project_variations x where x.id = p_id;
    if v.id is null then
        return;
    end if;

    -- the order stopped being approved: its row comes back out of the ledger
    if v.status <> 'approved' then
        delete from public.project_contract_changes c
         where c.project_id = v.project_id and c.source_id = v.id;
        return;
    end if;

    v_label := format('أمر تغيير %s — %s', v.seq, v.title);
    select u.email into v_email from auth.users u where u.id = auth.uid();

    -- update the row this order already wrote, or write the first one
    update public.project_contract_changes c
       set amount = v.amount,
           label = v_label,
           changed_on = v.issued_on,
           note = v.note
     where c.project_id = v.project_id and c.source_id = v.id;

    if not found then
        insert into public.project_contract_changes (
            org_id, project_id, changed_on, label, amount, kind, note, source_id,
            created_by, created_by_email
        ) values (
            v.org_id, v.project_id, v.issued_on, v_label, v.amount, 'variation',
            v.note, v.id, v.created_by, v.created_by_email
        );
    end if;
end;
$$;

revoke all on function public.project_variation_sync(uuid) from anon;

-- ---------------------------------------------------------- adding an order
create or replace function public.project_variation_add(
    p_project uuid,
    p_amount numeric,
    p_title text,
    p_issued_on date default null,
    p_status text default 'pending',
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
    v_amount numeric;
    v_title text;
    v_status text;
    v_seq integer;
    v_email text;
    v_row public.project_variations;
begin
    select p.org_id, p.owner_id into v_org, v_owner
      from public.projects p
     where p.id = p_project and p.deleted_at is null;
    if v_org is null then
        raise exception 'المشروع مش موجود' using errcode = '22023';
    end if;
    if not (public.is_org_manager(v_org) or v_owner = auth.uid()) then
        raise exception 'مش مسموح لك تعمل أمر تغيير للمشروع ده' using errcode = '42501';
    end if;

    v_amount := round(coalesce(p_amount, 0), 2);
    if v_amount = 0 then
        raise exception 'اكتب مبلغ أمر التغيير، موجب للزيادة أو سالب للخصم' using errcode = '22023';
    end if;
    v_title := nullif(btrim(coalesce(p_title, '')), '');
    if v_title is null then
        raise exception 'اكتب بيان أمر التغيير' using errcode = '22023';
    end if;
    v_status := coalesce(nullif(btrim(coalesce(p_status, '')), ''), 'pending');
    if v_status not in ('approved', 'pending', 'rejected') then
        raise exception 'حالة أمر التغيير مش معروفة' using errcode = '22023';
    end if;

    perform pg_advisory_xact_lock(hashtextextended('variation:' || p_project::text, 0));

    select coalesce(max(x.seq), 0) + 1 into v_seq
      from public.project_variations x
     where x.project_id = p_project;

    select u.email into v_email from auth.users u where u.id = auth.uid();

    insert into public.project_variations (
        org_id, project_id, seq, issued_on, title, note, amount, status,
        decided_by, decided_by_email, decided_at, created_by, created_by_email
    ) values (
        v_org, p_project, v_seq, coalesce(p_issued_on, current_date), v_title,
        nullif(btrim(coalesce(p_note, '')), ''), v_amount, v_status,
        case when v_status = 'approved' then auth.uid() else null end,
        case when v_status = 'approved' then v_email else null end,
        case when v_status = 'approved' then now() else null end,
        auth.uid(), v_email
    ) returning * into v_row;

    perform public.project_variation_sync(v_row.id);

    select * into v_row from public.project_variations x where x.id = v_row.id;
    return to_jsonb(v_row);
end;
$$;

revoke all on function public.project_variation_add(uuid, numeric, text, date, text, text) from anon;
grant execute on function public.project_variation_add(uuid, numeric, text, date, text, text) to authenticated;

-- ------------------------------------------------- deciding on an order
create or replace function public.project_variation_decide(
    p_id uuid,
    p_status text,
    p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v public.project_variations;
    v_status text;
    v_email text;
begin
    select * into v from public.project_variations x where x.id = p_id;
    if v.id is null then
        raise exception 'أمر التغيير مش موجود' using errcode = 'P0002';
    end if;
    if not (public.is_org_manager(v.org_id) or exists (
        select 1 from public.projects p where p.id = v.project_id and p.owner_id = auth.uid()
    )) then
        raise exception 'مش مسموح لك تعتمد أمر التغيير ده' using errcode = '42501';
    end if;

    v_status := coalesce(nullif(btrim(coalesce(p_status, '')), ''), 'pending');
    if v_status not in ('approved', 'pending', 'rejected') then
        raise exception 'حالة أمر التغيير مش معروفة' using errcode = '22023';
    end if;

    select u.email into v_email from auth.users u where u.id = auth.uid();

    update public.project_variations x
       set status = v_status,
           decision_note = nullif(btrim(coalesce(p_note, '')), ''),
           decided_by = case when v_status = 'pending' then null else auth.uid() end,
           decided_by_email = case when v_status = 'pending' then null else v_email end,
           decided_at = case when v_status = 'pending' then null else now() end
     where x.id = p_id;

    perform public.project_variation_sync(p_id);

    select * into v from public.project_variations x where x.id = p_id;
    return to_jsonb(v);
end;
$$;

revoke all on function public.project_variation_decide(uuid, text, text) from anon;
grant execute on function public.project_variation_decide(uuid, text, text) to authenticated;

create or replace function public.project_variation_delete(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v public.project_variations;
begin
    select * into v from public.project_variations x where x.id = p_id;
    if v.id is null then
        raise exception 'أمر التغيير مش موجود' using errcode = 'P0002';
    end if;
    if not (public.is_org_manager(v.org_id) or exists (
        select 1 from public.projects p where p.id = v.project_id and p.owner_id = auth.uid()
    )) then
        raise exception 'مش مسموح لك تحذف أمر التغيير ده' using errcode = '42501';
    end if;
    delete from public.project_contract_changes c where c.project_id = v.project_id and c.source_id = v.id;
    delete from public.project_variations x where x.id = p_id;
    return jsonb_build_object('deleted', true);
end;
$$;

revoke all on function public.project_variation_delete(uuid) from anon;
grant execute on function public.project_variation_delete(uuid) to authenticated;

-- ------------------------------------------------- the orders of one project
create or replace function public.project_variations(p_project uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
    v_owner uuid;
    v_rows jsonb;
    v_approved numeric;
    v_pending numeric;
    v_rejected numeric;
    v_count integer;
begin
    select p.org_id, p.owner_id into v_org, v_owner
      from public.projects p where p.id = p_project;
    if v_org is null then
        raise exception 'المشروع مش موجود' using errcode = '22023';
    end if;
    if not (public.is_org_manager(v_org) or v_owner = auth.uid()) then
        raise exception 'not allowed' using errcode = '42501';
    end if;

    select coalesce(jsonb_agg(to_jsonb(x) order by x.seq desc), '[]'::jsonb),
           coalesce(sum(case when x.status = 'approved' then x.amount else 0 end), 0),
           coalesce(sum(case when x.status = 'pending' then x.amount else 0 end), 0),
           coalesce(sum(case when x.status = 'rejected' then x.amount else 0 end), 0),
           coalesce(count(*), 0)
      into v_rows, v_approved, v_pending, v_rejected, v_count
      from public.project_variations x
     where x.project_id = p_project;

    return jsonb_build_object(
        'project_id', p_project,
        'count', v_count,
        'approved_total', round(v_approved, 2),
        'pending_total', round(v_pending, 2),
        'rejected_total', round(v_rejected, 2),
        'rows', v_rows
    );
end;
$$;

revoke all on function public.project_variations(uuid) from anon;
grant execute on function public.project_variations(uuid) to authenticated;

-- ------------------------------------------- the cost screen sees the orders too
-- Same function as 0033 with the variation totals added: what is approved (and
-- therefore already inside the contract value) and what is still hanging, so the
-- screen, the report and the sheet can say both without a second round trip.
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
    v_var_approved numeric := 0;
    v_var_pending numeric := 0;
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

    select coalesce(sum(case when x.status = 'approved' then x.amount else 0 end), 0),
           coalesce(sum(case when x.status = 'pending' then x.amount else 0 end), 0)
      into v_var_approved, v_var_pending
      from public.project_variations x
     where x.project_id = p_project;

    select coalesce(sum(c.qty * coalesce(c.price, 0)), 0) into v_material
      from public.warehouse_issue_cost c
     where c.project_id = p_project;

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
        'contract_value', v_contract,
        'contract_base', v_base,
        'contract_changes', round(v_changes, 2),
        'variations_approved', round(v_var_approved, 2),
        'variations_pending', round(v_var_pending, 2),
        'actual', v_actual,
        'profit', v_profit,
        'profit_pct', v_profit_pct,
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
