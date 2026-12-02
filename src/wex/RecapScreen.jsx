import { useCallback, useEffect, useMemo, useState } from "react";
import { downsample } from "./chartSeries.js";
import { storedCode, wex } from "./wexApi.js";
import RecapMarket from "./RecapMarket.jsx";
import { useWidth } from "./useWidth.js";
import RecapDistribution from "./RecapDistribution.jsx";
import {
  addHighlight, dayClock, defaultHighlights, money, prepare, returnPct, signedMoney,
} from "./recapData.js";

// ============================================================
// RECAP — the weekend, after the closing bell
// ============================================================
// One long scrolling page for a phone, with a sticky row of section links.
// Reads the frozen public/recap.json (scripts/export-recap.mjs) and nothing
// else, apart from one optional call: if this phone still holds a WEX code,
// ask the exchange whose it is, so "you" can be highlighted. The market is
// closed, so that call moves no prices (wex_drift checks is_open).
//
// Highlights and the open player card are shared state: picking someone in
// the chart, the distribution or a leaderboard colours them everywhere.

const SECTIONS = [
  ["overview", "Overview"],
  ["market", "Market"],
  ["leaders", "Leaders"],
  ["fame", "Hall of fame"],
  ["wsj", "WSJ"],
  ["stocks", "Stocks"],
];

// ------------------------------------------------------------
// Sticky section links, with the current section lit
// ------------------------------------------------------------
function SectionNav() {
  const [active, setActive] = useState(SECTIONS[0][0]);
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActive(hit.target.id.replace("recap-", ""));
      },
      { rootMargin: "-30% 0px -60% 0px" },
    );
    for (const [id] of SECTIONS) {
      const el = document.getElementById(`recap-${id}`);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, []);
  return (
    <nav className="recap-nav">
      {SECTIONS.map(([id, label]) => (
        <a
          key={id}
          href={`#recap-${id}`}
          className={`recap-nav-link ${active === id ? "active" : ""}`}
          onClick={(e) => {
            // The app routes on the hash, so jump without touching it.
            e.preventDefault();
            document.getElementById(`recap-${id}`)?.scrollIntoView({ behavior: "smooth" });
          }}
        >
          {label}
        </a>
      ))}
    </nav>
  );
}

function Section({ id, title, children }) {
  return (
    <section id={`recap-${id}`} className="recap-section">
      <h2 className="recap-h2">{title}</h2>
      {children}
    </section>
  );
}

function Name({ data, player, onOpen }) {
  return <button className="recap-name" onClick={() => onOpen(player)}>{data.players[player].name}</button>;
}

// ------------------------------------------------------------
// Overview
// ------------------------------------------------------------
function Overview({ data, onOpen }) {
  const traders = data.players.filter((p) => p.trades > 0).length;
  const volume = data.trades.reduce((s, t) => s + t.total, 0);
  const winner = data.players[data.byFinal[0]];
  const bestReturn = data.players.reduce((b, p) => (p.multiple > b.multiple ? p : b));
  const highestPeak = data.players.reduce((b, p) => (p.peak > b.peak ? p : b));
  const tiles = [
    ["Trades", data.trades.length.toLocaleString("en-GB"), "over two nights"],
    ["Traders", traders, `of ${data.players.length} players`],
    ["Volume", money(volume), "changed hands"],
    ["News", data.events.length, "market-moving stories"],
  ];
  const people = [
    ["Wealthiest", winner, money(winner.final)],
    ["Best return", bestReturn, returnPct(bestReturn.multiple)],
    ["Highest peak", highestPeak, `${money(highestPeak.peak)} · ${dayClock(highestPeak.peakT)}`],
  ];
  return (
    <>
      <div className="recap-tiles">
        {tiles.map(([label, value, sub]) => (
          <div key={label} className="recap-tile">
            <span className="recap-label">{label}</span>
            <b className="recap-tile-value">{value}</b>
            <span className="recap-tile-sub">{sub}</span>
          </div>
        ))}
      </div>
      <div className="recap-people">
        {people.map(([label, p, value]) => (
          <div key={label} className="recap-person">
            <span className="recap-label">{label}</span>
            <Name data={data} player={p.index} onOpen={onOpen} />
            <b>{value}</b>
          </div>
        ))}
      </div>
    </>
  );
}

