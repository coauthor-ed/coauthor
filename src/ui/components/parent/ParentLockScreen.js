import { LitElement, html, css } from 'lit';
import { btn3dStyles } from '../../sharedStyles.js';
import { SyncManager } from '../../../core/SyncManager.js';
import { ParentLock, checkRecovery, waitForConsole, approveLink, approveMessage, whatsappLink } from '../../../core/parentLock.js';
import { AuthService } from '../../../core/AuthService.js';
import { engineUrl } from '../../../core/shareLinks.js';
import { iconParent } from '../../icons/uiIcons.js';

/**
 * <parent-lock-screen>: the parent area on a child's device whose parent
 * kept it on their own device (parent-device design sec 6.4). Shows who
 * follows the progress, and "Open here" by either:
 *   1. asking that device, connected right now ("Allow?" on the console), or
 *   2. a link sent to that device (WhatsApp, SMS): tapping it there shows the
 *      same "Allow?", or a reply code when the two do not connect;
 *   3. the recovery code shown on that device, under this device's entry.
 * Either opens the area for this app session; the dashboard listens for
 * 'parent-lock-opened' ({ via: 'approval' | 'code' }).
 * Wording stays honest: it keeps the area out of the way, it is not a lock.
 */
export class ParentLockScreen extends LitElement {
  static properties = {
    consoleName: { type: String },
    _open: { state: true },
    _status: { state: true },
    _busy: { state: true },
    _code: { state: true },
    _codeErr: { state: true },
    _link: { state: true },
    _linkStatus: { state: true },
    _reply: { state: true },
    _replyErr: { state: true },
    _copied: { state: true },
  };

  static styles = [btn3dStyles, css`
    :host { display: block; }
    .card {
      max-width: 460px;
      margin: 0 auto;
      padding: var(--space-6) var(--space-5) var(--space-5);
      text-align: center;
      background: var(--bg-surface);
      border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-xl);
      box-shadow: var(--card-shadow), var(--lip) var(--lip-color);
    }
    .badge {
      display: inline-grid; place-items: center;
      width: 64px; height: 64px; margin-bottom: var(--space-3);
      border-radius: 50%;
      background: var(--primary-light); color: var(--primary-text);
    }
    .badge svg { width: 30px; height: 30px; }
    h3 {
      margin: 0 0 var(--space-2);
      font-family: var(--font-heading); font-weight: var(--heading-weight);
      font-size: 1.35rem; line-height: var(--lh-tight);
    }
    p { margin: 0 auto var(--space-4); max-width: 36ch; font-size: 0.95rem; line-height: 1.5; color: var(--text-muted); }
    .ways { display: grid; gap: var(--space-4); text-align: left; margin-top: var(--space-2); }
    .way { padding: var(--space-4); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md); background: var(--bg-base); }
    .way h4 { margin: 0 0 var(--space-1); font-size: 0.98rem; font-weight: var(--fw-heavy); color: var(--text-main); }
    .way p { margin: 0 0 var(--space-3); max-width: none; font-size: 0.88rem; }
    .row { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; }
    input {
      flex: 1 1 10ch; min-width: 0; min-height: 44px; padding: 0 var(--space-3);
      font: inherit; font-size: 1.05rem; letter-spacing: 0.12em; text-transform: uppercase;
      color: var(--text-main); background: var(--bg-surface);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-sm);
    }
    input:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
    .msg { margin: var(--space-2) 0 0; font-size: 0.86rem; color: var(--text-muted); }
    .msg.err { color: var(--error-text); }
    .msg.ok { color: var(--success-text); }
    .open-btn { margin-top: var(--space-1); }
    .link-box {
      display: block; width: 100%; box-sizing: border-box; margin: 0 0 var(--space-2); padding: var(--space-2) var(--space-3);
      font: inherit; font-size: 0.8rem; color: var(--text-soft); background: var(--bg-surface);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-sm);
      overflow-wrap: anywhere; user-select: all;
    }
    .waiting { display: flex; align-items: center; gap: var(--space-2); margin: var(--space-3) 0 0; font-size: 0.9rem; color: var(--text-main); }
    .sub { margin: var(--space-3) 0 var(--space-1); font-size: 0.9rem; font-weight: var(--fw-heavy); color: var(--text-main); }
    a.btn-3d { text-decoration: none; }
    .row.top { margin-top: var(--space-3); }
    @media (max-width: 480px) { .card { padding: var(--space-5) var(--space-4) var(--space-4); } }
  `];

