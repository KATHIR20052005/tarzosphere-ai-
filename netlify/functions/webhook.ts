import crypto from 'node:crypto';
import {
  getRazorpayCredentials,
  handleOptions,
  jsonResponse,
  safeVerifyHmacSha256,
  type NetlifyEvent,
  type NetlifyResponse,
} from './_shared/razorpay';

const processedEventIds = new Map<string, number>();
const EVENT_TTL_MS = 24 * 60 * 60 * 1000;

function pruneProcessedEvents() {
  const now = Date.now();
  for (const [id, ts] of processedEventIds.entries()) {
    if (now - ts > EVENT_TTL_MS) {
      processedEventIds.delete(id);
    }
  }
}

function getHeader(event: NetlifyEvent, name: string): string {
  const headers = event?.headers || {};
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target && typeof value === 'string') {
      return value;
    }
  }
  return '';
}

/**
 * Netlify Function: POST /api/payment/webhook (or /.netlify/functions/webhook)
 * Verifies Razorpay webhook signatures using RAZORPAY_WEBHOOK_SECRET and HMAC SHA256
 * with constant-time comparison and basic in-memory idempotency protection.
 */
export async function handler(event: NetlifyEvent): Promise<NetlifyResponse> {
  if (event.httpMethod === 'OPTIONS') {
    return handleOptions(event);
  }

  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed. Use POST.' }, event);
  }

  const { webhookSecret, webhookConfigured } = getRazorpayCredentials();
  if (!webhookConfigured) {
    return jsonResponse(
      503,
      { error: 'Razorpay webhook secret is not configured on the server.' },
      event
    );
  }

  const rawBody = event.body
    ? event.isBase64Encoded
      ? Buffer.from(event.body, 'base64').toString('utf8')
      : event.body
    : '';

  if (!rawBody) {
    return jsonResponse(400, { error: 'Empty webhook payload.' }, event);
  }

  const signature = getHeader(event, 'x-razorpay-signature');
  if (!signature || !safeVerifyHmacSha256(rawBody, webhookSecret, signature)) {
    return jsonResponse(400, { error: 'Invalid webhook signature.' }, event);
  }

  pruneProcessedEvents();
  const eventId =
    getHeader(event, 'x-razorpay-event-id').trim() ||
    crypto.createHash('sha256').update(rawBody).digest('hex');

  if (processedEventIds.has(eventId)) {
    return jsonResponse(200, { ok: true, duplicate: true }, event);
  }

  let payload: {
    event?: string;
    payload?: {
      payment?: { entity?: { id?: string; order_id?: string; status?: string; amount?: number } };
      order?: { entity?: { id?: string; status?: string } };
    };
  } = {};

  try {
    payload = JSON.parse(rawBody);
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON webhook payload.' }, event);
  }

  processedEventIds.set(eventId, Date.now());

  const eventName = String(payload.event || 'unknown');
  const paymentStatus = String(payload.payload?.payment?.entity?.status || '');
  console.info(
    `[Netlify Webhook] Verified event=${eventName} paymentStatus=${paymentStatus || 'n/a'}`
  );

  // Note: To persist authoritative webhook-driven order status transitions directly
  // into Cloud Firestore on Netlify, configure Firebase Admin credentials on Netlify
  // and update orders/{orderId} here. Current frontend flow verifies payments via
  // /api/payment/verify (HMAC + Razorpay Orders/Payments API).
  return jsonResponse(200, { ok: true, received: true, event: eventName }, event);
}
