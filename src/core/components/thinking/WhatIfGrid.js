import { LitElement, html, svg, css, nothing } from 'lit';
import { EventBus } from '../../EventBus.js';
import { normGrid, judge, labelOf, NUMBER_PICKS, optionOf } from '../../metacog/whatIf.js';
import '../../../ui/components/MarkdownRenderer.js';
import { speakable } from '../../speakable.js';

/** P-136 item 8: a learner label (lever, output, option, ask) as maths-aware inline text. */
const md = (x) => {
  const s = labelOf(x);
  return s ? html`<markdown-renderer inline fit-math .content=${s}></markdown-renderer>` : nothing;
};
/** The same label for aria text. */
const say = (x) => speakable(labelOf(x));

/**
 * <what-if-grid> - the shared what-if grid (P-085 part A). One engine piece,
 * three hosts: math-workspace turn.grid, content-block simulation.whatIf (a
 * sim scene's pure static outcome) and content-block whatIf (no sim).
 *
 * The learner picks one change (a lever chip; pick "author": the author's
 * order, one at a time), predicts each output (number: goes up / goes down /
 * stays the same; category: stays the same / changes, then which), puts down
 * one stake for the round, and taps Show me. The reveal gives old -> new per
 * output with a tick or a cross, and the lever's authored why. Another lever
 * can be tried after that. No XP, no timer, never in a test.
 *
 * Props:
 *   grid     a grid spec (core/metacog/whatIf.js; normalised here)
 *   truths   { <leverId>: { rows: truthRows(...), params, strip? } } from the
 *            host (truthsFor). strip: [{ name, before, after }] optional
 *            "the numbers" row (maths).
 *   host     'maths' | 'sim' | 'nosim' (logged, and the Show me wording)
 *   noStake  true: no stake chip (also grid.confidence false, or no <stake-chip>)
 *   canShow  true: after a reveal, Before / After chips (the sim host shows that world)
 *   note     optional line under the tally (the host's say-so, e.g. the picture does not follow a no-sim grid)
 * Events (bubble + composed; the host logs, this element never writes):
 *   whatif-lever { leverId }
 *   whatif-done  { leverId, predictions, judged, stake, params }   one per round
 *   whatif-show  { leverId, which: 'before' | 'after', params }    canShow chips
 * Also EventBus 'whatif:done' { gridId, host, leverId, score, right, total }.
 * It never reaches into a host's shadow DOM.
 *
 * Looks (mirrored from <html data-look> onto the host; Firefox has no
 * :host-context): Quill (flat lipped chips, a lever badge, rows that flip to
 * their result), plain (a sober table, hairlines, no lips). Verdicts are an
 * icon + words + colour, never colour alone. 44 px targets, --focus-ring.
 * Reduced motion: the reveal shows at once. Tokens only.
 */

const docLook = () => {
  const l = globalThis.document?.documentElement?.getAttribute('data-look');
  return l === 'plain' || l === 'comic' ? l : 'quill';
};
const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const PICK_WORDS = { up: 'Goes up', down: 'Goes down', same: 'Stays the same', changes: 'Changes' };
const VERDICT_WORDS = { up: 'It goes up', down: 'It goes down', same: 'It stays the same', changes: 'It changes' };

// 20 x 20 glyphs: arrows for up / down, an equals bar for same, a swap for changes.
const GLYPH = {
  up: svg`<path d="M10 16V4M5 9l5-5 5 5" />`,
  down: svg`<path d="M10 4v12M5 11l5 5 5-5" />`,
  same: svg`<path d="M4 7.5h12M4 12.5h12" />`,
  changes: svg`<path d="M4 7h10l-3-3M16 13H6l3 3" />`,
  tick: svg`<path d="M4.5 10.5l3.5 3.5 7.5-8" />`,
  cross: svg`<path d="M5.5 5.5l9 9M14.5 5.5l-9 9" />`,
};
const glyph = (k) => html`<svg class="g" viewBox="0 0 20 20" aria-hidden="true">${GLYPH[k]}</svg>`;
// The lever badge: a small lever on a pivot.
const LEVER = html`<svg class="badge-g" viewBox="0 0 24 24" aria-hidden="true"><path class="lv-base" d="M5 19h14" /><path class="lv-rod" d="M12 18L17 6" /><circle class="lv-ball" cx="17.4" cy="5.2" r="2.6" /></svg>`;

