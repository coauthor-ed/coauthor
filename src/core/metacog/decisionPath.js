/**
 * decisionPath.js - the pure model of decision-problem@1 (P-125). No DOM, no clock, no randomness.
 * The plugin (src/plugins/questions/decision-problem/v1/index.js) only draws and wires this.
 * The scene's physics comes in as an injected function: outcomeFn(params) -> object
 * (the scene's static outcome(), see src/simulations/base/SceneWorlds.js claimOf / truthOf).
 *
 * Item (DESIGN.md section 6):
 *   { type: 'decision-problem@1', id, title: { en }, stem: { en }, params: { ... },
 *     simulation?: { src, role? },
 *     steps: [{ id, part?, story?: { en }, ask: { en },
 *               options: [{ id, method, kind: 'right'|'trap'|'dead', label: { en },
 *                           work?: [{ en }],                     the worked lines: equation, values put in, each step, the result
 *                           result?: { en }, contradiction?: { en }, misconception?,
 *                           proveWith?: { <param>: value },     a world where a lucky trap fails
 *                           methodMark?: true }] }]             trap only: the first pick still earns the method half
 *     final: { ecf?: true, params?: { ... },                         fresh numbers for the answer (the same setup, a new world)
 *              stem?: { en },                                         the new givens ({{p.k}} = final world params)
 *              parts: [{ id, step, of, unit, tol, label: { en }, hints?: [{ en }], work?: [{ en }] }], units: [..] },
 *     whatIf?: { levers: [{ id, param, values: [..], unit?, label: { en } }], otherOption?, rowsPass1?: [key], rows?: [key] },
 *     method?: { en }, explanation?: { en } }
 * Learner numbers appear only as slots: {{p.k}} givens, {{truth.k}} / {{claim.k}} at the item params,
 * {{w.k}} / {{wtruth.k}} / {{wclaim.k}} in the option's proveWith world. Filled with fmtNum (up to 2 decimals).
 * In final.stem / parts[].hints / parts[].work, {{p.k}} and {{truth.k}} are the FINAL world (params + final.params).
 * A work line may carry `when: "key" | "!key"` (shown only when that world's truth has / lacks key), so the
 * working stays right in the worlds a what-if reaches. What-if opens only once every step is solved
 * (stepsDone); whatIfView() gives each step's right working in the what-if world with changed values marked.
 * Every learner string is markdown with $...$ maths (rendered by the shell's markdown renderer, sanitised there);
 * speakable() turns it into words for aria labels and announcements.
 *
 * State: { at, view: null|{ step, option }, reached: [stepId], picks: { stepId: [optionId] }, first: { stepId: optionId },
 *          pass: 1|2, final: null|{ values, marks, total, max, at }, finals: [..], whatIf: null|{ lever, value }|{ other }, seq }
 * Acts (reduce): { type: 'choose', step, option } | { type: 'continue' } | { type: 'back' } | { type: 'rollback', step }
 *   | { type: 'whatif', lever, value } | { type: 'whatif', other } | { type: 'whatifClose' } | { type: 'final', values }
 *   values: { <partId>: { value: number, unit: string } }.
 * An illegal act returns the SAME state object (a no-op). reduce never throws and never mutates.
 * Any path-moving act (choose, continue, rollback, final) closes the what-if tray.
 * rollback { step: 'final' } is allowed once every step is reached (the trail's Answer chip).
 *
 * Calibration rows (kind 'path', pathEvent): { questionId, act: 'choice'|'back'|'rollback'|'explore'|'final', seq, pass, ... }.
 * continue and whatifClose write no row; replay() rebuilds them (a later-step choice or a final implies continue).
 */

import { speakable } from '../speakable.js';

export const KINDS = ['right', 'trap', 'dead'];
export const SLOT_NS = ['p', 'truth', 'claim', 'w', 'wtruth', 'wclaim'];
export const LIMITS = { steps: [1, 5], options: [2, 4], parts: [1, 5], levers: [1, 4], leverValues: [2, 4], rows: [1, 3] };
export const MAX_STEPS_WARN = 4;
export const FINAL = 'final';

const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k);
export const text = (v, lang = 'en') => (v == null ? '' : typeof v === 'string' ? v : String(v[lang] ?? v.en ?? ''));

/** Up to 2 decimals (2 significant figures under 0.1), trailing zeros dropped; null/undefined -> '?'; booleans -> yes/no. */
export function fmtNum(v) {
  if (v == null) return '?';
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  const n = typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);
  if (!Number.isFinite(n)) return String(v);
  // under 0.1: 2 significant figures, so 0.005 s or 0.0125 does not print as 0 or 0.01 (P-144 sound/probability)
  const r = n !== 0 && Math.abs(n) < 0.1 ? Number(n.toPrecision(2)) : Math.round(n * 100) / 100;
  return String(Object.is(r, -0) ? 0 : r);
}

// ---------------------------------------------------------------- item access

const stepsOf = (item) => (Array.isArray(item?.steps) ? item.steps.filter((s) => isObj(s) && typeof s.id === 'string') : []);
export const stepIds = (item) => stepsOf(item).map((s) => s.id);
export const stepOf = (item, id) => stepsOf(item).find((s) => s.id === id) || null;
const optionsOf = (step) => (Array.isArray(step?.options) ? step.options.filter((o) => isObj(o) && typeof o.id === 'string') : []);
export const optionOf = (item, stepId, optionId) => optionsOf(stepOf(item, stepId)).find((o) => o.id === optionId) || null;
const partsOf = (item) => (Array.isArray(item?.final?.parts) ? item.final.parts.filter((p) => isObj(p) && typeof p.id === 'string') : []);
const leversOf = (item) => (Array.isArray(item?.whatIf?.levers) ? item.whatIf.levers.filter((l) => isObj(l) && typeof l.id === 'string') : []);
const indexOf = (item, id) => (id === FINAL ? stepIds(item).length : stepIds(item).indexOf(id));
const nextOf = (item, id) => { const ids = stepIds(item); const i = ids.indexOf(id); return i >= 0 && i + 1 < ids.length ? ids[i + 1] : FINAL; };
const paramsOf = (item, extra) => ({ ...(isObj(item?.params) ? item.params : {}), ...(isObj(extra) ? extra : {}) });
/** The answer's world: item params with final.params on top (the same setup, fresh numbers). */
export const finalParams = (item) => paramsOf(item, item?.final?.params);
const linesOf = (v) => (Array.isArray(v) ? v.filter((x) => isObj(x) || typeof x === 'string') : []);
const present = (v) => v !== null && v !== undefined && v !== false;
/**
 * A work line's optional `when`: "key" (the world's truth has key set: not null / false) or "!key" (it has not);
 * several joined by "&" must all hold ("!over & !stopsAt").
 * A line without `when` always shows. Lets one option's working cover the cases a what-if can reach
 * (the trolley stops on the patch, goes over the top) without wrong maths in either.
 */
export function lineHolds(line, truth) {
  const w = isObj(line) && typeof line.when === 'string' ? line.when.trim() : '';
  if (!w) return true;
  return w.split('&').map((x) => x.trim()).filter(Boolean).every((c) => {
    const neg = c.startsWith('!');
    const on = isObj(truth) && present(truth[neg ? c.slice(1) : c]);
    return neg ? !on : on;
  });
}
const kindOf = (item, view) => (view ? optionOf(item, view.step, view.option)?.kind ?? null : null);
const same = (a, b) => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)) : a === b || (Number.isFinite(Number(a)) && Number.isFinite(Number(b)) && a !== '' && b !== '' && a !== null && b !== null && Number(a) === Number(b)));

/** Tagged misconception ids of one step's options, unique, in option order. */
export function stepTests(item, stepId) {
  const out = [];
  for (const o of optionsOf(stepOf(item, stepId))) if (typeof o.misconception === 'string' && o.misconception && !out.includes(o.misconception)) out.push(o.misconception);
  return out;
}

/** outcomeFn wrapped: an object, or null when it throws / returns no object. */
export function safeOutcome(outcomeFn, params) {
  if (typeof outcomeFn !== 'function') return null;
  try {
    const r = outcomeFn(params);
    return isObj(r) ? r : null;
  } catch { return null; }
}
const truthAt = (fn, P) => { const q = { ...P }; delete q.method; delete q.from; return safeOutcome(fn, q); };
const claimAt = (fn, P, method) => { const q = { ...P, method }; delete q.from; return safeOutcome(fn, q); };
const isDead = (o) => isObj(o) && typeof o.dead === 'string';

// ---------------------------------------------------------------- slots

const SLOT_RE = /\{\{([^{}]*)\}\}/g;

/** Slots in one string: [{ raw, ns, key, ok }] (ok = a known namespace and a key). */
export function slotsOf(str) {
  const out = [];
  for (const m of String(str || '').matchAll(SLOT_RE)) {
    const inner = m[1].trim();
    const mm = /^([A-Za-z]+)\.([A-Za-z0-9_]+)$/.exec(inner);
    out.push(mm ? { raw: m[0], ns: mm[1], key: mm[2], ok: SLOT_NS.includes(mm[1]) } : { raw: m[0], ns: null, key: null, ok: false });
  }
  return out;
}

/** Is offset inside $...$ maths in str (an odd count of unescaped $ before it)? */
function inMathAt(str, offset) {
  let n = 0;
  for (let i = 0; i < offset; i++) if (str[i] === '$' && str[i - 1] !== '\\') n++;
  return n % 2 === 1;
}

/**
 * Fill {{ns.key}} slots from ctx { p, truth, claim, w, wtruth, wclaim }; a missing value prints '?'.
 * opts { base, mark }: a slot whose shown value differs from the same slot in the base ctx is returned
 * as mark(value, inMath) (the what-if view colours what changed).
 */
