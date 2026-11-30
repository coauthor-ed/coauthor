/**
 * Cross-device merge engine (Q-104, serverless-sync-options sec 15.5 step 1).
 *
 * Pure: no DOM, no IndexedDB, no crypto; the clock only through an optional
 * `now` (default Date.now()) for the P-143 clock guard (metaRows.latestBound). Every transport (file,
 * link, QR, WebRTC) only moves a SNAPSHOT; this file decides how two
 * snapshots combine. Each per-store rule is a join: commutative,
 * associative and idempotent, so devices may merge in any order, through a
 * third device, and as often as they like. Unit tests:
 * test/unit/syncMerge.test.mjs.
 *
 * A snapshot is plain data:
 *   { profiles: [...], lessonProgress: [...], testAttempts: [...],
 *     questionAttempts: [...], calibrationEvents: [...], xpEvents: [...], courseNotes: [...],
 *     enrollments: [...], practiceTests: [...],
 *     answerSummaries: [...], answerDays: [...],
 *     parentSettings: [...], deletedAttempts: [...], answersBefore: [...] }
 *     (the last three: meta rows, metaRows.js)
 * Every row carries profileId, so profiles never mix (keys include it).
 *
 * Rules:
 *   lessonProgress    completion is OR with the earliest completedAt; the
 *                     resume pointer and every other field come whole from
 *                     one row (highest lastUpdated, then canonical JSON);
 *                     lastUpdated / lastAccessedAt take the max.
 *   testAttempts      union; for one attemptId a submitted row beats an
 *                     in-progress one, then lastUpdated, then canonical.
 *                     lastAccessedAt takes the max. Nothing is deleted,
 *                     except an attempt with a deletedAttempts row.
 *                     Two in-progress copies (D55): every answer kept, the
 *                     later answeredAt per position; resume at the first
 *                     unanswered position (joinOpenAttempt).
 *   questionAttempts  union (append-only, unique attemptKey), minus the rows
 *                     the merged folds cover (P-143, below).
 *   answerSummaries   one fold per question (practice/history.js): rank
 *                     [before, n, canonical], the max wins whole.
 *   answerDays        one fold per local day: rank [n, run fact count, canonical], max wins.
 *   answersBefore     the watermark (meta answers_before_<pid>): max day.
 *   calibrationEvents union (append-only, unique eventKey), same join.
 *   xpEvents          union by [profileId, sourceKey] (old rows without one:
 *                     reason + time + points); the earliest award wins
 *                     (derive.js pickRow). The local autoincrement id never
 *                     travels.
 *   courseNotes       newest text wins (savedAt, then text); the other texts
 *                     are kept in otherVersions (at most NOTE_KEEP), so a
 *                     concurrent edit is never lost.
 *   enrollments       last writer wins by rev, updatedAt, deviceId; enrolledAt
 *                     takes the min, lastAccessedAt the max.
 *   practiceTests     newest wins (updatedAt, else createdAt, then canonical);
 *                     a deleted one (deletedAt: a tombstone, no questions)
 *                     beats any live copy whatever the clocks say, so a
 *                     delete never comes back (P-055).
 *   parentSettings    per field, the newest change wins (P-056,
 *                     parentSettings.js joinSettings).
 *   deletedAttempts   union, the earliest delete. The testAttempts row it
 *                     names is removed from the merge and from the device,
 *                     whatever the clocks say: a retake's delete is final.
 *   profiles          union by profileId; personIds union. Applying never
 *                     overwrites a local profile row (name, avatar, look stay).
 * Covered rows (P-143, docs/practice-record-cleanup.md step 3): a
 * questionAttempts row whose day < max(its question's merged summary.before,
 * the merged watermark) is already inside a fold. mergeSnapshots and
 * planMerge drop it, buildSnapshot and rowsToSend never send it, so it is
 * never written back (an older app keeps resending such rows: they stop
 * here). The bound is the max of both, not history.isCovered's "summary
 * else watermark": the filter must only grow as the joins grow, or the merge
 * order would matter. Rows between the two bounds stay readable locally
 * until the next compaction folds them (history.splitHistory).
 * Derived values (streak, flasks, XP total, level, lamps, badges) are never
 * merged: they are recomputed from the merged rows (practice/derive.js).
 */
