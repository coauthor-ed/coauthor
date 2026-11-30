/**
 * Everything the Lamp Trail shows (Q-94) as pure functions of the learner's
 * records. Nothing here is stored: streak, tea flasks, XP total, level, lamps,
 * badges and the place on the trail are all recomputed from the rows, so two
 * devices merge by a plain union of rows (mergeRecords) and there is nothing
 * else to reconcile. No DOM, no storage, no clock (pass `now`): node-testable.
 *
 * Records (one profile):
 *   attempts  questionAttempts rows. A practice row carries runId, planId,
 *             slot, try (1|2), dayLocal; a legacy row (lessons, old tests) has
 *             no `try` and counts as a first try unless firstTry === false.
 *   runs      practice run records: { attemptId, planId, kind, runId,
 *             completedAt, dayLocal, firstTryRight, total } (testAttempts rows
 *             whose testId is practice:auto-*, from the new run or the old
 *             TestEngine path).
 *   xp        xpEvents rows { points, sourceKey, timestamp | at, dayLocal? }.
 *   lessonDays local YYYY-MM-DD days a lesson was finished.
 *   seeds     (optional, P-143) Map questionKey -> answerSummaries row: the
 *             fold of the question's compacted older rows (history.js).
 *   days      (optional, P-143) answerDays rows: one per folded day, with
 *             per-run facts. Absent seeds/days = attempts are the whole history.
 *
 * A day is always the LOCAL calendar day (getFullYear/getMonth/getDate),
 * never toISOString's UTC date.
 */

import { countedFirstTries } from './leitner.js';

const seedsOf = (rec) => (rec?.seeds instanceof Map ? rec.seeds : new Map());
/** runId -> [bestCombo, allLit 0|1, brightAgain 0|1] from the folded days (P-143). */
function runFactsOf(rec) {
  const m = new Map();
  for (const d of rec?.days || []) for (const [id, f] of Object.entries(d?.runs || {})) if (Array.isArray(f)) m.set(id, f);
  return m;
}

export { countedFirstTries };

const p2 = (n) => String(n).padStart(2, '0');

/** Local YYYY-MM-DD for a Date, a millisecond time or an ISO string. */
export function localDay(t) {
  if (t == null || t === '') return null;
  const d = t instanceof Date ? t : new Date(t);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}
