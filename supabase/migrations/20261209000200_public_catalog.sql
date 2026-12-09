begin;

create table public.catalog_products (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(name) > 0),
  category text not null check (category in ('Fashion', 'Sneakers', 'Electronics', 'Home', 'Beauty', 'Collectibles')),
  source text not null check (source in ('Lotus Market', 'Kite Direct', 'Harbor Bazaar')),
  price numeric(8,2) not null check (price > 0),
  original numeric(8,2) check (original >= price),
  rating numeric(2,1) not null check (rating between 0 and 5),
  sold integer not null check (sold >= 0),
  stock text not null check (stock in ('In stock', 'Low stock', 'Out of stock')),
  image integer not null check (image >= 0),
  option_label text,
  base_product_id text references public.catalog_products (id),
  marketplace boolean not null default false,
  catalog_position integer not null unique check (catalog_position >= 0),
  trending_position integer unique check (trending_position >= 0),
  search_text text generated always as (lower(name || ' ' || category || ' ' || source)) stored,
  constraint catalog_product_option_fields check ((option_label is null) = (base_product_id is null))
);

create index catalog_products_category_browse_idx on public.catalog_products (category, catalog_position) where not marketplace;
create index catalog_products_source_browse_idx on public.catalog_products (source, catalog_position) where not marketplace;
alter table public.catalog_products enable row level security;
revoke all on public.catalog_products from public, anon, authenticated;
grant select on public.catalog_products to anon, authenticated;
create policy public_catalog_read on public.catalog_products for select to anon, authenticated using (true);

create function public.search_shopcompass_catalog(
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
      and (p_source = '' or product.source = p_source)
      and (p_category = '' or product.category = p_category)
      and (not p_in_stock or product.stock <> 'Out of stock')
      and product.price <= p_max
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

revoke all on function public.search_shopcompass_catalog(text, text, boolean, text, text, text, boolean, boolean, numeric, integer) from public;
grant execute on function public.search_shopcompass_catalog(text, text, boolean, text, text, text, boolean, boolean, numeric, integer) to anon, authenticated;

commit;
