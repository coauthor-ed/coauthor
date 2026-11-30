import { LitElement, html, svg, css, nothing } from 'lit';
import { EventBus } from '../../EventBus.js';
import { btn3dStyles } from '../../../ui/sharedStyles.js';

/**
 * <break-it-goal> - one break-it goal card of a simulation (Q-135c S3): "Break it: make the
 * foil throw one back." Optional, never gates Next, no XP. View only: the host (content-block via
 * simWorlds.js) decides when the goal is met (SceneWorlds.goalMet) and logs `break-it`.
 *
 * Props: goal (string), done (string, shown once met), world (the start world's label, '' = none),
 *        state ('idle' | 'trying' | 'done'), index / total (1-based, "1 of 2" when total > 1).
 * Event: `break-it-try` (bubbles, not composed): "Try it" / "Start again" was pressed.
 * Text arrives as plain strings and goes through Lit text bindings (escaped).
 *
 * Looks (from <html data-look>, mirrored onto the host): Quill (a rimmed card with a lip; met =
 * a green rosette seal with a crack stamped in with a spring; Quill himself cheers from outside,
 * through the host's cue:found), plain (a ruled note; met = a casefile rubber stamp, a fade and
 * a 6px rise), comic (paper and ink, a caption-box kicker; met = an ink burst with a print
 * shadow). Reduced motion: the end pose. Every control is at least 44px tall.
 */

const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const docLook = () => {
  const l = globalThis.document?.documentElement?.getAttribute('data-look');
  return l === 'plain' || l === 'comic' ? l : 'quill';
};

// A hammer meeting a cracked tile: the kicker glyph (stroke = currentColor).
const hammer = svg`<path d="M3.5 20.5 L11 13"></path><path d="M9 6.5 L13.5 2.5 L18.5 7.5 L14.5 11.5 Z"></path><path d="M12 9 L15.5 5.5" class="faint"></path><path d="M16 15 L18 17.5 L16.6 19 L19.5 21.2"></path>`;

