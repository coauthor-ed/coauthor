/**
 * Swap LaTeX out of a markdown string and back, so anything that wants to
 * *parse* the markdown can do so without a `$$…$$` expression being read as
 * markdown syntax.
 *
 * Lifted verbatim out of `MarkdownRenderer._parseMarkdown`, which has always
 * done this before calling `marked.parse` — underscores and asterisks are
 * common in LaTeX and marked would happily turn `a_1 * b_2` into emphasis.
 * It lives here now because `splitSteps.js` needs exactly the same three
 * regexes and getting them subtly different would be worse than either
 * behaviour on its own: a multi-line `$$…$$` lexes as several paragraphs, so
 * an unmasked splitter would cut a reveal step through the middle of an
 * equation.
 *
 * **No `lit` import, and nothing DOM.** `test/unit/run.js` runs every
 * `test/unit/*.test.js` under plain node, so anything the splitter reaches has
 * to import cleanly there.
 */

// Fenced and inline code spans are shielded before masking so `$500` or `$HOME`
// inside backticks never opens or closes a LaTeX expression.
const RX_CODE_SPAN = /^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$|`[^`\n]+`/gm;

// The three delimiters, in the order they are masked: $$...$$, \(...\), $...$.
// Each opens only when it is not escaped: the lookbehind asks for an even run
// of backslashes (none, or escaped backslashes) right before it, so \$ and
// \\( are text. escapeTeacherText (core/assignment/build.js) relies on this:
// it doubles every backslash and writes $ as \$, so typed text never opens an
// expression.
//
// Single-$ inline math follows Pandoc / GFM currency disambiguation:
//   1. Single-line only (multi-line equations use $$...$$ or \(...\)).
//   2. No whitespace immediately after the opening $ or before the closing $.
//   3. Closing $ cannot be immediately followed by an ASCII digit (so "$500 ...
//      $100" and "$500 ... **$500**" never close math on the second price).
//   4. Opening $ cannot be a standalone prose currency amount ($\d+ followed by
//      optional closing punctuation/emphasis and whitespace + a plain word, e.g.
//      "put $500 of cash ... ($r$)"), while digit-leading math ($500$, $500r$,
//      $2 \times 3$, $16 + 49 = 65$, $100\%$) continues to match unchanged.
const RX_BLOCK = /(?<=(?:^|[^\\])(?:\\\\)*)\$\$([\s\S]+?)\$\$/g;
const RX_PAREN = /(?<=(?:^|[^\\])(?:\\\\)*)\\\(([\s\S]+?)\\\)/g;
export const RX_INLINE_DOLLAR_MATH = /(?<=(?:^|[^\\])(?:\\\\)*)\$(?!\s)(?!(?:\d[\d,]*(?:\.\d+)?)(?:\*+|[,.;:?!)\]'"])?\s+[A-Za-z]{2,}\b)([^$\n]*?(?<!\s))\$(?!\d)/g;
const RX_DOLLAR = RX_INLINE_DOLLAR_MATH;

/**
 * @param {string} md
 * @param {{inline?: boolean}} [opts] `inline` mirrors MarkdownRenderer's own
 *   `inline` property: it forces `$$…$$` to render in text mode rather than as
 *   a centred display block.
 * @returns {{text: string, blocks: Array<{latex: string, displayMode: boolean, raw: string}>}}
 *   `text` with each expression replaced by `%%%MATH<n>%%%`, and the
 *   expressions in the order their placeholders are numbered.
 */
export function maskMath(md, { inline = false } = {}) {
  const blocks = [];
  const code = [];
  const push = (latex, displayMode, raw) => {
    blocks.push({ latex, displayMode, raw });
    return `%%%MATH${blocks.length - 1}%%%`;
  };

  let text = String(md ?? '').replace(RX_CODE_SPAN, (m) => {
    code.push(m);
    return `%%%CODESPAN${code.length - 1}%%%`;
  });
  text = text.replace(RX_BLOCK, (raw, p1) => push(p1, !inline, raw));
  text = text.replace(RX_PAREN, (raw, p1) => push(p1, false, raw));
  text = text.replace(RX_DOLLAR, (raw, p1) => push(p1, false, raw));
  if (code.length) {
    text = text.replace(/%%%CODESPAN(\d+)%%%/g, (_, i) => code[Number(i)]);
  }

  return { text, blocks };
}

/**
 * Put the original expressions back, byte for byte — including which of the
 * three delimiter styles each one was written in. Used by anything that masks
 * in order to *analyse* markdown and then hands the markdown on to someone
 * else to render (`splitSteps`), as opposed to rendering it itself
 * (`MarkdownRenderer`, which substitutes rendered KaTeX instead).
 */
export function restoreMath(text, blocks) {
  return String(text ?? '').replace(/%%%MATH(\d+)%%%/g, (placeholder, i) => {
    const block = blocks[Number(i)];
    return block ? block.raw : placeholder;
  });
}

/**
 * Does the first `___` fill-blank placeholder in `text` sit inside a
 * $...$/$$...$$/\(...\) math span (e.g. "$(-a+b+c)^2 = ___$")? A caller that
 * naively does `text.split('___')` and renders each half through its own
 * <markdown-renderer> - the pattern semantic-descriptive's coaching UI used
 * everywhere the blank appears - hands each half an unbalanced delimiter:
 * neither half has a matching pair for maskMath() above to find, so neither
 * renders as math at all - the raw '$'/LaTeX source leaks into the page
 * instead of a typeset equation. Confirmed the real cause of a live
 * complaint (a model-answer reveal showing literal "$(-a+b+c)^2 = " next to
 * a plain-text answer next to a stray "$."). Callers use this to fall back
 * to substituting the blank's value directly into `text` and rendering it as
 * one combined string instead - see chained-blank-builder.js's
 * _renderLineBody()/_renderStaticLineBody() for the pattern.
 */
export function blankInsideMath(text) {
  const src = String(text ?? '');
  const idx = src.indexOf('___');
  if (idx === -1) return false;
  // Replace code spans with equal-length spaces so character offsets stay exact.
  const shielded = src.replace(RX_CODE_SPAN, (m) => ' '.repeat(m.length));
  const ranges = [];
  const collect = (re) => { let m; while ((m = re.exec(shielded))) ranges.push([m.index, m.index + m[0].length]); };
  collect(new RegExp(RX_BLOCK.source, 'g'));
  collect(new RegExp(RX_PAREN.source, 'g'));
  collect(new RegExp(RX_DOLLAR.source, 'g'));
  return ranges.some(([start, end]) => idx > start && idx < end);
}
