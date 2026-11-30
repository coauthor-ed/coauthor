import { LitElement, html, css } from 'lit';
import { btn3dStyles } from '../../sharedStyles.js';
import { parentStyles } from '../parent/parentStyles.js';
import { teachStyles } from './teachStyles.js';
import { messageText } from '../../../core/assignment/teach.js';
import { QR_MAX_URL } from '../../../core/assignment/slip.js';
import { openShareSheet } from '../ShareSheet.js';
import { iconClose, iconCopy, iconShare, iconSend, iconGrid } from '../../icons/uiIcons.js';

/**
 * <teach-send>: the Send step (spec 5.5, A12, A14). One block per part:
 * the message text ("<by> sent you homework: <title>. Open it in CoAuthor:
 * <link>"), then Share (Web Share, HTTPS only), Open WhatsApp (wa.me, works
 * on plain HTTP), Copy message (clipboard, else execCommand, else select),
 * and the QR code through <share-sheet> only when the whole link is
 * <= 650 chars. Text arrives through Lit bindings only.
 *
 * Properties: parts [{ id, n, of, title, link }], by. Fires 'close'.
 */
export class TeachSend extends LitElement {
  static properties = {
    parts: { type: Array },
    by: { type: String },
    _status: { state: true },
  };

  static styles = [btn3dStyles, parentStyles, teachStyles, css`
    .part + .part { margin-top: var(--space-5); padding-top: var(--space-5); border-top: 1px solid var(--border-color); }
    .part h3 { margin-bottom: var(--space-2); }
    textarea.msg { min-height: 96px; font-size: 0.9375rem; word-break: break-all; }
    .size { margin: var(--space-2) 0 var(--space-3); color: var(--text-muted); font-size: 0.875rem; }
    .lead { margin: 0 0 var(--space-4); color: var(--text-muted); font-size: 0.9375rem; line-height: 1.5; }
  `];

  constructor() {
    super();
    this.parts = [];
    this.by = '';
    this._status = {};
  }

  firstUpdated() {
    const d = this.renderRoot.querySelector('dialog');
    try { d.showModal(); } catch { d.setAttribute('open', ''); }
  }

  _close() {
    try { this.renderRoot.querySelector('dialog')?.close(); } catch { /* already closed */ }
    this.dispatchEvent(new CustomEvent('close'));
  }

  _msg(p) { return messageText({ by: this.by, title: p.title, link: p.link }); }

  _say(id, text) {
    this._status = { ...this._status, [id]: text };
    clearTimeout(this._t);
    this._t = setTimeout(() => { this._status = {}; }, 3000);
  }

  async _copy(p) {
    const text = this._msg(p);
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); ok = true; }
    } catch { /* fall back below */ }
    const ta = this.renderRoot.querySelector(`textarea[data-id="${p.id}"]`);
    if (!ok && ta) {
      ta.focus();
      ta.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
    }
    this._say(p.id, ok ? 'Message copied. Paste it in your class group.' : 'Press and hold the message to copy it.');
  }

  async _share(p) {
    try { await navigator.share({ title: p.title, text: this._msg(p) }); } catch { /* cancelled */ }
  }

  _whatsApp(p) {
    const url = `https://wa.me/?text=${encodeURIComponent(this._msg(p))}`;
    window.open(url, '_blank', 'noopener');
  }

  _qr(p) {
    openShareSheet({ url: p.link, heading: p.title, title: 'Students scan this with the phone camera.', shareTitle: p.title });
  }

  render() {
    const parts = this.parts || [];
    const canShare = typeof navigator.share === 'function';
    return html`<dialog class="modal" aria-labelledby="send-h" @cancel=${(e) => { e.preventDefault(); this._close(); }}>
      <div class="modal-head">
        <h2 id="send-h">${parts.length > 1 ? `Send in ${parts.length} parts` : 'Send to your class'}</h2>
        <button class="icon-only" aria-label="Close" @click=${() => this._close()}>${iconClose}</button>
      </div>
      <div class="modal-body">
        <p class="lead">${parts.length > 1
          ? `This assignment is too long for one link, so it is split into ${parts.length} links. Send every part; each one gets its own result slip.`
          : 'Send this message to your class group. The questions travel inside the link; no server keeps them.'}</p>
        ${parts.map((p) => html`<section class="part" data-part=${p.n}>
          ${parts.length > 1 ? html`<h3>Part ${p.n} of ${p.of}</h3>` : ''}
          <label class="field"><span>Message</span>
            <textarea class="msg" readonly data-id=${p.id} .value=${this._msg(p)} @focus=${(e) => e.target.select()}></textarea>
          </label>
          <p class="size">${p.link.length <= QR_MAX_URL ? 'Students can also scan the QR code.' : 'This link is too long for a QR code. Send it in WhatsApp.'}</p>
          <div class="actions">
            ${canShare ? html`<button class="btn-3d btn-primary btn-sm" data-act="share" @click=${() => this._share(p)}>${iconShare}<span>Share...</span></button>` : ''}
            <button class="btn-3d ${canShare ? 'btn-secondary' : 'btn-primary'} btn-sm" data-act="whatsapp" @click=${() => this._whatsApp(p)}>${iconSend}<span>Open WhatsApp</span></button>
            <button class="btn-3d btn-secondary btn-sm" data-act="copy" @click=${() => this._copy(p)}>${iconCopy}<span>Copy message</span></button>
            ${p.link.length <= QR_MAX_URL ? html`<button class="btn-3d btn-secondary btn-sm" data-act="qr" @click=${() => this._qr(p)}>${iconGrid}<span>QR code</span></button>` : ''}
          </div>
          <p class="status-line" role="status" aria-live="polite">${this._status[p.id] || ''}</p>
        </section>`)}
      </div>
      <div class="modal-foot">
        <button class="btn-3d btn-secondary btn-sm" @click=${() => this._close()}>Done</button>
      </div>
    </dialog>`;
  }
}

if (!customElements.get('teach-send')) customElements.define('teach-send', TeachSend);
