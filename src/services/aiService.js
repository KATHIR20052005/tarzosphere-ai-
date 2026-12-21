import { auth } from '../firebase/config';
import { fetchStockAdjustments } from './stockService';
import { runLocalJrAssistant, runLocalSmartSearch } from './jrCatalogEngine';

const RETRYABLE_STATUSES = new Set([404, 405, 408, 429, 500, 502, 503, 504]);

function isLikelyNetlifyHost() {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host.endsWith('.netlify.app') || host.endsWith('.netlify.live');
}

function endpointOrder(apiUrl, netlifyUrl) {
  return isLikelyNetlifyHost() ? [netlifyUrl, apiUrl] : [apiUrl, netlifyUrl];
}

function friendlyHttpError(status, serverMessage) {
  if (serverMessage && typeof serverMessage === 'string' && !/^request failed/i.test(serverMessage)) {
    return serverMessage;
  }
  if (status === 429) {
    return 'JR is busy right now. Please try again in a moment.';
  }
  if (RETRYABLE_STATUSES.has(status)) {
    return 'JR is temporarily busy reaching the live catalog. Please tap Retry.';
  }
  if (status >= 500) {
    return 'Unable to reach JR right now. Please try again shortly.';
  }
  return serverMessage || 'Something went wrong while searching products. Please try again.';
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    clearTimeout(timer);

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      // Static hosts like Netlify rewrite unknown /api/* paths to index.html (200 text/html)
      const err = new Error('BACKEND_UNAVAILABLE');
      err.isStaticHost = true;
      err.status = response.status;
      throw err;
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const err = new Error(friendlyHttpError(response.status, data?.error));
      err.status = response.status;
      throw err;
    }
    return data;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

async function parseJsonResponse(response) {
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('This service is temporarily unavailable.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(friendlyHttpError(response.status, data?.error));
  }
  return data;
}

/**
 * Search the live product catalog directly (falls back to client-side engine on Netlify/static hosting).
 */
export async function searchProductsApi(params = {}) {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', String(params.q));
  if (params.category) qs.set('category', String(params.category));
  if (params.brand) qs.set('brand', String(params.brand));
  if (params.minPrice != null) qs.set('minPrice', String(params.minPrice));
  if (params.maxPrice != null) qs.set('maxPrice', String(params.maxPrice));
  if (params.minRating != null) qs.set('minRating', String(params.minRating));
  if (params.inStock) qs.set('inStock', 'true');
  if (params.sort) qs.set('sort', String(params.sort));
  if (params.limit != null) qs.set('limit', String(params.limit));

  const urls = endpointOrder(
    `/api/products/search?${qs.toString()}`,
    `/.netlify/functions/search-products?${qs.toString()}`
  );
  for (const url of urls) {
    try {
      return await fetchJsonWithTimeout(url, { method: 'GET' }, 8000);
    } catch {
      // Try alternate endpoint or browser fallback
    }
  }
  return runLocalSmartSearch({ query: params.q || params.category || '' });
}

/**
 * Send a conversational shopping question to JR.
 * Calls /api/ai/chat (Express) or /.netlify/functions/jr-chat (Netlify), with live catalog fallback.
 */
export async function sendAiChatMessage({
  message,
  history = [],
  conversationContext = {},
  customProducts = [],
}) {
  const stockAdjustments = await fetchStockAdjustments().catch(() => ({}));
  const payload = JSON.stringify({
    message,
    history,
    conversationContext,
    customProducts: customProducts.slice(0, 80),
    stockAdjustments,
  });

  const urls = endpointOrder('/api/ai/chat', '/.netlify/functions/jr-chat');
  for (const url of urls) {
    try {
      return await fetchJsonWithTimeout(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
        },
        14000
      );
    } catch (err) {
      if (err?.isStaticHost || err?.status === 404 || err?.status === 405) {
        continue;
      }
      console.warn('[JR] Falling back after endpoint error:', err?.message || err);
    }
  }

  return runLocalJrAssistant({ message, history });
}

/**
 * Visual image product search — sends an image in memory (never stored) to Gemini.
 */
