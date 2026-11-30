/**
 * The Lamp Trail's records (Q-94): read one profile's rows into the shape
 * derive.js works on, and write the rows a practice run produces. Writes use
 * deterministic keys and nothing here deletes a row; the one row rewritten is
 * a run's own testAttempts row (run-<runId>), which recordRunProgress()
 * overwrites after each check and recordRunComplete() overwrites once at the
 * end. No store, index or keyPath is new (no migration):
 *
 *   questionAttempts  one row per check: attemptKey p:<device>:<run>:<slot>:<try>,
 *                     source 'practice', sourceId practice:<planId>, plus
 *                     runId, planId, slot, try, firstTry, dayLocal, deviceId.
 *   testAttempts      one row per run (completedAt null until it is finished,
 *                     and only finished rows count): attemptId run-<runId>,
 *                     testId practice-run:<planId> (NOT practice:<planId>:
 *                     TestEngine deletes earlier completed attempts of its own
 *                     testId on a retake, and a run record must never be lost).
 *                     While unfinished it also carries `items`, the run's
 *                     frozen question list (Q-104 D55: resume anywhere).
 *                     Carries title/totalScore/maxScore for the parent views,
 *                     and lastUpdated, never lastAccessedAt (that marks a
 *                     paused test on the home rail).
 *   xpEvents          one award per plan via GamificationService.awardPractice
 *                     (sourceKey practice:<profileId>:<planId>), so a second
 *                     walk the same day, or on another device, pays nothing.
 *   meta              practice_ui_<profileId>: badges already shown and story
 *                     scenes already seen (per device UI state, not a record).
 */
import { ProgressStore } from '../ProgressStore.js';
import { DeviceIdentity } from '../DeviceIdentity.js';
import { localDay, practiceAttemptKey, toRun, resumablePracticeTest } from './derive.js';
import { loadAnswerHistory } from './history.js';

const RUN_TEST_PREFIX = 'practice-run:';

let _device = null;
export async function deviceId() {
  if (_device) return _device;
  try { _device = await DeviceIdentity.getDeviceId(); } catch { _device = null; }
  if (!_device) _device = `dev-${Math.floor(Math.random() * 1e9).toString(36)}`;
  return _device;
}

