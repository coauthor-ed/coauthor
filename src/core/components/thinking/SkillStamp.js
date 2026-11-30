import { LitElement, html, svg, css } from 'lit';
import { EventBus } from '../../EventBus.js';

/**
 * <skill-stamp kind="proved|lucky"> - the "skill or luck?" stamp of a
 * two-tier item (Q-135c S1; fun spec section 2). View only: the host decides
 * the kind (core/metacog/mcqThinking.js stampKind) and logs the reason.
 * Used by mcq-single@2 and poe-predict@1.
 *
 *   proved  right answer, right reason: a rosette seal with a tick
 *   lucky   right answer, other reason: a die with a wink. A wink, not a
 *           fail: never a red or amber verdict colour, never a cross.
 *
 * Props: kind ('proved' | 'lucky', attribute too), note (string, optional,
 * replaces the default sub line).
 *
 * Looks (mirrored from <html data-look> onto the host; Firefox has no
 * :host-context): Quill (flat seal with one shade, one highlight and a rim,
 * stamped in with a spring on a rimmed panel), plain (a casefile rubber stamp
 * in ink, a fade and a 6px rise), comic (an ink burst with a print shadow and
 * a caption box). Reduced motion: the end pose, no stamping. Not interactive.
 */

const COPY = {
  proved: { title: 'Proved', sub: 'Right answer, right reason.', plain: 'Proved', comic: 'PROVED!' },
  lucky: { title: 'Lucky this time', sub: 'The answer is right, but that reason is not why.', plain: 'Lucky this time', comic: 'LUCKY!' },
};

const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const docLook = () => {
  const l = globalThis.document?.documentElement?.getAttribute('data-look');
  return l === 'plain' || l === 'comic' ? l : 'quill';
};

// A 14-lobed rosette around (32, 32): the seal of "proved".
const rosette = (() => {
  const n = 14; const ro = 29; const ri = 25.5;
  let d = '';
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2 - Math.PI / 2;
    const a1 = ((i + 0.5) / n) * Math.PI * 2 - Math.PI / 2;
    const a2 = ((i + 1) / n) * Math.PI * 2 - Math.PI / 2;
    const p = (a, r) => `${(32 + r * Math.cos(a)).toFixed(2)} ${(32 + r * Math.sin(a)).toFixed(2)}`;
    d += `${i ? 'L' : 'M'}${p(a0, ri)} Q${p(a1, ro + 3)} ${p(a2, ri)} `;
  }
  return `${d}Z`;
})();

// A comic burst (12 points) in a 132 x 76 box.
const burst = (() => {
  const n = 12; let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? 0.74 : 1;
    const x = 66 + r * 62 * Math.cos(a); const y = 38 + r * 35 * Math.sin(a);
    d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)} `;
  }
  return `${d}Z`;
})();

const sealProved = svg`
  <path class="body" d=${rosette}></path>
  <circle class="shade" cx="32" cy="33.5" r="19"></circle>
  <circle class="face" cx="32" cy="32" r="18"></circle>
  <path class="hi" d="M19.5 25 C21.5 20.5 25.5 17.4 30 16.6"></path>
  <path class="rim" d=${rosette}></path>
  <circle class="ring" cx="32" cy="32" r="18"></circle>
  <path class="mark" d="M23.5 32.5 L29.5 38.5 L41 26"></path>`;

const sealLucky = svg`
  <g transform="rotate(-9 32 32)">
    <rect class="body" x="10" y="10" width="44" height="44" rx="11"></rect>
    <path class="shade" d="M10 42 C18 46.5 46 46.5 54 42 V43 A11 11 0 0 1 43 54 H21 A11 11 0 0 1 10 43 Z"></path>
    <path class="hi" d="M16.5 25 C17 19.5 20 16.5 25 16"></path>
    <rect class="rim" x="10" y="10" width="44" height="44" rx="11"></rect>
    <circle class="pip" cx="24.5" cy="27.5" r="3.6"></circle>
    <path class="mark" d="M35.5 28.5 Q39.5 24.5 43.5 28.5"></path>
    <path class="mark" d="M23 38 Q32 45.5 41 38"></path>
  </g>`;

// Plain: small line marks inside the rubber stamp.
const plainTick = svg`<svg class="pm" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4.5 10.5 L8.5 14.5 L15.5 6.5"></path></svg>`;
const plainWink = svg`<svg class="pm" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><circle cx="6.5" cy="8" r="1.5" class="dot"></circle><path d="M11.5 8.5 Q13.5 6.5 15.5 8.5 M5.5 12.5 Q10 16.5 14.5 12.5"></path></svg>`;

