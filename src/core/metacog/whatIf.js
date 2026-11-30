/**
 * whatIf.js - the what-if grid (P-085 part A), subject-neutral and pure: no DOM.
 *
 * "What happens if one thing changes?" The learner picks a lever (or the
 * author sets the order), predicts each output, puts down one stake, then
 * sees the truth. Three hosts give the truth, and that is the only per-host
 * code:
 *   maths    math-workspace `turn.grid`: levers set item params by
 *            expressions in the old params, outputs read derives (exprTruth)
 *   sim      content-block `simulation.whatIf`: the scene's pure
 *            `static outcome(params) -> { <outputId>: value }` (outcomeTruth)
 *   no sim   content-block `whatIf` { params, derive }: exprTruth again
 *
 * Grid spec (all hosts):
 *   { id?, ask?: {en}, pick?: "learner" | "author", confidence?: false,
 *     levers: [1-6 x { id, label: {en}, set?: { <param>: value | "expr" },
 *                      world?: "<scene WORLDS id>" (sim only), why?: {en},
 *                      misconceptions?: [{ output: "<outputId>", misconception: "<id>" }] }],
 *     outputs: [1-3 x { id, label: {en}, kind?: "number" | "category",
 *                       of?: "<derive | outcome key>" (default id), tol?, unit?,
 *                       options?: [{ id, label: {en}, value? }] (category) }] }
 * number: predict up / down / same. "Same" when |new - old| <= tol
 *   (default 1e-9 x max(1, |old|)). Same is a real answer.
 * category: predict "same" / "changes"; with options the learner also picks
 *   the new value (an option matches by `value`, else by `id`).
 * Score = right outputs / outputs (no XP). One stake per lever round.
 * A wrong prediction on an output the lever tags logs that misconception id. (A list of
 * { output, misconception }, so the museum's id walk, misconceptions.js idsTestedBy, finds each id.)
 */
import { evalExpr, fmtNum } from '../math/params.js';

export const MAX_OUTPUTS = 3;
export const MAX_LEVERS = 6;
export const NUMBER_PICKS = ['up', 'down', 'same'];
export const CATEGORY_PICKS = ['same', 'changes'];
export const HOSTS = ['maths', 'sim', 'nosim'];

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const txt = (v) => (v == null ? '' : typeof v === 'string' ? v : (v.en ?? Object.values(v)[0] ?? ''));
const asNum = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : NaN);

/** The grid with defaults filled in. Never throws; bad entries are dropped (gridProblems names them). */
export function normGrid(spec) {
  const s = isObj(spec) ? spec : {};
  const levers = (Array.isArray(s.levers) ? s.levers : []).filter((l) => isObj(l) && l.id).map((l) => ({
    id: String(l.id), label: l.label ?? l.id, set: isObj(l.set) ? { ...l.set } : null,
    world: typeof l.world === 'string' && l.world ? l.world : null,
    why: l.why ?? null, misconception: misMap(l.misconceptions),
  }));
  const outputs = (Array.isArray(s.outputs) ? s.outputs : []).filter((o) => isObj(o) && o.id).slice(0, MAX_OUTPUTS).map((o) => ({
    id: String(o.id), label: o.label ?? o.id, kind: o.kind === 'category' ? 'category' : 'number',
    of: typeof o.of === 'string' && o.of ? o.of : String(o.id),
    tol: Number.isFinite(Number(o.tol)) && o.tol !== null && o.tol !== '' ? Math.abs(Number(o.tol)) : null,
    unit: typeof o.unit === 'string' ? o.unit : '',
    options: Array.isArray(o.options) ? o.options.filter((x) => isObj(x) && x.id != null).map((x) => ({ id: String(x.id), label: x.label ?? x.id, value: x.value ?? x.id })) : [],
  }));
  return {
    id: s.id != null ? String(s.id) : null, ask: s.ask ?? null,
    pick: s.pick === 'author' ? 'author' : 'learner',
    confidence: s.confidence !== false, levers, outputs,
  };
}

function misMap(list) {
  const m = {};
  for (const x of Array.isArray(list) ? list : []) if (isObj(x) && typeof x.output === 'string' && typeof x.misconception === 'string' && x.misconception) m[x.output] = x.misconception;
  return m;
}

const sameNum = (a, b, tol) => Math.abs(b - a) <= (tol ?? 1e-9 * Math.max(1, Math.abs(a)));
function sameVal(a, b) {
  const x = asNum(a), y = asNum(b);
  if (Number.isFinite(x) && Number.isFinite(y)) return sameNum(x, y, null);
  return String(a) === String(b);
}

/** The option a category value is (by value, else id), or null. */
export function optionOf(output, value) {
  return (output.options || []).find((o) => sameVal(o.value, value)) || (output.options || []).find((o) => sameVal(o.id, value)) || null;
}

