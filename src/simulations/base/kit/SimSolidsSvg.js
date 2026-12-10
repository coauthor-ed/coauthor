/**
 * SimSolidsSvg - 3D SVG paper-solid primitives and unfolding nets for SvgScene
 * (promoted from volume-surface-area/simulations/shared/SolidCast.js).
 *
 * "The paper solids": thin ink lines on plain paper, hidden edges dashed, book letters,
 * two flat fills (SKIN: surface measured, FILLING: what the solid holds). One projection
 * for every solid: plan turned by rot, depth drawn as tilt * depth downward, heights and
 * widths at true scale (k px per unit).
 *
 * Key primitives:
 *   ROLE, CAST_SIZE, TEXT, INK_W, DIM, DASH, TILT, FILL, SOLID_CAST_CSS
 *   stepperHtml, playHtml, narr, lit, paper, graphPaper, letter, dot, segSvg, chipSvg, lengthChip, statusSvg
 *   proj, fitView, ringOf, mark3, besideSpot
 *   coneFor, coneSvg, turnSvg, sectorFor, sectorSvg, sectorPiecesSvg, unrollSvg, openFrame, openSvg
 *   cylinderFor, cylinderSvg, cylinderNetFor, cylinderNetSvg, rollFor, rollSvg, sectionSvg, sectionFaceSvg
 *   cuboidFor, cuboidSvg, cuboidNetFor, cuboidNetSvg, cuboidFoldSvg, pyramidFor, pyramidSvg
 *   sphereFor, sphereSvg, hemisphereSvg, ringTurnSvg, splitFor, splitSvg, circlesFor, circlesSvg, patchConeSvg, wedgesSvg
 *   cupFor, cupSvg, pyrInCylFor, pyrInCylSvg, sphInCylFor, sphInCylSvg, spillFor, levelOf, capVolume, capDepth
 *   cubesSvg, cubeletsFor, cubeletsSvg, growFor, growSvg, stackSvg, packCentres, packFor, packSvg, packTopFor, packTopSvg, wallFor, wallSvg
 *
 * Colours are closed var(--sim-*) tokens only. Strictly ASCII-only JS. Fully deterministic.
 */
import {
  letterSvg, ellipseAt, ellipseTangents, ellipseArcD, ellipseRimSvg, sectorD, arcTextSvg,
} from './SimGeom.js';
import { esc } from 'simulations/base/SimUi.js';

export const ROLE = { skin: 8, filling: 1, h: 3, r: 5, l: 4, arc: 7, theta: 6 };
/** Frame sizes (side panel 680 x 420 at scale >= 0.84; phone 380 wide, > 475 tall). STAGE: the svg stage height. */
export const CAST_SIZE = { WIDTH: 680, HEIGHT: 420, STAGE: 396, PORTRAIT_WIDTH: 380, PORTRAIT_HEIGHT: 520, PORTRAIT_STAGE: 496 };
/** Design text px (>= 14 px rendered at scale 0.55). */
export const TEXT = { letter: 28, chip: 26, small: 22, status: 24 };
/** Ink line weights: outline, hidden (dashed), a lit measure, thin (grid, piece cuts). */
export const INK_W = { line: 3, hidden: 2.5, lit: 5, thin: 1.5 };
export const DIM = 0.3;
export const DASH = '9 7';
/** Default depth tilt: round solids 0.3 (the book's flat base ellipse), cuboids 0.45. */
export const TILT = { round: 0.3, box: 0.45 };

