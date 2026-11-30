import { LitElement, html, css } from 'lit';
import { btn3dStyles } from '../../sharedStyles.js';
import { parentStyles } from '../parent/parentStyles.js';
import { teachStyles } from './teachStyles.js';
import { build, editorForms } from '../../../core/assignment/build.js';
import { mountOrphanPreview } from '../../../core/preview/mountOrphanPreview.js';
import { scoreTeacherAnswer, teacherAnswerText } from '../../../core/assignment/teacherResponse.js';
import { iconClose, iconArrowLeft, iconTrash, iconPlus } from '../../icons/uiIcons.js';
import './widgets/TeachText.js';
import './widgets/TeachNumber.js';
import './widgets/TeachChoices.js';
import './widgets/TeachAnswers.js';
import './widgets/TeachBlanks.js';
import './widgets/TeachPoints.js';

/**
 * Write your own question (P-141 WP5, spec 4.1-4.4, 5.2, 5.4, 5.5).
 *
 * The Teach "Write a question" source (registered in TeachBuilder.js SOURCES):
 *   open(builder)                 type chooser, then the form; Save -> builder.addItems([item])
 *   edit(builder, index, item)    the same form filled from an own question;
 *                                 Save -> builder.replaceItem(index, item), Delete -> replaceItem(index, null)
 *
 * <teach-question-form> is a native dialog in its own shadow root (view by
 * default, edit via modal: ui-ux-design-system 4). One button per form of
 * editorForms(); the form is drawn from form.fields (one widget each, see
 * widgets/), the greyed example from form.example, the marks stepper from
 * form.marks. build() is the only gate: its errors are shown at the field.
 * "Try it as a student" builds the plugin JSON, mounts it with
 * mountOrphanPreview (previewOnly, mountPlugin underneath) and shows the
 * static score() of the teacher's own answer. Nothing is written anywhere.
 *
 * The item carries editor values only (spec A3): { kind: 'inline', t, f, v, w, text, sourceLabel }.
 */

let formsPromise = null;

/**
 * [{ pluginType, form, Cls }] for every registry type flagged "editor": true
 * (QuestionRegistry.editorTypes(), registry order); loads the plugins once.
 * A type without the flag is never offered (spec 4.3).
 */
export function loadEditorForms() {
  if (!formsPromise) {
    formsPromise = (async () => {
      const [{ QuestionRegistry }, { resolveTagName }] = await Promise.all([
        import('../../../registry/QuestionRegistry.js'),
        import('../../../core/resolveTagName.js'),
      ]);
      await QuestionRegistry.init();
      const classes = [];
      for (const t of QuestionRegistry.editorTypes()) {
        try {
          await QuestionRegistry.loadPlugin(t);
          const C = customElements.get(resolveTagName(t));
          if (C) classes.push(C);
        } catch (e) { console.warn(`[teach] editor type ${t} did not load:`, e); }
      }
      return editorForms(classes).map((x) => ({ ...x, Cls: classes.find((C) => C.schema && C.schema.$id === x.pluginType) }));
    })();
    formsPromise.catch(() => { formsPromise = null; });
  }
  return formsPromise;
}

const str = (x) => (x === undefined || x === null ? '' : String(x));
const clone = (o) => JSON.parse(JSON.stringify(o ?? null));

/** Trim the editor values for the wire (A3: values, never plugin JSON). */
function compactValues(form, values) {
  const out = {};
  for (const f of form.fields) {
    const v = values[f.key];
    if (v === undefined || v === null) continue;
    if (f.widget === 'text' || f.widget === 'blanks') { const s = str(v).trim(); if (s) out[f.key] = s; continue; }
    if (f.widget === 'number') {
      const num = (x) => { const s = str(x).trim(); return s !== '' && Number.isFinite(Number(s)) ? Number(s) : s; };
      const o = { value: num(v.value) };
      if (str(v.unit).trim()) o.unit = str(v.unit).trim();
      if (str(v.tolerance).trim() !== '') o.tolerance = num(v.tolerance);
      out[f.key] = o;
      continue;
    }
    if (f.widget === 'choices') {
      const list = (v.list || []).map((t) => str(t).trim());
      const keep = [];
      let correct = null;
      list.forEach((t, i) => { if (t || i === v.correct) { if (i === v.correct) correct = keep.length; keep.push(t); } });
      out[f.key] = correct === null ? { list: keep } : { list: keep, correct };
      continue;
    }
    if (f.widget === 'answers') { out[f.key] = (v || []).map((t) => str(t).trim()).filter(Boolean); continue; }
    if (f.widget === 'points') {
      out[f.key] = (v || []).map((p) => ({ text: str(p.text).trim(), accept: (p.accept || []).map((a) => str(a).trim()).filter(Boolean) }))
        .filter((p) => p.text || p.accept.length);
      continue;
    }
    out[f.key] = clone(v);
  }
  return out;
}

