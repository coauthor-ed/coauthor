/**
 * stepPlan.js - pure logic for two step-chain scaffolds (P-085 part B). No DOM, no store, no crypto.
 *
 * Part fields (step-chain only, lesson + practice only; assess runs the part as authored):
 *   modelSteps   [{ id, label: {en} }]  one per modelSolution line, same order: what each line does.
 *   orderGroups  [[id, id, ...]]        steps that may swap places (each group sits together in modelSteps).
 *   stepPlan     true | { decoys?: [{ id, label }] (max 2), orderAsk?: {en}, key? }
 *       Before the chain the learner orders the step cards (decoys can be left out). A wrong order gets
 *       orderAsk (or GENERIC_ASK) and one retry; then the right plan shows and the chain opens.
 *       Fades on calibration `stepplan` rows (by key, else item id): 2 right first tries in a row ->
 *       labels only (a read-only plan), 4 -> off; a miss puts the full ordering back.
 *   complete     { fade: "backward", key? }  (3+ model lines)
 *       Level 0 shows every model line but the last as worked lines; each right round hides one more
 *       line from the end; a miss steps back once. Read from calibration `complete` rows (by key, else
 *       item id + part id) plus the rounds in this mount (_round). It sets the part's `given`.
 * Order judging reuses core/metacog/chainOrder.js (scoreChain), after orderGroups are folded in.
 */
import { scoreChain } from '../../../../../core/metacog/chainOrder.js';

export const GENERIC_ASK = 'Which step needs a number you do not have yet?';
export const MAX_DECOYS = 2;
export const LABELS_AT = 2;
export const OFF_AT = 4;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const en = (v) => (typeof v === 'string' ? v : isObj(v) ? String(v.en ?? '') : '');

/** The part's step plan, normalised, or null (no stepPlan, no modelSteps, not a step-chain). */
export function planOf(part) {
  if (!part || part.shape !== 'step-chain' || !part.stepPlan) return null;
  const steps = (Array.isArray(part.modelSteps) ? part.modelSteps : [])
    .filter((s) => s && s.id != null).map((s) => ({ id: String(s.id), label: en(s.label) }));
  if (steps.length < 2) return null;
  const sp = isObj(part.stepPlan) ? part.stepPlan : {};
  const ids = new Set(steps.map((s) => s.id));
  const decoys = (Array.isArray(sp.decoys) ? sp.decoys : [])
    .filter((d) => d && d.id != null && !ids.has(String(d.id)))
    .slice(0, MAX_DECOYS).map((d) => ({ id: String(d.id), label: en(d.label ?? d.text), decoy: true }));
  const groups = (Array.isArray(part.orderGroups) ? part.orderGroups : [])
    .filter(Array.isArray).map((g) => g.map(String).filter((id) => ids.has(id))).filter((g) => g.length > 1);
  return { steps, decoys, groups, ask: en(sp.orderAsk) || GENERIC_ASK, key: typeof sp.key === 'string' ? sp.key : null };
}

/** The group key of each step id (a step outside every group is its own group). */
function groupKeys(plan) {
  const k = new Map(plan.steps.map((s) => [s.id, s.id]));
  plan.groups.forEach((g, i) => g.forEach((id) => k.set(id, `g${i}`)));
  return k;
}

