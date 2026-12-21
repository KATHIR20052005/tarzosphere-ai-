import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { createRateLimiter } from './server/rateLimit.ts';
import { verifyAdminToken, verifyUserToken, type AuthenticatedRequest } from './server/auth.ts';
import { mergeCatalogProducts } from './server/catalog.ts';
import { searchCatalogProducts } from './server/queryCorrector.ts';
import {
  calculateTrustedOrderTotals,
  captureRazorpayPaymentApi,
  createRazorpayOrderApi,
  extractPaymentDetail,
  fetchPaymentsForRazorpayOrderApi,
  fetchRazorpayOrderApi,
  fetchRazorpayPaymentApi,
  generateInternalOrderId,
  getMethodLabel,
  getPaymentRecordByInternalId,
  getPaymentRecordByRazorpayOrderId,
  getPublicPaymentConfig,
  getRazorpayCredentials,
  savePaymentRecord,
  syncOrderToFirestoreBestEffort,
  toPublicPaymentStatus,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
  type PaymentOrderRecord,
  type PreferredPaymentMethod,
} from './server/razorpay.ts';
import {
  runShoppingAssistant,
  runAiSmartSearch,
  runReviewAnalyzer,
  runDescriptionGenerator,
  computeSmartRecommendations,
  runImageProductSearch,
  runAdminBusinessInsights,
} from './server/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Strict origin-checked CORS for API routes (never wildcard on authenticated routes)
const allowedOrigins = new Set<string>();
if (process.env.APP_URL) {
  try {
    allowedOrigins.add(new URL(process.env.APP_URL).origin);
  } catch {
    // Ignore malformed APP_URL
  }
}
allowedOrigins.add(`http://localhost:${PORT}`);
allowedOrigins.add(`http://127.0.0.1:${PORT}`);
app.use('/api', (req, res, next) => {
  const reqIdHeader = String(req.headers['x-request-id'] || '').trim();
  const requestId = /^[a-zA-Z0-9_-]{6,64}$/.test(reqIdHeader)
    ? reqIdHeader
    : crypto.randomUUID();
  res.setHeader('X-Request-Id', requestId);
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const origin = req.headers.origin;
  if (origin) {
    const requestHostOrigin = `${req.protocol}://${req.get('host')}`;
    if (origin === requestHostOrigin || allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    }
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

const paymentRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  keyPrefix: 'payment',
});

// Razorpay Webhook MUST receive the raw, unparsed JSON body for HMAC SHA256 verification.
app.post(
  '/api/payment/webhook',
  express.raw({ type: 'application/json', limit: '256kb' }),
  async (req, res) => {
    const { webhookSecret, webhookConfigured } = getRazorpayCredentials();
    if (!webhookConfigured) {
      return res.status(503).json({
        error: 'Razorpay webhook secret is not configured on the server.',
      });
    }

    const signatureHeader = String(req.headers['x-razorpay-signature'] || '');
    const eventIdHeader = String(req.headers['x-razorpay-event-id'] || '').trim();
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');

    if (
      rawBody.length === 0 ||
      !verifyRazorpayWebhookSignature({
        rawBody,
        signature: signatureHeader,
        webhookSecret,
      })
    ) {
      return res.status(400).json({ error: 'Invalid webhook signature.' });
    }

    let eventPayload: {
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            amount?: number;
            currency?: string;
            status?: string;
            method?: string;
            bank?: string | null;
            wallet?: string | null;
            vpa?: string | null;
            card?: { last4?: string } | null;
            error_description?: string | null;
            created_at?: number;
          };
        };
        refund?: {
          entity?: {
            payment_id?: string;
            amount?: number;
          };
        };
      };
    };

    try {
      eventPayload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'Malformed webhook JSON payload.' });
    }

    const eventType = String(eventPayload?.event || '');
    const paymentEntity = eventPayload?.payload?.payment?.entity;
    const razorpayOrderId = paymentEntity?.order_id || '';
    const dedupeKey =
      eventIdHeader ||
      `${eventType}:${paymentEntity?.id || eventPayload?.payload?.refund?.entity?.payment_id || 'na'}`;

    if (razorpayOrderId) {
      const record = getPaymentRecordByRazorpayOrderId(razorpayOrderId);
      if (record) {
        if (record.processedEventIds.includes(dedupeKey)) {
          return res.status(200).json({ received: true, duplicate: true });
        }

        const nowIso = new Date().toISOString();
        if (eventType === 'payment.captured' || eventType === 'payment.authorized') {
          if (
            paymentEntity?.amount === record.amountPaise &&
            paymentEntity?.currency === record.currency &&
            record.paymentStatus !== 'REFUNDED'
          ) {
            record.paymentStatus = 'SUCCESS';
            record.orderStatus = 'Confirmed';
            record.razorpayPaymentId = paymentEntity.id || record.razorpayPaymentId;
            record.actualMethod = paymentEntity.method || record.actualMethod;
            const detail = extractPaymentDetail({
              id: paymentEntity.id || '',
              amount: Number(paymentEntity.amount),
              currency: String(paymentEntity.currency || 'INR'),
              status: String(paymentEntity.status || 'captured'),
              order_id: razorpayOrderId,
              vpa: paymentEntity.vpa,
              card: paymentEntity.card,
              bank: paymentEntity.bank,
              wallet: paymentEntity.wallet,
            });
            record.paymentMethodLabel = getMethodLabel(
              record.preferredMethod,
              paymentEntity.method,
              detail
            );
            record.failureReason = undefined;
            record.transactionDate = paymentEntity.created_at
              ? new Date(paymentEntity.created_at * 1000).toISOString()
              : record.transactionDate || nowIso;
            record.verifiedAt = record.verifiedAt || nowIso;
          }
        } else if (eventType === 'payment.failed') {
          // Never downgrade an already verified payment
          if (record.paymentStatus !== 'SUCCESS' && record.paymentStatus !== 'REFUNDED') {
            record.paymentStatus = 'FAILED';
            record.orderStatus = 'Pending';
            record.razorpayPaymentId = paymentEntity?.id || record.razorpayPaymentId;
            record.failureReason =
              paymentEntity?.error_description || 'Payment failed at the bank or UPI app.';
          }
        } else if (eventType === 'refund.processed' || eventType === 'payment.refunded') {
          if (record.paymentStatus === 'SUCCESS') {
            record.paymentStatus = 'REFUNDED';
            record.orderStatus = 'Cancelled';
          }
        }

        record.processedEventIds = [...record.processedEventIds.slice(-49), dedupeKey];
        record.updatedAt = nowIso;
        savePaymentRecord(record);
        await syncOrderToFirestoreBestEffort(record);
      }
    }

    return res.status(200).json({ received: true, event: eventType });
  }
);

