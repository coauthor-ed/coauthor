import { LitElement, html, svg, css, nothing } from 'lit';
import { EventBus } from '../../EventBus.js';
import { MIN_SETTLE } from '../../metacog/compass.js';

/**
 * <calibration-compass> - the learner's calibration compass (Q-135a S4; fun
 * spec mechanic 3). Profile view only: no XP, no league, no timer, no sound.
 * A view only: the host computes core/metacog/compass.js compass(events) and
 * passes it in; this file never reads the store.
 *
 * Props:
 *   state  { n, brier, skill, bias, needle, settled, wobble, empty }
 *          needle -1 (too careful) .. 0 (steady) .. +1 (too sure);
 *          wobble 0 (still) .. 1 (loose). Missing = empty.
 *
 * The needle points to the bias and swings inside a shaded band as wide as
 * the wobble, so a learner who always taps the same stake keeps a loose
 * needle. Settled = a calm, still needle and a small lock mark, no burst.
 * Looks: Quill (a round compass on a flat lipped card), plain (a half-round
 * instrument gauge, fine rules, no bounce), comic (an ink panel with a
 * narrator caption). The look is mirrored from <html data-look> onto the
 * host (Firefox has no :host-context). Reduced motion: no swing and no
 * travel; the band and the caption carry the same meaning.
 * Accessibility: the card is role=img, its label is the caption.
 */

const SWING = 70;          // degrees from straight up at needle = +-1
const STEADY_BIAS = 0.15;  // the same band compass.js settles in
const CX = 120, CY = 120;

