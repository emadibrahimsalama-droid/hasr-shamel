-- A cancelled issue is not material that left the store: the void row adds the
-- quantity back to the balance, so the issue it cancels must leave the FIFO
-- ledger too. Before this, warehouse_issue_cost only read kind = 'in'/'out'
-- and ignored 'void', so a cancelled issue stayed in the project's actual cost.

create or replace view public.warehouse_issue_cost
with (security_invoker = true) as
with voided as (
    select distinct m.void_of as movement_id
      from public.warehouse_movements m
     where m.kind = 'void' and m.void_of is not null
),
ledger as (
    select
        m.id,
        m.org_id,
        m.item_id,
        m.project_id,
        m.kind,
        m.direction,
        m.qty,
        m.unit_price,
        m.occurred_on,
        m.created_at,
        sum(case when m.kind = 'in' then m.qty else 0 end)
            over (partition by m.item_id order by m.occurred_on, m.created_at, m.id
                  rows between unbounded preceding and current row) as in_end,
        sum(case when m.kind = 'out' then m.qty else 0 end)
            over (partition by m.item_id order by m.occurred_on, m.created_at, m.id
                  rows between unbounded preceding and current row) as out_end
    from public.warehouse_movements m
    where m.kind in ('in', 'out')
      and not (m.kind = 'out' and m.id in (select v.movement_id from voided v))
),
batches as (
    select l.item_id, l.id, l.in_end, l.in_end - l.qty as in_start,
           coalesce(l.unit_price, i.price) as price
    from ledger l
    join public.warehouse_items i on i.id = l.item_id
    where l.kind = 'in'
),
issues as (
    select l.item_id, l.id, l.project_id, l.org_id, l.out_end,
           l.out_end - l.qty as out_start, l.occurred_on
    from ledger l
    where l.kind = 'out'
)
select
    s.id as movement_id,
    s.org_id,
    s.project_id,
    s.item_id,
    s.occurred_on,
    b.id as batch_id,
    greatest(0, least(b.in_end, s.out_end) - greatest(b.in_start, s.out_start)) as qty,
    b.price
from issues s
join batches b
  on b.item_id = s.item_id
 and least(b.in_end, s.out_end) > greatest(b.in_start, s.out_start);
