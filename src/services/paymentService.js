import { auth } from '../firebase/config';

const RAZORPAY_CHECKOUT_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';
let scriptLoadPromise = null;

/**
 * Dynamically load the official Razorpay Standard Web Checkout script once.
 */
export function loadRazorpayScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Razorpay Checkout requires a browser environment.'));
  }
  if (window.Razorpay) {
    return Promise.resolve(true);
  }
  if (scriptLoadPromise) {
    return scriptLoadPromise;
  }

  scriptLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${RAZORPAY_CHECKOUT_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(true), { once: true });
      existing.addEventListener(
        'error',
        () => {
          scriptLoadPromise = null;
          reject(new Error('Failed to load Razorpay Checkout. Check your internet connection.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = RAZORPAY_CHECKOUT_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      scriptLoadPromise = null;
      reject(new Error('Failed to load Razorpay Checkout. Check your internet connection.'));
    };
    document.body.appendChild(script);
  });

  return scriptLoadPromise;
}

async function getAuthHeaders() {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in to proceed with payment.');
  }
  const idToken = await currentUser.getIdToken();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${idToken}`,
  };
}

async function parsePaymentResponse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data?.error || `Payment request failed (${response.status}).`);
    err.status = response.status;
    err.payload = data;
    throw err;
  }
  return data;
}

/**
 * Fetch non-secret Razorpay configuration availability from the backend.
 */
export async function fetchPaymentConfig() {
  const response = await fetch('/api/payment/config');
  return parsePaymentResponse(response);
}

/**
 * Request the backend to calculate authoritative cart totals and create a Razorpay Order.
 */
export async function createRazorpayOrder({
  items,
  customer,
  preferredMethod,
  retryOrderId,
}) {
  const headers = await getAuthHeaders();
  const response = await fetch('/api/payment/create-order', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...(retryOrderId ? { retryOrderId } : {}),
      preferredMethod,
      customer,
      items: items.map((item) => ({
        id: Number(item.id),
        quantity: Math.max(1, Math.min(99, Math.round(Number(item.quantity) || 1))),
        ...(item.selectedColor ? { selectedColor: String(item.selectedColor).slice(0, 40) } : {}),
      })),
    }),
  });
  return parsePaymentResponse(response);
}

/**
 * Send Razorpay Checkout payment response to the backend for HMAC SHA256
 * signature verification and live Razorpay Payments API confirmation.
 */
export async function verifyRazorpayPayment({
  internalOrderId,
  razorpay_order_id,
  razorpay_payment_id,
  razorpay_signature,
}) {
  const headers = await getAuthHeaders();
  const response = await fetch('/api/payment/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      internalOrderId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    }),
  });
  return parsePaymentResponse(response);
}

/**
 * Record a failed or cancelled Razorpay Checkout attempt safely on the server.
 */
export async function reportRazorpayFailure({
  internalOrderId,
  reason,
  razorpay_payment_id,
}) {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch('/api/payment/fail', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        internalOrderId,
        reason: String(reason || 'Payment cancelled or declined.').slice(0, 250),
        ...(razorpay_payment_id ? { razorpay_payment_id } : {}),
      }),
    });
    return await parsePaymentResponse(response);
  } catch {
    return null;
  }
}

/**
 * Retrieve verified payment and order status from the backend.
 */
export async function fetchPaymentStatus(orderId) {
  const headers = await getAuthHeaders();
  const response = await fetch(`/api/payment/status/${encodeURIComponent(orderId)}`, {
    method: 'GET',
    headers,
  });
  return parsePaymentResponse(response);
}

/**
 * Configure Razorpay Standard Checkout so the customer's chosen payment method
 * appears prominently first while keeping all supported online methods available.
 */
export function buildRazorpayDisplayConfig(preferredMethod) {
  const sequenceMap = {
    upi: ['block.upi', 'block.cards', 'block.netbanking', 'block.wallets'],
    credit_card: ['block.cards', 'block.upi', 'block.netbanking', 'block.wallets'],
    debit_card: ['block.cards', 'block.upi', 'block.netbanking', 'block.wallets'],
    netbanking: ['block.netbanking', 'block.upi', 'block.cards', 'block.wallets'],
    wallet: ['block.wallets', 'block.upi', 'block.cards', 'block.netbanking'],
  };

  return {
    display: {
      blocks: {
        upi: {
          name: 'Pay using UPI',
          instruments: [{ method: 'upi' }],
        },
        cards: {
          name: 'Credit & Debit Cards',
          instruments: [{ method: 'card' }],
        },
        netbanking: {
          name: 'Net Banking',
          instruments: [{ method: 'netbanking' }],
        },
        wallets: {
          name: 'Wallets',
          instruments: [{ method: 'wallet' }],
        },
      },
      sequence: sequenceMap[preferredMethod] || sequenceMap.upi,
      preferences: {
        show_default_blocks: false,
      },
    },
  };
}

/**
 * Open the official Razorpay Standard Web Checkout modal and resolve on payment
 * success, failure, or customer dismissal.
 */
export async function openRazorpayCheckout({
  keyId,
  razorpayOrderId,
  amountPaise,
  currency = 'INR',
  internalOrderId,
  preferredMethod = 'upi',
  customer = {},
}) {
  await loadRazorpayScript();

  if (!window.Razorpay) {
    throw new Error('Razorpay Checkout SDK could not be initialized.');
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const options = {
      key: keyId,
      amount: amountPaise,
      currency,
      name: 'TarzoSphere',
      description: `Order ${internalOrderId}`,
      image: `${window.location.origin}/assets/aistudio/image_90cbec90.png`,
      order_id: razorpayOrderId,
      prefill: {
        name: customer.fullName || '',
        email: customer.email || '',
        contact: customer.phone || '',
      },
      notes: {
        internalOrderId,
        preferredMethod,
      },
      theme: {
        color: '#0F172A',
      },
      config: buildRazorpayDisplayConfig(preferredMethod),
      modal: {
        confirm_close: true,
        ondismiss: () => {
          finish({
            status: 'cancelled',
            reason: 'Checkout window was closed before completing payment.',
          });
        },
      },
      handler: (response) => {
        finish({
          status: 'success',
          response,
        });
      },
    };

    const rzp = new window.Razorpay(options);
    rzp.on('payment.failed', (failure) => {
      const err = failure?.error || {};
      finish({
        status: 'failed',
        reason: err.description || err.reason || 'Payment failed. Please try again.',
        code: err.code || '',
        razorpay_payment_id: err?.metadata?.payment_id || '',
      });
    });

    rzp.open();
  });
}

export function getPaymentStatusBadgeMeta(paymentStatus) {
  switch (String(paymentStatus || '').toUpperCase()) {
    case 'SUCCESS':
      return { label: 'Paid', className: 'pay-status-success' };
    case 'FAILED':
      return { label: 'Failed', className: 'pay-status-failed' };
    case 'REFUNDED':
      return { label: 'Refunded', className: 'pay-status-refunded' };
    case 'PENDING':
      return { label: 'Payment Pending', className: 'pay-status-pending' };
    default:
      return null;
  }
}
