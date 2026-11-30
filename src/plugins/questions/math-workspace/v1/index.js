import { LitElement, html, css, nothing } from 'lit';
import { EventBus } from '../../../../core/EventBus.js';
import { ErrorReporter } from '../../../../core/ErrorReporter.js';
import { A11yAnnouncer } from '../../../../core/A11yAnnouncer.js';
import { GamificationMixin } from '../../../../core/mixins/GamificationMixin.js';
import { LookMixin } from '../../../../core/mixins/LookMixin.js';
import '../../../../ui/components/MarkdownRenderer.js';
import '../../../../core/components/FeedbackBanner.js';
import '../../../../core/components/QuestionExplanation.js';
import { mountQuestionDiagram, renderDiagramCard } from '../../../../core/components/diagramHost.js';
import { loadMathApi, mathReady } from './lib/mathApi.js';
import { loadMathLive, insertInto } from './lib/field.js';
import { scoreItem } from './lib/scoring.js';
import { keysFor, TOPIC_LABEL, TOPIC_TONE } from './lib/keypad.js';
import { visualFor, visualState } from './lib/visualState.js';
import { rich, loc } from './lib/rich.js';
import { mistakeReport, mistakeIdOf, firstWrong, chainLines } from './lib/signals.js';
import { scrubVar } from './lib/truth.js';
import { givenLines } from './lib/chain.js';
import { isTemplate, instantiate, applyValues, fmtNum } from '../../../../core/math/params.js';
import { normGrid, exprTruth, truthsFor, calibrationRows } from '../../../../core/metacog/whatIf.js';
import { guessVars } from './lib/latexUtil.js';
import { judgeEstimate } from '../../../../core/math/estimate.js';
import { selfCheckState } from '../../../../core/math/selfCheck.js';
import { belt as beltRows, pickData } from '../../../../core/metacog/toolBelt.js';
import { mwBaseStyles } from './lib/styles.js';
import { promoteLongMath } from './lib/explainMath.js';
import { planOf, planFade, completeOf, completeLevel, rowsFor, withCompletion } from './lib/stepPlan.js';
import { icStar, icFlame, icCard, icLock, icKeys, icUndo, icRedo, icEraser, icClose } from './lib/icons.js';

const KEY_ICONS = { undo: icUndo, redo: icRedo, clear: icEraser };
/** Wait after a part's goal before asking the shell to grade, so the goal
 *  burst and Quill's cheer land first. */
const AUTO_CHECK_MS = 1400;
/** The coach's phone width (QuillMathCoach PHONE_PX). */
const PHONE_PX = 700;

/**
 * <math-workspace-v1> - a game-board workspace for multi-step mathematics.
 *
 * Contract: docs/math-workspace/CONTRACTS.md. One item has one or more parts;
 * each part is a "shape" element (shapes/<shape>.js, lazily imported) that
 * edits its own slice of the response and reports through a bridge object.
 * This element owns the response, scoring, the math:* EventBus events, the
 * rewards HUD (XP, combo, stars, formula cards), the topic keypad and the
 * per-part visual (visuals/<kind>.js, workstream C).
 *
 * Modes: assess (sober: no live ticks, chips, hints, XP, events), practice
 * (live checking on Enter/blur; move chips shown, lib/forks.js, typing always
 * allowed), coach (practice + authored move order and hints open by default).
 *
 * No mascot code here (ui-ux-design-system.md 1.1.2): Quill reacts to the
 * math:* events in his own host. On connect the plugin says math:hello; a
 * coach that is listening answers math:coach-here, and from then on the
 * shapes leave the inline hint bubble to Quill (he says every hint).
 *
 * Solved means checked: when every part reaches its goal (practice and coach
 * modes), the plugin emits question:request-check and the lesson shell runs
 * its own Check, so no extra button press is needed.
 */

const SHAPES = ['expression', 'step-chain', 'two-sided', 'solution-set', 'interval', 'slots', 'construct', 'bug-hunt', 'table'];
const CARD_KEY = 'mw-cards';

function readCards() {
  try { return new Set(JSON.parse(localStorage.getItem(CARD_KEY) || '[]')); } catch { return new Set(); }
}
function writeCards(set) {
  try { localStorage.setItem(CARD_KEY, JSON.stringify([...set])); } catch { /* private mode */ }
}

function clone(o) {
  try { return JSON.parse(JSON.stringify(o ?? {})); } catch { return {}; }
}

export class MathWorkspacePlugin extends LookMixin(GamificationMixin(LitElement)) {
  static properties = {
    _data: { state: true },
    _result: { state: true },
    _isRevealed: { state: true },
    _ready: { state: true },
    _checking: { state: true },
    _tick: { state: true },
  };

