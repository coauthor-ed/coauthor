import { LitElement, html, css } from 'lit';

export class ProgressBar extends LitElement {
  static styles = css`
    :host { display: block; width: 100%; }
    .track {
      background: var(--border-color);
      border-radius: var(--radius-pill);
      height: var(--seg-h, 10px);
      width: 100%;
      overflow: hidden;
      position: relative;
    }
    /* A slim variant for contexts with little vertical room to spare (e.g.
       LessonSession's mobile-landscape compact header) - same semantics,
       just a thinner visual track. */
    .track.compact { height: 3px; border-radius: 0; }
    .fill {
      background: var(--bar-fill, linear-gradient(90deg, var(--accent-amber), var(--accent-teal)));
      height: 100%;
      transition: width var(--motion-slow) var(--ease-settle);
      border-radius: var(--radius-pill);
    }
    /* Beat pips: one segment per step, for showing position inside a block
       rather than across the lesson. Uses a repeating mask so the count is
       data-driven with no per-pip DOM. */
    .track.segmented .fill {
      -webkit-mask-image: var(--seg-mask);
      mask-image: var(--seg-mask);
    }
    .sr-only {
      position: absolute;
      width: 1px; height: 1px;
      padding: 0; margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
    /* Blocks variant (Classic, lesson-modes-plan.md / prototype A): one
       segment per slide; done slides fill solid, the current one fills by
       how many of its beats are shown, with a tick at each beat boundary.
       Falls back to the continuous track past MAX_SEGMENTS, where a segment
       would shrink below a readable width on a phone. */
    /* --seg-* (h, gap, border, track, now, done): optional, unset under Quill. A look may slim the track; each
       fallback is the size that spot has always had. */
    .segs { display: flex; gap: var(--seg-gap, 6px); }
    .seg {
      flex: 1 1 0;
      min-width: 0;
      height: var(--seg-h, 12px);
      border-radius: var(--radius-pill);
      background: var(--seg-track, var(--bg-panel-2, var(--border-color)));
      border: var(--seg-border, 1px solid var(--border-color));
      position: relative;
      overflow: hidden;
    }
    .seg.current { border-color: var(--border-hover); }
    /* Cramped (a phone, a side column; owner r11): the slide being read takes
       a wider segment, so its beat fill reads; the others shrink alike. */
    .segs.tight .seg.current { flex-grow: 3; }
    .seg { transition: flex-grow 300ms var(--motion-reveal-ease, ease); }
    @media (prefers-reduced-motion: reduce) { .seg { transition: none; } }
    .seg-fill {
      position: absolute;
      inset: 0 auto 0 0;
      width: 0;
      border-radius: inherit;
      background: var(--seg-now, linear-gradient(90deg, var(--accent-gold), color-mix(in srgb, var(--accent-gold) 55%, var(--accent-coral))));
      transition: width 450ms var(--motion-reveal-ease);
    }
    /* --seg-now / --seg-done: optional look tokens (unset under Quill). */
    .seg.done .seg-fill { width: 100%; background: var(--seg-done, var(--accent-teal)); }
    .tick {
      position: absolute;
      top: 50%;
      width: 4px;
      height: 4px;
      margin: -2px 0 0 -2px;
      border-radius: 50%;
      background: var(--bg-surface);
      opacity: var(--seg-tick-opacity, 0.8);
    }
    .compact .seg { height: var(--seg-h, 6px); }
    .compact .tick { display: none; }
    @media (max-width: 600px) {
      .segs { gap: var(--seg-gap, 4px); }
      .seg { height: var(--seg-h, 10px); }
    }
    @media (max-height: 540px) and (orientation: landscape) {
      .seg { height: var(--seg-h, 9px); }
    }
    /* Trail variant (Story, prototype v2 b/ .trail): ink dots joined by a
       dashed path; done dots green, the current one gold with a slowly
       turning dashed ring. Links shrink before the dots do on a phone. */
    .trail { display: flex; align-items: center; justify-content: center; }
    .tnode {
      flex: none;
      width: 15px;
      height: 15px;
      box-sizing: border-box;
      border-radius: 50%;
      border: var(--rule-w, 2px) solid var(--border-color);
      background: var(--bg-surface);
      position: relative;
    }
    .tnode.done { background: var(--accent-teal); }
    .tnode.now { background: var(--accent-gold); transform: scale(1.3); }
    .tnode.now::after {
      content: '';
      position: absolute;
      inset: -7px;
      border-radius: 50%;
      border: 2px dashed var(--accent-gold);
      animation: trail-spin 9s linear infinite;
    }
    .tlink {
      flex: 0 1 26px;
      min-width: 4px;
      height: 3px;
      background: repeating-linear-gradient(90deg, var(--border-color) 0 5px, transparent 5px 9px);
      opacity: 0.55;
    }
    @keyframes trail-spin { to { transform: rotate(360deg); } }

    /* Offline marks (Q-100a): a slide whose files are not all on this device
       yet is drawn as an outline only (dashed, hollow), so the solid ones
       read as "here" and the dashed ones as "needs the internet". A done or
       current segment keeps its fill; only its edge turns dashed. */
    .seg.away {
      border-style: dashed;
      border-color: var(--seg-away, color-mix(in srgb, var(--text-muted) 70%, transparent));
      background: transparent;
    }
    .tnode.away {
      border-style: dashed;
      border-color: var(--seg-away, color-mix(in srgb, var(--text-muted) 75%, transparent));
    }
    .tnode.away:not(.done):not(.now) { background: transparent; }
    @media (prefers-reduced-motion: reduce) {
      .fill, .seg-fill { transition: none; }
      .tnode.now::after { animation: none; }
    }

    /* Side trip (Q-135a spine + bounded detours): a short loop of pips that
       leaves the current segment (or the trail's current dot), one pip per
       detour slide, filled up to the one on screen. A row of its own under
       the bar, there only during a detour; it bends back toward the middle
       near the right edge so it never sticks out of the bar. Optional look
       tokens (unset under Quill): --seg-pip-w/-h/-r (shape: plain draws thin
       ticks), --seg-stem-r (corner) and --seg-stem-style (line style). */
    :host { overflow-x: clip; }
    .detour {
      position: relative; height: 19px;
      --dp-w: var(--seg-pip-w, 10px); --dp-h: var(--seg-pip-h, 10px);
      --d-line: var(--rule-w, 2px);
      --d-ink: color-mix(in srgb, var(--text-muted) 70%, transparent);
    }
    .detour.compact { height: 10px; --dp-w: calc(var(--seg-pip-w, 10px) * 0.6); --dp-h: calc(var(--seg-pip-h, 10px) * 0.6); --d-line: 1px; }
    .dloop {
      position: absolute; top: 0; bottom: 0; left: var(--at, 50%);
      display: flex; align-items: flex-end; gap: 6px;
      padding-bottom: 1px;
    }
    .detour.flip .dloop { left: auto; right: calc(100% - var(--at, 50%)); flex-direction: row-reverse; }
    /* The branch: down from the segment, then along under the pips. */
    .dstem {
      flex: none; width: 12px; box-sizing: border-box;
      height: calc(100% - var(--dp-h) / 2 + var(--d-line) / 2 - 1px);
      align-self: flex-start;
      border: 0 var(--seg-stem-style, solid) var(--d-ink);
      border-left-width: var(--d-line); border-bottom-width: var(--d-line);
      border-bottom-left-radius: var(--seg-stem-r, 7px);
      margin-right: -6px;
    }
    .detour.flip .dstem {
      margin-right: 0; margin-left: -6px;
      border-left-width: 0; border-right-width: var(--d-line);
      border-bottom-left-radius: 0; border-bottom-right-radius: var(--seg-stem-r, 7px);
    }
    .drail {
      position: absolute; z-index: 0;
      left: 10px; right: calc(var(--dp-w) / 2);
      bottom: calc(1px + var(--dp-h) / 2 - var(--d-line) / 2);
      border-top: var(--d-line) var(--seg-stem-style, solid) var(--d-ink);
    }
    .detour.flip .drail { left: calc(var(--dp-w) / 2); right: 10px; }
    .dpip {
      position: relative; z-index: 1;
      flex: none; box-sizing: border-box;
      width: var(--dp-w); height: var(--dp-h);
      border-radius: var(--seg-pip-r, 50%);
      background: var(--seg-track, var(--bg-panel-2, var(--border-color)));
      border: var(--seg-border, 1px solid var(--border-hover));
      transition: background-color var(--motion-fast, 120ms) ease-out;
    }
    .dpip.on { background: var(--seg-done, var(--accent-teal)); border-color: transparent; }
    .dpip.now { background: var(--seg-now, var(--accent-gold)); border-color: transparent; transform: scale(1.2); }
    .detour.compact .dloop { gap: 4px; }
    .detour.compact .dstem { width: 8px; border-bottom-left-radius: 4px; margin-right: -4px; }
    .detour.compact.flip .dstem { margin-left: -4px; border-bottom-right-radius: 4px; }
    /* The trail's loop hangs from the current dot itself. */
    .trail.has-detour { padding-bottom: 18px; }
    .tnode-at { position: relative; display: flex; flex: none; }
    .tnode-at .detour { position: absolute; top: 100%; left: 50%; width: 0; height: 21px; margin-left: calc(var(--d-line) / -2); }
    .tnode-at .detour .dloop { left: 0; }
    .tnode-at .detour.flip .dloop { left: auto; right: 0; }
    /* The fork's own segment is read in full while the side trip runs. */
    .seg.fork .seg-fill { width: 100%; }
    @media (prefers-reduced-motion: reduce) {
      .dpip { transition: none; }
    }
  
  `;