export const newRunId = (dev) => `${dev}-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;

// toRun (testAttempts row -> run row) lives in derive.js: pure, node-testable.

/**
 * Everything derive.js needs for one profile. attempts are the raw rows not
 * yet folded (time order); seeds (Map questionKey -> answerSummaries row) and
 * days (answerDays rows) hold the folded older history (P-143,
 * core/practice/history.js). derive.js reads both when present.
 */
export async function loadRecords(profileId) {
  const [hist, tests, xp, lessons] = await Promise.all([
    loadAnswerHistory(profileId, ProgressStore),
    ProgressStore.getAllFromIndex('testAttempts', 'by_profile', profileId).catch(() => []),
    ProgressStore.getAllFromIndex('xpEvents', 'by_profile', profileId).catch(() => []),
    ProgressStore.getAllFromIndex('lessonProgress', 'by_profile', profileId).catch(() => []),
  ]);
  const attempts = [...hist.attempts].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  return {
    attempts,
    seeds: hist.seeds,
    days: hist.days,
    runs: tests.map(toRun).filter(Boolean),
    xp,
    lessonDays: lessons.filter((l) => l.completed && l.completedAt).map((l) => localDay(l.completedAt)).filter(Boolean),
  };
}

/** One check of one question in a run. Returns the stored row. */
export async function recordCheck(profileId, { dev, runId, planId, slot, tryNo, item, correct, score, now = new Date() }) {
  const row = {
    profileId,
    attemptKey: practiceAttemptKey({ deviceId: dev, runId, slot, tryNo }),
    questionKey: item.questionKey || `${item.bundleId}::${item.ref}`,
    bundleId: item.bundleId ?? null,
    questionRef: item.ref ?? null,
    questionId: item.id ?? item.questionId ?? null,
    chapterId: item.chapterId ?? null,
    topicId: item.topicId ?? null,
    source: 'practice',
    sourceId: `practice:${planId}`,
    runId, planId, slot,
    try: tryNo,
    firstTry: tryNo === 1,
    correct: !!correct,
    score: typeof score === 'number' ? score : (correct ? 1 : 0),
    maxScore: 1,
    dayLocal: localDay(now),
    deviceId: dev,
    at: now.toISOString(),
  };
  const saved = await ProgressStore.recordQuestionAttempt(row);
  // a first try may crack (or keep) a due surprise card; never blocks the answer
  if (tryNo === 1) import('../metacog/thinkingLog.js').then((m) => m.logPracticeReask(profileId, row.questionKey, !!correct)).catch(() => {});
  return saved;
}

/**
 * A run in progress (Q-94 fixes2): written after each check, so a walk that
 * is left half way still leaves a record. Same key as the finished row
 * (run-<runId>), completedAt null; recordRunComplete() later puts the
 * finished row over it. Never lastAccessedAt (the home rail would show it as
 * a paused test) and nothing counts it until completedAt is set.
 */
export async function recordRunProgress(profileId, { dev, runId, planId, kind, total, answered, firstTryRight, secondRight, startedAt, title, items, now = new Date() }) {
  const t = now.getTime();
  const row = {
    profileId,
    attemptId: `run-${runId}`,
    testId: `${RUN_TEST_PREFIX}${planId}`,
    source: 'practice-run',
    planId, kind, runId,
    deviceId: dev,
    title,
    startedAt,
    completedAt: null,
    lastUpdated: t,
    dayLocal: localDay(now),
    total, answered, firstTryRight, secondRight,
    totalScore: firstTryRight,
    maxScore: total,
  };
  // The run's own question list, frozen (Q-104 D55): the plan is rebuilt from
  // the records, which change as the learner answers, so a walk resumed
  // later or on another device asks exactly these questions again.
  if (Array.isArray(items)) row.items = items.map(runItem);
  await ProgressStore.put('testAttempts', row);
  return row;
}

const ITEM_FIELDS = ['questionKey', 'bundleId', 'ref', 'id', 'questionId', 'chapterId', 'topicId', 'type', 'tier', 'source', 'lessonId', 'difficulty', 'estimatedTimeSec'];
/** One plan item as the run row keeps it: what loading and recording it needs. */
export function runItem(item) {
  const out = {};
  ITEM_FIELDS.forEach((k) => { if (item?.[k] !== undefined) out[k] = item[k]; });
  return out;
}

/**
 * The old practice path's paused test for one of `planIds`, if TestEngine
 * can still resume it (derive.js resumablePracticeTest). Reads only.
 */
export async function pausedPracticeTest(profileId, planIds) {
  const ids = planIds.filter(Boolean);
  if (!ids.length) return null;
  const testIds = ids.map((p) => `practice:${p}`);
  const [rows, pointers, defs] = await Promise.all([
    Promise.all(testIds.map((t) => ProgressStore.getAllFromIndex('testAttempts', 'by_profile_test', [profileId, t]).catch(() => []))),
    Promise.all(testIds.map((t) => ProgressStore.get('meta', `active_${profileId}_${t}`).catch(() => null))),
    Promise.all(ids.map((p) => ProgressStore.get('practiceTests', [profileId, p]).catch(() => null))),
  ]);
  const active = new Map();
  pointers.forEach((m, i) => { if (m?.value?.attemptId) active.set(testIds[i], m.value.attemptId); });
  const have = new Set(ids.filter((_, i) => !!defs[i]));
  return resumablePracticeTest({ rows: rows.flat(), active, defs: have, planIds: ids });
}

/** The finished run. Written once, at the end. */
export async function recordRunComplete(profileId, { dev, runId, planId, kind, total, firstTryRight, secondRight, startedAt, title, now = new Date() }) {
  const t = now.getTime();
  const row = {
    profileId,
    attemptId: `run-${runId}`,
    testId: `${RUN_TEST_PREFIX}${planId}`,
    source: 'practice-run',
    planId, kind, runId,
    deviceId: dev,
    title,
    startedAt,
    completedAt: t,
    lastUpdated: t,
    dayLocal: localDay(now),
    total, firstTryRight, secondRight,
    totalScore: firstTryRight,
    maxScore: total,
  };
  await ProgressStore.put('testAttempts', row);
  return row;
}

/* ---- per-device UI state ---- */

const uiKey = (pid) => `practice_ui_${pid}`;
export async function loadUiState(profileId) {
  const r = await ProgressStore.get('meta', uiKey(profileId)).catch(() => null);
  const v = r?.value || {};
  return { seenBadges: new Set(v.seenBadges || []), tales: new Set(v.tales || []) };
}
export async function saveUiState(profileId, ui) {
  await ProgressStore.put('meta', { key: uiKey(profileId), value: { seenBadges: [...ui.seenBadges], tales: [...ui.tales] } });
}
