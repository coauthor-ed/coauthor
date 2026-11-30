import { LitElement, html, css } from 'lit';
import { widgetStyles, widgetProps, labelOf, emitValue, nextId } from './widgetStyles.js';

/**
 * <teach-w-number> (spec 4.2 number): value { value, unit, tolerance }.
 * Plain text inputs with a decimal keyboard, so a typed word reaches build()
 * and the teacher gets "the answer ... is not a number" at the field.
 */
export class TeachNumber extends LitElement {
  static properties = widgetProps;
  static styles = [widgetStyles, css`
    .grid { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1.4fr) minmax(0, 1.4fr); gap: 8px; }
    .cell { display: grid; gap: 4px; }
    .cell span { font-size: 0.875rem; color: var(--text-muted); }
    @media (max-width: 420px) { .grid { grid-template-columns: 1fr 1fr; } .cell.ans { grid-column: 1 / -1; } }
  `];

  constructor() { super(); this.value = {}; this.error = ''; this._id = nextId('wn'); }

  _set(k, v) {
    const cur = this.value && typeof this.value === 'object' ? this.value : {};
    this.value = { ...cur, [k]: v };
    emitValue(this, this.value);
  }

  render() {
    const f = this.field || {};
    const v = this.value && typeof this.value === 'object' ? this.value : {};
    const ex = this.example && typeof this.example === 'object' ? this.example : {};
    const s = (x) => (x === undefined || x === null ? '' : String(x));
    const desc = this.error ? `${this._id}-err` : '';
    const inv = this.error ? 'true' : 'false';
    return html`<div class="w" role="group" aria-labelledby="${this._id}-l">
      <span class="w-label" id="${this._id}-l">${labelOf(f)}</span>
      <div class="grid">
        <label class="cell ans"><span>Number</span>
          <input type="text" inputmode="decimal" autocomplete="off" data-k="value" .value=${s(v.value)} placeholder=${s(ex.value)} aria-invalid=${inv} aria-describedby=${desc} @input=${(e) => this._set('value', e.target.value)}></label>
        <label class="cell"><span>Unit (optional)</span>
          <input type="text" autocomplete="off" data-k="unit" maxlength="20" .value=${s(v.unit)} placeholder=${s(ex.unit)} @input=${(e) => this._set('unit', e.target.value)}></label>
        <label class="cell"><span>Allowed error (+/-)</span>
          <input type="text" inputmode="decimal" autocomplete="off" data-k="tolerance" .value=${s(v.tolerance)} placeholder="0" aria-invalid=${inv} aria-describedby=${desc} @input=${(e) => this._set('tolerance', e.target.value)}></label>
      </div>
      <p class="w-help">A student answer within the allowed error counts as right. Leave it empty for an exact answer.</p>
      ${ex.value !== undefined && !s(v.value).trim() ? html`<p class="w-ex">Example: ${s(ex.value)} ${s(ex.unit)}</p>` : ''}
      ${this.error ? html`<p class="w-err" id="${this._id}-err" role="alert">${this.error}</p>` : ''}
    </div>`;
  }

  focus() { this.renderRoot?.querySelector('input')?.focus(); }
}
if (!customElements.get('teach-w-number')) customElements.define('teach-w-number', TeachNumber);
