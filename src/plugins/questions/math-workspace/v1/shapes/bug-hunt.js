import { html, css, nothing } from 'lit';
import { MwShapeBase } from '../lib/shapeBase.js';
import { mwBaseStyles, mwPadStyles } from '../lib/styles.js';
import { createField, mathSpan } from '../lib/field.js';
import { rich } from '../lib/rich.js';
import { judgeBug, hasNaming, hasFix, fixOk, huntEnd } from '../lib/bugHunt.js';
import { unwrapPlaceholders } from '../lib/latexUtil.js';

/**
 * <mw-shape-bug-hunt> - "Quill's homework, find the slip" (Q-135b M6).
 * An authored worked solution with one line that does not follow. The
 * learner taps it, then (if authored) names the slip and types the line it
 * should have been. Practice and coach: the tap is answered at once. Assess:
 * choices are kept quietly and marked after results (showGraded).
 * Fires math:bug-found { found, named, fixed } when the hunt is over.
 */
export class MwBugHunt extends MwShapeBase {
  static properties = { ...MwShapeBase.properties, _tick: { state: true } };
  static styles = [mwBaseStyles, mwPadStyles, css`
    .title { font-family: var(--font-heading); font-weight: var(--fw-strong); color: var(--text-main); }
    .sub { font-size: 0.9rem; color: var(--text-muted); margin: 2px 0 10px; }
    ol { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
    button.ln { width: 100%; min-height: 48px; display: grid; grid-template-columns: 26px minmax(0, 1fr) auto; align-items: center; gap: 10px; text-align: left; padding: 6px 12px; border-radius: var(--radius-md); border: 3px solid var(--border-color); background: var(--bg-surface); color: var(--text-main); cursor: pointer; box-shadow: var(--press-1) var(--border-hover); font: inherit; touch-action: manipulation; }
    button.ln:not([disabled]):active { transform: translateY(3px); box-shadow: none; }
    button.ln:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    button.ln[disabled] { cursor: default; }
    button.ln.sel { border-color: var(--primary-color); background: var(--primary-light); }
    button.ln.slip { border-color: var(--mw-bad-fill); }
    button.ln.hit { border-color: var(--mw-ok-fill); }
    .n { font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.8rem; color: var(--text-muted); }
    .eq { min-width: 0; overflow-x: auto; }
    .tag { font-size: 0.75rem; font-weight: var(--fw-strong); color: var(--text-muted); }
    .step { margin-top: 12px; display: flex; flex-direction: column; gap: 8px; }
    .opts { display: flex; flex-wrap: wrap; gap: 8px; }
    .fixrow { display: flex; align-items: center; gap: 8px; padding: 4px 6px 4px 12px; }
    .fixrow math-field { flex: 1 1 auto; min-width: 0; }
  `];

  constructor() {
    super();
    this._tick = 0;
    this._pick = null;
    this._named = null;
    this._fix = '';
    this._fixSt = null;
    this._over = false;
    this._faces = new Map();
    this.mf = null;
  }

  willUpdate(ch) {
    if (ch.has('part') && this.part && !this.mf && hasFix(this.part)) {
      this.mf = createField({
        label: 'The line it should have been',
        onInput: (v) => { this._fix = v; this._emitChange(this._status()); },
        onCommit: (v) => { this._fix = v; this._tryFix(); },
        onFocus: (mf) => this.bridge?.focusField?.(mf),
      });
    }
  }

  get partDone() { return this._over; }
  /** Over on a wrong tap (P-108): done, but not a win. */
  get partMissed() { return this._over && !this._foundNow(); }
  hintField() { return this.mf; }
  _status() { return this._over ? 'correct' : this._pick ? 'partial' : 'idle'; }

  getPartResponse() { return { picked: this._pick, named: this._named, fix: this._fix, hintsUsed: 0 }; }
  setPartResponse(r) {
    this._pick = r?.picked ?? null; this._named = r?.named ?? null; this._fix = r?.fix || '';
    this.mf?.setValueQuiet(this._fix);
    this._over = this._finished();
    this.requestUpdate();
  }
  resetPart() {
    this._pick = null; this._named = null; this._fix = ''; this._fixSt = null; this._over = false; this.locked = false;
    if (this.mf) { this.mf.readOnly = false; this.mf.setValueQuiet(''); }
    this.requestUpdate();
  }
  lock() { this.locked = true; if (this.mf) this.mf.readOnly = true; this.requestUpdate(); }
  showGraded() { this.lock(); this._reveal = true; this.requestUpdate(); }

  /** Live modes answer the tap at once; assess waits. After Check (locked) a practice hunt keeps
   *  showing its verdict (P-108): it used to fall back to "Saved. You can change your tap". */
  get _shows() { return this._reveal || !this.assess; }
  _foundNow() { return Number(this._pick) === Number(this.part.bad); }
  _finished() {
    if (!this._pick) return false;
    if (!this._foundNow()) return true;
    if (hasNaming(this.part) && !this._named) return false;
    if (hasFix(this.part) && this._fixSt !== 'ok') return false;
    return true;
  }

