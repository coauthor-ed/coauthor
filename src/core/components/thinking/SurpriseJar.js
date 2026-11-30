import { LitElement, html, svg, css, nothing } from 'lit';
import { daysLeft } from '../../metacog/surprise.js';

/**
 * <surprise-jar> and <surprise-drop> - the surprise jar view (Q-135a S4;
 * fun spec mechanic 3). A view only: card states come from
 * core/metacog/surprise.js jar(events, now).cards; this file never reads the
 * store and never navigates.
 *
 * <surprise-jar>
 *   .cards   jar().cards  [{ cardId, questionKey, stake, foundAt, state, nextDay }]
 *   .titles  optional { questionKey: short title } (shown on cracked and kept cards)
 *   .now     optional Date (for "opens in N days"; default: now)
 *   drop(card)     the "You found a surprise!" card, then the card lands in the jar
 *   crack(cardId)  plays the break on a card the host has already set to 'cracked'
 *   fires surprise-open { cardId } when a due card is tapped (the host routes
 *   to practice, on the dashboard only).
 * <surprise-drop>
 *   drop(card): Promise   the same found card on its own, for a lesson host
 *   (an inline card, no mascot act; it hides itself after a few seconds).
 *
 * Looks: Quill (stone eggs in a glass jar, flat chips with a lip, a spring),
 * plain (a sealed evidence envelope in a case file, a stamp not an animation),
 * comic (ink panels, halftone, a CRACK sfx). The look is mirrored from
 * <html data-look> onto the host (Firefox has no :host-context).
 * Reduced motion: every animation is skipped and the end pose shows.
 */

const DAY = 86400e3;
const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const docLook = () => {
  const l = globalThis.document?.documentElement?.getAttribute('data-look');
  return l === 'plain' || l === 'comic' ? l : 'quill';
};

// Mirrors <html data-look> onto the host as data-look and this.look.
const LookAttr = (Base) => class extends Base {
  static properties = { look: { type: String, state: true } };
  constructor() { super(); this.look = docLook(); }
  _syncLook() { this.look = docLook(); this.setAttribute('data-look', this.look); }
  connectedCallback() {
    super.connectedCallback();
    this._syncLook();
    const root = globalThis.document?.documentElement;
    if (root && typeof MutationObserver === 'function') {
      this._lookObs = new MutationObserver(() => this._syncLook());
      this._lookObs.observe(root, { attributes: true, attributeFilter: ['data-look'] });
    }
  }
  disconnectedCallback() { this._lookObs?.disconnect(); super.disconnectedCallback(); }
};

const stakeLine = (stake) => (stake === 'boulder' ? 'You were sure.' : 'You thought so.');


// ---------------------------------------------------------------- artwork
// Egg halves split on a zigzag crack line at y ~ 42 (viewBox 64 x 72).
const TOP = 'M6 42 C6 24 17 4 32 4 C47 4 58 24 58 42 L51 38 L44 45 L37 37 L30 45 L23 37 L16 45 L10 39 Z';
const BOT = 'M6 42 L10 39 L16 45 L23 37 L30 45 L37 37 L44 45 L51 38 L58 42 C58 60 47 70 32 70 C17 70 6 60 6 42 Z';

const egg = (state) => svg`
  <svg class="art egg" viewBox="0 0 64 72" aria-hidden="true" focusable="false">
    <ellipse class="floor" cx="32" cy="70" rx="22" ry="3"></ellipse>
    ${state === 'cracked' ? svg`<g class="prize">
      <rect x="19" y="14" width="26" height="32" rx="5"></rect>
      <path class="star" d="M32 20 L35 27 L42 28 L37 33 L38 40 L32 36.5 L26 40 L27 33 L22 28 L29 27 Z"></path>
    </g>` : nothing}
    <g class="bottom"><path class="shell" d=${BOT}></path>
      <path class="shade" d="M51 50 C50 60 43 65 34 66"></path></g>
    <g class="top"><path class="shell" d=${TOP}></path>
      <ellipse class="shine" cx="21" cy="20" rx="4.5" ry="8" transform="rotate(-22 21 20)"></ellipse>
      <circle class="speck" cx="41" cy="16" r="1.6"></circle><circle class="speck" cx="46" cy="26" r="1.2"></circle></g>
    ${state === 'cracked' ? nothing : svg`<g class="seal">
      <circle cx="32" cy="42" r="9"></circle><text x="32" y="46.2" text-anchor="middle">?</text></g>`}
    <g class="shards">
      <path d="M22 40 l-5 -3 l1 6 Z"></path><path d="M40 39 l6 -4 l0 7 Z"></path><path d="M31 37 l-2 -7 l5 3 Z"></path>
    </g>
  </svg>`;

