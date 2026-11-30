import { LitElement, html, css } from 'lit';
import { btn3dStyles } from '../../sharedStyles.js';
import { parentStyles } from '../parent/parentStyles.js';
import { teachStyles } from './teachStyles.js';
import { PracticeTestBuilder } from '../../../core/PracticeTestBuilder.js';
import { mountPlugin } from '../../../core/mountPlugin.js';
import { hydrateProseRefs } from '../../../core/hydrateProseRefs.js';
import { PRNG } from '../../../core/PRNG.js';
import { resolveTagName } from '../../../core/resolveTagName.js';
import { QuestionRegistry } from '../../../registry/QuestionRegistry.js';
import { scoreTeacherAnswer } from '../../../core/assignment/teacherResponse.js';
import { indexInPart } from '../../../core/assignment/teach.js';
import { iconPrev, iconNext } from '../../icons/navIcons.js';
import { iconClose } from '../../icons/uiIcons.js';

/**
 * <teach-preview>: "Try it as a student" (spec 5.5). One question at a time,
 * mounted through mountPlugin (and its error boundary) with the same PRNG
 * the student's TestEngine passes, new PRNG(seed + i), so the options come
 * in the order a student sees (09 review item 6); in part 2+ of a split
 * assignment i is the index inside that part (.starts from partStarts()).
 * Fully interactive, hints hidden as in the test; no previewOnly ctx (that
 * draws the stem alone, no options). Each question also shows how static score() marks the teacher's
 * answer, and the foot sums it over the list (spec 5.5). Nothing is written: no attempt, no
 * progress row. Inline items (own / pasted questions, workers 06/07) are
 * built through core/assignment/build.js first, exactly as the student's
 * phone builds them.
 *
 * Properties: items (builder items), assignmentId, seed. Fires 'close'.
 */
async function inlineData(item, assignmentId, n) {
  const { build } = await import('../../../core/assignment/build.js');
  await QuestionRegistry.init();
  await QuestionRegistry.loadPlugin(item.t);
  const Cls = customElements.get(resolveTagName(item.t));
  if (!Cls) throw new Error(`no plugin for ${item.t}`);
  const out = build(Cls, item.f, item.v, { assignmentId, n });
  if (!out.ok) throw new Error(out.errors.map((e) => e.msg).join(' '));
  return out.data;
}

const num = (x) => String(Math.round(Number(x) * 100) / 100);

export class TeachPreview extends LitElement {
  static properties = {
    items: { type: Array },
    assignmentId: { type: String },
    seed: { type: Number },
    starts: { type: Array },
    _i: { state: true },
    _marks: { state: true },
    _err: { state: true },
  };

  static styles = [btn3dStyles, parentStyles, teachStyles, css`
    .stage { min-height: 240px; }
    .pos { margin-right: auto; color: var(--text-muted); font-size: 0.9375rem; }
    .note { margin: 0 0 var(--space-3); color: var(--text-muted); font-size: 0.875rem; }
    .key { margin: var(--space-3) 0 0; padding: var(--space-2) var(--space-3); border-radius: var(--radius-sm); background: var(--bg-panel); font-size: 0.875rem; line-height: 1.45; overflow-wrap: anywhere; }
    .total { flex-basis: 100%; margin: 0; color: var(--text-muted); font-size: 0.875rem; }
    @media (min-width: 601px) { dialog.modal { width: min(960px, calc(100vw - 32px)); } }
  `];

  constructor() {
    super();
    this.items = [];
    this.assignmentId = 'preview';
    this.seed = null;
    this.starts = [0];
    this._i = 0;
    this._marks = [];
    this._err = '';
  }

  firstUpdated() {
    const d = this.renderRoot.querySelector('dialog');
    try { d.showModal(); } catch { d.setAttribute('open', ''); }
    this._mount();
  }

  updated(changed) {
    if (changed.has('_i') && changed.get('_i') !== undefined) this._mount();
  }

