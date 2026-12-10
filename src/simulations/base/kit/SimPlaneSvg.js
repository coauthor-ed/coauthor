/** SimPlaneSvg.js
 * SimPlaneSvg - the school coordinate plane (textbook graph paper style) for an SvgScene: a frame with EQUAL
 * UNITS, square grid, both axes with arrowheads both ways, x / y / O, tick numbers that never collide;
 * points with tags, lines y = ax + b clipped to the frame (static or drawing on), the "1 across, a up" step
 * triangle, the y-intercept ring, and a draggable point that snaps to the grid (pointer and arrow keys).
 * Maths look: flat fills, a darker rim, no gloss, no glow; tokens only (lines use --sim-series-1..8).
 * Every drawing helper returns SVG markup (a string) for the paint() svg, except lineDrawOn (live layer).
 * Units: data units in, design px out. All text is >= 18 design px by default (f.size). Minus signs are
 * the real minus (U+2212).
 *
 * Frame:
 *   planeFrame(rect, [x0, x1], [y0, y1], o) -> f      rect { x, y, w, h } in design px. One unit is the same
 *       px on both axes (f.unit): the frame shrinks the slack axis and centres it (o.fit 'shrink', default)
 *       or widens the slack data range to fill the rect, to whole units, never narrower than asked (o.fit
 *       'widen'). Never stretches.  o = { step (tick spacing, units, 1), grid (grid spacing, units, 1;
 *       doubled while a cell is under 8 px), major (a stronger grid line every `major` grid lines, 5),
 *       size (text px, 18), pad (px: a number or { l, r, t, b }; default room for arrows, x / y and the
 *       tick numbers outside the grid), alignX, alignY (0..1 where the slack goes, 0.5), labelEvery
 *       (show every k-th tick number; default: the smallest of 1, 2, 5, 10 that does not crowd) }.
 *     f.toPx(x, y) -> { x, y } px     f.toData(px, py) -> { x, y } data     f.px(x), f.py(y), f.vx(px), f.vy(py)
 *       unitRatio (opt-in, added 2026-11-24): a number r makes the y unit r x the x unit (a tall plane is no
 *       longer a thin strip; tick numbers stay true values); 'fill' sets each unit on its own so the grid fills
 *       the rect (no 'widen'), and keeps the top pad room for the "y" axis name (o.yLabel '' or false: none).
 *       labelEvery may be { x, y }.
 *     f.x0 f.x1 f.y0 f.y1 (data range, maybe widened)   f.unit (px per unit; the smaller one with unitRatio)
 *     f.ux f.uy (px per unit on each axis)   f.plot { x, y, w, h }
 *     (the grid box, px)   f.rect   f.ox f.oy (px of the axes: the origin, clamped into the grid)   f.size
 *     f.step   f.labelEvery { x, y }   f.arrow (arrow length past the grid, px)
 *   planeHit(f, p, o) -> { x, y } | null     a stage point (px) to data, snapped (o.snap units: 1 whole,
 *       0.5 half; 0 none) and clamped into the frame; null when p is more than o.slop px (24) outside the grid.
 *
 * Drawing (markup strings):
 *   planeSvg(f, o)                  o = { panel (true: a surface card under the grid), dim (quiet grid),
 *       xLabel ('x'), yLabel ('y'), originLabel ('O'; null hides), ticks (true), numbers (true), arrows
 *       ('both' | 'positive'), hideNumbers }. Tick numbers skip 0, the ones that would sit on the other axis,
 *       and thin to f.labelEvery. o.hideNumbers clears chosen numbers (so a line or wedge crossing one stays
 *       clean): { x: [values], y: [values] } or a predicate (v, axis 'x' | 'y', box px) -> true hides. Pass the
 *       same o to tickBoxes so placement agrees. (Added 2026-11-18.) A tick number touching O is left out; one
 *       within about size/2 of O (halos meet) is nudged off O along its axis (<= 0.4 size), else left out;
 *       numbers clear of O never move. (Added 2026-11-18, K2.)
 *   pointSvg(f, x, y, o)            a dot. o = { tone (1: series n or a token name), r (7), lit (bigger, a
 *       soft ring), dim, tag (text; true: "(x, y)"; o.name 'A' with no tag: "A(x, y)"), place ('auto' | 'n'
 *       | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'), guides (dashed lines to both axes), avoid, out }.
 *   lineSvg(f, a, b, o)             y = ax + b clipped to the grid ('' when it misses). o = { tone (1),
 *       width (5), dash (true or a dasharray), dim, label (equation text, placed near the line's labelAt
 *       end: 'end' (right, default) | 'start', inside the grid, clear of the axes, tick numbers and x / y),
 *       avoid, out }.
 *   lineThroughSvg(f, P, Q, o)      the line through P and Q ([x, y] or { x, y }), extended to the grid;
 *       vertical when P.x = Q.x. Same o as lineSvg.
 *   stepTriangleSvg(f, x0, a, b, o) the right triangle under y = ax + b from x0: o.run (1) across, a * run
 *       up (down when negative); legs in tone (o.tone, 3), a soft tint, a right-angle mark; the run leg
 *       labelled with the run (o.runLabel), the rise leg with the rise (o.riseLabel, real minus), each
 *       outside the triangle when there is room. o.labels false hides both. o.out receives { box (the
 *       triangle, px), boxes (its labels, px) } for a later tag's o.avoid.
 *   interceptSvg(f, b, o)           the point (0, b) as a ring on the y-axis with the tag "(0, b)" (o.tag
 *       overrides; false hides) placed off the axis. o = { tone ('accent'), r (11), place, avoid, out }.
 *   Placement: o.avoid is a list of things a tag must keep clear of: { a, b } (a line y = ax + b),
 *       { P, Q } (the line through two points), { x, y, w, h } (a px box). o.out (an object) receives
 *       { box } (px) of the placed tag, so the next tag can avoid it.
 *   placeTag(f, at, text, o) -> { x, y, box, place }   the placement itself (at: px anchor { x, y }, o.r:
 *       clearance radius). tickBoxes(f, o) -> [{ x, y, w, h }]: px boxes of the tick numbers and x / y / O.
 *   textWidth(text, size) -> px     a generous estimate of bold UI text width.   fmtCoord(v) -> text with
 *       the real minus.
 *
 * Maths text, readouts (SVG, real text; added 2026-11-18 for coordinate geometry):
 *   mathSvg(x, y, src, o) -> { svg, w, h, top, bottom, box }   one line of maths: '{a/b}' a TRUE STACKED fraction
 *       (the first '/' in the braces splits: '{y_2 - y_1/x_2 - x_1}'), '_2' or '_{12}' a subscript (>= 17 px), single letters
 *       italic (lower case), words and capitals upright, 'Delta' / 'theta' Greek, '-' a real minus. o = { size (26), anchor ('start' |
 *       'middle' | 'end'), col | tone, cols ([segment] -> colour), narr (data-narr), dim, halo }.
 *   slopeSvg(x, y, rise, run, o)    "m = rise/run" stacked, then "= 1/2" (reduced) or "= 2" when whole (o.reduce
 *       false: no); run 0 -> "m undefined" (o.undef), never a number. o = mathSvg's + lead ('m =').
 * Moves and regions (markup; >= 26 px text by default; o.narr ids put data-narr on the parts):
 *   reflectPoint(P, mirror) -> { x, y }   mirror 'x' | 'y' (axis), 'O' (origin), { a, b } | { P, Q } | { x } (a line).
 *   mirrorSvg(f, mirror, P, o)      the mirror lit (o.mirrorTone 6; a ring at O for 'O'), P and its image with tags
 *       "P(x, y)" / "P'(x, y)" (o.names), a dashed join with a double tick on each half (equal distances) and a
 *       right-angle mark on a line mirror. o = { tone ('accent'), mirror (true), ticks (true), tags, place [p, q],
 *       size, r, avoid, dim, narr { mirror, P, image, join }, out (receives { image, boxes }) }.
 *   translateSvg(f, P, dx, dy, o)   run arrow across, then rise arrow up / down, labelled "3 right" / "2 up"
 *       (o.runLabel, o.riseLabel; false hides), image point at the end. o = { runTone (5), riseTone (3), tone
 *       ('accent'), names, points (true), size, width (5), avoid, place, dim, narr { run, rise, P, image } }.
 *   angleArcSvg(f, line, o)         (equal units only: it draws the data angle) theta (0 to 180 deg) from the positive x-axis to the line, an arc at its
 *       x-intercept (o.at: data x). line { a, b } | { P, Q } | { x }. o = { tone (8), r (50 px), label ('theta';
 *       any mathSvg source; false hides), wedge (true), size, dim, narr }. '' for a horizontal line.
 *   cutTriangleSvg(f, line, o)      the triangle O, x-intercept, y-intercept, shaded. o = { tone (7), area (true:
 *       "area = A" from the intercepts; a string; default none), size, dim, narr, out }. '' through O or axis-parallel.
 *   quadrantsSvg(f, o)              quadrants I-IV (anticlockwise from top right): o.tint (true | ['I', 'III']),
 *       tone ('accent'), numerals (true), lit (list: those in the tone, the rest muted), size (>= 30), at ({ I: [x, y] }: a numeral's
 *       data centre instead of the quadrant's middle), narr { I: id }.
 *
 * Live layer (SvgScene animate):
 *   lineDrawOn(live, key, f, a, b, t, o) -> { done, p }   y = ax + b (clipped) drawing itself by x at clock
 *       t through SimPlotSvg plotLineSvg. o = { from (a data x: grows outward both ways from there; default
 *       the left end), dur, delay, ease, tone (1), width (5), head (false) }. No dash while drawing.
 *
 * Graphs of functions (added 2026-11-20, relations-and-functions; full options at each function):
 *   curveRuns(f, fn, o) -> [[{ x, y }]]   y = fn(x) sampled over [o.from, o.to], broken where not finite, at o.breaks,
 *       or at a jump (> o.jump), each piece clipped to the frame.
 *   curveSvg(f, fn, o)              the graph: o = { tone (1), width (5), breaks, ends ('both' | 'start' | 'end':
 *       arrowheads where it goes on), faint (the dimmed original under a shifted graph), dash, t (0..1 static draw
 *       progress), draw (seconds: CSS draw-in), dur, dim, narr }.
 *   endDotSvg(f, x, y, { open })    open = not included (ring), filled = included.
 *   stepsSvg(f, o)                  [x] (o.fn, o.step): flat pieces, filled left ends, open right ends; o.narrStep ids.
 *   projectSvg(f, P, { axis })      dashed drop from P to the foot of the perpendicular on the x- or y-axis + a foot dot.
 *   projectBandSvg(f, [lo, hi], axis, o)   thick band on an axis (domain / range): openLo / openHi end dots, an
 *       arrow for an infinite end ("goes on"), o.label placed clear (o.place, o.at).
 *   meetingsAt(items, k) -> [{ x, y }]    where x = k meets points / functions / { at: k => [y] } relations.
 *   meetWords(n)                    'no meeting' | 'meets once' | 'meets twice' | 'meets n times'.
 *   vlineSvg(f, k, o)               the vertical line x = k, meetings ringed, the count in words beside its top
 *       (o.countAt to move it), o.label 'x = k'.
 *   sweepSvg(f, ks, o)              the vertical line sweeping across ks (CSS, o.each s a step, each step its own
 *       computed count), resting on o.rest; no o.draw (cold landing): the rest line only.
 *   shiftSvg(f, fn, dx, dy, o)      the faint original + the graph moved by (dx, dy) sliding into place, small move
 *       arrows at o.arrows x values: every point moves by the same amount.
 *   SIM_PLANE_MOTION_CSS            spl-draw / spl-in / spl-pop / spl-flash / spl-shift arrival classes (reduced
 *       motion: at rest). Use only on the paint where arrivalStep() equals the step.
 *
 * Interaction:
 *   dragPoint(f | () => f, o) -> d     a grid-snapped draggable point over SimDrag dragHandle. o = { x, y
 *       (start, data), snap (1; 0.5 half units), radius (grab px, 22), min { x, y }, max { x, y } (data
 *       clamp; default the frame), onMove (fn({ x, y })), onCommit (fn({ x, y })) }.
 *     d.pos() -> { x, y } data   d.set(x, y)   d.down(p) / d.move(p) / d.up(p) (stage px: return them from
 *     SvgScene pointerDown / pointerMove / pointerUp)   d.dragging   d.key(evt) -> true when an arrow key
 *     moved it one snap step (Shift: 5 steps)   d.bindKeys(el, onChange, { label }) -> unbind   makes el
 *     focusable and moves the point with the arrow keys (calls onChange(pos)). Draw it with pointSvg; wrap
 *     the dot in class sv-drag for the grab cursor (o.drag true on pointSvg does that).
 */
import { esc } from 'simulations/base/SimUi.js';
import { shade } from './SimSvg.js';
import { plotLineSvg } from './SimPlotSvg.js';
import { dragHandle } from './SimDrag.js';
import { lookOf } from './lookProfile.js';

const MINUS = String.fromCharCode(0x2212);
const f1 = (v) => (+v).toFixed(1);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ptOf = (P) => (Array.isArray(P) ? { x: P[0], y: P[1] } : { x: P.x, y: P.y });

/** Colour of a tone: a series number (1..8) or a token name ('accent', 'label', ...). */
const colOf = (t) => (typeof t === 'number' ? `var(--sim-series-${((Math.max(1, t | 0) - 1) % 8) + 1})` : `var(--sim-${t})`);
/** Readable text colour for a tone (the series ink, else the tone). */
const inkOf = (t) => (typeof t === 'number' ? `var(--sim-series-${((Math.max(1, t | 0) - 1) % 8) + 1}-ink, ${colOf(t)})` : colOf(t));

