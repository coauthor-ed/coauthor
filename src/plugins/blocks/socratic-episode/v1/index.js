/**
 * <socratic-episode-v1> — Composite Socratic teaching-episode block plugin (v0.3).
 *
 * - Pure logic lives in `core/metacog/socraticEpisode.js`.
 * - Companion scene mounts via `core/components/episodeSimHost.js` (never `mountQuestionSimulation`).
 * - Persists compact snapshots to `sessionSnapshots` and idempotent events to `calibrationEvents`.
 * - NEVER emits `question:graded`.
 */

import { LitElement, html, css, nothing } from 'lit';
import { LookMixin } from '../../../../core/mixins/LookMixin.js';
import { ContentLoader } from '../../../../core/ContentLoader.js';
import { CourseSourceManager } from '../../../../core/CourseSourceManager.js';
import { ProgressStore } from '../../../../core/ProgressStore.js';
import { IdeaService } from '../../../../core/IdeaService.js';
import { A11yAnnouncer } from '../../../../core/A11yAnnouncer.js';
import { ErrorReporter } from '../../../../core/ErrorReporter.js';
import { speakable } from '../../../../core/speakable.js';
import { parseNumericInput } from '../../../../core/math/numericAnswer.js';
import {
  computeGraphHash,
  extractSceneMeta,
  restoreSnapshot,
  reduceEpisode,
  areObservationsMet,
  getRequiredObservations,
} from '../../../../core/metacog/socraticEpisode.js';
import {
  mountEpisodeSimulation,
  destroyEpisodeSimulation,
  applyEpisodeSceneState,
  observationTextFor,
  renderEpisodeControls,
  episodeSimHostStyles,
  companionSimStyles,
  setupSimFitStyles,
} from '../../../../core/components/episodeSimHost.js';
import { btn3dStyles, choiceSurfaceStyles } from '../../../../ui/sharedStyles.js';
import '../../../../ui/components/MarkdownRenderer.js';
import '../../../../core/components/thinking/StakeChip.js';

const STAKE_TO_WORD = { 1: 'low', 2: 'medium', 3: 'high' };
const WORD_TO_STAKE = { low: 1, medium: 2, high: 3 };

function locText(v, lang = 'en') {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object') return typeof v[lang] === 'string' ? v[lang] : (typeof v.en === 'string' ? v.en : '');
  return '';
}