export function fillSlots(str, ctx = {}, opts = {}) {
  const missing = [];
  const src0 = String(str || '');
  const diff = isObj(opts.base) && typeof opts.mark === 'function';
  const out = src0.replace(SLOT_RE, (raw, inner, offset) => {
    const mm = /^\s*([A-Za-z]+)\.([A-Za-z0-9_]+)\s*$/.exec(inner);
    const src = mm && SLOT_NS.includes(mm[1]) ? ctx[mm[1]] : null;
    if (!mm || !isObj(src) || !own(src, mm[2]) || src[mm[2]] === undefined) { missing.push(raw); return '?'; }
    const val = fmtNum(src[mm[2]]);
    if (diff) {
      const b = opts.base[mm[1]];
      const was = isObj(b) && own(b, mm[2]) && b[mm[2]] !== undefined ? fmtNum(b[mm[2]]) : null;
      if (was !== val) return opts.mark(val, inMathAt(src0, offset));
    }
    return val;
  });
  return { text: out, missing };
}

/** The slot context of one option: item params (+ extra), truth, claim, and the proveWith world. */
export function optionContext(item, outcomeFn, stepId, optionId, params = null) {
  const opt = optionOf(item, stepId, optionId);
  const P = paramsOf(item, params);
  const ctx = { p: P, truth: truthAt(outcomeFn, P), claim: opt ? claimAt(outcomeFn, P, opt.method) : null };
  if (opt && isObj(opt.proveWith)) {
    ctx.w = { ...P, ...opt.proveWith };
    ctx.wtruth = truthAt(outcomeFn, ctx.w);
    ctx.wclaim = claimAt(outcomeFn, ctx.w, opt.method);
  }
  return ctx;
}

// ---------------------------------------------------------------- state + acts

export function initState(item) {
  const ids = stepIds(item);
  const picks = {};
  for (const id of ids) picks[id] = [];
  return { at: ids[0] ?? FINAL, view: null, reached: [], picks, first: {}, pass: 1, final: null, finals: [], whatIf: null, seq: 0 };
}

function cleanValues(item, values) {
  if (!isObj(values)) return null;
  const out = {};
  for (const p of partsOf(item)) {
    const v = values[p.id];
    const value = isObj(v) ? v.value : v;
    const n = typeof value === 'number' ? value : (typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN);
    const unit = isObj(v) && typeof v.unit === 'string' && v.unit ? v.unit : null;
    if (!Number.isFinite(n) || !unit) return null;
    out[p.id] = { value: n, unit };
  }
  return Object.keys(out).length ? out : null;
}

/** Every step solved: its right option is among the picks. What-if opens only then (it compares worlds, not methods). */
export const stepsDone = (item, state) => stepIds(item).length > 0 && stepsOf(item).every((s) => {
  const right = optionsOf(s).find((o) => o.kind === 'right');
  return !!right && (state?.picks?.[s.id] || []).includes(right.id);
});

/** Options the what-if tray may play at the current step: unpicked ones; in pass 1 only the wrong ones. */
export function otherOptions(item, state) {
  if (!state || state.at === FINAL) return [];
  const picked = state.picks?.[state.at] || [];
  return optionsOf(stepOf(item, state.at)).filter((o) => !picked.includes(o.id) && (state.pass !== 1 || o.kind !== 'right')).map((o) => o.id);
}

/**
 * reduce(item, state, act, { outcome?, assess? }) -> state. outcome scores a final (else the act's own
 * `result` { marks, total, max } is used, as replay passes it). assess: no rollback, no what-if.
 * act.seq (replay) sets the new seq; else seq + 1.
 */
export function reduce(item, state, act, opts = {}) {
  if (!isObj(state) || !isObj(act)) return state;
  const seq = Number.isFinite(act.seq) && act.seq > state.seq ? act.seq : state.seq + 1;
  const assess = !!opts.assess;
  switch (act.type) {
    case 'choose': {
      if (state.view || state.at !== act.step || act.step === FINAL) return state;
      const opt = optionOf(item, act.step, act.option);
      if (!opt) return state;
      const list = state.picks[act.step] || [];
      const first = state.pass === 1 && !own(state.first, act.step) ? { ...state.first, [act.step]: opt.id } : state.first;
      return {
        ...state, view: { step: act.step, option: opt.id }, whatIf: null, first, seq,
        picks: list.includes(opt.id) ? state.picks : { ...state.picks, [act.step]: [...list, opt.id] },
      };
    }
    case 'continue': {
      if (kindOf(item, state.view) !== 'right') return state;
      const step = state.view.step;
      const reached = state.reached.includes(step) ? state.reached : stepIds(item).filter((id) => id === step || state.reached.includes(id));
      return { ...state, reached, at: nextOf(item, step), view: null, whatIf: null, seq };
    }
    case 'back': {
      const k = kindOf(item, state.view);
      if (k !== 'trap' && k !== 'dead') return state;
      return { ...state, view: null, seq };
    }
    case 'rollback': {
      if (assess) return state;
      const t = act.step;
      const ok = t === FINAL ? stepIds(item).every((id) => state.reached.includes(id)) : !!stepOf(item, t) && (state.reached.includes(t) || state.at === t);
      if (!ok) return state;
      if (t === state.at && !state.view && !state.whatIf) return state;
      return { ...state, at: t, view: null, whatIf: null, seq };
    }
    case 'whatif': {
      if (assess || !stepsDone(item, state)) return state;
      let w = null;
      if (act.other != null) {
        if (!otherOptions(item, state).includes(act.other)) return state;
        w = { other: act.other };
      } else {
        const lv = leversOf(item).find((l) => l.id === act.lever);
        if (!lv || !Array.isArray(lv.values) || !lv.values.some((v) => same(v, act.value))) return state;
        w = { lever: lv.id, value: lv.values.find((v) => same(v, act.value)) };
      }
      if (state.whatIf && state.whatIf.other === w.other && state.whatIf.lever === w.lever && same(state.whatIf.value, w.value)) return state;
      return { ...state, whatIf: w, seq };
    }
    case 'whatifClose':
      return state.whatIf ? { ...state, whatIf: null, seq } : state;
    case 'final': {
      if (state.at !== FINAL) return state;
      const values = cleanValues(item, act.values);
      if (!values) return state;
      let sc = isObj(act.result) && Array.isArray(act.result.marks) ? act.result : null;
      if (!sc && typeof opts.outcome === 'function') sc = scoreFinal(item, opts.outcome, state, values);
      const rec = { values, marks: sc ? sc.marks : null, total: sc ? sc.total : null, max: sc ? sc.max : partsOf(item).length, at: seq };
      if (state.pass === 1) return { ...state, final: rec, pass: 2, whatIf: null, seq };
      return { ...state, finals: [...state.finals, rec], whatIf: null, seq };
    }
    default:
      return state;
  }
}

// ---------------------------------------------------------------- derived

/** The scene state (SceneWorlds 2.2) for a path state. opts: { play = true, prove = false } (prove plays the trap's proveWith world). */
export function sceneStateOf(item, state, { play = true, prove = false } = {}) {
  // While the learner types the answers (pass 1, nothing marked, no what-if) the scene shows the problem being
  // answered: the final world (its fresh numbers) at the first step, so no old run and no answer is on screen.
  const answering = state.at === FINAL && !state.final && !state.whatIf && !state.view;
  const upTo = answering ? (stepIds(item)[0] ?? 'end') : state.at === FINAL ? 'end' : state.at;
  // after the first answer is marked, the answer screen plays the final world (its fresh numbers);
  // an open what-if compares against the worked problem, so it plays that world beside the what-if run
  let params = (answering || (upTo === 'end' && state.final && !state.whatIf)) && isObj(item?.final?.params) ? finalParams(item) : paramsOf(item);
  let run = null;
  if (state.view) {
    const opt = optionOf(item, state.view.step, state.view.option);
    if (opt) {
      run = { method: opt.method };
      if (prove && isObj(opt.proveWith)) params = { ...params, ...opt.proveWith };
    }
  }
  let compare = null;
  if (state.whatIf) {
    if (state.whatIf.other != null) {
      const o = optionOf(item, state.at, state.whatIf.other);
      if (o) compare = { method: o.method };
    } else {
      const lv = leversOf(item).find((l) => l.id === state.whatIf.lever);
      if (lv) compare = { params: { ...paramsOf(item), [lv.param]: state.whatIf.value } };
    }
  }
  return { params, upTo, run, compare, play: !!play };
}

/**
 * The values the hidden scene summary may speak (P-136 item 3): [{ key, value, unit }] in the world the scene
 * shows. Only the asked keys (final.parts[].of) of solved steps; nothing while the answers are being typed;
 * every asked key once the first answer is marked. Never an asked value of a step not yet solved.
 */
export function summaryValues(item, outcomeFn, state, opts = {}) {
  if (!isObj(state)) return [];
  if (state.at === FINAL && !state.final && (!state.whatIf || !isObj(item?.final?.params))) return [];
  const S = sceneStateOf(item, state, { play: false });
  const truth = truthAt(outcomeFn, S.params) || {};
  const keys = [];
  for (const p of partsOf(item)) if ((state.final || state.reached.includes(p.step)) && typeof p.of === 'string' && !keys.includes(p.of)) keys.push(p.of);
  return keys.filter((k) => truth[k] != null && !isObj(truth[k])).map((k) => ({ key: k, value: truth[k], unit: unitOf(item, k, opts.units) }));
}

/** The step trail: [{ step, label, status: done|current|explored|locked, rollback }] plus the Answer chip. */
export function trail(item, state) {
  const out = stepIds(item).map((id, i) => {
    let status = 'locked';
    if (state.at === id) status = 'current';
    else if (state.reached.includes(id)) status = 'done';
    else if ((state.picks[id] || []).length) status = 'explored';
    return { step: id, label: { en: `Step ${i + 1}` }, status, rollback: status === 'done' };
  });
  const allReached = stepIds(item).every((id) => state.reached.includes(id));
  const fs = state.at === FINAL ? 'current' : state.final ? 'done' : allReached ? 'explored' : 'locked';
  out.push({ step: FINAL, label: { en: 'Answer' }, status: fs, rollback: fs !== 'current' && allReached });
  return out;
}

