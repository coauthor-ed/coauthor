/**
 * socraticPolicyEngine.js — Pure, domain-agnostic offline Socratic session
 * state machine (`socratic-graph@1`).
 *
 * Supports:
 *  - Mode 1 ("remediation"): pre-flight composite detour budget, Temporary
 *    Working Model bridge, stack unwind with callerContext interpolation,
 *    mandatory return-through-original-problem verification, and topological
 *    multi-fault sorting.
 *  - Mode 2 ("mastery"): binary-search DAG placement (3-5 turns, zero
 *    teaching), 0-5 skill map promotion/demotion, unannounced interleaved
 *    spaced review, Formal Explanation Builder sequencing, and synthesis.
 *  - Cross-cutting: explicit 3-step hint ladder + "just tell me" opt-out,
 *    logged interaction-burden recovery (never decrementing mastery levels),
 *    calibrated affirm-before-twist edge-case gating, commands, and lossless
 *    JSON snapshot export/resume.
 *
 * Pure DI: zero DOM access, zero `/vendor/` imports, zero Node-only imports,
 * and zero subject-specific branches.
 */

import {
  DEFAULT_DETOUR_BUDGET,
  edgeCostFor,
  findNearestWorkingModel,
  findShortestRequirementPath,
  getDependentDescendants,
  getPrerequisiteAncestors,
  indexPack,
  interpolateTemplate,
  renderSkillMapAscii,
  renderWorkingModelMessage,
  resolveLocalized,
  sortMisconceptionsTopologically,
} from './socraticGraph.js';

import {
  countBurdenWords,
  createBurdenTrackerState,
  detectBurdenSignal,
} from './burdenDetector.js';

export const SESSION_STATE_VERSION = 'socratic-session-state@1';
export const EDGE_CASE_LEAD_IN = "Your rule works for this case. Let's test an edge case.";
export const SPACED_REVIEW_MIN_OTHER_TURNS = 2;
export const SPACED_REVIEW_MIN_ELAPSED_MS = 2 * 24 * 60 * 60 * 1000;
export const CALIBRATION_MIN_PRIOR_TURNS = 2;
export const CALIBRATION_MIN_ACCURACY = 0.67;
export const TWIST_COOLDOWN_TURNS = 3;

