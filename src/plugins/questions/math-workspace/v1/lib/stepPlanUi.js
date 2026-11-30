import { LitElement, html, css, svg, nothing } from 'lit';
import { EventBus } from '../../../../../core/EventBus.js';
import { planCards, judgePlan } from './stepPlan.js';

/**
 * <mw-step-plan> - put the step cards in order before the chain (P-085 part B, lib/stepPlan.js).
 *   .plan    planOf(part)          .fade   'full' | 'labels'
 *   .seed    shuffle seed           .result a finished { right, firstRight, tries, order } (resume / re-render)
 * full: tap the cards in order (a placed card taps back out; decoys can stay out), Check my plan.
 * A wrong plan shows the ask and allows one more try; then the plan that works shows.
 * Event: plan-done { right, firstRight, tries, order, out, keptDecoys }.
 * labels: the plan as a read-only numbered list (no event).
 * Tokens only; 44 px targets; icon + words, never colour alone. Comments use no backtick characters.
 */

const docLook = () => {
  const l = globalThis.document?.documentElement?.getAttribute('data-look');
  return l === 'plain' || l === 'comic' ? l : 'quill';
};

const G_PLUS = svg`<svg class="g" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>`;
const G_OUT = svg`<svg class="g" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>`;
const G_OK = svg`<svg class="g" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10.5l3.8 3.8L16 6"/></svg>`;
const G_ASK = svg`<svg class="g" viewBox="0 0 20 20" aria-hidden="true"><path d="M7.2 7.4a2.9 2.9 0 1 1 4.1 2.6c-.8.4-1.3 1-1.3 1.9v.6"/><path d="M10 15.6v.1"/></svg>`;
const G_LIST = svg`<svg class="g" viewBox="0 0 20 20" aria-hidden="true"><path d="M8 5h9M8 10h9M8 15h9"/><path d="M3.5 5h.1M3.5 10h.1M3.5 15h.1"/></svg>`;

export class MwStepPlan extends LitElement {
  static properties = {
    plan: { attribute: false },
    fade: { type: String },
    seed: { type: String },
    result: { attribute: false },
    _placed: { state: true },
    _tries: { state: true },
    _ask: { state: true },
  };

