import { LitElement, html, css, nothing } from 'lit';
import { mathSpan } from './field.js';

/**
 * <mw-find-error> - find your own error (Q-135b M5). After a wrong final the
 * learner taps the first line that does not follow, before the engine says
 * which it is. Skinned as the bug hunt: "Where did it slip?".
 *
 * Props: lines [{ side, index, latex }], bad { side, index } (the engine's
 * answer, never shown until the learner has tapped), picked ({side,index} | 'gave-up' | null).
 * Events: 'locate' { side, index, hit, off } and 'locate' { gaveUp: true }.
 * The element writes nothing; the host logs the event.
 */
export class MwFindError extends LitElement {
  static properties = {
    lines: { attribute: false },
    bad: { attribute: false },
    picked: { attribute: false },
  };

  static styles = css`
    :host { display: block; }
    .box { padding: var(--space-3); border-radius: var(--radius-lg); background: var(--bg-panel); border: 2px solid var(--border-color); display: flex; flex-direction: column; gap: var(--space-2); }
    .title { font-weight: var(--fw-strong); font-size: 1rem; color: var(--text-main); }
    .sub { font-size: 0.9rem; color: var(--text-soft); }
    ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    button.ln { width: 100%; min-height: 44px; display: grid; grid-template-columns: 26px minmax(0, 1fr); align-items: center; gap: var(--space-2); text-align: left; padding: 6px 10px; border-radius: var(--radius-md); border: 2px solid var(--border-hover); background: var(--bg-surface); color: var(--text-main); cursor: pointer; box-shadow: 0 3px 0 var(--border-hover); font: inherit; touch-action: manipulation; }
    button.ln:not([disabled]):active { transform: translateY(3px); box-shadow: none; }
    button.ln:focus-visible, .skip:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    button.ln[disabled] { cursor: default; }
    button.ln.tap { border-color: var(--primary-color); background: var(--primary-light); }
    button.ln.slip { border-color: var(--mw-bad-fill); }
    /* The tap was the slip: a find, so it reads as a success, not as a fault. */
    button.ln.tap.slip { border-color: var(--mw-ok-fill); background: color-mix(in srgb, var(--mw-ok-fill) 12%, var(--bg-surface)); }
    .n { font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.8rem; color: var(--text-muted); }
    .eq { min-width: 0; overflow-x: auto; }
    .tag { font-size: 0.75rem; font-weight: var(--fw-strong); color: var(--text-muted); margin-left: 6px; }
    .skip { align-self: flex-start; min-height: 44px; padding: 4px 14px; font: inherit; font-weight: var(--fw-strong); border-radius: var(--radius-pill); border: 2px solid var(--border-hover); background: var(--bg-surface); color: var(--text-muted); font-weight: var(--fw-strong); cursor: pointer; }
    .verdict { padding: 8px 12px; border-radius: var(--radius-md); background: var(--warn-bg); color: var(--text-main); line-height: 1.4; }
  `;

  constructor() {
    super();
    this.lines = [];
    this.bad = null;
    this.picked = null;
    this._faces = new Map();
  }

  /** One math-span per line place: a line typed twice must not share (and blank) one node. */
  _face(latex, place = '') {
    const k = `${place}|${latex}`;
    if (!this._faces.has(k)) this._faces.set(k, mathSpan(latex));
    return this._faces.get(k);
  }

  _same(a, b) { return !!a && !!b && a.side === b.side && a.index === b.index; }

  _pick(l) {
    if (this.picked) return;
    const hit = this._same(l, this.bad);
    const off = hit ? 0 : this._distance(l);
    this.picked = { side: l.side, index: l.index };
    this.dispatchEvent(new CustomEvent('locate', { detail: { side: l.side, index: l.index, hit, off }, bubbles: true, composed: true }));
  }

  /** Lines between the tap and the real first slip on one chain (null across two sides). */
  _distance(l) {
    return this.bad && l.side === this.bad.side ? Math.abs(l.index - this.bad.index) : null;
  }

  _giveUp() {
    if (this.picked) return;
    this.picked = 'gave-up';
    this.dispatchEvent(new CustomEvent('locate', { detail: { gaveUp: true, hit: false }, bubbles: true, composed: true }));
  }

  render() {
    const lines = this.lines || [];
    if (!lines.length) return nothing;
    const done = !!this.picked;
    const two = new Set(lines.map((l) => l.side)).size > 1;
    const hit = done && this.picked !== 'gave-up' && this._same(this.picked, this.bad);
    const name = (l) => (two ? `${l.side === 'lhs' ? 'Left' : 'Right'} ${l.index + 1}` : String(l.index + 1));
    return html`
      <div class="box" role="group" aria-label="Find the slip">
        <div class="title">${done ? (hit ? 'Yes, that is the first slip.' : 'Here is the first slip.') : 'Where did it slip?'}</div>
        ${done ? nothing : html`<div class="sub">One of your lines does not follow from the line before it. Tap the first one that does not.</div>`}
        <ol>
          ${lines.map((l) => html`<li><button class="ln ${this._same(this.picked, l) ? 'tap' : ''} ${done && this._same(this.bad, l) ? 'slip' : ''}"
            ?disabled=${done} aria-label="Line ${name(l)}" @click=${() => this._pick(l)}>
            <span class="n">${name(l)}</span>
            <span class="eq">${this._face(l.latex, `${l.side}${l.index}`)}${done && this._same(this.bad, l) ? html`<span class="tag">first slip</span>` : nothing}${done && this._same(this.picked, l) && !hit ? html`<span class="tag">your tap</span>` : nothing}</span>
          </button></li>`)}
        </ol>
        ${done ? nothing : html`<button class="skip" @click=${() => this._giveUp()}>I cannot find it</button>`}
        ${done && !hit ? html`<div class="verdict" role="status">${this.picked === 'gave-up' ? 'That is fine. Look at the marked line and ask what changed from the line before.' : 'Look at the marked line: the line before it was fine.'}</div>` : nothing}
      </div>`;
  }
}
if (!customElements.get('mw-find-error')) customElements.define('mw-find-error', MwFindError);
