import '../LookSlots.js';
import { LitElement, html, css } from 'lit';
import { LessonModeMixin } from '../../../core/mixins/LessonModeMixin.js';
import { PracticeTestBuilder } from '../../../core/PracticeTestBuilder.js';
import { showConfirm } from '../dialogs.js';
import { btn3dStyles } from '../../sharedStyles.js';
import { parentStyles, relTime } from './parentStyles.js';
import { iconPlus, iconTrash, iconClipboard } from '../../icons/uiIcons.js';
import '../PracticeTestWizard.js';

/**
 * Practice tests tab: the selected child's saved practice tests, created with
 * <practice-test-wizard> and deletable only here (parent-controls invariant).
 * Fires 'parent-toast' {text} for the shell's status line.
 */
const label = (pt) => pt.title?.en || pt.title || 'Practice test';
const qCount = (pt) => pt.questions?.length || 0;

export class ParentPractice extends LessonModeMixin(LitElement) {
  static properties = {
    profile: { type: Object },
    _tests: { state: true },
  };

  static styles = [btn3dStyles, parentStyles, css`
    .count { font-weight: var(--fw-strong); }
    .chip.empty-chip { background: var(--warn-bg); color: var(--warn-text); padding: 1px 8px; margin-right: 4px; }
    .row-meta .m { white-space: nowrap; }
    .row-meta .m + .m::before { content: ' \\00b7  '; }
    /* Quiet delete: a ghost button that only turns red on hover/focus. */
    .del {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      flex: none;
      min-width: 44px;
      min-height: 44px;
      padding: 0 var(--space-3);
      border: var(--rule-w) solid transparent;
      border-radius: var(--radius-sm);
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-weight: var(--fw-heavy);
      font-size: 0.85rem;
      cursor: pointer;
    }
    .del svg { width: 18px; height: 18px; }
    .del:hover { color: var(--error-text); background: var(--error-bg); }
    .del:focus-visible { outline: var(--focus-ring); outline-offset: 1px; color: var(--error-text); }
    @media (max-width: 600px) {
      .section-head .btn-3d { width: 100%; }
      .del { padding: 0; }
      .del .lbl { display: none; }
    }
  `];

  constructor() {
    super();
    this.profile = null;
    this._tests = null;
  }

  updated(changed) {
    if (changed.has('profile')) this._load();
  }

  async _load() {
    const pid = this.profile?.profileId;
    const token = (this._loadToken = (this._loadToken || 0) + 1);
    if (!pid) { this._tests = []; return; }
    let rows = [];
    try {
      // Only tests a parent built: not the 2-minute chapter checks (C1,
      // criteria.kind 'check') nor the old daily/weekly plan rows
      // (criteria.auto), which the app makes on its own.
      rows = (await PracticeTestBuilder.listPracticeTests(pid))
        .filter((r) => r.criteria?.kind !== 'check' && !r.criteria?.auto)
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    } catch (e) {
      console.warn('Error loading practice tests:', e);
    }
    // A slower load for a child no longer shown must not overwrite the list.
    if (token === this._loadToken) this._tests = rows;
  }

  _toast(text) {
    this.dispatchEvent(new CustomEvent('parent-toast', { detail: { text }, bubbles: true, composed: true }));
  }

  _create() {
    this.shadowRoot.getElementById('practiceTestWizard')?.openWizard();
  }

  _created() {
    this._load();
    this._toast('Practice test created.');
  }

  async _delete(pt) {
    const label = pt.title?.en || pt.title || 'this practice test';
    const ok = await showConfirm(`Delete "${label}"? This can't be undone.`, 'Delete practice test', 'Delete', 'Cancel');
    if (!ok) return;
    try {
      await PracticeTestBuilder.deletePracticeTest(this.profile.profileId, pt.practiceTestId);
      this._tests = this._tests.filter((p) => p.practiceTestId !== pt.practiceTestId);
      this._toast('Practice test deleted.');
    } catch (e) {
      console.error('Error deleting practice test:', e);
      this._toast('Could not delete that practice test.');
    }
  }

  render() {
    const name = this.profile?.name || 'this student';
    const tests = this._tests;
    return html`
      <section class="section" aria-labelledby="pt-h">
        <div class="section-head">
          <div>
            <h2 id="pt-h">Practice tests</h2>
            <p class="lede">Build a test for ${name} from the question banks of their courses. It appears on their home screen.</p>
          </div>
          <button class="btn-3d btn-primary btn-sm" @click="${this._create}">${iconPlus} Create practice test</button>
        </div>
        ${tests === null ? html`<app-loader size="48" label="Loading..."></app-loader>` : tests.length ? html`
          <ul class="card flush rows">${tests.map((pt) => html`
            <li class="row">
              <span class="row-icon primary">${iconClipboard}</span>
              <div class="row-main">
                <div class="row-title">${label(pt)}</div>
                <div class="row-meta">${qCount(pt)
                  ? html`<span class="m">${qCount(pt)} question${qCount(pt) === 1 ? '' : 's'}</span>`
                  : html`<span class="chip empty-chip">Empty - no questions</span> `}<span class="m">${pt.source === 'auto' ? 'Built for you' : 'Hand-picked'}</span>${pt.updatedAt ? html`<span class="m">${relTime(pt.updatedAt)}</span>` : ''}</div>
              </div>
              <button class="del" @click="${() => this._delete(pt)}" aria-label="Delete ${label(pt)}" title="Delete">${iconTrash}<span class="lbl">Delete</span></button>
            </li>`)}
          </ul>` : html`<div class="empty"><strong>No practice tests yet</strong>Create one and ${name} will find it on their home screen.</div>`}
      </section>
      <practice-test-wizard id="practiceTestWizard" .profileId="${this.profile?.profileId || ''}" @practice-test-created="${this._created}"></practice-test-wizard>
    `;
  }
}
customElements.define('parent-practice', ParentPractice);
