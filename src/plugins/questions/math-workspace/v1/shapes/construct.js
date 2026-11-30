import { html, css, nothing } from 'lit';
import { MwShapeBase } from '../lib/shapeBase.js';
import { mwBaseStyles, mwPadStyles } from '../lib/styles.js';
import { mathSpan } from '../lib/field.js';
import { rich } from '../lib/rich.js';
import { judgeConstruct } from '../../../../../core/math/construct.js';
import { icCheck } from '../lib/icons.js';

/**
 * <mw-shape-construct> - build puzzle (Q-135b, maths spec 4.5). The learner
 * builds an example with number tiles; a row of locks opens as each
 * predicate holds. No answer key: every valid build passes. An optional twist
 * asks to change ONE number so a different set of locks opens.
 * Assess mode: no live locks; the verdict waits for showGraded.
 */
export class MwConstruct extends MwShapeBase {
  static properties = { ...MwShapeBase.properties, _tick: { state: true } };
  static styles = [mwBaseStyles, mwPadStyles, css`
    .stage { display: flex; flex-direction: column; gap: 12px; }
    .stage + .stage { margin-top: 14px; }
    .stage-title { font-family: var(--font-heading); font-weight: var(--fw-strong); color: var(--text-main); font-size: 1rem; }
    .tiles { display: flex; flex-wrap: wrap; gap: 10px; }
    .tile { display: flex; align-items: center; gap: 6px; padding: 6px 8px; }
    .tile label { font-family: var(--font-heading); font-weight: var(--fw-heavy); min-width: 22px; text-align: center; color: var(--text-muted); }
    .tile input {
      width: 76px; min-height: 44px; padding: 4px 8px; text-align: center;
      font: inherit; font-weight: var(--fw-heavy); font-size: 1.1rem;
      border-radius: 10px; border: 2px solid var(--border-color);
      background: var(--bg-base); color: var(--text-main);
    }
    .tile input:focus-visible { outline: var(--focus-ring); outline-offset: 2px; border-color: var(--primary-color); }
    .tile input.changed { border-color: var(--mw-gold-fill); }
    .tile input[disabled] { opacity: 0.7; }
    .shown { padding: 8px 12px; font-size: 1.15rem; overflow-x: auto; }
    .locks { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    .lock { display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 6px 12px; border-radius: var(--radius-md); border: 2px dashed var(--border-hover); background: var(--bg-panel); color: var(--text-main); }
    .lock .pin { flex: none; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; background: var(--bg-panel-2); color: var(--text-muted); border: 2px solid var(--border-hover); }
    .lock .pin svg { width: 14px; height: 14px; }
    .lock.open { border-style: solid; border-color: var(--mw-ok-fill); background: color-mix(in srgb, var(--mw-ok-fill) 12%, var(--bg-surface)); animation: mw-pop 0.4s var(--ease-spring) both; }
    .lock.open .pin { background: var(--mw-ok-fill); color: var(--mw-on-fill); border-color: var(--mw-ok-lip); }
    .lock .txt { min-width: 0; overflow-wrap: anywhere; }
    .say { font-size: 0.9rem; color: var(--text-muted); }
    @media (prefers-reduced-motion: reduce) { .lock.open { animation: none; } }
  `];

  constructor() {
    super();
    this._tick = 0;
    this._v = {};
    this._tv = {};
    this._done = false;
    this._shown = new Map();
  }

  get partDone() { return this._done; }
  getPartResponse() { return { values: { ...this._v }, twistValues: { ...this._tv }, hintsUsed: 0 }; }
  setPartResponse(r) {
    this._v = { ...(r?.values || {}) };
    this._tv = { ...(r?.twistValues || {}) };
    this._judge(true);
    this.requestUpdate();
  }
  resetPart() { this._v = {}; this._tv = {}; this._done = false; this.locked = false; this.requestUpdate(); }
  lock() { this.locked = true; this.requestUpdate(); }
  showGraded() { this.lock(); }

  get _j() { return judgeConstruct(this.part, this.getPartResponse()); }

