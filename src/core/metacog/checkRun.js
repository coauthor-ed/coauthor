/**
 * checkRun.js - the I/O around the 2-minute chapter check (C1). check.js is
 * the pure part (pick, summary, compare); this file loads the pool, saves the
 * check as a practice test definition (PracticeTestBuilder, source 'check'),
 * reads past checks back from testAttempts, and builds the result screen's
 * data. Views call these; they hold no logic of their own (invariant 8).
 *
 * A check is a practiceTests row with criteria { kind: 'check', bundleId,
 * chapterId, seed, chapterTitle, moduleRef }. It runs at testId
 * practice:<id> in TestEngine, so its attempt is a normal testAttempts row
 * (results carry `confidence`, see TestEngine._computeResults()).
 */
import { pickCheck, checkSummary, compareChecks, quickTime, CHECK_SIZE } from './check.js';
import { supportsStake } from './stakes.js';
import { ErrorReporter } from '../ErrorReporter.js';

const lazy = {
  PTB: () => import('../PracticeTestBuilder.js').then((m) => m.PracticeTestBuilder),
  Store: () => import('../ProgressStore.js').then((m) => m.ProgressStore),
  CSM: () => import('../CourseSourceManager.js').then((m) => m.CourseSourceManager),
  Loader: () => import('../ContentLoader.js').then((m) => m.ContentLoader),
};

export const isCheckDef = (row) => row?.criteria?.kind === 'check';

/** ms from an attemptId `attempt-<ms>-<rand>` (TestEngine), else null. */
const startOf = (attemptId) => { const m = /^attempt-(\d+)-/.exec(String(attemptId || '')); return m ? Number(m[1]) : null; };

