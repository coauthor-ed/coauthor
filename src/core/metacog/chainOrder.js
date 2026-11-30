/**
 * chainOrder.js - pure logic behind sequence-order@1's thinking fields
 * (P-045 S1, contract C; architect non-maths section 3 item 3,
 * "explain-the-chain"). No DOM, no store, no crypto: node-testable.
 *
 * Fields (all optional, additive; an item without them behaves as before):
 *   decoys     [{ id, text:{en} }]  cards that do not belong; mixed in with
 *              the items, each can be set aside to a "Does not belong" tray.
 *   rateBefore { en }  5-tap understanding rating before the list (lesson only)
 *   rateAfter  { en }  the same after the verdict (lesson only)
 *   cardBeat   { <itemId>: <beat> }  placing / moving a card seeks the
 *              item's own companion sim to that beat (lesson only)
 *   teach      { ask?, prompt?, quiz:[...] }  teach-Quill build (lesson only)
 *
 * Response: no decoys and no teach -> { order } exactly as before; otherwise
 * { order: [kept ids, in order], out: [ids set aside] }.
 * Correct iff order === correctOrder and every decoy is out.
 */

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

/** Decoy cards, sanitised to { id, text }; entries without an id are dropped. */
export function decoysOf(data) {
  const ids = new Set((data?.items || []).map((i) => i?.id));
  return (Array.isArray(data?.decoys) ? data.decoys : [])
    .filter((d) => d && d.id != null && !ids.has(d.id))
    .map((d) => ({ id: String(d.id), text: d.text, decoy: true }));
}

export const hasDecoys = (data) => decoysOf(data).length > 0;

/** Every card the learner can place: the items, then the decoys. */
export function cardsOf(data) {
  return [...(data?.items || []).filter((i) => i && i.id != null), ...decoysOf(data)];
}

/**
 * Assess = TestEngine (passes a PRNG) or data.hideHints === true. In assess
 * only the decoys stay (they are part of the question); no rating, no sim
 * seeking, no teach-Quill.
 */
export function featuresOf(data, { assess = false, preview = false } = {}) {
  const lesson = !assess && !preview && data?.hideHints !== true;
  const quiz = Array.isArray(data?.teach?.quiz) ? data.teach.quiz : [];
  return {
    decoys: hasDecoys(data),
    rateBefore: lesson && !!data?.rateBefore,
    rateAfter: lesson && !!data?.rateAfter,
    cardBeat: lesson && isObj(data?.cardBeat),
    teach: lesson && isObj(data?.teach) && quiz.length > 0,
  };
}

/** Whether the response carries `out` (decoys or teach); else today's { order }. */
export const splitResponse = (data, f) => !!(f?.decoys || f?.teach || hasDecoys(data));

/** The response object for the kept order and the set-aside ids. */
export function responseOf(order, out, split) {
  const r = { order: [...(order || [])] };
  if (split) r.out = [...(out || [])];
  return r;
}

/**
 * Score: a pure function of (itemData, response). Without decoys this is the
 * exact verdict sequence-order@1 always gave (order === correctOrder).
 */
export function scoreChain(itemData, response) {
  if (!response?.order) return { isCorrect: false, score: 0, feedback: 'No answer.' };
  const orderOk = JSON.stringify(response.order) === JSON.stringify(itemData?.correctOrder);
  const decoys = decoysOf(itemData).map((d) => d.id);
  if (!decoys.length) {
    return { isCorrect: orderOk, score: orderOk ? 1 : 0, feedback: orderOk ? 'Correct order!' : 'Not quite right.' };
  }
  const out = new Set(response.out || []);
  const kept = decoys.filter((id) => !out.has(id));
  const isCorrect = orderOk && kept.length === 0;
  let feedback = isCorrect ? 'Correct order!' : 'Not quite right.';
  if (!isCorrect && kept.length) feedback = 'Not quite right. A card that does not belong is still in the list.';
  return { isCorrect, score: isCorrect ? 1 : 0, feedback, keptDecoys: kept };
}

/**
 * Restore a saved state against the current content. Returns { order, out }
 * or null when the save does not account for every card exactly once (content
 * changed): the caller then keeps its fresh shuffle.
 * `partial` (teach): order + out together must still cover every card.
 */
