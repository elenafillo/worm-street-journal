import { useMemo, useRef, useState } from "react";
import { spreadLabels } from "./chartSeries.js";
import { useWidth } from "./useWidth.js";
import RecapHoldings from "./RecapHoldings.jsx";
import {
  GREY_LINE, MAX_LINES, YOU_COLOR, addHighlight, clock, dayClock, defaultHighlights,
  logTicks, lowerBound, money, returnPct, signedMoney, timeTicks, weekday,
} from "./recapData.js";

// ============================================================
// The recap's main chart: everyone's fortune over the weekend
// ============================================================
// Forty-nine lines on a phone is a grey fog, so the fog is the point: every
// player is a faint grey line, and at most eight are drawn in colour — the top
// four, the guest themself (in ink), and whoever they pick. A second tab swaps
// the lines for trades-per-slot bars on the same axis, with the highlighted
// players' trades stacked in their colours.
//
// The vertical scale is LOG in both modes. Fortunes ran from 40k to 183M; on a
// linear axis everyone who started on 3M would be a flat line on the floor
// while Kil went to the moon. On a log axis a doubling is the same height
// wherever it happens, which is the comparison people actually make.
//
// Touch: a horizontal drag across the chart scrubs a readout, a vertical one
// still scrolls the page (touch-action: pan-y), and a tap picks the nearest line.

const CHART_H = 250;
const MARGIN = { l: 38, r: 78, t: 10, b: 30 };
const MIN_WINDOW = 20 * 60_000;    // chart units (ms) — the tightest zoom
const LABEL_CHARS = 10;

const shortName = (name) => (name.length > LABEL_CHARS ? `${name.slice(0, LABEL_CHARS - 1)}…` : name);

function presetsFor(data) {
  const c = data.scale.toChart;
  const [n1, n2] = data.sessions;
  return [
    { id: "all", label: "All", win: [0, data.scale.total] },
    { id: "n1", label: "Night 1", win: [c(n1[0]), c(n1[1])] },
    { id: "n2", label: "Night 2", win: [c(n2[0]), c(n2[1])] },
    // From an hour before the room's peak to the closing bell.
    { id: "crash", label: "The crash", win: [c(data.tEnd - 6 * 3_600_000), c(data.tEnd)] },
  ];
}

// Slot width for the trades tab, by how much market time is on screen.
function bucketMs(c0, c1) {
  const span = c1 - c0;
  if (span > 8 * 3_600_000) return 60 * 60_000;
  if (span > 2 * 3_600_000) return 15 * 60_000;
  return 5 * 60_000;
}

