import { LitElement, html, css } from 'lit';
import { btn3dStyles } from '../../sharedStyles.js';
import { parentStyles } from '../parent/parentStyles.js';
import { teachStyles } from './teachStyles.js';
import { ProgressStore } from '../../../core/ProgressStore.js';
import { duplicateRow, sendLinks, teachLinkBase } from '../../../core/assignment/teach.js';
import { engineUrl } from '../../../core/shareLinks.js';
import { iconPlus, iconCopy, iconSend, iconChart, iconChevronRight } from '../../icons/uiIcons.js';
import './TeachSend.js';

/**
 * <teach-home>: the saved assignments of this device's teacher (spec 5.1).
 * View by default: one row each (title, status, question count, date); Open,
 * Duplicate (new id + seed, a draft), and for a sent one Resend (the saved
 * parts, no re-encode, so the link is the same) and Results (#/teach/results/<id>,
 * the class view slot of worker 07).
 */
const fmtDate = (ms) => {
  try { return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; }
};

export class TeachHome extends LitElement {
  static properties = {
    _rows: { state: true },
    _send: { state: true },
    _err: { state: true },
  };

  static styles = [btn3dStyles, parentStyles, teachStyles, css`
    .row { flex-wrap: wrap; }
    .row-main { flex: 1 1 240px; }
    .row-title a { color: inherit; text-decoration: none; display: inline-flex; align-items: center; min-height: 44px; }
    .row-title a:hover { text-decoration: underline; }
    .row-meta { display: flex; flex-wrap: wrap; gap: 4px var(--space-2); align-items: center; }
    .row-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    @media (max-width: 600px) {
      .row-actions { width: 100%; }
      .row-actions .link-btn { flex: 1 1 auto; justify-content: center; }
    }
  `];

  constructor() {
    super();
    this._rows = null;
    this._send = null;
    this._err = '';
  }

  connectedCallback() {
    super.connectedCallback();
    this._load();
  }

  async _load() {
    try { this._rows = await ProgressStore.listTeacherAssignments(); } catch (e) {
      console.warn('[teach] list failed:', e);
      this._rows = [];
      this._err = 'Your saved assignments could not be read.';
    }
  }

  async _duplicate(row) {
    const copy = duplicateRow(row);
    await ProgressStore.putTeacherAssignment(copy);
    window.location.hash = `#/teach/edit/${encodeURIComponent(copy.assignmentId)}`;
  }

  async _resend(row) {
    let parts = Array.isArray(row.parts) && row.parts.length ? row.parts : null;
    if (!parts) {
      const out = await sendLinks(row.wire, { base: teachLinkBase(engineUrl()) });
      if (!out.ok) { this._err = out.error || 'The link could not be made.'; return; }
      parts = out.parts.map(({ id, n, of, title, link }) => ({ id, n, of, title, link }));
    }
    this._send = { parts, by: row.wire?.by || '' };
  }

  _count(row) {
    const n = Array.isArray(row.items) ? row.items.length : (row.wire?.q?.length || 0);
    return `${n} question${n === 1 ? '' : 's'}`;
  }

  _row(row) {
    const sent = row.status === 'sent';
    const id = encodeURIComponent(row.assignmentId);
    const parts = Array.isArray(row.parts) ? row.parts.length : 0;
    return html`<li class="row" data-id=${row.assignmentId}>
      <div class="row-main">
        <div class="row-title"><a href="#/teach/edit/${id}">${row.title || row.wire?.ti || 'Untitled assignment'}</a></div>
        <div class="row-meta">
          <span class="chip ${sent ? 'sent' : 'draft'}">${sent ? 'Sent' : 'Draft'}</span>
          <span>${this._count(row)}${parts > 1 ? ` in ${parts} parts` : ''}</span>
          <span>${sent ? `Sent ${fmtDate(row.sentAt || row.updatedAt)}` : `Saved ${fmtDate(row.updatedAt)}`}</span>
        </div>
      </div>
      <div class="row-actions">
        <a class="link-btn" data-act="open" href="#/teach/edit/${id}">${iconChevronRight}<span>Open</span></a>
        <button class="link-btn" data-act="duplicate" @click=${() => this._duplicate(row)}>${iconCopy}<span>Duplicate</span></button>
        ${sent ? html`
          <button class="link-btn" data-act="resend" @click=${() => this._resend(row)}>${iconSend}<span>Resend</span></button>
          <a class="link-btn" data-act="results" href="#/teach/results/${id}">${iconChart}<span>Results</span></a>` : ''}
      </div>
    </li>`;
  }

  render() {
    const rows = this._rows;
    return html`
      <section class="section">
        <div class="section-head">
          <div>
            <h2>Your assignments</h2>
            <p class="lede">Pick questions from the courses on this phone, then send the link to your class group. Students do the work on their own phones and send back a result slip.</p>
          </div>
          <a class="btn-3d btn-primary btn-sm" data-act="new" href="#/teach/new">${iconPlus}<span>New assignment</span></a>
        </div>
        ${this._err ? html`<div class="error-list" role="alert">${this._err}</div>` : ''}
        ${rows === null ? html`<p class="muted-note">Reading your assignments...</p>`
          : !rows.length ? html`<div class="empty"><strong>No assignments yet</strong>
              Make your first one: choose a course and chapter, tick the questions, and send.</div>`
          : html`<div class="card flush"><ul class="rows">${rows.map((r) => this._row(r))}</ul></div>`}
      </section>
      ${this._send ? html`<teach-send .parts=${this._send.parts} .by=${this._send.by} @close=${() => { this._send = null; }}></teach-send>` : ''}
    `;
  }
}

if (!customElements.get('teach-home')) customElements.define('teach-home', TeachHome);
