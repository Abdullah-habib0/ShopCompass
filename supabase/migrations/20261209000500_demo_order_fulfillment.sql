begin;

alter table public.customer_orders
  drop constraint customer_orders_reference_check,
  add constraint customer_orders_reference_check check (reference ~ '^SC-[0-9]{6}-([0-9]{4}|[0-9A-F]{16})$'),
  add column demo_request_id uuid,
  add unique (customer_id, demo_request_id);

alter table public.customer_order_items
  add column unit_price_usd numeric(8,2) check (unit_price_usd > 0),
  add column selected_option text check (length(selected_option) between 1 and 80);

create table public.customer_parcels (
  reference text primary key check (reference ~ '^SCP-[0-9]{6}-[0-9A-F]{16}$'),
  customer_id uuid not null references auth.users (id) on delete cascade,
  destination text not null check (destination in (
    'United States', 'Canada', 'United Kingdom', 'Pakistan', 'Australia', 'Dubai, United Arab Emirates'
  )),
  weight_kg numeric(10,2) not null check (weight_kg > 0),
  packed_at timestamptz not null,
  shipped_at timestamptz,
  customs_at timestamptz,
  delivered_at timestamptz,
  unique (customer_id, reference)
);

alter table public.customer_orders
  add column consolidated_parcel_reference text,
  add foreign key (customer_id, consolidated_parcel_reference)
    references public.customer_parcels (customer_id, reference) on delete set null (consolidated_parcel_reference),
  add check (parcel_reference is null or consolidated_parcel_reference is null);
create index customer_orders_consolidated_parcel_idx on public.customer_orders (customer_id, consolidated_parcel_reference)
  where consolidated_parcel_reference is not null;

alter table public.customer_parcels enable row level security;
revoke all on public.customer_parcels from public, anon, authenticated;
grant select on public.customer_parcels to authenticated;
create policy customer_reads_own_parcels on public.customer_parcels
  for select to authenticated using (customer_id = (select auth.uid()));

