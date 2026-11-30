import { LitElement, html, css } from 'lit';
import { LookMixin } from '../../core/mixins/LookMixin.js';
import { tr } from '../../core/i18nProvider.js';
import { startCheck, chapterModule } from '../../core/metacog/checkRun.js';
import { btn3dStyles } from '../sharedStyles.js';

/**
 * <check-view> - #/check/<bundleId>/<chapterId> (C1). Builds a new 2-minute
 * check (core/metacog/checkRun.js startCheck: pinned or picked, saved as a
 * practice test with criteria.kind 'check'), then replaces the URL with the
 * test route, so TestSession runs it and Back skips this step. With fewer
 * than 5 usable questions it says so; it never starts a short check.
 */
export class CheckView extends LookMixin(LitElement) {
  static properties = {
    bundleId: { type: String },
    chapterId: { type: String },
    profileId: { type: String },
    _none: { state: true },
    _back: { state: true },
  };

  static styles = [btn3dStyles, css`
    :host { display: block; max-width: 640px; margin: 0 auto; padding: var(--space-6) var(--space-4); color: var(--text-main); }
    .card { background: var(--bg-surface); border: var(--rule-w-fixed) solid var(--border-color); border-radius: var(--radius-xl);
      box-shadow: var(--press-2) var(--border-color); padding: var(--space-5); }
    h1 { margin: 0 0 var(--space-3); font: var(--fw-heavy) var(--fs-h2, 1.5rem)/1.2 var(--font-heading); }
    p { margin: 0 0 var(--space-4); line-height: 1.5; }
    a.btn-3d { text-decoration: none; }
    :host([data-look="plain"]) .card { border-width: 1px; box-shadow: var(--card-shadow, none); border-radius: var(--radius-lg); }
    :host([data-look="comic"]) .card { border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: var(--comic-offset) 0 var(--comic-shadow); background: var(--comic-paper); }
  `];

  constructor() {
    super();
    this._none = false;
    this._back = '#/';
  }

  updated(changed) {
    if ((changed.has('bundleId') || changed.has('chapterId')) && this.bundleId && this.chapterId) this._build();
  }

  async _build() {
    const seq = (this._seq = (this._seq || 0) + 1);
    this._none = false;
    try {
      const row = await startCheck({ profileId: this.profileId, bundleId: this.bundleId, chapterId: this.chapterId });
      if (seq !== this._seq) return;
      if (row) { window.location.replace(`#/test/practice:${row.practiceTestId}`); return; }
    } catch (e) { console.warn('[check-view]', e); }
    if (seq !== this._seq) return;
    const mod = await chapterModule(this.bundleId, this.chapterId).catch(() => null);
    this._back = mod?.moduleRef ? `#/module/${mod.moduleRef}` : '#/';
    this._none = true;
  }

  render() {
    if (!this._none) return html`<app-loader size="64" label=${tr('check.building', 'Getting your check ready...')}></app-loader>`;
    return html`<div class="card" role="status">
      <h1>${tr('check.title', '2-minute check')}</h1>
      <p>${tr('check.none', 'This chapter does not have enough quick questions for a check yet.')}</p>
      <a class="btn-3d btn-secondary" href=${this._back}>${tr('check.back', 'Back to the chapter')}</a>
    </div>`;
  }
}
customElements.define('check-view', CheckView);
