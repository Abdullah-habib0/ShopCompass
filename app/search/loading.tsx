export default function SearchLoading() {
  return <div className="wrap results-page" aria-busy="true" aria-label="Loading search results"><div className="skeleton-heading" /><div className="product-grid">{Array.from({ length: 10 }, (_, index) => <div className="product-card skeleton" key={index}><div /><span /><span /><span /></div>)}</div></div>;
}
