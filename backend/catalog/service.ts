import 'server-only';
import { catalog, trending } from '../../lib/catalog';
import { readDatabaseProduct, readDatabaseProducts, readDatabaseRelated, readDatabaseTrending, searchDatabaseCatalog } from './repository';
import { searchFixtureCatalog, type CatalogQuery } from './search';

/** Allows the existing storefront catalog to remain active until hosted seeding is confirmed. */
export function usesDatabaseCatalog() {
  return process.env.SHOPCOMPASS_CATALOG_SOURCE === 'supabase';
}

export async function searchProducts(query: CatalogQuery) {
  return usesDatabaseCatalog() ? searchDatabaseCatalog(query) : searchFixtureCatalog(query);
}

export async function getCatalogTrending() {
  return usesDatabaseCatalog() ? readDatabaseTrending() : trending;
}

export async function getCatalogProduct(id: string) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 150) return null;
  return usesDatabaseCatalog() ? readDatabaseProduct(id) : catalog.find((product) => product.id === id) ?? null;
}

/** Resolves a caller's product IDs in the order they supplied. */
export async function getCatalogProducts(ids: readonly string[]) {
  const products = usesDatabaseCatalog() ? await readDatabaseProducts(ids) : catalog.filter((item) => ids.includes(item.id));
  if (!products) return null;
  const byId = new Map(products.map((item) => [item.id, item]));
  return ids.flatMap((id) => {
    const product = byId.get(id);
    return product ? [product] : [];
  });
}

export async function getRelatedProducts(product: NonNullable<Awaited<ReturnType<typeof getCatalogProduct>>>) {
  if (usesDatabaseCatalog()) return readDatabaseRelated(product);
  const alternatives = catalog.filter((item) => item.id !== product.id && !item.marketplace);
  return [
    ...alternatives.filter((item) => item.category === product.category),
    ...alternatives.filter((item) => item.category !== product.category),
  ].slice(0, 5);
}
