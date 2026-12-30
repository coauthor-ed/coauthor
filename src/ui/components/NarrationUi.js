import { LitElement, html, css, nothing } from 'lit';
import { captionPhrases, phraseAt, wordSpans, rectsOverlap, clampCaptionPos } from '../../core/narration/narrationModel.js';
export { rectsOverlap, clampCaptionPos };
import { NARRATION_RATES } from '../../engines/lesson/NarrationPacer.js';
import { loadMathlive } from '../../core/mathliveConfig.js';
import { hasBrandPiece } from './LookSlots.js';
import { COMIC_SIDE_CAP_MAX } from '../../core/comic/comicPanels.js';
import { tr } from '../../core/i18nProvider.js';
import { iconAutoplay, iconHome } from '../icons/navIcons.js';
import { EventBus } from '../../core/EventBus.js';
import { SIM_ACTIVITY } from '../../core/components/simActivity.js';

/** Focus mode (Q-105): the pace button's names for FOCUS_RATES. */
const PACE_NAMES = new Map([[0.8, 'Slow'], [1, 'Medium'], [1.25, 'Fast']]);
/** ...and its icon: one, two or three chevrons. */
const PACE_ICONS = new Map([[0.8, 'pace1'], [1, 'pace2'], [1.25, 'pace3']]);
/** MathRenderer's macro table (bare \dots), for a caption's math-span. */
const MATH_MACROS = JSON.stringify({ dots: '\\ldots' });

/**
 * Narrated lessons, the view half (PLAN.md W1). Both elements only render a
 * NarrationPacer's published state and hand the learner's presses back to
 * it; the pacing itself lives with the engine (invariant 8).
 *
 *   <narration-strip>     the slim control strip that stands in LessonSession's
 *                         bottom action bar while narrated: play/pause,
 *                         previous/next beat, the beat-segment scrubber, speed,
 *                         the narrator voice (only when the lesson offers more
 *                         than one, Q-43), mute, presenter mode, captions
 *                         and a key list (Q-90; on a phone in a "More"
 *                         menu with the speed) and "Read instead". It fades out while playing and
 *                         comes back on any pointer, key or touch, on pause and
 *                         on a wait; its height stays reserved, so nothing moves.
 *   <narration-captions>  the caption overlay: the current phrase with the
 *                         word being spoken highlighted. Placed in the scene's
 *                         freeRect() if it reports one, else in the letterbox
 *                         band the picture leaves, else above the scene on a
 *                         portrait phone, else over the foot of the picture.
 *                         A text slide shows none (its prose lights the word
 *                         in place); a question docks it below itself if that
 *                         fits, else at the top, clear of the options, and
 *                         drops it while waiting for an answer.
 *                         It also shows the slide title for about 3 s when a
 *                         slide opens (titles are shown, never spoken), in
 *                         room beside or above the picture and never over it,
 *                         and the "Your turn" hint with Skip while a beat
 *                         waits for the learner to act in the scene.
 *
 * Focus mode (Q-105, `state.focus`): the same two elements with no audio.
 * The strip (pilot 2026-11-26) is Back, Next (primary), the scrubber, the
 * lesson's Autoplay toggle (the reading pace beside it while it is on), Flag
 * and "Read instead" (no play/pause: learner-paced, nothing runs; no voice,
 * mute, presenter, captions or key list); the caption renders the pacer's
 * phrase whole, in normal ink (no word highlight), from the beat's own
 * markdown (math through MathLive, bold, italic, code) with the beat heading
 * as a small kicker above the phrase, and shows nothing on a card the
 * learner works (`state.quiet`).
 *
 * Colours are theme tokens only (--narr-* in theme.css, light and dark;
 * plain's look.css re-values the tokens they are built from).
 */

const ICONS = {
  // the lesson's "Flag this slide" pennant (uiIcons iconFlag), Q-131
  flag: html`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 21V4"/><path d="M5.5 4.5h11.2l-2.4 4 2.4 4H5.5"/></svg>`,
  play: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor"/></svg>`,
  pause: html`<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/></svg>`,
  prev: html`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 5v14M18 6l-8 6 8 6z"/></svg>`,
  next: html`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 5v14M6 6l8 6-8 6z"/></svg>`,
  // a speaking head: the narrator's voice (Q-43)
  voice: html`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8.5" r="3.6"/><path d="M2.8 20c.7-3.4 3.2-5.2 6.2-5.2s5.5 1.8 6.2 5.2"/><path d="M17.4 6.6a4 4 0 0 1 0 5M20 4.4a7 7 0 0 1 0 9.4"/></svg>`,
  // Q-90: sound on / muted, presenter (a screen on a stand), captions, more
  sound: html`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke-width="1.6"/><path d="M15.5 9a4 4 0 0 1 0 6M18.2 6.4a7.5 7.5 0 0 1 0 11.2"/></svg>`,
  muted: html`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor" stroke-width="1.6"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>`,
  presenter: html`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3.5" width="18" height="11.5" rx="1.5"/><path d="M12 15v3.5M8 21l4-2.5 4 2.5M7.5 11l3-3 2 2 4-4"/></svg>`,
  captions: html`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10.5 10.2a2.4 2.4 0 1 0 0 3.6M17 10.2a2.4 2.4 0 1 0 0 3.6"/></svg>`,
  more: html`<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><circle cx="5.5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="18.5" cy="12" r="2"/></svg>`,
  // Focus reading pace (Q-105 r3): one, two or three chevrons, like a speed
  // level. Same stroke weight as prev/next; the button's label names the pace.
  pace1: html`<svg class="pace-ic" viewBox="0 0 30 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 6l6 6-6 6"/></svg>`,
  pace2: html`<svg class="pace-ic" viewBox="0 0 30 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6l6 6-6 6M15 6l6 6-6 6"/></svg>`,
  pace3: html`<svg class="pace-ic" viewBox="0 0 30 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6l6 6-6 6M11.5 6l6 6-6 6M19 6l6 6-6 6"/></svg>`,
  read: html`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5.5h6a3 3 0 0 1 3 3V19a2.5 2.5 0 0 0-2.5-2.5H3zM21 5.5h-6a3 3 0 0 0-3 3V19a2.5 2.5 0 0 1 2.5-2.5H21z"/></svg>`,
  // Compact Focus's More menu (owner r10): the beat's whole text; the scene's own tools (two sliders)
  lines: html`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M5 7h14M5 12h14M5 17h9"/></svg>`,
  tools: html`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h9M17 8h3M4 16h3M11 16h9"/><circle cx="15" cy="8" r="2.2"/><circle cx="9" cy="16" r="2.2"/></svg>`,
  // Focus Back / Next (pilot 2026-11-26): plain arrows, as the lesson's own bar has
  back: html`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>`,
  fwd: html`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>`,
};

/**
 * How the caption splits a beat into phrases at this window size (captionPhrases
 * options): a phone-width box gets shorter phrases, so a caption stays two
 * lines; a short landscape screen one line, sized to the box. LessonSession
 * hands the same rule to a Focus pacer (its `phrasing`), so Next steps the
 * phrases the caption shows.
 */
export function captionPhraseOpts() {
  if (typeof window === 'undefined') return {};
  if (window.innerHeight < 500) return { maxWords: 9, maxChars: Math.max(36, Math.floor(Math.min(window.innerWidth - 96, 760) / 10)) };
  return window.innerWidth < 480 ? { maxWords: 10, maxChars: 64 } : {};
}

/** Focus's side-by-side layout (Q-105 r3): a short landscape screen (a phone on its side). */
const focusLandscape = () => typeof window !== 'undefined' && window.innerHeight <= 500 && window.innerWidth > window.innerHeight;
/** A phone held upright: the room for a caption is the band under the scene. */
const portraitPhone = () => typeof window !== 'undefined' && window.innerHeight > window.innerWidth && window.innerWidth <= 600;
/** Type steps a caption may take on a portrait phone to fit under the scene (2026-11-28), never under MIN_CAP_PX. */
const FIT_STEPS = [1, 0.93, 0.87];
const MIN_CAP_PX = 14;

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Shared by both elements: follows one pacer, re-renders on its state. */
const PacerFollower = (Base) => class extends Base {
  static properties = { pacer: { attribute: false }, _s: { state: true } };
  updated(changed) {
    super.updated?.(changed);
    if (changed.has('pacer')) {
      this._unsub?.();
      this._unsub = this.pacer ? this.pacer.subscribe((s) => { this._s = s; }) : null;
    }
  }
  disconnectedCallback() { super.disconnectedCallback(); this._unsub?.(); this._unsub = null; }
};

// ── the control strip ─────────────────────────────────────────────────────

export class NarrationStrip extends PacerFollower(LitElement) {
  static properties = {
    canBack: { type: Boolean },
    /** Presenter captions off (Q-90): LessonSession owns it, the strip shows it. */
    capOff: { type: Boolean },
    /** The key list popover (Q-90), opened by "?" here or the ? key. */
    helpOpen: { type: Boolean },
    /** Focus is the only view here (the comic look on a phone, Q-106 r3): no "Read instead". */
    focusLocked: { type: Boolean },
    canNarrate: { type: Boolean }, // Focus locked (comic) and the lesson has narration: Listen instead of Read instead
    /** Focus: a Home button in the row (comic Focus on a phone held sideways, owner r8/r9; LessonSession shows it). */
    home: { type: Boolean },
    /** Focus on a short landscape screen (owner r10): one compact row, Back, Next and a More menu (Autoplay, Full text, Scene tools, Listen, Flag, Home). */
    compact: { type: Boolean, reflect: true },
    /** ...and that row at the foot of the side column beside the panel (owner r9/r10): the progress line sits over it. */
    side: { type: Boolean, reflect: true },
    /** Compact: the caption can show the beat whole ("Full text" in the More menu), and whether it does now. */
    canFull: { type: Boolean },
    full: { type: Boolean },
    /** Compact: the slide's scene has tools of its own ({ open }), offered in the More menu; null for none. */
    tools: { attribute: false },
    /** Hide the Flag button in contexts without feedback reporting (e.g. #/taste). */
    noFlag: { type: Boolean },
    _idle: { state: true },
    _more: { state: true },
  };

