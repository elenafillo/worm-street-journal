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
