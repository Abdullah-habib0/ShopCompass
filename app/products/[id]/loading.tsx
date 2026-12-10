// Shown the moment a product link is clicked, while the product page renders on the server.
// Without it the current page stays on screen with no sign that the click worked.
export default function ProductLoading() {
  return <div className="wrap detail-page" aria-busy="true" aria-label="Loading product">
    <div className="skeleton-heading" />
    <div className="detail-grid">
      <div className="gallery-main" />
      <div className="detail-copy skeleton">
        <span /><span /><span /><span />
      </div>
    </div>
  </div>;
}
