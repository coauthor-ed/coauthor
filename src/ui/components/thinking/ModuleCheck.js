import { LitElement, html, css, nothing } from 'lit';
import { ContentLoader } from '../../../core/ContentLoader.js';
import { CourseSourceManager } from '../../../core/CourseSourceManager.js';
import { QuestionRegistry } from '../../../registry/QuestionRegistry.js';
import { mountPlugin } from '../../../core/mountPlugin.js';
import {
  GOALS, entryCheckOf, planFromCheck, recordCheck, endReport, loadChecks,
} from '../../../core/metacog/modulePlan.js';

/**
 * <module-check> - the module entry / end check card (Q-135a S3).
 * Shell only: every decision (what passes, what compresses, what the report
 * says) is in core/metacog/modulePlan.js. Questions mount through mountPlugin;
 * answers are graded with the plugin's own evaluate() and no feedback is shown
 * (this is a measurement, not a lesson step).
 *
 * Props: moduleData, moduleId, bundleId, profileId, phase ('entry' | 'end' | 'report').
 * Fires `module-check-done` ({ phase, score, total }) when an event is written.
 */
export class ModuleCheck extends LitElement {
  static properties = {
    moduleData: { type: Object }, moduleId: { type: String }, bundleId: { type: String },
    profileId: { type: String }, phase: { type: String },
    _step: { state: true }, _index: { state: true }, _results: { state: true },
    _goal: { state: true }, _guess: { state: true }, _busy: { state: true }, _report: { state: true },
    _plan: { state: true }, _error: { state: true },
  };

  static styles = css`
    :host { display: block; margin: 0 0 var(--space-6); }
    .card {
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-lg); box-shadow: var(--raise-rest, var(--press-1) var(--lip-color));
      padding: var(--space-4) var(--space-5); color: var(--text-main);
    }
    h2 { margin: 0 0 var(--space-2); font-family: var(--font-heading); font-size: 1.15rem; }
    p { margin: 0 0 var(--space-3); line-height: 1.5; }
    .muted { color: var(--text-muted); font-size: 0.9rem; }
    .chips { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: 0 0 var(--space-3); }
    button {
      font: inherit; font-weight: var(--fw-strong); cursor: pointer; min-height: 44px; min-width: 44px;
      padding: 0 var(--space-4); border-radius: var(--radius-lg); color: var(--text-main);
      background: var(--bg-panel); border: var(--rule-w) solid var(--border-color);
      box-shadow: var(--press-1) var(--lip-color);
    }
    button:active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    button:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
    button.primary { background: var(--primary-color); border-color: var(--primary-hover); color: var(--on-primary); box-shadow: var(--press-1) var(--primary-hover); }
    button[disabled] { opacity: 0.55; cursor: default; }
    .count { font-size: 0.85rem; color: var(--text-muted); margin: 0 0 var(--space-2); }
    ul { margin: 0 0 var(--space-3); padding-left: 1.2em; line-height: 1.5; }
    .q { margin: 0 0 var(--space-3); }
    @media (prefers-reduced-motion: reduce) { button:active { transform: none; } }
  `;

  constructor() {
    super();
    this.phase = 'entry'; this._step = 'intro'; this._index = 0; this._results = [];
    this._goal = null; this._guess = null; this._busy = false; this._report = null; this._plan = null; this._error = null;
    this._questions = [];
  }

  get _check() { return entryCheckOf(this.moduleData); }

  updated(ch) {
    if (ch.has('phase') || ch.has('moduleId')) {
      if (this.phase === 'report') this._loadReport();
    }
  }

  async _loadReport() {
    try {
      const ev = await loadChecks(this.profileId, this.moduleId);
      this._report = endReport(ev, this.moduleId);
      this._step = 'report';
    } catch { this._report = null; }
  }

  async _loadQuestions() {
    const out = [];
    for (const ref of this._check.questions) {
      const path = CourseSourceManager.resolveRef(ref, this.bundleId);
      out.push(await ContentLoader.loadJSON(path.endsWith('.json') ? path : `${path}.json`));
    }
    await QuestionRegistry.init();
    for (const q of out) if (QuestionRegistry._registry?.[q.type]) await QuestionRegistry.loadPlugin(q.type);
    this._questions = out;
  }

  async _begin() {
    this._busy = true; this._error = null;
    try { await this._loadQuestions(); this._step = 'q'; this._index = 0; this._results = []; }
    catch (e) { this._error = 'The check could not load. You can skip it and go to the lessons.'; }
    this._busy = false;
    await this.updateComplete; this._mountCurrent();
  }

