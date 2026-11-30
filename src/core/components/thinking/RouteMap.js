import { LitElement, html, svg, css, nothing } from 'lit';
import { EventBus } from '../../EventBus.js';
import { compassCaption } from './CalibrationCompass.js';

/**
 * <route-map> - the module route map and route replay (Q-135a S4; fun spec
 * mechanic 7). A view only: the data comes from core/metacog/routeMap.js
 * (routeMap() for the map, replay() for the replay); this file never reads
 * the store and never navigates.
 *
 *   mode="map"     module start. .stops = routeMap(lessons, state)
 *                  [{ id, title, road: 'long'|'shortcut', gates, reopened }]
 *                  optional .scout = { score, total } (the entry check).
 *                  Tapping a stop fires route-stop-open { id } (bubbles,
 *                  composed); the host navigates.
 *   mode="replay"  module end. .replay = replay(events, moduleId)
 *                  { steps, scout, end, compassStart, compassEnd, jar }.
 *                  A marker walks the path the learner took (detours are
 *                  loops, a missed gate takes the long road). play() runs it
 *                  again; it also runs once when the card first scrolls in.
 *
 * The roads: the long road winds, a shortcut is a straight cut guarded by
 * gates. A missed gate is drawn shut on a faint shortcut line and the long
 * road goes round it. No verdict colours, no XP, no timer, no sound.
 * Layout: a vertical path when narrow, a horizontal one when each stop gets
 * at least 128 px. The stop list is a real ordered list (the text
 * equivalent); the drawing is aria-hidden.
 * Looks: Quill (a flat lipped card, a chunky sand road, stops with a lip),
 * plain (an editorial casefile timeline: fine rules, small nodes, no bounce),
 * comic (an ink panel, a caption box, ink-rimmed road). The look is mirrored
 * from <html data-look> onto the host (Firefox has no :host-context).
 * Reduced motion: no walk; the whole path, every stop and the marker at the
 * end are drawn still.
 */

const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const docLook = () => {
  const l = globalThis.document?.documentElement?.getAttribute('data-look');
  return l === 'plain' || l === 'comic' ? l : 'quill';
};
const r1 = (v) => Math.round(v * 10) / 10;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const ROW_MIN = 128;      // px per stop before the path turns horizontal
const SPEED = 0.2;        // px per ms for the replay walk

// ---------------------------------------------------------------- icons (24 x 24, stroked)
const ICONS = {
  scout: svg`<circle cx="7" cy="15" r="4"></circle><circle cx="17" cy="15" r="4"></circle><path d="M9.5 11.5 L10.5 6 H13.5 L14.5 11.5 M11 15 H13"></path>`,
  end: svg`<path d="M6 21 V4 M6 4.5 H17.5 L15 8.5 L17.5 12.5 H6"></path>`,
  detour: svg`<path d="M4 19 C4 9 19 7 18 13.5 C17.2 18.5 10 18 10.8 12.5 C11.4 8.6 16 6.4 20 6"></path><path d="M17.2 3.6 L20 6 L17.4 8.8"></path>`,
  gate: svg`<path d="M5 20 V5 M19 20 V5 M5 9.5 H19 M5 14.5 H19"></path>`,
  long: svg`<path d="M4 20 C4 12 12 15 12 9 C12 4 20 6 20 4"></path><circle cx="20" cy="4" r="1"></circle>`,
  surprise: svg`<path d="M12 3 C7.5 3 5 10 5 14.5 C5 18.6 8 21 12 21 C16 21 19 18.6 19 14.5 C19 10 16.5 3 12 3 Z"></path><path d="M12 10.5 V13.5 M12 16.5 V16.6"></path>`,
  crack: svg`<path d="M12 3 C7.5 3 5 10 5 14.5 C5 18.6 8 21 12 21 C16 21 19 18.6 19 14.5 C19 10 16.5 3 12 3 Z"></path><path d="M5.3 12.6 L8.6 10.6 L11.4 13.6 L14.4 10.4 L18.7 12.6"></path>`,
  taught: svg`<path d="M19.5 3.5 C11 4.5 6.5 10 6 18 M19.5 3.5 C18.6 11 13.6 15.4 7 16 M10.2 12.2 L14.6 11 M6 18 L3.8 20.4"></path>`,
};
const icon = (k) => svg`<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[k]}</svg>`;

// ---------------------------------------------------------------- geometry
// One segment from p to q as path commands without the leading M.
// col flow: the main axis is y and the road swings in x; row flow: the reverse.
function segment(p, q, road, flow, amp = 1) {
  const [x0, y0] = p; const [x1, y1] = q;
  const col = flow === 'col';
  const L = col ? y1 - y0 : x1 - x0;
  const at = (f, off) => (col ? [r1(x0 + (x1 - x0) * f + off), r1(y0 + L * f)] : [r1(x0 + L * f), r1(y0 + (y1 - y0) * f + off)]);
  const C = (a, b, c) => `C ${a[0]} ${a[1]} ${b[0]} ${b[1]} ${c[0]} ${c[1]}`;
  if (road === 'short') return `L ${x1} ${y1}`;
  if (road === 'long') {
    const A = (col ? 30 : -30) * amp;     // row: the first hump goes up, away from the text
    return `${C(at(0.1, A), at(0.4, A), at(0.5, 0))} ${C(at(0.6, -A), at(0.9, -A), [x1, y1])}`;
  }
  if (road === 'loop') {
    const R = 13; const s = col ? 1 : -1;
    const m = at(0.5, 0);
    const lp = (fa, fp) => (col ? [r1(m[0] + fp * s), r1(m[1] + fa)] : [r1(m[0] + fa), r1(m[1] + fp * s)]);
    return `${C(at(0.2, 0), at(0.3, 0), m)} ${C(lp(R * 2.2, R * 2.6), lp(-R * 2.2, R * 2.6), m)} ${C(at(0.7, 0), at(0.8, 0), [x1, y1])}`;
  }
  const A = col ? 9 : -9;          // walk: a gentle bend
  return C(at(0.3, A), at(0.7, -A), [x1, y1]);
}
const lerp = (p, q, f) => [r1(p[0] + (q[0] - p[0]) * f), r1(p[1] + (q[1] - p[1]) * f)];