/** One line for the builder's list row (plain text; Lit binds it as text). */
function summaryText(form, values) {
  const first = form.fields.find((f) => f.widget === 'text' || f.widget === 'blanks');
  let s = first ? str(values[first.key]) : '';
  if (first && first.widget === 'blanks') s = s.replace(/\{[^{}]*\}/g, '____');
  s = s.replace(/\s+/g, ' ').trim();
  return s.length > 160 ? s.slice(0, 157) + '...' : s;
}

function emptyValues(form) {
  const v = {};
  for (const f of form.fields) {
    if (f.widget === 'choices' && f.locked && Array.isArray(f.preset)) v[f.key] = { list: f.preset.map(String), correct: null };
  }
  return v;
}

export class TeachQuestionForm extends LitElement {
  static properties = {
    forms: { attribute: false },
    item: { attribute: false },
    onSave: { attribute: false },
    onDelete: { attribute: false },
    _entry: { state: true },
    _values: { state: true },
    _errors: { state: true },
    _general: { state: true },
    _marks: { state: true },
    _preview: { state: true },
    _confirm: { state: true },
  };

  static styles = [btn3dStyles, parentStyles, teachStyles, css`
    dialog.modal { width: min(760px, calc(100vw - 32px)); }
    .types { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: var(--space-3); margin: 0; padding: 0; list-style: none; }
    .type {
      width: 100%; min-height: 88px; display: grid; gap: 4px; align-content: start; text-align: left;
      padding: var(--space-3) var(--space-4); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
      background: var(--bg-base); color: var(--text-main); font: inherit; cursor: pointer;
    }
    .type:hover { border-color: var(--primary-color); background: var(--bg-panel); }
    .type strong { font-size: 1rem; }
    .type span { font-size: 0.875rem; color: var(--text-muted); line-height: 1.4; }
    .lede { margin: 0 0 var(--space-4); color: var(--text-muted); line-height: 1.5; }
    .fields { display: grid; gap: var(--space-5); }
    .ex-bar { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; justify-content: space-between; margin-bottom: var(--space-4); padding: var(--space-3) var(--space-4); border-radius: var(--radius-sm); background: var(--bg-panel); font-size: 0.875rem; color: var(--text-muted); }
    .marks { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
    .marks .w-label { font-weight: var(--fw-strong); font-size: 0.9375rem; margin-right: var(--space-2); }
    .step { width: 44px; height: 44px; display: inline-grid; place-items: center; padding: 0; border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-sm); background: var(--bg-base); color: var(--text-main); font: inherit; font-size: 1.25rem; font-weight: var(--fw-heavy); cursor: pointer; }
    .step[disabled] { opacity: 0.45; cursor: default; }
    .step svg { width: 18px; height: 18px; }
    .marks output { min-width: 3.5em; text-align: center; font-weight: var(--fw-heavy); font-size: 1rem; }
    .marks .sub { font-size: 0.875rem; color: var(--text-muted); }
    .stage { min-height: 200px; padding: var(--space-4); border-radius: var(--radius-md); background: var(--bg-base); border: var(--rule-w) solid var(--border-color); }
    .verdict { margin: 0 0 var(--space-3); padding: var(--space-3) var(--space-4); border-radius: var(--radius-sm); font-size: 0.9375rem; line-height: 1.5; }
    .verdict.full { background: var(--success-bg); color: var(--success-text); }
    .verdict.part { background: var(--warn-bg); color: var(--warn-text); }
    .confirm { flex: 1 1 100%; display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; justify-content: flex-end; }
    .confirm span { margin-right: auto; font-size: 0.9375rem; }
    .del { color: var(--error-text); }
    .modal-head .icon-only.back { margin-left: calc(-1 * var(--space-2)); }
  `];