function deterministicShuffle(items, seedStr, { avoidIdentity = true } = {}) {
  const arr = items.map((it) => it.id);
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const nextRand = () => {
    h = (h + 0x6d2b79f5) >>> 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  // For `order` nodes, avoid starting identically equal to the authored order.
  if (avoidIdentity && arr.length >= 2 && arr.every((id, idx) => id === items[idx].id)) {
    [arr[0], arr[1]] = [arr[1], arr[0]];
  }
  return arr;
}

export class SocraticEpisodeBlock extends LookMixin(LitElement) {
  static LOOK_RENDERERS = true;

  static schema = {
    $id: 'socratic-episode@1',
    type: 'object',
    required: ['id', 'type', 'episodeRef', 'authoring'],
    properties: {
      id: { type: 'string' },
      type: { const: 'socratic-episode@1' },
      episodeRef: { type: 'string' },
      simulation: { type: 'object' },
      authoring: { type: 'object' },
    },
  };

  static properties = {
    _loading: { state: true },
    _error: { state: true },
    _graph: { state: true },
    _state: { state: true },
    _promptText: { state: true },
    _draftChoice: { state: true },
    _draftMulti: { state: true },
    _draftOrder: { state: true },
    _draftNumeric: { state: true },
    _draftUnit: { state: true },
    _draftStake: { state: true },
    _numericErr: { state: true },
    _obsHintPulse: { state: true },
    _lastObsText: { state: true },
    _simFailed: { state: true },
    _confirmedOrder: { state: true },
    _transitionAck: { state: true },
    _justMovedOrderId: { state: true },
    focusMode: { type: Boolean, reflect: true, attribute: 'focus-mode' },
  };

  static styles = [
    btn3dStyles,
    choiceSurfaceStyles,
    companionSimStyles,
    setupSimFitStyles,
    episodeSimHostStyles,
    css`
      :host {
        display: block;
        width: 100%;
        box-sizing: border-box;
        color: var(--text-main);
        font-family: var(--font-family);
        font-size: 1rem;
        line-height: 1.5;
      }
      .ep-shell {
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        max-width: 820px;
        margin: 0 auto;
        padding: var(--space-3);
        background: var(--bg-panel);
        border-radius: var(--radius-lg);
        border: var(--rule-w) solid var(--border-color);
        box-sizing: border-box;
      }
      .ep-shell.has-sim {
        max-width: 1120px;
      }
      .ep-body {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        grid-template-areas:
          "prompt"
          "sim"
          "interact";
        gap: var(--space-3);
        align-items: start;
      }
      .ep-prompt-area {
        grid-area: prompt;
        min-width: 0;
      }
      .ep-interact-area {
        grid-area: interact;
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
        min-width: 0;
      }
      .ep-sim-area {
        grid-area: sim;
        min-width: 0;
      }
      .ep-sim-area[hidden] {
        display: none;
      }
      @media (min-width: 960px) {
        .ep-body.has-sim {
          grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
          grid-template-rows: auto 1fr;
          grid-template-areas:
            "prompt sim"
            "interact sim";
          gap: var(--space-3) var(--space-4);
        }
        .ep-body.has-sim .ep-sim-area {
          position: sticky;
          top: var(--space-3);
        }
      }
      :host([data-look="plain"]) .ep-shell {
        background: var(--bg-surface);
        border-radius: var(--radius-sm);
        box-shadow: none;
      }
      .ep-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: var(--space-2);
        padding-bottom: var(--space-2);
        border-bottom: 1px solid var(--border-color);
      }
      .ep-title {
        margin: 0;
        font-size: 0.92rem;
        font-weight: var(--fw-strong);
        color: var(--text-soft);
        text-transform: uppercase;
        letter-spacing: 0.04em;
      }
      .ep-step-pill {
        font-size: 0.88rem;
        font-weight: var(--fw-strong);
        color: var(--text-muted);
        padding: 4px 10px;
        border-radius: var(--radius-sm);
        background: var(--bg-surface);
        border: 1px solid var(--border-color);
      }
      .ep-review-banner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: var(--space-2);
        padding: var(--space-2) var(--space-3);
        border-radius: var(--radius-md);
        background: var(--bg-surface);
        border: var(--rule-w) dashed var(--primary-color);
        color: var(--text-main);
        font-size: 0.92rem;
      }
      .ep-prompt {
        font-size: 1rem;
        line-height: 1.55;
        color: var(--text-main);
      }
      .ep-prompt markdown-renderer {
        display: block;
      }
      .ep-prompt-area > :last-child {
        margin-bottom: 0;
      }
      .ep-options {
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }
      .ep-choice-btn {
        width: 100%;
        min-height: 44px;
        text-align: left;
        font-size: 0.96rem;
        line-height: 1.4;
      }
      .ep-choice-btn.neutral-opt {
        border-style: dashed;
        background: var(--bg-base);
        color: var(--text-soft);
      }
      .ep-choice-btn.neutral-opt.selected {
        border-style: solid;
        border-color: var(--primary-color);
        background: var(--primary-light);
        color: var(--text-main);
      }
      .ep-choice-badge {
        flex: none;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        border: var(--rule-w) solid var(--border-color);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 0.88rem;
        font-weight: var(--fw-heavy);
        color: var(--text-soft);
        background: var(--bg-panel);
      }
      .ep-choice-btn.selected .ep-choice-badge {
        border-color: var(--primary-color);
        background: var(--primary-color);
        color: var(--on-primary);
      }
      .ep-choice-label {
        flex: 1 1 auto;
        min-width: 0;
      }
      .ep-order-list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
      }
      .ep-order-row {
        position: relative;
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: 10px 12px;
        border: var(--rule-w) solid var(--border-color);
        border-radius: var(--radius-md);
        background: var(--bg-surface);
        min-height: 48px;
        transition: background-color 220ms ease, border-color 220ms ease, box-shadow 220ms ease;
      }
      .ep-order-row.is-just-moved {
        border-color: var(--primary-color);
        background: var(--primary-light);
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary-color) 18%, transparent);
        z-index: 2;
      }
      .ep-order-row.is-just-moved .ep-order-idx {
        background: var(--primary-color);
        color: var(--on-primary);
      }
      @media (prefers-reduced-motion: reduce) {
        .ep-order-row { transition: none; }
      }
      .ep-order-row.is-confirmed {
        border-color: var(--success-text);
        background: var(--success-bg);
      }
      .ep-order-idx {
        flex: none;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        background: var(--primary-light);
        color: var(--primary-color);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-weight: var(--fw-heavy);
        font-size: 0.9rem;
      }
      .ep-order-row.is-confirmed .ep-order-idx {
        background: var(--success-text);
        color: var(--bg-panel);
      }
      .ep-order-check {
        flex: none;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        background: var(--success-text);
        color: var(--bg-panel);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-weight: var(--fw-heavy);
        font-size: 0.95rem;
      }
      .ep-order-text {
        flex: 1 1 auto;
        min-width: 0;
        font-size: 0.95rem;
        line-height: 1.4;
      }
      .ep-order-controls {
        flex: none;
        display: inline-flex;
        gap: 6px;
      }
      .ep-icon-btn {
        min-width: 44px;
        min-height: 44px;
        padding: 6px;
        border-radius: var(--radius-sm);
        border: var(--rule-w) solid var(--border-color);
        background: var(--bg-panel);
        color: var(--text-main);
        font-family: inherit;
        font-size: 1rem;
        font-weight: var(--fw-heavy);
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .ep-icon-btn:disabled { opacity: 0.4; cursor: not-allowed; }
      .ep-icon-btn:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
      .ep-numeric-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2);
      }
      .ep-numeric-input {
        min-height: 44px;
        min-width: 140px;
        padding: 8px 14px;
        border-radius: var(--radius-md);
        border: var(--rule-w-bold) solid var(--border-color);
        background: var(--bg-surface);
        color: var(--text-main);
        font-family: inherit;
        font-size: 1rem;
        font-weight: var(--fw-strong);
      }
      .ep-numeric-input:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
      .ep-unit-btn {
        min-height: 44px;
        min-width: 44px;
        padding: 8px 14px;
        border-radius: var(--radius-sm);
        border: var(--rule-w) solid var(--border-color);
        background: var(--bg-surface);
        color: var(--text-main);
        font-family: inherit;
        font-size: 0.95rem;
        font-weight: var(--fw-strong);
        cursor: pointer;
      }
      .ep-unit-btn[aria-pressed="true"] {
        border-color: var(--primary-color);
        background: var(--primary-color);
        color: var(--on-primary);
      }
      .ep-inline-note {
        padding: var(--space-2) var(--space-3);
        border-radius: var(--radius-md);
        background: var(--bg-surface);
        border-left: 4px solid var(--primary-color);
        color: var(--text-main);
        font-size: 0.95rem;
      }
      .ep-ack-banner {
        display: flex;
        align-items: flex-start;
        gap: var(--space-2);
        padding: var(--space-2) var(--space-3);
        border-radius: var(--radius-md);
        font-size: 0.94rem;
        line-height: 1.45;
        font-weight: var(--fw-strong);
      }
      .ep-ack-banner.is-correct {
        background: var(--success-bg);
        color: var(--success-text);
        border: var(--rule-w) solid var(--success-text);
      }
      .ep-ack-banner.is-note {
        background: var(--bg-surface);
        color: var(--text-main);
        border: var(--rule-w) solid var(--border-color);
        border-left: 4px solid var(--primary-color);
      }
      .ep-ack-icon {
        flex: none;
        font-weight: var(--fw-heavy);
        line-height: 1.4;
      }
      .ep-ack-text {
        flex: 1 1 auto;
        min-width: 0;
      }
      .ep-prompt-area .ep-ack-banner {
        margin-bottom: var(--space-2);
      }
      .ep-obs-hint {
        padding: var(--space-2) var(--space-3);
        border-radius: var(--radius-md);
        background: var(--bg-surface);
        border: var(--rule-w) dashed var(--border-color);
        color: var(--text-soft);
        font-size: 0.92rem;
      }
      .ep-obs-hint.pulsing {
        border-color: var(--primary-color);
        background: var(--primary-light);
        color: var(--text-main);
      }
      .ep-obs-hint.met {
        border-style: solid;
        border-color: var(--success-text);
        background: var(--success-bg);
        color: var(--success-text);
      }
      .ep-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-2);
        margin-top: var(--space-1);
      }
      .ep-action-btn {
        min-height: 44px;
        min-width: 120px;
      }
      .ep-dk-btn {
        min-height: 44px;
        padding: 10px 16px;
        border-radius: var(--radius-md);
        border: var(--rule-w) dashed var(--border-color);
        background: var(--bg-surface);
        color: var(--text-soft);
        font-family: inherit;
        font-size: 0.95rem;
        font-weight: var(--fw-strong);
        cursor: pointer;
      }
      .ep-dk-btn:hover { border-color: var(--border-hover); color: var(--text-main); }
      .ep-dk-btn:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
      .ep-exit-badge {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 6px 14px;
        border-radius: var(--radius-md);
        font-size: 0.92rem;
        font-weight: var(--fw-heavy);
        background: var(--success-bg);
        color: var(--success-text);
      }
      .ep-exit-badge.unresolved {
        background: var(--bg-surface);
        color: var(--text-main);
        border: 1px solid var(--border-color);
      }
      .ep-exit-next-hint {
        margin: var(--space-1) 0 0;
        font-size: 0.92rem;
        color: var(--text-soft);
      }
      .ep-error {
        padding: var(--space-3);
        border-radius: var(--radius-md);
        background: var(--bg-surface);
        border: var(--rule-w) solid var(--border-color);
        color: var(--text-main);
      }
      :host([data-look="plain"]) .choice,
      :host([data-look="plain"]) .btn-3d {
        box-shadow: none;
        transform: none;
      }
      @media (max-width: 600px) {
        .ep-shell { padding: var(--space-2); }
        .ep-choice-btn { padding: 12px 14px; font-size: 0.95rem; }
      }
      /* Focus mode integration (LessonEngine.setFocusMode): keep simulation + prompt + primary CTA comfortably inside the Focus stage */
      :host([focus-mode]) .ep-shell {
        padding: var(--space-2) var(--space-3);
        gap: var(--space-2);
      }
      :host([focus-mode]) .ep-body {
        gap: var(--space-2) var(--space-3);
      }
      :host([focus-mode]) .ep-interact-area {
        gap: var(--space-2);
      }
      @media (min-width: 960px) {
        :host([focus-mode]) .ep-body.has-sim .ep-sim-area {
          top: calc(var(--lesson-sticky-header-h, 0px) + var(--space-2));
        }
        :host([focus-mode]) .ep-sim-area .q-sim-host-container canvas {
          max-height: calc(100svh - var(--lesson-sticky-header-h, 0px) - var(--lesson-chrome-bottom, 0px) - 210px);
          width: auto !important;
          max-width: 100%;
          margin: 0 auto;
        }
      }
      @media (max-height: 500px) and (orientation: landscape) {
        .ep-sim-area .q-sim-host-container canvas,
        .ep-sim-area canvas {
          max-height: calc(100svh - var(--lesson-sticky-header-h, 0px) - var(--lesson-chrome-bottom, 0px) - 80px);
          width: auto !important;
          max-width: 100%;
          margin: 0 auto;
        }
      }
      @media (max-width: 600px), (max-height: 500px) and (orientation: landscape) {
        :host([focus-mode]) .ep-actions {
          position: sticky;
          bottom: var(--lesson-chrome-bottom, 0px);
          z-index: 3;
          margin: var(--space-1) calc(-1 * var(--space-2)) calc(-1 * var(--space-2));
          padding: var(--space-2);
          background: var(--bg-panel);
          border-top: var(--rule-w) solid var(--border-color);
          border-radius: 0 0 var(--radius-lg) var(--radius-lg);
        }
      }
    `,
  ];

  constructor() {
    super();
    this._data = null;
    this._ctx = {};
    this._loading = true;
    this._error = null;
    this._graph = null;
    this._state = null;
    this._promptText = '';
    this._mdCache = new Map();
    this._SceneClass = null;
    this._scene = null;
    this._simMounted = false;
    this._simFailed = false;
    this._appliedSimKey = null;
    this._draftChoice = null;
    this._draftMulti = [];
    this._draftOrder = [];
    this._draftNumeric = '';
    this._draftUnit = null;
    this._draftStake = null;
    this._numericErr = '';
    this._obsHintPulse = false;
    this._lastObsText = '';
    this._justMovedOrderId = null;
    clearTimeout(this._moveHighlightTimer);
    this._confirmedOrder = null;
    this._transitionAck = null;
    this._justMovedOrderId = null;
    this._loadSeq = 0;
    this._pulseTimer = null;
    this._moveHighlightTimer = null;
    this.focusMode = false;
  }

  /** Focus mode contract (LessonEngine.setFocusMode). */
  setFocusMode(on) {
    this.focusMode = !!on;
  }

  init(data, ctx = {}) {
    this._data = data;
    this._ctx = ctx || {};
    this._loadEpisode();
  }

  disconnectedCallback() {
    clearTimeout(this._pulseTimer);
    clearTimeout(this._moveHighlightTimer);
    destroyEpisodeSimulation(this._scene);
    this._scene = null;
    this._simMounted = false;
    super.disconnectedCallback();
  }

  // ---- LessonEngine / LessonSession contract ----

  isAnswered() {
    return this._state?.phase === 'exited' && !this._confirmedOrder;
  }

  _canStepNow() {
    if (!this._state || !this._graph) return false;
    if (this._confirmedOrder && this._state.reviewIndex === null) return true;
    if (this._state.reviewIndex !== null) return true;
    if (this._state.phase === 'exited') return false;
    const node = this._graph.nodes?.[this._state.nodeId];
    if (!node) return false;
    if (node.kind === 'explain') return true;
    if (node.kind === 'observe') return areObservationsMet(node, this._state.activeObservationVisit);
    return false;
  }

  stepState() {
    const turnIdx = this._confirmedOrder && this._state?.reviewIndex === null
      ? Math.max(0, (this._confirmedOrder.stepNum || 1) - 1)
      : (this._state
          ? (this._state.reviewIndex !== null ? this._state.reviewIndex : this._state.history.length)
          : 0);
    const canStepNow = this._canStepNow();
    return {
      step: turnIdx,
      steps: turnIdx + (canStepNow ? 2 : 1),
      done: !canStepNow,
    };
  }

  advanceStep() {
    if (!this._state || !this._graph) return false;
    if (this._confirmedOrder && this._state.reviewIndex === null) {
      this._dismissConfirmedOrder();
      return true;
    }
    if (this._state.reviewIndex !== null) {
      this._dispatch({ type: 'review-forward' });
      return true;
    }
    if (this._state.phase === 'exited') return false;
    const node = this._graph.nodes?.[this._state.nodeId];
    if (!node) return false;
    if (node.kind === 'explain') {
      this._dispatch({ type: 'continue', nodeId: this._state.nodeId });
      return true;
    }
    if (node.kind === 'observe' && areObservationsMet(node, this._state.activeObservationVisit)) {
      this._dispatch({ type: 'continue', nodeId: this._state.nodeId });
      return true;
    }
    return false;
  }

  retreatStep() {
    if (!this._state || !this._state.history.length) return false;
    if (this._confirmedOrder) this._confirmedOrder = null;
    if (this._state.reviewIndex === null) {
      this._dispatch({ type: 'review-back' });
      return true;
    }
    if (this._state.reviewIndex > 0) {
      this._dispatch({ type: 'review-back' });
      return true;
    }
    return false;
  }

  commitPending() {
    if (!this._state || !this._graph || this._confirmedOrder || this._state.phase === 'exited' || this._state.reviewIndex !== null) {
      return false;
    }
    const node = this._graph.nodes?.[this._state.nodeId];
    if (!node) return false;

    if (node.kind === 'choice' && this._draftChoice != null) {
      this._submitChoice();
      return true;
    }
    if (node.kind === 'multi' && this._draftMulti.length > 0) {
      this._submitMulti();
      return true;
    }
    if (node.kind === 'order' && this._draftOrder.length > 0) {
      this._submitOrder();
      return true;
    }
    if (node.kind === 'numeric' && String(this._draftNumeric || '').trim() !== '') {
      return this._submitNumeric();
    }
    if (node.kind === 'confidence' && this._draftStake != null) {
      this._submitConfidence();
      return true;
    }
    if (node.kind === 'observe' && !areObservationsMet(node, this._state.activeObservationVisit)) {
      this._pulseObserveHint(node);
      return true;
    }
    return false;
  }

  commitPendingAnswer() {
    return this.commitPending();
  }

  async onSkip() {
    if (!this._state || !this._graph) return;
    if (this._confirmedOrder) {
      this._confirmedOrder = null;
      this._transitionAck = null;
    }
    if (this._state.phase === 'exited') return;
    await this._dispatch({ type: 'skip' });
  }

  stepId() {
    if (this._confirmedOrder && this._state?.reviewIndex === null) {
      return `${this._confirmedOrder.nodeId}:confirmed`;
    }
    return this._state?.nodeId ?? null;
  }

  stepText({ headings = true } = {}) {
    return speakable(this.stepMarkdown({ headings }));
  }

  stepMarkdown({ headings = true } = {}) {
    if (this._confirmedOrder && this._state?.reviewIndex === null) {
      return this._confirmedOrder.feedback || '';
    }
    const raw = this._promptText || '';
    if (headings) return raw;
    return raw.replace(/^#{1,6}\s+.+$/gm, '').trim();
  }

  stepHeading() {
    const m = String(this._promptText || '').match(/^#\s+(.+)$/m);
    return m ? m[1].trim() : locText(this._graph?.title);
  }

  // ---- Async loading, snapshot & effects ----

  _sessionId() {
    const bundleId = this._ctx.bundleId || 'local';
    return `episode:${bundleId}::${this._graph?.id || this._data?.id || 'ep'}`;
  }

  _isPreview() {
    return !!(
      this._ctx.isPreview
      || this._ctx.previewOnly
      || (typeof window !== 'undefined' && (window.location.search.includes('preview=true') || window.location.hash.includes('preview=true')))
    );
  }

  async _loadEpisode() {
    const seq = ++this._loadSeq;
    this._loading = true;
    this._error = null;
    try {
      await CourseSourceManager.init();
      const bundleId = this._ctx.bundleId || null;
      const epUrl = CourseSourceManager.resolveRef(this._data.episodeRef, bundleId);
      const graph = await ContentLoader.loadJSON(epUrl);
      if (seq !== this._loadSeq) return;

      // Load prior misconceptions (best-effort)
      let priorMisconceptions = {};
      if (!this._isPreview() && this._ctx.profileId && bundleId) {
        try {
          const card = await IdeaService.forBundle(this._ctx.profileId, bundleId);
          for (const item of card?.items || []) {
            if (item?.id && item?.state) priorMisconceptions[item.id] = item.state;
          }
        } catch { /* non-fatal */ }
      }

      // Load companion SceneClass metadata BEFORE computing graphHash
      let SceneClass = null;
      if (this._data?.simulation?.src) {
        try {
          const { SimulationLoader } = await import('../../../../core/SimulationLoader.js');
          const mod = await SimulationLoader.loadModule(this._data.simulation.src, bundleId);
          SceneClass = SimulationLoader.resolveSceneClass(mod);
        } catch (err) {
          this._simFailed = true;
          ErrorReporter.reportError(err, { component: 'socratic-episode@1', op: 'loadSceneClass' });
        }
      }
      if (seq !== this._loadSeq) return;

      this._graph = graph;
      this._SceneClass = SceneClass;

      // Restore snapshot if profile & non-preview
      let savedRecord = null;
      if (!this._isPreview() && this._ctx.profileId) {
        try {
          savedRecord = await ProgressStore.get('sessionSnapshots', [this._ctx.profileId, this._sessionId()]);
        } catch { savedRecord = null; }
      }

      const sceneMeta = extractSceneMeta(SceneClass);
      const state = restoreSnapshot(graph, savedRecord?.state ?? null, sceneMeta, {
        priorMisconceptions,
        questionKey: this._ctx.questionKey ?? null,
      });

      this._state = state;
      this._resetDraftsForNode(this._activeNode());
      await this._loadPromptForActiveNode();
      if (seq !== this._loadSeq) return;

      this._loading = false;
      this.requestUpdate();
      this.onStepChange?.();
      this.onFocusCardChange?.();

      // Mount scene after render places #ep-sim-host in shadow DOM
      await this.updateComplete;
      if (seq === this._loadSeq) {
        await this._ensureSimulationMounted();
      }
    } catch (err) {
      if (seq !== this._loadSeq) return;
      this._loading = false;
      const msg = String(err?.message || err);
      this._error = /draft-content|ai-draft/i.test(msg)
        ? 'This Socratic episode is still in draft review and is only available in preview mode.'
        : 'Could not load this Socratic episode right now.';
      ErrorReporter.reportError(err, { component: 'socratic-episode@1', op: 'loadEpisode' });
    }
  }

  _activeTurn() {
    if (!this._state || !this._graph) return null;
    if (this._state.reviewIndex !== null) {
      return this._state.history[this._state.reviewIndex] || null;
    }
    return null;
  }

  _activeNodeId() {
    const rev = this._activeTurn();
    return rev ? rev.nodeId : this._state?.nodeId ?? null;
  }

  _activeNode() {
    const nid = this._activeNodeId();
    return nid ? (this._graph?.nodes?.[nid] || null) : null;
  }

  async _loadPromptForActiveNode() {
    const node = this._activeNode();
    if (!node) { this._promptText = ''; return; }
    const ref = node.kind === 'exit' ? node.summaryRef : node.promptRef;
    if (!ref) {
      this._promptText = node.kind === 'exit'
        ? (node.outcome === 'skipped' ? '# Activity Skipped\n\nYou skipped this activity.' : '# Activity Complete')
        : '';
      return;
    }
    if (this._mdCache.has(ref)) {
      this._promptText = this._mdCache.get(ref);
      return;
    }
    try {
      const url = CourseSourceManager.resolveRef(ref, this._ctx.bundleId || null);
      const txt = await ContentLoader.loadText(url);
      this._mdCache.set(ref, txt);
      this._promptText = txt;
    } catch (err) {
      ErrorReporter.reportError(err, { component: 'socratic-episode@1', op: 'loadPrompt', ref });
      this._promptText = '';
    }
  }

  _resetDraftsForNode(node) {
    this._draftChoice = null;
    this._draftMulti = [];
    this._draftNumeric = '';
    this._draftUnit = Array.isArray(node?.units) && node.units.length ? node.units[0] : null;
    this._draftStake = null;
    this._numericErr = '';
    this._obsHintPulse = false;
    this._lastObsText = '';
    this._justMovedOrderId = null;
    clearTimeout(this._moveHighlightTimer);
    if (node?.kind === 'order' && Array.isArray(node.items)) {
      const nodeId = this._activeNodeId();
      const itemIds = new Set(node.items.map((it) => it.id));
      // On retry of the same order node, preserve the learner's last submitted arrangement
      // (or keep the same initial shuffle if they skipped via "I don't know") so cards never
      // jump into a surprise new order after coaching.
      const prevTurn = [...(this._state?.history || [])]
        .reverse()
        .find((t) => t.nodeId === nodeId && Array.isArray(t.response)
          && t.response.length === node.items.length
          && t.response.every((id) => itemIds.has(id)));
      if (prevTurn) {
        this._draftOrder = [...prevTurn.response];
      } else {
        const seed = `${this._state?.episodeRunId || 'run'}:${nodeId}`;
        this._draftOrder = deterministicShuffle(node.items, seed);
      }
    } else {
      this._draftOrder = [];
    }
  }

  async _ensureSimulationMounted() {
    if (!this._data?.simulation?.src || this._simMounted || this._simFailed) return;
    const hostEl = this.renderRoot?.getElementById('ep-sim-host');
    if (!hostEl) return;
    this._simMounted = true;
    try {
      const activeNode = this._activeNode();
      const { scene, SceneClass } = await mountEpisodeSimulation(
        hostEl,
        this._data.simulation.src,
        this._ctx.bundleId || null,
        {
          initialState: activeNode?.simulationState || null,
          requestUiUpdate: () => this.requestUpdate(),
          onObservation: (detail) => this._handleSceneObservation(detail),
        }
      );
      this._scene = scene;
      this._SceneClass = SceneClass;
      this._appliedSimKey = `${activeNode?.simulationState || ''}::${this._state?.reviewIndex !== null}`;
      if (this._state?.reviewIndex !== null && activeNode?.simulationState) {
        applyEpisodeSceneState(scene, SceneClass, activeNode.simulationState, { lockAll: true, announce: false });
      }
      this.requestUpdate();
    } catch (err) {
      this._simFailed = true;
      ErrorReporter.reportError(err, { component: 'socratic-episode@1', op: 'mountSimulation' });
    }
  }

  _syncSimulationState() {
    if (!this._scene || !this._SceneClass) return;
    const node = this._activeNode();
    const stateId = node?.simulationState || null;
    const lockAll = this._state?.reviewIndex !== null;
    const key = `${this._activeNodeId()}::${stateId || ''}::${lockAll}`;
    if (key === this._appliedSimKey) return;
    this._appliedSimKey = key;
    if (stateId) {
      applyEpisodeSceneState(this._scene, this._SceneClass, stateId, { lockAll, announce: true });
    }
  }

  _handleSceneObservation(detail) {
    if (!detail || detail.source !== 'learner' || !this._state || !this._graph) return;
    if (this._state.reviewIndex !== null || this._state.phase === 'exited') return;
    const node = this._graph.nodes?.[this._state.nodeId];
    if (node?.simulationState) {
      const obsText = observationTextFor(this._SceneClass, node.simulationState, detail.control, detail.value);
      if (obsText) {
        this._lastObsText = obsText;
        A11yAnnouncer.announce(obsText);
      }
    }
    if (node?.kind === 'observe') {
      this._dispatch({
        type: 'observe',
        nodeId: this._state.nodeId,
        control: detail.control,
        value: detail.value,
        source: 'learner',
      });
    }
  }

  async _persistSnapshot(state) {
    if (this._isPreview() || !this._ctx.profileId || !this._graph) return;
    try {
      await ProgressStore.put('sessionSnapshots', {
        profileId: this._ctx.profileId,
        sessionId: this._sessionId(),
        episodeId: this._graph.id,
        bundleId: this._ctx.bundleId || null,
        graphHash: state.graphHash,
        state,
        updatedAt: state.updatedAt,
      });
    } catch (err) {
      ErrorReporter.reportError(err, { component: 'socratic-episode@1', op: 'persistSnapshot' });
    }
  }

  async _persistEffects(effects) {
    if (!effects?.length || this._isPreview()) return;
    const qk = this._ctx.questionKey ?? null;
    const kindMap = {
      confidence: 'confidence',
      'misconception-init': 'episode-misconception',
      'misconception-res': 'episode-misconception-resolution',
      evidence: 'socratic-evidence',
    };
    const promises = [];
    for (const eff of effects) {
      const kind = kindMap[eff.type];
      if (!kind || typeof this._ctx.logCalibration !== 'function') continue;
      const p = this._ctx.logCalibration(kind, {
        eventKey: eff.eventKey,
        ref: this._graph?.id ?? this._data?.id ?? null,
        data: { ...eff.data, questionKey: eff.data?.questionKey ?? qk },
      });
      if (p && typeof p.then === 'function') promises.push(p);
    }
    if (promises.length) await Promise.allSettled(promises);
  }

  async _dismissConfirmedOrder() {
    if (!this._confirmedOrder || !this._state || !this._graph) return;
    this._confirmedOrder = null;
    this._transitionAck = null;
    this._resetDraftsForNode(this._activeNode());
    await this._loadPromptForActiveNode();
    this._syncSimulationState();
    this.requestUpdate();
    this.onStepChange?.();
    const heading = this.stepHeading();
    if (heading) A11yAnnouncer.announce(speakable(heading));
    if (this.focusMode) {
      this.renderRoot?.querySelector('.ep-shell')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    }
  }

  _buildTransitionAck(prevNode, prevNodeId, nextState) {
    if (!prevNode || nextState.reviewIndex !== null) return null;
    const lastTurn = nextState.history?.[nextState.history.length - 1];
    if (!lastTurn || lastTurn.nodeId !== prevNodeId) return null;

    if (lastTurn.outcome === 'correct') {
      const txt = locText(prevNode.confirmFeedback);
      return txt ? { tone: 'correct', text: txt } : null;
    }
    if (lastTurn.response === 'dont-know') return null;

    if (prevNode.onExhausted && nextState.nodeId === prevNode.onExhausted) {
      const exhausted = locText(prevNode.exhaustedFeedback);
      if (exhausted) return { tone: 'note', text: exhausted };
      if (prevNode.kind === 'order') {
        const itemsById = new Map((prevNode.items || []).map((it) => [it.id, locText(it.text)]));
        const chain = (prevNode.correctOrder || []).map((id, i) => `${i + 1}. ${itemsById.get(id) || id}`).join(' ');
        return { tone: 'note', text: `Here is the right order: ${chain}` };
      }
      const diagEx = locText(lastTurn.diagnosticFeedback);
      if (diagEx) return { tone: 'note', text: diagEx };
      const incEx = locText(prevNode.incorrectFeedback);
      if (incEx) return { tone: 'note', text: incEx };
      return null;
    }

    const diag = locText(lastTurn.diagnosticFeedback);
    if (diag) return { tone: 'note', text: diag };

    if (prevNode.kind === 'order') {
      const inc = locText(prevNode.incorrectFeedback);
      return { tone: 'note', text: inc || "Not quite in order yet — let's trace the steps together." };
    }

    const inc = locText(prevNode.incorrectFeedback);
    return inc ? { tone: 'note', text: inc } : null;
  }

  async _dispatch(act) {
    if (!this._graph || !this._state) return;
    const prevNodeId = this._activeNodeId();
    const prevNode = this._activeNode();
    const prevReview = this._state.reviewIndex;
    const prevPhase = this._state.phase;

    const { state: nextState, effects } = reduceEpisode(this._graph, this._state, act);
    if (nextState === this._state) return;

    this._state = nextState;
    const newNodeId = this._activeNodeId();
    const nodeChanged = newNodeId !== prevNodeId || nextState.reviewIndex !== prevReview;

    // On a correct `order` submission, keep the learner's confirmed order visible
    // in-place (green checkmarks + confirmation note + Continue button) before advancing.
    const lastTurn = nextState.history?.[nextState.history.length - 1];
    const shouldConfirmOrder = (
      act.type === 'submit'
      && prevNode?.kind === 'order'
      && nextState.reviewIndex === null
      && lastTurn?.nodeId === prevNodeId
      && lastTurn?.outcome === 'correct'
    );

    if (shouldConfirmOrder) {
      this._confirmedOrder = {
        node: prevNode,
        nodeId: prevNodeId,
        order: Array.isArray(lastTurn.response) ? [...lastTurn.response] : [...(prevNode.correctOrder || [])],
        feedback: locText(prevNode.confirmFeedback) || 'Right order! Every step is in the right place.',
        stepNum: nextState.history.length,
      };
      this._transitionAck = null;
    } else if (nodeChanged) {
      this._confirmedOrder = null;
      this._transitionAck = act.type === 'submit'
        ? this._buildTransitionAck(prevNode, prevNodeId, nextState)
        : null;
      this._resetDraftsForNode(this._activeNode());
      await this._loadPromptForActiveNode();
      this._syncSimulationState();
    } else if (nextState.phase === 'inline-retry' && prevPhase !== 'inline-retry') {
      const fb = locText(nextState.inlineFeedback);
      if (fb) A11yAnnouncer.announce(speakable(fb));
    }

    await Promise.all([
      this._persistSnapshot(nextState),
      this._persistEffects(effects),
    ]);

    this.requestUpdate();
    this.onStepChange?.();
    if (shouldConfirmOrder) {
      A11yAnnouncer.announce(speakable(this._confirmedOrder.feedback));
    } else if (nodeChanged) {
      const heading = this.stepHeading();
      const ackSpeak = this._transitionAck ? `${speakable(this._transitionAck.text)}. ` : '';
      if (ackSpeak || heading) A11yAnnouncer.announce(`${ackSpeak}${speakable(heading || '')}`.trim());
      if (this.focusMode) {
        this.renderRoot?.querySelector('.ep-shell')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }

  // ---- Input submission handlers ----

  _submitChoice(overrideVal = null) {
    const val = overrideVal ?? this._draftChoice;
    if (val == null) return;
    this._dispatch({ type: 'submit', nodeId: this._state.nodeId, value: val });
  }

  _toggleMulti(optId) {
    if (this._draftMulti.includes(optId)) {
      this._draftMulti = this._draftMulti.filter((id) => id !== optId);
    } else {
      this._draftMulti = [...this._draftMulti, optId];
    }
  }

  _submitMulti() {
    if (!this._draftMulti.length) return;
    this._dispatch({ type: 'submit', nodeId: this._state.nodeId, value: [...this._draftMulti] });
  }

  async _moveOrder(idx, delta, { viaButton = false } = {}) {
    const target = idx + delta;
    if (target < 0 || target >= this._draftOrder.length) return;

    // FLIP: measure current row tops by data-item-id before updating order.
    const firstTops = new Map();
    for (const row of this.renderRoot?.querySelectorAll('li.ep-order-row[data-item-id]') || []) {
      const id = row.getAttribute('data-item-id');
      if (id) firstTops.set(id, row.getBoundingClientRect().top);
    }

    const arr = [...this._draftOrder];
    const movedId = arr[idx];
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    this._draftOrder = arr;
    this._justMovedOrderId = movedId;
    clearTimeout(this._moveHighlightTimer);
    this._moveHighlightTimer = setTimeout(() => {
      this._justMovedOrderId = null;
    }, 620);

    A11yAnnouncer.announce(`Moved item to position ${target + 1} of ${arr.length}`);

    await this.updateComplete;

    const reduced = typeof window !== 'undefined'
      && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!reduced) {
      for (const row of this.renderRoot?.querySelectorAll('li.ep-order-row[data-item-id]') || []) {
        const id = row.getAttribute('data-item-id');
        const oldTop = id ? firstTops.get(id) : undefined;
        if (oldTop === undefined || typeof row.animate !== 'function') continue;
        const dy = oldTop - row.getBoundingClientRect().top;
        if (Math.abs(dy) < 1) continue;
        const isMoved = id === movedId;
        row.animate(
          isMoved
            ? [{ transform: `translateY(${dy}px) scale(1.015)` }, { transform: 'translateY(0) scale(1)' }]
            : [{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }],
          { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
      }
    }

    // Keep keyboard/screen-reader focus following the item that moved.
    const movedRow = this.renderRoot?.querySelector(`li.ep-order-row[data-item-id="${CSS.escape(movedId)}"]`);
    if (movedRow) {
      if (viaButton) {
        const dir = delta < 0 ? 'up' : 'down';
        const sameBtn = movedRow.querySelector(`button[data-move="${dir}"]`);
        const fallbackBtn = movedRow.querySelector('button[data-move]:not([disabled])');
        (sameBtn && !sameBtn.disabled ? sameBtn : fallbackBtn)?.focus({ preventScroll: true });
      } else {
        movedRow.focus({ preventScroll: true });
      }
    }
  }

  _submitOrder() {
    if (!this._draftOrder.length) return;
    this._dispatch({ type: 'submit', nodeId: this._state.nodeId, value: [...this._draftOrder] });
  }

  _submitNumeric() {
    const parsed = parseNumericInput(this._draftNumeric);
    if (!parsed.ok) {
      this._numericErr = parsed.reason === 'zero-den'
        ? 'Denominator cannot be zero.'
        : 'Enter a valid number (for example 2.5 or 3/4).';
      A11yAnnouncer.announce(this._numericErr);
      return false;
    }
    this._numericErr = '';
    this._dispatch({
      type: 'submit',
      nodeId: this._state.nodeId,
      value: this._draftNumeric,
      unit: this._draftUnit,
    });
    return true;
  }

  _submitConfidence() {
    const word = STAKE_TO_WORD[this._draftStake];
    if (!word) return;
    this._dispatch({ type: 'submit', nodeId: this._state.nodeId, value: word });
  }

  _pulseObserveHint(node) {
    const reqs = getRequiredObservations(node);
    const targets = reqs.map((r) => `${r.control} = ${r.value}`).join(' and ');
    const msg = `First try the interactive control (${targets}) so you can observe what happens.`;
    this._obsHintPulse = true;
    clearTimeout(this._pulseTimer);
    this._pulseTimer = setTimeout(() => { this._obsHintPulse = false; }, 1800);
    A11yAnnouncer.announce(msg);
  }

  _lookAttr() {
    return this.getAttribute('data-look') || this.look || '';
  }

  // ---- Rendering ----

  _isNeutralOption(opt) {
    return /(^|-)(dont-know|not-sure|unsure|idk)$/.test(String(opt?.id || '').toLowerCase());
  }

  _orderedOptions(node, kindTag) {
    const rawOpts = node?.options || [];
    if (node?.shuffle === false || rawOpts.length <= 1) return rawOpts;
    const shuffleable = [];
    const pinnedBottom = [];
    for (const opt of rawOpts) {
      const txt = locText(opt.text);
      const isAnchoredText = /\b(all|none) of (the above|these)\b/i.test(txt);
      if (this._isNeutralOption(opt) || isAnchoredText) {
        pinnedBottom.push(opt);
      } else {
        shuffleable.push(opt);
      }
    }
    if (shuffleable.length <= 1) return [...shuffleable, ...pinnedBottom];
    const nodeId = this._activeNodeId() || '';
    const seed = `${this._state?.episodeRunId || 'run'}:${nodeId}:${kindTag}`;
    const byId = new Map(shuffleable.map((o) => [o.id, o]));
    const shuffled = deterministicShuffle(shuffleable, seed, { avoidIdentity: false })
      .map((id) => byId.get(id))
      .filter(Boolean);
    return [...shuffled, ...pinnedBottom];
  }

  _renderChoice(node, readOnly, savedVal) {
    const selected = readOnly ? savedVal : this._draftChoice;
    const look = this._lookAttr();
    const opts = this._orderedOptions(node, 'choice');
    return html`
      <div class="ep-options" role="radiogroup" aria-label="Choose an answer">
        ${opts.map((opt, idx) => {
          const txt = locText(opt.text);
          const isNeutral = this._isNeutralOption(opt);
          const isSelected = selected === opt.id;
          const letter = String.fromCharCode(65 + idx);
          return html`
            <button
              type="button"
              role="radio"
              aria-checked=${isSelected ? 'true' : 'false'}
              aria-label=${speakable(txt)}
              ?disabled=${readOnly}
              data-option-id=${opt.id}
              class="choice ep-choice-btn ${isSelected ? 'selected' : ''} ${isNeutral ? 'neutral-opt' : ''} ${readOnly ? 'disabled' : ''}"
              @click=${() => { if (!readOnly) this._draftChoice = opt.id; }}
            >
              <span class="ep-choice-badge" aria-hidden="true">${isNeutral ? '?' : letter}</span>
              <span class="ep-choice-label">
                <markdown-renderer inline fit-math data-look=${look} .content=${txt}></markdown-renderer>
              </span>
            </button>
          `;
        })}
      </div>
      ${!readOnly ? html`
        <div class="ep-actions">
          <span></span>
          <button
            type="button"
            class="btn-3d btn-primary ep-action-btn"
            data-testid="ep-submit"
            ?disabled=${this._draftChoice == null}
            @click=${() => this._submitChoice()}
          >Submit</button>
        </div>
      ` : nothing}
    `;
  }

  _renderMulti(node, readOnly, savedVal) {
    const isDontKnow = readOnly && savedVal === 'dont-know';
    const selected = readOnly ? (Array.isArray(savedVal) ? savedVal : []) : this._draftMulti;
    const look = this._lookAttr();
    const opts = this._orderedOptions(node, 'multi');
    return html`
      ${isDontKnow ? html`<div class="ep-inline-note" data-testid="ep-review-dk">You selected: I don't know yet.</div>` : nothing}
      <div class="ep-options" role="group" aria-label="Select all that apply">
        ${opts.map((opt) => {
          const txt = locText(opt.text);
          const isSelected = selected.includes(opt.id);
          return html`
            <button
              type="button"
              aria-pressed=${isSelected ? 'true' : 'false'}
              aria-label=${speakable(txt)}
              ?disabled=${readOnly}
              data-option-id=${opt.id}
              class="choice ep-choice-btn ${isSelected ? 'selected' : ''} ${readOnly ? 'disabled' : ''}"
              @click=${() => { if (!readOnly) this._toggleMulti(opt.id); }}
            >
              <span class="ep-choice-badge" aria-hidden="true">${isSelected ? '✓' : ''}</span>
              <span class="ep-choice-label">
                <markdown-renderer inline fit-math data-look=${look} .content=${txt}></markdown-renderer>
              </span>
            </button>
          `;
        })}
      </div>
      ${!readOnly ? html`
        <div class="ep-actions">
          ${node.allowDontKnow ? html`
            <button type="button" class="ep-dk-btn" data-testid="ep-dont-know"
              @click=${() => this._submitChoice('dont-know')}>I don't know yet</button>
          ` : html`<span></span>`}
          <button
            type="button"
            class="btn-3d btn-primary ep-action-btn"
            data-testid="ep-submit"
            ?disabled=${this._draftMulti.length === 0}
            @click=${() => this._submitMulti()}
          >Submit</button>
        </div>
      ` : nothing}
    `;
  }

  _renderOrder(node, readOnly, savedVal, confirmed = null) {
    const isConfirmed = !!confirmed;
    const locked = readOnly || isConfirmed;
    const isDontKnow = readOnly && savedVal === 'dont-know';
    const itemsById = new Map((node.items || []).map((it) => [it.id, it]));
    const ids = isConfirmed
      ? confirmed.order
      : (readOnly && Array.isArray(savedVal) ? savedVal : this._draftOrder);
    const look = this._lookAttr();
    return html`
      ${isDontKnow ? html`<div class="ep-inline-note" data-testid="ep-review-dk">You selected: I don't know yet.</div>` : nothing}
      ${isConfirmed ? html`
        <div class="ep-ack-banner is-correct" role="status" data-testid="ep-confirm-banner">
          <span class="ep-ack-icon" aria-hidden="true">✓</span>
          <span class="ep-ack-text">
            <markdown-renderer inline fit-math data-look=${look} .content=${confirmed.feedback}></markdown-renderer>
          </span>
        </div>
      ` : nothing}
      <ol class="ep-order-list" aria-label=${isConfirmed ? 'Confirmed step order' : 'Order the steps from first to last'}>
        ${ids.map((id, idx) => {
          const it = itemsById.get(id);
          const txt = locText(it?.text || id);
          return html`
            <li
              class="ep-order-row ${isConfirmed ? 'is-confirmed' : ''} ${!locked && this._justMovedOrderId === id ? 'is-just-moved' : ''}"
              data-item-id=${id}
              tabindex=${locked ? '-1' : '0'}
              @keydown=${(e) => {
                if (locked) return;
                if (e.key === 'ArrowUp' && idx > 0) { e.preventDefault(); this._moveOrder(idx, -1, { viaButton: false }); }
                else if (e.key === 'ArrowDown' && idx < ids.length - 1) { e.preventDefault(); this._moveOrder(idx, 1, { viaButton: false }); }
              }}
            >
              <span class="ep-order-idx" aria-hidden="true">${idx + 1}</span>
              <span class="ep-order-text">
                <markdown-renderer inline fit-math data-look=${look} .content=${txt}></markdown-renderer>
              </span>
              ${isConfirmed ? html`
                <span class="ep-order-check" aria-hidden="true">✓</span>
              ` : (!readOnly ? html`
                <span class="ep-order-controls">
                  <button
                    type="button"
                    class="ep-icon-btn"
                    aria-label=${`Move step ${idx + 1} up: ${speakable(txt)}`}
                    ?disabled=${idx === 0}
                    data-move="up"
                    @click=${() => this._moveOrder(idx, -1, { viaButton: true })}
                  >↑</button>
                  <button
                    type="button"
                    class="ep-icon-btn"
                    aria-label=${`Move step ${idx + 1} down: ${speakable(txt)}`}
                    ?disabled=${idx === ids.length - 1}
                    data-move="down"
                    @click=${() => this._moveOrder(idx, 1, { viaButton: true })}
                  >↓</button>
                </span>
              ` : nothing)}
            </li>
          `;
        })}
      </ol>
      ${isConfirmed ? html`
        <div class="ep-actions">
          <span></span>
          <button
            type="button"
            class="btn-3d btn-primary ep-action-btn"
            data-testid="ep-continue"
            @click=${() => this._dismissConfirmedOrder()}
          >Continue</button>
        </div>
      ` : (!readOnly ? html`
        <div class="ep-actions">
          ${node.allowDontKnow ? html`
            <button type="button" class="ep-dk-btn" data-testid="ep-dont-know"
              @click=${() => this._submitChoice('dont-know')}>I don't know yet</button>
          ` : html`<span></span>`}
          <button
            type="button"
            class="btn-3d btn-primary ep-action-btn"
            data-testid="ep-submit"
            @click=${() => this._submitOrder()}
          >Check order</button>
        </div>
      ` : nothing)}
    `;
  }

  _renderNumeric(node, readOnly, savedTurn) {
    const savedVal = savedTurn?.response;
    const isDontKnow = readOnly && savedVal === 'dont-know';
    const val = readOnly
      ? (isDontKnow ? '' : String(savedTurn?.rawInput ?? savedVal ?? ''))
      : this._draftNumeric;
    const activeUnit = readOnly ? (savedTurn?.unit ?? null) : this._draftUnit;
    const units = Array.isArray(node.units) ? node.units : [];
    return html`
      ${isDontKnow ? html`<div class="ep-inline-note" data-testid="ep-review-dk">You selected: I don't know yet.</div>` : nothing}
      <div class="ep-numeric-row">
        <input
          type="text"
          inputmode="decimal"
          class="ep-numeric-input"
          aria-label="Enter your numeric answer"
          ?disabled=${readOnly}
          .value=${val}
          @input=${(e) => { this._draftNumeric = e.target.value; this._numericErr = ''; }}
          @keydown=${(e) => { if (e.key === 'Enter' && !readOnly) this._submitNumeric(); }}
        />
        ${units.length === 1 ? html`<span class="ep-sim-ctrl-label">${units[0]}</span>` : nothing}
        ${units.length > 1 ? html`
          <div role="group" aria-label="Choose unit" style="display: inline-flex; gap: 6px; flex-wrap: wrap;">
            ${units.map((u) => html`
              <button
                type="button"
                class="ep-unit-btn"
                data-unit=${u}
                aria-pressed=${activeUnit === u ? 'true' : 'false'}
                ?disabled=${readOnly}
                @click=${() => { this._draftUnit = u; }}
              >${u}</button>
            `)}
          </div>
        ` : nothing}
      </div>
      ${this._numericErr ? html`<div class="ep-inline-note" role="alert">${this._numericErr}</div>` : nothing}
      ${!readOnly ? html`
        <div class="ep-actions">
          ${node.allowDontKnow ? html`
            <button type="button" class="ep-dk-btn" data-testid="ep-dont-know"
              @click=${() => this._submitChoice('dont-know')}>I don't know yet</button>
          ` : html`<span></span>`}
          <button
            type="button"
            class="btn-3d btn-primary ep-action-btn"
            data-testid="ep-submit"
            ?disabled=${String(this._draftNumeric || '').trim() === ''}
            @click=${() => this._submitNumeric()}
          >Submit</button>
        </div>
      ` : nothing}
    `;
  }

  _renderConfidence(node, readOnly, savedVal) {
    const level = readOnly ? (WORD_TO_STAKE[savedVal] ?? null) : this._draftStake;
    return html`
      <stake-chip
        .value=${level}
        ?disabled=${readOnly}
        label="How sure are you?"
        @stake-chosen=${(e) => {
          if (readOnly) return;
          this._draftStake = e.detail?.level ?? null;
        }}
      ></stake-chip>
      ${!readOnly ? html`
        <div class="ep-actions">
          <span></span>
          <button
            type="button"
            class="btn-3d btn-primary ep-action-btn"
            data-testid="ep-submit"
            ?disabled=${this._draftStake == null}
            @click=${() => this._submitConfidence()}
          >Continue</button>
        </div>
      ` : nothing}
    `;
  }

  _renderExplain(readOnly) {
    if (readOnly) return nothing;
    return html`
      <div class="ep-actions">
        <span></span>
        <button
          type="button"
          class="btn-3d btn-primary ep-action-btn"
          data-testid="ep-continue"
          @click=${() => this._dispatch({ type: 'continue', nodeId: this._state.nodeId })}
        >Continue</button>
      </div>
    `;
  }

  _renderObserve(node, readOnly) {
    if (readOnly) return nothing;
    const met = areObservationsMet(node, this._state.activeObservationVisit);
    const reqs = getRequiredObservations(node);
    const reqText = reqs.map((r) => r.value).join(' and ');
    return html`
      <div class="ep-obs-hint ${met ? 'met' : ''} ${this._obsHintPulse ? 'pulsing' : ''}" role="status">
        ${met
          ? `Tested ${reqText} — ready to continue.`
          : `Use the control below (or tap the simulation) to test ${reqText} before continuing.`}
      </div>
      <div class="ep-actions">
        <span></span>
        <button
          type="button"
          class="btn-3d btn-primary ep-action-btn"
          data-testid="ep-continue"
          ?disabled=${!met}
          @click=${() => this._dispatch({ type: 'continue', nodeId: this._state.nodeId })}
        >Continue</button>
      </div>
    `;
  }

  _renderExit(node) {
    const labelMap = {
      complete: 'Activity complete',
      supported: 'Activity complete',
      unresolved: 'Summary ready — we will revisit this soon',
      skipped: 'Activity skipped',
    };
    const isUnres = node.outcome === 'unresolved' || node.outcome === 'skipped';
    return html`
      <div>
        <span class="ep-exit-badge ${isUnres ? 'unresolved' : ''}" data-testid="ep-exit-badge" data-outcome=${node.outcome || ''}>
          ${labelMap[node.outcome] || 'Activity complete'}
        </span>
        <p class="ep-exit-next-hint">Use <strong>Next</strong> below to continue the lesson.</p>
      </div>
    `;
  }

  render() {
    if (this._loading) {
      return html`<div class="ep-shell"><p class="ep-title">Loading activity...</p></div>`;
    }
    if (this._error) {
      return html`<div class="ep-shell"><div class="ep-error" role="alert">${this._error}</div></div>`;
    }

    const revTurn = this._activeTurn();
    const readOnly = this._state.reviewIndex !== null;
    const confirmed = !readOnly && this._confirmedOrder ? this._confirmedOrder : null;
    const node = confirmed ? confirmed.node : this._activeNode();
    const activeNodeId = confirmed ? confirmed.nodeId : this._activeNodeId();
    const stepNum = confirmed
      ? confirmed.stepNum
      : (readOnly ? (this._state.reviewIndex + 1) : (this._state.history.length + 1));
    const simStateId = node?.simulationState || null;
    const hasVisibleSim = !!(this._data?.simulation?.src && simStateId);
    const look = this._lookAttr();

    return html`
      <section class="ep-shell ${hasVisibleSim ? 'has-sim' : ''}" data-node-id=${activeNodeId || ''} data-node-kind=${node?.kind || ''} ?data-confirmed=${!!confirmed}>
        <header class="ep-header">
          <h3 class="ep-title">${locText(this._graph?.title)}</h3>
          <span class="ep-step-pill" data-testid="ep-step-pill">
            ${node?.kind === 'exit' ? 'Summary' : `Step ${stepNum}`}
          </span>
        </header>

        ${readOnly ? html`
          <div class="ep-review-banner" role="status" data-testid="ep-review-banner">
            <span>Reviewing step ${this._state.reviewIndex + 1} of ${this._state.history.length} (read-only)</span>
            <button
              type="button"
              class="btn-3d btn-primary btn-sm ep-action-btn"
              data-testid="ep-review-return"
              @click=${() => this._dispatch({ type: 'review-return' })}
            >Return to current step</button>
          </div>
        ` : nothing}

        <div class="ep-body ${hasVisibleSim ? 'has-sim' : ''}">
          <div class="ep-prompt-area ep-prompt" data-testid="ep-prompt">
            ${!readOnly && !confirmed && this._transitionAck ? html`
              <div
                class="ep-ack-banner ${this._transitionAck.tone === 'correct' ? 'is-correct' : 'is-note'}"
                role="status"
                data-testid="ep-ack-banner"
                data-tone=${this._transitionAck.tone}
              >
                <span class="ep-ack-icon" aria-hidden="true">${this._transitionAck.tone === 'correct' ? '✓' : '→'}</span>
                <span class="ep-ack-text">
                  <markdown-renderer inline fit-math data-look=${look} .content=${this._transitionAck.text}></markdown-renderer>
                </span>
              </div>
            ` : nothing}
            <markdown-renderer data-look=${look} .content=${this._promptText || ''}></markdown-renderer>
          </div>

          ${this._data?.simulation?.src ? html`
            <div class="ep-sim-area ep-sim-card" ?hidden=${!simStateId}>
              ${this._simFailed
                ? html`<media-wait kind="simulation" state="missing" compact></media-wait>`
                : html`
                  <div class="q-sim-host-container" style="touch-action: pan-y;">
                    <div id="ep-sim-host"></div>
                    <media-wait kind="simulation" follow compact></media-wait>
                  </div>
                  ${renderEpisodeControls(this._SceneClass, this._scene, simStateId, {
                    lockAll: readOnly,
                    requestUpdate: () => this.requestUpdate(),
                    lastObservationText: readOnly ? '' : this._lastObsText,
                  })}
                `}
            </div>
          ` : nothing}

          <div class="ep-interact-area">
            ${!readOnly && !confirmed && this._state.phase === 'inline-retry' && this._state.inlineFeedback ? html`
              <div class="ep-inline-note" role="status" data-testid="ep-inline-feedback">
                <markdown-renderer inline fit-math data-look=${look} .content=${locText(this._state.inlineFeedback)}></markdown-renderer>
              </div>
            ` : nothing}

            ${node?.kind === 'choice' ? this._renderChoice(node, readOnly, revTurn?.response) : nothing}
            ${node?.kind === 'multi' ? this._renderMulti(node, readOnly, revTurn?.response) : nothing}
            ${node?.kind === 'order' ? this._renderOrder(node, readOnly, revTurn?.response, confirmed) : nothing}
            ${node?.kind === 'numeric' ? this._renderNumeric(node, readOnly, revTurn) : nothing}
            ${node?.kind === 'confidence' ? this._renderConfidence(node, readOnly, revTurn?.response) : nothing}
            ${node?.kind === 'explain' ? this._renderExplain(readOnly) : nothing}
            ${node?.kind === 'observe' ? this._renderObserve(node, readOnly) : nothing}
            ${node?.kind === 'exit' ? this._renderExit(node) : nothing}
          </div>
        </div>
      </section>
    `;
  }
}

if (!customElements.get('socratic-episode-v1')) {
  customElements.define('socratic-episode-v1', SocraticEpisodeBlock);
}