// A gate across the road at point c, the road running at angle deg.
// state: 'ahead' (closed, to answer), 'kept' (bar raised), 'missed' (shut, muted).
const gateSvg = (c, deg, state) => svg`
  <g class="gate ${state}" transform="translate(${c[0]} ${c[1]}) rotate(${r1(deg)})">
    <line class="bar" x1="0" y1="-13" x2="0" y2="13" transform=${state === 'kept' ? 'rotate(-72 0 -13)' : ''}></line>
    <rect class="post" x="-3.5" y="-17" width="7" height="8" rx="2"></rect>
    <rect class="post" x="-3.5" y="9" width="7" height="8" rx="2"></rect>
  </g>`;

// A small bump of long road around point c on a straight segment p->q (a re-opened gate).
function bump(p, q, f, flow) {
  const a = lerp(p, q, Math.max(0, f - 0.2)); const b = lerp(p, q, Math.min(1, f + 0.2));
  const off = flow === 'col' ? [26, 0] : [0, -26];
  return `M ${a[0]} ${a[1]} C ${r1(a[0] + off[0])} ${r1(a[1] + off[1])} ${r1(b[0] + off[0])} ${r1(b[1] + off[1])} ${b[0]} ${b[1]}`;
}

// ---------------------------------------------------------------- the component
export class RouteMap extends LitElement {
  static properties = {
    mode: { type: String, reflect: true },
    stops: { type: Array },
    replay: { type: Object },
    scout: { type: Object },
    look: { type: String, state: true },
    _flow: { state: true },
    _geo: { state: true },
  };

