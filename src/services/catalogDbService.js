import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../firebase/config';

const PRODUCTS_COLLECTION = 'products';
const CATEGORIES_COLLECTION = 'categories';

function clampString(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function slugifyId(input) {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function isValidImageUrl(url) {
  if (!url) return true;
  const trimmed = String(url).trim();
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Fetch admin-created custom products from Firestore.
 */
export async function fetchCustomProducts(maxResults = 100) {
  try {
    const q = query(collection(db, PRODUCTS_COLLECTION), limit(maxResults));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        ...data,
        id: data.id || d.id,
        inStock: Number(data.stockCount ?? 0) > 0,
        source: 'firestore',
      };
    });
  } catch (err) {
    console.warn('Unable to fetch custom products from Firestore:', err?.message || err);
    return [];
  }
}

/**
 * Fetch a single custom product by ID from Firestore.
 */
export async function fetchCustomProductById(productId) {
  if (!productId) return null;
  try {
    const snap = await getDoc(doc(db, PRODUCTS_COLLECTION, String(productId)));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      ...data,
      id: data.id || snap.id,
      inStock: Number(data.stockCount ?? 0) > 0,
      source: 'firestore',
    };
  } catch {
    return null;
  }
}

/**
 * Create a custom product in Firestore (admin only).
 */
export async function createCustomProduct(productData) {
  let numericId = Number(productData.id);
  if (!Number.isInteger(numericId) || numericId < 1000) {
    // Generate a compact unique positive integer ID >= 1001
    numericId = 1000 + (Math.floor(Date.now() / 100) % 899999);
  }
  const safeId = String(numericId);
  const path = `${PRODUCTS_COLLECTION}/${safeId}`;

  const safeImage = clampString(productData.image, 600);
  if (safeImage && !isValidImageUrl(safeImage)) {
    throw new Error('Please provide a valid http(s) image URL.');
  }

  const payload = {
    id: safeId,
    title: clampString(productData.title, 200),
    price: Math.max(0, Number(productData.price) || 0),
    description: clampString(productData.description, 3000),
    category: clampString(productData.category, 80).toLowerCase(),
    image: safeImage,
    stockCount: Math.max(0, Math.round(Number(productData.stockCount) || 0)),
    rating: {
      rate: Math.max(0, Math.min(5, Number(productData.rating?.rate ?? 4.5))),
      count: Math.max(0, Math.round(Number(productData.rating?.count ?? 0))),
    },
    ...(productData.seoTitle ? { seoTitle: clampString(productData.seoTitle, 120) } : {}),
    ...(Array.isArray(productData.highlights) && productData.highlights.length > 0
      ? { highlights: productData.highlights.map((h) => clampString(h, 200)).filter(Boolean).slice(0, 8) }
      : {}),
    ...(Array.isArray(productData.tags) && productData.tags.length > 0
      ? { tags: productData.tags.map((t) => clampString(t, 40)).filter(Boolean).slice(0, 10) }
      : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, PRODUCTS_COLLECTION, safeId), payload);
    return { ...payload, inStock: payload.stockCount > 0, source: 'firestore' };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Update an existing custom product or inventory count in Firestore (admin only).
 */
export async function updateCustomProduct(productId, updates, existingCreatedAt = null) {
  if (!productId) {
    throw new Error('Product ID is required.');
  }
  const safeId = String(productId);
  const path = `${PRODUCTS_COLLECTION}/${safeId}`;

  const safeImage = clampString(updates.image, 600);
  if (safeImage && !isValidImageUrl(safeImage)) {
    throw new Error('Please provide a valid http(s) image URL.');
  }

  const ref = doc(db, PRODUCTS_COLLECTION, safeId);
  const currentSnap = await getDoc(ref);
  if (!currentSnap.exists()) {
    throw new Error('Product not found in store inventory.');
  }
  const current = currentSnap.data();

  const payload = {
    id: safeId,
    title: clampString(updates.title ?? current.title, 200),
    price: Math.max(0, Number(updates.price ?? current.price) || 0),
    description: clampString(updates.description ?? current.description, 3000),
    category: clampString(updates.category ?? current.category, 80).toLowerCase(),
    image: safeImage || current.image || '',
    stockCount: Math.max(0, Math.round(Number(updates.stockCount ?? current.stockCount) || 0)),
    rating: current.rating || { rate: 4.5, count: 0 },
    ...(updates.seoTitle !== undefined
      ? { seoTitle: clampString(updates.seoTitle, 120) }
      : current.seoTitle
        ? { seoTitle: current.seoTitle }
        : {}),
    ...(Array.isArray(updates.highlights)
      ? { highlights: updates.highlights.map((h) => clampString(h, 200)).filter(Boolean).slice(0, 8) }
      : current.highlights
        ? { highlights: current.highlights }
        : {}),
    ...(Array.isArray(updates.tags)
      ? { tags: updates.tags.map((t) => clampString(t, 40)).filter(Boolean).slice(0, 10) }
      : current.tags
        ? { tags: current.tags }
        : {}),
    createdAt: existingCreatedAt || current.createdAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return { ...payload, inStock: payload.stockCount > 0, source: 'firestore' };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Delete a custom product from Firestore (admin only).
 */
export async function deleteCustomProduct(productId) {
  if (!productId) return;
  const path = `${PRODUCTS_COLLECTION}/${productId}`;
  try {
    await deleteDoc(doc(db, PRODUCTS_COLLECTION, String(productId)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Fetch custom store categories from Firestore.
 */
export async function fetchCustomCategories(maxResults = 50) {
  try {
    const q = query(collection(db, CATEGORIES_COLLECTION), limit(maxResults));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (err) {
    console.warn('Unable to fetch custom categories:', err?.message || err);
    return [];
  }
}

/**
 * Create a new category document in Firestore (admin only).
 */
export async function createCustomCategory({ name, description = '' }) {
  const safeName = clampString(name, 80);
  const slug = slugifyId(safeName);
  if (!slug || safeName.length < 2) {
    throw new Error('Category name must be at least 2 characters.');
  }
  const path = `${CATEGORIES_COLLECTION}/${slug}`;
  const payload = {
    id: slug,
    name: safeName,
    slug,
    ...(description ? { description: clampString(description, 300) } : {}),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, CATEGORIES_COLLECTION, slug), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Delete a category document from Firestore (admin only).
 */
export async function deleteCustomCategory(categoryId) {
  if (!categoryId) return;
  const path = `${CATEGORIES_COLLECTION}/${categoryId}`;
  try {
    await deleteDoc(doc(db, CATEGORIES_COLLECTION, String(categoryId)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
