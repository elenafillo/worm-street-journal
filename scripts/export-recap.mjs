#!/usr/bin/env node
// ============================================================================
// WEX — export the recap snapshot
// ============================================================================
// Trading is over, so the recap page reads a frozen snapshot instead of
// querying Supabase. This pulls the ledgers once with the service-role key,
// replays every trade against every price tick, and writes public/recap.json.
//
//   node scripts/export-recap.mjs
//
// Read-only: nothing here writes to the database. Needs SUPABASE_URL and
// SUPABASE_SERVICE_ROLE_KEY in .env.local (`vercel env pull` puts them there).
//
// No player codes leave the database — only display names and ids, and the id
// is not a credential (the code is). Unclaimed players have no name and never
// played, so they are left out; GMs are left out as on the leaderboard.
//
// Why a replay: there is no wealth history table. Net worth at time t is cash
// plus shares × price, and both are fully determined by the trades and ticks up
// to t. The replay is checked against the live `players.cash` and `holdings`
// before anything is written, so a snapshot that disagrees with the database
// never ships.
// ============================================================================

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "public", "recap.json");

process.loadEnvFile(join(ROOT, ".env.local"));
const URL = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL || !KEY) {
  console.error("Need SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.");
  process.exit(1);
}

// Series resolution. Two minutes keeps a zoomed-in window smooth and the whole
// file around 200KB; drift ticks are once a minute, so finer buys little.
const STEP_MS = 2 * 60 * 1000;
// A gap in price ticks longer than this means the market was shut.
const SESSION_GAP_MS = 30 * 60 * 1000;
// Stories filed before this don't count towards the WSJ section — test posts
// and the pre-party trail, not the weekend's journalism. Fri 27 Nov, UK time.
const WEEKEND_START = "2026-11-27T00:00:00Z";
// Net worth is stored in thousands — the smallest final fortune is ~40k, so
// nothing a chart can show is lost, and the file shrinks by a third.
const UNIT = 1000;

// ---------------------------------------------------------------------------
// Fetch
// ---------------------------------------------------------------------------
async function all(table, select, order) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const res = await fetch(`${URL}/rest/v1/${table}?select=${select}&order=${order}`, {
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, Range: `${from}-${from + 999}` },
    });
    if (!res.ok) throw new Error(`${table}: ${res.status} ${await res.text()}`);
    const page = await res.json();
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

const [allPlayers, allCompanies, holdings, trades, ticks, events, [market], articles, filers] = await Promise.all([
  all("players", "id,display_name,cash,starting_cash,is_claimed,is_gm", "created_at"),
  all("companies", "id,ticker,name,ceo_name,color,open_price,price,is_listed,sort_order", "sort_order"),
  all("holdings", "player_id,company_id,shares", "player_id"),
  all("trades", "id,player_id,company_id,side,shares,exec_price,total,price_before,price_after,created_at", "id"),
  all("price_ticks", "company_id,price,reason,created_at", "id"),
  all("market_events", "company_id,headline,pct_change,moves,article_id,created_at", "id"),
  all("market_state", "opened_at,closed_at", "id"),
  // Published stories only: a hidden or still-held one stays secret here too.
  all("articles", `id,created_at&hidden=eq.false&held=eq.false&created_at=gte.${WEEKEND_START}`, "created_at"),
  all("article_filers", "article_id,player_id,trading_name", "article_id"),
]);

const ms = (iso) => new Date(iso).getTime();
const players = allPlayers.filter((p) => p.is_claimed && !p.is_gm);
const companies = allCompanies.filter((c) => c.is_listed);
const pIdx = new Map(players.map((p, i) => [p.id, i]));
const cIdx = new Map(companies.map((c, i) => [c.id, i]));

