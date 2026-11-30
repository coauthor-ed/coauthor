/**
 * The end-panel explanation goes through the shared question-explanation box,
 * whose inline maths is one nowrap run: a long inline formula such as
 * "h^2 = 4^2 + 7^2 = 16 + 49 = 65" runs past the box edge on a phone.
 * A display formula ($$...$$) shrinks to fit its card and scrolls inside it
 * at the floor, so an inline formula longer than MAX_INLINE characters is
 * promoted to its own display line. A full stop or comma right after it moves
 * inside the formula, so no line starts with ". So".
 */
const MAX_INLINE = 22;
const INLINE_MATH = /(^|[^$\\])\$([^$\n]+?)\$(?!\$)([.,;:]?)/g;
const DD = '$$';

function promote(text) {
  if (typeof text !== 'string' || !text.includes('$')) return text;
  return text.replace(INLINE_MATH, (all, pre, tex, punct) => {
    if (tex.trim().length <= MAX_INLINE) return all;
    const tail = punct ? '\\,' + punct : '';
    return pre + '\n\n' + DD + tex.trim() + tail + DD + '\n\n';
  });
}

/** explanation: a string or a { en } object; returns the same shape. */
export function promoteLongMath(explanation) {
  if (explanation && typeof explanation === 'object') {
    return { ...explanation, en: promote(explanation.en) };
  }
  return promote(explanation);
}
