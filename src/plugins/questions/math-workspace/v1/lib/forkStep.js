/**
 * forkStep.js - which step comes next, for the move choices (P-056) and the
 * hints (P-059). Pure.
 *
 * moves[k] are the choices after step k. The student may skip a step or write
 * one of their own, so k follows the last step a valid line matched, not how
 * many lines there are. A step is known by its model line and by the result
 * of its correct move.
 *
 * Every line of a chain is equal to every other, so a match needs the same
 * symbols on each side as well as the same maths: terms and sides may change
 * places, but x+2=5 is not x=5-2.
 */
import { milestoneMatch } from './chain.js';
import { splitRelation, splitAlternatives, unwrapPlaceholders, norm } from './latexUtil.js';

/** The symbols of an expression in any order; spelling of LaTeX does not count. */
function symbols(latex) {
  const s = norm(latex)
    .replace(/\\operatorname\{([a-zA-Z]+)\}/g, '\\$1')
    .replace(/\\exponentialE/g, 'e')
    .replace(/\\imaginaryI/g, 'i')
    .replace(/\\(?:[dt]?frac|mleft|mright|lparen|rparen|cdot|times|div)(?![a-zA-Z])/g, ' ');
  return (s.match(/\\[a-zA-Z]+|[a-zA-Z0-9]/g) || []).sort().join('');
}

function shapeOf(latex) {
  return splitAlternatives(latex).map((piece) => {
    const rel = splitRelation(piece);
    return rel ? [symbols(rel.lhs), symbols(rel.rhs)].sort().join('|') : symbols(piece);
  }).sort().join(' or ');
}

/** Is `line` this step (`target`), allowing for order and spelling? */
export function sameStep(line, target, item) {
  const L = unwrapPlaceholders(line || '');
  const T = unwrapPlaceholders(target || '');
  if (!L || !T) return false;
  if (norm(L) === norm(T)) return true;
  return shapeOf(L) === shapeOf(T) && milestoneMatch(L, { latex: T, form: [] }, item);
}

/**
 * The index into `moves` after these valid lines.
 * - A line that is step j moves on to j + 1 (a repeated step takes the first
 *   one not yet passed).
 * - A line that is the start again goes back to the first choices.
 * - Any other line leaves the step where it was, unless that step names no
 *   line to match: then the line counts as that step.
 *
 * @param {object} o { start, moves, model, base (worked lines shown), lines, item }
 */
export function forkStep({ start = '', moves = [], model = [], base = 0, lines = [], item } = {}) {
  const steps = [];
  for (let k = 0; k < Math.max(moves.length, model.length); k++) {
    const right = Array.isArray(moves[k]) ? moves[k].find((c) => c?.correct === true)?.result : null;
    steps.push([right, model[k]].filter((t) => typeof t === 'string' && t.trim()));
  }
  let at = base;
  for (const line of lines) {
    const hit = (j) => steps[j].some((t) => sameStep(line, t, item));
    let found = -1;
    for (let j = at; j < steps.length && found < 0; j++) if (hit(j)) found = j;
    for (let j = Math.min(at, steps.length) - 1; j >= base && found < 0; j--) if (hit(j)) found = j;
    if (found >= 0) at = found + 1;
    else if (sameStep(line, start, item)) at = base;
    else if (!steps[at]?.length) at++;
  }
  return at;
}

/**
 * The step a chain is at: the choices and the hints both follow it.
 *
 * @param {object} ctl { start, given, validLines() }
 * @param {object} o { moves, model, item } (that side's)
 */
export function chainStep(ctl, { moves, model, item } = {}) {
  return forkStep({
    start: ctl.start,
    moves: Array.isArray(moves) ? moves : [],
    model: Array.isArray(model) ? model : [],
    base: ctl.given.length, lines: ctl.validLines(), item,
  });
}

/** The hint authored for step k of a side (no side means the left). */
export function hintAt(hints, k, side = 'main') {
  if (!Array.isArray(hints)) return undefined;
  return hints.find((h) => (h?.step ?? 0) === k && (h?.side ? h.side === side : side !== 'rhs'));
}
