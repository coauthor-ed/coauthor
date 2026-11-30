import { engineUrl } from '../shareLinks.js';
import { randomBytes } from '../sync/syncKeys.js';

/**
 * Assignment link format (P-141 WP1, spec 3.2). Pure apart from randomness and
 * CompressionStream. No crypto.subtle, no randomUUID (plain-http portal).
 *
 *   <engineUrl>#/a?z=<F><payload>
 *   F 'D': base64url(deflate-raw(utf8(JSON)))   written by default
 *   F 'J': base64url(utf8(JSON))                written only without CompressionStream
 *   any other F: "This link needs a newer CoAuthor."
 *
 * Caps (3.2): payload 6000 chars, decoded JSON 64 KB (the stream read stops
 * past it, so a zip bomb never fills memory), 30 questions, 4 courses.
 * Tests: test/unit/assignmentFormat.test.mjs.
 */
export const MAX_PAYLOAD = 6000;
export const MAX_DECODED = 64 * 1024;
export const MAX_QUESTIONS = 30;
export const MAX_COURSES = 4;
export const NEWER_MSG = 'This link needs a newer CoAuthor.';

const ID_ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz'; // Crockford, lower case
export const ID_RE = /^[0-9abcdefghjkmnpqrstvwxyz]{8}$/;

/** 8 Crockford base32 characters from randomBytes() (never randomUUID). */
export function newAssignmentId(rand = randomBytes) {
  const bytes = rand(8);
  let id = '';
  for (let i = 0; i < 8; i++) id += ID_ALPHABET[bytes[i] & 31];
  return id;
}

/* ---------------------------------------------------------- base64url */

export function toB64u(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Bytes, or null when the text is not base64url. */
export function fromB64u(text) {
  const s = String(text || '');
  if (!/^[A-Za-z0-9_-]*$/.test(s) || s.length % 4 === 1) return null;
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return null; }
}

/* ------------------------------------------------------ stream helpers */

async function pump(stream, bytes, cap) {
  const writer = stream.writable.getWriter();
  writer.write(bytes).catch(() => {});
  writer.close().catch(() => {});
  const reader = stream.readable.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > cap) { try { await reader.cancel(); } catch { /* already stopping */ } return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

const hasStreams = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

/* -------------------------------------------------------------- encode */

/**
 * The payload ("D..." or "J...") of a wire object. Cap is not enforced here:
 * the caller (Teach) compares the length with MAX_PAYLOAD and splits.
 */
export async function encodePayload(wire) {
  const json = new TextEncoder().encode(JSON.stringify(wire));
  if (hasStreams()) {
    try {
      const packed = await pump(new CompressionStream('deflate-raw'), json, Infinity);
      if (packed) return 'D' + toB64u(packed);
    } catch { /* fall back to J */ }
  }
  return 'J' + toB64u(json);
}

/** The full link. opts.base overrides engineUrl() (tests, Teach on a LAN). */
export async function encode(wire, opts = {}) {
  const base = opts.base ?? engineUrl();
  return `${base}#/a?z=${await encodePayload(wire)}`;
}

/* -------------------------------------------------------------- decode */

/** The z payload of a link, a #/a hash or the bare payload; null if absent. */
export function payloadOf(linkOrHash) {
  const s = String(linkOrHash || '').trim();
  const m = s.match(/[?&]z=([^&#\s]*)/);
  if (m) return m[1];
  return /^[DJ]?[A-Za-z0-9_-]+$/.test(s) && !s.includes('/') ? s : null;
}

/**
 * Link (or hash, or bare payload) -> { ok, wire, error }. The wire is parsed
 * and size-checked only; run it through clean.cleanWire() before use.
 */
export async function decode(linkOrHash) {
  const fail = (error) => ({ ok: false, wire: null, error });
  const payload = payloadOf(linkOrHash);
  if (!payload) return fail('This link has no homework in it.');
  const F = payload[0];
  const body = payload.slice(1);
  if (F !== 'D' && F !== 'J') return fail(NEWER_MSG);
  if (payload.length > MAX_PAYLOAD) return fail('This link is too long to be a homework link.');
  const bytes = fromB64u(body);
  if (!bytes) return fail('This link is damaged. Ask for it to be sent again.');
  let json;
  if (F === 'J') {
    if (bytes.length > MAX_DECODED) return fail('This homework is too big to open.');
    json = bytes;
  } else {
    if (typeof DecompressionStream !== 'function') return fail('This phone cannot open this link. Ask for the plain version.');
    try { json = await pump(new DecompressionStream('deflate-raw'), bytes, MAX_DECODED); } catch { return fail('This link is damaged. Ask for it to be sent again.'); }
    if (!json) return fail('This homework is too big to open.');
  }
  let wire;
  try { wire = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json)); } catch { return fail('This link is damaged. Ask for it to be sent again.'); }
  if (!wire || typeof wire !== 'object' || Array.isArray(wire)) return fail('This link is damaged. Ask for it to be sent again.');
  if (wire.v !== 1) return fail(NEWER_MSG);
  if (!Array.isArray(wire.q) || wire.q.length === 0) return fail('This homework has no questions.');
  if (wire.q.length > MAX_QUESTIONS) return fail(`This homework has more than ${MAX_QUESTIONS} questions, which is too many.`);
  if (wire.c !== undefined && (!Array.isArray(wire.c) || wire.c.length > MAX_COURSES)) return fail(`This homework uses more than ${MAX_COURSES} courses, which is too many.`);
  return { ok: true, wire, error: null };
}

/* --------------------------------------------------------- split (A12) */

/**
 * A wire whose payload is over `cap` -> parts, each its own assignment
 * (first part keeps the id; the rest get new ids; part = {n, of, group}).
 * Returns { ok, parts: [wire], error }. A wire already under cap comes back
 * as the only part, unchanged.
 */
export async function splitParts(wire, { cap = MAX_PAYLOAD, rand = randomBytes } = {}) {
  if ((await encodePayload(wire)).length <= cap) return { ok: true, parts: [wire], error: null };
  const qs = wire.q || [];
  for (let of = 2; of <= Math.min(qs.length, 9); of++) {
    const per = Math.ceil(qs.length / of);
    const parts = [];
    for (let n = 0; n < of; n++) {
      const slice = qs.slice(n * per, (n + 1) * per);
      if (!slice.length) continue;
      // Keep only the courses this slice names, and re-index its refs.
      const used = [...new Set(slice.filter((q) => Array.isArray(q.r)).map((q) => q.r[0]))].sort((a, b) => a - b);
      const q = slice.map((it) => (Array.isArray(it.r) ? { ...it, r: [used.indexOf(it.r[0]), it.r[1]] } : it));
      parts.push({ ...wire, id: n === 0 ? wire.id : newAssignmentId(rand), c: used.map((i) => wire.c[i]), q });
    }
    parts.forEach((p, i) => {
      p.part = { n: i + 1, of: parts.length, group: parts[0].id };
      p.ti = `${String(wire.ti || '').slice(0, 100)} (part ${i + 1} of ${parts.length})`;
    });
    let fits = true;
    for (const p of parts) if ((await encodePayload(p)).length > cap) { fits = false; break; }
    if (fits) return { ok: true, parts, error: null };
  }
  return { ok: false, parts: [], error: 'One question is too long to fit in a link. Shorten it and try again.' };
}
