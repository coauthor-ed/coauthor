import { LitElement, html, svg, css, nothing } from 'lit';
import { HAND_AT } from '../../metacog/toolBelt.js';

/**
 * <tool-belt> - the tool belt (Q-135a S4; fun spec mechanic 7). A view only:
 * every tool's prompt level comes from core/metacog/toolBelt.js
 * belt(tools, events, beltId); this file never reads the store.
 *
 * Problem types are tools. A plan step asks "which tool?" and the learner
 * taps one. Level 2 = a full card (label + the question it asks), level 1 =
 * a chip (label only; the question is behind a "?" tap), level 0 = "in your
 * hand now": a small peg in the pouch. Fading is the visible mastery: the
 * belt shrinks as tools move into the pouch. A wrong pick never shames: the
 * host recomputes belt() and the prompt simply comes back.
 *
 * What a first-time learner is told (P-054): that this is a plan and costs no
 * marks (until the belt has been used once), that each card's line is a
 * question to ask of the problem, and after a pick which tool fits and that
 * the working comes next. The used belt folds to the picked + fitting tools.
 *
 * Props:
 *   tools        belt() rows [{ id, label, asks, streak, uses, level, inHand }]
 *                (label / asks are { en } objects or strings)
 *   mode         'pick' (a radiogroup, the learner chooses) | 'view' (overview)
 *   picked       tool id the learner chose (set by the component on a pick;
 *                the host may set or clear it)
 *   revealRight  tool id the problem needed, or null: after a pick the host
 *                shows it with a quiet dashed outline and one line of words (never red/green)
 *   disabled     boolean: shows the belt, takes no pick
 *   label        the question line (pick: "Which tool fits?", view: "Your tool belt")
 *
 * Event: 'tool-picked' { detail: { id, level } }, bubbles + composed, on a
 * learner pick (tap, Space/Enter). Never for a value the host sets. The host
 * logs it: thinkingLog 'plan' event with toolBelt.js pickData(...).
 *
 * Keyboard (pick): one roving radiogroup tab stop; arrows / Home / End move
 * the focus only (a pick is logged, so it is never made by moving), Space or
 * Enter picks. 44 px targets, --focus-ring. Reduced motion: no slide into the
 * pouch, the end pose only. No XP, no timer, no sound.
 *
 * Looks: Quill (flat lipped cards hanging from a stitched strap, a leather
 * pouch), plain (sober index cards with a tab, a filing tray), comic (ink
 * panels, a caption box). The look is mirrored from <html data-look> onto the
 * host (Firefox has no :host-context).
 */

const txt = (v) => (v == null ? '' : typeof v === 'string' ? v : (v.en ?? Object.values(v)[0] ?? ''));
const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const docLook = () => {
  const l = globalThis.document?.documentElement?.getAttribute('data-look');
  return l === 'plain' || l === 'comic' ? l : 'quill';
};

// Tints by glyph index (no green / red: those read as a verdict).
const TINTS = ['--accent-blue', '--accent-amber', '--accent-violet', '--accent-gold'];