export class WhatIfGrid extends LitElement {
  static properties = {
    grid: { attribute: false },
    truths: { attribute: false },
    host: { type: String },
    noStake: { type: Boolean },
    canShow: { type: Boolean },
    note: { type: String },
    look: { type: String, state: true },
    _lever: { state: true },
    _preds: { state: true },
    _stake: { state: true },
    _shown: { state: true },
    _done: { state: true },
    _showing: { state: true },
  };

  static styles = css`
    :host { display: block; container-type: inline-size; color: var(--text-main); font-family: var(--font-family); }
    .wi {
      display: flex; flex-direction: column; gap: var(--space-3);
      padding: var(--space-3) var(--space-4); border-radius: var(--radius-lg);
      background: var(--bg-panel); border: 2px solid var(--border-color); box-shadow: var(--press-1) var(--border-hover);
    }
    .head { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
    .badge {
      display: inline-flex; align-items: center; gap: 6px; padding: 4px 12px 4px 8px; border-radius: var(--radius-pill);
      background: var(--primary-light); color: var(--primary-text); font-family: var(--font-heading);
      font-weight: var(--fw-heavy); font-size: 0.82rem; letter-spacing: 0.04em; text-transform: uppercase;
    }
    .badge-g { width: 20px; height: 20px; flex: none; }
    .lv-base, .lv-rod { stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; fill: none; }
    .lv-ball { fill: currentColor; }
    .ask { margin: 0; font-size: 1.05rem; line-height: 1.4; font-weight: var(--fw-medium, 600); }
    .k { margin: 0; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.8125rem; letter-spacing: 0.05em; text-transform: uppercase; color: var(--text-muted); }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; }
    button { font: inherit; touch-action: manipulation; }
    .chip {
      min-height: 44px; padding: 6px 16px; border-radius: var(--radius-pill); cursor: pointer;
      display: inline-flex; align-items: center; gap: 6px;
      border: 2px solid var(--border-hover); background: var(--bg-surface); color: var(--text-main);
      font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: 0.95rem; line-height: 1.2;
      box-shadow: 0 3px 0 var(--border-hover); text-align: start;
    }
    .chip:active:not([disabled]) { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    .chip:focus-visible, .go:focus-visible, .lever-card:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset, 2px); }
    .chip[aria-pressed="true"] { background: var(--primary-light); border-color: var(--primary-color); box-shadow: 0 3px 0 var(--primary-color); color: var(--primary-text); }
    .chip[disabled] { cursor: default; }
    .chip[disabled][aria-pressed="false"] { opacity: 0.55; }
    .chip .g, .verdict .g, .go .g, .change .g { width: 18px; height: 18px; flex: none; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
    .chip.done { box-shadow: none; border-style: dashed; color: var(--text-soft); }
    .score { font-size: 0.8125rem; color: var(--text-muted); font-weight: var(--fw-strong); }

    .lever-card {
      display: flex; align-items: center; gap: var(--space-2); padding: 10px 14px; border-radius: var(--radius-md);
      background: var(--primary-light); border: 2px solid var(--primary-color); color: var(--text-main);
      font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.02rem;
    }
    .lever-card .n { color: var(--primary-text); font-size: 0.8125rem; font-weight: var(--fw-heavy); white-space: nowrap; }

    .numbers { display: flex; flex-direction: column; gap: 6px; }
    .nums { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .num {
      min-width: 2.6em; padding: 4px 10px; border-radius: var(--radius-sm); text-align: center;
      background: var(--bg-surface); border: 2px solid var(--border-color); font-family: var(--font-heading);
      font-weight: var(--fw-heavy); font-variant-numeric: tabular-nums;
    }
    .num.moved { border-color: var(--accent-blue); color: var(--accent-blue); }
    .nums .to { color: var(--text-muted); font-weight: var(--fw-heavy); padding: 0 2px; }

    .rows { display: flex; flex-direction: column; gap: var(--space-2); }
    .row {
      display: grid; grid-template-columns: minmax(9rem, 1fr) auto; gap: var(--space-2) var(--space-3); align-items: center;
      padding: 10px 12px; border-radius: var(--radius-md); background: var(--bg-surface); border: 2px solid var(--border-color);
    }
    .row .name { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .row .name strong { font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1rem; }
    .row .now { font-size: 0.86rem; color: var(--text-muted); font-variant-numeric: tabular-nums; }
    .row .chips { justify-content: flex-end; }
    .row .to-pick { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    .row .to-pick .k { margin-right: 4px; }
    .row.right { background: var(--success-bg); border-color: var(--success-text); }
    .row.wrong { background: var(--error-bg); border-color: var(--error-text); }
    .result { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; text-align: end; }
    .change { font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.1rem; font-variant-numeric: tabular-nums; display: inline-flex; align-items: center; gap: 6px; }
    .change .old { color: var(--text-muted); }
    .change .arrow { color: var(--text-muted); display: inline-flex; }
    .change .arrow .g { width: 20px; height: 20px; }
    .verdict { display: inline-flex; align-items: center; gap: 4px; font-weight: var(--fw-heavy); font-size: 0.88rem; }
    .row.right .verdict { color: var(--success-text); }
    .row.wrong .verdict { color: var(--error-text); }
    .yours { font-size: 0.82rem; color: var(--text-soft); }
    .row.flip { animation: flip 420ms cubic-bezier(0.2, 0.7, 0.3, 1) both; }
    @keyframes flip {
      0% { transform: perspective(700px) rotateX(-70deg); opacity: 0; }
      70% { transform: perspective(700px) rotateX(8deg); opacity: 1; }
      100% { transform: none; opacity: 1; }
    }

    .go {
      align-self: flex-start; min-height: 48px; padding: 8px 22px; border-radius: 14px; cursor: pointer;
      display: inline-flex; align-items: center; gap: 8px; border: 2px solid var(--primary-hover, var(--primary-color));
      background: var(--primary-color); color: var(--on-primary);
      font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1rem; box-shadow: 0 4px 0 var(--primary-hover, var(--primary-color));
    }
    .go:active:not([disabled]) { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    .go[disabled] { opacity: 0.45; cursor: default; box-shadow: none; }
    .why { padding: 10px 14px; border-radius: var(--radius-md); background: var(--info-bg); color: var(--text-main); line-height: 1.5; border-left: 4px solid var(--info-text); }
    .sum { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); }
    .tally { font-family: var(--font-heading); font-weight: var(--fw-heavy); }
    .surprise { color: var(--text-soft); font-size: 0.92rem; }
    .err { color: var(--text-muted); font-size: 0.9rem; }

    @container (max-width: 520px) {
      .wi { padding: var(--space-3); }
      .row { grid-template-columns: 1fr; }
      .row .chips { justify-content: flex-start; }
      .result { align-items: flex-start; text-align: start; }
      .chip { padding: 6px 12px; font-size: 0.9rem; }
    }

    /* Plain: a sober table. Hairlines, no lips, no travel, body font. */
    :host([data-look="plain"]) .wi { border-width: 1px; border-radius: var(--radius-sm); box-shadow: none; border-top: 3px solid var(--primary-color); }
    :host([data-look="plain"]) .badge { background: transparent; padding: 0; border-radius: 0; color: var(--text-soft); font-family: var(--font-family); letter-spacing: 0.08em; }
    :host([data-look="plain"]) .chip, :host([data-look="plain"]) .go {
      box-shadow: none; border-width: 1px; border-radius: var(--radius-sm); font-family: var(--font-family); font-weight: var(--fw-medium, 600); transition: none;
    }
    :host([data-look="plain"]) .chip:active:not([disabled]), :host([data-look="plain"]) .go:active:not([disabled]) { transform: none; }
    :host([data-look="plain"]) .chip[aria-pressed="true"] { box-shadow: inset 0 0 0 1px var(--primary-color); }
    :host([data-look="plain"]) .row { border-width: 0 0 1px; border-radius: 0; background: transparent; padding: 10px 4px; }
    :host([data-look="plain"]) .row.right, :host([data-look="plain"]) .row.wrong { background: transparent; border-color: var(--border-color); }
    :host([data-look="plain"]) .row.right { box-shadow: inset 3px 0 0 var(--success-text); padding-left: 12px; }
    :host([data-look="plain"]) .row.wrong { box-shadow: inset 3px 0 0 var(--error-text); padding-left: 12px; }
    :host([data-look="plain"]) .row .name strong, :host([data-look="plain"]) .lever-card, :host([data-look="plain"]) .change, :host([data-look="plain"]) .tally, :host([data-look="plain"]) .num { font-family: var(--font-family); }
    :host([data-look="plain"]) .k { font-family: var(--font-family); letter-spacing: 0.08em; }
    :host([data-look="plain"]) .lever-card { border-width: 1px; border-radius: var(--radius-sm); background: transparent; }
    :host([data-look="plain"]) .num { border-width: 1px; }
    :host([data-look="plain"]) .why { border-radius: 0; background: transparent; border-left-width: 2px; }
    :host([data-look="plain"]) .row.flip { animation: fade 260ms ease-out both; }
    @keyframes fade { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }

    @media (prefers-reduced-motion: reduce) {
      .row.flip, :host([data-look="plain"]) .row.flip { animation: none; }
      .chip:active:not([disabled]), .go:active:not([disabled]) { transform: none; }
    }
  `;

