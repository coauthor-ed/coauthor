/**
 * Cross-device merge engine (Q-104, serverless-sync-options sec 15.5 step 1).
 *
 * Pure: no DOM, no IndexedDB, no clock, no crypto. Every transport (file,
 * link, QR, WebRTC) only moves a SNAPSHOT; this file decides how two
 * snapshots combine. Each per-store rule is a join: commutative,
 * associative and idempotent, so devices may merge in any order, through a
 * third device, and as often as they like. Unit tests:
 * test/unit/syncMerge.test.mjs.
 *
 * A snapshot is plain data:
 *   { profiles: [...], lessonProgress: [...], testAttempts: [...],
 *     questionAttempts: [...], xpEvents: [...], courseNotes: [...],
 *     enrollments: [...] }
 * Every row carries profileId, so profiles never mix (keys include it).
 *
 * Rules (the table in untracked/november-impl/Q-104/NOTES.md):
 *   lessonProgress    completion is OR with the earliest completedAt; the
 *                     resume pointer and every other field come whole from
 *                     one row (highest lastUpdated, then canonical JSON);
 *                     lastUpdated / lastAccessedAt take the max.
 *   testAttempts      union; for one attemptId a submitted row beats an
 *                     in-progress one, then lastUpdated, then canonical.
 *                     lastAccessedAt takes the max. Nothing is deleted.
 *                     Two in-progress copies (D55): every answer kept, the
 *                     later answeredAt per position; resume at the first
 *                     unanswered position (joinOpenAttempt).
 *   questionAttempts  union (append-only, unique attemptKey).
 *   xpEvents          union by [profileId, sourceKey] (old rows without one:
 *                     reason + time + points); the earliest award wins
 *                     (derive.js pickRow). The local autoincrement id never
 *                     travels.
 *   courseNotes       newest text wins (savedAt, then text); the other texts
 *                     are kept in otherVersions (at most NOTE_KEEP), so a
 *                     concurrent edit is never lost.
 *   enrollments       last writer wins by rev, updatedAt, deviceId; enrolledAt
 *                     takes the min, lastAccessedAt the max.
 *   profiles          union by profileId; personIds union. Applying never
 *                     overwrites a local profile row (name, avatar, look stay).
 * Derived values (streak, flasks, XP total, level, lamps, badges) are never
 * merged: they are recomputed from the merged rows (practice/derive.js).
 */
import { canonical, pickRow, xpKeyOf, toRun, localDay } from '../practice/derive.js';

export const SYNC_STORES = ['lessonProgress', 'testAttempts', 'questionAttempts', 'xpEvents', 'courseNotes', 'enrollments'];
export const NOTE_KEEP = 5;

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
/** Neither side a number: undefined < null < any other value, by canonical order. */
function pickOdd(a, b, hi) {
  if (a === undefined || b === undefined) return a === undefined ? b : a;
  if (a === null || b === null) return a === null ? b : a;
  const ca = canonical(a), cb = canonical(b);
  return (hi ? ca >= cb : ca <= cb) ? a : b;
}
function maxOf(a, b) {
  const x = num(a), y = num(b);
  if (x == null) return y == null ? pickOdd(a, b, true) : y;
  return y == null ? x : Math.max(x, y);
}
function minOf(a, b) {
  const x = num(a), y = num(b);
  if (x == null) return y == null ? pickOdd(a, b, false) : y;
  return y == null ? x : Math.min(x, y);
}
/** Set a field only when it has a value, so a join never adds an empty key. */
function setIf(row, k, v) {
  if (v === undefined) delete row[k]; else row[k] = v;
  return row;
}
/** Compare two [primary..., canonical] rank tuples. */
function cmpRank(ra, rb) {
  for (let i = 0; i < ra.length; i++) {
    if (ra[i] < rb[i]) return -1;
    if (ra[i] > rb[i]) return 1;
  }
  return 0;
}
const omit = (row, keys) => { const o = { ...row }; keys.forEach((k) => delete o[k]); return o; };

