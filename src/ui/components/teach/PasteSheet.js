import { LitElement, html, css } from 'lit';
import { btn3dStyles } from '../../sharedStyles.js';
import { parentStyles } from '../parent/parentStyles.js';
import { teachStyles } from './teachStyles.js';
import { parsePaste, templateCsv } from '../../../core/assignment/paste.js';
import { aiPrompt } from '../../../core/assignment/prompt.js';
import { copyText } from '../ShareSheet.js';
import { loadEditorForms } from './QuestionForm.js';
import { iconClose, iconDownload, iconCopy, iconCheck } from '../../icons/uiIcons.js';

/**
 * Paste questions (P-141 WP6 screen, spec 5.3, 5.4). The Teach "Paste" source
 * (registered in TeachBuilder.js SOURCES): open(builder) shows a native dialog
 * with three steps: Download the template CSV, Copy the AI prompt, and a paste
 * box. parsePaste() reads a table (CSV / TSV) or KEY: value blocks; good rows
 * go straight into the builder list (builder.addItems), bad rows are listed
 * with their 5.4 message and left out. Pasted text is untrusted: it is shown
 * only through Lit text bindings. Logic lives in core/assignment/paste.js.
 */

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function summaryOf(form, values) {
  const f = form.fields.find((x) => x.widget === 'text' || x.widget === 'blanks');
  let s = f ? String(values[f.key] ?? '') : '';
  if (f && f.widget === 'blanks') s = s.replace(/\{[^{}]*\}/g, '____');
  s = s.replace(/\s+/g, ' ').trim();
  return s.length > 160 ? s.slice(0, 157) + '...' : s;
}

function defaultMarks(form, values) {
  const m = form.marks || {};
  if (m.default === 'points') {
    const pf = form.fields.find((x) => x.widget === 'points');
    const n = pf ? (values[pf.key] || []).filter((p) => (p.accept || []).length).length : 1;
    return Math.max(1, Math.min(n || 1, Number(m.max) || 6));
  }
  return Number(m.default) || 1;
}

export class TeachPasteSheet extends LitElement {
  static properties = {
    forms: { attribute: false },
    onAdd: { attribute: false },
    _text: { state: true },
    _result: { state: true },
    _note: { state: true },
    _promptText: { state: true },
  };

  static styles = [btn3dStyles, parentStyles, teachStyles, css`
    .steps { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-4); }
    .step { display: grid; grid-template-columns: 32px minmax(0, 1fr); gap: var(--space-3); align-items: start; }
    .num { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: var(--primary-light); color: var(--primary-text); font-weight: var(--fw-heavy); font-size: 0.9375rem; }
    .step h3 { margin: 4px 0 4px; font-size: 1rem; }
    .step p { margin: 0 0 var(--space-2); color: var(--text-muted); font-size: 0.9375rem; line-height: 1.45; }
    textarea { min-height: 180px; font-family: var(--font-mono, monospace); font-size: 0.9375rem; }
    .result { margin-top: var(--space-4); display: grid; gap: var(--space-3); }
    .ok-box { padding: var(--space-3) var(--space-4); border-radius: var(--radius-sm); background: var(--success-bg); color: var(--success-text); font-size: 0.9375rem; line-height: 1.45; }
    .ok-box ul, .error-list ul { margin: 6px 0 0; padding-left: 1.2em; }
    .ok-box li { color: var(--text-main); }
    .ok-box strong, .error-list strong { display: block; }
    .note { font-size: 0.875rem; color: var(--text-muted); margin: 6px 0 0; min-height: 1.3em; }
  `];

  constructor() {
    super();
    this.forms = [];
    this.onAdd = null;
    this._text = '';
    this._result = null;
    this._note = '';
    this._promptText = '';
  }

  // The sheet lives on document.body, outside the builder, so a route change
  // (browser Back, a link) would leave it over another view. Close it then,
  // as the builder's own picker closes when the builder unmounts.
  connectedCallback() {
    super.connectedCallback();
    this._onRoute = () => this._close();
    window.addEventListener('hashchange', this._onRoute);
    window.addEventListener('popstate', this._onRoute);
  }

  disconnectedCallback() {
    window.removeEventListener('hashchange', this._onRoute);
    window.removeEventListener('popstate', this._onRoute);
    super.disconnectedCallback();
  }

  firstUpdated() {
    const d = this.renderRoot.querySelector('dialog');
    try { d.showModal(); } catch { d.setAttribute('open', ''); }
  }

  _close() {
    const d = this.renderRoot.querySelector('dialog');
    try { d?.close(); } catch { /* already closed */ }
    this.remove();
  }

  _template() {
    download('coauthor-questions-template.csv', templateCsv(this.forms), 'text/csv;charset=utf-8');
    this._note = 'Template saved. Open it in Excel or Google Sheets, fill one question per row, then copy the rows (with the header) and paste them below.';
  }

