import { css } from 'lit';

/**
 * Styles for the live parts of <landing-view> (the real slide, the arcade
 * cabinet, the maths field) and the sections in landingMore.js. Same rules
 * as landingStyles.js: --landing-* tokens only; ambient loops only under
 * [data-live]; reveals through .rv; nothing moves under reduced motion.
 */
export const landingStylesMore = css`
  /* ---- stop 2: the real slide ------------------------------------------- */
  .screen.live { background: var(--landing-floe); }
  .screen.live .real {
    position: absolute; left: 0; top: 0; border: 0; display: block; background: transparent;
    width: 820px; height: 615px; transform-origin: 0 0; transform: scale(var(--k, 0.6));
    opacity: 0; pointer-events: none; transition: opacity 120ms;
  }
  .screen.live .real.on { opacity: 1; pointer-events: auto; }
  .device.turning { animation: turn 450ms cubic-bezier(0.45, 0, 0.3, 1); }
  @keyframes turn { 0% { transform: none; } 50% { transform: rotateY(90deg) scale(0.96); } 100% { transform: none; } }
  .read-ctl { display: flex; justify-content: center; margin-top: 22px; }
  .pill-btn {
    display: inline-flex; align-items: center; gap: 8px; cursor: pointer;
    font: inherit; font-weight: 900; font-size: 0.95rem; padding: 10px 18px; border-radius: 999px;
    color: var(--landing-sky-top); background: var(--landing-explorer); border: 0;
    box-shadow: 0 4px 0 color-mix(in srgb, var(--landing-explorer) 55%, var(--landing-sky-top));
    transition: transform 80ms;
  }
  .pill-btn svg { width: 18px; height: 18px; }
  .pill-btn:active { transform: translateY(4px); box-shadow: none; }
  .lookswitch { display: inline-flex; padding: 5px; gap: 4px; border-radius: 999px; background: var(--landing-night-panel); border: 1.5px solid var(--landing-night-edge); }
  .lookswitch button {
    font: inherit; font-weight: 900; font-size: 0.92rem; cursor: pointer; padding: 8px 18px; border-radius: 999px; border: 0;
    color: var(--landing-on-night-soft); background: none;
  }
  .lookswitch button[aria-checked='true'] { color: var(--landing-sky-top); background: var(--landing-floe); box-shadow: 0 3px 0 var(--landing-floe-shade); }
  .lookswitch button:nth-child(2)[aria-checked='true'] { color: var(--landing-on-cta); background: var(--landing-dawn-2); box-shadow: 0 3px 0 var(--landing-dawn-1); }

  /* ---- stop 3: one big cabinet, the marquees are the tabs ---------------- */
  .arcade { width: min(820px, 100%); margin-top: 18px; display: flex; flex-direction: column; align-items: center; }
  .marquees { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; width: min(640px, 100%); position: relative; z-index: 2; }
  .mq {
    position: relative; cursor: pointer; font: inherit; text-align: center; color: inherit;
    padding: 16px 14px 12px; border-radius: 22px 22px 8px 8px; background: var(--landing-sky-top);
    border: 4px solid var(--cab); box-shadow: 0 6px 0 color-mix(in srgb, var(--cab) 55%, var(--landing-sky-top));
    transform: translateY(10px); opacity: 0.7; transition: transform 250ms var(--ease-spring), opacity 200ms;
  }
  .mq.catch { --cab: var(--landing-planet-b); }
  .mq.judge { --cab: var(--landing-aurora-3); }
  .mq[aria-selected='true'] { transform: none; opacity: 1; }
  .mq:hover { opacity: 1; }
  .mq b { display: block; font-family: var(--lv-display); font-weight: 700; font-size: clamp(1.15rem, 2.4vw, 1.5rem); line-height: 1.1; color: var(--landing-display-grad-1); }
  .mq small { display: block; margin-top: 3px; font-weight: 900; font-size: 0.7rem; letter-spacing: 0.14em; text-transform: uppercase; color: var(--landing-on-night-soft); }
  .mq .bulbs { opacity: 0.35; }
  .mq[aria-selected='true'] .bulbs { opacity: 0.9; }
  [data-live] .in .mq[aria-selected='true'] .bulbs { animation: chase 400ms steps(2) 0s 18; }
  .cab-big {
    --cab: var(--landing-planet-b);
    position: relative; width: 100%; margin-top: -4px; padding: 18px 46px 16px; box-sizing: border-box;
    border-radius: 22px 22px 30px 30px; background: var(--cab);
    box-shadow: inset 0 -12px 0 color-mix(in srgb, var(--cab) 60%, var(--landing-sky-top)), 0 50px 70px -40px var(--landing-sky-top), 0 0 110px -30px var(--landing-glow);
    transition: background 300ms;
  }
  .cab-big.judge { --cab: var(--landing-aurora-3); }
  .cab-side { position: absolute; top: 24px; bottom: 60px; width: 22px; border-radius: 12px; background: repeating-linear-gradient(180deg, color-mix(in srgb, var(--cab) 55%, var(--landing-sky-top)) 0 14px, transparent 14px 26px); opacity: 0.8; }
  .cab-side.l { left: 12px; }
  .cab-side.r { right: 12px; }
  .cab-live {
    position: relative; border-radius: 18px; overflow: hidden;
    /* the game's 680x520 canvas plus its one-line caption: no jump while a game swaps.
       The ratio is a floor, not a fixed size: a spacer shares the grid cell with the
       game, so a narrow screen where the caption wraps grows the box instead of
       clipping the Play button. */
    display: grid; grid-template-columns: minmax(0, 1fr); min-height: 300px; --cab-ar: 680 / 580;
    background: var(--landing-sky-top); border: 5px solid var(--landing-sky-top);
    box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--landing-on-night) 12%, transparent);
  }
  .cab-live::before { content: ''; grid-area: 1 / 1; aspect-ratio: var(--cab-ar); }
  .cab-mount { grid-area: 1 / 1; min-width: 0; }
  /* App tokens re-pointed at the night palette, so the mounted block and the
     maths field below sit in the sky instead of on app paper. */
  .cab-mount, .maths-try {
    --bg-base: var(--landing-sky-top);
    --bg-surface: color-mix(in srgb, var(--landing-sky-mid) 55%, var(--landing-sky-top));
    --bg-panel: color-mix(in srgb, var(--landing-sky-mid) 70%, var(--landing-sky-top));
    --bg-panel-2: var(--landing-sky-mid);
    --border-color: var(--landing-night-edge);
    --border-hover: color-mix(in srgb, var(--landing-on-night) 40%, transparent);
    --lip-color: var(--landing-sky-top);
    --text-main: var(--landing-on-night);
    --text-soft: var(--landing-on-night-soft);
    --text-muted: var(--landing-on-night-soft);
    --primary-color: var(--landing-explorer);
    --primary-hover: color-mix(in srgb, var(--landing-explorer) 60%, var(--landing-sky-top));
    --primary-light: color-mix(in srgb, var(--landing-explorer) 20%, transparent);
    --primary-text: var(--landing-explorer);
    --on-primary: var(--landing-sky-top);
    color: var(--landing-on-night);
  }
  .cab-wait { position: absolute; inset: 0; display: grid; place-items: center; align-content: center; gap: 10px; font-weight: 800; color: var(--landing-on-night-soft); }
  .cab-big .deck { margin-top: 12px; }
  .cab-big .deck span { text-transform: none; letter-spacing: 0; font-size: 0.9rem; }
  .cab-note a { color: var(--landing-display-grad-1); font-weight: 800; display: inline-flex; align-items: center; gap: 6px; }
  .cab-note a svg { width: 16px; height: 16px; }

  /* ---- stop 5: your turn ---------------------------------------------- */
  .maths-try { margin: 26px 0 0; width: 100%; max-width: 520px; }
  .guide-link { display: inline-flex; align-items: center; gap: 8px; margin-top: 4px; font-weight: 800; color: var(--landing-explorer); }
  .guide-link svg { width: 18px; height: 18px; }

  /* ---- footer: the night again -------------------------------------------------- */
  .foot {
    position: relative; isolation: isolate; overflow: hidden; color: var(--landing-on-night);
    background: linear-gradient(180deg, var(--landing-sky-low), var(--landing-sky-mid) 30%, var(--landing-sky-top) 80%);
    padding: clamp(80px, 10vw, 140px) 0 36px;
  }
  .foot::before { content: ''; position: absolute; left: 0; right: 0; top: -1px; height: 40px; z-index: 1; background: var(--landing-paper); clip-path: polygon(0 0, 100% 0, 100% 40%, 92% 75%, 84% 45%, 74% 80%, 64% 50%, 54% 85%, 44% 48%, 34% 78%, 24% 42%, 14% 74%, 6% 46%, 0 70%); }
  .foot-sky { position: absolute; inset: 0; z-index: -1; }
  .foot-sky svg { width: 100%; height: 100%; display: block; }
  .foot .tw g { animation: twinkle 3.6s ease-in-out infinite; animation-play-state: paused; transform-box: fill-box; transform-origin: center; }
  .foot[data-live] .tw g { animation-play-state: running; }
  /* The group itself also takes .tw's twinkle (landingStyles.js): gated the
     same way, or it ran off-screen for the life of the page (Q-56). */
  .foot .tw { animation-play-state: paused; }
  .foot[data-live] .tw { animation-play-state: running; }
  .foot .spk { fill: var(--landing-star); }
  .foot-main { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: clamp(24px, 5vw, 70px); align-items: center; }
  .foot-quill { position: relative; display: flex; flex-direction: column; align-items: center; }
  .foot-quill quill-mascot { --quill-size: clamp(120px, 14vw, 180px); margin-bottom: -14px; position: relative; z-index: 1; }
  .foot-floe { width: clamp(160px, 18vw, 230px); height: 30px; border-radius: 14px 14px 40px 40px; background: var(--landing-floe); box-shadow: inset 0 -9px 0 var(--landing-floe-shade), 0 18px 40px -10px var(--landing-sky-top); }
  .foot-copy h2 { font-size: clamp(2.2rem, 6vw, 4.4rem); }
  .foot-copy .actions { margin-top: 28px; justify-content: flex-start; }
  .foot-base { margin-top: clamp(60px, 8vw, 100px); padding-top: 24px; border-top: 1.5px solid var(--landing-night-edge); display: flex; flex-direction: column; gap: 10px; }
  .foot-base nav { display: flex; flex-wrap: wrap; gap: 6px 20px; margin-bottom: 6px; }
  .foot-base nav a { display: inline-flex; align-items: center; gap: 6px; color: var(--landing-on-night); font-weight: 800; text-decoration: none; }
  .foot-base nav a:hover { text-decoration: underline; text-underline-offset: 4px; }
  .foot-base nav svg { width: 17px; height: 17px; }
  .foot-base .fine { margin: 0; font-size: 0.86rem; line-height: 1.55; color: var(--landing-on-night-soft); max-width: 60em; text-align: left; }
  .foot-base .fine a { color: var(--landing-on-night); }

  /* ---- responsive ------------------------------------------------------------- */
  @media (max-width: 560px) {
    .cab-big { padding: 10px 8px 12px; border-radius: 16px 16px 22px 22px; }
    .cab-side { display: none; }
    .cab-live { border-width: 3px; border-radius: 12px; min-height: 220px; --cab-ar: 680 / 610; }
    .mq { padding: 12px 8px 10px; }
    .foot-main { grid-template-columns: minmax(0, 1fr); justify-items: center; text-align: center; }
    .foot-copy .actions { justify-content: center; }
  }
  @media (prefers-reduced-motion: reduce) {
    .device.turning { animation: none; }
    [data-live] .in .mq .bulbs { animation: none; }
  }
`;
