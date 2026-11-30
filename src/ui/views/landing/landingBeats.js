import { html, css, svg } from 'lit';
import { iconArrowRight, iconBolt, iconCheck, iconClose, iconCompass, iconGuide, iconNib } from '../../icons/uiIcons.js';
import { SHOWCASE_BUNDLE } from '../../../core/ShowcaseService.js';
import '../../components/QuillLoader.js';
import '../../first/LessonFragment.js';

/**
 * The tour beats added in the landing revamp (2026-11-29): live lesson
 * fragments on the star route, the confidence demo, the Focus demo and the
 * trust close. Every live beat mounts a real item through <lesson-fragment>
 * (mountPlugin pipeline), and only once its stage is near the viewport: the
 * view keeps v._near (ids seen by its IntersectionObserver), v._cards
 * (showcase/landing.json by id) and v._items (loaded item JSON by id).
 * Motion is transform and opacity only and stops under reduced motion.
 */

export const ORG_URL = 'https://coauthor-ed.github.io/';
const t = (x) => (x && typeof x === 'object' ? x.en ?? '' : x ?? '');

/* ---- live stage --------------------------------------------------------- */

const LAMPS = [[26, 50], [86, 30], [150, 46], [214, 26], [274, 42]];

/** Five lamps on the trail: two lit already, the third is this question. */
function lampTrail(lit) {
  return svg`<svg class="lamps ${lit ? 'won' : ''}" viewBox="0 0 300 76" aria-hidden="true">
    <path class="lamp-path" d="M6 62C40 52 60 36 86 40S128 58 150 56 190 34 214 36 252 52 294 46"></path>
    ${LAMPS.map(([x, y], i) => svg`<g class="lamp ${i < 2 ? 'on' : i === 2 ? 'now' : ''}" transform="translate(${x} ${y})">
      <circle class="halo" r="15"></circle>
      <path class="lpost" d="M0 6V22"></path>
      <path class="glass" d="M-6 -8H6L4 6H-4Z"></path>
      <path class="cap" d="M-8 -8H8L0 -14Z"></path>
    </g>`)}
  </svg>`;
}

/** The framed live fragment for one landing.json card. */
export function liveStage(v, id) {
  const card = v._cards?.[id];
  if (!card) return '';
  const data = v._near.has(id) ? v._items[id] : null;
  const done = v._fragDone[id];
  const busy = v._busy === id;
  return html`
    <div class="stage rv ${done ? 'done' : ''}" data-frag=${id} style="--i:4">
      <div class="stage-top">
        <span class="live"><i aria-hidden="true"></i>Live</span>
        <span class="st-from">A real piece of a lesson. ${t(card.tag)}.</span>
      </div>
      ${card.frame ? html`
        <div class="st-frame">
          ${lampTrail(done?.correct)}
          <p><b>${t(card.title)}: ${t(card.frame.title)}.</b> ${t(card.frame.text)}</p>
        </div>` : ''}
      ${data ? html`
        <lesson-fragment class="maths-try frag" .data=${data} .bundleId=${SHOWCASE_BUNDLE}
          @fragment-done=${(e) => v._onFragDone(id, e.detail)}>
          <div class="st-end" slot="end">
            <p>This came from the lesson <b>${t(card.continue?.title)}</b>.</p>
            <button class="cta" ?disabled=${busy} @click=${() => v._continue(id)}>
              ${busy ? 'Opening the lesson...' : html`Continue in this lesson ${iconArrowRight}`}
            </button>
            ${v._goFail === id ? html`<p class="st-fail" role="alert">The lesson did not open. Check your internet and try again.</p>` : ''}
          </div>
        </lesson-fragment>` : html`
        <div class="st-wait"><quill-loader size="64" label="Getting a real question..."></quill-loader></div>`}
    </div>`;
}

