import { useMemo, useRef, useState } from "react";
import { spreadLabels } from "./chartSeries.js";
import { useWidth } from "./useWidth.js";
import { clock, dayClock, logTicks, lowerBound, money, timeTicks, weekday } from "./recapData.js";

// ============================================================
// One player's fortune, taken apart: cash and each stake
// ============================================================
// Lines, not stacked bands, so it can share the main chart's log scale: a
// stack has to be linear, which flattens the opening hours of anyone who later
// got rich into a sliver. Net worth in ink on top, cash in grey, and one line
// per company in its own colour from the Stocks section — drawn only while the
// player held some, so a line's ends are when they bought in and got out.
//
// Rebuilt here from the snapshot's trades and price history, for one player
// at a time: cheap, and it keeps per-player composition out of recap.json.
// Shares the main chart's zoom window, so the two line up.

const H = 170;
const M = { l: 38, r: 54, t: 8, b: 30 };
const MIN_VALUE = 1000;    // below this a line breaks — log scale has no zero
const NET_COLOR = "#111111";
const CASH_COLOR = "#9a9a9a";

function useComposition(data, player) {
  return useMemo(() => {
    const p = data.players[player];
    const trades = data.trades.filter((tr) => tr.player === player).sort((a, b) => a.t - b.t);
    const nc = data.companies.length;
    let cash = p.start;
    const shares = new Array(nc).fill(0);
    const cashLine = [];
    const stakes = data.companies.map(() => []);
    const dots = [];
    let k = 0;
    data.grid.forEach((t, g) => {
      while (k < trades.length && trades[k].t <= t) {
        const tr = trades[k++];
        const before = shares[tr.company];
        const sign = tr.side === "buy" ? 1 : -1;
        cash -= sign * tr.total;
        shares[tr.company] += sign * tr.shares;
        // On the stake's line at the trade: the bigger side of the trade, so a
        // sell that empties the position still sits where the line ended.
        dots.push({
          t: tr.t, company: tr.company, side: tr.side,
          v: Math.max(before, shares[tr.company]) * (tr.total / tr.shares),
        });
      }
      cashLine.push(cash);
      for (let c = 0; c < nc; c++) stakes[c].push(shares[c] * data.priceGrid[c][g]);
    });
    const net = data.grid.map((_, g) => stakes.reduce((s, row) => s + row[g], cashLine[g]));
    const held = stakes.map((row, c) => (row.some((v) => v >= MIN_VALUE) ? c : null)).filter((c) => c !== null);
    return { cash: cashLine, stakes, net, held, dots };
  }, [data, player]);
}

