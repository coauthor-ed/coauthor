/**
 * mathEvaluatorWorker.js — Web Worker that sandboxes mathjs formula evaluation.
 *
 * Runs mathjs inside an isolated thread. The main thread posts:
 *   { formula: string, scope: object }
 * and receives:
 *   { ok: true, value: number } | { ok: false, error: string }
 *
 * The 1000ms timeout is enforced on the main-thread call site via
 * evaluateWithTimeout() exported from this module as a helper.
 * (HLD §7.4, Appendix B.4)
 */

import { appUrl } from './basePath.js';
import { isOpaqueOrigin } from './runtimeEnv.js';

const MAX_FORMULA_LEN = 240;
const MAX_AST_NODES = 64;

const ALLOWED_OPS = new Set([
  '+', '-', '*', '/', '^', '%',
  '<', '<=', '>', '>=', '==', '!=',
  'and', 'or', 'not', 'xor',
]);

const ALLOWED_REL_CONDS = new Set([
  'smaller', 'smallerEq', 'larger', 'largerEq', 'equal', 'unequal',
]);

const ALLOWED_SCALAR_FNS = new Set([
  'sin', 'cos', 'tan', 'sec', 'csc', 'cot',
  'asin', 'acos', 'atan', 'atan2',
  'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
  'sqrt', 'cbrt', 'nthRoot', 'abs', 'sign',
  'exp', 'expm1', 'log', 'log10', 'log2', 'log1p',
  'floor', 'ceil', 'round', 'fix',
  'min', 'max', 'mod', 'pow', 'hypot', 'square', 'cube',
]);

const SAFE_CONSTS = new Map([
  ['pi', Math.PI],
  ['PI', Math.PI],
  ['e', Math.E],
  ['E', Math.E],
  ['tau', Math.PI * 2],
  ['phi', (1 + Math.sqrt(5)) / 2],
  ['LN2', Math.LN2],
  ['LN10', Math.LN10],
  ['true', true],
  ['false', false],
]);

let _inSandboxMath = null;

async function getInSandboxMath() {
  if (!_inSandboxMath) {
    _inSandboxMath = import(MATHJS_URL).then(({ create, all }) => create(all));
  }
  return _inSandboxMath;
}

/**
 * Validates and compiles a mathjs formula against the opaque-sandbox AST allowlist.
 * Exported for direct unit testing.
 */
export function validateAndCompileFormula(math, formula, allowedVars = new Set()) {
  if (typeof formula !== 'string') throw new Error('Formula must be a string');
  if (formula.length > MAX_FORMULA_LEN) throw new Error('Formula exceeds max length');
  const root = math.parse(formula);
  let count = 0;
  root.traverse((node, path, parent) => {
    if (++count > MAX_AST_NODES) throw new Error('Formula exceeds max AST nodes');
    switch (node.type) {
      case 'ConstantNode':
        if (typeof node.value !== 'number' && typeof node.value !== 'boolean') {
          throw new Error(`Disallowed constant type: ${typeof node.value}`);
        }
        break;
      case 'ParenthesisNode':
      case 'ConditionalNode':
        break;
      case 'RelationalNode':
        if (!Array.isArray(node.conditionals) || !node.conditionals.every((c) => ALLOWED_REL_CONDS.has(c))) {
          throw new Error('Disallowed relational operator');
        }
        break;
      case 'OperatorNode':
        if (!ALLOWED_OPS.has(node.op)) {
          throw new Error(`Disallowed operator: ${node.op}`);
        }
        break;
      case 'FunctionNode':
        if (node.fn?.type !== 'SymbolNode' || !ALLOWED_SCALAR_FNS.has(node.fn.name)) {
          throw new Error(`Disallowed function: ${node.fn?.name || node.fn?.type}`);
        }
        break;
      case 'SymbolNode':
        if (parent?.type === 'FunctionNode' && path === 'fn') break;
        if (!SAFE_CONSTS.has(node.name) && !allowedVars.has(node.name)) {
          throw new Error(`Disallowed symbol: ${node.name}`);
        }
        break;
      default:
        throw new Error(`Disallowed AST node: ${node.type}`);
    }
  });
  return root.compile();
}

function buildSafeScopeMap(scope) {
  const map = new Map(SAFE_CONSTS);
  if (scope && typeof scope === 'object') {
    for (const [k, v] of Object.entries(scope)) {
      if (typeof v === 'number' && Number.isFinite(v) && !ALLOWED_SCALAR_FNS.has(k)) {
        map.set(k, v);
      }
    }
  }
  return map;
}