// Plain: a sealed evidence envelope (viewBox 80 x 60); cracked = flap open, the sheet out.
const envelope = (state) => svg`
  <svg class="art env" viewBox="0 0 80 60" aria-hidden="true" focusable="false">
    ${state === 'cracked' ? svg`
      <path class="flap-open" d="M4 12 L40 -8 L76 12 Z"></path>
      <g class="sheet"><rect x="13" y="-2" width="54" height="34" rx="1"></rect>
        <path d="M19 6 H53 M19 12 H61 M19 18 H47"></path></g>` : nothing}
    <rect class="body" x="4" y="12" width="72" height="44" rx="2"></rect>
    ${state === 'cracked'
      ? svg`<path class="fold" d="M4 56 L33 34 M76 56 L47 34"></path>`
      : svg`<path class="flap" d="M4 12 L40 38 L76 12"></path><circle class="seal" cx="40" cy="38" r="5"></circle>`}
  </svg>`;

// ---------------------------------------------------------------- shared styles
const shared = css`
  :host { display: block; color: var(--text-main); font-family: var(--font-family); }
  * { box-sizing: border-box; }
  /* Egg palette (Quill): stone = blue tint, boulder = violet tint, from the accent tokens. */
  .art { display: block; overflow: visible; }
  .egg { width: 64px; height: 72px; }
  .egg .shell { fill: var(--egg-fill); stroke: var(--egg-rim); stroke-width: var(--egg-rim-w, 2.5); stroke-linejoin: round; }
  .egg .shade { fill: none; stroke: var(--egg-shade); stroke-width: 5; stroke-linecap: round; }
  .egg .shine { fill: var(--egg-shine); }
  .egg .speck { fill: var(--egg-rim); opacity: 0.45; }
  .egg .floor { fill: var(--egg-floor); }
  .egg .seal circle { fill: var(--accent-gold); stroke: var(--accent-amber); stroke-width: 2; }
  .egg .seal text { font: var(--fw-black, 900) 13px var(--font-ui, var(--font-family)); fill: var(--egg-seal-ink); }
  .egg .prize rect { fill: var(--accent-gold); stroke: var(--accent-amber); stroke-width: 2.5; }
  .egg .prize .star { fill: var(--bg-surface); stroke: var(--accent-amber); stroke-width: 1.2; stroke-linejoin: round; }
  .egg .shards path { fill: var(--egg-fill); stroke: var(--egg-rim); stroke-width: 1.5; opacity: 0; }
  .egg .top, .egg .bottom, .egg .prize, .egg .shards path { transform-box: view-box; }
  .egg .top { transform-origin: 8px 42px; }
  .egg .prize { transform-origin: 32px 46px; }
  /* Cracked end pose: the lid tips off, the prize card stands up. */
  .cracked .egg .top { transform: translate(-7px, 3px) rotate(-38deg); }
  .cracked .egg .prize { transform: translateY(-2px); }
  .cracked .egg { margin-top: 10px; }
  :host {
    --egg-fill: color-mix(in srgb, var(--accent-blue) 16%, var(--bg-surface));
    --egg-shade: color-mix(in srgb, var(--accent-blue) 30%, var(--bg-surface));
    --egg-rim: color-mix(in srgb, var(--accent-blue) 60%, var(--text-main));
    --egg-shine: color-mix(in srgb, var(--bg-surface) 80%, transparent);
    --egg-floor: color-mix(in srgb, var(--text-main) 12%, transparent);
    --egg-seal-ink: var(--text-main);
  }
  .boulder {
    --egg-fill: color-mix(in srgb, var(--accent-violet) 16%, var(--bg-surface));
    --egg-shade: color-mix(in srgb, var(--accent-violet) 30%, var(--bg-surface));
    --egg-rim: color-mix(in srgb, var(--accent-violet) 60%, var(--text-main));
  }
  .kept {
    --egg-fill: color-mix(in srgb, var(--text-muted) 14%, var(--bg-surface));
    --egg-shade: color-mix(in srgb, var(--text-muted) 24%, var(--bg-surface));
    --egg-rim: color-mix(in srgb, var(--text-muted) 75%, var(--bg-surface));
  }
  .kept .egg .seal circle { fill: var(--bg-panel-2); stroke: var(--egg-rim); }
  /* Envelope (plain). */
  .env { width: 80px; height: 60px; }
  .cracked .env { margin-top: 14px; }
  .env .body, .env .flap-open { fill: var(--bg-surface); stroke: var(--text-main); stroke-width: 1.2; stroke-linejoin: round; }
  .env .flap, .env .fold { fill: none; stroke: var(--text-main); stroke-width: 1.2; stroke-linejoin: round; }
  .env .seal { fill: var(--primary-color); }
  .env .sheet rect { fill: var(--bg-base); stroke: var(--text-muted); stroke-width: 1; }
  .env .sheet path { fill: none; stroke: var(--text-muted); stroke-width: 1.5; }
  .kept .env .seal { fill: var(--text-muted); }
  .stamp {
    display: inline-block; font: var(--fw-heavy, 800) var(--fs-kicker, 0.72rem)/1 var(--font-family);
    letter-spacing: 0.08em; text-transform: uppercase; padding: 4px 6px;
    border: 1.5px solid currentColor; border-radius: 3px; color: var(--primary-color);
    transform: rotate(-4deg); background: var(--bg-surface);
  }
  .stamp.muted { color: var(--text-muted); }
  .stamp.ink { color: var(--text-main); }
  @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
`;

