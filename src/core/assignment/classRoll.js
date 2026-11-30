import { verifySlip, fillMarks, codeMatches, normName, MAX_SLIPS_PER_PASTE } from './slip.js';

/**
 * The class roll (P-141 WP4, spec 7.1 - 7.5): pure logic behind Teach > Results.
 * No IndexedDB, no DOM: the screen reads the stored rows (classSlips), calls these,
 * and writes the returned rows back. A row is the stored shape of spec 3.5:
 *   { ownerId:'teacher', slipKey, assignmentId, title, name, normName, roll, date, try,
 *     m[], x[], longText{}, code, codeOk (true|false|null = unknown assignment),
 *     adjusted{ qIndex: marks }, via, receivedAt, kept:true }
 * slipKey = assignmentId|normName|roll|try. Two different slips with the same key are
 * both kept: the later one gets slipKey + '#' + code (or '#2'), so the IDB key stays unique.
 * Tests: test/unit/assignmentClassRoll.test.mjs.
 */
export const OWNER = 'teacher';
const BOM = '\uFEFF';
const CHECK = '\u2713';
const CROSS = '\u2717';

const r2 = (v) => Math.round(Number(v) * 100) / 100;
const numText = (v) => String(r2(v));
const sameNums = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => r2(v) === r2(b[i]));

/** assignmentId|normName|roll|try */
export function slipKeyOf(a, name, roll, tryNo) {
  return [a, normName(name), String(roll ?? ''), tryNo].join('|');
}

/** The key a row would have if it were the only slip of that student and try. */
export function baseKey(row) {
  return slipKeyOf(row.assignmentId, row.normName, row.roll, row.try);
}

/** Raw 1-based line numbers where each slip starts in a pasted text (same order as parseSlips). */
export function slipStartLines(text) {
  const out = [];
  String(text ?? '').replace(/\r\n?/g, '\n').split('\n').forEach((l, i) => {
    if (/coauthor result slip\b/i.test(l.replace(/[\u200E\u200F*_]/g, ''))) out.push(i + 1);
  });
  return out;
}

/* ---------------------------------------------------------------- intake */

function isReady(p) { return Array.isArray(p.m) && Array.isArray(p.x); }

/** What stops a parsed slip being kept at all: no assignment, no name, or marks missing. '' = usable. */
function unreadReason(p) {
  if (isReady(p)) return p.a && p.n && p.m.length ? '' : 'missing name or marks';
  if (!p.a) return 'no assignment id';
  if (!p.n) return 'no student name';
  if (!p.marks || !p.marks.length) return 'no marks';
  if (p.marks.some((x) => !x)) return 'marks missing for some questions';
  return '';
}

function toRow(p, via, wire, now) {
  let m, x, codeOk;
  if (isReady(p)) {
    m = p.m.map(r2); x = p.x.map(r2);
    const slip = { a: p.a, n: p.n, r: p.r || '', d: p.d || '', t: p.t || 1, m, x };
    codeOk = wire ? (wire.id === p.a && x.length === (wire.q || []).length && codeMatches(slip, wire.seed, p.code)) : null;
  } else if (wire) {
    const v = verifySlip(p, wire);
    m = v.m; x = v.x; codeOk = v.codeOk;
  } else {
    ({ m, x } = fillMarks(p, []));
    codeOk = null;
  }
  const tryNo = Number.isInteger(p.t) && p.t >= 1 ? p.t : 1;
  const roll = p.r || '';
  return {
    ownerId: OWNER, slipKey: slipKeyOf(p.a, p.n, roll, tryNo), assignmentId: p.a, title: p.title || '',
    name: p.n, normName: normName(p.n), roll, date: p.d || '', try: tryNo, m, x,
    longText: { ...(p.longText || {}) }, code: p.code || '', codeOk, adjusted: {},
    via, receivedAt: now, kept: true,
  };
}