/** The end-screen tree: [{ step, part, reached, options: [{ id, kind, right, picked, first, explored, tryIt }] }]. */
export function pathMap(item, state) {
  return stepsOf(item).map((s) => {
    const picked = state.picks[s.id] || [];
    return {
      step: s.id, part: s.part ?? null, reached: state.reached.includes(s.id),
      options: optionsOf(s).map((o) => {
        const p = picked.includes(o.id);
        const first = state.first[s.id] === o.id;
        return { id: o.id, kind: o.kind, right: o.kind === 'right', picked: p, first, explored: p && !first, tryIt: !p && state.pass === 2 };
      }),
    };
  });
}

function unitOf(item, key, units) {
  if (isObj(units) && typeof units[key] === 'string') return units[key];
  const p = partsOf(item).find((x) => x.of === key);
  return p ? p.unit ?? null : null;
}

/**
 * One option's result view. opts: { lang, units: { key: unit }, pass } (pass 1: a right option shows no
 * final-asked key). Returns { step, option, kind, method, truth, claim, world, wtruth, wclaim, dead, shows, text, contradiction, missing }.
 */
export function resultOf(item, outcomeFn, step, option, params = null, opts = {}) {
  const opt = optionOf(item, step, option);
  if (!opt) return null;
  const lang = opts.lang || 'en';
  const ctx = optionContext(item, outcomeFn, step, option, params);
  const r = fillSlots(text(opt.result, lang), ctx);
  const c = fillSlots(text(opt.contradiction, lang), ctx);
  const work = linesOf(opt.work).filter((l) => lineHolds(l, ctx.truth)).map((l) => fillSlots(text(l, lang), ctx));
  const asked = new Set(partsOf(item).map((p) => p.of));
  const shows = [];
  const seen = new Set();
  for (const s of [...slotsOf(text(opt.result, lang)), ...slotsOf(text(opt.contradiction, lang))]) {
    if (!s.ok || s.ns === 'p' || s.ns === 'w') continue;
    const src = ctx[s.ns];
    if (!isObj(src) || !own(src, s.key)) continue;
    if (opt.kind === 'right' && opts.pass === 1 && asked.has(s.key)) continue;
    const k = `${s.ns}.${s.key}`;
    if (seen.has(k)) continue;
    seen.add(k);
    shows.push({ key: s.key, of: s.ns, value: src[s.key], unit: unitOf(item, s.key, opts.units) });
  }
  return {
    step, option, kind: opt.kind, method: opt.method ?? null,
    truth: ctx.truth, claim: ctx.claim, world: ctx.w || null, wtruth: ctx.wtruth || null, wclaim: ctx.wclaim || null,
    dead: isDead(ctx.claim) ? ctx.claim.dead : null,
    shows, text: r.text, contradiction: c.text, work: work.map((w) => w.text),
    missing: [...r.missing, ...c.missing, ...work.flatMap((w) => w.missing)],
  };
}

/**
 * The what-if tray rows: { keys, rows: [{ id: 'yours'|'this', label, dead, values: [{ key, value, unit }] }], others }
 * or null when no what-if is open. Pass 1: keys = whatIf.rowsPass1 (energies only) and others = wrong options only.
 */
export function compareRows(item, outcomeFn, state, opts = {}) {
  const others = otherOptions(item, state);
  if (!state?.whatIf || !isObj(item?.whatIf)) return null;
  const keys = (state.pass === 1 ? item.whatIf.rowsPass1 : item.whatIf.rows) || [];
  const P = paramsOf(item);
  const yours = truthAt(outcomeFn, P);
  let other = null;
  if (state.whatIf.other != null) {
    const o = optionOf(item, state.at, state.whatIf.other);
    other = o ? claimAt(outcomeFn, P, o.method) : null;
  } else {
    const lv = leversOf(item).find((l) => l.id === state.whatIf.lever);
    other = lv ? truthAt(outcomeFn, { ...P, [lv.param]: state.whatIf.value }) : null;
  }
  const row = (id, label, o) => ({
    id, label, dead: isDead(o) ? o.dead : null,
    values: keys.map((k) => ({ key: k, value: isObj(o) && !isDead(o) && own(o, k) ? o[k] : null, unit: unitOf(item, k, opts.units) })),
  });
  return { keys: [...keys], rows: [row('yours', { en: 'Your path' }, yours), row('this', { en: 'This path' }, other)], others };
}

/**
 * The what-if working (lever what-ifs only): per step, the right option's work lines filled in the what-if
 * world, each slot that differs from the item world passed through opts.mark(value, inMath); a line that
 * shows only in the what-if world (its `when` fails at the item params) is fresh: true. Per step also the
 * part's value in both worlds (was / now). Returns null when no lever what-if is open.
 * { lever, label, unit, was, value, steps: [{ step, ask, label, work: [{ text, fresh }], key, unit, was, now }] }
 */
export function whatIfView(item, outcomeFn, state, opts = {}) {
  const wi = state?.whatIf;
  if (!isObj(wi) || wi.lever == null) return null;
  const lv = leversOf(item).find((l) => l.id === wi.lever);
  if (!lv) return null;
  const lang = opts.lang || 'en';
  const P = paramsOf(item);
  const W = { ...P, [lv.param]: wi.value };
  const base = { p: P, truth: truthAt(outcomeFn, P) };
  const ctx = { p: W, truth: truthAt(outcomeFn, W) };
  if (!base.truth || !ctx.truth) return null;
  const parts = partsOf(item);
  const steps = stepsOf(item).map((s) => {
    const right = optionsOf(s).find((o) => o.kind === 'right');
    const part = parts.find((p) => p.step === s.id) || null;
    const work = linesOf(right?.work).filter((l) => lineHolds(l, ctx.truth))
      .map((l) => ({ text: fillSlots(text(l, lang), ctx, { base, mark: opts.mark }).text, fresh: !lineHolds(l, base.truth) }));
    const key = part?.of ?? null;
    return {
      step: s.id, ask: fillSlots(text(s.ask, lang), base).text, label: part ? fillSlots(text(part.label, lang), base).text : null,
      work, key, unit: part?.unit ?? null, was: key ? base.truth[key] ?? null : null, now: key ? ctx.truth[key] ?? null : null,
    };
  });
  return { lever: lv.id, label: text(lv.label, lang), unit: lv.unit ?? null, was: P[lv.param], value: wi.value, steps };
}

const near = (a, b, tol) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= tol + 1e-9;

// ---------------------------------------------------------------- stem view (P-152)
/*
 * A readable stem. Option 1 (markdown): stem.en = scene sentences, a "- label: {{p.x}} unit" list, an assumption
 * line, a "> **Symbols:**" note; no ask (the plugin draws Find from final.parts[].label). Option 3 (fields):
 * given: [{ param? | value?: { en }, label: { en }, unit? }], assume?: { en }, symbols?: [{ sym, meaning: { en } }];
 * stem.en is then the scene only. Number chips: every filled numeric {{p.k}} outside $...$ becomes
 * <span class="dp-n">v</span>; a value that differs from the first world adds class dp-n-chg and a visually
 * hidden " (new)" (span.dp-n-sr). The classes are styled by markdown-renderer (only this plugin writes them).
 * Aria text keeps using the plain fill + speakable(): no markup there.
 */
/** Legacy guard: the stem already carries its own ask ("Find (a) ..." / a "Find" line): no Find list is drawn. */
export const FIND_RE = [/(^|\n)\s*(\*\*)?Find\b/, /\bFind \(a\)/];
export const hasInlineFind = (item, lang = 'en') => { const s = text(item?.stem, lang); return FIND_RE.some((r) => r.test(s)); };

const isNumVal = (v) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)));
/** One number chip (markdown-safe HTML; val is fmtNum output of a number, so digits, sign and point only). */
export function chipNum(val, changed = false) {
  const v = String(val).replace(/[^0-9eE.+-]/g, '');
  return changed ? `<span class="dp-n dp-n-chg">${v}<span class="dp-n-sr"> (new)</span></span>` : `<span class="dp-n">${v}</span>`;
}
/**
 * Fill slots with number chips: each numeric {{p.k}} outside $...$ (in ctx.p) is chipped; with base ({ p }) a
 * value that differs from base.p is marked changed. Other namespaces, maths and non-numbers fill as fillSlots does.
 */
export function chipSlots(str, ctx = {}, base = null) {
  const src0 = String(str || '');
  return src0.replace(SLOT_RE, (raw, inner, offset) => {
    const mm = /^\s*([A-Za-z]+)\.([A-Za-z0-9_]+)\s*$/.exec(inner);
    const src = mm && SLOT_NS.includes(mm[1]) ? ctx[mm[1]] : null;
    if (!mm || !isObj(src) || !own(src, mm[2]) || src[mm[2]] === undefined) return '?';
    const val = fmtNum(src[mm[2]]);
    if (mm[1] !== 'p' || !isNumVal(src[mm[2]]) || inMathAt(src0, offset)) return val;
    const b = isObj(base?.p) && own(base.p, mm[2]) ? fmtNum(base.p[mm[2]]) : null;
    return chipNum(val, !!base && b !== val);
  });
}

// "- label: {{p.x}} unit" (option 1 givens list line)
const GIVEN_LINE = /^\s*[-*+]\s+(.*?):\s*\{\{\s*p\.([A-Za-z0-9_]+)\s*\}\}\s*(.*?)\s*$/;
/**
 * The givens in a world ('first' = item params, 'final' = params + final.params):
 * [{ param|null, label, unit, value, fixed|null, was, changed }] (label / unit / fixed are markdown).
 * Option 3: from item.given. Option 1: parsed from "- label: {{p.x}} unit" lines of stem (first) or of
 * final.stem when present (final). changed: the final value differs from the first (fmtNum).
 */