/** The truth for one output: 'up' | 'down' | 'same' (number) or 'same' | 'changes' (category); null when unknown. */
export function verdictOf(output, before, after) {
  if (output.kind === 'category') {
    if (before == null || after == null) return null;
    return sameVal(before, after) ? 'same' : 'changes';
  }
  const a = asNum(before), b = asNum(after);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (sameNum(a, b, output.tol)) return 'same';
  return b > a ? 'up' : 'down';
}

/** A value as the learner reads it: a number (with the unit) or a category option's label. */
export function showValue(output, value, lang = 'en') {
  if (value == null || (typeof value === 'number' && !Number.isFinite(value))) return '?';
  if (output.kind === 'category') { const o = optionOf(output, value); return o ? txt(o.label) : String(value); }
  const n = asNum(value);
  const s = Number.isFinite(n) ? fmtNum(n) : String(value);
  return output.unit ? `${s} ${output.unit}` : s;
}

/** Per-output truth rows for before / after values ({ <outputId>: value } each, keyed by output.of). */
export function truthRows(grid, before, after) {
  return grid.outputs.map((o) => {
    const b = before?.[o.of], a = after?.[o.of];
    const opt = o.kind === 'category' ? optionOf(o, a) : null;
    return { outputId: o.id, kind: o.kind, before: b, after: a, verdict: verdictOf(o, b, a), value: o.kind !== 'category' ? null : opt ? opt.id : (a == null ? null : String(a)), beforeText: showValue(o, b), afterText: showValue(o, a) };
  });
}

/**
 * Judge one round. predictions: { <outputId>: 'up'|'down'|'same'|'changes' | { pick, value } }.
 * Returns { results: [{ outputId, predicted, predictedValue, truth, truthValue, right, misconception }], right, total, score }.
 */
export function judge(grid, lever, rows, predictions = {}) {
  const results = rows.map((r) => {
    const o = grid.outputs.find((x) => x.id === r.outputId);
    const p = predictions[r.outputId];
    const pick = isObj(p) ? p.pick : p ?? null;
    const val = isObj(p) && p.value != null ? String(p.value) : null;
    let right = pick != null && r.verdict != null && pick === r.verdict;
    // A category with options: "changes" is right only with the new value too.
    if (right && o?.kind === 'category' && r.verdict === 'changes' && o.options.length) right = val != null && val === r.value;
    const mis = !right && pick != null ? (lever?.misconception?.[r.outputId] || null) : null;
    return { outputId: r.outputId, predicted: pick, predictedValue: val, truth: r.verdict, truthValue: r.value, right, misconception: mis };
  });
  const right = results.filter((x) => x.right).length;
  return { results, right, total: results.length, score: results.length ? right / results.length : 0 };
}

/**
 * Calibration rows for one round, one per output (kind 'whatif', calibration.js).
 * ids: { gridId, itemId?, blockId?, host, stake? } -> [{ kind, data }].
 */
export function calibrationRows(grid, lever, judged, ids = {}) {
  return judged.results.map((r) => ({
    kind: 'whatif',
    data: {
      gridId: ids.gridId ?? grid.id ?? null, host: ids.host ?? null,
      ...(ids.itemId ? { itemId: ids.itemId } : {}), ...(ids.blockId ? { blockId: ids.blockId } : {}),
      leverId: lever?.id ?? null, outputId: r.outputId,
      predicted: r.predicted, ...(r.predictedValue != null ? { predictedValue: r.predictedValue } : {}),
      truth: r.truth, ...(r.truthValue != null ? { truthValue: r.truthValue } : {}),
      right: r.right, stake: ids.stake ?? null,
      score: judged.score, ...(r.misconception ? { misconception: r.misconception } : {}),
    },
  }));
}

/* ------------------------------------------------------------ providers */

function envOf(values, derive) {
  const env = { ...values };
  for (const [k, ex] of Object.entries(derive || {})) env[k] = evalExpr(ex, env);
  return env;
}

/** A lever's `set` applied to raw values: numbers stay, strings are expressions in the OLD values + derives. */
export function applySet(set, values, derive) {
  const old = envOf(values, derive);
  const out = { ...values };
  for (const [k, v] of Object.entries(set || {})) out[k] = typeof v === 'string' ? evalExpr(v, old) : v;
  return out;
}

/**
 * Truth from params + derive expressions (maths `turn.grid`, no-sim `whatIf`).
 * values: the raw param values ({ name: number }). Returns { before, after(lever), paramsAfter(lever) }.
 */
export function exprTruth(values, derive) {
  const before = envOf(values, derive);
  return {
    before: () => before,
    paramsAfter: (lever) => applySet(lever?.set, values, derive),
    after: (lever) => envOf(applySet(lever?.set, values, derive), derive),
  };
}

