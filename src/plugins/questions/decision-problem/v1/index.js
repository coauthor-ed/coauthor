/**
 * decision-problem@1 - one hard numerical as a chain of method choices (P-125, DESIGN.md 1, 4, 5, 9).
 *
 * Each step asks "how do you get it?"; the learner picks a method card, the companion scene (setup
 * role, always visible) plays THAT method (its own hero and bars; the true run beside it when it is
 * wrong), and a result sheet shows the method's worked lines one by one (equation, values put in, each
 * step, the result), then Works / Trap / Dead end (neutral panels, an icon and a word, never a verdict colour).
 * Every learner string is markdown with $...$ maths, rendered by <markdown-renderer> (sanitised there);
 * aria labels and announcements use decisionPath.speakable(). The answer uses final.params (fresh numbers,
 * final.stem names them), with hints per part; after marking, each part gets coaching (finalView: which
 * method a wrong number came from) and the worked answer. A trap says "Follow it and you get ..." and plays its
 * proveWith world. A what-if tray re-runs the scene with a lever or another option. The last step is
 * the answer: a number and a unit chip per part, then Submit, which asks the shell to Check once
 * (pass 1). Later answers are practice (pass 2): marked here only, no question:graded, no attempt row.
 * The end shows the frozen marks (method 1/2 + answer 1/2 per part, ECF), the path map with "Try it",
 * and the one-sentence method.
 *
 * ALL logic is the pure core, core/metacog/decisionPath.js (item / state / act shapes in its header);
 * this element only renders, dispatches acts to decisionPath.reduce, and drives the scene.
 *
 *   scene     scene.applyState(sceneStateOf(...)) when SceneWorlds.hasState(scene); a run is watched
 *             until busy() is false (1.8 s at least, 6 s at most); a sim:state { key } that is not the
 *             current stateKey is stale and dropped. celebrate(heroPoint()) after a run settles (frame centre
 *             when the scene has no heroPoint), once per first right
 *             find in pass 1. Reduced motion: play false everywhere.
 *   rows      lesson ctx (not previewOnly): every act that changes state logs ctx.logCalibration('path',
 *             pathEvent(...)); on mount this item's own 'path' rows are read back (filtered by ref, sorted
 *             on data.seq), replayed, and the path lands with play false. A replayed frozen final sets
 *             _isRevealed and _result, so the shell never Checks twice.
 *   assess    a test host (prng) or hideHints: a linear path, no what-if, no rollback after a pick, no celebrate.
 *   narration narrated mode speaks only the story line (D29n); the scene keeps focus.all.
 *   watch     a stacked phone (the scene card mostly off screen at a pick): an option's FIRST pick scrolls the scene
 *             into view with a "Watch the scene" bar under it, holds the sheet's reveal, and when the run (and a
 *             trap's proof run) settles, lands on the sheet, which then reveals. Skip ends it early; Back, Next or
 *             any other act cancels it without a scroll. Reduced motion has no run, so no watch. "Replay in the
 *             scene" on the sheet plays the run again the same way (a watch only when the scene is off screen).
 *   focus     Focus mode (setFocusMode, Q-105): a pristine item shows title + stem + Start; then the problem folds to a
 *             toggle row, the sheet drops the story line, and the primary action row (Start, Next / Back, Submit, Close)
 *             is a direct child of .dp, sticky above the strip on a phone; compact option cards there.
 */
import { html, css, nothing } from 'lit';
import { QuestionBase } from '../../../../core/components/QuestionBase.js';
import { EventBus } from '../../../../core/EventBus.js';
import { A11yAnnouncer } from '../../../../core/A11yAnnouncer.js';
import { SimulationLoader } from '../../../../core/SimulationLoader.js';
import { hasState, stateKey } from '../../../../simulations/base/SceneWorlds.js';
import { btn3dStyles } from '../../../../ui/sharedStyles.js';
import '../../../../ui/components/MarkdownRenderer.js';
import {
  initState, reduce, sceneStateOf, trail, pathMap, resultOf, replay, pathEvent,
  responseOf, restore, signalOf, fmtNum, fillSlots, stepIds, stepOf, optionOf, text as t, FINAL, KINDS,
  finalView, speakable, whatIfView, stepsDone, summaryValues, coachLine, methodNote, partUnits, unitText, valueText, midSentence, NO_UNIT,
  stemView, finalStemText,
} from '../../../../core/metacog/decisionPath.js';
import { renderPathMap, pathMapStyles, ICONS, KIND_WORD, KIND_ICON } from './pathMap.js';

const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const MIN_WATCH = 1800;
const MAX_WATCH = 6000;
const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const EMPTY = Object.freeze({ score: 0, isCorrect: false, marks: [] });

/** A stored 'path' row (calibration row or bare data) as the act it records; continue is implied before a choose / final. */
function actsOfRows(rows) {
  const out = [];
  for (const d of rows) {
    const seq = Number.isFinite(d.seq) ? d.seq : undefined;
    let a = null;
    if (d.act === 'choice') a = { type: 'choose', step: d.step, option: d.option };
    else if (d.act === 'back') a = { type: 'back' };
    else if (d.act === 'rollback') a = { type: 'rollback', step: d.step };
    else if (d.act === 'explore') a = d.other != null ? { type: 'whatif', other: d.other } : { type: 'whatif', lever: d.lever, value: d.value };
    else if (d.act === 'final') a = { type: 'final', values: d.values, result: Array.isArray(d.marks) ? { marks: d.marks, total: d.total, max: d.max } : undefined };
    if (!a) continue;
    if (a.type === 'choose' || a.type === 'final') out.push({ type: 'continue' });
    out.push(seq != null ? { ...a, seq } : a);
  }
  return out;
}

export class DecisionProblem extends QuestionBase {
  static properties = {
    _ps: { state: true },
    _draft: { state: true },
    _tray: { state: true },
    _phase: { state: true },
    _running: { state: true },
    _watching: { state: true },
    _practice: { state: true },
    _sceneReady: { state: true },
    _hints: { state: true },
    _focusMode: { state: true },
    _started: { state: true },
    _foldOpen: { state: true },
  };

  static schema = {
    $id: 'decision-problem@1',
    type: 'object',
    required: ['id', 'type', 'title', 'stem', 'params', 'steps', 'final'],
    properties: {
      title: { type: 'object', minProperties: 1 },
      stem: { type: 'object', minProperties: 1 },
      // optional structured stem (P-152 option 3): with given set, stem is the scene only and the plugin draws
      // Given -> assume -> Find -> Symbols. given: param (a key of params) XOR value (fixed text); label; unit.
      given: {
        type: 'array',
        items: { type: 'object', required: ['label'], properties: { param: { type: 'string' }, value: { type: 'object' }, label: { type: 'object' }, unit: { type: 'string' } } },
      },
      assume: { type: 'object' },
      symbols: { type: 'array', items: { type: 'object', required: ['sym', 'meaning'], properties: { sym: { type: 'string' }, meaning: { type: 'object' } } } },
      // The world: every param the scene's static outcome(params) reads. Learner text names them as {{p.<param>}}.
      params: { type: 'object' },
      // The companion scene: static METHODS / PARAMS / outcome(), applyState(state), busy(), celebrate(), optional heroPoint().
      simulation: { type: 'object', required: ['src'], properties: { src: { type: 'string' }, role: { type: 'string', enum: ['setup', 'explanation'] } } },
      // 1-5 decision points, each with exactly one right option and 2-4 options in all.
      steps: {
        type: 'array', minItems: 1, maxItems: 5,
        items: {
          type: 'object', required: ['id', 'ask', 'options'],
          properties: {
            id: { type: 'string' }, part: { type: 'string' }, story: { type: 'object' }, ask: { type: 'object' },
            options: {
              type: 'array', minItems: 2, maxItems: 4,
              items: {
                type: 'object', required: ['id', 'method', 'kind', 'label'],
                properties: {
                  id: { type: 'string' },
                  // a METHODS id of the scene; outcome({ method }) gives its claim
                  method: { type: 'string' },
                  kind: { type: 'string', enum: ['right', 'trap', 'dead'] },
                  label: { type: 'object' }, result: { type: 'object' }, contradiction: { type: 'object' },
                  // the worked lines, shown one by one: the equation, the values put in, each step, the result ($...$ maths, {{}} slots)
                  work: { type: 'array', items: { type: 'object' } },
                  misconception: { type: 'string' },
                  // a world (param overrides) where a trap that is lucky at the item params fails
                  proveWith: { type: 'object' },
                  // trap only: the first pick still earns the method half (a CBSE marker would credit it)
                  methodMark: { type: 'boolean' },
                },
              },
            },
          },
        },
      },
      // The answer: one part per asked quantity; ecf = error carried forward from the part before.
      final: {
        type: 'object', required: ['parts', 'units'],
        properties: {
          ecf: { type: 'boolean' },
          // fresh numbers for the answer (param overrides: the same setup, a new world), named in final.stem
          params: { type: 'object' },
          stem: { type: 'object' },
          parts: {
            type: 'array', minItems: 1, maxItems: 5,
            items: {
              type: 'object', required: ['id', 'step', 'of', 'unit', 'tol', 'label'],
              properties: {
                id: { type: 'string' }, step: { type: 'string' }, of: { type: 'string' }, unit: { type: 'string' }, tol: { type: 'number' }, label: { type: 'object' },
                // the unit chips this part offers (default final.units); an answer in another unit of the part's
                // family (decisionPath UNIT_FAMILIES: 46.8 km/h for 13 m/s) is converted and scored right
                units: { type: 'array', minItems: 1, items: { type: 'string' } },
                // up to 3 hint lines (shown one at a time before marking) and the worked answer (shown after marking)
                hints: { type: 'array', maxItems: 3, items: { type: 'object' } },
                work: { type: 'array', items: { type: 'object' } },
              },
            },
          },
          units: { type: 'array', items: { type: 'string' } },
        },
      },
      // The what-if tray: lever chips (values the scene can draw), the other options, the compare rows.
      whatIf: {
        type: 'object',
        properties: {
          levers: {
            type: 'array', minItems: 1, maxItems: 4,
            items: { type: 'object', required: ['id', 'param', 'values', 'label'], properties: { id: { type: 'string' }, param: { type: 'string' }, values: { type: 'array', minItems: 2, maxItems: 4 }, unit: { type: 'string' }, label: { type: 'object' } } },
          },
          otherOption: { type: 'boolean' },
          // pass 1: outcome keys that do not give away an asked answer (energies only); rows: after the first answer
          rowsPass1: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string' } },
          rows: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string' } },
        },
      },
      // optional: the scene's moving thing as a plain noun ("car", "skater"): "the solid car follows your method".
      // Default: "run" ("the solid run", "the ringed run"). Plain words, no maths, singular.
      hero: { type: 'object', minProperties: 1 },
      method: { type: 'object' },
      explanation: { type: 'object' },
      hideHints: { type: 'boolean' },
    },
  };

