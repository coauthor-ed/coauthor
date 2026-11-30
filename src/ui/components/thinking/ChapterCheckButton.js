import { LitElement, html, css, nothing } from 'lit';
import { LookMixin } from '../../../core/mixins/LookMixin.js';
import { tr } from '../../../core/i18nProvider.js';
import { ContentLoader } from '../../../core/ContentLoader.js';
import { CourseSourceManager } from '../../../core/CourseSourceManager.js';
import { checkAvailable } from '../../../core/metacog/checkRun.js';
import { btn3dStyles } from '../../sharedStyles.js';

/**
 * <chapter-check-button> - the "2-minute check" button (C1, spec 4.1.1) for
 * the chapter page and the last lesson's end screen. Renders nothing until
 * core/metacog/checkRun.js checkAvailable() says yes: every lesson of the
 * chapter complete AND 5 questions to ask. Links to #/check/<bundle>/<chapter>.
 * Props: moduleRef (module JSON path, as in #/module/<ref>), profileId,
 * moduleData (optional, saves a fetch), compact (end screen: the button only).
 */
export class ChapterCheckButton extends LookMixin(LitElement) {
  static properties = {
    moduleRef: { type: String },
    profileId: { type: String },
    moduleData: { attribute: false },
    compact: { type: Boolean, reflect: true },
    _href: { state: true },
  };

  static styles = [btn3dStyles, css`
    :host { display: block; }
    :host(:not([ready])) { display: none; }
    .card {
      display: flex; align-items: center; gap: var(--space-4); flex-wrap: wrap;
      background: var(--bg-surface); border: var(--rule-w-fixed) solid var(--border-color);
      border-radius: var(--radius-lg); box-shadow: var(--press-1) var(--lip-color);
      padding: var(--space-4) var(--space-5); margin: 0 0 var(--space-5); color: var(--text-main);
    }
    .txt { flex: 1 1 220px; min-width: 0; }
    h2 { margin: 0 0 2px; font: var(--fw-heavy) 1.1rem/1.25 var(--font-heading); }
    p { margin: 0; color: var(--text-soft, var(--text-main)); font-size: var(--fs-small, 0.92rem); line-height: 1.45; }
    a.btn-3d { text-decoration: none; }
    :host([compact]) a.btn-3d { width: 100%; }
    @media (max-width: 520px) { .card a.btn-3d { width: 100%; } }
    :host([data-look="plain"]) .card { box-shadow: none; border-width: 1px; border-left: 3px solid var(--primary-color); border-radius: var(--radius-sm); }
    :host([data-look="comic"]) .card { border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: var(--comic-offset) 0 var(--comic-shadow); background: var(--comic-paper); }
  `];

  constructor() {
    super();
    this._href = null;
  }

  updated(changed) {
    if (changed.has('moduleRef') || changed.has('profileId') || changed.has('moduleData')) this._check();
  }

  async _check() {
    const seq = (this._seq = (this._seq || 0) + 1);
    this._href = null;
    this.removeAttribute('ready');
    if (!this.moduleRef || !this.profileId) return;
    try {
      const path = '/' + String(this.moduleRef).replace(/^\//, '');
      const bundleId = CourseSourceManager.deriveBundleId(path);
      const mod = this.moduleData || await ContentLoader.loadJSON(path);
      const chapterId = mod?.chapterId;
      if (!bundleId || !chapterId) return;
      let ok = await checkAvailable({ profileId: this.profileId, bundleId, chapterId, moduleData: mod });
      // The last lesson's completion row may land just after its end screen shows.
      if (!ok && this.compact) {
        await new Promise((r) => setTimeout(r, 1200));
        if (seq !== this._seq) return;
        ok = await checkAvailable({ profileId: this.profileId, bundleId, chapterId, moduleData: mod });
      }
      if (seq !== this._seq || !ok) return;
      this._href = `#/check/${encodeURIComponent(bundleId)}/${encodeURIComponent(chapterId)}`;
      this.setAttribute('ready', '');
    } catch { /* no button */ }
  }

  render() {
    if (!this._href) return nothing;
    const label = tr('check.button', '2-minute check');
    if (this.compact) return html`<a class="btn-3d btn-secondary" href=${this._href}>${label}</a>`;
    return html`<div class="card">
      <div class="txt"><h2>${tr('check.title', '2-minute check')}</h2>
        <p>${tr('check.button_sub', '5 quick questions on this chapter. Say how sure you are on each one.')}</p></div>
      <a class="btn-3d btn-primary" href=${this._href}>${label}</a>
    </div>`;
  }
}
customElements.define('chapter-check-button', ChapterCheckButton);
