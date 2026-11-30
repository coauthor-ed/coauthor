import { build } from './build.js';

/**
 * Paste a list of questions (P-141 WP6 pure part, spec 5.3 and 5.4): a spreadsheet table (TSV or
 * CSV) or KEY: value blocks (what a chat assistant writes) -> { rows, errors }. Pure, no DOM.
 * The forms come from editorForms(classes): [{ pluginType, form, Class? }]. Every column maps to a
 * form field by its widget, so a new form with the same widgets needs no change here.
 *
 *   parsePaste(text, forms, { classes, assignmentId }) -> { rows: [{ n, form, pluginType, values, marks? }], errors: [msg] }
 *   templateCsv(forms) -> CSV text (BOM, one example row per form)
 *   columnsOf(form) / toColumns(form, values) -> the template columns a form uses / its values as columns
 *
 * `classes` (array or object of plugin classes) lets every row go through build(); a row that build()
 * rejects is left out and its messages are returned as "Row N: ...". Without it rows are not built.
 * Tests: test/unit/assignmentPaste.test.mjs.
 */
export const MAX_ROWS = 30;
export const OVER_MAX_MSG = `Only the first ${MAX_ROWS} questions were read. Make a second assignment for the rest.`;
export const CHOICES = 6;
export const COLUMNS = ['type', 'question', 'choice_1', 'choice_2', 'choice_3', 'choice_4', 'choice_5', 'choice_6', 'correct', 'answer', 'unit', 'tolerance', 'points', 'marks', 'why'];

const ALIASES = {
  type: ['type', 'question type', 'kind', 'form'],
  question: ['question', 'question text', 'q', 'stem', 'statement', 'sentence', 'text', 'prompt'],
  correct: ['correct', 'correct answer', 'correct choice', 'correct option', 'right answer', 'right choice', 'key'],
  answer: ['answer', 'ans', 'expected answer', 'expected', 'value'],
  unit: ['unit', 'units'],
  tolerance: ['tolerance', 'tol', 'margin'],
  points: ['points', 'key points', 'marking points', 'rubric'],
  marks: ['marks', 'mark', 'weight'],
  why: ['why', 'explanation', 'reason', 'rationale', 'model', 'model answer', 'solution'],
};
const ALIAS_MAP = {};
for (const [canon, list] of Object.entries(ALIASES)) for (const a of list) ALIAS_MAP[a] = canon;

const spaced = (s) => String(s ?? '').toLowerCase().replace(/[_\-\s]+/g, ' ').replace(/:$/, '').trim();
const squash = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** A header or a block key -> 'type' | 'question' | ... | 'choice:<0-5>' | null. */
function canonKey(raw) {
  const k = spaced(raw);
  if (ALIAS_MAP[k]) return ALIAS_MAP[k];
  const m = /^(?:choice|option|opt|ch)\s*([1-6a-f])$/.exec(k);
  if (m) return `choice:${/\d/.test(m[1]) ? Number(m[1]) - 1 : m[1].charCodeAt(0) - 97}`;
  return null;
}

const emptyCols = () => ({ type: '', question: '', choices: Array(CHOICES).fill(''), correct: '', answer: '', unit: '', tolerance: '', points: '', marks: '', why: '' });
const isEmptyCols = (c) => !Object.entries(c).some(([k, v]) => (k === 'choices' ? v.some(Boolean) : String(v).trim()));

function setCol(cols, key, val) {
  if (key.startsWith('choice:')) cols.choices[Number(key.slice(7))] = val;
  else cols[key] = val;
}

