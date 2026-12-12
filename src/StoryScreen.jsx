// ============================================================
// #story?id=… — one story in full, with its comments
// ============================================================
// Opened from any story on the broadsheet. Reads the story and its comments
// straight from PostgREST; posting goes through /api/comment, which applies
// the same login rule as filing (FILING_NEEDS_LOGIN).

import { useEffect, useState } from "react";
import { supabase } from "./lib/supabase.js";
import { FILING_NEEDS_LOGIN } from "./lib/config.js";
import { publishedAt } from "./lib/useArticles.js";
import { useComments } from "./lib/useComments.js";
import { hashParams } from "./wex/hashParams.js";
import { storedCode, wex } from "./wex/wexApi.js";

const NAME_KEY = "wsj_comment_name";
const BODY_MAX = 500;

function readName() {
  try { return localStorage.getItem(NAME_KEY) || ""; } catch { return ""; }
}

function when(iso) {
  return new Date(iso).toLocaleString("en-GB", {
    weekday: "short", hour: "2-digit", minute: "2-digit",
  });
}

export default function StoryScreen() {
  const id = hashParams().get("id");

  // undefined = loading, null = not found (or hidden)
  const [story, setStory] = useState(undefined);
  useEffect(() => {
    let cancelled = false;
    // On a phone the broadsheet scrolls the whole window; start at the top.
    window.scrollTo(0, 0);
    supabase.query("articles", { select: "*", params: { id: `eq.${id}` } })
      .then((rows) => { if (!cancelled) setStory(Array.isArray(rows) && rows[0] ? rows[0] : null); })
      .catch(() => { if (!cancelled) setStory(null); });
    return () => { cancelled = true; };
  }, [id]);

  const { comments, refresh } = useComments(story ? id : null);

  // A WEX login signs the comment with the trading name, as in #submit.
  // undefined = still checking, null = not logged in.
  const [who, setWho] = useState(() => (storedCode() ? undefined : null));
  useEffect(() => {
    let cancelled = false;
    const code = storedCode();
    if (!code) return;
    wex("login", { code })
      .then(({ status, data }) => {
        if (!cancelled) setWho(status === 200 && data.player ? { code, name: data.player.display_name } : null);
      })
      .catch(() => { if (!cancelled) setWho(null); });
    return () => { cancelled = true; };
  }, []);

  const [name, setName] = useState(readName);
  const [body, setBody] = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState("");

  async function post() {
    if (!body.trim() || posting) return;
    setPosting(true);
    setError("");
    try {
      const res = await fetch("/api/comment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ article_id: id, body, author_name: name, code: who?.code }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "The press jammed. Try again.");
      try { localStorage.setItem(NAME_KEY, name); } catch { /* not fatal */ }
      setBody("");
      refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setPosting(false);
    }
  }

  const back = <a className="story-back" href="#broadsheet">← Back to the paper</a>;

  if (story === undefined) {
    return <div className="story-root">{back}<div className="empty-state"><span className="spinner" /> Fetching the story…</div></div>;
  }
  if (story === null) {
    return <div className="story-root">{back}<div className="empty-state">That story has wriggled off the page.</div></div>;
  }

  const locked = FILING_NEEDS_LOGIN && !who;

  return (
    <div className="story-root">
      {back}
      <article className="story-article">
        <h1 className="story-headline">{story.headline}</h1>
        {story.image_url && <img className="story-image" src={story.image_url} alt={story.headline} />}
        <div className="story-body">{story.body}</div>
        <div className="article-byline">By {story.author_name} · {when(publishedAt(story))}</div>
      </article>

      <div className="story-comments-title">
        {comments.length ? `${comments.length} comment${comments.length === 1 ? "" : "s"}` : "No comments yet"}
      </div>
      {comments.map((c) => (
        <div key={c.id} className="story-comment">
          <div className="story-comment-meta"><b>{c.author_name}</b> · {when(c.created_at)}</div>
          <div className="story-comment-body">{c.body}</div>
        </div>
      ))}

      <div className="story-form">
        {locked ? (
          <div className="form-login-note">
            <a href="#trade">Log in to WEX</a> to comment, then come back here.
          </div>
        ) : (
          <>
            {who ? (
              <div className="story-comment-meta">Commenting as <b>{who.name}</b></div>
            ) : (
              <input
                className="form-input"
                placeholder="Your name"
                maxLength={40}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            )}
            <textarea
              className="form-textarea story-textarea"
              placeholder="Have your say, worm…"
              maxLength={BODY_MAX}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
            {error && <div className="error-msg">{error}</div>}
            <button className="submit-btn" onClick={post} disabled={posting || !body.trim() || who === undefined}>
              {posting ? "Posting…" : "Post comment"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

export const storyStyles = `
  .story-root {
    max-width: 640px;
    margin: 0 auto;
    padding: 24px 16px 64px;
    min-height: 100vh;
  }
  .story-back {
    display: inline-block;
    margin-bottom: 16px;
    color: var(--muted);
    font-size: 13px;
    text-decoration: none;
  }
  .story-back:hover { color: var(--red); }
  .story-headline {
    font-family: 'Playfair Display', serif;
    font-weight: 900;
    font-size: 30px;
    line-height: 1.1;
    margin: 0 0 14px;
    color: var(--ink);
  }
  .story-image {
    display: block;
    width: 100%;
    max-height: 70vh;
    object-fit: contain;
    background: var(--paper-dark);
    margin-bottom: 14px;
  }
  .story-body {
    font-family: 'Libre Baskerville', Georgia, serif;
    font-size: 16px;
    line-height: 1.65;
    white-space: pre-wrap;
    overflow-wrap: break-word;
  }
  .story-article {
    padding-bottom: 20px;
    border-bottom: 2px solid var(--ink);
    margin-bottom: 20px;
  }
  .story-comments-title {
    font-family: 'Playfair Display', serif;
    font-weight: 700;
    font-size: 18px;
    margin-bottom: 12px;
  }
  .story-comment {
    padding: 10px 0;
    border-bottom: 1px solid var(--paper-darker);
  }
  .story-comment-meta {
    font-size: 12px;
    color: var(--muted);
    margin-bottom: 4px;
  }
  .story-comment-body {
    font-size: 15px;
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: break-word;
  }
  .story-form {
    margin-top: 20px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .story-textarea { min-height: 90px; }
  .story-form .submit-btn { margin-top: 0; }
`;
