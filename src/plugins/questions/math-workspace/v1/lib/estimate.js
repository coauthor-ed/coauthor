import { LitElement, html, css, nothing } from 'lit';
import { rich } from './rich.js';
import { optionsOf } from '../../../../../core/math/estimate.js';

/**
 * <mw-estimate> - M2 estimate first (Q-135b). Before the sums: a sign, a size
 * band or a range. Never graded as part of the answer. The host passes
 * `outcome` ('right' | 'off' | null) once the answer is in.
 * Props: est (item.estimate), picked (option id | {lo,hi} | null), outcome, disabled.
 * Event: 'estimate' { pick } on a choice or "Lock in" (range).
 */
export class MwEstimate extends LitElement {
  static properties = { est: { attribute: false }, picked: { attribute: false }, outcome: { attribute: false }, disabled: { type: Boolean }, _lo: { state: true }, _hi: { state: true } };
  static styles = css`
    :host { display: block; }
    .box { padding: var(--space-3); border-radius: var(--radius-lg); background: var(--bg-panel); border: 2px solid var(--border-color); display: flex; flex-direction: column; gap: var(--space-2); }
    .title { font-weight: var(--fw-strong); color: var(--text-main); }
    .sub { font-size: 0.88rem; color: var(--text-muted); }
    .opts { display: flex; flex-wrap: wrap; gap: 8px; }
    button.opt, button.lock { min-height: 44px; padding: 6px 16px; border-radius: var(--radius-pill); border: 2px solid var(--border-hover); background: var(--bg-surface); color: var(--text-main); font: inherit; font-weight: var(--fw-strong); cursor: pointer; box-shadow: 0 3px 0 var(--border-hover); touch-action: manipulation; }
    button.opt:active:not([disabled]), button.lock:active:not([disabled]) { transform: translateY(3px); box-shadow: none; }
    button.opt:focus-visible, button.lock:focus-visible, input:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    button.opt.on { background: var(--primary-light); border-color: var(--primary-color); }
    button[disabled] { cursor: default; opacity: 0.85; }
    .range { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .range input { width: 84px; min-height: 44px; padding: 4px 8px; text-align: center; font: inherit; font-weight: var(--fw-heavy); border-radius: 10px; border: 2px solid var(--border-color); background: var(--bg-base); color: var(--text-main); }
    .out { font-size: 0.9rem; padding: 6px 12px; border-radius: var(--radius-md); background: var(--info-bg); color: var(--text-main); }
  `;

  constructor() { super(); this.est = null; this.picked = null; this.outcome = null; this.disabled = false; this._lo = ''; this._hi = ''; }

  _emit(pick) { this.dispatchEvent(new CustomEvent('estimate', { detail: { pick }, bubbles: true, composed: true })); }

  _say() {
    const o = this.outcome; if (!o) return nothing;
    return html`<div class="out" role="status">${o === 'right' ? 'Your estimate held. Estimating first is how you catch a slip early.' : 'Your estimate was off. Look at the answer and ask what the estimate missed.'}</div>`;
  }

  render() {
    const est = this.est; if (!est) return nothing;
    const done = this.picked != null;
    const prompt = est.prompt || { en: est.kind === 'sign' ? 'Before you work it out: will the answer be more than zero, zero or less than zero?' : 'Before you work it out, guess.' };
    if (est.kind === 'range') {
      const p = this.picked && typeof this.picked === 'object' ? this.picked : null;
      return html`<div class="box" role="group" aria-label="Estimate first">
        <div class="title">${rich(prompt, 'est', this)}</div>
        ${done ? html`<div class="sub">You said between ${p?.lo} and ${p?.hi}.</div>` : html`<div class="sub">Give a low and a high number you are sure the answer sits between.</div>
        <div class="range"><input inputmode="decimal" aria-label="Low" .value=${this._lo} @input=${(e) => { this._lo = e.target.value; }}>
          <span>to</span><input inputmode="decimal" aria-label="High" .value=${this._hi} @input=${(e) => { this._hi = e.target.value; }}>
          <button class="lock" ?disabled=${this.disabled || this._lo.trim() === '' || this._hi.trim() === '' || !Number.isFinite(Number(this._lo)) || !Number.isFinite(Number(this._hi))}
            @click=${() => this._emit({ lo: Number(this._lo), hi: Number(this._hi) })}>Lock in</button></div>`}
        ${this._say()}</div>`;
    }
    return html`<div class="box" role="group" aria-label="Estimate first">
      <div class="title">${rich(prompt, 'est', this)}</div>
      <div class="opts">${optionsOf(est).map((o, i) => html`<button class="opt ${this.picked === o.id ? 'on' : ''}" aria-pressed="${this.picked === o.id}"
        ?disabled=${this.disabled || done} @click=${() => this._emit(o.id)}>${rich(o.label, `eo${i}`, this)}</button>`)}</div>
      ${this._say()}</div>`;
  }
}
if (!customElements.get('mw-estimate')) customElements.define('mw-estimate', MwEstimate);
