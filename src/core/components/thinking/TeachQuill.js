import { LitElement, html, svg, css, nothing } from 'lit';
import { resolveQuiz, validLinks } from '../../metacog/teachQuill.js';
import '../../../ui/components/QuillMascot.js';

/**
 * <teach-quill> - Teach Quill (Q-135a S4; fun spec mechanic 1). A view only:
 * the quiz is resolved by core/metacog/teachQuill.js resolveQuiz(); this file
 * never reads a store. Quill is the confused one: the learner builds a chain
 * of links for Quill (tap a card to add it, tap a chain link to take it out;
 * links may be left out). "Ask Quill" runs a 3-item quiz that uses ONLY the
 * learner's links: an item whose needed links are missing fails, and the
 * missing link is named plainly (no blame). The learner fixes the chain and
 * Quill retakes. Quill can only pass if the chain is right.
 *
 * Props:
 *   chain    authored chain { id, links:[{ id, text }], quiz:[{ id, question,
 *            needs:[ids], right, wrong, missingNote? }], ask?, prompt? }
 *            (text fields are { en } objects or strings; ask = Quill's naive
 *            question, prompt = the build instruction; both optional)
 *   initial  optional array of link ids to start the chain with
 *   reorder  boolean: each chain link also gets Move up / Move down buttons
 *            (a host whose chain is graded on order, e.g. sequence-order@1
 *            teach). Off by default: tap-to-add / tap-to-remove only.
 *   locked   boolean: shows the chain, takes no input (after a host's Check)
 *
 * Methods: ask() - the same as the "Ask Quill" button.
 *   setLinks(ids) - restore a chain (host state restore); emits nothing.
 * Events (bubbles + composed):
 *   'chain-change' { detail: { links, action: 'add'|'remove'|'move', id } }
 *   on every learner edit of the chain (never for setLinks / initial)
 *   'chain-built'  { detail: { links } } when the learner asks Quill
 *   'chain-result' { detail: { chainId, step: 'quiz'|'retake', links, passed, total } }
 *   right after, from resolveQuiz. The host logs a 'chain' calibration event.
 *
 * Link order (Q-135c): a quiz item with inOrder: true fails when two of its
 * links sit the wrong way round. The quiz names them plainly ("These two are
 * the wrong way round: X, Y" + the item's orderNote) and the fix-up phase
 * outlines both links in the chain; nothing is missing, so no "Missing link"
 * line for that item.
 *
 * Phases: build -> quiz (items one by one: question, Quill's authored answer,
 * a neutral tick or cross, never a green/red verdict) -> build (fix-up, the
 * missing links outlined) -> retake. No XP, no timer, no sound.
 *
 * Quill: hosts its own <quill-mascot>, whose restraint budget (one act per
 * 20 s) drops extra acts; expressions are free. peek on mount, think while
 * resolving, shrug + surprised on a failed item (never sad), nod on a retake
 * pass, twirl once when all pass. Reduced motion: no reveal pacing, end pose.
 *
 * Looks: Quill (flat lipped link cards, Quill + a speech balloon), plain (no
 * mascot: a neutral "Student" casefile label, index cards, stamps), comic (ink
 * panels and speech balloons). The look is mirrored from <html data-look>
 * onto the host (Firefox has no :host-context).
 */

const txt = (v) => (v == null ? '' : typeof v === 'string' ? v : (v.en ?? Object.values(v)[0] ?? ''));
const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const docLook = () => {
  const l = globalThis.document?.documentElement?.getAttribute('data-look');
  return l === 'plain' || l === 'comic' ? l : 'quill';
};
// Deterministic card order for the tray (not the authored order, which would
// give the chain away). A small string hash; no crypto.
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

const FIRST_MS = 900;   // Quill thinks before the first answer
const STEP_MS = 1300;   // then one item at a time

const mark = (ok) => svg`<svg class="mk ${ok ? 'ok' : 'no'}" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
  <circle cx="14" cy="14" r="12"></circle>
  ${ok ? svg`<path d="M8 14.5 L12.3 18.8 L20 9.8"></path>` : svg`<path d="M9.5 9.5 L18.5 18.5 M18.5 9.5 L9.5 18.5"></path>`}</svg>`;
const plus = svg`<svg class="ic" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M10 4 V16 M4 10 H16"></path></svg>`;
const upIc = svg`<svg class="ic" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4.5 12.5 10 7l5.5 5.5"></path></svg>`;
const downIc = svg`<svg class="ic" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4.5 7.5 10 13l5.5-5.5"></path></svg>`;
const minus = svg`<svg class="ic" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5 5 L15 15 M15 5 L5 15"></path></svg>`;
// Plain: an index card with ruled lines (a line icon, no face).
const fileIcon = svg`<svg class="file" viewBox="0 0 40 40" aria-hidden="true" focusable="false">
  <path class="tab" d="M6 10 V7 H17 L19 10"></path><rect x="6" y="10" width="28" height="22" rx="1.5"></rect>
  <path d="M11 17 H29 M11 22 H29 M11 27 H22"></path></svg>`;

