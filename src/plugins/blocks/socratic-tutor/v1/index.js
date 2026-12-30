/**
 * <socratic-tutor-v1> — Pre-authored Socratic Tutor block & Mistake-Help drawer
 * plugin (`socratic-tutor@1`).
 *
 * Supports:
 *  - Mode 1 ("remediation"): inline Mistake-Help drawer (or spine block) in
 *    `"socratic"` or `"direct-baseline"` repair mode.
 *  - Mode 2 ("mastery"): full diagnostic + mastery progression with 0–5 Skill
 *    Map drawer, ASCII progress copy, Save/Resume JSON snapshot, and deferred
 *    foundations badge.
 *  - Dual-mode WorkbenchHost (mapped JS `SceneClass` or automatic Declarative
 *    Sandbox Card fallback from `workbenches.json`) with visible `modelBoundaries`.
 *  - All turn types (`choice`, `multi`, `order`, `numeric`, `confidence` via
 *    `<stake-chip>`, `observe`, `axiom`, `semantic-socratic@1` with lazy math
 *    tools + Attempt-2 `fallbackChoices`, and side-by-side `formal-builder`).
 *  - Always-visible zero-shame Agency Bar.
 *  - Non-blocking background model warm-up (`< 16ms` structured render) and
 *    single shared MiniLM + ComputeEngine instance per tab.
 *  - NEVER emits `question:graded`. Zero subject-specific branches.
 */

import { LitElement, html, nothing } from 'lit';
import { LookMixin } from '../../../../core/mixins/LookMixin.js';
import { A11yAnnouncer } from '../../../../core/A11yAnnouncer.js';
import { ErrorReporter } from '../../../../core/ErrorReporter.js';
import { CourseSourceManager } from '../../../../core/CourseSourceManager.js';
import { parseNumericInput } from '../../../../core/math/numericAnswer.js';
import {
  LEVEL_LABELS,
  findNearestWorkingModel,
  renderWorkingModelMessage,
  resolveLocalized,
} from '../../../../core/socratic/socraticGraph.js';
import { SocraticSessionEngine } from '../../../../core/socratic/socraticPolicyEngine.js';
import {
  evaluateSocraticFreeText,
  isSemanticModelReady,
  warmupSocraticModels,
} from '../../../../core/socratic/socraticEvalService.js';
import {
  buildMisconceptionInitEvent,
  createSessionRunId,
  deleteTutorSnapshot,
  deriveDirectBaselineExitEvents,
  deriveSessionExitEvents,
  getDeferredFoundations,
  loadSocraticPack,
  loadTutorSnapshot,
  persistCalibrationEvents,
  saveTutorSnapshot,
} from '../../../../core/socratic/socraticPersistence.js';
import {
  applyWorkbenchPresetToScene,
  destroyWorkbenchScene,
  lookupPresetObservation,
  mountWorkbenchScene,
  renderWorkbenchHost,
} from './workbenchHost.js';
import { socraticTutorStyles } from './styles.js';
import '../../../../core/components/thinking/StakeChip.js';

const STAKE_TO_WORD = { 1: 'low', 2: 'medium', 3: 'high' };
const OPTION_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * Deterministic Fisher-Yates shuffle keyed by session + cell + step so the
 * correct answer is never systematically pinned to choice A, while keeping
 * any `isDontKnow` option pinned at the end.
 */
