/**
 * chain.js - checking logic shared by the live UI and static score().
 *
 * Everything here is synchronous and assumes loadMathApi() has resolved.
 */
import { M, checkBy } from './mathApi.js';
import { splitRelation, splitAlternatives, unwrapPlaceholders, hasEmptyPlaceholder, guessVars, topLevelTerms, norm } from './latexUtil.js';
import { parseInterval } from './intervals.js';
import { validDp, dpMatch } from '../../../../../core/math/rounding.js';

const SEG_RE = /(?<![A-Za-z\\{])([A-Z]{2,3})(?![A-Za-z}])/g; // same rule as the core's segmentNames

export function mathOpts(item, extra = []) {
  const geo = item?.topic === 'geometry';
  // geometry: AM, ON, PQR are single symbols (a segment name), not products; the core is told by opts.names.
  const segs = geo ? [...new Set(extra.flatMap((l) => [...String(l ?? '').matchAll(SEG_RE)].map((m) => m[1])))] : [];
  const rest = segs.length ? extra.map((l) => String(l ?? '').replace(SEG_RE, ' ')) : extra;
  // C is the integration constant unless the item lists it (math core rule).
  const base = item?.vars?.length ? item.vars : guessVars(rest).filter((v) => v !== 'C');
  const vars = [...new Set([...base, ...segs])];
  const o = { vars, samples: 8, seed: 7 };
  if (geo) {
    // A geometry item's unknowns are lengths (and areas): positive unless the item says otherwise,
    // so r^2=169 -> r=13 is a full step, not a lost root.
    o.names = 'segments';
    o.assume = { ...Object.fromEntries(vars.map((v) => [v, '>0'])), ...(item.assume || {}) };
  } else if (item?.assume) o.assume = item.assume;
  return o;
}

/**
 * Check one line against the line before it. `start` is the chain's first
 * line (the question): with it the core accepts a rejected root (kind
 * 'restrict': fewer answers than the line before, every answer of the start
 * kept). Domain-aware: points where the start is undefined are not answers.
 */
export function checkStep(prev, next, item, start, dp) {
  const n = unwrapPlaceholders(next || '');
  if (!n.trim()) return { ok: false, kind: 'empty', reversible: false };
  if (hasEmptyPlaceholder(next)) return { ok: false, kind: 'unparsable', reversible: false, message: 'Fill in every box first.' };
  const p = unwrapPlaceholders(prev);
  const o = mathOpts(item, [prev, n]);
  if (start && unwrapPlaceholders(start) !== p) o.start = unwrapPlaceholders(start);
  const r = M.step(p, n, o);
  if ((!r || !r.ok) && roundingStep(p, n, dp)) return { ok: true, kind: 'equivalent', reversible: false, rounded: true };
  return r || { ok: false, kind: 'unparsable', reversible: false };
}

/**
 * P-108 `dp` (part field): a line that rounds the line before it to dp
 * decimal places ("A = 4060 \div 55" -> "A = 73.82") is a valid step. Both
 * lines must be "same left side = value" (or both bare values); the earlier
 * value must work out to a number. Rule: core/math/rounding.js dpMatch.
 */
export function roundingStep(prev, next, dp) {
  if (!validDp(dp)) return false;
  const P = unwrapPlaceholders(prev || '');
  const N = unwrapPlaceholders(next || '');
  const pr = splitRelation(P);
  const nr = splitRelation(N);
  if (!!pr !== !!nr) return false;
  if (pr && (pr.op !== '=' || nr.op !== '=' || norm(pr.lhs) !== norm(nr.lhs))) return false;
  const exact = M.evalAt(pr ? pr.rhs : P, {});
  return typeof exact === 'number' && Number.isFinite(exact) && dpMatch(pr ? nr.rhs : N, exact, dp);
}

/** checkBy plus the P-108 dp path: a typed decimal that is the answer rounded to dp places. */
export function checkByDp(mode, v, answer, opts, dp) {
  const r = checkBy(mode, v, answer, opts);
  if (r?.ok || !validDp(dp)) return r;
  return roundingStep(String(answer ?? ''), v, dp) ? { ok: true, rounded: true } : r;
}

export function stepOk(r) {
  return !!r && r.ok && (r.kind === 'equivalent' || r.kind === 'implies' || r.kind === 'restrict' || r.kind === undefined);
}

/**
 * Worked lines shown before the student's own (E6, step-chain only):
 * `given: [latex]` wins, else the first `prefill` modelSolution lines.
 */
export function givenLines(part) {
  if (!part || part.shape !== 'step-chain') return [];
  if (Array.isArray(part.given)) return part.given.filter((l) => typeof l === 'string' && l.trim());
  const k = Number(part.prefill);
  const model = Array.isArray(part.modelSolution) ? part.modelSolution : [];
  if (!Number.isInteger(k) || k <= 0) return [];
  return model.slice(0, Math.min(k, Math.max(0, model.length - 1)));
}

