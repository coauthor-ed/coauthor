/**
 * SimCircleSvg - promoted paper-circle geometry helpers (SVG for an SvgScene).
 * Promoted from CircleCast.js: plain flat maths paper, compass circle, centre O, pencil-grey
 * construction, folds as dashed creases, chords, perpendiculars, half-chord triangles, arcs,
 * inscribed/central angles, reflex angles, and rim drag handles.
 * Also re-exports sector/segment/tangent helpers from ./SimGeom.js so every circle helper
 * lives under one roof.
 * Every number a part prints is measured on the drawn points. Tokens only. ASCII only.
 */
import { esc } from 'simulations/base/SimUi.js';
import {
  geomFigure, geomHandles, footOf, distToLine, distToSeg, lineCircle,
  letterSvg, letterSpot, lengthChipSvg, arcHighlightSvg, reflexAngleSvg,
  sectorSpec, sectorSvg, segmentSvg, tangentFromPoint, tangentFromPointSvg,
} from './SimGeom.js';

export {
  footOf, distToLine, distToSeg, lineCircle,
  sectorSpec, sectorSvg, segmentSvg, tangentFromPoint, tangentFromPointSvg,
};

/** Series numbers by role. */
export const TONE = { chord: 1, chord2: 2, perp: 3, radius: 5, arc: 4, angle: 8, angle2: 6, accent: 'accent' };
/** Frame sizes (side panel 680 x 420 at scale >= 0.84; phone 380 wide, > 475 tall). STAGE: the svg stage height. */
export const CAST_SIZE = { WIDTH: 680, HEIGHT: 420, STAGE: 396, PORTRAIT_WIDTH: 380, PORTRAIT_HEIGHT: 520, PORTRAIT_STAGE: 496 };
/** Design text px (>= 14 px rendered at scale 0.55). */
export const TEXT = { letter: 28, chip: 26, small: 22 };
export const DIM = 0.3;
/** A right-angle mark is drawn only when the measured angle is within this of 90 degrees. */
export const RIGHT_TOL = 0.5;