// ---------------------------------------------------------------------------
// Sessions — the two nights, from gaps in the once-a-minute drift ticks
// ---------------------------------------------------------------------------
const tickTimes = [...new Set(ticks.map((k) => ms(k.created_at)))].sort((a, b) => a - b);
const sessions = [[tickTimes[0], tickTimes[0]]];
for (const t of tickTimes) {
  const cur = sessions.at(-1);
  if (t - cur[1] > SESSION_GAP_MS) sessions.push([t, t]);
  else cur[1] = t;
}
const t0 = sessions[0][0];
const tEnd = Math.max(sessions.at(-1)[1], market.closed_at ? ms(market.closed_at) : 0);
sessions.at(-1)[1] = tEnd;

// ---------------------------------------------------------------------------
// Replay
// ---------------------------------------------------------------------------
const price = companies.map((c) => Number(c.open_price));
const cash = players.map((p) => Number(p.starting_cash));
const shares = players.map(() => companies.map(() => 0));
const netWorth = (i) => shares[i].reduce((sum, s, c) => sum + s * price[c], cash[i]);

// Ticks and trades on one timeline. A trade and its own tick share a
// timestamp; either order gives the same state once both are applied.
const timeline = [
  ...ticks.map((k) => ({ t: ms(k.created_at), tick: k })),
  ...trades.map((x) => ({ t: ms(x.created_at), trade: x })),
].sort((a, b) => a.t - b.t);

// Grid points sit on whole seconds after t0, the resolution the snapshot
// stores times in, so the browser re-deriving anything from trades and ticks
// (a player's holdings) lands on exactly the same state as this replay.
const grid = [];
for (const [a, b] of sessions) {
  const sa = Math.ceil((a - t0) / 1000), sb = Math.ceil((b - t0) / 1000);
  for (let sec = sa; sec < sb; sec += STEP_MS / 1000) grid.push(t0 + sec * 1000);
  grid.push(t0 + sb * 1000);
}

const series = players.map(() => []);
const peak = players.map((p) => ({ w: Number(p.starting_cash), t: t0 }));
const leaders = [];          // [{ from, player }] — a new entry on every lead change
let marketPeak = { w: -Infinity, t: t0 };
let g = 0;

function sampleUpTo(t) {
  while (g < grid.length && grid[g] <= t) {
    for (let i = 0; i < players.length; i++) series[i].push(Math.round(netWorth(i) / UNIT));
    g++;
  }
}

for (let e = 0; e < timeline.length; e++) {
  const { t, tick, trade } = timeline[e];
  // Grid points strictly before this event see the state before it.
  sampleUpTo(t - 1);
  if (tick) {
    const c = cIdx.get(tick.company_id);
    if (c !== undefined) price[c] = Number(tick.price);
  } else {
    const i = pIdx.get(trade.player_id);
    const c = cIdx.get(trade.company_id);
    if (i === undefined || c === undefined) continue;
    const sign = trade.side === "buy" ? 1 : -1;
    cash[i] -= sign * Number(trade.total);
    shares[i][c] += sign * trade.shares;
  }
  // Only score the state once every event at this instant has landed.
  if (timeline[e + 1]?.t === t) continue;
  let total = 0, best = -1, bestW = -Infinity;
  for (let i = 0; i < players.length; i++) {
    const w = netWorth(i);
    total += w;
    if (w > peak[i].w) peak[i] = { w, t };
    if (w > bestW) { bestW = w; best = i; }
  }
  if (total > marketPeak.w) marketPeak = { w: total, t };
  if (leaders.at(-1)?.player !== best) leaders.push({ from: t, player: best });
}
sampleUpTo(Infinity);