/** A number as text with the real minus; integers plain, else up to 2 decimals. */
export function fmtCoord(v) {
  const s = Number.isInteger(v) ? String(Math.abs(v)) : String(+Math.abs(v).toFixed(2));
  return (v < 0 && s !== '0' ? MINUS : '') + s;
}
// Hyphen-minus before a digit becomes the real minus (tags and labels written with '-').
const realMinus = (s) => String(s).replace(/-(?=[\d.])/g, MINUS);

const EM = (ch) => (/[0-9]/.test(ch) ? 0.62 : ch === MINUS || ch === '+' || ch === '=' ? 0.64 : /[A-Z]/.test(ch) ? 0.7
  : /[a-z]/.test(ch) ? 0.58 : /[ ]/.test(ch) ? 0.3 : /[(),.:;'|!]/.test(ch) ? 0.36 : 0.62);
/** Generous width estimate of bold UI text at `size` px. */
export function textWidth(text, size = 18) {
  return [...String(text)].reduce((s, ch) => s + EM(ch), 0) * size;
}

// -- Frame --------------------------------------------------------------------------------

/** The equal-unit frame (see the header). */
export function planeFrame(rect, xr, yr, o = {}) {
  const size = o.size ?? 18, step = o.step ?? 1;
  let [x0, x1] = xr, [y0, y1] = yr;
  if (!(x1 > x0)) x1 = x0 + 1;
  if (!(y1 > y0)) y1 = y0 + 1;
  const arrow = o.arrow ?? 16;
  const yLabW = Math.max(...ticksOf(y0, y1, step).map((v) => textWidth(fmtCoord(v), size)), textWidth('0', size));
  const dp = {
    l: Math.max(arrow + 8, x0 >= 0 ? yLabW + 14 : 0),
    r: arrow + 10 + textWidth(o.xLabel ?? 'x', size),
    t: arrow + 8 + size,
    b: Math.max(arrow + 8, y0 >= 0 ? size + 16 : 0),
  };
  const pad = typeof o.pad === 'number' ? { l: o.pad, r: o.pad, t: o.pad, b: o.pad } : { ...dp, ...(o.pad ?? {}) };
  // o.unitRatio (opt-in): the y unit is r x the x unit (r a number), or 'fill' (each axis fills the rect on its own).
  const fill = o.unitRatio === 'fill', r = fill ? 1 : (o.unitRatio > 0 ? +o.unitRatio : 1);
  // 'fill' leaves no slack above the grid: keep room for the "y" axis name over the arrow, whatever pad says
  // (o.yLabel '' or false: no name, no room).
  if (fill && o.yLabel !== '' && o.yLabel !== false) pad.t = Math.max(pad.t, dp.t);
  const aw = Math.max(20, rect.w - pad.l - pad.r), ah = Math.max(20, rect.h - pad.t - pad.b);
  let ux, uy;
  const fit = () => { if (fill) { ux = aw / (x1 - x0); uy = ah / (y1 - y0); } else { ux = Math.min(aw / (x1 - x0), ah / ((y1 - y0) * r)); uy = ux * r; } };
  fit();
  if (o.fit === 'widen' && !fill) {
    const ex = aw / ux - (x1 - x0), ey = ah / uy - (y1 - y0);
    const g = o.grid ?? 1;
    const wx0 = x0 - ex / 2, wx1 = x1 + ex / 2, wy0 = y0 - ey / 2, wy1 = y1 + ey / 2;
    x0 = Math.min(x0, Math.ceil(wx0 / g - 1e-9) * g); x1 = Math.max(x1, Math.floor(wx1 / g + 1e-9) * g);
    y0 = Math.min(y0, Math.ceil(wy0 / g - 1e-9) * g); y1 = Math.max(y1, Math.floor(wy1 / g + 1e-9) * g);
    fit();
  }
  const unit = Math.min(ux, uy);
  const pw = (x1 - x0) * ux, ph = (y1 - y0) * uy;
  const plot = {
    x: rect.x + pad.l + (aw - pw) * (o.alignX ?? 0.5),
    y: rect.y + pad.t + (ah - ph) * (o.alignY ?? 0.5),
    w: pw, h: ph,
  };
  const px = (x) => plot.x + (x - x0) * ux;
  const py = (y) => plot.y + (y1 - y) * uy;
  const vx = (X) => x0 + (X - plot.x) / ux;
  const vy = (Y) => y1 - (Y - plot.y) / uy;
  const f = {
    rect, plot, unit, ux, uy, size, step, arrow, x0, x1, y0, y1, px, py, vx, vy,
    grid: o.grid ?? 1, major: o.major ?? 5,
    toPx: (x, y) => ({ x: px(x), y: py(y) }),
    toData: (X, Y) => ({ x: vx(X), y: vy(Y) }),
    ox: px(clamp(0, x0, x1)), oy: py(clamp(0, y0, y1)),
  };
  // Tick numbers thin out when crowded: x needs the widest number plus a gap, y one line of text.
  const xLabW = Math.max(...ticksOf(x0, x1, step).map((v) => textWidth(fmtCoord(v), size)), textWidth('0', size));
  const pick = (need, u) => [1, 2, 5, 10, 20, 50].find((k) => k * step * u >= need) ?? 100;
  f.labelEvery = o.labelEvery != null ? (typeof o.labelEvery === 'object' ? { ...o.labelEvery } : { x: o.labelEvery, y: o.labelEvery })
    : { x: pick(xLabW * 0.9 + 4, ux), y: pick(size * 1.05 + 4, uy) };
  return f;
}

function ticksOf(a, b, s) {
  const out = [];
  for (let k = Math.ceil(a / s - 1e-9); k * s <= b + 1e-9; k++) out.push(+(k * s).toFixed(10));
  return out;
}

/** A stage point to snapped, clamped data coords; null when well outside the grid. */
export function planeHit(f, p, o = {}) {
  const P = f.plot, slop = o.slop ?? 24;
  if (!p || p.x < P.x - slop || p.x > P.x + P.w + slop || p.y < P.y - slop || p.y > P.y + P.h + slop) return null;
  return snapClamp(f, f.toData(p.x, p.y), o.snap ?? 1, o.min, o.max);
}

// Round to the snap step, then clamp to the snapped range inside [min, max] (default the frame).
function snapClamp(f, q, snap, min, max) {
  const mn = min ?? { x: f.x0, y: f.y0 }, mx = max ?? { x: f.x1, y: f.y1 };
  const lo = (v) => (snap > 0 ? Math.ceil(v / snap - 1e-9) * snap : v), hi = (v) => (snap > 0 ? Math.floor(v / snap + 1e-9) * snap : v);
  const sn = (v) => (snap > 0 ? Math.round(v / snap) * snap : v);
  return { x: +clamp(sn(q.x), lo(mn.x), hi(mx.x)).toFixed(6), y: +clamp(sn(q.y), lo(mn.y), hi(mx.y)).toFixed(6) };
}

// -- Text ---------------------------------------------------------------------------------

function textSvg(s, x, y, o = {}) {
  const size = o.size ?? 18;
  const halo = o.halo === false ? '' : `;stroke:var(--sim-bg-surface);stroke-width:${o.haloW ?? 5};paint-order:stroke;stroke-linejoin:round`;
  return `<text x="${f1(x)}" y="${f1(y)}" text-anchor="${o.anchor ?? 'middle'}" style="fill:${o.col ?? 'var(--sim-label)'};font-size:${size}px${o.italic ? ';font-style:italic' : ''}${halo}${o.alpha != null && o.alpha < 1 ? `;opacity:${o.alpha}` : ''}">${esc(s)}</text>`;
}
// Box of a text drawn by textSvg at (x, y) baseline with the given anchor.
function boxOf(s, x, y, size, anchor = 'middle') {
  const w = textWidth(s, size), h = size * 0.82;
  const L = anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
  return { x: L, y: y - h, w, h: h + size * 0.12 };
}
const hits = (a, b, m = 0) => a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

// Tick numbers and the x / y / O labels, with their px positions (shared by planeSvg and the placement).
function tickLabels(f, o = {}) {
  const size = f.size, out = [];
  const { ox, oy } = f;
  const ex = f.labelEvery.x * f.step, ey = f.labelEvery.y * f.step;
  const on = (v, e) => Math.abs(v / e - Math.round(v / e)) < 1e-6;
  // O first: a tick number that would touch it is left out (the next one along still reads).
  const ol = o.originLabel === undefined ? 'O' : o.originLabel;
  const oL = ol && f.x0 <= 0 && f.x1 >= 0 && f.y0 <= 0 && f.y1 >= 0
    ? { s: ol, x: ox - 5, y: oy + size + 3, anchor: 'end', kind: 'origin' } : null;
  if (oL) oL.box = boxOf(ol, oL.x, oL.y, size, 'end');
  // A number that touches O is left out (as before); one merely close to it (inside gapO, the halos meet)
  // is nudged away from O along its own axis by at most 0.4 size, else left out. Clear ones do not move.
  const gapO = Math.max(8, Math.round(size * 0.5));
  const awayFromO = (t, axis) => {
    if (!oL) return t;
    const B = t.box, O = oL.box;
    if (hits(B, O, 1)) return null;
    if (!hits(B, O, gapO)) return t;
    const d = axis === 'x'
      ? (B.x + B.w / 2 < O.x + O.w / 2 ? O.x - gapO - (B.x + B.w) : O.x + O.w + gapO - B.x)
      : (B.y + B.h / 2 > O.y + O.h / 2 ? O.y + O.h + gapO - B.y : O.y - gapO - (B.y + B.h));
    if (Math.abs(d) > size * 0.4) return null;
    return axis === 'x' ? { ...t, x: t.x + d, box: { ...B, x: B.x + d } } : { ...t, y: t.y + d, box: { ...B, y: B.y + d } };
  };
  const hn = o.hideNumbers;
  const hidden = !hn ? () => false
    : typeof hn === 'function' ? hn
      : (v, ax, b) => (hn[ax] || []).some((w) => Math.abs(w - v) < 1e-9);
  if (o.numbers !== false) {
    for (const v of ticksOf(f.x0, f.x1, f.step)) {
      if (Math.abs(v) < 1e-9 || !on(v, ex)) continue;
      const s = fmtCoord(v), x = f.px(v), y = oy + size + 6;
      if (Math.abs(x - ox) < textWidth(s, size) / 2 + 6 && f.x0 < 0) continue;   // would sit on the y-axis
      const t = awayFromO({ s, x, y, anchor: 'middle', box: boxOf(s, x, y, size), kind: 'tick' }, 'x');
      if (!t) continue;
      const b = t.box;
      if (b.x < f.rect.x || b.x + b.w > f.rect.x + f.rect.w || hidden(v, 'x', b)) continue;
      out.push(t);
    }
    for (const v of ticksOf(f.y0, f.y1, f.step)) {
      if (Math.abs(v) < 1e-9 || !on(v, ey)) continue;
      const s = fmtCoord(v), x = ox - 9, y = f.py(v) + size * 0.36;
      if (Math.abs(f.py(v) - oy) < size * 0.5 + 5 && f.y0 < 0) continue;   // would sit on the x-axis
      if (v < 0 && f.y0 < 0 && f.py(v) - size * 0.5 < oy + size + 10 && f.x0 < 0) continue;   // in the band of the x numbers
      const t = awayFromO({ s, x, y, anchor: 'end', box: boxOf(s, x, y, size, 'end'), kind: 'tick' }, 'y');
      if (!t) continue;
      const b = t.box;
      if (b.x < f.rect.x - 2 || hidden(v, 'y', b)) continue;
      out.push(t);
    }
  }
  const xl = o.xLabel ?? 'x', yl = o.yLabel ?? 'y';
  if (xl) { const x = f.plot.x + f.plot.w + f.arrow + 7, y = oy + size * 0.34; out.push({ s: xl, x, y, anchor: 'start', box: boxOf(xl, x, y, size, 'start'), kind: 'axis' }); }
  if (yl) { const x = ox, y = f.plot.y - f.arrow - 7; out.push({ s: yl, x, y, anchor: 'middle', box: boxOf(yl, x, y, size), kind: 'axis' }); }
  if (oL) out.push(oL);
  return out;
}

/** px boxes of the tick numbers and x / y / O (what a tag must not cover). */
export function tickBoxes(f, o = {}) { return tickLabels(f, o).map((t) => t.box); }

// -- The plane ----------------------------------------------------------------------------

/** Graph paper, axes, arrowheads, x / y / O and tick numbers (see the header). */
export function planeSvg(f, o = {}) {
  const P = f.plot, U = f.unit, L = lookOf(), size = f.size;
  const dim = o.dim ? 0.55 : 1;
  let svg = '';
  if (o.panel !== false) {
    const m = 10;
    svg += `<rect x="${f1(P.x - m)}" y="${f1(P.y - m)}" width="${f1(P.w + 2 * m)}" height="${f1(P.h + 2 * m)}" rx="${f1(10 * L.radius)}" style="fill:var(--sim-bg-surface);stroke:var(--sim-stroke);stroke-width:${f1(2 * L.rim)};stroke-opacity:0.5"/>`;
  }
  // Square grid: a minor line per grid step (doubled while the cell is under 8 px), stronger every 'major'.
  let g = f.grid;
  while (g * U < 8) g *= 2;
  let minor = '', major = '';
  const isMajor = (v) => { const k = v / g; return Math.abs(k / f.major - Math.round(k / f.major)) < 1e-6; };
  for (const v of ticksOf(f.x0, f.x1, g)) { const x = f1(f.px(v)); const d = `M${x} ${f1(P.y)}V${f1(P.y + P.h)}`; if (isMajor(v)) major += d; else minor += d; }
  for (const v of ticksOf(f.y0, f.y1, g)) { const y = f1(f.py(v)); const d = `M${f1(P.x)} ${y}H${f1(P.x + P.w)}`; if (isMajor(v)) major += d; else minor += d; }
  // Close the grid box when the range ends between lines.
  const edge = `M${f1(P.x)} ${f1(P.y)}H${f1(P.x + P.w)}V${f1(P.y + P.h)}H${f1(P.x)}Z`;
  svg += `<path d="${minor}${edge}" style="fill:none;stroke:var(--sim-stroke);stroke-width:1.5;opacity:${f1(0.3 * dim)}"/>`;
  if (major) svg += `<path d="${major}" style="fill:none;stroke:var(--sim-stroke);stroke-width:2.5;opacity:${f1(0.55 * dim)}"/>`;

  // Axes past the grid by f.arrow, arrowheads both ways (or the positive ends only).
  const A = f.arrow, aw = 3 * L.rim, ah = 8, al = 14;
  const both = o.arrows !== 'positive';
  const xa = both ? P.x - A : f.ox, xb = P.x + P.w + A, ya = P.y - A, yb = both ? P.y + P.h + A : f.oy;
  const ink = 'var(--sim-label)';
  svg += `<path d="M${f1(xa + (both ? al - 2 : 0))} ${f1(f.oy)}H${f1(xb - al + 2)}M${f1(f.ox)} ${f1(ya + al - 2)}V${f1(yb - (both ? al - 2 : 0))}" style="fill:none;stroke:${ink};stroke-width:${f1(aw)};stroke-linecap:round"/>`;
  const head = (x, y, dx, dy) => {
    const bx = x - dx * al, by = y - dy * al, nx = -dy, ny = dx;
    return `M${f1(x)} ${f1(y)}L${f1(bx + nx * ah)} ${f1(by + ny * ah)}L${f1(bx - nx * ah)} ${f1(by - ny * ah)}Z`;
  };
  let heads = head(xb, f.oy, 1, 0) + head(f.ox, ya, 0, -1);
  if (both) heads += head(xa, f.oy, -1, 0) + head(f.ox, yb, 0, 1);
  svg += `<path d="${heads}" style="fill:${ink};stroke:${ink};stroke-width:2;stroke-linejoin:round"/>`;

  // Tick marks at each step on both axes.
  if (o.ticks !== false) {
    let d = '';
    for (const v of ticksOf(f.x0, f.x1, f.step)) if (Math.abs(v) > 1e-9) d += `M${f1(f.px(v))} ${f1(f.oy - 6)}v12`;
    for (const v of ticksOf(f.y0, f.y1, f.step)) if (Math.abs(v) > 1e-9) d += `M${f1(f.ox - 6)} ${f1(f.py(v))}h12`;
    if (d) svg += `<path d="${d}" style="fill:none;stroke:${ink};stroke-width:2.5;stroke-linecap:round"/>`;
  }
  for (const t of tickLabels(f, o)) {
    const axis = t.kind !== 'tick';
    svg += textSvg(t.s, t.x, t.y, { size, anchor: t.anchor, italic: t.kind === 'axis', col: axis ? 'var(--sim-label)' : 'var(--sim-label-muted)', alpha: o.dim && !axis ? 0.75 : null });
  }
  return svg;
}

// -- Placement ----------------------------------------------------------------------------

const DIRS = { n: [0, -1], ne: [0.75, -0.75], e: [1, 0], se: [0.75, 0.75], s: [0, 1], sw: [-0.75, 0.75], w: [-1, 0], nw: [-0.75, -0.75] };
const ORDER = ['ne', 'e', 'nw', 'se', 'w', 'sw', 'n', 's'];

// A line in px as { p: point, d: unit direction } for avoid entries { a, b } | { P, Q }.
function avoidLine(f, v) {
  if (v.a != null && v.b != null) { const p = f.toPx(0, v.b), q = f.toPx(1, v.a + v.b); return pxLine(p, q); }
  if (v.P && v.Q) { const P = ptOf(v.P), Q = ptOf(v.Q); return pxLine(f.toPx(P.x, P.y), f.toPx(Q.x, Q.y)); }
  return null;
}
function pxLine(p, q) { const L = Math.hypot(q.x - p.x, q.y - p.y) || 1; return { p, d: { x: (q.x - p.x) / L, y: (q.y - p.y) / L } }; }
// Does px box b (grown by m) cross the infinite px line?
function boxCrossesLine(b, ln, m = 4) {
  const n = { x: -ln.d.y, y: ln.d.x };
  const cs = [[b.x - m, b.y - m], [b.x + b.w + m, b.y - m], [b.x - m, b.y + b.h + m], [b.x + b.w + m, b.y + b.h + m]];
  const s = cs.map(([x, y]) => (x - ln.p.x) * n.x + (y - ln.p.y) * n.y);
  return Math.min(...s) < 0 && Math.max(...s) > 0;
}

// Penalty of a tag box: outside the frame, on an axis, over a tick number or x / y / O, across a line or box to avoid.
function penalty(f, b, o) {
  let s = 0;
  const R = f.plot, m = 8;
  const inner = { x: R.x - m, y: R.y - m, w: R.w + 2 * m, h: R.h + 2 * m };
  const outside = Math.max(0, inner.x - b.x) + Math.max(0, b.x + b.w - inner.x - inner.w) + Math.max(0, inner.y - b.y) + Math.max(0, b.y + b.h - inner.y - inner.h);
  s += outside * 400;
  if (b.y - 3 < f.oy && b.y + b.h + 3 > f.oy && b.x < R.x + R.w + f.arrow && b.x + b.w > R.x - f.arrow) s += 5000;   // across the x-axis
  if (b.x - 3 < f.ox && b.x + b.w + 3 > f.ox && b.y < R.y + R.h + f.arrow && b.y + b.h > R.y - f.arrow) s += 5000;   // across the y-axis
  for (const t of o._ticks ?? []) if (hits(b, t, 3)) s += 1500 + overlap(b, t);
  for (const v of o.avoid ?? []) {
    if (v.w != null && v.h != null) { if (hits(b, v, 4)) s += 3000 + overlap(b, v); continue; }
    const ln = avoidLine(f, v);
    if (ln && boxCrossesLine(b, ln)) s += 4000;
  }
  return s;
}

/** Place a tag of `text` round px anchor `at` (see the header). @opts place, r, size, avoid, numbers */
export function placeTag(f, at, text, o = {}) {
  const size = o.size ?? f.size, w = textWidth(text, size), h = size * 0.94, r = (o.r ?? 7) + 7;
  const order = o.place && o.place !== 'auto' ? [o.place] : (o.order ?? ORDER);
  const opts = { ...o, _ticks: o._ticks ?? tickBoxes(f, o) };
  let best = null;
  order.forEach((k, i) => {
    const [dx, dy] = DIRS[k] ?? DIRS.ne;
    const cx = at.x + dx * (r + w / 2), cy = at.y + dy * (r + h / 2);
    const box = { x: cx - w / 2, y: cy - h / 2, w, h };
    const sc = (order.length > 1 ? penalty(f, box, opts) : 0) + i;
    if (!best || sc < best.sc) best = { sc, box, place: k, x: cx, y: cy + size * 0.36 };
  });
  return { x: best.x, y: best.y, box: best.box, place: best.place };
}

// -- Points, lines, marks -----------------------------------------------------------------

/** A point with an optional tag and guides (see the header). */
export function pointSvg(f, x, y, o = {}) {
  const t = o.tone ?? 1, c = colOf(t), p = f.toPx(x, y), L = lookOf();
  const r = (o.r ?? 7) * (o.lit ? 1.25 : 1), size = o.size ?? f.size;
  const alpha = o.dim ? 0.38 : 1;
  let svg = `<g style="opacity:${alpha}">`;
  if (o.guides) {
    svg += `<path d="M${f1(p.x)} ${f1(p.y)}V${f1(f.oy)}M${f1(p.x)} ${f1(p.y)}H${f1(f.ox)}" style="fill:none;stroke:${c};stroke-width:2.5;stroke-dasharray:7 6;stroke-linecap:round;opacity:0.8"/>`;
  }
  if (o.lit) svg += `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${f1(r + 8)}" style="fill:${c};opacity:0.22"/>`;
  const dot = `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${f1(r)}" style="fill:${c};stroke:${shade(c, 58)};stroke-width:${f1(2.5 * L.rim)}"/>`;
  svg += o.drag ? `<g class="sv-drag"><circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${f1(Math.max(22, r + 12))}" style="fill:${c};opacity:0.16"/>${dot}</g>` : dot;
  let tag = o.tag === true ? `(${fmtCoord(x)}, ${fmtCoord(y)})` : o.tag;
  if (tag == null && o.name) tag = `${o.name}(${fmtCoord(x)}, ${fmtCoord(y)})`;
  if (tag) {
    tag = realMinus(tag);
    const at = placeTag(f, p, tag, { ...o, r, size });
    if (o.out) o.out.box = at.box;
    svg += textSvg(tag, at.x, at.y, { size, col: inkOf(t) });
  }
  return svg + '</g>';
}

// Clip the segment p..q (data) to the frame box (Liang-Barsky); null when it misses.
function clipSeg(f, p, q) {
  let t0 = 0, t1 = 1;
  const dx = q.x - p.x, dy = q.y - p.y;
  const edges = [[-dx, p.x - f.x0], [dx, f.x1 - p.x], [-dy, p.y - f.y0], [dy, f.y1 - p.y]];
  for (const [pp, qq] of edges) {
    if (Math.abs(pp) < 1e-12) { if (qq < 0) return null; continue; }
    const r = qq / pp;
    if (pp < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  if (t1 - t0 < 1e-9) return null;
  return [{ x: p.x + t0 * dx, y: p.y + t0 * dy }, { x: p.x + t1 * dx, y: p.y + t1 * dy }];
}

/** y = ax + b clipped to the frame: data endpoints [left, right] (or null). Vertical: a = Infinity, b = x. */
export function clipLine(f, a, b) {
  if (!Number.isFinite(a)) return b >= f.x0 && b <= f.x1 ? [{ x: b, y: f.y0 }, { x: b, y: f.y1 }] : null;
  return clipSeg(f, { x: f.x0, y: a * f.x0 + b }, { x: f.x1, y: a * f.x1 + b });
}

function lineMarkup(f, ends, o, avoidSelf) {
  if (!ends) return '';
  const t = o.tone ?? 1, c = colOf(t), w = o.width ?? 5;
  const p = f.toPx(ends[0].x, ends[0].y), q = f.toPx(ends[1].x, ends[1].y);
  const dash = o.dash ? `;stroke-dasharray:${o.dash === true ? '13 10' : o.dash}` : '';
  let svg = `<g style="opacity:${o.dim ? 0.38 : 1}"><path d="M${f1(p.x)} ${f1(p.y)}L${f1(q.x)} ${f1(q.y)}" style="fill:none;stroke:${c};stroke-width:${w};stroke-linecap:round${dash}"/>`;
  if (o.label) {
    const text = realMinus(o.label), size = o.size ?? f.size;
    const tw = textWidth(text, size), th = size * 0.94;
    // From the labelAt end inwards, both sides of the line: the first clear spot wins.
    const [s, e] = o.labelAt === 'start' ? [q, p] : [p, q];
    const L = Math.hypot(e.x - s.x, e.y - s.y) || 1, dx = (e.x - s.x) / L, dy = (e.y - s.y) / L;
    const ticks = tickBoxes(f, o), avoid = [...(o.avoid ?? []), avoidSelf];
    let best = null, i = 0;
    for (const u of [0.86, 0.76, 0.66, 0.56, 0.46, 0.36]) {
      for (const sg of [-1, 1]) {
        const nx = -dy * sg, ny = dx * sg;
        const d = Math.abs(nx) * tw / 2 + Math.abs(ny) * th / 2 + w / 2 + 8;
        const cx = s.x + dx * L * u + nx * d, cy = s.y + dy * L * u + ny * d;
        const box = { x: cx - tw / 2, y: cy - th / 2, w: tw, h: th };
        const sc = penalty(f, box, { avoid, _ticks: ticks }) + i++ * 2;
        if (!best || sc < best.sc) best = { sc, box, x: cx, y: cy + size * 0.36 };
      }
    }
    if (o.out) o.out.box = best.box;
    svg += textSvg(text, best.x, best.y, { size, col: inkOf(t) });
  }
  return svg + '</g>';
}

/** The line y = ax + b clipped to the frame (see the header). */
export function lineSvg(f, a, b, o = {}) {
  return lineMarkup(f, clipLine(f, a, b), o, { a, b });
}

/** The line through P and Q, extended to the frame (see the header). */
export function lineThroughSvg(f, P, Q, o = {}) {
  const p = ptOf(P), q = ptOf(Q);
  if (Math.abs(q.x - p.x) < 1e-12) return lineMarkup(f, clipLine(f, Infinity, p.x), o, { P: p, Q: { x: p.x, y: p.y + 1 } });
  const a = (q.y - p.y) / (q.x - p.x);
  return lineMarkup(f, clipLine(f, a, p.y - a * p.x), o, { P: p, Q: q });
}

/** y = ax + b drawing itself by x on the live layer (see the header). */
export function lineDrawOn(live, key, f, a, b, t, o = {}) {
  const ends = clipLine(f, a, b);
  if (!ends) { live.shape(key, 'g'); return { done: true, p: 1 }; }
  const P = ends.map((e) => [f.px(e.x), f.py(e.y)]);
  const base = { dur: o.dur, delay: o.delay, ease: o.ease, tone: o.tone ?? 1, col: o.col, width: o.width ?? 5, head: o.head ?? false, lip: false, by: 'len' };   // a straight line: by length is by x, in either direction
  if (o.from == null || o.from <= ends[0].x || o.from >= ends[1].x) {
    const r = plotLineSvg(live, key, P, t, base);
    return { done: r.done, p: r.p };
  }
  // Outward from x = from: two halves on one clock, so they reach their ends together in time.
  const m = [f.px(o.from), f.py(a * o.from + b)];
  live.shape(key, 'g');
  const r1 = plotLineSvg(live, `${key}|r`, [m, P[1]], t, base);
  const r2 = plotLineSvg(live, `${key}|l`, [m, P[0]], t, base);
  return { done: r1.done && r2.done, p: Math.min(r1.p, r2.p) };
}

/** The "1 across, a up" step triangle under y = ax + b from x0 (see the header). */
export function stepTriangleSvg(f, x0, a, b, o = {}) {
  const run = o.run ?? 1, rise = a * run, t = o.tone ?? 3, c = colOf(t), size = o.size ?? f.size;
  const P0 = f.toPx(x0, a * x0 + b), C = f.toPx(x0 + run, a * x0 + b), P1 = f.toPx(x0 + run, a * (x0 + run) + b);
  let svg = `<g style="opacity:${o.dim ? 0.38 : 1}">`;
  svg += `<path d="M${f1(P0.x)} ${f1(P0.y)}L${f1(C.x)} ${f1(C.y)}L${f1(P1.x)} ${f1(P1.y)}Z" style="fill:${c};opacity:0.16"/>`;
  svg += `<path d="M${f1(P0.x)} ${f1(P0.y)}L${f1(C.x)} ${f1(C.y)}L${f1(P1.x)} ${f1(P1.y)}" style="fill:none;stroke:${c};stroke-width:${o.width ?? 4.5};stroke-linecap:round;stroke-linejoin:round"/>`;
  const sx = Math.sign(P0.x - C.x) || -1, sy = Math.sign(P1.y - C.y) || -1;
  const k = Math.min(12, Math.abs(C.x - P0.x) / 3, Math.abs(C.y - P1.y) / 3);
  if (k > 3) svg += `<path d="M${f1(C.x + sx * k)} ${f1(C.y)}V${f1(C.y + sy * k)}H${f1(C.x)}" style="fill:none;stroke:${c};stroke-width:2.5;stroke-linejoin:round"/>`;
  if (o.out) { o.out.box = { x: Math.min(P0.x, C.x), y: Math.min(C.y, P1.y), w: Math.abs(C.x - P0.x), h: Math.abs(P1.y - C.y) }; o.out.boxes = []; }
  if (o.labels !== false) {
    const ink = inkOf(t), R = f.plot;
    const rl = realMinus(o.runLabel ?? fmtCoord(run)), ul = realMinus(o.riseLabel ?? fmtCoord(rise));
    // Run label: on the side of the run leg away from the rise.
    const away = rise >= 0 ? 1 : -1;     // rise up (screen y smaller): label below the leg
    let ry = C.y + away * (size * 0.5 + 10) + size * 0.36;
    if (ry > R.y + R.h + 4 || ry - size < R.y - 4) ry = C.y - away * (size * 0.5 + 10) + size * 0.36;
    svg += textSvg(rl, (P0.x + C.x) / 2, ry, { size, col: ink });
    if (o.out) o.out.boxes = [boxOf(rl, (P0.x + C.x) / 2, ry, size)];
    // Rise label: outside the triangle, past the rise leg (or inside it when the grid ends there).
    const uw = textWidth(ul, size), side = P1.x >= P0.x ? 1 : -1;
    let ux = C.x + side * (uw / 2 + 10);
    if (ux + uw / 2 > R.x + R.w + 6 || ux - uw / 2 < R.x - 6) ux = C.x - side * (uw / 2 + 10);
    svg += textSvg(ul, ux, (C.y + P1.y) / 2 + size * 0.36, { size, col: ink });
    if (o.out) o.out.boxes.push(boxOf(ul, ux, (C.y + P1.y) / 2 + size * 0.36, size));
  }
  return svg + '</g>';
}

/** The y-intercept (0, b) as a ring on the y-axis with its tag (see the header). */
export function interceptSvg(f, b, o = {}) {
  const t = o.tone ?? 'accent', c = colOf(t), p = f.toPx(0, b), r = o.r ?? 11, L = lookOf();
  let svg = `<g style="opacity:${o.dim ? 0.38 : 1}">`;
  svg += `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${f1(r)}" style="fill:none;stroke:${shade(c, 70)};stroke-width:${f1(6 * L.rim)}"/>`;
  svg += `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${f1(r)}" style="fill:none;stroke:${c};stroke-width:${f1(4 * L.rim)}"/>`;
  const tag = o.tag === false ? null : realMinus(o.tag ?? `(0, ${fmtCoord(b)})`);
  if (tag) {
    const at = placeTag(f, p, tag, { ...o, r: r + 2, order: o.order ?? ['w', 'nw', 'sw', 'e', 'ne', 'se'] });
    if (o.out) o.out.box = at.box;
    svg += textSvg(tag, at.x, at.y, { size: o.size ?? f.size, col: inkOf(t) });
  }
  return svg + '</g>';
}

// -- Maths text in SVG (stacked fractions), slope readout --------------------------------

const SUB = 0.7;     // subscript size (em)
const FR = 0.86;     // fraction part size (em of the line size)
const GREEK = { Delta: String.fromCharCode(0x394), theta: String.fromCharCode(0x3b8) };

// One run of maths source -> [{ t, it, sub }] pieces: '-' before a digit or between spaces a real minus,
// '_2' a subscript, a single letter italic, words upright, 'Delta' / 'theta' Greek.
function mathPieces(src) {
  const s = String(src ?? ''), out = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '_' && i + 1 < s.length) {
      const m = s.slice(i + 1).match(/^\{([^}]*)\}|^([A-Za-z0-9])/);
      out.push({ t: realMinus(m[1] ?? m[2]), sub: true });
      i += 1 + m[0].length;
      continue;
    }
    const w = s.slice(i).match(/^[A-Za-z]+/);
    if (w) {
      const word = w[0];
      if (GREEK[word]) out.push({ t: GREEK[word], it: word === 'theta' });
      else out.push({ t: word, it: /^[a-z]$/.test(word) });
      i += word.length;
      continue;
    }
    if (ch === '-' && (/[\d.]/.test(s[i + 1] ?? '') || (s[i - 1] === ' ' && s[i + 1] === ' '))) { out.push({ t: MINUS }); i++; continue; }
    const n = s.slice(i).match(/^[^A-Za-z_-]+/);
    if (n) { out.push({ t: n[0] }); i += n[0].length; continue; }
    out.push({ t: ch }); i++;
  }
  return out;
}
const subPx = (size) => Math.max(size * SUB, 17);     // a subscript never under 17 design px (14 px at scale 0.84)
const piecesW = (ps, size) => ps.reduce((s, p) => s + textWidth(p.t, p.sub ? subPx(size) : size) * (p.it ? 0.96 : 1), 0);
function piecesSvg(ps, x, y, size, o) {
  const body = ps.map((p) => {
    if (p.sub) return `<tspan style="font-size:${f1(subPx(size))}px" dy="${f1(size * 0.24)}">${esc(p.t)}</tspan><tspan dy="${f1(-size * 0.24)}">${String.fromCharCode(0x200b)}</tspan>`;
    return p.it ? `<tspan style="font-style:italic">${esc(p.t)}</tspan>` : `<tspan>${esc(p.t)}</tspan>`;
  }).join('');
  const halo = o.halo === false ? '' : `;stroke:var(--sim-bg-surface);stroke-width:${o.haloW ?? 5};paint-order:stroke;stroke-linejoin:round`;
  return `<text x="${f1(x)}" y="${f1(y)}" text-anchor="start" style="fill:${o.col};font-size:${f1(size)}px;white-space:pre${halo}">${body}</text>`;
}
// Split source into runs and {num/den} fractions (the first '/' inside the braces splits).
function mathSegs(src) {
  const segs = [], re = /\{([^{}]*)\}/g, s = String(src ?? '');
  let last = 0, m;
  while ((m = re.exec(s))) {
    if (m.index > last) segs.push({ run: s.slice(last, m.index) });
    const k = m[1].indexOf('/');
    if (k < 0) segs.push({ run: m[1] });
    else segs.push({ num: m[1].slice(0, k).trim(), den: m[1].slice(k + 1).trim() });
    last = m.index + m[0].length;
  }
  if (last < s.length) segs.push({ run: s.slice(last) });
  return segs;
}

/**
 * One line of maths as SVG text (see the header). src: 'm = {4/8} = {1/2}', 'm = {y_2 - y_1/x_2 - x_1}',
 * '{Delta y/Delta x}'. o = { size (26), anchor ('start' | 'middle' | 'end'), col (or tone), cols (per-segment
 * colours: [seg index] -> colour; a fraction is one segment), halo, narr (data-narr on the group), dim }.
 * Returns { svg, w, h, top, bottom } (px; y is the baseline of the plain text, fractions centre on its maths axis).
 */
export function mathSvg(x, y, src, o = {}) {
  const size = o.size ?? 26, col = o.col ?? (o.tone != null ? inkOf(o.tone) : 'var(--sim-label)');
  const segs = mathSegs(src), fs = size * FR, gap = size * 0.12;
  const lay = segs.map((g) => {
    if (g.run != null) { const ps = mathPieces(g.run); return { ...g, ps, w: piecesW(ps, size) }; }
    const n = mathPieces(g.num), d = mathPieces(g.den);
    return { ...g, n, d, w: Math.max(piecesW(n, fs), piecesW(d, fs)) + 2 * gap + size * 0.16 };
  });
  const W = lay.reduce((s, g) => s + g.w, 0);
  let cx = o.anchor === 'middle' ? x - W / 2 : o.anchor === 'end' ? x - W : x;
  const axis = y - size * 0.32, hasFrac = lay.some((g) => g.num != null);
  let svg = '';
  lay.forEach((g, i) => {
    const c = o.cols?.[i] ?? col, oo = { col: c, halo: o.halo, haloW: o.haloW };
    if (g.run != null) { svg += piecesSvg(g.ps, cx, y, size, oo); cx += g.w; return; }
    const mid = cx + g.w / 2, nw = piecesW(g.n, fs), dw = piecesW(g.d, fs), bw = Math.max(nw, dw) + gap * 1.2;
    svg += piecesSvg(g.n, mid - nw / 2, axis - fs * 0.3, fs, oo);
    svg += `<path d="M${f1(mid - bw / 2)} ${f1(axis)}H${f1(mid + bw / 2)}" style="fill:none;stroke:${c};stroke-width:${f1(Math.max(2.5, size * 0.1))};stroke-linecap:round"/>`;
    svg += piecesSvg(g.d, mid - dw / 2, axis + fs * 1.0, fs, oo);
    cx += g.w;
  });
  const top = hasFrac ? axis - fs * 1.1 : y - size * 0.82, bottom = hasFrac ? axis + fs * 1.24 : y + size * 0.22;
  const narr = o.narr ? ` data-narr="${esc(o.narr)}"` : '';
  const x0 = cx - W;
  return { svg: `<g${narr} style="opacity:${o.dim ? 0.38 : 1}">${svg}</g>`, w: W, h: bottom - top, top, bottom, box: { x: x0, y: top, w: W, h: bottom - top } };
}

const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a || 1; };

