import { LitElement, html, css } from 'lit';
import { shelfIcons, toneStyle } from './ShelfArt.js';
import { btn3dStyles } from '../../sharedStyles.js';
import { LookMixin } from '../../../core/mixins/LookMixin.js';

/**
 * <bank-picker>: dialog (desktop) / bottom sheet (phone) to pick chapters from
 * a course's question banks, choose 10/20/30 questions, and start a practice test.
 */
export class BankPicker extends LookMixin(LitElement) {
  static properties = {
    open: { type: Boolean },
    pool: { type: Object },
    loading: { type: Boolean },
    busy: { type: Boolean },
    _picked: { state: true },
    _count: { state: true },
    _fresh: { state: true },
  };

  static styles = [btn3dStyles, css`
    :host { display: block; }
    .scrim { position: fixed; inset: 0; z-index: 80; background: var(--scrim); animation: fade var(--motion-base) both; }
    .sheet {
      position: fixed; z-index: 81; left: 50%; top: 50%; translate: -50% -50%; width: min(560px, calc(100% - 24px)); max-height: 82vh;
      display: flex; flex-direction: column; background: var(--bg-surface); border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-xl); box-shadow: var(--shadow-lg);
      animation: pop var(--motion-base) var(--ease-pop) both;
    }
    .scrim.is-still, .sheet.is-still { animation: none; }
    .grab { display: none; width: 44px; height: 5px; border-radius: var(--radius-pill); background: var(--border-hover); margin: 8px auto 0; flex: none; }
    .sheet-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); padding: 14px 14px 4px 22px; }
    .sheet-head h3 { margin: 0; font-family: var(--font-heading); font-weight: var(--heading-weight); font-size: 1.2rem; }
    .icon-btn { width: 40px; height: 40px; display: grid; place-items: center; border: 0; border-radius: var(--radius-icon-btn); background: transparent; cursor: pointer; color: var(--text-soft); padding: 0; }
    .icon-btn:hover { background: var(--bg-panel); color: var(--text-main); }
    .icon-btn svg { width: 20px; height: 20px; display: block; }
    .sheet-body { overflow: auto; padding: 6px 22px 16px; }
    .sheet-lead { margin: 0 0 var(--space-3); color: var(--text-soft); font-size: 0.95rem; }
    .quickpick { display: flex; gap: var(--space-2); flex-wrap: wrap; margin-bottom: var(--space-2); }
    .achip {
      display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; cursor: pointer;
      border-radius: var(--radius-pill); border: var(--rule-w) solid color-mix(in srgb, var(--primary-color) 30%, var(--border-color));
      background: var(--primary-light); color: var(--primary-text); font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 13px;
    }
    .pick-unit { margin: var(--space-4) 0 6px; font-family: var(--font-heading); font-weight: var(--fw-medium); font-size: 0.98rem; }
    .pick-unit span { color: var(--text-muted); font-weight: var(--fw-medium); }
    .picks { display: flex; flex-direction: column; gap: 2px; }
    .pick {
      width: 100%; display: grid; grid-template-columns: auto auto minmax(0, 1fr) auto auto; align-items: center; gap: 10px;
      padding: 8px 8px; border: 0; border-radius: var(--radius-sm); background: transparent; cursor: pointer; text-align: left;
      font: inherit; font-weight: var(--fw-strong); font-size: 0.92rem; color: inherit;
    }
    .pick.no-code { grid-template-columns: auto minmax(0, 1fr) auto auto; }
    .pick:hover { background: var(--bg-panel); }
    .pick[aria-checked="true"] { background: color-mix(in srgb, var(--subj, var(--primary-color)) 12%, var(--bg-surface)); }
    .fbox { width: 22px; height: 22px; display: grid; place-items: center; border-radius: 7px; border: var(--rule-w) solid var(--border-hover); background: var(--bg-surface); color: transparent; flex: none; }
    .fbox svg { width: 14px; height: 14px; display: block; }
    .pick[aria-checked="true"] > .fbox {
      background: var(--subj, var(--primary-color)); border-color: var(--subj, var(--primary-color)); color: var(--on-accent);
      box-shadow: 0 2px 0 color-mix(in srgb, var(--subj, var(--primary-color)) 65%, var(--text-main));
    }
    .row-code-inline { display: inline-block; padding: 0 6px; border-radius: 6px; font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: 0.8rem; color: var(--subj); background: color-mix(in srgb, var(--subj) 12%, var(--bg-surface)); }
    .flabel { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .studied { font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 11px; color: var(--success-text); background: var(--success-bg); padding: 2px 8px; border-radius: var(--radius-pill); }
    .pick em { font-style: normal; font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 12px; color: var(--text-muted); }

    .sheet-foot { display: flex; align-items: center; gap: var(--space-2); padding: 12px 18px calc(14px + env(safe-area-inset-bottom)); border-top: var(--rule-w) solid var(--border-color); }
    .sheet-foot .btn-3d { flex: 1; }
    .seg {
      display: inline-flex; gap: 2px; padding: 4px; flex: none;
      background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
    }
    .seg button {
      padding: 8px 11px; border: 0; border-radius: var(--radius-sm); background: transparent; cursor: pointer;
      font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 0.85rem; color: var(--text-muted); white-space: nowrap;
    }
    .seg button[aria-checked="true"] { background: var(--bg-surface); color: var(--text-main); box-shadow: 0 2px 0 var(--lip-color); }
    .loading { padding: var(--space-5); text-align: center; color: var(--text-muted); font-weight: var(--fw-strong); }

    @keyframes fade { from { opacity: 0; } }
    @keyframes pop { from { opacity: 0; scale: 0.94; } }
    @keyframes up { from { translate: -50% 100%; } }

    @media (max-width: 720px) {
      .sheet {
        top: auto; bottom: 0; translate: -50% 0; width: 100%; max-height: 88vh;
        border-radius: var(--radius-xl) var(--radius-xl) 0 0; border-bottom: 0;
        animation: up var(--motion-slow) var(--ease-overshoot) both;
      }
      .grab { display: block; }
      .seg button { padding: 8px 9px; }
    }
  `];

