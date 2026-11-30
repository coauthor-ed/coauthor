import { ProgressStore } from '../ProgressStore.js';
import { DeviceIdentity } from '../DeviceIdentity.js';
import { EventBus } from '../EventBus.js';
import {
  SYNC_STORES, IDB_SYNC_STORES, portable, planMerge, remapSnapshot, matchProfiles, dropCovered, answerBounds,
  personIdsOf, sanitizeSnapshot, travelling, mergeStore, activePointers, coursesOf, keepShelf,
  sanitizeCourses, coursesToAdd, liveAttempts,
} from './mergeRules.js';
import { META_STORES, metaToRows, rowToMeta } from './metaRows.js';
import { SEEN_KEY, ROLE_KEY, noteSeen, DeviceRole } from '../deviceRole.js';

/**
 * Sync file service (Q-104, fallback 4 of serverless-sync-options sec 15.2):
 * "Send to another device" writes a small file with the stores that travel;
 * "Merge from another device" combines such a file (or a full backup) with
 * this device's data through the pure merge engine (mergeRules.js). Later
 * transports (WebRTC, QR, link) reuse buildSnapshot / prepare / apply.
 *
 * Profiles are matched by personId, never by name. A first-time match needs
 * the parent to choose; the choice is kept in meta `sync_links`
 * ({ remotePersonId: localProfileId }, no schema change) and travels back in
 * the next export's personIds, so neither side asks again.
 *
 * Never merges during a lesson, a test or a practice walk (same reasoning as
 * invariant 7): canMergeNow() says no on those routes, and apply() refuses.
 * No crypto API anywhere (plain-http LAN): ids come from Date.now/Math.random.
 */
export const SYNC_FILE_FORMAT = 1;
const LINKS_KEY = 'sync_links';
const MERGED_ONCE_KEY = 'sync_merged_once';
// The screens where a session is open. The practice home and map are menus
// (D55: a walk left there must sync at once); the walks are not.
const BUSY_ROUTES = ['/lesson/', '/test/', '/practice/run', '/practice/fog', '/practice/review', '/preview/'];
const PROFILE_FIELDS = ['profileId', 'personId', 'name', 'avatar', 'grade', 'learner', 'look', 'createdAt'];

function routePath() {
  try { return (window.location.hash.slice(1) || '/').split('?')[0]; } catch { return '/'; }
}

async function readLinks() {
  const row = await ProgressStore.get('meta', LINKS_KEY).catch(() => null);
  const v = row?.value;
  return v && typeof v === 'object' ? { ...v } : {};
}

