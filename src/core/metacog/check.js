/**
 * check.js - the 2-minute chapter check (C1, architect-c1-c2-check-and-surprise
 * section 4). Pure: no I/O, no DOM, no crypto. Seeded with PRNG, so the same
 * seed and pool always give the same 5.
 *
 *   pickCheck(pool, { chapterId, bundleId, seed, recent, pinned, supports })
 *       5 pool entries (2 easy, 2 medium, 1 hard), or fewer = hide the button.
 *   checkSummary(items)  [{ correct, confidence }] -> headline numbers + 4 kinds.
 *   compareChecks(prev, now)  two summaries -> the "Last time" numbers.
 *
 * "Sure" is stone or boulder (confidence >= 2), the surprise jar's rule
 * (stakes.js isConfidentMiss). The I/O around this lives in checkRun.js.
 */
import { PRNG } from '../PRNG.js';

/** Owner decision 27 Nov: a check question takes at most 60 s (spec said 40). */
export const MAX_ITEM_SEC = 60;
export const CHECK_SIZE = 5;
/** The mix, in the order the questions are asked. */
export const CHECK_MIX = ['easy', 'easy', 'medium', 'medium', 'hard'];
/** Only this type may leave estimatedTimeSec out. */
export const UNTIMED_OK = 'mcq-single@2';

const LEVEL = { easy: 0, medium: 1, hard: 2 };
const levelOf = (d) => (d in LEVEL ? LEVEL[d] : 1); // no difficulty reads as medium

const isOlympiad = (e) => e.difficulty === 'olympiad' || e.practice === 'olympiad'
  || (Array.isArray(e.tags) && e.tags.includes('olympiad'));
const isDraft = (e) => e.status === 'ai-draft' || e.authoring?.status === 'ai-draft';

/** True when an entry's time fits a check: <= MAX_ITEM_SEC, or missing for mcq-single@2. */
export function quickTime(e, maxSec = MAX_ITEM_SEC) {
  const t = e?.estimatedTimeSec;
  if (t == null) return e?.type === UNTIMED_OK;
  return Number.isFinite(t) && t > 0 && t <= maxSec;
}

/**
 * The pool entries a check may use: this chapter (and bundle, when given),
 * a type whose plugin asks "How sure?" (supports(type)), quick, not olympiad,
 * not ai-draft, not a non-exam-prep bank. De-duplicated by questionKey.
 * supports defaults to mcq-single@2 only; the app passes the real test
 * (stakes.js supportsStake on the loaded plugin class).
 */