const RAD = Math.PI / 180;
const INK = 'var(--sim-label)', PENCIL = 'var(--sim-label-muted)';
const f1 = (v) => v.toFixed(1);
const ser = (n) => `var(--sim-series-${n})`;
const col = (t, d = INK) => (t == null ? d : typeof t === 'number' ? ser(t) : /^(var|color-mix)\(/.test(t) ? t : `var(--sim-${t})`);
const mix = (n, pct) => `color-mix(in srgb, ${ser(n)} ${pct}%, var(--sim-bg-surface))`;
/** Flat fills: skin / skinSide (second tone), filling / fillingSide, skinPiece (alternate thin pieces). */
export const FILL = {
  skin: mix(ROLE.skin, 26), skinSide: mix(ROLE.skin, 42),
  filling: mix(ROLE.filling, 22), fillingSide: mix(ROLE.filling, 36),
};
const fillOf = (f, side) => (f === 'filling' ? (side ? FILL.fillingSide : FILL.filling) : f === 'skin' || f === true ? (side ? FILL.skinSide : FILL.skin) : f ? f : 'none');
const one = (v) => { const s = (Math.round(v * 10) / 10).toFixed(1); return s.endsWith('.0') ? s.slice(0, -2) : s; };

/** "6", "6.4" (one decimal, trimmed). */
export const numText = (v) => one(v);
/** "6 cm", "6.4 m". */
export const unitText = (v, unit = 'cm') => `${one(v)} ${unit}`;
/** "216" + degree sign (whole degrees, as a protractor reads). */
export const degText = (v) => `${Math.round(v)}\u00b0`;
export const PI_CH = '\u03c0', THETA_CH = '\u03b8';

export const SOLID_CAST_CSS = `
[data-sim-paper] .sl-backdrop.svs { background-color: var(--sim-bg-surface); background-image: none; }
[data-sim-paper] .sl-backdrop.svs::before, [data-sim-paper] .sl-backdrop.svs::after { display: none; }
svg .sc-pop { transform-box: fill-box; transform-origin: center; animation: sc-pop 0.45s var(--look-spring-soft, ease-out) both; animation-delay: var(--d, 0s); }
@keyframes sc-pop { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: none; } }
svg .sc-fade { animation: sc-fade 0.5s ease both; animation-delay: var(--d, 0s); }
@keyframes sc-fade { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { svg .sc-pop, svg .sc-fade { animation: none; } }
.sc-step { position: absolute; translate: -50% -50%; display: flex; align-items: center; gap: 4px; white-space: nowrap;
  padding: 3px; border-radius: 999px; background: var(--sim-bg-surface); border: 2.5px solid var(--sc-tone, var(--sim-label-muted)); }
.sc-val { min-width: 70px; padding: 0 2px; text-align: center; font: 800 23px/1.1 var(--sim-font-display, var(--sim-font)); color: var(--sim-label); }
.sc-val i { color: var(--sc-tone, var(--sim-label)); font-style: italic; }
.sc-btn { box-sizing: border-box; min-width: 54px; min-height: 54px; padding: 4px 12px; cursor: pointer; border-radius: 999px; touch-action: manipulation;
  font: 800 26px/1 var(--sim-font-display, var(--sim-font)); background: var(--sim-bg-surface); color: var(--sim-label);
  border: 2.5px solid var(--sim-label-muted); box-shadow: 0 calc(3px * var(--look-lip, 1)) 0 var(--sim-label-muted); }
.sc-btn:disabled { opacity: 0.35; cursor: default; box-shadow: none; }
.sc-btn:active:not(:disabled) { transform: translateY(3px); box-shadow: none; }
.sc-btn:focus-visible { outline: 3px solid var(--sim-accent); outline-offset: 3px; }
.sc-play { position: absolute; translate: -50% -50%; padding: 6px 20px; white-space: nowrap; font-size: 23px;
  border-color: var(--sim-series-8); box-shadow: 0 calc(3px * var(--look-lip, 1)) 0 var(--sim-series-8); }
.sc-play.sc-tight { padding: 6px 12px; font-size: 21px; }
.sc-step.sc-tight { gap: 1px; padding: 1px; }
.sc-step.sc-tight .sc-val { min-width: 50px; font-size: 21px; }
.sc-step.sc-flow, .sc-play.sc-flow { position: static; translate: none; flex: none; }
`;

// -- Woven controls (DOM, for the over layer of an SvgScene) -----------------------------------------------------

const attrs = (o) => (o.narr ? ` data-narr="${esc(o.narr)}"` : '');
/**
 * A stepper pill centred at (at.x, at.y): minus / value / plus. Each button is 54 x 54 design px or more (>= 44 rendered
 * down to scale 0.82). Buttons carry class "sv-hit sc-btn" and data-act act + '-' / act + '+'; handle them with one click
 * listener on this.root. @opts act (required), label (HTML, escape values yourself; default the value), value, min, max
 * (the end button disables), tone (series number of the pill rim and the italic letter), names [minus, plus] (aria-labels), narr,
 * tight (value 50 px: pill about 167 px), flow (laid out in DOM flow inside the caller's row: no absolute position; at ignored)
 */
export function stepperHtml(at, o) {
  const v = o.value, dn = o.min != null && v <= o.min, up = o.max != null && v >= o.max, nm = o.names ?? [`${o.act} smaller`, `${o.act} larger`];
  const tone = o.tone != null ? `;--sc-tone:${col(o.tone)}` : '', pos = o.flow ? '' : `left:${f1(at.x)}px;top:${f1(at.y)}px`;
  return `<div class="sc-step${o.tight ? ' sc-tight' : ''}${o.flow ? ' sc-flow' : ''}" style="${pos}${tone}"${attrs(o)}>`
    + `<button type="button" class="sv-hit sc-btn" data-act="${esc(o.act)}-" aria-label="${esc(nm[0])}"${dn ? ' disabled' : ''}>\u2212</button>`
    + `<span class="sc-val">${o.label ?? esc(String(v))}</span>`
    + `<button type="button" class="sv-hit sc-btn" data-act="${esc(o.act)}+" aria-label="${esc(nm[1])}"${up ? ' disabled' : ''}>+</button></div>`;
}

/** A play / replay button centred at (at.x, at.y), 54 design px tall. Positioned with the CSS translate property, so the
 * press dip (transform) never moves it off the pointer. @opts act (data-act, required), disabled, narr, tight (smaller padding + 21 px), flow (DOM flow, no absolute position) */
export function playHtml(at, text, o) {
  const pos = o.flow ? '' : ` style="left:${f1(at.x)}px;top:${f1(at.y)}px"`;
  return `<button type="button" class="sv-hit sc-btn sc-play${o.tight ? ' sc-tight' : ''}${o.flow ? ' sc-flow' : ''}" data-act="${esc(o.act)}"${pos}${attrs(o)}${o.disabled ? ' disabled' : ''}>${esc(text)}</button>`;
}

// -- Groups, paper, text -------------------------------------------------------------------------------------

/** Wrap markup in a data-narr group. o.dim, o.cls + o.delay (arrival class on an inner group, so a dim holds). */
export function narr(id, svg, o = {}) {
  const inner = o.cls ? `<g class="${o.cls}"${o.delay != null ? ` style="--d:${o.delay}s"` : ''}>${svg}</g>` : svg;
  const at = [];
  if (id) at.push(`data-narr="${esc(id)}"`);
  if (o.dim) at.push(`style="opacity:${DIM}"`);
  return at.length ? `<g ${at.join(' ')}>${inner}</g>` : `<g>${inner}</g>`;
}

/** Light some parts, dim the rest. parts: [{ id, svg }]; ids: [ids] | id | null (null: all lit). */
export function lit(parts, ids) {
  const on = ids == null ? null : [].concat(ids);
  return parts.filter((p) => p.svg).map((p) => narr(p.id, p.svg, { dim: on != null && !on.includes(p.id) && !on.includes(p.key), cls: p.cls, delay: p.delay })).join('');
}

/** The stage of the paint in progress (set by paper(st), which every scene draws first): chips clamp inside it unless o.within === false. */
let STAGE = null;
const within0 = (o) => (o.within === false ? null : o.within ?? STAGE);
/** Plain paper under the whole stage (draw first; also sets the stage chips are kept inside). */
export function paper(st) {
  STAGE = { W: st.W, H: st.H };
  return `<rect x="0" y="0" width="${st.W}" height="${st.H}" style="fill:var(--sim-bg-surface)"/>`;
}

/** Graph paper over a box (only under a net or unrolled shape measured in squares): one square = unitPx. @opts x0, y0 (grid origin, default box corner), major (every n squares bolder, 0 = none) */
export function graphPaper(box, unitPx, o = {}) {
  const x0 = o.x0 ?? box.x, y0 = o.y0 ?? box.y, major = o.major ?? 0;
  let thin = '', bold = '';
  const i0 = Math.ceil((box.x - x0) / unitPx), i1 = Math.floor((box.x + box.w - x0) / unitPx);
  for (let i = i0; i <= i1; i++) { const x = f1(x0 + i * unitPx), s = `M${x} ${f1(box.y)}V${f1(box.y + box.h)}`; if (major && i % major === 0) bold += s; else thin += s; }
  const j0 = Math.ceil((box.y - y0) / unitPx), j1 = Math.floor((box.y + box.h - y0) / unitPx);
  for (let j = j0; j <= j1; j++) { const y = f1(y0 + j * unitPx), s = `M${f1(box.x)} ${y}H${f1(box.x + box.w)}`; if (major && j % major === 0) bold += s; else thin += s; }
  return `<path d="${thin}" style="fill:none;stroke:${PENCIL};stroke-width:1;opacity:0.35"/>` + (bold ? `<path d="${bold}" style="fill:none;stroke:${PENCIL};stroke-width:1.6;opacity:0.5"/>` : '');
}

/** A book letter (l, h, r, O, theta) centred at the point given, paper halo. @opts size (TEXT.letter), tone, italic (true for one lower-case letter) */
export function letter(at, text, o = {}) {
  const it = o.italic ?? /^[a-z]$/.test(text);
  const svg = letterSvg(at.x, at.y, text, { size: o.size ?? TEXT.letter, tone: o.tone == null ? undefined : col(o.tone), halo: 'paper' });
  return it ? svg.replace('style="', 'style="font-style:italic;') : svg;
}

/** A point dot. @opts r (5.5), tone */
export function dot(P, o = {}) {
  return `<circle cx="${f1(P.x)}" cy="${f1(P.y)}" r="${o.r ?? 5.5}" style="fill:${col(o.tone)};stroke:var(--sim-bg-surface);stroke-width:2"/>`;
}

/** A segment. @opts tone, width (INK_W.line), dash (true: DASH, or a string) */
export function segSvg(P, Q, o = {}) {
  const dash = o.dash ? `stroke-dasharray:${typeof o.dash === 'string' ? o.dash : DASH};` : '';
  return `<line x1="${f1(P.x)}" y1="${f1(P.y)}" x2="${f1(Q.x)}" y2="${f1(Q.y)}" style="fill:none;stroke:${col(o.tone)};stroke-width:${o.width ?? INK_W.line};stroke-linecap:round;${dash}"/>`;
}

/** Text width estimate: measured display text is about 0.62 em per glyph. */
export const TEXT_EM = 0.62;
const estW = (t, size, em = TEXT_EM) => [...String(t)].length * size * em;
/** The box a chipSvg pill takes: { x, y, w, h } (x, y its top-left). @opts size, em */
export function chipBox(x, y, text, o = {}) {
  const size = o.size ?? TEXT.chip, w = estW(text, size, o.em) + size * 0.9 + 6, h = size * 1.45;
  return { x: x - w / 2, y: y - h / 2, w, h };
}
/** A pill's text size shrunk (not below 18) so the pill fits the width of within (12 px margins). */
function fitSize(text, size, within, em) {
  const W = within ? within.w ?? within.W : 0, pill = (z) => estW(text, z, em) + z * 0.9 + 6;
  if (!W || pill(size) <= W - 24) return size;
  return Math.max(18, Math.floor((size * (W - 24)) / pill(size)));
}
/** Centre (x, y) of a w x h box moved inside within ({ x, y, w, h } or a stage { W, H }) with margin m (12). */
export function clampIn(x, y, w, h, within, m = 12) {
  if (!within) return { x, y };
  const X0 = within.x ?? 0, Y0 = within.y ?? 0, W = within.w ?? within.W, H = within.h ?? within.H;
  const cl = (v, a, b) => (a > b ? (a + b) / 2 : Math.max(a, Math.min(b, v)));
  return { x: cl(x, X0 + m + w / 2, X0 + W - m - w / 2), y: cl(y, Y0 + m + h / 2, Y0 + H - m - h / 2) };
}

/** A readout pill centred at (x, y). @opts size (TEXT.chip), tone (rim), em (TEXT_EM), within (box or stage: clamp the pill inside, 12 px margin), narr, dim */
export function chipSvg(x, y, text, o = {}) {
  const size = fitSize(text, o.size ?? TEXT.chip, within0(o), o.em), b0 = chipBox(x, y, text, { ...o, size }), w = b0.w, h = b0.h;
  ({ x, y } = clampIn(x, y, w, h, within0(o)));
  const svg = `<rect x="${f1(x - w / 2)}" y="${f1(y - h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(h / 2)}" style="fill:var(--sim-bg-surface);stroke:${col(o.tone, PENCIL)};stroke-width:2.5"/>`
    + `<text x="${f1(x)}" y="${f1(y + size * 0.36)}" text-anchor="middle" style="fill:var(--sim-label);font-size:${size}px;font-family:var(--sim-font-display, var(--sim-font))">${esc(text)}</text>`;
  return o.narr || o.dim ? narr(o.narr, svg, o) : svg;
}

/** A length chip beside PQ, off the line. Text computed: |PQ| / k + unit, unless o.text. @opts k (px per unit, required without text), unit ('cm'), text, tone, away (point to keep off), side, t, gap, size, em, within (clamp inside, 12 px margin), narr, dim. Returns { svg, box } */
export function lengthChip(P, Q, o = {}) {
  const text = o.text ?? unitText(Math.hypot(Q.x - P.x, Q.y - P.y) / o.k, o.unit);
  const size = fitSize(text, o.size ?? TEXT.chip, within0(o), o.em), w = estW(text, size, o.em) + size * 0.9 + 6, h = size * 1.45;
  const L = Math.hypot(Q.x - P.x, Q.y - P.y) || 1, t = o.t ?? 0.5, mx = P.x + (Q.x - P.x) * t, my = P.y + (Q.y - P.y) * t;
  let nx = -(Q.y - P.y) / L, ny = (Q.x - P.x) / L;
  if (o.side != null ? o.side < 0 : (o.away && (mx - o.away.x) * nx + (my - o.away.y) * ny < 0)) { nx = -nx; ny = -ny; }
  const reach = Math.abs(nx) * w / 2 + Math.abs(ny) * h / 2 + (o.gap ?? 8);
  const c = clampIn(mx + nx * reach, my + ny * reach, w, h, within0(o)), tone = col(o.tone, INK);
  const svg = `<rect x="${f1(c.x - w / 2)}" y="${f1(c.y - h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(h / 2)}" style="fill:var(--sim-bg-surface);stroke:${tone};stroke-width:2.5"/>`
    + `<text x="${f1(c.x)}" y="${f1(c.y + size * 0.36)}" text-anchor="middle" style="fill:var(--sim-label);font-size:${size}px;font-family:var(--sim-font-display, var(--sim-font))">${esc(text)}</text>`;
  return { svg: o.narr || o.dim ? narr(o.narr, svg, o) : svg, box: { x: c.x - w / 2, y: c.y - h / 2, w, h } };
}

/** Status (state words) centred at the stage foot: one line (shrunk down to TEXT.small 22 px if that fits), or two (split at the comma or semicolon nearest the middle) when
 * one would not fit st.W - 24; then down to 20 px. Keep the foot free: statusFoot(st, text). @opts size (TEXT.status), tone, narr ('status') */
export function statusSvg(st, text, o = {}) {
  const { lines, size } = statusLines(st, text, o.size);
  const y1 = o.y ?? st.H - size * 0.75;
  const t = lines.map((ln, i) => `<text x="${f1(o.x ?? st.W / 2)}" y="${f1(y1 - (lines.length - 1 - i) * size * 1.2)}" text-anchor="middle" style="fill:${col(o.tone, INK)};font-size:${size}px;font-family:var(--sim-font-display, var(--sim-font))">${esc(ln)}</text>`).join('');
  return narr(o.narr ?? 'status', t, o);
}
function statusLines(st, text, size0 = TEXT.status) {
  const room = st.W - 24;
  if (estW(text, size0) <= room) return { lines: [text], size: size0 };
  if (estW(text, TEXT.small) <= room) return { lines: [text], size: Math.floor((size0 * room) / estW(text, size0)) };
  const cuts = [...text.matchAll(/[,;] /g)].map((m) => m.index + 1);
  let lines = [text];
  if (cuts.length) { const c = cuts.sort((a, b) => Math.abs(a - text.length / 2) - Math.abs(b - text.length / 2))[0]; lines = [text.slice(0, c), text.slice(c + 1)]; }
  const wMax = Math.max(...lines.map((l) => estW(l, size0)));
  return { lines, size: Math.max(20, Math.min(size0, Math.floor((size0 * room) / wMax))) };
}
/** Px to keep free under the figure for statusSvg(st, text). */
export function statusFoot(st, text, size) {
  const r = statusLines(st, text, size);
  return Math.ceil(r.size * (0.75 + 1.2 * (r.lines.length - 1)) + r.size * 0.9 + 8);
}

// -- The projection --------------------------------------------------------------------------------------------

/** World [X, Y, Z] (Z up, Y toward you) -> stage { x, y } under view v { cx, cy, k, tilt, rot }. */
export function proj(v, [X, Y, Z]) {
  const c = Math.cos(v.rot * RAD), s = Math.sin(v.rot * RAD), Xr = X * c - Y * s, Yr = X * s + Y * c;
  return { x: v.cx + v.k * Xr, y: v.cy - v.k * Z + v.k * v.tilt * Yr };
}

/** A view that fits world points pts in box (centred), or at a fixed scale o.k. @opts k, tilt, rot (0), pad (44), maxK, anchor { world [X, Y, Z], at { x, y } } (pin that point there; use with k) */
export function fitView(box, pts, o = {}) {
  const u = { cx: 0, cy: 0, k: 1, tilt: o.tilt ?? TILT.round, rot: o.rot ?? 0 }, q = pts.map((p) => proj(u, p));
  const xs = q.map((p) => p.x), ys = q.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = o.pad ?? 44;
  const k = o.k ?? Math.min((box.w - 2 * pad) / Math.max(1e-6, x1 - x0), (box.h - 2 * pad) / Math.max(1e-6, y1 - y0), o.maxK ?? Infinity);
  if (o.anchor) { const q = proj({ ...u, k }, o.anchor.world); return { ...u, k, cx: o.anchor.at.x - q.x, cy: o.anchor.at.y - q.y }; }
  return { ...u, k, cx: box.x + box.w / 2 - k * (x0 + x1) / 2, cy: box.y + box.h / 2 - k * (y0 + y1) / 2 };
}

/** The ellipse of a horizontal circle (radius r, height z) about the axis: { x, y, rx, ry }. */
export function ringOf(v, r, z = 0) {
  const c = proj(v, [0, 0, z]);
  return { x: c.x, y: c.y, rx: v.k * r, ry: v.k * r * v.tilt };
}

/** Right-angle mark at world point O3 between world directions u3 and w3, drawn in projection (true 90 in 3D). @opts size (px, 17), tone */
export function mark3(v, O3, u3, w3, o = {}) {
  const s = (o.size ?? 17) / v.k, n = (a) => { const L = Math.hypot(...a) || 1; return a.map((c) => (c / L) * s); };
  const a = n(u3), b = n(w3), add = (p, q) => p.map((c, i) => c + q[i]);
  const P1 = proj(v, add(O3, a)), P2 = proj(v, add(add(O3, a), b)), P3 = proj(v, add(O3, b));
  return `<path d="M${f1(P1.x)} ${f1(P1.y)}L${f1(P2.x)} ${f1(P2.y)}L${f1(P3.x)} ${f1(P3.y)}" style="fill:none;stroke:${col(o.tone)};stroke-width:2.5;stroke-linejoin:round"/>`;
}

const arcTo = (e, a, b) => ellipseArcD(e, a, b).replace(/^M[^A]*/, '');
const ids = (o, def) => { const p = o.prefix ?? ''; const m = { ...def, ...(o.ids ?? {}) }; for (const k of Object.keys(m)) m[k] = m[k] ? p + m[k] : ''; return m; };
const away = (P, C, d) => { const L = Math.hypot(P.x - C.x, P.y - C.y) || 1; return { x: P.x + ((P.x - C.x) / L) * d, y: P.y + ((P.y - C.y) / L) * d }; };
const mid = (P, Q, t = 0.5) => ({ x: P.x + (Q.x - P.x) * t, y: P.y + (Q.y - P.y) * t });
/** A point beside segment PQ at t, d px off it, on the side away from point C. */
export function besideSpot(P, Q, C, d = 26, t = 0.5) {
  const M = mid(P, Q, t), L = Math.hypot(Q.x - P.x, Q.y - P.y) || 1;
  let nx = -(Q.y - P.y) / L, ny = (Q.x - P.x) / L;
  if ((M.x - C.x) * nx + (M.y - C.y) * ny < 0) { nx = -nx; ny = -ny; }
  return { x: M.x + nx * d, y: M.y + ny * d };
}

// -- Cone ------------------------------------------------------------------------------------------------------

/** The arithmetic, stated as geometry (promoted from ConeDraw / ConeNetScene). */
export const slantOf = (h, r) => Math.sqrt(h * h + r * r);
export const heightOf = (l, r) => (l > r ? Math.sqrt(l * l - r * r) : 0);
export const thetaOf = (r, l) => (l > r ? (360 * r) / l : 0);
export const arcLen = (theta, l) => (theta / 360) * 2 * Math.PI * l;
export const circLen = (r) => 2 * Math.PI * r;
/** Paper of radius l cut to angle theta, wrapped on a base of radius r: { kind: 'closed' | 'gap' | 'overlap' | 'toosmall', arc, target, need, sweep }. */
export function verdictOf({ l, theta, r, tolDeg = 2 }) {
  const arc = arcLen(theta, l), target = circLen(r), need = (360 * r) / l, sweep = r > 0 ? (theta * l) / r : 0;
  const kind = l <= r ? 'toosmall' : Math.abs(theta - need) <= tolDeg ? 'closed' : theta < need ? 'gap' : 'overlap';
  return { kind, arc, target, need, sweep };
}

/**
 * A right circular cone sized to fill box (or at scale o.k). @opts r (3), h (4), k, tilt (TILT.round), pad (44), apexAt ({ x, y }: pin the apex; use with k)
 * Returns g { kind, v, k, r, h, l, O, A (apex), E (base ellipse), T [left, right tangent points], R / Lf (rim ends), rim(deg) }.
 */
export function coneFor(box, o = {}) {
  const r = o.r ?? 3, h = o.h ?? 4;
  const v = fitView(box, [[-r, 0, 0], [r, 0, 0], [0, -r, 0], [0, r, 0], [0, 0, h]], o.apexAt ? { ...o, anchor: { world: [0, 0, h], at: o.apexAt } } : o);
  const E = ringOf(v, r), A = proj(v, [0, 0, h]), T = ellipseTangents(A, E) ?? [ellipseAt(E, 180), ellipseAt(E, 0)];
  T.sort((a, b) => a.x - b.x);
  return { kind: 'cone', v, k: v.k, r, h, l: slantOf(h, r), O: { x: E.x, y: E.y }, A, E, T, R: ellipseAt(E, 0), Lf: ellipseAt(E, 180), rim: (deg) => ellipseAt(E, deg) };
}

/** The visible-surface outline of a cone (apex, tangent lines, front rim): path d. */
export function coneSurfaceD(g) {
  const [T0, T1] = g.T;
  return `M${f1(g.A.x)} ${f1(g.A.y)}L${f1(T1.x)} ${f1(T1.y)}${arcTo(g.E, T1.deg, T0.deg)}Z`;
}

/**
 * The cone as Fig 14.8: skin on the curved surface, base rim (back half dashed between the tangent points), slant
 * lines to the tangent points, h dashed O to apex with a right-angle mark at O, r from O to the rim, l from the apex
 * to the same rim point (true length l * k). Each part its own narr group (ids below, o.prefix before each).
 * @opts skin (true | 'filling' | false), h, r, l, O, mark, letters (all true), names { h, r, l, O }, lit (ids or keys),
 * ids { surface 'surface', base 'base', h 'h', r 'r', l 'l', O 'O', mark 'mark' }, prefix, tones { h, r, l }
 */
export function coneSvg(g, o = {}) {
  const id = ids(o, { surface: 'surface', base: 'base', h: 'h', r: 'r', l: 'l', O: 'O', mark: 'mark' });
  const nm = { h: 'h', r: 'r', l: 'l', O: 'O', ...(o.names ?? {}) }, tn = { h: ROLE.h, r: ROLE.r, l: ROLE.l, ...(o.tones ?? {}) };
  const L = o.letters !== false, [T0, T1] = g.T, parts = [];
  const sk = o.skin === undefined ? true : o.skin;
  parts.push({ key: 'surface', id: id.surface, svg: (sk ? `<path d="${coneSurfaceD(g)}" style="fill:${fillOf(sk)};stroke:none"/>` : '')
    + `<path d="M${f1(T0.x)} ${f1(T0.y)}L${f1(g.A.x)} ${f1(g.A.y)}L${f1(T1.x)} ${f1(T1.y)}" style="fill:none;stroke:${INK};stroke-width:${INK_W.line};stroke-linejoin:round;stroke-linecap:round"/>` });
  parts.push({ key: 'base', id: id.base, svg: ellipseRimSvg(g.E, { hidden: [T0.deg, T1.deg], width: INK_W.line, dash: DASH }) });
  if (o.h !== false) parts.push({ key: 'h', id: id.h, svg: segSvg(g.O, g.A, { tone: tn.h, width: INK_W.line, dash: true }) + (L ? letter({ x: g.O.x - 22, y: mid(g.O, g.A, 0.55).y }, nm.h) : '') });
  if (o.r !== false) parts.push({ key: 'r', id: id.r, svg: segSvg(g.O, g.R, { tone: tn.r, width: INK_W.line + 0.5 }) + (L ? letter({ x: mid(g.O, g.R).x, y: g.O.y - 20 }, nm.r) : '') });
  if (o.l !== false) parts.push({ key: 'l', id: id.l, svg: segSvg(g.A, g.R, { tone: tn.l, width: INK_W.line + 0.5 }) + (L ? letter(besideSpot(g.A, g.R, g.O, 24, 0.45), nm.l) : '') });
  if (o.mark !== false && o.h !== false && o.r !== false) parts.push({ key: 'mark', id: id.mark, svg: mark3(g.v, [0, 0, 0], [0, 0, 1], [1, 0, 0]) });
  if (o.O !== false) parts.push({ key: 'O', id: id.O, svg: dot(g.O) + (L ? letter({ x: g.O.x - 20, y: g.O.y + 22 }, nm.O) : '') });
  return lit(parts, o.lit);
}

/**
 * The right triangle (legs h and r, hypotenuse l) turned by phi degrees about the h axis, plus the base arc it has
 * swept so far (front part solid, back part dashed). phi 0: r points right; it turns toward you first. phi >= 360:
 * the whole rim (draw coneSvg for the cone). @opts letters, lit, prefix, ids { tri 'tri', h, r, l, swept 'swept', mark }, skin (true)
 */
export function turnSvg(g, phi, o = {}) {
  const id = ids(o, { tri: 'tri', h: 'h', r: 'r', l: 'l', swept: 'swept', mark: 'mark' });
  const L = o.letters !== false, a = ((phi % 360) + 360) % 360, full = phi >= 360;
  const P3 = [g.r * Math.cos(phi * RAD), g.r * Math.sin(phi * RAD), 0], P = proj(g.v, P3), [T0, T1] = g.T, parts = [];
  // swept rim: split into the visible span (T1 -> T0 clockwise through the front) and the hidden one.
  let swept = '';
  if (phi > 0.5) {
    const end = full ? 360 : a;
    const vis = (deg) => { const d = ((deg - T1.deg) % 360 + 360) % 360; return d <= ((T0.deg - T1.deg) % 360 + 360) % 360; };
    const steps = Math.max(2, Math.ceil(end / 3)), pts = [];
    for (let i = 0; i <= steps; i++) pts.push((end * i) / steps);
    let run = [pts[0]], cur = vis(pts[0]);
    const flush = () => { if (run.length > 1) swept += `<path d="${run.map((d, i) => { const q = ellipseAt(g.E, d); return `${i ? 'L' : 'M'}${f1(q.x)} ${f1(q.y)}`; }).join('')}" style="fill:none;stroke:${col(ROLE.skin)};stroke-width:${INK_W.lit};stroke-linecap:round;${cur ? '' : `stroke-dasharray:${DASH};opacity:0.8;`}"/>`; };
    for (let i = 1; i < pts.length; i++) {
      const vi = vis(pts[i]);
      if (vi !== cur) { run.push(pts[i]); flush(); run = [pts[i]]; cur = vi; } else run.push(pts[i]);
    }
    flush();
  }
  parts.push({ key: 'swept', id: id.swept, svg: swept });
  const sk = o.skin === undefined ? true : o.skin;
  parts.push({ key: 'tri', id: id.tri, svg: `<path d="M${f1(g.O.x)} ${f1(g.O.y)}L${f1(g.A.x)} ${f1(g.A.y)}L${f1(P.x)} ${f1(P.y)}Z" style="fill:${sk ? fillOf(sk, true) : 'none'};stroke:none;opacity:0.9"/>` });
  parts.push({ key: 'h', id: id.h, svg: segSvg(g.O, g.A, { tone: ROLE.h, width: INK_W.line + 0.5 }) + (L ? letter(besideSpot(g.O, g.A, Math.abs(P.x - g.O.x) < 4 ? { x: g.O.x - 1, y: g.O.y } : P, 22, 0.55), 'h') : '') });
  parts.push({ key: 'r', id: id.r, svg: segSvg(g.O, P, { tone: ROLE.r, width: INK_W.line + 0.5 }) + (L ? letter(besideSpot(g.O, P, g.A, 20), 'r') : '') });
  parts.push({ key: 'l', id: id.l, svg: segSvg(g.A, P, { tone: ROLE.l, width: INK_W.line + 0.5 }) + (L ? letter(besideSpot(g.A, P, g.O, 24, 0.45), 'l') : '') });
  parts.push({ key: 'mark', id: id.mark, svg: mark3(g.v, [0, 0, 0], [0, 0, 1], P3) });
  return lit(parts, o.lit) + dot(g.O, { r: 4.5 });
}

// -- Cylinder ----------------------------------------------------------------------------------------------------

/** A right circular cylinder sized to fill box. @opts r (2), h (4), k, tilt, pad, lean (units: an oblique cylinder, top centre moved lean along x; slant sides tangent to both ellipses). Returns g { kind, v, k, r, h, lean, Eb, Et, Ob, Ot, Rb, Rt, Lb, Lt (tangent points), hid, F (foot of h under Ot, lean only) }. */
export function cylinderFor(box, o = {}) {
  const r = o.r ?? 2, h = o.h ?? 4, lean = o.lean ?? 0;
  const v = fitView(box, [[-r, 0, 0], [r, 0, 0], [0, -r, 0], [0, r, 0], [lean, r, h], [lean, -r, h], [lean - r, 0, h], [lean + r, 0, h], ...(o.extra ?? [])], o);
  const Eb = ringOf(v, r, 0), Et = { ...ringOf(v, r, h), ...proj(v, [lean, 0, h]) };
  let tR = 0;
  if (lean) { tR = Math.atan2(-Eb.ry * (Et.x - Eb.x), Eb.rx * (Et.y - Eb.y)) / RAD; if (Math.cos(tR * RAD) < 0) tR += 180; }
  const g = { kind: 'cylinder', v, k: v.k, r, h, lean, Eb, Et, Ob: { x: Eb.x, y: Eb.y }, Ot: { x: Et.x, y: Et.y }, Rb: ellipseAt(Eb, tR), Rt: ellipseAt(Et, tR), Lb: ellipseAt(Eb, tR + 180), Lt: ellipseAt(Et, tR + 180) };
  if (lean) { g.hid = [tR + 180, tR + 360]; g.F = proj(v, [lean, 0, 0]); }
  return g;
}

/**
 * Cylinder: curved surface (skin), top end (lighter), rims (bottom back half dashed), h as the dashed axis, r on the
 * top end. @opts fill ('skin' | 'filling' | false), ends (2 / true: closed both, top tinted; 1: base only, the top an open
 * rim drawn whole, untinted; 0: open both; false: untinted top), level (0..1: filling up to level x h, ids level +
 * levelline), h, r, O (false: no centre dots), letters, lit, prefix, ids { curved 'curved', top 'top', base 'base', h 'h',
 * r 'r', O 'O', axis 'axis', level, levelline }. Lean (cylinderFor o.lean): h is the vertical height (Ot down to the base
 * plane, dashed, right-angle mark), axis the dashed slant axis Ob to Ot.
 */
export function cylinderSvg(g, o = {}) {
  const id = ids(o, { curved: 'curved', top: 'top', base: 'base', h: 'h', r: 'r', O: 'O', level: 'level', levelline: 'levelline' }), L = o.letters !== false, f = o.fill ?? 'skin', parts = [];
  const side = `M${f1(g.Lt.x)} ${f1(g.Lt.y)}L${f1(g.Lb.x)} ${f1(g.Lb.y)}A${f1(g.Eb.rx)} ${f1(g.Eb.ry)} 0 0 0 ${f1(g.Rb.x)} ${f1(g.Rb.y)}L${f1(g.Rt.x)} ${f1(g.Rt.y)}A${f1(g.Et.rx)} ${f1(g.Et.ry)} 0 0 1 ${f1(g.Lt.x)} ${f1(g.Lt.y)}Z`;
  parts.push({ key: 'curved', id: id.curved, svg: (f ? `<path d="${side}" style="fill:${fillOf(f, true)};stroke:none"/>` : '')
    + segSvg(g.Lt, g.Lb) + segSvg(g.Rt, g.Rb) });
  if (o.level != null && o.level > 0) {
    // the filling up to level x h: its body (filling, second tone) and its flat top (filling); the level line front solid, back dashed
    const q = Math.min(1, o.level), El = ringOf(g.v, g.r, g.h * q), Ll = ellipseAt(El, 180), Rl = ellipseAt(El, 0);
    const body = `M${f1(Ll.x)} ${f1(Ll.y)}L${f1(g.Lb.x)} ${f1(g.Lb.y)}A${f1(g.Eb.rx)} ${f1(g.Eb.ry)} 0 0 0 ${f1(g.Rb.x)} ${f1(g.Rb.y)}L${f1(Rl.x)} ${f1(Rl.y)}A${f1(El.rx)} ${f1(El.ry)} 0 0 1 ${f1(Ll.x)} ${f1(Ll.y)}Z`;
    parts.push({ key: 'level', id: id.level, svg: `<path d="${body}" style="fill:${FILL.fillingSide};stroke:none"/>`
      + `<ellipse cx="${f1(El.x)}" cy="${f1(El.y)}" rx="${f1(El.rx)}" ry="${f1(El.ry)}" style="fill:${FILL.filling};stroke:none"/>` });
    parts.push({ key: 'levelline', id: id.levelline, svg: ellipseRimSvg(El, { hidden: [180, 360], width: INK_W.line, dash: DASH, tone: ser(ROLE.filling) }) });
    g.El = El;
  }
  const closedTop = !(o.ends === 0 || o.ends === 1 || o.ends === false);
  parts.push({ key: 'base', id: id.base, svg: ellipseRimSvg(g.Eb, { hidden: g.hid ?? [180, 360], width: INK_W.line, dash: DASH }) });
  parts.push({ key: 'top', id: id.top, svg: `<ellipse cx="${f1(g.Et.x)}" cy="${f1(g.Et.y)}" rx="${f1(g.Et.rx)}" ry="${f1(g.Et.ry)}" style="fill:${f && closedTop ? fillOf(f) : 'none'};stroke:${INK};stroke-width:${INK_W.line}"/>` });
  if (g.lean) {
    parts.push({ key: 'axis', id: ids(o, { axis: 'axis' }).axis, svg: segSvg(g.Ob, g.Ot, { tone: PENCIL, width: INK_W.hidden, dash: true }) });
    if (o.h !== false) parts.push({ key: 'h', id: id.h, svg: segSvg(g.Ot, g.F, { tone: ROLE.h, dash: true }) + mark3(g.v, [g.lean, 0, 0], [0, 0, 1], [-Math.sign(g.lean), 0, 0])
      + (L ? letter({ x: g.F.x + 20 * Math.sign(g.lean), y: mid(g.F, g.Ot).y }, 'h') : '') });
  } else if (o.h !== false) parts.push({ key: 'h', id: id.h, svg: segSvg(g.Ob, g.Ot, { tone: ROLE.h, dash: true }) + (L ? letter({ x: g.Ob.x - 20, y: mid(g.Ob, g.Ot).y }, 'h') : '') });
  if (o.r !== false) parts.push({ key: 'r', id: id.r, svg: segSvg(g.Ot, g.Rt, { tone: ROLE.r, width: INK_W.line + 0.5 }) + (L ? letter({ x: mid(g.Ot, g.Rt).x, y: g.Ot.y - g.Et.ry - 18 }, 'r') : '') });
  if (o.O !== false) parts.push({ key: 'O', id: id.O, svg: dot(g.Ot, { r: 4.5 }) + (o.h !== false || g.lean ? dot(g.Ob, { r: 4.5 }) : '') });
  return lit(parts, o.lit);
}

// -- Polyhedra: cuboid, cube, square pyramid -------------------------------------------------------------------------

const sub = (a, b) => a.map((c, i) => c - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const turn = (v, [X, Y, Z]) => { const c = Math.cos(v.rot * RAD), s = Math.sin(v.rot * RAD); return [X * c - Y * s, X * s + Y * c, Z]; };
const LIGHT = [-1, 0.4, 1.4];

/** Faces of a convex polyhedron under view v: [{ i (vertex indices), n, vis, lit }]; hidden edges are those whose faces are all hidden. */
function polyFaces(v, verts, faces) {
  const cen = verts.reduce((s, p) => s.map((c, i) => c + p[i] / verts.length), [0, 0, 0]), eye = [0, 1, v.tilt];
  const out = faces.map((f) => {
    const p = f.map((i) => turn(v, verts[i]));
    let n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    const fc = p.reduce((s, q) => s.map((c, i) => c + q[i] / p.length), [0, 0, 0]);
    if (dot3(n, sub(fc, turn(v, cen))) < 0) n = n.map((c) => -c);
    const L = Math.hypot(...n) || 1;
    return { i: f, n, vis: dot3(n, eye) > 1e-9, score: dot3(n, LIGHT) / L };
  });
  const best = Math.max(...out.filter((f) => f.vis).map((f) => f.score));
  out.forEach((f) => { f.lit = f.vis && f.score >= best - 1e-6; });
  return out;
}
function polyEdges(faces) {
  const m = new Map();
  for (const f of faces) f.i.forEach((a, j) => { const b = f.i[(j + 1) % f.i.length], key = a < b ? `${a}-${b}` : `${b}-${a}`; const e = m.get(key) ?? { a: Math.min(a, b), b: Math.max(a, b), vis: false }; e.vis = e.vis || f.vis; m.set(key, e); });
  return [...m.values()];
}

/**
 * A cuboid l x w x h sized to fill box (cube: l = w = h = a). @opts l (3), w (2), h (2), k, tilt (TILT.box), rot (30), pad
 * Returns g { kind, v, k, l, w, h, verts (world), P (stage pts), faces, edges }. Vertex order: 0-3 bottom, 4-7 top.
 */
export function cuboidFor(box, o = {}) {
  const l = o.l ?? o.a ?? 3, w = o.w ?? o.a ?? 2, h = o.h ?? o.a ?? 2, x = l / 2, y = w / 2;
  const verts = [[-x, -y, 0], [x, -y, 0], [x, y, 0], [-x, y, 0], [-x, -y, h], [x, -y, h], [x, y, h], [-x, y, h]];
  const v = fitView(box, verts, { tilt: TILT.box, rot: 30, ...o });
  const names = ['bottom', 'top', 'back', 'front', 'left', 'right'];
  const faces = polyFaces(v, verts, [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [3, 2, 6, 7], [0, 3, 7, 4], [1, 2, 6, 5]]).map((f, j) => ({ ...f, name: names[j] }));
  return { kind: 'cuboid', v, k: v.k, l, w, h, verts, P: verts.map((p) => proj(v, p)), faces, edges: polyEdges(faces) };
}

/** Unit lines on a quad face (verts p0..p3 world): n1 steps along p0->p1, n2 along p1->p2. */
function faceGrid(v, q, n1, n2) {
  const lerp = (a, b, t) => a.map((c, i) => c + (b[i] - c) * t);
  let d = '';
  const ln = (A, B) => { const P = proj(v, A), Q = proj(v, B); d += `M${f1(P.x)} ${f1(P.y)}L${f1(Q.x)} ${f1(Q.y)}`; };
  for (let i = 1; i < n1; i++) ln(lerp(q[0], q[1], i / n1), lerp(q[3], q[2], i / n1));
  for (let j = 1; j < n2; j++) ln(lerp(q[1], q[2], j / n2), lerp(q[0], q[3], j / n2));
  return d;
}

/**
 * Cuboid / cube: visible faces in two flat tones (lit, side), hidden edges dashed, optional unit-cube grid on the
 * visible faces (whole-number sizes), edge letters on visible edges. @opts fill ('skin' | 'filling' | false),
 * grid (false), letters (true), names { l, w, h } (a cube: { l: 'a', w: 'a', h: 'a' }), hiddenOver (dashed hidden edges drawn over the fill), lit, prefix,
 * ids { faces: 'face-' + name (top, front, right ...), l 'l', w 'w', h 'h', hidden 'hidden' }
 */
export function cuboidSvg(g, o = {}) {
  const p = o.prefix ?? '', f = o.fill ?? 'skin', nm = { l: 'l', w: 'w', h: 'h', ...(o.names ?? {}) }, parts = [], P = g.P;
  const ctr = P.reduce((s, q) => ({ x: s.x + q.x / P.length, y: s.y + q.y / P.length }), { x: 0, y: 0 });
  const hid = { key: 'hidden', id: p + (o.ids?.hidden ?? 'hidden'), svg: g.edges.filter((e) => !e.vis).map((e) => segSvg(P[e.a], P[e.b], { width: INK_W.hidden, dash: true })).join('') };
  if (!o.hiddenOver) parts.push(hid);
  const dims = { 0: [g.l, g.w], 1: [g.l, g.w], 2: [g.l, g.h], 3: [g.l, g.h], 4: [g.w, g.h], 5: [g.w, g.h] };
  g.faces.forEach((fc, j) => {
    if (!fc.vis) return;
    const d = `M${fc.i.map((i) => `${f1(P[i].x)} ${f1(P[i].y)}`).join('L')}Z`;
    let s = `<path d="${d}" style="fill:${f ? fillOf(f, !fc.lit) : 'none'};stroke:none"/>`;
    if (o.grid) s += `<path d="${faceGrid(g.v, fc.i.map((i) => g.verts[i]), Math.round(dims[j][0]), Math.round(dims[j][1]))}" style="fill:none;stroke:${INK};stroke-width:${INK_W.thin};opacity:0.7"/>`;
    parts.push({ key: `face-${fc.name}`, id: p + (o.ids?.[fc.name] ?? `face-${fc.name}`), svg: s });
  });
  if (o.hiddenOver) parts.push(hid);
  parts.push({ key: 'edges', id: p + (o.ids?.edges ?? 'edges'), svg: g.edges.filter((e) => e.vis).map((e) => segSvg(P[e.a], P[e.b])).join('') });
  if (o.letters !== false) {
    const vis = g.edges.filter((e) => e.vis);
    const pick = (test) => vis.filter(test).sort((a, b) => (P[b.a].y + P[b.b].y) - (P[a.a].y + P[a.b].y))[0];
    const along = (e, ax) => { const d = sub(g.verts[e.b], g.verts[e.a]); return Math.abs(d[ax]) > 1e-9; };
    const el = pick((e) => along(e, 0)), ew = pick((e) => along(e, 1));
    const eh = vis.filter((e) => along(e, 2)).sort((a, b) => P[a.a].x - P[b.a].x)[0];
    for (const [key, e] of [['l', el], ['w', ew], ['h', eh]]) if (e) parts.push({ key, id: p + (o.ids?.[key] ?? key), svg: letter(besideSpot(P[e.a], P[e.b], ctr, 24), nm[key]) });
  }
  return lit(parts, o.lit);
}

/**
 * A square pyramid, base side a, vertical height h. @opts a (4), h (4), k, tilt (TILT.round), rot (25), pad, face (index of
 * the side face whose slant height is drawn; default the visible face farthest across)
 * Returns g { kind, v, k, a, h, s (slant height of a face), verts, P, O, A, M (foot of the slant height), faces, edges, face }.
 */
export function pyramidFor(box, o = {}) {
  const a = o.a ?? 4, h = o.h ?? 4, x = a / 2;
  const verts = [[-x, -x, 0], [x, -x, 0], [x, x, 0], [-x, x, 0], [0, 0, h]];
  const v = fitView(box, verts, { rot: 25, ...o });
  const faces = polyFaces(v, verts, [[0, 1, 2, 3], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]);
  const P = verts.map((p) => proj(v, p)), O = proj(v, [0, 0, 0]), A = P[4];
  let face = o.face;
  if (face == null) {
    let best = -1;
    faces.forEach((fc, j) => { if (j === 0 || !fc.vis) return; const m = mid(P[fc.i[0]], P[fc.i[1]]); const dx = Math.abs(m.x - O.x); if (dx > best) { best = dx; face = j; } });
  }
  const fi = faces[face].i, M3 = [(verts[fi[0]][0] + verts[fi[1]][0]) / 2, (verts[fi[0]][1] + verts[fi[1]][1]) / 2, 0];
  return { kind: 'pyramid', v, k: v.k, a, h, s: Math.sqrt(h * h + x * x), verts, P, O, A, M: proj(v, M3), M3, faces, edges: polyEdges(faces), face };
}

/**
 * Square pyramid: faces in two tones, hidden edges dashed; the vertical height h (dashed, inside) with a right-angle
 * mark at O, OM (dashed: on the hidden base), the slant height l of a face (apex to M, solid) with its mark at M.
 * @opts fill, h, slant, letters, names { h, l }, lit, prefix, ids { faces 'faces', hidden 'hidden', edges 'edges', h 'h', l 'l', OM 'OM', O 'O' }
 */
export function pyramidSvg(g, o = {}) {
  const id = ids(o, { faces: 'faces', hidden: 'hidden', edges: 'edges', h: 'h', l: 'l', OM: 'OM', O: 'O' });
  const f = o.fill ?? 'skin', nm = { h: 'h', l: 'l', ...(o.names ?? {}) }, P = g.P, L = o.letters !== false, parts = [];
  parts.push({ key: 'hidden', id: id.hidden, svg: g.edges.filter((e) => !e.vis).map((e) => segSvg(P[e.a], P[e.b], { width: INK_W.hidden, dash: true })).join('') });
  parts.push({ key: 'faces', id: id.faces, svg: g.faces.filter((fc) => fc.vis).map((fc) => `<path d="M${fc.i.map((i) => `${f1(P[i].x)} ${f1(P[i].y)}`).join('L')}Z" style="fill:${f ? fillOf(f, !fc.lit) : 'none'};stroke:none"/>`).join('') });
  parts.push({ key: 'edges', id: id.edges, svg: g.edges.filter((e) => e.vis).map((e) => segSvg(P[e.a], P[e.b])).join('') });
  const fi = g.faces[g.face].i, B3 = g.verts[fi[1]];
  if (o.h !== false) parts.push({ key: 'h', id: id.h, svg: segSvg(g.O, g.A, { tone: ROLE.h, dash: true }) + mark3(g.v, [0, 0, 0], [0, 0, 1], g.M3) + (L ? letter(besideSpot(g.O, g.A, g.M, 22, 0.5), nm.h) : '') });
  if (o.h !== false && o.slant !== false) parts.push({ key: 'OM', id: id.OM, svg: segSvg(g.O, g.M, { tone: PENCIL, width: INK_W.hidden, dash: true }) });
  if (o.slant !== false) parts.push({ key: 'l', id: id.l, svg: segSvg(g.A, g.M, { tone: ROLE.l, width: INK_W.line + 0.5 }) + mark3(g.v, g.M3, sub([0, 0, g.h], g.M3), sub(B3, g.M3), { size: 14 }) + (L ? letter(besideSpot(g.A, g.M, g.O, 24, 0.45), nm.l) : '') });
  parts.push({ key: 'O', id: id.O, svg: dot(g.O, { r: 4.5 }) });
  return lit(parts, o.lit);
}

// -- Sphere, hemisphere --------------------------------------------------------------------------------------------

/** A sphere (or hemisphere) sized to fill box. @opts r (3), k, tilt, pad, half (true: hemisphere), up ('dome' | 'bowl'). Returns g { kind, v, k, r, O, E (equator / rim), R, Lf, top, bottom }. */
export function sphereFor(box, o = {}) {
  const r = o.r ?? 3, half = !!o.half, up = o.up ?? 'dome';
  const pts = half ? (up === 'dome' ? [[-r, 0, 0], [r, 0, 0], [0, r, 0], [0, -r, 0], [0, 0, r]] : [[-r, 0, 0], [r, 0, 0], [0, r, 0], [0, -r, 0], [0, 0, -r]]) : [[-r, 0, -r], [r, 0, r]];
  const v = fitView(box, pts, o), E = ringOf(v, r), O = { x: E.x, y: E.y };
  return { kind: half ? 'hemisphere' : 'sphere', up, v, k: v.k, r, O, E, R: ellipseAt(E, 0), Lf: ellipseAt(E, 180), top: { x: O.x, y: O.y - v.k * r }, bottom: { x: O.x, y: O.y + v.k * r } };
}

/** Sphere: outline (skin), equator back half dashed, O, r to the equator. @opts fill, r, letters, grid (n 4..24: n meridians and parallels every 360 / n degrees; id grid), gridBack ('dash': back half dashed; default hidden), lit, prefix, ids { surface 'surface', equator 'equator', r 'r', O 'O', grid } */
export function sphereSvg(g, o = {}) {
  const id = ids(o, { surface: 'surface', equator: 'equator', r: 'r', O: 'O' }), f = o.fill ?? 'skin', L = o.letters !== false, R = g.k * g.r, parts = [];
  parts.push({ key: 'surface', id: id.surface, svg: `<circle cx="${f1(g.O.x)}" cy="${f1(g.O.y)}" r="${f1(R)}" style="fill:${f ? fillOf(f) : 'none'};stroke:${INK};stroke-width:${INK_W.line}"/>` });
  if (o.grid) parts.push({ key: 'grid', id: ids(o, { grid: 'grid' }).grid, svg: sphereGridSvg(g, o.grid, o) });
  parts.push({ key: 'equator', id: id.equator, svg: ellipseRimSvg(g.E, { hidden: [180, 360], width: INK_W.hidden, dash: DASH, tone: PENCIL }) });
  if (o.r !== false) parts.push({ key: 'r', id: id.r, svg: segSvg(g.O, g.R, { tone: ROLE.r, width: INK_W.line + 0.5 }) + (L ? letter({ x: mid(g.O, g.R).x, y: g.O.y - 20 }, 'r') : '') });
  parts.push({ key: 'O', id: id.O, svg: dot(g.O) + (L ? letter({ x: g.O.x - 22, y: g.O.y - 20 }, 'O') : '') });
  return lit(parts, o.lit);
}

/**
 * Hemisphere: curved surface (skin) + flat circular base. up 'dome': the rim's back half hidden (dashed);
 * up 'bowl': the flat face on top, seen whole (second tone); o.level (0..1, bowl only): water depth d = level x r, a cap (ids water,
 * waterline: front solid, back dashed); sets g.water { d, a (top radius), V (capVolume), Ew }. @opts fill, r, O (false: no O dot or letter), letters, lit, prefix,
 * ids { curved 'curved', flat 'flat', r 'r', O 'O', water, waterline }
 */
export function hemisphereSvg(g, o = {}) {
  const id = ids(o, { curved: 'curved', flat: 'flat', r: 'r', O: 'O' }), f = o.fill ?? 'skin', L = o.letters !== false, R = g.k * g.r, E = g.E, parts = [];
  const Lf = g.Lf, Rr = g.R;
  if (g.up === 'bowl') {
    const d = `M${f1(Lf.x)} ${f1(Lf.y)}A${f1(R)} ${f1(R)} 0 0 0 ${f1(Rr.x)} ${f1(Rr.y)}A${f1(E.rx)} ${f1(E.ry)} 0 0 1 ${f1(Lf.x)} ${f1(Lf.y)}Z`;
    parts.push({ key: 'curved', id: id.curved, svg: `<path d="${d}" style="fill:${f ? fillOf(f) : 'none'};stroke:${INK};stroke-width:${INK_W.line};stroke-linejoin:round"/>` });
    parts.push({ key: 'flat', id: id.flat, svg: `<ellipse cx="${f1(E.x)}" cy="${f1(E.y)}" rx="${f1(E.rx)}" ry="${f1(E.ry)}" style="fill:${f ? fillOf(f, true) : 'none'};stroke:${INK};stroke-width:${INK_W.line}"/>` });
    if (o.level != null && o.level > 0) {
      // water: a cap of depth d = level x r (FILLING), flat top an ellipse of radius sqrt(r^2 - (r - d)^2) whose ends lie on the outline
      const d = Math.min(1, o.level) * g.r, a = Math.sqrt(Math.max(0, g.r * g.r - (g.r - d) ** 2));
      const Ew = { x: E.x, y: E.y + g.k * (g.r - d), rx: g.k * a, ry: g.k * a * g.v.tilt }, Lw = ellipseAt(Ew, 180), Rw = ellipseAt(Ew, 0);
      const body = `M${f1(Lw.x)} ${f1(Lw.y)}A${f1(R)} ${f1(R)} 0 0 0 ${f1(Rw.x)} ${f1(Rw.y)}A${f1(Ew.rx)} ${f1(Ew.ry)} 0 0 0 ${f1(Lw.x)} ${f1(Lw.y)}Z`;
      parts.push({ key: 'water', id: ids(o, { water: 'water' }).water, svg: `<path d="${body}" style="fill:${FILL.fillingSide};stroke:none"/>`
        + `<ellipse cx="${f1(Ew.x)}" cy="${f1(Ew.y)}" rx="${f1(Ew.rx)}" ry="${f1(Ew.ry)}" style="fill:${FILL.filling};stroke:none"/>`
        + `<path d="M${f1(Lw.x)} ${f1(Lw.y)}A${f1(R)} ${f1(R)} 0 0 0 ${f1(Rw.x)} ${f1(Rw.y)}" style="fill:none;stroke:${INK};stroke-width:${INK_W.line}"/>` });
      parts.push({ key: 'flat', id: id.flat, svg: `<ellipse cx="${f1(E.x)}" cy="${f1(E.y)}" rx="${f1(E.rx)}" ry="${f1(E.ry)}" style="fill:none;stroke:${INK};stroke-width:${INK_W.line}"/>` });
      parts.push({ key: 'waterline', id: ids(o, { waterline: 'waterline' }).waterline, svg: ellipseRimSvg(Ew, { hidden: [180, 360], width: INK_W.line, dash: DASH, tone: ser(ROLE.filling) }) });
      g.water = { d, a, V: capVolume(g.r, d), Ew };
    }
  } else {
    const d = `M${f1(Lf.x)} ${f1(Lf.y)}A${f1(R)} ${f1(R)} 0 0 1 ${f1(Rr.x)} ${f1(Rr.y)}A${f1(E.rx)} ${f1(E.ry)} 0 0 1 ${f1(Lf.x)} ${f1(Lf.y)}Z`;
    parts.push({ key: 'curved', id: id.curved, svg: `<path d="${d}" style="fill:${f ? fillOf(f) : 'none'};stroke:${INK};stroke-width:${INK_W.line};stroke-linejoin:round"/>` });
    parts.push({ key: 'flat', id: id.flat, svg: ellipseRimSvg(E, { hidden: [180, 360], width: INK_W.line, dash: DASH }) });
  }
  if (o.r !== false) parts.push({ key: 'r', id: id.r, svg: segSvg(g.O, g.R, { tone: ROLE.r, width: INK_W.line + 0.5 }) + (L ? letter({ x: mid(g.O, g.R).x, y: g.O.y - 20 }, 'r') : '') });
  if (o.O !== false) parts.push({ key: 'O', id: id.O, svg: dot(g.O, { r: 4.5 }) + (L ? letter({ x: g.O.x - 22, y: g.O.y - 20 }, 'O') : '') });
  return lit(parts, o.lit);
}

// -- Unrolled shapes -------------------------------------------------------------------------------------------------

/**
 * The cone's curved surface unrolled: a sector of radius l, angle theta = 360 r / l (or o.theta), apex at the top,
 * opening downward (as Fig 14.8). @opts l (5), r (3), theta, k, pad (44), apex ({ x, y }: place it; needs k), mid (90: the bisector direction)
 * Returns s { c { x, y, r: l * k }, a0, a1, theta, l, r, k, arc (length, units), A0, A1 (edge ends) }.
 */
export function sectorFor(box, o = {}) {
  const l = o.l ?? 5, r = o.r ?? 3, theta = o.theta ?? thetaOf(r, l), md = o.mid ?? 90, a0 = md - theta / 2, a1 = md + theta / 2;
  const pts = [[0, 0]];
  for (let i = 0; i <= 48; i++) { const a = (a0 + (theta * i) / 48) * RAD; pts.push([Math.cos(a) * l, Math.sin(a) * l]); }
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = o.pad ?? 44;
  const k = o.k ?? Math.min((box.w - 2 * pad) / (x1 - x0), (box.h - 2 * pad) / (y1 - y0));
  const cx = o.apex ? o.apex.x : box.x + box.w / 2 - k * (x0 + x1) / 2, cy = o.apex ? o.apex.y : box.y + box.h / 2 - k * (y0 + y1) / 2;
  const c = { x: cx, y: cy, r: l * k }, at = (deg) => ({ x: cx + Math.cos(deg * RAD) * c.r, y: cy + Math.sin(deg * RAD) * c.r });
  return { c, a0, a1, theta, l, r, k, arc: arcLen(theta, l), A0: at(a0), A1: at(a1), at };
}

/**
 * The sector: skin, its two straight edges (l), the arc (lit tone; arc length 2 pi r written ALONG the arc),
 * the angle theta at the apex. @opts fill, arc (true), arcText ('2' + pi + 'r'; false: none), theta (true), thetaText
 * (theta letter; or a computed degText), edgeLetter ('l'), letters, lit, prefix,
 * ids { sector 'sector', arc 'arc', arcLabel 'arc-label', edge 'edge', theta 'theta' }
 */
export function sectorSvg(s, o = {}) {
  const id = ids(o, { sector: 'sector', arc: 'arc', arcLabel: 'arc-label', edge: 'edge', theta: 'theta' }), f = o.fill ?? 'skin', L = o.letters !== false, c = s.c, parts = [];
  parts.push({ key: 'sector', id: id.sector, svg: `<path d="${sectorD(c, s.a0, s.a1)}" style="fill:${f ? fillOf(f) : 'none'};stroke:${INK};stroke-width:${INK_W.line};stroke-linejoin:round"/>` });
  if (o.arc !== false) {
    const big = s.theta > 180 ? 1 : 0;
    parts.push({ key: 'arc', id: id.arc, svg: `<path d="M${f1(s.A0.x)} ${f1(s.A0.y)}A${f1(c.r)} ${f1(c.r)} 0 ${big} 1 ${f1(s.A1.x)} ${f1(s.A1.y)}" style="fill:none;stroke:${col(ROLE.arc)};stroke-width:${INK_W.lit + 1};stroke-linecap:round"/>` });
    if (o.arcText !== false) parts.push({ key: 'arcLabel', id: id.arcLabel, svg: arcTextSvg(c, s.a0, s.a1, o.arcText ?? `2${PI_CH}r`, { size: o.arcSize ?? TEXT.letter, gap: TEXT.letter * 0.85, tone: col(ROLE.arc) }) });
  }
  if (L && o.edgeLetter !== false) parts.push({ key: 'edge', id: id.edge, svg: letter(besideSpot(c, s.A1, s.at((s.a0 + s.a1) / 2), 22, 0.55), o.edgeLetter ?? 'l') });
  if (o.theta !== false) {
    const rr = Math.min(46, c.r * 0.22), md = (s.a0 + s.a1) / 2;
    const q0 = { x: c.x + Math.cos(s.a0 * RAD) * rr, y: c.y + Math.sin(s.a0 * RAD) * rr }, q1 = { x: c.x + Math.cos(s.a1 * RAD) * rr, y: c.y + Math.sin(s.a1 * RAD) * rr };
    const tx = o.thetaText ?? THETA_CH, tr = rr + TEXT.letter * (tx.length > 1 ? 1.5 : 0.85);
    parts.push({ key: 'theta', id: id.theta, svg: `<path d="M${f1(q0.x)} ${f1(q0.y)}A${f1(rr)} ${f1(rr)} 0 ${s.theta > 180 ? 1 : 0} 1 ${f1(q1.x)} ${f1(q1.y)}" style="fill:none;stroke:${col(ROLE.theta)};stroke-width:3"/>`
      + letter({ x: c.x + Math.cos(md * RAD) * tr, y: c.y + Math.sin(md * RAD) * tr }, tx, { tone: ROLE.theta, italic: tx === THETA_CH }) });
  }
  return lit(parts, o.lit);
}

/** The sector cut into n equal thin pieces (equal angles), alternate two skin tones. Each piece narr 'piece-<i>' (prefix). @opts spread (px each piece slides out along its bisector), fill, lit */
export function sectorPiecesSvg(s, n, o = {}) {
  const p = o.prefix ?? '', f = o.fill ?? 'skin', step = s.theta / n, parts = [];
  for (let i = 0; i < n; i++) {
    const a = s.a0 + i * step, md = (a + step / 2) * RAD, sp = o.spread ?? 0;
    const c = { x: s.c.x + Math.cos(md) * sp, y: s.c.y + Math.sin(md) * sp, r: s.c.r };
    parts.push({ key: `piece-${i}`, id: `${p}piece-${i}`, svg: `<path d="${sectorD(c, a, a + step)}" style="fill:${f ? fillOf(f, i % 2 === 1) : 'none'};stroke:${INK};stroke-width:${INK_W.thin + 0.5};stroke-linejoin:round"/>` });
  }
  return lit(parts, o.lit);
}

/** Outline points of the cone's visible surface and of the sector, matched part by part (apex, edge, arc, edge), n samples per arc. */
function morphPts(g, s, n) {
  const [T0, T1] = g.T, a = [], b = [];
  const edge = (P, Q, out, m = 8) => { for (let i = 0; i <= m; i++) out.push({ x: P.x + (Q.x - P.x) * (i / m), y: P.y + (Q.y - P.y) * (i / m) }); };
  edge(g.A, T1, a); edge(s.c, s.A0, b);
  const spanC = ((T0.deg - T1.deg) % 360 + 360) % 360;
  for (let i = 1; i < n; i++) { a.push(ellipseAt(g.E, T1.deg + (spanC * i) / n)); b.push(s.at(s.a0 + (s.theta * i) / n)); }
  edge(T0, g.A, a); edge(s.A1, s.c, b);
  return [a, b];
}

/**
 * The opening / folding tween: f 0 = the cone's curved surface, f 1 = the flat sector (same k; place them yourself).
 * Point-matched outline (apex to apex, cut edge to edge, front rim to arc). @opts fill, n (48), narr ('unroll'), rim (true: the
 * cone's back rim fades out as f grows)
 */
export function unrollSvg(g, s, f, o = {}) {
  const t = Math.max(0, Math.min(1, f)), [a, b] = morphPts(g, s, o.n ?? 48);
  const pts = a.map((p, i) => ({ x: p.x + (b[i].x - p.x) * t, y: p.y + (b[i].y - p.y) * t }));
  const d = `M${pts.map((p) => `${f1(p.x)} ${f1(p.y)}`).join('L')}Z`;
  let svg = '';
  if (o.rim !== false && t < 1) svg += `<g style="opacity:${f1(1 - t)}">${ellipseRimSvg(g.E, { hidden: [g.T[0].deg, g.T[1].deg], width: INK_W.line, dash: DASH })}</g>`;
  svg += `<path d="${d}" style="fill:${fillOf(o.fill ?? 'skin')};stroke:${INK};stroke-width:${INK_W.line};stroke-linejoin:round"/>`;
  return narr(o.narr ?? 'unroll', svg, o);
}

// -- The opening tween (true lengths) -----------------------------------------------------------------------------

const smooth01 = (t) => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };
const lerpP = (P, Q, t) => ({ x: P.x + (Q.x - P.x) * t, y: P.y + (Q.y - P.y) * t });
const wrap180 = (d) => { const x = ((d % 360) + 360) % 360; return x > 180 ? x - 360 : x; };
const add3 = (a, b, m = 1) => a.map((c, i) => c + b[i] * m);
/** Barycentric weights of S in screen triangle A B C (null when outside or flat). */
function bary(S, A, B, C) {
  const d = (B.x - A.x) * (C.y - A.y) - (C.x - A.x) * (B.y - A.y);
  if (Math.abs(d) < 1e-6) return null;
  const u = ((B.x - S.x) * (C.y - S.y) - (C.x - S.x) * (B.y - S.y)) / d, v = ((C.x - S.x) * (A.y - S.y) - (A.x - S.x) * (C.y - S.y)) / d, w = 1 - u - v;
  return u >= -1e-9 && v >= -1e-9 && w >= -1e-9 ? [u, v, w] : null;
}

/**
 * One frame of the cone opening out flat (f 0 = the closed cone, f 1 = the flat sector; run f 1 -> 0 to fold). The paper
 * (radius l, angle theta) is wrapped on a cone of slant l whose base radius rho runs from r to l (1 / rho linear in f,
 * so the gap at the cut opens evenly): both cut edges stay straight generators of length l and the rim keeps its length
 * theta / 360 x 2 pi l (= 2 pi r when theta = 360 r / l) at every frame. Two overlapping phases: the paper flattens in
 * the cone's own view (f 0 - 0.7: an umbrella opening, the gap at the front, every point below the apex and within l: no
 * bulb), then the view tips to face it (f 0.4 - 1), so the sector ends opening downward with the cut at the top (as
 * sectorFor). Apex and k ease from the cone's (g.A, g.k) to the sector's (s.c, s.k). Faces: outside skin, inside skinSide (eases to skin as it lands), a second layer (overlap) skinSide; rim
 * and cut edges dashed only where paper nearer to you covers them (depth tested).
 * g: coneFor (A, k, l, r, v.tilt); s: { c { x, y }, k, theta } (sectorFor). @opts theta (paper angle: s.theta, else 360 r / l),
 * r (the base it wraps: g.r), n (generators), cut (tone of the cut edges), cutWidth, lit, prefix, ids { paper 'paper', cut 'cut' }
 * Returns { svg, A, k, rho, hh, sweep (degrees of base the paper wraps), theta, proj (cone-local [X, Y, Z] -> stage),
 * ring(rad, deg) (a point of the base plane; deg from the back, + toward x), covers(deg), E0, E1 (cut edge ends) }.
 */
export function openFrame(g, s, f, o = {}) {
  const t = Math.max(0, Math.min(1, f)), l = g.l, r = o.r ?? g.r, th = o.theta ?? s.theta ?? thetaOf(r, l);
  const a = smooth01(t / 0.7), tp = smooth01((t - 0.4) / 0.6) * 90 * RAD;
  const rho = 1 / ((1 - a) / r + a / l), sa = Math.min(1, rho / l), ca = Math.sqrt(Math.max(0, 1 - sa * sa));
  const ax = [0, 0, -1], bk = [0, -1, 0], ex = [1, 0, 0];
  const cz = Math.cos(tp), sy = (g.v?.tilt ?? TILT.round) * Math.cos(tp) - Math.sin(tp), A = lerpP(g.A, s.c, t), k = g.k + (s.k - g.k) * t;
  const P = (p) => ({ x: A.x + k * p[0], y: A.y + k * (-p[2] * cz + sy * p[1]) });
  const radial = (deg) => add3(bk.map((c) => c * Math.cos(deg * RAD)), ex, Math.sin(deg * RAD));
  const hh = l * ca, sweep = (th * l) / rho;
  const ring = (rad, deg) => P(add3(ax.map((c) => c * hh), radial(deg), rad));
  const n = o.n ?? Math.max(48, Math.ceil(sweep / 5)), P3 = [], Q = [];
  for (let i = 0; i <= n; i++) { const p = add3(ax.map((c) => c * ca * l), radial((-sweep / 2 + (sweep * i) / n)), sa * l); P3.push(p); Q.push(P(p)); }
  const O3 = [0, 0, 0], eye = [0, cz, sy], facets = [];
  for (let i = 0; i < n; i++) {
    const nr = cross(P3[i], P3[i + 1]);
    facets.push({ i, outer: dot3(nr, eye) > 0, layer: (sweep * (i + 0.5)) / n >= 360 ? 2 : 1 });
  }
  // depth test: a point (3D p, stage S) is hidden when a facet nearer to you (larger p . eye) covers S
  const eps = 1e-3 * l, dp = (q) => dot3(q, eye);
  const hidden = (p) => {
    const S = P(p), d0 = dp(p);
    for (const fc of facets) {
      const b = bary(S, A, Q[fc.i], Q[fc.i + 1]);
      if (b && b[0] * dp(O3) + b[1] * dp(P3[fc.i]) + b[2] * dp(P3[fc.i + 1]) > d0 + eps) return true;
    }
    return false;
  };
  const id = ids(o, { paper: 'paper', cut: 'cut' });
  const pin = Math.round(100 * (1 - smooth01((t - 0.5) / 0.5)));
  const inner = pin >= 100 ? FILL.skinSide : `color-mix(in srgb, ${FILL.skinSide} ${pin}%, ${FILL.skin})`;
  const runs = [];
  for (const fc of facets) {
    const key = fc.layer === 2 ? 'L2' : fc.outer ? 'out' : 'in', last = runs[runs.length - 1];
    if (last && last.key === key) last.to = fc.i + 1; else runs.push({ key, from: fc.i, to: fc.i + 1 });
  }
  const rank = { in: 0, out: 1, L2: 2 };
  let fills = '';
  for (const q of runs.sort((a, b) => rank[a.key] - rank[b.key])) {
    let d = `M${f1(A.x)} ${f1(A.y)}`;
    for (let i = q.from; i <= q.to; i++) d += `L${f1(Q[i].x)} ${f1(Q[i].y)}`;
    fills += `<path d="${d}Z" style="fill:${q.key === 'out' ? FILL.skin : q.key === 'in' ? inner : FILL.skinSide};stroke:none"/>`;
  }
  let rimS = '', rimH = '', lines = '';
  for (let i = 0; i < n; i++) {
    const seg = `M${f1(Q[i].x)} ${f1(Q[i].y)}L${f1(Q[i + 1].x)} ${f1(Q[i + 1].y)}`;
    if (hidden(add3(P3[i], P3[i + 1]).map((c) => c / 2))) rimH += seg; else rimS += seg;
  }
  for (let i = 1; i < n; i++) {
    if (facets[i].outer === facets[i - 1].outer) continue;
    lines += segSvg(A, Q[i], { width: INK_W.line, dash: hidden(P3[i].map((c) => c * 0.55)) });
  }
  let svg = fills
    + (rimH ? `<path d="${rimH}" style="fill:none;stroke:${INK};stroke-width:${INK_W.hidden};stroke-dasharray:${DASH}"/>` : '')
    + (rimS ? `<path d="${rimS}" style="fill:none;stroke:${INK};stroke-width:${INK_W.line};stroke-linecap:round;stroke-linejoin:round"/>` : '') + lines;
  const cut = [0, n].map((i) => segSvg(A, Q[i], { tone: o.cut, width: o.cutWidth ?? INK_W.line, dash: hidden(P3[i].map((c) => c * 0.5)) })).join('');
  svg = lit([{ key: 'paper', id: id.paper, svg }, { key: 'cut', id: id.cut, svg: cut }], o.lit);
  return { svg, A, k, rho, hh, sweep, theta: th, proj: P, ring, covers: (deg) => sweep >= 360 || Math.abs(wrap180(deg)) <= sweep / 2, E0: Q[0], E1: Q[n] };
}

/** openFrame(...).svg: the opening / folding tween at f (see openFrame). */
export function openSvg(g, s, f, o = {}) { return openFrame(g, s, f, o).svg; }

// -- Vessels and pairs (wave 1: L05 / L06) ---------------------------------------------------------------------------

/**
 * A conical cup: a right circular cone standing apex DOWN, rim on top. @opts r (3), h (4), d (water depth fraction 0..1,
 * 0 = none), k, tilt, pad. Returns g { kind 'cup', v, k, r, h, l, d, A (apex, bottom), O (rim centre), E (rim), T [left, right]
 * tangent points, R (rim right end), W (water-line ellipse, d > 0), Ow (its centre) }.
 */
export function cupFor(box, o = {}) {
  const r = o.r ?? 3, h = o.h ?? 4, d = Math.max(0, Math.min(1, o.d ?? 0));
  const v = fitView(box, [[-r, 0, h], [r, 0, h], [0, -r, h], [0, r, h], [0, 0, 0]], o);
  const E = ringOf(v, r, h), A = proj(v, [0, 0, 0]), T = ellipseTangents(A, E) ?? [ellipseAt(E, 180), ellipseAt(E, 0)];
  T.sort((a, b) => a.x - b.x);
  const W = d > 0 ? ringOf(v, r * d, h * d) : null;
  return { kind: 'cup', v, k: v.k, r, h, l: slantOf(h, r), d, A, O: { x: E.x, y: E.y }, E, T, R: ellipseAt(E, 0), W, Ow: W ? { x: W.x, y: W.y } : null };
}

/** The visible outline of an apex-down cone (apex, tangent lines, front rim between them): path d. */
const cupOutD = (A, E, T) => `M${f1(A.x)} ${f1(A.y)}L${f1(T[1].x)} ${f1(T[1].y)}${arcTo(E, T[1].deg, T[0].deg)}Z`;

/**
 * The cup: outer wall skin, the inside seen through the rim (second tone), rim whole (open top); the water a complete small
 * cone (apex shared, top radius d r at depth d h) in FILLING, its water line front solid, back dashed; h dashed apex to rim
 * centre; d a depth bracket on the right (text computed: d h + unit, or o.dText); r on the rim.
 * @opts water (true), h, r, depth, letters, unit ('cm'), dText, lit, prefix, ids { cup, rim, water, waterline, h, d, r }
 */
export function cupSvg(g, o = {}) {
  const id = ids(o, { cup: 'cup', rim: 'rim', water: 'water', waterline: 'waterline', h: 'h', d: 'd', r: 'r' }), L = o.letters !== false, parts = [];
  parts.push({ key: 'cup', id: id.cup, svg: `<ellipse cx="${f1(g.E.x)}" cy="${f1(g.E.y)}" rx="${f1(g.E.rx)}" ry="${f1(g.E.ry)}" style="fill:${FILL.skinSide};stroke:none"/>`
    + `<path d="${cupOutD(g.A, g.E, g.T)}" style="fill:${FILL.skin};stroke:none"/>`
    + `<path d="M${f1(g.T[0].x)} ${f1(g.T[0].y)}L${f1(g.A.x)} ${f1(g.A.y)}L${f1(g.T[1].x)} ${f1(g.T[1].y)}" style="fill:none;stroke:${INK};stroke-width:${INK_W.line};stroke-linejoin:round;stroke-linecap:round"/>` });
  if (g.W && o.water !== false) {
    const Tw = ellipseTangents(g.A, g.W) ?? [ellipseAt(g.W, 180), ellipseAt(g.W, 0)];
    Tw.sort((a, b) => a.x - b.x);
    parts.push({ key: 'water', id: id.water, svg: `<ellipse cx="${f1(g.W.x)}" cy="${f1(g.W.y)}" rx="${f1(g.W.rx)}" ry="${f1(g.W.ry)}" style="fill:${FILL.filling};stroke:none"/>`
      + `<path d="${cupOutD(g.A, g.W, Tw)}" style="fill:${FILL.fillingSide};stroke:none"/>` });
    parts.push({ key: 'waterline', id: id.waterline, svg: ellipseRimSvg(g.W, { hidden: [180, 360], width: INK_W.line, dash: DASH, tone: ser(ROLE.filling) }) });
  }
  parts.push({ key: 'rim', id: id.rim, svg: `<ellipse cx="${f1(g.E.x)}" cy="${f1(g.E.y)}" rx="${f1(g.E.rx)}" ry="${f1(g.E.ry)}" style="fill:none;stroke:${INK};stroke-width:${INK_W.line}"/>` });
  if (o.h !== false) parts.push({ key: 'h', id: id.h, svg: segSvg(g.A, g.O, { tone: ROLE.h, dash: true }) + (L ? letter({ x: g.O.x - 22, y: mid(g.A, g.O, 0.62).y }, 'h') : '') });
  if (g.W && o.depth !== false) {
    const x = g.E.x + g.E.rx + 26, y0 = g.A.y, y1 = g.W.y, tk = 8, tone = col(ROLE.filling);
    const br = `<path d="M${f1(x - tk)} ${f1(y0)}H${f1(x)}V${f1(y1)}H${f1(x - tk)}" style="fill:none;stroke:${tone};stroke-width:2.5;stroke-linejoin:round"/>`;
    const tx = o.dText ?? unitText(g.d * g.h, o.unit);
    parts.push({ key: 'd', id: id.d, svg: br + (L ? letter({ x: x + 12 + [...tx].length * 6.5, y: (y0 + y1) / 2 }, tx, { size: TEXT.small, italic: false }) : '') });
  }
  if (o.r !== false) parts.push({ key: 'r', id: id.r, svg: segSvg(g.O, g.R, { tone: ROLE.r, width: INK_W.line + 0.5 }) + dot(g.O, { r: 4.5 }) + (L ? letter({ x: mid(g.O, g.R).x, y: g.O.y - g.E.ry - 18 }, 'r') : '') });
  return lit(parts, o.lit);
}

/**
 * A square pyramid inside its cylinder (one view): the base square inscribed in the base circle (corners ON the ellipse),
 * apex at the centre of the top end. @opts r (2), h (4), rot (25), k, tilt, pad. Returns g { kind, v, k, r, h, a (side = r sqrt 2),
 * cyl (cylinderFor), verts, P, faces, edges, O, A }.
 */
export function pyrInCylFor(box, o = {}) {
  const r = o.r ?? 2, h = o.h ?? 4, x = r / Math.SQRT2;
  const cyl = cylinderFor(box, { rot: 25, ...o, r, h }), v = cyl.v;
  const verts = [[-x, -x, 0], [x, -x, 0], [x, x, 0], [-x, x, 0], [0, 0, h]];
  const faces = polyFaces(v, verts, [[0, 1, 2, 3], [0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]]);
  return { kind: 'pyrInCyl', v, k: v.k, r, h, a: r * Math.SQRT2, cyl, verts, P: verts.map((p) => proj(v, p)), faces, edges: polyEdges(faces), O: cyl.Ob, A: cyl.Ot };
}

/**
 * Pyramid in its cylinder: tin outline (curved side + top end, base back half dashed), the base square (front edges solid,
 * back dashed), the diagonal (dashed, = the diameter 2r), the side faces (fill), the apex dot, h dashed; gap: the tin's
 * outline in a faint filling (the space between). @opts fill ('skin' | 'filling'), gap (false), h, letters, diagText ('2r'), lit,
 * prefix, ids { tin, base, square, diag, apex, pyr, gap, h }
 */
export function pyrInCylSvg(g, o = {}) {
  const id = ids(o, { tin: 'tin', base: 'base', square: 'square', diag: 'diag', apex: 'apex', pyr: 'pyr', gap: 'gap', h: 'h' });
  const c = g.cyl, P = g.P, f = o.fill ?? 'skin', L = o.letters !== false, parts = [];
  const side = `M${f1(c.Lt.x)} ${f1(c.Lt.y)}L${f1(c.Lb.x)} ${f1(c.Lb.y)}A${f1(c.Eb.rx)} ${f1(c.Eb.ry)} 0 0 0 ${f1(c.Rb.x)} ${f1(c.Rb.y)}L${f1(c.Rt.x)} ${f1(c.Rt.y)}A${f1(c.Et.rx)} ${f1(c.Et.ry)} 0 0 1 ${f1(c.Lt.x)} ${f1(c.Lt.y)}Z`;
  if (o.gap) parts.push({ key: 'gap', id: id.gap, svg: `<path d="${side}" style="fill:${FILL.filling};stroke:none;opacity:0.7"/>` });
  parts.push({ key: 'base', id: id.base, svg: ellipseRimSvg(c.Eb, { hidden: [180, 360], width: INK_W.line, dash: DASH }) });
  // faces first, then every line over them (hidden ones dashed, as the book draws them)
  const baseEdges = g.edges.filter((e) => e.a < 4 && e.b < 4);
  const sideVis = (e) => g.faces.slice(1).some((fc) => fc.vis && fc.i.includes(e.a) && fc.i.includes(e.b));
  const vis = g.faces.slice(1).filter((fc) => fc.vis);
  parts.push({ key: 'pyr', id: id.pyr, svg: vis.map((fc) => `<path d="M${fc.i.map((i) => `${f1(P[i].x)} ${f1(P[i].y)}`).join('L')}Z" style="fill:${fillOf(f, !fc.lit)};stroke:none"/>`).join('')
    + g.edges.filter((e) => e.b === 4).map((e) => segSvg(P[e.a], P[e.b], sideVis(e) ? {} : { width: INK_W.hidden, dash: true })).join('') });
  parts.push({ key: 'square', id: id.square, svg: baseEdges.map((e) => segSvg(P[e.a], P[e.b], sideVis(e) ? { width: INK_W.line } : { width: INK_W.hidden, dash: true })).join('') });
  parts.push({ key: 'diag', id: id.diag, svg: segSvg(P[0], P[2], { tone: ROLE.r, width: INK_W.hidden, dash: true }) + (L ? letter(besideSpot(P[0], P[2], g.A, 18, 0.3), o.diagText ?? '2r', { tone: ROLE.r, size: TEXT.small, italic: true }) : '') });
  if (o.h !== false) parts.push({ key: 'h', id: id.h, svg: segSvg(g.O, g.A, { tone: ROLE.h, dash: true }) + (L ? letter({ x: g.O.x - 20, y: mid(g.O, g.A, 0.55).y }, 'h') : '') });
  parts.push({ key: 'tin', id: id.tin, svg: segSvg(c.Lt, c.Lb) + segSvg(c.Rt, c.Rb) + `<ellipse cx="${f1(c.Et.x)}" cy="${f1(c.Et.y)}" rx="${f1(c.Et.rx)}" ry="${f1(c.Et.ry)}" style="fill:none;stroke:${INK};stroke-width:${INK_W.line}"/>` });
  parts.push({ key: 'apex', id: id.apex, svg: dot(g.A, { r: 5 }) });
  return lit(parts, o.lit);
}

/**
 * A sphere inside its cylinder (radius r, height 2r): the outline circle touches the side lines only at the equator, the
 * equator ellipse is the tin's middle ring, top and bottom touch the end discs at their centres. @opts r (2), k, tilt, pad.
 * Returns g { kind, v, k, r, cyl (cylinderFor, h = 2r), sph (sphereFor at the same k, centre at height r), O }.
 */
export function sphInCylFor(box, o = {}) {
  const r = o.r ?? 2, z0 = r * (3 + (o.gap ?? 0.15)), extra = o.lift ? [[-r, 0, z0 + r], [r, 0, z0 + r]] : [];
  const cyl = cylinderFor(box, { ...o, r, h: 2 * r, extra }), v = cyl.v;
  const sph = sphAt(v, r, r);
  return { kind: 'sphInCyl', v, k: v.k, r, cyl, sph, O: sph.O, z0, lift: !!o.lift };
}
/** The sphere radius r centred on the axis at height z (sphereFor shape). */
function sphAt(v, r, z) {
  const E = ringOf(v, r, z), O = { x: E.x, y: E.y };
  return { kind: 'sphere', up: 'dome', v, k: v.k, r, O, E, R: ellipseAt(E, 0), Lf: ellipseAt(E, 180), top: { x: O.x, y: O.y - v.k * r }, bottom: { x: O.x, y: O.y + v.k * r } };
}
/** Height of the ball's centre at drop (0: held above the rim, 1: seated at r). */
const dropZ = (g, drop) => g.z0 + (g.r - g.z0) * Math.max(0, Math.min(1, drop));
/** What a full tin spills when the ball is lowered to drop: the ball's volume below the rim. Returns { depth (below the rim), V }. */
export function spillFor(g, drop) {
  const depth = Math.max(0, Math.min(2 * g.r, 2 * g.r - (dropZ(g, drop) - g.r)));
  return { depth, V: capVolume(g.r, depth) };
}
/** Level 0..1 of volume V poured into a cylinder of radius r, height h (V / (pi r^2 h), clamped). */
export const levelOf = (V, r, h) => Math.max(0, Math.min(1, V / (Math.PI * r * r * h)));
/** Volume of a spherical cap of depth d on a sphere of radius r: pi d^2 (3r - d) / 3 (d = 2r: the whole sphere). */
export const capVolume = (r, d) => { const q = Math.max(0, Math.min(2 * r, d)); return (Math.PI * q * q * (3 * r - q)) / 3; };
/** Depth d of a cap of volume V on radius r (inverse of capVolume, bisection). */
export function capDepth(r, V) {
  let a = 0, b = 2 * r;
  for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (capVolume(r, m) < V) a = m; else b = m; }
  return (a + b) / 2;
}