  static styles = css`
    :host { display: block; color: var(--text-main); font-family: var(--font-family); margin: 0 0 var(--space-6); }
    * { box-sizing: border-box; }
    .sr { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
    .card {
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-lg); box-shadow: var(--press-1) var(--lip-color);
      padding: var(--space-4) var(--space-4) var(--space-5);
    }
    .kicker { margin: 0 0 2px; font: var(--fw-heavy, 800) var(--fs-kicker, 0.72rem)/1.2 var(--font-ui, var(--font-family)); letter-spacing: 0.06em; text-transform: uppercase; color: var(--text-muted); }
    h2 { margin: 0 0 var(--space-1); font: var(--fw-heavy, 800) 1.2rem/1.2 var(--font-heading); }
    .lead { margin: 0 0 var(--space-4); line-height: 1.5; color: var(--text-soft, var(--text-main)); max-width: 62ch; }

    /* ---- the track: an ordered list of stops over the drawn road */
    .track { position: relative; }
    svg.road { position: absolute; left: 0; top: 0; overflow: visible; pointer-events: none; }
    ol { position: relative; list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
    li { position: relative; min-width: 0; }
    .stop {
      display: flex; align-items: flex-start; gap: var(--space-3); width: 100%;
      padding: 0 0 var(--space-6); margin: 0; text-align: left;
      font: inherit; color: inherit; background: none; border: 0;
    }
    li:last-child .stop { padding-bottom: 0; }
    .gut { flex: none; width: 84px; display: flex; justify-content: center; }
    .dot {
      flex: none; width: 42px; height: 42px; border-radius: 50%;
      display: grid; place-items: center; position: relative;
      background: var(--bg-surface); color: var(--text-main);
      border: var(--rule-w) solid var(--border-color); box-shadow: var(--press-1) var(--lip-color);
      font: var(--fw-heavy, 800) 1.05rem/1 var(--font-heading);
    }
    .ico { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
    .k-scout .dot, .k-end .dot {
      background: color-mix(in srgb, var(--accent-gold) 34%, var(--bg-surface)); border-color: var(--accent-amber);
      box-shadow: var(--press-1) var(--accent-amber);
    }
    .k-shortcut .dot, .k-kept .dot { border-color: var(--primary-color); box-shadow: var(--press-1) var(--primary-hover); color: var(--primary-text, var(--primary-color)); }
    .k-surprise .dot, .k-crack .dot { color: var(--accent-violet); }
    .txt { min-width: 0; flex: 1; padding-top: 2px; }
    .t { display: block; font-weight: var(--fw-strong, 700); line-height: 1.3; overflow-wrap: anywhere; }
    .s { display: block; margin-top: 2px; font-size: var(--fs-small); color: var(--text-muted); line-height: 1.4; overflow-wrap: anywhere; }
    .tag {
      display: inline-block; margin: 0 0 4px; padding: 2px 8px; border-radius: var(--radius-pill);
      font: var(--fw-heavy, 800) var(--fs-kicker, 0.72rem)/1.3 var(--font-ui, var(--font-family)); letter-spacing: 0.04em; text-transform: uppercase;
      background: var(--bg-panel); color: var(--text-muted);
    }
    .k-shortcut .tag { background: var(--primary-light); color: var(--primary-text, var(--primary-color)); }
    .k-reopened .tag, .k-long .tag { background: color-mix(in srgb, var(--accent-gold) 26%, var(--bg-surface)); color: var(--text-main); }

    /* Map stops are buttons: the text sits in a flat lipped chip. */
    button.stop { cursor: pointer; -webkit-tap-highlight-color: transparent; }
    button.stop .txt {
      padding: var(--space-2) var(--space-3); background: var(--bg-panel);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
      box-shadow: var(--press-1) var(--lip-color); min-height: 44px;
    }
    button.stop:hover .txt { border-color: var(--border-hover); }
    button.stop:active .txt { transform: translateY(var(--press-travel-sm, 2px)); box-shadow: none; }
    button.stop:focus-visible { outline: none; }
    button.stop:focus-visible .txt { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset, 2px); }

    /* Row flow: stops side by side, the dot over the text. */
    :host([data-flow="row"]) ol { flex-direction: row; }
    :host([data-flow="row"]) li { flex: 1 1 0; }
    :host([data-flow="row"]) .stop { flex-direction: column; align-items: center; text-align: center; padding: 38px var(--space-1) 0; gap: var(--space-4); }
    :host([data-flow="row"]) .gut { width: auto; }
    :host([data-flow="row"]) .txt { width: 100%; padding-top: 0; }
    :host([data-flow="row"]) button.stop .txt { padding: var(--space-2); }

    /* ---- road layers (Quill: a chunky sand road with a rim and a centre dash) */
    .rim { fill: none; stroke: color-mix(in srgb, var(--accent-gold) 50%, var(--text-main)); stroke-width: 15; stroke-linecap: round; stroke-linejoin: round; }
    .fill { fill: none; stroke: color-mix(in srgb, var(--accent-gold) 42%, var(--bg-surface)); stroke-width: 10; stroke-linecap: round; stroke-linejoin: round; }
    .dash { fill: none; stroke: var(--bg-surface); stroke-width: 2; stroke-dasharray: 5 7; stroke-linecap: round; opacity: 0.85; }
    .short .rim { stroke: var(--primary-hover); }
    .short .fill { stroke: color-mix(in srgb, var(--primary-color) 55%, var(--bg-surface)); }
    .ghost { fill: none; stroke: var(--text-muted); stroke-width: 2.5; stroke-dasharray: 2 6; stroke-linecap: round; opacity: 0.7; }
    .len { fill: none; stroke: none; }
    .gate .post { fill: var(--accent-amber); }
    .gate .bar { stroke: var(--accent-amber); stroke-width: 5; stroke-linecap: round; }
    .gate.ahead .bar { stroke: var(--accent-gold); }
    .gate.missed .post { fill: var(--text-muted); }
    .gate.missed .bar { stroke: var(--text-muted); }
    .maskpath { fill: none; stroke: white; stroke-width: 90; stroke-linecap: round; stroke-linejoin: round; }

    .marker {
      position: absolute; left: 0; top: 0; width: 24px; height: 24px; border-radius: 50%;
      background: var(--primary-color); border: 3px solid var(--bg-surface);
      box-shadow: 0 3px 0 var(--primary-hover); offset-anchor: 50% 50%; offset-rotate: 0deg; offset-distance: 100%;
      pointer-events: none; z-index: 2;
    }

    /* ---- replay summary: did your plan work? */
    .sum { margin: var(--space-5) 0 0; padding: var(--space-4) 0 0; border-top: var(--rule-w) dashed var(--border-color); }
    .sum h3 { margin: 0 0 var(--space-3); font: var(--fw-heavy, 800) 1.05rem/1.25 var(--font-heading); }
    .tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 190px), 1fr)); gap: var(--space-3); margin: 0 0 var(--space-3); }
    .tile { min-width: 0; padding: var(--space-3); background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg); }
    .tile .lab { display: block; font-size: var(--fs-small); color: var(--text-muted); font-weight: var(--fw-strong, 700); }
    .big { display: block; margin-top: 2px; font: var(--fw-heavy, 800) 1.7rem/1.1 var(--font-heading); }
    .big small { font-size: 1rem; color: var(--text-muted); }
    .cmp { display: flex; align-items: center; gap: var(--space-2); margin-top: 4px; }
    .cmp .w { font-size: var(--fs-small); line-height: 1.3; }
    svg.dial { flex: none; width: 46px; height: 30px; overflow: visible; }
    .dial .arc { fill: none; stroke: var(--border-hover); stroke-width: 4; stroke-linecap: round; }
    .dial .mid { stroke: var(--text-muted); stroke-width: 2; stroke-linecap: round; }
    .dial .ndl { stroke: var(--text-main); stroke-width: 3; stroke-linecap: round; }
    .dial .hub { fill: var(--text-main); }
    .verdict { margin: 0; line-height: 1.5; max-width: 62ch; }
    .again {
      margin-top: var(--space-3); font: inherit; font-weight: var(--fw-strong, 700); min-height: 44px; padding: 0 var(--space-4); cursor: pointer;
      color: var(--text-main); background: var(--bg-panel); border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-lg); box-shadow: var(--press-1) var(--lip-color);
    }
    .again:active { transform: translateY(var(--press-travel-sm, 2px)); box-shadow: none; }
    .again:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset, 2px); }
    .empty { margin: 0; color: var(--text-muted); line-height: 1.5; }

    /* ---- plain: an editorial casefile timeline. Fine rules, small nodes, no lip. */
    :host([data-look="plain"]) .card { box-shadow: none; border-width: 1px; border-radius: var(--radius-sm); }
    :host([data-look="plain"]) .kicker { letter-spacing: 0.08em; }
    :host([data-look="plain"]) h2 { font: var(--heading-weight, 400) 1.6rem/1.2 var(--font-heading); }
    :host([data-look="plain"]) .dot {
      width: 30px; height: 30px; box-shadow: none; border-width: 1.5px; border-color: var(--text-main);
      font: var(--fw-strong, 600) 0.85rem/1 var(--font-family);
    }
    :host([data-look="plain"]) .ico { width: 16px; height: 16px; stroke-width: 2; }
    :host([data-look="plain"]) .k-scout .dot, :host([data-look="plain"]) .k-end .dot { background: var(--text-main); color: var(--bg-surface); border-color: var(--text-main); box-shadow: none; }
    :host([data-look="plain"]) .k-shortcut .dot, :host([data-look="plain"]) .k-kept .dot { border-color: var(--primary-color); color: var(--primary-color); box-shadow: none; }
    :host([data-look="plain"]) .tag { border-radius: var(--radius-sm); background: none; padding: 0; color: var(--text-muted); }
    :host([data-look="plain"]) .k-shortcut .tag { background: none; color: var(--primary-color); }
    :host([data-look="plain"]) .k-reopened .tag, :host([data-look="plain"]) .k-long .tag { background: none; color: var(--text-muted); }
    :host([data-look="plain"]) button.stop .txt { background: var(--bg-surface); border: 1px solid var(--border-color); border-radius: var(--radius-sm); box-shadow: none; }
    :host([data-look="plain"]) button.stop:hover .txt { border-color: var(--text-main); background: var(--highlight-soft, var(--bg-panel)); }
    :host([data-look="plain"]) button.stop:active .txt { transform: none; }
    :host([data-look="plain"]) .rim { display: none; }
    :host([data-look="plain"]) .dash { display: none; }
    :host([data-look="plain"]) .fill { stroke: var(--text-muted); stroke-width: 2; }
    :host([data-look="plain"]) .short .fill { stroke: var(--primary-color); stroke-width: 3; }
    :host([data-look="plain"]) .ghost { stroke: var(--border-hover); stroke-width: 1.5; stroke-dasharray: 3 4; opacity: 1; }
    :host([data-look="plain"]) .gate .bar { stroke-width: 2.5; stroke-linecap: butt; stroke: var(--text-main); }
    :host([data-look="plain"]) .gate .post { fill: var(--text-main); }
    :host([data-look="plain"]) .gate.missed .bar, :host([data-look="plain"]) .gate.missed .post { stroke: var(--text-muted); fill: var(--text-muted); }
    :host([data-look="plain"]) .gate.missed .bar { fill: none; }
    :host([data-look="plain"]) .marker { width: 14px; height: 14px; border: 2px solid var(--bg-surface); box-shadow: 0 0 0 1px var(--primary-color); }
    :host([data-look="plain"]) .sum { border-top: 1px solid var(--border-color); }
    :host([data-look="plain"]) .sum h3 { font: var(--heading-weight, 400) 1.35rem/1.25 var(--font-heading); }
    :host([data-look="plain"]) .tile { background: none; border: 0; border-left: 2px solid var(--border-color); border-radius: 0; padding: 0 0 0 var(--space-3); }
    :host([data-look="plain"]) .big { font: var(--heading-weight, 400) 2rem/1.1 var(--font-heading); }
    :host([data-look="plain"]) .again { box-shadow: none; border: 1px solid var(--text-main); border-radius: var(--radius-sm); background: var(--bg-surface); }
    :host([data-look="plain"]) .again:active { transform: none; }

    /* ---- comic: an ink panel, a caption-box heading, an ink-rimmed road. */
    :host([data-look="comic"]) .card {
      background-color: var(--comic-paper); color: var(--comic-text);
      background-image: radial-gradient(circle, var(--comic-tone-dot) 1.1px, transparent 1.7px); background-size: 9px 9px;
      border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: var(--comic-offset) 0 var(--comic-shadow);
    }
    :host([data-look="comic"]) .kicker {
      display: inline-block; padding: 3px 8px; margin-bottom: var(--space-2);
      background: var(--comic-caption-fill); color: var(--comic-caption-ink);
      border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 3px;
    }
    :host([data-look="comic"]) h2, :host([data-look="comic"]) .sum h3 { font-family: var(--comic-font-display); font-weight: 400; letter-spacing: 0.02em; color: var(--comic-title-ink, var(--comic-text)); }
    :host([data-look="comic"]) .lead, :host([data-look="comic"]) .verdict { color: var(--comic-text); }
    :host([data-look="comic"]) .t { font-family: var(--comic-font-letter); color: var(--comic-text); }
    :host([data-look="comic"]) .s { color: var(--comic-text-soft); }
    :host([data-look="comic"]) .dot {
      background: var(--comic-bubble-fill); color: var(--comic-bubble-text);
      border: var(--comic-ink-w) solid var(--comic-ink); box-shadow: 3px 3px 0 var(--comic-shadow);
      font-family: var(--comic-font-display); font-weight: 400;
    }
    :host([data-look="comic"]) .k-scout .dot, :host([data-look="comic"]) .k-end .dot { background: var(--comic-caption-fill); color: var(--comic-caption-ink); }
    :host([data-look="comic"]) .k-shortcut .dot, :host([data-look="comic"]) .k-kept .dot { background: var(--comic-tone-sky); color: var(--comic-text); }
    :host([data-look="comic"]) .tag { background: var(--comic-tag-fill); color: var(--comic-tag-ink); border-radius: 3px; }
    :host([data-look="comic"]) button.stop .txt { background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 4px; box-shadow: 3px 4px 0 var(--comic-shadow); }
    :host([data-look="comic"]) button.stop .t { color: var(--comic-bubble-text); }
    :host([data-look="comic"]) button.stop .s { color: var(--comic-bubble-next); }
    :host([data-look="comic"]) button.stop:hover .txt { background: var(--comic-caption-fill); }
    :host([data-look="comic"]) button.stop:active .txt { transform: translate(3px, 3px); box-shadow: 1px 1px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .rim { stroke: var(--comic-ink); stroke-width: 16; }
    :host([data-look="comic"]) .fill { stroke: var(--comic-tone-gold); stroke-width: 10; }
    :host([data-look="comic"]) .short .fill { stroke: var(--comic-tone-sky); }
    :host([data-look="comic"]) .dash { stroke: var(--comic-ink); opacity: 0.6; }
    :host([data-look="comic"]) .ghost { stroke: var(--comic-ink); opacity: 0.55; }
    :host([data-look="comic"]) .gate .post { fill: var(--comic-ink); }
    :host([data-look="comic"]) .gate .bar { stroke: var(--comic-sfx-alt, var(--comic-btn-fill)); }
    :host([data-look="comic"]) .gate.missed .bar { stroke: var(--comic-text-soft); }
    :host([data-look="comic"]) .marker { background: var(--comic-btn-fill); border: var(--comic-ink-w) solid var(--comic-ink); box-shadow: 2px 2px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .sum { border-top: var(--comic-ink-w-thin) solid var(--comic-ink); }
    :host([data-look="comic"]) .tile { background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 4px; box-shadow: 3px 4px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .tile .lab, :host([data-look="comic"]) .big small { color: var(--comic-bubble-next); }
    :host([data-look="comic"]) .big { font-family: var(--comic-font-display); font-weight: 400; }
    :host([data-look="comic"]) .dial .arc { stroke: var(--comic-bubble-next); }
    :host([data-look="comic"]) .dial .ndl { stroke: var(--comic-bubble-line); }
    :host([data-look="comic"]) .dial .hub { fill: var(--comic-bubble-line); }
    :host([data-look="comic"]) .again { background: var(--comic-btn-fill); color: var(--comic-btn-ink); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 4px; box-shadow: 3px 3px 0 var(--comic-shadow); }
    :host([data-look="comic"]) :focus-visible { outline-color: var(--comic-focus-ring, var(--primary-color)); }

    @media (prefers-reduced-motion: reduce) {
      button.stop:active .txt, .again:active { transform: none; }
    }
  `;

