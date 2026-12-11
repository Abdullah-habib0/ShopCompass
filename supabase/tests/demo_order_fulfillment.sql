-- Run against a local database after the migrations and catalog seed.
begin;

insert into auth.users (id, email) values
  ('f5000000-0000-4000-8000-000000000001', 'fulfillment-a@shopcompass.example'),
  ('f5000000-0000-4000-8000-000000000002', 'fulfillment-b@shopcompass.example');

insert into public.customer_orders
  (reference, customer_id, ordered_on, status, warehouse, weight_kg, length_cm, width_cm, height_cm)
values
  ('SC-991231-9501', 'f5000000-0000-4000-8000-000000000001', current_date, 'In warehouse', 'South warehouse', 1, 10, 10, 10),
  ('SC-991231-9502', 'f5000000-0000-4000-8000-000000000002', current_date, 'In warehouse', 'East warehouse', 1, 10, 10, 10);

set local role anon;
do $$
begin
  begin
    perform public.place_demo_order('f5000000-0000-4000-8000-000000000003', '[]');
    raise exception 'Anonymous placement succeeded';
  exception when insufficient_privilege then null;
  end;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f5000000-0000-4000-8000-000000000001', true);
do $$
declare
  first_reference text;
  second_reference text;
  packed_reference text;
  bag jsonb := '[{"id":"field-canvas","quantity":1,"price":24,"option":"Sand · One size"}]';
begin
  begin
    perform public.place_demo_order('f5000000-0000-4000-8000-000000000003',
      '[{"id":"studio-sleeve","quantity":1,"price":21,"option":"Sand · One size"}]');
    raise exception 'Out-of-stock order succeeded';
  exception when object_not_in_prerequisite_state then null;
  end;
  begin
    perform public.place_demo_order('f5000000-0000-4000-8000-000000000003',
      '[{"id":"field-canvas","quantity":1,"price":1,"option":"Sand · One size"}]');
    raise exception 'Incorrect price was accepted';
  exception when object_not_in_prerequisite_state then null;
  end;
  -- Options follow the storefront: the listing's own label, or "<colour> · <size>" with the product's sizes.
  begin
    perform public.place_demo_order('f5000000-0000-4000-8000-000000000003',
      '[{"id":"field-canvas","quantity":1,"price":24,"option":"Size XXXL"}]');
    raise exception 'An option the product does not offer was accepted';
  exception when object_not_in_prerequisite_state then null;
  end;
  begin
    perform public.place_demo_order('f5000000-0000-4000-8000-000000000003',
      '[{"id":"court-82","quantity":1,"price":58,"option":"Ivory · One size"}]');
    raise exception 'A sneaker was ordered without a shoe size';
  exception when object_not_in_prerequisite_state then null;
  end;
  if (select count(*) from public.customer_orders) <> 1 then raise exception 'Invalid cart left a partial order'; end if;

  first_reference := public.place_demo_order('f5000000-0000-4000-8000-000000000003', bag);
  if public.place_demo_order('f5000000-0000-4000-8000-000000000003', bag) <> first_reference
    or (select count(*) from public.customer_orders) <> 2 then raise exception 'Order retry created a duplicate'; end if;
  if not exists (select 1 from public.customer_order_items where order_reference = first_reference
    and unit_price_usd = 24 and selected_option = 'Sand · One size') then raise exception 'Order snapshot missing'; end if;
  second_reference := public.place_demo_order('f5000000-0000-4000-8000-000000000004',
    '[{"id":"moss-68","quantity":2,"price":64,"option":"Original · One size"}]');

  begin
    perform public.consolidate_demo_orders(array[first_reference], 'Canada');
    raise exception 'Unreceived order was packed';
  exception when object_not_in_prerequisite_state then null;
  end;
  perform public.receive_demo_order(first_reference);
  perform public.receive_demo_order(second_reference);
  perform public.receive_demo_order(first_reference);
  if (select count(*) from public.customer_tracking_events where order_reference = first_reference) <> 3 then
    raise exception 'Check-in did not record each stage once';
  end if;
  begin
    perform public.consolidate_demo_orders(array[first_reference, 'SC-991231-9502'], 'Canada');
    raise exception 'Cross-owner parcel succeeded';
  exception when no_data_found then null;
  end;
  begin
    perform public.consolidate_demo_orders(array[first_reference, 'SC-991231-9501'], 'Canada');
    raise exception 'Cross-warehouse parcel succeeded';
  exception when object_not_in_prerequisite_state then null;
  end;

  packed_reference := public.consolidate_demo_orders(array[first_reference, second_reference], 'Canada');
  if public.consolidate_demo_orders(array[second_reference, first_reference], 'Canada') <> packed_reference then
    raise exception 'Parcel retry created a duplicate';
  end if;
  if (select count(*) from public.customer_parcels) <> 1 or
    (select count(*) from public.customer_orders where consolidated_parcel_reference = packed_reference) <> 2 then
    raise exception 'Parcel members were not saved';
  end if;
  begin
    perform public.consolidate_demo_orders(array[first_reference], 'Canada');
    raise exception 'Packed order was packed into a second parcel';
  exception when object_not_in_prerequisite_state then null;
  end;
  begin
    update public.customer_parcels set delivered_at = now() where reference = packed_reference;
    raise exception 'Direct parcel update succeeded';
  exception when insufficient_privilege then null;
  end;
  perform public.advance_demo_parcel(packed_reference, 'Parcel packed');
  begin
    perform public.advance_demo_parcel(packed_reference, 'Parcel packed');
    raise exception 'Stale tracking request advanced twice';
  exception when object_not_in_prerequisite_state then null;
  end;
  perform public.advance_demo_parcel(packed_reference, 'Shipped');
  perform public.advance_demo_parcel(packed_reference, 'In customs');
  if not exists (select 1 from public.customer_parcels where reference = packed_reference
    and weight_kg = 1.50 and packed_at <= shipped_at and shipped_at <= customs_at and customs_at <= delivered_at)
    or (select count(*) from public.customer_orders where consolidated_parcel_reference = packed_reference and status = 'Delivered') <> 2
    or (select count(*) from public.customer_tracking_events where order_reference in (first_reference, second_reference)) <> 14 then
    raise exception 'Parcel delivery or its order history did not persist';
  end if;

  perform set_config('request.jwt.claim.sub', 'f5000000-0000-4000-8000-000000000002', true);
  if exists (select 1 from public.customer_parcels) or exists (select 1 from public.customer_orders where reference = first_reference) then
    raise exception 'Customer B could read Customer A records';
  end if;
  begin
    perform public.advance_demo_parcel(packed_reference, 'In customs');
    raise exception 'Customer B advanced Customer A parcel';
  exception when no_data_found then null;
  end;
  begin
    perform public.receive_demo_order(first_reference);
    raise exception 'Customer B checked in Customer A order';
  exception when no_data_found then null;
  end;
end;
$$;

rollback;