  static styles = [mwBaseStyles, css`
    .mw-checking { margin: 8px 2px; font-size: 0.95rem; color: var(--text-muted); }
    :host { display: block; margin-bottom: 1.5rem; --mw-topic: var(--primary-color); }
    .ws { position: relative; display: flex; flex-direction: column; gap: 16px; }
    /* MathLive's full keyboard is fixed over the bottom of the screen. While
       it is up, the question gets room under it to scroll into, and the small
       keypad steps aside (the full one has every key). */
    :host([vk]) .ws { padding-bottom: var(--mw-vk, 0px); }
    :host([vk]) .keypad, :host([vk]) .keys-off { display: none; }

    /* HUD: topic chip, XP, combo, card tray */
    .hud { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
    .topic {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 5px 12px 5px 8px;
      border-radius: var(--radius-pill);
      background: color-mix(in srgb, var(--mw-topic) 14%, var(--bg-surface));
      color: color-mix(in srgb, var(--mw-topic) 75%, var(--text-main));
      border: 2px solid color-mix(in srgb, var(--mw-topic) 40%, var(--bg-surface));
      font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: 0.82rem;
    }
    .topic i { width: 12px; height: 12px; border-radius: 4px; background: var(--mw-topic); transform: rotate(45deg); }
    .spacer { flex: 1 1 auto; }
    .xp {
      display: inline-flex; align-items: center; gap: 4px;
      padding: 4px 12px 4px 6px; border-radius: var(--radius-pill);
      background: var(--mw-gold-fill); color: var(--mw-on-fill);
      box-shadow: 0 3px 0 var(--mw-gold-lip);
      font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.92rem;
      min-width: 64px; justify-content: center;
    }
    .xp svg { width: 20px; height: 20px; }
    .xp.bump { animation: mw-pop 0.4s var(--ease-spring); }
    .combo {
      display: inline-flex; align-items: center; gap: 4px;
      padding: 4px 12px 4px 8px; border-radius: var(--radius-pill);
      background: var(--accent-coral); color: var(--on-accent);
      box-shadow: 0 3px 0 color-mix(in srgb, var(--accent-coral) 60%, var(--text-main));
      font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.9rem;
      animation: mw-pop 0.45s var(--ease-spring) both;
    }
    .combo svg { width: 18px; height: 18px; }
    .tray { display: inline-flex; align-items: center; gap: 5px; }
    .tcard {
      display: inline-grid; place-items: center;
      width: 30px; height: 38px; border-radius: 7px;
      background: var(--bg-panel-2); color: var(--border-hover);
      border: 2px solid var(--border-color);
      box-shadow: 0 2px 0 var(--border-hover);
      cursor: default; padding: 0;
    }
    .tcard svg { width: 16px; height: 16px; }
    .tcard.on {
      background: var(--mw-gold-fill); color: var(--mw-on-fill);
      border-color: var(--mw-gold-lip); box-shadow: 0 3px 0 var(--mw-gold-lip);
      cursor: pointer;
    }
    .tcard.pop { animation: mw-pop 0.5s var(--ease-spring); }
    .card-peek {
      padding: 10px 14px; border-radius: var(--radius-sm);
      background: color-mix(in srgb, var(--mw-gold-fill) 18%, var(--bg-surface));
      border: 2px solid var(--mw-gold-fill);
      display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
      font-size: 1.05rem;
    }
    .fly-card {
      position: fixed; z-index: 1000; pointer-events: none;
      width: 34px; height: 44px; border-radius: 8px;
      background: var(--mw-gold-fill); border: 2px solid var(--mw-gold-lip);
      box-shadow: 0 4px 0 var(--mw-gold-lip);
      display: grid; place-items: center; color: var(--mw-on-fill);
    }
    .fly-card svg { width: 18px; height: 18px; }

    .stem { font-size: 1.15rem; font-weight: var(--fw-medium); line-height: 1.4; color: var(--text-main); }

    /* The item's figure (data.diagram), above the board. It takes the
       drawing's own shape, so a phone spends no height on an empty 4:3 box. */
    .q-diagram-card {
      box-sizing: border-box; align-self: center; width: 100%; max-width: 440px;
      padding: 6px; background: var(--bg-surface);
      border: var(--rule-w, 2px) solid var(--border-color); border-radius: var(--radius-tile);
      box-shadow: var(--lip-tile) var(--border-color);
    }
    .q-diagram-host-container svg { display: block; width: 100%; height: auto; max-height: 320px; font-family: var(--font-family); }
    /* Wide (P-077): the figure beside the board, so a 720-high screen shows the
       answer boxes too. Narrow: both wrappers vanish (display: contents) and
       the figure stays above the board as before. */
    .ws { container: mw-ws / inline-size; }
    .fig-split, .fig-work { display: contents; }
    @container mw-ws (min-width: 820px) {
      .fig-split { display: grid; grid-template-columns: minmax(240px, 0.85fr) minmax(0, 1.15fr); gap: 20px; align-items: start; }
      .fig-split > .q-diagram-card { position: sticky; top: 12px; max-width: none; }
      .fig-work { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
    }

    :host([coach-lane]) stake-chip, :host([coach-lane]) mw-self-check { box-sizing: border-box; padding-right: 56px; }
    .part { display: flex; flex-direction: column; gap: 10px; }
    .part-head { display: flex; align-items: center; gap: 10px; }
    /* P-085 completion: how many lines are the learner's (above the chain). */
    .cmp-note { margin: 0 0 10px; color: var(--text-soft); font-size: 0.95rem; line-height: 1.4; font-weight: var(--fw-strong); }
    .part-num {
      display: inline-grid; place-items: center; width: 30px; height: 30px; flex: none;
      border-radius: 10px; background: var(--mw-topic); color: var(--on-accent);
      font-family: var(--font-heading); font-weight: var(--fw-heavy);
      box-shadow: 0 3px 0 color-mix(in srgb, var(--mw-topic) 60%, var(--text-main));
    }
    .part-label { font-weight: var(--fw-strong); color: var(--text-soft); }
    .part-stars { display: inline-flex; gap: 2px; }
    .part-stars svg { width: 20px; height: 20px; color: var(--bg-panel-2); }
    .part-stars .on svg { color: var(--mw-gold-fill); }
    .part-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; align-items: start; }
    .part-body.with-visual { grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); }
    .part-body.with-visual.wide { grid-template-columns: minmax(0, 1.8fr) minmax(0, 1fr); }
    .visual-card {
      position: sticky; top: 12px;
      padding: 10px; border-radius: var(--radius-lg);
      background: var(--bg-surface); border: 3px solid var(--border-color);
      box-shadow: var(--press-1) var(--border-hover);
      min-height: 160px;
    }
    .visual-host { width: 100%; }
    .visual-fail { color: var(--text-muted); font-size: 0.85rem; padding: 20px; text-align: center; }
    .skeleton {
      height: 120px; border-radius: var(--radius-lg);
      background: var(--mw-board-bg);
      background-image: radial-gradient(var(--mw-board-dot) 1.6px, transparent 1.7px);
      background-size: 22px 22px;
      display: grid; place-items: center; color: var(--text-muted); font-weight: var(--fw-strong);
    }
    .shape-host { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
    .shape-error { padding: 14px; border-radius: var(--radius-md); background: var(--warn-bg); color: var(--text-main); }

    /* Topic keypad: flat chip keys with a lip */
    /* Docked like a phone keyboard: when the working above it grows past the
       screen, the keypad stays pinned just above the lesson's sticky footer. */
    .keypad {
      position: sticky;
      bottom: calc(var(--lesson-chrome-bottom, 0px) + 8px);
      z-index: 5;
      box-shadow: var(--shadow-lg);
      scroll-margin-bottom: 128px;
      padding: 10px; border-radius: var(--radius-lg);
      background: var(--bg-panel); border: 2px solid var(--border-color);
      display: flex; flex-direction: column; gap: 8px;
      animation: mw-slide-in 0.25s var(--ease-settle) both;
    }
    .keyrow { display: flex; flex-wrap: wrap; gap: 6px; }
    .key {
      min-width: 44px; min-height: 42px; padding: 6px 10px;
      border-radius: 12px; border: 2px solid var(--border-hover);
      background: var(--bg-surface); color: var(--text-main);
      font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: 1rem;
      box-shadow: 0 3px 0 var(--border-hover);
      cursor: pointer; user-select: none; -webkit-tap-highlight-color: transparent;
      touch-action: manipulation;
    }
    .key:active { transform: translateY(3px); box-shadow: none; }
    .key:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    .key.topic {
      background: color-mix(in srgb, var(--mw-topic) 16%, var(--bg-surface));
      border-color: color-mix(in srgb, var(--mw-topic) 55%, var(--bg-surface));
      box-shadow: 0 3px 0 color-mix(in srgb, var(--mw-topic) 55%, var(--bg-surface));
      color: var(--text-main);
    }
    .key.nav { background: var(--bg-panel-2); color: var(--text-muted); }
    .key.full { display: inline-flex; align-items: center; gap: 6px; min-height: 34px; font-size: 0.82rem; }
    .key.full svg { width: 20px; height: 20px; }
    .key.ico { display: inline-grid; place-items: center; }
    .key.ico svg { width: 20px; height: 20px; }
    .keypad-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
    .navkeys { display: inline-flex; flex-wrap: wrap; gap: 6px; }
    .navkeys .key { min-height: 34px; min-width: 38px; padding: 2px 8px; font-size: 0.85rem; box-shadow: 0 2px 0 var(--border-hover); }
    .keypad-title { font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.78rem; letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-muted); }
    .keypad-head { padding-right: 42px; }
    .kp-close {
      position: absolute; top: 8px; right: 8px;
      width: 34px; height: 34px; border-radius: 50%; padding: 0; flex: none;
      display: grid; place-items: center; cursor: pointer;
      border: 2px solid var(--border-color); background: var(--bg-surface); color: var(--text-muted);
      box-shadow: 0 2px 0 var(--border-color);
    }
    .kp-close:hover { color: var(--text-main); border-color: var(--border-hover); }
    .kp-close:active { transform: translateY(2px); box-shadow: none; }
    .kp-close:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    .kp-close svg { width: 18px; height: 18px; }
    .keys-off { display: flex; }
    .keys-off .chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px; min-height: 32px; border-radius: var(--radius-pill);
      border: 2px solid var(--border-hover); background: var(--bg-surface); color: var(--text-muted); font-weight: var(--fw-strong); font-size: 0.82rem;
      box-shadow: 0 2px 0 var(--border-hover); cursor: pointer; }
    .keys-off .chip svg { width: 18px; height: 18px; }

    @media (max-width: 520px), (pointer: coarse) { .keys-off .chip { min-height: 44px; } }

    .lie { display: flex; flex-direction: column; gap: 8px; }
    .lie > .chip { align-self: flex-start; }
    .result { display: flex; flex-direction: column; gap: 10px; }
    .fallback-note { font-size: 0.75rem; color: var(--text-muted); }

    @media (max-width: 760px) {
      .part-body.with-visual, .part-body.with-visual.wide { grid-template-columns: minmax(0, 1fr); }
      .part-body.with-visual .visual-card { position: static; }
    }
    @media (max-width: 420px) {
      .key { min-width: 38px; min-height: 40px; padding: 4px 7px; font-size: 0.92rem; }
      .stem { font-size: 1.05rem; }
    }
    @media (prefers-reduced-motion: reduce) {
      .xp.bump, .combo, .tcard.pop, .keypad { animation: none; }
    }
  `];

  constructor() {
    super();
    this._data = null;
    this._ctx = null;
    this._resp = { parts: {} };
    this._result = null;
    this._isRevealed = false;
    this._ready = false;
    this._tick = 0;
    this._shapeEls = {};
    this._shapeFailed = {};
    this._bridges = {};
    this._partInfo = {};
    this._visuals = {};
    this._xp = 0;
    this._combo = 0;
    this._focusPart = null;
    this._focusField = null;
    this._cards = readCards();
    this._peekCard = null;
    this._pendingState = null;
    this._holdForMath = false;
    this._checking = false;
    this._coached = false;
    this._keysHidden = false;
    this._fe = {};
    this._deferGraded = {};
    this._scrub = {};
    this._scrubOpen = {};
    this._tpl = null;
    this._round = 0;
    this._events = { 'math-move': [], plan: [] };
    this._figure = null;
    this._choicesUp = null;
    this._estOutcome = null;
    this._scDone = false;
    this._session = { stepplan: [], complete: [] };
  }

  get mode() {
    // A test (TestEngine) or the practice game stamps hideHints: true on the
    // item. Both grade once at Check, so the item runs as assess whatever its
    // own mode says: no live ticks, notes or math:* events (Q-122 E14).
    if (this._data?.hideHints) return 'assess';
    const m = this._data?.mode;
    return m === 'assess' || m === 'coach' ? m : 'practice';
  }
  get live() { return this.mode !== 'assess' && !this._isRevealed; }

  /* ------------------------------------------------------- lifecycle */

  init(data, prng, ctx) {
    const isPrng = prng && typeof prng.shuffle === 'function';
    this._ctx = isPrng ? (ctx || null) : (prng || null);
    this._tpl = data;
    this._data = this._instanceOf(data, isPrng ? prng : null);
    this._applyScaffolds();
    this._resp = { parts: {}, ...(this._data?.instance ? { params: this._data.instance.values } : {}) };
    if (this._ctx?.previewOnly) { this._ready = true; return Promise.resolve(); }
    const shapes = [...new Set((data?.parts || []).map((p) => p.shape))];
    // Load order (landing perf, D26): the shapes and their thinking pieces first, so the stem, the
    // moves and the plan are usable on a slow line; MathLive (the big field engine) and the math core
    // (compute-engine) start only once that code is in (or failed), instead of sharing the line with it.
    const work = [
      ...shapes.map((s) => this._loadShape(s)),
      ...this._thinkingLoads(data),
    ];
    const settled = Promise.all(work.map((w) => Promise.resolve(w).catch(() => {})));
    settled.then(() => {
      // MathLive upgrades the <math-field>s in place when it lands.
      loadMathLive().then(() => { this._mathLive = true; this.requestUpdate(); })
        .catch((err) => ErrorReporter.reportError(err, { component: 'math-workspace@1', phase: 'mathlive' }));
      // Every live check before the core is in waits for it (shapeBase waitMath), evaluate/score
      // await it, a restored answer is held for it.
      loadMathApi().then(() => this._mathIn())
        .catch((err) => { ErrorReporter.reportError(err, { component: 'math-workspace@1', phase: 'math-core' }); this._mathIn(); });
    });
    return Promise.all(work).then(() => {
      this._ready = true; this.requestUpdate();
      // A step plan gates the chain: the shell hides its Check until the plan is done (hideCheckButton).
      if ((data?.parts || []).some((p) => planOf(p))) EventBus.emit('question:check-state', { questionId: data?.id ?? null });
    }).catch((err) => {
      ErrorReporter.reportError(err, { component: 'math-workspace@1', phase: 'init' });
      this._ready = true;
    });
  }

  /** The math core is in: release a held restore and let every shape redraw its numbers. */
  _mathIn() {
    this._holdForMath = false;
    this.requestUpdate();
    for (const el of Object.values(this._shapeEls)) { try { el.requestUpdate?.(); } catch { /* ignore */ } }
  }

