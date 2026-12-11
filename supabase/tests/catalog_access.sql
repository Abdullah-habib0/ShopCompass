begin;
set local role anon;

do $$
declare
  result jsonb;
  category_name text;
begin
  if (select count(*) from public.catalog_products) <> 500 then
    raise exception 'Expected all 500 seeded listings';
  end if;
  result := public.search_shopcompass_catalog();
  if (result->>'total')::integer <> 499 or jsonb_array_length(result->'items') <> 15 then
    raise exception 'Default catalog count or page size changed';
  end if;
  result := public.search_shopcompass_catalog(p_marketplace => true, p_page => 999);
  if (result->>'total')::integer <> 500 or (result->>'page')::integer <> 34 or jsonb_array_length(result->'items') <> 5 then
    raise exception 'Marketplace count or final page changed';
  end if;
  if (public.search_shopcompass_catalog(p_query => 'keyboard')->>'total')::integer <> 48 then
    raise exception 'Keyboard search count changed';
  end if;
  if (public.search_shopcompass_catalog(p_query => '%')->>'total')::integer <> 0 then
    raise exception 'Punctuation must be searched literally';
  end if;
  result := public.search_shopcompass_catalog(p_product_id => 'field-canvas', p_exact => true);
  if result->'items'->0->>'id' is distinct from 'field-canvas' then
    raise exception 'Exact lookups failed';
  end if;
  foreach category_name in array array['Fashion', 'Sneakers', 'Electronics', 'Home', 'Beauty', 'Collectibles']
  loop
    if jsonb_array_length(public.search_shopcompass_catalog(p_category => category_name)->'items') <> 15 then
      raise exception 'Category first page has fewer than 15 listings';
    end if;
  end loop;
  result := public.search_shopcompass_catalog(p_source => 'Kite Direct', p_in_stock => true, p_sort => 'price-asc', p_max => 40);
  if (result->>'total')::integer = 0 or exists (
    select 1 from jsonb_array_elements(result->'items') as row
    where row->>'source' <> 'Kite Direct' or row->>'stock' = 'Out of stock' or (row->>'price')::numeric > 40
  ) then
    raise exception 'Combined filters failed';
  end if;
  if exists (
    select 1 from (
      select (row->>'price')::numeric as price, lag((row->>'price')::numeric) over (order by position) as preceding
      from jsonb_array_elements(result->'items') with ordinality as items(row, position)
    ) as ordered where price < preceding
  ) then
    raise exception 'Price sort failed';
  end if;
  if has_table_privilege(current_user, 'public.catalog_products', 'INSERT, UPDATE, DELETE') then
    raise exception 'Guests can write to the catalog';
  end if;
  -- A null filter means no filter, like an empty one, rather than matching nothing.
  result := public.search_shopcompass_catalog(p_query => null, p_product_id => null, p_exact => null, p_source => null,
    p_category => null, p_sort => null, p_in_stock => null, p_marketplace => null, p_max => null, p_page => null);
  if (result->>'total')::integer <> (public.search_shopcompass_catalog(p_max => 1000000)->>'total')::integer
      or jsonb_array_length(result->'items') <> 15 then
    raise exception 'Null filters hid listings';
  end if;
end;
$$;

set local role authenticated;
do $$
begin
  if (select count(*) from public.catalog_products) <> 500 or
      has_table_privilege(current_user, 'public.catalog_products', 'INSERT, UPDATE, DELETE') then
    raise exception 'Signed-in catalog access differs from public read-only access';
  end if;
end;
$$;
rollback;