  async _mount() {
    const host = this.renderRoot.querySelector('.stage');
    const item = (this.items || [])[this._i];
    this._err = '';
    if (!host || !item) return;
    host.textContent = '';
    try {
      const data = item.kind === 'inline'
        ? await inlineData(item, this.assignmentId || 'preview', this._i + 1)
        : await PracticeTestBuilder.loadQuestionDetail(item.ref, item.bundleId);
      const i = this._i;
      if (i !== (this.items || []).indexOf(item)) return;
      const bundleId = item.kind === 'inline' ? null : item.bundleId;
      await QuestionRegistry.init();
      await QuestionRegistry.loadPlugin(data.type);
      const hydrated = { ...(await hydrateProseRefs(data, bundleId)), hideHints: true };
      if (i !== this._i) return;
      host.textContent = '';
      const seed = Number.isInteger(this.seed) ? this.seed : 0;
      mountPlugin(data.type, hydrated, host, new PRNG(seed + indexInPart(i, this.starts)), { bundleId });
      const r = scoreTeacherAnswer(customElements.get(resolveTagName(data.type)), data);
      const w = Number(item.w) > 0 ? Number(item.w) : 1;
      const marks = [...this._marks];
      marks[i] = r ? { answer: r.answer, got: Math.round(r.score * w * 100) / 100, of: w } : { answer: '', got: null, of: w };
      this._marks = marks;
    } catch (e) {
      console.warn('[teach] preview failed:', e);
      this._err = 'This question could not be shown.';
    }
  }

  _keyLine() {
    const m = this._marks[this._i];
    if (!m) return '';
    if (m.got === null) return html`<p class="key" data-key-line>The phone marks this one from the student's answer; there is no single right answer to show here.</p>`;
    return html`<p class="key" data-key-line>Right answer${m.answer ? html`: <strong>${m.answer}</strong>` : ''}. The phone gives it ${num(m.got)} of ${num(m.of)} mark${m.of === 1 ? '' : 's'}.</p>`;
  }

  /** Spec 5.5: the teacher's answers over the whole list, for the questions seen so far. */
  _totalLine(n) {
    const seen = this._marks.filter((m) => m && m.got !== null);
    if (!seen.length) return '';
    const got = seen.reduce((a, m) => a + m.got, 0);
    const of = seen.reduce((a, m) => a + m.of, 0);
    const all = seen.length === n;
    return html`<p class="total" data-total-line>${all ? `All ${n}` : `${seen.length} of ${n}`} question${n === 1 ? '' : 's'} seen: the right answers get ${num(got)} of ${num(of)} marks.</p>`;
  }

  _close() {
    try { this.renderRoot.querySelector('dialog')?.close(); } catch { /* closed */ }
    this.dispatchEvent(new CustomEvent('close'));
  }

  render() {
    const n = (this.items || []).length;
    return html`<dialog class="modal" aria-labelledby="pv-h" @cancel=${(e) => { e.preventDefault(); this._close(); }}>
      <div class="modal-head">
        <h2 id="pv-h">Try it as a student</h2>
        <button class="icon-only" aria-label="Close" @click=${() => this._close()}>${iconClose}</button>
      </div>
      <div class="modal-body">
        <p class="note">This is what a student sees. Nothing you do here is saved.</p>
        <div class="stage" aria-live="polite"></div>
        ${this._keyLine()}
        ${this._err ? html`<div class="error-list" role="alert">${this._err}</div>` : ''}
      </div>
      <div class="modal-foot">
        ${this._totalLine(n)}
        <span class="pos">Question ${Math.min(this._i + 1, n)} of ${n}</span>
        <button class="btn-3d btn-secondary btn-sm" data-act="prev" ?disabled=${this._i <= 0} @click=${() => { this._i -= 1; }}>${iconPrev}<span>Back</span></button>
        <button class="btn-3d btn-primary btn-sm" data-act="next" ?disabled=${this._i >= n - 1} @click=${() => { this._i += 1; }}><span>Next</span>${iconNext}</button>
      </div>
    </dialog>`;
  }
}

if (!customElements.get('teach-preview')) customElements.define('teach-preview', TeachPreview);
