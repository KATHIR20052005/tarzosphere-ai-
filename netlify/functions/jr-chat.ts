import { mergeCatalogProducts } from '../../server/catalog.ts';
import { runShoppingAssistant } from '../../server/gemini.ts';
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

  const message = String(body.message || '').trim();
  if (!message || message.length > 600) {
    return jsonResponse(400, { error: 'Please enter a message (up to 600 characters).' }, event);
  }

  const history = Array.isArray(body.history)
    ? body.history
        .slice(-12)
        .filter((m): m is { role: 'user' | 'assistant'; content: string } =>
          Boolean(m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
        )
        .map((m) => ({ role: m.role, content: m.content.slice(0, 1200) }))
    : [];

  const customProducts = Array.isArray(body.customProducts)
    ? (body.customProducts.slice(0, 100) as Array<Record<string, unknown>>)
    : [];
  const stockAdjustments =
    body.stockAdjustments && typeof body.stockAdjustments === 'object'
      ? (body.stockAdjustments as Record<string, number>)
      : {};
  const conversationContext =
    body.conversationContext && typeof body.conversationContext === 'object'
      ? (body.conversationContext as Record<string, unknown>)
      : {};

  try {
    const products = await mergeCatalogProducts(customProducts, stockAdjustments);
    if (products.length === 0) {
      return jsonResponse(503, { error: 'Product catalog is temporarily unavailable.' }, event);
    }
    const result = await runShoppingAssistant({
      message,
      history,
      products,
      conversationContext: conversationContext as never,
    });
    return jsonResponse(200, result as unknown as Record<string, unknown>, event);
  } catch (err) {
    const e = err as { status?: number; message?: string };
    return jsonResponse(
      e?.status && e.status >= 400 && e.status < 600 ? e.status : 500,
      { error: 'Unable to reach JR right now. Please try again shortly.' },
      event
    );
  }
}