function stripMd(line) {
  return line.replace(/\*\*/g, '').replace(/`/g, '').replace(/^\s*#{1,6}\s+/, '');
}

/* ---------------------------------------------------------------- table */

/** Delimited text (quotes, doubled quotes, newlines inside quotes) -> rows of cells. */
export function parseDelimited(text, delim) {
  const rows = [];
  let row = [], cell = '', q = false;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"' && cell === '') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  row.push(cell);
  rows.push(row);
  return rows;
}

function tableRecords(text) {
  const first = text.split('\n').find((l) => l.trim()) || '';
  const delim = first.includes('\t') ? '\t' : ',';
  const grid = parseDelimited(text, delim).filter((r) => r.some((c) => c.trim()));
  if (!grid.length) return [];
  const head = grid[0].map((h) => canonKey(stripMd(h)));
  const recs = [];
  for (const cells of grid.slice(1)) {
    const cols = emptyCols();
    cells.forEach((c, i) => { if (head[i]) setCol(cols, head[i], stripMd(c).trim()); });
    recs.push(cols);
  }
  return recs;
}

/* --------------------------------------------------------------- blocks */

const KEY_LINE = /^([A-Za-z][A-Za-z0-9 _-]{0,28}?)\s*[:=]\s*(.*)$/;
const BULLET = /^\s*(?:\d+[.)]|[-*\u2022])\s+/;
const SEPARATOR = /^\s*(?:question|q)\s*\d+\s*[:.)]?\s*$/i;

function blockRecords(lines) {
  const recs = [];
  const has = new Set();
  let cur = null, last = null, brk = false;
  for (const raw of lines) {
    const l = stripMd(raw);
    if (!l.trim()) { brk = true; continue; }
    if (SEPARATOR.test(l.replace(BULLET, ''))) { cur = null; last = null; brk = true; continue; }
    const body = l.replace(BULLET, '').trim();
    const m = KEY_LINE.exec(body);
    const key = m ? canonKey(m[1]) : null;
    if (key) {
      const start = key === 'type' || key === 'question';
      if (!cur || has.has(key) || (brk && start)) { cur = emptyCols(); has.clear(); recs.push(cur); }
      has.add(key);
      setCol(cur, key, m[2].trim());
      last = key; brk = false;
    } else if (cur && last && !brk) {
      if (last.startsWith('choice:')) cur.choices[Number(last.slice(7))] += ` ${l.trim()}`;
      else if (last === 'points') cur.points = cur.points ? `${cur.points} // ${body}` : body;
      else cur[last] = cur[last] ? `${cur[last]} ${l.trim()}` : l.trim();
    }
  }
  return recs;
}

/* ---------------------------------------------------------------- forms */

const formOf = (f) => f.form || f;
const idList = (forms) => {
  const ids = forms.map((f) => formOf(f).id);
  return ids.length > 1 ? `${ids.slice(0, -1).join(', ')} or ${ids[ids.length - 1]}` : ids.join('');
};

function findForm(forms, typeText) {
  const t = squash(typeText);
  if (!t) return null;
  return forms.find((f) => { const fm = formOf(f); return squash(fm.id) === t || squash(fm.label && fm.label.en) === t; }) || null;
}

function classOf(entry, classes) {
  if (entry.Class) return entry.Class;
  const list = Array.isArray(classes) ? classes : Object.values(classes || {});
  return list.find((C) => C && C.schema && C.schema.$id === entry.pluginType) || null;
}

/** "point: phrase; phrase // point 2: phrase" -> [{ text, accept }]. */
function parsePoints(s) {
  return String(s).split('//').map((p) => p.trim()).filter(Boolean).map((p) => {
    const i = p.indexOf(':');
    if (i <= 0) return { text: p, accept: [p] };
    const accept = p.slice(i + 1).split(';').map((a) => a.trim()).filter(Boolean);
    return { text: p.slice(0, i).trim(), accept: accept.length ? accept : [p.slice(0, i).trim()] };
  });
}

const numberOr = (s) => { const t = String(s).trim(); return t !== '' && Number.isFinite(Number(t)) ? Number(t) : t; };

