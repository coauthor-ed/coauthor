import { LitElement, html, css } from 'lit';
import { UpdateManager, BUSY } from '../core/UpdateManager.js';
import { btn3dStyles } from './sharedStyles.js';

export class UpdateToast extends LitElement {
  static styles = [btn3dStyles, css`
    :host {
      display: block;
      position: fixed;
      bottom: 20px;
      right: 20px;
      background: var(--success-text);
      color: var(--on-accent);
      padding: 16px 24px;
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.15);
      z-index: 1000;
      transform: translateY(150%);
      visibility: hidden;
      transition: transform 0.3s ease-out, visibility 0s linear 0.3s;
    }
    :host([visible]) {
      transform: translateY(0);
      visibility: visible;
      transition: transform 0.3s ease-out;
    }
    .flex { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  `];

  static properties = {
    visible: { type: Boolean, reflect: true }
  };

  constructor() {
    super();
    this.visible = false;
    // The shell swaps toast instances between its layouts (menu vs lesson),
    // so a new instance picks up an offer made before it existed.
    this._offered = UpdateManager._offered === true;
    // Offered on a menu route, the toast must not then sit over a lesson,
    // test or practice (rail Next, bottom bar): it hides on those routes and
    // comes back on the next menu route (invariant 7).
    this._sync = () => { this.visible = this._offered && !BUSY.test(location.hash); };
    window.addEventListener('app-update-available', () => {
      this._offered = true;
      this._sync();
    });
    this._sync();
    window.addEventListener('hashchange', this._sync);
    window.addEventListener('popstate', this._sync);
  }

  _handleUpdate() {
    UpdateManager.applyUpdate();
  }

  render() {
    return html`
      <div class="flex">
        <span>A new version is available.</span>
        <button class="btn-3d btn-secondary btn-sm" @click="${this._handleUpdate}">Refresh</button>
      </div>
    `;
  }
}
customElements.define('update-toast', UpdateToast);
