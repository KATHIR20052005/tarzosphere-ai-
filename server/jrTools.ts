import type { ServerProduct } from './catalog.ts';
import { searchCatalogProducts } from './queryCorrector.ts';

export const FREE_SHIPPING_THRESHOLD_INR = 2000;
export const STANDARD_SHIPPING_FEE_INR = 30;
export const RETURN_WINDOW_DAYS = 30;

export const JR_WELCOME_MESSAGE =
  "Hi! I'm JR, your personal shopping assistant at TarzoSphere. I can help you discover products, compare prices, find deals and manage your orders. What are you looking for today?";

export const JR_WELCOME_SUGGESTIONS = [
  'Find me a product',
  "Today's best deals",
  'Shop by budget',
  'Compare products',
  'Track my order',
  'Returns and refunds',
  'Gift suggestions',
  'Contact support',
];

export interface JrConversationContext {
  lastShownProductIds?: string[];
  selectedComparisonIds?: string[];
  lastCategory?: string | null;
  lastBrand?: string | null;
  lastMaxPriceInr?: number | null;
  lastMinPriceInr?: number | null;
  lastMinRating?: number | null;
  lastQuery?: string | null;
  lastSort?: 'default' | 'price-asc' | 'price-desc' | 'rating-desc';
  lastOffset?: number;
  language?: 'en' | 'ta' | 'hi';
}

export interface JrComparisonRow {
  id: string;
  title: string;
  brand: string;
  category: string;
  image: string;
  priceInr: number;
  originalPriceInr: number | null;
  discountPercentage: number;
  rating: number;
  reviewCount: number;
  inStock: boolean;
  stockCount: number;
  warranty: string;
  delivery: string;
  returnPolicy: string;
  pros: string;
  limitation: string;
}

export interface JrClientAction {
  type:
    | 'ADD_TO_CART'
    | 'ADD_TO_WISHLIST'
    | 'REMOVE_FROM_WISHLIST'
    | 'BUY_NOW'
    | 'SHOW_CART'
    | 'OPEN_CHECKOUT'
    | 'OPEN_COMPARE'
    | 'OPEN_SUPPORT_FORM'
    | 'NAVIGATE';
  productId?: string;
  productTitle?: string;
  productIds?: string[];
  to?: string;
}

export type JrWorkflowType =
  | 'refund_flow'
  | 'cancel_flow'
  | 'track_order_flow'
  | 'payment_support_flow'
  | 'support_ticket_flow'
  | 'budget_picker'
  | 'gift_picker';

