/**
 * Narration model: the pure half of narrated lessons (PLAN.md W1, phase N1).
 *
 * A lesson may carry `narrationRef`, a bundle-relative path to a
 * `coauthor-narration@1` sidecar written by tools/narration/build-narration.py.
 * Each sidecar segment is one beat of the lesson, addressed by
 * `{ block: <block id>, step: <STEP id or b<N>> }`, with its audio, duration,
 * the speakable `text`, and word timings `[startMs, endMs, charOffset]`
 * (charOffset indexes `text`).
 *
 * Everything here is pure and DOM-free so test/unit can run it under plain
 * node: segment lookup, the word under the playhead, caption phrases, the
 * timed-read fallback for beats with no audio, the lesson timeline the
 * scrubber draws, the stale-audio diff (shared with
 * tools/narration/check-narration.mjs) and a light sidecar shape check
 * (shared with tools/validation/lesson.js).
 */

import { maskMath } from '../markdown/mathMask.js';

export const NARRATION_FORMAT = 'coauthor-narration@1';

/** Words per second a beat with no audio is "read" at (timed fallback). */
export const TIMED_WORDS_PER_SEC = 3;
/** A timed beat never flashes past: a one-word beat still holds this long. */
export const TIMED_MIN_MS = 1500;

/** The derived step name a beat without an authored STEP id has: b1, b2 ... */
export const derivedStep = (stepIndex) => `b${(stepIndex | 0) + 1}`;

/**
 * Indexes a sidecar's segments for lookup. Never throws on a malformed
 * sidecar: anything unusable is simply not indexed.
 * @returns {{ byKey: Map<string, object>, byBlock: Map<string, object[]>, segments: object[] }}
 */
export function indexSegments(sidecar) {
  const segments = Array.isArray(sidecar?.segments) ? sidecar.segments.filter((s) => s && s.block) : [];
  const byKey = new Map();
  const byBlock = new Map();
  for (const s of segments) {
    byKey.set(`${s.block}#${s.step}`, s);
    if (!byBlock.has(s.block)) byBlock.set(s.block, []);
    byBlock.get(s.block).push(s);
  }
  return { byKey, byBlock, segments };
}

/**
 * The segment for one beat of the lesson, or null (the beat then falls back
 * to a timed read). Tried in order:
 *  1. `{block, step: stepId}` where stepId is the beat's authored STEP id;
 *  2. `{block, step: b<N>}` the derived name of beat N (stepIndex N-1);
 *  3. a segment of that block whose 1-based `beat` equals stepIndex + 1;
 *  4. a question's single `prompt` segment, on its first beat.
 * @param {ReturnType<typeof indexSegments>} index
 * @param {{block: string, stepId?: string|null, stepIndex?: number}} at
 */
export function findSegment(index, { block, stepId = null, stepIndex = 0 } = {}) {
  if (!index || !block) return null;
  const i = Number.isInteger(stepIndex) && stepIndex >= 0 ? stepIndex : 0;
  if (stepId) {
    const s = index.byKey.get(`${block}#${stepId}`);
    if (s) return s;
  }
  const d = index.byKey.get(`${block}#${derivedStep(i)}`);
  if (d) return d;
  const list = index.byBlock.get(block) || [];
  const byBeat = list.find((s) => s.step !== 'prompt' && Number(s.beat) === i + 1);
  if (byBeat) return byBeat;
  if (i === 0) return list.find((s) => s.step === 'prompt') || null;
  return null;
}

/**
 * Voices (Q-43). A sidecar may offer several narrator voices, built at
 * authoring time: top-level `voices: [{ id, label, name, rate, pitch }]`,
 * the first being the default. A segment's own top-level `audio`,
 * `durationMs`, `words`, `cues` (and `voice`, `rate`, `pitch`, `ttsHash`)
 * are the DEFAULT voice's, exactly as in a one-voice sidecar, so an older
 * engine keeps playing it; every other voice sits in `seg.voices[id]` with
 * the same fields plus its own `textHash`. Text, await, hint and free are
 * shared. A sidecar with no `voices` list has one voice and no picker.
 * @returns {Array<{id: string, label: string, name: string}>}
 */
export function sidecarVoices(sidecar) {
  const list = Array.isArray(sidecar?.voices) ? sidecar.voices : [];
  const seen = new Set();
  const out = [];
  for (const v of list) {
    if (!v || typeof v.id !== 'string' || !v.id || seen.has(v.id)) continue;
    seen.add(v.id);
    out.push({ id: v.id, label: typeof v.label === 'string' && v.label.trim() ? v.label.trim() : v.id, name: typeof v.name === 'string' ? v.name : '' });
  }
  return out;
}

/** The voice to use: `wanted` when the sidecar offers it, else its first (default), else null (one voice). */
export function pickVoice(sidecar, wanted) {
  const vs = sidecarVoices(sidecar);
  if (!vs.length) return null;
  return vs.some((v) => v.id === wanted) ? wanted : vs[0].id;
}

const VOICE_FIELDS = ['audio', 'durationMs', 'words', 'cues', 'voice', 'rate', 'pitch', 'ttsHash'];
const voiceCache = new WeakMap();

/**
 * One segment as voice `voiceId` speaks it: the default segment with that
 * voice's fields laid over (same object each call, so identity checks hold),
 * carrying `voiceId` and `defaultSeg`. The segment itself when the voice is
 * the default, unknown, has no audio for this beat, or is stale (its
 * `textHash` differs from the segment's): the default voice then reads it.
 */
export function segmentForVoice(seg, voiceId) {
  if (!seg || !voiceId) return seg;
  const alt = seg.voices?.[voiceId];
  if (!alt || typeof alt.audio !== 'string' || !alt.audio) return seg;
  if (alt.textHash && seg.textHash && alt.textHash !== seg.textHash) return seg;
  let m = voiceCache.get(seg);
  if (!m) { m = new Map(); voiceCache.set(seg, m); }
  let out = m.get(voiceId);
  if (!out) {
    out = { ...seg, voiceId, defaultSeg: seg };
    delete out.voices;
    for (const k of VOICE_FIELDS) if (alt[k] !== undefined) out[k] = alt[k];
    m.set(voiceId, out);
  }
  return out;
}