-- Writes enter through these transactions so inventory checks, status changes and history commit together.
create function public.place_demo_order(p_request_id uuid, p_items jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  order_ref text;
  item_count integer;
  saved_count integer;
begin
  if owner_id is null then raise insufficient_privilege; end if;
  if p_request_id is null or jsonb_typeof(p_items) is distinct from 'array' then
    raise invalid_parameter_value;
  end if;
  item_count := jsonb_array_length(p_items);
  if item_count not between 1 and 20 then raise invalid_parameter_value; end if;

  perform pg_advisory_xact_lock(hashtextextended(owner_id::text, 0));
  select reference into order_ref from public.customer_orders
    where customer_id = owner_id and demo_request_id = p_request_id;
  if found then return order_ref; end if;

  if exists (select 1 from jsonb_array_elements(p_items) as item
    where jsonb_typeof(item) <> 'object'
      or coalesce(item->>'id', '') !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      or length(item->>'id') > 128
      or coalesce(item->>'quantity', '') !~ '^([1-9]|10)$'
      or coalesce(item->>'price', '') !~ '^[0-9]{1,6}(\.[0-9]{1,2})?$'
      or coalesce(length(btrim(item->>'option')), 0) not between 1 and 80)
    or (select count(distinct item->>'id') from jsonb_array_elements(p_items) as item) <> item_count then
    raise invalid_parameter_value;
  end if;

  order_ref := 'SC-' || to_char(current_date, 'YYMMDD') || '-' || upper(left(replace(gen_random_uuid()::text, '-', ''), 16));
  insert into public.customer_orders
    (reference, customer_id, demo_request_id, ordered_on, status, weight_kg, length_cm, width_cm, height_cm)
  select order_ref, owner_id, p_request_id, current_date, 'Ordered', sum((item->>'quantity')::integer) * 0.5, 30, 20,
    greatest(12, sum((item->>'quantity')::integer) * 4)
  from jsonb_array_elements(p_items) as item;
  insert into public.customer_order_items (order_reference, product_id, quantity, unit_price_usd, selected_option)
  select order_ref, product.id, (item->>'quantity')::integer, product.price, btrim(item->>'option')
  from jsonb_array_elements(p_items) as item
  join public.catalog_products as product on product.id = item->>'id'
  where product.stock <> 'Out of stock' and product.price = (item->>'price')::numeric
    and (item->>'quantity')::integer <= case product.stock when 'Low stock' then 2 else 10 end;
  get diagnostics saved_count = row_count;
  if saved_count <> item_count then raise sqlstate '55000'; end if;

  insert into public.customer_tracking_events values
    (order_ref, 1, 'Ordered', 'Ordered', 'ShopCompass received your demo order.', clock_timestamp());
  return order_ref;
end;
$$;

create function public.receive_demo_order(p_reference text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  current_status text;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  select status into current_status from public.customer_orders
  where reference = p_reference and customer_id = auth.uid() and demo_request_id is not null for update;
  if not found then raise no_data_found; end if;
  if current_status = 'In warehouse' then return; end if;
  if current_status <> 'Ordered' then raise sqlstate '55000'; end if;

  update public.customer_orders set status = 'In warehouse', warehouse = 'East warehouse'
    where reference = p_reference;
  insert into public.customer_tracking_events values
    (p_reference, 2, 'Purchased', 'Purchased', 'The demo seller confirmed the purchase.', clock_timestamp()),
    (p_reference, 3, 'In warehouse', 'Arrived at warehouse', 'East warehouse checked in the demo order.', clock_timestamp());
end;
$$;

create function public.consolidate_demo_orders(p_references text[], p_destination text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  selected_count integer;
  eligible_count integer;
  warehouse_count integer;
  total_weight numeric;
  parcel_ref text;
  event_time timestamptz;
begin
  if owner_id is null then raise insufficient_privilege; end if;
  if coalesce(cardinality(p_references), 0) not between 1 and 20
    or p_destination is null or p_destination not in (
      'United States', 'Canada', 'United Kingdom', 'Pakistan', 'Australia', 'Dubai, United Arab Emirates'
    ) then raise invalid_parameter_value; end if;

  with locked_orders as materialized (
    select reference, warehouse, weight_kg, status, parcel_reference, consolidated_parcel_reference
    from public.customer_orders where customer_id = owner_id and reference = any(p_references)
    order by reference for update
  )
  select count(*), count(*) filter (where status = 'In warehouse' and warehouse is not null
      and parcel_reference is null and consolidated_parcel_reference is null),
    count(distinct warehouse), sum(weight_kg)
  into selected_count, eligible_count, warehouse_count, total_weight from locked_orders;
  if selected_count <> cardinality(p_references) then raise no_data_found; end if;
  if eligible_count <> selected_count or warehouse_count <> 1 then
    -- A retry after a successful commit returns the existing parcel for the same selection and destination.
    select parcel.reference into parcel_ref
    from public.customer_parcels as parcel
    join public.customer_orders as member on member.customer_id = parcel.customer_id
      and member.consolidated_parcel_reference = parcel.reference
    where parcel.customer_id = owner_id and parcel.destination = p_destination
    group by parcel.reference
    having count(*) = selected_count and bool_and(member.reference = any(p_references));
    if found then return parcel_ref; end if;
    raise sqlstate '55000';
  end if;

  parcel_ref := 'SCP-' || to_char(current_date, 'YYMMDD') || '-' || upper(left(replace(gen_random_uuid()::text, '-', ''), 16));
  event_time := clock_timestamp();
  insert into public.customer_parcels (reference, customer_id, destination, weight_kg, packed_at)
    values (parcel_ref, owner_id, p_destination, total_weight, event_time);
  update public.customer_orders set consolidated_parcel_reference = parcel_ref, status = 'Parcel packed'
    where customer_id = owner_id and reference = any(p_references);
  insert into public.customer_tracking_events
  select member.reference, coalesce(max(event.sequence), 0) + 1, 'Parcel packed', 'Parcel packed',
    'The warehouse packed this order into your demo parcel.', event_time
  from public.customer_orders as member
  left join public.customer_tracking_events as event on event.order_reference = member.reference
  where member.customer_id = owner_id and member.consolidated_parcel_reference = parcel_ref
  group by member.reference;
  return parcel_ref;
end;
$$;

create function public.advance_demo_parcel(p_reference text, p_expected text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  parcel public.customer_parcels%rowtype;
  current_status text;
  next_status text;
  event_detail text;
  event_time timestamptz;
begin
  if owner_id is null then raise insufficient_privilege; end if;
  select * into parcel from public.customer_parcels
    where reference = p_reference and customer_id = owner_id for update;
  if not found then raise no_data_found; end if;
  current_status := case when parcel.delivered_at is not null then 'Delivered'
    when parcel.customs_at is not null then 'In customs' when parcel.shipped_at is not null then 'Shipped' else 'Parcel packed' end;
  if current_status is distinct from p_expected then raise sqlstate '55000'; end if;
  case current_status
    when 'Parcel packed' then next_status := 'Shipped'; event_detail := 'The demo carrier collected the parcel.';
    when 'Shipped' then next_status := 'In customs'; event_detail := 'The demo parcel reached destination customs.';
    when 'In customs' then next_status := 'Delivered'; event_detail := 'The demo carrier recorded delivery.';
    else raise sqlstate '55000';
  end case;
  event_time := clock_timestamp();
  update public.customer_parcels set
    shipped_at = case when next_status = 'Shipped' then event_time else shipped_at end,
    customs_at = case when next_status = 'In customs' then event_time else customs_at end,
    delivered_at = case when next_status = 'Delivered' then event_time else delivered_at end
  where reference = p_reference;
  update public.customer_orders set status = next_status
    where customer_id = owner_id and consolidated_parcel_reference = p_reference;
  insert into public.customer_tracking_events
  select member.reference, coalesce(max(event.sequence), 0) + 1, next_status, next_status, event_detail, event_time
  from public.customer_orders as member
  left join public.customer_tracking_events as event on event.order_reference = member.reference
  where member.customer_id = owner_id and member.consolidated_parcel_reference = p_reference
  group by member.reference;
end;
$$;

revoke all on function public.place_demo_order(uuid, jsonb), public.receive_demo_order(text),
  public.consolidate_demo_orders(text[], text), public.advance_demo_parcel(text, text) from public, anon, authenticated;
grant execute on function public.place_demo_order(uuid, jsonb), public.receive_demo_order(text),
  public.consolidate_demo_orders(text[], text), public.advance_demo_parcel(text, text) to authenticated;

commit;
