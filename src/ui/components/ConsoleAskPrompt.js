import { LitElement, html, css } from 'lit';
import { btn3dStyles } from '../sharedStyles.js';
import { EventBus } from '../../core/EventBus.js';
import { SyncManager } from '../../core/SyncManager.js';
import { ASK_EVENT, askTitle } from '../../core/parentLock.js';
import { iconParent } from '../icons/uiIcons.js';

/**
 * <console-ask-prompt>: "Riya's tablet asks to open the parent area. Allow?"
 * on a parent's console (parent-device design sec 6.4). AppShell mounts it
 * once, outside the routed view, so it shows on every console route (parent
 * area, guides, Discover, add course, the pairing screen) and survives route
 * changes. Fed only by the EventBus (ASK_EVENT from PeerSync); Allow / Not now
 * answer through PeerSync.answerAsk (the ctl open-reply).
 *
 * - A modal <dialog>: opened (again) on top of any dialog that is already
 *   open, so it is never hidden or inert behind one.
 * - Several asks: one per device, shown one at a time ("1 of 2").
 * - An ask that expires or whose device disconnects: the prompt says so and
 *   closes by itself a few seconds later.
 * - A hidden tab: the title reads "(1) Allow? - ..." until answered, and the
 *   prompt comes up again on top when the tab is shown. No notifications.
 */
const GONE_MS = 5000;

export class ConsoleAskPrompt extends LitElement {
  static properties = {
    _asks: { state: true },
    _current: { state: true },
    _gone: { state: true },
    _busy: { state: true },
  };

  static styles = [btn3dStyles, css`
    dialog {
      box-sizing: border-box;
      width: min(420px, calc(100vw - 32px));
      max-width: none;
      margin: auto;
      padding: var(--space-5);
      color: var(--text-main);
      font-family: var(--font-family);
      background: var(--bg-surface);
      border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-xl);
      box-shadow: var(--card-shadow), var(--lip) var(--lip-color);
    }
    dialog::backdrop { background: var(--scrim); }
    .head { display: flex; align-items: center; gap: var(--space-3); margin-bottom: var(--space-3); }
    .badge {
      display: inline-grid; place-items: center; flex: none;
      width: 44px; height: 44px; border-radius: 50%;
      background: var(--warn-bg); color: var(--warn-text);
    }
    .badge svg { width: 22px; height: 22px; }
    h2 { margin: 0; font-family: var(--font-heading); font-weight: var(--heading-weight); font-size: 1.2rem; line-height: var(--lh-tight); }
    .count { display: block; font-size: 0.8rem; font-weight: normal; color: var(--text-muted); margin-top: 2px; }
    p { margin: 0 0 var(--space-4); font-size: 0.92rem; line-height: 1.5; color: var(--text-soft); }
    .acts { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-2); }
    .gone { color: var(--text-muted); }
  `];

