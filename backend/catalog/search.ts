import { catalog, type Product } from '../../lib/catalog';

export const catalogPageSize = 15;
export const catalogPriceMax = 150;
export const catalogSorts = [
  ['relevant', 'Relevance'], ['price-asc', 'Price: low to high'], ['price-desc', 'Price: high to low'], ['popular', 'Best selling'], ['rating', 'Highest rated'],
] as const;

type SearchParams = Record<string, string | string[] | undefined>;
export type CatalogQuery = ReturnType<typeof parseCatalogQuery>;
export type CatalogPage = { total: number; page: number; items: Product[] };

function findProductReference(query: string) {
  const share = /^sc-p-([a-z\d-]+)$/i.exec(query);
  if (share) return { exact: true, productId: share[1].toLowerCase(), unsupportedLink: false };
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(query)) return { exact: false, productId: null, unsupportedLink: false };
  try {
    const url = new URL(query);
    const hostAllowed = ['shopcompass.demo', 'localhost', '127.0.0.1'].includes(url.hostname) || url.hostname.endsWith('.vercel.app');
    const id = /^\/products\/([a-z\d-]+)\/?$/i.exec(url.pathname)?.[1];
    if (hostAllowed && ['http:', 'https:'].includes(url.protocol) && id) return { exact: true, productId: id.toLowerCase(), unsupportedLink: false };
  } catch {
    return { exact: true, productId: null, unsupportedLink: true };
  }
  return { exact: true, productId: null, unsupportedLink: true };
}

/** Parses storefront filters and keeps pagination within database integer bounds. */
export function parseCatalogQuery(params: SearchParams) {
  const read = (key: string) => typeof params[key] === 'string' ? params[key] : '';
  const query = read('q').trim().slice(0, 200);
  const requestedMax = Number(read('max') || catalogPriceMax);
  const requestedPage = Number(read('page') || 1);
  return {
    query,
    ...findProductReference(query),
    source: read('source').slice(0, 60),
    category: read('category').slice(0, 60),
    sort: catalogSorts.find(([key]) => key === read('sort'))?.[0] ?? 'relevant',
    max: Number.isFinite(requestedMax) ? Math.max(10, Math.min(catalogPriceMax, Math.round(requestedMax))) : catalogPriceMax,
    page: Number.isFinite(requestedPage) ? Math.max(1, Math.min(2_147_483_647, Math.trunc(requestedPage))) : 1,
    inStock: read('stock') === '1',
    marketplace: read('marketplace') === '1',
  };
}

/** Preserves the existing fixture result order until database rollout. */
export function searchFixtureCatalog(search: CatalogQuery): CatalogPage {
  const query = search.query.toLowerCase();
  const items = catalog.filter((item) =>
    (search.marketplace || !item.marketplace) &&
    (search.exact ? item.id === search.productId : `${item.name} ${item.category} ${item.source}`.toLowerCase().includes(query)) &&
    (!search.source || item.source === search.source) &&
    (!search.category || item.category === search.category) &&
    (!search.inStock || item.stock !== 'Out of stock') &&
    item.price <= search.max,
  );
  if (search.sort === 'price-asc') items.sort((a, b) => a.price - b.price);
  if (search.sort === 'price-desc') items.sort((a, b) => b.price - a.price);
  if (search.sort === 'popular') items.sort((a, b) => b.sold - a.sold);
  if (search.sort === 'rating') items.sort((a, b) => b.rating - a.rating);
  const page = Math.min(search.page, Math.max(1, Math.ceil(items.length / catalogPageSize)));
  return { total: items.length, page, items: items.slice((page - 1) * catalogPageSize, page * catalogPageSize) };
}
