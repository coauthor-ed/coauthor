import { html, css } from 'lit';
import { QuestionBase } from '../../../../core/components/QuestionBase.js';
import { btn3dStyles, choiceSurfaceStyles, feedbackAnimStyles } from '../../../../ui/sharedStyles.js';
import { EventBus } from '../../../../core/EventBus.js';
import { parseAnswer, matchWrongValue, escapeOutsideMath, nextValue, spokenValue, ANSWER_FORMS, PARSE_FEEDBACK, EPS } from './lib/answer.js';

/**
 * <numeric-value-v1> — Numeric answer question plugin.
 *
 * Extends QuestionBase for shared value/feedback lifecycle.
 * Provides a numeric `<input>` and tolerance-based scoring.
 */
export class NumericValue extends QuestionBase {
  // plain: prompt left, answer panel right (core/components/answerPanel.js).
  static PLAIN_PANEL = true;
  static schema = {
    $id: "numeric-value@1",
    type: "object",
    required: ["id", "type", "stem", "expectedValue"],
    properties: {
      id: { type: "string" },
      type: { const: "numeric-value@1" },
      stem: { type: "object" }, // { en: "..." }
      expectedValue: { type: "number" },
      tolerance: { type: "number" },
      unit: { type: "string" },
      simulation: { type: "object" }, // { src, position?, role? } — optional companion sim (rendered by QuestionBase); role: "setup" (default "explanation") shows it immediately alongside the stem instead of gated behind reveal
      graph: { type: "object" }, // { functions?: [{expression, label?, color?}], points?: [{x,y,label?}], xDomain, yDomain, xLabel?, yLabel?, position? } — optional companion graph (rendered by QuestionBase, mutually exclusive with simulation/image), always shown immediately, never reveal-gated
      answerForm: { enum: ["decimal", "fraction"] }, // opt-in on-screen keypad (lib/answer.js); "fraction" adds the fraction bar. Absent: the plain number field, unchanged.
      wrongValues: { type: "array" }, // [{ value: number, tol?: number, feedback: { en } }]: a wrong answer within tol of value shows that feedback (escaped) instead of the generic one. Opt-in.
      diagram: { type: "object" } // { points, segments?, angles?, rightAngles?, parallelMarks?, circles?, viewBox?, a11yCaption?, position? } — optional companion geometry figure (see GeometryDiagram.js), mutually exclusive with simulation/image/graph, always shown immediately, never reveal-gated
    }
  };