// Generic tool glyphs (tool ids are authored, so a glyph is picked by index).
// 32 x 32 box. Classes: .b body fill, .r rim, .h highlight, .s rim-under-stroke,
// .k body stroke (for leg-like parts drawn as thick strokes).
const GLYPHS = [
  // wrench
  () => svg`<g class="sc" transform="translate(1 1) scale(1.25)">
    <path class="b r" d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path>
    <path class="h" d="M12.6 4.6a4.6 4.6 0 0 0-2.4 2.6"></path></g>`,
  // ruler
  () => svg`<g transform="rotate(-32 16 16)">
    <rect class="b r" x="2.5" y="10.5" width="27" height="11" rx="2.2"></rect>
    <path class="h" d="M5 13 H27"></path>
    <path class="t" d="M7 21.5v-4.5M11 21.5v-3M15 21.5v-4.5M19 21.5v-3M23 21.5v-4.5"></path></g>`,
  // drafting compass
  () => svg`<path class="s" d="M16 9 L8.5 27.5 M16 9 L23.5 27.5"></path>
    <path class="k" d="M16 9 L8.5 27.5 M16 9 L23.5 27.5"></path>
    <circle class="b r" cx="16" cy="8" r="4.2"></circle>
    <path class="r pin" d="M16 3.8 V1.6"></path>
    <circle class="h-dot" cx="14.8" cy="6.8" r="1.1"></circle>`,
  // magnifier
  () => svg`<path class="s" d="M19.5 19.5 L27.5 27.5"></path>
    <path class="k" d="M19.5 19.5 L27.5 27.5"></path>
    <circle class="g r lens" cx="13" cy="13" r="8.5"></circle>
    <circle class="ring" cx="13" cy="13" r="8.5"></circle>
    <path class="h" d="M8.6 11.2a4.8 4.8 0 0 1 3-3"></path>`,
  // set square
  () => svg`<path class="b r" fill-rule="evenodd" d="M4.5 4.5 L4.5 27.5 L27.5 27.5 Z M9.5 15.5 L9.5 22.5 L16.5 22.5 Z"></path>
    <path class="h" d="M6.6 9.5 V22"></path>`,
  // key
  () => svg`<path class="b r" fill-rule="evenodd" d="M10.5 6 a6.5 6.5 0 1 1 0 13 a6.5 6.5 0 1 1 0-13 Z M10.5 10.3 a2.2 2.2 0 1 0 0 4.4 a2.2 2.2 0 1 0 0-4.4 Z
    M16.4 10.6 H28.5 V14.4 H27 V18 H24 V14.4 H22.5 V17 H19.5 V14.4 H16.4 Z"></path>
    <path class="h" d="M6.4 10.4a4.4 4.4 0 0 1 2.6-2.4"></path>`,
  // protractor
  () => svg`<path class="b r" fill-rule="evenodd" d="M2.5 24 A13.5 13.5 0 0 1 29.5 24 Z M10 24 A6 6 0 0 1 22 24 Z"></path>
    <path class="t" d="M16 10.5v3M6.5 14.4l2.1 2.1M25.5 14.4l-2.1 2.1"></path>
    <path class="h" d="M5.6 19a10.8 10.8 0 0 1 5-5.6"></path>`,
  // pencil
  () => svg`<g transform="rotate(-40 16 16)">
    <rect class="b r" x="4" y="12.5" width="18" height="7"></rect>
    <path class="tip r" d="M22 12.5 L28.5 16 L22 19.5 Z"></path>
    <path class="lead" d="M26.3 14.8 L28.5 16 L26.3 17.2 Z"></path>
    <rect class="cap r" x="1.5" y="12.5" width="3.6" height="7" rx="1.2"></rect>
    <path class="h" d="M6 14.6 H20"></path></g>`,
];

const glyph = (i) => html`<svg class="glyph" viewBox="0 0 32 32" aria-hidden="true" focusable="false"
  style="--tint: var(${TINTS[i % TINTS.length]})">${GLYPHS[i % GLYPHS.length]()}</svg>`;

export class ToolBelt extends LitElement {
  static properties = {
    tools: { type: Array },
    mode: { type: String, reflect: true },
    picked: { type: String },
    revealRight: { type: String },
    disabled: { type: Boolean, reflect: true },
    label: { type: String },
    look: { type: String, state: true },
    _open: { state: true },
  };

