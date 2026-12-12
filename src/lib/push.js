// ============================================================
// Web Push, the browser half
// ============================================================
// A subscription belongs to this browser on this device, not to a player: no
// login needed. The server keeps it in push_subscriptions (supabase/push.sql)
// via /api/push. Which channels this device is on is mirrored in localStorage
// so the Notifications screen can draw without a round trip.
//
// iOS allows push only from the Home Screen app (iOS 16.4+), so a Safari tab
// gets told to add it there first.

import { VAPID_PUBLIC_KEY, PUSH_CHANNELS } from "./config.js";

const CHANNELS_KEY = "wsj-push-channels";
const SW_URL = "/sw.js";

export function isIOS() {
  // iPadOS reports itself as a Mac; the touch screen gives it away.
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function isStandalone() {
  return window.navigator.standalone === true
    || window.matchMedia?.("(display-mode: standalone)").matches;
}

/** "ok", "ios-install" (Safari tab: add to Home Screen first), "ios-old"
 *  (Home Screen app, but iOS before 16.4), or "unsupported" (an in-app
 *  browser, or an old one). */
export function pushSupport() {
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (supported) return "ok";
  if (isIOS()) return isStandalone() ? "ios-old" : "ios-install";
  return "unsupported";
}

/** Called once at startup. Nothing to do on a browser without push. */
export function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  navigator.serviceWorker.register(SW_URL).catch((err) => {
    console.warn("[push] service worker failed to register:", err);
  });
}

function storedChannels() {
  try { return JSON.parse(localStorage.getItem(CHANNELS_KEY)) || []; } catch { return []; }
}

function storeChannels(channels) {
  try { localStorage.setItem(CHANNELS_KEY, JSON.stringify(channels)); } catch { /* not fatal */ }
}

/** The channels this device gets now. Empty unless the browser still holds a
 *  live subscription with permission granted, whatever localStorage says. */
export async function currentChannels() {
  if (pushSupport() !== "ok" || Notification.permission !== "granted") return [];
  const reg = await navigator.serviceWorker.getRegistration(SW_URL);
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return [];
  const valid = PUSH_CHANNELS.map((c) => c.key);
  return storedChannels().filter((k) => valid.includes(k));
}

async function post(body) {
  const res = await fetch("/api/push", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "The wire is down. Try again.");
  return data;
}

function keyBytes(base64url) {
  const b64 = base64url.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
}

async function subscribe(reg) {
  const options = { userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) };
  const existing = await reg.pushManager.getSubscription();
  if (existing) return existing;
  try {
    return await reg.pushManager.subscribe(options);
  } catch (err) {
    // A subscription made with an older VAPID key blocks a new one. Drop it.
    if (err.name !== "InvalidStateError") throw err;
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    return reg.pushManager.subscribe(options);
  }
}

/**
 * Put this device on exactly these channels. An empty list unsubscribes it.
 * Call straight from a tap: iOS only shows the permission prompt for one.
 * Returns the channels now on, or throws with a message fit to show.
 */
export async function setChannels(channels) {
  if (channels.length === 0) {
    const reg = await navigator.serviceWorker.getRegistration(SW_URL);
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await post({ action: "unsubscribe", endpoint: sub.endpoint });
      await sub.unsubscribe();
    }
    storeChannels([]);
    return [];
  }

  // Ask before any other await, while the tap still counts as a tap.
  const permission = Notification.permission === "granted"
    ? "granted"
    : await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Notifications are blocked. Turn them on for this site in your phone's settings.");
  }

  const reg = await navigator.serviceWorker.register(SW_URL);
  await navigator.serviceWorker.ready;
  const sub = await subscribe(reg);
  await post({ action: "subscribe", subscription: sub.toJSON(), channels });
  storeChannels(channels);
  return channels;
}
