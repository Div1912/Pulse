-- Run once in the Supabase SQL editor (Project -> SQL Editor -> New query -> paste -> Run).
-- The server keeps each store (users, follows, alerts, exits, trades, predictions) as one row of this table.
create table if not exists public.kv (
  name text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Row level security on with no policies: the public (publishable) key cannot read or write anything here.
-- Only the server's secret key can, because it bypasses row level security.
alter table public.kv enable row level security;
