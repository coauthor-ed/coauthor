import { SimulationBase } from './SimulationBase.js';
import { guardInteractiveCanvas } from './TouchGuard.js';
import { useLook, capCorners } from './kit/lookProfile.js';

// ── Type floor ────────────────────────────────────────────────────────────
// Scenes that set `ctx.font = '600 11px Inter'` in code bypass the kit's 14 px floor (366 canvas scenes did, 2026-10-04
// audit). With TYPE_FLOOR on, the scene's own context raises any px size under 14 to 14. It raises the text; it cannot make
// it fit: a label that no longer fits is a layout fix in the scene (migration runbook, WAVE-2). Keep MIN_PX equal to
// the kit's (kit/SimLook.js MIN_PX); the engine does not import the kit.
const FLOOR_PX = 14;
export function floorFontString(v, floor = FLOOR_PX) {
  return String(v).replace(/(\d+(?:\.\d+)?)px/, (m, n) => (parseFloat(n) < floor ? `${+floor.toFixed(2)}px` : m));
}
/** Wrap the context's `font` setter. `desc` is the prototype's descriptor for 'font' (injected by tests); no accessor, no change.
 *  `floorOf()` returns the current floor in design px (default 14); it is read on every assignment, so it can follow a resize. */
export function installFontFloor(ctx, desc = (typeof CanvasRenderingContext2D !== 'undefined'
  ? Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'font') : null), floorOf = () => FLOOR_PX) {
  if (!ctx || !desc || !desc.set || !desc.get) return false;
  Object.defineProperty(ctx, 'font', {
    configurable: true,
    get() { return desc.get.call(this); },
    set(v) { desc.set.call(this, floorFontString(v, floorOf())); },
  });
  return true;
}

// Shown-size floor (P-136 item 12). A 680 px scene shown 358 px wide on a phone draws 17 px text at 9 px. With
// `static SHOWN_FONT_FLOOR = 13` the floor is 13 SHOWN px: design floor = 13 x WIDTH / shown width, recomputed on resize,
// so text grows only on a narrow canvas (at or above design width the floor is 13 design px). TYPE_FLOOR still adds its
// 14 design px minimum. Before layout (shown width 0) only TYPE_FLOOR applies.
/** Design-px font floor for a scene class shown `shownW` css px wide. 0 = no floor. */
export function fontFloorFor(C, shownW) {
  const base = C.TYPE_FLOOR ? FLOOR_PX : 0;
  const shown = Number(C.SHOWN_FONT_FLOOR) || 0;
  if (!(shown > 0) || !(shownW > 0)) return base;
  return Math.max(base, (shown * C.WIDTH) / shownW);
}


/**
 * CanvasSimulation — Abstract base for canvas-drawn simulations.
 *
 * Used for chemistry (molecular bonds, reactions), biology (cell division,
 * diffusion), and any simulation that needs a custom 2D drawing loop rather
 * than a rigid-body physics engine.
 *
 * Subclasses override:
 *   - async setup()             — call super.setup() then initialise scene data.
 *   - _tick(ctx, dt)            — draw one frame. Called at ~60fps while running.
 *   - _drawInitialFrame(ctx)    — optional: draw the static paused-state frame.
 *
 * Example subclass:
 *
 *   class PendulumCanvasScene extends CanvasSimulation {
 *     static WIDTH = 500; static HEIGHT = 400;
 *
 *     async setup() {
 *       await super.setup();
 *       this.angle = Math.PI / 4;  // initialise scene state
 *       this._drawInitialFrame(this._ctx);
 *     }
 *
 *     _tick(ctx, dt) {
 *       ctx.clearRect(0, 0, this._canvas.width, this._canvas.height);
 *       // ... draw pendulum
 *     }
 *   }
 */
export class CanvasSimulation extends SimulationBase {
  /** Controls are all visible and enabled unless a subclass says otherwise
   *  (SimControls calls these); a scene need not re-implement them. */
  isControlHidden() { return false; }
  isControlDisabled() { return false; }

