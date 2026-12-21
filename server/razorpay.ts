import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getBaseCatalogProducts } from './catalog.ts';
import { adminDb } from './auth.ts';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

export type PaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'REFUNDED';
export type PreferredPaymentMethod =
  | 'upi'
  | 'credit_card'
  | 'debit_card'
  | 'netbanking'
  | 'wallet';

export const USD_TO_INR_RATE = 84;
export const FREE_SHIPPING_THRESHOLD_INR = 2000;
export const STANDARD_SHIPPING_FEE_INR = 30;

const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';
const LEDGER_FILE_PATH = path.resolve(process.cwd(), '.razorpay-ledger.json');
const MAX_LEDGER_ENTRIES = 1000;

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

export interface PaymentOrderRecord {
  internalOrderId: string;
  userId: string;
  razorpayOrderId: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  preferredMethod: PreferredPaymentMethod;
  paymentMethodLabel: string;
  actualMethod?: string;
  items: VerifiedLineItem[];
  totalItems: number;
  subtotalInr: number;
  deliveryChargeInr: number;
  discountInr: number;
  finalTotalInr: number;
  amountPaise: number;
  currency: 'INR';
  paymentStatus: PaymentStatus;
  orderStatus: 'Pending' | 'Confirmed' | 'Cancelled';
  failureReason?: string;
  customer: {
    fullName: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    state: string;
    pincode: string;
  };
  transactionDate?: string;
  createdAt: string;
  updatedAt: string;
  verifiedAt?: string;
  processedEventIds: string[];
}

interface LedgerStore {
  byInternalId: Record<string, PaymentOrderRecord>;
  byRazorpayOrderId: Record<string, string>;
}

const memoryLedger: LedgerStore = loadLedgerFromDisk();

function loadLedgerFromDisk(): LedgerStore {
  try {
    if (fs.existsSync(LEDGER_FILE_PATH)) {
      const raw = fs.readFileSync(LEDGER_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<LedgerStore>;
      if (parsed && typeof parsed.byInternalId === 'object' && parsed.byInternalId !== null) {
        return {
          byInternalId: parsed.byInternalId,
          byRazorpayOrderId:
            parsed.byRazorpayOrderId && typeof parsed.byRazorpayOrderId === 'object'
              ? parsed.byRazorpayOrderId
              : {},
        };
      }
    }
  } catch (err) {
    console.warn('Unable to load Razorpay ledger cache:', err instanceof Error ? err.message : err);
  }
  return { byInternalId: {}, byRazorpayOrderId: {} };
}

function saveLedgerToDisk(): void {
  try {
    const keys = Object.keys(memoryLedger.byInternalId);
    if (keys.length > MAX_LEDGER_ENTRIES) {
      const sorted = keys.sort((a, b) => {
        const ta = new Date(memoryLedger.byInternalId[a]?.updatedAt || 0).getTime();
        const tb = new Date(memoryLedger.byInternalId[b]?.updatedAt || 0).getTime();
        return tb - ta;
      });
      const keep = new Set(sorted.slice(0, MAX_LEDGER_ENTRIES));
      for (const key of keys) {
        if (!keep.has(key)) {
          const rec = memoryLedger.byInternalId[key];
          if (rec?.razorpayOrderId) {
            delete memoryLedger.byRazorpayOrderId[rec.razorpayOrderId];
          }
          delete memoryLedger.byInternalId[key];
        }
      }
    }
    const tmpPath = `${LEDGER_FILE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(memoryLedger, null, 2), 'utf8');
    fs.renameSync(tmpPath, LEDGER_FILE_PATH);
  } catch (err) {
    console.warn('Unable to persist Razorpay ledger cache:', err instanceof Error ? err.message : err);
  }
}

function cleanEnvSecret(raw: string | undefined): string {
  return String(raw || '')
    .replace(/[\u200B-\u200D\uFEFF\r\n]/g, '')
    .trim()
    .replace(/^["']+|["']+$/g, '')
    .trim();
}

export function getRazorpayCredentials() {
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
  const mode: 'test' | 'live' | 'unconfigured' = !configured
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

export function getPublicPaymentConfig() {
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
  };
}

export function generateInternalOrderId(): string {
  const year = new Date().getFullYear();
  const rand = crypto.randomInt(100000, 999999);
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `TS-${year}-${rand}-${suffix}`;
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
    const normalized = actualMethod.toLowerCase();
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

function getAuthHeader(keyId: string, keySecret: string): string {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`, 'utf8').toString('base64')}`;
}

/**
 * Constant-time HMAC SHA256 hex digest comparison to prevent timing attacks.
 */
function safeVerifyHmacSha256(payload: string | Buffer, secret: string, providedHex: string): boolean {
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
  const payload = `${params.razorpayOrderId}|${params.razorpayPaymentId}`;
  return safeVerifyHmacSha256(payload, params.keySecret, params.signature);
}

export function verifyRazorpayWebhookSignature(params: {
  rawBody: Buffer;
  signature: string;
  webhookSecret: string;
}): boolean {
  return safeVerifyHmacSha256(params.rawBody, params.webhookSecret, params.signature);
}

/**
 * Decode simple Firestore REST API field values (public products & stockAdjustments).
 * Needs zero Admin SDK IAM credentials.
 */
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
  const safeCollection = encodeURIComponent(collection);
  const safeDocId = encodeURIComponent(docId);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${encodeURIComponent(
    firebaseConfig.firestoreDatabaseId
  )}/documents/${safeCollection}/${safeDocId}`;

  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const json = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
    if (!json.fields) return null;
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(json.fields)) {
      result[key] = decodeFirestoreValue(value);
    }
    return result;
  } catch {
    return null;
  }
}