/**
 * The same spoken position in another voice's audio of one beat. The word
 * under `ms` in `from` is found by its char offset in `to` (both index the
 * same text, so this holds even if the two word lists differ in length).
 * `wordStart`: the start of that word in `to` (where a switched voice
 * resumes, so no word is cut); else the same fraction into it (a smooth
 * clock, e.g. scene time). Falls back to the duration ratio.
 */
export function mapVoiceMs(from, to, ms, { wordStart = false } = {}) {
  const fw = from?.words || [];
  const tw = to?.words || [];
  const t = Math.max(0, Number(ms) || 0);
  const ratio = () => {
    const a = Number(from?.durationMs) || 0;
    const b = Number(to?.durationMs) || 0;
    return a > 0 && b > 0 ? Math.round(Math.min(b, t * (b / a))) : t;
  };
  if (!fw.length || !tw.length) return ratio();
  const i = wordIndexAt(fw, t);
  if (i < 0) return wordStart ? 0 : Math.round(Math.min(tw[0][0], t * (tw[0][0] / Math.max(1, fw[0][0]))));
  const ch = fw[i][2];
  let k = 0;
  for (let j = 0; j < tw.length; j++) { if (tw[j][2] <= ch) k = j; else break; }
  if (wordStart) return tw[k][0];
  const fEnd = i + 1 < fw.length ? fw[i + 1][0] : Math.max(fw[i][1], Number(from?.durationMs) || fw[i][1]);
  const tEnd = k + 1 < tw.length ? tw[k + 1][0] : Math.max(tw[k][1], Number(to?.durationMs) || tw[k][1]);
  const frac = Math.max(0, Math.min(1, (t - fw[i][0]) / Math.max(1, fEnd - fw[i][0])));
  return Math.round(tw[k][0] + frac * (tEnd - tw[k][0]));
}

/**
 * Index of the word being spoken at `ms` (media time): the last word whose
 * start is <= ms. -1 before the first word. Binary search, words sorted by start.
 * @param {Array<[number, number, number]>} words
 */
export function wordIndexAt(words, ms) {
  if (!Array.isArray(words) || !words.length || !(ms >= words[0][0])) return -1;
  let lo = 0;
  let hi = words.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (words[mid][0] <= ms) lo = mid; else hi = mid - 1;
  }
  return lo;
}

/**
 * The text span of each word: [charStart, charEnd) into `text`. A word ends
 * where the next starts (trailing space and punctuation trimmed off the word,
 * punctuation kept: "claim." reads as one word on screen).
 */
export function wordSpans(text, words) {
  const t = String(text ?? '');
  const out = [];
  for (let i = 0; i < (words?.length || 0); i++) {
    const start = Math.max(0, Math.min(t.length, words[i][2] | 0));
    let end = i + 1 < words.length ? Math.max(start, Math.min(t.length, words[i + 1][2] | 0)) : t.length;
    while (end > start && /\s/.test(t[end - 1])) end--;
    out.push([start, end]);
  }
  return out;
}

/**
 * Caption phrases as word ranges [first, last] (inclusive). The sidecar's own
 * `lines` win when present; otherwise phrases break after a sentence end, or
 * after a comma/semicolon once a phrase is long enough, and never run past
 * `maxWords` / `maxChars`.
 */
