import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useToast } from './ToastContext';
import { getProductById } from '../services/productService';

const COMPARE_STORAGE_KEY = 'tarzosphere_compare_v1';
export const MAX_COMPARE_ITEMS = 3;

const CompareContext = createContext(null);

function normalizeForCompare(product) {
  if (!product || product.id === undefined || product.id === null) return null;
  const numericId = Number(product.id);
  const id = Number.isInteger(numericId) && numericId > 0 ? numericId : product.id;

  const stockCount = Math.max(
    0,
    Math.round(Number(product.stockCount ?? product.stock ?? 0) || 0)
  );
  const ratingObj =
    product.rating && typeof product.rating === 'object'
      ? {
          rate: Number(product.rating.rate) || 0,
          count:
            Number(product.rating.count) ||
            (Array.isArray(product.reviews) ? product.reviews.length : 0),
        }
      : {
          rate: Number(product.rating) || 0,
          count: Array.isArray(product.reviews) ? product.reviews.length : 0,
        };

  return {
    id,
    title: String(product.title || ''),
    description: String(product.description || ''),
    category: String(product.category || 'general').toLowerCase(),
    brand: typeof product.brand === 'string' ? product.brand.trim() : '',
    sku: typeof product.sku === 'string' ? product.sku.trim() : '',
    price: Number(product.price) || 0,
    discountPercentage: Number(product.discountPercentage) || 0,
    rating: ratingObj,
    stockCount,
    availabilityStatus:
      product.availabilityStatus || (stockCount > 0 ? 'In Stock' : 'Out of Stock'),
    inStock: stockCount > 0 && product.availabilityStatus !== 'Out of Stock',
    image: product.image || product.thumbnail || '',
    weight:
      product.weight !== undefined && product.weight !== null && product.weight !== ''
        ? Number(product.weight)
        : null,
    dimensions:
      product.dimensions && typeof product.dimensions === 'object'
        ? {
            width: Number(product.dimensions.width) || 0,
            height: Number(product.dimensions.height) || 0,
            depth: Number(product.dimensions.depth) || 0,
          }
        : null,
    warrantyInformation:
      typeof product.warrantyInformation === 'string'
        ? product.warrantyInformation.trim()
        : '',
    shippingInformation:
      typeof product.shippingInformation === 'string'
        ? product.shippingInformation.trim()
        : '',
    returnPolicy:
      typeof product.returnPolicy === 'string' ? product.returnPolicy.trim() : '',
    minimumOrderQuantity:
      product.minimumOrderQuantity !== undefined && product.minimumOrderQuantity !== null
        ? Number(product.minimumOrderQuantity)
        : null,
    tags: Array.isArray(product.tags) ? product.tags.slice(0, 4) : [],
    highlights: Array.isArray(product.highlights) ? product.highlights.slice(0, 4) : [],
  };
}

function readStoredCompare() {
  try {
    const raw = window.localStorage.getItem(COMPARE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeForCompare)
      .filter(Boolean)
      .slice(0, MAX_COMPARE_ITEMS);
  } catch {
    return [];
  }
}

function writeStoredCompare(items) {
  try {
    window.localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors safely
  }
}

export function CompareProvider({ children }) {
  const { showToast } = useToast();
  const [compareItems, setCompareItems] = useState(() => readStoredCompare());
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    writeStoredCompare(compareItems);
  }, [compareItems]);

  // Refresh live stock, price, and specs whenever the comparison modal opens
  useEffect(() => {
    if (!isCompareOpen || compareItems.length === 0) return undefined;
    let active = true;

    async function refreshLiveSpecs() {
      setIsRefreshing(true);
      try {
        const updatedList = await Promise.all(
          compareItems.map(async (item) => {
            try {
              const fresh = await getProductById(item.id);
              return normalizeForCompare(fresh) || item;
            } catch {
              return item;
            }
          })
        );
        if (active) {
          setCompareItems(updatedList);
        }
      } finally {
        if (active) setIsRefreshing(false);
      }
    }

    refreshLiveSpecs();
    return () => {
      active = false;
    };
    // Intentionally keyed only to modal open state so toggling items inside modal doesn't loop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCompareOpen]);

  const isInCompare = useCallback(
    (productId) => compareItems.some((item) => String(item.id) === String(productId)),
    [compareItems]
  );

  const addToCompare = useCallback(
    (product) => {
      const normalized = normalizeForCompare(product);
      if (!normalized) return false;

      if (compareItems.some((item) => String(item.id) === String(normalized.id))) {
        return true;
      }

      if (compareItems.length >= MAX_COMPARE_ITEMS) {
        showToast(
          `You can compare up to ${MAX_COMPARE_ITEMS} items at a time. Remove one first.`,
          'info'
        );
        return false;
      }

      setCompareItems((prev) => {
        if (prev.some((item) => String(item.id) === String(normalized.id))) return prev;
        if (prev.length >= MAX_COMPARE_ITEMS) return prev;
        return [...prev, normalized];
      });

      const shortTitle =
        normalized.title.length > 28
          ? `${normalized.title.slice(0, 28)}...`
          : normalized.title;
      showToast(`Added "${shortTitle}" to compare`, 'success');
      return true;
    },
    [compareItems, showToast]
  );

  const removeFromCompare = useCallback(
    (productId) => {
      const target = compareItems.find((item) => String(item.id) === String(productId));
      setCompareItems((prev) => {
        const next = prev.filter((item) => String(item.id) !== String(productId));
        if (next.length === 0) {
          setIsCompareOpen(false);
        }
        return next;
      });
      if (target) {
        const shortTitle =
          target.title.length > 28 ? `${target.title.slice(0, 28)}...` : target.title;
        showToast(`Removed "${shortTitle}" from compare`, 'info');
      }
    },
    [compareItems, showToast]
  );

  const toggleCompare = useCallback(
    (product) => {
      if (!product || product.id === undefined || product.id === null) return;
      if (isInCompare(product.id)) {
        removeFromCompare(product.id);
      } else {
        addToCompare(product);
      }
    },
    [isInCompare, removeFromCompare, addToCompare]
  );

  const clearCompare = useCallback(() => {
    setCompareItems([]);
    setIsCompareOpen(false);
    showToast('Comparison list cleared', 'info');
  }, [showToast]);

  const openCompare = useCallback(() => {
    if (compareItems.length === 0) {
      showToast('Select at least 1 product to compare.', 'info');
      return;
    }
    setIsCompareOpen(true);
  }, [compareItems.length, showToast]);

  const closeCompare = useCallback(() => {
    setIsCompareOpen(false);
  }, []);

  const value = {
    compareItems,
    compareCount: compareItems.length,
    maxCompareItems: MAX_COMPARE_ITEMS,
    isCompareOpen,
    isRefreshing,
    isInCompare,
    addToCompare,
    removeFromCompare,
    toggleCompare,
    clearCompare,
    openCompare,
    closeCompare,
  };

  return <CompareContext.Provider value={value}>{children}</CompareContext.Provider>;
}

export function useCompare() {
  const context = useContext(CompareContext);
  if (!context) {
    throw new Error('useCompare must be used within a CompareProvider');
  }
  return context;
}
