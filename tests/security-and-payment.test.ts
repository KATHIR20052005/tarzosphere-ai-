import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  getRazorpayCredentials,
  safeVerifyHmacSha256,
  verifyRazorpayPaymentSignature,
  normalizePreferredMethod,
  validateCustomer,
} from '../netlify/functions/_shared/razorpay.ts';
import {
  handler as webhookHandler,
} from '../netlify/functions/webhook.ts';
import {
  FREE_SHIPPING_THRESHOLD_INR,
  STANDARD_SHIPPING_FEE_INR,
  calculateDeliveryChargeInr,
  getRemainingForFreeDeliveryInr,
} from '../src/config/deliveryConfig.js';

function withEnv(overrides: Record<string, string | undefined>, fn: () => void | Promise<void>) {
  const prev: Record<string, string | undefined> = {};
  for (const key of Object.keys(overrides)) {
    prev[key] = process.env[key];
    if (overrides[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = overrides[key];
    }
  }
  const restore = () => {
    for (const key of Object.keys(overrides)) {
      if (prev[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = prev[key];
      }
    }
  };
  try {
    const out = fn();
    if (out && typeof (out as Promise<void>).finally === 'function') {
      return (out as Promise<void>).finally(restore);
    }
    restore();
    return out;
  } catch (err) {
    restore();
    throw err;
  }
}

test('getRazorpayCredentials strips whitespace, quotes, and zero-width characters', () => {
  withEnv(
    {
      RAZORPAY_KEY_ID: ' "\u200Brzp_test_AbCdEf123456\r\n" ',
      RAZORPAY_KEY_SECRET: " 'sec_MY_internal_987654\n' ",
      RAZORPAY_WEBHOOK_SECRET: ' whsec_test_12345 ',
    },
    () => {
      const creds = getRazorpayCredentials();
      assert.equal(creds.configured, true);
      assert.equal(creds.invalidKeyFormat, false);
      assert.equal(creds.mode, 'test');
      assert.equal(creds.keyId, 'rzp_test_AbCdEf123456');
      assert.equal(creds.keySecret, 'sec_MY_internal_987654');
      assert.equal(creds.webhookConfigured, true);
      assert.equal(creds.webhookSecret, 'whsec_test_12345');
    }
  );
});

test('getRazorpayCredentials rejects placeholder and malformed key IDs', () => {
  withEnv(
    {
      RAZORPAY_KEY_ID: 'YOUR_KEY_ID',
      RAZORPAY_KEY_SECRET: 'MY_SECRET_PLACEHOLDER',
    },
    () => {
      const creds = getRazorpayCredentials();
      assert.equal(creds.configured, false);
      assert.equal(creds.mode, 'unconfigured');
    }
  );

  withEnv(
    {
      RAZORPAY_KEY_ID: 'invalid_prefix_12345',
      RAZORPAY_KEY_SECRET: 'valid_test_secret_123',
    },
    () => {
      const creds = getRazorpayCredentials();
      assert.equal(creds.configured, false);
      assert.equal(creds.invalidKeyFormat, true);
    }
  );
});

test('safeVerifyHmacSha256 accepts valid digest and rejects tampered or malformed signatures', () => {
  const secret = 'test_hmac_secret_value';
  const payload = 'order_123|pay_456';
  const validSig = crypto.createHmac('sha256', secret).update(payload).digest('hex');

  assert.equal(safeVerifyHmacSha256(payload, secret, validSig), true);
  assert.equal(safeVerifyHmacSha256(payload, secret, validSig.toUpperCase()), true);
  assert.equal(safeVerifyHmacSha256('order_123|pay_999', secret, validSig), false);
  assert.equal(safeVerifyHmacSha256(payload, 'wrong_secret', validSig), false);
  assert.equal(safeVerifyHmacSha256(payload, secret, 'not-hex'), false);
  assert.equal(safeVerifyHmacSha256(payload, secret, ''), false);

  assert.equal(
    verifyRazorpayPaymentSignature({
      razorpayOrderId: 'order_123',
      razorpayPaymentId: 'pay_456',
      signature: validSig,
      keySecret: secret,
    }),
    true
  );
});

test('webhook handler rejects missing/invalid signatures and deduplicates valid events', async () => {
  const whSecret = 'whsec_unit_test_secret_xyz';
  const rawBody = JSON.stringify({
    event: 'payment.captured',
    payload: { payment: { entity: { id: 'pay_unit1', order_id: 'order_unit1', status: 'captured' } } },
  });
  const validSig = crypto.createHmac('sha256', whSecret).update(rawBody).digest('hex');

  await withEnv({ RAZORPAY_WEBHOOK_SECRET: whSecret }, async () => {
    const methodRes = await webhookHandler({ httpMethod: 'GET' });
    assert.equal(methodRes.statusCode, 405);

    const badSigRes = await webhookHandler({
      httpMethod: 'POST',
      headers: { 'x-razorpay-signature': '0'.repeat(64) },
      body: rawBody,
    });
    assert.equal(badSigRes.statusCode, 400);

    const firstRes = await webhookHandler({
      httpMethod: 'POST',
      headers: {
        'x-razorpay-signature': validSig,
        'x-razorpay-event-id': 'evt_unit_test_001',
      },
      body: rawBody,
    });
    assert.equal(firstRes.statusCode, 200);
    assert.equal(JSON.parse(firstRes.body).received, true);

    const dupRes = await webhookHandler({
      httpMethod: 'POST',
      headers: {
        'x-razorpay-signature': validSig,
        'x-razorpay-event-id': 'evt_unit_test_001',
      },
      body: rawBody,
    });
    assert.equal(dupRes.statusCode, 200);
    assert.equal(JSON.parse(dupRes.body).duplicate, true);
  });
});

test('delivery fee logic respects free shipping threshold', () => {
  assert.equal(calculateDeliveryChargeInr(0), 0);
  assert.equal(calculateDeliveryChargeInr(FREE_SHIPPING_THRESHOLD_INR - 1), STANDARD_SHIPPING_FEE_INR);
  assert.equal(calculateDeliveryChargeInr(FREE_SHIPPING_THRESHOLD_INR), 0);
  assert.equal(calculateDeliveryChargeInr(FREE_SHIPPING_THRESHOLD_INR + 500), 0);
  assert.equal(getRemainingForFreeDeliveryInr(FREE_SHIPPING_THRESHOLD_INR - 250), 250);
  assert.equal(getRemainingForFreeDeliveryInr(FREE_SHIPPING_THRESHOLD_INR + 100), 0);
});

test('normalizePreferredMethod and validateCustomer sanitize and validate inputs', () => {
  assert.equal(normalizePreferredMethod('UPI'), 'upi');
  assert.equal(normalizePreferredMethod('unknown'), 'upi');

  const valid = validateCustomer({
    fullName: '  Ravi Kumar ',
    email: 'ravi@example.com',
    phone: '+91 9876543210',
    address: '123 MG Road, Indiranagar',
    city: 'Bengaluru',
    state: 'Karnataka',
    pincode: '560038',
  });
  assert.equal(valid.fullName, 'Ravi Kumar');
  assert.throws(() => validateCustomer({ fullName: 'A', email: 'bad', phone: '1' }));
});
