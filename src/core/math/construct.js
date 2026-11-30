/**
 * construct.js - build puzzles (Q-135b, maths spec 4.5). Pure, no DOM.
 * The learner BUILDS an example; the checker tests a list of predicates, so
 * every valid example passes and no answer key exists. A twist then asks for
 * one number to change so a different predicate list holds.
 *
 * part: { shape: 'construct', fields: [{ id, label?, range?: [lo, hi], int? }],
 *         show?: 'latex with {{id}}', predicates: [{ id, label:{en}, when: 'expr' }],
 *         twist?: { label:{en}, predicates: [...], change?: 'one' | 'any' } }
 * Predicates are evalExpr strings over the field ids (booleans are 1/0).
 */
import { evalExpr } from './params.js';

/** Typed entries ('3', '-2', '1/2') -> { env, missing, bad }. Never throws. */
export function readFields(part, raw = {}) {
  const env = {}; const missing = []; const bad = [];
  for (const f of part?.fields || []) {
    const s = String(raw?.[f.id] ?? '').trim();
    if (!s) { missing.push(f.id); continue; }
    let v;
    try { v = evalExpr(s.replace(/\u2212/g, '-'), {}); } catch { v = NaN; }
    if (typeof v !== 'number' || !Number.isFinite(v) || (f.int && Math.abs(v - Math.round(v)) > 1e-9)) { bad.push(f.id); continue; }
    env[f.id] = v;
  }
  return { env, missing, bad };
}

/** [{ id, ok }]: a predicate that cannot be worked out is not met. */
export function checkPredicates(preds, env) {
  return (preds || []).map((p) => {
    let ok = false;
    try { const v = evalExpr(p.when, env); ok = typeof v === 'number' ? v !== 0 && !Number.isNaN(v) : !!v; } catch { ok = false; }
    return { id: p.id, ok };
  });
}

/** How many fields differ between two readings. */
export function changedCount(part, a = {}, b = {}) {
  let n = 0;
  for (const f of part?.fields || []) if (Math.abs((a[f.id] ?? NaN) - (b[f.id] ?? NaN)) > 1e-9 || (f.id in a) !== (f.id in b)) n++;
  return n;
}

/**
 * The state of a build: { complete, results, ok, twist: null | { complete, results, changed, ok } }.
 * response: { values: {id: 'typed'}, twistValues?: {...} }
 */
export function judgeConstruct(part, response = {}) {
  const r1 = readFields(part, response.values);
  const complete = !r1.missing.length && !r1.bad.length;
  const results = complete ? checkPredicates(part.predicates, r1.env) : (part.predicates || []).map((p) => ({ id: p.id, ok: false }));
  const ok = complete && results.every((x) => x.ok);
  let twist = null;
  if (part.twist) {
    const r2 = readFields(part, response.twistValues);
    const c2 = !r2.missing.length && !r2.bad.length;
    const res2 = c2 ? checkPredicates(part.twist.predicates, r2.env) : (part.twist.predicates || []).map((p) => ({ id: p.id, ok: false }));
    const changed = c2 && complete ? changedCount(part, r1.env, r2.env) : 0;
    const oneOk = (part.twist.change || 'one') === 'one' ? changed === 1 : changed >= 1;
    twist = { complete: c2, results: res2, changed, ok: ok && c2 && res2.every((x) => x.ok) && oneOk };
  }
  return { complete, results, ok, twist };
}

/** Score 0..1: predicates met share; with a twist the build is 0.6 and the twist 0.4. */
export function scoreConstruct(part, response = {}) {
  const j = judgeConstruct(part, response);
  const n = (part.predicates || []).length || 1;
  const share = j.results.filter((x) => x.ok).length / n;
  const build = j.ok ? 1 : 0.6 * share;
  if (!part.twist) return { score: j.ok ? 1 : build, note: j.ok ? 'ok' : (j.complete ? 'partial' : 'empty'), judged: j };
  const m = (part.twist.predicates || []).length || 1;
  const t = j.twist.ok ? 1 : (j.ok ? 0.6 * (j.twist.results.filter((x) => x.ok).length / m) : 0);
  const score = 0.6 * (j.ok ? 1 : build) + 0.4 * t;
  return { score: j.ok && j.twist.ok ? 1 : Math.min(score, 0.999), note: j.ok && j.twist.ok ? 'ok' : (j.complete ? 'partial' : 'empty'), judged: j };
}