  _judge(silent) {
    let j = this._j;
    // The twist starts from the first build: change one number of it.
    if (this.part.twist && j.ok && !Object.keys(this._tv).length) { this._tv = { ...this._v }; j = this._j; }
    const all = j.ok && (!this.part.twist || j.twist.ok);
    if (all && !this._done) {
      this._done = true;
      if (!silent) {
        this.bridge?.event?.('math:construct-built', { twist: !!this.part.twist });
        this.finish(MwShapeBase.starsFor({ hintsUsed: 0, steps: 1, modelLen: 1 }), 1);
      }
    }
    if (!all) this._done = false;
    return j;
  }

  _type(map, id, v) {
    if (this.locked) return;
    map[id] = v;
    const j = this._judge(false);
    this.bridge?.change?.(this.getPartResponse(), { status: this._done ? 'correct' : (Object.values(this._v).some((x) => x) ? 'partial' : 'idle') });
    if (this.live && j.complete && !j.ok) this.bridge?.event?.('math:construct-try', { met: j.results.filter((x) => x.ok).length, of: j.results.length });
    this.requestUpdate();
  }

  /** One math-span per place (build / twist): the same latex in both places must not share a node. */
  _face(latex, place = '') {
    const k = `${place}|${latex}`;
    if (!this._shown.has(k)) this._shown.set(k, mathSpan(latex));
    return this._shown.get(k);
  }

  _showLatex(values) {
    const t = this.part.show;
    if (!t) return null;
    const fmt = (id) => { const s = String(values[id] ?? '').trim(); return s === '' ? '?' : (s.startsWith('-') ? `(${s})` : s); };
    return t.replace(/\{\{(\w+)\}\}/g, (_m, id) => fmt(id));
  }

  _locks(list, results) {
    const live = this.live || this.locked;
    return html`<ol class="locks">${list.map((p) => {
      const open = live && !this.assess && results.find((r) => r.id === p.id)?.ok;
      return html`<li class="lock ${open ? 'open' : ''}"><span class="pin">${open ? icCheck : ''}</span><span class="txt">${rich(p.label, `lk-${p.id}`, this)}</span></li>`;
    })}</ol>`;
  }

  _tiles(map, base) {
    return html`<div class="tiles">${(this.part.fields || []).map((f) => {
      const changed = base && String(base[f.id] ?? '') !== String(map[f.id] ?? '');
      return html`<div class="mw-card tile"><label for="f-${this.part.id}-${f.id}">${f.label || f.id}</label>
        <input id="f-${this.part.id}-${f.id}" class="${changed ? 'changed' : ''}" inputmode="decimal" autocomplete="off" aria-label="${f.label || f.id}"
          .value=${map[f.id] ?? ''} ?disabled=${this.locked}
          @input=${(e) => this._type(map, f.id, e.target.value)}></div>`;
    })}</div>`;
  }

  render() {
    if (!this.part) return html``;
    const j = this._j;
    const tw = this.part.twist;
    const showTwist = tw && j.ok;
    const shown1 = this._showLatex(this._v);
    return html`
      <div class="wrap"><div class="fx-layer"></div><div class="pad">
        <div class="stage">
          ${tw ? html`<div class="stage-title">Build it</div>` : nothing}
          ${this._tiles(this._v)}
          ${shown1 ? html`<div class="mw-card shown">${this._face(shown1, 'build')}</div>` : nothing}
          ${this._locks(this.part.predicates || [], j.results)}
          ${j.complete && !j.ok && this.live && !this.assess ? html`<div class="say" role="status">Some locks are still shut. Change a number and look again.</div>` : nothing}
        </div>
        ${showTwist ? html`<div class="stage">
          <div class="stage-title">${rich(tw.label, 'tw', this)}</div>
          ${this._tiles(this._tv, this._v)}
          ${this._showLatex(this._tv) ? html`<div class="mw-card shown">${this._face(this._showLatex(this._tv), 'twist')}</div>` : nothing}
          ${this._locks(tw.predicates || [], j.twist.results)}
          ${j.twist.complete && j.twist.changed !== 1 && (tw.change || 'one') === 'one' && this.live && !this.assess ? html`<div class="say" role="status">Change exactly one number from your first build.</div>` : nothing}
        </div>` : nothing}
        ${this._done && !this.assess ? this.doneTpl(2, 'Built!') : nothing}
      </div></div>`;
  }
}

customElements.define('mw-shape-construct', MwConstruct);