  static styles = [btn3dStyles, QuestionBase.styles, pathMapStyles, css`
    .dp { container-type: inline-size; min-width: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-3); --fit-math-min: 12px; }

    /* Stem (P-152): number chips (markdown-renderer .dp-n, coloured from here), option-3 Given list, assume line,
       the Find list drawn from final.parts (a tick per part once its step is done, never a value), Symbols folded. */
    :host { --dp-n-ink: var(--text-main); --dp-n-chg-ink: var(--dp-changed-ink); }
    .dp-stem-x { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: var(--space-2); margin-top: var(--space-2); }
    .dp-stem-k { margin: 0 0 2px; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: var(--fs-small); letter-spacing: 0.02em; color: var(--text-soft); }
    .dp-assume { color: var(--text-soft); }
    .dp-find { margin: 0; padding: var(--space-2) var(--space-3); background: var(--bg-panel); border-radius: var(--radius-md); }
    .dp-find ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }
    .dp-find li { display: flex; align-items: baseline; gap: var(--space-2); min-width: 0; line-height: 1.45; }
    .dp-find li > markdown-renderer { flex: 1 1 auto; min-width: 0; }
    .dp-find-m { flex: none; width: 1.1em; height: 1.1em; align-self: center; display: inline-grid; place-items: center; border-radius: 50%;
      border: var(--rule-w, 2px) solid var(--border-hover); color: var(--primary-color); }
    .dp-find-m svg { width: 0.8em; height: 0.8em; display: block; }
    .dp-find li.done .dp-find-m { border-color: var(--success-text); background: var(--success-bg); color: var(--success-text); }
    .dp-find li.done > markdown-renderer { color: var(--text-soft); }
    .dp-sym { margin: 0; }
    .dp-sym > summary { cursor: pointer; min-height: 44px; display: flex; align-items: center; gap: var(--space-2); font-weight: var(--fw-strong); color: var(--primary-color); }
    .dp-sym > summary:focus-visible { outline: 3px solid var(--primary-color); outline-offset: 2px; border-radius: var(--radius-sm, 4px); }
    .dp-sym ul { margin: 0; padding-left: 1.2em; display: grid; grid-template-columns: minmax(0, 1fr); gap: 4px; }

    /* Whole-screen composition (Stage 4 look pass).
       Side by side: the scene card (content-box) is exactly as wide as its height-fitted scene, so the text column gets the rest
       (no empty card margins at 1280x720 or 1440x900). Tall phone: the scene card sticks under the lesson header, so the
       scene stays in view while the learner reads, picks and watches; focus targets scroll clear of it and of the bar.
       Only when the screen is at least 2.1x as tall as wide (390x844 full screen, a PWA): in a phone browser its bars
       leave ~390x660, where a stuck card is half the screen and the text scrolls in a thin strip, so there it scrolls. */
    .q-sim-card > h4 { display: none !important; }   /* its inline style sets display; the story card names the scene */
    @media (min-width: 601px) {
      .cb-layout-right .q-sim-card,
      .cb-layout-left  .q-sim-card {
        flex: 0 1 calc(min(820px, max(240px, 100vh - var(--lesson-sticky-header-h, 0px) - var(--lesson-chrome-bottom, 0px) - var(--setup-sim-chrome, 170px) - 16px) * var(--dp-sim-aspect, 1.3)));
        max-width: 60%;
      }
    }
    @media (max-width: 600px) and (min-height: 600px) and (max-aspect-ratio: 10/21) {
      .q-companion.q-companion > .q-sim-card {
        position: sticky; top: var(--lesson-sticky-header-h, 0px); z-index: 2;
        margin-bottom: var(--space-3); padding: var(--space-2) 0;
        background: var(--bg-base); border-bottom: var(--rule-w) solid var(--border-color);
      }
    }
    .dp-ask, .dp-verdict, .dp-h, .dp-tray-h, .dp-opt, .dp-chip, .dp-num, .btn-3d {
      scroll-margin-top: calc(var(--lesson-sticky-header-h, 0px) + var(--dp-stick-h, 0px) + var(--space-3));
      scroll-margin-bottom: calc(var(--lesson-chrome-bottom, 0px) + var(--dp-act-h, 0px) + var(--space-3));
    }
    .dp-sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
    .dp-title { margin: 0; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: var(--fs-h3, 1.2rem); line-height: 1.2; color: var(--text-main); }
    .dp .stem { margin-bottom: 0; }

    /* Step trail: flat chips with a lip */
    .dp-trail ol { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0; padding: 0; list-style: none; }
    .dp-trail li { display: inline-flex; align-items: center; gap: 6px; }
    .dp-sep { width: 10px; height: 2px; border-radius: 2px; background: var(--border-hover); }
    .dp-chip {
      display: inline-flex; align-items: center; gap: 6px; min-height: 40px; padding: 0 14px; box-sizing: border-box; cursor: pointer;
      font: inherit; font-family: var(--font-ui); font-weight: var(--fw-strong); font-size: 0.9rem; line-height: 1;
      color: var(--text-main); background: var(--bg-surface);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-pill); box-shadow: var(--lip) var(--lip-color);
    }
    .dp-chip svg { width: 14px; height: 14px; flex: none; }
    .dp-sup { font-size: max(13px, 0.75em); line-height: 0; vertical-align: 0.45em; margin-left: 1px; }
    .dp-chip:active:not(:disabled) { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    .dp-chip:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset, 2px); }
    .dp-chip.current { background: var(--primary-color); border-color: var(--primary-color); color: var(--on-primary); box-shadow: var(--lip) var(--primary-hover); cursor: default; }
    .dp-chip.done { background: var(--primary-light); border-color: var(--primary-color); box-shadow: var(--lip) var(--primary-hover); }
    .dp-chip.explored { box-shadow: 0 0 0 3px var(--bg-base), 0 0 0 5px var(--border-hover); }
    .dp-chip.locked { color: var(--text-muted); background: var(--bg-panel); border-style: dashed; box-shadow: none; cursor: default; }
    .dp-chip:disabled:not(.current) { cursor: default; }
    @container (max-width: 459px) {
      .dp-trail ol { gap: 4px; }
      .dp-trail li { gap: 4px; }
      .dp-trail .dp-chip { padding: 0 11px; }
      .dp-sep { width: 6px; }
      .dp-step-w { display: none; }
    }

    /* Story card */
    .dp-card {
      padding: var(--space-4); background: var(--bg-surface);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg); box-shadow: var(--lip-tile) var(--border-color);
      display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-3); min-width: 0;
    }
    .dp-kicker { margin: 0; font-size: var(--fs-small); font-weight: var(--fw-strong); color: var(--text-muted); letter-spacing: 0.02em; }
    .dp-story { margin: 0; color: var(--text-soft); line-height: var(--lh-body, 1.5); min-width: 0; }
    .dp-story.spoken { color: var(--text-main); }
    .dp-ask { margin: 0; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: clamp(1.15rem, 4.2cqi, 1.45rem); line-height: 1.25; color: var(--text-main); outline: none; }

    /* Option cards: a one-column list (each method reads as one line) until the column is wide enough for a row */
    .dp-opts { display: grid; gap: var(--space-3); grid-template-columns: minmax(0, 1fr); }
    @container (min-width: 860px) { .dp-opts { grid-template-columns: repeat(min(var(--dp-n, 3), 3), minmax(0, 1fr)); } }
    .dp-opt {
      position: relative; display: flex; align-items: flex-start; gap: var(--space-3); min-height: 72px; margin: 0; padding: var(--space-3) var(--space-4) var(--space-3) var(--space-3);
      box-sizing: border-box; cursor: pointer; text-align: left;
      font: inherit; font-weight: var(--fw-strong); font-size: 1.02rem; line-height: 1.35; color: var(--text-main);
      background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
      box-shadow: var(--press-1) var(--lip-color);
      transition: transform var(--motion-fast) ease, border-color var(--motion-fast) ease;
      -webkit-tap-highlight-color: transparent;
    }
    .dp-opt:hover:not(:disabled) { border-color: var(--border-hover); transform: translateY(calc(-1 * var(--hover-lift, 2px))); }
    .dp-opt:active:not(:disabled) { transform: translateY(var(--press-travel)); box-shadow: none; }
    .dp-opt:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset, 2px); }
    .dp-opt:disabled { cursor: default; opacity: 0.6; }
    .dp-key {
      flex: none; width: 30px; height: 30px; display: grid; place-items: center; border-radius: var(--opt-key-radius, 10px);
      font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.95rem;
      background: var(--opt-key-bg, var(--bg-surface)); color: var(--opt-key-ink, var(--text-main)); border: var(--rule-w) solid var(--border-color);
    }
    .dp-opt-label { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; padding-top: 3px; }
    .dp-seen {
      position: absolute; top: -10px; right: -8px; display: inline-flex; align-items: center; gap: 3px; padding: 2px 8px 2px 5px;
      border-radius: var(--radius-pill); background: var(--bg-surface); border: var(--rule-w) solid var(--border-color);
      font-size: 0.8125rem; font-weight: var(--fw-strong); color: var(--text-soft);
    }
    .dp-seen svg { width: 12px; height: 12px; }

    /* Result sheet (in place of the cards): neutral, rimmed */
    .dp-sheet {
      display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-3); padding: var(--space-4); min-width: 0;
      background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
      box-shadow: var(--press-1) var(--lip-color);
      animation: dp-in calc(var(--motion-base) * 1.6) var(--ease-spring) both;
    }
    @keyframes dp-in { 0% { transform: translateY(10px) scale(0.98); opacity: 0; } 100% { transform: none; opacity: 1; } }
    .dp-verdict { display: flex; align-items: center; gap: var(--space-2); margin: 0; outline: none; }
    .dp-badge {
      width: 40px; height: 40px; flex: none; border-radius: 50%; display: grid; place-items: center;
      background: var(--bg-surface); color: var(--text-main); border: var(--rule-w) solid var(--border-color); box-shadow: var(--lip) var(--lip-color);
    }
    .dp-badge svg { width: 22px; height: 22px; }
    .dp-verdict-word { font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.3rem; color: var(--text-main); }
    .dp-verdict-opt { flex-basis: 100%; margin: 2px 0 0 48px; color: var(--text-soft); font-size: 0.92rem; line-height: 1.3; }
    .dp-verdict { flex-wrap: wrap; }
    .dp-line { margin: 0; line-height: 1.5; color: var(--text-main); font-size: 1.02rem; min-width: 0; overflow-wrap: anywhere; }
    .dp-follow { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: 4px; padding: var(--space-3); background: var(--bg-surface); border: var(--rule-w) dashed var(--border-hover); border-radius: var(--radius-md); }
    .dp-follow-k { margin: 0; font-family: var(--font-heading); font-weight: var(--fw-heavy); color: var(--text-main); }
    .dp-watch { margin: 0; display: inline-flex; align-items: center; gap: var(--space-2); color: var(--text-soft); font-size: var(--fs-small); }
    .dp-dot { width: 9px; height: 9px; border-radius: 50%; background: var(--primary-color); animation: dp-pulse 1s ease-in-out infinite; }
    @keyframes dp-pulse { 50% { transform: scale(1.5); opacity: 0.5; } }
    .dp-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; }
    .dp-actions .btn-3d { min-height: 48px; }
    .btn-3d.dp-grow { flex: 1 1 12rem; }

    /* Tools row + What if? */
    /* What-if invitation: a card in the what-if run's colour, with a ring like the scene's ringed what-if run */
    .dp-wi-cta {
      display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: var(--space-3);
      padding: var(--space-3) var(--space-4); min-width: 0;
      background: color-mix(in srgb, var(--sim-series-5-ink) 10%, var(--bg-surface));
      border: 3px solid var(--sim-series-5-ink); border-radius: var(--radius-lg, 16px);
      box-shadow: var(--press-1) color-mix(in srgb, var(--sim-series-5-ink) 45%, var(--bg-surface));
      animation: dp-wi-in calc(var(--motion-base) * 2) var(--ease-spring) both;
    }
    .dp-wi-ring {
      width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; flex: none;
      border: 4px solid var(--sim-series-5-ink); color: var(--sim-series-5-ink);
      font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.4rem; background: var(--bg-surface);
      animation: dp-wi-ring 2.4s ease-in-out 3;
    }
    .dp-wi-cta-h { margin: 0; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.12rem; color: var(--text-main); }
    .dp-wi-cta-sub { margin: 2px 0 0; font-size: var(--fs-small); color: var(--text-soft); line-height: 1.4; }
    .dp-wi-cta .dp-tool { white-space: nowrap; grid-column: 3; grid-row: 1 / span 2; }
    .dp-wi-ring { grid-column: 1; grid-row: 1 / span 2; }
    .dp-wi-cta-h { grid-column: 2; grid-row: 1; align-self: end; }
    .dp-wi-cta-sub { grid-column: 2; grid-row: 2; align-self: start; }
    @keyframes dp-wi-in { 0% { transform: translateY(10px); opacity: 0; } 100% { transform: none; opacity: 1; } }
    @keyframes dp-wi-ring { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.12); } }
    /* a narrow column: one row (ring, title, button) and the line under it, so the card stays short and the
       answers or marks under it stay on screen */
    @container (max-width: 560px) {
      .dp-wi-cta { grid-template-columns: auto 1fr auto; gap: var(--space-2) var(--space-3); padding: var(--space-3); }
      .dp-wi-ring { grid-row: 1; width: 36px; height: 36px; border-width: 3px; font-size: 1.15rem; }
      .dp-wi-cta-h { align-self: center; }
      .dp-wi-cta-sub { grid-column: 1 / -1; grid-row: 2; margin: 0; }
      .dp-wi-cta .dp-tool { grid-row: 1; min-height: 44px; padding-inline: var(--space-3); }
    }
    .dp-wi-cta-h { white-space: nowrap; }
    /* a phone column: the button goes under the heading and its line, full width */
    @container (max-width: 459px) {
      .dp-wi-cta .dp-tool { grid-column: 1 / -1; grid-row: 3; }
    }
    .dp-tray {
      display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-3); padding: var(--space-3) var(--space-4) var(--space-4); min-width: 0;
      background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-xl, 22px) var(--radius-xl, 22px) var(--radius-md) var(--radius-md);
      box-shadow: var(--press-1) var(--lip-color);
      animation: dp-up calc(var(--motion-base) * 1.6) var(--ease-spring) both;
    }
    @keyframes dp-up { 0% { transform: translateY(24px); opacity: 0; } 100% { transform: none; opacity: 1; } }
    .dp-grab { justify-self: center; width: 44px; height: 5px; border-radius: 3px; background: var(--border-hover); }
    .dp-tray-h { margin: 0; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.15rem; color: var(--text-main); outline: none; }
    .dp-tray-sub { margin: -6px 0 0; font-size: var(--fs-small); color: var(--text-soft); line-height: 1.35; }
    .dp-lever { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; margin: 0; padding: 0; border: 0; min-width: 0; }
    .dp-lever legend { padding: 0; margin-bottom: 4px; font-weight: var(--fw-strong); color: var(--text-main); font-size: 0.95rem; }
    .dp-seg { display: flex; flex-wrap: wrap; gap: 6px; }
    .dp-seg .dp-chip { min-height: 44px; }
    .dp-chip[aria-pressed="true"], .dp-chip[aria-checked="true"] { background: var(--primary-color); border-color: var(--primary-color); color: var(--on-primary); box-shadow: var(--lip) var(--primary-hover); }
    .dp-given { font-size: 0.8125rem; font-weight: var(--fw-strong); color: var(--text-soft); }
    /* What-if working: each step redone in the what-if world; changed numbers and new lines in the what-if run's colour */
    .dp-wi-key { margin: 0; display: flex; align-items: flex-start; gap: 8px; font-size: var(--fs-small); color: var(--text-soft); line-height: 1.4; }
    .dp-wi-sw { display: inline-block; width: 12px; height: 12px; margin-top: 3px; border-radius: 50%; border: 3px solid var(--sim-series-5-ink); flex: none; }
    .dp-wi-chg { color: var(--sim-series-5-ink); font-weight: var(--fw-heavy); }
    .dp-wi-steps { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: var(--space-3); }
    .dp-wi-step { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-2); padding: var(--space-3); background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md); min-width: 0; }
    .dp-wi-h { margin: 0; font-weight: var(--fw-strong); color: var(--text-main); }
    .dp-wi-step .dp-work li { animation: none; background: var(--bg-panel); }
    .dp-wi-step .dp-work li.fresh { border-left: 5px solid var(--sim-series-5-ink); }
    .dp-wi-step .dp-work li.fresh::after { content: 'new here'; display: block; margin-top: 2px; font-size: 0.8125rem; font-weight: var(--fw-strong); color: var(--sim-series-5-ink); }
    .dp-wi-res { margin: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; font-size: 0.95rem; color: var(--text-main); }
    .dp-wi-res b { font-family: var(--font-heading); font-weight: var(--fw-heavy); }
    .dp-wi-arrow { color: var(--text-soft); }

    /* Final answer */
    .dp-parts { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: var(--space-3); }
    .dp-part { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; margin: 0; padding: var(--space-3); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md); background: var(--bg-panel); min-width: 0; }
    /* float: a floated legend is not the rendered legend, so it sits inside the panel as a grid row (long labels wrap there, not over the top border) */
    .dp-part legend { float: left; width: 100%; padding: 0; font-weight: var(--fw-strong); color: var(--text-main); }
    .dp-part-row { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; }
    .dp-num {
      width: 8.5rem; max-width: 100%; min-height: 48px; box-sizing: border-box; padding: 0 12px;
      font: inherit; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.25rem; color: var(--text-main);
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
    }
    .dp-num:focus-visible { outline: var(--focus-ring); outline-offset: 1px; }
    .dp-units { display: flex; flex-wrap: wrap; gap: 6px; }
    .dp-units .dp-chip { min-height: 44px; min-width: 52px; justify-content: center; }
    .dp-need { margin: 0; font-size: var(--fs-small); color: var(--text-soft); }
    /* a phone column: the number box on its own row, then the units as one even row (no lone chip) */
    @container (max-width: 459px) {
      .dp-num { width: 100%; }
      .dp-units { flex: 1 1 100%; display: grid; grid-template-columns: repeat(auto-fit, minmax(48px, 1fr)); }
      .dp-units .dp-chip { min-width: 0; padding-inline: 4px; }
    }
    /* the first statement while the answers use new numbers */
    .dp-stem-old > markdown-renderer, .dp-stem-old > .dp-stem-x { opacity: 0.55; }
    .dp-stem-note { margin: 0 0 var(--space-2); font-size: var(--fs-small); font-weight: var(--fw-strong); color: var(--text-soft); }

    /* Marks */
    .dp-marks { width: 100%; border-collapse: separate; border-spacing: 0; background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md); overflow: hidden; }
    .dp-marks th, .dp-marks td { padding: 8px 10px; text-align: left; border-bottom: 1px solid var(--border-color); vertical-align: top; font-size: 0.92rem; }
    .dp-marks thead th { font-size: 0.8125rem; color: var(--text-soft); font-weight: var(--fw-strong); }
    .dp-marks .dp-pmk { white-space: nowrap; font-weight: var(--fw-strong); color: var(--text-main); }
    .dp-marks tr.dp-why td { padding-top: 0; font-size: var(--fs-small); color: var(--text-soft); line-height: 1.4; }
    .dp-marks tbody tr:has(+ tr.dp-why) > * { border-bottom: 0; }
    .dp-marks-key { margin: 0 0 calc(-1 * var(--space-2)); font-size: var(--fs-small); color: var(--text-soft); }
    @container (max-width: 459px) { .dp-marks th, .dp-marks td { padding: 8px 6px; } }
    /* a phone column: each part is a stacked card row (part name across, then method / answer / mark) */
    @container (max-width: 459px) {
      .dp-marks, .dp-marks tbody, .dp-marks tfoot { display: block; }
      .dp-marks thead { display: none; }
      .dp-marks tr { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); border-bottom: 1px solid var(--border-color); }
      .dp-marks th, .dp-marks td { border-bottom: 0; padding: 6px 10px; }
      .dp-marks tbody th[scope="row"] { grid-column: 1 / -1; padding-top: 10px; }
      .dp-marks td[data-label]::before { content: attr(data-label); display: block; font-size: 0.75rem; font-weight: var(--fw-strong); color: var(--text-soft); }
      .dp-marks tbody tr:has(+ tr.dp-why) { border-bottom: 0; }
      .dp-marks tr.dp-why { display: block; }
      .dp-marks tr.dp-why td { display: block; padding: 0 10px 10px; }
      .dp-marks tfoot tr { grid-template-columns: auto minmax(0, 1fr); border-bottom: 0; }
      .dp-marks .dp-pmk { white-space: normal; }
    }
    .dp-marks tfoot th, .dp-marks tfoot td { border-bottom: 0; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.05rem; color: var(--text-main); }
    .dp-mk { display: inline-flex; align-items: center; gap: 4px; font-weight: var(--fw-strong); color: var(--text-main); white-space: nowrap; }
    .dp-mk svg { width: 16px; height: 16px; }
    .dp-mk.no { color: var(--text-muted); }
    .dp-ecf { display: block; font-size: 0.8125rem; color: var(--text-soft); font-weight: var(--fw-strong); }
    .dp-yours { display: block; font-size: 0.8125rem; color: var(--text-soft); font-weight: normal; }
    .dp-score { display: flex; align-items: baseline; gap: var(--space-2); margin: 0; }
    .dp-score b { font-family: var(--font-heading); font-weight: var(--fw-black, 800); font-size: 2rem; color: var(--text-main); line-height: 1; }
    .dp-score span { color: var(--text-soft); }
    .dp-h { margin: 0; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.1rem; color: var(--text-main); outline: none; }
    .dp-method { margin: 0; padding: var(--space-3); border-left: 4px solid var(--primary-color); background: var(--bg-panel); border-radius: var(--radius-sm); line-height: 1.5; color: var(--text-main); }
    .dp-practice { margin: 0; font-size: var(--fs-small); color: var(--text-soft); }

    /* Worked lines: one per row, revealed in order (the equation, the values put in, each step, the result) */
    .dp-chosen { margin: 0; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.08rem; line-height: 1.35; color: var(--text-main); min-width: 0; overflow-wrap: anywhere; }
    .dp-sheet-h { margin: 0; font-size: var(--fs-small); font-weight: var(--fw-strong); color: var(--text-muted); letter-spacing: 0.02em; outline: none; }
    .dp-work { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: 6px; margin: 0; padding: 0; list-style: none; counter-reset: dpw; }
    .dp-work li {
      counter-increment: dpw; position: relative; padding: 8px 12px 8px 40px; min-width: 0; overflow-x: auto;
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
      line-height: 1.5; color: var(--text-main); font-size: 1.02rem;
      animation: dp-line calc(var(--motion-base) * 1.4) var(--ease-spring) both; animation-delay: calc(var(--i, 0) * 520ms);
    }
    .dp-work li::before {
      content: counter(dpw); position: absolute; left: 10px; top: 9px; width: 22px; height: 22px; border-radius: 50%;
      display: grid; place-items: center; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.8125rem;
      background: var(--bg-panel); color: var(--text-soft); border: var(--rule-w) solid var(--border-color);
    }
    .dp-after { animation: dp-line calc(var(--motion-base) * 1.4) var(--ease-spring) both; animation-delay: calc(var(--i, 0) * 520ms); display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: var(--space-3); }
    @keyframes dp-line { 0% { transform: translateY(6px); opacity: 0; } 100% { transform: none; opacity: 1; } }

    /* Answer: new numbers, hints, coaching */
    .dp-new { margin: 0; padding: var(--space-3); background: var(--bg-panel); border: var(--rule-w) dashed var(--border-hover); border-radius: var(--radius-md); line-height: 1.5; min-width: 0; }
    .dp-new-k { margin: 0 0 4px; font-family: var(--font-heading); font-weight: var(--fw-heavy); color: var(--text-main); }
    .dp-hints { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: 6px; margin: 0; padding: 0; list-style: none; }
    .dp-hints li { padding: 6px 10px; border-left: 4px solid var(--primary-color); background: var(--bg-surface); border-radius: var(--radius-sm); line-height: 1.45; min-width: 0; overflow-x: auto; }
    .dp-hint-btn { justify-self: start; }
    .dp-coach { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: var(--space-3); }
    .dp-coach-part { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-2); padding: var(--space-3); background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md); min-width: 0; }
    .dp-coach-h { margin: 0; font-weight: var(--fw-strong); color: var(--text-main); }
    .dp-coach-say { margin: 0; line-height: 1.5; color: var(--text-main); }
    .dp-coach-k { margin: 0; font-size: var(--fs-small); font-weight: var(--fw-strong); color: var(--text-soft); }
    .dp-coach .dp-work li { animation: none; }

    /* Focus mode (Q-105): read, then Start; the problem folds to one toggle row; the primary action row is a
       direct child of .dp so that on a phone it can stick above the Focus strip (sticky is bounded by its parent). */
    .dp-fold {
      width: 100%; justify-content: space-between; gap: var(--space-3); min-height: 44px; padding: 0 var(--space-4); text-align: left;
    }
    .dp-fold-t { flex: 1 1 auto; min-width: 0; contain: inline-size; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.3; }
    .dp-fold-k { font-weight: normal; color: var(--text-soft); }
    .dp-fold-s { flex: none; color: var(--primary-color); }
    .dp-fold[aria-expanded="true"] { background: var(--bg-panel); }
    :host([focus-mode]) .dp-sheet-h { scroll-margin-top: calc(var(--lesson-sticky-header-h, 0px) + var(--dp-stick-h, 0px) + var(--space-3)); }
    .dp-reveal { animation: dp-line calc(var(--motion-base) * 1.4) var(--ease-spring) both; animation-delay: calc(var(--i, 0) * 520ms); }
    @media (max-width: 600px), (max-height: 500px) and (orientation: landscape) {
      :host([focus-mode]) .dp > .dp-stick {
        position: sticky; bottom: var(--lesson-chrome-bottom, 0px); z-index: 3;
        padding: var(--space-2) 0; background: var(--bg-base); border-top: var(--rule-w) solid var(--border-color);
      }
      :host([focus-mode]) .dp-opts { gap: var(--space-2); }
      :host([focus-mode]) .dp-opt { min-height: 56px; padding: var(--space-2) var(--space-3) var(--space-2) var(--space-2); }
    }
    /* short landscape phone: the side scene card stays in view while the text column scrolls */
    /* Short landscape phone, a 540-720px pane: the scene stays BESIDE the text (companionStackStyles would stack it
       on top), height-fitted and sticky, so a run and its explanation are in view together, as on a desktop.
       The card's chrome is 36px tall and 40px wide (padding + border). Under 540px it stacks and scrolls (watch). */
    @media (min-width: 601px) and (max-height: 500px) and (orientation: landscape) {
      @container qbase (min-width: 540px) and (max-width: 720px) {
        .q-companion.q-companion { flex-direction: row; align-items: flex-start; }
        .q-companion.q-companion > .cb-text { flex: 1 1 0; width: auto; min-width: 0; }
        .q-companion.q-companion > .q-sim-card {
          order: 0; margin: 0; width: auto; max-width: 48%; align-self: flex-start; box-sizing: border-box;
          flex: 0 1 calc((100svh - var(--lesson-sticky-header-h, 0px) - var(--lesson-chrome-bottom, 0px) - 8px - 36px) * var(--dp-sim-aspect, 1.3) + 40px);
          position: sticky; top: calc(var(--lesson-sticky-header-h, 0px) + 8px);
        }
      }
    }
    /* only while it IS beside the text: a pane under 721px stacks it on top (companionStackStyles), where it scrolls */
    @media (min-width: 601px) and (max-height: 500px) and (orientation: landscape) {
      @container qbase (min-width: 721px) {
        :host([focus-mode]) .q-companion > .q-sim-card {
          position: sticky; top: var(--lesson-sticky-header-h, 0px); align-self: start;
          max-height: calc(100svh - var(--lesson-sticky-header-h, 0px) - var(--lesson-chrome-bottom, 0px) - 8px); box-sizing: border-box;
        }
      }
    }

    /* Watch (stacked phone): the scene comes into view under the lesson header, a bar under it says why; the sheet's
       reveal is held until the page comes back to it, so the lines reveal where the learner reads them. */
    .q-companion > .q-sim-card { scroll-margin-top: calc(var(--lesson-sticky-header-h, 0px) + var(--space-2)); }
    .dp-watchbar {
      order: -1; display: flex; align-items: center; gap: var(--space-2); width: 100%; max-width: 460px; box-sizing: border-box;
      margin: calc(-1 * var(--space-2)) auto var(--space-3); padding: var(--space-2) var(--space-2) var(--space-2) var(--space-3);
      background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
      font-family: var(--font-ui); font-weight: var(--fw-strong); font-size: 0.95rem; color: var(--text-main);
    }
    .dp-watchbar-t { flex: 1 1 auto; min-width: 0; display: flex; align-items: center; gap: 8px; }
    .dp-watchbar .dp-chip { flex: none; min-height: 44px; }
    .dp-held * { animation-play-state: paused !important; }   /* not the sheet's own slide-in: its offset would skew the landing */
    .dp-sheet-h { scroll-margin-top: calc(var(--lesson-sticky-header-h, 0px) + var(--dp-stick-h, 0px) + var(--space-3)); }
    .dp-replay { justify-self: start; }
    .dp-replay:disabled { opacity: 0.55; cursor: default; }

    @media (prefers-reduced-motion: reduce) {
      .dp-sheet, .dp-tray, .dp-work li, .dp-after, .dp-wi-cta, .dp-wi-ring, .dp-reveal { animation: none; }
      .dp-opt, .dp-opt:hover:not(:disabled) { transition: none; transform: none; }
      .dp-dot { animation: none; }
    }

    /* plain: the same structure, sober */
    :host([data-look="plain"]) .dp-title, :host([data-look="plain"]) .dp-ask, :host([data-look="plain"]) .dp-verdict-word,
    :host([data-look="plain"]) .dp-tray-h, :host([data-look="plain"]) .dp-h, :host([data-look="plain"]) .dp-follow-k,
    :host([data-look="plain"]) .dp-chosen, :host([data-look="plain"]) .dp-new-k { font-family: var(--font-family); font-weight: var(--fw-strong); }
    :host([data-look="plain"]) .dp-work li { border-width: 1px; border-radius: var(--radius-sm); }
    :host([data-look="plain"]) .dp-chip, :host([data-look="plain"]) .dp-opt, :host([data-look="plain"]) .dp-badge { box-shadow: none; border-width: 1px; }
    :host([data-look="plain"]) .dp-chip { border-radius: var(--radius-sm); font-family: var(--font-family); }
    :host([data-look="plain"]) .dp-chip:active:not(:disabled), :host([data-look="plain"]) .dp-opt:active:not(:disabled),
    :host([data-look="plain"]) .dp-opt:hover:not(:disabled) { transform: none; }
    :host([data-look="plain"]) .dp-chip.explored { box-shadow: inset 0 0 0 1px var(--border-hover); }
    :host([data-look="plain"]) .dp-card, :host([data-look="plain"]) .dp-sheet, :host([data-look="plain"]) .dp-tray { box-shadow: none; border-width: 1px; border-radius: var(--radius-sm); animation: none; }
    :host([data-look="plain"]) .dp-opt { border-radius: var(--radius-sm); }
    :host([data-look="plain"]) .dp-key { font-family: var(--font-family); border-width: 1px; }
    :host([data-look="plain"]) .dp-cmp td, :host([data-look="plain"]) .dp-num, :host([data-look="plain"]) .dp-score b, :host([data-look="plain"]) .dp-marks tfoot th,
    :host([data-look="plain"]) .dp-marks tfoot td { font-family: var(--font-family); }
    :host([data-look="plain"]) .dp-grab { display: none; }
    :host([data-look="plain"]) .dp-fold-s { color: var(--text-main); text-decoration: underline; }
  `];