/** The module of `bundleId` whose chapterId is `chapterId`: { moduleData, moduleRef } or null. */
export async function chapterModule(bundleId, chapterId) {
  try {
    const CSM = await lazy.CSM();
    await CSM.init();
    const { loadCourseManifest } = await import('../courseManifest.js');
    const manifest = await loadCourseManifest(bundleId);
    const Loader = await lazy.Loader();
    for (const m of manifest?.modules || []) {
      const ref = typeof m === 'string' ? m : m?.ref || m?.path;
      if (!ref) continue;
      const path = CSM.expandRef(ref, bundleId);
      let data = null;
      try { data = await Loader.loadJSON(path); } catch { continue; }
      if (data?.chapterId === chapterId) return { moduleData: data, moduleRef: String(path).replace(/^\//, '') };
    }
  } catch (e) { ErrorReporter.reportError(e, { component: 'checkRun', op: 'chapterModule', severity: 'warn' }); }
  return null;
}

/** True when every lesson of the module has a completed lessonProgress row. */
export async function lessonsDone(profileId, moduleData, bundleId, rows = null) {
  const CSM = await lazy.CSM();
  const { moduleLessonRefs } = await import('../lessonProgressRules.js');
  const refs = moduleLessonRefs(moduleData, bundleId, CSM.expandRef.bind(CSM));
  if (!refs.length) return false;
  const all = rows || await (await lazy.Store()).getAllFromIndex('lessonProgress', 'by_profile', profileId);
  const done = new Set(all.filter((r) => r.completed).map((r) => String(r.lessonId).replace(/^\//, '')));
  return refs.every((r) => done.has(r));
}

/** type -> does its plugin ask "How sure?" (loads each plugin class once). */
const _stakeTypes = new Map();
async function stakeTypes(types) {
  const { QuestionRegistry } = await import('../../registry/QuestionRegistry.js');
  const { resolveTagName } = await import('../resolveTagName.js');
  await Promise.all([...types].filter((t) => !_stakeTypes.has(t)).map(async (t) => {
    try {
      await QuestionRegistry.loadPlugin(t);
      _stakeTypes.set(t, supportsStake(customElements.get(resolveTagName(t))));
    } catch { _stakeTypes.set(t, false); }
  }));
  return (t) => _stakeTypes.get(t) === true;
}

/**
 * The chapter's quick, stake-able questions (banks of this bundle plus the
 * completed lessons' questions). Each candidate's file is read once, so an
 * ai-draft file (ContentLoader refuses it) never reaches a check.
 */
export async function checkPool({ profileId, bundleId, chapterId }) {
  const PTB = await lazy.PTB();
  const CSM = await lazy.CSM();
  await CSM.init();
  const Store = await lazy.Store();
  const { buildPool } = await import('../practice/pool.js');
  const bundleOf = (item) => item._remoteSource || CSM.deriveBundleId(item.path);
  // Only this course's banks: a check belongs to one course's chapter.
  const builder = Object.assign(Object.create(PTB), {
    listAvailableBanks: async (o) => (await PTB.listAvailableBanks(o)).filter((b) => bundleOf(b) === bundleId),
  });
  const rows = profileId ? await Store.getAllFromIndex('lessonProgress', 'by_profile', profileId).catch(() => []) : [];
  const mine = rows.filter((r) => (r.bundleId || CSM.deriveBundleId(String(r.lessonId))) === bundleId);
  const pool = (await buildPool(mine, { builder })).filter((e) => e.bundleId === bundleId && e.chapterId === chapterId && quickTime(e));
  const supports = await stakeTypes(new Set(pool.map((e) => e.type)));
  const Loader = await lazy.Loader();
  const out = [];
  await Promise.all(pool.filter((e) => supports(e.type)).map(async (e) => {
    try {
      const ref = CSM.resolveRef(e.ref, e.bundleId);
      const q = await Loader.loadJSON(ref.endsWith('.json') ? ref : `${ref}.json`, { silent: true });
      if (!q || q.authoring?.status === 'ai-draft') return;
      out.push({ ...e, tags: q.tags, practice: e.practice });
    } catch { /* draft or missing: not in a check */ }
  }));
  return { pool: out, supports };
}

/** Completed checks of this chapter, newest first: [{ def, attempt, summary }]. */
export async function checkHistory(profileId, bundleId, chapterId) {
  if (!profileId) return [];
  const Store = await lazy.Store();
  const [defs, attempts] = await Promise.all([
    Store.getAllFromIndex('practiceTests', 'by_profile', profileId).catch(() => []),
    Store.getAllFromIndex('testAttempts', 'by_profile', profileId).catch(() => []),
  ]);
  const mine = new Map(defs.filter((d) => !d.deletedAt && isCheckDef(d) && d.criteria.bundleId === bundleId && d.criteria.chapterId === chapterId)
    .map((d) => [`practice:${d.practiceTestId}`, d]));
  return attempts.filter((a) => a.completedAt && mine.has(a.testId))
    .sort((a, b) => b.completedAt - a.completedAt)
    .map((a) => ({ def: mine.get(a.testId), attempt: a, summary: attemptSummary(a) }));
}

/** checkSummary() of a completed attempt row (results carry correct + confidence). */
export function attemptSummary(attempt) {
  return checkSummary(itemsOf(attempt?.results, attempt?.answers));
}

/** [{ correct, confidence }] in question order from a results map (and answers, for older rows). */
export function itemsOf(results, answers = {}) {
  return Object.keys(results || {}).sort((a, b) => Number(a) - Number(b)).map((k) => {
    const r = results[k] || {};
    const c = r.confidence ?? answers?.[k]?.confidence ?? null;
    return { correct: typeof r.isCorrect === 'boolean' ? r.isCorrect : (r.score || 0) >= 1, confidence: c };
  });
}

/**
 * The 5 for a new check: pinned (module chapterCheck) or picked, avoiding the
 * last 2 checks' questions. { entries, module, pinned, usable } - entries
 * shorter than 5 means "no check here".
 */
export async function planCheck({ profileId, bundleId, chapterId, seed }) {
  const module = await chapterModule(bundleId, chapterId);
  const pinned = module?.moduleData?.chapterCheck?.questions;
  const { pool, supports } = await checkPool({ profileId, bundleId, chapterId });
  const recent = (await checkHistory(profileId, bundleId, chapterId)).slice(0, 2)
    .flatMap((h) => (h.def.questions || []).map((q) => `${q.bundleId}::${q.ref}`));
  const entries = pickCheck(pool, { chapterId, bundleId, seed, recent, pinned, supports });
  return { entries, module, pinned: Array.isArray(pinned) && pinned.length === CHECK_SIZE, usable: pool.length };
}

/** Is the chapter's check button shown? All lessons done and 5 to ask. */
export async function checkAvailable({ profileId, bundleId, chapterId, moduleData = null }) {
  try {
    if (!profileId || !bundleId || !chapterId) return false;
    const mod = moduleData || (await chapterModule(bundleId, chapterId))?.moduleData;
    if (!mod || !(await lessonsDone(profileId, mod, bundleId))) return false;
    if (Array.isArray(mod.chapterCheck?.questions) && mod.chapterCheck.questions.length === CHECK_SIZE) return true;
    const { pool, supports } = await checkPool({ profileId, bundleId, chapterId });
    return pickCheck(pool, { chapterId, bundleId, seed: 1, supports }).length === CHECK_SIZE;
  } catch { return false; }
}

/**
 * Builds and saves a new check. Returns the saved practiceTests row, or null
 * when the chapter has fewer than 5 usable questions.
 */
export async function startCheck({ profileId, bundleId, chapterId, seed = (Math.random() * 4294967296) >>> 0 }) {
  const { entries, module } = await planCheck({ profileId, bundleId, chapterId, seed });
  if (entries.length < CHECK_SIZE) return null;
  const PTB = await lazy.PTB();
  const chapterTitle = module?.moduleData?.title?.en || module?.moduleData?.title || chapterId;
  const def = PTB.buildDefinition({
    title: { en: String(chapterTitle) },
    source: 'check',
    criteria: { kind: 'check', bundleId, chapterId, seed, chapterTitle: String(chapterTitle), moduleRef: module?.moduleRef || null },
    durationMinutes: null,
    chosenEntries: entries,
  });
  // What the result screen needs to link a miss to its lesson.
  def.questions = def.questions.map((q, i) => {
    const e = entries[i];
    const extra = { chapterId };
    if (e.topicId) extra.topicId = e.topicId;
    if (e.difficulty) extra.difficulty = e.difficulty;
    if (e.afterLesson) extra.afterLesson = e.afterLesson;
    if (e.lessonId) extra.lessonId = e.lessonId;
    return { ...q, ...extra };
  });
  return PTB.savePracticeTest(profileId, def);
}

/** The surprise 'found' rows this attempt dropped (cardId time inside the attempt). */
export async function foundInAttempt(profileId, attempt, questionKeys) {
  const { Calibration } = await import('./calibration.js');
  const rows = await Calibration.list(profileId, { kind: 'surprise' }).catch(() => []);
  const keys = new Set(questionKeys);
  const from = startOf(attempt?.attemptId) ?? ((attempt?.completedAt || Date.now()) - 3600e3);
  const to = (attempt?.completedAt || Date.now()) + 120e3;
  return rows.filter((r) => {
    const d = r.data || {};
    if (d.phase !== 'found' || !keys.has(d.questionKey)) return false;
    const t = Number(String(d.cardId || '').split('@').pop());
    return Number.isFinite(t) && t >= from && t <= to;
  }).map((r) => r.data);
}

/**
 * Everything the result screen shows, for practiceTestId's completed attempt
 * (or `live` = TestEngine's { results } just after submit, before the row is
 * re-read). { def, summary, items: [{ kind, correct, confidence, explanation,
 * lessonHref, title }], found: [card], last: compareChecks() | null }.
 */
export async function checkReport(profileId, practiceTestId, live = null) {
  const Store = await lazy.Store();
  const CSM = await lazy.CSM();
  const Loader = await lazy.Loader();
  const def = await Store.get('practiceTests', [profileId, practiceTestId]);
  if (!isCheckDef(def)) return null;
  const testId = `practice:${practiceTestId}`;
  const attempts = await Store.getAllFromIndex('testAttempts', 'by_profile_test', [profileId, testId]).catch(() => []);
  const attempt = attempts.filter((a) => a.completedAt).sort((a, b) => b.completedAt - a.completedAt)[0] || null;
  const results = live?.results || attempt?.results || {};
  const answers = attempt?.answers || live?.answers || {};
  const base = itemsOf(results, answers);
  const summary = checkSummary(base);
  const { bundleId, chapterId, moduleRef } = def.criteria;
  const lessonOf = await lessonLinker(def, moduleRef);
  const items = await Promise.all((def.questions || []).map(async (q, i) => {
    let body = null;
    try {
      const ref = CSM.resolveRef(q.ref, q.bundleId);
      body = await Loader.loadJSON(ref.endsWith('.json') ? ref : `${ref}.json`, { silent: true });
    } catch { /* shown without its explanation */ }
    const expl = body?.explanation;
    return {
      ...base[i],
      kind: summary.kinds[i],
      explanation: typeof expl === 'string' ? expl : expl?.en || '',
      stem: typeof body?.stem === 'string' ? body.stem : body?.stem?.en || '',
      lessonHref: lessonOf(q, body),
    };
  }));
  const history = (await checkHistory(profileId, bundleId, chapterId)).filter((h) => h.def.practiceTestId !== practiceTestId);
  const at = attempt?.completedAt || Date.now();
  const prev = history.find((h) => h.attempt.completedAt < at) || null;
  const keys = (def.questions || []).map((q) => `${q.bundleId}::${q.ref}`);
  const found = attempt ? await foundInAttempt(profileId, attempt, keys) : await foundInAttempt(profileId, { attemptId: live?.attemptId, completedAt: Date.now() }, keys);
  return { def, attempt, summary, items, found, last: prev ? compareChecks(prev.summary, summary) : null, chapterTitle: def.criteria.chapterTitle || def.title?.en || chapterId };
}

/**
 * (question descriptor, body) -> '#/lesson/...' or null. afterLesson on the
 * bank entry, else the lesson the question came from, else the first lesson
 * of the module whose topicIds hold the question's topicId.
 */
async function lessonLinker(def, moduleRef) {
  const CSM = await lazy.CSM();
  const Loader = await lazy.Loader();
  const bundleId = def.criteria.bundleId;
  let mod = null;
  try { if (moduleRef) mod = await Loader.loadJSON(`/${moduleRef}`); } catch { /* no links by topic */ }
  const lessons = (mod?.lessons || []).map((l) => String(CSM.expandRef(l.lessonRef || l, bundleId)).replace(/^\//, ''));
  const topics = await Promise.all(lessons.map(async (p) => {
    try { const l = await Loader.loadJSON(`/${p}`); return new Set([...(l?.topicIds || []), ...(l?.topicId ? [l.topicId] : [])]); } catch { return new Set(); }
  }));
  const href = (p) => `#/lesson/${p}${moduleRef ? `?module=${encodeURIComponent(moduleRef)}` : ''}`;
  return (q, body) => {
    if (q.afterLesson) return href(String(CSM.expandRef(q.afterLesson, bundleId)).replace(/^\//, ''));
    if (q.lessonId) return href(String(q.lessonId).replace(/^\//, ''));
    const t = q.topicId || body?.topicId;
    const i = t ? topics.findIndex((s) => s.has(t)) : -1;
    return i >= 0 ? href(lessons[i]) : null;
  };
}

/**
 * Parent lines: the latest check per chapter, newest first.
 * [{ chapterTitle, sure, sureRight, right, total, at }]
 */
export function parentCheckLines(attempts, practiceRows) {
  const defs = new Map((practiceRows || []).filter(isCheckDef).map((d) => [`practice:${d.practiceTestId}`, d]));
  const latest = new Map();
  for (const a of attempts || []) {
    const d = a.completedAt && defs.get(a.testId);
    if (!d) continue;
    const k = `${d.criteria.bundleId}::${d.criteria.chapterId}`;
    if (!latest.has(k) || latest.get(k).a.completedAt < a.completedAt) latest.set(k, { a, d });
  }
  return [...latest.values()].sort((x, y) => y.a.completedAt - x.a.completedAt).map(({ a, d }) => {
    const s = attemptSummary(a);
    return { chapterTitle: d.criteria.chapterTitle || d.title?.en || d.criteria.chapterId, sure: s.sure, sureRight: s.sureRight, right: s.right, total: s.total, at: a.completedAt };
  });
}