export class TeachQuill extends LitElement {
  static properties = {
    chain: { type: Object },
    initial: { type: Array },
    reorder: { type: Boolean },
    locked: { type: Boolean },
    look: { type: String, state: true },
    _links: { state: true },
    _phase: { state: true },
    _result: { state: true },
    _shown: { state: true },
    _live: { state: true },
  };

  static styles = css`
    :host { display: block; color: var(--text-main); font-family: var(--font-family); container-type: inline-size; }
    *, *::before, *::after { box-sizing: border-box; }
    button { font: inherit; color: inherit; -webkit-tap-highlight-color: transparent; }
    :focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
    h3 { margin: 0; font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: 1.05rem; line-height: 1.25; }
    h3:focus { outline: none; }
    p { margin: 0; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

    .wrap { display: grid; gap: var(--space-4); grid-template-columns: 1fr; }
    @container (min-width: 760px) { .wrap { grid-template-columns: 220px minmax(0, 1fr); align-items: start; } }

    /* ---- the stage: Quill (or the Student label) and a speech balloon ---- */
    .stage { display: flex; align-items: flex-end; gap: var(--space-3); min-width: 0; }
    @container (min-width: 760px) { .stage { flex-direction: column-reverse; align-items: center; position: sticky; top: var(--space-3); } }
    quill-mascot { --quill-size: 76px; flex: none; }
    @container (min-width: 760px) { quill-mascot { --quill-size: 132px; } }
    .who { flex: none; }
    .balloon {
      position: relative; flex: 1 1 auto; min-width: 0; padding: var(--space-3);
      background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
      box-shadow: var(--press-1) var(--lip-color); font-size: 0.98rem; line-height: 1.4; font-weight: var(--fw-medium, 600);
      margin-bottom: 18px;
    }
    .balloon::after {
      content: ''; position: absolute; left: -9px; bottom: 14px; width: 16px; height: 16px; transform: rotate(45deg);
      background: inherit; border-left: var(--rule-w) solid var(--border-color); border-bottom: var(--rule-w) solid var(--border-color);
    }
    @container (min-width: 760px) {
      .balloon { width: 100%; margin-bottom: 4px; }
      .balloon::after { left: 50%; bottom: -9px; margin-left: -8px; border-left: 0; border-bottom: var(--rule-w) solid var(--border-color); border-right: var(--rule-w) solid var(--border-color); }
    }
    .say-who { display: block; margin: 0 0 2px; font-size: var(--fs-small); color: var(--text-muted); font-weight: var(--fw-strong); }

    /* ---- the work area ---------------------------------------------------- */
    .work { display: grid; gap: var(--space-3); min-width: 0; }
    .how { color: var(--text-soft, var(--text-main)); line-height: 1.4; }
    .lbl { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-2); }
    .lbl .n { font-size: var(--fs-small); color: var(--text-muted); }

    ol, ul { list-style: none; margin: 0; padding: 0; }
    .chain {
      display: grid; gap: 14px; padding: var(--space-3); min-height: 76px;
      border: 2px dashed var(--border-color); border-radius: var(--radius-lg); background: var(--bg-base);
    }
    .chain > li { position: relative; min-width: 0; }
    /* the connector between two links of the chain */
    .chain > li + li::before {
      content: ''; position: absolute; left: 25px; top: -15px; height: 14px; border-left: 2px solid var(--text-muted);
    }
    .chain > li + li::after {
      content: ''; position: absolute; left: 21px; top: -9px; width: 8px; height: 8px; transform: rotate(45deg);
      border-right: 2px solid var(--text-muted); border-bottom: 2px solid var(--text-muted);
    }
    .empty { display: grid; place-items: center; min-height: 48px; color: var(--text-muted); text-align: center; font-size: 0.95rem; }

    .link {
      position: relative; display: flex; align-items: center; gap: var(--space-2); width: 100%; min-height: 48px; min-width: 0;
      padding: var(--space-2) var(--space-3) var(--space-2) var(--space-2); cursor: pointer; text-align: left;
      color: var(--text-main); background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
      box-shadow: var(--press-1) var(--lip-color); line-height: 1.35;
      transition: border-color var(--motion-fast) ease, background-color var(--motion-fast) ease;
    }
    .link:hover { border-color: var(--border-hover); }
    .link:active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    .link .t { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
    .num {
      flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: var(--radius-pill);
      background: var(--primary-light); color: var(--primary-text, var(--text-main)); font-weight: var(--fw-heavy, 800); font-size: 0.95rem;
    }
    .in, .in:hover { background: var(--bg-surface); border-color: var(--primary-color); }
    .ic { flex: none; width: 20px; height: 20px; fill: none; stroke: var(--text-muted); stroke-width: 2.4; stroke-linecap: round; }
    .badd {
      flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: var(--radius-pill);
      background: var(--bg-panel-2, var(--bg-base));
    }
    /* reorder: Move up / Move down beside each chain link */
    .chain > li.mvrow { display: flex; align-items: stretch; gap: var(--space-2); }
    .chain > li.mvrow > .link { flex: 1 1 auto; }
    .mv { flex: none; display: flex; flex-direction: column; justify-content: center; gap: var(--space-1); }
    @container (min-width: 560px) { .mv { flex-direction: row; align-items: center; } }
    .mv button {
      display: grid; place-items: center; width: 44px; height: 44px; padding: 0; cursor: pointer;
      background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-pill);
      box-shadow: var(--press-1) var(--lip-color); touch-action: manipulation;
    }
    .mv button:not([disabled]):hover { border-color: var(--border-hover); }
    .mv button:not([disabled]):active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    .mv button[disabled] { cursor: default; opacity: 0.4; box-shadow: none; }
    .mv .ic { stroke: var(--text-main); stroke-width: 2.6; stroke-linejoin: round; }
    .link[disabled] { cursor: default; }
    .swap .swap-h { display: block; font-weight: var(--fw-strong); }
    .pair { display: grid; gap: var(--space-1); margin: var(--space-1) 0; }
    .pair li { display: flex; align-items: baseline; gap: var(--space-2); }
    .pair .pn {
      flex: none; display: inline-grid; place-items: center; min-width: 24px; height: 24px; border-radius: var(--radius-pill);
      background: var(--primary-light); color: var(--primary-text, var(--text-main)); font-weight: var(--fw-heavy, 800); font-size: var(--fs-small);
    }
    .tray { display: grid; gap: var(--space-2); grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); }
    .need { outline: 2px dashed var(--text-muted); outline-offset: 3px; }
    .need-tag { display: block; font-size: var(--fs-small); font-weight: var(--fw-strong); color: var(--text-muted); margin-top: 2px; }

    .actions { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; }
    .go {
      min-height: 48px; padding: 0 var(--space-5, 24px); cursor: pointer; font-weight: var(--fw-strong);
      color: var(--btn-primary-ink, var(--on-primary)); background: var(--btn-primary-bg, var(--primary-color));
      border: 0; border-radius: var(--radius-lg); box-shadow: var(--press-1) var(--primary-hover);
    }
    .go:active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    .go[disabled] { cursor: default; opacity: 0.5; transform: none; }
    .hint { color: var(--text-muted); font-size: var(--fs-small); }

    /* ---- the quiz ---------------------------------------------------------- */
    .had { display: grid; gap: var(--space-1); padding: var(--space-2) var(--space-3); font-size: var(--fs-small); line-height: 1.35;
      color: var(--text-muted); background: var(--bg-base); border: 2px dashed var(--border-color); border-radius: var(--radius-md); }
    .had ol { display: grid; gap: 2px; }
    .had li { display: flex; gap: var(--space-2); color: var(--text-main); }
    .had li .hn { flex: none; min-width: 1.2em; font-weight: var(--fw-strong); color: var(--text-muted); }
    .items { display: grid; gap: var(--space-3); }
    .item {
      display: grid; gap: var(--space-2); padding: var(--space-3); min-width: 0;
      background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
      animation: rise var(--motion-base, 240ms) ease-out both;
    }
    @keyframes rise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
    .qq { font-weight: var(--fw-strong); line-height: 1.35; }
    .qq .k { color: var(--text-muted); margin-right: var(--space-1); }
    .ans { display: flex; align-items: flex-start; gap: var(--space-2); }
    .ans .say {
      flex: 1 1 auto; min-width: 0; padding: var(--space-2) var(--space-3); line-height: 1.4;
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
    }
    .ans .say .by { display: block; font-size: var(--fs-small); color: var(--text-muted); font-weight: var(--fw-strong); }
    .mk { flex: none; width: 34px; height: 34px; margin-top: 4px; }
    .mk circle { fill: var(--bg-panel-2, var(--bg-base)); stroke: var(--text-main); stroke-width: 2; }
    .mk.no circle { fill: none; stroke-dasharray: 3 3; stroke: var(--text-muted); }
    .mk path { fill: none; stroke: var(--text-main); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
    .miss { padding-left: var(--space-3); border-left: 3px solid var(--text-muted); line-height: 1.4; }
    .miss b { font-weight: var(--fw-strong); }
    .miss .why { display: block; color: var(--text-soft, var(--text-main)); font-size: 0.95rem; }
    .sum { font-weight: var(--fw-strong); font-size: 1.05rem; line-height: 1.35; }
    .wait { color: var(--text-muted); }

    /* ---- plain: a casefile, a neutral Student label, index cards, stamps --- */
    :host([data-look="plain"]) .who { display: flex; align-items: center; gap: var(--space-2); }
    :host([data-look="plain"]) .file { width: 40px; height: 40px; fill: none; stroke: var(--text-main); stroke-width: 1.3; stroke-linejoin: round; stroke-linecap: round; }
    :host([data-look="plain"]) .file .tab { stroke: var(--primary-color); stroke-width: 2; }
    :host([data-look="plain"]) .who .nm { display: grid; line-height: 1.2; }
    :host([data-look="plain"]) .who .nm b { font-weight: var(--fw-medium, 600); }
    :host([data-look="plain"]) .who .nm small { color: var(--text-muted); font-size: var(--fs-small); }
    :host([data-look="plain"]) .stage { flex-direction: column; align-items: stretch; gap: var(--space-2); }
    :host([data-look="plain"]) .balloon {
      margin: 0; box-shadow: none; border-width: 1px; border-left: 2px solid var(--primary-color); border-radius: var(--radius-sm);
      background: var(--bg-surface); font-weight: 400;
    }
    :host([data-look="plain"]) .balloon::after { display: none; }
    :host([data-look="plain"]) h3 { font: var(--fw-medium, 600) 1rem/1.3 var(--font-family); }
    :host([data-look="plain"]) .chain { border: 1px solid var(--border-color); border-top: 2px solid var(--primary-color); border-radius: 0 0 var(--radius-sm) var(--radius-sm); background: var(--bg-sunken, var(--bg-panel-2)); }
    :host([data-look="plain"]) .chain > li + li::before { border-left-width: 1px; left: 22px; }
    :host([data-look="plain"]) .chain > li + li::after { display: none; }
    :host([data-look="plain"]) .link { box-shadow: none; transition: none; border-width: 1px; border-radius: var(--radius-sm); background: var(--bg-surface); }
    :host([data-look="plain"]) .link:active, :host([data-look="plain"]) .go:active { transform: none; }
    :host([data-look="plain"]) .in { border-left: 2px solid var(--primary-color); }
    :host([data-look="plain"]) .num { border-radius: var(--radius-xs, 3px); background: transparent; border: 1px solid var(--text-main); color: var(--text-main); font-weight: var(--fw-medium, 600); width: 28px; height: 28px; }
    :host([data-look="plain"]) .badd { border-radius: var(--radius-xs, 3px); background: transparent; border: 1px solid var(--border-color); }
    :host([data-look="plain"]) .ic { stroke-width: 1.6; stroke: var(--text-main); }
    :host([data-look="plain"]) .go { border-radius: var(--radius-sm); box-shadow: none; border: var(--btn-primary-border, 0); }
    :host([data-look="plain"]) .need { outline: 1px dashed var(--text-soft, var(--text-main)); }
    :host([data-look="plain"]) .mv button { box-shadow: none; border-width: 1px; border-radius: var(--radius-sm); background: var(--bg-surface); }
    :host([data-look="plain"]) .mv button:active { transform: none; }
    :host([data-look="plain"]) .mv .ic { stroke-width: 1.8; }
    :host([data-look="plain"]) .pair .pn { border-radius: var(--radius-xs, 3px); background: transparent; border: 1px solid var(--text-main); color: var(--text-main); font-weight: var(--fw-medium, 600); }
    :host([data-look="plain"]) .item { animation: none; box-shadow: none; border-width: 1px; border-radius: var(--radius-sm); background: var(--bg-surface); }
    :host([data-look="plain"]) .ans .say { border-width: 1px; border-radius: var(--radius-sm); background: var(--bg-base); }
    :host([data-look="plain"]) .mk circle { fill: none; stroke-width: 1.3; }
    :host([data-look="plain"]) .mk path { stroke-width: 2; }
    :host([data-look="plain"]) .miss { border-left-width: 2px; border-left-color: var(--primary-color); }
    :host([data-look="plain"]) .stamp {
      display: inline-block; padding: 1px var(--space-2); border: 1px solid currentColor; border-radius: var(--radius-xs, 3px);
      font-size: var(--fs-small); font-weight: var(--fw-medium, 600); letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-soft, var(--text-main));
    }
    :host([data-look="plain"]) .had { border: 1px solid var(--border-color); border-left: 2px solid var(--primary-color); border-radius: var(--radius-sm); }

    /* ---- comic: ink panels and speech balloons --------------------------- */
    :host([data-look="comic"]) .balloon, :host([data-look="comic"]) .ans .say {
      background: var(--comic-bubble-fill); color: var(--comic-bubble-text);
      border: var(--comic-ink-w) solid var(--comic-bubble-line); border-radius: var(--comic-radius-bubble, 18px);
      box-shadow: 3px 4px 0 var(--comic-shadow); font-family: var(--comic-font-letter);
    }
    :host([data-look="comic"]) .balloon::after { border-color: var(--comic-bubble-line); border-width: var(--comic-ink-w); }
    :host([data-look="comic"]) .say-who, :host([data-look="comic"]) .ans .say .by { color: var(--comic-bubble-next); }
    :host([data-look="comic"]) .ans .say { position: relative; margin-left: 4px; }
    :host([data-look="comic"]) .ans .say::after {
      content: ''; position: absolute; left: -8px; top: 12px; width: 13px; height: 13px; transform: rotate(45deg);
      background: var(--comic-bubble-fill); border-left: var(--comic-ink-w) solid var(--comic-bubble-line); border-bottom: var(--comic-ink-w) solid var(--comic-bubble-line);
    }
    :host([data-look="comic"]) h3 {
      justify-self: start; display: inline-block; padding: var(--space-1) var(--space-3); font-family: var(--comic-font-letter);
      background: var(--comic-caption-fill); color: var(--comic-caption-ink);
      border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: var(--radius-xs, 3px);
    }
    :host([data-look="comic"]) .lbl { justify-content: flex-start; }
    :host([data-look="comic"]) .how, :host([data-look="comic"]) .hint, :host([data-look="comic"]) .had { color: var(--comic-text-soft, var(--comic-text)); }
    :host([data-look="comic"]) .chain { background: var(--comic-paper); border: var(--comic-ink-w) dashed var(--comic-ink); border-radius: 4px; }
    :host([data-look="comic"]) .chain > li + li::before, :host([data-look="comic"]) .chain > li + li::after { border-color: var(--comic-ink); border-width: 0 3px 3px 0; }
    :host([data-look="comic"]) .chain > li + li::before { border-width: 0 0 0 3px; }
    :host([data-look="comic"]) .empty { color: var(--comic-text-soft, var(--comic-text)); }
    :host([data-look="comic"]) .link, :host([data-look="comic"]) .item {
      background: var(--comic-paper); color: var(--comic-text);
      border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: 4px 5px 0 var(--comic-shadow);
    }
    :host([data-look="comic"]) .link .t { font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .link:active { transform: translate(3px, 3px); box-shadow: 1px 2px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .in { background: var(--comic-tone-sky); }
    :host([data-look="comic"]) .num, :host([data-look="comic"]) .badd { background: var(--comic-caption-fill); color: var(--comic-caption-ink); border: var(--comic-ink-w-thin) solid var(--comic-ink); }
    :host([data-look="comic"]) .ic { stroke: var(--comic-ink); }
    :host([data-look="comic"]) .need { outline: 3px dashed var(--comic-ink); outline-offset: 4px; }
    :host([data-look="comic"]) .mv button { background: var(--comic-paper); border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: 3px 3px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .mv button:not([disabled]):active { transform: translate(2px, 2px); box-shadow: 1px 1px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .mv .ic { stroke: var(--comic-ink); }
    :host([data-look="comic"]) .pair .pn { background: var(--comic-caption-fill); color: var(--comic-caption-ink); border: var(--comic-ink-w-thin) solid var(--comic-ink); }
    :host([data-look="comic"]) .swap .swap-h { font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .need-tag { color: var(--comic-text); font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .go { background: var(--comic-btn-fill); color: var(--comic-btn-ink); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 4px; box-shadow: 3px 3px 0 var(--comic-shadow); font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .qq { font-family: var(--comic-font-letter); color: var(--comic-text); }
    :host([data-look="comic"]) .qq .k, :host([data-look="comic"]) .miss .why { color: var(--comic-text-soft, var(--comic-text)); }
    :host([data-look="comic"]) .miss { border-left-color: var(--comic-ink); color: var(--comic-text); }
    :host([data-look="comic"]) .mk circle { fill: var(--comic-caption-fill); stroke: var(--comic-ink); stroke-width: 2.5; }
    :host([data-look="comic"]) .mk.no circle { fill: none; }
    :host([data-look="comic"]) .mk path { stroke: var(--comic-ink); }
    :host([data-look="comic"]) .had { background: var(--comic-paper); border: var(--comic-ink-w-thin) dashed var(--comic-ink); border-radius: 4px; }
    :host([data-look="comic"]) .had li { color: var(--comic-text); }
    :host([data-look="comic"]) .had li .hn { color: var(--comic-text-soft, var(--comic-text)); }
    :host([data-look="comic"]) .sum { font-family: var(--comic-font-letter); color: var(--text-main); }
    :host([data-look="comic"]) :focus-visible { outline-color: var(--comic-focus-ring); }

    @media (prefers-reduced-motion: reduce) {
      .item { animation: none; }
      .link, .go { transition: none; }
      .link:active, .go:active, .mv button:active { transform: none !important; }
    }
  `;

