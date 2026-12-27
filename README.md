# pelliverse

A Telugu + English wedding invitation website for a **made-up couple**, Sravya & Kiran (13 February 2027,
Rajahmundry: fictional venue, people and phone numbers).

- **Static front end** (`web/`, plain HTML/CSS/ES modules, no build step). Telugu/English toggle, event
  schedule (Haldi, Pelli, Reception), venue, RSVP, and a gift option.
- **Personal guest links** `/i/<token>`: each guest has an unguessable 32-character token (192 random bits).
  The page shows their name and **only the events they are invited to**.
- **RSVP**: attending yes/no, headcount (capped at the guest's `allowed_count`), meal preference, message.
  Validated in the browser **and** again on the server, with a database trigger and constraints as a third layer.
- **API** as a Cloudflare Worker in TypeScript (`worker/`, `wrangler.toml`).
- **Supabase** schema with row level security (`supabase/migrations`, `supabase/seed.sql`).
- **Razorpay gifts**: the server creates the order and verifies the payment signature server-side. Only a
  verified payment is marked paid.

> **Telugu text needs native-speaker review.** All 71 Telugu strings were written by a non-native (AI-assisted)
> author. They are listed in [NATIVE_REVIEW.md](NATIVE_REVIEW.md) with the status *needs native-speaker review*.
> All Telugu lives in `web/js/i18n.js`. There is no Hindi or Tamil text.

## Setup

Requirements: Node 24 (tested on 24.15.0). Python 3.14 is optional and only used for the SQL parse check.
Everything installs locally; nothing is installed globally.

```powershell
npm install
npm test             # full test suite (vitest)
npm run typecheck    # tsc for the Worker source and the tests
```

Optional SQL syntax check with the real PostgreSQL parser:

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install pglast
.venv\Scripts\python -I scripts/check-sql.py
```

## Usage (local, fully offline-capable)

```powershell
npm run dev                  # http://localhost:8787
$env:OFFLINE=1; npm run dev  # same, but skips loading Google Fonts
```

The dev server (`scripts/dev-server.mjs`) serves `web/` and runs the real Worker request handler in-process
against an **in-memory fake database** and a **fake Razorpay client**. It never calls Supabase or Razorpay.
It prints two sample guest links:

- `/i/LkS9vQ2mXr7tPw4bYh1nZc8dFj3gKa6e` (Lakshmi Aunty & Family, up to 4 people, all three events)
- `/i/Rv5TqW8zNc2mHp7xLb4sYd9fGk1jVa3u` (Ravi Teja, 1 person, reception only)

"Send gift" opens a **mock** checkout (a browser confirm dialog). The dev server signs the mock payment with a
throwaway secret that is generated fresh on every start. Add `?tamper=1` to a guest link to simulate a forged
signature; the server then rejects it and the payment stays unpaid. Stop the server with Ctrl+C.

## Environment variables

Secrets come from the environment only. See [.env.example](.env.example) (placeholders only).

| Variable | Where | Purpose |
|---|---|---|
| `SUPABASE_URL` | Worker secret | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Worker secret | Service-role key, used **only** inside the Worker (bypasses RLS) |
| `RAZORPAY_KEY_ID` | Worker secret | Public key id, returned to the browser to open checkout |
| `RAZORPAY_KEY_SECRET` | Worker secret | Used for order creation and HMAC signature verification. Never sent to the browser |
| `ALLOWED_ORIGINS` | `wrangler.toml` `[vars]` | Comma-separated browser origins allowed by CORS |

If the Supabase variables are missing, the Worker answers `503 database_not_configured`. If the Razorpay
variables are missing, gift endpoints answer `503 payments_not_configured`. In both cases it fails closed:
nothing is ever marked paid without the secret.

## Architecture

```
browser (web/)                      Cloudflare Worker (worker/src)                Supabase (Postgres + RLS)
 index.html + js modules  --fetch-->  index.ts  (wires real deps from env)
  i18n.js   te/en strings             app.ts    router + handlers  --DataStore-->  supabase-store.ts (PostgREST)
  router.js /i/<token>                validation.ts (server rules)                 weddings, guests, events,
  rsvp-form.js client rules           razorpay.ts  HMAC verify + order client      guest_events, rsvps, gift_payments
  gift.js   gift flow                 token.ts     guest token generator
  checkout.js Razorpay loader                       |
                                                    +--RazorpayClient--> api.razorpay.com (production only)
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
- **Database access model.** RLS is enabled on all six tables. The `anon` role has no privileges at all, so
  browsers cannot read tokens or write payments. Authenticated hosts (`weddings.owner_id = auth.uid()`) can
  manage their guests and events and **read** RSVPs and payments. Only the Worker's service role writes RSVPs
  and payments. A trigger enforces `headcount <= allowed_count`, and check constraints make `paid` require a
  payment id.
- **Hosting.** `web/` is a static site. `web/_redirects` (Cloudflare Pages style) maps `/i/*` to `index.html`.
  Set `<meta name="pelliverse-api">` in `index.html` to the Worker URL if the site and API live on different
  origins.

## Deploying (owner action, not done here)

This repo never ran `wrangler login` or `wrangler deploy`, and no Supabase project or Razorpay account was
created. To go live, the owner would:

1. Create a Supabase project, then apply `supabase/migrations/*.sql` (and `seed.sql` only for a demo).
2. Run `npx wrangler secret put` for each secret above, then `npx wrangler deploy`. Wrangler is not a dependency
   here; it would be installed locally.
3. Replace the sample guest tokens with fresh ones from `generateGuestToken()` (`worker/src/token.ts`).
4. Have the Telugu strings in NATIVE_REVIEW.md reviewed by a native speaker.

See [TESTING.md](TESTING.md) for test coverage and known gaps.