  constructor() {
    super();
    this.forms = [];
    this.item = null;
    this.onSave = null;
    this.onDelete = null;
    this._entry = null;
    this._values = {};
    this._errors = {};
    this._general = [];
    this._marks = 1;
    this._marksTouched = false;
    this._preview = null;
    this._confirm = null;
    this._dirty = false;
  }

  willUpdate(ch) {
    if (ch.has('item') && this.item && !this._entry) {
      const e = (this.forms || []).find((x) => x.pluginType === this.item.t && x.form.id === this.item.f);
      if (e) this._start(e, clone(this.item.v) || {}, this.item.w, true);
    }
  }

  // The form lives on document.body, outside the builder, so a route change
  // (browser Back, a link) would leave it over another view. Close it then,
  // as the builder's own picker closes when the builder unmounts.
  connectedCallback() {
    super.connectedCallback();
    this._onRoute = () => this._close(true);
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
    this._focusFirst();
  }

  _focusFirst() {
    this.updateComplete.then(() => {
      const el = this.renderRoot.querySelector('.type, .fields > *');
      el?.focus?.();
    });
  }

  _defaultMarks(entry, values) {
    const m = entry.form.marks || {};
    if (m.default === 'points') {
      const pf = entry.form.fields.find((f) => f.widget === 'points');
      const n = pf ? (values[pf.key] || []).filter((p) => (p.accept || []).length).length : 1;
      return Math.max(1, Math.min(n || 1, Number(m.max) || 6));
    }
    return Number(m.default) || 1;
  }

  _start(entry, values, marks, editing = false) {
    this._entry = entry;
    this._values = values || emptyValues(entry.form);
    this._errors = {};
    this._general = [];
    this._preview = null;
    this._marksTouched = Number.isFinite(marks) && editing;
    this._marks = this._marksTouched ? marks : this._defaultMarks(entry, this._values);
    this._dirty = false;
    this._focusFirst();
  }

  _set(key, value) {
    this._values = { ...this._values, [key]: value };
    this._dirty = true;
    if (this._errors[key]) { const { [key]: _, ...rest } = this._errors; this._errors = rest; }
    if (!this._marksTouched) this._marks = this._defaultMarks(this._entry, this._values);
  }

  _useExample() {
    this._values = clone(this._entry.form.example) || {};
    this._errors = {};
    this._general = [];
    this._dirty = true;
    if (!this._marksTouched) this._marks = this._defaultMarks(this._entry, this._values);
  }

  _build() {
    const e = this._entry;
    const out = build(e.Cls, e.form.id, compactValues(e.form, this._values), { assignmentId: 'preview', n: 1 });
    const errs = {};
    const general = [];
    for (const x of out.errors) {
      if (x.field && e.form.fields.some((f) => f.key === x.field)) { if (!errs[x.field]) errs[x.field] = x.msg; } else general.push(x.msg);
    }
    this._errors = errs;
    this._general = general;
    if (!out.ok) {
      this.updateComplete.then(() => {
        const k = Object.keys(errs)[0];
        const el = k && this.renderRoot.querySelector(`[data-key="${k}"]`);
        el?.focus?.();
        el?.scrollIntoView?.({ block: 'center' });
      });
    }
    return out;
  }

  async _tryIt() {
    const out = this._build();
    if (!out.ok) return;
    const data = out.data;
    const r = scoreTeacherAnswer(this._entry.Cls, data);
    this._preview = { data, score: r ? r.score : null, answer: r ? r.answer : teacherAnswerText(data) };
    await this.updateComplete;
    const host = this.renderRoot.querySelector('.stage');
    if (!host) return;
    host.textContent = '';
    try { await mountOrphanPreview(data, host, { bundleId: null, previewOnly: true }); } catch (err) {
      console.warn('[teach] preview failed:', err);
      this._general = ['This question could not be shown.'];
    }
    this.renderRoot.querySelector('[data-act=edit-back]')?.focus();
  }

  _save() {
    const out = this._build();
    if (!out.ok) return;
    const e = this._entry;
    const v = compactValues(e.form, this._values);
    const item = { kind: 'inline', t: e.pluginType, f: e.form.id, v, w: this._marks, text: summaryText(e.form, v), sourceLabel: `${e.form.label?.en || 'Question'}, written by you` };
    this.onSave?.(item);
    this._dirty = false;
    this._close(true);
  }