/**
 * Authored mistake for a typed line / value (E3b). part.mistakes =
 * [{ latex | value, why: {en}, mistakeId?, slot?, side? }], matched by equivalence; a
 * relation only matches a relation. Returns { index, mistake, mistakeId } or null.
 */
export function matchMistake(part, latex, item, { slot, side } = {}) {
  const list = Array.isArray(part?.mistakes) ? part.mistakes : [];
  const L = unwrapPlaceholders(latex || '');
  if (!list.length || !L.trim() || hasEmptyPlaceholder(latex)) return null;
  const isRel = !!splitRelation(L) || splitAlternatives(L).length > 1;
  for (let i = 0; i < list.length; i++) {
    const m = list[i];
    if (!m || !m.why) continue;
    if (m.slot && m.slot !== slot) continue;
    if (m.side && side && m.side !== side) continue;
    const T = String(m.latex ?? m.value ?? '');
    if (!T.trim()) continue;
    const tRel = !!splitRelation(T) || splitAlternatives(T).length > 1;
    if (tRel !== isRel) continue;
    // Every line of an equation chain can share one solution set, so a
    // solved-form mistake ("x = 3 or x = -3") only matches a solved line, and
    // an equation-form mistake only an equation-form line.
    if (isRel && solvedShape(T) !== solvedShape(L)) continue;
    if (M.equivalent(L, T, mathOpts(item, [L, T])).ok) return { index: i, mistake: m, mistakeId: typeof m.mistakeId === 'string' ? m.mistakeId : null };
  }
  return null;
}

/** Has a step-chain reached its goal with this final line? */
export function goalReached(part, last, item) {
  if (!last || !part?.goal) return false;
  const line = unwrapPlaceholders(last);
  const opts = mathOpts(item, [line]);
  const g = part.goal;
  // P-108: with part.dp, the goal value rounded to dp places also ends the chain.
  if (g.latex && validDp(part.dp) && splitAlternatives(g.latex).length < 2 && roundingStep(g.latex, line, part.dp)) return true;
  if (g.latex) {
    // A goal written as solutions ("x=2 \lor x=3") must match as a set and
    // the student line must itself be in solved form, not the start again.
    const alts = splitAlternatives(g.latex);
    if (alts.length > 1 || isSolvedFor(g.latex)) {
      if (!isSolvedForLine(line)) return false;
      if (!asWorkedOut(line, alts.map((t) => splitRelation(t)?.rhs ?? ''))) return false;
      return !!M.solutionSet(line, g.latex, opts).ok;
    }
    return !!M.equivalent(line, g.latex, opts).ok && sameShape(line, g.latex);
  }
  if (g.form === 'solved-for') {
    const f = M.form(line, 'solved-for', { var: g.var, ...opts });
    if (f && f.ok === false) return false;
    if (!isSolvedForLine(line, g.var)) return false;
    if (!asWorkedOut(line, (g.solutions || []).map(String))) return false;
    return !!M.solutionSet(line, g.solutions || [], opts).ok;
  }
  if (g.form) {
    const f = M.form(line, g.form, opts);
    return !!f.ok && (!g.equals || !!M.equivalent(line, g.equals, opts).ok);
  }
  return false;
}

