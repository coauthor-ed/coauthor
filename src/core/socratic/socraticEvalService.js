/**
 * socraticEvalService.js — Shared on-device evaluator service for `socratic-tutor@1`.
 *
 * Guarantees:
 *  - Singleton model lifecycle: shares one memoized `all-minilm-l6-v2` (q8)
 *    transformers.js pipeline promise (`globalThis.__coauthorSemanticPipelinePromise`)
 *    and one `ComputeEngine` promise (`globalThis.__coauthorComputeEnginePromise`)
 *    across `semantic-descriptive@1/@2` and `socratic-tutor@1` per tab.
 *  - Algebraic equation equivalence via `(LHS - RHS)` simplification matching
 *    `tools/socratic-scorer-bench.mjs` plus `makeStepConsistencyChecker(ce)` so
 *    opposite-sign equations never false-match.
 *  - Non-blocking background warm-up so structured turns render in < 16ms without
 *    awaiting model initialization.
 *  - Strict domain independence: zero subject-specific branches.
 */

import {
  createEmbedder,
  normalizeLatexSubscripts,
} from '../evaluators/semanticSimilarityEvaluator.js';
import {
  evaluateSocraticAnswer,
  normalizeSocraticMath,
} from '../evaluators/semanticSocraticEvaluator.js';

let _localEmbedderPromise = null;
let _embedderReady = false;
let _embedderState = 'idle'; // 'idle' | 'loading' | 'ready' | 'error'
let _embedderError = null;
let _localMathPromise = null;

function resolveVendorUrl(relPath) {
  try {
    return new URL(`../../../${relPath}`, import.meta.url).href;
  } catch {
    return `/${relPath}`;
  }
}

/**
 * Pure helper wrapping a `ComputeEngine` instance into Socratic math checkers:
 *  - `checkMathEquivalence(studentLatex, expectedLatex)` using `(LHS - RHS)`
 *    algebraic simplification so opposite-sign equations never false-match.
 *  - `checkStepConsistency` & `classifySpan` via `makeStepConsistencyChecker(ce)`.
 *
 * Exported separately so unit tests can verify algebraic equivalence directly.
 */
export function createComputeEngineMathCheckers(ce, makeStepChecker = null) {
  const memo = new Map();

  function checkMathEquivalence(studentLatex, expectedLatex) {
    const key = `${studentLatex}\0${expectedLatex}`;
    if (memo.has(key)) return memo.get(key);
    let res = false;
    try {
      const aNorm = normalizeSocraticMath(normalizeLatexSubscripts(String(studentLatex || '')));
      const bNorm = normalizeSocraticMath(normalizeLatexSubscripts(String(expectedLatex || '')));
      const a = ce.parse(aNorm);
      const b = ce.parse(bNorm);
      // Compare (LHS - RHS) against ±(LHS' - RHS') for Equal expressions because
      // ComputeEngine's a.isEqual(b) compares boolean truth values on Equal nodes.
      if (a.operator === 'Equal' && b.operator === 'Equal') {
        const diffA = ce.box(['Subtract', a.op1, a.op2]).simplify();
        const diffB = ce.box(['Subtract', b.op1, b.op2]).simplify();
        const negB = ce.box(['Negate', diffB]).simplify();
        res = (
          diffA.isSame(diffB)
          || diffA.isSame(negB)
          || diffA.isEqual(diffB) === true
          || diffA.isEqual(negB) === true
        );
      } else {
        const sa = a.simplify();
        const sb = b.simplify();
        res = sa.isSame(sb) || sa.isEqual(sb) === true;
      }
    } catch {
      const norm = (s) => String(s || '').replace(/\s+/g, '');
      res = norm(studentLatex) === norm(expectedLatex);
    }
    memo.set(key, res);
    return res;
  }

  const stepCheckers = typeof makeStepChecker === 'function'
    ? makeStepChecker(ce)
    : { checkStepConsistency: undefined, classifySpan: undefined };
  return {
    ce,
    checkMathEquivalence,
    checkStepConsistency: stepCheckers?.checkStepConsistency,
    classifySpan: stepCheckers?.classifySpan,
  };
}

/**
 * Returns the current synchronous status of the shared semantic embedder.
 */
export function getSemanticModelStatus() {
  if (_embedderReady) return { state: 'ready', error: null };
  return { state: _embedderState, error: _embedderError };
}

