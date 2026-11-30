import { LitElement, html, css } from 'lit';
import { btn3dStyles } from '../../sharedStyles.js';
import { parentStyles } from '../parent/parentStyles.js';
import { teachStyles } from './teachStyles.js';
import { PracticeTestBuilder } from '../../../core/PracticeTestBuilder.js';
import { CourseSourceManager } from '../../../core/CourseSourceManager.js';
import { appUrl } from '../../../core/basePath.js';
import { questionText, topicName, linkableBundleId } from '../../../core/assignment/teach.js';
import { mountOrphanPreview } from '../../../core/preview/mountOrphanPreview.js';
import { iconClose, iconCheck } from '../../icons/uiIcons.js';

/**
 * <teach-picker>: "Pick from banks" (spec 5.1). Course and chapter (one bank
 * on this phone), then topic and difficulty filters, then tick questions.
 * Question text loads lazily, one page at a time; Preview mounts the
 * question as posed through mountOrphanPreview (previewOnly). Only banks on
 * this phone are listed (PracticeTestBuilder.listAvailableBanks fresh).
 *
 * Properties: have (Set of "bundleId::ref" already in the list).
 * Fires 'add' { items: [ref item, see core/assignment/teach.js] } and 'close'.
 */
const PAGE = 12;
const DIFFS = ['easy', 'medium', 'hard'];
const TYPE_NAMES = {
  'mcq-single': 'Multiple choice', 'mcq-multi': 'Multiple answers', 'numeric-value': 'Number', 'fill-blank': 'Fill in the blank',
  'fuzzy-descriptive': 'Long answer', 'semantic-descriptive': 'Long answer', 'assertion-reason': 'Assertion and reason',
  'match-categorize': 'Sort into groups', 'statement-judgment': 'True or false statements', 'sequence-order': 'Put in order',
};
export const typeName = (t) => TYPE_NAMES[String(t || '').split('@')[0]] || String(t || 'Question').split('@')[0].replace(/-/g, ' ');
const tx = (v) => (typeof v === 'string' ? v : v?.en || '');

export class TeachPicker extends LitElement {
  static properties = {
    have: { attribute: false },
    _banks: { state: true },
    _bank: { state: true },
    _pool: { state: true },
    _topics: { state: true },
    _diffs: { state: true },
    _ticked: { state: true },
    _shown: { state: true },
    _texts: { state: true },
    _open: { state: true },
    _err: { state: true },
  };

  static styles = [btn3dStyles, parentStyles, teachStyles, css`
    .step { margin-bottom: var(--space-4); }
    .step > .lbl { display: block; font-weight: var(--fw-strong); font-size: 0.9375rem; margin-bottom: 6px; }
    .q-list { list-style: none; margin: 0; padding: 0; border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md); overflow: hidden; }
    .q { padding: var(--space-3) var(--space-4); }
    .q + .q { border-top: 1px solid var(--border-color); }
    .q-line { display: flex; gap: var(--space-3); align-items: flex-start; }
    .tick {
      flex: none; width: 44px; height: 44px; display: inline-grid; place-items: center;
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-sm);
      background: var(--bg-base); color: var(--on-primary); cursor: pointer; padding: 0;
    }
    .tick[aria-checked='true'] { background: var(--primary-color); border-color: var(--primary-color); }
    .tick[disabled] { background: var(--bg-panel); color: var(--text-muted); cursor: default; }
    .tick svg { width: 22px; height: 22px; }
    .q-text { flex: 1; min-width: 0; font-size: 0.9375rem; line-height: 1.45; overflow-wrap: anywhere; }
    .q-text:not([data-off]) { cursor: pointer; }
    .q-text .wait { color: var(--text-muted); }
    .q-meta { margin-top: 4px; color: var(--text-muted); font-size: 0.875rem; }
    .q-meta .added { color: var(--success-text); font-weight: var(--fw-strong); }
    .preview { margin-top: var(--space-3); padding: var(--space-3); border-radius: var(--radius-sm); background: var(--bg-base); border: 1px dashed var(--border-hover); overflow: auto; }
    .more { margin-top: var(--space-3); text-align: center; }
    .count { color: var(--text-muted); font-size: 0.875rem; margin-right: auto; }
    .empty-actions { justify-content: center; margin-top: var(--space-3); }
    .match-count { margin: 0 0 var(--space-2); color: var(--text-muted); }
  `];

  constructor() {
    super();
    this.have = new Set();
    this._banks = null;
    this._bank = null;
    this._pool = null;
    this._topics = new Set();
    this._diffs = new Set();
    this._ticked = new Map();
    this._shown = PAGE;
    this._texts = new Map();
    this._details = new Map();
    this._open = null;
    this._err = '';
  }