  static styles = css`
    :host { display: block; color: var(--text-main); font-family: var(--font-family); container-type: inline-size; }
    *, *::before, *::after { box-sizing: border-box; }
    .q { margin: 0 0 var(--space-2); font-weight: var(--fw-strong); font-size: 1rem; line-height: 1.35; }
    .sum { margin: calc(-1 * var(--space-1)) 0 var(--space-3); color: var(--text-muted); font-size: var(--fs-small); }

    /* ---- the belt: a stitched strap the tools hang from ---------------- */
    .belt { position: relative; display: flex; align-items: flex-start; gap: var(--space-3); padding: 34px 0 6px; min-width: 0; }
    .strap {
      position: absolute; left: 0; right: 0; top: 8px; height: 18px; border-radius: var(--radius-sm);
      background: var(--belt-strap); border: 2px solid var(--belt-strap-rim);
      box-shadow: inset 0 -4px 0 var(--belt-strap-shade);
    }
    .strap::after {
      content: ''; position: absolute; inset: 3px 6px 5px; border-top: 2px dashed var(--belt-stitch); border-bottom: 2px dashed var(--belt-stitch);
      opacity: 0.85;
    }
    .buckle {
      position: absolute; left: 10px; top: 2px; width: 22px; height: 30px; border-radius: 5px;
      border: 4px solid var(--belt-buckle); box-shadow: inset 0 0 0 2px var(--belt-strap-rim), 0 0 0 2px var(--belt-strap-rim);
      background: transparent;
    }
    .slots { display: flex; align-items: flex-start; gap: var(--space-3); flex: 1 1 auto; min-width: 0; padding-left: 40px; }
    .slot { position: relative; display: flex; flex-direction: column; align-items: stretch; min-width: 0; }
    .slot.card-slot { flex: 1 1 0; max-width: 300px; }
    .slot.chip-slot { flex: 0 1 auto; }
    /* the loop each tool hangs by, crossing the strap */
    .loop {
      position: absolute; left: 50%; top: -30px; width: 16px; height: 34px; margin-left: -8px; border-radius: 5px;
      background: var(--belt-loop); border: 2px solid var(--belt-strap-rim); z-index: 0;
    }

    button { font: inherit; color: inherit; -webkit-tap-highlight-color: transparent; }
    .tool {
      position: relative; z-index: 1; cursor: pointer; text-align: left; min-height: 44px; min-width: 0;
      color: var(--text-main); background: var(--bg-panel);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
      box-shadow: var(--press-1) var(--lip-color);
      transition: background-color var(--motion-fast) ease, border-color var(--motion-fast) ease;
    }
    div.tool { cursor: default; }
    button.tool:not([aria-disabled="true"]):hover { border-color: var(--border-hover); }
    button.tool:not([aria-disabled="true"]):active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    :focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
    .tool[aria-checked="true"] { background: var(--primary-light); border-color: var(--primary-color); box-shadow: var(--press-1) var(--primary-hover); }
    .tool[aria-checked="true"] .name { color: var(--primary-text); }
    :host([disabled]) button.tool { cursor: default; }

    /* what this is (first use) and what just happened (after a pick) */
    .intro { margin: 0 0 var(--space-3); max-width: 62ch; font-size: var(--fs-small); line-height: 1.4; color: var(--text-muted); }
    .ask-yourself { font-weight: var(--fw-strong); }
    .after:not(:empty) {
      margin: var(--space-3) 0 0; padding: var(--space-2) var(--space-3); max-width: 62ch;
      font-size: 0.95rem; line-height: 1.4; color: var(--text-main); overflow-wrap: anywhere;
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
    }
    .after:empty { margin: 0; }
    .after .line { display: block; }
    .after .next { display: block; font-weight: var(--fw-strong); }

    /* level 2: the full card */
    .card { display: grid; grid-template-columns: auto 1fr; gap: var(--space-1) var(--space-2); align-items: center; padding: var(--space-3); width: 100%; }
    .card .ico { grid-row: span 2; align-self: start; }
    .name { font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: 1.05rem; line-height: 1.2; overflow-wrap: anywhere; }
    .asks { grid-column: 2; font-size: 0.92rem; line-height: 1.35; color: var(--text-soft, var(--text-main)); overflow-wrap: anywhere; }
    .ico {
      display: grid; place-items: center; width: 44px; height: 44px; border-radius: var(--radius-md);
      background: var(--bg-panel-2, var(--bg-base)); flex: none;
    }
    .glyph { width: 32px; height: 32px; overflow: visible; }
    .b { fill: var(--tint); }
    .g { fill: color-mix(in srgb, var(--tint) 22%, var(--bg-surface)); }
    .r { stroke: var(--belt-glyph-rim); stroke-width: 2; stroke-linejoin: round; }
    .lens { stroke-width: 5.5; }
    .sc .r { stroke-width: 1.6; } .sc .h { stroke-width: 1.3; }
    .pin { stroke-width: 2.4; stroke-linecap: round; }
    .ring { fill: none; stroke: var(--tint); stroke-width: 3; }
    .h { fill: none; stroke: color-mix(in srgb, var(--tint) 35%, var(--bg-surface)); stroke-width: 1.8; stroke-linecap: round; }
    .h-dot { fill: color-mix(in srgb, var(--tint) 35%, var(--bg-surface)); }
    .t { fill: none; stroke: var(--belt-glyph-rim); stroke-width: 1.6; stroke-linecap: round; }
    .s { fill: none; stroke: var(--belt-glyph-rim); stroke-width: 6; stroke-linecap: round; }
    .k { fill: none; stroke: var(--tint); stroke-width: 2.6; stroke-linecap: round; }
    .tip { fill: color-mix(in srgb, var(--tint) 30%, var(--bg-surface)); }
    .lead, .cap { fill: var(--belt-glyph-rim); }
    .cap { fill: var(--bg-panel-2, var(--bg-base)); }

    /* level 1: a split chip, label + a "?" for the question */
    .chip { display: flex; align-items: stretch; min-width: 0; }
    .chip .tool { display: flex; align-items: center; gap: var(--space-2); padding: 0 var(--space-3) 0 var(--space-1);
      border-radius: var(--radius-pill) 0 0 var(--radius-pill); flex: 1 1 auto; }
    .chip .ico { width: 38px; height: 38px; border-radius: var(--radius-pill); }
    .chip .glyph { width: 26px; height: 26px; }
    .chip .name { font-size: 0.98rem; }
    .peek {
      position: relative; z-index: 1; flex: none; padding: 0 var(--space-3); min-width: 44px; min-height: 44px; cursor: pointer; font-family: var(--font-family); font-size: var(--fs-small); font-weight: var(--fw-heavy, 800);
      color: var(--text-muted); background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-left: 0;
      border-radius: 0 var(--radius-pill) var(--radius-pill) 0; box-shadow: var(--press-1) var(--lip-color);
    }
    .peek[aria-expanded="true"] { color: var(--primary-text); background: var(--primary-light); }
    .cap-asks {
      position: relative; margin: var(--space-2) 0 0; padding: var(--space-2) var(--space-3); max-width: 280px;
      font-size: 0.9rem; line-height: 1.35; color: var(--text-soft, var(--text-main));
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
    }

    /* level 0: pegs in the pouch */
    .pouch {
      position: relative; flex: 0 0 auto; display: flex; flex-direction: column; gap: var(--space-1);
      margin-top: -18px; padding: var(--space-2) var(--space-3) var(--space-3); min-width: 0; max-width: 100%;
      background: var(--belt-strap); border: 2px solid var(--belt-strap-rim);
      border-radius: var(--radius-sm) var(--radius-sm) 22px 22px; box-shadow: inset 0 -5px 0 var(--belt-strap-shade);
    }
    .pouch::before {
      content: ''; position: absolute; inset: 4px; border: 2px dashed var(--belt-stitch); border-radius: inherit; opacity: 0.8; pointer-events: none;
    }
    .pouch-lbl { position: relative; margin: 0; font-size: var(--fs-small); font-weight: var(--fw-strong); color: var(--belt-ink); text-align: center; }
    .pegs { position: relative; display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-2); }
    .peg { display: flex; flex-direction: column; align-items: center; gap: 2px; width: 74px; padding: 4px 2px; border-radius: var(--radius-md);
      background: var(--bg-panel); text-align: center; }
    .peg .ico { width: 36px; height: 36px; border-radius: var(--radius-pill); }
    .peg .glyph { width: 24px; height: 24px; }
    .peg .name { font-family: var(--font-family); font-size: 0.78rem; line-height: 1.15; }

    /* the quiet reveal: which tool the problem needed */
    .need { outline: 2px dashed var(--text-muted); outline-offset: 4px; }
    .need-tag { display: block; margin: var(--space-2) 0 0; font-size: var(--fs-small); font-weight: var(--fw-strong); color: var(--text-muted); text-align: center; }
    .peg .need-tag { margin: 2px 0 0; font-size: 0.72rem; }
    .slot .need-tag { text-align: left; padding-left: var(--space-2); }

    .pips { display: inline-flex; gap: 3px; margin-left: var(--space-1); vertical-align: middle; }
    .pip { width: 7px; height: 7px; border-radius: 50%; border: 1.5px solid var(--text-muted); }
    .pip.on { background: var(--text-muted); }
    .card .meta { grid-column: 2; font-size: var(--fs-small); color: var(--text-muted); }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

    /* ---- narrow: the strap runs down the left, tools hang sideways ------ */
    @container (max-width: 759px) {
      .belt { flex-direction: column; align-items: stretch; padding: 0 0 0 34px; gap: var(--space-3); }
      .strap { left: 8px; right: auto; top: 0; bottom: 0; width: 18px; height: auto; box-shadow: inset -4px 0 0 var(--belt-strap-shade); }
      .strap::after { inset: 6px 5px 6px 3px; border: 0; border-left: 2px dashed var(--belt-stitch); border-right: 2px dashed var(--belt-stitch); }
      .buckle { left: 2px; top: 6px; width: 30px; height: 22px; }
      .slots { flex-direction: column; align-items: stretch; padding: 34px 0 0; }
      .slot.card-slot { max-width: none; }
      .slot.chip-slot { align-self: flex-start; max-width: 100%; }
      .loop { left: -30px; top: 50%; width: 34px; height: 16px; margin: -8px 0 0; }
      .slot .loop { top: 22px; }
      .pouch { margin: 0; align-self: stretch; border-radius: var(--radius-sm) 22px 22px var(--radius-sm); }
      .pouch-lbl { text-align: left; padding-left: var(--space-1); }
      .pegs { justify-content: flex-start; }
      .cap-asks { max-width: none; }
    }
    /* a belt with nothing left on the strap: just the pouch */
    .belt.empty .slots { display: none; }

    /* ---- plain: index cards with a tab, a filing tray ------------------ */
    :host([data-look="plain"]) .q { font-weight: var(--fw-medium, 600); font-size: 0.95rem; color: var(--text-soft); }
    :host([data-look="plain"]) .strap { background: transparent; border: 0; border-top: 1px solid var(--rule-strong, var(--border-color)); box-shadow: none; height: 0; top: 18px; border-radius: 0; }
    :host([data-look="plain"]) .strap::after, :host([data-look="plain"]) .buckle, :host([data-look="plain"]) .loop { display: none; }
    :host([data-look="plain"]) .belt { padding-top: 30px; }
    :host([data-look="plain"]) .slots { padding-left: 0; }
    :host([data-look="plain"]) .tool, :host([data-look="plain"]) .peek {
      box-shadow: none; transition: none; border-width: 1px; background: var(--bg-surface);
    }
    :host([data-look="plain"]) button.tool:not([aria-disabled="true"]):active { transform: none; }
    :host([data-look="plain"]) .card { border-radius: 0 var(--radius-sm) var(--radius-sm) var(--radius-sm); border-top: 2px solid var(--primary-color); padding-top: var(--space-3);
}
    :host([data-look="plain"]) .card-slot { margin-top: 12px; }
    :host([data-look="plain"]) .card::before {
      content: ''; position: absolute; left: -1px; top: -12px; width: 44%; height: 10px;
      background: var(--bg-surface); border: 1px solid var(--border-color); border-bottom: 0; border-radius: var(--radius-xs, 3px) var(--radius-xs, 3px) 0 0;
    }
    :host([data-look="plain"]) .tool[aria-checked="true"] { background: var(--primary-light); border-color: var(--primary-color); box-shadow: inset 0 0 0 1px var(--primary-color); }
    :host([data-look="plain"]) .card[aria-checked="true"]::before { background: var(--primary-light); border-color: var(--primary-color); }
    :host([data-look="plain"]) .name { font-family: var(--font-family); font-weight: var(--fw-medium, 600); }
    :host([data-look="plain"]) .ico { background: transparent; border: 1px solid var(--border-color); border-radius: var(--radius-sm); }
    :host([data-look="plain"]) .chip .tool { border-radius: var(--radius-sm) 0 0 var(--radius-sm); }
    :host([data-look="plain"]) .peek { border-radius: 0 var(--radius-sm) var(--radius-sm) 0; border-left: 1px solid var(--border-color); }
    :host([data-look="plain"]) .chip .ico { border-radius: var(--radius-sm); }
    :host([data-look="plain"]) .glyph .b, :host([data-look="plain"]) .glyph .g, :host([data-look="plain"]) .glyph .tip, :host([data-look="plain"]) .glyph .cap { fill: none; }
    :host([data-look="plain"]) .glyph .r, :host([data-look="plain"]) .glyph .t { stroke: var(--text-soft, var(--text-main)); stroke-width: 1.4; }
    :host([data-look="plain"]) .glyph .sc .r { stroke-width: 1.1; }
    :host([data-look="plain"]) .glyph .s { stroke: var(--text-soft, var(--text-main)); stroke-width: 4; }
    :host([data-look="plain"]) .glyph .k { stroke: var(--bg-surface); stroke-width: 1.6; }
    :host([data-look="plain"]) .glyph .ring { stroke: none; }
    :host([data-look="plain"]) .glyph .h, :host([data-look="plain"]) .glyph .h-dot { display: none; }
    :host([data-look="plain"]) .glyph .lead { fill: var(--text-soft, var(--text-main)); }
    :host([data-look="plain"]) .pouch {
      margin-top: -12px; background: var(--bg-sunken, var(--bg-panel-2)); border: 1px solid var(--border-color); border-top: 2px solid var(--primary-color);
      border-radius: 0 0 var(--radius-sm) var(--radius-sm); box-shadow: none;
    }
    :host([data-look="plain"]) .pouch::before { display: none; }
    :host([data-look="plain"]) .pouch-lbl { color: var(--text-muted); font-variant: small-caps; letter-spacing: 0.05em; text-align: left; }
    :host([data-look="plain"]) .peg { background: var(--bg-surface); border: 1px solid var(--border-color); border-radius: var(--radius-xs, 3px) var(--radius-xs, 3px) 0 0; border-bottom: 2px solid var(--primary-color); }
    :host([data-look="plain"]) .peg .ico { border: 0; }
    :host([data-look="plain"]) .need { outline: 1px dashed var(--text-soft, var(--text-main)); outline-offset: 3px; }
    :host([data-look="plain"]) .after:not(:empty) { border-width: 1px; border-left: 2px solid var(--primary-color); border-radius: var(--radius-sm); }
    :host([data-look="plain"]) .cap-asks { border-radius: var(--radius-sm); border-left: 2px solid var(--primary-color); }
    @container (max-width: 759px) {
      :host([data-look="plain"]) .belt { padding: 0; }
      :host([data-look="plain"]) .strap { display: none; }
      :host([data-look="plain"]) .slots { padding-top: 14px; }
      :host([data-look="plain"]) .pouch { margin: 0; }
    }

    /* ---- comic: ink panels, a caption box, the strap inked ------------- */
    :host([data-look="comic"]) .q {
      display: inline-block; padding: var(--space-1) var(--space-3);
      font-family: var(--comic-font-letter); font-weight: var(--fw-strong);
      background: var(--comic-caption-fill); color: var(--comic-caption-ink);
      border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: var(--radius-xs, 3px);
    }
    :host([data-look="comic"]) .sum { color: var(--comic-text-soft, var(--comic-text)); margin-top: 0; }
    :host([data-look="comic"]) .strap, :host([data-look="comic"]) .loop, :host([data-look="comic"]) .pouch { border-color: var(--comic-ink); border-width: var(--comic-ink-w); }
    :host([data-look="comic"]) .buckle { box-shadow: inset 0 0 0 2px var(--comic-ink), 0 0 0 2px var(--comic-ink); }
    :host([data-look="comic"]) .tool, :host([data-look="comic"]) .peek {
      background: var(--comic-paper); color: var(--comic-text);
      border: var(--comic-ink-w) solid var(--comic-ink); border-radius: var(--radius-sm, 6px);
      box-shadow: var(--comic-offset) 0 var(--comic-shadow);
    }
    :host([data-look="comic"]) .chip .tool { border-radius: var(--radius-sm, 6px) 0 0 var(--radius-sm, 6px); box-shadow: 4px 5px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .peek { border-left: 0; border-radius: 0 var(--radius-sm, 6px) var(--radius-sm, 6px) 0; box-shadow: 4px 5px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .slots { padding-bottom: 6px; }
    :host([data-look="comic"]) button.tool:not([aria-disabled="true"]):active { transform: translate(3px, 3px); box-shadow: 2px 3px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .tool[aria-checked="true"] { background: var(--comic-tone-sky); }
    :host([data-look="comic"]) .tool[aria-checked="true"] .name, :host([data-look="comic"]) .name { color: var(--comic-text); font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .asks, :host([data-look="comic"]) .meta { color: var(--comic-text); }
    :host([data-look="comic"]) .ico { background: var(--comic-caption-fill); border: var(--comic-ink-w-thin) solid var(--comic-ink); }
    :host([data-look="comic"]) .glyph .r, :host([data-look="comic"]) .glyph .t, :host([data-look="comic"]) .glyph .s { stroke: var(--comic-ink); }
    :host([data-look="comic"]) .glyph .lead { fill: var(--comic-ink); }
    :host([data-look="comic"]) .peek[aria-expanded="true"] { background: var(--comic-tone-sky); color: var(--comic-text); }
    :host([data-look="comic"]) .cap-asks { background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); }
    :host([data-look="comic"]) .intro { color: var(--comic-text-soft, var(--comic-text)); }
    :host([data-look="comic"]) .after:not(:empty) { background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); }
    :host([data-look="comic"]) .peg { background: var(--comic-paper); border: var(--comic-ink-w-thin) solid var(--comic-ink); }
    :host([data-look="comic"]) .peg .name { color: var(--comic-text); }
    :host([data-look="comic"]) .need { outline: 3px dashed var(--comic-ink); outline-offset: 4px; }
    :host([data-look="comic"]) .need-tag { color: var(--text-main); font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) :focus-visible { outline-color: var(--comic-focus-ring); }

    @media (prefers-reduced-motion: reduce) {
      .tool { transition: none; }
      button.tool:not([aria-disabled="true"]):active { transform: none !important; }
    }
  `;

