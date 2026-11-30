import { LitElement, html, svg, css, nothing } from 'lit';
import { EventBus } from '../../EventBus.js';
import { STAKES } from '../../metacog/stakes.js';

/**
 * <stake-chip> - the shared confidence chip (Q-135a S4; fun spec mechanic 3).
 * The learner puts down a stake: pebble (a guess), stone (think so) or
 * boulder (sure). Plain look: 1, 2 or 3 pins. Comic look: ink-rimmed panels.
 * What the levels mean is core/metacog/stakes.js (STAKES); this file only
 * draws them. Q-135b (maths) and Q-135c (science/SST) reuse it unchanged.
 *
 * Props (all reactive; value/disabled/compact also work as attributes):
 *   value     null | 1 | 2 | 3   the chosen stake (null = none yet)
 *   disabled  boolean            shows the stake, takes no input
 *   label     string             the question, default "How sure are you?"
 *   compact   boolean            one short row (icon + word), for tight hosts
 *
 * Event: 'stake-chosen' { detail: { level } }, bubbles + composed, on every
 * change made by the learner (tap, Space/Enter, arrow keys). Never fired for
 * a value the host sets. The chip writes nothing: the host calls
 * core/metacog/thinkingLog.js logStake(profileId, level, correct, ids, ctx)
 * with the last chosen level once the answer is graded.
 *
 * Keyboard: one roving radiogroup tab stop; Left/Up and Right/Down move and
 * choose, Home/End jump. 44 px targets, --focus-ring. Reduced motion: no
 * drop, the rock is drawn in its still end pose. No verdict colours, no XP,
 * no timer, no sound: a stake is not a verdict.
 */

// Learner-facing words per stake id (UI copy only; the meaning is STAKES).
const WORDS = { pebble: 'A guess', stone: 'Think so', boulder: 'Sure' };
const ROCK_NAMES = { pebble: 'pebble', stone: 'stone', boulder: 'boulder' };

// Rocks in a 56 x 40 box, resting on a soft contact shadow at y = 37:
// body, cushion shade (bottom band), highlight, optional crack, shadow rx.
const ROCKS = {
  pebble: {
    body: 'M17.5 34 C16.5 28.5 21.5 23.5 28.5 23.5 C35 23.5 39.5 27.5 39 32.5 C38.6 35.5 35 36.6 28 36.6 C21.5 36.6 18 36 17.5 34 Z',
    shade: 'M17.6 33 C21 34.4 28 34.8 33 34.4 C36 34.1 38.2 33 39 31.6 C39 34.8 35.5 36.6 28 36.6 C21.5 36.6 18 36 17.6 33 Z',
    hi: 'M21.5 28.4 C22.8 26.4 25 25.3 27 25.2',
    rx: 13,
  },
  stone: {
    body: 'M11.5 32 C10.5 25 14 18.5 21 16 C27 14 35 14.6 40.5 19 C44.5 22.5 45.6 28 44.6 32.6 C43.8 35.8 39 36.8 28 36.8 C17 36.8 12 35.4 11.5 32 Z',
    shade: 'M11.6 31 C17 33.2 27 33.8 35 33.2 C40 32.8 43.6 31.4 45 29.6 C45.1 31 44.9 31.9 44.6 32.6 C43.8 35.8 39 36.8 28 36.8 C17 36.8 12 35.4 11.6 31 Z',
    hi: 'M16 25.5 C17.4 22 20.4 19.4 24.5 18.2',
    rx: 19,
  },
  boulder: {
    body: 'M3.5 31 C2.5 21 8 11 18 6.5 C27 2.5 39 3.5 46.5 11 C52 16.5 54 24 53 31 C52.4 35.4 46 37 28 37 C10 37 4 35.5 3.5 31 Z',
    shade: 'M3.6 29.5 C11 32.4 24 33.2 36 32.6 C44 32.2 50.5 30.6 53.4 28 C53.4 29 53.2 30 53 31 C52.4 35.4 46 37 28 37 C10 37 4 35.5 3.6 29.5 Z',
    hi: 'M9.5 20.5 C11.5 14.5 16 10 22 7.8',
    crack: 'M36.5 4.4 L33.2 11 L37.2 15.2 L34.4 21',
    rx: 27,
  },
};

