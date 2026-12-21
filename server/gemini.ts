import { GoogleGenAI } from '@google/genai';
import type { ServerProduct } from './catalog.ts';
import {
  analyzeCatalogQuery,
  analyzeConversationQuery,
  type AnalyzedQuery,
} from './queryCorrector.ts';

const DEFAULT_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-helium';
const MODEL_CANDIDATES = Array.from(
  new Set([DEFAULT_MODEL, 'gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-helium'])
);
const MODEL_COOLDOWN_MS = 5 * 60 * 1000;
const AI_ATTEMPT_TIMEOUT_MS = 9_000;
const modelCooldownUntil = new Map<string, number>();

function isRateLimitError(err: unknown): boolean {
  const e = err as { status?: number; code?: string | number; name?: string; message?: string };
  const msg = String(e?.message || '').toLowerCase();
  return (
    e?.status === 429 ||
    e?.code === 429 ||
    e?.name === 'RateLimitError' ||
    msg.includes('429') ||
    msg.includes('rate limit') ||
    msg.includes('resource_exhausted') ||
    msg.includes('too_many_requests')
  );
}

function isAuthConfigError(err: unknown): boolean {
  const e = err as { status?: number; message?: string };
  const msg = String(e?.message || '');
  return (
    e?.status === 401 ||
    e?.status === 403 ||
    msg.includes('GEMINI_API_KEY') ||
    msg.includes('API_KEY_INVALID') ||
    msg.includes('PERMISSION_DENIED')
  );
}

function isTransientAiError(err: unknown): boolean {
  if (isAuthConfigError(err)) return false;
  if (isRateLimitError(err)) return true;
  const e = err as { status?: number; code?: string | number; name?: string; message?: string };
  const status = Number(e?.status || 0);
  if ([408, 500, 502, 503, 504].includes(status)) return true;
  const msg = String(e?.message || '').toLowerCase();
  return (
    e?.name === 'AbortError' ||
    e?.name === 'TimeoutError' ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('enotfound') ||
    msg.includes('socket hang up') ||
    msg.includes('bad gateway') ||
    msg.includes('service unavailable') ||
    msg.includes('gateway timeout') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('unavailable') ||
    msg.includes('network')
  );
}