  constructor() {
    super();
    this.mode = 'map'; this.stops = []; this.replay = null; this.scout = null;
    this.look = docLook(); this._flow = 'col'; this._geo = null;
    this._anims = []; this._played = false;
    this._onLook = ({ look } = {}) => this._setLook(look || docLook());
  }

  connectedCallback() {
    super.connectedCallback();
    this._setLook(docLook());
    EventBus.on('look:changed', this._onLook);
    const root = globalThis.document?.documentElement;
    if (root && typeof MutationObserver === 'function') {
      this._lookObs = new MutationObserver(() => this._setLook(docLook()));
      this._lookObs.observe(root, { attributes: true, attributeFilter: ['data-look'] });
    }
    if (typeof ResizeObserver === 'function') {
      this._ro = new ResizeObserver(() => this._layout());
      this._ro.observe(this);
    }
    if (typeof IntersectionObserver === 'function') {
      this._io = new IntersectionObserver((es) => {
        if (es.some((e) => e.isIntersecting) && !this._played && this.mode === 'replay') this.play();
      }, { threshold: 0.25 });
      this._io.observe(this);
    }
  }

  disconnectedCallback() {
    EventBus.off('look:changed', this._onLook);
    this._lookObs?.disconnect(); this._ro?.disconnect(); this._io?.disconnect();
    this._anims.forEach((a) => a.cancel()); this._anims = [];
    super.disconnectedCallback();
  }