  /** One math-span per line place: a line typed twice must not share (and blank) one node. */
  _face(latex, place = '') {
    const k = `${place}|${latex}`;
    if (!this._faces.has(k)) this._faces.set(k, mathSpan(latex));
    return this._faces.get(k);
  }

  _tap(i) {
    if (this.locked || (this._shows && this._pick && !this.assess)) return;
    this._pick = i;
    this._emitChange(this._status());
    this._check();
    this.requestUpdate();
  }

  _name(id) {
    if (this.locked || (this._shows && this._named && !this.assess)) return;
    this._named = id;
    this._emitChange(this._status());
    this._check();
    this.requestUpdate();
  }

  _tryFix() {
    if (!this.live || this.assess) { this._emitChange(this._status()); return; }
    const v = unwrapPlaceholders(this._fix || '');
    if (!v.trim()) return;
    if (this.waitMath(() => this._tryFix(), null, 'fix')) return;
    this._fixSt = fixOk(this.item, this.part, v) ? 'ok' : 'bad';
    this._check();
    this.requestUpdate();
  }

  _check() {
    if (this.assess || !this.live) return;
    if (!this._over && this._finished()) {
      if (hasFix(this.part) && this.waitMath(() => this._check(), null, 'check')) return;
      this._over = true;
      const j = judgeBug(this.item, this.part, this.getPartResponse());
      this.bridge?.event?.('math:bug-found', { found: j.found, named: j.named, fixed: j.fixed, line: Number(this._pick) });
      this.bridge?.calib?.('math-move', { move: 'bug-hunt', found: j.found, named: j.named, fixed: j.fixed, mistakeId: this.part.mistakeId ?? null });
      this._emitChange(this._status());
      const end = huntEnd(j.found, MwShapeBase.starsFor({ hintsUsed: 0, steps: 1, modelLen: 1 }));
      this.finish(end.stars, 1, { missed: end.missed });
    }
  }

  render() {
    const p = this.part;
    if (!p) return html``;
    const lines = p.lines || [];
    const shows = this._shows;
    const found = this._pick && this._foundNow();
    const over = shows && this._pick;
    return html`
      <div class="wrap"><div class="fx-layer"></div><div class="pad">
        <div class="title">${p.title ? rich(p.title, 'bt', this) : "Quill's homework"}</div>
        <div class="sub">${this._pick && !shows ? 'Saved. You can change your tap before you submit.' : 'One line does not follow from the line before it. Tap the slip.'}</div>
        <ol>${lines.map((l, i) => {
          const n = i + 1;
          const isBad = n === Number(p.bad);
          const cls = Number(this._pick) === n ? (over ? (isBad ? 'hit' : 'sel') : 'sel') : '';
          return html`<li><button class="ln ${cls} ${over && isBad ? 'slip' : ''}" ?disabled=${this.locked || (over && !this.assess)}
            aria-label="Line ${n}" aria-pressed="${Number(this._pick) === n}" @click=${() => this._tap(n)}>
            <span class="n">${n}</span><span class="eq">${this._face(l, i)}</span>
            <span class="tag">${over && isBad ? 'the slip' : Number(this._pick) === n ? 'your tap' : ''}</span></button></li>`;
        })}</ol>
        ${this._mathWaiting || this._mathFailed ? html`<div class="sub" role="status">${this.waitNote}</div>` : nothing}
        ${over && !found ? html`<div class="bubble warn" role="status">That line is fine. The slip is the marked one.${p.why ? html` ${rich(p.why, 'bw', this)}` : nothing}</div>` : nothing}
        ${found && hasNaming(p) ? html`<div class="step"><div class="title">What kind of slip is it?</div>
          <div class="opts">${p.nameOptions.map((o, i) => html`<button class="chip ${this._named === o.id ? (shows ? (o.id === p.mistakeId ? 'ok' : 'bad') : 'primary') : ''}"
            ?disabled=${this.locked || (shows && !!this._named)} @click=${() => this._name(o.id)}>${rich(o.label, `bn${i}`, this)}</button>`)}</div></div>` : nothing}
        ${!this.assess && found && hasFix(p) && (!hasNaming(p) || this._named) ? html`<div class="step"><div class="title">Write the line it should have been</div>
          <div class="mw-card fixrow">${this.mf}</div>
          ${this._fixSt === 'bad' ? html`<div class="bubble bad" role="status">Not that one yet. Compare it with the line before.</div>` : nothing}
          ${this._fixSt === 'ok' ? html`<div class="bubble ok" role="status">Yes, that is the right line.</div>` : nothing}</div>` : nothing}
        ${this.assess && this._pick && hasFix(p) ? html`<div class="step"><div class="title">Write the line it should have been</div><div class="mw-card fixrow">${this.mf}</div></div>` : nothing}
        ${this._over && found && !this.assess && p.why ? html`<div class="bubble hint" role="status">${rich(p.why, 'bw2', this)}</div>` : nothing}
        ${this._over && !this.assess && found ? this.doneTpl(2, 'Slip found!') : nothing}
      </div></div>`;
  }
}

customElements.define('mw-shape-bug-hunt', MwBugHunt);
