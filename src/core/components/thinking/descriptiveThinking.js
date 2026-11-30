import { html, svg, css, nothing } from 'lit';
import '../../../ui/components/MarkdownRenderer.js';

/**
 * descriptiveThinking.js - the thinking-layer views of semantic-descriptive@2
 * (Q-135c S2), drawn inside the plugin's own shadow root. Template functions
 * and one stylesheet, the choiceThinking.js pattern (its tk-card family is
 * reused for the cards). What shows when, and every verdict, is
 * core/metacog/descriptiveThinking.js; this file only draws.
 *
 *   kindTag        the small "Cause" / "Other side" label on a point row
 *   markPicker     Covered / Partly / Missed (44px taps)
 *   selfMarkPanel  "Mark it yourself": per point a mark, then tap the sentence
 *   comparePanel   your mark vs the second marker's, the calibration line
 *   handshake      two stamps meet: the marks agree (reduced motion: end pose)
 *   probeCard      ask / whatIf / contrast / look-again cards after a pass
 *   examinerStrip  "Mark the answers first": cast sample answers to mark
 *
 * Authored text goes through markdown-renderer (it sanitises); the learner's
 * own sentences only through Lit text bindings. Looks key on the host's
 * data-look (LookMixin): Quill unprefixed, plain and comic only add.
 * Tokens only.
 */

const t = (v) => (v == null ? '' : typeof v === 'string' ? v : (v.en ?? Object.values(v)[0] ?? ''));

export const KIND_LABEL = {
  definition: 'Definition', cause: 'Cause', effect: 'Effect', mechanism: 'How it works',
  example: 'Example', equation: 'Equation', point: 'Main point', consequence: 'Consequence',
  perspective: 'Other side',
};
export const MARK_LABEL = { covered: 'Covered', partial: 'Partly', missed: 'Missed' };
const MARKS = ['covered', 'partial', 'missed'];

const ICONS = {
  ask: svg`<path d="M7 17.5 C4 15.5 3 13 3 10.5 C3 6.4 6.8 3.5 11.5 3.5 C16.2 3.5 20 6.4 20 10.5 C20 14.6 16.2 17.5 11.5 17.5 L10 17.5 L6 20.5 Z"></path><path d="M9.3 8.6 C9.6 7.3 10.6 6.6 11.7 6.6 C13 6.6 14 7.5 14 8.6 C14 10.2 11.6 10.4 11.6 12"></path><circle cx="11.6" cy="14.6" r="0.6"></circle>`,
  whatIf: svg`<path d="M4 20 V14 C4 11 6 9.5 9 9.5 H17"></path><path d="M14 6.5 L17.5 9.5 L14 12.5"></path><circle cx="19.5" cy="18" r="2.2"></circle>`,
  contrast: svg`<rect x="2.5" y="5" width="8" height="14" rx="1.5"></rect><rect x="13.5" y="5" width="8" height="14" rx="1.5"></rect><path d="M5 9.5 H8 M5 12.5 H8 M16 9.5 H19 M16 12.5 H19"></path>`,
  look: svg`<path d="M2.5 12 C5 7.5 8.3 5.5 12 5.5 C15.7 5.5 19 7.5 21.5 12 C19 16.5 15.7 18.5 12 18.5 C8.3 18.5 5 16.5 2.5 12 Z"></path><circle cx="12" cy="12" r="3"></circle>`,
  pen: svg`<path d="M4 20 L5 15.5 L15.5 5 L19 8.5 L8.5 19 Z"></path><path d="M13.5 7 L17 10.5"></path><path d="M4 20 L8.5 19"></path>`,
  marker: svg`<rect x="4" y="3.5" width="16" height="17" rx="2"></rect><path d="M8 9 L10 11 L13.5 7.5"></path><path d="M8 15.5 H16"></path>`,
  stack: svg`<rect x="3.5" y="6" width="13" height="14" rx="2"></rect><path d="M7.5 6 V4.5 A1.5 1.5 0 0 1 9 3 H19 A1.5 1.5 0 0 1 20.5 4.5 V15.5 A1.5 1.5 0 0 1 19 17 H16.5"></path><path d="M6.5 11 H13.5 M6.5 14.5 H11"></path>`,
};
const icon = (k) => html`<svg class="tk-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[k]}</svg>`;
const tick = svg`<path d="M5 12.5 L10 17.5 L19 7.5"></path>`;