  static styles = css`
    :host { display: block; }
    .strip {
      position: relative;
      display: flex; align-items: center; gap: var(--space-2, 8px);
      min-height: 44px; box-sizing: border-box;
      transition: opacity var(--motion-base, 220ms) ease-out;
    }
    :host([idle]) .strip { opacity: 0.42; }
    :host([idle]) .strip:focus-within { opacity: 1; }
    button {
      flex: none; display: inline-grid; place-items: center; gap: 6px;
      min-width: 44px; height: 44px; padding: 0 10px; box-sizing: border-box;
      border: var(--rule-w, 2px) solid var(--border-color); border-radius: var(--radius-pill, 999px);
      background: var(--bg-surface); color: var(--text-main);
      box-shadow: var(--lip, 0 3px 0) var(--border-color);
      font: inherit; font-family: var(--font-ui); font-weight: var(--fw-strong, 700); font-size: 0.92rem;
      cursor: pointer;
    }
    button:active { transform: translateY(2px); box-shadow: none; }
    button:disabled { opacity: 0.4; cursor: default; transform: none; box-shadow: var(--lip, 0 3px 0) var(--border-color); }
    button:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset, 2px); }
    button svg { width: 20px; height: 20px; display: block; }
    .play { min-width: 52px; background: var(--primary-color); border-color: var(--primary-color); color: var(--on-primary); box-shadow: var(--lip, 0 3px 0) var(--narr-play-lip); }
    .play svg { width: 22px; height: 22px; }
    .play.cont { display: inline-flex; align-items: center; gap: 6px; padding: 0 14px 0 10px; }
    .read { display: inline-flex; align-items: center; padding: 0 14px; }
    /* Q-131: flag this slide, a quiet icon button (no lip, muted ink) */
    .flag { min-width: 40px; padding: 0 8px; border-color: transparent; background: none; box-shadow: none; color: var(--text-muted); }
    .flag:hover { color: var(--text-main); border-color: var(--border-color); }
    .rate { min-width: 58px; font-variant-numeric: tabular-nums; }
    .pace { min-width: 52px; padding: 0 10px; }
    .pace svg.pace-ic { width: 27px; height: 22px; }
    .voice { display: inline-flex; align-items: center; gap: 6px; padding: 0 12px 0 10px; max-width: 13em; }
    .voice .vk { color: var(--text-muted); font-weight: var(--fw-medium, 500); }
    .voice .vn { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .scrub {
      flex: 1 1 auto; min-width: 60px; height: 44px; display: flex; align-items: center; gap: 2px;
      cursor: pointer; touch-action: none;
    }
    .seg {
      position: relative; flex: 1 1 0; height: 8px; min-width: 3px; border-radius: 4px;
      background: var(--narr-track); overflow: hidden;
    }
    .seg.block-start { margin-left: 4px; }
    .seg.block-start:first-child { margin-left: 0; }
    .seg > i { position: absolute; inset: 0 auto 0 0; width: 0; background: var(--narr-fill); border-radius: inherit; }
    .seg.past > i { width: 100%; }
    .seg.now { height: 12px; }
    .wait {
      flex: none; font-size: 0.85rem; color: var(--text-muted); white-space: nowrap;
      font-family: var(--font-ui);
    }
    .lbl { white-space: nowrap; }
    /* Explore pause (Focus autoplay): a calm status over the beat line (it
       takes no room in the row), and the autoplay button's countdown ring. */
    .scrub { position: relative; }
    .xpl {
      position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 1;
      padding: 2px 10px; border-radius: var(--radius-pill, 999px);
      background: var(--bg-surface); color: var(--text-muted); border: 1px solid var(--narr-track);
      font-family: var(--font-ui); font-size: 0.78rem; font-weight: var(--fw-medium, 500); line-height: 1.3;
      white-space: nowrap; pointer-events: none;
    }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .xpl-ring { width: 20px; height: 20px; overflow: visible; }
    .xpl-ring circle { fill: none; stroke-width: 2.6; }
    .xpl-ring .trk { stroke: var(--narr-track); }
    .xpl-ring .run {
      stroke: var(--narr-fill); stroke-linecap: round; stroke-dasharray: 100; stroke-dashoffset: 0;
      transform: rotate(-90deg); transform-origin: 12px 12px;
      animation: xpl-ring var(--xpl-ms, 2000ms) linear forwards;
    }
    .strip .play.xplr .xpl-ring .trk { stroke: color-mix(in srgb, currentColor 30%, transparent); }
    .strip .play.xplr .xpl-ring .run { stroke: currentColor; }
    @keyframes xpl-ring { to { stroke-dashoffset: 100; } }
    @media (prefers-reduced-motion: reduce) { .xpl-ring .run { animation: none; } }
    /* Q-90: mute, presenter, captions and keys. A pressed toggle is filled. */
    button.tg[aria-pressed="true"] { background: var(--primary-light, var(--bg-surface)); border-color: var(--primary-color); color: var(--primary-color); }
    .keys { font-size: 1.05rem; min-width: 40px; }
    .more { display: none; }
    .pop {
      position: absolute; right: 0; bottom: calc(100% + 10px); z-index: 5;
      min-width: 240px; max-width: min(360px, calc(100vw - 24px)); box-sizing: border-box;
      padding: 10px 12px; border-radius: var(--radius-md, 12px);
      background: var(--bg-surface); color: var(--text-main);
      border: 1px solid var(--border-color); box-shadow: var(--shadow-md);
      font-family: var(--font-ui); font-size: 0.86rem; line-height: 1.35;
    }
    .pop h3 { margin: 0 0 6px; font-size: 0.9rem; font-weight: var(--fw-strong, 700); }
    .pop dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 0; }
    .pop dt { font-weight: var(--fw-strong, 700); white-space: nowrap; }
    .pop dd { margin: 0; color: var(--text-muted); }
    .pop p { margin: 8px 0 0; color: var(--text-muted); }
    .menu { display: grid; gap: 6px; min-width: 210px; }
    .menu button { display: flex; justify-content: flex-start; gap: 10px; width: 100%; height: 44px; }
    @media (max-width: 900px) and (min-width: 601px) { .read .lbl { display: none; } }
    @media (max-width: 600px) {
      /* A phone in portrait: the beat timeline gets its own thin row above
         the buttons, so it has the full width and nothing is clipped at 320. */
      .strip { flex-wrap: wrap; gap: 2px 4px; }
      .scrub { order: -1; flex: 1 1 100%; min-width: 0; height: 24px; }
      button { min-width: 40px; padding: 0 8px; }
      .rate { margin-left: auto; min-width: 44px; padding: 0 6px; }
      .read { padding: 0 8px; }
      .read .lbl, .wait, .voice .vk { display: none; }
      /* Q-90: speed, mute, presenter, captions and keys move into the More
         menu, so the row keeps its width (one row at 360 px, as before). */
      .strip > .tg, .strip > .keys, .strip > .rate { display: none; }
      /* Q-131: the narrated row is full on a phone, so Flag moves into More (Focus keeps it inline). */
      .strip:not(.focus) > .flag { display: none; }
      .more { display: inline-grid; margin-left: auto; }
      .menu .rate { margin-left: 0; min-width: 0; padding: 0 10px; }
      /* the voice keeps its name on a phone (a clear label), with a smaller icon */
      .voice { padding: 0 8px 0 6px; gap: 4px; max-width: 7.5em; }
      .voice svg { width: 18px; height: 18px; }
      /* Focus (Q-105): no More menu; the pace stays in the row. */
      .strip.focus > .rate { display: inline-grid; }
      .strip.focus > .pace { min-width: 52px; padding: 0 8px; }
    }
    /* Focus (pilot 2026-11-26): Back, the scrubber, Autoplay (+ pace), Flag,
       Read instead, and Next as the primary button at the row's end. */
    .strip.focus .go { display: inline-flex; align-items: center; gap: 8px; min-width: 112px; padding: 0 16px 0 20px;
      background: var(--primary-color); border-color: var(--border-color); color: var(--on-primary); box-shadow: var(--lip, 0 3px 0) var(--border-color); }
    /* One button family (owner 2026-11-26): Back, Autoplay, Flag and Next share
       the 44 px height, the ink rule and the flat lip; only Next is filled. */
    .strip.focus > .flag { min-width: 44px; padding: 0; border-color: var(--border-color); background: var(--bg-surface); color: var(--text-main); box-shadow: var(--lip, 0 3px 0) var(--border-color); }
    .strip.focus > .flag:hover { border-color: var(--border-color); }
    .strip.focus .go.skip { min-width: 88px; background: var(--bg-surface); border-color: var(--border-color); color: var(--text-main); box-shadow: var(--lip, 0 3px 0) var(--border-color); }
    .strip.focus .go:disabled { opacity: 0.45; }
    .strip.focus .auto { display: inline-flex; align-items: center; gap: 6px; padding: 0 12px; }
    .strip.focus .auto svg { width: 16px; height: 16px; }
    .strip.focus .auto svg.xpl-ring { width: 20px; height: 20px; margin: -2px; }
    .strip.focus > .home { min-width: 44px; padding: 0; }
    /* Compact Focus (owner r10, a phone held sideways): one row of three,
       Back, Next and More; all else is in the More menu. Autoplay running
       adds its pause button and Next drops its label, so the row keeps its width. */
    .strip.focus.cmp { gap: 5px; flex-wrap: nowrap; justify-content: flex-end; }
    .strip.focus.cmp > .scrub { height: 44px; min-width: 40px; margin-right: 6px; }
    .strip.focus.cmp > .scrub .seg { height: 4px; border-radius: 2px; }
    .strip.focus.cmp > .scrub .seg.now { height: 6px; border-radius: 3px; }
    .strip.focus.cmp > .back, .strip.focus.cmp > .more, .strip.focus.cmp > .auto { display: inline-grid; min-width: 44px; width: 44px; padding: 0; margin: 0; }
    .strip.focus.cmp > .go { min-width: 88px; padding: 0 10px 0 13px; gap: 5px; margin-left: 0; justify-content: center; white-space: nowrap; }
    .strip.focus.cmp > .go.ico { min-width: 44px; width: 44px; padding: 0; }
    .strip.focus.cmp > .go.ico .lbl { display: none; }
    .strip.focus.cmp > .more[aria-expanded="true"] { background: var(--primary-light, var(--bg-surface)); }
    .strip.focus.cmp > .wait { font-size: 0.8rem; }
    /* The More menu: a flat list in one lipped card, opening upward from the row's end. */
    .pop.fm {
      right: 0; bottom: calc(100% + 8px); min-width: 0; width: max-content; max-width: min(280px, calc(100vw - 16px));
      max-height: calc(100vh - 76px); overflow-y: auto; overscroll-behavior: contain;
      display: grid; gap: 2px; padding: 6px; border-radius: var(--radius-md, 12px);
      border: var(--rule-w, 2px) solid var(--border-color); box-shadow: var(--lip, 0 3px 0) var(--border-color);
    }
    .pop.fm button {
      display: flex; align-items: center; justify-content: flex-start; gap: 10px; width: 100%; min-width: 0; height: 40px; padding: 0 12px 0 10px;
      border: 0; border-radius: var(--radius-sm, 8px); background: none; box-shadow: none; font-size: 0.9rem; white-space: nowrap;
    }
    .pop.fm button:hover, .pop.fm button:focus-visible { background: var(--primary-light, var(--narr-track)); }
    .pop.fm button:active { transform: none; background: var(--narr-track); }
    .pop.fm button svg { flex: none; width: 18px; height: 18px; }
    .pop.fm button svg.pace-ic { width: 22px; height: 18px; margin: 0 -2px; }
    .pop.fm .st { margin-left: auto; padding-left: 14px; color: var(--text-muted); font-weight: var(--fw-medium, 500); font-size: 0.82rem; }
    .pop.fm [aria-checked="true"] .st { color: var(--primary-color); font-weight: var(--fw-strong, 700); }
    .pop.fm hr { margin: 2px 6px; border: 0; border-top: 1px solid var(--narr-track); }
    /* At the side column's foot (owner r9/r10): the progress line over the row, the row hugging the corner. */
    :host([side]) .strip.focus.cmp { flex-wrap: wrap; gap: 5px; min-height: 0; }
    :host([side]) .strip.focus.cmp > .scrub { order: -1; flex: 1 1 100%; height: 12px; margin: 0 2px 0 0; }
    :host([side]) .strip.focus.cmp > .go:not(.ico) { flex: 1 1 0; min-width: 0; }
    :host([side]) .strip.focus.cmp > .wait { order: -2; flex: 1 1 100%; text-align: right; white-space: normal; line-height: 1.25; }
    :host([data-look="plain"]) .pop.fm { box-shadow: var(--shadow-md); border-width: 1px; border-radius: var(--radius-sm, 6px); }
    @media (max-width: 600px) {
      .strip.focus > .auto .lbl { display: none; }
      .strip.focus > .auto { min-width: 44px; padding: 0; justify-content: center; }
      .strip.focus > .go { margin-left: auto; min-width: 96px; padding: 0 14px 0 18px; }
    }
    :host([data-look="plain"]) .strip.focus .go, :host([data-look="plain"]) .strip.focus .go.skip { box-shadow: none; }
    @media (prefers-reduced-motion: reduce) { .strip { transition: none; } }
    :host([data-look="plain"]) button { border-radius: var(--radius-sm, 6px); box-shadow: none; border-width: 1px; }
    :host([data-look="plain"]) button:active { transform: none; }
    :host([data-look="plain"]) .play { box-shadow: none; }
    :host([data-look="plain"]) .seg { border-radius: 1px; height: 4px; }
    :host([data-look="plain"]) .seg.now { height: 6px; }
    :host([data-look="plain"]) .pop { border-radius: var(--radius-sm, 6px); }
  `;

  constructor() {
    super();
    this.canBack = true;
    this.capOff = false;
    this.helpOpen = false;
    this._more = false;
    this._idle = false;
    this._wake = (e) => {
      this._poke();
      // A tap anywhere else puts the More menu away (it still reaches what it tapped).
      if (this._more && e?.type === 'pointerdown' && !e.composedPath?.().includes(this)) this._more = false;
    };
  }

