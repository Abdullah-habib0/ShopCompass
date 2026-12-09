begin;

create table public.customer_favorites (
  customer_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_id text not null references public.catalog_products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (customer_id, product_id)
);

create index customer_favorites_recent_idx on public.customer_favorites (customer_id, created_at desc);
alter table public.customer_favorites enable row level security;
revoke all on public.customer_favorites from public, anon, authenticated;
grant select, delete on public.customer_favorites to authenticated;
grant insert (product_id) on public.customer_favorites to authenticated;

create policy customer_reads_own_favorites on public.customer_favorites
for select to authenticated using (customer_id = (select auth.uid()));

create policy customer_saves_own_favorites on public.customer_favorites
for insert to authenticated with check (customer_id = (select auth.uid()));

create policy customer_removes_own_favorites on public.customer_favorites
for delete to authenticated using (customer_id = (select auth.uid()));

commit;