const reducedMotion = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const htmlLook = () => {
  const l = globalThis.document?.documentElement?.getAttribute('data-look');
  return l === 'plain' || l === 'comic' ? l : 'quill';
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const pt = (deg, r) => {
  const a = (deg * Math.PI) / 180;
  return [+(CX + r * Math.sin(a)).toFixed(2), +(CY - r * Math.cos(a)).toFixed(2)];
};
// A ring segment between two angles (degrees from up), radii r0 < r1.
const ringArc = (d0, d1, r0, r1) => {
  const [ax, ay] = pt(d0, r1), [bx, by] = pt(d1, r1), [cx, cy] = pt(d1, r0), [dx, dy] = pt(d0, r0);
  const big = d1 - d0 > 180 ? 1 : 0;
  return `M${ax} ${ay} A${r1} ${r1} 0 ${big} 1 ${bx} ${by} L${cx} ${cy} A${r0} ${r0} 0 ${big} 0 ${dx} ${dy} Z`;
};
// A wedge from the pivot, centred on straight up, half-width w degrees.
const wedge = (w, r) => {
  const [ax, ay] = pt(-w, r), [bx, by] = pt(w, r);
  return `M${CX} ${CY} L${ax} ${ay} A${r} ${r} 0 0 1 ${bx} ${by} Z`;
};

/** Plain-words caption for a compass state: { title, line }. UI copy only. */
export function compassCaption(s) {
  const n = s && Number.isFinite(s.n) ? s.n : 0;
  if (!s || s.empty || n < MIN_SETTLE) {
    return {
      title: `Not enough taps yet (${n} of ${MIN_SETTLE})`,
      line: 'Each time you answer, pick how sure you are. The needle settles when your picks match your results.',
    };
  }
  if (s.settled) {
    return { title: 'Steady', line: 'How sure you feel matches how you do. Keep picking honestly.' };
  }
  const bias = Number(s.bias) || 0;
  if (bias > STEADY_BIAS) {
    return {
      title: 'Leaning sure: a bit over-confident',
      line: 'You often pick Sure and then get it wrong. When you are not certain, pick A guess or Think so.',
    };
  }
  if (bias < -STEADY_BIAS) {
    return {
      title: 'Leaning careful: a bit under-confident',
      line: 'You get more right than you expect. When you know it, it is fine to pick Sure.',
    };
  }
  return {
    title: 'Still wobbly',
    line: 'Your picks do not yet tell your right answers from your wrong ones. Pick Sure only when you are sure, and A guess when you are not.',
  };
}

export class CalibrationCompass extends LitElement {
  static properties = {
    state: { type: Object },
    look: { type: String, state: true },
  };

  static styles = css`
    :host { display: block; color: var(--text-main); font-family: var(--font-family); }
    * { box-sizing: border-box; }
    .card {
      display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3) var(--space-5);
      padding: var(--space-4); background: var(--bg-surface);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
      box-shadow: var(--press-1) var(--lip-color);
    }
    .dial { flex: 0 0 auto; width: min(100%, 200px); margin: 0 auto; }
    .dial svg { display: block; width: 100%; height: auto; overflow: visible; }
    .text { flex: 1 1 220px; min-width: 0; }
    .head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-2); margin: 0 0 var(--space-1); }
    .kicker { margin: 0; color: var(--text-muted); font-size: var(--fs-small); font-weight: var(--fw-strong); }
    .lock {
      display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px 2px 6px;
      font-size: var(--fs-small); font-weight: var(--fw-strong); line-height: 1.3;
      color: var(--primary-text); background: var(--primary-light);
      border: var(--rule-w) solid var(--primary-color); border-radius: var(--radius-pill);
    }
    .lock svg { width: 14px; height: 14px; }
    .lock .shackle { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
    .lock .box { fill: currentColor; }
    h3 { margin: 0 0 var(--space-1); font: var(--fw-heavy, 800) 1.15rem/1.25 var(--font-heading); }
    .line { margin: 0; line-height: 1.45; color: var(--text-soft, var(--text-main)); }
    .count { margin: var(--space-2) 0 0; color: var(--text-muted); font-size: var(--fs-small); }

    /* The dial (Quill): a chunky face, one cushion ring, one rim. */
    .face { fill: var(--bg-panel); stroke: var(--border-color); stroke-width: 4; }
    .cushion { fill: none; stroke: var(--bg-panel-2, var(--bg-base)); stroke-width: 8; }
    .zone { fill: var(--primary-light); }
    .tick { stroke: var(--text-muted); stroke-width: 2.5; stroke-linecap: round; }
    .tick.major { stroke: var(--text-main); stroke-width: 3.5; }
    .lbl { fill: var(--text-muted); font: var(--fw-strong) 14px var(--font-family); }
    .lbl.mid { fill: var(--primary-text); }
    .arrow { fill: none; stroke: var(--text-muted); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .band { fill: color-mix(in srgb, var(--primary-color) 16%, transparent); }
    .tip { fill: var(--primary-color); stroke: var(--primary-hover, var(--primary-color)); stroke-width: 2; stroke-linejoin: round; }
    .tail { fill: var(--bg-surface); stroke: var(--text-muted); stroke-width: 2; stroke-linejoin: round; }
    .tip-hi { fill: none; stroke: color-mix(in srgb, var(--bg-surface) 55%, transparent); stroke-width: 2; stroke-linecap: round; }
    .hub { fill: var(--bg-surface); stroke: var(--text-main); stroke-width: 3; }
    .hub-dot { fill: var(--text-main); }
    .lock-ring { fill: none; stroke: var(--primary-color); stroke-width: 2.5; }
    .needle-line { display: none; }
    .empty .tip { fill: var(--bg-panel-2, var(--bg-panel)); stroke: var(--text-muted); stroke-dasharray: 5 4; }
    .empty .tip-hi { display: none; }

    .aim, .wob { transform-box: view-box; transform-origin: ${CX}px ${CY}px; }
    .aim { transform: rotate(var(--a, 0deg)); transition: transform 700ms cubic-bezier(0.34, 1.45, 0.64, 1); }
    .wob.loose { animation: wobble var(--dur, 2.4s) ease-in-out infinite; }
    @keyframes wobble {
      0%, 100% { transform: rotate(0deg); }
      18% { transform: rotate(var(--w)); }
      40% { transform: rotate(calc(var(--w) * -0.8)); }
      62% { transform: rotate(calc(var(--w) * 0.55)); }
      82% { transform: rotate(calc(var(--w) * -0.3)); }
    }

    /* Plain: a sober half-round instrument gauge. Fine rules, no lip,
       no overshoot; the needle is a thin pointer. */
    :host([data-look="plain"]) .card { box-shadow: none; border-width: 1px; border-radius: var(--radius-lg); }
    :host([data-look="plain"]) .kicker {
      font-variant-caps: all-small-caps; letter-spacing: 0.06em; font-size: 0.85rem; font-weight: var(--fw-medium, 600);
    }
    :host([data-look="plain"]) h3 { font: var(--fw-medium, 600) 1.1rem/1.3 var(--font-heading); }
    :host([data-look="plain"]) .lock { border-width: 1px; border-radius: var(--radius-sm); background: transparent; }
    :host([data-look="plain"]) .face { fill: var(--bg-base); stroke: var(--text-main); stroke-width: 1.2; }
    :host([data-look="plain"]) .zone { fill: var(--primary-light); }
    :host([data-look="plain"]) .tick { stroke: var(--text-muted); stroke-width: 1; }
    :host([data-look="plain"]) .tick.major { stroke: var(--text-main); stroke-width: 1.6; }
    :host([data-look="plain"]) .lbl { font-weight: var(--fw-medium, 600); font-size: 13px; letter-spacing: 0.02em; }
    :host([data-look="plain"]) .band { fill: color-mix(in srgb, var(--primary-color) 10%, transparent); }
    :host([data-look="plain"]) .tip, :host([data-look="plain"]) .tail, :host([data-look="plain"]) .tip-hi { display: none; }
    :host([data-look="plain"]) .needle-line { display: inline; stroke: var(--primary-color); stroke-width: 2.4; stroke-linecap: round; }
    :host([data-look="plain"]) .empty .needle-line { stroke: var(--text-muted); stroke-dasharray: 4 4; }
    :host([data-look="plain"]) .hub { stroke-width: 1.6; }
    :host([data-look="plain"]) .lock-ring { stroke-width: 1.4; }
    :host([data-look="plain"]) .aim { transition: transform 240ms ease-out; }

    /* Comic: an ink panel with an offset print shadow; the title is a
       narrator caption box; the dial gets an ink rim. */
    :host([data-look="comic"]) .card {
      background: var(--comic-paper); color: var(--comic-text);
      border: var(--comic-ink-w) solid var(--comic-ink); border-radius: var(--radius-sm, 6px);
      box-shadow: var(--comic-offset) 0 var(--comic-shadow); margin: 0 6px 6px 0;
    }
    :host([data-look="comic"]) .kicker { font-family: var(--comic-font-letter); color: var(--comic-text-soft, var(--comic-text)); }
    :host([data-look="comic"]) h3 {
      display: inline-block; padding: var(--space-1) var(--space-3);
      font-family: var(--comic-font-letter); font-weight: var(--fw-strong); font-size: 1.05rem;
      background: var(--comic-caption-fill); color: var(--comic-caption-ink);
      border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: var(--radius-xs, 3px);
    }
    :host([data-look="comic"]) .line, :host([data-look="comic"]) .count { color: var(--comic-text); }
    :host([data-look="comic"]) .lock { background: var(--comic-tone-sky); color: var(--comic-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); }
    :host([data-look="comic"]) .face { fill: var(--comic-paper); stroke: var(--comic-ink); stroke-width: 5; }
    :host([data-look="comic"]) .cushion { stroke: var(--comic-tone-sky); stroke-width: 6; }
    :host([data-look="comic"]) .zone { fill: var(--comic-tone-sky); }
    :host([data-look="comic"]) .tick, :host([data-look="comic"]) .tick.major { stroke: var(--comic-ink); }
    :host([data-look="comic"]) .arrow { stroke: var(--comic-ink); }
    :host([data-look="comic"]) .lbl { fill: var(--comic-text); font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .tip { stroke: var(--comic-ink); stroke-width: 3; }
    :host([data-look="comic"]) .tail { fill: var(--comic-paper); stroke: var(--comic-ink); stroke-width: 3; }
    :host([data-look="comic"]) .hub { stroke: var(--comic-ink); stroke-width: 3.5; }
    :host([data-look="comic"]) .hub-dot { fill: var(--comic-ink); }

    @media (prefers-reduced-motion: reduce) {
      .aim { transition: none !important; }
      .wob.loose { animation: none !important; }
    }
  `;

  constructor() {
    super();
    this.state = null;
    this.look = htmlLook();
    this._onLook = () => this._setLook(htmlLook());
  }

  connectedCallback() {
    super.connectedCallback();
    this._setLook(htmlLook());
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

  _ticks(plain) {
    const out = [];
    const step = plain ? 5 : 10;
    for (let d = -SWING; d <= SWING; d += step) {
      const major = d === 0 || Math.abs(d) === SWING;
      const mid = !plain || d % 10 === 0;
      const [x1, y1] = pt(d, major ? 76 : mid ? 82 : 86);
      const [x2, y2] = pt(d, 94);
      out.push(svg`<line class="tick ${major ? 'major' : ''}" x1=${x1} y1=${y1} x2=${x2} y2=${y2}></line>`);
    }
    return out;
  }

  _dial(s, plain) {
    const empty = !s || s.empty;
    const settled = !empty && !!s.settled;
    const angle = empty ? 0 : clamp(Number(s.needle) || 0, -1, 1) * SWING;
    const wobble = settled ? 0 : clamp(empty ? 1 : Number(s.wobble) || 0, 0, 1);
    // Swing amplitude in degrees; plain swings less (an instrument settling).
    const w = wobble > 0 ? (plain ? 3 + wobble * 14 : 4 + wobble * 20) : 0;
    const still = reducedMotion() || w === 0;
    const dur = `${(plain ? 3.2 : 2.4) - wobble * 0.6}s`;
    const zone = STEADY_BIAS * 2 * SWING;
    // Side labels sit below the pivot, clear of the needle's sweep; the
    // needle stops short of the tick ring, under the Steady label.
    const sideY = plain ? 142 : 160;
    const view = plain ? '6 16 228 136' : '0 0 240 240';
    return svg`<svg viewBox=${view} aria-hidden="true" focusable="false" class=${empty ? 'empty' : ''}>
      ${plain
        ? svg`<path class="face" d="M16 ${CY} A104 104 0 0 1 224 ${CY} Z"></path>`
        : svg`<circle class="face" cx=${CX} cy=${CY} r="108"></circle>
              <circle class="cushion" cx=${CX} cy=${CY} r="100"></circle>`}
      <path class="zone" d=${ringArc(-zone, zone, 76, 94)}></path>
      ${this._ticks(plain)}
      <text class="lbl mid" x=${CX} y=${CY - 63} text-anchor="middle">Steady</text>
      ${plain ? nothing : svg`<path class="arrow" d="M44 ${sideY - 18} l-7 -7 m0 0 l1 7 m-1 -7 l7 1"></path>
        <path class="arrow" d="M196 ${sideY - 18} l7 -7 m0 0 l-1 7 m1 -7 l-7 1"></path>`}
      <text class="lbl" x=${plain ? 30 : 46} y=${sideY} text-anchor="start">Too careful</text>
      <text class="lbl" x=${plain ? 210 : 194} y=${sideY} text-anchor="end">Too sure</text>
      <g class="aim" style=${`--a:${angle.toFixed(1)}deg`}>
        ${w > 0 ? svg`<path class="band" d=${wedge(w, 74)}></path>` : nothing}
        <g class="wob ${still ? '' : 'loose'}" style=${`--w:${w.toFixed(1)}deg;--dur:${dur}`}>
          <path class="tail" d="M111 ${CY} L129 ${CY} L120 ${CY + 30} Z"></path>
          <path class="tip" d="M120 ${CY - 50} L129 ${CY} L111 ${CY} Z"></path>
          <path class="tip-hi" d="M117.5 ${CY - 36} L115 ${CY - 10}"></path>
          <line class="needle-line" x1=${CX} y1=${CY} x2=${CX} y2=${CY - 52}></line>
        </g>
      </g>
      ${settled ? svg`<circle class="lock-ring" cx=${CX} cy=${CY} r="16"></circle>` : nothing}
      <circle class="hub" cx=${CX} cy=${CY} r=${plain ? 6 : 10}></circle>
      <circle class="hub-dot" cx=${CX} cy=${CY} r=${plain ? 2 : 3.5}></circle>
    </svg>`;
  }

  render() {
    const s = this.state;
    const plain = this.look === 'plain';
    const cap = compassCaption(s);
    const n = s && Number.isFinite(s.n) ? s.n : 0;
    const settled = !!(s && !s.empty && s.settled);
    return html`<div class="card" role="img" aria-label=${`Your compass: ${cap.title}. ${cap.line}`}>
      <div class="dial">${this._dial(s, plain)}</div>
      <div class="text">
        <div class="head">
          <p class="kicker">Your compass</p>
          ${settled ? html`<span class="lock"><svg viewBox="0 0 14 14" aria-hidden="true" focusable="false">
              <path class="shackle" d="M4.5 6.5 V4.8 A2.5 2.5 0 0 1 9.5 4.8 V6.5"></path>
              <rect class="box" x="2.5" y="6.5" width="9" height="6.5" rx="1.5"></rect></svg>Settled</span>` : nothing}
        </div>
        <h3>${cap.title}</h3>
        <p class="line">${cap.line}</p>
        ${n > 0 ? html`<p class="count">From your last ${n} ${n === 1 ? 'answer' : 'answers'} with a pick.</p>` : nothing}
      </div>
    </div>`;
  }
}

if (!customElements.get('calibration-compass')) customElements.define('calibration-compass', CalibrationCompass);
