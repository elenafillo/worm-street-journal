import { useEffect, useMemo, useState } from "react";
import { useWidth } from "./useWidth.js";
import { dayClock, lowerBound, money, worthAtGrid } from "./recapData.js";

// ============================================================
// How the room's wealth spread out, at any moment
// ============================================================
// A histogram built from one square per player rather than solid bars, so a
// column is a stack of people: the highlighted ones keep their line colour and
// everyone else is grey. Change the moment and each square slides to its new
// column (a CSS transition on transform), so you watch the room fan out from
// the start, pile up at the top at the peak, and fall back at the close.
//
// Two axes, both log scale with fixed columns, so within each one a square
// moving sideways means money:
//
//   zoomed   2M–32M in steps of ×1.12, until Fri 20:00. Everyone started
//            between 3M and 11.5M; on the full axis that is three tall
//            columns and no story. Nobody left 3M–26M before 20:00.
//   full     every fortune the weekend saw, 40k to 183M, in steps of ×√2.
//
// Crossing 20:00 swaps the axis, and the same transition that moves the squares
// slides the axis labels, so the swap reads as the chart zooming out.

const SQUARE_MAX = 14;
const GAP = 2;
const FRAME_MS = 900;
// Labels for both axes; each axis shows its own and fades the rest.
const LABELS = [1e4, 1e5, 1e6, 2e6, 5e6, 1e7, 2e7, 1e8, 1e9];
const ZOOM_LABELS = new Set([2e6, 5e6, 1e7, 2e7]);
const FULL_LABELS = new Set([1e4, 1e5, 1e6, 1e7, 1e8, 1e9]);

function makeAxis(lo, perDoubling, count, labels) {
  return {
    lo, perDoubling, count, labels,
    of: (v) => Math.min(count - 1, Math.max(0, Math.floor(perDoubling * Math.log2(Math.max(v, 1) / lo)))),
    frac: (v) => (perDoubling * Math.log2(v / lo)) / count,
  };
}