/** A route stop whose art is a live stage. Skipped when its card is hidden. */
export function stopLive(v, o) {
  if (!v._cards?.[o.id]) return '';
  return html`
    <article class="stop live-stop tall-stop ${o.flip ? 'flip' : ''}" data-rv>
      <span class="node" aria-hidden="true"></span>
      <div class="copy">
        <span class="num rv" aria-hidden="true">${o.num}</span>
        <span class="tag rv" style="--i:1">${o.icon} ${o.tag}</span>
        <h3 class="display rv" style="--i:2">${o.head} <span class="key">${o.key}</span></h3>
        <p class="lede rv" style="--i:3">${o.lede}</p>
        ${o.points ? html`<ul class="pts rv" style="--i:4">${o.points.map((p) => html`<li><span aria-hidden="true">${iconCheck}</span>${p}</li>`)}</ul>` : ''}
      </div>
      <div class="art">${liveStage(v, o.id)}</div>
    </article>`;
}

/* ---- 02: how sure are you? ---------------------------------------------- */

// The stake names match the engine (src/core/metacog/stakes.js).
const STAKES = [
  ['pebble', 'A guess', 7],
  ['stone', 'I think so', 10],
  ['boulder', 'I am sure', 13],
];
const FALL = [
  ['heavy', 'A', 'The heavy stone lands first'],
  ['light', 'B', 'The light stone lands first'],
  ['same', 'C', 'They land at the same time'],
];
const WHY = 'With no air to slow them, all things fall at the same rate.';

function sureSays(stake, pick) {
  if (!stake) return ['happy', 'First tell me how sure you are. Then answer.'];
  if (!pick) return ['happy', 'Good. Now pick your answer.'];
  const right = pick === 'same';
  const sure = stake !== 'pebble';
  if (right && sure) return ['heart', 'Right, and you knew it. ' + WHY];
  if (right) return ['heart', 'Right! You knew more than you thought. ' + WHY];
  if (sure) return ['surprised', ''];
  return ['happy', 'Not this time: they land together. You called it a guess, so you judged yourself well. ' + WHY];
}

export function stopSure(v) {
  const [face, say] = sureSays(v._stake, v._surePick);
  const surprise = v._surePick && v._surePick !== 'same' && v._stake !== 'pebble';
  return html`
    <article class="stop flip" data-rv>
      <span class="node" aria-hidden="true"></span>
      <div class="copy">
        <span class="num rv" aria-hidden="true">02</span>
        <span class="tag rv" style="--i:1">${iconBolt} Know what you know</span>
        <h3 class="display rv" style="--i:2">How sure are you? <span class="key">Say it first.</span></h3>
        <p class="lede rv" style="--i:3">In a lesson you say how sure you are before you answer. Sure and wrong is a <b>surprise</b>. Surprises are where you learn the most, so CoAuthor keeps them and asks you again later.</p>
      </div>
      <div class="art">
        <div class="quiz sure rv" style="--i:4">
          <p class="q-ask" id="lv-sure">A heavy stone and a light stone fall from the same height. There is no air. Which lands first?</p>
          <div class="stakes" role="group" aria-label="How sure are you?">
            ${STAKES.map(([k, label, r]) => html`
              <button class="stake ${v._stake === k ? 'on' : ''}" aria-pressed=${v._stake === k ? 'true' : 'false'} ?disabled=${!!v._surePick} @click=${() => { v._stake = k; }}>
                <svg viewBox="-16 -16 32 32" aria-hidden="true"><path d="M${-r} ${r * 0.5}C${-r} ${-r * 0.5} ${-r * 0.3} ${-r} ${r * 0.3} ${-r * 0.9}S${r} ${-r * 0.1} ${r} ${r * 0.5}Z"></path></svg>
                <span>${label}</span>
              </button>`)}
          </div>
          <ul class="opts" role="list" aria-labelledby="lv-sure">
            ${FALL.map(([k, letter, text]) => {
              const state = v._surePick === k ? (k === 'same' ? 'right' : 'wrong') : '';
              return html`<li><button class="opt ${state}" ?disabled=${!v._stake || !!v._surePick} @click=${() => { v._surePick = k; }}>
                <span class="k" aria-hidden="true">${letter}</span><span>${text}</span>
                <span class="mark" aria-hidden="true">${state === 'right' ? iconCheck : state === 'wrong' ? iconClose : ''}</span>
              </button></li>`;
            })}
          </ul>
          ${surprise ? html`
            <div class="surprise" role="status">
              <quill-mascot size="mini" .idle=${false} expression="surprised"></quill-mascot>
              <div><b>Surprise!</b> You were sure, and they land together. ${WHY} In a lesson, this card goes into your surprise jar and comes back later.</div>
            </div>` : html`
            <div class="q-say" aria-live="polite">
              <quill-mascot size="mini" .idle=${false} .expression=${face}></quill-mascot>
              <p class="${v._surePick === 'same' ? 'yes' : ''}">${say}</p>
            </div>`}
          ${v._surePick ? html`<button class="again" @click=${() => { v._stake = null; v._surePick = null; }}>Try it again</button>` : ''}
        </div>
      </div>
    </article>`;
}

