/**
 * SimUnitCircleSvg - Trigonometric Functions & Inverse Trig unit circle
 * built directly on SimCircleSvg (circleFor, degText, TONE, dot, rightMarkSvg) and SimGeom
 * (letterSvg, arcHighlightSvg) with coloured sin / cos / tan segments, corner ASTC quadrant
 * pills, principal-value branch locks ('asin' | 'acos' | 'atan'), and optional synced
 * side-by-side sine & cosine wave.
 *
 * Crisp flat maths paper aesthetic; closed var(--sim-*) tokens; ASCII only.
 *   const spec = unitCircleSpec(angleRad, { branch: null | 'asin' | 'acos' | 'atan' });
 *   const { svg, over, circle, point } = unitCircleSvg(rect, spec, {
 *     showWave: true, showCosWave: true, showTan: true, showAstc: true, drag: false
 *   });
 */
import { esc } from 'simulations/base/SimUi.js';
import { chip, fill, stroke, tone as T } from './SimSvg.js';
import { letterSvg, arcHighlightSvg } from './SimGeom.js';
import { circleFor, degText, TONE, dot, rightMarkSvg } from './SimCircleSvg.js';
import { lookOf } from './lookProfile.js';

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;
const RAD = Math.PI / 180;
const MINUS = '\u2212';
const PI_SYM = '\u03c0';
const THETA = '\u03b8';
const f1 = (v) => (+v).toFixed(1);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const col = (t, d) => (t == null ? d : typeof t === 'number' ? T(t) : /^(var|color-mix)\(/.test(t) ? t : `var(--sim-${t})`);

const BRANCH_LIMITS = {
  asin: { lo: -HALF_PI, hi: HALF_PI, label: `[${MINUS}${PI_SYM}/2, ${PI_SYM}/2]`, open: false },
  acos: { lo: 0, hi: Math.PI, label: `[0, ${PI_SYM}]`, open: false },
  atan: { lo: -HALF_PI + 0.015, hi: HALF_PI - 0.015, label: `(${MINUS}${PI_SYM}/2, ${PI_SYM}/2)`, open: true },
};

/**
 * Pure unit-circle trig spec for angleRad (radians, 0 = east, counter-clockwise positive).
 * Supports inverse-trig principal-value branch lock via o.branch: 'asin' | 'acos' | 'atan'.
 */
export function unitCircleSpec(angleRad, o = {}) {
  const branch = o.branch && BRANCH_LIMITS[o.branch] ? o.branch : null;
  let theta = Number.isFinite(angleRad) ? angleRad : 0;
  let branchRange = null;
  if (branch) {
    const lim = BRANCH_LIMITS[branch];
    theta = clamp(theta, lim.lo, lim.hi);
    branchRange = { lo: lim.lo, hi: lim.hi, label: lim.label, open: lim.open };
  }
  const thetaNorm = ((theta % TAU) + TAU) % TAU;
  const sin = Math.sin(theta);
  const cos = Math.cos(theta);
  const tan = Math.abs(cos) < 1e-7 ? null : sin / cos;
  const angleDeg = (theta * 180) / Math.PI;
  const normDeg = (thetaNorm * 180) / Math.PI;

  let quadrant = 'I';
  if (thetaNorm >= HALF_PI - 1e-9 && thetaNorm < Math.PI - 1e-9) quadrant = 'II';
  else if (thetaNorm >= Math.PI - 1e-9 && thetaNorm < 1.5 * Math.PI - 1e-9) quadrant = 'III';
  else if (thetaNorm >= 1.5 * Math.PI - 1e-9 && thetaNorm < TAU - 1e-9) quadrant = 'IV';

  const ASTC = {
    I: { astc: 'All (+)', letter: 'A' },
    II: { astc: 'Sin (+)', letter: 'S' },
    III: { astc: 'Tan (+)', letter: 'T' },
    IV: { astc: 'Cos (+)', letter: 'C' },
  };
  const signs = {
    sin: Math.abs(sin) < 1e-9 ? '0' : (sin > 0 ? '+' : MINUS),
    cos: Math.abs(cos) < 1e-9 ? '0' : (cos > 0 ? '+' : MINUS),
    tan: tan == null ? 'undef' : (Math.abs(tan) < 1e-9 ? '0' : (tan > 0 ? '+' : MINUS)),
  };

  return {
    theta,
    thetaNorm,
    angleDeg,
    normDeg,
    sin,
    cos,
    tan,
    quadrant,
    astc: ASTC[quadrant].astc,
    astcLetter: ASTC[quadrant].letter,
    signs,
    branch,
    branchRange,
  };
}

function txtSvg(x, y, s, o = {}) {
  const size = o.size ?? 13;
  const halo = o.halo === false ? '' : ';stroke:var(--sim-bg-surface);stroke-width:4.5;paint-order:stroke;stroke-linejoin:round';
  return `<text x="${f1(x)}" y="${f1(y)}" text-anchor="${o.anchor ?? 'middle'}" style="fill:${o.col ?? 'var(--sim-label)'};font-size:${size}px;font-weight:${o.weight ?? 700};font-family:var(--sim-font-display, var(--sim-font))${halo}">${esc(s)}</text>`;
}

/**
 * Render the unit circle built on SimCircleSvg + SimGeom paper-circle grammar, with subtle
 * graph-paper grid, coloured sin / cos / tan segments, bold O / P / M point labels, corner
 * ASTC quadrant pills, inverse-trig branch highlight, and optional synced side-by-side wave.
 * @opts showWave (true when rect.w >= 390), showCosWave (true), showTan (true), showAstc (true),
 *       sinTone (6), cosTone (1), tanTone (3), branchTone ('accent'), drag (false), panel (true)
 * Returns { svg, over, circle: { cx, cy, r }, point: { x, y } }.
 */
export function unitCircleSvg(rect, spec, o = {}) {
  const L = lookOf();
  const showWave = o.showWave === true || (o.showWave !== false && rect.w >= 390);
  const sinCol = col(o.sinTone ?? TONE.angle2, T(6));
  const cosCol = col(o.cosTone ?? TONE.chord, T(1));
  const tanCol = col(o.tanTone ?? TONE.perp, T(3));
  const brCol = col(o.branchTone ?? TONE.accent, 'var(--sim-accent)');
  const ink = 'var(--sim-label)';
  const muted = 'var(--sim-label-muted)';

  const padTop = 36;
  const padBot = 24;
  const innerH = Math.max(140, rect.h - padTop - padBot);
  const gap = 16;
  const circW = showWave ? Math.max(200, Math.min(rect.w * 0.49, innerH * 0.96)) : rect.w - 16;
  const circRect = { x: rect.x + 8, y: rect.y + padTop, w: circW, h: innerH };
  const waveRect = showWave
    ? { x: circRect.x + circRect.w + gap, y: rect.y + padTop, w: Math.max(140, rect.x + rect.w - (circRect.x + circRect.w + gap) - 10), h: innerH }
    : null;

  // Compute circle geometry via SimCircleSvg.circleFor (generous paper-circle sizing)
  const c0 = circleFor({ W: rect.w, H: rect.h }, { box: circRect, rCm: 1, frac: 0.39, pad: 34 });
  const cx = c0.x;
  const cy = c0.y;
  const r = Math.max(52, c0.r);
  const circ = { ...c0, x: cx, y: cy, r };

  let svg = '', over = '';

  // Clean light/dark paper backing card (flat maths surface)
  if (o.panel !== false) {
    svg += `<rect x="${f1(rect.x)}" y="${f1(rect.y)}" width="${f1(rect.w)}" height="${f1(rect.h)}" rx="${f1(12 * L.radius)}" style="fill:var(--sim-bg-surface);stroke:var(--sim-stroke);stroke-width:${f1(2 * L.rim)};stroke-opacity:0.5"/>`;
  }

  // Crisp subtle half-unit graph grid inside circle pane
  const step = r / 2;
  const gridCol = 'color-mix(in srgb, var(--sim-label) 11%, transparent)';
  const gx0 = cx - r * 1.28, gx1 = cx + r * 1.28;
  const gy0 = cy - r * 1.28, gy1 = cy + r * 1.28;
  let gridD = '';
  for (let k = -2; k <= 2; k++) {
    if (k === 0) continue;
    const vx = cx + k * step, hy = cy + k * step;
    gridD += `M${f1(vx)} ${f1(gy0)}L${f1(vx)} ${f1(gy1)}M${f1(gx0)} ${f1(hy)}L${f1(gx1)} ${f1(hy)}`;
  }
  svg += `<path d="${gridD}" style="fill:none;stroke:${gridCol};stroke-width:1"/>`;

  // Active quadrant subtle paper wash (strictly inside unit square)
  const qSpan = r * 1.14;
  const qMap = {
    I: [cx, cy - qSpan, qSpan, qSpan],
    II: [cx - qSpan, cy - qSpan, qSpan, qSpan],
    III: [cx - qSpan, cy, qSpan, qSpan],
    IV: [cx, cy, qSpan, qSpan],
  };
  const qb = qMap[spec.quadrant];
  svg += `<rect x="${f1(qb[0])}" y="${f1(qb[1])}" width="${f1(qb[2])}" height="${f1(qb[3])}" rx="6" ${fill(brCol, 'opacity:0.09')}/>`;

  // Clean top legend bar
  const legY = rect.y + 20;
  let lx = rect.x + 14;
  const legItem = (label, c, dashed = false) => {
    svg += `<line x1="${f1(lx)}" y1="${f1(legY - 4)}" x2="${f1(lx + 16)}" y2="${f1(legY - 4)}" ${stroke(c, dashed ? 2.6 : 3.8, dashed ? 'stroke-dasharray:5 4' : '')}/>`;
    svg += txtSvg(lx + 21, legY, label, { size: 13, anchor: 'start', col: c, weight: 800 });
    lx += 24 + label.length * 7.6 + 10;
  };
  legItem(`sin ${THETA}`, sinCol, false);
  legItem(`cos ${THETA}`, cosCol, true);
  if (o.showTan !== false) legItem(`tan ${THETA}`, tanCol, false);
  if (rect.w >= 310) {
    svg += txtSvg(rect.x + rect.w - 14, legY, `${THETA} = ${degText(spec.angleDeg)}`, {
      size: 13, anchor: 'end', col: brCol, weight: 800,
    });
  }

  // Unit circle axes + +-1 tick labels
  const axR = r * 1.22;
  svg += `<line x1="${f1(cx - axR)}" y1="${f1(cy)}" x2="${f1(cx + axR)}" y2="${f1(cy)}" ${stroke(muted, 2, 'opacity:0.75')}/>`;
  svg += `<line x1="${f1(cx)}" y1="${f1(cy - axR)}" x2="${f1(cx)}" y2="${f1(cy + axR)}" ${stroke(muted, 2, 'opacity:0.75')}/>`;
  svg += txtSvg(cx + axR + 9, cy + 4, 'x', { size: 13, col: muted });
  svg += txtSvg(cx, cy - axR - 5, 'y', { size: 13, col: muted });
  svg += txtSvg(cx - 8, cy - r + 5, '1', { size: 11, anchor: 'end', col: muted });
  svg += txtSvg(cx - 8, cy + r + 5, `${MINUS}1`, { size: 11, anchor: 'end', col: muted });

  // Unit circle outline (paper-circle compass stroke)
  svg += `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" style="fill:none;stroke:${ink};stroke-width:3;opacity:0.88"/>`;

  // Principal inverse-trig branch highlight arc via SimGeom.arcHighlightSvg
  if (spec.branch && spec.branchRange) {
    const { lo, hi, open } = spec.branchRange;
    const aStartDeg = -hi / RAD;
    const aEndDeg = -lo / RAD;
    svg += `<g style="opacity:0.55">${arcHighlightSvg(circ, aStartDeg, aEndDeg, { tone: brCol, width: 7.5 })}</g>`;
    const pLo = { x: cx + Math.cos(lo) * r, y: cy - Math.sin(lo) * r };
    const pHi = { x: cx + Math.cos(hi) * r, y: cy - Math.sin(hi) * r };
    for (const ep of [pLo, pHi]) {
      svg += `<circle cx="${f1(ep.x)}" cy="${f1(ep.y)}" r="5" style="fill:${open ? 'var(--sim-bg-surface)' : brCol};stroke:${brCol};stroke-width:2.5"/>`;
    }
  }

  // Corner ASTC quadrant pills (tucked cleanly outside the circle in the 4 corners)
  const astcPts = [];
  if (o.showAstc !== false) {
    const qOffX = Math.min(circRect.w / 2 - 14, r * 1.12);
    const qOffY = Math.min(circRect.h / 2 - 14, r * 1.06);
    const quads = [
      ['I', 'A', cx + qOffX, cy - qOffY],
      ['II', 'S', cx - qOffX, cy - qOffY],
      ['III', 'T', cx - qOffX, cy + qOffY],
      ['IV', 'C', cx + qOffX, cy + qOffY],
    ];
    for (const [qId, letterCh, qx, qy] of quads) {
      astcPts.push({ x: qx, y: qy });
      const active = qId === spec.quadrant;
      svg += `<circle cx="${f1(qx)}" cy="${f1(qy)}" r="11" style="fill:${active ? `color-mix(in srgb, ${brCol} 22%, var(--sim-bg-surface))` : 'var(--sim-bg-surface)'};stroke:${active ? brCol : 'var(--sim-stroke)'};stroke-width:${active ? 2 : 1.4};opacity:${active ? 1 : 0.72}"/>`;
      svg += txtSvg(qx, qy + 4.5, letterCh, { size: 12, col: active ? brCol : muted, weight: 800, halo: false });
    }
  }

  // Key points O (centre), P(cos theta, sin theta), M(cos theta, 0) foot
  const O = { x: cx, y: cy };
  const P = { x: cx + spec.cos * r, y: cy - spec.sin * r };
  const M = { x: P.x, y: cy };
  const footDistX = Math.abs(P.x - cx);
  const footDistY = Math.abs(P.y - cy);

  // Angle sweep wedge from 0 to theta
  const sweepA = spec.branch ? spec.theta : spec.thetaNorm;
  const ar = Math.max(18, r * 0.27);
  if (Math.abs(sweepA) > 0.03) {
    const endX = cx + Math.cos(sweepA) * ar, endY = cy - Math.sin(sweepA) * ar;
    const sweepFlag = sweepA > 0 ? 0 : 1;
    const largeFlag = Math.abs(sweepA) > Math.PI ? 1 : 0;
    svg += `<path d="M${f1(cx)} ${f1(cy)}L${f1(cx + ar)} ${f1(cy)}A${f1(ar)} ${f1(ar)} 0 ${largeFlag} ${sweepFlag} ${f1(endX)} ${f1(endY)}Z" ${fill(brCol, 'opacity:0.2')}/>`;
    svg += `<path d="M${f1(cx + ar)} ${f1(cy)}A${f1(ar)} ${f1(ar)} 0 ${largeFlag} ${sweepFlag} ${f1(endX)} ${f1(endY)}" ${stroke(brCol, 2.5)}/>`;
  }

  // Right-angle mark at foot M via SimCircleSvg.rightMarkSvg (measured 90 deg)
  if (footDistX > 16 && footDistY > 16) {
    svg += rightMarkSvg(M, O, P, { size: 10, tone: 'label-muted' });
  }

  // cos theta horizontal segment + sin theta vertical drop segment
  svg += `<line x1="${f1(cx)}" y1="${f1(cy)}" x2="${f1(P.x)}" y2="${f1(cy)}" ${stroke(cosCol, 4.5)}/>`;
  svg += `<line x1="${f1(P.x)}" y1="${f1(cy)}" x2="${f1(P.x)}" y2="${f1(P.y)}" ${stroke(sinCol, 4.5)}/>`;

  // Optional tan theta segment along vertical tangent line x = +1 (clipped cleanly when |tan| <= 1.32)
  const showTanSeg = o.showTan !== false && spec.tan != null && Math.abs(spec.tan) <= 1.32 && Math.abs(spec.tan) > 0.04;
  if (showTanSeg) {
    const tx = cx + r, ty = cy - spec.tan * r;
    svg += `<line x1="${f1(cx)}" y1="${f1(cy)}" x2="${f1(tx)}" y2="${f1(ty)}" ${stroke(tanCol, 1.8, 'stroke-dasharray:4 4;opacity:0.65')}/>`;
    svg += `<line x1="${f1(tx)}" y1="${f1(cy)}" x2="${f1(tx)}" y2="${f1(ty)}" ${stroke(tanCol, 4)}/>`;
    svg += dot({ x: tx, y: ty }, { r: 4.5, tone: tanCol });
  }

  // Radius OP (r = 1)
  svg += `<line x1="${f1(cx)}" y1="${f1(cy)}" x2="${f1(P.x)}" y2="${f1(P.y)}" ${stroke(ink, 3.4)}/>`;

  // Point dots O, M, P
  svg += dot(O, { r: 4.5, tone: ink });
  if (footDistX > 10 && footDistY > 10) {
    svg += dot(M, { r: 4.5, tone: cosCol });
  }
  if (o.drag) {
    svg += `<g class="sv-drag"><circle cx="${f1(P.x)}" cy="${f1(P.y)}" r="16" class="sv-breathe" ${fill(brCol, 'opacity:0.22')}/>`;
  }
  svg += dot(P, { r: o.drag ? 8 : 6.5, tone: brCol });
  if (o.drag) svg += '</g>';

  // Bold paper-haloed point labels O, M, P via SimGeom.letterSvg (collision-free)
  const ox = cx + (spec.cos >= 0 ? -13 : 13);
  const oy = cy + (spec.sin >= 0 ? 14 : -14);
  svg += letterSvg(ox, oy, 'O', { size: 14, tone: ink, halo: 'paper', weight: 800 });

  const pGap = o.drag ? 21 : 17;
  let plx = P.x + spec.cos * pGap;
  let ply = P.y - spec.sin * pGap;
  const nearAvoid = [...astcPts, { x: cx + axR + 9, y: cy }, { x: cx, y: cy - axR - 5 }];
  if (nearAvoid.some((q) => Math.hypot(plx - q.x, ply - q.y) < 23)) {
    const altA = spec.theta + 0.32;
    plx = cx + Math.cos(altA) * (r + pGap);
    ply = cy - Math.sin(altA) * (r + pGap);
  }
  svg += letterSvg(plx, ply, 'P', { size: 15, tone: brCol, halo: 'paper', weight: 800 });

  if (footDistX > 18 && footDistY > 14) {
    const mx = P.x + (spec.cos >= 0 ? 9 : -9);
    const my = cy + (spec.sin >= 0 ? 16 : -16);
    svg += letterSvg(mx, my, 'M', { size: 13, tone: cosCol, halo: 'paper', weight: 800 });
  }

  // Segment labels positioned cleanly away from M, O, circle rim, and tangent
  if (footDistX > 42) {
    const cosY = cy + (spec.sin >= 0 ? 17 : -14);
    svg += txtSvg((cx + P.x) / 2 - (spec.cos >= 0 ? 4 : -4), cosY, 'cos', { size: 12, col: cosCol, weight: 800 });
  }
  if (footDistY > 30) {
    const sinSide = spec.cos >= 0 ? (spec.cos > 0.78 || showTanSeg ? -16 : 16) : (spec.cos < -0.78 ? 16 : -16);
    svg += txtSvg(P.x + sinSide, (cy + P.y) / 2 + 4, 'sin', { size: 12, col: sinCol, weight: 800 });
  }

  // Synced side-by-side sine & cosine wave panel on right
  if (showWave && waveRect) {
    const padL = 24, padR = 14;
    const wx0 = waveRect.x + padL, wx1 = waveRect.x + waveRect.w - padR;
    const wyMid = cy;
    const wAmp = r;
    const wMin = spec.branch === 'asin' || spec.branch === 'atan' ? -HALF_PI : (o.waveRange?.[0] ?? 0);
    const wMax = spec.branch === 'asin' || spec.branch === 'atan' ? HALF_PI
      : spec.branch === 'acos' ? Math.PI : (o.waveRange?.[1] ?? TAU);
    const xOfA = (a) => wx0 + ((a - wMin) / (wMax - wMin)) * (wx1 - wx0);
    const yOfV = (v) => wyMid - v * wAmp;

    const piTicks = [
      [-HALF_PI, `${MINUS}${PI_SYM}/2`],
      [0, '0'],
      [HALF_PI, `${PI_SYM}/2`],
      [Math.PI, PI_SYM],
      [1.5 * Math.PI, `3${PI_SYM}/2`],
      [TAU, `2${PI_SYM}`],
    ].filter(([a]) => a >= wMin - 1e-6 && a <= wMax + 1e-6);

    for (const [a] of piTicks) {
      const tx = xOfA(a);
      svg += `<line x1="${f1(tx)}" y1="${f1(yOfV(1.12))}" x2="${f1(tx)}" y2="${f1(yOfV(-1.12))}" style="stroke:${gridCol};stroke-width:1"/>`;
    }
    svg += `<line x1="${f1(wx0)}" y1="${f1(yOfV(1))}" x2="${f1(wx1)}" y2="${f1(yOfV(1))}" ${stroke('var(--sim-stroke)', 1.2, 'stroke-dasharray:4 4;opacity:0.5')}/>`;
    svg += `<line x1="${f1(wx0)}" y1="${f1(yOfV(-1))}" x2="${f1(wx1)}" y2="${f1(yOfV(-1))}" ${stroke('var(--sim-stroke)', 1.2, 'stroke-dasharray:4 4;opacity:0.5')}/>`;

    // Wave axes + +-1 tick numbers
    svg += `<line x1="${f1(wx0)}" y1="${f1(wyMid)}" x2="${f1(wx1 + 6)}" y2="${f1(wyMid)}" ${stroke(muted, 2, 'opacity:0.8')}/>`;
    const zeroX = clamp(xOfA(0), wx0, wx1);
    svg += `<line x1="${f1(zeroX)}" y1="${f1(yOfV(1.18))}" x2="${f1(zeroX)}" y2="${f1(yOfV(-1.18))}" ${stroke(muted, 2, 'opacity:0.8')}/>`;
    svg += txtSvg(wx0 - 6, yOfV(1) + 4, '1', { size: 12, anchor: 'end', col: muted });
    svg += txtSvg(wx0 - 6, yOfV(-1) + 4, `${MINUS}1`, { size: 12, anchor: 'end', col: muted });

    for (const [a, lbl] of piTicks) {
      const tx = xOfA(a);
      svg += `<line x1="${f1(tx)}" y1="${f1(wyMid - 5)}" x2="${f1(tx)}" y2="${f1(wyMid + 5)}" ${stroke(muted, 2)}/>`;
      if (lbl !== '0' || Math.abs(tx - zeroX) > 10) {
        svg += txtSvg(tx, wyMid + 20, lbl, { size: 12, col: muted });
      }
    }

    // Cosine wave (dashed)
    const N = 96;
    if (o.showCosWave !== false) {
      let dCos = '';
      for (let i = 0; i <= N; i++) {
        const a = wMin + ((wMax - wMin) * i) / N;
        dCos += `${i ? 'L' : 'M'}${f1(xOfA(a))} ${f1(yOfV(Math.cos(a)))}`;
      }
      svg += `<path d="${dCos}" ${stroke(cosCol, 2.5, 'stroke-dasharray:6 5;opacity:0.72')}/>`;
    }

    // Sine wave (solid)
    let dSin = '';
    for (let i = 0; i <= N; i++) {
      const a = wMin + ((wMax - wMin) * i) / N;
      dSin += `${i ? 'L' : 'M'}${f1(xOfA(a))} ${f1(yOfV(Math.sin(a)))}`;
    }
    svg += `<path d="${dSin}" ${stroke(sinCol, 3.6)}/>`;

    // Synced horizontal projection line from P(cos, sin) -> (theta, sin theta)
    const curA = clamp(spec.branch ? spec.theta : spec.thetaNorm, wMin, wMax);
    const wx = xOfA(curA), wySin = yOfV(spec.sin), wyCos = yOfV(spec.cos);
    svg += `<line x1="${f1(P.x)}" y1="${f1(P.y)}" x2="${f1(wx)}" y2="${f1(wySin)}" ${stroke(sinCol, 2, 'stroke-dasharray:5 5;opacity:0.72')}/>`;
    svg += `<line x1="${f1(wx)}" y1="${f1(wyMid)}" x2="${f1(wx)}" y2="${f1(wySin)}" ${stroke(sinCol, 3.5)}/>`;
    svg += dot({ x: wx, y: wySin }, { r: 6, tone: sinCol });
    if (o.showCosWave !== false) {
      svg += dot({ x: wx, y: wyCos }, { r: 4.8, tone: cosCol });
    }
  }

  if (o.showAstcChip) {
    over += chip(`${spec.quadrant}: ${spec.astc}`, circRect.x + circRect.w / 2, rect.y + rect.h - 14, { tone: 'plain', size: 'sm' });
  }

  return {
    svg,
    over,
    circle: { cx, cy, r },
    point: { x: P.x, y: P.y },
  };
}
