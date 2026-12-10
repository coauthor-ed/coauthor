/**
 * socraticEpisode.js - Pure v0.3 runtime reducer, router, canonical graph hash,
 * evidence/misconception derivation, structural validator, and headless route walker
 * for `socratic-episode@1`.
 *
 * Zero DOM / Lit / IndexedDB / WebCrypto imports: runs identically in Node and plain-HTTP browsers.
 */

import { gradeNumeric } from '../math/numericAnswer.js';

export const NODE_KINDS = ['choice', 'multi', 'order', 'numeric', 'confidence', 'explain', 'observe', 'route', 'exit'];
export const LEARNER_KINDS = new Set(['choice', 'multi', 'order', 'numeric', 'confidence', 'explain', 'observe']);
export const RESPONSE_KINDS = new Set(['choice', 'multi', 'order', 'numeric']);
export const EXIT_OUTCOMES = new Set(['complete', 'supported', 'unresolved', 'skipped']);
export const MAX_ROUTE_HOPS = 16;

const ID_RE = /^[a-z][a-z0-9-]*$/;
const SKILL_ID_RE = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/;
const STEP_MARKER_RE = /<!--\s*STEP\s*-->/i;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k);

function deepClone(v) {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(deepClone);
  const out = {};
  for (const k of Object.keys(v)) out[k] = deepClone(v[k]);
  return out;
}

/** Local calendar day YYYY-MM-DD derived from a Date or ISO timestamp. */
export function toLocalDay(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  const p2 = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

function normalizeScaffold(scaffold) {
  if (!scaffold) return [];
  if (typeof scaffold === 'string') return [scaffold];
  if (Array.isArray(scaffold)) return scaffold.filter((s) => typeof s === 'string' && s);
  return [];
}

function optValue(opt) {
  if (opt !== null && typeof opt === 'object') {
    if (own(opt, 'value')) return opt.value;
    if (own(opt, 'id')) return opt.id;
  }
  return opt;
}

function canonicalize(value) {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(canonicalize);
  const out = {};
  for (const k of Object.keys(value).sort()) {
    if (value[k] !== undefined) out[k] = canonicalize(value[k]);
  }
  return out;
}

// ---------------------------------------------------------------- pure-JS SHA-256 (UTF-8)

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function utf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str);
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const c2 = str.charCodeAt(++i);
      const cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return new Uint8Array(out);
}

