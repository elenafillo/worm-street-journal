// ============================================================
// The print desk — every article that goes live is printed
// ============================================================
// Called from the three places a story goes live: api/submit.js (filed
// without "Wait for approval"), and api/wexgm.js (the Fed publishing a held
// story, with or without a market move). A held story prints when it is
// approved, never when it is filed.
//
// Server-side because the print desk answers no CORS preflight, so a browser
// cannot reach it — and because PRINT_TOKEN must not ship in the bundle.

import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });

const PRINT_URL = "https://submissions.wormstreetjournal.co.uk/articles";
const PRINT_TOKEN = process.env.PRINT_TOKEN;
const PRINT_AUTHOR = "liam@wormstreetjournal.co.uk";

// Vercel may freeze a function once it has replied, so callers await the
// print before replying. This caps how long a slow printer can delay that.
const TIMEOUT_MS = 5000;

/** Best effort: never throws. A failed print is logged, and the story stays published. */
export async function printArticle({ headline, body }) {
  if (!PRINT_TOKEN) {
    console.warn("[print] PRINT_TOKEN not set; not printing.");
    return;
  }
  try {
    const res = await fetch(PRINT_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${PRINT_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ subject: headline, body, author: PRINT_AUTHOR }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) console.error("[print] refused:", res.status, await res.text());
  } catch (err) {
    console.error("[print] not sent:", err);
  }
}
