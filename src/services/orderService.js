import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  onSnapshot,
  runTransaction,
  query,
  where,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { db, OperationType, handleFirestoreError } from '../firebase/config';
import { applyOrderDeltasToStockCache } from './stockService';

const ORDERS_COLLECTION = 'orders';
const STOCK_COLLECTION = 'stockAdjustments';

/**
 * Standard 4-stage fulfillment timeline aligned with Firestore order status enum.
 */
export const DELIVERY_STAGES = [
  {
    key: 'Pending',
    title: 'Order Placed',
    shortLabel: 'Placed',
    description: 'Your order has been received and queued for store verification.',
  },
  {
    key: 'Confirmed',
    title: 'Confirmed & Packed',
    shortLabel: 'Confirmed',
    description: 'Items are verified, quality-inspected, and securely packed for dispatch.',
  },
  {
    key: 'Shipped',
    title: 'Shipped / In Transit',
    shortLabel: 'Shipped',
    description: 'Handed over to our courier partner and on the way to your destination city.',
  },
  {
    key: 'Delivered',
    title: 'Delivered',
    shortLabel: 'Delivered',
    description: 'Successfully delivered to your shipping address.',
  },
];

function clampString(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

/**
 * Generate a unique alphanumeric order reference ID.
 */
export function generateOrderId() {
  const year = new Date().getFullYear();
  let randomDigits = 0;
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    randomDigits = 100000 + (arr[0] % 900000);
  } else {
    randomDigits = Math.floor(100000 + Math.random() * 900000);
  }
  const suffix = Date.now().toString(36).slice(-4).toUpperCase();
  return `SE-${year}-${randomDigits}-${suffix}`;
}

/**
 * Save a new customer order to Firestore orders/{orderId} (Cash on Delivery).
 */