  connectedCallback() {
    super.connectedCallback();
    for (const ev of ['pointermove', 'pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, this._wake, { passive: true });
  }

  disconnectedCallback() {
    for (const ev of ['pointermove', 'pointerdown', 'keydown', 'touchstart']) window.removeEventListener(ev, this._wake);
    clearTimeout(this._idleTimer);
    if (this._idle) this._calm(false);
    super.disconnectedCallback();
  }

  /** Any sign of the learner: show the strip, and fade it again 2.8 s later while playing. */
  _poke() {
    if (this._idle) { this._idle = false; this.toggleAttribute('idle', false); this._calm(false); }
    clearTimeout(this._idleTimer);
    this._idleTimer = setTimeout(() => {
      const s = this._s;
      // Focus (Q-105) holds for Next at each beat's end: the strip stays awake
      // then, and always while learner-paced (Next is the only way on).
      if (s?.playing && !s.exploring && (!s.waiting || (s.waiting === 'beat' && !s.focus)) && (!s.focus || s.auto) && !this.helpOpen && !this._more) { this._idle = true; this.toggleAttribute('idle', true); this._calm(true); }
    }, 2800);
  }

  /** Calm (spec W1 D29n, page furniture): the narration runs and the learner
   *  is only listening, so the page around the slide may step back. Any sign
   *  of the learner, a pause or a wait ends it. LessonSession applies it. */
  _calm(on) {
    this.dispatchEvent(new CustomEvent('narration-calm', { detail: { calm: !!on }, bubbles: true, composed: true }));
  }

  updated(changed) {
    super.updated(changed);
    if (changed.has('_s')) {
      const s = this._s;
      const before = changed.get('_s');
      // a presenter hold (Q-90) leaves the strip as calm as playing does
      if (!s?.playing || (s.waiting && (s.waiting !== 'beat' || s.focus)) || before?.playing !== s?.playing || s?.exploring) this._poke();
    }
  }

  _act(action, detail = {}) {
    this.dispatchEvent(new CustomEvent('narration-action', { detail: { action, ...detail }, bubbles: true, composed: true }));
  }

  _scrubAt(e) {
    const bar = e.currentTarget;
    const segs = [...bar.querySelectorAll('.seg')];
    const x = e.clientX;
    let i = segs.findIndex((el) => { const r = el.getBoundingClientRect(); return x >= r.left - 2 && x <= r.right + 2; });
    if (i === -1) i = x < (segs[0]?.getBoundingClientRect().left ?? 0) ? 0 : segs.length - 1;
    this.pacer?.seekTimeline(i);
  }

  _scrubKey(e) {
    const s = this._s;
    if (!s) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      const to = Math.max(0, Math.min(s.timeline.length - 1, s.timelineIndex + (e.key === 'ArrowRight' ? 1 : -1)));
      this.pacer?.seekTimeline(to);
    }
  }

  _renderScrub(s) {
    const tl = s.timeline || [];
    const cur = s.timelineIndex;
    const frac = s.durationMs > 0 ? Math.min(1, s.ms / s.durationMs) : 0;
    return html`
      <div class="scrub" role="slider" tabindex="0" aria-label="Beat" aria-valuemin="1"
           aria-valuemax=${tl.length} aria-valuenow=${Math.max(1, cur + 1)}
           aria-valuetext=${`Beat ${Math.max(1, cur + 1)} of ${tl.length}`}
           @click=${(e) => this._scrubAt(e)} @keydown=${(e) => this._scrubKey(e)}>
        ${s.exploring ? html`<span class="xpl" aria-hidden="true">${s.exploreCountdown ? 'Resuming...' : 'Paused while you explore'}</span>` : ''}
        ${tl.map((e, i) => html`<span class="seg ${i < cur ? 'past' : ''} ${i === cur ? 'now' : ''} ${i > 0 && tl[i - 1].blockIndex !== e.blockIndex ? 'block-start' : ''}"
            style="flex-grow:${Math.max(1, Math.round(e.ms / 1000))}"><i style=${i === cur ? `width:${(frac * 100).toFixed(1)}%` : ''}></i></span>`)}
      </div>
      <span class="sr" role="status">${s.exploring ? (s.exploreCountdown ? 'Resuming' : 'Paused while you explore') : ''}</span>`;
  }

  render() {
    const s = this._s;
    if (!s) return nothing;
    const xpl = !!s.exploring;
    const playing = s.playing && !s.waiting && !xpl;
    const cont = s.waiting === 'interact' || s.waiting === 'continue' || s.waiting === 'beat';
    const what = s.focus ? 'reading' : 'narration';
    const playLabel = s.waiting === 'interact' ? 'Skip and continue' : s.waiting === 'continue' ? 'Continue'
      : s.waiting === 'beat' ? 'Next beat' : xpl ? 'Paused while you explore. Resume now' : playing ? `Pause ${what}` : `Play ${what}`;
    const waitText = s.waiting === 'answer' ? 'Answer to continue'
      : s.waiting === 'interact' ? (s.ack ? 'Got it' : 'Your turn: try it on the slide')
        : s.waiting === 'continue' ? 'Read the feedback, then continue'
          : s.waiting === 'beat' ? (s.focus ? '' : 'Held. Next to go on')
            : s.blocked ? 'Tap play to listen' : '';
    if (s.focus) return this._renderFocus(s, { playing, cont, playLabel, waitText });
    const nextRate = NARRATION_RATES[(NARRATION_RATES.indexOf(s.rate) + 1) % NARRATION_RATES.length];
    // Narrator voice (Q-43): shown only when the lesson offers two or more.
    // One press moves to the next voice (with two: the other one); the label
    // names the voice now speaking and the one a press gives.
    const voices = s.voices || [];
    const vi = Math.max(0, voices.findIndex((v) => v.id === s.voice));
    const vNow = voices[vi];
    const vNext = voices[(vi + 1) % (voices.length || 1)];
    return html`
      <div class="strip" role="toolbar" aria-label="Narration">
        <button class="play ${cont ? 'cont' : ''} ${xpl ? 'xplr' : ''}" aria-label=${playLabel} title=${xpl ? 'Resume now' : playLabel} aria-pressed=${playing ? 'true' : 'false'}
                ?disabled=${s.waiting === 'answer'}
                @click=${() => this._act(cont ? 'continue' : xpl ? 'explore-resume' : 'toggle')}>${xpl ? this._xplIcon(s) : (playing ? ICONS.pause : ICONS.play)}${s.waiting === 'continue' ? html`<span class="lbl">Continue</span>` : ''}</button>
        <button aria-label="Previous beat" title="Previous beat" ?disabled=${!this.canBack} @click=${() => this._act('prev')}>${ICONS.prev}</button>
        <button aria-label="Next beat" title="Next beat" @click=${() => this._act('next')}>${ICONS.next}</button>
        ${this._renderScrub(s)}
        ${waitText ? html`<span class="wait" role="status">${waitText}</span>` : ''}
        ${voices.length > 1 ? html`<button class="voice" aria-label=${`Narrator voice: ${vNow.label}. Switch to ${vNext.label}`} title="Narrator voice"
                @click=${() => this._act('voice', { voice: vNext.id })}>${ICONS.voice}<span class="vk">Voice:</span><span class="vn">${vNow.label}</span></button>` : ''}
        <button class="rate" aria-label=${`Speed ${s.rate} times, change to ${nextRate}`} title="Speed"
                @click=${() => this.pacer?.setRate(nextRate)}>${s.rate === 1 ? '1x' : `${s.rate}x`}</button>
        ${this._renderTools(s, false)}
        <button class="more" aria-label="More narration options" title="More" aria-haspopup="true" aria-expanded=${this._more ? 'true' : 'false'}
                @click=${() => { this._more = !this._more; if (this._more && this.helpOpen) this._act('help'); }}>${ICONS.more}</button>
        ${this._flagBtn()}
        <button class="read" aria-label="Read instead" title="Read instead" @click=${() => this._act('read')}>${ICONS.read}<span class="lbl">Read instead</span></button>
        ${this._more ? html`<div class="pop menu" role="menu" aria-label="More narration options">${this._renderTools(s, true)}</div>` : ''}
        ${this.helpOpen ? this._renderHelp(s) : ''}
      </div>
    `;
  }

  /** Flag this slide (Q-131): the lesson pauses the pacer while the sheet is open. */
  _flagBtn() {
    if (this.noFlag) return '';
    const label = tr('feedback.flag_label', 'Flag this slide');
    return html`<button class="flag" aria-label=${label} title=${label} @click=${() => this._act('flag')}>${ICONS.flag}</button>`;
  }

  /** Focus mode's strip (Q-105; pilot 2026-11-26): Back, the scrubber, the
   *  lesson's Autoplay toggle (pace beside it while on), Flag, Read instead,
   *  and Next. No play/pause: learner-paced, nothing runs; autoplay is the toggle. */
  _renderFocus(s, { waitText }) {
    const rates = s.rates || [1];
    const nextRate = rates[(rates.indexOf(s.rate) + 1) % rates.length];
    const pace = PACE_NAMES.get(s.rate) || `${s.rate}x`;
    const ans = s.waiting === 'answer';
    const nextLabel = ans ? 'Skip' : s.waiting === 'continue' ? 'Continue' : 'Next';
    const nextAria = ans ? 'Skip this question' : s.waiting === 'continue' ? 'Continue' : 'Next';
    const autoLabel = s.auto ? 'Autoplay is on: the reading goes on by itself. Turn off' : 'Autoplay: the reading goes on by itself';
    const canBack = this.canBack || s.phrase > 0;
    // Explore pause: the autoplay button resumes at once (a ring counts down its last 2 s).
    const xpl = !!s.exploring;
    const xplLabel = 'Paused while you explore. Resume now';
    const autoAct = () => this._act(xpl ? 'explore-resume' : 'autoplay');
    if (this.compact) {
      const open = !!this._more;
      // Autoplay running: its pause button joins the row (one tap stops it) and Next drops its label.
      return html`
      <div class="strip focus cmp" role="toolbar" aria-label="Focus reading" @keydown=${(e) => { if (e.key === 'Escape' && this._more) { e.stopPropagation(); this._more = false; } }}>
        ${this._renderScrub(s)}
        ${waitText ? html`<span class="wait" role="status">${waitText}</span>` : ''}
        <slot name="lead"></slot>
        <button class="back" aria-label="Back" title="Back" ?disabled=${!canBack} @click=${() => this._act('prev')}>${ICONS.back}</button>
        ${s.auto ? html`<button class="tg auto ${xpl ? 'xplr' : ''}" aria-pressed="true" aria-label=${xpl ? xplLabel : autoLabel} title=${xpl ? 'Resume now' : 'Stop autoplay'} @click=${autoAct}>${xpl ? this._xplIcon(s) : iconAutoplay(true)}</button>` : ''}
        <button class="go ${ans ? 'skip' : ''} ${s.auto ? 'ico' : ''}" aria-label=${nextAria} title=${nextAria} @click=${() => this._act('next')}><span class="lbl">${nextLabel}</span>${ICONS.fwd}</button>
        <button class="more" aria-label="More" title="More" aria-haspopup="menu" aria-expanded=${open ? 'true' : 'false'}
                @click=${() => { this._more = !open; if (!open) this._act('menu'); }}>${ICONS.more}</button>
        ${open ? this._renderFocusMenu(s, { pace, nextRate }) : ''}
      </div>`;
    }
    return html`
      <div class="strip focus" role="toolbar" aria-label="Focus reading">
        <button class="back" aria-label="Back" title="Back" ?disabled=${!canBack} @click=${() => this._act('prev')}>${ICONS.back}</button>
        ${this._renderScrub(s)}
        ${waitText ? html`<span class="wait" role="status">${waitText}</span>` : ''}
        <button class="tg auto ${xpl ? 'xplr' : ''}" aria-pressed=${s.auto ? 'true' : 'false'} aria-label=${xpl ? xplLabel : autoLabel} title=${xpl ? 'Resume now' : 'Autoplay'}
                @click=${autoAct}>${xpl ? this._xplIcon(s) : iconAutoplay(s.auto)}<span class="lbl">Autoplay</span></button>
        ${s.auto ? html`<button class="rate pace" aria-label=${`Reading pace: ${pace}. Change to ${PACE_NAMES.get(nextRate) || nextRate}`} title=${`Reading pace: ${pace}`}
                data-pace=${pace.toLowerCase()}
                @click=${() => this._act('pace', { rate: nextRate })}>${ICONS[PACE_ICONS.get(s.rate)] || pace}</button>` : ''}
        ${this._flagBtn()}
        ${this.home ? html`<button class="home" aria-label="Home" title="Home" @click=${() => this._act('home')}>${iconHome}</button>` : ''}
        ${this.focusLocked ? (this.canNarrate ? html`<button class="read listen" aria-label="Listen: narrate this lesson" title="Listen" @click=${() => this._act('narrate')}>${ICONS.sound}<span class="lbl">Listen</span></button>` : '') : html`<button class="read" aria-label="Read instead: turn Focus off" title="Read instead" @click=${() => this._act('read')}>${ICONS.read}<span class="lbl">Read instead</span></button>`}
        <button class="go ${ans ? 'skip' : ''}" aria-label=${nextAria} title=${nextAria} @click=${() => this._act('next')}><span class="lbl">${nextLabel}</span>${ICONS.fwd}</button>
      </div>
    `;
  }

  /** Explore pause: the autoplay button's icon. A play glyph (it resumes);
   *  in the countdown's last 2 s a ring around it empties until autoplay goes
   *  on (static under reduced motion; the status then reads Resuming...). */
  _xplIcon(s) {
    if (!s.exploreCountdown) return iconAutoplay(false);
    const ms = Math.max(0, Math.round(s.exploreLeftMs ?? 2000));
    return html`<svg class="xpl-ring" viewBox="0 0 24 24" aria-hidden="true" style=${`--xpl-ms:${ms}ms`}>
      <circle class="trk" cx="12" cy="12" r="10" pathLength="100"></circle>
      <circle class="run" cx="12" cy="12" r="10" pathLength="100"></circle>
      <path d="M10 8.2v7.6l5.8-3.8z" fill="currentColor"></path>
    </svg>`;
  }

  /** Compact Focus's More menu (owner r10): what left the row. A pick closes it (the pace stays open, to step through). */
  _renderFocusMenu(s, { pace, nextRate }) {
    const pick = (a, d) => () => { this._more = false; this._act(a, d); };
    const flagLabel = tr('feedback.flag_label', 'Flag this slide');
    const t = this.tools;
    return html`<div class="pop fm" role="menu" aria-label="More">
      <button role="menuitemcheckbox" aria-checked=${s.auto ? 'true' : 'false'} @click=${pick('autoplay')}>${iconAutoplay(false)}<span class="lbl">Autoplay</span><span class="st">${s.auto ? 'On' : 'Off'}</span></button>
      ${s.auto ? html`<button role="menuitem" aria-label=${`Reading pace: ${pace}. Change to ${PACE_NAMES.get(nextRate) || nextRate}`}
          @click=${() => this._act('pace', { rate: nextRate })}>${ICONS[PACE_ICONS.get(s.rate)] || ICONS.pace2}<span class="lbl">Pace</span><span class="st">${pace}</span></button>` : ''}
      ${this.canFull ? html`<button role="menuitemcheckbox" aria-checked=${this.full ? 'true' : 'false'} @click=${pick('fulltext')}>${ICONS.lines}<span class="lbl">Full text</span><span class="st">${this.full ? 'On' : 'Off'}</span></button>` : ''}
      ${t ? html`<button role="menuitemcheckbox" aria-checked=${t.open ? 'true' : 'false'} @click=${pick('tools')}>${ICONS.tools}<span class="lbl">Scene tools</span><span class="st">${t.open ? 'On' : 'Off'}</span></button>` : ''}
      ${this.focusLocked ? (this.canNarrate ? html`<button role="menuitem" @click=${pick('narrate')}>${ICONS.sound}<span class="lbl">Listen</span></button>` : '')
        : html`<button role="menuitem" @click=${pick('read')}>${ICONS.read}<span class="lbl">Read instead</span></button>`}
      <hr aria-hidden="true">
      <button role="menuitem" @click=${pick('flag')}>${ICONS.flag}<span class="lbl">${flagLabel}</span></button>
      <button role="menuitem" @click=${pick('home')}>${iconHome}<span class="lbl">Home</span></button>
    </div>`;
  }

  /** Mute, presenter mode, captions (presenter only) and the key list (Q-90):
   *  inline icon buttons, or labelled rows in the phone's More menu. */
  _renderTools(s, menu) {
    const act = (a) => () => { if (menu) this._more = false; this._act(a); };
    const muteLabel = s.muted ? 'Unmute narration (M)' : 'Mute narration (M)';
    const presLabel = s.presenter ? 'Presenter mode is on: stops after each beat. Turn off' : 'Presenter mode: stop after each beat, for presenting to a class (keys: ?)';
    const capLabel = this.capOff ? 'Show captions (C)' : 'Hide captions (C)';
    const role = menu ? 'menuitemcheckbox' : nothing;
    const nextRate = NARRATION_RATES[(NARRATION_RATES.indexOf(s.rate) + 1) % NARRATION_RATES.length];
    const flagLabel = tr('feedback.flag_label', 'Flag this slide');
    return html`
      ${menu ? html`<button class="mflag" role="menuitem" aria-label=${flagLabel} @click=${act('flag')}>${ICONS.flag}<span class="lbl">${flagLabel}</span></button>` : ''}
      ${menu ? html`<button class="rate" role="menuitem" aria-label=${`Speed ${s.rate} times, change to ${nextRate}`}
              @click=${() => this.pacer?.setRate(nextRate)}><span class="lbl">Speed: ${s.rate === 1 ? '1x' : `${s.rate}x`}</span></button>` : ''}
      <button class="tg" role=${role} aria-label=${muteLabel} title=${muteLabel} aria-pressed=${menu ? nothing : (s.muted ? 'true' : 'false')} aria-checked=${menu ? (s.muted ? 'true' : 'false') : nothing}
              @click=${act('mute')}>${s.muted ? ICONS.muted : ICONS.sound}${menu ? html`<span class="lbl">${s.muted ? 'Unmute' : 'Mute'}</span>` : ''}</button>
      <button class="tg" role=${role} aria-label=${presLabel} title=${presLabel} aria-pressed=${menu ? nothing : (s.presenter ? 'true' : 'false')} aria-checked=${menu ? (s.presenter ? 'true' : 'false') : nothing}
              @click=${act('presenter')}>${ICONS.presenter}${menu ? html`<span class="lbl">Presenter mode${s.presenter ? ': on' : ''}</span>` : ''}</button>
      ${s.presenter ? html`<button class="tg" role=${role} aria-label=${capLabel} title=${capLabel} aria-pressed=${menu ? nothing : (this.capOff ? 'true' : 'false')} aria-checked=${menu ? (this.capOff ? 'true' : 'false') : nothing}
              @click=${act('captions')}>${ICONS.captions}${menu ? html`<span class="lbl">${this.capOff ? 'Show captions' : 'Hide captions'}</span>` : ''}</button>` : ''}
      <button class="keys" role=${menu ? 'menuitem' : nothing} aria-label="Keyboard and remote keys (?)" title="Keyboard and remote keys (?)" aria-expanded=${this.helpOpen ? 'true' : 'false'}
              @click=${act('help')}>${menu ? html`<span aria-hidden="true">?</span><span class="lbl">Keys</span>` : '?'}</button>`;
  }

  /** The key map (Q-90), for a keyboard or a presentation remote (clicker). */
  _renderHelp(s) {
    return html`<div class="pop" role="dialog" aria-label="Narration keys">
      <h3>Keys (keyboard or presentation remote)</h3>
      <dl>
        <dt>Space</dt><dd>Play / pause</dd>
        <dt>PageDown, Right${s.presenter ? ', Down' : ''}</dt><dd>Next beat${s.presenter ? ' (finishes this one first)' : ''}</dd>
        <dt>PageUp, Left${s.presenter ? ', Up' : ''}</dt><dd>${s.presenter ? 'Restart this beat; near its start, the beat before' : 'Previous beat'}</dd>
        <dt>M</dt><dd>Mute / unmute (captions and visuals keep time)</dd>
        <dt>B or .</dt><dd>Blank the screen and pause; any key returns</dd>
        ${s.presenter ? html`<dt>C</dt><dd>Captions off / on</dd>` : ''}
        <dt>F5</dt><dd>Full screen (Esc leaves)</dd>
        <dt>?</dt><dd>This list</dd>
      </dl>
      <p>${s.presenter ? 'Presenter mode: the narration stops at the end of each beat; Next goes on.' : 'Presenter mode (the screen icon) stops after each beat, for presenting to a class.'}</p>
    </div>`;
  }
}
customElements.define('narration-strip', NarrationStrip);

// ── the caption overlay ───────────────────────────────────────────────────

/** Minimum room a band needs before captions go there. */
const BAND_MIN_W = 240;
const GAP = 8;
/** How long a slide's title stays up before it fades. */
const TITLE_MS = 3200;
/** Narrowest side band a title card may sit in. */
const TITLE_MIN_W = 180;
/** Pointer travel (px) before a press on a Focus caption starts dragging it. */
const DRAG_THRESHOLD_PX = 4;

export class NarrationCaptions extends PacerFollower(LitElement) {
  static properties = {
    /** (seg) => the mounted block's narrationStage(seg) result, or null. */
    stageInfo: { attribute: false },
    /** The slide's title (shown for a few seconds when the slide opens, never spoken). */
    slideTitle: { attribute: false },
    /** "Full text" (spec W1 D29n): the whole beat in the caption, not one phrase. */
    fullText: { type: Boolean },
    /** Presenter captions off (Q-90): no caption box; visuals unchanged. */
    capOff: { type: Boolean },
    /** "Full text" is offered in the strip's More menu (compact Focus, owner r10): no tab on the box. */
    menuFull: { type: Boolean },
    /** Changes once per slide: a new value shows the title again. */
    titleKey: { attribute: false },
    /** Story mode (Q-105 r3): in Focus a scene's caption is a speech bubble
     *  told by the beat's speaker (the look's companion by default). */
    story: { type: Boolean },
    _titleOn: { state: true },
  };