export function givensOf(item, world = 'first', opts = {}) {
  const lang = opts.lang || 'en';
  const P = paramsOf(item);
  const W = world === 'final' ? finalParams(item) : P;
  const row = (param, label, unit, fixed = null) => {
    const has = param != null && own(W, param);
    const value = has ? W[param] : null;
    const was = param != null && own(P, param) ? P[param] : null;
    return { param, label, unit, value, fixed, was, changed: world === 'final' && has && fmtNum(value) !== fmtNum(was) };
  };
  if (Array.isArray(item?.given) && item.given.length) {
    return item.given.filter(isObj).map((g) => (typeof g.param === 'string'
      ? row(g.param, text(g.label, lang), typeof g.unit === 'string' ? g.unit : '')
      : row(null, text(g.label, lang), typeof g.unit === 'string' ? g.unit : '', text(g.value, lang))));
  }
  const src = world === 'final' && text(item?.final?.stem, lang).trim() ? text(item.final.stem, lang) : text(item?.stem, lang);
  const out = [];
  for (const line of src.split('\n')) {
    const m = GIVEN_LINE.exec(line);
    if (m) out.push(row(m[2], m[1], m[3]));
  }
  return out;
}

/** The givens as a markdown list with number chips (changed ones marked in the final world). */
export function givensText(item, world = 'first', opts = {}) {
  const rows = givensOf(item, world, opts);
  const ctx = { p: world === 'final' ? finalParams(item) : paramsOf(item) };
  const base = world === 'final' ? { p: paramsOf(item) } : null;
  return rows.map((r) => {
    const lab = chipSlots(r.label, ctx, base);
    const unit = r.unit ? ` ${chipSlots(r.unit, ctx, base)}` : '';
    if (r.param == null) return `- ${lab}: ${chipSlots(r.fixed || '', ctx, base)}${unit}`;
    const v = isNumVal(r.value) ? chipNum(fmtNum(r.value), r.changed) : fmtNum(r.value);
    return `- ${lab}: ${v}${unit}`;
  }).join('\n');
}

/**
 * The Find list: one row per final part, label filled (first world unless opts.world 'final'), done when the
 * part's step is solved (its right option picked). [] when the stem carries its own ask (legacy guard).
 */
export function findList(item, state = null, opts = {}) {
  const lang = opts.lang || 'en';
  if (hasInlineFind(item, lang)) return [];
  const ctx = { p: opts.world === 'final' ? finalParams(item) : paramsOf(item) };
  return partsOf(item).map((p) => {
    const s = stepOf(item, p.step);
    const right = optionsOf(s).find((o) => o.kind === 'right');
    const done = !!right && (state?.picks?.[p.step] || []).includes(right.id);
    return { part: p.id, step: p.step, label: chipSlots(text(p.label, lang), ctx), done };
  });
}

// "> **Symbols:** ..." (option 1 symbols note): a blockquote whose first line opens with a bold Symbols label.
const SYM_NOTE = /^\s*>\s*\*\*Symbols:?\*\*:?\s*/;
/**
 * Split an option-1 stem's symbols note off: { body, note }. note = the blockquote text after the label (its
 * lines joined, ">" marks dropped), '' when the stem has none; body = the stem without that blockquote.
 */
export function splitSymbolsNote(md) {
  const lines = String(md || '').split('\n');
  const i = lines.findIndex((l) => SYM_NOTE.test(l));
  if (i < 0) return { body: String(md || ''), note: '' };
  let j = i + 1;
  while (j < lines.length && /^\s*>/.test(lines[j])) j++;
  const note = lines.slice(i, j).map((l, k) => (k ? l.replace(/^\s*>\s?/, '') : l.replace(SYM_NOTE, ''))).join('\n').trim();
  const body = [...lines.slice(0, i), ...lines.slice(j)].join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { body, note };
}

/**
 * Everything the stem area draws, in order: { scene, givens, assume, find, symbols, symbolsNote, structured }.
 * scene: stem markdown with chips (option 1 holds its own list); givens: option 3 markdown list ('' for option 1);
 * assume: markdown ('' when none); symbols: [{ sym, meaning }]; find: findList rows; symbolsNote: an option-1
 * stem's "> **Symbols:**" note text (markdown, chips), taken out of scene so it folds like symbols ('' when none).
 */
export function stemView(item, state = null, opts = {}) {
  const lang = opts.lang || 'en';
  const structured = Array.isArray(item?.given) && item.given.length > 0;
  const ctx = { p: paramsOf(item) };
  const sn = structured ? { body: text(item?.stem, lang), note: '' } : splitSymbolsNote(text(item?.stem, lang));
  return {
    structured,
    scene: chipSlots(sn.body, ctx),
    symbolsNote: sn.note ? chipSlots(sn.note, ctx) : '',
    givens: structured ? givensText(item, 'first', opts) : '',
    assume: chipSlots(text(item?.assume, lang), ctx),
    symbols: (Array.isArray(item?.symbols) ? item.symbols : []).filter((s) => isObj(s) && typeof s.sym === 'string')
      .map((s) => ({ sym: s.sym, meaning: chipSlots(text(s.meaning, lang), ctx) })),
    find: findList(item, state, opts),
  };
}

/**
 * The answer stage's new numbers (markdown with chips, changed values marked), or '' when the final world has
 * no new numbers. final.stem wins ({{truth.k}} from outcomeFn in the final world); else, for an option-3 item with final.params, the given list again.
 */
export function finalStemText(item, outcomeFn = null, opts = {}) {
  const lang = opts.lang || 'en';
  const fs = text(item?.final?.stem, lang);
  const FP = finalParams(item);
  if (fs.trim()) return chipSlots(fs, { p: FP, truth: (outcomeFn && truthAt(outcomeFn, FP)) || {} }, { p: paramsOf(item) });
  if (Array.isArray(item?.given) && item.given.length && isObj(item?.final?.params) && Object.keys(item.final.params).length) return givensText(item, 'final', opts);
  return '';
}

// ---------------------------------------------------------------- units (P-136 item 2)

/**
 * Unit families: factor = how many of the family's base unit one unit is (1 km/h = 1/3.6 m/s). An answer in
 * another unit of the part's family is converted to the part's unit and scored as if typed in it; a unit of
 * another family (or an unknown unit) is wrong-unit. Units are written as in final.units ("m/s^2", "km/h").
 */
export const UNIT_FAMILIES = Object.freeze({
  speed: Object.freeze({ 'm/s': 1, 'km/h': 1 / 3.6 }),
  length: Object.freeze({ m: 1, km: 1000, cm: 0.01, mm: 0.001, um: 1e-6, '\u00b5m': 1e-6 }),
  area: Object.freeze({ 'm^2': 1, 'cm^2': 1e-4, 'mm^2': 1e-6, 'km^2': 1e6, ha: 1e4 }),
  volume: Object.freeze({ 'm^3': 1, 'cm^3': 1e-6, 'mm^3': 1e-9, L: 1e-3, mL: 1e-6, kL: 1 }),
  power: Object.freeze({ W: 1, kW: 1000 }),
  money: Object.freeze({ Rs: 1, '\u20b9': 1 }),
  time: Object.freeze({ s: 1, min: 60, h: 3600 }),
  energy: Object.freeze({ J: 1, kJ: 1000 }),
  force: Object.freeze({ N: 1, kN: 1000 }),
  mass: Object.freeze({ kg: 1, g: 0.001 }),
  acceleration: Object.freeze({ 'm/s^2': 1 }),
});
/**
 * The unitless part (a probability, a ratio, a count with no unit word): unit "none". It is never shown as a chip
 * or after a number; a part whose only unit is "none" has no unit row and needs no tap (P-144).
 */
export const NO_UNIT = 'none';
/** The family name of a unit, or null. */
export function unitFamily(u) {
  if (typeof u !== 'string') return null;
  for (const [name, f] of Object.entries(UNIT_FAMILIES)) if (own(f, u)) return name;
  return null;
}
/** value in unit `from` as unit `to` (same family), else null. The same unit returns the value as it is. */
export function convertUnit(value, from, to) {
  const n = Number(value);
  if (!Number.isFinite(n) || typeof from !== 'string' || typeof to !== 'string') return null;
  if (from === to) return n;
  const fam = unitFamily(to);
  if (!fam || unitFamily(from) !== fam) return null;
  const F = UNIT_FAMILIES[fam];
  return (n * F[from]) / F[to];
}
/** The unit chips one part offers: part.units when set, else final.units (every part shares one row). */
export function partUnits(item, part) {
  if (Array.isArray(part?.units) && part.units.length) return part.units.filter((u) => typeof u === 'string' && u);
  return Array.isArray(item?.final?.units) ? item.final.units.filter((u) => typeof u === 'string' && u) : [];
}
/**
 * A label used mid-sentence ("Change the mass, ..."): only its first plain-text character is lower-cased, and only
 * when it starts a capitalised word ("Mass" -> "mass"; "KE", "$F_w$", "$K$ left" stay as written: maths never changes).
 */
export function midSentence(label) {
  const s = String(label ?? '');
  return /^[A-Z](?![A-Z])/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
}
/** A unit as display markdown: "m/s^2" -> "$\mathrm{m/s}^{2}$" (rendered as maths); a unit with no power as it is. */
export function unitText(u) {
  if (u === NO_UNIT) return 'no unit';
  if (u === 'um') return '\u00b5m';
  const s = String(u ?? '');
  const m = /^([^^]+)\^\{?(-?\d+)\}?$/.exec(s);
  return m ? `$\\mathrm{${m[1]}}^{${m[2]}}$` : s;
}
/** A number and its unit as display markdown ("2 $\mathrm{m/s}^{2}$"); '?' for no value. */
export const valueText = (v, u) => (v == null ? '?' : `${fmtNum(v)}${u && u !== NO_UNIT ? ` ${unitText(u)}` : ''}`);
/** A learner's { value, unit } in the part's unit: { value, converted } (converted: another unit of the family), or null (wrong family / no unit). */
function inPartUnit(v, partUnit) {
  if (!isObj(v) || typeof v.unit !== 'string') return null;
  const x = convertUnit(v.value, v.unit, partUnit);
  return x == null ? null : { value: x, converted: v.unit !== partUnit };
}
/** Significant figures and decimals of a typed number as String() writes it: 47 -> {sig 2, dec 0}, 0.050 -> {sig 2, dec 2}. */
function digitsOf(n) {
  const str = String(Math.abs(n));
  if (/e/i.test(str)) return { sig: 0, dec: 0 };
  const [int, frac = ''] = str.split('.');
  const dec = frac.length;
  const all = (int + frac).replace(/^0+/, '');
  return { sig: frac ? all.length : all.replace(/0+$/, '').length, dec };
}
/**
 * Does a learner's { value, unit } match target (in partUnit, tol in partUnit)? -> null | { rounded }.
 * Same unit: |value - target| <= tol. Another unit of the family (P-136 D6): the target and tol are converted into
 * the learner's unit; it also matches when the learner gave >= 2 significant figures and the converted target
 * rounded to the learner's decimals is the typed number (47 km/h for 46.8 km/h = 13 m/s): rounded true.
 */
