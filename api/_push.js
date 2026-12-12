// ============================================================
// Web Push, the sending half
// ============================================================
// The leading underscore keeps Vercel from routing this as an endpoint.
// Used by /api/push-send (stories, from the articles trigger) and
// /api/comment (comments).
//
// Each subscriber gets its own encrypted copy, signed with VAPID_PRIVATE_KEY,
// all sent at once. A 404 or 410 means the phone dropped the subscription
// (app deleted, site data cleared), so its row goes.

import { sendNotification } from "web-push";
import { SUPABASE_URL, serviceHeaders, rest } from "./_supabase.js";
import { VAPID_PUBLIC_KEY } from "../src/lib/config.js";

// Apple refuses a push without a contact in the VAPID token.
const VAPID_SUBJECT = "https://wormstreetjournal.co.uk";
const BODY_MAX = 240;

function trim(text, max) {
  const t = String(text || "").trim();
  return t.length > max ? `${t.slice(0, max - 3)}...` : t;
}

/** Push one message to one subscription row. Resolves to "sent" or "gone". */
export async function sendTo(row, message, { ttl = 3600 } = {}) {
  const payload = JSON.stringify({
    title: trim(message.title, 120) || "Worm Street Journal",
    body: trim(message.body, BODY_MAX),
    url: message.url || "/",
    tag: message.tag,
    image: message.image,
  });
  try {
    await sendNotification(
      { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
      payload,
      {
        TTL: ttl,
        urgency: "high",
        vapidDetails: {
          subject: VAPID_SUBJECT,
          publicKey: VAPID_PUBLIC_KEY,
          privateKey: process.env.VAPID_PRIVATE_KEY,
        },
      }
    );
    return "sent";
  } catch (err) {
    if (err.statusCode === 404 || err.statusCode === 410) return "gone";
    throw err;
  }
}

/**
 * Push a message to every device on a channel. Never throws: a failed push
 * must not fail whatever triggered it. Returns counts for the logs.
 */
export async function sendToChannel(channel, message, options) {
  if (!process.env.VAPID_PRIVATE_KEY) {
    console.warn("[push] VAPID_PRIVATE_KEY is not set; nothing sent.");
    return { sent: 0, gone: 0, failed: 0 };
  }

  let rows;
  try {
    rows = await rest(
      "push_subscriptions",
      `select=endpoint,p256dh,auth&channels=cs.${encodeURIComponent(`{${channel}}`)}`
    );
  } catch (err) {
    console.error("[push] could not load subscribers:", err.message);
    return { sent: 0, gone: 0, failed: 0 };
  }

  const results = await Promise.allSettled(rows.map((row) => sendTo(row, message, options)));
  const gone = rows.filter((_, i) => results[i].value === "gone").map((r) => r.endpoint);
  const failed = results.filter((r) => r.status === "rejected");
  for (const f of failed.slice(0, 3)) {
    console.warn("[push] send failed:", f.reason?.statusCode, f.reason?.body || f.reason?.message);
  }

  if (gone.length) {
    const list = gone.map((e) => `"${e.replace(/"/g, '\\"')}"`).join(",");
    await fetch(
      `${SUPABASE_URL}/rest/v1/push_subscriptions?endpoint=in.(${encodeURIComponent(list)})`,
      { method: "DELETE", headers: { ...serviceHeaders(), Prefer: "return=minimal" } }
    ).catch((err) => console.warn("[push] could not delete dead subscriptions:", err.message));
  }

  return { sent: results.length - gone.length - failed.length, gone: gone.length, failed: failed.length };
}