  static styles = [btn3dStyles, feedbackAnimStyles, 
    QuestionBase.styles,
    css`
      input[type="number"] {
        padding: 12px 16px;
        font-size: 1.05rem;
        font-weight: var(--fw-strong);
        border: 3px solid var(--border-color);
        border-radius: var(--radius-md);
        width: 150px;
        outline: none;
        background: var(--bg-surface);
        color: var(--text-main);
        transition: border-color 0.15s, box-shadow 0.15s;
        font-family: inherit;
        box-shadow: var(--lip-fixed) var(--border-color);
      }
      input[type="number"]:focus {
        border-color: var(--primary-color);
        box-shadow: var(--lip-fixed) var(--primary-color);
      }
      input[type="number"]:disabled {
        background: var(--bg-base);
        color: var(--text-muted);
        box-shadow: none;
      }

      /* answerForm keypad (Q-123). Only rendered when the item opts in. */
      .nv-entry {
        display: flex;
        flex-direction: column;
        gap: 12px;
        width: 100%;
        max-width: 300px;
        outline: none;
      }
      .nv-display-row { display: flex; align-items: center; gap: 10px; }
      .nv-display {
        box-sizing: border-box;
        display: inline-flex;
        align-items: center;
        min-width: 150px;
        min-height: 56px;
        padding: 6px 16px;
        border: 3px solid var(--border-color);
        border-radius: var(--radius-md);
        background: var(--bg-surface);
        color: var(--text-main);
        box-shadow: var(--lip-fixed) var(--border-color);
        font-size: 1.35rem;
        font-weight: var(--fw-strong);
        font-variant-numeric: tabular-nums;
        line-height: 1.15;
        outline: none;
        cursor: text;
        transition: border-color var(--motion-fast), box-shadow var(--motion-fast);
      }
      .nv-entry:focus-within .nv-display:not(.is-done) {
        border-color: var(--primary-color);
        box-shadow: var(--lip-fixed) var(--primary-color);
      }
      .nv-display.is-done {
        background: var(--bg-base);
        color: var(--text-muted);
        box-shadow: none;
        cursor: default;
      }
      .nv-ph { color: var(--text-muted); font-size: 0.95rem; font-weight: var(--fw-strong); }
      .nv-sign { margin-right: 3px; }
      .nv-frac {
        display: inline-flex;
        flex-direction: column;
        align-items: center;
        vertical-align: middle;
      }
      .nv-num, .nv-den { display: inline-flex; align-items: center; padding: 0 4px; min-height: 1.15em; }
      .nv-bar {
        align-self: stretch;
        min-width: 1.3em;
        height: 3px;
        margin: 3px 0;
        border-radius: 2px;
        background: currentColor;
      }
      .nv-slot {
        display: inline-block;
        width: 0.7em;
        height: 0.95em;
        border: 2px dashed var(--border-color);
        border-radius: 4px;
      }
      .nv-caret {
        display: inline-block;
        width: 2px;
        height: 1.05em;
        margin-left: 2px;
        border-radius: 1px;
        background: var(--primary-color);
        animation: nv-blink 1.1s steps(1) infinite;
      }
      @keyframes nv-blink { 50% { opacity: 0; } }
      @media (prefers-reduced-motion: reduce) { .nv-caret { animation: none; } }

      .nv-pad {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 8px;
      }
      .nv-key {
        min-height: 46px;
        padding: 0;
        border: 2px solid var(--border-color);
        border-radius: var(--radius-md);
        background: var(--bg-surface);
        color: var(--text-main);
        font-family: inherit;
        font-size: 1.3rem;
        font-weight: var(--fw-heavy);
        font-variant-numeric: tabular-nums;
        box-shadow: var(--press-1) var(--border-color);
        cursor: pointer;
        touch-action: manipulation;
        -webkit-tap-highlight-color: transparent;
        transition: transform var(--motion-fast), box-shadow var(--motion-fast), background var(--motion-fast);
      }
      .nv-key:hover { background: var(--bg-base); }
      .nv-key:active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
      .nv-key:focus-visible { outline: 3px solid var(--primary-color); outline-offset: 2px; }
      .nv-key.is-op {
        color: var(--primary-color);
        background: var(--primary-light);
        border-color: var(--primary-color);
        box-shadow: var(--press-1) var(--primary-color);
      }
      .nv-key.is-quiet { font-size: 0.85rem; color: var(--text-muted); }
      .nv-key.is-point { font-size: 1.9rem; line-height: 1; }
      .nv-key.is-wide { grid-column: span 2; }
      .nv-key.is-wider { grid-column: span 3; }
      .nv-key svg { width: 24px; height: 24px; vertical-align: middle; }
      .nv-fkey { display: inline-flex; flex-direction: column; align-items: center; gap: 3px; vertical-align: middle; }
      .nv-fkey i { display: block; width: 12px; height: 10px; border: 2px solid currentColor; border-radius: 3px; }
      .nv-fkey b { display: block; width: 22px; height: 3px; border-radius: 2px; background: currentColor; }
    `,
  ];

  /** The opted-in keypad form, or null (the plain number field). */
  _form() {
    const f = this._data?.answerForm;
    return ANSWER_FORMS.includes(f) ? f : null;
  }

  /** The keypad draws the unit beside its own display. */
  _showsRowUnit() { return !this._form(); }

