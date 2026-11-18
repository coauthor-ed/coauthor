/**
 * Refresh of installed course manifests (Q-109). An added course stores its
 * manifest.json once, at add time; banks, lessons or tests published later
 * would never reach that device. On app open, when online, each added course
 * whose last check is old enough has its manifest fetched again from the
 * SAME URL (CourseSourceManager.previewManifest, the validated path a hand
 * add and a synced add already use) and the stored copy is replaced when:
 *   - the fetch worked and the manifest has the required fields;
 *   - it names the same bundleId as the stored course;
 *   - it does not need a newer engine (engineVersion.js): an old engine keeps
 *     the old copy, which it can still run.
 * No new trust question: the parent already approved this course at this URL.
 * Anything else keeps the old copy, silently (no ErrorReporter, no console):
 * a LAN server switched off is normal here. Only an unexpected error (storage,
 * a bug) goes to ErrorReporter.
 *
 * Throttle: about once a day per course after the server answered, about
 * once an hour when it could not be reached. State lives on the course's own courseSources row
 * as `manifestCheck: { at, ok, bustUrl }` (no schema change, no migration).
 *
 * Service worker: remote course files are served stale-while-revalidate and
 * the cache matches by URL, so a plain fetch would get the OLD manifest back.
 * The fetch therefore adds `?refresh=<time>`; the previous such URL is deleted
 * from CacheStorage on the next check so the cache does not grow.
 *
 * Emits 'courses:manifests-refreshed' { bundleIds } when any stored manifest
 * changed.
 *
 * deps (tests): { csm, needsNewerEngine, now, online, cacheStorage, emit, report }.
 */

export const REFRESH_OK_MS = 20 * 60 * 60 * 1000; // ~a day, a little less so a daily open always checks
export const REFRESH_FAIL_MS = 60 * 60 * 1000;

let running = null;

/** Tests: forget a pass in flight. */
export function _reset() { running = null; }

/** True when this course row is due a manifest check at `now`. A course
 *  never checked counts from when it was added (its manifest was fetched
 *  then), so a course added a minute ago is not fetched again at once. */
export function refreshDue(row, now) {
  if (!row || !row.sourceUrl) return false;
  const c = row.manifestCheck;
  if (c && Number.isFinite(c.at)) return now - c.at >= (c.ok ? REFRESH_OK_MS : REFRESH_FAIL_MS);
  return !Number.isFinite(row.addedAt) || now - row.addedAt >= REFRESH_OK_MS;
}

/**
 * What to do with one fetched manifest: { accept: true } or { accept: false,
 * reason }. `preview` is a previewManifest() result.
 */
export function judgeRefresh(row, preview, needsNewerEngine) {
  if (!preview || preview.error || !preview.manifest) return { accept: false, reason: 'unreachable' };
  if (preview.bundleId !== row.bundleId) return { accept: false, reason: 'different' };
  if (needsNewerEngine(preview.manifest)) return { accept: false, reason: 'newer' };
  return { accept: true };
}

const sameJson = (a, b) => {
  try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
};

async function realDeps() {
  const [{ CourseSourceManager }, { needsNewerEngine }, { EventBus }, { ErrorReporter }] = await Promise.all([
    import('./CourseSourceManager.js'), import('./engineVersion.js'), import('./EventBus.js'), import('./ErrorReporter.js'),
  ]);
  return {
    csm: CourseSourceManager,
    needsNewerEngine,
    now: () => Date.now(),
    online: () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
    cacheStorage: typeof caches !== 'undefined' ? caches : null,
    emit: (name, payload) => EventBus.emit(name, payload),
    report: (e, ctx) => ErrorReporter.reportError(e, { component: 'manifestRefresh', ...ctx }),
  };
}

/** Delete one URL from every CacheStorage cache; never throws. */
async function forget(cacheStorage, url) {
  if (!cacheStorage || !url) return;
  try {
    const names = await cacheStorage.keys();
    await Promise.all(names.map((n) => cacheStorage.open(n).then((c) => c.delete(url)).catch(() => false)));
  } catch { /* nothing to clean */ }
}

async function refreshOne(row, d) {
  const now = d.now();
  const prevBust = row.manifestCheck?.bustUrl || null;
  // previewManifest() turns network/HTTP/JSON failures into { error }; a
  // throw here is unexpected (IndexedDB) and goes to the caller's report.
  const preview = await d.csm.previewManifest(row.sourceUrl, { bust: now });
  await forget(d.cacheStorage, prevBust);
  const verdict = judgeRefresh(row, preview, d.needsNewerEngine);
  // ok = the server answered with a usable manifest (refused ones included:
  // a newer-engine or other-bundle manifest is not retried hourly).
  const check = { at: now, ok: verdict.reason !== 'unreachable', bustUrl: preview?.fetchUrl || null };
  if (!verdict.accept) check.reason = verdict.reason;
  const changed = verdict.accept && !sameJson(preview.manifest, row.manifest);
  const stored = await d.csm.storeRefreshedManifest(row.bundleId, row.sourceUrl, changed ? preview.manifest : null, check);
  return { bundleId: row.bundleId, changed: !!(stored && changed), reason: verdict.reason || null };
}

/**
 * One pass over every added course. Returns { checked, updated, results }.
 * Never throws. A second call while one is running joins it.
 * opts.force: ignore the throttle (tests, a manual "check now").
 */
export function refreshInstalledManifests(opts = {}, deps = null) {
  if (running) return running;
  running = (async () => {
    const out = { checked: 0, updated: [], results: [] };
    try {
      const d = deps || await realDeps();
      if (!d.online()) return out;
      const now = d.now();
      const rows = (await d.csm.listSources()).filter((r) => (opts.force ? !!r?.sourceUrl : refreshDue(r, now)));
      for (const row of rows) {
        let r;
        try {
          // eslint-disable-next-line no-await-in-loop
          r = await refreshOne(row, d);
        } catch (e) {
          // Unexpected (storage, a bug), not a network failure: reported, old copy kept.
          d.report?.(e, { bundleId: row.bundleId });
          r = { bundleId: row.bundleId, changed: false, reason: 'error' };
        }
        out.checked += 1;
        out.results.push(r);
        if (r.changed) out.updated.push(r.bundleId);
      }
      if (out.updated.length && d.emit) d.emit('courses:manifests-refreshed', { bundleIds: out.updated });
    } catch (e) {
      // Unexpected (storage, a bug): reported, every old copy kept.
      try { (deps?.report || (await realDeps()).report)(e, {}); } catch { /* nothing more to do */ }
    }
    return out;
  })().finally(() => { running = null; });
  return running;
}
