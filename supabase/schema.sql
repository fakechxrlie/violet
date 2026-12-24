-- VIOLET — Supabase schema
-- Paste this whole file into Supabase -> SQL Editor -> Run.
-- It is safe to run more than once.

create extension if not exists pgcrypto;

-- Orders: one row per licence. `reference` is the short id shown in the UI.
-- `expires_at` is the 3-hour payment window: an order past it is never payable,
-- even before its row has been flipped to 'cancelled'.
-- Status moves from payment_required to processing (Paddle transaction.paid)
-- and then to paid (Paddle transaction.completed).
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
alter table public.orders add column if not exists paddle_transaction_id text;
alter table public.orders add column if not exists processing_at timestamptz;
alter table public.orders add column if not exists paid_at timestamptz;

alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in ('payment_required', 'processing', 'paid', 'cancelled'));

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

-- Owner role and builds.
-- The owner is marked in Supabase Auth app_metadata (only the server can set
-- it): raw_app_meta_data = {"role":"owner"}. The helper below reads that value
-- for the signed-in user, so row-level security does not depend on how fresh
-- the browser's access token is.
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select (raw_app_meta_data ->> 'role') = 'owner' from auth.users where id = auth.uid()), false)
$$;
revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to authenticated, anon;

-- One row per uploaded DLL. The file itself lives in the private `builds`
-- storage bucket at storage_path.
create table if not exists public.builds (
  id uuid primary key default gen_random_uuid(),
  product text not null,
  version text not null,
  file_name text not null,
  storage_path text not null unique,
  size_bytes bigint not null default 0,
  sha256 text not null default '',
  notes text not null default '',
  uploaded_by uuid references auth.users (id) on delete set null,
  uploaded_by_email text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists builds_created_at_idx on public.builds (created_at desc);

alter table public.builds enable row level security;

drop policy if exists "builds are managed by the owner" on public.builds;
create policy "builds are managed by the owner"
  on public.builds for all
  to authenticated
  using (public.is_owner())
  with check (public.is_owner());

-- Private bucket for the build files. 50 MB limit matches the client check.
insert into storage.buckets (id, name, public, file_size_limit)
values ('builds', 'builds', false, 52428800)
on conflict (id) do update set public = false, file_size_limit = 52428800;

drop policy if exists "builds objects readable by owner" on storage.objects;
create policy "builds objects readable by owner"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'builds' and public.is_owner());

drop policy if exists "builds objects insertable by owner" on storage.objects;
create policy "builds objects insertable by owner"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'builds' and public.is_owner());

drop policy if exists "builds objects updatable by owner" on storage.objects;
create policy "builds objects updatable by owner"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'builds' and public.is_owner())
  with check (bucket_id = 'builds' and public.is_owner());

drop policy if exists "builds objects deletable by owner" on storage.objects;
create policy "builds objects deletable by owner"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'builds' and public.is_owner());

-- Add-on packs: extra files shipped with a game build, for example the CS2
-- Emote Pack (the `emotes` folder with the dance model, icons and music).
-- A pack can be several .zip parts; they share product and version and are
-- extracted in part_index order. Files live in the same private `builds`
-- bucket under packs/<product>/<version>/.
create table if not exists public.packs (
  id uuid primary key default gen_random_uuid(),
  product text not null,
  version text not null,
  part_index integer not null default 1,
  file_name text not null,
  storage_path text not null unique,
  size_bytes bigint not null default 0,
  sha256 text not null default '',
  notes text not null default '',
  uploaded_by uuid references auth.users (id) on delete set null,
  uploaded_by_email text not null default '',
  created_at timestamptz not null default now()
);

create unique index if not exists packs_product_version_part_idx
  on public.packs (product, version, part_index);
create index if not exists packs_created_at_idx on public.packs (created_at desc);

alter table public.packs enable row level security;

drop policy if exists "packs are managed by the owner" on public.packs;
create policy "packs are managed by the owner"
  on public.packs for all
  to authenticated
  using (public.is_owner())
  with check (public.is_owner());

-- Public update history for the landing page. The view exposes only safe
-- fields (product, version, notes, created_at) and runs as its owner, so the
-- builds table and the private bucket stay owner-only.
drop view if exists public.build_updates;
create view public.build_updates as
  select product, version, notes, created_at
  from public.builds;
revoke all on public.build_updates from public;
grant select on public.build_updates to anon, authenticated;
