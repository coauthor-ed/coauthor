/**
 * SimGeom - geometry figures as SVG in the DOM (SimSvg stage), in the
 * vocabulary of the engine's GeometryDiagram (`diagram` JSON), so authors
 * learn one language. Adds what a static figure cannot: drag a point
 * (constrained to a circle or a segment), live angle/length readings, area
 * models. Build the figure in stage px (`place` maps figure units onto the
 * stage), so lines and labels keep their size in portrait.
 *
 *   const fig = geomFigure({ points: [{ id, x, y, label } | { id, onCircle, angleDeg }], circles: [{ id, center, radius | through }],
 *                            place: { x, y, s } });     // stage = place + s * figure units
 *   fig.pt('A') -> { x, y }    fig.circle('c1') -> { x, y, r }    fig.set('D', { x, y })
 *   geomSvg(fig, { segments, polygons, angles, rightAngles, parallelMarks, circles, points, labels,
 *                  letterSize (22), halo (bg-deep; 'paper' = bg-surface), flat (no drop shade under lines) }) -> { svg, over }
 *     segments: [{ from, to, extend: 'none'|'start'|'end'|'both', style: 'dashed', ticks: 0..3, label, tone }]
 *     polygons: [{ points: [ids], fill: 'primary'|'success'|'error'|'muted' | tone }]
 *     angles:   [{ at, from, to, label, tone, radius }]   arcs stack outward at a shared vertex
 *     rightAngles: [{ at, from, to }], parallelMarks: [{ from, to, count }]
 *     circles:  [{ id | center, radius | through, startDeg, endDeg, fill, style, tone }]
 *   const h = geomHandles(fig, ['D'], { constrain: { D: 'c1' | ['A', 'B'] }, snapDeg, min, max });
 *   h.hit(p) -> id | null   h.move(id, p)          (from SvgScene pointerDown / pointerMove)
 *   angleAt(fig, at, from, to) -> degrees (0..180)    dist(fig, a, b) -> px
 *   areaGridSvg(rect, { cols: [a, b], rows: [a, b], labels: [[...], [...]], tones }) -> { svg, over }   area model
 *   GEOM_CSS                                          overlay CSS (area-model labels)
 * On plain points { x, y } (stage px):
 *   footOf(P, A, B) -> { x, y, t }   distToLine(P, A, B)   distToSeg(P, A, B)   lineCircle(A, B, c) -> [P0, P1] | null
 *   letterSvg(x, y, text, { size, tone, halo, weight }) -> svg   a point letter, haloed, centred on (x, y)
 *   letterSpot(P, segs [[Q, R]...], { r, dirs }) -> { x, y }       the roomiest spot round P, off every segment
 *   lengthChipSvg(A, B, text, { size, tone, away, side, gap, t }) -> { svg, box }   pill beside AB's midpoint (t along), off the line
 *   arcHighlightSvg(c, aDeg, bDeg, { major, width, tone }) -> svg   thick stroke on circle c from a to b (minor default)
 *   reflexAngleSvg(O, A, B, { radius, tone, label, size, fill }) -> { svg, box }   the angle AOB the long way (> 180)
 * Ellipses, sectors, text on an arc (e = { x, y, rx, ry }; ellipse degrees are the parameter angle, clockwise on screen):
 *   ellipseAt(e, deg) -> { x, y, deg }        ellipseTangents(P, e) -> [T0, T1] | null   tangent points from an outside point
 *   ellipseArcD(e, aDeg, bDeg) -> d            the ellipse clockwise from a to b (b - a >= 360: the whole ellipse)
 *   ellipseRimSvg(e, { hidden: [a, b], tone, width, dash }) -> svg   outline; the hidden span (clockwise a -> b) dashed
 *   sectorD(c, aDeg, bDeg) -> d                a sector (pie) of circle c, clockwise from a to b
 *   arcTextSvg(c, aDeg, bDeg, text, { gap, size, tone, halo, weight }) -> svg   text bent along the arc's middle, upright
 * Degrees: 0 = east, clockwise on screen (y down), as in GeometryDiagram.
 * Point labels sit outward from the figure's centre, never on a line.
 */
import { esc } from 'simulations/base/SimUi.js';
import { chip, cushionRect, fill, stroke, shade, tone as T } from './SimSvg.js';
import { fracHtml, supHtml } from './SimText.js';

const TAU = Math.PI * 2, RAD = Math.PI / 180;
const NAMED = { primary: 'var(--sim-series-1)', success: 'var(--sim-good)', error: 'var(--sim-bad)', muted: 'var(--sim-label-muted)' };
const col = (t, d) => (t == null ? d : typeof t === 'number' ? T(t) : NAMED[t] ?? `var(--sim-${t})`);

import {
  geomFigure, angleAt, dist, geomHandles, areaModel, footOf, distToLine, distToSeg, lineCircle,
  sectorSpec, tangentFromPoint, parallelTransversalSpec, sightRaySpec,
} from './SimGeomSpec.js';
export {
  geomFigure, angleAt, dist, geomHandles, areaModel, footOf, distToLine, distToSeg, lineCircle,
  sectorSpec, tangentFromPoint, parallelTransversalSpec, sightRaySpec,
};

const norm = (x, y, d = { x: 1, y: 0 }) => { const L = Math.hypot(x, y); return L < 1e-6 ? d : { x: x / L, y: y / L }; };
const f1 = (v) => v.toFixed(1);