  _setLook(look) {
    this.look = look;
    if (this.getAttribute('data-look') !== look) this.setAttribute('data-look', look);
  }

  // ------------------------------------------------------------ nodes
  get _nodes() { return this.mode === 'replay' ? this._replayNodes() : this._mapNodes(); }

  _mapNodes() {
    const plain = this.look === 'plain';
    const stops = this.stops || [];
    const open = stops.filter((s) => s.road === 'shortcut').length;
    const sc = this.scout;
    const out = [{
      key: 'scout', kind: 'scout', icon: 'scout', road: null,
      title: plain ? 'Entry check' : 'Scout',
      sub: sc && Number.isFinite(sc.score)
        ? `${sc.score} of ${sc.total} right. ${plain ? `${plural(open, 'lesson', 'lessons')} compressed.` : `${plural(open, 'shortcut', 'shortcuts')} open.`}`
        : (plain ? 'Three questions set the route.' : 'Three questions find your road.'),
    }];
    stops.forEach((s, i) => {
      const g = Number(s.gates) || 0; const re = Number(s.reopened) || 0;
      let kind; let tag; let sub;
      if (s.road === 'shortcut') {
        kind = 'shortcut';
        tag = plain ? 'Compressed' : 'Shortcut';
        sub = re
          ? (plain ? `${re} of ${g} gate questions missed; those slides are restored.` : `${re} of ${g} gates opened the long road. Those slides are back.`)
          : (plain ? `${plural(g, 'gate question', 'gate questions')} ${g === 1 ? 'keeps' : 'keep'} it short.` : `${plural(g, 'gate', 'gates')} on the way. Answer to keep the shortcut.`);
      } else if (g) {
        kind = 'reopened';
        tag = plain ? 'Full lesson' : 'Long road';
        sub = plain ? 'A gate was missed, so the full slides are back.' : 'The gate opened the long road. The long road has the view.';
      } else {
        kind = 'long';
        tag = plain ? 'Full lesson' : 'Long road';
        sub = plain ? 'Every slide.' : 'Every slide, the whole way.';
      }
      out.push({
        key: s.id, id: s.id, kind, tag, num: i + 1, title: s.title || s.id, sub,
        road: s.road === 'shortcut' ? 'short' : 'long', gates: g, reopened: re,
        ghost: !!g && s.road !== 'shortcut',
      });
    });
    out.push({
      key: 'end', kind: 'end', icon: 'end', road: 'walk',
      title: plain ? 'Final check' : 'Module check',
      sub: plain ? 'Compared with the entry check.' : 'See if your plan worked.',
    });
    return out;
  }

