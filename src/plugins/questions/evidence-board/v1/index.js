/**
 * evidence-board@1 - claim, evidence, reasoning (Q-135c S4).
 *
 * Field shapes (lint-facing; the pure model is core/metacog/evidenceBoard.js, boardProblems()):
 *   { type: "evidence-board@1", id, claim: { en }, skin?: "case" | "council" (default "case"),
 *     bins?: ["support", "against", "irrelevant"]          fixed order; a subset of >= 2 keeps it
 *     cards: [{ id, text: { en }, source?: { en } }]        3-8
 *     answers: { <cardId>: "support" | "against" | "irrelevant" }   the key
 *     reasons?: [{ id, text: { en } }] 2-4, correctReasonId          "Which reasoning links ...?"
 *     pivot?: { cards: [cardId, ...], feedback?: { en } }            load-bearing cards; any one is right
 *     stakeholders?: [{ id, name: { en }, line: { en }, cast?: "<SimFigure role>" }] 2-4   council
 *     vote?: true            council: agreement 1-5 before the cards and after Check; never scored
 *     confidence?: true      one stake chip before Check
 *     shuffle?: false        keep the authored card order
 *     explain?: { en }, feedback?: { correct?: { en }, incorrect?: { en } } }
 *   Response { placed: { cardId: bin }, reasonId?, pivotId?, vote?: { before?, after? }, confidence? }
 *
 * The learner sorts evidence cards into Supports / Against / Not relevant (tap a card then a
 * bin or one of the card's own bin buttons, mouse drag, or the keyboard; no touch handlers,
 * so a swipe that starts on a card scrolls), picks the reasoning, then Check.
 *   case     a cork board: the claim card pinned at the top, cards pinned under it, a red
 *            string (supports) or a dashed navy one (against) from each card to the claim.
 *            plain: a casefile ledger (exhibits, ruled columns, no pins or string).
 *            comic: an inked panel, caption-box cards.
 *   council  a hearing: stakeholders (SimFigure people under quill + comic; plain: a minutes
 *            table) each give one line; the motion on a placard; the trays on a table; the
 *            vote token on a 5-stop track before the cards and after Check (it slides).
 *   pivot    lesson: after Check the learner pulls one card ("which card, if it turned out
 *            false, would change your mind?"): a load-bearing card collapses the case (the
 *            claim card swings off one pin, the strings go slack; council: the speakers are
 *            thrown and the motion is re-read), any other relevant card makes it wobble and
 *            hold, a not-relevant card moves nothing. Never scored in a lesson.
 *   assess   (a test host or hideHints) the pivot is a plain pick before Check and scored;
 *            no vote, no figures, no animation.
 *
 * Events (ctx.logCalibration; none in preview):
 *   evidence   first Check   { questionId, right, total, skin, reasonCorrect?, pivotId?, pivotCorrect? }
 *   vote       before (logged at first Check) and after (first pick)   { questionId, phase, value }
 *   probe      first pull    { questionId, kind: 'pivot', pivotId, pivotCorrect }
 *   confidence logStake(level, isCorrect, { questionId }) on the first Check
 */
import { html, css, svg, nothing } from 'lit';
import { QuestionBase } from '../../../../core/components/QuestionBase.js';
import { EventBus } from '../../../../core/EventBus.js';
import { A11yAnnouncer } from '../../../../core/A11yAnnouncer.js';
import { btn3dStyles, feedbackAnimStyles } from '../../../../ui/sharedStyles.js';
import '../../../../ui/components/MarkdownRenderer.js';
import {
  normalise, featuresOf, place, placedCount, canCheck, responseOf, restoreResponse, score, pullResult, voteShift,
  stampKind, evidenceEvent, voteEvent, pivotProbe, exhibit, binLabel, voteLabel, text as t, BINS, SKINS, VOTE_STOPS,
} from '../../../../core/metacog/evidenceBoard.js';

const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const SVGNS = 'http://www.w3.org/2000/svg';
const TILTS = [-1.6, 1.3, -0.7, 1.8, -1.2, 0.6, -1.9, 1.0];
// Where each card's pin sits along its top edge (%): the strings fan out instead of stacking.
const PIN_X = [30, 64, 44, 72, 36, 58, 26, 50];