  /** A parameterised item becomes this learner's instance: seeded by profile + item + round (no crypto). */
  _instanceOf(data, prng) {
    if (!isTemplate(data)) return data;
    try {
      const who = this._ctx?.profileId ?? (prng ? prng.seed : '');
      return instantiate(data, who, this._ctx?.round ?? this._round).item;
    } catch (err) {
      ErrorReporter.reportError(err, { component: 'math-workspace@1', phase: 'params', params: Object.keys(data.params || {}), derived: Object.keys(data.derive || {}), constraints: (data.constraints || []).length });
      return { ...data, params: undefined, parts: [], stem: { en: 'This question could not be set up.' } };
    }
  }

  /** Thinking-layer pieces load only for the items that use them (Q-135b). */
  _thinkingLoads(data) {
    const parts = data?.parts || [];
    const out = [];
    const soft = (p) => p.catch((err) => ErrorReporter.reportError(err, { component: 'math-workspace@1', phase: 'thinking-load' }));
    if (data?.confidence || (data?.turn && data.turn.confidence !== false)) out.push(soft(import('../../../../core/components/thinking/StakeChip.js')));
    if (data?.turn && !data.turn.grid) out.push(soft(import('./lib/turn.js')));
    if (data?.turn?.grid) out.push(soft(import('../../../../core/components/thinking/WhatIfGrid.js')));
    if (data?.findError) out.push(soft(import('./lib/findError.js')));
    if (parts.some((p) => p.scrubber)) out.push(soft(import('./lib/lieDetector.js')));
    if (data?.estimate) out.push(soft(import('./lib/estimate.js')));
    if (data?.selfCheck) out.push(soft(import('./lib/selfCheck.js')));
    if (data?.plan) out.push(soft(import('../../../../core/components/thinking/ToolBelt.js')));
    if (parts.some((p) => planOf(p))) out.push(soft(import('./lib/stepPlanUi.js')));
    if (data?.selfCheck || data?.plan || parts.some((p) => planOf(p) || completeOf(p))) out.push(soft(this._loadEvents(data)));
    return out;
  }

  /** Past rows the fading rules read (self-check, tool belt). None in a preview or a test: everything then shows in full. */
  async _loadEvents(data) {
    const ctx = this._ctx;
    if (!ctx?.profileId || ctx.previewOnly) return;
    const { Calibration } = await import('../../../../core/metacog/calibration.js');
    if (data.selfCheck) this._events['math-move'] = await Calibration.list(ctx.profileId, { kind: 'math-move' });
    if (data.plan) this._events.plan = await Calibration.list(ctx.profileId, { kind: 'plan' });
    const parts = data.parts || [];
    if (parts.some((p) => planOf(p))) this._events.stepplan = await Calibration.list(ctx.profileId, { kind: 'stepplan' });
    if (parts.some((p) => completeOf(p))) { this._events.complete = await Calibration.list(ctx.profileId, { kind: 'complete' }); this._applyScaffolds(); }
    this.requestUpdate();
  }

  /* ------------------------------------------- step plan + completion (P-085 part B) */

  /** Rows (stored, then this mount's) for one part's step plan or completion. */
  _scaffoldRows(kind, p, key) {
    const who = { itemId: this._data?.id ?? null, partId: p.id, key };
    return [...rowsFor(this._events[kind] || [], who), ...rowsFor(this._session[kind], who)];
  }

  /**
   * Completion parts take their worked lines from their level (stored rows + this mount's rounds).
   * Lesson and practice only: assess runs the part as authored. Returns whether the data changed.
   */
  _applyScaffolds() {
    const d = this._data;
    if (!d || this.mode === 'assess' || !(d.parts || []).some((p) => completeOf(p))) return false;
    const levels = {};
    for (const p of d.parts) { const c = completeOf(p); if (c) levels[p.id] = completeLevel(this._scaffoldRows('complete', p, c.key), c.max); }
    this._cmpLevels = levels;
    this._data = withCompletion(d, levels);
    return this._data !== d;
  }

  /** The step plan to show on a part: { plan, fade, result } or null (assess, none, or faded off). */
  _stepPlanFor(p) {
    if (this.mode === 'assess' || this._data?.hideHints) return null;
    const plan = planOf(p);
    if (!plan || !customElements.get('mw-step-plan')) return null;
    // A plan the learner finished on this mount stays as its result, even when that answer moves the fade.
    const result = this._resp.stepPlan?.[p.id] ?? null;
    if (result) return { plan, fade: 'full', result };
    const fade = planFade(this._scaffoldRows('stepplan', p, plan.key));
    if (fade === 'off') return null;
    return { plan, fade, result: null };
  }

  _onPlanDone(p, plan, det) {
    this._resp.stepPlan = { ...(this._resp.stepPlan || {}), [p.id]: det };
    const row = { partId: p.id, key: plan.key, right: !!det.firstRight, tries: det.tries, fixed: !!det.right, mode: this.mode };
    this._session.stepplan.push({ itemId: this._data?.id ?? null, ...row });
    this._calib('stepplan', row);
    this._emit('math:step-plan', p.id, { right: !!det.firstRight, tries: det.tries });
    this.requestUpdate();
    EventBus.emit('question:check-state', { questionId: this._data?.id ?? null });
  }

  /** The step plan card above a part (full: the chain waits for it; labels: a read-only plan). */
  _stepPlanTpl(p, sp) {
    if (!sp) return nothing;
    return html`<mw-step-plan .plan=${sp.plan} fade=${sp.fade} .result=${sp.result}
      seed=${`${this._data?.id ?? ''}|${p.id}|${this._round}|${this._session.stepplan.length}`}
      @plan-done=${(e) => this._onPlanDone(p, sp.plan, e.detail)}></mw-step-plan>`;
  }

  /** A short line over a completion chain: how many lines are the learner's. */
  _completeTpl(p) {
    if (this.mode === 'assess' || this._isRevealed) return nothing;
    const c = completeOf(p);
    if (!c) return nothing;
    const left = c.model.length - (Array.isArray(p.given) ? p.given.length : 0);
    const given = c.model.length - left;
    if (left >= c.model.length) return nothing;
    return html`<p class="cmp-note">${left === 1 ? 'The working is done up to the last line. Write the last line.'
      : `The first ${given === 1 ? 'line is' : `${given} lines are`} worked for you. Write the last ${left} lines.`}</p>`;
  }

  _loadShape(shape) {
    if (!SHAPES.includes(shape)) {
      this._shapeFailed[shape] = `Unknown shape "${shape}"`;
      return Promise.resolve();
    }
    return import(`./shapes/${shape}.js`).catch((err) => {
      this._shapeFailed[shape] = String(err?.message || err);
      ErrorReporter.reportError(err, { component: 'math-workspace@1', shape });
    });
  }

  connectedCallback() {
    super.connectedCallback();
    if (this.hasUpdated) this.requestUpdate();   // moved in the DOM: the figure mounts again
    this._onCardsKey = (e) => { if (e.key === CARD_KEY) { this._cards = readCards(); this.requestUpdate(); } };
    window.addEventListener('storage', this._onCardsKey);
    this._onScrollClear = () => { clearTimeout(this._scrollTimer); this._scrollTimer = setTimeout(() => this._keepClear(), 220); };
    window.addEventListener('scroll', this._onScrollClear, { passive: true, capture: true });
    // Quill's hint chip (CONTRACTS change log, D): open the next hint level
    // on the matching part exactly as the plugin's own Hint button does.
    this._onHintRequest = (p) => {
      if (!this.live || !p || p.questionId !== this._data?.id) return;
      const order = [p.partId, this._focusPart, ...(this._data?.parts || []).map((x) => x.id)].filter(Boolean);
      for (const pid of order) {
        if (this._shapeEls[pid]?.requestHint?.()) return;
      }
      const el = this._shapeEls[order[0]];
      if (el?.inlineClue) el.noClue?.();
      this._emit('math:hint', p.partId || this._focusPart || null, { level: 0, text: null, none: true });
    };
    EventBus.on('math:hint-request', this._onHintRequest);
    this._onCoachHere = (p) => {
      if (this._coached || this.mode === 'assess' || (p?.questionId && p.questionId !== this._data?.id)) return;
      this._coached = true;
      for (const el of Object.values(this._shapeEls)) el.coached = true;
      this.requestUpdate();
    };
    EventBus.on('math:coach-here', this._onCoachHere);
    this._onWidth = () => this._syncChoices();
    window.addEventListener('resize', this._onWidth, { passive: true });
    this._onKey = (e) => {
      if (e.key !== 'Escape' || this._keysHidden || !this._focusPart) return;
      this._hideKeys();
    };
    this.addEventListener('keydown', this._onKey);
    if (this._data && !this._ctx?.previewOnly) this._emit('math:hello', null, {});
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('storage', this._onCardsKey);
    EventBus.off('math:hint-request', this._onHintRequest);
    EventBus.off('math:coach-here', this._onCoachHere);
    window.removeEventListener('scroll', this._onScrollClear, { capture: true });
    clearTimeout(this._scrollTimer); clearTimeout(this._clearTimer);
    this.removeEventListener('keydown', this._onKey);
    clearTimeout(this._autoCheckTimer);
    for (const v of Object.values(this._visuals)) { try { v.handle?.destroy?.(); } catch { /* ignore */ } }
    this._visuals = {};
    this._dropFigure();
    window.removeEventListener('resize', this._onWidth);
    try { window.mathVirtualKeyboard?.hide(); } catch { /* ignore */ }
    try { window.mathVirtualKeyboard?.removeEventListener('geometrychange', this._onVk); } catch { /* ignore */ }
  }

  getState() { return clone(this._resp); }

