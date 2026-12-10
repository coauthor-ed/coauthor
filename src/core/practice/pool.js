/**
 * Assembles the practice pool: bank questions plus the graded questions of
 * completed lessons. I/O lives here; plan.js stays pure. Every dependency can
 * be injected (tests do), the defaults are loaded lazily so this module
 * imports in plain node.
 *
 * Pool entry: {questionKey, bundleId, ref, chapterId, topicId, difficulty,
 *   estimatedTimeSec, source:'bank'|'lesson', type, weight, practice, lessonId?}
 * practice: the effective walk tag, tags.js practiceOf() (bank: the index
 *   entry's own `practice`, else the default; lesson: always the default).
 * questionKey is `${bundleId}::${ref}`, the same key LessonEngine and
 * TestEngine write to questionAttempts (a lesson question's ref is the
 * lesson's own blockRef string; a bank question's ref is the bank entry ref).
 */

import { isPracticeBank, bundleOfLessonId, dropBankedLessonQuestions, bankFirstOf } from './eligibility.js';
import { practiceOf, PRACTICE_TAGS } from './tags.js';
import { ErrorReporter } from '../ErrorReporter.js';

const _mismatchWarned = new Set();
/** One warning per bank entry whose `type` disagrees with its question file. */
function warnTypeMismatch(e, fileType) {
  const key = `${e.bundleId}::${e.ref}`;
  if (_mismatchWarned.has(key)) return;
  _mismatchWarned.add(key);
  ErrorReporter.reportError(new Error(`bank entry type ${e.type} != question file type ${fileType}; using the file's`),
    { source: 'practice/pool', phase: 'bank-type-mismatch', ref: e.ref, bundleId: e.bundleId, severity: 'warn' });
}

const keyOf = (bundleId, ref) => `${bundleId ?? null}::${ref}`;

/**
 * Bank questions. chapterId: the entry's own `chapterId`, else the bank's
 * single chapter; for a multi-chapter bank whose entry has none, the
 * question body's chapterId (loaded once, failures leave it null = ineligible).
 * afterLesson: the entry's own (Q-109), carried as is; such an entry is
 * released by that lesson, so no chapter lookup is needed for it.
 * Only 'exam-prep' banks (bank `purpose`, absent = exam-prep) are used.
 */
export async function loadBankPool({ builder } = {}) {
  const B = builder || (await import('../PracticeTestBuilder.js')).PracticeTestBuilder;
  const banks = (await B.listAvailableBanks()).filter((b) => !b._unreachable);
  const out = [];
  for (const item of banks) {
    let bank;
    try { bank = await B.loadBankIndex(item); } catch { continue; }
    if (!isPracticeBank(bank)) continue;
    const chapterIds = bank.chapterIds || (bank.chapterId ? [bank.chapterId] : []);
    const entries = await B.loadQuestionPool([item]);
    const raw = new Map((bank.questions || []).map((q) => [q.ref, q]));
    // P-019: the question file's `type` is the source of truth; the bank
    // entry's is a copy that can drift (P-015 algorithms index). Type only
    // decides the walk tag when the entry has no explicit tag and is not
    // hard/olympiad (tags.js practiceOf), so the file is read only then (or
    // when the chapter lookup below needs it anyway): one load serves both.
    const rows = await Promise.all(entries.map(async (e) => {
      const r = raw.get(e.ref);
      const afterLesson = typeof r?.afterLesson === 'string' && r.afterLesson.trim() ? r.afterLesson.trim() : null;
      let chapterId = r?.chapterId || (chapterIds.length === 1 ? chapterIds[0] : null);
      const needChapter = !chapterId && !afterLesson && chapterIds.length > 1;
      // No type on the entry: read the file anyway, so a never-walk type (decision-problem@1) cannot slip in.
      const typeMatters = !e.type || (!PRACTICE_TAGS.includes(r?.practice) && !/^(hard|olympiad)$/.test(e.difficulty || ''));
      let type = e.type;
      let skills = Array.isArray(r?.skills) ? r.skills.filter((s) => typeof s === 'string' && s) : null;
      if ((needChapter || typeMatters) && B.loadQuestionDetail) {
        let detail = null;
        try { detail = await B.loadQuestionDetail(e.ref, e.bundleId); } catch { /* leave as is */ }
        if (needChapter) chapterId = detail?.chapterId || null;
        if (typeof detail?.type === 'string' && detail.type) {
          if (e.type && detail.type !== e.type) warnTypeMismatch(e, detail.type);
          type = detail.type;
        }
        if (!skills && Array.isArray(detail?.skills)) {
          skills = detail.skills.filter((s) => typeof s === 'string' && s);
        }
      }
      return { e, r, afterLesson, chapterId, type, skills };
    }));
    for (const { e, r, afterLesson, chapterId, type, skills } of rows) {
      const entry = {
        questionKey: keyOf(e.bundleId, e.ref),
        bundleId: e.bundleId,
        ref: e.ref,
        chapterId,
        topicId: e.topicId ?? null,
        difficulty: e.difficulty ?? null,
        estimatedTimeSec: e.estimatedTimeSec,
        source: 'bank',
        type,
        weight: e.weight,
        afterLesson,
        practice: practiceOf({ practice: r?.practice, difficulty: e.difficulty, type }),
      };
      if (skills && skills.length) entry.skills = skills;
      out.push(entry);
    }
  }
  return out;
}