/** Validator help: search the field ranges for a build that meets `preds` (null when 600 draws find none). */
export function findExample(part, preds, rng = Math.random) {
  for (let i = 0; i < 600; i++) {
    const env = {};
    for (const f of part.fields || []) {
      const [lo, hi] = Array.isArray(f.range) ? f.range : [-9, 9];
      env[f.id] = f.int === false ? lo + rng() * (hi - lo) : lo + Math.floor(rng() * (hi - lo + 1));
    }
    if (checkPredicates(preds, env).every((x) => x.ok)) return env;
  }
  return null;
}

/** Every build on a small integer grid (null when a field is not int or the grid is over `cap` builds). */
function allBuilds(part, cap = 20000) {
  let n = 1;
  for (const f of part.fields || []) {
    if (f.int === false) return null;
    const [lo, hi] = Array.isArray(f.range) ? f.range : [-9, 9];
    n *= Math.max(0, Math.floor(hi) - Math.ceil(lo) + 1);
    if (n > cap) return null;
  }
  let out = [{}];
  for (const f of part.fields || []) {
    const [lo, hi] = Array.isArray(f.range) ? f.range : [-9, 9];
    const next = [];
    for (const e of out) for (let v = Math.ceil(lo); v <= hi; v++) next.push({ ...e, [f.id]: v });
    out = next;
  }
  return out;
}

/** Validator help: from some build meeting the predicates, can the twist be met? change 'one' (default): by
 *  changing ONE field; change 'any': by any other build (at least one field differs). */
export function twistReachable(part, rng = Math.random) {
  if (!part.twist) return true;
  if (part.twist.change === 'any') {
    const meets = (preds, env) => checkPredicates(preds, env).every((x) => x.ok);
    const grid = allBuilds(part);
    if (grid) {
      const bases = grid.filter((e) => meets(part.predicates, e));
      const twists = grid.filter((e) => meets(part.twist.predicates, e));
      return bases.some((b) => twists.some((t) => changedCount(part, b, t) >= 1));
    }
    for (let i = 0; i < 40; i++) {
      const base = findExample(part, part.predicates, rng);
      if (!base) return false;
      const t = findExample(part, part.twist.predicates, rng);
      if (t && changedCount(part, base, t) >= 1) return true;
    }
    return false;
  }
  for (let i = 0; i < 40; i++) {
    const base = findExample(part, part.predicates, rng);
    if (!base) return false;
    for (const f of part.fields || []) {
      const [lo, hi] = Array.isArray(f.range) ? f.range : [-9, 9];
      for (let v = lo; v <= hi; v += (f.int === false ? Math.max(0.5, (hi - lo) / 40) : 1)) {
        if (Math.abs(v - base[f.id]) < 1e-9) continue; // no change is not one change (judgeConstruct: changed === 1)
        if (checkPredicates(part.twist.predicates, { ...base, [f.id]: v }).every((x) => x.ok)) return true;
      }
    }
  }
  return false;
}

/** Expression errors: [message] for predicates that cannot be read. */
export function predicateErrors(part) {
  const env = {};
  for (const f of part.fields || []) env[f.id] = 1;
  const errs = [];
  for (const [where, list] of [['predicates', part.predicates], ['twist.predicates', part.twist?.predicates]]) {
    for (const p of list || []) { try { evalExpr(p.when, env); } catch (e) { errs.push(`${where}.${p.id}: ${e.message}`); } }
  }
  return errs;
}
