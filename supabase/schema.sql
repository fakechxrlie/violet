-- VIOLET — Supabase schema
-- Paste this whole file into Supabase -> SQL Editor -> Run.
-- It is safe to run more than once.

create extension if not exists pgcrypto;

-- Orders: one row per licence. `reference` is the short id shown in the UI.
-- `expires_at` is the 3-hour payment window: an order past it is never payable,
-- even before its row has been flipped to 'cancelled'.
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique
    default 'VLT-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
  user_id uuid not null references auth.users (id) on delete cascade,
  edition text not null,
  license text not null,
  edition_name text not null,
  license_name text not null,
  price text not null,
  status text not null default 'payment_required',
  checkout_url text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '3 hours',
  cancelled_at timestamptz
);

-- Added after the first release; keeps this file re-runnable against an older table.
alter table public.orders add column if not exists checkout_url text;
alter table public.orders
  add column if not exists expires_at timestamptz not null default now() + interval '3 hours';
alter table public.orders add column if not exists cancelled_at timestamptz;

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in ('payment_required', 'cancelled'));

create index if not exists orders_user_id_created_at_idx
  on public.orders (user_id, created_at desc);

alter table public.orders enable row level security;

-- A signed-in user may read only their own orders...
drop policy if exists "orders are readable by their owner" on public.orders;
create policy "orders are readable by their owner"
  on public.orders for select
  to authenticated
  using (auth.uid() = user_id);

-- ...and may create only their own. Status and price are set by the server
-- action, and the trigger below stops a browser rewriting them later.
drop policy if exists "orders are insertable by their owner" on public.orders;
create policy "orders are insertable by their owner"
  on public.orders for insert
  to authenticated
  with check (auth.uid() = user_id);

-- The only update a browser can make is cancelling its own unpaid order.
drop policy if exists "orders are cancellable by their owner" on public.orders;
create policy "orders are cancellable by their owner"
  on public.orders for update
  to authenticated
  using (auth.uid() = user_id and status = 'payment_required')
  with check (auth.uid() = user_id and status = 'cancelled');

-- An update may change `status` and `cancelled_at` and nothing else, so a
-- forged request cannot rewrite a price, a date, or move an order to a user.
create or replace function public.orders_lock_columns() returns trigger
language plpgsql as $$
begin
  new.id := old.id;
  new.reference := old.reference;
  new.user_id := old.user_id;
  new.edition := old.edition;
  new.license := old.license;
  new.edition_name := old.edition_name;
  new.license_name := old.license_name;
  new.price := old.price;
  new.checkout_url := old.checkout_url;
  new.created_at := old.created_at;
  new.expires_at := old.expires_at;
  return new;
end;
$$;

drop trigger if exists orders_lock_columns on public.orders;
create trigger orders_lock_columns
  before update on public.orders
  for each row execute function public.orders_lock_columns();

-- Shared configs: short codes for game settings sent by the VIOLET client.
-- The code in /api/config creates the row; readers fetch it by code.
-- Rows expire after 30 days so old unused configs clean themselves up.
create table if not exists public.shared_configs (
  code text primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);

alter table public.shared_configs add column if not exists expires_at timestamptz not null default now() + interval '30 days';

alter table public.shared_configs drop constraint if exists shared_configs_code_check;
alter table public.shared_configs add constraint shared_configs_code_check
  check (code ~ '^[a-z0-9]{6,16}$');

alter table public.shared_configs drop constraint if exists shared_configs_size_check;
alter table public.shared_configs add constraint shared_configs_size_check
  check (octet_length(data::text) <= 70000);

create index if not exists shared_configs_expires_at_idx
  on public.shared_configs (expires_at);

alter table public.shared_configs enable row level security;

-- Anyone holding the public anon key (the site and the game client) can add a
-- config or read one while it is fresh. No update or delete policy exists, so
-- shared rows cannot be changed after upload.
drop policy if exists "shared configs are readable while fresh" on public.shared_configs;
create policy "shared configs are readable while fresh"
  on public.shared_configs for select
  to anon, authenticated
  using (expires_at > now());

drop policy if exists "shared configs are insertable" on public.shared_configs;
create policy "shared configs are insertable"
  on public.shared_configs for insert
  to anon, authenticated
  with check (code ~ '^[a-z0-9]{6,16}$' and octet_length(data::text) <= 70000);