export function restoreSplit(data, s) {
  if (!s || !Array.isArray(s.order)) return null;
  const all = cardsOf(data).map((c) => c.id);
  const known = new Set(all);
  const order = s.order.filter((id) => known.has(id));
  const out = (Array.isArray(s.out) ? s.out : []).filter((id) => known.has(id) && !order.includes(id));
  const seen = new Set([...order, ...out]);
  if (seen.size !== order.length + out.length) return null;
  if (!Array.isArray(s.out)) {
    // An old save (or a plain item): the order must cover every card.
    return order.length === all.length ? { order, out: [] } : null;
  }
  return seen.size === all.length ? { order, out } : null;
}

/** Move one id inside an ordered list; returns a new array (unchanged when out of range). */
export function moveId(list, from, to) {
  if (from == null || to == null || from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return [...list];
  const next = [...list];
  const [m] = next.splice(from, 1);
  next.splice(to, 0, m);
  return next;
}

/** Set a card aside (to the tray) or bring it back (to the end of the list). */
export function setAside(order, out, id) {
  if (!order.includes(id)) return { order: [...order], out: [...out] };
  return { order: order.filter((x) => x !== id), out: [...out.filter((x) => x !== id), id] };
}
export function bringBack(order, out, id) {
  if (!out.includes(id)) return { order: [...order], out: [...out] };
  return { order: [...order.filter((x) => x !== id), id], out: out.filter((x) => x !== id) };
}

/* ---- the understanding rating --------------------------------------- */

export const RATE_MIN = 1;
export const RATE_MAX = 5;
export const validRate = (v) => Number.isInteger(v) && v >= RATE_MIN && v <= RATE_MAX;

/** A drop (after < before) is shown as normal, never as a failure. */
export const rateDropped = (before, after) => validRate(before) && validRate(after) && after < before;

export const DROP_NOTE = 'Lower than before is common: trying it shows what was missing.';

/** `rate` calibration data, or null for a bad value. */
export function rateData(questionId, phase, value) {
  if (phase !== 'before' && phase !== 'after') return null;
  if (!validRate(value)) return null;
  return { questionId: questionId ?? null, phase, value };
}

/* ---- the companion sim beat ----------------------------------------- */

/** The beat a card seeks to, or null (no map, unknown card, not a whole number >= 0). */
export function beatFor(cardBeat, id) {
  if (!isObj(cardBeat) || id == null) return null;
  const b = cardBeat[id];
  return Number.isInteger(b) && b >= 0 ? b : null;
}

/**
 * Seek a companion scene to a beat. The scene's own narrationSeek wins; else
 * onBeatChange (step change, as a content-block beat does) and, for a
 * SEEKABLE scene, seek(beat, 0). Returns true when something was called.
 * Pure in the sense that it only calls methods on the object it is given.
 */
export function seekScene(scene, beat) {
  if (!scene || !Number.isInteger(beat)) return false;
  if (typeof scene.narrationSeek === 'function') { scene.narrationSeek(beat, 0); return true; }
  let did = false;
  const C = scene.constructor || {};
  if (typeof scene.onBeatChange === 'function') { scene.onBeatChange(beat, C.BEAT_STEP_MAP?.length); did = true; }
  if (C.SEEKABLE && typeof scene.seek === 'function') { scene.seek(beat, 0); did = true; }
  return did;
}

/* ---- teach-Quill ------------------------------------------------------ */

/** The chain <teach-quill> builds: the items and decoys are its links. */
export function teachChain(data) {
  const t = isObj(data?.teach) ? data.teach : {};
  return {
    id: String(data?.id ?? 'chain'),
    ask: t.ask, prompt: t.prompt,
    links: cardsOf(data).map((c) => ({ id: c.id, text: c.text })),
    quiz: Array.isArray(t.quiz) ? t.quiz : [],
  };
}

/** Split for a teach chain: the chain is the kept order, every other card is out. */
export function teachSplit(data, links) {
  const all = cardsOf(data).map((c) => c.id);
  const order = (links || []).filter((id) => all.includes(id));
  return { order, out: all.filter((id) => !order.includes(id)) };
}

/** `chain` calibration data from a <teach-quill> chain-result detail. */
export function chainData(chainId, d) {
  return {
    chainId: chainId ?? null,
    step: d?.step === 'retake' ? 'retake' : 'quiz',
    links: Array.isArray(d?.links) ? [...d.links] : [],
    passed: Number.isFinite(d?.passed) ? d.passed : 0,
    total: Number.isFinite(d?.total) ? d.total : 0,
  };
}