  _mountCurrent() {
    const host = this.renderRoot.querySelector('.q');
    const data = this._questions[this._index];
    if (!host || !data) return;
    host.textContent = '';
    this._boundary = mountPlugin(data.type, { ...data, hideHints: true }, host);
  }

  async _submit() {
    const el = this._boundary?.firstElementChild;
    let correct = false;
    try { const res = typeof el?.evaluate === 'function' ? await el.evaluate() : null; correct = !!(res && (res.isCorrect ?? res.score >= 1)); } catch { /* counts as missed */ }
    this._results = [...this._results, { correct }];
    if (this._index + 1 < this._questions.length) {
      this._index++;
      await this.updateComplete; this._mountCurrent();
    } else if (this.phase === 'entry') {
      this._step = 'guess';
    } else {
      await this._finish();
    }
  }

  async _finish() {
    const total = this._questions.length;
    const base = { bundleId: this.bundleId, subject: this.moduleData?.subject };
    if (this.phase === 'entry') {
      const plan = planFromCheck(this._check, this._results);
      this._plan = plan;
      await recordCheck(this.profileId, this.moduleId, base, {
        phase: 'entry', score: plan.score, total, goal: this._goal, guess: this._guess, compress: plan.compress,
      });
      this._step = 'entry-done';
    } else {
      const score = this._results.filter((r) => r.correct).length;
      await recordCheck(this.profileId, this.moduleId, base, { phase: 'end', score, total });
      await this._loadReport();
    }
    this.dispatchEvent(new CustomEvent('module-check-done', { bubbles: true, composed: true, detail: { phase: this.phase } }));
  }

  render() {
    const check = this._check;
    if (!check && this._step !== 'report') return nothing;
    const total = check ? check.questions.length : 0;
    if (this._step === 'report') {
      if (!this._report) return nothing;
      return html`<section class="card" aria-label="Did your plan work?">
        <h2>Did your plan work?</h2>
        <ul>${this._report.lines.map((l) => html`<li>${l}</li>`)}</ul></section>`;
    }
    if (this._step === 'q') {
      return html`<section class="card" aria-label="Module check">
        <p class="count">Question ${this._index + 1} of ${total}</p>
        <div class="q"></div>
        <button class="primary" @click=${this._submit}>${this._index + 1 < total ? 'Next' : 'Done'}</button>
      </section>`;
    }
    if (this._step === 'guess') {
      return html`<section class="card" aria-label="Module check">
        <h2>How many of the end check will you get?</h2>
        <p class="muted">The end check is these same ${total} questions, after the lessons.</p>
        <div class="chips">${Array.from({ length: total + 1 }, (_, n) => html`
          <button class=${this._guess === n ? 'primary' : ''} aria-pressed=${this._guess === n} @click=${() => { this._guess = n; }}>${n}</button>`)}</div>
        <button class="primary" ?disabled=${this._guess == null} @click=${this._finish}>Done</button>
      </section>`;
    }
    if (this._step === 'entry-done') {
      const p = this._plan;
      const n = Object.values(p.compress).reduce((a, l) => a + l.length, 0);
      return html`<section class="card" aria-label="Module check">
        <h2>You got ${p.score} of ${p.total}</h2>
        <p>${p.passed && n
          ? `You can move faster. ${n} ${n === 1 ? 'slide is' : 'slides are'} shortened for you, each with a quick challenge. Miss it and the slide comes back.`
          : 'Every lesson stays as it is. That is the right plan for now.'}</p>
        <button class="primary" @click=${() => this.dispatchEvent(new CustomEvent('module-check-close', { bubbles: true, composed: true }))}>Go to the lessons</button>
      </section>`;
    }
    const isEnd = this.phase === 'end';
    return html`<section class="card" aria-label="Module check">
      <h2>${isEnd ? 'Check again' : 'A quick check first'}</h2>
      <p>${isEnd ? `The same ${total} questions as at the start. It shows what changed.` : `${total} questions. They set your plan for this module. They earn no XP.`}</p>
      ${isEnd ? nothing : html`<p class="muted">What are you here for?</p>
        <div class="chips">${GOALS.map((g) => html`<button class=${this._goal === g.id ? 'primary' : ''} aria-pressed=${this._goal === g.id} @click=${() => { this._goal = g.id; }}>${g.label}</button>`)}</div>`}
      ${this._error ? html`<p role="alert">${this._error}</p>` : nothing}
      <button class="primary" ?disabled=${this._busy || (!isEnd && !this._goal)} @click=${this._begin}>Start the check</button>
    </section>`;
  }
}
customElements.define('module-check', ModuleCheck);