export interface RequestedCartLine {
  id: number | string;
  quantity: number;
  selectedColor?: string;
  selectedSize?: string;
}

/**
 * Authoritatively computes line totals, delivery fee, discount, and live stock
 * strictly from trusted server/database product catalogs. Never trusts client prices.
 */
export async function calculateTrustedOrderTotals(requestedItems: RequestedCartLine[]): Promise<{
  items: VerifiedLineItem[];
  totalItems: number;
  subtotalInr: number;
  deliveryChargeInr: number;
  discountInr: number;
  finalTotalInr: number;
  amountPaise: number;
}> {
  if (!Array.isArray(requestedItems) || requestedItems.length === 0) {
    throw Object.assign(new Error('Your cart is empty.'), { status: 400 });
  }

  const baseCatalog = await getBaseCatalogProducts();
  const baseById = new Map(baseCatalog.map((p) => [String(p.id), p]));

  // Aggregate total requested units per product ID for stock checking
  const totalQtyByProduct = new Map<string, number>();
  for (const line of requestedItems) {
    const idStr = String(Math.round(Number(line.id)));
    const qty = Math.max(1, Math.min(99, Math.round(Number(line.quantity) || 0)));
    totalQtyByProduct.set(idStr, (totalQtyByProduct.get(idStr) || 0) + qty);
  }

  // Fetch authoritative custom Firestore product docs (when not in base catalog) and sold counts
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

  for (const line of requestedItems.slice(0, 50)) {
    const numericId = Math.round(Number(line.id));
    if (!Number.isInteger(numericId) || numericId <= 0) {
      throw Object.assign(new Error('Cart contains an invalid product identifier.'), { status: 400 });
    }
    const idStr = String(numericId);
    const qty = Math.max(1, Math.min(99, Math.round(Number(line.quantity) || 0)));

    const baseProd = baseById.get(idStr);
    const customProd = customProductMap.get(idStr);

    if (!baseProd && !customProd) {
      throw Object.assign(
        new Error(`Product #${idStr} could not be verified in the live catalog.`),
        { status: 400 }
      );
    }

    const title = String(baseProd?.title || customProd?.title || 'Product').slice(0, 250);
    const priceUsd = Number(baseProd?.priceUsd ?? customProd?.price ?? 0);
    if (!Number.isFinite(priceUsd) || priceUsd <= 0) {
      throw Object.assign(new Error(`Invalid server price for "${title}".`), { status: 400 });
    }

    const baseStock = Math.max(
      0,
      Math.round(Number(baseProd?.stockCount ?? customProd?.stockCount ?? 0))
    );
    const soldCount = soldCountMap.get(idStr) || 0;
    const availableStock = Math.max(0, baseStock - soldCount);
    const totalRequested = totalQtyByProduct.get(idStr) || qty;

    if (totalRequested > availableStock) {
      throw Object.assign(
        new Error(
          availableStock <= 0
            ? `"${title}" is currently out of stock.`
            : `Only ${availableStock} unit${availableStock === 1 ? '' : 's'} left in stock for "${title}".`
        ),
        { status: 409, isStockError: true }
      );
    }

    const unitPriceInr = Math.round(priceUsd * USD_TO_INR_RATE);
    const lineTotalInr = unitPriceInr * qty;
    const cleanColor =
      typeof line.selectedColor === 'string' ? line.selectedColor.trim().slice(0, 40) : '';
    const cleanSize =
      typeof line.selectedSize === 'string' ? line.selectedSize.trim().slice(0, 20) : '';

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
    throw Object.assign(new Error('Order total must be at least ₹1 for online payment.'), {
      status: 400,
    });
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

/**
 * Calls the official Razorpay Orders API (POST /v1/orders).
 */
export async function createRazorpayOrderApi(params: {
  amountPaise: number;
  currency: 'INR';
  receipt: string;
  notes: Record<string, string>;
}): Promise<{ id: string; amount: number; currency: string; status: string }> {
  const { keyId, keySecret, configured } = getRazorpayCredentials();
  if (!configured) {
    throw Object.assign(
      new Error(
        'Razorpay credentials are not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings > Secrets to enable online payments.'
      ),
      { status: 503 }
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
      currency: params.currency,
      receipt: params.receipt.slice(0, 40),
      notes: params.notes,
    }),
    signal: AbortSignal.timeout(12000),
  });

  const payload = (await res.json().catch(() => ({}))) as {
    id?: string;
    amount?: number;
    currency?: string;
    status?: string;
    error?: { description?: string; code?: string };
  };

  if (!res.ok || !payload?.id) {
    const rawDesc =
      payload?.error?.description ||
      `Razorpay Orders API returned status ${res.status}.`;
    const isAuthError =
      res.status === 401 || rawDesc.toLowerCase().includes('authentication failed');
    const mode = keyId.startsWith('rzp_live_') ? 'live' : 'test';
    console.error(
      `[Razorpay] POST /orders failed status=${res.status} mode=${mode} code=${payload?.error?.code || 'none'} reason="${rawDesc}"`
    );
    const message = isAuthError
      ? 'Razorpay authentication failed. Verify that RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings > Secrets belong to the same Razorpay account and mode (Test/Live), with no extra quotes or spaces. You can also place this order using Cash on Delivery.'
      : rawDesc;
    throw Object.assign(new Error(message), {
      status: 502,
      code: isAuthError ? 'RAZORPAY_AUTH_FAILED' : 'RAZORPAY_ORDER_FAILED',
    });
  }

  return {
    id: payload.id,
    amount: Number(payload.amount),
    currency: String(payload.currency || 'INR'),
    status: String(payload.status || 'created'),
  };
}

