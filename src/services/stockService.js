import {
  collection,
  getDocs,
  query,
  limit,
} from 'firebase/firestore';
import { db } from '../firebase/config';

const STOCK_COLLECTION = 'stockAdjustments';
const CACHE_TTL_MS = 30 * 1000;

let cachedSoldMap = null;
let cachedExpiresAt = 0;

/**
 * Fetch live cumulative sold counts from Firestore stockAdjustments collection.
 * Cached briefly (30s) and invalidated immediately whenever an order is placed.
 */
export async function fetchStockAdjustments(forceRefresh = false) {
  if (!forceRefresh && cachedSoldMap && Date.now() < cachedExpiresAt) {
    return cachedSoldMap;
  }

  try {
    const q = query(collection(db, STOCK_COLLECTION), limit(500));
    const snap = await getDocs(q);
    const nextMap = {};
    snap.docs.forEach((d) => {
      const data = d.data();
      const sold = Math.max(0, Math.round(Number(data?.soldCount) || 0));
      if (sold > 0) {
        nextMap[String(data.productId || d.id)] = sold;
      }
    });
    cachedSoldMap = nextMap;
    cachedExpiresAt = Date.now() + CACHE_TTL_MS;
    return cachedSoldMap;
  } catch (err) {
    console.warn('Unable to fetch stock adjustments:', err?.message || err);
    return cachedSoldMap || {};
  }
}

/**
 * Return the currently cached sold-count map without triggering a network read.
 */
export function getCachedStockAdjustments() {
  return cachedSoldMap || {};
}

/**
 * Update the in-memory stock cache immediately after an order commits.
 */
export function applyOrderDeltasToStockCache(deltas = {}) {
  const next = { ...(cachedSoldMap || {}) };
  Object.entries(deltas).forEach(([productId, qty]) => {
    const add = Math.max(0, Math.round(Number(qty) || 0));
    if (add > 0) {
      next[String(productId)] = Math.max(0, Math.round(Number(next[String(productId)] || 0))) + add;
    }
  });
  cachedSoldMap = next;
  cachedExpiresAt = Date.now() + CACHE_TTL_MS;
  return cachedSoldMap;
}

/**
 * Force the next read to fetch fresh stock counts from Firestore.
 */
export function invalidateStockCache() {
  cachedExpiresAt = 0;
}

/**
 * Apply soldCount adjustment to a normalized product record so stockCount and
 * inStock status reflect real orders placed on the storefront.
 */
export function applyStockAdjustmentToProduct(product, soldMap = {}) {
  if (!product || product.id === undefined || product.id === null) return product;
  const idKey = String(product.id);
  const baseStock = Math.max(
    0,
    Math.round(
      Number(
        product.baseStockCount !== undefined
          ? product.baseStockCount
          : product.stockCount !== undefined
            ? product.stockCount
            : product.stock ?? 0
      )
    )
  );
  const soldCount = Math.max(0, Math.round(Number(soldMap?.[idKey]) || 0));
  const remainingStock = Math.max(0, baseStock - soldCount);
  const availabilityStatus =
    remainingStock <= 0
      ? 'Out of Stock'
      : remainingStock <= 5
        ? 'Low Stock'
        : 'In Stock';

  return {
    ...product,
    baseStockCount: baseStock,
    soldCount,
    stockCount: remainingStock,
    inStock: remainingStock > 0,
    availabilityStatus,
  };
}