  static styles = css`
    :host { position: fixed; inset: 0; pointer-events: none; z-index: 29; }
    .cap {
      position: fixed; box-sizing: border-box; visibility: hidden;
      padding: 10px 16px 11px; border-radius: var(--radius-lg, 16px);
      background: var(--narr-cap-bg); color: var(--narr-cap-ink);
      border: var(--rule-w, 2px) solid var(--narr-cap-rim);
      /* One lettering per look at every size (owner 2026-11-26): a look sets
         --narr-cap-font / --narr-cap-weight to match its in-panel captions. */
      font-family: var(--narr-cap-font, var(--font-heading)); font-weight: var(--narr-cap-weight, var(--fw-medium, 500));
      font-size: clamp(1rem, 0.9rem + 0.45vw, 1.28rem); line-height: 1.42;
      text-align: center; text-wrap: balance;
      transition: opacity var(--motion-fast, 140ms) ease-out;
    }
    .cap.placed { visibility: visible; }
    /* One phrase at a time (spec W1 D29n): the box keeps two lines' height so a
       shorter or longer phrase never moves it, and each new phrase fades in. */
    .cap { display: flex; flex-direction: column; justify-content: center; min-height: calc(2 * 1.42em + 21px); }
    /* Room for the Full text tab on the top edge (owner r9b): it never sits on the first line. */
    .cap:has(> .ft) { padding-top: 20px; }
    @media (pointer: coarse) { .cap:has(> .ft) { padding-top: 22px; } }
    .cap .ph { display: block; }
    .cap .ph .li { display: inline-block; min-width: 1.1em; margin-right: 0.3em; font-weight: var(--fw-bold, 700); }
    @media (prefers-reduced-motion: no-preference) {
      .cap .ph.pa { animation: narr-ph-a 220ms ease-out both; }
      .cap .ph.pb { animation: narr-ph-b 220ms ease-out both; }
      @keyframes narr-ph-a { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } }
      @keyframes narr-ph-b { from { opacity: 0; transform: translateY(3px); } to { opacity: 1; transform: none; } }
    }
    .cap.full { text-align: left; text-wrap: pretty; font-size: clamp(0.98rem, 0.92rem + 0.3vw, 1.12rem); }
    .cap.full .w:not(.past):not(.now) { color: var(--narr-word-next); }
    .cap.reading { text-align: left; background: var(--narr-cap-bg-over); }
    /* Focus, a story text slide (Q-106 fix of the Q-105 r3 leftover): the
       phrase reads inside the slide's own speech bubble, so no second box. */
    .cap.reading.inbubble { background: transparent; border-color: transparent; box-shadow: none; padding: 0; color: var(--bubble-text, var(--text-main)); }
    /* The "Full text" switch: a small tab on the caption's top edge. */
    .ft {
      position: absolute; top: -14px; right: 12px; pointer-events: auto;
      min-height: 28px; padding: 0 10px; box-sizing: border-box;
      border: 1px solid var(--narr-cap-rim); border-radius: var(--radius-pill, 999px);
      background: var(--narr-cap-bg-over); color: var(--narr-ft-ink, var(--text-muted));
      font: inherit; font-family: var(--font-body); font-size: 0.78rem; font-weight: var(--fw-semibold, 600);
      line-height: 1; font-synthesis: none; -webkit-text-stroke: 0; text-shadow: none;
      cursor: pointer; isolation: isolate;
    }
    /* Opaque, full-opacity pill: a see-through pill let the caption's own top
       border run through the label (struck-through look), and a display face
       with one weight got faux-bolded (doubled look). Owner r4. */
    .ft::before { content: ""; position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: var(--bg-surface); }
    .ft::after { content: ""; position: absolute; inset: 0; z-index: -1; border-radius: inherit; background: var(--narr-cap-bg-over); }
    .ft:hover, .ft:focus-visible { color: var(--text-main); }
    .ft:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    @media (pointer: coarse) { .ft { min-height: 32px; top: -17px; } }
    :host([data-look="plain"]) .ft { border-radius: var(--radius-sm, 6px); }
    .cap.over { background: color-mix(in srgb, var(--bg-surface) 80%, transparent); box-shadow: var(--shadow-md); }
    .cap.draggable {
      pointer-events: auto; touch-action: none; cursor: grab;
      user-select: none; -webkit-user-select: none;
    }
    .cap.draggable.dragging { cursor: grabbing; transition: none; box-shadow: var(--shadow-lg, var(--shadow-md)); }
    .cap .grip {
      position: absolute; top: 6px; left: 50%; transform: translateX(-50%);
      width: 34px; height: 4px; border-radius: var(--radius-pill, 999px);
      background: color-mix(in srgb, var(--text-muted) 42%, transparent);
      pointer-events: none; transition: background 140ms ease-out;
    }
    .cap.draggable:hover .grip, .cap.draggable.dragging .grip {
      background: color-mix(in srgb, var(--text-main) 65%, transparent);
    }
    .cap.reading .grip, .cap.covered .grip, .cap.empty .grip { display: none; }
    /* Story in Focus (Q-105 r3): the caption is a speech bubble and its
       speaker stands under it; the tail points down at the speaker (or left,
       when the speaker stands beside it on a short screen). */
    .cap.bubble {
      background: var(--bubble-fill); border: 3px solid var(--bubble-ink); border-radius: 22px;
      box-shadow: var(--card-shadow, var(--shadow-sm)); text-align: left; text-wrap: pretty;
      color: var(--bubble-text, var(--narr-cap-ink)); /* Q-106: a look with paper bubbles at night sets --bubble-text */
    }
    .cap.bubble.over { background: color-mix(in srgb, var(--bubble-fill) 80%, transparent); }
    .cap.bubble .tail {
      position: absolute; left: var(--tail-x, 40px); bottom: -14px; width: 22px; height: 22px;
      background: var(--bubble-fill); border-right: 3px solid var(--bubble-ink); border-bottom: 3px solid var(--bubble-ink);
      border-radius: 0 0 5px 0; transform: rotate(45deg); pointer-events: none;
    }
    .cap.bubble.over .tail { background: color-mix(in srgb, var(--bubble-fill) 80%, transparent); }
    .cap.bubble.no-tail .tail { display: none; }
    /* A portrait phone whose band under the scene is too short for the display face (_phoneBubble). */
    .cap.bubble.fit-face { font-family: var(--font-family, var(--font-body)); font-weight: var(--fw-semibold, 600); line-height: 1.36; }
    .cap.bubble.tail-left .tail { left: -14px; bottom: var(--tail-y, 18px); border-right: 0; border-left: 3px solid var(--bubble-ink); border-radius: 0 0 0 5px; }
    .cap.bubble .kick { text-align: left; }
    .cap.bubble .who { display: block; font-family: var(--font-ui); font-weight: var(--fw-heavy, 800); font-size: 0.72rem; letter-spacing: 0.05em; text-transform: uppercase; color: var(--bubble-who, var(--accent-coral)); margin-bottom: 1px; }
    /* The comic look: the same bubble as inside a panel (comicLook .cx-bubble): its lettering, its name tag. */
    :host([data-look="comic"]) .cap.bubble {
      border-width: 2.5px; border-radius: var(--comic-radius-bubble, 22px); box-shadow: 2px 3px 0 var(--comic-shadow);
      padding: 15px 16px 11px; font: 600 18.5px/1.34 var(--comic-font-letter);
    }
    :host([data-look="comic"]) .cap.bubble .who {
      position: absolute; top: -12px; left: 14px; margin: 0; padding: 5px 8px 4px; transform: rotate(-2deg);
      background: var(--comic-tag-fill); color: var(--comic-tag-ink);
      font: 800 11px/1 var(--comic-font-body); letter-spacing: 0.14em;
    }
    .spk { position: fixed; visibility: hidden; line-height: 0; pointer-events: none; transform-origin: 50% 100%; }
    .spk.placed { visibility: visible; }
    .spk > * { width: 100% !important; --quill-size: 100%; }
    .spk img { width: 100%; height: 100%; object-fit: contain; border-radius: 50%; background: var(--bg-surface); border: 3px solid var(--bubble-ink); box-sizing: border-box; }
    /* Focus beside the scene (Q-105 r3): a reading column, left-aligned. */
    .cap.side { text-align: left; text-wrap: pretty; min-height: calc(3 * 1.36em + 21px); line-height: 1.36; padding: 12px 16px 13px; font-size: 1.05rem; }
    .cap.side .kick { text-align: left; white-space: normal; }
    .cap.side:has(> .ft) { padding-top: 22px; }
    /* The comic look beside a scene (owner r8): the same square caption box,
       joined to the panel's edge, at the same type as a picture slide's. */
    :host([data-look="comic"]) .cap.side:not(.bubble) {
      border-radius: 0; min-height: 0; padding: 9px 12px 10px;
      background: var(--comic-caption-fill); color: var(--comic-caption-ink);
      border: var(--comic-ink-w-thin) solid var(--comic-ink); box-shadow: 3px 3px 0 var(--comic-shadow);
      font: 600 17px/1.45 var(--comic-font-body);
      --narr-word-next: var(--comic-caption-next); --narr-cap-ink: var(--comic-caption-ink);
    }
    :host([data-look="comic"]) .cap.side:not(.bubble):has(> .ft) { padding-top: 20px; }
    /* The whole beat in the narrow column (Full text from the More menu): it scrolls inside the box, above the nav row. */
    :host([data-look="comic"]) .cap.side.full { max-height: calc(100vh - var(--lesson-side-nav-h, 0px) - 40px); overflow-y: auto; overscroll-behavior: contain; pointer-events: auto; font-size: 16px; }
    .cap.empty { opacity: 0; }
    /* The scene's Lens card says this step (lensCover.js): no box; only the Full text tab, where the box carries one. */
    .cap.covered { background: none !important; border-color: transparent !important; box-shadow: none !important; min-height: 0; padding: 0; pointer-events: none; }
    .cap.covered .ft { top: 0; }
    .sr { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    .w { border-radius: 4px; padding: 0 1px; margin: 0 -1px; color: var(--narr-word-next);
         background: linear-gradient(var(--narr-word-sweep), var(--narr-word-sweep)) no-repeat 0 0 / 0% 100%; }
    .w.past { color: var(--narr-cap-ink); }
    /* Focus (pilot 2026-11-26): the phrase reads whole, in normal ink. */
    .w.ink { color: var(--narr-cap-ink); background: none; }
    .w.now { color: var(--narr-word-now-ink); background-size: 100% 100%; box-shadow: inset 0 -0.12em var(--narr-word-sweep); }
    @media (prefers-reduced-motion: no-preference) {
      .w.now.sweep { animation: narr-sweep var(--wd, 300ms) linear both; }
      @keyframes narr-sweep { from { background-size: 0% 100%; } to { background-size: 100% 100%; } }
    }
    @media (max-height: 499px) {
      .cap { font-size: 0.98rem; line-height: 1.3; padding: 6px 14px 7px; min-height: 0; }
    }
    :host([data-look="plain"]) .cap {
      font-family: var(--font-family); font-weight: 450; border-radius: var(--radius-sm, 8px); border-width: 1px;
      letter-spacing: 0.005em;
    }
    :host([data-look="plain"]) .w { border-radius: 2px; }
    /* Focus (Q-105): the beat heading as a small kicker; caption math and emphasis. */
    .kick {
      display: block; margin: -2px 0 4px; font-family: var(--font-ui); font-weight: var(--fw-strong, 700);
      font-size: 0.72rem; line-height: 1.3; letter-spacing: 0.08em; text-transform: uppercase;
      color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .cap.full .kick { text-align: left; }
    .cap strong { font-weight: var(--fw-strong, 700); }
    .cap code { font-family: var(--font-mono, monospace); font-size: 0.92em; }
    .cap math-span { display: inline-block; font-size: 1em; vertical-align: middle; }
    .cap .mwait { display: inline-block; width: 1.6em; }
    :host([data-look="plain"]) .kick { letter-spacing: 0.1em; font-weight: var(--fw-medium, 500); }

    /* The slide title: a transient card in free room beside or above the
       picture. Fades in, holds about 3 s, fades out. */
    .ttl {
      position: fixed; box-sizing: border-box; visibility: hidden; opacity: 0;
      max-width: 380px; padding: 10px 16px 11px 18px;
      border-radius: var(--radius-lg, 16px);
      background: var(--narr-cap-bg-over); color: var(--text-main);
      border: var(--rule-w, 2px) solid var(--narr-cap-rim);
      box-shadow: var(--shadow-md), inset 4px 0 0 var(--primary-color);
      font-family: var(--font-heading); font-weight: var(--fw-strong, 700);
      font-size: clamp(1.05rem, 0.95rem + 0.5vw, 1.4rem); line-height: 1.25;
      text-wrap: balance;
      transform: translateY(6px);
      transition: opacity 420ms ease-out, transform 420ms ease-out;
    }
    .ttl.placed { visibility: visible; }
    .ttl.placed.on { opacity: 1; transform: none; }
    .cap.yield { opacity: 0; }
    :host([data-look="plain"]) .ttl {
      border-radius: var(--radius-sm, 6px); border-width: 1px;
      box-shadow: var(--shadow-md); border-top: 2px solid var(--primary-color);
      padding: 10px 16px 12px; font-weight: var(--fw-medium, 500); letter-spacing: -0.005em;
    }

    /* "Your turn": the beat asked the learner to do something in the scene. */
    .turn {
      position: fixed; box-sizing: border-box; visibility: hidden; pointer-events: auto;
      display: flex; align-items: center; gap: var(--space-3, 12px);
      padding: 8px 8px 8px 16px; border-radius: var(--radius-pill, 999px);
      background: var(--narr-cap-bg-over); color: var(--text-main);
      border: var(--rule-w, 2px) solid var(--primary-color);
      box-shadow: var(--shadow-md);
      font-family: var(--font-ui);
    }
    .turn.placed { visibility: visible; }
    .turn .t-txt { flex: 1 1 auto; min-width: 0; line-height: 1.3; }
    .turn b { color: var(--primary-color); font-weight: var(--fw-strong, 700); margin-right: 6px; }
    .turn .t-why { color: var(--text-muted); }
    .turn button.done { border-color: var(--primary-color); background: var(--primary-color); color: var(--on-primary); box-shadow: var(--lip, 0 3px 0) var(--primary-hover); }
    .turn.ack { border-color: var(--success-text); background: var(--success-bg); }
    .turn.ack b { color: var(--success-text); display: inline-flex; align-items: center; gap: 6px; }
    .turn .tick { width: 10px; height: 5px; border-left: 2px solid currentColor; border-bottom: 2px solid currentColor; transform: translateY(-2px) rotate(-45deg); }
    .turn button {
      flex: none; min-height: 40px; padding: 0 16px; box-sizing: border-box;
      border: var(--rule-w, 2px) solid var(--border-color); border-radius: var(--radius-pill, 999px);
      background: var(--bg-surface); color: var(--text-main);
      box-shadow: var(--lip, 0 3px 0) var(--border-color);
      font: inherit; font-weight: var(--fw-strong, 700); cursor: pointer;
    }
    .turn button:active { transform: translateY(2px); box-shadow: none; }
    .turn button:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset, 2px); }
    :host([data-look="plain"]) .turn { border-radius: var(--radius-sm, 6px); border-width: 1px; border-left: 3px solid var(--primary-color); }
    :host([data-look="plain"]) .turn button { border-radius: var(--radius-sm, 6px); border-width: 1px; box-shadow: none; }
    :host([data-look="plain"]) .turn button:active { transform: none; }
    @media (prefers-reduced-motion: reduce) { .ttl { transition: none; transform: none; } }
  `;

