import { LitElement, html, css } from 'lit';
import { btn3dStyles } from '../sharedStyles.js';
import { parentStyles } from '../components/parent/parentStyles.js';
import { teachStyles } from '../components/teach/teachStyles.js';
import { holdTeachLook, releaseTeachLook } from '../components/teach/teachLook.js';
import { ProgressStore } from '../../core/ProgressStore.js';
import { isPin, makePinRecord, pinMatches } from '../../core/assignment/teach.js';
import { iconLock, iconUnlock, iconClose, iconTeach } from '../icons/uiIcons.js';
import '../components/teach/TeachHome.js';
import '../components/teach/TeachBuilder.js';

/**
 * <teach-view>: the Teach front door (P-141 WP3, A10). Needs no child
 * profile. Screens (Router: #/teach/<screen>/<id>):
 *   ''            saved assignments (<teach-home>)
 *   'new'         a new assignment (<teach-builder>)
 *   'edit/<id>'   one saved assignment (<teach-builder> .assignmentId)
 *   'results/<id>' the class view (worker 07): TEACH_RESULTS.load, else a placeholder.
 * Optional 4-digit PIN (meta teach_pin, salted sha256hex, see teach.js)
 * guards every screen; unlocked once per page load (module flag).
 */

/** Extension point for the class view (worker 07): load() returns the
 *  module that defines the class view element (ClassView.js today; the
 *  planned TeachResults module was never shipped). */
export const TEACH_RESULTS = { load: () => import('../components/teach/ClassView.js') };

let unlocked = false;

export class TeachView extends LitElement {
  static properties = {
    screen: { type: String },
    assignmentId: { type: String },
    _pin: { state: true },
    _ready: { state: true },
    _gateErr: { state: true },
    _pinModal: { state: true },
    _pinErr: { state: true },
    _resultsReady: { state: true },
  };

  static styles = [btn3dStyles, parentStyles, teachStyles, css`
    :host {
      display: block;
      width: 100%;
      max-width: 980px;
      margin: 0 auto;
      padding: var(--space-3) 0 var(--space-8);
      box-sizing: border-box;
    }
    .page-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3) var(--space-4); flex-wrap: wrap; margin-bottom: var(--space-5); }
    .title-block { display: flex; align-items: center; gap: var(--space-3); min-width: 0; }
    .title-block .row-icon { width: 44px; height: 44px; }
    h1 { margin: 0; font-family: var(--font-heading); font-weight: var(--heading-weight); font-size: 1.6rem; line-height: var(--lh-tight); }
    .sub { margin: 4px 0 0; color: var(--text-muted); font-size: 0.9375rem; }
    .gate { max-width: 420px; margin: var(--space-6) auto; }
    .gate h2 { margin-bottom: var(--space-2); }
    .gate p { margin: 0 0 var(--space-4); color: var(--text-muted); font-size: 0.9375rem; line-height: 1.5; }
    input.pin { font-size: 1.5rem; letter-spacing: 0.5em; text-align: center; }
    .pin-fields { display: grid; gap: var(--space-4); }
    .placeholder { margin-top: var(--space-4); }
    .modal-foot .grow-left { margin-right: auto; }
  `];

  constructor() {
    super();
    this.screen = '';
    this.assignmentId = '';
    this._pin = null;
    this._ready = false;
    this._gateErr = '';
    this._pinModal = false;
    this._pinErr = '';
    this._resultsReady = false;
  }

  async connectedCallback() {
    super.connectedCallback();
    holdTeachLook();
    try { this._pin = (await ProgressStore.get('meta', 'teach_pin'))?.value || null; } catch { this._pin = null; }
    this._ready = true;
  }

  disconnectedCallback() {
    releaseTeachLook();
    super.disconnectedCallback();
  }

  updated(changed) {
    if ((changed.has('screen') || changed.has('_ready')) && this.screen === 'results' && TEACH_RESULTS.load && !this._resultsReady) {
      TEACH_RESULTS.load().then(() => { this._resultsReady = true; }).catch((e) => console.warn('[teach] results view failed:', e));
    }
  }

  get _locked() { return !!this._pin && !unlocked; }

  _unlock(e) {
    e.preventDefault();
    const v = this.renderRoot.querySelector('input.pin')?.value || '';
    if (pinMatches(this._pin, v)) { unlocked = true; this._gateErr = ''; this.requestUpdate(); return; }
    this._gateErr = 'That PIN is not right. Try again.';
  }

  _openPinModal() {
    this._pinErr = '';
    this._pinModal = true;
    this.updateComplete.then(() => {
      const d = this.renderRoot.querySelector('dialog.pin-modal');
      try { d?.showModal(); } catch { d?.setAttribute('open', ''); }
    });
  }

  _closePinModal() {
    try { this.renderRoot.querySelector('dialog.pin-modal')?.close(); } catch { /* closed */ }
    this._pinModal = false;
  }

