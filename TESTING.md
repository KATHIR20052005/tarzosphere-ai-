# Testing & Quality Assurance

## Automated Checks

Run all checks locally:

```bash
bun run lint        # TypeScript typecheck (tsc --noEmit)
bun run test        # Node test runner via tsx (tests/*.test.ts)
bun audit           # Dependency vulnerability check
bun run build       # Production Vite build
```

Bundle Netlify Functions locally:

```bash
npx esbuild netlify/functions/create-order.ts netlify/functions/verify-payment.ts netlify/functions/payment-config.ts netlify/functions/webhook.ts netlify/functions/jr-chat.ts netlify/functions/search-products.ts netlify/functions/product-details.ts netlify/functions/image-search.ts \
  --bundle --platform=node --format=cjs --outdir=/tmp/nf-check --external:node:*
```

Scan frontend bundle for secrets:

```bash
grep -rnE "GEMINI_API_KEY|VITE_GEMINI_API_KEY|RAZORPAY_KEY_SECRET|RAZORPAY_WEBHOOK_SECRET|rzp_live_|rzp_test_" dist/
```

## Covered Automated Tests

- `tests/jr-assistant.test.ts`:
  - Exact JR welcome message, 8 quick suggestions, and 9 allowlisted server tools.
  - Product search, Indian budget parsing (`10k`, `25k`, `1 lakh`, `1.5 lakh`), Tanglish queries, and spelling corrections.
  - Interactive workflows (`refund_flow`, `cancel_flow`, `track_order_flow`, `payment_support_flow`, `support_ticket_flow`) and honest coupon handling.
  - Positional memory (`compare first and second`, `add the second one to cart`) and out-of-stock cart guard.
  - Prompt-injection / secret / OTP / CVV security shield and invalid image MIME rejection.
- `tests/security-and-payment.test.ts`:
  - Credential whitespace/quote/zero-width stripping and internal `MY_` substring preservation.
  - Placeholder and malformed Razorpay Key ID rejection.
  - Constant-time HMAC SHA256 acceptance and tamper/format rejection.
  - Webhook handler HTTP method guard, bad-signature rejection, and duplicate-event deduplication.
  - Free delivery threshold and shipping fee calculations.
  - Customer input validation and payment method normalization.
- `tests/seo-and-config.test.ts`:
  - `netlify.toml` security headers, webhook redirect, and secret-omission guardrails.
  - `public/robots.txt` and `public/sitemap.xml` completeness and private route protection.
  - `.env.example` contains no real keys or secrets.

## Manual QA Checklist

- Verify responsive rendering and zero horizontal overflow across mobile (`320px–430px`), tablet (`768px–820px`), laptop (`1024px–1440px`), and desktop (`1536px–3840px`).
- Confirm sticky Add to Cart / Buy Now bar on mobile PDP does not overlap bottom nav or JR Assistant button.
- Confirm header search autocomplete navigates cleanly with mouse and keyboard (`ArrowDown`, `ArrowUp`, `Enter`, `Escape`).
- Confirm Cash on Delivery checkout works end-to-end without affecting Razorpay flows.
- Confirm Test Mode Razorpay order creation, cancellation, failure handling, and successful verification on Netlify.
