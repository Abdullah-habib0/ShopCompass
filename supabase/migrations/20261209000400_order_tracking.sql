begin;

create table public.customer_tracking_events (
  order_reference text not null references public.customer_orders (reference) on delete cascade,
  sequence smallint not null check (sequence > 0),
  status text not null check (status in (
    'Ordered', 'Purchased', 'In warehouse', 'Inspecting', 'Parcel packed', 'Shipped', 'In customs', 'Delivered', 'Issue'
  )),
  title text not null check (length(title) > 0),
  detail text not null,
  occurred_at timestamptz not null,
  primary key (order_reference, sequence)
);

alter table public.customer_tracking_events enable row level security;
revoke all on public.customer_tracking_events from public, anon, authenticated;
grant select on public.customer_tracking_events to authenticated;
create policy customer_reads_own_tracking_events on public.customer_tracking_events
for select to authenticated using (exists (
  select 1 from public.customer_orders as orders
  where orders.reference = customer_tracking_events.order_reference
    and orders.customer_id = (select auth.uid())
));

commit;