  constructor() {
    super();
    this.chain = null;
    this.initial = null;
    this.look = docLook();
    this._links = [];
    this._phase = 'build';   // 'build' | 'quiz'
    this._result = null;
    this._shown = 0;
    this._live = '';
    this._asks = 0;          // how many times the learner asked (0 -> quiz, then retake)
    this._needed = new Set();
    this._swap = new Set();    // links of a misordered pair, outlined in fix-up
    this.reorder = false;
    this.locked = false;
    this._timers = [];
    this._seeded = false;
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

  disconnectedCallback() { this._lookObs?.disconnect(); this._clear(); super.disconnectedCallback(); }

  _syncLook() { this.look = docLook(); if (this.getAttribute('data-look') !== this.look) this.setAttribute('data-look', this.look); }

  willUpdate(changed) {
    if ((changed.has('chain') || changed.has('initial')) && this.chain) {
      // A new chain (or a new start) resets the learner's work.
      if (changed.has('chain') || !this._seeded) {
        this._clear();
        this._links = validLinks(this.chain, this.initial || []);
        this._phase = 'build'; this._result = null; this._shown = 0; this._asks = 0; this._needed = new Set(); this._swap = new Set(); this._live = '';
        this._seeded = true;
      }
    }
  }

  firstUpdated() { if (this.look !== 'plain') this._act('peek'); }

  // ---------------------------------------------------------------- helpers
  get _plain() { return this.look === 'plain'; }
  get _name() { return this._plain ? 'the student' : 'Quill'; }
  get _Name() { return this._plain ? 'The student' : 'Quill'; }
  _mascot() { return this.renderRoot?.querySelector('quill-mascot'); }
  _act(a) { const m = this._mascot(); if (m) m.perform(a); }
  _expr(e) { const m = this._mascot(); if (m) m.setExpression(e); }
  _clear() { for (const t of this._timers) clearTimeout(t); this._timers = []; }
  _later(fn, ms) { this._timers.push(setTimeout(fn, ms)); }
  _linkText(id) { return txt((this.chain?.links || []).find((l) => l.id === id)?.text) || id; }
  _tray() {
    const id = this.chain?.id || '';
    return (this.chain?.links || []).filter((l) => !this._links.includes(l.id))
      .map((l) => ({ l, h: hash(`${id}:${l.id}`) })).sort((a, b) => a.h - b.h).map((x) => x.l);
  }
  _emit(name, detail) { this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail })); }
  _changed(action, id) { this._emit('chain-change', { links: [...this._links], action, id }); }

  /** Host restore: set the chain without emitting (unknown ids dropped). */
  setLinks(ids) {
    if (!this.chain) { this.initial = [...(ids || [])]; return; }
    this._clear();
    this._links = validLinks(this.chain, ids || []);
    this._seeded = true;
    this._phase = 'build';
  }

  // ---------------------------------------------------------------- actions
  _add(id, at) {
    if (this._phase !== 'build' || this.locked) return;
    this._links = [...this._links, id];
    this._changed('add', id);
    this._live = `Added: ${this._linkText(id)}. ${this._links.length} in the chain.`;
    this.updateComplete.then(() => {
      const tray = [...this.renderRoot.querySelectorAll('.tray button.link')];
      (tray[Math.min(at, tray.length - 1)] || this.renderRoot.querySelector('.go'))?.focus();
    });
  }

  _remove(id, at) {
    if (this._phase !== 'build' || this.locked) return;
    this._links = this._links.filter((x) => x !== id);
    this._swap.delete(id);
    this._changed('remove', id);
    this._live = `Taken out: ${this._linkText(id)}. ${this._links.length} in the chain.`;
    this.updateComplete.then(() => {
      const ch = [...this.renderRoot.querySelectorAll('.chain button.link')];
      (ch[Math.min(at, ch.length - 1)] || this.renderRoot.querySelector('.tray button.link'))?.focus();
    });
  }

  /** Move up / Move down on a chain link (reorder): keeps focus on the moved link. */
  _move(i, delta) {
    const to = i + delta;
    if (this._phase !== 'build' || this.locked || to < 0 || to >= this._links.length) return;
    const next = [...this._links];
    const [id] = next.splice(i, 1);
    next.splice(to, 0, id);
    this._links = next;
    this._live = `Moved: ${this._linkText(id)}, now link ${to + 1} of ${next.length}.`;
    this._changed('move', id);
    this.updateComplete.then(() => {
      const row = this.renderRoot.querySelectorAll('.chain > li')[to];
      const b = row?.querySelectorAll('.mv button')[delta < 0 ? 0 : 1];
      (b && !b.disabled ? b : row?.querySelector('.mv button:not([disabled])') || row?.querySelector('button.link'))?.focus();
    });
  }

  /** The "Ask Quill" button: resolve, emit, then reveal Quill's answers one by one. */
  ask() {
    if (!this.chain || !this._links.length || this.locked) return;
    this._clear();
    const links = [...this._links];
    const step = this._asks === 0 ? 'quiz' : 'retake';
    this._asks++;
    const r = resolveQuiz(this.chain, links);
    this._emit('chain-built', { links });
    this._emit('chain-result', { chainId: this.chain.id ?? null, step, links, passed: r.passed, total: r.total });
    this._result = { ...r, step, links };
    this._phase = 'quiz';
    this._shown = 0;
    this._live = '';
    this._needed = new Set(r.items.filter((i) => !i.passed).flatMap((i) => i.missing));
    this._swap = new Set(r.items.filter((i) => !i.passed && i.misordered).flatMap((i) => i.misordered));
    this._expr('happy');
    // One act fits the budget: the reward (twirl) on a retake that passes,
    // otherwise Quill thinks while resolving.
    if (!(step === 'retake' && r.allPassed)) this._act('think');
    this.updateComplete.then(() => this.renderRoot.querySelector('#quiz-h')?.focus());
    if (reduced()) { this._shown = r.items.length; this._done(); return; }
    r.items.forEach((it, k) => this._later(() => this._reveal(k), FIRST_MS + k * STEP_MS));
    this._later(() => this._done(), FIRST_MS + (r.items.length - 1) * STEP_MS + 400);
  }

  _reveal(k) {
    const it = this._result?.items[k];
    if (!it) return;
    this._shown = k + 1;
    if (!it.passed) { this._expr('surprised'); this._act('shrug'); }
    else { this._expr('happy'); if (this._result.step === 'retake') this._act('nod'); }
  }

  _done() {
    const r = this._result;
    if (!r) return;
    this._shown = r.items.length;
    if (r.allPassed) { this._expr('happy'); this._act('twirl'); }
    else this._expr('surprised');
    const miss = [...this._needed].map((id) => this._linkText(id));
    const swap = [...this._swap].map((id) => this._linkText(id));
    this._live = r.allPassed
      ? `${this._Name} got all ${r.total} right.`
      : `${this._Name} got ${r.passed} of ${r.total} right.`
        + (miss.length ? ` Missing link: ${miss.join('; ')}.` : '')
        + (swap.length ? ` Wrong way round: ${swap.join('; ')}.` : '');
  }

  _fix() {
    this._clear();
    this._phase = 'build';
    this._expr('happy');
    this._live = '';
    this.updateComplete.then(() => (this.renderRoot.querySelector('.tray .need') || this.renderRoot.querySelector('.chain .need') || this.renderRoot.querySelector('.tray button.link') || this.renderRoot.querySelector('.go'))?.focus());
  }

  // ---------------------------------------------------------------- render
  _line() {
    const r = this._result;
    if (this._phase === 'quiz') {
      if (this._shown < (r?.items.length || 0)) return 'Let me think. I can only use the links you gave me...';
      if (r.allPassed) return r.step === 'retake' ? 'I got all of them right this time! Now I really get it.' : 'I got all of them right! Your chain makes sense to me.';
      return this._needed.size || !this._swap.size
        ? `I got ${r.passed} of ${r.total}. I think a link was missing from my chain.`
        : `I got ${r.passed} of ${r.total}. I think two links were the wrong way round.`;
    }
    if (this._asks > 0) {
      if (this._needed.size) return 'Oh, so I was missing something. Can you add it to my chain?';
      if (this._swap.size) return 'Oh, two of my links were the wrong way round. Can you swap them?';
      return 'Can you check my chain once more?';
    }
    return txt(this.chain?.ask) || 'I do not get it. Can you teach me, one step at a time?';
  }

  _stage() {
    const plain = this._plain;
    return html`<div class="stage">
      ${plain
        ? html`<div class="who"><span>${fileIcon}</span><span class="nm"><b>Student</b><small>knows only your chain</small></span></div>`
        : html`<quill-mascot class="who" expression="happy"></quill-mascot>`}
      <p class="balloon">${plain ? html`<span class="say-who">Student's note</span>` : nothing}${this._line()}</p>
    </div>`;
  }

  _build() {
    const chain = this._links;
    const tray = this._tray();
    const nm = this._name;
    const how = txt(this.chain?.prompt) || (this.reorder
      ? `Tap the link cards to build the chain for ${nm}, in the order things happen. Use the arrows to move a link; tap a link to take it out. You do not have to use every card.`
      : `Tap the link cards to build the chain for ${nm}, in the order things happen. Tap a link in the chain to take it out. You do not have to use every card.`);
    const again = this._asks > 0;
    return html`<div class="work">
      <p class="how">${how}</p>
      <div class="lbl"><h3 id="chain-h">Your chain for ${nm}</h3><span class="n">${chain.length} ${chain.length === 1 ? 'link' : 'links'}</span></div>
      <ol class="chain" aria-labelledby="chain-h">
        ${chain.length ? chain.map((id, i) => {
          const swap = again && this._swap.has(id);
          return html`<li class=${this.reorder ? 'mvrow' : ''}>
          <button type="button" class="link in ${swap ? 'need' : ''}" ?disabled=${this.locked} @click=${() => this._remove(id, i)}
            aria-label=${`Link ${i + 1}: ${this._linkText(id)}.${swap ? ' Wrong way round.' : ''} Take it out.`}>
            <span class="num" aria-hidden="true">${i + 1}</span><span class="t">${this._linkText(id)}${swap ? html`<span class="need-tag">Wrong way round</span>` : nothing}</span>${minus}</button>
          ${this.reorder ? html`<span class="mv">
            <button type="button" ?disabled=${this.locked || i === 0} @click=${() => this._move(i, -1)}
              aria-label=${`Move up: ${this._linkText(id)}`}>${upIc}</button>
            <button type="button" ?disabled=${this.locked || i === chain.length - 1} @click=${() => this._move(i, 1)}
              aria-label=${`Move down: ${this._linkText(id)}`}>${downIc}</button></span>` : nothing}</li>`;
        })
          : html`<li class="empty">No links yet. Tap a card below.</li>`}
      </ol>
      <div class="lbl"><h3 id="tray-h">Link cards</h3></div>
      ${tray.length
        ? html`<ul class="tray" aria-labelledby="tray-h">${tray.map((l, i) => {
            const need = again && this._needed.has(l.id);
            return html`<li><button type="button" class="link ${need ? 'need' : ''}" ?disabled=${this.locked} @click=${() => this._add(l.id, i)}
              aria-label=${`Add: ${txt(l.text)}${need ? `. ${this._Name} needed this.` : ''}`}>
              <span class="badd" aria-hidden="true">${plus}</span>
              <span class="t">${txt(l.text)}${need ? html`<span class="need-tag">${this._Name} needed this</span>` : nothing}</span></button></li>`;
          })}</ul>`
        : html`<p class="hint">Every card is in the chain.</p>`}
      <div class="actions">
        <button type="button" class="go" ?disabled=${!chain.length || this.locked} @click=${() => this.ask()}>${again ? `Ask ${nm} again` : `Ask ${nm}`}</button>
        ${chain.length ? nothing : html`<span class="hint">Add at least one link first.</span>`}
      </div>
    </div>`;
  }

  _quiz() {
    const r = this._result;
    const plain = this._plain;
    const done = this._shown >= r.items.length;
    const nm = this._name, Nm = this._Name;
    const items = r.items.slice(0, this._shown);
    return html`<div class="work">
      <div class="lbl"><h3 id="quiz-h" tabindex="-1">${Nm}'s quiz${r.step === 'retake' ? ', again' : ''}</h3><span class="n">${r.total} questions</span></div>
      <div class="had"><span id="had-h">${Nm} uses only your chain:</span>
        <ol aria-labelledby="had-h">${r.links.map((id, i) => html`<li><span class="hn" aria-hidden="true">${i + 1}</span><span>${this._linkText(id)}</span></li>`)}</ol></div>
      <ol class="items">
        ${items.map((it, k) => html`<li class="item">
          <p class="qq"><span class="k">${k + 1}.</span>${txt(it.question)}</p>
          <div class="ans">${mark(it.passed)}
            <p class="say"><span class="by">${plain ? 'Student' : 'Quill'} says${plain ? html` <span class="stamp">${it.passed ? 'Right' : 'Not right'}</span>` : nothing}</span>${txt(it.answer)}
              <span class="sr">${it.passed ? '(right)' : '(not right)'}</span></p></div>
          ${it.passed ? nothing : it.missing.length ? html`<p class="miss">${it.missing.length > 1 ? 'Missing links' : 'Missing link'}:
            <b>${it.missing.map((id) => this._linkText(id)).join('; ')}</b>
            <span class="why">${txt(it.missingNote) || `This was not in ${nm === 'Quill' ? "Quill's" : "the student's"} chain.`}</span></p>`
            : it.misordered ? this._swapLine(it, r.links) : nothing}
        </li>`)}
      </ol>
      ${done ? html`
        <p class="sum">${r.allPassed ? `${Nm} got all ${r.total} right. Your chain works.` : `${Nm} got ${r.passed} of ${r.total} right.`}</p>
        ${r.allPassed ? nothing : html`<div class="actions">
          <button type="button" class="go" @click=${() => this._fix()}>Fix the chain</button>
          <span class="hint">${this._needed.size ? `Add the missing link, then ask ${nm} again.` : `Swap the two links, then ask ${nm} again.`}</span></div>`}`
        : html`<p class="wait">${Nm} is answering...</p>`}
    </div>`;
  }

  /** A misordered quiz item: the two links in the order the chain has them. */
  _swapLine(it, links) {
    const [a, b] = it.misordered;
    const pair = links.indexOf(b) < links.indexOf(a) ? [b, a] : [a, b];
    return html`<div class="miss swap"><span class="swap-h">These two are the wrong way round:</span>
      <ol class="pair">${pair.map((id) => html`<li><span class="pn" aria-hidden="true">${links.indexOf(id) + 1}</span><span>${this._linkText(id)}</span></li>`)}</ol>
      <span class="why">${txt(it.orderNote) || `${this._Name} needs "${this._linkText(a)}" to come first.`}</span></div>`;
  }

  render() {
    if (!this.chain) return nothing;
    return html`<div class="wrap">
      ${this._stage()}
      ${this._phase === 'quiz' && this._result ? this._quiz() : this._build()}
    </div>
    <p class="sr" aria-live="polite">${this._live}</p>`;
  }
}

if (!customElements.get('teach-quill')) customElements.define('teach-quill', TeachQuill);
