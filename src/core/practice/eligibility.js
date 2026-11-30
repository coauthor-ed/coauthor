/**
 * Which questions may appear in auto practice. Pure; no I/O.
 * Rule v1 (docs/practice-scheduling.md): a question is eligible when its
 * chapterId is covered by a completed lesson, or when it is a graded
 * question of a completed lesson (source 'lesson').
 *
 * A chapterId containing '/' (e.g. 'epi-analytical/ch2') is course-local: it
 * only matches within the same bundle. Any other id comes from the shared
 * curriculum.json and matches across bundles/repos.
 *
 * Q-109: a bank entry with `afterLesson` (a bundle-relative lesson path as in
 * manifest.json `lessons`, e.g. 'lessons/les-05.json') is released by that
 * lesson alone: eligible once it is completed in the same bundle, and NOT
 * before, whatever its chapterId says (otherwise finishing lesson 1 would
 * release the whole chapter's bank). Entries without it keep the chapter rule.
 *
 * Bank `purpose` (Q-109): absent = 'exam-prep'. Daily/weekly practice and the
 * parent's practice-test builder use only 'exam-prep' banks; any other value
 * is left for a future feature and skipped quietly.
 */

export const DEFAULT_BANK_PURPOSE = 'exam-prep';

/** A bank index's purpose ('exam-prep' when absent or blank). */
export function bankPurpose(bank) {
  const p = bank && typeof bank.purpose === 'string' ? bank.purpose.trim() : '';
  return p || DEFAULT_BANK_PURPOSE;
}

/** True when practice (and the practice-test builder) may draw from this bank. */
export function isPracticeBank(bank) {
  return bankPurpose(bank) === DEFAULT_BANK_PURPOSE;
}

/**
 * One lesson path in the bundle-relative form manifest.json `lessons` uses,
 * minus '.json', so 'lessons/les-05.json', '/content/courses/b/lessons/les-05'
 * and the legacy 'courses:b/lessons/les-05' all compare equal. `bundleId`
 * strips the 'courses/<bundleId>/' prefix when present.
 */
