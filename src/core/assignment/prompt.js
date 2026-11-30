import { columnsOf, columnCells, toColumns, CHOICES, COLUMNS } from './paste.js';

/**
 * The "ask an AI to format my questions" prompt (P-141 WP6 pure part, spec 5.3). The teacher copies
 * it into a chat assistant together with the questions; the app never calls an AI. Generated from the
 * forms' descriptors (ids, labels, help, fields, examples): no list of question types lives here.
 * Plain ASCII text. Output of that chat is read by parsePaste() (KEY: value blocks).
 */
const KEY_OF = { type: 'TYPE', question: 'QUESTION', correct: 'CORRECT', answer: 'ANSWER', unit: 'UNIT', tolerance: 'TOLERANCE', points: 'POINTS', marks: 'MARKS', why: 'WHY' };
const keyName = (col) => (/^choice_(\d)$/.test(col) ? `CHOICE ${col.slice(7)}` : KEY_OF[col]);

const formOf = (f) => f.form || f;

/** Extra rules, chosen by which widgets a form has (not by its id). */
function hints(form) {
  const out = [];
  const widgets = new Set(form.fields.map((f) => f.widget));
  const choices = form.fields.find((f) => f.widget === 'choices');
  if (choices && choices.locked && Array.isArray(choices.preset)) out.push(`CORRECT is ${choices.preset.join(' or ')}.`);
  else if (choices) out.push(`Give ${choices.min || 2} to ${Math.min(choices.max || CHOICES, CHOICES)} choices; CORRECT is the number of the right choice (1 is the first).`);
  if (widgets.has('number')) out.push('ANSWER is a number only. UNIT and TOLERANCE (how far off still counts) are optional.');
  if (widgets.has('blanks')) out.push('Write each answer in curly brackets inside QUESTION, like {answer|other spelling}.');
  if (widgets.has('points')) out.push('POINTS is one line: point: phrase; phrase // next point: phrase. Each point lists the phrases a good answer may use.');
  return out;
}

/** The example of a form as KEY: value lines. */
export function exampleBlock(form) {
  const cells = columnCells(toColumns(form, form.example || {}));
  const used = columnsOf(form).filter((c) => c !== 'marks');
  return used.filter((c) => String(cells[c]).trim() !== '').map((c) => `${keyName(c)}: ${cells[c]}`).join('\n');
}

/** forms = editorForms(classes) -> the text to copy. */
export function aiPrompt(forms) {
  const list = (forms || []).map(formOf);
  const used = new Set(['type', 'question', 'marks']);
  for (const f of list) for (const c of columnsOf(f)) used.add(c);
  const keys = COLUMNS.filter((c) => used.has(c));
  const shown = keys.map(keyName).filter((k, i, a) => a.indexOf(k) === i);
  const lines = [];
  lines.push('Turn my questions into this exact format.');
  lines.push(`Use only these types: ${list.map((f) => `${f.id} (${(f.label && f.label.en) || f.id})`).join(', ')}.`);
  lines.push('');
  lines.push(`For each question write these lines: ${shown.map((k) => `${k}:`).join(' ')}`);
  lines.push('Write only the lines a question needs. MARKS is optional (a whole number, 1 if left out).');
  lines.push('Leave a blank line between questions. Do not add anything else: no numbering, no bold, no notes.');
  for (const f of list) {
    lines.push('');
    lines.push(`Type ${f.id}: ${(f.help && f.help.en) || ''}`.trim());
    for (const h of hints(f)) lines.push(h);
  }
  lines.push('');
  lines.push('Example:');
  list.forEach((f, i) => {
    if (i) lines.push('');
    lines.push(exampleBlock(f));
  });
  lines.push('');
  lines.push('My questions:');
  lines.push('<paste here>');
  return lines.join('\n');
}