/**
 * Pasted or scanned slips -> what to store.
 * existingSlips: stored rows. parsedSlips: parseSlips().slips, or ready slips from readSlipQr()
 * ({ a, n, r, d, t, m, x, code }). via: 'paste' | 'scan' | 'link'.
 * opts: { wires: { [assignmentId]: wire } | (id) => wire, now, text (the paste: gives line numbers) }.
 * Rules: same student + try and the same marks = duplicate (ignored); same key with other marks =
 * conflict (kept, flagged); a new try is a new row; a failed check code is marked (codeOk false)
 * but the row still counts; a slip for an assignment not on this phone is kept under its own id.
 * Returns { added, duplicates, conflicts, unread, dropped, rows } where rows = all rows after the intake.
 */
export function intake(existingSlips, parsedSlips, via = 'paste', opts = {}) {
  const wireOf = typeof opts.wires === 'function' ? opts.wires : (id) => (opts.wires || {})[id] || null;
  const now = opts.now ?? Date.now();
  const lines = opts.text != null ? slipStartLines(opts.text) : [];
  const all = Array.isArray(parsedSlips) ? parsedSlips : [];
  const list = all.slice(0, MAX_SLIPS_PER_PASTE);
  const rows = (existingSlips || []).slice();
  const out = { added: [], duplicates: [], conflicts: [], unread: [], dropped: Math.max(0, all.length - list.length), rows };
  list.forEach((p, i) => {
    const index = Number.isInteger(p.index) ? p.index : i;
    const why = unreadReason(p);
    if (why) { out.unread.push({ index, line: lines[index] ?? null, reason: why }); return; }
    const row = toRow(p, via, wireOf(p.a), now);
    const same = rows.filter((r) => baseKey(r) === row.slipKey);
    if (same.some((r) => sameNums(r.m, row.m) && sameNums(r.x, row.x))) { out.duplicates.push(row); return; }
    if (same.length) {
      row.slipKey = `${row.slipKey}#${row.code || same.length + 1}`;
      while (rows.some((r) => r.slipKey === row.slipKey)) row.slipKey += '+';
      out.conflicts.push(row);
    } else out.added.push(row);
    rows.push(row);
  });
  return out;
}

/** True when this row shares its student and try with a different slip (the teacher keeps one). */
export function isConflict(row, rows) {
  const b = baseKey(row);
  return rows.some((r) => r !== row && r.slipKey !== row.slipKey && baseKey(r) === b);
}

/** The teacher keeps one of a conflicting set: the others are dropped. */
export function resolveConflict(rows, keepSlipKey) {
  const keep = rows.find((r) => r.slipKey === keepSlipKey);
  if (!keep) return rows.slice();
  const b = baseKey(keep);
  return rows.filter((r) => r.slipKey === keepSlipKey || baseKey(r) !== b).map((r) => (r === keep ? { ...r, slipKey: b } : r));
}

/** "Added 27. 2 already here. 1 could not be read: line 41." */
export function summaryMessage(res) {
  const parts = [`Added ${res.added.length}.`];
  if (res.duplicates.length) parts.push(`${res.duplicates.length} already here.`);
  if (res.conflicts.length) parts.push(`${res.conflicts.length} ${res.conflicts.length === 1 ? 'is' : 'are'} different from a slip already here (kept, check them).`);
  const bad = res.added.concat(res.conflicts).filter((r) => r.codeOk === false).length;
  if (bad) parts.push(`${bad} ${bad === 1 ? 'has' : 'have'} a check code that does not match.`);
  if (res.unread.length) {
    const where = res.unread.map((u) => (u.line ? u.line : u.index + 1));
    const noun = res.unread.every((u) => u.line) ? 'line' : 'slip';
    parts.push(`${res.unread.length} could not be read: ${noun}${where.length > 1 ? 's' : ''} ${where.join(', ')}.`);
  }
  if (res.dropped) parts.push(`Only the first ${MAX_SLIPS_PER_PASTE} slips were read.`);
  return parts.join(' ');
}

