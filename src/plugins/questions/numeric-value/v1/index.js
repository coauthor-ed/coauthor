import { html, css } from 'lit';
import { QuestionBase } from '../../../../core/components/QuestionBase.js';
import { btn3dStyles, choiceSurfaceStyles, feedbackAnimStyles } from '../../../../ui/sharedStyles.js';
import { EventBus } from '../../../../core/EventBus.js';
import { I18N } from '../../../../core/schemaParts.js';
import { parseAnswer, matchWrongValue, escapeOutsideMath, nextValue, spokenValue, ANSWER_FORMS, PARSE_FEEDBACK, EPS } from './lib/answer.js';
import { validDp, dpMatch } from '../../../../core/math/rounding.js';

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
      stem: I18N, // { en: "..." }
      expectedValue: { type: "number" },
      tolerance: { type: "number", minimum: 0 },
      explanation: I18N, // optional worked-solution prose
      unit: { type: "string" },
      simulation: { type: "object" }, // { src, position?, role? } — optional companion sim (rendered by QuestionBase); role: "setup" (default "explanation") shows it immediately alongside the stem instead of gated behind reveal
      graph: { type: "object" }, // { functions?: [{expression, label?, color?}], points?: [{x,y,label?}], xDomain, yDomain, xLabel?, yLabel?, position? } — optional companion graph (rendered by QuestionBase, mutually exclusive with simulation/image), always shown immediately, never reveal-gated
      answerForm: { enum: ["decimal", "fraction"] }, // opt-in on-screen keypad (lib/answer.js); "fraction" adds the fraction bar. Absent: the plain number field, unchanged.
      wrongValues: { type: "array" }, // [{ value: number, tol?: number, feedback: { en } }]: a wrong answer within tol of value shows that feedback (escaped) instead of the generic one. Opt-in.
      plan: { type: "object" }, // { tools: [{ id, label:{en}, asks:{en} }] (2-6), need: tool id, ask?: {en}, beltId? } - optional "which tool fits?" belt above the answer (Q-135b P-050). Same shape and fading as math-workspace's item plan. Not shown in a test.
      dp: { type: "integer", minimum: 0, maximum: 10 }, // P-108: also accept expectedValue rounded to dp decimal places (core/math/rounding.js: fewer places fail, more places must round the same and be right to the places typed). Opt-in.
      estimate: { type: "object" }, // P-108: { kind: sign|size|range, target, prompt?, options?, slack? } - estimate before the answer, same shape as math-workspace's; never scored, the outcome shows after Check. Not shown when hints are hidden (tests).
      diagram: { type: "object" } // { points, segments?, angles?, rightAngles?, parallelMarks?, circles?, viewBox?, a11yCaption?, position? } — optional companion geometry figure (see GeometryDiagram.js), mutually exclusive with simulation/image/graph, always shown immediately, never reveal-gated
    }
  };

  // Teacher-made questions (assignment spec 4.1): data only, read by core/assignment/build.js.
  static editor = {
    v: 1,
    forms: [{
      id: 'number', label: { en: 'Number' }, help: { en: 'The student types a number. Set how close counts as right.' },
      fields: [
        { key: 'stem', widget: 'text', to: 'stem', label: { en: 'Question' }, lines: 3, max: 600, required: true },
        { key: 'answer', widget: 'number', to: { value: 'expectedValue', unit: 'unit', tolerance: 'tolerance' }, label: { en: 'Answer' }, required: true },
        { key: 'why', widget: 'text', to: 'explanation', label: { en: 'Why (shown at the end)' }, lines: 3, max: 600 },
      ],
      fixed: {}, marks: { default: 1, max: 5 },
      example: { stem: 'A car goes 120 km in 2 hours. What is its speed in km/h?', answer: { value: 60, unit: 'km/h', tolerance: 0 }, why: 'Speed = distance / time = 120 / 2.' },
    }],
  };

  static styles = [btn3dStyles, feedbackAnimStyles, 
    QuestionBase.styles,
    css`
      /* The tool belt sits in .input-row (a flex-wrap row) above the field: it takes its own
         full line, or a container-sized belt shrinks to 0 px wide (QUEUE 1066 / 1068, P-085). */
      .input-row > tool-belt { flex: 1 0 100%; width: 100%; min-width: 0; }
      /* The plain answer panel keeps its row on one line (field + unit): with a belt it wraps.
         A host attribute, not :has(): Firefox does not apply :has() under :host() here. */
      :host([data-look="plain"][data-belt]) .qp-panel .input-row { flex-wrap: wrap; }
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
      .nv-est { flex: 1 1 100%; width: 100%; margin-bottom: var(--space-2); }
      .nv-key svg { width: 24px; height: 24px; vertical-align: middle; }
      .nv-fkey { display: inline-flex; flex-direction: column; align-items: center; gap: 3px; vertical-align: middle; }
      .nv-fkey i { display: block; width: 12px; height: 10px; border: 2px solid currentColor; border-radius: 3px; }
      .nv-fkey b { display: block; width: 22px; height: 3px; border-radius: 2px; background: currentColor; }
    `,
  ];

  /** P-019: a localized `unit` ({ en }) is resolved to its string here, once,
   *  so every render site (keypad, input row, plain panel) shows text, never
   *  "[object Object]". A string unit passes through untouched. The caller's
   *  data object is not mutated. */
  init(data, prng, ctx) {
    this._plan = null;
    this._planEvents = [];
    this._est = null;
    this._estOutcome = null;
    const u = data?.unit;
    if (u !== null && typeof u === 'object') {
      data = { ...data, unit: typeof u.en === 'string' ? u.en : '' };
    }
    super.init(data, prng, ctx);
    if (data?.plan && typeof data.plan === 'object') this._planReady = this._loadPlan();
    if (data?.estimate && typeof data.estimate === 'object') this._loadEstimate();
  }

  /** Optional estimate (P-108): math-workspace's <mw-estimate> and the core judge, lazy. */
  async _loadEstimate() {
    try {
      const [, core] = await Promise.all([
        import('../../math-workspace/v1/lib/estimate.js'),
        import('../../../../core/math/estimate.js'),
      ]);
      this._estCore = core;
      this.requestUpdate();
    } catch { /* an extra: the item still works without it */ }
  }

  _estimateTpl() {
    const est = this._data?.estimate;
    if (!est || this._data.hideHints || !customElements.get('mw-estimate')) return '';
    return html`<mw-estimate class="nv-est" .est=${est} .picked=${this._est} .outcome=${this._estOutcome}
      ?disabled=${this._isRevealed} @estimate=${(e) => this._onEstimate(e.detail.pick)}></mw-estimate>`;
  }

  _onEstimate(pick) {
    if (this._est != null || this._isRevealed) return;
    this._est = pick;
    EventBus.emit('interaction:question', { questionId: this._data?.id, state: this.getState() });
    this.requestUpdate();
  }

  /** The estimate is never scored: after Check it only says whether it held. */
  evaluate() {
    const r = super.evaluate();
    const est = this._data?.estimate;
    if (est && this._est != null && this._estCore) {
      const j = this._estCore.judgeEstimate(est, { ...this._data, estimate: est }, this._est);
      this._estOutcome = j.right ? 'right' : 'off';
      this._ctx?.logCalibration?.('math-move', { ref: this._data.id ?? null, data: { itemId: this._data.id ?? null, move: 'estimate', kind: est.kind, right: !!j.right, width: j.width, ratio: j.ratio, finalCorrect: !!r?.isCorrect } });
      this.requestUpdate();
    }
    return r;
  }

  /** Optional plan belt (P-050): lazy, so an item without `plan` loads nothing extra. */
  async _loadPlan() {
    try {
      const [tb, , cal] = await Promise.all([
        import('../../../../core/metacog/toolBelt.js'),
        import('../../../../core/components/thinking/ToolBelt.js'),
        import('../../../../core/metacog/calibration.js'),
      ]);
      this._toolBelt = tb;
      const c = this._ctx;
      if (c?.profileId && !c.previewOnly) this._planEvents = await cal.Calibration.list(c.profileId, { kind: 'plan' });
      this.requestUpdate();
    } catch { /* the belt is an extra: the item still works without it */ }
  }

  _planTpl() {
    const pl = this._data?.plan;
    if (!pl || !this._toolBelt || this._data.hideHints || !customElements.get('tool-belt')) return '';
    const key = pl.beltId ?? this._data.id ?? null;
    const tools = this._toolBelt.belt(pl.tools || [], this._planEvents, key);
    const need = tools.find((t) => t.id === pl.need);
    if (!this._plan && need?.inHand && !this._isRevealed) return '';
    const label = typeof pl.ask === 'string' ? pl.ask : (pl.ask?.en || 'Which tool fits this problem?');
    return html`<tool-belt mode="pick" .tools=${tools} .picked=${this._plan} .revealRight=${this._plan ? pl.need : null}
      .label=${label} ?disabled=${!!this._plan}
      @tool-picked=${(e) => this._onPlan(e.detail)}></tool-belt>`;
  }

  _onPlan(d) {
    const pl = this._data?.plan;
    if (!pl || this._plan || !this._toolBelt) return;
    this._plan = d.id;
    const data = this._toolBelt.pickData(pl.beltId ?? this._data.id ?? null, pl.need, d.id, d.level);
    this._planEvents = [...this._planEvents, { kind: 'plan', at: new Date().toISOString(), data }];
    this._ctx?.logCalibration?.('plan', { ref: this._data.id ?? null, data: { itemId: this._data.id ?? null, ...data } });
    EventBus.emit('interaction:question', { questionId: this._data?.id, state: this.getState() });
    this.requestUpdate();
  }

  getState() {
    const s = super.getState();
    return { ...s, ...(this._plan ? { plan: this._plan } : {}), ...(this._est != null ? { estimate: this._est } : {}) };
  }
  setState(s) { super.setState(s); if (s?.plan) this._plan = s.plan; if (s?.estimate != null) this._est = s.estimate; }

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
    const plan = this._planTpl();
    const est = this._estimateTpl();
    // Read by the plain panel CSS (the row wraps under the belt or estimate). Set here, where both are decided.
    const wraps = !!plan || !!est;
    if (this.hasAttribute('data-belt') !== wraps) queueMicrotask(() => this.toggleAttribute('data-belt', wraps));
    const form = this._form();
    if (form) return html`${plan}${est}${this._renderKeypad(form)}`;
    return html`${plan}${est}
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
    const r = NumericValue._scoreCore(itemData, response);
    if (r.isCorrect || !validDp(itemData?.dp)) return r;
    // P-108 dp: the value rounded to dp places also counts (a typed decimal only;
    // a fraction is checked exactly above).
    if (!dpMatch(response, itemData.expectedValue, itemData.dp)) return r;
    const rawFeedback = itemData.correctFeedback;
    const feedback = typeof rawFeedback === 'object' && rawFeedback !== null ? (rawFeedback.en || '') : (rawFeedback || 'Correct!');
    return { isCorrect: true, score: 1, feedback, rounded: true };
  }

  /** The scorer before dp (P-108), unchanged. */
  static _scoreCore(itemData, response) {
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