// Arithmetic still to do on a right-hand side: + or - after a value, times,
// dot, star, divide, factorial, a binomial or an nCr / nPr. A leading sign,
// a fraction, a root or a power alone are a value, not a sum to work out.
const ARITH = /(?:[^\s{(=^_]\s*[-+])|\\times|\\cdot|\*|\\div|!|\\binom|\\dbinom|(?:^|[^a-zA-Z\\])[CP]_|\{\}\^/;
const stillArith = (rhs) => ARITH.test(String(rhs || '').trim().replace(/^[-+]\s*/, ''));

/**
 * QUEUE 1893: an equal-valued line is not the goal while it still has sums
 * to work out. When every goal value is worked out (24, \frac{3}{2}), each
 * right-hand side of the line must be too, so N = 4 \times 3 \times 2 does
 * not end a chain whose goal is N = 24. A goal that keeps a product (2^{10},
 * 3 \times 5) sets no such rule.
 */
function asWorkedOut(line, goalRhs) {
  if (!goalRhs.length || goalRhs.some(stillArith)) return true;
  return splitAlternatives(line).every((t) => !stillArith(splitRelation(t)?.rhs ?? ''));
}

function solvedShape(latex) {
  return splitAlternatives(latex).every((t) => {
    const rel = splitRelation(t);
    return !!rel && rel.op === '=' && /^[a-zA-Z]$/.test(rel.lhs.replace(/\s+/g, '')) && !/[a-zA-Z]/.test(rel.rhs.replace(/\\[a-zA-Z]+/g, ''));
  });
}

function isSolvedFor(latex) {
  return splitAlternatives(latex).every((t) => {
    const rel = splitRelation(t);
    if (!rel) return false;
    const lhs = rel.lhs.replace(/\s+/g, '');
    return /^[a-zA-Z](_\{?\w+\}?)?$/.test(lhs) || /^\\[a-z]+$/.test(lhs);
  });
}

function isSolvedForLine(line, v) {
  const alts = splitAlternatives(line);
  return alts.length > 0 && alts.every((t) => {
    const rel = splitRelation(t);
    if (!rel || rel.op !== '=') return false;
    const lhs = rel.lhs.replace(/\s+/g, '');
    if (v) return lhs === v || lhs === `\\${v}`;
    // Same left-hand shapes as isSolvedFor: a letter, a subscripted letter
    // (t_6, a_{10}) or a Greek/command name.
    return /^[a-zA-Z](_\{?\w+\}?)?$/.test(lhs) || /^\\[a-z]+$/.test(lhs);
  });
}

function sameShape(a, b) {
  // For a relation goal the student must have reached a relation too.
  return !!splitRelation(a) === !!splitRelation(b);
}

/**
 * Evaluates a whole chain: start (or side) + given worked lines + student lines.
 * Returns { steps:[StepResult], prefix, intact, done }.
 */
export function evaluateChain(start, lines, item, given = [], dp) {
  const steps = [];
  let prev = given.length ? given[given.length - 1] : start;
  let prefix = 0;
  let intact = true;
  for (const line of lines) {
    const r = checkStep(prev, line, item, start, dp);
    steps.push(r);
    if (intact && stepOk(r)) prefix++;
    else intact = false;
    if (line && line.trim()) prev = line;
  }
  return { steps, prefix, intact };
}

export function milestoneHits(part, lines, item) {
  const ms = Array.isArray(part?.milestones) ? part.milestones : [];
  return ms.map((m) => lines.some((l) => l && milestoneMatch(l, m, item)));
}

/**
 * A milestone is about the FORM reached, not just the value: every line of
 * an equation chain is equivalent to the start, so equivalence alone would
 * light every milestone at once.
 *   - "or" milestones (x-2=0 \lor x-3=0): same number of pieces, each
 *     milestone piece matched one-to-one by an equivalent line piece.
 *   - single lines: equivalent, same relation-ness, and for every form rule
 *     the milestone satisfies (its own "form", else factored / expanded) the
 *     line satisfies it too.
 */
export function milestoneMatch(line, m, item) {
  const L = unwrapPlaceholders(line);
  const T = m.latex || '';
  const la = splitAlternatives(L);
  const ta = splitAlternatives(T);
  if (la.length !== ta.length) return false;
  const opts = mathOpts(item, [L, T]);
  if (ta.length > 1) {
    const used = new Set();
    return ta.every((t) => {
      const j = la.findIndex((l, k) => !used.has(k) && M.equivalent(l, t, opts).ok);
      if (j < 0) return false;
      used.add(j);
      return true;
    });
  }
  if (!!splitRelation(L) !== !!splitRelation(T)) return false;
  if (!M.equivalent(L, T, opts).ok) return false;
  const rules = m.form ? [].concat(m.form) : ['factored', 'expanded'];
  for (const r of rules) {
    const want = M.form(T, r, opts);
    if (want && want.ok === true && M.form(L, r, opts)?.ok === false) return false;
  }
  return true;
}

/** Final expression of a two-sided chain side (the side's latest line). */
export function sideFinal(start, lines) {
  const real = (lines || []).filter((l) => l && l.trim());
  return real.length ? unwrapPlaceholders(real[real.length - 1]) : start;
}

/** "(a+b)" -> true only when the first bracket closes at the very end. */
function wrapped(t) {
  if (!t.startsWith('(') || !t.endsWith(')')) return false;
  let d = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '(') d++;
    else if (t[i] === ')') { d--; if (d === 0 && i < t.length - 1) return false; }
  }
  return true;
}

function flatTerms(s) {
  return topLevelTerms(s).flatMap((t) => {
    const u = t.replace(/^\+/, '');
    return wrapped(u) ? flatTerms(u.slice(1, -1)) : [u];
  });
}

export function sidesMeet(part, lhsLines, rhsLines, item) {
  const a = sideFinal(part.lhs, lhsLines);
  const b = sideFinal(part.rhs, rhsLines);
  if (!(lhsLines || []).some((l) => l && l.trim()) && !(rhsLines || []).some((l) => l && l.trim())) return false;
  const opts = mathOpts(item, [a, b]);
  if (!M.equivalent(a, b, opts).ok) return false;
  // "Meet" means the two lines now look the same, not merely that they are
  // equal (every identity's two sides are equal from the start).
  // Terms in any order count as the same look: sin^2+cos^2+2sc on one side
  // meets sin^2+2sc+cos^2 on the other. A bracketed group of terms counts
  // as its terms.
  const k = (s) => flatTerms(norm(s).replace(/\^\{(\w)\}/g, '^$1')).sort().join('+');
  return k(a) === k(b) || k(a) === k(part.rhs) || k(b) === k(part.lhs);
}

export function evalNum(latex) {
  return M.evalAt(latex, {});
}

export function intervalSegments(latex) {
  return parseInterval(latex, evalNum);
}

export { checkBy };
