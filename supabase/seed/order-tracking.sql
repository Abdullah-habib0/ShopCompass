-- Run after customer-orders.sql. This seed updates sample events only.
begin;

with stages (sequence, status, title, hours, detail) as (
  values
    (1, 'Ordered', 'Ordered', 0, 'ShopCompass received the order.'),
    (2, 'Purchased', 'Purchased', 5, 'The seller confirmed the purchase.'),
    (3, 'In warehouse', 'Arrived at warehouse', 41, 'The warehouse checked the item in.'),
    (4, 'Inspecting', 'Inspection', 46, 'The warehouse recorded the visible condition.'),
    (5, 'Parcel packed', 'Parcel packed', 84, 'The parcel was packed and measured.'),
    (6, 'Shipped', 'Shipped', 121, 'The carrier collected the parcel.'),
    (7, 'In customs', 'Customs', 172, 'The destination authority is processing the parcel.'),
    (8, 'Delivered', 'Delivered', 219, 'The carrier recorded the delivery.')
)
insert into public.customer_tracking_events (order_reference, sequence, status, title, detail, occurred_at)
select orders.reference, stage.sequence, stage.status, stage.title, stage.detail,
  ((orders.ordered_on + time '09:00') at time zone 'UTC') + make_interval(hours => stage.hours)
from public.customer_orders as orders
join stages as current_stage on current_stage.status = orders.status
join stages as stage on stage.sequence <= current_stage.sequence
where orders.reference in ('SC-261128-0042', 'SC-261203-0087', 'SC-261202-0065', 'SC-261207-0108')
on conflict (order_reference, sequence) do nothing;

commit;