  /** One keypad press (a key or a hardware key): the only place the keypad's value changes. */
  _press(key) {
    if (this._isRevealed) return;
    const next = nextValue(this._value, key, this._form());
    if (next === this._value) return;
    this._value = next;
    EventBus.emit('question:interaction', { id: this._data?.id });
    // Keep the whole keypad in view (a short practice window can hide its
    // last row under the shell's footer, and a fraction makes the box taller).
    // block 'nearest' does nothing when it already fits.
    this.updateComplete.then(() => this.shadowRoot?.querySelector('.nv-entry')?.scrollIntoView?.({ block: 'nearest' }));
  }

  /** A key tapped or clicked: focus goes back to the answer box, so Enter
   *  then reaches the shell's Check rather than pressing that key again. */
  _onKeyClick(e, key) {
    this._press(key);
    if (e.detail > 0) this.shadowRoot?.querySelector('.nv-display')?.focus({ preventScroll: true });
  }

  _onPadKey(e) {
    if (this._isRevealed || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    const key = /^[0-9]$/.test(k) ? k
      : (k === '.' || k === ',') ? '.'
      : (k === '-' || k === '\u2212') ? '-'
      : (k === '/') ? '/'
      : k === 'Backspace' ? 'back'
      : (k === 'Delete' || k === 'Escape') ? 'clear'
      : null;
    if (!key) return;
    e.preventDefault();
    this._press(key);
  }

  _renderValue(v) {
    const caret = this._isRevealed ? '' : html`<span class="nv-caret" aria-hidden="true"></span>`;
    if (!v) return html`<span class="nv-ph">Tap the keys</span>${caret}`;
    const neg = v.startsWith('-');
    const body = neg ? v.slice(1) : v;
    const sign = neg ? html`<span class="nv-sign">${'\u2212'}</span>` : '';
    if (!body.includes('/')) return html`${sign}<span>${body}</span>${caret}`;
    const [top, bottom] = body.split('/');
    return html`${sign}<span class="nv-frac">
      <span class="nv-num">${top}</span>
      <span class="nv-bar"></span>
      <span class="nv-den">${bottom || html`<span class="nv-slot"></span>`}${caret}</span>
    </span>`;
  }

  _renderKeypad(form) {
    const v = String(this._value ?? '');
    const done = this._isRevealed;
    const back = html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5h11v14H9l-6-7z"/><path d="M12.5 9.5l5 5M17.5 9.5l-5 5"/></svg>`;
    const fkey = html`<span class="nv-fkey" aria-hidden="true"><i></i><b></b><i></i></span>`;
    const minus = html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 12h12"/></svg>`;
    const d = (n) => ({ key: n, text: n, label: n });
    const K = {
      back: { key: 'back', text: back, label: 'Delete', cls: 'is-op' },
      minus: { key: '-', text: minus, label: 'Minus', cls: 'is-op' },
      bar: { key: '/', text: fkey, label: 'Fraction bar', cls: 'is-op' },
      point: { key: '.', text: '.', label: 'Point', cls: 'is-point' },
      clear: { key: 'clear', text: 'Clear', label: 'Clear', cls: 'is-quiet' },
    };
    const keys = form === 'fraction'
      ? [d('7'), d('8'), d('9'), K.back, d('4'), d('5'), d('6'), K.bar, d('1'), d('2'), d('3'), K.minus,
        { ...d('0'), cls: 'is-wide' }, K.point, K.clear]
      : [d('7'), d('8'), d('9'), K.back, d('4'), d('5'), d('6'), K.minus, d('1'), d('2'), d('3'), K.clear,
        { ...d('0'), cls: 'is-wider' }, K.point];
    return html`
      <div class="nv-entry" @keydown=${this._onPadKey}>
        <div class="nv-display-row">
          <div class="nv-display ${done ? 'is-done' : ''}" role="textbox"
            tabindex=${done ? '-1' : '0'}
            aria-readonly=${done ? 'true' : 'false'}
            aria-label=${`Your answer: ${spokenValue(v)}`}
          >${this._renderValue(v)}</div>
          ${this._data.unit ? html`<span class="unit">${this._data.unit}</span>` : ''}
        </div>
        ${done ? '' : html`
          <div class="nv-pad" role="group" aria-label=${form === 'fraction' ? 'Number keys with a fraction bar' : 'Number keys'}>
            ${keys.map((k) => html`<button type="button" class="nv-key ${k.cls || ''}" data-key=${k.key}
              aria-label=${k.label} @click=${(e) => this._onKeyClick(e, k.key)}>${k.text}</button>`)}
          </div>`}
      </div>
    `;
  }

  /** Renders the numeric input control */
  renderInput() {
    const form = this._form();
    if (form) return this._renderKeypad(form);
    return html`
      <input
        type="number"
        step="any"
        .value=${this._value}
        @input=${this._onInput}
        ?disabled=${this._isRevealed}
        aria-label="Enter numeric answer"
      >
    `;
  }

  /** Static scoring — pure function, testable without DOM.
   *  Items with neither `answerForm` nor `wrongValues` take _scoreLegacy()
   *  unchanged (Q-123: byte-identical to before). */
  static score(itemData, response) {
    const form = ANSWER_FORMS.includes(itemData?.answerForm) ? itemData.answerForm : null;
    const hasWrong = Array.isArray(itemData?.wrongValues) && itemData.wrongValues.length > 0;
    if (!form && !hasWrong) return NumericValue._scoreLegacy(itemData, response);
    let result, val;
    if (form) {
      const parsed = parseAnswer(response, form);
      if (!parsed.ok) return { isCorrect: false, score: 0, feedback: PARSE_FEEDBACK[parsed.reason] };
      val = parsed.value;
      const tolerance = itemData.tolerance || 0;
      const isCorrect = Math.abs(val - itemData.expectedValue) <= tolerance + EPS;
      const rawFeedback = isCorrect ? itemData.correctFeedback : itemData.incorrectFeedback;
      const feedback = typeof rawFeedback === 'object' && rawFeedback !== null
        ? (rawFeedback.en || '')
        : (rawFeedback || (isCorrect ? 'Correct!' : 'Incorrect.'));
      result = { isCorrect, score: isCorrect ? 1 : 0, feedback };
    } else {
      result = NumericValue._scoreLegacy(itemData, response);
      val = parseFloat(response);
    }
    if (result.isCorrect || !hasWrong) return result;
    // Correct first, then the first authored mistake the value falls within.
    const i = matchWrongValue(itemData, val);
    if (i < 0) return result;
    const fb = itemData.wrongValues[i].feedback;
    const text = typeof fb === 'object' && fb !== null ? (fb.en || '') : (fb || '');
    if (!text) return result;
    return { ...result, feedback: escapeOutsideMath(text), mistake: true, mistakeIndex: i };
  }

  /** The scorer as it was before Q-123, kept word for word. */
  static _scoreLegacy(itemData, response) {
    if (!response || String(response).trim() === '') {
      return { isCorrect: false, score: 0, feedback: 'No answer provided.' };
    }
    const val = parseFloat(response);
    if (isNaN(val)) {
      return { isCorrect: false, score: 0, feedback: 'Invalid number.' };
    }
    const expected  = itemData.expectedValue;
    const tolerance = itemData.tolerance || 0;
    const isCorrect = Math.abs(val - expected) <= tolerance;
    // correctFeedback/incorrectFeedback are authored as { en: "..." } like
    // every other localized string field — passing the raw object straight
    // into `feedback` (as this used to) renders as the literal string
    // "[object Object]" once the feedback banner stringifies it. Same
    // unwrap mcq-single@2's own evaluate() already does for option feedback.
    const rawFeedback = isCorrect ? itemData.correctFeedback : itemData.incorrectFeedback;
    const feedback = typeof rawFeedback === 'object' && rawFeedback !== null
      ? (rawFeedback.en || '')
      : (rawFeedback || (isCorrect ? 'Correct!' : 'Incorrect.'));
    return {
      isCorrect,
      score: isCorrect ? 1 : 0,
      feedback,
    };
  }
}

customElements.define('numeric-value-v1', NumericValue);