/* ------------------------------------------------------------- keys */

export const KEY_OF = {
  profiles: (r) => String(r.profileId),
  lessonProgress: (r) => `${r.profileId}|${r.lessonId}`,
  testAttempts: (r) => `${r.profileId}|${r.attemptId}`,
  questionAttempts: (r) => `${r.profileId}|${r.attemptKey}`,
  xpEvents: (r) => (r.sourceKey ? xpKeyOf(r) : `${r.profileId}|${r.reason}:${r.timestamp ?? r.at}:${Math.round(r.points) || 0}`),
  courseNotes: (r) => `${r.profileId}|${r.bundleId}|${r.noteKey}`,
  enrollments: (r) => `${r.profileId}|${r.courseId}`,
};

/* ------------------------------------------------------------ joins */

const LP_LATTICE = ['completed', 'completedAt', 'lastUpdated', 'lastAccessedAt'];
function joinLessonProgress(a, b) {
  const rank = (r) => [num(r.lastUpdated) ?? -Infinity, canonical(omit(r, LP_LATTICE))];
  const w = cmpRank(rank(a), rank(b)) >= 0 ? a : b;
  const out = { ...w };
  const done = !!(a.completed || b.completed);
  setIf(out, 'completed', a.completed === undefined && b.completed === undefined ? undefined : done);
  setIf(out, 'completedAt', minOf(a.completedAt, b.completedAt));
  setIf(out, 'lastUpdated', maxOf(a.lastUpdated, b.lastUpdated));
  setIf(out, 'lastAccessedAt', maxOf(a.lastAccessedAt, b.lastAccessedAt));
  return out;
}

/**
 * testAttempts. Any row with completedAt: unchanged from step 1 (submitted
 * beats in progress, then lastUpdated, then canonical; lastAccessedAt max),
 * so devices not yet updated still agree on finished attempts.
 * Both in progress (D55, they travel now): see joinOpenAttempt.
 */
function joinTestAttempt(a, b) {
  if (a.completedAt || b.completedAt) {
    const rank = (r) => [r.completedAt ? 1 : 0, num(r.lastUpdated) ?? -Infinity, canonical(omit(r, ['lastAccessedAt']))];
    const w = cmpRank(rank(a), rank(b)) >= 0 ? a : b;
    return setIf({ ...w }, 'lastAccessedAt', maxOf(a.lastAccessedAt, b.lastAccessedAt));
  }
  if (canonical(a) === canonical(b)) return a;
  return joinOpenAttempt(a, b);
}

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const hasOwn = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k);
const TA_MERGED = ['answers', 'answeredAt', 'currentIndex', 'lastUpdated', 'lastAccessedAt'];

/** Smallest position 0, 1, 2, ... with no answer: where a merged attempt resumes. */
/**
 * A plugin's state for a question only looked at, never answered: plugins
 * return shells like {placements:{}} or {value: undefined} (TestEngine
 * stores the state of every question it leaves). null, undefined, '' and
 * objects/arrays holding only such values are empty; false and 0 are not.
 */
export function isEmptyState(v) {
  if (v === null || v === undefined || v === '') return true;
  if (Array.isArray(v)) return v.every(isEmptyState);
  if (typeof v === 'object') return Object.values(v).every(isEmptyState);
  return false;
}

/** Position k counts as answered: it has an answer time (stamped only on a real interaction since D55), or a non-empty state. */
export const isAnswered = (answers, answeredAt, k) => hasOwn(answers, k) && (num(answeredAt?.[k]) != null || !isEmptyState(answers[k]));

export function firstUnanswered(answers, answeredAt) {
  let i = 0;
  while (isAnswered(answers, answeredAt, String(i))) i++;
  return i;
}

