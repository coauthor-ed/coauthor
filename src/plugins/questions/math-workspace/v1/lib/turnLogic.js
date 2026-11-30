/**
 * turnLogic.js - the maths of "predict, then turn the knob" (Q-135b S2, maths
 * spec 4.2). Pure: no DOM. An instanced item carries
 *   turn: { param, to, min?, max?, step?, ask, options: [{ id, label, when, why? }],
 *           visual: { kind, params }, truth? }
 * `when` is an expression over the item's params and derived values AT the
 * turned value, plus was_<name> for the starting ones. Exactly one option
 * should hold (the validator checks 50 instances).
 */
import { turnEnv, evalExpr, fillTemplate } from '../../../../../core/math/params.js';

/** Where the knob starts, its range and its target. */
export function knobRange(item) {
  const t = item.turn;
  const from = Number(item.instance?.values?.[t.param]);
  const to = Number(t.to);
  const n = (x) => (x === undefined || x === null || x === '' ? NaN : Number(x));
  const lo = Number.isFinite(n(t.min)) ? n(t.min) : Math.min(from, to) - Math.abs(to - from);
  const hi = Number.isFinite(n(t.max)) ? n(t.max) : Math.max(from, to) + Math.abs(to - from);
  const step = n(t.step) > 0 ? n(t.step) : 1;
  return { from, to, min: lo, max: hi, step };
}

/** The visual's params with the knob at v (numbers). */
export function visualParamsAt(item, v) {
  const env = turnEnv(item, item.turn.param, v);
  return fillTemplate(item.turn.visual?.params || {}, env, true);
}

/** Option ids whose `when` holds at v. */
export function truthAt(item, v) {
  const env = turnEnv(item, item.turn.param, v);
  const hits = [];
  for (const o of item.turn.options || []) {
    let ok = false;
    try { const r = evalExpr(o.when, env); ok = typeof r === 'number' ? r !== 0 && !Number.isNaN(r) : !!r; } catch { ok = false; }
    if (ok) hits.push(o.id);
  }
  return { hits, env };
}

/** The sentence under the picture once the knob has been turned (filled at v). */
export function truthText(item, v, lang = 'en') {
  const t = item.turn.truth;
  if (!t) return '';
  const env = turnEnv(item, item.turn.param, v);
  const s = typeof t === 'string' ? t : t[lang] ?? t.en ?? '';
  return String(fillTemplate(s, env));
}

/** The right option id at the target (first that holds), or null. */
export function rightOption(item) {
  const { to } = knobRange(item);
  return truthAt(item, to).hits[0] ?? null;
}
