/**
 * truth.js - the lie detector's maths (Q-135b, maths spec 4.3). Pure; assumes
 * loadMathApi() resolved. A chain is a list of lines that are all meant to
 * have the same answers. At a chosen value of x each line is true, false or
 * cannot be worked out; the first place the verdict changes between two
 * neighbouring lines is where a root crept in or was lost.
 */
import { evalLine, sayLine } from './explain.js';
import { splitRelation, splitAlternatives, unwrapPlaceholders, fmtNum } from './latexUtil.js';

/** One line at a point: { latex, verdict: 'true'|'false'|'none'|'value', say }. */
export function lineAt(latex, point) {
  const s = unwrapPlaceholders(latex || '');
  if (!s.trim()) return null;
  let ev;
  try { ev = evalLine(s, point); } catch { return { latex, verdict: 'none', say: '' }; }
  if (ev.kind === 'expr') return { latex, verdict: 'value', say: Number.isFinite(ev.v) ? fmtNum(ev.v) : '' };
  const verdict = ev.truth === true ? 'true' : ev.truth === false ? 'false' : 'none';
  return { latex, verdict, say: sayLine(ev) };
}

/** True when a line is a relation (an equation or inequality), so it can be true or false. */
export const isRelationLine = (latex) => {
  const s = unwrapPlaceholders(latex || '');
  return !!splitRelation(s) || splitAlternatives(s).length > 1;
};

/** Every line at x. `lines` includes the start line first. */
export function sweep(lines, varName, x, extra = {}) {
  const point = { ...extra, [varName]: x };
  return (lines || []).map((l) => lineAt(l, point));
}

/**
 * A plain sentence about the first neighbouring pair whose verdicts differ
 * (one true, one false). null when the chain agrees at this x.
 * rows: sweep() output; labels: how to say each row ("the question", "line 2").
 */
export function flipNote(rows, labels, varName, x) {
  const at = `${varName} = ${fmtNum(x)}`;
  for (let i = 0; i + 1 < rows.length; i++) {
    const a = rows[i];
    const b = rows[i + 1];
    if (!a || !b) continue;
    const tf = (v) => (v === 'true' ? true : v === 'false' ? false : null);
    const ta = tf(a.verdict);
    const tb = tf(b.verdict);
    if (ta === null || tb === null || ta === tb) continue;
    const la = labels[i];
    const lb = labels[i + 1];
    const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
    return tb
      ? `At ${at}, ${lb} is true but ${la} is false. ${cap(lb)} has an answer that ${la} does not have.`
      : `At ${at}, ${la} is true but ${lb} is false. ${cap(lb)} has lost an answer.`;
  }
  return null;
}

/** Variable to sweep: part.scrubber.var, else the item's first var, else the first letter in the start line. */
export function scrubVar(item, part, guess) {
  const sc = part?.scrubber && typeof part.scrubber === 'object' ? part.scrubber : {};
  return sc.var || item?.vars?.[0] || guess || 'x';
}
