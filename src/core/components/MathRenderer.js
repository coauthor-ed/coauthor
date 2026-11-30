/**
 * MathRenderer — thin wrapper around vendored KaTeX.
 *
 * KaTeX is lazy-loaded on first render call so it never enters the
 * app shell's critical path (HLD §5, §18).
 *
 * Usage:
 *   import { MathRenderer } from 'core/components/MathRenderer.js';
 *   await MathRenderer.renderToElement(el, '\\frac{a}{b}', { displayMode: true });
 */

import { loadMathlive } from '../mathliveConfig.js';

/**
 * Make raw LaTeX safe to put between the math-span tags of an HTML string.
 * HTML-escape, never strip: stripping only removed complete tags, so an unclosed
 * one (`<iframe srcdoc=...`) went in as a real element, after DOMPurify had run.
 * MathLive renders from the element's textContent, which turns the entities back
 * into the very characters the author wrote (so `a < b`, `\\lt` and `&` in an
 * aligned environment all reach MathLive unchanged).
 */
const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
function sanitizeLatex(input) {
  return String(input).replace(/[&<>"]/g, (c) => HTML_ESC[c]);
}

// The vendored MathLive build's macro table has \ldots/\cdots/\mathellipsis
// but not bare \dots, so it falls through to an "unknown command" error glyph.
// Alias it here rather than patching the vendored bundle. Macro keys are
// looked up *without* the leading backslash (see Ki() in vendor/mathlive.js).
const MACROS_ATTR = JSON.stringify({ dots: '\\ldots' }).replace(/"/g, '&quot;');

export class MathRenderer {
  /**
   * Render LaTeX into an existing DOM element.
   * @param {HTMLElement} el  Target element (will be cleared)
   * @param {string} latex    LaTeX string (may be inline or block math)
   * @param {{ displayMode?: boolean }} opts
   */
  static async renderToElement(el, latex, { displayMode = false } = {}) {
    await loadMathlive();
    try {
      const tag = displayMode ? 'math-div' : 'math-span';
      el.innerHTML = `<${tag} macros="${MACROS_ATTR}">${sanitizeLatex(latex)}</${tag}>`;
    } catch (err) {
      el.textContent = latex; // graceful fallback
      console.warn('[MathRenderer] MathLive error:', err);
    }
  }

  /**
   * Render LaTeX to an HTML string (for hint fragments, etc.).
   * @param {string} latex
   * @param {{ displayMode?: boolean }} opts
   * @returns {Promise<string>} HTML string
   */
  static async renderToString(latex, { displayMode = false } = {}) {
    await loadMathlive();
    try {
      const tag = displayMode ? 'math-div' : 'math-span';
      return `<${tag} macros="${MACROS_ATTR}">${sanitizeLatex(latex)}</${tag}>`;
    } catch {
      return sanitizeLatex(latex);
    }
  }
}
