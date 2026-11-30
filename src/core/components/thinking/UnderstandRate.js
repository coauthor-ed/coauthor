import { LitElement, html, svg, css, nothing } from 'lit';

/**
 * <understand-rate> - a 5-tap "how well do you understand this?" rating
 * (P-045 S1; sequence-order@1 rateBefore / rateAfter). A view only: it writes
 * nothing and is never scored. The host logs a `rate` calibration event
 * (core/metacog/chainOrder.js rateData) and shows the drop note.
 *
 * Props:
 *   label     string   the question (authored text, Lit text binding)
 *   value     null | 1..5
 *   before    null | 1..5  marks the learner's earlier rating on its pill
 *                      (a dashed outline + "before"), for the after-row
 *   disabled  boolean  shows the rating, takes no input
 *   low, high string   end words, default "Not yet" / "I could explain it"
 *
 * Event: 'rate-chosen' { detail: { value } }, bubbles + composed, on every
 * change made by the learner (tap, Space/Enter, arrow keys). Never for a value
 * the host sets.
 *
 * Look: five flat pills with a lip, a number and a small rising meter (the
 * first n of five bars filled). The chosen pill takes the primary tint; no
 * green or red anywhere, the scale is not a verdict. Plain: a sober row of
 * fine-ruled boxes, no lip. Comic: ink panels with a print shadow. Keyboard:
 * one roving radiogroup tab stop; arrows move and choose, Home/End jump.
 * 44 px targets. No motion beyond the press.
 */

const docLook = () => {
  const l = globalThis.document?.documentElement?.getAttribute('data-look');
  return l === 'plain' || l === 'comic' ? l : 'quill';
};

const meter = (n) => svg`<svg class="meter" viewBox="0 0 30 14" aria-hidden="true" focusable="false">
  ${[0, 1, 2, 3, 4].map((i) => svg`<rect class=${i < n ? 'on' : 'off'} x=${i * 6 + 0.5} y=${12 - (i * 2 + 4)} width="4" height=${i * 2 + 4} rx="1.4"></rect>`)}</svg>`;

export class UnderstandRate extends LitElement {
  static properties = {
    label: { type: String },
    value: { type: Number },
    before: { type: Number },
    disabled: { type: Boolean, reflect: true },
    low: { type: String },
    high: { type: String },
    look: { type: String, state: true },
  };

  static styles = css`
    :host { display: block; color: var(--text-main); font-family: var(--font-family); }
    *, *::before, *::after { box-sizing: border-box; }
    .q { margin: 0 0 var(--space-2); font-weight: var(--fw-strong); font-size: 1rem; line-height: 1.35; }
    .row { display: flex; gap: var(--space-2); margin: 0; padding: 0; }
    .cell { flex: 1 1 0; min-width: 0; display: grid; gap: 4px; justify-items: stretch; }
    button {
      min-height: 52px; min-width: 44px; font: inherit; cursor: pointer; padding: var(--space-1) 0 6px;
      display: grid; place-items: center; gap: 2px;
      color: var(--text-main); background: var(--bg-panel);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
      box-shadow: var(--press-1) var(--lip-color);
      transition: background-color var(--motion-fast) ease, border-color var(--motion-fast) ease;
      -webkit-tap-highlight-color: transparent; touch-action: manipulation;
    }
    button:not([disabled]):hover { border-color: var(--border-hover); }
    button:not([disabled]):active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    button:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
    button[aria-checked="true"] { background: var(--primary-light); border-color: var(--primary-color); box-shadow: var(--press-1) var(--primary-hover); }
    button[disabled] { cursor: default; }
    :host([disabled]) button[aria-checked="false"] { opacity: 0.55; box-shadow: none; }
    .n { font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: 1.2rem; line-height: 1; }
    button[aria-checked="true"] .n { color: var(--primary-text); }
    .meter { width: 30px; height: 14px; }
    .meter .off { fill: var(--border-color); }
    .meter .on { fill: var(--text-muted); }
    button[aria-checked="true"] .meter .on { fill: var(--primary-color); }
    button.was { outline: 2px dashed var(--text-muted); outline-offset: 2px; }
    .tag { min-height: 1em; text-align: center; font-size: var(--fs-small); line-height: 1; color: var(--text-muted); font-weight: var(--fw-strong); }
    .ends { display: flex; justify-content: space-between; gap: var(--space-3); margin-top: var(--space-1); font-size: var(--fs-small); color: var(--text-muted); line-height: 1.3; }
    .ends span:last-child { text-align: right; }

    :host([data-look="plain"]) .q { font-weight: var(--fw-medium, 600); font-size: 0.95rem; color: var(--text-soft); }
    :host([data-look="plain"]) .row { gap: 6px; }
    :host([data-look="plain"]) button { box-shadow: none; border-width: 1px; border-radius: var(--radius-sm); background: var(--bg-surface); transition: none; }
    :host([data-look="plain"]) button:not([disabled]):active { transform: none; }
    :host([data-look="plain"]) button[aria-checked="true"] { box-shadow: inset 0 0 0 1px var(--primary-color); }
    :host([data-look="plain"]) .n { font-family: var(--font-family); font-weight: var(--fw-medium, 600); font-size: 1.05rem; }
    :host([data-look="plain"]) .meter rect { rx: 0.5; }
    :host([data-look="plain"]) button.was { outline-width: 1px; }

    :host([data-look="comic"]) .q {
      display: inline-block; padding: var(--space-1) var(--space-3); font-family: var(--comic-font-letter);
      background: var(--comic-caption-fill); color: var(--comic-caption-ink);
      border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: var(--radius-xs, 3px);
    }
    :host([data-look="comic"]) .row { gap: var(--space-2); padding: 0 5px 5px 0; }
    :host([data-look="comic"]) button {
      background: var(--comic-paper); color: var(--comic-text);
      border: var(--comic-ink-w) solid var(--comic-ink); border-radius: var(--radius-sm, 6px);
      box-shadow: var(--comic-offset) 0 var(--comic-shadow);
    }
    :host([data-look="comic"]) button:not([disabled]):active { transform: translate(3px, 3px); box-shadow: 1px 2px 0 var(--comic-shadow); }
    :host([data-look="comic"]) button[aria-checked="true"] { background: var(--comic-tone-sky); border-color: var(--comic-ink); }
    :host([data-look="comic"]) .n, :host([data-look="comic"]) button[aria-checked="true"] .n { font-family: var(--comic-font-letter); color: var(--comic-text); }
    :host([data-look="comic"]) .meter .on, :host([data-look="comic"]) button[aria-checked="true"] .meter .on { fill: var(--comic-ink); }
    :host([data-look="comic"]) button.was { outline: 3px dashed var(--comic-ink); outline-offset: 3px; }
    :host([data-look="comic"]) .tag, :host([data-look="comic"]) .ends { color: var(--comic-text-soft, var(--comic-text)); font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) :focus-visible { outline-color: var(--comic-focus-ring); }

    @media (prefers-reduced-motion: reduce) {
      button { transition: none; }
      button:active { transform: none !important; }
    }
  `;

