import { html } from 'lit';
import '../../ui/components/MarkdownRenderer.js';

/** Option/feedback strings may be bare or `{ en }`. */
function choiceString(t) {
  if (t && typeof t === 'object') return t.en ?? '';
  return t ?? '';
}

/**
 * Option text or option feedback for a choice list. A string with `$`
 * renders through the shared markdown-renderer (inline), the same path
 * mcq-single@2 uses for its options, so `$70^\circ$` becomes maths (the
 * renderer sanitises before innerHTML and lazy-loads the math engine). A
 * string without `$` stays a plain Lit text node, exactly as before.
 */
export function renderChoiceText(t) {
  const s = choiceString(t);
  if (typeof s === 'string' && s.includes('$')) {
    return html`<markdown-renderer inline fit-math .content=${s}></markdown-renderer>`;
  }
  return s;
}

/** Plain label for aria-label/announcements: drops the `$` delimiters. */
export function choicePlainLabel(t) {
  const s = choiceString(t);
  return typeof s === 'string' ? s.replace(/\$\$?/g, '') : s;
}