  static styles = css`
    :host { display: block; font-family: var(--font-family); color: var(--text-main); margin-bottom: var(--space-3); container-type: inline-size; }
    * { box-sizing: border-box; }
    .sp {
      display: flex; flex-direction: column; gap: var(--space-3);
      padding: var(--space-3) var(--space-4); border-radius: var(--radius-lg);
      background: var(--bg-panel); border: 2px solid var(--border-color); box-shadow: var(--press-1) var(--border-hover);
    }
    .head { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
    .badge {
      display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px 4px 8px; border-radius: var(--radius-pill);
      background: var(--primary-light); color: var(--primary-text); font-family: var(--font-heading);
      font-weight: var(--fw-heavy); font-size: 0.82rem; letter-spacing: 0.04em; text-transform: uppercase;
    }
    .ask { margin: 0; font-size: 1.02rem; line-height: 1.4; font-weight: var(--fw-medium, 600); }
    .k { margin: 0; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.78rem; letter-spacing: 0.05em; text-transform: uppercase; color: var(--text-muted); }
    .g { width: 18px; height: 18px; flex: none; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
    button { font: inherit; touch-action: manipulation; }
    .pool { display: flex; flex-wrap: wrap; gap: 8px; }
    .card {
      min-height: 44px; padding: 8px 14px; border-radius: var(--radius-md); cursor: pointer;
      display: inline-flex; align-items: center; gap: 8px; text-align: start; max-width: 100%;
      border: 2px solid var(--border-hover); background: var(--bg-surface); color: var(--text-main);
      font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: 0.95rem; line-height: 1.25;
      box-shadow: 0 3px 0 var(--border-hover);
    }
    .card:active:not([disabled]) { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    .card:focus-visible, .go:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset, 2px); }
    .card[disabled] { cursor: default; }
    .card .g { color: var(--text-muted); }
    .slots { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
    .slot { display: flex; align-items: center; gap: var(--space-2); }
    .slot .n {
      width: 30px; height: 30px; flex: none; border-radius: var(--radius-pill); display: inline-flex; align-items: center; justify-content: center;
      background: var(--primary-color); color: var(--on-primary); font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.9rem;
    }
    .slot .card { flex: 1 1 auto; justify-content: space-between; border-color: var(--primary-color); box-shadow: 0 3px 0 var(--primary-color); }
    .slot.empty .card {
      border-style: dashed; box-shadow: none; color: var(--text-muted); cursor: default; background: transparent;
      font-weight: var(--fw-medium, 600);
    }
    .slot.empty .n { background: transparent; color: var(--text-muted); border: 2px dashed var(--border-hover); }
    .slot.empty .card { border-color: var(--border-hover); }
    .note { margin: 0; color: var(--text-soft); font-size: 0.92rem; line-height: 1.4; }
    .bubble {
      display: flex; gap: var(--space-2); align-items: flex-start; padding: 10px 14px; border-radius: var(--radius-md);
      background: var(--warn-bg); border: 2px solid var(--warn-text); color: var(--text-main);
    }
    .bubble .g { color: var(--warn-text); margin-top: 2px; }
    .bubble strong { display: block; }
    .row-go { display: flex; gap: var(--space-2); flex-wrap: wrap; align-items: center; }
    .go {
      min-height: 44px; padding: 8px 22px; border-radius: var(--radius-md); cursor: pointer;
      border: 2px solid var(--primary-color); background: var(--primary-color); color: var(--on-primary);
      font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1rem; box-shadow: 0 3px 0 var(--primary-hover);
    }
    .go[disabled] { opacity: 0.5; cursor: default; }
    .go:active:not([disabled]) { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    .final { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; counter-reset: s; }
    .final li { display: flex; gap: var(--space-2); align-items: baseline; padding: 6px 4px; border-bottom: 1px solid var(--border-color); line-height: 1.35; }
    .final li:last-child { border-bottom: none; }
    .final li .n { font-family: var(--font-heading); font-weight: var(--fw-heavy); color: var(--primary-text); min-width: 1.4em; }
    .verdict { display: inline-flex; align-items: center; gap: 6px; font-weight: var(--fw-heavy); font-family: var(--font-heading); }
    .verdict.ok { color: var(--success-text); }
    .verdict.miss { color: var(--text-soft); }
    .left { color: var(--text-muted); font-size: 0.88rem; }
    .left s { text-decoration-thickness: 2px; }
    .compact { padding: var(--space-2) var(--space-3); gap: var(--space-2); box-shadow: none; }

    :host([data-look="plain"]) .sp { border-width: 1px; border-radius: var(--radius-sm); box-shadow: none; border-top: 3px solid var(--primary-color); }
    :host([data-look="plain"]) .badge { background: transparent; padding: 0; border-radius: 0; color: var(--text-soft); font-family: var(--font-family); letter-spacing: 0.08em; }
    :host([data-look="plain"]) .card, :host([data-look="plain"]) .go { border-width: 1px; border-radius: var(--radius-sm); box-shadow: none; font-family: var(--font-family); }
    :host([data-look="plain"]) .slot .card { box-shadow: inset 3px 0 0 var(--primary-color); }
    :host([data-look="plain"]) .card:active:not([disabled]), :host([data-look="plain"]) .go:active:not([disabled]) { transform: none; }
    :host([data-look="plain"]) .slot .n { border-radius: var(--radius-sm); }
    :host([data-look="plain"]) .slot.empty .card { box-shadow: none; }
    :host([data-look="plain"]) .slot.empty .n { border-width: 1px; }
    :host([data-look="plain"]) .k { font-family: var(--font-family); letter-spacing: 0.08em; }
    :host([data-look="plain"]) .bubble { border-width: 0 0 0 3px; border-radius: 0; background: transparent; }
    :host([data-look="plain"]) .verdict, :host([data-look="plain"]) .final li .n { font-family: var(--font-family); }
    @container (max-width: 520px) {
      .sp { padding: var(--space-3); }
      .card { font-size: 0.92rem; }
    }
    @media (prefers-reduced-motion: reduce) { .card:active:not([disabled]), .go:active:not([disabled]) { transform: none; } }
  `;

  constructor() {
    super();
    this.plan = null;
    this.fade = 'full';
    this.seed = '';
    this.result = null;
    this._placed = [];
    this._tries = 0;
    this._ask = false;
    this._cards = null;
    this._cardsFor = null;
  }

  connectedCallback() {
    super.connectedCallback();
    this._onLook = () => this.setAttribute('data-look', docLook());
    this._onLook();
    EventBus.on('look:changed', this._onLook);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    EventBus.off?.('look:changed', this._onLook);
  }

  willUpdate(ch) {
    // A new round (the host's seed moves on reset) starts a fresh plan.
    if (ch.has('seed') && ch.get('seed') !== undefined) { this._placed = []; this._tries = 0; this._ask = false; }
  }