app.use(express.json({ limit: '6mb' }));

const aiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
  keyPrefix: 'ai',
});

const adminAiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 15,
  keyPrefix: 'ai-admin',
});

const extraProductsSchema = z
  .array(z.record(z.string(), z.unknown()))
  .max(100)
  .optional()
  .default([]);

const stockAdjustmentsSchema = z
  .record(z.string(), z.number().int().min(0).max(1_000_000))
  .optional()
  .default({});

const conversationContextSchema = z
  .object({
    lastShownProductIds: z.array(z.string().max(64)).max(12).optional(),
    selectedComparisonIds: z.array(z.string().max(64)).max(4).optional(),
    lastCategory: z.string().max(80).nullable().optional(),
    lastBrand: z.string().max(80).nullable().optional(),
    lastMaxPriceInr: z.number().min(0).max(10_000_000).nullable().optional(),
    lastMinPriceInr: z.number().min(0).max(10_000_000).nullable().optional(),
    lastMinRating: z.number().min(1).max(5).nullable().optional(),
    lastQuery: z.string().max(200).nullable().optional(),
    lastSort: z.enum(['default', 'price-asc', 'price-desc', 'rating-desc']).optional(),
    lastOffset: z.number().int().min(0).max(500).optional(),
    language: z.enum(['en', 'ta', 'hi']).optional(),
  })
  .optional()
  .default({});

const chatSchema = z.object({
  message: z.string().trim().min(1, 'Please enter a message.').max(600),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(1200),
      })
    )
    .max(12)
    .optional()
    .default([]),
  conversationContext: conversationContextSchema,
  customProducts: extraProductsSchema,
  stockAdjustments: stockAdjustmentsSchema,
});

const imageSearchSchema = z.object({
  imageBase64: z.string().min(20, 'Image data is required.').max(5_800_000),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  userHint: z.string().max(200).optional().default(''),
  customProducts: extraProductsSchema,
  stockAdjustments: stockAdjustmentsSchema,
});

const adminInsightsSchema = z.object({
  stats: z.object({
    totalOrders: z.number().int().min(0),
    totalRevenueInr: z.number().min(0),
    pendingOrders: z.number().int().min(0),
    cancelledOrders: z.number().int().min(0),
    totalProducts: z.number().int().min(0),
    outOfStockCount: z.number().int().min(0),
  }),
  lowStockProducts: z
    .array(
      z.object({
        id: z.string().max(64),
        title: z.string().max(160),
        stockCount: z.number().int().min(0),
      })
    )
    .max(20)
    .default([]),
  topCategories: z
    .array(
      z.object({
        category: z.string().max(80),
        count: z.number().int().min(0),
        avgPriceInr: z.number().min(0),
      })
    )
    .max(15)
    .default([]),
});

