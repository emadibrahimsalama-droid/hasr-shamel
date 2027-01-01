-- قفل الأسعار وسجل التدقيق: a price that was agreed stops moving, and every
-- change to money leaves a name and a time behind it.
--
-- 1. A locked item price can only be changed by the owner. The lock is its own
--    row, so it says who locked it and when, and unlocking is a decision of its
--    own rather than a silent edit.
-- 2. One audit table records what happened to the rows that carry money — a
--    price set or locked, a certificate deleted, a labour entry deleted, a
--    contract change added or removed, a variation decided. Written by triggers
--    on the tables themselves, so a change made by any path is recorded, not
--    only the ones the screen remembers to write.

-- ------------------------------------------------------------- price locks
create table if not exists public.price_locks (
    id          uuid primary key default gen_random_uuid(),
    org_id      uuid not null references public.organisations (id) on delete cascade,
    item_id     uuid not null references public.warehouse_items (id) on delete cascade,
    price       numeric(14, 4),
    note        text,
    locked_by   uuid not null references auth.users (id),
    locked_by_email text,
    locked_at   timestamptz not null default now(),
    constraint price_locks_item_uniq unique (item_id)
);

alter table public.price_locks enable row level security;

drop policy if exists price_locks_select on public.price_locks;
create policy price_locks_select on public.price_locks
    for select to authenticated
    using (public.is_org_member(org_id));

drop policy if exists price_locks_insert on public.price_locks;
create policy price_locks_insert on public.price_locks
    for insert to authenticated
    with check (locked_by = auth.uid() and public.is_org_manager(org_id));

drop policy if exists price_locks_delete on public.price_locks;
create policy price_locks_delete on public.price_locks
    for delete to authenticated
    using (public.is_org_manager(org_id));

grant select, insert, delete on public.price_locks to authenticated;

-- the price of a locked item stops here unless the owner says otherwise
create or replace function public.warehouse_set_item_price(p_item_id uuid, p_price numeric)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
    v_lock public.price_locks;
begin
    v_org := public.warehouse_guard(true);

    select * into v_lock from public.price_locks l where l.item_id = p_item_id;
    if v_lock.id is not null and not public.is_org_owner(v_org) then
        raise exception 'سعر الصنف ده مقفول من % — تعديله للمالك بس',
            coalesce(v_lock.locked_by_email, 'المالك') using errcode = '42501';
    end if;

    update public.warehouse_items i
       set price = nullif(round(coalesce(p_price, 0), 4), 0)
     where i.id = p_item_id and i.org_id = v_org;
    if not found then
        raise exception 'الصنف مش موجود' using errcode = 'P0002';
    end if;
    return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.warehouse_set_item_price(uuid, numeric) from anon;
grant execute on function public.warehouse_set_item_price(uuid, numeric) to authenticated;

