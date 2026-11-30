/**
 * signals.js - what a finished answer tells the thinking layer (Q-135b).
 * Pure; assumes loadMathApi() resolved. No DOM, no storage.
 *
 *   firstWrong(item, part, pr)     the first line of a chain that does not follow
 *   chainLines(part, pr)           the typed lines of a chain part, side by side
 *   mistakeReport(item, response)  one entry per wrong line/value: the authored
 *                                  mistake it matches (and its mistakeId), or none
 *   mistakeIdOf(report)            the single id the route signal carries
 */
import { M } from './mathApi.js';
import { evaluateChain, matchMistake, givenLines } from './chain.js';
import { scorePart, checkSlot } from './scoring.js';
import { unwrapPlaceholders } from './latexUtil.js';

const real = (arr) => (arr || []).filter((l) => l && String(l).trim());

/** Typed lines of a step-chain or two-sided part: [{ side, index, latex }] (index counts typed lines of that side). */
export function chainLines(part, pr = {}) {
  if (part?.shape === 'step-chain') return real(pr.lines).map((latex, index) => ({ side: 'main', index, latex }));
  if (part?.shape === 'two-sided') {
    return [
      ...real(pr.lhs).map((latex, index) => ({ side: 'lhs', index, latex })),
      ...real(pr.rhs).map((latex, index) => ({ side: 'rhs', index, latex })),
    ];
  }
  return [];
}

/** The first typed line that does not follow from the one before: { side, index, latex } or null. */
export function firstWrong(item, part, pr = {}) {
  if (part?.shape === 'step-chain') {
    const lines = real(pr.lines);
    const ev = evaluateChain(part.start, lines, item, givenLines(part));
    return ev.intact ? null : { side: 'main', index: ev.prefix, latex: lines[ev.prefix] };
  }
  if (part?.shape === 'two-sided') {
    const L = real(pr.lhs);
    const R = real(pr.rhs);
    const el = evaluateChain(part.lhs, L, item);
    if (!el.intact) return { side: 'lhs', index: el.prefix, latex: L[el.prefix] };
    const er = evaluateChain(part.rhs, R, item);
    if (!er.intact) return { side: 'rhs', index: er.prefix, latex: R[er.prefix] };
  }
  return null;
}

function entry(item, part, where, latex, opts = {}) {
  const mk = matchMistake(part, latex, item, opts);
  return {
    partId: part.id, shape: part.shape, ...where,
    latex: String(latex).slice(0, 200),
    matched: !!mk, authored: mk ? mk.index : null, mistakeId: mk?.mistakeId || null,
  };
}

/** Every wrong line / value of a finished answer. Right answers give []. */
export function mistakeReport(item, response) {
  const out = [];
  for (const part of Array.isArray(item?.parts) ? item.parts : []) {
    const pr = response?.parts?.[part.id] || {};
    let sc;
    try { sc = scorePart(item, part, pr); } catch { continue; }
    if (!sc || sc.score >= 0.999 || sc.note === 'empty') continue;
    try {
      if (part.shape === 'step-chain' || part.shape === 'two-sided') {
        const w = firstWrong(item, part, pr);
        if (w) out.push(entry(item, part, { side: w.side, index: w.index }, w.latex, { side: w.side === 'main' ? undefined : w.side }));
      } else if (part.shape === 'expression') {
        const v = unwrapPlaceholders(pr.value || '');
        if (v.trim()) out.push(entry(item, part, {}, v));
      } else if (part.shape === 'slots') {
        for (const slot of part.slots || []) {
          const v = unwrapPlaceholders(pr.values?.[slot.id] || '');
          if (v.trim() && !checkSlot(item, slot, v).ok) out.push(entry(item, part, { slot: slot.id }, v, { slot: slot.id }));
        }
      } else if (part.shape === 'solution-set') {
        const want = (part.answer || []).map((s) => M.evalAt(s, {}));
        const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a));
        (pr.set || []).map(unwrapPlaceholders).filter((s) => s.trim()).forEach((s, index) => {
          const x = M.evalAt(s, {});
          if (!want.some((w) => near(x, w))) out.push(entry(item, part, { index }, s));
        });
      }
    } catch { /* a line the core cannot read is simply not reported */ }
  }
  return out;
}

/** The one mistakeId the route signal carries: the first authored id in the report, else null. */
export function mistakeIdOf(report) {
  return (report || []).find((e) => e.mistakeId)?.mistakeId || null;
}
