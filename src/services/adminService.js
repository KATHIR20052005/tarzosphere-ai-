import {
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc,
  query,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../firebase/config';

export const OWNER_ADMIN_EMAIL = 'elangkathirs0@gmail.com';
export const ORDER_STATUS_OPTIONS = [
  'Pending',
  'Confirmed',
  'Shipped',
  'Delivered',
  'Cancelled',
];

function getTimestampMillis(ts) {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  const parsed = new Date(ts).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

/**
 * Determine whether the signed-in Firebase user is a verified store administrator.
 */
export async function checkUserAdminAccess(firebaseUser) {
  if (!firebaseUser?.uid) return false;

  if (
    firebaseUser.emailVerified === true &&
    firebaseUser.email?.toLowerCase() === OWNER_ADMIN_EMAIL
  ) {
    return true;
  }

  const path = `admins/${firebaseUser.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', firebaseUser.uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Fetch all customer orders across the store for the admin dashboard.
 */
export async function getAllOrdersAdmin(maxResults = 500) {
  const path = 'orders';
  try {
    const q = query(collection(db, path), limit(maxResults));
    const snapshot = await getDocs(q);
    const orders = snapshot.docs.map((d) => d.data());
    return orders.sort(
      (a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Update a customer order's fulfillment status as a verified store admin.
 */
export async function updateOrderStatusAdmin(orderId, nextStatus) {
  if (!orderId) {
    throw new Error('Order ID is required to update status.');
  }
  if (!ORDER_STATUS_OPTIONS.includes(nextStatus)) {
    throw new Error(`Unsupported order status: ${nextStatus}`);
  }

  const path = `orders/${orderId}`;
  try {
    await updateDoc(doc(db, 'orders', orderId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Fetch registered customer profiles from Firestore for admin order aggregation.
 */
export async function getAllCustomersAdmin(maxResults = 150) {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(maxResults));
    const snapshot = await getDocs(q);
    const users = snapshot.docs.map((d) => d.data());
    return users.sort(
      (a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Fetch all customer contact messages submitted through the Contact page.
 */
export async function getAllContactMessagesAdmin(maxResults = 150) {
  const path = 'contactMessages';
  try {
    const q = query(collection(db, path), limit(maxResults));
    const snapshot = await getDocs(q);
    const messages = snapshot.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    }));
    return messages.sort(
      (a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
