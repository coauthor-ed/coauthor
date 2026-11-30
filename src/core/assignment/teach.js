import { randomBytes, sha256hex } from '../sync/syncKeys.js';
import { newAssignmentId, encode, splitParts, MAX_QUESTIONS, MAX_COURSES } from './format.js';
import { cleanWire, cleanText, CAPS } from './clean.js';
import { PUBLISH_BASE_URL } from '../../config/publishing.js';

/**
 * Teach (P-141 WP3, spec 5.1, 5.5, A10, A12, A14): the teacher's side of an
 * assignment, kept out of src/ui (invariant 8). Pure apart from randomness
 * and CompressionStream (through format.js).
 *
 *   item (the builder's list, in order):
 *     { kind: 'ref', bundleId, base, courseTitle, ref, w, text?, bankTitle?, qtype? }
 *     { kind: 'inline', t, f, v, w, text? }      (workers 06/07: own and pasted questions)
 *   itemsToWire(items, meta) -> { ok, wire, errors }   (wire passes cleanWire unchanged)
 *   sendLinks(wire, { base }) -> { ok, parts: [{ id, n, of, link, wire }], error }
 *
 * Tests: test/unit/teachAssignment.test.mjs.
 */

export const PAGES_APP_URL = `${PUBLISH_BASE_URL}/coauthor/`;

/** A14: links go to the public Pages app, even when Teach runs on a LAN or localhost. */
/**
 * A bundle id that #/add accepts (AddCourseView) and so a homework link can
 * name. It reaches hash routes (#/module/content/courses/<id>/..., encoded in
 * #/course/<id>) and IndexedDB keys: up to 4 plain segments joined by "/"
 * (e.g. "tsaha-new-courses/motion-and-forces", which Discover and
 * CourseSourceManager.deriveBundleId already accept); no "..", no leading
 * dot, no "#", "?", "%" or space; 120 chars at most.
 */
export const LINKABLE_BUNDLE_ID = /^(?=.{1,120}$)(?!.*\.\.)[A-Za-z0-9_-][A-Za-z0-9._-]*(?:\/[A-Za-z0-9_-][A-Za-z0-9._-]*){0,3}$/;
export const linkableBundleId = (id) => LINKABLE_BUNDLE_ID.test(String(id || ''));

export function teachLinkBase(currentEngineUrl = '') {
  const here = String(currentEngineUrl || '');
  return here.startsWith(PUBLISH_BASE_URL + '/') ? here : PAGES_APP_URL;
}

/** A fresh uint32 seed (A4), from getRandomValues (Math.random fallback). */
export function newSeed(rand = randomBytes) {
  const b = rand(4);
  return ((b[0] << 24) >>> 0) + (b[1] << 16) + (b[2] << 8) + b[3];
}