export async function sendAiImageSearchRequest({
  imageBase64,
  mimeType,
  userHint = '',
  customProducts = [],
}) {
  const stockAdjustments = await fetchStockAdjustments().catch(() => ({}));
  const payload = JSON.stringify({
    imageBase64,
    mimeType,
    userHint,
    customProducts: customProducts.slice(0, 80),
    stockAdjustments,
  });

  const urls = endpointOrder('/api/ai/image-search', '/.netlify/functions/image-search');
  let lastErr = null;
  for (const url of urls) {
    try {
      return await fetchJsonWithTimeout(
        url,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
        },
        18000
      );
    } catch (err) {
      lastErr = err;
      if (err?.isStaticHost || err?.status === 404 || err?.status === 405) {
        continue;
      }
      throw err;
    }
  }
  throw lastErr || new Error('Image search is temporarily unavailable right now.');
}

/**
 * Execute natural-language AI smart search against the live product catalog.
 */
export async function runAiSmartSearchRequest({ query, customProducts = [] }) {
  try {
    const stockAdjustments = await fetchStockAdjustments().catch(() => ({}));
    return await fetchJsonWithTimeout(
      '/api/ai/search',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query,
          customProducts: customProducts.slice(0, 80),
          stockAdjustments,
        }),
      },
      12000
    );
  } catch (err) {
    console.warn('[SmartSearch] Falling back to live catalog engine:', err?.message || err);
  }

  return runLocalSmartSearch({ query });
}

function computeReviewPercentages(counts) {
  const total = counts.positive + counts.neutral + counts.negative;
  if (total <= 0) {
    return { positive: 0, neutral: 0, negative: 0 };
  }
  const keys = ['positive', 'neutral', 'negative'];
  const raw = keys.map((key) => {
    const exact = (counts[key] / total) * 100;
    return { key, floor: Math.floor(exact), remainder: exact - Math.floor(exact) };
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
  return raw.reduce(
    (acc, item) => {
      acc[item.key] = item.floor;
      return acc;
    },
    { positive: 0, neutral: 0, negative: 0 }
  );
}

function cleanExcerpt(text, maxLen = 96) {
  const compact = String(text || '').replace(/\s+/g, ' ').trim();
  if (!compact) return '';
  if (compact.length <= maxLen) return compact;
  const sliced = compact.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

/**
 * Deterministic fallback computed strictly from actual customer reviews for the product.
 * Never fabricates reviews, ratings, pros, cons, or sentiment statistics.
 */
export function analyzeReviewsLocally({ productTitle, reviews = [] }) {
  const validReviews = (Array.isArray(reviews) ? reviews : []).filter(
    (r) => r && Number.isFinite(Number(r.rating)) && Number(r.rating) > 0
  );
  const analyzedCount = validReviews.length;
  const titleLabel = String(productTitle || 'this product').trim();

  if (analyzedCount === 0) {
    return {
      productTitle: titleLabel,
      analyzedCount: 0,
      averageRating: 0,
      overallSentiment: 'No Reviews Yet',
      sentimentCounts: { positive: 0, neutral: 0, negative: 0 },
      sentimentPercentages: { positive: 0, neutral: 0, negative: 0 },
      summary: `There are no customer reviews for ${titleLabel} yet.`,
      keyTakeaway: 'Be the first verified buyer to share feedback.',
      pros: [],
      cons: [],
      source: 'local',
    };
  }

  const counts = { positive: 0, neutral: 0, negative: 0 };
  let ratingSum = 0;
  const pros = [];
  const cons = [];
  const seenPros = new Set();
  const seenCons = new Set();

  validReviews.forEach((rev) => {
    const score = Number(rev.rating) || 0;
    ratingSum += score;
    const excerpt = cleanExcerpt(rev.comment);
    const key = excerpt.toLowerCase();

    if (score >= 4) {
      counts.positive += 1;
      if (excerpt && !seenPros.has(key) && pros.length < 4) {
        seenPros.add(key);
        pros.push(excerpt);
      }
    } else if (score === 3) {
      counts.neutral += 1;
      if (excerpt && !seenCons.has(key) && cons.length < 4) {
        seenCons.add(key);
        cons.push(excerpt);
      }
    } else {
      counts.negative += 1;
      if (excerpt && !seenCons.has(key) && cons.length < 4) {
        seenCons.add(key);
        cons.push(excerpt);
      }
    }
  });

  const sentimentPercentages = computeReviewPercentages(counts);
  const averageRating = Number((ratingSum / analyzedCount).toFixed(1));

  let overallSentiment = 'Mixed';
  if (counts.positive / analyzedCount >= 0.85 && counts.negative === 0) {
    overallSentiment = 'Positive';
  } else if (counts.positive / analyzedCount >= 0.6) {
    overallSentiment = 'Mostly Positive';
  } else if (counts.negative / analyzedCount >= 0.85 && counts.positive === 0) {
    overallSentiment = 'Negative';
  } else if (counts.negative / analyzedCount >= 0.6) {
    overallSentiment = 'Mostly Negative';
  }

  const reviewWord = analyzedCount === 1 ? 'review' : 'reviews';
  const summary = `Based on ${analyzedCount} customer ${reviewWord} for ${titleLabel}, the average rating is ${averageRating.toFixed(1)} out of 5 (${sentimentPercentages.positive}% positive, ${sentimentPercentages.neutral}% neutral, ${sentimentPercentages.negative}% negative).`;

  let keyTakeaway = '';
  if (overallSentiment.includes('Positive')) {
    keyTakeaway =
      counts.negative > 0
        ? `Most shoppers rated ${titleLabel} favorably, though ${counts.negative} critical ${counts.negative === 1 ? 'review is' : 'reviews are'} worth checking before buying.`
        : `Feedback for ${titleLabel} is strongly favorable across ${analyzedCount} ${reviewWord}.`;
  } else if (overallSentiment.includes('Negative')) {
    keyTakeaway = `Customers reported concerns with ${titleLabel}; review the lower-rated comments carefully before ordering.`;
  } else {
    keyTakeaway = `Shopper feedback for ${titleLabel} is mixed with both positive and critical ratings.`;
  }

  return {
    productTitle: titleLabel,
    analyzedCount,
    averageRating,
    overallSentiment,
    sentimentCounts: counts,
    sentimentPercentages,
    summary,
    keyTakeaway,
    pros,
    cons,
    source: 'local',
  };
}

/**
 * Ask Gemini to analyze genuine customer reviews for a product.
 * Falls back cleanly to a deterministic real-review summary when running on static hosting
 * (e.g., Netlify without /api/ai/reviews/analyze) or when the AI endpoint is unavailable.
 */
export async function analyzeProductReviewsRequest({ productTitle, reviews }) {
  const safeReviews = Array.isArray(reviews) ? reviews : [];
  if (safeReviews.length === 0) {
    return analyzeReviewsLocally({ productTitle, reviews: [] });
  }

  try {
    const data = await fetchJsonWithTimeout(
      '/api/ai/reviews/analyze',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productTitle,
          reviews: safeReviews.map((r) => ({
            rating: Number(r.rating),
            comment: String(r.comment || ''),
            userName: String(r.userName || ''),
          })),
        }),
      },
      12000
    );
    if (data && typeof data === 'object' && data.sentimentCounts) {
      return {
        ...data,
        productTitle: String(productTitle || '').trim(),
        source: 'ai',
      };
    }
  } catch (err) {
    console.warn('[Reviews] Falling back to verified review summary:', err?.message || err);
  }

  return analyzeReviewsLocally({ productTitle, reviews: safeReviews });
}