const smartSearchSchema = z.object({
  query: z.string().trim().min(2, 'Enter at least 2 characters to search.').max(300),
  customProducts: extraProductsSchema,
  stockAdjustments: stockAdjustmentsSchema,
});

const reviewAnalyzeSchema = z.object({
  productTitle: z.string().trim().min(1).max(250),
  reviews: z
    .array(
      z.object({
        rating: z.number().min(1).max(5),
        comment: z.string().max(1500),
        userName: z.string().max(100).optional(),
      })
    )
    .max(60),
});

const descriptionSchema = z.object({
  productName: z.string().trim().min(2, 'Product name is required.').max(180),
  category: z.string().trim().min(2, 'Category is required.').max(80),
  specifications: z.string().trim().min(5, 'Add key specifications or features.').max(1500),
});

const recommendationSchema = z.object({
  currentProductId: z.union([z.string(), z.number()]).optional(),
  browsingHistoryIds: z.array(z.union([z.string(), z.number()])).max(50).optional().default([]),
  wishlistIds: z.array(z.union([z.string(), z.number()])).max(50).optional().default([]),
  purchasedIds: z.array(z.union([z.string(), z.number()])).max(100).optional().default([]),
  customProducts: extraProductsSchema,
  stockAdjustments: stockAdjustmentsSchema,
});

function formatErrorStatusAndMessage(err: unknown): { status: number; message: string } {
  const e = err as { status?: number; message?: string };
  const rawMessage = String(e?.message || '').trim();
  const low = rawMessage.toLowerCase();

  if (e?.status === 503 || rawMessage.includes('GEMINI_API_KEY')) {
    return {
      status: 503,
      message:
        'JR is temporarily unavailable because the AI service is not configured right now.',
    };
  }
  if (
    e?.status === 429 ||
    low.includes('429') ||
    low.includes('rate limit') ||
    low.includes('resource_exhausted')
  ) {
    return {
      status: 429,
      message:
        'JR is receiving high traffic right now. Please try again in a moment.',
    };
  }
  if (
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED') ||
    e?.status === 403
  ) {
    return {
      status: 503,
      message:
        'JR AI service is temporarily unavailable. Please try again shortly.',
    };
  }
  if (
    e?.status === 504 ||
    low.includes('timeout') ||
    low.includes('timed out') ||
    low.includes('bad gateway') ||
    e?.status === 502
  ) {
    return {
      status: 504,
      message:
        'JR took too long to respond. Please tap Retry to search again.',
    };
  }
  return {
    status: e?.status && e.status >= 400 && e.status < 600 ? e.status : 500,
    message: 'Unable to reach JR right now. Please try again in a moment.',
  };
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'tarzos-hub-ai' });
});

const productSearchQuerySchema = z.object({
  q: z.string().max(250).optional().default(''),
  category: z.string().max(80).optional().default(''),
  brand: z.string().max(80).optional().default(''),
  minPrice: z.coerce.number().min(0).max(10_000_000).optional(),
  maxPrice: z.coerce.number().min(0).max(10_000_000).optional(),
  minRating: z.coerce.number().min(1).max(5).optional(),
  inStock: z.enum(['true', 'false', '1', '0']).optional(),
  sort: z.enum(['default', 'price-asc', 'price-desc', 'rating-desc']).optional().default('default'),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

// Live Catalog Product Search API (natural language + structured filters)
app.get('/api/products/search', async (req, res) => {
  const parsed = productSearchQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid search parameters.',
    });
  }

  try {
    const products = await mergeCatalogProducts([], {});
    if (products.length === 0) {
      return res.status(503).json({
        error: 'Product catalog is temporarily unavailable. Please try again shortly.',
      });
    }
    const result = searchCatalogProducts(
      {
        q: parsed.data.q,
        category: parsed.data.category || undefined,
        brand: parsed.data.brand || undefined,
        minPrice: parsed.data.minPrice ?? null,
        maxPrice: parsed.data.maxPrice ?? null,
        minRating: parsed.data.minRating ?? null,
        inStock: parsed.data.inStock === 'true' || parsed.data.inStock === '1',
        sort: parsed.data.sort,
        limit: parsed.data.limit,
      },
      products
    );
    return res.json(result);
  } catch (err) {
    console.error('[Search] /api/products/search error:', (err as { message?: string })?.message || err);
    return res.status(500).json({
      error: 'Unable to search products right now. Please try again shortly.',
    });
  }
});

