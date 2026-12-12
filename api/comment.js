import { SUPABASE_URL, serviceHeaders, jsonBody, rest, playerFor } from "./_supabase.js";
import { sendToChannel } from "./_push.js";
import { FILING_NEEDS_LOGIN } from "../src/lib/config.js";

// Posting a comment under a story. See supabase/comments.sql.
//
// Same gate as filing: with FILING_NEEDS_LOGIN on, it needs the WEX code of a
// claimed player, and the comment is signed with their trading name. With it
// off, anyone can comment under whatever name they type.

const NAME_MAX = 40;
const BODY_MAX = 500;

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();

  const payload = jsonBody(req);
  if (!payload) return res.status(400).json({ error: "Malformed request." });

  const articleId = String(payload.article_id || "");
  const body = String(payload.body || "").trim().slice(0, BODY_MAX);
  if (!body) return res.status(400).json({ error: "Say something, worm." });

  try {
    const player = await playerFor(payload.code);
    if (!player && FILING_NEEDS_LOGIN) {
      return res.status(403).json({ error: "Log in to WEX to comment.", needs_login: true });
    }
    const name = (player?.display_name || String(payload.author_name || "").trim() || "Anonymous worm")
      .slice(0, NAME_MAX);

    // Only under a story the paper is showing. Hidden and held ones don't count.
    if (!/^[0-9a-f-]{36}$/i.test(articleId)) {
      return res.status(404).json({ error: "No such story." });
    }
    const story = await rest("articles", `select=id,headline&id=eq.${articleId}&hidden=eq.false`);
    if (!story.length) return res.status(404).json({ error: "No such story." });

    const r = await fetch(`${SUPABASE_URL}/rest/v1/comments`, {
      method: "POST",
      headers: serviceHeaders(),
      body: JSON.stringify({ article_id: articleId, author_name: name, body }),
    });
    const data = await r.json();
    if (!r.ok) {
      console.error("[api/comment]", data);
      return res.status(500).json({ error: "The press jammed. Try again." });
    }

    // Everyone on the comments channel. Awaited, because Vercel may freeze the
    // function once it has answered; sendToChannel never throws. One tag per
    // story, so a busy thread replaces its notification rather than stacking.
    const headline = (story[0].headline || "").trim() || "a story";
    await sendToChannel("comments", {
      title: `${name} on "${headline}"`,
      body,
      url: `/#story?id=${articleId}`,
      tag: `comments-${articleId}`,
    });

    return res.status(200).json({ ok: true, comment: data[0] });
  } catch (err) {
    console.error("[api/comment]", err);
    return res.status(500).json({ error: "Server error" });
  }
}
