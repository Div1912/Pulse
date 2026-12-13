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

-- Plan §08: follows, push tokens and alert state in their own tables. The server uses them when they exist and moves
-- the old kv rows (follows, alerts) over on its first start. Every table has a text id so rows upsert and delete by key.
create table if not exists public.follows (
  id text primary key,                 -- '<user>:<followed wallet>'
  user_wallet text not null,
  followed_wallet text not null,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists follows_user on public.follows (user_wallet);

create table if not exists public.push_tokens (
  id text primary key,                 -- the user's wallet
  user_wallet text not null,
  push_token text,                     -- FCM or Expo token; null when the build cannot receive pushes
  drop boolean,
  pull boolean,
  followed boolean,
  summary boolean,
  updated_at timestamptz not null default now()
);

create table if not exists public.alerts (
  id text primary key,
  user_wallet text not null,
  type text not null,
  mint text not null,
  symbol text not null,
  title text not null,
  caption text not null,
  label text,
  at bigint not null,                  -- ms epoch
  read_at bigint
);
create index if not exists alerts_user on public.alerts (user_wallet, at desc);

create table if not exists public.alert_state (
  id text primary key,                 -- the user's wallet
  user_wallet text not null,
  seen jsonb not null default '[]'::jsonb,  -- followed-wallet buys already alerted
  summary_day text                      -- IST day of the last morning summary
);

alter table public.follows enable row level security;
alter table public.push_tokens enable row level security;
alter table public.alerts enable row level security;
alter table public.alert_state enable row level security;
