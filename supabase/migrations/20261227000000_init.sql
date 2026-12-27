-- pelliverse initial schema
-- Access model:
--   * The Cloudflare Worker talks to Supabase with the service-role key (bypasses RLS). Guests never
--     touch the database directly; they only hold an unguessable token and go through the Worker.
--   * Row level security is ON for every table. anon gets NO direct access to guest/RSVP/payment data.
--   * Authenticated wedding hosts (weddings.owner_id = auth.uid()) can read and manage their own wedding.
--   * gift_payments can never be inserted or marked paid by a browser: only the Worker (service role)
--     writes them, after verifying the Razorpay signature server-side.

-- gen_random_uuid() is built into PostgreSQL 13+, so no extension is needed.

create table public.weddings (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid references auth.users (id) on delete set null,
  slug        text not null unique check (slug ~ '^[a-z0-9-]{3,64}$'),
  bride_name  text not null,
  groom_name  text not null,
  hashtag     text,
  created_at  timestamptz not null default now()
);

create table public.guests (
  id             uuid primary key default gen_random_uuid(),
  wedding_id     uuid not null references public.weddings (id) on delete cascade,
  display_name   text not null check (char_length(display_name) between 1 and 120),
  token          text not null unique check (token ~ '^[A-Za-z0-9_-]{32}$'),
  allowed_count  smallint not null default 1 check (allowed_count between 1 and 20),
  phone          text,
  email          text,
  created_at     timestamptz not null default now()
);
create index guests_wedding_idx on public.guests (wedding_id);

create table public.events (
  id             uuid primary key default gen_random_uuid(),
  wedding_id     uuid not null references public.weddings (id) on delete cascade,
  kind           text not null check (kind in ('haldi', 'mehendi', 'sangeet', 'pelli', 'reception')),
  starts_at      timestamptz not null,
  ends_at        timestamptz not null,
  venue_name     text not null,
  venue_address  text not null,
  map_url        text,
  sort_order     smallint not null default 0,
  check (ends_at > starts_at)
);
create index events_wedding_idx on public.events (wedding_id);

create table public.guest_events (
  guest_id  uuid not null references public.guests (id) on delete cascade,
  event_id  uuid not null references public.events (id) on delete cascade,
  primary key (guest_id, event_id)
);
create index guest_events_event_idx on public.guest_events (event_id);

create table public.rsvps (
  guest_id    uuid primary key references public.guests (id) on delete cascade,
  attending   boolean not null,
  headcount   smallint not null check (headcount >= 0),
  meal        text check (meal in ('veg', 'non_veg', 'jain')),
  message     text not null default '' check (char_length(message) <= 500),
  updated_at  timestamptz not null default now(),
  check ((attending and headcount >= 1 and meal is not null) or (not attending and headcount = 0))
);

-- Enforce the per-guest cap in the database too (defence in depth; the Worker also validates).
create or replace function public.enforce_rsvp_headcount() returns trigger
language plpgsql as $$
declare cap smallint;
begin
  select allowed_count into cap from public.guests where id = new.guest_id;
  if new.headcount > cap then
    raise exception 'headcount % exceeds allowed_count %', new.headcount, cap;
  end if;
  return new;
end $$;

create trigger rsvps_headcount_cap
  before insert or update on public.rsvps
  for each row execute function public.enforce_rsvp_headcount();

create table public.gift_payments (
  id                   uuid primary key default gen_random_uuid(),
  wedding_id           uuid not null references public.weddings (id) on delete cascade,
  guest_id             uuid not null references public.guests (id) on delete cascade,
  razorpay_order_id    text not null unique,
  razorpay_payment_id  text unique,
  amount_paise         integer not null check (amount_paise between 10100 and 10000000),
  currency             text not null default 'INR' check (currency = 'INR'),
  status               text not null default 'created' check (status in ('created', 'paid')),
  created_at           timestamptz not null default now(),
  paid_at              timestamptz,
  check ((status = 'paid') = (razorpay_payment_id is not null and paid_at is not null))
);
create index gift_payments_wedding_idx on public.gift_payments (wedding_id);

-- ---------------------------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------------------------
alter table public.weddings      enable row level security;
alter table public.guests        enable row level security;
alter table public.events        enable row level security;
alter table public.guest_events  enable row level security;
alter table public.rsvps         enable row level security;
alter table public.gift_payments enable row level security;

-- Helper: is the current user the host of this wedding?
create or replace function public.is_wedding_host(w uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.weddings where id = w and owner_id = auth.uid());
$$;
revoke all on function public.is_wedding_host(uuid) from public;
grant execute on function public.is_wedding_host(uuid) to authenticated;

-- weddings: hosts manage their own row. No anon policy => anon cannot read or write.
create policy weddings_host_select on public.weddings for select to authenticated using (owner_id = auth.uid());
create policy weddings_host_update on public.weddings for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

-- guests: hosts manage their guest list (tokens are visible only to the host).
create policy guests_host_all on public.guests for all to authenticated
  using (public.is_wedding_host(wedding_id)) with check (public.is_wedding_host(wedding_id));

-- events: hosts manage events.
create policy events_host_all on public.events for all to authenticated
  using (public.is_wedding_host(wedding_id)) with check (public.is_wedding_host(wedding_id));

-- guest_events: hosts manage invitations to events.
create policy guest_events_host_all on public.guest_events for all to authenticated
  using (exists (select 1 from public.guests g where g.id = guest_id and public.is_wedding_host(g.wedding_id)))
  with check (exists (select 1 from public.guests g where g.id = guest_id and public.is_wedding_host(g.wedding_id)));

-- rsvps: hosts can READ responses. Writes happen only via the Worker (service role).
create policy rsvps_host_select on public.rsvps for select to authenticated
  using (exists (select 1 from public.guests g where g.id = guest_id and public.is_wedding_host(g.wedding_id)));

-- gift_payments: hosts can READ. No insert/update policy for anyone => only the service role writes.
create policy gift_payments_host_select on public.gift_payments for select to authenticated
  using (public.is_wedding_host(wedding_id));

-- Belt and braces: strip default table privileges from anon.
revoke all on public.weddings, public.guests, public.events, public.guest_events, public.rsvps, public.gift_payments from anon;