/* ---- 08: Focus demo ------------------------------------------------------ */

const FOCUS_LINES = ['A flame eats wax and air.', 'A seed eats nothing for months.', 'So why is the seed the one that is alive?'];

export function focusDemo() {
  return html`
    <div class="focus-demo" role="img" aria-label="Focus mode: one sentence is bright at a time and the rest wait in the dark.">
      <span class="fd-tag">${iconGuide} Focus mode</span>
      ${FOCUS_LINES.map((l, i) => html`<p style="--n:${i}">${l}</p>`)}
    </div>`;
}

/* ---- trust close --------------------------------------------------------- */

const TRUST = [
  ['Free', 'Every lesson and every game. There is no paid level.'],
  ['No ads', 'Nothing is sold to you while you learn.'],
  ['No account', 'No sign-up, no email, no password. Open it and start.'],
  ['Works offline', 'Lesson pages you have opened are saved on this device. They open again without internet.'],
  ['Private', 'Your answers and your progress stay on your device.'],
];

export function trustClose(v) {
  return html`
    <section class="paper trust-sec" id="promise" data-sec aria-labelledby="lv-trust">
      <div class="wrap">
        <header class="trust-head" data-rv>
          <span class="kicker rv">${iconNib} Our promise</span>
          <h2 id="lv-trust" class="poster rv" style="--i:1">Free. Private. <span class="key">Yours.</span></h2>
          <p class="lede rv" style="--i:2">CoAuthor is made by parents and teachers. It is open source, so anyone can check these five promises.</p>
        </header>
        <ul class="trust" data-rv>
          ${TRUST.map(([h, p], i) => html`
            <li class="vow rv" style="--i:${i};--r:${[-1.6, 1.2, -0.8, 1.6, -1.1][i]}deg">
              <span class="vtick" aria-hidden="true">${iconCheck}</span>
              <h3>${h}</h3>
              <p>${p}</p>
            </li>`)}
        </ul>
      </div>
    </section>`;
}

/* ---- styles -------------------------------------------------------------- */

