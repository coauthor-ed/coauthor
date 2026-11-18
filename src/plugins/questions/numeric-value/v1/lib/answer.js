/**
 * numeric-value@1 answer helpers (Q-123). Pure, no DOM: node tests import this directly.
 *
 * answerForm (opt-in): the learner types on an on-screen keypad, never the OS keyboard.
 *   "decimal"  - digits, point, minus.
 *   "fraction" - the same plus a fraction bar: a/b with whole-number parts, sign in front.
 *                No mixed numbers. 3/4, 6/8 and 0.75 all score the same.
 * The response stays a plain string ("-3/4", "0.75"), so getState/setState and the
 * records keep the shape they have today.
 */

export const ANSWER_FORMS = ['decimal', 'fraction'];

/** Float slack for comparing a typed rational with an authored decimal (1/4 vs 0.25). */
export const EPS = 1e-9;

const DECIMAL_RE = /^-?(\d+\.?\d*|\.\d+)$/;
const FRACTION_RE = /^-?\d+\/\d+$/;

/**
 * Strict parse of a keypad answer. parseFloat is not used: parseFloat('3/4') is 3.
 * @returns {{ok:true, value:number} | {ok:false, reason:'empty'|'unfinished'|'zero-den'|'invalid'}}
 */
export function parseAnswer(raw, form = 'fraction') {
  const s = String(raw ?? '').trim();
  if (!s) return { ok: false, reason: 'empty' };
  if (s.includes('/')) {
    if (form !== 'fraction') return { ok: false, reason: 'invalid' };
    if (/\/$/.test(s) || /^-?\//.test(s)) return { ok: false, reason: 'unfinished' };
    if (!FRACTION_RE.test(s)) return { ok: false, reason: 'invalid' };
    const [n, d] = s.replace(/^-/, '').split('/').map(Number);
    if (d === 0) return { ok: false, reason: 'zero-den' };
    const v = n / d;
    return { ok: true, value: s.startsWith('-') ? -v : v };
  }
  if (s === '-' || s === '.' || s === '-.') return { ok: false, reason: 'unfinished' };
  if (!DECIMAL_RE.test(s)) return { ok: false, reason: 'invalid' };
  return { ok: true, value: Number(s) };
}

/** Feedback for an answer the keypad form cannot read. Plain words. */
export const PARSE_FEEDBACK = {
  empty: 'No answer provided.',
  unfinished: 'Finish your answer first. A fraction needs a number on top and below the bar.',
  'zero-den': 'The number below the fraction bar cannot be 0.',
  invalid: 'Invalid number.',
};

/**
 * The first authored wrongValues entry the value falls within. tol: the entry's own,
 * else the item's tolerance, else 0. Returns its index, or -1.
 */
export function matchWrongValue(item, value) {
  const list = Array.isArray(item?.wrongValues) ? item.wrongValues : [];
  if (!list.length || typeof value !== 'number' || Number.isNaN(value)) return -1;
  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    if (!w || typeof w.value !== 'number') continue;
    const tol = typeof w.tol === 'number' ? w.tol : (typeof item.tolerance === 'number' ? item.tolerance : 0);
    if (Math.abs(value - w.value) <= tol + EPS) return i;
  }
  return -1;
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
/**
 * Escape HTML in authored feedback before it reaches markdown-renderer (which sanitizes
 * again). $...$, $$...$$ and \\(...\\) math (core/markdown/mathMask.js) is left alone, so KaTeX still sees a < b as written.
 */
export function escapeOutsideMath(text) {
  const s = String(text ?? '');
  const parts = s.split(/(\$\$[\s\S]+?\$\$|\\\([\s\S]+?\\\)|\$[^$\n]+?\$)/g);
  return parts.map((p, i) => (i % 2 ? p : p.replace(/[&<>]/g, (c) => ESC[c]))).join('');
}

const MAX_LEN = 12;
/**
 * The keypad's one state change: the value after pressing `key` on `value`.
 * Keys: '0'-'9', '.', '-', '/', 'back', 'clear'. A key that makes no sense here
 * (a second point, a point in a fraction, a bar with nothing above it) changes nothing.
 * '-' flips the sign of the whole answer.
 */
export function nextValue(value, key, form = 'fraction') {
  const v = String(value ?? '');
  const neg = v.startsWith('-');
  const body = neg ? v.slice(1) : v;
  const hasBar = body.includes('/');
  const part = hasBar ? body.slice(body.indexOf('/') + 1) : body;
  if (key === 'back') return v.slice(0, -1);
  if (key === 'clear') return '';
  if (key === '-') return neg ? body : `-${body}`;
  if (key === '/') {
    if (form !== 'fraction' || hasBar || !body || body.includes('.')) return v;
    return `${v}/`;
  }
  if (body.length >= MAX_LEN) return v;
  if (key === '.') {
    if (hasBar || part.includes('.')) return v;
    return `${v}${part ? '' : '0'}.`;
  }
  if (/^[0-9]$/.test(key)) {
    // no leading zeros in a whole part ("007"): a 0 alone is replaced
    if (part === '0') return `${v.slice(0, -1)}${key}`;
    return `${v}${key}`;
  }
  return v;
}

/** What a screen reader hears for the current entry: "minus 3 over 4". */
export function spokenValue(value) {
  const v = String(value ?? '');
  if (!v) return 'empty';
  const neg = v.startsWith('-');
  const body = neg ? v.slice(1) : v;
  const [top, bottom] = body.split('/');
  let out = body.includes('/') ? `${top || 'blank'} over ${bottom || 'blank'}` : body;
  if (neg) out = `minus ${out}`;
  return out;
}
