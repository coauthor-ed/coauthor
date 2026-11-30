import { LitElement, html, css } from 'lit';
import { btn3dStyles } from '../../sharedStyles.js';
import { parentStyles } from '../parent/parentStyles.js';
import { teachStyles } from './teachStyles.js';
import { ProgressStore } from '../../../core/ProgressStore.js';
import { itemsToWire, sendLinks, teachLinkBase, duplicateRow, newSeed, topicName, partStarts } from '../../../core/assignment/teach.js';
import { newAssignmentId, MAX_QUESTIONS } from '../../../core/assignment/format.js';
import { engineUrl } from '../../../core/shareLinks.js';
import { iconPlus, iconCopy, iconSend, iconChart, iconTrash, iconChevronDown, iconLock, iconNib } from '../../icons/uiIcons.js';
import { typeName } from './TeachPicker.js';
import './TeachSend.js';

/**
 * <teach-builder>: one assignment (spec 5.1, 5.5, A12, A14). Title and From,
 * the ordered question list (drag on a desktop, up/down buttons for touch
 * and keyboard, remove), Pick from banks (<teach-picker>), Try it
 * (<teach-preview>), Save draft and Send (<teach-send>). A SENT assignment
 * opens read-only (D13): students may hold its link, so it never changes;
 * "Duplicate to change it" makes a new draft.
 *
 * Extension points (workers 06/07):
 *   SOURCES.push({ id, label, sub, load })  adds a button under the list;
 *     load() resolves to a module with open(builder); it calls
 *     builder.addItems(items) with items shaped as in core/assignment/teach.js.
 *   builder.addItems(items) -> number added (refs already in the list skipped,
 *     cut at MAX_QUESTIONS).
 */
export const SOURCES = [];

// Worker 06 (WP5): write your own question. Edit of an own question goes
// through the same module (edit(builder, index, item) -> replaceItem).
SOURCES.push({ id: 'write', label: 'Write a question', sub: 'Multiple choice, true or false, number, blanks or long answer', load: () => import('./QuestionForm.js') });

const refKey = (it) => (it.kind === 'ref' ? `${it.bundleId}::${it.ref}` : null);
const fmtDate = (ms) => {
  try { return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; }
};

export class TeachBuilder extends LitElement {
  static properties = {
    assignmentId: { type: String },
    _row: { state: true },
    _items: { state: true },
    _title: { state: true },
    _by: { state: true },
    _missing: { state: true },
    _modal: { state: true },
    _errors: { state: true },
    _status: { state: true },
    _busy: { state: true },
    _dragFrom: { state: true },
  };