export async function createOrder({
  orderId,
  userId,
  customer,
  items,
  totalItems,
  subtotalInr,
  deliveryChargeInr,
  discountInr = 0,
  finalTotalInr,
  paymentMethod = 'Cash on Delivery',
  baseStockMap = {},
}) {
  if (!userId) {
    throw new Error('Customer authentication is required to place an order.');
  }

  const safeOrderId = orderId || generateOrderId();
  const path = `${ORDERS_COLLECTION}/${safeOrderId}`;

  const sanitizedItems = items.slice(0, 50).map((item) => {
    const cleanColor = clampString(item.selectedColor, 40);
    const cleanSize = clampString(item.selectedSize, 24);
    return {
      id: Math.round(Number(item.id)),
      title: clampString(item.title, 250) || 'Product',
      price: Math.max(0, Number(item.price) || 0),
      image: clampString(item.image, 500),
      category: clampString(item.category, 80) || 'general',
      quantity: Math.max(1, Math.min(99, Math.round(Number(item.quantity) || 1))),
      ...(cleanColor ? { selectedColor: cleanColor } : {}),
      ...(cleanSize ? { selectedSize: cleanSize } : {}),
    };
  });

  // Aggregate ordered quantities per unique product ID so multiple variants reduce stock accurately.
  const qtyByProductId = new Map();
  const titleByProductId = new Map();
  sanitizedItems.forEach((item) => {
    const key = String(item.id);
    qtyByProductId.set(key, (qtyByProductId.get(key) || 0) + item.quantity);
    if (!titleByProductId.has(key)) {
      titleByProductId.set(key, item.title);
    }
  });

  const safeSubtotal = Math.max(0, Math.round(Number(subtotalInr) || 0));
  const safeDelivery = Math.max(0, Math.round(Number(deliveryChargeInr) || 0));
  const safeDiscount = Math.max(0, Math.min(safeSubtotal, Math.round(Number(discountInr) || 0)));
  const safeTotal = safeSubtotal + safeDelivery - safeDiscount;

  const payload = {
    orderId: safeOrderId,
    userId,
    customer: {
      fullName: clampString(customer.fullName, 100),
      email: clampString(customer.email, 150),
      phone: clampString(customer.phone, 20),
      address: clampString(customer.address, 250),
      city: clampString(customer.city, 80),
      state: clampString(customer.state, 80),
      pincode: clampString(customer.pincode, 15),
    },
    items: sanitizedItems,
    totalItems: Math.max(1, Math.round(Number(totalItems) || sanitizedItems.length)),
    subtotalInr: safeSubtotal,
    deliveryChargeInr: safeDelivery,
    discountInr: safeDiscount,
    finalTotalInr: safeTotal,
    currency: 'INR',
    status: 'Pending',
    paymentStatus: 'PENDING',
    paymentMethod: clampString(paymentMethod, 60) || 'Cash on Delivery',
    createdAt: serverTimestamp(),
  };

  try {
    const committedDeltas = {};

    await runTransaction(db, async (tx) => {
      const orderRef = doc(db, ORDERS_COLLECTION, safeOrderId);
      const stockEntries = Array.from(qtyByProductId.entries());

      // Phase 1: read all affected stock adjustment docs before writing
      const stockSnapshots = await Promise.all(
        stockEntries.map(async ([productId, orderedQty]) => {
          const stockRef = doc(db, STOCK_COLLECTION, productId);
          const snap = await tx.get(stockRef);
          const existingSold = snap.exists()
            ? Math.max(0, Math.round(Number(snap.data()?.soldCount) || 0))
            : 0;

          if (Object.prototype.hasOwnProperty.call(baseStockMap, productId)) {
            const baseStock = Math.max(0, Math.round(Number(baseStockMap[productId]) || 0));
            const available = Math.max(0, baseStock - existingSold);
            if (orderedQty > available) {
              const title = titleByProductId.get(productId) || 'this product';
              const err = new Error(
                available <= 0
                  ? `"${title}" is currently out of stock.`
                  : `Only ${available} unit${available === 1 ? '' : 's'} left in stock for "${title}".`
              );
              err.isStockError = true;
              throw err;
            }
          }

          return { productId, stockRef, orderedQty, existingSold };
        })
      );

      // Phase 2: write the order document and every stock decrement atomically
      tx.set(orderRef, payload);

      stockSnapshots.forEach(({ productId, stockRef, orderedQty, existingSold }) => {
        const nextSold = existingSold + orderedQty;
        tx.set(stockRef, {
          productId,
          soldCount: nextSold,
          lastOrderId: safeOrderId,
          updatedAt: serverTimestamp(),
        });
        committedDeltas[productId] = orderedQty;
      });
    });

    // Immediately reflect the reduced stock across client views
    applyOrderDeltasToStockCache(committedDeltas);

    return {
      ...payload,
      stockReduced: true,
      placedAt: new Date().toLocaleDateString('en-IN', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
    };
  } catch (error) {
    if (error?.isStockError) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Create a PENDING Razorpay order document in Firestore before opening Checkout.
 * Does NOT decrement stock or clear cart until server-side payment verification succeeds.
 */
export async function createPendingRazorpayOrder({
  internalOrderId,
  razorpayOrderId,
  userId,
  customer,
  items,
  totalItems,
  subtotalInr,
  deliveryChargeInr,
  discountInr = 0,
  finalTotalInr,
  paymentMethod,
}) {
  if (!userId || !internalOrderId || !razorpayOrderId) {
    throw new Error('Missing required Razorpay order metadata.');
  }

  const orderRef = doc(db, ORDERS_COLLECTION, internalOrderId);
  const existingSnap = await getDoc(orderRef).catch(() => null);
  if (existingSnap?.exists()) {
    return existingSnap.data();
  }

  const sanitizedItems = items.slice(0, 50).map((item) => {
    const cleanColor = clampString(item.selectedColor, 40);
    const cleanSize = clampString(item.selectedSize, 24);
    return {
      id: Math.round(Number(item.id)),
      title: clampString(item.title, 250) || 'Product',
      price: Math.max(0, Number(item.priceUsd ?? item.price) || 0),
      image: clampString(item.image, 500),
      category: clampString(item.category, 80) || 'general',
      quantity: Math.max(1, Math.min(99, Math.round(Number(item.quantity) || 1))),
      ...(cleanColor ? { selectedColor: cleanColor } : {}),
      ...(cleanSize ? { selectedSize: cleanSize } : {}),
    };
  });

  const safeSubtotal = Math.max(0, Math.round(Number(subtotalInr) || 0));
  const safeDelivery = Math.max(0, Math.round(Number(deliveryChargeInr) || 0));
  const safeDiscount = Math.max(0, Math.min(safeSubtotal, Math.round(Number(discountInr) || 0)));
  const safeTotal = safeSubtotal + safeDelivery - safeDiscount;

  const payload = {
    orderId: internalOrderId,
    userId,
    customer: {
      fullName: clampString(customer.fullName, 100),
      email: clampString(customer.email, 150),
      phone: clampString(customer.phone, 20),
      address: clampString(customer.address, 250),
      city: clampString(customer.city, 80),
      state: clampString(customer.state, 80),
      pincode: clampString(customer.pincode, 15),
    },
    items: sanitizedItems,
    totalItems: Math.max(1, Math.round(Number(totalItems) || sanitizedItems.length)),
    subtotalInr: safeSubtotal,
    deliveryChargeInr: safeDelivery,
    discountInr: safeDiscount,
    finalTotalInr: safeTotal,
    currency: 'INR',
    status: 'Pending',
    paymentStatus: 'PENDING',
    paymentMethod: clampString(paymentMethod, 60) || 'UPI (Razorpay)',
    razorpayOrderId: clampString(razorpayOrderId, 64),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(orderRef, payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${ORDERS_COLLECTION}/${internalOrderId}`);
  }
}

/**
 * After backend HMAC + Razorpay API verification succeeds, atomically mark the
 * Firestore order as Confirmed/SUCCESS and deduct purchased quantities from stock.
 */
export async function markOrderPaymentVerified({
  internalOrderId,
  razorpayPaymentId,
  paymentMethod,
  transactionDate,
  items = [],
}) {
  if (!internalOrderId || !razorpayPaymentId) {
    throw new Error('Missing verified payment details.');
  }

  const path = `${ORDERS_COLLECTION}/${internalOrderId}`;
  const qtyByProductId = new Map();
  items.forEach((item) => {
    const key = String(Math.round(Number(item.id)));
    const qty = Math.max(1, Math.min(99, Math.round(Number(item.quantity) || 1)));
    qtyByProductId.set(key, (qtyByProductId.get(key) || 0) + qty);
  });

  try {
    const committedDeltas = {};
    let alreadyConfirmed = false;

    await runTransaction(db, async (tx) => {
      const orderRef = doc(db, ORDERS_COLLECTION, internalOrderId);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('Pending order record not found in Firestore.');
      }
      const existingData = orderSnap.data();
      if (existingData.paymentStatus === 'SUCCESS') {
        alreadyConfirmed = true;
        return;
      }

      const stockEntries = Array.from(qtyByProductId.entries());
      const stockSnapshots = await Promise.all(
        stockEntries.map(async ([productId, orderedQty]) => {
          const stockRef = doc(db, STOCK_COLLECTION, productId);
          const snap = await tx.get(stockRef);
          const existingSold = snap.exists()
            ? Math.max(0, Math.round(Number(snap.data()?.soldCount) || 0))
            : 0;
          return { productId, stockRef, orderedQty, existingSold };
        })
      );

      tx.update(orderRef, {
        status: 'Confirmed',
        paymentStatus: 'SUCCESS',
        razorpayPaymentId: clampString(razorpayPaymentId, 64),
        paymentMethod: clampString(paymentMethod, 60) || existingData.paymentMethod,
        transactionDate: clampString(transactionDate || new Date().toISOString(), 64),
        paymentFailureReason: '',
        updatedAt: serverTimestamp(),
      });

      stockSnapshots.forEach(({ productId, stockRef, orderedQty, existingSold }) => {
        tx.set(stockRef, {
          productId,
          soldCount: existingSold + orderedQty,
          lastOrderId: internalOrderId,
          updatedAt: serverTimestamp(),
        });
        committedDeltas[productId] = orderedQty;
      });
    });

    if (!alreadyConfirmed) {
      applyOrderDeltasToStockCache(committedDeltas);
    }
    return { updated: !alreadyConfirmed };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Record a failed/cancelled Razorpay attempt in Firestore without marking paid or deducting stock.
 */
export async function markOrderPaymentFailed({
  internalOrderId,
  reason = 'Payment was cancelled or declined.',
  razorpayPaymentId = '',
}) {
  if (!internalOrderId) return;
  try {
    const orderRef = doc(db, ORDERS_COLLECTION, internalOrderId);
    const snap = await getDoc(orderRef);
    if (!snap.exists()) return;
    const data = snap.data();
    if (data.paymentStatus === 'SUCCESS' || data.paymentStatus === 'REFUNDED') return;

    const updateData = {
      status: 'Pending',
      paymentStatus: 'FAILED',
      paymentFailureReason: clampString(reason, 250),
      updatedAt: serverTimestamp(),
    };
    if (razorpayPaymentId && /^pay_[a-zA-Z0-9]+$/.test(razorpayPaymentId)) {
      updateData.razorpayPaymentId = razorpayPaymentId;
    }
    await updateDoc(orderRef, updateData);
  } catch (error) {
    console.warn('Could not record failed payment state in Firestore:', error?.message || error);
  }
}

/**
 * Fetch all orders belonging to the authenticated customer.
 */
export async function getUserOrders(uid) {
  if (!uid) return [];
  const path = ORDERS_COLLECTION;
  try {
    const q = query(
      collection(db, ORDERS_COLLECTION),
      where('userId', '==', uid),
      limit(50)
    );
    const snapshot = await getDocs(q);
    const orders = snapshot.docs.map((d) => d.data());

    return orders.sort((a, b) => {
      const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
      const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
      return timeB - timeA;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Subscribe in real time to all orders belonging to the authenticated customer.
 */
export function subscribeToUserOrders(uid, onData, onError) {
  if (!uid) return () => {};
  const q = query(
    collection(db, ORDERS_COLLECTION),
    where('userId', '==', uid),
    limit(50)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const orders = snapshot.docs.map((d) => d.data());
      orders.sort((a, b) => {
        const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
        const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
        return timeB - timeA;
      });
      onData(orders);
    },
    (error) => {
      console.error('Real-time orders listener error:', error);
      if (onError) onError(error);
    }
  );
}

/**
 * Fetch a single order by ID, enforcing ownership in both Firestore rules and client check.
 */
export async function getOrderById(orderId, uid, allowAdmin = false) {
  if (!orderId || !uid) return null;
  const path = `${ORDERS_COLLECTION}/${orderId}`;
  try {
    const snap = await getDoc(doc(db, ORDERS_COLLECTION, orderId));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (!allowAdmin && data.userId !== uid) {
      return null;
    }
    return data;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

/**
 * Subscribe in real time to a single order document for live delivery status updates.
 */
export function subscribeToOrder(orderId, uid, allowAdmin, onData, onError) {
  if (!orderId || !uid) return () => {};
  const cleanId = String(orderId).trim();
  const ref = doc(db, ORDERS_COLLECTION, cleanId);

  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data();
      if (!allowAdmin && data.userId !== uid) {
        onData(null);
        return;
      }
      onData(data);
    },
    (error) => {
      console.error('Real-time order tracking error:', error);
      if (onError) onError(error);
    }
  );
}

/**
 * Format a Firestore Timestamp or Date string cleanly for display.
 */
export function formatOrderDate(createdAt) {
  if (!createdAt) return 'Just now';
  const dateObj = createdAt?.toDate ? createdAt.toDate() : new Date(createdAt);
  if (Number.isNaN(dateObj.getTime())) return 'Recent';
  return dateObj.toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Compute an estimated delivery window based on the order creation timestamp and status.
 */
export function getEstimatedDeliveryText(order) {
  if (!order) return '—';
  if (order.status === 'Delivered') {
    return order.updatedAt
      ? `Delivered on ${formatOrderDate(order.updatedAt)}`
      : 'Delivered';
  }
  if (order.status === 'Cancelled') {
    return 'Delivery cancelled';
  }

  const baseDate = order.createdAt?.toDate ? order.createdAt.toDate() : new Date(order.createdAt || Date.now());
  if (Number.isNaN(baseDate.getTime())) return '5–7 business days';

  const startOffset = order.status === 'Shipped' ? 2 : order.status === 'Confirmed' ? 4 : 5;
  const endOffset = startOffset + 2;

  const start = new Date(baseDate);
  start.setDate(start.getDate() + startOffset);
  const end = new Date(baseDate);
  end.setDate(end.getDate() + endOffset);

  const fmt = (d) => d.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
  return `${fmt(start)} – ${fmt(end)}`;
}
