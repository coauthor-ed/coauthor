import { schemaCheck } from '../schemaCheck.js';

/**
 * Teacher-made questions: values -> plugin data (assignment spec 4.2 - 4.4). Pure, no DOM.
 * One gate for the editor, the paste path and the link reader. Only the keys of the form's
 * own fields are read (allowlist by construction): an extra key such as `simulation` or
 * `image` in `values` never reaches the data.
 *
 * build(PluginClass, formId, values, { assignmentId, n }) -> { ok, data, errors: [{ field, msg }] }
 * editorForms(classes) -> [{ pluginType, form }] for every class with a `static editor`.
 */

// Control characters (tab and newline are kept for the text widget) and bidi controls.
const CONTROL_RX = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g;
const BIDI_RX = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
// Markdown and maths characters (spec 8.1): teacher text must show as plain text.
// ( and ) are left alone: links are already closed by [ ], and a written \( would
// itself be a maths delimiter. A typed \( becomes \\( (escaped backslash), which
// maskMath (core/markdown/mathMask.js) reads as text, like \$.
const MD_RX = /[\\*_\[\]!<>#$`{}|]/g;
// GFM autolinks (spec 8.1 no links): the : of a scheme, the . after www and every @
// (e-mail) are escaped too, so a bare URL stays plain text.
const LINK_RX = /([A-Za-z]):|(\bwww)\.|@/gi;

/** Strings from outside: String(), NFC, no control or bidi characters, trimmed. */
export function cleanString(v) {
  return String(v == null ? '' : v).normalize('NFC').replace(CONTROL_RX, ' ').replace(BIDI_RX, '').trim();
}
const escapeMd = (s) => s.replace(MD_RX, (c) => '\\' + c)
  .replace(LINK_RX, (m, a, w) => (a ? a + '\\:' : w ? w + '\\.' : '\\@'));

/** Teacher text -> markdown that draws as the same plain text (no links, images or maths). */
export function escapeTeacherText(v) {
  return escapeMd(cleanString(v));
}

const en = (v) => ({ en: escapeTeacherText(v) });
const add = (errors, field, msg) => errors.push({ field, msg });
const labelOf = (f) => (f.label && f.label.en ? String(f.label.en) : f.key);

/* ---- widgets: each reads its own value and writes only its `to` ---- */

function wText(f, v, out, errors) {
  const raw = cleanString(v);
  if (!raw) { if (f.required) add(errors, f.key, `${labelOf(f)}: write something here.`); return; }
  if (Number.isFinite(f.max) && raw.length > f.max) { add(errors, f.key, `${labelOf(f)} is longer than ${f.max} letters. Shorten it.`); return; }
  out[f.to] = en(raw);
}

function wNumber(f, v, out, errors) {
  const src = v && typeof v === 'object' ? v : { value: v };
  const text = cleanString(src.value);
  if (text === '') { if (f.required) add(errors, f.key, 'Write the answer as a number.'); return; }
  const num = Number(text);
  if (!Number.isFinite(num)) { add(errors, f.key, `The answer "${text.slice(0, 20)}" is not a number. Write 60.`); return; }
  const tolText = cleanString(src.tolerance);
  const tol = tolText === '' ? 0 : Number(tolText);
  if (!Number.isFinite(tol) || tol < 0) { add(errors, f.key, 'Tolerance must be a number that is 0 or more.'); return; }
  const to = f.to || {};
  out[to.value || 'expectedValue'] = num;
  out[to.tolerance || 'tolerance'] = tol;
  const unit = cleanString(src.unit).slice(0, 20);
  if (unit) out[to.unit || 'unit'] = unit;
}

function wChoices(f, v, out, errors) {
  const src = v && typeof v === 'object' ? v : {};
  let list = Array.isArray(src.list) ? src.list.map(cleanString) : [];
  if (f.locked && Array.isArray(f.preset)) list = f.preset.map(String);
  const rawCorrect = src.correct;
  const hasCorrect = rawCorrect !== undefined && rawCorrect !== null && rawCorrect !== '' && Number.isInteger(Number(rawCorrect));
  const ci = hasCorrect ? Number(rawCorrect) : -1;
  if (!hasCorrect) { add(errors, f.key, 'Tick the right answer.'); return; }
  if (ci < 0 || ci >= list.length) { add(errors, f.key, `The right answer is number ${ci + 1} but there are only ${list.length} choices.`); return; }
  if (!list[ci]) { add(errors, f.key, 'The ticked choice is empty. Write it or tick another.'); return; }
  // Drop empty rows and remap the ticked one.
  const keep = [];
  let correctAt = -1;
  list.forEach((t, i) => { if (t) { if (i === ci) correctAt = keep.length; keep.push(t); } });
  const min = Number.isFinite(f.min) ? f.min : 2;
  const max = Number.isFinite(f.max) ? f.max : 6;
  if (keep.length < min) { add(errors, f.key, `Write at least ${min} choices.`); return; }
  if (keep.length > max) { add(errors, f.key, `Use at most ${max} choices.`); return; }
  if (Number.isFinite(f.each) && keep.some((t) => t.length > f.each)) { add(errors, f.key, `A choice is longer than ${f.each} letters. Shorten it.`); return; }
  const seen = new Set(keep.map((t) => t.toLowerCase()));
  if (seen.size !== keep.length) { add(errors, f.key, 'Two choices are the same. Make each one different.'); return; }
  const to = f.to || {};
  out[to.list || 'options'] = keep.map((t, i) => ({ id: 'o' + (i + 1), text: en(t) }));
  out[to.correct || 'correctOptionId'] = 'o' + (correctAt + 1);
}

function wAnswers(f, v, out, errors) {
  const list = (Array.isArray(v) ? v : []).map(cleanString).filter(Boolean);
  const max = Number.isFinite(f.max) ? f.max : 8;
  const each = Number.isFinite(f.each) ? f.each : 80;
  if (list.length < 1) { if (f.required) add(errors, f.key, 'Write at least one accepted answer.'); return; }
  if (list.length > max) { add(errors, f.key, `Use at most ${max} answers.`); return; }
  if (list.some((t) => t.length > each)) { add(errors, f.key, `An answer is longer than ${each} letters. Shorten it.`); return; }
  out[f.to] = list;
}

/** "The {photosynthesis|photo-synthesis} process" -> template with {b1}, blanks[]. */
function wBlanks(f, v, out, errors, form) {
  const raw = cleanString(v);
  const toMap = f.to || {};
  if (!raw) { add(errors, f.key, 'Write the sentence.'); return; }
  if (Number.isFinite(f.maxText) && raw.length > f.maxText) { add(errors, f.key, `The sentence is longer than ${f.maxText} letters. Shorten it.`); return; }
  const parts = [];
  const blanks = [];
  let i = 0;
  let lit = '';
  const each = Number.isFinite(f.each) ? f.each : 80;
  while (i < raw.length) {
    const c = raw[i];
    if (c === '}') { add(errors, f.key, 'A closing bracket } has no opening bracket {.'); return; }
    if (c !== '{') { lit += c; i++; continue; }
    const close = raw.indexOf('}', i + 1);
    const inner = close < 0 ? '' : raw.slice(i + 1, close);
    if (close < 0 || inner.includes('{')) { add(errors, f.key, 'A { is not closed. Write each answer as {answer}.'); return; }
    const alts = inner.split('|').map((a) => a.trim()).filter(Boolean);
    if (!alts.length) { add(errors, f.key, 'Put the answer in curly brackets, like {photosynthesis}.'); return; }
    if (alts.length > 8 || alts.some((a) => a.length > each)) { add(errors, f.key, `Each blank takes up to 8 answers of ${each} letters.`); return; }
    parts.push(lit);
    lit = '';
    blanks.push({ id: 'b' + (blanks.length + 1), expected: alts, ...(form.perBlank || {}) });
    i = close + 1;
  }
  parts.push(lit);
  const min = Number.isFinite(f.min) ? f.min : 1;
  const max = Number.isFinite(f.max) ? f.max : 6;
  if (blanks.length < min) { add(errors, f.key, 'Put the answer in curly brackets, like {photosynthesis}.'); return; }
  if (blanks.length > max) { add(errors, f.key, `Use at most ${max} blanks.`); return; }
  let tpl = '';
  parts.forEach((p, k) => { tpl += escapeMd(p); if (k < blanks.length) tpl += '{' + blanks[k].id + '}'; });
  out[toMap.template || 'template'] = { en: tpl.trim() };
  out[toMap.blanks || 'blanks'] = blanks;
}

function wPoints(f, v, out, errors) {
  const list = Array.isArray(v) ? v : [];
  const min = Number.isFinite(f.min) ? f.min : 1;
  const max = Number.isFinite(f.max) ? f.max : 6;
  const each = Number.isFinite(f.each) ? f.each : 80;
  const pts = [];
  for (const p of list) {
    const src = p && typeof p === 'object' ? p : { text: p, accept: [] };
    const accept = (Array.isArray(src.accept) ? src.accept : []).map(cleanString).filter(Boolean);
    const text = cleanString(src.text);
    if (!text && !accept.length) continue;
    if (!accept.length) { add(errors, f.key, `Point "${text.slice(0, 30)}" needs at least one phrase to look for.`); return; }
    if (accept.length > 6) { add(errors, f.key, 'Use at most 6 phrases for each point.'); return; }
    if (accept.some((a) => a.length > each) || text.length > 200) { add(errors, f.key, `A point or phrase is too long (phrases ${each} letters, points 200).`); return; }
    pts.push({ text: text || accept[0], keywords: accept });
  }
  if (pts.length < min) { add(errors, f.key, 'A long answer needs at least one point a good answer must have.'); return; }
  if (pts.length > max) { add(errors, f.key, `Use at most ${max} points.`); return; }
  out[f.to] = pts.map((p, i) => ({ id: 'p' + (i + 1), text: en(p.text), keywords: p.keywords }));
}

const WIDGETS = { text: wText, number: wNumber, choices: wChoices, answers: wAnswers, blanks: wBlanks, points: wPoints };

/** Every class with a `static editor` -> [{ pluginType, form }]. `classes` is an array or an object of classes. */
export function editorForms(classes) {
  const list = Array.isArray(classes) ? classes : Object.values(classes || {});
  const out = [];
  for (const C of list) {
    const ed = C && C.editor;
    if (!ed || !Array.isArray(ed.forms)) continue;
    for (const form of ed.forms) out.push({ pluginType: C.schema && C.schema.$id, form });
  }
  return out;
}

export function build(PluginClass, formId, values, { assignmentId = 'x', n = 1 } = {}) {
  const errors = [];
  const form = PluginClass && PluginClass.editor && (PluginClass.editor.forms || []).find((f) => f.id === formId);
  if (!form) return { ok: false, data: null, errors: [{ field: '', msg: `Unknown question type "${String(formId).slice(0, 30)}".` }] };
  const vals = values && typeof values === 'object' ? values : {};
  const aid = String(assignmentId).replace(/[^A-Za-z0-9_-]/g, '');
  const data = { id: `asg-${aid}-q${Number(n) || 1}`, type: PluginClass.schema.$id, ...(form.fixed || {}) };
  for (const f of form.fields) {
    const w = WIDGETS[f.widget];
    if (!w) { add(errors, f.key, `Unknown widget "${f.widget}".`); continue; }
    w(f, vals[f.key], data, errors, form);
  }
  if (!errors.length) for (const msg of schemaCheck(data, PluginClass.schema)) add(errors, '', msg);
  if (errors.length) return { ok: false, data: null, errors };
  // The form's marks cap (editor shows 5 or 6): a link's w is capped by it in run.js (clean.js only caps at 20).
  const marksMax = form.marks && Number.isFinite(form.marks.max) && form.marks.max > 0 ? form.marks.max : undefined;
  return { ok: true, data, errors, marksMax };
}
