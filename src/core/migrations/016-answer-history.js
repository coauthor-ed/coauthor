/**
 * P-143 (docs/practice-record-cleanup.md step 2): two stores that hold the
 * folded form of old questionAttempts rows, so the raw rows below the
 * watermark can go (core/practice/compact.js). Both are per profile and
 * synced (sync/mergeRules.js); row shapes live in core/practice/history.js.
 *
 *   answerSummaries  [profileId, questionKey]  by_profile
 *     one row per question: the left fold of its rows before `before`.
 *   answerDays       [profileId, day]          by_profile
 *     one row per folded local day: counts, run facts, sources.
 *
 * Pure schema setup: creates two new stores, touches no existing one.
 */
export const ANSWER_HISTORY_STORES = ['answerSummaries', 'answerDays'];

export function migration016(db) {
  if (!db.objectStoreNames?.contains?.('answerSummaries')) {
    const s = db.createObjectStore('answerSummaries', { keyPath: ['profileId', 'questionKey'] });
    s.createIndex('by_profile', 'profileId');
  }
  if (!db.objectStoreNames?.contains?.('answerDays')) {
    const d = db.createObjectStore('answerDays', { keyPath: ['profileId', 'day'] });
    d.createIndex('by_profile', 'profileId');
  }
}
