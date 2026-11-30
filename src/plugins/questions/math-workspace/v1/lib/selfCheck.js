import { LitElement, html, css, nothing } from 'lit';
import { createField } from './field.js';
import { lineAt } from './truth.js';
import { unwrapPlaceholders } from './latexUtil.js';

/**
 * <mw-self-check> - M4 "How do you know it is right?" (Q-135b). Shown after
 * the goal. The learner picks a way to check, then DOES it: substitute
 * (typed line judged by evalLine) or a plain "it matched / I found a problem".
 * Props: cfg (item.selfCheck), prompted (false = the quiet "Check it yourself" chip after fading), done.
 * Events: 'checked' { method, ok, prompted }, 'skip' { prompted }.
 */
const METHODS = {
  substitute: 'Put my answer back in',
  estimate: 'Compare with my estimate',
  reverse: 'Work it backwards',
  graph: 'Look at the picture',
  unsure: 'I am not sure how',
};

export class MwSelfCheck extends LitElement {
  static properties = { cfg: { attribute: false }, prompted: { type: Boolean }, done: { type: Boolean }, _method: { state: true }, _open: { state: true }, _res: { state: true } };
  static styles = css`
    :host { display: block; }
    .box { padding: var(--space-3); border-radius: var(--radius-lg); background: var(--bg-panel); border: 2px solid var(--border-color); display: flex; flex-direction: column; gap: var(--space-2); }
    .title { font-weight: var(--fw-strong); color: var(--text-main); }
    .sub { font-size: 0.88rem; color: var(--text-muted); }
    .opts { display: flex; flex-wrap: wrap; gap: 8px; }
    button { min-height: 44px; padding: 6px 16px; border-radius: var(--radius-pill); border: 2px solid var(--border-hover); background: var(--bg-surface); color: var(--text-main); font: inherit; font-weight: var(--fw-strong); cursor: pointer; box-shadow: 0 3px 0 var(--border-hover); touch-action: manipulation; }
    button:active:not([disabled]) { transform: translateY(3px); box-shadow: none; }
    button:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    button.on { background: var(--primary-light); border-color: var(--primary-color); }
    button.quiet { box-shadow: none; border-style: dashed; color: var(--text-muted); }
    button[disabled] { cursor: default; opacity: 0.85; }
    .fld { padding: 4px 8px; border-radius: var(--radius-md); border: 2px solid var(--border-color); background: var(--bg-surface); }
    .fld math-field { width: 100%; }
    .out { font-size: 0.9rem; padding: 6px 12px; border-radius: var(--radius-md); background: var(--info-bg); color: var(--text-main); }
    .out.bad { background: var(--warn-bg); }
  `;

  constructor() { super(); this.cfg = null; this.prompted = true; this.done = false; this._method = null; this._open = false; this._res = null; this._typed = ''; this.mf = null; }

  _methods() {
    const m = Array.isArray(this.cfg?.methods) && this.cfg.methods.length ? this.cfg.methods : ['substitute', 'estimate', 'reverse'];
    return [...m.filter((x) => METHODS[x]), 'unsure'];
  }

  _finish(method, ok) {
    this._res = { method, ok };
    this.done = true;
    this.dispatchEvent(new CustomEvent('checked', { detail: { method, ok, prompted: this.prompted }, bubbles: true, composed: true }));
  }

  _judgeSub() {
    const v = unwrapPlaceholders(this._typed || '');
    if (!v.trim()) return;
    const r = lineAt(v, {});
    if (r?.verdict === 'none' || !r) { this._res = { method: 'substitute', ok: null, say: 'I cannot read that as a true or false line. Write it like 2(4)+3=11.' }; this.requestUpdate(); return; }
    this._finish('substitute', r.verdict === 'true');
  }

  _field() {
    if (!this.mf) {
      this.mf = createField({ label: 'Your answer put back into the question', onInput: (v) => { this._typed = v; }, onCommit: (v) => { this._typed = v; this._judgeSub(); } });
    }
    return this.mf;
  }

  render() {
    if (!this.cfg) return nothing;
    if (!this.prompted && !this._open && !this.done) {
      return html`<button class="quiet" @click=${() => { this._open = true; }}>Check it yourself</button>`;
    }
    const r = this._res;
    const m = this._method;
    return html`<div class="box" role="group" aria-label="Check your answer">
      <div class="title">How do you know it is right?</div>
      ${this.done ? nothing : html`<div class="opts">${this._methods().map((k) => html`<button class="${m === k ? 'on' : ''}" aria-pressed="${m === k}" @click=${() => { this._method = k; if (k === 'unsure') this._finish('unsure', null); }}>${METHODS[k]}</button>`)}
        <button class="quiet" @click=${() => this.dispatchEvent(new CustomEvent('skip', { detail: { prompted: this.prompted }, bubbles: true, composed: true }))}>Skip</button></div>`}
      ${!this.done && m === 'substitute' ? html`<div class="sub">${this.cfg.substitute?.hint || 'Write the question with your answer in place of the letter, then press Enter. Example: 2(4)+3=11'}</div>
        <div class="fld">${this._field()}</div>` : nothing}
      ${!this.done && m && m !== 'substitute' && m !== 'unsure' ? html`<div class="sub">Do it on paper or in your head. Then tell me what you found.</div>
        <div class="opts"><button @click=${() => this._finish(m, true)}>It matched</button><button @click=${() => this._finish(m, false)}>I found a problem</button></div>` : nothing}
      ${r && r.ok === null && r.say ? html`<div class="out" role="status">${r.say}</div>` : nothing}
      ${this.done && r ? html`<div class="out ${r.ok === false ? 'bad' : ''}" role="status">${r.ok === false ? 'Your check found a problem. Good catch. Look at your work again.' : r.ok === true ? 'Your check matches. Checking like this is a strong habit.' : 'That is fine. One way to start: put your answer back into the question.'}</div>` : nothing}
    </div>`;
  }
}
if (!customElements.get('mw-self-check')) customElements.define('mw-self-check', MwSelfCheck);