  _askClose() {
    if (this._dirty) { this._confirm = 'close'; return; }
    this._close(true);
  }

  _askBack() {
    if (this._dirty) { this._confirm = 'back'; return; }
    this._entry = null;
    this._focusFirst();
  }

  _close(force) {
    if (!force && this._dirty) { this._confirm = 'close'; return; }
    try { this.renderRoot.querySelector('dialog')?.close(); } catch { /* closed */ }
    this.dispatchEvent(new CustomEvent('close'));
    this.remove();
  }

  _renderField(f) {
    const p = { field: f, value: this._values[f.key], example: (this._entry.form.example || {})[f.key], error: this._errors[f.key] || '' };
    const on = (e) => this._set(f.key, e.detail.value);
    switch (f.widget) {
      case 'text': return html`<teach-w-text data-key=${f.key} .field=${p.field} .value=${p.value} .example=${p.example} .error=${p.error} @value-change=${on}></teach-w-text>`;
      case 'number': return html`<teach-w-number data-key=${f.key} .field=${p.field} .value=${p.value} .example=${p.example} .error=${p.error} @value-change=${on}></teach-w-number>`;
      case 'choices': return html`<teach-w-choices data-key=${f.key} .field=${p.field} .value=${p.value} .example=${p.example} .error=${p.error} @value-change=${on}></teach-w-choices>`;
      case 'answers': return html`<teach-w-answers data-key=${f.key} .field=${p.field} .value=${p.value} .example=${p.example} .error=${p.error} @value-change=${on}></teach-w-answers>`;
      case 'blanks': return html`<teach-w-blanks data-key=${f.key} .field=${p.field} .value=${p.value} .example=${p.example} .error=${p.error} @value-change=${on}></teach-w-blanks>`;
      case 'points': return html`<teach-w-points data-key=${f.key} .field=${p.field} .value=${p.value} .example=${p.example} .error=${p.error} @value-change=${on}></teach-w-points>`;
      default: return html`<p class="error-list">This field cannot be edited here.</p>`;
    }
  }

  _renderMarks() {
    const m = this._entry.form.marks || {};
    const max = Number(m.max) || 5;
    const n = this._marks;
    const step = (d) => { this._marks = Math.max(1, Math.min(max, n + d)); this._marksTouched = true; this._dirty = true; };
    return html`<div class="marks" role="group" aria-label="Marks for this question">
      <span class="w-label">Marks</span>
      <button type="button" class="step" data-act="marks-down" aria-label="One mark less" ?disabled=${n <= 1} @click=${() => step(-1)}>-</button>
      <output aria-live="polite">${n} mark${n === 1 ? '' : 's'}</output>
      <button type="button" class="step" data-act="marks-up" aria-label="One mark more" ?disabled=${n >= max} @click=${() => step(1)}>${iconPlus}</button>
      <span class="sub">up to ${max}${m.default === 'points' && !this._marksTouched ? ', one for each point' : ''}</span>
    </div>`;
  }

  _renderPreview() {
    const pv = this._preview;
    const full = pv.score === 1;
    const words = pv.score === null ? 'The answer could not be marked here.' : (full
      ? `Your answer (${pv.answer}) scores full marks.`
      : `Your answer (${pv.answer}) scores ${Math.round(pv.score * 100)} out of 100. Check the answers you wrote.`);
    return html`<p class="note lede">This is what a student sees. Nothing you do here is saved.</p>
      <p class="verdict ${full ? 'full' : 'part'}" role="status" data-score=${pv.score === null ? '' : String(pv.score)}>${words}</p>
      <div class="stage" aria-label="Student view"></div>`;
  }

  _renderChooser() {
    const forms = this.forms || [];
    return html`<p class="lede">What kind of question? You can see the example for each one before you write.</p>
      <ul class="types">${forms.map((e) => html`<li><button type="button" class="type" data-form=${e.form.id} @click=${() => this._start(e)}>
        <strong>${e.form.label?.en || e.form.id}</strong><span>${e.form.help?.en || ''}</span></button></li>`)}</ul>`;
  }

