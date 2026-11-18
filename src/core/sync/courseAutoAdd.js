/**
 * Courses travel with sync (owner decision D61, 2026-11-16): "if a parent
 * has already approved the lesson and added it on one device it should also
 * be synced on the other device as well". Pairing two devices (or merging a
 * sync file from one) is the parent's approval, so every course source the
 * other device has and this one lacks is ADDED here, no question asked.
 *
 * Used by both transports: PeerSync (WebRTC hellos) and SyncFileService
 * (a sync file or backup the parent chose to merge). Retries of pending
 * courses also run on app open (SyncManager.init), without the transport.
 *
 * Rules:
 *   - Same validated path as a hand add: CourseSourceManager.previewManifest
 *     (fetch, required fields bundleId + title), the manifest must name the
 *     bundle the other device listed, a course needing a newer engine waits,
 *     and a bundle already here is never moved to the other device's URL.
 *   - A course the parent removed here (courseSourceRemovedDefaults, by
 *     bundleId or URL) is never brought back. Removal does not travel.
 *   - A course from an aggregator (bundle-manifest.json) is added through
 *     it when this device has that aggregator, or can fetch it (then the
 *     aggregator row is registered too, with only this member, so "check
 *     for new courses" works). Otherwise the member alone is added.
 *   - A course that cannot be loaded here stays PENDING (meta sync_courses)
 *     and is tried again later (mergeRules.retryDue, throttled). An address
 *     like localhost or 127.0.0.1 is named as such in the note.
 *   - Children: enrollTargets (default 7) for courses this device added by
 *     sync, once the children are matched (map).
 *
 * State (meta, no schema change):
 *   sync_courses             { added: [{ bundleId, title, from, at }],
 *                              pending: { bundleId: { bundleId, title,
 *                              sourceUrl, via?, from, fromDevice, reason,
 *                              firstAt, lastTryAt, tries } } }
 *   sync_courses_seen_<pid>  time the child closed the home note
 *
 * Emits 'sync:courses' on the EventBus after a pass that changed anything
 * ({ added, pending, enrolled }); the home page reloads its shelf on it.
 *
 * deps (tests): { store, csm, needsNewerEngine, now }.
 */
import { EventBus } from '../EventBus.js';
import {
  coursesToAdd, isLoopbackUrl, retryDue, enrollForOf, enrollTargets, isRemovedCourse, isRemovedAggregator,
} from './mergeRules.js';

export const COURSES_KEY = 'sync_courses';
export const NOTE_SEEN_PREFIX = 'sync_courses_seen_';
const ADDED_MAX = 30;
const NOTE_DAYS = 14;

let tried = new Set(); // bundleIds tried since the app opened
let chain = Promise.resolve();

/** Tests: forget the session memory. */
export function _resetSession() { tried = new Set(); chain = Promise.resolve(); }

async function realDeps() {
  const [{ ProgressStore }, { CourseSourceManager }, { needsNewerEngine }] = await Promise.all([
    import('../ProgressStore.js'), import('../CourseSourceManager.js'), import('../engineVersion.js'),
  ]);
  return { store: ProgressStore, csm: CourseSourceManager, needsNewerEngine, now: () => Date.now() };
}

export async function readCourseState(store) {
  const row = await store.get('meta', COURSES_KEY).catch(() => null);
  const v = row?.value;
  return {
    added: Array.isArray(v?.added) ? v.added.filter((a) => a && a.bundleId) : [],
    pending: v && v.pending && typeof v.pending === 'object' ? { ...v.pending } : {},
  };
}

const titleOf = (manifest, fallback) => {
  const t = manifest?.title;
  return String((typeof t === 'string' ? t : t?.en) || fallback).slice(0, 120);
};

/** Try to add one course. Returns { ok, title, already } or { reason }. */
async function tryAdd(c, d, ctx) {
  const p = await d.csm.previewManifest(c.sourceUrl);
  if (p.error) return { reason: isLoopbackUrl(p.manifestUrl || c.sourceUrl) ? 'local' : 'unreachable' };
  if (p.bundleId !== c.bundleId) return { reason: 'different' };
  const title = titleOf(p.manifest, c.title);
  if (p.alreadyAdded) return { ok: true, title, already: true };
  if (d.needsNewerEngine(p.manifest)) return { reason: 'newer' };
  const via = c.via;
  if (via && !isRemovedAggregator(via, ctx.removed)) {
    const agg = ctx.aggs.find((a) => a.bundleManifestId === via.bundleManifestId);
    if (agg) {
      await d.csm.commitBundleManifest(agg.url, { bundleManifestId: agg.bundleManifestId, title: agg.title }, [p], { via: 'sync' });
      return { ok: true, title };
    }
    try {
      const pv = await d.csm.previewBundleManifest(via.url);
      if (pv?.manifest?.bundleManifestId === via.bundleManifestId) {
        await d.csm.commitBundleManifest(pv.manifestUrl, pv.manifest, [p], { via: 'sync' });
        ctx.aggs.push({ bundleManifestId: via.bundleManifestId, url: pv.manifestUrl, title: pv.manifest.title });
        return { ok: true, title };
      }
    } catch { /* the aggregator is out of reach: add the member alone */ }
  }
  await d.csm.addSource(p.manifestUrl, { via: 'sync' });
  return { ok: true, title };
}

