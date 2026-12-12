-- ============================================================================
-- WSJ — Web Push subscriptions
-- ============================================================================
-- Paste this whole file into the Supabase SQL Editor and run it.
-- Idempotent: safe to re-run while iterating.
--
-- WHAT THIS ADDS
--   * push_subscriptions: one row per device that turned notifications on in
--     the Notifications screen (#notifications). A device, not a player: no
--     login. Written only by /api/push (service role). Nobody else can read
--     it: an endpoint plus its keys is enough to push to that phone.
--   * channels: what the device wants, from PUSH_CHANNELS in
--     src/lib/config.js ('stories', 'comments'). A device with none is deleted.
--
-- Sending is not here yet. When it is, a 404 or 410 from the push service
-- means the subscription is dead, and the sender deletes the row.
--
-- The client treats a failed save as an error on the screen, so deploying the
-- code before this has run breaks nothing else.
--
-- Once this has run and been verified, fold it into schema.sql.
-- ============================================================================

begin;

create table if not exists push_subscriptions (
  endpoint    text primary key check (char_length(endpoint) <= 1000),
  p256dh      text not null,
  auth        text not null,
  channels    text[] not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- The sender's question: who wants this channel?
create index if not exists push_subscriptions_channels_idx
  on push_subscriptions using gin (channels);

-- RLS on with zero policies, like players: only the service role gets in.
alter table push_subscriptions enable row level security;

revoke all on push_subscriptions from anon, authenticated;
grant select, insert, update, delete on push_subscriptions to service_role;

commit;

-- PostgREST caches the schema; make it see the new table now.
notify pgrst, 'reload schema';

-- Verify with the anon key: selecting from push_subscriptions returns nothing
-- (or a permission error), and inserting is refused.
--   select count(*) from push_subscriptions;   -- as the service role