  constructor() {
    super();
    this.tools = [];
    this.mode = 'pick';
    this.picked = null;
    this.revealRight = null;
    this.disabled = false;
    this.label = '';
    this.look = docLook();
    this._open = new Set();
    this._focusIdx = null;
    this._before = null;
  }

  connectedCallback() {
    super.connectedCallback();
    this._syncLook();
    const root = globalThis.document?.documentElement;
    if (root && typeof MutationObserver === 'function') {
      this._lookObs = new MutationObserver(() => this._syncLook());
      this._lookObs.observe(root, { attributes: true, attributeFilter: ['data-look'] });
    }
  }

  disconnectedCallback() { this._lookObs?.disconnect(); super.disconnectedCallback(); }

  _syncLook() { this.look = docLook(); if (this.getAttribute('data-look') !== this.look) this.setAttribute('data-look', this.look); }

  get _pick() { return this.mode !== 'view'; }

  // Order the learner meets: strap (levels 2 and 1, authored order), then the pouch.
  _rows() {
    let list = (this.tools || []).map((t, i) => ({ ...t, i, level: t.level ?? 2 }));
    // A used belt keeps only the tool picked and the one that fits.
    if (this._used()) list = list.filter((t) => t.id === this.picked || t.id === this.revealRight);
    return { strap: list.filter((t) => t.level > 0), pouch: list.filter((t) => t.level === 0) };
  }

