/**
 * evidenceBoard.js - the pure model of evidence-board@1 (Q-135c S4). No DOM, no clock.
 * The plugin (src/plugins/questions/evidence-board/v1/index.js) only draws and wires this.
 *
 * Item:
 *   { type: 'evidence-board@1', id, claim: { en }, skin?: 'case' | 'council' (default 'case'),
 *     bins?: ['support', 'against', 'irrelevant']   fixed order; a subset of >= 2 keeps that order
 *     cards: [{ id, text: { en }, source?: { en } }]                  3-8
 *     answers: { <cardId>: 'support' | 'against' | 'irrelevant' }     the key
 *     reasons?: [{ id, text: { en } }] 2-4, correctReasonId           "Which reasoning links ...?"
 *     pivot?: { cards: [cardId, ...], feedback?: { en } }             load-bearing cards (any one is right)
 *     stakeholders?: [{ id, name: { en }, line: { en }, cast?: '<SimFigure role>' }] 2-4   council
 *     vote?: true                    council: a 1-5 agreement vote before the cards and after Check; never scored
 *     confidence?: true              one stake chip before Check
 *     shuffle?: false                keep the authored card order (default: shuffled)
 *     explain?: { en }, feedback?: { correct?: { en }, incorrect?: { en } } }
 * Response: { placed: { <cardId>: bin }, reasonId?, pivotId?, vote?: { before?, after? }, confidence?: 1|2|3 }
 * score(item, resp, { pivot = true }):
 *   { isCorrect, score: right/total, right, total, cards: { <cardId>: bool }, reasonCorrect?, pivotCorrect?, feedback }
 *   total = cards + (reasons ? 1 : 0) + (pivot ? 1 : 0). The vote is never in the score.
 *   A lesson asks the pivot AFTER Check (a probe, never scored), so it scores with { pivot: false };
 *   a test host asks it before Check and scores it.
 * Events (the plugin writes them through the lesson ctx):
 *   'evidence' (first Check)  { questionId, right, total, skin, reasonCorrect?, pivotId?, pivotCorrect? }   evidenceEvent()
 *   'vote'                    { questionId, phase: 'before'|'after', value: 1-5 }                            voteEvent()
 *   'probe' (first pull)      { questionId, kind: 'pivot', pivotId, pivotCorrect }                            pivotProbe()
 *   confidence: logStake(level, isCorrect, { questionId })
 */

export const BINS = ['support', 'against', 'irrelevant'];
export const SKINS = ['case', 'council'];
export const LIMITS = { cards: [3, 8], reasons: [2, 4], stakeholders: [2, 4] };
export const VOTE_STOPS = [1, 2, 3, 4, 5];

/** Bin labels (the same wording in both skins) and the short hint under each. */
export const BIN_LABELS = {
  support: { en: 'Supports' },
  against: { en: 'Against' },
  irrelevant: { en: 'Not relevant' },
};
export const VOTE_LABELS = {
  1: { en: 'Strongly disagree' }, 2: { en: 'Disagree' }, 3: { en: 'Not sure' }, 4: { en: 'Agree' }, 5: { en: 'Strongly agree' },
};

const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
export const text = (v) => (v == null ? '' : typeof v === 'string' ? v : String(v.en ?? ''));

function listOf(arr) {
  const seen = new Set();
  const out = [];
  for (const x of Array.isArray(arr) ? arr : []) {
    if (!isObj(x) || typeof x.id !== 'string' || !x.id || seen.has(x.id)) continue;
    seen.add(x.id);
    out.push(x);
  }
  return out;
}

/** The bins in fixed order (an authored subset of >= 2 known bins, else all three). */
export function binsOf(item) {
  if (!Array.isArray(item?.bins)) return [...BINS];
  const sub = BINS.filter((b) => item.bins.includes(b));
  return sub.length >= 2 ? sub : [...BINS];
}

export const binLabel = (bin) => text(BIN_LABELS[bin]) || bin;
export const voteLabel = (v) => text(VOTE_LABELS[v]) || '';

