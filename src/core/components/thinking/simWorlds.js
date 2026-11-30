import { html, nothing } from 'lit';
import { worldsOf, hasWorld, worldLabel, goalMet, splitParams } from '../../../simulations/base/SceneWorlds.js';
import { worldTurn } from './worldTurn.js';
import { CUES, emitCue } from '../../cues.js';
import './WorldLever.js';
import './BreakIt.js';

/**
 * simWorlds.js - a block's sim worlds (Q-135c S3): the world lever, the start world and the
 * break-it goals, for a host that owns a simulation frame (content-block@1 today). The host keeps
 * the scene; this keeps the bookkeeping, the logging and the two templates.
 *
 * content-block@1 `simulation` fields (lesson + preview; all optional):
 *   world:   "<id>"                 applied once after the scene's setup(), before its first
 *                                   onBeatChange. An id not in the scene's WORLDS: console.warn, ignored.
 *   worlds:  true | ["<id>", ...]   the world lever (<world-lever>) with these worlds (true = all, in
 *                                   WORLDS order). Fewer than 2 known ids: no lever (console.warn).
 *   breakIt: [{ id, goal: { en }, world?: "<id>", when: { <param>: <match> }, done?: { en } }]
 *                                   goal cards (<break-it-goal>). Optional, never gate Next, no XP.
 *                                   when: SceneWorlds.goalMet against scene.worldValues().
 *
 * Behaviour:
 *   - A lever pick runs worldTurn on the host's own frame, then scene.setWorld(id, { source: 'lever' }),
 *     and logs `world` { blockId, world, from, via: 'lever' }.
 *   - "Try it" on a goal sets its start world (if any; worldTurn + setWorld, source 'block', logged
 *     `world` via 'block'), counts moves from there and marks the goal as being tried.
 *   - Goals are checked after every host control send (host calls afterSend()), lever switch,
 *     `sim:world`, and a change / pointerup / click bubbling out of the scene's container (a scene whose
 *     values change on their own, e.g. a volley that finishes, dispatches a bubbling `change` there).
 *     A goal is met only after at least one learner move (a control send, a lever switch, a pointerup
 *     in the scene) since the scene mounted or the goal's Try it; a start state never counts.
 *   - Met: the card shows its done state, cue:found (the look answers: Quill cheers, plain ticks),
 *     `break-it` { blockId, goalId, world, moves } logged once per goal per mount (moves since the
 *     goal's Try it, else since the scene mounted). Met goals live per mount.
 *   - Writes only through ctx.logCalibration, never in a preview (ctx.previewOnly) or without ctx.
 */

const txt = (v) => (v == null ? '' : typeof v === 'string' ? v : (v.en ?? Object.values(v)[0] ?? ''));
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

/** The lever's worlds for a scene class: [{ id, label }] (2+), or null. Pure. */
export function leverWorlds(spec, SceneClass) {
  if (!spec) return null;
  const W = worldsOf(SceneClass);
  if (!W) return null;
  const ids = spec === true ? Object.keys(W) : Array.isArray(spec) ? spec.filter((id) => typeof id === 'string') : [];
  const known = ids.filter((id) => W[id]);
  const out = [...new Set(known)].map((id) => ({ id, label: worldLabel(SceneClass, id) }));
  return out.length >= 2 ? out : null;
}

/**
 * Do a world's params still hold in `vals`? Only the params the scene reports are compared
 * (a param it never reports, e.g. one only applyWorldParams() reads, cannot unmark the world);
 * none reported: true. Pure.
 */
export function worldHolds(params, vals) {
  const known = Object.fromEntries(Object.entries(params || {}).filter(([k]) => vals && Object.prototype.hasOwnProperty.call(vals, k)));
  return !Object.keys(known).length || goalMet(known, vals);
}

/**
 * The world whose params match the scene's values now (null: none). The world last set wins while
 * its params still hold; once the learner moves the scene's own controls away from it, the first
 * other world that matches, else none (P-094). Pure on scene methods.
 */
export function matchWorld(scene) {
  const cur = scene?.currentWorld?.() ?? null;
  const W = worldsOf(scene);
  if (!W) return cur;
  let vals;
  try { vals = scene.worldValues?.() || {}; } catch { return cur; }
  if (cur && (!W[cur] || worldHolds(W[cur].params, vals))) return cur;
  for (const [id, w] of Object.entries(W)) {
    const reported = Object.keys(w.params).filter((k) => Object.prototype.hasOwnProperty.call(vals, k));
    if (id !== cur && reported.length && goalMet(Object.fromEntries(reported.map((k) => [k, w.params[k]])), vals)) return id;
  }
  return null;
}

