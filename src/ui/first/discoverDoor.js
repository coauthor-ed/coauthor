/**
 * discoverDoor: the data behind the "See all courses" door on the first screen
 * (landing revamp v2, D58). <first-screen> imports this file only after the
 * posters show and the page is idle, so the catalog chain (CatalogService,
 * CourseSourceManager) never sits in the first paint.
 *
 * What it reads, all through src/core/CatalogService.js (the same calls
 * Discover makes): catalog.json (one request, with Discover's own last-good
 * cache as the fallback), then one bundle-manifest.json per course shown.
 * It does NOT preview every module manifest (28 requests today): the counts
 * are the catalog's own rows, so a module whose manifest is down is still
 * counted here while Discover would skip it.
 *
 * Words: a "course" is a bundle (one row on Discover, e.g. Class 9 Science);
 * a "module" is one catalog entry inside it. Same words as Discover.
 *
 * loadDoor() resolves to null when there is no catalog (offline with no
 * cache, placeholder org, bad file): the door then shows subject chips only.
 */
const MAX_BOOKS = 5;

async function load() {
  const [cat, meta] = await Promise.all([
    import('../../core/CatalogService.js'),
    import('../../core/showcaseMeta.js'),
  ]);
  const loaded = await cat.loadCatalog(cat.resolveCatalogUrl());
  const catalog = loaded?.catalog;
  if (!catalog?.entries?.length) return null;
  const bundles = cat.groupByBundle(catalog.entries, catalog);
  if (!bundles.length) return null;

  const books = await Promise.all(bundles.slice(0, MAX_BOOKS).map(async (b) => {
    let title = b.title;
    let covers = [];
    if (b.id.startsWith('single:')) {
      // A module published on its own: its manifest carries the title and cover.
      try {
        const url = b.entries[0].manifestUrl;
        const res = await fetch(url);
        if (res.ok) {
          const m = await res.json();
          title = meta.textOf(m.title);
          const cover = meta.readShowcase(m).cover;
          if (cover) covers = [new URL(cover, url).href];
        }
      } catch { /* left out below */ }
    } else {
      const info = await cat.loadBundleInfo(b);
      title = title || info.title || '';
      covers = [info.cover, info.coverFallback].filter(Boolean);
    }
    return title ? { id: b.id, title, covers, modules: b.entries.length } : null;
  }));

  const shown = books.filter(Boolean);
  if (!shown.length) return null;
  return {
    courses: bundles.length,
    modules: bundles.reduce((n, b) => n + b.entries.length, 0),
    books: shown,
    fromCache: !!loaded.fromCache,
  };
}

let doorP = null;
/** One load per page; a failure or an empty result clears it so a later call retries. */
export function loadDoor() {
  if (!doorP) {
    doorP = load().catch((e) => {
      console.warn('[first-screen] course list not loaded', e?.message || e);
      return null;
    });
    doorP.then((d) => { if (!d) doorP = null; });
  }
  return doorP;
}