  constructor() {
    super();
    this.consoleName = '';
    this._open = false;
    this._status = null;
    this._busy = false;
    this._code = '';
    this._codeErr = '';
    this._link = null;
    this._linkStatus = null;
    this._reply = '';
    this._replyErr = '';
    this._copied = false;
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (this._busy || this._link) SyncManager.peer().then((p) => p.cancelAsk()).catch(() => {});
  }

  /** "Send a link": a 10-minute ask, and the link to send to the parent. */
  async _makeLink() {
    this._linkStatus = null;
    this._replyErr = '';
    try {
      const peer = await SyncManager.peer();
      const { request, result } = await peer.askByLink();
      const user = await AuthService.getCurrentUser().catch(() => null);
      const url = approveLink(engineUrl(), request);
      this._link = { url, text: approveMessage(user?.name, url), nonce: request.nonce };
      this._copied = false;
      const r = await result;
      if (this._link?.nonce !== request.nonce) return;
      this._link = null;
      if (r === 'allow' || r === 'code') { this._linkStatus = { tone: 'ok', text: 'Allowed.' }; this._opened(r === 'code' ? 'reply-code' : 'approval'); }
      else if (r === 'deny') this._linkStatus = { tone: 'err', text: `${this.consoleName} said not now.` };
      else if (r === 'timeout') this._linkStatus = { tone: 'err', text: 'The link has run out (10 minutes). Make a new one.' };
    } catch (e) {
      this._link = null;
      this._linkStatus = { tone: 'err', text: `Could not make a link: ${e?.message || e}` };
    }
  }

  async _cancelLink() {
    this._link = null;
    this._linkStatus = null;
    const peer = await SyncManager.peer().catch(() => null);
    peer?.cancelAsk();
  }

  async _share() {
    const t = this._link?.text;
    if (!t) return;
    try { await navigator.share({ text: t }); } catch { /* closed, or not allowed */ }
  }

  async _copy() {
    const t = this._link?.url;
    if (!t) return;
    try { await navigator.clipboard.writeText(t); this._copied = true; return; } catch { /* plain http: below */ }
    const box = this.renderRoot.querySelector('[data-link-box]');
    if (box) {
      const range = document.createRange();
      range.selectNodeContents(box);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      try { this._copied = document.execCommand('copy'); } catch { this._copied = false; }
    }
  }

  async _useReply(e) {
    e?.preventDefault?.();
    const peer = await SyncManager.peer().catch(() => null);
    if (peer?.useReplyCode(this._reply)) { this._replyErr = ''; return; } // the link's wait ends with 'code'
    this._replyErr = 'That code does not match this link. Check it, or make a new link.';
  }

  _opened(via) {
    ParentLock.openForSession();
    this.dispatchEvent(new CustomEvent('parent-lock-opened', { detail: { via }, bubbles: true, composed: true }));
  }

  async _ask() {
    this._busy = true;
    this._status = { text: `Looking for ${this.consoleName}...` };
    try {
      const peer = await SyncManager.peer();
      const online = await waitForConsole(peer);
      if (!online.length) {
        this._status = { tone: 'err', text: `${this.consoleName} is not connected. Open CoAuthor on it, then try again.` };
        return;
      }
      this._status = { text: `Asked ${online.map((c) => c.name).join(' and ')}. Waiting for "Allow"...` };
      const r = await peer.askOpen();
      if (r === 'allow') { this._status = { tone: 'ok', text: 'Allowed.' }; this._opened('approval'); }
      else if (r === 'deny') this._status = { tone: 'err', text: `${this.consoleName} said not now.` };
      else if (r === 'none') this._status = { tone: 'err', text: `${this.consoleName} is not connected. Open CoAuthor on it, then try again.` };
      else this._status = { tone: 'err', text: 'No answer. Try again, or use the recovery code.' };
    } catch (e) {
      this._status = { tone: 'err', text: `Could not reach ${this.consoleName}: ${e?.message || e}` };
    } finally { this._busy = false; }
  }

