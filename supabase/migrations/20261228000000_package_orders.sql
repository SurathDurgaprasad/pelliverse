-- pelliverse: couples' orders for invitation packages (carried over from the cloud build).
-- Prices are decided by the Worker (worker/src/packages.ts); the check below mirrors that list.
-- Access model: RLS on, NO policies, and no privileges for anon or authenticated. Only the Worker's
-- service role reads and writes orders (POST /api/order, /api/order/verify, the Razorpay webhook,
-- and GET /api/admin/orders behind ADMIN_TOKEN). Orders hold customer phone numbers and emails.

create table public.package_orders (
  id                   uuid primary key default gen_random_uuid(),
  package              text not null check (package in ('basic', 'premium', 'cinematic', 'luxury')),
  amount_paise         integer not null check (amount_paise > 0),
  currency             text not null default 'INR' check (currency = 'INR'),
  customer_name        text not null check (char_length(customer_name) between 1 and 80),
  phone                text not null check (char_length(phone) between 6 and 20),
  email                text check (email is null or char_length(email) <= 120),
  wedding_date         date,
  note                 text check (note is null or char_length(note) <= 500),
  status               text not null default 'created' check (status in ('created', 'paid', 'failed')),
  razorpay_order_id    text not null unique,
  razorpay_payment_id  text unique,
  created_at           timestamptz not null default now(),
  paid_at              timestamptz,
  check ((status = 'paid') = (razorpay_payment_id is not null and paid_at is not null))
);
create index package_orders_status_idx on public.package_orders (status, created_at desc);

alter table public.package_orders enable row level security;
revoke all on public.package_orders from anon, authenticated;