/** Columns -> editor values for a form, by widget. Returns { values, errors: [msg without the row prefix] }. */
function valuesFor(form, cols) {
  const values = {}, errors = [];
  let textNo = 0;
  for (const f of form.fields) {
    if (f.widget === 'text' || f.widget === 'blanks') {
      const v = textNo++ === 0 ? cols.question : cols.why;
      if (v) values[f.key] = v;
    } else if (f.widget === 'choices') {
      const preset = f.locked && Array.isArray(f.preset);
      const list = preset ? f.preset.slice() : cols.choices.map((c) => c.trim()).filter(Boolean);
      const corr = (cols.correct || cols.answer || '').trim();
      let correct;
      if (corr) {
        if (/^\d+$/.test(corr)) correct = Number(corr) - 1;
        else if (!preset && /^[a-f]$/i.test(corr)) correct = corr.toLowerCase().charCodeAt(0) - 97;
        else {
          correct = list.findIndex((t) => squash(t) === squash(corr));
          if (correct < 0) { errors.push(`"correct" says "${corr.slice(0, 30)}" but that is not one of the choices.`); correct = undefined; values.__skip = true; }
        }
      }
      values[f.key] = { list, ...(correct === undefined ? {} : { correct }) };
    } else if (f.widget === 'number') {
      const v = { value: numberOr(cols.answer || cols.correct) };
      if (cols.unit) v.unit = cols.unit;
      if (cols.tolerance !== '') v.tolerance = numberOr(cols.tolerance);
      values[f.key] = v;
    } else if (f.widget === 'answers') {
      values[f.key] = (cols.answer || cols.correct).split(/[;|]/).map((a) => a.trim()).filter(Boolean);
    } else if (f.widget === 'points') {
      values[f.key] = parsePoints(cols.points);
    }
  }
  return { values, errors };
}

/** Values -> columns (the reverse of valuesFor): used by the template and the AI prompt examples. */
export function toColumns(form, values) {
  const cols = emptyCols();
  cols.type = form.id;
  let textNo = 0;
  for (const f of form.fields) {
    const v = values && values[f.key];
    if (v === undefined || v === null) { if (f.widget === 'text' || f.widget === 'blanks') textNo++; continue; }
    if (f.widget === 'text' || f.widget === 'blanks') { if (textNo++ === 0) cols.question = String(v); else cols.why = String(v); }
    else if (f.widget === 'choices') {
      if (!(f.locked && Array.isArray(f.preset))) (v.list || []).slice(0, CHOICES).forEach((t, i) => { cols.choices[i] = String(t); });
      if (Number.isInteger(v.correct)) cols.correct = String(v.correct + 1);
    } else if (f.widget === 'number') {
      cols.answer = String(v.value ?? '');
      if (v.unit) cols.unit = String(v.unit);
      if (v.tolerance !== undefined) cols.tolerance = String(v.tolerance);
    } else if (f.widget === 'answers') cols.answer = (v || []).join('; ');
    else if (f.widget === 'points') cols.points = (v || []).map((p) => `${p.text}: ${(p.accept || []).join('; ')}`).join(' // ');
  }
  return cols;
}

/** Which of COLUMNS a form uses, in template order (type and marks always). */
export function columnsOf(form) {
  const used = new Set(['type', 'marks']);
  let textNo = 0;
  for (const f of form.fields) {
    if (f.widget === 'text' || f.widget === 'blanks') used.add(textNo++ === 0 ? 'question' : 'why');
    else if (f.widget === 'choices') {
      if (!(f.locked && Array.isArray(f.preset))) for (let i = 1; i <= CHOICES; i++) used.add(`choice_${i}`);
      used.add('correct');
    } else if (f.widget === 'number') { used.add('answer'); used.add('unit'); used.add('tolerance'); }
    else if (f.widget === 'answers') used.add('answer');
    else if (f.widget === 'points') used.add('points');
  }
  return COLUMNS.filter((c) => used.has(c));
}

const flat = (cols) => [cols.type, cols.question, ...cols.choices, cols.correct, cols.answer, cols.unit, cols.tolerance, cols.points, cols.marks, cols.why];

/** Row cells keyed by COLUMNS name. */
export function columnCells(cols) {
  const cells = flat(cols);
  return Object.fromEntries(COLUMNS.map((c, i) => [c, cells[i]]));
}

/* --------------------------------------------------------------- errors */

const lower1 = (s) => (s ? s[0].toLowerCase() + s.slice(1) : s);

