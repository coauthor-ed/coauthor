import { LitElement, html, svg, css, nothing } from 'lit';

/**
 * <museum-shelf> - the Museum of Retired Theories view (Q-135c S4; fun spec
 * mechanic 2). A view only: the data comes from core/metacog/museum.js
 * museum(events, cards, now) (via core/MuseumService.js forBundle); this file
 * never reads the store and never navigates.
 *
 *   .data   { shelves: { learner: [{ id, title, killedBy?, retiredAt, fresh }],
 *             scientists: [{ id, title, killedBy?, who }] }, held, due, retired }
 *   retire(id): Promise   plays the retire moment on a learner card
 *   Cards marked `fresh` play it once, on first render, by themselves.
 *
 * Learner shelf: retired theories only. Theories still on trial show as
 * draped silhouettes and a count, never as earned cards.
 * Looks: Quill (a warm gallery: wooden plinths, glass vitrines, a brass
 * plaque, the retired idea is a dimmed bulb), plain (an editorial archive
 * index: catalogue numbers, rules, a RETIRED stamp), comic (inked display
 * panels, halftone, a RETIRED! sfx). The look is mirrored from <html data-look>
 * onto the host (Firefox has no :host-context).
 * The retire moment is the only animation: the bulb goes out, the glass
 * lowers over it, the ribbon stamps on. Reduced motion: the end pose shows.
 */

const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const docLook = () => {
  const l = globalThis.document?.documentElement?.getAttribute('data-look');
  return l === 'plain' || l === 'comic' ? l : 'quill';
};
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? `${d.getDate()} ${MONTHS[d.getMonth()]}` : ''; };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------- artwork (viewBox 120 x 132)
const plinth = () => svg`
  <ellipse class="floor" cx="60" cy="127" rx="46" ry="4"></ellipse>
  <rect class="pl" x="24" y="80" width="72" height="45" rx="2"></rect>
  <rect class="pl-shade" x="78" y="82" width="16" height="41"></rect>
  <rect class="pl" x="18" y="71" width="84" height="11" rx="2.5"></rect>
  <path class="pl-hi" d="M22 74.5 H70"></path>
  <rect class="brass" x="43" y="93" width="34" height="13" rx="1.5"></rect>
  <path class="brass-line" d="M49 98 H71 M52 102 H68"></path>`;

const glass = () => svg`
  <g class="case">
    <rect class="glass" x="27" y="13" width="66" height="58" rx="3"></rect>
    <path class="glint" d="M34 22 L45 13 M34 31 L52 15"></path>
    <rect class="pl" x="24" y="8" width="72" height="7" rx="2.5"></rect>
  </g>`;

// The retired idea: a bulb on a stand, cracked; its glow goes out in the retire moment.
const bulb = () => svg`
  <rect class="stand" x="49" y="64" width="22" height="7" rx="1.5"></rect>
  <circle class="glow" cx="60" cy="36" r="22"></circle>
  <path class="bulb" d="M60 19 C70 19 77 26 77 35 C77 42 72 46 69 51 L69 54 L51 54 L51 51 C48 46 43 42 43 35 C43 26 50 19 60 19 Z"></path>
  <path class="fil" d="M54 53 L54 42 L57 37 L60 42 L63 37 L66 42 L66 53"></path>
  <path class="crack" d="M70 25 L65 31 L69 33 L63 40"></path>
  <ellipse class="shine" cx="51" cy="29" rx="3" ry="5.5" transform="rotate(-25 51 29)"></ellipse>
  <rect class="cap" x="52" y="54" width="16" height="10" rx="2"></rect>
  <path class="cap-line" d="M52 57.5 H68 M52 60.5 H68"></path>`;

// A scientists' exhibit: a rolled scroll with a wax seal.
const scroll = () => svg`
  <rect class="stand" x="49" y="64" width="22" height="7" rx="1.5"></rect>
  <rect class="paper" x="38" y="26" width="44" height="32" rx="2"></rect>
  <path class="ink-line" d="M44 34 H76 M44 40 H72 M44 46 H66"></path>
  <rect class="roll" x="34" y="22" width="52" height="7" rx="3.5"></rect>
  <rect class="roll" x="34" y="55" width="52" height="7" rx="3.5"></rect>
  <circle class="seal" cx="74" cy="52" r="5"></circle>`;