// Live Product Details API
app.get('/api/products/:id', async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    return res.status(400).json({ error: 'Invalid product ID.' });
  }
  try {
    const products = await mergeCatalogProducts([], {});
    const found = products.find((p) => String(p.id) === id);
    if (!found) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    return res.json({ product: found });
  } catch (err) {
    console.error('[Product] /api/products/:id error:', (err as { message?: string })?.message || err);
    return res.status(500).json({ error: 'Unable to load product details right now.' });
  }
});

// A. AI Shopping Assistant
app.post('/api/ai/chat', aiRateLimiter, async (req, res) => {
  const startedAt = Date.now();
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid chat request.',
    });
  }

  try {
    const products = await mergeCatalogProducts(
      parsed.data.customProducts,
      parsed.data.stockAdjustments
    );
    if (products.length === 0) {
      return res.status(503).json({
        error: 'Product catalog is temporarily unavailable. Please try again shortly.',
      });
    }
    const result = await runShoppingAssistant({
      message: parsed.data.message,
      history: parsed.data.history,
      products,
      conversationContext: parsed.data.conversationContext,
    });
    console.log(
      `[JR] /api/ai/chat mode=${result.assistantMode} matchType=${result.matchType} results=${result.recommendedProducts.length} elapsedMs=${Date.now() - startedAt}`
    );
    return res.json(result);
  } catch (err) {
    console.error(
      `[JR] /api/ai/chat failed elapsedMs=${Date.now() - startedAt}:`,
      (err as { message?: string })?.message || err
    );
    const { status, message } = formatErrorStatusAndMessage(err);
    return res.status(status).json({ error: message });
  }
});

// A2. Visual Image Product Search (strict MIME + size validated, never stored)
app.post('/api/ai/image-search', aiRateLimiter, async (req, res) => {
  const parsed = imageSearchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Please upload a valid JPEG, PNG, or WebP image.',
    });
  }

  try {
    const products = await mergeCatalogProducts(
      parsed.data.customProducts,
      parsed.data.stockAdjustments
    );
    if (products.length === 0) {
      return res.status(503).json({ error: 'Product catalog is temporarily unavailable.' });
    }
    const result = await runImageProductSearch({
      imageBase64: parsed.data.imageBase64,
      mimeType: parsed.data.mimeType,
      userHint: parsed.data.userHint,
      products,
    });
    return res.json(result);
  } catch (err) {
    const { status, message } = formatErrorStatusAndMessage(err);
    return res.status(status).json({ error: message });
  }
});

// A3. Admin AI Business Insights (Protected Admin Route)
app.post(
  '/api/ai/admin-insights',
  adminAiRateLimiter,
  verifyAdminToken,
  async (req, res) => {
    const parsed = adminInsightsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid business metrics payload.',
      });
    }
    try {
      const result = await runAdminBusinessInsights(parsed.data);
      return res.json(result);
    } catch (err) {
      const { status, message } = formatErrorStatusAndMessage(err);
      return res.status(status).json({ error: message });
    }
  }
);

// B. Smart Product Recommendations
app.post('/api/recommendations', async (req, res) => {
  const parsed = recommendationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid recommendation request.',
    });
  }

  try {
    const products = await mergeCatalogProducts(
      parsed.data.customProducts,
      parsed.data.stockAdjustments
    );
    const result = computeSmartRecommendations({
      products,
      currentProductId:
        parsed.data.currentProductId !== undefined
          ? String(parsed.data.currentProductId)
          : undefined,
      browsingHistoryIds: parsed.data.browsingHistoryIds.map(String),
      wishlistIds: parsed.data.wishlistIds.map(String),
      purchasedIds: parsed.data.purchasedIds.map(String),
    });
    return res.json(result);
  } catch (err) {
    console.error('Recommendations error:', err);
    return res.status(500).json({ error: 'Unable to compute recommendations.' });
  }
});

// C. AI Smart Search
app.post('/api/ai/search', aiRateLimiter, async (req, res) => {
  const parsed = smartSearchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid search query.',
    });
  }

  try {
    const products = await mergeCatalogProducts(
      parsed.data.customProducts,
      parsed.data.stockAdjustments
    );
    const result = await runAiSmartSearch({
      query: parsed.data.query,
      products,
    });
    return res.json(result);
  } catch (err) {
    console.error('AI smart search error:', err);
    const { status, message } = formatErrorStatusAndMessage(err);
    return res.status(status).json({ error: message });
  }
});

// D. AI Review Analyzer
app.post('/api/ai/reviews/analyze', aiRateLimiter, async (req, res) => {
  const parsed = reviewAnalyzeSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Invalid review analysis request.',
    });
  }

  try {
    const result = await runReviewAnalyzer({
      productTitle: parsed.data.productTitle,
      reviews: parsed.data.reviews,
    });
    return res.json(result);
  } catch (err) {
    console.error('AI review analyzer error:', err);
    const { status, message } = formatErrorStatusAndMessage(err);
    return res.status(status).json({ error: message });
  }
});

