// ============================================================
// WEX two-word codes
// ============================================================
// 40 × 40 = 1,600 combinations, in the pattern:
//     adjective · noun        e.g. slimy-dividend
//
// Both lists mix finance and worm-world words, so a code can land either way
// round: bullish-compost, soggy-pension, toxic-wormhole.
//
// These lists are NOT secret — but at 1,600 combinations a code is guessable
// by someone determined (with 80 players, roughly 1 in 20 random guesses hits
// a real one). That trade-off was made on purpose: short codes for a party of
// friends. If a code gets pranked, regenerate it from the GM Players tab.
//
// The gate has no autocomplete: guests type the words. normaliseCode() below
// absorbs casing and punctuation, but not misspellings. If someone is stuck at
// the door, look their code up in the GM Players tab.
//
// Rules if you edit them:
//   * No near-homophones across lists — a code gets shouted across a noisy
//     room. That is why there is no "muddy" (mud), "dirty" (dirt) or
//     "wriggly" (wriggle). "slimy" and "slime" are both in on request.
//   * Keep each list the same length so the combination count stays honest.

export const ADJECTIVES = [
  // finance
  "bullish", "bearish", "leveraged", "offshore", "volatile", "liquid", "solvent", "bankrupt",
  "premium", "subprime", "frozen", "hedged", "taxable", "golden", "risky", "toxic",
  "corporate", "private",
  // worm-world
  "slimy", "soggy", "grubby", "damp", "slippery", "squishy", "rainy", "earthy",
  "sticky", "squirmy",
  // character
  "shrewd", "sly", "greedy", "smug", "lucky", "dapper", "jolly", "grumpy",
  "sneaky", "cheeky", "bold", "humble",
];

export const NOUNS = [
  // finance
  "merger", "ledger", "dividend", "venture", "startup", "bonus", "budget", "futures",
  "portfolio", "asset", "invoice", "payroll", "broker", "ticker", "bailout", "loophole",
  "pension", "profit", "equity", "briefcase",
  // worm-world
  "clitellum", "slime", "compost", "burrow", "tunnel", "mulch", "soil", "puddle",
  "flowerbed", "wormhole", "wormcoin", "wriggle", "mud", "dirt", "raindrop", "pebble",
  "root", "garden", "drizzle", "underground",
];

export const TOTAL_COMBINATIONS = ADJECTIVES.length * NOUNS.length;

/** Draw one random code, e.g. "slimy-dividend". */
export function randomCode() {
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  return `${pick(ADJECTIVES)}-${pick(NOUNS)}`;
}

/**
 * Strip a typed code to letters and digits, lowercased — the same rule the
 * `players.code_norm` generated column applies in Postgres. Keeps "Slimy
 * Dividend", "slimy-dividend" and "SLIMYDIVIDEND" equivalent.
 */
export function normaliseCode(input) {
  return String(input || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}