  setState(s) {
    if (!s || typeof s !== 'object') return;
    // A parameterised item comes back as the instance the learner had.
    if (this._tpl && isTemplate(this._tpl) && s.params && typeof s.params === 'object') {
      try { this._data = applyValues(this._tpl, s.params).item; this._applyScaffolds(); for (const el of Object.values(this._shapeEls)) { el.item = this._data; } } catch { /* keep the fresh instance */ }
    }
    this._resp = { parts: clone(s.parts || {}), ...(this._data?.instance ? { params: this._data.instance.values } : {}), ...(s.confidence ? { confidence: s.confidence } : {}), ...(s.estimate != null ? { estimate: s.estimate } : {}), ...(s.plan ? { plan: s.plan } : {}), ...(s.selfCheck ? { selfCheck: s.selfCheck } : {}), ...(s.stepPlan ? { stepPlan: clone(s.stepPlan) } : {}) };
    this._scDone = !!s.selfCheck;
    // A restored answer gets its verdicts from the math core: hold the parts until it is in.
    if (!mathReady() && Object.keys(this._resp.parts).length) this._holdForMath = true;
    this._pendingState = this._resp;
    this.requestUpdate();
  }

  getResponse() { return clone(this._resp); }

  /** The shell's Check waits while a step plan still gates a chain (P-085; question:check-state re-asks). */
  get hideCheckButton() {
    if (this._isRevealed || !this._ready) return false;
    return (this._data?.parts || []).some((p) => { const sp = this._stepPlanFor(p); return !!sp && sp.fade === 'full' && !sp.result; });
  }

  isAnswered() { return this._isRevealed; }

  static async score(itemData, response) {
    if (!itemData) return { score: 0, isCorrect: false };
    await loadMathApi();
    let item = itemData;
    if (isTemplate(itemData)) {
      // The answer belongs to the instance the learner saw: it travels in the response.
      try { item = response?.params ? applyValues(itemData, response.params).item : instantiate(itemData, '', 0).item; } catch { return { score: 0, isCorrect: false }; }
    }
    const r = scoreItem(item, response);
    return { score: r.score, isCorrect: r.isCorrect, feedback: r.feedback };
  }

  async evaluate() {
    if (!this._data) return { score: 0, isCorrect: false };
    if (!mathReady()) {
      this._checking = true;
      try { await loadMathApi(); } finally { this._checking = false; }
    }
    let r;
    try {
      r = scoreItem(this._data, this._resp);
    } catch (err) {
      ErrorReporter.reportError(err, { component: 'math-workspace@1', phase: 'evaluate' });
      r = { score: 0, isCorrect: false, feedback: 'This answer could not be checked.', parts: {} };
    }
    // What the answer tells the thinking layer: the authored mistake it hit
    // (route.js reads result.mistakeId), the stake, and the first wrong line.
    let report = [];
    try { report = r.isCorrect ? [] : mistakeReport(this._data, this._resp); } catch (err) { ErrorReporter.reportError(err, { component: 'math-workspace@1', phase: 'mistake-report' }); }
    const mistakeId = mistakeIdOf(report);
    this._isRevealed = true;
    this._result = r;
    this._fe = {};
    this._deferGraded = {};
    for (const p of this._data.parts || []) {
      const el = this._shapeEls[p.id];
      if (!el) continue;
      // M5: the learner taps the first wrong line before the engine marks it.
      const locate = this._data.findError && !r.isCorrect && r.parts?.[p.id]?.note === 'broken' ? this._locateSetup(p) : null;
      if (locate) this._fe[p.id] = locate;
      if (this.mode === 'assess') {
        if (locate) this._deferGraded[p.id] = r.parts?.[p.id];
        else el.showGraded?.(r.parts?.[p.id]);
      } else {
        el.lock?.();
        // Host Check with no Enter: the wrong part still gets its note (P-094).
        if ((r.parts?.[p.id]?.score ?? 0) < 0.999) el.gradedNote?.(r.parts?.[p.id]);
      }
      this._partInfo[p.id] = { ...(this._partInfo[p.id] || {}), status: (r.parts?.[p.id]?.score ?? 0) >= 0.999 ? 'correct' : 'wrong' };
      this._updateVisual(p);
    }
    this._focusPart = null;
    this._logOutcome(r, report);
    this._logThinking(r);
    this._logComplete(r);
    try { A11yAnnouncer.announce?.(r.isCorrect ? 'Correct.' : r.feedback); } catch { /* ignore */ }
    this.requestUpdate();
    const confidence = this._resp.confidence;
    return {
      score: r.score, isCorrect: r.isCorrect, feedback: r.feedback,
      ...(mistakeId ? { mistakeId } : {}),
      ...(confidence ? { confidence } : {}),
    };
  }

  /** M2 outcome and the M4 'final' row (what the fading reads), once per graded answer. */
  _logThinking(r) {
    const d = this._data;
    if (d?.estimate && this._resp.estimate != null) {
      const j = judgeEstimate(d.estimate, d, this._resp.estimate);
      this._estOutcome = j.right ? 'right' : 'off';
      this._calib('math-move', { move: 'estimate', kind: d.estimate.kind, right: !!j.right, width: j.width, ratio: j.ratio, finalCorrect: !!r.isCorrect, mode: this.mode });
    }
    if (d?.selfCheck && this.mode !== 'assess') {
      this._calib('math-move', { move: 'final', selfChecked: !!this._resp.selfCheck, correct: !!r.isCorrect, topic: d.topic ?? null });
    }
  }

  /** One `complete` row per completion part (lesson / practice): the next round's level reads it. */
  _logComplete(r) {
    if (this.mode === 'assess') return;
    for (const p of this._data?.parts || []) {
      const c = completeOf(p);
      if (!c) continue;
      const row = { partId: p.id, key: c.key, level: this._cmpLevels?.[p.id] ?? 0, right: (r.parts?.[p.id]?.score ?? 0) >= 0.999, mode: this.mode };
      this._session.complete.push({ itemId: this._data?.id ?? null, ...row });
      this._calib('complete', row);
    }
  }

  _locateSetup(part) {
    const pr = this._resp.parts?.[part.id] || {};
    const bad = firstWrong(this._data, part, pr);
    const lines = chainLines(part, pr);
    return bad && lines.length ? { lines, bad: { side: bad.side, index: bad.index }, picked: null } : null;
  }

  /** The learner's tap in <mw-find-error>: log it, then let the engine mark the lines. */
  _onLocate(pid, d) {
    const fe = this._fe[pid];
    if (!fe || fe.picked) return;
    fe.picked = d.gaveUp ? 'gave-up' : { side: d.side, index: d.index };
    this._emit('math:error-located', pid, { hit: !!d.hit, off: d.off ?? null, gaveUp: !!d.gaveUp });
    this._calib('math-move', { move: 'find-error', partId: pid, hit: !!d.hit, off: d.off ?? null, gaveUp: !!d.gaveUp, mode: this.mode });
    const g = this._deferGraded[pid];
    if (g) { delete this._deferGraded[pid]; this._shapeEls[pid]?.showGraded?.(g); }
    this.requestUpdate();
  }

  /** One calibrationEvents row through the host's hook (absent in tests and previews). */
  _calib(kind, data) {
    const ctx = this._ctx;
    if (!ctx?.logCalibration || ctx.previewOnly) return null;
    try { return ctx.logCalibration(kind, { ref: this._data?.id ?? null, data: { itemId: this._data?.id ?? null, ...data } }); } catch { return null; }
  }

  /** Wrong lines (matched to a mistakeId or not) and the stake, once per graded answer. */
  _logOutcome(r, report) {
    for (const e of report) {
      this._calib('mistake', {
        partId: e.partId, shape: e.shape, matched: e.matched, mistakeId: e.mistakeId, authored: e.authored,
        line: e.latex, ...(e.side ? { side: e.side } : {}), ...(e.slot ? { slot: e.slot } : {}), mode: this.mode,
      });
    }
    const level = this._resp.confidence;
    const ctx = this._ctx;
    if (level && ctx?.logCalibration && ctx.profileId && !ctx.previewOnly) {
      import('../../../../core/metacog/thinkingLog.js').then((m) => m.logStake(
        ctx.profileId, level, !!r.isCorrect,
        { questionId: this._data?.id ?? null, questionKey: ctx.questionKey ?? null },
        { bundleId: ctx.bundleId, lessonId: ctx.lessonId, record: ctx.logCalibration },
      )).catch(() => {});
    }
  }

  getHint(level = 1) {
    for (const p of this._data?.parts || []) {
      const h = (p.hints || [])[Math.max(0, level - 1)] || (p.hints || [])[0];
      if (h?.strategy) return loc(h.strategy);
    }
    return '';
  }

  reset(_seed) {
    // A new round of a parameterised item is a fresh instance (Leitner reviews).
    if (this._tpl && isTemplate(this._tpl)) {
      this._round += 1;
      this._data = this._instanceOf(this._tpl, null);
      for (const el of Object.values(this._shapeEls)) { el.item = this._data; const np = (this._data.parts || []).find((q) => q.id === el.part?.id); if (np) el.part = np; }
      for (const v of Object.values(this._visuals)) { try { v.handle?.destroy?.(); } catch { /* ignore */ } }
      this._visuals = {};
    }
    // A completion part moves one level per round (right: one more line to write; miss: one back).
    if (this._applyScaffolds()) {
      for (const el of Object.values(this._shapeEls)) {
        const np = (this._data.parts || []).find((q) => q.id === el.part?.id);
        if (np && completeOf(np)) { el.ctl = null; el.item = this._data; el.part = np; }
      }
    }
    this._resp = { parts: {}, ...(this._data?.instance ? { params: this._data.instance.values } : {}) };
    if ((this._data?.parts || []).some((p) => planOf(p))) queueMicrotask(() => EventBus.emit('question:check-state', { questionId: this._data?.id ?? null }));
    this._estOutcome = null;
    this._scDone = false;
    this._fe = {};
    this._deferGraded = {};
    this._result = null;
    this._isRevealed = false;
    this._xp = 0;
    this._combo = 0;
    this._partInfo = {};
    clearTimeout(this._autoCheckTimer);
    for (const el of Object.values(this._shapeEls)) el.resetPart?.();
    for (const p of this._data?.parts || []) this._updateVisual(p);
    this.requestUpdate();
  }

  /* --------------------------------------------------------- events */

