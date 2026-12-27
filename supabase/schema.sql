-- PelliVerse database schema for Supabase (Postgres).
-- Run once in the Supabase SQL editor. Row level security is on with no policies,
-- so the public (anon) key can read and write nothing. Only the Cloudflare Worker,
-- holding the service role key as a secret, talks to these tables.

create extension if not exists pgcrypto;

create table if not exists public.orders (
  id             uuid primary key default gen_random_uuid(),
  package        text not null check (package in ('basic', 'premium', 'cinematic', 'luxury')),
  amount_paise   integer not null check (amount_paise > 0),
  currency       text not null default 'INR',
  customer_name  text not null check (char_length(customer_name) between 1 and 80),
  phone          text not null check (char_length(phone) between 6 and 20),
  email          text check (email is null or char_length(email) <= 120),
  wedding_date   date,
  note           text check (note is null or char_length(note) <= 500),
  status         text not null default 'created' check (status in ('created', 'paid', 'failed', 'refunded')),
  rp_order_id    text unique,
  rp_payment_id  text,
  created_at     timestamptz not null default now(),
  paid_at        timestamptz
);
create index if not exists orders_status_idx on public.orders (status, created_at desc);

create table if not exists public.couples (
  slug        text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 80),
  order_id    uuid references public.orders (id) on delete set null,
  config      jsonb not null,
  status      text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.rsvps (
  id           uuid primary key default gen_random_uuid(),
  couple_slug  text not null references public.couples (slug) on delete cascade,
  guest_name   text not null check (char_length(guest_name) between 1 and 80),
  guest_key    text check (guest_key is null or char_length(guest_key) <= 80),
  coming       boolean not null,
  people       integer not null default 0 check (people between 0 and 20),
  message      text check (message is null or char_length(message) <= 300),
  created_at   timestamptz not null default now()
);
create index if not exists rsvps_couple_idx on public.rsvps (couple_slug, created_at desc);

-- keep couples.updated_at current
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists couples_touch on public.couples;
create trigger couples_touch before update on public.couples for each row execute function public.touch_updated_at();

alter table public.orders  enable row level security;
alter table public.couples enable row level security;
alter table public.rsvps   enable row level security;
