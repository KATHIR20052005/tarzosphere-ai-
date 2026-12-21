import { mergeCatalogProducts } from '../../server/catalog.ts';
import { runImageProductSearch } from '../../server/gemini.ts';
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
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, { error: 'Method not allowed.' }, event);
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return jsonResponse(400, { error: 'Malformed JSON request body.' }, event);
  }

  const imageBase64 = String(body.imageBase64 || '');
  const mimeType = String(body.mimeType || '').toLowerCase();
  const userHint = typeof body.userHint === 'string' ? body.userHint.slice(0, 200) : '';
  const customProducts = Array.isArray(body.customProducts)
    ? (body.customProducts.slice(0, 100) as Array<Record<string, unknown>>)
    : [];
  const stockAdjustments =
    body.stockAdjustments && typeof body.stockAdjustments === 'object'
      ? (body.stockAdjustments as Record<string, number>)
      : {};

  try {
    const products = await mergeCatalogProducts(customProducts, stockAdjustments);
    if (products.length === 0) {
      return jsonResponse(503, { error: 'Product catalog is temporarily unavailable.' }, event);
    }
    const result = await runImageProductSearch({
      imageBase64,
      mimeType,
      userHint,
      products,
    });
    return jsonResponse(200, result, event);
  } catch (err) {
    const e = err as { status?: number; message?: string };
    const status = e?.status && e.status >= 400 && e.status < 600 ? e.status : 500;
    const message =
      status === 400 || status === 413
        ? e.message || 'Invalid image uploaded.'
        : 'Visual image search is temporarily unavailable. Try typing a description instead.';
    return jsonResponse(status, { error: message }, event);
  }
}