// ------------------------------------------------------------
// Leaders: who was on top, then the leaderboards
// ------------------------------------------------------------
function LeadBand({ data, colorOf, onOpen }) {
  const [ref, width] = useWidth();
  const LABEL_W = 92;
  const plotW = Math.max(10, width - LABEL_W);
  const total = data.scale.total;
  const x = (t) => LABEL_W + (data.scale.toChart(t) / total) * plotW;
  const rows = [...new Set(data.leaders.map((l) => l.player))];
  return (
    <div className="recap-lead" ref={ref}>
      {width > 0 && <>
        {rows.map((p) => (
          <div key={p} className="recap-lead-row">
            <button className="recap-lead-name" style={{ width: LABEL_W }} onClick={() => onOpen(p)}>
              {data.players[p].name}
            </button>
            {data.leaders.filter((l) => l.player === p).map((l) => (
              <span
                key={l.a}
                className="recap-lead-bar"
                title={`${dayClock(l.a)} – ${dayClock(l.b)}`}
                style={{ left: x(l.a), width: Math.max(2, x(l.b) - x(l.a)), background: colorOf(p) ?? undefined }}
              />
            ))}
          </div>
        ))}
        <div className="recap-lead-axis">
          {data.sessions.map(([a, b], k) => (
            <span key={a} style={{ left: x(a), width: x(b) - x(a) }}>{k === 0 ? "Fri night" : "Sat night"}</span>
          ))}
        </div>
      </>}
      <div className="recap-note">
        The lead changed hands {data.leaders.length - 1} times (ignoring leads under 10 minutes).
      </div>
    </div>
  );
}

const BOARDS = [
  { id: "final", label: "Final", sort: (p) => p.final, value: (p) => money(p.final), sub: (p) => `started on ${money(p.start)}` },
  { id: "pct", label: "% return", sort: (p) => p.multiple, value: (p) => returnPct(p.multiple), sub: (p) => `${money(p.start)} → ${money(p.final)}` },
  { id: "peak", label: "Peak", sort: (p) => p.peak, value: (p) => money(p.peak), sub: (p) => `at ${dayClock(p.peakT)}` },
  { id: "falls", label: "Biggest falls", sort: (p) => p.fall, value: (p) => `−${money(p.fall)}`, sub: (p) => `${money(p.peak)} → ${money(p.final)}` },
  { id: "active", label: "Most active", sort: (p) => p.trades, value: (p) => `${p.trades} trades`, sub: (p) => `${money(p.volume)} traded` },
];

function Leaderboards({ data, me, colorOf, onOpen }) {
  const [boardId, setBoardId] = useState("final");
  const board = BOARDS.find((b) => b.id === boardId);
  const ranked = [...data.players].sort((a, b) => board.sort(b) - board.sort(a));
  const top = ranked.slice(0, 10);
  const myRank = me === null ? -1 : ranked.findIndex((p) => p.index === me);
  const row = (p, r) => (
    <li key={p.index} className={`recap-row ${p.index === me ? "me" : ""}`}>
      <span className="recap-row-rank">{r + 1}</span>
      <i className="recap-swatch" style={{ background: colorOf(p.index) ?? "transparent" }} />
      <span className="recap-row-who">
        <Name data={data} player={p.index} onOpen={onOpen} />
        <span className="recap-row-sub">{board.sub(p)}</span>
      </span>
      <b className="recap-row-value">{board.value(p)}</b>
    </li>
  );
  return (
    <>
      <div className="recap-presets scroll">
        {BOARDS.map((b) => (
          <button key={b.id} className={`recap-chip ${boardId === b.id ? "active" : ""}`} onClick={() => setBoardId(b.id)}>
            {b.label}
          </button>
        ))}
      </div>
      <ol className="recap-board">
        {top.map(row)}
        {myRank >= 10 && <>
          <li className="recap-row-gap">⋯</li>
          {row(ranked[myRank], myRank)}
        </>}
      </ol>
    </>
  );
}