/** Small seeded PRNG from a string (mulberry32 over a string hash; not crypto). */
function rngOf(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The cards in a seeded shuffle that never starts as the right plan. */
export function planCards(plan, seed = '') {
  const cards = [...plan.steps, ...plan.decoys];
  const r = rngOf(seed);
  for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  const stepsOnly = cards.filter((c) => !c.decoy).map((c) => c.id).join('|');
  if (stepsOnly === plan.steps.map((s) => s.id).join('|')) cards.push(cards.shift());
  return cards;
}

/**
 * Judge a placed order (ids; cards left out count as set aside). orderGroups: a swap inside a group
 * is still right. Returns { right, order, out, keptDecoys, missing }.
 */
export function judgePlan(plan, placed) {
  const model = plan.steps.map((s) => s.id);
  const decoyIds = new Set(plan.decoys.map((d) => d.id));
  const all = [...model, ...decoyIds];
  const order = (Array.isArray(placed) ? placed : []).map(String).filter((id) => all.includes(id));
  const out = all.filter((id) => !order.includes(id));
  const kept = order.filter((id) => !decoyIds.has(id));
  const gk = groupKeys(plan);
  const sameGroups = kept.length === model.length && kept.every((id, i) => gk.get(id) === gk.get(model[i]));
  const verdict = scoreChain(
    { items: plan.steps.map((s) => ({ id: s.id })), decoys: plan.decoys.map((d) => ({ id: d.id })), correctOrder: model },
    { order: sameGroups ? model : kept, out },
  );
  return {
    right: !!verdict.isCorrect && !order.some((id) => decoyIds.has(id)),
    order, out,
    keptDecoys: order.filter((id) => decoyIds.has(id)),
    missing: model.filter((id) => !order.includes(id)),
  };
}

/** The plan's fade from past rows (oldest first, { right }): 'full' | 'labels' | 'off'. */
export function planFade(rows) {
  let run = 0;
  for (const r of Array.isArray(rows) ? rows : []) run = r?.right ? run + 1 : 0;
  return run >= OFF_AT ? 'off' : run >= LABELS_AT ? 'labels' : 'full';
}

/** Whether a part runs the backward-fading completion (3+ model lines). */
export function completeOf(part) {
  if (!part || part.shape !== 'step-chain' || !isObj(part.complete) || part.complete.fade !== 'backward') return null;
  const model = Array.isArray(part.modelSolution) ? part.modelSolution.filter((l) => typeof l === 'string' && l.trim()) : [];
  if (model.length < 3) return null;
  return { model, key: typeof part.complete.key === 'string' ? part.complete.key : null, max: model.length - 1 };
}

/** The completion level from past rounds (oldest first, { right }): right +1 (to max), miss -1 (to 0). */
export function completeLevel(rows, max) {
  let lv = 0;
  for (const r of Array.isArray(rows) ? rows : []) lv = r?.right ? Math.min(max, lv + 1) : Math.max(0, lv - 1);
  return lv;
}

/** The worked lines at a level: all but the last (level + 1) model lines. */
export const givenAt = (model, level) => model.slice(0, Math.max(0, model.length - 1 - level));

/** The rows that belong to this part (calibration rows, oldest first, as Calibration.list gives them). */
export function rowsFor(rows, { itemId, partId, key }) {
  return (Array.isArray(rows) ? rows : [])
    .filter((r) => { const d = r?.data || r; return key ? d?.key === key : d?.itemId === itemId && (!partId || d?.partId === partId); })
    .map((r) => r.data || r);
}

/**
 * The item with each completion part's `given` set from its level ({ partId: level }); other parts
 * and every other field unchanged. A part without complete is returned as the same object.
 */
export function withCompletion(item, levels) {
  if (!item || !Array.isArray(item.parts)) return item;
  let changed = false;
  const parts = item.parts.map((p) => {
    const c = completeOf(p);
    if (!c) return p;
    changed = true;
    const { prefill, ...rest } = p;
    return { ...rest, given: givenAt(c.model, levels?.[p.id] ?? 0) };
  });
  return changed ? { ...item, parts } : item;
}

/**
 * Authoring problems for a part (mw-lint): [{ level: 'FAIL'|'WARN', rule, msg }].
 */
export function stepProblems(part) {
  const out = [];
  const add = (level, rule, msg) => out.push({ level, rule, msg });
  const chain = part?.shape === 'step-chain';
  const model = Array.isArray(part?.modelSolution) ? part.modelSolution : [];
  const has = (k) => part?.[k] !== undefined && part[k] !== false;
  if (!chain) {
    for (const k of ['modelSteps', 'stepPlan', 'complete', 'orderGroups']) if (has(k)) add('FAIL', 'steps-shape', `${k} is for step-chain parts only`);
    return out;
  }
  const steps = Array.isArray(part.modelSteps) ? part.modelSteps : null;
  if (has('modelSteps')) {
    if (!steps) add('FAIL', 'steps-shape', 'modelSteps must be a list of { id, label }');
    else {
      if (steps.length !== model.length) add('FAIL', 'steps-length', `modelSteps has ${steps.length} steps, modelSolution has ${model.length} lines (one step per line)`);
      const ids = steps.map((s) => (s && s.id != null ? String(s.id) : ''));
      if (ids.some((i) => !i) || new Set(ids).size !== ids.length) add('FAIL', 'steps-shape', 'modelSteps ids must be unique and not empty');
      for (const s of steps) if (!en(s?.label).trim()) add('FAIL', 'steps-shape', `modelSteps "${s?.id}" has no label.en`);
    }
  }
  const ids = new Set((steps || []).map((s) => String(s?.id)));
  if (has('orderGroups')) {
    const gs = Array.isArray(part.orderGroups) ? part.orderGroups : null;
    if (!gs || gs.some((g) => !Array.isArray(g) || g.length < 2)) add('FAIL', 'steps-groups', 'orderGroups must be a list of lists of 2+ step ids');
    else {
      const seen = new Set();
      const order = (steps || []).map((s) => String(s?.id));
      for (const g of gs) {
        for (const id of g) {
          if (!ids.has(String(id))) add('FAIL', 'steps-groups', `orderGroups names "${id}", not a modelSteps id`);
          if (seen.has(String(id))) add('FAIL', 'steps-groups', `orderGroups names "${id}" twice`);
          seen.add(String(id));
        }
        const at = g.map((id) => order.indexOf(String(id))).filter((i) => i >= 0).sort((a, b) => a - b);
        if (at.length && at[at.length - 1] - at[0] !== at.length - 1) add('FAIL', 'steps-groups', `orderGroups [${g.join(', ')}]: the steps must sit next to each other in modelSteps`);
      }
    }
  }
  if (has('stepPlan')) {
    if (!steps || steps.length < 2) add('FAIL', 'stepplan-steps', 'stepPlan needs modelSteps (2 or more)');
    const sp = isObj(part.stepPlan) ? part.stepPlan : {};
    if (part.stepPlan !== true && !isObj(part.stepPlan)) add('FAIL', 'stepplan-shape', 'stepPlan is true or an object');
    const decoys = sp.decoys === undefined ? [] : Array.isArray(sp.decoys) ? sp.decoys : null;
    if (!decoys) add('FAIL', 'stepplan-shape', 'stepPlan.decoys must be a list');
    else {
      if (decoys.length > MAX_DECOYS) add('FAIL', 'stepplan-decoys', `stepPlan has ${decoys.length} decoys: at most ${MAX_DECOYS}`);
      for (const d of decoys) {
        if (!d || d.id == null) add('FAIL', 'stepplan-shape', 'every stepPlan decoy needs an id');
        else if (ids.has(String(d.id))) add('FAIL', 'stepplan-decoys', `decoy "${d.id}" is a modelSteps id: a decoy must not be a real step`);
        if (!en(d?.label ?? d?.text).trim()) add('FAIL', 'stepplan-shape', `decoy "${d?.id}" has no label.en`);
        const twin = (steps || []).find((s) => en(s?.label).trim().toLowerCase() === en(d?.label ?? d?.text).trim().toLowerCase());
        if (twin) add('FAIL', 'stepplan-decoys', `decoy "${d?.id}" has the same label as step "${twin.id}"`);
      }
    }
    if (sp.orderAsk !== undefined && !en(sp.orderAsk).trim()) add('FAIL', 'stepplan-shape', 'stepPlan.orderAsk needs an en');
    if (sp.orderAsk === undefined) add('WARN', 'stepplan-ask', `stepPlan has no orderAsk: the generic "${GENERIC_ASK}" shows after a wrong order`);
  }
  if (has('complete')) {
    if (!isObj(part.complete) || part.complete.fade !== 'backward') add('FAIL', 'complete-shape', 'complete must be { fade: "backward" }');
    if (model.length < 3) add('FAIL', 'complete-short', `complete needs a step-chain with 3+ modelSolution lines (has ${model.length})`);
    if (part.given !== undefined || part.prefill !== undefined) add('WARN', 'complete-given', 'complete sets the worked lines itself: given / prefill are ignored in a lesson (assess still uses them)');
  }
  return out;
}