  async firstUpdated() {
    const d = this.renderRoot.querySelector('dialog');
    try { d.showModal(); } catch { d.setAttribute('open', ''); }
    try {
      const banks = (await PracticeTestBuilder.listAvailableBanks({ fresh: true })).filter((b) => !b._unreachable && b.questionCount > 0);
      this._banks = banks;
      if (banks.length === 1) this._pickBank(banks[0].path);
    } catch (e) {
      console.warn('[teach] banks not listed:', e);
      this._banks = [];
    }
  }

  _close() {
    try { this.renderRoot.querySelector('dialog')?.close(); } catch { /* closed */ }
    this.dispatchEvent(new CustomEvent('close'));
  }

  /** A course a homework link cannot name (#/add would refuse its id). */
  _unlinkable(b) {
    const id = b?._remoteSource || CourseSourceManager.deriveBundleId(b?.path || '') || '';
    return !linkableBundleId(id);
  }

  _bankLabel(b) {
    const course = b._remoteTitle || b._remoteSource || 'Course';
    const ch = (b.chapterLabels || []).filter(Boolean).join(', ');
    return ch ? `${course}: ${ch}` : `${course}: ${tx(b.title) || 'Questions'}`;
  }

  async _pickBank(path) {
    const bank = (this._banks || []).find((b) => b.path === path) || null;
    this._bank = bank;
    this._pool = null;
    this._topics = new Set();
    this._diffs = new Set();
    this._shown = PAGE;
    this._open = null;
    if (!bank) return;
    try {
      this._pool = await PracticeTestBuilder.loadQuestionPool([bank]);
    } catch (e) {
      this._err = 'The questions of this course could not be read.';
      this._pool = [];
    }
    this._loadTexts();
  }

  get _filtered() {
    if (!this._pool) return [];
    return PracticeTestBuilder.filterPool(this._pool, { topicIds: [...this._topics], difficultyLevels: [...this._diffs] });
  }

  /** Lazy question text: only the rows on screen. */
  async _loadTexts() {
    const rows = this._filtered.slice(0, this._shown).filter((q) => !this._texts.has(q.key));
    if (!rows.length) return;
    await Promise.all(rows.map(async (q) => {
      try {
        const data = await PracticeTestBuilder.loadQuestionDetail(q.ref, q.bundleId);
        this._details.set(q.key, data);
        this._texts.set(q.key, questionText(data) || '(This question has no text to show here. Use Preview.)');
      } catch {
        this._texts.set(q.key, '(This question could not be loaded.)');
      }
    }));
    this._texts = new Map(this._texts);
  }

  _toggleSet(name, v) {
    const s = new Set(this[name]);
    s.has(v) ? s.delete(v) : s.add(v);
    this[name] = s;
    this._shown = PAGE;
    this._loadTexts();
  }

  _tick(q) {
    const m = new Map(this._ticked);
    m.has(q.key) ? m.delete(q.key) : m.set(q.key, q);
    this._ticked = m;
  }

  async _preview(q) {
    this._open = this._open === q.key ? null : q.key;
    if (!this._open) return;
    await this.updateComplete;
    const host = this.renderRoot.querySelector(`.preview[data-key="${CSS.escape(q.key)}"]`);
    if (!host) return;
    try {
      const data = this._details.get(q.key) || await PracticeTestBuilder.loadQuestionDetail(q.ref, q.bundleId);
      await mountOrphanPreview(data, host, { bundleId: q.bundleId, previewOnly: true });
    } catch (e) {
      host.textContent = 'This question cannot be previewed here.';
    }
  }

  async _add() {
    const picked = [...this._ticked.values()];
    const base = new Map();
    const items = [];
    for (const q of picked) {
      if (!base.has(q.bundleId)) {
        let u = null;
        try { u = await CourseSourceManager.resolveBaseUrl(q.bundleId); } catch { u = null; }
        base.set(q.bundleId, u || appUrl(`content/courses/${q.bundleId}/`));
      }
      items.push({
        kind: 'ref', bundleId: q.bundleId, base: base.get(q.bundleId), courseTitle: this._bank?._remoteTitle || q.bundleId,
        ref: q.ref, w: q.weight || 1, text: this._texts.get(q.key) || '', bankTitle: this._bankLabel(this._bank || {}),
        topicLabel: q.topicLabel || '', difficulty: q.difficulty || '', qtype: q.type || '',
      });
    }
    this.dispatchEvent(new CustomEvent('add', { detail: { items } }));
    this._close();
  }

