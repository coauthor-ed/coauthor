/**
 * sequence-order@1 - Drag-to-reorder list question.
 *
 * Students put items into the correct sequential order. Each row has Move up
 * and Move down buttons, which work on touch, mouse and keyboard. Dragging a
 * row and the keyboard's select-then-place (Enter/Space) also work, but HTML5
 * drag does not fire on touch screens, so the buttons are the main control.
 * (HLD Appendix C.9)
 *
 * Thinking fields (P-045 S1, all optional and additive; an item without them
 * renders, responds and scores exactly as before). The logic is pure, in
 * core/metacog/chainOrder.js; this file only draws and wires it.
 *   decoys     cards that do not belong, mixed in; each row gets a Set aside
 *              button, set-aside cards sit in a "Does not belong" tray with
 *              Bring back. Response { order, out }. Active in assess too.
 *   rateBefore / rateAfter  5-tap understanding rating (<understand-rate>),
 *              before the list and after the verdict; never scored; a drop is
 *              shown as normal. Lesson only.
 *   cardBeat   placing or moving a card seeks this item's own companion sim
 *              (QuestionBase's this._simScene) to the card's beat. Lesson only.
 *   teach      teach-Quill: <teach-quill> is the build UI, the items and
 *              decoys are its links. Lesson only (assess: the plain list).
 *
 * Check and teach-Quill: the shell's Check is ALWAYS available and grades the
 * chain as it stands (order + no decoys), whether or not Quill was asked.
 * Asking Quill is the learner's own test drive and is never a gate; the hint
 * under the build says so.
 *
 * Events (lesson ctx.logCalibration only; no ctx or previewOnly: no writes):
 *   rate   { questionId, phase: 'before'|'after', value }  before: once at
 *          Check (the last tap); after: on the first tap (the row then locks)
 *   chain  { chainId, step: 'quiz'|'retake', links, passed, total } per ask
 */
import { QuestionBase } from '../../../../core/components/QuestionBase.js';
import { PRNG } from '../../../../core/PRNG.js';
import { A11yAnnouncer } from '../../../../core/A11yAnnouncer.js';
import { html, css, svg, nothing } from 'lit';
import '../../../../ui/components/MarkdownRenderer.js';
import { btn3dStyles, feedbackAnimStyles } from '../../../../ui/sharedStyles.js';
import {
  cardsOf, decoysOf, featuresOf, splitResponse, responseOf, scoreChain, restoreSplit,
  setAside, bringBack, rateData, rateDropped, DROP_NOTE, beatFor, seekScene, teachChain, teachSplit, chainData,
} from '../../../../core/metacog/chainOrder.js';
import { EventBus } from '../../../../core/EventBus.js';
import { HOLD_EVENT, HOLD_ASK } from '../../../../core/components/QuestionExplanation.js';
import { showsAnswerKey } from '../../../../core/metacog/mcqThinking.js';

const t = (v) => (v == null ? '' : typeof v === 'string' ? v : (v.en ?? ''));

// Set aside: a card dropping into an open tray. Bring back: it rising out.
const icOut = svg`<svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 3v8.5M7.5 8.5 11 12l3.5-3.5"/><path d="M3.5 13.5v3.2c0 .9.7 1.6 1.6 1.6h11.8c.9 0 1.6-.7 1.6-1.6v-3.2"/><path d="M3.5 13.5h4l1 1.8h5l1-1.8h4"/></svg>`;
const icBack = svg`<svg width="20" height="20" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 13V4.5M7.5 8 11 4.5 14.5 8"/><path d="M3.5 13.5v3.2c0 .9.7 1.6 1.6 1.6h11.8c.9 0 1.6-.7 1.6-1.6v-3.2"/></svg>`;
const icTray = svg`<svg width="24" height="24" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 12.5 5.6 5.4c.2-.6.7-.9 1.3-.9h8.2c.6 0 1.1.3 1.3.9l2.1 7.1"/><path d="M3.5 12.5v4.2c0 .9.7 1.6 1.6 1.6h11.8c.9 0 1.6-.7 1.6-1.6v-4.2"/><path d="M3.5 12.5h4l1 1.8h5l1-1.8h4"/></svg>`;
// The drop note: a small lamp (trying it shows what was missing).
const icNote = svg`<svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 15.5c0-1.6-.7-2.4-1.6-3.5A5.4 5.4 0 1 1 15.6 12c-.9 1.1-1.6 1.9-1.6 3.5"/><path d="M8.3 18h5.4M9.3 20.5h3.4"/></svg>`;

