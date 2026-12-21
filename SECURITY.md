# Security Architecture & Hardening

## Payment Security

- **Server-only secrets**: `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` are read strictly inside `server.ts`, `server/razorpay.ts`, and `netlify/functions/*`. Neither value is ever imported into `src/` or emitted in `dist/`.
- **Credential sanitization**: Server code strips accidental whitespace, quotes, `\r\n`, and invisible zero-width Unicode characters from environment secrets and validates the Key ID format (`rzp_test_` or `rzp_live_`).
- **Server-authoritative pricing**: `create-order` fetches real prices from the catalog and Firestore stock adjustments server-side, ignoring client-submitted totals.
- **HMAC SHA256 verification**: Payment and webhook signatures are verified using `crypto.timingSafeEqual` against constant-length hex digests.
- **Safe logging**: Auth failures log only HTTP status, mode (`test`/`live`), and safe error descriptions — never keys, secrets, or tokens.
- **Webhook idempotency**: `netlify/functions/webhook.ts` tracks processed event IDs (and payload SHA-256 fallback) in memory to deduplicate retries.

## HTTP Security & Cache Headers (`netlify.toml`)

- `Strict-Transport-Security`: `max-age=31536000; includeSubDomains; preload`
- `X-Content-Type-Options`: `nosniff`
- `X-Frame-Options`: `DENY`
- `Referrer-Policy`: `strict-origin-when-cross-origin`
- `Permissions-Policy`: allows microphone on `'self'` for JR voice search and Razorpay payment API on `'self'` + `checkout.razorpay.com`; disables camera and geolocation
- `Content-Security-Policy`: restricts scripts, styles, fonts, images, connections, and frames to `'self'` plus required Razorpay, Firebase/Google, and DummyJSON origins; sets `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, and `upgrade-insecure-requests`.
- `/assets/*`: immutable 1-year cache.
- `/api/*` and `/.netlify/functions/*`: `no-store, no-cache, must-revalidate, max-age=0`.

## API & Database Protection

- Express API routes attach a validated `X-Request-Id` correlation ID and `X-Content-Type-Options: nosniff`, enforce origin-checked CORS (no wildcard), and apply per-route rate limiting on payment endpoints.
- `firestore.rules` enforces default-deny, strict field allowlists, owner checks, verified-email admin checks, and terminal locks on paid/refunded orders.
- Order IDs generated client-side use `crypto.getRandomValues` instead of `Math.random` alone.

## Known Production Recommendations

1. **Webhook-driven Firestore updates on Netlify**: `netlify/functions/webhook.ts` validates and acknowledges events. To make order status transitions 100% server-authoritative on Netlify without relying on the client callback, provision a Firebase Admin service account in Netlify env vars and update `orders/{orderId}` inside the webhook and `verify-payment` handlers.
2. **Distributed webhook idempotency**: Serverless memory maps reset on cold starts; store processed webhook event IDs in Firestore if scaling webhook traffic.
3. **Inline scripts**: CSP currently keeps `'unsafe-inline'` for `script-src` and `style-src` to stay compatible with Razorpay Checkout and Vite/React inline styles. Tighten with hashes/nonces in a future iteration if verified end-to-end with Razorpay.
