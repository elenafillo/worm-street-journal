// ============================================================
// Party-wide config
// ============================================================
// Update PARTY_THURSDAY before each event.
//
// Note for WEX: the exchange's tunables (min_price, max_impact, per-company
// liquidity, per-player starting cash) deliberately live in the database, not
// here, so they can be adjusted mid-party without a deploy. Resist adding them.

export const DISPLAY_STYLE = "modern"; // "classic" | "modern"
export const PARTY_THURSDAY = "2026-11-26"; // ISO date of the party's Thursday
export const BREAKING_DURATION_MS = 5 * 60 * 1000; // how long the breaking banner stays live

// Whether filing a story needs a WEX login. Off while the codes aren't handed
// out: anyone can file, and a login only adds the Fed's note of who it was,
// "Wait for approval" and press releases. Read by the form and /api/submit.
export const FILING_NEEDS_LOGIN = false;

// Web Push. The public half of the VAPID pair, which is public by design: the
// browser hands it to Apple or Google when it subscribes. The private half is
// VAPID_PRIVATE_KEY, server-side only. Change the two together, and every
// phone has to subscribe again.
export const VAPID_PUBLIC_KEY = "BE1CSWBiB_pi0R5b61CMGOrEwyKKpZeiLtkLeKV630IRyvbsWzdZESgf09kiLWcG808XXDZF2-i77ISlNknr_m8";

// What a device can sign up for, in the order the Notifications screen lists
// them. /api/push refuses any other key.
export const PUSH_CHANNELS = [
  { key: "stories",  label: "New stories",  hint: "Each story as it goes on the broadsheet." },
  { key: "comments", label: "Every comment", hint: "Each comment on any story." },
];