/**
 * Sphere in its cylinder: tin (curved side outline + ends, base back half dashed), sphere (fill, outline), equator (back
 * dashed), touch (the equator ring and the two pole points lit: o.touch), r (O to the equator), h2r (a bracket on the right: 2r), O; o.net { box }:
 * the tin's curved side unrolled beside it at the same k (cylinderNetFor, h = 2r, no discs; ids net-curved, net-len, net-h).
 * @opts fill ('skin'), tinFill (false | 'filling'), touch, letters, lit, prefix, ids { tin, sphere, equator, touch, r, h2r, O }
 * Ball into a full tin (o.drop and / or o.water; fit with sphInCylFor o.lift): see sphDropSvg.
 */
export function sphInCylSvg(g, o = {}) {
  if (o.drop != null || o.water) return sphDropSvg(g, o);
  const id = ids(o, { tin: 'tin', sphere: 'sphere', equator: 'equator', touch: 'touch', r: 'r', h2r: 'h2r', O: 'O' });
  const c = g.cyl, s = g.sph, R = g.k * g.r, L = o.letters !== false, parts = [];
  const side = `M${f1(c.Lt.x)} ${f1(c.Lt.y)}L${f1(c.Lb.x)} ${f1(c.Lb.y)}A${f1(c.Eb.rx)} ${f1(c.Eb.ry)} 0 0 0 ${f1(c.Rb.x)} ${f1(c.Rb.y)}L${f1(c.Rt.x)} ${f1(c.Rt.y)}A${f1(c.Et.rx)} ${f1(c.Et.ry)} 0 0 1 ${f1(c.Lt.x)} ${f1(c.Lt.y)}Z`;
  parts.push({ key: 'tin', id: id.tin, svg: (o.tinFill ? `<path d="${side}" style="fill:${fillOf(o.tinFill, true)};stroke:none"/>` : '')
    + segSvg(c.Lt, c.Lb) + segSvg(c.Rt, c.Rb) + ellipseRimSvg(c.Eb, { hidden: [180, 360], width: INK_W.line, dash: DASH })
    + `<ellipse cx="${f1(c.Et.x)}" cy="${f1(c.Et.y)}" rx="${f1(c.Et.rx)}" ry="${f1(c.Et.ry)}" style="fill:none;stroke:${INK};stroke-width:${INK_W.line}"/>` });
  parts.push({ key: 'sphere', id: id.sphere, svg: `<circle cx="${f1(s.O.x)}" cy="${f1(s.O.y)}" r="${f1(R)}" style="fill:${fillOf(o.fill ?? 'skin')};stroke:${INK};stroke-width:${INK_W.line}"/>`
    + dot(s.top, { r: 3.5 }) + dot(s.bottom, { r: 3.5 }) });
  parts.push({ key: 'equator', id: id.equator, svg: ellipseRimSvg(s.E, { hidden: [180, 360], width: INK_W.hidden, dash: DASH, tone: PENCIL }) });
  if (o.touch) parts.push({ key: 'touch', id: id.touch, svg: ellipseRimSvg(s.E, { hidden: [180, 360], width: INK_W.lit, dash: DASH, tone: ser(ROLE.skin) })
    + dot(s.top, { r: 6.5, tone: ROLE.skin }) + dot(s.bottom, { r: 6.5, tone: ROLE.skin }) });
  if (o.r !== false) parts.push({ key: 'r', id: id.r, svg: segSvg(s.O, s.R, { tone: ROLE.r, width: INK_W.line + 0.5 }) + (L ? letter({ x: mid(s.O, s.R).x, y: s.O.y - 20 }, 'r') : '') });
  if (o.h2r !== false) {
    const x = c.Rb.x + 24, tone = col(ROLE.h), y0 = c.Ot.y, y1 = c.Ob.y;
    parts.push({ key: 'h2r', id: id.h2r, svg: `<path d="M${f1(x - 8)} ${f1(y0)}H${f1(x)}V${f1(y1)}H${f1(x - 8)}" style="fill:none;stroke:${tone};stroke-width:2.5;stroke-linejoin:round"/>`
      + (L ? letter({ x: x + 22, y: (y0 + y1) / 2 }, '2r', { tone: ROLE.h, italic: true }) : '') });
  }
  parts.push({ key: 'O', id: id.O, svg: dot(s.O, { r: 4.5 }) + (L ? letter({ x: s.O.x - 22, y: s.O.y - 18 }, 'O') : '') });
  let svg = lit(parts, o.lit);
  if (o.net?.box) {
    const n = cylinderNetFor(o.net.box, { r: g.r, h: 2 * g.r, k: g.k, discs: false });
    svg += cylinderNetSvg(n, { prefix: `${o.prefix ?? ''}net-`, lit: o.lit });
    g.net = n;
  }
  return svg;
}

