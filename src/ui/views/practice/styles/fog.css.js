// Generated from the approved Q-94 prototype CSS (fog.css). Plain CSS text; no backticks inside.
export default String.raw`
/* The Sunday fog walk (round 2): fog banks on the stage, Jugnu in the run, the rest screen,
   the fog walk end, the Sunday home card and the map's fog marker.
   Colours: tokens only. Motion: transform and opacity only. */

/* ---------- fog banks: three, the top one clears first ---------- */
.fogbanks { position: absolute; inset: 0; pointer-events: none; }
.fogbanks > i { position: absolute; left: -8%; right: -8%; display: block; transition: opacity 1.4s var(--ease-settle), transform 1.8s var(--ease-settle); }
.fogbanks > i::before, .fogbanks > i::after { content: ''; position: absolute; animation: fogdrift 10s ease-in-out 1 alternate both;
  /* a bank of soft round puffs, not a pill: each puff fades out at its own edge */
  background:
    radial-gradient(closest-side, var(--pr-fog-thick) 55%, transparent) 0% 70% / 30% 90% no-repeat,
    radial-gradient(closest-side, var(--pr-fog-thick) 55%, transparent) 22% 20% / 34% 110% no-repeat,
    radial-gradient(closest-side, var(--pr-fog-thick) 55%, transparent) 48% 60% / 32% 95% no-repeat,
    radial-gradient(closest-side, var(--pr-fog-thick) 55%, transparent) 74% 25% / 36% 105% no-repeat,
    radial-gradient(closest-side, var(--pr-fog-thick) 55%, transparent) 100% 65% / 30% 90% no-repeat,
    radial-gradient(closest-side, var(--pr-fog-edge), transparent) 50% 100% / 100% 70% no-repeat; }
.fogbanks > i::before { left: 0; right: 24%; top: 0; height: 62%; }
.fogbanks > i::after { left: 20%; right: 0; top: 40%; height: 60%; animation-delay: -4s; animation-duration: 13s; }
.fogbanks .fb1 { top: 8%; height: 26%; }
.fogbanks .fb2 { top: 34%; height: 28%; }
.fogbanks .fb3 { top: 58%; height: 30%; }
.fogbanks .fb2::before { left: 18%; right: 0; } .fogbanks .fb2::after { left: 0; right: 30%; }
.fogbanks[data-left="2"] .fb1, .fogbanks[data-left="1"] .fb1, .fogbanks[data-left="0"] .fb1 { opacity: 0; transform: translateX(-60%); }
.fogbanks[data-left="1"] .fb2, .fogbanks[data-left="0"] .fb2 { opacity: 0; transform: translateX(60%); }
.fogbanks[data-left="0"] .fb3 { opacity: 0; transform: translate(-40%, 30%); }
@keyframes fogdrift { to { transform: translateX(6%); } }

/* ---------- the run with Jugnu ---------- */
.stage-chai.is-jugnu { width: 92px; bottom: 26px; left: 10px; }
.mote.is-jugnu { background: radial-gradient(circle, var(--jug-glow-hot) 0 30%, var(--jug-glow) 31% 55%, var(--jug-glow-halo) 56% 100%); }
.partpips { display: flex; gap: 4px; flex: none; }
.partpips i { width: 22px; height: 9px; border-radius: 5px; background: var(--bg-panel-2); }
.partpips i[data-s="done"] { background: var(--jug-glow); box-shadow: inset 0 -3px 0 var(--jug-wing-rim); }
.partpips i[data-s="now"] { background: var(--primary-color); }
.run-top.is-resting .combo { display: none; }

/* ---------- rest between parts ---------- */
.rest { flex: 1; min-height: 0; }
.rest .landscape { top: auto; height: 60%; bottom: 0; }
.rest-in { position: relative; z-index: 1; height: 100%; display: grid; grid-template-rows: auto minmax(120px, 1fr) auto; gap: 8px; padding: 14px 12px 16px; overflow-y: auto; }
.rest-head h1 { font-size: 1.8rem; margin-top: 2px; }
.rest-head .kicker { color: var(--pr-on-sky-soft); }
.rest-jugnu { justify-self: center; align-self: center; width: min(150px, 36vw); }
.rest-card { padding: 16px; display: grid; gap: 10px; }
.rest-say { font-weight: 700; font-size: 1rem; line-height: 1.4; }
.rest-breathe { display: flex; align-items: center; gap: 8px; font-weight: 700; font-size: .9rem; color: var(--text-soft); }
.rest-breathe .ico { color: var(--jug-wing-rim); animation: breathe-dot 8s ease-in-out infinite; }
@keyframes breathe-dot { 0%, 100% { transform: scale(.7); } 50% { transform: scale(1.5); } }
.rest-parts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; padding: 10px 6px 4px; border-radius: var(--radius-md); background: var(--bg-panel); }
.rest-part { display: grid; justify-items: center; gap: 4px; }
.rest-part:not(.is-done) { opacity: .55; }
.rest-lamps { display: flex; gap: 2px; --lamp-w: 15px !important; }
.rest-meta { font-size: .84rem; font-weight: 700; color: var(--text-muted); }

/* ---------- fog walk end ---------- */
.fog-end .end-scene { height: 300px; }
.fe-jugnu { position: absolute; left: 50%; translate: -50% 0; bottom: 52px; width: 120px; z-index: 2; }
.fe-lamps { position: absolute; left: 8px; right: 8px; bottom: 12px; display: flex; justify-content: space-around; align-items: flex-end; z-index: 2; }
.fe-group { display: flex; gap: 3px; align-items: flex-end; }
.fe-badge { display: flex; align-items: center; gap: 14px; padding: 14px 16px; overflow: hidden; }
.fe-badge.is-new { border-color: var(--pr-combo-rim); box-shadow: var(--lip) var(--pr-combo-rim); }
.fe-badge-art { position: relative; width: 92px; flex: none; }
.fe-badge-art svg { position: relative; display: block; width: 100%; height: auto; }
.fe-badge-art .rays { inset: -40%; }
.fe-badge:not(.is-new) .rays { display: none; }
.fe-badge-t h2 { font-size: 1.4rem; margin: 2px 0 4px; }
.fe-badge-t p:last-child { font-weight: 600; color: var(--text-soft); font-size: .92rem; }
.fe-note { display: flex; align-items: center; gap: 8px; font-size: .86rem; font-weight: 700; color: var(--text-muted); }
.fe-map { margin-top: 10px; }

/* ---------- Sunday home card ---------- */
.fcard { overflow: hidden; border-radius: var(--radius-xl); margin-top: 14px; animation: rise .5s var(--ease-settle) .08s both; }
.fcard-scene { height: 168px; }
.fcard-scene .landscape { opacity: .9; }
.fcard-scene .fogbanks { inset: 38% 0 0 0; }
.fcard-head { position: absolute; left: 16px; top: 14px; right: 120px; z-index: 2; }
.fcard-head .kicker { color: var(--pr-on-sky-soft); }
.fcard-head h2 { font-size: 1.5rem; margin-top: 2px; }
.fcard-jugnu { position: absolute; right: 14px; bottom: 16px; width: 92px; z-index: 2; }
.fcard-body { padding: 14px 16px 16px; display: grid; gap: 10px; }
.fcard-body p { font-weight: 600; font-size: .92rem; color: var(--text-soft); }
.fcard-parts { display: flex; gap: 6px; }
.fcard-parts span { flex: 1; display: grid; justify-items: center; gap: 2px; padding: 6px 4px; border-radius: 12px; background: var(--bg-panel); font-family: var(--font-ui); font-weight: 600; font-size: .78rem; color: var(--text-soft); }
.fcard-parts .lamp { --lamp-w: 14px; }
.fcard-parts .row { display: flex; gap: 2px; }
.t-fog .tile-ico { background: var(--bdg-night); color: var(--jug-glow); }

/* ---------- the map's fog marker is a button ---------- */
button.fog { border: 0; padding: 0; background: none; pointer-events: auto; cursor: pointer; }
.fog .fog-jugnu { position: absolute; right: -6px; top: -26px; width: 34px; }
.fog.is-today b { background: var(--bdg-night); border-color: var(--jug-glow); color: var(--jug-glow-hot); box-shadow: 0 3px 0 var(--jug-glow); }
.fog-cta { margin-top: 8px; }
.summit-p { margin-top: 8px; font-size: .9rem; font-weight: 600; color: var(--text-soft); }

@media (min-width: 900px) {
  .stage-chai.is-jugnu { width: min(210px, 48%); bottom: 26%; }
  .rest-in { width: 100%; max-width: 560px; margin: 0 auto; padding: 24px 0; }
  .rest-jugnu { width: 200px; }
  .fog-end .end-scene { height: calc(var(--pv-h, 100dvh) - 48px); }
  .fe-jugnu { width: min(220px, 50%); bottom: 22%; }
  .fe-lamps { left: 16px; right: 16px; bottom: 7%; --lamp-w: 20px !important; }
  .fe-group { gap: 6px; }
  .fcard-scene { height: 190px; }
}
@media (prefers-reduced-motion: reduce) {
  .fogbanks > i, .fogbanks > i::before, .fogbanks > i::after, .rest-breathe .ico { animation: none !important; transition: none !important; }
}
`;
