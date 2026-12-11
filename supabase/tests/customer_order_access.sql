-- A rollback-only check for the schema and RLS policies.
begin;

insert into auth.users (id, email) values
  ('f0000000-0000-4000-8000-000000000001', 'rls-a@shopcompass.example'),
  ('f0000000-0000-4000-8000-000000000002', 'rls-b@shopcompass.example');

insert into public.customer_orders (reference, customer_id, ordered_on, status, weight_kg, length_cm, width_cm, height_cm) values
  ('SC-991231-9901', 'f0000000-0000-4000-8000-000000000001', '2026-12-01', 'Ordered', 1, 10, 10, 10),
  ('SC-991231-9902', 'f0000000-0000-4000-8000-000000000002', '2026-12-01', 'Ordered', 1, 10, 10, 10);

insert into public.customer_order_items values
  ('SC-991231-9901', 'field-canvas', 1),
  ('SC-991231-9902', 'arc-lamp', 1);

do $$
begin
  insert into public.customer_order_items values ('SC-991231-9901', 'no-such-product', 1);
  raise exception 'An order line accepted a product that is not in the catalog';
exception when foreign_key_violation then null;
end;
$$;

set local role anon;
do $$
begin
  begin
    perform reference from public.customer_orders;
    raise exception 'Anonymous role could query orders';
  exception when insufficient_privilege then null;
  end;
  begin
    perform product_id from public.customer_order_items;
    raise exception 'Anonymous role could query order items';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f0000000-0000-4000-8000-000000000001', true);
do $$
declare
  write_statement text;
begin
  if (select array_agg(reference) from public.customer_orders) is distinct from array['SC-991231-9901'] then
    raise exception 'Customer A did not see exactly their own order';
  end if;
  if (select array_agg(product_id) from public.customer_order_items) is distinct from array['field-canvas'] then
    raise exception 'Customer A did not see exactly their own item';
  end if;
  foreach write_statement in array array[
    $sql$insert into public.customer_orders
      (reference, customer_id, ordered_on, status, weight_kg, length_cm, width_cm, height_cm)
      values ('SC-991231-9903', 'f0000000-0000-4000-8000-000000000001', '2026-12-01', 'Ordered', 1, 10, 10, 10)$sql$,
    $sql$update public.customer_orders set status = 'Delivered' where reference = 'SC-991231-9901'$sql$,
    $sql$delete from public.customer_orders where reference = 'SC-991231-9901'$sql$,
    $sql$insert into public.customer_order_items values ('SC-991231-9901', 'court-82', 1)$sql$,
    $sql$update public.customer_order_items set quantity = 2 where order_reference = 'SC-991231-9901'$sql$,
    $sql$delete from public.customer_order_items where order_reference = 'SC-991231-9901'$sql$
  ] loop
    begin
      execute write_statement;
      raise exception 'Customer A could write to orders or order items';
    exception when insufficient_privilege then null;
    end;
  end loop;
end;
$$;

select set_config('request.jwt.claim.sub', 'f0000000-0000-4000-8000-000000000002', true);
do $$
begin
  if (select array_agg(reference) from public.customer_orders) is distinct from array['SC-991231-9902'] then
    raise exception 'Customer B did not see exactly their own order';
  end if;
  if (select array_agg(product_id) from public.customer_order_items) is distinct from array['arc-lamp'] then
    raise exception 'Customer B did not see exactly their own item';
  end if;
end;
$$;

rollback;