  _used() {
    const has = (id) => (this.tools || []).some((t) => t.id === id);
    return this._pick && !!this.picked && !!this.revealRight && has(this.picked) && has(this.revealRight);
  }

  _order() { const { strap, pouch } = this._rows(); return [...strap, ...pouch]; }

  _choose(t) {
    if (!this._pick || this.disabled) return;
    this.picked = t.id;
    // The belt folds after a pick: keep a keyboard learner's focus on that pick.
    this._refocus = !!this.shadowRoot?.activeElement;
    this._focusIdx = null;
    this.dispatchEvent(new CustomEvent('tool-picked', { bubbles: true, composed: true, detail: { id: t.id, level: t.level } }));
  }

  _onKey(e) {
    if (!this._pick) return;
    const order = this._order();
    if (!order.length) return;
    const ids = order.map((t) => t.id);
    const at = ids.indexOf(this.shadowRoot.activeElement?.dataset?.id);
    const cur = at >= 0 ? at : this._tabIdx(order);
    let next = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (cur + 1) % ids.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (cur + ids.length - 1) % ids.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = ids.length - 1;
    else if ((e.key === ' ' || e.key === 'Enter') && e.target.classList?.contains('tool')) { e.preventDefault(); this._choose(order[cur]); return; }
    if (next == null) return;
    e.preventDefault();
    this._focusIdx = next;
    this.requestUpdate();
    this.updateComplete.then(() => this.renderRoot.querySelector(`button.tool[data-id="${CSS.escape(ids[next])}"]`)?.focus());
  }