  constructor() {
    super();
    this._asks = [];
    this._current = null;
    this._gone = null;
    this._busy = false;
    this._baseTitle = null;
    this._onAsks = (list) => this._update(Array.isArray(list) ? list : []);
    this._onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      this._title();
      if (this._current) this._raise();
    };
  }

  connectedCallback() {
    super.connectedCallback();
    EventBus.on(ASK_EVENT, this._onAsks);
    document.addEventListener('visibilitychange', this._onVisible);
    // Asks that arrived before this was mounted (a route change, a reload of the shell).
    if (SyncManager.peerLoaded) SyncManager.peer().then((p) => this._update(p.asks || [])).catch(() => {});
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    EventBus.off(ASK_EVENT, this._onAsks);
    document.removeEventListener('visibilitychange', this._onVisible);
    clearTimeout(this._goneTimer);
    this._asks = [];
    this._title();
  }

  get _dialog() { return this.renderRoot?.querySelector('dialog'); }

  async _update(list) {
    const prev = this._current;
    this._asks = list;
    this._title();
    if (prev && !list.some((a) => a.nonce === prev.nonce)) {
      // Gone without an answer from here: expired, withdrawn or disconnected.
      this._current = null;
      if (!prev.answered) {
        this._gone = prev;
        clearTimeout(this._goneTimer);
        this._goneTimer = setTimeout(() => { this._gone = null; this._next(); }, GONE_MS);
        await this.updateComplete;
        return;
      }
    }
    if (this._gone) return;
    this._next(prev);
  }

  async _next(prev = null) {
    const first = this._asks[0] || null;
    const isNew = first && (!this._current || this._current.nonce !== first.nonce);
    if (this._current && this._asks.some((a) => a.nonce === this._current.nonce)) {
      // Still showing a standing ask; a newer one from another device waits its turn,
      // but the prompt comes back on top in case a dialog opened over it.
      if (this._asks.length > 1) this._raise();
      await this.updateComplete;
      return;
    }
    this._current = first;
    await this.updateComplete;
    if (first && isNew) this._raise();
    else if (!first) this._close();
  }

  /** Opened again, so it is the topmost modal (above any dialog opened since). */
  _raise() {
    const d = this._dialog;
    if (!d) return;
    try {
      if (d.open) d.close();
      d.showModal();
    } catch { d.setAttribute('open', ''); }
  }

  _close() {
    const d = this._dialog;
    if (d?.open) d.close();
  }

  _title() {
    if (typeof document === 'undefined') return;
    const n = this._asks.length;
    if (this._baseTitle == null) this._baseTitle = askTitle(document.title, 0);
    if (n && document.visibilityState === 'hidden') document.title = askTitle(this._baseTitle, n);
    else document.title = this._baseTitle;
  }

  async _answer(allow) {
    const a = this._current;
    if (!a || this._busy) return;
    this._busy = true;
    a.answered = true;
    try {
      const peer = await SyncManager.peer();
      await peer.answerAsk(a.nonce, allow);
    } catch (e) {
      console.warn('[console-ask-prompt] answer failed', e);
    } finally { this._busy = false; }
  }

  _dismissGone() {
    clearTimeout(this._goneTimer);
    this._gone = null;
    this._next();
  }

  _onCancel(e) {
    e.preventDefault();
    if (this._gone) this._dismissGone();
    else this._answer(false);
  }

  render() {
    const a = this._current;
    const g = this._gone;
    const n = this._asks.length;
    const pos = a ? this._asks.findIndex((x) => x.nonce === a.nonce) + 1 : 0;
    return html`
      <dialog aria-labelledby="ask-title" @cancel=${this._onCancel} data-console-ask>
        ${g ? html`
          <div class="head"><span class="badge" aria-hidden="true">${iconParent}</span>
            <h2 id="ask-title">No longer waiting</h2></div>
          <p class="gone" role="status">${g.name} stopped asking (it timed out or disconnected). It can ask again.</p>
          <div class="acts"><button class="btn-3d btn-secondary btn-sm" @click=${this._dismissGone}>Close</button></div>
        ` : a ? html`
          <div class="head"><span class="badge" aria-hidden="true">${iconParent}</span>
            <h2 id="ask-title">${a.name} asks to open the parent area${n > 1 ? html`<span class="count">${pos} of ${n} waiting</span>` : ''}</h2></div>
          <p>Allow it for this time only? It opens on ${a.name} until CoAuthor is closed or reloaded there.</p>
          <div class="acts">
            <button class="btn-3d btn-secondary btn-sm" data-ask-no ?disabled=${this._busy} @click=${() => this._answer(false)}>Not now</button>
            <button class="btn-3d btn-primary btn-sm" data-ask-yes ?disabled=${this._busy} @click=${() => this._answer(true)}>Allow</button>
          </div>
        ` : ''}
      </dialog>
    `;
  }
}
customElements.define('console-ask-prompt', ConsoleAskPrompt);