/* ----------------------------------------------------------- merge, adjust */

/** Joins "Riya" and "Riya S": every row of fromNormName becomes toNormName's student. */
export function merge(rows, fromNormName, toNormName) {
  const from = normName(fromNormName), to = normName(toNormName);
  if (!from || !to || from === to) return rows.slice();
  const target = rows.find((r) => r.normName === to);
  const moved = rows.map((r) => (r.normName === from
    ? { ...r, normName: to, name: target ? target.name : r.name, roll: r.roll || (target ? target.roll : '') }
    : r));
  // Two slips may now share a key: keep both, make the keys unique.
  const seen = new Set();
  return moved.map((r) => {
    let key = r.normName === to ? baseKey(r) : r.slipKey;
    if (seen.has(key)) key = `${key}#${r.code || 'm'}`;
    while (seen.has(key)) key += '+';
    seen.add(key);
    return key === r.slipKey ? r : { ...r, slipKey: key };
  });
}

/** The teacher's mark for question qIndex: 0..max, steps of 0.5. null or '' removes it. */
export function applyAdjust(row, qIndex, marks) {
  const adjusted = { ...(row.adjusted || {}) };
  if (marks === null || marks === undefined || marks === '' || !Number.isFinite(Number(marks))) delete adjusted[qIndex];
  else {
    const max = Number(row.x?.[qIndex]) || 0;
    adjusted[qIndex] = Math.min(max, Math.max(0, Math.round(Number(marks) * 2) / 2));
  }
  return { ...row, adjusted };
}

/** The mark that counts for question q: the teacher's, else the auto mark. */
export function effective(row, q) {
  const a = row.adjusted && row.adjusted[q];
  return typeof a === 'number' ? a : (row.m[q] ?? 0);
}

export function scoreOf(row) {
  let s = 0;
  for (let q = 0; q < row.x.length; q++) s += effective(row, q);
  return r2(s);
}
export const maxOf = (row) => r2(row.x.reduce((a, b) => a + b, 0));

/* ------------------------------------------------------------------ table */

function cellOf(row, q) {
  const m = effective(row, q), x = row.x[q] ?? 0;
  const state = m >= x ? 'full' : m <= 0 ? 'zero' : 'part';
  return { m, x, state, text: state === 'full' ? CHECK : state === 'zero' ? CROSS : `${numText(m)}/${numText(x)}`,
    adjusted: typeof row.adjusted?.[q] === 'number', auto: row.m[q] ?? 0 };
}

function forAssignment(rows, assignment) {
  return assignment && assignment.id ? rows.filter((r) => r.assignmentId === assignment.id) : rows.slice();
}

function pick(list, mode) {
  const byTry = (a, b) => b.try - a.try || (b.receivedAt || 0) - (a.receivedAt || 0);
  const byScore = (a, b) => scoreOf(b) - scoreOf(a) || byTry(a, b);
  return list.slice().sort(mode === 'latest' ? byTry : byScore)[0];
}

/**
 * Rows -> one line per student: { key, name, roll, row, tries, score, max, percent, cells[],
 * codeOk, conflict }. mode 'best' (default) shows the highest-scoring try, 'latest' the last.
 * Sorted by name then roll.
 */
