begin;

-- 1. A null search filter means no filter, like an empty one. Before, a null source, category,
--    stock filter or price cap made every comparison null, so the search silently returned nothing.
create or replace function public.search_shopcompass_catalog(
  p_query text default '',
  p_product_id text default null,
  p_exact boolean default false,
  p_source text default '',
  p_category text default '',
  p_sort text default 'relevant',
  p_in_stock boolean default false,
  p_marketplace boolean default false,
  p_max numeric default 150,
  p_page integer default 1
) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with matches as materialized (
    select product.* from public.catalog_products as product
    where (p_marketplace or not product.marketplace)
      and (case when p_exact then product.id = p_product_id
        else strpos(product.search_text, lower(left(coalesce(p_query, ''), 200))) > 0 end)
      and (coalesce(p_source, '') = '' or product.source = p_source)
      and (coalesce(p_category, '') = '' or product.category = p_category)
      and (not coalesce(p_in_stock, false) or product.stock <> 'Out of stock')
      and (p_max is null or product.price <= p_max)
  ), bounds as (
    select count(*)::integer as total,
      least(greatest(coalesce(p_page, 1), 1), greatest(1, ceil(count(*)::numeric / 15)::integer)) as page
    from matches
  ), products as (
    select matches.* from matches
    order by
      case when p_sort = 'price-asc' then price end asc,
      case when p_sort = 'price-desc' then price end desc,
      case when p_sort = 'popular' then sold end desc,
      case when p_sort = 'rating' then rating end desc,
      catalog_position
    limit 15 offset ((select page from bounds) - 1) * 15
  )
  select jsonb_build_object('total', bounds.total, 'page', bounds.page,
    'items', coalesce((select jsonb_agg(to_jsonb(products) - 'search_text' - 'catalog_position' - 'trending_position') from products), '[]'::jsonb))
  from bounds;
$$;

-- 2. Order lines name a catalog product, so its name can always be shown. NOT VALID applies the rule
--    to new lines without failing this migration on any line saved before it.
alter table public.customer_order_items
  add constraint customer_order_items_product_fk
  foreign key (product_id) references public.catalog_products (id) not valid;

-- 3. Orders store only options the storefront offers: a listing's own label, or "<colour> · <size>"
--    with the product's sizes (app/products/[id]/product-detail.tsx and the assistant's cart.py).
--    An unknown option fails like a changed price or stock level, with sqlstate 55000.
create or replace function public.place_demo_order(p_request_id uuid, p_items jsonb)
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
    and (item->>'quantity')::integer <= case product.stock when 'Low stock' then 2 else 10 end
    and case
      when product.option_label is not null then btrim(item->>'option') = product.option_label
      else btrim(item->>'option') ~ ('^[^·]{1,60} · (' || case
        when product.category = 'Sneakers' then 'EU 3[89]|EU 4[01]'
        when product.id = 'ridge-jacket' then 'S|M|L'
        else 'One size' end || ')$')
    end;
  get diagnostics saved_count = row_count;
  if saved_count <> item_count then raise sqlstate '55000'; end if;

  insert into public.customer_tracking_events values
    (order_ref, 1, 'Ordered', 'Ordered', 'ShopCompass received your demo order.', clock_timestamp());
  return order_ref;
end;
$$;

revoke all on function public.place_demo_order(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.place_demo_order(uuid, jsonb) to authenticated;

commit;
