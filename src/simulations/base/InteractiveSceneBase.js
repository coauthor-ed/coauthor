/**
 * InteractiveSceneBase — Abstract base class for all simulations (rAF or DOM based).
 * 
 * Provides basic lifecycle hooks without dictating the render loop (unlike SimulationBase).
 */
import { EventBus } from '../../core/EventBus.js';
import { applyWorld, controlValues, emitObservation } from './SceneWorlds.js';

export class InteractiveSceneBase {
  /**
   * Counterfactual worlds (Q-135c S3): presets of parameters the scene already draws, e.g.
   *   static WORLDS = { thomson: { label: { en: 'Thomson atom' }, params: { model: 'pudding' } }, ... }
   * See SceneWorlds.js for the params rules, break-it goals and the audit.
   */
  static WORLDS = null;

  /**
   * @param {HTMLElement} container The stable DOM element to mount within
   * @param {object} config Opaque sim-specific configuration
   */
  constructor(container, config = {}) {
    this.container = container;
    this.config = config;
    // Worlds bookkeeping under one field (scene subclasses claim many short names).
    this._sceneWorlds = { id: null, seen: {} };
    const orig = this.onControlChange;
    if (typeof orig === 'function') {
      // Remember what the host sent, so worldValues() can answer for scenes without getControlValue().
      this.onControlChange = (id, value, ...rest) => {
        this._sceneWorlds.seen[id] = value;
        return orig.call(this, id, value, ...rest);
      };
    }
  }

  /**
   * Switch to world `id` from static WORLDS. Default: CONTROLS params go through onControlChange,
   * other params to applyWorldParams(rest, id) if defined. Returns true when applied.
   * Override for full control, then call super.setWorld(id) or this.worldChanged(id, params).
   */
  setWorld(id, opts = {}) { return applyWorld(this, id, opts); }

  /** The world last applied, or null. */
  currentWorld() { return this._sceneWorlds?.id ?? null; }

  /** Override (optional) to add values a break-it goal may read; call super and spread it. */
  worldValues() { return controlValues(this, this._sceneWorlds?.seen); }

  /**
   * Record a learner-initiated control observation (e.g. from canvas pointerDown).
   * No-ops during programmatic `applyEpisodeState()` and blocks locked controls.
   */
  recordObservation(control, value) {
    if (this._applyingEpisodeState) return false;
    if (
      Array.isArray(this._episodeInteractiveControls)
      && !this._episodeInteractiveControls.includes(String(control))
    ) {
      return false;
    }
    emitObservation(this, { control, value, source: 'learner' });
    return true;
  }

  /** Records the world and emits `sim:world` (EventBus + a DOM event on the container). */
  worldChanged(id, params = {}, source = null) {
    const from = this._sceneWorlds.id;
    this._sceneWorlds.id = id;
    const detail = { world: id, from, params: { ...params }, source, scene: this };
    try { EventBus.emit('sim:world', detail); } catch { /* never breaks a scene */ }
    try {
      if (this.container && typeof CustomEvent === 'function') {
        this.container.dispatchEvent(new CustomEvent('sim:world', { detail: { world: id, from, params: { ...params }, source }, bubbles: true }));
      }
    } catch { /* fake DOM in tests */ }
  }

  /** Override: create world/context/initial state once. */
  async setup() {}

  /** Override: release GPU/canvas/engine resources. Must be idempotent. */
  destroy() {}

  /** Override: pause any timers or loops. */
  pause() {}

  /** Override: resume any timers or loops. */
  resume() {}

  /**
   * Override (optional): the few values a test reads, as a plain object of numbers, strings and
   * booleans, e.g. { stage: this.stage, picked: this._sel, locked: !!this._done }. drive.mjs
   * exposes it as d.state(); probes read it instead of private fields.
   */
  testState() { return {}; }

  /**
   * Wire bounded ArrowRight/ArrowLeft navigation on `el` (typically the
   * scene's own canvas) without hand-rolling `addEventListener('keydown', ...)`
   * + `preventDefault()` yourself — a pattern that's easy to get wrong.
   * Calling `preventDefault()` unconditionally, even once a step sequence
   * is already clamped at its first/last position and the key didn't
   * actually move anything, permanently traps ArrowRight/Left inside the
   * simulation: the keydown never bubbles out to LessonSession, which
   * treats an *unconsumed* arrow key as "advance/retreat the slide". (This
   * exact bug shipped twice in the perimeter-and-area course before this
   * helper existed.)
   *
   * `stepFn(dir)` — `dir` is `+1` for ArrowRight, `-1` for ArrowLeft — must
   * return whether it actually changed anything. `preventDefault()` (and
   * therefore the swallowing of the key) only happens when it did; at a
   * boundary the key is left alone so it bubbles out normally.
   *
   * @param {HTMLElement} el
   * @param {(dir: 1 | -1) => boolean} stepFn
   * @returns {() => void} unbind — call from the scene's own destroy(), the
   *   same place any other manually-added listener already gets removed.
   */
  bindArrowNavigation(el, stepFn) {
    const handler = (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      if (stepFn(e.key === 'ArrowRight' ? 1 : -1)) e.preventDefault();
    };
    el.addEventListener('keydown', handler);
    return () => el.removeEventListener('keydown', handler);
  }
}