  constructor() {
    super();
    this._raf = 0;
    this._onWin = () => this._schedule();
    this._onVis = () => this._pollSync();
    this.slideTitle = '';
    this.fullText = false;
    this.capOff = false;
    this.titleKey = 0;
    this._titleOn = false;
    this._userPos = null;
    this._drag = null;
    this._lastTapAt = 0;
    this._lastTapX = 0;
    this._lastTapY = 0;
    this._onDragMove = (e) => this._moveDrag(e);
    this._onDragEnd = (e) => this._endDrag(e);
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('resize', this._onWin);
    window.addEventListener('scroll', this._onWin, { passive: true, capture: true });
    document.addEventListener('visibilitychange', this._onVis);
    this._pollSync();
  }

  /**
   * Layouts settle on their own clocks (theatre fit, fonts, a scene's first
   * frame): re-place a few times a second, but only while a caption or a
   * "Your turn" box is showing and the tab can be seen (Q-46: the poll ran on
   * with nothing to place and in hidden tabs).
   */
  _pollSync() {
    const want = this.isConnected && document.visibilityState !== 'hidden' && !!this.renderRoot?.querySelector('.cap, .turn');
    if (want && !this._poll) this._poll = setInterval(() => this._schedule(), 400);
    else if (!want && this._poll) { clearInterval(this._poll); this._poll = 0; }
  }

  disconnectedCallback() {
    this._abortDrag();
    window.removeEventListener('resize', this._onWin);
    window.removeEventListener('scroll', this._onWin, { capture: true });
    document.removeEventListener('visibilitychange', this._onVis);
    clearInterval(this._poll);
    this._poll = 0;
    clearTimeout(this._titleTimer);
    cancelAnimationFrame(this._raf);
    super.disconnectedCallback();
  }

  /** A new slide: show its title for about 3 s, then let it fade. */
  willUpdate(changed) {
    super.willUpdate?.(changed);
    if ((changed.has('titleKey') || changed.has('slideTitle')) && this._shownKey !== this.titleKey) {
      this._shownKey = this.titleKey;
      this._userPos = null;
      this._abortDrag();
      clearTimeout(this._titleTimer);
      this._titleOn = !!this.slideTitle;
      if (this._titleOn) this._titleTimer = setTimeout(() => { this._titleOn = false; }, TITLE_MS);
    }
  }

