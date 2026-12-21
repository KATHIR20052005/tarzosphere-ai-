import crypto from 'node:crypto';

export const USD_TO_INR_RATE = 84;
export const FREE_SHIPPING_THRESHOLD_INR = 2000;
export const STANDARD_SHIPPING_FEE_INR = 30;

const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const FIREBASE_PROJECT_ID = (
  process.env.FIREBASE_PROJECT_ID ||
  process.env.VITE_FIREBASE_PROJECT_ID ||
  'useful-fastness-spnh2'
).trim();

const FIREBASE_DATABASE_ID = (
  process.env.FIREBASE_DATABASE_ID ||
  process.env.VITE_FIREBASE_DATABASE_ID ||
  'ai-studio-shopease-19abd141-765a-4c57-893d-d3b83f465ee1'
).trim();

export type PreferredPaymentMethod =
  | 'upi'
  | 'credit_card'
  | 'debit_card'
  | 'netbanking'
  | 'wallet';

const VALID_METHODS = new Set<PreferredPaymentMethod>([
  'upi',
  'credit_card',
  'debit_card',
  'netbanking',
  'wallet',
]);

export interface NetlifyEvent {
  httpMethod?: string;
  headers?: Record<string, string | undefined>;
  queryStringParameters?: Record<string, string | undefined>;
  body?: string | null;
  isBase64Encoded?: boolean;
  path?: string;
}

export interface NetlifyResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export interface HttpError extends Error {
  status?: number;
  code?: string;
  isStockError?: boolean;
}

export interface VerifiedCustomer {
  fullName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
}

export interface VerifiedLineItem {
  id: number;
  title: string;
  priceUsd: number;
  unitPriceInr: number;
  quantity: number;
  lineTotalInr: number;
  image: string;
  category: string;
  selectedColor?: string;
  selectedSize?: string;
}

export interface TrustedOrderTotals {
  items: VerifiedLineItem[];
  totalItems: number;
  subtotalInr: number;
  deliveryChargeInr: number;
  discountInr: number;
  finalTotalInr: number;
  amountPaise: number;
}

export interface RazorpayCredentials {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  configured: boolean;
  invalidKeyFormat: boolean;
  webhookConfigured: boolean;
  mode: 'unconfigured' | 'test' | 'live';
}

export interface RazorpayOrderEntity {
  id: string;
  amount: number;
  currency: string;
  status: string;
  receipt?: string;
  notes?: Record<string, string>;
}

export interface RazorpayPaymentEntity {
  id: string;
  order_id?: string;
  amount: number;
  currency: string;
  status: string;
  method?: string;
  vpa?: string;
  bank?: string;
  wallet?: string;
  card?: { last4?: string };
  created_at?: number;
  error_description?: string;
}

let cachedCerts: Record<string, string> | null = null;
let cachedCertsExpiresAt = 0;

interface BaseCatalogProduct {
  id: string;
  title: string;
  priceUsd: number;
  stockCount: number;
  category: string;
  image: string;
}

let cachedCatalog: BaseCatalogProduct[] | null = null;
let cachedCatalogExpiresAt = 0;