/**
 * One attempt in progress on two devices (the same attemptId: the second
 * device resumed the first one's attempt). Every answer is kept: per
 * position the one with the later answeredAt wins (no time: loses to one
 * with a time; two without: canonical order). The resume pointer is the
 * first unanswered position. Every other field comes whole from one row
 * (highest lastUpdated, then canonical JSON without the merged fields);
 * lastUpdated and lastAccessedAt take the max.
 */
function joinOpenAttempt(a, b) {
  const rank = (r) => [num(r.lastUpdated) ?? -Infinity, canonical(omit(r, TA_MERGED))];
  const w = cmpRank(rank(a), rank(b)) >= 0 ? a : b;
  const out = { ...w };
  if (isObj(a.answers) || isObj(b.answers)) {
    const keys = [...new Set([...Object.keys(isObj(a.answers) ? a.answers : {}), ...Object.keys(isObj(b.answers) ? b.answers : {})])].sort();
    const answers = {}, at = {};
    for (const k of keys) {
      const opts = [a, b].filter((r) => hasOwn(r.answers, k)).map((r) => ({ v: r.answers[k], t: num(r.answeredAt?.[k]) }));
      // A timed answer beats an untimed one; between untimed, a real answer beats an empty shell.
      const r = (o) => [o.t ?? -Infinity, isEmptyState(o.v) ? 0 : 1, canonical(o.v)];
      const best = opts.reduce((x, y) => (cmpRank(r(x), r(y)) >= 0 ? x : y));
      answers[k] = best.v;
      if (best.t != null) at[k] = best.t;
    }
    out.answers = answers;
    setIf(out, 'answeredAt', isObj(a.answeredAt) || isObj(b.answeredAt) ? at : undefined);
    out.currentIndex = firstUnanswered(answers, at);
  }
  setIf(out, 'lastUpdated', maxOf(a.lastUpdated, b.lastUpdated));
  setIf(out, 'lastAccessedAt', maxOf(a.lastAccessedAt, b.lastAccessedAt));
  return out;
}

function joinEnrollment(a, b) {
  const rank = (r) => [num(r.rev) ?? 0, num(r.updatedAt) ?? 0, String(r.deviceId ?? ''), canonical(omit(r, ['enrolledAt', 'lastAccessedAt']))];
  const w = cmpRank(rank(a), rank(b)) >= 0 ? a : b;
  const out = { ...w };
  setIf(out, 'enrolledAt', minOf(a.enrolledAt, b.enrolledAt));
  setIf(out, 'lastAccessedAt', maxOf(a.lastAccessedAt, b.lastAccessedAt));
  return out;
}

function noteVersions(r) {
  const v = [{ text: String(r.text ?? ''), savedAt: num(r.savedAt) ?? 0 }];
  (Array.isArray(r.otherVersions) ? r.otherVersions : []).forEach((o) => {
    if (o && typeof o.text === 'string') v.push({ text: o.text, savedAt: num(o.savedAt) ?? 0 });
  });
  return v;
}
function joinNote(a, b) {
  const byText = new Map();
  [...noteVersions(a), ...noteVersions(b)].forEach((v) => {
    const cur = byText.get(v.text);
    if (!cur || v.savedAt > cur.savedAt) byText.set(v.text, v);
  });
  const all = [...byText.values()].sort((x, y) => (y.savedAt - x.savedAt) || (x.text < y.text ? 1 : x.text > y.text ? -1 : 0));
  const top = all[0];
  const rank = (r) => [num(r.savedAt) ?? 0, String(r.text ?? ''), canonical(omit(r, ['otherVersions']))];
  const base = cmpRank(rank(a), rank(b)) >= 0 ? a : b;
  const out = { ...omit(base, ['otherVersions']), text: top.text, savedAt: top.savedAt };
  const rest = all.slice(1, 1 + NOTE_KEEP);
  if (rest.length) out.otherVersions = rest;
  return out;
}