  _replayNodes() {
    const plain = this.look === 'plain';
    const rp = this.replay;
    if (!rp || !Array.isArray(rp.steps)) return [];
    return rp.steps.map((st, i) => {
      const n = { key: `${st.type}-${i}`, kind: st.type, icon: st.type, road: i ? 'walk' : null };
      switch (st.type) {
        case 'scout':
          n.title = plain ? 'Entry check' : 'Scout';
          n.sub = `${st.score} of ${st.total} right${st.guess != null ? `, you expected ${st.guess}` : ''}. ${plain ? `${plural(st.shortcuts || 0, 'lesson', 'lessons')} compressed.` : `${plural(st.shortcuts || 0, 'shortcut', 'shortcuts')} opened.`}`;
          break;
        case 'detour':
          n.road = 'loop';
          n.title = plain ? 'Side reading' : 'Detour';
          n.sub = plain ? 'You opened an optional branch.' : 'You took a side path to look closer.';
          break;
        case 'gate':
          if (st.passed) {
            n.kind = 'kept'; n.road = 'short'; n.gate = 'kept';
            n.title = plain ? 'Gate question answered' : 'Gate passed';
            n.sub = plain ? 'The compressed slides held.' : 'You kept the shortcut.';
          } else {
            n.kind = 'missed'; n.icon = 'long'; n.road = 'long'; n.gate = 'missed'; n.ghost = true;
            n.title = plain ? 'Gate question missed' : 'Long road';
            n.sub = plain ? 'The full slides were restored.' : 'The gate opened the long road. The long road has the view.';
          }
          break;
        case 'surprise':
          n.title = plain ? 'Surprise filed' : 'Surprise found';
          n.sub = plain ? 'A confident answer that missed, filed for a re-check.' : 'You were sure and it went the other way. It went into your jar.';
          break;
        case 'crack':
          n.title = plain ? 'Re-check correct' : 'Surprise cracked';
          n.sub = plain ? 'You came back to it and got it right.' : 'You came back to it and got it right.';
          break;
        case 'taught':
          n.title = plain ? 'Explained it back' : 'Taught Quill';
          n.sub = plain ? 'Your explanation held on every retake question.' : 'Quill got every question right after your lesson.';
          break;
        case 'end':
          n.title = plain ? 'Final check' : 'Module check';
          n.sub = `${st.score} of ${st.total} right.`;
          break;
        default:
          n.title = st.type; n.sub = '';
      }
      return n;
    });
  }

  // ------------------------------------------------------------ layout
  _layout() {
    const w = this.getBoundingClientRect().width;
    const n = Math.max(1, this._nodes.length);
    const flow = w >= 640 && (w - 40) / n >= ROW_MIN ? 'row' : 'col';
    if (flow !== this._flow) { this._flow = flow; this.setAttribute('data-flow', flow); }
    else this._measure();
  }

  firstUpdated() { this.setAttribute('data-flow', this._flow); this._layout(); }

  updated(ch) {
    if (ch.has('mode') || ch.has('stops') || ch.has('replay')) {
      this._played = false;
      if (ch.has('stops') || ch.has('replay')) this._layout();
    }
    if (!ch.has('_geo')) requestAnimationFrame(() => this._measure());
    if (ch.has('_geo') && this.mode === 'replay' && !this._played && this._wantPlay) { this._wantPlay = false; this.play(); }
  }

  _measure() {
    const track = this.renderRoot.querySelector('.track');
    if (!track) { if (this._geo) this._geo = null; return; }
    const tr = track.getBoundingClientRect();
    const pts = [...track.querySelectorAll('.dot')].map((d) => {
      const r = d.getBoundingClientRect();
      return [r1(r.left + r.width / 2 - tr.left), r1(r.top + r.height / 2 - tr.top)];
    });
    const geo = { w: r1(tr.width), h: r1(tr.height), pts, flow: this._flow };
    const key = JSON.stringify(geo);
    if (key !== this._geoKey) { this._geoKey = key; this._geo = geo; }
  }

