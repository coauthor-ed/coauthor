import { LitElement, html, css } from 'lit';
import { LookMixin } from '../../core/mixins/LookMixin.js';
import { iconClose } from '../icons/uiIcons.js';
import '../../core/components/thinking/MuseumShelf.js';

/**
 * <museum-sheet>: the Museum of Retired Theories over the course page (Q-135c
 * S4), the same modal sheet pattern as <share-sheet> (a centred panel, a
 * bottom sheet on phones). It only shows <museum-shelf> with the data the
 * host passes in (core/MuseumService.js forBundle().data); it reads nothing.
 * Open it with openMuseumSheet({ data, onClose, opener }); it removes itself when closed.
 */
export class MuseumSheet extends LookMixin(LitElement) {
  static properties = { data: { type: Object } };

  static styles = css`
    :host { position: fixed; inset: 0; z-index: 2000; }
    *, *::before, *::after { box-sizing: border-box; }
    dialog {
      position: fixed; inset: 0; width: 100%; height: 100%; max-width: none; max-height: none;
      margin: 0; padding: 0; border: 0; background: transparent; color: var(--text-main);
      overflow: hidden; font-family: var(--font-family);
    }
    dialog::backdrop { background: transparent; }
    .scrim { position: absolute; inset: 0; background: var(--scrim); animation: fade var(--motion-base) ease-out both; }
    .panel {
      position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
      width: min(820px, calc(100% - 2 * var(--space-5))); max-height: calc(100% - 2 * var(--space-5));
      overflow-y: auto; overscroll-behavior: contain;
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-xl);
      box-shadow: var(--press-2) var(--lip-color), var(--shadow-lg);
      padding: var(--space-5) var(--space-5) var(--space-4);
      animation: sheet-in var(--motion-slow) var(--ease-spring) both;
    }
    @keyframes sheet-in { from { opacity: 0; transform: translate(-50%, calc(-50% + 16px)) scale(0.98); } to { opacity: 1; transform: translate(-50%, -50%); } }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
    .close {
      position: absolute; top: var(--space-3); right: var(--space-3); z-index: 2;
      width: 44px; height: 44px; display: inline-flex; align-items: center; justify-content: center;
      border-radius: var(--radius-pill); border: var(--rule-w) solid var(--border-color);
      background: var(--bg-surface); color: var(--text-main); box-shadow: var(--lip) var(--lip-color); cursor: pointer;
    }
    .close svg { width: 20px; height: 20px; }
    .close:active { transform: translateY(var(--press-travel-sm, 3px)); box-shadow: none; }
    .close:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    museum-shelf { margin-top: 2px; --museum-head-pad: 52px; }
    .lede { margin: 0 0 var(--space-2); color: var(--text-muted); font-size: var(--fs-small); line-height: 1.5; }
    @media (max-width: 600px) {
      .panel {
        left: 0; right: 0; bottom: 0; top: auto; width: 100%; max-height: calc(100% - var(--space-5)); transform: none;
        border-radius: var(--radius-xl) var(--radius-xl) 0 0; border-bottom: 0; box-shadow: var(--shadow-lg);
        padding: var(--space-5) var(--space-3) calc(var(--space-4) + env(safe-area-inset-bottom, 0px));
        animation-name: sheet-up;
      }
      @keyframes sheet-up { from { transform: translateY(40px); opacity: 0; } to { transform: none; opacity: 1; } }
    }
    @media (prefers-reduced-motion: reduce) { .panel, .scrim { animation: none; } }
    :host([data-look="plain"]) .panel { border-width: 1px; border-radius: 12px; box-shadow: var(--shadow-lg); animation-timing-function: ease-out; }
    :host([data-look="plain"]) .close { box-shadow: none; border-width: 1px; }
    @media (max-width: 600px) { :host([data-look="plain"]) .panel { border-radius: 12px 12px 0 0; } }
    :host([data-look="comic"]) .panel { border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 6px; box-shadow: var(--comic-offset) 0 var(--comic-shadow); }
    :host([data-look="comic"]) .close { border: var(--comic-ink-w-thin) solid var(--comic-ink); box-shadow: 2px 2px 0 var(--comic-shadow); }
  `;

  constructor() { super(); this.data = null; this._opener = null; }

  connectedCallback() { super.connectedCallback(); this._opener = this._opener || document.activeElement; }

  firstUpdated() {
    const dlg = this.renderRoot.querySelector('dialog');
    try { dlg.showModal(); } catch { dlg.setAttribute('open', ''); }
    this.renderRoot.querySelector('.close')?.focus();
  }

  _close() {
    const dlg = this.renderRoot.querySelector('dialog');
    try { dlg?.close(); } catch { /* already closed */ }
    this.dispatchEvent(new CustomEvent('close'));
    const back = this._opener;
    this.remove();
    if (back && back.isConnected) back.focus?.();
  }

  render() {
    const plain = this.look === 'plain';
    return html`<dialog aria-label=${plain ? 'Archive of retired theories' : 'Museum of retired theories'} @cancel=${(e) => { e.preventDefault(); this._close(); }}>
      <div class="scrim" @click=${() => this._close()}></div>
      <section class="panel">
        <button class="close" aria-label="Close" @click=${() => this._close()}>${iconClose}</button>
        <museum-shelf .data=${this.data}></museum-shelf>
        <p class="lede">A theory goes on show when you change your mind and it sticks: a wrong idea you picked, then the same question answered right a few days later.</p>
      </section>
    </dialog>`;
  }
}

if (!customElements.get('museum-sheet')) customElements.define('museum-sheet', MuseumSheet);

/** Opens the museum over the page; only one at a time. onClose runs after it closes. */
export function openMuseumSheet({ data, onClose, opener } = {}) {
  document.querySelector('museum-sheet')?.remove();
  const el = document.createElement('museum-sheet');
  el.data = data;
  if (opener) el._opener = opener; // focus goes back here (a button inside a shadow root)
  if (onClose) el.addEventListener('close', onClose, { once: true });
  document.body.appendChild(el);
  return el;
}
