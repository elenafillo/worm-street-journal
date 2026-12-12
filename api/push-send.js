import { timingSafeEqual } from "node:crypto";
import { jsonBody } from "./_supabase.js";
import { sendToChannel } from "./_push.js";

// Push a story to everyone on the "stories" channel. Called by the articles
// trigger through pg_net (supabase/push-send.sql), never by a browser.
//
// Guarded by PUSH_SECRET, which the trigger reads from the Vault secret
// push_secret and sends as a bearer token. The two must match.
//
// Body: { channel, title, body, url, tag, image }

const CHANNELS = ["stories"];
const TTL = 6 * 3600; // a story is still news for a few hours

function authorised(req) {
  const secret = process.env.PUSH_SECRET || "";
  const given = String(req.headers.authorization || "").replace(/^Bearer /, "");
  if (!secret || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  if (!authorised(req)) return res.status(401).json({ error: "Not allowed." });

  const payload = jsonBody(req);
  if (!payload) return res.status(400).json({ error: "Malformed request." });
  if (!CHANNELS.includes(payload.channel)) return res.status(400).json({ error: "Unknown channel." });

  // Only links back into the site, and only https photos.
  const url = typeof payload.url === "string" && payload.url.startsWith("/") ? payload.url : "/";
  const image = typeof payload.image === "string" && /^https:\/\//i.test(payload.image) ? payload.image : undefined;

  const result = await sendToChannel(payload.channel, {
    title: payload.title,
    body: payload.body,
    url,
    tag: typeof payload.tag === "string" ? payload.tag : undefined,
    image,
  }, { ttl: TTL });

  console.log(`[api/push-send] ${payload.channel}:`, JSON.stringify(result));
  return res.status(200).json({ ok: true, ...result });
}