const newProfileId = () => 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const SyncFileService = {
  /** False while a lesson, test or practice walk is open. */
  canMergeNow() {
    const p = routePath();
    return !BUSY_ROUTES.some((r) => p === r.replace(/\/$/, '') || p.startsWith(r));
  },

  /**
   * The course sources this device shares with another one (D55, D61), with
   * the children (local profileIds) that have each on their shelf. Travels
   * in the hello (PeerSync) and in the sync file (`courses`).
   */
  async coursesForSync() {
    const db = await ProgressStore.getDB();
    const has = (n) => db.objectStoreNames.contains(n);
    const [sources, enrollments, profiles] = await Promise.all([
      has('courseSources') ? db.getAll('courseSources') : [],
      has('enrollments') ? db.getAll('enrollments') : [],
      db.getAll('profiles'),
    ]);
    return coursesOf(sources, enrollments, profiles.filter((p) => p && p.profileId).map((p) => p.profileId));
  },

  /** This device's profiles as they travel (with every personId they answer to). */
  async profilesForSync() {
    const db = await ProgressStore.getDB();
    const links = await readLinks();
    return (await db.getAll('profiles')).filter((p) => p && p.profileId).map((p) => {
      const out = {};
      PROFILE_FIELDS.forEach((k) => { if (p[k] !== undefined) out[k] = p[k]; });
      out.personIds = personIdsOf(p, links);
      return out;
    });
  },

  /** Everything that travels, for every profile on this device. */
  async buildSnapshot() {
    const db = await ProgressStore.getDB();
    const snap = { profiles: await this.profilesForSync() };
    for (const s of IDB_SYNC_STORES) {
      const rows = db.objectStoreNames.contains(s) ? await db.getAll(s) : [];
      snap[s] = rows.filter((r) => travelling(s, r)).map((r) => portable(s, r));
    }
    Object.assign(snap, metaToRows(await db.getAll('meta'), snap.profiles.map((p) => p.profileId)));
    snap.testAttempts = liveAttempts(snap.testAttempts, snap.deletedAttempts);
    // P-143: rows already inside a fold (answerSummaries / watermark) never travel.
    snap.questionAttempts = dropCovered(snap.questionAttempts, answerBounds(snap));
    return snap;
  },

  /** The "Send to another device" file. Returns { blob, filename, counts }. */
  async exportFile() {
    const snap = await this.buildSnapshot();
    const db = await ProgressStore.getDB();
    const payload = {
      app: 'CoAuthor', kind: 'sync', format: SYNC_FILE_FORMAT, schemaVersion: db.version,
      deviceId: await DeviceIdentity.getDeviceId().catch(() => null),
      exportedAt: new Date().toISOString(), ...snap,
      courses: await this.coursesForSync().catch(() => []),
    };
    const counts = Object.fromEntries(SYNC_STORES.map((s) => [s, snap[s].length]));
    const stamp = new Date().toISOString().slice(0, 10);
    return { blob: new Blob([JSON.stringify(payload)], { type: 'application/json' }), filename: `coauthor-sync-${stamp}.json`, counts };
  },

  /**
   * Parse a sync file or a full backup (untrusted). Returns
   * { snap, courses, dropped, fromDevice } or throws an Error with a
   * parent-readable message. courses (D61): the other device's course
   * sources, sanitized; from a sync file's `courses`, or rebuilt from a full
   * backup's courseSources + enrollments rows.
   */
  async parse(text) {
    let raw;
    try { raw = JSON.parse(text); } catch { throw new Error('That file is not valid JSON.'); }
    if (!raw || raw.app !== 'CoAuthor') throw new Error('That file is not from CoAuthor.');
    const db = await ProgressStore.getDB();
    if (typeof raw.schemaVersion === 'number' && raw.schemaVersion > db.version) {
      throw new Error('That file comes from a newer version of the app. Update this device first, then try again.');
    }
    let body;
    let courses = [];
    if (raw.kind === 'sync') {
      if (raw.format !== SYNC_FILE_FORMAT) throw new Error('That sync file has a format this version does not know.');
      body = raw;
      courses = sanitizeCourses(raw.courses);
    } else if (raw.stores && typeof raw.stores === 'object') {
      const arr = (v) => (Array.isArray(v) ? v : []);
      const pids = arr(raw.stores.profiles).map((p) => p?.profileId).filter((x) => typeof x === 'string');
      // A full backup: only the stores and meta rows that travel are read.
      body = { ...raw.stores, ...metaToRows(arr(raw.stores.meta), pids) };
      try { courses = sanitizeCourses(coursesOf(arr(raw.stores.courseSources), arr(raw.stores.enrollments), pids)); } catch { courses = []; }
    } else {
      throw new Error('That file is not a CoAuthor sync file or backup.');
    }
    const { snap, dropped } = sanitizeSnapshot(body);
    const myDevice = await DeviceIdentity.getDeviceId().catch(() => null);
    return { snap, courses, dropped, fromDevice: typeof raw.deviceId === 'string' ? raw.deviceId : null, sameDevice: !!myDevice && raw.deviceId === myDevice };
  },

  /**
   * Local profiles plus a suggested choice for each incoming profile:
   * { localProfiles, matches: [{ remote, local, how, suggest }] }.
   */
  async matches(snap) {
    const localProfiles = (await ProgressStore.getAll('profiles')).filter((p) => p && p.profileId);
    const links = await readLinks();
    const found = matchProfiles(snap.profiles, localProfiles, links);
    // One child on each side and nothing matched: suggest linking them (the
    // usual phone + laptop case). The parent still confirms.
    const one = snap.profiles.length === 1 && localProfiles.length === 1;
    const matches = found.map((m) => {
      let suggest = m.local ? m.local.profileId : 'skip';
      if (!m.local && one) suggest = localProfiles[0].profileId;
      if (!m.local && !localProfiles.length) suggest = 'new';
      return { remote: m.remote, local: m.local, how: m.how, suggest };
    });
    return { localProfiles, matches };
  },

  /**
   * decisions: { remoteProfileId: localProfileId | 'new' | 'skip' }.
   * Returns { map, newProfiles, links } for remap + apply.
   */
  _resolve(snap, decisions, localProfiles, links) {
    const localIds = new Set(localProfiles.map((p) => p.profileId));
    const map = {}, newProfiles = [], nextLinks = { ...links };
    for (const remote of snap.profiles) {
      const d = decisions[remote.profileId];
      if (!d || d === 'skip') continue;
      if (d === 'new') {
        const pid = localIds.has(remote.profileId) ? newProfileId() : remote.profileId;
        map[remote.profileId] = pid;
        const row = {};
        PROFILE_FIELDS.forEach((k) => { if (remote[k] !== undefined) row[k] = remote[k]; });
        row.profileId = pid;
        newProfiles.push(row);
        localIds.add(pid);
        // Its other personIds (devices it was linked with) point here too.
        (remote.personIds || []).forEach((id) => { if (id !== remote.personId) nextLinks[id] = pid; });
      } else if (localIds.has(d)) {
        // Two incoming children onto one local child cannot be undone.
        if (Object.values(map).includes(d)) throw new Error('Two children from the file are set to the same child here. Choose a different child, or add one as a new child.');
        map[remote.profileId] = d;
        const own = localProfiles.find((p) => p.profileId === d)?.personId;
        personIdsOf(remote).forEach((id) => { if (id !== own) nextLinks[id] = d; });
      }
    }
    return { map, newProfiles, links: nextLinks };
  },

  /** Read this device's rows of the given profiles inside `tx`. */
  async _readLocal(tx, profileIds) {
    const local = { profiles: await tx.objectStore('profiles').getAll() };
    Object.assign(local, metaToRows(await tx.objectStore('meta').getAll(), profileIds));
    for (const s of IDB_SYNC_STORES) {
      const store = tx.objectStore(s);
      const rows = [];
      for (const pid of profileIds) {
        // eslint-disable-next-line no-await-in-loop
        rows.push(...await store.index('by_profile').getAll(pid));
      }
      local[s] = rows;
    }
    return local;
  },

  /**
   * The remapped incoming rows. A local profile with ZERO enrollment rows
   * sees every course (data-model sec 5); importing the other device's rows
   * would suddenly hide the rest, so such a profile takes none. A profile
   * new to this device takes them as they are.
   */
  _incoming(snap, resolved, local, { setup = false } = {}) {
    const inc = remapSnapshot(snap, resolved.map);
    inc.profiles = resolved.newProfiles;
    // setup (Q-133): every child is being brought to a new device whole, the
    // placeholder profile included, so each takes the course choices as sent.
    const fresh = new Set(setup ? Object.values(resolved.map) : resolved.newProfiles.map((p) => p.profileId));
    const hasRows = new Set((local.enrollments || []).map((r) => r.profileId));
    inc.enrollments = inc.enrollments.filter((r) => fresh.has(r.profileId) || hasRows.has(r.profileId));
    return inc;
  },

  /**
   * The courses in `courses` (parse().courses) that a merge would add here
   * (D61): not registered here, not removed here by the parent.
   */
  async newCourses(courses = []) {
    if (!courses.length) return [];
    const { CourseSourceManager } = await import('../CourseSourceManager.js');
    const local = new Set((await CourseSourceManager.listSources()).map((r) => r.bundleId));
    const removed = await CourseSourceManager.listRemoved().catch(() => []);
    return coursesToAdd(courses, { local, removed });
  },

  /**
   * Add the other device's courses after a merge (D61: the parent chose to
   * merge this file, that is the approval). map: apply()'s { remote: local }.
   * Returns courseAutoAdd's { added, pending, enrolled }.
   */
  async addCourses(courses = [], map = {}, from = 'your other device') {
    if (!courses.length) return { added: [], pending: [], enrolled: 0 };
    const { addCourses } = await import('./courseAutoAdd.js');
    return addCourses(courses, { from, map });
  },

  /** What a merge would write, without writing. Returns { counts, total, profileIds }. */
  async preview(snap, decisions) {
    const localProfiles = (await ProgressStore.getAll('profiles')).filter((p) => p && p.profileId);
    const resolved = this._resolve(snap, decisions, localProfiles, await readLinks());
    const profileIds = [...new Set(Object.values(resolved.map))];
    const db = await ProgressStore.getDB();
    const tx = db.transaction(['profiles', 'meta', ...IDB_SYNC_STORES], 'readonly');
    const local = await this._readLocal(tx, profileIds);
    await tx.done;
    const plan = planMerge(local, this._incoming(snap, resolved, local));
    return { counts: plan.counts, total: plan.total, profileIds };
  },

  /**
   * The next meta sync_child_seen value after rows for `profileIds` (local
   * ids) arrived `from` another device, or null when nothing changes.
   * metaValue: Map key -> value of this device's meta rows.
   */
  _seenAfter(metaValue, profiles, profileIds, from, via) {
    const person = new Map(profiles.filter((p) => p && p.profileId).map((p) => [p.profileId, p.personId]));
    const personIds = profileIds.map((pid) => person.get(pid)).filter(Boolean);
    if (!personIds.length) return null;
    const pairing = metaValue.get('sync_pairing');
    const name = from.deviceName || pairing?.members?.[from.deviceId]?.name || (via === 'file' ? null : 'another device');
    return noteSeen(metaValue.get(SEEN_KEY), personIds, { deviceId: from.deviceId || null, deviceName: name, via }, Date.now());
  },

  /**
   * A sync exchange that brought no new rows still means these children
   * (local profileIds) are up to date with `from` as of now.
   */
  async noteSeen(profileIds, from, via = 'peer') {
    if (!profileIds?.length || !from) return;
    const db = await ProgressStore.getDB();
    const tx = db.transaction(['profiles', 'meta'], 'readwrite');
    const [profiles, metaRows] = await Promise.all([tx.objectStore('profiles').getAll(), tx.objectStore('meta').getAll()]);
    const seen = this._seenAfter(new Map(metaRows.map((m) => [m.key, m.value])), profiles, profileIds, from, via);
    await Promise.all([seen ? tx.objectStore('meta').put({ key: SEEN_KEY, value: seen }) : null, tx.done]);
  },

  /** Whether this device has never merged before (offer a safety backup first). */
  async firstMerge() {
    return !(await ProgressStore.get('meta', MERGED_ONCE_KEY).catch(() => null))?.value;
  },

  /**
   * Merge `snap` into this device. One readwrite transaction: read, plan,
   * write (no awaits other than IndexedDB inside, so it cannot auto-commit
   * half way). Deletes only attempts a retake deleted on some device
   * (deletedAttempts, P-056). Afterwards the derived streak cache is
   * rebuilt per profile and 'sync:merged' goes out on the EventBus.
   * setup (Q-133, PeerSync.adoptForSetup): a new device takes its children
   * from another device; they keep exactly the other device's course
   * choices (no keepShelf additions for courses only this device has).
   * from ({ deviceId, deviceName? }): where the rows came from. Every child
   * the merge covered gets a freshness mark in meta sync_child_seen (parent
   * area: "Last synced with ..."), in the same transaction.
   * console (parent-device design sec 6.2, setup only): this device becomes a
   * parent's console in the same transaction (meta device_role, onboarding
   * done, the first child active) and the unnamed placeholders in `drop`
   * are removed. Leaving before this merge leaves nothing behind.
   * Returns { counts, total, profileIds, map }.
   */
  async apply(snap, decisions, { via = 'file', setup = false, from = null, console: asConsole = false, drop = [] } = {}) {
    if (!this.canMergeNow()) throw new Error('Finish or leave the lesson or test first, then merge.');
    const localProfiles = (await ProgressStore.getAll('profiles')).filter((p) => p && p.profileId);
    const resolved = this._resolve(snap, decisions, localProfiles, await readLinks());
    const profileIds = [...new Set(Object.values(resolved.map))];

    const db = await ProgressStore.getDB();
    const bundleIds = db.objectStoreNames.contains('courseSources') ? (await db.getAll('courseSources')).map((r) => r?.bundleId).filter(Boolean) : [];
    const deviceId = await DeviceIdentity.getDeviceId().catch(() => null);
    const tx = db.transaction(['profiles', 'meta', ...IDB_SYNC_STORES], 'readwrite');
    const local = await this._readLocal(tx, profileIds);
    const incoming = this._incoming(snap, resolved, local, { setup });
    const plan = planMerge(local, incoming);
    const metaRows = await tx.objectStore('meta').getAll();
    const metaValue = new Map(metaRows.map((m) => [m.key, m.value]));
    const writes = [];
    for (const p of plan.puts.profiles || []) writes.push(tx.objectStore('profiles').put(p));
    for (const s of IDB_SYNC_STORES) {
      for (const row of plan.puts[s] || []) writes.push(tx.objectStore(s).put(row));
    }
    for (const s of META_STORES) {
      for (const row of plan.puts[s] || []) {
        const { key } = rowToMeta(s, row);
        writes.push(tx.objectStore('meta').put(rowToMeta(s, row, metaValue.get(key))));
      }
    }
    for (const r of plan.dels.testAttempts) writes.push(tx.objectStore('testAttempts').delete([r.profileId, r.attemptId]));
    // Default 7 (D55): a child who saw every course here keeps seeing them.
    if (!setup) keepShelf({ localEnrollments: local.enrollments || [], incomingEnrollments: incoming.enrollments || [], profileIds, bundleIds, now: Date.now(), deviceId })
      .forEach((row) => writes.push(tx.objectStore('enrollments').put(row)));
    // Resume pointers (D55): an attempt in progress that came from the other
    // device can be resumed here; one finished there never reopens here.
    for (const pid of profileIds) {
      const mine = (list) => list.filter((r) => r.profileId === pid);
      const gone = mergeStore('deletedAttempts', mine(local.deletedAttempts), mine(incoming.deletedAttempts));
      const rows = liveAttempts(mergeStore('testAttempts', mine(local.testAttempts), mine(incoming.testAttempts)), gone);
      const prefix = `active_${pid}_`;
      const current = new Map(metaRows.filter((m) => typeof m.key === 'string' && m.key.startsWith(prefix) && m.value?.attemptId)
        .map((m) => [m.key.slice(prefix.length), m.value.attemptId]));
      const { set, del } = activePointers(rows, current, gone);
      set.forEach(([testId, attemptId]) => writes.push(tx.objectStore('meta').put({ key: prefix + testId, value: { attemptId } })));
      del.forEach((testId) => writes.push(tx.objectStore('meta').delete(prefix + testId)));
    }
    writes.push(tx.objectStore('meta').put({ key: LINKS_KEY, value: resolved.links }));
    writes.push(tx.objectStore('meta').put({ key: MERGED_ONCE_KEY, value: new Date().toISOString() }));
    if (from) {
      const seen = this._seenAfter(metaValue, [...local.profiles, ...resolved.newProfiles], profileIds, from, via);
      if (seen) writes.push(tx.objectStore('meta').put({ key: SEEN_KEY, value: seen }));
    }
    if (setup && asConsole) {
      const keep = new Set(profileIds);
      drop.filter((pid) => !keep.has(pid)).forEach((pid) => writes.push(tx.objectStore('profiles').delete(pid)));
      writes.push(tx.objectStore('meta').put({ key: ROLE_KEY, value: 'console' }));
      writes.push(tx.objectStore('meta').put({ key: 'onboarding_complete', value: true }));
      if (profileIds[0]) writes.push(tx.objectStore('meta').put({ key: 'active_profile', value: profileIds[0] }));
    }
    await Promise.all([...writes, tx.done]);
    if (setup && asConsole) DeviceRole.reset();

    // Derived values: the streak cache (meta streak_<pid>) is rebuilt from
    // the merged rows; everything else (XP total, lamps, badges) is read
    // fresh from the rows by its views.
    try {
      const { GamificationService } = await import('../GamificationService.js');
      for (const pid of profileIds) {
        // eslint-disable-next-line no-await-in-loop
        await GamificationService.refreshStreak(pid);
      }
    } catch (e) { console.warn('[SyncFileService] streak refresh failed', e); }
    EventBus.emit('sync:merged', { profileIds, counts: plan.counts, total: plan.total, via });
    return { counts: plan.counts, total: plan.total, profileIds, map: resolved.map };
  },
};
