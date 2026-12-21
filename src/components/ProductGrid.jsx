import ProductCard from './ProductCard';

/**
 * Responsive grid wrapper rendering an array of ProductCard items.
 */
export default function ProductGrid({ products }) {
  if (!products || products.length === 0) {
    return null;
  }

  return (
    <div className="product-grid">
      {products.map((product) => (
        <ProductCard key={product.id} product={product} />
      ))}
    </div>
  );
}
