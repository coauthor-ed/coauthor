import { LitElement, html, css } from 'lit';
import { mountOrphanPreview } from '../../core/preview/mountOrphanPreview.js';
import { EventBus } from '../../core/EventBus.js';

/**
 * <lesson-fragment>: one live lesson question or block, mounted through the
 * real plugin pipeline (mountOrphanPreview -> registries -> mountPlugin,
 * inside a PluginErrorBoundary), with the lesson shell's Check rules
 * (LessonSession._canCheck/_handleCheck) and nothing else of the shell.
 * Reusable: the first screen uses it, and the tour can.
 *
 * Check rules, as in a lesson: no Check for semantic-descriptive (it grades
 * itself) or while the plugin says hideCheckButton; a plugin may ask for the
 * Check itself (question:request-check) or ask the bar to look again
 * (question:check-state). A block is done on its own submit
 * (poe:prediction-submitted) or when it reports isAnswered().
 *
 * Nothing is written to ProgressStore: no ctx.profileId, no session.
 *
 * Properties: data (parsed JSON), bundleId (bundle-relative refs).
 * CSS: --lf-unstick: 1 on the host stops a plugin's scene from sticking (short cards).
 * Events (bubbles, composed): fragment-ready, fragment-done
 * { score, correct }. Slot "end" shows once done.
 */
const SELF_CHECK = /semantic-desc|structured-desc/;

function asResult(r) {
  const score = Math.max(0, Math.min(1, Number(r?.score) || 0));
  const correct = typeof r?.isCorrect === 'boolean' ? r.isCorrect : score >= 0.999;
  return { score, correct };
}

export class LessonFragment extends LitElement {
  static properties = {
    data: { type: Object },
    bundleId: { type: String },
    _state: { state: true },
    _done: { state: true },
    _error: { state: true },
    _tick: { state: true },
  };

  static styles = css`
    :host { display: block; }
    .mount { min-height: 60px; }
    /* A host that sets --lf-unstick: 1 (a short card) lets go of a sticky scene: decision-problem
       publishes its sticky scene height as --dp-stick-h on its own element, and a top of minus that
       height parks the scene out of view once scrolled past. Its focus targets still land right (their
       scroll margin adds --dp-stick-h back). Without --lf-unstick the lesson header height is unchanged. */
    :host { --lf-header-h: var(--lesson-sticky-header-h, 0px); }
    .mount > * > * {
      --lesson-sticky-header-h: calc((1 - var(--lf-unstick, 0)) * var(--lf-header-h, 0px) + var(--lf-unstick, 0) * (-1 * var(--dp-stick-h, 0px) - 20px));
    }
    .wait { display: grid; gap: 10px; padding: 6px 0 var(--space-4, 16px); color: var(--text-muted); font-size: 0.95rem; }
    .wait i { display: block; height: 14px; border-radius: 7px; background: var(--border-color); animation: lf-pulse 1.4s ease-in-out infinite; }
    .wait i:nth-child(2) { width: 82%; animation-delay: 0.15s; }
    .wait i:nth-child(3) { width: 58%; animation-delay: 0.3s; }
    .err { padding: var(--space-4, 16px) 0; color: var(--error-text); }
    .bar { display: flex; margin-top: var(--space-3, 12px); padding-bottom: 5px; }
    button.check {
      flex: 1; min-height: 48px; padding: 0 var(--space-5, 20px);
      border: 0; border-radius: var(--radius-pill, 999px);
      background: var(--primary-color); color: var(--on-primary);
      box-shadow: 0 4px 0 color-mix(in srgb, var(--primary-color) 62%, var(--text-main));
      font: inherit; font-family: var(--font-heading); font-weight: var(--fw-strong, 700); font-size: 1.02rem;
      cursor: pointer; transition: transform 0.12s ease;
    }
    button.check:active { transform: translateY(3px); }
    button.check:focus-visible { outline: 3px solid var(--focus-ring, var(--primary-color)); outline-offset: 2px; }
    @keyframes lf-pulse { 0%, 100% { opacity: 0.45; } 50% { opacity: 1; } }
    @media (prefers-reduced-motion: reduce) { .wait i { animation: none; } button.check { transition: none; } }
    .end { margin-top: var(--space-4, 16px); }
  `;

  constructor() {
    super();
    this.data = null;
    this.bundleId = undefined;
    this._state = 'idle';
    this._done = false;
    this._error = '';
    this._tick = 0;
    this._el = null;
    this._checking = false;
    this._onRequestCheck = ({ questionId } = {}) => {
      if (!this._mine(questionId)) return;
      if (this._canCheck()) this.check();
    };
    this._onCheckState = ({ questionId } = {}) => {
      if (this._mine(questionId)) this._tick++;
    };
    this._onPoe = (p = {}) => {
      if (this._el && p.blockId != null && p.blockId === this.data?.id) this._finish(p);
    };
    this._onPress = () => this._watchAnswered();
  }

