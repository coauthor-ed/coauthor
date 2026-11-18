import { CourseSourceManager } from './CourseSourceManager.js';
import { needsNewerEngine } from './engineVersion.js';

/**
 * A course bundle's manifest.json, fetched once per bundle per page load and
 * shared by whoever needs a bundle-level setting while a course is open
 * (LookManager.followBundle(): bundle.json "accent" and "look").
 * Resolves null for no bundle, a 404, a network error or bad JSON; never
 * throws.
 */
const _cache = new Map(); // bundleId -> Promise<object|null>

export function loadCourseManifest(bundleId) {
  if (!bundleId) return Promise.resolve(null);
  if (!_cache.has(bundleId)) {
    _cache.set(bundleId, (async () => {
      try {
        await CourseSourceManager.init();
        const res = await fetch(CourseSourceManager.resolveRef('manifest.json', bundleId));
        return res.ok ? await res.json() : null;
      } catch {
        return null;
      }
    })());
  }
  return _cache.get(bundleId);
}

/**
 * Engine version gate (P0-2): true when this bundle's manifest, or the given
 * module JSON, asks for a newer engine than the one running. Views then show
 * <needs-update-notice> instead of content. Never throws.
 */
export async function bundleNeedsNewerEngine(bundleId, moduleData = null) {
  if (moduleData && needsNewerEngine(moduleData)) return true;
  return needsNewerEngine(await loadCourseManifest(bundleId));
}

/* ------------------------------------------------------- chapter labels */

const _chapterCache = new Map(); // bundleId -> Promise<Map chapterId -> title>

/**
 * chapterId -> chapter title from a course's own modules (module JSON
 * `chapterId` + `title`), for course-local ids such as
 * "analytical-epidemiology/ch1" that curriculum.json does not list. The
 * first module of a chapter names it. Never throws; empty Map on failure.
 */
export function courseChapterTitles(bundleId) {
  if (!bundleId) return Promise.resolve(new Map());
  if (!_chapterCache.has(bundleId)) {
    _chapterCache.set(bundleId, (async () => {
      const out = new Map();
      const manifest = await loadCourseManifest(bundleId);
      const refs = (manifest?.modules || []).map((m) => (typeof m === 'string' ? m : m?.ref || m?.path)).filter(Boolean);
      const mods = await Promise.all(refs.map(async (ref) => {
        try {
          const res = await fetch(CourseSourceManager.resolveRef(ref, bundleId));
          return res.ok ? await res.json() : null;
        } catch { return null; }
      }));
      for (const m of mods) {
        const t = typeof m?.title === 'string' ? m.title : m?.title?.en;
        if (m?.chapterId && t && !out.has(m.chapterId)) out.set(m.chapterId, t);
      }
      return out;
    })());
  }
  return _chapterCache.get(bundleId);
}

/**
 * A readable fallback for a chapter id nothing names: "x/ch1" and "ch-1"
 * become "Chapter 1"; anything else loses its prefix and dashes
 * ("iesc1-ch2" stays recognisable as "Iesc1 ch2").
 */
export function tidyChapterId(id) {
  const last = String(id ?? '').split('/').pop().trim();
  const n = last.match(/^(?:ch|chap|chapter)[-_ ]?(\d+)$/i);
  if (n) return `Chapter ${Number(n[1])}`;
  const s = last.replace(/[-_]+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Short labels for chapter ids, for practice chips and lamp rows:
 * curriculum.json for shared ids, the course's module title for
 * course-local ids, then the title of the course the id is prefixed
 * with, else tidyChapterId(). bundleIds: the courses the
 * questions come from. Resolves Map chapterId -> label; never throws.
 */
export async function chapterLabels(chapterIds, bundleIds = []) {
  const ids = [...new Set((chapterIds || []).filter(Boolean))];
  const out = new Map();
  if (!ids.length) return out;
  const bundles = [...new Set((bundleIds || []).filter(Boolean))];
  const curriculum = new Map();
  if (ids.some((c) => !String(c).includes('/'))) {
    try {
      const { ContentLoader } = await import('./ContentLoader.js');
      const cur = await ContentLoader.loadJSON('/content/curriculum.json');
      for (const sub of cur?.subjects || []) for (const ch of sub.chapters || []) curriculum.set(ch.id, ch.name?.en || ch.name);
    } catch { /* ids only */ }
  }
  // Module files only when something is still unnamed (a course can have
  // dozens of modules; curriculum.json usually names everything).
  const local = new Map();
  const unnamed = ids.some((c) => !curriculum.has(c));
  const titles = !unnamed ? [] : await Promise.all(bundles.map(async (b) => {
    (await courseChapterTitles(b)).forEach((t, c) => { if (!local.has(c)) local.set(c, t); });
    const m = await loadCourseManifest(b);
    return [b, typeof m?.title === 'string' ? m.title : m?.title?.en];
  }));
  const courseTitle = new Map(titles.filter(([, t]) => t));
  for (const c of ids) {
    const prefix = String(c).includes('/') ? String(c).split('/')[0] : null;
    out.set(c, curriculum.get(c) || local.get(c) || (prefix && courseTitle.get(prefix)) || tidyChapterId(c));
  }
  return out;
}
