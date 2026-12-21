# Deployment Guide (Netlify + GitHub)

Target domain: `https://tarzoshub.netlify.app`

## Build Settings (`netlify.toml`)

- **Build command**: `bun run build`
- **Publish directory**: `dist`
- **Functions directory**: `netlify/functions`
- **Node bundler**: `esbuild`

## Serverless Endpoints

| Storefront Path | Netlify Function | Purpose |
| --- | --- | --- |
| `/api/payment/config` | `/.netlify/functions/payment-config` | Public configuration & mode check (never exposes secrets) |
| `/api/payment/create-order` | `/.netlify/functions/create-order` | Firebase Auth verification, trusted price calculation, Razorpay order creation |
| `/api/payment/verify` | `/.netlify/functions/verify-payment` | Constant-time HMAC SHA256 verification + Razorpay API check |
| `/api/payment/webhook` | `/.netlify/functions/webhook` | Razorpay webhook receiver with HMAC SHA256 verification & idempotency |
| `/api/ai/chat` | `/.netlify/functions/jr-chat` | JR AI Shopping Assistant (tool calling, workflows, live catalog grounding) |
| `/api/ai/image-search` | `/.netlify/functions/image-search` | Visual product search (in-memory only, JPEG/PNG/WebP <= 4 MB) |
| `/api/products/search` | `/.netlify/functions/search-products` | Live catalog search endpoint |
| `/api/products/:id` | `/.netlify/functions/product-details` | Live catalog product details endpoint |

## Pre-Deploy Checklist

1. Configure all required environment variables in **Netlify Site Configuration → Environment variables** (see [ENVIRONMENT_VARIABLES.md](./ENVIRONMENT_VARIABLES.md)).
2. Confirm `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` belong to the same Razorpay account and mode (Test or Live), with no wrapping quotes or trailing whitespace.
3. Confirm `VITE_RAZORPAY_KEY_ID` matches `RAZORPAY_KEY_ID` so Razorpay Checkout matches server-created orders.
4. Set `RAZORPAY_WEBHOOK_SECRET` and point the Razorpay Dashboard webhook URL to `https://tarzoshub.netlify.app/api/payment/webhook` for `payment.captured` and `payment.failed` events.
5. Push to `main` (GitHub Actions CI validates typecheck, tests, audit, production build, Netlify Functions bundling, and frontend secret scan).
6. Do **not** switch `SECRETS_SCAN_OMIT_KEYS` to include any `*_SECRET` variable.

## Post-Deploy Verification

1. Load `https://tarzoshub.netlify.app/api/payment/config` and confirm `configured: true`, `invalidKeyFormat: false`, and expected `mode` (`test` or `live`).
2. Check response headers for `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.
3. Verify `/robots.txt` and `/sitemap.xml` return HTTP 200.
4. Complete one Test Mode Razorpay order and one Cash on Delivery order before enabling Live Mode keys.
