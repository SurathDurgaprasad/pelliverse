# pelliverse

A Telugu + English wedding invitation website for a **made-up couple**, Sravya & Kiran (13 February 2027,
Rajahmundry: fictional venue, people and phone numbers).

- **Static front end** (`web/`, plain HTML/CSS/ES modules, no build step). Telugu/English toggle, event
  schedule (Haldi, Pelli, Reception), venue, RSVP, and a gift option. The invitation opens with carved temple
  doors swinging apart onto gold light and falling petals (artwork drawn in code in `web/js/art.js`), and shows
  a live countdown and an Add to Google Calendar link.
- **Personal guest links** `/i/<token>`: each guest has an unguessable 32-character token (192 random bits).
  The page shows their name and **only the events they are invited to**.
- **RSVP**: attending yes/no, headcount (capped at the guest's `allowed_count`), meal preference, message.
  Validated in the browser **and** again on the server, with a database trigger and constraints as a third layer.
- **API** as a Cloudflare Worker in TypeScript (`worker/`, `wrangler.toml`).
- **Supabase** schema with row level security (`supabase/migrations`, `supabase/seed.sql`).
- **Razorpay gifts**: the server creates the order and verifies the payment signature server-side. Only a
  verified payment is marked paid.
- **Packages and ordering** (`/pricing`, carried over from the cloud build): four invitation packages
  (Basic ₹699, Premium ₹1,499, Cinematic ₹2,999, Luxury ₹4,999). Prices are set by the server
  (`worker/src/packages.ts`); the couple pays once through Razorpay.
- **Razorpay webhook** confirms package orders and gifts server-to-server (backs up the browser's verify call),
  **admin order list** behind a bearer token, and **`/api/health`**.

> **Telugu text needs native-speaker review.** All 83 Telugu strings were written by a non-native (AI-assisted)
> author. They are listed in [NATIVE_REVIEW.md](NATIVE_REVIEW.md) with the status *needs native-speaker review*.
> All Telugu lives in `web/js/i18n.js`. There is no Hindi or Tamil text.

## Setup

Requirements: Node 24 (tested on 24.15.0; Node 22.18+ also strips TypeScript types, which the dev server
needs). Python 3 is optional and only used for the SQL parse check. Everything installs locally; nothing is
installed globally. Commands are the same in PowerShell, bash and zsh unless shown separately.

```sh
npm install
npm test             # full test suite (vitest)
npm run typecheck    # tsc for the Worker source and the tests
```

Optional SQL syntax check with the real PostgreSQL parser:

```powershell
# Windows (PowerShell)
python -m venv .venv
.venv\Scripts\python -m pip install pglast
.venv\Scripts\python -I scripts/check-sql.py
```

```sh
# Linux / macOS
python3 -m venv .venv
.venv/bin/python -m pip install pglast
.venv/bin/python -I scripts/check-sql.py
```

## Usage (local, fully offline-capable)

```powershell
npm run dev                  # http://localhost:8787
$env:OFFLINE=1; npm run dev  # PowerShell: same, but skips loading Google Fonts
```

```sh
OFFLINE=1 npm run dev        # Linux / macOS equivalent
```

The dev server (`scripts/dev-server.mjs`) serves `web/` and runs the real Worker request handler in-process
against an **in-memory fake database** and a **fake Razorpay client**. It never calls Supabase or Razorpay.
It prints the packages page (`/pricing`) and two sample guest links:

- `/i/LkS9vQ2mXr7tPw4bYh1nZc8dFj3gKa6e` (Lakshmi Aunty & Family, up to 4 people, all three events)
- `/i/Rv5TqW8zNc2mHp7xLb4sYd9fGk1jVa3u` (Ravi Teja, 1 person, reception only)

"Send gift" opens a **mock** checkout (a browser confirm dialog). The dev server signs the mock payment with a
throwaway secret that is generated fresh on every start. Add `?tamper=1` to a guest link to simulate a forged
signature; the server then rejects it and the payment stays unpaid. The `/pricing` order form uses the same mock
checkout. Stop the server with Ctrl+C.

## Environment variables

Secrets come from the environment only. See [.env.example](.env.example) (placeholders only).

| Variable | Where | Purpose |
|---|---|---|
| `SUPABASE_URL` | Worker secret | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Worker secret | Service-role key, used **only** inside the Worker (bypasses RLS) |
| `RAZORPAY_KEY_ID` | Worker secret | Public key id, returned to the browser to open checkout |
| `RAZORPAY_KEY_SECRET` | Worker secret | Used for order creation and HMAC signature verification. Never sent to the browser |
| `RAZORPAY_WEBHOOK_SECRET` | Worker secret | Verifies `X-Razorpay-Signature` on `/api/razorpay/webhook` |
| `ADMIN_TOKEN` | Worker secret | Bearer token (24+ characters) for `GET /api/admin/orders` |
| `ALLOWED_ORIGINS` | `wrangler.toml` `[vars]` | Comma-separated browser origins allowed by CORS. POSTs that carry any other `Origin` get 403, so include the live site's origin |

If the Supabase variables are missing, the Worker answers `503 database_not_configured`. If the Razorpay
variables are missing, gift and order endpoints answer `503 payments_not_configured`; without the webhook secret
the webhook answers `503 webhook_not_configured`; without an `ADMIN_TOKEN` of 24+ characters admin calls get 401.
In every case it fails closed: nothing is ever marked paid without the secret. `/api/health` still answers
(booleans only) so a fresh deploy can be checked.

## Architecture

```
browser (web/)                      Cloudflare Worker (worker/src)                Supabase (Postgres + RLS)
 index.html + js modules  --fetch-->  index.ts  (wires real deps from env)
  i18n.js   te/en strings             app.ts    router + handlers  --DataStore-->  supabase-store.ts (PostgREST)
  router.js /i/<token>                validation.ts (server rules)                 weddings, guests, events,
  rsvp-form.js client rules           razorpay.ts  HMAC verify + order client      guest_events, rsvps,
  gift.js   gift flow                 packages.ts  server price list               gift_payments, package_orders
  checkout.js Razorpay loader         token.ts     guest token generator
 pricing.html + pricing.js                          |
  order.js  package order flow                      +--RazorpayClient--> api.razorpay.com (production only)
  packages.js prices shown
```

- **Dependency injection.** `createApp({ store, razorpay, env })` takes a `DataStore` (`worker/src/data.ts`)
  and a `RazorpayClient`. Production passes `SupabaseStore` and `createRazorpayClient`. Tests and the dev server
  pass `MemoryStore` and `FakeRazorpay` from `worker/test/fakes/`.
- **Routes**
  - `GET /api/invite/:token` returns the guest's name, allowed count, their events and any existing RSVP.
    It never returns the token or internal ids. A malformed token gets a 404 without touching the database.
  - `POST /api/rsvp` takes `{ token, attending, headcount, meal, message }` and upserts one RSVP per guest.
  - `POST /api/gift/order` takes `{ token, amount }` (whole rupees, 101 to 100000). It creates the Razorpay order,
    stores a `created` row and returns `{ order_id, amount_paise, currency, key_id }`.
  - `POST /api/gift/verify` takes `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }`. The server
    looks up the order *it* created, then computes HMAC-SHA256 of `order_id|payment_id` with
    `RAZORPAY_KEY_SECRET` and compares it in constant time. Only a match marks the row `paid`. Any
    `status`/`verified` fields sent by the client are ignored. Repeating the call with the same payment is
    idempotent; a second, different payment returns 409.
  - `POST /api/order` takes `{ package, name, phone, email?, wedding_date?, note? }`, looks the price up in
    `worker/src/packages.ts` (any amount sent by the browser is ignored), creates the Razorpay order and stores a
    `created` row in `package_orders`. `POST /api/order/verify` works exactly like the gift verify.
  - `POST /api/razorpay/webhook` (server to server). Checks HMAC-SHA256 of the raw body with
    `RAZORPAY_WEBHOOK_SECRET` (401 on mismatch). `order.paid` / `payment.captured` mark the package order or gift
    paid when the paid amount covers it; `payment.failed` marks a still-`created` package order `failed`.
  - `GET /api/admin/orders?status=created|paid|failed&limit=1..200` with `Authorization: Bearer <ADMIN_TOKEN>`,
    newest first.
  - `GET /api/health` returns `{ ok, database, payments, webhook }` as booleans.
  - All browser POSTs must be `application/json` (415 otherwise) and, when they carry an `Origin`, come from
    `ALLOWED_ORIGINS` (403 otherwise). This blocks cross-site form posts.
- **Database access model.** RLS is enabled on all seven tables. `package_orders` (customer phones and
  emails) has no policies and no grants for `anon` or `authenticated`: only the Worker reads or writes it. The `anon` role has no privileges at all, so
  browsers cannot read tokens or write payments. Authenticated hosts (`weddings.owner_id = auth.uid()`) can
  manage their guests and events and **read** RSVPs and payments. Only the Worker's service role writes RSVPs
  and payments. A trigger enforces `headcount <= allowed_count`, and check constraints make `paid` require a
  payment id.
- **Hosting.** One Cloudflare Worker serves `web/` as static assets and runs only for `/api/*`
  (`wrangler.toml`). `web/_redirects` maps `/i/*` to `index.html` and works on Workers static assets and on
  Cloudflare Pages. If the site and API ever live on different origins, set `<meta name="pelliverse-api">` in
  `index.html` and `pricing.html` to the Worker URL.

## Deploying (owner action, not done here)

This repo never ran `wrangler login` or `wrangler deploy`, and no Supabase project or Razorpay account was
created. [HOSTING-PLAN.md](HOSTING-PLAN.md) has the stack, costs, accounts and the step-by-step deploy.
In short, the owner would:

1. Create a Supabase project and apply `supabase/migrations/*.sql` in order (`seed.sql` only for a demo).
2. Set the secrets above with `npx wrangler@4 secret put <NAME>` (Wrangler is not a dependency here), add the live
   origin to `ALLOWED_ORIGINS`, then `npx wrangler@4 deploy`.
3. Point the Razorpay webhook at `/api/razorpay/webhook`.
4. Replace the sample guest tokens with fresh ones from `generateGuestToken()` (`worker/src/token.ts`).
5. Have the Telugu strings in NATIVE_REVIEW.md reviewed by a native speaker.

## Not carried over from the cloud build

The cloud build (`main` history) also had a self-serve **studio** (live phone preview, three animated opening
templates, QR code) that **published each couple's invitation to R2**, with HMAC name-based guest links and
admin endpoints to create and publish couples. That is a second, different way to store and render invitations
than this codebase's Supabase guests/events model, so it was not merged in. Porting it means adding a host
editor for weddings, events and guests on top of `DataStore`; it is listed as an open item.

See [TESTING.md](TESTING.md) for test coverage and known gaps.