import { canonical, pickRow, xpKeyOf, toRun, localDay } from '../practice/derive.js';
import { joinSettings } from '../parentSettings.js';
import { META_STORES, cleanMetaRow, okBound } from './metaRows.js';
import { answerDay, splitHistory, SUMMARY_FIELDS, DAY_FIELDS, ANSWER_STORES, watermarkKey } from '../practice/history.js';

/** The object stores that travel as they are. */
export const IDB_SYNC_STORES = ['lessonProgress', 'testAttempts', 'questionAttempts', 'xpEvents', 'courseNotes', 'enrollments', 'calibrationEvents', 'practiceTests', 'answerSummaries', 'answerDays'];
/** Every list in a snapshot: those stores, then the meta rows that travel. */
export const SYNC_STORES = [...IDB_SYNC_STORES, ...META_STORES];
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
  calibrationEvents: (r) => `${r.profileId}|${r.eventKey}`,
  xpEvents: (r) => (r.sourceKey ? xpKeyOf(r) : `${r.profileId}|${r.reason}:${r.timestamp ?? r.at}:${Math.round(r.points) || 0}`),
  courseNotes: (r) => `${r.profileId}|${r.bundleId}|${r.noteKey}`,
  enrollments: (r) => `${r.profileId}|${r.courseId}`,
  practiceTests: (r) => `${r.profileId}|${r.practiceTestId}`,
  parentSettings: (r) => String(r.profileId),
  deletedAttempts: (r) => `${r.profileId}|${r.attemptId}`,
  answerSummaries: (r) => `${r.profileId}|${r.questionKey}`,
  answerDays: (r) => `${r.profileId}|${r.day}`,
  answersBefore: (r) => String(r.profileId),
};

/* ------------------------------------------------------------ joins */