function joinProfile(a, b) {
  const w = canonical(omit(a, ['personIds'])) >= canonical(omit(b, ['personIds'])) ? a : b;
  const ids = [...new Set([...(a.personIds || []), ...(b.personIds || []), a.personId, b.personId].filter(Boolean))].sort();
  return { ...w, personIds: ids };
}

export const JOIN = {
  profiles: joinProfile,
  lessonProgress: joinLessonProgress,
  testAttempts: joinTestAttempt,
  questionAttempts: (a, b) => pickRow('attempts', a, b),
  xpEvents: (a, b) => pickRow('xp', a, b),
  courseNotes: joinNote,
  enrollments: joinEnrollment,
};

/* ----------------------------------------------------------- merges */

/** Strip what never travels: the local xpEvents id. */
export function portable(store, row) {
  if (store === 'xpEvents' && row && 'id' in row) { const { id: _id, ...rest } = row; return rest; }
  return row;
}

/** Union of two row lists of one store, joined by key, sorted by key. */
export function mergeStore(store, a = [], b = []) {
  const keyOf = KEY_OF[store], join = JOIN[store];
  const m = new Map();
  for (const raw of [...a, ...b]) {
    const r = portable(store, raw);
    const k = keyOf(r);
    m.set(k, m.has(k) ? join(m.get(k), r) : r);
  }
  return [...m.entries()].sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)).map((e) => e[1]);
}

/** merge(a, b): commutative, associative, idempotent. */
export function mergeSnapshots(a = {}, b = {}) {
  const out = { profiles: mergeStore('profiles', a.profiles, b.profiles) };
  for (const s of SYNC_STORES) out[s] = mergeStore(s, a[s], b[s]);
  return out;
}

/* ------------------------------------------------- profile identity */

/**
 * Rewrite incoming rows from a remote profileId to the local one it was
 * matched to. map: { remoteProfileId: localProfileId }. Embedded copies are
 * rewritten too: the practice XP sourceKey practice:<profileId>:<planId>
 * (else the same plan pays twice) and the profiles row itself.
 * Rows of an unmapped profile are dropped (skipped by the parent).
 */
export function remapSnapshot(snap, map) {
  const to = (pid) => (Object.prototype.hasOwnProperty.call(map, pid) ? map[pid] : null);
  const out = {};
  out.profiles = (snap.profiles || []).filter((p) => to(p.profileId)).map((p) => ({ ...p, profileId: to(p.profileId) }));
  for (const s of SYNC_STORES) {
    out[s] = (snap[s] || []).filter((r) => to(r.profileId)).map((r) => {
      const pid = to(r.profileId);
      const row = { ...r, profileId: pid };
      if (s === 'xpEvents' && typeof row.sourceKey === 'string' && row.sourceKey.startsWith(`practice:${r.profileId}:`)) {
        row.sourceKey = `practice:${pid}:${row.sourceKey.slice(`practice:${r.profileId}:`.length)}`;
      }
      return row;
    });
  }
  return out;
}

/** Every personId a profile answers to: its own plus the ones linked to it. */
export function personIdsOf(profile, links = {}) {
  const ids = new Set([profile.personId, ...(profile.personIds || [])].filter(Boolean));
  Object.entries(links).forEach(([remote, local]) => { if (local === profile.profileId) ids.add(remote); });
  return [...ids].sort();
}

/**
 * Match each incoming profile to a local one by personId, never by name and
 * never by an equal profileId (the literal default_student exists on every
 * device). links: meta sync_links { remotePersonId: localProfileId }.
 * Returns [{ remote, local | null, how: 'person' | 'link' | null }].
 */
export function matchProfiles(incoming = [], local = [], links = {}) {
  return incoming.map((remote) => {
    const ids = personIdsOf(remote);
    const hits = new Map();
    local.forEach((l) => {
      const mine = personIdsOf(l, links);
      if (ids.some((id) => mine.includes(id))) hits.set(l.profileId, l.personId && ids.includes(l.personId) ? 'person' : 'link');
    });
    if (hits.size === 1) { const [[pid, how]] = [...hits.entries()]; return { remote, local: local.find((l) => l.profileId === pid), how }; }
    return { remote, local: null, how: null };
  });
}