export function lessonKey(path, bundleId = null) {
  if (typeof path !== 'string' || !path.trim()) return null;
  let s = path.trim().replace(':', '/').replace(/^\/+/, '').replace(/^content\//, '');
  if (bundleId && s.startsWith(`courses/${bundleId}/`)) s = s.slice(`courses/${bundleId}/`.length);
  s = s.replace(/^\.\//, '').replace(/\.json$/, '');
  return s || null;
}

/** bundleId from a lessonId path ('.../courses/<bundleId>/lessons/...'), or null. */
export function bundleOfLessonId(lessonId) {
  const m = String(lessonId || '').match(/courses\/(.+?)\/lessons\//);
  return m ? m[1] : null;
}

/** True for a course-namespaced (course-local) chapter id. */
export function isNamespacedChapter(chapterId) {
  return typeof chapterId === 'string' && chapterId.includes('/');
}

/**
 * @param {Array<{lessonId:string, completed?:boolean, bundleId?:string|null,
 *   chapterId?:string|null, topicIds?:string[]}>} lessonProgressRows
 * @returns {{chapters:Set<string>, topics:Set<string>, lessons:Set<string>,
 *   bundles:Set<string>, chaptersByBundle:Map<string,Set<string>>,
 *   lessonsByBundle:Map<string,Set<string>>}}  lessonsByBundle holds lessonKey()s.
 */
export function completedCoverage(lessonProgressRows) {
  const chapters = new Set();
  const topics = new Set();
  const lessons = new Set();
  const bundles = new Set();
  const chaptersByBundle = new Map();
  const lessonsByBundle = new Map();
  for (const r of lessonProgressRows || []) {
    if (!r || !r.completed) continue;
    if (r.lessonId) {
      lessons.add(r.lessonId);
      const b = r.bundleId || bundleOfLessonId(r.lessonId);
      const k = b ? lessonKey(r.lessonId, b) : null;
      if (k) {
        if (!lessonsByBundle.has(b)) lessonsByBundle.set(b, new Set());
        lessonsByBundle.get(b).add(k);
      }
    }
    if (r.bundleId) bundles.add(r.bundleId);
    for (const t of r.topicIds || []) if (t) topics.add(t);
    if (r.chapterId) {
      chapters.add(r.chapterId);
      if (r.bundleId) {
        if (!chaptersByBundle.has(r.bundleId)) chaptersByBundle.set(r.bundleId, new Set());
        chaptersByBundle.get(r.bundleId).add(r.chapterId);
      }
    }
  }
  return { chapters, topics, lessons, bundles, chaptersByBundle, lessonsByBundle };
}

/**
 * @param {{chapterId?:string|null, bundleId?:string|null, source?:string,
 *   lessonId?:string|null, afterLesson?:string|null}} question  a pool entry
 * @param {ReturnType<typeof completedCoverage>} coverage
 */
export function isEligible(question, coverage) {
  if (!question || !coverage) return false;
  // Graded question of a completed lesson: eligible even without a chapterId.
  if (question.source === 'lesson' && question.lessonId && coverage.lessons.has(question.lessonId)) return true;
  // Released by one lesson of its own bundle (Q-109); the chapter rule does not apply.
  if (question.afterLesson) {
    const k = lessonKey(question.afterLesson, question.bundleId);
    return !!(k && question.bundleId && coverage.lessonsByBundle?.get(question.bundleId)?.has(k));
  }
  const ch = question.chapterId;
  if (!ch) return false;
  if (isNamespacedChapter(ch)) {
    if (!question.bundleId || !coverage.bundles.has(question.bundleId)) return false;
    const perBundle = coverage.chaptersByBundle?.get(question.bundleId);
    return !!perBundle && perBundle.has(ch);
  }
  return coverage.chapters.has(ch);
}

/**
 * P-142 bank first (manifest `practice.bankFirst`, default true): a course's
 * bank replaces its lesson questions in the auto daily/weekly plan, lesson by
 * lesson. A completed lesson's own questions (source 'lesson') are dropped
 * when an eligible bank entry of the SAME bundle that the walks can draw
 * (practice tag not 'test') is tied to that lesson: its `afterLesson` is the
 * lesson, or it has no afterLesson and its chapterId is the lesson's stamped
 * chapterId (the lessonProgress row's, else the entry's own). A lesson no
 * bank entry covers keeps its questions; a course with no bank keeps all.
 * Checks, surprise runs and parent-built tests do not call this.
 *
 * @param {object[]} pool  buildPool() entries
 * @param {ReturnType<typeof completedCoverage>} coverage
 * @param {object[]} lessonRows  lessonProgress rows (for the stamped chapterId)
 * @param {(bundleId:string|null)=>boolean} [isOn]  the course setting; default on
 */
export function dropBankedLessonQuestions(pool, coverage, lessonRows = [], isOn = () => true) {
  const list = Array.isArray(pool) ? pool : [];
  const lessons = new Map(); // bundleId -> Set<lessonKey>
  const chapters = new Map(); // bundleId -> Set<chapterId>
  const add = (m, b, v) => { if (!m.has(b)) m.set(b, new Set()); m.get(b).add(v); };
  for (const e of list) {
    if (e?.source !== 'bank' || !e.bundleId || e.practice === 'test' || !isEligible(e, coverage)) continue;
    if (e.afterLesson) { const k = lessonKey(e.afterLesson, e.bundleId); if (k) add(lessons, e.bundleId, k); }
    else if (e.chapterId) add(chapters, e.bundleId, e.chapterId);
  }
  if (!lessons.size && !chapters.size) return list;
  const rowChapter = new Map((lessonRows || []).filter((r) => r?.lessonId).map((r) => [r.lessonId, r.chapterId || null]));
  return list.filter((e) => {
    if (e?.source !== 'lesson' || !e.lessonId) return true;
    const b = e.bundleId || bundleOfLessonId(e.lessonId);
    if (!b || !isOn(b)) return true;
    const k = lessonKey(e.lessonId, b);
    if (k && lessons.get(b)?.has(k)) return false;
    const ch = rowChapter.get(e.lessonId) || e.chapterId || null;
    return !(ch && chapters.get(b)?.has(ch));
  });
}

/** The course setting from a manifest: false only when `practice.bankFirst === false`. */
export function bankFirstOf(manifest) {
  return !(manifest && manifest.practice && typeof manifest.practice === 'object' && manifest.practice.bankFirst === false);
}