  static styles = [btn3dStyles, parentStyles, teachStyles, css`
    .back { margin-bottom: var(--space-4); }
    .meta-fields { display: grid; grid-template-columns: 2fr 1fr; gap: var(--space-4); }
    @media (max-width: 600px) { .meta-fields { grid-template-columns: 1fr; } }
    .sent-note { display: flex; gap: var(--space-3); align-items: flex-start; margin-bottom: var(--space-5); padding: var(--space-4); border-radius: var(--radius-md); background: var(--info-bg); color: var(--info-text); font-size: 0.9375rem; line-height: 1.5; }
    .sent-note svg { flex: none; width: 20px; height: 20px; margin-top: 2px; }
    .sent-title { font-family: var(--font-heading); font-size: 1.3rem; margin: 0; }
    .sent-by { margin: 4px 0 0; color: var(--text-muted); font-size: 0.9375rem; }
    .list-head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-3); margin: var(--space-6) 0 var(--space-3); }
    .list-head .muted { font-size: 0.875rem; }
    .q { display: flex; gap: var(--space-3); align-items: flex-start; }
    .q.drag-over { background: var(--primary-light); }
    .q[draggable='true'] { cursor: grab; }
    .num { flex: none; width: 32px; height: 32px; margin-top: 6px; display: inline-grid; place-items: center; border-radius: var(--radius-pill); background: var(--bg-panel); color: var(--text-soft); font-weight: var(--fw-heavy); font-size: 0.875rem; }
    .q-main { flex: 1; min-width: 0; padding-top: 4px; }
    .q-text { font-size: 0.9375rem; line-height: 1.45; overflow-wrap: anywhere; }
    .q-ctl { flex: none; display: flex; gap: 2px; }
    .icon-only.up svg { transform: rotate(180deg); }
    .icon-only[disabled] { opacity: 0.35; cursor: default; }
    .icon-only.rm:hover { color: var(--error-text); }
    .add-bar { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-3); }
    .add-bar .src { display: inline-flex; flex-direction: column; align-items: flex-start; height: auto; padding: 8px var(--space-3); white-space: normal; text-align: left; min-width: 0; max-width: 100%; }
    .add-bar .src small { font-weight: normal; color: var(--text-muted); font-size: 0.875rem; white-space: normal; min-width: 0; overflow-wrap: anywhere; }
    .foot { margin-top: var(--space-6); padding-top: var(--space-4); border-top: 1px solid var(--border-color); }
    @media (max-width: 600px) {
      .row { padding: var(--space-3); gap: var(--space-2); }
      .q { flex-wrap: wrap; }
      .q-main { flex-basis: calc(100% - 48px); }
      .q-ctl { width: 100%; justify-content: flex-end; }
      .foot .btn-3d { flex: 1 1 auto; justify-content: center; }
    }
  `];

  constructor() {
    super();
    this.assignmentId = '';
    this._row = null;
    this._items = [];
    this._title = '';
    this._by = '';
    this._missing = false;
    this._modal = null;
    this._errors = [];
    this._status = '';
    this._busy = false;
    this._dragFrom = -1;
    this._loadedFor = null;
  }

  willUpdate(changed) {
    if (changed.has('assignmentId') && this._loadedFor !== (this.assignmentId || '')) this._load();
  }

  async _load() {
    const id = this.assignmentId || '';
    this._loadedFor = id;
    this._errors = [];
    this._status = '';
    this._modal = null;
    let by = '';
    try { by = (await ProgressStore.get('meta', 'teach_by'))?.value || ''; } catch { by = ''; }
    if (!id) {
      this._row = { assignmentId: newAssignmentId(), status: 'draft', wire: { seed: newSeed() }, isNew: true };
      this._items = [];
      this._title = '';
      this._by = by;
      this._missing = false;
      return;
    }
    const row = await ProgressStore.getTeacherAssignment(id);
    if (this._loadedFor !== id) return;
    if (!row) { this._missing = true; this._row = null; return; }
    this._missing = false;
    this._row = row;
    this._items = Array.isArray(row.items) ? row.items.map((it) => ({ ...it })) : [];
    this._title = row.title || row.wire?.ti || '';
    this._by = row.wire?.by ?? by;
  }

  /** The saved row's fields, without the in-memory isNew flag. */
  _base() {
    if (this._row.isNew) return {};
    const { isNew, ...rest } = this._row;
    return rest;
  }

  get _sent() { return this._row?.status === 'sent'; }

  /** Public (workers 06/07): add items to the end of the list. */
  addItems(items) {
    if (this._sent) return 0;
    const have = new Set(this._items.map(refKey).filter(Boolean));
    const next = [...this._items];
    let added = 0;
    for (const it of Array.isArray(items) ? items : []) {
      if (next.length >= MAX_QUESTIONS) { this._status = `An assignment holds at most ${MAX_QUESTIONS} questions.`; break; }
      const k = refKey(it);
      if (k && have.has(k)) continue;
      if (k) have.add(k);
      next.push({ ...it });
      added += 1;
    }
    this._items = next;
    if (added) this._status = `${added} question${added === 1 ? '' : 's'} added. Save the draft to keep them.`;
    this._errors = [];
    return added;
  }

