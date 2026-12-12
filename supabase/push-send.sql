-- ============================================================================
-- WSJ — Web Push for new stories
-- ============================================================================
-- Paste this whole file into the Supabase SQL Editor and run it.
-- Idempotent: safe to re-run while iterating. Run push.sql and ntfy.sql first.
--
-- WHAT IT DOES
--   Redefines articles_ntfy(), the trigger function from ntfy.sql, so that a
--   story going live is sent two ways: to ntfy as before, and to every device
--   on the "stories" channel, by POSTing to /api/push-send. That endpoint
--   does the per-device encryption, which Postgres can't.
--
--   One function, not a second trigger, so `notified_at` still means "pushed
--   once": it is stamped when either send was queued. Do not re-run ntfy.sql
--   after this; it would put back the ntfy-only version.
--
--   Comments are not here: /api/comment sends those itself.
--
-- SETUP — once, before running this file
--   Two more Vault secrets (the SQL Editor is easiest):
--     select vault.create_secret('<site url>/api/push-send', 'push_send_url');
--     select vault.create_secret('<PUSH_SECRET from .env.local>', 'push_secret');
--   and PUSH_SECRET and VAPID_PRIVATE_KEY in Vercel's environment variables.
--   Without push_send_url or push_secret, only ntfy is sent.
--
--   To test from a preview deploy, point push_send_url at the preview:
--     select vault.update_secret(
--       (select id from vault.secrets where name = 'push_send_url'),
--       'https://<preview host>/api/push-send');
--   If Vercel's Deployment Protection is on for previews, also add the
--   project's "Protection Bypass for Automation" secret:
--     select vault.create_secret('<bypass secret>', 'vercel_bypass');
--   Point it back at the live site afterwards.
-- ============================================================================

begin;

create or replace function articles_ntfy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_topic   text;
  v_site    text;
  v_push    text;
  v_secret  text;
  v_bypass  text;
  v_title   text;
  v_msg     text;
  v_tags    jsonb;
  v_image   text;
  v_queued  boolean := false;
begin
  if new.hidden is distinct from false or new.notified_at is not null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.hidden = false then
    return new;
  end if;
  -- Scheduled events belong to the events channel, not this one.
  if new.article_type = 'entertainment' and new.scheduled_at is not null then
    return new;
  end if;

  select decrypted_secret into v_topic  from vault.decrypted_secrets where name = 'ntfy_topic';
  select decrypted_secret into v_site   from vault.decrypted_secrets where name = 'site_url';
  select decrypted_secret into v_push   from vault.decrypted_secrets where name = 'push_send_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'push_secret';
  select decrypted_secret into v_bypass from vault.decrypted_secrets where name = 'vercel_bypass';

  v_title := coalesce(nullif(trim(new.headline), ''), 'New in the Worm Street Journal');
  if new.press_company_id is not null then
    v_title := 'Press release: ' || v_title;
  end if;

  v_msg := nullif(trim(new.body), '');
  if v_msg is not null and length(v_msg) > 240 then
    v_msg := left(v_msg, 237) || '...';
  end if;
  v_msg := coalesce(v_msg, 'By ' || coalesce(nullif(trim(new.author_name), ''), 'our correspondent'));

  -- Uploads are public Storage URLs; anything not a plain https link is skipped.
  v_image := case when new.image_url ~* '^https://' then new.image_url end;

  -- ntfy, unchanged from ntfy.sql.
  if nullif(v_topic, '') is not null then
    v_tags := case
      when new.press_company_id is not null   then '["loudspeaker"]'
      when new.article_type = 'notice'        then '["pushpin"]'
      when new.article_type = 'entertainment' then '["tada"]'
      else '["newspaper"]'
    end::jsonb;
    begin
      perform net.http_post(
        url  := 'https://ntfy.sh',
        body := jsonb_strip_nulls(jsonb_build_object(
          'topic',    v_topic,
          'title',    v_title,
          'message',  v_msg,
          'tags',     v_tags,
          'priority', case when new.article_type = 'notice' then 2 else 3 end,
          'click',    case when v_site is not null then v_site || '/#broadsheet' end,
          'attach',   v_image
        )),
        headers := '{"Content-Type": "application/json"}'::jsonb
      );
      v_queued := true;
    exception when others then
      raise warning 'articles_ntfy: ntfy failed for %: %', new.id, sqlerrm;
    end;
  end if;

  -- Web Push, through /api/push-send.
  if nullif(v_push, '') is not null and nullif(v_secret, '') is not null then
    begin
      perform net.http_post(
        url  := v_push,
        body := jsonb_strip_nulls(jsonb_build_object(
          'channel', 'stories',
          'title',   v_title,
          'body',    v_msg,
          'url',     '/#story?id=' || new.id,
          'tag',     'story-' || new.id,
          'image',   v_image
        )),
        headers := jsonb_strip_nulls(jsonb_build_object(
          'Content-Type',  'application/json',
          'Authorization', 'Bearer ' || v_secret,
          'x-vercel-protection-bypass', nullif(v_bypass, '')
        )),
        -- The endpoint waits for every phone; pg_net's default is 5 s.
        timeout_milliseconds := 20000
      );
      v_queued := true;
    exception when others then
      raise warning 'articles_ntfy: web push failed for %: %', new.id, sqlerrm;
    end;
  end if;

  if v_queued then
    new.notified_at := now();
  end if;
  return new;
end;
$$;

-- The trigger itself is unchanged (ntfy.sql made it); recreated so this file
-- works on its own too.
drop trigger if exists articles_ntfy on articles;
create trigger articles_ntfy
  before insert or update of hidden on articles
  for each row execute function articles_ntfy();

revoke all on function articles_ntfy() from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';

-- Verify:
--   1. Tick New stories on #notifications, then file a non-held story.
--      A notification should arrive within seconds; tapping it opens the story.
--   2. If not, look at what pg_net got back (401 = secret mismatch or preview
--      protection; 200 with "sent":0 = no devices on the channel):
--        select id, status_code, content, error_msg, created
--          from net._http_response order by created desc limit 5;
--   3. Vercel's function logs show "[api/push-send] stories: {...}" per story.