  /** Override in subclass to set scene dimensions. */
  static WIDTH  = 600;
  static HEIGHT = 400;

  /** Comes to rest by default (inherited `false`, restated here so nobody
   *  "fixes" it): the loop parks once the animation budget runs out. Declare
   *  `static CONTINUOUS = true` in a subclass only for motion that never
   *  ends. A subclass keeps itself alive with `onBeatChange`/`onControlChange`
   *  (automatic) and `this.animateFor(ms)` from pointer handlers, timers and
   *  any run longer than DEFAULT_TRANSITION_MS - see SimulationBase's class
   *  doc for the full rules. */
  static CONTINUOUS = false;

  /** OPT-IN (measured 2026-10-05: removes about 75 percent of text issues but 15 percent of scenes then overflow, so it is not default-on).
   `static TYPE_FLOOR = true` in a scene raises canvas text set in code under 14 px to 14 (see installFontFloor); fix what overflows. */
  static TYPE_FLOOR = false;

  /** OPT-IN, default 0 (off). `static SHOWN_FONT_FLOOR = 13` keeps canvas text at least 13 px as SHOWN on screen (see
   fontFloorFor): on a 390 phone that is about 25 design px, so check the scene's layout at 390 when you opt in. */
  static SHOWN_FONT_FLOOR = 0;

  /** Crisp rendering on high-density screens and full-width stages: the backing
   *  buffer matches the physical pixels the canvas is shown at (`shownWidth * dpr`),
   *  clamped to [1x, 2x] the logical design size, with `ctx.setTransform(s, 0, 0, s, 0, 0)`
   *  so subclasses keep drawing in logical `WIDTH x HEIGHT` coordinates. Re-fits
   *  automatically on resize. Opt out with `static HIDPI = false`. */
  static HIDPI = true;

