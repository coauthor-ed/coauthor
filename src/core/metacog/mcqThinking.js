/**
 * mcqThinking.js - the steps of a thinking-layer choice item (Q-135c S1). Pure.
 * Used by mcq-single@2 and poe-predict@1; they only draw what this decides.
 *
 * Fields (all opt-in; an item without them runs exactly as before):
 *   confidence: true            stake chip before Check (never a gate)
 *   recall: "commit"            lesson only: options hidden until the learner
 *                               says an answer is in mind; afterwards "Was yours
 *                               among them?"
 *   options[].misconception     a tag (kit docs/misconceptions-*.json)
 *   options[].probe { en }      lesson + auto practice: a wrong FIRST pick of
 *                               this option withholds the verdict, asks the
 *                               probe, one retry
 *   options[].whatIf { text, world? }  lesson + auto practice: shown with the
 *                               verdict of a wrong pick of this option
 *   reasons [{ id, text, feedback? }] + correctReasonId
 *                               two-tier. Lesson: "Prove it" after a right final
 *                               answer -> proved / lucky stamp. Assess: a second
 *                               pick under the options before Check.
 *
 * Assess (TestEngine, or data.hideHints === true): only confidence + reasons.
 * Practice (P-142: the auto daily/weekly run, ctx.practice === true): assess
 * plus probe + whatIf. recall and Prove it stay lesson only; reasons are the
 * assess pick before Check. The first pick still scores.
 *
 * Phases (mcq-single@2):
 *   recall -> pick -> [Check] -> probe -> retry -> [Check again] -> final
 *   (no recall: start at pick; no probe for the pick: Check goes to final).
 *   On final: whatIf (wrong pick) or feedback, then prove (right + reasons)
 *   and the recall question (recall items).
 * First try scores (Q-94): the shell grades the FIRST pick; the retry is the
 * plugin's own business and only changes what is shown.
 */

export const txt = (v) => (v == null ? '' : typeof v === 'string' ? v : (v.en ?? Object.values(v)[0] ?? ''));

/**
 * 'practice' in the auto daily/weekly run (the host says so: it also hides
 * hints and passes a PRNG), else 'assess' in a test (the host passed a PRNG)
 * or when the item hides hints, else 'lesson'.
 */
export function modeOf(data, { test = false, practice = false } = {}) {
  if (practice) return 'practice';
  return test || data?.hideHints === true ? 'assess' : 'lesson';
}

/** Assess and practice share the assess pieces (reasons before Check, no Prove it, no recall). */
export const assessLike = (mode) => mode === 'assess' || mode === 'practice';

const reasonsOf = (data) => (Array.isArray(data?.reasons) && data.reasons.length ? data.reasons : null);

/** Which thinking pieces are on for this item in this mode. */
export function features(data, mode = 'lesson') {
  const lesson = !assessLike(mode);
  const loop = mode !== 'assess'; // lesson or practice: probe + whatIf
  const opts = Array.isArray(data?.options) ? data.options : [];
  return {
    confidence: data?.confidence === true,
    recall: lesson && data?.recall === 'commit',
    reasons: reasonsOf(data),
    twoTier: !!(reasonsOf(data) && data?.correctReasonId),
    probe: loop && opts.some((o) => o && o.probe),
    whatIf: loop && opts.some((o) => o && o.whatIf),
  };
}

/** Does the item use any S1 field at all (else: the legacy path, untouched). */
export function hasThinking(data) {
  if (!data) return false;
  if (data.confidence === true || data.recall === 'commit' || reasonsOf(data)) return true;
  return (data.options || []).some((o) => o && (o.misconception || o.probe || o.whatIf));
}

export function initialPhase(data, mode = 'lesson') {
  return features(data, mode).recall ? 'recall' : 'pick';
}

const optionOf = (data, id) => (data?.options || []).find((o) => o && o.id === id) || null;

/** The phase after the first (scored) Check of `pickedId`. */
export function afterFirstCheck(data, mode, pickedId) {
  const opt = optionOf(data, pickedId);
  const wrong = !!pickedId && pickedId !== data?.correctOptionId;
  if (mode !== 'assess' && wrong && opt?.probe) return { phase: 'probe', probe: txt(opt.probe) };
  return { phase: 'final', probe: null };
}

/** The option whose verdict is on screen: the retry pick if there was one. */
export const finalPick = (first, retry) => retry ?? first ?? null;

/**
 * The counterfactual to show with the final verdict, or null. Only for a wrong
 * final pick of an option that has one, in a lesson or practice, and never in place of a
 * probe: an option that just probed (the first pick, no retry yet) shows none.
 */