/** The goals worth showing: an id, goal text and a when{}. */
export function goalsOf(spec) {
  return (Array.isArray(spec) ? spec : []).filter((g) => isObj(g) && g.id && g.goal && isObj(g.when) && Object.keys(g.when).length);
}

export class SimWorldsHost {
  /**
   * @param {import('lit').LitElement} el  the host element (requestUpdate, look)
   * @param {{ blockId?: () => string|null, ctx?: () => object|null, look?: () => string }} o
   */
  constructor(el, o = {}) {
    this.el = el;
    this._blockId = o.blockId || (() => null);
    this._ctx = o.ctx || (() => null);
    this._look = o.look || (() => 'quill');
    this.sim = null;
    this.scene = null;
    this.container = null;
    this.current = null;
    this.busy = false;
    this.moves = 0;
    this.met = new Set();
    this.trying = null;
    this._off = null;
  }

  /** The block's `simulation` object (call from init). */
  setSimulation(sim) { this.sim = isObj(sim) ? sim : null; }

  get wanted() { return !!(this.sim && (this.sim.world || this.sim.worlds || goalsOf(this.sim.breakIt).length)); }

  /** After the scene's setup(), before its first onBeatChange: start world + listeners. */
  attach(scene, container) {
    this.detach();
    this.scene = scene;
    this.container = container;
    if (!this.sim || !scene) return;
    const start = this.sim.world;
    if (typeof start === 'string' && start) {
      if (hasWorld(scene, start)) {
        try { scene.setWorld(start, { source: 'block' }); } catch (e) { console.warn('simulation.world failed', e); }
      } else console.warn(`simulation.world "${start}" is not one of the scene's WORLDS; ignored`);
    }
    if (this.sim.worlds && !this.levers()) console.warn('simulation.worlds: the scene declares fewer than 2 of these worlds; no lever');
    this.current = matchWorld(scene);
    if (!container) return;
    const onWorld = (e) => { this.current = e.detail?.world ?? this.current; this.evaluate(); this.el.requestUpdate(); };
    // One tap is a pointerup and a click: only the pointerup counts as a move.
    const onMove = () => { this.moves++; this.evaluate(); this._remark(); };
    const onChange = () => { this.evaluate(); this._remark(); };
    container.addEventListener('sim:world', onWorld);
    container.addEventListener('pointerup', onMove);
    container.addEventListener('click', onChange);
    container.addEventListener('change', onChange);
    this._off = () => {
      container.removeEventListener('sim:world', onWorld);
      container.removeEventListener('pointerup', onMove);
      container.removeEventListener('click', onChange);
      container.removeEventListener('change', onChange);
    };
  }

  detach() {
    this._off?.();
    this._off = null;
    this.scene = null;
    this.container = null;
  }

  /** The host sent a control value to the scene (the host's one send helper calls this). */
  afterSend() {
    this.moves++;
    this.evaluate();
    this._remark();
  }

  /** Lever mark follows the scene's values: none once they leave the marked world, back when they match. */
  _remark() {
    if (this.busy || !this.lever()) return;
    const w = matchWorld(this.scene);
    if (w !== this.current) { this.current = w; this.el.requestUpdate(); }
  }

  levers() { return this.scene ? leverWorlds(this.sim?.worlds, this.scene) : null; }
  lever() { return !!this.levers(); }

  _frame() { return this.container?.closest?.('.sim-host-container') || this.container?.parentElement || this.container; }

  _log(kind, data) {
    const ctx = this._ctx();
    if (!ctx?.logCalibration || ctx.previewOnly) return;
    try { ctx.logCalibration(kind, { ref: this._blockId(), data }); } catch { /* never breaks a lesson */ }
  }