/**
 * Returns true iff the shared semantic embedder has already resolved.
 */
export function isSemanticModelReady() {
  return _embedderReady === true;
}

/**
 * Returns the shared singleton on-device semantic embedder (`all-minilm-l6-v2` q8)
 * wrapped with `createEmbedder`. Shares one promise across `semantic-descriptive@1/@2`
 * and `socratic-tutor@1` via `globalThis.__coauthorSemanticPipelinePromise`.
 *
 * @param {(pct: number) => void} [onProgress]
 * @returns {Promise<(text: string) => Promise<Float32Array>>}
 */
export function getSharedSemanticEmbedder(onProgress) {
  if (globalThis.__coauthorSemanticPipelinePromise) {
    const existing = globalThis.__coauthorSemanticPipelinePromise;
    existing.then(() => {
      _embedderReady = true;
      _embedderState = 'ready';
      _embedderError = null;
      if (typeof onProgress === 'function') {
        try { onProgress(100); } catch { /* ignore listener errors */ }
      }
    }).catch(() => {});
    return existing;
  }

  if (_localEmbedderPromise) {
    return _localEmbedderPromise;
  }

  _embedderState = 'loading';
  _embedderError = null;

  const p = (async () => {
    // 1. Prefer CoAuthor's existing modelLoader.js so semantic-descriptive@1/@2 and
    //    socratic-tutor@1 share identical progress/offline-cache handling and one pipeline.
    try {
      const loaderMod = await import('../../plugins/questions/semantic-descriptive/v1/modelLoader.js');
      if (typeof loaderMod.startEmbedder === 'function') loaderMod.startEmbedder();
      const embed = await loaderMod.loadEmbedder(onProgress);
      _embedderReady = true;
      _embedderState = 'ready';
      _embedderError = null;
      return embed;
    } catch (loaderErr) {
      // If modelLoader.js itself started downloading and failed for a runtime reason
      // (as opposed to an import-map / bare-specifier resolution error in standalone harnesses),
      // rethrow instead of attempting a second uncoordinated load.
      const msg = String(loaderErr?.message || loaderErr || '');
      const isSpecifierIssue = /Failed to resolve module specifier|Cannot find package|ERR_MODULE_NOT_FOUND|relative reference/i.test(msg);
      if (!isSpecifierIssue) {
        throw loaderErr;
      }
    }

    // 2. Fallback for standalone browser harnesses without CoAuthor's import map:
    //    load vendored transformers.web.js directly and publish to the same global singleton.
    if (globalThis.__coauthorSemanticPipelinePromise && globalThis.__coauthorSemanticPipelinePromise !== p) {
      const embed = await globalThis.__coauthorSemanticPipelinePromise;
      _embedderReady = true;
      _embedderState = 'ready';
      _embedderError = null;
      return embed;
    }

    globalThis.__coauthorSemanticPipelinePromise = p;
    const transformersUrl = resolveVendorUrl('vendor/transformers/transformers.web.js');
    const { pipeline, env } = await import(transformersUrl);
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    env.localModelPath = resolveVendorUrl('vendor/models/');
    env.backends.onnx.wasm.wasmPaths = resolveVendorUrl('vendor/transformers/ort/');
    env.backends.onnx.wasm.numThreads = 1;

    globalThis.__coauthorSemanticModelInitCount = (globalThis.__coauthorSemanticModelInitCount || 0) + 1;
    const extractor = await pipeline('feature-extraction', 'all-minilm-l6-v2', {
      dtype: 'q8',
      progress_callback: (ev) => {
        if (typeof onProgress === 'function' && ev && typeof ev.progress === 'number') {
          try { onProgress(Math.min(99, Math.round(ev.progress))); } catch { /* ignore */ }
        }
      },
    });
    const embed = createEmbedder(async (text) => {
      const out = await extractor(text, { pooling: 'mean', normalize: true });
      return Float32Array.from(out.data);
    });
    _embedderReady = true;
    _embedderState = 'ready';
    _embedderError = null;
    if (typeof onProgress === 'function') {
      try { onProgress(100); } catch { /* ignore */ }
    }
    return embed;
  })().catch((err) => {
    _localEmbedderPromise = null;
    if (globalThis.__coauthorSemanticPipelinePromise === p) {
      globalThis.__coauthorSemanticPipelinePromise = null;
    }
    _embedderReady = false;
    _embedderState = 'error';
    _embedderError = err?.message || String(err);
    throw err;
  });

  _localEmbedderPromise = p;
  return p;
}

