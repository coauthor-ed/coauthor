// Worksheet table (E11): a grid of cells, some given, some to fill. Each
// fillable cell is one slot checked by the same checker as `slots`.
//   part: { shape:'table', cols:[{id,label}], rows:[{id,label,cells:{<colId>:{given}|{answer,check?}}}] }
// A cell value may also be a bare string = given. Slot id = "<rowId>.<colId>".

// Labels and given text follow the learner-string rule: a plain string or
// { en }. Kept here (not rich.js) so this file stays browser-free for tests.
export function labelOf(v, fallback = '') {
  if (v == null || v === '') return fallback;
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  return v.en || fallback;
}

export function cellOf(c) {
  if (c == null) return { given: '' };
  if (typeof c === 'string' || typeof c === 'number') return { given: String(c) };
  if (c.en !== undefined && c.answer === undefined && c.given === undefined) return { given: labelOf(c) };
  if (c.given != null && typeof c.given === 'object') return { ...c, given: labelOf(c.given) };
  return c;
}

export function tableSlots(part) {
  const out = [];
  for (const r of part?.rows || []) {
    for (const c of part?.cols || []) {
      const cell = cellOf(r.cells?.[c.id]);
      if (cell.answer === undefined || cell.answer === null) continue;
      out.push({ id: `${r.id}.${c.id}`, label: `${labelOf(r.label, r.id)} ${labelOf(c.label, c.id)}`, answer: String(cell.answer), check: cell.check || 'equivalent', ...(cell.dp !== undefined ? { dp: cell.dp } : {}) });
    }
  }
  return out;
}