/**
 * Ball lowered into a full tin (D-15): drop 0..1 (0: held above the rim, touching nothing; 1: seated, touching at the
 * equator); water (true): the tin's water (FILLING) behind the ball, full to the rim at every frame (what spills is the
 * ball's own volume: spillFor). Order: water + back rim, the ball (fill 'skin', or false: plain paper) and its equator
 * (back dashed), then the tin's side lines and front rim over it. ids tin, water, sphere, equator, r, O. Sets g.sph, g.spill.
 */
function sphDropSvg(g, o) {
  const id = ids(o, { tin: 'tin', water: 'water', sphere: 'sphere', equator: 'equator', r: 'r', O: 'O' });
  const c = g.cyl, drop = o.drop ?? 1, s = sphAt(g.v, g.r, dropZ(g, drop)), R = g.k * g.r, L = o.letters !== false, parts = [];
  const side = `M${f1(c.Lt.x)} ${f1(c.Lt.y)}L${f1(c.Lb.x)} ${f1(c.Lb.y)}A${f1(c.Eb.rx)} ${f1(c.Eb.ry)} 0 0 0 ${f1(c.Rb.x)} ${f1(c.Rb.y)}L${f1(c.Rt.x)} ${f1(c.Rt.y)}A${f1(c.Et.rx)} ${f1(c.Et.ry)} 0 0 1 ${f1(c.Lt.x)} ${f1(c.Lt.y)}Z`;
  const rim = (a, b) => `<path d="${ellipseArcD(c.Et, a, b)}" style="fill:none;stroke:${INK};stroke-width:${INK_W.line};stroke-linecap:round"/>`;
  if (o.water) parts.push({ key: 'water', id: id.water, svg: `<path d="${side}" style="fill:${FILL.fillingSide};stroke:none"/>`
    + `<ellipse cx="${f1(c.Et.x)}" cy="${f1(c.Et.y)}" rx="${f1(c.Et.rx)}" ry="${f1(c.Et.ry)}" style="fill:${FILL.filling};stroke:none"/>` });
  parts.push({ key: 'tin', id: id.tin, svg: ellipseRimSvg(c.Eb, { hidden: [180, 360], width: INK_W.line, dash: DASH }) + rim(180, 360) });
  const ball = o.fill === false ? 'var(--sim-bg-surface)' : fillOf(o.fill ?? 'skin');
  parts.push({ key: 'sphere', id: id.sphere, svg: `<circle cx="${f1(s.O.x)}" cy="${f1(s.O.y)}" r="${f1(R)}" style="fill:${ball};stroke:${INK};stroke-width:${INK_W.line}"/>` });
  parts.push({ key: 'equator', id: id.equator, svg: ellipseRimSvg(s.E, { hidden: [180, 360], width: INK_W.hidden, dash: DASH, tone: PENCIL }) });
  parts.push({ key: 'tin', id: id.tin, svg: segSvg(c.Lt, c.Lb) + segSvg(c.Rt, c.Rb) + rim(0, 180) });
  if (o.r !== false) parts.push({ key: 'r', id: id.r, svg: segSvg(s.O, s.R, { tone: ROLE.r, width: INK_W.line + 0.5 }) + (L ? letter({ x: mid(s.O, s.R).x, y: s.O.y - 20 }, 'r') : '') });
  const Oat = s.E.ry > 30 ? { x: s.O.x - 22, y: s.O.y - 18 } : { x: s.O.x - Math.min(R * 0.42, 30), y: s.O.y };
  if (o.O !== false) parts.push({ key: 'O', id: id.O, svg: dot(s.O, { r: 4.5 }) + (L ? letter(Oat, 'O') : '') });
  g.sph = s; g.spill = spillFor(g, drop);
  return lit(parts, o.lit);
}