// E. AI Product Description Generator (Protected Admin Route)
app.post(
  '/api/ai/generate-description',
  adminAiRateLimiter,
  verifyAdminToken,
  async (req, res) => {
    const parsed = descriptionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid product description request.',
      });
    }

    try {
      const result = await runDescriptionGenerator(parsed.data);
      return res.json(result);
    } catch (err) {
      console.error('AI description generator error:', err);
      const { status, message } = formatErrorStatusAndMessage(err);
      return res.status(status).json({ error: message });
    }
  }
);

// =============================================================================
// Razorpay Payment Gateway Routes
// =============================================================================

const paymentMethodEnum = z.enum([
  'upi',
  'credit_card',
  'debit_card',
  'netbanking',
  'wallet',
]);

const createPaymentOrderSchema = z.object({
  retryOrderId: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9_-]{5,64}$/)
    .optional(),
  preferredMethod: paymentMethodEnum.optional().default('upi'),
  customer: z.object({
    fullName: z.string().trim().min(2, 'Please enter your full name.').max(100),
    email: z.string().trim().email('Please enter a valid email address.').max(150),
    phone: z.string().trim().min(7, 'Please enter a valid phone number.').max(20),
    address: z.string().trim().min(5, 'Please enter your complete street address.').max(250),
    city: z.string().trim().min(1, 'City is required.').max(80),
    state: z.string().trim().min(1, 'State is required.').max(80),
    pincode: z.string().trim().min(4, 'Valid pincode is required.').max(15),
  }),
  items: z
    .array(
      z.object({
        id: z.union([z.number().int().positive(), z.string().regex(/^\d+$/)]),
        quantity: z.number().int().min(1).max(99),
        selectedColor: z.string().max(40).optional(),
        selectedSize: z.string().max(24).optional(),
      })
    )
    .min(1, 'Your cart is empty.')
    .max(50),
});

const verifyPaymentSchema = z.object({
  internalOrderId: z.string().trim().regex(/^[a-zA-Z0-9_-]{5,64}$/),
  razorpay_order_id: z.string().trim().regex(/^order_[a-zA-Z0-9]+$/),
  razorpay_payment_id: z.string().trim().regex(/^pay_[a-zA-Z0-9]+$/),
  razorpay_signature: z.string().trim().regex(/^[a-fA-F0-9]{64}$/),
});

const failPaymentSchema = z.object({
  internalOrderId: z.string().trim().regex(/^[a-zA-Z0-9_-]{5,64}$/),
  reason: z.string().trim().max(250).optional().default('Payment cancelled or declined.'),
  razorpay_payment_id: z
    .string()
    .trim()
    .regex(/^pay_[a-zA-Z0-9]+$/)
    .optional(),
});

// Public non-secret gateway availability status
app.get('/api/payment/config', (_req, res) => {
  return res.json(getPublicPaymentConfig());
});