/* ------------------------------------------------------------- plan */

/**
 * What applying `incoming` (already remapped) to `local` writes.
 * Returns { puts: { store: rows }, counts: { store: n }, total }.
 * Never deletes. A local profile row is never overwritten; only a profile
 * new to this device is added. xpEvents puts keep the local autoincrement
 * id of the row they replace. Applying the same file twice plans 0 writes.
 */
export function planMerge(local, incoming) {
  const puts = {}, counts = {};
  let total = 0;
  const localProfiles = new Set((local.profiles || []).map((p) => p.profileId));
  const newProfiles = [];
  const seenNew = new Set();
  (incoming.profiles || []).forEach((p) => {
    if (!localProfiles.has(p.profileId) && !seenNew.has(p.profileId)) { seenNew.add(p.profileId); newProfiles.push(p); }
  });
  if (newProfiles.length) { puts.profiles = newProfiles; counts.profiles = newProfiles.length; total += newProfiles.length; }

  for (const s of SYNC_STORES) {
    const keyOf = KEY_OF[s];
    const before = new Map();
    (local[s] || []).forEach((r) => before.set(keyOf(portable(s, r)), r));
    const merged = mergeStore(s, local[s], incoming[s]);
    const rows = [];
    for (const r of merged) {
      const k = keyOf(r);
      const old = before.get(k);
      if (old && canonical(portable(s, old)) === canonical(r)) continue;
      rows.push(s === 'xpEvents' && old && old.id != null ? { ...r, id: old.id } : r);
    }
    if (rows.length) { puts[s] = rows; counts[s] = rows.length; total += rows.length; }
  }
  return { puts, counts, total };
}

/* ------------------------------------------ export-side and checking */

/**
 * The rows that travel. Since D55 (owner, 2026-11-16) every row does,
 * in-progress test attempts and practice runs too, so a test or a practice
 * walk started on one device resumes on the other (joinOpenAttempt; the
 * TestEngine pointer: activePointers; the practice run: core/practice
 * resumableRun). Kept as a function so a later exception has one home.
 */
export function travelling(_store, _row) {
  return true;
}

/* ------------------------------------------------ resume pointers */

const NO_POINTER = ['practice:', 'practice-run:'];
const answeredCount = (r) => (isObj(r.answers) ? Object.keys(r.answers).filter((k) => isAnswered(r.answers, r.answeredAt, k)).length : 0);

/**
 * TestEngine resumes the attempt that meta active_<profileId>_<testId>
 * names. After a merge, for one profile: rows are its merged testAttempts,
 * current a Map testId -> attemptId of its pointers now. Returns
 * { set: [[testId, attemptId]], del: [testId] }.
 *  - A test with attempts in progress started after its latest finished
 *    one points at the best of them: most answers, then latest
 *    lastUpdated, then attemptId. Every device picks the same one.
 *  - A pointer whose attempt is now finished (finished on the other
 *    device) is removed, so the next open starts afresh, never reopens it.
 *  - Practice tests (practice:*, their definition stays on the device that
 *    built it) and practice runs (practice-run:*, no pointer) are left alone.
 */
