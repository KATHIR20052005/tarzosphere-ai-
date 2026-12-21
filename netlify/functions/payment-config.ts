import {
  getPublicPaymentConfig,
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
  return jsonResponse(200, getPublicPaymentConfig(), event);
}
