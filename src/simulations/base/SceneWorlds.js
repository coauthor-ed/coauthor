// SceneWorlds - counterfactual worlds on a simulation scene (Q-135c S3).
// Pure-ish: imports only SimControls and EventBus (no DOM), so node unit tests and the kit audit read it as is.
//
// A scene declares presets of parameters it ALREADY draws (a world is never new art):
//   static WORLDS = {
//     thomson:    { label: { en: 'Thomson atom' },    params: { model: 'pudding' } },
//     rutherford: { label: { en: 'Rutherford atom' }, params: { model: 'nucleus' } },
//   };
// params keys:
//   a CONTROLS id -> sent through scene.onControlChange(id, value), exactly as the host would send it
//                    (a string for slider/select/segmented..., a boolean for toggle/checkbox);
//   any other key -> collected and passed once to scene.applyWorldParams(rest, worldId), if defined.
// InteractiveSceneBase.setWorld(id) calls applyWorld() below. A scene may override setWorld(id) for
// full control; it must then call super.setWorld(id) or this.worldChanged(id, params) so the
// `sim:world` event still fires (EventBus + a DOM CustomEvent on scene.container).
// Hosts: content-block `simulation.world` / `simulation.worlds` (lever) / `simulation.breakIt`;
// mcq-single@2 `options[].whatIf.world`; predict-grid@1 `columns[].world`.
//
// Break-it goal (content, one per world at most):
//   { id, goal: { en }, world?: '<start world>', when: { <param>: <match> }, done?: { en } }
// <match>: a plain value (equal; numbers compare numerically, '3' == 3), or
//   { min?, max? } (inclusive), { in: [..] }, { not: v }. Every key must match (AND).
// Values come from scene.worldValues(): CONTROLS values (getControlValue ?? last sent ?? declared value)
// plus whatever the scene adds by overriding worldValues().

import { STRING_TYPES, BOOL_TYPES, toControlValue } from './SimControls.js';
import { EventBus } from '../../core/EventBus.js';

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const clsOf = (sceneOrClass) => (typeof sceneOrClass === 'function' ? sceneOrClass : sceneOrClass?.constructor);

/** The scene's WORLDS, normalised to { id: { label, params } }, or null when it declares none. */
export function worldsOf(sceneOrClass) {
  const W = clsOf(sceneOrClass)?.WORLDS;
  if (!isObj(W)) return null;
  const out = {};
  for (const [id, w] of Object.entries(W)) {
    if (!isObj(w)) continue;
    out[id] = { label: w.label ?? null, params: isObj(w.params) ? { ...w.params } : {} };
  }
  return Object.keys(out).length ? out : null;
}

export const worldIds = (sceneOrClass) => Object.keys(worldsOf(sceneOrClass) || {});

/** True when the scene can switch to world `id` (declared and a setWorld method exists). */
export function hasWorld(scene, id) {
  if (!scene || typeof scene.setWorld !== 'function') return false;
  const W = worldsOf(scene);
  return !!(W && id && Object.prototype.hasOwnProperty.call(W, id));
}

/** A world's label text ({ en } or string), falling back to the id. */
export function worldLabel(sceneOrClass, id, lang = 'en') {
  const l = worldsOf(sceneOrClass)?.[id]?.label;
  if (typeof l === 'string') return l;
  return (l && (l[lang] ?? l.en)) || id;
}

function controlMap(sceneOrClass) {
  const C = clsOf(sceneOrClass)?.CONTROLS;
  const m = new Map();
  if (Array.isArray(C)) for (const c of C) if (c && typeof c.id === 'string') m.set(c.id, c);
  return m;
}

/** Split a params map into CONTROLS sends ([id, value-as-the-host-sends-it]) and the rest. */
export function splitParams(sceneOrClass, params = {}) {
  const ctl = controlMap(sceneOrClass);
  const controls = [];
  const rest = {};
  for (const [k, v] of Object.entries(params || {})) {
    const c = ctl.get(k);
    if (c && c.type !== 'button') controls.push([k, toControlValue(c, v)]);
    else rest[k] = v;
  }
  return { controls, rest };
}