/**
 * The slope readout "m = rise/run" with a true stacked fraction (see the header). rise / run: numbers (or text).
 * o = { lead ('m ='), reduce (true: '= 1/2' after an unreduced fraction, or '= 2' when whole), undef ('undefined':
 * the text when run is 0), size (26), tone / col, anchor, narr, dim }. Run 0 shows "m undefined", never a number.
 */
export function slopeSvg(x, y, rise, run, o = {}) {
  const lead = o.lead ?? 'm =';
  if (typeof run === 'number' && Math.abs(run) < 1e-12) return mathSvg(x, y, `${lead.replace(/\s*=\s*$/, '')} ${o.undef ?? 'undefined'}`, o);
  const t = (v) => (typeof v === 'number' ? fmtCoord(v) : String(v));
  let src = `${lead} {${t(rise)}/${t(run)}}`;
  if (o.reduce !== false && typeof rise === 'number' && typeof run === 'number' && Number.isInteger(rise) && Number.isInteger(run)) {
    const g = gcd(rise, run), s = run < 0 ? -1 : 1, n = (s * rise) / g, d = (s * run) / g;
    if (d === 1) src += ` = ${fmtCoord(n)}`;
    else if (g !== 1 || s < 0) src += ` = ${n < 0 ? MINUS : ''}{${Math.abs(n)}/${d}}`;
  }
  return mathSvg(x, y, src, o);
}