  constructor() {
    super();
    this._ps = null;
    this._acts = [];
    this._draft = {};
    this._tray = false;
    this._phase = null;        // result sheet: 'claim' (the claim plays) | 'shown' (everything shown)
    this._running = false;
    this._watching = 0;        // a stacked phone's watch of a run (its id), 0 = none
    this._watchSeq = 0;
    this._practice = false;    // pass-2 answer entry open
    this._sceneReady = false;
    this._hints = {};          // final entry: hints shown per part (partId -> count)
    this._Scene = null;
    this._out = null;
    this._runId = 0;
    this._settled = null;      // last sim:state key heard
    this._celebrated = new Set();
    this._synced = null;       // the scene instance last synced
    this._fromLog = false;
    this._setStateCalled = false;
    this._narrated = false;
    this._focusMode = false;   // Focus mode (LessonEngine.setFocusMode)
    this._started = false;     // Focus: the learner tapped Start (UI only, never persisted)
    this._foldOpen = false;    // Focus: the folded problem statement is open
    this._actH = 0;
    this._onSimState = (e) => { const k = e?.detail?.key ?? e?.key; if (typeof k === 'string') this._settled = k; };
    this._onKey = (e) => this._key(e);
  }

  /* ---- plugin contract ----------------------------------------------------- */