function getThinkingLevelForModel(model: string): 'minimal' | 'low' | undefined {
  if (model === 'gemini-helium' || model === 'gemini-3.5-flash-lite') {
    return 'minimal';
  }
  if (model.startsWith('gemini-4-')) {
    return 'low';
  }
  return undefined;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error(`${label} timed out after ${timeoutMs}ms`) as Error & {
        status?: number;
        name: string;
      };
      err.status = 504;
      err.name = 'TimeoutError';
      reject(err);
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

function formatInrServer(value: number): string {
  return `₹${Math.round(Number(value) || 0).toLocaleString('en-IN')}`;
}

function compactProductForPrompt(p: ServerProduct) {
  return {
    id: p.id,
    title: p.title,
    category: p.category,
    ...(p.brand ? { brand: p.brand } : {}),
    priceInr: p.priceInr,
    rating: Number(p.rating.rate.toFixed(2)),
    reviewCount: p.rating.count,
    inStock: p.inStock,
    stockCount: p.stockCount,
    description: p.description.slice(0, 140),
  };
}

/**
 * Build a compact, highly relevant catalog slice for Gemini so requests stay fast
 * (typically 1-3s instead of ~18s) while staying 100% grounded in real records.
 */
function buildPromptCatalogSlice(analyzed: AnalyzedQuery, products: ServerProduct[]): ServerProduct[] {
  const seen = new Set<string>();
  const slice: ServerProduct[] = [];
  const push = (item: ServerProduct) => {
    const id = String(item.id);
    if (seen.has(id) || slice.length >= 28) return;
    seen.add(id);
    slice.push(item);
  };

  for (const p of analyzed.exactMatches.slice(0, 14)) push(p);
  for (const p of analyzed.similarMatches.slice(0, 6)) push(p);
  for (const p of analyzed.cheapestInCategory.slice(0, 5)) push(p);
  for (const p of analyzed.topRatedInCategory.slice(0, 5)) push(p);

  if (slice.length === 0 && analyzed.isGreeting) {
    for (const p of products
      .filter((item) => item.inStock)
      .sort((a, b) => b.rating.rate - a.rating.rate)
      .slice(0, 8)) {
      push(p);
    }
  }

  return slice;
}

type CreateInteractionParams = Parameters<GoogleGenAI['interactions']['create']>[0];
type ModelInteractionParamsWithoutModel = CreateInteractionParams extends infer T
  ? T extends { generation_config?: unknown }
    ? Omit<T, 'model'>
    : never
  : never;

async function createInteractionWithFallback(
  ai: GoogleGenAI,
  params: ModelInteractionParamsWithoutModel,
  timeoutMs = AI_ATTEMPT_TIMEOUT_MS
) {
  let lastError: unknown;
  const now = Date.now();
  const activeCandidates = MODEL_CANDIDATES.filter(
    (model) => (modelCooldownUntil.get(model) || 0) <= now
  );
  const candidatesToTry = activeCandidates.length > 0 ? activeCandidates : MODEL_CANDIDATES;

  // Limit retries to at most 2 model attempts so worst-case latency stays safe under proxy limits
  const attemptOrder = candidatesToTry.slice(0, 2);

  for (const model of attemptOrder) {
    const startedAt = Date.now();
    const thinkingLevel = getThinkingLevelForModel(model);
    const generationConfig = thinkingLevel
      ? { ...(params.generation_config as Record<string, unknown> | undefined), thinking_level: thinkingLevel }
      : params.generation_config;

    try {
      const result = await withTimeout(
        ai.interactions.create({
          ...params,
          model,
          ...(generationConfig ? { generation_config: generationConfig } : {}),
        } as Parameters<GoogleGenAI['interactions']['create']>[0]),
        timeoutMs,
        `Gemini (${model})`
      );
      console.log(`[AI] model=${model} status=ok elapsedMs=${Date.now() - startedAt}`);
      return result;
    } catch (err) {
      lastError = err;
      const e = err as { status?: number; message?: string };
      console.warn(
        `[AI] model=${model} status=${e?.status || 'err'} elapsedMs=${Date.now() - startedAt} msg=${String(
          e?.message || 'unknown'
        ).slice(0, 140)}`
      );

      if (isAuthConfigError(err)) {
        throw err;
      }

      if (isRateLimitError(err)) {
        modelCooldownUntil.set(model, Date.now() + MODEL_COOLDOWN_MS);
        continue;
      }

      const msg = String(e?.message || '').toLowerCase();
      if (
        isTransientAiError(err) ||
        msg.includes('thinking_level') ||
        msg.includes('not found') ||
        msg.includes('unsupported')
      ) {
        continue;
      }
      throw err;
    }
  }

  throw lastError || new Error('Gemini service is temporarily unavailable.');
}

function buildFollowUpSuggestions(analyzed: AnalyzedQuery): string[] {
  const cat = analyzed.detectedCategories[0];
  const brand = analyzed.detectedBrands[0];
  if (cat && !analyzed.maxPriceInr) {
    return [
      `Cheapest ${cat.replace(/-/g, ' ')} in stock`,
      `Show ${cat.replace(/-/g, ' ')} with 4+ rating`,
      'Compare two products',
    ];
  }
  if (cat && analyzed.maxPriceInr) {
    return [
      `Best rated ${cat.replace(/-/g, ' ')}`,
      brand ? `All ${brand} products` : 'Find available headphones',
      'Compare two products',
    ];
  }
  return [
    'Show me laptops',
    'Find phones under ₹15000',
    'Show products with 4+ ratings',
  ];
}

function buildComparisonText(items: ServerProduct[]): string {
  const [a, b] = items;
  if (!a || !b) return '';
  const cheaper = a.priceInr <= b.priceInr ? a : b;
  const higherRated = a.rating.rate >= b.rating.rate ? a : b;
  const priceDiff = Math.abs(a.priceInr - b.priceInr);
  return (
    `Comparing ${a.title} (${formatInrServer(a.priceInr)}, ★ ${a.rating.rate.toFixed(1)}, ${
      a.inStock ? `${a.stockCount} in stock` : 'Out of stock'
    }) vs ${b.title} (${formatInrServer(b.priceInr)}, ★ ${b.rating.rate.toFixed(1)}, ${
      b.inStock ? `${b.stockCount} in stock` : 'Out of stock'
    }): ` +
    `${cheaper.title} costs ${formatInrServer(priceDiff)} less, and ${higherRated.title} has the higher rating (★ ${higherRated.rating.rate.toFixed(1)}).`
  );
}

function buildLocalChatFallback(
  analyzed: AnalyzedQuery,
  _products: ServerProduct[],
  assistantMode: 'catalog_fallback' | 'direct_catalog' = 'catalog_fallback'
) {
  const exact = analyzed.exactMatches.slice(0, 4);
  const similar = analyzed.similarMatches.slice(0, 4);
  const displayProducts = exact.length > 0 ? exact : similar;

  const summarizeItem = (p: ServerProduct) =>
    `${p.title} (${formatInrServer(p.priceInr)}, ★ ${p.rating.rate.toFixed(1)}, ${
      p.inStock ? `${p.stockCount} in stock` : 'Out of stock'
    })`;

  const carriedNote =
    analyzed.carriedContextSummary.length > 0
      ? ` (keeping your filter: ${analyzed.carriedContextSummary.join(', ')})`
      : '';

  let reply: string;

  if (analyzed.isGreeting) {
    reply =
      "Hi! I'm JR, your shopping assistant at TARZOSPHERE. Ask me for any product, category, brand, budget in ₹, 4+ ratings, live stock, or product comparisons — I search our live catalog directly.";
  } else if (analyzed.isCompareIntent && exact.length >= 2) {
    reply = buildComparisonText(exact.slice(0, 2));
  } else if (exact.length > 0) {
    const outOfStockCount = exact.filter((p) => !p.inStock).length;
    const stockNote =
      outOfStockCount > 0 ? ` Note: ${outOfStockCount} item(s) are currently out of stock.` : '';
    reply = `Here are ${exact.length === 1 ? 'the live match' : `the top ${exact.length} live matches`} for "${analyzed.correctedQuery}"${carriedNote}: ${exact
      .slice(0, 3)
      .map(summarizeItem)
      .join('; ')}.${stockNote}`;
  } else if (similar.length > 0) {
    const constraintBits: string[] = [];
    if (analyzed.maxPriceInr !== null) constraintBits.push(`under ${formatInrServer(analyzed.maxPriceInr)}`);
    if (analyzed.minPriceInr !== null) constraintBits.push(`above ${formatInrServer(analyzed.minPriceInr)}`);
    if (analyzed.minRating !== null) constraintBits.push(`with ${analyzed.minRating}+ rating`);
    if (analyzed.detectedBrands.length > 0) constraintBits.push(`from ${analyzed.detectedBrands.join(', ')}`);
    const constraintText = constraintBits.length > 0 ? ` ${constraintBits.join(' ')}` : '';
    reply = `I couldn't find an exact match for "${analyzed.correctedQuery}"${constraintText}${carriedNote} in our live catalog. Here are the closest real in-stock options instead: ${similar
      .slice(0, 3)
      .map(summarizeItem)
      .join('; ')}.`;
  } else {
    reply = `I searched our entire live catalog for "${analyzed.correctedQuery}"${carriedNote}, but we don't currently have a matching product available. Try searching by category (like laptops, smartphones, groceries, or fragrances) or adjust your budget/rating filter.`;
  }

  return {
    reply,
    originalQuery: analyzed.originalQuery,
    correctedQuery: analyzed.correctedQuery,
    wasCorrected: analyzed.wasCorrected,
    corrections: analyzed.corrections,
    matchType: analyzed.matchType,
    activeFilters: analyzed.activeFilters,
    assistantMode,
    recommendedProductIds: displayProducts.map((p) => String(p.id)),
    recommendedProducts: displayProducts,
    followUpSuggestions: buildFollowUpSuggestions(analyzed),
  };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets to enable AI features.'
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function safeJsonParse<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return fallback;
  }
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

/**
 * 1. JR AI Shopping Assistant — conversation-aware, compact grounded prompt, strict timeouts & safe live-catalog fallback.
 */
export async function runShoppingAssistant({
  message,
  history,
  products,
}: {
  message: string;
  history: ChatMessage[];
  products: ServerProduct[];
}) {
  const analyzed = analyzeConversationQuery(message, history, products);

  // Instant response for pure greetings (zero latency, zero quota burn)
  if (analyzed.isGreeting) {
    return buildLocalChatFallback(analyzed, products, 'direct_catalog');
  }

  // Instant grounded policy response for refund/return/delivery/tracking/payment/warranty questions
  if (analyzed.supportIntent) {
    const policyMap: Record<
      NonNullable<AnalyzedQuery['supportIntent']>,
      {
        reply: string;
        actionLinks: Array<{ label: string; to: string }>;
        followUpSuggestions: string[];
      }
    > = {
      refund_return: {
        reply:
          'To apply for a refund or return on TARZOSPHERE AI: (1) Open My Orders and note your order ID. (2) Visit Contact Support with your order ID and reason (damaged, wrong item, or return). Eligible orders qualify under our 30-day return window.',
        actionLinks: [
          { label: 'My Orders', to: '/orders' },
          { label: 'Contact Support', to: '/contact' },
        ],
        followUpSuggestions: ['Track my order', 'What is the free delivery limit?', 'Payment methods available'],
      },
      delivery_shipping: {
        reply:
          'Standard delivery is FREE on all orders above ₹2,000. For orders below ₹2,000, a flat ₹30 delivery charge applies. Track live updates anytime from the Track Order page.',
        actionLinks: [
          { label: 'View Cart', to: '/cart' },
          { label: 'Track Order', to: '/track-order' },
        ],
        followUpSuggestions: ['How to apply for refund', 'Payment methods available', 'I need mobile under 20000'],
      },
      order_tracking: {
        reply:
          'You can check live fulfillment status (Placed → Confirmed → Shipped → Delivered) anytime on the Track Order page or inside My Orders.',
        actionLinks: [
          { label: 'Track Order', to: '/track-order' },
          { label: 'My Orders', to: '/orders' },
        ],
        followUpSuggestions: ['How to apply for refund', 'What is the free delivery limit?', 'Contact support'],
      },
      payment_info: {
        reply:
          'TARZOSPHERE AI supports UPI (GPay, PhonePe, Paytm), Credit & Debit Cards, Net Banking, and Wallets via secure Razorpay Checkout, plus Cash on Delivery (COD).',
        actionLinks: [
          { label: 'Go to Cart', to: '/cart' },
          { label: 'Browse Products', to: '/products' },
        ],
        followUpSuggestions: ['What is the free delivery limit?', 'How to apply for refund', 'Track my order'],
      },
      warranty_support: {
        reply:
          'Every eligible order includes our 30-day return window, and product-specific warranty details appear on each product page. For help with an order or claim, contact support with your order ID.',
        actionLinks: [
          { label: 'Contact Support', to: '/contact' },
          { label: 'My Orders', to: '/orders' },
        ],
        followUpSuggestions: ['How to apply for refund', 'Track my order', 'What is the free delivery limit?'],
      },
    };
    const entry = policyMap[analyzed.supportIntent];
    return {
      reply: entry.reply,
      originalQuery: analyzed.originalQuery,
      correctedQuery: analyzed.originalQuery,
      wasCorrected: false,
      corrections: [],
      matchType: 'exact' as const,
      supportIntent: analyzed.supportIntent,
      actionLinks: entry.actionLinks,
      activeFilters: analyzed.activeFilters,
      assistantMode: 'direct_catalog' as const,
      recommendedProductIds: [],
      recommendedProducts: [],
      followUpSuggestions: entry.followUpSuggestions,
    };
  }

  // If query is genuinely absent from the entire live catalog, reply honestly & fast without risking hallucination
  if (analyzed.matchType === 'none') {
    return buildLocalChatFallback(analyzed, products, 'direct_catalog');
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch (err) {
    console.warn('[AI] Chat falling back due to missing Gemini config.');
    throw err;
  }

  const promptSlice = buildPromptCatalogSlice(analyzed, products);
  const validIds = new Set(promptSlice.map((p) => String(p.id)));
  const compactSliceJson = JSON.stringify(promptSlice.map(compactProductForPrompt));
  const availableCategories = Array.from(new Set(products.map((p) => p.category)));

  const verifiedFacts = {
    originalQuery: analyzed.originalQuery,
    correctedQuery: analyzed.correctedQuery,
    wasCorrected: analyzed.wasCorrected,
    carriedContext: analyzed.carriedContextSummary,
    activeFilters: analyzed.activeFilters,
    isCompareIntent: analyzed.isCompareIntent,
    matchType: analyzed.matchType,
    exactMatchCount: analyzed.exactMatches.length,
    similarMatchCount: analyzed.similarMatches.length,
    exactMatchIds: analyzed.exactMatches.slice(0, 6).map((p) => String(p.id)),
    similarMatchIds: analyzed.similarMatches.slice(0, 4).map((p) => String(p.id)),
    totalCatalogProducts: products.length,
    availableCategories,
  };

  const conversationContext = history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Customer' : 'JR'}: ${m.content.slice(0, 320)}`)
    .join('\n');

  const systemInstruction = `You are JR, the AI shopping assistant for TARZOSPHERE.

ACCURACY RULES:
1. Trust VERIFIED_QUERY_FACTS and CANDIDATE_PRODUCTS strictly — they come straight from the live database.
2. NEVER invent products, IDs, brands, prices, specs, ratings, discounts, or stock counts.
3. Every price must be quoted in INR (₹) using the exact "priceInr" integer (e.g. ₹12,599).
4. Mention exact "rating" and "stockCount"; clearly mark out-of-stock products.
5. If matchType is "similar", explicitly state that no exact match met every filter and present the closest real options honestly.
6. If isCompareIntent is true, compare the top 2 products concisely by price (₹), rating, brand, and stock.
7. Keep replies concise and friendly (2–4 short sentences). Return ONLY valid JSON matching the schema.

VERIFIED_QUERY_FACTS:
${JSON.stringify(verifiedFacts)}

CANDIDATE_PRODUCTS:
${compactSliceJson}`;

  const prompt = `${
    conversationContext ? `Recent conversation:\n${conversationContext}\n\n` : ''
  }Customer message: ${analyzed.originalQuery}${
    analyzed.wasCorrected ? `\nCorrected query: ${analyzed.correctedQuery}` : ''
  }`;

  let interactionOutputText: string | undefined;
  try {
    const interaction = await createInteractionWithFallback(ai, {
      system_instruction: systemInstruction,
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reply: {
              type: 'string',
              description: 'Accurate concise answer grounded strictly in CANDIDATE_PRODUCTS.',
            },
            recommendedProductIds: {
              type: 'array',
              items: { type: 'string' },
              description: 'Up to 4 exact product IDs from CANDIDATE_PRODUCTS.',
            },
            followUpSuggestions: {
              type: 'array',
              items: { type: 'string' },
              description: 'Up to 3 short helpful follow-up shopping prompts.',
            },
          },
          required: ['reply', 'recommendedProductIds', 'followUpSuggestions'],
        },
      },
    });
    interactionOutputText = (interaction as { output_text?: string }).output_text;
  } catch (err) {
    if (isTransientAiError(err)) {
      console.warn('[AI] Chat transient failure — serving verified live-catalog fallback.');
      return buildLocalChatFallback(analyzed, products, 'catalog_fallback');
    }
    throw err;
  }

  const parsed = safeJsonParse<{
    reply: string;
    recommendedProductIds: string[];
    followUpSuggestions: string[];
  }>(interactionOutputText, {
    reply: '',
    recommendedProductIds: [],
    followUpSuggestions: [],
  });

  if (!parsed.reply || !parsed.reply.trim()) {
    return buildLocalChatFallback(analyzed, products, 'catalog_fallback');
  }

  // Strictly validate recommended IDs against real candidate products
  let safeIds = (parsed.recommendedProductIds || [])
    .map((id) => String(id))
    .filter((id) => validIds.has(id))
    .slice(0, 4);

  if (safeIds.length === 0) {
    const fallbackPool =
      analyzed.exactMatches.length > 0 ? analyzed.exactMatches : analyzed.similarMatches;
    safeIds = fallbackPool.slice(0, 4).map((p) => String(p.id));
  }

  const recommendedProducts = safeIds
    .map((id) => products.find((p) => String(p.id) === id))
    .filter((p): p is ServerProduct => Boolean(p));

  return {
    reply: parsed.reply.trim(),
    originalQuery: analyzed.originalQuery,
    correctedQuery: analyzed.correctedQuery,
    wasCorrected: analyzed.wasCorrected,
    corrections: analyzed.corrections,
    matchType: analyzed.matchType,
    activeFilters: analyzed.activeFilters,
    assistantMode: 'gemini_ai' as const,
    recommendedProductIds: safeIds,
    recommendedProducts,
    followUpSuggestions:
      Array.isArray(parsed.followUpSuggestions) && parsed.followUpSuggestions.length > 0
        ? parsed.followUpSuggestions.map((q) => String(q).slice(0, 80)).slice(0, 3)
        : buildFollowUpSuggestions(analyzed),
  };
}

