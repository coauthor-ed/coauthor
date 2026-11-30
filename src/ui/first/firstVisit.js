/**
 * First-visit gate and "Continue in the actual lesson" (landing revamp).
 *
 * A returning learner is a device with meta onboarding_complete, meta
 * learning_started (set when a lesson is opened for real), meta teach_mode,
 * or the console role. Everyone else on the home route gets the first
 * screen. Nothing here depends on "has a profile":
 * AuthService.getCurrentUser() auto-creates one.
 */
import { appUrl } from '../../core/basePath.js';

export const DB_NAME = 'CoAuthor';
export const LEARNING_STARTED = 'learning_started';
const RETURNING_KEYS = ['onboarding_complete', LEARNING_STARTED, 'teach_mode'];

/** The hash names the home route (empty, '#', '#/', or '#/?...'). */
export function isHomeHash(hash = window.location.hash) {
  const h = String(hash || '').replace(/^#/, '').split('?')[0];
  return h === '' || h === '/';
}

/**
 * Does this device's CoAuthor database exist? Opening it with no version
 * would CREATE an empty v1 database and break the migrations, so only
 * indexedDB.databases() is asked. null = cannot tell (older Firefox).
 */
export async function hasDatabase() {
  try {
    if (typeof indexedDB === 'undefined' || typeof indexedDB.databases !== 'function') return null;
    const list = await indexedDB.databases();
    return list.some((d) => d && d.name === DB_NAME);
  } catch {
    return null;
  }
}

/** true when this device has started learning (or is a console / teaching phone). */
export async function isReturning() {
  const exists = await hasDatabase();
  if (exists === false) return false;
  const { ProgressStore } = await import('../../core/ProgressStore.js');
  const rows = await Promise.all(RETURNING_KEYS.map((k) => ProgressStore.get('meta', k).catch(() => null)));
  if (rows.some((r) => !!r?.value)) return true;
  const { DeviceRole } = await import('../../core/deviceRole.js');
  return (await DeviceRole.get()) === 'console';
}

/** Marks the device as a returning learner (home becomes the shelf). */
export async function markLearningStarted() {
  const { ProgressStore } = await import('../../core/ProgressStore.js');
  const row = await ProgressStore.get('meta', LEARNING_STARTED).catch(() => null);
  if (row?.value) return;
  await ProgressStore.put('meta', { key: LEARNING_STARTED, value: Date.now() });
}

export const LANDING_SOURCES = 'landing_sources';

/**
 * Remembers a source added by Continue, not by the learner (D54): home
 * keeps it off the shelf, even for a profile with no enrolment rows (which
 * otherwise sees, and backfills, every added source), until it is enrolled.
 */
async function noteLandingSource(bundleId) {
  if (!bundleId) return;
  const { ProgressStore } = await import('../../core/ProgressStore.js');
  const row = await ProgressStore.get('meta', LANDING_SOURCES).catch(() => null);
  const list = Array.isArray(row?.value) ? row.value : [];
  if (!list.includes(bundleId)) await ProgressStore.put('meta', { key: LANDING_SOURCES, value: [...list, bundleId] });
}

export const TRIED_LESSON = 'tried_lesson';

/** Plain English text of an i18n field ({ en } or a string). */
function enText(v) {
  return typeof v === 'string' ? v : (v?.en || '');
}

/**
 * Remembers the lesson Continue opened (D56) so the empty-shelf card can
 * offer "Add <course> to your shelf". meta is key/value: no schema change.
 */
async function noteTriedLesson(row, cont) {
  if (!row?.bundleId) return;
  try {
    const { ProgressStore } = await import('../../core/ProgressStore.js');
    await ProgressStore.put('meta', { key: TRIED_LESSON, value: {
      bundleId: row.bundleId,
      lessonId: `content/courses/${row.bundleId}/${cont.lesson}`,
      courseTitle: enText(row.manifest?.title),
      lessonTitle: enText(cont.title),
    } });
  } catch { /* best-effort: the lesson still opens */ }
}

/** The lesson route for a card's `continue` entry. */
export function lessonRoute(bundleId, cont) {
  const base = `content/courses/${bundleId}/`;
  const mod = cont.module ? `?module=${base}${cont.module}` : '';
  return `#/lesson/${base}${cont.lesson}${mod}`;
}

/**
 * Registers the live course's source (no onboarding; the lesson cannot load
 * without it), marks learning started and opens the lesson. It does NOT
 * enrol (D54): the course reaches the shelf only when the learner or a
 * parent adds it. Throws on a network failure (the caller shows a retry).
 * Returns the route it opened.
 */
export async function continueToLesson(cont, { tryId = '' } = {}) {
  if (!cont?.manifestUrl || !cont?.lesson) throw new Error('This card has no lesson to continue in.');
  const { CourseSourceManager } = await import('../../core/CourseSourceManager.js');
  await CourseSourceManager.init();
  const sources = await CourseSourceManager.listSources();
  let row = sources.find((r) => r.sourceUrl === cont.manifestUrl);
  if (!row) {
    row = await CourseSourceManager.addSource(cont.manifestUrl);
    await noteLandingSource(row.bundleId);
  }
  await noteTriedLesson(row, cont);
  await markLearningStarted();
  let route = lessonRoute(row.bundleId, cont);
  // landing.json continue.fromStart: the slide after the copied ones leans on unseen earlier slides.
  const next = tryId && cont.fromStart !== true ? await slideAfterTry(row.bundleId, cont, tryId) : -1;
  if (next > 0) route += `${route.includes('?') ? '&' : '?'}block=${next}`;
  window.location.hash = route;
  return route;
}

/** A block ref's file name without .json ('blocks/L06/blk-l06-s02.json' -> 'blk-l06-s02'). */
function refName(ref) {
  return String(ref || '').split('/').pop().replace(/\.json$/, '');
}

/**
 * Where Continue picks up (D59, 15-audit #16): the live lesson's slide after
 * the last of its slides the try lesson copied (try block files keep the
 * source block's file name). -1 when it cannot tell (a flow lesson, a
 * failed fetch, no shared slide, or the try ended on the last slide): the
 * lesson then opens at its first slide as before.
 */
async function slideAfterTry(bundleId, cont, tryId) {
  try {
    const tryLesson = tryP.get(tryId) || fetch(appUrl(`showcase/lessons/try-${tryId}/lesson.json`)).then((r) => (r.ok ? r.json() : null));
    const [mod, { ContentLoader }, tryData] = await Promise.all([
      import('../../core/lessonEntries.js'),
      import('../../core/ContentLoader.js'),
      tryLesson,
    ]);
    const names = new Set((tryData?.blocks || []).map((b) => refName(typeof b === 'string' ? b : b?.blockRef)).filter(Boolean));
    if (!names.size) return -1;
    const live = mod.normalizeLessonData(await ContentLoader.loadJSON(mod.lessonJsonPath(`content/courses/${bundleId}/${cont.lesson}`)));
    if (!live || mod.isFlowLesson(live) || !Array.isArray(live.blocks)) return -1;
    let last = -1;
    live.blocks.forEach((b, i) => { if (b?.blockRef && names.has(refName(b.blockRef))) last = i; });
    return last >= 0 && last + 1 < live.blocks.length ? last + 1 : -1;
  } catch {
    return -1;
  }
}

let landingP = null;
/**
 * showcase/landing.json, fetched once: app.js starts it on the first-screen
 * path before <first-screen>'s own code arrives; a failure clears it so a
 * later call retries. landing.json sits at the showcase root, which the
 * bundle resolver does not map (it only maps lessons/, questions/, ...).
 */
export function landingConfig() {
  if (!landingP) {
    landingP = fetch(appUrl('showcase/landing.json')).then((res) => {
      if (!res.ok) throw new Error('landing.json ' + res.status);
      return res.json();
    });
    landingP.catch(() => { landingP = null; });
  }
  return landingP;
}

const cardP = new Map();
/**
 * Card item JSON (e.g. 'questions/landing-mw2'), fetched straight from
 * showcase/ as soon as landing.json names it (brief 02f). ContentLoader would
 * first wait on CourseSourceManager.init(), i.e. the whole IndexedDB
 * migration chain, which delayed card 1's stem by about 2 s on a slow phone.
 * Same draft rule as ContentLoader. Taken once by cardData().
 */
export function prefetchCard(item) {
  if (!item || cardP.has(item)) return;
  const p = fetch(appUrl(`showcase/${item}.json`), { cache: 'no-cache' }).then((res) => {
    if (!res.ok) throw new Error(item + ' ' + res.status);
    return res.json();
  }).then((data) => {
    if (data?.authoring?.status === 'ai-draft') throw new Error(item + ' is a draft');
    return data;
  });
  p.catch(() => {});
  cardP.set(item, p);
}

/** The prefetched item if any (a failed prefetch falls back), else fallback(item). */
export function cardData(item, fallback) {
  const p = cardP.get(item);
  if (!p) return fallback(item);
  cardP.delete(item);
  return p.catch(() => fallback(item));
}

/** The showcase mini-lesson id for a first-screen card ('try-' + card.id). */
export function tryLessonPath(card) {
  const id = typeof card === 'string' ? card : card?.id;
  return `content/courses/coauthor-showcase/lessons/try-${id}/lesson.json`;
}

/** Hash route that opens a card's mini-lesson full page (no module, no enrolment). */
export function tryRoute(card) {
  return `#/lesson/${tryLessonPath(card)}`;
}

/** The card id a lesson id names, or '' when it is not a showcase mini-lesson. */
export function tryCardId(lessonId) {
  const m = /coauthor-showcase\/lessons\/try-([^/]+)\//.exec(String(lessonId || ''));
  return m ? m[1] : '';
}

let playerP = null;
const tryP = new Map();
const deepP = new Map(); // card id -> deep warm-up promise
const deepEntries = new Map(); // card id -> slide entries (for the pass through the worker)
const DEEP_FIRST = 2;
let firstDeepDone = null;
const firstDeep = new Promise((r) => { firstDeepDone = r; });
const firstDeepList = [];

function noteFirstDeep(p) {
  if (firstDeepList.length >= DEEP_FIRST) return;
  firstDeepList.push(p);
  if (firstDeepList.length === DEEP_FIRST) Promise.allSettled(firstDeepList).then(() => firstDeepDone());
}

/**
 * Resolves once the first two cards' light warm-ups settled (player code +
 * mini-lesson JSON), or after `capMs`: app.js registers the service worker
 * then (D55). The deep walk (plugins, sims) waits for that worker (D59), so
 * it runs once, through the worker's caches, instead of twice.
 */
export function firstWarmSettled(capMs = 15000) {
  return Promise.race([firstDeep, new Promise((r) => setTimeout(r, capMs))]);
}

/**
 * Deep warm-up of one card (D55): every slide's block/question JSON, media,
 * plugin and simulation modules, through OfflinePrefetcher.warmDeep (the
 * same walk a lesson open makes). Once a worker controls the page the same
 * walk runs again without imports, so its caches hold the files offline.
 */
function warmDeep(id, lessonP) {
  if (deepP.has(id)) return deepP.get(id);
  noteFirstDeep(Promise.resolve(lessonP).catch(() => {}));
  const p = (async () => {
    const [{ OfflinePrefetcher, slowConnection }, entriesMod] = await Promise.all([
      import('../../core/OfflinePrefetcher.js'),
      import('../../core/lessonEntries.js'),
    ]);
    if (slowConnection()) return;
    const [data, { SHOWCASE_BUNDLE }] = await Promise.all([lessonP, import('../../core/ShowcaseService.js')]);
    const entries = entriesMod.allBlockEntries(entriesMod.normalizeLessonData(data), SHOWCASE_BUNDLE);
    const sw = await workerControls();
    await OfflinePrefetcher.warmDeep(entries);
    // No worker yet (it took longer than the cap): a later controllerchange walks these again.
    if (!sw && !navigator.serviceWorker?.controller) deepEntries.set(id, entries);
  })().catch(() => { deepP.delete(id); });
  deepP.set(id, p);
  return p;
}

/**
 * Resolves true once a service worker controls the page, false at once
 * where there is none to wait for, or false after `capMs` (D59: the deep
 * walk goes through the worker, so its files are fetched once and kept).
 */
function workerControls(capMs = 20000) {
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : null;
  if (!sw || typeof caches === 'undefined') return Promise.resolve(false);
  if (sw.controller) return Promise.resolve(true);
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve(false), capMs);
    sw.addEventListener('controllerchange', () => { clearTimeout(t); resolve(true); }, { once: true });
  });
}

