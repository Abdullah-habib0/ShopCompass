begin;

select set_config('shopcompass.test_customer_a', (select id::text from auth.users where email = 'customer-a@shopcompass.example'), true);
select set_config('shopcompass.test_customer_b', (select id::text from auth.users where email = 'customer-b@shopcompass.example'), true);
-- The seeded orders gain events when customers pack or track them, so compare with the stored history
-- rather than with the seed's counts.
select set_config('shopcompass.events_a', (select count(*)::text from public.customer_tracking_events
  where order_reference = 'SC-261128-0042'), true);
select set_config('shopcompass.events_b', (select count(*)::text from public.customer_tracking_events
  where order_reference = 'SC-261202-0065'), true);

do $$
begin
  if current_setting('shopcompass.events_a')::integer < 7 or current_setting('shopcompass.events_b')::integer < 3 then
    raise exception 'The order tracking seed is missing events';
  end if;
end;
$$;

set local role anon;
do $$
begin
  if has_table_privilege(current_user, 'public.customer_tracking_events', 'SELECT, INSERT, UPDATE, DELETE') then
    raise exception 'Guests have access to tracking records';
  end if;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('shopcompass.test_customer_a'), true);
do $$
begin
  if (select count(*) from public.customer_tracking_events where order_reference = 'SC-261128-0042')
      <> current_setting('shopcompass.events_a')::integer then
    raise exception 'Customer A did not receive their complete tracking history';
  end if;
  if exists(select 1 from public.customer_tracking_events where order_reference = 'SC-261202-0065') then
    raise exception 'Customer A received customer B tracking';
  end if;
  if has_table_privilege(current_user, 'public.customer_tracking_events', 'INSERT, UPDATE, DELETE') then
    raise exception 'Customers can modify tracking events';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', current_setting('shopcompass.test_customer_b'), true);
do $$
begin
  if (select count(*) from public.customer_tracking_events where order_reference = 'SC-261202-0065')
      <> current_setting('shopcompass.events_b')::integer then
    raise exception 'Customer B did not receive their complete tracking history';
  end if;
  if exists(select 1 from public.customer_tracking_events where order_reference = 'SC-261128-0042') then
    raise exception 'Customer B received customer A tracking';
  end if;
end;
$$;

rollback;