export const keyToDate = (k) => { const [y, m, d] = String(k).split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (k, n) => { const d = keyToDate(k); d.setDate(d.getDate() + n); return localDay(d); };
export const daysApart = (a, b) => Math.round((keyToDate(b) - keyToDate(a)) / 864e5);

/** questionAttempts row -> its local day. */
export const attemptDay = (a) => a?.dayLocal || localDay(a?.at);
/** xpEvents row -> its local day. */
export const xpDay = (x) => x?.dayLocal || localDay(x?.timestamp ?? x?.at);

/** A first try: practice rows say so; legacy rows (no `try`) count unless firstTry === false. */
export function isFirstTry(a) {
  if (!a) return false;
  if (a.try != null) return Number(a.try) === 1;
  return a.firstTry !== false;
}

/* ------------------------------------------------------------------ keys */

export const attemptKeyOf = (r) => `${r.profileId}|${r.attemptKey}`;
export const runKeyOf = (r) => `${r.profileId}|${r.attemptId}`;
export const xpKeyOf = (r) => `${r.profileId}|${r.sourceKey || `${r.reason}:${r.timestamp ?? r.at}`}`;

/** Attempt key of one practice check. Deterministic, so a replay is idempotent. */
export const practiceAttemptKey = ({ deviceId, runId, slot, tryNo }) => `p:${deviceId}:${runId}:${slot}:${tryNo}`;
/** XP source key: once per plan (a day, or a week), whichever device finishes first. */
export const practiceXpKey = (profileId, planId) => `practice:${profileId}:${planId}`;

/** JSON with sorted object keys, for stable comparisons (undefined dropped, as JSON does). */
export function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? 'null' : canonical(x))).join(',')}]`;
  return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
}

/** Time of an xpEvents row in ms (timestamp, else the ISO `at`), or Infinity. */
export const xpTime = (x) => {
  const t = x?.timestamp ?? (x?.at ? Date.parse(x.at) : NaN);
  return Number.isFinite(t) ? t : Infinity;
};

/**
 * Which of two rows with the same key survives a merge. Must not depend on
 * argument order (Q-104): an XP award keeps the EARLIEST row (the device that
 * paid first; its day feeds the streak), then the fewest points; anything
 * else, and any remaining tie, keeps the row whose canonical JSON sorts last.
 * The autoincrement xpEvents `id` is device-local and never compared.
 */
export function pickRow(kind, a, b) {
  if (kind === 'xp') {
    const ta = xpTime(a), tb = xpTime(b);
    if (ta !== tb) return ta < tb ? a : b;
    const pa = Number(a.points) || 0, pb = Number(b.points) || 0;
    if (pa !== pb) return pa < pb ? a : b;
    const { id: _ia, ...ra } = a; const { id: _ib, ...rb } = b;
    return canonical(ra) >= canonical(rb) ? a : b;
  }
  return canonical(a) >= canonical(b) ? a : b;
}

/**
 * Union of two record sets by key. Order-free and repeat-safe:
 * merge(a, b) has the same rows as merge(b, a), and merge(a, a) equals a.
 * A key on both sides with different rows keeps pickRow()'s winner.
 */
export function mergeRecords(a = {}, b = {}) {
  const out = {};
  const kinds = [['attempts', attemptKeyOf], ['runs', runKeyOf], ['xp', xpKeyOf]];
  for (const [kind, keyOf] of kinds) {
    const seen = new Map();
    for (const r of [...(a[kind] || []), ...(b[kind] || [])]) {
      const k = keyOf(r);
      seen.set(k, seen.has(k) ? pickRow(kind, seen.get(k), r) : r);
    }
    out[kind] = [...seen.entries()].sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)).map((e) => e[1]);
  }
  out.lessonDays = [...new Set([...(a.lessonDays || []), ...(b.lessonDays || [])])].sort();
  return out;
}

/* ---------------------------------------------------------- run records */

const RUN_TEST_PREFIX = 'practice-run:';
const OLD_TEST_PREFIX = 'practice:auto-';

/**
 * testAttempts row -> a run row (new run records and old TestEngine practice),
 * or null for any other test. Pure, so the sync merge tests can rebuild the
 * records from a merged snapshot (records.js loadRecords uses it too).
 */
export function toRun(row) {
  const id = String(row?.testId || '');
  if (id.startsWith(RUN_TEST_PREFIX)) return row;
  if (!id.startsWith(OLD_TEST_PREFIX)) return null;
  const planId = id.slice('practice:'.length);
  return {
    profileId: row.profileId, attemptId: row.attemptId, planId,
    kind: isWeeklyPlan(planId) ? 'weekly' : 'daily',
    runId: null, // no per-check rows; counts for the trail and "done today" only
    completedAt: row.completedAt || null,
    dayLocal: row.completedAt ? localDay(row.completedAt) : null,
    firstTryRight: null, total: null, legacy: true,
  };
}

/* -------------------------------------------------------------- streak */

/**
 * Local days with any activity: a checked answer, a finished practice run
 * (even one that scored 0 or skipped every question), an XP award, a
 * finished lesson.
 */
export function activityDays(rec) {
  const s = new Set();
  (rec.attempts || []).forEach((a) => { const d = attemptDay(a); if (d) s.add(d); });
  (rec.runs || []).forEach((r) => { if (!r?.completedAt) return; const d = r.dayLocal || localDay(r.completedAt); if (d) s.add(d); });
  (rec.xp || []).forEach((x) => { const d = xpDay(x); if (d) s.add(d); });
  (rec.lessonDays || []).forEach((d) => { if (d) s.add(d); });
  (rec.days || []).forEach((d) => { if (d?.day) s.add(d.day); });
  return s;
}

export const FLASK_EVERY = 5; // one tea flask for every 5 practice days
export const FLASK_MAX = 2;

/**
 * The day chain. A missed day uses a tea flask when one is ready; with none,
 * the count starts again. A flask day keeps the chain but does not add to it.
 * Today never counts as missed. `keepUntil` is the last day the chain survives
 * with no more activity (for a cached readStreak()).
 */
export function streak(rec, now) {
  const days = activityDays(rec);
  const sorted = [...days].filter((d) => d <= now).sort();
  const state = {};
  let cur = 0, longest = 0, flasks = 0, done = 0, flasksUsed = 0, flasksEarned = 0;
  if (sorted.length) {
    for (let d = sorted[0]; d <= now; d = addDays(d, 1)) {
      if (days.has(d)) {
        cur++; done++; state[d] = 'done';
        if (done % FLASK_EVERY === 0 && flasks < FLASK_MAX) { flasks++; flasksEarned++; }
      } else if (d === now) { /* today is still open */ }
      else if (cur > 0 && flasks > 0) { flasks--; flasksUsed++; state[d] = 'flask'; }
      else { cur = 0; state[d] = 'rest'; }
      longest = Math.max(longest, cur);
    }
  }
  const todayDone = days.has(now);
  const lastActive = sorted.length ? sorted[sorted.length - 1] : null;
  const keepUntil = cur > 0 ? addDays(todayDone ? now : addDays(now, -1), 1 + flasks) : null;
  return {
    current: cur, longest, flasks, flasksUsed, flasksEarned, practiceDays: done,
    toNextFlask: FLASK_EVERY - (done % FLASK_EVERY), todayDone, state, lastActive, keepUntil,
  };
}

/* ---------------------------------------------------------- XP, levels */

export const xpTotal = (rec) => (rec.xp || []).reduce((n, x) => n + (Math.round(x.points) || 0), 0);
export const xpForRun = ({ firstTryRight, secondRight }) => firstTryRight * 2 + secondRight + 5;

export const LEVEL_NAMES = ['New Walker', 'Path Finder', 'Lamp Lighter', 'Trail Friend', 'Hill Climber', 'Bridge Crosser', 'Cloud Walker', 'Snow Guide', 'Sky Keeper', 'Star Reader'];
const levelStart = (L) => 10 * (L - 1) * (L + 4); // L1 0, L2 60, L3 140, L4 240 ...
export function levelInfo(xp) {
  let L = 1;
  while (xp >= levelStart(L + 1)) L++;
  const from = levelStart(L), to = levelStart(L + 1);
  return { level: L, name: LEVEL_NAMES[Math.min(L, LEVEL_NAMES.length) - 1], xp, into: xp - from, span: to - from, toNext: to - xp };
}

/* --------------------------------------------------------------- lamps */

const byAt = (a, b) => (String(a.at) < String(b.at) ? -1 : String(a.at) > String(b.at) ? 1 : 0);

/** Lamps: one per question met. Leitner box 1-5 from FIRST tries only. */
export function lamps(rec) {
  const box = new Map();
  for (const [k, sd] of seedsOf(rec)) if (sd?.seen) box.set(k, Math.min(5, Math.max(1, Number(sd.box) || 1)));
  countedFirstTries(rec.attempts, seedsOf(rec)).sort(byAt).forEach((a) => {
    if (!a.questionKey) return;
    const cur = box.get(a.questionKey) || 0;
    box.set(a.questionKey, a.correct ? Math.min(5, Math.max(1, cur) + 1) : 1);
  });
  return box;
}

/**
 * Per chapter: bright (box >= 3), glowing (box 2), dim (box 1), and `total`
 * from the pool when known (else the lamps met). chapters: [{chapterId, short}].
 * poolByChapter: Map chapterId -> Set of questionKeys (optional).
 */
export function chapterLamps(rec, chapters, poolByChapter = null) {
  const box = lamps(rec);
  const chapterOf = new Map();
  for (const [k, sd] of seedsOf(rec)) if (sd?.chapterId) chapterOf.set(k, sd.chapterId);
  (rec.attempts || []).forEach((a) => { if (a.questionKey && a.chapterId) chapterOf.set(a.questionKey, a.chapterId); });
  return (chapters || []).map((c) => {
    const metKeys = [...box.keys()].filter((k) => chapterOf.get(k) === c.chapterId);
    const pool = poolByChapter?.get(c.chapterId);
    const total = Math.max(metKeys.length, pool ? new Set([...pool, ...metKeys]).size : metKeys.length);
    const bright = metKeys.filter((k) => box.get(k) >= 3).length;
    const glowing = metKeys.filter((k) => box.get(k) === 2).length;
    return { ...c, total, met: metKeys.length, bright, glowing, dim: metKeys.length - bright - glowing };
  });
}

/* ---------------------------------------------------------- runs, trail */

export const isWeeklyPlan = (planId) => String(planId || '').startsWith('auto-weekly-');
export const completedRuns = (rec) => (rec.runs || []).filter((r) => r.completedAt);
const runKind = (r) => r.kind || (isWeeklyPlan(r.planId) ? 'weekly' : 'daily');
// C2: a surprise run (kind 'surprise') is neither a daily walk nor a weekly one: no trail step.
const dailyRuns = (rec) => completedRuns(rec).filter((r) => runKind(r) === 'daily');
const byDone = (a, b) => (String(a.completedAt) < String(b.completedAt) ? -1 : 1);

/** One stop on the trail for every day with a finished DAILY walk. */
export const stepsWalked = (rec) => new Set(dailyRuns(rec).map((r) => r.planId)).size;
export const planDone = (rec, planId) => completedRuns(rec).some((r) => r.planId === planId);
export const lastRun = (rec, kind = 'daily') => completedRuns(rec)
  .filter((r) => (kind === 'weekly' || kind === 'surprise' ? runKind(r) === kind : runKind(r) !== 'weekly' && runKind(r) !== 'surprise'))
  .sort(byDone).pop() || null;

/** XP a run really paid: the award is once per plan, so a second walk that day pays 0. */
export function xpPaidByRun(rec, run, profileId) {
  if (!run) return 0;
  const first = completedRuns(rec).filter((r) => r.planId === run.planId).sort(byDone)[0];
  if (!first || first.runId !== run.runId) return 0;
  const row = (rec.xp || []).find((x) => x.sourceKey === practiceXpKey(profileId, run.planId));
  return row ? Math.round(row.points) || 0 : 0;
}

/**
 * One answer per [slot, try] of a run. A run resumed on another device
 * (Q-104 D55) writes its rows under that device's id, so if both devices
 * answered the same question the two rows share a slot and try: the later
 * `at` wins (then canonical JSON), the same answer in any merge order.
 * Returns Map 'slot:try' -> row.
 */
export function runAnswers(attempts, runId) {
  const m = new Map();
  for (const a of attempts || []) {
    if (!a || a.runId !== runId || a.slot == null) continue;
    const k = `${Number(a.slot)}:${Number(a.try) || 1}`;
    const cur = m.get(k);
    if (!cur) { m.set(k, a); continue; }
    const ta = String(a.at || ''), tc = String(cur.at || '');
    if (ta > tc || (ta === tc && canonical(a) > canonical(cur))) m.set(k, a);
  }
  return m;
}

export const attemptsOfRun = (rec, runId) => [...runAnswers(rec.attempts, runId).values()]
  .sort((a, b) => a.slot - b.slot || a.try - b.try);

function bestComboOf(rows) {
  let best = 0, cur = 0;
  rows.filter((a) => Number(a.try) === 1).sort((a, b) => a.slot - b.slot)
    .forEach((a) => { cur = a.correct ? cur + 1 : 0; best = Math.max(best, cur); });
  return best;
}
export function runSummary(rec, runId) {
  const rows = attemptsOfRun(rec, runId);
  const first = rows.filter((a) => Number(a.try) === 1), second = rows.filter((a) => Number(a.try) === 2);
  return {
    total: first.length, firstTryRight: first.filter((a) => a.correct).length,
    secondTried: second.length, secondRight: second.filter((a) => a.correct).length,
    bestCombo: bestComboOf(rows), rows,
  };
}

/** Where `steps` finished walks put the learner. story: the parsed story text. */
export function placeOnTrail(steps, story) {
  const S = story.STRETCHES, per = story.STOPS_PER_STRETCH;
  const last = S.length * per;
  const at = Math.min(steps, last);
  const stretchIdx = Math.min(S.length - 1, Math.floor(Math.max(0, at - 1) / per));
  const nextStop = Math.min(at + 1, last);
  const nextStretchIdx = Math.min(S.length - 1, Math.floor((nextStop - 1) / per));
  return {
    at, last, stretchIdx, nextStop, nextStretchIdx,
    stretch: S[stretchIdx], nextStretch: S[nextStretchIdx],
    inStretch: at - nextStretchIdx * per,
    atCamp: at > 0 && at % per === 0,
    beat: story.BEATS[at], nextBeat: story.BEATS[nextStop], note: story.QUILL_NOTES[at] || null,
    finished: at >= last,
  };
}

/**
 * Which trail `steps` finished daily walks are on (Q-94 fixes2). 0 is the
 * first trail, until its summit story has been seen; after that every `last`
 * walks open the next trail. On the day a later trail is finished
 * (steps a multiple of `last`, today's walk done) the learner still sees
 * that trail, all lit; the next one opens with the next day's walk.
 */
export function trailRound(steps, { last, epilogueSeen = false, doneToday = false }) {
  if (!epilogueSeen || !(last > 0)) return 0;
  const r = Math.floor(Math.max(0, steps) / last);
  return doneToday && steps > last && steps % last === 0 ? r - 1 : r;
}

/**
 * Runs that were started but never finished (a check was recorded, the walk
 * was left). They count for nothing on the trail, the fire or the badges
 * (completedRuns() filters them); they exist so the history is honest.
 */
export const openRuns = (rec) => (rec.runs || []).filter((r) => r && !r.completedAt && !r.legacy);

/**
 * The walk to resume for `planId` (Q-104 D55: on this device or another),
 * or null. Only a run of this very plan that is unfinished and carries its
 * frozen question list (`items`, written since D55) can resume: a run of an
 * older day, or one left before D55, stays as it was left (abandoned). A
 * finished run of the plan means there is nothing to resume. If two devices
 * each started their own run of the plan, every device picks the same one:
 * most answers, then the latest lastUpdated, then runId.
 * Returns { run, answers } (answers: runAnswers of that run).
 */
export function resumableRun(rec, planId) {
  if (!planId || planDone(rec, planId)) return null;
  let best = null;
  for (const r of openRuns(rec)) {
    if (r.planId !== planId || !r.runId || !Array.isArray(r.items) || !r.items.length) continue;
    const answers = runAnswers(rec.attempts, r.runId);
    const key = [answers.size, Number(r.lastUpdated) || 0, String(r.runId)];
    if (!best || key[0] > best.key[0] || (key[0] === best.key[0] && (key[1] > best.key[1] || (key[1] === best.key[1] && key[2] > best.key[2])))) {
      best = { run: r, answers, key };
    }
  }
  return best && best.answers.size ? { run: best.run, answers: best.answers } : null;
}

/**
 * A paused TestEngine practice test (the old practice path) that the Today
 * card can resume: an unfinished testAttempts row for practice:<planId>, one
 * of `planIds` (today's daily, this week's weekly), that TestEngine's own
 * active pointer still names and whose practice test definition still
 * exists. rows: testAttempts rows; active: Map testId -> attemptId from
 * meta active_<profileId>_<testId>; defs: Set of practiceTestIds.
 * Returns { testId, planId, attemptId } or null.
 */
export function resumablePracticeTest({ rows = [], active = new Map(), defs = new Set(), planIds = [] }) {
  for (const planId of planIds) {
    if (!planId) continue;
    const testId = `practice:${planId}`;
    const attemptId = active.get(testId);
    if (!attemptId || !defs.has(planId)) continue;
    const row = rows.find((r) => r && r.testId === testId && r.attemptId === attemptId);
    if (row && !row.completedAt) return { testId, planId, attemptId };
  }
  return null;
}

/* -------------------------------------------------------------- badges */

export const BADGE_IDS = ['first-lamp', 'five-row', 'all-lit', 'bright-again', 'learned-it', 'welcome-back', 'steady-week', 'seven-fires', 'thirty-fires', 'hundred-lamps', 'chapter-keeper', 'fog-walker'];

/**
 * Each badge is a rule over the records: earned day, or progress towards it.
 * opts: { now, seen: Set of badge ids already shown, chapters, poolByChapter }.
 */
export function badges(rec, { now, seen = new Set(), chapters = [], poolByChapter = null } = {}) {
  const runs = completedRuns(rec).filter((r) => r.runId).slice().sort(byDone);
  // One row per slot and try (a walk resumed on another device may hold two, D55).
  const byRun = new Map(runs.map((r) => [r.runId, attemptsOfRun(rec, r.runId)]));
  // A run folded by compaction (P-143) keeps its facts on a day row; use them.
  const facts = runFactsOf(rec);
  const factWhere = (i, test) => (run, rows) => (facts.has(run.runId) ? !!facts.get(run.runId)[i] : test(rows));
  const comboOf = (run) => (facts.has(run.runId) ? Number(facts.get(run.runId)[0]) || 0 : bestComboOf(byRun.get(run.runId) || []));
  const act = activityDays(rec);
  const days = [...act].filter((d) => d <= now).sort();
  const firstRunWhere = (test) => { const r = runs.find((run) => test(run, byRun.get(run.runId) || [])); return r ? (r.dayLocal || localDay(r.completedAt)) : null; };

  const chainDay = (target) => {
    let cur = 0, flasks = 0, done = 0;
    if (!days.length) return null;
    for (let d = days[0]; d <= now; d = addDays(d, 1)) {
      if (act.has(d)) { cur++; done++; if (done % FLASK_EVERY === 0 && flasks < FLASK_MAX) flasks++; if (cur >= target) return d; }
      else if (d === now) { /* open */ } else if (cur > 0 && flasks > 0) flasks--; else cur = 0;
    }
    return null;
  };
  let back = null;
  for (let i = 1; i < days.length && !back; i++) if (daysApart(days[i - 1], days[i]) >= 3) back = days[i];
  let steady = null, steadyBest = 0;
  days.forEach((d) => { const from = addDays(d, -6); const n = days.filter((x) => x >= from && x <= d).length; steadyBest = Math.max(steadyBest, n); if (n >= 5 && !steady) steady = d; });
  let learned = null;
  const missed = new Map();
  // folded questions (P-143): their days are all before any raw row's day
  for (const [k, sd] of seedsOf(rec)) {
    if (sd?.learnedDay && (!learned || sd.learnedDay < learned)) learned = sd.learnedDay;
    if (sd?.missDay) missed.set(k, sd.missDay);
  }
  // raw loop on its own, then the min with the seeds (a raw row can be older than another seed's learnedDay)
  let rawLearned = null;
  countedFirstTries(rec.attempts, seedsOf(rec)).sort(byAt).forEach((a) => {
    const d = attemptDay(a);
    if (!a.correct) { if (!missed.has(a.questionKey)) missed.set(a.questionKey, d); }
    else if (missed.has(a.questionKey) && missed.get(a.questionKey) < d && !rawLearned) rawLearned = d;
  });
  if (rawLearned && (!learned || rawLearned < learned)) learned = rawLearned;
  let rightTotal = (rec.attempts || []).filter((a) => a.source === 'practice' && a.correct).length;
  for (const sd of seedsOf(rec).values()) rightTotal += Number(sd?.practiceRight) || 0;
  const st = streak(rec, now);
  const ch = chapterLamps(rec, chapters, poolByChapter).filter((c) => c.total > 0);
  const bestCh = ch.slice().sort((a, b) => b.bright / b.total - a.bright / a.total)[0];
  const weekly = runs.find((r) => runKind(r) === 'weekly');
  const comboBest = Math.max(0, ...runs.map(comboOf));
  const firstRight = Math.max(0, ...runs.map((r) => r.firstTryRight || 0));
  const allLitNeed = Math.max(1, ...runs.map((r) => r.total || 0));

  const B = (id, day, have, need, hint) => ({ id, earned: !!day, day: day || null, have: Math.min(have, need), need, hint, isNew: !!day && !seen.has(id) });
  return [
    B('first-lamp', runs[0] ? (runs[0].dayLocal || localDay(runs[0].completedAt)) : null, runs.length, 1),
    B('five-row', firstRunWhere((run) => comboOf(run) >= 5), comboBest, 5),
    B('all-lit', firstRunWhere(factWhere(1, (rows) => rows.some((a) => Number(a.try) === 1) && rows.filter((a) => Number(a.try) === 1).every((a) => a.correct))), firstRight, allLitNeed),
    B('bright-again', firstRunWhere(factWhere(2, (rows) => { const s = rows.filter((a) => Number(a.try) === 2); return s.length >= 1 && s.every((a) => a.correct); })), 0, 1),
    B('learned-it', learned, learned ? 1 : 0, 1),
    B('welcome-back', back, back ? 1 : 0, 1),
    B('steady-week', steady, steadyBest, 5),
    B('seven-fires', chainDay(7), st.longest, 7),
    B('thirty-fires', chainDay(30), st.longest, 30),
    B('hundred-lamps', rightTotal >= 100 ? now : null, rightTotal, 100),
    B('chapter-keeper', bestCh && bestCh.bright >= bestCh.total ? now : null, bestCh ? bestCh.bright : 0, bestCh ? bestCh.total : 1, bestCh ? bestCh.short : ''),
    B('fog-walker', weekly ? (weekly.dayLocal || localDay(weekly.completedAt)) : null, weekly ? 1 : 0, 1),
  ];
}