/**
 * Default setWorld body. Returns true when the world was applied.
 * Sends CONTROLS params through onControlChange, the rest to applyWorldParams, then worldChanged().
 */
export function applyWorld(scene, id, { source = null } = {}) {
  const W = worldsOf(scene);
  if (!W || !W[id]) return false;
  const { controls, rest } = splitParams(scene, W[id].params);
  for (const [k, v] of controls) scene.onControlChange?.(k, v);
  if (Object.keys(rest).length) scene.applyWorldParams?.(rest, id);
  scene.worldChanged?.(id, W[id].params, source);
  return true;
}

/** Values a break-it goal reads: CONTROLS (getControlValue ?? last sent ?? declared value) + extra. */
export function controlValues(scene, seen = {}) {
  const out = {};
  for (const [id, c] of controlMap(scene)) {
    if (c.type === 'button') continue;
    const held = scene?.getControlValue?.(id);
    out[id] = held !== undefined ? held : (Object.prototype.hasOwnProperty.call(seen, id) ? seen[id] : c.value);
  }
  return out;
}

const num = (v) => (typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : NaN));
function same(a, b) {
  const na = num(a), nb = num(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na === nb;
  if (typeof a === 'boolean' || typeof b === 'boolean') return String(a) === String(b);
  return a === b;
}

/** One param match (see header). */
export function matchOne(match, value) {
  if (isObj(match)) {
    if (Array.isArray(match.in)) return match.in.some((m) => same(m, value));
    if ('not' in match) return !same(match.not, value);
    if ('min' in match || 'max' in match) {
      const n = num(value);
      if (!Number.isFinite(n)) return false;
      if ('min' in match && n < num(match.min)) return false;
      if ('max' in match && n > num(match.max)) return false;
      return true;
    }
    return false;
  }
  return same(match, value);
}

/** Pure: does `values` satisfy the goal's `when` (every key)? An empty/missing when is never met. */
export function goalMet(when, values = {}) {
  if (!isObj(when) || !Object.keys(when).length) return false;
  return Object.entries(when).every(([k, m]) => matchOne(m, values[k]));
}

/** Problems with a scene class's WORLDS: [{ code, world, detail }] (empty = fine, or none declared). */
export function worldProblems(SceneClass) {
  const raw = clsOf(SceneClass)?.WORLDS;
  if (raw == null) return [];
  if (!isObj(raw)) return [{ code: 'shape', world: '?', detail: 'static WORLDS is not an object map' }];
  const out = [];
  const ctl = controlMap(SceneClass);
  const hasApply = typeof clsOf(SceneClass)?.prototype?.applyWorldParams === 'function';
  const ownSet = Object.prototype.hasOwnProperty.call(clsOf(SceneClass)?.prototype || {}, 'setWorld');
  const ids = Object.keys(raw);
  if (ids.length < 2) out.push({ code: 'count', world: ids[0] || '?', detail: 'declares fewer than 2 worlds (a lever needs 2)' });
  for (const [id, w] of Object.entries(raw)) {
    if (!isObj(w)) { out.push({ code: 'shape', world: id, detail: 'is not an object' }); continue; }
    if (!w.label) out.push({ code: 'label', world: id, detail: 'has no label (the lever shows it)' });
    if (!isObj(w.params) || !Object.keys(w.params).length) { out.push({ code: 'params', world: id, detail: 'has no params' }); continue; }
    for (const [k, v] of Object.entries(w.params)) {
      const c = ctl.get(k);
      if (!c) { if (!hasApply && !ownSet) out.push({ code: 'param', world: id, detail: `param "${k}" is not a CONTROLS id and the scene has no applyWorldParams()` }); continue; }
      if (c.type === 'button') out.push({ code: 'button', world: id, detail: `param "${k}" is a button control (a world sets values, not presses)` });
      else if (Array.isArray(c.options) && !c.options.some((o) => same(typeof o === 'string' ? o : o?.value, v))) {
        out.push({ code: 'option', world: id, detail: `param "${k}" = ${JSON.stringify(v)} is not one of the control's options` });
      } else if (BOOL_TYPES.has(c.type) && typeof v !== 'boolean') out.push({ code: 'bool', world: id, detail: `param "${k}" should be true/false` });
      else if (STRING_TYPES.has(c.type) && (c.type === 'slider' || c.type === 'range' || c.type === 'number')) {
        const n = num(v);
        if (!Number.isFinite(n)) out.push({ code: 'number', world: id, detail: `param "${k}" is not a number` });
        else if ((c.min != null && n < c.min) || (c.max != null && n > c.max)) out.push({ code: 'range', world: id, detail: `param "${k}" = ${n} is outside ${c.min}..${c.max}` });
      }
    }
  }
  return out;
}

/** Problems with one break-it goal against a scene class: [{ code, goal, detail }]. */
export function goalProblems(goal, SceneClass = null) {
  const id = goal?.id || '?';
  const out = [];
  if (!isObj(goal)) return [{ code: 'shape', goal: id, detail: 'is not an object' }];
  if (!goal.id) out.push({ code: 'id', goal: id, detail: 'has no id' });
  if (!goal.goal) out.push({ code: 'goal', goal: id, detail: 'has no goal text' });
  if (!isObj(goal.when) || !Object.keys(goal.when).length) out.push({ code: 'when', goal: id, detail: 'has no when{} predicate' });
  if (SceneClass) {
    const W = worldsOf(SceneClass);
    if (goal.world && !(W && W[goal.world])) out.push({ code: 'world', goal: id, detail: `start world "${goal.world}" is not in the scene's WORLDS` });
    const ctl = controlMap(SceneClass);
    const extra = typeof clsOf(SceneClass)?.prototype?.worldValues === 'function'
      && Object.prototype.hasOwnProperty.call(clsOf(SceneClass).prototype, 'worldValues');
    for (const k of Object.keys(goal.when || {})) {
      if (!ctl.has(k) && !extra) out.push({ code: 'param', goal: id, detail: `when.${k} is not a CONTROLS id (and the scene adds no worldValues())` });
    }
    if (isObj(goal.when) && goal.world && W?.[goal.world] && goalMet(goal.when, { ...controlValues({ constructor: clsOf(SceneClass) }), ...W[goal.world].params })) {
      out.push({ code: 'trivial', goal: id, detail: 'the start world already meets the goal' });
    }
  }
  return out;
}

/**
 * Audit row for a scene class: can it carry worlds?
 *   has-worlds    declares WORLDS (problems listed)
 *   can-carry     has value controls (or applyWorldParams) a world could preset
 *   illustration  no parameters: a world would need new scene code
 */
export function auditScene(SceneClass) {
  const C = clsOf(SceneClass);
  const ctl = [...controlMap(C).values()].filter((c) => c.type !== 'button');
  const W = worldsOf(C);
  const hasApply = typeof C?.prototype?.applyWorldParams === 'function';
  const verdict = W ? 'has-worlds' : (ctl.length || hasApply ? 'can-carry' : 'illustration');
  return {
    verdict,
    worlds: W ? Object.keys(W) : [],
    params: ctl.map((c) => ({ id: c.id, type: c.type, ...(Array.isArray(c.options) ? { options: c.options.length } : {}) })),
    seekable: !!C?.SEEKABLE,
    problems: worldProblems(C),
  };
}

// ---------------------------------------------------------------- scene state (P-125, additive)
// Optional scene members for a decision-problem host (DESIGN P-125 2.1-2.3):
//   static METHODS = { <methodId>: { step: '<stepId>', keys?: ['<outcome key>', ...] } }
//   static PARAMS  = { ... }               world defaults; content params override
//   static outcome(params)                 params without `method` -> the true world; with `method` -> that
//                                          method's claim (same keys) or { dead: '<reasonId>' }; params.from -> ECF
//   applyState(state)                      deterministic: { params, upTo, run, compare, play }
// A scene with none of these keeps working exactly as before.

/** True when the scene (instance) can take a decision-path state. */
export const hasState = (scene) => !!scene && typeof scene.applyState === 'function';

const sortDeep = (v) => {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (!isObj(v)) return v === undefined ? null : v;
  const out = {};
  for (const k of Object.keys(v).sort()) if (v[k] !== undefined) out[k] = sortDeep(v[k]);
  return out;
};
/** A stable JSON key for a state (object keys sorted at every depth, undefined dropped). */
export const stateKey = (S) => JSON.stringify(sortDeep(S === undefined ? null : S));

/**
 * A state scene calls this once its applyState(state) ride has settled: fires `sim:state` { key }
 * on EventBus and as a DOM CustomEvent on scene.container (bubbles, composed). Never throws.
 */
export function emitState(scene, key) {
  const detail = { key };
  try { EventBus.emit('sim:state', detail); } catch { /* never breaks a scene */ }
  try {
    if (scene?.container && typeof CustomEvent === 'function') {
      scene.container.dispatchEvent(new CustomEvent('sim:state', { detail, bubbles: true, composed: true }));
    }
  } catch { /* fake DOM in tests */ }
  return detail;
}

function callOutcome(C, params) {
  if (typeof C?.outcome !== 'function') return null;
  try {
    const r = C.outcome(params);
    return isObj(r) ? r : null;
  } catch { return null; }
}
const withDefaults = (C, params) => ({ ...(isObj(C?.PARAMS) ? C.PARAMS : {}), ...(isObj(params) ? params : {}) });

/** What method `method` claims for a world (PARAMS defaults + params), or null when outcome throws / returns no object. */
export function claimOf(sceneOrClass, params, method) {
  const C = clsOf(sceneOrClass);
  return callOutcome(C, { ...withDefaults(C, params), method });
}

/** The true world (no method) for PARAMS defaults + params, or null. */
export function truthOf(sceneOrClass, params) {
  const C = clsOf(sceneOrClass);
  const p = withDefaults(C, params);
  delete p.method;
  return callOutcome(C, p);
}

/** Problems with a scene class's METHODS / PARAMS / outcome: [{ code, method?, detail }] (empty = fine, or none declared). */
export function stateProblems(SceneClass) {
  const C = clsOf(SceneClass);
  const M = C?.METHODS;
  if (M == null) return [];
  if (!isObj(M) || !Object.keys(M).length) return [{ code: 'shape', method: '?', detail: 'static METHODS is not a non-empty object map' }];
  const out = [];
  if (C.PARAMS != null && !isObj(C.PARAMS)) out.push({ code: 'params', method: '?', detail: 'static PARAMS is not an object' });
  if (typeof C.outcome !== 'function') return [...out, { code: 'outcome', method: '?', detail: 'declares METHODS but no static outcome(params)' }];
  for (const [id, m] of Object.entries(M)) {
    if (!isObj(m) || typeof m.step !== 'string' || !m.step) out.push({ code: 'shape', method: id, detail: 'needs { step: "<stepId>" }' });
    else if (m.keys != null && (!Array.isArray(m.keys) || m.keys.some((k) => typeof k !== 'string'))) out.push({ code: 'shape', method: id, detail: 'keys must be an array of outcome keys' });
  }
  const truth = truthOf(C, {});
  if (!truth) return [...out, { code: 'outcome', method: '?', detail: 'outcome(PARAMS) throws or returns no object' }];
  if (typeof truth.dead === 'string') out.push({ code: 'outcome', method: '?', detail: 'the true world is a dead end' });
  for (const [id, m] of Object.entries(M)) {
    for (const k of (isObj(m) && Array.isArray(m.keys) ? m.keys : [])) {
      if (truth[k] === undefined) out.push({ code: 'truth-key', method: id, detail: `outcome(truth) has no key "${k}" (METHODS.${id}.keys)` });
    }
    const c = claimOf(C, {}, id);
    if (!c) { out.push({ code: 'method', method: id, detail: `outcome({ method: "${id}" }) throws or returns no object` }); continue; }
    if ('dead' in c) {
      if (typeof c.dead !== 'string' || !c.dead) out.push({ code: 'dead', method: id, detail: 'a dead end must be { dead: "<reasonId>" }' });
      continue;
    }
    for (const k of Object.keys(c)) if (truth[k] === undefined) out.push({ code: 'truth-key', method: id, detail: `the claim has key "${k}" that outcome(truth) lacks` });
  }
  return out;
}

// ---------------------------------------------------------------- episode states (socratic-episode@1, v0.3)

function locText(v, lang = 'en') {
  if (typeof v === 'string') return v;
  if (isObj(v)) return typeof v[lang] === 'string' ? v[lang] : (typeof v.en === 'string' ? v.en : '');
  return '';
}

function optVal(o) {
  if (isObj(o)) return 'value' in o ? o.value : o.id;
  return o;
}

/**
 * Normalize a scene's `static EPISODE_STATES` to
 * `{ [id]: { beat, count, world, params, interactiveControls, ariaLabel, observations } }`, or null.
 */
export function episodeStatesOf(sceneOrClass) {
  const raw = clsOf(sceneOrClass)?.EPISODE_STATES;
  if (!isObj(raw)) return null;
  const out = {};
  for (const [id, s] of Object.entries(raw)) {
    if (!isObj(s)) continue;
    out[id] = {
      beat: Number.isInteger(s.beat) ? s.beat : null,
      count: Number.isInteger(s.count) ? s.count : null,
      world: typeof s.world === 'string' ? s.world : null,
      params: isObj(s.params) ? { ...s.params } : null,
      interactiveControls: Array.isArray(s.interactiveControls)
        ? s.interactiveControls.map(String)
        : [],
      ariaLabel: s.ariaLabel ?? null,
      observations: isObj(s.observations) ? s.observations : null,
    };
  }
  return Object.keys(out).length ? out : null;
}

/**
 * Emit a simulation observation event with explicit provenance (`learner` vs `programmatic`).
 * Blocks `learner` observations for controls not listed in `scene._episodeInteractiveControls`.
 */
export function emitObservation(scene, { control, value, source = 'learner' } = {}) {
  const prov = source === 'learner' ? 'learner' : 'programmatic';
  const ctl = String(control ?? '');
  if (!ctl) return null;
  if (
    prov === 'learner'
    && Array.isArray(scene?._episodeInteractiveControls)
    && !scene._episodeInteractiveControls.includes(ctl)
  ) {
    return null;
  }
  const detail = { control: ctl, value, source: prov };
  try {
    if (scene?.container && typeof CustomEvent === 'function') {
      scene.container.dispatchEvent(new CustomEvent('sim:observation', { detail, bubbles: true, composed: true }));
    }
  } catch { /* fake DOM in Node tests */ }
  try {
    scene?._onObservation?.(detail);
  } catch { /* never breaks a scene */ }
  return detail;
}

/**
 * Apply a declarative `EPISODE_STATES[stateId]` programmatically without emitting learner observations.
 */
export function applyEpisodeState(scene, stateId) {
  const states = episodeStatesOf(scene);
  const spec = states?.[stateId];
  if (!spec) {
    throw new Error(`SceneWorlds.applyEpisodeState: unknown state "${stateId}"`);
  }
  scene._applyingEpisodeState = true;
  scene._episodeInteractiveControls = [...(spec.interactiveControls || [])];
  try {
    if (Number.isInteger(spec.beat) || Number.isInteger(spec.count)) {
      scene.onBeatChange?.(spec.beat ?? 0, spec.count ?? 0);
    }
    if (spec.world) {
      applyWorld(scene, spec.world, { source: 'episode' });
    }
    if (spec.params) {
      const { controls, rest } = splitParams(scene, spec.params);
      for (const [k, v] of controls) scene.onControlChange?.(k, v);
      if (Object.keys(rest).length) scene.applyWorldParams?.(rest, stateId);
    }
    scene.applyEpisodeStateCustom?.(stateId, spec);
    scene.requestUiUpdate?.();
  } finally {
    scene._applyingEpisodeState = false;
  }
  return spec;
}

/**
 * Validate `EPISODE_STATES`, `interactiveControls`, localised `observations` parity,
 * and (when `graph` is provided) graph state references and non-spoiled `observe` params.
 * Returns `Array<{ level: 'FAIL'|'WARN', code: string, state?: string, detail: string }>`.
 */
export function episodeSceneProblems(SceneClass, graph = null) {
  const C = clsOf(SceneClass);
  const raw = C?.EPISODE_STATES;
  const out = [];
  const fail = (code, state, detail) => out.push({ level: 'FAIL', code, state, detail });

  const graphUsesSim = isObj(graph?.nodes)
    && Object.values(graph.nodes).some((n) => isObj(n) && (n.simulationState || n.requiredObservation || n.requiredObservations));

  if (raw == null) {
    if (graphUsesSim) fail('ep-scene-missing-states', '?', 'Graph references simulationState but scene declares no static EPISODE_STATES');
    return out;
  }
  if (!isObj(raw)) {
    fail('ep-scene-shape', '?', 'static EPISODE_STATES must be an object map');
    return out;
  }

  const ctlMap = controlMap(C);
  const worlds = worldsOf(C);

  for (const [stateId, st] of Object.entries(raw)) {
    if (!isObj(st)) {
      fail('ep-scene-state-shape', stateId, 'EPISODE_STATES entry must be an object');
      continue;
    }
    if (!locText(st.ariaLabel).trim()) {
      fail('ep-scene-aria', stateId, `EPISODE_STATES["${stateId}"] must declare a non-empty ariaLabel.en`);
    }
    if (st.world != null && !(worlds && worlds[st.world])) {
      fail('ep-scene-world', stateId, `EPISODE_STATES["${stateId}"].world "${st.world}" is not in static WORLDS`);
    }
    if (st.interactiveControls !== undefined && !Array.isArray(st.interactiveControls)) {
      fail('ep-scene-ic-type', stateId, `EPISODE_STATES["${stateId}"].interactiveControls must be an array`);
      continue;
    }
    const ic = Array.isArray(st.interactiveControls) ? st.interactiveControls.map(String) : [];
    for (const ctlId of ic) {
      const ctl = ctlMap.get(ctlId);
      if (!ctl) {
        fail('ep-scene-ic-unknown', stateId, `interactiveControls references unknown CONTROLS id "${ctlId}"`);
        continue;
      }
      const obsEntry = st.observations?.[ctlId];
      if (!obsEntry) {
        fail('ep-scene-obs-missing', stateId, `interactiveControls includes "${ctlId}" but observations["${ctlId}"] is missing`);
        continue;
      }
      if (Array.isArray(ctl.options) && ctl.options.length > 0) {
        for (const opt of ctl.options) {
          const v = String(optVal(opt));
          if (!isObj(obsEntry) || !locText(obsEntry[v]).trim()) {
            fail('ep-scene-obs-option', stateId, `observations["${ctlId}"]["${v}"] is missing localised text`);
          }
        }
      } else if (typeof obsEntry === 'string' || (isObj(obsEntry) && typeof obsEntry.en === 'string')) {
        if (!locText(obsEntry).trim()) {
          fail('ep-scene-obs-empty', stateId, `observations["${ctlId}"] text is empty`);
        }
      } else if (!isObj(obsEntry) || Object.keys(obsEntry).length === 0) {
        fail('ep-scene-obs-empty', stateId, `observations["${ctlId}"] must provide localised observation text`);
      }
    }
  }

  if (isObj(graph?.nodes)) {
    const states = episodeStatesOf(C) || {};
    for (const [nid, node] of Object.entries(graph.nodes)) {
      if (!isObj(node) || !node.simulationState) continue;
      const spec = states[node.simulationState];
      if (!spec) {
        fail('ep-scene-state-ref', node.simulationState, `Node "${nid}" references missing EPISODE_STATES["${node.simulationState}"]`);
        continue;
      }
      if (node.kind === 'observe') {
        const reqs = isObj(node.requiredObservation)
          ? [node.requiredObservation]
          : (Array.isArray(node.requiredObservations) ? node.requiredObservations.filter(isObj) : []);
        for (const req of reqs) {
          const ctl = String(req.control);
          if (!spec.interactiveControls.includes(ctl)) {
            fail('ep-scene-obs-locked', node.simulationState, `Observe node "${nid}" requires control "${ctl}" not in interactiveControls`);
          }
          if (isObj(spec.params) && Object.prototype.hasOwnProperty.call(spec.params, ctl) && same(spec.params[ctl], req.value)) {
            fail('ep-scene-prespoiled', node.simulationState, `Observe node "${nid}" state "${node.simulationState}" pre-sets ${ctl}=${JSON.stringify(req.value)}, spoiling requiredObservation`);
          }
        }
      }
    }
  }

  return out;
}
