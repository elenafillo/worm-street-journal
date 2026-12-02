// ============================================================
// The recap — shaping the frozen snapshot for the page
// ============================================================
// public/recap.json is written once by scripts/export-recap.mjs, after the
// market closed. Everything in it is compact (seconds since t0, net worth in
// thousands, trades as arrays) so a phone downloads ~150KB, not a megabyte.
// This unpacks it once into what the charts actually want: real timestamps,
// a squashed time axis, and per-player summaries.

import { buildTimeScale } from "./chartSeries.js";
import { SERIES_COLORS } from "./palette.js";
import { formatWormcoin } from "./format.js";

// The seven company colours plus the validated eighth slot (red). Checked on
// white for lightness, chroma, colour-vision separation and contrast; three
// of them sit below 3:1, which is why every highlighted line carries a name.
export const PLAYER_COLORS = [...SERIES_COLORS, "#e34948"];
// The logged-in guest is drawn in ink rather than a hue, so "you" never
// competes with the top four for a colour and always reads as the boldest line.
export const YOU_COLOR = "#111111";
export const GREY_LINE = "#d4d4d4";
export const MAX_LINES = 8;
export const DEFAULT_TOP = 4;

// Leads shorter than this are folded into their neighbours on the "who was on
// top" band — around midnight on Saturday the lead flipped every minute.
const MIN_LEAD_MS = 10 * 60_000;
// The closed day between the two nights, drawn this wide on every time axis.
const GAP_CHART_MS = 90 * 60_000;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const pad2 = (n) => String(n).padStart(2, "0");

/** "19:24" */
export const clock = (t) => {
  const d = new Date(t);
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};
/** "Sat 19:24" */
export const dayClock = (t) => `${WEEKDAYS[new Date(t).getDay()]} ${clock(t)}`;
export const weekday = (t) => WEEKDAYS[new Date(t).getDay()];

/** formatWormcoin, plus billions — the weekend's volume needs them. */
export function money(v) {
  if (Math.abs(v) >= 1e9) return `${(v / 1e9).toFixed(2).replace(/\.?0+$/, "")}B`;
  return formatWormcoin(v);
}
export function signedMoney(v) {
  const sign = v > 0 ? "+" : v < 0 ? "−" : "";
  return `${sign}${money(Math.abs(v))}`;
}
/** A return as a whole percentage with separators: "+1,199%", "−98%". */
export function returnPct(multiple) {
  const p = Math.round((multiple - 1) * 100);
  const sign = p > 0 ? "+" : p < 0 ? "−" : "";
  return `${sign}${Math.abs(p).toLocaleString("en-GB")}%`;
}

