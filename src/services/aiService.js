import { auth } from '../firebase/config';
import { fetchStockAdjustments } from './stockService';

const RETRYABLE_STATUSES = new Set([408, 502, 503, 504]);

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

async function fetchWithTimeoutAndRetry(
  url,
  options = {},
  { timeoutMs = 20000, retries = 1, retryDelayMs = 700 } = {}
) {
  let lastError;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (RETRYABLE_STATUSES.has(response.status) && attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        continue;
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
      const isAbort = err?.name === 'AbortError';
      const isNetworkError =
        err instanceof TypeError || /failed to fetch|network/i.test(String(err?.message || ''));

      lastError = isAbort
        ? new Error('The request took too long to respond. Please tap Retry.')
        : isNetworkError
          ? new Error('Connection interrupted while contacting JR. Please tap Retry.')
          : err;

      const shouldRetry = (isAbort || isNetworkError) && attempt < retries;
      if (shouldRetry) {
        await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError || new Error('Unable to reach JR right now. Please try again.');
}

async function parseJsonResponse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(friendlyHttpError(response.status, data?.error));
  }
  return data;
}

/**
 * Search the live product catalog directly via GET /api/products/search.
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

  return fetchWithTimeoutAndRetry(
    `/api/products/search?${qs.toString()}`,
    { method: 'GET' },
    { timeoutMs: 12000, retries: 1 }
  );
}

/**
 * Send a conversational shopping question to the grounded server-side JR assistant.
 */
export async function sendAiChatMessage({ message, history = [], customProducts = [] }) {
  const stockAdjustments = await fetchStockAdjustments().catch(() => ({}));
  return fetchWithTimeoutAndRetry(
    '/api/ai/chat',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message,
        history,
        customProducts: customProducts.slice(0, 80),
        stockAdjustments,
      }),
    },
    { timeoutMs: 22000, retries: 1, retryDelayMs: 650 }
  );
}

/**
 * Execute natural-language AI smart search against the live product catalog.
 */
export async function runAiSmartSearchRequest({ query, customProducts = [] }) {
  const stockAdjustments = await fetchStockAdjustments().catch(() => ({}));
  return fetchWithTimeoutAndRetry(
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
    { timeoutMs: 20000, retries: 1, retryDelayMs: 650 }
  );
}

/**
 * Ask Gemini to analyze genuine customer reviews for a product.
 */
export async function analyzeProductReviewsRequest({ productTitle, reviews }) {
  const response = await fetch('/api/ai/reviews/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      productTitle,
      reviews: reviews.map((r) => ({
        rating: Number(r.rating),
        comment: String(r.comment || ''),
        userName: String(r.userName || ''),
      })),
    }),
  });
  return parseJsonResponse(response);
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