export default function RecapDistribution({ data, colorOf, onPick, onMoment }) {
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState({ moment: "start", g: data.moments[0].g });
  const [playing, setPlaying] = useState(false);
  const [tapped, setTapped] = useState(null);
  const [picked, setPicked] = useState(null);   // { axis: "zoom" | "full", b }
  const [wrapRef, width] = useWidth();

  const moment = sel.moment ? data.moments.find((m) => m.id === sel.moment) : null;
  const worth = moment ? moment.worth : worthAtGrid(data, sel.g);
  const t = moment ? moment.t : data.grid[sel.g];

  useEffect(() => { onMoment(open ? t : null); }, [open, t, onMoment]);

  const axes = useMemo(() => {
    let lo = Infinity, hi = -Infinity;
    for (const v of [...data.worth.flat(), ...data.moments.flatMap((m) => m.worth)]) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const kmin = Math.floor(2 * Math.log2(Math.max(lo, 1e4)));
    const kmax = Math.floor(2 * Math.log2(hi));
    const zoomUntil = new Date(data.tStart);
    zoomUntil.setHours(20, 0, 0, 0);
    return {
      zoom: makeAxis(2e6, 6, 24, ZOOM_LABELS),
      full: makeAxis(2 ** (kmin / 2), 2, kmax - kmin + 1, FULL_LABELS),
      zoomUntil: zoomUntil.getTime(),
    };
  }, [data]);
  const zoomed = t < axes.zoomUntil;
  const axis = zoomed ? axes.zoom : axes.full;
  // A picked column belongs to the axis it was picked on: it stays through
  // Play and scrubbing, and simply stops applying once the axis swaps.
  const column = picked?.axis === (zoomed ? "zoom" : "full") ? picked.b : null;

  // One frame per hour on the hour, through each session, plus its first and
  // last moment. The closed day is skipped, not played through.
  const frames = useMemo(() => {
    const gs = [];
    for (const [a, b] of data.sessions) {
      const times = [a];
      for (let h = Math.ceil(a / 3_600_000) * 3_600_000; h < b; h += 3_600_000) times.push(h);
      times.push(b);
      for (const tt of times) gs.push(Math.min(data.grid.length - 1, lowerBound(data.grid, tt)));
    }
    return [...new Set(gs)].sort((x, y) => x - y);
  }, [data]);
  const nextFrame = frames.find((g) => g > sel.g);
  const isPlaying = playing && nextFrame !== undefined;

  // A frame that lands on a named moment lights its chip (the peak is never
  // on the hour, so it only lights when picked).
  const selFor = (g) => {
    const m = data.moments.find((mm) => mm.g === g && mm.id !== "peak");
    return { moment: m?.id ?? null, g };
  };

  useEffect(() => {
    if (!isPlaying) return undefined;
    const id = setTimeout(() => setSel(selFor(nextFrame)), FRAME_MS);
    return () => clearTimeout(id);
    // selFor only reads data, which nextFrame already depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, nextFrame]);

  function togglePlay() {
    if (isPlaying) { setPlaying(false); return; }
    // From the end, start again; otherwise carry on from where the slider is.
    if (nextFrame === undefined) setSel(selFor(frames[0]));
    setPlaying(true);
  }

  // Squares keep one size across both axes, so the swap only moves them.
  const size = Math.max(4, Math.min(SQUARE_MAX, Math.floor(width / Math.max(axes.zoom.count, axes.full.count)) - GAP));
  const step = size + GAP;
  const colW = width / axis.count;

  // Bottom-up within a column, poorest at the bottom.
  const placed = useMemo(() => {
    const cols = new Map();
    worth.forEach((v, p) => {
      const b = axis.of(v);
      if (!cols.has(b)) cols.set(b, []);
      cols.get(b).push(p);
    });
    const out = new Array(worth.length);
    for (const [b, ps] of cols) {
      ps.sort((a, c) => worth[a] - worth[c]).forEach((p, row) => { out[p] = { b, row }; });
    }
    return out;
  }, [worth, axis]);
  // Sized to the tallest column right now, not the tallest ever: at the start
  // thirty players share one column, and holding that height for every other
  // moment left the peak floating in empty space. The squares are anchored to
  // the bottom, so the plot grows and shrinks (smoothly, see the CSS) under them.
  const tallest = Math.max(1, ...placed.map((pos) => pos.row + 1));
  const height = tallest * step + GAP;

  function pickColumn(ev) {
    const x = ev.clientX - ev.currentTarget.getBoundingClientRect().left;
    const b = Math.min(axis.count - 1, Math.max(0, Math.floor(x / colW)));
    setPicked(column === b ? null : { axis: zoomed ? "zoom" : "full", b });
  }
  // The end columns also catch everything beyond them, so say so.
  const columnRange = (b) => {
    const lo = axis.lo * 2 ** (b / axis.perDoubling);
    const hi = axis.lo * 2 ** ((b + 1) / axis.perDoubling);
    if (b === 0) return `Under ${money(hi)}`;
    if (b === axis.count - 1) return `${money(lo)} and up`;
    return `${money(lo)} – ${money(hi)}`;
  };
  const inColumn = column === null ? 0 : placed.filter((pos) => pos.b === column).length;

  // Caption: the shape of the room in a sentence.
  const sorted = [...worth].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const richest = worth.indexOf(sorted.at(-1));
  const doubled = worth.filter((v, p) => v >= 2 * data.players[p].start).length;
  const halved = worth.filter((v, p) => v <= 0.5 * data.players[p].start).length;

  return (
    <div className="recap-dist">
      <button className="recap-disclosure" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span>{open ? "Hide" : "See"} the wealth distributions</span>
        <span className="recap-chev">{open ? "▲" : "▼"}</span>
      </button>

      {open && <>
        <div className="recap-presets">
          {data.moments.map((m) => (
            <button key={m.id} className={`recap-chip ${sel.moment === m.id ? "active" : ""}`}
              onClick={() => { setPlaying(false); setSel({ moment: m.id, g: m.g }); }}>
              {m.label}
            </button>
          ))}
        </div>
        <div className="recap-slider-row">
          <button className="recap-play" onClick={togglePlay} aria-label={isPlaying ? "Pause" : "Play through the weekend"}>
            {isPlaying ? "❚❚" : "▶"}
          </button>
          <input
            type="range"
            className="recap-slider"
            min={0}
            max={data.grid.length - 1}
            value={sel.g}
            onChange={(e) => { setPlaying(false); setSel({ moment: null, g: Number(e.target.value) }); }}
            aria-label="Moment to show"
          />
          <span className="recap-slider-time">{dayClock(t)}</span>
        </div>

        <div className="recap-caption">
          Median <b>{money(median)}</b> · richest <b>{data.players[richest].name}</b> ({money(sorted.at(-1))}).{" "}
          {sel.moment === "start"
            ? `Everyone between ${money(sorted[0])} and ${money(sorted.at(-1))}.`
            : `${doubled} had doubled their money; ${halved} had lost half or more.`}
        </div>

        {/* Any tap that misses a square picks the nearest column. */}
        <div className="recap-dist-area" onClick={pickColumn}>
        {column !== null && (
          <div className="recap-dist-band" style={{ left: column * colW, width: colW }} />
        )}
        <div ref={wrapRef} className="recap-dist-plot" style={{ height }}>
          {width > 0 && placed.map((pos, p) => {
            const color = colorOf(p);
            return (
              <button
                key={p}
                className={`recap-sq ${color ? "on" : ""}`}
                aria-label={`${data.players[p].name}, ${money(worth[p])}`}
                style={{
                  width: size,
                  height: size,
                  background: color ?? undefined,
                  transform: `translate(${pos.b * colW + (colW - size) / 2}px, ${-pos.row * step}px)`,
                }}
                onClick={(ev) => { ev.stopPropagation(); setTapped(p); onPick(p); }}
              />
            );
          })}
        </div>
        <div className="recap-dist-axis">
          {width > 0 && LABELS.map((v) => {
            // Every label is always placed on the current axis, shown or not,
            // so one that fades in arrives from where it belongs.
            const xv = Math.min(width + 30, Math.max(-30, axis.frac(v) * width));
            const shown = axis.labels.has(v) && xv >= 0 && xv <= width;
            return <span key={v} className={shown ? "" : "hidden"} style={{ left: xv }}>{money(v)}</span>;
          })}
        </div>
        </div>
        {column !== null && (
          <div className="recap-dist-range">
            <b>{columnRange(column)}</b> · {inColumn} {inColumn === 1 ? "player" : "players"}
            <button className="recap-pchip-x" aria-label="Clear the column" onClick={() => setPicked(null)}>✕</button>
          </div>
        )}
        <div className="recap-note">
          {tapped !== null
            ? <>{data.players[tapped].name}: <b>{money(worth[tapped])}</b> at {dayClock(t)}</>
            : `One square per player. Tap a square to open that player, or between them to see a column's range.`}
        </div>
      </>}
    </div>
  );
}