/**
 * A circle of radius r in the vertical plane through O, turned phi degrees about its vertical diameter (half-width r cos phi),
 * with faint ghosts of earlier positions every 30 degrees building the sphere's outline; phi >= 180: the whole sphere
 * (outline + equator, back dashed) and the ring (outline only) stays its own part. g: sphereFor (full sphere). @opts ghosts (true), fill ('skin'), letters, lit, prefix,
 * ids { ring, axis, ghosts, sphere, O, r }
 */
export function ringTurnSvg(g, phi, o = {}) {
  const id = ids(o, { ring: 'ring', axis: 'axis', ghosts: 'ghosts', sphere: 'sphere', O: 'O', r: 'r' }), r = g.r, L = o.letters !== false, parts = [];
  const at = (a, t) => proj(g.v, [r * Math.cos(t * RAD) * Math.cos(a * RAD), r * Math.cos(t * RAD) * Math.sin(a * RAD), r * Math.sin(t * RAD)]);
  const ringD = (a) => { let d = ''; for (let i = 0; i <= 72; i++) { const p = at(a, i * 5); d += `${i ? 'L' : 'M'}${f1(p.x)} ${f1(p.y)}`; } return `${d}Z`; };
  const full = phi >= 180, R = g.k * r;
  if (full) parts.push({ key: 'sphere', id: id.sphere, svg: `<circle cx="${f1(g.O.x)}" cy="${f1(g.O.y)}" r="${f1(R)}" style="fill:${fillOf(o.fill ?? 'skin')};stroke:${INK};stroke-width:${INK_W.line}"/>`
    + ellipseRimSvg(g.E, { hidden: [180, 360], width: INK_W.hidden, dash: DASH, tone: PENCIL }) });
  if (o.ghosts !== false) {
    let gd = '';
    for (let a = 30; a < Math.min(phi, 180) - 1e-6; a += 30) gd += ringD(a);
    if (gd) parts.push({ key: 'ghosts', id: id.ghosts, svg: `<path d="${gd}" style="fill:none;stroke:${PENCIL};stroke-width:${INK_W.thin};opacity:0.7"/>` });
  }
  parts.push({ key: 'ring', id: id.ring, svg: `<path d="${ringD(full ? phi % 360 : phi)}" style="fill:${full ? 'none' : fillOf(o.fill ?? 'skin')};stroke:${INK};stroke-width:${INK_W.line};stroke-linejoin:round"/>` });
  parts.push({ key: 'axis', id: id.axis, svg: segSvg({ x: g.O.x, y: g.O.y - R - 16 }, { x: g.O.x, y: g.O.y + R + 16 }, { tone: PENCIL, width: INK_W.hidden, dash: true }) });
  const Rq = at(full ? 0 : phi, 0);
  if (o.r !== false) parts.push({ key: 'r', id: id.r, svg: segSvg(g.O, Rq, { tone: ROLE.r, width: INK_W.line + 0.5 }) + (L ? letter({ x: mid(g.O, Rq).x, y: Math.min(g.O.y, Rq.y) - 20 }, 'r') : '') });
  parts.push({ key: 'O', id: id.O, svg: dot(g.O, { r: 4.5 }) + (L ? letter({ x: g.O.x - 22, y: g.O.y + 22 }, 'O') : '') });
  return lit(parts, o.lit);
}

/**
 * A sphere cut through O into two hemispheres, pulled apart by a gap: the upper one a dome (its flat face's rim an ellipse,
 * back dashed), the lower one a bowl (its flat face up, seen whole). One k. @opts r (2), gap (0.7 r, units), k, tilt, pad (24).
 * Returns g { kind 'split', k, r, top (sphereFor dome), bottom (sphereFor bowl) }. Draw with splitSvg.
 */
export function splitFor(box, o = {}) {
  const r = o.r ?? 2, gap = o.gap ?? 0.7 * r, t = o.tilt ?? TILT.round, pad = o.pad ?? 24;
  const k = o.k ?? Math.min((box.w - 2 * pad) / (2 * r), (box.h - 2 * pad) / (2 * r * (1 + t) + gap));
  const H1 = k * r * (1 + t), y0 = box.y + box.h / 2 - (2 * H1 + gap * k) / 2;
  const top = sphereFor({ x: box.x, y: y0, w: box.w, h: H1 }, { r, half: true, up: 'dome', k, tilt: t, pad: 0 });
  const bottom = sphereFor({ x: box.x, y: y0 + H1 + gap * k, w: box.w, h: H1 }, { r, half: true, up: 'bowl', k, tilt: t, pad: 0 });
  return { kind: 'split', k, r, top, bottom };
}

/** The split sphere: ids top-curved, top-flat, top-O, bottom-curved, bottom-flat, bottom-r, bottom-O (hemisphereSvg with prefixes). @opts fill, letters, lit (full ids), prefix */
export function splitSvg(g, o = {}) {
  const p = o.prefix ?? '';
  return hemisphereSvg(g.top, { fill: o.fill, r: false, letters: false, prefix: `${p}top-`, lit: o.lit })
    + hemisphereSvg(g.bottom, { fill: o.fill, letters: o.letters, prefix: `${p}bottom-`, lit: o.lit });
}

/**
 * n circles of radius r in a row (or o.cols per row), centres spaced 2r + gap, at scale k (pass a sphere's k).
 * @opts n (4), r (2), k, gap (0.5 r), cols (n), pad (24). Returns c { k, r, n, C [{ x, y, R }] }.
 */
export function circlesFor(box, o = {}) {
  const n = o.n ?? 4, r = o.r ?? 2, cols = o.cols ?? n, rows = Math.ceil(n / cols), gap = o.gap ?? 0.5 * r, pad = o.pad ?? 24;
  const W = cols * 2 * r + (cols - 1) * gap, H = rows * 2 * r + (rows - 1) * gap;
  const k = o.k ?? Math.min((box.w - 2 * pad) / W, (box.h - 2 * pad) / H);
  const x0 = box.x + box.w / 2 - (W * k) / 2, y0 = box.y + box.h / 2 - (H * k) / 2, C = [];
  for (let i = 0; i < n; i++) { const cx = i % cols, cy = Math.floor(i / cols); C.push({ x: x0 + k * (r + cx * (2 * r + gap)), y: y0 + k * (r + cy * (2 * r + gap)), R: k * r }); }
  return { k, r, n, C };
}

/**
 * The circles, each filled to fill[i] (0..1 of its area) by a string coiled flat from the centre (an Archimedean spiral in
 * the FILLING ink, out to radius R sqrt(fill)): ids circle-<i>, coil-<i>. @opts pitch (px between turns, 7), lit, prefix
 */
export function circlesSvg(c, fill = [], o = {}) {
  const p = o.prefix ?? '', pitch = o.pitch ?? 7, parts = [];
  c.C.forEach((q, i) => {
    parts.push({ key: `circle-${i}`, id: `${p}circle-${i}`, svg: `<circle cx="${f1(q.x)}" cy="${f1(q.y)}" r="${f1(q.R)}" style="fill:none;stroke:${INK};stroke-width:${INK_W.line}"/>` });
    const R = q.R * Math.sqrt(Math.max(0, Math.min(1, fill[i] ?? 0)));
    if (R > 1) {
      const tMax = (2 * Math.PI * R) / pitch;
      let d = '';
      for (let a = 0; a <= tMax + 1e-9; a += 0.12) { const rr = (pitch * a) / (2 * Math.PI); d += `${d ? 'L' : 'M'}${f1(q.x + rr * Math.cos(a))} ${f1(q.y + rr * Math.sin(a))}`; }
      parts.push({ key: `coil-${i}`, id: `${p}coil-${i}`, svg: `<path d="${d}" style="fill:none;stroke:${ser(ROLE.filling)};stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round"/>` });
    }
  });
  return lit(parts, o.lit);
}

/**
 * The cylinder's curved surface as a rectangle 2 pi r by h (true scale), optionally with its two circular ends.
 * @opts r (2), h (4), k, pad, discs (true = 2; 1: the base disc only (a tumbler); 0 / false: none), unit, letters. Returns n { rect { x, y, w, h }, k, discs [{ x, y, r }], r, h, wLen (2 pi r) }.
 */
export function cylinderNetFor(box, o = {}) {
  const r = o.r ?? 2, h = o.h ?? 4, W = 2 * Math.PI * r, nd = o.discs === false ? 0 : o.discs === true || o.discs == null ? 2 : Math.max(0, Math.min(2, o.discs)), pad = o.pad ?? 44;
  const H = h + 2 * nd * r;
  const k = o.k ?? Math.min((box.w - 2 * pad) / W, (box.h - 2 * pad) / H);
  const x = box.x + box.w / 2 - (W * k) / 2, top = box.y + box.h / 2 - (H * k) / 2, y = top + (nd === 2 ? 2 * r * k : 0);
  const rect = { x, y, w: W * k, h: h * k }, cxD = x + Math.min(W * k / 2, r * k * 1.6);
  const dTop = { key: 'top', x: cxD, y: y - r * k, r: r * k }, dBot = { key: 'bottom', x: cxD, y: y + h * k + r * k, r: r * k };
  return { rect, k, r, h, wLen: W, discs: nd === 2 ? [dTop, dBot] : nd === 1 ? [dBot] : [] };
}

/** The cylinder net: rectangle (skin), discs (second tone), "2 pi r" along the long edge, h on the short edge (o.hText, e.g. '2r'). @opts hText, lit, prefix, ids { curved 'curved', top 'top', bottom 'bottom', len 'len', h 'h' } */
export function cylinderNetSvg(n, o = {}) {
  const id = ids(o, { curved: 'curved', top: 'top', bottom: 'bottom', len: 'len', h: 'h' }), R = n.rect, L = o.letters !== false, parts = [];
  parts.push({ key: 'curved', id: id.curved, svg: `<rect x="${f1(R.x)}" y="${f1(R.y)}" width="${f1(R.w)}" height="${f1(R.h)}" style="fill:${FILL.skin};stroke:${INK};stroke-width:${INK_W.line}"/>` });
  n.discs.forEach((d, i) => parts.push({ key: d.key ?? (i ? 'bottom' : 'top'), id: (d.key ?? (i ? 'bottom' : 'top')) === 'bottom' ? id.bottom : id.top, svg: `<circle cx="${f1(d.x)}" cy="${f1(d.y)}" r="${f1(d.r)}" style="fill:${FILL.skinSide};stroke:${INK};stroke-width:${INK_W.line}"/>` }));
  if (L) {
    const yl = n.discs.length ? R.y + R.h - TEXT.letter * 0.9 : R.y + R.h + TEXT.letter;
    parts.push({ key: 'len', id: id.len, svg: letter({ x: R.x + R.w * 0.62, y: yl }, `2${PI_CH}r`, { italic: false }) });
    parts.push({ key: 'h', id: id.h, svg: letter({ x: R.x + R.w + 20 + (o.hText ? TEXT.letter * 0.25 * (o.hText.length - 1) : 0), y: R.y + R.h / 2 }, o.hText ?? 'h', { italic: true }) });
  }
  return lit(parts, o.lit);
}

/**
 * A cuboid net (cross): back, top, front, bottom down the middle (l wide), left and right beside the front (w wide).
 * @opts l (3), w (2), h (2), k, pad. Returns n { k, faces { back, top, front, bottom, left, right: { x, y, w, h } }, box }.
 */
export function cuboidNetFor(box, o = {}) {
  const l = o.l ?? 3, w = o.w ?? 2, h = o.h ?? 2, W = l + 2 * w, H = 2 * h + 2 * w, pad = o.pad ?? 44;
  const k = o.k ?? Math.min((box.w - 2 * pad) / W, (box.h - 2 * pad) / H);
  const x0 = box.x + box.w / 2 - (W * k) / 2, y0 = box.y + box.h / 2 - (H * k) / 2, cx = x0 + w * k;
  const r = (x, y, ww, hh) => ({ x, y, w: ww * k, h: hh * k });
  const back = r(cx, y0, l, h), top = r(cx, back.y + back.h, l, w), front = r(cx, top.y + top.h, l, h), bottom = r(cx, front.y + front.h, l, w);
  return { k, l, w, h, faces: { back, top, front, bottom, left: r(x0, front.y, w, h), right: r(cx + l * k, front.y, w, h) }, box: { x: x0, y: y0, w: W * k, h: H * k } };
}

/** The cuboid net: each face its own narr 'face-<name>' (prefix), top/bottom in the second tone, letters l, w, h on the front. @opts fill, lit, letters */
export function cuboidNetSvg(n, o = {}) {
  const p = o.prefix ?? '', f = o.fill ?? 'skin', parts = [];
  for (const [name, R] of Object.entries(n.faces)) {
    parts.push({ key: `face-${name}`, id: `${p}face-${name}`, svg: `<rect x="${f1(R.x)}" y="${f1(R.y)}" width="${f1(R.w)}" height="${f1(R.h)}" style="fill:${fillOf(f, name === 'top' || name === 'bottom')};stroke:${INK};stroke-width:${INK_W.line}"/>` });
  }
  if (o.letters !== false) {
    const F = n.faces.front, Rt = n.faces.right;
    parts.push({ key: 'letters', id: `${p}letters`, svg: letter({ x: F.x + F.w / 2, y: F.y + F.h - TEXT.letter * 0.7 }, 'l') + letter({ x: F.x + TEXT.letter * 0.6, y: F.y + F.h / 2 }, 'h') + letter({ x: Rt.x + Rt.w / 2, y: Rt.y + Rt.h - TEXT.letter * 0.7 }, 'w') });
  }
  return lit(parts, o.lit);
}

/** Old ConeNetScene helpers, promoted: the sector (theta) path around bisector mid (apex ax, ay); the two cut edges; one interior cut. Degrees: 0 = east, clockwise on screen. */
export const wedgePath = (ax, ay, R, theta, md = 90) => sectorD({ x: ax, y: ay, r: R }, md - theta / 2, md + theta / 2);
export function cutLines(ax, ay, R, theta, o = {}) {
  const md = o.mid ?? 90;
  return [md - theta / 2, md + theta / 2].map((a) => segSvg({ x: ax, y: ay }, { x: ax + Math.cos(a * RAD) * R, y: ay + Math.sin(a * RAD) * R }, { tone: o.tone, width: o.width ?? INK_W.line + 0.5 })).join('');
}
export const pieceLine = (ax, ay, R, deg, o = {}) => segSvg({ x: ax, y: ay }, { x: ax + Math.cos(deg * RAD) * R, y: ay + Math.sin(deg * RAD) * R }, { tone: o.tone ?? PENCIL, width: o.width ?? INK_W.thin });
export { away };

// -- Wave 2 (L01-L03): unit cubes, cubelets, a growing cube, a folding net, stacks, a rolling sheet, sections -----------

const viewSign = (v) => [Math.sin(v.rot * RAD) >= 0 ? 1 : -1, Math.cos(v.rot * RAD) >= 0 ? 1 : -1];
const polyD = (pts) => `M${pts.map((q) => `${f1(q.x)} ${f1(q.y)}`).join('L')}Z`;
const faceSvg = (pts, fill, stroke, w) => `<path d="${polyD(pts)}" style="fill:${fill};stroke:${stroke};stroke-width:${w};stroke-linejoin:round"/>`;
const wTop = (fam) => fillOf(fam), wSide = (fam) => fillOf(fam, true);

/** Visible faces of the axis-aligned box a..b (world min / max corners) under v (tilt > 0): the x side, the y side, the top. skip { right, front, top ... } leaves faces out. Each { name, top, pts (stage), q (world quad) }. */
function boxFaces(v, a, b, skip = {}) {
  const [sx, sy] = viewSign(v), out = [];
  const F = (name, top, q) => { if (!skip[name]) out.push({ name, top, q, pts: q.map((p) => proj(v, p)) }); };
  const x = sx > 0 ? b[0] : a[0], y = sy > 0 ? b[1] : a[1];
  F(sx > 0 ? 'right' : 'left', false, [[x, a[1], a[2]], [x, b[1], a[2]], [x, b[1], b[2]], [x, a[1], b[2]]]);
  F(sy > 0 ? 'front' : 'back', false, [[a[0], y, a[2]], [b[0], y, a[2]], [b[0], y, b[2]], [a[0], y, b[2]]]);
  F('top', true, [[a[0], a[1], b[2]], [b[0], a[1], b[2]], [b[0], b[1], b[2]], [a[0], b[1], b[2]]]);
  return out;
}
/** Painter key of grid cell (i, j, k) under v: draw ascending (layer by layer, then back to front). */
const cellKey = (v, i, j, kz) => { const [sx, sy] = viewSign(v); return kz * 1e4 + sx * i + sy * j; };