  constructor() {
    super();
    this.open = false;
    this.pool = null;
    this.loading = false;
    this.busy = false;
    this._picked = new Set();
    this._count = 10;
    this._fresh = false;
    this._onKey = (e) => {
      if (e.key === 'Escape' && this.open) this._close();
    };
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('keydown', this._onKey);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('keydown', this._onKey);
  }

  willUpdate(changed) {
    if (changed.has('open')) {
      this._fresh = !!this.open && !changed.get('open');
      if (this.open && !changed.get('open')) {
        this._picked = new Set();
        this._count = 10;
      }
    } else if (this.open) {
      this._fresh = false;
    }
    if (changed.has('pool') && this.pool?.chapters?.length === 1) {
      this._picked = new Set([this.pool.chapters[0].id]);
    }
  }

  _close() {
    this.dispatchEvent(new CustomEvent('bank-picker-close', { bubbles: true, composed: true }));
  }

  _toggle(id) {
    const next = new Set(this._picked);
    if (next.has(id)) next.delete(id); else next.add(id);
    this._picked = next;
  }

  _pickStudied() {
    const next = new Set(this._picked);
    for (const ch of this.pool?.chapters || []) {
      if (ch.status && ch.status !== 'not_started') next.add(ch.id);
    }
    this._picked = next;
  }

  _start() {
    const chapters = (this.pool?.chapters || []).filter((ch) => this._picked.has(ch.id));
    const chosen = chapters.length ? chapters : (this.pool?.chapters?.length === 1 ? this.pool.chapters : []);
    if (!chosen.length || this.busy) return;
    this.dispatchEvent(new CustomEvent('bank-picker-start', {
      detail: { pool: this.pool, chapters: chosen, count: this._count },
      bubbles: true,
      composed: true,
    }));
  }

  render() {
    if (!this.open || !this.pool) return '';
    const chapters = this.pool.chapters || [];
    const units = this.pool.units || [];
    const groups = units.length
      ? units.map((u) => ({ u, ch: chapters.filter((c) => c.unit === u.code) })).filter((g) => g.ch.length)
      : [{ u: null, ch: chapters }];
    const studied = chapters.filter((c) => c.status && c.status !== 'not_started');
    const selectedCount = chapters.length === 1 ? 1 : chapters.filter((c) => this._picked.has(c.id)).length;
    const still = this._fresh ? '' : 'is-still';

    return html`
      <div class="scrim ${still}" @click=${this._close}></div>
      <section class="sheet ${still}" role="dialog" aria-modal="true" aria-label=${this.pool.title}>
        <span class="grab" aria-hidden="true"></span>
        <header class="sheet-head">
          <h3>${this.pool.title}</h3>
          <button type="button" class="icon-btn" aria-label="Close" @click=${this._close}>${shelfIcons.close}</button>
        </header>
        <div class="sheet-body">
          ${this.loading ? html`<p class="loading">Loading chapters…</p>` : html`
            <p class="sheet-lead">
              ${chapters.length > 1
                ? `Pick the chapters to practise. Questions are shuffled from ${chapters.length} banks.`
                : 'Questions are shuffled from this chapter’s bank.'}
            </p>
            ${chapters.length > 1 ? html`
              <div class="quickpick">
                ${studied.length ? html`<button type="button" class="achip" @click=${this._pickStudied}>Chapters I’ve studied (${studied.length})</button>` : ''}
                ${selectedCount ? html`<button type="button" class="achip" @click=${() => { this._picked = new Set(); }}>Clear</button>` : ''}
              </div>
            ` : ''}
            ${groups.map((g) => html`
              ${g.u ? html`<h4 class="pick-unit">${g.u.label}${g.u.title ? html` <span>${g.u.title}</span>` : ''}</h4>` : ''}
              <div class="picks">
                ${g.ch.map((ch) => {
                  const checked = chapters.length === 1 || this._picked.has(ch.id);
                  return html`
                    <button
                      type="button"
                      class="pick ${ch.code ? '' : 'no-code'}"
                      role="checkbox"
                      aria-checked=${String(checked)}
                      style=${toneStyle(this.pool.subject)}
                      @click=${() => this._toggle(ch.id)}
                    >
                      <span class="fbox">${shelfIcons.check}</span>
                      ${ch.code ? html`<span class="row-code-inline">${ch.code}</span>` : ''}
                      <span class="flabel">${ch.title}</span>
                      ${ch.status && ch.status !== 'not_started' ? html`<span class="studied" title="You have studied this">Studied</span>` : html`<span></span>`}
                      <em>${ch.q ? ch.q : ''}</em>
                    </button>
                  `;
                })}
              </div>
            `)}
          `}
        </div>
        <footer class="sheet-foot">
          <div class="seg" role="radiogroup" aria-label="Question count">
            ${[10, 20, 30].map((k) => html`
              <button type="button" role="radio" aria-checked=${String(this._count === k)} @click=${() => { this._count = k; }}>${k} Qs</button>
            `)}
          </div>
          <button type="button" class="btn-3d btn-primary" ?disabled=${!selectedCount || this.loading || this.busy} @click=${this._start}>
            ${this.busy ? 'Starting…' : selectedCount ? `Start · ${selectedCount} chapter${selectedCount === 1 ? '' : 's'}` : 'Pick a chapter'}
          </button>
        </footer>
      </section>
    `;
  }
}

customElements.define('bank-picker', BankPicker);
