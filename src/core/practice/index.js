/** Read helpers + one-call entry for auto practice. */
import { completedCoverage } from './eligibility.js';
import { buildPool, applyBankFirst } from './pool.js';
import { buildPracticePlan, buildSurprisePlan } from './plan.js';
import { localDateString } from './leitner.js';
import { loadAnswerHistory } from './history.js';

export { completedCoverage, isEligible, lessonKey, bankPurpose, isPracticeBank, dropBankedLessonQuestions, bankFirstOf } from './eligibility.js';
export { leitnerState, dueScore, rank, localDateString, INTERVALS } from './leitner.js';
export { buildPracticePlan, buildSurprisePlan, SURPRISE_MAX, toPracticeTestDefinition, planId, isAutoPlanId, weekStart } from './plan.js';
export { buildPool, loadBankPool, loadLessonPool, applyBankFirst } from './pool.js';

/** Completed + in-progress lessonProgress rows for a profile (public store API). */
export async function listLessonProgress(profileId, store) {
  const S = store || (await import('../ProgressStore.js')).ProgressStore;
  return S.getAllFromIndex('lessonProgress', 'by_profile', profileId);
}

/** Generate today's plan for a profile from the live stores. */
export async function generatePlan({ kind, profileId, minutes, dateLocal, store, deps }) {
  const S = store || (await import('../ProgressStore.js')).ProgressStore;
  const rows = await listLessonProgress(profileId, S);
  const coverage = completedCoverage(rows);
  // P-142: a course's bank replaces the lesson questions of the lessons it covers
  // (manifest practice.bankFirst, default true); only the auto plan does this.
  const [pool, hist, events] = await Promise.all([
    buildPool(rows.filter((r) => r.completed), deps).then((p) => applyBankFirst(p, coverage, rows, deps)),
    loadAnswerHistory(profileId, S),
    S.getAllFromIndex('calibrationEvents', 'by_profile', profileId).catch(() => []),
  ]);
  // due surprise cards (core/metacog/surprise.js) rise to high priority; the
  // misconception record (misconceptions.js, P-086) lifts one item per held /
  // testing idea a day; due Level-3 skills (skillMastery.js) lift one matching
  // standalone item per skill to confirm Level 4 independent mastery.
  const [{ surpriseKeys }, { record, practiceLifts }, { skillProjection, skillPracticeLifts }] = await Promise.all([
    import('../metacog/surprise.js'),
    import('../metacog/misconceptions.js'),
    import('../metacog/skillMastery.js'),
  ]);
  const day = dateLocal || localDateString();
  const now = new Date();
  const skillLifts = skillPracticeLifts(skillProjection(events, hist.attempts), { now });
  return buildPracticePlan({
    kind, profileId, dateLocal: day, pool, attempts: hist.attempts, seeds: hist.seeds, coverage, minutes,
    surpriseKeys: surpriseKeys(events),
    ideaLifts: practiceLifts(record(events), now, { dateLocal: day }),
    skillLifts,
  });
}

/**
 * C2: the surprise run for a profile from the live stores: the due surprise
 * cards only (at most 5), `first` (a cardId, the card tapped in the jar) first.
 */
export async function generateSurprisePlan({ profileId, dateLocal, first, now = new Date(), store, deps }) {
  const S = store || (await import('../ProgressStore.js')).ProgressStore;
  const rows = await listLessonProgress(profileId, S);
  const [pool, events, { jar }] = await Promise.all([
    buildPool(rows.filter((r) => r.completed), deps),
    S.getAllFromIndex('calibrationEvents', 'by_profile', profileId).catch(() => []),
    import('../metacog/surprise.js'),
  ]);
  return buildSurprisePlan({ dateLocal: dateLocal || localDateString(), pool, due: jar(events, now).due, first });
}
