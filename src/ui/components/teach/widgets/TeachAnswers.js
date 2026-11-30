import { LitElement, html } from 'lit';
import { widgetStyles, widgetProps, labelOf, emitValue, nextId } from './widgetStyles.js';
import { iconPlus, iconTrash } from '../../../icons/uiIcons.js';

/**
 * <teach-w-answers> (spec 4.2 answers): value ["...", "..."], the accepted
 * answers (1..field.max, each up to field.each letters). One row each, add
 * and remove. Empty rows are dropped by build().
 */
export class TeachAnswers extends LitElement {
  static properties = widgetProps;
  static styles = widgetStyles;

  constructor() { super(); this.value = []; this.error = ''; this._id = nextId('wa'); }

  get _list() { const l = Array.isArray(this.value) ? [...this.value] : []; return l.length ? l : ['']; }

  _emit(list) { this.value = list; emitValue(this, list); }

  _add() {
    const l = this._list;
    if (l.length >= (Number(this.field?.max) || 8)) return;
    l.push('');
    this._emit(l);
    this.updateComplete.then(() => { const ins = this.renderRoot.querySelectorAll('input'); ins[ins.length - 1]?.focus(); });
  }

  render() {
    const f = this.field || {};
    const list = this._list;
    const ex = Array.isArray(this.example) ? this.example : [];
    const max = Number(f.max) || 8;
    const each = Number(f.each) || 80;
    return html`<div class="w" role="group" aria-labelledby="${this._id}-l">
      <span class="w-label" id="${this._id}-l">${labelOf(f)}</span>
      <p class="w-help">Every answer here counts as right. Capitals do not matter.</p>
      <ol class="rows">
        ${list.map((t, i) => html`<li class="row">
          <input type="text" aria-label="Accepted answer ${i + 1}" maxlength=${each + 20} .value=${t} placeholder=${ex[i] || ''} aria-invalid=${this.error ? 'true' : 'false'} aria-describedby=${this.error ? `${this._id}-err` : ''} @input=${(e) => { const l = this._list; l[i] = e.target.value; this._emit(l); }}>
          <button type="button" class="icon-btn" aria-label="Remove answer ${i + 1}" ?disabled=${list.length <= 1} @click=${() => { const l = this._list; l.splice(i, 1); this._emit(l); }}>${iconTrash}</button>
        </li>`)}
      </ol>
      ${list.length < max ? html`<button type="button" class="add-btn" @click=${() => this._add()}>${iconPlus}<span>Add another answer</span></button>` : ''}
      ${this.error ? html`<p class="w-err" id="${this._id}-err" role="alert">${this.error}</p>` : ''}
    </div>`;
  }

  focus() { this.renderRoot?.querySelector('input')?.focus(); }
}
if (!customElements.get('teach-w-answers')) customElements.define('teach-w-answers', TeachAnswers);
