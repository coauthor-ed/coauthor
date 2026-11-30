import { LitElement, html, css, nothing } from 'lit';
import '../../../../../ui/components/MarkdownRenderer.js';
import { loc } from './rich.js';
import { knobRange, visualParamsAt, truthAt, truthText } from './turnLogic.js';
import { fmtNum } from './latexUtil.js';
import { icCheck, icCross } from './icons.js';

/**
 * <mw-turn> - predict, then turn the knob (Q-135b S2, maths spec 4.2): the
 * maths counterpart of a lesson POE. The learner sees a picture, reads "if c
 * goes from 6 to 10, what happens to the roots?", taps a prediction, says how
 * sure they are (the shared stake chip), turns the knob, and the picture and
 * a re-solved sentence show the truth. A confident miss is a Surprise.
 *
 * Props: item (an instanced item with `turn`), look. Events (all composed):
 *   turn-predict { id }              prediction tapped
 *   turn-stake   { level }           stake chosen (re-dispatched stake-chosen)
 *   turn-done    { predicted, right, correct, confidence }
 * The host logs; this element draws. Practice and coach only (assess is sober:
 * maths spec section 6). No marks, no XP. Tokens only; the knob is a native
 * range input (keyboard + touch) with a "Take me there" button for anyone who
 * cannot drag. Verdicts are word + icon + colour, never colour alone.
 */
export class MwTurn extends LitElement {
  static properties = {
    item: { attribute: false },
    look: { type: String },
    _phase: { state: true },
    _pick: { state: true },
    _stake: { state: true },
    _v: { state: true },
    _failed: { state: true },
  };

  static styles = css`
    :host { display: block; }
    .box { padding: var(--space-3); border-radius: var(--radius-lg); background: var(--bg-panel); border: 2px solid var(--border-color); box-shadow: var(--press-1) var(--border-hover); display: flex; flex-direction: column; gap: var(--space-3); }
    .title { font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.78rem; letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-muted); }
    .pic { border-radius: var(--radius-md); background: var(--bg-surface); border: 2px solid var(--border-color); min-height: 160px; padding: 6px; }
    .ask { font-size: 1.05rem; font-weight: var(--fw-medium); line-height: 1.4; color: var(--text-main); margin: 0; }
    .opts { display: flex; flex-wrap: wrap; gap: 8px; }
    .opt { min-height: 44px; padding: 6px 16px; border-radius: var(--radius-pill); border: 2px solid var(--border-hover); background: var(--bg-surface); color: var(--text-main); font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: 0.95rem; box-shadow: 0 3px 0 var(--border-hover); cursor: pointer; touch-action: manipulation; }
    .opt:active:not([disabled]) { transform: translateY(3px); box-shadow: none; }
    .opt:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    .opt[aria-pressed=true] { background: color-mix(in srgb, var(--primary-color) 16%, var(--bg-surface)); border-color: var(--primary-color); box-shadow: 0 3px 0 var(--primary-color); }
    .opt.right { background: var(--mw-ok-fill); border-color: var(--mw-ok-lip); box-shadow: 0 3px 0 var(--mw-ok-lip); color: var(--mw-on-fill); }
    .opt.wrong { background: var(--mw-bad-fill); border-color: var(--mw-bad-lip); box-shadow: 0 3px 0 var(--mw-bad-lip); color: var(--mw-on-fill); }
    .opt[disabled] { cursor: default; }
    .knob { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
    .knob label { font-family: var(--font-heading); font-weight: var(--fw-heavy); color: var(--text-main); }
    .knob output { font-family: var(--font-heading); font-weight: var(--fw-heavy); min-width: 3.2ch; text-align: right; color: var(--text-main); }
    input[type=range] { flex: 1 1 160px; min-width: 0; min-height: 44px; accent-color: var(--primary-color); cursor: pointer; }
    input[type=range]:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
    .go { min-height: 44px; padding: 6px 16px; border-radius: 12px; border: 2px solid var(--border-hover); background: var(--bg-surface); color: var(--text-main); font-weight: var(--fw-strong); cursor: pointer; box-shadow: 0 3px 0 var(--border-hover); }
    .go:active { transform: translateY(3px); box-shadow: none; }
    .go:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    .truth { padding: 10px 14px; border-radius: var(--radius-md); background: var(--warn-bg); color: var(--text-main); line-height: 1.45; display: flex; flex-direction: column; gap: 6px; }
    .verdict { font-family: var(--font-heading); font-weight: var(--fw-heavy); display: inline-flex; align-items: center; gap: 6px; }
    .verdict svg { width: 16px; height: 16px; }
    .surprise { color: var(--text-soft); font-size: 0.92rem; }
    .fail { color: var(--text-muted); font-size: 0.85rem; padding: 20px; text-align: center; }
  `;

  constructor() {
    super();
    this._phase = 'predict';
    this._pick = null;
    this._stake = null;
    this._v = null;
    this._failed = false;
    this._vis = null;
    this._visKey = '';
    this._ask = true;
  }

  get _t() { return this.item?.turn; }

