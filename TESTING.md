# Testing pelliverse

## How to run

```sh
npm install
npm test             # vitest run: all 18 test files, 147 tests
npm run typecheck    # tsc --noEmit for worker/src, then for worker/test (node + workers types)
# optional, real PostgreSQL parser over every .sql file:
#   Windows:       python -m venv .venv; .venv\Scripts\python -m pip install pglast; .venv\Scripts\python -I scripts/check-sql.py
#   Linux / macOS: python3 -m venv .venv && .venv/bin/python -m pip install pglast && .venv/bin/python -I scripts/check-sql.py
```

The tests make **no network calls**. Supabase is replaced by an in-memory `DataStore` fake, or by PGlite
(PostgreSQL compiled to WASM, running in-process) for the schema/RLS tests. Razorpay is replaced by a fake
client or a fake `fetch`. Worker handlers are tested as plain fetch-handler unit tests
(`createApp(deps)(request)`). `@cloudflare/vitest-pool-workers` was not used: plain handler tests cover the
same code without installing workerd.

## Run on 2026-12-29 (UI redesign, branch `ui-redesign`)

Same setup as the run below (Node 22.24, no `node_modules`, local vitest stand-in on Node's test runner, not
committed). Before the redesign: web 40/40, worker 93/93 (rls not run). After: web **42/42** (new
`web/test/art.test.js`, 2 tests), worker **93/93**; rls.test.ts (PGlite), `npm test`, `npm run typecheck` and
the SQL check were not run. Dev server smoke test with curl: `/`, `/pricing`, a guest link and every asset 200;
`OFFLINE=1` still swaps the Google Fonts link; invite, RSVP and order calls answer as before. No browser was
available, so neither page was seen rendered or clicked through.

## Run on 2026-12-29 (after merging the cloud build's ordering, webhook and admin pieces)

Run on Linux with Node 22.24 and **no `node_modules`** (installs were not allowed in that session), so
vitest, tsc and PGlite were not available:

- 16 of the 17 test files (133 of 145 tests) were run with Node's own test runner and a small local stand-in
  for the vitest API (not committed): **133 passed, 0 failed**. `worker/test/rls.test.ts` (12 tests) needs
  PGlite and was not run as a file. Instead the same checks (plus the new `package_orders` ones) were run as SQL
  against a throwaway **real PostgreSQL 16** with the Supabase shim, both migrations and the seed: all passed.
- Not run: `npm test` itself (vitest), `npm run typecheck` (tsc), `scripts/check-sql.py` (pglast). Run these
  after `npm install` before relying on this branch.
- Dev server smoke test with curl: `/pricing` 200 with the mock checkout swapped in, `/api/health`, an order
  created at the server price (a client `amount` was ignored), mock-signed verify returned `paid`, a POST from
  another origin got 403, a `text/plain` POST got 415.
- Mutation check: removing the webhook's amount check or the origin guard made 2 tests fail. Restored.

| Test file | Tests |
|---|---|
| worker/test/api.test.ts | 26 |
| worker/test/orders.test.ts (new: orders, webhook, admin, health, POST guard) | 22 |
| worker/test/razorpay-signature.test.ts | 11 |
| worker/test/razorpay-client.test.ts | 2 |
| worker/test/validation.test.ts | 13 |
| worker/test/token.test.ts | 2 |
| worker/test/supabase-store.test.ts | 8 |
| worker/test/entry.test.ts | 1 |
| worker/test/schema.test.ts | 8 |
| worker/test/rls.test.ts | 12 |
| web/test/rsvp-form.test.js | 9 |
| web/test/gift.test.js | 5 |
| web/test/order.test.js (new) | 12 |
| web/test/packages.test.js (new) | 4 |
| web/test/i18n.test.js | 6 |
| web/test/router.test.js | 2 |
| web/test/format.test.js | 2 |
| web/test/art.test.js (new) | 2 |
| **Total** | **147** |

## Earlier run: 2026-12-27 (before the merge)