// A theory still on trial: the vitrine under a velvet drape, a question tag.
const drape = () => svg`
  ${plinth()}
  <path class="cloth" d="M30 72 C26 50 30 18 40 11 C50 5 70 5 80 11 C90 18 94 50 90 72 Z"></path>
  <path class="fold" d="M46 14 C42 34 42 56 44 72 M60 9 C59 30 60 52 60 72 M74 14 C78 34 78 56 76 72"></path>
  <path class="tag-string" d="M84 30 L94 40"></path>
  <rect class="tag" x="88" y="38" width="16" height="20" rx="2" transform="rotate(14 96 48)"></rect>
  <text class="tag-q" x="96" y="53" text-anchor="middle" transform="rotate(14 96 48)">?</text>`;

const vitrine = (kind) => svg`
  <svg class="art" viewBox="0 0 120 132" aria-hidden="true" focusable="false">
    ${kind === 'trial' ? drape() : kind === 'empty' ? svg`${plinth()}<rect class="ghost" x="27" y="13" width="66" height="58" rx="3"></rect>` : svg`${plinth()}${kind === 'sci' ? scroll() : bulb()}${glass()}`}
  </svg>`;

// ---------------------------------------------------------------- styles
const styles = css`
  :host { display: block; color: var(--text-main); font-family: var(--font-family); }
  * { box-sizing: border-box; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--space-1) var(--space-3); margin: 0 0 var(--space-3); padding-right: var(--museum-head-pad, 0); min-height: 44px; }
  h2 { margin: 0; font: var(--fw-heavy, 800) 1.25rem/1.2 var(--font-heading); }
  .sum { margin: 0; color: var(--text-muted); font-size: var(--fs-small); font-variant-numeric: tabular-nums; }

  /* A hall: a gallery wall with a picture rail and a floor. */
  .hall {
    container-type: inline-size; position: relative; margin: 0 0 var(--space-4);
    padding: var(--space-4) var(--space-3) var(--space-5);
    background: var(--museum-wall); border: var(--rule-w) solid var(--museum-wall-rail);
    border-radius: var(--radius-lg); box-shadow: var(--press-1) var(--lip-color); overflow: hidden;
  }
  .hall::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 6px; background: var(--museum-wall-rail); }
  .hall::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 14px; background: var(--museum-floor); }
  h3 { margin: 4px 0 var(--space-3); font: var(--fw-heavy, 800) 1.02rem/1.25 var(--font-heading); }
  .shelf-note { margin: -6px 0 var(--space-3); font-size: var(--fs-small); color: var(--text-muted); line-height: 1.4; }
  ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-3); }

  /* Narrow: art left, plaque right. Wide: a row of plinths. */
  .exhibit { position: relative; z-index: 1; display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: var(--space-3); align-items: end; min-width: 0; }
  .art-wrap { position: relative; }
  /* One key light from above: a soft pool on the wall behind each vitrine. */
  .art-wrap::before {
    content: ''; position: absolute; left: -18%; right: -18%; top: -14%; bottom: 8%; z-index: -1; pointer-events: none;
    background: radial-gradient(ellipse 50% 58% at 50% 34%, var(--museum-light), transparent 72%);
  }
  .art { display: block; width: 100%; height: auto; overflow: visible; }
  .plaque {
    min-width: 0; display: grid; gap: 3px; padding: var(--space-2) var(--space-3) var(--space-3);
    background: var(--bg-surface); border: var(--rule-w) solid var(--border-color);
    border-top: 4px solid var(--museum-brass); border-radius: var(--radius-md);
    box-shadow: var(--press-1) var(--lip-color); margin-bottom: 14px;
  }
  .kicker { font: var(--fw-heavy, 800) var(--fs-kicker, 0.72rem)/1.2 var(--font-ui, var(--font-family)); letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-muted); }
  .title { font: var(--fw-heavy, 800) 1.02rem/1.25 var(--font-heading); overflow-wrap: anywhere; }
  .who { font-size: var(--fs-small); font-style: italic; color: var(--text-muted); }
  .by { margin-top: 4px; font-size: var(--fs-small); line-height: 1.4; color: var(--text-soft, var(--text-main)); overflow-wrap: anywhere; }
  .by b { display: block; font: var(--fw-heavy, 800) var(--fs-kicker, 0.72rem)/1.3 var(--font-ui, var(--font-family)); letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-muted); }
  .no { display: none; }
  @container (min-width: 540px) {
    ul.cards { grid-template-columns: repeat(auto-fill, minmax(196px, 1fr)); gap: var(--space-4) var(--space-3); }
    .exhibit { grid-template-columns: 1fr; justify-items: center; align-items: start; align-content: start; gap: 0; }
    .exhibit .art-wrap { width: 128px; }
    .exhibit .plaque { width: 100%; margin: -4px 0 14px; text-align: center; }
  }

  /* Gold RETIRED ribbon on a learner card. */
  .ribbon {
    position: absolute; right: -6px; top: 34%; transform: rotate(-9deg);
    padding: 3px 8px; border-radius: 3px; background: var(--museum-ribbon); color: var(--museum-ribbon-ink);
    border: 1.5px solid var(--museum-ribbon-rim); box-shadow: 0 2px 0 var(--museum-ribbon-rim);
    font: var(--fw-heavy, 800) 0.66rem/1 var(--font-ui, var(--font-family)); letter-spacing: 0.08em; text-transform: uppercase;
  }
  .sfx { display: none; }

  /* SVG parts. */
  .floor { fill: color-mix(in srgb, var(--text-main) 16%, transparent); }
  .pl { fill: var(--museum-plinth); stroke: var(--museum-plinth-rim); stroke-width: 2.5; stroke-linejoin: round; }
  .pl-shade { fill: var(--museum-plinth-shade); }
  .pl-hi { fill: none; stroke: var(--museum-plinth-hi); stroke-width: 2; stroke-linecap: round; }
  .brass { fill: var(--museum-brass); stroke: var(--museum-brass-rim); stroke-width: 1.5; }
  .brass-line { fill: none; stroke: var(--museum-brass-rim); stroke-width: 1.4; stroke-linecap: round; opacity: 0.7; }
  .glass { fill: var(--museum-glass); stroke: var(--museum-glass-rim); stroke-width: 2.5; }
  .glint { fill: none; stroke: var(--museum-glass-glint); stroke-width: 3; stroke-linecap: round; }
  .ghost { fill: none; stroke: var(--museum-plinth-rim); stroke-width: 2; stroke-dasharray: 5 5; opacity: 0.45; }
  .stand { fill: var(--museum-plinth-rim); }
  .glow { fill: var(--museum-ribbon); opacity: 0; }
  .bulb { fill: var(--museum-bulb); stroke: var(--museum-bulb-rim); stroke-width: 2.5; stroke-linejoin: round; }
  .fil { fill: none; stroke: var(--museum-bulb-rim); stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; }
  .crack { fill: none; stroke: var(--museum-bulb-rim); stroke-width: 1.8; stroke-linejoin: round; stroke-linecap: round; }
  .shine { fill: var(--museum-glass-glint); }
  .cap { fill: var(--museum-brass); stroke: var(--museum-brass-rim); stroke-width: 2; }
  .cap-line { fill: none; stroke: var(--museum-brass-rim); stroke-width: 1.2; }
  .paper { fill: var(--museum-bulb); stroke: var(--museum-bulb-rim); stroke-width: 2; }
  .roll { fill: var(--museum-plinth-hi); stroke: var(--museum-bulb-rim); stroke-width: 2; }
  .ink-line { fill: none; stroke: var(--museum-bulb-rim); stroke-width: 1.6; stroke-linecap: round; opacity: 0.7; }
  .seal { fill: var(--museum-cloth); stroke: var(--museum-cloth-rim); stroke-width: 1.5; }
  .cloth { fill: var(--museum-cloth); stroke: var(--museum-cloth-rim); stroke-width: 2.5; stroke-linejoin: round; }
  .fold { fill: none; stroke: var(--museum-cloth-shade); stroke-width: 3; stroke-linecap: round; }
  .tag-string { fill: none; stroke: var(--museum-plinth-rim); stroke-width: 1.5; }
  .tag { fill: var(--museum-bulb); stroke: var(--museum-plinth-rim); stroke-width: 1.5; }
  .tag-q { font: 800 14px var(--font-heading); fill: var(--museum-plinth-rim); }
  .case, .ribbon, .exhibit { transform-box: fill-box; }

  /* On trial: a row of draped plinths and the count. */
  .trial { position: relative; z-index: 1; display: flex; flex-wrap: wrap; align-items: end; gap: var(--space-2) var(--space-4); margin-top: var(--space-4); }
  .trial-row { display: flex; align-items: end; gap: 2px; }
  .trial-row .art { width: 58px; }
  .trial-more { font: var(--fw-heavy, 800) 0.95rem/1 var(--font-heading); color: var(--text-muted); padding: 0 0 14px 4px; }
  .trial-text { flex: 1 1 180px; min-width: 0; padding-bottom: 16px; }
  .trial-text strong { display: block; font: var(--fw-heavy, 800) 1rem/1.25 var(--font-heading); }
  .trial-text span { font-size: var(--fs-small); color: var(--text-muted); line-height: 1.4; }
  .empty { position: relative; z-index: 1; display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: var(--space-3); align-items: end; }
  .empty p { margin: 0 0 16px; line-height: 1.5; color: var(--text-soft, var(--text-main)); }

  /* ---- plain: an editorial archive index. No art; numbers, rules, a stamp. */
  :host([data-look="plain"]) h2 { font: var(--heading-weight, 400) 1.6rem/1.15 var(--font-heading); }
  :host([data-look="plain"]) .hall {
    background: var(--bg-surface); border: 0; border-top: 1px solid var(--rule-strong, var(--text-main));
    border-radius: 0; box-shadow: none; padding: var(--space-3) 0 var(--space-2);
  }
  :host([data-look="plain"]) .hall::before, :host([data-look="plain"]) .hall::after { display: none; }
  :host([data-look="plain"]) h3 { font: var(--fw-strong, 600) 0.78rem/1.3 var(--font-family); letter-spacing: 0.1em; text-transform: uppercase; color: var(--text-muted); }
  :host([data-look="plain"]) ul { gap: 0; }
  :host([data-look="plain"]) ul.cards { grid-template-columns: 1fr; }
  :host([data-look="plain"]) .exhibit {
    grid-template-columns: 2.6rem minmax(0, 1fr) auto; align-items: baseline; justify-items: stretch; gap: var(--space-3);
    padding: var(--space-3) 0; border-top: 1px solid var(--rule-soft, var(--border-color));
  }
  :host([data-look="plain"]) .exhibit .art-wrap { display: none; }
  :host([data-look="comic"]) .art-wrap::before { display: none; }
  :host([data-look="plain"]) .no { display: block; font: 500 1.2rem/1 var(--font-heading); color: var(--accent-coral); font-variant-numeric: lining-nums tabular-nums; }
  :host([data-look="plain"]) .plaque { padding: 0; margin: 0; border: 0; background: none; box-shadow: none; text-align: left; width: auto; }
  :host([data-look="plain"]) .plaque .kicker { display: none; }
  :host([data-look="plain"]) .title { font: var(--fw-strong, 600) 1.05rem/1.3 var(--font-family); }
  :host([data-look="plain"]) .by b { display: inline; margin-right: 4px; letter-spacing: 0.04em; white-space: nowrap; }
  @container (max-width: 539px) {
    :host([data-look="plain"]) .exhibit { grid-template-columns: 2.2rem minmax(0, 1fr); row-gap: var(--space-2); }
    :host([data-look="plain"]) .exhibit .stamp { grid-column: 2; justify-self: start; }
  }
  :host([data-look="plain"]) .stamp {
    align-self: start; display: inline-block; padding: 4px 6px; border: 1.5px solid currentColor; border-radius: 3px;
    color: var(--primary-color); background: var(--bg-surface); transform: rotate(-4deg);
    font: var(--fw-heavy, 800) var(--fs-kicker, 0.72rem)/1 var(--font-family); letter-spacing: 0.08em; text-transform: uppercase; white-space: nowrap;
  }
  :host([data-look="plain"]) .stamp.muted { color: var(--text-muted); }
  :host([data-look="plain"]) .ribbon { display: none; }
  :host([data-look="plain"]) .trial { margin-top: 0; padding: var(--space-3) 0; border-top: 1px solid var(--rule-soft, var(--border-color)); align-items: center; }
  :host([data-look="plain"]) .trial-row { gap: 6px; }
  :host([data-look="plain"]) .trial-row .art { display: none; }
  :host([data-look="plain"]) .slot { width: 22px; height: 28px; border: 1px solid var(--text-muted); border-radius: 2px;
    background: repeating-linear-gradient(135deg, var(--bg-panel) 0 4px, var(--bg-surface) 4px 8px); }
  :host([data-look="plain"]) .trial-more { padding: 0; font: 500 0.95rem/1 var(--font-family); }
  :host([data-look="plain"]) .trial-text { padding: 0; }
  :host([data-look="plain"]) .trial-text strong { font: var(--fw-strong, 600) 1rem/1.3 var(--font-family); }
  :host([data-look="plain"]) .empty { grid-template-columns: 1fr; padding: var(--space-3) 0; border-top: 1px solid var(--rule-soft, var(--border-color)); }
  :host([data-look="plain"]) .empty .art { display: none; }
  :host([data-look="plain"]) .empty p { margin: 0; }
  :host(:not([data-look="plain"])) .stamp, :host(:not([data-look="plain"])) .slot { display: none; }

  /* ---- comic: inked display panels on halftone, a RETIRED! sfx. */
  :host([data-look="comic"]) h2, :host([data-look="comic"]) h3 { font-family: var(--comic-font-display); font-weight: 400; letter-spacing: 0.02em; }
  :host([data-look="comic"]) .hall {
    border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: var(--comic-offset) 0 var(--comic-shadow);
    background-color: var(--comic-paper);
    background-image: radial-gradient(circle, var(--comic-tone-dot) 1.1px, transparent 1.7px); background-size: 8px 8px;
  }
  :host([data-look="comic"]) .hall::before { background: var(--comic-ink); height: 4px; }
  :host([data-look="comic"]) .hall::after { background: var(--comic-ink); height: 4px; }
  :host([data-look="comic"]) .plaque {
    background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w-thin) solid var(--comic-ink);
    border-top: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 4px; box-shadow: 3px 4px 0 var(--comic-shadow);
  }
  :host([data-look="comic"]) .title { font-family: var(--comic-font-display); font-weight: 400; letter-spacing: 0.02em; }
  :host([data-look="comic"]) .kicker, :host([data-look="comic"]) .who, :host([data-look="comic"]) .by b { color: var(--comic-bubble-next); }
  :host([data-look="comic"]) .by { color: var(--comic-bubble-text); }
  :host([data-look="comic"]) .art { --museum-plinth-rim: var(--comic-ink); --museum-glass-rim: var(--comic-ink); --museum-bulb-rim: var(--museum-ribbon-ink); --museum-cloth-rim: var(--comic-ink); --museum-brass-rim: var(--comic-ink); }
  :host([data-look="comic"]) .pl, :host([data-look="comic"]) .glass, :host([data-look="comic"]) .bulb, :host([data-look="comic"]) .cloth { stroke-width: 3.2; }
  :host([data-look="comic"]) .floor { fill: var(--comic-tone-dot); }
  :host([data-look="comic"]) .ribbon { background: var(--comic-sfx-fill); color: var(--museum-ribbon-ink); border: var(--comic-ink-w-thin) solid var(--comic-ink); box-shadow: 2px 2px 0 var(--comic-shadow); }
  :host([data-look="comic"]) .sfx {
    display: block; position: absolute; left: -4px; top: 2px; transform: rotate(-12deg); opacity: 0; pointer-events: none;
    font: 400 1.05rem/1 var(--comic-font-display); color: var(--comic-sfx-fill); letter-spacing: 0.03em;
    -webkit-text-stroke: 1.5px var(--comic-sfx-stroke); paint-order: stroke fill; text-shadow: 2px 2px 0 var(--comic-sfx-stroke);
  }
  :host([data-look="comic"]) .trial-text, :host([data-look="comic"]) .empty p, :host([data-look="comic"]) .shelf-note {
    padding: var(--space-2) var(--space-3); margin-bottom: 18px; background: var(--comic-caption-fill); color: var(--comic-caption-ink);
    border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 2px; box-shadow: 2px 2px 0 var(--comic-shadow);
  }
  :host([data-look="comic"]) .shelf-note { margin: -4px 0 var(--space-3); width: fit-content; max-width: 100%; }
  :host([data-look="comic"]) .trial-text { flex: 0 1 auto; }
  :host([data-look="comic"]) .trial-text span { color: var(--comic-caption-next, var(--comic-caption-ink)); }
  :host([data-look="comic"]) .trial-text strong { font-family: var(--comic-font-display); font-weight: 400; letter-spacing: 0.02em; }

  @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
`;

