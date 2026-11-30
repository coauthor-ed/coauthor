import { LitElement, html, css } from 'lit';
import { widgetStyles, widgetProps, labelOf, emitValue, nextId } from './widgetStyles.js';
import { iconPlus, iconTrash } from '../../../icons/uiIcons.js';

/**
 * <teach-w-choices> (spec 4.2 choices): value { list: [..], correct: i }.
 * One row per choice: a radio (the right answer) and the choice text; add
 * and remove rows within field.min..field.max. With field.preset +
 * field.locked (True or false) the list is fixed and only the radio is
 * asked. Radios are native, so arrow keys move the tick.
 */
export class TeachChoices extends LitElement {
  static properties = widgetProps;
  static styles = [widgetStyles, css`
    .tick { flex: none; width: 44px; height: 44px; display: inline-grid; place-items: center; cursor: pointer; }
    .tick input { width: 22px; height: 22px; margin: 0; accent-color: var(--success-text); cursor: pointer; }
    .row.right > input[type='text'] { border-color: var(--success-text); }
    .locked { display: flex; flex-wrap: wrap; gap: 8px; }
    .opt {
      display: inline-flex; align-items: center; gap: 4px; min-height: 44px; padding: 0 16px 0 4px;
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-sm); background: var(--bg-base);
      font-weight: var(--fw-strong); cursor: pointer;
    }
    .opt.right { border-color: var(--success-text); background: var(--success-bg); color: var(--success-text); }
    .opt input { width: 22px; height: 22px; margin: 0 6px 0 10px; accent-color: var(--success-text); }
    .right-tag { flex: none; font-size: 0.875rem; color: var(--success-text); font-weight: var(--fw-strong); }
  `];

  constructor() { super(); this.value = null; this.error = ''; this._id = nextId('wc'); }

  get _v() {
    const f = this.field || {};
    const v = this.value && typeof this.value === 'object' ? this.value : {};
    let list = Array.isArray(v.list) ? [...v.list] : [];
    if (f.locked && Array.isArray(f.preset)) list = f.preset.map(String);
    const min = Number(f.min) || 2;
    while (list.length < min) list.push('');
    return { list, correct: Number.isInteger(v.correct) ? v.correct : null };
  }

  _emit(next) { this.value = next; emitValue(this, next); }

  _text(i, t) { const v = this._v; v.list[i] = t; this._emit(v); }

  _tick(i) { const v = this._v; v.correct = i; this._emit(v); }

  _add() {
    const v = this._v;
    if (v.list.length >= (Number(this.field?.max) || 6)) return;
    v.list.push('');
    this._emit(v);
    this.updateComplete.then(() => { const ins = this.renderRoot.querySelectorAll('input[type=text]'); ins[ins.length - 1]?.focus(); });
  }

  _remove(i) {
    const v = this._v;
    if (v.list.length <= (Number(this.field?.min) || 2)) return;
    v.list.splice(i, 1);
    if (v.correct === i) v.correct = null; else if (v.correct > i) v.correct -= 1;
    this._emit(v);
  }

  render() {
    const f = this.field || {};
    const { list, correct } = this._v;
    const ex = this.example && Array.isArray(this.example.list) ? this.example.list : [];
    const name = `${this._id}-r`;
    const desc = this.error ? `${this._id}-err` : '';
    const max = Number(f.max) || 6;
    const min = Number(f.min) || 2;
    const body = f.locked
      ? html`<div class="locked" role="radiogroup" aria-labelledby="${this._id}-l" aria-describedby=${desc}>
          ${list.map((t, i) => html`<label class="opt ${correct === i ? 'right' : ''}">
            <input type="radio" name=${name} .checked=${correct === i} @change=${() => this._tick(i)}>${t}</label>`)}
        </div>`
      : html`<ol class="rows" role="radiogroup" aria-labelledby="${this._id}-l" aria-describedby=${desc}>
          ${list.map((t, i) => html`<li class="row ${correct === i ? 'right' : ''}">
            <label class="tick"><input type="radio" name=${name} aria-label="Choice ${i + 1} is the right answer" .checked=${correct === i} @change=${() => this._tick(i)}></label>
            <input type="text" aria-label="Choice ${i + 1}" .value=${t} placeholder=${ex[i] || `Choice ${i + 1}`} aria-invalid=${this.error ? 'true' : 'false'} @input=${(e) => this._text(i, e.target.value)}>
            ${correct === i ? html`<span class="right-tag">Right</span>` : ''}
            <button type="button" class="icon-btn" aria-label="Remove choice ${i + 1}" ?disabled=${list.length <= min} @click=${() => this._remove(i)}>${iconTrash}</button>
          </li>`)}
        </ol>
        ${list.length < max ? html`<button type="button" class="add-btn" @click=${() => this._add()}>${iconPlus}<span>Add a choice</span></button>` : ''}`;
    return html`<div class="w">
      <span class="w-label" id="${this._id}-l">${labelOf(f)}</span>
      ${f.locked || /tick/i.test(labelOf(f)) ? '' : html`<p class="w-help">Tick the circle next to the right answer.</p>`}
      ${body}
      ${this.error ? html`<p class="w-err" id="${this._id}-err" role="alert">${this.error}</p>` : ''}
    </div>`;
  }

  focus() { this.renderRoot?.querySelector('input')?.focus(); }
}
if (!customElements.get('teach-w-choices')) customElements.define('teach-w-choices', TeachChoices);