  init(data, prng, ctx) {
    super.init(data, prng, ctx);
    const isPrng = prng && typeof prng.shuffle === 'function';
    this._assess = !!(isPrng || data?.hideHints);
    this._ps = initState(data);
    this._acts = [];
    this._draft = this._emptyDraft();
    this._tray = false;
    this._phase = null;
    this._practice = false;
    this._hints = {};
    this._started = false;
    this._foldOpen = false;
    this._celebrated = new Set();
    this._isRevealed = false;
    this._result = null;
    if (this._ctx?.previewOnly) return undefined;
    // The scene class (its static outcome) is loaded here too, so scoring works headless (TestEngine's
    // scoring copy awaits init and never mounts the scene). Never rejects.
    this._ready = this._loadScene().then(() => this._restoreFromLog()).catch((e) => { console.warn('[decision-problem] init', e); });
    return this._ready;
  }

  async _loadScene() {
    const src = this._data?.simulation?.src;
    if (!src) return;
    try {
      const mod = await SimulationLoader.loadModule(src, this._ctx?.bundleId);
      const C = SimulationLoader.resolveSceneClass(mod);
      if (typeof C?.outcome === 'function') {
        this._Scene = C;
        this._out = (p) => C.outcome(p);
      }
    } catch (e) { console.warn('[decision-problem] scene class', e); }
    this.requestUpdate();
  }

  /** Lesson ctx: rebuild the path from this item's own 'path' rows, and land with play false. */
  async _restoreFromLog() {
    const ctx = this._ctx;
    if (!ctx || ctx.previewOnly || !ctx.profileId || !this._data?.id) return;
    let rows = [];
    try {
      const { Calibration } = await import('../../../../core/metacog/calibration.js');
      rows = await Calibration.list(ctx.profileId, { kind: 'path', bundleId: ctx.bundleId ?? undefined, lessonId: ctx.lessonId ?? undefined });
    } catch (e) { console.warn('[decision-problem] read path rows', e); return; }
    if (this._setStateCalled || this._acts.length) return; // a detour replay or a live act came first
    const id = this._data.id;
    const mine = (rows || []).filter((r) => r && r.ref === id && isObj(r.data))
      .map((r) => r.data)
      .sort((a, b) => (Number.isFinite(a.seq) ? a.seq : Infinity) - (Number.isFinite(b.seq) ? b.seq : Infinity));
    if (!mine.length) return;
    this._ps = replay(this._data, mine, { outcome: this._out || undefined });
    this._acts = actsOfRows(mine);
    this._fromLog = true;
    for (const s of this._ps.reached) this._celebrated.add(s);
    this._landFinal();
    this._sync({ play: false });
  }

  /** A frozen final (replayed or restored): revealed, so the shell never Checks it again. */
  _landFinal() {
    const f = this._ps?.final;
    if (!f) return;
    this._isRevealed = true;
    this._result = this._resultOf(f);
  }

  _resultOf(f) {
    const max = Number.isFinite(f.max) ? f.max : (this._data?.final?.parts || []).length;
    const total = Number.isFinite(f.total) ? f.total : (f.marks || []).reduce((s, m) => s + (m.method || 0) + (m.answer || 0), 0);
    const sig = signalOf(this._data, this._ps);
    return {
      score: max ? total / max : 0, isCorrect: max > 0 && total === max, marks: f.marks || [], total, max,
      selectedOptionId: sig.selectedOptionId, misconception: sig.misconception,
      feedback: `${fmtNum(total)} of ${max} marks`,
    };
  }

  getResponse() {
    const sig = signalOf(this._data, this._ps);
    return { ...responseOf(this._acts), draft: this._draftOut(), selectedOptionId: sig.selectedOptionId, misconception: sig.misconception };
  }

  getState() { return this.getResponse(); }

  setState(s) {
    this._setStateCalled = true;
    const ps = restore(this._data, s, { outcome: this._out || undefined, assess: this._assess });
    if (!ps) return;
    this._ps = ps;
    this._acts = Array.isArray(s.acts) ? s.acts.map((a) => ({ ...a })) : [];
    if (isObj(s.draft)) {
      const d = this._emptyDraft();
      for (const k of Object.keys(d)) if (isObj(s.draft[k])) d[k] = { value: s.draft[k].value ?? '', unit: s.draft[k].unit ?? null };
      this._draft = d;
    }
    for (const st of ps.reached) this._celebrated.add(st);
    this._landFinal();
    this._sync({ play: false });
  }

  /** Scored by evaluate(); statically only a response that carries its frozen final can be read. */
  static score(item, response) {
    const ps = restore(item, response);
    if (!ps?.final || !Array.isArray(ps.final.marks)) return { ...EMPTY };
    const max = ps.final.max || 0;
    return { score: max ? ps.final.total / max : 0, isCorrect: max > 0 && ps.final.total === max, marks: ps.final.marks };
  }

  /** The shell's Check stays hidden: Submit asks for it (question:request-check), exactly once. */
  get hideCheckButton() { return !this._submitting; }

  isAnswered() { return !!this._isRevealed; }

  static get supportsHints() { return false; }
  getHint() { return null; }

  evaluate() {
    if (!this._data) return { ...EMPTY };
    if (this._ps?.final) {
      if (!this._result) this._landFinal();
      return this._result;
    }
    // A complete answer not yet submitted (a test host scores what was typed).
    if (this._ps?.at === FINAL && this._draftOut(true)) this._apply({ type: 'final', values: this._draftOut(true) });
    if (this._ps?.final) {
      this._landFinal();
      const r = this._result;
      A11yAnnouncer.announce(`Marked: ${fmtNum(r.total)} of ${r.max} marks.`);
      this.updateComplete.then(() => this.renderRoot?.querySelector('.dp-end .dp-h')?.focus?.({ preventScroll: false }));
      return r;
    }
    return { ...EMPTY };
  }

  reset() {
    this._runId++;
    this.init(this._data, null, this._ctx);
  }

  /** Narrated mode (LessonEngine.setNarrated): only the story line is spoken (D29n); it is marked as the phrase. */
  setNarrated(on) { this._narrated = !!on; this.requestUpdate(); }

  /** Focus mode (LessonEngine.setFocusMode, Q-105): read, then Start; the problem folds; the primary action sticks on a phone. */
  setFocusMode(on) {
    this._focusMode = !!on;
    this.toggleAttribute('focus-mode', this._focusMode);
    this.requestUpdate();
  }

  /** Nothing done yet and nothing restored: Focus shows the problem and a Start button first. */
  _pristine(ps) {
    return !!ps && ps.pass === 1 && ps.at === stepIds(this._data)[0] && !ps.view && !ps.final && !ps.whatIf
      && !(ps.reached || []).length && !this._acts.length && !this._fromLog && !this._setStateCalled;
  }

  _preStart(ps) { return this._focusMode && !this._started && this._pristine(ps); }

  _start() {
    this._started = true;
    this._foldOpen = false;
    const at = this._ps?.at;
    A11yAnnouncer.announce(`${this._stepTitle(at)}. ${this._say(this._fill(stepOf(this._data, at)?.ask))}`);
    this._land('.dp-ask', true);   // the ask lands just under the sticky scene, the options under it
  }