async function pass(list, opts, d) {
  const { from = 'your other device', fromDevice = null, map = null, complete = false } = opts;
  const now = d.now();
  const st = await readCourseState(d.store);
  const before = JSON.stringify(st);
  const local = new Set((await d.csm.listSources()).map((r) => r.bundleId));
  const removed = await d.csm.listRemoved().catch(() => []);
  const ctx = { removed, aggs: [...(await d.csm.listAggregators().catch(() => []))] };

  // Pending ones settled some other way: added by hand, or removed here.
  for (const [id, p] of Object.entries(st.pending)) {
    if (local.has(id) || isRemovedCourse(p, removed)) delete st.pending[id];
  }
  // That device no longer has it: nothing to wait for.
  if (complete && fromDevice) {
    const listed = new Set(list.map((c) => c.bundleId));
    for (const [id, p] of Object.entries(st.pending)) if (p.fromDevice === fromDevice && !listed.has(id)) delete st.pending[id];
  }

  const added = [];
  for (const c of coursesToAdd(list, { local, removed })) {
    const prev = st.pending[c.bundleId];
    const src = c.from || from;
    const dev = c.fromDevice || fromDevice;
    const moved = prev && prev.sourceUrl !== c.sourceUrl;
    if (prev && !moved && !retryDue(prev, now, tried.has(c.bundleId))) {
      st.pending[c.bundleId] = { ...prev, title: c.title || prev.title, from: src, fromDevice: dev };
      continue;
    }
    tried.add(c.bundleId);
    let r;
    try {
      // eslint-disable-next-line no-await-in-loop
      r = await tryAdd(c, d, ctx);
    } catch (e) {
      r = { reason: isLoopbackUrl(c.sourceUrl) ? 'local' : 'unreachable', detail: String(e?.message || e).slice(0, 200) };
    }
    if (r.ok) {
      delete st.pending[c.bundleId];
      local.add(c.bundleId);
      if (!r.already) added.push({ bundleId: c.bundleId, title: r.title, from: src, at: now });
    } else {
      st.pending[c.bundleId] = {
        bundleId: c.bundleId, title: c.title || c.bundleId, sourceUrl: c.sourceUrl, ...(c.via ? { via: c.via } : {}),
        from: src, fromDevice: dev, reason: r.reason, firstAt: prev?.firstAt || now, lastTryAt: now, tries: (prev?.tries || 0) + 1,
      };
    }
  }

  st.added = [...added, ...st.added.filter((a) => !added.some((x) => x.bundleId === a.bundleId))].slice(0, ADDED_MAX);

  // Children (default 7): only for courses this device added by sync, and
  // only once the children are matched.
  let enrolled = 0;
  if (map && Object.keys(map).length) {
    const syncAdded = new Set(st.added.map((a) => a.bundleId));
    const enrollments = await d.store.getAll('enrollments').catch(() => []);
    for (const c of list) {
      if (!syncAdded.has(c.bundleId) || !local.has(c.bundleId)) continue;
      for (const pid of enrollTargets(c.bundleId, enrollForOf(c.shelf || [], map), enrollments)) {
        // eslint-disable-next-line no-await-in-loop
        const row = await d.store.enroll(pid, c.bundleId, { source: 'sync' });
        enrollments.push(row || { profileId: pid, courseId: c.bundleId, status: 'active' });
        enrolled++;
      }
    }
  }

  const changed = JSON.stringify(st) !== before;
  if (changed) await d.store.put('meta', { key: COURSES_KEY, value: st });
  const res = { added, pending: Object.values(st.pending), enrolled, changed };
  if (changed || enrolled) {
    try { EventBus.emit('sync:courses', res); } catch { /* never block sync */ }
  }
  return res;
}

/**
 * Add the courses in `list` (a sanitized course list from another device:
 * mergeRules.sanitizeCourses) that this device lacks. One pass at a time.
 * opts: { from (device name), fromDevice (id), map ({ remote: local }
 * profile ids, for the shelf), complete (list is that device's whole list) }.
 * Returns { added: [{ bundleId, title, from, at }], pending: [...], enrolled }.
 */
export function addCourses(list = [], opts = {}, deps = null) {
  const run = chain.then(async () => pass(list, opts, deps || await realDeps()));
  chain = run.catch(() => {});
  return run;
}

/** Try the pending courses again (app open; throttled per course). */
export async function retryPending(deps = null) {
  const d = deps || await realDeps();
  const st = await readCourseState(d.store);
  const list = Object.values(st.pending).map((p) => ({ ...p, shelf: [] }));
  if (!list.length) return { added: [], pending: [], enrolled: 0 };
  return addCourses(list, {}, d);
}

/** Forget every pending course ("Stop syncing this device"). */
export async function clearPending(deps = null) {
  const d = deps || await realDeps();
  const st = await readCourseState(d.store);
  if (!Object.keys(st.pending).length) return;
  await d.store.put('meta', { key: COURSES_KEY, value: { ...st, pending: {} } });
  try { EventBus.emit('sync:courses', { added: [], pending: [], enrolled: 0, changed: true }); } catch { /* ignore */ }
}

/** The pending courses, for the sync panel. */
export async function pendingCourses(deps = null) {
  const d = deps || await realDeps();
  return Object.values((await readCourseState(d.store)).pending);
}

/**
 * The home page note for one child: courses added by sync in the last
 * NOTE_DAYS days, after the child last closed the note, and on this child's
 * shelf (visible: bundleIds the home page shows).
 */
export async function homeNote(profileId, visible = new Set(), deps = null) {
  const d = deps || await realDeps();
  const st = await readCourseState(d.store);
  const seen = Number((await d.store.get('meta', NOTE_SEEN_PREFIX + profileId).catch(() => null))?.value) || 0;
  const since = Math.max(seen, d.now() - NOTE_DAYS * 864e5);
  return st.added.filter((a) => a.at > since && visible.has(a.bundleId));
}

export async function dismissHomeNote(profileId, deps = null) {
  const d = deps || await realDeps();
  await d.store.put('meta', { key: NOTE_SEEN_PREFIX + profileId, value: d.now() });
}
