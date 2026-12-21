import { auth } from '../firebase/config';

const RAZORPAY_CHECKOUT_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';
function cleanPublicKey(value) {
  return String(value || '')
    .replace(/[\u200B-\u200D\uFEFF\r\n]/g, '')
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim();
}

const PUBLIC_RAZORPAY_KEY_ID = cleanPublicKey(import.meta.env?.VITE_RAZORPAY_KEY_ID);

const PAYMENT_ENDPOINTS = {
  config: {
    api: '/api/payment/config',
    netlify: '/.netlify/functions/payment-config',
  },
  createOrder: {
    api: '/api/payment/create-order',
    netlify: '/.netlify/functions/create-order',
  },
  verify: {
    api: '/api/payment/verify',
    netlify: '/.netlify/functions/verify-payment',
  },
};

let scriptLoadPromise = null;

function isLikelyNetlifyHost() {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host.endsWith('.netlify.app') || host.endsWith('.netlify.live');
}

export function getPublicRazorpayKeyId(serverKeyId) {
  // Always prefer the public key returned by the backend that created the Razorpay order
  // so an outdated VITE_RAZORPAY_KEY_ID build value can never mismatch the server's order.
  const fromServer = cleanPublicKey(serverKeyId);
  return fromServer || PUBLIC_RAZORPAY_KEY_ID;
}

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
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const isJson = contentType.includes('application/json');
  const data = isJson ? await response.json().catch(() => ({})) : null;

  if (!response.ok || !isJson) {
    const fallbackMessage = !isJson
      ? isLikelyNetlifyHost()
        ? 'Payment service endpoint did not return JSON. Verify Netlify Functions deployment.'
        : 'Payment service returned an unexpected response. Please try again or use Cash on Delivery.'
      : `Payment request failed (${response.status}).`;
    const err = new Error(data?.error || fallbackMessage);
    err.status = !isJson && response.ok ? 502 : response.status;
    err.code = data?.code || '';
    err.isNonJson = !isJson;
    err.isStockError = Boolean(data?.isStockError);
    err.payload = data || {};
    throw err;
  }
  return data;
}

async function fetchPaymentEndpoint(endpointPair, init = {}) {
  const onNetlify = isLikelyNetlifyHost();
  const order = onNetlify
    ? [endpointPair.netlify, endpointPair.api]
    : [endpointPair.api, endpointPair.netlify];

  const headers = {
    Accept: 'application/json',
    ...(init.headers || {}),
  };

  let lastError;
  for (let i = 0; i < order.length; i += 1) {
    const url = order[i];
    const hasAlternate = i < order.length - 1;
    try {
      const response = await fetch(url, {
        ...init,
        headers,
        signal:
          init.signal ||
          (typeof AbortSignal !== 'undefined' && AbortSignal.timeout
            ? AbortSignal.timeout(20000)
            : undefined),
      });
      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      const isJson = contentType.includes('application/json');
      // Only fall back to the alternate endpoint when the primary route is missing (404/405)
      // or rewritten to HTML on Netlify. Never mask a real 5xx API response on Express preview.
      if (
        hasAlternate &&
        (response.status === 404 ||
          response.status === 405 ||
          (onNetlify && !isJson))
      ) {
        continue;
      }
      return await parsePaymentResponse(response);
    } catch (err) {
      if (err?.name === 'AbortError' || err?.name === 'TimeoutError') {
        lastError = new Error('Payment service timed out. Please try again.');
        lastError.status = 504;
        throw lastError;
      }
      lastError = err;
      if (
        hasAlternate &&
        (err?.status === 404 || err?.status === 405 || (onNetlify && err?.isNonJson))
      ) {
        continue;
      }
      throw err;
    }
  }
  throw lastError || new Error('Payment service is temporarily unavailable.');
}

/**
 * Fetch non-secret Razorpay configuration availability from the backend / Netlify Function.
 */
export async function fetchPaymentConfig() {
  return fetchPaymentEndpoint(PAYMENT_ENDPOINTS.config, { method: 'GET' });
}

/**
 * Request the backend / Netlify Function to calculate authoritative cart totals and create a Razorpay Order.
 */
export async function createRazorpayOrder({
  items,
  customer,
  preferredMethod,
  retryOrderId,
  existingRazorpayOrderId,
}) {
  const headers = await getAuthHeaders();
  return fetchPaymentEndpoint(PAYMENT_ENDPOINTS.createOrder, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      ...(retryOrderId ? { retryOrderId } : {}),
      ...(existingRazorpayOrderId ? { existingRazorpayOrderId } : {}),
      preferredMethod,
      customer,
      items: items.map((item) => ({
        id: Number(item.id),
        quantity: Math.max(1, Math.min(99, Math.round(Number(item.quantity) || 1))),
        ...(item.selectedColor ? { selectedColor: String(item.selectedColor).slice(0, 40) } : {}),
        ...(item.selectedSize ? { selectedSize: String(item.selectedSize).slice(0, 24) } : {}),
      })),
    }),
  });
}

/**
 * Send Razorpay Checkout payment response to the backend / Netlify Function for HMAC SHA256
 * signature verification and live Razorpay Payments API confirmation.
 */
export async function verifyRazorpayPayment({
  internalOrderId,
  razorpay_order_id,
  razorpay_payment_id,
  razorpay_signature,
  preferredMethod,
}) {
  const headers = await getAuthHeaders();
  return fetchPaymentEndpoint(PAYMENT_ENDPOINTS.verify, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      internalOrderId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      ...(preferredMethod ? { preferredMethod } : {}),
    }),
  });
}

/**
 * Record a failed or cancelled Razorpay Checkout attempt safely on the server.
 */
export async function reportRazorpayFailure({
  internalOrderId,
  reason,
  razorpay_payment_id,
}) {
  // On static Netlify deployments, order failures are persisted directly to Firestore.
  if (isLikelyNetlifyHost()) {
    return null;
  }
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

  const resolvedKeyId = getPublicRazorpayKeyId(keyId);
  if (!resolvedKeyId) {
    throw new Error(
      'Public Razorpay Key ID is missing. Set VITE_RAZORPAY_KEY_ID in your deployment environment variables.'
    );
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const options = {
      key: resolvedKeyId,
      amount: amountPaise,
      currency,
      name: 'TARZOSPHERE AI STORE',
      description: `Order ${internalOrderId}`,
      image: `${window.location.origin}/assets/brand/tarzo-favicon.svg`,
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
        color: '#2874F0',
      },
      config: buildRazorpayDisplayConfig(preferredMethod),
      retry: {
        enabled: true,
      },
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
