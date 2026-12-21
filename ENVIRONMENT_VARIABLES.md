# Environment Variables

Never commit real secrets, `.env` files, or Razorpay key exports (`rzp-key*.csv`). All server-side secrets belong in **Netlify Environment Variables** and **Google AI Studio Secrets**.

| Variable | Scope | Required | Description |
| --- | --- | --- | --- |
| `RAZORPAY_KEY_ID` | Server only (`server.ts`, `netlify/functions/*`) | Yes (online payments) | Razorpay Key ID (`rzp_test_...` or `rzp_live_...`). Used for Basic Auth to Razorpay APIs. |
| `RAZORPAY_KEY_SECRET` | Server only (`server.ts`, `netlify/functions/*`) | Yes (online payments) | Razorpay Key Secret. **Never** expose in frontend code, HTML, `dist/`, or logs. |
| `RAZORPAY_WEBHOOK_SECRET` | Server only (`server.ts`, `netlify/functions/webhook.ts`) | Recommended | Webhook signing secret configured in Razorpay Dashboard for `/api/payment/webhook`. |
| `VITE_RAZORPAY_KEY_ID` | Public frontend (Vite) | Yes (Checkout fallback) | Public Razorpay Key ID matching `RAZORPAY_KEY_ID`. Only the Key ID (never the secret). |
| `GEMINI_API_KEY` | Server only (`server.ts`, `netlify/functions/*`) | Optional (AI features) | Server-side key for JR Assistant, visual image search, AI Smart Search, review summaries, and admin insights. |
| `GEMINI_MODEL` | Server only (`server.ts`, `netlify/functions/*`) | Optional | Gemini model alias used by `ai.interactions.create` (defaults to `gemini-helium`). |
| `APP_URL` | Server | Optional | Deployed origin URL used in CORS allowlist checks. |
| `ALLOWED_ORIGINS` | Server | Optional | Comma-separated additional allowed origins for CORS. |

## Netlify Secrets Scanning

`netlify.toml` sets:

```toml
SECRETS_SCAN_OMIT_KEYS = "VITE_RAZORPAY_KEY_ID,RAZORPAY_KEY_ID"
```

This omits only the intentionally public Key ID variables. `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` remain strictly protected by Netlify Secrets Scanning.
