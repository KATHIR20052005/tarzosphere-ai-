# TARZOSPHERE AI STORE

**Shop Smarter. Discover Better.**

A responsive React + Vite e-commerce storefront backed by Firebase Authentication, Cloud Firestore, Gemini-powered discovery tools (JR Assistant, smart search, review summaries), and Razorpay online checkout with Cash on Delivery support.

Live production URL: `https://tarzoshub.netlify.app`

## Key Features

- Responsive storefront spanning `320px` mobile up to `3840px` ultrawide displays (`width: min(95%, 1800px)` desktop layout and adaptive 1–7 column product grid).
- Mobile-first UX: sticky header, horizontal category strip, swipeable hero banner with pause/play control, bottom navigation (`Home | Categories | Search | Wishlist | Cart`), collapsible mobile filter & sort drawer, and sticky Add to Cart / Buy Now bar on product pages.
- Header search autocomplete powered by the live product catalog with keyboard navigation.
- Complete storefront routes including `/category/:slug`, `/search`, `/forgot-password`, `/privacy-policy`, `/terms-and-conditions`, `/shipping-policy`, `/refund-policy`, and `/returns`.
- Firebase Auth + Cloud Firestore persistence for profiles, carts, wishlists, browsing history, reviews, and orders.
- Dual payment options: Razorpay online checkout (server-side order creation + HMAC SHA256 verification + webhook handler) and Cash on Delivery (COD).
- SEO ready: dynamic titles/descriptions/canonical URLs, `noindex` on private routes, `Organization`/`WebSite`/`Product`/`BreadcrumbList` JSON-LD, `public/robots.txt`, and `public/sitemap.xml`.

## Local Development

```bash
bun install
bun run dev
```

The development server runs on `http://localhost:3000`.

## Scripts

- `bun run dev` — Start Express + Vite dev server (`server.ts`).
- `bun run build` — Build production frontend bundle to `dist/`.
- `bun run lint` — Run TypeScript typechecking (`tsc --noEmit`).
- `bun run test` — Run automated unit, security, and config tests (`tsx --test tests/*.test.ts`).
- `bun audit` — Check dependency vulnerabilities.

## Documentation

- [DEPLOYMENT.md](./DEPLOYMENT.md) — Netlify deployment steps & checklist.
- [ENVIRONMENT_VARIABLES.md](./ENVIRONMENT_VARIABLES.md) — Required runtime and build variables.
- [SECURITY.md](./SECURITY.md) — Security architecture, headers, and hardening notes.
- [TESTING.md](./TESTING.md) — Verification matrix and commands.
- [AI_ASSISTANT.md](./AI_ASSISTANT.md) — JR AI Shopping Assistant architecture, tools, workflows, and privacy.
- [ROLLBACK.md](./ROLLBACK.md) — Instant rollback procedure for Netlify and GitHub.