  /** Switch the scene to world `id` through worldTurn. via: 'lever' | 'block'. */
  async turnTo(id, via = 'lever') {
    const scene = this.scene;
    if (this.busy || !hasWorld(scene, id)) return false;
    const from = this.current ?? matchWorld(scene);
    const ws = leverWorlds(true, scene) || [];
    const dir = ws.findIndex((w) => w.id === id) < ws.findIndex((w) => w.id === from) ? -1 : 1;
    this.busy = true;
    this.el.requestUpdate();
    let ok = false;
    try {
      await worldTurn(this._frame(), () => { ok = scene.setWorld(id, { source: via === 'lever' ? 'lever' : 'block' }) !== false; }, { look: this._look(), dir });
    } catch (e) { console.warn('setWorld failed', e); }
    this.busy = false;
    if (ok && this.scene === scene) {
      this.current = id;
      if (from !== id) this._log('world', { blockId: this._blockId(), world: id, from: from ?? null, via });
    }
    this.el.requestUpdate();
    return ok;
  }

  /**
   * Send a whole params map to the scene through worldTurn (the what-if grid's reveal, P-085):
   * CONTROLS ids through onControlChange, the rest once through applyWorldParams(rest, null).
   * Not a learner move: goals do not count it.
   */
  async applyParams(params, { look = false } = {}) {
    const scene = this.scene;
    if (!scene || !isObj(params) || this.busy) return false;
    // look: bring the frame into view first (a phone stacks the scene above the text).
    if (look) this._frame()?.scrollIntoView?.({ block: 'nearest', behavior: globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const { controls, rest } = splitParams(scene, params);
    this.busy = true;
    this.el.requestUpdate();
    try {
      await worldTurn(this._frame(), () => {
        for (const [id, v] of controls) scene.onControlChange?.(id, v);
        if (Object.keys(rest).length) scene.applyWorldParams?.(rest, null);
      }, { look: this._look(), dir: 1 });
    } catch (e) { console.warn('what-if params failed', e); }
    this.busy = false;
    if (this.scene === scene) this.current = matchWorld(scene);
    this.el.requestUpdate();
    return true;
  }

  async _onPick(id) {
    this.moves++;
    await this.turnTo(id, 'lever');
    this.evaluate();
  }

  async _onTry(goal) {
    this.trying = goal.id;
    this.moves = 0;
    if (goal.world && hasWorld(this.scene, goal.world)) await this.turnTo(goal.world, 'block');
    this.el.requestUpdate();
    this._frame()?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }

  /** Check every unmet goal against the scene's values now. */
  evaluate() {
    const scene = this.scene;
    const goals = goalsOf(this.sim?.breakIt);
    if (!scene || !goals.length || this.moves < 1) return;
    let vals;
    try { vals = scene.worldValues?.() || {}; } catch { return; }
    let changed = false;
    for (const g of goals) {
      if (this.met.has(g.id) || !goalMet(g.when, vals)) continue;
      this.met.add(g.id);
      changed = true;
      const world = scene.currentWorld?.() ?? this.current ?? null;
      this._log('break-it', { blockId: this._blockId(), goalId: g.id, world, moves: this.moves });
      this._cheer(g);
    }
    if (changed) this.el.requestUpdate();
  }

  _cheer(g) {
    const host = this.container;
    const r = host?.getBoundingClientRect?.();
    const x = r ? r.left + r.width / 2 : 0;
    const y = r ? r.top + r.height / 2 : 0;
    try {
      emitCue(CUES.FOUND, { x, y, host, key: `break-it:${g.id}`, thing: { x: 0, y: 0, el: host, state: `break-it:${g.id}`, vague: true } });
    } catch { /* never breaks a lesson */ }
  }

  /** The lever template (or nothing). compact: a narrow bar. strip: its own one-line row on the scene. */
  renderLever({ compact = false, strip = false } = {}) {
    const ws = this.levers();
    if (!ws) return nothing;
    return html`<world-lever .worlds=${ws} .value=${this.current} ?compact=${compact} ?strip=${strip} ?busy=${this.busy}
      @world-pick=${(e) => this._onPick(e.detail.world)}></world-lever>`;
  }

  /** The goal cards (or nothing). */
  renderGoals() {
    const goals = goalsOf(this.sim?.breakIt);
    if (!goals.length || !this.scene) return nothing;
    return goals.map((g, i) => html`<break-it-goal .goal=${txt(g.goal)} .done=${txt(g.done)}
      .world=${g.world && hasWorld(this.scene, g.world) ? worldLabel(this.scene, g.world) : ''}
      .state=${this.met.has(g.id) ? 'done' : this.trying === g.id ? 'trying' : 'idle'}
      .index=${i + 1} .total=${goals.length}
      @break-it-try=${() => this._onTry(g)}></break-it-goal>`);
  }
}