export const descriptiveThinkingStyles = css`
  .dt-kind {
    display: inline-flex; align-items: center; flex: none; padding: 2px 8px; line-height: 1.35;
    font-size: 0.8125rem; font-weight: var(--fw-heavy); letter-spacing: 0.06em; text-transform: uppercase;
    color: var(--primary-text); background: var(--primary-light); border-radius: var(--radius-pill);
    white-space: nowrap;
  }
  .dt-sub { margin: 0 0 var(--space-3); color: var(--text-muted); font-size: 0.95rem; line-height: 1.45; }

  /* One point to mark: its label, its kind, three taps. */
  .dt-points { display: grid; gap: var(--space-3); margin: 0; padding: 0; list-style: none; }
  .dt-point {
    display: grid; gap: var(--space-2); padding: var(--space-3);
    background: var(--bg-panel); border-radius: var(--radius-md); min-width: 0;
  }
  .dt-point-head { display: flex; align-items: flex-start; gap: var(--space-2); flex-wrap: wrap; }
  .dt-point-label { flex: 1 1 14rem; min-width: 0; font-weight: var(--fw-strong); line-height: 1.4; overflow-wrap: anywhere; }
  .dt-marks { display: flex; gap: var(--space-2); flex-wrap: wrap; }
  .dt-mark {
    flex: 1 1 0; min-width: 84px; min-height: 44px; padding: 0 12px; font: inherit; font-weight: var(--fw-heavy); cursor: pointer;
    color: var(--text-main); background: var(--bg-surface); border: var(--rule-w) solid var(--border-color);
    border-radius: var(--radius-md); box-shadow: var(--press-1) var(--lip-color);
    transition: transform 80ms, border-color var(--motion-fast), background var(--motion-fast);
    -webkit-tap-highlight-color: transparent;
  }
  .dt-mark:hover:not([disabled]) { border-color: var(--primary-color); }
  .dt-mark:active:not([disabled]) { transform: translateY(var(--press-travel-sm, 2px)); box-shadow: none; }
  .dt-mark:focus-visible, .dt-sent:focus-visible, .dt-tab:focus-visible, .dt-pick:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
  .dt-mark[disabled] { cursor: default; }
  .dt-mark[aria-checked="true"].covered { background: var(--success-bg); border-color: var(--success-text); color: var(--success-text); box-shadow: var(--press-1) var(--success-text); }
  .dt-mark[aria-checked="true"].partial { background: var(--warn-bg); border-color: var(--warn-text); color: var(--warn-text); box-shadow: var(--press-1) var(--warn-text); }
  .dt-mark[aria-checked="true"].missed { background: var(--bg-panel); border-color: var(--text-muted); color: var(--text-main); box-shadow: var(--press-1) var(--text-muted); }
  .dt-mark[disabled]:not([aria-checked="true"]) { opacity: 0.5; }

  /* The answer's sentences as chips: tap the one that earns the point. */
  .dt-ask-sent { margin: var(--space-1) 0 0; font-size: 0.9rem; font-weight: var(--fw-strong); color: var(--text-muted); }
  .dt-sents { display: flex; flex-direction: column; gap: var(--space-2); }
  .dt-sent {
    display: flex; align-items: flex-start; gap: var(--space-2); width: 100%; min-height: 44px;
    padding: 9px 12px; text-align: left; font: inherit; font-size: 0.95rem; line-height: 1.4; cursor: pointer;
    color: var(--text-main); background: var(--bg-surface); border: var(--rule-w) dashed var(--border-color);
    border-radius: var(--radius-md);
  }
  .dt-sent .n { flex: none; min-width: 1.6em; font-weight: var(--fw-heavy); color: var(--text-muted); }
  .dt-sent .s { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .dt-sent:hover { border-color: var(--primary-color); }
  .dt-sent[aria-pressed="true"] { border-style: solid; border-color: var(--primary-color); background: var(--primary-light); }
  .dt-sent[aria-pressed="true"] .n { color: var(--primary-text); }

  /* Comparison: you vs the second marker. */
  .dt-rows { display: grid; gap: var(--space-2); margin: 0; padding: 0; list-style: none; }
  .dt-row { padding: var(--space-3); border-radius: var(--radius-md); background: var(--bg-panel); border-left: 4px solid var(--border-color); min-width: 0; }
  .dt-row.agree { border-left-color: var(--success-text); }
  .dt-row.differ { border-left-color: var(--accent-gold); }
  .dt-vs { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); margin-top: var(--space-2); }
  .dt-who { display: inline-flex; align-items: center; gap: 6px; font-size: 0.9rem; color: var(--text-muted); }
  .dt-chip {
    display: inline-flex; align-items: center; min-height: 28px; padding: 0 10px; border-radius: var(--radius-pill);
    font-size: 0.85rem; font-weight: var(--fw-heavy); border: var(--rule-w) solid var(--border-color); background: var(--bg-surface); color: var(--text-main);
  }
  .dt-chip.covered { background: var(--success-bg); border-color: var(--success-text); color: var(--success-text); }
  .dt-chip.partial { background: var(--warn-bg); border-color: var(--warn-text); color: var(--warn-text); }
  .dt-chip.none { color: var(--text-muted); border-style: dashed; }
  .dt-same { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; font-size: 0.85rem; font-weight: var(--fw-heavy); }
  .dt-same.yes { color: var(--success-text); }
  .dt-same.no { color: var(--text-muted); }
  .dt-quote { margin: var(--space-2) 0 0; font-size: 0.92rem; line-height: 1.5; color: var(--text-soft); }
  .dt-quote .lbl { display: block; font-size: 0.8125rem; font-weight: var(--fw-heavy); letter-spacing: 0.04em; text-transform: uppercase; color: var(--text-muted); }
  mark.dt-hl {
    background: var(--think-highlight); color: var(--think-highlight-ink); padding: 1px 3px; border-radius: 3px;
    -webkit-box-decoration-break: clone; box-decoration-break: clone;
  }
  .dt-line { margin: var(--space-3) 0 0; padding: var(--space-3); border-radius: var(--radius-md); background: var(--primary-light); color: var(--text-main); font-weight: var(--fw-strong); line-height: 1.45; }
  .dt-score { font-family: var(--font-heading); font-weight: var(--fw-heavy); }
  .dt-pattern { margin: var(--space-2) 0 0; padding-left: var(--space-3); border-left: 3px solid var(--accent-gold); color: var(--text-main); line-height: 1.45; }
  .dt-noted { margin: 0; color: var(--success-text); font-weight: var(--fw-strong); }

  /* Handshake: two stamps meet. */
  .dt-hs { display: flex; align-items: center; gap: var(--space-3); margin-top: var(--space-3); }
  .dt-hs svg { width: 96px; height: 56px; flex: none; overflow: visible; }
  .dt-hs .you { fill: var(--primary-color); }
  .dt-hs .them { fill: var(--stamp-proved); }
  .dt-hs .rim-you { fill: none; stroke: var(--primary-hover); stroke-width: 2; }
  .dt-hs .rim-them { fill: none; stroke: var(--stamp-proved-rim); stroke-width: 2; }
  .dt-hs .hi { fill: none; stroke: var(--stamp-mark); stroke-width: 2; stroke-linecap: round; opacity: 0.5; }
  .dt-hs .mk { fill: none; stroke: var(--stamp-mark); stroke-width: 3.4; stroke-linecap: round; stroke-linejoin: round; }
  .dt-hs .glyph { fill: var(--stamp-mark); font: 700 11px var(--font-heading); text-anchor: middle; }
  .dt-hs .l { animation: dt-in-l 520ms var(--ease-spring, cubic-bezier(0.34, 1.56, 0.64, 1)) both; }
  .dt-hs .r { animation: dt-in-r 520ms var(--ease-spring, cubic-bezier(0.34, 1.56, 0.64, 1)) both; }
  .dt-hs .mid { transform-box: fill-box; transform-origin: center; animation: dt-pop 300ms ease-out 420ms both; }
  @keyframes dt-in-l { from { transform: translateX(-26px) rotate(-12deg); opacity: 0; } to { transform: none; opacity: 1; } }
  @keyframes dt-in-r { from { transform: translateX(26px) rotate(12deg); opacity: 0; } to { transform: none; opacity: 1; } }
  @keyframes dt-pop { from { transform: scale(0.3); opacity: 0; } to { transform: none; opacity: 1; } }
  .dt-hs-t { margin: 0; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.15rem; line-height: 1.2; }
  .dt-hs-s { margin: 2px 0 0; color: var(--text-muted); font-size: 0.92rem; line-height: 1.4; }
  .dt-hs.mini svg { width: 40px; height: 24px; }

  /* Probe cards (tk-card family). */
  .dt-about { margin: 0 0 var(--space-2); font-size: 0.8125rem; color: var(--text-muted); }
  .dt-about b { color: var(--text-soft); font-weight: var(--fw-heavy); }
  .dt-input {
    width: 100%; min-height: 44px; box-sizing: border-box; padding: 10px 12px; font: inherit; color: var(--text-main);
    background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
  }
  .dt-input:focus { outline: none; border-color: var(--primary-color); }
  .dt-verdict { margin: var(--space-3) 0 0; padding: var(--space-2) var(--space-3); border-radius: var(--radius-sm); line-height: 1.45; background: var(--bg-panel); border-left: 4px solid var(--border-color); }
  .dt-verdict.yes { border-left-color: var(--success-text); }
  .dt-verdict.partly { border-left-color: var(--accent-gold); }
  .dt-verdict.no { border-left-color: var(--text-muted); }
  .dt-verdict b { display: block; margin-bottom: 2px; }
  .dt-pair { display: grid; gap: var(--space-2); grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); margin-top: var(--space-3); }
  .dt-pick {
    display: grid; gap: var(--space-1); text-align: left; min-height: 44px; padding: var(--space-3); font: inherit; cursor: pointer;
    color: var(--text-main); background: var(--bg-surface); border: var(--rule-w) solid var(--border-color);
    border-radius: var(--radius-md); box-shadow: var(--press-1) var(--lip-color); line-height: 1.45;
  }
  .dt-pick:hover:not([disabled]) { border-color: var(--primary-color); }
  .dt-pick[disabled] { cursor: default; }
  .dt-pick .tag { font-size: 0.8125rem; font-weight: var(--fw-heavy); letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-muted); }
  .dt-pick[aria-pressed="true"] { border-color: var(--primary-color); background: var(--primary-light); box-shadow: var(--press-1) var(--primary-color); }
  .dt-pick.earns { border-color: var(--success-text); }
  .dt-pick.earns .tag { color: var(--success-text); }
  .dt-lookq { margin: var(--space-2) 0 0; line-height: 1.5; }
  .dt-probe.tk-probe { margin-top: var(--space-4); }
  .dt-probe.tk-probe::before { display: none; }

  /* Examiner strip: cast answers to mark before writing. */
  .dt-ex { margin: 0 0 var(--space-4); }
  .dt-ex-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); }
  .dt-ex-head .tk-kick { margin: 0; flex: 1 1 12rem; }
  .dt-skip {
    min-height: 44px; padding: 0 14px; font: inherit; font-weight: var(--fw-heavy); cursor: pointer;
    color: var(--primary-text); background: none; border: 0; border-radius: var(--radius-md); text-decoration: underline; text-underline-offset: 3px;
  }
  .dt-skip:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
  .dt-tabs { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: var(--space-3) 0; }
  .dt-tab {
    display: inline-flex; align-items: center; gap: var(--space-2); min-height: 48px; padding: 4px 14px 4px 4px; font: inherit; font-weight: var(--fw-heavy); cursor: pointer;
    color: var(--text-main); background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-pill);
    box-shadow: var(--press-1) var(--lip-color);
  }
  .dt-tab[aria-selected="true"] { background: var(--primary-light); border-color: var(--primary-color); box-shadow: var(--press-1) var(--primary-color); }
  .dt-tab .done { width: 18px; height: 18px; fill: none; stroke: var(--success-text); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
  .dt-av {
    width: 38px; height: 38px; flex: none; border-radius: 50%; overflow: hidden; display: grid; place-items: center;
    font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.95rem; color: var(--on-accent);
    box-shadow: inset 0 -3px 0 color-mix(in srgb, var(--text-main) 18%, transparent);
  }
  .dt-av img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .dt-av.c0 { background: var(--accent-teal); }
  .dt-av.c1 { background: var(--accent-violet); }
  .dt-av.c2 { background: var(--accent-coral); }
  .dt-sample { margin: 0 0 var(--space-3); padding: var(--space-3) var(--space-4); background: var(--bg-panel); border-radius: var(--radius-md); line-height: 1.55; overflow-wrap: anywhere; }
  .dt-sample-by { display: flex; align-items: center; gap: var(--space-2); margin: 0 0 var(--space-2); font-weight: var(--fw-heavy); }
  .dt-ex-note { margin: var(--space-3) 0 0; }
  .dt-collapsed { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); margin: 0 0 var(--space-4); padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); background: var(--bg-panel); color: var(--text-muted); }
  .dt-collapsed span { flex: 1 1 12rem; }

  /* ---- plain: casefile forms ---- */
  :host([data-look="plain"]) .dt-kind { background: none; color: var(--text-muted); padding: 0; font-variant: small-caps; text-transform: lowercase; letter-spacing: 0.08em; font-size: 0.85rem; font-weight: 600; }
  :host([data-look="plain"]) .dt-point, :host([data-look="plain"]) .dt-row, :host([data-look="plain"]) .dt-sample { background: none; border-radius: 0; border-top: 1px solid var(--border-color); padding: var(--space-3) 0 0; }
  :host([data-look="plain"]) .dt-row { border-left: 0; }
  :host([data-look="plain"]) .dt-row.differ .dt-same { color: var(--text-main); }
  :host([data-look="plain"]) .dt-mark, :host([data-look="plain"]) .dt-pick, :host([data-look="plain"]) .dt-tab { box-shadow: none; border-width: 1px; border-radius: var(--radius-sm); font-weight: 500; transition: none; }
  :host([data-look="plain"]) .dt-mark:active, :host([data-look="plain"]) .dt-pick:active { transform: none; }
  :host([data-look="plain"]) .dt-mark[aria-checked="true"] { box-shadow: inset 0 0 0 1px currentColor; }
  :host([data-look="plain"]) .dt-tab { border-radius: var(--radius-sm); padding: 4px 14px; }
  :host([data-look="plain"]) .dt-tab[aria-selected="true"] { box-shadow: inset 0 -2px 0 var(--primary-color); background: var(--bg-surface); }
  :host([data-look="plain"]) .dt-av { width: 26px; height: 26px; border-radius: 0; background: none; color: var(--text-main); box-shadow: none; border: 1px solid var(--text-main); font-family: var(--font-ui); font-size: 0.8rem; }
  :host([data-look="plain"]) .dt-sent { border-style: solid; border-width: 1px; border-radius: var(--radius-sm); }
  :host([data-look="plain"]) .dt-line { background: none; border-left: 2px solid var(--primary-color); border-radius: 0; font-weight: 500; }
  :host([data-look="plain"]) .dt-chip { border-width: 1px; border-radius: var(--radius-xs, 3px); font-weight: 600; background: none; }
  :host([data-look="plain"]) .dt-hs-t { font-family: var(--font-ui); font-size: 0.85rem; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; }
  :host([data-look="plain"]) .dt-verdict { border-left-width: 2px; }
  .dt-hs-plain { display: inline-flex; align-items: center; gap: 6px; flex: none; }
  .dt-hs-plain .st {
    padding: 4px 9px; font-family: var(--font-ui); font-size: 0.8125rem; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase;
    border: 3px double var(--primary-text); color: var(--primary-text); border-radius: var(--radius-xs, 3px); transform: rotate(-2deg);
  }
  .dt-hs-plain .st + .eq + .st { transform: rotate(2deg); }
  .dt-hs-plain .eq { font-weight: 700; color: var(--text-muted); }

  /* ---- comic: ink panels, caption boxes ---- */
  :host([data-look="comic"]) .dt-kind { background: var(--comic-tag-fill); color: var(--comic-tag-ink); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: var(--radius-xs, 3px); font-family: var(--comic-font-letter); }
  :host([data-look="comic"]) .dt-point, :host([data-look="comic"]) .dt-row, :host([data-look="comic"]) .dt-sample { background: var(--comic-paper); color: var(--comic-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: var(--radius-xs, 3px); }
  :host([data-look="comic"]) .dt-row.agree { background: var(--comic-tone-sage); }
  :host([data-look="comic"]) .dt-row.differ { background: var(--comic-tone-gold); }
  :host([data-look="comic"]) .dt-mark, :host([data-look="comic"]) .dt-pick, :host([data-look="comic"]) .dt-tab, :host([data-look="comic"]) .dt-sent {
    background: var(--comic-paper); color: var(--comic-text); border: var(--comic-ink-w-thin) solid var(--comic-ink);
    box-shadow: 3px 4px 0 var(--comic-shadow); font-family: var(--comic-font-letter);
  }
  :host([data-look="comic"]) .dt-mark[aria-checked="true"], :host([data-look="comic"]) .dt-pick[aria-pressed="true"],
  :host([data-look="comic"]) .dt-tab[aria-selected="true"], :host([data-look="comic"]) .dt-sent[aria-pressed="true"] { background: var(--comic-tone-sky); color: var(--comic-text); border-color: var(--comic-ink); }
  :host([data-look="comic"]) .dt-mark[aria-checked="true"].covered { background: var(--comic-tone-sage); }
  :host([data-look="comic"]) .dt-mark[aria-checked="true"].partial { background: var(--comic-tone-gold); }
  :host([data-look="comic"]) .dt-line, :host([data-look="comic"]) .dt-collapsed { background: var(--comic-caption-fill); color: var(--comic-caption-ink); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: var(--radius-xs, 3px); font-family: var(--comic-font-letter); }
  :host([data-look="comic"]) .dt-chip { border-color: var(--comic-ink); color: var(--comic-text); background: var(--comic-paper); }
  :host([data-look="comic"]) .dt-chip.covered { background: var(--comic-tone-sage); }
  :host([data-look="comic"]) .dt-chip.partial { background: var(--comic-tone-gold); }
  :host([data-look="comic"]) .dt-sub, :host([data-look="comic"]) .dt-about, :host([data-look="comic"]) .dt-who, :host([data-look="comic"]) .dt-quote,
  :host([data-look="comic"]) .dt-hs-s, :host([data-look="comic"]) .dt-ask-sent { color: var(--comic-text-soft); }
  :host([data-look="comic"]) .dt-hs-t { font-family: var(--comic-font-display); color: var(--comic-text); }
  :host([data-look="comic"]) .dt-hs .rim-you, :host([data-look="comic"]) .dt-hs .rim-them { stroke: var(--comic-ink); stroke-width: 3; }
  :host([data-look="comic"]) .dt-verdict { background: var(--comic-paper); color: var(--comic-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-left-width: 6px; }
  :host([data-look="comic"]) .dt-av { border: var(--comic-ink-w-thin) solid var(--comic-ink); box-shadow: none; }
  :host([data-look="comic"]) .dt-input { border-color: var(--comic-ink); background: var(--comic-paper); color: var(--comic-text); }

  @media (prefers-reduced-motion: reduce) {
    .dt-hs .l, .dt-hs .r, .dt-hs .mid { animation: none; }
    .dt-mark { transition: none; }
    .dt-mark:active { transform: none; }
  }
  @media (max-width: 420px) {
    .dt-mark { min-width: 0; padding: 0 4px; font-size: 0.92rem; }
    :host([data-look="comic"]) .dt-mark { font-size: 0.84rem; letter-spacing: 0; }
    .dt-same { margin-left: 0; }
  }
`;