/** The figure as SVG + overlay chips (see the header). @opts segments, polygons, angles, rightAngles, parallelMarks, circles, points, labels */
export function geomSvg(fig, o = {}) {
  const ink = 'var(--sim-label)', ctr = fig.centre();
  const sh = (x) => (o.flat ? '' : x);
  let svg = '', over = '';
  for (const pg of o.polygons ?? []) {
    const pts = pg.points.map((id) => fig.pt(id));
    svg += `<path d="M${pts.map((p) => `${f1(p.x)} ${f1(p.y)}`).join('L')}Z" ${fill(col(pg.fill ?? pg.tone, T(1)), 'opacity:0.24')}/>`;
  }
  for (const cd of o.circles ?? []) {
    const cc = cd.id ? fig.circle(cd.id) : (() => { const c = fig.pt(cd.center); return { x: c.x, y: c.y, r: cd.radius ?? dist(fig, cd.center, cd.through) }; })();
    const c = col(cd.tone, ink), dash = cd.style === 'dashed' ? 'stroke-dasharray:9 8' : '';
    if (cd.startDeg == null) {
      if (cd.fill) svg += `<circle cx="${f1(cc.x)}" cy="${f1(cc.y)}" r="${f1(cc.r)}" ${fill(col(cd.fill, T(1)), 'opacity:0.2')}/>`;
      svg += sh(`<circle cx="${f1(cc.x)}" cy="${f1(cc.y + 2.5)}" r="${f1(cc.r)}" ${stroke(shade(c, 50), 4, 'opacity:0.45;' + dash)}/>`) + `<circle cx="${f1(cc.x)}" cy="${f1(cc.y)}" r="${f1(cc.r)}" ${stroke(c, 4, dash)}/>`;
    } else {
      const a0 = cd.startDeg * RAD, a1 = cd.endDeg * RAD, big = ((cd.endDeg - cd.startDeg + 360) % 360) > 180 ? 1 : 0;
      svg += `<path d="M${f1(cc.x + Math.cos(a0) * cc.r)} ${f1(cc.y + Math.sin(a0) * cc.r)}A${f1(cc.r)} ${f1(cc.r)} 0 ${big} 1 ${f1(cc.x + Math.cos(a1) * cc.r)} ${f1(cc.y + Math.sin(a1) * cc.r)}" ${stroke(c, 4, dash)}/>`;
    }
  }
  const stack = new Map();
  for (const an of o.angles ?? []) {
    const O = fig.pt(an.at), A = fig.pt(an.from), B = fig.pt(an.to);
    const n = stack.get(an.at) ?? 0; stack.set(an.at, n + 1);
    const r = an.radius ?? 30 + n * 16;
    const a = Math.atan2(A.y - O.y, A.x - O.x);
    let d = Math.atan2(B.y - O.y, B.x - O.x) - a;
    while (d > Math.PI) d -= TAU;
    while (d < -Math.PI) d += TAU;
    const c = col(an.tone, T(2)), sweep = d > 0 ? 1 : 0;
    const p0 = `${f1(O.x + Math.cos(a) * r)} ${f1(O.y + Math.sin(a) * r)}`, p1 = `${f1(O.x + Math.cos(a + d) * r)} ${f1(O.y + Math.sin(a + d) * r)}`;
    svg += `<path d="M${f1(O.x)} ${f1(O.y)}L${p0}A${r} ${r} 0 0 ${sweep} ${p1}Z" ${fill(c, 'opacity:0.3')}/><path d="M${p0}A${r} ${r} 0 0 ${sweep} ${p1}" ${stroke(c, 3.5)}/>`;
    if (an.label != null) over += chip(an.label, O.x + Math.cos(a + d / 2) * (r + 22), O.y + Math.sin(a + d / 2) * (r + 22), { tone: an.tone ?? 2, size: 'sm' });
  }
  for (const sg of o.segments ?? []) {
    let A = fig.pt(sg.from), B = fig.pt(sg.to);
    const u = norm(B.x - A.x, B.y - A.y), far = 2000, P0 = A, P1 = B;
    if (sg.extend === 'start' || sg.extend === 'both') A = { x: A.x - u.x * far, y: A.y - u.y * far };
    if (sg.extend === 'end' || sg.extend === 'both') B = { x: B.x + u.x * far, y: B.y + u.y * far };
    const c = col(sg.tone, ink), dash = sg.style === 'dashed' ? 'stroke-dasharray:9 8' : '';
    svg += sh(`<line x1="${f1(A.x)}" y1="${f1(A.y + 2.5)}" x2="${f1(B.x)}" y2="${f1(B.y + 2.5)}" ${stroke(shade(c, 50), 4.5, 'opacity:0.45;' + dash)}/>`) + `<line x1="${f1(A.x)}" y1="${f1(A.y)}" x2="${f1(B.x)}" y2="${f1(B.y)}" ${stroke(c, 4.5, dash)}/>`;
    const mx = (P0.x + P1.x) / 2, my = (P0.y + P1.y) / 2;
    for (let i = 0; i < (sg.ticks ?? 0); i++) {
      const off = (i - ((sg.ticks ?? 0) - 1) / 2) * 7;
      svg += `<line x1="${f1(mx + u.x * off - u.y * 9)}" y1="${f1(my + u.y * off + u.x * 9)}" x2="${f1(mx + u.x * off + u.y * 9)}" y2="${f1(my + u.y * off - u.x * 9)}" ${stroke(c, 3.5)}/>`;
    }
    if (sg.label != null) {
      let nx = -u.y, ny = u.x;
      if ((mx - ctr.x) * nx + (my - ctr.y) * ny < 0) { nx = -nx; ny = -ny; }
      over += chip(sg.label, mx + nx * 24, my + ny * 24, { tone: sg.tone ?? 'plain', size: 'sm' });
    }
  }
  for (const pm of o.parallelMarks ?? []) {
    const A = fig.pt(pm.from), B = fig.pt(pm.to), a = Math.atan2(B.y - A.y, B.x - A.x), mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
    for (let i = 0; i < (pm.count ?? 1); i++) {
      const cx = mx + Math.cos(a) * i * 9, cy = my + Math.sin(a) * i * 9;
      svg += `<path d="M${f1(cx - Math.cos(a - 0.6) * 11)} ${f1(cy - Math.sin(a - 0.6) * 11)}L${f1(cx)} ${f1(cy)}L${f1(cx - Math.cos(a + 0.6) * 11)} ${f1(cy - Math.sin(a + 0.6) * 11)}" ${stroke(ink, 3.5)}/>`;
    }
  }
  for (const ra of o.rightAngles ?? []) {
    const O = fig.pt(ra.at), u = norm(fig.pt(ra.from).x - O.x, fig.pt(ra.from).y - O.y), v = norm(fig.pt(ra.to).x - O.x, fig.pt(ra.to).y - O.y), s = ra.size ?? 16;
    svg += `<path d="M${f1(O.x + u.x * s)} ${f1(O.y + u.y * s)}L${f1(O.x + (u.x + v.x) * s)} ${f1(O.y + (u.y + v.y) * s)}L${f1(O.x + v.x * s)} ${f1(O.y + v.y * s)}" ${stroke(ink, 3)}/>`;
  }
  const ids = o.points == null || o.points === 'all' ? [...fig.pts.keys()] : o.points;
  for (const id of ids) {
    const p = fig.pt(id);
    if (p.hidden) continue;
    const c = p.handle ? T(2) : col(p.tone, ink);
    if (p.handle) svg += `<g class="sv-drag"><circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="18" class="sv-breathe" ${fill(c, 'opacity:0.25')}/>`;
    svg += `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="${p.handle ? 9 : 6.5}" ${fill(c, 'stroke:var(--sim-bg-deep);stroke-width:3')}/>` + (p.handle ? '</g>' : '');
    if (o.labels === false || p.label === '') continue;
    const from = p.onCircle ? fig.circle(p.onCircle) : ctr;
    const u = norm(p.x - from.x, p.y - from.y, { x: 0, y: -1 }), ls = o.letterSize ?? 22, off = Math.max(24, ls * 1.05);
    svg += letterSvg(p.x + u.x * off, p.y + u.y * off, p.label ?? id, { size: ls, tone: ink, halo: o.halo });
  }
  return { svg, over };
}