  _tabIdx(order) {
    if (this._focusIdx != null && this._focusIdx < order.length) return this._focusIdx;
    const p = order.findIndex((t) => t.id === this.picked);
    return p >= 0 ? p : 0;
  }

  _togglePeek(id) {
    const s = new Set(this._open);
    if (s.has(id)) s.delete(id); else s.add(id);
    this._open = s;
  }

  // FLIP: remember where each tool was and at which level, so a tool that
  // changes level slides into its new place (the pouch, or back on the strap).
  willUpdate(changed) {
    if (changed.has('tools') && this.hasUpdated) {
      const before = new Map();
      for (const el of this.renderRoot.querySelectorAll('[data-flip]')) before.set(el.dataset.flip, { r: el.getBoundingClientRect(), lv: el.dataset.lv });
      this._before = before;
    }
  }

  updated(changed) {
    super.updated?.(changed);
    if (this._refocus && this._used()) {
      this._refocus = false;
      this.renderRoot.querySelector(`button.tool[data-id="${CSS.escape(this.picked)}"]`)?.focus({ preventScroll: true });
    }
    const before = this._before;
    this._before = null;
    if (!before || reduced()) return;
    for (const el of this.renderRoot.querySelectorAll('[data-flip]')) {
      const b = before.get(el.dataset.flip);
      if (!b || b.lv === el.dataset.lv || !el.animate) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !b.r.width) continue;
      const dx = b.r.left - r.left, dy = b.r.top - r.top, s = b.r.width / r.width;
      const plain = this.look === 'plain';
      el.animate([
        { transform: `translate(${dx}px, ${dy}px) scale(${s})`, transformOrigin: '0 0', opacity: plain ? 0.4 : 1 },
        { transform: 'none', transformOrigin: '0 0', opacity: 1 },
      ], { duration: plain ? 220 : 480, easing: plain ? 'ease-out' : 'cubic-bezier(0.34, 1.4, 0.64, 1)' });
    }
  }

  _needTag(t) {
    if (!this.revealRight) return nothing;
    const mine = this.picked === t.id, fits = this.revealRight === t.id;
    const word = mine && fits ? 'Your pick, and it fits' : fits ? 'This one fits' : mine ? 'Your pick' : '';
    return word ? html`<span class="need-tag">${word}</span>` : nothing;
  }

  _askLine(asks) { return html`<span class="ask-yourself">Ask yourself:</span> ${asks}`; }

  /** One line after a pick: which tool fits, and what to do next. */
  _afterLine() {
    if (!this._used()) return nothing;
    const name = (id) => txt(this.tools.find((t) => t.id === id).label);
    const fit = html`<strong>${name(this.revealRight)}</strong>`;
    const said = this.picked === this.revealRight
      ? html`Good plan: ${fit} fits this problem.`
      : html`<span class="line">Your pick: <strong>${name(this.picked)}</strong></span><span class="line">A better fit here: ${fit}</span>`;
    return html`<span>${said}</span> <span class="next">Now work out your answer below.</span>`;
  }

  _pips(t) {
    const n = Math.min(HAND_AT, Math.max(0, t.streak || 0));
    return html`<span class="pips" aria-hidden="true">${Array.from({ length: HAND_AT }, (_, k) => html`<span class="pip ${k < n ? 'on' : ''}"></span>`)}</span>`;
  }

  _card(t, tabIdx, idx) {
    const name = txt(t.label), asks = txt(t.asks);
    const need = this.revealRight === t.id ? 'need' : '';
    const body = html`<span class="ico">${glyph(t.i)}</span><span class="name">${name}</span>
      ${asks ? html`<span class="asks">${this._askLine(asks)}</span>` : nothing}
      ${this._pick ? nothing : html`<span class="meta">Still learning ${this._pips(t)}<span class="sr">, ${t.streak || 0} of ${HAND_AT} right in a row</span></span>`}`;
    return html`<div class="slot card-slot" data-flip=${t.id} data-lv="2"><span class="loop" aria-hidden="true"></span>
      ${this._pick
        ? html`<button type="button" class="tool card ${need}" role="radio" data-id=${t.id}
            aria-checked=${this.picked === t.id ? 'true' : 'false'} tabindex=${idx === tabIdx ? '0' : '-1'}
            aria-disabled=${this.disabled ? 'true' : 'false'}
            aria-label=${asks ? `${name}. Ask yourself: ${asks}` : name}
            @click=${() => this._choose(t)} @focus=${() => { this._focusIdx = idx; }}>${body}</button>`
        : html`<div class="tool card ${need}" role="listitem">${body}</div>`}
      ${this._needTag(t)}</div>`;
  }

  _chip(t, tabIdx, idx) {
    const name = txt(t.label), asks = txt(t.asks);
    const open = this._open.has(t.id);
    const need = this.revealRight === t.id ? 'need' : '';
    const capId = `asks-${t.i}`;
    const body = html`<span class="ico">${glyph(t.i)}</span><span class="name">${name}</span>
      ${this._pick ? nothing : this._pips(t)}`;
    return html`<div class="slot chip-slot" data-flip=${t.id} data-lv="1" role=${this._pick ? nothing : 'listitem'}><span class="loop" aria-hidden="true"></span>
      <div class="chip ${need}">
        ${this._pick
          ? html`<button type="button" class="tool" role="radio" data-id=${t.id}
              aria-checked=${this.picked === t.id ? 'true' : 'false'} tabindex=${idx === tabIdx ? '0' : '-1'}
              aria-disabled=${this.disabled ? 'true' : 'false'} aria-describedby=${open ? capId : nothing}
              @click=${() => this._choose(t)} @focus=${() => { this._focusIdx = idx; }}>${body}</button>`
          : html`<div class="tool">${body}<span class="sr">, hint only, ${t.streak || 0} of ${HAND_AT} right in a row</span></div>`}
        ${asks ? html`<button type="button" class="peek" aria-expanded=${open ? 'true' : 'false'} aria-controls=${capId}
            aria-label=${`When? What to ask yourself for ${name}`} @click=${() => this._togglePeek(t.id)}>When?</button>` : nothing}
      </div>
      ${open && asks ? html`<p class="cap-asks" id=${capId}>${this._askLine(asks)}</p>` : nothing}
      ${this._needTag(t)}</div>`;
  }

  _peg(t, tabIdx, idx) {
    const name = txt(t.label);
    const need = this.revealRight === t.id ? 'need' : '';
    const body = html`<span class="ico">${glyph(t.i)}</span><span class="name">${name}</span>${this._needTag(t)}`;
    return this._pick
      ? html`<button type="button" class="tool peg ${need}" role="radio" data-id=${t.id} data-flip=${t.id} data-lv="0"
          aria-checked=${this.picked === t.id ? 'true' : 'false'} tabindex=${idx === tabIdx ? '0' : '-1'}
          aria-disabled=${this.disabled ? 'true' : 'false'} aria-label=${`${name}, you know this one well`}
          @click=${() => this._choose(t)} @focus=${() => { this._focusIdx = idx; }}>${body}</button>`
      : html`<div class="tool peg ${need}" role="listitem" data-flip=${t.id} data-lv="0" aria-label=${`${name}, you know this one well`}>${body}</div>`;
  }

  render() {
    const { strap, pouch } = this._rows();
    const order = [...strap, ...pouch];
    const tabIdx = this._tabIdx(order);
    const pick = this._pick;
    const q = this.label || (pick ? 'Which tool fits?' : 'Your tool belt');
    const first = pick && !this.picked && !(this.tools || []).some((t) => t.uses || t.streak);
    const total = order.length;
    let idx = 0;
    const strapEls = strap.map((t) => (t.level >= 2 ? this._card(t, tabIdx, idx++) : this._chip(t, tabIdx, idx++)));
    const pouchEls = pouch.map((t) => this._peg(t, tabIdx, idx++));
    return html`
      <p class="q" id="q">${q}</p>
      ${first ? html`<p class="intro" id="intro">Each tool is a way to solve. Tap the one you would use here, then start working. It is only a plan: no marks.</p>` : nothing}
      ${pick ? nothing : html`<p class="sum">Tools you know well: ${pouch.length} of ${total}</p>`}
      <div class="belt ${strap.length ? '' : 'empty'}" role=${pick ? 'radiogroup' : 'list'} aria-labelledby="q" aria-describedby=${first ? 'intro' : nothing}
        aria-disabled=${pick && this.disabled ? 'true' : nothing} @keydown=${this._onKey}>
        <span class="strap" aria-hidden="true"></span><span class="buckle" aria-hidden="true"></span>
        <div class="slots" role="none">${strapEls}</div>
        ${pouch.length ? html`<div class="pouch" role=${pick ? 'group' : 'listitem'} aria-label="You know these well">
          <p class="pouch-lbl" aria-hidden="true">You know these well</p>
          <div class="pegs" role=${pick ? 'none' : 'list'}>${pouchEls}</div></div>` : nothing}
      </div>
      ${pick ? html`<p class="after" role="status">${this._used() ? this._afterLine() : nothing}</p>` : nothing}`;
  }
}

if (!customElements.get('tool-belt')) customElements.define('tool-belt', ToolBelt);
