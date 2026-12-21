import {
  captureRazorpayPaymentApi,
  extractPaymentDetail,
  fetchRazorpayOrderApi,
  fetchRazorpayPaymentApi,
  getMethodLabel,
  getRazorpayCredentials,
  handleOptions,
  jsonResponse,
  normalizePreferredMethod,
  parseJsonBody,
  verifyFirebaseBearerToken,
  verifyRazorpayPaymentSignature,
  type HttpError,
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

  const creds = getRazorpayCredentials();
  if (!creds.configured) {
    return jsonResponse(
      503,
      { error: 'Razorpay credentials are not configured on the server.' },
      event
    );
  }

  let verifiedUser: { uid: string; email: string; emailVerified: boolean };
  try {
    verifiedUser = await verifyFirebaseBearerToken(event);
  } catch (err) {
    const httpErr = err as HttpError;
    return jsonResponse(
      httpErr?.status || 401,
      { error: httpErr?.message || 'Authentication required.' },
      event
    );
  }

  let body: Record<string, unknown>;
  try {
    body = parseJsonBody(event);
  } catch (err) {
    const httpErr = err as HttpError;
    return jsonResponse(
      httpErr?.status || 400,
      { verified: false, error: httpErr?.message || 'Invalid JSON request body.' },
      event
    );
  }

  const internalOrderId = String(body.internalOrderId || '').trim();
  const razorpayOrderId = String(body.razorpay_order_id || '').trim();
  const razorpayPaymentId = String(body.razorpay_payment_id || '').trim();
  const razorpaySignature = String(body.razorpay_signature || '').trim();
  const preferredMethod = normalizePreferredMethod(body.preferredMethod);

  if (
    !/^[a-zA-Z0-9_-]{5,64}$/.test(internalOrderId) ||
    !/^order_[a-zA-Z0-9]+$/.test(razorpayOrderId) ||
    !/^pay_[a-zA-Z0-9]+$/.test(razorpayPaymentId) ||
    !/^[a-fA-F0-9]{64}$/.test(razorpaySignature)
  ) {
    return jsonResponse(
      400,
      { verified: false, error: 'Invalid payment verification payload.' },
      event
    );
  }

  // Step 1: Constant-time HMAC SHA256 signature verification using server-side secret
  const signatureValid = verifyRazorpayPaymentSignature({
    razorpayOrderId,
    razorpayPaymentId,
    signature: razorpaySignature,
    keySecret: creds.keySecret,
  });

  if (!signatureValid) {
    return jsonResponse(
      400,
      {
        verified: false,
        error: 'Payment signature verification failed. Order has not been marked as paid.',
      },
      event
    );
  }

  try {
    // Step 2: Cross-check authoritative Order and Payment records directly from Razorpay API
    const [razorpayOrder, initialPayment] = await Promise.all([
      fetchRazorpayOrderApi(razorpayOrderId),
      fetchRazorpayPaymentApi(razorpayPaymentId),
    ]);

    if (razorpayOrder.notes?.userId && razorpayOrder.notes.userId !== verifiedUser.uid) {
      return jsonResponse(
        403,
        { verified: false, error: 'You are not authorized to verify this payment.' },
        event
      );
    }

    if (
      razorpayOrder.notes?.internalOrderId &&
      razorpayOrder.notes.internalOrderId !== internalOrderId
    ) {
      return jsonResponse(
        400,
        { verified: false, error: 'Order reference does not match the Razorpay order.' },
        event
      );
    }

    let paymentEntity = initialPayment;
    if (paymentEntity.order_id !== razorpayOrderId) {
      return jsonResponse(
        400,
        { verified: false, error: 'Razorpay payment does not belong to this order.' },
        event
      );
    }

    const expectedAmountPaise = Number(razorpayOrder.amount);
    const expectedCurrency = String(razorpayOrder.currency || 'INR').toUpperCase();
    if (
      !Number.isFinite(expectedAmountPaise) ||
      expectedAmountPaise <= 0 ||
      Number(paymentEntity.amount) !== expectedAmountPaise ||
      String(paymentEntity.currency || '').toUpperCase() !== expectedCurrency
    ) {
      return jsonResponse(
        400,
        {
          verified: false,
          error: 'Paid amount or currency does not match the server-created order total.',
        },
        event
      );
    }

    // Immediately capture authorized payments for settlement
    if (paymentEntity.status === 'authorized') {
      paymentEntity = await captureRazorpayPaymentApi(
        paymentEntity.id,
        expectedAmountPaise,
        expectedCurrency
      );
    }

    if (paymentEntity.status !== 'captured') {
      return jsonResponse(
        400,
        {
          verified: false,
          error:
            paymentEntity.error_description ||
            `Payment is currently "${paymentEntity.status}". Order has not been marked as paid.`,
        },
        event
      );
    }

    const nowIso = new Date().toISOString();
    const resolvedMethod = normalizePreferredMethod(
      razorpayOrder.notes?.preferredMethod || preferredMethod
    );
    const detail = extractPaymentDetail(paymentEntity);
    const transactionDate = paymentEntity.created_at
      ? new Date(paymentEntity.created_at * 1000).toISOString()
      : nowIso;

    return jsonResponse(
      200,
      {
        verified: true,
        duplicate: false,
        order: {
          internalOrderId,
          razorpayOrderId,
          razorpayPaymentId: paymentEntity.id,
          paymentMethod: getMethodLabel(resolvedMethod, paymentEntity.method, detail),
          preferredMethod: resolvedMethod,
          actualMethod: paymentEntity.method || null,
          amountPaise: expectedAmountPaise,
          finalTotalInr: Math.round(expectedAmountPaise / 100),
          currency: expectedCurrency,
          paymentStatus: 'SUCCESS',
          orderStatus: 'Confirmed',
          transactionDate,
          verifiedAt: nowIso,
        },
      },
      event
    );
  } catch (err) {
    const httpErr = err as HttpError;
    console.error('[Netlify verify-payment] error:', httpErr?.message || err);
    return jsonResponse(
      httpErr?.status || 502,
      {
        verified: false,
        error: httpErr?.message || 'Unable to confirm payment status with Razorpay.',
      },
      event
    );
  }
}
