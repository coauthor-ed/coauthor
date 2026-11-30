import { LitElement, html, css } from 'lit';
import { EventBus } from '../../core/EventBus.js';
import { AuthService } from '../../core/AuthService.js';
import { ProgressStore } from '../../core/ProgressStore.js';
import { DeviceIdentity } from '../../core/DeviceIdentity.js';
import { SyncManager } from '../../core/SyncManager.js';
import { ASK_EVENT, ANSWERED_EVENT, parseApprove, approveRole, replyCode, whatsappLink } from '../../core/parentLock.js';
import { btn3dStyles } from '../sharedStyles.js';
import { iconParent } from '../icons/uiIcons.js';
import { appUrl } from '../../core/basePath.js';

const CONNECT_MS = 20000;

/**
 * <approve-link-view>: #/approve?d=&r=&c=, a child's "Open here" link
 * (parentLock.js, approval by link), opened from WhatsApp or SMS.
 *
 * - On a parent's console of the same household group: connects to the
 *   child's device and waits for its ask, which the shell's own prompt
 *   (ConsoleAskPrompt) shows; Allow / Not now answer there, then the parent
 *   area opens. If the two do not connect in 20 s, "Allow with a code" (a
 *   tap) shows a reply code made from the group secret, to send back.
 * - Anywhere else (the child's own device, another learner device, a device
 *   that never paired): only "Open this link on the parent's device". It
 *   shows no data and approves nothing.
 * Opening the link alone never approves: every answer is a tap.
 */
export class ApproveLinkView extends LitElement {
  static properties = {
    params: { type: Object },
    _state: { state: true },
    _name: { state: true },
    _code: { state: true },
  };

  static styles = [btn3dStyles, css`
    :host { display: block; min-height: 100vh; box-sizing: border-box; padding: var(--space-6) 16px var(--space-8); background: var(--bg-base); color: var(--text-main); font-family: var(--font-family); }
    .card {
      max-width: 460px; margin: 0 auto; padding: var(--space-6) var(--space-5) var(--space-5); text-align: center;
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-xl);
      box-shadow: var(--card-shadow), var(--lip) var(--lip-color);
    }
    .badge { display: inline-grid; place-items: center; width: 64px; height: 64px; margin-bottom: var(--space-3); border-radius: 50%; background: var(--primary-light); color: var(--primary-text); }
    .badge svg { width: 30px; height: 30px; }
    h1 { margin: 0 0 var(--space-2); font-family: var(--font-heading); font-weight: var(--heading-weight); font-size: 1.35rem; line-height: var(--lh-tight); }
    p { margin: 0 auto var(--space-4); max-width: 36ch; font-size: 0.95rem; line-height: 1.5; color: var(--text-muted); }
    .acts { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-2); }
    .code {
      display: inline-block; margin: 0 0 var(--space-4); padding: var(--space-3) var(--space-5);
      font-size: 2rem; font-weight: var(--fw-heavy); letter-spacing: 0.18em; color: var(--text-main);
      background: var(--bg-base); border: var(--rule-w) dashed var(--border-color); border-radius: var(--radius-md);
      user-select: all;
    }
    a.btn-3d { text-decoration: none; }
    .foot { text-align: center; }
    .home { display: inline-block; margin-top: var(--space-4); font-size: 0.88rem; color: var(--text-muted); }
  `];

  constructor() {
    super();
    this.params = {};
    this._state = 'loading';
    this._name = '';
    this._code = '';
    this._seen = false;
    this._onAsks = (list) => this._checkAsks(list);
    this._onAnswered = (a) => {
      if (!this._req || a?.deviceId !== this._req.deviceId) return;
      this._done();
    };
  }

  connectedCallback() {
    super.connectedCallback();
    this._start().catch((e) => { console.warn('[approve-link]', e); this._state = 'outsider'; });
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    clearTimeout(this._timer);
    EventBus.off(ASK_EVENT, this._onAsks);
    EventBus.off(ANSWERED_EVENT, this._onAnswered);
  }