export class SequenceOrder extends QuestionBase {
  static styles = [btn3dStyles, feedbackAnimStyles,
    QuestionBase.styles,
    css`
      /* .input-row is a flex row: without this the hints sit beside the list. */
      .seq-wrap { flex: 1 1 100%; min-width: 0; }
      .sequence-list { max-width: 40rem; list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 8px; }
      .seq-item {
        position: relative;
        display: flex; align-items: center; gap: 10px;
        padding: 10px 10px 10px 14px;
        border: 2px solid var(--border-color);
        border-radius: var(--radius-xs);
        background: var(--bg-surface);
        cursor: grab;
        transition: background 0.2s, border-color 0.2s, box-shadow 0.2s, opacity 0.15s;
        user-select: none;
      }
      .seq-item.is-just-moved {
        border-color: var(--primary-color);
        background: var(--primary-light);
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary-color) 18%, transparent);
        z-index: 2;
      }
      @media (prefers-reduced-motion: reduce) {
        .seq-item { transition: none; }
      }
      .seq-item:focus { outline: 3px solid var(--primary-color); }
      .seq-item[aria-grabbed="true"] { opacity: 0.5; border-color: var(--primary-color); }
      .seq-item.drag-over { border-color: var(--primary-color); background: var(--primary-light); }
      .seq-item.correct-mark { border-color: var(--success-text); background: var(--success-bg); cursor: default; }
      .seq-item.incorrect-mark { border-color: var(--error-text); background: var(--error-bg); cursor: default; }
      /* A drag cue only means something where dragging works. */
      .drag-handle { display: none; color: var(--text-muted); font-size: 1.2rem; cursor: grab; flex: none; line-height: 0; }
      .drag-handle svg { width: 0.7em; height: 1.2em; display: block; }
      .item-text { flex: 1; min-width: 0; }
      .seq-moves { display: flex; gap: var(--space-2); flex: none; }
      .btn-3d.seq-btn {
        width: 40px; height: 40px; padding: 0;
        border-radius: var(--radius-sm);
        touch-action: manipulation;
      }
      .keyboard-hint { font-size: 0.75rem; color: var(--text-muted); margin-top: 8px; }
      .fine-pointer-hint { display: none; }
      @media (pointer: fine) {
        .drag-handle { display: inline-flex; align-items: center; }
        .fine-pointer-hint { display: block; margin-top: 2px; }
      }
      .correct-order-answer {
        margin-top: 10px;
        padding: 10px 14px;
        background: var(--bg-surface);
        border: 1px solid var(--border-color);
        border-left: 4px solid var(--success-text);
        border-radius: var(--radius-xs);
        font-size: 0.9rem;
        line-height: 1.5;
      }
      .correct-order-answer strong { color: var(--success-text); }

      /* ---- decoys: Set aside on each row, the "Does not belong" tray ---- */
      .with-out .btn-3d.seq-btn { width: 44px; height: 44px; }
      .with-out .seq-moves { gap: 6px; margin-left: auto; }
      /* Narrow: the three controls wrap under the text instead of squeezing it. */
      .with-out .seq-item { flex-wrap: wrap; row-gap: var(--space-2); }
      .with-out .item-text { flex: 1 1 13rem; }
      .btn-3d.seq-btn.seq-out { color: var(--text-muted); border-style: dashed; }
      .btn-3d.seq-btn.seq-out:hover:not(:disabled) { color: var(--text-main); }
      .seq-empty { padding: var(--space-3); text-align: center; color: var(--text-muted); border: 2px dashed var(--border-color); border-radius: var(--radius-xs); }
      .out-tray {
        max-width: 40rem; margin-top: var(--space-3); padding: var(--space-3);
        background: var(--bg-base); border: 2px dashed var(--border-color); border-radius: var(--radius-lg);
      }
      .out-head { display: flex; align-items: center; gap: var(--space-2); margin: 0 0 var(--space-2); color: var(--text-muted); }
      .out-head h4 { margin: 0; flex: 1 1 auto; font-family: var(--font-heading); font-size: 1rem; font-weight: var(--fw-strong); color: var(--text-main); }
      .out-count {
        min-width: 28px; height: 28px; display: inline-grid; place-items: center; padding: 0 8px; border-radius: var(--radius-pill);
        background: var(--bg-panel-2, var(--bg-panel)); color: var(--text-main); font-weight: var(--fw-heavy); font-size: var(--fs-small);
      }
      .out-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); }
      .out-card {
        display: flex; align-items: center; gap: var(--space-2); padding: 6px 6px 6px 12px;
        background: var(--bg-panel-2, var(--bg-panel)); color: var(--text-soft, var(--text-main));
        border: 2px solid var(--border-color); border-radius: var(--radius-xs);
      }
      .out-card .item-text { line-height: 1.35; }
      .btn-3d.bring { min-height: 44px; padding: 0 14px 0 10px; font-size: 14px; border-radius: var(--radius-pill); flex: none; white-space: nowrap; }
      .out-empty { margin: 0; color: var(--text-muted); font-size: 0.9rem; line-height: 1.4; }
      .out-card.correct-mark { border-color: var(--success-text); background: var(--success-bg); color: var(--text-main); }
      .out-card.incorrect-mark { border-color: var(--error-text); background: var(--error-bg); color: var(--text-main); }
      .out-verdict { flex: none; font-size: var(--fs-small); font-weight: var(--fw-strong); padding-right: 6px; }
      .not-belong { margin-top: 6px; font-size: 0.9rem; line-height: 1.5; color: var(--text-soft, var(--text-main)); }
      .nb-list { margin: 2px 0 0; padding-left: 1.2em; }

      /* ---- the understanding rating + the drop note -------------------- */
      .rate-box {
        max-width: 40rem; margin: 0 0 var(--space-3); padding: var(--space-3);
        background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
        box-shadow: var(--press-1) var(--lip-color);
      }
      .rate-box.after { margin: var(--space-4) 0 0; }
      .rate-cmp { margin: var(--space-2) 0 0; font-size: 0.9rem; color: var(--text-soft, var(--text-main)); }
      .rate-drop {
        display: flex; gap: var(--space-2); align-items: flex-start; margin: var(--space-2) 0 0; padding: var(--space-2) var(--space-3);
        background: var(--primary-light); color: var(--text-main); border-radius: var(--radius-md); line-height: 1.4; font-size: 0.95rem;
      }
      .rate-drop svg { flex: none; color: var(--primary-color); margin-top: 1px; }

      /* ---- teach-Quill build ------------------------------------------- */
      .teach-hint { max-width: 40rem; }

      /* plain: fine rules, no lip, sober */
      :host([data-look="plain"]) .out-tray { border: 1px solid var(--border-color); border-top: 2px solid var(--text-muted); border-radius: 0 0 var(--radius-sm) var(--radius-sm); background: var(--bg-sunken, var(--bg-base)); }
      :host([data-look="plain"]) .out-head h4 { font-family: var(--font-family); font-weight: var(--fw-medium, 600); font-size: 0.95rem; letter-spacing: 0.02em; }
      :host([data-look="plain"]) .out-count { border-radius: var(--radius-xs, 3px); background: transparent; border: 1px solid var(--border-color); font-weight: var(--fw-medium, 600); }
      :host([data-look="plain"]) .out-card { border-width: 1px; border-radius: var(--radius-sm); background: var(--bg-surface); }
      :host([data-look="plain"]) .btn-3d.bring { border-radius: var(--radius-sm); }
      :host([data-look="plain"]) .seq-empty { border-width: 1px; }
      :host([data-look="plain"]) .rate-box { box-shadow: none; border-width: 1px; border-left: 2px solid var(--primary-color); border-radius: var(--radius-sm); background: var(--bg-surface); }
      :host([data-look="plain"]) .rate-drop { background: transparent; border-left: 2px solid var(--primary-color); border-radius: 0; padding: var(--space-1) var(--space-3); }

      /* comic: ink panels */
      :host([data-look="comic"]) .out-tray { background: var(--comic-paper); border: var(--comic-ink-w) dashed var(--comic-ink); border-radius: 4px; }
      :host([data-look="comic"]) .out-head, :host([data-look="comic"]) .out-head h4 { color: var(--comic-text); font-family: var(--comic-font-letter); }
      :host([data-look="comic"]) .out-count { background: var(--comic-caption-fill); color: var(--comic-caption-ink); border: var(--comic-ink-w-thin) solid var(--comic-ink); }
      :host([data-look="comic"]) .out-card { background: var(--comic-paper); color: var(--comic-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 4px; }
      :host([data-look="comic"]) .out-empty { color: var(--comic-text-soft, var(--comic-text)); }
      :host([data-look="comic"]) .rate-box { background: var(--comic-paper); color: var(--comic-text); border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: 4px 5px 0 var(--comic-shadow); }
      :host([data-look="comic"]) .rate-cmp { color: var(--comic-text); font-family: var(--comic-font-letter); }
      :host([data-look="comic"]) .rate-drop { background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w-thin) solid var(--comic-bubble-line); font-family: var(--comic-font-letter); }
      :host([data-look="comic"]) .rate-drop svg { color: var(--comic-ink); }
    `,
  ];