export function captionPhrases(seg, { maxWords = 14, maxChars = 96 } = {}) {
  const words = seg?.words || [];
  if (Array.isArray(seg?.lines) && seg.lines.length) {
    return seg.lines
      .filter((r) => Array.isArray(r) && r.length >= 2)
      .map(([a, b]) => [Math.max(0, a | 0), Math.min(words.length - 1, b | 0)])
      .filter(([a, b]) => b >= a);
  }
  const spans = wordSpans(seg?.text, words);
  const text = String(seg?.text ?? '');
  const out = [];
  let first = 0;
  for (let i = 0; i < spans.length; i++) {
    const w = text.slice(spans[i][0], spans[i][1]);
    const n = i - first + 1;
    const chars = spans[i][1] - spans[first][0];
    const nextChars = i + 1 < spans.length ? spans[i + 1][1] - spans[first][0] : 0;
    const sentence = /[.!?]["')”]?$/.test(w);
    const pause = /[,;:]$/.test(w) && n >= 6;
    if (sentence || pause || n >= maxWords || nextChars > maxChars || i === spans.length - 1) {
      out.push([first, i]);
      first = i + 1;
    } else if (chars > maxChars) {
      out.push([first, i]);
      first = i + 1;
    }
  }
  return out;
}

/**
 * Steps for silent Focus (pilot 2026-11-26): whole sentences, not karaoke
 * phrases. A beat of shortBeat words or fewer is one step. A sentence longer
 * than longSentence words splits only at clause marks (, ; : or a dash),
 * packing clauses up to that length. A step of tail words or fewer joins the
 * step before it (the next one, if it is first). Returns [first, last] word
 * index pairs.
 */
export function focusSentences(seg, { shortBeat = 30, longSentence = 25, tail = 3 } = {}) {
  const words = seg?.words || [];
  const n = words.length;
  if (!n) return [];
  // List items (owner r7, from focusSegment's rich words): each item steps
  // on its own, a long one by its sentences; never two items in one step.
  const rich = Array.isArray(seg?.rich) && seg.rich.length === n ? seg.rich : null;
  const grp = (i) => (rich?.[i]?.li ?? -1);
  const lists = !!rich?.some((w) => w.li != null);
  const cutAt = (i) => lists && i + 1 < n && (grp(i + 1) !== grp(i) || !!rich[i + 1].item);
  if (n <= shortBeat && !lists) return [[0, n - 1]];
  const spans = wordSpans(seg?.text, words);
  const text = String(seg?.text ?? '');
  const tok = (i) => (spans[i] ? text.slice(spans[i][0], spans[i][1]) : String(words[i]?.[2] ?? ''));
  const ends = (i) => /[.!?]["'’”)]*$/.test(tok(i));
  const dash = (i) => /^[-–—]+$/.test(tok(i + 1) || '') || /[–—]$/.test(tok(i));
  const clause = (i) => /[,;:]["'’”)]*$/.test(tok(i)) || dash(i);
  const out = [];
  let first = 0;
  for (let i = 0; i < n; i++) {
    if (!ends(i) && i !== n - 1 && !cutAt(i)) continue;
    // one sentence: words first..i
    if (i - first + 1 <= longSentence) out.push([first, i]);
    else {
      let a = first;
      let cut = -1; // the last clause mark inside the chunk so far
      for (let k = first; k <= i; k++) {
        if (k - a + 1 > longSentence && cut >= a) { out.push([a, cut]); a = cut + 1; cut = -1; }
        if (k < i && clause(k)) cut = k;
      }
      out.push([a, i]);
    }
    first = i + 1;
  }
  // A beat of lists: a step per item (and per prose run), cut by sentences only past shortBeat.
  if (lists) {
    const runs = [];
    for (const r of out) {
      const prev = runs[runs.length - 1];
      if (prev && !cutAt(prev[prev.length - 1][1])) prev.push(r); else runs.push([r]);
    }
    const steps = [];
    for (const run of runs) {
      const a = run[0][0];
      const b = run[run.length - 1][1];
      if (b - a + 1 <= shortBeat) steps.push([a, b]); else steps.push(...run);
    }
    // a short step joins its own item's (or prose run's) neighbour only
    for (let k = 1; k < steps.length;) {
      if (steps[k][1] - steps[k][0] + 1 <= tail && !cutAt(steps[k - 1][1])) { steps[k - 1][1] = steps[k][1]; steps.splice(k, 1); } else k++;
    }
    return steps;
  }
  // short steps join a neighbour
  for (let k = 0; k < out.length && out.length > 1;) {
    if (out[k][1] - out[k][0] + 1 > tail) { k++; continue; }
    if (k > 0) { out[k - 1][1] = out[k][1]; out.splice(k, 1); }
    else { out[1][0] = out[0][0]; out.splice(0, 1); }
  }
  return out;
}

const PART_SAY_RE = /^\s*<!--\s*SAY\s+([A-Za-z][A-Za-z0-9_-]*)(?:\s+([A-Za-z][A-Za-z0-9_-]*))?(?:\s+([Ss][Hh][Oo][Uu][Tt]))?\s*-->[ \t]*(?:\r?\n)?/;
const focusWordCount = (md) => focusParse(md).words.length;

/**
 * A beat's Focus steps as pieces of its own markdown (pilot 2026-11-26), for a
 * view that shows each step as it is written (the comic Lens): one paragraph
 * per step, a `<!-- SAY who [mood] [shout] -->` paragraph as that speaker's
 * line; a paragraph longer than shortBeat words packs its sentences up to
 * longSentence words a step; a step of tail words or fewer joins the one
 * before (never across a speaker). Each part: { kind: 'cap'|'say', who, mood,
 * shout, md, first, last } (word indices as focusSegment counts them).
 * Null when the pieces do not add up to the beat's words.
 */
// Phrase steps (owner r5, comic look on a phone): where a phrase may end, and
// what it may never cut through.
const PHRASE_CONJ = new Set(['and', 'but', 'so', 'because', 'which', 'that', 'where', 'when', 'until', 'while', 'then']);
const PHRASE_KEEP_RE = /\$\$[\s\S]*?\$\$|\$[^$\n]+\$|`[^`\n]*`|\*\*[\s\S]*?\*\*|__[\s\S]*?__|(?<![\p{L}\p{N}*])\*[^*\s][^*\n]*?\*|(?<![\p{L}\p{N}_])_[^_\s][^_\n]*?_(?![\p{L}\p{N}])|\[\[[^\]\n]*\]\]|!?\[[^\]\n]*\]\([^)\n]*\)|<!--[\s\S]*?-->|<([a-zA-Z][\w-]*)\b[^>]*>[\s\S]*?<\/\1>|<[^>\n]+>|\d+(?:[.,]\d+)*[ \t]+[^\s,;:!?]+/gu;
const phraseBare = (t) => t.replace(/^[*_("'\u2018\u201c[]+/, '').replace(/[*_)\]"'\u2019\u201d]+$/, '');

/**
 * One paragraph of markdown cut into phrase steps (owner r5): sentence ends
 * first; a sentence over `max` words then splits at its clause marks (, ; :
 * or a dash), and a clause still over `conjOver` words before a joining word
 * (and, but, because, which, ...), always as near the middle as it can with
 * at least 6 words each side (`minSide`, 4, past conjOver), so a cut never
 * strands a word. Bold,
 * italic, math, code, links, cue marks, the `keep` terms (multi-word glossary
 * forms) and a number with its next word are never cut. A step of `tail`
 * words or fewer joins the one before (the first joins the next). Returns
 * the pieces as slices of `md`.
 */
export function phrasePieces(md, { max = 14, conjOver = 16, minSide = 4, tail = 3, keep = [] } = {}) {
  // A bold run of several sentences: one bold run per sentence, so it can step.
  const src = String(md ?? '').replace(/\*\*([^*\n]+?)\*\*/g, (_, t) => `**${t.replace(/([.!?]["'\u2019\u201d)]*)[ \t]+(?=\S)/g, '$1** **')}**`);
  const prot = new Uint8Array(src.length);
  const mark = (re) => { for (const m of src.matchAll(re)) prot.fill(1, m.index, m.index + m[0].length); };
  mark(PHRASE_KEEP_RE);
  const forms = keep.filter((f) => typeof f === 'string' && /\s/.test(f.trim()));
  if (forms.length) mark(new RegExp(forms.map((f) => f.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).join('|'), 'giu'));
  // units: whitespace-separated runs, a protected stretch kept whole
  const units = [];
  let st = -1;
  for (let i = 0; i <= src.length; i++) {
    const sp = i === src.length || (/\s/.test(src[i]) && !prot[i]);
    if (sp) { if (st >= 0) { units.push({ a: st, b: i }); st = -1; } }
    else if (st < 0) st = i;
  }
  if (!units.length) return [src];
  for (const u of units) {
    u.t = src.slice(u.a, u.b);
    u.n = focusWordCount(u.t);
    const bare = phraseBare(u.t);
    u.end = /[.!?]$/.test(bare) && u.n > 0;
    u.dash = /^[-\u2013\u2014]+$/.test(bare);
    u.clause = /[,;:\u2013\u2014]$/.test(bare);
    u.conj = PHRASE_CONJ.has(bare.toLowerCase());
  }
  const words = (a, b) => { let n = 0; for (let k = a; k <= b; k++) n += units[k].n; return n; };
  const split = (a, b) => {
    const W = words(a, b);
    if (W <= max) return [[a, b]];
    const pick = (ok, side) => {
      let best = -1, score = Infinity, left = 0;
      for (let c = a; c < b; c++) {
        left += units[c].n;
        if (!ok(c) || left < side || W - left < side) continue;
        const d = Math.abs(left - W / 2);
        if (d < score) { score = d; best = c; }
      }
      return best;
    };
    // a clause mark with a fair phrase each side; past conjOver words, a
    // joining word, then the same two with shorter sides
    const clause = (k) => units[k].clause || units[k + 1].dash;
    const conj = (k) => units[k + 1].conj && !units[k].dash;
    const fair = Math.max(minSide, 6);
    let c = pick(clause, fair);
    if (c < 0 && W > conjOver) c = pick(conj, fair);
    if (c < 0 && W > conjOver) c = pick(clause, minSide);
    if (c < 0 && W > conjOver) c = pick(conj, minSide);
    return c < 0 ? [[a, b]] : [...split(a, c), ...split(c + 1, b)];
  };
  const out = [];
  let first = 0;
  for (let i = 0; i < units.length; i++) {
    if (!units[i].end && i !== units.length - 1) continue;
    out.push(...split(first, i));
    first = i + 1;
  }
  for (let k = 0; k < out.length && out.length > 1;) {
    if (words(out[k][0], out[k][1]) > tail) { k++; continue; }
    if (k > 0) { out[k - 1][1] = out[k][1]; out.splice(k, 1); }
    else { out[1][0] = out[0][0]; out.splice(0, 1); }
  }
  // first piece keeps any lead-in, last keeps the trailing text
  return out.map(([a, b], k) => src.slice(k ? units[a].a : 0, k === out.length - 1 ? src.length : units[b].b));
}

export function focusParts(md, { shortBeat = 30, longSentence = 25, tail = 3, phrases = null } = {}) {
  const src = String(md ?? '');
  const total = focusWordCount(src);
  if (!total) return null;
  const parts = [];
  let pending = '';
  let wi = 0;
  const push = (kind, m, body, item = false) => {
    const n = focusWordCount(body);
    if (!n) { pending += `${body}\n\n`; return; }
    parts.push({ kind, who: m?.[1] ?? null, mood: m?.[2] ? m[2].toLowerCase() : null, shout: !!m?.[3], md: pending + body, first: wi, last: wi + n - 1, ...(item ? { item: true } : {}) });
    pending = '';
    wi += n;
  };
  // Prose by sentences (a long paragraph packs them; math or code stays whole).
  const sentences = (body) => {
    if (focusWordCount(body) <= shortBeat || /\$|`/.test(body)) return [body];
    const out = [];
    let chunk = '';
    for (const sent of body.split(/(?<=[.!?]["'’”)*_]*)\s+(?=\S)/)) {
      const next = chunk ? `${chunk} ${sent}` : sent;
      if (chunk && focusWordCount(next) > longSentence) { out.push(chunk); chunk = sent; }
      else chunk = next;
    }
    if (chunk) out.push(chunk);
    return out;
  };
  const pieces = (t) => (phrases ? phrasePieces(t, phrases) : sentences(t));
  // A beat that opens with a SAY is that speaker's line throughout (as the
  // comic draws it), until another SAY.
  let say = null;
  let firstPara = true;
  for (const para of src.split(/\r?\n[ \t]*\r?\n/)) {
    const m0 = PART_SAY_RE.exec(para);
    if (m0 && (firstPara || say)) say = m0;
    const m = m0 || say;
    if (para.trim()) firstPara = false;
    const body = m0 ? para.slice(m0[0].length) : para;
    const kind = m ? 'say' : 'cap';
    const quote = /^[ \t]*>/.test(body) && body.split('\n').every((l) => /^[ \t]*>/.test(l) || !l.trim());
    const plain = quote ? body.replace(/^[ \t]*>[ \t]?/gm, '') : body;
    const q = (t) => (quote ? t.split('\n').map((l) => `> ${l}`).join('\n') : t);
    // A table steps whole: its rows mean nothing apart from the grid.
    if (/^[ \t]*\|/m.test(plain) || (/\|/.test(plain) && /^[ \t]*:?-{3,}/m.test(plain))) { push(kind, m, body); continue; }
    // Lists and headings (owner r7): the lead-in line is a step, each list
    // item its own step (a long one cut as prose is), shown with its marker;
    // a heading reads as a bold step of its own.
    if (/^[ \t]*(?:[-*+]|\d{1,3}[.)]|#{1,6})[ \t]/m.test(plain)) {
      for (const u of focusUnits(plain)) {
        if (u.head) { push(kind, m, q(`**${u.text}**`)); continue; }
        for (const piece of pieces(u.text)) push(kind, m, q(u.marker ? `${u.marker} ${piece.trim()}` : piece), !!u.marker);
      }
      continue;
    }
    if (phrases && !/\|/.test(plain)) {
      for (const piece of phrasePieces(plain, phrases)) push(kind, m, quote ? `> ${piece.trim()}` : piece);
      continue;
    }
    if (/\|/.test(body)) { push(kind, m, body); continue; }
    for (const piece of sentences(body)) push(kind, m, piece);
  }
  if (pending && parts.length) parts[parts.length - 1].md += `\n\n${pending.trim()}`;
  // short steps join the step before, same speaker only, never a list item's
  for (let k = 1; k < parts.length;) {
    const a = parts[k - 1];
    const b = parts[k];
    if (b.last - b.first + 1 <= tail && a.kind === b.kind && a.who === b.who && !a.item && !b.item) {
      a.md = `${a.md}${b.kind === 'cap' && !/\n$/.test(a.md) ? ' ' : '\n\n'}${b.md}`;
      a.last = b.last;
      parts.splice(k, 1);
    } else k++;
  }
  return wi === total ? parts : null;
}

/**
 * One paragraph's lines as Focus units (owner r7): a heading, a list item
 * (marker kept: "-" or "3." as written, so a lone item still reads as a list
 * point or keeps its number) or the prose around them. An indented or lazy
 * line continues the item above it.
 */
function focusUnits(text) {
  const out = [];
  let cur = null;
  for (const line of String(text).split('\n')) {
    const h = /^[ \t]{0,3}#{1,6}[ \t]+(.*)$/.exec(line);
    const li = /^([ \t]*)([-*+]|\d{1,3}[.)])[ \t]+(.*)$/.exec(line);
    if (h) { cur = null; out.push({ head: true, text: h[1].replace(/[ \t]+#+[ \t]*$/, '').trim() }); continue; }
    if (li) { cur = { marker: /\d/.test(li[2]) ? li[2] : '-', text: li[3] }; out.push(cur); continue; }
    if (!line.trim()) continue;
    if (cur?.marker) { cur.text += `\n${line.trim()}`; continue; }
    if (cur) { cur.text += `\n${line}`; continue; }
    cur = { marker: null, text: line };
    out.push(cur);
  }
  return out.filter((u) => u.text.trim());
}

/** Which phrase holds word `wi` (the first one before any word is spoken). */
export function phraseAt(phrases, wi) {
  if (!phrases?.length) return -1;
  if (wi < 0) return 0;
  const k = phrases.findIndex(([a, b]) => wi >= a && wi <= b);
  return k === -1 ? phrases.length - 1 : k;
}

/** A word reduced to what speech and print share: lower case, letters and digits only. */
export function normWord(w) {
  return String(w ?? '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');
}

/** The spoken words of a segment as strings (one per `words` entry). */
export function segmentWordTexts(seg) {
  const text = String(seg?.text ?? '');
  return wordSpans(text, seg?.words || []).map(([a, b]) => text.slice(a, b));
}

/**
 * Lines spoken words up with the words printed on the page, for an in-place
 * highlight on a text slide. The spoken text is derived from the markdown
 * (math read out, images dropped, [[say:]] overrides), so the two lists do
 * not match one to one: each spoken word looks a few printed words ahead for
 * its match and is -1 when it has none (a spoken "over" for a printed
 * fraction, say). Returns, per spoken word, the printed word's index or -1.
 * @param {string[]} spoken
 * @param {string[]} printed
 */
export function alignWords(spoken, printed, lookahead = 8) {
  const p = (printed || []).map(normWord);
  const out = [];
  let j = 0;
  for (const w of spoken || []) {
    const n = normWord(w);
    let hit = -1;
    if (n) {
      for (let k = j; k < Math.min(p.length, j + lookahead); k++) {
        if (p[k] === n) { hit = k; break; }
      }
    }
    out.push(hit);
    if (hit >= 0) j = hit + 1;
  }
  return out;
}

/** The printed word to light for spoken word `wi`: its own match, else the last matched before it. */
export function alignedIndexAt(map, wi) {
  for (let i = Math.min(wi, (map?.length || 0) - 1); i >= 0; i--) if (map[i] >= 0) return map[i];
  return -1;
}

/**
 * Whether a segment reads the slide's own printed words, so they can be lit
 * in place (a text slide). A teacher-script segment (sidecar `source:
 * "script"`) says something else and gets a caption instead: lighting the
 * prose would hit stray words. `source: "slide"` and the timed fallback read
 * the slide. An older sidecar with no `source`: true when most spoken words
 * line up with the printed ones (alignWords), at least `min` of them.
 * @param {object} seg
 * @param {string[]} printed the printed words of the current beat
 */
export function readsSlideText(seg, printed, min = 0.7) {
  if (!seg) return false;
  if (seg.source === 'script') return false;
  if (seg.source || seg.timed) return true;
  const spoken = (seg.words?.length ? segmentWordTexts(seg) : String(seg.text ?? '').split(/\s+/)).filter((w) => normWord(w));
  if (!spoken.length) return true;
  const hits = alignWords(spoken, printed).filter((i) => i >= 0).length;
  return hits / spoken.length >= min;
}

/** Plain words of a beat's text, for the timed fallback. */
export function countWords(text) {
  return String(text ?? '').split(/\s+/).filter(Boolean).length;
}

/** How long a beat with no audio is read for, at `rate` (1 = normal). */
export function timedReadMs(text, rate = 1) {
  const words = countWords(text);
  const r = rate > 0 ? rate : 1;
  return Math.max(TIMED_MIN_MS, Math.round((words / TIMED_WORDS_PER_SEC) * 1000 / r));
}

/**
 * A stand-in segment for a beat with no audio: its words spread evenly over
 * the timed read, so captions still step word by word. Times are at rate 1
 * (media time), like a real segment's; the pacer scales its clock by rate.
 */
export function timedSegment(text, { block = null, step = null } = {}) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  const words = [];
  const re = /\S+/g;
  let m;
  const n = countWords(t);
  const dur = timedReadMs(t, 1);
  const per = n ? dur / n : dur;
  let i = 0;
  while ((m = re.exec(t))) {
    words.push([Math.round(i * per), Math.round((i + 1) * per), m.index]);
    i++;
  }
  return { block, step, text: t, words, cues: [], durationMs: dur, timed: true };
}

// ── Focus mode (Q-105): any lesson, read one phrase at a time, no audio ──

/** Focus mode's reading pace (words per second at rate 1; owner D39: about 2-2.5). */
export const FOCUS_WORDS_PER_SEC = 2.25;
/** Focus pace steps: 1.8, 2.25 and 2.8 words a second. */
export const FOCUS_RATES = [0.8, 1, 1.25];

/**
 * The beat's markdown as caption words (Q-105). Each word is a list of
 * parts: text (bold, italic or code, carried across words as markdown
 * does) or a whole math expression, which is never split and never shown
 * as TeX. Images, link targets, HTML, comments, list and quote markers,
 * table rules and cue marks are dropped. `plain` is the word as text (math
 * as its bare letters), for phrase breaks and lengths.
 * @returns {Array<{plain: string, parts: Array<{t: 'x'|'m', v: string, b?: boolean, i?: boolean, c?: boolean}>}>}
 */
export function focusWords(md) {
  return focusParse(md).words;
}

/**
 * A markdown CUE anchor in a beat's prose (Q-105 phase 2): `<!-- CUE:<id> -->`
 * just before the word that names a part (`focus.<ids>`, `show.<ids>`,
 * `focus.none|rest|all`, or a scene's own cue id). Same id charset as a
 * script's cue mark, so `focus.a+c` works. Focus reads these as timed cues;
 * text mode is unchanged (cueMarkers.js renders only plain ids as anchors).
 */
const FOCUS_CUE_RE = /<!--\s*CUE:([A-Za-z0-9_.+-]+)\s*-->/g;
const CUE_MARK_RE = /^\uE000(\d+)\uE001/;

/**
 * focusWords plus the beat's CUE anchors: `marks` = [{id, at}], `at` the
 * index of the first word after the anchor (words.length: after the last).
 * An anchor splits words like any comment did, so `words` is unchanged.
 */
function focusParse(md) {
  const cueIds = [];
  const marks0 = [];
  let src = String(md ?? '')
    .replace(FOCUS_CUE_RE, (_, id) => ` \uE000${cueIds.push(id) - 1}\uE001 `)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\n[ \t]*\n/g, '\n\uE004\n');
  const masked = maskMath(src, { inline: true });
  const math = masked.blocks;
  src = masked.text
    .replace(/\[\[[^\]\n]*\]\]/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<\/?[a-zA-Z][^>]*>/g, ' ')
    .replace(/^[ \t]*```[^\n]*$/gm, ' ')
    .replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*>[ \t]?/gm, '')
    .replace(/^[ \t]*([-*+]|\d{1,3}[.)])[ \t]+/gm, (_, mk) => ` \uE002${marks0.push(/\d/.test(mk) ? mk : '\u2022') - 1}\uE003 `)
    .replace(/^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(?:\|[ \t]*:?-{3,}:?[ \t]*)*\|?[ \t]*$/gm, ' ')
    .replace(/^[ \t]*(?:-{3,}|\*{3,}|_{3,})[ \t]*$/gm, ' ')
    .replace(/\|/g, ' ')
    .replace(/\\([\\`*_{}[\]()#+\-.!$])/g, '$1');
  const out = [];
  const marks = [];
  const st = { b: false, i: false, c: false };
  const alnum = (ch) => !!ch && /[\p{L}\p{N}]/u.test(ch);
  // List items (owner r7): the item's marker on its first word (`item`), its
  // number on every word of it (`li`), so Focus can step item by item.
  let li = -1;
  let nItems = 0;
  let mk = null;
  for (const tok of src.split(/\s+/)) {
    if (!tok) continue;
    if (tok === '\uE004') { li = -1; mk = null; continue; }
    const im = /^\uE002(\d+)\uE003$/.exec(tok);
    if (im) { li = nItems++; mk = marks0[Number(im[1])]; continue; }
    const parts = [];
    let buf = '';
    const flush = () => { if (buf) { parts.push({ t: 'x', v: buf, b: st.b, i: st.i, c: st.c }); buf = ''; } };
    for (let k = 0; k < tok.length; k++) {
      const ch = tok[k];
      if (ch === '\uE000') {
        const cm = CUE_MARK_RE.exec(tok.slice(k));
        if (cm) {
          // a mark is its own token (a comment splits words, as before): it
          // names the next word
          marks.push({ id: cueIds[Number(cm[1])], at: out.length });
          k += cm[0].length - 1;
          continue;
        }
      }
      const m = /^%%%MATH(\d+)%%%/.exec(tok.slice(k));
      if (m) {
        flush();
        parts.push({ t: 'm', v: String(math[Number(m[1])]?.latex ?? '').trim() });
        k += m[0].length - 1;
        continue;
      }
      if (ch === '`') { flush(); st.c = !st.c; continue; }
      if (st.c) { buf += ch; continue; }
      if ((ch === '*' || ch === '_') && tok[k + 1] === ch) {
        if (ch === '_' && alnum(tok[k - 1]) && alnum(tok[k + 2])) { buf += ch + ch; k++; continue; }
        flush(); st.b = !st.b; k++; continue;
      }
      if (ch === '*' || ch === '_') {
        if (ch === '_' && alnum(tok[k - 1]) && alnum(tok[k + 1])) { buf += ch; continue; }
        if (ch === '*' && /\s|^$/.test(tok[k + 1] || '') && /\s|^$/.test(tok[k - 1] || '')) { buf += ch; continue; }
        flush(); st.i = !st.i; continue;
      }
      buf += ch;
    }
    flush();
    if (!parts.length) continue;
    const plain = parts.map((p) => (p.t === 'm' ? mathPlain(p.v) : p.v)).join('');
    if (!plain.trim() && !parts.some((p) => p.t === 'm')) continue;
    const w = { plain: plain || '=', parts };
    if (li >= 0) { w.li = li; if (mk) { w.item = mk; mk = null; } }
    out.push(w);
  }
  for (const mk of marks) if (mk.at > out.length) mk.at = out.length;
  return { words: out, marks };
}

/** A math expression's letters, digits and signs, for phrase lengths and breaks. */
function mathPlain(tex) {
  return String(tex ?? '').replace(/\\[a-zA-Z]+/g, ' ').replace(/[{}^_\\]/g, '').replace(/\s+/g, '').slice(0, 24) || 'x';
}

/**
 * A Focus beat (Q-105): the beat's own markdown read on a timer at
 * `wps` words a second (rate 1). Like timedSegment, plus `rich` (the
 * caption words, focusWords) and `heading` (shown as a kicker, never read).
 * A sentence end holds a little longer than a word, a comma a little.
 */
export function focusSegment(md, { block = null, step = null, heading = '', wps = FOCUS_WORDS_PER_SEC } = {}) {
  const { words: rich, marks } = focusParse(md);
  const per = 1000 / (wps > 0 ? wps : FOCUS_WORDS_PER_SEC);
  const words = [];
  let text = '';
  let t = 0;
  for (const w of rich) {
    if (text) text += ' ';
    const at = text.length;
    text += w.plain;
    const isMath = w.parts.some((p) => p.t === 'm');
    let weight = isMath ? Math.min(3, Math.max(1, w.plain.length / 5)) : 1;
    if (/[.!?]["')”]?$/.test(w.plain)) weight += 0.6;
    else if (/[,;:]$/.test(w.plain)) weight += 0.25;
    const d = Math.round(weight * per);
    words.push([t, t + d, at]);
    t += d;
  }
  const dur = Math.max(TIMED_MIN_MS, t);
  // CUE anchors in the prose (phase 2): each fires at the start of the word
  // after it, like a script's [[cue]] (char = that word's start); one after
  // the last word fires at the beat's end. None: cues [], as before.
  const cues = marks.map(({ id, at }) => (at < words.length
    ? { id, char: words[at][2], t: words[at][0] }
    : { id, char: text.length, t: dur }));
  return { block, step, text, words, rich, cues, durationMs: dur, timed: true, focus: true, heading: String(heading || '').trim() };
}

/**
 * Cue ids due by media time `ms` that have not fired yet. `cue.t` is ms into
 * the segment's audio (beats.mjs / build-narration.py write it).
 */
export function dueCues(cues, ms, fired) {
  const out = [];
  for (const c of cues || []) {
    if (!c || !c.id || fired?.has?.(c.id)) continue;
    if (Number.isFinite(c.t) && c.t <= ms) out.push(c.id);
  }
  return out;
}

/**
 * Visual focus cues (spec W1 D29n, the focus contract). A cue id
 *   focus.<ids>  lights those parts and dims the rest (several ids joined by + or ,)
 *   show.<ids>   reveal on cue: the parts stay hidden from the beat's start until
 *                this cue, then appear lit (the newest arrival), the rest dimmed
 *   focus.none   clears the light and the dim (revealed parts stay)
 *   focus.all    the same, and reveals every part still held
 * `focus:` / `show:` work too. Returns null for any other cue id.
 */
export function parseFocusCue(id) {
  const m = /^(focus|show)[.:](.+)$/.exec(String(id || ''));
  if (!m) return null;
  const rest = m[2].trim();
  if (m[1] === 'focus' && (rest === 'none' || rest === 'all')) return { kind: rest, ids: [] };
  // focus.rest: nothing lit, every tagged part dimmed (the narration has moved
  // off the picture, e.g. to a note), the same state a beat starts in.
  if (m[1] === 'focus' && rest === 'rest') return { kind: 'focus', ids: ['narr-rest'] };
  const ids = rest.split(/[+,]/).map((x) => x.trim()).filter(Boolean);
  return ids.length ? { kind: m[1], ids } : null;
}

/**
 * The focus at beat time `ms`, folded from the beat's cue marks in time order,
 * so it is the same however the time was reached (play, scrub, replay, voice
 * switch). `on`: lit ids (empty = no focus, nothing dimmed); `held`: ids of
 * show cues not reached yet (hidden); `any`: the beat carries focus cues at all;
 * `rest`: it does, and none has fired yet (all tagged parts dimmed).
 * `cues` and `ms` must share one clock (the default voice's, as scenes get it).
 */
export function focusAt(cues, ms) {
  const list = (cues || []).filter((c) => c && Number.isFinite(c.t) && parseFocusCue(c.id))
    .slice().sort((a, b) => a.t - b.t);
  const held = new Set();
  for (const c of list) { const f = parseFocusCue(c.id); if (f.kind === 'show') f.ids.forEach((i) => held.add(i)); }
  let on = [];
  let fired = 0;
  const t = Number.isFinite(ms) ? ms : (ms === Infinity ? Infinity : 0);
  for (const c of list) {
    if (c.t > t) break;
    fired++;
    const f = parseFocusCue(c.id);
    if (f.kind === 'none') on = [];
    else if (f.kind === 'all') { on = []; held.clear(); }
    else { on = f.ids.slice(); if (f.kind === 'show') f.ids.forEach((i) => held.delete(i)); }
  }
  // rest: the beat carries focus cues but none has fired yet (Q-77): its
  // tagged parts wait, dimmed, so the last beat's picture never reads as
  // what is being spoken. A cue at the beat's first word ends it at once.
  return { on, held: [...held], any: list.length > 0, rest: list.length > 0 && fired === 0 };
}

/** "blocks/L01/blk-l01-s01.json" -> "blk-l01-s01": a block's id by convention. */
export function refBasename(ref) {
  const s = String(ref || '').split('?')[0].split('/').pop() || '';
  return s.replace(/\.json$/i, '');
}

/**
 * The lesson laid out as beats for the scrubber: one entry per segment, in
 * lesson order, plus one entry for a block with no segment at all (it still
 * takes part, as a timed read or a wait for an answer).
 * @param {Array<object>} lessonBlocks lessonData.blocks
 * @param {ReturnType<typeof indexSegments>} index
 * @param {Map<number,string>} [knownIds] block index -> real id, as blocks load
 * @returns {Array<{blockIndex:number, beatIndex:number, block:string, ms:number, seg:object|null}>}
 */
export function buildTimeline(lessonBlocks, index, knownIds = new Map()) {
  const out = [];
  (lessonBlocks || []).forEach((b, blockIndex) => {
    const id = knownIds.get(blockIndex) || b?.id || refBasename(b?.blockRef);
    const segs = (index?.byBlock.get(id) || []).slice()
      .sort((x, y) => (Number(x.beat) || 0) - (Number(y.beat) || 0));
    if (!segs.length) {
      out.push({ blockIndex, beatIndex: 0, block: id, ms: 4000, seg: null });
      return;
    }
    for (const seg of segs) {
      const beatIndex = seg.step === 'prompt' ? 0 : Math.max(0, (Number(seg.beat) || 1) - 1);
      out.push({ blockIndex, beatIndex, block: id, ms: Math.max(800, Number(seg.durationMs) || 0), seg });
    }
  });
  return out;
}

/** The timeline entry the cursor is on (the last one at or before it). */
export function timelineIndexOf(timeline, { blockIndex, beatIndex }) {
  let best = -1;
  for (let i = 0; i < (timeline?.length || 0); i++) {
    const e = timeline[i];
    if (e.blockIndex < blockIndex || (e.blockIndex === blockIndex && e.beatIndex <= beatIndex)) best = i;
    else break;
  }
  return best;
}

/**
 * Stale-audio diff: the lesson's current beats (tools/narration/beats.mjs
 * loadBeats().beats, each with its textHash) against the sidecar's segments.
 * Pure: hashing and file checks stay with the caller.
 * @returns {Array<{kind:'MISSING'|'STALE'|'ORPHAN', key:string, beat?:object, seg?:object}>}
 */
export function diffNarration(beats, segments) {
  const have = new Map((segments || []).map((s) => [`${s.block}#${s.step}`, s]));
  const out = [];
  for (const b of beats || []) {
    const key = `${b.block}#${b.step}`;
    const s = have.get(key);
    have.delete(key);
    if (!s) out.push({ kind: 'MISSING', key, beat: b });
    else if (s.textHash !== b.textHash) out.push({ kind: 'STALE', key, beat: b, seg: s });
  }
  for (const [key, seg] of have) out.push({ kind: 'ORPHAN', key, seg });
  return out;
}

/**
 * Light shape check of a `coauthor-narration@1` sidecar. Errors make the
 * sidecar unusable; warnings are worth fixing but the pacer copes.
 * @returns {{ errors: string[], warnings: string[] }}
 */
export function checkSidecarShape(sc) {
  const errors = [];
  const warnings = [];
  if (!sc || typeof sc !== 'object') return { errors: ['narration sidecar is not an object'], warnings };
  if (sc.format !== NARRATION_FORMAT) errors.push(`narration sidecar format must be "${NARRATION_FORMAT}"`);
  if (!Array.isArray(sc.segments)) { errors.push('narration sidecar needs a segments array'); return { errors, warnings }; }
  if (sc.voices != null && (!Array.isArray(sc.voices) || sc.voices.some((v) => !v || typeof v.id !== 'string' || !v.id))) {
    errors.push('narration sidecar voices must be [{ id, label, name, rate, pitch }]');
  }
  const ids = new Set(sidecarVoices(sc).map((v) => v.id));
  const seen = new Set();
  sc.segments.forEach((s, i) => {
    const at = `segments[${i}]`;
    if (!s || typeof s !== 'object') { errors.push(`${at} is not an object`); return; }
    if (!s.block || typeof s.block !== 'string') errors.push(`${at} needs a block id`);
    if (!s.step || typeof s.step !== 'string') errors.push(`${at} needs a step (STEP id, b<N> or prompt)`);
    const key = `${s.block}#${s.step}`;
    if (seen.has(key)) errors.push(`${at} repeats ${key}`);
    seen.add(key);
    if (s.audio != null && typeof s.audio !== 'string') errors.push(`${at}.audio must be a path`);
    if (!s.audio) warnings.push(`${at} (${key}) has no audio: it will be read on a timer`);
    if (typeof s.text !== 'string') errors.push(`${at}.text must be a string`);
    if (s.durationMs != null && !(Number(s.durationMs) > 0)) errors.push(`${at}.durationMs must be a positive number`);
    if (s.words != null) {
      if (!Array.isArray(s.words)) errors.push(`${at}.words must be an array`);
      else {
        const bad = s.words.findIndex((w, j) => !Array.isArray(w) || w.length < 3 || !w.every(Number.isFinite)
          || w[0] > w[1] || (j > 0 && w[0] < s.words[j - 1][0]) || w[2] < 0 || (typeof s.text === 'string' && w[2] > s.text.length));
        if (bad !== -1) errors.push(`${at}.words[${bad}] must be [startMs, endMs, charOffset], in order, inside text`);
      }
    }
    if (s.cues != null && (!Array.isArray(s.cues) || s.cues.some((c) => !c || typeof c.id !== 'string'))) {
      errors.push(`${at}.cues must be [{ id, char, t }]`);
    }
    if (s.await != null && s.await !== 'answer' && s.await !== 'interact') errors.push(`${at}.await must be "answer" or "interact"`);
    if (s.free != null && typeof s.free !== 'boolean') errors.push(`${at}.free must be true or false`);
    if (s.closed != null && typeof s.closed !== 'boolean') errors.push(`${at}.closed must be true or false`);
    if (s.hint != null && typeof s.hint !== 'string') errors.push(`${at}.hint must be a string (the "Your turn" line)`);
    if (s.lines != null && !Array.isArray(s.lines)) errors.push(`${at}.lines must be word ranges [[first, last], ...]`);
    if (s.voices != null) {
      if (typeof s.voices !== 'object' || Array.isArray(s.voices)) errors.push(`${at}.voices must be { <voice id>: { audio, durationMs, words, cues } }`);
      else for (const [id, v] of Object.entries(s.voices)) {
        if (!v || typeof v !== 'object') { errors.push(`${at}.voices.${id} is not an object`); continue; }
        if (!ids.has(id)) warnings.push(`${at}.voices.${id} is not in the sidecar's voices list: never played`);
        if (v.words != null && (!Array.isArray(v.words) || v.words.some((w, j) => !Array.isArray(w) || w.length < 3 || !w.every(Number.isFinite) || (j > 0 && w[0] < v.words[j - 1][0])))) {
          errors.push(`${at}.voices.${id}.words must be [startMs, endMs, charOffset], in order`);
        }
        if (v.audio != null && typeof v.audio !== 'string') errors.push(`${at}.voices.${id}.audio must be a path`);
      }
    }
    if (s.textHash != null && !/^[0-9a-f]{64}$/.test(String(s.textHash))) warnings.push(`${at}.textHash is not a sha256 hex digest`);
  });
  return { errors, warnings };
}

/** True when two viewport rects intersect by more than `pad` px on both axes. */
export function rectsOverlap(a, b, pad = 2) {
  if (!a || !b) return false;
  return a.left < b.right - pad && a.right > b.left + pad && a.top < b.bottom - pad && a.bottom > b.top + pad;
}

/** Clamps a floating caption box (w x h) so it stays completely inside viewport `vp`. */
export function clampCaptionPos(x, y, w, h, vp) {
  const maxL = Math.max(vp.left, vp.right - w);
  const maxT = Math.max(vp.top, vp.bottom - h);
  return {
    left: Math.round(Math.max(vp.left, Math.min(maxL, x))),
    top: Math.round(Math.max(vp.top, Math.min(maxT, y))),
  };
}