export function kindTag(kind) {
  if (!kind) return nothing;
  return html`<span class="dt-kind">${KIND_LABEL[kind] || kind}</span>`;
}

/** Covered / Partly / Missed for one point. */
export function markPicker({ value, onPick, label, disabled = false }) {
  return html`<div class="dt-marks" role="radiogroup" aria-label=${label}>
    ${MARKS.map((m) => html`<button type="button" role="radio" class="dt-mark ${m}" aria-checked=${value === m ? 'true' : 'false'}
      ?disabled=${disabled} @click=${() => onPick(m)}>${MARK_LABEL[m]}</button>`)}
  </div>`;
}

/** The learner's sentences with some highlighted (Lit text bindings only). */
function quote(sentences, idxs, lbl) {
  const set = new Set(idxs);
  if (!set.size) return nothing;
  return html`<p class="dt-quote"><span class="lbl">${lbl}</span>${[...set].sort((a, b) => a - b).map((i) =>
    sentences[i] != null ? html`<mark class="dt-hl">${sentences[i]}</mark> ` : nothing)}</p>`;
}

/**
 * "Mark it yourself". rubric rows carry { id, label, kind }. marks: { id: mark },
 * picks: { id: [sentence idx] }.
 */
export function selfMarkPanel({ look, rubric, sentences, marks, picks, onMark, onSentence, onShow, canShow, busy }) {
  const plain = look === 'plain';
  const done = rubric.filter((r) => marks[r.id]).length;
  return html`
    <div class="tk-card dt-self" role="group" aria-label="Mark your own answer">
      <p class="tk-kick"><span class="tk-badge">${icon('pen')}</span>${plain ? 'Self-assessment' : 'Mark it yourself'}</p>
      <p class="dt-sub">${plain ? 'Mark each point as an examiner would. Then compare with the second marker.'
        : 'Be the examiner. Mark each point, then see what the second marker says.'}</p>
      <ol class="dt-points">
        ${rubric.map((r) => {
          const m = marks[r.id];
          const sel = picks[r.id] || [];
          return html`<li class="dt-point">
            <div class="dt-point-head"><span class="dt-point-label">${r.label}</span>${kindTag(r.kind)}</div>
            ${markPicker({ value: m, label: r.label, onPick: (v) => onMark(r.id, v) })}
            ${(m === 'covered' || m === 'partial') && sentences.length ? html`
              <p class="dt-ask-sent">Tap the sentence that earns it (you can skip this)</p>
              <div class="dt-sents">${sentences.map((s, i) => html`<button type="button" class="dt-sent" aria-pressed=${sel.includes(i) ? 'true' : 'false'}
                @click=${() => onSentence(r.id, i)}><span class="n">${i + 1}.</span><span class="s">${s}</span></button>`)}</div>` : nothing}
          </li>`;
        })}
      </ol>
      <div class="tk-actions">
        <button type="button" class="btn-3d btn-primary dt-show" ?disabled=${!canShow || busy} @click=${onShow}>${busy ? 'Marking...' : 'Show the second marker'}</button>
        ${done < rubric.length ? html`<span class="tk-note" style="margin:0">Marked ${done} of ${rubric.length}</span>` : nothing}
      </div>
    </div>`;
}