// ---------------------------------------------------------------- <surprise-drop>
export class SurpriseDrop extends LookAttr(LitElement) {
  static properties = { _card: { state: true } };

  static styles = [shared, css`
    :host { margin: 0 0 var(--space-3); }
    :host(:not([open])) { display: none; }
    .found {
      display: flex; gap: var(--space-4); align-items: center;
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-lg); box-shadow: var(--press-1) var(--lip-color);
      padding: var(--space-3) var(--space-4);
    }
    .slot { flex: none; width: 72px; display: grid; place-items: center; }
    h3 { margin: 0 0 2px; font: var(--fw-heavy, 800) 1.1rem/1.25 var(--font-heading); }
    p { margin: 0; line-height: 1.45; font-size: var(--fs-small); color: var(--text-soft, var(--text-main)); }
    :host([data-look="plain"]) .found { box-shadow: none; border-left: 3px solid var(--primary-color); border-radius: var(--radius-sm); }
    :host([data-look="plain"]) h3 { font: var(--fw-strong, 600) 1rem/1.3 var(--font-family); }
    :host([data-look="comic"]) .found {
      border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px;
      box-shadow: var(--comic-offset) 0 var(--comic-shadow); background: var(--comic-paper);
    }
    :host([data-look="comic"]) h3 { font-family: var(--comic-font-display); font-weight: 400; letter-spacing: 0.02em; }
    :host([data-look="comic"]) .egg { --egg-rim: var(--comic-ink); --egg-rim-w: 3; }
  `];

