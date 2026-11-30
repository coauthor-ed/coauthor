import { LitElement, html, css, nothing } from 'lit';
import { mathSpan } from './field.js';
import { sweep, flipNote, isRelationLine } from './truth.js';
import { fmtNum } from './latexUtil.js';

/**
 * <mw-lie-detector> - the truth scrubber (Q-135b, maths spec 4.3) skinned as a
 * lie detector. A slider sets x; every line of the learner's chain shows
 * TRUE / FALSE / CANNOT WORK OUT at that x. Where two neighbouring lines
 * disagree the probe names it: "line 3 is true here but line 2 is false: a
 * root crept in". Built on evalLine, so it is exactly what the checker uses.
 *
 * Props: lines (latex[], the start line first), name (variable), min, max,
 * step, value (x). The host owns where it sits; this element draws and
 * dispatches 'scrub' { x } when the learner moves the slider. Practice and
 * coach only: the host never mounts it in assess (maths spec section 6).
 * Verdicts are word + shape + colour, never colour alone. Tokens only.
 */
export class MwLieDetector extends LitElement {
  static properties = {
    lines: { attribute: false },
    name: { type: String },
    min: { type: Number },
    max: { type: Number },
    step: { type: Number },
    value: { type: Number },
  };

  static styles = css`
    :host { display: block; }
    .box {
      padding: var(--space-3); border-radius: var(--radius-lg);
      background: var(--bg-panel); border: 2px solid var(--border-color);
      box-shadow: var(--press-1) var(--border-hover);
      display: flex; flex-direction: column; gap: var(--space-2);
    }
    .head { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
    .title { font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.78rem; letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-muted); }
    .xval { margin-left: auto; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1rem; color: var(--text-main); }
    .probe { display: flex; align-items: center; gap: var(--space-2); }
    input[type=range] { flex: 1 1 auto; min-width: 0; min-height: 44px; accent-color: var(--primary-color); cursor: pointer; }
    input[type=range]:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
    .nudge { min-width: 44px; min-height: 44px; border-radius: 12px; border: 2px solid var(--border-hover); background: var(--bg-surface); color: var(--text-main); font-weight: var(--fw-strong); font-size: 1.1rem; cursor: pointer; box-shadow: 0 3px 0 var(--border-hover); touch-action: manipulation; }
    .nudge:active { transform: translateY(3px); box-shadow: none; }
    .nudge:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    li { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; align-items: center; gap: var(--space-2); padding: 6px 8px; border-radius: var(--radius-md); background: var(--bg-surface); border: 2px solid var(--border-color); min-height: 40px; }
    li.true { border-color: var(--mw-ok-fill); }
    li.false { border-color: var(--mw-bad-fill); }
    .n { font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.8rem; color: var(--text-muted); }
    .eq { min-width: 0; overflow-x: auto; }
    .lamp { display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px; border-radius: var(--radius-pill); font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.78rem; border: 2px solid var(--border-color); color: var(--text-muted); background: var(--bg-panel-2); white-space: nowrap; }
    .lamp svg { width: 12px; height: 12px; flex: none; }
    .lamp.true { background: var(--mw-ok-fill); border-color: var(--mw-ok-lip); color: var(--mw-on-fill); }
    .lamp.false { background: var(--mw-bad-fill); border-color: var(--mw-bad-lip); color: var(--mw-on-fill); }
    .note { padding: 8px 12px; border-radius: var(--radius-md); background: var(--warn-bg); color: var(--text-main); font-size: 0.92rem; line-height: 1.4; }
    .calm { font-size: 0.88rem; color: var(--text-soft); }
    @media (max-width: 420px) { li { grid-template-columns: 18px minmax(0, 1fr); } .lamp { grid-column: 2; justify-self: start; } }
  `;

  constructor() {
    super();
    this.lines = [];
    this.name = 'x';
    this.min = -6;
    this.max = 6;
    this.step = 0.5;
    this.value = 0;
    this._faces = new Map();
  }

  /** One math-span per line place: a line typed twice must not share (and blank) one node. */
  _face(latex, place = '') {
    const k = `${place}|${latex}`;
    if (!this._faces.has(k)) this._faces.set(k, mathSpan(latex));
    return this._faces.get(k);
  }

  _set(x) {
    const v = Math.max(this.min, Math.min(this.max, Math.round(x / this.step) * this.step));
    this.value = Number(v.toFixed(6));
    this.dispatchEvent(new CustomEvent('scrub', { detail: { x: this.value }, bubbles: true, composed: true }));
  }

  render() {
    const all = (this.lines || []).filter((l) => l && String(l).trim());
    if (all.length < 2) return nothing;
    const rows = sweep(all, this.name, this.value);
    const labels = all.map((_l, i) => (i === 0 ? 'the question' : `line ${i}`));
    const note = flipNote(rows, labels, this.name, this.value);
    const word = (r) => (r.verdict === 'true' ? 'TRUE' : r.verdict === 'false' ? 'FALSE' : r.verdict === 'none' ? 'NO VALUE' : r.say);
    const mark = (v) => (v === 'true'
      ? html`<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.5l3 3 5-6.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`
      : v === 'false' ? html`<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>` : nothing);
    return html`
      <div class="box" role="group" aria-label="Lie detector">
        <div class="head">
          <span class="title">Lie detector</span>
          <span class="xval" aria-live="polite">${this.name} = ${fmtNum(this.value)}</span>
        </div>
        <div class="probe">
          <button class="nudge" aria-label="Smaller ${this.name}" @click=${() => this._set(this.value - this.step)}>&minus;</button>
          <input type="range" min=${this.min} max=${this.max} step=${this.step} .value=${String(this.value)}
            aria-label="Value of ${this.name}" @input=${(e) => this._set(Number(e.target.value))}>
          <button class="nudge" aria-label="Bigger ${this.name}" @click=${() => this._set(this.value + this.step)}>+</button>
        </div>
        <ol>
          ${all.map((l, i) => { const r = rows[i]; const rel = isRelationLine(l); return html`
            <li class=${rel ? r.verdict : ''}>
              <span class="n">${i === 0 ? 'Q' : i}</span>
              <span class="eq">${this._face(l, i)}</span>
              ${rel && r.verdict !== 'value' ? html`<span class="lamp ${r.verdict}">${mark(r.verdict)}${word(r)}</span>` : html`<span class="lamp">${r.say || ''}</span>`}
            </li>`; })}
        </ol>
        ${note ? html`<div class="note" role="status">${note}</div>` : html`<div class="calm">Every line agrees at this value. Slide to look for a value where one line disagrees.</div>`}
      </div>`;
  }
}
if (!customElements.get('mw-lie-detector')) customElements.define('mw-lie-detector', MwLieDetector);