const MATH = ['frac', 'sup'];
const labelHtml = (lab) => {
  const one = (p) => (Array.isArray(p) && MATH.includes(p[0]) ? (p[0] === 'frac' ? fracHtml(p[1], p[2]) : supHtml(p[1], p[2])) : esc(p));
  return Array.isArray(lab) && MATH.includes(lab[0]) ? one(lab) : Array.isArray(lab) ? lab.map(one).join('') : esc(lab);
};

/** Area model: rect split by cols/rows lengths; labels[r][c] = text or ['sup', 'a', 2] etc. @opts cols, rows, labels, tones */
export function areaGridSvg(rect, o = {}) {
  const cols = o.cols ?? [1], rows = o.rows ?? [1];
  const sx = rect.w / cols.reduce((s, v) => s + v, 0), sy = rect.h / rows.reduce((s, v) => s + v, 0);
  const tones = o.tones ?? [[1, 2], [2, 3]];
  let svg = '', over = '', y = rect.y;
  rows.forEach((rh, r) => {
    let x = rect.x;
    cols.forEach((cw, k) => {
      const w = cw * sx, h = rh * sy, t = tones[r % tones.length][k % tones[0].length];
      svg += cushionRect(+(x + 3).toFixed(1), +(y + 3).toFixed(1), +(w - 6).toFixed(1), +(h - 6).toFixed(1), 10, T(t), { cls: 'sv-pop', style: `--d:${(r + k) * 0.12}s` });
      const lab = o.labels?.[r]?.[k];
      if (lab != null) over += `<span class="gm-cell sv-pop" style="left:${x + w / 2}px;top:${y + h / 2}px;font-size:${Math.min(32, Math.max(18, Math.min(w, h) * 0.26)).toFixed(0)}px;color:var(--sim-ink-on-${t}, var(--sim-bg-deep));--d:${(r + k) * 0.12 + 0.2}s">${labelHtml(lab)}</span>`;
      x += w;
    });
    y += rh * sy;
  });
  return { svg, over };
}

/** Overlay CSS (area-model labels). Add it to the scene CSS. */
export const GEOM_CSS = `
.gm-cell { position: absolute; transform: translate(-50%, -50%); font-weight: 800; font-family: var(--sim-font-display, var(--sim-font)); line-height: 1; white-space: nowrap; }
`;