// ---------------------------------------------------------------- <museum-shelf>
export class MuseumShelf extends LitElement {
  static properties = { data: { type: Object }, look: { type: String, state: true }, _said: { state: true } };
  static styles = styles;

  constructor() { super(); this.data = null; this.look = docLook(); this._played = new Set(); this._said = ''; }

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

  updated(ch) {
    if (!ch.has('data')) return;
    // Newly retired cards: the retire moment, once each, staggered (at most 3 play).
    const fresh = (this.data?.shelves?.learner || []).filter((c) => c.fresh && !this._played.has(c.id));
    fresh.forEach((c) => this._played.add(c.id));
    const shown = fresh.slice(0, 3);
    if (shown.length) this._said = `${shown.map((c) => c.title).join(', ')}: retired.`;
    shown.forEach((c, i) => this.retire(c.id, 250 + i * 650));
  }

  /** The retire moment on a learner card: the idea goes out, the glass lowers, the ribbon stamps. */
  async retire(id, delay = 0) {
    await this.updateComplete;
    const li = [...this.renderRoot.querySelectorAll('li[data-shelf="learner"]')].find((x) => x.dataset.id === id);
    if (!li || reduced() || typeof li.animate !== 'function') return;
    const q = (s) => li.querySelector(s);
    const o = (duration, easing) => ({ duration, easing, delay, fill: 'backwards' });
    if (this.look === 'plain') {
      q('.stamp')?.animate([{ opacity: 0, transform: 'rotate(-4deg) scale(1.35)' }, { opacity: 1, transform: 'rotate(-4deg) scale(1)' }],
        o(180, 'ease-in'));
      li.animate([{ backgroundColor: 'var(--highlight-soft, var(--primary-light))' }, { backgroundColor: 'transparent' }], o(1400, 'ease-out'));
      return;
    }
    const T = 1300;
    q('.glow')?.animate([{ opacity: 0.85 }, { opacity: 0.3, offset: 0.08 }, { opacity: 0.75, offset: 0.14 }, { opacity: 0.15, offset: 0.22 },
      { opacity: 0.5, offset: 0.27 }, { opacity: 0, offset: 0.36 }, { opacity: 0 }], o(T, 'linear'));
    q('.case')?.animate([{ transform: 'translateY(-46px)', opacity: 0 }, { transform: 'translateY(-46px)', opacity: 0, offset: 0.3 },
      { transform: 'translateY(-40px)', opacity: 1, offset: 0.36 }, { transform: 'translateY(2px)', offset: 0.58, easing: 'ease-out' },
      { transform: 'translateY(-3px)', offset: 0.66 }, { transform: 'none' }], o(T, 'ease-in'));
    q('.ribbon')?.animate([{ opacity: 0, transform: 'rotate(-9deg) scale(1.8)' }, { opacity: 0, transform: 'rotate(-9deg) scale(1.8)', offset: 0.64 },
      { opacity: 1, transform: 'rotate(-9deg) scale(0.92)', offset: 0.82 }, { opacity: 1, transform: 'rotate(-9deg) scale(1)' }], o(T, 'ease-in'));
    q('.plaque')?.animate([{ transform: 'none' }, { transform: 'none', offset: 0.8 }, { transform: 'translateY(2px)', offset: 0.87 }, { transform: 'none' }], o(T, 'linear'));
    q('.sfx')?.animate([{ opacity: 0, transform: 'rotate(-12deg) scale(0.4)' }, { opacity: 0, transform: 'rotate(-12deg) scale(0.4)', offset: 0.66 },
      { opacity: 1, transform: 'rotate(-12deg) scale(1.25)', offset: 0.82 }, { opacity: 1, transform: 'rotate(-12deg) scale(1)', offset: 0.92 }, { opacity: 0, transform: 'rotate(-12deg) scale(1)' }],
    o(T + 900, 'ease-out'));
  }