// A sim `set` value: a number or boolean as is; a string is an expression in the base params when it reads as
// one (p + 1, 2 * mass), else the literal (a select value like "nucleus").
function simValue(v, base) {
  if (typeof v !== 'string') return v;
  try { const r = evalExpr(v, base); return typeof r === 'number' && Number.isFinite(r) ? r : v; } catch { return v; }
}

/**
 * The params a sim scene starts from: the outcome-param defaults (static PARAMS, else the first WORLD's params when
 * no world is named), then CONTROLS values, then the start world's params, then the block's own. The defaults let a
 * world-param scene with no CONTROLS (WORLDS + applyWorldParams) be reset by the Before chip.
 */
export function simBase(SceneClass, { world = null, params = null } = {}) {
  const base = {};
  const W0 = isObj(SceneClass?.WORLDS) ? Object.values(SceneClass.WORLDS)[0] : null;
  if (isObj(SceneClass?.PARAMS)) Object.assign(base, SceneClass.PARAMS);
  else if (!world && isObj(W0?.params)) Object.assign(base, W0.params);
  for (const c of Array.isArray(SceneClass?.CONTROLS) ? SceneClass.CONTROLS : []) {
    if (!c || typeof c.id !== 'string' || c.type === 'button' || c.value === undefined) continue;
    const n = asNum(c.value);
    base[c.id] = Number.isFinite(n) && typeof c.value !== 'boolean' ? n : c.value;
  }
  const W = isObj(SceneClass?.WORLDS) ? SceneClass.WORLDS : {};
  if (world && isObj(W[world]?.params)) Object.assign(base, W[world].params);
  if (isObj(params)) Object.assign(base, params);
  return base;
}

/** The params after a sim lever: base + the lever's world params + its set. */
export function simParamsAfter(SceneClass, base, lever) {
  const out = { ...base };
  const W = isObj(SceneClass?.WORLDS) ? SceneClass.WORLDS : {};
  if (lever?.world && isObj(W[lever.world]?.params)) Object.assign(out, W[lever.world].params);
  for (const [k, v] of Object.entries(lever?.set || {})) out[k] = simValue(v, base);
  return out;
}

/** Truth from a scene's pure static outcome(params). */
export function outcomeTruth(SceneClass, base) {
  const run = (p) => { const r = SceneClass.outcome({ ...p }); return isObj(r) ? r : {}; };
  return {
    before: () => run(base),
    paramsAfter: (lever) => simParamsAfter(SceneClass, base, lever),
    after: (lever) => run(simParamsAfter(SceneClass, base, lever)),
  };
}

/** Everything a host needs per lever, precomputed: { <leverId>: { rows, params, error? } }. */
export function truthsFor(grid, provider) {
  const out = {};
  let before;
  try { before = provider.before(); } catch (e) { for (const l of grid.levers) out[l.id] = { rows: [], params: null, error: String(e.message || e) }; return out; }
  for (const l of grid.levers) {
    try { out[l.id] = { rows: truthRows(grid, before, provider.after(l)), params: provider.paramsAfter(l) }; }
    catch (e) { out[l.id] = { rows: [], params: null, error: String(e.message || e) }; }
  }
  return out;
}

/** True when every lever leaves every output the same (nothing to predict but "same"). */
export function deadGrid(grid, truths) {
  const all = Object.values(truths || {});
  return all.length > 0 && all.every((t) => t.rows.length && t.rows.every((r) => r.verdict === 'same'));
}

/* ------------------------------------------------------------ lint */

/**
 * Problems of a grid spec: [{ level: 'fail'|'warn', code, where, detail }].
 * known: { params?: [names a lever may set], outputs?: [names an output may read], worlds?: [ids], host }.
 * Lists left out skip that check.
 */
