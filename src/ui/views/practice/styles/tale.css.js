// Generated from the approved Q-94 prototype CSS (tale.css). Plain CSS text; no backticks inside.
export default String.raw`
/* Story scenes: prologue and epilogue (js/screens/tale.js).
   Phone first: the picture fills the top, the words sit below it. At 900 px and wider the
   picture is a framed panel on the left and the words stand beside it.
   Colours: tokens only. Motion: transform and opacity only. */
.screen.tale { position: relative; height: var(--pv-h, 100dvh); overflow: hidden; }
.tl-stage { position: relative; flex: 1; min-height: 0; container-type: size; cursor: pointer; }
/* the world keeps a 3:4 shape and covers the stage, like a cropped photo */
.tl-frame { position: absolute; left: 50%; top: 50%; width: max(100cqw, 75cqh); aspect-ratio: 3 / 4; translate: -50% -50%; container-type: inline-size; }
.tl-cam { position: absolute; inset: 0; transform-origin: 0 0; transition: transform 1.3s var(--ease-settle); will-change: transform; }
.tl-cam.no-move { transition: none; }
.tl-world { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }

/* lamps stand with the foot of the post on their trail point */
.tl-lamp { position: absolute; translate: -50% -100%; }
.tl-lamp .lamp { display: block; }
.tl-newtrail, .tl-newlamps { opacity: 0; transition: opacity 1s; }
.tale[data-beat="newtrail"] .tl-newtrail { opacity: 1; }

/* the cast */
.tl-a { opacity: 0; transition: opacity .6s var(--ease-settle); pointer-events: none; }
.tl-a.is-on { opacity: 1; }
.tl-chai, .tl-quill, .tl-jugnu, .tl-fire, .tl-jlight { position: absolute; }
.tl-chai { width: 11cqw; translate: -50% -92%; }
.tl-quill { width: 9cqw; translate: -50% -92%; animation: tl-bob 3.2s ease-in-out var(--idle-n, 3); }
.tl-jugnu { width: 10cqw; translate: -50% -72%; }
.tl-jugnu-top { width: 6.5cqw; }
.tl-in { display: block; }
.tl-in svg { display: block; width: 100%; height: auto; overflow: visible; }
.tl-fire { translate: -50% -86%; } .tl-fire .fire { --fire-w: 8cqw; }
.tl-jlight { width: 46cqw; aspect-ratio: 1; translate: -50% -50%; border-radius: 50%; background: radial-gradient(circle, var(--jug-glow-halo) 0%, var(--tale-jug-light) 42%, transparent 70%); }
.tl-jlight.is-on { animation: tl-pulse 3s ease-in-out var(--idle-n, 3); }
.enter-walk { animation: tl-walk 1.7s var(--ease-settle) both; }
.enter-fly { animation: tl-fly 2s var(--ease-settle) both; }
@keyframes tl-walk { from { transform: translateX(-190%); } }
@keyframes tl-fly { 0% { transform: translate(260%, -170%) rotate(14deg); opacity: 0; } 30% { opacity: 1; } 70% { transform: translate(-30%, 20%) rotate(-6deg); } 100% { transform: none; } }
@keyframes tl-bob { 50% { transform: translateY(-3%); } }
@keyframes tl-pulse { 50% { transform: scale(1.08); opacity: .82; } }

/* fog: soft bands that come down the mountain (data-fog 0 none, 1 night fog, 2 thick) */
.tl-fog { position: absolute; height: 5.2%; opacity: 0; transform: translateY(-120%); transition: opacity 1.2s var(--ease-settle), transform 1.8s var(--ease-settle); transition-delay: calc(var(--i) * 140ms); pointer-events: none; }
.tl-fog i { position: absolute; inset: 0; display: block; animation: tl-drift 11s ease-in-out 1 alternate both; animation-delay: calc(var(--i) * -2s); }
/* flat chips with a solid lip, like the trail's chips (no gloss); the band's own opacity fades it */
.tl-fog i::before, .tl-fog i::after { content: ''; position: absolute; border-radius: 999px; background: var(--pr-fog-band); box-shadow: 0 4px 0 var(--pr-fog-lip); }
.tl-fog i::before { left: 0; right: 18%; top: 0; height: 70%; }
.tl-fog i::after { left: 22%; right: 0; top: 42%; height: 58%; }
.tale[data-fog="1"] .tl-fog:not(.is-thick) { opacity: .9; transform: none; }
.tale[data-fog="1"] .tl-fog.is-thick { opacity: .45; transform: none; }
.tale[data-fog="2"] .tl-fog { opacity: 1; transform: none; }
@keyframes tl-drift { to { transform: translateX(7%); } }

/* the telescope turns up to the sky */
.tl-scope { transform-box: view-box; transform-origin: 300px 126px; transition: transform 1.6s var(--ease-settle); }
.tale.scope-up .tl-scope { transform: rotate(-26deg); }

.tl-twinkles { position: absolute; inset: 0; }

/* the view through the telescope */
.tl-lens { position: absolute; left: 50%; top: 42%; width: 72cqw; translate: -50% -50%; transform: scale(.55); transition: opacity .7s var(--ease-settle), transform 1.1s var(--ease-overshoot); }
.tl-lens.is-on { transform: scale(1); }
.tl-lens svg { display: block; width: 100%; height: auto; }
.tl-star { animation: tl-star 3.2s ease-in-out var(--d, 0s) var(--idle-n, 3); }
.tl-sap circle { opacity: 0; }
.tl-sap-l, .tl-sap-t { opacity: 0; }
.tl-lens.is-on .tl-sap circle { animation: tl-sap-in .7s var(--ease-settle) var(--d) both; }
.tl-lens.is-on .tl-sap-l { animation: tl-sap-in 1s var(--ease-settle) 1.9s both; }
.tl-lens.is-on .tl-sap-t { animation: tl-sap-in 1s var(--ease-settle) 2.3s both; }
.tl-sap-t { font-family: var(--font-heading); font-weight: 600; font-size: 4.4px; letter-spacing: .06em; }
@keyframes tl-star { 50% { opacity: .35; } }
@keyframes tl-sap-in { from { opacity: 0; transform: scale(.4); } to { opacity: 1; transform: scale(1); } }
.tl-sap circle { transform-box: fill-box; transform-origin: center; }

/* the new trail note (epilogue, last beat) */
.tl-banner { position: absolute; left: 16px; right: 16px; bottom: 14px; margin: 0; padding: 10px 14px; font-weight: 700; font-size: .92rem; line-height: 1.35; transform: translateY(8px); transition: opacity .6s, transform .6s var(--ease-settle); }
.tl-banner.is-on { transform: none; }
.tl-banner b { display: block; font-family: var(--font-heading); font-weight: 600; font-size: 1.1rem; }

.tl-skip { position: absolute; top: 12px; left: 12px; z-index: 5; }

/* the words */
.tl-cap { flex: none; background: var(--bg-surface); border-top: 2px solid var(--border-color); padding: 14px 16px calc(16px + env(safe-area-inset-bottom)); }
.tl-cap .kicker { color: var(--primary-color); }
.tl-text { min-height: 5.3em; margin-top: 4px; font-family: var(--font-heading); font-weight: 500; font-size: 1.22rem; line-height: 1.3; color: var(--text-main); }
.tl-text p + p { margin-top: 4px; }
.tl-text.is-in p { animation: tl-text-in .5s var(--ease-settle) both; }
.tl-text.is-in p + p { animation-delay: .25s; }
@keyframes tl-text-in { from { opacity: 0; transform: translateY(8px); } }
.tl-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 12px; }
.tl-dots { display: flex; gap: 6px; list-style: none; margin: 0; padding: 0; }
.tl-dots li { width: 9px; height: 9px; border-radius: 999px; background: var(--bg-panel-2); transition: transform .3s var(--ease-spring); }
.tl-dots li[data-s="done"] { background: var(--mw-gold-lip); }
.tl-dots li[data-s="now"] { background: var(--mw-gold-fill); transform: scale(1.35); }
.tl-next { min-width: 54%; }

@media (min-width: 900px) {
  .screen.tale { flex-direction: row; gap: 28px; width: 100%; max-width: 1180px; margin: 0 auto; padding: 24px; }
  .tl-stage { border-radius: var(--radius-xl); border: 2px solid var(--pr-stage-rim); }
  .tl-skip { top: 16px; left: 16px; }
  .tl-banner { left: 20px; right: auto; max-width: 420px; bottom: 20px; }
  .tl-cap { width: 380px; display: flex; align-items: center; padding: 0; background: none; border: 0; }
  .tl-cap-in { width: 100%; }
  .tl-text { min-height: 7em; font-size: 1.7rem; line-height: 1.28; margin-top: 8px; }
  .tl-text p + p { margin-top: 10px; }
  .tl-foot { flex-direction: column; align-items: stretch; gap: 18px; margin-top: 24px; }
  .tl-dots { justify-content: flex-start; }
  .tl-next { min-width: 0; width: 100%; }
}
@media (prefers-reduced-motion: reduce) {
  .tale *, .tale *::before, .tale *::after { animation: none !important; transition: none !important; }
  .tl-sap circle, .tl-sap-l, .tl-sap-t { opacity: 1; }
}

/* the first-open offer (a sheet over home) */
.offer { text-align: center; }
.offer-q { display: block; width: 84px; margin: 0 auto 6px; }
.offer-q svg { display: block; width: 100%; height: auto; }
.offer h2 { font-size: 1.6rem; margin: 2px 0 6px; }
.offer p:last-child { font-weight: 600; color: var(--text-soft); }
`;