  /** Public (worker 06): put item at list position i, or remove it when item is null. */
  replaceItem(i, item) {
    if (this._sent || i < 0 || i >= this._items.length) return false;
    const next = [...this._items];
    if (item) next[i] = { ...item }; else next.splice(i, 1);
    this._items = next;
    this._status = item ? 'Question changed. Save the draft to keep it.' : 'Question deleted.';
    this._errors = [];
    return true;
  }

  async _editInline(i) {
    try {
      const mod = await import('./QuestionForm.js');
      await mod.edit(this, i, this._items[i]);
    } catch (e) {
      console.warn('[teach] edit failed:', e);
      this._errors = ['This question could not open.'];
    }
  }

  _move(from, to) {
    if (to < 0 || to >= this._items.length || from === to) return;
    const next = [...this._items];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it);
    this._items = next;
  }

  _remove(i) {
    this._items = this._items.filter((_, j) => j !== i);
  }

  _onDrop(e, i) {
    e.preventDefault();
    const from = this._dragFrom;
    this._dragFrom = -1;
    this.renderRoot.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
    if (from >= 0) this._move(from, i);
  }

  _wire() {
    return itemsToWire(this._items, { id: this._row.assignmentId, seed: this._row.wire?.seed, title: this._title, by: this._by, date: undefined });
  }

  async _keepBy() {
    try { await ProgressStore.put('meta', { key: 'teach_by', value: String(this._by || '').trim() }); } catch { /* not vital */ }
  }

  async _save() {
    if (this._busy) return;
    this._busy = true;
    this._errors = [];
    try {
      const { wire } = this._wire();
      const row = await ProgressStore.putTeacherAssignment({
        ...this._base(),
        assignmentId: this._row.assignmentId, title: wire.ti || 'Untitled assignment', status: 'draft',
        wire, items: this._items, link: null, parts: null,
      });
      await this._keepBy();
      this._row = row;
      this._status = 'Draft saved.';
      if (this.assignmentId !== row.assignmentId) {
        this._loadedFor = row.assignmentId;
        window.location.replace(`#/teach/edit/${encodeURIComponent(row.assignmentId)}`);
      }
    } catch (e) {
      console.warn('[teach] save failed:', e);
      this._errors = ['The draft could not be saved on this phone.'];
    } finally {
      this._busy = false;
    }
  }

  async _send() {
    if (this._busy) return;
    const checked = this._wire();
    if (!checked.ok) { this._errors = checked.errors.map((e) => (typeof e === 'string' ? e : e.msg || String(e))); return; }
    this._busy = true;
    this._errors = [];
    try {
      const out = await sendLinks(checked.wire, { base: teachLinkBase(engineUrl()) });
      if (!out.ok) { this._errors = [out.error || 'The link could not be made.']; return; }
      const parts = out.parts.map(({ id, n, of, title, link }) => ({ id, n, of, title, link }));
      const row = await ProgressStore.putTeacherAssignment({
        ...this._base(),
        assignmentId: this._row.assignmentId, title: checked.wire.ti, status: 'sent', sentAt: Date.now(),
        wire: checked.wire, items: this._items, link: parts[0].link, parts,
      });
      await this._keepBy();
      this._row = row;
      this._status = '';
      this._modal = 'send';
      if (this.assignmentId !== row.assignmentId) {
        this._loadedFor = row.assignmentId;
        window.location.replace(`#/teach/edit/${encodeURIComponent(row.assignmentId)}`);
      }
    } catch (e) {
      console.warn('[teach] send failed:', e);
      this._errors = ['The link could not be made on this phone.'];
    } finally {
      this._busy = false;
    }
  }

  async _duplicate() {
    const copy = duplicateRow(this._row);
    await ProgressStore.putTeacherAssignment(copy);
    window.location.hash = `#/teach/edit/${encodeURIComponent(copy.assignmentId)}`;
  }

  async _openPicker() {
    await import('./TeachPicker.js');
    this._modal = 'pick';
  }

  async _openPreview() {
    await import('./TeachPreview.js');
    // Fix the seed now if the draft has none yet, so save and send use the
    // seed the preview showed; and find where each part starts, since the
    // student's index restarts at 0 in part 2+.
    const { wire } = this._wire();
    if (!Number.isInteger(this._row.wire?.seed)) this._row = { ...this._row, wire: { ...(this._row.wire || {}), seed: wire.seed } };
    this._previewStarts = await partStarts(wire);
    this._modal = 'preview';
  }

  async _openSource(src) {
    try {
      const mod = await src.load();
      await mod?.open?.(this);
    } catch (e) {
      console.warn(`[teach] source ${src.id} failed:`, e);
      this._errors = ['This option could not open.'];
    }
  }

  _itemMeta(it) {
    if (it.kind === 'inline') return it.sourceLabel || typeName(it.t) || 'Your question';
    return [typeName(it.qtype), it.difficulty, topicName(it.topicLabel) || it.bankTitle].filter(Boolean).join(' \u00b7 ');
  }

  _renderList() {
    const items = this._items;
    const ro = this._sent;
    if (!items.length) {
      return html`<div class="empty"><strong>No questions yet</strong>
        Pick questions from a course on this phone, or write your own. You can change their order before you send.</div>`;
    }
    return html`<div class="card flush"><ol class="rows" aria-label="Questions in order">
      ${items.map((it, i) => html`<li class="row q" data-i=${i}
          draggable=${ro ? 'false' : 'true'}
          @dragstart=${(e) => { this._dragFrom = i; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(i)); } catch { /* old browser */ } }}
          @dragover=${(e) => { if (!ro && this._dragFrom >= 0) { e.preventDefault(); e.currentTarget.classList.add('drag-over'); } }}
          @dragleave=${(e) => e.currentTarget.classList.remove('drag-over')}
          @drop=${(e) => this._onDrop(e, i)}
          @dragend=${() => { this._dragFrom = -1; }}>
        <span class="num" aria-hidden="true">${i + 1}</span>
        <div class="q-main">
          <div class="q-text">${it.text || '(Use Try it to see this question.)'}</div>
          <div class="row-meta">${this._itemMeta(it)}</div>
        </div>
        ${ro ? '' : html`<div class="q-ctl">
          ${it.kind === 'inline' ? html`<button class="icon-only" data-act="edit" aria-label="Edit question ${i + 1}" @click=${() => this._editInline(i)}>${iconNib}</button>` : ''}
          <button class="icon-only up" data-act="up" aria-label="Move question ${i + 1} up" ?disabled=${i === 0} @click=${() => this._move(i, i - 1)}>${iconChevronDown}</button>
          <button class="icon-only" data-act="down" aria-label="Move question ${i + 1} down" ?disabled=${i === items.length - 1} @click=${() => this._move(i, i + 1)}>${iconChevronDown}</button>
          <button class="icon-only rm" data-act="remove" aria-label="Remove question ${i + 1}" @click=${() => this._remove(i)}>${iconTrash}</button>
        </div>`}
      </li>`)}
    </ol></div>`;
  }

  _renderModal() {
    const m = this._modal;
    const close = () => { this._modal = null; };
    if (m === 'pick') {
      const have = new Set(this._items.map(refKey).filter(Boolean));
      return html`<teach-picker .have=${have} @add=${(e) => this.addItems(e.detail.items)} @close=${close}></teach-picker>`;
    }
    if (m === 'preview') return html`<teach-preview .items=${this._items} .assignmentId=${this._row.assignmentId} .seed=${this._row.wire?.seed} .starts=${this._previewStarts || [0]} @close=${close}></teach-preview>`;
    if (m === 'send') return html`<teach-send .parts=${this._row.parts || []} .by=${this._row.wire?.by || ''} @close=${close}></teach-send>`;
    return '';
  }

  render() {
    const back = html`<div class="back"><a class="link-btn" href="#/teach">All assignments</a></div>`;
    if (this._missing) {
      return html`${back}<div class="empty"><strong>Assignment not found</strong>This assignment is not saved on this phone.</div>`;
    }
    if (!this._row) return html`${back}<p class="muted-note">Opening...</p>`;
    const ro = this._sent;
    const n = this._items.length;
    return html`
      ${back}
      ${ro ? html`
        <h2 class="sent-title">${this._title}</h2>
        ${this._by ? html`<p class="sent-by">From ${this._by}</p>` : ''}
        <div class="sent-note" style="margin-top: var(--space-4)">${iconLock}<span>Sent on ${fmtDate(this._row.sentAt || this._row.updatedAt)}. Students may already have this link, so it stays as it was sent. To change it, duplicate it and send the copy.</span></div>
      ` : html`
        <h2>${this._row.isNew ? 'New assignment' : 'Edit assignment'}</h2>
        <div class="meta-fields" style="margin-top: var(--space-4)">
          <label class="field"><span>Title</span>
            <input type="text" name="title" maxlength="80" placeholder="Chapter 3 homework" .value=${this._title} @input=${(e) => { this._title = e.target.value; }}></label>
          <label class="field"><span>From <span class="field-note">(shown to students)</span></span>
            <input type="text" name="by" maxlength="40" placeholder="Mrs Rao" .value=${this._by} @input=${(e) => { this._by = e.target.value; }}></label>
        </div>
      `}
      <div class="list-head">
        <h3>Questions</h3>
        <span class="muted" role="status">${n} of at most ${MAX_QUESTIONS}${ro || n < 2 ? '' : '. Drag, or use the arrows, to change the order.'}</span>
      </div>
      ${this._renderList()}
      ${ro ? '' : html`<div class="add-bar" data-slot="sources">
        <button class="btn-3d btn-secondary btn-sm" data-act="pick" @click=${() => this._openPicker()}>${iconPlus}<span>Pick from a course</span></button>
        ${SOURCES.map((s) => html`<button class="link-btn src" data-act="source-${s.id}" @click=${() => this._openSource(s)}><span>${s.label}</span>${s.sub ? html`<small>${s.sub}</small>` : ''}</button>`)}
      </div>`}
      ${this._errors.length ? html`<div class="error-list" role="alert"><ul>${this._errors.map((e) => html`<li>${e}</li>`)}</ul></div>` : ''}
      <p class="status-line" role="status" aria-live="polite">${this._status}</p>
      <div class="actions foot">
        ${n ? html`<button class="btn-3d btn-secondary btn-sm" data-act="try" @click=${() => this._openPreview()}>Try it as a student</button>` : ''}
        <span class="grow"></span>
        ${ro ? html`
          <a class="btn-3d btn-secondary btn-sm" data-act="results" href="#/teach/results/${encodeURIComponent(this._row.assignmentId)}">${iconChart}<span>Results</span></a>
          <button class="btn-3d btn-secondary btn-sm" data-act="duplicate" @click=${() => this._duplicate()}>${iconCopy}<span>Duplicate to change it</span></button>
          <button class="btn-3d btn-primary btn-sm" data-act="resend" @click=${() => { this._modal = 'send'; }}>${iconSend}<span>Resend</span></button>
        ` : html`
          <button class="btn-3d btn-secondary btn-sm" data-act="save" ?disabled=${this._busy} @click=${() => this._save()}>Save draft</button>
          <button class="btn-3d btn-primary btn-sm" data-act="send" ?disabled=${this._busy || !n} @click=${() => this._send()}>${iconSend}<span>Send</span></button>
        `}
      </div>
      ${this._renderModal()}
    `;
  }
}

if (!customElements.get('teach-builder')) customElements.define('teach-builder', TeachBuilder);

// Paste questions (P-141 WP6 screen, worker 07): spreadsheet rows or an AI chat answer.
SOURCES.push({ id: 'paste', label: 'Paste questions', sub: 'From a spreadsheet or an AI chat', load: () => import('./PasteSheet.js') });
