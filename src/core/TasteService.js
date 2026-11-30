/**
 * TasteService.js - the "taste" route (#/taste, P-150): a few real slides of a
 * course module, played before the course is added. Pure: no DOM, no fetch,
 * no storage, so Discover, the taste view and tools/publish/make-landing.mjs
 * (Node) share one reading. The view (src/ui/views/TasteView.js) does the
 * fetching and mounting.
 *
 * Link contract (same param shape as #/add, so the two links are symmetric):
 *   <engine>#/taste?src=<encodeURIComponent(bundle base URL)>&module=<module JSON id>[&lesson=<lesson id>]
 *
 * Which slides:
 *  1. The manifest's showcase field "taste" (readShowcase().taste, see
 *     showcaseMeta.js): its list for this module id, else its plain list,
 *     in order, at most 7.
 *  2. Otherwise: the chosen lesson (the "lesson" param, else the module's
 *     first lesson), its opening run of up to 6 slides, plus the first slide
 *     of that lesson with a simulation when the run has none.
 * Draft content stays hidden: every slide still loads through ContentLoader.
 */

export const TASTE_RUN = 6;
export const TASTE_MIN = 4;
export const TASTE_MAX = 7;

const SAFE_ID = /^[A-Za-z0-9._-]{1,120}$/;
const SAFE_REF = /^(?!.*\.\.)[A-Za-z0-9._/-]{1,240}\.json$/;

/**
 * The #/taste link. Relative ("#/taste?...") unless `engine` (the engine's
 * absolute address ending in "/") is given, as make-landing.mjs needs.
 * @param {string} src bundle base URL (the folder of bundle-manifest.json or manifest.json)
 * @param {string} moduleId module JSON id
 * @param {string} [lessonId] lesson id (file name without .json, or its JSON id)
 * @param {{ engine?: string }} [opts]
 */
export function tasteUrl(src, moduleId, lessonId = null, { engine = '' } = {}) {
  const m = moduleId ? `&module=${encodeURIComponent(moduleId)}` : '';
  const l = lessonId ? `&lesson=${encodeURIComponent(lessonId)}` : '';
  return `${engine}#/taste?src=${encodeURIComponent(String(src || ''))}${m}${l}`;
}

/** A lesson or module id from a link: plain characters only, else null. */
export function cleanId(raw) {
  const s = String(raw ?? '').trim();
  return SAFE_ID.test(s) ? s : null;
}

/** A bundle-relative .json ref (no scheme, no "..", no leading slash), else null. */
export function safeRef(ref) {
  const s = String(ref ?? '').trim().replace(/^\.\//, '');
  return SAFE_REF.test(s) && !s.startsWith('/') ? s : null;
}

/** A lesson's blocks as [{ blockRef } | inline block], bare strings normalised (LessonEngine does the same). */
export function lessonEntries(lesson) {
  const blocks = Array.isArray(lesson?.blocks) ? lesson.blocks : [];
  return blocks
    .map((b) => (typeof b === 'string' ? { blockRef: b } : b))
    .filter((b) => b && typeof b === 'object' && (typeof b.blockRef === 'string' || typeof b.type === 'string'));
}

/** Whether a block or question JSON carries a live simulation (simulation.src, or a top-level scene src). */
export function hasSimulation(block) {
  if (!block || typeof block !== 'object') return false;
  const sim = block.simulation;
  if (sim && typeof sim === 'object' && typeof sim.src === 'string' && sim.src.trim()) return true;
  if (typeof block.src === 'string' && /\.m?js$/i.test(block.src.trim())) return true;
  const inner = block.data;
  return !!(inner && typeof inner === 'object' && inner !== block && hasSimulation(inner));
}

/** The lesson refs of a module JSON, in order. */
export function moduleLessonRefs(module) {
  const list = Array.isArray(module?.lessons) ? module.lessons : [];
  return list
    .map((l) => safeRef(typeof l === 'string' ? l : (l?.lessonRef || l?.ref)))
    .filter(Boolean);
}

/** The lesson's id from its ref: the file name without .json. */
export function lessonIdOfRef(ref) {
  return String(ref || '').split('/').pop().replace(/\.json$/i, '');
}

/**
 * The ref of the lesson a link names, by file name first. null when the
 * module has no such file name (the caller may then match loaded lesson ids).
 * No lessonId: the module's first lesson.
 */
export function lessonRefFor(module, lessonId = null) {
  const refs = moduleLessonRefs(module);
  if (!lessonId) return refs[0] || null;
  return refs.find((r) => lessonIdOfRef(r) === lessonId) || null;
}

/**
 * The curated taste of a module, from readShowcase().taste: its own list,
 * else the plain list. [] when none.
 * @param {{ all: string[], byModule: Record<string,string[]> } | null} taste
 */
export function curatedTaste(taste, moduleId) {
  if (!taste || typeof taste !== 'object') return [];
  const own = moduleId && taste.byModule && Array.isArray(taste.byModule[moduleId]) ? taste.byModule[moduleId] : null;
  const list = own && own.length ? own : (Array.isArray(taste.all) ? taste.all : []);
  return list.map(safeRef).filter(Boolean).slice(0, TASTE_MAX);
}

/**
 * The automatic pick over one lesson, one probe at a time, so the caller
 * loads only the slides it needs:
 *   simFlags[i] true/false once slide i is loaded (and missing before);
 *   failed[i] true when slide i could not load (draft, 404): never picked.
 * Returns { indices, probe }: probe is the next slide index to load, or null
 * when the pick is final. Call again with the new flag until probe is null.
 * @param {number} count slides in the lesson
 * @param {Array<boolean|undefined>} simFlags
 * @param {{ run?: number, failed?: Array<boolean> }} [opts]
 */
export function autoPick(count, simFlags = [], { run = TASTE_RUN, failed = [] } = {}) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  const opening = [];
  let i = 0;
  // The opening run: the first `run` slides that load.
  for (; i < n && opening.length < run; i++) {
    if (failed[i]) continue;
    if (simFlags[i] === undefined) return { indices: opening, probe: i };
    opening.push(i);
  }
  if (opening.some((k) => simFlags[k] === true)) return { indices: opening, probe: null };
  // None of the run has a simulation: the first later slide that does.
  for (; i < n; i++) {
    if (failed[i]) continue;
    if (simFlags[i] === undefined) return { indices: opening, probe: i };
    if (simFlags[i] === true) return { indices: [...opening, i], probe: null };
  }
  return { indices: opening, probe: null };
}

/** The "slide n of N" label. */
export function slideLabel(index, total) {
  const n = Math.max(0, Number(total) || 0);
  return n ? `Slide ${Math.min(n, Math.max(1, index + 1))} of ${n}` : '';
}
