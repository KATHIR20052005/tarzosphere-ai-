import { X, ArrowLeftRight } from 'lucide-react';
import { useCompare } from '../context/CompareContext';
import ProductImage from './ProductImage';

/**
 * Slim floating dock shown on the bottom-left whenever products are selected
 * for comparison, leaving the bottom-right Ask JR button unobstructed.
 */
export default function CompareBar() {
  const {
    compareItems,
    compareCount,
    maxCompareItems,
    isCompareOpen,
    removeFromCompare,
    clearCompare,
    openCompare,
  } = useCompare();

  if (compareCount === 0 || isCompareOpen) return null;

  const emptySlots = Math.max(0, maxCompareItems - compareCount);

  return (
    <aside
      className="compare-bar"
      aria-label="Product comparison tray"
    >
      <div className="compare-bar-items">
        {compareItems.map((item) => (
          <div key={item.id} className="compare-bar-slot filled" title={item.title}>
            <div className="compare-bar-thumb">
              <ProductImage src={item.image} alt={item.title} />
            </div>
            <button
              type="button"
              className="compare-bar-remove"
              onClick={() => removeFromCompare(item.id)}
              aria-label={`Remove ${item.title} from comparison`}
            >
              <X size={11} aria-hidden="true" />
            </button>
          </div>
        ))}

        {Array.from({ length: emptySlots }).map((_, idx) => (
          <div
            key={`empty-${idx}`}
            className="compare-bar-slot empty"
            aria-hidden="true"
            title="Select another product to compare"
          >
            <span>+</span>
          </div>
        ))}
      </div>

      <div className="compare-bar-meta">
        <span className="compare-bar-count tabular-nums">
          {compareCount} / {maxCompareItems} selected
        </span>
      </div>

      <div className="compare-bar-actions">
        <button
          type="button"
          className="compare-bar-clear"
          onClick={clearCompare}
          aria-label="Clear comparison list"
        >
          Clear
        </button>
        <button
          type="button"
          className="btn btn-sm compare-bar-open-btn"
          onClick={openCompare}
        >
          <ArrowLeftRight size={14} aria-hidden="true" />
          <span className="compare-label-desktop">Compare Now</span>
          <span className="compare-label-mobile tabular-nums">Compare ({compareCount})</span>
        </button>
      </div>
    </aside>
  );
}