// -- Mirror, translation, angle, cut-off triangle, quadrants ------------------------------

const narrG = (id, svg, alpha = 1) => `<g${id ? ` data-narr="${esc(id)}"` : ''}${alpha < 1 ? ` style="opacity:${alpha}"` : ''}>${svg}</g>`;
// A line as { a, b } (y = ax + b) or { v: x } (vertical) from { a, b } | { P, Q } | { x } | 'x' | 'y'.
function lineOf(m) {
  if (m === 'x') return { a: 0, b: 0 };
  if (m === 'y') return { v: 0 };
  if (m.x != null && m.P == null && m.a == null) return { v: m.x };
  if (m.a != null) return Number.isFinite(m.a) ? { a: m.a, b: m.b ?? 0 } : { v: m.b ?? 0 };
  const P = ptOf(m.P), Q = ptOf(m.Q);
  if (Math.abs(Q.x - P.x) < 1e-12) return { v: P.x };
  const a = (Q.y - P.y) / (Q.x - P.x);
  return { a, b: P.y - a * P.x };
}

/** The image of P in a mirror: 'x' | 'y' (an axis), 'O' (the origin), { a, b } | { P, Q } | { x } (a line). */
export function reflectPoint(P, mirror) {
  const p = ptOf(P);
  if (mirror === 'O') return { x: -p.x, y: -p.y };
  const L = lineOf(mirror);
  if (L.v != null) return { x: 2 * L.v - p.x, y: p.y };
  // Reflect in y = ax + b: d = (x + (y - b) a) / (1 + a^2).
  const d = (p.x + (p.y - L.b) * L.a) / (1 + L.a * L.a);
  return { x: 2 * d - p.x, y: 2 * d * L.a - p.y + 2 * L.b };
}

