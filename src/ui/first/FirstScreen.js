import { LitElement, html, css, svg } from 'lit';
import { appUrl } from '../../core/basePath.js';
import * as firstVisit from './firstVisit.js';

/**
 * <first-screen>: what a new visitor sees on the home route (landing revamp
 * v2, D48). Boots
 * without AppShell (src/app.js bootFirst) and is also what AppShell draws on
 * home for a device that has not started learning.
 *
 * Look: a short night-sky hero (Quill drawn inline from the same shapes as the
 * boot loader, one title, one line, "Show me around"), then a wall of posters
 * that fills the width: 1 column under 600 px, 2 from 600, 3 from 1024. The
 * page scrolls down only; nothing scrolls sideways.
 * A poster is static: a real picture of the slide, the subject, a short hook
 * question, what the lesson shows off, and "Try it, about 1 min". The whole
 * poster is one link to the mini-lesson (showcase/lessons/try-<id>), opened
 * full page in the real lesson player by firstVisit.openTry().
 * This page is HTML, CSS and images only: no plugin is imported here. The
 * player chain is warmed after first paint and idle time (firstVisit.warmTry),
 * the first two posters first, the others when hovered, focused or half in view.
 * Content: showcase/landing.json (cards in order; a card with an empty
 * continue.manifestUrl is hidden).
 * After the wall: the door to Discover (#/discover), one big link drawn as a
 * small library under the same night sky. Real courses (cover, title, module
 * count) come from the live catalog through ./discoverDoor.js, imported only
 * after idle; until they arrive, and when they never do, the door shows the
 * subjects of the posters as chips and is still one link. From 1024 px the
 * hero carries a compact "See all courses" pill as well.
 * Beside that door (under it below 1024 px): the sync door, one link to
 * onboarding's "another device" step (#/start?link=1). Its picture is CSS and
 * inline SVG only: an old phone and a new laptop on two floes, Quill between
 * them with a lamp, and the three things the link brings (name, progress,
 * courses) on an arc of light. From 768 px the top line carries a small chip
 * to the same place.
 * Back from a mini-lesson lands here again at the same scroll (sessionStorage
 * key fs-scroll, written before the tap navigates, read once on mount).
 */
const SCROLL_KEY = 'fs-scroll';
const WARM_FIRST = 2;
const IDLE_FALLBACK_MS = 1500;
const DOOR_HASH = '#/discover';
const SYNC_HASH = '#/start?link=1';
const t = (v) => (v && typeof v === 'object' ? v.en ?? '' : v ?? '');
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
/** The loaded course list survives a trip into the app and back (same document), so the door is whole at once. */
let doorCache = null;