function shuffleChoiceOptions(options, seedStr) {
  if (!Array.isArray(options) || options.length <= 1) return options || [];
  const main = options.filter((o) => !o?.isDontKnow);
  const tail = options.filter((o) => o?.isDontKnow);
  if (main.length <= 1) return [...main, ...tail];
  let h = 2166136261 >>> 0;
  const s = String(seedStr || '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const arr = [...main];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    const j = h % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return [...arr, ...tail];
}

export class SocraticTutorBlock extends LookMixin(LitElement) {
  static LOOK_RENDERERS = true;

  static schema = {
    $id: 'socratic-tutor@1',
    type: 'object',
    required: ['id', 'type', 'packRef'],
    properties: {
      id: { type: 'string' },
      type: { const: 'socratic-tutor@1' },
      packRef: { type: 'string' },
      mode: { type: 'string', enum: ['mastery', 'remediation'] },
      repairMode: { type: 'string', enum: ['socratic', 'direct-baseline'] },
      targetSkillId: { type: 'string' },
      targetSkills: { type: 'array', items: { type: 'string' } },
      initialMisconceptionId: { type: 'string' },
      returnCheckCellId: { type: 'string' },
      targetMasteryLevel: { type: 'number' },
      learnerFidelityTier: { type: 'number' },
      budgetOverrides: { type: 'object' },
      workbenches: { type: 'object' },
      drawer: { type: 'boolean' },
      hostItemId: { type: 'string' },
    },
  };

  static properties = {
    _loading: { state: true },
    _error: { state: true },
    _prompt: { state: true },
    _lastResult: { state: true },
    _turnFeedback: { state: true },
    _pendingTransition: { state: true },
    _checking: { state: true },
    _drawerOpen: { state: true },
    _saveModalOpen: { state: true },
    _savedJsonText: { state: true },
    _resumeJsonInput: { state: true },
    _resumeError: { state: true },
    _copiedNotice: { state: true },
    _deferredFoundations: { state: true },
    // Draft input states
    _draftChoice: { state: true },
    _draftMulti: { state: true },
    _draftOrder: { state: true },
    _draftNumeric: { state: true },
    _draftUnit: { state: true },
    _numericError: { state: true },
    _draftFreeText: { state: true },
    _draftConfidence: { state: true },
    _formalSelections: { state: true },
    _mathToolsOn: { state: true },
    _mathToolsLoaded: { state: true },
    // Workbench state
    _wbControlValues: { state: true },
    _wbObservedControls: { state: true },
    _wbLastObsText: { state: true },
    _wbSceneFailed: { state: true },
    // Direct baseline state
    _baselineState: { state: true },
    focusMode: { type: Boolean, reflect: true, attribute: 'focus-mode' },
  };

  static styles = [socraticTutorStyles];

  constructor() {
    super();
    this._data = null;
    this._ctx = {};
    this._loading = true;
    this._error = null;
    this._packBundle = null;
    this._pack = null;
    this._packHash = null;
    this._engine = null;
    this._sessionRunId = null;
    this._startedAtMs = 0;
    this._prompt = null;
    this._lastResult = null;
    this._turnFeedback = null;
    this._pendingTransition = null;
    this._checking = false;
    this._drawerOpen = false;
    this._saveModalOpen = false;
    this._savedJsonText = '';
    this._resumeJsonInput = '';
    this._resumeError = '';
    this._copiedNotice = '';
    this._deferredFoundations = [];

    this._draftChoice = null;
    this._draftMulti = [];
    this._draftOrder = [];
    this._draftNumeric = '';
    this._draftUnit = null;
    this._numericError = '';
    this._draftFreeText = '';
    this._draftConfidence = null;
    this._formalSelections = {};
    this._mathToolsOn = false;
    this._mathToolsLoaded = false;

    this._wbControlValues = {};
    this._wbObservedControls = {};
    this._wbLastObsText = '';
    this._wbScene = null;
    this._wbSceneId = null;
    this._wbAppliedKey = null;
    this._wbSceneFailed = false;

    this._baselineState = null;

    // Session tracking for durable calibrationEvents
    this._committedMisconceptions = new Set();
    this._misconceptionOutcomes = {};
    this._detourNodesVisited = [];
    this._hintEscalations = 0;
    this._stepShownAtMs = 0;
    this._exitPersisted = false;
    this._loadSeq = 0;
    this.focusMode = false;
  }

  /** Plugin lifecycle — called synchronously by `mountPlugin.js`. */
  init(data, ctx = {}) {
    this._data = data || {};
    this._ctx = ctx || {};
    if (!this._ctx.previewOnly) {
      // Non-blocking background warm-up; structured turns render immediately (<16ms).
      warmupSocraticModels({ includeMath: false });
    }
    return this._initializeSession();
  }

  setFocusMode(on) {
    this.focusMode = !!on;
  }

  disconnectedCallback() {
    destroyWorkbenchScene(this._wbScene);
    this._wbScene = null;
    this._wbSceneId = null;
    this._wbAppliedKey = null;
    super.disconnectedCallback();
  }

  // ---- LessonEngine / LessonSession Block Contract ----

  isAnswered() {
    if (this._data?.repairMode === 'direct-baseline') {
      return Boolean(this._baselineState?.completed);
    }
    return this._prompt?.status === 'completed';
  }

  // `done` = "no shell-steppable beats left" (LessonSession/LessonEngine contract), NOT
  // "session finished": the tutor advances only through its own in-card buttons and
  // advanceStep() never consumes a shell Next, so it is always `done`. Reporting
  // done:false mid-session made the shell skip the isAnswered() gate: classic Next left
  // the block with no skip confirm, and Focus tap-to-advance (needsAnswer stayed false)
  // jumped straight past the whole session.
  stepState() {
    const turn = this._prompt?.turnIndex ?? (this._baselineState?.turnsTaken ?? 0);
    return { step: turn, steps: turn + 1, done: true };
  }

  /** Shell skip confirm wording: a multi-turn session is an activity, not one question. */
  skipConfirmKind() {
    return 'activity';
  }

  advanceStep() {
    return false;
  }

  retreatStep() {
    return false;
  }

  async onSkip() {
    if (this._exitPersisted || !this._pack) return;
    await this._flushExitTelemetry({ skipped: true });
  }

  // ---- Helpers ----

  _locale() {
    return this._ctx?.locale || 'en';
  }

  _isPreview() {
    return Boolean(
      this._ctx?.isPreview
      || this._ctx?.previewOnly
      || (typeof window !== 'undefined' && (
        window.location.search.includes('preview=true')
        || window.location.hash.includes('preview=true')
      ))
    );
  }

  _mode() {
    if (this._data?.mode === 'mastery' || this._data?.mode === 'remediation') {
      return this._data.mode;
    }
    return this._data?.drawer ? 'remediation' : 'mastery';
  }

  _repairMode() {
    return this._data?.repairMode === 'direct-baseline' ? 'direct-baseline' : 'socratic';
  }

  _entryKey() {
    if (this._data?.id) return this._data.id;
    if (this._mode() === 'remediation') {
      return `${this._data?.hostItemId || 'item'}:${this._data?.targetSkillId || 'skill'}`;
    }
    return 'mastery';
  }

  _bundleId() {
    return this._ctx?.bundleId
      || CourseSourceManager.deriveBundleId(this._data?.packRef)
      || 'local';
  }

  // ---- Async Pack Load & Session Initialization ----

  async _initializeSession() {
    const seq = ++this._loadSeq;
    this._loading = true;
    this._error = null;
    this._exitPersisted = false;

    try {
      const resolveAsset = typeof this._ctx?.resolveAsset === 'function'
        ? this._ctx.resolveAsset
        : (relPath) => CourseSourceManager.resolveRef(relPath, this._ctx?.bundleId ?? null);

      const loaded = await loadSocraticPack(this._data.packRef, resolveAsset, {
        loadJson: this._ctx?.loadJson,
        bundleId: this._ctx?.bundleId ?? null,
      });
      if (seq !== this._loadSeq) return;

      this._packBundle = loaded;
      this._pack = loaded.pack;
      this._packHash = loaded.packHash;
      this._startedAtMs = Date.now();

      // Load deferred foundations badge in background (non-blocking)
      if (!this._isPreview() && this._ctx?.profileId) {
        getDeferredFoundations(this._ctx.profileId, { store: this._ctx?.store })
          .then((list) => {
            if (seq === this._loadSeq) this._deferredFoundations = list;
          })
          .catch(() => {});
      }

      // Direct-baseline active-control arm (Mode 1 remediation only)
      if (this._mode() === 'remediation' && this._repairMode() === 'direct-baseline') {
        await this._initDirectBaseline(seq);
        return;
      }

      // Build SocraticSessionEngine with shared on-device evaluator DI
      const evaluateFreeText = typeof this._ctx?.evaluateFreeText === 'function'
        ? this._ctx.evaluateFreeText
        : (answerText, itemSpec, options) => evaluateSocraticFreeText(answerText, itemSpec, options);

      this._engine = new SocraticSessionEngine(this._pack, {
        locale: this._locale(),
        evaluateFreeText,
      });

      // Attempt resumable snapshot restore when non-preview & profileId present
      let restored = false;
      if (!this._isPreview() && this._ctx?.profileId) {
        try {
          const snapRes = await loadTutorSnapshot({
            profileId: this._ctx.profileId,
            bundleId: this._bundleId(),
            packId: this._pack.manifest.packId,
            entryKey: this._entryKey(),
            currentPackHash: this._packHash,
          }, this._ctx?.store);
          if (snapRes.hit && snapRes.snapshot?.engineState) {
            this._sessionRunId = snapRes.snapshot.sessionRunId || createSessionRunId();
            this._prompt = this._engine.resumeFromState(snapRes.snapshot.engineState);
            restored = true;
          }
        } catch {
          restored = false;
        }
      }

      if (!restored) {
        this._sessionRunId = createSessionRunId();
        if (this._mode() === 'remediation') {
          const targetSkillId = this._data.targetSkillId || this._pack.topoOrder[0];
          this._prompt = this._engine.startRemediation({
            targetSkillId,
            initialMisconceptionId: this._data.initialMisconceptionId || null,
            hostItemId: this._data.hostItemId || this._data.id || null,
            returnCheckCellId: this._data.returnCheckCellId || null,
            learnerFidelityTier: this._data.learnerFidelityTier ?? null,
            budgetOverrides: this._data.budgetOverrides || null,
          });
          if (this._data.initialMisconceptionId) {
            await this._recordMisconceptionCommitment(
              this._data.initialMisconceptionId,
              this._data.hostItemId || this._prompt?.cellId || null,
              this._data.initialConfidence ?? null,
            );
          }
        } else {
          const targetSkillIds = Array.isArray(this._data.targetSkills) && this._data.targetSkills.length
            ? this._data.targetSkills
            : this._pack.topoOrder;
          const res = this._engine.startMastery({
            targetSkillIds,
            learnerFidelityTier: this._data.learnerFidelityTier ?? 3,
            targetMasteryLevel: this._data.targetMasteryLevel ?? 4,
            budgetOverrides: this._data.budgetOverrides || null,
          });
          this._prompt = res?.prompt || this._engine.getCurrentPrompt();
          this._lastResult = res;
        }
        await this._persistCurrentSnapshot();
      }

      this._resetDraftsForPrompt(this._prompt);
      this._loading = false;
      this.requestUpdate();
      this.onStepChange?.();
      await this.updateComplete;
      if (seq === this._loadSeq) {
        await this._syncWorkbenchScene();
      }
    } catch (err) {
      if (seq !== this._loadSeq) return;
      this._loading = false;
      this._error = err?.message || 'Could not load Socratic tutor pack.';
      ErrorReporter.reportError(err, { component: 'socratic-tutor@1', op: 'initializeSession' });
    }
  }

  async _initDirectBaseline(seq) {
    this._sessionRunId = createSessionRunId();
    const targetSkillId = this._data.targetSkillId || this._pack.topoOrder[0];
    const targetSkill = this._pack.skillsById.get(targetSkillId) || null;
    const returnCellId = this._data.returnCheckCellId
      || (this._pack.cellsBySkill.get(targetSkillId) || []).find((c) => c.cellKind === 'check')?.id
      || null;
    const returnCell = returnCellId ? this._pack.cellsById.get(returnCellId) : null;
    const step = returnCell?.steps?.[0] || null;

    // Build concise direct explanation from target cell's hints.conciseExplanation
    // (+ temporaryWorkingModel validity conditions when applicable)
    let explanation = step?.hints?.conciseExplanation
      ? resolveLocalized(step.hints.conciseExplanation, this._locale())
      : '';
    if (!explanation) {
      const refuteCell = (this._pack.cellsBySkill.get(targetSkillId) || [])
        .find((c) => c.cellKind === 'refute' || c.cellKind === 'discover');
      const hintStep = refuteCell?.steps?.find((s) => s?.hints?.conciseExplanation);
      if (hintStep) {
        explanation = resolveLocalized(hintStep.hints.conciseExplanation, this._locale());
      }
    }
    const foundWm = findNearestWorkingModel(this._pack, targetSkillId, targetSkillId);
    const workingModelNote = foundWm?.workingModel
      ? renderWorkingModelMessage(foundWm.workingModel, this._locale())
      : '';

    this._baselineState = {
      targetSkillId,
      skillTitle: targetSkill ? resolveLocalized(targetSkill.title, this._locale()) : targetSkillId,
      initialMisconceptionId: this._data.initialMisconceptionId || null,
      explanation,
      workingModelNote,
      returnCell,
      step,
      turnsTaken: 0,
      completed: false,
      returnCheckPassed: false,
      feedback: null,
    };

    if (this._data.initialMisconceptionId) {
      await this._recordMisconceptionCommitment(
        this._data.initialMisconceptionId,
        this._data.hostItemId || returnCellId || null,
        this._data.initialConfidence ?? null,
      );
    }

    this._resetDraftsForStep(step);
    this._loading = false;
    this.requestUpdate();
    this.onStepChange?.();
    if (seq === this._loadSeq) {
      await this.updateComplete;
    }
  }

  // ---- Draft & Math Tools Helpers ----

  _resetDraftsForPrompt(prompt) {
    this._stepShownAtMs = Date.now();
    this._draftChoice = null;
    this._draftMulti = [];
    this._draftNumeric = '';
    this._numericError = '';
    this._draftFreeText = '';
    this._draftConfidence = null;
    this._formalSelections = {};
    this._wbLastObsText = '';
    this._wbObservedControls = {};

    const inter = prompt?.interaction;
    this._draftUnit = Array.isArray(inter?.units) && inter.units.length ? inter.units[0] : null;
    this._draftOrder = inter?.kind === 'order' && Array.isArray(inter.items)
      ? inter.items.map((it) => it.id)
      : [];

    const wbSpec = this._activeWorkbenchSpec(prompt);
    if (wbSpec) {
      const wb = this._pack?.workbenchesById?.get(wbSpec.workbenchId);
      const preset = wb?.presets?.[wbSpec.presetId];
      this._wbControlValues = { ...(preset?.params || {}) };
    } else {
      this._wbControlValues = {};
    }

    const isMathStep = inter?.kind === 'semantic-socratic@1'
      && inter?.mode !== 'fallbackChoices'
      && (
        inter?.itemSpec?.answerMode === 'math'
        || (inter?.itemSpec?.rubric || []).some((r) => Boolean(r?.expectedMath))
      );
    this._mathToolsOn = Boolean(isMathStep);
    if (isMathStep && !this._mathToolsLoaded) {
      this._ensureMathToolsLoaded();
    }
  }

  _resetDraftsForStep(step) {
    this._resetDraftsForPrompt(step ? { interaction: { mode: 'default', ...(step.interaction || {}) } } : null);
  }

  async _ensureMathToolsLoaded() {
    if (this._mathToolsLoaded) return;
    try {
      await Promise.all([
        import('../../../questions/semantic-descriptive/v1/components/symbol-toolbar.js'),
        import('../../../questions/semantic-descriptive/v1/components/equation-composer.js'),
      ]);
      this._mathToolsLoaded = true;
      this.requestUpdate();
    } catch {
      // Optional enhancement: plain textarea always remains usable
    }
  }

  _spliceIntoFreeText(insert) {
    const ta = this.renderRoot?.querySelector('textarea.st-textarea');
    const start = ta?.selectionStart ?? this._draftFreeText.length;
    const end = ta?.selectionEnd ?? this._draftFreeText.length;
    this._draftFreeText = this._draftFreeText.slice(0, start) + insert + this._draftFreeText.slice(end);
    this.updateComplete.then(() => {
      const el = this.renderRoot?.querySelector('textarea.st-textarea');
      if (!el) return;
      el.focus();
      const pos = start + insert.length;
      el.setSelectionRange?.(pos, pos);
    });
  }

  // ---- Workbench Scene Synchronization ----

  _activeWorkbenchSpec(prompt = this._prompt) {
    if (!prompt) return null;
    const inter = prompt.interaction;
    if (inter?.kind === 'observe' && inter.workbenchId) {
      return { workbenchId: inter.workbenchId, presetId: inter.presetId, isObserve: true, readOnly: false, params: null };
    }
    if (prompt.workbench?.workbenchId) {
      return {
        workbenchId: prompt.workbench.workbenchId,
        presetId: prompt.workbench.presetId,
        isObserve: false,
        readOnly: Boolean(prompt.workbench.readOnly),
        params: prompt.workbench.params || null,
      };
    }
    return null;
  }

  _effectiveWorkbenchPreset(wbSpec) {
    if (!wbSpec) return null;
    const wb = this._pack?.workbenchesById?.get(wbSpec.workbenchId);
    const base = wb?.presets?.[wbSpec.presetId] || null;
    if (!base) return null;
    if (wbSpec.isObserve && !wbSpec.params && !wbSpec.readOnly) return base;
    return {
      ...base,
      readOnly: Boolean(wbSpec.readOnly),
      interactiveControls: wbSpec.readOnly ? [] : (base.interactiveControls || []),
      params: {
        ...(base.params || {}),
        ...(wbSpec.params || {}),
        ...(wbSpec.readOnly ? { hideSpoilers: true } : {}),
      },
    };
  }

  async _syncWorkbenchScene() {
    const wbSpec = this._activeWorkbenchSpec();
    if (!wbSpec) {
      if (this._wbScene) {
        destroyWorkbenchScene(this._wbScene);
        this._wbScene = null;
        this._wbSceneId = null;
        this._wbAppliedKey = null;
      }
      return;
    }

    const wbId = wbSpec.workbenchId;
    const preset = this._effectiveWorkbenchPreset(wbSpec);
    const src = preset?.sceneSrc || this._data?.workbenches?.[wbId];
    if (!src) return;

    const hostEl = this.renderRoot?.getElementById('st-wb-sim-host');
    if (!hostEl) return;

    const nextKey = `${this._prompt?.cellId || ''}|${this._prompt?.stepId || ''}|${wbId}|${wbSpec.presetId || ''}|${src}`;
    if (this._wbScene && this._wbSceneId === wbId && this._wbSceneSrc === src && this._wbScene.container === hostEl) {
      // Only re-apply preset baseline when entering a new step/preset — NEVER overwrite
      // the learner's live interaction state on the same observe step!
      if (this._wbAppliedKey !== nextKey) {
        applyWorkbenchPresetToScene(this._wbScene, preset, wbSpec.presetId);
        this._wbAppliedKey = nextKey;
      }
      return;
    }

    destroyWorkbenchScene(this._wbScene);
    this._wbScene = null;
    this._wbSceneSrc = null;
    this._wbAppliedKey = null;
    this._wbSceneFailed = false;
    try {
      const { scene } = await mountWorkbenchScene(hostEl, src, this._ctx?.bundleId ?? null, {
        preset,
        presetId: wbSpec.presetId,
        requestUiUpdate: () => this.requestUpdate(),
        onLearnerObservation: (controlId, value) => {
          const curSpec = this._activeWorkbenchSpec();
          const curWb = this._pack?.workbenchesById?.get(curSpec?.workbenchId);
          const curPreset = curWb?.presets?.[curSpec?.presetId] || preset;
          const obsText = lookupPresetObservation(curPreset, controlId, value, this._locale());
          if (obsText) A11yAnnouncer.announce(obsText);
          this._onWorkbenchInteract(controlId, value, obsText);
        },
      });
      this._wbScene = scene;
      this._wbSceneId = wbId;
      this._wbSceneSrc = src;
      this._wbAppliedKey = nextKey;
      this.requestUpdate();
    } catch (err) {
      this._wbSceneFailed = true;
      ErrorReporter.reportError(err, { component: 'socratic-tutor@1', op: 'mountWorkbenchScene', wbId });
      this.requestUpdate();
    }
  }

  // ---- Persistence & Two-Phase Misconception Tracking ----

  async _recordMisconceptionCommitment(mcId, sourceNodeId, confidence) {
    if (!mcId || this._committedMisconceptions.has(mcId)) return;
    this._committedMisconceptions.add(mcId);
    if (!this._misconceptionOutcomes[mcId]) {
      this._misconceptionOutcomes[mcId] = {
        resolvedViaRefute: false,
        unassistedVerificationPassed: false,
        verificationCellId: null,
        postObservationScaffolds: [],
      };
    }
    if (this._isPreview()) return;
    const ev = buildMisconceptionInitEvent({
      sessionRunId: this._sessionRunId,
      packId: this._pack?.manifest?.packId || 'unknown',
      packHash: this._packHash,
      misconceptionId: mcId,
      sourceNodeId,
      confidence,
      questionKey: this._ctx?.questionKey ?? null,
    });
    await persistCalibrationEvents(this._ctx?.profileId, [ev], {
      bundleId: this._ctx?.bundleId ?? null,
      lessonId: this._ctx?.lessonId ?? null,
      chapterId: this._ctx?.chapterId ?? null,
      ref: this._data?.id ?? this._pack?.manifest?.packId ?? null,
      logCalibration: this._ctx?.logCalibration,
    }, this._ctx?.writeCalibration);
  }

  async _persistCurrentSnapshot() {
    if (this._isPreview() || !this._ctx?.profileId || !this._engine || !this._pack) return;
    try {
      await saveTutorSnapshot({
        profileId: this._ctx.profileId,
        bundleId: this._bundleId(),
        packId: this._pack.manifest.packId,
        entryKey: this._entryKey(),
        sessionRunId: this._sessionRunId,
        packHash: this._packHash,
        mode: this._mode(),
        repairMode: this._repairMode(),
        engineState: this._engine.exportState(),
      }, this._ctx?.store);
    } catch (err) {
      ErrorReporter.reportError(err, { component: 'socratic-tutor@1', op: 'saveTutorSnapshot' });
    }
  }

  async _flushExitTelemetry({ skipped = false } = {}) {
    if (this._exitPersisted || !this._pack) return;
    this._exitPersisted = true;
    const elapsedMs = Math.max(0, Date.now() - this._startedAtMs);

    let events = [];
    if (this._repairMode() === 'direct-baseline' && this._baselineState) {
      events = deriveDirectBaselineExitEvents({
        pack: this._pack,
        sessionRunId: this._sessionRunId,
        packHash: this._packHash,
        hostItemId: this._data?.hostItemId ?? this._data?.id ?? null,
        questionKey: this._ctx?.questionKey ?? null,
        targetSkillId: this._baselineState.targetSkillId,
        initialMisconceptionId: this._baselineState.initialMisconceptionId,
        returnCheckCellId: this._baselineState.returnCell?.id ?? null,
        returnCheckPassed: Boolean(this._baselineState.returnCheckPassed),
        workingModelUsed: Boolean(this._baselineState.workingModelNote),
        elapsedMs,
        turnsTaken: this._baselineState.turnsTaken,
        optOuts: skipped ? ['skip'] : [],
      });
    } else if (this._engine) {
      events = deriveSessionExitEvents({
        pack: this._pack,
        engineState: this._engine.exportState(),
        sessionRunId: this._sessionRunId,
        packHash: this._packHash,
        mode: this._mode(),
        repairMode: this._repairMode(),
        hostItemId: this._data?.hostItemId ?? this._data?.id ?? null,
        questionKey: this._ctx?.questionKey ?? null,
        entrySkillId: this._data?.targetSkillId ?? this._pack.topoOrder?.[0] ?? null,
        initialMisconceptionId: this._data?.initialMisconceptionId ?? null,
        elapsedMs,
        hintEscalations: this._hintEscalations,
        detourNodesVisited: this._detourNodesVisited,
        committedMisconceptions: [...this._committedMisconceptions],
        misconceptionOutcomes: this._misconceptionOutcomes,
      });
    }

    if (!this._isPreview()) {
      await persistCalibrationEvents(this._ctx?.profileId, events, {
        bundleId: this._ctx?.bundleId ?? null,
        lessonId: this._ctx?.lessonId ?? null,
        chapterId: this._ctx?.chapterId ?? null,
        ref: this._data?.id ?? this._pack?.manifest?.packId ?? null,
        logCalibration: this._ctx?.logCalibration,
      }, this._ctx?.writeCalibration);

      if (!skipped && this._ctx?.profileId) {
        try {
          await deleteTutorSnapshot({
            profileId: this._ctx.profileId,
            bundleId: this._bundleId(),
            packId: this._pack.manifest.packId,
            entryKey: this._entryKey(),
          }, this._ctx?.store);
        } catch { /* best-effort */ }
      }
    }

    if (!skipped) {
      const detail = {
        sessionRunId: this._sessionRunId,
        packId: this._pack.manifest.packId,
        mode: this._mode(),
        repairMode: this._repairMode(),
        returnCheckPassed: this._repairMode() === 'direct-baseline'
          ? Boolean(this._baselineState?.returnCheckPassed)
          : Boolean(this._engine?.state?.remediation?.returnCheckPassed),
      };
      this._ctx?.onComplete?.(detail);
      this.dispatchEvent(new CustomEvent('socratic-tutor:complete', {
        bubbles: true,
        composed: true,
        detail,
      }));
    }
  }

  // ---- Turn Submission Handlers ----

  async _submitToEngine(payload, { isFreeText = false } = {}) {
    if (!this._engine || this._checking) return;
    const prevPrompt = this._prompt;
    const prevCellKind = prevPrompt?.cellKind;
    const prevCellId = prevPrompt?.cellId;
    const prevStepId = prevPrompt?.stepId;
    const prevMisconceptionId = prevPrompt?.misconceptionId;
    const prevCellObj = prevCellId ? this._pack?.cellsById?.get(prevCellId) : null;
    const prevStepObj = prevCellObj?.steps?.find((s) => s.id === prevStepId) || null;
    const prevExplanation = prevStepObj?.hints?.conciseExplanation
      ? resolveLocalized(prevStepObj.hints.conciseExplanation, this._locale())
      : '';
    const confidenceWord = this._draftConfidence ? STAKE_TO_WORD[this._draftConfidence] : null;

    if (isFreeText && !isSemanticModelReady()) {
      this._checking = true;
      this.requestUpdate();
    } else if (isFreeText) {
      this._checking = true;
    }

    try {
      const dwellMs = Math.max(0, Date.now() - this._stepShownAtMs);
      const input = typeof payload === 'string'
        ? payload
        : {
            ...payload,
            dwellMs,
            ...(confidenceWord ? { confidence: confidenceWord } : {}),
          };
      const res = await this._engine.submit(input);
      const nextPrompt = res?.prompt || this._engine.getCurrentPrompt();
      const feedback = this._deriveTurnFeedback(res, {
        prevPrompt,
        prevExplanation,
        isFreeText,
        payload,
      });

      const cellOrStepChanged = nextPrompt?.cellId !== prevCellId
        || nextPrompt?.stepId !== prevPrompt?.stepId
        || nextPrompt?.status !== prevPrompt?.status;
      const stepChanged = cellOrStepChanged
        || nextPrompt?.interaction?.mode !== prevPrompt?.interaction?.mode;

      // On observe steps with a mounted visual SceneClass, pause briefly when all required
      // observations finish so the learner sees the final animated state before moving on.
      if (prevPrompt?.interaction?.kind === 'observe' && this._wbScene && cellOrStepChanged && res?.event !== 'STATE_SAVED') {
        const obsNote = (Array.isArray(res?.observations) && res.observations[res.observations.length - 1])
          || this._wbLastObsText
          || 'Take a look at what changed, then continue.';
        this._lastResult = res;
        this._turnFeedback = null;
        this._pendingTransition = {
          nextPrompt,
          nextResult: res,
          prevPrompt,
          revealAction: null,
          feedback: {
            tone: 'info',
            title: 'Observation complete',
            detail: obsNote,
          },
        };
        this.requestUpdate();
        return;
      }

      // If the answered question has a companion workbench with a `revealAction`,
      // pause on the explanation so the learner watches the animated causal change
      // before advancing to the next question (never on same-step hint/fallback modes).
      const revealAction = typeof payload === 'object' ? prevPrompt?.workbench?.revealAction : null;
      if (revealAction && cellOrStepChanged && res?.event !== 'STATE_SAVED') {
        this._lastResult = res;
        this._turnFeedback = null;
        this._pendingTransition = {
          nextPrompt,
          nextResult: res,
          prevPrompt,
          revealAction,
          feedback: feedback || {
            tone: 'info',
            title: 'Here’s what changes',
            detail: prevExplanation || '',
          },
        };
        this.requestUpdate();
        await this.updateComplete;
        if (this._wbScene && prevPrompt?.workbench?.workbenchId) {
          const wb = this._pack?.workbenchesById?.get(prevPrompt.workbench.workbenchId);
          const base = wb?.presets?.[prevPrompt.workbench.presetId] || {};
          applyWorkbenchPresetToScene(this._wbScene, {
            ...base,
            interactiveControls: [],
            params: {
              ...(base.params || {}),
              ...(prevPrompt.workbench.params || {}),
              revealAction,
              ledgerAction: revealAction,
              hideActions: true,
              showReplay: true,
              animateFromCurrent: true,
            },
          }, prevPrompt.workbench.presetId);
        }
        return;
      }

      this._lastResult = res;
      this._prompt = nextPrompt;
      this._turnFeedback = feedback;

      // Track telemetry signals for two-phase misconception persistence & audit
      if (res?.event === 'HINT_LADDER') {
        this._hintEscalations += 1;
        if (res.hintLevel >= 3) {
          for (const mcId of this._committedMisconceptions) {
            this._misconceptionOutcomes[mcId]?.postObservationScaffolds.push('direct-explanation');
          }
        }
      }
      if (res?.event === 'DIRECT_EXPLANATION' || res?.command === 'just-tell-me') {
        for (const mcId of this._committedMisconceptions) {
          this._misconceptionOutcomes[mcId]?.postObservationScaffolds.push('just-tell-me');
        }
      }
      if (res?.event === 'DETOUR_PUSHED' && res.cellId) {
        this._detourNodesVisited.push(res.cellId);
      }

      // Detect newly committed misconceptions from fork/check/semantic-socratic@1
      const detectedMcs = [];
      if (res?.evalResult?.matchedMisconceptions?.length) {
        for (const m of res.evalResult.matchedMisconceptions) {
          if (m?.misconceptionId) detectedMcs.push(m.misconceptionId);
        }
      }
      if (res?.targetMisconceptionId) detectedMcs.push(res.targetMisconceptionId);
      if (typeof payload === 'object' && payload?.optionId && prevPrompt?.interaction?.options) {
        const chosen = prevPrompt.interaction.options.find((o) => o.id === payload.optionId);
        if (chosen?.misconceptionId) detectedMcs.push(chosen.misconceptionId);
        if (Array.isArray(chosen?.misconceptionIds)) detectedMcs.push(...chosen.misconceptionIds);
        if (chosen?.route?.targetMisconceptionId) detectedMcs.push(chosen.route.targetMisconceptionId);
      }
      for (const mcId of detectedMcs) {
        await this._recordMisconceptionCommitment(mcId, prevCellId, confidenceWord);
      }

      // Track refute completion + unassisted verification pass
      if (prevCellKind === 'refute' && prevMisconceptionId && this._prompt?.cellId !== prevCellId) {
        if (this._misconceptionOutcomes[prevMisconceptionId]) {
          this._misconceptionOutcomes[prevMisconceptionId].resolvedViaRefute = true;
        }
      }
      if (
        (prevPrompt?.isReturnCheck || prevCellKind === 'check')
        && (res?.event === 'SESSION_COMPLETE' || res?.event === 'CELL_STARTED' || res?.event === 'EDGE_CASE_TWIST' || res?.event === 'FORMAL_BUILDER_LAUNCHED')
      ) {
        const unassisted = (prevPrompt?.stepAttempts ?? 0) === 0;
        for (const mcId of this._committedMisconceptions) {
          const out = this._misconceptionOutcomes[mcId];
          if (out && unassisted) {
            out.unassistedVerificationPassed = true;
            out.verificationCellId = prevCellId;
          }
        }
      }

      if (res?.event === 'STATE_SAVED' && res.serialized) {
        this._savedJsonText = res.serialized;
        this._saveModalOpen = true;
      }

      if (this._prompt?.status === 'completed') {
        await this._flushExitTelemetry({ skipped: false });
      } else {
        await this._persistCurrentSnapshot();
      }

      if (stepChanged) {
        this._resetDraftsForPrompt(this._prompt);
      }

      this.requestUpdate();
      this.onStepChange?.();
      await this.updateComplete;
      await this._syncWorkbenchScene();

      if (this._prompt?.promptText && stepChanged) {
        A11yAnnouncer.announce(this._prompt.promptText);
      }
    } catch (err) {
      ErrorReporter.reportError(err, { component: 'socratic-tutor@1', op: 'submit' });
      const hasFallback = isFreeText
        && Array.isArray(prevPrompt?.interaction?.itemSpec?.fallbackChoices || prevPrompt?.interaction?.fallbackChoices)
        && (prevPrompt?.interaction?.itemSpec?.fallbackChoices || prevPrompt?.interaction?.fallbackChoices || []).length > 0;
      const stepFallback = prevStepObj?.interaction?.fallbackChoices;
      this._turnFeedback = {
        tone: 'error',
        title: isFreeText ? 'Could not check your written answer on-device' : 'Something went wrong checking your answer',
        detail: isFreeText
          ? 'The local language model is unavailable in this view. You can switch to the guided choices below to keep going.'
          : (err?.message || 'Please try again.'),
        offerFallback: Boolean(hasFallback || (Array.isArray(stepFallback) && stepFallback.length > 0)),
      };
    } finally {
      this._checking = false;
      this.requestUpdate();
    }
  }

  _buildRubricFeedback(res, prevPrompt) {
    const ptsMap = res?.evalResult?.conceptual?.points;
    const rubric = prevPrompt?.interaction?.itemSpec?.rubric;
    if (!ptsMap || !Array.isArray(rubric) || !rubric.length) return [];
    const locale = this._locale();
    return rubric.map((r) => {
      const rr = ptsMap[r.id] || {};
      const status = rr.status === 'addressed'
        ? 'addressed'
        : (rr.status === 'partial' ? 'partial' : 'missing');
      const label = r.label
        ? resolveLocalized(r.label, locale)
        : (r.description
          ? resolveLocalized(r.description, locale)
          : String(r.id || '')
              .replace(/[-_]+/g, ' ')
              .replace(/^\w/, (c) => c.toUpperCase()));
      const probe = status !== 'addressed' && r.probe
        ? resolveLocalized(r.probe, locale)
        : '';
      return { id: r.id, label, status, probe };
    });
  }

  _deriveTurnFeedback(res, { prevPrompt, prevExplanation, isFreeText, payload }) {
    if (!res || typeof payload === 'string') return null;
    const ev = res.event;
    if (ev === 'DIRECT_EXPLANATION' || ev === 'STATE_SAVED' || ev === 'OBSERVATION_RECORDED') {
      return null;
    }
    const rubricItems = isFreeText ? this._buildRubricFeedback(res, prevPrompt) : [];
    if (ev === 'HINT_LADDER') {
      const er = res.evalResult || null;
      const missingProbe = er?.conceptual?.nextMissingProbe || '';
      const addressedCount = er?.conceptual?.addressedCount ?? 0;
      if (isFreeText) {
        if (er?.routingSignal === 'MISCONCEPTION_MATCH' || er?.routingSignal === 'SHOTGUN_CONTRADICTION') {
          return {
            tone: 'incorrect',
            title: 'Not quite — let’s double-check that',
            detail: missingProbe || 'Your explanation mixes up one of the key roles. Check the hint below and try again.',
            rubricItems,
          };
        }
        if (addressedCount > 0 && missingProbe) {
          return {
            tone: 'info',
            title: 'Almost there — one part is still missing',
            detail: missingProbe,
            rubricItems,
          };
        }
        return {
          tone: 'incorrect',
          title: res.switchedToFallbackChoices
            ? 'Not quite yet — let’s narrow it down'
            : 'Not quite yet — try refining your explanation',
          detail: missingProbe || (res.switchedToFallbackChoices
            ? 'Use the hint below and choose the statement that best matches.'
            : 'Check the hint below and try putting it in your own words.'),
          rubricItems,
        };
      }
      return {
        tone: 'incorrect',
        title: res.hintLevel >= 3 ? 'Let’s lock in the key idea' : 'Not quite — try again',
        detail: res.hintLevel >= 3
          ? 'Review the explanation below, then try the quick check.'
          : 'Use the hint below to narrow down your answer.',
      };
    }
    if (prevPrompt?.interaction?.kind === 'observe') {
      return null;
    }
    if (prevPrompt?.commitOnly || prevPrompt?.phase === 'consequence-commit' || res.commitOnly) {
      return {
        tone: 'info',
        title: 'Prediction locked in',
        detail: 'Now test your prediction on the sandbox below to see what actually happens.',
      };
    }
    if (ev === 'DETOUR_PUSHED' || ev === 'LOCAL_REFUTE_STARTED') {
      return {
        tone: 'incorrect',
        title: 'Let’s test that idea together',
        detail: 'Your answer points to a very common trap — let’s inspect how it actually works step by step.',
        rubricItems,
      };
    }
    if (ev === 'DIAGNOSTIC_PROBE' || ev === 'DIAGNOSTIC_NEXT' || ev === 'DIAGNOSTIC_COMPLETE') {
      if (res.lastDiagnosticPassed === true) {
        return {
          tone: 'correct',
          title: '✓ Correct!',
          detail: prevExplanation || 'Nice — you already have a solid grasp of this step.',
          rubricItems,
        };
      }
      if (res.lastDiagnosticPassed === false) {
        return {
          tone: 'info',
          title: 'Noted — let’s keep checking',
          detail: prevExplanation
            ? `${prevExplanation} We’ll build this step by step right after the quick check.`
            : 'We’ll come back and build this idea step by step once the quick check finishes.',
          rubricItems,
        };
      }
      return null;
    }
    if (ev === 'RETURN_CHECK' && prevPrompt?.cellKind === 'fork') {
      return {
        tone: 'info',
        title: 'Got it — quick check',
        detail: prevExplanation || 'Let’s verify this with one quick check.',
        rubricItems,
      };
    }
    if (ev === 'SESSION_COMPLETE' && (res.passed === false || res.returnToLessonReady === false)) {
      return {
        tone: 'info',
        title: 'Here is the key idea',
        detail: prevExplanation || 'Review this explanation carefully — we’ll check this concept again soon.',
        rubricItems,
      };
    }
    const isUnfailedCompletion = res.passed !== false && !res.temporaryWorkingModel && !res.workingModelBanner;
    if (
      res.passed === true
      || (isUnfailedCompletion && (
        ev === 'EDGE_CASE_TWIST'
        || ev === 'FORMAL_BUILDER_LAUNCHED'
        || ev === 'SYNTHESIS_STARTED'
        || ev === 'SESSION_COMPLETE'
        || ev === 'DETOUR_UNWOUND'
        || ev === 'RETURN_CHECK'
        || (ev === 'CELL_STARTED' && prevPrompt?.cellKind === 'check' && !res.targetMisconceptionId)
      ))
      || (ev === 'STEP_ADVANCED' && res.passed === true)
    ) {
      return {
        tone: 'correct',
        title: isFreeText ? '✓ Strong explanation!' : '✓ Correct!',
        detail: prevExplanation || 'Great reasoning — moving to the next step.',
        rubricItems,
      };
    }
    return null;
  }

  async _commitPendingTransition() {
    const pt = this._pendingTransition;
    if (!pt) return;
    this._pendingTransition = null;
    this._lastResult = pt.nextResult;
    this._prompt = pt.nextPrompt;
    this._turnFeedback = null;
    if (this._prompt?.status === 'completed') {
      await this._flushExitTelemetry({ skipped: false });
    } else {
      await this._persistCurrentSnapshot();
    }
    this._resetDraftsForPrompt(this._prompt);
    this.requestUpdate();
    this.onStepChange?.();
    await this.updateComplete;
    await this._syncWorkbenchScene();
    if (this._prompt?.promptText) {
      A11yAnnouncer.announce(this._prompt.promptText);
    }
  }

  _activateFallbackChoices() {
    if (!this._engine) return;
    this._engine.state.activeInputMode = 'fallbackChoices';
    this._engine.state.usedFallbackOnCurrentStep = true;
    this._prompt = this._engine.getCurrentPrompt();
    this._turnFeedback = {
      tone: 'info',
      title: 'Switched to multiple-choice options',
      detail: 'Pick the option that best matches your reasoning.',
    };
    this._resetDraftsForPrompt(this._prompt);
    this.requestUpdate();
  }

  async _submitDirectBaseline() {
    const bs = this._baselineState;
    if (!bs || bs.completed || !bs.step || this._checking) return;
    const inter = bs.step.interaction || {};
    let passed = false;

    if (inter.kind === 'semantic-socratic@1') {
      const text = this._draftFreeText.trim();
      if (!text) return;
      this._checking = true;
      this.requestUpdate();
      try {
        const evaluateFreeText = typeof this._ctx?.evaluateFreeText === 'function'
          ? this._ctx.evaluateFreeText
          : (ans, spec, opts) => evaluateSocraticFreeText(ans, spec, opts);
        const evalRes = await evaluateFreeText(text, inter.itemSpec, { attempt: bs.turnsTaken + 1 });
        passed = evalRes?.routingSignal === 'CONCEPTUAL_PASS';
      } finally {
        this._checking = false;
      }
    } else if (inter.kind === 'choice') {
      if (!this._draftChoice) return;
      const correctId = inter.correctOptionId || inter.options?.find((o) => o.correct)?.id;
      passed = this._draftChoice === correctId;
    } else {
      passed = true;
    }

    bs.turnsTaken += 1;
    bs.returnCheckPassed = passed;
    bs.completed = true;
    bs.feedback = passed
      ? 'Nice — you applied the rule cleanly. Ready to return to the lesson.'
      : 'Good try — keep the direct takeaway in mind as you continue the lesson.';
    this._baselineState = { ...bs };
    await this._flushExitTelemetry({ skipped: false });
    this.requestUpdate();
    this.onStepChange?.();
  }

  _onWorkbenchInteract(controlId, value, obsText) {
    this._wbControlValues = { ...this._wbControlValues, [controlId]: value };
    if (obsText) this._wbLastObsText = obsText;
    const spec = this._activeWorkbenchSpec();
    if (spec?.isObserve) {
      const valStr = String(value);
      const prevList = Array.isArray(this._wbObservedControls[controlId])
        ? this._wbObservedControls[controlId]
        : [];
      if (!prevList.includes(valStr)) {
        this._wbObservedControls = {
          ...this._wbObservedControls,
          [controlId]: [...prevList, valStr],
        };
      }
      // Guard against duplicate/late observations once the observe step has already
      // transitioned (e.g., while waiting on Continue or after the engine advanced).
      if (this._pendingTransition) {
        this.requestUpdate();
        return;
      }
      const livePrompt = this._engine?.getCurrentPrompt?.();
      if (livePrompt && livePrompt.interaction?.kind !== 'observe') {
        this.requestUpdate();
        return;
      }
      this._submitToEngine({ controlId, value });
    } else {
      this.requestUpdate();
    }
  }

  _moveOrderItem(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= this._draftOrder.length) return;
    const next = [...this._draftOrder];
    [next[index], next[target]] = [next[target], next[index]];
    this._draftOrder = next;
  }

  async _onCopyAscii() {
    if (!this._engine) return;
    const ascii = this._engine.renderSkillMap();
    try {
      await navigator.clipboard?.writeText(ascii);
      this._copiedNotice = 'Copied!';
      setTimeout(() => { this._copiedNotice = ''; }, 1800);
    } catch {
      this._copiedNotice = 'Select and copy above';
    }
  }

  async _onResumeFromJson() {
    this._resumeError = '';
    const raw = this._resumeJsonInput.trim();
    if (!raw) return;
    try {
      await this._submitToEngine(`resume from: ${raw}`);
      this._saveModalOpen = false;
      this._resumeJsonInput = '';
    } catch (err) {
      this._resumeError = err?.message || 'Invalid snapshot JSON.';
    }
  }

  // ---- Rendering ----

  _renderHeader() {
    const isMastery = this._mode() === 'mastery';
    const title = resolveLocalized(this._pack?.manifest?.title, this._locale()) || 'Socratic Tutor';
    const inDetour = Boolean(this._engine?.state?.callStack?.length > 1);

    return html`
      <header class="st-header">
        <div class="st-header-left">
          <span class="st-mode-badge ${isMastery ? 'is-mastery' : ''}" data-testid="st-mode-badge">
            ${isMastery ? 'Mastery Tutor' : 'Mistake Repair'}
          </span>
          <h2 class="st-title">${title}</h2>
        </div>

        <div class="st-header-actions">
          ${this._deferredFoundations.length > 0 ? html`
            <span class="st-deferred-badge" data-testid="st-deferred-badge">
              ${this._deferredFoundations.length} deferred ${this._deferredFoundations.length === 1 ? 'foundation' : 'foundations'}
            </span>
          ` : nothing}

          ${this._engine ? html`
            <button
              type="button"
              class="st-pill-btn"
              data-testid="st-skill-map-toggle"
              aria-expanded=${this._drawerOpen ? 'true' : 'false'}
              @click=${() => { this._drawerOpen = !this._drawerOpen; }}
            >Skill Progress (0–5)</button>
          ` : nothing}
        </div>
      </header>

      ${inDetour ? html`
        <div class="st-breadcrumb" role="status" data-testid="st-detour-breadcrumb">
          Foundation step → returning to original question
        </div>
      ` : nothing}
    `;
  }

  _renderSkillMapDrawer() {
    if (!this._drawerOpen || !this._engine || !this._pack) return nothing;
    const levels = this._engine.getSkillLevels();
    const skillIds = this._engine.state?.mastery?.targetSkillIds || this._pack.topoOrder;
    const ascii = this._engine.renderSkillMap(skillIds);
    const isMastery = this._mode() === 'mastery';

    return html`
      <section class="st-skill-drawer" aria-label="Skill Progress Map" data-testid="st-skill-drawer">
        <div class="st-skill-list">
          ${skillIds.map((sid) => {
            const skill = this._pack.skillsById.get(sid);
            const lvl = levels[sid] ?? 0;
            const label = LEVEL_LABELS[lvl] || 'unaware';
            const skillTitle = skill ? resolveLocalized(skill.title, this._locale()) : sid;
            return html`
              <div class="st-skill-row">
                <span class="st-skill-name">${skillTitle}</span>
                <div class="st-skill-meter" aria-label="Level ${lvl} of 5 (${label})">
                  ${[1, 2, 3, 4, 5].map((n) => html`<span class="st-pip ${n <= lvl ? 'filled' : ''}"></span>`)}
                </div>
                <span class="st-skill-level-text">${lvl}/5 (${label})</span>
                ${isMastery ? html`
                  <button
                    type="button"
                    class="st-pill-btn"
                    @click=${async () => {
                      const res = this._engine.selectFrontierSkill(sid);
                      this._pendingTransition = null;
                      this._turnFeedback = null;
                      this._lastResult = res;
                      this._prompt = res?.prompt || this._engine.getCurrentPrompt();
                      this._resetDraftsForPrompt(this._prompt);
                      this._drawerOpen = false;
                      this._persistCurrentSnapshot();
                      this.requestUpdate();
                      await this.updateComplete;
                      await this._syncWorkbenchScene();
                    }}
                  >Focus</button>
                ` : nothing}
              </div>
            `;
          })}
        </div>

        <details class="st-ascii-details">
          <summary>Plain-text summary (for copy / export)</summary>
          <pre class="st-ascii-box" data-testid="st-ascii-skill-map">${ascii}</pre>
          <div class="st-state-row">
            <button type="button" class="st-pill-btn" @click=${this._onCopyAscii}>
              Copy Text Progress ${this._copiedNotice ? `(${this._copiedNotice})` : ''}
            </button>
          </div>
        </details>

        <div class="st-state-tools">
          <div class="st-state-row">
            ${isMastery ? html`
              <button
                type="button"
                class="st-pill-btn"
                data-testid="st-save-state-btn"
                @click=${() => this._submitToEngine('save state')}
              >Save / Resume Snapshot</button>
            ` : nothing}
          </div>

          ${isMastery && this._saveModalOpen ? html`
            <div class="st-state-tools" data-testid="st-save-resume-panel">
              <label for="st-saved-json">Saved Snapshot JSON:</label>
              <textarea id="st-saved-json" class="st-state-textarea" readonly .value=${this._savedJsonText}></textarea>
              <label for="st-resume-json">Resume from Snapshot JSON:</label>
              <textarea
                id="st-resume-json"
                class="st-state-textarea"
                placeholder="Paste saved state JSON here..."
                .value=${this._resumeJsonInput}
                @input=${(e) => { this._resumeJsonInput = e.target.value; }}
              ></textarea>
              ${this._resumeError ? html`<p role="alert">${this._resumeError}</p>` : nothing}
              <div class="st-state-row">
                <button type="button" class="st-primary-btn" @click=${this._onResumeFromJson}>Resume State</button>
                <button type="button" class="st-pill-btn" @click=${() => { this._saveModalOpen = false; }}>Close</button>
              </div>
            </div>
          ` : nothing}
        </div>
      </section>
    `;
  }

  _renderRubricChecklist(rubricItems) {
    if (!Array.isArray(rubricItems) || !rubricItems.length) return nothing;
    return html`
      <ul class="st-rubric-list" data-testid="st-rubric-feedback" aria-label="Rubric checklist">
        ${rubricItems.map((item) => html`
          <li class="st-rubric-item is-${item.status}">
            <span class="st-rubric-icon" aria-hidden="true">
              ${item.status === 'addressed' ? '✓' : (item.status === 'partial' ? '◐' : '○')}
            </span>
            <span class="st-rubric-text">
              <strong>${item.label}</strong>${item.probe ? html` — <span class="st-rubric-probe">${item.probe}</span>` : nothing}
            </span>
          </li>
        `)}
      </ul>
    `;
  }

  _renderCallouts() {
    const p = this._prompt;
    if (!p) return nothing;
    const hintText = this._lastResult?.hintText;

    return html`
      ${this._turnFeedback ? html`
        <div class="st-feedback-card is-${this._turnFeedback.tone}" role="status" data-testid="st-feedback-banner">
          <p class="st-feedback-title">${this._turnFeedback.title}</p>
          ${this._turnFeedback.detail ? html`<p class="st-feedback-body">${this._turnFeedback.detail}</p>` : nothing}
          ${this._renderRubricChecklist(this._turnFeedback.rubricItems)}
          ${this._turnFeedback.offerFallback ? html`
            <div class="st-actions">
              <button type="button" class="st-pill-btn" @click=${() => this._activateFallbackChoices()}>
                Switch to multiple-choice options
              </button>
            </div>
          ` : nothing}
        </div>
      ` : nothing}

      ${p.workingModelBanner ? html`
        <div class="st-twm-card" role="note" data-testid="st-working-model-banner">
          <p class="st-twm-kicker">Temporary Working Model</p>
          <p class="st-twm-body">${p.workingModelBanner}</p>
        </div>
      ` : nothing}

      ${p.unwindBridgeText && !/\{\{[^}]+\}\}/.test(p.unwindBridgeText) ? html`
        <div class="st-bridge-banner" role="status" data-testid="st-unwind-bridge">
          ${p.unwindBridgeText}
        </div>
      ` : nothing}

      ${p.leadInHeader ? html`
        <div class="st-twist-card" role="status" data-testid="st-edge-case-banner">
          ${p.leadInHeader}
        </div>
      ` : nothing}

      ${hintText ? html`
        <div class="st-hint-card" role="status" data-testid="st-hint-banner">
          <p class="st-hint-kicker">
            ${this._lastResult?.event === 'DIRECT_EXPLANATION' ? 'Direct Explanation' : `Hint (Step ${this._lastResult?.hintLevel || 1})`}
          </p>
          <div>${hintText}</div>
        </div>
      ` : nothing}
    `;
  }

  _renderMasteryPlan() {
    const diag = this._engine?.state?.mastery?.diagnostic;
    const proposed = diag?.proposedFrontierSkillId || this._pack.topoOrder[0];
    const proposedSkill = this._pack.skillsById.get(proposed);
    const proposedTitle = proposedSkill ? resolveLocalized(proposedSkill.title, this._locale()) : proposed;
    const levels = this._engine.getSkillLevels();
    const skillIds = this._engine.state?.mastery?.targetSkillIds || this._pack.topoOrder;

    return html`
      <section class="st-turn-card" data-testid="st-mastery-plan">
        <p class="st-prompt-text">Diagnostic complete! Recommended starting skill: ${proposedTitle}</p>
        <div class="st-skill-list">
          ${skillIds.map((sid) => {
            const skill = this._pack.skillsById.get(sid);
            const lvl = levels[sid] ?? 0;
            const label = LEVEL_LABELS[lvl] || 'unaware';
            const skillTitle = skill ? resolveLocalized(skill.title, this._locale()) : sid;
            return html`
              <div class="st-skill-row">
                <span class="st-skill-name">${skillTitle}</span>
                <div class="st-skill-meter" aria-label="Level ${lvl} of 5 (${label})">
                  ${[1, 2, 3, 4, 5].map((n) => html`<span class="st-pip ${n <= lvl ? 'filled' : ''}"></span>`)}
                </div>
                <span class="st-skill-level-text">${lvl}/5 (${label})</span>
              </div>
            `;
          })}
        </div>
        <div class="st-actions">
          <button
            type="button"
            class="st-primary-btn"
            data-testid="st-start-frontier"
            @click=${() => this._submitToEngine({ skillId: proposed })}
          >Start ${proposedTitle}</button>
          <button
            type="button"
            class="st-pill-btn"
            @click=${() => { this._drawerOpen = true; }}
          >Choose Another Skill</button>
        </div>
      </section>
    `;
  }

  _renderFormalBuilder(inter) {
    const mappings = Array.isArray(inter?.mappings) ? inter.mappings : [];
    const allChosen = mappings.length > 0 && mappings.every((m) => Boolean(this._formalSelections[m.sourcePointId]));

    return html`
      <section class="st-formal-card" data-testid="st-formal-builder">
        <p class="st-prompt-text">${this._prompt?.promptText || 'Map your confirmed explanation to an exam-ready version.'}</p>

        <div class="st-formal-grid">
          <div class="st-formal-col" data-testid="st-formal-yours">
            <h3 class="st-formal-col-head">Your confirmed explanation</h3>
            ${mappings.map((m) => html`
              <div>
                <p class="st-formal-point-label">${m.label || m.sourcePointId}</p>
                <p class="st-formal-quote">
                  <span class="st-formal-check" aria-hidden="true">✓</span>
                  ${m.yourExplanation || 'Confirmed conceptually'}
                </p>
              </div>
            `)}
          </div>

          <div class="st-formal-col" data-testid="st-formal-exam">
            <h3 class="st-formal-col-head">Exam-ready version</h3>
            ${mappings.map((m) => html`
              <div>
                <p class="st-formal-point-label">${m.label || m.sourcePointId}</p>
                <div class="st-options" role="radiogroup" aria-label=${m.label || m.sourcePointId}>
                  ${(m.examReadyStructure || []).map((cl) => {
                    const selected = this._formalSelections[m.sourcePointId] === cl.id;
                    return html`
                      <button
                        type="button"
                        role="radio"
                        aria-checked=${selected ? 'true' : 'false'}
                        class="st-choice-btn ${selected ? 'is-selected' : ''}"
                        data-formal-point=${m.sourcePointId}
                        data-clause-id=${cl.id}
                        @click=${() => {
                          this._formalSelections = {
                            ...this._formalSelections,
                            [m.sourcePointId]: cl.id,
                          };
                        }}
                      >${cl.text}</button>
                    `;
                  })}
                </div>
              </div>
            `)}
          </div>
        </div>

        <div class="st-actions">
          <button
            type="button"
            class="st-primary-btn"
            data-testid="st-formal-submit"
            ?disabled=${!allChosen}
            @click=${() => this._submitToEngine({ selections: { ...this._formalSelections } })}
          >Confirm Exam-Ready Version</button>

          ${inter?.allowTurnOptOut !== false ? html`
            <button
              type="button"
              class="st-agency-btn"
              data-testid="st-formal-skip"
              @click=${() => this._submitToEngine({ optOut: true })}
            >Skip formal phrasing for now</button>
          ` : nothing}
        </div>
      </section>
    `;
  }

  _renderTurnInteraction() {
    const p = this._prompt;
    if (!p) return nothing;
    if (p.status === 'mastery-plan') return this._renderMasteryPlan();

    if (p.status === 'completed') {
      return html`
        <section class="st-complete-card" role="status" data-testid="st-session-complete">
          <strong>${this._mode() === 'remediation'
            ? (this._lastResult?.returnToLessonReady === false
                ? 'Review complete — we’ll revisit this concept soon'
                : 'Ready to return to the lesson!')
            : 'Mastery session complete!'}</strong>
          ${this._lastResult?.temporaryWorkingModel && !p.workingModelBanner ? html`
            <p class="st-twm-body">${this._lastResult.temporaryWorkingModel}</p>
          ` : nothing}
        </section>
      `;
    }

    const inter = p.interaction;
    if (!inter) return nothing;

    if (inter.kind === 'formal-builder') {
      return this._renderFormalBuilder(inter);
    }

    const promptHeading = inter.mode === 'approachableCheck' && inter.prompt
      ? inter.prompt
      : p.promptText;

    // Observe step: WorkbenchHost
    if (inter.kind === 'observe') {
      const wb = this._pack?.workbenchesById?.get(inter.workbenchId);
      const wbPreset = wb?.presets?.[inter.presetId] || null;
      const revealFb = this._pendingTransition?.feedback || null;
      return html`
        <section class="st-turn-card" data-testid="st-turn-observe">
          <p class="st-prompt-text">${promptHeading}</p>
          ${renderWorkbenchHost({
            workbench: wb,
            presetId: inter.presetId,
            hasMappedScene: Boolean(wbPreset?.sceneSrc || this._data?.workbenches?.[inter.workbenchId]),
            sceneInstance: this._wbScene,
            sceneFailed: this._wbSceneFailed,
            controlValues: this._wbControlValues,
            requiredObservations: inter.requiredObservations || [],
            observedControls: (() => {
              const merged = {};
              for (const [k, v] of Object.entries(inter.observedControls || {})) {
                if (Array.isArray(v)) merged[k] = [...v];
              }
              for (const [k, v] of Object.entries(this._wbObservedControls || {})) {
                if (Array.isArray(v)) merged[k] = Array.from(new Set([...(merged[k] || []), ...v]));
              }
              return merged;
            })(),
            lastObservationText: this._wbLastObsText,
            locale: this._locale(),
            onControlInteract: (cid, val, obsText) => this._onWorkbenchInteract(cid, val, obsText),
          })}
          ${revealFb ? html`
            <div class="st-feedback-card is-${revealFb.tone || 'info'}" role="status" data-testid="st-reveal-feedback">
              <p class="st-feedback-title">${revealFb.title}</p>
              ${revealFb.detail ? html`<p class="st-feedback-body">${revealFb.detail}</p>` : nothing}
              ${this._renderRubricChecklist(revealFb.rubricItems)}
            </div>
            <div class="st-actions">
              <button
                type="button"
                class="st-primary-btn"
                data-testid="st-continue-after-reveal"
                @click=${() => this._commitPendingTransition()}
              >Continue →</button>
            </div>
          ` : nothing}
        </section>
      `;
    }

    // Axiom step
    if (inter.kind === 'axiom') {
      return html`
        <section class="st-turn-card" data-testid="st-turn-axiom">
          <p class="st-prompt-text">${promptHeading}</p>
          <div class="st-actions">
            <button
              type="button"
              class="st-primary-btn"
              data-testid="st-submit-btn"
              @click=${() => this._submitToEngine({ acknowledge: true })}
            >Continue</button>
          </div>
        </section>
      `;
    }

    // Confidence step (`<stake-chip>`)
    if (inter.kind === 'confidence') {
      return html`
        <section class="st-turn-card" data-testid="st-turn-confidence">
          <p class="st-prompt-text">${promptHeading || 'How sure are you?'}</p>
          <stake-chip
            .value=${this._draftConfidence}
            @stake-chosen=${(e) => { this._draftConfidence = e.detail.level; }}
          ></stake-chip>
          <div class="st-actions">
            <button
              type="button"
              class="st-primary-btn"
              data-testid="st-submit-btn"
              ?disabled=${this._draftConfidence == null}
              @click=${() => this._submitToEngine({ confidence: STAKE_TO_WORD[this._draftConfidence] })}
            >Continue</button>
          </div>
        </section>
      `;
    }

    const showInlineStake = p.cellKind === 'check'
      && p.status !== 'diagnostic'
      && !p.awaitingApproachableCheck
      && inter.kind !== 'confidence';

    const companionWb = inter.kind !== 'observe' && p.workbench?.workbenchId
      ? this._pack?.workbenchesById?.get(p.workbench.workbenchId)
      : null;
    const companionPreset = companionWb?.presets?.[p.workbench?.presetId] || null;
    const companionWorkbench = companionWb
      ? html`
          <div class="st-wb-companion">
            ${renderWorkbenchHost({
              workbench: companionWb,
              presetId: p.workbench.presetId,
              hasMappedScene: Boolean(companionPreset?.sceneSrc || this._data?.workbenches?.[p.workbench.workbenchId]),
              sceneInstance: this._wbScene,
              sceneFailed: this._wbSceneFailed,
              readOnly: Boolean(p.workbench.readOnly),
              isCompanion: true,
              controlValues: this._wbControlValues,
              requiredObservations: [],
              observedControls: {},
              lastObservationText: '',
              locale: this._locale(),
              onControlInteract: (cid, val, obsText) => this._onWorkbenchInteract(cid, val, obsText),
            })}
          </div>
        `
      : nothing;

    // Choice / Fork / FallbackChoices / ApproachableCheck (keeps companionWorkbench in the
    // exact same Lit template branch during explanation reveal so the canvas animates in place!)
    if (inter.kind === 'choice' || inter.mode === 'fallbackChoices' || inter.mode === 'approachableCheck') {
      const rawOptions = Array.isArray(inter.options) ? inter.options : [];
      const options = shuffleChoiceOptions(
        rawOptions,
        `${this._sessionRunId || 's'}:${p.cellId || ''}:${p.stepId || ''}:${inter.mode || ''}`,
      );
      const revealFb = this._pendingTransition?.feedback || null;
      return html`
        <section
          class="st-turn-card ${companionWorkbench !== nothing ? 'st-turn-split' : ''}"
          data-testid=${revealFb ? 'st-turn-reveal' : 'st-turn-choice'}
          data-input-mode=${inter.mode || 'default'}
        >
          ${companionWorkbench}
          <div class="st-turn-split-main">
          ${revealFb ? html`
            <div class="st-feedback-card is-${revealFb.tone || 'info'}" role="status" data-testid="st-reveal-feedback">
              <p class="st-feedback-title">${revealFb.title}</p>
              ${revealFb.detail ? html`<p class="st-feedback-body">${revealFb.detail}</p>` : nothing}
              ${this._renderRubricChecklist(revealFb.rubricItems)}
            </div>
            <div class="st-actions">
              <button
                type="button"
                class="st-primary-btn"
                data-testid="st-continue-after-reveal"
                @click=${() => this._commitPendingTransition()}
              >Continue →</button>
            </div>
          ` : html`
          <p class="st-prompt-text">${promptHeading}</p>
          <div class="st-options" role="radiogroup" aria-label="Answer choices">
            ${options.map((opt, idx) => {
              const selected = this._draftChoice === opt.id;
              const label = resolveLocalized(opt.label ?? opt.text, this._locale()) || opt.id;
              return html`
                <button
                  type="button"
                  role="radio"
                  aria-checked=${selected ? 'true' : 'false'}
                  class="st-choice-btn ${selected ? 'is-selected' : ''} ${opt.isDontKnow ? 'is-dont-know' : ''}"
                  data-option-id=${opt.id}
                  @click=${() => { this._draftChoice = opt.id; }}
                >
                  <span class="st-choice-key">${OPTION_LETTERS[idx] || idx + 1}</span>
                  <span>${label}</span>
                </button>
              `;
            })}
          </div>

          ${showInlineStake ? html`
            <stake-chip
              compact
              label="How sure are you? (optional)"
              .value=${this._draftConfidence}
              @stake-chosen=${(e) => { this._draftConfidence = e.detail.level; }}
            ></stake-chip>
          ` : nothing}

          <div class="st-actions">
            <button
              type="button"
              class="st-primary-btn"
              data-testid="st-submit-btn"
              ?disabled=${!this._draftChoice}
              @click=${() => this._submitToEngine({ optionId: this._draftChoice })}
            >Submit Answer</button>
          </div>
          `}
          </div>
        </section>
      `;
    }

    // Multi-select
    if (inter.kind === 'multi') {
      const options = Array.isArray(inter.options) ? inter.options : [];
      return html`
        <section class="st-turn-card" data-testid="st-turn-multi">
          <p class="st-prompt-text">${promptHeading}</p>
          <div class="st-options">
            ${options.map((opt) => {
              const checked = this._draftMulti.includes(opt.id);
              const label = resolveLocalized(opt.label ?? opt.text, this._locale()) || opt.id;
              return html`
                <button
                  type="button"
                  role="checkbox"
                  aria-checked=${checked ? 'true' : 'false'}
                  class="st-choice-btn ${checked ? 'is-selected' : ''}"
                  data-option-id=${opt.id}
                  @click=${() => {
                    this._draftMulti = checked
                      ? this._draftMulti.filter((id) => id !== opt.id)
                      : [...this._draftMulti, opt.id];
                  }}
                >
                  <span class="st-choice-key">${checked ? '✓' : ''}</span>
                  <span>${label}</span>
                </button>
              `;
            })}
          </div>
          <div class="st-actions">
            <button
              type="button"
              class="st-primary-btn"
              data-testid="st-submit-btn"
              ?disabled=${this._draftMulti.length === 0}
              @click=${() => this._submitToEngine({ optionIds: [...this._draftMulti] })}
            >Submit Selection</button>
          </div>
        </section>
      `;
    }

    // Order
    if (inter.kind === 'order') {
      const itemsById = new Map((inter.items || []).map((it) => [it.id, resolveLocalized(it.text ?? it.label, this._locale()) || it.id]));
      return html`
        <section class="st-turn-card" data-testid="st-turn-order">
          <p class="st-prompt-text">${promptHeading}</p>
          <ol class="st-order-list">
            ${this._draftOrder.map((id, idx) => html`
              <li class="st-order-row" data-item-id=${id}>
                <span class="st-choice-key">${idx + 1}</span>
                <span class="st-order-text">${itemsById.get(id) || id}</span>
                <button type="button" class="st-icon-btn" ?disabled=${idx === 0} aria-label="Move up" @click=${() => this._moveOrderItem(idx, -1)}>↑</button>
                <button type="button" class="st-icon-btn" ?disabled=${idx === this._draftOrder.length - 1} aria-label="Move down" @click=${() => this._moveOrderItem(idx, 1)}>↓</button>
              </li>
            `)}
          </ol>
          <div class="st-actions">
            <button
              type="button"
              class="st-primary-btn"
              data-testid="st-submit-btn"
              @click=${() => this._submitToEngine({ order: [...this._draftOrder] })}
            >Submit Order</button>
          </div>
        </section>
      `;
    }

    // Numeric
    if (inter.kind === 'numeric') {
      const units = Array.isArray(inter.units) ? inter.units : [];
      return html`
        <section class="st-turn-card" data-testid="st-turn-numeric">
          <p class="st-prompt-text">${promptHeading}</p>
          <div class="st-numeric-row">
            <input
              type="text"
              inputmode="decimal"
              class="st-numeric-input"
              aria-label="Numeric answer"
              .value=${this._draftNumeric}
              @input=${(e) => { this._draftNumeric = e.target.value; this._numericError = ''; }}
            />
            ${units.map((u) => html`
              <button
                type="button"
                class="st-pill-btn"
                aria-pressed=${this._draftUnit === u ? 'true' : 'false'}
                @click=${() => { this._draftUnit = u; }}
              >${u}</button>
            `)}
          </div>
          ${this._numericError ? html`<p role="alert">${this._numericError}</p>` : nothing}
          <div class="st-actions">
            <button
              type="button"
              class="st-primary-btn"
              data-testid="st-submit-btn"
              ?disabled=${!this._draftNumeric.trim()}
              @click=${() => {
                const parsed = parseNumericInput(this._draftNumeric);
                if (!parsed.ok) {
                  this._numericError = 'Enter a valid number.';
                  return;
                }
                this._submitToEngine({ value: parsed.value, unit: this._draftUnit });
              }}
            >Submit Number</button>
          </div>
        </section>
      `;
    }

    // Free-text / Symbolic-math (`semantic-socratic@1`)
    if (inter.kind === 'semantic-socratic@1') {
      const isMathMode = inter.itemSpec?.answerMode === 'math'
        || (inter.itemSpec?.rubric || []).some((r) => Boolean(r?.expectedMath));
      const revealFb = this._pendingTransition?.feedback || null;

      return html`
        <section
          class="st-turn-card ${companionWorkbench !== nothing ? 'st-turn-split' : ''}"
          data-testid=${revealFb ? 'st-turn-reveal' : 'st-turn-semantic'}
        >
          ${companionWorkbench}
          <div class="st-turn-split-main">
          ${revealFb ? html`
            <div class="st-feedback-card is-${revealFb.tone || 'info'}" role="status" data-testid="st-reveal-feedback">
              <p class="st-feedback-title">${revealFb.title}</p>
              ${revealFb.detail ? html`<p class="st-feedback-body">${revealFb.detail}</p>` : nothing}
              ${this._renderRubricChecklist(revealFb.rubricItems)}
            </div>
            <div class="st-actions">
              <button
                type="button"
                class="st-primary-btn"
                data-testid="st-continue-after-reveal"
                @click=${() => this._commitPendingTransition()}
              >Continue →</button>
            </div>
          ` : html`
          <p class="st-prompt-text">${promptHeading}</p>

          ${isMathMode ? html`
            <div class="st-math-bar">
              <div>
                <button
                  type="button"
                  class="st-pill-btn"
                  aria-pressed=${this._mathToolsOn ? 'true' : 'false'}
                  @click=${() => {
                    this._mathToolsOn = !this._mathToolsOn;
                    if (this._mathToolsOn) this._ensureMathToolsLoaded();
                  }}
                >${this._mathToolsOn ? 'Hide math tools' : 'Show math tools'}</button>
              </div>
              ${this._mathToolsOn && this._mathToolsLoaded ? html`
                <sd-symbol-toolbar @sd-symbol-insert=${(e) => this._spliceIntoFreeText(e.detail.char)}></sd-symbol-toolbar>
                <sd-equation-composer @sd-equation-insert=${(e) => { if (e.detail?.latex) this._spliceIntoFreeText(`$${e.detail.latex}$`); }}></sd-equation-composer>
              ` : nothing}
            </div>
          ` : nothing}

          <textarea
            class="st-textarea"
            data-testid="st-free-text-input"
            placeholder="Explain in your own words…"
            ?disabled=${this._checking}
            .value=${this._draftFreeText}
            @input=${(e) => { this._draftFreeText = e.target.value; }}
          ></textarea>

          ${showInlineStake ? html`
            <stake-chip
              compact
              label="How sure are you? (optional)"
              .value=${this._draftConfidence}
              @stake-chosen=${(e) => { this._draftConfidence = e.detail.level; }}
            ></stake-chip>
          ` : nothing}

          <div class="st-actions">
            <button
              type="button"
              class="st-primary-btn"
              data-testid="st-submit-btn"
              ?disabled=${this._checking || !this._draftFreeText.trim()}
              @click=${() => this._submitToEngine({ text: this._draftFreeText }, { isFreeText: true })}
            >${this._checking ? 'Checking explanation…' : 'Check Explanation'}</button>

            ${this._checking ? html`
              <span class="st-checking-pill" role="status" aria-live="polite" data-testid="st-checking-status">
                Checking explanation…
              </span>
            ` : nothing}
          </div>
          `}
          </div>
        </section>
      `;
    }

    return nothing;
  }

  _renderDirectBaseline() {
    const bs = this._baselineState;
    if (!bs) return nothing;
    const inter = bs.step?.interaction;
    const promptText = bs.step ? resolveLocalized(bs.step.prompt, this._locale()) : '';

    return html`
      <div class="st-direct-card" data-testid="st-direct-baseline-card">
        <p class="st-direct-kicker">Direct Explanation (${bs.skillTitle})</p>
        <p class="st-twm-body">${bs.explanation || bs.workingModelNote}</p>
        ${bs.workingModelNote && bs.explanation ? html`
          <div class="st-twm-card" style="margin-top: var(--space-2);">
            <p class="st-twm-kicker">Validity Conditions</p>
            <p class="st-twm-body">${bs.workingModelNote}</p>
          </div>
        ` : nothing}
      </div>

      ${bs.completed ? html`
        <section class="st-complete-card" role="status" data-testid="st-session-complete">
          <strong>${bs.feedback}</strong>
        </section>
      ` : html`
        <section class="st-turn-card" data-testid="st-direct-return-check">
          <p class="st-prompt-text">${promptText}</p>
          ${inter?.kind === 'semantic-socratic@1' ? html`
            <textarea
              class="st-textarea"
              data-testid="st-free-text-input"
              placeholder="Explain in your own words…"
              ?disabled=${this._checking}
              .value=${this._draftFreeText}
              @input=${(e) => { this._draftFreeText = e.target.value; }}
            ></textarea>
            <div class="st-actions">
              <button
                type="button"
                class="st-primary-btn"
                data-testid="st-submit-btn"
                ?disabled=${this._checking || !this._draftFreeText.trim()}
                @click=${() => this._submitDirectBaseline()}
              >${this._checking ? 'Checking explanation…' : 'Check Return Question'}</button>
            </div>
          ` : html`
            <div class="st-options" role="radiogroup">
              ${(inter?.options || []).map((opt, idx) => {
                const selected = this._draftChoice === opt.id;
                const label = resolveLocalized(opt.label ?? opt.text, this._locale()) || opt.id;
                return html`
                  <button
                    type="button"
                    role="radio"
                    aria-checked=${selected ? 'true' : 'false'}
                    class="st-choice-btn ${selected ? 'is-selected' : ''}"
                    data-option-id=${opt.id}
                    @click=${() => { this._draftChoice = opt.id; }}
                  >
                    <span class="st-choice-key">${OPTION_LETTERS[idx] || idx + 1}</span>
                    <span>${label}</span>
                  </button>
                `;
              })}
            </div>
            <div class="st-actions">
              <button
                type="button"
                class="st-primary-btn"
                data-testid="st-submit-btn"
                ?disabled=${!this._draftChoice}
                @click=${() => this._submitDirectBaseline()}
              >Submit Answer</button>
            </div>
          `}
        </section>
      `}
    `;
  }

  _renderAgencyBar() {
    if (this._repairMode() === 'direct-baseline') {
      if (this._baselineState?.completed) return nothing;
      return html`
        <div class="st-agency-bar" role="group" aria-label="Learner controls" data-testid="st-agency-bar">
          <button
            type="button"
            class="st-agency-btn"
            data-testid="st-takeaway-return"
            @click=${async () => {
              this._baselineState = {
                ...this._baselineState,
                completed: true,
                returnCheckPassed: false,
                feedback: 'Takeaway noted — returning to the lesson.',
              };
              await this._flushExitTelemetry({ skipped: false });
              this.requestUpdate();
            }}
          >Show takeaway and return to lesson</button>
        </div>
      `;
    }

    const p = this._prompt;
    if (!p || this._pendingTransition || p.status === 'completed' || p.status === 'mastery-plan') return nothing;

    const isRemediation = this._mode() === 'remediation';
    const isMastery = this._mode() === 'mastery';
    const inter = p.interaction;
    const isGraded = Boolean(
      inter
      && (inter.kind === 'semantic-socratic@1' || inter.kind === 'choice' || inter.kind === 'multi' || inter.kind === 'order' || inter.kind === 'numeric')
      && p.phase !== 'fork'
      && p.status !== 'diagnostic'
    );
    const challengesPaused = Boolean(this._engine?.state?.prefs?.skipOptionalChallenges);

    return html`
      <div class="st-agency-bar" role="group" aria-label="Learner controls" data-testid="st-agency-bar">
        ${isGraded ? html`
          <button
            type="button"
            class="st-agency-btn"
            data-testid="st-explain-directly"
            ?disabled=${this._checking}
            @click=${() => this._submitToEngine('just tell me')}
          >Explain this step directly</button>
        ` : nothing}

        ${isRemediation ? html`
          <button
            type="button"
            class="st-agency-btn"
            data-testid="st-takeaway-return"
            ?disabled=${this._checking}
            @click=${() => this._submitToEngine('show-takeaway-and-return')}
          >Show takeaway and return to lesson</button>
        ` : nothing}

        ${isMastery ? html`
          <button
            type="button"
            class="st-agency-btn"
            data-testid="st-toggle-challenges"
            aria-pressed=${challengesPaused ? 'true' : 'false'}
            @click=${() => {
              if (!this._engine) return;
              if (challengesPaused) {
                this._engine.state.prefs.skipOptionalChallenges = false;
                this._persistCurrentSnapshot();
                this.requestUpdate();
              } else {
                this._submitToEngine('skip-challenges');
              }
            }}
          >${challengesPaused ? 'Edge-case challenges paused' : 'Pause edge-case challenges'}</button>
        ` : nothing}
      </div>
    `;
  }

  render() {
    const shellClass = `st-shell ${this._data?.drawer ? 'is-drawer' : ''}`;

    if (this._loading) {
      return html`<div class=${shellClass} role="status">Loading tutor…</div>`;
    }
    if (this._error) {
      return html`<div class="${shellClass} st-error-card" role="alert">${this._error}</div>`;
    }

    return html`
      <div class=${shellClass} data-testid="socratic-tutor-shell" data-mode=${this._mode()} data-repair-mode=${this._repairMode()}>
        ${this._renderHeader()}
        ${this._renderSkillMapDrawer()}
        ${this._repairMode() === 'direct-baseline'
          ? this._renderDirectBaseline()
          : html`
              ${this._renderCallouts()}
              ${this._renderTurnInteraction()}
            `}
        ${this._renderAgencyBar()}
      </div>
    `;
  }
}

if (!customElements.get('socratic-tutor-v1')) {
  customElements.define('socratic-tutor-v1', SocraticTutorBlock);
}