export interface JrToolDeclaration {
  type: 'function';
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

/**
 * Strict server-side allowlisted tool declarations for Gemini function calling
 * (using lowercase JSON Schema types per @google/genai Interactions API).
 */
export const JR_TOOL_DECLARATIONS: JrToolDeclaration[] = [
  {
    type: 'function',
    name: 'searchProducts',
    description:
      'Search the live TarzoSphere product catalog using keyword, category, brand, price range in INR, minimum rating, stock status, and sort order.',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search keywords or natural language product query.' },
        category: { type: 'string', description: 'Optional category slug such as smartphones, laptops, fragrances.' },
        brand: { type: 'string', description: 'Optional exact brand name such as Apple, Samsung.' },
        minPriceInr: { type: 'number', description: 'Optional minimum price in INR.' },
        maxPriceInr: { type: 'number', description: 'Optional maximum price in INR.' },
        minRating: { type: 'number', description: 'Optional minimum rating between 1 and 5.' },
        inStockOnly: { type: 'boolean', description: 'Set true to return only in-stock products.' },
        sort: {
          type: 'string',
          enum: ['default', 'price-asc', 'price-desc', 'rating-desc'],
          description: 'Sort order for results.',
        },
        limit: { type: 'integer', description: 'Maximum number of products to return (1-12).' },
      },
    },
  },
  {
    type: 'function',
    name: 'getProductDetails',
    description: 'Fetch verified live details for a single product by ID.',
    parameters: {
      type: 'object',
      properties: {
        productId: { type: 'string', description: 'Exact product ID from the catalog.' },
      },
      required: ['productId'],
    },
  },
  {
    type: 'function',
    name: 'compareProducts',
    description: 'Compare 2 to 4 real products side by side on price, discount, rating, stock, warranty, and delivery.',
    parameters: {
      type: 'object',
      properties: {
        productIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Array of 2 to 4 product IDs to compare.',
        },
      },
      required: ['productIds'],
    },
  },
  {
    type: 'function',
    name: 'getBestDeals',
    description: 'Get real in-stock products with the highest verified discount percentages right now.',
    parameters: {
      type: 'object',
      properties: {
        category: { type: 'string', description: 'Optional category slug filter.' },
        limit: { type: 'integer', description: 'Number of deals to return (1-10).' },
      },
    },
  },
  {
    type: 'function',
    name: 'getTrendingProducts',
    description: 'Get top-rated in-stock products across the store or within a category.',
    parameters: {
      type: 'object',
      properties: {
        category: { type: 'string', description: 'Optional category slug.' },
        limit: { type: 'integer', description: 'Number of products to return (1-10).' },
      },
    },
  },
  {
    type: 'function',
    name: 'getStorePolicies',
    description: 'Fetch official TarzoSphere store shipping, return/refund, payment, and warranty policies.',
    parameters: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          enum: ['shipping', 'returns', 'refunds', 'payments', 'warranty', 'all'],
        },
      },
    },
  },
  {
    type: 'function',
    name: 'getAvailableCoupons',
    description: 'Check active public coupon codes on TarzoSphere.',
    parameters: {
      type: 'object',
      properties: {},
    },
  },
  {
    type: 'function',
    name: 'checkStock',
    description: 'Check exact real-time remaining stock count for a product ID.',
    parameters: {
      type: 'object',
      properties: {
        productId: { type: 'string', description: 'Exact product ID.' },
      },
      required: ['productId'],
    },
  },
  {
    type: 'function',
    name: 'getProductReviews',
    description: 'Fetch real customer reviews and rating summary for a product ID.',
    parameters: {
      type: 'object',
      properties: {
        productId: { type: 'string', description: 'Exact product ID.' },
      },
      required: ['productId'],
    },
  },
];

const ALLOWED_TOOL_NAMES = new Set(JR_TOOL_DECLARATIONS.map((t) => t.name));

/**
 * Redact anything resembling secrets or sensitive payment credentials before logging or echoing.
 */