// Create a server-verified Razorpay Order (or safely reuse unpaid order on retry)
app.post(
  '/api/payment/create-order',
  paymentRateLimiter,
  verifyUserToken,
  async (req: AuthenticatedRequest, res) => {
    const parsed = createPaymentOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid checkout request.',
      });
    }

    const uid = req.verifiedUser?.uid;
    if (!uid) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const creds = getRazorpayCredentials();
    if (!creds.configured) {
      return res.status(503).json({
        code: creds.invalidKeyFormat ? 'RAZORPAY_INVALID_KEY' : 'RAZORPAY_NOT_CONFIGURED',
        error: creds.invalidKeyFormat
          ? 'RAZORPAY_KEY_ID format is invalid. It should start with "rzp_test_" or "rzp_live_". Please update Settings > Secrets.'
          : 'Razorpay is not configured yet. Please add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings > Secrets to accept online payments.',
      });
    }

    try {
      const preferredMethod = parsed.data.preferredMethod as PreferredPaymentMethod;

      // Safe retry: reuse existing internal order and prevent duplicate charges if already paid
      if (parsed.data.retryOrderId) {
        const existingRecord = getPaymentRecordByInternalId(parsed.data.retryOrderId);
        if (existingRecord) {
          if (existingRecord.userId !== uid) {
            return res.status(403).json({ error: 'You are not authorized to retry this order.' });
          }
          if (existingRecord.paymentStatus === 'SUCCESS') {
            return res.status(409).json({
              error: 'This order has already been paid. Redirecting to your receipt.',
              alreadyPaid: true,
              order: toPublicPaymentStatus(existingRecord),
            });
          }

          // Verify the previous Razorpay order still exists under the ACTIVE credentials
          // (never reuse an order created with old/rotated Razorpay keys).
          let reusableOrder = false;
          try {
            const liveOrder = await fetchRazorpayOrderApi(existingRecord.razorpayOrderId);
            reusableOrder =
              liveOrder.id === existingRecord.razorpayOrderId &&
              Number(liveOrder.amount) === existingRecord.amountPaise &&
              String(liveOrder.currency || 'INR').toUpperCase() === existingRecord.currency &&
              (!liveOrder.notes?.userId || liveOrder.notes.userId === uid);
          } catch (orderErr) {
            const oe = orderErr as { code?: string };
            if (oe?.code === 'RAZORPAY_AUTH_FAILED') {
              throw orderErr;
            }
            reusableOrder = false;
          }

          if (reusableOrder) {
            // Re-check live Razorpay status before issuing a checkout session
            const priorPayments = await fetchPaymentsForRazorpayOrderApi(
              existingRecord.razorpayOrderId
            );
            const captured = priorPayments.find(
              (p) =>
                (p.status === 'captured' || p.status === 'authorized') &&
                p.amount === existingRecord.amountPaise
            );
            if (captured) {
              existingRecord.paymentStatus = 'SUCCESS';
              existingRecord.orderStatus = 'Confirmed';
              existingRecord.razorpayPaymentId = captured.id;
              existingRecord.actualMethod = captured.method || existingRecord.actualMethod;
              existingRecord.paymentMethodLabel = getMethodLabel(
                existingRecord.preferredMethod,
                captured.method,
                extractPaymentDetail(captured)
              );
              existingRecord.transactionDate = new Date().toISOString();
              existingRecord.verifiedAt = new Date().toISOString();
              existingRecord.updatedAt = new Date().toISOString();
              savePaymentRecord(existingRecord);
              await syncOrderToFirestoreBestEffort(existingRecord);
              return res.status(409).json({
                error: 'Payment for this order was already completed.',
                alreadyPaid: true,
                order: toPublicPaymentStatus(existingRecord),
              });
            }

            // Update preference and reuse the exact same Razorpay order ID (no duplicate order)
            existingRecord.preferredMethod = preferredMethod;
            existingRecord.paymentMethodLabel = getMethodLabel(preferredMethod);
            existingRecord.paymentStatus = 'PENDING';
            existingRecord.failureReason = undefined;
            existingRecord.updatedAt = new Date().toISOString();
            savePaymentRecord(existingRecord);

            return res.json({
              keyId: creds.keyId,
              mode: creds.mode,
              internalOrderId: existingRecord.internalOrderId,
              razorpayOrderId: existingRecord.razorpayOrderId,
              amountPaise: existingRecord.amountPaise,
              amountInr: existingRecord.finalTotalInr,
              currency: existingRecord.currency,
              preferredMethod: existingRecord.preferredMethod,
              paymentMethodLabel: existingRecord.paymentMethodLabel,
              subtotalInr: existingRecord.subtotalInr,
              deliveryChargeInr: existingRecord.deliveryChargeInr,
              discountInr: existingRecord.discountInr,
              finalTotalInr: existingRecord.finalTotalInr,
              totalItems: existingRecord.totalItems,
              items: existingRecord.items,
              customer: existingRecord.customer,
              reusedOrder: true,
            });
          }
        }
      }

      // Fresh order: always calculate prices and check live stock server-side
      const totals = await calculateTrustedOrderTotals(parsed.data.items);
      const internalOrderId = generateInternalOrderId();

      const razorpayOrder = await createRazorpayOrderApi({
        amountPaise: totals.amountPaise,
        currency: 'INR',
        receipt: internalOrderId,
        notes: {
          internalOrderId,
          userId: uid,
          preferredMethod,
          customerEmail: parsed.data.customer.email.slice(0, 100),
        },
      });

      const nowIso = new Date().toISOString();
      const record: PaymentOrderRecord = {
        internalOrderId,
        userId: uid,
        razorpayOrderId: razorpayOrder.id,
        preferredMethod,
        paymentMethodLabel: getMethodLabel(preferredMethod),
        items: totals.items,
        totalItems: totals.totalItems,
        subtotalInr: totals.subtotalInr,
        deliveryChargeInr: totals.deliveryChargeInr,
        discountInr: totals.discountInr,
        finalTotalInr: totals.finalTotalInr,
        amountPaise: totals.amountPaise,
        currency: 'INR',
        paymentStatus: 'PENDING',
        orderStatus: 'Pending',
        customer: parsed.data.customer,
        createdAt: nowIso,
        updatedAt: nowIso,
        processedEventIds: [],
      };

      savePaymentRecord(record);

      return res.status(201).json({
        keyId: creds.keyId,
        mode: creds.mode,
        internalOrderId: record.internalOrderId,
        razorpayOrderId: record.razorpayOrderId,
        amountPaise: record.amountPaise,
        amountInr: record.finalTotalInr,
        currency: record.currency,
        preferredMethod: record.preferredMethod,
        paymentMethodLabel: record.paymentMethodLabel,
        subtotalInr: record.subtotalInr,
        deliveryChargeInr: record.deliveryChargeInr,
        discountInr: record.discountInr,
        finalTotalInr: record.finalTotalInr,
        totalItems: record.totalItems,
        items: record.items,
        customer: record.customer,
        reusedOrder: false,
      });
    } catch (err) {
      const e = err as { status?: number; code?: string; message?: string; isStockError?: boolean };
      console.error('Razorpay create-order error:', e?.message || err);
      return res.status(e?.status || 500).json({
        error: e?.message || 'Unable to initialize Razorpay payment right now.',
        code: e?.code || '',
        isStockError: Boolean(e?.isStockError),
      });
    }
  }
);

