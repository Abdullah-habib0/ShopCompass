import Link from 'next/link';
import { ArrowLeft, ArrowRight, ChevronRight, Globe2, Search, SlidersHorizontal } from 'lucide-react';
import { departments, sources } from '../../lib/catalog';
import { catalogPageSize, catalogPriceMax, catalogSorts, parseCatalogQuery } from '../../backend/catalog/search';
import { searchProducts } from '../../backend/catalog/service';
import { CatalogUnavailable } from '../catalog-unavailable';
import { ProductCard } from '../product-card';
import { FilterSheet, PriceRange } from '../ui-controls';

export const metadata = { title: 'Search products' };
type Params = Record<string, string | string[] | undefined>;

export default async function SearchPage({ searchParams }: { searchParams: Promise<Params> }) {
  const search = parseCatalogQuery(await searchParams);
  const { query, source, category, sort, inStock, marketplace, max, unsupportedLink } = search;
  const result = await searchProducts(search);
  if (!result) return <div className="wrap results-page"><CatalogUnavailable /></div>;
  const { total, page, items: visible } = result;
  const totalPages = Math.max(1, Math.ceil(total / catalogPageSize));
  const base = { q: query, source, category, sort: String(sort), max: String(max), stock: inStock ? '1' : '', marketplace: marketplace ? '1' : '' };
  function href(changes: Partial<typeof base> & { page?: string } = {}) {
    const next = new URLSearchParams(Object.entries({ ...base, ...changes }).filter(([, value]) => value));
    return `/search?${next.toString()}`;
  }
  const clear = href({ source: '', category: '', stock: '', max: '', sort: '' });
  const active = Boolean(source || category || inStock || max !== catalogPriceMax);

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
    <div className="section-heading results-heading"><h1>{query ? `${total} ${total === 1 ? 'result' : 'results'} for “${query}”` : category || 'Browse products'}</h1></div>
    <div className="results-layout">
      <aside className="desktop-filters"><h2><SlidersHorizontal size={19} /> Filters</h2>{filters}</aside>
      <div className="results-content">
        <div className="result-toolbar">
          <FilterSheet>{filters}</FilterSheet>
          <span className="result-count">{total} {total === 1 ? 'product' : 'products'}{marketplace ? ' across demo sources' : ''}</span>
          <form action="/search" className="sort-form" aria-label="Sort products">
            {hidden({ ...base, sort: '' })}<label>Sort by <select name="sort" defaultValue={sort} aria-label="Sort by">{catalogSorts.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <button className="button secondary" type="submit">Sort</button>
          </form>
        </div>
        {active && <div className="active-filters">{[source, category, inStock ? 'In stock only' : '', max !== catalogPriceMax ? `Up to $${max}` : ''].filter(Boolean).map((filter) => <span key={filter}>{filter}</span>)}<Link href={clear}>Clear all</Link></div>}
        <section className="market-banner" aria-label="Demo marketplace search"><Globe2 size={22} />
          <div><strong>{marketplace ? 'Demo marketplaces included' : 'No catalog match?'}</strong><p>{marketplace ? 'Results can include sample marketplace listings.' : 'Look beyond the ShopCompass catalog.'}</p></div>
          <Link className="text-link" href={href({ marketplace: marketplace ? '' : '1' })}>{marketplace ? 'Catalog only' : 'Search demo marketplaces'} <ArrowRight size={16} /></Link>
        </section>
        {visible.length > 0 ? <div className="product-grid">{visible.map((item) => <ProductCard key={item.id} item={item} />)}</div> :
          <section className="empty-state"><Search size={30} /><h2>{unsupportedLink ? 'Product link not supported' : 'No products found'}</h2><p>{unsupportedLink ? 'Try a ShopCompass product link or search by product name.' : 'Try a different search or clear your filters.'}</p><Link className="button secondary" href={active ? clear : '/search'}>{active ? 'Clear filters' : 'Browse all products'}</Link></section>}
        {totalPages > 1 && <nav className="pagination" aria-label="Search result pages">
          {page > 1 && <Link aria-label="Previous page" href={href({ page: String(page - 1) })}><ArrowLeft size={17} /></Link>}
          {Array.from({ length: totalPages }, (_, index) => index + 1).map((number) => <Link key={number} href={href({ page: String(number) })} aria-current={number === page ? 'page' : undefined} aria-label={`Page ${number}`}>{number}</Link>)}
          {page < totalPages && <Link aria-label="Next page" href={href({ page: String(page + 1) })}><ArrowRight size={17} /></Link>}
        </nav>}
      </div>
    </div>
  </div>;
}