```
npm test  (vitest 5.1.2, Node 24.15.0, Windows 11)
 Test Files  14 passed (14)
      Tests  101 passed (101)
   Duration  2.57s        exit code 0, process exited by itself (wall time 8s)

npm run typecheck   -> no errors (both projects)
scripts/check-sql.py -> OK supabase/migrations/20261227000000_init.sql (29 statements)
                        OK supabase/seed.sql (5 statements)
```

| Test file | Tests | Pass |
|---|---|---|
| worker/test/razorpay-signature.test.ts | 11 | 11 |
| worker/test/razorpay-client.test.ts | 2 | 2 |
| worker/test/validation.test.ts | 13 | 13 |
| worker/test/token.test.ts | 2 | 2 |
| worker/test/api.test.ts | 26 | 26 |
| worker/test/supabase-store.test.ts | 6 | 6 |
| worker/test/entry.test.ts | 1 | 1 |
| worker/test/schema.test.ts | 6 | 6 |
| worker/test/rls.test.ts | 10 | 10 |
| web/test/rsvp-form.test.js | 9 | 9 |
| web/test/gift.test.js | 5 | 5 |
| web/test/i18n.test.js | 6 | 6 |
| web/test/router.test.js | 2 | 2 |
| web/test/format.test.js | 2 | 2 |
| **Total** | **101** | **101 (0 failed)** |

## What is covered

- **Razorpay signature (server-side).** Covers an RFC 4231 HMAC-SHA256 vector, a valid signature, a tampered
  signature, a signature issued for a **wrong order id**, a wrong secret, a **missing secret** (fails closed),
  malformed or short signatures, and the constant-time compare (equal, unequal, different lengths).
- **Gift API.** An order is created through the injected client and stored as `created`. The key secret never
  appears in responses. Invalid amounts are rejected, and so are unknown guests. 503 when keys are missing,
  502 when the provider fails. Verify returns: `paid` only on a valid signature, 400 on tampered or wrong-order
  signatures (both orders stay `created`), 404 on an unknown order, and 503 when the secret is missing (row stays
  `created`). Client-sent `status: "paid"` is ignored. Re-verifying the same payment is idempotent; a different
  payment gets 409.
- **Invite API.** Returns the guest's name, allowed count and only their events. No token or internal-id leak.
  404 for unknown tokens, and malformed tokens are rejected before any DB lookup. Existing RSVPs are pre-filled.
  Responses are `no-store`, and CORS is allowed only for listed origins.
- **RSVP API and validation.** Headcount is capped at `allowed_count` on the server. Also covered: declines
  normalised to 0, upsert instead of duplicate, bad JSON, the 500-character message limit, and meal enum.
  Internal errors return a generic 500, and the log omits the error message.
- **Client validation** mirrors the server rules (same cases), and so does the payload builder.
- **Package orders** (`orders.test.ts`, `order.test.js`, `packages.test.js`). The price comes from the server
  list and a client-sent amount is ignored; field validation (unknown package, name, phone, email, real calendar
  dates, note length); 503 without keys, 502 when Razorpay fails; verify marks paid only on a valid signature,
  is idempotent, 409s a second payment, and a gift order id is not accepted as a package order. Client rules are
  checked case by case against the server's validator, and the prices shown on `/pricing` must equal the
  server's.
- **Razorpay webhook.** Valid signature marks a package order or a gift paid once; forged, wrongly keyed or
  missing signatures get 401 and change nothing; no secret gives 503; an amount below the order is not marked
  paid; `payment.failed` marks a `created` order failed and a later success still counts.
- **Admin and health.** Bearer token must match exactly; a missing or short `ADMIN_TOKEN` refuses everyone;
  orders list newest first with a status filter. `/api/health` returns booleans only, also before Supabase is
  configured.
- **POST guard.** Non-JSON bodies get 415 and POSTs from an unlisted origin get 403.
- **Client gift flow.** Success is shown only when the server says `paid`. A server rejection is shown as a
  failure even if checkout "succeeded". Cancel never calls verify.