function collectAllowedVars(scopes) {
  const vars = new Set();
  for (const s of scopes) {
    if (s && typeof s === 'object') {
      for (const [k, v] of Object.entries(s)) {
        if (typeof v === 'number' && Number.isFinite(v) && !ALLOWED_SCALAR_FNS.has(k)) {
          vars.add(k);
        }
      }
    }
  }
  return vars;
}

async function evalInSandboxSingle(formula, scope) {
  try {
    const math = await getInSandboxMath();
    const scopeMap = buildSafeScopeMap(scope);
    const allowedVars = new Set(scopeMap.keys());
    const compiled = validateAndCompileFormula(math, formula, allowedVars);
    return { ok: true, value: Number(compiled.evaluate(scopeMap)) };
  } catch (e) {
    return { ok: false, error: e.message || String(e) };
  }
}

async function evalInSandboxMany(formula, scopes, timeoutMs = 1000) {
  try {
    const math = await getInSandboxMath();
    const list = Array.isArray(scopes) ? scopes : [];
    const allowedVars = collectAllowedVars(list);
    const compiled = validateAndCompileFormula(math, formula, allowedVars);
    const t0 = performance.now();
    const values = new Array(list.length);
    for (let i = 0; i < list.length; i++) {
      if ((i & 15) === 15 && performance.now() - t0 > timeoutMs) {
        return { ok: false, error: 'timeout' };
      }
      try {
        values[i] = Number(compiled.evaluate(buildSafeScopeMap(list[i])));
      } catch {
        values[i] = null;
      }
    }
    return { ok: true, values };
  } catch (e) {
    return { ok: false, error: e.message || String(e) };
  }
}

// Resolved once, in real module scope (this file, unlike the blob: worker
// below, has a real import.meta.url basePath.js can anchor against) — a
// blob: worker has no origin of its own to resolve a root-relative
// "/vendor/mathjs.js" against (see the comment inside WORKER_SRC), and
// `self.location.origin` alone drops the app's own subpath at a
// subdirectory deployment (cross-device-sync sprint, Stage 2), so the
// fully-qualified URL is baked into the worker source as a string instead.
const MATHJS_URL = appUrl('vendor/mathjs.js');

// ── Worker code (inline as a Blob so it stays a single file) ─────────────────
// Handles two message shapes, both keyed by the same `id`/timeout contract:
//   { id, formula, scope }   -> single evaluation, { id, ok, value } | { id, ok: false, error }
//   { id, formula, scopes }  -> batch evaluation (e.g. sampling a curve, or
//     scoring several plotted points in one round trip instead of one
//     postMessage per point) -> { id, ok: true, values: (number|null)[] },
//     one entry per scope, `null` for a scope that itself failed to
//     evaluate (a single bad point must never fail the whole batch).
const WORKER_SRC = `
// self.onmessage is assigned SYNCHRONOUSLY, before mathjs (a ~400KB module)
// has even started fetching — the opposite ordering (assigning onmessage
// only inside the import()'s .then()) is a real bug that shipped here
// once already: the very first postMessage from the main thread, sent
// immediately after 'new Worker()', arrives before any listener exists and
// is silently lost — the caller's own timeout then fires and reports a
// false "couldn't evaluate" failure on exactly the first call, working
// fine on every call after (once the import has resolved). Loading mathjs
// lazily on the first real message (cached after) keeps the same "nothing
// downloaded until actually needed" behavior without that race.
//
// A dynamic import() from a blob: worker cannot resolve a root-absolute
// specifier ("/vendor/mathjs.js") — blob: URLs have no origin for the
// resolver to anchor a root-relative path against, so that form throws
// "Failed to resolve module specifier" even though the exact same path
// resolves fine from the main thread. A fully-qualified absolute URL,
// computed on the main thread via appUrl() and interpolated in below,
// resolves correctly either way — and unlike a self.location.origin-based
// URL, it's still correct at a subdirectory deployment.
let _mathReady = null;
function getMath() {
  if (!_mathReady) {
    _mathReady = import('${MATHJS_URL}').then(({ create, all }) => create(all));
  }
  return _mathReady;
}
self.onmessage = async ({ data: { id, formula, scope, scopes } }) => {
  try {
    const math = await getMath();
    if (scopes) {
      const values = scopes.map((s) => {
        try { return Number(math.evaluate(formula, s)); }
        catch { return null; }
      });
      self.postMessage({ id, ok: true, values });
    } else {
      const value = math.evaluate(formula, scope);
      self.postMessage({ id, ok: true, value: Number(value) });
    }
  } catch (e) {
    self.postMessage({ id, ok: false, error: e.message });
  }
};
`;

