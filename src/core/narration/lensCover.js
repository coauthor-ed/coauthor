/**
 * Lens caption cover (owner r10, 2026-11-26).
 *
 * Some scenes open on a "Lens" card: an in-scene info card that states, in
 * short lines, what the picture distorts ("sieve, hot plate, wires: real
 * size"). The slide's own Lens line says the same in a full sentence, so in
 * Focus the caption beside the scene repeats the card. This module decides,
 * by content, when a caption step adds nothing the visible card does not
 * already say; the view then hides that caption (the step still counts, the
 * words stay for screen readers and under "Full text").
 *
 * Pure text in, verdict out: no DOM, no scene. The rule is conservative on
 * purpose (a wrongly hidden sentence is worse than a repeat):
 *
 *   - both texts are reduced to key terms: lower case, markup and the
 *     "The Lens says:" lead-in dropped, function words and the wording of
 *     depiction ("is drawn as", "shown", "here") dropped, a light stem so
 *     "wires" meets "wire" and "bigger" meets "big";
 *   - numbers are key terms that must match exactly ("thirty" = "30");
 *   - a caption that carries a reason, a contrast, a condition or a negation
 *     the card does not carry ("because", "but", "not", "only", "if"...) is
 *     never covered: that is meaning the card lacks;
 *   - covered = every key term of the caption stands in ONE row of the
 *     card (a row is its line and its sub-line). Terms gathered from
 *     different rows are no cover: "Oxygen is drawn red" is not said by a
 *     card with the rows "oxygen drawn blue" and "carbon dioxide drawn red".
 *     And the row must say the same thing, not merely hold the words: the
 *     caption uses at least 60 % of the key terms of the row's line or of
 *     its sub-line.
 *
 * A caption with fewer than two key terms is never judged covered.
 */

const LEAD_RE = /^\s*(?:>\s*)*(?:\*\*|__)?\s*the\s+lens\s+says\s*:?\s*(?:\*\*|__)?\s*:?\s*/i;

/** Words that carry no content of their own (both sides drop them). */
const STOP = new Set((
  'a an the this that these those it its they them their there here each every all both some any ' +
  'i you your we our us he she his her him ' +
  'is are was were be been being am do does did has have had ' +
  'of in on at to into onto from by for with as and or than then also too very much more most far just about ' +
  'what which who whom whose where how ' +
  'can will ones times x ' +
  // the wording of depiction: what the Lens line says a card row implies
  'draw draws drawn drew show shows shown showing see seen look looks picture pictured scene lens say says said here ' +
  // time going by ("thirty days pass in ten seconds" = "thirty days in ten seconds")
  'pass passes passed'
).split(/\s+/));

/** Words that add meaning a card of bare facts does not carry: a caption that has one the card lacks is kept. */
const MARKERS = new Set((
  'not no never none nothing neither nor cannot without ' +
  'because since so therefore hence why reason means mean ' +
  'but although though however yet except unless only still really actually instead while whereas ' +
  'if when until once after before ' +
  'must should would could may might'
).split(/\s+/));

const NUMBER_WORDS = new Map(Object.entries({
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  hundred: 100, thousand: 1000, million: 1e6, billion: 1e9, trillion: 1e12,
  half: 0.5, twice: 2, double: 2, thrice: 3, once: 1,
}));
// "once" reads as a time word far more often than as a count: it stays a marker, not a number.
NUMBER_WORDS.delete('once');

/** A light stem: enough for "wires"/"wire", "bigger"/"big", "boiled"/"boil". Applied to both sides, so only equality matters. */
export function lensStem(w) {
  let s = w;
  if (s.length > 4 && s.endsWith('ies')) s = `${s.slice(0, -3)}y`;
  else if (s.length > 4 && /(?:ss|sh|ch|x|z)es$/.test(s)) s = s.slice(0, -2);
  else if (s.length > 3 && s.endsWith('s') && !/(?:ss|us|is)$/.test(s)) s = s.slice(0, -1);
  const strip = (suf, min) => {
    if (!s.endsWith(suf) || s.length - suf.length < min) return false;
    let t = s.slice(0, -suf.length);
    // doubled consonant before the suffix: bigger -> big, stopped -> stop
    if (t.length > 2 && t[t.length - 1] === t[t.length - 2] && !/[aeiouls]/.test(t[t.length - 1])) t = t.slice(0, -1);
    s = t;
    return true;
  };
  if (!strip('est', 3) && !strip('ing', 3) && !strip('ed', 3) && !strip('er', 3)) strip('ly', 3);
  if (s.length > 3 && s.endsWith('e')) s = s.slice(0, -1);
  return s;
}

