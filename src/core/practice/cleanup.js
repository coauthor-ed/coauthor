/**
 * Practice record cleanup, step 1 (decisions: docs/practice-record-cleanup.md).
 *
 * Removes only what nothing can use any more:
 *   - an unfinished Lamp Trail run (testAttempts, testId practice-run:<planId>)
 *     untouched for STALE_DAYS: its frozen `items` list is the heavy part;
 *   - an unfinished 2-minute check attempt (testId practice:<checkId>, its
 *     practiceTests row criteria.kind 'check') untouched for STALE_DAYS;
 *   - a 2-minute check definition older than STALE_DAYS with no finished
 *     attempt (each check started from a chapter page is a new definition, so
 *     an abandoned one is never reopened from there).
 * Never touched: finished attempts, questionAttempts (spaced repetition and
 * the wrong-ideas record read every answer), calibrationEvents, xpEvents,
 * parent-built practice tests and their attempts, the old auto-plan rows.
 *
 * Sync-safe: an attempt is deleted together with a deletedAttempts tombstone
 * (sync/metaRows.js), a definition through PracticeTestBuilder's tombstone,
 * so neither comes back from another device. Runs at most once a day per
 * profile (meta practice_cleanup_<profileId>), from the home screen only, so
 * never mid-lesson or mid-test. Never throws.
 */
import { attemptTombstone } from '../sync/metaRows.js';

export const STALE_DAYS = 21;
const DAY = 86400e3;
const RUN_PREFIX = 'practice-run:';
const PRACTICE_PREFIX = 'practice:';

const isCheckDef = (d) => d?.criteria?.kind === 'check' && !d.deletedAt;
const lastTouched = (r) => Math.max(0, ...[r.lastUpdated, r.lastAccessedAt, r.completedAt].map((v) => (Number.isFinite(v) ? v : 0)));

/**
 * Pure: what to remove for one profile.
 * @param {{ attempts: object[], defs: object[], now?: number, staleDays?: number }} input
 * @returns {{ attempts: object[], defs: object[] }} testAttempts rows and practiceTests rows
 */
export function staleRecords({ attempts = [], defs = [], now = Date.now(), staleDays = STALE_DAYS }) {
  const cutoff = now - staleDays * DAY;
  const checks = new Map(defs.filter(isCheckDef).map((d) => [`${PRACTICE_PREFIX}${d.practiceTestId}`, d]));
  const finished = new Set(attempts.filter((a) => a.completedAt).map((a) => a.testId));
  const goneAttempts = attempts.filter((a) => {
    if (a.completedAt) return false;
    const id = String(a.testId || '');
    if (!id.startsWith(RUN_PREFIX) && !checks.has(id)) return false;
    const t = lastTouched(a);
    return t > 0 && t < cutoff; // no timestamp at all: age unknown, keep
  });
  const goneDefs = [...checks.entries()]
    .filter(([testId, d]) => !finished.has(testId) && Number.isFinite(d.createdAt) && d.createdAt < cutoff)
    // An unfinished attempt still inside the window keeps its definition.
    .filter(([testId]) => !attempts.some((a) => a.testId === testId && !a.completedAt && !goneAttempts.includes(a)))
    .map(([, d]) => d);
  return { attempts: goneAttempts, defs: goneDefs };
}

/** Today's cleanup for one profile. Returns how many rows went, or 0. */
export async function cleanupPractice(profileId, { now = Date.now(), store, builder } = {}) {
  if (!profileId) return 0;
  try {
    const S = store || (await import('../ProgressStore.js')).ProgressStore;
    const flagKey = `practice_cleanup_${profileId}`;
    const today = new Date(now).toDateString();
    if ((await S.get('meta', flagKey).catch(() => null))?.value === today) return 0;
    const PTB = builder || (await import('../PracticeTestBuilder.js')).PracticeTestBuilder;
    const [attempts, defs] = await Promise.all([
      S.getAllFromIndex('testAttempts', 'by_profile', profileId).catch(() => []),
      S.getAllFromIndex('practiceTests', 'by_profile', profileId).catch(() => []),
    ]);
    const gone = staleRecords({ attempts, defs, now });
    if (gone.attempts.length) {
      // Delete and tombstone together, or sync brings the attempt back (as TestEngine's retake).
      const tx = (await S.getDB()).transaction(['testAttempts', 'meta'], 'readwrite');
      await Promise.all([
        ...gone.attempts.flatMap((a) => [
          tx.objectStore('testAttempts').delete([profileId, a.attemptId]),
          tx.objectStore('meta').put(attemptTombstone(a, now)),
        ]),
        tx.done,
      ]);
      // The resume pointer of an abandoned check (TestEngine active_<pid>_<testId>), if it named one of these.
      for (const a of gone.attempts) {
        const key = `active_${profileId}_${a.testId}`;
        // eslint-disable-next-line no-await-in-loop
        const m = await S.get('meta', key).catch(() => null);
        // eslint-disable-next-line no-await-in-loop
        if (m?.value?.attemptId === a.attemptId) await S.delete('meta', key).catch(() => {});
      }
    }
    for (const d of gone.defs) {
      // eslint-disable-next-line no-await-in-loop
      await PTB.deletePracticeTest(profileId, d.practiceTestId).catch(() => {});
    }
    await S.put('meta', { key: flagKey, value: today });
    return gone.attempts.length + gone.defs.length;
  } catch (e) {
    console.warn('[practice cleanup] skipped:', e);
    return 0;
  }
}