const LP_SETS = ['seenDetours', 'compressed', 'expanded', 'forksTaken']; // Q-135a: grow-only id lists, merged by union
const LP_LATTICE = ['completed', 'completedAt', 'lastUpdated', 'lastAccessedAt', ...LP_SETS];
function joinLessonProgress(a, b) {
  const rank = (r) => [num(r.lastUpdated) ?? -Infinity, canonical(omit(r, LP_LATTICE))];
  const w = cmpRank(rank(a), rank(b)) >= 0 ? a : b;
  const out = { ...w };
  const done = !!(a.completed || b.completed);
  setIf(out, 'completed', a.completed === undefined && b.completed === undefined ? undefined : done);
  setIf(out, 'completedAt', minOf(a.completedAt, b.completedAt));
  setIf(out, 'lastUpdated', maxOf(a.lastUpdated, b.lastUpdated));
  setIf(out, 'lastAccessedAt', maxOf(a.lastAccessedAt, b.lastAccessedAt));
  for (const k of LP_SETS) {
    const u = [...new Set([...(Array.isArray(a[k]) ? a[k] : []), ...(Array.isArray(b[k]) ? b[k] : [])])].sort();
    if (u.length) out[k] = u; else delete out[k];
  }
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

/**
 * practiceTests (P-055). A test is written once and never edited in place, so
 * a delete is final: the tombstone wins even from a device with a slow clock.
 */
function joinPracticeTest(a, b) {
  const rank = (r) => [r.deletedAt ? 1 : 0, num(r.updatedAt) ?? num(r.createdAt) ?? -Infinity, canonical(r)];
  return cmpRank(rank(a), rank(b)) >= 0 ? a : b;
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

const runCount = (r) => (r.runs && typeof r.runs === 'object' ? Object.keys(r.runs).length : 0);
const dayRank = (r) => [num(r.n) ?? -1, runCount(r), canonical(r)];
export const JOIN = {
  profiles: joinProfile,
  lessonProgress: joinLessonProgress,
  testAttempts: joinTestAttempt,
  questionAttempts: (a, b) => pickRow('attempts', a, b),
  calibrationEvents: (a, b) => pickRow('attempts', a, b),
  xpEvents: (a, b) => pickRow('xp', a, b),
  courseNotes: joinNote,
  enrollments: joinEnrollment,
  practiceTests: joinPracticeTest,
  parentSettings: (a, b) => ({ profileId: a.profileId, ...joinSettings(a, b) }),
  deletedAttempts: (a, b) => (cmpRank([num(a.deletedAt) ?? Infinity, canonical(a)], [num(b.deletedAt) ?? Infinity, canonical(b)]) <= 0 ? a : b),
  answerSummaries: (a, b) => (cmpRank([String(a.before), num(a.n) ?? -1, canonical(a)], [String(b.before), num(b.n) ?? -1, canonical(b)]) >= 0 ? a : b),
  // Rank [n, run facts, canonical]: compaction may add a run fact to an existing day row with the same n (D14e).
  answerDays: (a, b) => (cmpRank(dayRank(a), dayRank(b)) >= 0 ? a : b),
  answersBefore: (a, b) => (String(a.before) >= String(b.before) ? a : b),
};

/* ---------------------------------------------- covered rows (P-143) */

/** One child's fold bounds: { q: Map questionKey -> before, before: watermark|null }. */
function childBounds(summaries = [], marks = [], now = Date.now()) {
  const q = new Map();
  let before = null;
  // A bound later than metaRows.latestBound(now) covers nothing (clock guard, D14a).
  for (const s of summaries) {
    if (!s || !s.questionKey || !okBound(s.before, now)) continue;
    const o = q.get(s.questionKey);
    if (!o || s.before > o) q.set(s.questionKey, s.before);
  }
  for (const m of marks) if (m && okBound(m.before, now) && (!before || m.before > before)) before = m.before;
  return { q, before };
}

/** Join of two childBounds (max per question, max watermark). */
export function joinBounds(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  const q = new Map(a.q);
  b.q.forEach((v, k) => { if (!q.has(k) || v > q.get(k)) q.set(k, v); });
  return { q, before: !a.before ? b.before : !b.before || a.before >= b.before ? a.before : b.before };
}

/** Map profileId -> childBounds, from a snapshot's answerSummaries + answersBefore. */
export function answerBounds(snap = {}, now = Date.now()) {
  const by = new Map();
  const get = (pid) => by.get(pid) || by.set(pid, { s: [], m: [] }).get(pid);
  (snap.answerSummaries || []).forEach((r) => r && get(r.profileId).s.push(r));
  (snap.answersBefore || []).forEach((r) => r && get(r.profileId).m.push(r));
  return new Map([...by.entries()].map(([pid, x]) => [pid, childBounds(x.s, x.m, now)]));
}

/** childBounds of one child's rows (rowsByStore of one profile). */
export const boundsOf = (rowsByStore = {}, now = Date.now()) => childBounds(rowsByStore.answerSummaries, rowsByStore.answersBefore, now);

/** True when b (childBounds) covers the questionAttempts row: day < max(summary.before, watermark). */
export function coveredBy(b, row) {
  if (!b || !row || !row.questionKey) return false;
  const day = answerDay(row);
  if (!day) return false;
  const s = b.q.get(row.questionKey);
  const bound = s && (!b.before || s > b.before) ? s : b.before;
  return !!bound && day < bound;
}

/** questionAttempts rows not covered; bounds: Map profileId -> childBounds. */
export function dropCovered(rows = [], bounds = new Map()) {
  if (!bounds.size) return rows;
  return rows.filter((r) => !coveredBy(bounds.get(r?.profileId), r));
}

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

/** testAttempts rows without the ones a retake deleted (P-056). */
export function liveAttempts(attempts = [], deleted = []) {
  if (!deleted.length) return attempts;
  const gone = new Set(deleted.map(KEY_OF.deletedAttempts));
  return attempts.filter((r) => !gone.has(KEY_OF.testAttempts(r)));
}

/** merge(a, b): commutative, associative, idempotent. */
export function mergeSnapshots(a = {}, b = {}, { now = Date.now() } = {}) {
  const out = { profiles: mergeStore('profiles', a.profiles, b.profiles) };
  for (const s of SYNC_STORES) out[s] = mergeStore(s, a[s], b[s]);
  out.testAttempts = liveAttempts(out.testAttempts, out.deletedAttempts);
  out.questionAttempts = dropCovered(out.questionAttempts, answerBounds(out, now));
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
 * Returns { puts: { store: rows }, dels: { testAttempts: rows }, counts: { store: n }, total }.
 * questionAttempts rows the merged folds cover are left out (P-143).
 * The only deletes are finished or stale attempts named by a deletedAttempts
 * row; that row is what gets counted. A local profile row is never overwritten; only a profile
 * new to this device is added. xpEvents puts keep the local autoincrement
 * id of the row they replace. Applying the same file twice plans 0 writes.
 */
export function planMerge(local, incoming, { now = Date.now() } = {}) {
  const puts = {}, counts = {};
  let total = 0;
  const localProfiles = new Set((local.profiles || []).map((p) => p.profileId));
  const newProfiles = [];
  const seenNew = new Set();
  (incoming.profiles || []).forEach((p) => {
    if (!localProfiles.has(p.profileId) && !seenNew.has(p.profileId)) { seenNew.add(p.profileId); newProfiles.push(p); }
  });
  if (newProfiles.length) { puts.profiles = newProfiles; counts.profiles = newProfiles.length; total += newProfiles.length; }

  const gone = mergeStore('deletedAttempts', local.deletedAttempts, incoming.deletedAttempts);
  const dels = { testAttempts: [] };
  if (gone.length) {
    const live = new Set(liveAttempts(local.testAttempts, gone));
    dels.testAttempts = (local.testAttempts || []).filter((r) => !live.has(r));
  }
  const bounds = answerBounds({
    answerSummaries: mergeStore('answerSummaries', local.answerSummaries, incoming.answerSummaries),
    answersBefore: mergeStore('answersBefore', local.answersBefore, incoming.answersBefore),
  }, now);
  for (const s of SYNC_STORES) {
    const keyOf = KEY_OF[s];
    const before = new Map();
    (local[s] || []).forEach((r) => before.set(keyOf(portable(s, r)), r));
    const all = mergeStore(s, local[s], incoming[s]);
    // Covered rows are never put (a local one stays until compaction deletes it).
    const merged = s === 'testAttempts' ? liveAttempts(all, gone) : s === 'questionAttempts' ? dropCovered(all, bounds) : all;
    const rows = [];
    for (const r of merged) {
      const k = keyOf(r);
      const old = before.get(k);
      if (old && canonical(portable(s, old)) === canonical(r)) continue;
      rows.push(s === 'xpEvents' && old && old.id != null ? { ...r, id: old.id } : r);
    }
    if (rows.length) { puts[s] = rows; counts[s] = rows.length; total += rows.length; }
  }
  return { puts, dels, counts, total };
}

/* ------------------------------------------ export-side and checking */

/**
 * The rows that travel. Since D55 (owner, 2026-11-16) every attempt does,
 * in-progress test attempts and practice runs too, so a test or a practice
 * walk started on one device resumes on the other (joinOpenAttempt; the
 * TestEngine pointer: activePointers; the practice run: core/practice
 * resumableRun). One exception (P-055): the old daily/weekly plan rows in
 * practiceTests (criteria.auto). Two devices built those separately under one
 * id, so joining them would put one device's answers on the other's questions.
 */
export function travelling(store, row) {
  if (store !== 'practiceTests') return true;
  if (row?.criteria?.auto) return false;
  // P141 assignment: a teacher's own questions live only in the row, and a peer's
  // cleanPracticeTest would reject the whole row for them. A refs-only one travels.
  if (row?.criteria?.kind === 'assignment' && Array.isArray(row.questions) && row.questions.some((q) => q?._inline)) return false;
  return true;
}

/* ------------------------------------------------ resume pointers */

const NO_POINTER = ['practice:auto-', 'practice-run:'];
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
 *    device) or deleted by a retake there (gone: deletedAttempts rows,
 *    whose completedAt still counts as that test's finish) is removed, so
 *    the next open starts afresh, never reopens it.
 *  - Old plan tests (practice:auto-*, their definition stays on the device
 *    that built it, see travelling) and practice runs (practice-run:*, no
 *    pointer) are left alone. A parent's practice test resumes like any other.
 */
export function activePointers(rows = [], current = new Map(), gone = []) {
  const byTest = new Map(), goneByTest = new Map();
  for (const [list, into] of [[rows, byTest], [gone, goneByTest]]) {
    for (const r of list) {
      const t = String(r?.testId || '');
      if (!t || NO_POINTER.some((p) => t.startsWith(p))) continue;
      (into.get(t) || into.set(t, []).get(t)).push(r);
    }
  }
  for (const t of goneByTest.keys()) if (!byTest.has(t)) byTest.set(t, []);
  const set = [], del = [];
  for (const [testId, list] of [...byTest.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    const deleted = goneByTest.get(testId) || [];
    const lastDone = Math.max(-Infinity, ...[...list, ...deleted].filter((r) => r.completedAt).map((r) => num(r.completedAt) ?? 0));
    const open = list.filter((r) => !r.completedAt && (num(r.lastUpdated) ?? 0) > lastDone);
    const best = open.reduce((x, y) => (!x || cmpRank(
      [answeredCount(y), num(y.lastUpdated) ?? -Infinity, String(y.attemptId)],
      [answeredCount(x), num(x.lastUpdated) ?? -Infinity, String(x.attemptId)],
    ) > 0 ? y : x), null);
    const cur = current.get(testId);
    if (best) { if (cur !== best.attemptId) set.push([testId, best.attemptId]); continue; }
    const pointed = cur ? list.find((r) => r.attemptId === cur) : null;
    if (pointed?.completedAt || deleted.some((r) => r.attemptId === cur)) del.push(testId);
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
  lessonProgress: ['lessonId'], testAttempts: ['attemptId'], questionAttempts: ['attemptKey'], calibrationEvents: ['eventKey'],
  xpEvents: [], courseNotes: ['bundleId', 'noteKey'], enrollments: ['courseId'],
  practiceTests: ['practiceTestId'],
  parentSettings: [], deletedAttempts: ['attemptId', 'testId'],
  answerSummaries: ['questionKey'], answerDays: ['day'], answersBefore: [],
};
export const MAX_ROWS = 200000;
const WATERMARK_PREFIX = watermarkKey('');
const MAX_TEST_QUESTIONS = 5000;
/** What PracticeTestBuilder / plan.js write into a question descriptor. */
const QUESTION_FIELDS = { weight: 'number', _qtype: 'string', chapterId: 'string', topicId: 'string' };

/** A question path inside a course: no scheme, no host, no climbing out. */
export function okQuestionRef(v) {
  if (!okId(v) || /[:\\\u0000-\u001f]|%2e|%2f|%5c/i.test(v) || v !== v.trim()) return false;
  if (v.startsWith('/') && !v.startsWith('/content/')) return false;
  return !v.split(/[/?#]/).includes('..');
}
/** A bundleId (it may hold a slash) that cannot leave the courses folder. */
function okBundleId(v) {
  return okId(v) && !/[:\\%?#\u0000-\u001f]/.test(v) && v === v.trim() && v.split('/').every((p) => p && p !== '.' && p !== '..');
}

/**
 * An incoming practiceTests row, or null. TestEngine fetches each descriptor's
 * ref and lays the descriptor's own fields OVER the fetched question, so a
 * peer's row may name questions inside a course and nothing else: unknown
 * descriptor fields (simulation, image, ...) are stripped.
 */
function cleanPracticeTest(r) {
  if (!/^[A-Za-z0-9._-]+$/.test(r.practiceTestId)) return null;
  if (![r.createdAt, r.updatedAt].every((t) => t === undefined || num(t) != null)) return null;
  if (r.deletedAt !== undefined) return num(r.deletedAt) > 0 && r.questions === undefined ? r : null;
  const t = r.title;
  if (t !== undefined && typeof t !== 'string' && !(isObj(t) && typeof t.en === 'string')) return null;
  if (!Array.isArray(r.questions) || r.questions.length > MAX_TEST_QUESTIONS) return null;
  const questions = [];
  for (const q of r.questions) {
    if (!isObj(q) || q.type !== 'fixed' || !okQuestionRef(q.ref) || !okBundleId(q.bundleId)) return null;
    const out = { type: q.type, ref: q.ref, bundleId: q.bundleId };
    for (const [k, type] of Object.entries(QUESTION_FIELDS)) if (typeof q[k] === type || q[k] === null) out[k] = q[k];
    questions.push(out);
  }
  return { ...r, questions };
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const okDay = (v) => typeof v === 'string' && DAY_RE.test(v);
const okNum = (v) => typeof v === 'number' && Number.isFinite(v);
const okCount = (v) => okNum(v) && v >= 0;
const okStr = (v) => typeof v === 'string' && v.length <= 512;
const okList = (v, each) => Array.isArray(v) && v.length <= MAX_ROWS && v.every(each);
const pick = (r, fields) => { const o = {}; fields.forEach((k) => { if (r[k] !== undefined) o[k] = r[k]; }); return o; };
/** Field checks of an answerSummaries row (practice/history.js shapes); a missing field is fine. */
const SUMMARY_OK = {
  n: okCount, box: (v) => okNum(v) && v >= 1 && v <= 5, practiceRight: okCount,
  lastTryAt: (v) => v === null || okNum(v), lastAt: (v) => v === null || okNum(v),
  seen: (v) => typeof v === 'boolean', lastCorrect: (v) => v === null || typeof v === 'boolean',
  bundleId: (v) => v === null || okStr(v), chapterId: (v) => v === null || okStr(v),
  missDay: (v) => v === null || okDay(v), learnedDay: (v) => v === null || okDay(v),
  tailPlans: (v) => okList(v, okStr),
  pft: (v) => okList(v, (x) => Array.isArray(x) && x.length === 2 && okNum(x[0]) && (x[1] === 0 || x[1] === 1)),
  pch: (v) => okList(v, (x) => Array.isArray(x) && x.length === 2 && x.every((y) => y === null || okStr(y))),
};
/** An incoming answerSummaries row (known fields only), or null. */
function cleanSummary(r, now = Date.now()) {
  if (!okBound(r.before, now) || !okCount(r.n)) return null;
  const out = pick(r, SUMMARY_FIELDS);
  return Object.entries(SUMMARY_OK).every(([k, ok]) => out[k] === undefined || ok(out[k])) ? out : null;
}
/** An incoming answerDays row (known fields only), or null. */
function cleanDay(r, now = Date.now()) {
  if (!okBound(r.day, now) || !['n', 'right', 'firstTries', 'firstTryRight'].every((k) => r[k] === undefined || okCount(r[k]))) return null;
  if (r.runs !== undefined && !(isObj(r.runs) && Object.values(r.runs).every((x) => okList(x, okNum) && x.length <= 3))) return null;
  if (r.sources !== undefined && !(isObj(r.sources) && Object.values(r.sources).every((x) => okList(x, okStr)))) return null;
  return pick(r, DAY_FIELDS);
}
const CLEAN = { practiceTests: cleanPracticeTest, answerSummaries: cleanSummary, answerDays: cleanDay };

/**
 * Shape-check an incoming snapshot (untrusted: it arrives by file, link or
 * peer). Keeps only the allowlisted stores and rows whose key fields are
 * strings; rejects a watermark, summary.before or answerDays.day later than
 * metaRows.latestBound(now) (clock guard, D14a); never passes courseSources, meta (but for the two kinds in
 * metaRows.js) or anything else through.
 * Returns { snap, dropped }.
 */
export function sanitizeSnapshot(raw, { now = Date.now() } = {}) {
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
      const row = CLEAN[s] ? CLEAN[s](r, now) : META_STORES.includes(s) ? cleanMetaRow(s, r, now) : r;
      if (!row) { dropped++; continue; }
      snap[s].push(row);
      rows++;
    }
  }
  return { snap, dropped };
}

/**
 * The records derive.js reads, for one profile of a snapshot (tests,
 * previews): like practice/records.js, attempts are the uncovered raw rows
 * (history.splitHistory), seeds a Map of summaries, days the answerDays rows.
 */
export function recordsFromSnapshot(snap, profileId, now = Date.now()) {
  const mine = (s) => (snap[s] || []).filter((r) => r.profileId === profileId);
  const seeds = new Map(mine('answerSummaries').filter((r) => okBound(r.before, now)).map((r) => [r.questionKey, r]));
  return {
    attempts: splitHistory(mine('questionAttempts'), seeds, null, now),
    seeds,
    days: mine('answerDays').sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)),
    runs: mine('testAttempts').map(toRun).filter(Boolean),
    xp: mine('xpEvents'),
    lessonDays: mine('lessonProgress').filter((l) => l.completed && l.completedAt).map((l) => localDay(l.completedAt)).filter(Boolean),
  };
}

/**
 * Backup import (DataExportImportPanel) of one row of answerSummaries,
 * answerDays or meta (D14d): the row to put, or null to leave the device's
 * row as it is. The two answer lists and the meta watermark
 * answers_before_<pid> are JOINed with the device's row (JOIN, same as
 * sync) after the sync cleaners and clock guard, so an older backup never
 * lowers the watermark or replaces a newer summary. Any other meta row
 * comes back unchanged (plain put, as before). existing: the device's row
 * under the same key, or null.
 */
export const JOINED_IMPORT_STORES = ['answerSummaries', 'answerDays', 'meta'];
export function joinAnswerRow(store, row, existing = null, { now = Date.now() } = {}) {
  if (store === 'meta') {
    const key = row?.key;
    if (typeof key !== 'string' || !key.startsWith(WATERMARK_PREFIX)) return row;
    const pid = key.slice(WATERMARK_PREFIX.length);
    const mine = cleanMetaRow('answersBefore', { profileId: pid, before: row.value }, now);
    if (!mine) return null;
    const old = existing && cleanMetaRow('answersBefore', { profileId: pid, before: existing.value }, now);
    return old && JOIN.answersBefore(old, mine) === old ? null : { key, value: mine.before };
  }
  if (!CLEAN[store] || !ANSWER_STORES.includes(store)) return null;
  if (!isObj(row) || !okId(row.profileId) || !KEY_FIELDS[store].every((f) => okId(row[f]))) return null;
  const mine = CLEAN[store](row, now);
  if (!mine) return null;
  if (!existing) return mine;
  return JOIN[store](existing, mine) === existing ? null : mine;
}
