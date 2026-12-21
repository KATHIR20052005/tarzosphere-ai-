import { mergeCatalogProducts } from '../../server/catalog.ts';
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

  const queryId = event.queryStringParameters?.id;
  const pathParts = (event.path || '').split('/').filter(Boolean);
  const id = String(queryId || pathParts[pathParts.length - 1] || '').trim();

  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    return jsonResponse(400, { error: 'Invalid product ID.' }, event);
  }

  try {
    const products = await mergeCatalogProducts([], {});
    const found = products.find((p) => String(p.id) === id);
    if (!found) {
      return jsonResponse(404, { error: 'Product not found.' }, event);
    }
    return jsonResponse(200, { product: found }, event);
  } catch {
    return jsonResponse(500, { error: 'Unable to load product details right now.' }, event);
  }
}