  async _useCode(e) {
    e?.preventDefault?.();
    const lock = await ParentLock.get();
    if (checkRecovery(this._code, lock)) { this._codeErr = ''; this._opened('code'); return; }
    this._codeErr = 'That code does not match. Check it on the parent\'s device, under this device.';
  }

  render() {
    const name = this.consoleName || 'the parent\'s device';
    return html`
      <div class="card" data-parent-lock>
        <span class="badge" aria-hidden="true">${iconParent}</span>
        <h3>Your parent follows your progress on ${name}</h3>
        <p>The parent area is kept on ${name}, out of the way on this device.</p>
        ${this._open ? html`
          <div class="ways">
            <div class="way">
              <h4>Ask ${name}</h4>
              <p>It has to be open and connected right now. It shows "Allow?".</p>
              <button class="btn-3d btn-primary btn-sm" data-ask ?disabled=${this._busy} @click=${this._ask}>Ask to open here</button>
              ${this._status ? html`<p class="msg ${this._status.tone || ''}" role="status">${this._status.text}</p>` : ''}
            </div>
            <div class="way" data-link-way>
              <h4>Send a link to ${name}</h4>
              <p>Send it by WhatsApp or SMS. Your parent taps it on ${name} to allow or say no.</p>
              ${this._link ? html`
                <span class="link-box" data-link-box>${this._link.url}</span>
                <div class="row">
                  ${typeof navigator !== 'undefined' && navigator.share ? html`<button class="btn-3d btn-primary btn-sm" data-link-share @click=${this._share}>Share</button>` : ''}
                  <a class="btn-3d btn-secondary btn-sm" data-link-wa href=${whatsappLink(this._link.text)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
                  <button class="btn-3d btn-secondary btn-sm" data-link-copy @click=${this._copy}>${this._copied ? 'Copied' : 'Copy link'}</button>
                </div>
                <p class="waiting" role="status">Waiting for your parent... Keep this screen open.</p>
                <form @submit=${this._useReply}>
                  <p class="sub">Got a code from your parent?</p>
                  <div class="row">
                    <input aria-label="Reply code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="10"
                      placeholder="ABC123" .value=${this._reply} @input=${(e) => { this._reply = e.target.value; this._replyErr = ''; }}>
                    <button class="btn-3d btn-secondary btn-sm" type="submit" ?disabled=${!this._reply.trim()}>Open</button>
                  </div>
                  ${this._replyErr ? html`<p class="msg err" role="alert">${this._replyErr}</p>` : ''}
                </form>
                <div class="row top"><button class="btn-3d btn-secondary btn-sm" data-link-cancel @click=${this._cancelLink}>Cancel</button></div>
              ` : html`
                <button class="btn-3d btn-primary btn-sm" data-link-make @click=${this._makeLink}>Make a link</button>
              `}
              ${this._linkStatus ? html`<p class="msg ${this._linkStatus.tone || ''}" role="status">${this._linkStatus.text}</p>` : ''}
            </div>
            <form class="way" @submit=${this._useCode}>
              <h4>Use the recovery code</h4>
              <p>${name} shows it under this device, in Settings, Backup and restore.</p>
              <div class="row">
                <input aria-label="Recovery code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12"
                  placeholder="ABCD-EFGH" .value=${this._code} @input=${(e) => { this._code = e.target.value; this._codeErr = ''; }}>
                <button class="btn-3d btn-secondary btn-sm" type="submit" ?disabled=${!this._code.trim()}>Open</button>
              </div>
              ${this._codeErr ? html`<p class="msg err" role="alert">${this._codeErr}</p>` : ''}
            </form>
          </div>`
          : html`<button class="btn-3d btn-secondary btn-sm open-btn" data-open-here @click=${() => { this._open = true; }}>Open here</button>`}
      </div>
    `;
  }
}
customElements.define('parent-lock-screen', ParentLockScreen);