  _card(c, i, shelf) {
    const sci = shelf === 'scientists';
    const no = String(i + 1).padStart(2, '0');
    return html`<li class="exhibit" data-shelf=${shelf} data-id=${c.id}>
      <span class="no" aria-hidden="true">${no}</span>
      <div class="art-wrap">${vitrine(sci ? 'sci' : 'bulb')}
        ${sci ? nothing : html`<span class="ribbon" aria-hidden="true">Retired</span><span class="sfx" aria-hidden="true">RETIRED!</span>`}</div>
      <div class="plaque">
        <span class="kicker">${sci ? 'From the history of science' : `Retired ${day(c.retiredAt)}`}</span>
        <span class="title">${c.title}</span>
        ${c.who ? html`<span class="who">${c.who}</span>` : nothing}
        ${c.killedBy ? html`<span class="by"><b>What retired it</b>${c.killedBy}</span>` : nothing}
      </div>
      ${this.look === 'plain' ? (sci ? html`<span class="stamp muted">${c.who ? 'History' : 'Archive'}</span>` : html`<span class="stamp">Retired ${day(c.retiredAt)}</span>`) : nothing}
    </li>`;
  }

  _trial(d) {
    const n = d.held || 0;
    if (!n) return nothing;
    const show = Math.min(n, 4);
    const plain = this.look === 'plain';
    const due = d.due || 0;
    return html`<div class="trial">
      <div class="trial-row" aria-hidden="true">
        ${Array.from({ length: show }, () => (plain ? html`<span class="slot"></span>` : vitrine('trial')))}
        ${n > show ? html`<span class="trial-more">+${n - show}</span>` : nothing}
      </div>
      <p class="trial-text"><strong>${plural(n, 'theory', 'theories')} still ${plain ? 'under review' : 'on trial'}</strong>
        <span>${due
          ? `${plural(due, 'is', 'are')} ready: ${due === 1 ? 'it comes' : 'they come'} back in practice. Get ${due === 1 ? 'it' : 'them'} right there to retire ${due === 1 ? 'it' : 'them'}.`
          : 'Each one comes back in practice after 2 days. Get it right then and it is retired here.'}</span></p>
    </div>`;
  }