/** Two stamps meet: the marks agree. mini = the small per-row version. */
export function handshake({ look, title = 'Same mark', sub = '', mini = false }) {
  if (look === 'plain') {
    return html`<div class="dt-hs ${mini ? 'mini' : ''}" role=${mini ? nothing : 'status'}>
      <span class="dt-hs-plain" aria-hidden="true"><span class="st">You</span><span class="eq">=</span><span class="st">Marker</span></span>
      ${mini ? nothing : html`<div><p class="dt-hs-t">${title}</p>${sub ? html`<p class="dt-hs-s">${sub}</p>` : nothing}</div>`}
    </div>`;
  }
  return html`<div class="dt-hs ${mini ? 'mini' : ''}" role=${mini ? nothing : 'status'}>
    <svg viewBox="0 0 96 56" aria-hidden="true" focusable="false">
      <g class="l"><circle class="you" cx="32" cy="28" r="22"></circle><path class="hi" d="M17 20 C19 14 24 10.5 29.5 10"></path>
        <circle class="rim-you" cx="32" cy="28" r="22"></circle>${mini ? nothing : svg`<text class="glyph" x="21" y="32">YOU</text>`}</g>
      <g class="r"><circle class="them" cx="64" cy="28" r="22"></circle><path class="hi" d="M53 18 C55.5 13.5 59.5 10.8 64 10.3"></path>
        <circle class="rim-them" cx="64" cy="28" r="22"></circle></g>
      <g class="mid"><svg x="36" y="12" width="32" height="32" viewBox="0 0 24 24"><path class="mk" d="M5 12.5 L10 17.5 L19 7.5"></path></svg></g>
    </svg>
    ${mini ? nothing : html`<div><p class="dt-hs-t">${title}</p>${sub ? html`<p class="dt-hs-s">${sub}</p>` : nothing}</div>`}
  </div>`;
}