const reducedMotion = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const htmlLook = () => globalThis.document?.documentElement?.getAttribute('data-look') || 'quill';

export class StakeChip extends LitElement {
  static properties = {
    value: { type: Number, reflect: true },
    disabled: { type: Boolean, reflect: true },
    label: { type: String },
    compact: { type: Boolean, reflect: true },
    look: { type: String, state: true },
  };

  static styles = css`
    :host { display: block; color: var(--text-main); font-family: var(--font-family); }
    .q {
      margin: 0 0 var(--space-2); font-weight: var(--fw-strong); font-size: 1rem; line-height: 1.35;
      color: var(--text-main);
    }
    .row { display: flex; gap: var(--space-2); margin: 0; padding: 0; }
    button {
      flex: 1 1 0; min-width: 0; min-height: 44px; font: inherit; cursor: pointer;
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-1);
      padding: var(--space-2) var(--space-2) var(--space-2);
      color: var(--text-main); background: var(--bg-panel);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
      box-shadow: var(--press-1) var(--lip-color);
      transition: background-color var(--motion-fast) ease, border-color var(--motion-fast) ease;
      -webkit-tap-highlight-color: transparent;
    }
    button:not([disabled]):hover { border-color: var(--border-hover); }
    button:not([disabled]):active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    button:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
    button[aria-checked="true"] {
      background: var(--primary-light); border-color: var(--primary-color);
      box-shadow: var(--press-1) var(--primary-hover);
    }
    button[disabled] { cursor: default; }
    :host([disabled]) button[aria-checked="false"] { opacity: 0.5; }
    .word { font-weight: var(--fw-strong); font-size: 0.95rem; line-height: 1.2; text-align: center; }
    button[aria-checked="true"] .word { color: var(--stake-word-on, var(--primary-text)); }
    svg.icon { width: 56px; height: 40px; flex: none; overflow: visible; }
    .ground { stroke: var(--stake-ground); stroke-width: 2; stroke-linecap: round; }
    .contact { fill: var(--stake-ground); }
    .body { fill: var(--stake-rock); }
    .shade { fill: var(--stake-rock-shade); }
    .rim { fill: none; stroke: var(--stake-rock-rim); stroke-width: 2; stroke-linejoin: round; }
    .hi { fill: none; stroke: var(--stake-rock-hi); stroke-width: 2.2; stroke-linecap: round; }
    .crack { fill: none; stroke: var(--stake-rock-rim); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
    .pin-head { fill: var(--bg-surface); stroke: var(--text-muted); stroke-width: 1.6; }
    .pin-needle { stroke: var(--text-muted); stroke-width: 1.6; stroke-linecap: round; }
    button[aria-checked="true"] .pin-head { fill: var(--primary-color); stroke: var(--primary-color); }
    button[aria-checked="true"] .pin-needle { stroke: var(--primary-color); }
    .rock { transform-box: fill-box; transform-origin: 50% 100%; }

    /* Compact: one short row, icon beside the word. */
    :host([compact]) .q { font-size: 0.9rem; margin-bottom: var(--space-1); }
    :host([compact]) .row { gap: var(--space-1); }
    :host([compact]) button { flex: 1 1 auto; flex-direction: row; gap: var(--space-1); padding: var(--space-1) var(--space-2); }
    :host([compact]) svg.icon { width: 31px; height: 22px; }
    :host([compact]) .word { font-size: 0.85rem; white-space: nowrap; }
    /* A narrow host (a comic card, a predict-grid column): a word may wrap
       between words, a stake is never narrower than its icon and longest word
       (nothing is cut), and as a last resort a stake moves to a second line. */
    :host([compact]) .row { flex-wrap: wrap; }
    :host([compact]) button { flex-basis: 0; min-width: min-content; }
    @media (max-width: 420px) {
      :host([compact]) .word { white-space: normal; line-height: 1.15; text-align: start; }
      /* P-142 S3-2: a slimmer side pad keeps Think so on one line in a phone-wide row. */
      :host([compact]) button { padding-inline: var(--space-1); }
    }

    /* Plain: a sober casefile row. Flat, fine rim, no lip, no travel. */
    :host([data-look="plain"]) .q { font-weight: var(--fw-medium, 600); font-size: 0.95rem; color: var(--text-soft); }
    :host([data-look="plain"]) button {
      box-shadow: none; border-width: 1px; background: var(--bg-surface); transition: none;
    }
    :host([data-look="plain"]) button:not([disabled]):active { transform: none; }
    :host([data-look="plain"]) button[aria-checked="true"] {
      background: var(--primary-light); border-color: var(--primary-color); box-shadow: inset 0 0 0 1px var(--primary-color);
    }
    :host([data-look="plain"]) .word { font-weight: var(--fw-medium, 600); }

    /* Comic: each stake is a small ink panel with an offset print shadow; the
       question is a narrator caption box. */
    :host([data-look="comic"]) .q {
      display: inline-block; padding: var(--space-1) var(--space-3);
      font-family: var(--comic-font-letter); font-weight: var(--fw-strong);
      background: var(--comic-caption-fill); color: var(--comic-caption-ink);
      border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: var(--radius-xs, 3px);
    }
    :host([data-look="comic"]) .row { gap: var(--space-3); padding: 0 6px 6px 0; }
    :host([data-look="comic"][compact]) .row { gap: var(--space-2); }
    :host([data-look="comic"]) button {
      background: var(--comic-paper); color: var(--comic-text);
      border: var(--comic-ink-w) solid var(--comic-ink); border-radius: var(--radius-sm, 6px);
      box-shadow: var(--comic-offset) 0 var(--comic-shadow);
    }
    :host([data-look="comic"]) button:not([disabled]):active { transform: translate(3px, 3px); box-shadow: 2px 3px 0 var(--comic-shadow); }
    :host([data-look="comic"]) button[aria-checked="true"] { background: var(--comic-tone-sky); border-color: var(--comic-ink); }
    :host([data-look="comic"]) .word { font-family: var(--comic-font-letter); color: var(--comic-text); }
    :host([data-look="comic"]) button[aria-checked="true"] .word { color: var(--comic-text); }
    :host([data-look="comic"]) .rim, :host([data-look="comic"]) .crack { stroke: var(--comic-ink); }
    :host([data-look="comic"]) .rim { stroke-width: 2.6; }
    :host([data-look="comic"]) .ground { stroke: var(--comic-ink); }
    :host([data-look="comic"]) .contact { fill: var(--comic-shadow); opacity: 0.35; }
    :host([data-look="comic"]) :focus-visible { outline-color: var(--comic-focus-ring); }

    @media (prefers-reduced-motion: reduce) {
      button { transition: none; }
      button:not([disabled]):active, :host([data-look="comic"]) button:not([disabled]):active { transform: none; }
    }
  `;