  render() {
    const d = this.data || { shelves: { learner: [], scientists: [] }, held: 0, due: 0, retired: 0 };
    const learner = d.shelves?.learner || [];
    const sci = d.shelves?.scientists || [];
    const plain = this.look === 'plain';
    const parts = [];
    if (d.retired) parts.push(`${d.retired} retired`);
    if (d.held) parts.push(`${d.held} ${plain ? 'under review' : 'on trial'}`);
    return html`<section aria-label="Museum of retired theories">
      <div class="head"><h2>${plain ? 'Archive of retired theories' : 'Museum of retired theories'}</h2>
        ${parts.length ? html`<p class="sum">${parts.join(', ')}</p>` : nothing}</div>
      <span class="sr" role="status">${this._said}</span>
      <div class="hall">
        <h3>Your retired theories</h3>
        ${learner.length
          ? html`<ul class="cards">${learner.map((c, i) => this._card(c, i, 'learner'))}</ul>`
          : html`<div class="empty">${vitrine('empty')}<p>${plain
            ? 'No entries yet. When you pick a wrong idea, then answer the same question right a few days later, that idea is filed here as retired.'
            : 'No theories on show yet. When you once believed a wrong idea and later prove it wrong, it goes on show here.'}</p></div>`}
        ${this._trial(d)}
      </div>
      ${sci.length ? html`<div class="hall sci">
        <h3>Theories scientists retired</h3>
        <p class="shelf-note">Good scientists believed these too, until the evidence changed their minds.</p>
        <ul class="cards">${sci.map((c, i) => this._card(c, i, 'scientists'))}</ul>
      </div>` : nothing}
    </section>`;
  }
}
customElements.define('museum-shelf', MuseumShelf);