/**
 * 2. AI Smart Search — hybrid auto-correct + deterministic filter + Gemini semantic ranking with safe fallback.
 */
export async function runAiSmartSearch({
  query,
  products,
}: {
  query: string;
  products: ServerProduct[];
}) {
  const analyzed = analyzeCatalogQuery(query, products);
  const candidatePool =
    analyzed.exactMatches.length > 0
      ? analyzed.exactMatches.slice(0, 24)
      : analyzed.similarMatches.slice(0, 12);
  const candidateIds = candidatePool.map((p) => String(p.id));
  const validIds = new Set(products.map((p) => String(p.id)));
  const categories = Array.from(new Set(products.map((p) => p.category)));

  const buildFallbackSearch = () => ({
    originalQuery: analyzed.originalQuery,
    correctedQuery: analyzed.correctedQuery,
    wasCorrected: analyzed.wasCorrected,
    corrections: analyzed.corrections,
    summary:
      analyzed.exactMatches.length > 0
        ? analyzed.wasCorrected
          ? `Showing ${analyzed.exactMatches.length} live matches for "${analyzed.correctedQuery}" (corrected from "${analyzed.originalQuery}").`
          : `Showing ${analyzed.exactMatches.length} live catalog matches for "${analyzed.correctedQuery}".`
        : `No exact matches found for "${analyzed.correctedQuery}".`,
    category: analyzed.detectedCategories[0] || 'all',
    minPriceInr: analyzed.minPriceInr,
    maxPriceInr: analyzed.maxPriceInr,
    minRating: analyzed.minRating,
    keywords: analyzed.keywords.slice(0, 8),
    sortBy: analyzed.sortIntent,
    matchedProductIds: analyzed.exactMatches.map((p) => String(p.id)),
  });

  if (analyzed.exactMatches.length === 0) {
    return buildFallbackSearch();
  }

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch (err) {
    throw err;
  }

  const compactCandidates = JSON.stringify(candidatePool.map(compactProductForPrompt));
  const systemInstruction = `You are a search ranking assistant for TARZOSPHERE.
Order the genuinely matching product IDs from CANDIDATE_PRODUCTS best-match first.
Never invent product IDs or prices. Available categories: ${JSON.stringify(categories)}.
Write a crisp 1-sentence summary mentioning any correction, brand, rating, or budget filter.

HINTS:
${JSON.stringify({
  originalQuery: analyzed.originalQuery,
  correctedQuery: analyzed.correctedQuery,
  activeFilters: analyzed.activeFilters,
  preMatchedIds: candidateIds,
})}

CANDIDATE_PRODUCTS:
${compactCandidates}`;

  let interactionOutputText: string | undefined;
  try {
    const interaction = await createInteractionWithFallback(ai, {
      system_instruction: systemInstruction,
      input: `Query: "${analyzed.originalQuery}"`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            category: { type: 'string' },
            sortBy: {
              type: 'string',
              enum: ['default', 'price-asc', 'price-desc', 'rating-desc'],
            },
            matchedProductIds: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['summary', 'category', 'sortBy', 'matchedProductIds'],
        },
      },
    });
    interactionOutputText = (interaction as { output_text?: string }).output_text;
  } catch (err) {
    if (isTransientAiError(err)) {
      console.warn('[AI] Smart search transient failure — serving verified live-catalog results.');
      return buildFallbackSearch();
    }
    throw err;
  }

  const parsed = safeJsonParse<{
    summary: string;
    category: string;
    sortBy: 'default' | 'price-asc' | 'price-desc' | 'rating-desc';
    matchedProductIds: string[];
  }>(interactionOutputText, {
    summary: '',
    category: analyzed.detectedCategories[0] || 'all',
    sortBy: analyzed.sortIntent,
    matchedProductIds: candidateIds,
  });

  const mergedUniqueIds: string[] = [];
  const seen = new Set<string>();
  for (const rawId of [...(parsed.matchedProductIds || []), ...candidateIds]) {
    const id = String(rawId);
    if (seen.has(id) || !validIds.has(id)) continue;
    const item = products.find((p) => String(p.id) === id);
    if (!item) continue;
    if (analyzed.minPriceInr !== null && item.priceInr < analyzed.minPriceInr) continue;
    if (analyzed.maxPriceInr !== null && item.priceInr > analyzed.maxPriceInr) continue;
    if (analyzed.minRating !== null && item.rating.rate < analyzed.minRating) continue;
    if (analyzed.inStockOnly && !item.inStock) continue;
    seen.add(id);
    mergedUniqueIds.push(id);
  }

  return {
    originalQuery: analyzed.originalQuery,
    correctedQuery: analyzed.correctedQuery,
    wasCorrected: analyzed.wasCorrected,
    corrections: analyzed.corrections,
    summary:
      parsed.summary?.trim() ||
      `Matched ${mergedUniqueIds.length} products for "${analyzed.correctedQuery}".`,
    category: parsed.category || analyzed.detectedCategories[0] || 'all',
    minPriceInr: analyzed.minPriceInr,
    maxPriceInr: analyzed.maxPriceInr,
    minRating: analyzed.minRating,
    keywords: analyzed.keywords.slice(0, 8),
    sortBy:
      parsed.sortBy && parsed.sortBy !== 'default' ? parsed.sortBy : analyzed.sortIntent,
    matchedProductIds: mergedUniqueIds,
  };
}