  /** Show the found card for `card` ({ stake, cardId, ... }). Resolves when it hides. */
  async drop(card) {
    this._card = card || {};
    this.setAttribute('open', '');
    await this.updateComplete;
    if (!reduced()) {
      const el = this.renderRoot.querySelector('.slot .art');
      const box = this.renderRoot.querySelector('.found');
      if (this.look === 'plain') {
        box?.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.2,0,0,1)' });
      } else {
        box?.animate([{ opacity: 0, transform: 'scale(0.96)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' });
        el?.animate([
          { transform: 'translateY(-70px) rotate(-14deg)', opacity: 0 },
          { transform: 'translateY(0) rotate(4deg)', opacity: 1, offset: 0.55, easing: 'ease-in' },
          { transform: 'translateY(-10px) rotate(-2deg)', offset: 0.75 },
          { transform: 'none' },
        ], { duration: 720, easing: 'ease-out' });
      }
    }
    clearTimeout(this._hide);
    return new Promise((res) => {
      this._hide = setTimeout(() => { this.removeAttribute('open'); res(); }, 6000);
    });
  }

  disconnectedCallback() { clearTimeout(this._hide); super.disconnectedCallback(); }

  render() {
    const c = this._card;
    if (!c) return nothing;
    const plain = this.look === 'plain';
    return html`<div class="found ${c.stake === 'boulder' ? 'boulder' : ''}" role="status">
      <div class="slot">${plain ? envelope('sealed') : egg('sealed')}</div>
      <div>
        <h3>${plain ? 'A surprise for the file' : 'You found a surprise!'}</h3>
        <p>${plain
          ? 'You were confident and missed. These are the errors worth studying. Answer it right in a re-check after 2 days to open it.'
          : `${stakeLine(c.stake)} It went the other way, and that makes it worth keeping. Get it right in 2 days and it cracks open.`}</p>
      </div>
    </div>`;
  }
}
customElements.define('surprise-drop', SurpriseDrop);

// ---------------------------------------------------------------- <surprise-jar>
export class SurpriseJar extends LookAttr(LitElement) {
  static properties = {
    cards: { type: Array }, titles: { type: Object }, now: { type: Object },
    _extra: { state: true },
  };