// Verify payment signature (HMAC SHA256) + confirm live status with Razorpay API
app.post(
  '/api/payment/verify',
  paymentRateLimiter,
  verifyUserToken,
  async (req: AuthenticatedRequest, res) => {
    const parsed = verifyPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid payment verification payload.',
      });
    }

    const uid = req.verifiedUser?.uid;
    if (!uid) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const creds = getRazorpayCredentials();
    if (!creds.configured) {
      return res.status(503).json({
        error: 'Razorpay credentials are not configured on the server.',
      });
    }

    const { internalOrderId, razorpay_order_id, razorpay_payment_id, razorpay_signature } =
      parsed.data;

    const record = getPaymentRecordByInternalId(internalOrderId);
    if (!record) {
      return res.status(404).json({
        error: 'Payment order reference was not found on the server.',
      });
    }

    if (record.userId !== uid) {
      return res.status(403).json({
        error: 'You are not authorized to verify this payment.',
      });
    }

    // Bind strictly to the server's expected Razorpay Order ID
    if (razorpay_order_id !== record.razorpayOrderId) {
      return res.status(400).json({
        error: 'Payment order ID does not match this checkout session.',
      });
    }

    // Prevent duplicate payment verification safely
    if (record.paymentStatus === 'SUCCESS') {
      if (record.razorpayPaymentId === razorpay_payment_id) {
        return res.json({
          verified: true,
          duplicate: true,
          order: toPublicPaymentStatus(record),
        });
      }
      return res.status(409).json({
        error: 'This order has already been paid with a different transaction.',
      });
    }

    // Step 1: Verify HMAC SHA256 signature using server-side secret only
    const signatureValid = verifyRazorpayPaymentSignature({
      razorpayOrderId: record.razorpayOrderId,
      razorpayPaymentId: razorpay_payment_id,
      signature: razorpay_signature,
      keySecret: creds.keySecret,
    });

    if (!signatureValid) {
      return res.status(400).json({
        verified: false,
        error: 'Payment signature verification failed. Order has not been marked as paid.',
      });
    }

    try {
      // Step 2: Confirm authoritative payment state directly with Razorpay Payments API
      let paymentEntity = await fetchRazorpayPaymentApi(razorpay_payment_id);

      if (paymentEntity.order_id !== record.razorpayOrderId) {
        return res.status(400).json({
          verified: false,
          error: 'Razorpay payment does not belong to the expected order.',
        });
      }

      if (
        Number(paymentEntity.amount) !== record.amountPaise ||
        String(paymentEntity.currency).toUpperCase() !== record.currency
      ) {
        return res.status(400).json({
          verified: false,
          error: 'Paid amount or currency does not match the server-calculated order total.',
        });
      }

      // If payment is authorized but not yet captured, capture it immediately for settlement
      if (paymentEntity.status === 'authorized') {
        paymentEntity = await captureRazorpayPaymentApi(
          paymentEntity.id,
          record.amountPaise,
          record.currency
        );
      }

      if (paymentEntity.status !== 'captured') {
        record.paymentStatus = paymentEntity.status === 'failed' ? 'FAILED' : 'PENDING';
        record.failureReason =
          paymentEntity.error_description ||
          `Payment is currently "${paymentEntity.status}".`;
        record.updatedAt = new Date().toISOString();
        savePaymentRecord(record);
        return res.status(400).json({
          verified: false,
          error: record.failureReason,
          order: toPublicPaymentStatus(record),
        });
      }

      const nowIso = new Date().toISOString();
      const detail = extractPaymentDetail(paymentEntity);
      record.paymentStatus = 'SUCCESS';
      record.orderStatus = 'Confirmed';
      record.razorpayPaymentId = paymentEntity.id;
      record.razorpaySignature = razorpay_signature;
      record.actualMethod = paymentEntity.method || record.actualMethod;
      record.paymentMethodLabel = getMethodLabel(
        record.preferredMethod,
        paymentEntity.method,
        detail
      );
      record.failureReason = undefined;
      record.transactionDate = paymentEntity.created_at
        ? new Date(paymentEntity.created_at * 1000).toISOString()
        : nowIso;
      record.verifiedAt = nowIso;
      record.updatedAt = nowIso;
      savePaymentRecord(record);

      await syncOrderToFirestoreBestEffort(record);

      return res.json({
        verified: true,
        duplicate: false,
        order: toPublicPaymentStatus(record),
      });
    } catch (err) {
      const e = err as { status?: number; message?: string };
      console.error('Razorpay verify error:', e?.message || err);
      return res.status(e?.status || 502).json({
        verified: false,
        error: e?.message || 'Unable to confirm payment status with Razorpay.',
      });
    }
  }
);

