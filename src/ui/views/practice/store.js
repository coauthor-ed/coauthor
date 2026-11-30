/**
 * The practice view's store: a synchronous snapshot of one profile's records
 * (core/practice/records.js) with the derived values the screens show
 * (core/practice/derive.js). boot() loads it; every write goes to IndexedDB
 * first and then into the snapshot, so the screens can stay synchronous.
 * No business rule lives here: it only calls core.
 */
import * as D from '../../../core/practice/derive.js';
import * as R from '../../../core/practice/records.js';
import { GamificationService } from '../../../core/GamificationService.js';
import { STORY, LEVELS, trailFor } from './story.js';

export const { FLASK_EVERY, FLASK_MAX, keyToDate, addDays, xpForRun } = D;

const S = { pid: null, dev: null, rec: { attempts: [], runs: [], xp: [], lessonDays: [] }, ui: { seenBadges: new Set(), tales: new Set() }, chapters: [], plans: {}, qinfo: new Map() };

export const today = () => D.localDay(new Date());
export const profileId = () => S.pid;

/** Load (or reload) the snapshot for a profile. */
export async function boot(pid) {
  // Keep today's plans while the profile is unchanged: boot() runs on every
  // card reload and regenerating a plan re-reads the whole pool.
  if (S.pid !== pid) S.plans = {};
  S.pid = pid;
  S.qinfo = new Map();
  S.dev = await R.deviceId();
  const [rec, ui] = await Promise.all([R.loadRecords(pid), R.loadUiState(pid)]);
  S.rec = rec;
  S.ui = ui;
  S.chapters = await chapterNames(rec);
}

async function chapterNames(rec) {
  const rows = rec.attempts.filter((a) => a.source === 'practice' && a.chapterId);
  // P-143: chapters of compacted practice rows (summary pch), older than every
  // raw row, ordered by their first practice try (pft) as the raw rows were.
  const old = new Map(), bundles = [];
  for (const sd of (rec.seeds instanceof Map ? rec.seeds.values() : [])) {
    const t0 = Array.isArray(sd?.pft) && sd.pft.length ? Number(sd.pft[0][0]) : Infinity;
    for (const [ch, b] of sd?.pch || []) {
      if (!ch) continue;
      if (b) bundles.push(b);
      if (!old.has(ch) || t0 < old.get(ch)) old.set(ch, t0);
    }
  }
  const oldIds = [...old.keys()].sort((x, y) => old.get(x) - old.get(y) || (x < y ? -1 : x > y ? 1 : 0));
  const ids = [...new Set([...oldIds, ...rows.map((a) => a.chapterId)])];
  if (!ids.length) return [];
  const { chapterLabels, tidyChapterId } = await import('../../../core/courseManifest.js');
  const names = await chapterLabels(ids, [...bundles, ...rows.map((a) => a.bundleId)]).catch(() => new Map());
  return ids.map((id) => ({ chapterId: id, short: names.get(id) || tidyChapterId(id) }));
}

/* ---- plans ---- */

export const planIdFor = (day = today()) => `auto-daily-${day}`;
export async function weeklyPlanIdFor(day = today()) {
  const { planId } = await import('../../../core/practice/plan.js');
  return planId({ kind: 'weekly', dateLocal: day });
}
let _weeklyId = null;
export function weeklyId() { return _weeklyId; }
export async function primeWeeklyId() { _weeklyId = await weeklyPlanIdFor(); return _weeklyId; }

/** Today's daily or this week's weekly plan from core/practice (cached per view). */
export async function loadPlan(kind) {
  const key = `${kind}:${today()}`;
  if (S.plans[key]) return S.plans[key];
  const P = await import('../../../core/practice/index.js');
  const plan = await P.generatePlan({ kind, profileId: S.pid, dateLocal: today() });
  const out = plan && !plan.empty ? { ...plan, planId: P.planId(plan) } : { empty: true, kind, planId: P.planId({ kind, dateLocal: today() }) };
  S.plans[key] = out;
  return out;
}

/**
 * C2: a surprise run (the due surprise cards only, at most 5; `first` is the
 * tapped card). Never cached: the jar changes with every answer.
 */
export async function loadSurprisePlan(first) {
  const P = await import('../../../core/practice/index.js');
  const plan = await P.generateSurprisePlan({ profileId: S.pid, dateLocal: today(), first });
  const planId = P.planId({ kind: 'surprise', dateLocal: today() });
  return plan && !plan.empty ? { ...plan, planId } : { empty: true, kind: 'surprise', planId };
}

