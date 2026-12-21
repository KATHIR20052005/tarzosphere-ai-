import { formatCategoryName } from '../services/productService';

/**
 * Interactive category filter tabs for switching between API product categories.
 */
export default function CategoryFilter({
  categories,
  selectedCategory,
  onSelectCategory,
}) {
  return (
    <div className="category-tabs" role="tablist" aria-label="Filter by category">
      <button
        type="button"
        role="tab"
        aria-selected={selectedCategory === 'all'}
        className={`category-tab ${selectedCategory === 'all' ? 'active' : ''}`}
        onClick={() => onSelectCategory('all')}
      >
        All Products
      </button>

      {categories.map((category) => (
        <button
          key={category}
          type="button"
          role="tab"
          aria-selected={selectedCategory === category}
          className={`category-tab ${selectedCategory === category ? 'active' : ''}`}
          onClick={() => onSelectCategory(category)}
        >
          {formatCategoryName(category)}
        </button>
      ))}
    </div>
  );
}