function answerMatch(v, partUnit, target, tol) {
  const x = inPartUnit(v, partUnit);
  const t = Number(target);
  if (!x || !Number.isFinite(t)) return null;
  if (!x.converted) return near(x.value, t, tol) ? { rounded: false } : null;
  const tT = convertUnit(t, partUnit, v.unit);
  const tolT = Math.abs(convertUnit(tol, partUnit, v.unit) ?? 0);
  if (near(v.value, tT, tolT)) return { rounded: false };
  const { sig, dec } = digitsOf(v.value);
  if (sig >= 2 && dec <= 6) {
    const k = 10 ** dec;
    if (Math.abs(Math.round(tT * k) / k - v.value) < 1e-9 * Math.max(1, Math.abs(v.value))) return { rounded: true };
  }
  return null;
}

/**
 * CBSE marks: per part method 1/2 (the first pass-1 pick at the part's step is the right option, or a
 * methodMark trap) + answer 1/2 (|value - truth| <= tol, absolute, in the part's unit; an answer in another unit
 * of the same family is converted first, UNIT_FAMILIES). ECF (final.ecf):
 * a part is also right against outcome({ ...params, from: { <previous part's key>: <learner's value> } }).
 */
export function scoreFinal(item, outcomeFn, state, values) {
  const parts = partsOf(item);
  const vals = cleanValues(item, values) || {};
  const P = finalParams(item);
  const truth = truthAt(outcomeFn, P) || {};
  const marks = [];
  let total = 0;
  parts.forEach((p, i) => {
    const firstId = state?.first?.[p.step];
    const fo = firstId ? optionOf(item, p.step, firstId) : null;
    const method = fo && (fo.kind === 'right' || (fo.kind === 'trap' && fo.methodMark === true)) ? 0.5 : 0;
    const v = vals[p.id];
    const tol = Number.isFinite(Number(p.tol)) ? Number(p.tol) : 0;
    let answer = 0; let ecf = false;
    const x = inPartUnit(v, p.unit);
    if (x) {
      if (answerMatch(v, p.unit, truth[p.of], tol)) answer = 0.5;
      else if (item?.final?.ecf && i > 0) {
        const prev = parts[i - 1];
        const pv = inPartUnit(vals[prev.id], prev.unit);
        if (pv && Number.isFinite(pv.value)) {
          const alt = safeOutcome(outcomeFn, { ...P, from: { [prev.of]: pv.value } });
          if (alt && answerMatch(v, p.unit, alt[p.of], tol)) { answer = 0.5; ecf = true; }
        }
      }
    }
    total += method + answer;
    marks.push({ part: p.id, method, answer, ecf });
  });
  const max = parts.length;
  return { marks, total, max, score: max ? total / max : 0, isCorrect: max > 0 && total === max };
}

/**
 * The answer step's coaching, in the final world. -> { stem, parts: [{ part, label, hints: [str], work: [str],
 * diag: null | { kind: 'right'|'ecf'|'unit'|'convert'|'method'|'slip'|'blank', option?, label?, why?, want, got,
 *   unit, typed, typedUnit, converted, as?, asValue?, rounded?, asTyped? } }] }. got is in the part's unit (converted from typedUnit when
 *   that is another unit of the family: converted true). 'unit': the typed number is the answer, under another unit
 *   chip. 'convert': the typed number is the answer in another unit of the family (as), under the wrong chip.
 * diag needs values (after marking): a wrong number that equals what a trap option at the part's step gives
 * in the final world names that method ('method'); else 'slip' (check the arithmetic against the working).
 */
export function finalView(item, outcomeFn, values = null, opts = {}) {
  const lang = opts.lang || 'en';
  const FP = finalParams(item);
  const truth = truthAt(outcomeFn, FP) || {};
  const ctx = { p: FP, truth };
  const fill = (v) => fillSlots(text(v, lang), ctx).text;
  const vals = isObj(values) ? values : {};
  const parts = partsOf(item);
  return {
    stem: fill(item?.final?.stem),
    parts: parts.map((p, i) => {
      const out = { part: p.id, label: fill(p.label), hints: linesOf(p.hints).map(fill), work: linesOf(p.work).filter((l) => lineHolds(l, truth)).map(fill), diag: null };
      if (!values) return out;
      const v = vals[p.id];
      const want = truth[p.of];
      const tol = Number.isFinite(Number(p.tol)) ? Number(p.tol) : 0;
      const n = isObj(v) ? Number(v.value) : NaN;
      const typed = Number.isFinite(n) ? n : null;
      const x = typed == null ? null : inPartUnit(v, p.unit);
      const got = x ? x.value : typed;
      const typedUnit = isObj(v) && typeof v.unit === 'string' ? v.unit : null;
      const d = { want, got, unit: p.unit, typed, typedUnit, converted: !!x?.converted };
      const hit = typed == null ? null : answerMatch(v, p.unit, want, tol);
      if (typed == null) out.diag = { kind: 'blank', ...d };
      else if (hit) out.diag = { kind: 'right', ...d, rounded: hit.rounded, asTyped: x?.converted ? convertUnit(want, p.unit, typedUnit) : null };
      else if (near(typed, Number(want), tol)) out.diag = { kind: 'unit', ...d };   // the number of the part's unit, under another unit chip
      else {
        // the answer in another unit of the family, under the part's chip (46.8 typed for 13 m/s, chip m/s)
        const fam = UNIT_FAMILIES[unitFamily(p.unit)] || {};
        for (const u2 of Object.keys(fam)) {
          if (u2 === p.unit || u2 === typedUnit) continue;
          const w2 = convertUnit(want, p.unit, u2);
          const t2 = Math.abs(convertUnit(tol, p.unit, u2) ?? 0);
          if (w2 != null && near(typed, w2, t2)) { out.diag = { kind: 'convert', as: u2, asValue: w2, ...d }; break; }
        }
      }
      if (!out.diag) {
        if (item?.final?.ecf && i > 0) {
          const prev = parts[i - 1];
          const pv = inPartUnit(vals[prev.id], prev.unit);
          const alt = pv && Number.isFinite(pv.value) ? safeOutcome(outcomeFn, { ...FP, from: { [prev.of]: pv.value } }) : null;
          if (x && alt && answerMatch(v, p.unit, alt[p.of], tol)) out.diag = { kind: 'ecf', ...d };
        }
        if (!out.diag) {
          for (const o of optionsOf(stepOf(item, p.step))) {
            if (o.kind === 'right') continue;
            const cl = claimAt(outcomeFn, FP, o.method);
            if (cl && !isDead(cl) && near(got, Number(cl[p.of]), tol)) {
              out.diag = { kind: 'method', option: o.id, label: fill(o.label), why: fillSlots(text(o.result, lang), { p: FP, truth, claim: cl }).text, ...d };
              break;
            }
          }
        }
        if (!out.diag) out.diag = { kind: 'slip', ...d };
      }
      return out;
    }),
  };
}

/**
 * One part's coaching line after marking (markdown, units via unitText), from finalView's diag. A right answer in
 * an equivalent unit says so ("46.8 km/h is 13 m/s: right."); only a wrong number is told to check its working.
 */
export function coachLine(d) {
  if (!isObj(d)) return '';
  const V = valueText;
  const tu = d.typedUnit;
  switch (d.kind) {
    case 'right':
      if (d.converted && d.rounded) return `${V(d.typed, tu)} is ${V(d.want, d.unit)}: right. Exactly it is ${V(d.asTyped, tu)}, and you rounded it to ${fmtNum(d.typed)}.`;
      return d.converted ? `${V(d.typed, tu)} is ${V(d.want, d.unit)}: right.` : `Right: ${V(d.want, d.unit)}.`;
    case 'unit': {
      const c = convertUnit(d.typed, tu, d.unit);
      return c != null
        ? `The number is right for ${unitText(d.unit)}, but you picked ${unitText(tu)}: ${V(d.typed, tu)} is ${V(c, d.unit)}. The answer is ${V(d.want, d.unit)}.`
        : `The number is right, but the unit is ${unitText(d.unit)}, not ${tu ? unitText(tu) : 'blank'}.`;
    }
    case 'convert': return `Your ${fmtNum(d.typed)} is the answer in ${unitText(d.as)}, but you picked ${unitText(tu)}. ${V(d.want, d.unit)} is ${V(d.asValue, d.as)}: pick the unit your number is in.`;
    case 'ecf': return `Not ${V(d.want, d.unit)}, but it follows correctly from your earlier answer, so the answer mark stands.`;
    case 'method': return `Your ${V(d.typed, tu)} is what this method gives: ${d.label}. ${d.why} The answer is ${V(d.want, d.unit)}.`;
    case 'blank': return `No number. The answer is ${V(d.want, d.unit)}.`;
    default: return d.converted
      ? `You wrote ${V(d.typed, tu)}, which is ${V(d.got, d.unit)}. The answer is ${V(d.want, d.unit)}. Check each line of your working against the one below.`
      : `The answer is ${V(d.want, d.unit)}; you wrote ${V(d.typed, tu)}. Check each line of your working against the one below.`;
  }
}

/**
 * Why a part lost its method half (P-136 item 7): markdown naming the first pass-1 pick at the part's step,
 * or '' when the method half was earned. opts.fill(str) fills the label's slots (the plugin's params).
 */