  /** The mounted plugin element (null until ready). For hosts that step beats (TasteView). */
  get pluginElement() { return this._el; }

  connectedCallback() {
    super.connectedCallback();
    EventBus.on('question:request-check', this._onRequestCheck);
    EventBus.on('question:check-state', this._onCheckState);
    EventBus.on('poe:prediction-submitted', this._onPoe);
  }

  disconnectedCallback() {
    EventBus.off('question:request-check', this._onRequestCheck);
    EventBus.off('question:check-state', this._onCheckState);
    EventBus.off('poe:prediction-submitted', this._onPoe);
    clearTimeout(this._pollT);
    super.disconnectedCallback();
  }

  firstUpdated() {
    const mount = this.renderRoot.querySelector('.mount');
    mount?.addEventListener('click', this._onPress);
    mount?.addEventListener('keyup', this._onPress);
    // A plugin that grades later by itself (semantic-descriptive after its checker downloads).
    mount?.addEventListener('question-graded', this._onPress);
    this._mount();
  }

  updated(changed) {
    if (changed.has('data') && changed.get('data') !== undefined && this._state !== 'idle') this._mount();
  }

  _mine(questionId) {
    return !!this._el && (!questionId || this.data?.id === questionId);
  }

  async _mount() {
    if (!this.data) return;
    this._state = 'loading';
    this._done = false;
    this._error = '';
    await this.updateComplete;
    const target = this.renderRoot.querySelector('.mount');
    // A re-mount (new data) replaces the old plugin, never stacks a second one.
    target.replaceChildren();
    this._el = null;
    try {
      const boundary = await mountOrphanPreview(this.data, target, { bundleId: this.bundleId });
      await boundary.pluginReady;
      this._el = boundary.firstElementChild;
      this._state = 'ready';
      this.dispatchEvent(new CustomEvent('fragment-ready', { bubbles: true, composed: true }));
    } catch (e) {
      console.error('[lesson-fragment]', e);
      this._error = 'This example could not load.';
      this._state = 'error';
    }
  }

  /** LessonSession._canCheck(), for the mounted element. */
  _canCheck() {
    const el = this._el;
    if (!el || this._done || this._checking) return false;
    if (el.hideCheckButton) return false;
    if (SELF_CHECK.test((el.tagName || '').toLowerCase())) return false;
    if (typeof el.evaluate !== 'function') return false;
    return !el._revealed && !el._isRevealed;
  }

  async check() {
    const el = this._el;
    if (!el || typeof el.evaluate !== 'function' || this._checking) return;
    this._checking = true;
    try {
      const r = await el.evaluate();
      this._finish(r);
    } catch (e) {
      console.error('[lesson-fragment] check failed', e);
    } finally {
      this._checking = false;
      this._tick++;
    }
  }

  /** A self-checking plugin (or a block) grades on its own buttons: watch isAnswered() for a while. */
  _watchAnswered() {
    const el = this._el;
    if (!el || this._done || typeof el.isAnswered !== 'function') return;
    clearTimeout(this._pollT);
    let tries = 0;
    const poll = () => {
      if (el !== this._el || this._done) return;
      let answered = false;
      try { answered = !!el.isAnswered(); } catch { answered = false; }
      if (answered) {
        let r = null;
        try { r = el.constructor.score?.(this.data, el.getResponse?.()); } catch { r = null; }
        Promise.resolve(r).then((res) => this._finish(res), () => this._finish(null));
        return;
      }
      this._tick++;
      if (tries++ < 80) this._pollT = setTimeout(poll, 250);
    };
    this._pollT = setTimeout(poll, 150);
  }

  _finish(r) {
    if (this._done) return;
    this._done = true;
    clearTimeout(this._pollT);
    this.dispatchEvent(new CustomEvent('fragment-done', { bubbles: true, composed: true, detail: asResult(r) }));
  }

  render() {
    return html`
      ${this._state === 'loading' ? html`<div class="wait" role="status"><i></i><i></i><i></i>Loading...</div>` : ''}
      ${this._state === 'error' ? html`<div class="err" role="alert">${this._error}</div>` : ''}
      <div class="mount"></div>
      ${this._state === 'ready' && this._canCheck() ? html`
        <div class="bar"><button class="check" @click=${() => this.check()}>Check</button></div>` : ''}
      ${this._done ? html`<div class="end"><slot name="end"></slot></div>` : ''}
    `;
  }
}

if (!customElements.get('lesson-fragment')) customElements.define('lesson-fragment', LessonFragment);