  willUpdate(ch) {
    if (ch.has('item') && this._t) {
      this._phase = 'predict'; this._pick = null; this._stake = null; this._failed = false;
      this._v = knobRange(this.item).from;
      this._ask = this._t.confidence !== false;
    }
  }

  updated() { this._drawVisual(); }

  disconnectedCallback() { super.disconnectedCallback(); this._killVisual(); }

  _killVisual() { try { this._vis?.destroy?.(); } catch { /* ignore */ } this._vis = null; this._visKey = ''; }

  async _drawVisual() {
    const t = this._t;
    const host = this.renderRoot?.querySelector('.pic');
    if (!t?.visual?.kind || !host || this._failed) return;
    const v = this._v;
    const key = `${t.visual.kind}|${v}`;
    if (key === this._visKey) return;
    this._visKey = key;
    try {
      const m = await import(`../visuals/${t.visual.kind}.js`);
      if (this._visKey !== key || !this.isConnected) return;
      try { this._vis?.destroy?.(); } catch { /* ignore */ }
      host.textContent = '';
      const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this._vis = m.mount(host, visualParamsAt(this.item, v), { reducedMotion, look: this.look });
      this._vis.update?.({ student: {}, expected: {}, status: 'idle' });
    } catch (err) {
      this._failed = true;
      host.textContent = 'The picture could not load.';
    }
  }

  _predict(id) {
    if (this._phase !== 'predict') return;
    this._pick = id;
    this._emit('turn-predict', { id });
    this._phase = this._ask && customElements.get('stake-chip') ? 'stake' : 'turn';
  }

  _chose(level) {
    this._stake = level;
    this._emit('turn-stake', { level });
    this._phase = 'turn';
  }

  _move(x) {
    if (this._phase !== 'turn') return;
    this._v = x;
    const { to, step } = knobRange(this.item);
    if (Math.abs(x - to) < step / 2 + 1e-9) this._finish();
  }

  _finish() {
    if (this._phase !== 'turn') return;
    const { to } = knobRange(this.item);
    this._v = to;
    const right = truthAt(this.item, to).hits[0] ?? null;
    this._phase = 'truth';
    this._emit('turn-done', { predicted: this._pick, right, correct: this._pick != null && this._pick === right, confidence: this._stake });
  }

  _emit(name, detail) { this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail })); }

  render() {
    const t = this._t;
    if (!t) return nothing;
    const r = knobRange(this.item);
    const opts = t.options || [];
    const done = this._phase === 'truth';
    const right = done ? (truthAt(this.item, r.to).hits[0] ?? null) : null;
    const ok = done && this._pick === right;
    const why = done ? loc(opts.find((o) => o.id === right)?.why) : '';
    const text = done ? truthText(this.item, r.to) : '';
    const surprised = done && !ok && this._stake >= 2;
    return html`
      <div class="box" role="group" aria-label="Predict, then turn the knob">
        <span class="title">Predict, then turn the knob</span>
        ${t.visual?.kind ? html`<div class="pic" aria-label="Picture that changes with the knob"></div>` : nothing}
        <div class="ask"><markdown-renderer .content=${loc(t.ask)}></markdown-renderer></div>
        <div class="opts" role="group" aria-label="Your prediction">
          ${opts.map((o) => html`<button class="opt ${done && o.id === right ? 'right' : done && o.id === this._pick ? 'wrong' : ''}" aria-pressed="${this._pick === o.id ? 'true' : 'false'}"
            ?disabled=${this._phase !== 'predict'} @click=${() => this._predict(o.id)}>${loc(o.label)}</button>`)}
        </div>
        ${this._phase === 'stake' ? html`<stake-chip compact .label=${'How sure are you?'} .value=${this._stake}
          @stake-chosen=${(e) => { e.stopPropagation(); this._chose(e.detail.level); }}></stake-chip>` : nothing}
        ${this._phase === 'turn' || done ? html`
          <div class="knob">
            <label for="k">${t.label ? loc(t.label) : t.param}</label>
            <input id="k" type="range" min=${r.min} max=${r.max} step=${r.step} .value=${String(this._v)} ?disabled=${done}
              aria-valuetext="${t.param} is ${fmtNum(this._v)}" @input=${(e) => this._move(Number(e.target.value))}>
            <output for="k">${fmtNum(this._v)}</output>
            ${done ? nothing : html`<button class="go" @click=${() => this._finish()}>Take me there (${fmtNum(r.to)})</button>`}
          </div>` : nothing}
        ${done ? html`
          <div class="truth" role="status">
            <span class="verdict">${ok ? icCheck : icCross}${ok ? 'You called it.' : 'Not quite.'}</span>
            ${text ? html`<markdown-renderer .content=${text}></markdown-renderer>` : nothing}
            ${why ? html`<markdown-renderer .content=${why}></markdown-renderer>` : nothing}
            ${surprised ? html`<span class="surprise">You were sure, so this one is a Surprise. It will come back later.</span>` : nothing}
          </div>` : nothing}
      </div>`;
  }
}

if (!customElements.get('mw-turn')) customElements.define('mw-turn', MwTurn);
