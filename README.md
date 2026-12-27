# PelliVerse

Animated Telugu and English wedding invitation studio: a landing page with ordering, a studio, and one invitation page per couple with personal guest links and RSVP.

```
site/              static site served by Cloudflare (no build step)
  index.html       landing (#home), studio (#studio), sample invitation (#invite)
  invite.html      a couple's live invitation at /i/<couple>?g=<guest token>
  app.js           renderer, studio, RSVP, Razorpay checkout
  data.js          templates, prices shown on the page, Telugu/English strings, sample couple
  styles.css, lib/qrcode.js (qrcode-generator 1.4.4, MIT)
worker/src/        Cloudflare Worker: /api/*, /i/*, /c/*
supabase/schema.sql  database tables
test/              node --test tests for the Worker
wrangler.toml      Worker, static assets and R2 config
HOSTING-PLAN.md    stack, costs, accounts, deploy order
```

## How it works
- The site works on its own as a demo: with no server, RSVPs and orders are kept in the browser.
- When `/api/health` answers, the order button creates a Razorpay order on the server and opens Razorpay Checkout; the payment is confirmed by signature, and again by webhook.
- Prices are set on the server (`worker/src/packages.js`). Keep `site/data.js` in step for display.
- A couple's settings live in Supabase. Publishing copies them to R2, so the invitation keeps working even if the database is paused. The guest list is never sent to browsers: each guest gets a token, and the page only learns that one guest's name.
- All tables have row level security on with no policies; only the Worker, holding the service key, can read or write.

## API
| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | /api/health | anyone | is the server configured |
| POST | /api/order | site | create order + Razorpay order |
| POST | /api/order/verify | site | confirm Checkout signature, mark paid |
| POST | /api/razorpay/webhook | Razorpay | `order.paid`, `payment.captured`, `payment.failed` |
| POST | /api/rsvp | guests | save a reply for a published couple |
| GET | /c/<couple>.json?g= | invitation page | published settings + that guest's name |
| GET | /i/<couple> | guests | the invitation page |
| GET | /api/admin/orders | admin | latest orders |
| POST | /api/admin/couples | admin | create or update a couple `{slug, config, orderId}` |
| POST | /api/admin/couples/<couple>/publish | admin | publish and get guest links |
| GET | /api/admin/couples/<couple>/rsvps | admin | replies |

Admin calls need `Authorization: Bearer <ADMIN_TOKEN>`. Example, with the token in your shell only:
```
curl -H "Authorization: Bearer $ADMIN_TOKEN" https://<your-domain>/api/admin/orders
```

## Run and test
```
npm install
npm test            # Worker tests
npm run check       # wrangler dry-run build, needs no account
npx wrangler dev    # local server at http://localhost:8787
```

## Configure (Cloudflare dashboard, never in git)
Vars in `wrangler.toml`: `SITE_URL`, `SUPABASE_URL`, `RAZORPAY_KEY_ID`.
Secrets: `SUPABASE_SERVICE_KEY`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `ADMIN_TOKEN` (24+ random characters), `LINK_SECRET` (24+ random characters; changing it breaks guest links already sent).
Razorpay webhook URL: `https://<your-domain>/api/razorpay/webhook`, events `order.paid`, `payment.captured`, `payment.failed`.
Create the R2 bucket `pelliverse-pages`. Run `supabase/schema.sql` in the Supabase SQL editor.

## Before launch
- Native-speaker proofread of every Telugu line in `site/data.js`.
- Terms, privacy (guest names and phone numbers) and refund pages; Razorpay needs them for KYC.
- A Cloudflare rate-limiting rule on `/api/rsvp` and `/api/order`.
- FAQ answers on the landing page are proposals to confirm.
- Replace `pelliverse.example` (demo links in the studio) with the real domain.