  async _copyPrompt() {
    const text = aiPrompt(this.forms);
    const ok = await copyText(text, this.renderRoot);
    this._promptText = ok ? '' : text;
    this._note = !ok
      ? 'Copy did not work here. Select the prompt below by hand and copy it.'
      : 'Prompt copied. Paste it into ChatGPT or Gemini, add your questions at the end, then paste the answer below.';
  }

  _read() {
    const classes = this.forms.map((f) => f.Cls).filter(Boolean);
    const out = parsePaste(this._text, this.forms, { classes });
    const items = out.rows.map((r) => {
      const entry = this.forms.find((f) => f.pluginType === r.pluginType && f.form.id === r.form);
      const form = entry ? entry.form : { fields: [] };
      return {
        kind: 'inline', t: r.pluginType, f: r.form, v: r.values,
        w: r.marks || defaultMarks(form, r.values),
        text: summaryOf(form, r.values), sourceLabel: `${form.label?.en || 'Question'}, pasted`,
        _n: r.n,
      };
    });
    const added = items.length && typeof this.onAdd === 'function' ? this.onAdd(items.map(({ _n, ...it }) => it)) : 0;
    this._result = { items, added: Number(added) || 0, errors: out.errors };
  }

  _renderResult() {
    const r = this._result;
    if (!r) return '';
    const skipped = r.items.length - r.added;
    return html`<div class="result" aria-live="polite">
      ${r.items.length ? html`<div class="ok-box" data-res="ok">
        <strong>Added ${r.added} question${r.added === 1 ? '' : 's'} to the list.${skipped > 0 ? ` ${skipped} did not fit (an assignment holds at most 30).` : ''}</strong>
        <ul>${r.items.map((it) => html`<li>Row ${it._n}: ${it.text || it.sourceLabel}</li>`)}</ul>
      </div>` : ''}
      ${r.errors.length ? html`<div class="error-list" role="alert" data-res="bad">
        <strong>${r.items.length ? 'These rows were left out:' : 'Nothing was added:'}</strong>
        <ul>${r.errors.map((m) => html`<li>${m}</li>`)}</ul>
      </div>` : ''}
    </div>`;
  }

  render() {
    const types = this.forms.map((f) => f.form.id).join(', ');
    return html`<dialog class="modal" aria-labelledby="ps-h" @cancel=${(e) => { e.preventDefault(); this._close(); }}>
      <div class="modal-head">
        <h2 id="ps-h">Paste questions</h2>
        <button class="icon-only" data-act="close" aria-label="Close" @click=${() => this._close()}>${iconClose}</button>
      </div>
      <div class="modal-body">
        <ol class="steps">
          <li class="step"><span class="num" aria-hidden="true">1</span><div>
            <h3>From a spreadsheet</h3>
            <p>Download the template: one example row for each kind of question (${types}).</p>
            <button class="link-btn" data-act="template" @click=${() => this._template()}>${iconDownload}<span>Download template CSV</span></button>
          </div></li>
          <li class="step"><span class="num" aria-hidden="true">2</span><div>
            <h3>Or from an AI chat</h3>
            <p>Copy this prompt into ChatGPT or Gemini with your questions. The app never sends anything to an AI.</p>
            <button class="link-btn" data-act="prompt" @click=${() => this._copyPrompt()}>${iconCopy}<span>Copy AI prompt</span></button>
            ${this._promptText ? html`<textarea readonly aria-label="AI prompt" data-f="prompt" .value=${this._promptText}></textarea>` : ''}
          </div></li>
          <li class="step"><span class="num" aria-hidden="true">3</span><div>
            <h3>Paste here</h3>
            <p>Spreadsheet rows (with the header row) or the AI's answer. At most 30 questions.</p>
            <textarea data-f="paste" aria-label="Pasted questions" .value=${this._text} @input=${(e) => { this._text = e.target.value; }} placeholder="type, question, choice_1 ...  or  TYPE: mcq"></textarea>
          </div></li>
        </ol>
        <p class="note" aria-live="polite">${this._note}</p>
        ${this._renderResult()}
      </div>
      <div class="modal-foot">
        <button class="btn-3d btn-secondary btn-sm" type="button" data-act="done" @click=${() => this._close()}>${this._result?.added ? 'Done' : 'Cancel'}</button>
        <button class="btn-3d btn-primary btn-sm" type="button" data-act="read" ?disabled=${!this._text.trim()} @click=${() => this._read()}>${iconCheck}<span>Add these questions</span></button>
      </div>
    </dialog>`;
  }
}
if (!customElements.get('teach-paste-sheet')) customElements.define('teach-paste-sheet', TeachPasteSheet);

/** Source entry point (TeachBuilder SOURCES 'paste'). */
export async function open(builder) {
  const forms = await loadEditorForms();
  if (!forms.length) throw new Error('no editor forms');
  const el = document.createElement('teach-paste-sheet');
  el.forms = forms;
  el.onAdd = (items) => builder.addItems(items);
  document.body.appendChild(el);
  return el;
}