export class SkillStamp extends LitElement {
  static properties = {
    kind: { type: String, reflect: true },
    note: { type: String },
    look: { type: String, state: true },
  };

  static styles = css`
    :host { display: block; color: var(--text-main); font-family: var(--font-family); }
    :host([hidden]) { display: none; }
    *, *::before, *::after { box-sizing: border-box; }
    .st {
      display: flex; align-items: center; gap: var(--space-3);
      padding: var(--space-2) var(--space-4) var(--space-2) var(--space-2);
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-lg); box-shadow: var(--lip-tile) var(--border-color);
      max-width: 34rem;
    }
    .seal { width: 68px; height: 68px; flex: none; overflow: visible; }
    .txt { min-width: 0; display: grid; gap: 2px; }
    .title {
      margin: 0; font-family: var(--font-heading); font-weight: var(--fw-heavy);
      font-size: 1.3rem; line-height: 1.15; color: var(--text-main);
    }
    .sub { margin: 0; font-size: 0.95rem; line-height: 1.4; color: var(--text-muted); }

    /* Seal art: flat fill, one cushion shade, one highlight, one darker rim. */
    .proved .body { fill: var(--stamp-proved); }
    .proved .shade { fill: var(--stamp-proved-shade); }
    .proved .face { fill: var(--stamp-proved); }
    .proved .hi { fill: none; stroke: var(--stamp-proved-hi); stroke-width: 2.6; stroke-linecap: round; }
    .proved .rim { fill: none; stroke: var(--stamp-proved-rim); stroke-width: 2.4; stroke-linejoin: round; }
    .proved .ring { fill: none; stroke: var(--stamp-proved-rim); stroke-width: 1.6; opacity: 0.55; }
    .proved .title { color: var(--text-main); }
    .lucky .body { fill: var(--stamp-lucky); }
    .lucky .shade { fill: var(--stamp-lucky-shade); }
    .lucky .hi { fill: none; stroke: var(--stamp-lucky-hi); stroke-width: 2.6; stroke-linecap: round; }
    .lucky .rim { fill: none; stroke: var(--stamp-lucky-rim); stroke-width: 2.4; }
    .lucky .pip { fill: var(--stamp-mark); }
    .mark { fill: none; stroke: var(--stamp-mark); stroke-width: 4.2; stroke-linecap: round; stroke-linejoin: round; }
    .lucky .mark { stroke-width: 3.4; }
    .ripple { fill: none; stroke-width: 3; opacity: 0; }
    .proved .ripple { stroke: var(--stamp-proved-hi); }
    .lucky .ripple { stroke: var(--stamp-lucky-hi); }

    /* Stamped in: drops from above, overshoots and rests at a slight tilt. */
    .go .seal-g { transform-box: view-box; transform-origin: 32px 32px; animation: ss-stamp 520ms var(--ease-spring, cubic-bezier(0.34, 1.56, 0.64, 1)) both; }
    .go .ripple { transform-box: view-box; transform-origin: 32px 32px; animation: ss-ripple 640ms ease-out 180ms both; }
    .go .txt { animation: ss-text 300ms ease-out 200ms both; }
    .lucky.go .seal-g { animation-name: ss-stamp-wink; }
    @keyframes ss-stamp {
      0% { transform: scale(1.9) rotate(-26deg); opacity: 0; }
      45% { transform: scale(0.9) rotate(-4deg); opacity: 1; }
      70% { transform: scale(1.05) rotate(-9deg); }
      100% { transform: scale(1) rotate(-7deg); }
    }
    @keyframes ss-stamp-wink {
      0% { transform: scale(1.9) rotate(30deg); opacity: 0; }
      45% { transform: scale(0.9) rotate(-6deg); opacity: 1; }
      62% { transform: scale(1.04) rotate(8deg); }
      80% { transform: scale(1) rotate(-3deg); }
      100% { transform: scale(1) rotate(0deg); }
    }
    @keyframes ss-ripple {
      0% { transform: scale(0.7); opacity: 0.9; }
      100% { transform: scale(1.35); opacity: 0; }
    }
    @keyframes ss-text { from { opacity: 0; transform: translateX(-6px); } to { opacity: 1; transform: none; } }
    .proved:not(.go) .seal-g { transform-box: view-box; transform-origin: 32px 32px; transform: rotate(-7deg); }

    /* Plain: a casefile rubber stamp in ink, and the note beside it. */
    .pl { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); }
    .pl .stamp {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 5px 12px 5px 9px;
      font-family: var(--font-ui); font-size: 0.8rem; font-weight: 600;
      letter-spacing: 0.14em; text-transform: uppercase; line-height: 1.2;
      border: 3px double currentColor; border-radius: var(--radius-xs, 3px);
      transform: rotate(-2deg);
    }
    .pl.proved .stamp { color: var(--primary-text); }
    .pl.lucky .stamp { color: var(--text-soft); border-style: dashed; border-width: 1.5px; padding: 6px 13px 6px 10px; }
    .pl .pm { width: 16px; height: 16px; flex: none; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .pl .pm .dot { fill: currentColor; stroke: none; }
    .pl .sub { font-size: 0.95rem; color: var(--text-soft); flex: 1 1 14rem; }
    .pl.go { animation: ss-rise var(--motion-reveal, 220ms) var(--motion-reveal-ease, ease-out) both; }
    @keyframes ss-rise { from { opacity: 0; transform: translateY(var(--motion-reveal-rise, 6px)); } to { opacity: 1; transform: none; } }

    /* Comic: an ink burst with a print shadow, the note in a caption box. */
    .cm { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); }
    .cm .burst { position: relative; width: 140px; height: 82px; flex: none; display: grid; place-items: center; }
    .cm .burst svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    .cm .b-shadow { fill: var(--comic-shadow); }
    .cm .b-fill { stroke: var(--comic-ink); stroke-width: 3; stroke-linejoin: round; }
    .cm.proved .b-fill { fill: var(--comic-sfx-fill); }
    .cm.lucky .b-fill { fill: var(--comic-tone-sky); }
    .cm .word {
      position: relative; font-family: var(--comic-font-display); font-size: 1.15rem; letter-spacing: 0.02em;
      color: var(--comic-ink); transform: rotate(-6deg);
    }
    .cm.lucky .word { transform: rotate(5deg); }
    .cm .sub {
      flex: 1 1 12rem; padding: var(--space-1) var(--space-3);
      font-family: var(--comic-font-letter); font-weight: var(--fw-strong); color: var(--comic-caption-ink);
      background: var(--comic-caption-fill); border: var(--comic-ink-w-thin) solid var(--comic-ink);
      border-radius: var(--radius-xs, 3px);
    }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    .cm.go .burst { animation: ss-pop 420ms var(--comic-spring, cubic-bezier(0.34, 1.56, 0.64, 1)) both; }
    .cm.go .sub { animation: ss-text 260ms ease-out 180ms both; }
    @keyframes ss-pop { 0% { transform: scale(0.3) rotate(-14deg); opacity: 0; } 100% { transform: none; opacity: 1; } }

    @media (prefers-reduced-motion: reduce) {
      .go .seal-g, .go .ripple, .go .txt, .pl.go, .cm.go .burst, .cm.go .sub { animation: none; }
      .go .ripple { opacity: 0; }
      .proved.go .seal-g { transform: rotate(-7deg); }
    }
    @media (max-width: 420px) {
      .seal { width: 56px; height: 56px; }
      .title { font-size: 1.15rem; }
    }
  `;

