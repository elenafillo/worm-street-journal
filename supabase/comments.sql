-- ============================================================================
-- WSJ — comments on stories
-- ============================================================================
-- Paste this whole file into the Supabase SQL Editor and run it.
-- Idempotent: safe to re-run while iterating.
--
-- WHAT THIS ADDS
--   * comments: one row per comment on an article. Written only by
--     /api/comment (service role); anon may read the ones on stories it can
--     already see. The Fed deletes a rude one from the Newsroom tab.
--   * comment_summary: one row per article that has comments — how many, and
--     the newest. The broadsheet polls this instead of every comment.
--
-- The client treats a missing table or view as "no comments", so deploying
-- the code before this has run breaks nothing; posting just fails.
--
-- Once this has run and been verified, fold it into schema.sql so a rebuild
-- from scratch is still one file. (Already folded; this file is the migration.)
-- ============================================================================

begin;

create table if not exists comments (
  id          bigserial primary key,
  article_id  uuid not null references articles(id) on delete cascade,
  author_name text not null check (char_length(author_name) between 1 and 40),
  body        text not null check (char_length(body) between 1 and 500),
  created_at  timestamptz not null default now()
);

create index if not exists comments_article_time_idx on comments (article_id, created_at);

-- anon reads a comment only if it can read the story. The subquery runs under
-- the reader's own RLS on articles, so a hidden or held story's comments stay
-- hidden with it.
alter table comments enable row level security;

drop policy if exists "read comments" on comments;
create policy "read comments" on comments
  for select to public using (article_id in (select id from articles));

revoke all on comments from anon, authenticated;
grant select on comments to anon;
grant select, insert, update, delete on comments to service_role;
grant usage, select on sequence comments_id_seq to service_role;

-- security_invoker, like articles_version: it runs under the reader's RLS, so
-- it counts only comments anon could read anyway.
create or replace view comment_summary
  with (security_invoker = true) as
  select distinct on (c.article_id)
         c.article_id,
         count(*) over (partition by c.article_id) as count,
         c.author_name as last_author,
         c.body        as last_body,
         c.created_at  as last_at
    from comments c
   order by c.article_id, c.created_at desc;

revoke all on comment_summary from anon, authenticated;
grant select on comment_summary to anon, service_role;

commit;

-- PostgREST caches the schema; make it see the new table now.
notify pgrst, 'reload schema';

-- Verify with the anon key: comment_summary returns rows (or none), and
-- inserting into comments is refused.
--   select * from comment_summary;