function arrowPath(p, q, c, w, o = {}) {
  const L = Math.hypot(q.x - p.x, q.y - p.y);
  if (L < 2) return '';
  const ux = (q.x - p.x) / L, uy = (q.y - p.y) / L, h = Math.min(o.head ?? 16, L * 0.45), bx = q.x - ux * h, by = q.y - uy * h;
  return `<path d="M${f1(p.x)} ${f1(p.y)}L${f1(bx)} ${f1(by)}" style="fill:none;stroke:${c};stroke-width:${f1(w)};stroke-linecap:round"/>`
    + `<path d="M${f1(q.x)} ${f1(q.y)}L${f1(bx - uy * h * 0.6)} ${f1(by + ux * h * 0.6)}L${f1(bx + uy * h * 0.6)} ${f1(by - ux * h * 0.6)}Z" style="fill:${c};stroke:${c};stroke-width:2;stroke-linejoin:round"/>`;
}

/**
 * A reflection (see the header): the mirror lit, P and its image P', a dashed join, equal-distance ticks on its
 * two halves and a right-angle mark where it meets a line mirror. mirror: 'x' | 'y' | 'O' | { a, b } | { P, Q } | { x }.
 * o = { tone (point and join, 'accent'), mirrorTone (6), mirror (true: light the mirror line / ring O),
 * names (['P', "P'"]; null: no tags), tags (true), place ([P, image] tag places), size, r, avoid, dim,
 * narr { mirror, P, image, join } }. Returns markup; o.out receives { image, boxes }.
 */
export function mirrorSvg(f, mirror, P, o = {}) {
  const p = ptOf(P), q = reflectPoint(p, mirror), t = o.tone ?? 'accent', c = colOf(t), mc = colOf(o.mirrorTone ?? 6);
  const nr = o.narr ?? {}, size = o.size ?? Math.max(26, f.size), L = lookOf();
  let svg = '';
  if (o.mirror !== false) {
    let m = '';
    if (mirror === 'O') {
      const O = f.toPx(0, 0);
      m = `<circle cx="${f1(O.x)}" cy="${f1(O.y)}" r="11" style="fill:${mc};fill-opacity:0.25;stroke:${mc};stroke-width:${f1(4 * L.rim)}"/>`;
    } else {
      const ln = lineOf(mirror), ends = ln.v != null ? clipLine(f, Infinity, ln.v) : clipLine(f, ln.a, ln.b);
      if (ends) {
        const a = f.toPx(ends[0].x, ends[0].y), b = f.toPx(ends[1].x, ends[1].y);
        m = `<path d="M${f1(a.x)} ${f1(a.y)}L${f1(b.x)} ${f1(b.y)}" style="fill:none;stroke:${mc};stroke-width:12;stroke-linecap:round;opacity:0.28"/>`
          + `<path d="M${f1(a.x)} ${f1(a.y)}L${f1(b.x)} ${f1(b.y)}" style="fill:none;stroke:${mc};stroke-width:4;stroke-linecap:round"/>`;
      }
    }
    svg += narrG(nr.mirror, m);
  }
  // The join, dashed, with a double tick on each half (equal distances) and a right-angle mark at the foot.
  const A = f.toPx(p.x, p.y), B = f.toPx(q.x, q.y), M = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
  const len = Math.hypot(B.x - A.x, B.y - A.y) || 1, ux = (B.x - A.x) / len, uy = (B.y - A.y) / len, nx = -uy, ny = ux;
  let j = `<path d="M${f1(A.x)} ${f1(A.y)}L${f1(B.x)} ${f1(B.y)}" style="fill:none;stroke:${c};stroke-width:3;stroke-dasharray:9 7;stroke-linecap:round"/>`;
  if (o.ticks !== false && len > 60) {
    let d = '';
    for (const k of [0.25, 0.75]) {
      const cx = A.x + (B.x - A.x) * k, cy = A.y + (B.y - A.y) * k;
      for (const s of [-4, 4]) d += `M${f1(cx + ux * s - nx * 9)} ${f1(cy + uy * s - ny * 9)}l${f1(nx * 18)} ${f1(ny * 18)}`;
    }
    j += `<path d="${d}" style="fill:none;stroke:${c};stroke-width:3;stroke-linecap:round"/>`;
  }
  if (mirror !== 'O' && len > 60) {
    const k = 12;
    j += `<path d="M${f1(M.x + ux * k)} ${f1(M.y + uy * k)}l${f1(nx * k)} ${f1(ny * k)}l${f1(-ux * k)} ${f1(-uy * k)}" style="fill:none;stroke:${c};stroke-width:2.5;stroke-linejoin:round"/>`;
  }
  svg += narrG(nr.join, j);
  const names = o.names === undefined ? ['P', 'P\u2032'] : o.names, avoid = [...(o.avoid ?? [])];
  if (mirror !== 'O') { const ln = lineOf(mirror); avoid.push(ln.v != null ? { P: { x: ln.v, y: 0 }, Q: { x: ln.v, y: 1 } } : { a: ln.a, b: ln.b }); }
  const boxes = [];
  [[p, 0, nr.P], [q, 1, nr.image]].forEach(([pt, i, id]) => {
    const out = {};
    const tag = o.tags === false || !names ? undefined : `${names[i]}(${fmtCoord(pt.x)}, ${fmtCoord(pt.y)})`;
    svg += narrG(id, pointSvg(f, pt.x, pt.y, { tone: t, r: o.r, size, tag, place: o.place?.[i], avoid: [...avoid, ...boxes], out }));
    if (out.box) boxes.push(out.box);
  });
  if (o.out) { o.out.image = q; o.out.boxes = boxes; }
  return `<g style="opacity:${o.dim ? 0.38 : 1}">${svg}</g>`;
}

/**
 * A translation by (dx, dy) from P (see the header): the run arrow across, then the rise arrow up (or down),
 * each labelled, the image point at the end. o = { runTone (5), riseTone (3), tone (points, 'accent'),
 * runLabel / riseLabel (default '3 right', '2 up'; false hides), names (['P', "P'"]; null: no tags), points
 * (true), size, avoid, place, dim, narr { run, rise, P, image } }. Returns markup.
 */
export function translateSvg(f, P, dx, dy, o = {}) {
  const p = ptOf(P), C = { x: p.x + dx, y: p.y }, q = { x: p.x + dx, y: p.y + dy };
  const a = f.toPx(p.x, p.y), c = f.toPx(C.x, C.y), b = f.toPx(q.x, q.y), nr = o.narr ?? {};
  const size = o.size ?? Math.max(26, f.size), w = o.width ?? 5;
  const rc = colOf(o.runTone ?? 5), uc = colOf(o.riseTone ?? 3), lab = [];
  let svg = '';
  const runL = o.runLabel === false ? '' : realMinus(o.runLabel ?? `${fmtCoord(Math.abs(dx))} ${dx < 0 ? 'left' : 'right'}`);
  const riseL = o.riseLabel === false ? '' : realMinus(o.riseLabel ?? `${fmtCoord(Math.abs(dy))} ${dy < 0 ? 'down' : 'up'}`);
  if (Math.abs(dx) > 1e-9) {
    const ry = c.y + (dy > 0 ? 1 : -1) * (size * 0.62 + 10) + size * 0.36;
    if (runL) lab.push(boxOf(runL, (a.x + c.x) / 2, ry, size));
    svg += narrG(nr.run, arrowPath(a, c, rc, w) + (runL ? textSvg(runL, (a.x + c.x) / 2, ry, { size, col: inkOf(o.runTone ?? 5) }) : ''));
  }
  if (Math.abs(dy) > 1e-9) {
    const tw = textWidth(riseL, size), side = dx < 0 ? -1 : 1;
    if (riseL) lab.push(boxOf(riseL, c.x + side * (tw / 2 + 12), (c.y + b.y) / 2 + size * 0.36, size));
    svg += narrG(nr.rise, arrowPath(c, b, uc, w) + (riseL ? textSvg(riseL, c.x + side * (tw / 2 + 12), (c.y + b.y) / 2 + size * 0.36, { size, col: inkOf(o.riseTone ?? 3) }) : ''));
  }
  if (o.points !== false) {
    const names = o.names === undefined ? ['P', 'P\u2032'] : o.names, t = o.tone ?? 'accent', boxes = [];
    [[p, 0, nr.P], [q, 1, nr.image]].forEach(([pt, i, id]) => {
      const out = {};
      const tag = names ? `${names[i]}(${fmtCoord(pt.x)}, ${fmtCoord(pt.y)})` : undefined;
      svg += narrG(id, pointSvg(f, pt.x, pt.y, { tone: t, size, tag, place: o.place?.[i], avoid: [...(o.avoid ?? []), ...lab, ...boxes, { P: p, Q: C }, { P: C, Q: q }], out }));
      if (out.box) boxes.push(out.box);
    });
  }
  return `<g style="opacity:${o.dim ? 0.38 : 1}">${svg}</g>`;
}

/**
 * The angle theta a line makes with the positive x-axis, 0 to 180 degrees, as an arc at the point where it cuts
 * the x-axis (o.at: a data x instead). line: { a, b } | { P, Q } | { x }. o = { tone (8), r (arc radius px, 50),
 * label ('theta'; a string: 'theta = 45 deg' style is the caller's; false hides), size, wedge (true: a soft tint),
 * dim, narr }. '' when the line is horizontal (theta 0) or misses the x-axis inside the frame.
 */
export function angleArcSvg(f, line, o = {}) {
  const L = lineOf(line);
  let x0, deg;
  if (L.v != null) { x0 = L.v; deg = 90; } else {
    if (Math.abs(L.a) < 1e-12) return '';
    x0 = o.at ?? -L.b / L.a; deg = Math.atan(L.a) * 180 / Math.PI; if (deg < 0) deg += 180;
  }
  if (x0 < f.x0 || x0 > f.x1) return '';
  const V = f.toPx(x0, 0), r = o.r ?? 50, c = colOf(o.tone ?? 8), th = deg * Math.PI / 180;
  const E = { x: V.x + r * Math.cos(th), y: V.y - r * Math.sin(th) }, big = deg > 180 ? 1 : 0;
  let svg = '';
  if (o.wedge !== false) svg += `<path d="M${f1(V.x)} ${f1(V.y)}L${f1(V.x + r)} ${f1(V.y)}A${f1(r)} ${f1(r)} 0 ${big} 0 ${f1(E.x)} ${f1(E.y)}Z" style="fill:${c};opacity:0.18"/>`;
  svg += `<path d="M${f1(V.x + r)} ${f1(V.y)}A${f1(r)} ${f1(r)} 0 ${big} 0 ${f1(E.x)} ${f1(E.y)}" style="fill:none;stroke:${c};stroke-width:4;stroke-linecap:round"/>`;
  if (o.label !== false) {
    const size = o.size ?? Math.max(26, f.size), text = o.label ?? 'theta', mid = th / 2, R = r + size * 0.75;
    const m = mathSvg(V.x + R * Math.cos(mid), V.y - R * Math.sin(mid) + size * 0.34, text, { size, col: inkOf(o.tone ?? 8), anchor: 'middle' });
    svg += m.svg;
  }
  return narrG(o.narr, svg, o.dim ? 0.38 : 1);
}

/**
 * The triangle a line cuts off with the axes (O, its x-intercept, its y-intercept), shaded (see the header).
 * line: { a, b } | { P, Q }. o = { tone (7), area (true: 'area = A' from the intercepts; a string: that text;
 * false: none), size, dim, narr, out }. '' when the line passes through O or is parallel to an axis.
 */
export function cutTriangleSvg(f, line, o = {}) {
  const L = lineOf(line);
  if (L.v != null || Math.abs(L.a) < 1e-12 || Math.abs(L.b) < 1e-12) return '';
  const xi = -L.b / L.a, O = f.toPx(0, 0), X = f.toPx(xi, 0), Y = f.toPx(0, L.b), c = colOf(o.tone ?? 7);
  let svg = `<path d="M${f1(O.x)} ${f1(O.y)}L${f1(X.x)} ${f1(X.y)}L${f1(Y.x)} ${f1(Y.y)}Z" style="fill:${c};fill-opacity:0.24;stroke:${c};stroke-width:3;stroke-linejoin:round"/>`;
  if (o.area !== false && o.area != null) {
    const size = o.size ?? Math.max(26, f.size);
    const text = o.area === true ? `area = ${fmtCoord(Math.abs(xi * L.b) / 2)}` : realMinus(o.area);
    const cx = (O.x + X.x + Y.x) / 3, cy = (O.y + X.y + Y.y) / 3 + size * 0.36;
    svg += textSvg(text, cx, cy, { size, col: inkOf(o.tone ?? 7) });
    if (o.out) o.out.box = boxOf(text, cx, cy, size);
  }
  return narrG(o.narr, svg, o.dim ? 0.38 : 1);
}

/**
 * Quadrants I to IV (anticlockwise from top right): a soft tint and a big numeral in each quadrant's visible part
 * (see the header). o = { tint (true: all; a list ['I', 'III']: those; false: none), tone ('accent'), numerals
 * (true), lit (a list: those numerals in the tone, the rest muted), size (numeral px, 1.5 x f.size, >= 30),
 * at ({ I: [x, y] }: numeral centre in data units), narr ({ I: id, ... }) }.
 */