function computePercentages(counts: { positive: number; neutral: number; negative: number }) {
  const total = counts.positive + counts.neutral + counts.negative;
  if (total <= 0) {
    return { positive: 0, neutral: 0, negative: 0 };
  }

  const keys: Array<'positive' | 'neutral' | 'negative'> = ['positive', 'neutral', 'negative'];
  const raw = keys.map((key) => {
    const exact = (counts[key] / total) * 100;
    return {
      key,
      floor: Math.floor(exact),
      remainder: exact - Math.floor(exact),
    };
  });

  let remaining = 100 - raw.reduce((sum, item) => sum + item.floor, 0);
  raw
    .slice()
    .sort((a, b) => b.remainder - a.remainder)
    .forEach((item) => {
      if (remaining > 0) {
        item.floor += 1;
        remaining -= 1;
      }
    });

  const result = { positive: 0, neutral: 0, negative: 0 };
  raw.forEach((item) => {
    result[item.key] = item.floor;
  });
  return result;
}

function deriveOverallSentiment(counts: { positive: number; neutral: number; negative: number }) {
  const total = counts.positive + counts.neutral + counts.negative;
  if (total === 0) return 'No Reviews Yet';
  const posRatio = counts.positive / total;
  const negRatio = counts.negative / total;
  if (posRatio >= 0.85 && negRatio === 0) return 'Positive';
  if (posRatio >= 0.6) return 'Mostly Positive';
  if (negRatio >= 0.85 && posRatio === 0) return 'Negative';
  if (negRatio >= 0.6) return 'Mostly Negative';
  return 'Mixed';
}