  constructor() {
    super();
    this.grid = null;
    this.truths = {};
    this.host = 'maths';
    this.noStake = false;
    this.canShow = false;
    this.look = docLook();
    this._g = normGrid(null);
    this._lever = null;
    this._preds = {};
    this._stake = null;
    this._shown = false;
    this._done = {};
    this._showing = 'after';
    this._onLook = () => this._setLook(docLook());
  }

  connectedCallback() {
    super.connectedCallback();
    this._setLook(docLook());
    EventBus.on('look:changed', this._onLook);
  }

  disconnectedCallback() {
    EventBus.off('look:changed', this._onLook);
    super.disconnectedCallback();
  }

  _setLook(look) {
    this.look = look;
    if (this.getAttribute('data-look') !== look) this.setAttribute('data-look', look);
  }

  willUpdate(ch) {
    if (ch.has('grid')) {
      this._g = normGrid(this.grid);
      this._done = {};
      this._resetRound(this._g.pick === 'author' ? (this._g.levers[0]?.id ?? null) : null);
    }
  }

  _resetRound(leverId) {
    this._lever = leverId;
    this._preds = {};
    this._stake = null;
    this._shown = false;
    this._showing = 'after';
  }

  get _askStake() {
    return !this.noStake && this._g.confidence && !!customElements.get('stake-chip');
  }