  static styles = [shared, css`
    :host { margin: 0 0 var(--space-6); }
    .head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--space-1) var(--space-3); margin: 0 0 var(--space-3); }
    h2 { margin: 0; font: var(--fw-heavy, 800) 1.15rem/1.2 var(--font-heading); }
    .sum { margin: 0; color: var(--text-muted); font-size: var(--fs-small); }
    .empty { margin: 0; padding: var(--space-4) var(--space-2); text-align: center; color: var(--text-muted); line-height: 1.5; }
    /* The jar: a neck and lid, then the glass. */
    .jar { position: relative; padding-top: 22px; }
    .lid {
      position: absolute; top: 0; left: 50%; transform: translateX(-50%);
      width: min(46%, 220px); height: 26px; border-radius: var(--radius-sm) var(--radius-sm) 4px 4px;
      background: var(--accent-gold); border: var(--rule-w) solid var(--accent-amber);
      box-shadow: var(--press-1) var(--accent-amber);
    }
    .glass {
      position: relative; border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-lg) var(--radius-lg) var(--radius-xl) var(--radius-xl);
      background: color-mix(in srgb, var(--primary-light) 55%, var(--bg-surface));
      box-shadow: var(--press-1) var(--lip-color);
      padding: var(--space-5) var(--space-3) var(--space-4);
      overflow: hidden;
    }
    .glass::before {           /* the glass glint, left edge */
      content: ''; position: absolute; left: 12px; top: 14px; bottom: 28px; width: 6px;
      border-radius: var(--radius-pill); background: color-mix(in srgb, var(--bg-surface) 70%, transparent);
      pointer-events: none;
    }
    ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3);
      grid-template-columns: repeat(auto-fill, minmax(136px, 1fr)); }
    li { justify-content: center; }
    li > .card { max-width: 180px; }
    li { min-width: 0; display: flex; }
    .card {
      flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: var(--space-1);
      padding: var(--space-3) var(--space-2) var(--space-3); text-align: center;
      background: var(--bg-surface); color: var(--text-main);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
      box-shadow: var(--press-1) var(--lip-color); font: inherit;
    }
    .card .art { margin: 4px 0 2px; }
    .kicker { font: var(--fw-heavy, 800) var(--fs-kicker, 0.72rem)/1.2 var(--font-ui, var(--font-family)); letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-muted); }
    .title { font-weight: var(--fw-strong, 700); line-height: 1.3; overflow-wrap: anywhere; }
    .note { font-size: var(--fs-small); color: var(--text-muted); line-height: 1.35; }
    button.card { cursor: pointer; border-color: var(--primary-color); box-shadow: var(--press-1) var(--primary-hover); }
    button.card:hover { background: color-mix(in srgb, var(--primary-light) 60%, var(--bg-surface)); }
    button.card:active { transform: translateY(var(--press-travel-sm, 2px)); box-shadow: none; }
    button.card:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset, 2px); }
    .go {
      margin-top: 2px; padding: 6px 12px; border-radius: var(--radius-pill);
      background: var(--primary-color); color: var(--on-primary);
      font: var(--fw-heavy, 800) var(--fs-small)/1.1 var(--font-ui, var(--font-family));
      box-shadow: 0 3px 0 var(--primary-hover);
    }
    .due .egg { animation: nudge 2.4s var(--ease-settle, ease-in-out) 0.4s 2; transform-origin: 50% 90%; }
    @keyframes nudge { 0%, 70%, 100% { transform: none; } 76% { transform: rotate(-7deg); } 82% { transform: rotate(6deg); } 88% { transform: rotate(-3deg); } }
    .cracked .kicker { color: var(--accent-amber); }
    .sfx { display: none; }

    /* ---- plain: a case file of sealed evidence envelopes; stamps, no motion. */
    :host([data-look="plain"]) h2 { font: var(--heading-weight, 400) 1.5rem/1.2 var(--font-heading); }
    :host([data-look="plain"]) .jar { padding-top: 24px; }
    :host([data-look="plain"]) .lid {
      left: 0; transform: none; width: auto; height: 25px; padding: 5px 14px 0;
      border-radius: var(--radius-sm) var(--radius-sm) 0 0; background: var(--bg-panel);
      border: 1px solid var(--border-color); border-bottom: none; box-shadow: none;
      font: var(--fw-heavy, 800) var(--fs-kicker, 0.72rem)/1.2 var(--font-family); letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-muted);
    }
    :host([data-look="plain"]) .glass {
      border-radius: 0 var(--radius-sm) var(--radius-sm) var(--radius-sm); background: var(--bg-panel);
      border: 1px solid var(--border-color); box-shadow: none; padding: var(--space-4) var(--space-3);
    }
    :host([data-look="plain"]) .glass::before { display: none; }
    :host([data-look="plain"]) .card { border-radius: var(--radius-sm); box-shadow: none; gap: var(--space-2); }
    :host([data-look="plain"]) .kicker { letter-spacing: 0.04em; }
    :host([data-look="plain"]) button.card { border: 1px solid var(--text-main); box-shadow: inset 0 -3px 0 var(--highlight, var(--primary-light)); }
    :host([data-look="plain"]) button.card:hover { background: var(--highlight-soft, var(--primary-light)); }
    :host([data-look="plain"]) .go { background: var(--btn-primary-bg, var(--primary-color)); color: var(--btn-primary-ink, var(--on-primary)); border: var(--btn-primary-border, 0); border-radius: var(--radius-sm); box-shadow: none; }
    :host([data-look="plain"]) .kept .card { background: var(--bg-surface); }

    /* ---- comic: ink panels, halftone, a CRACK sfx. */
    :host([data-look="comic"]) h2 { font-family: var(--comic-font-display); font-weight: 400; letter-spacing: 0.02em; }
    :host([data-look="comic"]) .lid { background: var(--comic-caption-fill); border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: 3px 3px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .glass {
      border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 6px 6px 22px 22px;
      background-color: var(--comic-paper);
      background-image: radial-gradient(circle, var(--comic-tone-dot) 1.1px, transparent 1.7px);
      background-size: 8px 8px; box-shadow: var(--comic-offset) 0 var(--comic-shadow);
    }
    :host([data-look="comic"]) .card { position: relative; border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 4px; background: var(--comic-bubble-fill); color: var(--comic-bubble-text); box-shadow: 3px 4px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .card .kicker, :host([data-look="comic"]) .card .note { color: var(--comic-bubble-next); }
    :host([data-look="comic"]) .card {
      --egg-fill: color-mix(in srgb, var(--comic-tone-sky) 45%, var(--comic-bubble-fill));
      --egg-shade: color-mix(in srgb, var(--comic-tone-sky) 75%, var(--comic-bubble-fill));
      --egg-rim: var(--comic-bubble-line); --egg-rim-w: 3; --egg-seal-ink: var(--comic-bubble-text);
    }
    :host([data-look="comic"]) .boulder .card {
      --egg-fill: color-mix(in srgb, var(--comic-tone-rose) 45%, var(--comic-bubble-fill));
      --egg-shade: color-mix(in srgb, var(--comic-tone-rose) 75%, var(--comic-bubble-fill));
    }
    :host([data-look="comic"]) .kept .card {
      --egg-fill: var(--comic-bubble-fill); --egg-shade: color-mix(in srgb, var(--comic-bubble-next) 25%, var(--comic-bubble-fill));
      --egg-rim: var(--comic-bubble-next);
    }
    :host([data-look="comic"]) .egg .prize rect { fill: var(--comic-sfx-fill); stroke: var(--comic-bubble-line); }
    :host([data-look="comic"]) .egg .seal circle { fill: var(--comic-caption-fill); stroke: var(--comic-bubble-line); }
    :host([data-look="comic"]) .glass::before { display: none; }
    :host([data-look="comic"]) .egg .floor { fill: var(--comic-tone-dot); }
    :host([data-look="comic"]) button.card { border-color: var(--comic-ink); }
    :host([data-look="comic"]) button.card:hover { background: var(--comic-caption-fill); }
    :host([data-look="comic"]) .go { background: var(--comic-btn-fill); color: var(--comic-btn-ink); border: var(--comic-ink-w-thin) solid var(--comic-ink); box-shadow: 2px 2px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .sfx {
      display: block; position: absolute; top: 34px; right: 6px; transform: rotate(10deg);
      font: 400 1rem/1 var(--comic-font-display); color: var(--comic-sfx-fill); letter-spacing: 0.03em;
      -webkit-text-stroke: 1.5px var(--comic-sfx-stroke); paint-order: stroke fill;
      text-shadow: 2px 2px 0 var(--comic-sfx-stroke);
    }
  `];

