-- ============================================================================
-- WSJ — when a story went live
-- ============================================================================
-- Paste this whole file into the Supabase SQL Editor and run it.
-- Idempotent: safe to re-run while iterating.
--
-- WHY THIS FILE EXISTS
--   The front page leads with the newest story, and "newest" was created_at:
--   when it was filed. A held story keeps its filing time, so by the time the
--   Fed approves it, newer stories are ahead of it and it never leads.
--   updated_at will not do either: toggling Headline or hiding moves it.
--
-- WHAT THIS ADDS
--   * articles.published_at, set by a trigger the first time a story is
--     visible (not held, not hidden). A normal filing gets it on insert; a
--     held story when it is approved, by whichever route: publish_held,
--     wex_fire_event / wex_fire_moves, or the newsroom's Show. Set once:
--     hiding and re-showing a story later does not send it back to the top.
--   * Every story already filed and not held gets its created_at, so tonight's
--     front page keeps its order.
--
-- The client sorts and dates by published_at, falling back to created_at, so
-- deploying the code before this has run changes nothing.
--
-- Once this has run and been verified, fold it into schema.sql so a rebuild
-- from scratch is still one file. (Already folded; this file is the migration.)
-- ============================================================================

begin;

alter table articles add column if not exists published_at timestamptz;

-- Before the trigger exists, or it would stamp every row with now().
update articles set published_at = created_at
 where published_at is null and held = false;

create index if not exists articles_published_at_idx on articles (published_at);

-- Set on the server, whatever the writer sent on an update: once a story has
-- a publishing time, nothing moves it.
create or replace function articles_stamp_published()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.published_at := old.published_at;
  end if;
  if new.published_at is null and coalesce(new.hidden, false) = false and new.held = false then
    new.published_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists articles_stamp_published on articles;
create trigger articles_stamp_published
  before insert or update on articles
  for each row execute function articles_stamp_published();

commit;

-- PostgREST caches the schema; make it see the new column now.
notify pgrst, 'reload schema';

-- Verify: the newest few, with a publishing time each (null only while held).
--   select headline, held, hidden, created_at, published_at
--     from articles order by published_at desc nulls first limit 10;