/**
 * 3. AI Review Analyzer — summarizes genuine customer reviews with verified sentiment breakdown.
 */
export async function runReviewAnalyzer({
  productTitle,
  reviews,
}: {
  productTitle: string;
  reviews: Array<{ rating: number; comment: string; userName?: string }>;
}) {
  if (!reviews || reviews.length === 0) {
    return {
      reviewCount: 0,
      analyzedCount: 0,
      averageRating: 0,
      overallSentiment: 'No Reviews Yet',
      sentimentCounts: { positive: 0, neutral: 0, negative: 0 },
      sentimentPercentages: { positive: 0, neutral: 0, negative: 0 },
      summary:
        'No customer reviews have been submitted for this product yet. Be the first to share your experience.',
      keyTakeaway: '',
      pros: [],
      cons: [],
    };
  }

  const analyzedReviews = reviews.slice(0, 50);
  const expectedCount = analyzedReviews.length;
  const averageRating = Number(
    (
      reviews.reduce((sum, r) => sum + Math.max(0, Math.min(5, Number(r.rating) || 0)), 0) /
      reviews.length
    ).toFixed(1)
  );

  const ratingFallbackCounts = {
    positive: analyzedReviews.filter((r) => Number(r.rating) >= 4).length,
    neutral: analyzedReviews.filter((r) => Number(r.rating) === 3).length,
    negative: analyzedReviews.filter((r) => Number(r.rating) <= 2).length,
  };

  const ai = getGeminiClient();
  const formattedReviews = analyzedReviews
    .map(
      (r, i) =>
        `Review ${i + 1} (${r.rating}/5 stars): ${String(r.comment || '').trim().slice(0, 600)}`
    )
    .join('\n');

  const systemInstruction = `You are a review analyst for TARZOSPHERE.
Analyze ONLY the actual customer reviews provided for "${productTitle}".
STRICT RULES:
- Classify each review into positive (4–5 stars or clearly favorable), neutral (3 stars or mixed), or negative (1–2 stars or clearly unfavorable).
- sentimentCounts.positive + neutral + negative must equal the exact number of reviews provided (${expectedCount}).
- Never fabricate complaints, praises, features, or ratings that are not supported by the provided reviews.
- Write a crisp 2-3 sentence summary, a 1-sentence keyTakeaway verdict, and concise pros and cons arrays (up to 4 short bullet points each).`;

  let interactionOutputText: string | undefined;
  let usedTransientFallback = false;
  try {
    const interaction = await createInteractionWithFallback(ai, {
      system_instruction: systemInstruction,
      input: formattedReviews,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            overallSentiment: {
              type: 'string',
              enum: ['Positive', 'Mostly Positive', 'Mixed', 'Mostly Negative', 'Negative'],
            },
            sentimentCounts: {
              type: 'object',
              properties: {
                positive: { type: 'integer' },
                neutral: { type: 'integer' },
                negative: { type: 'integer' },
              },
              required: ['positive', 'neutral', 'negative'],
            },
            summary: { type: 'string' },
            keyTakeaway: { type: 'string' },
            pros: { type: 'array', items: { type: 'string' } },
            cons: { type: 'array', items: { type: 'string' } },
          },
          required: ['overallSentiment', 'sentimentCounts', 'summary', 'keyTakeaway', 'pros', 'cons'],
        },
      },
    });
    interactionOutputText = (interaction as { output_text?: string }).output_text;
  } catch (err) {
    if (!isTransientAiError(err)) {
      throw err;
    }
    usedTransientFallback = true;
  }

  const parsed = safeJsonParse<{
    overallSentiment: string;
    sentimentCounts: { positive: number; neutral: number; negative: number };
    summary: string;
    keyTakeaway?: string;
    pros: string[];
    cons: string[];
  }>(interactionOutputText, {
    overallSentiment: deriveOverallSentiment(ratingFallbackCounts),
    sentimentCounts: ratingFallbackCounts,
    summary: usedTransientFallback
      ? `Sentiment breakdown calculated directly from ${expectedCount} verified customer rating${expectedCount === 1 ? '' : 's'} (average ${averageRating}/5). Detailed AI summary is temporarily busy; please retry shortly.`
      : 'Customer feedback analyzed based on submitted reviews and ratings.',
    keyTakeaway: usedTransientFallback
      ? `Overall customer rating is ${deriveOverallSentiment(ratingFallbackCounts).toLowerCase()} at ${averageRating}/5 across ${expectedCount} review${expectedCount === 1 ? '' : 's'}.`
      : '',
    pros: [],
    cons: [],
  });

  const rawPos = Math.max(0, Math.round(Number(parsed.sentimentCounts?.positive) || 0));
  const rawNeu = Math.max(0, Math.round(Number(parsed.sentimentCounts?.neutral) || 0));
  const rawNeg = Math.max(0, Math.round(Number(parsed.sentimentCounts?.negative) || 0));
  const rawSum = rawPos + rawNeu + rawNeg;

  const sentimentCounts =
    rawSum === expectedCount
      ? { positive: rawPos, neutral: rawNeu, negative: rawNeg }
      : ratingFallbackCounts;

  const sentimentPercentages = computePercentages(sentimentCounts);
  const allowedVerdicts = new Set([
    'Positive',
    'Mostly Positive',
    'Mixed',
    'Mostly Negative',
    'Negative',
  ]);
  const overallSentiment =
    parsed.overallSentiment && allowedVerdicts.has(parsed.overallSentiment)
      ? parsed.overallSentiment
      : deriveOverallSentiment(sentimentCounts);

  return {
    reviewCount: reviews.length,
    analyzedCount: expectedCount,
    averageRating,
    overallSentiment,
    sentimentCounts,
    sentimentPercentages,
    summary: String(parsed.summary || '').trim(),
    keyTakeaway: String(parsed.keyTakeaway || '').trim(),
    pros: (parsed.pros || []).map((item) => String(item).trim()).filter(Boolean).slice(0, 4),
    cons: (parsed.cons || []).map((item) => String(item).trim()).filter(Boolean).slice(0, 4),
  };
}

