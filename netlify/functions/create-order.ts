import {
  calculateTrustedOrderTotals,
  createRazorpayOrderApi,
  extractPaymentDetail,
  fetchPaymentsForRazorpayOrderApi,
  fetchRazorpayOrderApi,
  generateInternalOrderId,
  getMethodLabel,
  getRazorpayCredentials,
  handleOptions,
  jsonResponse,
  normalizePreferredMethod,
  parseJsonBody,
  validateCustomer,
  verifyFirebaseBearerToken,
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
      {
        code: creds.invalidKeyFormat ? 'RAZORPAY_INVALID_KEY' : 'RAZORPAY_NOT_CONFIGURED',
        error: creds.invalidKeyFormat
          ? 'RAZORPAY_KEY_ID format is invalid. It should start with "rzp_test_" or "rzp_live_". Update Netlify Environment Variables and redeploy.'
          : 'Razorpay environment variables are not configured yet. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Netlify Site Configuration → Environment variables and redeploy.',
      },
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
      { error: httpErr?.message || 'Invalid JSON request body.' },
      event
    );
  }

  try {
    const customer = validateCustomer(body.customer);
    const preferredMethod = normalizePreferredMethod(body.preferredMethod);
    const totals = await calculateTrustedOrderTotals(body.items);

    const retryOrderId =
      typeof body.retryOrderId === 'string' &&
      /^[a-zA-Z0-9_-]{5,64}$/.test(body.retryOrderId.trim())
        ? body.retryOrderId.trim()
        : '';

    const existingRazorpayOrderId =
      typeof body.existingRazorpayOrderId === 'string' &&
      /^order_[a-zA-Z0-9]+$/.test(body.existingRazorpayOrderId.trim())
        ? body.existingRazorpayOrderId.trim()
        : '';

    // Safe retry: confirm ownership, total, and live payment status before creating a new order
    if (retryOrderId && existingRazorpayOrderId) {
      let existingOrder = null;
      try {
        existingOrder = await fetchRazorpayOrderApi(existingRazorpayOrderId);
      } catch (orderErr) {
        if ((orderErr as HttpError)?.code === 'RAZORPAY_AUTH_FAILED') {
          throw orderErr;
        }
        existingOrder = null;
      }
      if (
        existingOrder &&
        existingOrder.notes?.userId === verifiedUser.uid &&
        existingOrder.notes?.internalOrderId === retryOrderId &&
        Number(existingOrder.amount) === totals.amountPaise &&
        String(existingOrder.currency || 'INR').toUpperCase() === 'INR'
      ) {
        const priorPayments = await fetchPaymentsForRazorpayOrderApi(existingRazorpayOrderId);
        const captured = priorPayments.find(
          (p) =>
            (p.status === 'captured' || p.status === 'authorized') &&
            Number(p.amount) === totals.amountPaise
        );

        if (captured) {
          const detail = extractPaymentDetail(captured);
          const nowIso = new Date().toISOString();
          return jsonResponse(
            409,
            {
              error: 'Payment for this order was already completed.',
              alreadyPaid: true,
              order: {
                internalOrderId: retryOrderId,
                razorpayOrderId: existingRazorpayOrderId,
                razorpayPaymentId: captured.id,
                paymentMethod: getMethodLabel(preferredMethod, captured.method, detail),
                preferredMethod,
                actualMethod: captured.method || null,
                subtotalInr: totals.subtotalInr,
                deliveryChargeInr: totals.deliveryChargeInr,
                discountInr: totals.discountInr,
                finalTotalInr: totals.finalTotalInr,
                amountPaise: totals.amountPaise,
                currency: 'INR',
                paymentStatus: 'SUCCESS',
                orderStatus: 'Confirmed',
                transactionDate: captured.created_at
                  ? new Date(captured.created_at * 1000).toISOString()
                  : nowIso,
                verifiedAt: nowIso,
                items: totals.items,
                totalItems: totals.totalItems,
                customer,
              },
            },
            event
          );
        }

        // Reuse unpaid Razorpay order so the customer is never charged twice
        return jsonResponse(
          200,
          {
            keyId: creds.keyId,
            mode: creds.mode,
            internalOrderId: retryOrderId,
            razorpayOrderId: existingRazorpayOrderId,
            amountPaise: totals.amountPaise,
            amountInr: totals.finalTotalInr,
            currency: 'INR',
            preferredMethod,
            paymentMethodLabel: getMethodLabel(preferredMethod),
            subtotalInr: totals.subtotalInr,
            deliveryChargeInr: totals.deliveryChargeInr,
            discountInr: totals.discountInr,
            finalTotalInr: totals.finalTotalInr,
            totalItems: totals.totalItems,
            items: totals.items,
            customer,
            reusedOrder: true,
          },
          event
        );
      }
    }

    const internalOrderId = retryOrderId || generateInternalOrderId();
    const razorpayOrder = await createRazorpayOrderApi({
      amountPaise: totals.amountPaise,
      currency: 'INR',
      receipt: internalOrderId,
      notes: {
        internalOrderId,
        userId: verifiedUser.uid,
        preferredMethod,
        customerEmail: customer.email.slice(0, 100),
      },
    });

    return jsonResponse(
      201,
      {
        keyId: creds.keyId,
        mode: creds.mode,
        internalOrderId,
        razorpayOrderId: razorpayOrder.id,
        amountPaise: totals.amountPaise,
        amountInr: totals.finalTotalInr,
        currency: 'INR',
        preferredMethod,
        paymentMethodLabel: getMethodLabel(preferredMethod),
        subtotalInr: totals.subtotalInr,
        deliveryChargeInr: totals.deliveryChargeInr,
        discountInr: totals.discountInr,
        finalTotalInr: totals.finalTotalInr,
        totalItems: totals.totalItems,
        items: totals.items,
        customer,
        reusedOrder: false,
      },
      event
    );
  } catch (err) {
    const httpErr = err as HttpError;
    console.error('[Netlify create-order] error:', httpErr?.message || err);
    return jsonResponse(
      httpErr?.status || 500,
      {
        error: httpErr?.message || 'Unable to initialize Razorpay payment right now.',
        code: httpErr?.code || '',
        isStockError: Boolean(httpErr?.isStockError),
      },
      event
    );
  }
}