/** Index of the first element of a sorted array that is >= v. */
export function lowerBound(arr, v) {
  let lo = 0, hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function prepare(s) {
  const t0 = Date.parse(s.t0);
  const at = (sec) => t0 + sec * 1000;

  const grid = s.grid.map(at);
  const sessions = s.sessions.map(([a, b]) => [at(a), at(b)]);
  const tStart = grid[0];
  const tEnd = grid.at(-1);
  const scale = buildTimeScale({
    times: grid, t0: tStart, t1: tEnd, gapMs: 30 * 60_000, gapChartMs: GAP_CHART_MS,
  });
  const gx = grid.map(scale.toChart);

  // Net worth per player per grid point, back in wormcoins.
  const worth = s.series.map((row) => row.map((v) => Math.max(v, 1) * s.unit));

  const trades = s.trades.map(([sec, player, company, side, shares, total, before, after, pnl]) => ({
    t: at(sec), player, company, side: side === 1 ? "buy" : "sell", shares, total, before, after, pnl,
  }));

  const byFinal = s.players.map((_, i) => i).sort((a, b) => s.players[b].final - s.players[a].final);
  const rank = new Array(s.players.length);
  byFinal.forEach((p, r) => { rank[p] = r + 1; });

  const players = s.players.map((p, i) => {
    const sells = trades.filter((x) => x.player === i && x.pnl !== null);
    const best = sells.reduce((b, x) => (!b || x.pnl > b.pnl ? x : b), null);
    const worst = sells.reduce((w, x) => (!w || x.pnl < w.pnl ? x : w), null);
    return {
      ...p,
      index: i,
      peakT: at(p.peakAt),
      multiple: p.final / p.start,
      fall: p.peak - p.final,
      rank: rank[i],
      best,
      worst: worst && worst.pnl < 0 ? worst : null,
    };
  });

  const events = s.events.map((e) => ({ ...e, t: at(e.at) }));
  const companies = s.companies.map((c, k) => ({
    ...c,
    index: k,
    ticks: c.ticks.map(([sec, price]) => ({ t: at(sec), v: price })),
  }));

  // Each company's price at every grid point — what one player's holdings are
  // valued against when their card draws them.
  const priceGrid = companies.map((c) => {
    const out = [];
    let k = 0;
    let v = c.open;
    for (const t of grid) {
      while (k < c.ticks.length && c.ticks[k].t <= t) v = c.ticks[k++].v;
      out.push(v);
    }
    return out;
  });

  const moments = s.moments.map((m) => {
    const t = at(m.at);
    return { ...m, t, g: Math.min(grid.length - 1, lowerBound(grid, t)) };
  });

  return {
    t0, tStart, tEnd, grid, gx, sessions, scale, worth, trades, players, byFinal,
    events, companies, priceGrid, moments,
    leaders: smoothLeaders(s.leaders.map((l) => ({ player: l.player, t: at(l.at) })), tEnd),
    hall: {
      bestSells: s.hallOfFame.bestSells.map((x) => ({ ...x, t: at(x.at) })),
      worstSells: s.hallOfFame.worstSells.map((x) => ({ ...x, t: at(x.at) })),
      biggest: s.hallOfFame.biggestTrades.map(([sec, player, company, side, shares, total]) => ({
        t: at(sec), player, company, side: side === 1 ? "buy" : "sell", shares, total,
      })),
      bigWorm: s.hallOfFame.bigWorm,
      icarus: s.hallOfFame.icarus,
    },
    wsj: s.wsj,
  };
}

/** Lead changes → segments, with the minute-long flickers folded away. */
function smoothLeaders(raw, tEnd) {
  let segs = raw.map((l, i) => ({ player: l.player, a: l.t, b: raw[i + 1]?.t ?? tEnd }));
  for (;;) {
    segs = segs.reduce((out, seg) => {
      const prev = out.at(-1);
      if (prev && prev.player === seg.player) prev.b = seg.b;
      else out.push({ ...seg });
      return out;
    }, []);
    const short = segs.findIndex((seg, k) => k > 0 && seg.b - seg.a < MIN_LEAD_MS);
    if (short < 0) return segs;
    segs[short - 1].b = segs[short].b;
    segs.splice(short, 1);
  }
}

/** Net worth of every player at grid point g. */
export const worthAtGrid = (data, g) => data.worth.map((row) => row[g]);

/**
 * Clock-aligned axis ticks across the visible window, skipping the closed day.
 * The step grows until labels sit at least `minPx` apart.
 */
export function timeTicks(data, c0, c1, plotWidth, minPx = 40) {
  const steps = [5, 10, 15, 30, 60, 120, 180, 240, 360].map((m) => m * 60_000);
  const pxPerChart = plotWidth / Math.max(1, c1 - c0);
  for (const step of steps) {
    const out = [];
    for (const [a, b] of data.sessions) {
      for (let t = Math.ceil(a / step) * step; t <= b; t += step) {
        const c = data.scale.toChart(t);
        if (c >= c0 && c <= c1) out.push({ t, c });
      }
    }
    const tooClose = out.some((tk, i) => i > 0 && (tk.c - out[i - 1].c) * pxPerChart < minPx);
    if (!tooClose || step === steps.at(-1)) return out;
  }
  return [];
}

/** Log-scale gridlines: 1-2-5 steps, thinned to 1× when there are too many. */
export function logTicks(lo, hi, maxCount = 6) {
  const out = [];
  for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) {
    for (const m of [1, 2, 5]) {
      const v = m * 10 ** e;
      if (v >= lo && v <= hi) out.push({ v, major: m === 1 });
    }
  }
  return out.length > maxCount ? out.filter((t) => t.major) : out;
}

/**
 * Highlighted lines carry their colour for as long as they stay highlighted —
 * colour follows the player, never their slot in the list, so removing one
 * never repaints the others.
 */
export function addHighlight(list, player, me) {
  if (list.some((h) => h.player === player) || list.length >= MAX_LINES) return list;
  if (player === me) return [...list, { player, color: YOU_COLOR }];
  const used = new Set(list.map((h) => h.color));
  const color = PLAYER_COLORS.find((c) => !used.has(c)) ?? PLAYER_COLORS[0];
  return [...list, { player, color }];
}

export function defaultHighlights(data, me) {
  let list = [];
  for (const p of data.byFinal.slice(0, DEFAULT_TOP)) list = addHighlight(list, p, me);
  if (me !== null && me !== undefined) list = addHighlight(list, me, me);
  return list;
}
