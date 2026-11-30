/**
 * Answer history after compaction (P-143, docs/practice-record-cleanup.md
 * step 2). Old questionAttempts rows are folded into two stores (migration
 * 016) by core/practice/compact.js; every reader of the answer history gets
 * raw rows + folds through loadAnswerHistory(), and the sync code uses the
 * pure helpers below. This file is the contract: row shapes and exports are
 * frozen (builder B and the readers import them).
 *
 *   answerSummaries [profileId, questionKey]: left fold, in time order
 *   (at, then attemptKey), of the question's rows with day < before.
 *     { profileId, questionKey, before: 'YYYY-MM-DD', n,  n = raw rows folded
 *       bundleId, chapterId,                 last seen (time order)
 *       box: 1..5, seen, lastCorrect,        Leitner/lamps seed (counted first tries)
 *       lastTryAt: ms,                       last counted first try (Leitner lastDate)
 *       lastAt: ms,                          newest at/answeredAt of any folded row
 *       missDay, learnedDay,                 'YYYY-MM-DD'|null (learned-it badge)
 *       practiceRight,                       practice rows right, any try
 *       tailPlans: [planId],                 plans with a counted first try in [before-8, before)
 *       pft: [[ms, 0|1]],                    practice first tries (measure.armAccuracy)
 *       pch: [[chapterId, bundleId]] }       practice chapters (Lamp Trail chapter list)
 *
 *   answerDays [profileId, day]: one row per folded local day.
 *     { profileId, day, n, right, firstTries, firstTryRight,
 *       runs: { [runId]: [bestCombo, allLit 0|1, brightAgain 0|1] },
 *       sources: { [sourceId]: [bundleId, ...sorted] } }
 *     A run's facts sit on ONE day row (over all its visible rows at fold
 *     time); a reader uses the fact when present, else the run's raw rows.
 *
 *   meta answers_before_<profileId> { value: 'YYYY-MM-DD' }: the watermark.
 *
 * Covered: a raw row with day < its OWN question's summary.before is already
 * inside a fold (resurrected by a backup import or an old device): readers
 * drop it, compaction deletes it unfolded. The watermark alone never covers
 * a row (D14 b): a question with no summary was never folded, so its rows
 * stay visible and the next compaction folds them. Rows with no questionKey
 * are never folded, never covered. A summary whose before is later than
 * sync/metaRows.latestBound(now) (local today-60: written under a clock set
 * ahead, D16) covers NOTHING; compaction repairs its before down to W.
 *
 * Does not import derive.js (derive imports this file): own localDay.
 */
import { latestBound } from '../sync/metaRows.js';

export const ANSWER_STORES = ['answerSummaries', 'answerDays'];

export const SUMMARY_FIELDS = [
  'profileId', 'questionKey', 'before', 'n', 'bundleId', 'chapterId',
  'box', 'seen', 'lastCorrect', 'lastTryAt', 'lastAt', 'missDay', 'learnedDay',
  'practiceRight', 'tailPlans', 'pft', 'pch',
];

export const DAY_FIELDS = ['profileId', 'day', 'n', 'right', 'firstTries', 'firstTryRight', 'runs', 'sources'];

/** meta key of a profile's watermark (synced). */
export const watermarkKey = (profileId) => `answers_before_${profileId}`;

const p2 = (n) => String(n).padStart(2, '0');
function localDay(t) {
  if (t == null || t === '') return null;
  const d = t instanceof Date ? t : new Date(t);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

/** questionAttempts row -> its local day (same rule as derive.attemptDay). */
export const answerDay = (row) => row?.dayLocal || localDay(row?.at);

const asMap = (seeds) => {
  if (seeds instanceof Map) return seeds;
  return new Map((seeds || []).filter((s) => s && s.questionKey).map((s) => [s.questionKey, s]));
};

/** Coverage with a precomputed bound limit (latestBound(now)). */
function coveredBy(row, m, lim) {
  if (!row || !row.questionKey) return false;
  const day = answerDay(row);
  if (!day) return false;
  const bound = m.get(row.questionKey)?.before;
  return typeof bound === 'string' && !!bound && bound <= lim && day < bound;
}

/**
 * True when the row is already inside a fold. seeds: Map qk -> summary, or an
 * array of summaries. The third argument (watermark) is accepted for old
 * callers and ignored: coverage is the row's own summary only (D14 b). A
 * summary with before > latestBound(now) covers nothing (D16).
 */
// eslint-disable-next-line no-unused-vars
export function isCovered(row, seeds, _before = null, now = Date.now()) {
  return coveredBy(row, asMap(seeds), latestBound(now));
}

/** Raw rows not covered by their own summary (order kept; watermark ignored). */
// eslint-disable-next-line no-unused-vars
export function splitHistory(rows, seeds, _before = null, now = Date.now()) {
  const m = asMap(seeds), lim = latestBound(now);
  return (rows || []).filter((r) => r && !coveredBy(r, m, lim));
}

/**
 * One profile's answer history: { attempts (raw, uncovered), seeds: Map qk ->
 * summary, days: answerDays rows sorted by day, before: watermark|null }.
 * A store missing (old DB) or failing reads as empty. Never throws.
 */
export async function loadAnswerHistory(profileId, store) {
  const empty = { attempts: [], seeds: new Map(), days: [], before: null };
  if (!profileId) return empty;
  try {
    const S = store || (await import('../ProgressStore.js')).ProgressStore;
    const [rows, sums, days, wm] = await Promise.all([
      S.getAllFromIndex('questionAttempts', 'by_profile', profileId).catch(() => []),
      S.getAllFromIndex('answerSummaries', 'by_profile', profileId).catch(() => []),
      S.getAllFromIndex('answerDays', 'by_profile', profileId).catch(() => []),
      S.get('meta', watermarkKey(profileId)).catch(() => null),
    ]);
    const seeds = asMap(sums);
    const before = typeof wm?.value === 'string' ? wm.value : null;
    return {
      attempts: splitHistory(rows, seeds, before),
      seeds,
      days: (days || []).filter((d) => d && d.day).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)),
      before,
    };
  } catch (e) {
    console.warn('[answer history] read failed:', e);
    return empty;
  }
}
