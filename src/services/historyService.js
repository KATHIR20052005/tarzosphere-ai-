import {
  collection,
  doc,
  getDocs,
  setDoc,
  query,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase/config';

const LOCAL_HISTORY_KEY = 'tarzos_browsing_history';

function readLocalHistory() {
  try {
    const raw = window.localStorage.getItem(LOCAL_HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalHistory(entries) {
  try {
    window.localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(entries.slice(0, 25)));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Record a product view in localStorage and (if signed in) Firestore browsingHistory.
 */
export async function recordProductView(product, uid = null) {
  if (!product || !product.id) return;
  const productId = String(product.id).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!productId) return;
  const category = String(product.category || 'general').slice(0, 80);

  const local = readLocalHistory().filter((item) => String(item.productId) !== productId);
  local.unshift({ productId, category, viewedAt: Date.now() });
  writeLocalHistory(local);

  if (!uid) return;
  try {
    await setDoc(doc(db, 'users', uid, 'browsingHistory', productId), {
      productId,
      category,
      viewedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Unable to sync browsing history:', err?.message || err);
  }
}

/**
 * Return recently viewed product IDs for personalized recommendations.
 */
export async function getBrowsingHistoryIds(uid = null) {
  const localIds = readLocalHistory().map((e) => String(e.productId));
  if (!uid) return localIds;

  try {
    const q = query(collection(db, 'users', uid, 'browsingHistory'), limit(30));
    const snap = await getDocs(q);
    const cloudEntries = snap.docs
      .map((d) => d.data())
      .sort((a, b) => {
        const tA = a.viewedAt?.toMillis ? a.viewedAt.toMillis() : 0;
        const tB = b.viewedAt?.toMillis ? b.viewedAt.toMillis() : 0;
        return tB - tA;
      })
      .map((entry) => String(entry.productId));

    return Array.from(new Set([...cloudEntries, ...localIds])).slice(0, 25);
  } catch {
    return localIds;
  }
}