  static properties = {
    current: { type: Number },
    total: { type: Number },
    label: { type: String },
    compact: { type: Boolean },
    /** Draw the fill as N discrete pips instead of one continuous bar. */
    segments: { type: Number },
    /**
     * What a screen reader should say instead of "<current> out of <total>".
     *
     * `aria-valuenow` stays a whole number no matter what — a caller that
     * wanted to show sub-block progress by passing a fraction would otherwise
     * make this announce "0.67 out of 12". Anything finer-grained than the
     * step belongs in words here, with the numeric value left alone.
     */
    valueText: { type: String },
    /** 'bar' (default, continuous) or 'blocks' (one segment per slide). */
    variant: { type: String },
    /** Blocks variant only: the current slide's revealed beat and beat count. */
    step: { type: Number },
    steps: { type: Number },
    /** Optional, one boolean per slide: false = not saved for offline yet (dashed mark). */
    offline: { type: Array },
    /** Side trip (detour) off the current slide: the slide on screen (0-based) and how many; total 0 = none. */
    detourIndex: { type: Number },
    detourTotal: { type: Number }
  };

  static MAX_SEGMENTS = 24;
  /** Below this width per segment (px) the bar is cramped: the current one grows (TIGHT_GROW times the others). */
  static TIGHT_SEG_W = 60;
  static TIGHT_GROW = 3;