/**
 * Returns the shared singleton `ComputeEngine` math checkers (`checkMathEquivalence`,
 * `checkStepConsistency`, `classifySpan`), loaded at most once per tab.
 */
export function getSharedMathCheckers() {
  if (globalThis.__coauthorComputeEnginePromise) {
    return globalThis.__coauthorComputeEnginePromise;
  }
  if (_localMathPromise) {
    return _localMathPromise;
  }

  const p = (async () => {
    let mod;
    try {
      mod = await import('vendor/compute-engine.js');
    } catch {
      mod = await import(resolveVendorUrl('vendor/compute-engine.js'));
    }
    globalThis.__coauthorComputeEngineInitCount = (globalThis.__coauthorComputeEngineInitCount || 0) + 1;
    const ce = new mod.ComputeEngine();
    let makeStepChecker = null;
    try {
      const mcMod = await import('../../plugins/questions/semantic-descriptive/v1/mathConsistency.js');
      makeStepChecker = mcMod.makeStepConsistencyChecker || null;
    } catch {
      // Optional in plain-Node contexts without import map; browser ESM always resolves it.
      makeStepChecker = null;
    }
    return createComputeEngineMathCheckers(ce, makeStepChecker);
  })().catch((err) => {
    _localMathPromise = null;
    if (globalThis.__coauthorComputeEnginePromise === p) {
      globalThis.__coauthorComputeEnginePromise = null;
    }
    throw err;
  });

  _localMathPromise = p;
  globalThis.__coauthorComputeEnginePromise = p;
  return p;
}

/**
 * Non-blocking background warm-up helper. Safe to call on plugin mount or when
 * a lesson contains `socraticRemediation` items; never rejects unhandled.
 */
export function warmupSocraticModels({ includeMath = false } = {}) {
  try {
    // In single-file standalone exports built without --with-heavy, vendor/transformers
    // is intentionally omitted; skip eager background warmup so file:// exports stay clean.
    if (
      typeof globalThis !== 'undefined' &&
      globalThis.__standalone &&
      globalThis.__standalone.files &&
      !globalThis.__standalone.files['vendor/transformers/transformers.web.js']
    ) {
      return;
    }
    getSharedSemanticEmbedder().catch(() => {});
    if (includeMath) {
      getSharedMathCheckers().catch(() => {});
    }
  } catch {
    // Non-blocking warm-up must never throw synchronously into UI rendering
  }
}

/**
 * Returns true when an itemSpec + learner answer may require symbolic math checking.
 */
export function itemSpecNeedsMath(itemSpec, answerText = '') {
  if (!itemSpec || !String(answerText || '').includes('$')) return false;
  if (itemSpec.answerMode === 'math') return true;
  if (Array.isArray(itemSpec.rubric) && itemSpec.rubric.some((r) => Boolean(r?.expectedMath))) {
    return true;
  }
  if (Array.isArray(itemSpec.misconceptionRubric) && itemSpec.misconceptionRubric.some((m) => Boolean(m?.faultMath))) {
    return true;
  }
  return false;
}

/**
 * Evaluates a free-text/symbolic-math `semantic-socratic@1` response using the
 * shared singleton MiniLM embedder and lazy singleton ComputeEngine checkers.
 */
export async function evaluateSocraticFreeText(answerText, itemSpec, options = {}) {
  const embed = typeof options.embed === 'function'
    ? options.embed
    : await getSharedSemanticEmbedder();

  let mathCheckers = null;
  if (options.checkMathEquivalence) {
    mathCheckers = {
      checkMathEquivalence: options.checkMathEquivalence,
      checkStepConsistency: options.checkStepConsistency,
      classifySpan: options.classifySpan,
    };
  } else if (itemSpecNeedsMath(itemSpec, answerText)) {
    try {
      mathCheckers = await getSharedMathCheckers();
    } catch {
      mathCheckers = null;
    }
  }

  return evaluateSocraticAnswer(embed, answerText, itemSpec, {
    attempt: options.attempt ?? 1,
    thresholds: options.thresholds,
    checkMathEquivalence: mathCheckers?.checkMathEquivalence,
    checkStepConsistency: mathCheckers?.checkStepConsistency,
    classifySpan: mathCheckers?.classifySpan,
  });
}