function makeHttpError(
  message: string,
  status: number,
  isStockError = false,
  code?: string
): HttpError {
  const err = new Error(message) as HttpError;
  err.status = status;
  if (isStockError) err.isStockError = true;
  if (code) err.code = code;
  return err;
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

function collectAllowedOrigins(): Set<string> {
  const origins = new Set<string>();
  const envUrls = [
    process.env.URL,
    process.env.DEPLOY_PRIME_URL,
    process.env.DEPLOY_URL,
    process.env.APP_URL,
    ...(process.env.ALLOWED_ORIGINS || '').split(','),
  ];

  for (const candidate of envUrls) {
    const trimmed = String(candidate || '').trim();
    if (!trimmed) continue;
    try {
      origins.add(new URL(trimmed).origin);
    } catch {
      // Ignore malformed origin entries
    }
  }
  return origins;
}

export function getCorsHeaders(event: NetlifyEvent): Record<string, string> {
  const origin = getHeader(event, 'origin').trim();
  const host = (getHeader(event, 'x-forwarded-host') || getHeader(event, 'host')).trim();
  const proto = (getHeader(event, 'x-forwarded-proto') || 'https').split(',')[0].trim();
  const sameOrigin = host ? `${proto}://${host}` : '';
  const envOrigins = collectAllowedOrigins();

  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  };

  let allowOrigin = '';
  if (origin) {
    try {
      const originUrl = new URL(origin);
      const isLocal = originUrl.hostname === 'localhost' || originUrl.hostname === '127.0.0.1';
      const isSameHost = Boolean(sameOrigin && originUrl.origin === sameOrigin);
      const isConfigured = envOrigins.has(originUrl.origin);
      const isNetlify = originUrl.hostname.endsWith('.netlify.app');
      if (isSameHost || isConfigured || isLocal || isNetlify) {
        allowOrigin = originUrl.origin;
      }
    } catch {
      allowOrigin = '';
    }
  }

  if (allowOrigin) {
    headers['Access-Control-Allow-Origin'] = allowOrigin;
    headers['Vary'] = 'Origin';
    headers['Access-Control-Allow-Methods'] = 'GET,POST,OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type,Authorization';
    headers['Access-Control-Max-Age'] = '86400';
  }

  return headers;
}

export function jsonResponse(
  statusCode: number,
  payload: Record<string, unknown>,
  event: NetlifyEvent
): NetlifyResponse {
  return {
    statusCode,
    headers: getCorsHeaders(event),
    body: JSON.stringify(payload),
  };
}

export function handleOptions(event: NetlifyEvent): NetlifyResponse {
  return {
    statusCode: 204,
    headers: getCorsHeaders(event),
    body: '',
  };
}

export function parseJsonBody(event: NetlifyEvent): Record<string, unknown> {
  if (!event?.body) return {};
  const raw = event.isBase64Encoded
    ? Buffer.from(event.body, 'base64').toString('utf8')
    : event.body;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    throw makeHttpError('Invalid JSON request body.', 400);
  }
}

function cleanEnvSecret(raw: string | undefined): string {
  return String(raw || '')
    .replace(/[\u200B-\u200D\uFEFF\r\n]/g, '')
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim();
}

export function getRazorpayCredentials(): RazorpayCredentials {
  const keyId = cleanEnvSecret(process.env.RAZORPAY_KEY_ID);
  const keySecret = cleanEnvSecret(process.env.RAZORPAY_KEY_SECRET);
  const webhookSecret = cleanEnvSecret(process.env.RAZORPAY_WEBHOOK_SECRET);

  const isPlaceholder = (val: string) => {
    if (!val) return true;
    const low = val.toLowerCase();
    return (
      low.includes('your_test_key') ||
      low.includes('your_key_id') ||
      low.includes('your_secret') ||
      low.includes('your_webhook_secret') ||
      val.startsWith('YOUR_') ||
      val.startsWith('MY_')
    );
  };

  const rawValidKeyId = isPlaceholder(keyId) ? '' : keyId;
  const hasValidKeyPrefix =
    !rawValidKeyId ||
    rawValidKeyId.startsWith('rzp_test_') ||
    rawValidKeyId.startsWith('rzp_live_');
  const validKeyId = hasValidKeyPrefix ? rawValidKeyId : '';
  const validKeySecret = isPlaceholder(keySecret) ? '' : keySecret;
  const validWebhookSecret = isPlaceholder(webhookSecret) ? '' : webhookSecret;

  const configured = Boolean(validKeyId && validKeySecret);
  const mode: RazorpayCredentials['mode'] = !configured
    ? 'unconfigured'
    : validKeyId.startsWith('rzp_live_')
      ? 'live'
      : 'test';

  return {
    keyId: validKeyId,
    keySecret: validKeySecret,
    webhookSecret: validWebhookSecret,
    configured,
    invalidKeyFormat: Boolean(rawValidKeyId && !hasValidKeyPrefix),
    webhookConfigured: Boolean(validWebhookSecret),
    mode,
  };
}

