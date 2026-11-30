import { engineUrl } from '../shareLinks.js';
import { toB64u, fromB64u, ID_RE } from './format.js';
import { cleanText, CAPS } from './clean.js';

/**
 * The result slip (P-141 WP1, spec 3.3, 3.4): the text a student sends, the
 * parser the class view reads a WhatsApp paste with, the QR link and the
 * check code. Pure. Question numbers are 1-based in text and 0-based in
 * objects (m[0] is question 1).
 *
 * A slip object: { a: assignmentId, title, n: name, r: roll, d: 'YYYY-MM-DD',
 *   t: try, m: [earned], x: [max], sureWrong: [qIndex], longText: { qIndex: text } }
 * Tests: test/unit/assignmentSlip.test.mjs.
 */
export const HONESTY = "Checked on the student's phone. Treat it like homework in a notebook, not like an exam result.";
export const DETAILS_LINE = '--- Details ---';
export const MAX_SLIPS_PER_PASTE = 200;
export const QR_MAX_URL = 650;

const CODE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const CHECK = '\u2713';
const CROSS = '\u2717';

const r2 = (v) => Math.round(Number(v) * 100) / 100;
const numText = (v) => String(r2(v));

/** NFC, trimmed, single spaces, lower case. */
export function normName(name) {
  let s = String(name ?? '');
  try { s = s.normalize('NFC'); } catch { /* keep */ }
  return s.replace(/\s+/g, ' ').trim().toLowerCase();
}

/* ------------------------------------------------------------ check code */

function fnv1a32(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

/** 6 Crockford chars (no dash) from the low 30 bits of the fnv1a32 of canon. */
function codeOf(canon) {
  let h = fnv1a32(new TextEncoder().encode(canon)) & 0x3fffffff;
  let out = '';
  for (let i = 0; i < 6; i++) { out = CODE_ALPHABET[h & 31] + out; h >>>= 5; }
  return out;
}

/** The check code of a slip for an assignment with this seed: 'XXXXXX'. */
export function checkCodeRaw(slip, seed) {
  const canon = ['CS1', slip.a, seed, normName(slip.n), String(slip.r ?? ''), slip.d, slip.t, (slip.m || []).map(r2).join(','), (slip.x || []).map(r2).join(',')].join('|');
  return codeOf(canon);
}

/** Shown form 'XXX-XXX'. */
export function checkCode(slip, seed) {
  const c = checkCodeRaw(slip, seed);
  return `${c.slice(0, 3)}-${c.slice(3)}`;
}

/** What was typed or parsed -> 6 uppercase chars (O -> 0, I and L -> 1), or ''. */
export function normCode(text) {
  const s = String(text ?? '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return /^[0-9A-HJKMNP-TV-Z]{6}$/.test(s) ? s : '';
}

/** True when `code` (as typed or parsed) is the code of this slip. */
export function codeMatches(slip, seed, code) {
  const c = normCode(code);
  return !!c && c === checkCodeRaw(slip, seed);
}

/* ------------------------------------------------------------- slip text */

function dateText(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] || m[2]} ${m[1]}` : String(iso || '');
}

function markToken(i, m, x) {
  if (m >= x) return `${i + 1} ${CHECK}`;
  if (m <= 0) return `${i + 1} ${CROSS}`;
  return `${i + 1} ${numText(m)}/${numText(x)}`;
}

/** Marks per text line: a phone chat bubble is about 36 characters wide, so a
 *  long Marks line would wrap in the middle of a "6 \u2717" pair. */
export const MARKS_PER_LINE = 5;

/** "Marks: 1 \u2713 | ... | 5 \u2713", then "6 \u2717 | ..." lines of MARKS_PER_LINE. */
function marksLines(m, x) {
  const toks = m.map((v, i) => markToken(i, v, x[i]));
  const out = [];
  for (let i = 0; i < toks.length; i += MARKS_PER_LINE) out.push(toks.slice(i, i + MARKS_PER_LINE).join(' | '));
  if (!out.length) out.push('');
  out[0] = `Marks: ${out[0]}`;
  return out;
}

/**
 * The text "Send to teacher" shares. opts.seed puts the check code on it;
 * opts.details false leaves the Details addendum out (student unticked it).
 */
export function slipText(slip, { seed, details = true } = {}) {
  const m = (slip.m || []).map(r2), x = (slip.x || []).map(r2);
  const score = m.reduce((a, b) => a + b, 0), max = x.reduce((a, b) => a + b, 0);
  const lines = [
    'CoAuthor result slip 1',
    `Assignment: ${slip.title || ''} (${slip.a})`,
    `Student: ${slip.n}   Roll: ${slip.r || '-'}`,
    `Date: ${dateText(slip.d)}   Try: ${slip.t}`,
    `Score: ${numText(score)} / ${numText(max)}`,
    ...marksLines(m, x),
    `Check code: ${checkCode(slip, seed)}`,
    HONESTY,
  ];
  if (details) {
    const det = [];
    const sw = (slip.sureWrong || []).slice().sort((a, b) => a - b);
    if (sw.length) det.push(`Sure but wrong: ${sw.map((i) => i + 1).join(', ')}`);
    for (const k of Object.keys(slip.longText || {}).map(Number).sort((a, b) => a - b)) {
      const t = cleanText(slip.longText[k], CAPS.longSlip, { oneLine: true });
      if (t) det.push(`Long answer ${k + 1}: ${t}`);
    }
    if (det.length) lines.push(DETAILS_LINE, ...det);
  }
  return lines.join('\n');
}

/* ----------------------------------------------------------------- parse */

// "[28/11/26, 7:05 pm] Riya: " and "28/11/26, 7:05 pm - Riya: "
const WA_PREFIX = /^[\u200E\u200F]*\[?\d{1,4}[\/.-]\d{1,2}[\/.-]\d{1,4},?\s+\d{1,2}[:.]\d{2}(?::\d{2})?\s*(?:[ap]\.?m\.?)?\]?\s*(?:-\s*)?[^:\n]{1,80}:\s*/i;

function plainLines(text) {
  return String(text ?? '').replace(/\r\n?/g, '\n').split('\n')
    .map((l) => l.replace(/[\u200E\u200F]/g, '').replace(WA_PREFIX, '').replace(/\*/g, '').replace(/(^|\s)_([^_\n]+)_(?=\s|$)/g, '$1$2').trim())
    .filter((l) => l && !/^forwarded(\s+many\s+times)?\.?$/i.test(l));
}

function parseDate(s) {
  const m = /(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})/.exec(s);
  if (!m) return '';
  const mo = MONTHS.findIndex((x) => x.toLowerCase() === m[2].toLowerCase());
  return mo < 0 ? '' : `${m[3]}-${String(mo + 1).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
}

const numOf = (s) => { const v = Number(String(s).replace(',', '.')); return Number.isFinite(v) ? v : null; };

/** One mark token ("1 \u2713", "2 Y", "7 2/3", "10 1.5/3", "4 N") -> { i, state, m, x } or null. */
function parseMarkToken(tok) {
  const t = tok.trim().replace(/\s+/g, ' ');
  let m = /^(\d{1,2})\s*(?:[:.)-]\s*)?(.*)$/.exec(t);
  if (!m) return null;
  const i = Number(m[1]) - 1, rest = m[2].trim();
  if (/^(\u2713|\u2714|y|yes|full)$/i.test(rest)) return { i, state: 'full', m: null, x: null };
  if (/^(\u2717|\u2718|\u2715|n|no|x)$/i.test(rest)) return { i, state: 'zero', m: 0, x: null };
  m = /^(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)$/.exec(rest);
  if (m) return { i, state: 'part', m: numOf(m[1]), x: numOf(m[2]) };
  return null;
}