  constructor(container) {
    super(container);
    this._canvas     = null;
    this._ctx        = null;
    this._dpr        = 1;
    this._backingFit = null;
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────

  async setup() {
    const looking = useLook(this.container);   // the look drawing code reads with lookOf()
    if (looking) await looking;
    const W = this.constructor.WIDTH;
    const H = this.constructor.HEIGHT;

    this._canvas = document.createElement('canvas');
    this._canvas.width  = W;
    this._canvas.height = H;
    this._canvas.style.cssText = 'display:block;width:100%;height:auto;';
    this.container.appendChild(this._canvas);
    // A canvas the scene wires a pointerdown on gets touch-action: none, so a finger drag
    // on it is not also a page scroll. (TOUCH_AUTO = false: the scene sets it itself.)
    if (this.constructor.TOUCH_AUTO !== false) guardInteractiveCanvas(this._canvas);

    this._ctx = this._canvas.getContext('2d');
    this._dpr = 1;
    this._backingFit = { fitted: false, ro: null };
    this._fitBackingStore();
    capCorners(this._ctx);
    const C = this.constructor;
    if (C.HIDPI && this._canvas && typeof ResizeObserver === 'function') {
      this._backingFit.ro = new ResizeObserver(() => {
        if (this._fitBackingStore()) this.refreshTheme();
      });
      this._backingFit.ro.observe(this._canvas);
    }
    if (Number(C.SHOWN_FONT_FLOOR) > 0) {
      const sf = this._shownFloor = { px: fontFloorFor(C, this._canvas.clientWidth), ro: null };
      installFontFloor(this._ctx, undefined, () => sf.px);
      if (typeof ResizeObserver === 'function') {
        // Created before any subclass observer, so it runs first in a resize and the subclass redraw uses the new floor.
        sf.ro = new ResizeObserver(() => {
          if (!this._canvas) return;
          const w = this._canvas.clientWidth;
          if (!w) return;   // hidden: keep the last floor
          const px = fontFloorFor(C, w);
          if (Math.abs(px - sf.px) < 0.25) return;
          sf.px = px;
          this.refreshTheme();
        });
        sf.ro.observe(this._canvas);
      }
    } else if (C.TYPE_FLOOR) installFontFloor(this._ctx);

    // Base class wires IntersectionObserver + visibilitychange
    await super.setup();
  }

  /**
   * Fit the canvas backing buffer to the physical pixels it is shown at
   * (`shownWidth * devicePixelRatio`), clamped to [1x, 2x] logical design size.
   * Before layout (`clientWidth === 0`), falls back to `min(2, devicePixelRatio)`.
   * Returns true when the backing buffer resized (clearing the canvas).
   */
  _fitBackingStore() {
    const cv = this._canvas;
    const C = this.constructor;
    if (!cv || !this._ctx) return false;
    const state = this._backingFit || (this._backingFit = { fitted: false, ro: null });
    const real = Math.max(1, Number(globalThis.devicePixelRatio) || 1);
    const shown = cv.clientWidth;
    if (!shown && state.fitted) return false;   // hidden (display: none): keep the last fit
    const s = C.HIDPI
      ? (shown > 0 ? Math.min(2, Math.max(1, (shown * real) / C.WIDTH)) : Math.min(2, real))
      : 1;
    const w = Math.round(C.WIDTH * s);
    const h = Math.round(C.HEIGHT * s);
    if (cv.width === w && cv.height === h) {
      state.fitted = true;
      this._dpr = w / C.WIDTH;
      if (this._dpr !== 1) this._ctx.setTransform?.(this._dpr, 0, 0, this._dpr, 0, 0);
      return false;
    }
    // Ignore tiny jitters (a scrollbar, sub-pixel layout): only re-fit on a 4 percent change.
    if (state.fitted && Math.abs(w - cv.width) / cv.width < 0.04) return false;
    state.fitted = true;
    this._dpr = w / C.WIDTH;
    cv.width = w;
    cv.height = h;
    this._ctx.setTransform?.(this._dpr, 0, 0, this._dpr, 0, 0);
    return true;
  }

  step(dtMs) {
    if (!this.allowResume || !this._ctx) return;
    if (this._dpr !== 1) this._ctx.setTransform?.(this._dpr, 0, 0, this._dpr, 0, 0);
    this._tick(this._ctx, dtMs / 1000);
  }

  destroy() {
    this._backingFit?.ro?.disconnect();
    this._shownFloor?.ro?.disconnect();
    if (this._canvas) this._canvas.remove();
    super.destroy();   // calls pause(), disconnects observer
  }

  /**
   * Default theme-change repaint: subclasses implementing `_reloadColors()`
   * get a live repaint for free. Never routes through resume()/start() — this
   * only repaints, it never begins/resumes advancing the simulation.
   */
  refreshTheme() {
    if (!this._ctx) return;
    if (this._dpr !== 1) this._ctx.setTransform?.(this._dpr, 0, 0, this._dpr, 0, 0);
    if (this._hasStarted) {
      // Idempotent repaint of current state — advances nothing (dt=0), just
      // redraws with the freshly-reloaded this.colors. Requires _tick() to
      // fully clear+redraw each call (true for the standard pattern used here).
      this._tick(this._ctx, 0);
    } else {
      // Never started yet (e.g. a paused initial frame shown pre-play) — show
      // the initial pose, which is the correct state to be re-themed anyway.
      this._drawInitialFrame(this._ctx);
    }
  }

  // ── Abstract hooks ────────────────────────────────────────────────────────

  /**
   * Draw one animation frame. dt = seconds elapsed since last frame.
   * Must be overridden by subclass.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} dt
   */
  _tick(_ctx, _dt) {
    throw new Error('CanvasSimulation._tick() must be overridden by the subclass.');
  }

  /**
   * Optional: draw the static initial scene shown before play is triggered.
   * Default is a no-op; subclasses may override for a meaningful first frame.
   * @param {CanvasRenderingContext2D} ctx
   */
  _drawInitialFrame(_ctx) { /* no-op by default */ }

  get canvas() { return this._canvas; }
  get ctx()    { return this._ctx; }
  get dpr()    { return this._dpr; }
}