  constructor() { super(); this.cards = []; this.titles = {}; this.now = null; this._extra = []; }

  willUpdate(ch) {
    // Cards the host now lists need no local copy.
    if (ch.has('cards') && this._extra.length) {
      const ids = new Set((this.cards || []).map((c) => c.cardId));
      this._extra = this._extra.filter((c) => !ids.has(c.cardId));
    }
  }

  get _list() { return [...(this.cards || []), ...this._extra]; }

  // Ready cards first, then sealed (newest first), cracked, kept.
  get _sorted() {
    const rank = { due: 0, sealed: 1, cracked: 2, kept: 3 };
    return this._list.map((c, i) => [c, i]).sort(([a, i], [b, j]) => ((rank[a.state] ?? 4) - (rank[b.state] ?? 4))
      || (a.state === 'sealed' ? String(b.foundAt).localeCompare(String(a.foundAt)) : 0) || i - j).map(([c]) => c);
  }

  /** The found moment: the found card shows, and the sealed card drops into the jar. */
  async drop(card) {
    if (!card || !card.cardId) return;
    const full = { state: 'sealed', nextDay: 2, foundAt: new Date().toISOString(), ...card };
    if (!this._list.some((c) => c.cardId === full.cardId)) this._extra = [...this._extra, full];
    const toast = this.renderRoot.querySelector('surprise-drop');
    await this.updateComplete;
    const tile = this.renderRoot.querySelector(`li[data-id="${CSS.escape(full.cardId)}"]`);
    if (tile && !reduced()) {
      if (this.look === 'plain') {
        tile.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
      } else {
        tile.querySelector('.art')?.animate([
          { transform: 'translateY(-120px) rotate(-18deg)', opacity: 0 },
          { transform: 'translateY(0) rotate(5deg)', opacity: 1, offset: 0.55, easing: 'ease-in' },
          { transform: 'translateY(-12px) rotate(-2deg)', offset: 0.75 },
          { transform: 'none' },
        ], { duration: 820, easing: 'ease-out', delay: 250 });
      }
    }
    return toast?.drop(full);
  }