/**
 * 4. AI Product Description Generator (Admin only) — generates description, highlights & SEO title.
 */
export async function runDescriptionGenerator({
  productName,
  category,
  specifications,
}: {
  productName: string;
  category: string;
  specifications: string;
}) {
  const ai = getGeminiClient();

  const systemInstruction = `You are a senior e-commerce copywriter for TARZOSPHERE.
Generate clear, trustworthy, conversion-ready product copy based ONLY on the product name, category, and specifications provided by the store administrator.
Do not invent unstated warranties, certifications, or discounts.`;

  const interaction = (await createInteractionWithFallback(
    ai,
    {
      system_instruction: systemInstruction,
      input: `Product Name: ${productName}\nCategory: ${category}\nSpecifications / Key Details: ${specifications}`,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            seoTitle: {
              type: 'string',
              description: 'Concise SEO-friendly title under 65 characters.',
            },
            description: {
              type: 'string',
              description: 'Clean 2–3 sentence e-commerce product description.',
            },
            highlights: {
              type: 'array',
              items: { type: 'string' },
              description: '4 concise feature highlight bullets.',
            },
            tags: {
              type: 'array',
              items: { type: 'string' },
              description: 'Up to 5 short lowercase search keywords.',
            },
          },
          required: ['seoTitle', 'description', 'highlights', 'tags'],
        },
      },
    },
    14_000
  )) as { output_text?: string };

  const parsed = safeJsonParse<{
    seoTitle: string;
    description: string;
    highlights: string[];
    tags: string[];
  }>(interaction.output_text, {
    seoTitle: productName.slice(0, 65),
    description: interaction.output_text || '',
    highlights: [],
    tags: [],
  });

  return {
    seoTitle: String(parsed.seoTitle || productName).slice(0, 75),
    description: String(parsed.description || '').slice(0, 1800),
    highlights: (parsed.highlights || []).map((h) => String(h).slice(0, 140)).slice(0, 5),
    tags: (parsed.tags || []).map((t) => String(t).slice(0, 40)).slice(0, 6),
  };
}