function parseOne(chunk, index) {
  const lines = plainLines(chunk);
  const s = { index, a: '', title: '', n: '', r: '', d: '', t: 1, score: null, max: null, marks: [], code: '', sureWrong: [], longText: {}, hasDetails: false };
  const errors = [];
  let inDetails = false;
  let inMarks = false;
  const addMarks = (text) => {
    for (const tok of text.split('|')) { const p = parseMarkToken(tok); if (p && p.i >= 0 && p.i < 100) s.marks[p.i] = p; else if (tok.trim()) errors.push(`Could not read "${tok.trim()}" in Marks.`); }
  };
  for (const l of lines) {
    let m;
    // A Marks line may go on over the next lines ("6 \u2717 | 7 2/3 | ...", slips
    // made since 28 Nov); one-line Marks from older slips read the same.
    if (inMarks) {
      const toks = l.split('|').filter((t) => t.trim());
      if (toks.length && toks.every((t) => parseMarkToken(t))) { addMarks(l); continue; }
      inMarks = false;
    }
    if (/^-{2,}\s*details\s*-{2,}$/i.test(l)) { inDetails = true; s.hasDetails = true; continue; }
    if (inDetails) {
      if ((m = /^sure but wrong:\s*(.*)$/i.exec(l))) s.sureWrong = (m[1].match(/\d+/g) || []).map((v) => Number(v) - 1).filter((v) => v >= 0 && v < 100);
      else if ((m = /^long answer\s+(\d+):\s*(.*)$/i.exec(l))) s.longText[Number(m[1]) - 1] = cleanText(m[2], CAPS.longSlip, { oneLine: true });
      continue;
    }
    if ((m = /^assignment:\s*(.*?)\s*\(([0-9a-z]{8})\)\s*$/i.exec(l))) { s.title = cleanText(m[1], CAPS.title, { oneLine: true }); s.a = m[2].toLowerCase(); }
    else if ((m = /^student:\s*(.*?)(?:\s+roll:\s*(.*))?$/i.exec(l))) { s.n = cleanText(m[1], CAPS.name, { oneLine: true }); const r = cleanText(m[2] || '', CAPS.roll, { oneLine: true }); s.r = r === '-' ? '' : r; }
    else if ((m = /^date:\s*(.*?)(?:\s+try:\s*(\d+))?$/i.exec(l))) { s.d = parseDate(m[1]); if (m[2]) s.t = Math.min(Number(m[2]), 99); }
    else if ((m = /^score:\s*(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/i.exec(l))) { s.score = numOf(m[1]); s.max = numOf(m[2]); }
    else if ((m = /^marks:\s*(.*)$/i.exec(l))) { addMarks(m[1]); inMarks = true; }
    else if ((m = /^check code:\s*(.*)$/i.exec(l))) s.code = normCode(m[1]);
  }
  if (!s.a) errors.push('No assignment id.');
  if (!s.n) errors.push('No student name.');
  if (!s.marks.length) errors.push('No marks.');
  else if (s.marks.some((x) => !x)) errors.push('Marks are missing for some questions.');
  if (!s.code) errors.push('No readable check code.');
  return { ...s, ok: errors.length === 0, errors };
}

/**
 * A paste (WhatsApp prefixes, *bold*, Forwarded, Y/N, any spacing, with or
 * without Details) -> { slips: [parsed], dropped }. A parsed slip keeps its
 * per-question marks as { state: 'full'|'zero'|'part', m, x } because the text
 * does not give a full mark's maximum: pass it to fillMarks()/verifySlip()
 * with the assignment wire. Never throws; slips past 200 are counted in dropped.
 */
export function parseSlips(pastedText) {
  const lines = plainLines(pastedText);
  const chunks = [];
  for (const l of lines) {
    const hit = /^coauthor result slip\b/i.test(l);
    if (hit) chunks.push([]);
    if (chunks.length) chunks[chunks.length - 1].push(l);
  }
  const slips = chunks.slice(0, MAX_SLIPS_PER_PASTE).map((c, i) => parseOne(c.join('\n'), i));
  return { slips, dropped: Math.max(0, chunks.length - MAX_SLIPS_PER_PASTE) };
}

/**
 * Parsed marks + the question weights of the assignment (wire.q[i].w) ->
 * { m, x }. A full mark takes its weight, a zero is 0, a part keeps its text.
 */
export function fillMarks(parsed, weights) {
  const m = [], x = [];
  (parsed.marks || []).forEach((p, i) => {
    const w = Number(weights?.[i]) > 0 ? Number(weights[i]) : 1;
    if (!p) { m.push(0); x.push(w); return; }
    const mx = p.x != null ? p.x : w;
    m.push(p.state === 'full' ? mx : (p.m ?? 0));
    x.push(mx);
  });
  return { m, x };
}

/** Parsed slip + assignment wire -> { m, x, codeOk, slip } (the slip object with marks filled in). */
export function verifySlip(parsed, wire) {
  const { m, x } = fillMarks(parsed, (wire.q || []).map((q) => q.w));
  const slip = { a: parsed.a, title: parsed.title, n: parsed.n, r: parsed.r, d: parsed.d, t: parsed.t, m, x, sureWrong: parsed.sureWrong, longText: parsed.longText };
  return { m, x, codeOk: parsed.a === wire.id && x.length === (wire.q || []).length && codeMatches(slip, wire.seed, parsed.code), slip };
}

/* -------------------------------------------------------------------- QR */

/** <base>#/slip?s=1<base64url(JSON)>. The JSON has no long text and no title. */
export function slipQrUrl(slip, seed, { base } = {}) {
  const b = base ?? engineUrl();
  const body = { a: slip.a, n: slip.n, r: slip.r || '', d: slip.d, t: slip.t, m: (slip.m || []).map(r2), x: (slip.x || []).map(r2), k: checkCodeRaw(slip, seed) };
  return `${b}#/slip?s=1${toB64u(new TextEncoder().encode(JSON.stringify(body)))}`;
}

/** What a QR (or a pasted #/slip link) holds -> { ok, slip, code, error }. */
export function readSlipQr(textOrUrl) {
  const fail = (error) => ({ ok: false, slip: null, code: '', error });
  const m = /[?&]s=([^&#\s]+)/.exec(String(textOrUrl || ''));
  if (!m) return fail('This is not a CoAuthor result slip.');
  if (m[1][0] !== '1') return fail('This slip needs a newer CoAuthor.');
  const bytes = fromB64u(m[1].slice(1));
  if (!bytes || bytes.length > 4096) return fail('This slip is damaged.');
  let j;
  try { j = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { return fail('This slip is damaged.'); }
  const okArr = (a) => Array.isArray(a) && a.length >= 1 && a.length <= 30 && a.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1000);
  if (!j || typeof j.a !== 'string' || !ID_RE.test(j.a) || typeof j.n !== 'string' || !okArr(j.m) || !okArr(j.x) || j.m.length !== j.x.length) return fail('This slip is damaged.');
  const slip = {
    a: j.a, title: '', n: cleanText(j.n, CAPS.name, { oneLine: true }), r: cleanText(j.r, CAPS.roll, { oneLine: true }),
    d: /^\d{4}-\d{2}-\d{2}$/.test(j.d) ? j.d : '', t: Number.isInteger(j.t) && j.t >= 1 && j.t <= 99 ? j.t : 1,
    m: j.m.map(r2), x: j.x.map(r2), sureWrong: [], longText: {},
  };
  return { ok: true, slip, code: normCode(j.k), error: null };
}
