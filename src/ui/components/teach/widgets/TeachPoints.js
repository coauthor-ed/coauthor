import { LitElement, html, css } from 'lit';
import { widgetStyles, widgetProps, labelOf, emitValue, nextId } from './widgetStyles.js';
import { iconPlus, iconTrash } from '../../../icons/uiIcons.js';

/**
 * <teach-w-points> (spec 4.2 points): value [{ text, accept: [..] }], the
 * points a good long answer has (1..field.max) and, for each, the phrases
 * the offline marker looks for (1-6, separated by ;). The phrase box keeps
 * what the teacher typed (so "speed; " is not eaten mid-typing) and emits the
 * split list.
 */
const split = (s) => String(s || '').split(';').map((x) => x.trim()).filter(Boolean);

export class TeachPoints extends LitElement {
  static properties = { ...widgetProps, _raw: { state: true } };
  static styles = [widgetStyles, css`
    .pt { display: grid; gap: 8px; padding: 12px; border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-sm); background: var(--bg-base); }
    .pt-head { display: flex; align-items: center; gap: 8px; }
    .pt-head strong { flex: 1; font-size: 0.9375rem; }
    .pt label { display: grid; gap: 4px; font-size: 0.875rem; color: var(--text-muted); }
  `];

  constructor() { super(); this.value = []; this.error = ''; this._raw = null; this._sent = null; this._id = nextId('wp'); }

  willUpdate(ch) {
    if (ch.has('value') && this.value !== this._sent) {
      const l = Array.isArray(this.value) ? this.value : [];
      this._raw = (l.length ? l : [{ text: '', accept: [] }]).map((p) => ({ text: String(p?.text || ''), accept: (Array.isArray(p?.accept) ? p.accept : []).join('; ') }));
    }
  }

  _emit(raw) {
    this._raw = raw;
    this._sent = raw.map((p) => ({ text: p.text, accept: split(p.accept) }));
    this.value = this._sent;
    emitValue(this, this._sent);
  }

  _edit(i, k, v) { const r = this._raw.map((p) => ({ ...p })); r[i][k] = v; this._emit(r); }

  _add() {
    if (this._raw.length >= (Number(this.field?.max) || 6)) return;
    this._emit([...this._raw, { text: '', accept: '' }]);
    this.updateComplete.then(() => { const ins = this.renderRoot.querySelectorAll('input[data-k=text]'); ins[ins.length - 1]?.focus(); });
  }

  render() {
    const f = this.field || {};
    const raw = this._raw || [{ text: '', accept: '' }];
    const ex = Array.isArray(this.example) ? this.example : [];
    const max = Number(f.max) || 6;
    const inv = this.error ? 'true' : 'false';
    const desc = this.error ? `${this._id}-err` : '';
    return html`<div class="w" role="group" aria-labelledby="${this._id}-l">
      <span class="w-label" id="${this._id}-l">${labelOf(f)}</span>
      <p class="w-help">For each point, write the words a student might use. The answer gets a mark for each point it mentions. This is rough marking: you can change the marks later.</p>
      <ol class="rows">
        ${raw.map((p, i) => html`<li class="pt">
          <div class="pt-head"><strong>Point ${i + 1}</strong>
            <button type="button" class="icon-btn" aria-label="Remove point ${i + 1}" ?disabled=${raw.length <= 1} @click=${() => this._emit(raw.filter((_, j) => j !== i))}>${iconTrash}</button></div>
          <label>What the point is
            <input type="text" data-k="text" maxlength="220" .value=${p.text} placeholder=${ex[i]?.text || 'light is faster'} aria-invalid=${inv} aria-describedby=${desc} @input=${(e) => this._edit(i, 'text', e.target.value)}></label>
          <label>Words to look for (separate with ;)
            <input type="text" data-k="accept" .value=${p.accept} placeholder=${(ex[i]?.accept || ['speed of light', 'light travels faster']).join('; ')} aria-invalid=${inv} aria-describedby=${desc} @input=${(e) => this._edit(i, 'accept', e.target.value)}></label>
        </li>`)}
      </ol>
      ${raw.length < max ? html`<button type="button" class="add-btn" @click=${() => this._add()}>${iconPlus}<span>Add a point</span></button>` : ''}
      ${this.error ? html`<p class="w-err" id="${this._id}-err" role="alert">${this.error}</p>` : ''}
    </div>`;
  }

  focus() { this.renderRoot?.querySelector('input')?.focus(); }
}
if (!customElements.get('teach-w-points')) customElements.define('teach-w-points', TeachPoints);
