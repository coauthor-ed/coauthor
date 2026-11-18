/**
 * <chai-companion pose="wave" size="96">: the Quill look's practice companion
 * (Chai the red panda, Q-94 Lamp Trail), placed through
 * <companion-slot kind="practice-companion"> (src/looks/quill/brand.js). A look
 * that fills nothing in that slot (plain) shows no companion. Static art only;
 * the practice view drives a live Chai itself with mountChai().
 */
import { chaiMarkup } from './chai.js';
import chaiCss from './chai.css.js';

let shared = null;
const sheet = () => {
  if (!shared) { shared = new CSSStyleSheet(); shared.replaceSync(`:host { display: inline-block; width: var(--chai-w, 96px); line-height: 0; } svg { width: 100%; height: auto; display: block; }\n${chaiCss}`); }
  return shared;
};

class ChaiCompanion extends HTMLElement {
  static get observedAttributes() { return ['pose', 'size', 'label']; }
  connectedCallback() { this._paint(); }
  attributeChangedCallback() { if (this.isConnected) this._paint(); }
  _paint() {
    if (!this.shadowRoot) { this.attachShadow({ mode: 'open' }); this.shadowRoot.adoptedStyleSheets = [sheet()]; }
    const size = Number(this.getAttribute('size')) || 0;
    if (size) this.style.setProperty('--chai-w', `${size}px`);
    this.shadowRoot.innerHTML = chaiMarkup({ pose: this.getAttribute('pose') || 'idle', title: this.getAttribute('label') || 'Chai the red panda' });
  }
}
if (!customElements.get('chai-companion')) customElements.define('chai-companion', ChaiCompanion);