export function quadrantsSvg(f, o = {}) {
  const Q = [['I', 0, f.x1, 0, f.y1], ['II', f.x0, 0, 0, f.y1], ['III', f.x0, 0, f.y0, 0], ['IV', 0, f.x1, f.y0, 0]];
  const c = colOf(o.tone ?? 'accent'), size = o.size ?? Math.max(30, f.size * 1.5);
  let svg = '';
  for (const [n, xa, xb, ya, yb] of Q) {
    const x0 = Math.max(f.x0, xa), x1 = Math.min(f.x1, xb), y0 = Math.max(f.y0, ya), y1 = Math.min(f.y1, yb);
    if (x1 - x0 < 1e-9 || y1 - y0 < 1e-9) continue;
    const a = f.toPx(x0, y1), b = f.toPx(x1, y0);
    const tinted = o.tint === true || (Array.isArray(o.tint) && o.tint.includes(n));
    let g = tinted ? `<rect x="${f1(a.x)}" y="${f1(a.y)}" width="${f1(b.x - a.x)}" height="${f1(b.y - a.y)}" style="fill:${c};opacity:0.12"/>` : '';
    if (o.numerals !== false && b.x - a.x > size && b.y - a.y > size) {
      const lit = !o.lit || o.lit.includes(n);
      const at = o.at?.[n] ? f.toPx(o.at[n][0], o.at[n][1]) : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      g += textSvg(n, at.x, at.y + size * 0.36, { size, col: lit && o.lit ? inkOf(o.tone ?? 'accent') : 'var(--sim-label-muted)', alpha: lit ? 0.9 : 0.45, halo: false });
    }
    svg += narrG(o.narr?.[n], g);
  }
  return svg;
}

// -- Drag ---------------------------------------------------------------------------------

/** A grid-snapped draggable point (see the header). */
export function dragPoint(frame, o = {}) {
  const F = typeof frame === 'function' ? frame : () => frame;
  const snap = o.snap ?? 1;
  let pos = { x: o.x ?? 0, y: o.y ?? 0 };
  const clampData = (q) => snapClamp(F(), q, snap, o.min, o.max);
  const h = dragHandle({
    radius: o.radius ?? 22,
    at: () => F().toPx(pos.x, pos.y),
    snap: (q) => { const f = F(), d = clampData(f.toData(q.x, q.y)); return f.toPx(d.x, d.y); },
    onMove: (q) => { const d = clampData(F().toData(q.x, q.y)); if (d.x !== pos.x || d.y !== pos.y) { pos = d; o.onMove?.({ ...pos }); } },
    onCommit: () => o.onCommit?.({ ...pos }),
    onStart: o.onStart,
  });
  const KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  const d = {
    get dragging() { return h.dragging; },
    pos: () => ({ ...pos }),
    set(x, y) { pos = clampData({ x, y }); },
    hover: (p) => h.hover(p),
    down: (p) => h.down(p),
    move: (p) => h.move(p),
    up: (p) => h.up(p),
    key(e) {
      const k = KEYS[e?.key];
      if (!k) return false;
      const s = (snap > 0 ? snap : 1) * (e.shiftKey ? 5 : 1);
      const next = clampData({ x: pos.x + k[0] * s, y: pos.y + k[1] * s });
      if (next.x === pos.x && next.y === pos.y) return false;
      pos = next;
      o.onMove?.({ ...pos });
      return true;
    },
    bindKeys(el, onChange, bo = {}) {
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
      if (bo.label) el.setAttribute('aria-label', bo.label);
      const fn = (e) => { if (d.key(e)) { e.preventDefault(); onChange?.({ ...pos }); o.onCommit?.({ ...pos }); } };
      el.addEventListener('keydown', fn);
      return () => el.removeEventListener('keydown', fn);
    },
  };
  return d;
}

// -- Curves, end dots, projections, vertical lines (added 2026-11-20, relations-and-functions) -----------

/** Arrival motion classes for the parts below (add to the scene css). Use them only on the paint where
 *  arrivalStep() equals the step, so a cold landing shows the finished picture at rest. */
export const SIM_PLANE_MOTION_CSS = `
svg .spl-draw { stroke-dasharray: 1 2; stroke-dashoffset: 1; animation: spl-draw var(--dur, 0.6s) ease-in-out forwards; animation-delay: var(--d, 0s); }
@keyframes spl-draw { to { stroke-dashoffset: 0; } }
svg .spl-in { animation: spl-in 0.45s ease both; animation-delay: var(--d, 0s); }
@keyframes spl-in { from { opacity: 0; } to { opacity: 1; } }
svg .spl-pop { transform-box: fill-box; transform-origin: center; animation: spl-pop 0.4s ease-out both; animation-delay: var(--d, 0s); }
@keyframes spl-pop { from { opacity: 0; transform: scale(0.5); } to { opacity: 1; transform: none; } }
svg .spl-flash { opacity: 0; animation: spl-flash var(--dur, 0.12s) linear both; animation-delay: var(--d, 0s); }
@keyframes spl-flash { 0% { opacity: 0; } 1% { opacity: 1; } 99% { opacity: 1; } 100% { opacity: 0; } }
svg .spl-shift { animation: spl-shift var(--dur, 0.9s) ease-in-out both; animation-delay: var(--d, 0s); }
@keyframes spl-shift { from { transform: translate(var(--sx, 0px), var(--sy, 0px)); } to { transform: none; } }
@media (prefers-reduced-motion: reduce) {
  svg .spl-draw { animation: none; stroke-dashoffset: 0; } svg .spl-in, svg .spl-pop, svg .spl-shift { animation: none; }
  svg .spl-flash { display: none; }
}
`;

const motionAt = (o) => (o.draw != null ? { cls: true, d: +o.draw || 0, dur: o.dur ?? 0.6 } : null);

/**
 * The visible polylines of y = fn(x) sampled over [o.from, o.to] (default the frame), in data units:
 * a break where fn is not finite, at each x in o.breaks, or where it jumps more than o.jump (default half the
 * y span) between samples; each piece clipped to the frame. Returns [[{ x, y }...], ...].
 */
export function curveRuns(f, fn, o = {}) {
  const a = o.from ?? f.x0, b = o.to ?? f.x1, n = o.samples ?? 320, span = f.y1 - f.y0;
  const jump = o.jump ?? span * 0.5, lim = span * 4, br = (o.breaks ?? []).slice().sort((p, q) => p - q);
  const raw = [];
  let cur = [];
  const flush = () => { if (cur.length > 1) raw.push(cur); cur = []; };
  let prev = null;
  for (let i = 0; i <= n; i++) {
    const x = a + (b - a) * i / n;
    if (prev != null && br.some((k) => k > prev.x && k <= x)) flush();
    const y = fn(x);
    if (!Number.isFinite(y)) { flush(); prev = null; continue; }
    const yc = clamp(y, f.y0 - lim, f.y1 + lim);
    if (prev && Math.abs(yc - prev.y) > jump) flush();
    // A sample exactly on a break counts with the piece on its right.
    if (br.includes(x) && cur.length) flush();
    cur.push({ x, y: yc });
    prev = { x, y: yc };
  }
  flush();
  const out = [];
  for (const run of raw) {
    let vis = [];
    for (let i = 1; i < run.length; i++) {
      const c = clipSeg(f, run[i - 1], run[i]);
      if (!c) { if (vis.length > 1) out.push(vis); vis = []; continue; }
      const last = vis[vis.length - 1];
      if (!last || Math.hypot(last.x - c[0].x, last.y - c[0].y) > 1e-9) { if (vis.length > 1) out.push(vis); vis = [c[0]]; }
      vis.push(c[1]);
    }
    if (vis.length > 1) out.push(vis);
  }
  return out;
}

// An arrowhead at px point q, pointing from px point p towards q.
function headAt(p, q, c, w) {
  const L = Math.hypot(q.x - p.x, q.y - p.y) || 1, ux = (q.x - p.x) / L, uy = (q.y - p.y) / L, s = Math.max(12, w * 3);
  const bx = q.x - ux * s, by = q.y - uy * s;
  return `<path d="M${f1(q.x + ux * 2)} ${f1(q.y + uy * 2)}L${f1(bx - uy * s * 0.55)} ${f1(by + ux * s * 0.55)}L${f1(bx + uy * s * 0.55)} ${f1(by - ux * s * 0.55)}Z" style="fill:${c}"/>`;
}

/**
 * The graph of y = fn(x) (see curveRuns for breaks and clipping). o = { from, to, breaks, jump, samples,
 * tone (1), width (5), dash, faint (a dimmed thin copy: the original under a shifted graph), dim,
 * ends ('both' | 'start' | 'end' | true: arrowheads where a piece goes on; default none),
 * t (0..1: static draw progress over the whole length, for a live tween), draw (seconds: CSS draw-in from
 * then, o.dur long; arrowheads pop at the end), narr }. Returns markup.
 */
export function curveSvg(f, fn, o = {}) {
  const runs = curveRuns(f, fn, o), c = colOf(o.tone ?? 1), w = o.faint ? (o.width ?? 4) : (o.width ?? 5);
  const px = runs.map((r) => r.map((p) => f.toPx(p.x, p.y)));
  const lens = px.map((r) => r.reduce((s, p, i) => (i ? s + Math.hypot(p.x - r[i - 1].x, p.y - r[i - 1].y) : 0), 0));
  const total = lens.reduce((s, v) => s + v, 0) || 1, t = o.t == null ? 1 : clamp(o.t, 0, 1), m = motionAt(o);
  const ends = o.ends === true ? 'both' : o.ends;
  let svg = '', acc = 0;
  px.forEach((r, i) => {
    if (r.length < 2) return;
    const from = acc / total, to = (acc + lens[i]) / total; acc += lens[i];
    const local = t >= to ? 1 : t <= from ? 0 : (t - from) / (to - from);
    if (local <= 0) return;
    const d = 'M' + r.map((p) => `${f1(p.x)} ${f1(p.y)}`).join('L');
    const dash = o.dash ? `;stroke-dasharray:${o.dash === true ? '13 10' : o.dash}` : local < 1 ? `;stroke-dasharray:${local.toFixed(4)} 2` : '';
    const anim = m && !o.dash && local >= 1 ? ` class="spl-draw" style="--d:${f1(m.d + m.dur * from)}s;--dur:${f1(Math.max(0.2, m.dur * (to - from)))}s;` : ' style="';
    svg += `<path pathLength="1" d="${d}"${anim}fill:none;stroke:${c};stroke-width:${w};stroke-linecap:round;stroke-linejoin:round${dash}"/>`;
    if (ends && local >= 1) {
      let h = '';
      if (ends === 'both' || ends === 'start') h += headAt(r[Math.min(3, r.length - 1)], r[0], c, w);
      if (ends === 'both' || ends === 'end') h += headAt(r[Math.max(0, r.length - 4)], r[r.length - 1], c, w);
      svg += m ? `<g class="spl-in" style="--d:${f1(m.d + m.dur * to)}s">${h}</g>` : h;
    }
  });
  const op = o.faint ? 0.32 : o.dim ? 0.38 : 1;
  const narr = o.narr ? ` data-narr="${esc(o.narr)}"` : '';
  return `<g${narr} style="opacity:${op}">${svg}</g>`;
}

/** An end dot at (x, y): o.open true = not included (a ring on the paper), else filled = included.
 *  o = { open, tone (1), r (7), dim, narr }. */
export function endDotSvg(f, x, y, o = {}) {
  const p = f.toPx(x, y), c = colOf(o.tone ?? 1), r = o.r ?? 7;
  const dot = o.open
    ? `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${f1(r)}" style="fill:var(--sim-bg-surface);stroke:${c};stroke-width:3.5"/>`
    : `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${f1(r)}" style="fill:${c};stroke:${shade(c, 58)};stroke-width:2"/>`;
  const narr = o.narr ? ` data-narr="${esc(o.narr)}"` : '';
  return `<g${narr} style="opacity:${o.dim ? 0.38 : 1}">${dot}</g>`;
}

/**
 * The step graph y = fn(x) with steps o.step wide (default the greatest integer [x]: fn Math.floor, step 1)
 * over [o.from, o.to] (default the frame): each piece [k, k + step) flat at fn(k), a filled dot at its left
 * end (included) and an open dot at its right end (not included); pieces outside the frame left out.
 * o = { fn, step, from, to, tone (1), width (5), r (7), dim, draw (seconds: pieces draw in left to right,
 * o.each (0.25) apart), narr, narrStep (prefix: each piece gets data-narr prefix + k, minus as m) }.
 */
export function stepsSvg(f, o = {}) {
  const fn = o.fn ?? Math.floor, s = o.step ?? 1, c = colOf(o.tone ?? 1), w = o.width ?? 5;
  const a = Math.floor((o.from ?? f.x0) / s) * s, b = o.to ?? f.x1;
  let svg = '', i = 0;
  for (let k = a; k < b - 1e-9; k += s) {
    const y = fn(k + s * 1e-6);
    if (!Number.isFinite(y) || y < f.y0 - 1e-9 || y > f.y1 + 1e-9) continue;
    const x0 = Math.max(k, f.x0), x1 = Math.min(k + s, f.x1);
    if (x1 <= x0) continue;
    const p = f.toPx(x0, y), q = f.toPx(x1, y), r = o.r ?? 7;
    let g = `<path d="M${f1(p.x)} ${f1(p.y)}H${f1(q.x - (x1 === k + s ? r : 0))}" style="fill:none;stroke:${c};stroke-width:${w};stroke-linecap:round"/>`;
    if (x0 === k) g += endDotSvg(f, k, y, { tone: o.tone, r });
    if (x1 === k + s) g += endDotSvg(f, k + s, y, { tone: o.tone, r, open: true });
    const id = o.narrStep ? ` data-narr="${esc(o.narrStep + String(fmtCoord(k)).replace(MINUS, 'm'))}"` : '';
    const anim = o.draw != null ? ` class="spl-in" style="--d:${f1(+o.draw + (o.each ?? 0.25) * i)}s"` : '';
    svg += `<g${id}${anim}>${g}</g>`;
    i++;
  }
  const narr = o.narr ? ` data-narr="${esc(o.narr)}"` : '';
  return `<g${narr} style="opacity:${o.dim ? 0.38 : 1}">${svg}</g>`;
}