/* ---- C2: the surprise jar ---- */

/** The jar now: { cards, due, titles, chapterOf } from calibrationEvents (core surprise.js). */
export async function loadJar(now = new Date()) {
  const [{ Calibration }, { jar }] = await Promise.all([import('../../../core/metacog/calibration.js'), import('../../../core/metacog/surprise.js')]);
  const events = await Calibration.list(S.pid, { kind: 'surprise' }).catch(() => []);
  const j = jar(events, now);
  return { ...j, events, titles: await jarTitles(j.cards, events) };
}

/** Short titles for cards: the question text the run remembered, else the chapter name. */
export async function jarTitles(cards, events) {
  const where = new Map();
  for (const e of events || []) if (e?.data?.phase === 'found' && e.data.questionKey) where.set(e.data.questionKey, { chapterId: e.chapterId, bundleId: e.bundleId });
  const need = cards.map((c) => ({ questionKey: c.questionKey, ...(where.get(c.questionKey) || {}) }));
  const names = await chapterLabels(need.filter((x) => x.chapterId)).catch(() => new Map());
  const out = {};
  for (const x of need) {
    const stem = questionInfo(x.questionKey)?.stem || '';
    const t = stem.length > 70 ? `${stem.slice(0, 67).trimEnd()}...` : stem;
    out[x.questionKey] = t || (x.chapterId ? names.get(x.chapterId) || '' : '') || '';
  }
  return out;
}

/** Cards found during a run ('thinking:surprise-found', counted by the run screen). */
const FOUND = new Map();
export const noteFound = (runId, card) => { if (!runId || !card?.cardId) return; if (!FOUND.has(runId)) FOUND.set(runId, new Set()); FOUND.get(runId).add(card.cardId); };
export const foundIn = (runId) => [...(FOUND.get(runId) || [])];

/** What a finished run did to the jar: { found, cracked, titles } (core surprise.js runNews). */
export async function runSurprises(run, now = new Date()) {
  if (!run) return { found: [], cracked: [], retried: [], titles: {} };
  const [{ Calibration }, { runNews }] = await Promise.all([import('../../../core/metacog/calibration.js'), import('../../../core/metacog/surprise.js')]);
  const events = await Calibration.list(S.pid, { kind: 'surprise' }).catch(() => []);
  const since = Number(run.startedAt) || 0;
  const news = runNews(events, { since, foundIds: foundIn(run.runId) }, now);
  return { ...news, titles: await jarTitles([...news.found, ...news.cracked, ...news.retried], events) };
}

/* ---- derived ---- */

export const streak = (now = today()) => D.streak(S.rec, now);
export function levelInfo(xp = D.xpTotal(S.rec)) {
  const lv = D.levelInfo(xp);
  const name = LEVELS[Math.min(LEVELS.length, lv.level) - 1];
  return name ? { ...lv, name } : lv;
}
export const stepsWalked = () => D.stepsWalked(S.rec);
export const runDoneToday = () => D.planDone(S.rec, planIdFor());
export const planDone = (planId) => D.planDone(S.rec, planId);
export const weeklyDone = () => !!_weeklyId && D.planDone(S.rec, _weeklyId);
export const lastRun = (kind) => D.lastRun(S.rec, kind);
export const runSummary = (runId) => D.runSummary(S.rec, runId);
export const xpPaidByRun = (run) => D.xpPaidByRun(S.rec, run, S.pid);
export const chapterLamps = () => D.chapterLamps(S.rec, S.chapters);
export const badges = (now = today()) => D.badges(S.rec, { now, seen: S.ui.seenBadges, chapters: S.chapters });
export const newBadges = () => badges().filter((b) => b.isNew);
export const isFogDay = () => new Date().getDay() === 0;
export const daysToFogDay = () => (isFogDay() ? 0 : (7 - new Date().getDay()) % 7);
const TRAIL_LAST = STORY.STRETCHES.length * STORY.STOPS_PER_STRETCH;
/** Which trail: 0 = the Lamp Trail; after its summit story every 25 walks open the next one
 *  (core derive.js trailRound: a trail finished today stays on screen until tomorrow). */