// ------------------------------------------------------------
// Hall of fame
// ------------------------------------------------------------
function HallOfFame({ data, onOpen }) {
  const { hall, players, companies } = data;
  const name = (p) => <Name data={data} player={p} onOpen={onOpen} />;
  const best = hall.bestSells[0];
  const worst = hall.worstSells[0];
  const big = hall.biggest[0];
  const worm = players[hall.bigWorm];
  const nextVolume = Math.max(...players.filter((p) => p.index !== hall.bigWorm).map((p) => p.volume));
  const icarus = players[hall.icarus];
  // Did the worst trade's author win it back on the same stock?
  const comeback = data.trades.find((t) => t.player === worst.player && t.company === worst.company && t.t > worst.t && t.pnl > 0);

  const cards = [
    {
      title: "Best trade", figure: signedMoney(best.pnl),
      story: <>{name(best.player)} sold {best.shares} {companies[best.company].ticker} on {dayClock(best.t)}, {best.pct.toLocaleString("en-GB")}% above what they paid.</>,
    },
    {
      title: "Worst trade", figure: signedMoney(worst.pnl),
      story: <>
        {name(worst.player)} sold {worst.shares} {companies[worst.company].ticker} on {dayClock(worst.t)}, {Math.abs(worst.pct)}% below what they paid.
        {comeback && <> They made {signedMoney(comeback.pnl)} back on {companies[comeback.company].ticker} {Math.round((comeback.t - worst.t) / 60_000)} minutes later.</>}
      </>,
    },
    {
      title: "Biggest single trade", figure: money(big.total),
      story: <>{name(big.player)} {big.side === "sell" ? "sold" : "bought"} {big.shares} {companies[big.company].ticker} in one go, on {dayClock(big.t)}.</>,
    },
    {
      title: "The Big Worm", figure: money(worm.volume),
      story: <>{name(hall.bigWorm)} traded {money(worm.volume)} across {worm.trades} trades — {(worm.volume / nextVolume).toFixed(1)}× the next biggest trader.</>,
    },
    {
      title: "Icarus", figure: `${money(icarus.peak)} → ${money(icarus.final)}`,
      story: <>{name(hall.icarus)} flew to {money(icarus.peak)} at {dayClock(icarus.peakT)} — {Math.round(icarus.peak / icarus.start)}× their starting cash — then closed on {money(icarus.final)}.</>,
    },
  ];
  return (
    <div className="recap-fame">
      {cards.map((c) => (
        <div key={c.title} className="recap-fame-card">
          <span className="recap-label">{c.title}</span>
          <b className="recap-fame-figure">{c.figure}</b>
          <p className="recap-fame-story">{c.story}</p>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------
// WSJ: the writers, and the stories that moved the market
// ------------------------------------------------------------
// Writers are credited by the name they were logged in under, not the byline
// on the story (which could be a pen name).
function WsjSection({ data, me, colorOf, onOpen }) {
  const { wsj } = data;
  const tiles = [
    ["Stories", wsj.stories, "published over the weekend"],
    ["Writers", wsj.writers.length, "logged in to file"],
    ["Movers", wsj.movedMarket, "stories that moved the market"],
  ];
  return (
    <>
      <div className="recap-tiles three">
        {tiles.map(([label, value, sub]) => (
          <div key={label} className="recap-tile">
            <span className="recap-label">{label}</span>
            <b className="recap-tile-value">{value}</b>
            <span className="recap-tile-sub">{sub}</span>
          </div>
        ))}
      </div>

      <h3 className="recap-h3">Most prolific writers</h3>
      <ol className="recap-board">
        {wsj.writers.slice(0, 10).map((w, r) => (
          <li key={w.name} className={`recap-row ${w.player !== null && w.player === me ? "me" : ""}`}>
            <span className="recap-row-rank">{r + 1}</span>
            <i className="recap-swatch" style={{ background: (w.player !== null && colorOf(w.player)) || "transparent" }} />
            <span className="recap-row-who">
              {w.player !== null ? <Name data={data} player={w.player} onOpen={onOpen} /> : <b>{w.name}</b>}
            </span>
            <b className="recap-row-value">{w.stories} {w.stories === 1 ? "story" : "stories"}</b>
          </li>
        ))}
      </ol>

    </>
  );
}

// ------------------------------------------------------------
// Stocks: one small chart per company
// ------------------------------------------------------------
const STOCK_H = 96;

function StockChart({ data, company }) {
  const [ref, width] = useWidth();
  const [picked, setPicked] = useState(null);
  const total = data.scale.total;
  const x = (t) => (data.scale.toChart(t) / total) * width;
  const pts = company.ticks;
  const peak = pts.reduce((b, p) => (p.v > b.v ? p : b), pts[0]);
  const lo = Math.min(...pts.map((p) => p.v), company.open);
  const hi = peak.v;
  const top = 14, bottom = STOCK_H - 14;
  const y = (v) => bottom - ((v - lo) / (hi - lo || 1)) * (bottom - top);
  const thin = width ? downsample(pts, data.scale.toChart, total, { target: Math.max(40, width / 2) }) : [];
  const d = thin.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  // The stories aimed at this stock, each with the move it got — its own
  // share when one story moved several companies.
  const news = data.events
    .filter((e) => e.company === company.index || e.moves?.some((m) => m.company === company.index))
    .map((e) => ({ ...e, pct: e.moves ? e.moves.find((m) => m.company === company.index).pct : e.pct }));

  return (
    <div className="recap-stock">
      <div className="recap-stock-head">
        <b>{company.ticker}</b>
        <span className="recap-stock-name">{company.name}{company.ceo ? ` · CEO ${company.ceo}` : ""}</span>
        <span className={`recap-stock-chg ${company.close >= company.open ? "up" : "down"}`}>
          {company.close >= company.open ? "▲" : "▼"} {returnPct(company.close / company.open)}
        </span>
      </div>
      <div ref={ref} className="recap-stock-plot">
        {width > 0 && (
          <svg width={width} height={STOCK_H}>
            {data.scale.gaps.map((g) => (
              <rect key={g.ca} className="recap-gap" x={(g.ca / total) * width} y={0} width={((g.cb - g.ca) / total) * width} height={STOCK_H} />
            ))}
            <line className="recap-baseline" x1={0} x2={width} y1={y(company.open)} y2={y(company.open)} />
            <text className="recap-axis" x={2} y={y(company.open) - 3}>open {money(company.open)}</text>
            <path d={d} className="recap-line" style={{ stroke: company.color, strokeWidth: 2 }} />
            <circle cx={x(peak.t)} cy={y(peak.v)} r={3.5} style={{ fill: company.color, stroke: "#fff", strokeWidth: 2 }} />
            <text className="recap-axis strong" x={Math.min(width - 4, Math.max(4, x(peak.t)))} y={9}
              textAnchor={x(peak.t) > width * 0.75 ? "end" : x(peak.t) < width * 0.25 ? "start" : "middle"}>
              peak {money(peak.v)} · {dayClock(peak.t)}
            </text>
            <text className="recap-axis strong" x={width - 2} y={Math.min(STOCK_H - 2, y(company.close) + 12)} textAnchor="end">
              close {money(company.close)}
            </text>
            {news.map((e, k) => (
              <g key={k} onClick={() => setPicked(picked === k ? null : k)} className="recap-news-hit">
                <rect x={x(e.t) - 10} y={STOCK_H - 16} width={20} height={16} fill="transparent" />
                <path d={`M${x(e.t)},${STOCK_H - 7} l-4,6 h8 z`} className={`recap-news ${picked === k ? "active" : ""}`} />
              </g>
            ))}
          </svg>
        )}
      </div>
      {picked !== null && news[picked] && (
        <div className="recap-note">
          ⚡ <b>{news[picked].headline}</b>{" "}
          <b className={news[picked].pct >= 0 ? "up" : "down"}>
            {news[picked].pct >= 0 ? "▲" : "▼"} {Math.round(Math.abs(news[picked].pct))}%
          </b>
          {" "}· {dayClock(news[picked].t)}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------
// The page
// ------------------------------------------------------------
export default function RecapScreen() {
  const [snapshot, setSnapshot] = useState(null);
  const [failed, setFailed] = useState(false);
  const [me, setMe] = useState(null);

  useEffect(() => {
    fetch("/recap.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setSnapshot)
      .catch(() => setFailed(true));
  }, []);
  const data = useMemo(() => (snapshot ? prepare(snapshot) : null), [snapshot]);

  // Whose phone is this? Optional: with no code, or a refusal, there is no "you".
  const [meChecked, setMeChecked] = useState(() => !storedCode());
  useEffect(() => {
    const code = storedCode();
    if (!code) return;
    wex("portfolio", { code })
      .then(({ data: d }) => { if (d?.player?.id) setMe(d.player.id); })
      .catch(() => {})
      .finally(() => setMeChecked(true));
  }, []);
  if (failed) return <div className="recap-root"><p className="recap-note">The recap could not be loaded.</p></div>;
  if (!data || !meChecked) return <div className="recap-root"><p className="recap-note">Loading the weekend…</p></div>;

  const meIndex = me ? data.players.findIndex((p) => p.id === me) : -1;
  return <RecapBody data={data} myPlayer={meIndex >= 0 ? meIndex : null} />;
}

// Mounted only once the data and the "who are you" answer are both in, so the
// default highlights and card can simply be initial state.
function RecapBody({ data, myPlayer }) {
  const [highlights, setHighlights] = useState(() => defaultHighlights(data, myPlayer));
  const [card, setCard] = useState(() => myPlayer ?? data.byFinal[0]);
  const [marker, setMarker] = useState(null);

  const colorOf = useCallback(
    (p) => highlights?.find((h) => h.player === p)?.color ?? null,
    [highlights],
  );

  const openPlayer = useCallback((p) => {
    setCard(p);
    setHighlights((h) => addHighlight(h, p, myPlayer));
    // After the card re-renders with the new player.
    setTimeout(() => document.getElementById("recap-card")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  }, [myPlayer]);

  return (
    <div className="recap-root">
      <header className="recap-header">
        <div className="recap-kicker">WEX · Worm Stock Exchange</div>
        <h1 className="recap-title">The weekend in review</h1>
        <p className="recap-blurb">
          Worms, what a weekend. Thank you for trading, writing stories and engaging in this nonsense.<br />
          This page has trading stats, ups and downs, winners and losers.
        </p>
        <div className="recap-sub">
          {data.trades.length.toLocaleString("en-GB")} trades · {data.players.filter((p) => p.trades).length} traders
          {myPlayer !== null && <> · you finished <b>#{data.players[myPlayer].rank}</b></>}
        </div>
      </header>
      <SectionNav />

      <Section id="overview" title="Overview">
        <Overview data={data} onOpen={openPlayer} />
      </Section>

      <Section id="market" title="Market">
        <p className="recap-hint">This graph shows the wealth of every player throughout the weekend.<br />
        Every line is a person. You can change who is highlighted below, or by clicking on their line. <br />
        Not everybody started with the same amount of money - see the Wealth Distributions below.</p>
        <RecapMarket
          data={data}
          highlights={highlights}
          setHighlights={setHighlights}
          me={myPlayer}
          card={card}
          setCard={setCard}
          marker={marker}
        >
          <RecapDistribution data={data} colorOf={colorOf} onPick={openPlayer} onMoment={setMarker} />
        </RecapMarket>
      </Section>

      <Section id="leaders" title="Leaders">
        <h3 className="recap-h3">Who was on top</h3>
        <LeadBand data={data} colorOf={colorOf} onOpen={openPlayer} />
        <h3 className="recap-h3">Leaderboards</h3>
        <Leaderboards data={data} me={myPlayer} colorOf={colorOf} onOpen={openPlayer} />
      </Section>

      <Section id="fame" title="Hall of fame">
        <HallOfFame data={data} onOpen={openPlayer} />
      </Section>

      <Section id="wsj" title="Worm Street Journal">
        <WsjSection data={data} me={myPlayer} colorOf={colorOf} onOpen={openPlayer} />
      </Section>

      <Section id="stocks" title="Stocks">
        {data.companies.map((c) => <StockChart key={c.ticker} data={data} company={c} />)}
      </Section>

      <footer className="recap-foot">
        Net worth is cash plus shares at the price of the moment.
        {myPlayer === null && <> Played? <a href="#trade">Log in with your two words</a> on this phone and come back to see your own line.</>}
      </footer>
    </div>
  );
}