export function methodNote(item, state, partId, opts = {}) {
  const p = partsOf(item).find((x) => x.id === partId);
  if (!p) return '';
  const i = stepIds(item).indexOf(p.step);
  const first = state?.first?.[p.step];
  const o = first ? optionOf(item, p.step, first) : null;
  if (o && (o.kind === 'right' || (o.kind === 'trap' && o.methodMark === true))) return '';
  const where = `step ${i + 1}`;
  if (!o) return `No method mark: you did not pick a method at ${where}.`;
  const fill = typeof opts.fill === 'function' ? opts.fill : (x) => x;
  const word = o.kind === 'dead' ? 'a dead end' : 'a trap';
  return `No method mark: your first pick at ${where} was ${word}, "${fill(text(o.label, opts.lang || 'en'))}". The method half goes to the first pick only.`;
}

// speakable() lives in core/speakable.js (the announcer uses it too); re-exported here for the plugin and tests.
export { speakable };

/** Fork / record signal: { selectedOptionId (first pick at the first step), misconception (first tagged wrong first pick) }. */
export function signalOf(item, state) {
  const ids = stepIds(item);
  let misconception = null;
  for (const id of ids) {
    const o = optionOf(item, id, state?.first?.[id]);
    if (o && o.kind !== 'right' && typeof o.misconception === 'string' && o.misconception) { misconception = o.misconception; break; }
  }
  return { selectedOptionId: state?.first?.[ids[0]] ?? null, misconception };
}

// ---------------------------------------------------------------- events + replay

/**
 * The calibration row data for one act (kind 'path', ref = question id), or null when the act changed
 * nothing or writes no row (continue, whatifClose). opts.questionKey is copied when given.
 */
export function pathEvent(item, prev, next, act, opts = {}) {
  if (!isObj(act) || !isObj(prev) || !isObj(next) || prev === next) return null;
  const base = { questionId: item?.id ?? null, seq: next.seq, pass: prev.pass };
  if (typeof opts.questionKey === 'string' && opts.questionKey) base.questionKey = opts.questionKey;
  switch (act.type) {
    case 'choose': {
      const o = optionOf(item, act.step, act.option);
      const d = { ...base, act: 'choice', step: act.step, option: act.option, kind: o?.kind ?? null, first: prev.pass === 1 && !own(prev.first, act.step), tests: stepTests(item, act.step) };
      if (o && typeof o.misconception === 'string' && o.misconception) d.misconception = o.misconception;
      return d;
    }
    case 'back': return { ...base, act: 'back', step: prev.view?.step ?? null, option: prev.view?.option ?? null };
    case 'rollback': return { ...base, act: 'rollback', step: act.step, from: prev.at };
    case 'whatif': {
      const w = next.whatIf || {};
      return w.other != null ? { ...base, act: 'explore', step: next.at, other: w.other } : { ...base, act: 'explore', step: next.at, lever: w.lever, value: w.value };
    }
    case 'final': {
      const f = prev.pass === 1 ? next.final : next.finals[next.finals.length - 1];
      if (!f) return null;
      return { ...base, act: 'final', values: f.values, marks: f.marks, total: f.total, max: f.max };
    }
    default: return null;
  }
}

const rowData = (e) => {
  if (!isObj(e)) return null;
  if (isObj(e.data)) return e.kind && e.kind !== 'path' ? null : e.data;
  return typeof e.act === 'string' ? e : null;
};

/**
 * Rebuild the path state from stored 'path' rows (calibration rows or bare data objects), applied in
 * data.seq order. A row of another question (data.questionId) is skipped. continue is implied by a
 * choice on a later step or by a final. seq resumes from the last row, so acts after a reload keep order.
 * The what-if tray is never restored (it opens closed). opts: { outcome } scores a final row that carries no marks.
 */
export function replay(item, events, opts = {}) {
  const rows = (events || []).map(rowData).filter((d) => d && (d.questionId == null || item?.id == null || d.questionId === item.id));
  const order = rows.map((d, i) => ({ d, i })).sort((a, b) => {
    const sa = Number.isFinite(a.d.seq) ? a.d.seq : Infinity; const sb = Number.isFinite(b.d.seq) ? b.d.seq : Infinity;
    return sa - sb || a.i - b.i;
  }).map((x) => x.d);
  let s = initState(item);
  for (const d of order) {
    for (let guard = 0; guard < 8; guard++) {
      if (!s.view || kindOf(item, s.view) !== 'right') break;
      const later = d.act === 'final' || (d.act === 'choice' && indexOf(item, d.step) > indexOf(item, s.view.step));
      if (!later) break;
      s = reduce(item, s, { type: 'continue' });
    }
    const seq = Number.isFinite(d.seq) ? d.seq : undefined;
    let act = null;
    if (d.act === 'choice') act = { type: 'choose', step: d.step, option: d.option };
    else if (d.act === 'back') act = { type: 'back' };
    else if (d.act === 'rollback') act = { type: 'rollback', step: d.step };
    else if (d.act === 'explore') act = d.other != null ? { type: 'whatif', other: d.other } : { type: 'whatif', lever: d.lever, value: d.value };
    else if (d.act === 'final') act = { type: 'final', values: d.values, result: Array.isArray(d.marks) ? { marks: d.marks, total: d.total, max: d.max } : null };
    if (act) s = reduce(item, s, { ...act, seq }, { outcome: opts.outcome });
    if (seq != null && seq > s.seq) s = { ...s, seq };
  }
  if (s.whatIf) s = { ...s, whatIf: null };
  return s;
}

/** getState payload: { v: 1, acts: [...] } (the acts the plugin applied, in order). */
export const responseOf = (acts) => ({ v: 1, acts: (Array.isArray(acts) ? acts : []).filter(isObj).map((a) => ({ ...a })) });

/** setState: the path state from a responseOf payload, or null when it is not one. opts: { outcome, assess }. */
export function restore(item, resp, opts = {}) {
  if (!isObj(resp) || resp.v !== 1 || !Array.isArray(resp.acts)) return null;
  let s = initState(item);
  for (const a of resp.acts) s = reduce(item, s, a, opts);
  return s;
}

// ---------------------------------------------------------------- lint core