  static schema = {
    $id: 'sequence-order@1',
    type: 'object',
    required: ['id', 'type', 'stem', 'items', 'correctOrder'],
    properties: {
      stem: { type: 'object', minProperties: 1 },
      items: { type: 'array', minItems: 2, items: { type: 'object', required: ['id', 'text'] } },
      correctOrder: { type: 'array', items: { type: 'string' } },
      // P-045 S1: cards that do not belong, mixed in (seeded shuffle). Each
      // can be set aside to a "Does not belong" tray and brought back.
      // Response { order: [kept ids], out: [set-aside ids] }; correct iff
      // order === correctOrder AND every decoy is out. Active in assess too.
      decoys: { type: 'array', items: { type: 'object', required: ['id', 'text'] } },
      // P-045 S1: 5-tap understanding rating before the list / after the
      // verdict ({ en } = the question). Never scored; a lower rating after
      // is shown as normal. Logs `rate`. Lesson only.
      rateBefore: { type: 'object', minProperties: 1 },
      rateAfter: { type: 'object', minProperties: 1 },
      // P-045 S1: { <itemId or decoyId>: <beat, whole number >= 0> }. Placing
      // or moving that card seeks this item's own companion sim (works with
      // simulation.role "setup") to that beat. Lesson only.
      cardBeat: { type: 'object', additionalProperties: { type: 'integer', minimum: 0 } },
      // P-045 S1: teach-Quill. The items + decoys are the chain links and
      // <teach-quill> is the build UI. quiz items: { id, question, needs:[ids],
      // inOrder?, right, wrong, missingNote?, orderNote? } (core/metacog/
      // teachQuill.js). The shell's Check is always available and grades the
      // chain as built so far (order + no decoys); asking Quill is never a
      // gate. Logs `chain` per ask. Lesson only: in assess, the plain list.
      teach: {
        type: 'object', required: ['quiz'],
        properties: {
          ask: { type: 'object' }, prompt: { type: 'object' },
          quiz: { type: 'array', minItems: 1, items: { type: 'object', required: ['id', 'question', 'needs', 'right', 'wrong'] } },
        },
      },
    },
  };

