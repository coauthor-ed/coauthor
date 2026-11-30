/**
 * askBeats.js - `ask` beats for content-block@1 (lesson thinking layer sec 2).
 * Pure: no DOM, no lit, no clock.
 *
 * Authored on the block as `asks`, because beats themselves are derived from
 * the markdown (splitSteps) and carry no stored data:
 *   "asks": [ { "id": "a1", "after": "<STEP id>" | <0-based beat index>,
 *               "ask": {"en": "..."},
 *               "options": [ { "id", "text": {"en"}, "reply": {"en"}, "tag"? } ],
 *               "then": "next" | "same" } ]
 * An ask becomes its own beat, inserted after the beat it names (`after`
 * missing or unknown: after the last beat, in order). Its beat `md` is the
 * question ONLY, so narration speaks just the question (narration focus rule);
 * the replies are never part of `md`.
 *   then "next" (default): one tap, that option's reply shows, Next moves on.
 *   then "same": the options stay live after the first tap so the learner may
 *                try the others and read each reply; Next still moves on.
 */
export const ASK_MIN_OPTIONS = 2;
export const ASK_MAX_OPTIONS = 5;

const en = (v) => {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  return typeof v.en === 'string' ? v.en : '';
};

/** A well-formed ask, or null (a malformed one is dropped, never thrown on). */
export function normalizeAsk(raw, n = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const question = en(raw.ask).trim();
  const options = (Array.isArray(raw.options) ? raw.options : [])
    .map((o, i) => (o && typeof o === 'object' ? {
      id: String(o.id ?? `o${i + 1}`),
      text: en(o.text).trim(),
      reply: en(o.reply).trim(),
      tag: typeof o.tag === 'string' ? o.tag : null,
    } : null))
    .filter((o) => o && o.text)
    .slice(0, ASK_MAX_OPTIONS);
  if (!question || options.length < ASK_MIN_OPTIONS) return null;
  return {
    id: String(raw.id ?? `ask${n + 1}`),
    after: raw.after ?? null,
    question,
    options,
    then: raw.then === 'same' ? 'same' : 'next',
  };
}

/**
 * Insert ask beats among the derived/authored beats.
 * @param {Array<{id:?string, md:string}>} steps from splitSteps
 * @param {Array} asks the block's `asks`
 * @returns {Array} new steps array; an ask beat is { id, md: question, ask }
 */
export function mergeAsks(steps, asks) {
  const base = Array.isArray(steps) ? steps : [];
  const list = (Array.isArray(asks) ? asks : []).map(normalizeAsk).filter(Boolean);
  if (!list.length) return base;
  const slotOf = (a) => {
    if (typeof a.after === 'number' && Number.isInteger(a.after) && a.after >= 0 && a.after < base.length) return a.after;
    if (typeof a.after === 'string') {
      const i = base.findIndex((s) => s && s.id === a.after);
      if (i !== -1) return i;
    }
    return base.length - 1; // unknown / missing: after the last beat
  };
  const out = [];
  base.forEach((s, i) => {
    out.push(s);
    list.filter((a) => slotOf(a) === i).forEach((a) => out.push({ id: a.id, callout: null, line: null, md: a.question, ask: a }));
  });
  if (!base.length) list.forEach((a) => out.push({ id: a.id, callout: null, line: null, md: a.question, ask: a }));
  return out;
}

/**
 * The beat a slide's picture (scene, figure field) is on (P-094). Ask beats are
 * not picture beats: a scene gets the index among the content beats only, and
 * during an ask it stays on the content beat before it (an ask before any
 * content beat: beat 0).
 * @param {Array} steps the merged steps (mergeAsks)
 * @param {number} i the current step index
 * @returns {{ beat: number, count: number }} count = content beats (>= 1)
 */
export function pictureBeat(steps, i) {
  const list = Array.isArray(steps) ? steps : [];
  let count = 0;
  let beat = -1;
  list.forEach((s, k) => {
    if (s?.ask) return;
    count += 1;
    if (k <= i) beat = count - 1;
  });
  return { beat: Math.max(0, beat), count: Math.max(1, count) };
}

/**
 * Does a scene class take ask beats as beats (the pre-P-094 numbering)? True
 * when it says so (static ASK_BEATS = true), or when its BEAT_MAPS has an entry
 * for the step count WITH the asks and the count without them differs: such
 * a scene was written for that numbering (it lights parts during an ask).
 * @param {Function|null} SceneClass
 * @param {number} rawCount steps.length, asks included
 * @param {number} pictureCount content beats only
 */
export function sceneTakesAskBeats(SceneClass, rawCount, pictureCount) {
  if (!SceneClass || rawCount === pictureCount) return false;
  if (SceneClass.ASK_BEATS === true) return true;
  if (SceneClass.ASK_BEATS === false) return false;
  const maps = SceneClass.BEAT_MAPS;
  return !!maps && typeof maps === 'object' && Object.prototype.hasOwnProperty.call(maps, String(rawCount));
}
