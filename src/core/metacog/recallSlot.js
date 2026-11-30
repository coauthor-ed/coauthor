/**
 * recallSlot.js - the `recall` slot in lesson prose (Q-135a).
 * A slide says "You said {{recall:predict-1}}; here is why it is 12." and the
 * learner's own answer from block `predict-1` fills the slot. A fallback may
 * follow a bar: {{recall:predict-1|your guess}}. With no answer yet the
 * fallback shows (default "your answer").
 *
 * The answer is learner free text, so it is SANITISED here (invariant 6) before
 * it reaches the markdown/math renderers: control chars dropped, capped, and
 * every markdown/HTML/math-significant character made inert. Pure.
 */
const SLOT = /\{\{\s*recall\s*:\s*([A-Za-z0-9_.#:-]+)\s*(?:\|([^}]*))?\}\}/g;
export const RECALL_MAX = 160;

/** Make learner text inert inside markdown: plain words in, plain words out. */
export function inertText(raw) {
  let t = String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (t.length > RECALL_MAX) t = `${t.slice(0, RECALL_MAX - 1)}…`;
  return t
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\$/g, '&#36;')
    .replace(/[\\`*_{}\[\]()#+!|~^=-]/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** True when the markdown holds at least one slot (a cheap pre-check). */
export const hasRecallSlot = (md) => typeof md === 'string' && md.includes('{{') && /\{\{\s*recall\s*:/.test(md);

/**
 * Fill every slot. `textOf(blockId)` returns the learner's answer text or
 * null/undefined (POEController.recallText).
 */
export function fillRecall(md, textOf) {
  if (!hasRecallSlot(md)) return md;
  return md.replace(SLOT, (_m, id, fallback) => {
    let got = null;
    try { got = typeof textOf === 'function' ? textOf(id) : null; } catch { got = null; }
    const shown = got != null && String(got).trim() !== '' ? got : (fallback != null && fallback.trim() ? fallback : 'your answer');
    return inertText(shown);
  });
}

/**
 * Fill every slot for a plain-text place (a header title Lit escapes itself, P-085): the same
 * answer and fallback, control chars dropped and capped, but no markdown escaping.
 */
export function fillRecallText(text, textOf) {
  if (!hasRecallSlot(text)) return text;
  return text.replace(SLOT, (_m, id, fallback) => {
    let got = null;
    try { got = typeof textOf === 'function' ? textOf(id) : null; } catch { got = null; }
    const shown = got != null && String(got).trim() !== '' ? got : (fallback != null && fallback.trim() ? fallback : 'your answer');
    let t = String(shown).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (t.length > RECALL_MAX) t = `${t.slice(0, RECALL_MAX - 1)}\u2026`;
    return t;
  });
}