/**
 * Graded questions of completed lessons. A lesson lists them as
 * `blocks[].blockRef` pointing at a question JSON (type in the question
 * registry, e.g. 'mcq-single@2'); other blockRefs are lesson blocks and are
 * skipped. Inline blocks have no file ref, so TestEngine cannot run them and
 * they are skipped too. The question inherits the lesson's chapterId
 * (its own, if it has one, wins) and the lesson's first topicId.
 *
 * @param {object[]} lessonRows completed lessonProgress rows ({lessonId, bundleId})
 * @param {{loadJSON?:Function, resolveRef?:Function, questionTypes?:Set<string>}} deps
 */
// Module-level memo so repeated plan loads (card re-renders, sync/look events)
// don't re-fetch every block of every completed lesson. Skipped when a caller
// injects its own loadJSON (tests). Values are promises; null = not a usable
// question (missing file, non-question block). Cleared on reload.
const _lessonMemo = new Map(); // lessonId -> Promise<lesson|null>
const _refMemo = new Map();    // bundleId::ref -> Promise<question|null>
const memo = (m, k, make, on) => {
  if (!on) return make();
  if (!m.has(k)) m.set(k, make());
  return m.get(k);
};

export async function loadLessonPool(lessonRows, deps = {}) {
  const useMemo = !deps.loadJSON;
  const loadJSON = deps.loadJSON || (await import('../ContentLoader.js')).ContentLoader.loadJSON.bind((await import('../ContentLoader.js')).ContentLoader);
  const CSM = deps.resolveRef ? null : (await import('../CourseSourceManager.js')).CourseSourceManager;
  const resolveRef = deps.resolveRef || CSM.resolveRef.bind(CSM);
  let types = deps.questionTypes;
  if (!types) {
    const reg = await loadJSON('/registry/questions.json');
    types = new Set(Object.keys(reg?.questions || {}));
  }
  const jsonPath = (p) => (p.endsWith('.json') ? p : `${p}.json`);
  const out = [];
  const seen = new Set();
  for (const row of lessonRows || []) {
    if (!row?.completed) continue;
    // Older rows carry no bundleId; without one a bundle-relative blockRef
    // resolves against the server root and 404s.
    const bundleId = row.bundleId || bundleOfLessonId(row.lessonId);
    let lesson;
    try {
      const base = String(row.lessonId).replace(':', '/');
      const p = base.startsWith('/') ? base : (base.startsWith('content/') ? `/${base}` : `/content/${base}`);
      lesson = await memo(_lessonMemo, `${bundleId}::${p}`,
        () => loadJSON(jsonPath(p), { silent: true }).catch(() => null), useMemo);
      if (!lesson) continue;
    } catch { continue; }
    const topicId = lesson?.topicIds?.[0] ?? lesson?.topicId ?? null;
    // One question file -> one pool entry (de-duplicated by key). `priority`
    // marks a compressed slide's challenge; it also upgrades an entry already
    // added from the lesson's own blocks.
    const addQuestion = async (ref, priority) => {
      if (!ref || typeof ref !== 'string') return;
      const key = keyOf(bundleId, ref);
      if (seen.has(key)) {
        if (priority) { const ex = out.find((o) => o.questionKey === key); if (ex) ex.priority = priority; }
        return;
      }
      let q;
      try {
        q = await memo(_refMemo, key,
          () => loadJSON(jsonPath(resolveRef(ref, bundleId)), { silent: true }).catch(() => null), useMemo);
      } catch { return; }
      if (!q || !types.has(q.type)) return;
      seen.add(key);
      const entry = {
        questionKey: key,
        bundleId: bundleId ?? null,
        ref,
        chapterId: q.chapterId ?? lesson.chapterId ?? null,
        topicId: q.topicId ?? topicId,
        difficulty: q.difficulty ?? null,
        estimatedTimeSec: q.estimatedTimeSec,
        source: 'lesson',
        type: q.type,
        weight: q.weight,
        lessonId: row.lessonId,
        practice: practiceOf({ difficulty: q.difficulty, type: q.type }),
      };
      if (Array.isArray(q.skills) && q.skills.length) {
        const cleanSkills = q.skills.filter((s) => typeof s === 'string' && s);
        if (cleanSkills.length) entry.skills = cleanSkills;
      }
      if (priority) entry.priority = priority;
      out.push(entry);
    };
    for (const b of lesson?.blocks || []) {
      await addQuestion(typeof b === 'string' ? b : b?.blockRef);
    }
    // Detours the learner actually entered (row.seenDetours): their question
    // blockRefs join the pool, never before they were seen.
    for (const dref of Array.isArray(row.seenDetours) ? row.seenDetours : []) {
      if (!dref || typeof dref !== 'string') continue;
      let det = null;
      try {
        det = await memo(_refMemo, keyOf(bundleId, `detour:${dref}`),
          () => loadJSON(jsonPath(resolveRef(dref, bundleId)), { silent: true }).catch(() => null), useMemo);
      } catch { /* skip */ }
      for (const b of Array.isArray(det?.blocks) ? det.blocks.slice(0, 4) : []) {
        await addQuestion(typeof b === 'string' ? b : b?.blockRef);
      }
    }
    // Compressed slides (row.compressed = spine ids): their challenge question
    // is the evidence the idea was learned, so it is prioritised in practice.
    const compressed = new Set(Array.isArray(row.compressed) ? row.compressed : []);
    if (compressed.size) {
      for (const b of lesson?.blocks || []) {
        const id = b?.id ?? b?.blockRef ?? (typeof b === 'string' ? b : null);
        if (b && typeof b === 'object' && b.challenge && id != null && compressed.has(id)) await addQuestion(b.challenge, 'high');
      }
    }
  }
  return out;
}