export function todayIso(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

const marks = (w) => (typeof w === 'number' && Number.isFinite(w) && w > 0 ? Math.min(Math.round(w * 100) / 100, 20) : 1);

/**
 * The builder's items + { id, seed, title, by, date } -> the wire (spec 3.1).
 * Courses are de-duplicated into c[] by bundleId in first-use order.
 */
export function itemsToWire(items, { id, seed, title, by, date } = {}) {
  const errors = [];
  const list = Array.isArray(items) ? items : [];
  if (!list.length) errors.push('Tick at least one question.');
  if (list.length > MAX_QUESTIONS) errors.push(`An assignment holds at most ${MAX_QUESTIONS} questions. Make a second one for the rest.`);
  const ti = cleanText(title, CAPS.title, { oneLine: true }).trim();
  if (!ti) errors.push('Give the assignment a title.');
  const c = [];
  const q = [];
  for (const it of list.slice(0, MAX_QUESTIONS)) {
    if (it?.kind === 'ref') {
      let ci = c.findIndex((x) => x.b === it.bundleId);
      if (ci < 0) {
        if (c.length >= MAX_COURSES) { errors.push(`Questions can come from at most ${MAX_COURSES} courses.`); continue; }
        c.push({ b: it.bundleId, u: it.base, t: cleanText(it.courseTitle || it.bundleId, CAPS.courseTitle, { oneLine: true }) });
        ci = c.length - 1;
      }
      q.push({ r: [ci, it.ref], w: marks(it.w) });
    } else if (it?.kind === 'inline') {
      q.push({ t: it.t, f: it.f, w: marks(it.w), v: it.v });
    }
  }
  const wire = { v: 1, id: id || newAssignmentId(), ti, by: cleanText(by, CAPS.by, { oneLine: true }).trim(), d: date || todayIso(), seed: Number.isInteger(seed) ? seed : newSeed(), part: null, c, q };
  if (errors.length) return { ok: false, wire, errors };
  // Same gate the student's phone runs: what does not survive it is not sent.
  const checked = cleanWire(wire);
  if (!checked.ok) return { ok: false, wire, errors: checked.errors };
  if (checked.errors.length) return { ok: false, wire, errors: checked.errors };
  return { ok: true, wire, errors: [] };
}

/** The wire -> one link, or parts (A12) when the payload is over 6,000. */
export async function sendLinks(wire, { base = PAGES_APP_URL, rand } = {}) {
  const split = await splitParts(wire, rand ? { rand } : {});
  if (!split.ok) return { ok: false, parts: [], error: split.error };
  const parts = [];
  for (const w of split.parts) {
    parts.push({ id: w.id, n: w.part?.n || 1, of: w.part?.of || 1, title: w.ti, link: await encode(w, { base }), wire: w });
  }
  return { ok: true, parts, error: null };
}

/** Spec 5.5 message text. */
/**
 * Where each part of a split assignment starts (A12): [0] for one link.
 * The student's TestEngine seeds question i of a part with seed + i, i from
 * 0 in every part, so the Teach preview needs these to show the same order.
 * Same split as sendLinks(); never throws.
 */
export async function partStarts(wire) {
  try {
    const split = await splitParts(wire);
    if (!split.ok) return [0];
    const starts = [];
    let at = 0;
    for (const p of split.parts) { starts.push(at); at += (p.q || []).length; }
    return starts.length ? starts : [0];
  } catch {
    return [0];
  }
}

/** Question i of the whole list -> its index inside its own part. */
export function indexInPart(i, starts) {
  let base = 0;
  for (const s of Array.isArray(starts) ? starts : []) if (Number.isInteger(s) && s <= i && s > base) base = s;
  return i - base;
}

export function messageText({ by, title, link }) {
  const who = String(by || '').trim() || 'Your teacher';
  return `${who} sent you homework: ${String(title || '').trim()}. Open it in CoAuthor: ${link}`;
}

/** A saved row -> a fresh draft copy: new id and seed, no link, same questions. */
export function duplicateRow(row, { rand = randomBytes, now = Date.now() } = {}) {
  const id = newAssignmentId(rand);
  const seed = newSeed(rand);
  // Title kept as is: it ships to students, and the new id already
  // separates the copy (09 review item 4).
  const ti = cleanText(row?.wire?.ti || row?.title || 'Assignment', CAPS.title, { oneLine: true });
  const wire = { ...(row?.wire || {}), id, seed, ti, part: null, d: todayIso(new Date(now)) };
  return {
    assignmentId: id, title: ti, status: 'draft', wire, link: null, parts: null,
    items: Array.isArray(row?.items) ? row.items.map((it) => ({ ...it })) : null,
    createdAt: now, updatedAt: now,
  };
}

/**
 * Topic label for a teacher's row. resolveTopicLabel() falls back to the
 * raw topicId when curriculum.json does not list the topic (a course repo
 * bank); a bare slug such as "probability-scale-and-counting" reads as
 * "Probability scale and counting" here (09 review item 10).
 */
export function topicName(label) {
  const s = String(label || '').trim();
  if (!/^[a-z0-9]+([-_][a-z0-9]+)+$/.test(s)) return s;
  const w = s.replace(/[-_]+/g, ' ');
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/** Question text for a list row: the first plain string a question JSON holds as its prompt. */
export function questionText(q) {
  if (!q || typeof q !== 'object') return '';
  for (const k of ['stem', 'prompt', 'question', 'statement', 'text', 'instructions', 'assertion']) {
    const v = q[k];
    const s = typeof v === 'string' ? v : (v && typeof v.en === 'string' ? v.en : '');
    if (s.trim()) return s.replace(/\s+/g, ' ').trim();
  }
  return '';
}

/* ---- optional 4-digit PIN (A10). Hash: vendored pure-JS SHA-256 (sha256hex),
   salted; crypto.subtle is missing on the plain-HTTP portal. It keeps class
   data from a casual look on a shared phone; it is not strong security. */

export const isPin = (s) => /^\d{4}$/.test(String(s || ''));

export function makePinRecord(pin, rand = randomBytes) {
  const salt = Array.from(rand(8), (b) => b.toString(16).padStart(2, '0')).join('');
  return { hash: sha256hex(`teach-pin/v1|${salt}|${pin}`), salt, setAt: Date.now() };
}

export function pinMatches(record, pin) {
  return !!record?.hash && isPin(pin) && sha256hex(`teach-pin/v1|${record.salt}|${pin}`) === record.hash;
}