export function table(rows, assignment, { mode = 'best' } = {}) {
  const mine = forAssignment(rows, assignment);
  const groups = new Map();
  for (const r of mine) {
    const k = `${r.normName}|${r.roll}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const out = [];
  for (const [key, list] of groups) {
    const row = pick(list, mode);
    const score = scoreOf(row), max = maxOf(row);
    out.push({
      key, name: row.name, roll: row.roll, row, tries: new Set(list.map((r) => r.try)).size,
      score, max, percent: max > 0 ? Math.round((score / max) * 1000) / 10 : 0,
      cells: row.x.map((_, q) => cellOf(row, q)), codeOk: row.codeOk,
      conflict: list.some((r) => isConflict(r, mine)),
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.roll.localeCompare(b.roll));
}

function questionText(assignment, q) {
  const item = assignment && Array.isArray(assignment.q) ? assignment.q[q] : null;
  const v = item && item.v;
  return v ? String(v.stem ?? v.sentence ?? '') : '';
}

/**
 * Questions sorted by the share of students (best try) who did not get full marks, top `limit`.
 * [{ q (0-based), n (1-based), text (inline stems only; '' for a bank ref), missed, total, percent }]
 */
export function mostMissed(rows, assignment, limit = 5) {
  const lines = table(rows, assignment, { mode: 'best' });
  const n = lines.reduce((a, l) => Math.max(a, l.cells.length), 0);
  const out = [];
  for (let q = 0; q < n; q++) {
    const have = lines.filter((l) => l.cells[q]);
    const missed = have.filter((l) => l.cells[q].state !== 'full').length;
    if (!have.length || !missed) continue;
    out.push({ q, n: q + 1, text: questionText(assignment, q), missed, total: have.length, percent: Math.round((missed / have.length) * 1000) / 10 });
  }
  return out.sort((a, b) => b.percent - a.percent || b.missed - a.missed || a.q - b.q).slice(0, limit);
}

/* -------------------------------------------------------------------- CSV */

const isLong = (q) => !!q && (q.f === 'long' || /^fuzzy-descriptive@/.test(String(q.t || '')));

/** Untrusted text in a spreadsheet: a leading = + - @ (or tab, CR) gets a quote in front. */
export function csvSafe(v) {
  const s = String(v ?? '');
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

function csvCell(v) {
  const s = typeof v === 'number' ? numText(v) : csvSafe(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Spec 7.5: UTF-8 with BOM, CRLF. Columns: assignment_id, assignment_title, student_name, roll, date,
 * try, score, max, percent, q1..qN (the mark that counts), then long_auto_qK and long_final_qK for each
 * long-answer question, check_ok (yes | no | empty when unknown), received_at (ISO). One line per slip.
 */
export function toCsv(rows, assignment) {
  const mine = forAssignment(rows, assignment).sort((a, b) => a.name.localeCompare(b.name) || a.roll.localeCompare(b.roll) || a.try - b.try);
  const n = Math.max(assignment && assignment.q ? assignment.q.length : 0, ...mine.map((r) => r.x.length), 0);
  const longs = [];
  for (let q = 0; q < n; q++) if (assignment && isLong(assignment.q && assignment.q[q])) longs.push(q);
  const head = ['assignment_id', 'assignment_title', 'student_name', 'roll', 'date', 'try', 'score', 'max', 'percent'];
  for (let q = 0; q < n; q++) head.push(`q${q + 1}`);
  for (const q of longs) head.push(`long_auto_q${q + 1}`, `long_final_q${q + 1}`);
  head.push('check_ok', 'received_at');
  const lines = [head.join(',')];
  for (const r of mine) {
    const score = scoreOf(r), max = maxOf(r);
    const cells = [r.assignmentId, (assignment && assignment.ti) || r.title || '', r.name, r.roll, r.date, r.try, score, max, max > 0 ? Math.round((score / max) * 1000) / 10 : 0];
    for (let q = 0; q < n; q++) cells.push(q < r.x.length ? effective(r, q) : '');
    for (const q of longs) cells.push(q < r.x.length ? r.m[q] : '', q < r.x.length ? effective(r, q) : '');
    cells.push(r.codeOk === true ? 'yes' : r.codeOk === false ? 'no' : '', r.receivedAt ? new Date(r.receivedAt).toISOString() : '');
    lines.push(cells.map(csvCell).join(','));
  }
  return BOM + lines.join('\r\n') + '\r\n';
}