export function trailRound(steps = stepsWalked()) {
  return D.trailRound(steps, { last: TRAIL_LAST, epilogueSeen: S.ui.tales.has('epilogue'), doneToday: runDoneToday() });
}
/** The story of the trail the learner is on: names, camps, Chai's lines, Quill's notes. */
export const trail = (steps = stepsWalked()) => trailFor(trailRound(steps));
export function placeOnTrail(steps = stepsWalked()) {
  const round = trailRound(steps);
  return { ...D.placeOnTrail(steps - round * TRAIL_LAST, trailFor(round)), round };
}
/** Today's daily or this week's weekly practice test, paused on the old TestEngine path
 *  (#/test/practice:<planId>), if it can still be resumed. Call after primeWeeklyId(). */
export const pausedTest = () => R.pausedPracticeTest(S.pid, [planIdFor(), _weeklyId]).catch(() => null);
/**
 * The walk of `planId` left half way, here or on another device (Q-104
 * D55), if it can resume here: { run, answers } or null. Not when one of
 * its courses is missing on this device (its questions could not load);
 * the parent adds the course from the sync panel first.
 */
export async function resumableRun(planId) {
  const r = D.resumableRun(S.rec, planId);
  if (!r) return null;
  const { CourseSourceManager } = await import('../../../core/CourseSourceManager.js');
  const have = new Set((await CourseSourceManager.listSources()).map((x) => x.bundleId));
  const ok = r.run.items.every((it) => !it.bundleId || have.has(it.bundleId) || String(it.ref || '').startsWith('content/'));
  return ok ? r : null;
}

export const hasPracticed = () => S.rec.attempts.some((a) => a.source === 'practice') || S.rec.runs.length > 0;

/* ---- writes ---- */

export const newRunId = () => R.newRunId(S.dev);

export async function recordCheck({ runId, planId, slot, tryNo, item, correct, score }) {
  const row = await R.recordCheck(S.pid, { dev: S.dev, runId, planId, slot, tryNo, item, correct, score });
  S.rec.attempts.push(row);
  return row;
}

/** After each check: the run so far (a walk left half way still leaves a record). */
export async function recordRunProgress(o) {
  const row = await R.recordRunProgress(S.pid, { dev: S.dev, ...o });
  const i = S.rec.runs.findIndex((r) => r.attemptId === row.attemptId);
  if (i >= 0) S.rec.runs[i] = row; else S.rec.runs.push(row);
  return row;
}

/** Finish a run: the run record, then the once-per-plan XP award. Returns XP paid. */
export async function recordRunComplete({ runId, planId, kind, total, firstTryRight, secondRight, startedAt, title }) {
  const row = await R.recordRunComplete(S.pid, { dev: S.dev, runId, planId, kind, total, firstTryRight, secondRight, startedAt, title });
  const i = S.rec.runs.findIndex((r) => r.attemptId === row.attemptId);
  if (i >= 0) S.rec.runs[i] = row; else S.rec.runs.push(row);
  const points = xpForRun({ firstTryRight, secondRight });
  const ev = await GamificationService.awardPractice(S.pid, points, planId);
  if (ev) S.rec.xp.push(ev);
  return ev ? ev.points : 0;
}

export async function markBadgeSeen(id) {
  S.ui.seenBadges.add(id);
  await R.saveUiState(S.pid, S.ui).catch(() => {});
}
/** On the first visit, badges earned before the trail existed are not "new". */
export async function markAllEarnedSeen() {
  badges().filter((b) => b.earned).forEach((b) => S.ui.seenBadges.add(b.id));
  await R.saveUiState(S.pid, S.ui).catch(() => {});
}
export const taleSeen = (id) => S.ui.tales.has(id);
export async function markTaleSeen(id) {
  S.ui.tales.add(id);
  await R.saveUiState(S.pid, S.ui).catch(() => {});
}

/* ---- question text for the end screen (filled by the run) ---- */
export const rememberQuestion = (key, info) => S.qinfo.set(key, info);
export const questionInfo = (key) => S.qinfo.get(key) || null;

/** chapterId -> short chapter name, for the chapter chip on a question card. */
export async function chapterLabels(items) {
  const known = new Map(S.chapters.map((c) => [c.chapterId, c.short]));
  const missing = items.filter((it) => it.chapterId && !known.has(it.chapterId));
  if (missing.length) {
    const more = await chapterNames({ attempts: missing.map((it) => ({ source: 'practice', chapterId: it.chapterId, bundleId: it.bundleId })) });
    more.forEach((c) => known.set(c.chapterId, c.short));
  }
  return known;
}