  _schedule() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this._place(); });
  }

  updated(changed) {
    super.updated(changed);
    this._fillSpeaker();
    this._place();
    this._animateBubble();
    this._pollSync();
  }

  /** The visible lesson viewport, between the sticky head and the bottom bar. */
  _viewport() {
    const cs = getComputedStyle(document.documentElement);
    const top = parseFloat(cs.getPropertyValue('--lesson-sticky-header-h')) || 0;
    const bottom = parseFloat(cs.getPropertyValue('--lesson-chrome-bottom')) || 0;
    const right = parseFloat(cs.getPropertyValue('--lesson-chrome-right')) || 0;
    return { left: GAP, top: top + GAP, right: window.innerWidth - Math.max(GAP, right), bottom: window.innerHeight - bottom - GAP };
  }

  /** Puts the box at (left, top) with width w, if its measured height fits maxH. */
  _try(box, left, top, w, maxH, anchor = 'top') {
    box.style.width = `${Math.round(w)}px`;
    const h = box.offsetHeight;
    if (h > maxH + 0.5) return false;
    box.style.left = `${Math.round(left)}px`;
    box.style.top = `${Math.round(anchor === 'bottom' ? top - h : top)}px`;
    return true;
  }

  _place() {
    if (this._drag) return;
    const box = this.renderRoot?.querySelector('.cap, .turn');
    if (!box) return;
    if (!this._s?.focus || !this._s?.narrated) this._userPos = null;
    const info = this.stageInfo?.(this._s?.narrated ? this._s.segment : null);
    this._info = info;
    const vp = this._viewport();
    const vw = vp.right - vp.left;
    // Reset manual drag if the viewport resized substantially (e.g. phone rotation).
    if (this._userPos && (Math.abs(window.innerWidth - this._userPos.vpW) > 40 || Math.abs(window.innerHeight - this._userPos.vpH) > 40)) {
      this._userPos = null;
    }
    const isCap = box.classList.contains('cap') && !box.classList.contains('empty') && !box.classList.contains('covered');
    // Keep the learner's dragged position across phrases/beats on the same slide.
    if (this._userPos && isCap && !info?.inPlace && !info?.reading) {
      box.classList.remove('reading', 'side', 'inbubble', 'fit-face');
      if (box.style.maxWidth) { box.style.maxWidth = ''; box.style.minWidth = ''; }
      box.style.fontSize = '';
      const w = Math.min(this._userPos.w, vw);
      box.style.width = `${Math.round(w)}px`;
      const pos = clampCaptionPos(this._userPos.left, this._userPos.top, box.offsetWidth, box.offsetHeight, vp);
      box.style.left = `${pos.left}px`;
      box.style.top = `${pos.top}px`;
      if (box.classList.contains('bubble')) box.classList.add('no-tail');
      this.renderRoot.querySelector('.spk')?.classList.remove('placed');
      const overlaps = !!(info?.stage && (info.kind === 'scene' || info.kind === 'media' || info.kind === 'block') && rectsOverlap(box.getBoundingClientRect(), info.stage, 2));
      box.classList.toggle('over', overlaps);
      box.classList.add('placed', 'draggable');
      this._placeTitle(info, vp, box);
      return;
    }
    // "Your turn" is a small hint, not a caption: narrower.
    const wide = (w) => Math.min(w, box.classList.contains('turn') ? 440 : 760);
    box.classList.remove('over', 'reading', 'side', 'inbubble', 'no-tail', 'fit-face', 'draggable');
    if (box.style.maxWidth) { box.style.maxWidth = ''; box.style.minWidth = ''; }
    box.style.fontSize = '';
    let ok = false;

    // A held prompt with its own opening picture (narrationCover, Q-90)
    // reports a 'media' stage: the caption keeps off it like any picture.
    if (this._s?.prompt === 'held' && info?.kind !== 'media') {
      // A question/exercise/game prompt while its card is held back (Q-77):
      // the phrase stands alone, a third of the way down the empty view.
      const w = wide(vw);
      const left = vp.left + (vw - w) / 2;
      const top = vp.top + (vp.bottom - vp.top) * 0.3;
      ok = this._try(box, left, top, w, vp.bottom - top) || this._try(box, left, vp.top, w, Infinity);
      box.classList.add('reading');
    } else if (info?.inPlace) {
      // A text slide: the prose stays and lights the spoken word itself
      // (content-block narrationWord()), so no caption repeats it.
      ok = false;
    } else if (info?.kind === 'text' && info.reading && info.stage) {
      // A text slide read phrase by phrase (spec W1 D29n): the prose is held
      // back and the phrase sits where the beat is, at its width.
      const st = info.stage;
      if (info.inBubble) box.classList.add('inbubble');
      const w = info.inBubble ? Math.min(st.right - st.left, vw) : Math.min(Math.max(240, st.right - st.left), vw);
      const left = Math.max(vp.left, Math.min(st.left, vp.right - w));
      const top = Math.max(vp.top, Math.min(st.top, vp.bottom - 80));
      ok = this._try(box, left, top, w, vp.bottom - top);
      if (!ok) ok = this._try(box, left, top, w, Infinity);
      box.classList.add('reading');
    } else if (info?.kind === 'text' && info.stage) {
      // A text slide read from a teacher script: the prose stays unlit and
      // the caption keeps off the beat being read (info.stage). Below it, in
      // the free space at the foot of the view; else in the band above it;
      // else over the foot of the view, like subtitles.
      const w = wide(vw);
      const left = vp.left + (vw - w) / 2;
      const st = info.stage;
      const below = vp.bottom - Math.max(st.bottom + GAP, vp.top);
      ok = below > 0 && this._try(box, left, vp.bottom, w, below, 'bottom');
      const above = Math.min(st.top - GAP, vp.bottom) - vp.top;
      if (!ok && above > 0) ok = this._try(box, left, st.top - GAP, w, above, 'bottom');
      if (!ok) { ok = this._try(box, left, vp.bottom, w, Infinity, 'bottom'); box.classList.add('over'); }
    } else if (!info || info.kind === 'text' || info.kind === 'block') {
      // No picture and no in-place highlight: a question (kind 'block', just
      // its box) or a block that reports nothing. Below the whole block when
      // the room under it fits the caption; else docked at the top, over the
      // stem being read, so the answer options stay clear. Once the question
      // waits for its answer the caption is gone (render()).
      const w = wide(vw);
      const left = vp.left + (vw - w) / 2;
      const below = info?.stage ? vp.bottom - Math.max(info.stage.bottom + GAP, vp.top) : -1;
      ok = below > 0 && this._try(box, left, vp.bottom, w, below, 'bottom');
      if (!ok) ok = this._try(box, left, vp.top, w, vp.bottom - vp.top);
      if (ok) box.classList.add('over');
    } else {
      const st = info.stage;
      const area = info.area || st;
      const clip = (r) => ({ left: Math.max(r.left, vp.left), right: Math.min(r.right, vp.right), top: Math.max(r.top, vp.top), bottom: Math.min(r.bottom, vp.bottom) });
      // Story in Focus (Q-105 r3): a speech bubble with its speaker under it.
      if (box.classList.contains('bubble')) ok = this._placeBubble(box, st, vp);
      // 0. Focus on a short landscape screen (Q-105 r3): the scene keeps the
      // left (StoryTheatre _focusSideW) and the caption, its kicker and Full
      // text read in the column on its right, centred on the scene.
      if (!ok && this._s?.focus && (focusLandscape() || info.sideCol)) {
        // The comic look (owner r8 to r10): the box joins the panel's edge, comic-style,
        // no wider than a phrase reads well, centred in the room above the nav row.
        const comic = this.getAttribute('data-look') === 'comic';
        const l = comic ? st.right - 3 : st.right + 2 * GAP;
        const w = Math.min(comic ? COMIC_SIDE_CAP_MAX : 420, vp.right - (comic ? 0 : GAP) - l);
        if (w >= (comic ? 150 : 200)) {
          box.classList.add('side');
          // The comic box hugs a short line (never a wide box round three words); a long one wraps at w.
          box.style.width = comic ? 'max-content' : `${Math.round(w)}px`;
          if (comic) box.style.maxWidth = `${Math.round(w)}px`;
          const h = box.offsetHeight;
          const bot = comic ? this._sideFloor(vp) : vp.bottom;
          const ceil = Math.max(vp.top, info.toolsBottom ? info.toolsBottom + GAP : 0);
          const top = Math.max(ceil, Math.min(bot - h, (Math.max(st.top, vp.top) + Math.min(st.bottom, bot) - h) / 2));
          box.style.left = `${Math.round(l)}px`;
          box.style.top = `${Math.round(top)}px`;
          ok = true;
        }
      }
      // 1. the scene's own free area
      if (!ok && info.free) {
        const f = clip(info.free);
        const w = f.right - f.left - 2 * GAP;
        if (w >= 200) ok = this._try(box, f.left + GAP + (w - wide(w)) / 2, f.top + GAP, wide(w), f.bottom - f.top - 2 * GAP);
      }
      // 2. the letterbox bands the picture leaves (below, above, right, left)
      const a = clip({ left: area.left, right: area.right, top: area.top, bottom: Math.max(area.bottom, vp.bottom) });
      const span = (l, r) => { const w = Math.min(r - l, vw) - 2 * GAP; return w; };
      if (!ok) {
        const w = span(Math.max(a.left, vp.left), Math.min(a.right, vp.right));
        const top = Math.max(st.bottom + GAP, vp.top);
        if (w >= BAND_MIN_W && st.bottom < vp.bottom) {
          ok = this._try(box, Math.max(a.left, vp.left) + GAP + (w - wide(w)) / 2, top, wide(w), vp.bottom - top);
        }
      }
      if (!ok) {
        const w = span(Math.max(a.left, vp.left), Math.min(a.right, vp.right));
        const bottom = Math.min(st.top - GAP, vp.bottom);
        if (w >= BAND_MIN_W && st.top > a.top) {
          ok = this._try(box, Math.max(a.left, vp.left) + GAP + (w - wide(w)) / 2, bottom, wide(w), bottom - a.top, 'bottom');
        }
      }
      if (!ok) {
        const rw = Math.min(a.right, vp.right) - st.right - 2 * GAP;
        const lw = st.left - Math.max(a.left, vp.left) - 2 * GAP;
        const top = Math.max(st.top, vp.top);
        const maxH = Math.min(st.bottom, vp.bottom) - top;
        if (rw >= BAND_MIN_W) ok = this._try(box, st.right + GAP, top, Math.min(rw, 420), maxH);
        if (!ok && lw >= BAND_MIN_W) ok = this._try(box, st.left - GAP - Math.min(lw, 420), top, Math.min(lw, 420), maxH);
      }
      // 3. a portrait phone: the band under the scene at the view's full width,
      // a type step smaller if need be (owner 2026-11-28, scr1: the band's
      // two gaps cost the caption a line and it went over the scene's top
      // with the band empty).
      if (!ok && portraitPhone() && st.bottom < vp.bottom) {
        const top = Math.max(st.bottom + GAP, vp.top);
        if (this._fitType(box, vw, vp.bottom - top)) {
          box.style.left = `${Math.round(vp.left)}px`;
          box.style.top = `${Math.round(top)}px`;
          ok = true;
        }
      }
      // 4. a portrait phone: above the scene, over the top of it if need be
      if (!ok && portraitPhone()) {
        const w = vw;
        const bottom = Math.max(st.top - GAP, vp.top + 40);
        ok = this._try(box, vp.left, bottom, w, bottom - vp.top, 'bottom');
        // Q-85: as high as the view allows, over the picture's top margin
        // rather than one gap into the scene (it covered a scene's first label).
        if (!ok) { ok = this._try(box, vp.left, vp.top, w, Infinity); box.classList.add('over'); }
      }
      // 5. else over the foot of the picture, like subtitles
      if (!ok) {
        const s = clip(st);
        const w = wide(Math.max(200, s.right - s.left - 4 * GAP));
        ok = this._try(box, s.left + (s.right - s.left - w) / 2, s.bottom - 2 * GAP, w, Infinity, 'bottom');
        box.classList.add('over');
      }
    }
    // "Your turn" must always show: with no room found, it sits just above the strip.
    if (!ok && box.classList.contains('turn')) {
      const w = wide(vw);
      ok = this._try(box, vp.left + (vw - w) / 2, vp.bottom, w, Infinity, 'bottom');
    }
    const canDrag = !!(ok && this._s?.focus && isCap && !box.classList.contains('reading'));
    if (ok && isCap && !box.classList.contains('reading') && info?.stage && (info.kind === 'scene' || info.kind === 'media' || info.kind === 'block')) {
      if (rectsOverlap(box.getBoundingClientRect(), info.stage, 2)) box.classList.add('over');
    }
    box.classList.toggle('draggable', canDrag);
    box.classList.toggle('placed', ok);
    if (!this._bubbleOk) this.renderRoot.querySelector('.spk')?.classList.remove('placed');
    this._bubbleOk = false;
    this._placeTitle(info, vp, ok && box.classList.contains('cap') ? box : null);
  }

  /** Begin dragging a Focus caption anywhere on its box (except inner buttons/links). */
  _startDrag(e) {
    const box = e.currentTarget;
    if (!box?.classList?.contains('draggable')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target?.closest?.('button, a, input, select')) return;
    const r = box.getBoundingClientRect();
    this._drag = {
      id: e.pointerId,
      box,
      startX: e.clientX,
      startY: e.clientY,
      origL: r.left,
      origT: r.top,
      w: r.width,
      moved: false,
      lastAct: performance.now(),
    };
    try { box.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
    window.addEventListener('pointermove', this._onDragMove);
    window.addEventListener('pointerup', this._onDragEnd);
    window.addEventListener('pointercancel', this._onDragEnd);
    // Pause Focus autoplay while the learner drags/moves the caption (same explore-pause contract as scenes).
    EventBus.emit(SIM_ACTIVITY, { held: true, blockId: null });
  }

  _moveDrag(e) {
    const d = this._drag;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      d.moved = true;
      d.box.classList.add('dragging');
      if (d.box.classList.contains('bubble')) d.box.classList.add('no-tail');
      this.renderRoot?.querySelector('.spk')?.classList.remove('placed');
    }
    const vp = this._viewport();
    const pos = clampCaptionPos(d.origL + dx, d.origT + dy, d.box.offsetWidth, d.box.offsetHeight, vp);
    d.box.style.left = `${pos.left}px`;
    d.box.style.top = `${pos.top}px`;
    this._userPos = { left: pos.left, top: pos.top, w: d.box.offsetWidth, vpW: window.innerWidth, vpH: window.innerHeight };
    const info = this._info;
    const overlaps = !!(info?.stage && (info.kind === 'scene' || info.kind === 'media' || info.kind === 'block') && rectsOverlap(d.box.getBoundingClientRect(), info.stage, 2));
    d.box.classList.toggle('over', overlaps);
    const now = performance.now();
    if (now - d.lastAct >= 250) {
      d.lastAct = now;
      EventBus.emit(SIM_ACTIVITY, { held: true, blockId: null });
    }
  }

  _endDrag(e) {
    const d = this._drag;
    if (!d || (e && e.pointerId !== d.id)) return;
    const moved = d.moved;
    this._abortDrag();
    // Double-tap / double-click on a moved Focus caption snaps it back to automatic placement.
    if (!moved && e && e.type === 'pointerup' && this._userPos) {
      const now = performance.now();
      if (now - this._lastTapAt < 340 && Math.hypot(e.clientX - this._lastTapX, e.clientY - this._lastTapY) < 28) {
        this._lastTapAt = 0;
        this._userPos = null;
        this._place();
        return;
      }
      this._lastTapAt = now;
      this._lastTapX = e.clientX;
      this._lastTapY = e.clientY;
    }
  }

  _abortDrag() {
    const d = this._drag;
    if (!d) return;
    this._drag = null;
    try { d.box?.releasePointerCapture?.(d.id); } catch { /* ignore */ }
    d.box?.classList?.remove('dragging');
    window.removeEventListener('pointermove', this._onDragMove);
    window.removeEventListener('pointerup', this._onDragEnd);
    window.removeEventListener('pointercancel', this._onDragEnd);
    EventBus.emit(SIM_ACTIVITY, { held: false, blockId: null });
  }

  /** The side column's floor: the top of the lesson's nav row at its foot (comic Focus sideways), else the view's. */
  _sideFloor(vp) {
    const nav = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--lesson-side-nav-h')) || 0;
    return nav ? Math.min(vp.bottom, window.innerHeight - nav - 8 - GAP) : vp.bottom;
  }

  /**
   * Story in Focus (Q-105 r3): the bubble under the scene with its speaker
   * under it, the tail pointing down at them (a portrait phone); with too
   * little height the speaker stands left of the bubble (tail left). A short
   * landscape screen: both in the column beside the scene. false: no room,
   * the caption is placed as any other (no speaker).
   */
  _placeBubble(box, st, vp) {
    const spk = this.renderRoot.querySelector('.spk');
    if (!spk) return false;
    const land = focusLandscape();
    const S = land ? 64 : 76;
    const put = (el, l, t) => { el.style.left = `${Math.round(l)}px`; el.style.top = `${Math.round(t)}px`; };
    spk.style.width = `${S}px`;
    spk.style.height = `${S}px`;
    box.classList.remove('tail-left');
    let done = false;
    // The column beside the scene: a short landscape phone always; a wider
    // screen whose scene leaves no room below it (a desktop, owner 2026-11-26:
    // the speaker stands under the bubble at every width).
    const column = (minW) => {
      // Sideways the column is narrow and the nav row sits at its foot (comic, owner r10).
      const comic = land && this.getAttribute('data-look') === 'comic';
      const l = st.right + (comic ? 10 : 2 * GAP);
      const w = Math.min(comic ? COMIC_SIDE_CAP_MAX - 12 : 400, vp.right - (comic ? 2 : GAP) - l);
      if (w < minW) return false;
      box.style.width = comic ? 'max-content' : `${Math.round(w)}px`;
      if (comic) { box.style.maxWidth = `${Math.round(w)}px`; box.style.minWidth = '120px'; }
      const h = box.offsetHeight;
      const bot = comic ? this._sideFloor(vp) : vp.bottom;
      const ceil = Math.max(vp.top, this._info?.toolsBottom ? this._info.toolsBottom + GAP : 0);
      // A column shared with the scene's controls card (comic, r11) may be short: a smaller
      // speaker, else none (the bubble's tag still names them), never the bubble over the nav row.
      let s = S;
      if (h + 16 + s > bot - ceil) s = Math.max(0, Math.min(S, bot - ceil - h - 12));
      if (s < 40) s = 0;
      const total = h + (s ? 16 + s : 0);
      const top = Math.max(ceil, Math.min(bot - total, (Math.max(st.top, vp.top) + Math.min(st.bottom, bot) - total) / 2));
      put(box, l, top);
      spk.style.width = `${s}px`;
      spk.style.height = `${s}px`;
      put(spk, l + 14, top + h + 16);
      box.style.setProperty('--tail-x', `${14 + Math.max(s, 40) / 2 - 11}px`);
      this._noSpk = !s;
      return true;
    };
    // ...and a wide view whose theatre keeps that column (2026-11-27, StoryTheatre._focusLandscape).
    if (land || this._info?.sideCol) {
      done = column(this.getAttribute('data-look') === 'comic' ? 150 : 200);
    } else {
      const vw = vp.right - vp.left;
      const w = Math.min(vw, 760);
      const left = vp.left + (vw - w) / 2;
      const top = Math.max(st.bottom + GAP, vp.top);
      box.style.width = `${Math.round(w)}px`;
      const h = box.offsetHeight;
      if (top + h + 16 + S <= vp.bottom) {
        put(box, left, top);
        put(spk, left + 18, top + h + 14);
        box.style.setProperty('--tail-x', `${18 + S / 2 - 11}px`);
        done = true;
      } else {
        const w2 = w - S - 14;
        box.style.width = `${Math.round(w2)}px`;
        const h2 = box.offsetHeight;
        const rowH = Math.max(h2, S);
        if (top + rowH <= vp.bottom) {
          box.classList.add('tail-left');
          put(box, left + S + 14, top);
          put(spk, left, top + rowH - S);
          box.style.setProperty('--tail-y', `${Math.max(8, Math.min(h2 - 30, rowH - S / 2 - 11))}px`);
          done = true;
        }
      }
      // A portrait phone (owner 2026-11-28, scr2): the band under the scene, never over it.
      if (!done && portraitPhone()) done = this._phoneBubble(box, top, vp, put);
      if (!done) { box.classList.remove('tail-left'); done = column(240); }
      // A desk whose scene fills the view (owner 2026-11-27, scr2): the bubble reads over the
      // scene's foot and its speaker stands left of it, in the margin beside the frame when
      // there is one, so the tail points at who speaks, never at the scene. Not on a portrait
      // phone: there the speaker covered the scene's own controls (2026-11-28).
      if (!done && !portraitPhone()) done = this._footBubble(box, spk, st, vp, S, put);
    }
    spk.classList.toggle('placed', done && !this._noSpk);
    this._noSpk = false;
    this._bubbleOk = done;
    return done;
  }

  /**
   * Sets the box to width w and, if it is taller than room, steps its type
   * down (FIT_STEPS, never under MIN_CAP_PX) until it fits. Returns the
   * height that fits, else 0 with the type restored.
   */
  _fitType(box, w, room) {
    box.style.fontSize = '';
    box.style.width = `${Math.round(w)}px`;
    if (room <= 0) return 0;
    const base = parseFloat(getComputedStyle(box).fontSize) || 16;
    let last = 0;
    for (const f of FIT_STEPS) {
      const px = Math.max(MIN_CAP_PX, base * f);
      if (f !== 1 && px >= last) continue; // at the floor already: no smaller step
      if (f !== 1) box.style.fontSize = `${px.toFixed(1)}px`;
      last = px;
      const h = box.offsetHeight;
      if (h <= room + 0.5) return h;
    }
    box.style.fontSize = '';
    return 0;
  }

  /**
   * Story bubble on a portrait phone, in the band under the scene (top), when
   * that band is too short for the bubble and its speaker: the bubble alone at
   * the view's width, no tail (the companion draws at a fixed size, so a
   * smaller speaker beside it ran into the nav row). false: no fit.
   */
  _phoneBubble(box, top, vp, put) {
    const vw = vp.right - vp.left;
    const room = vp.bottom - top;
    box.classList.remove('tail-left');
    // A wide display face (story mode's) may still not fit: the look's body
    // face is the last step before the bubble would cover the scene.
    for (const face of [false, true]) {
      box.classList.toggle('fit-face', face);
      if (this._fitType(box, vw, room)) {
        box.classList.add('no-tail');
        put(box, vp.left, top);
        this._noSpk = true;
        return true;
      }
    }
    box.classList.remove('fit-face');
    return false;
  }

  /** The bubble over the foot of the scene, the speaker beside it (tail left); false when the view is too narrow. */
  _footBubble(box, spk, st, vp, S, put) {
    const bottom = Math.min(st.bottom, vp.bottom) - 2 * GAP;
    // The speaker in the margin left of the frame, else just inside its left edge.
    const sl = st.left - vp.left >= S + 2 * GAP ? st.left - S - GAP : Math.max(vp.left, st.left) + GAP;
    const bl = sl + S + 14;
    const w = Math.min(760, Math.min(st.right, vp.right) - 2 * GAP - bl);
    if (w < 240) return false;
    box.classList.add('tail-left', 'over');
    box.style.width = `${Math.round(w)}px`;
    const h = box.offsetHeight;
    const rowH = Math.max(h, S);
    const top = Math.max(vp.top, bottom - rowH);
    put(box, bl, top + rowH - h);
    put(spk, sl, top + rowH - S);
    box.style.setProperty('--tail-y', `${Math.max(8, Math.min(h - 30, S / 2 - 11))}px`);
    return true;
  }

  /** The speaker the story bubble shows, or null for a plain caption. */
  _bubbleSpeaker() {
    const s = this._s;
    if (!this.story || !s?.focus) return null;
    const info = this.stageInfo?.(null);
    if (!info || (info.kind !== 'scene' && info.kind !== 'media')) return null;
    const sp = info.speaker;
    if (!sp || sp.none) return null;
    if (sp.src || sp.tag) return sp;
    // The look's own companion (Quill); a look without one (plain) keeps the calm caption.
    return hasBrandPiece('companion') ? { companion: true } : null;
  }

  /** Puts the speaker's figure in .spk (built here: its tag is data). */
  _fillSpeaker() {
    const box = this.renderRoot?.querySelector('.spk');
    const sp = this._spk;
    if (!box || !sp) return;
    const key = sp.src ? `src:${sp.src}` : sp.tag ? `tag:${sp.tag}` : 'companion';
    let el = box.firstElementChild;
    if (box.dataset.key !== key || !el) {
      box.replaceChildren();
      if (sp.src) { el = document.createElement('img'); el.src = sp.src; el.alt = ''; }
      else if (sp.tag) { el = document.createElement(sp.tag); el.setAttribute('size', 'sm'); }
      else { el = document.createElement('companion-slot'); el.setAttribute('kind', 'companion'); el.setAttribute('size', 'sm'); el.setAttribute('rest-after', '4000'); }
      box.appendChild(el);
      box.dataset.key = key;
    }
    if (sp.tag) { if (sp.mood) el.setAttribute('mood', sp.mood); else el.removeAttribute('mood'); }
    if (!sp.src && !sp.tag) el.setAttribute('expression', this._s?.waiting === 'beat' ? 'heart' : 'happy');
  }

  /** The bubble pops in on a new beat; the speaker bobs on each new phrase
   *  (transform and opacity only; none with reduced motion). */
  _animateBubble() {
    if (reducedMotion()) return;
    const cap = this.renderRoot?.querySelector('.cap.bubble');
    const spk = this.renderRoot?.querySelector('.spk.placed');
    const seg = this._s?.segment;
    const segKey = seg ? `${seg.blockId ?? ''}#${seg.step ?? ''}#${seg.text?.length ?? 0}` : '';
    if (cap && segKey !== this._popSeg) {
      this._popSeg = segKey;
      cap.style.transformOrigin = cap.classList.contains('tail-left') ? '0% 80%' : `${cap.style.getPropertyValue('--tail-x') || '40px'} 100%`;
      cap.animate([{ opacity: 0, transform: 'translateY(8px) scale(0.94)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(0.2, 1.2, 0.4, 1)' });
      spk?.animate([{ transform: 'none' }, { transform: 'translateY(-10px) rotate(-4deg)' }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
      this._talkK = this._k;
      return;
    }
    if (spk && this._k !== this._talkK && this._s?.playing && !this._s?.waiting) {
      this._talkK = this._k;
      spk.animate([{ transform: 'none' }, { transform: 'translateY(-4px) rotate(2deg)' }, { transform: 'none' }], { duration: 340, easing: 'ease-in-out' });
    }
  }

  /**
   * The title card: beside the picture (left, then right), else in the band
   * above it, else in the band between it and the caption. Never over the
   * picture or its controls, never in the caption's spot (Q-77): with no
   * such room (a phone) there is no title card.
   */
  _placeTitle(info, vp, capBox) {
    const t = this.renderRoot?.querySelector('.ttl');
    if (!t) return;
    // Focus (Q-105): the caption's kicker names the beat; no title card.
    if (this._s?.focus) { capBox?.classList.remove('yield'); t.classList.remove('placed', 'on'); return; }
    const cap = capBox?.getBoundingClientRect();
    capBox?.classList.remove('yield');
    let ok = false;
    const st = info?.stage;
    // Only where the slide's own prose (and its heading) is hidden behind a
    // picture: a text slide or a question card shows its title already.
    if (st && !info.inPlace && (info.kind === 'scene' || info.kind === 'media' || (info.kind === 'text' && info.reading))) {
      const top = Math.max(st.top, vp.top);
      const avoidCap = (l, tp, w) => {
        if (!cap || cap.height === 0) return true;
        const h = t.offsetHeight;
        return l + w <= cap.left || l >= cap.right || tp + h <= cap.top || tp >= cap.bottom;
      };
      // 1. the side bands, top-aligned with the picture, hugging it
      const fit = (max) => { t.style.width = 'auto'; t.style.maxWidth = `${Math.round(max)}px`; const w = Math.ceil(t.getBoundingClientRect().width); t.style.maxWidth = ''; return Math.min(max, w); };
      const lw = Math.min(380, st.left - vp.left - 2 * GAP);
      if (lw >= TITLE_MIN_W) {
        const w = fit(lw);
        ok = this._try(t, st.left - GAP * 2 - w, top, w, vp.bottom - top) && avoidCap(st.left - GAP * 2 - w, top, w);
      }
      const rw = Math.min(380, vp.right - st.right - 2 * GAP);
      if (!ok && rw >= TITLE_MIN_W) ok = this._try(t, st.right + GAP * 2, top, rw, vp.bottom - top) && avoidCap(st.right + GAP * 2, top, rw);
      // 2. the band above the picture
      const vw = vp.right - vp.left;
      const w = Math.min(560, vw - 2 * GAP);
      const cx = vp.left + (vw - w) / 2;
      if (!ok && st.top - vp.top > 2 * GAP) {
        ok = this._try(t, cx, st.top - GAP, w, st.top - vp.top - 2 * GAP, 'bottom') && avoidCap(cx, st.top - GAP - t.offsetHeight, w);
      }
      // 3. the band below the picture, above the caption
      if (!ok) {
        const floor = cap && cap.top > st.bottom ? cap.top - GAP : vp.bottom;
        if (floor - st.bottom > 2 * GAP) ok = this._try(t, cx, st.bottom + GAP, w, floor - st.bottom - 2 * GAP);
      }
      // No room (a phone): no title card. It never takes the caption's spot,
      // which must show the phrase being spoken (Q-77, spec W1 D29n).
    }
    t.classList.toggle('placed', ok);
    t.classList.toggle('on', ok && this._titleOn);
  }

  _skip() {
    this.dispatchEvent(new CustomEvent('narration-action', { detail: { action: 'continue' }, bubbles: true, composed: true }));
  }

  /** Tells the block whether its caption is hidden for the scene's Lens card (it rings the scene's frame), and un-tells the last one. */
  _lensNudge(info, on) {
    const fn = info?.nudge || null;
    if (this._nudgeFn && this._nudgeFn !== fn) { try { this._nudgeFn(false); } catch { /* the block is gone */ } }
    this._nudgeFn = on ? fn : null;
    try { fn?.(!!on); } catch { /* non-fatal */ }
  }

  _renderTitle() {
    // Focus (Q-105): the kicker names the beat; no title card.
    return html`<div class="ttl" aria-hidden="true">${this._s?.focus ? '' : (this.slideTitle || '')}</div>`;
  }

  /** Focus (Q-105): one caption word from its markdown parts. Math waits for
   *  MathLive (lazy, the same loader the prose uses) and is never shown as TeX. */
  _richWord(parts) {
    return parts.map((p) => {
      if (p.t === 'm') {
        if (!this._mathReady) { this._wantMath(); return html`<span class="mwait" aria-hidden="true"></span>`; }
        return html`<math-span class="m" macros=${MATH_MACROS}>${p.v}</math-span>`;
      }
      let out = html`${p.v}`;
      if (p.c) out = html`<code>${out}</code>`;
      if (p.i) out = html`<em>${out}</em>`;
      if (p.b) out = html`<strong>${out}</strong>`;
      return out;
    });
  }

  _wantMath() {
    if (this._mathLoading) return;
    this._mathLoading = loadMathlive().then(() => {
      this._mathReady = true;
      this.requestUpdate();
      // MathLive paints a frame or two later: place the box again then.
      setTimeout(() => this._schedule(), 160);
    }).catch((e) => { console.warn('caption math', e); this._mathLoading = null; });
  }

  render() {
    const s = this._s;
    const seg = s?.segment;
    const title = this._renderTitle();
    this._spk = null;
    // The beat asked the learner to act in the scene: "Your turn", with Skip.
    if (s?.narrated && s.waiting === 'interact') {
      // Detected and dwelling (spec W1 Q-41): a small "Got it" while the result is read, then on.
      if (s.ack) {
        return html`${title}<div class="turn ack" role="status">
          <span class="t-txt"><b><span class="tick" aria-hidden="true"></span>Got it</b><span class="t-why">The narration goes on in a moment.</span></span>
          <button type="button" @click=${() => this._skip()}>Continue</button>
        </div>`;
      }
      // Open exploration has no end a scene can detect: the learner says Done.
      return html`${title}<div class="turn" role="status">
        <span class="t-txt"><b>Your turn</b><span class="t-why">Narration paused.</span> ${seg?.hint || 'Try it on the slide.'}</span>
        ${s.free ? html`<button type="button" class="done" @click=${() => this._skip()}>Done</button>` : ''}
        <button type="button" @click=${() => this._skip()}>Skip</button>
      </div>`;
    }
    // No caption while a question waits for its answer, or while its feedback
    // is read: the options and the explanation need the room.
    // A prompt whose card is on screen (its last phrase, or paused): the
    // card's own stem carries the words, so the caption steps aside (Q-77).
    if (s?.prompt === 'shown' || this.capOff || s?.quiet) { this._lensNudge(null, false); return html`${title}<div class="cap empty" aria-hidden="true"></div>`; }
    if (!s?.narrated || !seg || s.waiting === 'answer' || s.waiting === 'continue') { this._lensNudge(null, false); return html`${title}<div class="cap empty" aria-hidden="true"></div>`; }
    const words = seg.words || [];
    const spans = wordSpans(seg.text, words);
    // The whole beat on "Full text" (spec W1 D29n); else only the phrase
    // being spoken, paused too: a whole beat would cover the picture (a text
    // slide shows its own prose again on pause instead).
    const full = !!this.fullText;
    // A phone-width box: shorter phrases, so a caption stays two lines; a
    // short landscape screen: one line, sized to the box.
    // Focus (pilot 2026-11-26): the pacer's phrase (it steps them), shown
    // whole in normal ink; narrated: the phrase holding the spoken word.
    const fph = s.focus && Array.isArray(s.phrases) && s.phrases.length ? s.phrases : null;
    const phrases = fph || captionPhrases(seg, captionPhraseOpts());
    const wi = s.focus ? -1 : s.wordIndex;
    const k = fph ? Math.min(Math.max(0, s.phrase | 0), fph.length - 1) : phraseAt(phrases, wi);
    const [a, b] = full ? [0, words.length - 1] : (phrases[k] || [0, -1]);
    // The scene's Lens card already says this step (silent Focus, lensCover.js): no caption box.
    // The step still counts; the words stay for a screen reader, and "Full text" shows them.
    const ftBtn = this.menuFull ? '' : html`<button type="button" class="ft" aria-pressed=${this.fullText ? 'true' : 'false'}
        title=${this.fullText ? 'Show one phrase' : 'Show full text'} aria-label=${this.fullText ? 'Show one phrase' : 'Show full text'}
        @click=${() => this.dispatchEvent(new CustomEvent('narration-action', { detail: { action: 'fulltext' }, bubbles: true, composed: true }))}>${this.fullText ? 'One phrase' : 'Full text'}</button>`;
    const info = s.focus && !full && b >= a ? this.stageInfo?.(null) : null;
    const stepText = info?.covered ? seg.text.slice(spans[a]?.[0] ?? 0, spans[b]?.[1] ?? seg.text.length) : '';
    const covered = !!info?.covered?.(a, b, stepText);
    this._lensNudge(info, covered);
    if (covered) return html`${title}<div class="cap covered"><span class="sr">${stepText}</span>${ftBtn}</div>`;
    const sweep = !reducedMotion() && s.playing && !s.waiting;
    const rate = s.rate || 1;
    const parts = [];
    const rich = Array.isArray(seg.rich) && seg.rich.length === words.length ? seg.rich : null;
    // A list item's step (owner r7) reads as a list point: its marker first.
    if (rich && !full && rich[a]?.li != null) {
      let j = a;
      while (j > 0 && !rich[j].item && rich[j - 1]?.li === rich[a].li) j--;
      if (rich[j].item) parts.push(html`<span class="li" aria-hidden="true">${rich[j].item}</span>`);
    }
    for (let i = a; i <= b; i++) {
      const [c0, c1] = spans[i];
      // Focus holds at the end of a beat: the phrase reads as all read.
      const cls = s.focus ? 'ink' : i < wi || (s.waiting === 'beat' && i <= wi) ? 'past' : i === wi ? `now${sweep ? ' sweep' : ''}` : '';
      const dur = Math.max(80, ((words[i][1] - words[i][0]) || 250) / rate);
      parts.push(html`<span class="w ${cls}" style=${i === wi ? `--wd:${Math.round(dur)}ms` : ''}>${rich ? this._richWord(rich[i].parts) : seg.text.slice(c0, c1)}</span>`);
      if (i < b) parts.push(' ');
    }
    // Focus (Q-105): the beat's heading, else the slide's title, as a kicker.
    const kick = s.focus ? (s.kicker || this.slideTitle || '') : '';
    // Story in Focus (Q-105 r3): a speech bubble and its speaker.
    const sp = (this._spk = this._bubbleSpeaker());
    this._k = k;
    // The whole beat is read aloud; the box itself is not a live region (a
    // screen reader user hears the audio, and the prose is one switch away).
    return html`${title}<div class="cap ${full ? 'full' : ''} ${kick ? 'kicked' : ''} ${sp ? 'bubble' : ''}" @pointerdown=${(e) => this._startDrag(e)}>${s.focus ? html`<span class="grip" aria-hidden="true"></span>` : ''}${sp ? html`<span class="tail" aria-hidden="true"></span>` : ''}${sp?.name ? html`<span class="who" aria-hidden="true">${sp.name}</span>` : ''}${kick ? html`<span class="kick" aria-hidden="true">${kick}</span>` : ''}<span class="ph ${full ? '' : k % 2 ? 'pa' : 'pb'}" aria-hidden="true">${parts.length ? parts : seg.text}</span>${ftBtn}</div>${sp ? html`<div class="spk" aria-hidden="true"></div>` : ''}`;
  }
}
customElements.define('narration-captions', NarrationCaptions);
