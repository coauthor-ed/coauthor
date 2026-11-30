import { html, nothing } from 'lit';
import { normGrid, exprTruth, outcomeTruth, simBase, truthsFor, calibrationRows } from '../../metacog/whatIf.js';

/**
 * whatIfHost.js - a content block's what-if grid (P-085 part A). content-block@1 keeps
 * the scene; this keeps the truth, the logging and the template.
 *
 * content-block@1 fields (lesson + preview, never a test; all optional):
 *   simulation.whatIf: { ...grid, params?: { <param>: value } }
 *       truth from the scene's pure `static outcome(params)`. The before state is the scene's
 *       CONTROLS values, then simulation.world's params, then whatIf.params. A lever sets params
 *       (`set`, a number, a literal, or an expression in the before params) and / or a `world`.
 *       After the reveal the scene is sent the changed params (worldTurn on the frame: CONTROLS
 *       ids through onControlChange, the rest through applyWorldParams), and Before / After chips
 *       switch it back and forth.
 *   whatIf: { ...grid, params: { <name>: number }, derive?: { <name>: "expr" } }
 *       no sim: truth from params + derive (core/math/params.js evalExpr), like math-workspace turn.grid.
 * Grid shape: core/metacog/whatIf.js header. It shows at the block's last beat, at most one per
 * block. A round logs one `whatif` row per output and a stake row (a confident miss is a Surprise).
 */

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** The block's grid spec and host kind, or null. Pure. */
export function blockWhatIf(data) {
  if (isObj(data?.simulation?.whatIf) && data.simulation.src) return { spec: data.simulation.whatIf, host: 'sim' };
  if (isObj(data?.whatIf)) return { spec: data.whatIf, host: 'nosim' };
  return null;
}

/** The truths for a block's grid (SceneClass for a sim grid). Pure; throws on a bad spec. */
export function blockTruths(data, SceneClass) {
  const w = blockWhatIf(data);
  if (!w) return null;
  const g = normGrid(w.spec);
  if (w.host === 'nosim') {
    const values = isObj(w.spec.params) ? w.spec.params : {};
    return { grid: g, base: values, truths: truthsFor(g, exprTruth(values, w.spec.derive)) };
  }
  if (typeof SceneClass?.outcome !== 'function') throw new Error('simulation.whatIf: the scene has no static outcome(params)');
  const base = simBase(SceneClass, { world: data.simulation.world ?? null, params: w.spec.params });
  return { grid: g, base, truths: truthsFor(g, outcomeTruth(SceneClass, base)) };
}

export class WhatIfHost {
  /**
   * @param {import('lit').LitElement} el the host element
   * @param {{ blockId: () => string|null, ctx: () => object|null, worlds: import('./simWorlds.js').SimWorldsHost }} o
   */
  constructor(el, o) {
    this.el = el;
    this._blockId = o.blockId;
    this._ctx = o.ctx;
    this._worlds = o.worlds;
    this.data = null;
    this._for = null;
    this._t = null;
    this._loading = null;
    this._after = false;
  }

  setData(data) { this.data = data; this._for = null; this._t = null; this._after = false; }

  get kind() { return blockWhatIf(this.data)?.host ?? null; }

  /** Load the grid pieces once (the block calls this when the block has a grid). */
  load() {
    if (!this.kind || this._loading) return this._loading;
    this._loading = Promise.all([
      import('./WhatIfGrid.js'),
      import('./StakeChip.js').catch(() => null),
    ]).then(() => this.el.requestUpdate()).catch((e) => console.warn('what-if grid failed to load', e));
    return this._loading;
  }

  _truths(SceneClass) {
    const key = this.kind === 'sim' ? SceneClass : this.data;
    if (this._for === key && this._t) return this._t;
    this._for = key;
    try { this._t = blockTruths(this.data, SceneClass); } catch (e) { console.warn(String(e.message || e)); this._t = null; }
    return this._t;
  }

  /** The grid template, or nothing. scene / SceneClass: the mounted scene (sim grids only). */
  render({ scene = null, SceneClass = null } = {}) {
    const kind = this.kind;
    if (!kind || !customElements.get('what-if-grid')) return nothing;
    if (kind === 'sim' && (!scene || !SceneClass)) return nothing;
    const t = this._truths(SceneClass);
    if (!t) return nothing;
    const spec = blockWhatIf(this.data).spec;
    // a no-sim grid on a block that also shows a scene: say the picture does not follow it (P-144)
    const note = kind === 'nosim' && this.data?.simulation?.src ? 'The picture above does not change for this what-if: the numbers here are the answer.' : '';
    return html`<what-if-grid class="cb-whatif" .grid=${spec} .truths=${t.truths} host=${kind}
      ?canShow=${kind === 'sim'} ?noStake=${spec.confidence === false} .note=${note}
      @whatif-lever=${() => this._onLever(t)}
      @whatif-done=${(e) => this._onDone(e.detail, t)}
      @whatif-show=${(e) => this._onShow(e.detail, t)}></what-if-grid>`;
  }

  /** A new lever picked: a scene left on the last After world goes back to Before, so the next guess starts clean (P-144). */
  _onLever(t) {
    if (this.kind !== 'sim' || !this._after) return;
    this._after = false;
    Promise.resolve(this._worlds?.applyParams(t.base)).then((ok) => { if (ok === false) this._after = true; });
  }

  _onDone(det, t) {
    const lever = t.grid.levers.find((l) => l.id === det.leverId);
    if (this.kind === 'sim' && det.params) { this._after = true; this._worlds?.applyParams(det.params); }
    const ctx = this._ctx();
    if (!ctx?.logCalibration || ctx.previewOnly) return;
    const blockId = this._blockId();
    for (const r of calibrationRows(t.grid, lever, det.judged, { host: this.kind, blockId, gridId: t.grid.id ?? blockId, stake: det.stake ?? null })) {
      try { ctx.logCalibration(r.kind, { ref: blockId, data: r.data }); } catch { /* never breaks a lesson */ }
    }
    if (det.stake && ctx.profileId) {
      import('../../metacog/thinkingLog.js').then((m) => m.logStake(
        ctx.profileId, det.stake, det.judged.score === 1,
        { questionId: blockId, questionKey: ctx.questionKey ?? null },
        { bundleId: ctx.bundleId, lessonId: ctx.lessonId, record: ctx.logCalibration },
      )).catch(() => {});
    }
  }

  _onShow(det, t) {
    if (this.kind !== 'sim') return;
    this._after = det.which === 'after';
    this._worlds?.applyParams(det.which === 'after' ? det.params : t.base, { look: true });
  }
}
