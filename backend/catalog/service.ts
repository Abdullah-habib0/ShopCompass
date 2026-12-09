import 'server-only';
import { catalog, trending } from '../../lib/catalog';
import { readDatabaseProduct, readDatabaseRelated, readDatabaseTrending, searchDatabaseCatalog } from './repository';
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

export async function getRelatedProducts(product: NonNullable<Awaited<ReturnType<typeof getCatalogProduct>>>) {
  if (usesDatabaseCatalog()) return readDatabaseRelated(product);
  const alternatives = catalog.filter((item) => item.id !== product.id && !item.marketplace);
  return [
    ...alternatives.filter((item) => item.category === product.category),
    ...alternatives.filter((item) => item.category !== product.category),
  ].slice(0, 5);
}
