# JR — Personal AI Shopping Assistant (`TARZOSPHERE AI STORE`)

JR is the Gemini-powered shopping assistant integrated across the TARZOSPHERE AI STORE website (`https://tarzoshub.netlify.app`).

## Brand & Welcome Flow
- **Assistant Name:** `JR`
- **Subtitle:** `Your Personal AI Shopping Assistant`
- **Official Logo:** Transparent white-and-gold PNG (`/public/assets/aistudio/image_61873b75.png`) and compact orbital-T favicon/icon (`/public/assets/brand/tarzo-favicon.svg`).
- **Welcome Message:** `"Hi! I'm JR, your personal shopping assistant at TarzoSphere. I can help you discover products, compare prices, find deals and manage your orders. What are you looking for today?"`
- **Welcome Quick Actions (8):** `Find me a product`, `Today's best deals`, `Shop by budget`, `Compare products`, `Track my order`, `Returns and refunds`, `Gift suggestions`, `Contact support`.

## Architecture & Grounding
- **Backend AI Engine:** `server/gemini.ts` using `@google/genai` `ai.interactions.create` with `store: false`, `User-Agent: 'aistudio-build'`, and model from `process.env.GEMINI_MODEL || 'gemini-helium'`.
- **Allowlisted Server Tools (`server/jrTools.ts`):**
  1. `searchProducts`
  2. `getProductDetails`
  3. `compareProducts`
  4. `getBestDeals`
  5. `getTrendingProducts`
  6. `getStorePolicies`
  7. `getAvailableCoupons` (never fabricates fake promo codes)
  8. `checkStock`
  9. `getProductReviews`
- **API & Serverless Parity:**
  - Express (`server.ts`): `POST /api/ai/chat`, `POST /api/ai/image-search`, `POST /api/ai/admin-insights` (admin token required), `GET /api/products/search`, `GET /api/products/:id`.
  - Netlify Functions (`netlify/functions/`): `jr-chat.ts`, `image-search.ts`, `search-products.ts`, `product-details.ts`. Redirects configured in `netlify.toml` before SPA fallback.
- **No Hallucinations:** Prices (₹), discounts, ratings, stock counts, reviews, warranties, shipping windows, and orders are strictly grounded in live catalog records and Firestore.
- **Browser Fallback:** When backend endpoints are unreachable, `src/services/jrCatalogEngine.js` resolves catalog searches and workflow metadata locally without faking AI responses.

## Interactive Shopping & Support Features
- **Product Cards:** Image, title, INR price, strikethrough original price, discount %, star rating & review count, live stock, reason tagline, size selector (where applicable), **Add to Cart**, **Buy Now**, **View**, **Wishlist**, **Compare (2–4)**, and **Find Similar**.
- **Comparison Table:** Expandable side-by-side table inside chat comparing price, discount, rating, stock, warranty, delivery, returns, pros, and limitations.
- **Order & Support Workflows:** Authenticated customers can view real orders (`orderService.getUserOrders`), check 30-day return eligibility, and submit **Return / Refund**, **Cancellation**, **Payment Support**, or **General Support Tickets** directly into Firestore `contactMessages` with a real reference ticket ID.
- **Visual Search:** JPEG/PNG/WebP images up to 4 MB are analyzed in memory only (never stored in browser storage or database) and matched against the live catalog.
- **Voice Input & Read Aloud:** Browser Web Speech API (`en-IN`, `ta-IN`, `hi-IN`) with optional TTS readout (`Permissions-Policy: microphone=(self)` in `netlify.toml`).
- **SearchBar Integration:** Recent searches, voice mic button, visual search camera handoff, and **"Ask JR about ..."** action dispatch the `tarzo:open-jr` window event.
- **Admin AI Insights:** Read-only store summary draft in `AdminDashboard.jsx` computed from live Firestore order & catalog metrics; never mutates database records automatically.

## Security & Privacy
- `GEMINI_API_KEY`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` stay strictly server-side. Never create `VITE_GEMINI_API_KEY`.
- Prompt-injection, secret-extraction, and sensitive card/OTP/CVV/password messages are blocked deterministically by `detectSensitiveSecurityPrompt`.
- Chat memory is session-isolated in `sessionStorage` under `tarzo_jr_session_${uid || 'guest'}` with a header toggle to turn session memory off.
- Run `bun run test` to execute `tests/jr-assistant.test.ts` alongside payment, security, and SEO checks.