export default function RecapHoldings({ data, player, win }) {
  const [wrapRef, width] = useWidth();
  const svgRef = useRef(null);
  const [rawHover, setRawHover] = useState(null);
  const comp = useComposition(data, player);
  const { gx, grid, scale, companies } = data;

  const [c0, c1] = win;
  const pw = Math.max(10, width - M.l - M.r);
  const ph = H - M.t - M.b;
  const x = (c) => M.l + ((c - c0) / (c1 - c0)) * pw;
  const i0 = Math.max(0, lowerBound(gx, c0) - 1);
  const i1 = Math.min(gx.length - 1, lowerBound(gx, c1));

  const lines = [
    { key: "cash", label: "Cash", color: CASH_COLOR, values: comp.cash, w: 1.5 },
    ...comp.held.map((c) => ({ key: `c${c}`, label: companies[c].ticker, color: companies[c].color, values: comp.stakes[c], w: 1.5 })),
    { key: "net", label: "Net worth", color: NET_COLOR, values: comp.net, w: 2.5 },
  ];

  let lo = Infinity, hi = -Infinity;
  for (const l of lines) {
    for (let i = i0; i <= i1; i++) {
      const v = l.values[i];
      if (v < MIN_VALUE) continue;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  if (!Number.isFinite(lo)) { lo = 1e5; hi = 1e7; }
  const pad = 0.06 * Math.log(hi / lo || 2);
  const Llo = Math.log(lo) - pad, Lhi = Math.log(hi) + pad;
  const y = (v) => M.t + ((Lhi - Math.log(v)) / (Lhi - Llo)) * ph;

  // A line breaks wherever the value drops out (stake sold, cash spent).
  const pathOf = (values) => {
    let d = "", pen = false;
    for (let i = i0; i <= i1; i++) {
      const v = values[i];
      if (v < MIN_VALUE) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${x(gx[i]).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };

  const view = `${c0}|${c1}|${player}`;
  const hover = rawHover?.view === view ? rawHover : null;
  const hoverG = hover ? Math.min(gx.length - 1, Math.max(0, lowerBound(gx, hover.c))) : null;
  function onPointer(ev) {
    if (ev.type === "pointermove" && ev.pointerType !== "mouse" && ev.buttons === 0) return;
    const px = ev.clientX - svgRef.current.getBoundingClientRect().left;
    const c = Math.min(c1, Math.max(c0, c0 + ((px - M.l) / pw) * (c1 - c0)));
    setRawHover({ c, view });
  }

  const tA = scale.fromChart(c0), tB = scale.fromChart(c1);
  const labels = spreadLabels(
    lines.filter((l) => l.values[i1] >= MIN_VALUE).map((l) => ({ key: l.key, y: y(l.values[i1]) })),
    { top: M.t + 4, bottom: M.t + ph, gap: 11 },
  );
  const xTicks = width ? timeTicks(data, c0, c1, pw) : [];

  return (
    <div className="recap-hold">
      <div className="recap-card-trade-label">What their wealth was made of</div>
      <div className="recap-readout small">
        {hover ? <>
          <span className="recap-readout-time">{dayClock(grid[hoverG])}</span>
          {lines.filter((l) => l.values[hoverG] >= MIN_VALUE).reverse().map((l) => (
            <span key={l.key} className="recap-readout-row">
              <i style={{ background: l.color }} /><b>{money(l.values[hoverG])}</b>{l.label}
            </span>
          ))}
        </> : <span className="recap-readout-hint">Drag across for the split at any moment</span>}
      </div>
      <div ref={wrapRef}>
        {width > 0 && (
          <svg
            ref={svgRef}
            className="recap-chart"
            width={width}
            height={H}
            onPointerDown={onPointer}
            onPointerMove={onPointer}
            onPointerLeave={(ev) => { if (ev.pointerType === "mouse") setRawHover(null); }}
          >
            <defs>
              <clipPath id={`recap-hold-clip-${player}`}>
                <rect x={M.l} y={0} width={pw} height={H - M.b} />
              </clipPath>
            </defs>
            <g clipPath={`url(#recap-hold-clip-${player})`}>
              {scale.gaps.map((g) => (
                <rect key={g.ca} className="recap-gap" x={x(g.ca)} y={M.t} width={x(g.cb) - x(g.ca)} height={ph} />
              ))}
            </g>
            {logTicks(Math.exp(Llo), Math.exp(Lhi), 5).map((tk) => (
              <g key={tk.v}>
                <line className="recap-grid" x1={M.l} x2={M.l + pw} y1={y(tk.v)} y2={y(tk.v)} />
                <text className="recap-axis" x={M.l - 4} y={y(tk.v) + 3} textAnchor="end">{money(tk.v)}</text>
              </g>
            ))}
            <g clipPath={`url(#recap-hold-clip-${player})`}>
              {lines.map((l) => (
                <path key={l.key} d={pathOf(l.values)} className="recap-line" style={{ stroke: l.color, strokeWidth: l.w }} />
              ))}
              {/* Each trade on its stake's line: filled for a buy, hollow for a sell. */}
              {comp.dots.map((dot, k) => {
                if (dot.t < tA || dot.t > tB || dot.v < MIN_VALUE) return null;
                const color = companies[dot.company].color;
                return <circle key={k} cx={x(scale.toChart(dot.t))} cy={y(dot.v)} r={3.5} className="recap-dot"
                  style={{ stroke: color, fill: dot.side === "buy" ? color : "#fff" }} />;
              })}
            </g>
            {labels.map((lab) => {
              const l = lines.find((ll) => ll.key === lab.key);
              return <g key={lab.key} transform={`translate(${M.l + pw + 4}, ${lab.y})`}>
                <line x1={0} x2={7} y1={0} y2={0} style={{ stroke: l.color, strokeWidth: 3 }} />
                <text className="recap-line-label" x={10} y={3}>{l.key === "net" ? "Total" : l.label}</text>
              </g>;
            })}
            {xTicks.map((tk, k) => {
              const newDay = k === 0 || weekday(tk.t) !== weekday(xTicks[k - 1].t);
              return <g key={tk.t} transform={`translate(${x(tk.c)}, ${M.t + ph})`}>
                <line className="recap-tick" y1={0} y2={4} />
                <text className="recap-axis" y={14} textAnchor="middle">{clock(tk.t)}</text>
                {newDay && <text className="recap-axis strong" y={25} textAnchor="middle">{weekday(tk.t)}</text>}
              </g>;
            })}
            {hover && (
              <line className="recap-crosshair" x1={x(hover.c)} x2={x(hover.c)} y1={M.t} y2={M.t + ph} />
            )}
            <rect className="recap-hit" x={M.l} y={0} width={pw} height={H - M.b} />
          </svg>
        )}
      </div>
      <div className="recap-hold-legend">
        {lines.slice().reverse().map((l) => (
          <span key={l.key}><i style={{ background: l.color }} />{l.label}</span>
        ))}
        <span className="recap-hold-key">● bought · ○ sold</span>
      </div>
    </div>
  );
}
