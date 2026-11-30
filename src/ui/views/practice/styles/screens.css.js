// Generated from the approved Q-94 prototype CSS (screens.css). Plain CSS text; no backticks inside.
export default String.raw`
/* Screen layouts. Phone first (390 wide); wide layouts from 900px. Tokens only. */

/* ---------- mascot concept sheet ---------- */
.concept-main { display: grid; gap: 20px; padding-bottom: 48px; }
.lineup { height: 300px; min-width: 0; overflow: hidden; border-radius: var(--radius-xl); }
.lineup-row { position: absolute; inset: auto 0 14px 0; display: flex; justify-content: center; align-items: flex-end; gap: clamp(4px, 3vw, 44px); padding: 0 8px; }
.lu { margin: 0; width: clamp(74px, 21vw, 150px); min-width: 0; flex: 0 1 auto; text-align: center; }
.lu svg { display: block; width: 100%; height: auto; overflow: visible; }
.lu.jugnu { width: clamp(52px, 14vw, 100px); }
.lu.patang { width: clamp(56px, 15vw, 108px); }
.lu.jugnu svg { margin-bottom: 30px; } .lu.patang svg { margin-bottom: 44px; }
.lu figcaption { margin-top: 2px; font-family: var(--font-heading); font-weight: 600; font-size: .95rem; color: var(--pr-on-sky); line-height: 1.1; min-height: 2.2em; }
.lu figcaption small { display: block; font-family: var(--font-family); font-weight: 700; font-size: .7rem; color: var(--pr-on-sky-soft); }
.cands { display: grid; gap: 20px; }
.cand { padding: 18px 16px 16px; }
.cand.is-chosen { border-color: var(--pr-combo-rim); box-shadow: var(--lip) var(--pr-combo-rim); }
.cand header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.cand header > div { flex: 1; min-width: 0; }
.cand h2 { font-size: 1.6rem; }
.cand-n { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 13px; background: var(--bg-panel); font-family: var(--font-heading); font-weight: 600; font-size: 1.2rem; flex: none; }
.cand-lines { margin-top: 12px; color: var(--text-soft); font-weight: 600; }
.cand-story { margin-top: 8px; color: var(--text-muted); font-weight: 700; font-size: .9rem; }
.poses { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; margin-top: 14px; }
.pose { margin: 0; padding: 14px 8px 8px; border-radius: var(--radius-md); background: var(--bg-panel); text-align: center; overflow: hidden; }
.pose-art { width: min(100%, 150px); margin: 0 auto; }
.pose-art svg { display: block; width: 100%; height: auto; overflow: visible; }
.pose figcaption { margin-top: 6px; font-family: var(--font-ui); font-weight: 500; font-size: .87rem; color: var(--text-soft); }
.why { display: grid; gap: 16px; padding: 18px 16px; }
.why-art { display: grid; justify-items: center; gap: 14px; padding: 16px 8px; border-radius: var(--radius-md); background: var(--bg-panel); }
#live-chai { width: 190px; }
.why-acts { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
.why-text h2 { font-size: 1.6rem; margin: 2px 0 10px; }
.why-text ul { margin: 0; padding: 0; list-style: none; display: grid; gap: 10px; }
.why-text li { padding-left: 16px; position: relative; color: var(--text-soft); }
.why-text li::before { content: ''; position: absolute; left: 0; top: .55em; width: 8px; height: 8px; border-radius: 50%; background: var(--chai-fur); }
.why-text li b { color: var(--text-main); }
.small { font-size: .87rem; margin-top: 12px; }
@media (min-width: 900px) {
  .lineup { height: 360px; }
  .cands { grid-template-columns: repeat(3, 1fr); }
  .why { grid-template-columns: 360px 1fr; padding: 24px; gap: 28px; align-items: center; }
  #live-chai { width: 230px; }
}

/* ---------- shared: rise-in stagger ---------- */
.rise > * { animation: rise .5s var(--ease-settle) both; }
.rise > *:nth-child(2) { animation-delay: .06s; } .rise > *:nth-child(3) { animation-delay: .12s; }
.rise > *:nth-child(4) { animation-delay: .18s; } .rise > *:nth-child(5) { animation-delay: .24s; } .rise > *:nth-child(6) { animation-delay: .3s; }
@keyframes rise { from { opacity: 0; transform: translateY(14px); } }

/* ---------- day chain ---------- */
.chain { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
.day { display: grid; justify-items: center; gap: 4px; }
.day-t { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; background: var(--bg-panel); border: 2px solid transparent; color: var(--text-muted); }
.day-t .flask { width: 15px; }
.day[data-s="done"] .day-t { background: var(--pr-ember-bg); border-color: var(--pr-ember-rim); box-shadow: var(--lip) var(--pr-ember-rim); color: var(--pr-flame-out); }
.day[data-s="flask"] .day-t { background: var(--info-bg); border-color: var(--border-color); }
.day[data-s="today"] .day-t { background: var(--bg-surface); border: 2px dashed var(--primary-color); animation: today-pulse 1.8s ease-in-out var(--idle-n, 3); }
.day-l { font-family: var(--font-ui); font-size: .72rem; font-weight: 500; color: var(--text-muted); }
.day[data-today] .day-l { color: var(--primary-color); font-weight: 600; }
.day.just-done .day-t { animation: lamp-pop .6s var(--ease-spring); }
@keyframes today-pulse { 50% { transform: scale(1.1); } }

/* ---------- home ---------- */
.appbar { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-bottom: 2px solid var(--border-color); }
.appbar-sp { flex: 1; }
.logo-tile { width: 44px; height: 44px; border-radius: 13px; background: var(--logo-tile); border: 2px solid var(--logo-tile-ring); overflow: hidden; display: block; flex: none; }
.logo-tile svg { display: block; width: 120%; margin: 4px 0 0 -10%; }
.avatar { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; background: var(--primary-color); color: var(--on-primary); font-family: var(--font-heading); font-weight: 600; box-shadow: 0 0 0 3px var(--bg-surface), 0 0 0 5px var(--border-color); margin-left: 6px; }
.home-grid { padding-top: 6px; padding-bottom: 40px; }
.hello { font-size: 1.7rem; margin: 16px 2px 12px; }
.pcard { overflow: hidden; border-radius: var(--radius-xl); animation: rise .5s var(--ease-settle) both; }
.pcard-scene { height: 232px; }
.pcard-head { position: absolute; left: 16px; top: 14px; right: 110px; }
.pcard-head .kicker { color: var(--pr-on-sky-soft); }
.pcard-head h2 { font-size: 1.7rem; margin-top: 2px; }
.pcard-day { position: absolute; right: 12px; top: 12px; display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; font-family: var(--font-heading); font-weight: 600; font-size: .95rem; }
.pcard-ground { position: absolute; left: 0; right: 0; bottom: 0; height: 150px; }
.pcard-fire { position: absolute; left: 5%; bottom: 8px; }
.pcard-chai { position: absolute; left: 21%; bottom: 6px; width: 112px; }
.pcard-lamps { position: absolute; right: 4%; bottom: 10px; left: 56%; display: flex; justify-content: space-between; align-items: flex-end; }
.pcard-lamps .lamp:nth-child(n+4) { scale: .86; transform-origin: bottom; } .pcard-lamps .lamp:nth-child(n+6) { scale: .74; }
.pcard-body { padding: 16px 16px 18px; }
.pcard-body h3 { font-size: 1.4rem; margin-top: 16px; }
.pcard-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; margin: 6px 0 16px; color: var(--text-soft); font-weight: 700; font-size: .92rem; }
.pcard-cta .btn.is-gold { animation: nudge 2.6s ease-in-out 1.2s var(--idle-n, 3); }
@keyframes nudge { 0%, 86%, 100% { transform: translateY(0); } 90% { transform: translateY(-4px); } 94% { transform: translateY(1px); } }
.pcard-note { display: flex; align-items: center; gap: 8px; margin-top: 16px; font-size: .86rem; font-weight: 600; color: var(--text-muted); }
.note-flask .flask { width: 18px; }
.home-side { display: grid; gap: 12px; margin-top: 16px; }
.home-side > * { animation: rise .5s var(--ease-settle) both; }
.home-side > *:nth-child(1) { animation-delay: .1s; } .home-side > *:nth-child(2) { animation-delay: .16s; } .home-side > *:nth-child(3) { animation-delay: .22s; } .home-side > *:nth-child(4) { animation-delay: .28s; }
.tile { display: flex; align-items: center; gap: 14px; padding: 14px; color: inherit; text-decoration: none; transition: transform var(--motion-fast), box-shadow var(--motion-fast); }
a.tile:active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
.tile-t { display: grid; gap: 3px; flex: 1; min-width: 0; }
.tile-t b { font-family: var(--font-heading); font-weight: 600; font-size: 1.12rem; line-height: 1.2; }
.tile-t small { color: var(--text-muted); font-weight: 700; font-size: .82rem; }
.tile-t .bar { height: 10px; margin: 3px 0 1px; }
.lvring { position: relative; display: grid; place-items: center; width: 58px; height: 58px; border-radius: 50%; flex: none; background: conic-gradient(var(--mw-gold-fill) calc(var(--v) * 360deg), var(--bg-panel-2) 0); }
.lvring::before { content: ''; position: absolute; inset: 7px; border-radius: 50%; background: var(--bg-surface); }
.lvring b { position: relative; font-family: var(--font-heading); font-weight: 600; font-size: 1.35rem; }
.tile-ico { display: grid; place-items: center; width: 58px; height: 58px; border-radius: 18px; background: var(--primary-light); color: var(--primary-color); flex: none; }
.tile-ico.is-plain { background: var(--bg-panel); color: var(--text-muted); }
.pips { display: flex; gap: 4px; margin: 4px 0 2px; }
.pips i { flex: 1; height: 9px; border-radius: 5px; background: var(--bg-panel-2); }
.pips i.on { background: var(--mw-gold-fill); box-shadow: inset 0 -3px 0 var(--mw-gold-lip); }
.pips i.part { background: linear-gradient(90deg, var(--mw-gold-fill) 50%, var(--bg-panel-2) 50%); }
.tile-badges { display: flex; flex: none; }
.tile-badges span { width: 46px; margin-left: -12px; } .tile-badges span:first-child { margin-left: 0; }
.tile-badges svg { display: block; width: 100%; height: auto; }
.t-lesson { box-shadow: none; opacity: .8; }
.concept-link { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 10px; font-family: var(--font-ui); font-weight: 500; font-size: .95rem; text-decoration: none; color: var(--primary-color); }
@media (min-width: 900px) {
  .home-grid { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 32px; align-items: start; padding-top: 14px; }
  .home-side { margin-top: 74px; gap: 14px; }
  .hello { font-size: 2.1rem; }
  .pcard-scene { height: 316px; }
  .pcard-head { left: 24px; top: 20px; } .pcard-head h2 { font-size: 2.2rem; }
  .pcard-ground { height: 220px; }
  .pcard-chai { width: 168px; left: 20%; } .pcard-fire { --fire-w: 92px !important; left: 6%; }
  .pcard-lamps { --lamp-w: 34px !important; left: 52%; right: 6%; bottom: 14px; }
  .pcard-body { padding: 22px 24px 24px; }
  .chain { max-width: 440px; }
}

/* ---------- trail map ---------- */
[hidden] { display: none !important; }
.screen.map { height: var(--pv-h, 100dvh); overflow: hidden; }
.map-layout { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.map-scroll { flex: 1; min-height: 0; overflow-y: auto; background: var(--pr-hill-lo); overscroll-behavior: contain; }
.map-canvas { position: relative; width: 100%; max-width: 560px; margin: 0 auto; aspect-ratio: 390 / 1560; background: linear-gradient(180deg, var(--pr-sky-top) 0%, var(--pr-sky-mid) 15%, var(--pr-sky-low) 29%, var(--pr-rock) 29.500%); }
.map-art { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.trail-walked { animation: fade 1s var(--ease-settle) both; }
.stop { position: absolute; translate: -50% -50%; display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border-radius: 50%; border: 3px solid var(--pr-trail-edge); background: var(--pr-trail-ahead); color: var(--text-muted); z-index: 2; }
.stop.is-camp { width: 42px; height: 42px; border-radius: 15px; }
.stop[data-s="done"] { background: var(--pr-lamp-lit); border-color: var(--pr-lamp-lit-rim); color: var(--bdg-ink); box-shadow: 0 3px 0 var(--pr-lamp-lit-rim), 0 0 0 7px var(--pr-lamp-glow-soft); }
.stop[data-s="today"] { background: var(--bg-surface); border-color: var(--primary-color); color: var(--primary-color); box-shadow: 0 3px 0 var(--primary-hover); }
.stop[data-s="today"]::after { content: ''; position: absolute; inset: -9px; border-radius: 50%; border: 3px solid var(--primary-color); animation: ring 1.6s ease-out var(--idle-n, 3) both; }
@keyframes ring { from { transform: scale(.7); opacity: .9; } to { transform: scale(1.25); opacity: 0; } }
.stop.is-start { width: 28px; height: 28px; background: var(--pr-trail); color: var(--pr-wood); }
.camp { position: absolute; translate: -50% -62%; display: grid; justify-items: center; gap: 2px; pointer-events: none; z-index: 1; }
.camp-art svg { display: block; width: 58px; height: auto; overflow: visible; }
.camp.is-station .camp-art svg { width: 84px; }
.camp:not(.is-reached) .camp-art { opacity: .7; }
.camp-name { padding: 1px 9px; border-radius: 999px; background: var(--pr-sky-panel); border: 2px solid var(--pr-sky-panel-rim); color: var(--pr-on-sky); font-family: var(--font-ui); font-weight: 600; font-size: .76rem; white-space: nowrap; }
.zone { position: absolute; translate: -50% -50%; text-align: center; font-family: var(--font-heading); font-weight: 600; font-size: 1.05rem; line-height: 1.1; color: var(--pr-on-sky); pointer-events: none; }
.zone small { display: block; font-family: var(--font-ui); font-size: .66rem; letter-spacing: .1em; text-transform: uppercase; opacity: .75; }
.zone.is-ahead { opacity: .55; }
.map-chai { position: absolute; width: 66px; translate: -50% -98%; margin-top: -10px; pointer-events: none; z-index: 4; animation: bob 2.8s ease-in-out var(--idle-n, 3); }
.map-quill { position: absolute; width: 40px; translate: -50% -78%; pointer-events: none; z-index: 1; }
.map-quill svg { display: block; width: 100%; height: auto; }
@keyframes bob { 50% { transform: translateY(-4px); } }
.today-flag { position: absolute; translate: -50% -52px; padding: 2px 11px; border-radius: 10px; background: var(--primary-color); color: var(--on-primary); font-family: var(--font-ui); font-weight: 600; font-size: .82rem; box-shadow: 0 3px 0 var(--primary-hover); z-index: 3; animation: bob 1.6s ease-in-out var(--idle-n, 3); pointer-events: none; }
.today-flag::after { content: ''; position: absolute; left: 50%; bottom: -5px; width: 10px; height: 10px; translate: -50% 0; rotate: 45deg; background: var(--primary-color); }
/* Beside the stop when above it would cover a camp label, a part name, Chai or the next stop
   (map.js placeTodayFlag measures and picks the clearest side). */
.today-flag[data-side="right"] { translate: 30px -50%; }
.today-flag[data-side="left"] { translate: calc(-100% - 30px) -50%; }
.today-flag[data-side="right"]::after { left: -4px; top: 50%; bottom: auto; translate: 0 -50%; }
.today-flag[data-side="left"]::after { left: auto; right: -4px; top: 50%; bottom: auto; translate: 0 -50%; }
.fog { position: absolute; translate: calc(-50% + var(--fog-dx, 0px)) calc(-50% + var(--fog-dy, 0px)); width: 150px; height: 56px; pointer-events: none; z-index: 3; }
.fog i { position: absolute; height: 34px; animation: fog 7s ease-in-out 1 alternate both;
  background:
    radial-gradient(closest-side, var(--pr-fog) 50%, transparent) 0% 70% / 38% 90% no-repeat,
    radial-gradient(closest-side, var(--pr-fog) 50%, transparent) 40% 20% / 44% 110% no-repeat,
    radial-gradient(closest-side, var(--pr-fog) 50%, transparent) 100% 60% / 40% 95% no-repeat; }
.fog i:nth-child(1) { left: -6px; right: 26px; top: 0; } .fog i:nth-child(2) { left: 30px; right: -6px; top: 20px; animation-delay: -3s; }
.fog b { position: absolute; left: 50%; top: 100%; translate: -50% 4px; display: inline-flex; align-items: center; gap: 4px; padding: 1px 9px; border-radius: 999px; background: var(--pr-sky-panel); border: 2px solid var(--pr-sky-panel-rim); box-shadow: 0 3px 0 var(--pr-fog-lip); color: var(--pr-on-sky); font-family: var(--font-ui); font-weight: 600; font-size: .74rem; white-space: nowrap; }
.fog[data-side="above"] b { top: auto; bottom: 100%; translate: -50% -4px; }
.fog[data-side="right"] b { left: 100%; top: 50%; translate: 2px -50%; }
.fog[data-side="left"] b { left: auto; right: 100%; top: 50%; translate: -2px -50%; }
@keyframes fog { to { transform: translateX(14px); } }
.stop-tip { position: absolute; left: 7%; right: 7%; translate: 0 -128%; z-index: 6; font-weight: 700; }
.stop-tip::after { display: none; }
.map-side { flex: none; padding: 10px 12px 12px; background: var(--bg-base); border-top: 2px solid var(--border-color); }
.story { padding: 12px; }
.story-row { display: flex; align-items: flex-start; gap: 12px; }
.story-chai { width: 64px; flex: none; margin-top: -4px; }
.story-row .bubble { flex: 1; min-width: 0; }
.bubble .kicker { margin-bottom: 2px; }
.note-btn { display: flex; align-items: center; gap: 10px; width: 100%; margin-top: 10px; padding: 7px 12px; border-radius: 14px; border: 2px dashed var(--border-hover); background: var(--bg-panel); text-align: left; }
.note-btn > span:nth-child(2) { flex: 1; display: grid; }
.note-btn b { font-family: var(--font-heading); font-weight: 600; } .note-btn small { color: var(--text-muted); font-weight: 700; font-size: .8rem; }
.note-q { width: 30px; flex: none; } .note-q svg { display: block; width: 100%; height: auto; }
.story-next { margin: 10px 2px 12px; font-size: .92rem; font-weight: 600; color: var(--text-soft); }
.story-next b { color: var(--text-main); }
.story-more { display: flex; justify-content: center; gap: 8px; margin-top: 12px; }
.only-wide { display: none; }
.side-card { padding: 18px; }
.side-h, .sheet-h { font-size: 1.15rem; margin: 2px 0 10px; }
.sheet-h { font-size: 1.5rem; }
.story-p { margin-top: 8px; color: var(--text-soft); font-weight: 600; }
.rule { border: 0; border-top: 2px solid var(--border-color); margin: 16px 0; }
.sheet-end { margin-top: 18px; }
.chl { margin-top: 12px; }
.chl-h { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 5px; }
.chl-h b { font-family: var(--font-heading); font-weight: 600; } .chl-h span { color: var(--text-muted); font-weight: 700; font-size: .84rem; }
.chl-bar { display: flex; gap: 2px; height: 14px; border-radius: 7px; overflow: hidden; }
.chl-bar i, .chl-key i { background: var(--bg-panel-2); }
.chl-bar i.b, .chl-key i.b { background: var(--pr-lamp-lit); } .chl-bar i.g, .chl-key i.g { background: var(--pr-lamp-half); } .chl-bar i.d, .chl-key i.d { background: var(--pr-ember); }
.chl-key { list-style: none; margin: 14px 0 0; padding: 0; display: grid; gap: 5px; font-size: .82rem; font-weight: 600; color: var(--text-muted); }
.chl-key i { display: inline-block; width: 11px; height: 11px; border-radius: 50%; margin-right: 8px; }
.postcard { position: relative; padding: 18px; border-radius: 16px; background: var(--pr-shelf-back); border: 2px dashed var(--pr-shelf-lip); }
.postcard-q { float: right; width: 72px; margin: -6px -4px 4px 10px; } .postcard-q svg { display: block; width: 100%; height: auto; }
.postcard-t { margin-top: 8px; font-family: var(--font-heading); font-weight: 500; font-size: 1.25rem; line-height: 1.35; }
@media (min-width: 900px) {
  .map-layout { display: grid; grid-template-columns: minmax(380px, 500px) minmax(0, 1fr); gap: 28px; width: 100%; max-width: 1120px; margin: 0 auto; padding: 4px 24px 24px; }
  .map-scroll { border-radius: var(--radius-xl); border: 2px solid var(--border-color); box-shadow: var(--lip) var(--lip-color); }
  .map-side { overflow-y: auto; display: grid; gap: 14px; align-content: start; padding: 0 4px 6px 0; border: 0; background: none; }
  .story { padding: 22px; } .story-chai { width: 118px; } .story-row .bubble { font-size: 1.1rem; padding: 14px 18px; margin-top: 14px; }
  .story-next { font-size: 1rem; margin: 16px 2px; }
  .story-more { display: none; } .only-wide { display: block; }
}
@media (max-width: 480px) { .topbar .lvchip { display: none; } }

/* ---------- the run ---------- */
.screen.run { height: var(--pv-h, 100dvh); overflow: hidden; }
.run-top { display: flex; align-items: center; gap: 12px; padding: 8px 12px; min-height: 60px; }
.run-prog { flex: 1; min-width: 0; display: grid; line-height: 1.2; }
.run-prog b { font-family: var(--font-heading); font-weight: 600; font-size: 1.08rem; }
.run-prog span { color: var(--text-muted); font-weight: 700; font-size: .8rem; }
.run-prog b, .run-prog span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.run-top .combo { flex: none; white-space: nowrap; }
.combo.bump { animation: bump .45s var(--ease-spring); }
@keyframes bump { 0% { transform: scale(.7); } 60% { transform: scale(1.14); } 100% { transform: scale(1); } }
.run-layout { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.stage { flex: none; height: 176px; }
.stage-row { position: absolute; left: 112px; right: 8px; bottom: 14px; display: grid; grid-template-columns: repeat(var(--n), 1fr); align-items: end; justify-items: center; --lamp-w: 27px; }
.slot { position: relative; display: grid; justify-items: center; }
.stage-chai { position: absolute; left: 6px; bottom: -2px; width: 102px; z-index: 2; }
.stage-bubble { position: absolute; top: 10px; right: 10px; max-width: 62%; padding: 7px 12px; font-size: .88rem; z-index: 3; }
.stage-bubble::after { display: none; }
.mote { position: absolute; left: -9px; top: -9px; width: 18px; height: 18px; border-radius: 50%; background: radial-gradient(circle, var(--pr-lamp-hot) 0 30%, var(--pr-lamp-lit) 31% 55%, var(--pr-lamp-glow) 56% 100%); z-index: 5; pointer-events: none; will-change: transform; }
.xpfloat { position: absolute; bottom: 104%; left: 50%; translate: -50% 0; padding: 0 8px; border-radius: 999px; background: var(--pr-combo-bg); border: 2px solid var(--pr-combo-rim); color: var(--pr-combo-ink); font-family: var(--font-heading); font-weight: 600; font-size: .8rem; white-space: nowrap; pointer-events: none; z-index: 4; animation: xp-rise 1.25s ease-out both; }
@keyframes xp-rise { 0% { opacity: 0; transform: translateY(10px) scale(.8); } 18% { opacity: 1; transform: translateY(0) scale(1.06); } 78% { opacity: 1; transform: translateY(-14px); } 100% { opacity: 0; transform: translateY(-28px); } }
.qpane { flex: 1; min-height: 0; display: flex; flex-direction: column; }
.qscroll { flex: 1; min-height: 0; overflow-y: auto; padding: 12px 12px 10px; }
.qcard { padding: 16px; }
.qcard.slide-in { animation: q-in .38s var(--ease-settle) both; }
@keyframes q-in { from { opacity: 0; transform: translateX(28px); } }
.q-meta { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
.stem { font-family: var(--font-family); font-weight: 700; font-size: 1.12rem; line-height: 1.4; }
.opts { display: grid; gap: 10px; margin-top: 16px; }
.opt { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 12px; width: 100%; min-height: 56px; padding: 10px 12px; text-align: left; border-radius: 16px; border: 2px solid var(--border-color); background: var(--bg-surface); color: var(--text-main); box-shadow: var(--press-1) var(--lip-color); font-weight: 600; font-size: 1rem; line-height: 1.32; transition: transform var(--motion-fast), box-shadow var(--motion-fast), background-color .2s, border-color .2s, opacity .16s; }
.opt:active:not(:disabled) { transform: translateY(var(--press-travel-sm)); box-shadow: 0 1px 0 var(--lip-color); }
.key { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 9px; background: var(--opt-key-bg); color: var(--opt-key-ink); font-family: var(--font-heading); font-weight: 600; transition: background-color .2s, color .2s; }
.opt[aria-checked="true"] { border-color: var(--primary-color); background: var(--primary-light); box-shadow: var(--press-1) var(--primary-color); }
.opt[aria-checked="true"] .key { background: var(--primary-color); color: var(--on-primary); }
.opt.is-right { border-color: var(--mw-ok-fill); background: var(--success-bg); box-shadow: var(--press-1) var(--mw-ok-lip); animation: right-pop .5s var(--ease-spring); }
.opt.is-right .key { background: var(--mw-ok-fill); color: var(--mw-on-fill); }
.opt-mark { color: var(--success-text); display: grid; }
.opt.is-mine { border-color: var(--pr-ember-rim); background: var(--pr-ember-bg); box-shadow: var(--press-1) var(--pr-ember-rim); animation: soft-nudge .5s ease-in-out; }
.opt.is-mine .key { background: var(--pr-ember); color: var(--mw-on-fill); }
.yours { font-family: var(--font-ui); font-size: .68rem; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; color: var(--pr-ember-ink); white-space: nowrap; }
.is-folded { opacity: 0; }
@keyframes right-pop { 0% { transform: scale(1); } 40% { transform: scale(1.035); } 100% { transform: scale(1); } }
@keyframes soft-nudge { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-5px); } 60% { transform: translateX(4px); } }
.num { display: grid; justify-items: center; gap: 14px; margin-top: 16px; }
.num-field { display: flex; align-items: center; justify-content: center; gap: 4px; min-width: 230px; min-height: 66px; padding: 6px 20px; border-radius: 18px; border: 2px solid var(--primary-color); background: var(--bg-surface); box-shadow: inset 0 4px 0 var(--bg-panel); font-family: var(--font-heading); font-weight: 600; font-size: 2.1rem; line-height: 1; }
.num-caret { width: 3px; height: 1.1em; border-radius: 2px; background: var(--primary-color); animation: caret 1.1s steps(2, jump-none) infinite; }
@keyframes caret { to { opacity: 0; } }
.num-unit { margin-left: 8px; font-size: 1.15rem; color: var(--text-muted); align-self: flex-end; padding-bottom: 10px; }
.num-field.is-right { border-color: var(--mw-ok-fill); background: var(--success-bg); box-shadow: none; }
.num-field.is-mine { border-color: var(--pr-ember-rim); background: var(--pr-ember-bg); box-shadow: none; }
.is-told .num-caret { display: none; }
.pad { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; width: min(100%, 300px); transition: opacity .16s; }
.padkey { display: grid; place-items: center; min-height: 50px; border-radius: 14px; border: 2px solid var(--border-color); background: var(--bg-surface); color: var(--text-main); box-shadow: var(--press-1) var(--lip-color); font-family: var(--font-heading); font-weight: 500; font-size: 1.35rem; transition: transform var(--motion-fast), box-shadow var(--motion-fast); }
.padkey:active { transform: translateY(var(--press-travel-sm)); box-shadow: 0 1px 0 var(--lip-color); }
.actionbar { padding: 10px 12px 16px; border-top: 2px solid var(--border-color); background: var(--bg-base); }
.fb { display: grid; gap: 8px; padding: 14px 14px 16px; border-top: 3px solid var(--mw-ok-fill); background: var(--success-bg); }
.fb.up { animation: sheet-up .36s var(--ease-overshoot) both; }
.fb[data-kind="wrong"], .fb[data-kind="later"] { background: var(--pr-ember-bg); border-top-color: var(--pr-ember-rim); }
.fb-h { display: flex; align-items: center; gap: 10px; }
.fb-h b { font-family: var(--font-heading); font-weight: 600; font-size: 1.3rem; color: var(--success-text); }
.fb[data-kind="wrong"] .fb-h b, .fb[data-kind="later"] .fb-h b { color: var(--pr-ember-ink); }
.fb-ico { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: var(--mw-ok-fill); color: var(--mw-on-fill); flex: none; --lamp-w: 17px; }
.fb[data-kind="wrong"] .fb-ico, .fb[data-kind="later"] .fb-ico { background: var(--bg-surface); border: 2px solid var(--pr-ember-rim); }
.xpchip { margin-left: auto; }
.fb-a { font-weight: 700; }
.fb-x { font-weight: 600; font-size: .96rem; line-height: 1.42; color: var(--text-main); }
.fb-n { font-weight: 700; font-size: .84rem; color: var(--text-muted); }
.fb .btn { margin-top: 6px; }
.second-card { text-align: center; padding: 26px 18px; }
.second-lamps { display: flex; justify-content: center; gap: 12px; margin-bottom: 14px; }
.second-p { margin-top: 10px; color: var(--text-muted); font-weight: 700; }
@media (min-width: 900px) {
  .run-top { width: 100%; max-width: 1120px; margin: 0 auto; padding: 12px 24px; }
  .run-layout { display: grid; grid-template-columns: minmax(0, 45fr) minmax(0, 55fr); gap: 28px; width: 100%; max-width: 1120px; margin: 0 auto; padding: 4px 24px 24px; }
  .stage { height: auto; border-radius: var(--radius-xl); border: 2px solid var(--pr-stage-rim); }
  .stage-row { --lamp-w: 44px; left: 22px; right: 22px; bottom: 7%; }
  .stage-chai { width: min(250px, 58%); left: 50%; translate: -50% 0; bottom: 23%; }
  .stage-bubble { top: 22px; left: 50%; right: auto; translate: -50% 0; width: max-content; max-width: calc(100% - 44px); padding: 12px 18px; font-size: 1.12rem; text-align: center; }
  .xpfloat { font-size: 1rem; }
  .qscroll { flex: 0 1 auto; padding: 0 4px 10px 0; }
  .qcard { padding: 26px; } .stem { font-size: 1.3rem; } .opt { font-size: 1.06rem; min-height: 60px; }
  .actionbar { padding: 12px 4px 0 0; border: 0; background: none; }
  .fb { margin: 8px 4px 0 0; padding: 18px 20px 20px; border: 2px solid var(--mw-ok-fill); border-radius: var(--radius-lg); }
  .fb[data-kind="wrong"], .fb[data-kind="later"] { border-color: var(--pr-ember-rim); }
}

/* ---------- run end ---------- */
.end-scene { height: 276px; }
.end-title { position: absolute; left: 16px; top: 14px; right: 70px; color: var(--pr-on-sky); z-index: 2; }
.end-title .kicker { color: var(--pr-on-sky-soft); }
.end-title h1 { font-size: 1.8rem; margin-top: 2px; }
.end-fire { display: none; position: absolute; }
.end-chai { position: absolute; left: 50%; translate: -50% 0; bottom: 2px; width: 128px; z-index: 2; }
.end-lamps { position: absolute; left: 4px; right: 4px; bottom: 12px; display: grid; grid-template-columns: repeat(3, 1fr) 124px repeat(3, 1fr); justify-items: center; align-items: end; }
.end-lamps .lamp:nth-child(4) { grid-column: 5; }
.end-body { display: grid; gap: 12px; width: 100%; max-width: 600px; margin: 0 auto; padding: 16px 12px 24px; }
.end-say::after { left: 50%; top: -9px; bottom: auto; translate: -50% 0; rotate: 225deg; }
.stats { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 8px; }
.xp-note { margin-top: 8px; font-size: .84rem; font-weight: 700; color: var(--text-muted); }
.stat { display: grid; gap: 2px; padding: 12px 6px; text-align: center; animation: rise .5s var(--ease-settle) both; }
.stat:nth-child(2) { animation-delay: .08s; } .stat:nth-child(3) { animation-delay: .16s; }
.stat b { font-family: var(--font-heading); font-weight: 600; font-size: 1.9rem; line-height: 1; }
.stat b small { font-size: .95rem; color: var(--text-muted); font-weight: 500; }
.stat > span { font-size: .78rem; font-weight: 700; color: var(--text-muted); line-height: 1.2; }
.xprow { padding: 14px 16px; }
.xp-h { display: flex; align-items: center; gap: 10px; margin-bottom: 10px; }
.xp-h b { font-family: var(--font-heading); font-weight: 600; font-size: 1.5rem; }
.xp-star { display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; background: var(--pr-combo-bg); border: 2px solid var(--pr-combo-rim); color: var(--mw-gold-lip); }
.lvup { margin-left: auto; animation: bump .5s var(--ease-spring); }
.xp-l { display: flex; justify-content: space-between; gap: 8px; margin-top: 7px; font-size: .82rem; font-weight: 700; color: var(--text-muted); }
.streakrow { display: grid; gap: 12px; padding: 14px 16px; color: inherit; text-decoration: none; }
.sr-h { display: flex; align-items: center; gap: 12px; }
.sr-h > div { flex: 1; display: grid; }
.sr-h b { font-family: var(--font-heading); font-weight: 600; font-size: 1.3rem; line-height: 1.1; }
.sr-h span { color: var(--text-muted); font-weight: 700; font-size: .85rem; }
.mix summary { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 14px 16px; cursor: pointer; list-style: none; }
.mix summary::-webkit-details-marker { display: none; }
.mix summary b { font-family: var(--font-heading); font-weight: 600; font-size: 1.1rem; }
.mix summary span { color: var(--text-muted); font-weight: 700; font-size: .85rem; }
.mix ul { list-style: none; margin: 0; padding: 0 16px 14px; display: grid; gap: 12px; }
.mix li { padding-top: 12px; border-top: 2px solid var(--border-color); }
.mix-q { font-weight: 700; font-size: .95rem; line-height: 1.38; }
.mix-a { display: flex; align-items: flex-start; gap: 6px; margin: 5px 0 9px; font-weight: 700; color: var(--success-text); }
.mix-a .ico { margin-top: 3px; }
.allbright { display: flex; align-items: center; justify-content: center; gap: 8px; font-weight: 700; color: var(--accent-amber); }
.end-cta { position: sticky; bottom: 0; padding: 10px 0 6px; background: linear-gradient(180deg, transparent, var(--bg-base) 34%); }
@media (min-width: 900px) {
  .end-layout { display: grid; grid-template-columns: minmax(0, 45fr) minmax(0, 55fr); gap: 28px; align-items: start; width: 100%; max-width: 1120px; margin: 0 auto; padding: 24px; }
  .end-scene { position: sticky; top: 24px; height: calc(var(--pv-h, 100dvh) - 48px); min-height: 520px; border-radius: var(--radius-xl); border: 2px solid var(--pr-stage-rim); }
  .end-title { left: 28px; top: 26px; } .end-title h1 { font-size: 2.4rem; }
  .end-chai { width: min(250px, 58%); bottom: 23%; }
  .end-lamps { left: 22px; right: 22px; bottom: 7%; grid-template-columns: repeat(3, 1fr) 0 repeat(3, 1fr); --lamp-w: 44px !important; }
  .end-body { max-width: none; padding: 4px 0 0 0; gap: 14px; }
  .end-say { font-size: 1.1rem; padding: 14px 18px; } .end-say::after { left: -9px; top: 26px; translate: none; rotate: 135deg; }
  .stat b { font-size: 2.3rem; } .stat > span { font-size: .86rem; }
}

/* ---------- badge earned ---------- */
.badge-s { min-height: var(--pv-h, 100dvh); align-items: center; justify-content: center; padding: 72px 20px 24px; text-align: center; color: var(--pr-on-sky); }
.badge-s > .landscape { top: auto; bottom: 0; height: 46%; }
.badge-s .ls-clouds { display: none; }
.badge-main { position: relative; z-index: 1; display: grid; justify-items: center; }
.badge-wrap { position: relative; width: min(60vw, 240px); aspect-ratio: 120 / 136; margin-bottom: 18px; }
.rays { position: absolute; inset: -55%; border-radius: 50%; background: repeating-conic-gradient(var(--pr-lamp-glow) 0deg 9deg, transparent 9deg 30deg); -webkit-mask: radial-gradient(circle, var(--bdg-ink) 22%, transparent 66%); mask: radial-gradient(circle, var(--bdg-ink) 22%, transparent 66%); animation: spin 36s linear .25 both; }
@keyframes spin { to { transform: rotate(360deg); } }
.badge-big { position: relative; animation: badge-in 1s var(--ease-spring) .15s both; }
.badge-big svg { display: block; width: 100%; height: auto; animation: bob 3.2s ease-in-out 1.2s var(--idle-n, 3); }
@keyframes badge-in { 0% { opacity: 0; transform: scale(.2) rotate(-30deg); } 60% { opacity: 1; } 100% { transform: scale(1) rotate(0deg); } }
.badge-k { color: var(--pr-on-sky-soft); }
.badge-name { font-size: 2.4rem; margin: 4px 0 8px; animation: rise .5s var(--ease-settle) .5s both; }
.badge-text { max-width: 30ch; font-weight: 700; font-size: 1.05rem; animation: rise .5s var(--ease-settle) .62s both; }
.badge-foot { position: relative; z-index: 1; display: flex; align-items: center; gap: 12px; width: min(100%, 420px); margin-top: 26px; text-align: left; }
.badge-chai { width: 100px; flex: none; }
.badge-say { flex: 1; }
.badge-cta { position: relative; z-index: 1; width: min(100%, 420px); margin-top: 20px; }
@media (min-width: 900px) { .badge-wrap { width: 250px; } .badge-name { font-size: 3rem; } }

/* ---------- streak ---------- */
.streak-grid { display: grid; gap: 14px; padding-bottom: 40px; }
.streak-col { display: grid; gap: 14px; }
.fire-hero { height: 330px; border-radius: var(--radius-xl); }
.fh-num { position: absolute; left: 18px; top: 14px; color: var(--pr-on-sky); z-index: 2; }
.fh-num b { display: block; font-family: var(--font-heading); font-weight: 600; font-size: 4.6rem; line-height: .95; }
.fh-num span { font-weight: 800; }
.fh-fire { position: absolute; left: 46%; translate: -50% 0; bottom: 62px; }
.fh-chai { position: absolute; right: 5%; bottom: 58px; width: 108px; }
.fh-line { position: absolute; left: 12px; right: 12px; bottom: 10px; padding: 7px 12px; font-weight: 700; font-size: .92rem; text-align: center; z-index: 2; }
.sp { padding: 16px; }
.sp-h { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin-bottom: 12px; }
.sp-h h2 { font-size: 1.15rem; } .sp-h span { font-weight: 700; font-size: .85rem; }
.flask-row { display: flex; align-items: center; gap: 14px; }
.flask-row p { font-size: .9rem; font-weight: 600; color: var(--text-soft); }
.flask-slots { display: flex; gap: 8px; flex: none; }
.flask-slot { padding: 6px 8px; border-radius: 14px; background: var(--bg-panel); border: 2px dashed var(--border-hover); }
.flask-slot.is-full { border-style: solid; border-color: var(--pr-ember-rim); background: var(--pr-ember-bg); box-shadow: var(--lip) var(--pr-ember-rim); }
.flask-next { margin-top: 14px; } .flask-next .bar { height: 10px; }
.flask-next small { display: block; margin-top: 6px; color: var(--text-muted); font-weight: 700; font-size: .82rem; }
.cal-h, .cal { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; }
.cal-h { margin-bottom: 6px; } .cal-h li { text-align: center; font-family: var(--font-ui); font-size: .72rem; font-weight: 500; color: var(--text-muted); }
.cal-d span { display: grid; place-items: center; width: 100%; max-width: 42px; aspect-ratio: 1; margin: 0 auto; border-radius: 12px; border: 2px solid transparent; background: var(--bg-panel); color: var(--text-muted); font-family: var(--font-ui); font-weight: 500; font-size: .85rem; }
.cal-d .flask { width: 13px; }
.cal-d[data-s="done"] span { background: var(--pr-ember-bg); border-color: var(--pr-ember-rim); color: var(--pr-flame-out); }
.cal-d[data-s="flask"] span { background: var(--info-bg); }
.cal-d[data-s="none"] span, .cal-d[data-s="future"] span { background: none; color: var(--border-hover); }
.cal-d[data-s="today"] span { background: var(--bg-surface); border: 2px dashed var(--primary-color); color: var(--primary-color); }
.cal-d[data-today][data-s="done"] span { box-shadow: 0 0 0 3px var(--bg-surface), 0 0 0 5px var(--primary-color); }
.cal-key { list-style: none; display: flex; flex-wrap: wrap; gap: 6px 16px; margin: 14px 0 0; padding: 0; font-size: .8rem; font-weight: 700; color: var(--text-muted); }
.cal-key li { display: flex; align-items: center; gap: 6px; }
.cal-key i { display: grid; place-items: center; width: 22px; height: 22px; border-radius: 7px; background: var(--bg-panel); }
.cal-key .k-done { background: var(--pr-ember-bg); color: var(--pr-flame-out); } .cal-key .k-flask { background: var(--info-bg); } .cal-key .flask { width: 9px; }
.miles { display: flex; align-items: center; }
.mile { display: grid; justify-items: center; gap: 4px; }
.mile i { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; background: var(--bg-panel); border: 2px solid var(--border-color); color: var(--pr-flame-out); }
.mile b { font-family: var(--font-ui); font-weight: 600; font-size: .82rem; color: var(--text-muted); }
.mile.is-on i { background: var(--pr-ember-bg); border-color: var(--pr-ember-rim); box-shadow: var(--lip) var(--pr-ember-rim); }
.mile.is-next i { border: 2px dashed var(--primary-color); background: var(--bg-surface); }
.mile-gap { flex: 1; height: 4px; margin: 0 4px 22px; border-radius: 2px; background: var(--bg-panel-2); }
@media (min-width: 900px) {
  .streak-grid { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 28px; align-items: start; }
  .fire-hero { position: sticky; top: 16px; height: min(660px, calc(var(--pv-h, 100dvh) - 110px)); }
  .fh-num { left: 28px; top: 22px; } .fh-num b { font-size: 6.4rem; } .fh-num span { font-size: 1.2rem; }
  .fh-fire { --fire-w: 230px !important; bottom: 90px; left: 42%; } .fh-chai { width: 176px; bottom: 84px; right: 6%; }
  .fh-line { left: 22px; right: 22px; bottom: 20px; font-size: 1.05rem; padding: 10px 14px; }
}

/* ---------- badge cabinet ---------- */
.cab-main { display: grid; gap: 16px; padding-bottom: 40px; }
.cab-head { display: flex; align-items: center; gap: 14px; padding: 14px 16px; }
.cab-chai { width: 74px; flex: none; }
.cab-head > div { flex: 1; min-width: 0; }
.cab-head h2 { font-size: 1.35rem; } .cab-head p { margin: 4px 0 10px; font-size: .88rem; font-weight: 600; color: var(--text-soft); }
.shelves { display: grid; grid-template-columns: repeat(3, 1fr); row-gap: 14px; padding: 14px 10px 18px; border-radius: var(--radius-xl); border: 2px solid var(--pr-shelf-lip); background: var(--pr-shelf-back); }
.bdg { display: grid; justify-items: center; align-content: start; gap: 3px; padding: 6px 4px 22px; border: 0; background: none; color: var(--text-main); box-shadow: inset 0 -10px 0 var(--pr-shelf), 0 4px 0 var(--pr-shelf-lip); animation: rise .45s var(--ease-settle) both; }
.bdg:nth-child(3n+2) { animation-delay: .05s; } .bdg:nth-child(3n) { animation-delay: .1s; }
/* D56: the shelves are one paint island; under the page turn the turn is the entrance. */
.shelves { contain: layout paint; }
.cabinet.under-turn, .cabinet.under-turn .bdg { animation: none; }
.bdg-art { width: 82%; max-width: 108px; transition: transform var(--motion-base) var(--ease-spring); }
.bdg-art svg { display: block; width: 100%; height: auto; }
.bdg:hover .bdg-art { transform: translateY(-4px) rotate(-3deg); } .bdg:active .bdg-art { transform: scale(.94); }
.bdg-name { font-family: var(--font-heading); font-weight: 600; font-size: .9rem; line-height: 1.15; text-align: center; }
.bdg-sub { font-size: .72rem; font-weight: 700; color: var(--text-muted); }
.bdg.is-locked .bdg-name { color: var(--pr-locked-ink); }
.bdg-prog { width: 58%; height: 6px; margin-top: 2px; border-radius: 3px; background: var(--bg-panel-2); overflow: hidden; }
.bdg-prog i { display: block; height: 100%; background: var(--primary-color); transform-origin: left; transform: scaleX(var(--v)); }
.bdg.is-new .bdg-art { animation: bob 2s ease-in-out var(--idle-n, 3); } .bdg.is-new .bdg-sub { color: var(--accent-amber); }
.bdg-sheet { text-align: center; }
.bdg-sheet-art { width: 170px; margin: 0 auto 6px; animation: badge-in .7s var(--ease-spring) both; will-change: transform, opacity; } .bdg-sheet-art svg { display: block; width: 100%; height: auto; }
.bdg-sheet h2 { font-size: 1.7rem; margin-top: 2px; }
.bdg-sheet-t { margin: 8px 0 14px; font-weight: 700; color: var(--text-soft); }
@media (prefers-reduced-motion: reduce) { .bdg, .bdg-art, .bdg-sheet-art { animation: none !important; } .bdg:hover .bdg-art { transform: none; } }
@media (min-width: 700px) { .shelves { grid-template-columns: repeat(4, 1fr); padding: 18px 16px 22px; } .bdg-name { font-size: 1rem; } }
@media (min-width: 1000px) { .shelves { grid-template-columns: repeat(6, 1fr); row-gap: 22px; } .cab-main { gap: 22px; } }

/* ---------- tablet portrait: a taller stage ---------- */
@media (min-width: 600px) and (max-width: 899px) {
  .stage { height: 250px; }
  .stage-chai { width: 148px; left: 14px; }
  .stage-row { left: 176px; right: 16px; bottom: 20px; --lamp-w: 38px; }
  .stage-bubble { font-size: 1rem; padding: 10px 14px; top: 14px; right: 16px; }
  .qscroll { padding: 16px max(16px, calc(50% - 340px)) 10px; }
  .actionbar, .fb { padding-left: max(16px, calc(50% - 340px)); padding-right: max(16px, calc(50% - 340px)); }
  .pcard-scene { height: 290px; } .pcard-chai { width: 150px; } .pcard-ground { height: 200px; }
  .end-scene { height: 340px; } .end-chai { width: 170px; }
}
`;