  /** The break, on a card the host has already set to 'cracked'. */
  async crack(cardId) {
    await this.updateComplete;
    const tile = this.renderRoot.querySelector(`li[data-id="${CSS.escape(cardId)}"]`);
    if (!tile || reduced()) return;
    if (this.look === 'plain') {
      tile.querySelector('.stamp')?.animate([{ opacity: 0, transform: 'rotate(-4deg) scale(1.25)' }, { opacity: 1, transform: 'rotate(-4deg) scale(1)' }],
        { duration: 160, easing: 'ease-in', fill: 'backwards' });
      return;
    }
    const q = (s) => tile.querySelector(s);
    const egg = q('.egg');
    const top = q('.egg .top');
    const prize = q('.egg .prize');
    const end = getComputedStyle(top).transform;
    const T = 1100;
    egg?.animate([
      { transform: 'none' }, { transform: 'rotate(-6deg)', offset: 0.08 }, { transform: 'rotate(6deg)', offset: 0.16 },
      { transform: 'rotate(-8deg)', offset: 0.24 }, { transform: 'rotate(8deg)', offset: 0.32 },
      { transform: 'scale(1.08, 0.92)', offset: 0.4 }, { transform: 'scale(0.96, 1.05)', offset: 0.5 }, { transform: 'none' },
    ], { duration: T, easing: 'ease-in-out' });
    top?.animate([{ transform: 'none' }, { transform: 'none', offset: 0.42 },
      { transform: 'translate(-9px, -22px) rotate(-40deg)', offset: 0.62 }, { transform: end }],
    { duration: T, easing: 'cubic-bezier(0.3, 1.4, 0.5, 1)' });
    prize?.animate([{ transform: 'translateY(22px) scale(0.6)', opacity: 0 }, { transform: 'translateY(22px) scale(0.6)', opacity: 0, offset: 0.45 },
      { transform: 'translateY(-14px) scale(1.08)', opacity: 1, offset: 0.72 }, { transform: 'translateY(-6px)' }],
    { duration: T, easing: 'ease-out' });
    const dirs = [[-16, -6, -90], [16, -10, 120], [2, -22, 60]];
    tile.querySelectorAll('.egg .shards path').forEach((p, i) => {
      const [x, y, r] = dirs[i];
      p.animate([{ opacity: 0, transform: 'none' }, { opacity: 0, transform: 'none', offset: 0.42 },
        { opacity: 1, transform: `translate(${x * 0.4}px, ${y * 0.4}px)`, offset: 0.5 },
        { opacity: 0, transform: `translate(${x}px, ${y + 14}px) rotate(${r}deg)` }], { duration: T, easing: 'ease-out' });
    });
    q('.sfx')?.animate([{ opacity: 0, transform: 'rotate(10deg) scale(0.4)' }, { opacity: 0, offset: 0.45, transform: 'rotate(10deg) scale(0.4)' },
      { opacity: 1, transform: 'rotate(10deg) scale(1.3)', offset: 0.62 }, { opacity: 1, transform: 'rotate(10deg) scale(1)' }],
    { duration: T, easing: 'ease-out' });
  }

  _open(card) {
    this.dispatchEvent(new CustomEvent('surprise-open', { bubbles: true, composed: true, detail: { cardId: card.cardId } }));
  }