/** Letters l, w, h on a cuboid g's visible edges (as cuboidSvg places them). */
function boxLetterParts(g, o) {
  const p = o.prefix ?? '', nm = { l: 'l', w: 'w', h: 'h', ...(o.names ?? {}) }, P = g.P;
  const ctr = P.reduce((s, q) => ({ x: s.x + q.x / P.length, y: s.y + q.y / P.length }), { x: 0, y: 0 }), vis = g.edges.filter((e) => e.vis);
  const pick = (test) => vis.filter(test).sort((a, b) => (P[b.a].y + P[b.b].y) - (P[a.a].y + P[a.b].y))[0];
  const along = (e, ax) => Math.abs(sub(g.verts[e.b], g.verts[e.a])[ax]) > 1e-9;
  const el = pick((e) => along(e, 0)), ew = pick((e) => along(e, 1)), eh = vis.filter((e) => along(e, 2)).sort((a, b) => P[a.a].x - P[b.a].x)[0];
  return [['l', el], ['w', ew], ['h', eh]].filter(([, e]) => e).map(([key, e]) => ({ key, id: p + (o.ids?.[key] ?? key), svg: letter(besideSpot(P[e.a], P[e.b], ctr, 24), nm[key]) }));
}

/**
 * Unit cubes packed in a cuboid g (cuboidFor, whole-number l, w, h): the first count cubes in fill order (along l, then w
 * from the back, then up a layer) drawn solid (top tone / side tone, ink edges; only faces you can see, depth sorted),
 * the rest of the cuboid an empty outline with its hidden edges dashed. @opts count (all), layer (true: the layer of the
 * last cube; or a layer index: its cubes in their own group, and the rest dimmed unless o.lit), fill ('filling'), edge
 * (px, 1.7), letters, names, lit, prefix. ids cubes, layer, outline, l, w, h. Sets g.count, g.layerAt.
 */
export function cubesSvg(g, o = {}) {
  const id = ids(o, { cubes: 'cubes', layer: 'layer', outline: 'outline' }), nl = Math.round(g.l), nw = Math.round(g.w), nh = Math.round(g.h);
  const per = nl * nw, count = Math.max(0, Math.min(per * nh, Math.round(o.count ?? per * nh))), fam = o.fill ?? 'filling', ew = o.edge ?? 1.7;
  const cur = o.layer == null || o.layer === false ? -1 : o.layer === true ? Math.max(0, Math.ceil(count / per) - 1) : o.layer;
  const has = new Set(), cells = [], grp = { below: '', layer: '', above: '' }, x0 = -g.l / 2, y0 = -g.w / 2, P = g.P, parts = [];
  for (let q = 0; q < count; q++) { const kz = Math.floor(q / per), r = q % per, j = Math.floor(r / nl), i = r % nl; cells.push([i, j, kz]); has.add(`${i},${j},${kz}`); }
  cells.sort((A, B) => cellKey(g.v, ...A) - cellKey(g.v, ...B));
  for (const [i, j, kz] of cells) {
    const skip = { right: has.has(`${i + 1},${j},${kz}`), left: has.has(`${i - 1},${j},${kz}`), front: has.has(`${i},${j + 1},${kz}`), back: has.has(`${i},${j - 1},${kz}`), top: has.has(`${i},${j},${kz + 1}`) };
    const s = boxFaces(g.v, [x0 + i, y0 + j, kz], [x0 + i + 1, y0 + j + 1, kz + 1], skip).map((fc) => faceSvg(fc.pts, fc.top ? wTop(fam) : wSide(fam), INK, ew)).join('');
    grp[cur < 0 || kz < cur ? 'below' : kz === cur ? 'layer' : 'above'] += s;
  }
  parts.push({ key: 'outline', id: id.outline, svg: g.edges.filter((e) => !e.vis).map((e) => segSvg(P[e.a], P[e.b], { width: INK_W.hidden, dash: true })).join('') });
  parts.push({ key: 'cubes', id: id.cubes, svg: grp.below }, { key: 'layer', id: id.layer, svg: grp.layer }, { key: 'cubes', id: id.cubes, svg: grp.above });
  parts.push({ key: 'outline', id: id.outline, svg: g.edges.filter((e) => e.vis).map((e) => segSvg(P[e.a], P[e.b])).join('') });
  if (o.letters !== false) parts.push(...boxLetterParts(g, o));
  g.count = count; g.layerAt = cur;
  return lit(parts, o.lit !== undefined ? o.lit : cur >= 0 ? ['layer', 'outline', 'l', 'w', 'h'] : null);
}

/**
 * An n x n x n cube (n <= 6) of unit cubelets, centred, each pushed apart by explode (0..1: gaps of gap x explode along x,
 * y and z equally). The view is fitted to the cube at fitExplode (1), so k stays fixed while it explodes. @opts n (3),
 * explode (0), gap (0.6), fitExplode (1), k, tilt (TILT.box), rot (30), pad. Returns c { kind, v, k, n, explode, cells
 * [{ i, j, k, a, b }] (painter order), verts, P, faces, edges (the whole cube at explode 0) }.
 */
export function cubeletsFor(box, o = {}) {
  const n = Math.max(1, Math.min(6, Math.round(o.n ?? 3))), gap = o.gap ?? 0.6, e = Math.max(0, Math.min(1, o.explode ?? 0));
  const S = (n + (n - 1) * gap * (o.fitExplode ?? 1)) / 2, corners = [];
  for (const x of [-S, S]) for (const y of [-S, S]) for (const z of [-S, S]) corners.push([x, y, z]);
  const v = fitView(box, corners, { k: o.k, pad: o.pad, tilt: o.tilt ?? TILT.box, rot: o.rot ?? 30 });
  const step = 1 + gap * e, half = (n + (n - 1) * gap * e) / 2, cells = [];
  for (let kz = 0; kz < n; kz++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = [-half + i * step, -half + j * step, -half + kz * step];
    cells.push({ i, j, k: kz, a, b: a.map((c) => c + 1) });
  }
  cells.sort((A, B) => cellKey(v, A.i, A.j, A.k) - cellKey(v, B.i, B.j, B.k));
  const h0 = n / 2, verts = [[-h0, -h0, -h0], [h0, -h0, -h0], [h0, h0, -h0], [-h0, h0, -h0], [-h0, -h0, h0], [h0, -h0, h0], [h0, h0, h0], [-h0, h0, h0]];
  const faces = polyFaces(v, verts, [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [3, 2, 6, 7], [0, 3, 7, 4], [1, 2, 6, 5]]);
  return { kind: 'cubelets', v, k: v.k, n, explode: e, gap, cells, verts, P: verts.map((p) => proj(v, p)), faces, edges: polyEdges(faces) };
}

/** Faces of cubelet (i, j, k) on the big cube's surface (0-3; n = 1: 6). */
export const paintedCount = (i, j, k, n) => paintedFaces(i, j, k, n).length;
/** Which faces of cubelet (i, j, k) lie on the big cube's surface: names left, right, back, front, bottom, top. */
export function paintedFaces(i, j, k, n) {
  const out = [];
  if (i === 0) out.push('left'); if (i === n - 1) out.push('right');
  if (j === 0) out.push('back'); if (j === n - 1) out.push('front');
  if (k === 0) out.push('bottom'); if (k === n - 1) out.push('top');
  return out;
}

/**
 * The cubelets: visible faces only, depth sorted. Closed (explode < 0.02): only the big cube's outer faces, no seams, its
 * outline (hidden edges dashed under the faces) and, with o.cuts, the n - 1 knife lines on each visible face. Exploded:
 * every cubelet with ink edges. @opts cls (fn (i, j, k) -> class key: each class its own group 'cl-' + key), tones
 * ('filling' | 'skin' | 'painted': skin tone only on faces on the big cube's surface, the rest plain paper | fn (i, j, k,
 * face, isTop) -> fill), cuts, outline (true), hiddenOver (closed: dashed hidden edges over the faces), edge (px), lit, prefix. ids cl-<key> (or cubes), outline, cuts.
 */
export function cubeletsSvg(c, o = {}) {
  const p = o.prefix ?? '', n = c.n, closed = c.explode < 0.02, tones = o.tones ?? 'filling', plain = 'var(--sim-bg-surface)', parts = [], ew = o.edge ?? (n <= 4 ? 2 : 1.6);
  const fillFor = (cl, fc) => (typeof tones === 'function' ? tones(cl.i, cl.j, cl.k, fc.name, fc.top) ?? plain
    : tones === 'painted' ? (paintedFaces(cl.i, cl.j, cl.k, n).includes(fc.name) ? fillOf('skin', !fc.top) : plain) : fillOf(tones, !fc.top));
  const hid = { key: 'outline', id: `${p}outline`, svg: c.edges.filter((e) => !e.vis).map((e) => segSvg(c.P[e.a], c.P[e.b], { width: INK_W.hidden, dash: true })).join('') };
  if (closed && o.outline !== false && !o.hiddenOver) parts.push(hid);
  for (const cl of c.cells) {
    const skip = closed ? { right: cl.i < n - 1, left: cl.i > 0, front: cl.j < n - 1, back: cl.j > 0, top: cl.k < n - 1 } : {};
    const fcs = boxFaces(c.v, cl.a, cl.b, skip);
    if (!fcs.length) continue;
    const key = o.cls ? `cl-${o.cls(cl.i, cl.j, cl.k)}` : 'cubes';
    parts.push({ key, id: p + key, svg: fcs.map((fc) => { const fl = fillFor(cl, fc); return faceSvg(fc.pts, fl, closed ? fl : INK, closed ? 1 : ew); }).join('') });
  }
  if (closed && o.cuts) {
    let d = '';
    c.faces.forEach((fc) => { if (fc.vis) d += faceGrid(c.v, fc.i.map((i) => c.verts[i]), n, n); });
    parts.push({ key: 'cuts', id: `${p}cuts`, svg: `<path d="${d}" style="fill:none;stroke:${INK};stroke-width:2;stroke-linecap:round"/>` });
  }
  if (closed && o.outline !== false && o.hiddenOver) parts.push(hid);
  if (closed && o.outline !== false) parts.push({ key: 'outline', id: `${p}outline`, svg: c.edges.filter((e) => e.vis).map((e) => segSvg(c.P[e.a], c.P[e.b])).join('') });
  return lit(parts, o.lit);
}

/** Growing a cube a -> a + 1: the old cube and the seven new pieces, each a box in the 2 x 2 x 2 split at x = a, y = 0, z = a. */
const GROW = [['old', 0, 1, 0], ['slab-top', 0, 1, 1], ['slab-right', 1, 1, 0], ['slab-back', 0, 0, 0], ['rod-1', 1, 1, 1], ['rod-2', 0, 0, 1], ['rod-3', 1, 0, 0], ['corner', 1, 0, 1]];
/**
 * The cube of edge a grown to a + 1 at true positions: old cube; slab-top (a x a x 1), slab-right, slab-back (on the far
 * side) meeting at ONE corner; rod-1 (top-right), rod-2 (top-back), rod-3 (right-back) (a x 1 x 1); corner (1 x 1 x 1).
 * Each new piece pushed out along its own outward direction by dist x explode (number: every new piece; or
 * { 'slab-top': 0..1, ... }; 1 -> 0 is a drop-in). @opts a (3), explode (0), dist (1.2), fitExplode (1), k, tilt, rot (30), pad.
 * Returns g { kind, v, k, a, parts [{ key, a, b, cell }] (painter order) }.
 */
export function growFor(box, o = {}) {
  const a = o.a ?? 3, D = o.dist ?? 1.2, cx = (a + 1) / 2, cy = (a - 1) / 2;
  const span = (c, ax) => (ax === 1 ? (c ? [0, a] : [-1, 0]) : (c ? [a, a + 1] : [0, a]));
  const at = (ex) => GROW.map(([key, i, j, kz]) => {
    const e = key === 'old' ? 0 : typeof ex === 'number' ? ex : ex?.[key] ?? 0, dir = [i, j ? 0 : -1, kz];
    const lo = [span(i, 0)[0] - cx, span(j, 1)[0] - cy, span(kz, 2)[0]], hi = [span(i, 0)[1] - cx, span(j, 1)[1] - cy, span(kz, 2)[1]];
    return { key, cell: [i, j, kz], a: add3(lo, dir, D * e), b: add3(hi, dir, D * e) };
  });
  const fit = at(o.fitExplode ?? 1).concat(at(0)).flatMap((q) => [q.a, q.b, [q.a[0], q.b[1], q.a[2]], [q.b[0], q.a[1], q.b[2]]]);
  const v = fitView(box, fit, { k: o.k, pad: o.pad, tilt: o.tilt ?? TILT.box, rot: o.rot ?? 30 });
  const parts = at(o.explode ?? 0).sort((A, B) => cellKey(v, ...A.cell) - cellKey(v, ...B.cell));
  return { kind: 'grow', v, k: v.k, a, parts };
}

/** The growing cube: each piece its own group (two tones, ink edges, unit lines on its visible faces). @opts show (keys to draw; all), fill ('filling', the old cube), newFill ('filling'), grid (true), lit, prefix. ids old, slab-top, slab-right, slab-back, rod-1, rod-2, rod-3, corner. */
export function growSvg(g, o = {}) {
  const p = o.prefix ?? '', show = o.show ? new Set(o.show) : null, out = [];
  for (const q of g.parts) {
    if (show && !show.has(q.key)) continue;
    const fam = q.key === 'old' ? o.fill ?? 'filling' : o.newFill ?? 'filling', size = sub(q.b, q.a).map((c) => Math.round(c));
    const s = boxFaces(g.v, q.a, q.b).map((fc) => {
      let d = faceSvg(fc.pts, fc.top ? wTop(fam) : wSide(fam), INK, INK_W.line - 0.5);
      if (o.grid !== false) {
        const n1 = fc.top ? size[0] : fc.name === 'right' || fc.name === 'left' ? size[1] : size[0], n2 = fc.top ? size[1] : size[2];
        const gd = faceGrid(g.v, fc.q, n1, n2);
        if (gd) d += `<path d="${gd}" style="fill:none;stroke:${INK};stroke-width:${INK_W.thin};opacity:0.7"/>`;
      }
      return d;
    }).join('');
    out.push({ key: q.key, id: p + q.key, svg: s });
  }
  return lit(out, o.lit);
}

/**
 * A cuboid net (cuboidNetFor) folding up: f 0 = the flat net seen face-on on graph paper (same k, same layout), f 1 = the
 * closed cuboid in the cast's view (rot 30, tilt TILT.box). Bottom stays on the paper; front turns about the bottom's edge,
 * top about the front, back about the top, the two sides about the front's sides: every face a rigid rectangle at true
 * size (k fixed), depth sorted; outside of the paper in the side tone, inside / lit top in the lit tone. The view turns
 * the paper round (rot 180 -> 30) and tips (f 0-0.5); the faces fold f 0.15-1; hidden edges dashed as it closes.
 * The net's left rectangle (face-right here) ends on the right of the box. Zoom (default): k goes from the net's k (f 0)
 * to the k that fits the closed cuboid in n.box (one k per frame, every face true shape); zoom false keeps the net's k.
 * Pair text only on faces turned well toward you (>= 55 percent of their true area). @opts pairs (true: 'l x w' letters,
 * 'num': the numbers), grid (true), zoom (true), pad (40), maxK, rot, tilt (end view), fill ('skin'), hinges (true), lit, prefix. ids face-<name>, hinges, hidden, grid.
 */
export function cuboidFoldSvg(n, f, o = {}) {
  const p = o.prefix ?? '', l = n.l, w = n.w, h = n.h, k = n.k, fam = o.fill ?? 'skin';
  const vb = smooth01(f / 0.5), fb = smooth01((f - 0.15) / 0.85), A = (Math.PI / 2) * fb, rot1 = o.rot ?? 30, tilt1 = o.tilt ?? TILT.box;
  const box0 = [[-l / 2, -w / 2, 0], [l / 2, -w / 2, 0], [l / 2, w / 2, 0], [-l / 2, w / 2, 0], [-l / 2, -w / 2, h], [l / 2, -w / 2, h], [l / 2, w / 2, h], [-l / 2, w / 2, h]];
  const k1 = o.zoom === false ? k : fitView(n.box, box0, { tilt: tilt1, rot: rot1, pad: o.pad ?? 40, maxK: o.maxK }).k, kv = k + (k1 - k) * vb;
  const tilt = 1 + (tilt1 - 1) * vb, rot = 180 + (rot1 - 180) * vb;
  const c = Math.cos(A), s = Math.sin(A), u1 = [0, c, s], u2 = [0, Math.cos(2 * A), Math.sin(2 * A)], u3 = [0, Math.cos(3 * A), Math.sin(3 * A)];
  const eR = [c, -s * s, s * c], eL = [-c, -s * s, s * c], X = [1, 0, 0];
  const quad = (O, U, ul, V, vl) => [O, add3(O, U, ul), add3(add3(O, U, ul), V, vl), add3(O, V, vl)];
  const H0 = [-l / 2, w / 2, 0], E1 = add3(H0, u1, h), E2 = add3(E1, u2, w), Hr = [l / 2, w / 2, 0];
  const faces = [
    { name: 'bottom', q: quad([-l / 2, -w / 2, 0], X, l, [0, 1, 0], w), nrm: [0, 0, -1], dims: [[l, 'l'], [w, 'w']] },
    { name: 'front', q: quad(H0, X, l, u1, h), nrm: [0, s, -c], dims: [[h, 'h'], [l, 'l']] },
    { name: 'top', q: quad(E1, X, l, u2, w), nrm: [0, u2[2], -u2[1]], dims: [[l, 'l'], [w, 'w']] },
    { name: 'back', q: quad(E2, X, l, u3, h), nrm: [0, u3[2], -u3[1]], dims: [[h, 'h'], [l, 'l']] },
    { name: 'right', q: quad(Hr, u1, h, eR, w), nrm: cross(u1, eR), dims: [[w, 'w'], [h, 'h']] },
    { name: 'left', q: quad(H0, u1, h, eL, w), nrm: cross(eL, u1), dims: [[w, 'w'], [h, 'h']] },
  ];
  const allPts = faces.flatMap((fc) => fc.q), foldPad = 12 * smooth01(f / 0.15);
  const kFit = fitView(n.box, allPts, { tilt, rot, pad: foldPad }).k;
  const v = fitView(n.box, allPts, { k: Math.min(kv, kFit), tilt, rot });
  const eye = [Math.sin(v.rot * RAD), Math.cos(v.rot * RAD), v.tilt], parts = [];
  if (o.grid !== false && vb < 0.999) {
    const op = 0.35 * (1 - smooth01(f / 0.3)), xa = -l / 2 - w - 0.5, xb = l / 2 + w + 0.5, ya = -w / 2 - 0.5, yb = w / 2 + 2 * h + w + 0.5;
    let d = '';
    const ln = (P3, Q3) => { const P = proj(v, P3), Q = proj(v, Q3); d += `M${f1(P.x)} ${f1(P.y)}L${f1(Q.x)} ${f1(Q.y)}`; };
    for (let x = -l / 2 + Math.ceil(xa + l / 2); x <= xb; x += 1) ln([x, ya, 0], [x, yb, 0]);
    for (let y = -w / 2 + Math.ceil(ya + w / 2); y <= yb; y += 1) ln([xa, y, 0], [xb, y, 0]);
    if (op > 0.01) parts.push({ key: 'grid', id: `${p}grid`, svg: `<path d="${d}" style="fill:none;stroke:${PENCIL};stroke-width:1;opacity:${op.toFixed(2)}"/>` });
  }
  const depth = (q) => dot3(turn(v, q.reduce((S, P) => add3(S, P, 0.25), [0, 0, 0])), [0, 1, v.tilt]);
  faces.forEach((fc) => { fc.d = depth(fc.q); fc.out = dot3(fc.nrm, eye) > 0; fc.pts = fc.q.map((P) => proj(v, P)); });
  for (const fc of [...faces].sort((a, b) => a.d - b.d)) {
    const fill = fc.out ? fillOf(fam, fc.nrm[2] < 0.7) : fillOf(fam);
    let svg = faceSvg(fc.pts, fill, INK, INK_W.line);
    if (o.pairs) {
      const pts = fc.pts, area = Math.abs(pts.reduce((S, P, i) => { const Q = pts[(i + 1) % pts.length]; return S + P.x * Q.y - Q.x * P.y; }, 0)) / 2;
      if (area > 0.55 * kv * kv * fc.dims[0][0] * fc.dims[1][0]) {
        const C = pts.reduce((S, P) => ({ x: S.x + P.x / 4, y: S.y + P.y / 4 }), { x: 0, y: 0 });
        const t = o.pairs === 'num' ? `${numText(fc.dims[0][0])} x ${numText(fc.dims[1][0])}` : `${fc.dims[0][1]} x ${fc.dims[1][1]}`;
        svg += `<text x="${f1(C.x)}" y="${f1(C.y + TEXT.small * 0.36)}" text-anchor="middle" style="fill:var(--sim-label);font-size:${TEXT.small}px;font-family:var(--sim-font-display, var(--sim-font))${o.pairs === 'num' ? '' : ';font-style:italic'}">${esc(t)}</text>`;
      }
    }
    parts.push({ key: `face-${fc.name}`, id: `${p}face-${fc.name}`, svg });
  }
  const hv = smooth01((fb - 0.85) / 0.15);
  if (hv > 0.01) {
    const d = faces.filter((fc) => !fc.out).map((fc) => fc.pts.map((P, i) => segSvg(P, fc.pts[(i + 1) % 4], { width: INK_W.hidden, dash: true })).join('')).join('');
    parts.push({ key: 'hidden', id: `${p}hidden`, svg: `<g style="opacity:${hv.toFixed(2)}">${d}</g>` });
  }
  const hg = 1 - smooth01((f - 0.7) / 0.3);
  if (o.hinges !== false && hg > 0.01) {
    const segs = [[H0, add3(H0, X, l)], [E1, add3(E1, X, l)], [E2, add3(E2, X, l)], [Hr, add3(Hr, u1, h)], [H0, add3(H0, u1, h)]];
    parts.push({ key: 'hinges', id: `${p}hinges`, svg: `<g style="opacity:${hg.toFixed(2)}">${segs.map(([P, Q]) => segSvg(proj(v, P), proj(v, Q), { tone: ROLE.h, width: 4 })).join('')}</g>` });
  }
  n.view = v;
  return lit(parts, o.lit);
}