  constructor() {
    super();
    this.kind = 'proved';
    this.note = '';
    this.look = docLook();
    this._played = false;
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

  willUpdate(changed) {
    // Stamp once on first show and again whenever the kind changes.
    if (changed.has('kind')) this._go = !reduced();
  }

  render() {
    const kind = this.kind === 'lucky' ? 'lucky' : 'proved';
    const c = COPY[kind];
    const sub = this.note || c.sub;
    const go = this._go ? 'go' : '';
    if (this.look === 'plain') {
      return html`<div class="pl ${kind} ${go}" role="status">
        <span class="stamp">${kind === 'proved' ? plainTick : plainWink}<span>${c.plain}</span></span>
        <p class="sub">${sub}</p>
      </div>`;
    }
    if (this.look === 'comic') {
      return html`<div class="cm ${kind} ${go}" role="status">
        <span class="burst" aria-hidden="true">
          <svg viewBox="0 0 132 76" focusable="false"><path class="b-shadow" d=${burst} transform="translate(5 6)"></path><path class="b-fill" d=${burst}></path></svg>
          <span class="word">${c.comic}</span>
        </span>
        <p class="sub"><span class="sr">${c.title}. </span>${sub}</p>
      </div>`;
    }
    return html`<div class="st ${kind} ${go}" role="status">
      <svg class="seal" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <circle class="ripple" cx="32" cy="32" r="28"></circle>
        <g class="seal-g">${kind === 'proved' ? sealProved : sealLucky}</g>
      </svg>
      <div class="txt">
        <p class="title">${c.title}</p>
        <p class="sub">${sub}</p>
      </div>
    </div>`;
  }
}

if (!customElements.get('skill-stamp')) customElements.define('skill-stamp', SkillStamp);