// The worker took control after some deep warm-ups ran: walk them again through it.
if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!deepEntries.size) return;
    import('../../core/OfflinePrefetcher.js').then(({ OfflinePrefetcher }) => {
      for (const entries of deepEntries.values()) OfflinePrefetcher.warmDeep(entries, { imports: false });
    }).catch(() => {});
  }, { once: true });
}

/**
 * Idempotent warm-up for a card's mini-lesson: imports the lesson player
 * chain once (shell, session view, engine), prefetches the mini-lesson
 * JSON once per card, then deep-warms its slides (warmDeep above; skipped
 * on Save-Data and 2g). Never loads the coach model. Errors are swallowed;
 * openTry() still works, only slower. Resolves with the player chain.
 */
export function warmTry(card) {
  if (!playerP) {
    playerP = Promise.all([
      import('../AppShell.js'),
      import('../Router.js'),
      import('../views/LessonSession.js'),
      import('../../engines/lesson/LessonEngine.js'),
    ]);
    playerP.catch(() => { playerP = null; });
  }
  const id = typeof card === 'string' ? card : card?.id;
  if (id && !tryP.has(id)) {
    const p = fetch(appUrl(`showcase/lessons/try-${id}/lesson.json`)).then((res) => {
      if (!res.ok) throw new Error('try-' + id + ' ' + res.status);
      return res.json();
    });
    p.catch(() => { tryP.delete(id); });
    tryP.set(id, p);
  }
  if (id && tryP.has(id)) warmDeep(id, playerP.then(() => tryP.get(id)));
  return playerP;
}

/** Opens a card's mini-lesson full page. Back on its last screen returns to '#/'. */
export function openTry(card) {
  warmTry(card);
  const route = tryRoute(card);
  window.location.hash = route;
  return route;
}