  init(data, prng, ctx) {
    this._data = data;
    const isPrng = prng && typeof prng.shuffle === 'function';
    this._prng = isPrng ? prng : null;
    this._ctx = isPrng ? (ctx || null) : (prng || null);
    // TestEngine passes a PRNG (and stamps hideHints): assess.
    this._f = featuresOf(data, { assess: isPrng, preview: !!this._ctx?.previewOnly });
    this._split = splitResponse(data, this._f);
    // Start in shuffled order, deterministically if a seeded PRNG was passed by the engine.
    this._order = this._f.decoys ? cardsOf(data) : [...(data.items || [])];
    this._out = [];
    this._shuffle();
    this._dragSrcIdx = null;
    this._selectedIdx = null;
    this._rate = { before: null, after: null };
    this._chain = [];
    this._teachChain = this._f.teach ? teachChain(data) : null;
    if (this._f.teach) import('../../../../core/components/thinking/TeachQuill.js');
    if (this._f.rateBefore || this._f.rateAfter) import('../../../../core/components/thinking/UnderstandRate.js');
  }

  // P-138 item 3a: a fork retry holds the answer: no "Correct order" key until the retry.
  connectedCallback() {
    super.connectedCallback?.();
    this._onHold ??= (p) => { this._held = !!p?.hold; this.requestUpdate(); };
    EventBus.on(HOLD_EVENT, this._onHold);
    EventBus.emit(HOLD_ASK, {});
  }

  disconnectedCallback() {
    clearTimeout(this._moveHighlightTimer);
    super.disconnectedCallback?.();
    EventBus.off(HOLD_EVENT, this._onHold);
  }

  _shuffle() {
    if (this._prng) {
      this._prng.shuffle(this._order);
      return;
    }
    for (let i = this._order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [this._order[i], this._order[j]] = [this._order[j], this._order[i]];
    }
  }

  reset(seed) {
    if (seed !== undefined) this._prng = new PRNG(seed);
    this._order = this._f?.decoys ? cardsOf(this._data) : [...(this._data?.items || [])];
    this._out = [];
    this._shuffle();
    this._dragSrcIdx = null;
    this._selectedIdx = null;
    this._chain = [];
    this.renderRoot?.querySelector?.('teach-quill')?.setLinks?.([]);
    this.requestUpdate();
  }

  getResponse() {
    if (this._f?.teach) {
      const s = teachSplit(this._data, this._chain);
      return responseOf(s.order, s.out, true);
    }
    return responseOf(this._order.map(i => i.id), this._out.map(i => i.id), this._split);
  }

  /**
   * QuestionBase's inherited getState()/setState() only round-trip
   * `_value` (a plain string) - this plugin never sets that, it keeps the
   * dragged order in `_order` instead, via getResponse() above. Without
   * these overrides, TestEngine's Next/Submit/review-remount cycle
   * (_syncMountedState() -> setState()) silently carried nothing: every
   * remount (including the headless clone TestEngine.submit() scores)
   * re-ran init()'s own seeded shuffle from scratch and scored/displayed
   * that starting order instead of whatever the student actually dragged
   * it into. P-045: the tray (`out`), a teach chain and the ratings too.
   */
  getState() {
    const s = this.getResponse();
    if (this._rate?.before != null) s.rateBefore = this._rate.before;
    if (this._rate?.after != null) s.rateAfter = this._rate.after;
    return s;
  }