export function getPublicPaymentConfig(): Record<string, unknown> {
  const creds = getRazorpayCredentials();
  return {
    configured: creds.configured,
    invalidKeyFormat: creds.invalidKeyFormat,
    webhookConfigured: creds.webhookConfigured,
    mode: creds.mode,
    currency: 'INR',
    codEnabled: true,
    freeShippingThresholdInr: FREE_SHIPPING_THRESHOLD_INR,
    standardShippingFeeInr: STANDARD_SHIPPING_FEE_INR,
    provider: 'netlify-functions',
  };
}

export function getAuthHeader(keyId: string, keySecret: string): string {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`, 'utf8').toString('base64')}`;
}

export function generateInternalOrderId(): string {
  const year = new Date().getUTCFullYear();
  const rand = crypto.randomInt(100000, 999999);
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `TS-${year}-${rand}-${suffix}`;
}

export function normalizePreferredMethod(value: unknown): PreferredPaymentMethod {
  const low = String(value || 'upi').trim().toLowerCase() as PreferredPaymentMethod;
  return VALID_METHODS.has(low) ? low : 'upi';
}

export function getMethodLabel(
  preferredMethod: PreferredPaymentMethod,
  actualMethod?: string,
  detail?: string
): string {
  const baseLabels: Record<PreferredPaymentMethod, string> = {
    upi: 'UPI (Razorpay)',
    credit_card: 'Credit Card (Razorpay)',
    debit_card: 'Debit Card (Razorpay)',
    netbanking: 'Net Banking (Razorpay)',
    wallet: 'Wallet (Razorpay)',
  };

  if (actualMethod) {
    const normalized = String(actualMethod).toLowerCase();
    const cleanDetail = detail ? ` · ${detail}` : '';
    if (normalized === 'upi') return `UPI${cleanDetail} (Razorpay)`.slice(0, 60);
    if (normalized === 'card') {
      const cardType =
        preferredMethod === 'debit_card'
          ? 'Debit Card'
          : preferredMethod === 'credit_card'
            ? 'Credit Card'
            : 'Card';
      return `${cardType}${cleanDetail} (Razorpay)`.slice(0, 60);
    }
    if (normalized === 'netbanking') {
      return `Net Banking${cleanDetail} (Razorpay)`.slice(0, 60);
    }
    if (normalized === 'wallet') {
      return `Wallet${cleanDetail} (Razorpay)`.slice(0, 60);
    }
  }
  return baseLabels[preferredMethod] || 'Online Payment (Razorpay)';
}

export function extractPaymentDetail(payment: RazorpayPaymentEntity | null | undefined): string {
  if (payment?.vpa) return String(payment.vpa);
  if (payment?.card?.last4) return `•••• ${payment.card.last4}`;
  if (payment?.bank) return String(payment.bank);
  if (payment?.wallet) return String(payment.wallet);
  return '';
}

/**
 * Constant-time HMAC SHA256 signature verification.
 */
export function safeVerifyHmacSha256(
  payload: string,
  secret: string,
  providedHex: unknown
): boolean {
  if (!secret || !providedHex || typeof providedHex !== 'string') return false;
  const cleanProvided = providedHex.trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(cleanProvided)) return false;

  const expectedHex = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(cleanProvided, 'hex');
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function verifyRazorpayPaymentSignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  signature: string;
  keySecret: string;
}): boolean {
  return safeVerifyHmacSha256(
    `${params.razorpayOrderId}|${params.razorpayPaymentId}`,
    params.keySecret,
    params.signature
  );
}

function base64UrlToBuffer(str: string): Buffer {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && now < cachedCertsExpiresAt) {
    return cachedCerts;
  }
  const res = await fetch(FIREBASE_CERTS_URL, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) {
    throw makeHttpError('Unable to fetch authentication signing keys.', 502);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600 * 1000;
  cachedCerts = certs;
  cachedCertsExpiresAt = now + ttlMs;
  return certs;
}