let _worker = null;
let _pendingCalls = new Map();
let _nextId = 1;

function getWorker() {
  if (_worker) return _worker;
  const blob = new Blob([WORKER_SRC], { type: 'application/javascript' });
  _worker = new Worker(URL.createObjectURL(blob), { type: 'module' });
  _worker.onmessage = ({ data }) => {
    const resolve = _pendingCalls.get(data.id);
    if (resolve) { _pendingCalls.delete(data.id); resolve(data); }
  };
  _worker.onerror = (e) => {
    // Resolve all pending calls with error so nothing hangs
    for (const [id, resolve] of _pendingCalls) {
      resolve({ id, ok: false, error: e.message });
    }
    _pendingCalls.clear();
    _worker = null; // allow re-creation on next call
  };
  return _worker;
}

/** Shared by evaluateWithTimeout/evaluateManyWithTimeout — races one posted
 *  message against timeoutMs, resolving exactly once either way. */
function callWorker(message, timeoutMs) {
  return new Promise(resolve => {
    const id = _nextId++;
    const timer = setTimeout(() => {
      _pendingCalls.delete(id);
      resolve({ ok: false, error: 'timeout' });
    }, timeoutMs);

    _pendingCalls.set(id, result => {
      clearTimeout(timer);
      resolve(result);
    });

    try {
      getWorker().postMessage({ id, ...message });
    } catch (e) {
      clearTimeout(timer);
      _pendingCalls.delete(id);
      resolve({ ok: false, error: e.message });
    }
  });
}

/**
 * Evaluate a mathjs formula in the sandboxed worker with a timeout.
 * @param {string} formula  e.g. "a * t"
 * @param {object} scope    e.g. { a: 3.5, t: 7 }
 * @param {number} timeoutMs  Default 1000ms per HLD spec
 * @returns {Promise<{ok: boolean, value?: number, error?: string}>}
 */
export function evaluateWithTimeout(formula, scope, timeoutMs = 1000) {
  if (isOpaqueOrigin()) return evalInSandboxSingle(formula, scope);
  return callWorker({ formula, scope }, timeoutMs);
}

/**
 * Evaluate the same mathjs formula against many scopes in a single worker
 * round trip — used to sample a curve's points for plotting, or to score
 * several student-plotted points at once, instead of one postMessage per
 * point. A scope that itself fails to evaluate becomes `null` in `values`
 * (same position), never fails the whole batch.
 * @param {string} formula  e.g. "2*x + 3"
 * @param {object[]} scopes  e.g. [{x: 0}, {x: 1}, {x: 2}]
 * @param {number} timeoutMs  Default 1000ms per HLD spec — applies to the
 *   whole batch, not per-scope.
 * @returns {Promise<{ok: boolean, values?: (number|null)[], error?: string}>}
 */
export function evaluateManyWithTimeout(formula, scopes, timeoutMs = 1000) {
  if (isOpaqueOrigin()) return evalInSandboxMany(formula, scopes, timeoutMs);
  return callWorker({ formula, scopes }, timeoutMs);
}

/**
 * Fire-and-forget: creates the worker and starts loading mathjs (~400KB)
 * ahead of time, so a plugin's first REAL evaluation isn't racing the
 * DoS-protection timeout above against a cold module download too — call
 * this as soon as a plugin that will need evaluation mounts (e.g.
 * plot-function@1's init(), a companion `data.graph`'s mount), not only
 * right before the student's answer needs scoring. Uses a generous 8s
 * timeout of its own (this is a one-time network+parse cost, not the
 * per-formula DoS budget evaluateWithTimeout/evaluateManyWithTimeout
 * enforce) and never throws — a failed warmup just means the first real
 * call pays the cold-start cost itself instead.
 */
export function warmup() {
  if (isOpaqueOrigin()) {
    getInSandboxMath().catch(() => {});
    return;
  }
  callWorker({ formula: '1', scope: {} }, 8000).catch(() => {});
}