  connectedCallback() {
    super.connectedCallback();
    if (typeof ResizeObserver !== 'undefined') {
      this._ro ??= new ResizeObserver(() => this._checkTight());
      this._ro.observe(this);
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._ro?.disconnect();
  }

  updated(changed) {
    super.updated?.(changed);
    if (changed.has('total') || changed.has('variant')) this._checkTight();
  }

  /** Cramped segments (blocks variant): flips _tight, which widens the current one. */
  _checkTight() {
    const n = Math.max(1, Math.round(this.total));
    const w = this.clientWidth;
    const tight = this.variant === 'blocks' && n > 1 && w > 0 && w / n < ProgressBar.TIGHT_SEG_W;
    if (tight !== !!this._tight) { this._tight = tight; this.requestUpdate(); }
  }

  constructor() {
    super();
    this.current = 0;
    this.total = 100;
    this.label = "Progress";
    this.valueText = '';
    this.compact = false;
    this.segments = 0;
    this.variant = 'bar';
    this.step = 0;
    this.steps = 1;
    this.offline = null;
    this.detourIndex = 0;
    this.detourTotal = 0;
  }

  /** { index, total } of the side trip, or null on the main path. */
  _detour() {
    const total = Math.min(8, Math.max(0, Math.round(this.detourTotal || 0)));
    if (!total) return null;
    return { total, index: Math.max(0, Math.min(Math.round(this.detourIndex || 0), total - 1)) };
  }

  /** The side-trip loop, starting at `at` (% across the bar). Bends left past the middle. */
  _renderDetour(d, at, { flip = at > 55, trail = false } = {}) {
    return html`
      <div class="detour ${flip ? 'flip' : ''} ${this.compact ? 'compact' : ''}" style=${trail ? '' : `--at: ${at}%`} aria-hidden="true">
        <div class="dloop">
          <span class="dstem"></span><span class="drail"></span>
          ${Array.from({ length: d.total }, (_, k) => html`<i class="dpip ${k < d.index ? 'on' : k === d.index ? 'now' : ''}"></i>`)}
        </div>
      </div>
    `;
  }

  /** ' away' for a slide index known not to be saved for offline. */
  _away(i) {
    return Array.isArray(this.offline) && this.offline[i] === false ? ' away' : '';
  }

  _renderTrail(safeCurrent, safeTotal) {
    const d = this._detour();
    return html`
      <div class="trail ${d ? 'has-detour' : ''}" aria-hidden="true">
        ${Array.from({ length: safeTotal }, (_, i) => {
          const node = html`<span class="tnode ${i < safeCurrent - 1 ? 'done' : i === safeCurrent - 1 ? 'now' : ''}${this._away(i)}"></span>`;
          return html`
            ${d && i === safeCurrent - 1
              ? html`<span class="tnode-at">${node}${this._renderDetour(d, 0, { flip: i >= safeTotal / 2 && safeTotal > 1, trail: true })}</span>`
              : node}
            ${i < safeTotal - 1 ? html`<span class="tlink"></span>` : ''}
          `;
        })}
      </div>
    `;
  }

  _renderBlocks(safeCurrent, safeTotal) {
    const steps = Math.max(1, Math.round(this.steps || 1));
    const step = Math.max(0, Math.min(Math.round(this.step || 0), steps - 1));
    const nowPct = ((step + 1) / steps) * 100;
    const ticks = [];
    for (let k = 1; k < steps; k++) ticks.push((k / steps) * 100);
    // In a side trip the beats are the detour slide's, not the fork's: the
    // fork's segment reads full and the loop below carries the position.
    const d = this._detour();
    return html`
      <div class="segs ${this.compact ? 'compact' : ''} ${this._tight ? 'tight' : ''}" aria-hidden="true">
        ${Array.from({ length: safeTotal }, (_, i) => {
          // `current` is 1-based (LessonEngine._progressCurrent()).
          const state = i < safeCurrent - 1 ? 'done' : (i === safeCurrent - 1 ? 'current' : '');
          const fork = d && state === 'current';
          return html`<div class="seg ${state}${fork ? ' fork' : ''}${this._away(i)}">
            <div class="seg-fill" style=${state === 'current' && !fork ? `width: ${nowPct}%` : ''}></div>
            ${state === 'current' && !fork ? ticks.map((t) => html`<i class="tick" style=${`left: ${t}%`}></i>`) : ''}
          </div>`;
        })}
      </div>
      ${d ? this._renderDetour(d, this._tight
        ? ((Math.max(1, safeCurrent) - 1 + ProgressBar.TIGHT_GROW / 2) / (safeTotal - 1 + ProgressBar.TIGHT_GROW)) * 100
        : ((Math.max(1, safeCurrent) - 0.5) / safeTotal) * 100) : ''}
    `;
  }

  render() {
    const safeTotal = Math.max(1, Math.round(this.total));
    const safeCurrent = Math.max(0, Math.min(Math.round(this.current), safeTotal));
    const percentage = (safeCurrent / safeTotal) * 100;
    const away = Array.isArray(this.offline) ? this.offline.filter((v) => v === false).length : 0;
    const d = this._detour();
    const text = (this.valueText || `${safeCurrent} out of ${safeTotal}`)
      + (d ? `; side trip, step ${d.index + 1} of ${d.total}` : '')
      + (away ? `; ${away} ${away === 1 ? 'slide needs' : 'slides need'} the internet` : '');

    return html`
      <div
        role="progressbar"
        aria-valuenow=${safeCurrent}
        aria-valuemin="0"
        aria-valuemax=${safeTotal}
        aria-valuetext=${text}
        aria-label=${this.label}
      >
        <span class="sr-only">${text}</span>
        ${this.variant === 'trail' && safeTotal <= ProgressBar.MAX_SEGMENTS ? this._renderTrail(safeCurrent, safeTotal)
          : this.variant === 'blocks' && safeTotal <= ProgressBar.MAX_SEGMENTS ? this._renderBlocks(safeCurrent, safeTotal) : html`<div
          class="track ${this.compact ? 'compact' : ''} ${this.segments > 1 ? 'segmented' : ''}"
          style=${this.segments > 1 ? `--seg-mask: repeating-linear-gradient(90deg, #000 0 calc(${100 / this.segments}% - 3px), transparent calc(${100 / this.segments}% - 3px), transparent ${100 / this.segments}%)` : ''}
          aria-hidden="true">
          <div class="fill" style=${'width: ' + percentage + '%'}></div>
        </div>${d ? this._renderDetour(d, Math.max(2, percentage)) : ''}`}
      </div>
    `;
  }
}

customElements.define('progress-bar', ProgressBar);