/**
 * Cryptographically verify a Firebase Auth ID token using Google's public x509 certs.
 */
export async function verifyFirebaseBearerToken(
  event: NetlifyEvent
): Promise<{ uid: string; email: string; emailVerified: boolean }> {
  const authHeader = getHeader(event, 'authorization');
  const match = String(authHeader).match(/^Bearer\s+(.+)$/i);
  if (!match) {
    throw makeHttpError('Please sign in to proceed with payment.', 401);
  }

  const token = match[1].trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw makeHttpError('Invalid authentication token.', 401);
  }

  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf8'));
    payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8'));
  } catch {
    throw makeHttpError('Malformed authentication token.', 401);
  }

  if (header?.alg !== 'RS256' || !header?.kid) {
    throw makeHttpError('Unsupported authentication token algorithm.', 401);
  }

  const certs = await fetchGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw makeHttpError('Authentication session key expired. Please sign in again.', 401);
  }

  const isSignatureValid = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${headerB64}.${payloadB64}`),
    certPem,
    base64UrlToBuffer(sigB64)
  );
  if (!isSignatureValid) {
    throw makeHttpError('Authentication token verification failed.', 401);
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (
    payload.iss !== expectedIssuer ||
    payload.aud !== FIREBASE_PROJECT_ID ||
    !payload.sub ||
    typeof payload.sub !== 'string' ||
    Number(payload.exp) <= nowSec ||
    Number(payload.iat) > nowSec + 300
  ) {
    throw makeHttpError('Authentication session expired. Please sign in again.', 401);
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    emailVerified: Boolean(payload.email_verified),
  };
}

function decodeFirestoreValue(val: Record<string, unknown> | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return String(val.stringValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  return undefined;
}

async function fetchPublicFirestoreDoc(
  collection: string,
  docId: string
): Promise<Record<string, unknown> | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_PROJECT_ID
  )}/databases/${encodeURIComponent(
    FIREBASE_DATABASE_ID
  )}/documents/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const json = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
    if (!json?.fields) return null;
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(json.fields)) {
      out[key] = decodeFirestoreValue(value);
    }
    return out;
  } catch {
    return null;
  }
}

async function getBaseCatalogProducts(): Promise<BaseCatalogProduct[]> {
  const now = Date.now();
  if (cachedCatalog && now < cachedCatalogExpiresAt) {
    return cachedCatalog;
  }

  const res = await fetch('https://dummyjson.com/products?limit=0', {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    if (cachedCatalog) return cachedCatalog;
    throw makeHttpError('Unable to verify product prices right now. Please retry.', 502);
  }
  const data = (await res.json()) as { products?: Array<Record<string, unknown>> };
  const list = Array.isArray(data?.products) ? data.products : [];
  const normalized: BaseCatalogProduct[] = list.map((item) => ({
    id: String(item.id),
    title: String(item.title || 'Product'),
    priceUsd: Number(item.price) || 0,
    stockCount: Math.max(0, Math.round(Number(item.stock ?? 0))),
    category: String(item.category || 'general'),
    image: String(
      item.thumbnail || (Array.isArray(item.images) ? item.images[0] : '') || ''
    ),
  }));

  cachedCatalog = normalized;
  cachedCatalogExpiresAt = now + 5 * 60 * 1000;
  return normalized;
}

export async function calculateTrustedOrderTotals(
  requestedItems: unknown
): Promise<TrustedOrderTotals> {
  if (!Array.isArray(requestedItems) || requestedItems.length === 0) {
    throw makeHttpError('Your cart is empty.', 400);
  }

  const baseCatalog = await getBaseCatalogProducts();
  const baseById = new Map(baseCatalog.map((p) => [p.id, p]));

  const lines = requestedItems.slice(0, 50) as Array<Record<string, unknown>>;
  const totalQtyByProduct = new Map<string, number>();

  for (const line of lines) {
    const idNum = Math.round(Number(line?.id));
    if (!Number.isInteger(idNum) || idNum <= 0) {
      throw makeHttpError('Cart contains an invalid product identifier.', 400);
    }
    const idStr = String(idNum);
    const qty = Math.max(1, Math.min(99, Math.round(Number(line?.quantity) || 0)));
    totalQtyByProduct.set(idStr, (totalQtyByProduct.get(idStr) || 0) + qty);
  }

  const uniqueIds = Array.from(totalQtyByProduct.keys());
  const customProductMap = new Map<string, Record<string, unknown>>();
  const soldCountMap = new Map<string, number>();

  await Promise.all(
    uniqueIds.map(async (idStr) => {
      const [stockDoc, customDoc] = await Promise.all([
        fetchPublicFirestoreDoc('stockAdjustments', idStr),
        baseById.has(idStr) ? Promise.resolve(null) : fetchPublicFirestoreDoc('products', idStr),
      ]);
      if (stockDoc && Number.isFinite(Number(stockDoc.soldCount))) {
        soldCountMap.set(idStr, Math.max(0, Math.round(Number(stockDoc.soldCount))));
      }
      if (customDoc) {
        customProductMap.set(idStr, customDoc);
      }
    })
  );

  const verifiedItems: VerifiedLineItem[] = [];
  let subtotalInr = 0;
  let totalItems = 0;

  for (const line of lines) {
    const numericId = Math.round(Number(line?.id));
    const idStr = String(numericId);
    const qty = Math.max(1, Math.min(99, Math.round(Number(line?.quantity) || 0)));

    const baseProd = baseById.get(idStr);
    const customProd = customProductMap.get(idStr);

    if (!baseProd && !customProd) {
      throw makeHttpError(
        `Product #${idStr} could not be verified in the live catalog.`,
        400
      );
    }

    const title = String(baseProd?.title || customProd?.title || 'Product').slice(0, 250);
    const priceUsd = Number(baseProd?.priceUsd ?? customProd?.price ?? 0);
    if (!Number.isFinite(priceUsd) || priceUsd <= 0) {
      throw makeHttpError(`Invalid server price for "${title}".`, 400);
    }

    const baseStock = Math.max(
      0,
      Math.round(Number(baseProd?.stockCount ?? customProd?.stockCount ?? 0))
    );
    const soldCount = soldCountMap.get(idStr) || 0;
    const availableStock = Math.max(0, baseStock - soldCount);
    const totalRequested = totalQtyByProduct.get(idStr) || qty;

    if (totalRequested > availableStock) {
      throw makeHttpError(
        availableStock <= 0
          ? `"${title}" is currently out of stock.`
          : `Only ${availableStock} unit${availableStock === 1 ? '' : 's'} left in stock for "${title}".`,
        409,
        true
      );
    }

    const unitPriceInr = Math.round(priceUsd * USD_TO_INR_RATE);
    const lineTotalInr = unitPriceInr * qty;
    const cleanColor =
      typeof line?.selectedColor === 'string' ? line.selectedColor.trim().slice(0, 40) : '';
    const cleanSize =
      typeof line?.selectedSize === 'string' ? line.selectedSize.trim().slice(0, 20) : '';

    verifiedItems.push({
      id: numericId,
      title,
      priceUsd,
      unitPriceInr,
      quantity: qty,
      lineTotalInr,
      image: String(baseProd?.image || customProd?.image || '').slice(0, 500),
      category: String(baseProd?.category || customProd?.category || 'general').slice(0, 80),
      ...(cleanColor ? { selectedColor: cleanColor } : {}),
      ...(cleanSize ? { selectedSize: cleanSize } : {}),
    });

    subtotalInr += lineTotalInr;
    totalItems += qty;
  }

  const deliveryChargeInr =
    subtotalInr === 0 || subtotalInr >= FREE_SHIPPING_THRESHOLD_INR
      ? 0
      : STANDARD_SHIPPING_FEE_INR;
  const discountInr = 0;
  const finalTotalInr = Math.max(0, subtotalInr + deliveryChargeInr - discountInr);

  if (finalTotalInr < 1) {
    throw makeHttpError('Order total must be at least ₹1 for online payment.', 400);
  }

  return {
    items: verifiedItems,
    totalItems,
    subtotalInr,
    deliveryChargeInr,
    discountInr,
    finalTotalInr,
    amountPaise: finalTotalInr * 100,
  };
}

