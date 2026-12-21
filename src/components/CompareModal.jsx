import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  X,
  Star,
  ShoppingBag,
  Trash2,
  Plus,
  Eye,
  ArrowLeftRight,
  Check,
} from 'lucide-react';
import { useCompare } from '../context/CompareContext';
import { useCart } from '../context/CartContext';
import { formatCategoryName, formatPrice } from '../services/productService';
import ProductImage from './ProductImage';

function formatDimensions(dims) {
  if (!dims || (!dims.width && !dims.height && !dims.depth)) return '—';
  const parts = [dims.width, dims.height, dims.depth].map((n) =>
    Number.isFinite(Number(n)) ? Number(n).toFixed(1) : '0'
  );
  return `${parts[0]} × ${parts[1]} × ${parts[2]}`;
}

function normalizeComparableValue(val) {
  return String(val ?? '')
    .trim()
    .toLowerCase();
}

function hasDifferences(values) {
  if (values.length < 2) return false;
  const first = normalizeComparableValue(values[0]);
  return values.some((v) => normalizeComparableValue(v) !== first);
}

export default function CompareModal() {
  const {
    compareItems,
    compareCount,
    maxCompareItems,
    isCompareOpen,
    isRefreshing,
    removeFromCompare,
    clearCompare,
    closeCompare,
  } = useCompare();
  const { addToCart, isInCart } = useCart();
  const navigate = useNavigate();

  const [highlightDiffs, setHighlightDiffs] = useState(false);
  const closeBtnRef = useRef(null);

  // Close on Escape and lock background scrolling while modal is open
  useEffect(() => {
    if (!isCompareOpen) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      closeBtnRef.current?.focus();
    }, 30);

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        closeCompare();
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isCompareOpen, closeCompare]);

  const { lowestPrice, highestRating, priceDiffers, ratingDiffers } = useMemo(() => {
    if (compareItems.length < 2) {
      return {
        lowestPrice: null,
        highestRating: null,
        priceDiffers: false,
        ratingDiffers: false,
      };
    }
    const prices = compareItems.map((item) => Number(item.price) || 0);
    const ratings = compareItems.map((item) => Number(item.rating?.rate) || 0);
    const minP = Math.min(...prices);
    const maxP = Math.max(...prices);
    const minR = Math.min(...ratings);
    const maxR = Math.max(...ratings);

    return {
      lowestPrice: minP,
      highestRating: maxR,
      priceDiffers: maxP - minP > 0.009,
      ratingDiffers: maxR - minR > 0.05,
    };
  }, [compareItems]);

  const specRows = useMemo(() => {
    return [
      {
        key: 'price',
        label: 'Price',
        getCompareVal: (item) => formatPrice(item.price),
        render: (item) => {
          const isBest =
            priceDiffers && Number(item.price) === lowestPrice && Number(item.price) > 0;
          return (
            <div className="compare-cell-stack">
              <span className="compare-price-val tabular-nums">
                {formatPrice(item.price)}
              </span>
              {isBest && (
                <span className="compare-best-note">
                  <Check size={12} aria-hidden="true" />
                  Lowest price
                </span>
              )}
            </div>
          );
        },
      },
      {
        key: 'discount',
        label: 'Discount',
        getCompareVal: (item) =>
          item.discountPercentage > 0 ? `${item.discountPercentage.toFixed(1)}% off` : '—',
        render: (item) =>
          item.discountPercentage > 0 ? (
            <span className="tabular-nums">
              {item.discountPercentage.toFixed(1)}% off
            </span>
          ) : (
            <span className="compare-muted">—</span>
          ),
      },
      {
        key: 'rating',
        label: 'Customer Rating',
        getCompareVal: (item) => (item.rating?.rate ?? 0).toFixed(1),
        render: (item) => {
          const rate = item.rating?.rate ?? 0;
          const count = item.rating?.count ?? 0;
          const isTop = ratingDiffers && rate === highestRating && rate > 0;
          return (
            <div className="compare-cell-stack">
              <span className="compare-rating-val tabular-nums">
                <Star size={14} className="star-icon-filled" aria-hidden="true" />
                <strong>{rate.toFixed(1)}</strong>
                <span className="compare-muted">
                  / 5 ({count} review{count === 1 ? '' : 's'})
                </span>
              </span>
              {isTop && (
                <span className="compare-best-note">
                  <Check size={12} aria-hidden="true" />
                  Highest rated
                </span>
              )}
            </div>
          );
        },
      },
      {
        key: 'stock',
        label: 'Availability',
        getCompareVal: (item) => (item.inStock ? `In Stock (${item.stockCount})` : 'Out of Stock'),
        render: (item) =>
          item.inStock ? (
            <span className="compare-stock-in tabular-nums">
              In Stock · {item.stockCount} available
            </span>
          ) : (
            <span className="compare-stock-out">Out of Stock</span>
          ),
      },
      {
        key: 'brand',
        label: 'Brand',
        getCompareVal: (item) => item.brand || '—',
        render: (item) =>
          item.brand ? (
            <span>{item.brand}</span>
          ) : (
            <span className="compare-muted">—</span>
          ),
      },
      {
        key: 'category',
        label: 'Category',
        getCompareVal: (item) => formatCategoryName(item.category),
        render: (item) => <span>{formatCategoryName(item.category)}</span>,
      },
      {
        key: 'sku',
        label: 'SKU',
        getCompareVal: (item) => item.sku || '—',
        render: (item) =>
          item.sku ? (
            <span className="compare-mono tabular-nums">{item.sku}</span>
          ) : (
            <span className="compare-muted">—</span>
          ),
      },
      {
        key: 'weight',
        label: 'Weight',
        getCompareVal: (item) => (item.weight ? `${item.weight}` : '—'),
        render: (item) =>
          item.weight ? (
            <span className="tabular-nums">{item.weight} units</span>
          ) : (
            <span className="compare-muted">—</span>
          ),
      },
      {
        key: 'dimensions',
        label: 'Dimensions (W×H×D)',
        getCompareVal: (item) => formatDimensions(item.dimensions),
        render: (item) => {
          const text = formatDimensions(item.dimensions);
          return text === '—' ? (
            <span className="compare-muted">—</span>
          ) : (
            <span className="tabular-nums">{text}</span>
          );
        },
      },
      {
        key: 'minOrder',
        label: 'Min. Order Qty',
        getCompareVal: (item) =>
          item.minimumOrderQuantity ? String(item.minimumOrderQuantity) : '1',
        render: (item) => (
          <span className="tabular-nums">{item.minimumOrderQuantity || 1}</span>
        ),
      },
      {
        key: 'warranty',
        label: 'Warranty',
        getCompareVal: (item) => item.warrantyInformation || '—',
        render: (item) =>
          item.warrantyInformation ? (
            <span>{item.warrantyInformation}</span>
          ) : (
            <span className="compare-muted">—</span>
          ),
      },
      {
        key: 'shipping',
        label: 'Shipping',
        getCompareVal: (item) => item.shippingInformation || 'Standard Delivery',
        render: (item) => (
          <span>{item.shippingInformation || 'Standard Delivery'}</span>
        ),
      },
      {
        key: 'returns',
        label: 'Return Policy',
        getCompareVal: (item) => item.returnPolicy || '30-Day Easy Returns',
        render: (item) => <span>{item.returnPolicy || '30-Day Easy Returns'}</span>,
      },
      {
        key: 'overview',
        label: 'Overview',
        getCompareVal: (item) => item.description || '—',
        render: (item) => (
          <p className="compare-overview-text">{item.description || '—'}</p>
        ),
      },
    ];
  }, [lowestPrice, highestRating, priceDiffers, ratingDiffers]);

  if (!isCompareOpen) return null;

  const emptySlots = Math.max(0, maxCompareItems - compareCount);

  const handleAddMore = () => {
    closeCompare();
    navigate('/products');
  };

  return (
    <div
      className="compare-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          closeCompare();
        }
      }}
    >
      <div
        className="compare-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="compare-modal-title"
      >
        <div className="compare-modal-header">
          <div className="compare-modal-title-group">
            <div className="compare-modal-icon" aria-hidden="true">
              <ArrowLeftRight size={18} />
            </div>
            <div>
              <h2 id="compare-modal-title" className="compare-modal-title">
                Compare Products
              </h2>
              <p className="compare-modal-subtitle tabular-nums">
                {compareCount} of {maxCompareItems} selected
                {isRefreshing ? ' · Refreshing live specs...' : ''}
              </p>
            </div>
          </div>

          <div className="compare-modal-controls">
            {compareCount >= 2 && (
              <button
                type="button"
                className={`compare-diff-toggle ${highlightDiffs ? 'active' : ''}`}
                onClick={() => setHighlightDiffs((prev) => !prev)}
                aria-pressed={highlightDiffs}
              >
                <span className="compare-diff-check" aria-hidden="true">
                  {highlightDiffs ? <Check size={12} /> : null}
                </span>
                <span>Highlight differences</span>
              </button>
            )}

            <button
              type="button"
              className="btn btn-sm btn-ghost compare-clear-btn"
              onClick={clearCompare}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Clear All</span>
            </button>

            <button
              ref={closeBtnRef}
              type="button"
              className="compare-close-btn"
              onClick={closeCompare}
              aria-label="Close product comparison"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          className="compare-table-scroll"
          role="region"
          aria-label="Side-by-side product comparison table"
          tabIndex={0}
        >
          <table className="compare-table">
            <thead>
              <tr>
                <th scope="col" className="compare-attr-col compare-corner-cell">
                  <span className="compare-corner-label">Specification</span>
                  {compareCount === 1 && (
                    <span className="compare-corner-hint">
                      Add 1–2 more items to compare side by side.
                    </span>
                  )}
                </th>

                {compareItems.map((item) => {
                  const inCart = isInCart(item.id);
                  return (
                    <th key={item.id} scope="col" className="compare-product-col">
                      <div className="compare-product-head">
                        <button
                          type="button"
                          className="compare-col-remove"
                          onClick={() => removeFromCompare(item.id)}
                          aria-label={`Remove ${item.title} from comparison`}
                          title="Remove from comparison"
                        >
                          <X size={14} aria-hidden="true" />
                        </button>

                        <Link
                          to={`/products/${item.id}`}
                          onClick={closeCompare}
                          className="compare-product-img-wrap"
                        >
                          <ProductImage src={item.image} alt={item.title} />
                        </Link>

                        <div className="compare-product-meta">
                          {formatCategoryName(item.category)}
                          {item.brand ? ` · ${item.brand}` : ''}
                        </div>

                        <Link
                          to={`/products/${item.id}`}
                          onClick={closeCompare}
                          className="compare-product-title"
                        >
                          {item.title}
                        </Link>

                        <div className="compare-product-actions">
                          <button
                            type="button"
                            className={`btn btn-sm ${
                              inCart ? 'btn-secondary' : 'btn-primary'
                            } compare-add-btn`}
                            disabled={!item.inStock}
                            onClick={() => addToCart(item, 1)}
                          >
                            <ShoppingBag size={14} aria-hidden="true" />
                            <span>
                              {!item.inStock
                                ? 'Out of Stock'
                                : inCart
                                  ? 'Add More'
                                  : 'Add to Cart'}
                            </span>
                          </button>

                          <Link
                            to={`/products/${item.id}`}
                            onClick={closeCompare}
                            className="btn btn-sm btn-secondary compare-view-btn"
                            aria-label={`View details for ${item.title}`}
                            title="View Details"
                          >
                            <Eye size={14} aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    </th>
                  );
                })}

                {Array.from({ length: emptySlots }).map((_, idx) => (
                  <th
                    key={`empty-col-${idx}`}
                    scope="col"
                    className="compare-product-col compare-empty-col"
                  >
                    <button
                      type="button"
                      className="compare-empty-slot"
                      onClick={handleAddMore}
                    >
                      <span className="compare-empty-plus" aria-hidden="true">
                        <Plus size={18} />
                      </span>
                      <span className="compare-empty-title">Add a product</span>
                      <span className="compare-empty-hint">
                        Browse catalog to fill slot {compareCount + idx + 1}
                      </span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {specRows.map((row) => {
                const values = compareItems.map((item) => row.getCompareVal(item));
                const differs = hasDifferences(values);
                const rowClass =
                  highlightDiffs && differs ? 'compare-row is-diff' : 'compare-row';

                return (
                  <tr key={row.key} className={rowClass}>
                    <th scope="row" className="compare-attr-col">
                      <span>{row.label}</span>
                      {highlightDiffs && differs && (
                        <span className="compare-diff-note">Differs</span>
                      )}
                    </th>

                    {compareItems.map((item) => (
                      <td key={`${row.key}-${item.id}`} className="compare-value-cell">
                        {row.render(item)}
                      </td>
                    ))}

                    {Array.from({ length: emptySlots }).map((_, idx) => (
                      <td
                        key={`${row.key}-empty-${idx}`}
                        className="compare-value-cell compare-empty-cell"
                      >
                        <span className="compare-muted">—</span>
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="compare-modal-footer">
          <span className="compare-footer-note">
            Prices, ratings, and stock reflect live catalog availability.
          </span>
          <div className="compare-footer-actions">
            {compareCount < maxCompareItems && (
              <button
                type="button"
                className="btn btn-sm btn-secondary"
                onClick={handleAddMore}
              >
                <Plus size={14} aria-hidden="true" />
                <span>Add Another Item</span>
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={closeCompare}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