const chip = (m) => html`<span class="dt-chip ${m || 'none'}">${m ? MARK_LABEL[m] : 'Not marked'}</span>`;

/**
 * Your mark vs the second marker. cmp = compareMarks(); line = calibrationLine();
 * teacher: null | 'noted'; pattern: kindPattern() or null.
 */
export function comparePanel({ look, rubric, cmp, line, sentences, teacher, onTeacher, pattern }) {
  const plain = look === 'plain';
  const byId = Object.fromEntries(rubric.map((r) => [r.id, r]));
  return html`
    <div class="tk-card dt-compare" role="group" aria-label="Your marks and the second marker's">
      <p class="tk-kick"><span class="tk-badge">${icon('marker')}</span>${plain ? 'Second marking' : 'You and the second marker'}</p>
      <ol class="dt-rows">
        ${cmp.rows.map((row) => {
          const r = byId[row.pointId] || {};
          return html`<li class="dt-row ${row.agree ? 'agree' : 'differ'}">
            <div class="dt-point-head"><span class="dt-point-label">${r.label}</span>${kindTag(r.kind)}</div>
            <div class="dt-vs">
              <span class="dt-who">You ${chip(row.mark)}</span>
              <span class="dt-who">Second marker ${chip(row.machine)}</span>
              ${row.agree ? html`<span class="dt-same yes">${handshake({ look, mini: true })}Same</span>`
                : html`<span class="dt-same no">Different</span>`}
            </div>
            ${quote(sentences, row.machineSentences, row.machine === 'covered' ? 'The second marker found it here' : 'Closest match the second marker found')}
            ${row.sentenceAgree === true ? html`<p class="dt-quote">You tapped the same sentence.</p>`
              : row.sentenceAgree === false ? quote(sentences, row.sentences, 'You tapped') : nothing}
          </li>`;
        })}
      </ol>
      <p class="dt-line" role="status">${line.text}</p>
      ${line.handshake ? handshake({ look, title: plain ? 'Marks agree' : 'You marked it like a marker', sub: 'Every point got the same mark from both of you.' }) : nothing}
      ${line.teacher ? html`<div class="tk-actions">
        ${teacher === 'noted' ? html`<p class="dt-noted" role="status">Noted. Show this answer to your teacher.</p>`
          : html`<button type="button" class="btn-3d btn-secondary dt-teacher" @click=${onTeacher}>Check with teacher</button>`}
      </div>` : nothing}
      ${pattern ? html`<p class="dt-pattern">${pattern.text}</p>` : nothing}
    </div>`;
}

