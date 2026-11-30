/**
 * modulePlan.js - module entry/end check logic (Q-135a S3, lesson spec
 * section 3). The shell (src/ui/components/thinking/ModuleCheck.js) only
 * renders; everything decided lives here and is pure, except the two
 * calibrationEvents helpers at the bottom (lazy store).
 *
 *   module.entryCheck = {
 *     questions: ['questions/q-1.json', ...],          // 1-5 bundle-relative refs (3 is the norm)
 *     compress:  { 'lessons/les-02.json': ['b-id', ...] } // slides a passed check lets the learner skip
 *   }
 * The CHECK, not the goal label, decides compression (learner choice alone
 * has near-zero effect). Compression is only ever "skip, with a challenge
 * question"; a failed challenge brings the slide back (LessonEngine).
 *
 * Events (calibrationEvents kind 'check'), data:
 *   { moduleId, phase: 'entry'|'end', score, total, guess?, goal?, compress? }
 */
import { Calibration } from './calibration.js';

export const MAX_CHECK_QUESTIONS = 5;
export const PASS_SHARE = 2 / 3;
export const GOALS = [
  { id: 'new', label: 'New to this' },
  { id: 'exam', label: 'Exam practice' },
];

const refKey = (s) => String(s || '').replace(/^\/+/, '');

/** A module's entryCheck, normalised; null when absent or unusable. */
export function entryCheckOf(moduleData) {
  const ec = moduleData && moduleData.entryCheck;
  if (!ec || typeof ec !== 'object') return null;
  const questions = (Array.isArray(ec.questions) ? ec.questions : [])
    .filter((q) => typeof q === 'string' && q.trim()).slice(0, MAX_CHECK_QUESTIONS);
  if (!questions.length) return null;
  const compress = {};
  if (ec.compress && typeof ec.compress === 'object') {
    for (const [lesson, ids] of Object.entries(ec.compress)) {
      const list = (Array.isArray(ids) ? ids : []).filter((x) => typeof x === 'string' && x);
      if (list.length) compress[lesson] = list;
    }
  }
  return { questions, compress };
}

/**
 * What a finished entry check decides. `results` = [{ correct }] in order.
 * @returns {{score, total, passed, compress}} compress = the authored map when
 *   passed (share >= 2/3), else {}. The goal label never changes it.
 */
export function planFromCheck(entryCheck, results) {
  const total = Math.max(1, (entryCheck?.questions || []).length);
  const score = (results || []).filter((r) => r && r.correct).length;
  const passed = score / total >= PASS_SHARE;
  return { score, total, passed, compress: passed ? { ...(entryCheck?.compress || {}) } : {} };
}

/** True when a lesson ref from the plan names this lesson id (suffix match, either way). */
export function sameLesson(planRef, lessonId) {
  const a = refKey(planRef), b = refKey(lessonId);
  return !!a && !!b && (a === b || a.endsWith(`/${b}`) || b.endsWith(`/${a}`));
}

/** Block ids to compress in one lesson, given a stored entry-check event's data. */
export function compressIdsFor(entryData, lessonId) {
  const map = entryData && entryData.compress;
  if (!map || typeof map !== 'object') return [];
  const out = [];
  for (const [ref, ids] of Object.entries(map)) if (sameLesson(ref, lessonId)) out.push(...ids);
  return [...new Set(out)];
}

/** The newest check event of a module/phase, or null. Rows are oldest-first. */
export function latestCheck(events, moduleId, phase) {
  let hit = null;
  for (const e of events || []) {
    if (e && e.kind === 'check' && e.data && e.data.moduleId === moduleId && e.data.phase === phase) hit = e;
  }
  return hit;
}

/** What the module card should offer now: 'entry' | 'end' | 'report' | null. */
export function nextStep(events, moduleId, { hasCheck, allLessonsDone }) {
  if (!hasCheck) return null;
  const entry = latestCheck(events, moduleId, 'entry');
  const end = latestCheck(events, moduleId, 'end');
  if (!entry) return 'entry';
  if (!end) return allLessonsDone ? 'end' : null;
  return 'report';
}

/**
 * "Did your plan work?" - facts only, built from the learner's own events.
 * Returns null when there is nothing to say (never an empty form).
 * @returns {null | { lines: string[], entry?, end?, expanded: number, compressed: number, surprises: number }}
 */
export function endReport(events, moduleId) {
  const entry = latestCheck(events, moduleId, 'entry');
  const end = latestCheck(events, moduleId, 'end');
  if (!entry || !end) return null;
  const compressedIds = new Set();
  for (const ids of Object.values(entry.data.compress || {})) for (const id of ids) compressedIds.add(id);
  const expandedIds = new Set();
  for (const e of events || []) {
    if (e.kind === 'fork' && e.data && e.data.path === 'compress' && e.data.phase === 'challenge' && e.data.correct === false
        && compressedIds.has(e.data.forkId ?? e.ref)) expandedIds.add(e.data.forkId ?? e.ref);
  }
  const surprises = (events || []).filter((e) => e.kind === 'surprise' && e.data && e.data.moduleId === moduleId).length;
  const lines = [];
  lines.push(`Your first check: ${entry.data.score} of ${entry.data.total}. Your last check: ${end.data.score} of ${end.data.total}.`);
  if (Number.isFinite(entry.data.guess)) lines.push(`You expected ${entry.data.guess} on the last check; you got ${end.data.score}.`);
  if (compressedIds.size) lines.push(`${expandedIds.size} of ${compressedIds.size} skipped ${compressedIds.size === 1 ? 'slide' : 'slides'} came back after a missed challenge.`);
  if (surprises) lines.push(`${surprises} ${surprises === 1 ? 'surprise' : 'surprises'} along the way.`);
  return { lines, entry: entry.data, end: end.data, expanded: expandedIds.size, compressed: compressedIds.size, surprises };
}

/** Write one check event (shell calls this; no logic of its own). */
export function recordCheck(profileId, moduleId, { bundleId, subject }, data) {
  return Calibration.record(profileId, 'check', { bundleId, subject, ref: moduleId, data: { moduleId, ...data } });
}

/** All check events of a profile for one module, oldest first. */
export async function loadChecks(profileId, moduleId) {
  const rows = await Calibration.list(profileId);
  return rows.filter((e) => (e.kind === 'check' && e.data?.moduleId === moduleId)
    || (e.kind === 'fork' && e.data?.path === 'compress') || e.kind === 'surprise');
}
