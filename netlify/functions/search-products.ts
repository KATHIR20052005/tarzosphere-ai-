import { mergeCatalogProducts } from '../../server/catalog.ts';
import { searchCatalogProducts } from '../../server/queryCorrector.ts';
import {
  handleOptions,
  jsonResponse,
  type NetlifyEvent,
  type NetlifyResponse,
} from './_shared/razorpay.ts';

export async function handler(event: NetlifyEvent): Promise<NetlifyResponse> {
  if (event.httpMethod === 'OPTIONS') {
    return handleOptions(event);
  }
  if (event.httpMethod !== 'GET') {
    return jsonResponse(405, { error: 'Method not allowed.' }, event);
  }

  const params = event.queryStringParameters || {};
  const q = String(params.q || '').slice(0, 250);
  const category = params.category ? String(params.category).slice(0, 80) : undefined;
  const brand = params.brand ? String(params.brand).slice(0, 80) : undefined;
  const minPrice = params.minPrice ? Number(params.minPrice) : null;
  const maxPrice = params.maxPrice ? Number(params.maxPrice) : null;
  const minRating = params.minRating ? Number(params.minRating) : null;
  const inStock = params.inStock === 'true' || params.inStock === '1';
  const sort =
    params.sort === 'price-asc' || params.sort === 'price-desc' || params.sort === 'rating-desc'
      ? params.sort
      : 'default';
  const limit = Math.max(1, Math.min(50, Math.round(Number(params.limit) || 20)));

  try {
    const products = await mergeCatalogProducts([], {});
    if (products.length === 0) {
      return jsonResponse(503, { error: 'Product catalog is temporarily unavailable.' }, event);
    }
    const result = searchCatalogProducts(
      { q, category, brand, minPrice, maxPrice, minRating, inStock, sort, limit },
      products
    );
    return jsonResponse(200, result, event);
  } catch {
    return jsonResponse(500, { error: 'Unable to search products right now.' }, event);
  }
}