  _emit(name, partId, payload = {}) {
    if (this.mode === 'assess') return;
    const shape = (this._data?.parts || []).find((p) => p.id === partId)?.shape;
    const base = { questionId: this._data?.id ?? null, partId, mode: this.mode, ...(shape ? { shape } : {}) };
    if (this._ctx?.lessonId) base.lessonId = this._ctx.lessonId;
    try { EventBus.emit(name, { ...base, ...payload }); } catch (err) { ErrorReporter.reportError(err, { component: 'math-workspace@1', event: name }); }
    // A wrong step's note must not hide under the docked keypad.
    if (((name === 'math:step-checked' && payload.valid === false) || name === 'math:mistake') && partId) {
      const el = this._shapeEls[partId];
      el?.updateComplete?.then(() => requestAnimationFrame(() => {
        el.revealFeedback?.();
        // After the smooth scroll: lift the note clear of the docked keypad
        // (measured, not guessed: banners can sit above the action bar), then
        // tell a coach which areas to keep clear.
        clearTimeout(this._clearTimer);
        this._clearTimer = setTimeout(() => { this._liftNote(el); setTimeout(() => this._keepClear(), 260); }, 420);
      }));
    }
  }

  /** Scroll so the newest note (with "Check it yourself") ends above the
   *  docked keypad, or above the lesson chrome when there is no keypad;
   *  never past its own top under the app bar. */
  _liftNote(el) {
    const r = el?.feedbackRect?.();
    if (!r) return;
    try {
      const kp = this.shadowRoot?.querySelector('.keypad');
      const chrome = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--lesson-chrome-bottom')) || 0;
      const kr = kp?.getBoundingClientRect();
      const limit = (kr && kr.height ? kr.top : window.innerHeight - chrome) - 12;
      const over = r.y + r.h - limit;
      if (over > 0) window.scrollBy({ top: Math.min(over, r.y - 96), behavior: 'auto' });
    } catch { /* ignore */ }
  }

  /**
   * math:keep-clear { rects } (E7): viewport rects a floating coach must not
   * cover - the newest step note of each part and every visual on screen.
   * Sent after a note appears and, throttled, while the page scrolls.
   */
  _keepClear() {
    if (!this.isConnected || this.mode === 'assess' || !this._data) return;
    const rects = [];
    for (const el of Object.values(this._shapeEls)) { const r = el?.feedbackRect?.(); if (r) rects.push(r); }
    for (const v of this.shadowRoot?.querySelectorAll('[id^="vis-"]') || []) {
      const r = v.getBoundingClientRect();
      if (r.width && r.height && r.bottom > 0 && r.top < window.innerHeight) rects.push({ x: r.x, y: r.y, w: r.width, h: r.height });
    }
    // On a phone the docked keypad fills the width: Quill must not sit on its keys.
    const kp = this.shadowRoot?.querySelector('.keypad');
    const kr = kp?.getBoundingClientRect();
    if (window.innerWidth < 700 && kr && kr.height) rects.push({ x: kr.x, y: kr.y, w: kr.width, h: kr.height });
    this._emit('math:keep-clear', this._focusPart || null, { rects });
  }

  _bridgeFor(part) {
    if (this._bridges[part.id]) return this._bridges[part.id];
    const pid = part.id;
    const b = {
      change: (pr, { status } = {}) => {
        this._resp.parts[pid] = pr;
        this._partInfo[pid] = { ...(this._partInfo[pid] || {}), status };
        this._updateVisual(part);
        if (part.scrubber) this.requestUpdate();
        EventBus.emit('interaction:question', { questionId: this._data?.id, state: this.getState() });
      },
      event: (name, payload) => this._emit(name, pid, payload),
      calib: (kind, data) => this._calib(kind, { partId: pid, mode: this.mode, ...data }),
      keepClear: () => this._keepClear(),
      choices: () => this._syncChoices(),
      validStep: (anchor, info, shapeEl) => {
        if (!this.live) return;
        this._xp += 2;
        this._combo += 1;
        this._partInfo[pid] = { ...(this._partInfo[pid] || {}), validSteps: (this._partInfo[pid]?.validSteps || 0) + 1 };
        if (this.gamified) shapeEl?.spawnXp?.(anchor, '+2 XP');
        this._bumpXp = true;
        this._updateVisual(part);
        this.requestUpdate();
      },
      brokeStep: () => { this._combo = 0; this.requestUpdate(); },
      hint: (level, text, { last = false } = {}) => {
        this._combo = 0;
        // Sent once the shape has drawn the hint (a level 2/3 clue writes or
        // adds a line), so rect is the line the clue is about: the coach
        // keeps it clear of his clue card (Q-130, F-14).
        const el = this._shapeEls[pid];
        const send = () => this._emit('math:hint', pid, { level, text: text || null, last, rect: el?.activeLineRect?.() || null });
        if (el?.updateComplete) el.updateComplete.then(() => requestAnimationFrame(send), send);
        else send();
        this.requestUpdate();
      },
      goal: ({ stars, hintsUsed, steps, missed }) => {
        // missed (P-108, bug-hunt wrong tap): the part is over but not won: no stars, no XP, no praise.
        this._partInfo[pid] = { ...(this._partInfo[pid] || {}), stars, done: true, status: missed ? 'wrong' : 'correct', ...(missed ? { missed: true } : {}) };
        if (!missed) { this._xp += 5 + stars * 2; this._bumpXp = true; }
        this._emit('math:goal', pid, { stars, hintsUsed, steps, ...(missed ? { missed: true } : {}) });
        try { A11yAnnouncer.announce?.(missed ? 'Part over.' : this.gamified ? `Part done. ${stars} of 3 stars.` : 'Part done.'); } catch { /* ignore */ }
        this._updateVisual(part);
        this.requestUpdate();
        this._maybeAutoCheck();
      },
      cardUsed: (cardId, fromEl) => this._useCard(cardId, fromEl, pid),
      focusField: (mf) => {
        const changed = this._focusField !== mf;
        this._focusField = mf;
        if (this._focusPart !== pid || changed) {
          // 'nearest' scrolling only moves the page when the keypad or the
          // field is actually hidden, so this is calm on every focus.
          this._focusPart = pid;
          this._revealKeypad = this._keysHidden ? null : mf;
          this.requestUpdate();
        }
        this._watchVk();
        if (this._vkH) requestAnimationFrame(() => this._liftAboveVk());
      },
    };
    this._bridges[pid] = b;
    return b;
  }

  /** Every part solved: ask the lesson shell to run its Check. */
  _maybeAutoCheck() {
    if (!this.live) return;
    const parts = this._data?.parts || [];
    if (!parts.length || !parts.every((p) => this._partInfo[p.id]?.done)) return;
    // M3: with a stake asked, the check waits for the stake (the chip prompts).
    if (this._data?.confidence && !this._resp.confidence) { this.requestUpdate(); return; }
    // M4: a prompted self-check is asked before Check (a Skip button is always there).
    if (this._scAsk() && !this._scDone) { this.requestUpdate(); return; }
    clearTimeout(this._autoCheckTimer);
    this._autoCheckTimer = setTimeout(() => {
      if (!this.isConnected || !this.live) return;
      try { EventBus.emit('question:request-check', { questionId: this._data?.id ?? null }); } catch { /* ignore */ }
    }, AUTO_CHECK_MS);
  }

  _hideKeys() {
    this._keysHidden = true;
    try { window.mathVirtualKeyboard?.hide(); } catch { /* ignore */ }
    this.requestUpdate();
  }

  _showKeys() {
    this._keysHidden = false;
    this._revealKeypad = this._focusField;
    this.requestUpdate();
    try { this._focusField?.focus(); } catch { /* ignore */ }
  }

  /* --------------------------------------------------- formula cards */

  _useCard(cardId, fromEl, pid) {
    if (!this.live) return;
    const card = (this._data?.cards || []).find((c) => c.id === cardId);
    if (!card) return;
    const first = !this._cards.has(cardId);
    if (first) {
      this._cards.add(cardId);
      writeCards(this._cards);
      this._emit('math:card-unlocked', pid, { cardId, label: loc(card.label) });
    }
    this.requestUpdate();
    this.updateComplete.then(() => this._flyCard(cardId, fromEl));
  }

