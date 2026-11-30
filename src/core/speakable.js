/**
 * speakable.js - markdown + $...$ maths as plain words, for aria labels and live regions (P-136 item 10).
 * Pure, no DOM. decisionPath.js re-exports speakable(); A11yAnnouncer.announceText() runs speakMath() on
 * every announcement, so no caller announces raw TeX.
 */

// \text-like groups first (their braces would stop the \frac match), then fractions from the inside out.
const GROUPS = [
  [/\\textcolor\{[^{}]*\}/g, ''], [/\\color\{[^{}]*\}/g, ''],
  [/\\(?:text|mathrm|mathbf|boldsymbol|textbf|mathit|operatorname)\{([^{}]*)\}/g, '$1'],
  // a brace-free sub/superscript group is flattened so an enclosing \frac can match: K_{wet} -> K_wet
  [/([_^])\{([^{}]*)\}/g, (all, op, body) => `${op}${body.trim().replace(/\s+/g, '~')} `],
];
const FRACS = [
  [/\\[td]?frac\{1\}\{2\}|\\[td]?frac12/g, ' one half '],
  [/\\[td]?frac\{([^{}]*)\}\{([^{}]*)\}/g, ' $1 over $2 '],
  [/\\sqrt\{([^{}]*)\}/g, ' the square root of $1 '],
];
const WORDS = [
  [/\^\{?2\}?(?![\w~])/g, ' squared'], [/\^\{?3\}?(?![\w~])/g, ' cubed'], [/\^\{?([^{}\s]+)\}?/g, ' to the power $1'], [/_\{?([^{}\s]+)\}?/g, ' $1'],
  [/\\times|\\cdot/g, ' times '], [/\\div/g, ' divided by '], [/\\approx/g, ' is about '], [/\\Rightarrow|\\implies|\\to\b/g, ', so '],
  [/\\neq/g, ' is not '], [/\\le(?:q)?\b/g, ' is at most '], [/\\ge(?:q)?\b/g, ' is at least '], [/\\%/g, ' percent'],
  [/\\Delta\s*/g, 'change in '], [/\\(?:,|;|:|!|quad|qquad)/g, ' '], [/\\(?:left|right)/g, ''], [/\\([a-zA-Z]+)/g, '$1'],
  [/[{}]/g, ''], [/~/g, ' '], [/\s*=\s*/g, ' = '], [/\s*-\s*/g, ' minus '], [/\s*\+\s*/g, ' plus '],
];

/** One TeX fragment (no $) as words: "\dfrac{\text{d}}{t}" -> "d over t", "x \div 2" -> "x divided by 2". */
export function texWords(tex) {
  let m = String(tex ?? '');
  for (let i = 0; i < 6; i++) {
    const before = m;
    for (const [re, to] of GROUPS) m = m.replace(re, to);
    for (const [re, to] of FRACS) m = m.replace(re, to);
    if (m === before) break;
  }
  for (const [re, to] of WORDS) m = m.replace(re, to);
  return m.replace(/\s+/g, ' ').trim();
}

/**
 * The $...$ / $$...$$ maths in a string as words; the rest is kept. strict (the announcer): a single-$ span
 * counts as maths only when it neither starts nor ends with a space (TeX convention), so "Rs 5 and $6" stays.
 */
export function speakMath(str, { strict = false } = {}) {
  const s = String(str ?? '');
  if (!s.includes('$')) return s;
  return s.replace(/\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g, (all, a, b) => {
    if (strict && b != null && /^\s|\s$/.test(b)) return all;
    return ` ${texWords(a ?? b)} `;
  }).replace(/[ \t]+/g, ' ').replace(/ ([.,;:!?])/g, '$1');
}

/** A markdown + $...$ string as plain words for aria labels and A11yAnnouncer ("v^2" -> "v squared"). */
export function speakable(str) {
  return speakMath(str).replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
}
