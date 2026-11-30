import { LitElement, html, css } from 'lit';
import { EventBus } from '../../core/EventBus.js';
import { AuthService } from '../../core/AuthService.js';
import { SyncManager } from '../../core/SyncManager.js';
import { btn3dStyles } from '../sharedStyles.js';
import { parentStyles } from '../components/parent/parentStyles.js';
import { iconParent } from '../icons/uiIcons.js';
import '../components/SyncDevicesPanel.js';

/**
 * <console-pair-view>: a parent's console with no child yet (parent-device
 * design sec 6.2). AppShell shows it instead of the parent area while the
 * console holds no profile. Pairing and "Follow" live in the usual
 * <sync-devices-panel>; when the first child arrives, AppShell is asked to
 * resolve the route again ('console:children-changed') and the parent area
 * opens. "Use this device for learning instead" switches the role back.
 */
export class ConsolePairView extends LitElement {
  static properties = {
    /** A pairing code from a scanned QR (#/parent?pair=CODE). */
    pairCode: { type: String },
    _busy: { state: true },
  };

  static styles = [btn3dStyles, parentStyles, css`
    :host { display: block; width: 100%; max-width: 720px; margin: 0 auto; padding: var(--space-3) 0 var(--space-8); }
    .head { display: flex; align-items: center; gap: var(--space-4); margin-bottom: var(--space-5); }
    .badge {
      display: inline-grid;
      place-items: center;
      flex: none;
      width: 56px;
      height: 56px;
      border-radius: 50%;
      background: var(--primary-light);
      color: var(--primary-text);
    }
    .badge svg { width: 28px; height: 28px; }
    h1 {
      margin: 0;
      font-family: var(--font-heading);
      font-weight: var(--heading-weight);
      font-size: clamp(1.5rem, 3.2vw, 2rem);
      line-height: var(--lh-tight);
      letter-spacing: -0.02em;
    }
    .sub { margin: 4px 0 0; color: var(--text-muted); font-size: 0.92rem; line-height: 1.5; }
    ol.steps { margin: 0 0 var(--space-5); padding-left: 1.4em; display: grid; gap: var(--space-2); line-height: 1.5; color: var(--text-soft); }
    .steps b { color: var(--text-main); }
    .alt { margin-top: var(--space-5); display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); color: var(--text-muted); font-size: 0.88rem; }
    @media (max-width: 600px) {
      :host { padding: var(--space-2) var(--space-2) var(--space-7); }
      .badge { width: 44px; height: 44px; }
      .badge svg { width: 22px; height: 22px; }
    }
  `];

  constructor() {
    super();
    this.pairCode = '';
    this._busy = false;
    this._onMerged = (r) => { if (r?.profileIds?.length) EventBus.emit('console:children-changed', {}); };
  }

  connectedCallback() {
    super.connectedCallback();
    // The panel picks the code up on its first render and joins with it.
    if (this.pairCode) SyncManager.setPendingCode(this.pairCode);
    EventBus.on('sync:merged', this._onMerged);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    EventBus.off('sync:merged', this._onMerged);
  }

  async _toLearner() {
    this._busy = true;
    try {
      await AuthService.setDeviceRole('learner');
      history.replaceState(null, '', '#/start');
      window.location.reload();
    } finally { this._busy = false; }
  }

  render() {
    return html`
      <div class="head">
        <span class="badge" aria-hidden="true">${iconParent}</span>
        <div>
          <h1>Pair with your child's device</h1>
          <p class="sub">This is a parent's device. It shows the progress of the children it follows, brought from their own devices. It follows nobody yet.</p>
        </div>
      </div>
      <ol class="steps">
        <li>On your child's device, open CoAuthor and go to <b>Parent area</b>, then <b>Settings</b>, then <b>Backup and restore</b>.</li>
        <li>Under "Sync with another device", tap <b>Show a code</b>.</li>
        <li>Here, tap <b>I have a code</b> and type it. Then tap <b>Follow</b> for each of your children.</li>
      </ol>
      <sync-devices-panel></sync-devices-panel>
      <div class="alt">
        <span>Not a parent's device after all?</span>
        <button class="link-btn" ?disabled=${this._busy} @click=${this._toLearner}>Use this device for learning instead</button>
      </div>
    `;
  }
}
customElements.define('console-pair-view', ConsolePairView);