// ---------------------------------------------------------------------------
// Check the replay against the database before writing anything
// ---------------------------------------------------------------------------
const problems = [];
players.forEach((p, i) => {
  if (Math.abs(cash[i] - Number(p.cash)) > 1) problems.push(`cash ${p.display_name}: ${cash[i]} vs ${p.cash}`);
});
for (const h of holdings) {
  const i = pIdx.get(h.player_id), c = cIdx.get(h.company_id);
  if (i === undefined || c === undefined) continue;
  if (shares[i][c] !== h.shares) problems.push(`holding ${players[i].display_name} ${companies[c].ticker}`);
}
companies.forEach((c, k) => {
  if (Math.abs(price[k] - Number(c.price)) > 0.01) problems.push(`price ${c.ticker}: ${price[k]} vs ${c.price}`);
});
if (problems.length) {
  console.error("Replay disagrees with the database:\n  " + problems.join("\n  "));
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Per-trade P&L (sells, against the average cost of the shares held)
// ---------------------------------------------------------------------------
const basis = players.map(() => companies.map(() => ({ shares: 0, cost: 0 })));
const tradeRows = [];
const sells = [];
for (const x of trades) {
  const i = pIdx.get(x.player_id), c = cIdx.get(x.company_id);
  if (i === undefined || c === undefined) continue;
  const b = basis[i][c];
  let pnl = null;
  if (x.side === "buy") {
    b.shares += x.shares;
    b.cost += Number(x.total);
  } else {
    const avg = b.cost / b.shares;
    pnl = Number(x.total) - avg * x.shares;
    sells.push({ player: i, company: c, shares: x.shares, pnl, pct: (Number(x.exec_price) / avg - 1) * 100, t: ms(x.created_at) });
    b.cost -= avg * x.shares;
    b.shares -= x.shares;
  }
  // Rounded UP to the second, as are the ticks below, so "at or before grid
  // point g" in the browser agrees exactly with the replay here.
  tradeRows.push([
    Math.ceil((ms(x.created_at) - t0) / 1000), i, c, x.side === "buy" ? 1 : -1, x.shares,
    Math.round(Number(x.total)), Number(x.price_before), Number(x.price_after),
    pnl === null ? null : Math.round(pnl),
  ]);
}

// ---------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------
const playerRows = players.map((p, i) => {
  const mine = tradeRows.filter((r) => r[1] === i);
  return {
    id: p.id,
    name: p.display_name,
    start: Number(p.starting_cash),
    final: Math.round(netWorth(i)),
    peak: Math.round(peak[i].w),
    peakAt: Math.round((peak[i].t - t0) / 1000),
    trades: mine.length,
    volume: mine.reduce((sum, r) => sum + r[5], 0),
  };
});

// ---------------------------------------------------------------------------
// Moments for the wealth distribution
// ---------------------------------------------------------------------------
// Exact net worth at each, not read off the 2-minute grid, so the histogram's
// "peak" really is the peak. Re-run the replay up to each instant — cheap.
function worthAt(at) {
  const pr = companies.map((c) => Number(c.open_price));
  const ca = players.map((p) => Number(p.starting_cash));
  const sh = players.map(() => companies.map(() => 0));
  for (const { t, tick, trade } of timeline) {
    if (t > at) break;
    if (tick) {
      const c = cIdx.get(tick.company_id);
      if (c !== undefined) pr[c] = Number(tick.price);
    } else {
      const i = pIdx.get(trade.player_id), c = cIdx.get(trade.company_id);
      if (i === undefined || c === undefined) continue;
      const sign = trade.side === "buy" ? 1 : -1;
      ca[i] -= sign * Number(trade.total);
      sh[i][c] += sign * trade.shares;
    }
  }
  return players.map((_, i) => Math.round(sh[i].reduce((s, n, c) => s + n * pr[c], ca[i])));
}

const moments = [
  { id: "start", label: "Start", t: t0, worth: players.map((p) => Number(p.starting_cash)) },
  { id: "night1", label: "End of night 1", t: sessions[0][1] },
  { id: "peak", label: "The peak", t: marketPeak.t },
  { id: "close", label: "Close", t: tEnd },
].map((m) => ({
  id: m.id,
  label: m.label,
  at: Math.round((m.t - t0) / 1000),
  worth: m.worth ?? worthAt(m.t),
}));

// ---------------------------------------------------------------------------
// Hall of fame
// ---------------------------------------------------------------------------
const byPnl = [...sells].sort((a, b) => b.pnl - a.pnl);
const sellRow = (s) => ({
  player: s.player, company: s.company, shares: s.shares,
  pnl: Math.round(s.pnl), pct: Math.round(s.pct), at: Math.round((s.t - t0) / 1000),
});
const bigWorm = playerRows.reduce((best, p, i) => (p.volume > playerRows[best].volume ? i : best), 0);
const icarus = playerRows.reduce(
  (best, p, i) => (p.peak - p.final > playerRows[best].peak - playerRows[best].final ? i : best), 0);

// ---------------------------------------------------------------------------
// WSJ — who wrote the most, and how many stories moved the market
// ---------------------------------------------------------------------------
// Bylines are by the logged-in trading name, not the name on the story — the
// Fed's own view, made public now the game is over. A story filed without a
// login has no one to credit, so it counts towards the total but no writer.
const filerOf = new Map(filers.map((f) => [f.article_id, f]));
const writerCounts = new Map();
for (const a of articles) {
  const f = filerOf.get(a.id);
  if (!f) continue;
  const i = f.player_id ? pIdx.get(f.player_id) : undefined;
  const key = i !== undefined ? `p${i}` : `n${f.trading_name}`;
  const w = writerCounts.get(key) ?? { player: i ?? null, name: i !== undefined ? players[i].display_name : f.trading_name, stories: 0 };
  w.stories++;
  writerCounts.set(key, w);
}
const writers = [...writerCounts.values()].sort((a, b) => b.stories - a.stories || a.name.localeCompare(b.name));

const published = new Set(articles.map((a) => a.id));
const movers = new Set(events.filter((e) => e.article_id && published.has(e.article_id)).map((e) => e.article_id));

const wsj = {
  stories: articles.length,
  writers,
  movedMarket: movers.size,
};

const snapshot = {
  generatedAt: new Date().toISOString(),
  t0: new Date(t0).toISOString(),
  unit: UNIT,
  stepSeconds: STEP_MS / 1000,
  sessions: sessions.map(([a, b]) => [Math.round((a - t0) / 1000), Math.round((b - t0) / 1000)]),
  // Seconds since t0. Grid points run through each session in turn and skip
  // the closed day between them, which is exactly what the chart squashes.
  grid: grid.map((t) => Math.round((t - t0) / 1000)),
  companies: companies.map((c, k) => ({
    ticker: c.ticker,
    name: c.name.trim(),
    ceo: c.ceo_name,
    color: c.color,
    open: Number(c.open_price),
    close: Number(c.price),
    ticks: ticks
      .filter((tk) => tk.company_id === c.id)
      .map((tk) => [Math.ceil((ms(tk.created_at) - t0) / 1000), Number(tk.price)]),
  })),
  players: playerRows,
  // Net worth per player per grid point, in `unit`s.
  series,
  // [at, player, company, side (1 buy / -1 sell), shares, total, priceBefore, priceAfter, pnl (sells only)]
  trades: tradeRows,
  events: events.map((e) => ({
    at: Math.round((ms(e.created_at) - t0) / 1000),
    headline: e.headline,
    company: e.company_id ? cIdx.get(e.company_id) ?? null : null,
    pct: Number(e.pct_change),
    moves: e.moves?.map((m) => ({ company: cIdx.get(m.company_id) ?? null, pct: Number(m.pct) })) ?? null,
  })),
  leaders: leaders.map((l) => ({ at: Math.round((l.from - t0) / 1000), player: l.player })),
  moments,
  hallOfFame: {
    bestSells: byPnl.slice(0, 5).map(sellRow),
    worstSells: byPnl.slice(-5).reverse().map(sellRow),
    biggestTrades: [...tradeRows].sort((a, b) => b[5] - a[5]).slice(0, 5),
    bigWorm,
    icarus,
  },
  wsj,
};

const json = JSON.stringify(snapshot);
writeFileSync(OUT, json);
console.log(`Wrote ${OUT} — ${(json.length / 1024).toFixed(0)}KB`);
console.log(`${articles.length} stories, ${writers.length} writers, ${movers.size} moved the market`);
console.log(`${players.length} players, ${tradeRows.length} trades, ${grid.length} grid points, ${leaders.length} lead changes`);