/**
 * The projection of point P on an axis: a dashed drop from P to the foot of the perpendicular on the axis
 * (o.axis 'x': straight down or up to the x-axis; 'y': across to the y-axis) and a foot dot.
 * o = { axis ('x'), tone (5), width (3), foot (true), r (6), t (0..1 static progress), draw (seconds: the
 * drop draws in, o.dur 0.5, then the foot pops), dim, narr }. Returns markup.
 */
export function projectSvg(f, P, o = {}) {
  const p0 = ptOf(P), ax = o.axis ?? 'x', c = colOf(o.tone ?? 5), w = o.width ?? 3;
  const footD = ax === 'x' ? { x: p0.x, y: clamp(0, f.y0, f.y1) } : { x: clamp(0, f.x0, f.x1), y: p0.y };
  const p = f.toPx(p0.x, p0.y), q = f.toPx(footD.x, footD.y), t = o.t == null ? 1 : clamp(o.t, 0, 1);
  const e = { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }, m = motionAt({ draw: o.draw, dur: o.dur ?? 0.5 });
  let svg = `<path d="M${f1(p.x)} ${f1(p.y)}L${f1(e.x)} ${f1(e.y)}"${m ? ` class="spl-in" style="--d:${f1(m.d)}s;` : ' style="'}fill:none;stroke:${c};stroke-width:${w};stroke-dasharray:7 6;stroke-linecap:round"/>`;
  if (o.foot !== false && t >= 1) {
    const dot = `<circle cx="${f1(q.x)}" cy="${f1(q.y)}" r="${f1(o.r ?? 6)}" style="fill:${c};stroke:${shade(c, 58)};stroke-width:2"/>`;
    svg += m ? `<g class="spl-pop" style="--d:${f1(m.d + m.dur)}s">${dot}</g>` : dot;
  }
  const narr = o.narr ? ` data-narr="${esc(o.narr)}"` : '';
  return `<g${narr} style="opacity:${o.dim ? 0.38 : 1}">${svg}</g>`;
}

/**
 * A thick band on an axis for a domain or a range: [lo, hi] on axis 'x' or 'y' (null or +-Infinity: to the
 * frame edge with an arrow, "goes on"). o = { tone (5), width (10), openLo, openHi (open end dots: not
 * included; default filled), arrowLo, arrowHi (an arrow at that end instead of a dot), dots (true),
 * label (text beside the band, placed clear: o.place 's' | 'n' for x, 'w' | 'e' for y; o.at 0..1 along the band,
 * 0.5), size (f.size),
 * avoid, draw (seconds: the band pops in), dim, narr, out (receives { box } of the label) }.
 */
export function projectBandSvg(f, range, axis = 'x', o = {}) {
  const c = colOf(o.tone ?? 5), w = o.width ?? 10, X = axis === 'x';
  const lo0 = range[0], hi0 = range[1];
  const goLo = o.arrowLo || lo0 == null || lo0 === -Infinity, goHi = o.arrowHi || hi0 == null || hi0 === Infinity;
  const lo = goLo && !Number.isFinite(lo0) ? (X ? f.x0 : f.y0) : lo0, hi = goHi && !Number.isFinite(hi0) ? (X ? f.x1 : f.y1) : hi0;
  const at = (v) => (X ? f.toPx(v, clamp(0, f.y0, f.y1)) : f.toPx(clamp(0, f.x0, f.x1), v));
  const p = at(lo), q = at(hi);
  let svg = `<path d="M${f1(p.x)} ${f1(p.y)}L${f1(q.x)} ${f1(q.y)}" style="fill:none;stroke:${c};stroke-width:${w};stroke-linecap:butt;opacity:0.55"/>`;
  if (goLo) svg += headAt(q, p, c, w * 0.7);
  if (goHi) svg += headAt(p, q, c, w * 0.7);
  if (o.dots !== false) {
    const r = Math.max(7, w * 0.75);
    if (!goLo) svg += endDotSvg(f, X ? lo : clamp(0, f.x0, f.x1), X ? clamp(0, f.y0, f.y1) : lo, { tone: o.tone ?? 5, r, open: o.openLo });
    if (!goHi && hi !== lo) svg += endDotSvg(f, X ? hi : clamp(0, f.x0, f.x1), X ? clamp(0, f.y0, f.y1) : hi, { tone: o.tone ?? 5, r, open: o.openHi });
  }
  if (o.label) {
    const size = o.size ?? f.size, u = o.at ?? 0.5, mid = { x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u };
    const pl = placeTag(f, mid, realMinus(o.label), { size, r: w + 4, order: o.place ? [o.place] : (X ? ['s', 'n'] : ['w', 'e']), avoid: o.avoid });
    if (o.out) o.out.box = pl.box;
    svg += textSvg(realMinus(o.label), pl.x, pl.y, { size, col: inkOf(o.tone ?? 5) });
  }
  const cls = o.draw != null ? ` class="spl-in" style="--d:${f1(+o.draw)}s;` : ' style="';
  const narr = o.narr ? ` data-narr="${esc(o.narr)}"` : '';
  return `<g${narr}${cls}opacity:${o.dim ? 0.38 : 1}">${svg}</g>`;
}

/**
 * Where the vertical line x = k meets a graph. items: a point list [[x, y] | { x, y }...] (exact x match),
 * a function y = fn(x), a list of functions, or objects { at: (k) => [y...] } (a relation such as x = |y|:
 * return every y with (k, y) on it); mixed lists are fine. o.eps (1e-9). Returns [{ x, y }] (no repeats).
 */
export function meetingsAt(items, k, o = {}) {
  const eps = o.eps ?? 1e-9, list = typeof items === 'function' || (items && !Array.isArray(items)) ? [items] : (items ?? []);
  const isPt = (it) => Array.isArray(it) ? typeof it[0] === 'number' : it && typeof it.x === 'number' && typeof it.y === 'number';
  const out = [];
  const add = (y) => { if (Number.isFinite(y) && !out.some((p) => Math.abs(p.y - y) < 1e-7)) out.push({ x: k, y }); };
  for (const it of list) {
    if (isPt(it)) { const p = ptOf(it); if (Math.abs(p.x - k) < eps) add(p.y); } else if (typeof it === 'function') add(it(k)); else if (it && typeof it.at === 'function') (it.at(k) ?? []).forEach(add);
  }
  return out.sort((a, b) => b.y - a.y);
}

/** The count words for n meetings: 'meets once', 'meets twice', 'meets 3 times', 'no meeting'. */
export function meetWords(n) { return n === 0 ? 'no meeting' : n === 1 ? 'meets once' : n === 2 ? 'meets twice' : `meets ${n} times`; }

/**
 * The vertical line x = k across the grid, its meeting points with a graph ringed and the count in words at
 * the top, beside the line (o.countDown: rows of text below the top, 1.1; o.countAt { x, y } px baseline centre:
 * anywhere else, e.g. a status line under the plane on a phone). o = { items (as meetingsAt; or o.points [{ x, y }] already found), tone ('accent'), width (4),
 * dash (true), ring (true), ringTone ('accent'), r (13), count (true: meetWords; a function n -> text; false:
 * none), label (true: 'x = k' at the bottom; text), size (f.size), onlyVisible (true: count the meetings
 * inside the frame only), dim, narr, narrCount (id on the count text) }. Returns markup; o.out receives
 * { meets, box } (box of the count text).
 */
export function vlineSvg(f, k, o = {}) {
  const c = colOf(o.tone ?? 'accent'), size = o.size ?? f.size;
  let pts = o.points ?? meetingsAt(o.items ?? [], k);
  if (o.onlyVisible !== false) pts = pts.filter((p) => p.y >= f.y0 - 1e-9 && p.y <= f.y1 + 1e-9);
  const top = f.toPx(k, f.y1), bot = f.toPx(k, f.y0);
  const dash = o.dash === false ? '' : `;stroke-dasharray:${o.dash === true || o.dash == null ? '12 8' : o.dash}`;
  let svg = `<path d="M${f1(top.x)} ${f1(top.y)}V${f1(bot.y)}" style="fill:none;stroke:${c};stroke-width:${o.width ?? 4};stroke-linecap:round${dash}"/>`;
  if (o.ring !== false) {
    const rc = colOf(o.ringTone ?? 'accent');
    for (const p of pts) { const q = f.toPx(p.x, p.y); svg += `<circle cx="${f1(q.x)}" cy="${f1(q.y)}" r="${f1(o.r ?? 13)}" style="fill:none;stroke:${rc};stroke-width:4"/>`; }
  }
  let box = null;
  if (o.count !== false) {
    const txt = typeof o.count === 'function' ? o.count(pts.length) : meetWords(pts.length);
    // Beside the line near its top: on the right when it fits, else on the left.
    const tw = textWidth(txt, size), right = top.x + 10 + tw <= f.plot.x + f.plot.w - 2;
    const at = o.countAt, x = at ? at.x : right ? top.x + 10 : top.x - 10, y = at ? at.y : top.y + size * (o.countDown ?? 1.1);
    const anc = at ? 'middle' : right ? 'start' : 'end';
    box = { x: anc === 'start' ? x : anc === 'end' ? x - tw : x - tw / 2, y: y - size * 0.82, w: tw, h: size };
    const id = o.narrCount ? ` data-narr="${esc(o.narrCount)}"` : '';
    svg += `<g${id}>${textSvg(txt, x, y, { size, anchor: anc, col: inkOf(o.tone ?? 'accent'), haloW: 6 })}</g>`;
  }
  if (o.label !== false && o.label != null) {
    const txt = o.label === true ? `x = ${fmtCoord(k)}` : realMinus(o.label), tw = textWidth(txt, size);
    const x = clamp(bot.x, f.plot.x + tw / 2 + 4, f.plot.x + f.plot.w - tw / 2 - 4);
    svg += textSvg(txt, x, bot.y - size * 0.45, { size, col: inkOf(o.tone ?? 'accent'), haloW: 6 });
  }
  if (o.out) { o.out.meets = pts.length; o.out.box = box; }
  const narr = o.narr ? ` data-narr="${esc(o.narr)}"` : '';
  return `<g${narr} style="opacity:${o.dim ? 0.38 : 1}">${svg}</g>`;
}

/**
 * The vertical line sweeping across: the line at each k in ks, shown in turn (o.each seconds apart, 0.14)
 * from o.draw seconds, each with its own computed meeting count; the last one (o.rest, default the last k)
 * stays at rest. Without o.draw (a cold landing, a repaint) only the rest line is drawn. o: vlineSvg's
 * options + ks handling { draw, each, rest }. Returns markup; o.out receives the rest line's { meets, box }.
 */
export function sweepSvg(f, ks, o = {}) {
  const each = o.each ?? 0.14, d0 = o.draw, rest = o.rest ?? ks[ks.length - 1];
  let svg = '';
  if (d0 != null) {
    ks.forEach((k, i) => {
      if (k === rest && i === ks.length - 1) return;
      svg += `<g class="spl-flash" style="--d:${f1(+d0 + each * i)}s;--dur:${f1(each)}s">${vlineSvg(f, k, { ...o, out: null, narr: null, narrCount: null })}</g>`;
    });
  }
  const tail = d0 != null ? ` class="spl-in" style="--d:${f1(+d0 + each * Math.max(0, ks.length - 1))}s"` : '';
  return svg + `<g${tail}>${vlineSvg(f, rest, o)}</g>`;
}

/**
 * A graph shift: every point of y = fn(x) moved by (dx, dy) (data units), the original kept faint under it.
 * Draws the faint original, then the moved graph y = fn(x - dx) + dy (it slides into place from the original,
 * o.dur 0.9 s, when o.draw is set), and o.arrows (data x values) small arrows from (x, fn(x)) to (x + dx,
 * fn(x) + dy): the same move for every point. o = curveSvg's (tone, ends, breaks...) + { faintTone (tone),
 * arrows, arrowTone ('label-muted'), draw, dur, narr { from, to, arrows } }. Returns markup.
 */
export function shiftSvg(f, fn, dx, dy, o = {}) {
  const nr = o.narr ?? {}, moved = (x) => fn(x - dx) + dy;
  const breaks = o.breaks ? o.breaks.map((b) => b + dx) : undefined;
  let svg = curveSvg(f, fn, { ...o, tone: o.faintTone ?? o.tone, faint: true, draw: undefined, t: undefined, narr: nr.from });
  let arr = '';
  for (const x of o.arrows ?? []) {
    const y = fn(x);
    if (!Number.isFinite(y)) continue;
    const p = f.toPx(x, y), q = f.toPx(x + dx, y + dy), L = Math.hypot(q.x - p.x, q.y - p.y);
    if (L < 14) continue;
    const ac = colOf(o.arrowTone ?? 'label-muted'), ux = (q.x - p.x) / L, uy = (q.y - p.y) / L;
    const e = { x: q.x - ux * 9, y: q.y - uy * 9 }, s = { x: p.x + ux * 9, y: p.y + uy * 9 };
    arr += `<path d="M${f1(s.x)} ${f1(s.y)}L${f1(e.x - ux * 8)} ${f1(e.y - uy * 8)}" style="fill:none;stroke:${ac};stroke-width:3;stroke-linecap:round"/>` + headAt(s, e, ac, 3.4);
  }
  const m = o.draw != null;
  if (arr) svg += `<g${nr.arrows ? ` data-narr="${esc(nr.arrows)}"` : ''}${m ? ` class="spl-in" style="--d:${f1(+o.draw + (o.dur ?? 0.9))}s"` : ''}>${arr}</g>`;
  const sx = -dx * (f.ux ?? f.unit), sy = dy * (f.uy ?? f.unit);
  const body = curveSvg(f, moved, { ...o, breaks, draw: undefined, narr: nr.to });
  svg += m ? `<g class="spl-shift" style="--d:${f1(+o.draw)}s;--dur:${f1(o.dur ?? 0.9)}s;--sx:${f1(sx)}px;--sy:${f1(sy)}px">${body}</g>` : body;
  return svg;
}

