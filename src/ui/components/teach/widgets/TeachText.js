import { LitElement, html } from 'lit';
import { widgetStyles, widgetProps, labelOf, emitValue, nextId } from './widgetStyles.js';

/**
 * <teach-w-text> (spec 4.2 text): value "..." (English now). One line when
 * field.lines is 1, else a textarea of field.lines rows. A live letter count
 * against field.max; the limit itself is checked by build() so the teacher
 * sees the plain message rather than a silent cut.
 */
export class TeachText extends LitElement {
  static properties = widgetProps;
  static styles = widgetStyles;

  constructor() { super(); this.value = ''; this.error = ''; this._id = nextId('wt'); }

  render() {
    const f = this.field || {};
    const v = typeof this.value === 'string' ? this.value : '';
    const lines = Number(f.lines) || 1;
    const max = Number(f.max) || 0;
    const ex = typeof this.example === 'string' ? this.example : '';
    const showEx = ex && !String(v).trim();
    const desc = [showEx ? `${this._id}-ex` : '', this.error ? `${this._id}-err` : ''].filter(Boolean).join(' ') || undefined;
    const on = (e) => { this.value = e.target.value; emitValue(this, this.value); };
    const req = f.required ? '' : ' (optional)';
    return html`<div class="w">
      <label class="w-label" for="${this._id}">${labelOf(f)}<span class="sub">${req}</span></label>
      ${lines > 1
        ? html`<textarea id="${this._id}" rows=${lines} .value=${v} placeholder=${ex} aria-invalid=${this.error ? 'true' : 'false'} aria-describedby=${desc || ''} @input=${on}></textarea>`
        : html`<input id="${this._id}" type="text" .value=${v} placeholder=${ex} aria-invalid=${this.error ? 'true' : 'false'} aria-describedby=${desc || ''} @input=${on}>`}
      ${showEx ? html`<p class="w-ex" id="${this._id}-ex">Example: ${ex}</p>` : ''}
      ${max ? html`<span class="w-count ${v.length > max ? 'over' : ''}" aria-hidden="true">${v.length} / ${max}</span>` : ''}
      ${this.error ? html`<p class="w-err" id="${this._id}-err" role="alert">${this.error}</p>` : ''}
    </div>`;
  }

  focus() { this.renderRoot?.querySelector('input,textarea')?.focus(); }
}
if (!customElements.get('teach-w-text')) customElements.define('teach-w-text', TeachText);
