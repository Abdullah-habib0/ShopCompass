import Link from 'next/link';
import { ArrowLeft, ArrowRight, ChevronRight, Globe2, Search, SlidersHorizontal } from 'lucide-react';
import { catalog, departments, sources } from '../../lib/catalog';
import { ProductCard } from '../product-card';
import { FilterSheet, PriceRange } from '../ui-controls';

export const metadata = { title: 'Search products' };
const pageSize = 15;
const sorts = [
  ['relevant', 'Relevance'], ['price-asc', 'Price: low to high'], ['price-desc', 'Price: high to low'], ['popular', 'Best selling'], ['rating', 'Highest rated'],
];
type Params = Record<string, string | string[] | undefined>;

export default async function SearchPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const param = (key: string) => typeof params[key] === 'string' ? params[key] : undefined;
  const query = (param('q') || '').trim().slice(0, 200);
  const source = param('source') || '';
  const category = param('category') || '';
  const sort = param('sort') || 'relevant';
  const inStock = param('stock') === '1';
  const marketplace = param('marketplace') === '1';
  const rawMax = Number(param('max') || 150);
  const max = Number.isFinite(rawMax) ? Math.max(10, Math.min(150, Math.round(rawMax))) : 150;
  const linkSearch = /^[a-z][a-z\d+.-]*:\/\//i.test(query);
  const shareCode = /^sc-p-([a-z\d-]+)$/i.exec(query);
  let productId = shareCode?.[1].toLowerCase();
  if (linkSearch) {
    try {
      const url = new URL(query);
      if (['http:', 'https:'].includes(url.protocol) && (url.hostname === 'shopcompass.demo' || url.hostname === 'localhost' || url.hostname.endsWith('.vercel.app'))) {
        productId = /^\/products\/([a-z\d-]+)\/?$/i.exec(url.pathname)?.[1];
      }
    } catch { /* Invalid links leave the results empty. */ }
  }

  const matches = catalog.filter((item) =>
    (marketplace || !item.marketplace) &&
    (linkSearch || shareCode ? item.id === productId : `${item.name} ${item.category} ${item.source}`.toLowerCase().includes(query.toLowerCase())) &&
    (!source || item.source === source) &&
    (!category || item.category === category) &&
    (!inStock || item.stock !== 'Out of stock') &&
    item.price <= max,
  );
  if (sort === 'price-asc') matches.sort((a, b) => a.price - b.price);
  if (sort === 'price-desc') matches.sort((a, b) => b.price - a.price);
  if (sort === 'popular') matches.sort((a, b) => b.sold - a.sold);
  if (sort === 'rating') matches.sort((a, b) => b.rating - a.rating);

  const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = Math.min(totalPages, Math.max(1, Math.trunc(Number(param('page')) || 1)));
  const visible = matches.slice((page - 1) * pageSize, page * pageSize);
  const base = { q: query, source, category, sort, max: String(max), stock: inStock ? '1' : '', marketplace: marketplace ? '1' : '' };
  function href(changes: Partial<typeof base> & { page?: string } = {}) {
    const next = new URLSearchParams(Object.entries({ ...base, ...changes }).filter(([, value]) => value));
    return `/search?${next.toString()}`;
  }
  const clear = href({ source: '', category: '', stock: '', max: '', sort: '' });
  const active = Boolean(source || category || inStock || max !== 150);

  function hidden(values: Partial<typeof base>) {
    return Object.entries(values).filter(([, value]) => value).map(([key, value]) => <input key={key} type="hidden" name={key} value={value} />);
  }

  const filters = <form action="/search" className="filter-form" aria-label="Filter results">
    {hidden({ q: query, sort, marketplace: base.marketplace })}
    <fieldset><legend>Source</legend><label className="filter-option"><input name="source" type="radio" value="" defaultChecked={!source} /> All sources</label>{sources.map((name) =>
      <label className="filter-option" key={name}><input name="source" type="radio" value={name} defaultChecked={source === name} /> {name}</label>,
    )}</fieldset>
    <PriceRange initial={max} />
    <fieldset><legend>Category</legend><select name="category" aria-label="Product category" defaultValue={category}><option value="">All categories</option>{departments.map((name) => <option key={name}>{name}</option>)}</select></fieldset>
    <fieldset><legend>Availability</legend><label className="filter-option"><input type="checkbox" name="stock" value="1" defaultChecked={inStock} /> In stock only</label></fieldset>
    <button className="button secondary" type="submit">Apply filters</button>
    {active && <Link className="text-link" href={clear}>Clear filters</Link>}
  </form>;

  return <div className="wrap results-page">
    <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={15} /><span aria-current="page">Search results</span></nav>
    <div className="section-heading results-heading"><h1>{query ? `${matches.length} ${matches.length === 1 ? 'result' : 'results'} for “${query}”` : category || 'Browse products'}</h1></div>
    <div className="results-layout">
      <aside className="desktop-filters"><h2><SlidersHorizontal size={19} /> Filters</h2>{filters}</aside>
      <div className="results-content">
        <div className="result-toolbar">
          <FilterSheet>{filters}</FilterSheet>
          <span className="result-count">{matches.length} {matches.length === 1 ? 'product' : 'products'}{marketplace ? ' across demo sources' : ''}</span>
          <form action="/search" className="sort-form" aria-label="Sort products">
            {hidden({ ...base, sort: '' })}<label>Sort by <select name="sort" defaultValue={sort} aria-label="Sort by">{sorts.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <button className="button secondary" type="submit">Sort</button>
          </form>
        </div>
        {active && <div className="active-filters">{[source, category, inStock ? 'In stock only' : '', max !== 150 ? `Up to $${max}` : ''].filter(Boolean).map((filter) => <span key={filter}>{filter}</span>)}<Link href={clear}>Clear all</Link></div>}
        <section className="market-banner" aria-label="Demo marketplace search"><Globe2 size={22} />
          <div><strong>{marketplace ? 'Demo marketplaces included' : 'No catalog match?'}</strong><p>{marketplace ? 'Results can include sample marketplace listings.' : 'Look beyond the ShopCompass catalog.'}</p></div>
          <Link className="text-link" href={href({ marketplace: marketplace ? '' : '1' })}>{marketplace ? 'Catalog only' : 'Search demo marketplaces'} <ArrowRight size={16} /></Link>
        </section>
        {visible.length > 0 ? <div className="product-grid">{visible.map((item) => <ProductCard key={item.id} item={item} />)}</div> :
          <section className="empty-state"><Search size={30} /><h2>{linkSearch && !productId ? 'Product link not supported' : 'No products found'}</h2><p>{linkSearch && !productId ? 'Try a ShopCompass product link or search by product name.' : 'Try a different search or clear your filters.'}</p><Link className="button secondary" href={active ? clear : '/search'}>{active ? 'Clear filters' : 'Browse all products'}</Link></section>}
        {totalPages > 1 && <nav className="pagination" aria-label="Search result pages">
          {page > 1 && <Link aria-label="Previous page" href={href({ page: String(page - 1) })}><ArrowLeft size={17} /></Link>}
          {Array.from({ length: totalPages }, (_, index) => index + 1).map((number) => <Link key={number} href={href({ page: String(number) })} aria-current={number === page ? 'page' : undefined} aria-label={`Page ${number}`}>{number}</Link>)}
          {page < totalPages && <Link aria-label="Next page" href={href({ page: String(page + 1) })}><ArrowRight size={17} /></Link>}
        </nav>}
      </div>
    </div>
  </div>;
}