  _cardsNow() {
    const key = `${this.seed}|${this.plan?.steps?.map((s) => s.id).join(',')}`;
    if (this._cardsFor !== key) { this._cardsFor = key; this._cards = planCards(this.plan, this.seed); }
    return this._cards;
  }

  _label(id) {
    const c = [...(this.plan?.steps || []), ...(this.plan?.decoys || [])].find((x) => x.id === id);
    return c ? c.label : id;
  }

  _place(id) { if (!this._placed.includes(id)) this._placed = [...this._placed, id]; }
  _unplace(id) { this._placed = this._placed.filter((x) => x !== id); }

  _check() {
    const j = judgePlan(this.plan, this._placed);
    const tries = this._tries + 1;
    this._tries = tries;
    if (!j.right && tries < 2) { this._ask = true; return; }
    const res = { right: j.right, firstRight: j.right && tries === 1, tries, order: j.order, out: j.out, keptDecoys: j.keptDecoys };
    this.result = res;
    this._ask = false;
    this.dispatchEvent(new CustomEvent('plan-done', { detail: res, bubbles: true, composed: true }));
  }

  render() {
    const p = this.plan;
    if (!p) return nothing;
    if (this.result) return this._doneTpl(p, this.result);
    if (this.fade === 'labels') return this._labelsTpl(p);
    const cards = this._cardsNow();
    const pool = cards.filter((c) => !this._placed.includes(c.id));
    const slotsN = Math.max(p.steps.length, this._placed.length);
    return html`
      <div class="sp" role="group" aria-label="Plan the steps">
        <div class="head"><span class="badge">${G_LIST} Plan first</span></div>
        <p class="ask">Put the steps in the order you would do them.</p>
        <p class="note">Tap a step to add it to your plan. Tap it again to take it back. Leave out any step you do not need.</p>
        ${this._ask ? html`
          <div class="bubble" role="status">${G_ASK}<div><strong>${p.ask}</strong>Change your plan and check once more.</div></div>` : nothing}
        <p class="k">Your plan</p>
        <ol class="slots">
          ${Array.from({ length: slotsN }, (_, i) => {
            const id = this._placed[i];
            return id ? html`
              <li class="slot"><span class="n" aria-hidden="true">${i + 1}</span>
                <button class="card" @click=${() => this._unplace(id)} aria-label="Step ${i + 1}: ${this._label(id)}. Tap to take it back.">
                  <span>${this._label(id)}</span>${G_OUT}</button></li>` : html`
              <li class="slot empty"><span class="n" aria-hidden="true">${i + 1}</span><span class="card" aria-hidden="true">...</span></li>`;
          })}
        </ol>
        ${pool.length ? html`
          <p class="k">Steps to place</p>
          <div class="pool">${pool.map((c) => html`
            <button class="card" @click=${() => this._place(c.id)} aria-label="Add: ${c.label}">${G_PLUS}<span>${c.label}</span></button>`)}</div>` : nothing}
        <div class="row-go">
          <button class="go" ?disabled=${this._placed.length < 2} @click=${() => this._check()}>Check my plan</button>
        </div>
      </div>`;
  }

  _doneTpl(p, r) {
    const left = p.decoys.filter((d) => r.out.includes(d.id));
    return html`
      <div class="sp" role="group" aria-label="The plan">
        <div class="head">
          <span class="badge">${G_LIST} The plan</span>
          ${r.right ? html`<span class="verdict ok">${G_OK} ${r.firstRight ? 'Your plan works' : 'Your plan works now'}</span>`
            : html`<span class="verdict miss">Here is a plan that works</span>`}
        </div>
        <ol class="final">${p.steps.map((s, i) => html`<li><span class="n">${i + 1}.</span><span>${s.label}</span></li>`)}</ol>
        ${p.decoys.length ? html`<p class="left">Not needed: ${p.decoys.map((d, i) => html`${i ? ', ' : ''}<s>${d.label}</s>`)}${left.length === p.decoys.length ? ' (you left these out)' : ''}</p>` : nothing}
        <p class="note">Now work it through below, one line for each step.</p>
      </div>`;
  }

  _labelsTpl(p) {
    return html`
      <div class="sp compact" role="note" aria-label="The plan">
        <div class="head"><span class="badge">${G_LIST} The plan</span></div>
        <ol class="final">${p.steps.map((s, i) => html`<li><span class="n">${i + 1}.</span><span>${s.label}</span></li>`)}</ol>
      </div>`;
  }
}

if (!customElements.get('mw-step-plan')) customElements.define('mw-step-plan', MwStepPlan);