create or replace function public.warehouse_lock_item_price(p_item_id uuid, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
    v_item public.warehouse_items;
    v_email text;
    v_row public.price_locks;
begin
    v_org := public.warehouse_guard(true);
    if not public.is_org_owner(v_org) then
        raise exception 'قفل السعر للمالك بس' using errcode = '42501';
    end if;
    select * into v_item from public.warehouse_items i where i.id = p_item_id and i.org_id = v_org;
    if v_item.id is null then
        raise exception 'الصنف مش موجود' using errcode = 'P0002';
    end if;
    if v_item.price is null then
        raise exception 'الصنف مالوش سعر محفوظ، حدد السعر الأول وبعدها اقفله' using errcode = '22023';
    end if;
    select u.email into v_email from auth.users u where u.id = auth.uid();
    insert into public.price_locks (org_id, item_id, price, note, locked_by, locked_by_email)
    values (v_org, p_item_id, v_item.price, nullif(btrim(coalesce(p_note, '')), ''), auth.uid(), v_email)
    on conflict (item_id) do update
        set price = excluded.price, note = excluded.note,
            locked_by = excluded.locked_by, locked_by_email = excluded.locked_by_email,
            locked_at = now()
    returning * into v_row;
    return to_jsonb(v_row);
end;
$$;

revoke all on function public.warehouse_lock_item_price(uuid, text) from anon;
grant execute on function public.warehouse_lock_item_price(uuid, text) to authenticated;

create or replace function public.warehouse_unlock_item_price(p_item_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
begin
    v_org := public.warehouse_guard(true);
    if not public.is_org_owner(v_org) then
        raise exception 'فتح قفل السعر للمالك بس' using errcode = '42501';
    end if;
    delete from public.price_locks l where l.item_id = p_item_id and l.org_id = v_org;
    return jsonb_build_object('unlocked', true);
end;
$$;

revoke all on function public.warehouse_unlock_item_price(uuid) from anon;
grant execute on function public.warehouse_unlock_item_price(uuid) to authenticated;

-- ------------------------------------------------------------ audit trail
create table if not exists public.audit_log (
    id          bigserial primary key,
    org_id      uuid references public.organisations (id) on delete cascade,
    project_id  uuid,
    entity      text not null,
    entity_id   text,
    action      text not null,
    summary     text,
    details     jsonb,
    actor       uuid,
    actor_email text,
    at          timestamptz not null default now()
);

create index if not exists audit_log_org_idx on public.audit_log (org_id, at desc);
create index if not exists audit_log_project_idx on public.audit_log (project_id, at desc);

alter table public.audit_log enable row level security;

-- the company reads its own trail; only the owner and a manager see it
drop policy if exists audit_log_select on public.audit_log;
create policy audit_log_select on public.audit_log
    for select to authenticated
    using (public.is_org_member(org_id) and public.is_org_manager(org_id));

grant select on public.audit_log to authenticated;

-- One trigger for every table that carries money. It writes what changed, who
-- changed it and which project it belongs to; the summary is the one line a
-- person reads, and details keep the figures.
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

revoke all on function public.audit_row() from anon;

drop trigger if exists audit_project_certificates on public.project_certificates;
create trigger audit_project_certificates
    after insert or delete on public.project_certificates
    for each row execute function public.audit_row();

drop trigger if exists audit_project_expenses on public.project_expenses;
create trigger audit_project_expenses
    after insert or delete on public.project_expenses
    for each row execute function public.audit_row();

drop trigger if exists audit_project_contract_changes on public.project_contract_changes;
create trigger audit_project_contract_changes
    after insert or update or delete on public.project_contract_changes
    for each row execute function public.audit_row();

drop trigger if exists audit_project_variations on public.project_variations;
create trigger audit_project_variations
    after insert or update or delete on public.project_variations
    for each row execute function public.audit_row();

drop trigger if exists audit_warehouse_items on public.warehouse_items;
create trigger audit_warehouse_items
    after update of price on public.warehouse_items
    for each row execute function public.audit_row();

drop trigger if exists audit_price_locks on public.price_locks;
create trigger audit_price_locks
    after insert or delete on public.price_locks
    for each row execute function public.audit_row();

-- the screen reads one project's trail, or the whole company's when no project
create or replace function public.audit_trail(p_project uuid default null, p_limit integer default 200)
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
    if v_org is null or not public.is_org_manager(v_org) then
        raise exception 'سجل التدقيق للمالك والمدير بس' using errcode = '42501';
    end if;
    select coalesce(jsonb_agg(row order by row->>'at' desc), '[]'::jsonb) into v
      from (
        select jsonb_build_object(
                   'id', a.id,
                   'at', a.at,
                   'entity', a.entity,
                   'action', a.action,
                   'summary', a.summary,
                   'actor_email', a.actor_email,
                   'project_id', a.project_id,
                   'project', (select p.name from public.projects p where p.id = a.project_id)
               ) as row
          from public.audit_log a
         where a.org_id = v_org
           and (p_project is null or a.project_id = p_project)
         order by a.at desc
         limit greatest(coalesce(p_limit, 200), 1)
      ) s;
    return v;
end;
$$;

revoke all on function public.audit_trail(uuid, integer) from anon;
grant execute on function public.audit_trail(uuid, integer) to authenticated;