// ------------------------------------------------------------
// The chart
// ------------------------------------------------------------
function MarketChart({ data, tab, mode, win, highlights, card, marker, onPick }) {
  const [wrapRef, width] = useWidth();
  const svgRef = useRef(null);
  const [rawHover, setRawHover] = useState(null);   // { c, py, view }
  const press = useRef(null);

  const pw = Math.max(10, width - MARGIN.l - MARGIN.r);
  const ph = CHART_H - MARGIN.t - MARGIN.b;
  const [c0, c1] = win;
  const x = (c) => MARGIN.l + ((c - c0) / (c1 - c0)) * pw;
  const toC = (px) => Math.min(c1, Math.max(c0, c0 + ((px - MARGIN.l) / pw) * (c1 - c0)));
  const { gx, grid, worth, players, scale } = data;

  // A readout belongs to the view it was taken in: after a zoom or a tab
  // change it would point at nothing, so it simply stops applying.
  const view = `${c0}|${c1}|${tab}`;
  const hover = rawHover?.view === view ? rawHover : null;
  const setHover = (h) => setRawHover(h && { ...h, view });

  const i0 = Math.max(0, lowerBound(gx, c0) - 1);
  const i1 = Math.min(gx.length - 1, lowerBound(gx, c1));
  const value = (p, i) => (mode === "pct" ? worth[p][i] / players[p].start : worth[p][i]);

  // ---- Wealth tab geometry -------------------------------------------------
  const wealth = useMemo(() => {
    if (tab !== "wealth" || !width) return null;
    let lo = Infinity, hi = -Infinity;
    for (let p = 0; p < worth.length; p++) {
      for (let i = i0; i <= i1; i++) {
        const v = mode === "pct" ? worth[p][i] / players[p].start : worth[p][i];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    if (mode === "pct") { lo = Math.min(lo, 0.9); hi = Math.max(hi, 1.1); }
    const Llo = Math.log(lo) - 0.06 * Math.log(hi / lo);
    const Lhi = Math.log(hi) + 0.06 * Math.log(hi / lo);
    const y = (v) => MARGIN.t + ((Lhi - Math.log(v)) / (Lhi - Llo)) * ph;
    const stride = Math.max(1, Math.floor((i1 - i0) / (pw / 1.5)));
    const xs = (i) => MARGIN.l + ((gx[i] - c0) / (c1 - c0)) * pw;
    const paths = worth.map((row, p) => {
      const start = players[p].start;
      let d = "";
      for (let i = i0; ; i = Math.min(i + stride, i1)) {
        const v = mode === "pct" ? row[i] / start : row[i];
        d += `${d ? "L" : "M"}${xs(i).toFixed(1)},${y(v).toFixed(1)}`;
        if (i === i1) break;
      }
      return d;
    });
    return { y, paths, ticks: logTicks(Math.exp(Llo), Math.exp(Lhi)), lo: Math.exp(Llo), hi: Math.exp(Lhi) };
  }, [tab, width, worth, players, gx, mode, i0, i1, c0, c1, pw, ph]);

  // ---- Trades tab geometry -------------------------------------------------
  const bars = useMemo(() => {
    if (tab !== "trades" || !width) return null;
    const B = bucketMs(c0, c1);
    const tA = scale.fromChart(c0), tB = scale.fromChart(c1);
    const slots = new Map();
    for (const tr of data.trades) {
      if (tr.t < tA || tr.t > tB) continue;
      const key = Math.floor(tr.t / B);
      let slot = slots.get(key);
      if (!slot) { slot = { a: key * B, total: 0, by: new Map() }; slots.set(key, slot); }
      slot.total++;
      slot.by.set(tr.player, (slot.by.get(tr.player) || 0) + 1);
    }
    const list = [...slots.values()].sort((a, b) => a.a - b.a);
    const max = Math.max(1, ...list.map((s) => s.total));
    const step = max <= 10 ? 2 : max <= 50 ? 10 : max <= 100 ? 20 : 50;
    const top = Math.ceil(max / step) * step;
    return { B, list, top, y: (n) => MARGIN.t + ph - (n / top) * ph };
  }, [tab, width, data.trades, scale, c0, c1, ph]);

  // ---- Readout -------------------------------------------------------------
  const hoverG = hover ? Math.min(gx.length - 1, Math.max(0, lowerBound(gx, hover.c))) : null;
  const hoverT = hover ? scale.fromChart(hover.c) : null;
  const nearEvent = useMemo(() => {
    if (!hover) return null;
    const tol = ((c1 - c0) / pw) * 10;
    let best = null;
    for (const e of data.events) {
      const d = Math.abs(scale.toChart(e.t) - hover.c);
      if (d < tol && (!best || d < best.d)) best = { e, d };
    }
    return best?.e ?? null;
  }, [hover, data.events, scale, c0, c1, pw]);

  function localPoint(ev) {
    const r = svgRef.current.getBoundingClientRect();
    return { px: ev.clientX - r.left, py: ev.clientY - r.top };
  }
  function onPointerDown(ev) {
    const { px, py } = localPoint(ev);
    press.current = { px, py, at: Date.now() };
    setHover({ c: toC(px), py });
  }
  function onPointerMove(ev) {
    if (ev.pointerType !== "mouse" && !press.current) return;
    const { px, py } = localPoint(ev);
    setHover({ c: toC(px), py });
  }
  function onPointerUp(ev) {
    const start = press.current;
    press.current = null;
    if (!start || tab !== "wealth" || !wealth) return;
    const { px, py } = localPoint(ev);
    if (Math.abs(px - start.px) > 8 || Date.now() - start.at > 500) return;
    // A tap: the nearest line at that moment, if one is close enough to mean it.
    const g = Math.min(gx.length - 1, Math.max(0, lowerBound(gx, toC(px))));
    let best = null;
    for (let p = 0; p < worth.length; p++) {
      const d = Math.abs(wealth.y(value(p, g)) - py);
      if (d < 18 && (!best || d < best.d)) best = { p, d };
    }
    if (best) onPick(best.p);
  }

  const highlighted = new Set(highlights.map((h) => h.player));
  const xTicks = width ? timeTicks(data, c0, c1, pw) : [];
  const tA = scale.fromChart(c0), tB = scale.fromChart(c1);

  // Right-edge labels for the coloured lines.
  const labels = wealth
    ? spreadLabels(
        highlights.map((h) => ({ key: h.player, color: h.color, y: wealth.y(value(h.player, i1)) })),
        { top: MARGIN.t + 4, bottom: MARGIN.t + ph, gap: 12 },
      )
    : [];

  const readout = (() => {
    if (!hover) {
      return <span className="recap-readout-hint">
        Drag across the chart to read values{tab === "wealth" ? " · Change whether you show net worth or return with the tab." : ""}
      </span>;
    }
    if (tab === "wealth") {
      const rows = highlights
        .map((h) => ({ ...h, v: worth[h.player][hoverG] }))
        .sort((a, b) => b.v - a.v);
      return <>
        <span className="recap-readout-time">{dayClock(grid[hoverG])}</span>
        {rows.map((r) => (
          <span key={r.player} className="recap-readout-row">
            <i style={{ background: r.color }} />
            <b>{mode === "pct" ? returnPct(r.v / players[r.player].start) : money(r.v)}</b>
            {r.color === YOU_COLOR ? "You" : shortName(players[r.player].name)}
          </span>
        ))}
        {nearEvent && <span className="recap-readout-event">⚡ {nearEvent.headline}</span>}
      </>;
    }
    const B = bars.B;
    const a = Math.floor(hoverT / B) * B;
    const slot = bars.list.find((s) => s.a === a);
    return <>
      <span className="recap-readout-time">{dayClock(a)}–{clock(a + B)}</span>
      <span className="recap-readout-row"><b>{slot?.total ?? 0}</b> trades</span>
      {highlights.filter((h) => slot?.by.get(h.player)).map((h) => (
        <span key={h.player} className="recap-readout-row">
          <i style={{ background: h.color }} />
          <b>{slot.by.get(h.player)}</b>
          {h.color === YOU_COLOR ? "You" : shortName(players[h.player].name)}
        </span>
      ))}
    </>;
  })();

  const hoverX = hover ? x(hover.c) : null;

  return (
    <div ref={wrapRef} className="recap-chart-wrap">
      <div className="recap-readout">{readout}</div>
      {width > 0 && (
        <svg
          ref={svgRef}
          className="recap-chart"
          width={width}
          height={CHART_H}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => { press.current = null; }}
          onPointerLeave={(ev) => { if (ev.pointerType === "mouse") setHover(null); }}
        >
          <defs>
            <clipPath id="recap-plot-clip">
              <rect x={MARGIN.l} y={0} width={pw} height={CHART_H - MARGIN.b} />
            </clipPath>
          </defs>

          {/* The closed day, squashed and labelled so the axis never lies about time. */}
          <g clipPath="url(#recap-plot-clip)">
            {scale.gaps.map((g) => {
              const xa = x(g.ca), xb = x(g.cb);
              if (xb < MARGIN.l || xa > MARGIN.l + pw) return null;
              return <g key={g.ca}>
                <rect className="recap-gap" x={xa} y={MARGIN.t} width={xb - xa} height={ph} />
                {xb - xa > 9 && (
                  <text className="recap-gap-label" transform={`translate(${(xa + xb) / 2 + 3}, ${MARGIN.t + ph / 2}) rotate(-90)`}>
                    CLOSED {Math.round((g.b - g.a) / 3_600_000)}H
                  </text>
                )}
              </g>;
            })}
          </g>

          {wealth && <>
            {wealth.ticks.map((tk) => (
              <g key={tk.v}>
                <line
                  className={mode === "pct" && tk.v === 1 ? "recap-baseline" : "recap-grid"}
                  x1={MARGIN.l} x2={MARGIN.l + pw} y1={wealth.y(tk.v)} y2={wealth.y(tk.v)}
                />
                <text className="recap-axis" x={MARGIN.l - 4} y={wealth.y(tk.v) + 3} textAnchor="end">
                  {mode === "pct" ? returnPct(tk.v) : money(tk.v)}
                </text>
              </g>
            ))}
            <g clipPath="url(#recap-plot-clip)">
              {wealth.paths.map((d, p) => !highlighted.has(p) && p !== card && (
                <path key={p} d={d} className="recap-line" style={{ stroke: GREY_LINE, strokeWidth: 1 }} />
              ))}
              {card !== null && !highlighted.has(card) && (
                <path d={wealth.paths[card]} className="recap-line" style={{ stroke: "#666", strokeWidth: 2 }} />
              )}
              {highlights.map((h) => (
                <path
                  key={h.player}
                  d={wealth.paths[h.player]}
                  className="recap-line"
                  style={{ stroke: h.color, strokeWidth: h.player === card ? 3 : 2 }}
                />
              ))}
              {/* The open player's trades: filled for a buy, hollow for a sell. */}
              {card !== null && data.trades.map((tr, k) => {
                if (tr.player !== card || tr.t < tA || tr.t > tB) return null;
                const g = Math.min(gx.length - 1, lowerBound(grid, tr.t));
                const color = highlights.find((h) => h.player === card)?.color ?? "#666";
                return <circle
                  key={k}
                  cx={x(scale.toChart(tr.t))}
                  cy={wealth.y(value(card, g))}
                  r={3.5}
                  className="recap-dot"
                  style={{ stroke: color, fill: tr.side === "buy" ? color : "#fff" }}
                />;
              })}
            </g>
            {labels.map((l) => {
              const h = highlights.find((hh) => hh.player === l.key);
              return <g key={l.key} transform={`translate(${MARGIN.l + pw + 4}, ${l.y})`}>
                <line x1={0} x2={7} y1={0} y2={0} style={{ stroke: h.color, strokeWidth: 3 }} />
                <text className="recap-line-label" x={10} y={3}>
                  {h.color === YOU_COLOR ? "YOU" : shortName(players[l.key].name)}
                </text>
              </g>;
            })}
            {/* News, as ticks on the time axis; the readout names the nearest. */}
            {data.events.map((e, k) => {
              const c = scale.toChart(e.t);
              if (c < c0 || c > c1) return null;
              return <line key={k} className="recap-event" x1={x(c)} x2={x(c)} y1={MARGIN.t + ph - 6} y2={MARGIN.t + ph} />;
            })}
          </>}

          {bars && <>
            {[0, bars.top / 2, bars.top].map((n) => (
              <g key={n}>
                <line className="recap-grid" x1={MARGIN.l} x2={MARGIN.l + pw} y1={bars.y(n)} y2={bars.y(n)} />
                <text className="recap-axis" x={MARGIN.l - 4} y={bars.y(n) + 3} textAnchor="end">{n}</text>
              </g>
            ))}
            <g clipPath="url(#recap-plot-clip)">
              {bars.list.map((slot) => {
                const xa = x(scale.toChart(slot.a));
                const xb = x(scale.toChart(slot.a + bars.B));
                const w = Math.max(1, xb - xa - 1);
                const gap = w >= 4 ? 1 : 0;
                let n = 0;
                const parts = [];
                for (const h of highlights) {
                  const k = slot.by.get(h.player);
                  if (!k) continue;
                  parts.push(<rect key={h.player} x={xa} width={w} y={bars.y(n + k)}
                    height={Math.max(1, bars.y(n) - bars.y(n + k) - gap)} style={{ fill: h.color }} />);
                  n += k;
                }
                if (slot.total > n) {
                  parts.push(<rect key="rest" x={xa} width={w} y={bars.y(slot.total)}
                    height={Math.max(1, bars.y(n) - bars.y(slot.total) - gap)} className="recap-bar-rest" />);
                }
                return <g key={slot.a}>{parts}</g>;
              })}
            </g>
            <text className="recap-axis" x={MARGIN.l + pw + 4} y={MARGIN.t + 8}>
              trades / {bars.B >= 3_600_000 ? "hour" : `${bars.B / 60_000} min`}
            </text>
          </>}

          {/* The moment the distribution below is showing. */}
          {marker !== null && marker !== undefined && (() => {
            const c = scale.toChart(marker);
            if (c < c0 || c > c1) return null;
            return <line className="recap-marker" x1={x(c)} x2={x(c)} y1={MARGIN.t} y2={MARGIN.t + ph} />;
          })()}

          {xTicks.map((tk, k) => {
            const newDay = k === 0 || weekday(tk.t) !== weekday(xTicks[k - 1].t);
            return <g key={tk.t} transform={`translate(${x(tk.c)}, ${MARGIN.t + ph})`}>
              <line className="recap-tick" y1={0} y2={4} />
              <text className="recap-axis" y={14} textAnchor="middle">{clock(tk.t)}</text>
              {newDay && <text className="recap-axis strong" y={25} textAnchor="middle">{weekday(tk.t)}</text>}
            </g>;
          })}

          {hoverX !== null && (
            <line className="recap-crosshair" x1={hoverX} x2={hoverX} y1={MARGIN.t} y2={MARGIN.t + ph} />
          )}
          {hoverX !== null && wealth && highlights.map((h) => (
            <circle key={h.player} cx={hoverX} cy={wealth.y(value(h.player, hoverG))} r={3.5}
              style={{ fill: h.color, stroke: "#fff", strokeWidth: 2 }} />
          ))}

          {/* Hit layer last, over everything, across the whole plot. */}
          <rect className="recap-hit" x={MARGIN.l} y={0} width={pw} height={CHART_H - MARGIN.b} />
        </svg>
      )}
    </div>
  );
}

// ------------------------------------------------------------
// The zoom bar: the whole weekend in miniature, with a window to drag
// ------------------------------------------------------------
const BRUSH_H = 46;
const HANDLE_HIT = 16;

function Brush({ data, win, setWin }) {
  const [wrapRef, width] = useWidth();
  const drag = useRef(null);
  const total = data.scale.total;
  const bx = (c) => (c / total) * width;
  const fromX = (px) => Math.min(total, Math.max(0, (px / width) * total));

  // Trades per hour across the whole weekend: context, not a chart to read.
  const hours = useMemo(() => {
    const m = new Map();
    for (const tr of data.trades) {
      const k = Math.floor(tr.t / 3_600_000);
      m.set(k, (m.get(k) || 0) + 1);
    }
    const max = Math.max(...m.values());
    return [...m.entries()].map(([k, n]) => ({ a: k * 3_600_000, n, f: n / max }));
  }, [data.trades]);

  function px(ev) {
    return ev.clientX - ev.currentTarget.getBoundingClientRect().left;
  }
  function onPointerDown(ev) {
    const p = px(ev);
    const [a, b] = win;
    let mode;
    if (Math.abs(p - bx(a)) <= HANDLE_HIT) mode = "l";
    else if (Math.abs(p - bx(b)) <= HANDLE_HIT) mode = "r";
    else if (p > bx(a) && p < bx(b)) mode = "move";
    else {
      // Outside the window: jump it there, then let the same drag move it.
      const half = (b - a) / 2;
      const mid = Math.min(total - half, Math.max(half, fromX(p)));
      setWin([mid - half, mid + half]);
      mode = "move";
      drag.current = { mode, offset: half, width: b - a };
      ev.currentTarget.setPointerCapture(ev.pointerId);
      return;
    }
    drag.current = { mode, offset: fromX(p) - a, width: b - a };
    ev.currentTarget.setPointerCapture(ev.pointerId);
  }
  function onPointerMove(ev) {
    const d = drag.current;
    if (!d) return;
    const c = fromX(px(ev));
    const [a, b] = win;
    if (d.mode === "l") setWin([Math.min(c, b - MIN_WINDOW), b]);
    else if (d.mode === "r") setWin([a, Math.max(c, a + MIN_WINDOW)]);
    else {
      const start = Math.min(total - d.width, Math.max(0, c - d.offset));
      setWin([start, start + d.width]);
    }
  }
  const end = () => { drag.current = null; };

  const [a, b] = win;
  return (
    <div
      ref={wrapRef}
      className="recap-brush"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
    >
      {width > 0 && (
        <svg width={width} height={BRUSH_H}>
          {data.scale.gaps.map((g) => (
            <rect key={g.ca} className="recap-gap" x={bx(g.ca)} y={0} width={bx(g.cb) - bx(g.ca)} height={BRUSH_H} />
          ))}
          {hours.map((h) => {
            const xa = bx(data.scale.toChart(h.a));
            const xb = bx(data.scale.toChart(h.a + 3_600_000));
            const hgt = Math.max(1, h.f * (BRUSH_H - 8));
            return <rect key={h.a} className="recap-brush-bar" x={xa} width={Math.max(1, xb - xa - 1)} y={BRUSH_H - hgt} height={hgt} />;
          })}
          <rect className="recap-brush-shade" x={0} y={0} width={bx(a)} height={BRUSH_H} />
          <rect className="recap-brush-shade" x={bx(b)} y={0} width={width - bx(b)} height={BRUSH_H} />
          <rect className="recap-brush-window" x={bx(a)} y={1} width={Math.max(2, bx(b) - bx(a))} height={BRUSH_H - 2} />
          {[a, b].map((c, k) => (
            <g key={k} transform={`translate(${bx(c)}, ${BRUSH_H / 2})`}>
              <rect className="recap-brush-handle" x={-4} y={-13} width={8} height={26} rx={2} />
              <line className="recap-brush-grip" x1={-1} x2={-1} y1={-6} y2={6} />
              <line className="recap-brush-grip" x1={1} x2={1} y1={-6} y2={6} />
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}

// ------------------------------------------------------------
// The player card — the drill-down
// ------------------------------------------------------------
function TradeLine({ data, trade, label }) {
  if (!trade) return null;
  const co = data.companies[trade.company];
  return (
    <div className="recap-card-trade">
      <span className="recap-card-trade-label">{label}</span>
      <span>
        {trade.side === "sell" ? "Sold" : "Bought"} {trade.shares} {co.ticker} · {dayClock(trade.t)}
      </span>
      <b className={trade.pnl >= 0 ? "up" : "down"}>{signedMoney(trade.pnl)}</b>
    </div>
  );
}

function PlayerCard({ data, player, color, isMe, win }) {
  const p = data.players[player];
  const up = p.multiple >= 1;
  return (
    <div id="recap-card" className="recap-card">
      <div className="recap-card-head">
        <i className="recap-swatch" style={{ background: color ?? "#666" }} />
        <span className="recap-card-name">{p.name}{isMe && <em> · you</em>}</span>
        <span className="recap-card-rank">#{p.rank} of {data.players.length}</span>
      </div>
      <div className="recap-card-grid">
        <div><span>Started with</span><b>{money(p.start)}</b></div>
        <div><span>Peak · {dayClock(p.peakT)}</span><b>{money(p.peak)}</b></div>
        <div><span>Final</span><b>{money(p.final)}</b></div>
        <div><span>Return</span><b className={up ? "up" : "down"}>{up ? "▲" : "▼"} {returnPct(p.multiple)}</b></div>
      </div>
      <div className="recap-card-meta">
        {p.trades ? `${p.trades} trades · ${money(p.volume)} traded` : "Never traded — held their cash all weekend."}
      </div>
      <TradeLine data={data} trade={p.best} label="Best trade" />
      <TradeLine data={data} trade={p.worst} label="Worst trade" />
      {p.trades > 0 && <RecapHoldings data={data} player={player} win={win} />}
    </div>
  );
}

// ------------------------------------------------------------
// The section
// ------------------------------------------------------------
export default function RecapMarket({ data, highlights, setHighlights, me, card, setCard, marker, children }) {
  const presets = useMemo(() => presetsFor(data), [data]);
  const [win, setWin] = useState(presets[0].win);
  const [tab, setTab] = useState("wealth");
  const [mode, setMode] = useState("worth");
  const [sort, setSort] = useState("wealth");

  const highlighted = new Map(highlights.map((h) => [h.player, h.color]));
  const full = highlights.length >= MAX_LINES;
  const activePreset = presets.find((p) => Math.abs(p.win[0] - win[0]) < 1000 && Math.abs(p.win[1] - win[1]) < 1000);

  const order = sort === "wealth"
    ? data.byFinal
    : data.players.map((p) => p.index).sort((a, b) => data.players[a].name.localeCompare(data.players[b].name));

  const isDefault = (() => {
    const d = defaultHighlights(data, me);
    return d.length === highlights.length && d.every((h) => highlighted.has(h.player));
  })();

  function pick(player) {
    setCard(player);
    setHighlights((h) => addHighlight(h, player, me));
  }

  // Tapping a line on the chart toggles it: a grey line gets highlighted, a
  // coloured one goes back to grey. The card stays where it is either way.
  function toggleLine(player) {
    if (highlighted.has(player)) setHighlights((h) => h.filter((x) => x.player !== player));
    else pick(player);
  }

  return (
    <>
      <div className="recap-tabs" role="tablist">
        {[["wealth", "Wealth"], ["trades", "Trades"]].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id}
            className={`recap-tab ${tab === id ? "active" : ""}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
        {tab === "wealth" && (
          <div className="recap-mode">
            {[["worth", "Net worth"], ["pct", "% return"]].map(([id, label]) => (
              <button key={id} className={`recap-mode-btn ${mode === id ? "active" : ""}`} onClick={() => setMode(id)}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      <MarketChart
        data={data} tab={tab} mode={mode} win={win}
        highlights={highlights} card={card} marker={marker} onPick={toggleLine}
      />
      {tab === "wealth" && (
        <div className="recap-note">
          Log scale
          {card !== null && data.players[card].trades > 0 && <> · On the chart: ● bought · ○ sold</>}
        </div>
      )}

      <div className="recap-zoom">
        <div className="recap-zoom-head">
          <span className="recap-label">Zoom - slide the bars to change the range</span>
          <span className="recap-zoom-range">{dayClock(data.scale.fromChart(win[0]))} – {dayClock(data.scale.fromChart(win[1]))}</span>
        </div>
        <Brush data={data} win={win} setWin={setWin} />
        <div className="recap-presets">
          {presets.map((p) => (
            <button key={p.id} className={`recap-chip ${activePreset?.id === p.id ? "active" : ""}`} onClick={() => setWin(p.win)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>
      <div className="recap-picker">
        <div className="recap-picker-row">
          <select
            className="recap-select"
            value=""
            onChange={(e) => { if (e.target.value !== "") pick(Number(e.target.value)); }}
            aria-label="Highlight a player"
          >
            <option value="">Highlight a player…</option>
            {order.map((i) => {
              const p = data.players[i];
              const on = highlighted.has(i);
              return (
                <option key={i} value={i} disabled={full && !on}>
                  {on ? "✓ " : ""}{sort === "wealth" ? `${p.rank}. ` : ""}{p.name} — {money(p.final)}
                </option>
              );
            })}
          </select>
          <div className="recap-sort">
            {[["wealth", "By wealth"], ["az", "A–Z"]].map(([id, label]) => (
              <button key={id} className={`recap-mode-btn ${sort === id ? "active" : ""}`} onClick={() => setSort(id)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <p className="recap-hint">Show players with the drop-down, and remove them by clicking the X</p>
        <div className="recap-chips">
          {highlights.map((h) => (
            <span key={h.player} className={`recap-pchip ${card === h.player ? "open" : ""}`}>
              <button className="recap-pchip-name" onClick={() => setCard(h.player)}>
                <i style={{ background: h.color }} />
                {h.player === me ? `You (${data.players[h.player].name})` : data.players[h.player].name}
              </button>
              <button
                className="recap-pchip-x"
                aria-label={`Stop highlighting ${data.players[h.player].name}`}
                onClick={() => setHighlights((list) => list.filter((x) => x.player !== h.player))}
              >
                ✕
              </button>
            </span>
          ))}
          {!isDefault && (
            <button className="recap-reset" onClick={() => setHighlights(defaultHighlights(data, me))}>Reset</button>
          )}
        </div>
        {full && <div className="recap-note">{MAX_LINES} lines max — remove one to add another.</div>}
      </div>

      {card !== null && (
        <PlayerCard data={data} player={card} color={highlighted.get(card)} isMe={card === me} win={win} />
      )}

      {children}
    </>
  );
}