/** One build() error -> the plain message of spec 5.4, with its row number. */
function mapError(entry, e, n) {
  const form = formOf(entry);
  const field = form.fields.find((f) => f.key === e.field);
  const isQuestion = field && form.fields.indexOf(field) === 0 && (field.widget === 'text' || field.widget === 'blanks');
  const msg = e.msg;
  let m;
  if (isQuestion && (/write something here\.$/.test(msg) || msg === 'Write the sentence.')) return `Row ${n}: no question text.`;
  if ((m = /longer than (\d+) letters/.exec(msg)) && field && (field.widget === 'text' || field.widget === 'blanks')) {
    return `Row ${n}: the ${isQuestion ? 'question' : 'why text'} is longer than ${m[1]} letters. Shorten it.`;
  }
  if (field && field.widget === 'choices') {
    if (msg === 'Tick the right answer.') {
      return field.locked && Array.isArray(field.preset)
        ? `Row ${n}: no correct choice. Write ${field.preset.join(' or ')} in "correct".`
        : `Row ${n}: no correct choice. Write 1, 2, 3 or 4 in "correct".`;
    }
    if ((m = /^The right answer is number (\d+) but there are only (\d+) choices\.$/.exec(msg))) return `Row ${n}: "correct" says ${m[1]} but there are only ${m[2]} choices.`;
  }
  if (field && field.widget === 'number' && msg === 'Write the answer as a number.') return `Row ${n}: no answer. Write the answer as a number.`;
  return `Row ${n}: ${lower1(msg)}`;
}

function marksOf(form, cols) {
  const s = String(cols.marks).trim();
  if (!s) return { marks: undefined, error: '' };
  const max = form.marks && Number.isFinite(form.marks.max) ? form.marks.max : 20;
  const v = Number(s);
  if (!Number.isFinite(v) || v <= 0 || v > max) return { marks: undefined, error: `marks "${s.slice(0, 10)}" must be a number from 1 to ${max}.` };
  return { marks: v, error: '' };
}

/* ---------------------------------------------------------------- parse */

/**
 * Pasted text -> { rows, errors }. Table when the first line has a tab or starts with "type,";
 * otherwise KEY: value blocks. Markdown (**, backticks, #, leading numbering) and code fences are
 * ignored. At most 30 questions; good rows are returned, bad rows are listed in errors.
 */
export function parsePaste(text, forms, { classes, assignmentId = 'x' } = {}) {
  const rows = [], errors = [];
  const list = Array.isArray(forms) ? forms : [];
  const src = String(text ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
    .split('\n').filter((l) => !/^\s*```/.test(l)).join('\n');
  const first = stripMd(src.split('\n').find((l) => l.trim()) || '');
  const isTable = first.includes('\t') || /^\s*"?type"?\s*,/i.test(first);
  const recs = (isTable ? tableRecords(src) : blockRecords(src.split('\n'))).filter((c) => !isEmptyCols(c));
  if (!list.length) return { rows, errors: ['No question types are available.'] };
  if (!recs.length) return { rows, errors: ['No questions found in what you pasted.'] };

  recs.slice(0, MAX_ROWS).forEach((cols, i) => {
    const n = i + 1;
    const entry = findForm(list, cols.type);
    if (!entry) {
      errors.push(cols.type.trim()
        ? `Row ${n}: type "${cols.type.trim().slice(0, 30)}" is not one we know. Use ${idList(list)}.`
        : `Row ${n}: no type. Use ${idList(list)}.`);
      return;
    }
    const form = formOf(entry);
    const { values, errors: own } = valuesFor(form, cols);
    const skip = values.__skip; delete values.__skip;
    const mk = marksOf(form, cols);
    const rowErrors = own.map((m) => `Row ${n}: ${m}`);
    if (mk.error) rowErrors.push(`Row ${n}: ${mk.error}`);
    const C = classOf(entry, classes);
    if (C && !skip) {
      const r = build(C, form.id, values, { assignmentId, n });
      for (const e of r.errors) rowErrors.push(mapError(entry, e, n));
    }
    if (rowErrors.length) { errors.push(...rowErrors); return; }
    rows.push({ n, form: form.id, pluginType: entry.pluginType, values, ...(mk.marks ? { marks: mk.marks } : {}) });
  });
  if (recs.length > MAX_ROWS) errors.push(OVER_MAX_MSG);
  return { rows, errors };
}

/* ------------------------------------------------------------- template */

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\r\n\t]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The "Download template" file: header (spec 5.3 order) and one example row per form. UTF-8 with BOM. */
export function templateCsv(forms) {
  const lines = [COLUMNS.join(',')];
  for (const entry of forms || []) {
    const form = formOf(entry);
    const cells = columnCells(toColumns(form, form.example || {}));
    lines.push(COLUMNS.map((c) => csvCell(cells[c])).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