export function usableForCheck(pool, { chapterId, bundleId, supports, maxSec = MAX_ITEM_SEC } = {}) {
  const can = typeof supports === 'function' ? supports : (t) => t === UNTIMED_OK;
  const seen = new Set();
  const out = [];
  for (const e of pool || []) {
    if (!e || !e.ref || !e.type) continue;
    if (chapterId && e.chapterId !== chapterId) continue;
    if (bundleId && e.bundleId !== bundleId) continue;
    if (e.purpose && e.purpose !== 'exam-prep') continue;
    if (isOlympiad(e) || isDraft(e)) continue;
    if (!quickTime(e, maxSec) || !can(e.type)) continue;
    const key = e.questionKey || `${e.bundleId ?? null}::${e.ref}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(e);
  }
  return out;
}

const keyOf = (e) => e.questionKey || `${e.bundleId ?? null}::${e.ref}`;

/**
 * Picks the 5. pinned (module chapterCheck.questions, exactly 5 refs) wins
 * and keeps its order; a pinned ref the pool lacks becomes a bare entry.
 * Otherwise, slot by slot (CHECK_MIX), the best remaining entry by:
 *   1. not in `recent` (questionKeys of the last 2 checks of this chapter)
 *   2. nearest difficulty to the slot
 *   3. a topic not used yet
 *   4. seeded shuffle order
 * Returns fewer than 5 when the chapter has fewer usable entries.
 */
export function pickCheck(pool, { chapterId, bundleId, seed = 1, recent = [], pinned, supports, maxSec } = {}) {
  if (Array.isArray(pinned) && pinned.length === CHECK_SIZE) {
    return pinned.map((ref) => {
      const hit = (pool || []).find((e) => e && e.ref === ref && (!bundleId || e.bundleId === bundleId));
      return hit ? { ...hit, pinned: true }
        : { ref, bundleId: bundleId ?? null, questionKey: `${bundleId ?? null}::${ref}`, chapterId: chapterId ?? null, pinned: true };
    });
  }
  const usable = usableForCheck(pool, { chapterId, bundleId, supports, maxSec });
  if (usable.length < CHECK_SIZE) return usable.slice();
  const order = new PRNG(seed >>> 0).shuffle(usable.slice());
  const rank = new Map(order.map((e, i) => [keyOf(e), i]));
  const old = new Set(recent || []);
  const picked = [];
  const topics = new Set();
  for (const slot of CHECK_MIX) {
    const want = LEVEL[slot];
    let best = null;
    let bestScore = null;
    for (const e of order) {
      if (picked.includes(e)) continue;
      const score = [old.has(keyOf(e)) ? 1 : 0, Math.abs(levelOf(e.difficulty) - want), spreadKey(e) && topics.has(spreadKey(e)) ? 1 : 0, rank.get(keyOf(e))];
      if (!bestScore || lexLess(score, bestScore)) { best = e; bestScore = score; }
    }
    picked.push(best);
    if (spreadKey(best)) topics.add(spreadKey(best));
  }
  // Asked easy first, then medium, then hard (stable within a level).
  return picked.map((e, i) => ({ e, i })).sort((a, b) => levelOf(a.e.difficulty) - levelOf(b.e.difficulty) || a.i - b.i).map((x) => x.e);
}

// Spread across topics; lesson questions carry no topicId, so their lesson
// stands in for one.
function spreadKey(e) {
  return e?.topicId || e?.lessonId || e?.afterLesson || null;
}

function lexLess(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

/** The four kinds, in the order the result screen explains them. */
export const KINDS = ['sure-right', 'sure-wrong', 'guess-right', 'guess-wrong'];

/** One question's kind. correct: boolean (or a result with isCorrect / score). */
export function kindOf(item) {
  const sure = Number(item?.confidence) >= 2;
  const right = isRight(item);
  return sure ? (right ? 'sure-right' : 'sure-wrong') : (right ? 'guess-right' : 'guess-wrong');
}

function isRight(item) {
  if (!item) return false;
  if (typeof item.correct === 'boolean') return item.correct;
  if (typeof item.isCorrect === 'boolean') return item.isCorrect;
  return typeof item.score === 'number' && item.score >= 1;
}

/**
 * [{ correct, confidence }] -> { total, right, sure, sureRight, sureWrong,
 * guessRight, guessWrong, kinds: [kind per item], counts: { kind: n } }.
 * No confidence (the chip was skipped) counts as a guess.
 */
export function checkSummary(items) {
  const list = Array.isArray(items) ? items : [];
  const kinds = list.map(kindOf);
  const counts = Object.fromEntries(KINDS.map((k) => [k, kinds.filter((x) => x === k).length]));
  return {
    total: list.length,
    right: counts['sure-right'] + counts['guess-right'],
    sure: counts['sure-right'] + counts['sure-wrong'],
    sureRight: counts['sure-right'],
    sureWrong: counts['sure-wrong'],
    guessRight: counts['guess-right'],
    guessWrong: counts['guess-wrong'],
    kinds,
    counts,
  };
}

/**
 * The "Last time" line's numbers, or null without a previous check.
 * { prev: { sure, sureRight, right, total }, now: {...}, better: bool }
 * better: today's sure answers were right more often (never a scold when not).
 */
export function compareChecks(prev, now) {
  if (!prev || !now) return null;
  const pick = (s) => ({ sure: s.sure || 0, sureRight: s.sureRight || 0, right: s.right || 0, total: s.total || 0 });
  const a = pick(prev);
  const b = pick(now);
  return { prev: a, now: b, better: b.sureRight > a.sureRight || (b.sureRight === a.sureRight && b.right > a.right) };
}