/** Subject names from the poster tags ("Maths, class 9" gives "Maths"), in order, no repeats. */
function subjectsOf(cards) {
  const seen = new Set();
  const out = [];
  for (const c of cards || []) {
    const name = String(t(c?.tag)).split(',')[0].trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out;
}

/** Subject of a poster, from its tag: picks the poster colour and the badge glyph. */
const KINDS = [[/math/i, 'maths'], [/physic/i, 'physics'], [/chem/i, 'chem'], [/bio/i, 'bio'], [/practi/i, 'practice'], [/\bAI\b/, 'ai']];
function kindOf(card) {
  const tag = String(t(card?.tag));
  for (const [re, k] of KINDS) if (re.test(tag)) return k;
  return 'other';
}
/** Chunky 24 px glyphs, one path each. */
const GLYPH = {
  maths: 'M4 20V4.500L19.500 20ZM7.500 16.500h3.600L7.500 12.900Z',
  physics: 'M13.500 2L4.500 13.500h5.300L8.500 22l10-12.500h-5.800Z',
  bio: 'M20.500 3.500C10 3.500 4.500 8.500 4.500 15.500c0 .9.100 1.700.300 2.500L3 19.800 4.700 21.500l1.800-1.800c.8.200 1.600.300 2.500.300 7.500 0 11.500-6 11.500-16.500Z',
  chem: 'M12.500 2c.5 4 5.500 6 5.500 11.500a6 6 0 0 1-12 0c0-2.200 1-3.900 2.200-5 .1 2 .9 3.200 2.100 3.300C10 8.500 10.500 5 12.500 2Z',
  practice: 'M12 2.500l2.800 5.900 6.400.8-4.700 4.400 1.200 6.400L12 16.900 6.300 20l1.200-6.400L2.800 9.200l6.400-.8Z',
  ai: 'M9.500 3l1.900 5.600L17 10.500l-5.600 1.900L9.500 18l-1.900-5.600L2 10.500l5.600-1.900ZM18 13.500l1 2.900 2.900 1-2.900 1-1 2.900-1-2.900-2.900-1 2.900-1Z',
  other: 'M3 5.500C5.500 4.300 8.600 4.400 11 6v13c-2.400-1.500-5.500-1.600-8-.5ZM21 5.500C18.500 4.300 15.400 4.400 13 6v13c2.400-1.500 5.500-1.600 8-.5Z',
  spark: 'M12 2l2.400 7.600L22 12l-7.600 2.400L12 22l-2.400-7.600L2 12l7.600-2.400Z',
  clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2.600a7.400 7.400 0 1 1 0 14.800 7.400 7.400 0 0 1 0-14.800ZM10.800 7h2.400v4.500l3.200 1.900-1.200 2.100-4.400-2.600Z',
};

/**
 * The small picture of what you do in the mini-lesson, drawn in the subject colour. landing.json picks one
 * per card (what.hint). The drawn state is the end state, so it reads when motion is off; the moving
 * version runs only while the reveal is open. Classes: pa pb pc = pop in, in turn; da db dc = draw in,
 * in turn; ra = a tap.
 */
const TICK = (x, y, ph) => svg`<g class=${ph}><circle class="h-f" cx=${x} cy=${y} r="9"></circle><path class="h-k" d="M${x - 4.2} ${y}l3 3 5.4-6"></path></g>`;
const CROSS = (x, y, ph) => svg`<g class=${ph}><circle class="h-o" cx=${x} cy=${y} r="9"></circle><path class="h-x" d="M${x - 3.4} ${y - 3.4}l6.800 6.800M${x + 3.4} ${y - 3.4}l-6.800 6.800"></path></g>`;
const HINTS = {
  // pick each next step: three step chips, tapped and checked in turn
  steps: html`<svg viewBox="0 0 200 72">
    <path class="h-m" d="M65 36h8M129 36h8"></path>
    ${[9, 73, 137].map((x, k) => svg`
      <rect class="h-w" x=${x} y="20" width="54" height="32" rx="10"></rect>
      <path class="h-b" d="M${x + 11} 36h22"></path>
      <circle class=${'h-r r' + 'abc'[k]} cx=${x + 27} cy="36" r="15"></circle>
      ${TICK(x + 46, 22, 'p' + 'abc'[k])}`)}
  </svg>`,
  // choose a way: a path that forks; two ways end badly, one arrives
  fork: html`<svg viewBox="0 0 200 72">
    <path class="h-m" d="M14 36H150M74 36C106 36 104 14 150 14M74 36C106 36 104 58 150 58"></path>
    <path class="h-s" d="M14 36H74"></path>
    <path class="h-d da" pathLength="1" d="M74 36C106 36 104 14 150 14"></path>
    <path class="h-d db" pathLength="1" d="M74 36C106 36 104 58 150 58"></path>
    <path class="h-s dc" pathLength="1" d="M74 36H150"></path>
    <circle class="h-f" cx="14" cy="36" r="6.500"></circle>
    <circle class="h-w" cx="74" cy="36" r="6.500"></circle>
    ${CROSS(162, 14, 'pa')}${CROSS(162, 58, 'pb')}${TICK(163, 36, 'pc')}
  </svg>`,
  // write it, get it checked: a page with three written lines, each one ticked
  check: html`<svg viewBox="0 0 200 72">
    <rect class="h-w" x="36" y="5" width="128" height="62" rx="10"></rect>
    <path class="h-b da" pathLength="1" d="M50 21h64"></path>
    <path class="h-b db" pathLength="1" d="M50 36h50"></path>
    <path class="h-b dc" pathLength="1" d="M50 51h58"></path>
    ${TICK(146, 21, 'pa')}${TICK(146, 36, 'pb')}${TICK(146, 51, 'pc')}
  </svg>`,
  // a right answer lights a lamp: the first lamp of the trail comes on and its fog pulls back
  lamp: html`<svg viewBox="0 0 200 72">
    <path class="h-m h-dash" d="M8 65C52 57 112 69 192 59"></path>
    <path class="h-p" d="M44 61V31M100 63V33M156 61V31"></path>
    <circle class="h-o" cx="100" cy="25" r="8"></circle>
    <circle class="h-o" cx="156" cy="23" r="8"></circle>
    <path class="h-fog" d="M80 19h46M124 28h60M90 41h50M136 49h48"></path>
    <circle class="h-o" cx="44" cy="23" r="8"></circle>
    <g class="pa"><circle class="h-g" cx="44" cy="23" r="19"></circle><circle class="h-f" cx="44" cy="23" r="8.500"></circle></g>
    <path class="h-fog fog" d="M18 15h44M30 30h50M12 43h40"></path>
  </svg>`,
  // guess the nearest word, then see: a tap on one dot, then the lines to all three and the nearest one ringed
  near: html`<svg viewBox="0 0 200 72">
    <path class="h-d db" pathLength="1" d="M100 38L46 18"></path>
    <path class="h-d db" pathLength="1" d="M100 38L174 58"></path>
    <path class="h-s db" pathLength="1" d="M100 38L138 22"></path>
    <circle class="h-w" cx="46" cy="18" r="7"></circle>
    <circle class="h-w" cx="174" cy="58" r="7"></circle>
    <circle class="h-w" cx="138" cy="22" r="7"></circle>
    <circle class="h-r ra" cx="46" cy="18" r="14"></circle>
    <circle class="h-f" cx="100" cy="38" r="9"></circle>
    <g class="pc"><circle class="h-ring" cx="138" cy="22" r="12.500"></circle><circle class="h-f" cx="138" cy="22" r="7"></circle></g>
  </svg>`,
  spark: html`<svg viewBox="0 0 200 72"><g class="pa"><circle class="h-g" cx="100" cy="36" r="26"></circle><path class="h-f" transform="translate(79 15) scale(1.75)" d="${'M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.600-2.400Z'}"></path></g></svg>`,
};

function tryHash(card) {
  if (typeof firstVisit.tryRoute === 'function') return firstVisit.tryRoute(card);
  return '#/lesson/content/courses/coauthor-showcase/lessons/try-' + card.id + '/lesson.json';
}

function warm(card) {
  try {
    if (typeof firstVisit.warmTry === 'function') firstVisit.warmTry(card)?.catch?.(() => {});
  } catch { /* warm-up is best effort */ }
}

function readScroll() {
  try {
    const v = sessionStorage.getItem(SCROLL_KEY);
    if (v === null) return null;
    sessionStorage.removeItem(SCROLL_KEY);
    const y = Number(v);
    return Number.isFinite(y) && y > 0 ? y : null;
  } catch { return null; }
}

export class FirstScreen extends LitElement {
  static properties = {
    _cfg: { state: true },
    _loadFail: { state: true },
    _door: { state: true },
    _doorIn: { state: true },
    _syncIn: { state: true },
  };

  static styles = css`
    :host {
      --gut: 16px;
      --wall-max: 1280px;
      --sea-h: 88px;
      display: block; box-sizing: border-box; min-height: 100vh; min-height: 100dvh;
      overflow-x: clip;
      background: var(--bg-base); color: var(--text-main);
      font-family: var(--font-family, sans-serif);
    }
    * { box-sizing: border-box; }

    /* ---- night sky hero: top line, Quill, title, one line, one button ---- */
    .sky {
      position: relative; padding-bottom: 40px; overflow: hidden; isolation: isolate;
      border-radius: 0 0 var(--radius-xl, 28px) var(--radius-xl, 28px);
      color: var(--landing-on-night);
    }
    .skybg, .skybg::before, .skybg::after { position: absolute; inset: 0; z-index: -1; }
    .skybg {
      background: linear-gradient(180deg, var(--landing-sky-top) 0%, var(--landing-sky-mid) 48%, var(--landing-sky-low) 100%);
    }
    .skybg::before {
      content: ''; z-index: 0;
      background:
        radial-gradient(1.6px 1.6px at 8% 14%, var(--landing-star) 98%, transparent),
        radial-gradient(1.2px 1.2px at 19% 31%, var(--landing-star) 98%, transparent),
        radial-gradient(1.8px 1.8px at 31% 9%, var(--landing-star) 98%, transparent),
        radial-gradient(1.2px 1.2px at 43% 24%, var(--landing-star) 98%, transparent),
        radial-gradient(1.5px 1.5px at 57% 12%, var(--landing-star) 98%, transparent),
        radial-gradient(1.2px 1.2px at 66% 34%, var(--landing-star) 98%, transparent),
        radial-gradient(1.8px 1.8px at 74% 19%, var(--landing-star) 98%, transparent),
        radial-gradient(1.2px 1.2px at 88% 29%, var(--landing-star) 98%, transparent),
        radial-gradient(1.5px 1.5px at 94% 8%, var(--landing-star) 98%, transparent),
        radial-gradient(1.2px 1.2px at 13% 46%, var(--landing-star) 98%, transparent),
        radial-gradient(1.4px 1.4px at 82% 47%, var(--landing-star) 98%, transparent),
        radial-gradient(1.2px 1.2px at 49% 41%, var(--landing-star) 98%, transparent);
    }
    .skybg::after {
      content: ''; z-index: 0; inset: -10% -20% 30% -20%;
      background:
        radial-gradient(46% 34% at 26% 42%, color-mix(in srgb, var(--landing-aurora-1) 34%, transparent), transparent 72%),
        radial-gradient(40% 30% at 62% 30%, color-mix(in srgb, var(--landing-aurora-2) 30%, transparent), transparent 72%),
        radial-gradient(36% 30% at 84% 50%, color-mix(in srgb, var(--landing-aurora-3) 32%, transparent), transparent 72%);
      animation: fs-aurora 16s ease-in-out infinite alternate;
    }
    /* wide screens: one sea strip under the whole hero (the phone hero carries its sea in .copy) */
    .sky::after {
      content: ''; display: none; position: absolute; left: 0; right: 0; bottom: 0; height: var(--sea-h); z-index: -1;
      background: linear-gradient(180deg, var(--landing-sea), var(--landing-sea-deep));
    }
    .top {
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      width: 100%; max-width: var(--wall-max); margin: 0 auto; padding: 4px var(--gut) 0;
    }
    .brand { font-family: var(--font-heading); font-weight: var(--fw-strong, 700); font-size: 1.2rem; letter-spacing: 0.01em; }
    .top a {
      color: var(--landing-on-night-soft); font-size: 0.95rem; min-height: 44px;
      display: inline-flex; align-items: center; text-underline-offset: 3px;
    }
    .nav { display: flex; align-items: center; gap: 6px 20px; min-width: 0; }
    /* the small way to the sync step: one chip, in the top line on wide screens, in the hero on phones */
    .top a.dev, .acts a.dev {
      gap: 9px; min-height: 44px; max-width: 100%; padding: 0 16px 0 12px; text-decoration: none;
      border: var(--border-w, 2px) solid var(--landing-night-edge); border-radius: var(--radius-pill, 999px);
      background: var(--landing-night-panel); color: var(--landing-on-night);
      font-family: var(--font-heading); font-weight: var(--fw-strong, 700); font-size: 0.95rem; line-height: 1.2;
      -webkit-tap-highlight-color: transparent; transition: border-color 0.14s ease, transform 0.12s ease;
    }
    .top a.dev { display: none; }
    .acts a.dev { display: inline-flex; align-items: center; }
    .acts a.dev:active { transform: translateY(2px); }
    .dev svg { flex: none; width: 26px; height: 24px; }
    .dev .a { fill: var(--landing-aurora-2); }
    .dev .b { fill: var(--landing-dawn-2); stroke: var(--landing-sky-top); stroke-width: 2; }
    .hero { display: flex; flex-direction: column; }
    .art {
      position: relative; height: clamp(88px, 13vh, 120px); height: clamp(88px, 13dvh, 120px);
      display: flex; align-items: flex-end; justify-content: center;
    }
    .sea {
      position: absolute; left: 0; right: 0; bottom: 0; height: 15%; min-height: 14px;
      background: var(--landing-sea);
    }
    .berg { position: absolute; bottom: 15%; height: min(46%, 120px); width: auto; animation: fs-fade 0.7s ease both; }
    .berg.l { left: max(-12px, calc(50% - 520px)); }
    .berg.r { right: max(-18px, calc(50% - 540px)); height: min(32%, 84px); }
    .berg .b1 { fill: var(--landing-berg); }
    .berg .b2 { fill: var(--landing-floe-shade); }
    .planet { position: absolute; top: 2%; right: max(8%, calc(50% - 420px)); width: clamp(30px, 8vw, 60px); height: auto; animation: fs-fade 0.9s ease both; }
    .planet .p1 { fill: var(--landing-planet-a); }
    .planet .p2 { fill: var(--landing-planet-rim); }
    .spark { position: absolute; width: 14px; height: 14px; fill: var(--landing-star); animation: fs-twinkle 3.6s ease-in-out infinite; }
    .spark.s1 { top: 22%; left: 16%; }
    .spark.s2 { top: 8%; left: 58%; animation-delay: -1.3s; width: 10px; height: 10px; }
    .spark.s3 { top: 46%; right: 14%; animation-delay: -2.4s; }
    .perch { position: relative; height: 92%; aspect-ratio: 240 / 300; margin-bottom: 3%; }
    .floe {
      position: absolute; left: -42%; right: -42%; bottom: -3%; height: 13%; border-radius: 50%;
      background: var(--landing-floe); box-shadow: 0 5px 0 var(--landing-floe-shade);
    }
    .quill { position: relative; display: block; width: 100%; height: 100%; overflow: visible; }
    .quill * { transform-box: fill-box; transform-origin: 50% 50%; }
    .qa { fill: var(--quill-body-mid); } .qb { fill: var(--quill-limb); } .qc { fill: var(--quill-belly); }
    .qd { fill: var(--quill-foot); } .qf { fill: var(--quill-scarf); } .qg { fill: var(--quill-scarf-tail); }
    .qh { fill: var(--quill-cheek); } .qi { fill: var(--quill-iris); }
    .qbob { animation: fs-bob 3.2s ease-in-out infinite; }
    .qeyes { animation: fs-blink 4.5s linear infinite; }
    .quill .qwing { transform-origin: 15% 5%; animation: fs-wave 3.2s ease-in-out infinite; }
    .quill .qtail { transform-origin: 10% 0; animation: fs-wave 2.6s ease-in-out -0.4s infinite; }
    .copy {
      margin-top: -1px; padding: 12px var(--gut) 4px; text-align: center;
      background: linear-gradient(180deg, var(--landing-sea), var(--landing-sea-deep));
      box-shadow: 0 60px 0 var(--landing-sea-deep);
    }
    h1 {
      font-family: var(--font-heading); font-weight: var(--fw-strong, 700);
      font-size: clamp(1.55rem, 6.4vw, 2.7rem); line-height: 1.12; margin: 0 auto; max-width: 18ch;
      text-wrap: balance; color: var(--landing-display-grad-1);
      background: linear-gradient(100deg, var(--landing-display-grad-1), var(--landing-display-grad-2) 55%, var(--landing-display-grad-3));
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
    }
    .sub { margin: 8px auto 0; max-width: 40ch; color: var(--landing-on-night-soft); font-size: 1rem; line-height: 1.35; text-wrap: balance; }
    .acts { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px 12px; margin-top: 12px; padding-bottom: 6px; }
    .tour {
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      min-height: 48px; padding: 0 26px; border-radius: var(--radius-pill, 999px);
      font-family: var(--font-heading); font-weight: var(--fw-strong, 700); font-size: 1.05rem;
      text-decoration: none; cursor: pointer; transition: transform 0.12s ease;
      background: var(--landing-cta); color: var(--landing-on-cta); box-shadow: 0 4px 0 var(--landing-cta-lip);
    }
    .tour:active { transform: translateY(3px); box-shadow: 0 1px 0 var(--landing-cta-lip); }
    .tour:focus-visible, .top a:focus-visible, .acts a.dev:focus-visible, .foot a:focus-visible {
      outline: 3px solid var(--landing-on-night); outline-offset: 3px; border-radius: var(--radius-pill, 999px);
    }
    .foot a:focus-visible { outline: var(--focus-ring); }
    .note { margin: 10px 0 0; color: var(--landing-on-night-soft); font-size: 0.95rem; }

    /* ---- the poster wall: each poster is a door into one real lesson ---- */
    .wall {
      position: relative; list-style: none; width: 100%; max-width: var(--wall-max);
      margin: -28px auto 0; padding: 0 var(--gut);
      display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px;
    }
    .wall li { display: block; min-width: 0; }
    /* --acc is the subject colour; every other colour of the poster is mixed from it and the theme */
    .poster {
      --acc: var(--accent-blue);
      --tilt: -1.3deg;
      --rim: color-mix(in srgb, var(--acc) 56%, var(--border-color));
      --lip: color-mix(in srgb, var(--acc) 44%, var(--border-color));
      --sky-hi: color-mix(in srgb, var(--acc) 66%, var(--bg-surface));
      --sky-lo: color-mix(in srgb, var(--acc) 24%, var(--bg-surface));
      --hill: color-mix(in srgb, var(--acc) 12%, var(--bg-surface));
      --deep: color-mix(in srgb, var(--acc) 60%, var(--landing-sky-top));
      position: relative; display: flex; flex-direction: column; height: 100%; min-width: 0; overflow: hidden;
      border: var(--border-w, 2px) solid var(--rim); border-radius: var(--radius-lg, 22px);
      background: var(--bg-surface); color: var(--text-main); text-decoration: none;
      box-shadow: 0 6px 0 var(--lip);
      cursor: pointer; -webkit-tap-highlight-color: transparent;
      transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
      animation: fs-rise 0.55s cubic-bezier(0.2, 0.9, 0.3, 1.2) both; animation-delay: calc(var(--i, 0) * 70ms + 80ms);
    }
    .poster[data-k="maths"] { --acc: var(--accent-blue); }
    .poster[data-k="physics"] { --acc: var(--accent-violet); }
    .poster[data-k="bio"] { --acc: var(--accent-teal); }
    .poster[data-k="practice"] { --acc: var(--accent-amber); }
    .poster[data-k="ai"] { --acc: var(--accent-coral); }
    .poster[data-k="chem"] { --acc: var(--accent-gold); }
    li:nth-child(even) .poster { --tilt: 1.2deg; }
    .poster:focus-visible { outline: var(--focus-ring, 3px solid var(--primary-color)); outline-offset: 3px; }
    .poster:active { transform: translateY(4px); box-shadow: 0 2px 0 var(--lip); }
    @media (hover: hover) {
      .poster:hover { transform: translateY(-4px); box-shadow: 0 10px 0 var(--lip); border-color: var(--acc); }
      .poster:hover:active { transform: translateY(4px); box-shadow: 0 2px 0 var(--lip); }
      .poster:hover .sun { transform: translateY(-6px) scale(1.1); }
      .poster:hover .go svg { transform: translateX(4px); }
    }
    /* the stage: a small sky in the subject colour, a low sun, snow on the ground, the real slide as a lit window */
    .stage {
      position: relative; isolation: isolate; display: flex; flex-direction: column; gap: 10px; flex: none;
      min-width: 0; padding: 12px 14px 28px; overflow: hidden;
      background:
        radial-gradient(2px 2px at 9% 46%, var(--landing-floe) 96%, transparent),
        radial-gradient(1.5px 1.5px at 58% 5%, var(--landing-floe) 96%, transparent),
        radial-gradient(2px 2px at 96% 38%, var(--landing-floe) 96%, transparent),
        radial-gradient(1.5px 1.5px at 4% 78%, var(--landing-floe) 96%, transparent),
        linear-gradient(180deg, var(--sky-hi), var(--sky-lo));
    }
    .stage::after {
      content: ''; position: absolute; z-index: -1; left: 0; right: 0; bottom: 0; height: 72px;
      background:
        radial-gradient(60% 64% at 80% 100%, var(--bg-surface) 98.5%, transparent),
        radial-gradient(54% 40% at 12% 100%, var(--bg-surface) 98.5%, transparent),
        radial-gradient(44% 94% at 26% 100%, var(--hill) 98.5%, transparent);
    }
    .sun {
      position: absolute; z-index: -1; top: 10px; right: 18px; width: 46px; height: 46px; border-radius: 50%;
      background: var(--landing-dawn-3);
      box-shadow: 0 0 0 8px color-mix(in srgb, var(--landing-dawn-3) 32%, transparent), 0 0 0 18px color-mix(in srgb, var(--landing-dawn-3) 14%, transparent);
      transition: transform 0.4s var(--ease-spring, ease);
    }
    .strip { display: flex; align-items: center; min-height: 34px; min-width: 0; padding-right: 44px; }
    .feat {
      display: inline-flex; align-items: center; gap: 7px; max-width: 100%; min-height: 30px; padding: 2px 13px 2px 9px;
      border: var(--border-w, 2px) solid var(--deep); border-radius: var(--radius-pill, 999px);
      background: var(--bg-surface); color: var(--text-main); box-shadow: 0 3px 0 var(--deep);
      font-family: var(--font-heading); font-weight: var(--fw-strong, 700); font-size: 0.875rem; line-height: 1.25;
    }
    .feat svg { flex: none; width: 15px; height: 15px; fill: var(--acc); }
    /* What the card is, in plain words (landing.json "what"). A touch screen has no hover, so the line is
       always there: chip and line are one flat label. A mouse or a keyboard gets the reveal instead. */
    .fwhat, .rv { display: none; }
    @media (hover: none), (pointer: coarse) {
      .strip.w { flex-direction: column; align-items: flex-start; min-height: 0; padding: 0; }
      /* the name is a tab on the box; the tab stops short of the sun, so the sun rises from behind the box */
      .strip.w .feat {
        position: relative; z-index: 1; max-width: calc(100% - 46px); min-height: 31px; padding: 2px 13px 0 9px;
        margin-bottom: calc(-1 * var(--border-w, 2px)); border-bottom: 0;
        border-radius: var(--radius-sm, 12px) var(--radius-sm, 12px) 0 0; box-shadow: none;
      }
      .strip.w .fwhat {
        display: block; align-self: stretch; padding: 6px 12px 8px 11px;
        border: var(--border-w, 2px) solid var(--deep);
        border-radius: 0 var(--radius-md, 14px) var(--radius-md, 14px) var(--radius-md, 14px);
        background: var(--bg-surface); box-shadow: 0 3px 0 var(--deep);
        font-size: 0.9375rem; line-height: 1.36; color: var(--text-main); text-wrap: balance;
      }
    }
    /* the reveal: on hover and on keyboard focus the slide turns to face you and says what you will do */
    @media (hover: hover) and (pointer: fine) {
      .fwhat {
        display: block; position: absolute; width: 1px; height: 1px; overflow: hidden;
        clip-path: inset(50%); white-space: nowrap;
      }
      .rv {
        --soft: color-mix(in srgb, var(--acc) 40%, var(--bg-surface));
        --mid: color-mix(in srgb, var(--acc) 34%, var(--text-muted));
        position: absolute; inset: 0; display: flex; flex-direction: column; gap: 8px; padding: 11px 13px 11px;
        background: color-mix(in srgb, var(--acc) 6%, var(--bg-surface)); color: var(--text-main); text-align: left;
        opacity: 0; visibility: hidden; transition: opacity 0.2s ease, visibility 0s linear 0.2s;
      }
      .poster:hover .rv, .poster:focus-visible .rv { opacity: 1; visibility: visible; transition-delay: 0s; }
      .poster:hover .shot, .poster:focus-visible .shot { transform: none; }
      .rvl {
        display: block; font-family: var(--font-heading); font-weight: var(--fw-strong, 700);
        font-size: 1rem; line-height: 1.26; text-wrap: balance;
      }
      .rvh {
        display: block; flex: 1 1 0; min-height: 0; border-radius: var(--radius-sm, 12px);
        background: color-mix(in srgb, var(--acc) 13%, var(--bg-surface));
      }
      .rvh svg { display: block; width: 100%; height: 100%; overflow: visible; }
      .rvf { display: flex; align-items: flex-start; gap: 7px; font-size: 0.9rem; line-height: 1.34; }
      .rvf svg { flex: none; width: 17px; height: 17px; margin-top: 1px; fill: var(--acc); }
      .rvf b { font-weight: var(--fw-strong, 700); }
      .rvh path, .rvh circle, .rvh rect { fill: none; stroke: none; stroke-linecap: round; stroke-linejoin: round; }
      .rvh .h-s { stroke: var(--acc); stroke-width: 4; }
      .rvh .h-d { stroke: var(--mid); stroke-width: 3.5; }
      .rvh .h-m { stroke: var(--soft); stroke-width: 3.5; }
      .rvh .h-dash { stroke-dasharray: 1 8; }
      .rvh .h-b { stroke: var(--soft); stroke-width: 6; }
      .rvh .h-p { stroke: var(--mid); stroke-width: 3.5; }
      .rvh .h-fog { stroke: var(--bg-surface); stroke-width: 9; opacity: 0.82; }
      .rvh .h-w { fill: var(--bg-surface); stroke: var(--acc); stroke-width: 3; }
      .rvh .h-o { fill: var(--bg-surface); stroke: var(--mid); stroke-width: 3; }
      .rvh .h-f { fill: var(--acc); }
      .rvh .h-g { fill: var(--acc); opacity: 0.24; }
      .rvh .h-ring { stroke: var(--acc); stroke-width: 3; }
      .rvh .h-k { stroke: var(--bg-surface); stroke-width: 2.6; }
      .rvh .h-x { stroke: var(--mid); stroke-width: 2.6; }
      .rvh .h-r { stroke: var(--acc); stroke-width: 3; opacity: 0; }
      .rvh .fog { opacity: 0; }
      .rvh .pa, .rvh .pb, .rvh .pc, .rvh .h-r, .rvh .fog { transform-box: fill-box; transform-origin: center; }
      .rvh .da, .rvh .db, .rvh .dc { stroke-dasharray: 1; }
      .poster:is(:hover, :focus-visible) .pa { animation: fs-pa 3.6s ease-out infinite; }
      .poster:is(:hover, :focus-visible) .pb { animation: fs-pb 3.6s ease-out infinite; }
      .poster:is(:hover, :focus-visible) .pc { animation: fs-pc 3.6s ease-out infinite; }
      .poster:is(:hover, :focus-visible) .da { animation: fs-da 3.6s ease-out infinite; }
      .poster:is(:hover, :focus-visible) .db { animation: fs-db 3.6s ease-out infinite; }
      .poster:is(:hover, :focus-visible) .dc { animation: fs-dc 3.6s ease-out infinite; }
      .poster:is(:hover, :focus-visible) .ra { animation: fs-ra 3.6s ease-out infinite; }
      .poster:is(:hover, :focus-visible) .rb { animation: fs-rb 3.6s ease-out infinite; }
      .poster:is(:hover, :focus-visible) .rc { animation: fs-rc 3.6s ease-out infinite; }
      .poster:is(:hover, :focus-visible) .fog { animation: fs-fog 3.6s ease-in-out infinite; }
    }
    @media (hover: hover) and (pointer: fine) and (min-width: 600px) {
      .lead .rv { gap: 12px; padding: 16px 20px 16px; }
      .lead .rvl { font-size: clamp(1.15rem, 2vw, 1.5rem); }
      .lead .rvf { font-size: 1rem; }
      .lead .rvf svg { width: 19px; height: 19px; }
    }
    @media (hover: hover) and (pointer: fine) and (min-width: 1024px) and (max-width: 1199.98px) {
      li:not(.lead) .rv { gap: 6px; padding: 9px 11px 9px; }
      li:not(.lead) .rvl { font-size: 0.9375rem; line-height: 1.22; }
      li:not(.lead) .rvf { gap: 6px; font-size: 0.875rem; line-height: 1.28; }
      li:not(.lead) .rvf svg { width: 16px; height: 16px; }
    }
    .shot {
      position: relative; display: block; flex: none; width: 100%; aspect-ratio: 3 / 2; overflow: hidden;
      border: 4px solid var(--landing-floe); border-radius: var(--radius-md, 14px);
      background: var(--landing-floe);
      box-shadow: 0 5px 0 var(--deep), 0 0 30px 8px var(--landing-lamp);
      transform: rotate(var(--tilt)); transition: transform 0.2s ease;
    }
    .shot img {
      position: absolute; inset: 0; display: block; width: 100%; height: 100%;
      object-fit: cover; object-position: left top;
    }
    .txt { display: flex; flex-direction: column; flex: 1 1 auto; min-width: 0; padding: 2px 16px 16px; }
    .meta { display: flex; align-items: center; gap: 9px; min-width: 0; }
    .badge {
      flex: none; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%;
      background: var(--acc); color: var(--bg-surface); box-shadow: 0 3px 0 var(--deep);
    }
    .badge svg { display: block; width: 20px; height: 20px; fill: currentColor; }
    .subj { min-width: 0; font-family: var(--font-heading); font-weight: var(--fw-strong, 700); font-size: 0.95rem; line-height: 1.25; color: var(--text-main); }
    .hook {
      margin: 10px 0 0; font-family: var(--font-heading); font-weight: var(--fw-strong, 700);
      font-size: 1.32rem; line-height: 1.22; text-wrap: balance;
    }
    .act {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px 14px;
      margin-top: auto; padding-top: 16px;
    }
    .go {
      display: inline-flex; align-items: center; gap: 9px;
      min-height: 46px; padding: 0 20px 0 24px; border-radius: var(--radius-pill, 999px);
      background: var(--primary-color); color: var(--on-primary); box-shadow: 0 4px 0 var(--primary-hover);
      font-family: var(--font-heading); font-weight: var(--fw-strong, 700); font-size: 1.08rem;
    }
    .go svg { flex: none; width: 19px; height: 19px; fill: currentColor; transition: transform 0.18s ease; }
    .mins {
      display: inline-flex; align-items: center; gap: 6px; color: var(--text-muted);
      font-size: 0.9rem; font-weight: var(--fw-strong, 700);
    }
    .mins svg { flex: none; width: 17px; height: 17px; fill: currentColor; }
    /* ---- the door to Discover: a small library under the same night sky ---- */
    .doorwrap {
      display: grid; grid-template-columns: minmax(0, 1fr); gap: 26px;
      width: 100%; max-width: var(--wall-max); margin: 0 auto; padding: 68px var(--gut) 0;
    }
    .door {
      --gap: 14px;
      position: relative; isolation: isolate; display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px;
      padding: 24px 16px 22px; border-radius: var(--radius-xl, 28px);
      color: var(--landing-on-night); text-decoration: none; cursor: pointer; -webkit-tap-highlight-color: transparent;
      box-shadow: 0 6px 0 var(--landing-sea-deep);
      transition: transform 0.14s ease, box-shadow 0.14s ease;
    }
    .door:focus-visible { outline: var(--focus-ring, 3px solid var(--primary-color)); outline-offset: 4px; }
    .door:active { transform: translateY(3px); box-shadow: 0 3px 0 var(--landing-sea-deep); }
    .dbg {
      position: absolute; inset: 0; z-index: -1; overflow: hidden; border-radius: inherit;
      border: var(--border-w, 2px) solid var(--landing-night-edge);
      background: linear-gradient(180deg, var(--landing-sky-top) 0%, var(--landing-sky-mid) 60%, var(--landing-sky-low) 100%);
    }
    .dbg::before {
      content: ''; position: absolute; inset: 0;
      background:
        radial-gradient(1.6px 1.6px at 6% 12%, var(--landing-star) 98%, transparent),
        radial-gradient(1.2px 1.2px at 17% 34%, var(--landing-star) 98%, transparent),
        radial-gradient(1.8px 1.8px at 29% 8%, var(--landing-star) 98%, transparent),
        radial-gradient(1.2px 1.2px at 41% 19%, var(--landing-star) 98%, transparent),
        radial-gradient(1.5px 1.5px at 55% 6%, var(--landing-star) 98%, transparent),
        radial-gradient(1.2px 1.2px at 68% 15%, var(--landing-star) 98%, transparent),
        radial-gradient(1.8px 1.8px at 79% 5%, var(--landing-star) 98%, transparent),
        radial-gradient(1.2px 1.2px at 93% 22%, var(--landing-star) 98%, transparent),
        radial-gradient(1.4px 1.4px at 3% 58%, var(--landing-star) 98%, transparent),
        radial-gradient(1.2px 1.2px at 97% 64%, var(--landing-star) 98%, transparent);
    }
    .dbg::after {
      content: ''; position: absolute; inset: -30% -10% 35% 30%;
      background:
        radial-gradient(50% 50% at 30% 50%, color-mix(in srgb, var(--landing-aurora-1) 26%, transparent), transparent 72%),
        radial-gradient(46% 46% at 72% 40%, color-mix(in srgb, var(--landing-aurora-3) 30%, transparent), transparent 72%);
      animation: fs-aurora 16s ease-in-out infinite alternate;
    }
    /* Quill looks over the top edge: drawn behind the panel, so only the head shows */
    .peek {
      position: absolute; z-index: -2; top: -54px; right: clamp(22px, 9%, 120px); width: 92px; aspect-ratio: 240 / 300;
      transition: transform 0.3s var(--ease-spring, ease);
    }
    .paw {
      position: absolute; top: -7px; right: calc(clamp(22px, 9%, 120px) + 70px); width: 22px; height: 15px;
      border-radius: 9px 9px 7px 7px; background: var(--quill-limb); transition: transform 0.3s var(--ease-spring, ease);
    }
    .paw.r { right: calc(clamp(22px, 9%, 120px) + 0px); }
    .dhead { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; min-width: 0; }
    .dkick, .skick {
      font-family: var(--font-heading); font-weight: var(--fw-strong, 700); font-size: 0.875rem;
      letter-spacing: 0.08em; text-transform: uppercase; color: var(--landing-explorer);
    }
    .dtitle, .stitle {
      margin: 0; max-width: 16ch; font-family: var(--font-heading); font-weight: var(--fw-strong, 700);
      font-size: clamp(1.6rem, 6vw, 2.1rem); line-height: 1.14; text-wrap: balance; color: var(--landing-display-grad-1);
      background: linear-gradient(100deg, var(--landing-display-grad-1), var(--landing-display-grad-2) 55%, var(--landing-display-grad-3));
      -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
    }
    .dcount { margin-top: 2px; font-size: 1.05rem; line-height: 1.35; color: var(--landing-on-night-soft); }
    .dcount b { color: var(--landing-on-night); font-weight: var(--fw-strong, 700); }
    .shelf {
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 20px var(--gap);
      min-width: 0; padding: 0 calc(var(--gap) / 2);
    }
    .book {
      --acc: var(--landing-aurora-2);
      display: flex; flex-direction: column; min-width: 0;
      animation: fs-shelve 0.55s cubic-bezier(0.2, 0.9, 0.3, 1.25) both; animation-delay: calc(var(--i, 0) * 70ms + 80ms);
      animation-play-state: paused;
    }
    .book:nth-child(5n + 2) { --acc: var(--landing-dawn-1); }
    .book:nth-child(5n + 3) { --acc: var(--landing-aurora-1); }
    .book:nth-child(5n + 4) { --acc: var(--landing-aurora-3); }
    .book:nth-child(5n + 5) { --acc: var(--landing-dawn-2); }
    .door.in .book { animation-play-state: running; }
    .cov {
      position: relative; display: block; aspect-ratio: 16 / 9; overflow: hidden;
      border: 3px solid var(--landing-floe); border-bottom-width: 0;
      border-radius: var(--radius-sm, 8px) var(--radius-sm, 8px) 0 0;
      background: var(--landing-night-panel); transform-origin: 50% 100%; transition: transform 0.22s ease;
    }
    .cov img { position: absolute; inset: 0; display: block; width: 100%; height: 100%; object-fit: cover; }
    .gen {
      position: absolute; inset: 0; display: grid; place-items: center; color: var(--landing-on-night);
      background: linear-gradient(140deg, color-mix(in srgb, var(--acc) 62%, var(--landing-sky-top)), var(--landing-sky-low));
    }
    .gen svg { width: 34%; max-width: 72px; height: auto; fill: currentColor; opacity: 0.9; }
    /* the plank runs past each book by half a gap, so a row reads as one shelf */
    .plank {
      display: block; flex: none; height: 9px; margin: 0 calc(var(--gap) / -2);
      background: var(--landing-floe); box-shadow: 0 4px 0 var(--landing-floe-shade);
    }
    .book:last-child .plank { border-top-right-radius: 5px; border-bottom-right-radius: 5px; }
    .lbl { display: flex; flex-direction: column; gap: 1px; min-width: 0; padding: 13px 2px 0; }
    .lbl b { font-family: var(--font-heading); font-weight: var(--fw-strong, 700); font-size: 1rem; line-height: 1.2; overflow-wrap: anywhere; }
    .lbl i { font-style: normal; font-size: 0.875rem; line-height: 1.3; color: var(--landing-on-night-soft); }
    /* the last place on the shelf is the way in: an igloo door with the light on */
    .gate { --span: var(--s2, 1); grid-column: span var(--span); }
    .gate .cov {
      aspect-ratio: auto; height: 0; overflow: visible; border: 0; border-radius: 0; background: none;
      padding-bottom: calc((100% - (var(--span) - 1) * var(--gap)) / var(--span) * 0.5625);
    }
    .igloo {
      position: absolute; left: 50%; bottom: 0; height: 100%; aspect-ratio: 1.56 / 1; max-width: 100%;
      transform: translateX(-50%); overflow: hidden; border-radius: 50% 50% 0 0 / 100% 100% 0 0;
      background: repeating-linear-gradient(0deg, transparent 0 15px, var(--landing-floe-shade) 15px 17px), var(--landing-floe);
    }
    .igloo::before {
      content: ''; position: absolute; left: 25%; right: 25%; top: 27%; bottom: 0;
      border-radius: 50% 50% 0 0 / 62% 62% 0 0;
      background: radial-gradient(95% 95% at 50% 100%, var(--landing-dawn-3), var(--landing-dawn-2) 48%, var(--landing-dawn-1));
      box-shadow: 0 0 0 4px var(--landing-floe-shade);
      animation: fs-lamp 3.6s ease-in-out infinite;
    }
    .igloo svg {
      position: absolute; left: 50%; bottom: 14%; width: 22%; max-width: 34px; height: auto;
      transform: translateX(-50%); fill: var(--landing-on-cta); transition: transform 0.18s ease;
    }
    .chips { display: flex; flex-wrap: wrap; align-content: center; gap: 10px; min-width: 0; }
    .chip {
      display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 16px 0 13px;
      border: var(--border-w, 2px) solid var(--landing-night-edge); border-radius: var(--radius-pill, 999px);
      background: var(--landing-night-panel);
      font-family: var(--font-heading); font-weight: var(--fw-strong, 700); font-size: 1rem;
    }
    .chip i { flex: none; width: 10px; height: 10px; border-radius: 50%; background: var(--landing-aurora-2); }
    .chip:nth-child(5n + 2) i { background: var(--landing-dawn-1); }
    .chip:nth-child(5n + 3) i { background: var(--landing-aurora-1); }
    .chip:nth-child(5n + 4) i { background: var(--landing-aurora-3); }
    .chip:nth-child(5n + 5) i { background: var(--landing-dawn-2); }
    .dgo, .sgo {
      display: inline-flex; align-items: center; justify-content: center; gap: 9px;
      min-height: 52px; padding: 0 28px; border-radius: var(--radius-pill, 999px);
      background: var(--landing-cta); color: var(--landing-on-cta); box-shadow: 0 4px 0 var(--landing-cta-lip);
      font-family: var(--font-heading); font-weight: var(--fw-strong, 700); font-size: 1.1rem;
    }
    .dgo svg, .sgo svg { flex: none; width: 20px; height: 20px; fill: currentColor; transition: transform 0.18s ease; }
    /* ---- the sync door: bring a profile over from another device ---- */
    .sync {
      position: relative; display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0;
      border-radius: var(--radius-xl, 28px);
      color: var(--landing-on-night); text-decoration: none; cursor: pointer; -webkit-tap-highlight-color: transparent;
      box-shadow: 0 6px 0 var(--landing-sea-deep);
      transition: transform 0.14s ease, box-shadow 0.14s ease;
    }
    .sync:focus-visible { outline: var(--focus-ring, 3px solid var(--primary-color)); outline-offset: 4px; }
    .sync:active { transform: translateY(3px); box-shadow: 0 3px 0 var(--landing-sea-deep); }
    /* the inner panel clips the sea, which runs past the picture to every edge */
    .sin {
      --pad: 16px;
      position: relative; isolation: isolate; overflow: hidden; display: grid;
      grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr auto;
      padding: 24px var(--pad) 22px; border-radius: inherit;
      border: var(--border-w, 2px) solid var(--landing-night-edge);
      background: linear-gradient(180deg, var(--landing-sky-top) 0%, var(--landing-sky-mid) 62%, var(--landing-sky-low) 100%);
    }
    .sin::before {
      content: ''; position: absolute; inset: 0; z-index: -1;
      background:
        radial-gradient(1.6px 1.6px at 7% 9%, var(--landing-star) 98%, transparent),
        radial-gradient(1.2px 1.2px at 22% 27%, var(--landing-star) 98%, transparent),
        radial-gradient(1.8px 1.8px at 38% 6%, var(--landing-star) 98%, transparent),
        radial-gradient(1.2px 1.2px at 52% 38%, var(--landing-star) 98%, transparent),
        radial-gradient(1.5px 1.5px at 66% 11%, var(--landing-star) 98%, transparent),
        radial-gradient(1.2px 1.2px at 81% 31%, var(--landing-star) 98%, transparent),
        radial-gradient(1.8px 1.8px at 93% 7%, var(--landing-star) 98%, transparent),
        radial-gradient(1.3px 1.3px at 12% 47%, var(--landing-star) 98%, transparent),
        radial-gradient(1.4px 1.4px at 88% 52%, var(--landing-star) 98%, transparent);
    }
    .sin::after {
      content: ''; position: absolute; z-index: -1; inset: -18% -10% 42% 18%;
      background:
        radial-gradient(52% 52% at 34% 46%, color-mix(in srgb, var(--landing-aurora-2) 24%, transparent), transparent 72%),
        radial-gradient(46% 46% at 74% 56%, color-mix(in srgb, var(--landing-aurora-1) 22%, transparent), transparent 72%);
      animation: fs-aurora 16s ease-in-out infinite alternate;
    }
    .shead { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: flex-start; gap: 6px; min-width: 0; }
    .stitle { max-width: 19ch; font-size: clamp(1.5rem, 5.6vw, 1.85rem); }
    .sline { margin-top: 2px; max-width: 34ch; font-size: 1.05rem; line-height: 1.4; color: var(--landing-on-night-soft); }
    .sline b { color: var(--landing-on-night); font-weight: var(--fw-strong, 700); }
    .sscene { position: relative; align-self: end; margin: 8px calc(-1 * var(--pad)) 0; aspect-ratio: 560 / 320; }
    .ssea {
      position: absolute; left: -200vw; right: -200vw; top: 81.9%; height: 300vh;
      background: linear-gradient(180deg, var(--landing-sea), var(--landing-sea-deep) 84px);
    }
    .sart { position: relative; display: block; width: 100%; height: 100%; overflow: visible; }
    .s-fl { fill: var(--landing-floe); } .s-fs { fill: var(--landing-floe-shade); }
    .s-berg { fill: var(--landing-berg); opacity: 0.55; }
    .s-scr { fill: var(--landing-sky-top); }
    .s-c1 { fill: var(--landing-dawn-1); } .s-c2 { fill: var(--landing-aurora-2); } .s-c3 { fill: var(--landing-aurora-3); }
    .s-ink { fill: var(--landing-on-night); } .s-soft { fill: var(--landing-on-night-soft); opacity: 0.6; }
    .s-trk { fill: var(--landing-night-edge); } .s-ok { fill: var(--landing-explorer); }
    .s-gold { fill: var(--landing-display-grad-1); }
    .s-rip { fill: none; stroke: var(--landing-berg); stroke-width: 3; stroke-linecap: round; opacity: 0.5; }
    .s-ref { fill: color-mix(in srgb, var(--landing-dawn-2) 45%, transparent); }
    .s-halo { fill: none; stroke: color-mix(in srgb, var(--landing-dawn-2) 20%, transparent); stroke-width: 16; stroke-linecap: round; }
    .s-flow { fill: none; stroke: var(--landing-dawn-3); stroke-width: 5; stroke-linecap: round; stroke-dasharray: 0.1 15; }
    .s-bad { fill: var(--landing-sky-top); stroke-width: 3; }
    .s-b1 { stroke: var(--landing-dawn-1); } .s-b2 { stroke: var(--landing-aurora-2); } .s-bg { stroke: var(--landing-display-grad-1); }
    .s-deep { display: none; }
    .s-tok, .s-fill { transform-box: fill-box; }
    /* still picture (reduced motion): the new device is part filled, one star lit */
    .s-fill { transform-origin: 0 50%; transform: scaleX(0.55); }
    .s-s2, .s-s3 { opacity: 0.28; }
    .sync.in .s-flow { animation: fs-flow 5s linear infinite; }
    .sync.in .s-tok { animation: fs-float 3.4s ease-in-out infinite; }
    .sync.in .s-tok.t2 { animation-delay: -1.1s; }
    .sync.in .s-tok.t3 { animation-delay: -2.2s; }
    .sync.in .s-fill { animation: fs-fill 6s ease-in-out infinite; }
    .sync.in .s-s2 { animation: fs-lit 6s linear infinite; }
    .sync.in .s-s3 { animation: fs-lit2 6s linear infinite; }
    /* Quill and the lamp share one box, so the lamp is drawn in Quill's own units */
    .scar {
      position: absolute; left: 35%; top: 30.9%; width: 25%; aspect-ratio: 240 / 300;
      transition: transform 0.3s var(--ease-spring, ease);
    }
    .sync .quill .qwing { animation: none; transform: rotate(-50deg); }
    .sglow {
      position: absolute; left: 105.4%; top: 77.3%; width: 88%; aspect-ratio: 1; border-radius: 50%;
      transform: translate(-50%, -50%);
      background: radial-gradient(closest-side, color-mix(in srgb, var(--landing-dawn-2) 62%, transparent), transparent);
      animation: fs-glow 3.2s ease-in-out infinite;
    }
    .slamp { position: absolute; inset: 0; display: block; width: 100%; height: 100%; overflow: visible; animation: fs-carry 3.2s ease-in-out infinite; }
    .l-gold { fill: var(--landing-display-grad-1); }
    .l-ring, .l-frame { fill: none; stroke: var(--landing-display-grad-1); stroke-width: 3; }
    .l-glass { fill: var(--landing-dawn-3); }
    .l-fl1 { fill: var(--landing-cta); } .l-fl2 { fill: var(--landing-display-grad-1); }
    .sgo { position: relative; z-index: 1; margin-top: 12px; }
    @media (max-width: 599.98px) {
      .book:nth-child(odd) .plank { border-top-left-radius: 5px; border-bottom-left-radius: 5px; }
      .book:nth-child(even) .plank { border-top-right-radius: 5px; border-bottom-right-radius: 5px; }
    }
    @media (hover: hover) {
      .door:hover { transform: translateY(-3px); box-shadow: 0 9px 0 var(--landing-sea-deep); }
      .door:hover:active { transform: translateY(3px); box-shadow: 0 3px 0 var(--landing-sea-deep); }
      .door:hover .peek, .door:hover .paw { transform: translateY(-10px); }
      .door:hover .paw { transform: translateY(-2px); }
      .door:hover .book:nth-child(odd) .cov { transform: rotate(-1.6deg); }
      .door:hover .book:nth-child(even) .cov { transform: rotate(1.6deg); }
      .door:hover .gate .cov { transform: none; }
      .door:hover .dgo svg { transform: translateX(4px); }
      .door:hover .igloo svg { transform: translateX(-50%) translateY(-4px); }
      .sync:hover { transform: translateY(-3px); box-shadow: 0 9px 0 var(--landing-sea-deep); }
      .sync:hover:active { transform: translateY(3px); box-shadow: 0 3px 0 var(--landing-sea-deep); }
      .sync:hover .scar { transform: translate(6%, -3%); }
      .sync:hover .sgo svg { transform: translateX(4px); }
      .top a.dev:hover, .acts a.dev:hover { border-color: var(--landing-on-night-soft); }
      .allc:hover { border-color: var(--landing-on-night-soft); }
      .allc:hover .arr { transform: translateX(3px); }
    }
    /* the hero's own way to Discover: wide screens only */
    .allc { display: none; }

    .foot { margin: 0; padding: 22px var(--gut) 34px; text-align: center; color: var(--text-muted); font-size: 1rem; }
    .foot a {
      display: inline-flex; align-items: center; min-height: 44px; padding: 0 6px;
      color: var(--primary-text, var(--primary-color)); font-weight: var(--fw-strong, 700); text-underline-offset: 3px;
    }

    @media (min-width: 600px) {
      :host { --gut: 20px; }
      .door { --gap: 18px; padding: 30px 26px 28px; gap: 24px; }
      .shelf { grid-template-columns: repeat(3, minmax(0, 1fr)); row-gap: 24px; }
      .book:nth-child(3n + 1) .plank { border-top-left-radius: 5px; border-bottom-left-radius: 5px; }
      .book:nth-child(3n) .plank { border-top-right-radius: 5px; border-bottom-right-radius: 5px; }
      .gate { --span: var(--s3, 1); }
      .dgo, .sgo { justify-self: start; }
      .lbl b { font-size: 1.05rem; }
      .wall { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 22px 18px; }
      /* an odd number of posters: the first one is the lead, two columns wide, picture beside text */
      .wall li.lead { grid-column: span 2; }
      .lead .poster { flex-direction: row; align-items: stretch; }
      .lead .stage { flex: 0 0 60%; justify-content: center; padding: 14px 18px 32px; }
      .lead .stage::after { height: 84px; }
      .lead .sun { width: 56px; height: 56px; top: 14px; right: 22px; }
      .lead .txt { justify-content: center; padding: 16px 20px 18px 22px; }
      .lead .badge { width: 38px; height: 38px; }
      .lead .subj { font-size: 1.02rem; }
      .lead .hook { font-size: clamp(1.45rem, 2.5vw, 1.95rem); line-height: 1.18; margin-top: 12px; }
      .lead .act { margin-top: 0; padding-top: 20px; }
      .lead .go { min-height: 50px; padding: 0 22px 0 26px; font-size: 1.14rem; }
    }
    /* between a phone and a desktop the sync door is a band: words left, picture right */
    @media (min-width: 600px) and (max-width: 1023.98px) {
      .sin {
        --pad: 26px; grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr); grid-template-rows: 1fr auto;
        column-gap: 12px; padding: 30px var(--pad) 26px;
      }
      .shead { grid-column: 1; grid-row: 1; }
      .sgo { grid-column: 1; grid-row: 2; margin: 20px 0 34px; }
      .sscene { grid-column: 2; grid-row: 1 / 3; margin: 0 calc(-1 * var(--pad)) -26px 0; }
    }
    /* room in the top line (a tablet and up, or a phone on its side): the chip lives there */
    @media (min-width: 768px), (min-width: 600px) and (max-height: 520px) {
      .top a.dev { display: inline-flex; }
      .acts a.dev { display: none; }
    }
    @media (min-width: 900px) {
      .sky { padding-bottom: 0; }
      .sky::after { display: block; }
      .hero {
        flex-direction: row-reverse; align-items: flex-end; gap: 24px;
        width: 100%; max-width: var(--wall-max); margin: 0 auto; padding: 0 var(--gut) var(--sea-h);
      }
      .copy { flex: 1 1 54%; align-self: center; margin: 0; padding: 6px 0 22px; text-align: left; background: none; box-shadow: none; }
      .art { flex: 1 1 46%; height: clamp(180px, 24vh, 250px); height: clamp(180px, 24dvh, 250px); }
      .art .sea { display: none; }
      .berg { bottom: 0; height: min(56%, 130px); }
      .berg.l { left: 2%; }
      .berg.r { right: 0; height: min(40%, 92px); }
      .planet { right: 12%; }
      .perch { height: 96%; margin-bottom: -7px; }
      h1 { margin: 0; max-width: 15ch; font-size: clamp(2.3rem, 3.6vw, 3.1rem); }
      .sub { margin: 10px 0 0; max-width: none; font-size: 1.15rem; }
      .acts { justify-content: flex-start; margin-top: 18px; }
      .wall { margin-top: -44px; }
    }
    @media (min-width: 1024px) {
      :host { --gut: 24px; }
      /* two doors side by side: the library keeps its one-column order (words, shelves, button) */
      .doorwrap { padding-top: 76px; grid-template-columns: minmax(0, 1.9fr) minmax(0, 1fr); gap: 22px; }
      .door { --gap: 20px; gap: 26px; padding: 34px 32px 32px; align-content: space-between; }
      .dhead { gap: 8px; }
      .dtitle { font-size: clamp(2rem, 2.9vw, 2.5rem); max-width: none; }
      .dcount { font-size: 1.15rem; }
      .chips { gap: 12px; }
      .sin { --pad: 26px; padding: 34px var(--pad) 30px; }
      .stitle { font-size: clamp(1.7rem, 2.3vw, 2rem); }
      .sline { font-size: 1.1rem; }
      .sscene { align-self: center; margin-top: 12px; }
      .s-deep { display: inline; }
      .sgo { margin-top: 14px; }
      .chip { min-height: 48px; padding: 0 20px 0 16px; font-size: 1.1rem; }
      .peek { width: 104px; top: -62px; }
      .paw.l { right: calc(clamp(22px, 9%, 120px) + 80px); }
      .allc {
        display: inline-flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 18px 0 14px;
        border: var(--border-w, 2px) solid var(--landing-night-edge); border-radius: var(--radius-pill, 999px);
        background: var(--landing-night-panel); color: var(--landing-on-night); text-decoration: none;
        font-family: var(--font-heading); font-weight: var(--fw-strong, 700); font-size: 1.05rem;
        transition: border-color 0.14s ease;
      }
      .allc:focus-visible { outline: 3px solid var(--landing-on-night); outline-offset: 3px; }
      .allc .spines { flex: none; width: 26px; height: 24px; }
      .allc .spines .a { fill: var(--landing-aurora-1); }
      .allc .spines .b { fill: var(--landing-dawn-2); }
      .allc .spines .c { fill: var(--landing-aurora-3); }
      .allc .n {
        padding-left: 10px; border-left: 2px solid var(--landing-night-edge);
        font-family: var(--font-family, sans-serif); font-weight: 400; font-size: 0.9rem; color: var(--landing-on-night-soft);
        animation: fs-fade 0.4s ease both;
      }
      .allc .arr { flex: none; width: 18px; height: 18px; fill: currentColor; transition: transform 0.18s ease; }
      .wall { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 22px; }
      .lead .stage { flex-basis: 62%; padding: 16px 22px 36px; }
    }

    /* a phone on its side: one short hero row, so the posters start in view */
    @media (min-width: 600px) and (max-height: 520px) {
      :host { --sea-h: 34px; }
      .sky { padding-bottom: 0; }
      .sky::after { display: block; }
      .top { padding-top: 0; }
      .hero {
        flex-direction: row-reverse; align-items: flex-end; gap: 16px;
        width: 100%; max-width: var(--wall-max); margin: 0 auto; padding: 0 var(--gut) var(--sea-h);
      }
      .copy { flex: 1 1 62%; align-self: center; margin: 0; padding: 0 0 8px; text-align: left; background: none; box-shadow: none; }
      .art { flex: 1 1 38%; height: 100px; }
      .art .sea { display: none; }
      .berg { bottom: 0; height: 58px; }
      .berg.l { left: 0; }
      .berg.r { right: 0; height: 42px; }
      .planet { top: 0; right: 10%; width: 34px; }
      .perch { height: 98%; margin-bottom: -5px; }
      h1 { margin: 0; max-width: none; font-size: clamp(1.5rem, 3.4vw, 1.9rem); }
      .sub { margin: 4px 0 0; max-width: none; font-size: 1rem; line-height: 1.3; }
      .acts { justify-content: flex-start; gap: 10px; margin-top: 8px; padding-bottom: 0; }
      .tour { min-height: 44px; padding: 0 22px; }
      .wall { margin-top: -22px; }
      /* the lead poster must fit a 390 px high screen with its label: a smaller picture, the words get the room */
      .lead .stage { flex-basis: 46%; padding: 12px 16px 26px; }
      .lead .stage::after { height: 70px; }
    }

    @keyframes fs-fade { from { opacity: 0; } }
    @keyframes fs-shelve { from { opacity: 0; transform: translateY(-16px) rotate(-3deg); } }
    @keyframes fs-lamp { 50% { filter: brightness(1.12); } }
    @keyframes fs-rise { from { opacity: 0; transform: translateY(18px); } }
    @keyframes fs-aurora { from { transform: translateX(-4%); opacity: 0.75; } to { transform: translateX(4%); opacity: 1; } }
    @keyframes fs-twinkle { 0%, 100% { opacity: 0.25; transform: scale(0.7); } 50% { opacity: 1; transform: scale(1); } }
    @keyframes fs-bob { 50% { transform: translateY(-2.5%); } }
    @keyframes fs-blink { 0%, 44%, 50%, 100% { transform: scaleY(1); } 47% { transform: scaleY(0.08); } }
    @keyframes fs-wave { 50% { transform: rotate(-11deg); } }
    @keyframes fs-flow { to { stroke-dashoffset: -151; } }
    @keyframes fs-float { 50% { transform: translateY(-5px); } }
    @keyframes fs-fill { 0% { transform: scaleX(0.1); } 45%, 100% { transform: scaleX(1); } }
    @keyframes fs-lit { 0%, 45% { opacity: 0.28; } 55%, 100% { opacity: 1; } }
    @keyframes fs-lit2 { 0%, 62% { opacity: 0.28; } 72%, 100% { opacity: 1; } }
    @keyframes fs-carry { 50% { transform: translateY(-2.24%); } }
    @keyframes fs-pa { 0%, 14% { opacity: 0; transform: scale(0.4); } 22%, 93% { opacity: 1; transform: none; } 100% { opacity: 0; transform: none; } }
    @keyframes fs-pb { 0%, 38% { opacity: 0; transform: scale(0.4); } 46%, 93% { opacity: 1; transform: none; } 100% { opacity: 0; transform: none; } }
    @keyframes fs-pc { 0%, 62% { opacity: 0; transform: scale(0.4); } 70%, 93% { opacity: 1; transform: none; } 100% { opacity: 0; transform: none; } }
    @keyframes fs-da { 0%, 3% { stroke-dashoffset: 1; opacity: 0; } 4% { stroke-dashoffset: 1; opacity: 1; } 16%, 93% { stroke-dashoffset: 0; opacity: 1; } 100% { stroke-dashoffset: 0; opacity: 0; } }
    @keyframes fs-db { 0%, 27% { stroke-dashoffset: 1; opacity: 0; } 28% { stroke-dashoffset: 1; opacity: 1; } 40%, 93% { stroke-dashoffset: 0; opacity: 1; } 100% { stroke-dashoffset: 0; opacity: 0; } }
    @keyframes fs-dc { 0%, 51% { stroke-dashoffset: 1; opacity: 0; } 52% { stroke-dashoffset: 1; opacity: 1; } 64%, 93% { stroke-dashoffset: 0; opacity: 1; } 100% { stroke-dashoffset: 0; opacity: 0; } }
    @keyframes fs-ra { 0%, 3% { opacity: 0; transform: scale(0.3); } 8% { opacity: 0.9; } 18%, 100% { opacity: 0; transform: scale(1.25); } }
    @keyframes fs-rb { 0%, 27% { opacity: 0; transform: scale(0.3); } 32% { opacity: 0.9; } 42%, 100% { opacity: 0; transform: scale(1.25); } }
    @keyframes fs-rc { 0%, 51% { opacity: 0; transform: scale(0.3); } 56% { opacity: 0.9; } 66%, 100% { opacity: 0; transform: scale(1.25); } }
    @keyframes fs-fog { 0%, 16% { opacity: 1; transform: none; } 34%, 93% { opacity: 0; transform: translateX(-18px); } 100% { opacity: 1; transform: none; } }
    @keyframes fs-glow { 50% { transform: translate(-50%, -50%) scale(1.16); opacity: 0.8; } }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation: none !important; transition: none !important; }
      .poster:hover, .poster:active, .poster:hover .sun, .poster:hover .go svg { transform: none; }
      .door:hover, .door:hover .cov, .door:hover .peek, .door:hover .paw, .door:hover .dgo svg { transform: none; }
      .door:hover .igloo svg { transform: translateX(-50%); }
      .sync:hover, .sync:hover .scar, .sync:hover .sgo svg { transform: none; }
    }
  `;

  constructor() {
    super();
    this._cfg = null;
    this._loadFail = false;
    this._restoreY = null;
    this._restored = false;
    this._warmed = false;
    this._io = null;
    this._idle = 0;
    this._door = doorCache;
    this._doorIn = false;
    this._doorIo = null;
    this._doorAsked = false;
    this._syncIn = false;
    this._syncIo = null;
  }

  connectedCallback() {
    super.connectedCallback();
    this._restoreY = readScroll();
    this._restored = false;
    if (!this._cfg) this._load();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._io?.disconnect();
    this._io = null;
    this._doorIo?.disconnect();
    this._doorIo = null;
    this._doorAsked = false;
    this._syncIo?.disconnect();
    this._syncIo = null;
    if (this._idle) {
      if (typeof cancelIdleCallback === 'function') cancelIdleCallback(this._idle);
      clearTimeout(this._idle);
      this._idle = 0;
    }
    this._warmed = false;
  }

  async _load() {
    try {
      const cfg = await firstVisit.landingConfig();
      const cards = (cfg.cards || []).filter((c) => c?.id && c?.continue?.manifestUrl);
      this._cfg = { ...cfg, cards };
    } catch (e) {
      console.error('[first-screen] landing.json not loaded', e);
      this._loadFail = true;
    }
  }

  /** The element that scrolls this page: the window, or a scrolling ancestor when a shell hosts the screen. */
  _scroller() {
    let n = this;
    while (n) {
      n = n.parentNode || n.host || null;
      if (n instanceof Element && n !== document.documentElement && n !== document.body) {
        const oy = getComputedStyle(n).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n;
      }
    }
    return null;
  }

  _scrollY() {
    const s = this._scroller();
    return s ? s.scrollTop : (window.scrollY || document.documentElement.scrollTop || 0);
  }

  _scrollTo(y) {
    const s = this._scroller();
    if (s) s.scrollTop = y;
    else window.scrollTo(0, y);
  }

  /** Loader hand-off: Quill starts where the boot loader drew it (screen centre) and settles on the floe. */
  firstUpdated() {
    if (this._restoreY !== null) return; // back from a mini-lesson: no entrance
    const q = this.renderRoot.querySelector('.quill');
    if (!q || typeof q.animate !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = q.getBoundingClientRect();
    if (!r.height) return;
    const dx = innerWidth / 2 - (r.left + r.width / 2);
    const dy = innerHeight / 2 - 14.5 - (r.top + r.height / 2);
    const s = 112 / r.height;
    q.animate([
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + s + ')' },
      { transform: 'none' },
    ], { duration: 620, easing: 'cubic-bezier(0.3, 1.25, 0.5, 1)' });
  }

  updated() {
    if (!this._cfg?.cards?.length) return;
    if (!this._restored) {
      this._restored = true;
      const y = this._restoreY;
      // Pictures reserve their box (aspect-ratio), so the wall has its full height before they load.
      if (y !== null) requestAnimationFrame(() => this._scrollTo(y));
    }
    if (!this._warmed) {
      this._warmed = true;
      this._afterIdle(() => { this._startWarm(); this._startDoor(); });
    }
  }

  /**
   * The course list behind the door: asked for after idle (on Save-Data or 2g only
   * when the door comes into view). The books drop onto the shelf when the door is seen.
   */
  _startDoor() {
    this._startSync();
    const el = this.renderRoot.querySelector('.door');
    if (!el) return;
    const c = navigator.connection;
    const slow = !!c && (c.saveData === true || /(^|-)2g$/.test(c.effectiveType || ''));
    const ask = () => {
      if (this._doorAsked || this._door) return;
      this._doorAsked = true;
      import('./discoverDoor.js').then((m) => m.loadDoor()).then((d) => {
        if (!d) return;
        doorCache = d;
        if (this.isConnected) this._door = d;
      }).catch(() => { /* the chips stay */ });
    };
    if (!slow) ask();
    if (typeof IntersectionObserver !== 'function') { this._doorIn = true; ask(); return; }
    this._doorIo = new IntersectionObserver((entries) => {
      if (!entries.some((en) => en.isIntersecting)) return;
      this._doorIo?.disconnect();
      this._doorIo = null;
      this._doorIn = true;
      ask();
    }, { threshold: 0.12 });
    this._doorIo.observe(el);
  }

  /**
   * The sync door moves when it is seen itself, not when the library door is:
   * Back can restore the scroll straight onto it, with the library door out of view.
   */
  _startSync() {
    const el = this.renderRoot.querySelector('.sync');
    if (!el || this._syncIn || this._syncIo) return;
    if (typeof IntersectionObserver !== 'function') { this._syncIn = true; return; }
    this._syncIo = new IntersectionObserver((entries) => {
      if (!entries.some((en) => en.isIntersecting)) return;
      this._syncIo?.disconnect();
      this._syncIo = null;
      this._syncIn = true;
    }, { threshold: 0.12 });
    this._syncIo.observe(el);
  }

  _toDiscover(e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    try { sessionStorage.setItem(SCROLL_KEY, String(Math.round(this._scrollY()))); } catch { /* private mode */ }
  }

  /** A cover that does not load: the next address for it, else the drawn tile under it. */
  _coverFail(e, book) {
    const img = e.target;
    const k = Number(img.dataset.k || 0) + 1;
    if (book.covers[k]) { img.dataset.k = String(k); img.src = book.covers[k]; }
    else img.remove();
  }

  _countLine(door) {
    if (!door) return html`Every course is <b>free</b>.`;
    return html`<b>${plural(door.courses, 'course', 'courses')}</b>, ${plural(door.modules, 'module', 'modules')}, all free`;
  }

  _doorBand(cards) {
    const door = this._door;
    const arrow = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.2 5l-1.4 1.4 4.6 4.6H4v2h12.4l-4.6 4.6 1.4 1.4 7-7z"/></svg>`;
    const books = door?.books || [];
    const n = books.length;
    const subjects = door ? [] : subjectsOf(cards);
    const label = door
      ? 'See all courses: ' + plural(door.courses, 'course', 'courses') + ', ' + plural(door.modules, 'module', 'modules') + ', all free'
      : 'See all courses. Every course is free.';
    return html`
      <div class="doorwrap">
        <a class="door ${this._doorIn ? 'in' : ''} ${door ? '' : 'bare'}" href=${DOOR_HASH} aria-label=${label}
          @click=${(e) => this._toDiscover(e)}>
          <span class="dbg" aria-hidden="true"></span>
          <span class="peek" aria-hidden="true">${this._quill()}</span>
          <span class="paw l" aria-hidden="true"></span><span class="paw r" aria-hidden="true"></span>
          <span class="dhead">
            <span class="dkick">The course library</span>
            <h2 class="dtitle">Pick what you want to learn</h2>
            <span class="dcount">${this._countLine(door)}</span>
          </span>
          ${door ? html`
            <span class="shelf" style="--s2:${2 - (n % 2)};--s3:${3 - (n % 3)}">
              ${books.map((b, i) => html`
                <span class="book" style="--i:${i}">
                  <span class="cov">
                    <span class="gen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5.5C5.5 4.3 8.6 4.4 11 6v13c-2.4-1.5-5.5-1.6-8-.5zM21 5.5C18.500 4.300 15.400 4.400 13 6v13c2.400-1.500 5.500-1.600 8-.5z"/></svg></span>
                    ${b.covers[0] ? html`<img src=${b.covers[0]} data-k="0" alt="" loading="lazy" decoding="async"
                      @error=${(e) => this._coverFail(e, b)}>` : ''}
                  </span>
                  <span class="plank"></span>
                  <span class="lbl"><b>${b.title}</b><i>${plural(b.modules, 'module', 'modules')}</i></span>
                </span>`)}
              <span class="book gate" style="--i:${n}">
                <span class="cov"><span class="igloo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l7 7-1.400 1.400L13 7.800V20h-2V7.800l-4.600 4.600L5 11z"/></svg></span></span>
                <span class="plank"></span>
                <span class="lbl"><b>Go in</b><i>${door.courses > n ? plural(door.courses - n, 'more course', 'more courses') : 'Every module is inside'}</i></span>
              </span>
            </span>` : subjects.length ? html`
            <span class="chips">${subjects.map((s) => html`<span class="chip"><i></i>${s}</span>`)}</span>` : ''}
          <span class="dgo">See all courses${arrow}</span>
        </a>
        ${this._syncDoor(arrow)}
      </div>`;
  }

  /**
   * The sync door: one link to onboarding's "another device" step. That step
   * pairs with a code (typed, or its QR) from the device already in use and
   * brings name, class, courses and progress; both devices must be online.
   */
  _syncDoor(arrow) {
    const star = GLYPH.practice;
    const arc = 'M84 192Q272 0 456 204';
    return html`
        <a class="sync ${this._syncIn ? 'in' : ''}" href=${SYNC_HASH} @click=${(e) => this._toDiscover(e)}
          aria-label="Link my devices: bring your name, courses and progress here with a code from your other device">
          <span class="sin">
            <span class="shead">
              <span class="skick">On a new device?</span>
              <h2 class="stitle">Already learning on another device?</h2>
              <span class="sline">Bring your <b>name, courses and progress</b> here, with a code from that device.</span>
            </span>
            <span class="sscene" aria-hidden="true">
              <span class="ssea"></span>
              <svg class="sart" viewBox="0 60 560 320">
                <path class="s-halo" d="${arc}"></path><path class="s-flow" d="${arc}"></path>
                <path class="s-berg" d="M146 324L174 284 188 300 204 288 228 324Z"/>
                <ellipse class="s-fs" cx="96" cy="327" rx="86" ry="13"/><ellipse class="s-fl" cx="96" cy="321" rx="86" ry="13"/>
                <ellipse class="s-fs" cx="266" cy="333" rx="76" ry="12"/><ellipse class="s-fl" cx="266" cy="327" rx="76" ry="12"/>
                <ellipse class="s-fs" cx="458" cy="327" rx="104" ry="14"/><ellipse class="s-fl" cx="458" cy="321" rx="104" ry="14"/>
                <ellipse class="s-fl" cx="184" cy="346" rx="15" ry="4"/><ellipse class="s-fl" cx="356" cy="354" rx="12" ry="3.5"/>
                <path class="s-rip" d="M24 354h22M136 364h26M392 364h30M500 352h24"/>
                <ellipse class="s-ref" cx="344" cy="344" rx="22" ry="4"/>
                <g class="s-deep">
                  <ellipse class="s-ref" cx="344" cy="360" rx="15" ry="3.5"/><ellipse class="s-ref" cx="344" cy="375" rx="10" ry="3"/><ellipse class="s-ref" cx="344" cy="389" rx="6" ry="2.5"/>
                  <ellipse class="s-fs" cx="462" cy="424" rx="38" ry="7"/><ellipse class="s-fl" cx="462" cy="420" rx="38" ry="7"/>
                  <ellipse class="s-fs" cx="112" cy="408" rx="24" ry="5"/><ellipse class="s-fl" cx="112" cy="405" rx="24" ry="5"/>
                  <ellipse class="s-fl" cx="262" cy="436" rx="13" ry="3.5"/>
                  <path class="s-rip" d="M196 398h24M388 392h20M516 400h22M30 432h22M330 452h26M410 456h20"/>
                </g>
                <g transform="rotate(-7 96 318)">
                  <rect class="s-fs" x="68" y="198" width="64" height="120" rx="12"/>
                  <rect class="s-fl" x="64" y="196" width="64" height="122" rx="12"/>
                  <rect class="s-scr" x="70" y="203" width="52" height="106" rx="7"/>
                  <circle class="s-c2" cx="83" cy="220" r="8"/>
                  <rect class="s-ink" x="96" y="214" width="20" height="5" rx="2.5"/><rect class="s-soft" x="96" y="223" width="13" height="4" rx="2"/>
                  <rect class="s-trk" x="77" y="238" width="38" height="7" rx="3.5"/><rect class="s-ok" x="77" y="238" width="27" height="7" rx="3.5"/>
                  <path class="s-gold" transform="translate(77.5 250.5) scale(0.46)" d="${star}"></path>
                  <path class="s-gold" transform="translate(90.5 250.5) scale(0.46)" d="${star}"></path>
                  <path class="s-gold" transform="translate(103.5 250.5) scale(0.46)" d="${star}"></path>
                  <rect class="s-c1" x="77" y="277" width="17" height="22" rx="3"/><rect class="s-c3" x="98" y="277" width="17" height="22" rx="3"/>
                </g>
                <rect class="s-fl" x="388" y="206" width="140" height="98" rx="9"/>
                <rect class="s-scr" x="395" y="213" width="126" height="82" rx="5"/>
                <circle class="s-c2" cx="414" cy="234" r="10"/>
                <rect class="s-ink" x="431" y="227" width="40" height="6" rx="3"/><rect class="s-soft" x="431" y="238" width="26" height="5" rx="2.5"/>
                <rect class="s-trk" x="405" y="254" width="106" height="9" rx="4.5"/><rect class="s-ok s-fill" x="405" y="254" width="106" height="9" rx="4.5"/>
                <path class="s-gold" transform="translate(420.5 271) scale(0.625)" d="${star}"></path>
                <path class="s-gold s-s2" transform="translate(450.5 271) scale(0.625)" d="${star}"></path>
                <path class="s-gold s-s3" transform="translate(480.5 271) scale(0.625)" d="${star}"></path>
                <rect class="s-fl" x="364" y="303" width="188" height="12" rx="6"/><rect class="s-fs" x="364" y="310" width="188" height="5" rx="2.5"/><rect class="s-fs" x="441" y="303" width="34" height="4" rx="2"/>
                <g transform="translate(167 127)"><g class="s-tok"><circle class="s-bad s-b2" r="15"/><circle class="s-c2" cy="-3.5" r="4"/><path class="s-c2" d="M-7.5 8c0-4.2 3.3-6.5 7.5-6.5s7.5 2.3 7.5 6.5z"/></g></g>
                <g transform="translate(271 99)"><g class="s-tok t2"><circle class="s-bad s-bg" r="17"/><path class="s-gold" transform="translate(-10.5 -10.5) scale(0.875)" d="${star}"></path></g></g>
                <g transform="translate(375 133)"><g class="s-tok t3"><circle class="s-bad s-b1" r="15"/><path class="s-c1" transform="translate(-9 -9) scale(0.75)" d="${GLYPH.other}"></path></g></g>
              </svg>
              <span class="scar">
                <span class="sglow"></span>
                ${this._quill()}
                <svg class="slamp" viewBox="0 0 240 300">
                  <g transform="translate(253 176) scale(1.3) translate(-253 -176)">
                  <circle class="l-ring" cx="253" cy="183" r="7"/>
                  <rect class="l-glass" x="238" y="198" width="30" height="42" rx="6"/>
                  <path class="l-fl1" d="M253 205c6 8 9 12 9 17a9 9 0 0 1-18 0c0-5 3-9 9-17z"/>
                  <path class="l-fl2" d="M253 217c3 4 4.5 6 4.5 8.5a4.5 4.5 0 0 1-9 0c0-2.5 1.5-4.5 4.5-8.5z"/>
                  <rect class="l-frame" x="238" y="198" width="30" height="42" rx="6"/>
                  <path class="l-gold" d="M240 199h26l-5-9h-16z"/>
                  <rect class="l-gold" x="234" y="239" width="38" height="8" rx="4"/>
                  </g>
                </svg>
              </span>
            </span>
            <span class="sgo">Link my devices${arrow}</span>
          </span>
        </a>`;
  }

  _afterIdle(fn) {
    const run = () => { this._idle = 0; if (this.isConnected) fn(); };
    requestAnimationFrame(() => {
      if (!this.isConnected) return;
      if (typeof requestIdleCallback === 'function') this._idle = requestIdleCallback(run, { timeout: 4000 });
      else this._idle = setTimeout(run, IDLE_FALLBACK_MS);
    });
  }

  /** After first paint and idle: the player chain and the first two mini-lessons; the rest when half in view. */
  _startWarm() {
    const cards = this._cfg?.cards || [];
    cards.slice(0, WARM_FIRST).forEach(warm);
    if (typeof IntersectionObserver !== 'function') return;
    this._io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        this._io?.unobserve(en.target);
        const card = cards.find((c) => c.id === en.target.dataset.id);
        if (card) warm(card);
      }
    }, { threshold: 0.5 });
    for (const a of this.renderRoot.querySelectorAll('.poster')) this._io.observe(a);
  }

  _open(card, e) {
    // A modified click (new tab, new window) is the browser's business.
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    try { sessionStorage.setItem(SCROLL_KEY, String(Math.round(this._scrollY()))); } catch { /* private mode */ }
    if (typeof firstVisit.openTry === 'function') firstVisit.openTry(card);
    else window.location.hash = tryHash(card);
  }

  _poster(c, i, lead) {
    const src = c.poster ? appUrl('showcase/' + c.poster) : '';
    const mins = Number(c.minutes) > 0 ? Math.round(Number(c.minutes)) : 2;
    const kind = kindOf(c);
    // What the card is, in plain words: landing.json "what" (the title stands in when a card has none).
    const what = t(c.what) || (t(c.hook) ? t(c.title) : '');
    const gain = t(c.what?.end);
    return html`
      <li class=${lead ? 'lead' : ''}>
        <a class="poster" href=${tryHash(c)} data-id=${c.id} data-k=${kind} style="--i:${i}"
          @click=${(e) => this._open(c, e)}
          @pointerenter=${() => warm(c)}
          @focus=${() => warm(c)}>
          <span class="stage">
            <span class="sun" aria-hidden="true"></span>
            <span class=${what ? 'strip w' : 'strip'}>
              ${t(c.feature) ? html`<span class="feat"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${GLYPH.spark}"></path></svg>${t(c.feature)}</span>` : ''}
              ${what ? html`<span class="fwhat">${what}</span>` : ''}
            </span>
            <span class="shot">
              ${src ? html`<img src=${src} alt="" width="800" height="533" decoding="async"
                loading=${i < 3 ? 'eager' : 'lazy'} fetchpriority=${i === 0 ? 'high' : 'auto'}>` : ''}
              ${what ? html`<span class="rv" aria-hidden="true">
                <span class="rvl">${what}</span>
                <span class="rvh">${HINTS[c.what?.hint] || HINTS.spark}</span>
                <span class="rvf"><svg viewBox="0 0 24 24"><path d="${GLYPH.clock}"></path></svg><span><b>About ${mins} min.</b> ${gain}</span></span>
              </span>` : ''}
            </span>
          </span>
          <span class="txt">
            <span class="meta">
              <span class="badge" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${GLYPH[kind] || GLYPH.other}"></path></svg></span>
              <span class="subj">${t(c.tag)}</span>
            </span>
            <h2 class="hook">${t(c.hook) || t(c.title)}</h2>
            <span class="act">
              <span class="go">Try it<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.2 5l-1.4 1.4 4.6 4.6H4v2h12.4l-4.6 4.6 1.4 1.4 7-7z"/></svg></span>
              <span class="mins"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${GLYPH.clock}"></path></svg>about ${mins} min</span>
            </span>
          </span>
        </a>
      </li>`;
  }

  /** Quill, from the same shapes as the boot loader (index.html). */
  _quill() {
    return html`
          <svg class="quill" viewBox="0 0 240 300">
            <g class="qbob">
              <path class="qb" d="M86 240h13v20H86zM141 240h13v20h-13zM52 150Q18 168 28 222 54 218 68 188Z"/>
              <path class="qb qwing" d="M188 150Q222 168 212 222 186 218 172 188Z"/>
              <ellipse class="qd" cx="92.5" cy="266" rx="20" ry="10"/><ellipse class="qd" cx="147.5" cy="266" rx="20" ry="10"/>
              <path class="qa" d="M120 18C172 18 198 64 196 124 194 188 162 252 120 256 78 252 46 188 44 124 42 64 68 18 120 18ZM110 22q-2-12 6-15-1 9 4 12zM126 21q3-11 12-10-6 6-3 11z"/>
              <ellipse class="qc" cx="120" cy="186" rx="48" ry="60"/>
              <path class="qg qtail" d="M168 182l22 10q13 30-8 46-6-18-21-36z"/>
              <path class="qf" d="M64 168Q120 200 176 168L184 192Q120 222 56 192Z"/>
              <circle class="qh" cx="74" cy="130" r="18"/><circle class="qh" cx="166" cy="130" r="18"/>
              <g class="qeyes">
                <ellipse class="qc" cx="100" cy="104" rx="18" ry="20"/><ellipse class="qc" cx="140" cy="104" rx="18" ry="20"/>
                <circle class="qi" cx="102" cy="108" r="8"/><circle class="qi" cx="138" cy="108" r="8"/>
                <circle class="qc" cx="99" cy="104" r="3"/><circle class="qc" cx="135" cy="104" r="3"/>
              </g>
              <path class="qd" d="M101 130Q120 148 139 130 134 154 120 154 106 154 101 130Z"/>
            </g>
          </svg>`;
  }

  _art() {
    const spark = 'M0 -7L1.6 -1.6 7 0 1.6 1.6 0 7 -1.6 1.6 -7 0 -1.6 -1.6Z';
    return html`
      <div class="art" aria-hidden="true">
        <svg class="planet" viewBox="0 0 64 64"><circle class="p1" cx="32" cy="32" r="17"/><path class="p2" d="M3 39C1 33 22 22 37 21c14-1 25 2 24 5-1 5-17 12-32 15-14 2-25 2-26-2zm8-2c3 2 13 1 22-2 11-3 21-8 21-10-2-2-12-1-23 2-10 3-20 8-20 10z"/></svg>
        <svg class="spark s1" viewBox="-7 -7 14 14"><path d="${spark}"></path></svg>
        <svg class="spark s2" viewBox="-7 -7 14 14"><path d="${spark}"></path></svg>
        <svg class="spark s3" viewBox="-7 -7 14 14"><path d="${spark}"></path></svg>
        <svg class="berg l" viewBox="0 0 150 100"><path class="b1" d="M0 100L34 30 58 58 84 8 150 100Z"/><path class="b2" d="M84 8L96 100H150Z"/></svg>
        <svg class="berg r" viewBox="0 0 150 100"><path class="b1" d="M0 100L52 22 80 52 104 34 150 100Z"/><path class="b2" d="M52 22L70 100H0Z"/></svg>
        <div class="sea"></div>
        <div class="perch">
          <div class="floe"></div>
          ${this._quill()}
        </div>
      </div>`;
  }

  render() {
    const cfg = this._cfg;
    const cards = cfg?.cards || [];
    // An odd count leaves a hole in 2 and 3 columns; a two-column lead poster closes it.
    const lead = cards.length > 1 && cards.length % 2 === 1;
    // One value in showcase/landing.json; no link when it is not a web address.
    const orgUrl = /^https?:\/\//.test(cfg?.orgUrl || '') ? cfg.orgUrl : '';
    const door = this._door;
    return html`
      <section class="sky">
        <div class="skybg"></div>
        <header class="top">
          <span class="brand">CoAuthor</span>
          <span class="nav">
            <a class="dev" href=${SYNC_HASH} @click=${(e) => this._toDiscover(e)}>
              <svg viewBox="0 0 26 24" aria-hidden="true"><rect class="a" x="9" y="3" width="16" height="12" rx="2.5"/><rect class="a" x="7" y="16.5" width="19" height="3" rx="1.5"/><rect class="b" x="1.5" y="8" width="9" height="15" rx="2.5"/></svg>
              Already learning on another device?</a>
            ${orgUrl ? html`<a href=${orgUrl}>Parent or teacher?</a>` : ''}
          </span>
        </header>
        <div class="hero">
          ${this._art()}
          <div class="copy">
            <h1>${t(cfg?.title) || 'Learn by doing, not by watching'}</h1>
            <p class="sub">${t(cfg?.subtitle) || 'Predict, solve step by step, and get your answer checked on your phone.'}</p>
            <div class="acts">
              <a class="tour" href="#/welcome">Show me around</a>
              <a class="dev" href=${SYNC_HASH} @click=${(e) => this._toDiscover(e)}>
                <svg viewBox="0 0 26 24" aria-hidden="true"><rect class="a" x="9" y="3" width="16" height="12" rx="2.5"/><rect class="a" x="7" y="16.5" width="19" height="3" rx="1.5"/><rect class="b" x="1.5" y="8" width="9" height="15" rx="2.5"/></svg>
                Already learning on another device?</a>
              ${cards.length ? html`<a class="allc" href=${DOOR_HASH} @click=${(e) => this._toDiscover(e)}>
                <svg class="spines" viewBox="0 0 26 24" aria-hidden="true"><rect class="a" x="1" y="4" width="6" height="18" rx="1.5"/><rect class="b" x="9" y="1" width="6" height="21" rx="1.5"/><path class="c" d="M17.300 6.800l5-1.400a1.500 1.500 0 0 1 1.800 1l3.700 13.500-7.900 2.200-3.700-13.500a1.500 1.500 0 0 1 1.100-1.800z" transform="translate(-2.500 0)"/></svg>
                <span>See all courses</span>
                ${door ? html`<span class="n">${plural(door.courses, 'course', 'courses')}, all free</span>` : ''}
                <svg class="arr" viewBox="0 0 24 24" aria-hidden="true"><path d="M13.2 5l-1.4 1.400 4.600 4.600H4v2h12.400l-4.600 4.600 1.400 1.400 7-7z"/></svg>
              </a>` : ''}
            </div>
            ${this._loadFail ? html`<p class="note" role="alert">The examples did not load. Show me around still works.</p>` : ''}
          </div>
        </div>
      </section>
      <ul class="wall" role="list">
        ${cards.map((c, i) => this._poster(c, i, lead && i === 0))}
      </ul>
      ${cards.length ? this._doorBand(cards) : ''}
      ${cards.length ? html`<p class="foot">Not sure where to start? <a href="#/welcome">Show me around</a></p>` : ''}
    `;
  }
}

if (!customElements.get('first-screen')) customElements.define('first-screen', FirstScreen);
