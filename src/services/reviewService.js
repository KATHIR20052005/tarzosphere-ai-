import {
  collection,
  doc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../firebase/config';

const REVIEWS_COLLECTION = 'reviews';

function clampString(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

/**
 * Fetch all customer reviews submitted for a specific product.
 */
export async function getProductReviews(productId) {
  if (!productId) return [];
  const path = REVIEWS_COLLECTION;
  try {
    const q = query(
      collection(db, REVIEWS_COLLECTION),
      where('productId', '==', String(productId)),
      limit(60)
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    return items.sort((a, b) => {
      const tA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
      const tB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
      return tB - tA;
    });
  } catch (err) {
    console.warn('Unable to load product reviews:', err?.message || err);
    return [];
  }
}

/**
 * Submit a new customer review for a product.
 */
export async function addProductReview({ productId, userId, userName, rating, comment }) {
  if (!userId) {
    throw new Error('Please sign in to submit a review.');
  }
  const safeRating = Math.max(1, Math.min(5, Math.round(Number(rating) || 0)));
  const safeComment = clampString(comment, 1500);
  if (safeComment.length < 3) {
    throw new Error('Please write at least a short review comment.');
  }

  const newRef = doc(collection(db, REVIEWS_COLLECTION));
  const path = `${REVIEWS_COLLECTION}/${newRef.id}`;
  const payload = {
    productId: String(productId),
    userId: String(userId),
    userName: clampString(userName, 100) || 'Verified Customer',
    rating: safeRating,
    comment: safeComment,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(newRef, payload);
    return {
      id: newRef.id,
      ...payload,
      createdAt: new Date(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Delete a customer review (author or admin only).
 */
export async function deleteProductReview(reviewId) {
  if (!reviewId) return;
  const path = `${REVIEWS_COLLECTION}/${reviewId}`;
  try {
    await deleteDoc(doc(db, REVIEWS_COLLECTION, String(reviewId)));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
