# Bini Polo — High-Conversion Landing Site & Edge E-Commerce Platform

Ultra-fast, $0/month hosting e-commerce platform built with **Astro**, **Tailwind CSS**, **Hono**, and **Cloudflare Workers + D1**.

## Quick Local Preview

1. Create `.dev.vars` from `.dev.vars.example`:
   ```bash
   cp .dev.vars.example .dev.vars
   node scripts/hash-password.mjs "your-admin-password"
   # Paste the printed hash into ADMIN_PASSWORD_HASH inside .dev.vars
   ```
2. Apply local D1 database migrations & seed products:
   ```bash
   npx wrangler d1 migrations apply bini-polo-db --local
   node scripts/seed.mjs --local
   ```
3. Build & start local full-stack server (Frontend + API + Local D1):
   ```bash
   npm run dev
   ```
   Open in browser:
   - **Landing Page:** `http://127.0.0.1:8787/`
   - **Order Tracking:** `http://127.0.0.1:8787/track`
   - **Admin Dashboard:** `http://127.0.0.1:8787/admin`

## How to Change Prices, Products & Reviews
- **Prices, delivery fees, hotline, WhatsApp, combo offers, Order Bump:** Edit `packages/shared/site.config.ts` and rebuild (`npm run build`).
- **Customer Reviews:** Add real reviews to `content/reviews.json`. When empty (`[]`), the review section automatically hides.
- **Product Images:** Replace photos in `public/img/<product-id>/` once real studio photos with Bini Polo chest embroidery are ready (note: third-party laurel marks were removed from the spec-sheet crops).

## Running Tests
```bash
npm test          # Vitest unit tests (phone normalization + pricing engine)
npm run test:api  # Full Wrangler + local D1 integration tests
```

## Production Deployment ($0/month Cloudflare)
1. `npm i -g wrangler && wrangler login`
2. `wrangler d1 create bini-polo-db` → copy `database_id` into `wrangler.toml`
3. `npx wrangler d1 migrations apply bini-polo-db --remote`
4. `node scripts/seed.mjs --remote`
5. Set production secrets:
   ```bash
   wrangler secret put ADMIN_PASSWORD_HASH
   wrangler secret put JWT_SECRET
   wrangler secret put IP_HASH_SALT
   wrangler secret put STEADFAST_API_KEY
   wrangler secret put STEADFAST_SECRET
   wrangler secret put STEADFAST_WEBHOOK_SECRET
   wrangler secret put TELEGRAM_BOT_TOKEN
   wrangler secret put TELEGRAM_CHAT_ID
   wrangler secret put META_PIXEL_ID
   wrangler secret put META_CAPI_TOKEN
   ```
6. `npm run deploy`
7. Connect your custom domain in Cloudflare Dashboard → Workers & Pages, and set Steadfast webhook URL to `https://<your-domain>/api/webhooks/steadfast`.

