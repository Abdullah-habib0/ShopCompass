-- Run after creating and confirming both test users in Supabase Auth.
-- Use email addresses you control if testing email delivery. Update them below to match.
begin;

do $$
declare
  customer_a uuid;
  customer_b uuid;
begin
  select id into strict customer_a from auth.users where email = 'customer-a@shopcompass.example';
  select id into strict customer_b from auth.users where email = 'customer-b@shopcompass.example';

  insert into public.customer_orders (
    reference, customer_id, ordered_on, status, weight_kg, length_cm, width_cm, height_cm, warehouse, parcel_reference, destination
  ) values
    ('SC-261128-0042', customer_a, '2026-11-28', 'In customs', 1.8, 39, 26, 15, null, 'SCP-261204-0318', 'United States'),
    ('SC-261203-0087', customer_a, '2026-12-03', 'In warehouse', 1.25, 33, 21, 13, 'East warehouse', null, null),
    ('SC-261202-0065', customer_b, '2026-12-02', 'In warehouse', 1.5, 34, 22, 18, 'South warehouse', null, null),
    ('SC-261207-0108', customer_b, '2026-12-07', 'Ordered', 0.25, 12, 9, 7, null, null, null)
  on conflict (reference) do nothing;

  insert into public.customer_order_items (order_reference, product_id, quantity)
  select seed.reference, seed.product_id, seed.quantity
  from (values
    ('SC-261128-0042', customer_a, 'moss-68', 1),
    ('SC-261128-0042', customer_a, 'field-canvas', 1),
    ('SC-261203-0087', customer_a, 'court-82', 1),
    ('SC-261202-0065', customer_b, 'arc-lamp', 1),
    ('SC-261207-0108', customer_b, 'rice-barrier', 1)
  ) as seed(reference, customer_id, product_id, quantity)
  join public.customer_orders as orders
    on orders.reference = seed.reference and orders.customer_id = seed.customer_id
  on conflict (order_reference, product_id) do nothing;
exception when no_data_found then
  raise exception 'Create both test users in Supabase Auth before running the order seed.';
end;
$$;

commit;
