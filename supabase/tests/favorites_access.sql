begin;

insert into auth.users (id, email) values
  ('f0000000-0000-4000-8000-000000000001', 'favorites-a@shopcompass.example'),
  ('f0000000-0000-4000-8000-000000000002', 'favorites-b@shopcompass.example');

set local role anon;
do $$
begin
  if has_table_privilege(current_user, 'public.customer_favorites', 'SELECT, INSERT, UPDATE, DELETE')
    or has_column_privilege(current_user, 'public.customer_favorites', 'product_id', 'INSERT') then
    raise exception 'Guests have access to favorites';
  end if;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', 'f0000000-0000-4000-8000-000000000001', true);
insert into public.customer_favorites (product_id) values ('field-canvas') on conflict (customer_id, product_id) do nothing;
insert into public.customer_favorites (product_id) values ('field-canvas') on conflict (customer_id, product_id) do nothing;
do $$
begin
  if (select array_agg(product_id) from public.customer_favorites) is distinct from array['field-canvas'] then
    raise exception 'Duplicate saves did not collapse into one row';
  end if;
  -- Customers can insert only product_id, so the owner always comes from its default, auth.uid().
  -- This column grant is what stops the write; the WITH CHECK policy is a second line, checked below.
  begin
    insert into public.customer_favorites (customer_id, product_id)
      values ('f0000000-0000-4000-8000-000000000002', 'arc-lamp');
    raise exception 'Customer A chose another customer as the owner of a save';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
do $$
begin
  if (select array_agg(customer_id) from public.customer_favorites)
      is distinct from array['f0000000-0000-4000-8000-000000000001'::uuid] then
    raise exception 'Customer A''s save was not recorded as theirs';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'customer_favorites'
      and cmd = 'INSERT' and with_check ~ 'customer_id = \( SELECT auth\.uid\(\)') then
    raise exception 'Saves are no longer limited to the signed-in customer by policy';
  end if;
end;
$$;
set local role authenticated;

select set_config('request.jwt.claim.sub', 'f0000000-0000-4000-8000-000000000002', true);
do $$
begin
  if exists(select 1 from public.customer_favorites) then
    raise exception 'Customer B could read customer A favorites';
  end if;
  delete from public.customer_favorites where product_id = 'field-canvas';
  if found then raise exception 'Customer B could remove customer A favorites'; end if;
end;
$$;
insert into public.customer_favorites (product_id) values ('arc-lamp');

select set_config('request.jwt.claim.sub', 'f0000000-0000-4000-8000-000000000001', true);
do $$
begin
  if (select array_agg(product_id) from public.customer_favorites) is distinct from array['field-canvas'] then
    raise exception 'Favorites isolation failed after customer B saved';
  end if;
  delete from public.customer_favorites where product_id = 'field-canvas';
  if not found or exists(select 1 from public.customer_favorites) then
    raise exception 'Customer A could not remove their saved product';
  end if;
end;
$$;

rollback;