/** Bank + lesson pool; a failure in either half leaves the other intact. */
export async function buildPool(lessonRows, deps = {}) {
  const [bank, lesson] = await Promise.all([
    loadBankPool(deps).catch(() => []),
    loadLessonPool(lessonRows, deps).catch(() => []),
  ]);
  return [...bank, ...lesson];
}

/**
 * P-142 bank first for the auto daily/weekly plan: drops the lesson questions
 * of lessons a bank of the same course covers (eligibility.js
 * dropBankedLessonQuestions), unless that course's manifest.json sets
 * `practice.bankFirst: false`. Manifests are read only for bundles that have
 * lesson entries; a manifest that fails to load counts as the default (on).
 * deps.loadManifest(bundleId) is injectable (tests).
 */
export async function applyBankFirst(pool, coverage, lessonRows, deps = {}) {
  if (!Array.isArray(pool) || !pool.some((e) => e?.source === 'bank')) return pool || [];
  const load = deps.loadManifest || (await import('../courseManifest.js')).loadCourseManifest;
  const bundles = [...new Set(pool.filter((e) => e?.source === 'lesson').map((e) => e.bundleId || bundleOfLessonId(e.lessonId)).filter(Boolean))];
  const on = new Map(await Promise.all(bundles.map(async (b) => {
    let m = null;
    try { m = await load(b); } catch { /* default */ }
    return [b, bankFirstOf(m)];
  })));
  return dropBankedLessonQuestions(pool, coverage, lessonRows, (b) => on.get(b) !== false);
}