  setState(s) {
    if (!s?.order || !this._data?.items) return;
    if (Number.isInteger(s.rateBefore)) this._rate.before = s.rateBefore;
    if (Number.isInteger(s.rateAfter)) this._rate.after = s.rateAfter;
    // Only trust it if it accounts for every card (content could have
    // changed between save and restore) - otherwise keep the shuffled
    // order init() already produced rather than silently dropping items.
    const r = restoreSplit(this._data, s);
    if (r) {
      if (this._f?.teach) {
        this._chain = r.order;
        this.renderRoot?.querySelector?.('teach-quill')?.setLinks?.(r.order);
      } else {
        const byId = new Map(cardsOf(this._data).map((i) => [i.id, i]));
        // Plain items keep the authored objects (data.items), as before.
        if (!this._f?.decoys) for (const i of this._data.items) byId.set(i.id, i);
        this._order = r.order.map((id) => byId.get(id));
        this._out = r.out.map((id) => byId.get(id));
      }
    }
    // _order is a plain field, not a Lit reactive property - unlike
    // _moveItem() (the live drag/keyboard handler), this assignment is
    // invisible to Lit on its own, so the list keeps showing init()'s
    // shuffled order until something else forces a re-render.
    this.requestUpdate();
  }

  static score(itemData, response) {
    return scoreChain(itemData, response);
  }

  evaluate() {
    const r = super.evaluate();
    if (this._f?.rateBefore && this._rate.before != null) this._log('rate', rateData(this._data?.id, 'before', this._rate.before));
    return r;
  }

  /** Lesson calibration write; no ctx / previewOnly: nothing, never throws. */
  _log(kind, data) {
    const ctx = this._ctx;
    if (!data || !ctx?.logCalibration || ctx.previewOnly) return;
    try { ctx.logCalibration(kind, { ref: this._data?.id ?? null, data }); } catch { /* a lesson must not break on a log */ }
  }

  /** cardBeat: seek this item's own companion sim to the card's beat. */
  _seek(id) {
    if (!this._f?.cardBeat) return;
    const beat = beatFor(this._data.cardBeat, id);
    if (beat == null) return;
    try { seekScene(this._simScene, beat); } catch (e) { console.warn('[sequence-order] cardBeat seek failed', e); }
  }

  _onDragStart(e, idx) {
    if (this._isRevealed) { e.preventDefault(); return; }
    this._dragSrcIdx = idx;
    e.dataTransfer.effectAllowed = 'move';
    e.currentTarget.setAttribute('aria-grabbed', 'true');
  }