// Bin glyphs: shape, not only colour. Supports = a strut holding up, against = a strut
// pushing down, not relevant = set aside (a dash in a ring).
const BIN_ICON = {
  support: svg`<svg class="eb-ic" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M10 3.5 16 10h-3.6v6.5H7.6V10H4Z" fill="currentColor"/></svg>`,
  against: svg`<svg class="eb-ic" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M10 16.5 4 10h3.6V3.5h4.8V10H16Z" fill="currentColor"/></svg>`,
  irrelevant: svg`<svg class="eb-ic" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="6.6" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M6.6 10h6.8" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>`,
};
const icTick = svg`<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4.5 10.5 8.3 14 15.5 6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const icCross = svg`<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M6 6l8 8M14 6l-8 8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>`;

let castMod = null;
const loadCast = () => (castMod ||= import('./castFigure.js').catch((e) => { console.warn('[evidence-board] cast', e); return null; }));

const COPY = {
  case: {
    claim: 'The claim', claimPlain: 'Claim',
    pile: 'Evidence to sort: tap a card, then a column (or drag it).', pileDone: 'Every card is pinned.',
    pullH: 'Pull a card', pullPlain: 'Remove one exhibit',
    pullQ: 'Which card, if it turned out false, would change your mind? Pull it off the board and watch the case.',
    pullQPlain: 'Which exhibit, if it turned out false, would change your mind? Remove it and see whether the claim still stands.',
    collapse: 'The case collapses.', wobble: 'The case wobbles, then holds.', still: 'Nothing moves.',
    tagCollapse: 'Collapses', tagWobble: 'Holds', tagStill: 'Unmoved',
  },
  council: {
    claim: 'The motion', claimPlain: 'Motion',
    pile: 'Evidence before the council: tap a card, then a tray (or drag it).', pileDone: 'Every card is filed.',
    pullH: 'Strike a card from the record', pullPlain: 'Strike one item of evidence',
    pullQ: 'Which card, if it turned out false, would change your mind? Strike it and watch the hearing.',
    pullQPlain: 'Which item, if it turned out false, would change your mind? Strike it and see whether the motion still stands.',
    collapse: 'The motion is in doubt.', wobble: 'The hearing stirs, but the motion stands.', still: 'Nobody stirs.',
    tagCollapse: 'In doubt', tagWobble: 'Stands', tagStill: 'Unmoved',
  },
};

export class EvidenceBoard extends QuestionBase {
  static properties = {
    _placed: { state: true },
    _sel: { state: true },
    _reasonId: { state: true },
    _pivotId: { state: true },
    _vote: { state: true },
    _voteLocked: { state: true },
    _conf: { state: true },
    _pull: { state: true },
    _drop: { state: true },
    _fresh: { state: true },
    _showLB: { state: true },
  };

  static styles = [btn3dStyles, feedbackAnimStyles, QuestionBase.styles, css`
    :host { display: block; }
    .eb { flex: 1 1 100%; width: 100%; container-type: inline-size; display: grid; gap: var(--space-4); min-width: 0; }
    .eb-sec-h { margin: 0 0 var(--space-2); font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.05rem; line-height: 1.3; color: var(--text-main); }
    .eb-note { margin: 0; color: var(--text-soft); line-height: 1.4; font-size: 0.9rem; }
    .eb-ic { width: 18px; height: 18px; flex: none; }

    /* ---- The board (case: cork in a wooden frame) ------------------------------ */
    .eb-board {
      position: relative; isolation: isolate; min-width: 0; overflow-x: clip; display: grid; gap: var(--space-4);
      padding: var(--space-4) var(--space-3) var(--space-4);
      background-color: var(--eb-cork);
      background-image:
        radial-gradient(var(--eb-cork-speck) 1.1px, transparent 1.7px),
        radial-gradient(var(--eb-cork-speck) 0.9px, transparent 1.5px);
      background-size: 13px 11px, 17px 19px;
      background-position: 0 0, 6px 7px;
      border: 10px solid var(--eb-cork-frame);
      border-radius: var(--radius-lg);
      box-shadow: inset 0 0 0 2px var(--eb-cork-frame-hi), var(--press-2) var(--lip-color);
    }
    .eb-strings { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; z-index: 2; }
    .eb-strings path { fill: none; stroke-linecap: round; }
    .eb-strings .sh { stroke: var(--eb-string-shadow); stroke-width: 4.5; transform: translate(1.5px, 2.5px); }
    .eb-strings .st { stroke: var(--eb-string); stroke-width: 2.6; }
    .eb-strings g.against .st { stroke: var(--eb-string-against); stroke-dasharray: 9 5; }
    .eb-strings g.against .sh { stroke-dasharray: 9 5; }
    .eb-strings g { transition: opacity var(--motion-base) ease; }
    .eb-strings g.fresh.support path { stroke-dasharray: 1; stroke-dashoffset: 1; animation: eb-draw 520ms var(--ease-settle, ease-out) 80ms forwards; }
    .eb-strings g.fresh.against { animation: eb-fade 420ms ease-out both; }
    .eb-strings g.slack { opacity: 0.5; }
    .eb-strings g.tremble { animation: eb-tremble 640ms ease-in-out; }
    @keyframes eb-draw { to { stroke-dashoffset: 0; } }
    @keyframes eb-fade { from { opacity: 0; } to { opacity: 1; } }
    @keyframes eb-tremble { 20% { transform: translateX(-2px); } 45% { transform: translateX(2px); } 70% { transform: translateX(-1px); } }

    /* The claim card */
    .eb-claim {
      position: relative; z-index: 3; justify-self: center; width: min(100%, 34rem); box-sizing: border-box;
      padding: var(--space-4) var(--space-4) var(--space-4); text-align: center;
      background: var(--eb-claim); color: var(--eb-card-ink);
      border-radius: 6px; box-shadow: 0 4px 0 var(--eb-claim-edge);
      transform-origin: 18px 8px;
      transition: transform var(--motion-slow, 400ms) var(--ease-spring), margin-bottom var(--motion-slow, 400ms) ease;
    }
    .eb-claim-k {
      display: inline-block; margin: 0 0 var(--space-2); padding: 2px 10px; border: 2px solid var(--eb-claim-kicker); border-radius: 4px;
      font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.78rem; letter-spacing: 0.12em; text-transform: uppercase;
      color: var(--eb-claim-kicker); transform: rotate(-2deg);
    }
    .eb-claim-t { font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: clamp(1.05rem, 3.6cqi, 1.3rem); line-height: 1.35; }
    .eb-claim .eb-pin { position: absolute; top: 8px; }
    .eb-claim .eb-pin.l { left: 10px; }
    .eb-claim .eb-pin.r { right: 10px; }
    .eb-knot { position: absolute; left: 50%; bottom: 10px; width: 12px; height: 12px; margin-left: -6px; border-radius: 50%; background: var(--eb-pin); border: 2px solid var(--eb-pin-rim); box-sizing: border-box; }
    .eb-claim.fx-collapse { transform: translateY(6px) rotate(6deg); margin-bottom: 36px; }
    .eb-claim.fx-collapse .eb-pin.r { animation: eb-pop 420ms ease-in forwards; }
    .eb-claim.fx-wobble { animation: eb-wobble 900ms ease-in-out; }
    .eb-claim-tag {
      position: absolute; right: -6px; top: -14px; z-index: 4; padding: 4px 12px; border-radius: var(--radius-pill);
      font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.85rem; line-height: 1.2;
      background: var(--bg-surface); color: var(--text-main); border: 2px solid var(--border-color); box-shadow: var(--press-1) var(--lip-color);
      animation: eb-tag 520ms var(--ease-spring) both;
    }
    .eb-claim-tag.collapse { background: var(--eb-find); color: var(--eb-find-ink); border-color: var(--eb-find-rim); box-shadow: var(--press-1) var(--eb-find-rim); }
    @keyframes eb-wobble { 15% { transform: rotate(-3.5deg); } 35% { transform: rotate(3deg); } 55% { transform: rotate(-2deg); } 75% { transform: rotate(1deg); } 100% { transform: rotate(0); } }
    @keyframes eb-pop { 40% { transform: translateY(-10px) scale(1.15); opacity: 1; } 100% { transform: translate(14px, 40px) rotate(70deg); opacity: 0; } }
    @keyframes eb-tag { 0% { transform: scale(0.4) rotate(-10deg); opacity: 0; } 100% { transform: scale(1) rotate(3deg); opacity: 1; } }

    /* Push pins: flat fill, one shade, one highlight, a rim */
    .eb-pin {
      width: 18px; height: 18px; border-radius: 50%; box-sizing: border-box; z-index: 4;
      background: var(--eb-pin); border: 2px solid var(--eb-pin-rim);
      box-shadow: inset -3px -3px 0 var(--eb-pin-shade), inset 3px 3px 0 -1px var(--eb-pin-hi);
    }

    /* The folder of unsorted evidence */
    .eb-pile {
      position: relative; z-index: 3; min-width: 0; padding: var(--space-3); border-radius: var(--radius-md);
      background: var(--eb-folder); box-shadow: 0 4px 0 var(--eb-folder-edge);
    }
    .eb-pile.empty { padding: var(--space-2) var(--space-3); }
    .eb-pile-h { margin: 0 0 var(--space-3); font-weight: var(--fw-strong); font-size: 0.9rem; line-height: 1.35; color: var(--eb-tape-ink); }
    .eb-pile.empty .eb-pile-h { margin: 0; }
    .eb-pile-cards { display: grid; gap: var(--space-3); grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr)); }
    .eb-pile.over { outline: 3px dashed var(--eb-tape-ink); outline-offset: -6px; }

    /* Bins */
    .eb-bins { display: grid; gap: var(--space-3); grid-template-columns: repeat(var(--nb), minmax(0, 1fr)); align-items: stretch; }
    .eb-bin {
      position: relative; min-width: 0; display: flex; flex-direction: column; gap: var(--space-3);
      padding: var(--space-2) var(--space-2) var(--space-3); border-radius: var(--radius-md);
      border: 3px dashed var(--eb-cork-line); min-height: 120px;
      transition: border-color var(--motion-fast) ease, background-color var(--motion-fast) ease;
    }
    .eb-bin.armed { border-style: solid; border-color: var(--primary-color); background: color-mix(in srgb, var(--primary-color) 12%, transparent); cursor: pointer; }
    .eb-bin.over { border-style: solid; border-color: var(--primary-color); background: color-mix(in srgb, var(--primary-color) 20%, transparent); }
    .eb-bin-h { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }
    .eb-tape {
      display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px 5px 9px; transform: rotate(-1.2deg);
      background: var(--eb-tape); color: var(--eb-tape-ink); border-radius: 2px;
      font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.92rem; letter-spacing: 0.02em;
      box-shadow: 0 2px 0 var(--eb-card-edge);
    }
    .b-against .eb-tape { transform: rotate(1deg); }
    .eb-count { min-width: 28px; height: 28px; padding: 0 6px; box-sizing: border-box; display: grid; place-items: center; border-radius: var(--radius-pill); background: var(--eb-tape); color: var(--eb-tape-ink); font-weight: var(--fw-heavy); font-size: 0.85rem; }
    .eb-bin-cards { display: grid; gap: var(--space-4); padding-top: 4px; }
    .eb-drop { margin: auto 0; padding: var(--space-2); text-align: center; font-size: 0.85rem; font-weight: var(--fw-strong); color: var(--eb-tape-ink); background: var(--eb-tape); border-radius: var(--radius-sm); opacity: 0.85; }

    /* Cards: ruled index cards with a paper lip */
    .eb-cw { position: relative; min-width: 0; }
    .eb-card {
      position: relative; z-index: 3; display: grid; gap: 6px; width: 100%; min-height: 64px; box-sizing: border-box; margin: 0;
      padding: 22px 12px 12px 12px; text-align: left; cursor: grab; font: inherit; font-size: 0.92rem; line-height: 1.4;
      color: var(--eb-card-ink); background-color: var(--eb-card);
      background-image: linear-gradient(to bottom, transparent 0 18px, var(--eb-card-rule) 18px 20px, transparent 20px);
      border: 0; border-radius: 4px; box-shadow: 0 3px 0 var(--eb-card-edge);
      rotate: var(--tilt, 0deg);
      transition: transform var(--motion-fast) var(--ease-spring), box-shadow var(--motion-fast) ease, opacity var(--motion-base) ease;
      -webkit-tap-highlight-color: transparent;
    }
    .eb-card:hover:not(:disabled) { transform: translateY(-2px); }
    .eb-card:focus-visible { outline: var(--focus-ring); outline-offset: 3px; }
    .eb-card[aria-pressed="true"] { transform: translateY(-4px) scale(1.02); box-shadow: 0 7px 0 var(--eb-card-edge), 0 0 0 3px var(--primary-color); rotate: 0deg; }
    .eb-card:disabled { cursor: default; }
    .eb-card.pull { cursor: pointer; }
    .eb-card .eb-pin { position: absolute; top: -7px; left: var(--pin-x, 50%); margin-left: -9px; }
    .eb-card.fresh .eb-pin { animation: eb-pin 380ms var(--ease-spring) both; }
    .eb-card.fresh { animation: eb-land 380ms var(--ease-spring) both; }
    @keyframes eb-pin { 0% { transform: translateY(-16px) scale(1.6); opacity: 0; } 100% { transform: none; opacity: 1; } }
    @keyframes eb-land { 0% { transform: scale(1.05) translateY(-6px); } 100% { transform: none; } }
    .eb-ex {
      position: absolute; top: 3px; left: 8px; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.78rem;
      color: var(--eb-claim-kicker); letter-spacing: 0.04em;
    }
    .eb-ct { min-width: 0; overflow-wrap: anywhere; }
    .eb-src { font-size: 0.78rem; font-style: italic; color: var(--eb-card-soft); }
    .b-irrelevant .eb-card { opacity: 0.88; }
    .eb-card.right { box-shadow: 0 3px 0 var(--eb-card-edge), 0 0 0 3px var(--success-text); }
    .eb-card.wrong { box-shadow: 0 3px 0 var(--eb-card-edge), 0 0 0 3px var(--error-text); }
    .eb-v { position: absolute; top: -10px; right: -8px; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; color: var(--on-accent); z-index: 5; }
    .eb-v svg { width: 16px; height: 16px; }
    .right .eb-v { background: var(--success-text); }
    .wrong .eb-v { background: var(--error-text); }
    .eb-belongs { font-size: 0.8rem; color: var(--eb-card-ink); }
    .eb-belongs b { font-weight: var(--fw-heavy); }
    .eb-lb {
      justify-self: start; padding: 2px 10px; border-radius: var(--radius-pill); font-size: 0.75rem; font-weight: var(--fw-heavy);
      background: var(--eb-find); color: var(--eb-find-ink); box-shadow: 0 2px 0 var(--eb-find-rim);
    }
    .eb-card.pulled { transform: translate(6px, 12px) rotate(7deg); opacity: 0.4; box-shadow: none; }
    .eb-card.pulled.fresh-pull { animation: eb-fall 620ms cubic-bezier(.5,0,.75,0) both; }
    .eb-card.pulled .eb-pin { visibility: hidden; }
    @keyframes eb-fall { 0% { transform: none; opacity: 1; } 25% { transform: translateY(-8px) rotate(-3deg); opacity: 1; } 100% { transform: translate(6px, 12px) rotate(7deg); opacity: 0.4; } }
    .eb-pulled { justify-self: start; font-size: 0.75rem; font-weight: var(--fw-heavy); text-transform: uppercase; letter-spacing: 0.08em; color: var(--eb-card-soft); }

    /* A selected card's own bin buttons */
    .eb-quick { position: relative; z-index: 6; display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-2); padding: var(--space-2); border-radius: var(--radius-md); background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); box-shadow: var(--press-1) var(--lip-color); animation: eb-fade 160ms ease-out both; }
    .eb-qb {
      flex: 1 1 auto; display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 44px; padding: 0 12px; cursor: pointer;
      font: inherit; font-family: var(--font-ui); font-weight: var(--fw-strong); font-size: 0.9rem; color: var(--text-main);
      background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-pill); box-shadow: var(--press-1) var(--lip-color);
    }
    .eb-qb:hover { border-color: var(--border-hover); }
    .eb-qb:active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    .eb-qb:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }

    /* Radio lists: reasoning, the assess pivot pick */
    .eb-pick { display: grid; gap: var(--space-2); }
    .eb-opt {
      display: flex; align-items: flex-start; gap: var(--space-3); min-height: 44px; width: 100%; box-sizing: border-box; padding: 10px 14px; margin: 0; cursor: pointer;
      font: inherit; text-align: left; line-height: 1.4; color: var(--text-main);
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md); box-shadow: var(--press-1) var(--lip-color);
    }
    .eb-opt:hover:not(:disabled) { border-color: var(--border-hover); }
    .eb-opt:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    .eb-opt[aria-checked="true"] { border-color: var(--primary-color); background: var(--primary-light); box-shadow: var(--press-1) var(--primary-hover); }
    .eb-opt:disabled { cursor: default; }
    .eb-opt.right { border-color: var(--success-text); background: var(--success-bg); box-shadow: none; }
    .eb-opt.wrong { border-color: var(--error-text); background: var(--error-bg); box-shadow: none; }
    .eb-dot { flex: none; width: 20px; height: 20px; margin-top: 1px; border-radius: 50%; border: 2px solid var(--border-color); box-sizing: border-box; display: grid; place-items: center; background: var(--bg-surface); }
    .eb-opt[aria-checked="true"] .eb-dot { border-color: var(--primary-color); }
    .eb-opt[aria-checked="true"] .eb-dot::after { content: ''; width: 10px; height: 10px; border-radius: 50%; background: var(--primary-color); }
    .eb-opt-x { font-family: var(--font-heading); font-weight: var(--fw-heavy); color: var(--text-muted); }
    .eb-opt-note { display: block; margin-top: 2px; font-size: 0.82rem; font-weight: var(--fw-strong); }
    .right .eb-opt-note { color: var(--success-text); }
    .wrong .eb-opt-note { color: var(--error-text); }

    /* ---- Council: the hearing ----------------------------------------------- */
    .eb-hearing {
      position: relative; overflow: hidden; padding: var(--space-3) var(--space-3) 0; border-radius: var(--radius-xl, 22px);
      background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); box-shadow: var(--press-2) var(--lip-color);
    }
    .eb-kicker { margin: 0 0 var(--space-2); text-align: center; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.8rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--text-soft); }
    .eb-voices { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: var(--space-3); align-items: end; }
    .eb-voice { margin: 0; display: flex; flex-direction: column; align-items: center; min-width: 0; }
    .eb-bubble {
      position: relative; margin: 0 0 14px; padding: 10px 12px; box-sizing: border-box; width: 100%;
      background: var(--bubble-fill); color: var(--text-main); border: 2px solid var(--bubble-ink); border-radius: 16px;
      font-size: 0.88rem; line-height: 1.4; box-shadow: var(--press-1) var(--lip-color);
    }
    .eb-bubble::after {
      content: ''; position: absolute; left: 50%; bottom: -11px; width: 16px; height: 12px; margin-left: -8px;
      background: var(--bubble-ink); clip-path: polygon(0 0, 100% 0, 40% 100%);
    }
    .eb-bubble::before {
      content: ''; position: absolute; left: 50%; bottom: -7px; width: 11px; height: 8px; margin-left: -6px; z-index: 1;
      background: var(--bubble-fill); clip-path: polygon(0 0, 100% 0, 40% 100%);
    }
    .eb-fig { width: 112px; height: 132px; display: block; }
    .eb-avatar { width: 56px; height: 56px; margin-bottom: 6px; border-radius: 50%; display: grid; place-items: center; background: var(--bg-surface); border: 3px solid var(--border-color); font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.2rem; color: var(--text-main); }
    .eb-voice.fx-think .eb-fig, .eb-voice.fx-oops .eb-fig { animation: eb-stir 520ms ease-out; }
    @keyframes eb-stir { 30% { transform: translateY(-6px); } 100% { transform: none; } }
    .eb-table-edge { position: relative; margin: 0 calc(-1 * var(--space-3)); padding: var(--space-2) var(--space-3) var(--space-3); background: var(--eb-table); border-top: 4px solid var(--eb-table-hi); box-shadow: inset 0 -6px 0 var(--eb-table-rim); }
    .eb-plates { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: var(--space-3); }
    .eb-plate { justify-self: center; max-width: 100%; box-sizing: border-box; padding: 3px 10px; border-radius: 4px; background: var(--eb-tape); color: var(--eb-tape-ink); font-weight: var(--fw-heavy); font-size: 0.8rem; line-height: 1.25; text-align: center; box-shadow: 0 2px 0 var(--eb-card-edge); overflow-wrap: anywhere; }
    .eb-board.council { background-color: var(--eb-table); background-image: linear-gradient(90deg, transparent 0 48%, var(--eb-table-hi) 48% 52%, transparent 52%); background-size: 120px 100%; border-color: var(--eb-table-rim); box-shadow: inset 0 0 0 2px var(--eb-table-hi), var(--press-2) var(--lip-color); }
    .eb-board.council .eb-claim { border-radius: 8px; box-shadow: 0 4px 0 var(--eb-claim-edge), 0 0 0 3px var(--eb-claim-edge) inset; }
    .eb-board.council .eb-claim.fx-collapse { transform: none; }
    .eb-board.council .eb-claim.fx-collapse .eb-claim-t { background-image: linear-gradient(var(--think-highlight), var(--think-highlight)); background-repeat: no-repeat; background-size: 100% 100%; color: var(--think-highlight-ink); animation: eb-reread 900ms ease-out both; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
    @keyframes eb-reread { from { background-size: 0% 100%; } to { background-size: 100% 100%; } }
    .eb-board.council .eb-bin { border-color: var(--eb-table-hi); background: color-mix(in srgb, var(--eb-table-rim) 22%, transparent); }
    .eb-board.council .eb-bin.armed, .eb-board.council .eb-bin.over { border-color: var(--primary-color); }

    /* The vote: a token on a 5-stop track */
    .eb-vote { padding: var(--space-3) var(--space-3) var(--space-3); border-radius: var(--radius-lg); background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); box-shadow: var(--press-1) var(--lip-color); }
    .eb-vote-q { margin: 0 0 var(--space-3); font-weight: var(--fw-strong); line-height: 1.35; color: var(--text-main); }
    .eb-track { position: relative; height: 52px; margin: 0 4px; }
    .eb-rail { position: absolute; left: 22px; right: 22px; top: 50%; height: 8px; margin-top: -4px; border-radius: 4px; background: var(--bg-panel-2); box-shadow: inset 0 2px 0 var(--lip-color); }
    .eb-stop, .eb-token, .eb-ghost { position: absolute; top: 50%; left: calc((100% - 44px) * var(--at) / 4); }
    .eb-stop { width: 44px; height: 44px; margin-top: -22px; padding: 0; border: 0; background: transparent; cursor: pointer; display: grid; place-items: center; border-radius: 50%; }
    .eb-stop:focus-visible { outline: var(--focus-ring); outline-offset: 0; }
    .eb-stop:disabled { cursor: default; }
    .eb-stop span { width: 16px; height: 16px; border-radius: 50%; background: var(--bg-surface); border: 3px solid var(--border-color); box-sizing: border-box; }
    .eb-token {
      width: 36px; height: 36px; margin: -18px 0 0 4px; border-radius: 50%; pointer-events: none; z-index: 2; box-sizing: border-box;
      background: var(--primary-color); border: 3px solid var(--primary-hover); box-shadow: 0 4px 0 var(--primary-hover), inset 3px 3px 0 -1px color-mix(in srgb, var(--bg-surface) 45%, transparent);
      transition: left 700ms var(--ease-spring);
    }
    .eb-token.unset { opacity: 0.45; box-shadow: none; }
    .eb-ghost { width: 36px; height: 36px; margin: -18px 0 0 4px; border-radius: 50%; box-sizing: border-box; border: 3px dashed var(--text-muted); pointer-events: none; }
    .eb-ends { display: flex; justify-content: space-between; gap: var(--space-2); margin-top: 2px; font-size: 0.78rem; color: var(--text-muted); }
    .eb-vote-now { margin: var(--space-2) 0 0; font-weight: var(--fw-strong); color: var(--text-main); }
    .eb-vote-now small { display: block; font-weight: var(--fw-medium, 600); color: var(--text-soft); font-size: 0.82rem; margin-top: 2px; }
    .eb-shift { margin: var(--space-2) 0 0; padding: 6px 12px; display: inline-block; border-radius: var(--radius-pill); background: var(--bg-surface); border: 1px solid var(--border-color); font-weight: var(--fw-strong); color: var(--text-main); }

    /* After Check: the close */
    .eb-close { display: grid; gap: var(--space-3); }
    .eb-stamp { display: flex; justify-content: center; }
    .eb-pull { padding: var(--space-3); border-radius: var(--radius-lg); background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); box-shadow: var(--press-1) var(--lip-color); }
    .eb-pull-chips { display: grid; gap: var(--space-2); grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr)); margin-top: var(--space-3); }
    .eb-pchip {
      display: flex; align-items: flex-start; gap: var(--space-2); min-height: 44px; padding: 8px 12px; margin: 0; cursor: pointer; text-align: left;
      font: inherit; font-size: 0.88rem; line-height: 1.3; color: var(--text-main); background: var(--bg-surface);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md); box-shadow: var(--press-1) var(--lip-color);
    }
    .eb-pchip:hover { border-color: var(--border-hover); }
    .eb-pchip:active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    .eb-pchip:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    .eb-pchip[aria-pressed="true"] { border-color: var(--primary-color); background: var(--primary-light); }
    .eb-pchip b { font-family: var(--font-heading); font-weight: var(--fw-heavy); color: var(--eb-claim-kicker); flex: none; }
    .eb-pchip span { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .eb-pull-out { margin-top: var(--space-3); padding: var(--space-3); border-radius: var(--radius-md); background: var(--bg-surface); border: 1px solid var(--border-color); border-left: 5px solid var(--border-color); line-height: 1.45; animation: eb-fade 300ms ease-out both; }
    .eb-pull-out.collapse { border-left-color: var(--eb-find-rim); }
    .eb-pull-out b.eb-big { display: block; font-family: var(--font-heading); font-size: 1.1rem; margin-bottom: 4px; }
    .eb-pull-bar { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-3); }
    .btn-3d.eb-btn { min-height: 44px; padding: 0 16px; font-size: 14px; }
    .eb-explain { padding: var(--space-3); border-radius: var(--radius-md); background: var(--bg-surface); border: 1px solid var(--border-color); border-left: 4px solid var(--primary-color); line-height: 1.5; }
    .eb-explain b { display: block; font-family: var(--font-heading); margin-bottom: 2px; }
    .eb-stakes { display: grid; gap: var(--space-2); }

    /* ---- Narrow ---------------------------------------------------------------- */
    @container (max-width: 640px) {
      .eb-bins { grid-template-columns: minmax(0, 1fr); }
      .eb-bin { min-height: 0; }
      .eb-board { padding: var(--space-3) var(--space-2); border-width: 8px; }
      .eb-claim { padding: var(--space-4) var(--space-3) var(--space-4); }
    }
    @container (max-width: 520px) {
      .eb-voices, .eb-plates { grid-template-columns: minmax(0, 1fr); }
      .eb-voice { display: grid; grid-template-columns: 72px minmax(0, 1fr); grid-template-areas: "fig bubble" "fig name"; align-items: end; column-gap: var(--space-2); }
      .eb-voice .eb-bubble { grid-area: bubble; margin: 0 0 6px; }
      .eb-voice .eb-fig, .eb-voice .eb-avatar { grid-area: fig; }
      .eb-fig { width: 72px; height: 88px; }
      .eb-voice .eb-plate-in { grid-area: name; justify-self: start; }
      .eb-bubble::after { left: -11px; bottom: 14px; margin: 0; width: 12px; height: 16px; clip-path: polygon(100% 0, 100% 100%, 0 70%); }
      .eb-bubble::before { left: -6px; bottom: 17px; margin: 0; width: 8px; height: 10px; clip-path: polygon(100% 0, 100% 100%, 0 70%); }
      .eb-table-edge.wide-only { display: none; }
    }
    .eb-plate-in { display: none; }
    @container (max-width: 520px) { .eb-plate-in { display: block; } }

    @media (prefers-reduced-motion: reduce) {
      .eb-claim, .eb-claim *, .eb-card, .eb-card *, .eb-strings g, .eb-strings path, .eb-token, .eb-voice .eb-fig, .eb-claim-tag, .eb-pull-out, .eb-quick, .eb-board.council .eb-claim-t { animation: none !important; transition: none !important; }
      .eb-claim.fx-collapse .eb-pin.r { visibility: hidden; }
    }

    /* ---- plain: a casefile ledger, sober ---------------------------------------- */
    :host([data-look="plain"]) .eb-board, :host([data-look="plain"]) .eb-board.council {
      background: transparent; border: 0; border-top: 2px solid var(--text-main); border-radius: 0; box-shadow: none; padding: var(--space-3) 0 0;
    }
    :host([data-look="plain"]) .eb-claim { justify-self: stretch; width: auto; text-align: left; padding: var(--space-2) 0 var(--space-3); background: transparent; box-shadow: none; border-radius: 0; border-bottom: 1px solid var(--border-color); transform: none; }
    :host([data-look="plain"]) .eb-claim-k { transform: none; border: 0; padding: 0; color: var(--accent-coral); font-family: var(--font-family); font-size: 0.75rem; letter-spacing: 0.14em; }
    :host([data-look="plain"]) .eb-claim-t { font-weight: 600; font-size: 1.2rem; color: var(--text-main); }
    :host([data-look="plain"]) .eb-claim.fx-collapse .eb-claim-t { text-decoration: line-through; text-decoration-thickness: 2px; text-decoration-color: var(--accent-coral); color: var(--text-soft); }
    :host([data-look="plain"]) .eb-board.council .eb-claim.fx-collapse .eb-claim-t { background: none; animation: none; }
    :host([data-look="plain"]) .eb-claim.fx-wobble { animation: none; }
    :host([data-look="plain"]) .eb-claim.fx-collapse { transform: none; margin-bottom: 0; }
    :host([data-look="plain"]) .eb-claim-tag { position: static; display: inline-block; margin-top: var(--space-2); animation: eb-rise 220ms ease-out both; box-shadow: none; border-width: 1px; border-radius: var(--radius-sm); font-family: var(--font-family); font-size: 0.75rem; letter-spacing: 0.12em; text-transform: uppercase; }
    :host([data-look="plain"]) .eb-claim-tag.collapse { background: transparent; color: var(--accent-coral); border-color: var(--accent-coral); }
    @keyframes eb-rise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
    :host([data-look="plain"]) .eb-pile { background: transparent; box-shadow: none; border-radius: 0; padding: 0; }
    :host([data-look="plain"]) .eb-pile-h { color: var(--text-soft); font-weight: var(--fw-medium, 600); }
    :host([data-look="plain"]) .eb-bins { gap: 0; border-top: 1px solid var(--border-color); }
    :host([data-look="plain"]) .eb-bin, :host([data-look="plain"]) .eb-board.council .eb-bin { border: 0; border-radius: 0; background: transparent; padding: var(--space-2) var(--space-2) var(--space-3); min-height: 96px; }
    :host([data-look="plain"]) .eb-bin + .eb-bin { border-left: 1px solid var(--border-color); }
    :host([data-look="plain"]) .eb-bin.armed, :host([data-look="plain"]) .eb-bin.over { background: var(--primary-light); }
    :host([data-look="plain"]) .eb-tape { transform: none; background: transparent; box-shadow: none; padding: 0; color: var(--text-main); font-family: var(--font-family); font-weight: var(--fw-strong); font-size: 0.8rem; letter-spacing: 0.12em; text-transform: uppercase; }
    :host([data-look="plain"]) .eb-count { background: transparent; color: var(--text-muted); font-weight: var(--fw-strong); }
    :host([data-look="plain"]) .eb-drop { background: transparent; color: var(--text-muted); font-weight: 400; font-style: italic; border: 1px dashed var(--border-color); }
    :host([data-look="plain"]) .eb-card { rotate: 0deg; background-image: none; background: var(--bg-surface); color: var(--text-main); border: 1px solid var(--border-color); border-radius: var(--radius-sm); box-shadow: none; padding: 26px 12px 10px; }
    :host([data-look="plain"]) .eb-card:hover:not(:disabled) { transform: none; border-color: var(--border-hover); }
    :host([data-look="plain"]) .eb-card[aria-pressed="true"] { transform: none; box-shadow: inset 0 0 0 1px var(--primary-color); border-color: var(--primary-color); }
    :host([data-look="plain"]) .eb-card.fresh { animation: eb-rise 200ms ease-out both; }
    :host([data-look="plain"]) .eb-ex { top: 6px; left: 12px; color: var(--accent-coral); font-family: var(--font-family); font-size: 0.72rem; letter-spacing: 0.12em; text-transform: uppercase; }
    :host([data-look="plain"]) .eb-src { color: var(--text-muted); }
    :host([data-look="plain"]) .b-irrelevant .eb-card { opacity: 1; color: var(--text-soft); }
    :host([data-look="plain"]) .eb-card.right { box-shadow: inset 3px 0 0 var(--success-text); border-color: var(--border-color); }
    :host([data-look="plain"]) .eb-card.wrong { box-shadow: inset 3px 0 0 var(--error-text); border-color: var(--border-color); }
    :host([data-look="plain"]) .eb-v { width: 22px; height: 22px; top: 6px; right: 8px; }
    :host([data-look="plain"]) .eb-v svg { width: 13px; height: 13px; }
    :host([data-look="plain"]) .eb-belongs { color: var(--text-main); }
    :host([data-look="plain"]) .eb-lb { background: transparent; color: var(--accent-coral); box-shadow: none; border: 1px solid var(--accent-coral); border-radius: var(--radius-sm); text-transform: uppercase; letter-spacing: 0.1em; font-weight: var(--fw-strong); }
    :host([data-look="plain"]) .eb-card.pulled { transform: none; opacity: 0.55; text-decoration: line-through; text-decoration-color: var(--text-muted); }
    :host([data-look="plain"]) .eb-card.pulled.fresh-pull { animation: eb-rise 220ms ease-out both; }
    :host([data-look="plain"]) .eb-quick { box-shadow: none; border-radius: var(--radius-sm); animation: eb-rise 160ms ease-out both; }
    :host([data-look="plain"]) .eb-qb, :host([data-look="plain"]) .eb-pchip, :host([data-look="plain"]) .eb-opt { border-radius: var(--radius-sm); border-width: 1px; box-shadow: none; font-family: var(--font-family); }
    :host([data-look="plain"]) .eb-qb:active, :host([data-look="plain"]) .eb-pchip:active { transform: none; }
    :host([data-look="plain"]) .eb-opt[aria-checked="true"] { box-shadow: inset 0 0 0 1px var(--primary-color); }
    :host([data-look="plain"]) .eb-pchip b { color: var(--accent-coral); font-family: var(--font-family); }
    :host([data-look="plain"]) .eb-sec-h { font-family: var(--font-family); font-weight: var(--fw-strong); font-size: 1rem; }
    :host([data-look="plain"]) .eb-pull, :host([data-look="plain"]) .eb-vote { box-shadow: none; border-width: 1px; border-radius: var(--radius-sm); border-left: 2px solid var(--primary-color); background: var(--bg-surface); }
    :host([data-look="plain"]) .eb-pull-out { border-left-width: 2px; border-radius: var(--radius-sm); animation: eb-rise 220ms ease-out both; }
    :host([data-look="plain"]) .eb-pull-out b.eb-big { font-family: var(--font-family); font-size: 1rem; }
    :host([data-look="plain"]) .eb-explain { border-left-width: 2px; }
    :host([data-look="plain"]) .eb-explain b { font-family: var(--font-family); }
    :host([data-look="plain"]) .eb-rail { height: 2px; margin-top: -1px; background: var(--border-color); box-shadow: none; border-radius: 0; }
    :host([data-look="plain"]) .eb-stop span { width: 12px; height: 12px; border-width: 1px; border-radius: 2px; background: var(--bg-surface); }
    :host([data-look="plain"]) .eb-token { width: 18px; height: 18px; margin: -9px 0 0 13px; border-radius: 3px; border: 0; box-shadow: none; transition: left 240ms ease-out; }
    :host([data-look="plain"]) .eb-ghost { width: 18px; height: 18px; margin: -9px 0 0 13px; border-radius: 3px; border-width: 1px; }
    :host([data-look="plain"]) .eb-stop-n { display: block; }
    :host([data-look="plain"]) .eb-shift { border-radius: var(--radius-sm); }
    .eb-stop-n { display: none; position: absolute; top: 100%; left: 0; right: 0; margin-top: -6px; text-align: center; font-size: 0.72rem; color: var(--text-muted); }
    .eb-minutes { width: 100%; border-collapse: collapse; font-size: 0.95rem; line-height: 1.4; }
    .eb-minutes caption { text-align: left; padding: 0 0 var(--space-2); font-weight: var(--fw-strong); font-size: 0.8rem; letter-spacing: 0.12em; text-transform: uppercase; color: var(--accent-coral); }
    .eb-minutes th, .eb-minutes td { padding: var(--space-2); text-align: left; vertical-align: top; border-bottom: 1px solid var(--border-color); }
    .eb-minutes thead th { border-bottom: 2px solid var(--text-main); font-weight: var(--fw-strong); font-size: 0.85rem; }
    .eb-minutes tbody th { font-weight: var(--fw-strong); width: 34%; }
    .eb-minutes tr.fx-think td, .eb-minutes tr.fx-oops td { color: var(--text-soft); }
    .eb-minutes .eb-react { display: block; margin-top: 2px; font-size: 0.8rem; font-style: italic; color: var(--accent-coral); }

    /* ---- comic: an inked panel ------------------------------------------------- */
    :host([data-look="comic"]) .eb-board {
      background-color: var(--comic-paper); background-image: radial-gradient(var(--comic-tone-dot) 1.2px, transparent 1.6px); background-size: var(--comic-dot) var(--comic-dot); background-position: 0 0;
      border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: 6px 7px 0 var(--comic-shadow);
    }
    :host([data-look="comic"]) .eb-board.council { background-color: var(--comic-paper); }
    :host([data-look="comic"]) .eb-claim { background: var(--comic-caption-fill); color: var(--comic-caption-ink); border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 3px; box-shadow: 4px 5px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .eb-claim-k { font-family: var(--comic-font-display); color: var(--comic-caption-ink); border-color: var(--comic-ink); border-width: var(--comic-ink-w-thin); letter-spacing: 0.06em; }
    :host([data-look="comic"]) .eb-claim-t { font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .eb-claim-tag { font-family: var(--comic-font-display); text-transform: uppercase; letter-spacing: 0.04em; background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 3px; box-shadow: 3px 4px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .eb-claim-tag.collapse { background: var(--comic-sfx-fill); color: var(--comic-ink); border-color: var(--comic-ink); box-shadow: 3px 4px 0 var(--comic-shadow); font-size: 1.05rem; }
    :host([data-look="comic"]) .eb-pile { background: var(--comic-bubble-fill); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 3px; box-shadow: 3px 4px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .eb-pile-h { color: var(--comic-bubble-text); font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .eb-bin { border: var(--comic-ink-w-thin) dashed var(--comic-ink); border-radius: 3px; }
    :host([data-look="comic"]) .eb-board.council .eb-bin { border-color: var(--comic-ink); background: transparent; }
    :host([data-look="comic"]) .eb-bin.armed, :host([data-look="comic"]) .eb-bin.over { border: var(--comic-ink-w) solid var(--comic-ink); background: var(--comic-caption-fill); }
    :host([data-look="comic"]) .eb-tape { background: var(--comic-caption-fill); color: var(--comic-caption-ink); border: var(--comic-ink-w-thin) solid var(--comic-ink); box-shadow: 2px 3px 0 var(--comic-shadow); font-family: var(--comic-font-letter); text-transform: uppercase; }
    :host([data-look="comic"]) .eb-count { background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); }
    :host([data-look="comic"]) .eb-drop { background: var(--comic-bubble-fill); color: var(--comic-bubble-text); font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .eb-card { background-image: none; background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 3px; box-shadow: 3px 4px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .eb-card[aria-pressed="true"] { box-shadow: 5px 7px 0 var(--comic-shadow); background: var(--comic-caption-fill); color: var(--comic-caption-ink); }
    :host([data-look="comic"]) .eb-card.right { box-shadow: 3px 4px 0 var(--comic-shadow), 0 0 0 3px var(--success-text); }
    :host([data-look="comic"]) .eb-card.wrong { box-shadow: 3px 4px 0 var(--comic-shadow), 0 0 0 3px var(--error-text); }
    :host([data-look="comic"]) .eb-ex { font-family: var(--comic-font-display); color: var(--comic-bubble-text); }
    :host([data-look="comic"]) .eb-src, :host([data-look="comic"]) .eb-belongs { color: var(--comic-bubble-text); }
    :host([data-look="comic"]) .eb-ct { font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .eb-pin { border-color: var(--comic-ink); box-shadow: inset -3px -3px 0 var(--eb-pin-shade); }
    :host([data-look="comic"]) .eb-strings .sh { stroke: var(--comic-ink); stroke-width: 5; transform: none; }
    :host([data-look="comic"]) .eb-quick, :host([data-look="comic"]) .eb-vote, :host([data-look="comic"]) .eb-pull {
      background: var(--comic-paper); color: var(--comic-text); border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: 4px 5px 0 var(--comic-shadow);
    }
    :host([data-look="comic"]) .eb-qb, :host([data-look="comic"]) .eb-pchip, :host([data-look="comic"]) .eb-opt {
      background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: var(--comic-radius-bubble); box-shadow: 2px 3px 0 var(--comic-shadow); font-family: var(--comic-font-letter);
    }
    :host([data-look="comic"]) .eb-opt { border-radius: 4px; }
    :host([data-look="comic"]) .eb-opt[aria-checked="true"], :host([data-look="comic"]) .eb-pchip[aria-pressed="true"] { background: var(--comic-caption-fill); color: var(--comic-caption-ink); }
    :host([data-look="comic"]) .eb-opt.right { background: var(--success-bg); color: var(--text-main); }
    :host([data-look="comic"]) .eb-opt.wrong { background: var(--error-bg); color: var(--text-main); }
    :host([data-look="comic"]) .eb-opt-x, :host([data-look="comic"]) .eb-pchip b { color: inherit; font-family: var(--comic-font-display); }
    :host([data-look="comic"]) .eb-sec-h, :host([data-look="comic"]) .eb-vote-q, :host([data-look="comic"]) .eb-vote-now { font-family: var(--comic-font-letter); color: var(--comic-text); }
    :host([data-look="comic"]) .eb-pull-out { background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 4px; }
    :host([data-look="comic"]) .eb-pull-out b.eb-big { font-family: var(--comic-font-display); text-transform: uppercase; letter-spacing: 0.03em; }
    :host([data-look="comic"]) .eb-hearing { background-color: var(--comic-paper); background-image: radial-gradient(var(--comic-tone-dot) 1.2px, transparent 1.6px); background-size: var(--comic-dot) var(--comic-dot); border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: 6px 7px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .eb-kicker { font-family: var(--comic-font-display); color: var(--comic-text); }
    :host([data-look="comic"]) .eb-bubble { background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w-thin) solid var(--comic-bubble-line); border-radius: var(--comic-radius-bubble); box-shadow: none; font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .eb-bubble::after { background: var(--comic-bubble-line); }
    :host([data-look="comic"]) .eb-bubble::before { background: var(--comic-bubble-fill); }
    :host([data-look="comic"]) .eb-table-edge { background: var(--comic-caption-fill); border-top: var(--comic-ink-w) solid var(--comic-ink); box-shadow: none; }
    :host([data-look="comic"]) .eb-plate { background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); box-shadow: none; font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .eb-rail { background: var(--comic-bubble-fill); border: var(--comic-ink-w-thin) solid var(--comic-ink); box-shadow: none; height: 10px; margin-top: -5px; }
    :host([data-look="comic"]) .eb-stop span { border-color: var(--comic-ink); background: var(--comic-bubble-fill); }
    :host([data-look="comic"]) .eb-token { border: var(--comic-ink-w) solid var(--comic-ink); box-shadow: 3px 4px 0 var(--comic-shadow); background: var(--comic-sfx-fill); }
    :host([data-look="comic"]) .eb-ghost { border-color: var(--comic-ink); }
    :host([data-look="comic"]) .eb-ends { color: var(--comic-text-soft); }
    :host([data-look="comic"]) .eb-shift, :host([data-look="comic"]) .eb-explain { background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); }
    :host([data-look="comic"]) .eb-lb { background: var(--comic-sfx-fill); color: var(--comic-ink); box-shadow: 2px 2px 0 var(--comic-shadow); border: var(--comic-ink-w-thin) solid var(--comic-ink); font-family: var(--comic-font-letter); }
  `];

  static schema = {
    $id: 'evidence-board@1',
    type: 'object',
    required: ['id', 'type', 'claim', 'cards', 'answers'],
    properties: {
      claim: { type: 'object', minProperties: 1 },
      skin: { type: 'string', enum: ['case', 'council'] },
      bins: { type: 'array', items: { type: 'string', enum: ['support', 'against', 'irrelevant'] } },
      cards: {
        type: 'array', minItems: 3, maxItems: 8,
        items: { type: 'object', required: ['id', 'text'], properties: { id: { type: 'string' }, text: { type: 'object' }, source: { type: 'object' } } },
      },
      // The key: { <cardId>: "support" | "against" | "irrelevant" }.
      answers: { type: 'object', additionalProperties: { type: 'string', enum: ['support', 'against', 'irrelevant'] } },
      reasons: {
        type: 'array', minItems: 2, maxItems: 4,
        items: { type: 'object', required: ['id', 'text'], properties: { id: { type: 'string' }, text: { type: 'object' } } },
      },
      correctReasonId: { type: 'string' },
      // Load-bearing cards (any one is right): the counterfactual close.
      pivot: { type: 'object', required: ['cards'], properties: { cards: { type: 'array', minItems: 1, items: { type: 'string' } }, feedback: { type: 'object' } } },
      // Council voices. cast: a SimFigure role name (student teacher adult elder child worker
      // shopkeeper doctor nurse voter farmer police), drawn under the quill and comic looks only.
      stakeholders: {
        type: 'array', minItems: 2, maxItems: 4,
        items: { type: 'object', required: ['id', 'name', 'line'], properties: { id: { type: 'string' }, name: { type: 'object' }, line: { type: 'object' }, cast: { type: 'string' } } },
      },
      vote: { type: 'boolean' },
      confidence: { type: 'boolean' },
      shuffle: { type: 'boolean' },
      explain: { type: 'object' },
      feedback: { type: 'object', properties: { correct: { type: 'object' }, incorrect: { type: 'object' } } },
    },
  };

  constructor() {
    super();
    this._reset();
    this._themeObs = null;
    this._ro = null;
    this._raf = 0;
    this._order = [];
  }

  _reset() {
    this._placed = {};
    this._sel = null;
    this._reasonId = null;
    this._pivotId = null;
    this._vote = {};
    this._voteLocked = false;
    this._conf = null;
    this._pull = null;
    this._pulls = 0;
    this._drop = null;
    this._fresh = null;
    this._freshPull = false;
    this._showLB = false;
    this._dragId = null;
    this._logged = { check: false, after: false, probe: false };
  }

  init(data, prng, ctx) {
    super.init(data, prng, ctx);
    const isPrng = prng && typeof prng.shuffle === 'function';
    this._prng = isPrng ? prng : null;
    this._f = featuresOf(data, { assess: isPrng });
    this._n = normalise(data);
    this._reset();
    this._isRevealed = false;
    this._result = null;
    this._order = [...this._n.cards];
    if (data.shuffle !== false) this._shuffle(this._order);
    if (this._f.confidence && !this._ctx?.previewOnly) import('../../../../core/components/thinking/StakeChip.js').catch(() => {});
    if (this._f.reasons && !this._f.assess && !this._ctx?.previewOnly) import('../../../../core/components/thinking/SkillStamp.js').catch(() => {});
  }

  _shuffle(arr) {
    if (this._prng) { this._prng.shuffle(arr); return; }
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  }

  connectedCallback() {
    super.connectedCallback();
    if (typeof MutationObserver === 'function' && !this._themeObs) {
      this._themeObs = new MutationObserver(() => { this._drawFigures(true); this._paintSoon(); });
      this._themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-look'] });
    }
    globalThis.document?.fonts?.ready?.then(() => this._paintSoon());
  }

  disconnectedCallback() {
    this._themeObs?.disconnect();
    this._themeObs = null;
    this._ro?.disconnect();
    this._ro = null;
    cancelAnimationFrame(this._raf);
    super.disconnectedCallback();
  }

  /* ---- plugin contract ------------------------------------------------------ */

  _state() {
    return { placed: this._placed, reasonId: this._reasonId, pivotId: this._pivotId, vote: this._vote, confidence: this._conf };
  }

  getResponse() { return responseOf(this._data, this._state()); }
  getState() { return this.getResponse(); }
  setState(s) {
    const r = restoreResponse(this._data, s);
    if (!r) return;
    this._placed = { ...r.placed };
    this._reasonId = r.reasonId ?? null;
    this._pivotId = r.pivotId ?? null;
    this._vote = { ...(r.vote || {}) };
    this._voteLocked = Object.keys(this._placed).length > 0;
    this._conf = r.confidence ?? null;
    this.requestUpdate();
  }

  static score(item, response) { return score(item, response); }

  /** The shell's Check waits for every card, the reasoning and (assess) the pivot pick. */
  get hideCheckButton() { return !this._isRevealed && !canCheck(this._data, this._state(), { assess: this._f?.assess }); }

  evaluate() {
    if (!this._data) return { score: 0, isCorrect: false };
    if (this._isRevealed && this._result) return this._result;
    const resp = this.getResponse();
    // A lesson asks the pivot after Check (a probe): it is not in the lesson's score.
    this._result = score(this._data, resp, { pivot: this._f.assess });
    this._isRevealed = true;
    this._sel = null;
    this._logFirstCheck(resp, this._result);
    const r = this._result;
    A11yAnnouncer.announce(`${r.right} of ${r.total} right.${this._f.pivot && !this._f.assess ? ' Now pull a card to test the case.' : ''}`);
    this.requestUpdate();
    return this._result;
  }

  reset() {
    this._reset();
    this._isRevealed = false;
    this._result = null;
    this.requestUpdate();
  }

  static get supportsHints() { return false; }

  /* ---- events ---------------------------------------------------------------- */

  _calib(kind, data) {
    const ctx = this._ctx;
    if (!data || !ctx?.logCalibration || ctx.previewOnly) return;
    try { ctx.logCalibration(kind, { ref: this._data?.id ?? null, data }); } catch { /* a lesson must not break on a log */ }
  }

  async _logFirstCheck(resp, result) {
    if (this._logged.check) return;
    this._logged.check = true;
    const ctx = this._ctx;
    if (!ctx?.logCalibration || ctx.previewOnly) return;
    this._calib('evidence', evidenceEvent(this._data, resp, result));
    if (this._f.vote && resp.vote?.before) this._calib('vote', voteEvent(this._data, 'before', resp.vote.before));
    if (!this._f.confidence || !resp.confidence || !ctx.profileId) return;
    try {
      const { logStake } = await import('../../../../core/metacog/thinkingLog.js');
      await logStake(ctx.profileId, resp.confidence, !!result.isCorrect,
        { questionId: this._data.id ?? null, questionKey: ctx.questionKey ?? null },
        { bundleId: ctx.bundleId, lessonId: ctx.lessonId, record: ctx.logCalibration });
    } catch { /* never breaks a lesson */ }
  }

  _changed() {
    EventBus.emit('interaction:question', { questionId: this._data?.id, state: this.getState() });
    EventBus.emit('question:check-state', { questionId: this._data?.id ?? null });
  }

  /* ---- sorting ------------------------------------------------------------------- */

  _idx(id) { return Math.max(0, this._order.findIndex((c) => c.id === id)); }
  _card(id) { return this._n.cards.find((c) => c.id === id); }
  _label(id) { return `Exhibit ${exhibit(this._idx(id))}`; }

  _select(id, focusQuick = false) {
    if (this._isRevealed) return;
    this._sel = this._sel === id ? null : id;
    if (this._sel && focusQuick) this.updateComplete.then(() => this.renderRoot.querySelector('.eb-quick .eb-qb')?.focus({ preventScroll: true }));
  }

  _placeCard(id, bin, focusNext = false) {
    if (this._isRevealed || !id) return;
    const was = this._placed[id] ?? null;
    this._placed = place(this._data, this._placed, id, bin);
    this._sel = null;
    this._dragId = null;
    this._drop = null;
    if (bin && Object.keys(this._placed).length) this._voteLocked = true;
    this._fresh = bin && bin !== was ? id : null;
    clearTimeout(this._freshT);
    if (this._fresh) this._freshT = setTimeout(() => { this._fresh = null; }, 700);
    const n = placedCount(this._data, this._placed);
    const total = this._n.cards.length;
    A11yAnnouncer.announce(bin
      ? `${this._label(id)} ${this._f.skin === 'council' ? 'filed under' : 'pinned to'} ${binLabel(bin)}. ${n} of ${total} placed.`
      : `${this._label(id)} back in the pile. ${n} of ${total} placed.`);
    this._changed();
    if (focusNext) {
      this.updateComplete.then(() => {
        const next = this.renderRoot.querySelector('.eb-pile .eb-card') || this.renderRoot.querySelector(`.eb-card[data-id="${id}"]`);
        next?.focus({ preventScroll: true });
      });
    }
  }

  _onCardClick(e, id) {
    e.stopPropagation();
    if (this._isRevealed) { if (this._pullOn()) this._doPull(id); return; }
    this._select(id, e.detail === 0);
  }

  _onCardKey(e, id) {
    if (this._isRevealed) return;
    if (e.key === 'Escape') { e.preventDefault(); this._sel = null; return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && this._placed[id]) { e.preventDefault(); this._placeCard(id, null, true); }
  }

  _onBinClick(e, bin) {
    if (this._isRevealed || !this._sel) return;
    this._placeCard(this._sel, bin);
  }

  _dragStart(e, id) {
    if (this._isRevealed) { e.preventDefault(); return; }
    this._dragId = id;
    try { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; } catch { /* old engines */ }
  }

  _dragOver(e, where) {
    if (!this._dragId || this._isRevealed) return;
    e.preventDefault();
    if (this._drop !== where) this._drop = where;
  }

  _dropOn(e, bin) {
    e.preventDefault();
    const id = this._dragId || e.dataTransfer?.getData('text/plain');
    this._drop = null;
    if (id && this._card(id)) this._placeCard(id, bin);
  }

  _pickReason(id) {
    if (this._isRevealed) return;
    this._reasonId = id;
    this._changed();
  }

  _pickPivot(id) {
    if (this._isRevealed) return;
    this._pivotId = id;
    this._changed();
  }

  _radioKey(e, ids, current, pick, sel) {
    const k = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!k) return;
    e.preventDefault();
    const i = Math.max(0, ids.indexOf(current));
    const nxt = ids[(i + k + ids.length) % ids.length];
    pick(nxt);
    this.updateComplete.then(() => this.renderRoot.querySelector(`${sel}[data-v="${nxt}"]`)?.focus({ preventScroll: true }));
  }

  /* ---- vote ---------------------------------------------------------------------- */

  _castVote(phase, v) {
    if (phase === 'before' && (this._voteLocked || this._isRevealed)) return;
    if (phase === 'after' && !this._isRevealed) return;
    this._vote = { ...this._vote, [phase]: v };
    A11yAnnouncer.announce(`Your vote: ${voteLabel(v)}.`);
    if (phase === 'after' && !this._logged.after) {
      this._logged.after = true;
      this._calib('vote', voteEvent(this._data, 'after', v));
    }
    this._changed();
  }

  /* ---- the pull (lesson, after Check) -------------------------------------------- */

  _pullOn() { return this._isRevealed && this._f.pivot && !this._f.assess; }

  _doPull(id) {
    const r = pullResult(this._data, id);
    if (!r) return;
    if (this._pull?.cardId === id) return;
    this._pull = { cardId: id, effect: r.effect, pivotCorrect: r.pivotCorrect };
    this._pulls++;
    this._freshPull = !reduced();
    clearTimeout(this._pullT);
    if (this._freshPull) this._pullT = setTimeout(() => { this._freshPull = false; this.requestUpdate(); }, 950);
    if (r.pivotCorrect || this._pulls >= 2) this._showLB = true;
    if (!this._logged.probe) {
      this._logged.probe = true;
      this._calib('probe', pivotProbe(this._data, id));
    }
    const C = COPY[this._f.skin];
    A11yAnnouncer.announce(`${this._label(id)} ${this._f.skin === 'council' ? 'struck' : 'pulled'}. ${C[r.effect]}`);
    this.updateComplete.then(() => {
      const claim = this.renderRoot.querySelector('.eb-claim');
      const top = claim?.getBoundingClientRect?.().top ?? 0;
      if (top < 0 || top > (globalThis.innerHeight || 800) * 0.6) claim?.scrollIntoView?.({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
      this._drawFigures(true);
    });
  }

  _putBack() {
    this._pull = null;
    this._freshPull = false;
    this.updateComplete.then(() => this._drawFigures(true));
  }

  /* ---- strings (case skin, quill + comic) ------------------------------------------ */

  _stringsOn() { return this._f?.skin === 'case' && this.look !== 'plain'; }

  _paintSoon() {
    cancelAnimationFrame(this._raf);
    this._raf = requestAnimationFrame(() => this._paintStrings());
  }

  _paintStrings() {
    const host = this.renderRoot?.querySelector('.eb-strings');
    if (!host) return;
    if (!this._stringsOn()) { host.replaceChildren(); return; }
    const board = this.renderRoot.querySelector('.eb-board');
    const knot = this.renderRoot.querySelector('.eb-knot');
    if (!board || !knot) return;
    const br = board.getBoundingClientRect();
    const kr = knot.getBoundingClientRect();
    // The svg sits inside the board's padding box; the board's border is not in it.
    const bl = board.clientLeft || 0; const bt = board.clientTop || 0;
    const kx = kr.left + kr.width / 2 - br.left - bl;
    const ky = kr.top + kr.height / 2 - br.top - bt;
    const eff = this._pull?.effect;
    const have = new Map([...host.children].map((g) => [g.dataset.id, g]));
    for (const c of this._order) {
      const bin = this._placed[c.id];
      if (bin !== 'support' && bin !== 'against') continue;
      if (this._pull?.cardId === c.id) continue;
      const pin = this.renderRoot.querySelector(`.eb-card[data-id="${c.id}"] .eb-pin`);
      if (!pin) continue;
      const pr = pin.getBoundingClientRect();
      const x = pr.left + pr.width / 2 - br.left - bl;
      const y = pr.top + pr.height / 2 - br.top - bt;
      const dist = Math.hypot(x - kx, y - ky);
      const sag = Math.min(eff === 'collapse' ? 90 : 34, dist * (eff === 'collapse' ? 0.3 : 0.09));
      const d = `M${kx.toFixed(1)} ${ky.toFixed(1)} Q${((kx + x) / 2).toFixed(1)} ${((ky + y) / 2 + sag).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
      let g = have.get(c.id);
      if (!g) {
        g = document.createElementNS(SVGNS, 'g');
        g.dataset.id = c.id;
        for (const cls of ['sh', 'st']) {
          const p = document.createElementNS(SVGNS, 'path');
          p.setAttribute('class', cls);
          g.append(p);
        }
        host.append(g);
      }
      have.delete(c.id);
      const fresh = this._fresh === c.id && !reduced();
      g.setAttribute('class', `${bin}${fresh ? ' fresh' : ''}${eff === 'collapse' ? ' slack' : ''}${eff === 'wobble' && this._freshPull ? ' tremble' : ''}`);
      for (const p of g.children) {
        if (p.getAttribute('d') !== d) p.setAttribute('d', d);
        // pathLength scales dash lengths too: only the solid supports string uses it (its draw-in).
        if (bin === 'support') p.setAttribute('pathLength', '1'); else p.removeAttribute('pathLength');
      }
    }
    for (const g of have.values()) g.remove();
  }

  /* ---- figures ------------------------------------------------------------------------ */

  _castOn() { return this._f?.cast && this.look !== 'plain'; }

  _figState() {
    const e = this._pull?.effect;
    return e === 'collapse' ? 'oops' : e === 'wobble' ? 'think' : 'idle';
  }

  async _drawFigures(force = false) {
    if (!this._castOn()) return;
    const canvases = [...(this.renderRoot?.querySelectorAll('canvas[data-cast]') || [])];
    if (!canvases.length) return;
    const mod = await loadCast();
    if (!mod) return;
    for (const cv of canvases) {
      const sig = `${cv.dataset.state}|${cv.clientWidth}x${cv.clientHeight}`;
      if (!force && cv.__ebSig === sig) continue;
      cv.__ebSig = sig;
      mod.drawCast(cv, this, { cast: cv.dataset.cast, i: Number(cv.dataset.i) || 0, state: cv.dataset.state });
    }
  }

  firstUpdated() {
    if (typeof ResizeObserver === 'function') {
      this._ro = new ResizeObserver(() => { this._paintSoon(); this._drawFigures(); });
      const b = this.renderRoot.querySelector('.eb');
      if (b) this._ro.observe(b);
    }
  }

  updated(changed) {
    super.updated(changed);
    this._drawFigures();
    this._paintSoon();
  }

  /* ---- render --------------------------------------------------------------------------- */

  _previewStemText() { return t(this._data?.claim); }

  _renderPreviewOnly() {
    const n = this._n || normalise(this._data);
    return html`<div class="stem"><markdown-renderer .content=${t(n.claim)}></markdown-renderer></div>
      <p class="eb-note">Evidence: ${n.cards.map((c, i) => `${exhibit(i)}. ${t(c.text)}`).join(' ')}</p>`;
  }

  _renderHearing() {
    const S = this._n.stakeholders;
    if (this._f.skin !== 'council' || !S.length) return nothing;
    const fx = this._figState();
    if (this.look === 'plain') {
      const react = { think: 'Reconsiders.', oops: 'Withdraws support for the motion.' }[fx];
      return html`<table class="eb-minutes">
        <caption>Minutes of the hearing</caption>
        <thead><tr><th scope="col">Speaker</th><th scope="col">Statement</th></tr></thead>
        <tbody>${S.map((s) => html`<tr class="fx-${fx}"><th scope="row"><markdown-renderer inline .content=${t(s.name)}></markdown-renderer></th>
          <td><markdown-renderer inline .content=${t(s.line)}></markdown-renderer>${react && this._pull ? html`<span class="eb-react">${react}</span>` : nothing}</td></tr>`)}</tbody>
      </table>`;
    }
    const fig = this._castOn();
    return html`<section class="eb-hearing" aria-label="The hearing" style="--n: ${S.length}">
      <p class="eb-kicker">The hearing</p>
      <div class="eb-voices">
        ${S.map((s, i) => html`<figure class="eb-voice fx-${this._pull ? fx : 'idle'}">
          <blockquote class="eb-bubble"><markdown-renderer inline .content=${t(s.line)}></markdown-renderer></blockquote>
          ${fig && s.cast
            ? html`<canvas class="eb-fig" data-cast=${s.cast} data-i=${i} data-state=${fx} aria-hidden="true"></canvas>`
            : html`<span class="eb-avatar" aria-hidden="true">${(t(s.name).trim()[0] || '?').toUpperCase()}</span>`}
          <figcaption class="eb-plate eb-plate-in"><markdown-renderer inline .content=${t(s.name)}></markdown-renderer></figcaption>
        </figure>`)}
      </div>
      <div class="eb-table-edge wide-only" aria-hidden="true"><div class="eb-plates">${S.map((s) => html`<span class="eb-plate"><markdown-renderer inline .content=${t(s.name)}></markdown-renderer></span>`)}</div></div>
    </section>`;
  }

  _renderVote(phase) {
    const v = this._vote[phase] ?? null;
    const before = this._vote.before ?? null;
    const plain = this.look === 'plain';
    const locked = phase === 'before' ? (this._voteLocked || this._isRevealed) : false;
    const at = phase === 'after' ? (v ?? before ?? 3) : v;
    const q = phase === 'before' ? 'Before the evidence: how far do you agree with the motion?' : 'After the evidence: how far do you agree now?';
    const shift = phase === 'after' ? voteShift(before, v) : null;
    let note = '';
    if (phase === 'before') {
      if (locked) note = v ? 'Recorded before the evidence.' : 'No vote was cast before the evidence.';
      else if (v) note = 'You can change it until you place the first card.';
    } else if (before && !v) note = 'Your first vote is marked. Tap a stop to vote again.';
    return html`<section class="eb-vote ${phase}" aria-label=${phase === 'before' ? 'Your vote before the evidence' : 'Your vote after the evidence'}>
      <p class="eb-vote-q">${q}</p>
      <div class="eb-track" role="radiogroup" aria-label=${q}>
        <span class="eb-rail" aria-hidden="true"></span>
        ${phase === 'after' && before ? html`<span class="eb-ghost" style="--at: ${before - 1}" aria-hidden="true"></span>` : nothing}
        ${at ? html`<span class="eb-token ${phase === 'after' && !v ? 'unset' : ''}" style="--at: ${at - 1}" aria-hidden="true"></span>` : nothing}
        ${VOTE_STOPS.map((s) => html`<button type="button" class="eb-stop" data-v=${s} role="radio" style="--at: ${s - 1}"
          aria-checked=${v === s ? 'true' : 'false'} aria-label=${voteLabel(s)} ?disabled=${locked}
          tabindex=${(v ?? 3) === s ? '0' : '-1'}
          @click=${() => this._castVote(phase, s)}
          @keydown=${(e) => this._radioKey(e, VOTE_STOPS, v ?? 3, (x) => this._castVote(phase, x), `.eb-vote.${phase} .eb-stop`)}><span></span>${plain ? html`<i class="eb-stop-n" aria-hidden="true">${s}</i>` : nothing}</button>`)}
      </div>
      <div class="eb-ends" aria-hidden="true"><span>${voteLabel(1)}</span><span>${voteLabel(5)}</span></div>
      <p class="eb-vote-now" aria-live="polite">${v ? `Your vote: ${voteLabel(v)}` : phase === 'before' && !locked ? 'Tap a stop to vote.' : ''}${note ? html`<small>${note}</small>` : nothing}</p>
      ${shift ? html`<p class="eb-shift">${shift.line}</p>` : nothing}
    </section>`;
  }

  _renderClaim() {
    const council = this._f.skin === 'council';
    const plain = this.look === 'plain';
    const C = COPY[this._f.skin];
    const eff = this._pull?.effect || null;
    const tag = eff ? { collapse: C.tagCollapse, wobble: C.tagWobble, still: C.tagStill }[eff] : null;
    return html`<div class="eb-claim ${eff ? `fx-${eff}` : ''}" @animationend=${() => this._paintSoon()} @transitionend=${() => this._paintSoon()}>
      ${!council && !plain ? html`<span class="eb-pin l" aria-hidden="true"></span><span class="eb-pin r" aria-hidden="true"></span>` : nothing}
      <p class="eb-claim-k">${plain ? C.claimPlain : C.claim}</p>
      <div class="eb-claim-t"><markdown-renderer inline .content=${t(this._n.claim)}></markdown-renderer></div>
      ${tag ? html`<span class="eb-claim-tag ${eff}">${tag}</span>` : nothing}
      ${!council && !plain ? html`<span class="eb-knot" aria-hidden="true"></span>` : nothing}
    </div>`;
  }

  _renderCard(c) {
    const i = this._idx(c.id);
    const L = exhibit(i);
    const bin = this._placed[c.id] ?? null;
    const rev = this._isRevealed;
    const sel = !rev && this._sel === c.id;
    const res = rev ? this._result : null;
    const ok = res ? !!res.cards?.[c.id] : null;
    const pulled = this._pull?.cardId === c.id;
    const pullable = this._pullOn();
    const lb = this._showLB && this._n.pivot?.cards.includes(c.id);
    const key = this._n.answers[c.id];
    const plain = this.look === 'plain';
    const cls = ['eb-card', bin ? 'pinned' : '', res ? (ok ? 'right' : 'wrong') : '', pulled ? 'pulled' : '', pulled && this._freshPull ? 'fresh-pull' : '',
      this._fresh === c.id ? 'fresh' : '', pullable ? 'pull' : ''].join(' ');
    const label = `${this._label(c.id)}: ${t(c.text)}${bin ? `. In ${binLabel(bin)}` : '. Not placed'}`
      + `${res ? (ok ? ', right' : `, not right; belongs in ${binLabel(key)}`) : ''}${pulled ? ', pulled' : ''}${pullable && !pulled ? `. Activate to ${this._f.skin === 'council' ? 'strike' : 'pull'} it` : ''}`;
    return html`<div class="eb-cw" style="--tilt: ${plain ? 0 : TILTS[i % TILTS.length]}deg; --pin-x: ${PIN_X[i % PIN_X.length]}%">
      <button type="button" class=${cls} data-id=${c.id}
        draggable=${rev ? 'false' : 'true'} aria-pressed=${rev ? (pullable ? String(pulled) : nothing) : String(sel)} aria-label=${label}
        ?disabled=${rev && !pullable}
        @click=${(e) => this._onCardClick(e, c.id)} @keydown=${(e) => this._onCardKey(e, c.id)}
        @dragstart=${(e) => this._dragStart(e, c.id)} @dragend=${() => { this._dragId = null; this._drop = null; }}>
        ${bin && !plain && this._f.skin === 'case' ? html`<span class="eb-pin" aria-hidden="true"></span>` : nothing}
        <span class="eb-ex" aria-hidden="true">${plain ? `Exhibit ${L}` : L}</span>
        <span class="eb-ct"><markdown-renderer inline .content=${t(c.text)}></markdown-renderer></span>
        ${c.source ? html`<span class="eb-src"><markdown-renderer inline .content=${t(c.source)}></markdown-renderer></span>` : nothing}
        ${res ? html`<span class="eb-v" aria-hidden="true">${ok ? icTick : icCross}</span>` : nothing}
        ${res && !ok ? html`<span class="eb-belongs" aria-hidden="true">Belongs in: <b>${binLabel(key)}</b></span>` : nothing}
        ${lb ? html`<span class="eb-lb" aria-hidden="true">Load-bearing</span>` : nothing}
        ${pulled ? html`<span class="eb-pulled" aria-hidden="true">${this._f.skin === 'council' ? 'Struck' : 'Pulled'}</span>` : nothing}
      </button>
      ${sel ? this._renderQuick(c, bin) : nothing}
    </div>`;
  }

  _renderQuick(c, bin) {
    const verb = this._f.skin === 'council' ? 'File' : 'Pin';
    return html`<div class="eb-quick" role="group" aria-label=${`${verb} ${this._label(c.id)} under`}>
      ${this._n.bins.filter((b) => b !== bin).map((b) => html`<button type="button" class="eb-qb q-${b}" @click=${(e) => { e.stopPropagation(); this._placeCard(c.id, b, e.detail === 0); }}>${BIN_ICON[b]}<span>${binLabel(b)}</span></button>`)}
      ${bin ? html`<button type="button" class="eb-qb q-back" @click=${(e) => { e.stopPropagation(); this._placeCard(c.id, null, e.detail === 0); }}>Back to the pile</button>` : nothing}
    </div>`;
  }

  _renderBoard() {
    const council = this._f.skin === 'council';
    const C = COPY[this._f.skin];
    const pile = this._order.filter((c) => !this._placed[c.id]);
    const armed = !this._isRevealed && !!this._sel;
    return html`<div class="eb-board ${this._f.skin}">
      ${!council ? html`<svg class="eb-strings" aria-hidden="true" focusable="false"></svg>` : nothing}
      ${this._renderClaim()}
      ${this._isRevealed && !pile.length ? nothing : html`<div class="eb-pile ${pile.length ? '' : 'empty'} ${this._drop === 'pile' ? 'over' : ''}" role="group" aria-label="Evidence to sort"
        @dragover=${(e) => this._dragOver(e, 'pile')} @dragleave=${() => { if (this._drop === 'pile') this._drop = null; }} @drop=${(e) => this._dropOn(e, null)}>
        <p class="eb-pile-h">${pile.length ? C.pile : C.pileDone}</p>
        ${pile.length ? html`<div class="eb-pile-cards">${pile.map((c) => this._renderCard(c))}</div>` : nothing}
      </div>`}
      <div class="eb-bins" style="--nb: ${this._n.bins.length}">
        ${this._n.bins.map((b) => {
          const inBin = this._order.filter((c) => this._placed[c.id] === b);
          return html`<div class="eb-bin b-${b} ${armed ? 'armed' : ''} ${this._drop === b ? 'over' : ''}" role="group" aria-label=${`${binLabel(b)}: ${inBin.length} card${inBin.length === 1 ? '' : 's'}`}
            @click=${(e) => this._onBinClick(e, b)}
            @dragover=${(e) => this._dragOver(e, b)} @dragleave=${() => { if (this._drop === b) this._drop = null; }} @drop=${(e) => this._dropOn(e, b)}>
            <div class="eb-bin-h"><span class="eb-tape">${BIN_ICON[b]}${binLabel(b)}</span><span class="eb-count" aria-hidden="true">${inBin.length}</span></div>
            ${inBin.length ? html`<div class="eb-bin-cards">${inBin.map((c) => this._renderCard(c))}</div>`
              : html`<p class="eb-drop" aria-hidden="true">${this._isRevealed ? 'No cards' : armed ? (council ? 'Tap to file here' : 'Tap to pin here') : (council ? 'File cards here' : 'Pin cards here')}</p>`}
          </div>`;
        })}
      </div>
    </div>`;
  }

  _renderReasons() {
    if (!this._f.reasons) return nothing;
    const rev = this._isRevealed;
    const ids = this._n.reasons.map((r) => r.id);
    return html`<section class="eb-reasons" aria-label="Reasoning">
      <p class="eb-sec-h" id="eb-rq">Which reasoning links this evidence to the claim?</p>
      <div class="eb-pick" role="radiogroup" aria-labelledby="eb-rq">
        ${this._n.reasons.map((r, k) => {
          const on = this._reasonId === r.id;
          const mark = rev ? (r.id === this._n.correctReasonId ? 'right' : on ? 'wrong' : '') : '';
          return html`<button type="button" class="eb-opt ${mark}" role="radio" data-v=${r.id} aria-checked=${on ? 'true' : 'false'}
            tabindex=${(this._reasonId ?? ids[0]) === r.id ? '0' : '-1'} ?disabled=${rev}
            @click=${() => this._pickReason(r.id)} @keydown=${(e) => this._radioKey(e, ids, this._reasonId ?? ids[0], (x) => this._pickReason(x), '.eb-reasons .eb-opt')}>
            <span class="eb-dot" aria-hidden="true"></span>
            <span><markdown-renderer inline .content=${t(r.text)}></markdown-renderer>
              ${mark ? html`<span class="eb-opt-note">${mark === 'right' ? (on ? 'Your reasoning: it links the evidence to the claim.' : 'This is the link.') : 'Not the link.'}</span>` : nothing}</span>
          </button>`;
        })}
      </div>
    </section>`;
  }

  _renderAssessPivot() {
    if (this._f.pivotWhen !== 'before') return nothing;
    const rev = this._isRevealed;
    const ids = this._order.map((c) => c.id);
    const lb = this._n.pivot.cards;
    return html`<section class="eb-reasons eb-apivot" aria-label="Load-bearing evidence">
      <p class="eb-sec-h" id="eb-pq">Which card, if it turned out false, would change your mind?</p>
      <div class="eb-pick" role="radiogroup" aria-labelledby="eb-pq">
        ${this._order.map((c, i) => {
          const on = this._pivotId === c.id;
          const mark = rev ? (lb.includes(c.id) ? (on ? 'right' : '') : on ? 'wrong' : '') : '';
          return html`<button type="button" class="eb-opt ${mark}" role="radio" data-v=${c.id} aria-checked=${on ? 'true' : 'false'}
            tabindex=${(this._pivotId ?? ids[0]) === c.id ? '0' : '-1'} ?disabled=${rev}
            @click=${() => this._pickPivot(c.id)} @keydown=${(e) => this._radioKey(e, ids, this._pivotId ?? ids[0], (x) => this._pickPivot(x), '.eb-apivot .eb-opt')}>
            <span class="eb-dot" aria-hidden="true"></span>
            <span><span class="eb-opt-x">${exhibit(i)}.</span> <markdown-renderer inline .content=${t(c.text)}></markdown-renderer></span>
          </button>`;
        })}
      </div>
    </section>`;
  }

  _renderStake() {
    if (!this._f.confidence || this._ctx?.previewOnly) return nothing;
    if (this._isRevealed && !this._conf) return nothing;
    return html`<div class="eb-stakes"><stake-chip .label=${this._f.skin === 'council' ? 'How sure are you of how you sorted the evidence?' : 'How sure are you of your case?'}
      .value=${this._conf ?? null} ?disabled=${this._isRevealed}
      @stake-chosen=${(e) => { if (!this._isRevealed) { this._conf = e.detail.level; this._changed(); } }}></stake-chip></div>`;
  }

  _renderPull() {
    if (!this._pullOn()) return nothing;
    const C = COPY[this._f.skin];
    const plain = this.look === 'plain';
    const p = this._pull;
    const council = this._f.skin === 'council';
    const out = p ? {
      collapse: `${this._label(p.cardId)} was holding it up. You found a load-bearing card: without it, the ${council ? 'motion' : 'claim'} has nothing to stand on.`,
      wobble: `The other cards still carry the ${council ? 'motion' : 'claim'}, so ${this._label(p.cardId)} is not what it rests on. ${this._showLB ? '' : 'Try another card.'}`,
      still: `${this._label(p.cardId)} was never holding the ${council ? 'motion' : 'case'} up. ${this._showLB ? '' : 'Try a card that matters.'}`,
    }[p.effect] : '';
    return html`<section class="eb-pull" aria-label=${plain ? C.pullPlain : C.pullH}>
      <p class="eb-sec-h">${plain ? C.pullPlain : C.pullH}</p>
      <p class="eb-note">${plain ? C.pullQPlain : C.pullQ}</p>
      <div class="eb-pull-chips">
        ${this._order.map((c, i) => html`<button type="button" class="eb-pchip" data-id=${c.id} aria-pressed=${p?.cardId === c.id ? 'true' : 'false'}
          aria-label=${`${council ? 'Strike' : 'Pull'} ${this._label(c.id)}: ${t(c.text)}`} @click=${() => this._doPull(c.id)}>
          <b aria-hidden="true">${exhibit(i)}</b><span aria-hidden="true">${t(c.text)}</span></button>`)}
      </div>
      ${p ? html`<div class="eb-pull-out ${p.effect}" aria-live="polite">
        <b class="eb-big">${C[p.effect]}</b>${out}
        ${this._showLB && this._n.pivot.feedback ? html`<div style="margin-top: var(--space-2);"><markdown-renderer .content=${t(this._n.pivot.feedback)}></markdown-renderer></div>` : nothing}
      </div>
      <div class="eb-pull-bar">
        <button type="button" class="btn-3d btn-secondary eb-btn" @click=${() => this._putBack()}>${council ? 'Restore it' : 'Put it back'}</button>
        ${!this._showLB ? html`<button type="button" class="btn-3d btn-secondary eb-btn" @click=${() => { this._showLB = true; }}>Show the load-bearing card</button>` : nothing}
      </div>` : nothing}
    </section>`;
  }

  renderInput() {
    if (!this._data) return html``;
    const council = this._f.skin === 'council';
    return html`<div class="eb">
      ${council ? this._renderHearing() : nothing}
      ${this._f.vote ? this._renderVote('before') : nothing}
      ${this._renderBoard()}
      ${this._renderReasons()}
      ${this._renderAssessPivot()}
      ${this._renderStake()}
    </div>`;
  }

  _renderContent() {
    const result = this._isRevealed && this._result ? this._result : null;
    const stemText = t(this._data.stem);
    const kind = result && !this._f.assess ? stampKind(this._data, result) : null;
    return html`
      ${stemText ? html`<div class="stem"><markdown-renderer .content=${stemText}></markdown-renderer></div>` : ''}
      <div class="input-row">${this.renderInput()}</div>
      ${result ? html`
        <div class="eb-close">
          <div style="overflow-x: hidden; padding-bottom: 4px;">
            <feedback-banner .type=${result.isCorrect ? 'correct' : (result.score > 0 ? 'partial' : 'incorrect')} .message=${result.feedback || ''}></feedback-banner>
          </div>
          ${kind ? html`<div class="eb-stamp"><skill-stamp kind=${kind} .note=${kind === 'proved' ? 'Right evidence, right reasoning.' : 'The evidence is sorted right, but that reasoning is not the link.'}></skill-stamp></div>` : nothing}
          ${this._renderPull()}
          ${this._f.vote ? this._renderVote('after') : nothing}
          ${t(this._n.explain) ? html`<div class="eb-explain"><b>${this._f.skin === 'council' ? 'Weighing the evidence' : 'How the case works'}</b><markdown-renderer .content=${t(this._n.explain)}></markdown-renderer></div>` : nothing}
          <question-explanation .explanation=${this._data.explanation} .explanationSlide=${this._data.explanationSlide}
            .bundleId=${this._ctx?.bundleId} ?revealed=${this._isRevealed}></question-explanation>
          ${this._renderCompanionSimulation('explanation')}
        </div>
      ` : ''}
    `;
  }
}

// The enums the kit exporter reads must stay literal in the schema above; keep them in step with the core.
if (SKINS.join() !== 'case,council' || BINS.join() !== 'support,against,irrelevant') console.warn('[evidence-board] schema enums out of step with evidenceBoard.js');

customElements.define('evidence-board-v1', EvidenceBoard);
