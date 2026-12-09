import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { departments, sources, type Product } from '../../lib/catalog';
import { supabaseConfig } from '../supabase/config';
import type { CatalogPage, CatalogQuery } from './search';

const columns = 'id,name,category,source,price,original,rating,sold,stock,image,option_label,base_product_id,marketplace';
const stocks = ['In stock', 'Low stock', 'Out of stock'] as const;

function catalogClient() {
  const config = supabaseConfig();
  return config ? createClient(config.url, config.key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
  }) : null;
}

export function decodeCatalogProduct(value: unknown): Product | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const category = departments.find((entry) => entry === row.category);
  const source = sources.find((entry) => entry === row.source);
  const stock = stocks.find((entry) => entry === row.stock);
  if (!category || !source || !stock || typeof row.id !== 'string' || typeof row.name !== 'string' ||
      typeof row.price !== 'number' || typeof row.rating !== 'number' || typeof row.sold !== 'number' ||
      typeof row.image !== 'number' || typeof row.marketplace !== 'boolean') return null;
  return {
    id: row.id, name: row.name, source, category, price: row.price, rating: row.rating, stock, sold: row.sold,
    image: row.image, marketplace: row.marketplace, original: typeof row.original === 'number' ? row.original : undefined,
    option: typeof row.option_label === 'string' && typeof row.base_product_id === 'string'
      ? { label: row.option_label, baseId: row.base_product_id } : undefined,
  };
}

function productsFromRows(rows: unknown): Product[] | null {
  if (!Array.isArray(rows)) return null;
  const products = rows.map(decodeCatalogProduct);
  return products.every((product) => product !== null) ? products : null;
}

/** Fetches saved products in one request and leaves display ordering to the caller. */
export async function readDatabaseProducts(ids: readonly string[]) {
  if (!ids.length) return [];
  const client = catalogClient();
  if (!client) return null;
  const { data, error } = await client.from('catalog_products').select(columns).in('id', ids);
  return error ? null : productsFromRows(data);
}

/** Reads a counted search page without downloading the catalog. */
export async function searchDatabaseCatalog(search: CatalogQuery): Promise<CatalogPage | null> {
  const client = catalogClient();
  if (!client) return null;
  const { data, error } = await client.rpc('search_shopcompass_catalog', {
    p_query: search.query, p_product_id: search.productId, p_exact: search.exact,
    p_source: search.source, p_category: search.category, p_sort: search.sort,
    p_in_stock: search.inStock, p_marketplace: search.marketplace, p_max: search.max, p_page: search.page,
  });
  if (error || !data || typeof data !== 'object') return null;
  const result = data as Record<string, unknown>;
  const items = productsFromRows(result.items);
  return items && typeof result.total === 'number' && typeof result.page === 'number'
    ? { total: result.total, page: result.page, items } : null;
}

/** Reads the homepage selection in editorial order. */
export async function readDatabaseTrending() {
  const client = catalogClient();
  if (!client) return null;
  const { data, error } = await client.from('catalog_products').select(columns)
    .not('trending_position', 'is', null).order('trending_position').limit(10);
  return error ? null : productsFromRows(data);
}

/** Distinguishes an unknown product from an unavailable catalog. */
export async function readDatabaseProduct(id: string): Promise<Product | null | undefined> {
  const client = catalogClient();
  if (!client) return undefined;
  const { data, error } = await client.from('catalog_products').select(columns).eq('id', id).maybeSingle();
  if (error) return undefined;
  return data ? decodeCatalogProduct(data) ?? undefined : null;
}

/** Reads the related cards from the same category, then fills from other categories. */
export async function readDatabaseRelated(product: Product) {
  const client = catalogClient();
  if (!client) return null;
  const recent = () => client.from('catalog_products').select(columns)
    .eq('marketplace', false).neq('id', product.id).order('catalog_position');
  const { data, error } = await recent().eq('category', product.category).limit(5);
  const related = error ? null : productsFromRows(data);
  if (!related || related.length === 5) return related;
  const remainder = await recent().neq('category', product.category).limit(5 - related.length);
  const other = remainder.error ? null : productsFromRows(remainder.data);
  return other ? [...related, ...other] : null;
}
