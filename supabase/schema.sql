-- Schema for "Bộp! - Cốc Cốc Mèo Xiêm"
-- Copy & paste once into Supabase SQL Editor (Dashboard -> SQL Editor -> New query).
-- Security model:
--   - RLS is ENABLED on every table with NO permissive anon/authenticated policies.
--   - All reads/writes go strictly through Next.js Route Handlers using SUPABASE_SERVICE_ROLE_KEY.
--   - Realtime uses Broadcast & Presence channels (no postgres_changes exposure required).

create extension if not exists pgcrypto;

-- 1) Secret rooms (one per pair of best friends)
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(code) between 6 and 40),
  created_at timestamptz not null default now()
);

-- 2) Two member slots per room (no accounts or passwords needed)
create table if not exists public.room_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  slot smallint not null check (slot in (1, 2)),
  nickname text not null check (char_length(trim(nickname)) between 1 and 24),
  updated_at timestamptz not null default now(),
  unique (room_id, slot)
);

-- 3) Web Push subscriptions (one device or multiple devices per slot)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  member_slot smallint not null check (member_slot in (1, 2)),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  updated_at timestamptz not null default now()
);

-- 4) Knock events (tiny log, keep latest few per room in UI)
create table if not exists public.knocks (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  sender_slot smallint not null check (sender_slot in (1, 2)),
  kind text not null check (kind in ('knock', 'meow', 'pat', 'bell')),
  intensity real not null default 0.35 check (intensity >= 0 and intensity <= 1),
  rhythm_ms integer[] not null default array[0]::integer[],
  created_at timestamptz not null default now()
);

-- 5) Direct chat messages displayed on the partner's cat speech bubble
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  sender_slot smallint not null check (sender_slot in (1, 2)),
  content text not null check (char_length(trim(content)) between 1 and 280),
  kind text not null default 'knock' check (kind in ('knock', 'meow', 'pat', 'bell')),
  created_at timestamptz not null default now()
);

-- Performance indexes
create index if not exists idx_knocks_room_created
  on public.knocks (room_id, created_at desc);

create index if not exists idx_messages_room_created
  on public.messages (room_id, created_at desc);

create index if not exists idx_push_subs_room_slot
  on public.push_subscriptions (room_id, member_slot);

-- Enable Row Level Security everywhere (deny-by-default for public Data API roles)
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.knocks enable row level security;
alter table public.messages enable row level security;

-- Explicitly grant server-side access to service_role (keeps anon/authenticated locked out)
grant usage on schema public to service_role;
grant select, insert, update, delete on table
  public.rooms,
  public.room_members,
  public.push_subscriptions,
  public.knocks,
  public.messages
to service_role;
