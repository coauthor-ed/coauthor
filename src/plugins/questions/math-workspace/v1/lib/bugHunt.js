/**
 * bugHunt.js - "Quill's homework, find the slip" (Q-135b M6, authored only).
 * part: { shape: 'bug-hunt', lines: [latex ...], bad: 1-based line that does not follow,
 *         why?: {en}, mistakeId?, nameOptions?: [{ id, label:{en} }], fix?: latex (the line it should be) }
 * response: { picked: 1-based line | null, named: id | null, fix: latex }
 * Score: with naming and a fix authored, found 0.5 + named 0.2 + fixed 0.3. Missing steps are not asked, so
 * their share goes to the found step (found alone = 1 when neither is authored).
 */
import { M, checkBy } from './mathApi.js';
import { mathOpts } from './chain.js';
import { unwrapPlaceholders } from './latexUtil.js';

export const hasNaming = (part) => Array.isArray(part?.nameOptions) && part.nameOptions.length > 1 && !!part.mistakeId;
export const hasFix = (part) => typeof part?.fix === 'string' && part.fix.trim().length > 0;

export function fixOk(item, part, latex) {
  const v = unwrapPlaceholders(latex || '');
  if (!v.trim() || !hasFix(part)) return false;
  try {
    const r = checkBy('equivalent', v, part.fix, mathOpts(item, [v, part.fix]));
    return !!r.ok;
  } catch { return false; }
}

export function judgeBug(item, part, pr = {}) {
  const found = Number(pr.picked) === Number(part.bad);
  const named = hasNaming(part) ? pr.named === part.mistakeId : null;
  const fixed = hasFix(part) ? fixOk(item, part, pr.fix) : null;
  return { found, named, fixed };
}

export function scoreBug(item, part, pr = {}) {
  if (!pr.picked) return { score: 0, note: 'empty' };
  const j = judgeBug(item, part, pr);
  const wn = j.named === null ? 0 : 0.2;
  const wf = j.fixed === null ? 0 : 0.3;
  const wFound = 1 - wn - wf;
  const score = (j.found ? wFound : 0) + (j.named ? wn : 0) + (j.fixed ? wf : 0);
  return { score: Math.min(1, score), note: score >= 0.999 ? 'ok' : j.found ? 'partial' : 'wrong', ...j };
}

/**
 * How a finished hunt ends (P-108). A wrong first tap ends the hunt (the slip is
 * shown), but it is not a win: 0 stars and `missed`, so no "without any hints"
 * praise and no cheer. A found slip keeps the stars it earned before.
 * -> { stars, missed }
 */
export function huntEnd(found, starsIfFound) {
  return found ? { stars: starsIfFound, missed: false } : { stars: 0, missed: true };
}
