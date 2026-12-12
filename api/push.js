import { SUPABASE_URL, serviceHeaders, jsonBody, rest } from "./_supabase.js";
import { PUSH_CHANNELS } from "../src/lib/config.js";

// Saving a device's push subscription. See supabase/push.sql and src/lib/push.js.
//
// No login: a subscription belongs to a device, not a player. Actions:
//   subscribe    { subscription, channels }  insert, or update the channels
//   unsubscribe  { endpoint }                forget it
//   replace      { old_endpoint, subscription }
//                the push service rotated it; carry the channels over. Sent by
//                the service worker, not by a person.
//
// Endpoints must be on a known push service. The sender will POST to them, so
// an arbitrary URL here would let anyone point our server at anything.

const PUSH_HOSTS = [
  "fcm.googleapis.com",          // Chrome, Edge on Android, Samsung Internet
  "android.googleapis.com",      // older Chrome
  "push.services.mozilla.com",   // Firefox (updates.push.services.mozilla.com)
  "push.apple.com",              // Safari (web.push.apple.com)
  "notify.windows.com",          // Edge on Windows (*.notify.windows.com)
];

const CHANNEL_KEYS = PUSH_CHANNELS.map((c) => c.key);
const TABLE = `${SUPABASE_URL}/rest/v1/push_subscriptions`;

function validEndpoint(endpoint) {
  if (typeof endpoint !== "string" || endpoint.length > 1000) return false;
  try {
    const url = new URL(endpoint);
    return url.protocol === "https:"
      && PUSH_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
  } catch {
    return false;
  }
}

/** The bits of a PushSubscription.toJSON() we keep, or null if it is bad. */
function cleanSubscription(sub) {
  const endpoint = sub?.endpoint;
  const p256dh = sub?.keys?.p256dh;
  const auth = sub?.keys?.auth;
  const b64url = /^[A-Za-z0-9_-]{16,200}$/;
  if (!validEndpoint(endpoint) || !b64url.test(p256dh || "") || !b64url.test(auth || "")) return null;
  return { endpoint, p256dh, auth };
}

async function upsert(row) {
  const r = await fetch(`${TABLE}?on_conflict=endpoint`, {
    method: "POST",
    headers: { ...serviceHeaders(), Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({ ...row, updated_at: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error(`push_subscriptions upsert → ${r.status}: ${await r.text()}`);
}

async function remove(endpoint) {
  const r = await fetch(`${TABLE}?endpoint=eq.${encodeURIComponent(endpoint)}`, {
    method: "DELETE",
    headers: { ...serviceHeaders(), Prefer: "return=minimal" },
  });
  if (!r.ok) throw new Error(`push_subscriptions delete → ${r.status}: ${await r.text()}`);
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();

  const payload = jsonBody(req);
  if (!payload) return res.status(400).json({ error: "Malformed request." });

  try {
    if (payload.action === "subscribe") {
      const sub = cleanSubscription(payload.subscription);
      if (!sub) return res.status(400).json({ error: "This browser sent a subscription we can't use." });
      const channels = Array.isArray(payload.channels)
        ? [...new Set(payload.channels)].filter((c) => CHANNEL_KEYS.includes(c))
        : [];
      if (channels.length === 0) {
        await remove(sub.endpoint);
        return res.status(200).json({ ok: true, channels: [] });
      }
      await upsert({ ...sub, channels });
      return res.status(200).json({ ok: true, channels });
    }

    if (payload.action === "unsubscribe") {
      if (!validEndpoint(payload.endpoint)) return res.status(400).json({ error: "No such subscription." });
      await remove(payload.endpoint);
      return res.status(200).json({ ok: true });
    }

    if (payload.action === "replace") {
      const sub = cleanSubscription(payload.subscription);
      if (!sub || !validEndpoint(payload.old_endpoint)) return res.status(400).json({ error: "Bad subscription." });
      const old = await rest(
        "push_subscriptions",
        `select=channels&endpoint=eq.${encodeURIComponent(payload.old_endpoint)}`
      );
      if (!old.length) return res.status(404).json({ error: "No such subscription." });
      await upsert({ ...sub, channels: old[0].channels });
      if (payload.old_endpoint !== sub.endpoint) await remove(payload.old_endpoint);
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: "Unknown action." });
  } catch (err) {
    console.error("[api/push]", err);
    return res.status(500).json({ error: "The wire is down. Try again." });
  }
}