const colR = (t, d) => (typeof t === 'string' && /^(var|color-mix)\(/.test(t) ? t : col(t, d));
const haloOf = (h) => (h == null ? 'var(--sim-bg-deep)' : h === 'paper' ? 'var(--sim-bg-surface)' : h);
const textW = (t, size) => [...String(t)].reduce((s, ch) => s + (/[ .,:;il1|]/.test(ch) ? 0.32 : /[MWmw]/.test(ch) ? 0.86 : /[A-Z0-9]/.test(ch) ? 0.64 : 0.55), 0) * size;

/** A point letter centred on (x, y), with a halo that keeps it readable over lines. @opts size (22), tone, halo, weight, cls */
export function letterSvg(x, y, text, o = {}) {
  const size = o.size ?? 22, hw = Math.max(6, size * 0.27);
  return `<text x="${f1(x)}" y="${f1(y + size * 0.36)}" text-anchor="middle"${o.cls ? ` class="${o.cls}"` : ''} style="fill:${colR(o.tone, 'var(--sim-label)')};font-size:${size}px;${o.weight ? `font-weight:${o.weight};` : ''}paint-order:stroke;stroke:${haloOf(o.halo)};stroke-width:${f1(hw)}px;stroke-linejoin:round;font-family:var(--sim-font-display, var(--sim-font))">${esc(text)}</text>`;
}

/** The roomiest of `dirs` spots at distance r round P, measured against segments [[Q, R], ...]. @opts r (30), dirs (8) */
export function letterSpot(P, segs, o = {}) {
  const r = o.r ?? 30, n = o.dirs ?? 8;
  let best = { x: P.x, y: P.y + r }, bs = -1;
  for (let k = 0; k < n; k++) {
    const a = (k * TAU) / n, q = { x: P.x + Math.cos(a) * r, y: P.y + Math.sin(a) * r };
    const s = segs.length ? Math.min(...segs.map(([Q, R]) => distToSeg(q, Q, R))) : r;
    if (s > bs + 0.5) { bs = s; best = q; }
  }
  return best;
}

/**
 * A length chip ("6 cm") beside segment AB's midpoint, off the line: on the side away from o.away (a point, e.g. the
 * centre) or o.side (+1 / -1). @opts size (26), tone (pill rim + text), gap (px from the line), away, side, t (0.5: where along AB)
 * Returns { svg, box } (box: { x, y, w, h } of the pill).
 */
export function lengthChipSvg(A, B, text, o = {}) {
  const size = o.size ?? 26, w = textW(text, size) + size * 0.9, h = size * 1.45;
  const u = norm(B.x - A.x, B.y - A.y), t = o.t ?? 0.5, mx = A.x + (B.x - A.x) * t, my = A.y + (B.y - A.y) * t;
  let nx = -u.y, ny = u.x;
  if (o.side != null ? o.side < 0 : (o.away && (mx - o.away.x) * nx + (my - o.away.y) * ny < 0)) { nx = -nx; ny = -ny; }
  const reach = Math.abs(nx) * w / 2 + Math.abs(ny) * h / 2 + (o.gap ?? 8);
  const cx = mx + nx * reach, cy = my + ny * reach, c = colR(o.tone, 'var(--sim-label)');
  const svg = `<rect x="${f1(cx - w / 2)}" y="${f1(cy - h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(h / 2)}" style="fill:var(--sim-bg-surface);stroke:${c};stroke-width:2.5"/>`
    + `<text x="${f1(cx)}" y="${f1(cy + size * 0.36)}" text-anchor="middle" style="fill:${o.textTone ? colR(o.textTone) : 'var(--sim-label)'};font-size:${size}px;font-family:var(--sim-font-display, var(--sim-font))">${esc(text)}</text>`;
  return { svg, box: { x: cx - w / 2, y: cy - h / 2, w, h } };
}

/** A thick stroke on circle c { x, y, r } from aDeg to bDeg (degrees, 0 = east, clockwise on screen): the minor arc unless o.major. @opts width (9), tone, major */
export function arcHighlightSvg(c, aDeg, bDeg, o = {}) {
  let d = (((bDeg - aDeg) % 360) + 360) % 360;   // clockwise sweep a -> b
  let a0 = aDeg;
  if ((d > 180) !== !!o.major) { a0 = bDeg; d = 360 - d; }
  const p = (deg) => `${f1(c.x + Math.cos(deg * RAD) * c.r)} ${f1(c.y + Math.sin(deg * RAD) * c.r)}`;
  return `<path d="M${p(a0)}A${f1(c.r)} ${f1(c.r)} 0 ${d > 180 ? 1 : 0} 1 ${p(a0 + d)}" ${stroke(colR(o.tone, T(4)), o.width ?? 9)}/>`;
}

/** The angle AOB measured the long way round (the reflex angle, > 180), with a label chip on its bisector. @opts radius (40), tone, label, size (26), fill (true) */
export function reflexAngleSvg(O, A, B, o = {}) {
  const r = o.radius ?? 40, a = Math.atan2(A.y - O.y, A.x - O.x);
  let d = Math.atan2(B.y - O.y, B.x - O.x) - a;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  const big = d > 0 ? d - TAU : d + TAU, sweep = big > 0 ? 1 : 0, c = colR(o.tone, T(2));
  const p0 = `${f1(O.x + Math.cos(a) * r)} ${f1(O.y + Math.sin(a) * r)}`, p1 = `${f1(O.x + Math.cos(a + big) * r)} ${f1(O.y + Math.sin(a + big) * r)}`;
  let svg = (o.fill === false ? '' : `<path d="M${f1(O.x)} ${f1(O.y)}L${p0}A${r} ${r} 0 1 ${sweep} ${p1}Z" ${fill(c, 'opacity:0.18')}/>`)
    + `<path d="M${p0}A${r} ${r} 0 1 ${sweep} ${p1}" ${stroke(c, 3.5)}/>`;
  let box = null;
  if (o.label != null) {
    const size = o.size ?? 26, w = textW(o.label, size) + size * 0.9, h = size * 1.45, m = a + big / 2, rr = r + Math.max(w, h) / 2 + 6;
    const cx = O.x + Math.cos(m) * rr, cy = O.y + Math.sin(m) * rr;
    svg += `<rect x="${f1(cx - w / 2)}" y="${f1(cy - h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(h / 2)}" style="fill:var(--sim-bg-surface);stroke:${c};stroke-width:2.5"/>`
      + `<text x="${f1(cx)}" y="${f1(cy + size * 0.36)}" text-anchor="middle" style="fill:var(--sim-label);font-size:${size}px;font-family:var(--sim-font-display, var(--sim-font))">${esc(o.label)}</text>`;
    box = { x: cx - w / 2, y: cy - h / 2, w, h };
  }
  return { svg, box };
}

// -- Ellipses, sectors, text on an arc ------------------------------------------------------------------------

const wrap360 = (d) => ((d % 360) + 360) % 360;

/** The point at parameter angle deg on ellipse e { x, y, rx, ry } (0 = east, clockwise on screen). */
export function ellipseAt(e, deg) {
  return { x: e.x + Math.cos(deg * RAD) * e.rx, y: e.y + Math.sin(deg * RAD) * e.ry, deg };
}

/** The two tangent points on ellipse e seen from an outside point P, each { x, y, deg } (null when P is inside). */
export function ellipseTangents(P, e) {
  const u = (P.x - e.x) / e.rx, v = (P.y - e.y) / e.ry, d2 = u * u + v * v;
  if (d2 <= 1 + 1e-9) return null;
  const k = Math.sqrt(d2 - 1) / d2;
  return [-1, 1].map((sgn) => {
    const cx = u / d2 + sgn * k * -v, cy = v / d2 + sgn * k * u;
    return ellipseAt(e, wrap360(Math.atan2(cy, cx) / RAD));
  });
}

/** Path d of ellipse e clockwise on screen from parameter angle aDeg to bDeg (a span of 360 or more: the whole ellipse). */
export function ellipseArcD(e, aDeg, bDeg) {
  const span = bDeg - aDeg >= 360 ? 360 : wrap360(bDeg - aDeg);
  const p = (deg) => { const q = ellipseAt(e, deg); return `${f1(q.x)} ${f1(q.y)}`; };
  if (span >= 360 || (span < 1e-6 && bDeg !== aDeg)) {
    return `M${p(aDeg)}A${f1(e.rx)} ${f1(e.ry)} 0 1 1 ${p(aDeg + 180)}A${f1(e.rx)} ${f1(e.ry)} 0 1 1 ${p(aDeg)}`;
  }
  return `M${p(aDeg)}A${f1(e.rx)} ${f1(e.ry)} 0 ${span > 180 ? 1 : 0} 1 ${p(aDeg + span)}`;
}

/** Ellipse outline, the hidden span (clockwise from hidden[0] to hidden[1]) dashed, the rest solid. @opts hidden, tone, width (3), dash ('9 8') */
export function ellipseRimSvg(e, o = {}) {
  const c = colR(o.tone, 'var(--sim-label)'), w = o.width ?? 3, line = (d, dash) => `<path d="${d}" style="fill:none;stroke:${c};stroke-width:${w};stroke-linecap:round;${dash ? `stroke-dasharray:${dash};` : ''}"/>`;
  if (!o.hidden) return line(ellipseArcD(e, 0, 360));
  const [a, b] = o.hidden;
  return line(ellipseArcD(e, b, a), '') + line(ellipseArcD(e, a, b), o.dash ?? '9 8');
}

/** Path d of a sector (pie) of circle c { x, y, r }, clockwise on screen from aDeg to bDeg (closed at the centre). */
export function sectorD(c, aDeg, bDeg) {
  const span = bDeg - aDeg >= 360 ? 359.99 : wrap360(bDeg - aDeg);
  const p = (deg) => `${f1(c.x + Math.cos(deg * RAD) * c.r)} ${f1(c.y + Math.sin(deg * RAD) * c.r)}`;
  return `M${f1(c.x)} ${f1(c.y)}L${p(aDeg)}A${f1(c.r)} ${f1(c.r)} 0 ${span > 180 ? 1 : 0} 1 ${p(aDeg + span)}Z`;
}

/**
 * Text bent along the arc of circle c from aDeg to bDeg (clockwise), centred on its middle, each glyph upright to
 * the arc and the line reading left to right (on a bottom arc it runs anticlockwise). @opts gap (px out from the arc,
 * default size * 0.8; negative = inside), size (26), tone, halo ('paper' default), weight
 */
export function arcTextSvg(c, aDeg, bDeg, text, o = {}) {
  const size = o.size ?? 26, R = c.r + (o.gap ?? size * 0.8), span = wrap360(bDeg - aDeg) || 360, mid = aDeg + span / 2;
  const bottom = Math.sin(mid * RAD) > 0, chars = [...String(text)], widths = chars.map((ch) => textW(ch, size) + size * 0.04);
  const total = widths.reduce((s, w) => s + w, 0), dir = bottom ? -1 : 1;
  let at = mid - dir * (total / 2 / R) / RAD, out = '';
  const halo = haloOf(o.halo ?? 'paper'), fillC = colR(o.tone, 'var(--sim-label)'), hw = Math.max(5, size * 0.24);
  chars.forEach((ch, i) => {
    const a = at + dir * (widths[i] / 2 / R) / RAD, x = c.x + Math.cos(a * RAD) * R, y = c.y + Math.sin(a * RAD) * R, rot = bottom ? a - 90 : a + 90;
    out += `<text x="${f1(x)}" y="${f1(y)}" dy="${f1(size * 0.36)}" text-anchor="middle" transform="rotate(${f1(rot)} ${f1(x)} ${f1(y)})" style="fill:${fillC};font-size:${size}px;${o.weight ? `font-weight:${o.weight};` : ''}paint-order:stroke;stroke:${halo};stroke-width:${f1(hw)}px;stroke-linejoin:round;font-family:var(--sim-font-display, var(--sim-font))">${esc(ch)}</text>`;
    at += dir * (widths[i] / R) / RAD;
  });
  return out;
}

// -- Secondary geometry renderers (sectors, segments, tangents, transversals, sight rays) ---------

function rightAngleMarkSvg(O, A, B, o = {}) {
  const u = norm(A.x - O.x, A.y - O.y), v = norm(B.x - O.x, B.y - O.y), s = o.size ?? 14;
  const c = colR(o.tone, 'var(--sim-label)');
  return `<path d="M${f1(O.x + u.x * s)} ${f1(O.y + u.y * s)}L${f1(O.x + (u.x + v.x) * s)} ${f1(O.y + (u.y + v.y) * s)}L${f1(O.x + v.x * s)} ${f1(O.y + v.y * s)}" ${stroke(c, o.width ?? 2.8)}/>`;
}

/**
 * Draw a circular sector (shaded pie, highlighted arc, boundary radii, central angle).
 * Accepts either sectorSvg(spec, o) or sectorSvg(circle, a0Deg, a1Deg, o).
 * @opts tone (1), arcTone, fillOpacity (0.24), showCircle (true), showAngle (true), angleLabel, arcLabel, radiusLabel
 */
export function sectorSvg(specOrCircle, a0OrOpts, a1Deg, oIn) {
  const isSpec = specOrCircle && specOrCircle.circle && specOrCircle.spanDeg != null;
  const spec = isSpec ? specOrCircle : sectorSpec(specOrCircle, a0OrOpts, a1Deg);
  const o = (isSpec ? a0OrOpts : oIn) ?? {};
  const { circle: c, a0Deg, spanDeg, p0, p1, midDeg } = spec;
  const colS = colR(o.tone ?? 1, T(1)), colArc = colR(o.arcTone ?? o.tone ?? 1, colS);
  let svg = '', over = '';
  if (o.showCircle !== false) {
    svg += `<circle cx="${f1(c.x)}" cy="${f1(c.y)}" r="${f1(c.r)}" ${stroke('var(--sim-stroke)', 2.5, 'opacity:0.75')}/>`;
  }
  const d = sectorD(c, a0Deg, a0Deg + spanDeg);
  svg += `<path d="${d}" ${fill(colS, `opacity:${o.fillOpacity ?? 0.24}`)}/>`;
  svg += `<line x1="${f1(c.x)}" y1="${f1(c.y)}" x2="${f1(p0.x)}" y2="${f1(p0.y)}" ${stroke(colS, 3)}/>`
    + `<line x1="${f1(c.x)}" y1="${f1(c.y)}" x2="${f1(p1.x)}" y2="${f1(p1.y)}" ${stroke(colS, 3)}/>`;
  svg += `<path d="M${f1(p0.x)} ${f1(p0.y)}A${f1(c.r)} ${f1(c.r)} 0 ${spanDeg > 180 ? 1 : 0} 1 ${f1(p1.x)} ${f1(p1.y)}" ${stroke(colArc, o.arcWidth ?? 5.5)}/>`;
  if (o.showAngle !== false && spanDeg > 0 && spanDeg < 360) {
    const ar = Math.min(34, c.r * 0.34);
    const q0 = `${f1(c.x + Math.cos(a0Deg * RAD) * ar)} ${f1(c.y + Math.sin(a0Deg * RAD) * ar)}`;
    const q1 = `${f1(c.x + Math.cos((a0Deg + spanDeg) * RAD) * ar)} ${f1(c.y + Math.sin((a0Deg + spanDeg) * RAD) * ar)}`;
    svg += `<path d="M${q0}A${f1(ar)} ${f1(ar)} 0 ${spanDeg > 180 ? 1 : 0} 1 ${q1}" ${stroke(colS, 2.5)}/>`;
    const angTxt = o.angleLabel ?? `${Math.round(spanDeg)}\u00b0`;
    if (angTxt !== '') {
      const lr = ar + 18;
      svg += letterSvg(c.x + Math.cos(midDeg * RAD) * lr, c.y + Math.sin(midDeg * RAD) * lr, angTxt, { size: o.size ?? 16, tone: colS });
    }
  }
  if (o.arcLabel) {
    svg += arcTextSvg(c, a0Deg, a0Deg + spanDeg, o.arcLabel, { size: o.size ?? 16, tone: colArc, gap: 18 });
  }
  if (o.radiusLabel) {
    const chipR = lengthChipSvg(c, p0, o.radiusLabel, { size: 15, tone: colS, away: p1, gap: 6 });
    svg += chipR.svg;
  }
  svg += `<circle cx="${f1(c.x)}" cy="${f1(c.y)}" r="5" ${fill('var(--sim-label)')}/>`;
  svg += `<circle cx="${f1(p0.x)}" cy="${f1(p0.y)}" r="5" ${fill(colArc, 'stroke:var(--sim-bg-surface);stroke-width:2')}/>`;
  svg += `<circle cx="${f1(p1.x)}" cy="${f1(p1.y)}" r="5" ${fill(colArc, 'stroke:var(--sim-bg-surface);stroke-width:2')}/>`;
  return { svg, over, spec };
}

/**
 * Draw a circular segment (chord + arc bounded area).
 * Accepts either segmentSvg(spec, o) or segmentSvg(circle, a0Deg, a1Deg, o).
 * @opts tone (2), fillOpacity (0.32), showCircle (true), showRadii (false), chordLabel, label
 */
export function segmentSvg(specOrCircle, a0OrOpts, a1Deg, oIn) {
  const isSpec = specOrCircle && specOrCircle.circle && specOrCircle.spanDeg != null;
  const spec = isSpec ? specOrCircle : sectorSpec(specOrCircle, a0OrOpts, a1Deg);
  const o = (isSpec ? a0OrOpts : oIn) ?? {};
  const { circle: c, spanDeg, p0, p1, midArc } = spec;
  const colS = colR(o.tone ?? 2, T(2));
  let svg = '', over = '';
  if (o.showCircle !== false) {
    svg += `<circle cx="${f1(c.x)}" cy="${f1(c.y)}" r="${f1(c.r)}" ${stroke('var(--sim-stroke)', 2.5, 'opacity:0.75')}/>`;
  }
  if (o.showRadii) {
    svg += `<line x1="${f1(c.x)}" y1="${f1(c.y)}" x2="${f1(p0.x)}" y2="${f1(p0.y)}" ${stroke('var(--sim-label-muted)', 2, 'stroke-dasharray:6 5')}/>`
      + `<line x1="${f1(c.x)}" y1="${f1(c.y)}" x2="${f1(p1.x)}" y2="${f1(p1.y)}" ${stroke('var(--sim-label-muted)', 2, 'stroke-dasharray:6 5')}/>`;
  }
  const segD = `M${f1(p0.x)} ${f1(p0.y)}A${f1(c.r)} ${f1(c.r)} 0 ${spanDeg > 180 ? 1 : 0} 1 ${f1(p1.x)} ${f1(p1.y)}Z`;
  svg += `<path d="${segD}" ${fill(colS, `opacity:${o.fillOpacity ?? 0.32}`)}/>`;
  svg += `<path d="M${f1(p0.x)} ${f1(p0.y)}A${f1(c.r)} ${f1(c.r)} 0 ${spanDeg > 180 ? 1 : 0} 1 ${f1(p1.x)} ${f1(p1.y)}" ${stroke(colS, 4.5)}/>`;
  svg += `<line x1="${f1(p0.x)}" y1="${f1(p0.y)}" x2="${f1(p1.x)}" y2="${f1(p1.y)}" ${stroke(colS, 3.5)}/>`;
  if (o.chordLabel) {
    svg += lengthChipSvg(p0, p1, o.chordLabel, { size: 15, tone: colS, away: midArc, gap: 6 }).svg;
  }
  if (o.label) {
    const mx = ((p0.x + p1.x) / 2 + midArc.x) / 2, my = ((p0.y + p1.y) / 2 + midArc.y) / 2;
    over += chip(o.label, mx, my, { tone: o.tone ?? 2, size: 'sm' });
  }
  svg += `<circle cx="${f1(p0.x)}" cy="${f1(p0.y)}" r="5" ${fill(colS, 'stroke:var(--sim-bg-surface);stroke-width:2')}/>`;
  svg += `<circle cx="${f1(p1.x)}" cy="${f1(p1.y)}" r="5" ${fill(colS, 'stroke:var(--sim-bg-surface);stroke-width:2')}/>`;
  return { svg, over, spec };
}

/**
 * Draw the two tangents from exterior point P to circle c, with 90-degree right-angle marks at touch points T1, T2.
 * Accepts either tangentFromPointSvg(spec, o) or tangentFromPointSvg(circle, P, o).
 * @opts tone (1), radiusTone (5), showCenterLine (true), showRightAngles (true), labels ({ O, P, T1, T2 }), lengthLabel
 */
export function tangentFromPointSvg(specOrCircle, POrOpts, oIn) {
  const isSpec = specOrCircle && specOrCircle.circle && specOrCircle.T1 && specOrCircle.T2;
  const spec = isSpec ? specOrCircle : tangentFromPoint(specOrCircle, POrOpts);
  const o = (isSpec ? POrOpts : oIn) ?? {};
  if (!spec) return { svg: '', over: '', spec: null };
  const { circle: c, P, T1, T2 } = spec;
  const colT = colR(o.tone ?? 1, T(1)), colR2 = colR(o.radiusTone ?? 5, T(5)), ink = 'var(--sim-label)';
  const labs = o.labels === false ? null : { O: 'O', P: 'P', T1: 'A', T2: 'B', ...(o.labels ?? {}) };
  let svg = '', over = '';
  if (o.showCircle !== false) {
    svg += `<circle cx="${f1(c.x)}" cy="${f1(c.y)}" r="${f1(c.r)}" ${fill(colT, 'opacity:0.08')}/>`;
    svg += `<circle cx="${f1(c.x)}" cy="${f1(c.y)}" r="${f1(c.r)}" ${stroke(ink, 3.5)}/>`;
  }
  if (o.showCenterLine !== false) {
    svg += `<line x1="${f1(c.x)}" y1="${f1(c.y)}" x2="${f1(P.x)}" y2="${f1(P.y)}" ${stroke('var(--sim-label-muted)', 2.2, 'stroke-dasharray:7 6')}/>`;
  }
  // Radii O-T1 and O-T2
  svg += `<line x1="${f1(c.x)}" y1="${f1(c.y)}" x2="${f1(T1.x)}" y2="${f1(T1.y)}" ${stroke(colR2, 3, 'stroke-dasharray:6 5')}/>`;
  svg += `<line x1="${f1(c.x)}" y1="${f1(c.y)}" x2="${f1(T2.x)}" y2="${f1(T2.y)}" ${stroke(colR2, 3, 'stroke-dasharray:6 5')}/>`;
  // 90-degree right-angle marks at touch points T1 and T2
  if (o.showRightAngles !== false) {
    const rSz = Math.min(15, c.r * 0.22);
    svg += rightAngleMarkSvg(T1, c, P, { size: rSz, tone: colR2 });
    svg += rightAngleMarkSvg(T2, c, P, { size: rSz, tone: colR2 });
  }
  // Tangent segments P-T1 and P-T2 (equal lengths, single tick each)
  svg += `<line x1="${f1(P.x)}" y1="${f1(P.y)}" x2="${f1(T1.x)}" y2="${f1(T1.y)}" ${stroke(colT, 4)}/>`;
  svg += `<line x1="${f1(P.x)}" y1="${f1(P.y)}" x2="${f1(T2.x)}" y2="${f1(T2.y)}" ${stroke(colT, 4)}/>`;
  if (o.ticks !== false) {
    for (const Tp of [T1, T2]) {
      const mx = (P.x + Tp.x) / 2, my = (P.y + Tp.y) / 2, u = norm(Tp.x - P.x, Tp.y - P.y);
      svg += `<line x1="${f1(mx - u.y * 8)}" y1="${f1(my + u.x * 8)}" x2="${f1(mx + u.y * 8)}" y2="${f1(my - u.x * 8)}" ${stroke(colT, 3)}/>`;
    }
  }
  if (o.lengthLabel) {
    svg += lengthChipSvg(P, T1, o.lengthLabel, { size: 15, tone: colT, away: c, gap: 6 }).svg;
  }
  // Points & letters
  svg += `<circle cx="${f1(c.x)}" cy="${f1(c.y)}" r="5.5" ${fill(ink, 'stroke:var(--sim-bg-surface);stroke-width:2')}/>`;
  svg += `<circle cx="${f1(T1.x)}" cy="${f1(T1.y)}" r="6" ${fill(colT, 'stroke:var(--sim-bg-surface);stroke-width:2')}/>`;
  svg += `<circle cx="${f1(T2.x)}" cy="${f1(T2.y)}" r="6" ${fill(colT, 'stroke:var(--sim-bg-surface);stroke-width:2')}/>`;
  svg += `<circle cx="${f1(P.x)}" cy="${f1(P.y)}" r="7" ${fill(T(2), 'stroke:var(--sim-bg-surface);stroke-width:2.5')}/>`;
  if (labs) {
    const uO = norm(c.x - P.x, c.y - P.y);
    const u1 = norm(T1.x - c.x, T1.y - c.y);
    const u2 = norm(T2.x - c.x, T2.y - c.y);
    const sz = o.letterSize ?? 18;
    svg += letterSvg(c.x + uO.x * 20, c.y + uO.y * 20, labs.O, { size: sz, tone: ink });
    svg += letterSvg(P.x - uO.x * 22, P.y - uO.y * 22, labs.P, { size: sz, tone: T(2) });
    svg += letterSvg(T1.x + u1.x * 20, T1.y + u1.y * 20, labs.T1, { size: sz, tone: colT });
    svg += letterSvg(T2.x + u2.x * 20, T2.y + u2.y * 20, labs.T2, { size: sz, tone: colT });
  }
  return { svg, over, spec };
}

/**
 * Draw two parallel lines cut by a transversal with highlighted angle pairs.
 * @opts highlight ('alternateInterior' | 'corresponding' | 'coInterior' | 'alternateExterior' | 'verticallyOpposite' | [idA, idB]),
 *       pairIndex (0), tone (1), secondTone (2), showValues (true), lineLabels (['l', 'm', 't'])
 */
export function parallelTransversalSvg(spec, o = {}) {
  const ink = 'var(--sim-label)';
  const { line1, line2, transversal, I1, I2, angles, pairs } = spec;
  let pair = null;
  if (Array.isArray(o.highlight)) pair = o.highlight;
  else {
    const list = pairs[o.highlight ?? 'alternateInterior'] ?? pairs.alternateInterior;
    pair = list[(o.pairIndex ?? 0) % list.length];
  }
  const isCoInt = (o.highlight === 'coInterior');
  const t1 = colR(o.tone ?? 1, T(1)), t2 = colR(o.secondTone ?? (isCoInt ? 2 : (o.tone ?? 1)), T(2));
  let svg = '', over = '';

  // Draw highlighted angle wedges
  if (pair) {
    pair.forEach((aid, idx) => {
      const a = angles.find((q) => q.id === aid);
      if (!a) return;
      const r = o.arcRadius ?? 30, colA = idx === 0 ? t1 : t2;
      const span = wrap360(a.endDeg - a.startDeg);
      const p0 = `${f1(a.at.x + Math.cos(a.startDeg * RAD) * r)} ${f1(a.at.y + Math.sin(a.startDeg * RAD) * r)}`;
      const p1 = `${f1(a.at.x + Math.cos((a.startDeg + span) * RAD) * r)} ${f1(a.at.y + Math.sin((a.startDeg + span) * RAD) * r)}`;
      svg += `<path d="M${f1(a.at.x)} ${f1(a.at.y)}L${p0}A${f1(r)} ${f1(r)} 0 ${span > 180 ? 1 : 0} 1 ${p1}Z" ${fill(colA, 'opacity:0.28')}/>`;
      svg += `<path d="M${p0}A${f1(r)} ${f1(r)} 0 ${span > 180 ? 1 : 0} 1 ${p1}" ${stroke(colA, 3.2)}/>`;
      if (o.showValues !== false) {
        const mid = (a.startDeg + span / 2) * RAD, lr = r + 18;
        svg += letterSvg(a.at.x + Math.cos(mid) * lr, a.at.y + Math.sin(mid) * lr, `${Math.round(a.deg)}\u00b0`, { size: o.size ?? 16, tone: colA });
      }
    });
  }

  // Parallel lines + parallel chevrons
  for (const [A, B] of [line1, line2]) {
    svg += `<line x1="${f1(A.x)}" y1="${f1(A.y)}" x2="${f1(B.x)}" y2="${f1(B.y)}" ${stroke(ink, 3.5)}/>`;
    const cx = A.x + (B.x - A.x) * 0.16, cy = A.y;
    svg += `<path d="M${f1(cx - 8)} ${f1(cy - 6)}L${f1(cx + 2)} ${f1(cy)}L${f1(cx - 8)} ${f1(cy + 6)}" ${stroke(ink, 2.8)}/>`;
  }
  // Transversal line
  svg += `<line x1="${f1(transversal[0].x)}" y1="${f1(transversal[0].y)}" x2="${f1(transversal[1].x)}" y2="${f1(transversal[1].y)}" ${stroke(T(5), 3.5)}/>`;
  // Intersection points
  svg += `<circle cx="${f1(I1.x)}" cy="${f1(I1.y)}" r="5" ${fill(ink)}/>`;
  svg += `<circle cx="${f1(I2.x)}" cy="${f1(I2.y)}" r="5" ${fill(ink)}/>`;
  // Line labels
  const ll = o.lineLabels === false ? null : (o.lineLabels ?? ['l', 'm', 't']);
  if (ll) {
    svg += letterSvg(line1[1].x + 14, line1[1].y, ll[0], { size: 17, tone: 'var(--sim-label-muted)' });
    svg += letterSvg(line2[1].x + 14, line2[1].y, ll[1], { size: 17, tone: 'var(--sim-label-muted)' });
    svg += letterSvg(transversal[1].x + 14, transversal[1].y - 4, ll[2], { size: 17, tone: T(5) });
  }
  return { svg, over, spec };
}

/**
 * Draw a Heights & Distances line-of-sight diagram (angle of elevation or depression).
 * @opts tone (1), horizTone ('label-muted'), angleTone (2), showRightAngle (true),
 *       angleLabel, horizLabel, vertLabel, sightLabel, eyeLabel, targetLabel
 */
export function sightRaySvg(spec, o = {}) {
  const { eye, target, horizPoint, kind, angleDeg } = spec;
  const colRay = colR(o.tone ?? 1, T(1));
  const colAng = colR(o.angleTone ?? 2, T(2));
  const colH = colR(o.horizTone ?? 'label-muted', 'var(--sim-label-muted)');
  let svg = '', over = '';

  // Dashed horizontal line of sight & vertical height leg
  svg += `<line x1="${f1(eye.x)}" y1="${f1(eye.y)}" x2="${f1(horizPoint.x)}" y2="${f1(horizPoint.y)}" ${stroke(colH, 2.8, 'stroke-dasharray:8 6')}/>`;
  svg += `<line x1="${f1(horizPoint.x)}" y1="${f1(horizPoint.y)}" x2="${f1(target.x)}" y2="${f1(target.y)}" ${stroke(T(3), 3.2, 'stroke-dasharray:6 5')}/>`;
  if (o.showRightAngle !== false && spec.horizDist > 18 && spec.vertDist > 18) {
    svg += rightAngleMarkSvg(horizPoint, eye, target, { size: 13, tone: colH });
  }
  // Solid line of sight from eye to target with arrowhead
  svg += `<line x1="${f1(eye.x)}" y1="${f1(eye.y)}" x2="${f1(target.x)}" y2="${f1(target.y)}" ${stroke(colRay, 4)}/>`;
  const u = norm(target.x - eye.x, target.y - eye.y);
  const tipX = target.x - u.x * 6, tipY = target.y - u.y * 6;
  svg += `<path d="M${f1(tipX)} ${f1(tipY)}L${f1(tipX - u.x * 13 - u.y * 7)} ${f1(tipY - u.y * 13 + u.x * 7)}L${f1(tipX - u.x * 13 + u.y * 7)} ${f1(tipY - u.y * 13 - u.x * 7)}Z" ${fill(colRay)}/>`;

  // Elevation / depression angle arc at eye
  const aH = Math.atan2(horizPoint.y - eye.y, horizPoint.x - eye.x);
  let dA = Math.atan2(target.y - eye.y, target.x - eye.x) - aH;
  while (dA > Math.PI) dA -= TAU;
  while (dA < -Math.PI) dA += TAU;
  const ar = Math.min(44, spec.sightDist * 0.32);
  if (ar > 10 && Math.abs(dA) > 0.02) {
    const p0 = `${f1(eye.x + Math.cos(aH) * ar)} ${f1(eye.y + Math.sin(aH) * ar)}`;
    const p1 = `${f1(eye.x + Math.cos(aH + dA) * ar)} ${f1(eye.y + Math.sin(aH + dA) * ar)}`;
    const sw = dA > 0 ? 1 : 0;
    svg += `<path d="M${f1(eye.x)} ${f1(eye.y)}L${p0}A${f1(ar)} ${f1(ar)} 0 0 ${sw} ${p1}Z" ${fill(colAng, 'opacity:0.25')}/>`;
    svg += `<path d="M${p0}A${f1(ar)} ${f1(ar)} 0 0 ${sw} ${p1}" ${stroke(colAng, 3)}/>`;
    const angTxt = o.angleLabel ?? `${Math.round(angleDeg)}\u00b0`;
    if (angTxt !== '') {
      const m = aH + dA / 2, lr = ar + 22;
      svg += letterSvg(eye.x + Math.cos(m) * lr, eye.y + Math.sin(m) * lr, angTxt, { size: 16, tone: colAng });
    }
  }

  // Labels on legs
  if (o.horizLabel) svg += lengthChipSvg(eye, horizPoint, o.horizLabel, { size: 15, tone: colH, away: target, gap: 6 }).svg;
  if (o.vertLabel) svg += lengthChipSvg(horizPoint, target, o.vertLabel, { size: 15, tone: T(3), away: eye, gap: 6 }).svg;
  if (o.sightLabel) svg += lengthChipSvg(eye, target, o.sightLabel, { size: 15, tone: colRay, away: horizPoint, gap: 6 }).svg;

  // Eye & Target dots
  svg += `<circle cx="${f1(eye.x)}" cy="${f1(eye.y)}" r="6.5" ${fill(colAng, 'stroke:var(--sim-bg-surface);stroke-width:2.5')}/>`;
  svg += `<circle cx="${f1(target.x)}" cy="${f1(target.y)}" r="6.5" ${fill(colRay, 'stroke:var(--sim-bg-surface);stroke-width:2.5')}/>`;
  if (o.eyeLabel) svg += letterSvg(eye.x - spec.dir * 20, eye.y, o.eyeLabel, { size: 16, tone: colAng });
  if (o.targetLabel) svg += letterSvg(target.x + spec.dir * 20, target.y, o.targetLabel, { size: 16, tone: colRay });
  if (o.showKindChip) {
    over += chip(kind === 'elevation' ? 'Angle of elevation' : 'Angle of depression', (eye.x + target.x) / 2, Math.min(eye.y, target.y) - 20, { tone: o.angleTone ?? 2, size: 'sm' });
  }
  return { svg, over, spec };
}