  _onDragOver(e, idx) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    this.renderRoot.querySelectorAll('.seq-item').forEach((el, i) => {
      el.classList.toggle('drag-over', i === idx && i !== this._dragSrcIdx);
    });
  }

  _moveItem(fromIdx, toIdx) {
    if (fromIdx === null || fromIdx === undefined || fromIdx === toIdx) return;

    // FLIP: measure current row tops by data-item-id before updating order.
    const firstTops = new Map();
    for (const el of this.renderRoot?.querySelectorAll('.seq-item[data-item-id]') || []) {
      const id = el.getAttribute('data-item-id');
      if (id) firstTops.set(id, el.getBoundingClientRect().top);
    }

    const newOrder = [...this._order];
    const [moved] = newOrder.splice(fromIdx, 1);
    newOrder.splice(toIdx, 0, moved);
    this._order = newOrder;
    this._justMovedId = moved?.id ?? null;
    clearTimeout(this._moveHighlightTimer);
    this._moveHighlightTimer = setTimeout(() => {
      this._justMovedId = null;
      this.requestUpdate();
    }, 620);

    this.requestUpdate();
    this._seek(moved?.id);
    // P-142 S2-2: a move by key, button or drag tells the host (Check enables).
    EventBus.emit('question:interaction', { id: this._data?.id });

    // Animate rows from their previous positions after Lit commits.
    this.updateComplete.then(() => {
      const reduced = typeof window !== 'undefined'
        && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (reduced) return;
      for (const el of this.renderRoot?.querySelectorAll('.seq-item[data-item-id]') || []) {
        const id = el.getAttribute('data-item-id');
        const oldTop = id ? firstTops.get(id) : undefined;
        if (oldTop === undefined || typeof el.animate !== 'function') continue;
        const dy = oldTop - el.getBoundingClientRect().top;
        if (Math.abs(dy) < 1) continue;
        const isMoved = id === moved?.id;
        el.animate(
          isMoved
            ? [{ transform: `translateY(${dy}px) scale(1.015)` }, { transform: 'translateY(0) scale(1)' }]
            : [{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0)' }],
          { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
      }
    });
  }

  /** The Move up / Move down buttons: same _moveItem as drag and keyboard. */
  async _onMoveBtn(idx, delta) {
    const to = idx + delta;
    if (this._isRevealed || to < 0 || to >= this._order.length) return;
    const item = this._order[idx];
    this.renderRoot.querySelectorAll('.seq-item').forEach(el => el.setAttribute('aria-grabbed', 'false'));
    this._selectedIdx = null;
    this._moveItem(idx, to);
    A11yAnnouncer.announce(`${item.text?.en ?? item.id} moved to position ${to + 1} of ${this._order.length}`);
    await this.updateComplete;
    // Rows are reused by index, so keep keyboard focus on the item that moved.
    const row = this.renderRoot.querySelectorAll('.seq-item')[to];
    const btns = [...(row?.querySelectorAll('.seq-btn') ?? [])];
    const same = btns[delta < 0 ? 0 : 1];
    (same && !same.disabled ? same : btns.find(b => !b.disabled))?.focus({ preventScroll: true });
  }

  /** Decoys: move a card to the "Does not belong" tray. */
  async _onSetAside(idx) {
    const card = this._order[idx];
    if (this._isRevealed || !card) return;
    const ids = setAside(this._order.map((c) => c.id), this._out.map((c) => c.id), card.id);
    const byId = new Map([...this._order, ...this._out].map((c) => [c.id, c]));
    this._order = ids.order.map((id) => byId.get(id));
    this._out = ids.out.map((id) => byId.get(id));
    this._selectedIdx = null;
    this.requestUpdate();
    EventBus.emit('question:interaction', { id: this._data?.id });
    A11yAnnouncer.announce(`${t(card.text) || card.id} set aside: does not belong. ${this._out.length} set aside.`);
    await this.updateComplete;
    const rows = [...this.renderRoot.querySelectorAll('.sequence-list .seq-item')];
    const next = rows[Math.min(idx, rows.length - 1)];
    (next?.querySelector('.seq-out') || this.renderRoot.querySelector('.out-card .bring'))?.focus({ preventScroll: true });
  }

  /** Decoys: bring a set-aside card back to the end of the list. */
  async _onBringBack(id) {
    if (this._isRevealed) return;
    const at = this._out.findIndex((c) => c.id === id);
    const ids = bringBack(this._order.map((c) => c.id), this._out.map((c) => c.id), id);
    const byId = new Map([...this._order, ...this._out].map((c) => [c.id, c]));
    const card = byId.get(id);
    this._order = ids.order.map((x) => byId.get(x));
    this._out = ids.out.map((x) => byId.get(x));
    this.requestUpdate();
    this._seek(id);
    EventBus.emit('question:interaction', { id: this._data?.id });
    A11yAnnouncer.announce(`${t(card?.text) || id} brought back, now position ${this._order.length} of ${this._order.length}.`);
    await this.updateComplete;
    const backs = [...this.renderRoot.querySelectorAll('.out-card .bring')];
    (backs[Math.min(at, backs.length - 1)] || this.renderRoot.querySelectorAll('.sequence-list .seq-item')[this._order.length - 1])?.focus({ preventScroll: true });
  }

  _onDrop(e, idx) {
    e.preventDefault();
    if (this._isRevealed) return;
    this._moveItem(this._dragSrcIdx, idx);
    this._dragSrcIdx = null;
  }

  _onDragEnd(e) {
    e.currentTarget.setAttribute('aria-grabbed', 'false');
    this.renderRoot.querySelectorAll('.seq-item').forEach(el => el.classList.remove('drag-over'));
    this._dragSrcIdx = null;
  }

  // Keyboard select-then-place
  _onKeyDown(e, idx) {
    // Enter/Space on a Move button belongs to the button, not to the row.
    if (this._isRevealed || e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (this._selectedIdx === null) {
        this._selectedIdx = idx;
        this.renderRoot.querySelectorAll('.seq-item')[idx]?.setAttribute('aria-grabbed', 'true');
      } else {
        this._moveItem(this._selectedIdx, idx);
        this.renderRoot.querySelectorAll('.seq-item').forEach(el => el.setAttribute('aria-grabbed', 'false'));
        this._selectedIdx = null;
      }
    } else if (e.key === 'Escape' && this._selectedIdx !== null) {
      e.preventDefault();
      this.renderRoot.querySelectorAll('.seq-item').forEach(el => el.setAttribute('aria-grabbed', 'false'));
      this._selectedIdx = null;
    }
  }

  /* ---- teach-Quill wiring (events from our own child element) ---------- */
  _onChainChange(e) {
    e.stopPropagation();
    this._chain = [...(e.detail?.links || [])];
    if (e.detail?.action === 'add' || e.detail?.action === 'move') this._seek(e.detail.id);
  }

  _onChainResult(e) {
    this._log('chain', chainData(this._teachChain?.id ?? this._data?.id, e.detail));
  }

  /* ---- the rating -------------------------------------------------------- */
  _onRate(phase, e) {
    e.stopPropagation();
    const v = e.detail?.value;
    if (phase === 'before') { if (!this._isRevealed) this._rate.before = v; }
    else if (this._rate.after == null) {
      this._rate.after = v;
      this._log('rate', rateData(this._data?.id, 'after', v));
    }
    this.requestUpdate();
  }

  _renderRateBefore() {
    if (!this._f?.rateBefore || this._isRevealed) return nothing;
    return html`<div class="rate-box before">
      <understand-rate .label=${t(this._data.rateBefore)} .value=${this._rate.before}
        @rate-chosen=${(e) => this._onRate('before', e)}></understand-rate>
    </div>`;
  }

  _renderRateAfter() {
    if (!this._f?.rateAfter || !this._isRevealed) return nothing;
    const { before, after } = this._rate;
    const dropped = rateDropped(before, after);
    return html`<div class="rate-box after">
      <understand-rate .label=${t(this._data.rateAfter)} .value=${after} .before=${this._f.rateBefore ? before : null}
        ?disabled=${after != null} @rate-chosen=${(e) => this._onRate('after', e)}></understand-rate>
      ${after != null && before != null ? html`<p class="rate-cmp">Before you started: ${before} of 5. Now: ${after} of 5.</p>` : nothing}
      ${dropped ? html`<p class="rate-drop" role="status">${icNote}<span>${DROP_NOTE}</span></p>` : nothing}
    </div>`;
  }

  /** Bank-preview: stem plus the items to be reordered, listed in authored
   *  (not shuffled) order - no drag handles, nothing scrambled. Decoys
   *  follow, marked. */
  _renderPreviewOnly() {
    return html`
      <div class="stem">${this._previewStemText()}</div>
      <ul class="sequence-list">
        ${(this._data.items || []).map(item => html`
          <li class="seq-item"><span class="item-text"><markdown-renderer inline .content=${item.text?.en ?? item.id}></markdown-renderer></span></li>
        `)}
        ${decoysOf(this._data).map(d => html`
          <li class="seq-item"><span class="item-text"><markdown-renderer inline .content=${t(d.text) || d.id}></markdown-renderer></span><span class="out-verdict">Does not belong</span></li>
        `)}
      </ul>
    `;
  }

  _renderTray() {
    const rev = this._isRevealed;
    const out = this._out;
    return html`<section class="out-tray" aria-labelledby="out-h">
      <div class="out-head">${icTray}<h4 id="out-h">Does not belong</h4><span class="out-count" aria-label="${out.length} set aside">${out.length}</span></div>
      ${out.length ? html`<ul class="out-list" role="list">
        ${out.map((c) => {
          const verdict = rev ? (c.decoy ? 'correct-mark' : 'incorrect-mark') : '';
          return html`<li class="out-card ${verdict}">
            <span class="item-text"><markdown-renderer inline .content=${t(c.text) || c.id}></markdown-renderer></span>
            ${rev
              ? html`<span class="out-verdict">${c.decoy ? 'Right to set aside' : 'This one belongs'}</span>`
              : html`<button type="button" class="btn-3d btn-secondary bring" aria-label="Bring back: ${t(c.text) || c.id}" @click=${() => this._onBringBack(c.id)}>${icBack}<span>Bring back</span></button>`}
          </li>`;
        })}
      </ul>` : html`<p class="out-empty">${rev ? 'Nothing was set aside.' : 'Some cards do not belong in this chain. Use the tray button on a card to set it aside here.'}</p>`}
    </section>`;
  }

  _renderRevealExtras() {
    if (!showsAnswerKey({ verdict: this._isRevealed, held: !!this._held })) return nothing;
    const decoys = decoysOf(this._data);
    return html`
      <div class="correct-order-answer">
        <strong>Correct order:</strong> ${(this._data.correctOrder || [])
          .map(id => this._data.items?.find(i => i.id === id)?.text?.en ?? id)
          .map((text, idx) => html`${idx > 0 ? ' \u2192 ' : ''}<markdown-renderer inline .content=${text}></markdown-renderer>`)}
        ${decoys.length ? html`<div class="not-belong"><strong>Did not belong:</strong>
          <ul class="nb-list">${decoys.map((d) => html`<li><markdown-renderer inline .content=${t(d.text) || d.id}></markdown-renderer></li>`)}</ul></div>` : nothing}
      </div>`;
  }

  _renderTeach() {
    if (this._isRevealed) {
      // Checked: the chain handed in, marked, then the answer.
      const byId = new Map(cardsOf(this._data).map((c) => [c.id, c]));
      const chain = this._chain.map((id) => byId.get(id)).filter(Boolean);
      return html`<div class="seq-wrap">
        <ul class="sequence-list" role="list" aria-label="Your chain">
          ${chain.length ? chain.map((c, idx) => html`<li class="seq-item ${c.id === this._data.correctOrder?.[idx] ? 'correct-mark' : 'incorrect-mark'}" role="listitem">
            <span class="item-text"><markdown-renderer inline .content=${t(c.text) || c.id}></markdown-renderer></span></li>`)
            : html`<li class="seq-empty">The chain was empty.</li>`}
        </ul>
        <p class="keyboard-hint">This is the chain you handed in.</p>
        ${this._renderRevealExtras()}
      </div>`;
    }
    return html`<div class="seq-wrap">
      ${this._renderRateBefore()}
      <teach-quill .chain=${this._teachChain} .initial=${this._chain} reorder
        @chain-change=${(e) => this._onChainChange(e)} @chain-result=${(e) => this._onChainResult(e)}></teach-quill>
      <p class="keyboard-hint teach-hint">Check answer marks your chain as it is now. You can ask ${(this.look === 'plain' || globalThis.document?.documentElement?.getAttribute('data-look') === 'plain') ? 'the student' : 'Quill'} first to test it.</p>
    </div>`;
  }

  renderInput() {
    if (!this._data) return html``;
    if (this._f?.teach) return this._renderTeach();
    const withOut = !!this._f?.decoys;
    return html`
      <div class="seq-wrap">
      ${this._renderRateBefore()}
      <ul class="sequence-list ${withOut ? 'with-out' : ''}" role="list" aria-label="Reorder the items">
        ${withOut && !this._order.length ? html`<li class="seq-empty">Every card is set aside. Bring back the ones that belong.</li>` : ''}
        ${this._order.map((item, idx) => {
          const verdict = this._isRevealed
            ? (item.id === this._data.correctOrder?.[idx] ? 'correct-mark' : 'incorrect-mark')
            : '';
          return html`
          <li
            class="seq-item ${verdict} ${!this._isRevealed && this._justMovedId === item.id ? 'is-just-moved' : ''}"
            data-item-id="${item.id}"
            draggable="${!this._isRevealed}"
            tabindex="0"
            role="listitem"
            aria-grabbed="false"
            aria-label="${item.text?.en ?? item.id}, position ${idx + 1}"
            @dragstart=${e => this._onDragStart(e, idx)}
            @dragover=${e => this._onDragOver(e, idx)}
            @drop=${e => this._onDrop(e, idx)}
            @dragend=${e => this._onDragEnd(e)}
            @keydown=${e => this._onKeyDown(e, idx)}
          >
            <span class="drag-handle" aria-hidden="true"><svg viewBox="0 0 12 20" fill="currentColor" focusable="false"><circle cx="3" cy="4" r="1.6"/><circle cx="9" cy="4" r="1.6"/><circle cx="3" cy="10" r="1.6"/><circle cx="9" cy="10" r="1.6"/><circle cx="3" cy="16" r="1.6"/><circle cx="9" cy="16" r="1.6"/></svg></span>
            <span class="item-text"><markdown-renderer inline .content=${item.text?.en ?? item.id}></markdown-renderer></span>
            ${this._isRevealed ? '' : html`
              <span class="seq-moves">
                <button type="button" class="btn-3d btn-secondary seq-btn"
                  aria-label="Move up: ${item.text?.en ?? item.id}"
                  ?disabled=${idx === 0}
                  @click=${() => this._onMoveBtn(idx, -1)}>
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.5 10 7l5.5 5.5"/></svg>
                </button>
                <button type="button" class="btn-3d btn-secondary seq-btn"
                  aria-label="Move down: ${item.text?.en ?? item.id}"
                  ?disabled=${idx === this._order.length - 1}
                  @click=${() => this._onMoveBtn(idx, 1)}>
                  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 7.5 10 13l5.5-5.5"/></svg>
                </button>
                ${withOut ? html`<button type="button" class="btn-3d btn-secondary seq-btn seq-out"
                  aria-label="Set aside, does not belong: ${item.text?.en ?? item.id}" title="Does not belong"
                  @click=${() => this._onSetAside(idx)}>${icOut}</button>` : ''}
              </span>
            `}
          </li>
        `;
        })}
      </ul>
      ${withOut ? this._renderTray() : ''}
      ${this._isRevealed
        ? html`<p class="keyboard-hint">This is the order you submitted.</p>`
        : html`
          <p class="keyboard-hint">Use the up and down buttons on each row to put the items in order.${withOut ? ' Use the tray button to set aside a card that does not belong.' : ''}</p>
          <p class="keyboard-hint fine-pointer-hint">You can also drag a row, or use Tab, then Enter or Space, to pick and place items.</p>
        `}
      ${this._renderRevealExtras()}
      </div>
    `;
  }

  /** The after-rating sits under the verdict and the explanation. */
  _renderContent() {
    return html`${super._renderContent()}${this._renderRateAfter()}`;
  }

  static get supportsHints() { return false; }
}

customElements.define('sequence-order-v1', SequenceOrder);