  _renderBody() {
    if (this._banks === null) return html`<p class="muted-note">Looking for question banks on this phone...</p>`;
    if (!this._banks.length) {
      return html`<div class="empty"><strong>No question banks on this phone yet</strong>
        Add a course that has practice questions, then come back here.
        <div class="actions empty-actions"><a class="link-btn" href="#/discover">Find a course</a></div></div>`;
    }
    const pool = this._pool;
    const topics = pool ? [...new Map(pool.filter((q) => q.topicId).map((q) => [q.topicId, topicName(q.topicLabel || q.topicId)])).entries()] : [];
    const diffs = pool ? DIFFS.filter((d) => pool.some((q) => q.difficulty === d)) : [];
    const list = this._filtered;
    return html`
      <div class="step">
        <label class="field"><span>Course and chapter</span>
          <select @change=${(e) => this._pickBank(e.target.value)} aria-label="Course and chapter">
            ${this._bank ? '' : html`<option value="" selected>Choose one</option>`}
            ${this._banks.map((b) => html`<option value=${b.path} ?selected=${this._bank?.path === b.path}>${this._bankLabel(b)} (${b.questionCount})${this._unlinkable(b) ? ' - cannot be sent' : ''}</option>`)}
          </select>
        </label>
      </div>
      ${this._bank && this._unlinkable(this._bank) ? html`<div class="error-list" role="alert">Students cannot add this course from a homework link, so its questions cannot be sent. Choose another course, or write your own questions.</div>` : !this._bank ? '' : pool === null ? html`<p class="muted-note">Reading the questions...</p>` : html`
        ${topics.length > 1 ? html`<div class="step" role="group" aria-labelledby="tp-l"><span class="lbl" id="tp-l">Topic</span>
          <div class="chips">${topics.map(([id, label]) => html`<button class="chip" aria-pressed=${this._topics.has(id) ? 'true' : 'false'} @click=${() => this._toggleSet('_topics', id)}>${label}</button>`)}</div></div>` : ''}
        ${diffs.length > 1 ? html`<div class="step" role="group" aria-labelledby="df-l"><span class="lbl" id="df-l">Difficulty</span>
          <div class="chips">${diffs.map((d) => html`<button class="chip" aria-pressed=${this._diffs.has(d) ? 'true' : 'false'} @click=${() => this._toggleSet('_diffs', d)}>${d[0].toUpperCase() + d.slice(1)}</button>`)}</div></div>` : ''}
        <p class="muted-note match-count">${list.length} question${list.length === 1 ? '' : 's'}${this._topics.size || this._diffs.size ? ' match' : ''}.</p>
        <ul class="q-list">
          ${list.slice(0, this._shown).map((q) => {
            const key = `${q.bundleId}::${q.ref}`;
            const added = this.have?.has?.(key);
            const on = added || this._ticked.has(q.key);
            const text = this._texts.get(q.key);
            return html`<li class="q">
              <div class="q-line">
                <button class="tick" role="checkbox" aria-checked=${on ? 'true' : 'false'} ?disabled=${added}
                  aria-label=${added ? 'Already in the assignment' : 'Tick this question'} @click=${() => this._tick(q)}>${on ? iconCheck : ''}</button>
                <div class="q-text" ?data-off=${added} @click=${() => { if (!added) this._tick(q); }}>
                  ${text ? text : html`<span class="wait">Loading the question...</span>`}
                  <div class="q-meta">${typeName(q.type)}${q.difficulty ? ` \u00b7 ${q.difficulty}` : ''}${q.topicLabel ? ` \u00b7 ${topicName(q.topicLabel)}` : ''}${added ? html` \u00b7 <span class="added">Added</span>` : ''}</div>
                </div>
                <button class="link-btn" aria-expanded=${this._open === q.key ? 'true' : 'false'} @click=${() => this._preview(q)}>${this._open === q.key ? 'Hide' : 'Preview'}</button>
              </div>
              ${this._open === q.key ? html`<div class="preview" data-key=${q.key}></div>` : ''}
            </li>`;
          })}
        </ul>
        ${list.length > this._shown ? html`<div class="more"><button class="link-btn" @click=${() => { this._shown += PAGE; this._loadTexts(); }}>Show ${Math.min(PAGE, list.length - this._shown)} more</button></div>` : ''}
      `}
      ${this._err ? html`<div class="error-list" role="alert">${this._err}</div>` : ''}
    `;
  }

  render() {
    const n = this._ticked.size;
    return html`<dialog class="modal" aria-labelledby="pick-h" @cancel=${(e) => { e.preventDefault(); this._close(); }}>
      <div class="modal-head">
        <h2 id="pick-h">Pick questions from a course</h2>
        <button class="icon-only" aria-label="Close" @click=${() => this._close()}>${iconClose}</button>
      </div>
      <div class="modal-body">${this._renderBody()}</div>
      <div class="modal-foot">
        <span class="count" role="status">${n ? `${n} ticked` : ''}</span>
        <button class="btn-3d btn-secondary btn-sm" @click=${() => this._close()}>Cancel</button>
        <button class="btn-3d btn-primary btn-sm" data-act="add" ?disabled=${!n} @click=${() => this._add()}>${n ? `Add ${n} question${n === 1 ? '' : 's'}` : 'Add questions'}</button>
      </div>
    </dialog>`;
  }
}

if (!customElements.get('teach-picker')) customElements.define('teach-picker', TeachPicker);
