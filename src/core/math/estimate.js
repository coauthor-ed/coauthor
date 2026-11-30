/**
 * estimate.js - M2 estimate first (Q-135b, maths spec section 3). Pure.
 * item.estimate: { kind: 'sign' | 'size' | 'range', prompt?: {en}, target: number | 'expr',
 *   options?: [{ id, label:{en}, lo, hi }]   (size: the band holding the target is right)
 *   slack?: number                            (range: the answer may sit this far outside)
 * }
 * target is a number or an evalExpr string over the item's params and derived values.
 */
import { evalExpr } from './params.js';

/** The item's params and derived values as one env ({} for a plain item). */
export function itemEnv(item) {
  const inst = item?.instance;
  if (!inst) return {};
  const env = { ...inst.values };
  for (const [k, ex] of Object.entries(inst.derive || {})) { try { env[k] = evalExpr(ex, env); } catch { env[k] = NaN; } }
  return env;
}

export function targetOf(est, item) {
  const t = est?.target;
  if (typeof t === 'number') return t;
  try { const v = evalExpr(String(t), itemEnv(item)); return typeof v === 'number' ? v : NaN; } catch { return NaN; }
}

export const SIGN_OPTIONS = [
  { id: 'positive', label: { en: 'More than zero' } },
  { id: 'zero', label: { en: 'Exactly zero' } },
  { id: 'negative', label: { en: 'Less than zero' } },
];

export const optionsOf = (est) => (est?.kind === 'sign' ? SIGN_OPTIONS : est?.options || []);

/** Which option id is right for the target. null when the target cannot be worked out. */
export function rightOption(est, target) {
  if (!Number.isFinite(target)) return null;
  if (est.kind === 'sign') return Math.abs(target) < 1e-9 ? 'zero' : target > 0 ? 'positive' : 'negative';
  const o = (est.options || []).find((x) => target >= x.lo && target < x.hi);
  return o ? o.id : null;
}

/**
 * pick: option id (sign / size) or { lo, hi } numbers (range).
 * -> { right (matched the target), contained, width, ratio, hint }
 */
export function judgeEstimate(est, item, pick) {
  const target = targetOf(est, item);
  if (est.kind === 'range') {
    const lo = Number(pick?.lo); const hi = Number(pick?.hi);
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || !Number.isFinite(target)) return { right: false, contained: false, width: null, ratio: null, bad: true };
    const a = Math.min(lo, hi); const b = Math.max(lo, hi);
    const slack = est.slack ?? 0;
    const contained = target >= a - slack && target <= b + slack;
    return { right: contained, contained, width: b - a, ratio: Math.abs(target) > 1e-9 ? (b - a) / Math.abs(target) : null };
  }
  const want = rightOption(est, target);
  const right = want != null && pick === want;
  return { right, contained: right, want, width: null, ratio: null };
}

/** Lint: [message] for an estimate block that cannot work. */
export function estimateErrors(item) {
  const est = item?.estimate; if (!est) return [];
  const errs = [];
  if (!['sign', 'size', 'range'].includes(est.kind)) errs.push(`estimate.kind "${est.kind}" is not sign, size or range`);
  if (est.target === undefined) errs.push('estimate.target is missing');
  if (est.kind === 'size' && !(est.options || []).length) errs.push('estimate.options is empty for a size estimate');
  return errs;
}