/** Markdown, HTML comments and the lead-in off; plain lower-case text. */
export function lensPlain(text) {
  return String(text ?? '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(LEAD_RE, '')
    .replace(/\$[^$]*\$/g, (m) => ` ${m.replace(/[\\{}$^_]/g, ' ')} `)
    .replace(/[*_`#>[\]]/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u00d7]/g, ' x ')
    .toLowerCase();
}

const MULTIPLIERS = new Set([100, 1000, 1e6, 1e9, 1e12]);

/**
 * The key terms of a text: { terms, nums, markers } (Sets).
 * terms: stemmed content words; nums: numbers as canonical strings, a run of
 * number words or digits read as one value ("a hundred million" = "100
 * million" = "100,000,000" = 100000000); markers: the meaning words present.
 */
export function lensKeyTerms(text) {
  const terms = new Set();
  const nums = new Set();
  const markers = new Set();
  const plain = lensPlain(text)
    .replace(/\d{1,3}(?:,\d{3})+/g, (m) => m.replace(/,/g, ''))
    .replace(/\b\d{1,3}(?: \d{3})+\b/g, (m) => m.replace(/ /g, ''));
  let run = null; // the number being read
  const flush = () => { if (run != null) { nums.add(String(run)); run = null; } };
  const num = (v) => {
    if (run != null && MULTIPLIERS.has(v) && run < v) run *= v;
    else { flush(); run = v; }
  };
  for (let raw of plain.match(/[a-z]+(?:'[a-z]+)?|\d+(?:\.\d+)?/g) || []) {
    if (/^\d/.test(raw)) { num(Number(raw)); continue; }
    if (raw.endsWith("n't")) { markers.add('not'); raw = raw.slice(0, -3); }
    raw = raw.replace(/'(?:s|re|ve|ll|d|m)$/, '').replace(/'/g, '');
    if (!raw) continue;
    if (NUMBER_WORDS.has(raw)) { num(NUMBER_WORDS.get(raw)); continue; }
    // "a hundred": the article does not end a number; any other word does
    if (raw === 'a' || raw === 'an' || raw === 'and') continue;
    flush();
    if (MARKERS.has(raw)) { markers.add(raw); continue; }
    if (STOP.has(raw) || raw.length < 2) continue;
    terms.add(lensStem(raw));
  }
  flush();
  return { terms, nums, markers };
}

/** The least share of a card line's key terms the caption must use for that row to count as saying the same. */
const ROW_USE = 0.6;

/**
 * Does the visible card already say what this caption says?
 * @param {string} caption    the caption step (markdown or plain)
 * @param {string|string[]} card  the card's rows, one string each (lensCardLines: a row's line and sub-line together)
 * @returns {{ covered: boolean, reason: string, missing: string[], terms: number }}
 *   reason: 'covered' | 'no-card' | 'thin' | 'marker' | 'number' | 'terms'
 *   missing: what the best-matching row lacks (key terms, numbers or meaning words)
 */
export function lensCoverage(caption, card) {
  const rows = (Array.isArray(card) ? card : [card]).filter((l) => typeof l === 'string' && l.trim());
  if (!rows.length) return { covered: false, reason: 'no-card', missing: [], terms: 0 };
  const cap = lensKeyTerms(caption);
  const n = cap.terms.size + cap.nums.size;
  if (cap.terms.size < 2) return { covered: false, reason: 'thin', missing: [], terms: n };
  let best = null;
  for (const row of rows) {
    const has = lensKeyTerms(row);
    const lost = {
      marker: [...cap.markers].filter((m) => !has.markers.has(m)),
      number: [...cap.nums].filter((x) => !has.nums.has(x)),
      terms: [...cap.terms].filter((t) => !has.terms.has(t)),
    };
    let count = lost.marker.length + lost.number.length + lost.terms.length;
    // ...and the row must be about the same thing: the caption uses most of one of its lines.
    // ("The jar is real-sized" is not said by "a real snail's budget is set by the jar's size".)
    if (!count && !row.split(/\s;\s/).some((line) => {
      const k = lensKeyTerms(line);
      const all = k.terms.size + k.nums.size;
      const used = [...k.terms].filter((t) => cap.terms.has(t)).length + [...k.nums].filter((x) => cap.nums.has(x)).length;
      return all > 0 && used / all >= ROW_USE;
    })) { count = 1; lost.terms = ['(the row says more)']; }
    if (!count) return { covered: true, reason: 'covered', missing: [], terms: n };
    if (!best || count < best.count) best = { count, lost };
  }
  const reason = best.lost.terms.length ? 'terms' : best.lost.number.length ? 'number' : 'marker';
  return { covered: false, reason, missing: [...best.lost.terms, ...best.lost.number, ...best.lost.marker], terms: n };
}

/** Shorthand: true when the card covers the caption. */
export const lensCovers = (caption, card) => lensCoverage(caption, card).covered;

/**
 * A card as rows, one string each: strings as they are, or rows of
 * { text, sub } (a scene's lensRows()) with the sub-line joined to its line.
 */
export function lensCardLines(rows) {
  const out = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    if (typeof r === 'string') { if (r.trim()) out.push(r.trim()); continue; }
    const line = [r?.text, r?.sub].filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()).join(' ; ');
    if (line) out.push(line);
  }
  return out;
}

const SENT_END = /[.!?]["')\u2019\u201d*_]*\s*$/;

/** The sentences of a caption text (plain or markdown), each judged on its own. */
export function lensSentences(text) {
  return String(text ?? '').replace(/<!--[\s\S]*?-->/g, ' ')
    .split(/(?<=[.!?]["')\u2019\u201d*_]*)\s+(?=\S)/)
    .map((x) => x.trim()).filter(Boolean);
}

/** Every sentence of the text is covered by the card (a part-covered step is kept whole). */
export function lensCoversAll(text, card) {
  const ss = lensSentences(text);
  return ss.length > 0 && ss.every((x) => lensCoverage(x, card).covered);
}

/**
 * A beat's Focus steps with the Lens card in view. Steps are judged a whole
 * sentence at a time (a sentence the phone shows as two phrases hides both or
 * neither: what stays must read on its own), and neighbouring covered steps
 * merge into one, so Next never lands on a second step where nothing shows.
 * @param {Array<{ md: string, first: number, last: number, kind?: string }>} parts  focusParts() steps
 * @param {string[]} card  the card's rows (lensCardLines)
 * @returns {Array} the steps, covered ones merged and flagged { covered: true }
 */
export function lensMergeParts(parts, card) {
  const list = Array.isArray(parts) ? parts : [];
  if (!list.length || !card?.length) return list;
  const flags = new Array(list.length).fill(false);
  let a = 0;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    const say = p.kind === 'say' || p.item;
    const end = say || i === list.length - 1 || SENT_END.test(String(p.md ?? '')) || list[i + 1].kind === 'say' || list[i + 1].item;
    if (!end) continue;
    // parts a..i are one sentence (a speech bubble or a list item is never the card's words)
    if (!say && lensCoverage(list.slice(a, i + 1).map((x) => x.md).join(' '), card).covered) for (let k = a; k <= i; k++) flags[k] = true;
    a = i + 1;
  }
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const prev = out[out.length - 1];
    if (flags[i] && prev?.covered) { prev.md = `${prev.md}\n${list[i].md}`; prev.last = list[i].last; }
    else out.push(flags[i] ? { ...list[i], covered: true } : list[i]);
  }
  return out;
}