const VERDICT = {
  yes: { t: 'Yes, that does it.', plain: 'That works.' },
  partly: { t: 'Partly there.', plain: 'Partly.' },
  no: { t: 'Not yet.', plain: 'Not quite.' },
};

/**
 * One probe card. p = a probePlan() entry; st = this card's state
 * { text, verdict, busy, picked, result }; label = the point's label.
 */
export function probeCard({ look, p, st = {}, label, sentences, onAdd, onInput, onCheck, onPick }) {
  const plain = look === 'plain';
  const kind = p.probe?.kind || 'ask';
  const about = label ? html`<p class="dt-about">About: <b>${label}</b></p>` : nothing;
  if (kind === 'whatIf') {
    const v = st.verdict;
    return html`<div class="tk-card tk-whatif dt-probe" data-key=${p.key}>
      <p class="tk-kick"><span class="tk-badge">${icon('whatIf')}</span>What if?</p>
      ${about}
      <div class="tk-say"><markdown-renderer .content=${t(p.probe.text)}></markdown-renderer></div>
      <div class="tk-actions" style="flex-wrap:nowrap">
        <input class="dt-input" type="text" aria-label="Add one sentence" placeholder="Add one sentence"
          .value=${st.text || ''} ?disabled=${!!v} @input=${(e) => onInput(e.target.value)}
          @keydown=${(e) => { if (e.key === 'Enter' && (st.text || '').trim() && !v) onCheck(); }}>
      </div>
      ${v ? html`<div class="dt-verdict ${v}" role="status"><b>${plain ? VERDICT[v].plain : VERDICT[v].t}</b>
        ${v === 'yes' && p.probe.right ? html`<markdown-renderer .content=${t(p.probe.right)}></markdown-renderer>` : nothing}
        ${v !== 'yes' && p.probe.wrong ? html`<markdown-renderer .content=${t(p.probe.wrong)}></markdown-renderer>` : nothing}
      </div>` : html`<div class="tk-actions"><button type="button" class="btn-3d btn-primary dt-whatif-check"
        ?disabled=${!(st.text || '').trim() || st.busy} @click=${onCheck}>${st.busy ? 'Checking...' : 'Check'}</button>
        <span class="tk-note" style="margin:0">Not scored. Just try it.</span></div>`}
    </div>`;
  }
  if (kind === 'contrast') {
    const picked = st.picked;
    const done = Number.isInteger(picked);
    const samples = (p.probe.samples || []).slice(0, 2);
    return html`<div class="tk-card tk-probe dt-probe" data-key=${p.key}>
      <p class="tk-kick"><span class="tk-badge">${icon('contrast')}</span>${plain ? 'Compare' : 'Which one?'}</p>
      ${about}
      <div class="tk-say"><markdown-renderer .content=${t(p.probe.text) || 'Which earns the mark, and why?'}></markdown-renderer></div>
      <div class="dt-pair">
        ${samples.map((s, i) => html`<button type="button" class="dt-pick ${done && s.earns ? 'earns' : ''}" aria-pressed=${picked === i ? 'true' : 'false'}
          ?disabled=${done} @click=${() => onPick(i)}>
          <span class="tag">Answer ${'AB'[i]}${done && s.earns ? ' - earns the mark' : ''}</span>
          <markdown-renderer .content=${t(s.text)}></markdown-renderer>
        </button>`)}
      </div>
      ${done ? html`<div class="dt-verdict ${st.result ? 'yes' : 'no'}" role="status">
        <b>${st.result ? 'Right.' : `Not this one. Answer ${'AB'[samples.findIndex((s) => s.earns)] || ''} earns it.`}</b>
        ${p.probe.why ? html`<markdown-renderer .content=${t(p.probe.why)}></markdown-renderer>` : nothing}
      </div>` : nothing}
    </div>`;
  }
  // ask (incl. look-again and rule probes)
  const lookAgain = p.source === 'disagree' && Number.isInteger(p.sentence);
  const who = p.source === 'hint' ? (plain ? 'Hint' : 'A clue') : plain ? 'A question for you' : 'Quill asks';
  return html`<div class="tk-card tk-probe dt-probe" data-key=${p.key}>
    <p class="tk-kick"><span class="tk-badge">${icon(lookAgain ? 'look' : 'ask')}</span>${lookAgain ? (plain ? 'Look again' : 'Look again') : who}</p>
    ${about}
    <div class="tk-say"><markdown-renderer .content=${t(p.probe.text)}></markdown-renderer></div>
    ${lookAgain && sentences[p.sentence] != null ? html`<p class="dt-lookq"><mark class="dt-hl">${sentences[p.sentence]}</mark></p>` : nothing}
    <div class="tk-actions"><button type="button" class="btn-3d btn-secondary dt-add" @click=${onAdd}>Edit my answer</button></div>
  </div>`;
}