  _flyCard(cardId, fromEl) {
    const slot = this.shadowRoot?.querySelector(`.tcard[data-card="${cardId}"]`);
    if (!slot) return;
    const pop = () => { slot.classList.remove('pop'); void slot.offsetWidth; slot.classList.add('pop'); };
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!fromEl || reduced || !fromEl.getBoundingClientRect) { pop(); return; }
    const a = fromEl.getBoundingClientRect();
    const b = slot.getBoundingClientRect();
    const fly = document.createElement('div');
    fly.className = 'fly-card';
    fly.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="3" fill="currentColor"/></svg>';
    this.shadowRoot.appendChild(fly);
    const x0 = a.left + a.width / 2 - 17;
    const y0 = a.top + a.height / 2 - 22;
    const x1 = b.left + b.width / 2 - 17;
    const y1 = b.top + b.height / 2 - 22;
    const mx = (x0 + x1) / 2;
    const my = Math.min(y0, y1) - 80;
    const anim = fly.animate([
      { transform: `translate(${x0}px, ${y0}px) rotate(0deg) scale(0.6)` },
      { transform: `translate(${mx}px, ${my}px) rotate(-14deg) scale(1.3)`, offset: 0.5 },
      { transform: `translate(${x1}px, ${y1}px) rotate(0deg) scale(0.9)` },
    ], { duration: 750, easing: 'cubic-bezier(.5,0,.3,1)' });
    fly.style.left = '0px';
    fly.style.top = '0px';
    anim.onfinish = () => { fly.remove(); pop(); };
  }

  /* ---------------------------------------------------------- choices */

  /**
   * math:choices { up } (P-059): are choices waiting for a tap? On a phone
   * a floating coach keeps its bubble off them, and the clue is then written
   * in the working (shape inlineClue).
   */
  _syncChoices() {
    if (!this.isConnected || !this._data || this.mode === 'assess' || this._ctx?.previewOnly) return;
    const els = Object.values(this._shapeEls);
    // After the goal: the self-check, and the stake before Check.
    const last = () => !!(this.shadowRoot?.querySelector('mw-self-check')
      || (!this._resp.confidence && this._data.confidence && this._allDone()));
    const up = !this._isRevealed && (els.some((el) => el.choicesShown?.()) || last());
    const inline = up && this._coached && window.innerWidth < PHONE_PX;
    for (const el of els) el.inlineClue = inline;
    this.toggleAttribute('coach-lane', inline);
    if (up === this._choicesUp) return;
    this._choicesUp = up;
    this._emit('math:choices', null, { up });
  }

  _allDone() {
    const parts = this._data?.parts || [];
    return !!parts.length && parts.every((p) => this._partInfo[p.id]?.done);
  }

  /* ---------------------------------------------------------- figure */

  /** data.diagram, drawn as QuestionBase draws it. Again when the instance
   *  changes (params) or the look does (the drawing holds resolved colours). */
  _mountFigure() {
    const diagram = this._data?.diagram;
    const host = this.shadowRoot?.getElementById('q-diagram-host');
    if (!diagram || !host) { this._dropFigure(); return; }
    const f = this._figure;
    if (f && f.host === host && f.diagram === diagram && f.look === this.look) return;
    this._dropFigure();
    host.replaceChildren();
    const fig = { host, diagram, look: this.look, destroy: null };
    this._figure = fig;
    mountQuestionDiagram(host, diagram).then(({ destroy }) => {
      if (this._figure === fig) fig.destroy = destroy;
      else destroy();
    }).catch((err) => ErrorReporter.reportError(err, { component: 'math-workspace@1', phase: 'diagram' }));
  }

  _dropFigure() {
    this._figure?.destroy?.();
    this._figure = null;
  }

  /* --------------------------------------------------------- visuals */

  _updateVisual(part) {
    const v = this._visuals[part.id];
    if (!v?.handle) return;
    try {
      const info = this._partInfo[part.id] || {};
      const st = visualState(this._data, part, v.spec, this._resp.parts[part.id] || {}, info.status || 'idle', { validSteps: info.validSteps || 0 });
      // Answer-leak rule (CONTRACTS, WS C note): visuals draw what they are
      // given, so the expected answer is withheld until the part is solved
      // or revealed. Sequence terms are already in the stem, so they stay.
      const revealed = this._isRevealed || info.status === 'correct';
      if (!revealed && v.spec.kind !== 'sequence') st.expected = {};
      v.handle.update(st);
    } catch (err) {
      ErrorReporter.reportError(err, { component: 'math-workspace@1', visual: v.spec?.kind });
    }
  }

  /** Assess: no visual until reveal. Pascal shows nCr itself, so it waits
   *  until the part is correct or revealed. */
  _visualSpec(part) {
    const spec = visualFor(this._data, part);
    if (!spec) return null;
    if (this.mode === 'assess' && !this._isRevealed) return null;
    if (spec.kind === 'pascal' && !this._isRevealed && this._partInfo[part.id]?.status !== 'correct') return null;
    return spec;
  }

  _mountVisuals() {
    for (const part of this._data?.parts || []) {
      const spec = this._visualSpec(part);
      if (!spec || this._visuals[part.id]) continue;
      const host = this.shadowRoot?.getElementById(`vis-${part.id}`);
      if (!host) continue;
      this._visuals[part.id] = { spec, handle: null };
      import(`./visuals/${spec.kind}.js`).then((m) => {
        if (!this.isConnected) return;
        const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
        this._visuals[part.id].handle = m.mount(host, spec.params || {}, { reducedMotion, look: this.look });
        this._updateVisual(part);
      }).catch((err) => {
        this._visuals[part.id].failed = true;
        host.innerHTML = '';
        const d = document.createElement('div');
        d.className = 'visual-fail';
        d.textContent = 'The picture for this part could not load.';
        host.appendChild(d);
        ErrorReporter.reportError(err, { component: 'math-workspace@1', visual: spec.kind });
      });
    }
  }

  /* ---------------------------------------------------------- render */

  _shapeEl(part) {
    let el = this._shapeEls[part.id];
    if (!el) {
      if (this._shapeFailed[part.shape] || !customElements.get(`mw-shape-${part.shape}`)) return null;
      el = document.createElement(`mw-shape-${part.shape}`);
      el.dataset.part = part.id;
      this._shapeEls[part.id] = el;
      el.item = this._data;
      el.part = part;
      el.bridge = this._bridgeFor(part);
      const saved = this._resp.parts[part.id];
      if (saved) el.setPartResponse?.(saved);
    }
    el.mode = this.mode;
    el.coached = this._coached;
    return el;
  }

  updated(changed) {
    super.updated?.(changed);
    if (this._pendingState && !this._holdForMath) {
      const s = this._pendingState;
      this._pendingState = null;
      for (const p of this._data?.parts || []) {
        const el = this._shapeEls[p.id];
        if (el && s.parts?.[p.id]) el.setPartResponse?.(s.parts[p.id]);
        // A part that was finished before the resume is still finished (not in assess: no verdicts).
        if (el && this.mode !== 'assess' && !this._partInfo[p.id]?.done && s.parts?.[p.id] && el.partDone) {
          const missed = !!el.partMissed; // P-108: a bug-hunt ended on a wrong tap stays a miss after resume
          this._partInfo[p.id] = { ...(this._partInfo[p.id] || {}), done: true, status: missed ? 'wrong' : 'correct', stars: missed ? 0 : (el._stars || 1), ...(missed ? { missed: true } : {}) };
        }
      }
    }
    if (this._ready) this._mountVisuals();
    this._mountFigure();
    this._syncChoices();
    if (this._revealKeypad) {
      // The keypad appears under the part: bring it (and so the field above
      // it) clear of the lesson's sticky action bar.
      this._revealKeypad = null;
      const kp = this.shadowRoot?.querySelector('.keypad');
      const field = this._focusField;
      if (kp && field) {
        requestAnimationFrame(() => {
          try {
            // The keypad is docked above the footer, so the field being typed
            // in must sit above the keypad: scroll just enough, and never
            // past the top under the app bar.
            const r = field.getBoundingClientRect();
            const chrome = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--lesson-chrome-bottom')) || 0;
            const limit = window.innerHeight - chrome - kp.offsetHeight - 20;
            if (r.bottom > limit) window.scrollBy({ top: Math.min(r.bottom - limit, r.top - 110) });
            else if (r.top < 96) window.scrollBy({ top: r.top - 110 });
          } catch { /* ignore */ }
        });
      }
    }
    // The docked keypad's height, so notes scroll clear of it (--mw-dock is
    // read by the shapes' scroll-margin, through the shadow boundary).
    const kp = this.shadowRoot?.querySelector('.keypad');
    const dock = kp ? kp.offsetHeight + 12 : 0;
    if (dock !== this._dockH) { this._dockH = dock; this.style.setProperty('--mw-dock', `${dock}px`); }
    if (this._bumpXp) {
      this._bumpXp = false;
      const x = this.shadowRoot?.querySelector('.xp');
      if (x) { x.classList.remove('bump'); void x.offsetWidth; x.classList.add('bump'); }
    }
  }

  render() {
    const d = this._data;
    if (!d) return html``;
    const stem = loc(d.stem);
    if (this._ctx?.previewOnly) {
      return html`<div class="stem">${stem ? html`<markdown-renderer .content=${stem}></markdown-renderer>` : ''}</div>`;
    }
    const tone = TOPIC_TONE[d.topic] || 'var(--primary-color)';
    const parts = Array.isArray(d.parts) ? d.parts : [];
    // The figure goes beside the board on a wide screen, unless a part has its
    // own visual (that one already sits beside its board).
    const split = !!d.diagram && !parts.some((p) => this._visualSpec(p));
    const work = html`
        ${this._turnTpl()}
        ${this._planTpl()}
        ${this._estimateTpl()}
        ${parts.map((p, i) => this._part(p, i, parts.length))}
        ${this._selfCheckTpl()}
        ${this._stakeTpl()}
        ${this._checking ? html`<div class="mw-checking" role="status">Checking...</div>` : nothing}
        ${this._resultTpl()}`;
    return html`
      <div class="ws" style="--mw-topic:${tone}">
        ${this._hud()}
        ${this._peekCard ? this._cardPeek() : nothing}
        ${stem ? html`<div class="stem"><markdown-renderer .content=${stem}></markdown-renderer></div>` : nothing}
        ${split ? html`
          <div class="fig-split">
            ${renderDiagramCard({ hostId: 'q-diagram-host' })}
            <div class="fig-work">${work}</div>
          </div>` : html`${d.diagram ? renderDiagramCard({ hostId: 'q-diagram-host' }) : nothing}${work}`}
      </div>`;
  }

  _hud() {
    const d = this._data;
    const sober = this.mode === 'assess';
    const cards = d.cards || [];
    return html`
      <div class="hud">
        ${d.topic ? html`<span class="topic"><i></i>${TOPIC_LABEL[d.topic] || d.topic}</span>` : nothing}
        <span class="spacer"></span>
        ${!sober && this.gamified && this._combo >= 2 ? html`<span class="combo" aria-live="polite">${icFlame}${this._combo} in a row</span>` : nothing}
        ${!sober && cards.length ? html`
          <span class="tray" aria-label="Formula cards">
            ${cards.map((c) => {
              const on = this._cards.has(c.id);
              return html`<button class="tcard ${on ? 'on' : ''}" data-card="${c.id}"
                title="${on ? loc(c.label) : 'Locked formula card'}" aria-label="${on ? `Formula card: ${loc(c.label)}` : 'Locked formula card'}"
                @click=${() => { if (on) { this._peekCard = this._peekCard === c.id ? null : c.id; this.requestUpdate(); } }}>${on ? icCard : icLock}</button>`;
            })}
          </span>` : nothing}
        ${!sober && this.gamified ? html`<span class="xp" aria-label="${this._xp} XP">${icStar}${this._xp} XP</span>` : nothing}
      </div>`;
  }

  _cardPeek() {
    const c = (this._data.cards || []).find((x) => x.id === this._peekCard);
    if (!c) return nothing;
    if (this._peekKey !== c.id) {
      this._peekKey = c.id;
      this._peekEl = document.createElement('math-span');
      this._peekEl.textContent = c.latex || '';
    }
    return html`<div class="card-peek slide-in">${icCard}<strong>${loc(c.label)}</strong>${c.latex ? this._peekEl : nothing}</div>`;
  }

  _part(p, i, n) {
    const el = this._ready && !this._holdForMath ? this._shapeEl(p) : null;
    const spec = this._visualSpec(p);
    const info = this._partInfo[p.id] || {};
    const label = loc(p.label);
    const showHead = n > 1 || label;
    const failed = this._shapeFailed[p.shape];
    const sp = this._ready ? this._stepPlanFor(p) : null;
    const waits = !!sp && sp.fade === 'full' && !sp.result && !this._isRevealed;
    return html`
      <section class="part" data-part="${p.id}">
        ${showHead ? html`
          <header class="part-head">
            ${n > 1 ? html`<span class="part-num">${i + 1}</span>` : nothing}
            ${label ? html`<span class="part-label">${rich(p.label, `pl-${p.id}`, this)}</span>` : nothing}
            <span class="spacer"></span>
            ${info.done && !info.missed && this.mode !== 'assess' && this.gamified ? html`<span class="part-stars" aria-label="${info.stars} of 3 stars">${[1, 2, 3].map((k) => html`<span class="${k <= info.stars ? 'on' : ''}">${icStar}</span>`)}</span>` : nothing}
          </header>` : nothing}
        ${this._stepPlanTpl(p, sp)}
        ${waits ? nothing : html`${this._completeTpl(p)}
        <div class="part-body ${spec ? 'with-visual' : ''} ${p.shape === 'two-sided' ? 'wide' : ''}">
          <div class="shape-host">
            ${failed ? html`<div class="shape-error">This part could not load. (${failed})</div>`
              : el || html`<div class="skeleton">Setting up the board...</div>`}
            ${this._focusPart === p.id && !this._isRevealed ? (this._keysHidden ? this._keysChip() : this._keypad()) : nothing}
            ${this._lieTpl(p)}
          </div>
          ${spec ? html`<div class="visual-card"><div class="visual-host" id="vis-${p.id}"></div></div>` : nothing}
        </div>`}
      </section>`;
  }

  _keyFace(tex) {
    this._keyFaces = this._keyFaces || new Map();
    if (!this._keyFaces.has(tex)) {
      const el = document.createElement('math-span');
      el.textContent = tex;
      this._keyFaces.set(tex, el);
    }
    return this._keyFaces.get(tex);
  }

  _keypad() {
    const { topic, common } = keysFor(this._data.topic);
    const face = (k) => (k.icon ? KEY_ICONS[k.icon] : k.tex ? this._keyFace(k.tex) : k.face);
    const key = (k) => html`<button class="key ${k.tone} ${k.icon ? 'ico' : ''}" title="${k.title}" aria-label="${k.title}"
      @pointerdown=${(e) => e.preventDefault()}
      @click=${() => insertInto(this._focusField, k.insert)}>${face(k)}</button>`;
    const nav = common.filter((k) => k.tone === 'nav');
    return html`
      <div class="keypad" role="group" aria-label="Maths keys">
        <div class="keypad-head">
          <span class="keypad-title">Maths keys</span>
          <span class="navkeys">${nav.map(key)}</span>
          <span class="spacer"></span>
          <button class="key nav full" title="Full keyboard" aria-label="Show or hide the full maths keyboard"
            @pointerdown=${(e) => e.preventDefault()}
            @click=${() => this._toggleFullKeyboard()}>${icKeys}<span>More keys</span></button>
          <button class="kp-close" title="Close the keys (Esc)" aria-label="Close the maths keys"
            @pointerdown=${(e) => e.preventDefault()}
            @click=${() => this._hideKeys()}>${icClose}</button>
        </div>
        <div class="keyrow">${topic.map(key)}</div>
        <div class="keyrow">${common.filter((k) => k.tone !== 'nav').map(key)}</div>
      </div>`;
  }

  _toggleFullKeyboard() {
    try {
      const vk = window.mathVirtualKeyboard;
      this._watchVk();
      if (vk?.visible) { vk.hide(); return; }
      this._focusField?.focus?.();
      vk?.show();
    } catch { /* ignore */ }
  }

  /** Follow MathLive's full keyboard: it is fixed over the bottom of the
   *  screen, so the field being typed in has to move up out from under it. */
  _watchVk() {
    const vk = window.mathVirtualKeyboard;
    if (!vk || this._onVk) return;
    themeFullKeyboard();
    this._onVk = () => {
      const h = vk.visible ? Math.round(vk.boundingRect?.height || 0) : 0;
      if (h === this._vkH) return;
      this._vkH = h;
      this.style.setProperty('--mw-vk', `${h + 24}px`);
      this.toggleAttribute('vk', h > 0);
      if (h) requestAnimationFrame(() => requestAnimationFrame(() => this._liftAboveVk()));
    };
    vk.addEventListener('geometrychange', this._onVk);
    this._onVk();
  }

  _liftAboveVk() {
    const vk = window.mathVirtualKeyboard;
    const f = this._focusField;
    if (!vk?.visible || !f?.isConnected) return;
    const top = vk.boundingRect?.top || (window.innerHeight - this._vkH);
    const r = f.getBoundingClientRect();
    const limit = top - 20;
    if (r.bottom > limit) window.scrollBy({ top: Math.min(r.bottom - limit, r.top - 110), behavior: 'smooth' });
  }

  _keysChip() {
    return html`<div class="keys-off"><button class="chip sm" @pointerdown=${(e) => e.preventDefault()} @click=${() => this._showKeys()}>${icKeys}<span>Show maths keys</span></button></div>`;
  }

  /* ------------------------------------------- plan, estimate, self-check */

  _thinkingOn() { return this.mode !== 'assess' && !this._ctx?.previewOnly && !this._isRevealed; }
  _thinkingShown() { return this.mode !== 'assess' && !this._ctx?.previewOnly; }

  /** M1: which tool fits? The belt fades on evidence (core/metacog/toolBelt.js); a tool in hand is not asked. */
  _planTpl() {
    const pl = this._data?.plan;
    if (!pl || !this._thinkingShown() || !customElements.get('tool-belt')) return nothing;
    // One planning move per item: a step plan replaces the tool belt (P-085).
    if ((this._data.parts || []).some((p) => planOf(p))) return nothing;
    const tools = beltRows(pl.tools || [], this._events.plan, pl.beltId ?? this._data.id ?? null);
    const need = tools.find((t) => t.id === pl.need);
    const picked = this._resp.plan ?? null;
    if (!picked && need?.inHand && !this._isRevealed) return nothing;
    return html`<tool-belt mode="pick" .tools=${tools} .picked=${picked} .revealRight=${picked ? pl.need : null}
      .label=${loc(pl.ask) || 'Which tool fits this problem?'} ?disabled=${!!picked}
      @tool-picked=${(e) => this._onPlan(e.detail)}></tool-belt>`;
  }

  _onPlan(d) {
    const pl = this._data?.plan;
    if (!pl || this._resp.plan) return;
    this._resp.plan = d.id;
    const data = pickData(pl.beltId ?? this._data.id ?? null, pl.need, d.id, d.level);
    this._events.plan = [...this._events.plan, { kind: 'plan', at: new Date().toISOString(), data }];
    this._calib('plan', data);
    this._emit('math:plan', null, { picked: d.id, right: data.right, prompted: data.prompted });
    EventBus.emit('interaction:question', { questionId: this._data?.id, state: this.getState() });
    this.requestUpdate();
  }

  /** M2: estimate before the sums (sign, size band or range). */
  _estimateTpl() {
    const est = this._data?.estimate;
    if (!est || !this._thinkingShown() || !customElements.get('mw-estimate')) return nothing;
    return html`<mw-estimate .est=${est} .picked=${this._resp.estimate ?? null} .outcome=${this._estOutcome}
      @estimate=${(e) => this._onEstimate(e.detail.pick)}></mw-estimate>`;
  }

  _onEstimate(pick) {
    if (this._resp.estimate != null) return;
    this._resp.estimate = pick;
    this._emit('math:estimate', null, { kind: this._data.estimate.kind });
    EventBus.emit('interaction:question', { questionId: this._data?.id, state: this.getState() });
    this.requestUpdate();
  }

  /** M4: is the prompted self-check due? (fades from the learner's own history, returns after unchecked slips) */
  _scAsk() {
    const d = this._data;
    if (!d?.selfCheck || !this._thinkingOn()) return false;
    return selfCheckState(this._events['math-move'], d.topic ?? null).prompt;
  }

  _selfCheckTpl() {
    const d = this._data;
    if (!d?.selfCheck || !this._thinkingOn() || !customElements.get('mw-self-check')) return nothing;
    const parts = d.parts || [];
    if (!parts.length || !parts.every((p) => this._partInfo[p.id]?.done)) return nothing;
    if (this._scDone) return nothing;
    const prompted = this._scAsk();
    return html`<mw-self-check .cfg=${d.selfCheck} .prompted=${prompted}
      @checked=${(e) => this._onChecked(e.detail)} @skip=${(e) => this._onCheckSkip(e.detail)}></mw-self-check>`;
  }

  _onChecked(d) {
    this._scDone = true;
    this._resp.selfCheck = { method: d.method, ok: d.ok };
    const row = { move: 'self-check', method: d.method, ok: d.ok, caught: d.ok === false, prompted: !!d.prompted, topic: this._data.topic ?? null };
    this._events['math-move'] = [...this._events['math-move'], { kind: 'math-move', at: new Date().toISOString(), data: row }];
    this._calib('math-move', row);
    this._emit('math:self-check', null, { method: d.method, caught: d.ok === false, prompted: !!d.prompted });
    EventBus.emit('interaction:question', { questionId: this._data?.id, state: this.getState() });
    this.requestUpdate();
    this._maybeAutoCheck();
  }

  _onCheckSkip() { this._scDone = true; this.requestUpdate(); this._maybeAutoCheck(); }

  /** M3: the stake chip. Asked on the final answer, before Check (sober in assess: a calibration, not help). */
  _stakeTpl() {
    const d = this._data;
    if (!d?.confidence || this._ctx?.previewOnly || !customElements.get('stake-chip')) return nothing;
    const parts = d.parts || [];
    const solved = parts.length && parts.every((p) => this._partInfo[p.id]?.done);
    const label = solved && !this._resp.confidence && !this._isRevealed ? 'You reached the goal. How sure are you?' : 'How sure are you about your answer?';
    return html`<stake-chip compact .label=${label} .value=${this._resp.confidence ?? null} ?disabled=${this._isRevealed}
      @stake-chosen=${(e) => this._onStake(e.detail.level)}></stake-chip>`;
  }

  _onStake(level) {
    if (this._isRevealed) return;
    this._resp.confidence = level;
    EventBus.emit('interaction:question', { questionId: this._data?.id, state: this.getState() });
    this.requestUpdate();
    this._maybeAutoCheck();
  }

  /** Predict, then turn the knob (maths spec 4.2). Practice and coach only. */
  _turnTpl() {
    const d = this._data;
    if (d?.turn?.grid) return this._gridTpl();
    if (!d?.turn || !d.instance || this.mode === 'assess' || !customElements.get('mw-turn')) return nothing;
    return html`<mw-turn .item=${d} .look=${this.look}
      @turn-predict=${(e) => this._emit('math:knob', null, { param: d.turn.param, predicted: e.detail.id })}
      @turn-done=${(e) => this._onTurnDone(e.detail)}></mw-turn>`;
  }

  /**
   * turn.grid (P-085): a what-if grid in place of the knob. Levers set params by expressions
   * in the old params; outputs read derives (or params). Truth is worked out here, once per
   * instance. grid.numbers: [param names] shows those values before / after.
   */
  _gridTpl() {
    const d = this._data;
    if (!d.instance || this.mode === 'assess' || !customElements.get('what-if-grid')) return nothing;
    if (this._gridFor !== d.instance) {
      this._gridFor = d.instance;
      this._gridTruths = {};
      try {
        const g = normGrid(d.turn.grid);
        const { values, derive } = d.instance;
        const pr = exprTruth(values, derive);
        const t = truthsFor(g, pr);
        const nums = Array.isArray(d.turn.grid.numbers) ? d.turn.grid.numbers : [];
        for (const l of g.levers) {
          const after = t[l.id]?.params;
          if (after && nums.length) t[l.id].strip = nums.map((n) => ({ name: n, before: fmtNum(values[n]), after: fmtNum(after[n]) }));
        }
        this._gridTruths = t;
      } catch (err) { ErrorReporter.reportError(err, { component: 'math-workspace@1', phase: 'turn-grid' }); }
    }
    const stake = d.turn.confidence !== false && d.turn.grid.confidence !== false;
    return html`<what-if-grid .grid=${d.turn.grid} .truths=${this._gridTruths} host="maths" ?noStake=${!stake}
      @whatif-done=${(e) => this._onGridDone(e.detail)}></what-if-grid>`;
  }

  /** One grid round: a 'whatif' row per output, and a stake row (right = every output right). */
  _onGridDone(det) {
    const d = this._data;
    const g = normGrid(d.turn.grid);
    const lever = g.levers.find((l) => l.id === det.leverId);
    this._emit('math:whatif', null, { leverId: det.leverId, score: det.judged.score });
    const ctx = this._ctx;
    if (!ctx?.logCalibration || ctx.previewOnly) return;
    for (const r of calibrationRows(g, lever, det.judged, { host: 'maths', itemId: d.id ?? null, gridId: g.id ?? d.id ?? null, stake: det.stake ?? null })) {
      try { ctx.logCalibration(r.kind, { ref: d.id ?? null, data: { ...r.data, mode: this.mode } }); } catch { /* logging never breaks the item */ }
    }
    if (det.stake && ctx.profileId) {
      import('../../../../core/metacog/thinkingLog.js').then((m) => m.logStake(
        ctx.profileId, det.stake, det.judged.score === 1,
        { questionId: d.id ?? null, questionKey: ctx.questionKey ?? null },
        { bundleId: ctx.bundleId, lessonId: ctx.lessonId, record: ctx.logCalibration },
      )).catch(() => {});
    }
  }

  /** The turn's outcome: a calibration row, and a stake row so a confident miss becomes a Surprise. */
  _onTurnDone(d) {
    this._emit('math:knob', null, { param: this._data.turn.param, predicted: d.predicted, correct: d.correct, done: true });
    this._calib('math-move', { move: 'predict-turn', param: this._data.turn.param, predicted: d.predicted, right: d.right, correct: d.correct, confidence: d.confidence ?? null, mode: this.mode });
    const ctx = this._ctx;
    if (d.confidence && ctx?.logCalibration && ctx.profileId && !ctx.previewOnly) {
      import('../../../../core/metacog/thinkingLog.js').then((m) => m.logStake(
        ctx.profileId, d.confidence, !!d.correct,
        { questionId: this._data?.id ?? null, questionKey: ctx.questionKey ?? null },
        { bundleId: ctx.bundleId, lessonId: ctx.lessonId, record: ctx.logCalibration },
      )).catch(() => {});
    }
  }

  /** The lie detector (maths spec 4.3), practice and coach only, behind a chip. */
  _lieTpl(p) {
    if (!p.scrubber || p.shape !== 'step-chain' || this.mode === 'assess' || !customElements.get('mw-lie-detector')) return nothing;
    const typed = (this._resp.parts?.[p.id]?.lines || []).filter((l) => l && l.trim());
    if (!typed.length) return nothing;
    const sc = typeof p.scrubber === 'object' ? p.scrubber : {};
    const [min, max] = Array.isArray(sc.range) && sc.range.length === 2 ? sc.range : [-6, 6];
    const name = scrubVar(this._data, p, guessVars([p.start])[0]);
    const open = !!this._scrubOpen[p.id];
    const at = this._scrub[p.id] ?? Math.max(min, Math.min(max, sc.at ?? 0));
    return html`
      <div class="lie">
        <button class="chip sm" aria-expanded="${open ? 'true' : 'false'}"
          @click=${() => { this._scrubOpen[p.id] = !open; if (!open) this._emit('math:lie-detector', p.id, { open: true }); this.requestUpdate(); }}>
          <span>${open ? 'Hide the lie detector' : 'Test my lines with the lie detector'}</span></button>
        ${open ? html`<mw-lie-detector .lines=${[p.start, ...givenLines(p), ...typed]} .name=${name} .min=${min} .max=${max}
          .step=${sc.step ?? 0.5} .value=${at}
          @scrub=${(e) => { this._scrub[p.id] = e.detail.x; }}></mw-lie-detector>` : nothing}
      </div>`;
  }

  _findErrorTpl(p) {
    const fe = this._fe?.[p.id];
    if (!fe || !customElements.get('mw-find-error')) return nothing;
    return html`<mw-find-error .lines=${fe.lines} .bad=${fe.bad} .picked=${fe.picked}
      @locate=${(e) => this._onLocate(p.id, e.detail)}></mw-find-error>`;
  }

  _resultTpl() {
    const r = this._isRevealed ? this._result : null;
    if (!r) return nothing;
    return html`
      <div class="result">
        ${(this._data.parts || []).map((p) => this._findErrorTpl(p))}
        <feedback-banner .type=${r.isCorrect ? 'correct' : (r.score > 0 ? 'partial' : 'incorrect')} .message=${r.feedback || ''}></feedback-banner>
        <question-explanation .explanation=${promoteLongMath(this._data.explanation)} .explanationSlide=${this._data.explanationSlide}
          .bundleId=${this._ctx?.bundleId} ?revealed=${true}></question-explanation>
      </div>`;
  }
}