/** A horizontal band of cylinder g between heights z0 and z1: side (side tone), side lines, front bottom arc, optional top. */
function cylBand(g, z0, z1, top, fam, o = {}) {
  const v = g.v, r = g.r, Eb = ringOf(v, r, z0), Et = ringOf(v, r, z1), Lb = ellipseAt(Eb, 180), Rb = ellipseAt(Eb, 0), Lt = ellipseAt(Et, 180), Rt = ellipseAt(Et, 0);
  const side = `M${f1(Lt.x)} ${f1(Lt.y)}L${f1(Lb.x)} ${f1(Lb.y)}A${f1(Eb.rx)} ${f1(Eb.ry)} 0 0 0 ${f1(Rb.x)} ${f1(Rb.y)}L${f1(Rt.x)} ${f1(Rt.y)}A${f1(Et.rx)} ${f1(Et.ry)} 0 0 1 ${f1(Lt.x)} ${f1(Lt.y)}Z`;
  let s = `<path d="${side}" style="fill:${wSide(fam)};stroke:none"/>` + segSvg(Lt, Lb) + segSvg(Rt, Rb)
    + `<path d="${ellipseArcD(Eb, 0, 180)}" style="fill:none;stroke:${INK};stroke-width:${o.bottomW ?? INK_W.line}"/>`;
  if (top) s += `<ellipse cx="${f1(Et.x)}" cy="${f1(Et.y)}" rx="${f1(Et.rx)}" ry="${f1(Et.ry)}" style="fill:${wTop(fam)};stroke:${o.topTone ?? INK};stroke-width:${o.topW ?? INK_W.line}"/>`;
  return s;
}
/** A horizontal band of cuboid g (l x w) between z0 and z1: visible faces (two tones, ink edges), optional top. */
function boxBand(g, z0, z1, top, fam, o = {}) {
  return boxFaces(g.v, [-g.l / 2, -g.w / 2, z0], [g.l / 2, g.w / 2, z1], { top: !top })
    .map((fc) => faceSvg(fc.pts, fc.top ? wTop(fam) : wSide(fam), fc.top && o.topTone ? o.topTone : INK, fc.top && o.topW ? o.topW : INK_W.line)).join('');
}

/**
 * A stack of thin equal layers on the base of g (cuboidFor: cards, base l x w; cylinderFor: khakhras, base circle r):
 * n layers of thickness t = height / total (true scale), layer lines thin ink on the front only (above 40 layers every
 * m-th line, m = ceil(n / 40)); the top layer its own group; drop (0..1) one more layer falling from dropFrom above the
 * stack and landing flat on it; h a bracket on the right (o.hText, default the letter h). Fit g with headroom when you
 * drop near the full height (g.h = height + dropFrom). @opts total (n), height (g.h), drop, dropFrom (max(4t, 0.25 height)),
 * fill ('filling'), topLit (lights layer-top + drop, dims the rest), hText, lit, prefix. ids stack, layer-top, drop, h.
 * Sets g.stack { t, H, m }.
 */
export function stackSvg(g, n, o = {}) {
  const id = ids(o, { stack: 'stack', top: 'layer-top', drop: 'drop', h: 'h' }), full = o.height ?? g.h, total = o.total ?? Math.max(1, n);
  const t = full / total, H = n * t, m = Math.max(1, Math.ceil(n / 40)), fam = o.fill ?? 'filling', v = g.v, k = g.k, cyl = g.kind === 'cylinder', parts = [];
  const band = (z0, z1, top, bo) => (cyl ? cylBand(g, z0, z1, top, fam, bo) : boxBand(g, z0, z1, top, fam, bo));
  let body = '';
  if (n > 1) {
    body += band(0, H - t, false);
    let d = '';
    for (let i = 1; i < n - 1; i++) {
      if (i % m) continue;
      if (cyl) d += ellipseArcD(ringOf(v, g.r, i * t), 0, 180);
      else boxFaces(v, [-g.l / 2, -g.w / 2, 0], [g.l / 2, g.w / 2, H], { top: true }).forEach((fc) => { const P = fc.pts[0], Q = fc.pts[1]; d += `M${f1(P.x)} ${f1(P.y - k * i * t)}L${f1(Q.x)} ${f1(Q.y - k * i * t)}`; });
    }
    if (d) body += `<path d="${d}" style="fill:none;stroke:${INK};stroke-width:1.2;opacity:0.85"/>`;
  }
  if (cyl) body += ellipseRimSvg(ringOf(v, g.r, 0), { hidden: [180, 360], width: n ? INK_W.hidden : INK_W.line, dash: DASH, tone: n ? INK : PENCIL });
  else {
    const [sx, sy] = viewSign(v), xh = sx > 0 ? -g.l / 2 : g.l / 2, yh = sy > 0 ? -g.w / 2 : g.w / 2, Hh = Math.max(H, 0);
    body += [[[xh, yh, 0], [xh, yh, Hh]], [[xh, yh, 0], [-xh, yh, 0]], [[xh, yh, 0], [xh, -yh, 0]]].map(([P, Q]) => segSvg(proj(v, P), proj(v, Q), { width: INK_W.hidden, dash: true })).join('');
  }
  parts.push({ key: 'stack', id: id.stack, svg: body });
  if (n >= 1) parts.push({ key: 'layer-top', id: id.top, svg: band(H - t, H, true, { bottomW: n > 1 ? 1.2 : INK_W.line, topTone: o.topLit ? ser(ROLE.filling) : undefined, topW: o.topLit ? INK_W.lit : undefined }) });
  if (o.drop != null) {
    const z0 = H + (1 - smooth01(o.drop)) * (o.dropFrom ?? Math.max(4 * t, 0.25 * full));
    parts.push({ key: 'drop', id: id.drop, svg: band(z0, z0 + t, true) });
  }
  if (o.h !== false && n > 0) {
    const R = cyl ? ellipseAt(ringOf(v, g.r, 0), 0) : g.P.slice(0, 4).reduce((a, b) => (b.x > a.x ? b : a)), x = R.x + 24, y0 = R.y, y1 = R.y - k * H;
    parts.push({ key: 'h', id: id.h, svg: `<path d="M${f1(x - 8)} ${f1(y0)}H${f1(x)}V${f1(y1)}H${f1(x - 8)}" style="fill:none;stroke:${col(ROLE.h)};stroke-width:2.5;stroke-linejoin:round"/>`
      + letter({ x: x + 22, y: (y0 + y1) / 2 }, o.hText ?? 'h', { tone: ROLE.h, italic: true }) });
  }
  g.stack = { t, H, m };
  return lit(parts, o.lit !== undefined ? o.lit : o.topLit ? ['layer-top', 'drop', 'h'] : null);
}

/**
 * A sheet w (the edge that goes round) by h, standing face-on, to roll into a cylinder of r = w / (2 pi). The view fits the
 * flat sheet and the closed cylinder, keeping foot px free below for the len label. Pass one k to both rolls of one sheet
 * (k = the smaller). @opts w (21), h (29.7), foot (40), k,
 * tilt (TILT.round), pad, maxK. Returns g { kind, v, k, w, h, r }.
 */
export function rollFor(box, o = {}) {
  const w = o.w ?? 21, h = o.h ?? 29.7, r = w / (2 * Math.PI);
  box = { ...box, h: box.h - (o.foot ?? 40) };
  const v = fitView(box, [[-w / 2, 0, 0], [w / 2, 0, h], [-r, r, 0], [r, r, h], [0, 2 * r, 0], [0, 2 * r, h]], { tilt: o.tilt ?? TILT.round, rot: 0, k: o.k, pad: o.pad, maxK: o.maxK });
  return { kind: 'roll', v, k: v.k, w, h, r };
}

/**
 * Rolling the sheet: f 0 the flat rectangle (w by h, true scale; graph paper behind it when o.grid, fading out by f 0.35),
 * f 1 the closed curved surface (seam at the front). In between the sheet curls round a circle of radius r / f (eased):
 * width fixed at w, height h, edges straight; the middle of the sheet stays at the back. Inside of the paper lit tone,
 * outside side tone; hidden stretches of the bottom edge dashed. @opts grid, fill ('skin'), lenText ('2 pi r'), len
 * (true), hText ('h'), n (strips, 64), lit, prefix. ids grid, sheet, seam, len (the bottom edge lit + its label), h.
 * Sets g.rho (current radius, Infinity when flat).
 */
export function rollSvg(g, f, o = {}) {
  const id = ids(o, { grid: 'grid', sheet: 'sheet', seam: 'seam', len: 'len', h: 'h' }), v = g.v, W = g.w, Hh = g.h, N = o.n ?? 64, fam = o.fill ?? 'skin', parts = [];
  const kap = smooth01(f) / g.r, phiMax = (kap * W) / 2;
  const XY = (s) => (kap < 1e-6 ? [s, 0] : [Math.sin(kap * s) / kap, (1 - Math.cos(kap * s)) / kap]);
  const at = (s, z) => { const [X, Y] = XY(s); return proj(v, [X, Y, z]); };
  const ss = Array.from({ length: N + 1 }, (_, i) => -W / 2 + (W * i) / N);
  if (o.grid) {
    const op = 1 - smooth01(f / 0.35), A = at(-W / 2, Hh), Bq = proj(v, [W / 2, 0, 0]), m = g.k * 0.5;
    if (op > 0.01) parts.push({ key: 'grid', id: id.grid, svg: `<g style="opacity:${op.toFixed(2)}">${graphPaper({ x: A.x - m, y: A.y - m, w: Bq.x - A.x + 2 * m, h: Bq.y - A.y + 2 * m }, g.k, { x0: A.x, y0: A.y })}</g>` });
  }
  const strips = [];
  for (let i = 0; i < N; i++) { const sm = (ss[i] + ss[i + 1]) / 2; strips.push({ i, Y: XY(sm)[1], outer: Math.cos(kap * sm) < 0 }); }
  strips.sort((a, b) => a.Y - b.Y);
  let sheet = strips.map((st) => { const a = ss[st.i], b = ss[st.i + 1], fl = fillOf(fam, st.outer); return faceSvg([at(a, 0), at(b, 0), at(b, Hh), at(a, Hh)], fl, fl, 1); }).join('');
  const hidden = (s) => { const ph = Math.abs(kap * s); return kap >= 1e-6 && ph < Math.PI / 2 && Math.PI - ph <= phiMax && (v.tilt * 2 * Math.cos(ph)) / kap <= Hh; };
  const runs = (z, tone, wd) => {
    let out = '', cur = null, d = '';
    const flush = () => { if (d) out += `<path d="${d}" style="fill:none;stroke:${tone};stroke-width:${wd};stroke-linecap:round;stroke-linejoin:round${cur ? `;stroke-dasharray:${DASH}` : ''}"/>`; };
    ss.forEach((s, i) => {
      const P = at(s, z), hd = z === 0 && hidden(s);
      if (hd !== cur && i) { d += `L${f1(P.x)} ${f1(P.y)}`; flush(); d = `M${f1(P.x)} ${f1(P.y)}`; cur = hd; return; }
      if (!i) { cur = hd; d = `M${f1(P.x)} ${f1(P.y)}`; } else d += `L${f1(P.x)} ${f1(P.y)}`;
    });
    flush();
    return out;
  };
  sheet += runs(Hh, INK, INK_W.line) + runs(0, INK, INK_W.line);
  parts.push({ key: 'sheet', id: id.sheet, svg: sheet });
  parts.push({ key: 'seam', id: id.seam, svg: segSvg(at(-W / 2, 0), at(-W / 2, Hh)) + segSvg(at(W / 2, 0), at(W / 2, Hh)) });
  const bottom = ss.map((s) => ({ s, P: at(s, 0) })), yMax = Math.max(...bottom.map((q) => q.P.y));
  if (o.len !== false) {
    const low = bottom.filter((q) => q.P.y >= yMax - 0.5).sort((a, b) => Math.abs(a.s) - Math.abs(b.s))[0].P;
    parts.push({ key: 'len', id: id.len, svg: runs(0, ser(ROLE.arc), INK_W.lit) + letter({ x: low.x, y: low.y + 30 }, o.lenText ?? `2${PI_CH}r`, { italic: false }) });
  }
  if (o.h !== false) {
    const R = bottom.reduce((a, b) => (b.P.x > a.P.x ? b : a));
    parts.push({ key: 'h', id: id.h, svg: letter({ x: R.P.x + 24, y: R.P.y - (g.k * Hh) / 2 }, o.hText ?? 'h', { tone: ROLE.h, italic: true }) });
  }
  g.rho = kap < 1e-6 ? Infinity : 1 / kap;
  return lit(parts, o.lit);
}

/**
 * A cutting plane through a right cylinder g (cylinderFor) and the cut face (FILLING). kind 'across': plane parallel to the
 * base at height z (cut face: the circle, drawn as its ellipse); 'along': plane through the axis, turned turn degrees about
 * it (cut face: rectangle 2r by h); 'slant': plane through the axis point at height z, tilted angle degrees (cut face: an
 * ellipse; the tilt is capped so the cut stays between the ends). Plane: a thin outlined parallelogram margin x r across.
 * @opts kind, z (h / 2), turn (25), angle (30), margin (1.4), lit, prefix. ids plane, cut. Sets g.slant (degrees used).
 */
export function sectionSvg(g, o = {}) {
  const id = ids(o, { plane: 'plane', cut: 'cut' }), v = g.v, r = g.r, h = g.h, kind = o.kind ?? 'across', R = r * (o.margin ?? 1.4), tu = (o.turn ?? 25) * RAD;
  const ring = (fn) => Array.from({ length: 72 }, (_, i) => fn(i * 5 * RAD));
  let plane, cut;
  if (kind === 'along') {
    const u = [Math.cos(tu), Math.sin(tu)], z0 = -0.12 * h, z1 = 1.12 * h;
    plane = [[-R, z0], [R, z0], [R, z1], [-R, z1]].map(([a, z]) => proj(v, [u[0] * a, u[1] * a, z]));
    cut = [[-r, 0], [r, 0], [r, h], [-r, h]].map(([a, z]) => proj(v, [u[0] * a, u[1] * a, z]));
  } else if (kind === 'slant') {
    const zc = o.z ?? h / 2, ta = Math.min(Math.tan((o.angle ?? 30) * RAD), (0.95 * Math.min(zc, h - zc)) / r);
    plane = [[-R, -R], [R, -R], [R, R], [-R, R]].map(([x, y]) => proj(v, [x, y, zc + ta * x]));
    cut = ring((t) => proj(v, [r * Math.cos(t), r * Math.sin(t), zc + ta * r * Math.cos(t)]));
    g.slant = Math.atan(ta) / RAD;
  } else {
    const z = o.z ?? h / 2, c = Math.cos(tu), s = Math.sin(tu);
    plane = [[-R, -R], [R, -R], [R, R], [-R, R]].map(([x, y]) => proj(v, [x * c - y * s, x * s + y * c, z]));
    cut = ring((t) => proj(v, [r * Math.cos(t), r * Math.sin(t), z]));
  }
  const parts = [
    { key: 'plane', id: id.plane, svg: `<path d="${polyD(plane)}" style="fill:none;stroke:${PENCIL};stroke-width:2;stroke-linejoin:round"/>` },
    { key: 'cut', id: id.cut, svg: `<path d="${polyD(cut)}" style="fill:${FILL.filling};stroke:${INK};stroke-width:${INK_W.line};stroke-linejoin:round"/>` },
  ];
  return lit(parts, o.lit);
}

/**
 * The cut face laid flat, face-on, at the cylinder's k: 'across' a circle of radius r (r, O), 'along' a rectangle 2r by h
 * ('2r' under it, h beside it), 'slant' an ellipse r by r / cos(angle) (g.slant from sectionSvg, else o.angle).
 * @opts kind, at { x, y } (centre) or box, angle, letters, lit, prefix. ids face, r, d (2r), h, O.
 */
export function sectionFaceSvg(g, o = {}) {
  const id = ids(o, { face: 'face', r: 'r', d: 'd', h: 'h', O: 'O' }), k = g.k, r = g.r, kind = o.kind ?? 'across', L = o.letters !== false, parts = [];
  const c = o.at ?? { x: o.box.x + o.box.w / 2, y: o.box.y + o.box.h / 2 };
  if (kind === 'along') {
    const W = 2 * r * k, H = g.h * k, x = c.x - W / 2, y = c.y - H / 2;
    parts.push({ key: 'face', id: id.face, svg: `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(W)}" height="${f1(H)}" style="fill:${FILL.filling};stroke:${INK};stroke-width:${INK_W.line}"/>` });
    if (L) parts.push({ key: 'd', id: id.d, svg: letter({ x: c.x, y: y + H + 26 }, '2r', { tone: ROLE.r, italic: true }) }, { key: 'h', id: id.h, svg: letter({ x: x + W + 22, y: c.y }, 'h', { tone: ROLE.h }) });
  } else {
    const ry = r * k, rx = kind === 'slant' ? ry / Math.cos((g.slant ?? o.angle ?? 30) * RAD) : ry;
    parts.push({ key: 'face', id: id.face, svg: `<ellipse cx="${f1(c.x)}" cy="${f1(c.y)}" rx="${f1(rx)}" ry="${f1(ry)}" style="fill:${FILL.filling};stroke:${INK};stroke-width:${INK_W.line}"/>` });
    if (kind === 'across') {
      parts.push({ key: 'r', id: id.r, svg: segSvg(c, { x: c.x + rx, y: c.y }, { tone: ROLE.r, width: INK_W.line + 0.5 }) + (L ? letter({ x: c.x + rx / 2, y: c.y - 20 }, 'r') : '') });
      parts.push({ key: 'O', id: id.O, svg: dot(c, { r: 4.5 }) + (L ? letter({ x: c.x - 22, y: c.y - 20 }, 'O') : '') });
    }
  }
  return lit(parts, o.lit);
}

// -- Wave 3 (L07-L08): label spots, packed balls, a crate floor, a brick wall, a sphere in patches, thin pieces --------

const cross2 = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const ptSeg = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L)); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
const ptRect = (p, r) => Math.hypot(Math.max(r.x - p.x, 0, p.x - r.x - r.w), Math.max(r.y - p.y, 0, p.y - r.y - r.h));
const segCross = (a, b, c, d) => cross2(a, b, c) * cross2(a, b, d) < 0 && cross2(c, d, a) * cross2(c, d, b) < 0;
const rectPts = (r) => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];
/** Distance from segment ab to rect r (0 when they touch or cross). */
function segRect(a, b, r) {
  if (ptRect(a, r) === 0 || ptRect(b, r) === 0) return 0;
  const C = rectPts(r);
  for (let i = 0; i < 4; i++) if (segCross(a, b, C[i], C[(i + 1) % 4])) return 0;
  return Math.min(ptRect(a, r), ptRect(b, r), ...C.map((c) => ptSeg(c, a, b)));
}
const inPoly = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c; } return c; };

/**
 * A spot inside face polygon poly (stage pts) for a label box, kept off the face's own edges and every segment in avoid
 * ([[P, Q], ...]: dashed hidden edges, h, r ...) by a grid search: the box must lie inside poly; among spots at least
 * o.enough px clear the one nearest the face centre wins. @opts w, h (box px) or text + size (a chip's box), step (4),
 * enough (24). Returns { x, y (box centre), clear (px), box, fallback (true: nothing fits; the face centre) }.
 */
export function labelSpot(poly, avoid = [], o = {}) {
  const size = o.size ?? TEXT.chip, cb = o.text != null ? chipBox(0, 0, o.text, o) : null;
  const w = o.w ?? cb?.w ?? 40, h = o.h ?? cb?.h ?? size * 1.45, step = o.step ?? 4, enough = o.enough ?? 24;
  const segs = poly.map((p, i) => [p, poly[(i + 1) % poly.length]]).concat(avoid);
  const xs = poly.map((p) => p.x), ys = poly.map((p) => p.y), c = { x: xs.reduce((s, v) => s + v, 0) / xs.length, y: ys.reduce((s, v) => s + v, 0) / ys.length };
  let best = null;
  for (let y = Math.min(...ys) + h / 2; y <= Math.max(...ys) - h / 2; y += step) {
    for (let x = Math.min(...xs) + w / 2; x <= Math.max(...xs) - w / 2; x += step) {
      const r = { x: x - w / 2, y: y - h / 2, w, h };
      if (!rectPts(r).every((q) => inPoly(q, poly))) continue;
      let d = Infinity;
      for (const [a, b] of segs) { d = Math.min(d, segRect(a, b, r)); if (d === 0) break; }
      if (d === 0) continue;
      const score = Math.min(d, enough) - 0.02 * Math.hypot(x - c.x, y - c.y);
      if (!best || score > best.score) best = { x, y, clear: d, score, box: r };
    }
  }
  return best ?? { x: c.x, y: c.y, clear: 0, box: { x: c.x - w / 2, y: c.y - h / 2, w, h }, fallback: true };
}

/**
 * Ball centres (radius r) packed in an l x w x h box (corner at 0), in fill order: along l, row by row from the back, layer
 * by layer up. kind 'square' (every ball above the one below, pitch 2r every way), 'rows' (every second row shifted by r,
 * rows r sqrt 3 apart, layers 2r), 'hollows' (rows as 'rows'; each layer settled into the hollows of the one below:
 * offset (r, r / sqrt 3), layers 2r sqrt(2/3) apart). Whole balls only, inside the box. @opts pitch (row pitch), shift (sideways
 * offset of every second row), layerPitch: overrides (a game may set them; overlaps are then possible: overlapsOf).
 * Returns [{ x, y, z, layer, row }].
 */
export function packCentres(l, w, h, r, kind = 'square', o = {}) {
  const s3 = Math.sqrt(3), py = o.pitch ?? (kind === 'square' ? 2 * r : r * s3), sh = o.shift ?? (kind === 'square' ? 0 : r);
  const pz = o.layerPitch ?? (kind === 'hollows' ? 2 * r * Math.sqrt(2 / 3) : 2 * r), eps = 1e-9, out = [];
  if (py <= 0 || pz <= 0) return out;
  for (let m = 0; r + m * pz <= h - r + eps; m++) {
    const z = r + m * pz, B = kind === 'hollows' && m % 2 === 1, oy = B ? r / s3 : 0;
    for (let j = 0; r + oy + j * py <= w - r + eps; j++) {
      const y = r + oy + j * py;
      for (let x = r + ((j + (B ? 1 : 0)) % 2 ? sh : 0); x <= l - r + eps; x += 2 * r) out.push({ x, y, z, layer: m, row: j });
    }
  }
  return out;
}

