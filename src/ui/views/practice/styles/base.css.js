// Generated from the approved Q-94 prototype CSS (base.css). Plain CSS text; no backticks inside.
export default String.raw`
/* Shared pieces: type, buttons, chips, panels, sky, lamps, fire, twinkles, sheets.
   Colours: tokens only (css/tokens.css). Motion: transform and opacity only. */
*, *::before, *::after { box-sizing: border-box; }
:host {
  display: block; font-family: var(--font-family); font-size: 16px; line-height: 1.5;
  background: var(--bg-base); color: var(--text-main);
  -webkit-font-smoothing: antialiased; overflow-x: clip;
  --idle-n: 3; /* D56: idle loops play this many cycles, then rest on a still frame */
}
/* D56: a scene off screen, or the whole page hidden (motion.js watchMotion), does not move. */
[data-still], [data-still] *, [data-still] *::before, [data-still] *::after { animation-play-state: paused !important; }
h1, h2, h3, h4 { font-family: var(--font-heading); font-weight: 600; line-height: 1.14; margin: 0; }
p { margin: 0; }
button { font: inherit; color: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
a { color: var(--primary-color); }
:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
.ico { display: inline-block; flex: none; vertical-align: middle; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

.wrap { width: 100%; max-width: 1120px; margin: 0 auto; padding: 0 16px; }
.screen { min-height: var(--pv-h, 100dvh); display: flex; flex-direction: column; animation: screen-in .34s var(--ease-settle) both; }
@keyframes screen-in { from { opacity: 0; transform: translateY(10px); } }

/* ---- buttons: flat with a solid lip, pressed by travel. No gloss. ---- */
.btn {
  --b-fill: var(--primary-color); --b-lip: var(--primary-hover); --b-ink: var(--on-primary);
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  min-height: 52px; padding: 0 22px; border: 0; border-radius: 18px;
  font-family: var(--font-ui); font-weight: 600; font-size: 1.08rem; letter-spacing: .01em; text-decoration: none;
  background: var(--b-fill); color: var(--b-ink); box-shadow: var(--press-2) var(--b-lip);
  transition: transform var(--motion-fast) var(--ease-settle), box-shadow var(--motion-fast) var(--ease-settle), opacity var(--motion-base);
}
.btn:hover { transform: translateY(-1px); }
.btn:active { transform: translateY(var(--press-travel)); box-shadow: 0 2px 0 var(--b-lip); }
.btn[disabled] { opacity: .45; pointer-events: none; }
.btn.is-gold { --b-fill: var(--mw-gold-fill); --b-lip: var(--mw-gold-lip); --b-ink: var(--mw-on-fill); }
.btn.is-ok { --b-fill: var(--mw-ok-fill); --b-lip: var(--mw-ok-lip); --b-ink: var(--mw-on-fill); }
.btn.is-ghost { --b-fill: var(--bg-surface); --b-lip: var(--lip-color); --b-ink: var(--text-main); border: 2px solid var(--border-color); box-shadow: var(--press-1) var(--b-lip); }
.btn.is-sm { min-height: 42px; padding: 0 16px; font-size: .95rem; border-radius: 14px; box-shadow: var(--press-1) var(--b-lip); }
.btn.is-wide { width: 100%; }
.btn.is-lg { min-height: 60px; font-size: 1.2rem; border-radius: 20px; }
.iconbtn {
  display: inline-grid; place-items: center; width: 44px; height: 44px; flex: none; padding: 0;
  border-radius: 14px; border: 2px solid var(--border-color); background: var(--bg-surface); color: var(--text-main);
  box-shadow: var(--lip) var(--lip-color); transition: transform var(--motion-fast), box-shadow var(--motion-fast);
}
.iconbtn:active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }

.chip {
  display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px; min-height: 32px;
  border-radius: var(--radius-pill); background: var(--bg-surface); border: 2px solid var(--border-color);
  box-shadow: var(--lip) var(--lip-color); font-family: var(--font-ui); font-weight: 500; font-size: .9rem; color: var(--text-main);
  white-space: nowrap; text-decoration: none;
}
button.chip:active, a.chip:active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
.chip.is-fire { background: var(--pr-ember-bg); border-color: var(--pr-ember-rim); box-shadow: var(--lip) var(--pr-ember-rim); color: var(--pr-ember-ink); }
.chip.is-fire .ico { color: var(--pr-flame-out); }
.chip.is-combo { background: var(--pr-combo-bg); border-color: var(--pr-combo-rim); box-shadow: var(--lip) var(--pr-combo-rim); color: var(--pr-combo-ink); }
.chip.is-quiet { box-shadow: none; background: var(--bg-panel); border-color: transparent; color: var(--text-soft); }

.panel { background: var(--bg-surface); border: 2px solid var(--border-color); border-radius: var(--radius-lg); box-shadow: var(--lip) var(--lip-color); }
.kicker { font-family: var(--font-ui); font-size: .72rem; font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: var(--text-muted); }
.muted { color: var(--text-muted); }
.soft { color: var(--text-soft); }

/* ---- top bar ---- */
.topbar { display: flex; align-items: center; gap: 12px; padding: 12px 16px; min-height: 68px; }
.topbar-t { min-width: 0; flex: 1; }
.topbar-t h1 { font-size: 1.25rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.topbar-t p { font-size: .87rem; color: var(--text-muted); font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.topbar .chips { display: flex; gap: 8px; }

/* ---- the sky: day in light, night in dark ---- */
.sky { position: relative; background: linear-gradient(180deg, var(--pr-sky-top) 0%, var(--pr-sky-mid) 52%, var(--pr-sky-low) 100%); overflow: hidden; isolation: isolate; }
.landscape { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.ls-clouds { animation: drift 60s linear .2 both; }
@keyframes drift { to { transform: translateX(46px); } }
.ls-stars circle { animation: star 3.6s ease-in-out var(--idle-n, 3); }
.ls-stars circle:nth-child(3n) { animation-delay: 1.2s; }
.ls-stars circle:nth-child(3n+1) { animation-delay: 2.3s; }
@keyframes star { 50% { opacity: .35; } }
.on-sky { color: var(--pr-on-sky); }
.sky-panel { background: var(--pr-sky-panel); border: 2px solid var(--pr-sky-panel-rim); border-radius: var(--radius-md); color: var(--pr-on-sky); }

/* ---- trail lamp ---- */
.lamp { position: relative; display: inline-block; width: var(--lamp-w, 28px); aspect-ratio: 40 / 78; flex: none; }
.lamp svg { position: relative; display: block; width: 100%; height: 100%; overflow: visible; }
.lamp-glow {
  position: absolute; left: 50%; top: 35%; width: 340%; aspect-ratio: 1; border-radius: 50%; translate: -50% -50%;
  background: radial-gradient(circle, var(--pr-lamp-glow) 0%, var(--pr-lamp-glow-soft) 40%, transparent 68%);
  opacity: 0; scale: .3; transition: opacity .5s, scale .7s var(--ease-spring); pointer-events: none;
}
.lamp-glass { fill: var(--pr-lamp-off); transition: fill .35s; }
.lamp-hot { fill: var(--pr-lamp-hot); opacity: 0; transform-box: fill-box; transform-origin: center bottom; transition: opacity .3s; }
.lamp-ember { fill: var(--pr-ember); opacity: 0; transform-box: fill-box; transform-origin: center; }
.lamp[data-state="lit"] .lamp-glass { fill: var(--pr-lamp-lit); }
.lamp[data-state="lit"] .lamp-hot { opacity: 1; animation: flick 1.4s ease-in-out var(--idle-n, 3); }
.lamp[data-state="lit"] .lamp-glow { opacity: 1; scale: 1; }
.lamp[data-state="half"] .lamp-glass { fill: var(--pr-lamp-half); }
.lamp[data-state="half"] .lamp-hot { opacity: .7; }
.lamp[data-state="half"] .lamp-glow { opacity: .6; scale: .66; }
.lamp[data-state="wait"] .lamp-ember { opacity: 1; animation: ember 1.9s ease-in-out var(--idle-n, 3); }
.lamp[data-state="wait"] .lamp-glow { opacity: .3; scale: .4; }
.lamp.is-now svg { animation: lamp-now 1.6s ease-in-out var(--idle-n, 3); }
.lamp.just-lit svg { animation: lamp-pop .6s var(--ease-spring); }
@keyframes flick { 0%, 100% { transform: scale(1, 1); } 40% { transform: scale(.88, 1.14); } 70% { transform: scale(1.08, .92); } }
@keyframes ember { 0%, 100% { transform: scale(1); opacity: 1; } 50% { transform: scale(.72); opacity: .65; } }
@keyframes lamp-now { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-3px); } }
@keyframes lamp-pop { 0% { transform: scale(1); } 35% { transform: scale(1.22, .9); } 70% { transform: scale(.94, 1.08); } 100% { transform: scale(1); } }

/* ---- campfire ---- */
.fire { position: relative; display: inline-block; width: var(--fire-w, 84px); aspect-ratio: 120 / 130; flex: none; }
.fire svg { position: relative; display: block; width: 100%; height: 100%; overflow: visible; }
.fire-glow { position: absolute; left: 50%; top: 62%; width: 260%; aspect-ratio: 1; translate: -50% -50%; border-radius: 50%; background: radial-gradient(circle, var(--pr-lamp-glow) 0%, var(--pr-lamp-glow-soft) 36%, transparent 66%); animation: fire-glow 2.2s ease-in-out var(--idle-n, 3) both; pointer-events: none; }
.fire-flames { transform-box: view-box; transform-origin: 60px 112px; transition: transform .7s var(--ease-spring); }
.fire-flames path { transform-box: view-box; transform-origin: 60px 112px; }
.f-out { animation: flame-a 1.15s ease-in-out var(--idle-n, 3); }
.f-mid { animation: flame-b .95s ease-in-out var(--idle-n, 3); }
.f-core { animation: flame-a .8s ease-in-out var(--idle-n, 3) reverse; }
.fire-embers { opacity: 0; }
.fire-sparks circle { animation: spark 2.6s ease-out var(--idle-n, 3) both; }
.fire-sparks circle:nth-child(2) { animation-delay: .9s; }
.fire-sparks circle:nth-child(3) { animation-delay: 1.7s; }
.fire[data-tier="0"] .fire-flames, .fire[data-tier="0"] .fire-sparks { opacity: 0; }
.fire[data-tier="0"] .fire-embers { opacity: 1; }
.fire[data-tier="0"] .fire-embers circle { transform-box: fill-box; transform-origin: center; animation: ember 2.2s ease-in-out var(--idle-n, 3); }
.fire[data-tier="0"] .fire-glow { opacity: .35; }
.fire[data-tier="1"] .fire-flames { transform: scale(.6); }
.fire[data-tier="2"] .fire-flames { transform: scale(.8); }
.fire[data-tier="3"] .fire-flames { transform: scale(1); }
@keyframes flame-a { 0%, 100% { transform: scale(1, 1) skewX(0deg); } 30% { transform: scale(.95, 1.07) skewX(-2.5deg); } 65% { transform: scale(1.04, .95) skewX(2deg); } }
@keyframes flame-b { 0%, 100% { transform: scale(1, 1) skewX(0deg); } 40% { transform: scale(1.05, .94) skewX(3deg); } 75% { transform: scale(.94, 1.08) skewX(-2deg); } }
@keyframes fire-glow { 0%, 100% { opacity: .9; scale: 1; } 50% { opacity: .7; scale: 1.06; } }
@keyframes spark { 0% { transform: translateY(26px); opacity: 0; } 25% { opacity: .9; } 100% { transform: translateY(-22px); opacity: 0; } }
.flask { display: block; width: var(--flask-w, 36px); height: auto; flex: none; }

/* ---- twinkles: small stars that glow in place. Not a burst. ---- */
.twinkles { position: absolute; inset: 0; pointer-events: none; }
.twinkles i {
  position: absolute; width: calc(12px * var(--s, 1)); aspect-ratio: 1; background: var(--pr-lamp-lit);
  clip-path: polygon(50% 0, 60% 40%, 100% 50%, 60% 60%, 50% 100%, 40% 60%, 0 50%, 40% 40%);
  animation: twinkle 2.6s ease-in-out var(--d, 0s) 3.5 both;
}
@keyframes twinkle { 0%, 100% { transform: scale(.3) rotate(0deg); opacity: 0; } 50% { transform: scale(1) rotate(45deg); opacity: 1; } }

/* ---- speech bubble ---- */
.bubble {
  position: relative; padding: 10px 14px; border-radius: 16px; background: var(--bg-surface); border: 2px solid var(--border-color);
  box-shadow: var(--lip) var(--lip-color); color: var(--text-main); font-weight: 700; font-size: .95rem; line-height: 1.35;
}
.bubble::after {
  content: ''; position: absolute; left: var(--tail-x, 28px); bottom: -9px; width: 14px; height: 14px; rotate: 45deg;
  background: var(--bg-surface); border-right: 2px solid var(--border-color); border-bottom: 2px solid var(--border-color);
}
.bubble.tail-left::after { left: -9px; bottom: auto; top: var(--tail-y, 22px); border: 0; border-left: 2px solid var(--border-color); border-bottom: 2px solid var(--border-color); }
.bubble.pop { animation: pop-in .4s var(--ease-pop) both; }
@keyframes pop-in { from { opacity: 0; transform: scale(.8) translateY(6px); } }

/* ---- progress bar ---- */
.bar { height: 14px; border-radius: 999px; background: var(--bg-panel-2); overflow: hidden; }
.bar > i { display: block; height: 100%; width: 100%; border-radius: 999px; background: var(--mw-gold-fill); box-shadow: inset 0 -4px 0 var(--mw-gold-lip); transform-origin: left center; transform: scaleX(var(--v, 0)); transition: transform .9s var(--ease-settle); }
.bar.is-primary > i { background: var(--primary-color); box-shadow: inset 0 -4px 0 var(--primary-hover); }

/* ---- sheet / dialog ---- */
.scrim { position: fixed; inset: 0; z-index: 60; background: var(--scrim); display: grid; align-items: end; justify-items: center; animation: fade .2s both; }
.sheet { width: min(100%, 520px); max-height: 88dvh; overflow: auto; background: var(--bg-surface); border: 2px solid var(--border-color); border-bottom: 0; border-radius: 26px 26px 0 0; padding: 20px 20px 28px; animation: sheet-up .36s var(--ease-overshoot) both; }
@media (min-width: 700px) { .scrim { align-items: center; } .sheet { border-bottom: 2px solid var(--border-color); border-radius: 26px; box-shadow: var(--shadow-lg); } }
@keyframes fade { from { opacity: 0; } }
@keyframes sheet-up { from { transform: translateY(40px); opacity: 0; } }


@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: .001s !important; animation-iteration-count: 1 !important; transition-duration: .001s !important; scroll-behavior: auto !important; }
  .twinkles i { opacity: 1; transform: scale(.9) rotate(45deg); animation: none !important; }
}
`;