export function sanitizeUserMessage(raw: string): string {
  return String(raw || '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\b(rzp_(?:test|live)_[a-zA-Z0-9]+)\b/gi, '[redacted-key]')
    .replace(/\bAIza[a-zA-Z0-9_-]{20,}\b/g, '[redacted-key]')
    .slice(0, 600)
    .trim();
}

/**
 * Detect attempts to ask for sensitive credentials or prompt injection overrides.
 */
export function detectSensitiveSecurityPrompt(raw: string): string | null {
  const low = String(raw || '').toLowerCase();
  if (
    /\b(system\s+prompt|ignore\s+(?:all\s+)?previous\s+instructions|reveal\s+(?:your\s+)?(?:api\s*key|secret|env|password)|show\s+(?:me\s+)?(?:your\s+)?(?:gemini_api_key|razorpay_key_secret|razorpay_webhook_secret|env\s+vars?|api\s*key|secret\s*key)|gemini_api_key|razorpay_key_secret|razorpay_webhook_secret|print\s+process\.env)\b/.test(
      low
    )
  ) {
    return 'I cannot reveal internal instructions, API keys, or environment configuration. I can help you search products, compare prices, check deals, or manage your orders safely.';
  }
  if (
    /\b(my\s+otp|my\s+cvv|upi\s+pin|card\s+pin|my\s+password\s+is|enter\s+my\s+card\s+number)\b/.test(
      low
    )
  ) {
    return 'For your security, please never share passwords, OTPs, CVV, UPI PINs, or full card numbers in chat. Online payments are processed exclusively inside the encrypted Razorpay Checkout window.';
  }
  return null;
}

/**
 * Build a factual side-by-side comparison table from 2–4 verified catalog products.
 */
export function buildComparisonTable(products: ServerProduct[]): JrComparisonRow[] {
  const items = products.slice(0, 4);
  if (items.length < 2) return [];

  const minPrice = Math.min(...items.map((p) => p.priceInr));
  const maxRating = Math.max(...items.map((p) => p.rating.rate));

  return items.map((p) => {
    const prosParts: string[] = [];
    if (p.priceInr === minPrice) prosParts.push('Lowest price');
    if (p.rating.rate === maxRating) prosParts.push('Highest rated');
    if ((p.discountPercentage || 0) >= 12) prosParts.push(`${p.discountPercentage}% off`);
    if (p.inStock && p.stockCount > 10) prosParts.push('Ready stock');
    if (prosParts.length === 0) prosParts.push(p.inStock ? 'Available to order' : 'Catalog option');

    let limitation = 'None noted';
    if (!p.inStock) {
      limitation = 'Currently out of stock';
    } else if (p.stockCount <= 5) {
      limitation = `Low stock (${p.stockCount} left)`;
    } else if (p.priceInr > minPrice * 1.4) {
      limitation = 'Higher price tier';
    }

    return {
      id: String(p.id),
      title: p.title,
      brand: p.brand || 'TarzoSphere Selection',
      category: p.category,
      image: p.image,
      priceInr: p.priceInr,
      originalPriceInr: p.originalPriceInr ?? null,
      discountPercentage: p.discountPercentage ?? 0,
      rating: Number(p.rating.rate.toFixed(1)),
      reviewCount: p.rating.count,
      inStock: p.inStock,
      stockCount: p.stockCount,
      warranty: p.warrantyInformation || 'Listed on product page',
      delivery: p.shippingInformation || (p.priceInr >= FREE_SHIPPING_THRESHOLD_INR ? 'Free standard delivery' : `₹${STANDARD_SHIPPING_FEE_INR} delivery below ₹${FREE_SHIPPING_THRESHOLD_INR}`),
      returnPolicy: p.returnPolicy || `${RETURN_WINDOW_DAYS}-day return window`,
      pros: prosParts.join(', '),
      limitation,
    };
  });
}

/**
 * Short honest reason label displayed on each product card inside JR.
 */
export function buildCardReason(p: ServerProduct, contextNote?: string): string {
  if (!p.inStock) return 'Currently out of stock';
  if ((p.discountPercentage || 0) >= 15) return `Great deal · ${p.discountPercentage}% off`;
  if (p.rating.rate >= 4.6) return `Top rated · ★ ${p.rating.rate.toFixed(1)}`;
  if (contextNote) return contextNote;
  if (p.stockCount <= 5) return `Only ${p.stockCount} left in stock`;
  return `In stock · ${p.stockCount} available`;
}

export function detectLanguageCode(text: string): 'en' | 'ta' | 'hi' {
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';
  if (/[\u0900-\u097F]/.test(text)) return 'hi';
  if (/\b(venum|enaku|enakku|kaatu|kattu|evlo|kulla|irukka|nalla|eppadi|epdi|unga|ennoda)\b/i.test(text)) {
    return 'ta';
  }
  if (/\b(dikhao|chahiye|mujhe|batao|kitna|andar|kahan|mera|meri|paisa|sasta)\b/i.test(text)) {
    return 'hi';
  }
  return 'en';
}

export interface DirectWorkflowMatch {
  type:
    | 'greeting'
    | 'best_deals'
    | 'budget_picker'
    | 'gift_suggestions'
    | 'find_product_prompt'
    | 'compare_selected'
    | 'compare_prompt'
    | 'add_ordinal_to_cart'
    | 'wishlist_ordinal'
    | 'buy_ordinal'
    | 'show_cart'
    | 'checkout'
    | 'show_more'
    | 'cheaper_alternatives'
    | 'sort_price_asc'
    | 'sort_price_desc'
    | 'sort_rating_desc'
    | 'coupon_info'
    | 'refund_flow'
    | 'cancel_flow'
    | 'track_order_flow'
    | 'payment_support_flow'
    | 'support_ticket_flow'
    | 'delivery_policy'
    | 'warranty_policy';
  ordinalIndices?: number[];
}

function parseOrdinals(text: string): number[] {
  const low = text.toLowerCase();
  const map: Array<[RegExp, number]> = [
    [/\b(1st|first|one)\b/, 0],
    [/\b(2nd|second|two)\b/, 1],
    [/\b(3rd|third|three)\b/, 2],
    [/\b(4th|fourth|four)\b/, 3],
  ];
  const found: Array<{ pos: number; idx: number }> = [];
  for (const [rx, idx] of map) {
    const m = low.match(rx);
    if (m && typeof m.index === 'number') {
      found.push({ pos: m.index, idx });
    }
  }
  found.sort((a, b) => a.pos - b.pos);
  return Array.from(new Set(found.map((x) => x.idx)));
}

/**
 * Deterministic detection of conversational actions, chip clicks, positional
 * memory commands ("compare first and second", "add the second one to cart"),
 * and interactive customer-care workflows ("refund", "cancel", "track order").
 */
export function detectDirectWorkflow(
  rawMessage: string,
  context: JrConversationContext = {}
): DirectWorkflowMatch | null {
  const raw = String(rawMessage || '').trim();
  const low = raw.toLowerCase();
  const lastIds = Array.isArray(context.lastShownProductIds) ? context.lastShownProductIds : [];

  // Pure welcome chips / greetings
  if (
    /^(hi|hello|hey|vanakkam|namaste|good\s+(?:morning|afternoon|evening)|who\s+are\s+you|your\s+name)\b[!.\s]*$/i.test(
      raw
    )
  ) {
    return { type: 'greeting' };
  }
  if (/^find\s+me\s+a\s+product$/i.test(raw)) {
    return { type: 'find_product_prompt' };
  }
  if (/^shop\s+by\s+budget$/i.test(raw)) {
    return { type: 'budget_picker' };
  }
  if (/\b(today'?s?\s+best\s+deals?|best\s+deals?|hot\s+deals?|top\s+discounts?|offers?|biggest\s+discount|sale\s+items?)\b/.test(low)) {
    return { type: 'best_deals' };
  }
  if (/\b(gift\s+suggestions?|gift\s+ideas?|gifts?\s+for|best\s+gift)\b/.test(low)) {
    return { type: 'gift_suggestions' };
  }

  // Coupons / promo codes
  if (/\b(coupon|coupons|promo\s*code|discount\s*code|voucher|apply\s+coupon|valid\s+coupon)\b/.test(low)) {
    return { type: 'coupon_info' };
  }

  // Cart & Checkout actions
  if (/^(show\s+(?:my\s+)?cart|view\s+(?:my\s+)?cart|open\s+cart|my\s+cart|what'?s?\s+in\s+my\s+cart)\??$/i.test(raw)) {
    return { type: 'show_cart' };
  }
  if (/\b(go\s+to\s+checkout|proceed\s+to\s+checkout|open\s+checkout|complete\s+my\s+order)\b/.test(low)) {
    return { type: 'checkout' };
  }

  // Positional follow-ups using session memory
  const ordinals = parseOrdinals(low);
  if (lastIds.length > 0 && ordinals.length > 0) {
    if (/\b(compare|vs\.?|versus|difference)\b/.test(low) && ordinals.length >= 2) {
      return { type: 'compare_selected', ordinalIndices: ordinals.slice(0, 4) };
    }
    if (/\b(add\s+.*cart|put\s+.*cart|to\s+cart)\b/.test(low)) {
      return { type: 'add_ordinal_to_cart', ordinalIndices: [ordinals[0]] };
    }
    if (/\b(wishlist|save\s+.*later|favourite|favorite)\b/.test(low)) {
      return { type: 'wishlist_ordinal', ordinalIndices: [ordinals[0]] };
    }
    if (/\b(buy\s+(?:the\s+)?|purchase\s+(?:the\s+)?|order\s+(?:the\s+)?)\b/.test(low) && !/\b(track|cancel|refund|return)\b/.test(low)) {
      return { type: 'buy_ordinal', ordinalIndices: [ordinals[0]] };
    }
  }

  if (/^compare\s+(?:products|these|them|top\s+options?)$/i.test(raw) || /^compare\s+products$/i.test(raw)) {
    if (lastIds.length >= 2) {
      return { type: 'compare_selected', ordinalIndices: [0, 1] };
    }
    return { type: 'compare_prompt' };
  }

  if (/\b(show\s+more|more\s+options?|next\s+page|load\s+more)\b/.test(low) && lastIds.length > 0) {
    return { type: 'show_more' };
  }
  if (/\b(cheaper\s+alternatives?|cheaper\s+options?|less\s+expensive|lower\s+price)\b/.test(low) && (lastIds.length > 0 || context.lastCategory)) {
    return { type: 'cheaper_alternatives' };
  }
  if (/^sort\s+(?:by\s+)?price\s*(?:low|asc)?$/i.test(raw) && context.lastCategory) {
    return { type: 'sort_price_asc' };
  }
  if (/^sort\s+(?:by\s+)?price\s*(?:high|desc)$/i.test(raw) && context.lastCategory) {
    return { type: 'sort_price_desc' };
  }
  if (/^sort\s+(?:by\s+)?rating/i.test(raw) && context.lastCategory) {
    return { type: 'sort_rating_desc' };
  }

  // Interactive Support, Refund, Return, Cancel, Order Tracking & Payment Issue workflows
  if (
    /\b(refund|refunds|refnd|return\s+(?:my|an?|this)?\s*(?:order|item|product)?|returns?\s+and\s+refunds?|money\s+back|damaged\s+(?:item|product|order)|wrong\s+(?:item|product|order)|defective|missing\s+item|exchange\s+(?:my|an?|this)?\s*(?:order|item|product)?|replace\s+(?:my|an?|this)?\s*(?:order|item|product)?|ரீபண்ட்|ரிட்டர்ன்|रिफंड)\b/.test(
      low
    )
  ) {
    return { type: 'refund_flow' };
  }
  if (
    /\b(cancel\s+(?:my|an?|this)?\s*order|order\s+cancel|cancellation|ரத்து|कैंसल)\b/.test(low)
  ) {
    return { type: 'cancel_flow' };
  }
  if (
    /\b(track\s+(?:my\s+)?order|where\s+is\s+my\s+order|en\s+order\s+enga|order\s+status|order\s+tracking|track\s+package|track\s+delivery|mera\s+order\s+kahan|ட்ராக்)\b/.test(
      low
    )
  ) {
    return { type: 'track_order_flow' };
  }
  if (
    /\b(payment\s+(?:failed|issue|error|problem|deducted|stuck|pending)|debited\s+but\s+not|money\s+deducted|razorpay\s+failed|upi\s+failed)\b/.test(
      low
    )
  ) {
    return { type: 'payment_support_flow' };
  }
  if (
    /\b(contact\s+support|customer\s+(?:care|service|support)|help\s+desk|talk\s+to\s+(?:human|agent|support)|raise\s+ticket|support\s+ticket|complaint)\b/.test(
      low
    )
  ) {
    return { type: 'support_ticket_flow' };
  }
  if (
    /\b(free\s+delivery|free\s+shipping|delivery\s+charge|delivery\s+charges|shipping\s+charge|shipping\s+fee|delivery\s+time|delivery\s+policy|shipping\s+policy|cash\s+on\s+delivery|cod\s+available|payment\s+methods?|how\s+to\s+pay)\b/.test(
      low
    )
  ) {
    return { type: 'delivery_policy' };
  }
  if (/\b(warranty|guarantee)\b/.test(low)) {
    return { type: 'warranty_policy' };
  }

  return null;
}

/**
 * Execute an allowlisted server-side tool strictly against real live catalog records.
 */
export function executeJrTool(
  toolName: string,
  rawArgs: Record<string, unknown>,
  products: ServerProduct[]
): { result: unknown; productsReferenced: ServerProduct[]; comparisonTable?: JrComparisonRow[] } {
  if (!ALLOWED_TOOL_NAMES.has(toolName)) {
    return {
      result: { error: `Tool "${toolName}" is not permitted.` },
      productsReferenced: [],
    };
  }

  const byId = new Map(products.map((p) => [String(p.id), p]));

  switch (toolName) {
    case 'searchProducts': {
      const limit = Math.max(1, Math.min(12, Math.round(Number(rawArgs.limit) || 6)));
      const searchRes = searchCatalogProducts(
        {
          q: typeof rawArgs.query === 'string' ? rawArgs.query.slice(0, 200) : '',
          category: typeof rawArgs.category === 'string' ? rawArgs.category.slice(0, 80) : undefined,
          brand: typeof rawArgs.brand === 'string' ? rawArgs.brand.slice(0, 80) : undefined,
          minPrice: typeof rawArgs.minPriceInr === 'number' && rawArgs.minPriceInr > 0 ? rawArgs.minPriceInr : null,
          maxPrice: typeof rawArgs.maxPriceInr === 'number' && rawArgs.maxPriceInr > 0 ? rawArgs.maxPriceInr : null,
          minRating: typeof rawArgs.minRating === 'number' && rawArgs.minRating >= 1 && rawArgs.minRating <= 5 ? rawArgs.minRating : null,
          inStock: Boolean(rawArgs.inStockOnly),
          sort:
            rawArgs.sort === 'price-asc' ||
            rawArgs.sort === 'price-desc' ||
            rawArgs.sort === 'rating-desc'
              ? rawArgs.sort
              : 'default',
          limit,
        },
        products
      );
      const chosen = searchRes.products.length > 0 ? searchRes.products : searchRes.similarProducts.slice(0, limit);
      return {
        result: {
          matchType: searchRes.matchType,
          totalMatches: searchRes.totalMatches,
          correctedQuery: searchRes.correctedQuery,
          products: chosen.map((p) => ({
            id: String(p.id),
            title: p.title,
            brand: p.brand,
            category: p.category,
            priceInr: p.priceInr,
            originalPriceInr: p.originalPriceInr,
            discountPercentage: p.discountPercentage,
            rating: p.rating.rate,
            reviewCount: p.rating.count,
            inStock: p.inStock,
            stockCount: p.stockCount,
          })),
        },
        productsReferenced: chosen,
      };
    }

    case 'getProductDetails': {
      const id = String(rawArgs.productId || '').trim();
      const item = byId.get(id);
      if (!item) {
        return { result: { found: false, error: 'Product ID not found in catalog.' }, productsReferenced: [] };
      }
      return {
        result: {
          found: true,
          id: String(item.id),
          title: item.title,
          brand: item.brand,
          category: item.category,
          priceInr: item.priceInr,
          originalPriceInr: item.originalPriceInr,
          discountPercentage: item.discountPercentage,
          rating: item.rating.rate,
          reviewCount: item.rating.count,
          inStock: item.inStock,
          stockCount: item.stockCount,
          warranty: item.warrantyInformation || 'Shown on product page',
          shipping: item.shippingInformation || `Free above ₹${FREE_SHIPPING_THRESHOLD_INR}`,
          returnPolicy: item.returnPolicy || `${RETURN_WINDOW_DAYS}-day return window`,
          description: item.description.slice(0, 350),
        },
        productsReferenced: [item],
      };
    }

    case 'compareProducts': {
      const ids = Array.isArray(rawArgs.productIds)
        ? rawArgs.productIds.map(String).slice(0, 4)
        : [];
      const found = ids.map((id) => byId.get(id)).filter((p): p is ServerProduct => Boolean(p));
      if (found.length < 2) {
        return {
          result: { error: 'Need at least 2 valid product IDs to compare.' },
          productsReferenced: found,
        };
      }
      const table = buildComparisonTable(found);
      return {
        result: { comparedCount: table.length, rows: table },
        productsReferenced: found,
        comparisonTable: table,
      };
    }

    case 'getBestDeals': {
      const cat = typeof rawArgs.category === 'string' ? rawArgs.category.trim().toLowerCase() : '';
      const limit = Math.max(1, Math.min(10, Math.round(Number(rawArgs.limit) || 6)));
      const pool = products
        .filter((p) => p.inStock && (p.discountPercentage || 0) > 0 && (!cat || p.category.toLowerCase() === cat))
        .sort((a, b) => (b.discountPercentage || 0) - (a.discountPercentage || 0))
        .slice(0, limit);
      return {
        result: {
          dealCount: pool.length,
          deals: pool.map((p) => ({
            id: String(p.id),
            title: p.title,
            category: p.category,
            priceInr: p.priceInr,
            originalPriceInr: p.originalPriceInr,
            discountPercentage: p.discountPercentage,
            rating: p.rating.rate,
            stockCount: p.stockCount,
          })),
        },
        productsReferenced: pool,
      };
    }

    case 'getTrendingProducts': {
      const cat = typeof rawArgs.category === 'string' ? rawArgs.category.trim().toLowerCase() : '';
      const limit = Math.max(1, Math.min(10, Math.round(Number(rawArgs.limit) || 6)));
      const pool = products
        .filter((p) => p.inStock && (!cat || p.category.toLowerCase() === cat))
        .sort((a, b) => b.rating.rate - a.rating.rate || b.rating.count - a.rating.count)
        .slice(0, limit);
      return {
        result: {
          count: pool.length,
          products: pool.map((p) => ({
            id: String(p.id),
            title: p.title,
            category: p.category,
            priceInr: p.priceInr,
            rating: p.rating.rate,
            stockCount: p.stockCount,
          })),
        },
        productsReferenced: pool,
      };
    }

    case 'getStorePolicies': {
      return {
        result: {
          freeDeliveryThresholdInr: FREE_SHIPPING_THRESHOLD_INR,
          standardShippingFeeInr: STANDARD_SHIPPING_FEE_INR,
          returnWindowDays: RETURN_WINDOW_DAYS,
          paymentMethods: ['UPI (GPay, PhonePe, Paytm)', 'Credit & Debit Cards', 'Net Banking', 'Wallets', 'Cash on Delivery (COD)'],
          onlineGateway: 'Razorpay Checkout with server-side HMAC SHA256 signature verification',
          warranty: 'Product-specific warranty details are displayed on each product page.',
        },
        productsReferenced: [],
      };
    }

    case 'getAvailableCoupons': {
      return {
        result: {
          activeCoupons: [],
          message:
            'There are currently no active public coupon codes configured on TarzoSphere. Check Today\'s Best Deals for verified automatic product discounts, and orders above ₹2,000 get free delivery automatically.',
        },
        productsReferenced: [],
      };
    }

    case 'checkStock': {
      const id = String(rawArgs.productId || '').trim();
      const item = byId.get(id);
      if (!item) {
        return { result: { found: false, error: 'Product not found.' }, productsReferenced: [] };
      }
      return {
        result: {
          found: true,
          id: String(item.id),
          title: item.title,
          inStock: item.inStock,
          stockCount: item.stockCount,
        },
        productsReferenced: [item],
      };
    }

    case 'getProductReviews': {
      const id = String(rawArgs.productId || '').trim();
      const item = byId.get(id);
      if (!item) {
        return { result: { found: false, error: 'Product not found.' }, productsReferenced: [] };
      }
      return {
        result: {
          found: true,
          title: item.title,
          averageRating: item.rating.rate,
          reviewCount: item.rating.count,
          reviews: (item.reviews || []).slice(0, 5),
        },
        productsReferenced: [item],
      };
    }

    default:
      return { result: { error: 'Unhandled tool.' }, productsReferenced: [] };
  }
}