// -- Linear Programming (LPP) half-planes, feasible region & objective sweep ---------------------

function normHalfPlane(con) {
  const op = con.op ?? '<=';
  const flip = op === '>=' || op === '>';
  return {
    A: flip ? -con.a : con.a,
    B: flip ? -con.b : con.b,
    C: flip ? -con.c : con.c,
    strict: op === '<' || op === '>',
  };
}

// Sutherland-Hodgman clip of a convex polygon against A*x + B*y <= C.
function clipPolyHalfPlane(poly, A, B, C) {
  if (!poly.length) return [];
  const EPS = 1e-9;
  const val = (p) => A * p.x + B * p.y - C;
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const S = poly[i], E = poly[(i + 1) % poly.length];
    const vS = val(S), vE = val(E);
    const inS = vS <= EPS, inE = vE <= EPS;
    const hit = () => {
      const denom = vS - vE;
      if (Math.abs(denom) < 1e-12) return { x: S.x, y: S.y };
      const t = vS / denom;
      return { x: S.x + (E.x - S.x) * t, y: S.y + (E.y - S.y) * t };
    };
    if (inS && inE) {
      out.push(E);
    } else if (inS && !inE) {
      out.push(hit());
    } else if (!inS && inE) {
      out.push(hit(), E);
    }
  }
  // Remove near-duplicate consecutive vertices
  const clean = [];
  for (const p of out) {
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1e-7) clean.push(p);
  }
  if (clean.length > 1 && Math.hypot(clean[0].x - clean[clean.length - 1].x, clean[0].y - clean[clean.length - 1].y) <= 1e-7) {
    clean.pop();
  }
  return clean;
}

function clipLinearLine(f, a, b, c) {
  if (Math.abs(b) < 1e-12) {
    if (Math.abs(a) < 1e-12) return null;
    return clipLine(f, Infinity, c / a);
  }
  return clipLine(f, -a / b, c / b);
}

/**
 * Pure Sutherland-Hodgman LPP feasible-region polygon solver (zero DOM).
 * constraints: [{ a, b, c, op: '<=' | '>=' | '<' | '>', label?, tone? }] representing a*x + b*y op c.
 * bounds: { x0, x1, y0, y1 } (or a planeFrame f).
 * Returns { vertices, bounded, empty, area, centroid, cornerValues(c1, c2) }.
 */
export function feasibleRegionSpec(constraints = [], bounds = { x0: 0, x1: 10, y0: 0, y1: 10 }) {
  const x0 = bounds.x0 ?? bounds.minX ?? 0;
  const x1 = bounds.x1 ?? bounds.maxX ?? 10;
  const y0 = bounds.y0 ?? bounds.minY ?? 0;
  const y1 = bounds.y1 ?? bounds.maxY ?? 10;
  const normList = constraints.map(normHalfPlane);

  // Clip viewing box
  let poly = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  for (const hp of normList) {
    poly = clipPolyHalfPlane(poly, hp.A, hp.B, hp.C);
    if (!poly.length) break;
  }

  // Exact boundedness check on a huge bounding box [-1e4, 1e4]^2
  const HUGE = 1e4;
  let big = [{ x: -HUGE, y: -HUGE }, { x: HUGE, y: -HUGE }, { x: HUGE, y: HUGE }, { x: -HUGE, y: HUGE }];
  for (const hp of normList) {
    big = clipPolyHalfPlane(big, hp.A, hp.B, hp.C);
    if (!big.length) break;
  }
  const bounded = big.length === 0 || big.every((p) => Math.abs(p.x) < HUGE * 0.5 && Math.abs(p.y) < HUGE * 0.5);

  const vertices = poly.map((p) => ({
    x: Math.abs(p.x) < 1e-9 ? 0 : +p.x.toFixed(6),
    y: Math.abs(p.y) < 1e-9 ? 0 : +p.y.toFixed(6),
  }));

  // Polygon signed area & centroid
  let sArea = 0, cx = 0, cy = 0;
  for (let i = 0; i < vertices.length; i++) {
    const p = vertices[i], q = vertices[(i + 1) % vertices.length];
    const cross = p.x * q.y - q.x * p.y;
    sArea += cross;
    cx += (p.x + q.x) * cross;
    cy += (p.y + q.y) * cross;
  }
  const area = Math.abs(sArea) * 0.5;
  const empty = vertices.length < 3 || area < 1e-9;
  const centroid = !empty && Math.abs(sArea) > 1e-9
    ? { x: cx / (3 * sArea), y: cy / (3 * sArea) }
    : (vertices.length ? { x: vertices.reduce((s, p) => s + p.x, 0) / vertices.length, y: vertices.reduce((s, p) => s + p.y, 0) / vertices.length } : null);

  function cornerValues(c1, c2) {
    if (!vertices.length) return { corners: [], max: null, min: null };
    const corners = vertices.map((v) => ({
      x: v.x,
      y: v.y,
      z: +(c1 * v.x + c2 * v.y).toFixed(6),
    }));
    let maxZ = -Infinity, minZ = Infinity;
    for (const q of corners) {
      if (q.z > maxZ) maxZ = q.z;
      if (q.z < minZ) minZ = q.z;
    }
    for (const q of corners) {
      q.isMax = Math.abs(q.z - maxZ) < 1e-6;
      q.isMin = Math.abs(q.z - minZ) < 1e-6;
    }
    return {
      corners,
      max: corners.find((q) => q.isMax) ?? null,
      min: corners.find((q) => q.isMin) ?? null,
    };
  }

  return { vertices, bounded, empty, area, centroid, bounds: { x0, x1, y0, y1 }, cornerValues };
}

/**
 * Draw a single linear inequality half-plane a*x + b*y <= c (or >= c) on planeFrame f:
 * shaded feasible (or hatched infeasible) half + clipped boundary line + optional equation label.
 * @opts tone (1), shade ('feasible' | 'infeasible' | 'none'), opacity (0.1), width (3.5), label, size, avoid, out
 */
export function halfPlaneSvg(f, constraint, o = {}) {
  const { a, b, c } = constraint;
  const hp = normHalfPlane(constraint);
  const t = o.tone ?? constraint.tone ?? 1;
  const col = colOf(t);
  const shadeMode = o.shade ?? 'feasible';
  let svg = '';

  if (shadeMode !== 'none') {
    const sign = shadeMode === 'infeasible' ? -1 : 1;
    const box = [{ x: f.x0, y: f.y0 }, { x: f.x1, y: f.y0 }, { x: f.x1, y: f.y1 }, { x: f.x0, y: f.y1 }];
    const poly = clipPolyHalfPlane(box, sign * hp.A, sign * hp.B, sign * hp.C);
    if (poly.length >= 3) {
      const d = 'M' + poly.map((p) => { const q = f.toPx(p.x, p.y); return `${f1(q.x)} ${f1(q.y)}`; }).join('L') + 'Z';
      svg += `<path d="${d}" style="fill:${col};opacity:${o.opacity ?? (shadeMode === 'infeasible' ? 0.08 : 0.11)}"/>`;
    }
  }

  const ends = clipLinearLine(f, a, b, c);
  if (ends) {
    const label = o.label ?? constraint.label;
    svg += lineMarkup(f, ends, {
      tone: t,
      width: o.width ?? 3.5,
      dash: hp.strict ? '10 8' : o.dash,
      label,
      labelAt: o.labelAt,
      size: o.size,
      avoid: o.avoid,
      out: o.out,
    }, { P: ends[0], Q: ends[1] });
  }
  return svg;
}

/**
 * Draw the feasible polygon returned by feasibleRegionSpec (or raw vertex array) on planeFrame f,
 * with shaded interior, crisp rim, corner vertex dots, and optional coordinate tags.
 * @opts tone (3), opacity (0.24), rimWidth (4), showCorners (true), cornerTags (true), label, size
 */
export function feasibleRegionSvg(f, polySpec, o = {}) {
  const verts = Array.isArray(polySpec) ? polySpec : (polySpec?.vertices ?? []);
  if (verts.length < 3) return '';
  const t = o.tone ?? 3, col = colOf(t), ink = inkOf(t), size = o.size ?? Math.max(14, f.size - 2);
  const pts = verts.map((v) => f.toPx(v.x, v.y));
  const d = 'M' + pts.map((p) => `${f1(p.x)} ${f1(p.y)}`).join('L') + 'Z';
  let svg = `<path d="${d}" style="fill:${col};opacity:${o.opacity ?? 0.24}"/>`;
  svg += `<path d="${d}" style="fill:none;stroke:${col};stroke-width:${o.rimWidth ?? 4};stroke-linejoin:round"/>`;

  if (o.label !== false && polySpec?.centroid) {
    const cp = f.toPx(polySpec.centroid.x, polySpec.centroid.y);
    const lbl = o.label ?? (polySpec.bounded === false ? 'Unbounded' : 'Feasible');
    svg += textSvg(lbl, cp.x, cp.y + size * 0.32, { size, col: ink });
  }

  if (o.showCorners !== false) {
    const boxes = [];
    verts.forEach((v, i) => {
      const p = pts[i];
      svg += `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${o.cornerR ?? 6.5}" style="fill:${col};stroke:var(--sim-bg-surface);stroke-width:2.5"/>`;
      if (o.cornerTags !== false) {
        const tag = `(${fmtCoord(v.x)}, ${fmtCoord(v.y)})`;
        const at = placeTag(f, p, tag, { size: Math.max(14, size - 1), r: 8, avoid: boxes });
        boxes.push(at.box);
        svg += textSvg(tag, at.x, at.y, { size: Math.max(14, size - 1), col: ink });
      }
    });
  }
  return svg;
}

/**
 * Draw an LPP iso-profit / iso-cost objective sweep line c1*x + c2*y = z on planeFrame f,
 * with optional gradient increase arrow and optimal corner highlight badge.
 * @opts tone (2), width (4.5), dash ('10 7'), showDir (true), poly (feasibleRegionSpec),
 *       goal ('max' | 'min'), label, size
 */
export function objectiveSweepSvg(f, obj, o = {}) {
  const { c1 = 1, c2 = 1, z = 0 } = obj ?? {};
  const t = o.tone ?? 2, col = colOf(t), ink = inkOf(t), size = o.size ?? Math.max(14, f.size - 1);
  let svg = '';

  const ends = clipLinearLine(f, c1, c2, z);
  if (ends) {
    const p = f.toPx(ends[0].x, ends[0].y), q = f.toPx(ends[1].x, ends[1].y);
    svg += `<path d="M${f1(p.x)} ${f1(p.y)}L${f1(q.x)} ${f1(q.y)}" style="fill:none;stroke:${col};stroke-width:${o.width ?? 4.5};stroke-dasharray:${o.dash ?? '10 7'};stroke-linecap:round"/>`;

    // Normal gradient arrow pointing in direction of increasing Z
    if (o.showDir !== false && Math.hypot(c1, c2) > 1e-9) {
      const mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
      // Screen y is inverted relative to data y
      const nx = c1 * f.ux, ny = -c2 * f.uy, L = Math.hypot(nx, ny) || 1;
      const ux = nx / L, uy = ny / L, alen = 28;
      const ex = mx + ux * alen, ey = my + uy * alen;
      svg += `<line x1="${f1(mx)}" y1="${f1(my)}" x2="${f1(ex)}" y2="${f1(ey)}" style="stroke:${col};stroke-width:3;stroke-linecap:round"/>`;
      svg += headAt({ x: mx, y: my }, { x: ex, y: ey }, col, 4);
    }

    const lbl = o.label ?? `Z = ${fmtCoord(z)}`;
    if (lbl) {
      const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
      const at = placeTag(f, mid, realMinus(lbl), { size, r: 10 });
      svg += textSvg(realMinus(lbl), at.x, at.y, { size, col: ink });
    }
  }

  // Highlight optimal corner when poly is provided (or explicit o.optimal)
  let opt = o.optimal ?? null;
  if (!opt && o.poly && typeof o.poly.cornerValues === 'function') {
    const cv = o.poly.cornerValues(c1, c2);
    opt = o.goal === 'min' ? cv.min : cv.max;
  }
  if (opt) {
    const op = f.toPx(opt.x, opt.y);
    const optCol = colOf(o.optTone ?? 'good');
    const hit = Math.abs(c1 * opt.x + c2 * opt.y - z) < (o.snapEps ?? 0.35);
    svg += `<circle cx="${f1(op.x)}" cy="${f1(op.y)}" r="${hit ? 14 : 11}" style="fill:${optCol};opacity:${hit ? 0.28 : 0.14}"/>`;
    svg += `<circle cx="${f1(op.x)}" cy="${f1(op.y)}" r="7.5" style="fill:${optCol};stroke:var(--sim-bg-surface);stroke-width:2.5"/>`;
    if (hit || o.alwaysShowOpt) {
      const bTxt = `${o.goal === 'min' ? 'Min' : 'Max'} Z = ${fmtCoord(opt.z)}`;
      const at = placeTag(f, { x: op.x + 8, y: op.y - 24 }, bTxt, { size, r: 10, order: ['n', 'ne', 'e', 'nw', 'se'] });
      svg += textSvg(bTxt, at.x, at.y, { size, col: optCol });
    }
  }
  return svg;
}
