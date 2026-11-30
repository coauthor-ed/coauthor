import { LitElement, html, css } from 'lit';
import { widgetStyles, widgetProps, labelOf, emitValue, nextId } from './widgetStyles.js';

/**
 * <teach-w-blanks> (spec 4.2 blanks): value "The {photosynthesis|photo-synthesis} ...".
 * Braces mark a blank and | separates other accepted answers; { and } are
 * reserved. Below the box a live chip view shows the sentence as a student
 * meets it, one chip per blank with the answers it accepts. "Make a blank"
 * wraps the selected words in braces (phone keyboards hide them). The view
 * is display only: build() gives the real field errors.
 */
export function blankSegments(s) {
  const out = [];
  const src = String(s || '');
  let i = 0;
  let lit = '';
  while (i < src.length) {
    if (src[i] === '{') {
      const close = src.indexOf('}', i + 1);
      const inner = close < 0 ? null : src.slice(i + 1, close);
      if (inner !== null && !inner.includes('{')) {
        if (lit) out.push({ text: lit });
        lit = '';
        out.push({ alts: inner.split('|').map((a) => a.trim()).filter(Boolean) });
        i = close + 1;
        continue;
      }
    }
    lit += src[i];
    i += 1;
  }
  if (lit) out.push({ text: lit });
  return out;
}

export class TeachBlanks extends LitElement {
  static properties = widgetProps;
  static styles = [widgetStyles, css`
    .tools { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .view {
      margin: 0; padding: 12px 14px; border-radius: var(--radius-sm); background: var(--bg-panel);
      font-size: 1rem; line-height: 2.4; overflow-wrap: anywhere;
    }
    .view .k { display: block; line-height: 1.4; margin-bottom: 4px; font-size: 0.875rem; color: var(--text-muted); }
    .chip {
      display: inline-flex; align-items: baseline; gap: 6px; padding: 2px 10px; margin: 0 2px;
      border: var(--rule-w) solid var(--primary-color); border-radius: var(--radius-sm);
      background: var(--primary-light); color: var(--primary-text); font-weight: var(--fw-strong); line-height: 1.5;
    }
    .chip small { font-size: 0.875rem; font-weight: normal; }
    .chip.empty { border-style: dashed; border-color: var(--error-text); background: var(--error-bg); color: var(--error-text); }
  `];

  constructor() { super(); this.value = ''; this.error = ''; this._id = nextId('wb'); }

  _set(v, sel) {
    this.value = v;
    emitValue(this, v);
    if (sel) this.updateComplete.then(() => { const ta = this.renderRoot.querySelector('textarea'); ta.focus(); ta.setSelectionRange(sel[0], sel[1]); });
  }

  _makeBlank() {
    const ta = this.renderRoot.querySelector('textarea');
    const v = ta.value;
    const a = ta.selectionStart ?? v.length;
    const b = ta.selectionEnd ?? v.length;
    const word = v.slice(a, b).trim();
    const next = `${v.slice(0, a)}{${word}}${v.slice(b)}`;
    this._set(next, word ? [a + word.length + 2, a + word.length + 2] : [a + 1, a + 1]);
  }

  render() {
    const f = this.field || {};
    const v = typeof this.value === 'string' ? this.value : '';
    const ex = typeof this.example === 'string' ? this.example : '';
    const segs = blankSegments(v);
    const n = segs.filter((s) => s.alts).length;
    const desc = [`${this._id}-h`, this.error ? `${this._id}-err` : ''].filter(Boolean).join(' ');
    return html`<div class="w">
      <label class="w-label" for="${this._id}">${labelOf(f)}</label>
      <p class="w-help" id="${this._id}-h">Put each answer in curly brackets, like {photosynthesis}. Use | between other answers that also count, like {photosynthesis|photo-synthesis}.</p>
      <textarea id="${this._id}" rows=${Number(f.lines) || 3} .value=${v} placeholder=${ex} aria-invalid=${this.error ? 'true' : 'false'} aria-describedby=${desc} @input=${(e) => this._set(e.target.value)}></textarea>
      <div class="tools">
        <button type="button" class="add-btn" data-act="make-blank" @click=${() => this._makeBlank()}>Make a blank<span class="sr"> of the selected words</span></button>
        <span class="sub">${n} blank${n === 1 ? '' : 's'}</span>
      </div>
      ${v.trim() ? html`<p class="view" data-view="chips"><span class="k">The blanks and the answers that count:</span>${segs.map((s) => (s.alts
        ? html`<span class="chip ${s.alts.length ? '' : 'empty'}">${s.alts.length ? html`${s.alts[0]}${s.alts.length > 1 ? html`<small>or ${s.alts.slice(1).join(', ')}</small>` : ''}` : 'empty blank'}</span>`
        : html`<span>${s.text}</span>`))}</p>` : ''}
      ${ex && !v.trim() ? html`<p class="w-ex">Example: ${ex}</p>` : ''}
      ${this.error ? html`<p class="w-err" id="${this._id}-err" role="alert">${this.error}</p>` : ''}
    </div>`;
  }

  focus() { this.renderRoot?.querySelector('textarea')?.focus(); }
}
if (!customElements.get('teach-w-blanks')) customElements.define('teach-w-blanks', TeachBlanks);
