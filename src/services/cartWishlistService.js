import {
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
  writeBatch,
  runTransaction,
  query,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../firebase/config';

function clampString(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function sanitizeRating(rating) {
  if (!rating || typeof rating !== 'object') return undefined;
  const rate = Number(rating.rate);
  const count = Number(rating.count);
  if (Number.isNaN(rate) || Number.isNaN(count)) return undefined;
  return {
    rate: Math.max(0, Math.min(5, rate)),
    count: Math.max(0, Math.round(count)),
  };
}

export function getCartItemDocId(productId, selectedColor = '', selectedSize = '') {
  const numId = String(Math.round(Number(productId)));
  const colorSlug = clampString(selectedColor, 40)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const sizeSlug = clampString(selectedSize, 24)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const parts = [numId];
  if (colorSlug) parts.push(colorSlug);
  if (sizeSlug) parts.push(`size-${sizeSlug}`);
  return parts.join('__');
}

function buildCartDocPayload(item) {
  const safeRating = sanitizeRating(item.rating);
  const safeColor = clampString(item.selectedColor || '', 40);
  const safeSize = clampString(item.selectedSize || '', 24);
  const payload = {
    id: Math.round(Number(item.id)),
    title: clampString(item.title, 250) || 'Product',
    price: Math.max(0, Number(item.price) || 0),
    image: clampString(item.image, 500),
    category: clampString(item.category, 80) || 'general',
    quantity: Math.max(1, Math.min(99, Math.round(Number(item.quantity) || 1))),
    updatedAt: serverTimestamp(),
  };
  if (safeRating) {
    payload.rating = safeRating;
  }
  if (safeColor) {
    payload.selectedColor = safeColor;
  }
  if (safeSize) {
    payload.selectedSize = safeSize;
  }
  return payload;
}

function buildWishlistDocPayload(item) {
  const safeRating = sanitizeRating(item.rating);
  const safeColor = clampString(item.selectedColor || '', 40);
  const payload = {
    id: Math.round(Number(item.id)),
    title: clampString(item.title, 250) || 'Product',
    price: Math.max(0, Number(item.price) || 0),
    image: clampString(item.image, 500),
    category: clampString(item.category, 80) || 'general',
    description: clampString(item.description || '', 2000),
    addedAt: serverTimestamp(),
  };
  if (safeRating) {
    payload.rating = safeRating;
  }
  if (safeColor) {
    payload.selectedColor = safeColor;
  }
  return payload;
}

/**
 * Fetch authenticated user's cart items from users/{uid}/cart.
 */
export async function fetchUserCart(uid) {
  const path = `users/${uid}/cart`;
  try {
    const q = query(collection(db, 'users', uid, 'cart'), limit(100));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => d.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Create or update a single cart item in users/{uid}/cart/{itemDocId}.
 */
export async function upsertCartItem(uid, item) {
  const itemId = getCartItemDocId(item.id, item.selectedColor, item.selectedSize);
  const path = `users/${uid}/cart/${itemId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'cart', itemId), buildCartDocPayload(item));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Remove a single cart item from users/{uid}/cart/{itemDocId}.
 */
export async function deleteCartItem(uid, productId, selectedColor = '', selectedSize = '') {
  const itemId = getCartItemDocId(productId, selectedColor, selectedSize);
  const path = `users/${uid}/cart/${itemId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'cart', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Clear all items in users/{uid}/cart using a Firestore batch.
 */
export async function clearUserCart(uid, items = []) {
  const path = `users/${uid}/cart`;
  try {
    let ids = items.map((item) =>
      getCartItemDocId(item.id, item.selectedColor, item.selectedSize)
    );
    if (ids.length === 0) {
      const snap = await getDocs(query(collection(db, 'users', uid, 'cart'), limit(100)));
      ids = snap.docs.map((d) => d.id);
    }
    if (ids.length === 0) return;

    const batch = writeBatch(db);
    ids.forEach((itemId) => {
      batch.delete(doc(db, 'users', uid, 'cart', itemId));
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Merge guest localStorage cart items into cloud cart without duplicates per product+color.
 */
export async function mergeGuestAndCloudCart(uid, guestItems = []) {
  const cloudItems = await fetchUserCart(uid);
  if (!guestItems || guestItems.length === 0) {
    return cloudItems;
  }

  const mergedMap = new Map();
  cloudItems.forEach((item) => {
    const key = getCartItemDocId(item.id, item.selectedColor, item.selectedSize);
    mergedMap.set(key, { ...item });
  });

  const itemsToPersist = [];
  guestItems.forEach((guestItem) => {
    const id = Math.round(Number(guestItem.id));
    if (!id) return;
    const selectedColor = clampString(guestItem.selectedColor || '', 40);
    const selectedSize = clampString(guestItem.selectedSize || '', 24);
    const key = getCartItemDocId(id, selectedColor, selectedSize);
    const guestQty = Math.max(1, Math.min(99, Math.round(Number(guestItem.quantity) || 1)));

    if (mergedMap.has(key)) {
      const existing = mergedMap.get(key);
      const combinedQty = Math.min(99, (Number(existing.quantity) || 1) + guestQty);
      const updated = { ...existing, quantity: combinedQty };
      mergedMap.set(key, updated);
      itemsToPersist.push(updated);
    } else {
      const added = {
        id,
        title: guestItem.title,
        price: Number(guestItem.price),
        image: guestItem.image,
        category: guestItem.category,
        rating: guestItem.rating,
        quantity: guestQty,
      };
      if (selectedColor) {
        added.selectedColor = selectedColor;
      }
      if (selectedSize) {
        added.selectedSize = selectedSize;
      }
      mergedMap.set(key, added);
      itemsToPersist.push(added);
    }
  });

  if (itemsToPersist.length > 0) {
    const path = `users/${uid}/cart`;
    try {
      const batch = writeBatch(db);
      itemsToPersist.forEach((item) => {
        const itemId = getCartItemDocId(item.id, item.selectedColor, item.selectedSize);
        batch.set(doc(db, 'users', uid, 'cart', itemId), buildCartDocPayload(item));
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  return Array.from(mergedMap.values());
}

/**
 * Fetch authenticated user's wishlist items from users/{uid}/wishlist.
 */
export async function fetchUserWishlist(uid) {
  const path = `users/${uid}/wishlist`;
  try {
    const q = query(collection(db, 'users', uid, 'wishlist'), limit(100));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => d.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Add a product to users/{uid}/wishlist/{productId} idempotently.
 */
export async function addCloudWishlistItem(uid, item) {
  const itemId = String(Math.round(Number(item.id)));
  const path = `users/${uid}/wishlist/${itemId}`;
  try {
    const itemRef = doc(db, 'users', uid, 'wishlist', itemId);
    await runTransaction(db, async (transaction) => {
      const snap = await transaction.get(itemRef);
      if (snap.exists()) return;
      transaction.set(itemRef, buildWishlistDocPayload(item));
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Remove a product from users/{uid}/wishlist/{productId}.
 */
export async function deleteCloudWishlistItem(uid, productId) {
  const itemId = String(Math.round(Number(productId)));
  const path = `users/${uid}/wishlist/${itemId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'wishlist', itemId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Clear all items in users/{uid}/wishlist using a Firestore batch.
 */
export async function clearUserWishlist(uid, items = []) {
  const path = `users/${uid}/wishlist`;
  try {
    let ids = items.map((item) => String(Math.round(Number(item.id))));
    if (ids.length === 0) {
      const snap = await getDocs(query(collection(db, 'users', uid, 'wishlist'), limit(100)));
      ids = snap.docs.map((d) => d.id);
    }
    if (ids.length === 0) return;

    const batch = writeBatch(db);
    ids.forEach((itemId) => {
      batch.delete(doc(db, 'users', uid, 'wishlist', itemId));
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Merge guest localStorage wishlist into cloud wishlist without duplicates.
 */
export async function mergeGuestAndCloudWishlist(uid, guestItems = []) {
  const cloudItems = await fetchUserWishlist(uid);
  if (!guestItems || guestItems.length === 0) {
    return cloudItems;
  }

  const mergedMap = new Map();
  cloudItems.forEach((item) => {
    mergedMap.set(Number(item.id), { ...item });
  });

  const newItemsToPersist = [];
  guestItems.forEach((guestItem) => {
    const id = Math.round(Number(guestItem.id));
    if (!id || mergedMap.has(id)) return;

    const normalized = {
      id,
      title: guestItem.title,
      price: Number(guestItem.price),
      image: guestItem.image,
      category: guestItem.category,
      description: guestItem.description || '',
      rating: guestItem.rating,
    };
    if (guestItem.selectedColor) {
      normalized.selectedColor = clampString(guestItem.selectedColor, 40);
    }
    mergedMap.set(id, normalized);
    newItemsToPersist.push(normalized);
  });

  if (newItemsToPersist.length > 0) {
    const path = `users/${uid}/wishlist`;
    try {
      const batch = writeBatch(db);
      newItemsToPersist.forEach((item) => {
        const itemId = String(Math.round(Number(item.id)));
        batch.set(doc(db, 'users', uid, 'wishlist', itemId), buildWishlistDocPayload(item));
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }

  return Array.from(mergedMap.values());
}