const RAD = Math.PI / 180;
/** Extra pill width (px) on every chip width estimate: the char-count estimate runs about 5 px short of the real font. */
const CHIP_PAD = 6;
const INK = 'var(--sim-label)';
const PENCIL = 'var(--sim-label-muted)';
const f1 = (v) => v.toFixed(1);
const col = (t, d = INK) => (t == null ? d : typeof t === 'number' ? `var(--sim-series-${t})` : /^(var|color-mix)\(/.test(t) ? t : `var(--sim-${t})`);
const one = (v) => { const s = (Math.round(v * 10) / 10).toFixed(1); return s.endsWith('.0') ? s.slice(0, -2) : s; };

/** "6 cm", "6.4 cm" (one decimal, a whole number without ".0"). */
export const cmText = (v) => `${one(v)} cm`;
/** "90 deg" with a degree sign, "72.5" likewise. */
export const degText = (v) => `${one(v)}\u00b0`;

export const CIRCLE_CAST_CSS = `
[data-sim-paper] .sl-backdrop.svs { background-color: var(--sim-bg-surface); background-image: none; }
[data-sim-paper] .sl-backdrop.svs::before, [data-sim-paper] .sl-backdrop.svs::after { display: none; }
svg .cc-pop { transform-box: fill-box; transform-origin: center; animation: cc-pop 0.45s var(--look-spring-soft, ease-out) both; animation-delay: var(--d, 0s); }
@keyframes cc-pop { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: none; } }
svg .cc-draw { stroke-dasharray: 1; stroke-dashoffset: 1; animation: cc-draw var(--dur, 0.6s) ease-in-out forwards; animation-delay: var(--d, 0s); }
@keyframes cc-draw { to { stroke-dashoffset: 0; } }
svg .cc-fade { animation: cc-fade 0.5s ease both; animation-delay: var(--d, 0s); }
@keyframes cc-fade { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { svg .cc-pop, svg .cc-fade { animation: none; } svg .cc-draw { animation: none; stroke-dashoffset: 0; } }
`;

/** Wrap markup in a data-narr group. o.dim, o.cls + o.delay (arrival class on an inner group, so a dim holds). */
export function narr(id, svg, o = {}) {
  const inner = o.cls ? `<g class="${o.cls}"${o.delay != null ? ` style="--d:${o.delay}s"` : ''}>${svg}</g>` : svg;
  const at = [];
  if (id) at.push(`data-narr="${esc(id)}"`);
  if (o.dim) at.push(`style="opacity:${DIM}"`);
  return at.length ? `<g ${at.join(' ')}>${inner}</g>` : `<g>${inner}</g>`;
}

/** Light some parts, dim the rest. parts: [{ id, svg }]; lit: [ids] | id | null (null: all lit). */
export function lit(parts, ids) {
  const on = ids == null ? null : [].concat(ids);
  return parts.map((p) => narr(p.id, p.svg, { dim: on != null && !on.includes(p.id), cls: p.cls, delay: p.delay })).join('');
}

/** Plain paper under the whole stage (no grid). */
export function paper(st) {
  return `<rect x="0" y="0" width="${st.W}" height="${st.H}" style="fill:var(--sim-bg-surface)"/>`;
}

// -- The circle --------------------------------------------------------------------------------------------

/**
 * The circle sized to fill a box. @opts box { x, y, w, h } (default the stage: st.W x st.H), rCm (5), pxPerCm (fixed
 * scale; else frac of the short side, default 0.42, capped by pad), pad (44: room for letters), cx, cy.
 * Returns { x, y, r, rCm, pxPerCm, px(cm), cm(px), frac }.
 */
export function circleFor(st, o = {}) {
  const b = o.box ?? { x: 0, y: 0, w: st.W, h: st.H }, short = Math.min(b.w, b.h), rCm = o.rCm ?? o.r_cm ?? 5;
  const r = o.pxPerCm ? rCm * o.pxPerCm : Math.min((o.frac ?? 0.42) * short, short / 2 - (o.pad ?? 44));
  const k = r / rCm;
  return { x: o.cx ?? b.x + b.w / 2, y: o.cy ?? b.y + b.h / 2, r, rCm, pxPerCm: k, px: (cm) => cm * k, cm: (px) => px / k, frac: r / short };
}

/** The point at rim angle deg (0 = east, clockwise on screen). */
export const ptAt = (c, deg) => ({ x: c.x + Math.cos(deg * RAD) * c.r, y: c.y + Math.sin(deg * RAD) * c.r });
/** The rim angle of a point, 0..360. */
export const degOf = (c, P) => ((Math.atan2(P.y - c.y, P.x - c.x) / RAD) % 360 + 360) % 360;
/** Measured angle at V between rays to P and Q, 0..180 degrees. */
export function angleOf(V, P, Q) {
  const d = Math.abs(Math.atan2(P.y - V.y, P.x - V.x) - Math.atan2(Q.y - V.y, Q.x - V.x));
  return Math.min(d, 2 * Math.PI - d) / RAD;
}

/** The compass circle (no fill). @opts tone, width (3.5), narr ('circle'), cls, delay */
export function circleSvg(c, o = {}) {
  const pl = o.cls === 'cc-draw' ? ' pathLength="1"' : '';
  return narr(o.narr ?? 'circle', `<circle cx="${f1(c.x)}" cy="${f1(c.y)}" r="${f1(c.r)}"${pl} style="fill:none;stroke:${col(o.tone)};stroke-width:${o.width ?? 3.5}"/>`, o);
}

/** Centre dot + letter O, the letter clear of o.avoid segments [[P, Q]...]. @opts label ('O'), avoid, at, narr ('O'), dim */
export function centreSvg(c, o = {}) {
  const at = o.at ?? letterSpot(c, o.avoid ?? [], { r: 30 });
  return narr(o.narr ?? 'O', dot(c) + letter(at, o.label ?? 'O'), o);
}

/** A point dot. @opts r (6), tone */
export function dot(P, o = {}) {
  return `<circle cx="${f1(P.x)}" cy="${f1(P.y)}" r="${o.r ?? 6}" style="fill:${col(o.tone)};stroke:var(--sim-bg-surface);stroke-width:2.5"/>`;
}

/** A letter centred at the point given (no dot). @opts size (TEXT.letter), tone */
export function letter(at, text, o = {}) {
  return letterSvg(at.x, at.y, text, { size: o.size ?? TEXT.letter, tone: o.tone, halo: 'paper' });
}

/** Where the letter of a point on the circle sits: outward along the radius. @opts gap (TEXT.letter * 0.95) */
export function outSpot(c, P, o = {}) {
  const dx = P.x - c.x, dy = P.y - c.y, L = Math.hypot(dx, dy) || 1, g = o.gap ?? TEXT.letter * 0.95;
  return { x: P.x + (dx / L) * g, y: P.y + (dy / L) * g };
}

/** A segment. @opts tone, width (4), dash (true: pencil dashes), cls ('cc-draw' draws it in), delay, dur */
export function segSvg(P, Q, o = {}) {
  const draw = o.cls === 'cc-draw';
  const dash = !draw && o.dash ? `stroke-dasharray:${typeof o.dash === 'string' ? o.dash : '10 8'};` : '';
  const anim = draw ? ' class="cc-draw" pathLength="1" ' : ' ';
  const tm = draw ? `--d:${o.delay ?? 0}s;--dur:${o.dur ?? 0.6}s;` : '';
  return `<line${anim}x1="${f1(P.x)}" y1="${f1(P.y)}" x2="${f1(Q.x)}" y2="${f1(Q.y)}" style="${tm}fill:none;stroke:${col(o.tone)};stroke-width:${o.width ?? 4};stroke-linecap:round;${dash}"/>`;
}

/** One tick across segment PQ at its midpoint (count 1..3). */
export function tickSvg(P, Q, o = {}) {
  const L = Math.hypot(Q.x - P.x, Q.y - P.y) || 1, ux = (Q.x - P.x) / L, uy = (Q.y - P.y) / L, mx = (P.x + Q.x) / 2, my = (P.y + Q.y) / 2;
  let s = '';
  const n = o.count ?? 1;
  for (let i = 0; i < n; i++) {
    const off = (i - (n - 1) / 2) * 8, cx = mx + ux * off, cy = my + uy * off;
    s += `<line x1="${f1(cx - uy * 11)}" y1="${f1(cy + ux * 11)}" x2="${f1(cx + uy * 11)}" y2="${f1(cy - ux * 11)}" style="stroke:${col(o.tone)};stroke-width:3.5;stroke-linecap:round"/>`;
  }
  return s;
}

/** Right-angle mark at V between rays to P and Q: drawn ONLY when the measured angle is 90 within RIGHT_TOL, else ''. @opts size (18), tone */
export function rightMarkSvg(V, P, Q, o = {}) {
  if (Math.abs(angleOf(V, P, Q) - 90) > RIGHT_TOL) return '';
  const u = unit(P.x - V.x, P.y - V.y), v = unit(Q.x - V.x, Q.y - V.y), s = o.size ?? 18;
  return `<path d="M${f1(V.x + u.x * s)} ${f1(V.y + u.y * s)}L${f1(V.x + (u.x + v.x) * s)} ${f1(V.y + (u.y + v.y) * s)}L${f1(V.x + v.x * s)} ${f1(V.y + v.y * s)}" style="fill:none;stroke:${col(o.tone)};stroke-width:3;stroke-linejoin:round"/>`;
}
const unit = (x, y) => { const L = Math.hypot(x, y) || 1; return { x: x / L, y: y / L }; };

// -- Chords ------------------------------------------------------------------------------------------------

/**
 * A chord through two drawn points A, B of circle c, measured: { c, A, B, M (true midpoint), d / dCm (|OM|),
 * half / halfCm (|AM|), len / lenCm, phi (rim angle of M's direction), aDeg, bDeg, perpDeg (angle OMA, null for a
 * diameter), right (perpDeg within RIGHT_TOL of 90), equalHalves (|AM - BM| < 0.05 cm), radiiEqual (|OA - OB| < 0.05 cm) }.
 */
export function chordThrough(c, A, B) {
  const M = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, d = Math.hypot(M.x - c.x, M.y - c.y);
  const half = Math.hypot(A.x - M.x, A.y - M.y), bm = Math.hypot(B.x - M.x, B.y - M.y), len = Math.hypot(B.x - A.x, B.y - A.y);
  const perpDeg = d < 1 ? null : angleOf(M, c, A);
  const oa = Math.hypot(A.x - c.x, A.y - c.y), ob = Math.hypot(B.x - c.x, B.y - c.y);
  return {
    c, A, B, M, d, dCm: c.cm(d), half, halfCm: c.cm(half), len, lenCm: c.cm(len),
    phi: d < 1 ? degOf(c, A) + 90 : degOf(c, M), aDeg: degOf(c, A), bDeg: degOf(c, B),
    perpDeg, right: perpDeg != null && Math.abs(perpDeg - 90) <= RIGHT_TOL,
    equalHalves: Math.abs(c.cm(half) - c.cm(bm)) < 0.05, radiiEqual: Math.abs(c.cm(oa) - c.cm(ob)) < 0.05,
  };
}
/** A chord by two rim angles. */
export const chordByAngles = (c, aDeg, bDeg) => chordThrough(c, ptAt(c, aDeg), ptAt(c, bDeg));
/** Half-angle (degrees) of a chord of lenCm, or null if longer than the diameter. */
export function halfAngleForLength(lenCm, rCm) { const k = lenCm / (2 * rCm); return k > 1 || k <= 0 ? null : Math.asin(k) / RAD; }
/** Half-angle (degrees) of a chord dCm from the centre, or null if dCm >= r. */
export function halfAngleForDistance(dCm, rCm) { const k = dCm / rCm; return k >= 1 || k < 0 ? null : Math.acos(k) / RAD; }
/** A chord of lenCm whose midpoint lies in direction phiDeg from O (null if impossible). */
export function chordByLength(c, lenCm, phiDeg) {
  const h = halfAngleForLength(lenCm, c.rCm);
  return h == null ? null : chordByAngles(c, phiDeg - h, phiDeg + h);
}
/** A chord dCm from O, its midpoint in direction phiDeg (null if dCm >= r). */
export function chordAtDistance(c, dCm, phiDeg) {
  const h = halfAngleForDistance(dCm, c.rCm);
  return h == null ? null : chordByAngles(c, phiDeg - h, phiDeg + h);
}

/**
 * Chord AB: the segment, end dots, letters outward, optional equal-half ticks (drawn only when computed equal).
 * @opts names ['A', 'B'], tone (TONE.chord), ticks (false), letters (true), narr ('AB'), dim, cls, delay, draw (seconds: draws in)
 */
export function chordSvg(ch, o = {}) {
  const [a, b] = o.names ?? ['A', 'B'], t = o.tone ?? TONE.chord, c = ch.c;
  let s = segSvg(ch.A, ch.B, { tone: t, width: 4.5, cls: o.draw != null ? 'cc-draw' : undefined, delay: o.draw });
  if (o.ticks && ch.equalHalves) s += tickSvg(ch.A, ch.M, { tone: t }) + tickSvg(ch.M, ch.B, { tone: t });
  s += dot(ch.A, { tone: t }) + dot(ch.B, { tone: t });
  if (o.letters !== false) s += letter(outSpot(c, ch.A), a, { size: o.letterSize }) + letter(outSpot(c, ch.B), b, { size: o.letterSize });
  return narr(o.narr ?? 'AB', s, o);
}

/**
 * OM from the centre to the chord's midpoint, the M dot + letter, and the right-angle mark (measured; o.mark false hides
 * it in a predict setup). @opts tone (TONE.perp), name ('M'), mark (true), narr { OM, M, mark }, dim, dash, draw
 */
export function perpSvg(ch, o = {}) {
  const t = o.tone ?? TONE.perp, c = ch.c, n = o.narr ?? {};
  if (ch.d < 1) return '';
  const om = narr(n.OM ?? 'OM', segSvg(c, ch.M, { tone: t, width: 4, dash: o.dash, cls: o.draw != null ? 'cc-draw' : undefined, delay: o.draw }), { dim: o.dim });
  const mark = o.mark === false ? '' : narr(n.mark ?? 'mark', rightMarkSvg(ch.M, ch.A, c, { size: o.markSize }), { dim: o.dim });
  const spot = o.at ?? footSpot(ch);
  const m = narr(n.M ?? 'M', dot(ch.M, { tone: t }) + letter(spot, o.name ?? 'M', { size: o.letterSize }), { dim: o.dim });
  return om + mark + m;
}

/** Where the foot letter (M) sits: inside the circle, on the B side of OM (the right-angle mark is on the A side). @opts side ('B' | 'A'), along (22), inward (30) */
export function footSpot(ch, o = {}) {
  const E = o.side === 'A' ? ch.A : ch.B, u = unit(E.x - ch.M.x, E.y - ch.M.y), v = ch.d < 1 ? { x: 0, y: 1 } : unit(ch.c.x - ch.M.x, ch.c.y - ch.M.y);
  const a = o.along ?? 22, w = o.inward ?? 30;
  return { x: ch.M.x + u.x * a + v.x * w, y: ch.M.y + u.y * a + v.y * w };
}

/** Radii OA and OB, pencil dashes, one tick each when computed equal. @opts tone (PENCIL), ticks (true), narr { OA, OB }, dim */
export function radiiSvg(ch, o = {}) {
  const t = o.tone ?? PENCIL, c = ch.c, n = o.narr ?? {}, tk = o.ticks !== false && ch.radiiEqual;
  const one1 = (P) => segSvg(c, P, { tone: t, width: 3, dash: true }) + (tk ? tickSvg(c, P, { tone: t, count: o.count ?? 2 }) : '');
  return narr(n.OA ?? 'OA', one1(ch.A), { dim: o.dim }) + narr(n.OB ?? 'OB', one1(ch.B), { dim: o.dim });
}

/**
 * The half-chord right triangle O, M, A (or B with o.end 'B'): each side its own narr group so a beat lights one.
 * @opts lit ('OM' | 'AM' | 'OA' | [ids] | null: all lit), chips (true: measured cm chips on each side), tint (true),
 * end ('A'), narr { OM, AM, OA } (ids; default the side names), tones { OM, AM, OA }
 * Returns svg. The right-angle mark at M is measured.
 */
export function halfTriangleSvg(ch, o = {}) {
  const c = ch.c, E = o.end === 'B' ? ch.B : ch.A, en = o.end ?? 'A';
  const ids = { OM: 'OM', AM: `${en}M`, OA: `O${en}`, ...(o.narr ?? {}) };
  const tn = { OM: TONE.perp, AM: TONE.chord, OA: TONE.radius, ...(o.tones ?? {}) };
  const on = o.lit == null ? null : [].concat(o.lit);
  const isLit = (k) => on == null || on.includes(k) || on.includes(ids[k]);
  const sides = { OM: [c, ch.M], AM: [ch.M, E], OA: [c, E] };
  let s = o.tint === false ? '' : `<path d="M${f1(c.x)} ${f1(c.y)}L${f1(ch.M.x)} ${f1(ch.M.y)}L${f1(E.x)} ${f1(E.y)}Z" style="fill:${col(TONE.perp)};opacity:0.1"/>`;
  s += rightMarkSvg(ch.M, E, c);
  const parts = [];
  for (const k of ['OA', 'AM', 'OM']) {
    const [P, Q] = sides[k], L = isLit(k);
    let p = segSvg(P, Q, { tone: tn[k], width: L && on != null ? 6 : 4.5 });
    if (o.chips !== false) p += lengthChipSvg(P, Q, cmText(c.cm(Math.hypot(Q.x - P.x, Q.y - P.y))), { size: TEXT.chip, tone: tn[k], away: k === 'OA' ? ch.M : k === 'AM' ? { x: 2 * ch.M.x - c.x, y: 2 * ch.M.y - c.y } : E, t: k === 'OA' ? 0.5 : 0.4 }).svg;
    parts.push({ id: ids[k], svg: p, dim: !L });
  }
  return s + parts.map((p) => narr(p.id, p.svg, { dim: p.dim })).join('');
}

/** A fold: the line through P and Q as a dashed crease, clipped chord-to-chord to the circle ('' if it misses). @opts narr ('crease'), tone (PENCIL), dim, draw */
export function creaseSvg(c, P, Q, o = {}) {
  const ends = lineCircle(P, Q, c);
  if (!ends) return '';
  return narr(o.narr ?? 'crease', segSvg(ends[0], ends[1], { tone: o.tone ?? PENCIL, width: 3, dash: '12 9', cls: o.draw != null ? 'cc-draw' : undefined, delay: o.draw }), o);
}
/** The perpendicular bisector of a chord as a crease across the circle. */
export function bisectorCrease(ch, o = {}) {
  return creaseSvg(ch.c, ch.M, { x: ch.M.x - (ch.B.y - ch.A.y), y: ch.M.y + (ch.B.x - ch.A.x) }, o);
}

// -- Chips, arcs, angles -------------------------------------------------------------------------------------

/** A length chip beside PQ, off the line, on the side away from o.away (pass the centre). Text measured unless o.text. @opts c (for cm), text, tone, away, side, t (0.5 along PQ), gap (kit default 8: px from the line), size, narr, dim */
export function lengthChip(P, Q, o = {}) {
  const text = o.text ?? cmText(o.c.cm(Math.hypot(Q.x - P.x, Q.y - P.y)));
  const r = lengthChipSvg(P, Q, text, { size: o.size ?? TEXT.chip, tone: o.tone, away: o.away, side: o.side, t: o.t, gap: o.gap });
  return { svg: narr(o.narr, r.svg, o), box: r.box };
}

/** A text chip (pill) centred at (x, y): a readout like "angle OMA = 90" plus degree sign. @opts size (TEXT.chip), tone (rim), narr, dim, cls */
export function chipSvg(x, y, text, o = {}) {
  const size = o.size ?? TEXT.chip, w = [...text].length * size * 0.56 + size * 0.9 + CHIP_PAD, h = size * 1.45;
  const svg = `<rect x="${f1(x - w / 2)}" y="${f1(y - h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(h / 2)}" style="fill:var(--sim-bg-surface);stroke:${col(o.tone, PENCIL)};stroke-width:2.5"/>`
    + `<text x="${f1(x)}" y="${f1(y + size * 0.36)}" text-anchor="middle" style="fill:var(--sim-label);font-size:${size}px;font-family:var(--sim-font-display, var(--sim-font))">${esc(text)}</text>`;
  return narr(o.narr, svg, o);
}

/** The drawn angle sign (a path, not a font glyph): left end at x, foot on baseline y, sized from the font px. @opts tone (label ink), width (size * 0.1) */
export function angleSignSvg(x, y, size, o = {}) {
  const g = size * 0.8, top = y - size * 0.74;
  return `<path d="M${f1(x + g)} ${f1(top)}L${f1(x)} ${f1(y)}L${f1(x + g)} ${f1(y)}" style="fill:none;stroke:${col(o.tone)};stroke-width:${f1(o.width ?? size * 0.1)};stroke-linecap:round;stroke-linejoin:round"/>`;
}

/** A readout pill "[prefix] <angle sign> OMA = 90" plus degree sign, centred at (x, y); deg measured by the caller (angleOf). @opts size (TEXT.chip), tone (TONE.angle), prefix (e.g. 'reflex'), narr, dim, cls */
export function angleChipSvg(x, y, name, deg, o = {}) {
  const size = o.size ?? TEXT.chip, text = `${name} = ${degText(deg)}`, g = size * 0.8;
  const pre = o.prefix ? String(o.prefix) : '', wPre = pre ? [...pre].length * size * 0.5 + size * 0.3 : 0;
  const w = [...text].length * size * 0.58 + g + size * 1.2 + wPre + CHIP_PAD, h = size * 1.5, x0 = x - w / 2, gx = x0 + size * 0.55 + wPre, base = y + size * 0.34;
  const ink = `fill:var(--sim-label);font-size:${size}px;font-family:var(--sim-font-display, var(--sim-font))`;
  const svg = `<rect x="${f1(x0)}" y="${f1(y - h / 2)}" width="${f1(w)}" height="${f1(h)}" rx="${f1(h / 2)}" style="fill:var(--sim-bg-surface);stroke:${col(o.tone ?? TONE.angle)};stroke-width:2.5"/>`
    + (pre ? `<text x="${f1(x0 + size * 0.55)}" y="${f1(base)}" style="${ink}">${esc(pre)}</text>` : '')
    + angleSignSvg(gx, base, size)
    + `<text x="${f1(gx + g + size * 0.25)}" y="${f1(base)}" style="${ink}">${esc(text)}</text>`;
  return o.narr || o.dim || o.cls ? narr(o.narr, svg, o) : svg;
}

/** A thick arc on the circle from aDeg to bDeg (minor unless o.major). o.sweep picks the way round instead (exact semicircles):
 * 1 = clockwise on screen (degrees rising) from aDeg to bDeg, 0 = anticlockwise. @opts tone (TONE.arc), width (9), major, sweep, narr ('arc'), dim */
export function arcSvg(c, aDeg, bDeg, o = {}) {
  if (o.sweep === 0 || o.sweep === 1) {
    const d = o.sweep ? (((bDeg - aDeg) % 360) + 360) % 360 : (((aDeg - bDeg) % 360) + 360) % 360;
    const p = (deg) => `${f1(c.x + Math.cos(deg * RAD) * c.r)} ${f1(c.y + Math.sin(deg * RAD) * c.r)}`;
    const path = `<path d="M${p(aDeg)}A${f1(c.r)} ${f1(c.r)} 0 ${d > 180 ? 1 : 0} ${o.sweep} ${p(bDeg)}" style="fill:none;stroke:${col(o.tone ?? TONE.arc)};stroke-width:${o.width ?? 9};stroke-linecap:round"/>`;
    return narr(o.narr ?? 'arc', path, o);
  }
  return narr(o.narr ?? 'arc', arcHighlightSvg(c, aDeg, bDeg, { tone: col(o.tone ?? TONE.arc), width: o.width ?? 9, major: o.major }), o);
}

/** The angle at V between rays to P and Q, the short way, with a measured chip. @opts radius (38), tone (TONE.angle), label (true: degText; a string; false), narr, dim */
export function angleSvg(V, P, Q, o = {}) {
  const r = o.radius ?? 38, a = Math.atan2(P.y - V.y, P.x - V.x);
  let d = Math.atan2(Q.y - V.y, Q.x - V.x) - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const c = col(o.tone ?? TONE.angle), sw = d > 0 ? 1 : 0;
  const p0 = `${f1(V.x + Math.cos(a) * r)} ${f1(V.y + Math.sin(a) * r)}`, p1 = `${f1(V.x + Math.cos(a + d) * r)} ${f1(V.y + Math.sin(a + d) * r)}`;
  let s = `<path d="M${f1(V.x)} ${f1(V.y)}L${p0}A${r} ${r} 0 0 ${sw} ${p1}Z" style="fill:${c};opacity:0.18"/><path d="M${p0}A${r} ${r} 0 0 ${sw} ${p1}" style="fill:none;stroke:${c};stroke-width:3.5"/>`;
  if (o.label !== false) {
    const t = typeof o.label === 'string' ? o.label : degText(angleOf(V, P, Q)), size = o.size ?? TEXT.chip, rr = o.labelR ?? (r + size * 1.6);
    s += chipSvg(V.x + Math.cos(a + d / 2) * rr, V.y + Math.sin(a + d / 2) * rr, t, { size, tone: o.tone ?? TONE.angle });
  }
  return narr(o.narr ?? 'angle', s, o);
}

/** The reflex angle at V from P to Q (> 180), chip measured. @opts radius (40), tone (TONE.angle2), label (true | string | false), narr ('reflex'), dim */
export function reflexSvg(V, P, Q, o = {}) {
  const t = o.label === false ? undefined : typeof o.label === 'string' ? o.label : degText(360 - angleOf(V, P, Q));
  return narr(o.narr ?? 'reflex', reflexAngleSvg(V, P, Q, { radius: o.radius ?? 40, tone: col(o.tone ?? TONE.angle2), label: t, size: o.size ?? TEXT.chip }).svg, o);
}

// -- Drag ---------------------------------------------------------------------------------------------------

/** A kit geomFigure holding O and points on the circle: pts { A: deg, B: deg }. fig.pt('A') -> { x, y }. Circle id 'k'. */
export function castFigure(c, pts) {
  return geomFigure({
    points: [{ id: 'O', x: c.x, y: c.y }, ...Object.entries(pts).map(([id, deg]) => ({ id, onCircle: 'k', angleDeg: deg }))],
    circles: [{ id: 'k', center: 'O', radius: c.r }],
  });
}
/** Drag handles that keep each point on the circle (kit geomHandles onCircle): h.hit(p) -> id, h.move(id, p). @opts r (hit px, 36), snapDeg */
export function rimHandles(fig, ids, o = {}) {
  const constrain = {};
  for (const id of ids) constrain[id] = 'k';
  return geomHandles(fig, ids, { r: o.r ?? 36, snapDeg: o.snapDeg, constrain });
}
/** A drag grip under a point: a soft ring (breathes) that says "drag me". */
export function gripSvg(P, o = {}) {
  return `<g class="sv-drag"><circle cx="${f1(P.x)}" cy="${f1(P.y)}" r="${o.r ?? 18}" class="sv-breathe" style="fill:${col(o.tone ?? TONE.accent)};opacity:0.22"/></g>`;
}