  _emit(name, detail) { this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail })); }

  _pickLever(id) {
    if (this._shown && this._lever === id) return;
    this._resetRound(id);
    this._emit('whatif-lever', { leverId: id });
  }

  _predict(outputId, pick) {
    if (this._shown) return;
    const o = this._g.outputs.find((x) => x.id === outputId);
    const cur = this._preds[outputId];
    // A category with options keeps its picked value while "changes" stays on.
    const next = o?.kind === 'category' && o.options.length && pick === 'changes'
      ? { pick, value: cur && typeof cur === 'object' && cur.pick === 'changes' ? cur.value : null }
      : pick;
    this._preds = { ...this._preds, [outputId]: next };
  }

  _pickValue(outputId, value) {
    if (this._shown) return;
    this._preds = { ...this._preds, [outputId]: { pick: 'changes', value } };
  }

  _complete() {
    return this._g.outputs.every((o) => {
      const p = this._preds[o.id];
      if (p == null) return false;
      if (typeof p === 'object') return p.pick !== 'changes' || p.value != null;
      return true;
    });
  }

  _reveal() {
    if (!this._lever || this._shown || !this._complete() || (this._askStake && this._stake == null)) return;
    const t = this.truths?.[this._lever];
    if (!t?.rows?.length) return;
    const lever = this._g.levers.find((l) => l.id === this._lever);
    const judged = judge(this._g, lever, t.rows, this._preds);
    this._shown = true;
    this._done = { ...this._done, [this._lever]: judged };
    this._emit('whatif-done', { leverId: this._lever, predictions: { ...this._preds }, judged, stake: this._stake, params: t.params ?? null });
    EventBus.emit('whatif:done', { gridId: this._g.id, host: this.host, leverId: this._lever, score: judged.score, right: judged.right, total: judged.total });
    this.updateComplete.then(() => this.renderRoot?.querySelector('.sum')?.scrollIntoView?.({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' }));
  }

  _show(which) {
    if (!this._shown || which === this._showing) return;
    this._showing = which;
    const t = this.truths?.[this._lever];
    this._emit('whatif-show', { leverId: this._lever, which, params: which === 'after' ? t?.params ?? null : null });
  }

  _nextAuthor() {
    const ids = this._g.levers.map((l) => l.id);
    const next = ids.find((id) => !this._done[id]);
    if (next) this._pickLever(next);
  }

  /* ------------------------------------------------------------ render */

  _leverTpl() {
    const g = this._g;
    if (g.pick === 'author') {
      const lever = g.levers.find((l) => l.id === this._lever);
      if (!lever) return nothing;
      const i = g.levers.indexOf(lever);
      return html`<div class="lever-card" role="note" aria-label=${g.levers.length > 1 ? `${say(lever.label)}. Change ${i + 1} of ${g.levers.length}` : say(lever.label)}><span>${md(lever.label)}</span>
        ${g.levers.length > 1 ? html`<span class="n">Change ${i + 1} of ${g.levers.length}</span>` : nothing}</div>`;
    }
    const picking = !this._lever;
    const others = g.levers.filter((l) => l.id !== this._lever);
    if (!picking && !this._shown) {
      const lever = g.levers.find((l) => l.id === this._lever);
      return html`<div class="lever-card" role="note" aria-label=${say(lever?.label)}><span>${md(lever?.label)}</span></div>
        ${others.length ? html`<div class="chips" role="group" aria-label="Pick a different change">
          ${others.map((l) => html`<button class="chip done" aria-label=${say(l.label)} @click=${() => this._pickLever(l.id)}>${md(l.label)}</button>`)}</div>` : nothing}`;
    }
    if (picking) {
      return html`<p class="k" id="wl">Pick one change</p>
        <div class="chips" role="group" aria-labelledby="wl">
          ${g.levers.map((l) => html`<button class="chip" aria-pressed="false" aria-label=${this._leverSay(l)} @click=${() => this._pickLever(l.id)}>${md(l.label)}${this._doneScore(l.id)}</button>`)}
        </div>`;
    }
    const lever = g.levers.find((l) => l.id === this._lever);
    return html`<div class="lever-card" role="note" aria-label=${say(lever?.label)}><span>${md(lever?.label)}</span></div>`;
  }

  /** Accessible name of a lever chip: the speakable label, plus the score once tried. */
  _leverSay(l) {
    const j = this._done[l.id];
    return j ? `${say(l.label)}, ${j.right} of ${j.total} right` : say(l.label);
  }

  _doneScore(id) {
    const j = this._done[id];
    return j ? html`<span class="score">${j.right}/${j.total}</span>` : nothing;
  }

  _numbersTpl(t) {
    const strip = t?.strip;
    if (!Array.isArray(strip) || !strip.length) return nothing;
    const after = this._shown && this._showing === 'after';
    return html`<div class="numbers"><p class="k">${after ? 'The numbers now' : 'The numbers'}</p>
      <div class="nums">${strip.map((x) => {
        const moved = after && x.after !== x.before;
        return html`<span class="num ${moved ? 'moved' : ''}" aria-label="${moved ? `${x.before} becomes ${x.after}` : `${after ? x.after : x.before}`}">${after ? x.after : x.before}</span>`;
      })}</div></div>`;
  }

  _rowTpl(o, i, t) {
    const truth = t?.rows?.find((r) => r.outputId === o.id);
    const p = this._preds[o.id];
    const pick = p && typeof p === 'object' ? p.pick : p;
    const val = p && typeof p === 'object' ? p.value : null;
    const name = md(o.label);
    const nameSay = say(o.label);
    const nowTxt = truth ? truth.beforeText : '';
    if (this._shown && truth) {
      const r = this._done[this._lever]?.results.find((x) => x.outputId === o.id);
      const ok = !!r?.right;
      const yours = pick === 'changes' && val != null ? html`${PICK_WORDS.changes}, to ${md(optionOf(o, val)?.label ?? String(val))}` : PICK_WORDS[pick] ?? '';
      return html`<div class="row ${ok ? 'right' : 'wrong'} flip" style="animation-delay:${i * 120}ms">
        <div class="name"><strong>${name}</strong><span class="yours">You said: ${yours}</span></div>
        <div class="result">
          <span class="change" aria-label="${truth.beforeText} becomes ${truth.afterText}"><span class="old">${truth.beforeText}</span><span class="arrow">${glyph('changes' === truth.verdict ? 'changes' : truth.verdict === 'same' ? 'same' : truth.verdict)}</span><span>${truth.afterText}</span></span>
          <span class="verdict">${glyph(ok ? 'tick' : 'cross')}${ok ? 'You called it' : VERDICT_WORDS[truth.verdict] ?? 'Not quite'}</span>
        </div>
      </div>`;
    }
    const picks = o.kind === 'category' ? ['same', 'changes'] : NUMBER_PICKS;
    const opts = o.kind === 'category' && pick === 'changes' ? o.options.filter((x) => !truth || String(x.id) !== String(optionOf(o, truth.before)?.id)) : [];
    return html`<div class="row" role="group" aria-label="${nameSay}">
      <div class="name"><strong>${name}</strong>${nowTxt ? html`<span class="now">Now: ${nowTxt}</span>` : nothing}</div>
      <div class="chips">
        ${picks.map((k) => html`<button class="chip" aria-pressed="${pick === k ? 'true' : 'false'}" @click=${() => this._predict(o.id, k)}>${glyph(k)}${PICK_WORDS[k]}</button>`)}
      </div>
      ${opts.length ? html`<div class="to-pick" role="group" aria-label="${nameSay}: changes to"><span class="k">To</span>
        ${opts.map((x) => html`<button class="chip" aria-pressed="${val === x.id ? 'true' : 'false'}" aria-label=${say(x.label)} @click=${() => this._pickValue(o.id, x.id)}>${md(x.label)}</button>`)}</div>` : nothing}
    </div>`;
  }

  _afterTpl() {
    const g = this._g;
    const j = this._done[this._lever];
    const lever = g.levers.find((l) => l.id === this._lever);
    const why = labelOf(lever?.why);
    const left = g.levers.filter((l) => !this._done[l.id]);
    const surprised = j && j.right < j.total && this._stake >= 2;
    return html`
      ${why ? html`<div class="why"><markdown-renderer .content=${why}></markdown-renderer></div>` : nothing}
      <div class="sum" role="status">
        <span class="tally">${j ? `${j.right} of ${j.total} right` : ''}</span>
        ${surprised ? html`<span class="surprise">${this._stake >= 3 ? 'You were sure' : 'You thought so'}, so this one is a Surprise. It will come back later.</span>` : nothing}
      </div>
      ${this.note ? html`<p class="err">${this.note}</p>` : nothing}
      ${this.canShow ? html`<div class="chips" role="group" aria-label="Show in the picture">
        <button class="chip" aria-pressed="${this._showing === 'before' ? 'true' : 'false'}" @click=${() => this._show('before')}>Before</button>
        <button class="chip" aria-pressed="${this._showing === 'after' ? 'true' : 'false'}" @click=${() => this._show('after')}>After</button></div>` : nothing}
      ${left.length ? (g.pick === 'author'
        ? html`<button class="go" @click=${() => this._nextAuthor()}>Next change</button>`
        : html`<p class="k" id="wa">Try another change</p><div class="chips" role="group" aria-labelledby="wa">
            ${left.map((l) => html`<button class="chip" aria-pressed="false" aria-label=${say(l.label)} @click=${() => this._pickLever(l.id)}>${md(l.label)}</button>`)}</div>`) : nothing}`;
  }

  render() {
    const g = this._g;
    if (!g.levers.length || !g.outputs.length) return nothing;
    const t = this._lever ? this.truths?.[this._lever] : null;
    const ready = this._complete();
    const needStake = this._askStake && this._stake == null;
    const runWord = this.host === 'sim' ? 'Run it' : 'Show me';
    return html`
      <section class="wi" aria-label="What if">
        <div class="head">
          <span class="badge">${LEVER}What if...?</span>
          ${g.ask ? html`<p class="ask">${md(g.ask)}</p>` : nothing}
        </div>
        ${this._leverTpl()}
        ${this._lever && t?.error ? html`<p class="err">This one could not be worked out.</p>` : nothing}
        ${this._lever && !t?.error ? html`
          ${this._numbersTpl(t)}
          ${this._shown ? nothing : html`<p class="k">What happens to each?</p>`}
          <div class="rows">${g.outputs.map((o, i) => this._rowTpl(o, i, t))}</div>
          ${!this._shown && ready && this._askStake ? html`<stake-chip compact .label=${'How sure are you?'} .value=${this._stake}
            @stake-chosen=${(e) => { e.stopPropagation(); this._stake = e.detail.level; }}></stake-chip>` : nothing}
          ${this._shown ? this._afterTpl() : html`<button class="go" ?disabled=${!ready || needStake} @click=${() => this._reveal()}>${runWord}</button>`}
        ` : nothing}
      </section>`;
  }
}

if (!customElements.get('what-if-grid')) customElements.define('what-if-grid', WhatIfGrid);