  _tile(c) {
    const plain = this.look === 'plain';
    const art = plain ? envelope(c.state) : egg(c.state);
    const title = this.titles?.[c.questionKey];
    const cls = `${c.state} ${c.stake === 'boulder' ? 'boulder' : ''}`;
    if (c.state === 'due') {
      return html`<li data-id=${c.cardId} class=${cls}>
        <button class="card" @click=${() => this._open(c)}
          aria-label=${plain ? 'Sealed evidence, ready for a re-check. Open in practice.' : 'A sealed surprise, ready to crack. Try it in practice.'}>
          ${plain ? html`<span class="stamp ink">Re-check due</span>` : html`<span class="kicker">Ready</span>`}
          ${art}
          <span class="note">${stakeLine(c.stake)} ${c.nextDay > 2 ? 'Second try.' : ''}</span>
          <span class="go" aria-hidden="true">${plain ? 'Re-check now' : 'Crack it'}</span>
        </button></li>`;
    }
    let kicker; let body;
    if (c.state === 'cracked') {
      kicker = plain ? html`<span class="stamp">Opened</span>` : html`<span class="kicker">Cracked</span><span class="sfx" aria-hidden="true">CRACK!</span>`;
      body = html`<span class="title">${title || 'A surprise you solved'}</span>`;
    } else if (c.state === 'kept') {
      kicker = plain ? html`<span class="stamp muted">Kept on file</span>` : html`<span class="kicker">Kept</span>`;
      body = html`${title ? html`<span class="title">${title}</span>` : nothing}
        <span class="note">${plain ? 'No more re-checks. It stays on file.' : 'Still a puzzle. It stays in your jar.'}</span>`;
    } else {
      const n = daysLeft(c, this.now instanceof Date ? this.now : new Date());
      kicker = plain ? html`<span class="stamp">Sealed</span>` : html`<span class="kicker">Sealed</span>`;
      const when = n == null ? 'in a few days' : `in ${n} ${n === 1 ? 'day' : 'days'}`;
      body = html`<span class="note">${stakeLine(c.stake)}<br>${c.nextDay > 2 ? 'Second try' : plain ? 'Re-check' : 'Re-ask'} ${when}.</span>`;
    }
    return html`<li data-id=${c.cardId} class=${cls}><div class="card">${kicker}${art}${body}</div></li>`;
  }

  render() {
    const plain = this.look === 'plain';
    const list = this._list;
    const cracked = list.filter((c) => c.state === 'cracked').length;
    const open = list.filter((c) => c.state === 'sealed' || c.state === 'due').length;
    const due = list.filter((c) => c.state === 'due').length;
    const parts = [];
    if (cracked) parts.push(`${cracked} ${plain ? 'opened' : 'cracked'}`);
    if (open) parts.push(`${open} sealed`);
    if (due) parts.push(`${due} ready`);
    return html`<section aria-label=${plain ? 'Surprise file' : 'Surprise jar'}>
      <div class="head"><h2>${plain ? 'Surprise file' : 'Surprise jar'}</h2>
        ${parts.length ? html`<p class="sum">${parts.join(', ')}</p>` : nothing}</div>
      <surprise-drop></surprise-drop>
      <div class="jar">
        <div class="lid" aria-hidden="true">${plain ? 'Evidence' : ''}</div>
        <div class="glass">
          ${list.length
            ? html`<ul>${this._sorted.map((c) => this._tile(c))}</ul>`
            : html`<p class="empty">${plain
              ? 'Nothing on file yet. When you are confident and miss, the question is filed here for a later re-check.'
              : 'Your jar is empty. When you feel sure and still miss, a surprise lands here.'}</p>`}
        </div>
      </div>
    </section>`;
  }
}
customElements.define('surprise-jar', SurpriseJar);

// The same art and its styles for a host's own line (the check's jar line, C1).
export { egg as surpriseEggArt, envelope as surpriseEnvelopeArt, shared as surpriseArtStyles };