/**
 * Request smart recommendations based on browsing history, wishlist, and purchases.
 */
export async function fetchSmartRecommendations({
  currentProductId,
  browsingHistoryIds = [],
  wishlistIds = [],
  purchasedIds = [],
  customProducts = [],
}) {
  const stockAdjustments = await fetchStockAdjustments().catch(() => ({}));
  const response = await fetch('/api/recommendations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      currentProductId,
      browsingHistoryIds,
      wishlistIds,
      purchasedIds,
      customProducts: customProducts.slice(0, 80),
      stockAdjustments,
    }),
  });
  return parseJsonResponse(response);
}

/**
 * Admin-only: generate product description, highlights, and SEO title via Gemini.
 */
export async function generateProductDescriptionRequest({
  productName,
  category,
  specifications,
}) {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in as an administrator to generate descriptions.');
  }
  const idToken = await currentUser.getIdToken();

  const response = await fetch('/api/ai/generate-description', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      productName,
      category,
      specifications,
    }),
  });
  return parseJsonResponse(response);
}

/**
 * Admin-only: generate business insights strictly from live store & catalog metrics.
 */
export async function fetchAdminBusinessInsights({
  stats,
  lowStockProducts = [],
  topCategories = [],
}) {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in as an administrator.');
  }
  const idToken = await currentUser.getIdToken();

  const response = await fetch('/api/ai/admin-insights', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ stats, lowStockProducts, topCategories }),
  });
  return parseJsonResponse(response);
}