/**
 * MathLive's full keyboard lives in document.body, outside every shadow root,
 * and is styled only through its own --keyboard-* and --keycap-* variables.
 * Point them at the theme tokens (once per page) so it matches the keypad
 * instead of arriving as a grey slab. Token references only (invariant 9).
 */
function themeFullKeyboard() {
  if (document.getElementById('mw-vk-theme')) return;
  const st = document.createElement('style');
  st.id = 'mw-vk-theme';
  st.textContent = `
    .ML__keyboard {
      --keyboard-background: var(--bg-sunken);
      --keyboard-border: var(--border-color);
      --keyboard-horizontal-rule: 1px solid var(--border-color);
      --keyboard-accent-color: var(--primary-color);
      --keyboard-toolbar-text: var(--text-muted);
      --keyboard-toolbar-background: transparent;
      --keyboard-toolbar-background-hover: var(--bg-surface);
      --keyboard-toolbar-background-selected: var(--bg-surface);
      --keycap-background: var(--bg-surface);
      --keycap-background-hover: color-mix(in srgb, var(--primary-color) 12%, var(--bg-surface));
      --keycap-background-active: var(--primary-color);
      --keycap-background-pressed: var(--primary-color);
      --keycap-text: var(--text-main);
      --keycap-text-active: var(--on-primary);
      --keycap-text-pressed: var(--on-primary);
      --keycap-text-hover: var(--text-main);
      --keycap-border: var(--border-color);
      --keycap-border-bottom: var(--border-color);
      --keycap-secondary-background: color-mix(in srgb, var(--primary-color) 18%, var(--bg-surface));
      --keycap-secondary-background-hover: color-mix(in srgb, var(--primary-color) 28%, var(--bg-surface));
      --keycap-secondary-text: var(--text-main);
      --keycap-secondary-border: var(--border-color);
      --keycap-secondary-border-bottom: var(--border-color);
      --keycap-primary-background: var(--primary-color);
      --keycap-primary-background-hover: var(--primary-hover);
      --keycap-primary-text: var(--on-primary);
      --keycap-shift-color: var(--primary-color);
    }
    .ML__keyboard .MLK__backdrop { border-top: 2px solid var(--border-color); box-shadow: var(--shadow-lg); }
    .ML__keyboard .MLK__keycap { border-radius: 10px; border-bottom-width: 3px; }
  `;
  document.head.appendChild(st);
}

customElements.define('math-workspace-v1', MathWorkspacePlugin);
