// ============================================================
// RECAP styles
// ============================================================
// Mobile-first like the rest of WEX, and built on the same paper tokens
// (--ink, --paper, --rule, --muted) and the --wex-up / --red pair, which only
// ever appear next to a ▲ / ▼ glyph.

export const recapStyles = `
  .recap-root {
    max-width: 720px; margin: 0 auto; padding: 18px 16px 56px;
    min-height: 100vh; background: var(--paper); color: var(--ink);
  }

  /* ---------------- Header ---------------- */
  .recap-header { border-bottom: 4px double var(--rule); padding-bottom: 14px; }
  .recap-kicker {
    font-size: 11px; text-transform: uppercase; letter-spacing: 3px; color: var(--muted);
  }
  .recap-title {
    font-family: 'Barlow Condensed', 'Playfair Display', serif;
    font-size: 38px; font-weight: 900; text-transform: uppercase;
    letter-spacing: 1px; line-height: 1; margin-top: 6px;
  }
  .recap-sub { font-size: 13px; color: var(--muted); margin-top: 8px; }
  .recap-sub b { color: var(--ink); }

  /* ---------------- Sticky section links ---------------- */
  /* Wraps onto a second line on a phone rather than scrolling sideways —
     a link you have to swipe to find is a link nobody taps. */
  .recap-nav {
    position: sticky; top: 0; z-index: 20;
    display: flex; flex-wrap: wrap; gap: 5px;
    margin: 0 -16px; padding: 8px 16px;
    background: var(--paper); border-bottom: 1px solid var(--rule);
  }
  .recap-nav-link {
    flex: none; padding: 5px 9px; min-height: 28px;
    display: inline-flex; align-items: center;
    font-size: 10px; text-transform: uppercase; letter-spacing: 1px;
    color: var(--muted); text-decoration: none; white-space: nowrap;
    border: 1px solid var(--rule);
  }
  .recap-nav-link.active { background: var(--ink); color: var(--paper); border-color: var(--ink); }

  /* ---------------- Sections ---------------- */
  .recap-section { padding-top: 22px; scroll-margin-top: 82px; }
  .recap-h2 {
    font-family: 'Barlow Condensed', 'Playfair Display', serif;
    font-size: 26px; font-weight: 900; text-transform: uppercase; letter-spacing: 1px;
    border-bottom: 1px solid var(--rule); padding-bottom: 4px; margin-bottom: 12px;
  }
  .recap-h3 {
    font-size: 11px; text-transform: uppercase; letter-spacing: 3px;
    color: var(--muted); margin: 18px 0 8px; font-weight: 700;
  }
  .recap-label {
    font-size: 10px; text-transform: uppercase; letter-spacing: 1.5px; color: var(--muted);
  }
  /* Written intros and explanations: body text, a step up from the notes. */
  .recap-blurb { font-size: 14px; line-height: 1.55; margin: 0 0 12px; }
  /* How-to text next to a control: smaller and greyer than a blurb. */
  .recap-hint { font-size: 12px; line-height: 1.5; color: var(--muted); margin: 0 0 10px; }
  .recap-picker .recap-hint { margin: 8px 0 0; }
  .recap-note { font-size: 12px; color: var(--muted); line-height: 1.5; margin-top: 6px; }
  .recap-note b { color: var(--ink); }
  .recap-name {
    background: none; border: none; padding: 0; font: inherit; color: var(--ink);
    font-weight: 700; cursor: pointer; text-align: left;
    text-decoration: underline; text-decoration-color: var(--rule); text-underline-offset: 3px;
  }
  .recap-swatch { display: inline-block; width: 10px; height: 10px; border-radius: 50%; flex: none; }
  .recap-root .up { color: var(--wex-up); }
  .recap-root .down { color: var(--red); }

  /* ---------------- Overview ---------------- */
  .recap-tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .recap-tile {
    display: flex; flex-direction: column; gap: 2px;
    padding: 10px 12px; background: var(--paper-dark);
  }
  .recap-tile-value {
    font-family: 'Barlow Condensed', 'Playfair Display', serif;
    font-size: 30px; font-weight: 900; line-height: 1.05;
  }
  .recap-tile-sub { font-size: 11px; color: var(--muted); }
  .recap-people { margin-top: 8px; border-top: 1px solid var(--rule); }
  .recap-person {
    display: grid; grid-template-columns: 96px 1fr auto; align-items: baseline; gap: 8px;
    padding: 9px 0; border-bottom: 1px solid var(--paper-darker); font-size: 14px;
  }
  .recap-person b { font-family: 'Barlow Condensed', sans-serif; font-size: 17px; text-align: right; }

  /* ---------------- Tabs, chips, toggles ---------------- */
  .recap-tabs {
    display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
    margin-bottom: 8px;
  }
  .recap-tab {
    padding: 8px 4px; margin-right: 14px; min-height: 36px;
    background: none; border: none; border-bottom: 3px solid transparent;
    font-family: 'Barlow Condensed', sans-serif; font-size: 18px; font-weight: 700;
    text-transform: uppercase; letter-spacing: 1px; color: var(--muted); cursor: pointer;
  }
  .recap-tab.active { color: var(--ink); border-bottom-color: var(--ink); }
  .recap-mode, .recap-sort { display: flex; border: 1px solid var(--rule); flex: none; }
  .recap-mode-btn {
    padding: 6px 10px; min-height: 32px; background: none; border: none; cursor: pointer;
    font-family: inherit; font-size: 11px; letter-spacing: 0.5px; color: var(--muted); white-space: nowrap;
  }
  .recap-mode-btn + .recap-mode-btn { border-left: 1px solid var(--rule); }
  .recap-mode-btn.active { background: var(--ink); color: var(--paper); }
  .recap-presets { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; }
  .recap-presets.scroll { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin: 0 -16px; padding: 0 16px; }
  .recap-presets.scroll::-webkit-scrollbar { display: none; }
  .recap-chip {
    flex: none; padding: 6px 11px; min-height: 32px; cursor: pointer;
    background: var(--paper); border: 1px solid var(--rule); color: var(--ink);
    font-family: inherit; font-size: 12px; white-space: nowrap;
  }
  .recap-chip.active { background: var(--ink); color: var(--paper); border-color: var(--ink); }

  /* ---------------- Main chart ---------------- */
  .recap-chart-wrap { width: 100%; }
  .recap-readout {
    display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 12px;
    min-height: 44px; padding: 6px 0; font-size: 12px;
  }
  .recap-readout-hint { color: var(--muted); }
  .recap-readout-time { font-weight: 700; width: 100%; font-size: 11px; letter-spacing: 1px; text-transform: uppercase; }
  .recap-readout-row { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; }
  .recap-readout-row i { display: inline-block; width: 10px; height: 3px; border-radius: 2px; }
  .recap-readout-row b { font-family: 'Barlow Condensed', sans-serif; font-size: 15px; }
  .recap-readout-event { width: 100%; color: var(--muted); font-style: italic; }
  .recap-chart { display: block; touch-action: pan-y; user-select: none; -webkit-user-select: none; }
  .recap-hit { fill: transparent; cursor: crosshair; }
  .recap-gap { fill: var(--paper-dark); }
  .recap-gap-label { font-size: 8px; fill: var(--muted); letter-spacing: 1px; text-anchor: middle; }
  .recap-grid { stroke: var(--paper-darker); stroke-width: 1; }
  .recap-baseline { stroke: var(--muted); stroke-width: 1; stroke-dasharray: 3 3; }
  .recap-tick { stroke: var(--rule); }
  .recap-axis { font-size: 9px; fill: var(--muted); }
  .recap-axis.strong { fill: var(--ink); font-weight: 700; }
  .recap-line { fill: none; stroke-linejoin: round; stroke-linecap: round; }
  .recap-line-label { font-size: 10px; fill: var(--ink); font-weight: 700; }
  .recap-event { stroke: var(--muted); stroke-width: 1; }
  .recap-marker { stroke: var(--ink); stroke-width: 1; stroke-dasharray: 4 3; }
  .recap-crosshair { stroke: var(--ink); stroke-width: 1; opacity: 0.6; }
  .recap-dot { stroke-width: 1.5; }
  .recap-bar-rest { fill: #c4c4c4; }

  /* ---------------- Zoom bar ---------------- */
  .recap-zoom { margin-top: 14px; }
  .recap-zoom-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 4px; }
  .recap-zoom-range { font-size: 11px; color: var(--muted); }
  .recap-brush { touch-action: none; cursor: grab; user-select: none; -webkit-user-select: none; }
  .recap-brush svg { display: block; }
  .recap-brush-bar { fill: #bdbdbd; }
  .recap-brush-shade { fill: var(--paper); opacity: 0.7; }
  .recap-brush-window { fill: none; stroke: var(--ink); stroke-width: 1.5; }
  .recap-brush-handle { fill: var(--ink); }
  .recap-brush-grip { stroke: var(--paper); stroke-width: 1; }

  /* ---------------- Player picker ---------------- */
  .recap-picker { margin-top: 18px; }
  .recap-picker-row { display: flex; gap: 8px; align-items: stretch; }
  .recap-select {
    flex: 1; min-width: 0; min-height: 40px; padding: 8px 10px;
    font-family: inherit; font-size: 14px; color: var(--ink);
    background: var(--paper-dark); border: 1px solid var(--rule); border-radius: 0;
  }
  .recap-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; align-items: center; }
  .recap-pchip { display: inline-flex; align-items: stretch; border: 1px solid var(--rule); background: var(--paper); }
  .recap-pchip.open { border-color: var(--ink); box-shadow: inset 0 0 0 1px var(--ink); }
  .recap-pchip-name {
    display: inline-flex; align-items: center; gap: 6px; padding: 6px 4px 6px 9px; min-height: 34px;
    background: none; border: none; font: inherit; font-size: 12px; color: var(--ink); cursor: pointer;
  }
  .recap-pchip-name i { width: 10px; height: 10px; border-radius: 50%; flex: none; }
  .recap-pchip-x {
    padding: 0 9px; background: none; border: none; color: var(--muted); cursor: pointer; font-size: 11px;
  }
  .recap-reset {
    background: none; border: none; font: inherit; font-size: 12px; color: var(--muted);
    text-decoration: underline; cursor: pointer; padding: 6px;
  }

  /* ---------------- Player card ---------------- */
  .recap-card {
    margin-top: 14px; padding: 12px 14px; background: var(--paper-dark);
    border-left: 4px solid var(--ink); scroll-margin-top: 90px;
  }
  .recap-card-head { display: flex; align-items: center; gap: 8px; }
  .recap-card-name { font-family: 'Barlow Condensed', sans-serif; font-size: 22px; font-weight: 900; flex: 1; line-height: 1.1; }
  .recap-card-name em { font-style: normal; font-size: 14px; color: var(--muted); font-weight: 700; }
  .recap-card-rank { font-size: 12px; color: var(--muted); white-space: nowrap; }
  .recap-card-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 12px; margin-top: 10px; }
  .recap-card-grid div { display: flex; flex-direction: column; }
  .recap-card-grid span { font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: var(--muted); }
  .recap-card-grid b { font-family: 'Barlow Condensed', sans-serif; font-size: 20px; }
  .recap-card-meta { font-size: 12px; color: var(--muted); margin-top: 10px; }
  .recap-card-trade {
    display: grid; grid-template-columns: 1fr auto; gap: 0 8px; margin-top: 8px;
    padding-top: 8px; border-top: 1px solid var(--paper-darker); font-size: 13px;
  }
  .recap-card-trade-label { grid-column: 1 / -1; font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: var(--muted); }
  .recap-card-trade b { font-family: 'Barlow Condensed', sans-serif; font-size: 16px; }

  /* What their wealth was made of — inside the card */
  .recap-hold { margin-top: 10px; padding-top: 8px; border-top: 1px solid var(--paper-darker); }
  .recap-readout.small { min-height: 36px; font-size: 11px; }
  .recap-readout.small .recap-readout-row b { font-size: 13px; }
  .recap-hold-legend { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 11px; color: var(--muted); margin-top: 2px; }
  .recap-hold-legend span { display: inline-flex; align-items: center; gap: 4px; }
  .recap-hold-legend i { display: inline-block; width: 10px; height: 3px; border-radius: 2px; }
  .recap-hold-key { margin-left: auto; }

  /* ---------------- Distribution ---------------- */
  .recap-dist { margin-top: 16px; border-top: 1px solid var(--rule); }
  .recap-disclosure {
    width: 100%; min-height: 44px; padding: 0;
    display: flex; justify-content: space-between; align-items: center;
    background: none; border: none; cursor: pointer; font-family: inherit;
    font-size: 11px; text-transform: uppercase; letter-spacing: 2.5px; color: var(--ink); font-weight: 700;
  }
  .recap-chev { font-size: 10px; color: var(--muted); }
  .recap-slider-row { display: flex; align-items: center; gap: 10px; margin-top: 10px; }
  .recap-play {
    flex: none; width: 40px; height: 36px; padding: 0; cursor: pointer;
    background: var(--ink); color: var(--paper); border: none;
    font-size: 13px; letter-spacing: -1px;
  }
  .recap-slider { flex: 1; accent-color: var(--ink); min-height: 32px; }
  .recap-slider-time { font-size: 12px; font-weight: 700; white-space: nowrap; min-width: 72px; text-align: right; }
  .recap-caption { font-size: 13px; line-height: 1.5; margin: 8px 0 12px; }
  .recap-dist-plot {
    position: relative; width: 100%; border-bottom: 1px solid var(--rule);
    transition: height 650ms cubic-bezier(0.4, 0, 0.2, 1);
  }
  .recap-sq {
    position: absolute; left: 0; bottom: 2px; padding: 0; border: none; border-radius: 2px;
    background: #cfcfcf; cursor: pointer;
    transition: transform 650ms cubic-bezier(0.4, 0, 0.2, 1);
  }
  .recap-sq.on { z-index: 1; }
  @media (prefers-reduced-motion: reduce) { .recap-sq, .recap-dist-plot, .recap-dist-axis span { transition: none; } }
  .recap-dist-area { position: relative; cursor: pointer; }
  /* Behind the squares, down through the axis strip, edges marking the range. */
  .recap-dist-band {
    position: absolute; top: 0; bottom: 0;
    background: var(--paper-dark);
    border-left: 1px dashed var(--muted); border-right: 1px dashed var(--muted);
    transition: left 650ms cubic-bezier(0.4, 0, 0.2, 1), width 650ms cubic-bezier(0.4, 0, 0.2, 1);
  }
  .recap-dist-range { display: flex; align-items: center; gap: 4px; font-size: 13px; margin-top: 4px; }
  .recap-dist-range .recap-pchip-x { min-height: 30px; }
  .recap-dist-axis { position: relative; height: 22px; }
  .recap-dist-axis span {
    position: absolute; top: 3px; transform: translateX(-50%);
    font-size: 9px; color: var(--muted); white-space: nowrap;
    transition: left 650ms cubic-bezier(0.4, 0, 0.2, 1), opacity 400ms;
  }
  .recap-dist-axis span.hidden { opacity: 0; }

  /* ---------------- Who was on top ---------------- */
  .recap-lead-row { position: relative; height: 24px; border-bottom: 1px solid var(--paper-darker); }
  .recap-lead-name {
    position: absolute; left: 0; top: 0; height: 24px; padding: 0 6px 0 0;
    background: none; border: none; font: inherit; font-size: 12px; color: var(--ink);
    text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer;
  }
  .recap-lead-bar { position: absolute; top: 6px; height: 12px; border-radius: 2px; background: var(--ink); }
  .recap-lead-axis { position: relative; height: 18px; }
  .recap-lead-axis span {
    position: absolute; top: 3px; text-align: center; font-size: 9px;
    text-transform: uppercase; letter-spacing: 1px; color: var(--muted);
  }

  /* ---------------- Leaderboards ---------------- */
  .recap-board { list-style: none; margin-top: 10px; border-top: 1px solid var(--rule); }
  .recap-row {
    display: grid; grid-template-columns: 24px 12px 1fr auto; align-items: center; gap: 8px;
    padding: 8px 0; border-bottom: 1px solid var(--paper-darker);
  }
  .recap-row.me { background: var(--paper-dark); }
  .recap-row-rank { font-family: 'Barlow Condensed', sans-serif; font-size: 16px; color: var(--muted); text-align: right; }
  .recap-row-who { display: flex; flex-direction: column; min-width: 0; font-size: 14px; }
  .recap-row-sub { font-size: 11px; color: var(--muted); }
  .recap-row-value { font-family: 'Barlow Condensed', sans-serif; font-size: 18px; white-space: nowrap; }
  .recap-row-gap { text-align: center; color: var(--muted); padding: 2px 0; }

  /* ---------------- Hall of fame ---------------- */
  .recap-fame { display: grid; gap: 10px; }
  .recap-fame-card { padding: 12px 14px; border: 1px solid var(--rule); }
  .recap-fame-figure {
    display: block; font-family: 'Barlow Condensed', sans-serif;
    font-size: 28px; font-weight: 900; line-height: 1.1; margin-top: 2px;
  }
  .recap-fame-story { font-size: 14px; line-height: 1.5; margin-top: 4px; }

  /* ---------------- WSJ ---------------- */
  .recap-tiles.three { grid-template-columns: repeat(3, 1fr); }
  .recap-tiles.three .recap-tile { padding: 9px 10px; }
  /* ---------------- Stocks ---------------- */

  .recap-stock { padding: 10px 0 12px; border-bottom: 1px solid var(--paper-darker); }
  .recap-stock-head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 4px; }
  .recap-stock-head b { font-family: 'Barlow Condensed', sans-serif; font-size: 18px; letter-spacing: 1px; }
  .recap-stock-name { flex: 1; font-size: 12px; color: var(--muted); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .recap-stock-chg { font-family: 'Barlow Condensed', sans-serif; font-size: 16px; white-space: nowrap; }
  .recap-stock-plot svg { display: block; overflow: visible; }
  .recap-news { fill: var(--muted); }
  .recap-news.active { fill: var(--ink); }
  .recap-news-hit { cursor: pointer; }

  .recap-foot { margin-top: 28px; font-size: 12px; color: var(--muted); line-height: 1.6; }
  .recap-foot a { color: var(--ink); font-weight: 700; }

  @media (min-width: 640px) {
    .recap-tiles { grid-template-columns: repeat(4, 1fr); }
    .recap-fame { grid-template-columns: 1fr 1fr; }
  }
`;