  constructor() {
    super();
    this.label = '';
    this.value = null;
    this.before = null;
    this.disabled = false;
    this.low = 'Not yet';
    this.high = 'I could explain it';
    this.look = docLook();
  }

  connectedCallback() {
    super.connectedCallback();
    this._syncLook();
    const root = globalThis.document?.documentElement;
    if (root && typeof MutationObserver === 'function') {
      this._lookObs = new MutationObserver(() => this._syncLook());
      this._lookObs.observe(root, { attributes: true, attributeFilter: ['data-look'] });
    }
  }

  disconnectedCallback() { this._lookObs?.disconnect(); super.disconnectedCallback(); }

  _syncLook() { this.look = docLook(); if (this.getAttribute('data-look') !== this.look) this.setAttribute('data-look', this.look); }

  _pick(v, focus) {
    if (this.disabled || v < 1 || v > 5) return;
    const changed = v !== this.value;
    this.value = v;
    if (changed) this.dispatchEvent(new CustomEvent('rate-chosen', { bubbles: true, composed: true, detail: { value: v } }));
    if (focus) this.updateComplete.then(() => this.renderRoot.querySelectorAll('button')[v - 1]?.focus());
  }

  _key(e, v) {
    const k = e.key;
    let to = null;
    if (k === 'ArrowRight' || k === 'ArrowDown') to = Math.min(5, v + 1);
    else if (k === 'ArrowLeft' || k === 'ArrowUp') to = Math.max(1, v - 1);
    else if (k === 'Home') to = 1;
    else if (k === 'End') to = 5;
    if (to == null) return;
    e.preventDefault();
    this._pick(to, true);
  }

  render() {
    const v = Number.isInteger(this.value) ? this.value : null;
    const was = Number.isInteger(this.before) ? this.before : null;
    const stop = v || 1;
    return html`
      ${this.label ? html`<p class="q" id="rq">${this.label}</p>` : nothing}
      <div class="row" role="radiogroup" aria-labelledby=${this.label ? 'rq' : nothing} aria-label=${this.label ? nothing : 'How well do you understand it?'}>
        ${[1, 2, 3, 4, 5].map((n) => html`<div class="cell">
          <button type="button" role="radio" class=${was === n ? 'was' : ''}
            aria-checked=${String(v === n)} tabindex=${n === stop ? '0' : '-1'} ?disabled=${this.disabled}
            aria-label=${`${n} of 5${n === 1 ? `, ${this.low}` : n === 5 ? `, ${this.high}` : ''}${was === n ? ', your rating before' : ''}`}
            @click=${() => this._pick(n)} @keydown=${(e) => this._key(e, n)}>
            <span class="n" aria-hidden="true">${n}</span>${meter(n)}</button>
          ${was != null ? html`<span class="tag" aria-hidden="true">${was === n ? 'before' : ''}</span>` : nothing}
        </div>`)}
      </div>
      <div class="ends" aria-hidden="true"><span>${this.low}</span><span>${this.high}</span></div>`;
  }
}

if (!customElements.get('understand-rate')) customElements.define('understand-rate', UnderstandRate);