export function gridProblems(spec, known = {}) {
  const out = [];
  const add = (level, code, where, detail) => out.push({ level, code, where, detail });
  if (!isObj(spec)) { add('fail', 'shape', 'grid', 'must be an object { levers, outputs }'); return out; }
  const L = Array.isArray(spec.levers) ? spec.levers : null;
  const O = Array.isArray(spec.outputs) ? spec.outputs : null;
  if (!L || !L.length) add('fail', 'levers', 'levers', 'needs at least one lever { id, label, set }');
  if (!O || !O.length) add('fail', 'outputs', 'outputs', 'needs 1-3 outputs { id, label, kind? }');
  if (O && O.length > MAX_OUTPUTS) add('fail', 'outputs', 'outputs', `${O.length} outputs: at most ${MAX_OUTPUTS} a grid`);
  if (L && L.length > MAX_LEVERS) add('warn', 'levers-many', 'levers', `${L.length} levers: keep to ${MAX_LEVERS} or fewer`);
  if (spec.pick !== undefined && !['learner', 'author'].includes(spec.pick)) add('fail', 'shape', 'pick', 'pick must be "learner" or "author"');
  if (spec.confidence !== undefined && typeof spec.confidence !== 'boolean') add('fail', 'shape', 'confidence', 'confidence must be true or false');
  const ids = (list) => (list || []).map((x) => (isObj(x) ? x.id : undefined));
  for (const [name, list] of [['levers', L], ['outputs', O]]) {
    const xs = ids(list);
    if (xs.some((x) => x == null || x === '')) add('fail', 'shape', name, 'every entry needs an id');
    if (new Set(xs).size !== xs.length) add('fail', 'shape', name, 'ids repeat');
  }
  const outIds = new Set(ids(O).filter(Boolean).map(String));
  for (const o of O || []) {
    if (!isObj(o)) continue;
    const w = `outputs.${o.id}`;
    if (!txt(o.label)) add('fail', 'shape', w, 'needs label.en');
    if (o.kind !== undefined && !['number', 'category'].includes(o.kind)) add('fail', 'shape', w, 'kind must be "number" or "category"');
    if (o.options !== undefined && o.kind !== 'category') add('warn', 'options-noop', w, 'options are read by category outputs only');
    if (o.kind === 'category' && o.options !== undefined && (!Array.isArray(o.options) || o.options.length < 2 || o.options.some((x) => !isObj(x) || x.id == null || !txt(x.label)))) add('fail', 'shape', w, 'options must be 2+ { id, label, value? }');
    const of = typeof o.of === 'string' && o.of ? o.of : o.id;
    if (Array.isArray(known.outputs) && !known.outputs.includes(of)) add('fail', 'output-unknown', w, `reads "${of}", which is not one of ${known.outputs.join(', ') || '(none)'}`);
  }
  for (const l of L || []) {
    if (!isObj(l)) continue;
    const w = `levers.${l.id}`;
    if (!txt(l.label)) add('fail', 'shape', w, 'needs label.en');
    const hasSet = isObj(l.set) && Object.keys(l.set).length > 0;
    if (l.set !== undefined && !isObj(l.set)) add('fail', 'shape', w, 'set must be { <param>: value | "expr" }');
    if (!hasSet && !l.world) add('fail', 'lever-noop', w, 'needs set { <param>: ... } (or world, on a sim)');
    if (l.world && known.host && known.host !== 'sim') add('fail', 'shape', w, 'world is read on a sim grid only');
    if (l.world && Array.isArray(known.worlds) && !known.worlds.includes(l.world)) add('fail', 'world-unknown', w, `world "${l.world}" is not one of the scene's WORLDS (${known.worlds.join(', ') || 'none'})`);
    if (hasSet && Array.isArray(known.params)) for (const k of Object.keys(l.set)) if (!known.params.includes(k)) add('fail', 'param-unknown', w, `sets "${k}", which is not one of ${known.params.join(', ') || '(none)'}`);
    if (l.why !== undefined && !txt(l.why)) add('fail', 'shape', w, 'why must be { en }');
    if (l.misconception !== undefined) add('fail', 'shape', w, 'use misconceptions: [{ output, misconception }] (one per output)');
    if (l.misconceptions !== undefined) {
      if (!Array.isArray(l.misconceptions)) add('fail', 'shape', w, 'misconceptions must be [{ output, misconception }]');
      else for (const x of l.misconceptions) {
        if (!isObj(x) || !outIds.has(x.output)) add('fail', 'shape', w, `misconceptions: output "${x?.output}" is not an output id`);
        else if (typeof x.misconception !== 'string' || !x.misconception) add('fail', 'shape', w, `misconceptions.${x.output} needs a misconception id string`);
      }
    }
  }
  return out;
}

/**
 * Problems of a scene's outcome: { level, code, detail }[]. It must be a static
 * function that reads only its argument (no `this`), and it must return an object.
 */
export function outcomeProblems(SceneClass) {
  const out = [];
  const f = SceneClass?.outcome;
  if (typeof f !== 'function') { out.push({ level: 'fail', code: 'outcome-missing', detail: 'the scene has no static outcome(params)' }); return out; }
  const src = Function.prototype.toString.call(f).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  if (/\bthis\b/.test(src)) out.push({ level: 'fail', code: 'outcome-impure', detail: 'static outcome(params) reads `this`: it must use only its params' });
  if (/\b(document|window|Math\.random|Date\.now|performance\.now|localStorage)\b/.test(src)) out.push({ level: 'fail', code: 'outcome-impure', detail: 'static outcome(params) reads the page, a clock or a random number: it must be pure' });
  return out;
}

/** The text of a lever / output label. */
export const labelOf = (x, lang = 'en') => (x == null ? '' : typeof x === 'string' ? x : (x[lang] ?? x.en ?? ''));