function sha256Hex(str) {
  const bytes = utf8Bytes(str);
  const bitLen = bytes.length * 8;
  const padLen = ((bytes.length + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(padLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => x.toString(16).padStart(8, '0')).join('');
}

// ---------------------------------------------------------------- graphHash & scene metadata

/**
 * Extract execution-relevant scene contract from a scene class (or scene instance) for `computeGraphHash`.
 * Intentionally omits localised prose (`ariaLabel`, `observations`).
 */
export function extractSceneMeta(sceneOrClass) {
  if (!sceneOrClass) return null;
  const cls = typeof sceneOrClass === 'function' ? sceneOrClass : (sceneOrClass.constructor || sceneOrClass);
  const rawStates = cls?.EPISODE_STATES ?? sceneOrClass?.EPISODE_STATES ?? sceneOrClass?.episodeStates ?? null;
  const rawControls = cls?.CONTROLS ?? sceneOrClass?.CONTROLS ?? sceneOrClass?.controls ?? null;
  if (!rawStates && !rawControls) return null;

  let episodeStates = null;
  if (isObj(rawStates)) {
    episodeStates = {};
    for (const sid of Object.keys(rawStates).sort()) {
      const s = rawStates[sid];
      if (!isObj(s)) continue;
      episodeStates[sid] = {
        beat: s.beat ?? null,
        count: s.count ?? null,
        world: s.world ?? null,
        params: isObj(s.params) ? canonicalize(s.params) : null,
        interactiveControls: Array.isArray(s.interactiveControls)
          ? [...s.interactiveControls].map(String).sort()
          : [],
      };
    }
  }

  let controls = null;
  if (Array.isArray(rawControls)) {
    controls = rawControls.filter(isObj).map((c) => ({
      id: c.id ?? null,
      type: c.type ?? null,
      value: c.value ?? null,
      min: c.min ?? null,
      max: c.max ?? null,
      step: c.step ?? null,
      options: Array.isArray(c.options) ? c.options.map(optValue) : null,
    }));
  }

  return { episodeStates, controls };
}

function normalizeSceneMeta(sceneMeta) {
  if (!sceneMeta) return null;
  if (typeof sceneMeta === 'function' || own(sceneMeta, 'EPISODE_STATES') || own(sceneMeta, 'CONTROLS')) {
    return extractSceneMeta(sceneMeta);
  }
  return extractSceneMeta(sceneMeta);
}

/**
 * Compute execution-complete canonical hash over all execution-relevant fields of `graph` and `sceneMeta` (v0.3 §10.2).
 * Prose fields (`title`, `description`, `reviewNote`, `options[].text`, `options[].feedback`, `.md`, `ariaLabel`, `observations`)
 * are excluded so typo/copy edits never invalidate active snapshots.
 */
export function computeGraphHash(graph, sceneMeta = null) {
  const nodesObj = isObj(graph?.nodes) ? graph.nodes : {};
  const nodes = {};
  for (const nodeId of Object.keys(nodesObj).sort()) {
    const n = nodesObj[nodeId];
    if (!isObj(n)) continue;
    nodes[nodeId] = {
      kind: n.kind ?? null,
      storeAs: n.storeAs ?? null,
      retryMode: RESPONSE_KINDS.has(n.kind) ? (n.retryMode ?? 'route') : null,
      maxAttempts: n.maxAttempts ?? null,
      onExhausted: n.onExhausted ?? null,
      independentCheck: !!n.independentCheck,
      allowDontKnow: !!n.allowDontKnow,
      resolvesMisconceptions: Array.isArray(n.resolvesMisconceptions)
        ? [...n.resolvesMisconceptions].sort()
        : [],
      scaffold: normalizeScaffold(n.scaffold),
      setFlags: Array.isArray(n.setFlags) ? [...n.setFlags].sort() : [],
      appliesTo: Array.isArray(n.appliesTo) ? [...n.appliesTo].sort() : [],
      scale: Array.isArray(n.scale) ? [...n.scale] : null,
      options: Array.isArray(n.options)
        ? n.options.map((o) => ({
            id: o?.id ?? null,
            component: o?.component ?? null,
            misconception: o?.misconception ?? null,
          }))
        : null,
      correctOptionId: n.correctOptionId ?? null,
      correctOptionIds: Array.isArray(n.correctOptionIds) ? [...n.correctOptionIds].sort() : null,
      items: Array.isArray(n.items) ? n.items.map((it) => ({ id: it?.id ?? null })) : null,
      correctOrder: Array.isArray(n.correctOrder) ? [...n.correctOrder] : null,
      answer: typeof n.answer === 'number' ? n.answer : null,
      tolerance: n.kind === 'numeric' ? (typeof n.tolerance === 'number' ? n.tolerance : 0) : null,
      units: Array.isArray(n.units) ? [...n.units] : null,
      wrongValues: Array.isArray(n.wrongValues)
        ? n.wrongValues.map((w) => ({
            value: typeof w?.value === 'number' ? w.value : null,
            tolerance: typeof w?.tolerance === 'number' ? w.tolerance : (typeof w?.tol === 'number' ? w.tol : 0),
            misconception: w?.misconception ?? null,
          }))
        : null,
      simulationState: n.simulationState ?? null,
      requiredObservation: isObj(n.requiredObservation)
        ? {
            control: n.requiredObservation.control ?? null,
            value: n.requiredObservation.value ?? null,
            mode: n.requiredObservation.mode ?? 'ever',
          }
        : null,
      requiredObservations: Array.isArray(n.requiredObservations)
        ? n.requiredObservations.map((r) => ({
            control: r?.control ?? null,
            value: r?.value ?? null,
            mode: r?.mode ?? 'ever',
          }))
        : null,
      routes: Array.isArray(n.routes)
        ? n.routes.map((r) => ({ when: canonicalize(r?.when ?? null), next: r?.next ?? null }))
        : null,
      default: n.default ?? null,
      next: n.next ?? null,
      outcome: n.outcome ?? null,
      evidence: Array.isArray(n.evidence)
        ? n.evidence.map((e) => ({ from: e?.from ?? null, skillId: e?.skillId ?? null }))
        : null,
    };
  }

  const payload = {
    id: graph?.id ?? null,
    type: graph?.type ?? null,
    start: graph?.start ?? null,
    skills: Array.isArray(graph?.skills) ? [...graph.skills].sort() : [],
    limits: {
      maxAttemptsPerProbe: graph?.limits?.maxAttemptsPerProbe ?? 2,
      maxCoachingLoops: graph?.limits?.maxCoachingLoops ?? 2,
      onLimit: graph?.limits?.onLimit ?? null,
      onSkip: graph?.limits?.onSkip ?? null,
    },
    nodes,
    scene: normalizeSceneMeta(sceneMeta),
  };

  return sha256Hex(JSON.stringify(canonicalize(payload)));
}

// ---------------------------------------------------------------- grading helpers

export function isGradedNode(node) {
  if (!isObj(node)) return false;
  if (node.kind === 'choice') return typeof node.correctOptionId === 'string' && node.correctOptionId.length > 0;
  if (node.kind === 'multi') return Array.isArray(node.correctOptionIds) && node.correctOptionIds.length > 0;
  if (node.kind === 'order') return Array.isArray(node.correctOrder) && node.correctOrder.length > 0;
  if (node.kind === 'numeric') return typeof node.answer === 'number' && Number.isFinite(node.answer);
  return false;
}

/**
 * Evaluate `multi` node components and overall outcome (v0.3 §8.2).
 */
export function gradeMulti(node, selectedIds) {
  const options = Array.isArray(node.options) ? node.options : [];
  const C = new Set(Array.isArray(node.correctOptionIds) ? node.correctOptionIds : []);
  const S = new Set(Array.isArray(selectedIds) ? selectedIds : []);

  const componentNames = new Set();
  for (const o of options) if (typeof o.component === 'string' && o.component) componentNames.add(o.component);

  const components = {};
  for (const comp of componentNames) {
    const Rc = options.filter((o) => o.component === comp && C.has(o.id)).map((o) => o.id);
    const Fc = options.filter((o) => o.component === comp && !C.has(o.id)).map((o) => o.id);
    if (Fc.some((id) => S.has(id))) components[comp] = 'extra';
    else if (Rc.some((id) => !S.has(id))) components[comp] = 'missing';
    else components[comp] = 'correct';
  }

  let intersect = 0;
  let extraCount = 0;
  for (const id of S) {
    if (C.has(id)) intersect++;
    else extraCount++;
  }

  let outcome;
  if (S.size === C.size && intersect === C.size && extraCount === 0) {
    outcome = 'correct';
  } else if (S.size < options.length && intersect >= 1 && intersect > extraCount) {
    outcome = 'partial';
  } else {
    outcome = 'incorrect';
  }

  const misconceptions = [];
  for (const o of options) {
    if (S.has(o.id) && typeof o.misconception === 'string' && o.misconception && !misconceptions.includes(o.misconception)) {
      misconceptions.push(o.misconception);
    }
  }

  return { outcome, components, misconceptions };
}

function gradeResponse(node, value, unit = null) {
  if (node.kind === 'choice') {
    const opt = (node.options || []).find((o) => o.id === value) || null;
    const misconceptions = opt?.misconception ? [opt.misconception] : [];
    const feedback = opt?.feedback ?? node.retryFeedback ?? null;
    if (!isGradedNode(node)) {
      return { outcome: 'recorded', graded: false, misconceptions, feedback };
    }
    const outcome = value === node.correctOptionId ? 'correct' : 'incorrect';
    return { outcome, graded: true, misconceptions: outcome === 'correct' ? [] : misconceptions, feedback };
  }

  if (node.kind === 'multi') {
    const res = gradeMulti(node, value);
    let feedback = node.retryFeedback ?? null;
    if (res.outcome !== 'correct' && Array.isArray(value)) {
      const picked = (node.options || []).find((o) => value.includes(o.id) && o.feedback);
      if (picked) feedback = picked.feedback;
    }
    return {
      outcome: res.outcome,
      graded: true,
      components: res.components,
      misconceptions: res.outcome === 'correct' ? [] : res.misconceptions,
      feedback,
    };
  }

  if (node.kind === 'order') {
    const arr = Array.isArray(value) ? value : [];
    const target = Array.isArray(node.correctOrder) ? node.correctOrder : [];
    const match = arr.length === target.length && arr.every((v, i) => v === target[i]);
    return {
      outcome: match ? 'correct' : 'incorrect',
      graded: true,
      misconceptions: [],
      feedback: node.retryFeedback ?? null,
    };
  }

  if (node.kind === 'numeric') {
    const res = gradeNumeric(node, value, unit);
    const misconceptions = res.outcome !== 'correct' && res.matchedWrongValue?.misconception
      ? [res.matchedWrongValue.misconception]
      : [];
    const feedback = res.matchedWrongValue?.feedback ?? node.retryFeedback ?? null;
    return {
      outcome: res.outcome,
      graded: true,
      valid: res.valid,
      numericValue: res.numericValue,
      convertedValue: res.convertedValue,
      misconceptions,
      feedback,
    };
  }

  return { outcome: 'recorded', graded: false, misconceptions: [], feedback: null };
}

// ---------------------------------------------------------------- condition evaluator (v0.3 §9)

function resolveNamespaceKey(key, state) {
  if (!key.startsWith('@')) return state.responses?.[key];
  if (key === '@scaffoldCount') return Array.isArray(state.scaffolding) ? state.scaffolding.length : 0;
  if (key.startsWith('@first.')) return state.firstResponses?.[key.slice(7)];
  if (key.startsWith('@outcome.')) return state.nodeLastOutcome?.[key.slice(9)]?.performance;
  if (key.startsWith('@attempt.')) return state.attempts?.[key.slice(9)] ?? 0;
  if (key.startsWith('@scaffold.')) return Array.isArray(state.scaffolding) && state.scaffolding.includes(key.slice(10));
  if (key.startsWith('@flag.')) return !!state.flags?.[key.slice(6)];
  if (key.startsWith('@misconception.')) return state.priorMisconceptions?.[key.slice(15)];
  if (key.startsWith('@component.')) {
    const rest = key.slice(11);
    const dot = rest.indexOf('.');
    if (dot < 0) return undefined;
    return state.components?.[rest.slice(0, dot)]?.[rest.slice(dot + 1)];
  }
  if (key.startsWith('@observation.')) {
    const rest = key.slice(13);
    const dot = rest.indexOf('.');
    if (dot < 0) return undefined;
    return state.observations?.[rest.slice(0, dot)]?.current?.[rest.slice(dot + 1)];
  }
  return undefined;
}

function matchValue(val, matcher) {
  if (isObj(matcher)) {
    for (const [op, arg] of Object.entries(matcher)) {
      if (op === 'eq') {
        if (val !== arg) return false;
      } else if (op === 'in') {
        if (!Array.isArray(arg) || !arg.includes(val)) return false;
      } else if (op === 'contains') {
        if (Array.isArray(val)) {
          if (!val.includes(arg)) return false;
        } else if (typeof val === 'string') {
          if (!val.includes(String(arg))) return false;
        } else {
          return false;
        }
      } else if (op === 'gte') {
        if (typeof val !== 'number' || val < arg) return false;
      } else if (op === 'lte') {
        if (typeof val !== 'number' || val > arg) return false;
      } else if (op === 'exists') {
        const present = val !== undefined && val !== null;
        if (arg ? !present : present) return false;
      } else {
        return false;
      }
    }
    return true;
  }
  return val === matcher;
}

export function evalCondition(when, state) {
  if (!isObj(when)) return false;
  for (const [key, matcher] of Object.entries(when)) {
    if (key === 'all') {
      if (!Array.isArray(matcher) || !matcher.every((sub) => evalCondition(sub, state))) return false;
    } else if (key === 'any') {
      if (!Array.isArray(matcher) || !matcher.some((sub) => evalCondition(sub, state))) return false;
    } else if (key === 'not') {
      if (evalCondition(matcher, state)) return false;
    } else {
      const val = resolveNamespaceKey(key, state);
      if (!matchValue(val, matcher)) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------- observations helper

export function getRequiredObservations(node) {
  if (!isObj(node) || node.kind !== 'observe') return [];
  if (isObj(node.requiredObservation)) return [node.requiredObservation];
  if (Array.isArray(node.requiredObservations)) return node.requiredObservations.filter(isObj);
  return [];
}

export function areObservationsMet(node, activeObservationVisit) {
  const reqs = getRequiredObservations(node);
  if (!reqs.length) return true;
  if (!isObj(activeObservationVisit)) return false;
  for (const req of reqs) {
    const ctl = String(req.control);
    const target = String(req.value);
    const mode = req.mode || 'ever';
    if (mode === 'current') {
      const cur = activeObservationVisit.current?.[ctl];
      if (cur === undefined || String(cur) !== target) return false;
    } else {
      const ever = activeObservationVisit.satisfiedEver?.[ctl];
      if (!Array.isArray(ever) || !ever.includes(target)) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------- state init, snapshot, reducer

function getConfidenceBindings(graph) {
  const bound = new Set();
  for (const node of Object.values(graph?.nodes || {})) {
    if (node?.kind === 'confidence' && Array.isArray(node.appliesTo)) {
      for (const sa of node.appliesTo) bound.add(sa);
    }
  }
  return bound;
}

function flushUncommittedMisconceptions(graph, state, effects, nowIso) {
  for (const enc of Object.values(state.misconceptionEncounters)) {
    if (!enc.flushed) {
      const obs = enc.stake >= 2 ? 'confident-wrong' : 'wrong';
      effects.push({
        type: 'misconception-init',
        eventKey: `ep-mc-init:${state.episodeRunId}:${enc.id}`,
        data: {
          episodeRunId: state.episodeRunId,
          episodeId: graph.id,
          graphHash: state.graphHash,
          id: enc.id,
          sourceNodeId: enc.sourceNodeId,
          initialObservation: obs,
          at: enc.initialAt || nowIso,
          localDay: enc.localDay || toLocalDay(nowIso),
        },
      });
      enc.flushed = true;
      enc.flushedStake = enc.stake;
      if (!state.flushedMisconceptions.includes(enc.id)) state.flushedMisconceptions.push(enc.id);
    }
  }
}

/**
 * Derive conservative v0.3 `socratic-evidence@1` rows and `misconceptionSignals` at episode exit.
 */
export function deriveEvidence(graph, state, { questionKey = null, now = new Date() } = {}) {
  const nowIso = now instanceof Date ? now.toISOString() : String(now);
  const localDay = toLocalDay(now);
  const exitNode = graph?.nodes?.[state.nodeId];
  const outcome = exitNode?.kind === 'exit' ? exitNode.outcome : (state.exitOutcome || 'unresolved');

  // Derive misconception resolution signals (v0.3 §12.2)
  const misconceptionSignals = [];
  for (const enc of Object.values(state.misconceptionEncounters || {})) {
    const initialObservation = enc.stake >= 2 ? 'confident-wrong' : 'wrong';
    let bestNodeId = null;
    let bestPathIndex = -1;

    for (const [nid, out] of Object.entries(state.nodeLastOutcome || {})) {
      const node = graph?.nodes?.[nid];
      if (!node || !isGradedNode(node)) continue;
      if (!Array.isArray(node.resolvesMisconceptions) || !node.resolvesMisconceptions.includes(enc.id)) continue;
      const pIdx = typeof out.pathIndex === 'number' ? out.pathIndex : -1;
      if (pIdx > enc.initialPathIndex && pIdx > bestPathIndex) {
        bestPathIndex = pIdx;
        bestNodeId = nid;
      }
    }

    let resolution;
    if (bestNodeId !== null) {
      const after = [];
      for (const ev of state.scaffoldEvents || []) {
        if (ev.pathIndex > enc.initialPathIndex && ev.pathIndex < bestPathIndex) {
          if (!after.includes(ev.tag)) after.push(ev.tag);
        }
      }
      const lastOut = state.nodeLastOutcome[bestNodeId];
      const firstOut = state.nodeFirstOutcome[bestNodeId];
      resolution = {
        sourceNodeId: bestNodeId,
        performance: lastOut?.performance ?? 'unresolved',
        firstAttemptPerformance: firstOut?.performance ?? 'unresolved',
        after,
        delayed: false,
      };
    } else {
      const after = [];
      for (const ev of state.scaffoldEvents || []) {
        if (ev.pathIndex > enc.initialPathIndex) {
          if (!after.includes(ev.tag)) after.push(ev.tag);
        }
      }
      resolution = {
        sourceNodeId: null,
        performance: 'unresolved',
        firstAttemptPerformance: 'unresolved',
        after,
        delayed: false,
      };
    }

    misconceptionSignals.push({
      id: enc.id,
      episodeRunId: state.episodeRunId,
      episodeId: graph.id,
      graphHash: state.graphHash,
      questionKey,
      sourceNodeId: enc.sourceNodeId,
      initialObservation,
      at: nowIso,
      localDay,
      resolution,
    });
  }

  // Derive socratic-evidence@1 rows (v0.3 §12.1 — ALWAYS capped at 'supported', countsForIndependentMastery: false)
  const evidence = [];
  const specs = exitNode?.kind === 'exit' && Array.isArray(exitNode.evidence) ? exitNode.evidence : [];
  for (const spec of specs) {
    const fromId = spec.from;
    const skillId = spec.skillId;
    const lastOut = state.nodeLastOutcome?.[fromId] || null;
    const firstOut = state.nodeFirstOutcome?.[fromId] || null;
    const sourceNodeVisited = !!lastOut;
    const performance = lastOut?.performance ?? 'unresolved';
    const firstAttemptPerformance = firstOut?.performance ?? 'unresolved';
    const attempt = lastOut?.attempt ?? 0;

    let masteryCredit = 'unresolved';
    let unassistedInEpisode = false;
    if (performance === 'correct') {
      masteryCredit = 'supported';
      unassistedInEpisode = firstAttemptPerformance === 'correct'
        && attempt === 1
        && (state.scaffolding?.length ?? 0) === 0;
    } else if (performance === 'partial') {
      const fromNode = graph?.nodes?.[fromId];
      const compMap = fromNode?.storeAs ? state.components?.[fromNode.storeAs] : null;
      const vals = isObj(compMap) ? Object.values(compMap) : [];
      const hasCorrect = vals.some((v) => v === 'correct');
      const hasExtra = vals.some((v) => v === 'extra');
      if (hasCorrect && !hasExtra) masteryCredit = 'supported';
    }

    evidence.push({
      type: 'socratic-evidence@1',
      eventId: `ep-ev:${state.episodeRunId}:${skillId}`,
      episodeRunId: state.episodeRunId,
      episodeId: graph.id,
      graphHash: state.graphHash,
      questionKey,
      at: nowIso,
      localDay,
      skillId,
      sourceNodeId: fromId,
      sourceNodeVisited,
      performance,
      firstAttemptPerformance,
      attempt,
      unassistedInEpisode,
      path: [...(state.path || [])],
      scaffolding: [...(state.scaffolding || [])],
      masteryCredit,
      countsForIndependentMastery: false,
      misconceptionSignals: deepClone(misconceptionSignals),
    });
  }

  return { outcome, evidence, misconceptionSignals };
}

function enterNode(graph, state, nodeId, effects, now) {
  const nowIso = now instanceof Date ? now.toISOString() : String(now);
  const node = graph.nodes?.[nodeId];
  if (!node) throw new Error(`socraticEpisode: missing node "${nodeId}"`);

  state.nodeId = nodeId;
  state.inlineFeedback = null;
  state.path.push(nodeId);

  if (node.kind === 'exit') {
    state.phase = 'exited';
    state.exitOutcome = node.outcome;
    state.activeObservationVisit = null;
    if (!state.evidenceEmitted) {
      flushUncommittedMisconceptions(graph, state, effects, nowIso);
      const derived = deriveEvidence(graph, state, { questionKey: state.questionKey ?? null, now });
      for (const sig of derived.misconceptionSignals) {
        effects.push({
          type: 'misconception-res',
          eventKey: `ep-mc-res:${state.episodeRunId}:${sig.id}`,
          data: sig,
        });
      }
      for (const ev of derived.evidence) {
        effects.push({
          type: 'evidence',
          eventKey: ev.eventId,
          data: ev,
        });
      }
      state.evidenceEmitted = true;
    }
    state.updatedAt = nowIso;
    return;
  }

  // Learner-facing node entry (v0.3 §7.2 #3)
  state.phase = 'prompt';
  if (!(nodeId in state.firstVisitOrder)) {
    state.firstVisitOrder[nodeId] = state.nextOrder++;
  }
  state.visits[nodeId] = (state.visits[nodeId] ?? 0) + 1;
  state.activeObservationVisit = { nodeId, current: {}, satisfiedEver: {} };

  const pathIndex = state.path.length - 1;
  for (const tag of normalizeScaffold(node.scaffold)) {
    state.scaffoldEvents.push({ tag, nodeId, pathIndex });
    if (!state.scaffolding.includes(tag)) state.scaffolding.push(tag);
  }
  state.updatedAt = nowIso;
}

function resolveRouteTarget(graph, state, rawTarget) {
  let curr = rawTarget;
  let hops = 0;
  while (curr && graph.nodes?.[curr]?.kind === 'route') {
    if (++hops > MAX_ROUTE_HOPS) {
      throw new Error(`socraticEpisode: exceeded MAX_ROUTE_HOPS (${MAX_ROUTE_HOPS}) starting from "${rawTarget}"`);
    }
    state.path.push(curr);
    const rNode = graph.nodes[curr];
    let matched = null;
    for (const r of rNode.routes || []) {
      if (evalCondition(r.when, state)) {
        matched = r.next;
        break;
      }
    }
    curr = matched ?? rNode.default;
  }
  return curr;
}

function transitionFrom(graph, state, sourceLearnerNodeId, rawTarget, effects, now) {
  let targetId = resolveRouteTarget(graph, state, rawTarget);
  const targetNode = graph.nodes?.[targetId];
  if (!targetNode) throw new Error(`socraticEpisode: invalid transition target "${targetId}"`);

  if (targetNode.kind === 'exit') {
    enterNode(graph, state, targetId, effects, now);
    return;
  }

  // Canonical back-edge loop accounting (v0.3 §7.2 #2)
  if (!state.inLimitFallback && sourceLearnerNodeId != null) {
    const srcOrder = state.firstVisitOrder[sourceLearnerNodeId];
    const tgtOrder = state.firstVisitOrder[targetId];
    if (tgtOrder !== undefined && srcOrder !== undefined && tgtOrder <= srcOrder) {
      const candidateLoops = state.coachingLoops + 1;
      const maxLoops = graph.limits?.maxCoachingLoops ?? 2;
      state.coachingLoops = candidateLoops;
      if (candidateLoops > maxLoops) {
        state.inLimitFallback = true;
        targetId = resolveRouteTarget(graph, state, graph.limits.onLimit);
      }
    }
  }

  enterNode(graph, state, targetId, effects, now);
}

/**
 * Initialize a fresh episode state entering `graph.start`.
 */
export function initEpisodeState(graph, {
  episodeRunId = null,
  graphHash = null,
  sceneMeta = null,
  priorMisconceptions = {},
  questionKey = null,
  now = new Date(),
} = {}) {
  const nowDate = now instanceof Date ? now : new Date(now);
  const runId = episodeRunId || `eprun_${nowDate.getTime().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const hash = graphHash || computeGraphHash(graph, sceneMeta);
  const state = {
    episodeId: graph.id,
    episodeRunId: runId,
    graphHash: hash,
    questionKey,
    nodeId: null,
    phase: 'prompt',
    inlineFeedback: null,
    nextOrder: 1,
    firstVisitOrder: {},
    visits: {},
    attempts: {},
    coachingLoops: 0,
    inLimitFallback: false,
    responses: {},
    firstResponses: {},
    nodeFirstOutcome: {},
    nodeLastOutcome: {},
    components: {},
    confidenceValues: {},
    observations: {},
    activeObservationVisit: null,
    flags: {},
    scaffolding: [],
    scaffoldEvents: [],
    misconceptionEncounters: {},
    flushedMisconceptions: [],
    path: [],
    history: [],
    reviewIndex: null,
    exitOutcome: null,
    evidenceEmitted: false,
    priorMisconceptions: isObj(priorMisconceptions) ? { ...priorMisconceptions } : {},
    updatedAt: nowDate.toISOString(),
  };

  const effects = [];
  transitionFrom(graph, state, null, graph.start, effects, nowDate);
  return state;
}

/**
 * Restore a saved snapshot iff `episodeId`, `graphHash`, and active `nodeId` still match;
 * otherwise start cleanly at `graph.start` with a fresh `episodeRunId`.
 */
export function restoreSnapshot(graph, saved, sceneMeta = null, opts = {}) {
  const expectedHash = computeGraphHash(graph, sceneMeta);
  if (
    isObj(saved)
    && saved.episodeId === graph?.id
    && saved.graphHash === expectedHash
    && typeof saved.nodeId === 'string'
    && own(graph?.nodes, saved.nodeId)
  ) {
    const cloned = deepClone(saved);
    cloned.reviewIndex = null;
    if (opts.questionKey !== undefined && cloned.questionKey == null) cloned.questionKey = opts.questionKey;
    return cloned;
  }
  return initEpisodeState(graph, { ...opts, graphHash: expectedHash, sceneMeta });
}

function recordMisconceptionEncounters(graph, state, nodeId, node, misconceptions, pathIndex, nowIso, localDay, effects) {
  if (!misconceptions || !misconceptions.length) return;
  const boundSet = getConfidenceBindings(graph);
  const storeAs = node.storeAs;
  const isBound = typeof storeAs === 'string' && boundSet.has(storeAs);

  for (const m of misconceptions) {
    let enc = state.misconceptionEncounters[m];
    if (!enc) {
      enc = {
        id: m,
        sourceNodeId: nodeId,
        storeAs,
        initialPathIndex: pathIndex,
        initialAt: nowIso,
        localDay,
        stake: 1,
        pendingStoreAs: [],
        flushed: false,
        flushedStake: 0,
      };
      state.misconceptionEncounters[m] = enc;
    }

    if (isBound) {
      if (state.confidenceValues[storeAs]) {
        enc.stake = Math.max(enc.stake, state.confidenceValues[storeAs]);
      } else if (!enc.pendingStoreAs.includes(storeAs)) {
        enc.pendingStoreAs.push(storeAs);
      }
    }

    if (!isBound) {
      if (!enc.flushed || enc.stake > enc.flushedStake) {
        effects.push({
          type: 'misconception-init',
          eventKey: `ep-mc-init:${state.episodeRunId}:${enc.id}`,
          data: {
            episodeRunId: state.episodeRunId,
            episodeId: graph.id,
            graphHash: state.graphHash,
            id: enc.id,
            sourceNodeId: enc.sourceNodeId,
            initialObservation: enc.stake >= 2 ? 'confident-wrong' : 'wrong',
            at: enc.initialAt,
            localDay: enc.localDay,
          },
        });
        enc.flushed = true;
        enc.flushedStake = enc.stake;
        if (!state.flushedMisconceptions.includes(enc.id)) state.flushedMisconceptions.push(enc.id);
      }
    }
  }
}

/**
 * Pure episode state reducer (v0.3 §§7–12). Never mutates caller's `state`.
 * @returns {{ state: object, effects: Array<{ type: string, eventKey: string, data: object }> }}
 */
export function reduceEpisode(graph, state, act, { now = new Date() } = {}) {
  if (!isObj(state) || !isObj(act) || typeof act.type !== 'string') {
    return { state, effects: [] };
  }

  // Review navigation acts (read-only over history; never mutate responses/attempts/observations)
  if (act.type === 'review-back') {
    if (!state.history.length) return { state, effects: [] };
    const next = deepClone(state);
    if (next.reviewIndex === null) next.reviewIndex = next.history.length - 1;
    else if (next.reviewIndex > 0) next.reviewIndex -= 1;
    return { state: next, effects: [] };
  }
  if (act.type === 'review-forward') {
    if (state.reviewIndex === null) return { state, effects: [] };
    const next = deepClone(state);
    if (next.reviewIndex < next.history.length - 1) next.reviewIndex += 1;
    else next.reviewIndex = null;
    return { state: next, effects: [] };
  }
  if (act.type === 'review-return') {
    if (state.reviewIndex === null) return { state, effects: [] };
    const next = deepClone(state);
    next.reviewIndex = null;
    return { state: next, effects: [] };
  }

  // No active transitions when exited or reviewing past turn
  if (state.phase === 'exited') return { state, effects: [] };

  const nowDate = now instanceof Date ? now : new Date(now);
  const nowIso = nowDate.toISOString();
  const localDay = toLocalDay(nowDate);

  // Confirmed shell Skip (allowed even if reviewing, exits immediately)
  if (act.type === 'skip') {
    const next = deepClone(state);
    const effects = [];
    next.reviewIndex = null;
    next.inLimitFallback = true;
    flushUncommittedMisconceptions(graph, next, effects, nowIso);
    enterNode(graph, next, graph.limits.onSkip, effects, nowDate);
    return { state: next, effects };
  }

  if (state.reviewIndex !== null) return { state, effects: [] };

  const nodeId = state.nodeId;
  const node = graph.nodes?.[nodeId];
  if (!node) return { state, effects: [] };

  // Observation event (v0.3 §8.7 & §11.2)
  if (act.type === 'observe') {
    if (act.source !== 'learner' || act.nodeId !== nodeId || node.kind !== 'observe') {
      return { state, effects: [] };
    }
    const next = deepClone(state);
    const ctl = String(act.control);
    const val = act.value;
    if (!isObj(next.activeObservationVisit) || next.activeObservationVisit.nodeId !== nodeId) {
      next.activeObservationVisit = { nodeId, current: {}, satisfiedEver: {} };
    }
    next.activeObservationVisit.current[ctl] = val;

    const reqs = getRequiredObservations(node);
    for (const req of reqs) {
      if (String(req.control) === ctl && String(val) === String(req.value)) {
        if (!Array.isArray(next.activeObservationVisit.satisfiedEver[ctl])) {
          next.activeObservationVisit.satisfiedEver[ctl] = [];
        }
        const sv = String(req.value);
        if (!next.activeObservationVisit.satisfiedEver[ctl].includes(sv)) {
          next.activeObservationVisit.satisfiedEver[ctl].push(sv);
        }
      }
    }

    // Sync compact summary to state.observations[nodeId]
    next.observations[nodeId] = {
      current: { ...next.activeObservationVisit.current },
      satisfiedEver: deepClone(next.activeObservationVisit.satisfiedEver),
    };
    next.updatedAt = nowIso;
    return { state: next, effects: [] };
  }

  // Continue on explain or satisfied observe
  if (act.type === 'continue') {
    if (act.nodeId !== nodeId) return { state, effects: [] };
    if (node.kind !== 'explain' && node.kind !== 'observe') return { state, effects: [] };
    if (node.kind === 'observe' && !areObservationsMet(node, state.activeObservationVisit)) {
      return { state, effects: [] };
    }
    const next = deepClone(state);
    const effects = [];
    for (const f of node.setFlags || []) next.flags[f] = true;
    next.history.push({
      nodeId,
      kind: node.kind,
      response: null,
      observationSummary: node.kind === 'observe' ? deepClone(next.observations[nodeId] || null) : null,
      at: nowIso,
    });
    transitionFrom(graph, next, nodeId, node.next, effects, nowDate);
    return { state: next, effects };
  }

  // Submit response on choice, multi, order, numeric, confidence
  if (act.type === 'submit') {
    if (act.nodeId !== nodeId) return { state, effects: [] };
    const effects = [];

    // Confidence node (v0.3 §8.5)
    if (node.kind === 'confidence') {
      const scale = Array.isArray(node.scale) ? node.scale : ['low', 'medium', 'high'];
      if (!scale.includes(act.value)) return { state, effects: [] };
      const level = act.value === 'high' ? 3 : act.value === 'medium' ? 2 : 1;
      const stakeId = level === 3 ? 'boulder' : level === 2 ? 'stone' : 'pebble';
      const next = deepClone(state);
      next.responses[node.storeAs] = act.value;
      if (!own(next.firstResponses, node.storeAs)) next.firstResponses[node.storeAs] = act.value;
      for (const sa of node.appliesTo || []) {
        next.confidenceValues[sa] = Math.max(next.confidenceValues[sa] || 0, level);
      }

      effects.push({
        type: 'confidence',
        eventKey: `ep-conf:${next.episodeRunId}:${nodeId}`,
        data: {
          episodeRunId: next.episodeRunId,
          episodeId: graph.id,
          graphHash: next.graphHash,
          nodeId,
          confidence: level,
          stake: stakeId,
          appliesTo: [...(node.appliesTo || [])],
          at: nowIso,
          localDay,
        },
      });

      // Flush bound misconception encounters (v0.3 §12.2 #2)
      for (const enc of Object.values(next.misconceptionEncounters)) {
        const matched = (enc.pendingStoreAs || []).filter((sa) => (node.appliesTo || []).includes(sa));
        if (matched.length > 0) {
          enc.stake = Math.max(enc.stake, level);
          enc.pendingStoreAs = enc.pendingStoreAs.filter((sa) => !matched.includes(sa));
          if (!enc.flushed || enc.stake > enc.flushedStake) {
            effects.push({
              type: 'misconception-init',
              eventKey: `ep-mc-init:${next.episodeRunId}:${enc.id}`,
              data: {
                episodeRunId: next.episodeRunId,
                episodeId: graph.id,
                graphHash: next.graphHash,
                id: enc.id,
                sourceNodeId: enc.sourceNodeId,
                initialObservation: enc.stake >= 2 ? 'confident-wrong' : 'wrong',
                at: enc.initialAt,
                localDay: enc.localDay,
              },
            });
            enc.flushed = true;
            enc.flushedStake = enc.stake;
            if (!next.flushedMisconceptions.includes(enc.id)) next.flushedMisconceptions.push(enc.id);
          }
        }
      }

      for (const f of node.setFlags || []) next.flags[f] = true;
      next.history.push({
        nodeId,
        kind: node.kind,
        response: act.value,
        observationSummary: null,
        at: nowIso,
      });
      transitionFrom(graph, next, nodeId, node.next, effects, nowDate);
      return { state: next, effects };
    }

    if (!RESPONSE_KINDS.has(node.kind)) return { state, effects: [] };

    const next = deepClone(state);
    const currentPathIndex = next.path.length - 1;
    const storeAs = node.storeAs;

    // 1. Explicit "dont-know" submission (v0.3 §7.3 #1)
    if (act.value === 'dont-know') {
      next.responses[storeAs] = 'dont-know';
      if (!own(next.firstResponses, storeAs)) next.firstResponses[storeAs] = 'dont-know';
      if (!own(next.nodeFirstOutcome, nodeId)) {
        next.nodeFirstOutcome[nodeId] = {
          performance: 'dont-know',
          value: 'dont-know',
          attempt: 0,
          misconception: null,
          pathIndex: currentPathIndex,
          at: nowIso,
        };
      }
      next.nodeLastOutcome[nodeId] = {
        performance: 'dont-know',
        value: 'dont-know',
        attempt: next.attempts[nodeId] ?? 0,
        pathIndex: currentPathIndex,
        at: nowIso,
      };
      for (const f of node.setFlags || []) next.flags[f] = true;
      next.history.push({
        nodeId,
        kind: node.kind,
        response: 'dont-know',
        observationSummary: null,
        at: nowIso,
      });
      transitionFrom(graph, next, nodeId, node.next, effects, nowDate);
      return { state: next, effects };
    }

    // 2. Content submission (v0.3 §7.3 #2)
    const graded = gradeResponse(node, act.value, act.unit ?? null);
    if (node.kind === 'numeric' && graded.valid === false) {
      return { state, effects: [] };
    }

    const attemptNum = (next.attempts[nodeId] ?? 0) + 1;
    next.attempts[nodeId] = attemptNum;
    const storedVal = node.kind === 'numeric'
      ? (graded.convertedValue ?? graded.numericValue)
      : deepClone(act.value);
    next.responses[storeAs] = storedVal;
    if (!own(next.firstResponses, storeAs)) next.firstResponses[storeAs] = deepClone(storedVal);

    if (node.kind === 'multi' && graded.components) {
      next.components[storeAs] = { ...graded.components };
    }

    const primaryMisconception = graded.misconceptions?.[0] ?? null;
    if (attemptNum === 1) {
      next.nodeFirstOutcome[nodeId] = {
        performance: graded.outcome,
        value: deepClone(storedVal),
        attempt: 1,
        misconception: primaryMisconception,
        pathIndex: currentPathIndex,
        at: nowIso,
      };
      // Record misconception encounters on first content attempt only (v0.3 §12.2 #1)
      if (graded.misconceptions?.length) {
        recordMisconceptionEncounters(
          graph, next, nodeId, node, graded.misconceptions, currentPathIndex, nowIso, localDay, effects
        );
      }
    }

    if (graded.graded) {
      next.nodeLastOutcome[nodeId] = {
        performance: graded.outcome,
        value: deepClone(storedVal),
        attempt: attemptNum,
        pathIndex: currentPathIndex,
        at: nowIso,
      };
    }

    const M = node.maxAttempts ?? (graph.limits?.maxAttemptsPerProbe ?? 2);
    const retryMode = node.retryMode ?? 'route';

    // Inline retry (opt-in) stays on node without pushing to history or leaving
    if (graded.graded && retryMode === 'inline' && graded.outcome !== 'correct' && attemptNum < M) {
      next.phase = 'inline-retry';
      next.inlineFeedback = graded.feedback ?? { en: 'Not quite — check your reasoning and try once more.' };
      next.updatedAt = nowIso;
      return { state: next, effects };
    }

    for (const f of node.setFlags || []) next.flags[f] = true;
    next.history.push({
      nodeId,
      kind: node.kind,
      response: deepClone(storedVal),
      rawInput: node.kind === 'numeric' ? String(act.value) : undefined,
      unit: act.unit ?? null,
      outcome: graded.graded ? graded.outcome : 'recorded',
      diagnosticFeedback: (graded.graded && graded.outcome !== 'correct' && graded.feedback)
        ? deepClone(graded.feedback)
        : undefined,
      observationSummary: null,
      at: nowIso,
    });

    // Transition dispatch (v0.3 §7.3 #2)
    if (!graded.graded) {
      transitionFrom(graph, next, nodeId, node.next, effects, nowDate);
    } else if (retryMode === 'inline') {
      if (graded.outcome === 'correct') {
        transitionFrom(graph, next, nodeId, node.next, effects, nowDate);
      } else {
        transitionFrom(graph, next, nodeId, node.onExhausted ?? node.next, effects, nowDate);
      }
    } else {
      // retryMode === 'route' (default)
      if (graded.outcome === 'correct') {
        transitionFrom(graph, next, nodeId, node.next, effects, nowDate);
      } else if ((next.visits[nodeId] ?? 1) >= 2 && attemptNum >= M) {
        if (node.onExhausted) {
          transitionFrom(graph, next, nodeId, node.onExhausted, effects, nowDate);
        } else {
          next.inLimitFallback = true;
          const fallbackTarget = resolveRouteTarget(graph, next, graph.limits.onLimit);
          enterNode(graph, next, fallbackTarget, effects, nowDate);
        }
      } else {
        transitionFrom(graph, next, nodeId, node.next, effects, nowDate);
      }
    }

    return { state: next, effects };
  }

  return { state, effects: [] };
}

// ---------------------------------------------------------------- structural validator (v0.3 §13.1)

function isValidRelPath(p, ext = null) {
  if (typeof p !== 'string' || !p.trim()) return false;
  if (p.startsWith('/') || p.includes('://') || p.includes('\\')) return false;
  if (p.split('/').some((seg) => seg === '..' || seg === '')) return false;
  if (ext && !p.endsWith(ext)) return false;
  return true;
}

function toSet(v) {
  if (!v) return null;
  if (v instanceof Set) return v;
  if (v instanceof Map) return new Set(v.keys());
  if (Array.isArray(v)) return new Set(v);
  return null;
}

function edgesOfNode(node) {
  const out = [];
  if (!isObj(node)) return out;
  if (typeof node.next === 'string') out.push(node.next);
  if (typeof node.onExhausted === 'string') out.push(node.onExhausted);
  if (node.kind === 'route') {
    for (const r of node.routes || []) if (typeof r?.next === 'string') out.push(r.next);
    if (typeof node.default === 'string') out.push(node.default);
  }
  return out;
}

function reachableFrom(nodes, roots) {
  const seen = new Set();
  const stack = [...roots].filter((id) => typeof id === 'string' && own(nodes, id));
  while (stack.length) {
    const cur = stack.pop();
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const nxt of edgesOfNode(nodes[cur])) {
      if (own(nodes, nxt) && !seen.has(nxt)) stack.push(nxt);
    }
  }
  return seen;
}

function hasCycleFrom(nodes, startId) {
  const color = {}; // 0/undef=unvisited, 1=visiting, 2=done
  const dfs = (u) => {
    color[u] = 1;
    for (const v of edgesOfNode(nodes[u])) {
      if (!own(nodes, v)) continue;
      if (color[v] === 1) return true;
      if (!color[v] && dfs(v)) return true;
    }
    color[u] = 2;
    return false;
  };
  return own(nodes, startId) ? dfs(startId) : false;
}

/**
 * Validate a `socratic-episode-graph@1` (and optional block, catalogs, scene, prompts).
 * Returns `Array<{ level: 'FAIL'|'WARN', code: string, msg: string }>`.
 */
export function episodeProblems(block, graph, {
  skillCatalogIds = null,
  misconceptionIds = null,
  SceneClass = null,
  promptsMap = null,
  isApprovedLesson = false,
} = {}) {
  const out = [];
  const fail = (code, msg) => out.push({ level: 'FAIL', code, msg });
  const warn = (code, msg) => out.push({ level: 'WARN', code, msg });

  if (!isObj(graph)) {
    fail('ep-shape', 'Episode graph must be a JSON object');
    return out;
  }

  if (graph.type !== 'socratic-episode-graph@1') {
    fail('ep-type', `Episode graph type must be "socratic-episode-graph@1" (got ${JSON.stringify(graph.type)})`);
  }
  if (typeof graph.id !== 'string' || !ID_RE.test(graph.id)) {
    fail('ep-id', `Episode id must match ${ID_RE} (got ${JSON.stringify(graph.id)})`);
  }
  const titleEn = typeof graph.title === 'string' ? graph.title : graph.title?.en;
  if (typeof titleEn !== 'string' || !titleEn.trim()) {
    fail('ep-title', 'Episode title.en must be a non-empty string');
  }

  const skillSet = toSet(skillCatalogIds);
  const mcSet = toSet(misconceptionIds);

  if (!Array.isArray(graph.skills) || graph.skills.length === 0) {
    fail('ep-skills', 'Episode must declare a non-empty skills[] array');
  } else {
    for (const s of graph.skills) {
      if (typeof s !== 'string' || !SKILL_ID_RE.test(s)) {
        fail('ep-skill-id', `Invalid skill ID "${s}" (expected dotted format e.g. mixtures.visibility-limit)`);
      } else if (skillSet && !skillSet.has(s)) {
        fail('ep-skill-unknown', `Skill ID "${s}" not found in bundle skills.json`);
      }
    }
  }

  if (!isObj(graph.authoring) || !['ai-draft', 'human-approved'].includes(graph.authoring.status)) {
    fail('ep-authoring', 'Episode authoring.status must be "ai-draft" or "human-approved"');
  }
  if (isApprovedLesson) {
    if (graph.authoring?.status === 'ai-draft') {
      fail('ep-draft-in-approved', `Approved lesson cannot reference ai-draft episode "${graph.id}"`);
    }
    if (block?.authoring?.status === 'ai-draft') {
      fail('ep-block-draft-in-approved', `Approved lesson cannot contain ai-draft block "${block.id}"`);
    }
  }

  if (!isObj(graph.nodes) || Object.keys(graph.nodes).length === 0) {
    fail('ep-nodes', 'Episode must define a non-empty nodes map');
    return out;
  }

  const nodes = graph.nodes;
  const nodeIds = Object.keys(nodes);
  if (nodeIds.length > 40) {
    fail('ep-node-limit', `Episode has ${nodeIds.length} total nodes (maximum is 40)`);
  }

  const learnerIds = nodeIds.filter((id) => LEARNER_KINDS.has(nodes[id]?.kind));
  if (learnerIds.length > 20 && !(typeof graph.authoring?.rationale === 'string' && graph.authoring.rationale.trim())) {
    warn('ep-learner-nodes-budget', `Episode has ${learnerIds.length} learner-facing nodes (> 20) without authoring.rationale`);
  }
  if (learnerIds.length < 6) {
    warn('ep-learner-nodes-few', `Episode has only ${learnerIds.length} learner-facing nodes (recommended 6-20)`);
  }

  // Limits & start
  const limits = graph.limits;
  if (!isObj(limits)) {
    fail('ep-limits', 'Episode must define limits { onLimit, onSkip, ... }');
  }
  const maxAttemptsPerProbe = limits?.maxAttemptsPerProbe ?? 2;
  const maxCoachingLoops = limits?.maxCoachingLoops ?? 2;
  if (!Number.isInteger(maxAttemptsPerProbe) || maxAttemptsPerProbe < 1) {
    fail('ep-limits-attempts', 'limits.maxAttemptsPerProbe must be an integer >= 1');
  }
  if (!Number.isInteger(maxCoachingLoops) || maxCoachingLoops < 0) {
    fail('ep-limits-loops', 'limits.maxCoachingLoops must be an integer >= 0');
  }
  if (typeof graph.start !== 'string' || !own(nodes, graph.start)) {
    fail('ep-start', `Episode start "${graph.start}" does not exist in nodes`);
  } else if (nodes[graph.start]?.kind === 'exit') {
    fail('ep-start-exit', 'Episode start cannot be an exit node');
  }

  if (typeof limits?.onLimit !== 'string' || !own(nodes, limits.onLimit)) {
    fail('ep-onlimit', `limits.onLimit "${limits?.onLimit}" does not exist in nodes`);
  }
  if (typeof limits?.onSkip !== 'string' || !own(nodes, limits.onSkip)) {
    fail('ep-onskip', `limits.onSkip "${limits?.onSkip}" does not exist in nodes`);
  } else {
    const skipNode = nodes[limits.onSkip];
    if (skipNode.kind !== 'exit' || skipNode.outcome !== 'skipped' || (Array.isArray(skipNode.evidence) && skipNode.evidence.length > 0)) {
      fail('ep-onskip-shape', 'limits.onSkip must be an exit node with outcome "skipped" and empty evidence []');
    }
  }

  // Per-node validation
  const storeAsOwner = new Map(); // storeAs -> nodeId
  const misconceptionSources = new Map(); // m -> Set<nodeId>
  let usesSimulation = false;

  const recordMcSource = (m, nid) => {
    if (!misconceptionSources.has(m)) misconceptionSources.set(m, new Set());
    misconceptionSources.get(m).add(nid);
  };

  const checkPromptRef = (nid, field, ref) => {
    if (!isValidRelPath(ref, '.md')) {
      fail('ep-md-ref', `Node "${nid}" ${field} must be a bundle-relative .md path (got ${JSON.stringify(ref)})`);
      return;
    }
    if (promptsMap) {
      const txt = promptsMap instanceof Map ? promptsMap.get(ref) : promptsMap[ref];
      if (typeof txt !== 'string' || !txt.trim()) {
        fail('ep-md-missing', `Node "${nid}" ${field} "${ref}" is missing or empty`);
      } else if (STEP_MARKER_RE.test(txt)) {
        fail('ep-md-step', `Node "${nid}" ${field} "${ref}" must not contain <!-- STEP --> markers`);
      }
    }
  };

  for (const nid of nodeIds) {
    const n = nodes[nid];
    if (!ID_RE.test(nid)) fail('ep-node-id', `Node ID "${nid}" must match ${ID_RE}`);
    if (!isObj(n)) {
      fail('ep-node-obj', `Node "${nid}" must be an object`);
      continue;
    }
    if (!NODE_KINDS.includes(n.kind)) {
      fail('ep-node-kind', `Node "${nid}" has invalid kind "${n.kind}"`);
      continue;
    }

    const isLearner = LEARNER_KINDS.has(n.kind);
    if (n.simulationState || n.requiredObservation || n.requiredObservations) usesSimulation = true;

    // promptRef
    if (isLearner) {
      checkPromptRef(nid, 'promptRef', n.promptRef);
    } else if (n.promptRef !== undefined) {
      fail('ep-promptref-forbidden', `Node "${nid}" (${n.kind}) must not define promptRef`);
    }

    // next
    if (n.kind === 'route' || n.kind === 'exit') {
      if (n.next !== undefined) fail('ep-next-forbidden', `Node "${nid}" (${n.kind}) must not define next`);
    } else {
      if (typeof n.next !== 'string' || !own(nodes, n.next)) {
        fail('ep-next-missing', `Node "${nid}" next "${n.next}" does not exist in nodes`);
      }
    }

    // storeAs uniqueness & format
    if (RESPONSE_KINDS.has(n.kind) || n.kind === 'confidence') {
      if (typeof n.storeAs !== 'string' || !ID_RE.test(n.storeAs)) {
        fail('ep-storeas', `Node "${nid}" storeAs must match ${ID_RE} and never start with "@" (got ${JSON.stringify(n.storeAs)})`);
      } else if (storeAsOwner.has(n.storeAs)) {
        fail('ep-storeas-dup', `Duplicate storeAs "${n.storeAs}" on nodes "${storeAsOwner.get(n.storeAs)}" and "${nid}"`);
      } else {
        storeAsOwner.set(n.storeAs, nid);
      }
    }

    // setFlags
    if (n.setFlags !== undefined) {
      if (!Array.isArray(n.setFlags) || n.setFlags.some((f) => typeof f !== 'string' || !ID_RE.test(f))) {
        fail('ep-flags', `Node "${nid}" setFlags must be an array of kebab-case IDs`);
      }
    }

    // retryMode / maxAttempts / onExhausted
    if (n.retryMode !== undefined) {
      if (!RESPONSE_KINDS.has(n.kind) || !['route', 'inline'].includes(n.retryMode)) {
        fail('ep-retrymode', `Node "${nid}" has invalid retryMode "${n.retryMode}"`);
      } else if (n.retryMode === 'inline') {
        if (!isGradedNode(n)) fail('ep-inline-ungraded', `Node "${nid}" retryMode "inline" requires a graded answer key`);
        if (n.independentCheck === true) fail('ep-inline-independent', `Node "${nid}" retryMode "inline" is forbidden when independentCheck is true`);
      }
    }
    if (n.maxAttempts !== undefined) {
      if (!Number.isInteger(n.maxAttempts) || n.maxAttempts < 1 || n.maxAttempts > maxAttemptsPerProbe) {
        fail('ep-maxattempts', `Node "${nid}" maxAttempts must be integer 1..${maxAttemptsPerProbe}`);
      }
    }
    if (n.onExhausted !== undefined && (typeof n.onExhausted !== 'string' || !own(nodes, n.onExhausted))) {
      fail('ep-onexhausted', `Node "${nid}" onExhausted "${n.onExhausted}" does not exist in nodes`);
    }

    // resolvesMisconceptions (shape & registration)
    if (n.resolvesMisconceptions !== undefined) {
      if (!isGradedNode(n)) {
        fail('ep-resolves-ungraded', `Node "${nid}" declares resolvesMisconceptions on an ungraded node`);
      } else if (!Array.isArray(n.resolvesMisconceptions)) {
        fail('ep-resolves-array', `Node "${nid}" resolvesMisconceptions must be an array`);
      } else {
        for (const m of n.resolvesMisconceptions) {
          if (typeof m !== 'string' || !ID_RE.test(m)) {
            fail('ep-resolves-id', `Node "${nid}" has invalid misconception ID "${m}" in resolvesMisconceptions`);
          } else if (mcSet && !mcSet.has(m)) {
            fail('ep-resolves-unknown', `Node "${nid}" resolvesMisconceptions references unregistered ID "${m}"`);
          }
        }
      }
    }

    // Kind-specific rules
    if (n.kind === 'choice') {
      if (!Array.isArray(n.options) || n.options.length < 2 || n.options.length > 6) {
        fail('ep-choice-opts', `Choice node "${nid}" must have 2-6 options`);
      } else {
        const seenOpt = new Set();
        for (const o of n.options) {
          if (!isObj(o) || typeof o.id !== 'string' || !o.id) {
            fail('ep-opt-id', `Choice node "${nid}" has option missing id`);
            continue;
          }
          if (seenOpt.has(o.id)) fail('ep-opt-dup', `Choice node "${nid}" has duplicate option id "${o.id}"`);
          seenOpt.add(o.id);
          const txt = typeof o.text === 'string' ? o.text : o.text?.en;
          if (typeof txt !== 'string' || !txt.trim()) fail('ep-opt-text', `Choice node "${nid}" option "${o.id}" missing text.en`);
          if (o.misconception !== undefined) {
            if (typeof o.misconception !== 'string' || !ID_RE.test(o.misconception)) {
              fail('ep-mc-id', `Node "${nid}" option "${o.id}" has invalid misconception ID "${o.misconception}"`);
            } else {
              if (mcSet && !mcSet.has(o.misconception)) {
                fail('ep-mc-unknown', `Node "${nid}" option "${o.id}" references unregistered misconception "${o.misconception}"`);
              }
              recordMcSource(o.misconception, nid);
            }
          }
        }
        if (n.correctOptionId !== undefined && !seenOpt.has(n.correctOptionId)) {
          fail('ep-choice-key', `Choice node "${nid}" correctOptionId "${n.correctOptionId}" not in options`);
        }
      }
    } else if (n.kind === 'multi') {
      if (!Array.isArray(n.options) || n.options.length < 2) {
        fail('ep-multi-opts', `Multi node "${nid}" must have at least 2 options`);
      } else {
        const seenOpt = new Set();
        for (const o of n.options) {
          if (!isObj(o) || typeof o.id !== 'string' || !o.id) {
            fail('ep-opt-id', `Multi node "${nid}" has option missing id`);
            continue;
          }
          if (seenOpt.has(o.id)) fail('ep-opt-dup', `Multi node "${nid}" has duplicate option id "${o.id}"`);
          seenOpt.add(o.id);
          if (o.misconception !== undefined) {
            if (typeof o.misconception !== 'string' || !ID_RE.test(o.misconception)) {
              fail('ep-mc-id', `Node "${nid}" option "${o.id}" has invalid misconception ID "${o.misconception}"`);
            } else {
              if (mcSet && !mcSet.has(o.misconception)) {
                fail('ep-mc-unknown', `Node "${nid}" option "${o.id}" references unregistered misconception "${o.misconception}"`);
              }
              recordMcSource(o.misconception, nid);
            }
          }
        }
        if (!Array.isArray(n.correctOptionIds) || n.correctOptionIds.length === 0) {
          fail('ep-multi-key', `Multi node "${nid}" requires non-empty correctOptionIds`);
        } else if (n.correctOptionIds.some((id) => !seenOpt.has(id))) {
          fail('ep-multi-key-ref', `Multi node "${nid}" correctOptionIds contains unknown option id`);
        }
      }
    } else if (n.kind === 'order') {
      if (!Array.isArray(n.items) || n.items.length < 3) {
        fail('ep-order-items', `Order node "${nid}" must have at least 3 items`);
      } else {
        const itemIds = n.items.map((it) => it?.id);
        const itemSet = new Set(itemIds);
        if (itemSet.size !== itemIds.length || itemIds.some((id) => typeof id !== 'string' || !id)) {
          fail('ep-order-item-ids', `Order node "${nid}" items must have unique non-empty ids`);
        }
        if (
          !Array.isArray(n.correctOrder)
          || n.correctOrder.length !== itemIds.length
          || new Set(n.correctOrder).size !== itemIds.length
          || n.correctOrder.some((id) => !itemSet.has(id))
        ) {
          fail('ep-order-key', `Order node "${nid}" correctOrder must be an exact permutation of items[].id`);
        }
      }
    } else if (n.kind === 'numeric') {
      if (typeof n.answer !== 'number' || !Number.isFinite(n.answer)) {
        fail('ep-numeric-answer', `Numeric node "${nid}" requires a finite numeric answer`);
      }
      if (n.tolerance !== undefined && (typeof n.tolerance !== 'number' || n.tolerance < 0)) {
        fail('ep-numeric-tol', `Numeric node "${nid}" tolerance must be >= 0`);
      }
      for (const w of n.wrongValues || []) {
        if (w?.misconception !== undefined) {
          if (typeof w.misconception !== 'string' || !ID_RE.test(w.misconception)) {
            fail('ep-mc-id', `Numeric node "${nid}" wrongValue has invalid misconception "${w.misconception}"`);
          } else {
            if (mcSet && !mcSet.has(w.misconception)) {
              fail('ep-mc-unknown', `Numeric node "${nid}" wrongValue references unregistered misconception "${w.misconception}"`);
            }
            recordMcSource(w.misconception, nid);
          }
        }
      }
    } else if (n.kind === 'confidence') {
      if (!Array.isArray(n.appliesTo) || n.appliesTo.length === 0) {
        fail('ep-conf-applies', `Confidence node "${nid}" requires non-empty appliesTo[]`);
      }
      const scale = n.scale;
      if (!Array.isArray(scale) || scale.length !== 3 || scale[0] !== 'low' || scale[1] !== 'medium' || scale[2] !== 'high') {
        fail('ep-conf-scale', `Confidence node "${nid}" scale must be ["low", "medium", "high"]`);
      }
    } else if (n.kind === 'observe') {
      if (typeof n.simulationState !== 'string' || !n.simulationState) {
        fail('ep-obs-simstate', `Observe node "${nid}" requires simulationState`);
      }
      if (n.requiredObservation && n.requiredObservations) {
        fail('ep-obs-xor', `Observe node "${nid}" cannot define both requiredObservation and requiredObservations`);
      }
      for (const req of getRequiredObservations(n)) {
        if (typeof req.control !== 'string' || !req.control || req.value === undefined) {
          fail('ep-obs-req', `Observe node "${nid}" requirement must specify control and value`);
        }
        if (req.mode !== undefined && !['current', 'ever'].includes(req.mode)) {
          fail('ep-obs-mode', `Observe node "${nid}" requirement mode must be "current" or "ever"`);
        }
      }
    } else if (n.kind === 'route') {
      if (!Array.isArray(n.routes)) {
        fail('ep-route-arr', `Route node "${nid}" requires routes[] array`);
      } else {
        for (const r of n.routes) {
          if (!isObj(r) || !isObj(r.when) || typeof r.next !== 'string' || !own(nodes, r.next)) {
            fail('ep-route-entry', `Route node "${nid}" has invalid route entry (next="${r?.next}")`);
          }
        }
      }
      if (typeof n.default !== 'string' || !own(nodes, n.default)) {
        fail('ep-route-default', `Route node "${nid}" default "${n.default}" does not exist in nodes`);
      }
    } else if (n.kind === 'exit') {
      if (!EXIT_OUTCOMES.has(n.outcome)) {
        fail('ep-exit-outcome', `Exit node "${nid}" outcome must be one of complete|supported|unresolved|skipped`);
      }
      if (!Array.isArray(n.evidence)) {
        fail('ep-exit-evidence', `Exit node "${nid}" requires evidence[] array`);
      } else {
        if (n.outcome === 'skipped' && n.evidence.length > 0) {
          fail('ep-exit-skip-ev', `Skipped exit node "${nid}" must have empty evidence []`);
        }
        if ((n.outcome === 'complete' || n.outcome === 'supported') && n.evidence.length === 0) {
          fail('ep-exit-empty-ev', `Exit node "${nid}" (${n.outcome}) must declare non-empty evidence[]`);
        }
        const graphSkills = new Set(Array.isArray(graph.skills) ? graph.skills : []);
        for (const ev of n.evidence) {
          if (!isObj(ev) || typeof ev.from !== 'string' || !own(nodes, ev.from)) {
            fail('ep-exit-ev-from', `Exit node "${nid}" evidence.from "${ev?.from}" does not exist in nodes`);
          }
          if (typeof ev.skillId !== 'string' || !graphSkills.has(ev.skillId)) {
            fail('ep-exit-ev-skill', `Exit node "${nid}" evidence.skillId "${ev?.skillId}" is not in episode skills[]`);
          }
        }
      }
      if (n.summaryRef !== undefined) checkPromptRef(nid, 'summaryRef', n.summaryRef);
    }
  }

  // Block simulation check
  if (usesSimulation && block && !(typeof block.simulation?.src === 'string' && block.simulation.src.trim())) {
    fail('ep-block-sim', 'Episode uses simulationState/observe nodes but block.simulation.src is missing');
  }

  // Formal reachability checks from { start, limits.onLimit, limits.onSkip } (v0.3 §13.1 #1)
  const roots = [graph.start, limits?.onLimit, limits?.onSkip].filter((id) => typeof id === 'string' && own(nodes, id));
  const allReachable = reachableFrom(nodes, roots);
  for (const nid of nodeIds) {
    if (!allReachable.has(nid)) {
      fail('ep-unreachable', `Node "${nid}" is unreachable from { start, onLimit, onSkip }`);
    }
  }

  const fromStart = reachableFrom(nodes, [graph.start]);
  const hasPositiveExit = [...fromStart].some(
    (id) => nodes[id]?.kind === 'exit' && (nodes[id].outcome === 'complete' || nodes[id].outcome === 'supported')
  );
  if (!hasPositiveExit) {
    fail('ep-no-positive-exit', 'Start node cannot reach any exit with outcome "complete" or "supported"');
  }

  // onLimit acyclic + reaches unresolved exit with zero correct responses
  if (typeof limits?.onLimit === 'string' && own(nodes, limits.onLimit)) {
    if (hasCycleFrom(nodes, limits.onLimit)) {
      fail('ep-onlimit-cycle', `limits.onLimit ("${limits.onLimit}") reaches a cycle; onLimit path must be acyclic`);
    } else {
      // Simulate worst-case (all incorrect / dont-know) from onLimit
      const simGraph = { ...graph, start: limits.onLimit };
      let st = initEpisodeState(simGraph, { episodeRunId: 'val_onlimit', graphHash: 'val' });
      st.inLimitFallback = true;
      let steps = 0;
      while (st.phase !== 'exited' && steps < 40) {
        steps++;
        const cn = nodes[st.nodeId];
        if (!cn) break;
        if (cn.kind === 'explain') {
          st = reduceEpisode(graph, st, { type: 'continue', nodeId: st.nodeId }).state;
        } else if (cn.kind === 'observe') {
          for (const req of getRequiredObservations(cn)) {
            st = reduceEpisode(graph, st, { type: 'observe', nodeId: st.nodeId, control: req.control, value: req.value, source: 'learner' }).state;
          }
          st = reduceEpisode(graph, st, { type: 'continue', nodeId: st.nodeId }).state;
        } else if (cn.kind === 'confidence') {
          st = reduceEpisode(graph, st, { type: 'submit', nodeId: st.nodeId, value: 'low' }).state;
        } else if (RESPONSE_KINDS.has(cn.kind)) {
          st = reduceEpisode(graph, st, { type: 'submit', nodeId: st.nodeId, value: 'dont-know' }).state;
        } else {
          break;
        }
      }
      if (st.phase !== 'exited' || st.exitOutcome !== 'unresolved') {
        fail('ep-onlimit-exit', `limits.onLimit must reach an exit with outcome "unresolved" with zero correct responses (got phase=${st.phase}, outcome=${st.exitOutcome})`);
      }
    }
  }

  // Pure route-only cycle check
  for (const nid of nodeIds) {
    if (nodes[nid]?.kind !== 'route') continue;
    const seen = new Set();
    const stack = [nid];
    while (stack.length) {
      const cur = stack.pop();
      for (const nxt of edgesOfNode(nodes[cur])) {
        if (nxt === nid) {
          fail('ep-route-cycle', `Pure route cycle detected involving "${nid}"`);
          stack.length = 0;
          break;
        }
        if (nodes[nxt]?.kind === 'route' && !seen.has(nxt)) {
          seen.add(nxt);
          stack.push(nxt);
        }
      }
    }
  }

  // confidence.appliesTo reachability (v0.3 §13.1 #2)
  for (const nid of nodeIds) {
    const n = nodes[nid];
    if (n?.kind !== 'confidence' || !Array.isArray(n.appliesTo)) continue;
    for (const sa of n.appliesTo) {
      const owner = storeAsOwner.get(sa);
      if (!owner) {
        fail('ep-conf-unknown', `Confidence node "${nid}" appliesTo unknown storeAs "${sa}"`);
      } else if (owner === nid) {
        fail('ep-conf-self', `Confidence node "${nid}" appliesTo cannot reference itself`);
      } else {
        const reachFromOwner = reachableFrom(nodes, [owner]);
        if (!fromStart.has(owner) || !reachFromOwner.has(nid)) {
          fail('ep-conf-order', `Confidence node "${nid}" appliesTo "${sa}" (node "${owner}") which cannot precede "${nid}" from start`);
        }
      }
    }
  }

  // resolvesMisconceptions prior-path reachability (v0.3 §13.1 #3)
  for (const nid of nodeIds) {
    const n = nodes[nid];
    if (!Array.isArray(n?.resolvesMisconceptions) || !isGradedNode(n)) continue;
    for (const m of n.resolvesMisconceptions) {
      const sources = misconceptionSources.get(m);
      if (!sources || sources.size === 0) {
        fail('ep-resolves-untriggered', `Node "${nid}" resolvesMisconceptions "${m}" which is never triggered by any node in this episode`);
        continue;
      }
      let canPrecede = false;
      let selfTriggered = false;
      for (const srcId of sources) {
        if (srcId === nid) selfTriggered = true;
        // Strict path of length >= 1 from srcId to nid (covers predecessors AND cycles back to nid)
        const nextRoots = edgesOfNode(nodes[srcId]);
        if (reachableFrom(nodes, nextRoots).has(nid)) {
          canPrecede = true;
          break;
        }
      }
      if (!canPrecede) {
        if (selfTriggered) {
          warn('ep-resolves-self-only', `Node "${nid}" resolvesMisconceptions "${m}" is only triggered on "${nid}" itself with no prior trigger or revisit loop`);
        } else {
          fail('ep-resolves-unreachable', `Node "${nid}" resolvesMisconceptions "${m}" cannot be reached strictly after any node that triggers "${m}"`);
        }
      }
    }
  }

  // Scene contract checks if SceneClass provided (v0.3 §13.1 #4)
  if (SceneClass) {
    const epStates = SceneClass.EPISODE_STATES;
    const ctrlIds = new Set((SceneClass.CONTROLS || []).map((c) => c?.id).filter(Boolean));
    for (const nid of nodeIds) {
      const n = nodes[nid];
      if (!n?.simulationState) continue;
      if (!isObj(epStates) || !isObj(epStates[n.simulationState])) {
        fail('ep-scene-state', `Node "${nid}" references unknown simulationState "${n.simulationState}"`);
        continue;
      }
      const stSpec = epStates[n.simulationState];
      if (n.kind === 'observe') {
        const allowed = Array.isArray(stSpec.interactiveControls) ? stSpec.interactiveControls.map(String) : [];
        for (const req of getRequiredObservations(n)) {
          const ctl = String(req.control);
          if (ctrlIds.size > 0 && !ctrlIds.has(ctl)) {
            fail('ep-obs-ctrl', `Observe node "${nid}" requires unknown scene control "${ctl}"`);
          }
          if (!allowed.includes(ctl)) {
            fail('ep-obs-locked', `Observe node "${nid}" requires control "${ctl}" which is not in EPISODE_STATES["${n.simulationState}"].interactiveControls`);
          }
          if (isObj(stSpec.params) && own(stSpec.params, ctl) && String(stSpec.params[ctl]) === String(req.value)) {
            fail('ep-obs-prespoiled', `Observe node "${nid}" state "${n.simulationState}" pre-sets ${ctl}=${JSON.stringify(req.value)}, spoiling requiredObservation`);
          }
        }
      }
    }
  }

  return out;
}

// ---------------------------------------------------------------- headless route walker (DFS + PRNG)

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function candidateActionsForNode(node) {
  if (!isObj(node)) return [];
  if (node.kind === 'choice') {
    return (node.options || []).map((o) => ({ label: o.id, act: { type: 'submit', nodeId: null, value: o.id } }));
  }
  if (node.kind === 'multi') {
    const acts = [];
    const correct = [...(node.correctOptionIds || [])];
    const allIds = (node.options || []).map((o) => o.id);
    acts.push({ label: 'correct', act: { type: 'submit', nodeId: null, value: correct } });
    if (correct.length > 1) {
      acts.push({ label: 'partial', act: { type: 'submit', nodeId: null, value: [correct[0]] } });
    }
    const wrong = allIds.filter((id) => !correct.includes(id));
    if (wrong.length > 0) {
      acts.push({ label: 'wrong', act: { type: 'submit', nodeId: null, value: [wrong[0]] } });
    }
    acts.push({ label: 'all', act: { type: 'submit', nodeId: null, value: allIds } });
    if (node.allowDontKnow) acts.push({ label: 'dont-know', act: { type: 'submit', nodeId: null, value: 'dont-know' } });
    return acts;
  }
  if (node.kind === 'order') {
    const correct = [...(node.correctOrder || [])];
    const reversed = [...correct].reverse();
    const acts = [
      { label: 'correct', act: { type: 'submit', nodeId: null, value: correct } },
      { label: 'wrong', act: { type: 'submit', nodeId: null, value: reversed } },
    ];
    if (node.allowDontKnow) acts.push({ label: 'dont-know', act: { type: 'submit', nodeId: null, value: 'dont-know' } });
    return acts;
  }
  if (node.kind === 'numeric') {
    const acts = [{ label: String(node.answer), act: { type: 'submit', nodeId: null, value: node.answer } }];
    for (const w of node.wrongValues || []) {
      acts.push({ label: String(w.value), act: { type: 'submit', nodeId: null, value: w.value } });
    }
    acts.push({ label: 'wrong', act: { type: 'submit', nodeId: null, value: node.answer + (node.tolerance || 1) + 99 } });
    if (node.allowDontKnow) acts.push({ label: 'dont-know', act: { type: 'submit', nodeId: null, value: 'dont-know' } });
    return acts;
  }
  if (node.kind === 'confidence') {
    return ['low', 'high'].map((v) => ({ label: v, act: { type: 'submit', nodeId: null, value: v } }));
  }
  if (node.kind === 'explain') {
    return [{ label: 'continue', act: { type: 'continue', nodeId: null } }];
  }
  if (node.kind === 'observe') {
    return [{ label: 'observe+continue', act: { type: 'observe-and-continue', nodeId: null } }];
  }
  return [];
}

function stepObservationNode(graph, state, nodeId, node, now) {
  let cur = state;
  const reqs = getRequiredObservations(node);
  for (const req of reqs) {
    cur = reduceEpisode(graph, cur, {
      type: 'observe',
      nodeId,
      control: req.control,
      value: req.value,
      source: 'learner',
    }, { now }).state;
  }
  return reduceEpisode(graph, cur, { type: 'continue', nodeId }, { now });
}

/**
 * Walk an episode graph via bounded DFS + seeded PRNG random runs.
 * Verifies finite termination, zero dead routes, and invariant preservation.
 */
export function walkEpisodeRoutes(graph, {
  SceneClass = null,
  maxPaths = 2000,
  randomRuns = 100,
  seed = 42,
  maxTurnsFuse = 60,
} = {}) {
  const problems = [];
  const exitsHit = {};
  const nodesVisited = new Set();
  const samplePaths = [];
  let dfsPaths = 0;
  let dfsTruncated = false;
  let maxTurns = 0;
  const fixedNow = new Date('2026-12-05T12:00:00.000Z');
  const hash = computeGraphHash(graph, SceneClass);

  // 1. Coverage-prioritized bounded walk from start (explores rare/unvisited nodes first so maxPaths covers every branch & exit)
  const startState = initEpisodeState(graph, { episodeRunId: 'walk_dfs', graphHash: hash, now: fixedNow });
  const frontier = [{ state: startState, choices: [] }];
  const nodeExpansions = {};

  while (frontier.length > 0) {
    if (dfsPaths >= maxPaths) {
      dfsTruncated = true;
      break;
    }
    // Pick frontier entry whose current node has been expanded the fewest times (tie-break: deepest to finish paths quickly)
    let bestIdx = frontier.length - 1;
    let bestScore = Infinity;
    const scanStart = Math.max(0, frontier.length - 64);
    for (let idx = frontier.length - 1; idx >= scanStart; idx--) {
      const f = frontier[idx];
      const score = f.state.phase === 'exited' ? -1 : (nodeExpansions[f.state.nodeId] || 0);
      if (score < bestScore) {
        bestScore = score;
        bestIdx = idx;
        if (score <= 0) break;
      }
    }
    const { state, choices } = frontier.splice(bestIdx, 1)[0];
    if (state.nodeId) nodesVisited.add(state.nodeId);

    if (state.phase === 'exited') {
      dfsPaths++;
      exitsHit[state.nodeId] = (exitsHit[state.nodeId] || 0) + 1;
      const turns = state.history.length;
      if (turns > maxTurns) maxTurns = turns;
      for (const p of state.path) nodesVisited.add(p);
      // Keep diverse sample paths (at least one per exit outcome, plus up to 24 total)
      const hasExit = samplePaths.some((s) => s.exitNodeId === state.nodeId);
      if (samplePaths.length < 24 || !hasExit) {
        const derived = deriveEvidence(graph, state, { now: fixedNow });
        samplePaths.push({
          exitNodeId: state.nodeId,
          outcome: state.exitOutcome,
          turns,
          learnerPath: state.history.map((h) => h.nodeId),
          scaffolding: [...state.scaffolding],
          choices,
          evidence: derived.evidence.map((e) => ({
            skillId: e.skillId,
            masteryCredit: e.masteryCredit,
            unassistedInEpisode: e.unassistedInEpisode,
            countsForIndependentMastery: e.countsForIndependentMastery,
          })),
          misconceptionSignals: derived.misconceptionSignals.map((m) => ({
            id: m.id,
            initialObservation: m.initialObservation,
            resolution: m.resolution,
          })),
        });
      }
      continue;
    }

    nodeExpansions[state.nodeId] = (nodeExpansions[state.nodeId] || 0) + 1;

    if (state.history.length >= maxTurnsFuse) {
      problems.push({ level: 'FAIL', code: 'walk-nonterminating', msg: `DFS path exceeded ${maxTurnsFuse} turns at node "${state.nodeId}"` });
      continue;
    }

    const node = graph.nodes?.[state.nodeId];
    const candidates = candidateActionsForNode(node);
    if (!candidates.length) {
      problems.push({ level: 'FAIL', code: 'walk-dead-node', msg: `No legal actions at node "${state.nodeId}"` });
      continue;
    }

    // Prioritize correct option last onto stack (popped first) when graded
    const ordered = [...candidates];
    if (node.kind === 'choice' && node.correctOptionId) {
      ordered.sort((a, b) => (a.label === node.correctOptionId ? 1 : b.label === node.correctOptionId ? -1 : 0));
    }

    for (let i = 0; i < ordered.length; i++) {
      const c = ordered[i];
      try {
        let res;
        if (c.act.type === 'observe-and-continue') {
          res = stepObservationNode(graph, state, state.nodeId, node, fixedNow);
        } else {
          res = reduceEpisode(graph, state, { ...c.act, nodeId: state.nodeId }, { now: fixedNow });
        }
        if (res.state === state) {
          problems.push({ level: 'FAIL', code: 'walk-stuck', msg: `Action "${c.label}" produced no state change at "${state.nodeId}"` });
          continue;
        }
        // Keep frontier bounded to avoid O(N^2) blowup on large branching graphs
        if (frontier.length < maxPaths * 4) {
          frontier.push({ state: res.state, choices: [...choices, `${state.nodeId}=${c.label}`] });
        }
      } catch (err) {
        problems.push({ level: 'FAIL', code: 'walk-throw', msg: `Error at "${state.nodeId}" (${c.label}): ${err.message}` });
      }
    }
  }

  // Also test skip path once
  try {
    const skipRes = reduceEpisode(graph, startState, { type: 'skip' }, { now: fixedNow });
    if (skipRes.state.phase !== 'exited' || skipRes.state.exitOutcome !== 'skipped') {
      problems.push({ level: 'FAIL', code: 'walk-skip', msg: 'Skip action did not reach skipped exit' });
    } else {
      nodesVisited.add(skipRes.state.nodeId);
      exitsHit[skipRes.state.nodeId] = (exitsHit[skipRes.state.nodeId] || 0) + 1;
    }
  } catch (err) {
    problems.push({ level: 'FAIL', code: 'walk-skip-throw', msg: `Skip threw: ${err.message}` });
  }

  // 2. Seeded PRNG random-responder runs
  const rand = mulberry32(seed);
  for (let run = 0; run < randomRuns; run++) {
    let st = initEpisodeState(graph, { episodeRunId: `walk_rng_${run}`, graphHash: hash, now: fixedNow });
    let steps = 0;
    while (st.phase !== 'exited' && steps < maxTurnsFuse) {
      steps++;
      const node = graph.nodes?.[st.nodeId];
      const candidates = candidateActionsForNode(node);
      if (!candidates.length) {
        problems.push({ level: 'FAIL', code: 'rng-dead-node', msg: `Random run ${run} stuck at "${st.nodeId}"` });
        break;
      }
      const pick = candidates[Math.floor(rand() * candidates.length)];
      try {
        const res = pick.act.type === 'observe-and-continue'
          ? stepObservationNode(graph, st, st.nodeId, node, fixedNow)
          : reduceEpisode(graph, st, { ...pick.act, nodeId: st.nodeId }, { now: fixedNow });
        st = res.state;
      } catch (err) {
        problems.push({ level: 'FAIL', code: 'rng-throw', msg: `Random run ${run} threw at "${st.nodeId}": ${err.message}` });
        break;
      }
    }
    if (st.phase !== 'exited') {
      problems.push({ level: 'FAIL', code: 'rng-nonterminating', msg: `Random run ${run} did not terminate within ${maxTurnsFuse} steps` });
    } else {
      for (const p of st.path) nodesVisited.add(p);
      exitsHit[st.nodeId] = (exitsHit[st.nodeId] || 0) + 1;
      if (st.history.length > maxTurns) maxTurns = st.history.length;
      const derived = deriveEvidence(graph, st, { now: fixedNow });
      for (const ev of derived.evidence) {
        if (ev.countsForIndependentMastery !== false) {
          problems.push({ level: 'FAIL', code: 'rng-credit-invariant', msg: `Random run ${run} violated countsForIndependentMastery === false` });
        }
      }
    }
  }

  const unvisitedNodes = Object.keys(graph.nodes || {}).filter((id) => !nodesVisited.has(id));
  return {
    ok: problems.every((p) => p.level !== 'FAIL'),
    problems,
    stats: {
      dfsPaths,
      dfsTruncated,
      randomRuns,
      maxTurns,
      exitsHit,
      nodesVisited: [...nodesVisited].sort(),
      unvisitedNodes,
    },
    samplePaths,
  };
}