const DONT_KNOW_RE = /^(?:i\s*don'?t\s*know|idk|not\s*sure|no\s*idea|unsure|skip|pass|\?+)$/i;

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function defaultSkillMasteryRecord(initialLevel = 0) {
  return {
    level: Math.max(0, Math.min(5, Math.floor(Number(initialLevel) || 0))),
    provisional: false,
    seenCheckVariants: [],
    unassistedCheckPasses: [],
    completedTeachingCells: [],
    passedEdgeCase: false,
    passedMultiPointExplanation: false,
    needsSpacedReview: false,
    otherSkillTurnsSinceLastPass: 0,
    queuedUnseenCheck: false,
  };
}

function isGradedStep(step) {
  if (!step || !step.interaction) return false;
  const kind = step.interaction.kind;
  if (kind === 'semantic-socratic@1') return true;
  if (kind === 'choice') {
    if (step.phase === 'fork' || step.commitOnly) return false;
    return true;
  }
  return false;
}

function hasMultiPointRubric(step) {
  return step?.interaction?.kind === 'semantic-socratic@1'
    && Array.isArray(step.interaction.itemSpec?.rubric)
    && step.interaction.itemSpec.rubric.length >= 2;
}

export class SocraticSessionEngine {
  /**
   * @param {object} packOrBundle — already indexed pack or raw bundle `{ manifest, skills, misconceptions, workbenches, cells }`
   * @param {{
   *   nowMs?: () => number,
   *   evaluateFreeText?: (answerText: string, itemSpec: object, options?: object) => Promise<object>,
   *   locale?: string,
   * }} [deps]
   */
  constructor(packOrBundle, deps = {}) {
    this.pack = packOrBundle?.skillsById instanceof Map
      ? packOrBundle
      : indexPack(packOrBundle);
    this.nowMs = typeof deps.nowMs === 'function' ? deps.nowMs : () => Date.now();
    this.evaluateFreeText = typeof deps.evaluateFreeText === 'function'
      ? deps.evaluateFreeText
      : async () => {
          throw new Error('SocraticSessionEngine requires an injected evaluateFreeText callback for semantic-socratic@1 steps.');
        };
    this.locale = deps.locale || 'en';
    this.state = this._createEmptyState();
  }

  _createEmptyState() {
    const manifestBudget = this.pack.manifest?.detourBudgetDefaults || {};
    const formalCfg = this.pack.manifest?.formalExplanationBuilder || {};
    const skillMastery = {};
    for (const s of this.pack.skills) {
      skillMastery[s.id] = defaultSkillMasteryRecord(0);
    }
    return {
      schemaVersion: SESSION_STATE_VERSION,
      packId: this.pack.manifest?.packId || 'unknown-pack',
      mode: null,
      status: 'idle',
      startedAtMs: 0,
      turnIndex: 0,
      learnerFidelityTier: 3,
      budget: {
        ...DEFAULT_DETOUR_BUDGET,
        ...manifestBudget,
      },
      prefs: {
        skipOptionalChallenges: false,
        enableFormalBuilder: formalCfg.enabledByDefault === true,
        optOutFormalBuilder: false,
      },
      remediation: null,
      mastery: null,
      callStack: [],
      pendingMisconceptionQueue: [],
      pendingAfterFormalBuilder: null,
      activeStepMeta: {
        isReturnCheck: false,
        isSpacedReview: false,
        isEdgeCase: false,
        isFormalBuilder: false,
        formalMappingsView: null,
        leadInHeader: null,
        workingModelBanner: null,
        unwindBridgeText: null,
        zeroTeaching: false,
      },
      stepAttempts: 0,
      approachableCheckAttempts: 0,
      awaitingApproachableCheck: false,
      activeInputMode: 'default',
      usedHintOnCurrentStep: false,
      usedFallbackOnCurrentStep: false,
      observedControls: {},
      failedRepairAttempts: 0,
      burdenTracker: createBurdenTrackerState(),
      burdenRecoveryActive: false,
      burdenRecoveryPhase: null,
      confidenceHistory: [],
      twistCooldownTurns: 0,
      needsUnassistedCheckBeforeTwist: false,
      usedEdgeCaseCells: [],
      deferredMasteryQueue: [],
      skillMastery,
      telemetry: [],
      policyAuditLog: [],
    };
  }

  /**
   * Returns a pure JSON-serializable snapshot of the session state.
   */
  exportState() {
    return deepClone(this.state);
  }

  /**
   * Restores session state from a snapshot object or JSON string.
   */
  resumeFromState(blob) {
    const parsed = typeof blob === 'string' ? JSON.parse(blob) : blob;
    if (!parsed || parsed.schemaVersion !== SESSION_STATE_VERSION) {
      throw new Error(`Invalid session snapshot schemaVersion: ${parsed?.schemaVersion}`);
    }
    if (parsed.packId && this.pack.manifest?.packId && parsed.packId !== this.pack.manifest.packId) {
      throw new Error(`Snapshot packId "${parsed.packId}" does not match engine pack "${this.pack.manifest.packId}"`);
    }
    this.state = deepClone(parsed);
    return this.getCurrentPrompt();
  }

  getSkillLevels() {
    const out = {};
    for (const [id, rec] of Object.entries(this.state.skillMastery || {})) {
      out[id] = rec.level;
    }
    return out;
  }

  renderSkillMap(skillIds) {
    const ids = skillIds || this.state.mastery?.targetSkillIds || this.pack.topoOrder;
    return renderSkillMapAscii(this.pack, this.getSkillLevels(), {
      locale: this.locale,
      skillIds: ids,
    });
  }

  // --- Cell lookup helpers ---------------------------------------------------

  _findCells(predicate) {
    return this.pack.cells.filter(predicate);
  }

  _findForkCell(misconceptionId, skillId) {
    if (misconceptionId) {
      const byMc = (this.pack.cellsByMisconception.get(misconceptionId) || [])
        .find((c) => c.cellKind === 'fork');
      if (byMc) return byMc;
    }
    if (skillId) {
      return (this.pack.cellsBySkill.get(skillId) || []).find((c) => c.cellKind === 'fork') || null;
    }
    return null;
  }

  _findRefuteCell(misconceptionId, skillId) {
    if (misconceptionId) {
      const byMc = (this.pack.cellsByMisconception.get(misconceptionId) || [])
        .find((c) => c.cellKind === 'refute');
      if (byMc) return byMc;
    }
    if (skillId) {
      return (this.pack.cellsBySkill.get(skillId) || []).find((c) => c.cellKind === 'refute') || null;
    }
    return null;
  }

  _findDiscoverCell(skillId) {
    return (this.pack.cellsBySkill.get(skillId) || []).find((c) => c.cellKind === 'discover') || null;
  }

  _findFormalBuilderCell(skillId) {
    return (this.pack.cellsBySkill.get(skillId) || []).find((c) => c.cellKind === 'formal-builder') || null;
  }

  _findUnusedEdgeCaseCell(skillId) {
    const used = new Set(this.state.usedEdgeCaseCells);
    return (this.pack.cellsBySkill.get(skillId) || [])
      .find((c) => c.cellKind === 'edge-case' && !used.has(c.id)) || null;
  }

  _findCheckCell(skillId, options = {}) {
    const checks = (this.pack.cellsBySkill.get(skillId) || [])
      .filter((c) => c.cellKind === 'check');
    if (!checks.length) return null;
    const rec = this.state.skillMastery[skillId] || defaultSkillMasteryRecord(0);
    const seen = new Set(rec.seenCheckVariants || []);

    if (options.variantId) {
      const exact = checks.find((c) => c.variantId === options.variantId);
      if (exact) return exact;
    }
    if (options.preferMultiPoint) {
      const mpUnseen = checks.find((c) => !seen.has(c.variantId || c.id) && c.steps.some(hasMultiPointRubric));
      if (mpUnseen) return mpUnseen;
      const mpAny = checks.find((c) => c.steps.some(hasMultiPointRubric));
      if (mpAny) return mpAny;
    }
    if (options.preferUnseen !== false) {
      const unseen = checks.find((c) => !seen.has(c.variantId || c.id));
      if (unseen) return unseen;
    }
    return checks[0];
  }

  _markVariantSeen(skillId, cell) {
    if (!skillId || !cell || cell.cellKind !== 'check') return;
    const rec = this.state.skillMastery[skillId];
    if (!rec) return;
    const key = cell.variantId || cell.id;
    if (!rec.seenCheckVariants.includes(key)) {
      rec.seenCheckVariants.push(key);
    }
  }

  _currentFrame() {
    const stack = this.state.callStack;
    return stack.length ? stack[stack.length - 1] : null;
  }

  _currentCellAndStep() {
    const frame = this._currentFrame();
    if (!frame) return { frame: null, cell: null, step: null };
    const cell = this.pack.cellsById.get(frame.cellId) || null;
    const step = cell?.steps?.[frame.stepIndex] || null;
    return { frame, cell, step };
  }

  _resetStepState() {
    this.state.stepAttempts = 0;
    this.state.approachableCheckAttempts = 0;
    this.state.awaitingApproachableCheck = false;
    this.state.activeInputMode = 'default';
    this.state.usedHintOnCurrentStep = false;
    this.state.usedFallbackOnCurrentStep = false;
    this.state.observedControls = {};
  }

  _setActiveMeta(overrides = {}) {
    this.state.activeStepMeta = {
      isReturnCheck: false,
      isSpacedReview: false,
      isEdgeCase: false,
      isFormalBuilder: false,
      formalMappingsView: null,
      leadInHeader: null,
      workingModelBanner: null,
      unwindBridgeText: null,
      zeroTeaching: false,
      ...overrides,
    };
  }

  // --- Mode 1: Pre-Flight Composite Budget & Temporary Working Model ---------

  /**
   * Evaluates all 5 pre-flight cutoffs before pushing a detour frame.
   */
  evaluateDetourBudget(candidateTarget = {}) {
    const frame = this._currentFrame();
    const fromSkillId = candidateTarget.fromSkillId || frame?.skillId || null;
    const currentCost = frame?.edgeCostFromEntry ?? 0;

    let targetSkillId = candidateTarget.targetSkillId || null;
    if (!targetSkillId && candidateTarget.targetMisconceptionId) {
      const mc = this.pack.misconceptionsById.get(candidateTarget.targetMisconceptionId);
      targetSkillId = mc?.disruptsSkill || null;
    }

    const targetSkill = targetSkillId ? this.pack.skillsById.get(targetSkillId) : null;
    let hopCost = 0;
    if (targetSkillId && fromSkillId && targetSkillId !== fromSkillId) {
      const route = findShortestRequirementPath(this.pack, fromSkillId, targetSkillId);
      const explicitCost = typeof candidateTarget.cost === 'number'
        ? candidateTarget.cost
        : (typeof candidateTarget.edgeCost === 'number' ? candidateTarget.edgeCost : null);
      if (route.found) {
        if (route.path.length > 1) {
          hopCost = explicitCost !== null ? Math.max(route.cost, explicitCost) : route.cost;
        } else {
          hopCost = explicitCost !== null ? explicitCost : route.cost;
        }
      } else {
        hopCost = explicitCost !== null ? explicitCost : edgeCostFor({ edgeKind: candidateTarget.edgeKind });
      }
    } else if (typeof candidateTarget.cost === 'number' || typeof candidateTarget.edgeCost === 'number') {
      hopCost = candidateTarget.cost ?? candidateTarget.edgeCost;
    }

    const projectedEdgeCost = Number((currentCost + hopCost).toFixed(4));
    const budget = this.state.budget;
    const elapsedMs = this.nowMs() - this.state.startedAtMs;

    let cutoffReason = null;
    if (candidateTarget.optOut === true || this.state.burdenRecoveryActive === true) {
      cutoffReason = 'burden-or-optout';
    } else if (projectedEdgeCost > budget.maxEdgeCost) {
      cutoffReason = 'max-edge-cost';
    } else if (
      budget.enforceFidelityCeiling === true
      && targetSkill
      && targetSkill.fidelityTier > this.state.learnerFidelityTier
    ) {
      cutoffReason = 'fidelity-tier-boundary';
    } else if (elapsedMs >= budget.maxElapsedMs) {
      cutoffReason = 'time-budget';
    } else if (this.state.failedRepairAttempts >= budget.maxFailedRepairAttempts) {
      cutoffReason = 'failed-attempts';
    }

    if (!cutoffReason) {
      return {
        allowed: true,
        projectedEdgeCost,
        cutoffReason: null,
        workingModel: null,
        workingModelSkillId: null,
        workingModelMessage: null,
      };
    }

    const found = findNearestWorkingModel(this.pack, targetSkillId, fromSkillId);
    const workingModel = found?.workingModel || null;
    const workingModelSkillId = found?.skillId || targetSkillId;
    const workingModelMessage = workingModel
      ? renderWorkingModelMessage(workingModel, this.locale)
      : null;

    return {
      allowed: false,
      projectedEdgeCost,
      cutoffReason,
      workingModel,
      workingModelSkillId,
      workingModelMessage,
    };
  }

  _deliverTemporaryWorkingModel(candidateTarget, budgetEval, { optOutBypass = false } = {}) {
    const targetSkillId = candidateTarget.targetSkillId
      || this.pack.misconceptionsById.get(candidateTarget.targetMisconceptionId)?.disruptsSkill
      || this._currentFrame()?.skillId
      || null;
    const observedRootGap = candidateTarget.targetMisconceptionId || targetSkillId;

    const workingModelMessage = budgetEval.workingModelMessage
      || (budgetEval.workingModel ? renderWorkingModelMessage(budgetEval.workingModel, this.locale) : '');

    const telemetryEvent = {
      kind: 'socratic-working-model',
      temporary_model_used: true,
      deferred_foundation: targetSkillId,
      observed_root_gap: observedRootGap,
      cutoffReason: budgetEval.cutoffReason,
      penalty: 0,
      masteryGranted: false,
      projectedEdgeCost: budgetEval.projectedEdgeCost,
      timestampMs: this.nowMs(),
    };
    if (optOutBypass) {
      telemetryEvent.optOutTakeawayReturn = true;
    }
    this.state.telemetry.push(telemetryEvent);

    if (targetSkillId && !this.state.deferredMasteryQueue.includes(targetSkillId)) {
      this.state.deferredMasteryQueue.push(targetSkillId);
    }

    this.state.policyAuditLog.push({
      rule: 'detour-budget-cutoff',
      cutoffReason: budgetEval.cutoffReason,
      deferredFoundation: targetSkillId,
      projectedEdgeCost: budgetEval.projectedEdgeCost,
      turnIndex: this.state.turnIndex,
      actionTaken: optOutBypass ? 'working-model-optout-complete' : 'working-model-bridge-to-return-check',
    });

    if (optOutBypass) {
      if (this.state.remediation) {
        this.state.remediation.optOutTakeawayReturn = true;
      }
      this.state.callStack = [];
      this.state.status = 'completed';
      this._resetStepState();
      this._setActiveMeta({ workingModelBanner: workingModelMessage });
      return {
        event: 'SESSION_COMPLETE',
        returnToLessonReady: true,
        optOutTakeawayReturn: true,
        temporaryWorkingModel: workingModelMessage,
        telemetryEvent,
        prompt: this.getCurrentPrompt(),
      };
    }

    // If pending misconceptions remain (e.g., downstream local fault after upstream cutoff), process next
    if (this.state.pendingMisconceptionQueue.length > 0) {
      const next = this.state.pendingMisconceptionQueue.shift();
      return this._enterMisconceptionRepair(next, { workingModelBanner: workingModelMessage, telemetryEvent });
    }

    // Transition to mandatory returnCheckCellId (Mode 1) or return to mastery check
    if (this.state.mode === 'remediation' && this.state.remediation?.returnCheckCellId) {
      return this._transitionToReturnCheck({
        workingModelBanner: workingModelMessage,
        telemetryEvent,
      });
    }

    // Fallback completion if no returnCheckCellId configured
    this.state.callStack = [];
    this.state.status = 'completed';
    this._resetStepState();
    this._setActiveMeta({ workingModelBanner: workingModelMessage });
    return {
      event: 'SESSION_COMPLETE',
      returnToLessonReady: false,
      temporaryWorkingModel: workingModelMessage,
      telemetryEvent,
      prompt: this.getCurrentPrompt(),
    };
  }

  _transitionToReturnCheck({ workingModelBanner = null, unwindBridgeText = null, telemetryEvent = null, evalResult = null } = {}) {
    const returnCellId = this.state.remediation?.returnCheckCellId;
    const returnCell = returnCellId ? this.pack.cellsById.get(returnCellId) : null;
    if (!returnCell) {
      this.state.callStack = [];
      this.state.status = 'completed';
      return {
        event: 'SESSION_COMPLETE',
        returnToLessonReady: false,
        temporaryWorkingModel: workingModelBanner,
        unwindBridgeText,
        telemetryEvent,
        evalResult,
        prompt: this.getCurrentPrompt(),
      };
    }

    this.state.remediation.inReturnCheck = true;
    this.state.callStack = [{
      skillId: this.state.remediation.targetSkillId,
      misconceptionId: null,
      cellId: returnCell.id,
      stepIndex: 0,
      edgeCostFromEntry: 0,
      callerContext: {},
      unwindBridgeTemplate: null,
      isRootEntry: true,
      afterDetour: 'complete',
    }];
    this._resetStepState();
    this._setActiveMeta({
      isReturnCheck: true,
      workingModelBanner,
      unwindBridgeText,
    });
    this._markVariantSeen(this.state.remediation.targetSkillId, returnCell);

    return {
      event: workingModelBanner ? 'TEMPORARY_WORKING_MODEL' : (unwindBridgeText ? 'DETOUR_UNWOUND' : 'RETURN_CHECK'),
      temporaryWorkingModel: workingModelBanner,
      unwindBridgeText,
      telemetryEvent,
      evalResult,
      prompt: this.getCurrentPrompt(),
    };
  }

  // --- Mode 1 Entry: startRemediation ----------------------------------------

  startRemediation({
    targetSkillId,
    initialMisconceptionId = null,
    hostItemId = null,
    returnCheckCellId = null,
    learnerFidelityTier = null,
    budgetOverrides = null,
    initialSkillLevels = null,
  }) {
    const targetSkill = this.pack.skillsById.get(targetSkillId);
    if (!targetSkill) {
      throw new Error(`Unknown targetSkillId: "${targetSkillId}"`);
    }

    this.state = this._createEmptyState();
    this.state.mode = 'remediation';
    this.state.status = 'active';
    this.state.startedAtMs = this.nowMs();
    this.state.learnerFidelityTier = learnerFidelityTier ?? targetSkill.fidelityTier ?? 3;
    if (budgetOverrides) {
      this.state.budget = { ...this.state.budget, ...budgetOverrides };
    }
    if (initialSkillLevels) {
      for (const [sid, lvl] of Object.entries(initialSkillLevels)) {
        if (this.state.skillMastery[sid]) {
          this.state.skillMastery[sid].level = Math.max(0, Math.min(5, Math.floor(lvl)));
        }
      }
    }

    const resolvedReturnCheckId = returnCheckCellId
      || this._findCheckCell(targetSkillId, { variantId: 'v1' })?.id
      || null;

    this.state.remediation = {
      hostItemId,
      targetSkillId,
      initialMisconceptionId,
      returnCheckCellId: resolvedReturnCheckId,
      inReturnCheck: false,
      returnCheckPassed: false,
      optOutTakeawayReturn: false,
    };

    // Open directly on fork (if initialMisconceptionId has one) or refute / discover — zero redundant intro
    let entryCell = null;
    if (initialMisconceptionId) {
      entryCell = this._findForkCell(initialMisconceptionId, null)
        || this._findRefuteCell(initialMisconceptionId, targetSkillId);
    }
    if (!entryCell) {
      entryCell = this._findRefuteCell(null, targetSkillId)
        || this._findDiscoverCell(targetSkillId)
        || this._findCheckCell(targetSkillId);
    }
    if (!entryCell) {
      throw new Error(`No remediation entry cell found for skill "${targetSkillId}"`);
    }

    this.state.callStack = [{
      skillId: targetSkillId,
      misconceptionId: initialMisconceptionId,
      cellId: entryCell.id,
      stepIndex: 0,
      edgeCostFromEntry: 0,
      callerContext: {},
      unwindBridgeTemplate: entryCell.unwindBridgeTemplate || null,
      isRootEntry: true,
      afterDetour: 'return-check',
    }];
    this._resetStepState();
    this._setActiveMeta({});

    return this.getCurrentPrompt();
  }

  // --- Mode 2 Entry: startMastery --------------------------------------------

  startMastery({
    targetSkillIds = null,
    learnerFidelityTier = 3,
    targetMasteryLevel = 4,
    initialSkillLevels = null,
    skipDiagnostic = false,
    budgetOverrides = null,
    prefs = null,
  } = {}) {
    this.state = this._createEmptyState();
    this.state.mode = 'mastery';
    this.state.startedAtMs = this.nowMs();
    this.state.learnerFidelityTier = learnerFidelityTier;
    if (budgetOverrides) {
      this.state.budget = { ...this.state.budget, ...budgetOverrides };
    }
    if (prefs) {
      this.state.prefs = { ...this.state.prefs, ...prefs };
    }

    const requestedSet = Array.isArray(targetSkillIds) && targetSkillIds.length
      ? new Set(targetSkillIds)
      : null;
    const orderedTarget = requestedSet
      ? this.pack.topoOrder.filter((id) => requestedSet.has(id))
      : [...this.pack.topoOrder];

    if (!orderedTarget.length) {
      throw new Error('No valid target skills for Mastery Mode');
    }

    if (initialSkillLevels) {
      for (const [sid, lvl] of Object.entries(initialSkillLevels)) {
        if (this.state.skillMastery[sid]) {
          this.state.skillMastery[sid].level = Math.max(0, Math.min(5, Math.floor(lvl)));
        }
      }
    }

    this.state.mastery = {
      targetSkillIds: orderedTarget,
      targetMasteryLevel: Math.max(3, Math.min(5, Math.floor(targetMasteryLevel || 4))),
      diagnostic: {
        active: !skipDiagnostic,
        candidates: [...orderedTarget],
        tested: [],
        turnsUsed: 0,
        maxTurns: Math.min(5, orderedTarget.length),
        proposedFrontierSkillId: null,
      },
      currentSkillId: null,
      pendingSynthesis: false,
      completedSkills: [],
    };

    if (skipDiagnostic) {
      this.state.status = 'mastery-plan';
      const frontier = this._computeFrontierSkill();
      this.state.mastery.diagnostic.proposedFrontierSkillId = frontier;
      return this.selectFrontierSkill(frontier);
    }

    this.state.status = 'diagnostic';
    return this._launchNextDiagnosticProbe();
  }

  _launchNextDiagnosticProbe() {
    const diag = this.state.mastery.diagnostic;
    if (!diag.candidates.length || diag.turnsUsed >= diag.maxTurns) {
      return this._finishDiagnostic();
    }

    const pivotIdx = Math.floor(diag.candidates.length / 2);
    const pivotSkillId = diag.candidates[pivotIdx];
    const checkCell = this._findCheckCell(pivotSkillId, { variantId: 'v1' });
    if (!checkCell) {
      diag.candidates = diag.candidates.filter((id) => id !== pivotSkillId);
      return this._launchNextDiagnosticProbe();
    }

    this.state.callStack = [{
      skillId: pivotSkillId,
      misconceptionId: null,
      cellId: checkCell.id,
      stepIndex: 0,
      edgeCostFromEntry: 0,
      callerContext: {},
      unwindBridgeTemplate: null,
      isRootEntry: true,
      afterDetour: 'diagnostic',
    }];
    this._resetStepState();
    this._setActiveMeta({ zeroTeaching: true });
    this._markVariantSeen(pivotSkillId, checkCell);

    return {
      event: 'DIAGNOSTIC_PROBE',
      pivotSkillId,
      diagnosticTurn: diag.turnsUsed + 1,
      maxDiagnosticTurns: diag.maxTurns,
      prompt: this.getCurrentPrompt(),
    };
  }

  _finishDiagnostic() {
    const diag = this.state.mastery.diagnostic;
    diag.active = false;
    const frontier = this._computeFrontierSkill();
    diag.proposedFrontierSkillId = frontier;
    this.state.status = 'mastery-plan';
    this.state.callStack = [];
    this._resetStepState();
    this._setActiveMeta({});

    const skillMapAscii = this.renderSkillMap(this.state.mastery.targetSkillIds);
    this.state.telemetry.push({
      kind: 'socratic-diagnostic-complete',
      turnsUsed: diag.turnsUsed,
      proposedFrontierSkillId: frontier,
      skillLevels: this.getSkillLevels(),
      timestampMs: this.nowMs(),
    });

    return {
      event: 'DIAGNOSTIC_COMPLETE',
      turnsUsed: diag.turnsUsed,
      proposedFrontierSkillId: frontier,
      skillLevels: this.getSkillLevels(),
      skillMapAscii,
      prompt: this.getCurrentPrompt(),
    };
  }

  _computeFrontierSkill() {
    const targets = this.state.mastery?.targetSkillIds || this.pack.topoOrder;
    for (const id of targets) {
      const lvl = this.state.skillMastery[id]?.level ?? 0;
      if (lvl < 4) return id;
    }
    for (const id of targets) {
      const lvl = this.state.skillMastery[id]?.level ?? 0;
      if (lvl < 5) return id;
    }
    return targets[0];
  }

  /**
   * Selects a skill to practice in Mastery Mode (accepting or overriding the
   * proposed frontier skill).
   */
  selectFrontierSkill(skillId, options = {}) {
    if (this.state.mode !== 'mastery') {
      throw new Error('selectFrontierSkill is only available in mastery mode');
    }
    if (!this.pack.skillsById.has(skillId)) {
      throw new Error(`Unknown skillId: "${skillId}"`);
    }
    this.state.status = 'active';
    this.state.mastery.currentSkillId = skillId;
    return this._launchNextCellForMasterySkill(skillId, options);
  }

  /**
   * Explicitly starts a specific cell kind for a skill (useful in Mastery Mode
   * or deterministic orchestration).
   */
  startSkillCell(skillId, cellKind = 'check', options = {}) {
    let cell = null;
    if (options.cellId) {
      cell = this.pack.cellsById.get(options.cellId) || null;
    } else if (cellKind === 'check') {
      cell = this._findCheckCell(skillId, options);
    } else if (cellKind === 'refute') {
      cell = this._findRefuteCell(options.misconceptionId || null, skillId);
    } else if (cellKind === 'discover') {
      cell = this._findDiscoverCell(skillId);
    } else if (cellKind === 'edge-case') {
      cell = this._findUnusedEdgeCaseCell(skillId);
    } else if (cellKind === 'formal-builder') {
      cell = this._findFormalBuilderCell(skillId);
    } else if (cellKind === 'synthesis') {
      cell = this.pack.cells.find((c) => c.cellKind === 'synthesis') || null;
    }
    if (!cell) {
      throw new Error(`No cell of kind "${cellKind}" found for skill "${skillId}"`);
    }

    this.state.status = 'active';
    if (this.state.mastery) {
      this.state.mastery.currentSkillId = skillId;
    }
    this.state.callStack = [{
      skillId,
      misconceptionId: options.misconceptionId || cell.forMisconception || null,
      cellId: cell.id,
      stepIndex: 0,
      edgeCostFromEntry: 0,
      callerContext: {},
      unwindBridgeTemplate: cell.unwindBridgeTemplate || null,
      isRootEntry: true,
      afterDetour: 'mastery-next',
    }];
    this._resetStepState();
    this._setActiveMeta({
      isSpacedReview: Boolean(options.isSpacedReview),
      isEdgeCase: cell.cellKind === 'edge-case',
      isFormalBuilder: cell.cellKind === 'formal-builder',
      leadInHeader: cell.cellKind === 'edge-case' ? EDGE_CASE_LEAD_IN : null,
    });
    if (cell.cellKind === 'check') {
      this._markVariantSeen(skillId, cell);
    }
    return this.getCurrentPrompt();
  }

  _launchNextCellForMasterySkill(skillId, options = {}) {
    const skill = this.pack.skillsById.get(skillId);
    const rec = this.state.skillMastery[skillId];

    // Check if an unannounced spaced review is due for another skill first
    if (!options.ignoreSpacedReview) {
      const dueSkillId = this._findDueSpacedReviewSkill(skillId);
      if (dueSkillId) {
        const reviewCheck = this._findCheckCell(dueSkillId, { preferUnseen: true });
        if (reviewCheck) {
          this.state.callStack = [{
            skillId: dueSkillId,
            misconceptionId: null,
            cellId: reviewCheck.id,
            stepIndex: 0,
            edgeCostFromEntry: 0,
            callerContext: {},
            unwindBridgeTemplate: null,
            isRootEntry: true,
            afterDetour: 'mastery-next',
          }];
          this._resetStepState();
          this._setActiveMeta({ isSpacedReview: true });
          this._markVariantSeen(dueSkillId, reviewCheck);
          return {
            event: 'SPACED_REVIEW_INJECTED',
            skillId: dueSkillId,
            prompt: this.getCurrentPrompt(),
          };
        }
      }
    }

    let cell = null;
    if (options.forceCheck || rec.queuedUnseenCheck) {
      rec.queuedUnseenCheck = false;
      cell = this._findCheckCell(skillId, { preferUnseen: true });
    } else if (rec.level <= 1) {
      const teachingCell = skill.instructionalTreatment === 'refutation'
        ? (this._findRefuteCell(null, skillId) || this._findDiscoverCell(skillId))
        : (this._findDiscoverCell(skillId) || this._findRefuteCell(null, skillId));
      if (teachingCell && !rec.completedTeachingCells.includes(teachingCell.id)) {
        cell = teachingCell;
      } else {
        cell = this._findCheckCell(skillId, { preferUnseen: true });
      }
    } else if (rec.level === 4 && !rec.passedMultiPointExplanation) {
      cell = this._findCheckCell(skillId, { preferUnseen: true, preferMultiPoint: true });
    } else {
      cell = this._findCheckCell(skillId, { preferUnseen: true });
    }

    if (!cell) {
      this.state.status = 'completed';
      return { event: 'SESSION_COMPLETE', prompt: this.getCurrentPrompt() };
    }

    this.state.callStack = [{
      skillId,
      misconceptionId: cell.forMisconception || null,
      cellId: cell.id,
      stepIndex: 0,
      edgeCostFromEntry: 0,
      callerContext: {},
      unwindBridgeTemplate: cell.unwindBridgeTemplate || null,
      isRootEntry: true,
      afterDetour: 'mastery-next',
    }];
    this._resetStepState();
    this._setActiveMeta({
      isSpacedReview: Boolean(options.isSpacedReview),
      workingModelBanner: options.workingModelBanner || null,
      unwindBridgeText: options.unwindBridgeText || null,
    });
    if (cell.cellKind === 'check') {
      this._markVariantSeen(skillId, cell);
    }

    return {
      event: 'CELL_STARTED',
      skillId,
      cellId: cell.id,
      cellKind: cell.cellKind,
      prompt: this.getCurrentPrompt(),
    };
  }

  _findDueSpacedReviewSkill(excludeSkillId = null) {
    const now = this.nowMs();
    const targets = this.state.mastery?.targetSkillIds || this.pack.topoOrder;
    for (const id of targets) {
      if (id === excludeSkillId) continue;
      const rec = this.state.skillMastery[id];
      if (!rec || !rec.needsSpacedReview || !rec.unassistedCheckPasses.length) continue;
      const lastPass = rec.unassistedCheckPasses[rec.unassistedCheckPasses.length - 1];
      const enoughOtherTurns = rec.otherSkillTurnsSinceLastPass >= SPACED_REVIEW_MIN_OTHER_TURNS;
      const enoughElapsedTime = (now - lastPass.timestampMs) >= SPACED_REVIEW_MIN_ELAPSED_MS;
      if (enoughOtherTurns || enoughElapsedTime) {
        return id;
      }
    }
    return null;
  }

  _recordOtherSkillTurn(completedSkillId) {
    if (!completedSkillId) return;
    for (const [id, rec] of Object.entries(this.state.skillMastery)) {
      if (id !== completedSkillId && rec.unassistedCheckPasses.length > 0 && rec.needsSpacedReview) {
        rec.otherSkillTurnsSinceLastPass += 1;
      }
    }
  }

  // --- Prompt View Builder ---------------------------------------------------

  getCurrentPrompt() {
    const { frame, cell, step } = this._currentCellAndStep();
    const meta = this.state.activeStepMeta;

    let interactionView = null;
    if (step) {
      if (this.state.awaitingApproachableCheck && step.hints?.approachableCheck) {
        interactionView = {
          mode: 'approachableCheck',
          prompt: resolveLocalized(step.hints.approachableCheck.prompt, this.locale)
            || resolveLocalized(step.prompt, this.locale),
          ...step.hints.approachableCheck.interaction,
        };
      } else if (
        this.state.activeInputMode === 'fallbackChoices'
        && step.interaction?.kind === 'semantic-socratic@1'
      ) {
        interactionView = {
          mode: 'fallbackChoices',
          kind: 'choice',
          options: step.interaction.fallbackChoices || [],
        };
      } else if (step.interaction?.kind === 'observe') {
        const wb = this.pack.workbenchesById.get(step.interaction.workbenchId);
        const preset = wb?.presets?.[step.interaction.presetId];
        interactionView = {
          mode: 'observe',
          kind: 'observe',
          workbenchId: step.interaction.workbenchId,
          presetId: step.interaction.presetId,
          modelBoundaries: wb ? resolveLocalized(wb.modelBoundaries, this.locale) : '',
          presetParams: preset?.params || {},
          interactiveControls: preset?.interactiveControls || [],
          requiredObservations: step.interaction.requiredObservations || [],
          observedControls: { ...this.state.observedControls },
        };
      } else if (step.interaction?.kind === 'formal-builder') {
        interactionView = {
          mode: 'formalBuilder',
          kind: 'formal-builder',
          allowTurnOptOut: this.pack.manifest?.formalExplanationBuilder?.allowTurnOptOut !== false,
          mappings: meta.formalMappingsView || (step.interaction.mappings || []).map((m) => ({
            sourcePointId: m.sourcePointId,
            label: resolveLocalized(m.label, this.locale),
            yourExplanation: '',
            examReadyStructure: (m.acceptedClauses || []).map((c) => ({
              id: c.id,
              text: resolveLocalized(c.text, this.locale),
            })),
          })),
        };
      } else {
        interactionView = {
          mode: 'default',
          ...step.interaction,
        };
      }
    }

    return {
      mode: this.state.mode,
      status: this.state.status,
      turnIndex: this.state.turnIndex,
      skillId: frame?.skillId || null,
      misconceptionId: frame?.misconceptionId || null,
      cellId: cell?.id || null,
      cellKind: cell?.cellKind || null,
      variantId: cell?.variantId || null,
      stepId: step?.id || null,
      phase: step?.phase || null,
      commitOnly: Boolean(step?.commitOnly),
      promptText: step ? resolveLocalized(step.prompt, this.locale) : null,
      leadInHeader: meta.leadInHeader || null,
      workingModelBanner: meta.workingModelBanner || null,
      unwindBridgeText: meta.unwindBridgeText || null,
      isReturnCheck: meta.isReturnCheck,
      isSpacedReview: meta.isSpacedReview,
      isEdgeCase: meta.isEdgeCase,
      isFormalBuilder: meta.isFormalBuilder,
      awaitingApproachableCheck: this.state.awaitingApproachableCheck,
      burdenRecoveryActive: this.state.burdenRecoveryActive,
      burdenRecoveryPhase: this.state.burdenRecoveryPhase,
      learnerFidelityTier: this.state.learnerFidelityTier,
      stepAttempts: this.state.stepAttempts,
      workbench: step?.workbench || cell?.workbench || null,
      interaction: interactionView,
      skillLevels: this.getSkillLevels(),
      deferredMasteryQueue: [...this.state.deferredMasteryQueue],
    };
  }

  // --- Commands --------------------------------------------------------------

  _parseCommand(input) {
    const raw = typeof input === 'string'
      ? input.trim()
      : (typeof input?.command === 'string' ? input.command.trim() : (typeof input?.text === 'string' ? input.text.trim() : ''));
    if (!raw) return null;
    const lower = raw.toLowerCase();
    if (lower === 'show progress') return { name: 'show-progress' };
    if (lower === 'easier') return { name: 'easier' };
    if (lower === 'harder') return { name: 'harder' };
    if (lower === 'just tell me' || lower === 'explain-directly' || lower === 'explain directly') {
      return { name: 'just-tell-me' };
    }
    if (lower === 'skip challenges' || lower === 'skip-challenges') return { name: 'skip-challenges' };
    if (lower === 'show-takeaway-and-return' || lower === 'show takeaway and return') {
      return { name: 'show-takeaway-and-return' };
    }
    if (lower === 'save state' || lower === 'save-state') return { name: 'save-state' };
    if (lower.startsWith('resume from:')) {
      return { name: 'resume-from', payload: raw.slice('resume from:'.length).trim() };
    }
    return null;
  }

  _handleCommand(cmd) {
    const { frame, cell, step } = this._currentCellAndStep();
    if (cmd.name === 'show-progress') {
      return {
        event: 'COMMAND_HANDLED',
        command: 'show-progress',
        skillMapAscii: this.renderSkillMap(),
        skillLevels: this.getSkillLevels(),
        prompt: this.getCurrentPrompt(),
      };
    }

    if (cmd.name === 'easier') {
      const prev = this.state.learnerFidelityTier;
      this.state.learnerFidelityTier = Math.max(1, prev - 1);
      if (step?.interaction?.kind === 'semantic-socratic@1') {
        this.state.activeInputMode = 'fallbackChoices';
        this.state.usedFallbackOnCurrentStep = true;
      }
      this.state.policyAuditLog.push({
        rule: 'learner-command',
        command: 'easier',
        prevFidelityTier: prev,
        nextFidelityTier: this.state.learnerFidelityTier,
        turnIndex: this.state.turnIndex,
      });
      return {
        event: 'COMMAND_HANDLED',
        command: 'easier',
        hintText: step?.hints?.concreteScaffold ? resolveLocalized(step.hints.concreteScaffold, this.locale) : null,
        prompt: this.getCurrentPrompt(),
      };
    }

    if (cmd.name === 'harder') {
      const prev = this.state.learnerFidelityTier;
      this.state.learnerFidelityTier = Math.min(3, prev + 1);
      this.state.prefs.skipOptionalChallenges = false;
      this.state.policyAuditLog.push({
        rule: 'learner-command',
        command: 'harder',
        prevFidelityTier: prev,
        nextFidelityTier: this.state.learnerFidelityTier,
        turnIndex: this.state.turnIndex,
      });
      return {
        event: 'COMMAND_HANDLED',
        command: 'harder',
        prompt: this.getCurrentPrompt(),
      };
    }

    if (cmd.name === 'skip-challenges') {
      this.state.prefs.skipOptionalChallenges = true;
      this.state.policyAuditLog.push({
        rule: 'learner-command',
        command: 'skip-challenges',
        turnIndex: this.state.turnIndex,
      });
      return {
        event: 'COMMAND_HANDLED',
        command: 'skip-challenges',
        prompt: this.getCurrentPrompt(),
      };
    }

    if (cmd.name === 'save-state') {
      const snapshot = this.exportState();
      return {
        event: 'STATE_SAVED',
        command: 'save-state',
        savedState: snapshot,
        serialized: JSON.stringify(snapshot),
        prompt: this.getCurrentPrompt(),
      };
    }

    if (cmd.name === 'resume-from') {
      const resumed = this.resumeFromState(cmd.payload);
      return {
        event: 'STATE_RESUMED',
        command: 'resume-from',
        prompt: resumed,
      };
    }

    if (cmd.name === 'show-takeaway-and-return') {
      const skillId = frame?.skillId || this.state.remediation?.targetSkillId;
      const budgetEval = this.evaluateDetourBudget({
        targetSkillId: skillId,
        targetMisconceptionId: frame?.misconceptionId || this.state.remediation?.initialMisconceptionId,
        optOut: true,
      });
      return this._deliverTemporaryWorkingModel(
        {
          targetSkillId: skillId,
          targetMisconceptionId: frame?.misconceptionId || this.state.remediation?.initialMisconceptionId,
          optOut: true,
        },
        budgetEval,
        { optOutBypass: true },
      );
    }

    if (cmd.name === 'just-tell-me') {
      const explanation = step?.hints?.conciseExplanation
        ? resolveLocalized(step.hints.conciseExplanation, this.locale)
        : '';
      this.state.usedHintOnCurrentStep = true;
      this.state.needsUnassistedCheckBeforeTwist = true;
      if (frame?.skillId && this.state.skillMastery[frame.skillId]) {
        const rec = this.state.skillMastery[frame.skillId];
        rec.queuedUnseenCheck = true;
        // Cap credit at Level 2 (never decrement existing higher mastery)
        if (rec.level < 2) rec.level = Math.min(2, rec.level);
      }
      this.state.policyAuditLog.push({
        rule: 'just-tell-me-direct-explanation',
        skillId: frame?.skillId || null,
        cellId: cell?.id || null,
        stepId: step?.id || null,
        turnIndex: this.state.turnIndex,
        creditCap: 2,
        queuedUnseenCheck: true,
      });

      if (step?.hints?.approachableCheck) {
        this.state.awaitingApproachableCheck = true;
        this.state.approachableCheckAttempts = 0;
        return {
          event: 'DIRECT_EXPLANATION',
          hintLevel: 3,
          hintType: 'conciseExplanation',
          hintText: explanation,
          directExplainOptOut: true,
          creditCap: 2,
          prompt: this.getCurrentPrompt(),
        };
      }

      // If current step has no approachableCheck (e.g., observe/fork), advance cleanly
      return this._advanceStepOrCell({
        passed: false,
        usedDirectExplain: true,
        hintText: explanation,
      });
    }

    return null;
  }

  // --- Main Turn Processor: submit(input) ------------------------------------

  async submit(input) {
    const cmd = this._parseCommand(input);
    if (cmd) {
      return this._handleCommand(cmd);
    }

    if (this.state.status === 'mastery-plan') {
      const requestedSkill = typeof input === 'object' && input?.skillId
        ? input.skillId
        : this.state.mastery?.diagnostic?.proposedFrontierSkillId;
      return this.selectFrontierSkill(requestedSkill);
    }

    if (this.state.status === 'completed' || this.state.status === 'idle') {
      return {
        event: 'SESSION_COMPLETE',
        prompt: this.getCurrentPrompt(),
      };
    }

    const { frame, cell, step } = this._currentCellAndStep();
    if (!frame || !cell || !step) {
      this.state.status = 'completed';
      return { event: 'SESSION_COMPLETE', prompt: this.getCurrentPrompt() };
    }

    this.state.turnIndex += 1;
    const dwellMs = typeof input === 'object' && typeof input?.dwellMs === 'number'
      ? input.dwellMs
      : null;
    const confidence = typeof input === 'object' ? (input?.confidence || null) : null;

    // 1. Handle awaiting approachableCheck (after Step-3 explanation or "just tell me")
    if (this.state.awaitingApproachableCheck) {
      return this._handleApproachableCheckSubmission(input, { frame, cell, step, dwellMs });
    }

    // 2. Handle Axiom step
    if (step.interaction?.kind === 'axiom') {
      return this._advanceStepOrCell({ passed: true, wasUnassistedFirstTry: false });
    }

    // 3. Handle Sandbox Observe step
    if (step.interaction?.kind === 'observe') {
      return this._handleObserveSubmission(input, { frame, cell, step });
    }

    // 4. Handle Formal Explanation Builder step
    if (step.interaction?.kind === 'formal-builder') {
      return this._handleFormalBuilderSubmission(input, { frame, cell, step });
    }

    // 5. Handle Fork diagnostic step (Mode 1)
    if (step.phase === 'fork') {
      return this._handleForkSubmission(input, { frame, cell, step });
    }

    // 6. Handle commit-only prediction step (e.g., consequence-commit in refute)
    if (step.commitOnly) {
      const chosenId = typeof input === 'string' ? input : input?.optionId;
      const adv = this._advanceStepOrCell({
        passed: true,
        committedOptionId: chosenId,
        wasUnassistedFirstTry: false,
      });
      return { ...adv, commitOnly: true };
    }

    // 7. Handle Graded Step (`choice`, `fallbackChoices`, or `semantic-socratic@1`)
    return this._handleGradedSubmission(input, { frame, cell, step, dwellMs, confidence });
  }

  _handleApproachableCheckSubmission(input, { frame, cell, step }) {
    const checkSpec = step.hints?.approachableCheck;
    const optionId = typeof input === 'string' ? input : input?.optionId;
    const correctId = checkSpec?.interaction?.correctOptionId
      || checkSpec?.interaction?.options?.find((o) => o.correct)?.id;
    const passed = optionId === correctId;

    this.state.approachableCheckAttempts += 1;
    if (!passed && this.state.approachableCheckAttempts < 2) {
      return {
        event: 'APPROACHABLE_CHECK_RETRY',
        passed: false,
        hintText: resolveLocalized(step.hints?.conciseExplanation, this.locale),
        prompt: this.getCurrentPrompt(),
      };
    }

    // Cap credit at Level 2 (follow-along), queue unseen check variant
    this.state.awaitingApproachableCheck = false;
    const skillId = frame.skillId;
    if (skillId && this.state.skillMastery[skillId]) {
      const rec = this.state.skillMastery[skillId];
      if (passed && rec.level < 2) {
        rec.level = 2;
      }
      rec.queuedUnseenCheck = true;
    }

    if (this.state.burdenRecoveryActive) {
      this.state.burdenRecoveryPhase = passed ? 'original-task' : 'direct-clarity';
    }

    return this._advanceStepOrCell({
      passed,
      usedDirectExplain: true,
      creditCap: 2,
      wasUnassistedFirstTry: false,
    });
  }

  _handleObserveSubmission(input, { frame, cell, step }) {
    const wb = this.pack.workbenchesById.get(step.interaction.workbenchId);
    const preset = wb?.presets?.[step.interaction.presetId];
    const actions = Array.isArray(input?.observations)
      ? input.observations
      : (input?.controlId !== undefined ? [{ controlId: input.controlId, value: input.value }] : []);

    const observationTexts = [];
    for (const act of actions) {
      const cid = act.controlId;
      const valStr = String(act.value);
      const seen = Array.isArray(this.state.observedControls[cid])
        ? this.state.observedControls[cid]
        : [];
      if (!seen.includes(valStr)) seen.push(valStr);
      this.state.observedControls[cid] = seen;
      const obsMap = preset?.observations?.[cid];
      if (obsMap && obsMap[valStr]) {
        observationTexts.push(resolveLocalized(obsMap[valStr], this.locale));
      }
    }

    const reqs = step.interaction.requiredObservations || [];
    const remaining = reqs.filter((r) => {
      const seen = this.state.observedControls[r.controlId];
      return !Array.isArray(seen) || !seen.includes(String(r.value));
    });

    if (remaining.length === 0) {
      const adv = this._advanceStepOrCell({ passed: true, wasUnassistedFirstTry: false });
      return {
        ...adv,
        observations: observationTexts,
      };
    }

    return {
      event: 'SANDBOX_OBSERVED',
      observations: observationTexts,
      remainingObservations: remaining,
      prompt: this.getCurrentPrompt(),
    };
  }

  _handleFormalBuilderSubmission(input, { frame, cell, step }) {
    const allowOptOut = this.pack.manifest?.formalExplanationBuilder?.allowTurnOptOut !== false;
    const rawText = typeof input === 'string' ? input.trim().toLowerCase() : '';
    const wantsOptOut = Boolean(input?.optOut) || rawText === 'skip formal' || rawText === 'opt out';

    if (wantsOptOut && allowOptOut) {
      this.state.policyAuditLog.push({
        rule: 'formal-builder-opt-out',
        skillId: frame.skillId,
        cellId: cell.id,
        turnIndex: this.state.turnIndex,
        conceptualPassPreserved: true,
      });
      this.state.telemetry.push({
        kind: 'socratic-formal-builder',
        skillId: frame.skillId,
        cellId: cell.id,
        optedOut: true,
        completed: false,
        timestampMs: this.nowMs(),
      });
      return this._completeFormalBuilder({ optedOut: true });
    }

    const mappings = step.interaction?.mappings || [];
    const selections = input?.selections || {};
    const valid = mappings.every((m) => {
      const chosen = selections[m.sourcePointId];
      if (!chosen) return false;
      return (m.acceptedClauses || []).some(
        (c) => c.id === chosen || resolveLocalized(c.text, this.locale) === chosen
      );
    });

    if (!valid) {
      return {
        event: 'FORMAL_BUILDER_RETRY',
        passed: false,
        hintText: 'Select one of the valid formal formulations for each confirmed conceptual point.',
        prompt: this.getCurrentPrompt(),
      };
    }

    const formalTexts = mappings.map((m) => {
      const chosen = selections[m.sourcePointId];
      const clause = (m.acceptedClauses || []).find(
        (c) => c.id === chosen || resolveLocalized(c.text, this.locale) === chosen
      );
      return clause ? resolveLocalized(clause.text, this.locale) : String(chosen || '');
    }).filter(Boolean);
    const prevMappingsView = Array.isArray(this.state.activeStepMeta?.formalMappingsView)
      ? this.state.activeStepMeta.formalMappingsView
      : [];
    const plainTexts = [...new Set(prevMappingsView.map((v) => String(v.yourExplanation || '').trim()).filter(Boolean))];

    this.state.telemetry.push({
      kind: 'socratic-formal-builder',
      skillId: frame.skillId,
      cellId: cell.id,
      optedOut: false,
      completed: true,
      selections,
      plainLanguageResponse: plainTexts.join(' '),
      formalBuilderResponse: formalTexts.join(' '),
      timestampMs: this.nowMs(),
    });
    return this._completeFormalBuilder({ optedOut: false });
  }

  _completeFormalBuilder({ optedOut }) {
    const pending = this.state.pendingAfterFormalBuilder;
    this.state.pendingAfterFormalBuilder = null;
    if (pending && pending.nextAction === 'complete-remediation') {
      this.state.callStack = [];
      this.state.status = 'completed';
      return {
        event: 'SESSION_COMPLETE',
        returnToLessonReady: true,
        formalBuilderOptedOut: optedOut,
        prompt: this.getCurrentPrompt(),
      };
    }
    if (pending && pending.nextAction === 'mastery-advance') {
      const skillId = pending.skillId;
      const nextSkill = this._pickNextMasterySkill(skillId);
      const res = this._launchNextCellForMasterySkill(nextSkill);
      return {
        ...res,
        formalBuilderCompleted: !optedOut,
        formalBuilderOptedOut: optedOut,
      };
    }
    return this._advanceStepOrCell({ passed: true, wasUnassistedFirstTry: false });
  }

  _handleForkSubmission(input, { frame, cell, step }) {
    const optionId = typeof input === 'string' ? input : input?.optionId;
    const option = (step.interaction?.options || []).find((o) => o.id === optionId);
    if (!option || !option.route) {
      return {
        event: 'INVALID_OPTION',
        prompt: this.getCurrentPrompt(),
      };
    }

    const route = option.route;
    if (route.action === 'VERIFY_LOCAL') {
      if (this.state.mode === 'remediation' && this.state.remediation?.returnCheckCellId) {
        return this._transitionToReturnCheck({});
      }
      return this._advanceStepOrCell({ passed: true, wasUnassistedFirstTry: false });
    }

    if (route.action === 'RUN_REFUTE') {
      const mcId = route.targetMisconceptionId || frame.misconceptionId;
      const targetSkillId = route.targetSkillId
        || this.pack.misconceptionsById.get(mcId)?.disruptsSkill
        || frame.skillId;
      const refuteCell = this._findRefuteCell(mcId, targetSkillId)
        || this._findDiscoverCell(targetSkillId);
      if (!refuteCell) {
        return this._transitionToReturnCheck({});
      }
      this.state.callStack.push({
        skillId: targetSkillId,
        misconceptionId: mcId || null,
        cellId: refuteCell.id,
        stepIndex: 0,
        edgeCostFromEntry: frame.edgeCostFromEntry,
        callerContext: route.callerContext || {},
        unwindBridgeTemplate: refuteCell.unwindBridgeTemplate || null,
        isRootEntry: false,
        afterDetour: 'unwind',
      });
      this._resetStepState();
      this._setActiveMeta({});
      return {
        event: 'LOCAL_REFUTE_STARTED',
        cellId: refuteCell.id,
        prompt: this.getCurrentPrompt(),
      };
    }

    if (route.action === 'ESCALATE_ROOT') {
      const currentMc = frame.misconceptionId
        ? this.pack.misconceptionsById.get(frame.misconceptionId)
        : null;
      const rooted = currentMc?.rootedIn || null;
      const targetMisconceptionId = route.targetMisconceptionId || rooted?.misconceptionId || null;
      const targetSkillId = route.targetSkillId
        || (targetMisconceptionId ? this.pack.misconceptionsById.get(targetMisconceptionId)?.disruptsSkill : null)
        || rooted?.prerequisiteSkillId
        || null;
      const callerContext = {
        ...(rooted?.callerContext || {}),
        ...(route.callerContext || {}),
      };
      return this._escalateToTarget({
        targetSkillId,
        targetMisconceptionId,
        edgeKind: route.edgeKind || rooted?.edgeKind || 'conceptual',
        cost: route.cost ?? rooted?.cost,
        callerContext,
        preferFork: Boolean(route.preferFork),
      });
    }

    return { event: 'UNHANDLED_ROUTE', prompt: this.getCurrentPrompt() };
  }

  _escalateToTarget(candidateTarget, extra = {}) {
    const budgetEval = this.evaluateDetourBudget(candidateTarget);
    if (!budgetEval.allowed) {
      return this._deliverTemporaryWorkingModel(candidateTarget, budgetEval);
    }

    const targetSkillId = candidateTarget.targetSkillId
      || this.pack.misconceptionsById.get(candidateTarget.targetMisconceptionId)?.disruptsSkill;
    const targetMcId = candidateTarget.targetMisconceptionId || null;

    let targetCell = null;
    if (candidateTarget.preferFork) {
      targetCell = this._findForkCell(targetMcId, targetSkillId);
    }
    if (!targetCell) {
      targetCell = this._findRefuteCell(targetMcId, targetSkillId)
        || this._findDiscoverCell(targetSkillId)
        || this._findForkCell(targetMcId, targetSkillId);
    }

    if (!targetCell) {
      return this._transitionToReturnCheck(extra);
    }

    this.state.callStack.push({
      skillId: targetSkillId,
      misconceptionId: targetMcId,
      cellId: targetCell.id,
      stepIndex: 0,
      edgeCostFromEntry: budgetEval.projectedEdgeCost,
      callerContext: candidateTarget.callerContext || {},
      unwindBridgeTemplate: targetCell.unwindBridgeTemplate || null,
      isRootEntry: false,
      afterDetour: 'unwind',
    });
    this._resetStepState();
    this._setActiveMeta({
      workingModelBanner: extra.workingModelBanner || null,
    });

    return {
      event: 'DETOUR_PUSHED',
      targetSkillId,
      targetMisconceptionId: targetMcId,
      projectedEdgeCost: budgetEval.projectedEdgeCost,
      cellId: targetCell.id,
      telemetryEvent: extra.telemetryEvent || null,
      prompt: this.getCurrentPrompt(),
    };
  }

  _enterMisconceptionRepair(entry, extra = {}) {
    const mc = this.pack.misconceptionsById.get(entry.misconceptionId);
    const targetSkillId = entry.targetSkillId || mc?.disruptsSkill || this._currentFrame()?.skillId;
    const frame = this._currentFrame();
    const isUpstream = targetSkillId && frame && targetSkillId !== frame.skillId;
    if (isUpstream) {
      return this._escalateToTarget({
        targetSkillId,
        targetMisconceptionId: entry.misconceptionId,
        callerContext: entry.callerContext || {},
      }, extra);
    }
    const refuteCell = this._findRefuteCell(entry.misconceptionId, targetSkillId)
      || this._findDiscoverCell(targetSkillId);
    if (!refuteCell) {
      return this._transitionToReturnCheck(extra);
    }
    this.state.callStack.push({
      skillId: targetSkillId,
      misconceptionId: entry.misconceptionId,
      cellId: refuteCell.id,
      stepIndex: 0,
      edgeCostFromEntry: frame?.edgeCostFromEntry ?? 0,
      callerContext: entry.callerContext || {},
      unwindBridgeTemplate: refuteCell.unwindBridgeTemplate || null,
      isRootEntry: false,
      afterDetour: 'unwind',
    });
    this._resetStepState();
    this._setActiveMeta({ workingModelBanner: extra.workingModelBanner || null });
    return {
      event: 'LOCAL_REFUTE_STARTED',
      targetSkillId,
      targetMisconceptionId: entry.misconceptionId,
      cellId: refuteCell.id,
      telemetryEvent: extra.telemetryEvent || null,
      prompt: this.getCurrentPrompt(),
    };
  }

  // --- Graded Step Handling (choice / fallbackChoices / semantic-socratic@1) -

  async _handleGradedSubmission(input, { frame, cell, step, dwellMs, confidence }) {
    const isFallbackMode = this.state.activeInputMode === 'fallbackChoices'
      && step.interaction?.kind === 'semantic-socratic@1';
    const isSemantic = step.interaction?.kind === 'semantic-socratic@1' && !isFallbackMode;

    let passed = false;
    let isDontKnow = false;
    let isFreeText = false;
    let rawText = '';
    let evalResult = null;
    let matchedMisconceptions = [];

    if (isSemantic) {
      isFreeText = true;
      rawText = typeof input === 'string' ? input : String(input?.text || '');
      const trimmed = rawText.trim();
      if (!trimmed || DONT_KNOW_RE.test(trimmed)) {
        isDontKnow = true;
      }
      evalResult = await this.evaluateFreeText(rawText, step.interaction.itemSpec, {
        attempt: this.state.stepAttempts + 1,
      });
      if (evalResult.routingSignal === 'DONT_KNOW') {
        isDontKnow = true;
      } else if (evalResult.routingSignal === 'CONCEPTUAL_PASS') {
        passed = true;
      } else if (
        evalResult.routingSignal === 'MISCONCEPTION_MATCH'
        || evalResult.routingSignal === 'SHOTGUN_CONTRADICTION'
      ) {
        matchedMisconceptions = (evalResult.matchedMisconceptions || []).map((m) => m.misconceptionId);
        if (!matchedMisconceptions.length && evalResult.matchedMisconceptionId) {
          matchedMisconceptions = [evalResult.matchedMisconceptionId];
        }
      }
    } else {
      const options = isFallbackMode
        ? (step.interaction?.fallbackChoices || [])
        : (step.interaction?.options || []);
      const optionId = typeof input === 'string' ? input : input?.optionId;
      const chosen = options.find((o) => o.id === optionId);
      const correctId = step.interaction?.correctOptionId
        || options.find((o) => o.correct)?.id;
      if (chosen?.isDontKnow || optionId === 'dont-know') {
        isDontKnow = true;
      } else if (optionId && optionId === correctId) {
        passed = true;
      } else if (chosen?.misconceptionIds?.length) {
        matchedMisconceptions = [...chosen.misconceptionIds];
      } else if (chosen?.misconceptionId) {
        matchedMisconceptions = [chosen.misconceptionId];
      }
    }

    // Mode 2 Binary-Search Diagnostic: zero teaching, immediate DAG split
    if (this.state.status === 'diagnostic') {
      return this._handleDiagnosticTurnResult({ frame, passed, isDontKnow });
    }

    // Run interaction-burden detector (NEVER decrements mastery levels!)
    const burdenCheck = detectBurdenSignal(this.state.burdenTracker, {
      turnIndex: this.state.turnIndex,
      dwellMs,
      passed,
      isDontKnow,
      isFreeText,
      text: rawText,
      wordCount: isFreeText ? countBurdenWords(rawText) : 0,
    });
    this.state.burdenTracker = burdenCheck.nextTracker;

    if (burdenCheck.triggered) {
      this.state.burdenRecoveryActive = true;
      this.state.burdenRecoveryPhase = 'direct-clarity';
      this.state.policyAuditLog.push(burdenCheck.auditEntry);
    }

    // Track prior high-confidence calibration BEFORE appending this turn
    const priorHighConf = this.state.confidenceHistory.filter((x) => x.highConfidence);

    if (passed) {
      const wasUnassistedFirstTry = this.state.stepAttempts === 0
        && !this.state.usedHintOnCurrentStep
        && !this.state.usedFallbackOnCurrentStep;

      const result = this._handlePassedGradedStep({
        frame,
        cell,
        step,
        wasUnassistedFirstTry,
        confidence,
        priorHighConf,
        evalResult,
        rawText,
      });

      this.state.confidenceHistory.push({
        highConfidence: confidence === 'high',
        passed: true,
        turnIndex: this.state.turnIndex,
        skillId: frame.skillId,
      });
      return result;
    }

    // Record failed graded turn in confidence history
    this.state.confidenceHistory.push({
      highConfidence: confidence === 'high',
      passed: false,
      turnIndex: this.state.turnIndex,
      skillId: frame.skillId,
    });

    // Demote if failed an unannounced spaced review in Mastery Mode
    if (this.state.activeStepMeta.isSpacedReview && frame.skillId) {
      const rec = this.state.skillMastery[frame.skillId];
      if (rec) {
        const prevLevel = rec.level;
        if (rec.level === 4) rec.level = 3;
        else if (rec.level === 3) rec.level = 2;
        rec.otherSkillTurnsSinceLastPass = 0;
        rec.needsSpacedReview = true;
        rec.queuedUnseenCheck = true;
        this.state.policyAuditLog.push({
          rule: 'spaced-review-failure-demotion',
          skillId: frame.skillId,
          prevLevel,
          nextLevel: rec.level,
          turnIndex: this.state.turnIndex,
        });
      }
    } else if (frame.skillId && this.state.skillMastery[frame.skillId]?.level === 0) {
      // Mark active gap (0 -> 1) on first unsuccessful attempt
      this.state.skillMastery[frame.skillId].level = 1;
    }

    // Topological Multi-Fault Sorting when >= 2 misconceptions trigger simultaneously
    if (matchedMisconceptions.length > 1) {
      const sorted = sortMisconceptionsTopologically(this.pack, matchedMisconceptions);
      this.state.policyAuditLog.push({
        rule: 'topological-multi-fault-sort',
        inputOrder: matchedMisconceptions,
        sortedOrder: sorted,
        turnIndex: this.state.turnIndex,
      });
      const [firstMc, ...restMcs] = sorted;
      this.state.pendingMisconceptionQueue.push(
        ...restMcs.map((mcId) => ({
          misconceptionId: mcId,
          targetSkillId: this.pack.misconceptionsById.get(mcId)?.disruptsSkill || frame.skillId,
          callerContext: {},
        }))
      );
      return this._enterMisconceptionRepair({
        misconceptionId: firstMc,
        targetSkillId: this.pack.misconceptionsById.get(firstMc)?.disruptsSkill || frame.skillId,
        callerContext: {},
      });
    }

    // Single upstream misconception detected during semantic probe -> Pre-Flight Detour Check
    if (matchedMisconceptions.length === 1) {
      const mcId = matchedMisconceptions[0];
      const mc = this.pack.misconceptionsById.get(mcId);
      if (mc && mc.disruptsSkill && mc.disruptsSkill !== frame.skillId) {
        return this._escalateToTarget({
          targetSkillId: mc.disruptsSkill,
          targetMisconceptionId: mcId,
          callerContext: mc.rootedIn?.callerContext || {},
        });
      }
      if (mc && mc.rootedIn && this.state.stepAttempts === 0 && step.phase === 'check' && this.state.mode === 'remediation' && !this.state.activeStepMeta.isReturnCheck) {
        const targetSkillId = mc.rootedIn.misconceptionId
          ? this.pack.misconceptionsById.get(mc.rootedIn.misconceptionId)?.disruptsSkill
          : mc.rootedIn.prerequisiteSkillId;
        if (targetSkillId && targetSkillId !== frame.skillId) {
          return this._escalateToTarget({
            targetSkillId,
            targetMisconceptionId: mc.rootedIn.misconceptionId || null,
            edgeKind: mc.rootedIn.edgeKind,
            cost: mc.rootedIn.cost,
            callerContext: mc.rootedIn.callerContext || {},
          });
        }
      }
    }

    // Explicit 3-Step Hint Ladder
    this.state.stepAttempts += 1;
    this.state.usedHintOnCurrentStep = true;

    const forceStep2 = burdenCheck.triggered
      || (this.state.burdenRecoveryActive && this.state.stepAttempts === 1)
      || evalResult?.attemptAction === 'SHOW_FALLBACK_CHOICES';

    const effectiveAttempt = this.state.stepAttempts >= 3
      ? 3
      : (forceStep2 ? 2 : this.state.stepAttempts);

    if (effectiveAttempt === 1) {
      const focusCue = step.hints?.focusCue
        ? resolveLocalized(step.hints.focusCue, this.locale)
        : (evalResult?.conceptual?.nextMissingProbe || '');
      return {
        event: 'HINT_LADDER',
        hintLevel: 1,
        hintType: 'focusCue',
        hintText: focusCue,
        evalResult,
        burdenSignal: burdenCheck.auditEntry,
        prompt: this.getCurrentPrompt(),
      };
    }

    if (effectiveAttempt === 2) {
      if (step.interaction?.kind === 'semantic-socratic@1') {
        this.state.activeInputMode = 'fallbackChoices';
        this.state.usedFallbackOnCurrentStep = true;
      }
      const scaffold = step.hints?.concreteScaffold
        ? resolveLocalized(step.hints.concreteScaffold, this.locale)
        : '';
      return {
        event: 'HINT_LADDER',
        hintLevel: 2,
        hintType: 'concreteScaffold',
        hintText: scaffold,
        switchedToFallbackChoices: this.state.activeInputMode === 'fallbackChoices',
        evalResult,
        burdenSignal: burdenCheck.auditEntry,
        prompt: this.getCurrentPrompt(),
      };
    }

    // Attempt 3+ -> Concise explanation + approachableCheck
    this.state.failedRepairAttempts += 1;
    this.state.needsUnassistedCheckBeforeTwist = true;
    const explanation = step.hints?.conciseExplanation
      ? resolveLocalized(step.hints.conciseExplanation, this.locale)
      : '';

    if (step.hints?.approachableCheck) {
      this.state.awaitingApproachableCheck = true;
      this.state.approachableCheckAttempts = 0;
      if (this.state.burdenRecoveryActive) {
        this.state.burdenRecoveryPhase = 'approachable-check';
      }
      return {
        event: 'HINT_LADDER',
        hintLevel: 3,
        hintType: 'conciseExplanation',
        hintText: explanation,
        evalResult,
        burdenSignal: burdenCheck.auditEntry,
        prompt: this.getCurrentPrompt(),
      };
    }

    return this._advanceStepOrCell({
      passed: false,
      usedDirectExplain: true,
      hintText: explanation,
    });
  }

  _handleDiagnosticTurnResult({ frame, passed, isDontKnow }) {
    const diag = this.state.mastery.diagnostic;
    const skillId = frame.skillId;
    diag.turnsUsed += 1;
    if (!diag.tested.includes(skillId)) {
      diag.tested.push(skillId);
    }

    if (passed) {
      const rec = this.state.skillMastery[skillId];
      if (rec && rec.level < 3) {
        rec.level = 3;
        rec.provisional = true;
      }
      const ancestors = getPrerequisiteAncestors(this.pack, skillId);
      for (const ancId of ancestors) {
        if (this.state.mastery.targetSkillIds.includes(ancId)) {
          const ancRec = this.state.skillMastery[ancId];
          if (ancRec && ancRec.level < 3) {
            ancRec.level = 3;
            ancRec.provisional = true;
          }
        }
      }
      // Remove pivot & ancestors -> step UP the DAG
      diag.candidates = diag.candidates.filter((id) => id !== skillId && !ancestors.has(id));
    } else {
      const rec = this.state.skillMastery[skillId];
      if (rec && rec.level < 1) {
        rec.level = 1;
      }
      const descendants = getDependentDescendants(this.pack, skillId);
      // Remove pivot & descendants -> step DOWN requires edges to isolate frontier
      diag.candidates = diag.candidates.filter((id) => id !== skillId && !descendants.has(id));
    }

    const next = this._launchNextDiagnosticProbe();
    return {
      ...next,
      lastDiagnosticSkillId: skillId,
      lastDiagnosticPassed: passed,
      lastDiagnosticDontKnow: isDontKnow,
    };
  }

  _handlePassedGradedStep({
    frame,
    cell,
    step,
    wasUnassistedFirstTry,
    confidence,
    priorHighConf,
    evalResult,
    rawText,
  }) {
    const skillId = frame.skillId;
    const rec = skillId ? this.state.skillMastery[skillId] : null;
    const meta = this.state.activeStepMeta;

    // Decrement twist cooldown on normal completed graded turns (not when firing a twist)
    if (!meta.isEdgeCase && this.state.twistCooldownTurns > 0) {
      this.state.twistCooldownTurns -= 1;
    }

    // Track burden recovery arc completion
    if (this.state.burdenRecoveryActive) {
      if (this.state.burdenRecoveryPhase === 'original-task') {
        this.state.burdenRecoveryPhase = 'delayed-check';
      } else if (this.state.burdenRecoveryPhase === 'delayed-check') {
        this.state.burdenRecoveryActive = false;
        this.state.burdenRecoveryPhase = null;
      }
    }

    // Update 0-5 mastery levels for checks / edge-cases
    if (rec) {
      if (cell.cellKind === 'edge-case') {
        rec.passedEdgeCase = true;
        if (rec.level === 4 && rec.passedMultiPointExplanation) {
          rec.level = 5;
        }
      } else if (cell.cellKind === 'check') {
        const variantKey = cell.variantId || cell.id;
        if (wasUnassistedFirstTry) {
          if (hasMultiPointRubric(step)) {
            rec.passedMultiPointExplanation = true;
          }
          const prevPasses = rec.unassistedCheckPasses;
          const prevDistinct = prevPasses.find((p) => p.variantId !== variantKey);
          const now = this.nowMs();
          const otherUnmastered = this.state.mode === 'mastery'
            ? (this.state.mastery?.targetSkillIds || []).filter(
                (sid) => sid !== skillId && (this.state.skillMastery[sid]?.level ?? 0) < 4
              ).length
            : 1;
          const qualifiesSpacedReview = Boolean(prevDistinct) && (
            meta.isSpacedReview
            || rec.otherSkillTurnsSinceLastPass >= SPACED_REVIEW_MIN_OTHER_TURNS
            || (now - prevDistinct.timestampMs) >= SPACED_REVIEW_MIN_ELAPSED_MS
            || otherUnmastered === 0
          );

          prevPasses.push({
            variantId: variantKey,
            turnIndex: this.state.turnIndex,
            timestampMs: now,
          });

          if (rec.level < 3) {
            rec.level = 3;
            rec.provisional = false;
            rec.needsSpacedReview = true;
            rec.otherSkillTurnsSinceLastPass = 0;
          } else if (rec.level === 3 && qualifiesSpacedReview) {
            rec.level = 4;
            rec.provisional = false;
            rec.needsSpacedReview = false;
            rec.otherSkillTurnsSinceLastPass = 0;
          } else if (rec.level === 3) {
            rec.provisional = false;
            rec.needsSpacedReview = true;
          }

          if (rec.level === 4 && rec.passedEdgeCase && rec.passedMultiPointExplanation) {
            rec.level = 5;
          }
        } else {
          // Passed with hints / scaffold -> Level 3 (supported)
          if (hasMultiPointRubric(step)) {
            rec.attemptedMultiPointExplanation = true;
          }
          if (rec.level < 3) {
            rec.level = 3;
            rec.provisional = false;
            rec.needsSpacedReview = true;
          }
        }
      }
    }

    // 1. Formal Explanation Builder Sequencing (credit conceptual pass first, then launch formal-builder!)
    const formalBuilderEnabled = this.state.prefs.enableFormalBuilder && !this.state.prefs.optOutFormalBuilder;
    if (
      formalBuilderEnabled
      && evalResult?.routingSignal === 'CONCEPTUAL_PASS'
      && evalResult?.formalOverlayNeeded === true
      && skillId
    ) {
      const fbCell = this._findFormalBuilderCell(skillId);
      if (fbCell) {
        const fbStep = fbCell.steps?.[0];
        const mappingsView = (fbStep?.interaction?.mappings || []).map((m) => ({
          sourcePointId: m.sourcePointId,
          label: resolveLocalized(m.label, this.locale),
          yourExplanation: evalResult.conceptual?.points?.[m.sourcePointId]?.displayText || rawText,
          examReadyStructure: (m.acceptedClauses || []).map((c) => ({
            id: c.id,
            text: resolveLocalized(c.text, this.locale),
          })),
        }));

        this.state.pendingAfterFormalBuilder = this.state.mode === 'remediation' && meta.isReturnCheck
          ? { nextAction: 'complete-remediation', skillId }
          : (this.state.mode === 'mastery' ? { nextAction: 'mastery-advance', skillId } : null);

        if (this.state.mode === 'remediation' && meta.isReturnCheck) {
          this.state.remediation.returnCheckPassed = true;
        }

        this.state.telemetry.push({
          kind: 'socratic-written-response',
          skillId,
          cellId: cell.id,
          phase: 'plain-discovery',
          plainLanguageResponse: rawText,
          timestampMs: this.nowMs(),
        });

        // Replace the completed conceptual check frame with the formal-builder frame
        if (frame.stepIndex + 1 >= cell.steps.length) {
          this.state.callStack.pop();
        }
        this.state.callStack.push({
          skillId,
          misconceptionId: null,
          cellId: fbCell.id,
          stepIndex: 0,
          edgeCostFromEntry: frame.edgeCostFromEntry,
          callerContext: {},
          unwindBridgeTemplate: null,
          isRootEntry: false,
          afterDetour: 'formal-done',
        });
        this._resetStepState();
        this._setActiveMeta({
          isFormalBuilder: true,
          formalMappingsView: mappingsView,
        });
        return {
          event: 'FORMAL_BUILDER_LAUNCHED',
          conceptualPassCredited: true,
          evalResult,
          formalMappings: mappingsView,
          prompt: this.getCurrentPrompt(),
        };
      }
    }

    // 2. Calibrated Edge-Case Twist Gate (Affirm-Before-Twist) on first-try unassisted check pass
    if (cell.cellKind === 'check' && wasUnassistedFirstTry && skillId) {
      const twistDecision = this._evaluateEdgeCaseTwistGate(skillId, confidence, priorHighConf);
      this.state.policyAuditLog.push(twistDecision.auditEntry);

      // Clear post-repair gate AFTER evaluating this intervening unassisted check pass
      if (this.state.needsUnassistedCheckBeforeTwist) {
        this.state.needsUnassistedCheckBeforeTwist = false;
      }

      if (twistDecision.fire) {
        const ecCell = twistDecision.edgeCaseCell;
        this.state.usedEdgeCaseCells.push(ecCell.id);
        this.state.twistCooldownTurns = TWIST_COOLDOWN_TURNS;
        if (this.state.mode === 'remediation' && meta.isReturnCheck) {
          this.state.remediation.returnCheckPassed = true;
        }
        // Replace the completed check frame with the edge-case twist frame
        if (frame.stepIndex + 1 >= cell.steps.length) {
          this.state.callStack.pop();
        }
        this.state.callStack.push({
          skillId,
          misconceptionId: null,
          cellId: ecCell.id,
          stepIndex: 0,
          edgeCostFromEntry: frame.edgeCostFromEntry,
          callerContext: {},
          unwindBridgeTemplate: null,
          isRootEntry: false,
          afterDetour: this.state.mode === 'remediation' && meta.isReturnCheck ? 'complete' : 'mastery-next',
        });
        this._resetStepState();
        this._setActiveMeta({
          isEdgeCase: true,
          leadInHeader: EDGE_CASE_LEAD_IN,
        });
        return {
          event: 'EDGE_CASE_TWIST',
          leadInHeader: EDGE_CASE_LEAD_IN,
          evalResult,
          prompt: this.getCurrentPrompt(),
        };
      }
    }

    // Otherwise advance step or complete cell
    return this._advanceStepOrCell({
      passed: true,
      wasUnassistedFirstTry,
      evalResult,
    });
  }

  _evaluateEdgeCaseTwistGate(skillId, confidence, priorHighConf) {
    const skill = this.pack.skillsById.get(skillId);
    const unusedEc = this._findUnusedEdgeCaseCell(skillId);

    let reason = null;
    if (!skill || skill.knowledgeType !== 'mechanism' || !unusedEc) {
      reason = 'non-mechanism-or-no-unused-edge-case';
    } else if (confidence !== 'high') {
      reason = 'confidence-not-high';
    } else if (priorHighConf.length >= CALIBRATION_MIN_PRIOR_TURNS) {
      const acc = priorHighConf.filter((x) => x.passed).length / priorHighConf.length;
      if (acc < CALIBRATION_MIN_ACCURACY) {
        reason = 'uncalibrated-high-confidence';
      }
    }

    if (!reason) {
      if (this.state.burdenRecoveryActive) {
        reason = 'burden-recovery-active';
      } else if (this.state.needsUnassistedCheckBeforeTwist) {
        reason = 'post-repair-needs-intervening-check';
      } else if (this.state.twistCooldownTurns > 0) {
        reason = 'twist-cooldown-active';
      } else if (this.state.prefs.skipOptionalChallenges) {
        reason = 'skip-optional-challenges';
      }
    }

    const fire = reason === null;
    return {
      fire,
      edgeCaseCell: fire ? unusedEc : null,
      auditEntry: {
        rule: 'edge-case-twist-gate',
        skillId,
        fired: fire,
        reason: fire ? null : reason,
        cellId: fire ? unusedEc.id : null,
        turnIndex: this.state.turnIndex,
      },
    };
  }

  // --- Step & Stack Unwind Advancement ---------------------------------------

  _advanceStepOrCell(outcome = {}) {
    const { frame, cell } = this._currentCellAndStep();
    if (!frame || !cell) {
      this.state.status = 'completed';
      return { event: 'SESSION_COMPLETE', prompt: this.getCurrentPrompt() };
    }

    // Advance to next step inside the same cell if any remain
    if (frame.stepIndex + 1 < cell.steps.length) {
      frame.stepIndex += 1;
      this._resetStepState();
      return {
        event: 'STEP_ADVANCED',
        passed: outcome.passed,
        evalResult: outcome.evalResult || null,
        hintText: outcome.hintText || null,
        prompt: this.getCurrentPrompt(),
      };
    }

    // Cell completed!
    const completedSkillId = frame.skillId;
    const completedCell = cell;
    const wasReturnCheck = this.state.activeStepMeta.isReturnCheck;
    const wasDirectExplain = Boolean(outcome.usedDirectExplain);

    if (
      completedSkillId
      && this.state.skillMastery[completedSkillId]
      && (completedCell.cellKind === 'refute' || completedCell.cellKind === 'discover')
    ) {
      const rec = this.state.skillMastery[completedSkillId];
      if (!rec.completedTeachingCells.includes(completedCell.id)) {
        rec.completedTeachingCells.push(completedCell.id);
      }
      if (!wasDirectExplain && rec.level < 3) {
        rec.level = Math.max(rec.level, 2);
      }
    }

    // Pop completed frame
    const popped = this.state.callStack.pop();
    this._resetStepState();

    // Record other-skill turn in Mastery Mode for spaced review scheduling
    if (this.state.mode === 'mastery' && completedSkillId) {
      this._recordOtherSkillTurn(completedSkillId);
    }

    // Compute unwind bridge text ONLY when every {{slot}} in the template is satisfied
    // by callerContext (local refute/discover cells have no upstream callerContext).
    const resolveBridge = (f) => {
      if (!f?.unwindBridgeTemplate) return null;
      const text = interpolateTemplate(f.unwindBridgeTemplate, f.callerContext || {}, this.locale);
      if (!text || /\{\{[^}]+\}\}/.test(text)) return null;
      return text;
    };
    const unwindBridgeText = resolveBridge(popped);

    // Mode 1 (Remediation) handling
    if (this.state.mode === 'remediation') {
      if (wasReturnCheck || popped?.afterDetour === 'complete') {
        if (wasReturnCheck) {
          this.state.remediation.returnCheckPassed = Boolean(outcome.passed);
        }
        this.state.callStack = [];
        this.state.status = 'completed';
        this._setActiveMeta({});
        return {
          event: 'SESSION_COMPLETE',
          passed: Boolean(outcome.passed),
          returnToLessonReady: Boolean(this.state.remediation.returnCheckPassed),
          evalResult: outcome.evalResult || null,
          prompt: this.getCurrentPrompt(),
        };
      }

      // If more misconceptions remain in the topologically sorted multi-fault queue
      if (this.state.pendingMisconceptionQueue.length > 0) {
        const next = this.state.pendingMisconceptionQueue.shift();
        const res = this._enterMisconceptionRepair(next);
        if (unwindBridgeText) {
          this.state.activeStepMeta.unwindBridgeText = unwindBridgeText;
          res.unwindBridgeText = unwindBridgeText;
          res.prompt = this.getCurrentPrompt();
        }
        return res;
      }

      // Unwind any intermediate fork frames on the callStack
      const collectedBridges = unwindBridgeText ? [unwindBridgeText] : [];
      while (this.state.callStack.length > 0) {
        const top = this.state.callStack[this.state.callStack.length - 1];
        const topCell = this.pack.cellsById.get(top.cellId);
        if (top.isRootEntry || topCell?.cellKind === 'fork') {
          const p = this.state.callStack.pop();
          const b = resolveBridge(p);
          if (b) collectedBridges.push(b);
          if (p.isRootEntry) break;
        } else {
          // Resume a paused non-fork parent cell
          const bridgeStr = collectedBridges.join(' ');
          this._setActiveMeta({ unwindBridgeText: bridgeStr || null });
          return {
            event: 'DETOUR_UNWOUND',
            unwindBridgeText: bridgeStr || null,
            evalResult: outcome.evalResult || null,
            prompt: this.getCurrentPrompt(),
          };
        }
      }

      // Transition to mandatory return-through-original-problem verification!
      return this._transitionToReturnCheck({
        unwindBridgeText: collectedBridges.join(' ') || null,
        evalResult: outcome.evalResult || null,
      });
    }

    // Mode 2 (Mastery) handling
    if (this.state.mode === 'mastery') {
      if (this.state.pendingMisconceptionQueue.length > 0) {
        const next = this.state.pendingMisconceptionQueue.shift();
        return this._enterMisconceptionRepair(next);
      }

      // If a refute/discover cell just finished, follow up with an unseen check on the same skill
      if (completedCell.cellKind === 'refute' || completedCell.cellKind === 'discover') {
        return this._launchNextCellForMasterySkill(completedSkillId, {
          forceCheck: true,
          unwindBridgeText,
        });
      }

      if (completedCell.cellKind === 'synthesis') {
        this.state.status = 'completed';
        return {
          event: 'SESSION_COMPLETE',
          skillLevels: this.getSkillLevels(),
          skillMapAscii: this.renderSkillMap(),
          prompt: this.getCurrentPrompt(),
        };
      }

      // Check if an unannounced spaced review is due on another skill
      const dueSkillId = this._findDueSpacedReviewSkill(completedSkillId);
      if (dueSkillId) {
        return this._launchNextCellForMasterySkill(dueSkillId, {
          forceCheck: true,
          isSpacedReview: true,
          ignoreSpacedReview: true,
        });
      }

      // If current skill still needs an unseen check (e.g. after "just tell me"),
      // only stay on it if an unseen check variant actually remains.
      const curRec = completedSkillId ? this.state.skillMastery[completedSkillId] : null;
      if (curRec?.queuedUnseenCheck) {
        const curChecks = (this.pack.cellsBySkill.get(completedSkillId) || []).filter((c) => c.cellKind === 'check');
        const seenCount = Array.isArray(curRec.seenCheckVariants) ? curRec.seenCheckVariants.length : 0;
        if (seenCount < curChecks.length) {
          return this._launchNextCellForMasterySkill(completedSkillId, { forceCheck: true });
        }
        curRec.queuedUnseenCheck = false;
      }

      // Otherwise advance to next skill in mastery plan
      const nextSkill = this._pickNextMasterySkill(completedSkillId);
      if (!nextSkill) {
        const synth = this.pack.cells.find((c) => c.cellKind === 'synthesis');
        if (synth && !this.state.mastery.pendingSynthesis) {
          this.state.mastery.pendingSynthesis = true;
          return {
            event: 'SYNTHESIS_STARTED',
            prompt: this.startSkillCell(synth.skills[0], 'synthesis', { cellId: synth.id }),
          };
        }
        this.state.status = 'completed';
        return {
          event: 'SESSION_COMPLETE',
          skillLevels: this.getSkillLevels(),
          skillMapAscii: this.renderSkillMap(),
          prompt: this.getCurrentPrompt(),
        };
      }

      return this._launchNextCellForMasterySkill(nextSkill);
    }

    this.state.status = 'completed';
    return { event: 'SESSION_COMPLETE', prompt: this.getCurrentPrompt() };
  }

  _pickNextMasterySkill(afterSkillId) {
    const targets = this.state.mastery?.targetSkillIds || this.pack.topoOrder;
    const targetLevel = this.state.mastery?.targetMasteryLevel ?? 4;
    const idx = targets.indexOf(afterSkillId);

    const hasRemainingCheck = (sid) => {
      const rec = this.state.skillMastery[sid];
      if (!rec) return false;
      const checks = (this.pack.cellsBySkill.get(sid) || []).filter((c) => c.cellKind === 'check');
      if (!checks.length) return false;
      const seenCount = Array.isArray(rec.seenCheckVariants) ? rec.seenCheckVariants.length : 0;
      return seenCount < checks.length;
    };

    // 1. Try next skills after current in topological order that are < 4 (and still have unseen work)
    for (let offset = 1; offset <= targets.length; offset++) {
      const cand = targets[(idx + offset) % targets.length];
      const rec = this.state.skillMastery[cand];
      const lvl = rec?.level ?? 0;
      if (lvl < 4) {
        // Never spin forever on any skill whose check variants are completely exhausted
        if (!hasRemainingCheck(cand)) continue;
        return cand;
      }
    }

    // 2. Only continue to Level 5 if targetMasteryLevel >= 5 and the skill still has an unseen multi-point check
    if (targetLevel >= 5) {
      for (let offset = 1; offset <= targets.length; offset++) {
        const cand = targets[(idx + offset) % targets.length];
        const rec = this.state.skillMastery[cand];
        const lvl = rec?.level ?? 0;
        if (lvl < 5 && !rec?.attemptedMultiPointExplanation && hasRemainingCheck(cand)) {
          return cand;
        }
      }
    }

    return null;
  }
}