  async _savePin(e) {
    e.preventDefault();
    const a = this.renderRoot.querySelector('#pin-a')?.value || '';
    const b = this.renderRoot.querySelector('#pin-b')?.value || '';
    if (!isPin(a)) { this._pinErr = 'The PIN is 4 digits.'; return; }
    if (a !== b) { this._pinErr = 'The two PINs are not the same.'; return; }
    const rec = makePinRecord(a);
    await ProgressStore.put('meta', { key: 'teach_pin', value: rec });
    this._pin = rec;
    unlocked = true;
    this._closePinModal();
  }

  async _removePin() {
    await ProgressStore.delete('meta', 'teach_pin');
    this._pin = null;
    this._closePinModal();
  }

  _renderGate() {
    return html`<form class="card gate" @submit=${(e) => this._unlock(e)}>
      <h2>Teach is locked</h2>
      <p>Type the 4-digit PIN to open your class assignments.</p>
      <label class="field"><span>PIN</span>
        <input class="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" aria-label="PIN" autofocus>
      </label>
      ${this._gateErr ? html`<div class="error-list" role="alert">${this._gateErr}</div>` : ''}
      <div class="actions end" style="margin-top: var(--space-4)">
        <button class="btn-3d btn-primary btn-sm" type="submit">${iconUnlock}<span>Open</span></button>
      </div>
    </form>`;
  }

  _renderPinModal() {
    if (!this._pinModal) return '';
    return html`<dialog class="modal pin-modal" aria-labelledby="pin-h" @cancel=${(e) => { e.preventDefault(); this._closePinModal(); }}>
      <form @submit=${(e) => this._savePin(e)} style="display: contents">
        <div class="modal-head">
          <h2 id="pin-h">${this._pin ? 'Change the Teach PIN' : 'Lock Teach with a PIN'}</h2>
          <button class="icon-only" type="button" aria-label="Close" @click=${() => this._closePinModal()}>${iconClose}</button>
        </div>
        <div class="modal-body">
          <p class="lede" style="margin: 0 0 var(--space-4)">On a shared phone, a PIN keeps your class list and marks away from a casual look. It is not strong security. If you forget it, clearing this browser's site data removes it, with your saved assignments.</p>
          <div class="pin-fields">
            <label class="field"><span>New PIN (4 digits)</span>
              <input id="pin-a" class="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off"></label>
            <label class="field"><span>Type it again</span>
              <input id="pin-b" class="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off"></label>
          </div>
          ${this._pinErr ? html`<div class="error-list" role="alert">${this._pinErr}</div>` : ''}
        </div>
        <div class="modal-foot">
          ${this._pin ? html`<button class="btn-3d btn-secondary btn-sm grow-left" type="button" data-act="remove-pin" @click=${() => this._removePin()}>Remove the PIN</button>` : ''}
          <button class="btn-3d btn-secondary btn-sm" type="button" @click=${() => this._closePinModal()}>Cancel</button>
          <button class="btn-3d btn-primary btn-sm" type="submit" data-act="save-pin">Save PIN</button>
        </div>
      </form>
    </dialog>`;
  }

  _renderScreen() {
    const s = this.screen || '';
    // One template for new and edit: after the first save the hash moves to
    // edit/<id> and the same builder (and its open Send sheet) stays.
    if (s === 'new' || (s === 'edit' && this.assignmentId)) return html`<teach-builder .assignmentId=${s === 'edit' ? this.assignmentId : ''}></teach-builder>`;
    if (s === 'results' && this.assignmentId) {
      if (TEACH_RESULTS.load && this._resultsReady) return html`<teach-results .assignmentId=${this.assignmentId}></teach-results>`;
      return html`<div class="actions"><a class="link-btn" href="#/teach">All assignments</a></div>
        <div class="empty placeholder"><strong>Results</strong>
        When students send back their result slips, their marks for this assignment will show here.</div>`;
    }
    return html`<teach-home></teach-home>`;
  }

  render() {
    if (!this._ready) return html``;
    const home = !this.screen;
    return html`
      <header class="page-head">
        <div class="title-block">
          <span class="row-icon primary" aria-hidden="true">${iconTeach}</span>
          <div>
            <h1>Teach</h1>
            <p class="sub">Make homework from your courses and send it as a link.</p>
          </div>
        </div>
        ${home && !this._locked ? html`<button class="link-btn" data-act="pin" @click=${() => this._openPinModal()}>${this._pin ? iconLock : iconUnlock}<span>${this._pin ? 'PIN is on' : 'Add a PIN'}</span></button>` : ''}
      </header>
      ${this._locked ? this._renderGate() : this._renderScreen()}
      ${this._renderPinModal()}
    `;
  }
}

if (!customElements.get('teach-view')) customElements.define('teach-view', TeachView);