// Record payment failure or checkout cancellation without clearing cart or marking paid
app.post(
  '/api/payment/fail',
  paymentRateLimiter,
  verifyUserToken,
  async (req: AuthenticatedRequest, res) => {
    const parsed = failPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid payment failure report.' });
    }
    const uid = req.verifiedUser?.uid;
    const record = getPaymentRecordByInternalId(parsed.data.internalOrderId);
    if (!record) {
      return res.status(404).json({ error: 'Order reference not found.' });
    }
    if (record.userId !== uid) {
      return res.status(403).json({ error: 'Unauthorized order access.' });
    }
    // Never downgrade an already verified successful or refunded payment
    if (record.paymentStatus === 'SUCCESS' || record.paymentStatus === 'REFUNDED') {
      return res.json({ order: toPublicPaymentStatus(record) });
    }
    record.paymentStatus = 'FAILED';
    record.orderStatus = 'Pending';
    record.failureReason = parsed.data.reason.slice(0, 250);
    if (parsed.data.razorpay_payment_id) {
      record.razorpayPaymentId = parsed.data.razorpay_payment_id;
    }
    record.updatedAt = new Date().toISOString();
    savePaymentRecord(record);
    await syncOrderToFirestoreBestEffort(record);
    return res.json({ order: toPublicPaymentStatus(record) });
  }
);

// Retrieve verified payment and order status (owner or admin only)
app.get(
  '/api/payment/status/:orderId',
  paymentRateLimiter,
  verifyUserToken,
  async (req: AuthenticatedRequest, res) => {
    const orderId = String(req.params.orderId || '').trim();
    if (!/^[a-zA-Z0-9_-]{5,64}$/.test(orderId)) {
      return res.status(400).json({ error: 'Invalid order reference.' });
    }
    const record = getPaymentRecordByInternalId(orderId);
    if (!record) {
      return res.status(404).json({ error: 'No online payment record found for this order.' });
    }
    const uid = req.verifiedUser?.uid;
    if (record.userId !== uid && !req.verifiedUser?.isAdmin) {
      return res.status(403).json({ error: 'Unauthorized order access.' });
    }

    // Reconcile pending payments directly against Razorpay API if webhook hasn't arrived yet
    if (record.paymentStatus === 'PENDING' && getRazorpayCredentials().configured) {
      const payments = await fetchPaymentsForRazorpayOrderApi(record.razorpayOrderId);
      const captured = payments.find(
        (p) => p.status === 'captured' && Number(p.amount) === record.amountPaise
      );
      if (captured) {
        record.paymentStatus = 'SUCCESS';
        record.orderStatus = 'Confirmed';
        record.razorpayPaymentId = captured.id;
        record.actualMethod = captured.method || record.actualMethod;
        record.paymentMethodLabel = getMethodLabel(
          record.preferredMethod,
          captured.method,
          extractPaymentDetail(captured)
        );
        record.transactionDate = captured.created_at
          ? new Date(captured.created_at * 1000).toISOString()
          : new Date().toISOString();
        record.verifiedAt = new Date().toISOString();
        record.updatedAt = new Date().toISOString();
        savePaymentRecord(record);
        await syncOrderToFirestoreBestEffort(record);
      }
    }

    return res.json({ order: toPublicPaymentStatus(record) });
  }
);

// Reject unknown API routes cleanly as JSON
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Ensure any unhandled or body-parser error inside /api/* returns JSON, never HTML
app.use(
  '/api',
  (
    err: { status?: number; statusCode?: number; message?: string },
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    const status = err?.status || err?.statusCode || 500;
    const message =
      status === 400
        ? 'Malformed JSON request body.'
        : 'Unexpected server error while processing your request.';
    return res.status(status).json({ error: message });
  }
);

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Tarzo's Hub AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
