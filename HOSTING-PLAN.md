# PelliVerse hosting plan

Carried over from the cloud build (plan dated Dec 26, 2026) and updated for this codebase: the
TypeScript Worker in `worker/src/`, the static site in `web/`, and the SQL in `supabase/migrations/`.
Prices were read on vendor pages on Dec 26, 2026; USD to INR assumed at about ₹85–90. Check again before paying.

## Recommended stack
| Part | Service | Why |
|---|---|---|
| Site (`web/`) and guest links | Cloudflare Workers static assets | Static requests are free and unlimited; HTTPS and DNS included |
| API (`worker/src/index.ts`): invite, RSVP, gifts, package orders, webhook, admin | Same Worker (`run_worker_first = ["/api/*"]`) | Free plan: 100,000 requests a day, 10 ms CPU each, enough for launch |
| Database | Supabase (Postgres + RLS) | Free: 500 MB, pauses after a week idle. Pro $25/month never pauses, daily backups |
| Payments | Razorpay | 2% per transaction + 18% GST on the fee; no setup or annual fee |
| Photos, videos (later) | Cloudflare R2 | Free 10 GB-month, no egress fees. Not used by the code yet |
| Email (later) | Resend or similar | Order confirmations. Not used by the code yet |

Note: the cloud build also published each couple's invitation to R2 so pages kept working while the
database was paused. This codebase reads invitations from Supabase per guest token instead, so on the
Supabase free plan guest links stop working while the project is paused. Use Supabase Pro once real
guests have links.

## Monthly cost at low volume (10 orders at ₹1,499)
| Item | Launch | Once orders are steady |
|---|---|---|
| Cloudflare Workers | ₹0 | ₹0, or $5 (~₹450) if free limits are reached |
| Supabase | ₹0 | $25 (~₹2,100–2,300) |
| Domain (.in, ~₹616 + GST a year) | ~₹60 | ~₹60 |
| Razorpay fees (~₹35 per ₹1,499 order) | ~₹355 | ~₹355 |
| Total | ~₹415 | ~₹2,500–3,200 |

## Accounts to open, in this order (all opened by the owner)
1. Domain at a registrar (check availability and do a trademark search first).
2. GitHub private repository (exists: this repo).
3. Cloudflare: add the domain (DNS); create the Worker by connecting this GitHub repo or with `npx wrangler deploy`.
4. Supabase: one project.
5. Razorpay: start KYC early (PAN, bank account, a live site with terms, privacy and refund pages). Use test keys until approved.

Secrets are entered by the owner in the Cloudflare dashboard or with `npx wrangler secret put`, never in git or chat.

## Deploy steps once the accounts exist
Wrangler is not a dependency of this repo; `npx wrangler@4 ...` fetches it on the owner's machine.

1. Supabase: run every file in `supabase/migrations/` in filename order in the SQL editor
   (`20261227000000_init.sql`, then `20261228000000_package_orders.sql`). Do **not** run `supabase/seed.sql`
   on a real project; it is made-up demo data.
2. Secrets on the Worker: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`,
   `RAZORPAY_WEBHOOK_SECRET`, `ADMIN_TOKEN` (24+ random characters).
   Linux/macOS/PowerShell alike: `npx wrangler@4 secret put SUPABASE_URL` (repeat per name).
3. In `wrangler.toml`, add the live origin to `ALLOWED_ORIGINS` (e.g. `https://<your-domain>`). POSTs from any
   other origin get 403.
4. Check the build without an account: `npx wrangler@4 deploy --dry-run --outdir .wrangler/dryrun`.
   Then deploy: `npx wrangler@4 deploy`.
5. `curl https://<your-domain>/api/health` should show `database`, `payments` and `webhook` all `true`.
6. Razorpay (test mode first): Dashboard > Webhooks, URL `https://<your-domain>/api/razorpay/webhook`, events
   `order.paid`, `payment.captured`, `payment.failed`, secret = `RAZORPAY_WEBHOOK_SECRET`.
7. Add terms, privacy (guest names and phone numbers) and refund pages; Razorpay KYC needs them.
8. Add a Cloudflare rate-limiting rule on `/api/rsvp`, `/api/order` and `/api/gift/order`.
9. Smoke test on a phone: `/pricing` test payment, a guest link, RSVP, a test gift. Check
   `curl -H "Authorization: Bearer $ADMIN_TOKEN" https://<your-domain>/api/admin/orders` (token in your shell only).
   Then switch Razorpay to live keys.

## Before launch (decisions and content for the owner)
- Native-speaker review of all Telugu strings (NATIVE_REVIEW.md).
- FAQ answers on `/pricing` (changes included, how long links stay live) are proposals to confirm.
- Guest gifts go to the PelliVerse Razorpay account. Paying them on to couples needs a decision (for example
  Razorpay Route) and may have compliance requirements; confirm with Razorpay before switching gifts on.
- Fulfilment is manual: after a paid order, the team sets up the couple's wedding, events and guests in Supabase.