/** Spheres packed in a cuboid l x w x h (cuboidFor view). @opts l 16, w 8, h 8, r 2, kind ('square' | 'rows' | 'hollows'), pitch, shift, layerPitch, k, rot (30), tilt, pad. Returns p (a cuboidFor g) + { r, packKind, C [{ x, y, z, layer, row, X (world), P (stage) }], n (balls that fit), layers }. */
export function packFor(box, o = {}) {
  const l = o.l ?? 16, w = o.w ?? 8, h = o.h ?? 8, r = o.r ?? 2, kind = o.kind ?? 'square', vo = { l, w, h, rot: o.rot ?? 30 };
  for (const key of ['k', 'pad', 'tilt']) if (o[key] != null) vo[key] = o[key];
  const g = cuboidFor(box, vo);
  const C = packCentres(l, w, h, r, kind, o).map((c) => { const X = [c.x - l / 2, c.y - w / 2, c.z]; return { ...c, X, P: proj(g.v, X) }; });
  return { ...g, kind: 'pack', packKind: kind, r, C, n: C.length, layers: C.length ? C[C.length - 1].layer + 1 : 0 };
}

/**
 * The packed balls: the first count in fill order, painted back to front (each a flat disc, one tone, ink rim, the front
 * half of its equator as a hint); the cuboid's hidden edges dashed over the balls, then its visible edges. @opts count (all),
 * layer (true: the layer of the last ball; or an index: its balls lit, the rest dimmed unless o.lit), fill ('skin';
 * 'filling'; false plain), gaps (FILLING tint of the box behind the balls: what fills the gaps), edge (px), letters (false), names, lit, prefix.
 * ids balls, layer, box, gaps (+ l, w, h with letters). Sets p.count, p.layerAt.
 */
export function packSvg(p, o = {}) {
  const id = ids(o, { balls: 'balls', layer: 'layer', box: 'box', gaps: 'gaps' }), n = Math.max(0, Math.min(p.n, Math.round(o.count ?? p.n)));
  const R = p.k * p.r, ew = o.edge ?? (R < 14 ? 1.3 : 2), fill = o.fill === false ? 'var(--sim-bg-surface)' : fillOf(o.fill ?? 'skin'), P = p.P, parts = [];
  const cur = o.layer == null || o.layer === false ? -1 : o.layer === true ? (n ? p.C[n - 1].layer : 0) : o.layer;
  if (o.gaps) parts.push({ key: 'gaps', id: id.gaps, svg: p.faces.filter((fc) => fc.vis).map((fc) => faceSvg(fc.i.map((i) => P[i]), FILL.filling, 'none', 0)).join('') });
  const dep = (c) => { const t = turn(p.v, c.X); return t[1] + p.v.tilt * t[2]; };
  let key = null, buf = '';
  const flush = () => { if (buf) parts.push({ key, id: id[key], svg: buf }); buf = ''; };
  for (const c of p.C.slice(0, n).sort((a, b) => dep(a) - dep(b))) {
    const kk = c.layer === cur ? 'layer' : 'balls';
    if (kk !== key) { flush(); key = kk; }
    buf += `<circle cx="${f1(c.P.x)}" cy="${f1(c.P.y)}" r="${f1(R)}" style="fill:${fill};stroke:${INK};stroke-width:${ew}"/>`;
    if (R >= 10) buf += `<path d="${ellipseArcD({ x: c.P.x, y: c.P.y, rx: R, ry: R * p.v.tilt }, 0, 180)}" style="fill:none;stroke:${PENCIL};stroke-width:1.2"/>`;
  }
  flush();
  parts.push({ key: 'box', id: id.box, svg: p.edges.filter((e) => !e.vis).map((e) => segSvg(P[e.a], P[e.b], { width: INK_W.hidden, dash: true })).join('')
    + p.edges.filter((e) => e.vis).map((e) => segSvg(P[e.a], P[e.b])).join('') });
  if (o.letters) parts.push(...boxLetterParts(p, o));
  p.count = n; p.layerAt = cur;
  return lit(parts, o.lit !== undefined ? o.lit : cur >= 0 ? ['layer', 'box', 'gaps', 'l', 'w', 'h'] : null);
}

/** Box left after keeping room for a dims chip on the left (text tl) and one below (text tb). */
function dimsRoom(box, tl, tb) {
  const L = tl ? chipBox(0, 0, tl).w + 20 : 0, B = tb ? chipBox(0, 0, tb).h + 20 : 0;
  return { x: box.x + L, y: box.y, w: box.w - L, h: box.h - B };
}

/** The same rows seen from directly above: circles on a floor l x w (one layer of packCentres). @opts l 60, w 57, r 3, kind ('square' | 'rows'), pitch, shift, k, pad (40; 20 with dims), dims (keep room left and below for packTopSvg dims), unit. Returns p { k, l, w, r, rect (px), C [{ u, v (units), r, row, x, y (px), R }], n, rows, perRow [count per row] }. */
export function packTopFor(box, o = {}) {
  const l = o.l ?? 60, w = o.w ?? 57, r = o.r ?? 3, pad = o.pad ?? (o.dims ? 20 : 40);
  box = dimsRoom(box, o.dims && unitText(w, o.unit), o.dims && unitText(l, o.unit));
  const k = o.k ?? Math.min((box.w - 2 * pad) / l, (box.h - 2 * pad) / w), x0 = box.x + (box.w - k * l) / 2, y0 = box.y + (box.h - k * w) / 2;
  const C = packCentres(l, w, 2 * r, r, o.kind ?? 'square', o).map((c) => ({ u: c.x, v: c.y, r, row: c.row, x: x0 + c.x * k, y: y0 + c.y * k, R: r * k }));
  const perRow = [];
  for (const c of C) perRow[c.row] = (perRow[c.row] ?? 0) + 1;
  return { kind: 'packTop', k, l, w, r, rect: { x: x0, y: y0, w: k * l, h: k * w }, C, n: C.length, rows: perRow.length, perRow };
}

/** Overlapping pairs and outside circles: circles [{ x, y, r }] and rect { x, y, w, h } in one unit. Returns [{ i, j }] (overlap) and [{ i, out: true }]. */
export function overlapsOf(cs, rect, eps = 1e-6) {
  const out = [];
  cs.forEach((a, i) => {
    if (a.x - a.r < rect.x - eps || a.x + a.r > rect.x + rect.w + eps || a.y - a.r < rect.y - eps || a.y + a.r > rect.y + rect.h + eps) out.push({ i, out: true });
    for (let j = i + 1; j < cs.length; j++) { const b = cs[j]; if (Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r - eps) out.push({ i, j }); }
  });
  return out;
}

/** Crate floor from above: the floor (ink), the balls (flat discs), o.check: overlapping / outside balls ringed (--sim-bad), o.dims: computed l and w chips outside (pass dims to packTopFor too). @opts count, fill ('skin'), check, dims, unit ('cm'), within (clamp chips), lit, prefix. ids crate, balls, overlaps, dim-l, dim-w. Sets p.bad (overlapsOf). */
export function packTopSvg(p, o = {}) {
  const id = ids(o, { crate: 'crate', balls: 'balls', overlaps: 'overlaps', 'dim-l': 'dim-l', 'dim-w': 'dim-w' }), rc = p.rect, parts = [];
  const n = Math.max(0, Math.min(p.n, Math.round(o.count ?? p.n))), fill = o.fill === false ? 'var(--sim-bg-surface)' : fillOf(o.fill ?? 'skin'), ew = p.r * p.k < 12 ? 1.4 : 2;
  parts.push({ key: 'crate', id: id.crate, svg: `<rect x="${f1(rc.x)}" y="${f1(rc.y)}" width="${f1(rc.w)}" height="${f1(rc.h)}" style="fill:${FILL.filling};stroke:${INK};stroke-width:${INK_W.line}"/>` });
  parts.push({ key: 'balls', id: id.balls, svg: p.C.slice(0, n).map((c) => `<circle cx="${f1(c.x)}" cy="${f1(c.y)}" r="${f1(c.R)}" style="fill:${fill};stroke:${INK};stroke-width:${ew}"/>`).join('') });
  if (o.check) {
    p.bad = overlapsOf(p.C.slice(0, n).map((c) => ({ x: c.u, y: c.v, r: c.r })), { x: 0, y: 0, w: p.l, h: p.w });
    const hit = new Set(p.bad.flatMap((b) => (b.out ? [b.i] : [b.i, b.j])));
    parts.push({ key: 'overlaps', id: id.overlaps, svg: [...hit].map((i) => { const c = p.C[i]; return `<circle cx="${f1(c.x)}" cy="${f1(c.y)}" r="${f1(c.R)}" style="fill:none;stroke:var(--sim-bad);stroke-width:4"/>`; }).join('') });
  }
  if (o.dims) {
    const A = { x: rc.x, y: rc.y + rc.h }, B = { x: rc.x + rc.w, y: rc.y + rc.h }, T = { x: rc.x, y: rc.y }, Cn = { x: rc.x + rc.w / 2, y: rc.y + rc.h / 2 };
    parts.push({ key: 'dim-l', id: id['dim-l'], svg: lengthChip(A, B, { k: p.k, unit: o.unit, away: Cn, gap: 6, within: o.within }).svg });
    parts.push({ key: 'dim-w', id: id['dim-w'], svg: lengthChip(A, T, { k: p.k, unit: o.unit, away: Cn, gap: 6, within: o.within }).svg });
  }
  return lit(parts, o.lit);
}

/** Convex polygon S clipped by convex polygon Cp (Sutherland-Hodgman). */
function clipPoly(S, Cp) {
  const area = Cp.reduce((s, q, i) => { const t = Cp[(i + 1) % Cp.length]; return s + q.x * t.y - t.x * q.y; }, 0), sg = Math.sign(area) || 1;
  let out = S;
  for (let i = 0; i < Cp.length && out.length; i++) {
    const A = Cp[i], B = Cp[(i + 1) % Cp.length], inn = (q) => sg * cross2(A, B, q) >= 0, src = out;
    out = [];
    src.forEach((P, j) => {
      const Q = src[(j + 1) % src.length], a = inn(P), b = inn(Q);
      if (a) out.push(P);
      if (a !== b) { const d1 = cross2(A, B, P), d2 = cross2(A, B, Q), t = d1 / (d1 - d2); out.push({ x: P.x + (Q.x - P.x) * t, y: P.y + (Q.y - P.y) * t }); }
    });
  }
  return out;
}

/**
 * A wall as a cuboid (length l along x, height h, thickness t; true scale), its front face laid in brick courses.
 * @opts l 6, h 3, t 0.23, b 0.225 (brick length), c 0.075 (brick height), d 0.1 (brick depth), m 0.01 (mortar), openings
 * [{ x, y, w, h }] (from the front face's bottom-left: door, window), unit ('m'), k, rot (14), tilt, pad (44; 20 with dims), dims (keep room left and below for wallSvg dims).
 * Returns g (a cuboidFor g) + { L, H, t, b, c, d, m, openings, unit, F (x, z) -> stage point on the front face }.
 */
export function wallFor(box, o = {}) {
  const L = o.l ?? 6, H = o.h ?? 3, t = o.t ?? 0.23, vo = { l: L, w: t, h: H, rot: o.rot ?? 14, pad: o.pad ?? (o.dims ? 20 : 44) };
  for (const key of ['k', 'tilt']) if (o[key] != null) vo[key] = o[key];
  const g = cuboidFor(dimsRoom(box, o.dims && unitText(H, o.unit ?? 'm'), o.dims && unitText(L, o.unit ?? 'm')), vo);
  return { ...g, kind: 'wall', L, H, t, b: o.b ?? 0.225, c: o.c ?? 0.075, d: o.d ?? 0.1, m: o.m ?? 0.01, openings: o.openings ?? [], unit: o.unit ?? 'm', F: (x, z) => proj(g.v, [x - L / 2, t / 2, z]) };
}

/** Bricks in wall g: wall volume (o.openings !== false: openings removed) / one brick's volume (o.mortar !== false: (b + m)(c + m)(d + m), else b c d). A plain number (not rounded). */
export function bricksIn(g, o = {}) {
  const holes = o.openings === false ? 0 : g.openings.reduce((s, q) => s + q.w * q.h * g.t, 0);
  const vb = o.mortar === false ? g.b * g.c * g.d : (g.b + g.m) * (g.c + g.m) * (g.d + g.m);
  return (g.L * g.H * g.t - holes) / vb;
}

/**
 * The wall: front face (fill) laid in courses (joints staggered by half a brick every course), top and end in the second
 * tone, openings cut out (plain paper seen through, the reveal in the second tone, ink outline), one brick lit, edges.
 * @opts fill ('skin'), brick ({ course, slot } | false; default course 0, slot 1), dims (computed l and h chips; pass dims to wallFor too), within (clamp chips), lit, prefix.
 * ids wall, courses, openings, brick, dim-l, dim-h.
 */
export function wallSvg(g, o = {}) {
  const id = ids(o, { wall: 'wall', courses: 'courses', openings: 'openings', brick: 'brick', 'dim-l': 'dim-l', 'dim-h': 'dim-h' }), f = o.fill ?? 'skin', P = g.P, parts = [];
  parts.push({ key: 'wall', id: id.wall, svg: g.faces.filter((fc) => fc.vis).map((fc) => faceSvg(fc.i.map((i) => P[i]), fillOf(f, fc.name !== 'front'), 'none', 0)).join('') });
  const cH = g.c + g.m, bL = g.b + g.m, px = cH * g.k;
  let d = '';
  const ln = (x0, z0, x1, z1) => { const A = g.F(x0, z0), B = g.F(x1, z1); d += `M${f1(A.x)} ${f1(A.y)}L${f1(B.x)} ${f1(B.y)}`; };
  for (let i = 0; i * cH < g.H - 1e-9; i++) {
    const z0 = i * cH, z1 = Math.min(g.H, z0 + cH);
    if (z1 < g.H - 1e-9) ln(0, z1, g.L, z1);
    for (let x = i % 2 ? bL / 2 : bL; x < g.L - 1e-9; x += bL) ln(x, z0, x, z1);
  }
  parts.push({ key: 'courses', id: id.courses, svg: `<path d="${d}" style="fill:none;stroke:${PENCIL};stroke-width:${px < 6 ? 0.8 : 1.1};opacity:${px < 6 ? 0.6 : 0.8}"/>` });
  if (o.brick !== false) {
    const bc = o.brick ?? { course: 0, slot: 1 }, z0 = bc.course * cH, x0 = Math.max(0, (bc.course % 2 ? bL / 2 - bL : 0) + bc.slot * bL), x1 = Math.min(g.L, x0 + bL);
    const q = [g.F(x0, z0), g.F(x1, z0), g.F(x1, Math.min(g.H, z0 + cH)), g.F(x0, Math.min(g.H, z0 + cH))];
    parts.push({ key: 'brick', id: id.brick, svg: faceSvg(q, FILL.skinSide, ser(ROLE.skin), 2.5) });
  }
  const O0 = proj(g.v, [0, 0, 0]), Ob = proj(g.v, [0, -g.t, 0]), back = { x: Ob.x - O0.x, y: Ob.y - O0.y };
  const os = g.openings.map((q) => {
    const Fq = [g.F(q.x, q.y), g.F(q.x + q.w, q.y), g.F(q.x + q.w, q.y + q.h), g.F(q.x, q.y + q.h)], see = clipPoly(Fq, Fq.map((p) => ({ x: p.x + back.x, y: p.y + back.y })));
    return faceSvg(Fq, fillOf(f, true), 'none', 0) + (see.length > 2 ? faceSvg(see, 'var(--sim-bg-surface)', INK, 1.2) : '') + faceSvg(Fq, 'none', INK, INK_W.line);
  }).join('');
  if (os) parts.push({ key: 'openings', id: id.openings, svg: os });
  parts.push({ key: 'wall', id: id.wall, svg: g.edges.filter((e) => e.vis).map((e) => segSvg(P[e.a], P[e.b])).join('') });
  if (o.dims) {
    const A = g.F(0, 0), B = g.F(g.L, 0), T = g.F(0, g.H), Cn = g.F(g.L / 2, g.H / 2);
    parts.push({ key: 'dim-l', id: id['dim-l'], svg: lengthChip(A, B, { text: unitText(g.L, g.unit), away: Cn, gap: 8, within: o.within }).svg });
    parts.push({ key: 'dim-h', id: id['dim-h'], svg: lengthChip(A, T, { k: g.k, unit: g.unit, away: Cn, gap: 8, within: o.within }).svg });
  }
  return lit(parts, o.lit);
}

/** The sphere g seen in true orthographic view (tilt = sin of the view angle; outline exactly the circle, equator as drawn): (lat, lon) -> { x, y, z (toward you; >= 0 seen) }. lon 0 = right, 90 = toward you. */
function sphereOrtho(g) {
  const sa = g.v.tilt, ca = Math.sqrt(Math.max(0, 1 - sa * sa));
  return (lat, lon) => {
    const cl = Math.cos(lat * RAD), X = g.r * cl * Math.cos(lon * RAD), Y = g.r * cl * Math.sin(lon * RAD), Z = g.r * Math.sin(lat * RAD);
    return { x: g.O.x + g.k * X, y: g.O.y - g.k * (Z * ca - Y * sa), z: Y * ca + Z * sa };
  };
}
/** Path runs of a sampled curve: { fr (seen), bk (behind) }. */
function splitRuns(pts) {
  let fr = '', bk = '', prev = null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], key = a.z + b.z >= 0 ? 'f' : 'b', seg = (prev === key ? '' : `M${f1(a.x)} ${f1(a.y)}`) + `L${f1(b.x)} ${f1(b.y)}`;
    if (key === 'f') fr += seg; else bk += seg;
    prev = key;
  }
  return { fr, bk };
}
/** Meridians every 360 / n degrees and parallels every 360 / n degrees (not the equator: its own part). */
function sphereGridSvg(g, n0, o = {}) {
  const n = Math.max(4, Math.min(24, Math.round(n0))), step = 360 / n, P = sphereOrtho(g);
  let fr = '', bk = '';
  const add = (pts) => { const q = splitRuns(pts); fr += q.fr; bk += q.bk; };
  for (let i = 0; i < n; i++) { const pts = []; for (let t = -90; t <= 90; t += 3) pts.push(P(t, i * step)); add(pts); }
  for (let lat = step; lat < 90 - 1e-6; lat += step) for (const sg of [1, -1]) { const pts = []; for (let t = 0; t <= 360; t += 4) pts.push(P(sg * lat, t)); add(pts); }
  return `<path d="${fr}" style="fill:none;stroke:${INK};stroke-width:${INK_W.thin};opacity:0.8;stroke-linejoin:round"/>`
    + (o.gridBack === 'dash' && bk ? `<path d="${bk}" style="fill:none;stroke:${PENCIL};stroke-width:1.2;stroke-dasharray:5 6;opacity:0.6"/>` : '');
}

/**
 * One patch of the sphere g (lat..lat + size, lon..lon + size degrees; lon 90 faces you) lit (second skin tone), the thin
 * cone from it to O (light fill, thin lines from its corners to O) and its height r (O to the patch centre, letter r).
 * @opts letters, lit, prefix. ids patch, cone, r. Returns svg.
 */
export function patchConeSvg(g, lat, lon, size, o = {}) {
  const id = ids(o, { patch: 'patch', cone: 'cone', r: 'r' }), P = sphereOrtho(g), N = 8, edge = [], parts = [];
  for (let i = 0; i < N; i++) edge.push(P(lat, lon + (size * i) / N));
  for (let i = 0; i < N; i++) edge.push(P(lat + (size * i) / N, lon + size));
  for (let i = 0; i < N; i++) edge.push(P(lat + size, lon + size - (size * i) / N));
  for (let i = 0; i < N; i++) edge.push(P(lat + size - (size * i) / N, lon));
  const corners = [edge[0], edge[N], edge[2 * N], edge[3 * N]], C = P(lat + size / 2, lon + size / 2), O = g.O;
  const fan = edge.map((a, i) => { const b = edge[(i + 1) % edge.length]; return `<path d="M${f1(O.x)} ${f1(O.y)}L${f1(a.x)} ${f1(a.y)}L${f1(b.x)} ${f1(b.y)}Z" style="fill:${FILL.skinSide};stroke:none"/>`; }).join('');
  parts.push({ key: 'cone', id: id.cone, svg: `<g style="opacity:0.6">${fan}</g>` + corners.map((q) => segSvg(O, q, { tone: ROLE.skin, width: 2 })).join('') });
  parts.push({ key: 'patch', id: id.patch, svg: faceSvg(edge, FILL.skinSide, ser(ROLE.skin), 3) });
  const side = mid(corners[0], corners[3]), spot = besideSpot(O, C, side, 26, 0.38);
  parts.push({ key: 'r', id: id.r, svg: segSvg(O, C, { tone: ROLE.r, width: INK_W.line + 0.5 }) + dot(O, { r: 4.5 }) + (o.letters !== false ? letter(spot, 'r') : '') });
  return lit(parts, o.lit);
}

/**
 * The sphere's great circle (flat, centre O, radius r at g.k) cut into n equal thin pieces from O, two alternating tones;
 * piece 0 (centred on o.mid, default straight up) lit with its height r drawn along its middle. @opts mid (-90), letters, lit, prefix.
 * ids wedges, wedge-0, r, O.
 */
export function wedgesSvg(g, n, o = {}) {
  const id = ids(o, { wedges: 'wedges', w0: 'wedge-0', r: 'r', O: 'O' }), R = g.k * g.r, c = { x: g.O.x, y: g.O.y, r: R }, a = 360 / n, md = o.mid ?? -90, a0 = md - a / 2, parts = [];
  let s = '';
  for (let i = 1; i < n; i++) s += `<path d="${sectorD(c, a0 + i * a, a0 + (i + 1) * a)}" style="fill:${i % 2 ? FILL.skinSide : FILL.skin};stroke:${INK};stroke-width:${n > 48 ? 0.8 : INK_W.thin};stroke-linejoin:round"/>`;
  parts.push({ key: 'wedges', id: id.wedges, svg: s + `<circle cx="${f1(c.x)}" cy="${f1(c.y)}" r="${f1(R)}" style="fill:none;stroke:${INK};stroke-width:${INK_W.line}"/>` });
  parts.push({ key: 'wedge-0', id: id.w0, svg: `<path d="${sectorD(c, a0, a0 + a)}" style="fill:${FILL.skinSide};stroke:${ser(ROLE.skin)};stroke-width:3.5;stroke-linejoin:round"/>` });
  const Q = { x: c.x + Math.cos(md * RAD) * R, y: c.y + Math.sin(md * RAD) * R }, off = Math.max(24, R * 0.5 * Math.tan((a / 2) * RAD) + 22);
  parts.push({ key: 'r', id: id.r, svg: segSvg(g.O, Q, { tone: ROLE.r, width: INK_W.line + 0.5 }) + (o.letters !== false ? letter(besideSpot(g.O, Q, { x: c.x - R, y: c.y }, off, 0.5), 'r') : '') });
  parts.push({ key: 'O', id: id.O, svg: dot(g.O) + (o.letters !== false ? letter({ x: g.O.x - 22, y: g.O.y + 24 }, 'O') : '') });
  return lit(parts, o.lit);
}