// The met seal: a 12-lobed rosette with a zigzag crack through its face.
const rosette = (() => {
  const n = 12; const ro = 29; const ri = 25.5;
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
const seal = svg`
  <path class="s-body" d=${rosette}></path>
  <circle class="s-shade" cx="32" cy="33.5" r="18"></circle>
  <circle class="s-face" cx="32" cy="32" r="17"></circle>
  <path class="s-hi" d="M20 25 C22 20.8 25.6 18 30 17.4"></path>
  <path class="s-rim" d=${rosette}></path>
  <path class="s-crack" d="M30 15.5 L34.5 24 L28.5 30.5 L35.5 37 L30.5 48.5"></path>`;

// A comic burst (10 points) in a 132 x 76 box.
const burst = (() => {
  const n = 10; let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? 0.72 : 1;
    d += `${i ? 'L' : 'M'}${(66 + r * 62 * Math.cos(a)).toFixed(1)} ${(38 + r * 35 * Math.sin(a)).toFixed(1)} `;
  }
  return `${d}Z`;
})();

export class BreakItGoal extends LitElement {
  static properties = {
    goal: { type: String },
    done: { type: String },
    world: { type: String },
    state: { type: String, reflect: true },
    index: { type: Number },
    total: { type: Number },
    look: { type: String, state: true },
  };

  static styles = [btn3dStyles, css`
    :host { display: block; flex: 1 1 100%; min-width: 0; color: var(--text-main); font-family: var(--font-family); }
    *, *::before, *::after { box-sizing: border-box; }
    .bi {
      position: relative; display: grid; gap: var(--space-2);
      padding: var(--space-3) var(--space-4) var(--space-3);
      background: var(--bg-base); border: var(--rule-w, 2px) solid var(--border-color);
      border-radius: var(--radius-lg); box-shadow: var(--lip-tile, 0 4px 0) var(--border-color);
      transition: border-color 200ms ease-out, box-shadow 200ms ease-out;
    }
    :host([state='trying']) .bi { border-color: var(--primary-color); box-shadow: var(--lip-tile, 0 4px 0) var(--primary-color); }
    :host([state='done']) .bi { border-color: var(--stamp-proved); box-shadow: var(--lip-tile, 0 4px 0) var(--stamp-proved-rim); }
    .kick {
      display: flex; align-items: center; gap: var(--space-2); margin: 0;
      font-family: var(--font-heading); font-size: 0.8rem; font-weight: var(--fw-heavy);
      letter-spacing: 0.08em; text-transform: uppercase; color: var(--primary-text);
    }
    .badge {
      width: 32px; height: 32px; flex: none; display: grid; place-items: center; border-radius: 10px;
      background: var(--primary-color); color: var(--on-primary);
      box-shadow: 0 3px 0 color-mix(in srgb, var(--primary-color) 60%, var(--text-main));
      transform: rotate(-6deg);
    }
    .ic { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .ic .faint { opacity: 0.5; }
    .count { margin-left: auto; font-family: var(--font-ui, inherit); letter-spacing: 0.02em; text-transform: none; font-weight: var(--fw-strong); color: var(--text-muted); }
    .goal { margin: 0; font-family: var(--font-heading); font-size: 1.08rem; font-weight: var(--fw-strong); line-height: 1.35; }
    .row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); }
    .row .btn-3d { min-height: 44px; }
    .from { margin: 0; color: var(--text-muted); font-size: 0.92rem; line-height: 1.35; }
    .from b { color: var(--text-main); font-weight: var(--fw-heavy); }

    /* Met (Quill): the seal stamps in beside the done line. */
    .met { display: flex; align-items: center; gap: var(--space-3); }
    .seal { width: 64px; height: 64px; flex: none; overflow: visible; }
    .s-body, .s-face { fill: var(--stamp-proved); }
    .s-shade { fill: var(--stamp-proved-shade); }
    .s-hi { fill: none; stroke: var(--stamp-proved-hi); stroke-width: 2.6; stroke-linecap: round; }
    .s-rim { fill: none; stroke: var(--stamp-proved-rim); stroke-width: 2.4; stroke-linejoin: round; }
    .s-crack { fill: none; stroke: var(--stamp-mark); stroke-width: 4; stroke-linecap: round; stroke-linejoin: round; }
    .met-t { margin: 0; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.2rem; line-height: 1.15; }
    .met-s { margin: 2px 0 0; color: var(--text-muted); font-size: 0.95rem; line-height: 1.4; }
    .go .seal-g { transform-box: view-box; transform-origin: 32px 32px; animation: bi-stamp 520ms var(--ease-spring, cubic-bezier(0.34, 1.56, 0.64, 1)) both; }
    .go .met-txt { animation: bi-text 300ms ease-out 200ms both; }
    .seal-g { transform-box: view-box; transform-origin: 32px 32px; transform: rotate(-8deg); }
    @keyframes bi-stamp {
      0% { transform: scale(1.9) rotate(-30deg); opacity: 0; }
      45% { transform: scale(0.88) rotate(-4deg); opacity: 1; }
      70% { transform: scale(1.05) rotate(-10deg); }
      100% { transform: scale(1) rotate(-8deg); }
    }
    @keyframes bi-text { from { opacity: 0; transform: translateX(-6px); } to { opacity: 1; transform: none; } }

    /* Plain: a ruled note; met = a casefile rubber stamp. */
    :host([data-look='plain']) .bi { background: var(--bg-surface); border-width: 1px; border-radius: var(--radius-md, 8px); box-shadow: none; border-left-width: 3px; }
    :host([data-look='plain'][state='trying']) .bi { box-shadow: none; }
    :host([data-look='plain'][state='done']) .bi { border-color: var(--border-color); border-left-color: var(--primary-color); box-shadow: none; }
    :host([data-look='plain']) .kick { font-family: var(--font-ui, inherit); font-weight: 600; font-size: 0.75rem; letter-spacing: 0.14em; color: var(--text-soft, var(--text-muted)); }
    :host([data-look='plain']) .badge { width: auto; height: auto; background: none; color: var(--primary-text); box-shadow: none; transform: none; }
    :host([data-look='plain']) .goal { font-size: 1rem; }
    :host([data-look='plain']) .pstamp {
      display: inline-flex; align-items: center; padding: 5px 12px; flex: none;
      font-family: var(--font-ui, inherit); font-size: 0.8rem; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase;
      color: var(--primary-text); border: 3px double currentColor; border-radius: var(--radius-xs, 3px); transform: rotate(-2deg);
    }
    :host([data-look='plain']) .go { animation: bi-rise var(--motion-reveal, 220ms) var(--motion-reveal-ease, ease-out) both; }
    :host([data-look='plain']) .met-s { color: var(--text-soft, var(--text-muted)); margin: 0; }
    @keyframes bi-rise { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }

    /* Comic: paper and ink; met = an ink burst. */
    :host([data-look='comic']) .bi {
      background: var(--comic-paper); color: var(--comic-text); border: var(--comic-ink-w, 3px) solid var(--comic-ink);
      border-radius: var(--radius-sm, 6px); box-shadow: 4px 5px 0 var(--comic-shadow);
    }
    :host([data-look='comic'][state='done']) .bi { border-color: var(--comic-ink); box-shadow: 4px 5px 0 var(--comic-shadow); }
    :host([data-look='comic']) .kick {
      justify-self: start; padding: 3px 10px; font-family: var(--comic-font-letter, inherit); color: var(--comic-caption-ink);
      background: var(--comic-caption-fill); border: var(--comic-ink-w-thin, 2px) solid var(--comic-ink); border-radius: var(--radius-xs, 3px);
    }
    :host([data-look='comic']) .badge { width: 22px; height: 22px; background: none; color: var(--comic-ink); box-shadow: none; }
    :host([data-look='comic']) .count { color: var(--comic-caption-next); }
    :host([data-look='comic']) .goal { font-family: var(--comic-font-letter, inherit); color: var(--comic-text); }
    :host([data-look='comic']) .from { color: var(--comic-text-soft); }
    :host([data-look='comic']) .from b { color: var(--comic-text); }
    :host([data-look='comic']) .burst { position: relative; width: 132px; height: 76px; flex: none; display: grid; place-items: center; }
    :host([data-look='comic']) .burst svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
    :host([data-look='comic']) .b-shadow { fill: var(--comic-shadow); }
    :host([data-look='comic']) .b-fill { fill: var(--comic-sfx-fill); stroke: var(--comic-caption-ink); stroke-width: 3; stroke-linejoin: round; }
    :host([data-look='comic']) .word { position: relative; font-family: var(--comic-font-display, inherit); font-size: 1.05rem; color: var(--comic-caption-ink); transform: rotate(-6deg); }
    :host([data-look='comic']) .met-s { color: var(--comic-text); font-family: var(--comic-font-letter, inherit); font-weight: var(--fw-strong); }
    :host([data-look='comic']) .go .burst { animation: bi-pop 420ms var(--comic-spring, cubic-bezier(0.34, 1.56, 0.64, 1)) both; }
    @keyframes bi-pop { 0% { transform: scale(0.3) rotate(-14deg); opacity: 0; } 100% { transform: none; opacity: 1; } }

    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    @media (prefers-reduced-motion: reduce) {
      .go .seal-g, .go .met-txt, :host([data-look]) .go, :host([data-look='comic']) .go .burst { animation: none; }
    }
    @media (max-width: 420px) { .seal { width: 54px; height: 54px; } .bi { padding: var(--space-3); } }
  `];

  constructor() {
    super();
    this.goal = '';
    this.done = '';
    this.world = '';
    this.state = 'idle';
    this.index = 1;
    this.total = 1;
    this.look = docLook();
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
    // Stamp in only when the goal is met while shown (not on a remount that starts done).
    if (changed.has('state')) this._go = this.state === 'done' && changed.get('state') !== undefined && !reduced();
  }

  _try() { this.dispatchEvent(new CustomEvent('break-it-try', { bubbles: true })); }

  _met() {
    const go = this._go ? 'go' : '';
    const doneTxt = this.done || 'You broke it.';
    if (this.look === 'plain') {
      return html`<div class="met ${go}" role="status"><span class="pstamp">Done</span><p class="met-s">${doneTxt}</p></div>`;
    }
    if (this.look === 'comic') {
      return html`<div class="met ${go}" role="status">
        <span class="burst" aria-hidden="true"><svg viewBox="0 0 132 76" focusable="false"><path class="b-shadow" d=${burst} transform="translate(5 6)"></path><path class="b-fill" d=${burst}></path></svg><span class="word">CRACKED!</span></span>
        <p class="met-s"><span class="sr">Broken. </span>${doneTxt}</p></div>`;
    }
    return html`<div class="met ${go}" role="status">
      <svg class="seal" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><g class="seal-g">${seal}</g></svg>
      <div class="met-txt"><p class="met-t">You broke it!</p><p class="met-s">${doneTxt}</p></div></div>`;
  }

  render() {
    const plain = this.look === 'plain';
    const done = this.state === 'done';
    const trying = this.state === 'trying';
    return html`
      <div class="bi">
        <p class="kick"><span class="badge"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${hammer}</svg></span>
          ${plain ? 'Test the model' : 'Break it'}
          ${this.total > 1 ? html`<span class="count">${this.index} of ${this.total}</span>` : nothing}</p>
        <p class="goal">${this.goal}</p>
        ${done ? this._met() : html`
          <div class="row">
            <button type="button" class="btn-3d ${trying ? 'btn-secondary' : 'btn-primary'}" @click=${() => this._try()}>${trying ? 'Start again' : 'Try it'}</button>
            ${this.world ? html`<p class="from">${trying ? 'Started in' : 'Starts in'} <b>${this.world}</b></p>` : nothing}
          </div>`}
      </div>`;
  }
}

if (!customElements.get('break-it-goal')) customElements.define('break-it-goal', BreakItGoal);
