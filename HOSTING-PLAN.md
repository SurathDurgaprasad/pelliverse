# PelliVerse hosting plan (Dec 26, 2026)

Prices read on vendor pages on Dec 26, 2026. USD to INR assumed at about ₹85–90; check the day's rate.

## Recommended stack
| Part | Service | Why |
|---|---|---|
| Site + couple pages | Cloudflare Workers with static assets | Static asset requests are free and unlimited on every plan; Git-connected deploys; HTTPS and DNS included |
| API (orders, RSVP, payment webhook) | Same Worker | Free plan: 100,000 requests a day, 10 ms CPU each — enough for launch |
| Photos, videos | Cloudflare R2 | Free 10 GB-month, 1M writes, 10M reads a month, no egress fees |
| Database | Supabase | Free: 2 projects, 500 MB DB, 1 GB files; pauses after 1 week idle. Pro $25/month never pauses, daily backups |
| Payments | Razorpay | 2% per transaction + 18% GST on the fee; ₹0 setup, ₹0 annual |
| Email (later) | Resend or similar | Order confirmations |

Simpler alternative: Cloudflare D1 instead of Supabase keeps everything with one vendor and avoids the free-plan pause. Check D1 limits before choosing.

Design rule: invitation pages are published as static files, so a guest's link keeps working even if the database pauses or is slow. Only RSVP and orders hit the API.

## Monthly cost at low volume (10 orders at ₹1,499)
| Item | Launch | Once orders are steady |
|---|---|---|
| Cloudflare Workers + R2 | ₹0 | ₹0, or $5 (~₹450) if the free limits are reached |
| Supabase | ₹0 | $25 (~₹2,100–2,300) |
| Domain (.in, ~₹616 + GST a year) | ~₹60 | ~₹60 |
| Razorpay fees (~₹35 per ₹1,499 order) | ~₹355 | ~₹355 |
| Total | ~₹415 | ~₹2,500–3,200 |

## Accounts to open, in this order (all opened by Surath)
1. Domain at a registrar (check pelliverse.in / pelliverse.com availability and a trademark search first).
2. GitHub, private repository for the source; connect it to Claude so I can push code.
3. Cloudflare: add the domain (DNS), create the Worker by connecting the GitHub repo, enable R2.
4. Supabase: one project for orders, couple pages and RSVPs.
5. Razorpay: start KYC early (PAN, bank account, live site with terms, privacy and refund pages); use test mode until approved.

Secrets (Razorpay keys, Supabase service key) are entered by Surath in the Cloudflare dashboard, never sent in chat.

## Deploy steps once the accounts exist (each waits for Surath's yes)
1. Push the source to the private GitHub repo.
2. Add the Worker config: static assets from the site folder, routes `/api/rsvp`, `/api/order`, `/api/razorpay/webhook`, and `/i/<couple>` couple pages.
3. Create Supabase tables `couples`, `orders`, `rsvps` with row-level security: the public may only insert RSVPs; reads go through the Worker.
4. Razorpay in test mode: create order on the server, verify payment signature in the webhook, mark the order paid.
5. Add terms, privacy (guest names and phone numbers) and refund pages.
6. Connect the domain to the Worker; HTTPS is automatic.
7. Smoke test on a phone: test payment, RSVP, a guest link, the QR code. Then switch Razorpay to live keys.