  _renderForm() {
    const e = this._entry;
    return html`
      <div class="ex-bar"><span>The grey text in each box is an example.</span>
        <button type="button" class="link-btn" data-act="use-example" @click=${() => this._useExample()}>Fill in the example</button></div>
      <div class="fields">
        ${e.form.fields.map((f) => this._renderField(f))}
        ${this._renderMarks()}
      </div>`;
  }

  _renderFoot() {
    if (this._confirm) {
      const what = this._confirm;
      const msg = what === 'delete' ? 'Delete this question from the assignment?' : 'Leave without saving this question?';
      const yes = () => {
        this._confirm = null;
        if (what === 'delete') { this.onDelete?.(); this._close(true); } else if (what === 'back') { this._dirty = false; this._entry = null; this._focusFirst(); } else this._close(true);
      };
      return html`<div class="confirm" role="alertdialog" aria-label=${msg}><span>${msg}</span>
        <button class="btn-3d btn-secondary btn-sm" data-act="keep" @click=${() => { this._confirm = null; }}>Keep editing</button>
        <button class="btn-3d btn-primary btn-sm" data-act="confirm" @click=${yes}>${what === 'delete' ? 'Delete' : 'Leave'}</button></div>`;
    }
    if (!this._entry) return html`<button class="btn-3d btn-secondary btn-sm" data-act="cancel" @click=${() => this._close(true)}>Cancel</button>`;
    if (this._preview) {
      return html`<button class="btn-3d btn-secondary btn-sm" data-act="edit-back" @click=${() => { this._preview = null; this._focusFirst(); }}>Back to editing</button>
        <button class="btn-3d btn-primary btn-sm" data-act="save" @click=${() => this._save()}>${this.item ? 'Save changes' : 'Add to the assignment'}</button>`;
    }
    return html`
      ${this.item ? html`<button class="link-btn del" data-act="delete" @click=${() => { this._confirm = 'delete'; }}>${iconTrash}<span>Delete</span></button>` : ''}
      <span class="grow"></span>
      <button class="btn-3d btn-secondary btn-sm" data-act="try" @click=${() => this._tryIt()}>Try it as a student</button>
      <button class="btn-3d btn-primary btn-sm" data-act="save" @click=${() => this._save()}>${this.item ? 'Save changes' : 'Add to the assignment'}</button>`;
  }

  render() {
    const e = this._entry;
    const title = !e ? 'Write a question' : `${this.item ? 'Edit' : 'New'}: ${e.form.label?.en || ''}`;
    return html`<dialog class="modal" aria-labelledby="qf-h" @cancel=${(ev) => { ev.preventDefault(); this._askClose(); }}>
      <div class="modal-head">
        ${e && !this.item && !this._preview ? html`<button class="icon-only back" data-act="back" aria-label="Choose another kind of question" @click=${() => this._askBack()}>${iconArrowLeft}</button>` : ''}
        <h2 id="qf-h">${title}</h2>
        <button class="icon-only" data-act="close" aria-label="Close" @click=${() => this._askClose()}>${iconClose}</button>
      </div>
      <div class="modal-body">
        ${!e ? this._renderChooser() : (this._preview ? this._renderPreview() : this._renderForm())}
        ${this._general.length ? html`<div class="error-list" role="alert"><ul>${this._general.map((m) => html`<li>${m}</li>`)}</ul></div>` : ''}
      </div>
      <div class="modal-foot">${this._renderFoot()}</div>
    </dialog>`;
  }
}
if (!customElements.get('teach-question-form')) customElements.define('teach-question-form', TeachQuestionForm);

function mountForm(props) {
  const el = document.createElement('teach-question-form');
  Object.assign(el, props);
  document.body.appendChild(el);
  return el;
}

/** Source entry point (TeachBuilder SOURCES 'write'): a new own question. */
export async function open(builder) {
  const forms = await loadEditorForms();
  if (!forms.length) throw new Error('no editor forms');
  return mountForm({ forms, onSave: (item) => builder.addItems([item]) });
}

/** Edit (or delete) the own question at builder list position index. */
export async function edit(builder, index, item) {
  const forms = await loadEditorForms();
  return mountForm({
    forms,
    item,
    onSave: (next) => builder.replaceItem(index, next),
    onDelete: () => builder.replaceItem(index, null),
  });
}