export const beatStyles = css`
  /* The whole tour keeps text at 14 px or more and taps at 44 px or more. */
  .tag, .kicker, .fine, .cab-note, .drag-hint, .guide-link { font-size: max(0.875rem, 14px); }
  .free-pill, .pt-label, .replay { font-size: max(0.875rem, 14px); }
  .board .who { font-size: 14px; font-weight: 800; letter-spacing: 0.01em; text-transform: none; line-height: 1.15; }
  .mq small, .marquee small, .d-hint b, .marks b, .msg .who, .deck { font-size: 14px; letter-spacing: 0.06em; }
  .foot-base .fine { font-size: max(0.875rem, 14px); }
  .icon-btn { min-width: 44px; min-height: 44px; }
  .cta.small, .replay { min-height: 44px; }
  .guide-link { display: inline-flex; align-items: center; min-height: 44px; }
  .foot-base .fine a, .fine a { display: inline-block; padding: 12px 2px; margin: -12px 0; }

  /* Live stage: an ice panel with an aurora edge. */
  .live-stop { align-items: start; }
  .live-stop .art { display: block; }
  .stage {
    position: relative; width: 100%; min-width: 0; text-align: left;
    padding: 16px; border-radius: 24px; overflow: hidden;
    background: var(--landing-night-panel);
    border: 1.5px solid var(--landing-night-edge);
    box-shadow: 0 6px 0 color-mix(in srgb, var(--landing-sky-top) 80%, transparent), 0 28px 64px -28px var(--landing-glow);
  }
  .stage::before {
    content: ''; position: absolute; left: -50%; top: 0; width: 200%; height: 4px;
    background: linear-gradient(90deg, var(--landing-aurora-1), var(--landing-aurora-2), var(--landing-aurora-3), var(--landing-aurora-1), var(--landing-aurora-2));
    transform: translateX(-25%);
  }
  [data-live] .stage::before { animation: lvb-aurora 7s linear infinite; }
  @keyframes lvb-aurora { to { transform: translateX(25%); } }
  .stage-top { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin: 4px 0 14px; }
  .live {
    display: inline-flex; align-items: center; gap: 8px; padding: 4px 12px; border-radius: 999px;
    font-weight: 900; font-size: 14px; letter-spacing: 0.1em; text-transform: uppercase;
    color: var(--landing-sky-top); background: var(--landing-aurora-2);
  }
  .live i { width: 8px; height: 8px; border-radius: 50%; background: var(--landing-sky-top); }
  [data-live] .live i { animation: lvb-blink 1.6s ease-in-out infinite; }
  @keyframes lvb-blink { 50% { opacity: 0.25; transform: scale(0.7); } }
  .st-from { font-weight: 700; font-size: 14px; color: var(--landing-on-night-soft); }
  .st-wait { display: grid; place-items: center; min-height: 260px; }
  .maths-try.frag { margin: 0; max-width: none; width: 100%; display: block; min-height: 200px; font-size: 1rem; color: var(--landing-on-night); }
  /* The stage is night in both themes, so the app colours the fragment still
     inherits from the page are pointed at the sky palette too. Board and link
     ink in both themes; status, accent and series ink only in the light theme,
     where the app values are dark ink made for white paper. Scenes keep the
     theme of the page: a day picture in light, a night picture in dark. */
  .maths-try, .cab-mount {
    --primary-hover: color-mix(in srgb, var(--landing-explorer) 86%, var(--landing-sky-top));
    --mw-board-bg: color-mix(in srgb, var(--landing-sea-deep) 62%, var(--landing-sky-top));
    --mw-board-dot: color-mix(in srgb, var(--landing-on-night) 14%, transparent);
  }
  :host(:not([data-theme='dark'])) :is(.maths-try, .cab-mount) {
    --success-text: var(--landing-aurora-1);
    --success-bg: color-mix(in srgb, var(--landing-aurora-1) 16%, var(--landing-sky-top));
    --error-text: color-mix(in srgb, var(--landing-display-grad-3) 72%, var(--landing-on-night));
    --error-bg: color-mix(in srgb, var(--landing-display-grad-3) 17%, var(--landing-sky-top));
    --warn-text: var(--landing-dawn-3);
    --warn-bg: color-mix(in srgb, var(--landing-dawn-2) 18%, var(--landing-sky-top));
    --accent-amber: var(--landing-display-grad-1);
    --accent-blue: var(--landing-aurora-2);
    --accent-coral: var(--landing-dawn-1);
    --accent-teal: var(--landing-aurora-1);
    --accent-violet: var(--landing-aurora-3);
    --content-series-1: var(--landing-aurora-2);
    --content-series-2: var(--landing-dawn-2);
    --content-series-3: var(--landing-aurora-1);
    --content-series-4: color-mix(in srgb, var(--landing-display-grad-3) 80%, var(--landing-on-night));
    --content-series-5: var(--landing-aurora-3);
    --content-series-6: var(--landing-dawn-1);
  }
  .st-end {
    display: flex; flex-direction: column; align-items: flex-start; gap: 12px;
    padding: 16px; border-radius: 18px;
    background: color-mix(in srgb, var(--landing-aurora-2) 12%, var(--landing-sky-top));
    border: 1.5px dashed var(--landing-aurora-2);
    animation: lvb-pop 420ms cubic-bezier(0.2, 1.4, 0.4, 1) both;
  }
  .st-end p { margin: 0; font-weight: 700; line-height: 1.45; color: var(--landing-on-night); }
  .st-end .cta { min-height: 48px; }
  .st-end .st-fail { color: var(--landing-dawn-2); }
  @keyframes lvb-pop { from { opacity: 0; transform: translateY(14px) scale(0.96); } }

  .pts { margin: 4px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 10px; }
  .pts li { display: grid; grid-template-columns: 24px 1fr; gap: 10px; align-items: start; font-weight: 700; line-height: 1.45; color: var(--landing-on-night); }
  .pts li span { display: grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; color: var(--landing-sky-top); background: var(--landing-explorer); }
  .pts svg { width: 14px; height: 14px; }

  /* Practice frame: the lamp trail. */
  .st-frame { margin: 0 0 14px; padding: 12px 14px 14px; border-radius: 18px; background: color-mix(in srgb, var(--landing-sky-mid) 60%, var(--landing-sky-top)); }
  .st-frame p { margin: 6px 0 0; font-size: 0.95rem; line-height: 1.5; color: var(--landing-on-night); }
  .lamps { display: block; width: 100%; max-width: 340px; height: auto; overflow: visible; }
  .lamp-path { fill: none; stroke: var(--landing-night-edge); stroke-width: 3; stroke-dasharray: 2 9; stroke-linecap: round; }
  .lamp .lpost { stroke: var(--landing-on-night-soft); stroke-width: 3; stroke-linecap: round; }
  .lamp .cap { fill: var(--landing-on-night-soft); }
  .lamp .glass { fill: var(--landing-sky-mid); stroke: var(--landing-on-night-soft); stroke-width: 1.5; transition: fill 400ms; }
  .lamp .halo { fill: var(--landing-dawn-2); opacity: 0; transform: scale(0.4); transition: opacity 500ms, transform 500ms cubic-bezier(0.2, 1.5, 0.4, 1); }
  .lamp.on .glass, .won .lamp.now .glass { fill: var(--landing-dawn-2); }
  .lamp.on .halo, .won .lamp.now .halo { opacity: 0.28; transform: scale(1); }
  [data-live] .lamps:not(.won) .lamp.now .halo { animation: lvb-halo 1.8s ease-in-out infinite; }
  @keyframes lvb-halo { 50% { opacity: 0.22; transform: scale(0.9); } }

  /* 02: stakes and the surprise card. */
  .sure { margin-top: 0; }
  .stakes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .stake {
    display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px;
    min-height: 76px; padding: 8px 4px; border-radius: 16px; cursor: pointer;
    font: inherit; font-weight: 800; font-size: 14px; line-height: 1.2; color: var(--landing-on-night);
    background: color-mix(in srgb, var(--landing-sky-mid) 70%, var(--landing-sky-top));
    border: 2px solid var(--landing-night-edge);
    box-shadow: 0 4px 0 color-mix(in srgb, var(--landing-sky-top) 80%, transparent);
    transition: transform 80ms, border-color var(--motion-fast);
  }
  .stake svg { width: 34px; height: 34px; fill: var(--landing-on-night-soft); transition: fill var(--motion-fast), transform 300ms cubic-bezier(0.2, 1.6, 0.4, 1); }
  .stake:active:not([disabled]) { transform: translateY(4px); box-shadow: none; }
  .stake.on { border-color: var(--landing-dawn-2); }
  .stake.on svg { fill: var(--landing-dawn-2); transform: translateY(-3px) scale(1.12); }
  .stake[disabled]:not(.on) { opacity: 0.5; cursor: default; }
  .sure .opt[disabled]:not(.right):not(.wrong) { opacity: 0.55; cursor: default; }
  .surprise {
    display: grid; grid-template-columns: auto 1fr; gap: 12px; align-items: center;
    padding: 14px; border-radius: 18px; line-height: 1.5; font-weight: 700;
    color: var(--landing-on-night);
    background: color-mix(in srgb, var(--landing-dawn-2) 14%, var(--landing-sky-top));
    border: 2px dashed var(--landing-dawn-2);
    animation: lvb-surprise 620ms cubic-bezier(0.2, 1.5, 0.4, 1) both;
  }
  .surprise b { display: block; font-family: var(--lv-display); font-size: 1.3rem; color: var(--landing-dawn-2); }
  @keyframes lvb-surprise { from { opacity: 0; transform: scale(0.8) rotate(-4deg); } 60% { transform: scale(1.03) rotate(1deg); } }
  .again {
    align-self: flex-start; min-height: 44px; padding: 0 16px; border-radius: 999px; cursor: pointer;
    font: inherit; font-weight: 800; font-size: 14px; color: var(--landing-on-night);
    background: transparent; border: 2px solid var(--landing-night-edge);
  }

  /* 08: Focus demo. */
  .focus-demo {
    width: 100%; max-width: 560px; margin-top: 22px; padding: 18px 20px; border-radius: 20px; text-align: left;
    background: var(--landing-sky-top); border: 1.5px solid var(--landing-night-edge);
  }
  .fd-tag { display: inline-flex; align-items: center; gap: 8px; margin-bottom: 8px; font-weight: 900; font-size: 14px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--landing-aurora-2); }
  .fd-tag svg { width: 16px; height: 16px; }
  .focus-demo p { margin: 6px 0; font-family: var(--lv-display); font-weight: 600; font-size: 1.15rem; line-height: 1.35; color: var(--landing-on-night); opacity: 0.25; }
  [data-live] .focus-demo p { animation: lvb-focus 9s ease-in-out infinite; animation-delay: calc(var(--n) * 3s); }
  @keyframes lvb-focus { 0%, 36%, 100% { opacity: 0.25; } 5%, 30% { opacity: 1; } }

  /* Arcade screen = the game canvas only. The mounted block is pinned to the
     bottom of the screen, so its one-line caption (still read by a screen
     reader) is clipped above and no empty band sits over the game. */
  .cab-live, .cab-live:not(#x) { display: block; min-height: 0; aspect-ratio: 680 / 520; }
  .cab-live::before { content: none; }
  .cab-mount { position: absolute; left: 0; right: 0; bottom: -1.5rem; } /* the block ends with 1.5rem of its own bottom margin */

  /* Trust close, on paper. */
  .trust-sec { padding-bottom: clamp(64px, 9vw, 120px); }
  .trust-head { display: flex; flex-direction: column; align-items: flex-start; gap: 14px; max-width: 46rem; }
  .trust-head .lede { color: var(--landing-ink-soft); }
  .trust-head .poster { margin: 0; }
  .trust { margin: clamp(32px, 5vw, 56px) 0 0; padding: 0; list-style: none; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 18px; }
  .vow {
    position: relative; padding: 20px 16px 18px; border-radius: 16px; rotate: var(--r);
    background: var(--landing-paper-2); border: 2px solid var(--landing-ink);
    box-shadow: 0 5px 0 var(--landing-ink);
  }
  .vow .vtick { display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; color: var(--landing-paper); background: var(--landing-moss); margin-bottom: 10px; }
  .vow .vtick svg { width: 20px; height: 20px; }
  .vow h3 { margin: 0 0 6px; font-family: var(--lv-poster); font-weight: 400; font-size: clamp(1.35rem, 2.2vw, 1.7rem); line-height: 1.1; color: var(--landing-ink); }
  .vow p { margin: 0; font-weight: 700; font-size: 0.95rem; line-height: 1.45; color: var(--landing-ink-soft); }
  /* Footer: one action, then quiet links. */
  .foot-note { margin: 16px 0 0; font-weight: 800; color: var(--landing-on-night-soft); }
  .foot-base nav { gap: 4px 8px; margin: 0 -12px 6px; }
  .foot-base nav a { min-height: 44px; padding: 0 12px; gap: 8px; border-radius: 12px; color: var(--landing-on-night-soft); text-decoration: underline; text-decoration-color: var(--landing-night-edge); text-underline-offset: 4px; }
  .foot-base nav a:hover { color: var(--landing-on-night); text-decoration-color: currentColor; }

  /* Wide screens: a stop with a tall live stage starts at the top, and its
     words stay in view while the stage scrolls past. */
  @media (min-width: 961px) {
    .tall-stop { align-items: start; }
    .tall-stop > .node { top: 150px; }
  }
  /* Sticky needs a tall enough screen to hold the longest copy, and a route
     section that clips without becoming a scroll box. */
  @media (min-width: 961px) and (min-height: 780px) {
    .route-sec { overflow: clip; }
    .tall-stop > .copy { position: sticky; top: calc(var(--lv-bar-h) + 44px); }
  }
  /* A phone on its side: little height, so every pinned or full-screen part
     is fitted to the height, not the width. */
  @media (max-height: 520px) and (orientation: landscape) {
    .hero { min-height: max(520px, 100svh); }
    .hero-copy { padding: calc(var(--lv-bar-h) + 14px) 0 150px; gap: 10px; justify-content: flex-start; }
    /* The words leave before the signpost and Quill reach them. */
    .hero-copy { transform: translate3d(0, calc(var(--sy) * 0.12px), 0); opacity: clamp(0, calc(1 - var(--sy) / 150), 1); }
    .q-stand { --quill-size: 124px; }
    .mega { font-size: clamp(2.6rem, 17vh, 4.4rem); }
    .hero .lede { margin-top: 10px; }
    .dawn h2, .dawn .say-a .display { font-size: clamp(1.7rem, 9.5vh, 2.6rem) !important; }
    .dawn-copy { top: calc(var(--lv-bar-h) + 10px); }
    .say-a, .say-b { gap: 6px; }
    .dawn .lede { margin: 0; }
    .walker { bottom: 78px; }
    .walker quill-mascot { --quill-size: 84px; }
    .prints { bottom: 82px; }
    .shelf { height: 104px; }
    .sun, .rays { bottom: 84px; }
    .sun { width: 200px; margin-left: -100px; }
    .tear { height: 84px; }
    .stop.wide { grid-template-columns: minmax(0, 0.8fr) minmax(0, 1fr); column-gap: 28px; align-items: start; }
    .stop.wide .cab-note { grid-column: 1; grid-row: 2; margin-top: 0; }
    .stop.wide .arcade { grid-column: 2; grid-row: 1 / span 2; margin-top: 0; width: min(100%, calc((100svh - 150px) * 1.3077 + 60px)); justify-self: center; }
    .cab-big { padding: 10px 24px 10px; }
    .cab-side { width: 12px; left: 6px; }
    .cab-side.r { left: auto; right: 6px; }
    .cab-big .deck { margin-top: 6px; }
    .mq { padding: 8px 8px 6px; }
    .mq .bulbs { display: none; }
  }
  @media (max-width: 1100px) {
    .trust { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  }
  @media (max-width: 960px) {
    .stage { padding: 14px; }
  }
  @media (max-width: 560px) {
    .trust { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    .vow:last-child { grid-column: 1 / -1; }
    .stage { padding: 12px; border-radius: 20px; margin-left: -22px; width: calc(100% + 22px); }
    .stake { min-height: 72px; }
    .stop .mathcard, .desc-stop .sheet { display: none; }
    .foot-base nav { flex-direction: column; align-items: flex-start; }
    .focus-demo p { font-size: 1.05rem; }
  }
  @media (prefers-reduced-motion: reduce) {
    .stage::before, .live i, .lamp.now .halo, .st-end, .surprise { animation: none !important; }
    .focus-demo p { animation: none !important; opacity: 1; }
  }
`;