/** Normalised view of an item. */
export function normalise(item = {}) {
  const cards = listOf(item.cards);
  const bins = binsOf(item);
  const reasons = listOf(item.reasons);
  const hasReasons = reasons.length >= 2 && reasons.some((r) => r.id === item.correctReasonId);
  const ids = new Set(cards.map((c) => c.id));
  const pivotCards = isObj(item.pivot) && Array.isArray(item.pivot.cards) ? item.pivot.cards.filter((id) => ids.has(id)) : [];
  const skin = SKINS.includes(item.skin) ? item.skin : 'case';
  return {
    id: item.id ?? null,
    claim: item.claim,
    skin,
    bins,
    cards,
    answers: isObj(item.answers) ? item.answers : {},
    reasons: hasReasons ? reasons : [],
    correctReasonId: hasReasons ? item.correctReasonId : null,
    pivot: pivotCards.length ? { cards: pivotCards, feedback: item.pivot.feedback ?? null } : null,
    stakeholders: listOf(item.stakeholders),
    vote: item.vote === true,
    confidence: item.confidence === true,
    explain: item.explain ?? null,
    feedback: isObj(item.feedback) ? item.feedback : {},
  };
}

/**
 * What runs in this mount. assess (a test host or hideHints): the pivot is a plain pick
 * before Check (scored), no vote, no figures, no animation.
 */
export function featuresOf(item = {}, { assess = false } = {}) {
  const n = normalise(item);
  const a = assess || item.hideHints === true;
  return {
    assess: a,
    skin: n.skin,
    reasons: n.reasons.length > 0,
    pivot: !!n.pivot,
    pivotWhen: n.pivot ? (a ? 'before' : 'after') : null,
    vote: !a && n.vote && n.skin === 'council',
    cast: !a && n.skin === 'council' && n.stakeholders.some((s) => typeof s.cast === 'string' && s.cast),
    confidence: n.confidence,
  };
}

/** A new placement map with one card moved (bin null returns it to the pile). Unknown cards / bins are ignored. */
export function place(item, placed, cardId, bin) {
  const n = normalise(item);
  const out = {};
  for (const c of n.cards) if (isObj(placed) && n.bins.includes(placed[c.id])) out[c.id] = placed[c.id];
  if (!n.cards.some((c) => c.id === cardId)) return out;
  if (bin == null) delete out[cardId];
  else if (n.bins.includes(bin)) out[cardId] = bin;
  return out;
}

export const placedCount = (item, placed) => normalise(item).cards.filter((c) => isObj(placed) && binsOf(item).includes(placed[c.id])).length;
export const allPlaced = (item, placed) => { const n = normalise(item); return n.cards.length > 0 && placedCount(item, placed) === n.cards.length; };

/** Check is offered once every card is placed, a reason is picked (if reasons) and, in assess, a pivot is picked. */
export function canCheck(item, state = {}, { assess = false } = {}) {
  const n = normalise(item);
  const f = featuresOf(item, { assess });
  if (!allPlaced(item, state.placed)) return false;
  if (f.reasons && !n.reasons.some((r) => r.id === state.reasonId)) return false;
  if (f.pivotWhen === 'before' && !n.cards.some((c) => c.id === state.pivotId)) return false;
  return true;
}

const vote = (v) => (typeof v === 'number' && VOTE_STOPS.includes(v) ? v : (typeof v === 'string' && /^[1-5]$/.test(v) ? Number(v) : null));
const level = (v) => (v === 1 || v === 2 || v === 3 ? v : (v === '1' || v === '2' || v === '3' ? Number(v) : null));

