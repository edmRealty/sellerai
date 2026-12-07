-- E-sign packages, replay keys, and broker-review records.
-- Apply with: supabase db push
-- (or paste this file into the Supabase SQL editor). Safe to run once.
-- SellerAI does not apply this migration automatically and does not change existing rows.
-- This release keeps the working package and review copies in process memory so
-- test mode does not need a database. Apply this file before a later deploy that
-- writes these tables. Until then, a process restart clears in-memory packages.

create table if not exists public.esign_packages (
  id uuid primary key,
  session_id uuid not null,
  parent_package_id uuid,
  listing_id uuid references public.listings(id) on delete set null,
  kind text not null check (kind in ('consumer_notice', 'listing_agreement')),
  status text not null check (status in ('created', 'broker_notified', 'sent', 'signed')),
  seller_email text not null default '',
  archived boolean not null default false,
  archive_ref text,
  test_mode boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.esign_replay_keys (
  event_key text primary key,
  package_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.broker_reviews (
  id uuid primary key,
  listing_id uuid references public.listings(id) on delete set null,
  seller_email text not null default '',
  price numeric,
  fee_amount numeric,
  consent_text text not null default '',
  created_at timestamptz not null default now()
);

alter table public.esign_packages enable row level security;
alter table public.esign_replay_keys enable row level security;
alter table public.broker_reviews enable row level security;

drop policy if exists esign_packages_staff_read on public.esign_packages;
create policy esign_packages_staff_read on public.esign_packages
  for select using (public.is_staff());

drop policy if exists broker_reviews_staff_read on public.broker_reviews;
create policy broker_reviews_staff_read on public.broker_reviews
  for select using (public.is_staff());