  // ------------------------------------------------------------ the replay walk
  /** Walk the marker along the path again. Resolves when it arrives. */
  async play() {
    if (this.mode !== 'replay') return;
    await this.updateComplete;
    const root = this.renderRoot;
    if (!this._geo || !root.querySelector('.marker')) { this._wantPlay = true; return; }
    this._played = true;
    this._anims.forEach((a) => a.cancel()); this._anims = [];
    this.removeAttribute('data-played');
    if (reduced()) { this.setAttribute('data-played', ''); return; }
    const lens = [...root.querySelectorAll('path.len')].map((p) => p.getTotalLength());
    const total = lens.reduce((a, b) => a + b, 0);
    if (!total) { this.setAttribute('data-played', ''); return; }
    const T = Math.max(2400, Math.min(7500, total / SPEED));
    const plain = this.look === 'plain';
    const comic = this.look === 'comic';
    const run = (el, kf, opt) => { if (el?.animate) this._anims.push(el.animate(kf, opt)); };
    run(root.querySelector('.maskpath'), [{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: T, easing: 'linear' });
    run(root.querySelector('.marker'), [{ offsetDistance: '0%' }, { offsetDistance: '100%' }], { duration: T, easing: plain ? 'linear' : 'cubic-bezier(0.4, 0, 0.6, 1)' });
    let cum = 0;
    const items = [...root.querySelectorAll('ol > li')];
    items.forEach((li, i) => {
      if (i) cum += lens[i - 1] || 0;
      const delay = (T * cum) / total;
      run(li.querySelector('.txt'), [{ opacity: 0 }, { opacity: 1 }], { duration: plain ? 240 : 300, delay, easing: 'ease-out', fill: 'backwards' });
      const dot = li.querySelector('.dot');
      if (plain) run(dot, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay, fill: 'backwards' });
      else run(dot, [{ transform: 'scale(0.3)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: comic ? 260 : 420, delay, easing: comic ? 'cubic-bezier(0.34, 1.56, 0.64, 1)' : 'cubic-bezier(0.3, 1.5, 0.5, 1)', fill: 'backwards' });
    });
    run(root.querySelector('.sum'), [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: T, fill: 'backwards' });
    const last = this._anims[this._anims.length - 1];
    try { await last?.finished; } catch { return; }
    this.setAttribute('data-played', '');
  }

  _open(id) {
    this.dispatchEvent(new CustomEvent('route-stop-open', { bubbles: true, composed: true, detail: { id } }));
  }

  // ------------------------------------------------------------ render
  _roadSvg(nodes) {
    const g = this._geo;
    if (!g || g.pts.length !== nodes.length || g.pts.length < 2) return nothing;
    const flow = g.flow;
    const pts = g.pts;
    const segs = []; const layers = [];
    for (let i = 1; i < pts.length; i++) {
      const n = nodes[i]; const p = pts[i - 1]; const q = pts[i];
      const road = n.road || 'walk';
      const d = segment(p, q, road, flow, this.look === 'plain' ? 0.5 : 1);
      segs.push(d);
      const deg = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
      const gl = [];
      const straight = `M ${p[0]} ${p[1]} L ${q[0]} ${q[1]}`;
      if (this.mode === 'map' && n.gates) {
        for (let k = 0; k < n.gates; k++) {
          const f = (k + 1) / (n.gates + 1);
          const missed = n.ghost || k >= n.gates - n.reopened;
          gl.push({ c: lerp(p, q, f), deg, state: missed ? 'missed' : 'ahead', f, missed });
        }
      } else if (n.gate) gl.push({ c: lerp(p, q, 0.5), deg, state: n.gate, f: 0.5, missed: n.gate === 'missed' });
      const bumps = road === 'short' ? gl.filter((x) => x.missed).map((x) => bump(p, q, x.f, flow)) : [];
      layers.push({ d: `M ${p[0]} ${p[1]} ${d}`, cls: road === 'short' ? 'short' : 'long', ghost: n.ghost ? straight : null, gl, bumps });
    }
    const full = `M ${pts[0][0]} ${pts[0][1]} ${segs.join(' ')}`;
    const replay = this.mode === 'replay';
    const body = svg`
      ${layers.map((l) => (l.ghost ? svg`<path class="ghost" d=${l.ghost}></path>` : nothing))}
      ${layers.map((l) => svg`<g class="long">${l.bumps.map((b) => svg`<path class="rim" d=${b}></path>`)}</g>`)}
      ${layers.map((l) => svg`<g class=${l.cls}><path class="rim" d=${l.d}></path></g>`)}
      ${layers.map((l) => svg`<g class="long">${l.bumps.map((b) => svg`<path class="fill" d=${b}></path>`)}</g>`)}
      ${layers.map((l) => svg`<g class=${l.cls}><path class="fill" d=${l.d}></path><path class="dash" d=${l.d}></path></g>`)}
      ${layers.map((l) => l.gl.map((x) => gateSvg(x.c, x.deg, x.state)))}`;
    return html`
      <svg class="road" width=${g.w} height=${g.h} viewBox="0 0 ${g.w} ${g.h}" aria-hidden="true" focusable="false">
        ${replay ? svg`<defs><mask id="rm-reveal" maskUnits="userSpaceOnUse" x="-100" y="-100" width=${g.w + 200} height=${g.h + 200}>
          <path class="maskpath" d=${full} pathLength="1"></path></mask></defs>
          ${layers.map((l) => svg`<path class="len" d=${l.d}></path>`)}
          <g mask="url(#rm-reveal)">${body}</g>` : body}
      </svg>
      ${replay ? html`<div class="marker" aria-hidden="true" style="offset-path: path('${full}')"></div>` : nothing}`;
  }

  _node(n, i, count) {
    const dot = html`<span class="gut"><span class="dot" aria-hidden="true">${n.icon ? icon(n.icon) : n.num}</span></span>`;
    const pos = html`<span class="sr">${this.mode === 'map' ? (n.num ? `Stop ${n.num}: ` : '') : `Step ${i + 1} of ${count}: `}</span>`;
    const txt = html`<span class="txt">${n.tag ? html`<span class="tag">${n.tag}</span>` : nothing}
      <span class="t">${pos}${n.title}</span><span class="s">${n.sub}</span></span>`;
    if (this.mode === 'map' && n.id) {
      return html`<li class="k-${n.kind}"><button type="button" class="stop" @click=${() => this._open(n.id)}>${dot}${txt}</button></li>`;
    }
    return html`<li class="k-${n.kind}"><div class="stop">${dot}${txt}</div></li>`;
  }

  _dial(c) {
    const a = Math.max(-1, Math.min(1, Number(c?.needle) || 0)) * 70;
    const rad = (a * Math.PI) / 180;
    const x = r1(23 + 20 * Math.sin(rad)); const y = r1(26 - 20 * Math.cos(rad));
    return svg`<svg class="dial" viewBox="0 0 46 30" aria-hidden="true" focusable="false">
      <path class="arc" d="M 4 26 A 19 19 0 0 1 42 26"></path>
      <line class="mid" x1="23" y1="4" x2="23" y2="9"></line>
      <line class="ndl" x1="23" y1="26" x2=${x} y2=${y}></line>
      <circle class="hub" cx="23" cy="26" r="3"></circle></svg>`;
  }

  _summary() {
    const rp = this.replay; const plain = this.look === 'plain';
    const sc = rp.scout; const en = rp.end;
    const steps = rp.steps || [];
    const gates = steps.filter((s) => s.type === 'gate');
    const kept = gates.filter((s) => s.passed).length;
    const found = steps.filter((s) => s.type === 'surprise').length;
    const cracked = steps.filter((s) => s.type === 'crack').length;
    const frac = (d) => (d && d.total ? d.score / d.total : null);
    const a = frac(sc); const b = frac(en);
    let line;
    if (b == null) line = plain ? 'The final check is still ahead.' : 'The module check is still ahead. Your route so far is above.';
    else if (a == null) line = plain ? 'No entry check was taken, so there is nothing to compare.' : 'You did not take the scout this time, so this is your starting point for next time.';
    else if (b > a) line = plain ? 'The final check came out higher than the entry check.' : 'You finished stronger than you started. Your plan worked.';
    else if (b === a) line = plain ? 'The final check matched the entry check.' : 'You finished where the scout said you were.';
    else line = plain ? 'The final check came out lower than the entry check. The missed gates show where to look again.' : 'The module check was harder than the scout. The gates you missed show where to look again.';
    const bits = [];
    if (gates.length) bits.push(`${kept} of ${plural(gates.length, 'gate', 'gates')} ${plain ? 'answered' : 'kept'}`);
    if (found) bits.push(`${plural(found, 'surprise', 'surprises')} ${plain ? 'filed' : 'found'}`);
    if (cracked) bits.push(`${cracked} ${plain ? 're-checked' : 'cracked'}`);
    const cs = rp.compassStart; const ce = rp.compassEnd;
    const score = (d) => (d ? html`<span class="big">${d.score}<small> of ${d.total}</small></span>` : html`<span class="big"><small>not taken</small></span>`);
    return html`<div class="sum" role="group" aria-labelledby="rm-sum-h">
      <h3 id="rm-sum-h">${plain ? 'Did the plan work?' : 'Did your plan work?'}</h3>
      <div class="tiles">
        <div class="tile"><span class="lab">${plain ? 'Entry check' : 'Scout'}</span>${score(sc)}</div>
        <div class="tile"><span class="lab">${plain ? 'Final check' : 'Module check'}</span>${score(en)}</div>
        <div class="tile"><span class="lab">Compass</span>
          ${cs ? html`<span class="cmp">${this._dial(cs)}<span class="w">At the start: ${compassCaption(cs).title}</span></span>` : nothing}
          ${ce ? html`<span class="cmp">${this._dial(ce)}<span class="w">${cs ? 'At the end' : 'Now'}: ${compassCaption(ce).title}</span></span>` : nothing}
        </div>
      </div>
      <p class="verdict">${line}${bits.length ? html` <span>${bits.join(', ')}.</span>` : nothing}</p>
      <button type="button" class="again" @click=${() => this.play()}>${plain ? 'Replay the route' : 'Walk the route again'}</button>
    </div>`;
  }

  render() {
    const plain = this.look === 'plain';
    const replay = this.mode === 'replay';
    const nodes = this._nodes;
    const open = (this.stops || []).filter((s) => s.road === 'shortcut').length;
    let kicker; let title; let lead;
    if (replay) {
      kicker = plain ? 'Module review' : 'Route replay';
      title = plain ? 'The path you took' : 'Your route, replayed';
      lead = plain ? 'Each stop below is a step you took in this module, in order.' : 'Here is the road you really took through this module, step by step.';
    } else {
      kicker = plain ? 'Module plan' : 'Route map';
      title = plain ? 'Route plan' : 'Your route';
      lead = open
        ? (plain
          ? `The entry check compressed ${plural(open, 'lesson', 'lessons')}. Each compressed lesson has gate questions; a missed gate restores the full slides.`
          : `The scout opened ${plural(open, 'shortcut', 'shortcuts')}. Each shortcut has a gate question. Miss a gate and the long road opens again for that part. The long road has the view.`)
        : (plain ? 'Every lesson runs in full.' : 'This time every stop is on the long road. The long road has the view.');
    }
    const empty = replay && !nodes.length;
    return html`<section class="card" aria-labelledby="rm-h">
      <p class="kicker">${kicker}</p>
      <h2 id="rm-h">${title}</h2>
      <p class="lead">${empty ? (plain ? 'There is no entry or final check on record for this module yet.' : 'Take the scout or the module check and your route will show here.') : lead}</p>
      ${empty ? nothing : html`<div class="track">
        ${this._roadSvg(nodes)}
        <ol aria-label=${replay ? 'Your route, step by step' : 'Stops on your route'}>${nodes.map((n, i) => this._node(n, i, nodes.length))}</ol>
      </div>`}
      ${replay && !empty ? this._summary() : nothing}
    </section>`;
  }
}

if (!customElements.get('route-map')) customElements.define('route-map', RouteMap);
