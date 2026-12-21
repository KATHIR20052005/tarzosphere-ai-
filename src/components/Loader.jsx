/**
 * Loading skeleton grid matching the exact dimensions of ProductGrid cards.
 */
export default function Loader({ count = 8 }) {
  const placeholders = Array.from({ length: count }, (_, idx) => idx);

  return (
    <div className="product-grid" aria-busy="true" aria-label="Loading products">
      {placeholders.map((item) => (
        <div key={item} className="skeleton-card">
          <div className="skeleton-box skeleton-image" />
          <div className="skeleton-body">
            <div className="skeleton-box skeleton-line short" />
            <div className="skeleton-box skeleton-line" />
            <div className="skeleton-box skeleton-line medium" />
            <div className="skeleton-box skeleton-line tall" />
          </div>
        </div>
      ))}
    </div>
  );
}
