begin;

create table public.customer_orders (
  reference text primary key check (reference ~ '^SC-[0-9]{6}-[0-9]{4}$'),
  customer_id uuid not null references auth.users (id) on delete cascade,
  ordered_on date not null,
  status text not null check (status in (
    'Ordered', 'Purchased', 'In warehouse', 'Inspecting', 'Parcel packed', 'Shipped', 'In customs', 'Delivered', 'Issue'
  )),
  weight_kg numeric(8, 2) not null check (weight_kg > 0),
  length_cm numeric(8, 2) not null check (length_cm > 0),
  width_cm numeric(8, 2) not null check (width_cm > 0),
  height_cm numeric(8, 2) not null check (height_cm > 0),
  warehouse text check (warehouse in ('East warehouse', 'South warehouse')),
  parcel_reference text unique check (parcel_reference ~ '^SCP-[0-9]{6}-[0-9]{4}$'),
  destination text,
  constraint customer_order_parcel_fields check ((parcel_reference is null) = (destination is null))
);
create index customer_orders_customer_date_idx on public.customer_orders (customer_id, ordered_on desc);

create table public.customer_order_items (
  order_reference text not null references public.customer_orders (reference) on delete cascade,
  product_id text not null check (product_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  quantity integer not null check (quantity > 0),
  primary key (order_reference, product_id)
);

alter table public.customer_orders enable row level security;
alter table public.customer_order_items enable row level security;

revoke all on public.customer_orders, public.customer_order_items from public, anon, authenticated;
grant select on public.customer_orders, public.customer_order_items to authenticated;

create policy customer_reads_own_orders on public.customer_orders
for select to authenticated
using (customer_id = (select auth.uid()));

create policy customer_reads_own_order_items on public.customer_order_items
for select to authenticated
using (exists (
  select 1
  from public.customer_orders as orders
  where orders.reference = customer_order_items.order_reference
    and orders.customer_id = (select auth.uid())
));

commit;
