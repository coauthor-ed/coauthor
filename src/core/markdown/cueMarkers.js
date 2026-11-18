const CUE_RE = /<!--\s*CUE:([A-Za-z0-9_.+-]+)\s*-->/g;
const PLAIN_ID = /^[a-zA-Z0-9_-]+$/;

/** Replace <!-- CUE:id --> with a real, tiny, non-zero-area inline anchor
 *  element marked passes through as raw HTML unchanged. Must run on the
 *  markdown TEXT, before marked.parse() — see MarkdownRenderer._parseMarkdown().
 *  A Focus cue (Q-105 phase 2: `focus.<ids>`, `show.<ids>`, read only by the
 *  Focus timeline, narrationModel.focusSegment) is removed here: left in, a
 *  comment at the start of a line makes marked treat that whole line as raw
 *  HTML (no bold, no math), so text mode would change. */
const FOCUS_LINE_RE = /^[ \t]*<!--\s*CUE:([A-Za-z0-9_.+-]+)\s*-->[ \t]*(?:\r?\n|$)/gm;

export function renderCueAnchors(md) {
  return String(md ?? '')
    // a Focus cue alone on its line goes with its line (a blank line would split the paragraph)
    .replace(FOCUS_LINE_RE, (all, id) => (PLAIN_ID.test(id) ? all : ''))
    .replace(CUE_RE, (_, id) => (PLAIN_ID.test(id)
    ? `<span class="cb-cue-anchor" data-cue-id="${id}" aria-hidden="true"></span>`
    : ''));
}