/** The response from the live state (unknown ids dropped). */
export function responseOf(item, state = {}) {
  const n = normalise(item);
  const out = { placed: place(item, state.placed, null, null) };
  if (n.reasons.some((r) => r.id === state.reasonId)) out.reasonId = state.reasonId;
  if (n.pivot && n.cards.some((c) => c.id === state.pivotId)) out.pivotId = state.pivotId;
  const v = {};
  const b = vote(state.vote?.before); const a = vote(state.vote?.after);
  if (b) v.before = b;
  if (a) v.after = a;
  if (Object.keys(v).length) out.vote = v;
  const l = level(state.confidence);
  if (l) out.confidence = l;
  return out;
}

/** A saved state that still fits the item, or null. */
export function restoreResponse(item, s) {
  if (!isObj(s) || !isObj(s.placed)) return null;
  return responseOf(item, s);
}

/** Static score. opts.pivot false leaves the pivot out of the total (a lesson's post-Check probe). */
export function score(item, response, { pivot = true } = {}) {
  const n = normalise(item);
  const placed = isObj(response?.placed) ? response.placed : {};
  const cards = {};
  let right = 0;
  for (const c of n.cards) {
    const ok = typeof placed[c.id] === 'string' && placed[c.id] === n.answers[c.id];
    cards[c.id] = ok;
    if (ok) right++;
  }
  let total = n.cards.length;
  const out = { cards };
  if (n.reasons.length) {
    total++;
    out.reasonCorrect = !!response?.reasonId && response.reasonId === n.correctReasonId;
    if (out.reasonCorrect) right++;
  }
  if (n.pivot && pivot) {
    total++;
    out.pivotCorrect = !!response?.pivotId && n.pivot.cards.includes(response.pivotId);
    if (out.pivotCorrect) right++;
  }
  const any = Object.keys(placed).length > 0 || !!response?.reasonId || !!response?.pivotId;
  const isCorrect = total > 0 && right === total;
  const authored = text(isCorrect ? n.feedback.correct : n.feedback.incorrect);
  const feedback = !any ? 'No answer.'
    : authored || (isCorrect ? `Every piece of the case is right: ${right} of ${total}.` : `${right} of ${total} right.`);
  return { isCorrect, score: total ? right / total : 0, right, total, ...out, feedback };
}

/**
 * Pulling one card off the board (the counterfactual close): what the case does.
 *   collapse  a load-bearing card: the claim falls without it (pivotCorrect)
 *   wobble    a support / against card that is not load-bearing: the case shakes and holds
 *   still     a card that was never holding the case (key 'irrelevant'): nothing moves
 * -> { pivotId, pivotCorrect, effect, loadBearing: [cardIds] } or null for an unknown card.
 */
export function pullResult(item, cardId) {
  const n = normalise(item);
  if (!n.pivot || !n.cards.some((c) => c.id === cardId)) return null;
  const pivotCorrect = n.pivot.cards.includes(cardId);
  const effect = pivotCorrect ? 'collapse' : n.answers[cardId] === 'irrelevant' ? 'still' : 'wobble';
  return { pivotId: cardId, pivotCorrect, effect, loadBearing: [...n.pivot.cards] };
}

/** The before -> after vote change: { from, to, delta, line }, or null without both. Never judged. */
export function voteShift(before, after) {
  const b = vote(before); const a = vote(after);
  if (!b || !a) return null;
  const d = a - b;
  const stops = Math.abs(d) === 1 ? '1 stop' : `${Math.abs(d)} stops`;
  const line = d === 0 ? 'Your view held after the evidence.'
    : d > 0 ? `The evidence moved you ${stops} towards agreeing.`
    : `The evidence moved you ${stops} towards disagreeing.`;
  return { from: b, to: a, delta: d, line };
}

/** The "skill or luck?" stamp: proved (every card right, right reasoning), lucky (every card right, other reasoning), else null. */
export function stampKind(item, result) {
  const n = normalise(item);
  if (!n.reasons.length || !result) return null;
  const cardsRight = n.cards.length > 0 && n.cards.every((c) => result.cards?.[c.id]);
  if (!cardsRight) return null;
  return result.reasonCorrect ? 'proved' : 'lucky';
}