export async function createRazorpayOrderApi(params: {
  amountPaise: number;
  currency?: string;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<RazorpayOrderEntity> {
  const { keyId, keySecret, configured } = getRazorpayCredentials();
  if (!configured) {
    throw makeHttpError(
      'Razorpay environment variables are not configured on the server. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Netlify Environment Variables.',
      503
    );
  }

  const res = await fetch(`${RAZORPAY_API_BASE}/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: getAuthHeader(keyId, keySecret),
    },
    body: JSON.stringify({
      amount: params.amountPaise,
      currency: params.currency || 'INR',
      receipt: String(params.receipt || '').slice(0, 40),
      notes: params.notes || {},
    }),
    signal: AbortSignal.timeout(12000),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    id?: string;
    amount?: number;
    currency?: string;
    status?: string;
    receipt?: string;
    notes?: Record<string, string>;
    error?: { description?: string };
  };

  if (!res.ok || !payload?.id) {
    const rawDesc =
      payload?.error?.description || `Razorpay Orders API returned status ${res.status}.`;
    const isAuthError =
      res.status === 401 || rawDesc.toLowerCase().includes('authentication failed');
    const mode = keyId.startsWith('rzp_live_') ? 'live' : 'test';
    console.error(
      `[Netlify Razorpay] POST /orders failed status=${res.status} mode=${mode} reason="${rawDesc}"`
    );
    throw makeHttpError(
      isAuthError
        ? 'Razorpay authentication failed. Verify that RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Netlify Environment Variables belong to the same Razorpay account and mode (Test/Live), with no extra quotes or spaces. You can also place this order using Cash on Delivery.'
        : rawDesc,
      502,
      false,
      isAuthError ? 'RAZORPAY_AUTH_FAILED' : 'RAZORPAY_ORDER_FAILED'
    );
  }

  return {
    id: String(payload.id),
    amount: Number(payload.amount),
    currency: String(payload.currency || 'INR'),
    status: String(payload.status || 'created'),
    receipt: String(payload.receipt || ''),
    notes: payload.notes || {},
  };
}

export async function fetchRazorpayOrderApi(
  razorpayOrderId: string
): Promise<RazorpayOrderEntity> {
  const { keyId, keySecret, configured } = getRazorpayCredentials();
  if (!configured) {
    throw makeHttpError('Razorpay credentials are not configured on the server.', 503);
  }

  const res = await fetch(
    `${RAZORPAY_API_BASE}/orders/${encodeURIComponent(razorpayOrderId)}`,
    {
      method: 'GET',
      headers: { Authorization: getAuthHeader(keyId, keySecret) },
      signal: AbortSignal.timeout(12000),
    }
  );
  const payload = (await res.json().catch(() => ({}))) as RazorpayOrderEntity & {
    error?: { description?: string };
  };
  if (!res.ok || !payload?.id) {
    const isAuthError = res.status === 401;
    throw makeHttpError(
      isAuthError
        ? 'Razorpay authentication failed while verifying order. Check RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Netlify Environment Variables.'
        : payload?.error?.description || 'Unable to verify order with Razorpay.',
      502,
      false,
      isAuthError ? 'RAZORPAY_AUTH_FAILED' : 'RAZORPAY_ORDER_FETCH_FAILED'
    );
  }
  return payload;
}

export async function fetchRazorpayPaymentApi(
  paymentId: string
): Promise<RazorpayPaymentEntity> {
  const { keyId, keySecret, configured } = getRazorpayCredentials();
  if (!configured) {
    throw makeHttpError('Razorpay credentials are not configured on the server.', 503);
  }

  const res = await fetch(
    `${RAZORPAY_API_BASE}/payments/${encodeURIComponent(paymentId)}`,
    {
      method: 'GET',
      headers: { Authorization: getAuthHeader(keyId, keySecret) },
      signal: AbortSignal.timeout(12000),
    }
  );
  const payload = (await res.json().catch(() => ({}))) as RazorpayPaymentEntity & {
    error?: { description?: string };
  };
  if (!res.ok || !payload?.id) {
    const isAuthError = res.status === 401;
    throw makeHttpError(
      isAuthError
        ? 'Razorpay authentication failed while verifying payment. Check RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Netlify Environment Variables.'
        : payload?.error?.description || 'Unable to verify payment status with Razorpay.',
      502,
      false,
      isAuthError ? 'RAZORPAY_AUTH_FAILED' : 'RAZORPAY_VERIFY_FAILED'
    );
  }
  return payload;
}

export async function captureRazorpayPaymentApi(
  paymentId: string,
  amountPaise: number,
  currency = 'INR'
): Promise<RazorpayPaymentEntity> {
  const { keyId, keySecret, configured } = getRazorpayCredentials();
  if (!configured) {
    throw makeHttpError('Razorpay credentials are not configured on the server.', 503);
  }

  const res = await fetch(
    `${RAZORPAY_API_BASE}/payments/${encodeURIComponent(paymentId)}/capture`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: getAuthHeader(keyId, keySecret),
      },
      body: JSON.stringify({ amount: amountPaise, currency }),
      signal: AbortSignal.timeout(12000),
    }
  );
  const payload = (await res.json().catch(() => ({}))) as RazorpayPaymentEntity & {
    error?: { description?: string };
  };
  if (!res.ok || !payload?.id) {
    const isAuthError = res.status === 401;
    throw makeHttpError(
      isAuthError
        ? 'Razorpay authentication failed while capturing payment. Check RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Netlify Environment Variables.'
        : payload?.error?.description || 'Unable to capture authorized payment.',
      502,
      false,
      isAuthError ? 'RAZORPAY_AUTH_FAILED' : 'RAZORPAY_CAPTURE_FAILED'
    );
  }
  return payload;
}

export async function fetchPaymentsForRazorpayOrderApi(
  razorpayOrderId: string
): Promise<RazorpayPaymentEntity[]> {
  const { keyId, keySecret, configured } = getRazorpayCredentials();
  if (!configured) return [];
  try {
    const res = await fetch(
      `${RAZORPAY_API_BASE}/orders/${encodeURIComponent(razorpayOrderId)}/payments`,
      {
        headers: { Authorization: getAuthHeader(keyId, keySecret) },
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!res.ok) return [];
    const payload = (await res.json()) as { items?: RazorpayPaymentEntity[] };
    return Array.isArray(payload?.items) ? payload.items : [];
  } catch {
    return [];
  }
}

export function validateCustomer(customer: unknown): VerifiedCustomer {
  if (!customer || typeof customer !== 'object') {
    throw makeHttpError('Customer delivery details are required.', 400);
  }
  const raw = customer as Record<string, unknown>;
  const clean: VerifiedCustomer = {
    fullName: String(raw.fullName || '').trim().slice(0, 100),
    email: String(raw.email || '').trim().slice(0, 150),
    phone: String(raw.phone || '').trim().slice(0, 20),
    address: String(raw.address || '').trim().slice(0, 250),
    city: String(raw.city || '').trim().slice(0, 80),
    state: String(raw.state || '').trim().slice(0, 80),
    pincode: String(raw.pincode || '').trim().slice(0, 15),
  };

  if (clean.fullName.length < 2) {
    throw makeHttpError('Please enter your full name.', 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email)) {
    throw makeHttpError('Please enter a valid email address.', 400);
  }
  const digits = clean.phone.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    throw makeHttpError('Please enter a valid phone number.', 400);
  }
  if (clean.address.length < 5) {
    throw makeHttpError('Please enter your complete street address.', 400);
  }
  if (!clean.city) {
    throw makeHttpError('City is required.', 400);
  }
  if (!clean.state) {
    throw makeHttpError('State is required.', 400);
  }
  if (clean.pincode.length < 4) {
    throw makeHttpError('Valid pincode is required.', 400);
  }
  return clean;
}