export function activePointers(rows = [], current = new Map()) {
  const byTest = new Map();
  for (const r of rows) {
    const t = String(r?.testId || '');
    if (!t || NO_POINTER.some((p) => t.startsWith(p))) continue;
    (byTest.get(t) || byTest.set(t, []).get(t)).push(r);
  }
  const set = [], del = [];
  for (const [testId, list] of [...byTest.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    const lastDone = Math.max(-Infinity, ...list.filter((r) => r.completedAt).map((r) => num(r.completedAt) ?? 0));
    const open = list.filter((r) => !r.completedAt && (num(r.lastUpdated) ?? 0) > lastDone);
    const best = open.reduce((x, y) => (!x || cmpRank(
      [answeredCount(y), num(y.lastUpdated) ?? -Infinity, String(y.attemptId)],
      [answeredCount(x), num(x.lastUpdated) ?? -Infinity, String(x.attemptId)],
    ) > 0 ? y : x), null);
    const cur = current.get(testId);
    if (best) { if (cur !== best.attemptId) set.push([testId, best.attemptId]); continue; }
    const pointed = cur ? list.find((r) => r.attemptId === cur) : null;
    if (pointed && pointed.completedAt) del.push(testId);
  }
  return { set, del };
}

/**
 * Default 7 through a merge (D55): a child with ZERO enrollment rows here
 * sees every course on this device. If the merge brings that child rows
 * from another device, the shelf would narrow to those. So the child also
 * gets an active row for every course registered here that the incoming
 * rows do not mention: the shelf keeps everything it showed, plus what came.
 * Pure. Returns the rows to add (source 'sync').
 */
export function keepShelf({ localEnrollments = [], incomingEnrollments = [], profileIds = [], bundleIds = [], now = 0, deviceId = null }) {
  const out = [];
  for (const pid of profileIds) {
    if (localEnrollments.some((r) => r.profileId === pid)) continue;
    const inc = incomingEnrollments.filter((r) => r.profileId === pid);
    if (!inc.length) continue;
    const named = new Set(inc.map((r) => r.courseId));
    [...new Set(bundleIds)].sort().forEach((courseId) => {
      if (named.has(courseId)) return;
      out.push({ profileId: pid, courseId, status: 'active', enrolledAt: now, lastAccessedAt: null, rev: 1, updatedAt: now, deviceId, source: 'sync' });
    });
  }
  return out;
}

/* ------------------------------------------- courses that travel (D61) */

const SHELF_MAX = 200;
const okId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 512;

/** An http(s) manifest URL a peer sent, or null. */
export function okSourceUrl(v) {
  if (typeof v !== 'string' || v.length > 2048) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch { return null; }
}

/**
 * True for an address only the device it was typed on can open:
 * localhost (and *.localhost), 127.x.x.x, ::1, 0.0.0.0. A course added on
 * another device with such an address cannot load here unless both are the
 * same machine (D61: kept pending with a plain note).
 */
export function isLoopbackUrl(v) {
  let h;
  try { h = new URL(v).hostname.toLowerCase(); } catch { return false; }
  h = h.replace(/^\[|\]$/g, '');
  return h === 'localhost' || h.endsWith('.localhost') || /^127\.\d+\.\d+\.\d+$/.test(h) || h === '::1' || h === '0:0:0:0:0:0:0:1' || h === '0.0.0.0';
}

/** The aggregator (bundle-manifest.json) a course came in through, or null. */
function okVia(v) {
  if (!isObj(v)) return null;
  const url = okSourceUrl(v.url);
  return url && okId(v.bundleManifestId) ? { url, bundleManifestId: v.bundleManifestId } : null;
}

/**
 * The courses this device shares with another one (D55, D61): every
 * registered course source, with the children of this device that have it
 * on their shelf, and the aggregator it came in through (if any). A child
 * with zero enrollment rows sees every course (data-model sec 5), so it is
 * on every shelf; otherwise only an active row counts.
 * sources: courseSources rows; enrollments: all rows; profileIds: this
 * device's children. Returns [{ bundleId, sourceUrl, title, shelf, via? }].
 */
export function coursesOf(sources = [], enrollments = [], profileIds = []) {
  const rowsOf = new Map(profileIds.map((p) => [p, []]));
  enrollments.forEach((r) => { if (r && rowsOf.has(r.profileId)) rowsOf.get(r.profileId).push(r); });
  const out = [];
  for (const s of sources) {
    const url = okSourceUrl(s?.sourceUrl);
    if (!s || !okId(s.bundleId) || !url) continue;
    const t = s.manifest?.title;
    const title = String((typeof t === 'string' ? t : t?.en) || s.bundleId).slice(0, 120);
    const shelf = profileIds.filter((pid) => {
      const rows = rowsOf.get(pid);
      return !rows.length || rows.some((r) => r.courseId === s.bundleId && r.status !== 'archived' && r.status !== 'removed');
    }).sort();
    const c = { bundleId: s.bundleId, sourceUrl: url, title, shelf };
    const via = okVia(s.viaAggregator);
    if (via) c.via = via;
    out.push(c);
  }
  return out.sort((x, y) => (x.bundleId < y.bundleId ? -1 : 1)).slice(0, SHELF_MAX);
}

/** A peer's course list (untrusted): shape-checked, at most SHELF_MAX. */
export function sanitizeCourses(raw) {
  const out = [];
  for (const c of Array.isArray(raw) ? raw.slice(0, SHELF_MAX) : []) {
    const url = okSourceUrl(c?.sourceUrl);
    if (!isObj(c) || !okId(c.bundleId) || !url) continue;
    const row = {
      bundleId: c.bundleId, sourceUrl: url,
      title: typeof c.title === 'string' && c.title.trim() ? c.title.slice(0, 120) : c.bundleId,
      shelf: Array.isArray(c.shelf) ? [...new Set(c.shelf.filter(okId))].sort() : [],
    };
    const via = okVia(c.via);
    if (via) row.via = via;
    out.push(row);
  }
  return out;
}

/**
 * Combine course lists (from several devices): a join. Union by bundleId;
 * one bundle listed twice keeps the entry whose canonical JSON (without the
 * shelf) sorts last, and the union of the shelves (`enrollFor`).
 */
export function mergeCourseLists(a = [], b = []) {
  const m = new Map();
  for (const c of [...a, ...b]) {
    const cur = m.get(c.bundleId);
    if (!cur) { m.set(c.bundleId, { ...c, enrollFor: [...new Set(c.enrollFor || [])].sort() }); continue; }
    const pick = canonical(omit(cur, ['enrollFor'])) >= canonical(omit(c, ['enrollFor'])) ? cur : c;
    m.set(c.bundleId, { ...omit(pick, ['enrollFor']), enrollFor: [...new Set([...(cur.enrollFor || []), ...(c.enrollFor || [])])].sort() });
  }
  return [...m.values()].sort((x, y) => (x.bundleId < y.bundleId ? -1 : 1));
}

/**
 * Whether the parent removed this course on this device (D61): a
 * courseSourceRemovedDefaults row with its bundleId, or (rows from before
 * D61, defaults only) its manifest URL.
 */
export function isRemovedCourse(c, removed = []) {
  return removed.some((r) => r && ((r.bundleId && r.bundleId === c.bundleId) || (r.kind !== 'aggregate' && r.url && r.url === c.sourceUrl)));
}

/** Whether the parent removed this aggregator registration here. */
export function isRemovedAggregator(via, removed = []) {
  return !!via && removed.some((r) => r && ((r.bundleManifestId && r.bundleManifestId === via.bundleManifestId) || (r.url && r.url === via.url)));
}

/**
 * What to add here from another device's list (D61: pairing is the
 * parent's approval, so no question): every course not registered here and
 * not removed here by the parent. One entry per bundleId.
 */
export function coursesToAdd(remote = [], { local = new Set(), removed = [] } = {}) {
  const seen = new Set();
  return remote.filter((c) => {
    if (!c || local.has(c.bundleId) || seen.has(c.bundleId) || isRemovedCourse(c, removed)) return false;
    seen.add(c.bundleId);
    return true;
  });
}

/** A remote shelf (remote profile ids) as local children, through map { remote: local }. */
export function enrollForOf(shelf = [], map = {}) {
  return [...new Set(shelf.map((p) => (Object.prototype.hasOwnProperty.call(map, p) ? map[p] : null)).filter(okId))].sort();
}

/**
 * After a course from another device is added here: the local children to
 * enroll. Only a child that already has enrollment rows and none for this
 * course (default 7: zero rows means "sees every course", never narrowed;
 * an archived row is the child's own choice and stays).
 */
export function enrollTargets(bundleId, enrollFor = [], enrollments = []) {
  return enrollFor.filter((pid) => {
    const rows = enrollments.filter((r) => r.profileId === pid);
    return rows.length > 0 && !rows.some((r) => r.courseId === bundleId);
  });
}

/** A pending course is tried again at most this often (D61). */
export const COURSE_RETRY_MS = 10 * 60 * 1000;
/** ...but the first time in an app session after this long. */
export const COURSE_RETRY_OPEN_MS = 30 * 1000;

/**
 * Whether a pending course is due another try. triedThisSession: already
 * tried since the app opened (then COURSE_RETRY_MS, else
 * COURSE_RETRY_OPEN_MS, so opening the app retries soon).
 */
export function retryDue(entry, now, triedThisSession = false) {
  if (!entry || !Number.isFinite(entry.lastTryAt)) return true;
  return now - entry.lastTryAt >= (triedThisSession ? COURSE_RETRY_MS : COURSE_RETRY_OPEN_MS);
}

const KEY_FIELDS = {
  lessonProgress: ['lessonId'], testAttempts: ['attemptId'], questionAttempts: ['attemptKey'],
  xpEvents: [], courseNotes: ['bundleId', 'noteKey'], enrollments: ['courseId'],
};
export const MAX_ROWS = 200000;

/**
 * Shape-check an incoming snapshot (untrusted: it arrives by file, link or
 * peer). Keeps only the allowlisted stores and rows whose key fields are
 * strings; never passes courseSources, meta or anything else through.
 * Returns { snap, dropped }.
 */
export function sanitizeSnapshot(raw) {
  const snap = { profiles: [] };
  let dropped = 0;
  const isObj = (r) => r && typeof r === 'object' && !Array.isArray(r);
  const okId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 512;
  (Array.isArray(raw?.profiles) ? raw.profiles : []).forEach((p) => {
    if (isObj(p) && okId(p.profileId)) {
      const personIds = Array.isArray(p.personIds) ? p.personIds.filter(okId) : undefined;
      snap.profiles.push(setIf({ ...p }, 'personIds', personIds));
    } else dropped++;
  });
  let rows = 0;
  for (const s of SYNC_STORES) {
    snap[s] = [];
    const list = Array.isArray(raw?.[s]) ? raw[s] : [];
    for (const r of list) {
      if (rows >= MAX_ROWS) { dropped++; continue; }
      if (!isObj(r) || !okId(r.profileId) || !KEY_FIELDS[s].every((f) => okId(r[f]))) { dropped++; continue; }
      if (s === 'xpEvents' && !(Number.isFinite(Number(r.points)))) { dropped++; continue; }
      if (s === 'courseNotes' && typeof r.text !== 'string') { dropped++; continue; }
      if (!travelling(s, r)) { dropped++; continue; }
      snap[s].push(r);
      rows++;
    }
  }
  return { snap, dropped };
}

/** The records derive.js reads, for one profile of a snapshot (tests, previews). */
export function recordsFromSnapshot(snap, profileId) {
  const mine = (s) => (snap[s] || []).filter((r) => r.profileId === profileId);
  return {
    attempts: mine('questionAttempts'),
    runs: mine('testAttempts').map(toRun).filter(Boolean),
    xp: mine('xpEvents'),
    lessonDays: mine('lessonProgress').filter((l) => l.completed && l.completedAt).map((l) => localDay(l.completedAt)).filter(Boolean),
  };
}