export function whatIfFor(data, mode, finalId, { probed = false } = {}) {
  if (mode === 'assess' || !finalId || finalId === data?.correctOptionId) return null;
  const opt = optionOf(data, finalId);
  if (!opt?.whatIf) return null;
  if (opt.probe && !probed) return null;
  const w = opt.whatIf;
  const text = txt(w.text ?? w);
  if (!text) return null;
  return { optionId: finalId, text, world: typeof w.world === 'string' && w.world ? w.world : null };
}

/** "Prove it" is asked in a lesson, after a right final answer, on a two-tier item. */
export function wantsProve(data, mode, finalCorrect) {
  return !assessLike(mode) && !!finalCorrect && features(data, mode).twoTier;
}

/**
 * P-136 item 5a: the verdict marks of one option. `held` = the lesson holds
 * the answer for a retry (core/branching/spine.js holdsExplanation): only
 * the learner's wrong pick is marked; the right option is neither tagged nor
 * found by elimination (no dimming), so the retry is not read-and-copy.
 * @returns {{ correct: boolean, wrong: boolean, dim: boolean }}
 */
export function optionMarks({ verdict, held = false, selected, isCorrect }) {
  const v = !!verdict;
  return {
    correct: v && !held && !!isCorrect,
    wrong: v && !!selected && !isCorrect,
    dim: v && !held && !selected && !isCorrect,
  };
}

/**
 * P-138 item 3a: may a non-MCQ plugin (statement-judgment, sequence-order,
 * match-categorize) show its answer key (right TF button, "Correct order",
 * "(correct: X)")? Only after the verdict and never while the lesson holds
 * the answer for a fork retry. The learner's own marks stay.
 */
export const showsAnswerKey = ({ verdict, held = false }) => !!verdict && !held;

/**
 * P-136 item 5c + D8: may the explanation (and its companion sim) show? Not
 * before the verdict. While "Prove it" waits for "That is why" it stays shut
 * (it would hand over the reason), unless the learner left Prove it
 * unanswered (skip link, or Next past it): proveLeft.
 */
export function explanationOpen({ verdictShown, proveOpen = false, proveLeft = false }) {
  return !!verdictShown && (!proveOpen || !!proveLeft);
}

/**
 * P-136 item 9: the picked reason for a deferred verdict, recorded with the
 * prediction so the later poeRole block shows its feedback with the verdict.
 * { reasonId, reasonText, reasonFeedback? } (strings, `{ en }` unwrapped), or null.
 */
export function reasonRecap(data, reasonId) {
  const r = (Array.isArray(data?.reasons) ? data.reasons : []).find((x) => x && x.id === reasonId);
  if (!r) return null;
  const s = (t) => (t && typeof t === 'object' ? (t.en ?? '') : (t ?? ''));
  const out = { reasonId: r.id, reasonText: String(s(r.text)) };
  const fb = String(s(r.feedback)).trim();
  if (fb) out.reasonFeedback = fb;
  return out;
}

/** Right reason = proved, any other = lucky (a wink, not a fail). */
export function stampKind(data, reasonId) {
  if (!reasonId || !data?.correctReasonId) return null;
  return reasonId === data.correctReasonId ? 'proved' : 'lucky';
}

/** The picked wrong option's misconception tag, or undefined. */
export function misconceptionOf(data, optionId) {
  if (!optionId || optionId === data?.correctOptionId) return undefined;
  const tag = optionOf(data, optionId)?.misconception;
  return typeof tag === 'string' && tag ? tag : undefined;
}

/** What score() adds to its result (nothing for an untagged or right pick). */
export function scoreExtras(data, response) {
  const m = misconceptionOf(data, response?.selectedOptionId);
  return m ? { misconception: m } : {};
}

/** The response: the first pick, plus confidence / reasonId once chosen. */
export function responseOf({ selectedOptionId = null, confidence = null, reasonId = null } = {}) {
  const r = { selectedOptionId };
  if (confidence >= 1 && confidence <= 3) r.confidence = confidence;
  if (reasonId) r.reasonId = reasonId;
  return r;
}

// ---- calibration rows (the `data` of ctx.logCalibration(kind, { ref, data })) ----

const idKey = (data, key) => ({ [key]: data?.id ?? null });

export function reasonEvent(data, reasonId, answerCorrect, key = 'questionId') {
  return {
    ...idKey(data, key),
    reasonId,
    reasonCorrect: data?.correctReasonId ? reasonId === data.correctReasonId : null,
    answerCorrect: typeof answerCorrect === 'boolean' ? answerCorrect : null,
  };
}

export function recallEvent(data, among) {
  return { questionId: data?.id ?? null, among: among ? 'yes' : 'no' };
}

export function probeEvent(data, optionId, kind, extra = {}) {
  const d = { questionId: data?.id ?? null, optionId, kind };
  const m = optionOf(data, optionId)?.misconception;
  if (m) d.misconception = m;
  if (typeof extra.retryCorrect === 'boolean') d.retryCorrect = extra.retryCorrect;
  if (extra.world) d.world = extra.world;
  return d;
}