const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

function avatar(look, s, i, src) {
  if (look === 'plain') return html`<span class="dt-av" aria-hidden="true">${'ABC'[i]}</span>`;
  return html`<span class="dt-av c${i % 3}" aria-hidden="true">${src ? html`<img src=${src} alt="">` : initials(s._name)}</span>`;
}

/**
 * "Mark the answers first". samples carry _name (display) and _src (resolved
 * avatar or ''). st = { open, active, marks: { sid: { pid: mark } }, results: { sid: checkSample() } }.
 */
export function examinerStrip({ look, samples, rubric, st, onTab, onMark, onCheck, onSkip, onOpen, onNext }) {
  const plain = look === 'plain';
  const checked = samples.filter((s) => st.results[s.id]).length;
  if (!st.open) {
    return html`<div class="dt-collapsed">
      <span>${checked ? `You marked ${checked} of ${samples.length} sample answers.` : 'Sample answers to mark, before you write.'}</span>
      <button type="button" class="dt-skip dt-open" @click=${onOpen}>${checked ? 'See them again' : 'Mark them'}</button>
    </div>`;
  }
  const s = samples[st.active] || samples[0];
  const idx = samples.indexOf(s);
  const name = plain ? `Candidate ${'ABC'[idx]}` : s._name;
  const marks = st.marks[s.id] || {};
  const res = st.results[s.id];
  const points = rubric.filter((r) => s.marks?.[r.id]);
  const rowOf = (pid) => res?.rows.find((x) => x.pointId === pid);
  const all = points.every((r) => marks[r.id]);
  return html`<div class="tk-card dt-ex" role="group" aria-label="Mark the sample answers first">
    <div class="dt-ex-head">
      <p class="tk-kick"><span class="tk-badge">${icon('stack')}</span>${plain ? 'Marking practice' : 'Mark the answers first'}</p>
      <button type="button" class="dt-skip dt-skipbtn" @click=${onSkip}>Skip to my answer</button>
    </div>
    <p class="dt-sub" style="margin:var(--space-2) 0 0">${plain ? 'Mark each candidate\'s answer against the points, then compare with the examiner.'
      : 'Be the examiner for a minute. Mark these answers, then write your own.'}</p>
    ${samples.length > 1 ? html`<div class="dt-tabs" role="tablist" aria-label="Sample answers">
      ${samples.map((x, i) => html`<button type="button" role="tab" class="dt-tab" aria-selected=${i === idx ? 'true' : 'false'} @click=${() => onTab(i)}>
        ${avatar(look, x, i, x._src)}<span>${plain ? `Candidate ${'ABC'[i]}` : x._name}</span>
        ${st.results[x.id] ? html`<svg class="done" viewBox="0 0 24 24" aria-label="marked">${tick}</svg>` : nothing}
      </button>`)}
    </div>` : html`<div style="height:var(--space-3)"></div>`}
    <div class="dt-sample">
      <p class="dt-sample-by">${avatar(look, s, idx, s._src)}<span>${plain ? `${name}'s answer` : `${name} wrote:`}</span></p>
      <markdown-renderer .content=${t(s.text)}></markdown-renderer>
    </div>
    <ol class="dt-points">
      ${points.map((r) => {
        const row = rowOf(r.id);
        return html`<li class="dt-point">
          <div class="dt-point-head"><span class="dt-point-label">${r.label}</span>${kindTag(r.kind)}</div>
          ${markPicker({ value: marks[r.id], label: r.label, disabled: !!res, onPick: (v) => onMark(s.id, r.id, v) })}
          ${row ? html`<div class="dt-vs">
            ${row.agree ? html`<span class="dt-same yes" style="margin-left:0">${handshake({ look, mini: true })}The examiner agrees</span>`
              : html`<span class="dt-who">The examiner gave ${chip(row.expected)}</span>`}
          </div>` : nothing}
        </li>`;
      })}
    </ol>
    ${res ? html`
      ${res.handshake ? handshake({ look, title: plain ? 'Marks agree' : 'Same marks as the examiner', sub: `All ${res.total} points match.` })
        : html`<p class="dt-line" role="status">You matched the examiner on ${res.agree} of ${res.total} points.</p>`}
      ${s.note ? html`<div class="tk-fb dt-ex-note"><markdown-renderer .content=${t(s.note)}></markdown-renderer></div>` : nothing}
      <div class="tk-actions">
        ${idx < samples.length - 1 ? html`<button type="button" class="btn-3d btn-primary dt-next" @click=${() => onNext(idx + 1)}>Next answer</button>` : nothing}
        <button type="button" class="btn-3d ${idx < samples.length - 1 ? 'btn-secondary' : 'btn-primary'} dt-write" @click=${onSkip}>Now write yours</button>
      </div>
    ` : html`<div class="tk-actions"><button type="button" class="btn-3d btn-primary dt-excheck" ?disabled=${!all} @click=${() => onCheck(s)}>Check my marks</button></div>`}
  </div>`;
}
