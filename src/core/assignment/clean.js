import { parseAddSrc } from '../shareLinks.js';
import { okQuestionRef } from '../sync/mergeRules.js';
import { ID_RE, MAX_QUESTIONS, MAX_COURSES } from './format.js';

/**
 * The sanitising pass for an assignment wire (P-141 WP1, spec 8.1-8.2,
 * invariant 6). Everything read from a link goes through cleanWire() once;
 * the result holds only fields this module builds, so a forged link cannot
 * carry simulation, image, graph, probe or any other field. Ids of questions,
 * options, blanks and points are never read from the link (the app makes them).
 *
 * Inline strings are NOT markdown-escaped here: build.js is the only escape
 * gate (D9), so toPracticeTestRow() escapes them exactly once.
 * Tests: test/unit/assignmentClean.test.mjs.
 */
export const CAPS = { title: 120, by: 60, name: 60, roll: 12, stem: 600, choice: 200, why: 600, text: 600, longSlip: 400, courseTitle: 120 };
const MAX_MARKS = 20;
const MAX_DEPTH = 5;
const MAX_ITEMS = 24;

// C0/C1 controls except tab and newline, and the bidi override/isolate marks.
const CONTROL_RE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
// Fields an inline question may never carry, whatever the plugin is.
const FORBIDDEN_KEYS = new Set(['simulation', 'image', 'graph', 'probe', 'src', 'html', 'svg', 'media', 'explanationSlide', 'blockRef', 'script', 'style', 'onerror', 'onload', '__proto__', 'constructor', 'prototype']);
// Per-key caps for the editor values; any other string key gets CAPS.text.
const KEY_CAPS = { stem: CAPS.stem, why: CAPS.why, list: CAPS.choice, text: CAPS.choice, accept: CAPS.choice, label: CAPS.choice, answer: CAPS.choice, hint: CAPS.choice };

/** String(), NFC, controls and bidi overrides out, cut to cap. Newlines kept unless oneLine. */
export function cleanText(v, cap = CAPS.text, { oneLine = false } = {}) {
  let s = typeof v === 'string' ? v : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
  try { s = s.normalize('NFC'); } catch { /* keep as is */ }
  s = s.replace(/\r\n?/g, '\n').replace(CONTROL_RE, '');
  s = oneLine ? s.replace(/\s+/g, ' ').trim() : s.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  return s.length > cap ? s.slice(0, cap) : s;
}

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function cleanValue(v, key, depth) {
  if (typeof v === 'string') return cleanText(v, KEY_CAPS[key] ?? CAPS.text);
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'boolean') return v;
  if (depth >= MAX_DEPTH) return null;
  if (Array.isArray(v)) {
    return v.slice(0, MAX_ITEMS).map((x) => cleanValue(x, key, depth + 1)).filter((x) => x !== null);
  }
  if (isObj(v)) {
    const out = {};
    for (const [k, x] of Object.entries(v).slice(0, MAX_ITEMS)) {
      if (!/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(k) || FORBIDDEN_KEYS.has(k)) continue;
      const c = cleanValue(x, k, depth + 1);
      if (c !== null) out[k] = c;
    }
    return out;
  }
  return null;
}

const okBundleId = (v) => typeof v === 'string' && v.length > 0 && v.length <= 200 && !/[:\\%?#\u0000-\u001f]/.test(v) && v === v.trim() && v.split('/').every((p) => p && p !== '.' && p !== '..');
const okType = (v) => typeof v === 'string' && /^[a-z][a-z0-9-]{0,40}@\d{1,3}$/.test(v);
const okForm = (v) => typeof v === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(v);
const cleanMarks = (w) => (typeof w === 'number' && Number.isFinite(w) && w > 0 ? Math.min(Math.round(w * 100) / 100, MAX_MARKS) : 1);

/**
 * Raw decoded wire -> { ok, wire, errors }. ok is false when the wire as a
 * whole cannot be used (bad version, id, seed, no usable question). A single
 * bad question or course is dropped and named in errors.
 */
export function cleanWire(raw) {
  const errors = [];
  const bad = (msg) => ({ ok: false, wire: null, errors: [...errors, msg] });
  if (!isObj(raw) || raw.v !== 1) return bad('This link needs a newer CoAuthor.');
  if (typeof raw.id !== 'string' || !ID_RE.test(raw.id)) return bad('This link is damaged. Ask for it to be sent again.');
  if (!Number.isInteger(raw.seed) || raw.seed < 0 || raw.seed > 4294967295) return bad('This link is damaged. Ask for it to be sent again.');
  if (!Array.isArray(raw.q) || raw.q.length === 0) return bad('This homework has no questions.');
  if (raw.q.length > MAX_QUESTIONS) return bad(`This homework has more than ${MAX_QUESTIONS} questions, which is too many.`);

  // Courses: kept at their index so refs stay valid; a bad one becomes null and its refs are dropped.
  const courses = [];
  const rawC = Array.isArray(raw.c) ? raw.c.slice(0, MAX_COURSES) : [];
  rawC.forEach((c, i) => {
    try {
      if (!isObj(c) || !okBundleId(c.b)) throw new Error('bad bundle id');
      courses.push({ b: c.b, u: parseAddSrc(c.u).base, t: cleanText(c.t, CAPS.courseTitle, { oneLine: true }) });
    } catch { courses.push(null); errors.push(`Course ${i + 1} in this link is not allowed and was left out.`); }
  });

  const q = [];
  raw.q.forEach((item, i) => {
    const n = i + 1;
    if (!isObj(item)) { errors.push(`Question ${n} is damaged and was left out.`); return; }
    const w = cleanMarks(item.w);
    if (Array.isArray(item.r)) {
      const ci = item.r[0], ref = item.r[1];
      if (!Number.isInteger(ci) || !courses[ci] || typeof ref !== 'string' || !okQuestionRef(ref)) { errors.push(`Question ${n} points at something that is not allowed and was left out.`); return; }
      q.push({ r: [ci, ref], w });
      return;
    }
    if (!okType(item.t) || !okForm(item.f) || !isObj(item.v)) { errors.push(`Question ${n} is damaged and was left out.`); return; }
    const v = cleanValue(item.v, '', 0);
    q.push({ t: item.t, f: item.f, w, v });
  });
  if (!q.length) return bad('This homework has no questions that can be used.');

  let part = null;
  if (isObj(raw.part) && Number.isInteger(raw.part.n) && Number.isInteger(raw.part.of) && raw.part.n >= 1 && raw.part.n <= raw.part.of && raw.part.of <= 9 && ID_RE.test(String(raw.part.group))) {
    part = { n: raw.part.n, of: raw.part.of, group: raw.part.group };
  }
  const d = typeof raw.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.d) ? raw.d : '';
  const wire = {
    v: 1, id: raw.id,
    ti: cleanText(raw.ti, CAPS.title, { oneLine: true }),
    by: cleanText(raw.by, CAPS.by, { oneLine: true }),
    d, seed: raw.seed, part,
    c: courses.map((c) => c || { b: '', u: '', t: '' }),
    q,
  };
  return { ok: true, wire, errors };
}