export interface RazorpayOrderEntity {
  id: string;
  amount: number;
  currency: string;
  status: string;
  receipt?: string;
  notes?: Record<string, string>;
}

export async function fetchRazorpayOrderApi(
  razorpayOrderId: string
): Promise<RazorpayOrderEntity> {
  const { keyId, keySecret, configured } = getRazorpayCredentials();
  if (!configured) {
    throw Object.assign(
      new Error('Razorpay credentials are not configured on the server.'),
      { status: 503 }
    );
  }

  const res = await fetch(
    `${RAZORPAY_API_BASE}/orders/${encodeURIComponent(razorpayOrderId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: getAuthHeader(keyId, keySecret),
      },
      signal: AbortSignal.timeout(12000),
    }
  );

  const payload = (await res.json().catch(() => ({}))) as RazorpayOrderEntity & {
    error?: { description?: string; code?: string };
  };

  if (!res.ok || !payload?.id) {
    const isAuthError = res.status === 401;
    throw Object.assign(
      new Error(
        isAuthError
          ? 'Razorpay authentication failed while checking order. Please check RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings > Secrets.'
          : payload?.error?.description || 'Unable to fetch order from Razorpay.'
      ),
      {
        status: isAuthError ? 502 : res.status === 404 || res.status === 400 ? 404 : 502,
        code: isAuthError ? 'RAZORPAY_AUTH_FAILED' : 'RAZORPAY_ORDER_FETCH_FAILED',
      }
    );
  }

  return payload;
}

export interface RazorpayPaymentEntity {
  id: string;
  entity?: string;
  amount: number;
  currency: string;
  status: string;
  order_id: string;
  method?: string;
  bank?: string | null;
  wallet?: string | null;
  vpa?: string | null;
  card?: { last4?: string; network?: string; type?: string } | null;
  error_description?: string | null;
  error_reason?: string | null;
  captured?: boolean;
  created_at?: number;
}

export async function fetchRazorpayPaymentApi(paymentId: string): Promise<RazorpayPaymentEntity> {
  const { keyId, keySecret, configured } = getRazorpayCredentials();
  if (!configured) {
    throw Object.assign(
      new Error('Razorpay credentials are not configured on the server.'),
      { status: 503 }
    );
  }

  const res = await fetch(
    `${RAZORPAY_API_BASE}/payments/${encodeURIComponent(paymentId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: getAuthHeader(keyId, keySecret),
      },
      signal: AbortSignal.timeout(12000),
    }
  );

  const payload = (await res.json().catch(() => ({}))) as RazorpayPaymentEntity & {
    error?: { description?: string };
  };

  if (!res.ok || !payload?.id) {
    const isAuthError = res.status === 401;
    throw Object.assign(
      new Error(
        isAuthError
          ? 'Razorpay authentication failed while verifying payment. Please check RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings > Secrets.'
          : payload?.error?.description || 'Unable to verify payment status with Razorpay.'
      ),
      { status: 502, code: isAuthError ? 'RAZORPAY_AUTH_FAILED' : 'RAZORPAY_VERIFY_FAILED' }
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
    throw Object.assign(
      new Error('Razorpay credentials are not configured on the server.'),
      { status: 503 }
    );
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
    throw Object.assign(
      new Error(
        isAuthError
          ? 'Razorpay authentication failed while capturing payment. Please check RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings > Secrets.'
          : payload?.error?.description || 'Unable to capture authorized payment.'
      ),
      { status: 502, code: isAuthError ? 'RAZORPAY_AUTH_FAILED' : 'RAZORPAY_CAPTURE_FAILED' }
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

export function extractPaymentDetail(payment: RazorpayPaymentEntity): string {
  if (payment.vpa) return payment.vpa;
  if (payment.card?.last4) return `•••• ${payment.card.last4}`;
  if (payment.bank) return payment.bank;
  if (payment.wallet) return payment.wallet;
  return '';
}

export function savePaymentRecord(record: PaymentOrderRecord): void {
  memoryLedger.byInternalId[record.internalOrderId] = record;
  memoryLedger.byRazorpayOrderId[record.razorpayOrderId] = record.internalOrderId;
  saveLedgerToDisk();
}

export function getPaymentRecordByInternalId(internalOrderId: string): PaymentOrderRecord | null {
  return memoryLedger.byInternalId[internalOrderId] || null;
}

export function getPaymentRecordByRazorpayOrderId(
  razorpayOrderId: string
): PaymentOrderRecord | null {
  const internalId = memoryLedger.byRazorpayOrderId[razorpayOrderId];
  if (!internalId) return null;
  return memoryLedger.byInternalId[internalId] || null;
}

/**
 * Best-effort server-side Firestore sync (succeeds automatically when the Firebase project
 * has IAM enabled for the server's runtime service account; silently skipped otherwise
 * while the client writes using the authenticated user's session under Firestore rules).
 */
export async function syncOrderToFirestoreBestEffort(
  record: PaymentOrderRecord
): Promise<boolean> {
  try {
    const ref = adminDb.collection('orders').doc(record.internalOrderId);
    const updatePayload: Record<string, unknown> = {
      razorpayOrderId: record.razorpayOrderId,
      paymentStatus: record.paymentStatus,
      currency: record.currency,
      paymentMethod: record.paymentMethodLabel,
      status: record.orderStatus,
      updatedAt: new Date(),
    };
    if (record.razorpayPaymentId) {
      updatePayload.razorpayPaymentId = record.razorpayPaymentId;
    }
    if (record.transactionDate) {
      updatePayload.transactionDate = record.transactionDate;
    }
    if (record.failureReason) {
      updatePayload.paymentFailureReason = record.failureReason.slice(0, 250);
    }
    await ref.set(updatePayload, { merge: true });
    return true;
  } catch {
    return false;
  }
}

export function toPublicPaymentStatus(record: PaymentOrderRecord) {
  return {
    internalOrderId: record.internalOrderId,
    razorpayOrderId: record.razorpayOrderId,
    razorpayPaymentId: record.razorpayPaymentId || null,
    paymentMethod: record.paymentMethodLabel,
    preferredMethod: record.preferredMethod,
    actualMethod: record.actualMethod || null,
    subtotalInr: record.subtotalInr,
    deliveryChargeInr: record.deliveryChargeInr,
    discountInr: record.discountInr,
    finalTotalInr: record.finalTotalInr,
    amountPaise: record.amountPaise,
    currency: record.currency,
    paymentStatus: record.paymentStatus,
    orderStatus: record.orderStatus,
    failureReason: record.failureReason || null,
    transactionDate: record.transactionDate || null,
    verifiedAt: record.verifiedAt || null,
    items: record.items,
    totalItems: record.totalItems,
    customer: record.customer,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}