const sl0 = (str, ns) => slotsOf(str).some((s) => s.ns === ns);
const LEARNER_ALLOWED = [/m\/s\^2/g, /\b1\/2\b/g, /\^\d+/g];
// Inside $...$: formula constants are not results (\tfrac{1}{2}, powers, indices, a one-digit coefficient
// before a symbol or \times as in 2gh or 2 \times g). A number before a unit (64\,\text{J}) is a result.
const MATH_ALLOWED = [
  /\\[td]?frac\{1\}\{2\}|\\[td]?frac12/g, /\^\{?\d+\}?/g, /_\{?\d+\}?/g,
  /(^|[^\d.])[1-9](?=\s*(?:\\times|\\cdot|\\(?!text|,|;|\s)[a-zA-Z]|[a-zA-Z(]))/g,
];
function handDigits(str) {
  let s = String(str || '').replace(SLOT_RE, ' ');
  s = s.replace(/\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g, (_, a, b) => {
    let m = a ?? b;
    for (const re of MATH_ALLOWED) m = m.replace(re, (x, pre) => (typeof pre === 'string' ? `${pre} ` : ' '));
    return ` ${m} `;
  });
  for (const re of LEARNER_ALLOWED) s = s.replace(re, ' ');
  return /\d/.test(s);
}
export const MIN_WORK = { right: 3, trap: 3, dead: 1, part: 3 };

/**
 * The shared lint core (validator, kit thinking-lint, authoring app): [{ code, level: 'FAIL'|'WARN', msg }].
 * SceneClass (optional) gives METHODS + static outcome(); without it the scene rules skip.
 * opts.knownIds (optional Set) turns on dp-misconception.
 */
export function itemProblems(item, SceneClass = null, opts = {}) {
  const out = [];
  const add = (level, code, msg) => out.push({ code, level, msg });
  const F = (code, msg) => add('FAIL', code, msg);
  if (!isObj(item)) { F('dp-shape', 'item is not an object'); return out; }
  const M = SceneClass && isObj(SceneClass.METHODS) ? SceneClass.METHODS : null;
  const fn = SceneClass && typeof SceneClass.outcome === 'function' ? (p) => SceneClass.outcome(p) : null;
  const params = isObj(item.params) ? item.params : null;
  if (!params) F('dp-shape', 'params is not an object');
  const P = params || {};
  const lstr = (v, where, required) => {
    if (v == null) { if (required) F('dp-shape', `${where} is missing`); return; }
    if (!isObj(v) || typeof v.en !== 'string') F('dp-shape', `${where} is not { "en": "..." }`);
  };
  if (typeof item.id !== 'string' || !item.id) F('dp-shape', 'id is missing');
  if (item.type != null && item.type !== 'decision-problem@1') F('dp-shape', `type is ${item.type}, not decision-problem@1`);
  lstr(item.title, 'title', true); lstr(item.stem, 'stem', true); lstr(item.method, 'method', false); lstr(item.explanation, 'explanation', false);

  // texts to scan: [where, string, allowed namespaces, option?]
  const texts = [];
  const pOnly = ['p'];
  texts.push(['title', text(item.title), pOnly], ['stem', text(item.stem), pOnly], ['method', text(item.method), pOnly], ['explanation', text(item.explanation), pOnly]);
  // option 3 stem fields (P-152): given [{ param XOR value, label, unit? }], assume, symbols [{ sym, meaning }]
  if (item.given != null) {
    if (!Array.isArray(item.given)) F('dp-given', 'given is not an array');
    else for (const [gi, g] of item.given.entries()) {
      const w = `given[${gi}]`;
      if (!isObj(g)) { F('dp-given', `${w} is not an object`); continue; }
      lstr(g.label, `${w}.label`, true);
      const hasP = g.param != null, hasV = g.value != null;
      if (hasP === hasV) F('dp-given', `${w} needs exactly one of param / value`);
      if (hasP && (typeof g.param !== 'string' || !own(P, g.param))) F('dp-given', `${w}.param "${g.param}" is not a key of params`);
      if (hasV) lstr(g.value, `${w}.value`, true);
      if (g.unit != null && typeof g.unit !== 'string') F('dp-given', `${w}.unit is not a string`);
      texts.push([`${w}.label`, text(g.label), pOnly]);
      // a fixed given's value is text by design ("10 m/s$^2$"): its digits are not hand numbers; slots still checked
      for (const sl of slotsOf(text(g.value))) if (!sl.ok || sl.ns !== 'p' || !own(P, sl.key)) F('dp-slot', `${w}.value: slot ${sl.raw} is not a {{p.<param>}} of params`);
    }
  }
  lstr(item.assume, 'assume', false);
  texts.push(['assume', text(item.assume), pOnly]);
  if (item.symbols != null) {
    if (!Array.isArray(item.symbols)) F('dp-given', 'symbols is not an array');
    else for (const [si, s] of item.symbols.entries()) {
      if (!isObj(s) || typeof s.sym !== 'string' || !s.sym) { F('dp-given', `symbols[${si}].sym is missing`); continue; }
      lstr(s.meaning, `symbols[${si}].meaning`, true);
      texts.push([`symbols[${si}].meaning`, text(s.meaning), pOnly]);
    }
  }

  const steps = Array.isArray(item.steps) ? item.steps : null;
  if (!steps || steps.length < LIMITS.steps[0] || steps.length > LIMITS.steps[1]) F('dp-shape', `steps must be ${LIMITS.steps[0]}-${LIMITS.steps[1]} (got ${steps ? steps.length : 'none'})`);
  if (steps && steps.length > MAX_STEPS_WARN) add('WARN', 'dp-many-steps', `${steps.length} steps (more than ${MAX_STEPS_WARN} is long for one problem)`);
  const seenSteps = new Set();
  const whens = [];   // [where, outcome key] of work lines with a `when`
  const workNeeds = [];   // [where, work, need] of options with conditional lines (checked at the item params)
  let blocked = null;
  // the right option in the same place on every step teaches the position, not the method
  const rightAt = (steps || []).filter(isObj).map((s) => (Array.isArray(s.options) ? s.options.findIndex((o) => isObj(o) && o.kind === 'right') : -1));
  if (rightAt.length >= 2 && rightAt.every((i) => i >= 0 && i === rightAt[0])) add('WARN', 'dp-right-position', `the right option is option ${rightAt[0] + 1} on every step: vary its place`);
  for (const [si, s] of (steps || []).entries()) {
    if (!isObj(s) || typeof s.id !== 'string' || !s.id) { F('dp-shape', `steps[${si}] has no id`); continue; }
    if (seenSteps.has(s.id)) F('dp-step-unreachable', `step id "${s.id}" appears twice`);
    seenSteps.add(s.id);
    if (blocked) F('dp-step-unreachable', `step ${s.id} follows step ${blocked}, which has no right option`);
    lstr(s.story, `${s.id}.story`, false); lstr(s.ask, `${s.id}.ask`, true);
    texts.push([`${s.id}.story`, text(s.story), pOnly], [`${s.id}.ask`, text(s.ask), pOnly]);
    const opts2 = Array.isArray(s.options) ? s.options : [];
    if (opts2.length < LIMITS.options[0] || opts2.length > LIMITS.options[1]) F('dp-shape', `${s.id} has ${opts2.length} options (needs ${LIMITS.options[0]}-${LIMITS.options[1]})`);
    const rights = opts2.filter((o) => isObj(o) && o.kind === 'right').length;
    if (rights !== 1) F('dp-right-count', `${s.id} has ${rights} right options (needs exactly 1)`);
    if (!rights && !blocked) blocked = s.id;
    const seenOpt = new Set();
    for (const o of opts2) {
      if (!isObj(o) || typeof o.id !== 'string' || !o.id) { F('dp-shape', `${s.id} has an option with no id`); continue; }
      const w = `${s.id}.${o.id}`;
      if (seenOpt.has(o.id)) F('dp-shape', `${w}: option id appears twice`);
      seenOpt.add(o.id);
      if (!KINDS.includes(o.kind)) F('dp-shape', `${w}: kind "${o.kind}" is not right|trap|dead`);
      if (typeof o.method !== 'string' || !o.method) F('dp-shape', `${w}: method is missing`);
      else if (M) {
        if (!own(M, o.method)) F('dp-method', `${w}: method "${o.method}" is not in the scene's METHODS`);
        else if (M[o.method]?.step !== s.id) F('dp-method', `${w}: method "${o.method}" belongs to step ${M[o.method]?.step}, not ${s.id}`);
      }
      if (o.methodMark != null && !(o.methodMark === true && o.kind === 'trap')) F('dp-shape', `${w}: methodMark is allowed only as true on a trap`);
      if (o.proveWith != null) {
        if (!isObj(o.proveWith) || !Object.keys(o.proveWith).length) F('dp-shape', `${w}: proveWith is not a non-empty object`);
        else for (const k of Object.keys(o.proveWith)) if (!own(P, k)) F('dp-shape', `${w}: proveWith.${k} is not in params`);
      }
      if (o.misconception != null && (typeof o.misconception !== 'string' || !o.misconception)) F('dp-shape', `${w}: misconception is not an id`);
      else if (o.misconception && opts.knownIds && typeof opts.knownIds.has === 'function' && !opts.knownIds.has(o.misconception)) F('dp-misconception', `${w}: misconception "${o.misconception}" is not a known id`);
      lstr(o.label, `${w}.label`, true);
      const work = Array.isArray(o.work) ? o.work : null;
      const need = MIN_WORK[o.kind] ?? 1;
      // lines with a `when` show only in some worlds: with the scene, the minimum counts the lines shown at the item params
      if (!work || work.length < need) F('dp-work', `${w}: needs ${need}+ worked lines in "work" (the equation, the values put in, each step, the result; a dead end: where it breaks)`);
      else if (work.some((l) => isObj(l) && l.when != null)) workNeeds.push([w, work, need]);
      for (const [li, l] of (work || []).entries()) {
        lstr(l, `${w}.work[${li}]`, true);
        if (isObj(l) && l.when != null) {
          const conds = typeof l.when === 'string' ? l.when.split('&').map((x) => x.trim()) : [];
          if (!conds.length || !conds.every((c) => /^!?[A-Za-z0-9_]+$/.test(c))) F('dp-shape', `${w}.work[${li}].when must be "key", "!key" or several joined by "&"`);
          else for (const c of conds) whens.push([`${w}.work[${li}]`, c.replace(/^!/, '')]);
        }
      }
      lstr(o.result, `${w}.result`, o.kind === 'right' || o.kind === 'trap');
      lstr(o.contradiction, `${w}.contradiction`, o.kind === 'trap' || o.kind === 'dead');
      const optNs = isObj(o.proveWith) ? SLOT_NS : ['p', 'truth', 'claim'];
      texts.push([`${w}.label`, text(o.label), pOnly, null, null, true], [`${w}.result`, text(o.result), optNs, s, o], [`${w}.contradiction`, text(o.contradiction), optNs, s, o]);
      for (const [li, l] of (work || []).entries()) texts.push([`${w}.work[${li}]`, text(l), optNs, s, o]);
    }
  }

  // final
  const parts = Array.isArray(item.final?.parts) ? item.final.parts : null;
  if (!isObj(item.final) || !parts || parts.length < LIMITS.parts[0] || parts.length > LIMITS.parts[1]) F('dp-shape', `final.parts must be ${LIMITS.parts[0]}-${LIMITS.parts[1]}`);
  const units = Array.isArray(item.final?.units) ? item.final.units : [];
  const FP = { ...P, ...(isObj(item.final?.params) ? item.final.params : {}) };
  const finalTexts = [];   // [where, string]: slots p / truth in the FINAL world
  if (item.final?.params != null) {
    if (!isObj(item.final.params)) F('dp-shape', 'final.params is not an object');
    else for (const k of Object.keys(item.final.params)) if (!own(P, k)) F('dp-shape', `final.params.${k} is not in params`);
    // option 3: the plugin draws the given list again in the final world, so final.stem is optional there
    if (!isObj(item.final.stem) && !(Array.isArray(item.given) && item.given.length)) F('dp-shape', 'final.params is set, so final.stem (the new givens) is required');
  }
  if (item.final?.stem != null) { lstr(item.final.stem, 'final.stem', false); finalTexts.push(['final.stem', text(item.final.stem)]); }
  const seenParts = new Set();
  for (const p of parts || []) {
    if (!isObj(p) || typeof p.id !== 'string' || !p.id) { F('dp-shape', 'a final part has no id'); continue; }
    if (seenParts.has(p.id)) F('dp-shape', `final part "${p.id}" appears twice`);
    seenParts.add(p.id);
    if (!seenSteps.has(p.step)) F('dp-shape', `final part ${p.id}: step "${p.step}" is not a step`);
    if (typeof p.of !== 'string' || !p.of) F('dp-shape', `final part ${p.id}: "of" is missing`);
    if (typeof p.unit !== 'string' || !p.unit) F('dp-shape', `final part ${p.id}: unit is missing`);
    else if (!units.includes(p.unit)) F('dp-shape', `final part ${p.id}: unit "${p.unit}" is not in final.units`);
    if (!(Number(p.tol) > 0)) F('dp-shape', `final part ${p.id}: tol must be a number > 0`);
    // part.units: the chips this part offers (default final.units). A chip of another unit family can never score.
    if (p.units != null) {
      if (!Array.isArray(p.units) || !p.units.length || p.units.some((u) => typeof u !== 'string' || !u)) F('dp-shape', `final part ${p.id}: units must be a list of unit strings`);
      else {
        if (typeof p.unit === 'string' && !p.units.includes(p.unit)) F('dp-shape', `final part ${p.id}: units must include its unit "${p.unit}"`);
        const fam = unitFamily(p.unit);
        for (const u of p.units) {
          if (u === p.unit || u === NO_UNIT || (fam && unitFamily(u) === fam)) continue;
          add('WARN', 'dp-unit-family', `final part ${p.id}: unit chip "${u}" is not a ${fam || 'known'} unit like "${p.unit}" (UNIT_FAMILIES), so it always scores wrong-unit`);
        }
      }
    }
    lstr(p.label, `final.${p.id}.label`, true);
    finalTexts.push([`final.${p.id}.label`, text(p.label)]);
    const pw = Array.isArray(p.work) ? p.work : null;
    if (!pw || pw.length < MIN_WORK.part) F('dp-work', `final part ${p.id}: needs ${MIN_WORK.part}+ worked lines in "work" (shown as the model answer after marking)`);
    for (const [li, l] of (pw || []).entries()) { lstr(l, `final.${p.id}.work[${li}]`, true); finalTexts.push([`final.${p.id}.work[${li}]`, text(l)]); }
    if (p.hints != null && (!Array.isArray(p.hints) || p.hints.length > 3)) F('dp-shape', `final part ${p.id}: hints must be 0-3 lines`);
    for (const [li, l] of (Array.isArray(p.hints) ? p.hints : []).entries()) { lstr(l, `final.${p.id}.hints[${li}]`, true); finalTexts.push([`final.${p.id}.hints[${li}]`, text(l)]); }
  }

  // what-if
  const wi = item.whatIf;
  const levers = Array.isArray(wi?.levers) ? wi.levers : [];
  if (!isObj(wi) || !levers.length) add('WARN', 'dp-no-whatif', 'no whatIf levers (the what-if tray stays empty)');
  if (isObj(wi)) {
    if (levers.length > LIMITS.levers[1]) F('dp-shape', `whatIf has ${levers.length} levers (max ${LIMITS.levers[1]})`);
    for (const k of ['rows', 'rowsPass1']) {
      if (wi[k] == null) continue;
      if (!Array.isArray(wi[k]) || wi[k].length < LIMITS.rows[0] || wi[k].length > LIMITS.rows[1] || wi[k].some((x) => typeof x !== 'string')) F('dp-shape', `whatIf.${k} must be ${LIMITS.rows[0]}-${LIMITS.rows[1]} outcome keys`);
    }
    for (const l of levers) {
      if (!isObj(l) || typeof l.id !== 'string') { F('dp-shape', 'a lever has no id'); continue; }
      lstr(l.label, `lever ${l.id}.label`, true);
      texts.push([`lever ${l.id}.label`, text(l.label), pOnly]);
      if (!own(P, l.param)) F('dp-lever', `lever ${l.id}: param "${l.param}" is not in params`);
      if (!Array.isArray(l.values) || l.values.length < LIMITS.leverValues[0] || l.values.length > LIMITS.leverValues[1]) F('dp-shape', `lever ${l.id}: needs ${LIMITS.leverValues[0]}-${LIMITS.leverValues[1]} values`);
    }
  }

  // slots + hand numbers
  for (const [where, str] of finalTexts) {
    if (!str) continue;
    for (const sl of slotsOf(str)) {
      if (!sl.ok || !['p', 'truth'].includes(sl.ns)) F('dp-slot', `${where}: slot ${sl.raw} is not allowed here (allowed: p, truth of the final world)`);
      else if (sl.ns === 'p' && !own(FP, sl.key)) F('dp-slot', `${where}: ${sl.raw} is not in params`);
    }
    if (handDigits(str)) F('dp-hand-number', `${where}: a digit outside {{}} ("${str.replace(SLOT_RE, '{{}}').slice(0, 60)}")`);
  }
  for (const [where, str, ns, , , isLabel] of texts) {
    if (!str) continue;
    for (const s of slotsOf(str)) {
      if (!s.ok) F('dp-slot', `${where}: unknown slot ${s.raw}`);
      else if (!ns.includes(s.ns)) F('dp-slot', `${where}: slot ${s.raw} is not allowed here (allowed: ${ns.join(', ')})`);
      else if (s.ns === 'p' && !own(P, s.key)) F('dp-slot', `${where}: ${s.raw} is not in params`);
    }
    // an option label may be a formula ("Free fall: v^2 = 2 g h"): its digits are the method's, not hand numbers
    const formula = isLabel && /[=^]/.test(str);
    if (!formula && handDigits(str)) F('dp-hand-number', `${where}: a digit outside {{}} ("${str.replace(SLOT_RE, '{{}}').slice(0, 60)}")`);
  }

  if (!fn) return out;

  // scene-dependent rules
  const truth = truthAt(fn, P);
  if (!truth) { F('dp-outcome', 'outcome(params) throws or returns no object'); return out; }
  const need = (o, k, where) => { if (!isObj(o) || isDead(o) || o[k] === undefined) F('dp-outcome', `${where}: outcome has no key "${k}"`); };
  for (const p of parts || []) if (isObj(p) && typeof p.of === 'string') need(truth, p.of, `final part ${p.id}`);
  for (const [where, k] of whens) if (!own(truth, k)) F('dp-slot', `${where}: "when" key "${k}" is not an outcome key`);
  for (const [where, work, n] of workNeeds) if (work.filter((l) => lineHolds(l, truth)).length < n) F('dp-work', `${where}: needs ${n}+ worked lines shown at the item params (lines with "when" may not show)`);
  const ftruth = truthAt(fn, FP);
  if (!ftruth) F('dp-outcome', 'outcome(params + final.params) throws or returns no object');
  else {
    for (const p of parts || []) if (isObj(p) && typeof p.of === 'string') need(ftruth, p.of, `final part ${p.id} (final world)`);
    for (const [where, str] of finalTexts) for (const sl of slotsOf(str)) if (sl.ok && sl.ns === 'truth') need(ftruth, sl.key, `${where} ${sl.raw}`);
  }
  if (isObj(wi)) for (const k of ['rows', 'rowsPass1']) for (const key of Array.isArray(wi[k]) ? wi[k] : []) need(truth, key, `whatIf.${k}`);
  for (const [where, str, , s, o] of texts) {
    if (!o) continue;
    const ctx = optionContext(item, fn, s.id, o.id);
    for (const sl of slotsOf(str)) {
      if (!sl.ok || sl.ns === 'p' || sl.ns === 'w') continue;
      if (ctx[sl.ns] == null) { F('dp-outcome', `${where}: ${sl.ns} world throws or returns no object`); continue; }
      need(ctx[sl.ns], sl.key, `${where} ${sl.raw}`);
    }
    if (sl0(str, 'w') && isObj(ctx.w)) for (const sl of slotsOf(str)) if (sl.ns === 'w' && !own(ctx.w, sl.key)) F('dp-slot', `${where}: ${sl.raw} is not a world param`);
  }
  // kind vs claim (each option once)
  for (const s of steps || []) {
    if (!isObj(s)) continue;
    const askKeys = (parts || []).filter((p) => isObj(p) && p.step === s.id).map((p) => p.of);
    for (const o of Array.isArray(s.options) ? s.options : []) {
      if (!isObj(o) || typeof o.method !== 'string' || (M && !own(M, o.method))) continue;
      const w = `${s.id}.${o.id}`;
      const ctx = optionContext(item, fn, s.id, o.id);
      const claim = ctx.claim;
      if (!claim) { F('dp-outcome', `${w}: outcome({ method: "${o.method}" }) throws or returns no object`); continue; }
      const named = [];
      for (const str of [text(o.result), text(o.contradiction)]) for (const sl of slotsOf(str)) if (sl.ok && ['truth', 'claim', 'wtruth', 'wclaim'].includes(sl.ns) && !named.includes(sl.key)) named.push(sl.key);
      const differs = (c, t, keys) => keys.some((k) => isObj(c) && isObj(t) && !same(c[k], t[k]));
      if (o.kind === 'dead') {
        if (!isDead(claim)) F('dp-kind', `${w}: kind dead, but outcome claims numbers (expected { dead })`);
        continue;
      }
      if (isDead(claim)) { F('dp-kind', `${w}: kind ${o.kind}, but outcome says dead (${claim.dead})`); continue; }
      if (o.kind === 'right') {
        const keys = [...new Set([...askKeys, ...slotsOf(text(o.result)).filter((x) => x.ns === 'claim').map((x) => x.key)])];
        const use = keys.length ? keys : Object.keys(claim).filter((k) => own(truth, k));
        const bad = use.filter((k) => !same(claim[k], truth[k]));
        if (bad.length) F('dp-kind', `${w}: kind right, but its claim differs from the truth on ${bad.join(', ')}`);
        continue;
      }
      // trap
      if (!named.length) add('WARN', 'dp-trap-silent', `${w}: the trap's text names no outcome key (the learner sees no contradiction)`);
      const keys = named.length ? named : askKeys;
      if (differs(claim, truth, keys)) continue;
      if (!isObj(o.proveWith)) { F('dp-kind', `${w}: kind trap, but its claim equals the truth on ${keys.join(', ') || 'every key'}: add proveWith (a world where it fails)`); continue; }
      if (!ctx.wclaim || !ctx.wtruth || isDead(ctx.wclaim) || !differs(ctx.wclaim, ctx.wtruth, keys)) F('dp-kind', `${w}: the claim still equals the truth in the proveWith world`);
    }
  }
  // levers
  if (isObj(wi)) {
    const rowKeys = [...new Set([...(wi.rows || []), ...(wi.rowsPass1 || [])])];
    for (const l of levers) {
      if (!isObj(l) || !own(P, l.param) || !Array.isArray(l.values)) continue;
      for (const v of l.values) {
        const t = truthAt(fn, { ...P, [l.param]: v });
        if (!t) { F('dp-lever', `lever ${l.id}: value ${JSON.stringify(v)} makes outcome throw or return no object`); continue; }
        const bad = rowKeys.filter((k) => !(typeof t[k] === 'number' && Number.isFinite(t[k])));
        if (bad.length) F('dp-lever', `lever ${l.id}: value ${JSON.stringify(v)} gives no number for ${bad.join(', ')}`);
      }
    }
  }
  return out;
}