/**
 * 5. Smart Recommendation Engine — practical scoring using browsing history,
 *    wishlist, purchase history, and category/price affinity on real DB records.
 */
export function computeSmartRecommendations({
  products,
  currentProductId,
  browsingHistoryIds,
  wishlistIds,
  purchasedIds,
}: {
  products: ServerProduct[];
  currentProductId?: string;
  browsingHistoryIds: string[];
  wishlistIds: string[];
  purchasedIds: string[];
}) {
  const byId = new Map(products.map((p) => [String(p.id), p]));
  const currentProduct = currentProductId ? byId.get(String(currentProductId)) : undefined;

  const viewedSet = new Set(browsingHistoryIds.map(String));
  const wishlistSet = new Set(wishlistIds.map(String));
  const purchasedSet = new Set(purchasedIds.map(String));

  const categoryScore = new Map<string, number>();
  const addAffinity = (ids: Set<string>, weight: number) => {
    for (const id of ids) {
      const p = byId.get(id);
      if (!p) continue;
      categoryScore.set(p.category, (categoryScore.get(p.category) || 0) + weight);
    }
  };
  addAffinity(viewedSet, 1.5);
  addAffinity(wishlistSet, 2.5);
  addAffinity(purchasedSet, 3.0);

  const personalized = products
    .filter((p) => {
      const id = String(p.id);
      if (currentProductId && id === String(currentProductId)) return false;
      if (purchasedSet.has(id)) return false;
      return true;
    })
    .map((p) => {
      const id = String(p.id);
      const affinity = categoryScore.get(p.category) || 0;
      const quality = p.rating.rate * 0.6 + Math.min(p.rating.count, 300) * 0.005;
      const slightBoost = wishlistSet.has(id) ? 1.2 : viewedSet.has(id) ? 0.4 : 0;
      return { product: p, score: affinity + quality + slightBoost };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((entry) => entry.product.id);

  const similar = currentProduct
    ? products
        .filter(
          (p) =>
            String(p.id) !== String(currentProduct.id) &&
            p.category === currentProduct.category
        )
        .map((p) => {
          const priceDiffRatio =
            Math.abs(p.priceInr - currentProduct.priceInr) /
            Math.max(1, currentProduct.priceInr);
          return { product: p, score: p.rating.rate - priceDiffRatio * 0.8 };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 4)
        .map((entry) => entry.product.id)
    : [];

  const complementaryMap: Record<string, string[]> = {
    smartphones: ['mobile-accessories', 'laptops', 'mens-watches'],
    laptops: ['mobile-accessories', 'tablets', 'smartphones'],
    tablets: ['mobile-accessories', 'laptops', 'smartphones'],
    beauty: ['skin-care', 'fragrances', 'womens-bags'],
    'skin-care': ['beauty', 'fragrances'],
    fragrances: ['beauty', 'mens-watches', 'womens-watches', 'sunglasses'],
    'mens-shirts': ['mens-shoes', 'mens-watches', 'sunglasses'],
    'mens-shoes': ['mens-shirts', 'mens-watches', 'sports-accessories'],
    'womens-dresses': ['womens-shoes', 'womens-bags', 'womens-jewellery'],
    'womens-shoes': ['womens-dresses', 'womens-bags', 'sunglasses'],
    furniture: ['home-decoration', 'kitchen-accessories'],
    'home-decoration': ['furniture', 'kitchen-accessories'],
    'kitchen-accessories': ['groceries', 'home-decoration'],
    groceries: ['kitchen-accessories'],
  };

  const targetCategories = currentProduct
    ? complementaryMap[currentProduct.category] ||
      Array.from(new Set(products.map((p) => p.category))).filter(
        (c) => c !== currentProduct.category
      )
    : [];

  const frequentlyBoughtTogether = currentProduct
    ? products
        .filter(
          (p) =>
            String(p.id) !== String(currentProduct.id) &&
            targetCategories.includes(p.category)
        )
        .sort((a, b) => {
          const scoreA = a.rating.rate * 10 + Math.min(a.rating.count, 400) * 0.03;
          const scoreB = b.rating.rate * 10 + Math.min(b.rating.count, 400) * 0.03;
          return scoreB - scoreA;
        })
        .slice(0, 3)
        .map((p) => p.id)
    : [];

  const hasUserSignals =
    viewedSet.size > 0 || wishlistSet.size > 0 || purchasedSet.size > 0;

  return {
    personalizedIds: personalized.map(String),
    similarIds: similar.map(String),
    frequentlyBoughtTogetherIds: frequentlyBoughtTogether.map(String),
    reason: hasUserSignals
      ? 'Personalized using your browsing history, wishlist, and order history.'
      : 'Top-rated picks curated from our live catalog.',
  };
}
