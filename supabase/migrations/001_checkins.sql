-- Customer check-ins (QR on the customer's phone -> tailor's phone).
create table if not exists public.checkins (
  id uuid primary key default gen_random_uuid(),
  shop text not null,
  name text not null check (char_length(name) between 1 and 60),
  phone text not null check (phone ~ '^[0-9]{10}$'),
  consent boolean not null default false,
  created_at timestamptz not null default now(),
  consumed boolean not null default false
);
create index if not exists checkins_shop_created on public.checkins (shop, created_at desc);
-- Only the server (service role key) touches this table. No public policies.
alter table public.checkins enable row level security;