- **Supabase data access.** PostgREST URLs and service-role headers are checked, plus URL-encoding, upsert on
  conflict, "mark paid only where status = created", and a generic error on HTTP failure.
- **Schema, executed in PGlite.** The migration and seed run on real Postgres. RLS is on for all 7 tables. Nobody but the service role can read or
  insert `package_orders`; unknown packages and a `paid` order without a payment id are rejected. `anon`
  cannot read guests or update payments. A host sees only their wedding's guests; a stranger sees none. Hosts
  can read but not write RSVPs and payments. DB-level checks: the headcount trigger, `paid` requires a payment
  id, and the token format.
- **Static checks.** The seed uses only `+91 90000 000XX` phones and `example.com` emails. No Telugu outside
  `i18n.js`. The Telugu and English dictionaries have identical keys. **Every Telugu string appears in
  NATIVE_REVIEW.md with "needs native-speaker review".**

### Mutation checks done (to prove the tests can fail)
- Disabling RLS on `guests` and dropping the `revoke ... from anon` made 5 tests fail. Restored.
- Making the signature compare always return true made 8 tests fail. Restored.

## Manual checks done (2026-12-27)

- Ran `scripts/dev-server.mjs` (in-memory data, mock payments) and used curl to check:
  - pages return 200 for `/`, `/i/<token>` and the assets;
  - path traversal (`/../package.json`) returns 404;
  - the invite JSON for a 1-seat guest shows only the reception;
  - an RSVP over the cap returns `exceeds_allowed`;
  - a valid RSVP is saved;
  - a gift order is created;
  - verify with a tampered mock signature returns `invalid_signature`, and with the valid one returns `paid`;
  - the CORS preflight returns 204 with the allowed origin.
- Headless Edge screenshots of the public page (1280px, Telugu) and a guest page (520px) were checked by eye.
  The layout, thoranam, timeline, greeting and RSVP form render as intended.
- The server and all browser processes were stopped afterwards. Nothing is left running.

## Known gaps

- **Telugu copy is unreviewed** (83 strings; see NATIVE_REVIEW.md).
- No automated browser/E2E tests: no Playwright here, and its MCP server was unavailable. `web/js/app.js`
  (DOM wiring) is exercised only manually. The language toggle click, form error display and mock-checkout
  dialog were not clicked through in a real browser. The 420px screenshot was cropped by headless Edge's
  minimum window width, so true small-phone widths (360px) are unverified.
- The Worker is not run under `workerd` (no `wrangler dev`, no vitest-pool-workers). Handler logic uses only
  Web-standard APIs (`Request`, `Response`, `crypto.subtle`), but runtime-specific differences are untested.
- PGlite stands in for Supabase: the `auth` schema, roles and default grants are a minimal shim
  (`worker/test/fakes/supabase-shim.ts`), not the real Supabase platform.
- The real `createRazorpayClient` is tested only against a fake `fetch`. Razorpay's live API and refunds are not
  covered. The webhook is tested with self-made payloads shaped like Razorpay's documented events, not with
  events recorded from Razorpay.
- `web/js/pricing.js` (DOM wiring of `/pricing`) has no automated test, like `web/js/app.js`; the page was only
  fetched with curl, not clicked through in a browser. The same holds for the door opening, countdown, stepper
  and gift quick picks added in the UI redesign.
- Event times in the Telugu locale show "AM/PM" as the browser's `te-IN` Intl data formats it. Couple names in
  Telugu come from i18n, not the database.
- One earlier full run (during manual testing, while orphaned headless Edge processes were still running)
  printed 101/101 passed but the process did not exit within 100s. It could not be reproduced afterwards: 4
  further full runs plus the `hanging-process` reporter all exited cleanly in 7 to 11s. No root cause was
  confirmed, and no timeout was added to hide it.

## Run on Linux with packages installed (2026-12-29)

Node 24.24, Python 3.13, on a cloud machine with each project's listed packages installed.

`npm ci`, then `npm test`: 17 files, 145 passed. `npm run typecheck`: no errors. `python3 -I scripts/check-sql.py` (pglast): passed.