  constructor() {
    super();
    this.value = null;
    this.disabled = false;
    this.label = 'How sure are you?';
    this.compact = false;
    this.look = htmlLook();
    this._focusIdx = null;
    this._dropLevel = null;
    this._onLook = ({ look } = {}) => this._setLook(look || htmlLook());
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

  get _level() { const v = Number(this.value); return v >= 1 && v <= 3 ? v : null; }

  _choose(level, focus) {
    if (this.disabled) return;
    const changed = level !== this._level;
    this.value = level;
    this._focusIdx = level - 1;
    if (changed) {
      this._dropLevel = level;
      this.dispatchEvent(new CustomEvent('stake-chosen', { bubbles: true, composed: true, detail: { level } }));
    }
    if (focus) this.updateComplete.then(() => this.renderRoot.querySelectorAll('button')[level - 1]?.focus());
  }

  _onKey(e) {
    if (this.disabled) return;
    const cur = this._focusIdx ?? (this._level ? this._level - 1 : 0);
    let next = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (cur + 1) % 3;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (cur + 2) % 3;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = 2;
    else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); this._choose(cur + 1, true); return; }
    if (next == null) return;
    e.preventDefault();
    this._choose(next + 1, true);
  }

  updated(changed) {
    super.updated?.(changed);
    if (this._dropLevel == null) return;
    const level = this._dropLevel;
    this._dropLevel = null;
    if (this.look === 'plain' || reducedMotion()) return;
    const rock = this.renderRoot.querySelectorAll('button')[level - 1]?.querySelector('.rock');
    if (!rock?.animate) return;
    // The stake is put down: it drops a little, lands with a small squash and
    // settles. Heavier stakes drop from higher and squash a little more.
    const h = [6, 9, 12][level - 1];
    const sq = [0.06, 0.08, 0.1][level - 1];
    rock.animate([
      { transform: `translateY(-${h}px) scale(0.96, 1.04)`, opacity: 0.4, offset: 0 },
      { transform: 'translateY(0) scale(1, 1)', opacity: 1, offset: 0.5, easing: 'ease-out' },
      { transform: `translateY(0) scale(${1 + sq}, ${1 - sq})`, offset: 0.68 },
      { transform: 'translateY(0) scale(1, 1)', offset: 1 },
    ], { duration: 340 + level * 30, easing: 'ease-in' });
  }

  _rock(id) {
    const r = ROCKS[id];
    return svg`<ellipse class="contact" cx="28" cy="37.2" rx=${r.rx} ry="2"></ellipse>
      <g class="rock">
        <path class="body" d=${r.body}></path>
        <path class="shade" d=${r.shade}></path>
        <path class="hi" d=${r.hi}></path>
        ${r.crack ? svg`<path class="crack" d=${r.crack}></path>` : nothing}
        <path class="rim" d=${r.body}></path>
      </g>`;
  }

  _pins(n) {
    // Push pins in a row, centred; needle down to the board line.
    const xs = n === 1 ? [28] : n === 2 ? [20, 36] : [12, 28, 44];
    return svg`<line class="ground" x1="6" y1="37" x2="50" y2="37"></line>
      ${xs.map((x) => svg`<g class="rock">
        <line class="pin-needle" x1=${x} y1="22" x2=${x} y2="34"></line>
        <circle class="pin-head" cx=${x} cy="17" r="6"></circle></g>`)}`;
  }

  render() {
    const level = this._level;
    const plain = this.look === 'plain';
    const focusIdx = this._focusIdx ?? (level ? level - 1 : 0);
    return html`
      ${this.label ? html`<p class="q" id="q">${this.label}</p>` : nothing}
      <div class="row" role="radiogroup" aria-labelledby=${this.label ? 'q' : nothing}
        aria-label=${this.label ? nothing : 'How sure are you?'} aria-disabled=${this.disabled ? 'true' : 'false'}
        @keydown=${this._onKey}>
        ${STAKES.map((s, i) => {
          const on = level === s.level;
          const name = plain
            ? `${WORDS[s.id]}, ${s.pins} ${s.pins === 1 ? 'pin' : 'pins'}`
            : `${WORDS[s.id]}, a ${ROCK_NAMES[s.id]}`;
          return html`<button type="button" role="radio" aria-checked=${on ? 'true' : 'false'}
            aria-label=${name} tabindex=${i === focusIdx ? '0' : '-1'} ?disabled=${this.disabled}
            @click=${() => this._choose(s.level, false)} @focus=${() => { this._focusIdx = i; }}>
            <svg class="icon" viewBox="0 0 56 40" aria-hidden="true" focusable="false">
              ${plain ? this._pins(s.pins) : this._rock(s.id)}</svg>
            <span class="word">${WORDS[s.id]}</span>
          </button>`;
        })}
      </div>`;
  }
}

if (!customElements.get('stake-chip')) customElements.define('stake-chip', StakeChip);