  async _start() {
    const req = parseApprove(this.params);
    if (!req) { this._state = 'bad'; return; }
    this._req = req;
    const [isConsole, row, selfId] = await Promise.all([
      AuthService.isConsole().catch(() => false),
      ProgressStore.get('meta', 'sync_pairing').catch(() => null),
      DeviceIdentity.getDeviceId().catch(() => null),
    ]);
    const pairing = row?.value || null;
    const role = approveRole({ isConsole, pairing, selfId, deviceId: req.deviceId });
    this._pairing = pairing;
    this._name = role === 'outsider' ? '' : String(pairing.members[req.deviceId]?.name || 'the child\'s device');
    if (role !== 'console') { this._state = role; return; }

    this._state = 'connecting';
    EventBus.on(ASK_EVENT, this._onAsks);
    EventBus.on(ANSWERED_EVENT, this._onAnswered);
    const peer = await SyncManager.peer();
    await peer.ready();
    if (peer.pairing && !peer.group) await peer.startGroup().catch(() => {});
    this._checkAsks(peer.asks || []);
    this._timer = setTimeout(() => { if (this._state === 'connecting') this._state = 'fallback'; }, CONNECT_MS);
  }

  /** The child's ask is up (the shell prompt shows it), or went without an answer. */
  _checkAsks(list) {
    if (!this._req) return;
    const here = (list || []).some((a) => a.deviceId === this._req.deviceId);
    if (here) {
      this._seen = true;
      if (this._state === 'connecting' || this._state === 'fallback') this._state = 'asking';
    } else if (this._seen && this._state === 'asking') {
      this._state = 'fallback';
    }
  }

  _done() {
    clearTimeout(this._timer);
    this._state = 'answered';
    window.location.replace('#/parent');
  }

  _allowWithCode() {
    this._code = replyCode(this._pairing.secret, this._req.challenge, this._req.deviceId);
    this._state = 'code';
  }

  _toParent() { window.location.replace('#/parent'); }

  _body() {
    const n = this._name;
    switch (this._state) {
      case 'loading':
        return html`<h1>One moment...</h1>`;
      case 'bad':
        return html`<h1>This link is not complete</h1><p>Ask for a new link from the child's device.</p>`;
      case 'self':
      case 'member':
        return html`<h1>Open this link on the parent's device</h1>
          <p>Open it on the parent's device that follows the progress of ${n}. Nothing opens here.</p>`;
      case 'outsider':
        return html`<h1>Open this link on the parent's device</h1>
          <p>Open it on the parent's device that follows this child's progress. Nothing opens here.</p>`;
      case 'connecting':
        return html`<h1 data-approve-connecting>Connecting to ${n}...</h1>
          <p>${n} is waiting with its app open. The question comes up here when they connect.</p>`;
      case 'asking':
        return html`<h1 data-approve-asking>${n} asks to open the parent area</h1>
          <p>Answer Allow or Not now on the question.</p>`;
      case 'fallback':
        return html`<h1 data-approve-fallback>${n} did not connect</h1>
          <p>You can still allow it with a code. Send the code back to ${n}, where it is typed under "Got a code from your parent?".</p>
          <div class="acts">
            <button class="btn-3d btn-secondary btn-sm" data-approve-no @click=${this._toParent}>Not now</button>
            <button class="btn-3d btn-primary btn-sm" data-approve-code @click=${this._allowWithCode}>Allow with a code</button>
          </div>`;
      case 'code': {
        const text = `Code for the parent area in CoAuthor: ${this._code}`;
        return html`<h1>Send this code back to ${n}</h1>
          <div class="code" data-reply-code>${this._code}</div>
          <p>It works once, for the link ${n} sent in the last 10 minutes.</p>
          <div class="acts">
            <a class="btn-3d btn-secondary btn-sm" href=${whatsappLink(text)} target="_blank" rel="noopener noreferrer">WhatsApp</a>
            <button class="btn-3d btn-primary btn-sm" @click=${this._toParent}>Done</button>
          </div>`;
      }
      default:
        return html`<h1>Opening the parent area...</h1>`;
    }
  }

  render() {
    return html`
      <div class="card" data-approve-view data-state=${this._state}>
        <span class="badge" aria-hidden="true">${iconParent}</span>
        ${this._body()}
      </div>
      <div class="foot"><a class="home" href=${appUrl('') + '#/'}>Go to CoAuthor</a></div>
    `;
  }
}
customElements.define('approve-link-view', ApproveLinkView);