  /** Focus on a phone (or always): land sel just under the sticky scene (block start), after the step card's text
   *  has rendered (a renderer that fills in after the scroll would push it back down), 1.5 s at most. Elsewhere
   *  _focus(focusSel) as before. focusSel (default sel) gets the focus; sel is the one scrolled to. */
  _land(sel, always = false, focusSel = sel) {
    const phone = globalThis.matchMedia?.('(max-width: 600px), (max-height: 500px) and (orientation: landscape)').matches;
    if (!this._focusMode || !(always || phone)) { this._focus(focusSel); return; }
    this.updateComplete.then(() => {
      const mds = [...(this.renderRoot?.querySelectorAll('.dp-card markdown-renderer') || [])];
      // and for the sheet's own slide-in (its transform would offset the landing)
      const sheet = this.renderRoot?.querySelector('.dp-sheet');
      const anims = sheet?.getAnimations?.() || [];
      return Promise.race([Promise.all([...mds.map((m) => m.whenRendered?.()), ...anims.map((x) => x.finished.catch(() => {}))]), wait(1500)]);
    }).then(() => {
      const f = this.renderRoot?.querySelector(focusSel);
      if (f && !f.hasAttribute('tabindex') && !/^(BUTTON|INPUT|A)$/.test(f.tagName)) f.setAttribute('tabindex', '-1');
      f?.focus?.({ preventScroll: true });
      this.renderRoot?.querySelector(sel)?.scrollIntoView?.({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
    });
  }

  connectedCallback() {
    super.connectedCallback();
    this.addEventListener('keydown', this._onKey);
    EventBus.on('sim:state', this._onSimState);
    this.renderRoot?.addEventListener?.('sim:state', this._onSimState);
  }

  disconnectedCallback() {
    this._runId++;
    this._stickRO?.disconnect();
    this._stickRO = null;
    this._stickCard = null;
    this.removeEventListener('keydown', this._onKey);
    EventBus.off('sim:state', this._onSimState);
    this.renderRoot?.removeEventListener?.('sim:state', this._onSimState);
    this._synced = null;
    super.disconnectedCallback();
  }

  firstUpdated(ch) {
    super.firstUpdated?.(ch);
    this.renderRoot.addEventListener('sim:state', this._onSimState);
  }

  updated(changed) {
    super.updated(changed);
    this._fitLayout();
    // The companion scene mounted (QuestionBase): show the current path at once.
    if (this._simScene && this._synced !== this._simScene) {
      this._synced = this._simScene;
      this._sceneReady = hasState(this._simScene);
      this._sync({ play: false });
    }
  }

  /** The scene's aspect (sizes the side card to its scene) and, on a phone, the sticky scene card's height
   *  (--dp-stick-h: focus targets scroll clear of it). Cheap, and stable: neither value depends on the other. */
  _fitLayout() {
    // Focus: the sticky action row's height (--dp-act-h), so focus targets scroll clear of it too
    const act = this._focusMode ? this.renderRoot?.querySelector('.dp > .dp-stick') : null;
    const ah = act && getComputedStyle(act).position === 'sticky' ? Math.round(act.offsetHeight) : 0;
    if (ah !== this._actH) {
      this._actH = ah;
      if (ah) this.style.setProperty('--dp-act-h', `${ah}px`);
      else this.style.removeProperty('--dp-act-h');
    }
    const C = this._Scene;
    if (C && !this._aspectSet) {
      const a = Number(C.WIDTH) / Number(C.HEIGHT);
      if (Number.isFinite(a) && a > 0) { this.style.setProperty('--dp-sim-aspect', String(a)); this._aspectSet = true; }
    }
    const card = this.renderRoot?.querySelector('.q-companion > .q-sim-card');
    if (card === this._stickCard) return;
    this._stickRO?.disconnect();
    this._stickCard = card || null;
    if (!card || typeof ResizeObserver !== 'function') return;
    this._stickRO = new ResizeObserver(() => {
      const sticky = getComputedStyle(card).position === 'sticky' && globalThis.matchMedia?.('(max-width: 600px)').matches;
      if (sticky) this.style.setProperty('--dp-stick-h', `${Math.round(card.offsetHeight)}px`);
      else this.style.removeProperty('--dp-stick-h');
    });
    this._stickRO.observe(card);
  }

  /* ---- acts ------------------------------------------------------------------ */

  _calib(data) {
    const ctx = this._ctx;
    if (!data || !ctx?.logCalibration || ctx.previewOnly) return;
    try { ctx.logCalibration('path', { ref: this._data?.id ?? null, data }); } catch { /* a lesson must not break on a log */ }
  }

  /** Dispatch one act to the core. Returns the new state, or null when it was a no-op. */
  _apply(act) {
    const prev = this._ps;
    const next = reduce(this._data, prev, act, { outcome: this._out || undefined, assess: this._assess });
    if (next === prev) return null;
    this._watching = 0;   // any act ends a watch, without its landing (the act lands where it wants)
    const d = pathEvent(this._data, prev, next, act, { questionKey: this._ctx?.questionKey ?? undefined });
    if (d) this._calib(d);
    const rec = { ...act, seq: next.seq };
    if (act.type === 'final') {
      const f = prev.pass === 1 ? next.final : next.finals[next.finals.length - 1];
      if (f && Array.isArray(f.marks)) rec.result = { marks: f.marks, total: f.total, max: f.max };
      rec.values = f?.values ?? act.values;
    }
    this._acts = [...this._acts, rec];
    this._ps = next;
    EventBus.emit('interaction:question', { questionId: this._data?.id, state: this.getState() });
    return next;
  }

  _choose(step, option) {
    if (this._running && this._ps.view) return;
    const prev = this._ps;
    const next = this._apply({ type: 'choose', step, option });
    if (!next) return;
    const opt = optionOf(this._data, step, option);
    const firstFind = opt?.kind === 'right' && prev.pass === 1 && !this._assess && !this._celebrated.has(step);
    if (firstFind) this._celebrated.add(step);
    this._phase = opt?.kind === 'trap' && opt.proveWith && !reduced() && this._sceneReady ? 'claim' : 'shown';
    this._tray = false;
    this._foldOpen = false;
    const r = this._res(step, option);
    // no claim phase (reduced motion, no scene): the contradiction is shown at once, so it is said at once
    const sayNow = opt?.kind === 'trap' && opt.proveWith && this._phase === 'shown' && r?.contradiction;
    A11yAnnouncer.announce(`${this._sayResult(opt, r)}${sayNow ? ` Follow it and you get: ${this._say(r.contradiction)}` : ''}`);
    // first pick of this option, scene off screen (a stacked phone): watch the run there, then come back
    const fresh = !(prev.picks?.[step] || []).includes(option);
    const off = fresh && this._sceneReady && !reduced() ? this._sceneOff() : null;
    const w = off ? this._watchStart(off, '.dp-sheet-h') : 0;
    if (!w) this._land('.dp-sheet-h');
    this._sync({ play: true }).then(async (ok) => {
      if (!ok) { this._phase = 'shown'; return; }
      if (firstFind) {
        try {
          // heroPoint() (optional): the hero's { x, y } in scene units, so the ring lands on it, not the frame centre.
          const sc = this._simScene;
          const hp = typeof sc?.heroPoint === 'function' ? sc.heroPoint() : null;
          if (hp && Number.isFinite(hp.x) && Number.isFinite(hp.y)) sc.celebrate?.(hp.x, hp.y);
          else sc?.celebrate?.();
        } catch (e) { console.warn('[decision-problem] celebrate', e); }
      }
      if (opt?.kind === 'trap' && opt.proveWith && this._phase === 'claim') {
        this._phase = 'shown';
        A11yAnnouncer.announce(`Follow it and you get: ${this._say(r?.contradiction || '')}`);
        await this._sync({ play: true, prove: true });
      }
    }).finally(() => this._endWatch(w));
  }

  /** The sheet's "Replay in the scene": the run (and a trap's proof run) again; a watch when the scene is off screen. */
  async _replay() {
    const v = this._ps?.view;
    if (!v || this._running) return;
    const opt = optionOf(this._data, v.step, v.option);
    const off = this._sceneOff();
    const w = off ? this._watchStart(off, '.dp-replay') : 0;
    const ok = await this._sync({ play: true });
    if (ok && opt?.kind === 'trap' && opt.proveWith) await this._sync({ play: true, prove: true });
    this._endWatch(w);
  }

  /** The companion scene card when less than 3/4 of it is on screen (between the lesson header and bottom chrome);
   *  null when it is in view (side by side, a sticky card) or there is none. */
  _sceneOff() {
    const card = this.renderRoot?.querySelector('.q-companion > .q-sim-card');
    if (!card) return null;
    const r = card.getBoundingClientRect();
    if (r.height < 2) return null;
    const cs = getComputedStyle(this);
    const top = parseFloat(cs.getPropertyValue('--lesson-sticky-header-h')) || 0;
    const bot = (globalThis.innerHeight || 0) - (parseFloat(cs.getPropertyValue('--lesson-chrome-bottom')) || 0);
    const seen = Math.max(0, Math.min(r.bottom, bot) - Math.max(r.top, top));
    return seen / r.height < 0.75 ? card : null;
  }

  /** Bring the scene card into view for a run; focus goes (quietly) to back, where the watch lands. Returns its id. */
  _watchStart(card, back) {
    const w = ++this._watchSeq;
    this._watching = w;
    this._watchBack = back;
    this.updateComplete.then(() => {
      if (this._watching !== w) return;
      const f = this.renderRoot?.querySelector(back);
      if (f && !f.hasAttribute('tabindex') && !/^(BUTTON|INPUT|A)$/.test(f.tagName)) f.setAttribute('tabindex', '-1');
      f?.focus?.({ preventScroll: true });
      card.scrollIntoView?.({ block: 'start', behavior: reduced() ? 'auto' : 'smooth' });
    });
    return w;
  }

  /** End watch w (still the current one): the sheet's reveal goes on and the page lands back on it, unless the
   *  learner already scrolled there. */
  _endWatch(w) {
    if (!w || this._watching !== w) return;
    this._watching = 0;
    const sel = this._watchBack || '.dp-sheet-h';
    this.updateComplete.then(() => {
      const el = this.renderRoot?.querySelector(sel);
      if (!el) return;
      const r = el.getBoundingClientRect();
      const top = parseFloat(getComputedStyle(this).getPropertyValue('--lesson-sticky-header-h')) || 0;
      if (r.top >= top && r.bottom <= (globalThis.innerHeight || 0) * 0.6) return;
      el.scrollIntoView?.({ block: sel === '.dp-sheet-h' ? 'start' : 'center', behavior: reduced() ? 'auto' : 'smooth' });
    });
  }

  _continue() {
    if (!this._apply({ type: 'continue' })) return;
    this._phase = null;
    this._foldOpen = false;
    const at = this._ps.at;
    A11yAnnouncer.announce(at === FINAL ? 'Every step is done. Now answer the same problem with new numbers.' : `${this._stepTitle(at)}. ${this._say(this._fill(stepOf(this._data, at)?.ask))}`);
    if (at === FINAL) this._focus('.dp-final .dp-h');
    else this._land('.dp-ask');
    this._sync({ play: true });
  }

  _back() {
    const opt = this._ps.view?.option;
    if (!this._apply({ type: 'back' })) return;
    this._phase = null;
    this._land('.dp-ask', false, `.dp-opt[data-o="${opt}"]`);
    this._sync({ play: false });
  }

  _rollback(step) {
    if (!this._apply({ type: 'rollback', step })) return;
    this._phase = null;
    this._foldOpen = false;
    this._tray = false;
    this._practice = false;
    A11yAnnouncer.announce(step === FINAL ? 'Back at the answers.' : `Back to ${this._stepTitle(step)}. Your earlier picks are kept.`);
    this._focus(step === FINAL ? '.dp-final .dp-h, .dp-end .dp-h' : '.dp-ask');
    this._sync({ play: false });
  }

  _tryIt(step, option) {
    if (this._ps.at !== step || this._ps.view) this._apply({ type: 'rollback', step });
    this._practice = false;
    this._tray = false;
    this._choose(step, option);
  }

  _whatIf(act) {
    if (!this._apply({ type: 'whatif', ...act })) return;
    A11yAnnouncer.announce(this._sayWhatIf(whatIfView(this._data, this._out, this._ps)));
    this._sync({ play: true });
  }

  _openTray() {
    this._tray = true;
    this._focus('.dp-tray-h');
  }

  _closeTray() {
    this._tray = false;
    if (this._ps.whatIf) { this._apply({ type: 'whatifClose' }); this._sync({ play: false }); }
    this._focus('.dp-tool');
  }

  _submit() {
    const values = this._draftOut(true);
    if (!values) return;
    if (this._ps.pass === 1) {
      // Ask the shell to Check (question:graded fires once, from the shell). No shell: mark it here.
      this._submitting = true;
      try { EventBus.emit('question:request-check', { questionId: this._data?.id ?? null }); } catch { /* ignore */ }
      this._submitting = false;
      if (!this._ps.final) this.evaluate();
      this.requestUpdate();
      this._sync({ play: true });   // the answer screen now plays the final world (its fresh numbers)
      return;
    }
    // Pass 2: practice, marked here only.
    if (!this._apply({ type: 'final', values })) return;
    const f = this._ps.finals[this._ps.finals.length - 1];
    A11yAnnouncer.announce(`Practice: ${fmtNum(f?.total)} of ${f?.max} marks. Your first answer still counts.`);
    this._practice = false;
    this._focus('.dp-practice-h');
  }

  _key(e) {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const el = e.composedPath()[0];
    const tag = el?.tagName?.toLowerCase();
    if (e.key === 'Escape' && this._tray) { e.preventDefault(); e.stopPropagation(); this._closeTray(); return; }
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    const n = Number(e.key);
    if (!Number.isInteger(n) || n < 1 || n > 4) return;
    const ps = this._ps;
    if (!ps || ps.view || ps.at === FINAL || this._tray || this._isLocked() || this._preStart(ps)) return;
    const o = (stepOf(this._data, ps.at)?.options || [])[n - 1];
    if (!o) return;
    e.preventDefault();
    this._choose(ps.at, o.id);
  }

  _isLocked() { return false; }

  /* ---- scene ----------------------------------------------------------------- */

  /**
   * Apply the current path state to the scene and, when it plays, watch it settle.
   * Resolves true when this run is still the latest one (not stale), false otherwise.
   */
  async _sync({ play = false, prove = false } = {}) {
    const scene = this._simScene;
    const run = ++this._runId;
    if (!scene || !hasState(scene) || !this._ps) { this._running = false; return true; }
    const p = play && !reduced();
    const S = sceneStateOf(this._data, this._ps, { play: p, prove });
    const key = stateKey(S);
    this._want = key;
    this._settled = null;
    try { scene.applyState(S); } catch (e) { console.warn('[decision-problem] applyState', e); this._running = false; return run === this._runId; }
    if (!p) { this._running = false; return run === this._runId; }
    this._running = true;
    const t0 = Date.now();
    await wait(MIN_WATCH);
    while (run === this._runId && this.isConnected && Date.now() - t0 < MAX_WATCH) {
      if (this._settled === key) break;
      let b = false;
      try { b = typeof scene.busy === 'function' ? !!scene.busy() : false; } catch { b = false; }
      if (!b) break;
      await wait(150);
    }
    const live = run === this._runId && this.isConnected && this._want === key;
    if (live) this._running = false;
    return live;
  }

  /* ---- helpers ----------------------------------------------------------------- */

  _params() { return isObj(this._data?.params) ? this._data.params : {}; }
  _fill(v) { return fillSlots(t(v), { p: this._params() }).text; }
  /** One learner string (markdown + $...$ maths), rendered inline; the renderer sanitises it. */
  _md(s, block = false) {
    if (!s) return nothing;
    return block ? html`<markdown-renderer fit-math fit-scroll .content=${s}></markdown-renderer>` : html`<markdown-renderer inline fit-math fit-scroll .content=${s}></markdown-renderer>`;
  }
  _say(s) { return speakable(s); }
  /** The scene's moving thing, for the learner lines ("the solid car"): item hero { en }, else the neutral "run". */
  _hero() { return t(this._data?.hero).trim() || 'run'; }
  _stepIndex(id) { return stepIds(this._data).indexOf(id); }
  _stepTitle(id) { return id === FINAL ? 'The answer' : `Step ${this._stepIndex(id) + 1}`; }
  _keyLabel(k) {
    const L = this._Scene?.LABELS?.[k];
    return (typeof L === 'string' ? L : L && (L.en ?? '')) || k;
  }
  _unitOf(k) { return this._Scene?.UNITS?.[k] || (this._data?.final?.parts || []).find((p) => p.of === k)?.unit || ''; }
  /** A number and unit as markdown (a unit power as maths: "2 $\\mathrm{m/s}^{2}$"); render with _md, speak with _say. */
  _val(v, unit) { return valueText(v, unit); }

  _res(step, option) {
    return resultOf(this._data, this._out, step, option, null, { pass: this._ps.pass, units: this._Scene?.UNITS });
  }

  _sayResult(opt, r) {
    if (!opt || !r) return '';
    const word = KIND_WORD[opt.kind] || '';
    const work = (r.work || []).map((w) => this._say(w)).join('. ');
    const lead = `${this._say(this._fill(opt.label))}. ${work ? `Working: ${work}. ` : ''}${word}.`;
    if (opt.kind === 'dead') return `${lead} ${this._say(r.contradiction)}`;
    if (opt.kind === 'trap' && !opt.proveWith) return `${lead} ${this._say(r.text)} Follow it and you get: ${this._say(r.contradiction)}`;
    return `${lead} ${this._say(r.text)}`;
  }

  _sayWhatIf(v) {
    if (!v) return '';
    const steps = v.steps.filter((s) => s.key).map((s, i) => `Step ${i + 1}, ${this._say(s.label || '')}: ${this._say(this._val(s.was, s.unit))} becomes ${this._say(this._val(s.now, s.unit))}`);
    return `What if ${this._say(this._fill(v.label))} is ${this._say(this._val(v.value, v.unit))}. ${steps.join('. ')}.`;
  }


  _emptyDraft() {
    const d = {};
    for (const p of this._data?.final?.parts || []) if (p?.id) d[p.id] = { value: '', unit: soleUnit(this._data, p) };
    return d;
  }

  /** The typed answers; strict: { partId: { value: number, unit } } only when every part is complete, else null. */
  _draftOut(strict = false) {
    const out = {};
    for (const p of this._data?.final?.parts || []) {
      const d = this._draft?.[p.id] || {};
      const s = String(d.value ?? '').trim().replace(',', '.');
      const n = s === '' ? NaN : Number(s);
      if (strict) {
        const unit = d.unit || soleUnit(this._data, p);
        if (!Number.isFinite(n) || !unit) return null;
        out[p.id] = { value: n, unit };
      } else out[p.id] = { value: d.value ?? '', unit: d.unit ?? null };
    }
    return out;
  }

  _setDraft(partId, patch) {
    this._draft = { ...this._draft, [partId]: { ...(this._draft[partId] || { value: '', unit: null }), ...patch } };
    EventBus.emit('interaction:question', { questionId: this._data?.id, state: this.getState() });
  }

  _focus(sel, block = 'nearest') {
    this.updateComplete.then(() => {
      const el = this.renderRoot?.querySelector(sel);
      if (!el) return;
      if (!el.hasAttribute('tabindex') && !/^(BUTTON|INPUT|A)$/.test(el.tagName)) el.setAttribute('tabindex', '-1');
      el.focus?.({ preventScroll: true });
      el.scrollIntoView?.({ block, behavior: reduced() ? 'auto' : 'smooth' });
    });
  }

  /** Words for the visually hidden state summary under the scene (never an asked value of an unsolved step). */
  _summary() {
    const ps = this._ps;
    if (!ps) return '';
    const parts = [];
    const n = stepIds(this._data).length;
    parts.push(ps.at !== FINAL ? `${this._stepTitle(ps.at)} of ${n}.` : ps.final ? 'Your answers are marked.' : 'All steps done; the answers are next.');
    if (ps.view) {
      const o = optionOf(this._data, ps.view.step, ps.view.option);
      if (o) parts.push(`Playing your method: ${this._say(this._fill(o.label))}${o.kind === 'right' ? '' : ', with the true run beside it'}.`);
    }
    // only the solved steps' asked values (decisionPath.summaryValues): a screen reader never hears an answer early
    const said = summaryValues(this._data, this._out, ps, { units: this._Scene?.UNITS })
      .map((x) => `${this._keyLabel(x.key)}: ${this._say(this._val(x.value, x.unit || this._unitOf(x.key)))}`);
    if (said.length) parts.push(`Found so far: ${said.join(', ')}.`);
    if (ps.at === FINAL && !ps.final && !ps.whatIf) parts.push('The scene shows the problem you are answering, with its new numbers, before the run.');
    if (ps.whatIf) parts.push('A ringed what-if run plays beside it.');
    return parts.join(' ');
  }

  /* ---- render ------------------------------------------------------------------- */

  _renderPreviewOnly() {
    return html`<div class="stem">
      <p class="dp-title">${this._fill(this._data.title)}</p>
      ${this._renderStemBody(null)}
    </div>`;
  }

  /** The stem area (P-152, decisionPath stemView): the scene with number chips (an option-1 stem holds its own
   *  Given list), then the option-3 Given list, the assume line, the Find list (one row per final part, a tick
   *  once its step is done, never a value; none when the stem has its own ask) and Symbols, folded. */
  _renderStemBody(ps) {
    const sv = stemView(this._data, ps);
    const md = (s) => html`<markdown-renderer fit-math fit-scroll .content=${s}></markdown-renderer>`;
    const extra = sv.givens || sv.assume.trim() || sv.find.length || sv.symbols.length || sv.symbolsNote;
    return html`${md(sv.scene)}${extra ? html`<div class="dp-stem-x">
      ${sv.givens ? html`<div class="dp-given"><p class="dp-stem-k">Given</p>${md(sv.givens)}</div>` : nothing}
      ${sv.assume.trim() ? html`<div class="dp-assume">${md(sv.assume)}</div>` : nothing}
      ${sv.find.length ? html`<div class="dp-find" role="group" aria-label="Find">
        <p class="dp-stem-k" aria-hidden="true">Find</p>
        <ul>${sv.find.map((r) => html`<li class=${r.done ? 'done' : ''}>
          <span class="dp-find-m" aria-hidden="true">${r.done ? ICONS.works : nothing}</span>${this._md(r.label)}${r.done ? html`<span class="dp-sr"> (step done)</span>` : nothing}
        </li>`)}</ul>
      </div>` : nothing}
      ${sv.symbols.length ? html`<details class="dp-sym"><summary>Symbols</summary>
        <ul>${sv.symbols.map((y) => html`<li>${this._md(y.sym)}: ${this._md(y.meaning)}</li>`)}</ul>
      </details>` : nothing}
      ${sv.symbolsNote ? html`<details class="dp-sym"><summary>Symbols</summary>${md(sv.symbolsNote)}</details>` : nothing}
    </div>` : nothing}`;
  }

  /** The setup scene card, plus the plugin-owned summary under it (visually hidden), and while a watch runs (a
   *  stacked phone) a bar under the card: why the page moved, and the way back. */
  _renderCompanionSimulation(slot) {
    const card = super._renderCompanionSimulation(slot);
    if (slot !== 'setup' || !this._data?.simulation?.src) return card;
    const bar = this._watching ? html`<div class="dp-watchbar">
      <span class="dp-watchbar-t" aria-hidden="true"><span class="dp-dot"></span>Watch the scene</span>
      <button type="button" class="dp-chip" @click=${() => this._endWatch(this._watching)}>Skip to the explanation</button>
    </div>` : nothing;
    return html`${card}${bar}<p class="dp-sr" aria-live="off">${this._simScene?.constructor?.ARIA_LABEL || ''} ${this._summary()}</p>`;
  }

  _renderSimFab() { return ''; }

  /** At the answers the final world may use new numbers (final.stem): the first statement is then greyed with a
   *  note, so nobody solves the old numbers. */
  _oldStem(ps) {
    return ps.at === FINAL && !!finalStemText(this._data, this._out).trim();
  }

  _oldStemNote(ps) {
    return this._oldStem(ps) ? html`<p class="dp-stem-note">First numbers only. Your answers use the new numbers below.</p>` : nothing;
  }

  _renderContent() {
    const d = this._data;
    const ps = this._ps || initState(d);
    if (this._focusMode) return this._renderFocus(ps);
    return html`<div class="dp">
      <p class="dp-title">${this._fill(d.title)}</p>
      <div class=${this._oldStem(ps) ? 'stem dp-stem-old' : 'stem'}>${this._oldStemNote(ps)}${this._renderStemBody(ps)}</div>
      ${this._renderTrail(ps)}
      ${ps.at === FINAL
        ? (this._tray ? html`<section class="dp-card" aria-label="What if">${this._renderTray(ps)}</section>` : this._renderFinal(ps))
        : this._renderStep(ps)}
    </div>`;
  }

  /** Focus mode: read, then Start; after it the problem is one toggle row, and the primary action row is the last
   *  child of .dp (so it can stick above the Focus strip on a phone). */
  _renderFocus(ps) {
    const d = this._data;
    const title = this._fill(d.title);
    const stem = this._renderStemBody(ps);
    if (this._preStart(ps)) {
      return html`<div class="dp">
        <p class="dp-title">${title}</p>
        <div class="stem">${stem}</div>
        <div class="dp-actions dp-stick">
          <button type="button" class="btn-3d btn-primary dp-grow dp-start" @click=${() => this._start()}>Start step 1</button>
        </div>
      </div>`;
    }
    const open = this._foldOpen;
    return html`<div class="dp">
      <button type="button" class="dp-chip dp-fold" aria-expanded=${open ? 'true' : 'false'} aria-controls="dp-stem"
        @click=${() => { this._foldOpen = !open; }}>
        <span class="dp-fold-t"><span class="dp-fold-k">Problem: </span>${title}</span><span class="dp-fold-s" aria-hidden="true">${open ? 'Hide' : 'Show'}</span>
      </button>
      <div class=${this._oldStem(ps) ? 'stem dp-stem-old' : 'stem'} id="dp-stem" ?hidden=${!open}>${this._oldStemNote(ps)}${stem}</div>
      ${this._renderTrail(ps)}
      ${ps.at === FINAL
        ? (this._tray ? html`<section class="dp-card" aria-label="What if">${this._renderTray(ps)}</section>` : this._renderFinal(ps))
        : this._renderStep(ps)}
      ${this._renderStick(ps)}
    </div>`;
  }

  /** Focus: the current primary action row (Next / Back, Submit, Close), out of the sheet / form / tray. */
  _renderStick(ps) {
    if (this._tray) return html`<div class="dp-actions dp-stick">${this._closeBtn()}</div>`;
    if (ps.at === FINAL) {
      if (ps.final && !this._practice) return nothing;
      return html`<div class="dp-actions dp-stick">${this._submitBtns(ps)}</div>`;
    }
    if (!ps.view) return nothing;
    const n = (this._res(ps.view.step, ps.view.option)?.work || []).length;
    return html`<div class="dp-actions dp-stick dp-reveal" style=${`--i: ${n}`}>${this._sheetBtn(ps)}</div>`;
  }

  _sheetBtn(ps) {
    const v = ps.view;
    const opt = optionOf(this._data, v.step, v.option);
    if (!opt) return nothing;
    const k = KINDS.includes(opt.kind) ? opt.kind : 'trap';
    const last = stepIds(this._data).indexOf(v.step) === stepIds(this._data).length - 1;
    return k === 'right'
      ? html`<button type="button" class="btn-3d btn-primary dp-grow dp-next" @click=${() => this._continue()}>${last ? 'Go to the answers' : 'Next step'}</button>`
      : html`<button type="button" class="btn-3d btn-secondary dp-grow dp-back" @click=${() => this._back()}>${k === 'dead' ? 'Back' : 'Back to the choice'}</button>`;
  }

  _closeBtn() {
    return html`<button type="button" class="btn-3d btn-secondary dp-grow dp-close" @click=${() => this._closeTray()}>Close</button>`;
  }

  _submitBtns(ps) {
    const ready = !!this._draftOut(true);
    const practice = !!ps.final;
    return html`<button type="button" class="btn-3d btn-primary dp-grow dp-submit" ?disabled=${!ready} aria-disabled=${ready ? 'false' : 'true'}
        @click=${() => this._submit()}>${practice ? 'Mark my practice' : 'Submit answers'}</button>
      ${practice ? html`<button type="button" class="btn-3d btn-secondary dp-cancel" @click=${() => { this._practice = false; this._focus('.dp-end .dp-h'); }}>Cancel</button>` : nothing}`;
  }

  _renderTrail(ps) {
    const list = trail(d0(this._data), ps);
    return html`<nav class="dp-trail" aria-label="Steps">
      <ol>${list.map((c, i) => {
        const can = c.rollback && !this._assess && c.status !== 'current';
        const cls = `dp-chip ${c.status}`;
        const icon = c.status === 'locked' ? ICONS.lock : c.status === 'done' ? ICONS.tick : nothing;
        const word = { done: 'done, go back to it', current: 'now', explored: 'tried', locked: 'locked' }[c.status];
        return html`<li>${i ? html`<span class="dp-sep" aria-hidden="true"></span>` : nothing}<button type="button" class=${cls}
          aria-current=${c.status === 'current' ? 'step' : 'false'} ?disabled=${!can}
          aria-label=${`${t(c.label)}, ${word}`}
          @click=${() => can && this._rollback(c.step)}>${icon}${this._chipLabel(t(c.label))}</button></li>`;
      })}</ol>
    </nav>`;
  }

  /** A trail chip's words: "Step 2" shows as "2" in a narrow column (the aria-label keeps the full words). */
  _chipLabel(s) {
    const m = /^Step (\d+)$/.exec(s);
    return m ? html`<span><span class="dp-step-w">Step </span>${m[1]}</span>` : html`<span>${s}</span>`;
  }

  _renderStep(ps) {
    const step = stepOf(this._data, ps.at);
    if (!step) return nothing;
    const n = stepIds(this._data).length;
    const story = this._fill(step.story);
    const part = step.part ? ` - part (${step.part})` : '';
    return html`<section class="dp-card" aria-labelledby="dp-ask">
      <p class="dp-kicker">${this._stepTitle(step.id)} of ${n}${part}</p>
      ${story && !(this._focusMode && ps.view) ? html`<div class="dp-story ${this._narrated ? 'spoken' : ''}" data-narr-phrase="story"><markdown-renderer fit-math fit-scroll .content=${story}></markdown-renderer></div>` : nothing}
      <h3 class="dp-ask" id="dp-ask" tabindex="-1">${this._md(this._fill(step.ask))}</h3>
      ${this._tray ? this._renderTray(ps) : ps.view ? this._renderSheet(ps) : this._renderOptions(ps, step)}
      ${this._renderTools(ps)}
    </section>`;
  }

  _renderOptions(ps, step) {
    const picked = ps.picks[step.id] || [];
    const opts = step.options || [];
    return html`<div class="dp-opts" role="group" aria-label="Pick a method" style=${`--dp-n: ${opts.length}`}>
      ${opts.map((o, k) => {
        const seen = picked.includes(o.id);
        const label = this._fill(o.label);
        return html`<button type="button" class="dp-opt" data-o=${o.id}
          aria-label=${`${k + 1}. ${this._say(label)}${seen ? ', tried' : ''}`}
          @click=${() => this._choose(step.id, o.id)}>
          <span class="dp-key" aria-hidden="true">${k + 1}</span>
          <span class="dp-opt-label" aria-hidden="true">${this._md(label)}</span>
          ${seen ? html`<span class="dp-seen" aria-hidden="true">${ICONS.tick}tried</span>` : nothing}
        </button>`;
      })}
    </div>`;
  }

  _renderSheet(ps) {
    const v = ps.view;
    const opt = optionOf(this._data, v.step, v.option);
    if (!opt) return nothing;
    const r = this._res(v.step, v.option);
    const k = KINDS.includes(opt.kind) ? opt.kind : 'trap';
    const showContra = k !== 'right' && (this._phase !== 'claim');
    const last = stepIds(this._data).indexOf(v.step) === stepIds(this._data).length - 1;
    const work = r?.work || [];
    const n = work.length;
    return html`<div class=${this._watching ? 'dp-sheet dp-held' : 'dp-sheet'} role="region" aria-label="Result">
      <h4 class="dp-sheet-h" tabindex="-1">Your method</h4>
      <p class="dp-chosen">${this._md(this._fill(opt.label))}</p>
      ${n ? html`<ol class="dp-work" aria-label="Working">${work.map((w, i) => html`<li style=${`--i: ${i}`}>${this._md(w)}</li>`)}</ol>` : nothing}
      <div class="dp-after" style=${`--i: ${n}`}>
        <p class="dp-verdict">
          <span class="dp-badge" aria-hidden="true">${KIND_ICON[k]}</span>
          <span class="dp-verdict-word">${KIND_WORD[k]}</span>
        </p>
        ${k !== 'dead' && r?.text ? html`<div class="dp-line">${this._md(r.text, true)}</div>` : nothing}
        ${k === 'dead' && r?.contradiction ? html`<div class="dp-line">${this._md(r.contradiction, true)}</div>` : nothing}
        ${k === 'trap' && showContra && r?.contradiction ? html`<div class="dp-follow">
            <p class="dp-follow-k">${opt.proveWith ? 'Now change the slide and follow it' : 'Why it does not work'}</p>
            <div class="dp-line">${this._md(r.contradiction, true)}</div>
          </div>` : nothing}
        ${this._sceneReady && !reduced() ? html`<button type="button" class="dp-chip dp-replay" ?disabled=${this._running}
            @click=${() => this._replay()}>${ICONS.play}Replay in the scene</button>` : nothing}
        ${this._running ? html`<p class="dp-watch" aria-hidden="true"><span class="dp-dot"></span>${k === 'right' ? 'Watch the scene' : `Watch the scene: the solid ${this._hero()} follows your method, and the one marked "really" shows what really happens`}</p>` : nothing}
        ${this._focusMode ? nothing : html`<div class="dp-actions">
          ${k === 'right'
            ? html`<button type="button" class="btn-3d btn-primary dp-grow dp-next" @click=${() => this._continue()}>${last ? 'Go to the answers' : 'Next step'}</button>`
            : html`<button type="button" class="btn-3d btn-secondary dp-grow dp-back" @click=${() => this._back()}>${k === 'dead' ? 'Back' : 'Back to the choice'}</button>`}
        </div>`}
      </div>
    </div>`;
  }

  /** What-if opens only once every step is solved: it works the whole problem again in another world. */
  _canWhatIf(ps) {
    if (this._assess || !isObj(this._data?.whatIf)) return false;
    return stepsDone(this._data, ps);
  }

  /** The what-if invitation (every step solved, tray closed): names the levers so the learner knows what it does. */
  _renderTools(ps) {
    if (!this._canWhatIf(ps) || this._tray) return nothing;
    const levers = (this._data.whatIf?.levers || []).map((l) => midSentence(this._fill(l.label))).filter(Boolean);
    const list = levers.length > 1 ? `${levers.slice(0, -1).join(', ')} or ${levers[levers.length - 1]}` : levers[0] || 'one number';
    return html`<div class="dp-wi-cta" role="group" aria-labelledby="dp-wi-cta-h">
      <span class="dp-wi-ring" aria-hidden="true">?</span>
      <p class="dp-wi-cta-h" id="dp-wi-cta-h">What if?</p>
      <p class="dp-wi-cta-sub">Change the ${this._md(`${list},`)} and see every step worked again with the changes in colour.</p>
      <button type="button" class="btn-3d btn-primary dp-tool" aria-expanded="false" aria-controls="dp-tray"
        @click=${() => this._openTray()}>Try a what-if</button>
    </div>`;
  }

  _renderTray(ps) {
    const wi = this._data.whatIf || {};
    const levers = Array.isArray(wi.levers) ? wi.levers : [];
    const cur = ps.whatIf;
    const P = this._params();
    const view = this._whatIfView(ps);
    return html`<div class="dp-tray" id="dp-tray" role="region" aria-labelledby="dp-tray-h">
      <span class="dp-grab" aria-hidden="true"></span>
      <h4 class="dp-tray-h" id="dp-tray-h" tabindex="-1">What if?</h4>
      <p class="dp-tray-sub">Change one number. Every step is worked again with it, and the ringed ${this._hero()} in the scene shows it. This never changes your marks. Esc closes.</p>
      ${levers.map((l) => html`<fieldset class="dp-lever">
        <legend>${this._fill(l.label)}</legend>
        <div class="dp-seg">${(l.values || []).map((v) => {
          const on = cur && cur.lever === l.id && Number(cur.value) === Number(v);
          const given = Number(P[l.param]) === Number(v);
          return html`<button type="button" class="dp-chip" aria-pressed=${on ? 'true' : 'false'}
            aria-label=${`${this._say(this._val(v, l.unit))}${given ? ', given' : ''}`}
            @click=${() => this._whatIf({ lever: l.id, value: v })}><span aria-hidden="true">${this._md(this._val(v, l.unit))}</span>${given ? html` <span class="dp-given" aria-hidden="true">given</span>` : nothing}</button>`;
        })}</div>
      </fieldset>`)}
      ${view ? this._renderWhatIfWork(view) : html`<p class="dp-need">Pick a number to see every step worked again.</p>`}
      ${this._focusMode ? nothing : html`<div class="dp-actions"><button type="button" class="btn-3d btn-secondary dp-grow dp-close" @click=${() => this._closeTray()}>Close</button></div>`}
    </div>`;
  }

  /** The what-if working; a changed number is coloured inside the maths with the what-if run's colour token. */
  _whatIfView(ps) {
    const ink = 'var(--sim-series-5-ink)';
    // no braces around the colour group: a braced group is one atom to TeX, and the = or - beside it loses its spacing
    const mark = (v, inMath) => (inMath ? `\\textcolor{${ink}}{\\boldsymbol{${v}}}` : `$\\textcolor{${ink}}{\\boldsymbol{${v}}}$`);
    return whatIfView(this._data, this._out, ps, { mark });
  }

  _renderWhatIfWork(v) {
    return html`<p class="dp-wi-key"><span class="dp-wi-sw" aria-hidden="true"></span>
        <span>${this._md(this._fill(v.label))}: ${this._md(this._val(v.was, v.unit))} in your problem, <span class="dp-wi-chg">${this._md(this._val(v.value, v.unit))}</span> here. Numbers in this colour changed; a line marked "new here" only happens now.</span></p>
      <div class="dp-wi-steps">${v.steps.map((s, i) => {
        const changed = s.key && fmtNum(s.was) !== fmtNum(s.now);
        return html`<div class="dp-wi-step">
          <p class="dp-wi-h">Step ${i + 1}${s.label ? html`: ${this._md(s.label)}` : nothing}</p>
          <ol class="dp-work" aria-label=${`Step ${i + 1} worked again`}>${s.work.map((w) => html`<li class=${w.fresh ? 'fresh' : ''}>${this._md(w.text)}</li>`)}</ol>
          ${s.key ? html`<p class="dp-wi-res"><span>Your problem: <b>${this._md(this._val(s.was, s.unit))}</b></span>
            <span><span class="dp-wi-arrow" aria-hidden="true">-&gt; </span>What if: <b class=${changed ? 'dp-wi-chg' : ''}>${this._md(this._val(s.now, s.unit))}</b>${changed ? nothing : ' (no change)'}</span></p>` : nothing}
        </div>`;
      })}</div>`;
  }

  _renderFinal(ps) {
    const frozen = ps.final;
    if (frozen && !this._practice) return this._renderEnd(ps);
    const parts = this._data.final?.parts || [];
    const ready = !!this._draftOut(true);
    const practice = !!frozen;
    const fv = finalView(this._data, this._out);
    const newNums = finalStemText(this._data, this._out).trim();
    return html`<section class="dp-card dp-final" aria-labelledby="dp-final-h">
      <h3 class="dp-h" id="dp-final-h" tabindex="-1">${practice ? 'Practice: answer again' : 'Your answers'}</h3>
      ${practice ? html`<p class="dp-practice">Only your first answer is marked. This round is for practice.</p>` : nothing}
      ${newNums ? html`<div class="dp-new"><p class="dp-new-k">New numbers</p>${this._md(newNums, true)}</div>` : nothing}
      <div class="dp-parts">${parts.map((p, pi) => {
        const dr = this._draft[p.id] || {};
        const lid = `dp-l-${p.id}`;
        const fp = fv.parts[pi] || { label: this._fill(p.label), hints: [] };
        const shown = Math.min(this._hints[p.id] || 0, fp.hints.length);
        const all = partUnits(this._data, p);
        // a lone "none" is no unit row at all; "none" beside real units is a "no unit" chip (P-144)
        const units = all.length === 1 && all[0] === NO_UNIT ? [] : all;
        const picked = dr.unit || soleUnit(this._data, p);
        return html`<fieldset class="dp-part">
          <legend id=${lid}>${this._md(fp.label)}</legend>
          <div class="dp-part-row">
            <input class="dp-num" type="text" inputmode="decimal" autocomplete="off" spellcheck="false"
              aria-label=${`${this._say(fp.label)}: number`} .value=${String(dr.value ?? '')}
              @input=${(e) => this._setDraft(p.id, { value: e.target.value })}
              @keydown=${(e) => { if (e.key === 'Enter' && ready) this._submit(); }}>
            ${units.length ? html`<div class="dp-units" role="radiogroup" aria-label=${`${this._say(fp.label)}: unit`}
              @keydown=${(e) => this._unitKey(e, p.id, units)}>
              ${units.map((u, i) => {
                const on = picked === u;
                // one tab stop per group (the picked unit, else the first); arrows move and pick
                const stop = on || (!units.includes(picked) && i === 0);
                return html`<button type="button" class="dp-chip" role="radio" data-u=${u} tabindex=${stop ? '0' : '-1'}
                  aria-checked=${on ? 'true' : 'false'} aria-label=${this._say(unitText(u))}
                  @click=${() => this._setDraft(p.id, { unit: u })}><span aria-hidden="true">${unitChip(u)}</span></button>`;
              })}
            </div>` : nothing}
          </div>
          ${shown ? html`<ol class="dp-hints" aria-label="Hints">${fp.hints.slice(0, shown).map((h) => html`<li>${this._md(h)}</li>`)}</ol>` : nothing}
          ${shown < fp.hints.length ? html`<button type="button" class="dp-chip dp-hint-btn"
            aria-label=${`Hint ${shown + 1} of ${fp.hints.length} for ${this._say(fp.label)}`}
            @click=${() => this._hint(p.id, fp.hints[shown])}>Hint ${shown + 1} of ${fp.hints.length}</button>` : nothing}
        </fieldset>`;
      })}</div>
      ${this._focusMode ? nothing : html`<div class="dp-actions">
        <button type="button" class="btn-3d btn-primary dp-grow dp-submit" ?disabled=${!ready} aria-disabled=${ready ? 'false' : 'true'}
          @click=${() => this._submit()}>${practice ? 'Mark my practice' : 'Submit answers'}</button>
        ${practice ? html`<button type="button" class="btn-3d btn-secondary dp-cancel" @click=${() => { this._practice = false; this._focus('.dp-end .dp-h'); }}>Cancel</button>` : nothing}
      </div>`}
      ${ready ? nothing : html`<p class="dp-need">${parts.every((p) => soleUnit(this._data, p)) ? 'Type a number for every part.' : 'Type a number and pick a unit for every part.'}</p>`}
      ${this._renderTools(ps)}
    </section>`;
  }

  /** Show the next hint line of one part (no mark cost: the method marks come from the first picks). */
  _hint(partId, line) {
    this._hints = { ...this._hints, [partId]: (this._hints[partId] || 0) + 1 };
    A11yAnnouncer.announce(`Hint: ${this._say(line || '')}`);
  }

  /** After marking: per part, what the number says about the method used, and the worked answer (final world). */
  _renderCoach(rec, { practice = false } = {}) {
    const fv = finalView(this._data, this._out, rec.values);
    return html`<h4 class="dp-h">${practice ? 'Check your practice' : 'Check your answers'}</h4>
      <div class="dp-coach">${fv.parts.map((p) => html`<div class="dp-coach-part">
        <p class="dp-coach-h">${this._md(p.label)}</p>
        <div class="dp-coach-say">${this._md(coachLine(p.diag), true)}</div>
        ${p.work.length ? html`<p class="dp-coach-k">Worked answer</p>
          <ol class="dp-work" aria-label="Worked answer">${p.work.map((w) => html`<li>${this._md(w)}</li>`)}</ol>` : nothing}
      </div>`)}</div>`;
  }

  /** Radio-group keys on a unit row: arrows move to the next unit and pick it (wraps). */
  _unitKey(e, partId, units) {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d || !units.length) return;
    e.preventDefault();
    // from the focused chip (the group's tab stop), as a radio group does
    const from = units.indexOf(e.composedPath()[0]?.dataset?.u);
    const cur = from >= 0 ? from : units.indexOf(this._draft?.[partId]?.unit);
    const next = units[(Math.max(0, cur) + d + units.length) % units.length];
    this._setDraft(partId, { unit: next });
    const row = e.currentTarget;
    this.updateComplete.then(() => row?.querySelector(`[data-u="${CSS.escape(next)}"]`)?.focus());
  }

  /** The marks table: per part the method half and the answer half (0.5 or 0), the part as "0.5 of 1",
   *  and why a method half was lost (the first pick at the part's step). rec: a frozen final (first or practice). */
  _renderMarks(rec, { caption } = {}) {
    const parts = this._data.final?.parts || [];
    const marks = rec.marks || [];
    const half = (got, what) => html`<span class="dp-mk ${got ? '' : 'no'}">${got ? ICONS.tick : ICONS.dead}<span>${got ? '0.5' : '0'}</span><span class="dp-sr">, ${what}</span></span>`;
    return html`<p class="dp-marks-key">Each part is worth 1 mark: 0.5 for the method and 0.5 for the answer.</p>
    <table class="dp-marks">
      ${caption ? html`<caption class="dp-sr">${caption}</caption>` : nothing}
      <thead><tr><th scope="col">Part</th><th scope="col">Method</th><th scope="col">Answer</th><th scope="col">Mark</th></tr></thead>
      <tbody>${parts.map((p) => {
        const m = marks.find((x) => x.part === p.id) || { method: 0, answer: 0 };
        const v = rec.values?.[p.id];
        const note = m.method > 0 ? '' : methodNote(this._data, this._ps, p.id, { fill: (x) => this._fill(x) });
        return html`<tr>
          <th scope="row">${this._md(this._fill(p.label))}${v ? html`<span class="dp-yours">You wrote ${this._md(this._val(v.value, v.unit))}</span>` : nothing}</th>
          <td data-label="Method">${half(m.method > 0, m.method > 0 ? 'method mark' : 'no method mark')}</td>
          <td data-label="Answer">${half(m.answer > 0, m.answer > 0 ? 'answer mark' : 'no answer mark')}${m.ecf ? html`<span class="dp-ecf">Carried from your earlier answer</span>` : nothing}</td>
          <td class="dp-pmk" data-label="Mark">${fmtNum((m.method || 0) + (m.answer || 0))} of 1</td>
        </tr>${note ? html`<tr class="dp-why"><td colspan="4">${this._md(note)}</td></tr>` : nothing}`;
      })}</tbody>
      <tfoot><tr><th scope="row">Total</th><td colspan="3">${fmtNum(rec.total)} of ${rec.max}</td></tr></tfoot>
    </table>`;
  }

  _renderEnd(ps) {
    const f = ps.final;
    const map = pathMap(this._data, ps);
    const lastPractice = ps.finals.length ? ps.finals[ps.finals.length - 1] : null;
    const method = this._fill(this._data.method);
    const label = (s, o) => this._fill(optionOf(this._data, s, o)?.label);
    return html`<section class="dp-card dp-end" aria-labelledby="dp-end-h">
      <h3 class="dp-h" id="dp-end-h" tabindex="-1">Your marks</h3>
      <p class="dp-score"><b>${fmtNum(f.total)}</b><span>of ${f.max} marks, from your first answer</span></p>
      ${this._renderTools(ps)}
      ${this._renderMarks(f, { caption: 'Marks for your first answer' })}
      ${lastPractice ? html`<h4 class="dp-h dp-practice-h" tabindex="-1">Latest practice</h4>${this._renderMarks(lastPractice, { caption: 'Practice marks, not counted' })}` : nothing}
      ${this._renderCoach(lastPractice || f, { practice: !!lastPractice })}
      ${method ? html`<div class="dp-method">${this._md(method, true)}</div>` : nothing}
      <h4 class="dp-h">Your path</h4>
      ${renderPathMap(map, {
        label: (s, o) => this._say(label(s, o)),
        view: (s, o) => this._md(label(s, o)),
        stepTitle: (s, i) => {
          const st = stepOf(this._data, s);
          return `Step ${i + 1}${st?.part ? ` - part (${st.part})` : ''}: ${this._say(this._fill(st?.ask))}`;
        },
        titleView: (s, i) => {
          const st = stepOf(this._data, s);
          return html`Step ${i + 1}${st?.part ? ` - part (${st.part})` : ''}: ${this._md(this._fill(st?.ask))}`;
        },
        onTry: this._assess ? null : (s, o) => this._tryIt(s, o),
      })}
      ${this._assess ? nothing : html`<div class="dp-actions">
        <button type="button" class="btn-3d btn-secondary dp-grow dp-again" @click=${() => { this._practice = true; this._hints = {}; this._draft = this._emptyDraft(); this._focus('.dp-final .dp-h'); }}>Answer again (practice)</button>
      </div>`}
      ${this._data.explanation && t(this._data.explanation) && t(this._data.explanation) !== '...' ? html`<question-explanation .explanation=${this._fill(this._data.explanation)}
        .explanationSlide=${this._data.explanationSlide} .bundleId=${this._ctx?.bundleId} ?revealed=${true}></question-explanation>` : nothing}
    </section>`;
  }
}

const d0 = (d) => d || {};

/** The unit a part needs no tap for: its only chip (also a lone "none"), else null (the learner picks). */
function soleUnit(item, part) {
  const u = partUnits(item, part);
  return u.length === 1 ? u[0] : null;
}

/** A unit chip's face in the UI font, not KaTeX (reviewer def 5): "m/s^2" -> m/s with a superscript 2. Lit escapes the text. */
function unitChip(u) {
  if (u === NO_UNIT || u === 'um') return unitText(u);
  const m = /^([^^]+)\^\{?(-?\d+)\}?$/.exec(String(u ?? ''));
  return m ? html`${m[1]}<sup class="dp-sup">${m[2]}</sup>` : String(u ?? '');
}

customElements.define('decision-problem-v1', DecisionProblem);