/** The one 'evidence' calibration row's data (first Check). */
export function evidenceEvent(item, response, result = score(item, response)) {
  const n = normalise(item);
  const out = { questionId: item?.id ?? null, right: result.right, total: result.total, skin: n.skin };
  if (typeof result.reasonCorrect === 'boolean') out.reasonCorrect = result.reasonCorrect;
  if (typeof result.pivotCorrect === 'boolean' && response?.pivotId) { out.pivotId = response.pivotId; out.pivotCorrect = result.pivotCorrect; }
  return out;
}

/** A 'vote' row's data, or null for a value outside 1-5. */
export function voteEvent(item, phase, value) {
  const v = vote(value);
  if (!v || (phase !== 'before' && phase !== 'after')) return null;
  return { questionId: item?.id ?? null, phase, value: v };
}

/** The 'probe' row for a lesson pull, or null. */
export function pivotProbe(item, cardId) {
  const r = pullResult(item, cardId);
  return r ? { questionId: item?.id ?? null, kind: 'pivot', pivotId: r.pivotId, pivotCorrect: r.pivotCorrect } : null;
}

/** Exhibit letters in display order: A, B, ... */
export const exhibit = (i) => String.fromCharCode(65 + (i % 26));

/**
 * Lint helper for thinking-lint. -> [{ code, level: 'fail'|'warn', where, detail }]
 * opts: { casts: [allowed figure names] | null }
 * Codes (fail): shape claim skin bins cards card-id card-dup card-text answers answer-missing
 *   answer-bin answer-card reasons reason-id reason-dup reason-text correct-reason pivot
 *   pivot-unknown pivot-irrelevant pivot-feedback stakeholders stakeholder-id stakeholder-dup
 *   stakeholder-name stakeholder-line cast vote confidence
 * Codes (warn): one-bin (every card in one bin: nothing to weigh), pivot-all (every relevant
 *   card is load-bearing: the pull cannot wobble), council-voiceless (a council with no
 *   stakeholders), case-cast (stakeholders or vote on the case skin: not shown), vote-case
 */
export function boardProblems(item, { casts = null } = {}) {
  const P = [];
  const add = (code, where, detail, lv = 'fail') => P.push({ code, level: lv, where, detail });
  if (!isObj(item)) { add('shape', 'item', 'is not an object'); return P; }
  if (!text(item.claim).trim()) add('claim', 'claim', 'has no claim text');
  if (item.skin != null && !SKINS.includes(item.skin)) add('skin', 'skin', `must be one of ${SKINS.join(', ')}`);
  if (item.bins != null) {
    if (!Array.isArray(item.bins)) add('bins', 'bins', 'must be a list');
    else {
      const bad = item.bins.filter((b) => !BINS.includes(b));
      if (bad.length) add('bins', 'bins', `unknown bin(s) ${bad.join(', ')} (bins: ${BINS.join(', ')})`);
      if (BINS.filter((b) => item.bins.includes(b)).length < 2) add('bins', 'bins', 'needs at least 2 known bins');
    }
  }
  const chk = (key, [lo, hi], idCode, dupCode, fields, optional = false) => {
    if (optional && item[key] == null) return;
    const raw = Array.isArray(item[key]) ? item[key] : [];
    if (!Array.isArray(item[key]) || raw.length < lo || raw.length > hi) add(key, key, `needs ${lo}-${hi} entries (has ${raw.length})`);
    const seen = new Set();
    raw.forEach((x, i) => {
      if (!isObj(x) || typeof x.id !== 'string' || !x.id) { add(idCode, `${key}[${i}]`, 'has no id'); return; }
      if (seen.has(x.id)) add(dupCode, `${key}[${i}]`, `repeats id "${x.id}"`);
      seen.add(x.id);
      for (const [f, code] of fields) if (!text(x[f]).trim()) add(code, `${key}.${x.id}`, `has no ${f} text`);
    });
  };
  chk('cards', LIMITS.cards, 'card-id', 'card-dup', [['text', 'card-text']]);
  chk('reasons', LIMITS.reasons, 'reason-id', 'reason-dup', [['text', 'reason-text']], true);
  chk('stakeholders', LIMITS.stakeholders, 'stakeholder-id', 'stakeholder-dup', [['name', 'stakeholder-name'], ['line', 'stakeholder-line']], true);
  const n = normalise(item);
  const bins = binsOf(item);
  if (!isObj(item.answers)) add('answers', 'answers', 'is missing (the key: the bin of every card)');
  else {
    for (const k of Object.keys(item.answers)) if (!n.cards.some((c) => c.id === k)) add('answer-card', `answers.${k}`, 'is not a card id');
    for (const c of n.cards) {
      const v = item.answers[c.id];
      if (typeof v !== 'string') add('answer-missing', `answers.${c.id}`, 'has no bin');
      else if (!bins.includes(v)) add('answer-bin', `answers.${c.id}`, `"${v}" is not one of the bins (${bins.join(', ')})`);
    }
  }
  if (item.reasons != null && !n.reasons.length && Array.isArray(item.reasons) && item.reasons.length >= 2) add('correct-reason', 'correctReasonId', 'must name one of the reasons');
  if (item.correctReasonId != null && item.reasons == null) add('correct-reason', 'correctReasonId', 'is set but there are no reasons');
  if (item.pivot != null) {
    if (!isObj(item.pivot) || !Array.isArray(item.pivot.cards) || !item.pivot.cards.length) add('pivot', 'pivot', 'needs cards: [the load-bearing card ids]');
    else {
      for (const id of item.pivot.cards) {
        if (!n.cards.some((c) => c.id === id)) add('pivot-unknown', 'pivot.cards', `"${id}" is not a card id`);
        else if (isObj(item.answers) && item.answers[id] === 'irrelevant') add('pivot-irrelevant', 'pivot.cards', `"${id}" is keyed not relevant: it cannot hold the case up`);
      }
      if (item.pivot.feedback != null && !text(item.pivot.feedback).trim()) add('pivot-feedback', 'pivot.feedback', 'is empty');
      const relevant = n.cards.filter((c) => item.answers?.[c.id] === 'support' || item.answers?.[c.id] === 'against');
      if (relevant.length && relevant.every((c) => item.pivot.cards.includes(c.id))) add('pivot-all', 'pivot.cards', 'every relevant card is load-bearing: no pull can wobble, so the close cannot tell them apart', 'warn');
    }
  }
  for (const s of n.stakeholders) {
    if (s.cast == null) continue;
    if (typeof s.cast !== 'string' || !s.cast) add('cast', `stakeholders.${s.id}.cast`, 'must be a figure name');
    else if (Array.isArray(casts) && !casts.includes(s.cast)) add('cast', `stakeholders.${s.id}.cast`, `"${s.cast}" is not a figure (${casts.join(', ')})`);
  }
  if (item.vote != null && typeof item.vote !== 'boolean') add('vote', 'vote', 'must be true or false');
  if (item.confidence != null && typeof item.confidence !== 'boolean') add('confidence', 'confidence', 'must be true or false');
  // Teaching warnings.
  if (isObj(item.answers) && n.cards.length >= 2) {
    const used = new Set(n.cards.map((c) => item.answers[c.id]).filter(Boolean));
    if (used.size === 1) add('one-bin', 'answers', 'every card goes in one bin: there is nothing to weigh', 'warn');
  }
  if (n.skin === 'council' && !n.stakeholders.length) add('council-voiceless', 'stakeholders', 'a council hearing with no stakeholders: add 2-4 voices', 'warn');
  if (n.skin === 'case' && n.stakeholders.length) add('case-cast', 'stakeholders', 'stakeholders are only shown on the council skin', 'warn');
  if (n.skin === 'case' && item.vote === true) add('vote-case', 'vote', 'the vote is only shown on the council skin', 'warn');
  return P;
}
