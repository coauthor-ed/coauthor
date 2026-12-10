/**
 * SimFuncPlotSvg - calculus, conics, asymptotes, cyclic P-V loops, phase
 * regions, and 1st-order ODE slope fields composed on top of SimPlaneSvg.
 * Follows Quill's maths plot rule: crisp flat graph paper, no texture, no
 * glow, closed var(--sim-*) tokens only, ASCII-only source, >= 14px text.
 *
 * Exports:
 *   funcCurveSvg(f, pieces, o)       -> { svg, over }
 *   secantTangentSvg(f, fn, dfn, o)  -> { svg, over, mSec, mTan }
 *   areaUnderCurveSvg(f, o)          -> { svg, over, area }
 *   cyclicLoopSvg(f, pts, o)         -> { svg, over, area }
 *   conicSvg(f, o)                   -> { svg, over, eccentricity, foci }
 *   phaseRegionSvg(f, regions, o)    -> { svg, over }
 *   slopeFieldSvg(f, dydxFn, o)      -> { svg, over }
 */
import { esc } from 'simulations/base/SimUi.js';
import { chip, shade } from './SimSvg.js';
import {
  curveSvg, endDotSvg, lineSvg, pointSvg, fmtCoord,
} from './SimPlaneSvg.js';

const MINUS = '\u2212';
const f1 = (v) => (+v).toFixed(1);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const colOf = (t) => (typeof t === 'number' ? `var(--sim-series-${((Math.max(1, t | 0) - 1) % 8) + 1})` : `var(--sim-${t})`);
const inkOf = (t) => (typeof t === 'number' ? `var(--sim-series-${((Math.max(1, t | 0) - 1) % 8) + 1}-ink, ${colOf(t)})` : colOf(t));
const fmtNum = (v, dp = 2) => {
  if (!Number.isFinite(v)) return 'undef';
  const s = Math.abs(v) < 1e-9 ? '0' : String(+Math.abs(v).toFixed(dp));
  return (v < -1e-9 && s !== '0' ? MINUS : '') + s;
};

let _clipSeq = 0;
function plotClip(f) {
  const id = `sfp-c${++_clipSeq}`;
  const P = f.plot;
  const defs = `<defs><clipPath id="${id}"><rect x="${f1(P.x)}" y="${f1(P.y)}" width="${f1(P.w)}" height="${f1(P.h)}"/></clipPath></defs>`;
  return { id, defs };
}

function frameInfo(f) {
  const x0 = f.x0 ?? f.x?.min ?? 0;
  const x1 = f.x1 ?? f.x?.max ?? 1;
  const y0 = f.y0 ?? f.y?.min ?? 0;
  const y1 = f.y1 ?? f.y?.max ?? 1;
  const ux = f.ux ?? f.plot.w / Math.max(1e-9, x1 - x0);
  const uy = f.uy ?? f.plot.h / Math.max(1e-9, y1 - y0);
  const toPx = f.toPx ?? ((x, y) => ({ x: f.px(x), y: f.py(y) }));
  return { x0, x1, y0, y1, ux, uy, toPx, plot: f.plot, size: f.size ?? 16 };
}

function labelSvg(text, x, y, o = {}) {
  const size = Math.max(14, o.size ?? 15);
  return `<text x="${f1(x)}" y="${f1(y)}" text-anchor="${o.anchor ?? 'middle'}" style="fill:${o.col ?? 'var(--sim-label)'};font-size:${size}px;stroke:var(--sim-bg-surface);stroke-width:4.5;paint-order:stroke;stroke-linejoin:round">${esc(text)}</text>`;
}

function arrowHead(px0, py0, px1, py1, c, size = 11) {
  const L = Math.hypot(px1 - px0, py1 - py0) || 1;
  const ux = (px1 - px0) / L, uy = (py1 - py0) / L;
  const bx = px1 - ux * size, by = py1 - uy * size;
  return `<path d="M${f1(px1)} ${f1(py1)}L${f1(bx - uy * size * 0.5)} ${f1(by + ux * size * 0.5)}L${f1(bx + uy * size * 0.5)} ${f1(by - ux * size * 0.5)}Z" style="fill:${c}"/>`;
}

/**
 * Piecewise curves with vertical/horizontal/oblique dashed asymptotes and open/closed limit holes.
 * pieces: [{ fn, domain: [a, b], openStart?, openEnd?, tone?, dashed?, width?, label?, breaks? }]
 * o: { asymptotes: [{ x?, y?, a?, b?, label?, tone? }], holes: [{ x, y, filled, tone?, label? }], samples = 240 }
 */
export function funcCurveSvg(f, pieces = [], o = {}) {
  const info = frameInfo(f);
  const samples = o.samples ?? 240;
  const P = info.plot;
  let svg = '', over = '';

  // Asymptotes (vertical x=k, horizontal y=c, oblique y=a*x+b)
  for (const asy of o.asymptotes ?? []) {
    const tone = asy.tone ?? 6;
    const c = colOf(tone);
    const dash = asy.dash ?? '10 8';
    if (asy.x != null && asy.x >= info.x0 && asy.x <= info.x1) {
      const px = f.px(asy.x);
      svg += `<line x1="${f1(px)}" y1="${f1(P.y)}" x2="${f1(px)}" y2="${f1(P.y + P.h)}" style="fill:none;stroke:${c};stroke-width:3;stroke-dasharray:${dash};opacity:0.85"/>`;
      if (asy.label) {
        const lx = px + 8 + 48 <= P.x + P.w ? px + 8 : px - 8;
        const anc = lx > px ? 'start' : 'end';
        svg += labelSvg(asy.label, lx, P.y + 20, { col: inkOf(tone), anchor: anc, size: 15 });
      }
    } else if (asy.y != null && asy.y >= info.y0 && asy.y <= info.y1) {
      const py = f.py(asy.y);
      svg += `<line x1="${f1(P.x)}" y1="${f1(py)}" x2="${f1(P.x + P.w)}" y2="${f1(py)}" style="fill:none;stroke:${c};stroke-width:3;stroke-dasharray:${dash};opacity:0.85"/>`;
      if (asy.label) {
        const ly = py - 10 >= P.y + 16 ? py - 10 : py + 20;
        svg += labelSvg(asy.label, P.x + P.w - 8, ly, { col: inkOf(tone), anchor: 'end', size: 15 });
      }
    } else if (asy.a != null && asy.b != null) {
      svg += lineSvg(f, asy.a, asy.b, { tone, width: 3, dash, label: asy.label });
    }
  }

  // Piecewise branches
  const vBreaks = (o.asymptotes ?? []).filter((a) => a.x != null).map((a) => a.x);
  pieces.forEach((p, idx) => {
    if (!p || typeof p.fn !== 'function') return;
    const a = p.domain?.[0] ?? info.x0;
    const b = p.domain?.[1] ?? info.x1;
    const tone = p.tone ?? (idx % 8) + 1;
    const breaks = [...vBreaks, ...(p.breaks ?? [])];
    svg += curveSvg(f, p.fn, {
      from: Math.max(info.x0, a),
      to: Math.min(info.x1, b),
      samples,
      tone,
      width: p.width ?? 4.5,
      dash: p.dashed ? (p.dashed === true ? '10 7' : p.dashed) : undefined,
      breaks,
    });
    if (p.openStart != null) {
      const yA = p.fn(a + 1e-6);
      if (Number.isFinite(yA) && yA >= info.y0 && yA <= info.y1) {
        svg += endDotSvg(f, a, yA, { open: !!p.openStart, tone, r: 6.5 });
      }
    }
    if (p.openEnd != null) {
      const yB = p.fn(b - 1e-6);
      if (Number.isFinite(yB) && yB >= info.y0 && yB <= info.y1) {
        svg += endDotSvg(f, b, yB, { open: !!p.openEnd, tone, r: 6.5 });
      }
    }
    if (p.label) {
      const xm = (Math.max(info.x0, a) + Math.min(info.x1, b)) / 2;
      const ym = p.fn(xm);
      if (Number.isFinite(ym) && ym >= info.y0 && ym <= info.y1) {
        const pt = info.toPx(xm, ym);
        svg += labelSvg(p.label, pt.x, clamp(pt.y - 14, P.y + 18, P.y + P.h - 10), { col: inkOf(tone), size: 15 });
      }
    }
  });

  // Explicit limit holes (open hollow or filled closed)
  for (const h of o.holes ?? []) {
    if (!Number.isFinite(h.x) || !Number.isFinite(h.y)) continue;
    if (h.x < info.x0 || h.x > info.x1 || h.y < info.y0 || h.y > info.y1) continue;
    const tone = h.tone ?? 1;
    svg += endDotSvg(f, h.x, h.y, { open: !h.filled, tone, r: h.r ?? 7 });
    if (h.label) {
      const pt = info.toPx(h.x, h.y);
      svg += labelSvg(h.label, pt.x + 12, pt.y - 10, { col: inkOf(tone), anchor: 'start', size: 15 });
    }
  }
  return { svg, over };
}

/**
 * Secant-to-Tangent live derivative explorer.
 * o: { x0, h = 1, showTriangle = true, showTangent = true, secantTone = 2, tangentTone = 3, pointTone = 1, showCurve = true }
 */
export function secantTangentSvg(f, fn, dfn, o = {}) {
  const info = frameInfo(f);
  const x0 = o.x0 ?? 0;
  const h = o.h ?? 1;
  const y0 = fn(x0);
  const x1 = x0 + h;
  const y1 = fn(x1);
  const mTan = typeof dfn === 'function' ? dfn(x0) : (fn(x0 + 1e-5) - fn(x0 - 1e-5)) / 2e-5;
  const hasSec = Math.abs(h) > 1e-4 && Number.isFinite(y1);
  const mSec = hasSec ? (y1 - y0) / h : mTan;

  const secTone = o.secantTone ?? 2;
  const tanTone = o.tangentTone ?? 3;
  const ptTone = o.pointTone ?? 1;
  let svg = '', over = '';

  if (o.showCurve !== false) {
    svg += curveSvg(f, fn, { tone: o.curveTone ?? 1, width: 4.5 });
  }

  // Tangent line at (x0, y0)
  if (o.showTangent !== false && Number.isFinite(mTan) && Number.isFinite(y0)) {
    svg += lineSvg(f, mTan, y0 - mTan * x0, { tone: tanTone, width: 4 });
  }

  // Secant line through P and Q
  if (hasSec && Number.isFinite(mSec)) {
    svg += lineSvg(f, mSec, y0 - mSec * x0, { tone: secTone, width: 4, dash: '11 7' });
  }

  // Rise / Run right triangle between P(x0, y0) and Q(x1, y1)
  if (o.showTriangle !== false && hasSec && Number.isFinite(y0) && Number.isFinite(y1)) {
    const P0 = info.toPx(x0, y0);
    const C = info.toPx(x1, y0);
    const P1 = info.toPx(x1, y1);
    const c = colOf(secTone);
    const clip = plotClip(f);
    svg += clip.defs + `<g clip-path="url(#${clip.id})">`;
    svg += `<path d="M${f1(P0.x)} ${f1(P0.y)}L${f1(C.x)} ${f1(C.y)}L${f1(P1.x)} ${f1(P1.y)}Z" style="fill:${c};opacity:0.15"/>`;
    svg += `<path d="M${f1(P0.x)} ${f1(P0.y)}L${f1(C.x)} ${f1(C.y)}L${f1(P1.x)} ${f1(P1.y)}" style="fill:none;stroke:${c};stroke-width:3;stroke-linecap:round;stroke-linejoin:round"/>`;
    const sx = Math.sign(P0.x - C.x) || -1, sy = Math.sign(P1.y - C.y) || -1;
    const k = Math.min(10, Math.abs(C.x - P0.x) / 3, Math.abs(P1.y - C.y) / 3);
    if (k > 3) {
      svg += `<path d="M${f1(C.x + sx * k)} ${f1(C.y)}V${f1(C.y + sy * k)}H${f1(C.x)}" style="fill:none;stroke:${c};stroke-width:2"/>`;
    }
    svg += '</g>';
    if (Math.abs(C.x - P0.x) >= 24) {
      const away = y1 >= y0 ? 18 : -10;
      svg += labelSvg(`h = ${fmtNum(h, 2)}`, (P0.x + C.x) / 2, clamp(C.y + away, info.plot.y + 18, info.plot.y + info.plot.h - 8), { col: inkOf(secTone), size: 14 });
    }
    if (Math.abs(P1.y - C.y) >= 22) {
      const side = C.x >= P0.x ? 10 : -10;
      svg += labelSvg(`\u0394y = ${fmtNum(y1 - y0, 2)}`, C.x + side, (C.y + P1.y) / 2 + 5, { col: inkOf(secTone), anchor: side > 0 ? 'start' : 'end', size: 14 });
    }
  }

  // Points P and Q
  if (Number.isFinite(y0) && x0 >= info.x0 && x0 <= info.x1 && y0 >= info.y0 && y0 <= info.y1) {
    svg += pointSvg(f, x0, y0, { tone: ptTone, r: 7, tag: o.pTag ?? 'P', place: 'nw' });
  }
  if (hasSec && x1 >= info.x0 && x1 <= info.x1 && y1 >= info.y0 && y1 <= info.y1) {
    svg += pointSvg(f, x1, y1, { tone: secTone, r: 6.5, tag: o.qTag ?? 'Q', place: 'ne' });
  }

  return { svg, over, mSec, mTan };
}

/**
 * Definite integral / Riemann sum / signed area / area between two curves.
 * o: { fn, fn2, from, to, n = 0, rule: 'exact' | 'left' | 'right' | 'mid' | 'trap', signed = true, tone = 1, negTone = 6, samples = 160, showBounds = true }
 */
export function areaUnderCurveSvg(f, o = {}) {
  const info = frameInfo(f);
  const fn = o.fn;
  const fn2 = o.fn2 ?? (() => 0);
  if (typeof fn !== 'function') return { svg: '', over: '', area: 0 };
  const from = o.from ?? info.x0;
  const to = o.to ?? info.x1;
  if (!(to > from)) return { svg: '', over: '', area: 0 };

  const rule = o.rule ?? (o.n > 0 ? 'left' : 'exact');
  const signed = o.signed !== false;
  const posCol = colOf(o.tone ?? 1);
  const negCol = colOf(o.negTone ?? 6);
  const clip = plotClip(f);
  let body = '', area = 0;

  if (rule === 'exact' || !(o.n > 0)) {
    const N = Math.max(40, o.samples ?? 160);
    const dx = (to - from) / N;
    const xs = [];
    for (let i = 0; i <= N; i++) {
      const x = from + i * dx;
      const y1 = fn(x), y2 = fn2(x);
      if (Number.isFinite(y1) && Number.isFinite(y2)) xs.push({ x, y1, y2, d: y1 - y2 });
    }
    // Split into sign-consistent runs for signed shading
    const runs = [];
    let cur = [];
    for (let i = 0; i < xs.length; i++) {
      const p = xs[i];
      if (!cur.length) { cur.push(p); continue; }
      const prev = cur[cur.length - 1];
      area += ((prev.d + p.d) / 2) * (p.x - prev.x);
      if (signed && ((prev.d > 0 && p.d < 0) || (prev.d < 0 && p.d > 0))) {
        const t = prev.d / (prev.d - p.d);
        const xc = prev.x + t * (p.x - prev.x);
        const yc = prev.y2 + t * (p.y2 - prev.y2);
        const cross = { x: xc, y1: yc, y2: yc, d: 0 };
        cur.push(cross);
        runs.push(cur);
        cur = [cross, p];
      } else {
        cur.push(p);
      }
    }
    if (cur.length > 1) runs.push(cur);

    for (const run of runs) {
      const avg = run.reduce((s, p) => s + p.d, 0) / run.length;
      const c = signed && avg < 0 ? negCol : posCol;
      const top = run.map((p, i) => `${i ? 'L' : 'M'}${f1(f.px(p.x))} ${f1(f.py(p.y1))}`).join('');
      const bot = run.slice().reverse().map((p) => `L${f1(f.px(p.x))} ${f1(f.py(p.y2))}`).join('');
      body += `<path d="${top}${bot}Z" style="fill:${c};fill-opacity:0.28"/>`;
    }
  } else {
    const n = Math.max(1, Math.round(o.n));
    const dx = (to - from) / n;
    for (let i = 0; i < n; i++) {
      const xL = from + i * dx, xR = xL + dx;
      if (rule === 'trap') {
        const y1L = fn(xL), y1R = fn(xR), y2L = fn2(xL), y2R = fn2(xR);
        if (![y1L, y1R, y2L, y2R].every(Number.isFinite)) continue;
        const avg = ((y1L - y2L) + (y1R - y2R)) / 2;
        area += avg * dx;
        const c = signed && avg < 0 ? negCol : posCol;
        const d = `M${f1(f.px(xL))} ${f1(f.py(y1L))}L${f1(f.px(xR))} ${f1(f.py(y1R))}L${f1(f.px(xR))} ${f1(f.py(y2R))}L${f1(f.px(xL))} ${f1(f.py(y2L))}Z`;
        body += `<path d="${d}" style="fill:${c};fill-opacity:0.28;stroke:${c};stroke-width:1.5"/>`;
      } else {
        const xs = rule === 'left' ? xL : rule === 'right' ? xR : (xL + xR) / 2;
        const y1 = fn(xs), y2 = fn2(xs);
        if (!Number.isFinite(y1) || !Number.isFinite(y2)) continue;
        const diff = y1 - y2;
        area += diff * dx;
        const c = signed && diff < 0 ? negCol : posCol;
        const px0 = f.px(xL), px1 = f.px(xR);
        const pyTop = Math.min(f.py(y1), f.py(y2)), pyBot = Math.max(f.py(y1), f.py(y2));
        body += `<rect x="${f1(px0)}" y="${f1(pyTop)}" width="${f1(Math.max(1, px1 - px0))}" height="${f1(Math.max(0.5, pyBot - pyTop))}" style="fill:${c};fill-opacity:0.28;stroke:${c};stroke-width:1.5"/>`;
      }
    }
  }

  let svg = clip.defs + `<g clip-path="url(#${clip.id})">${body}</g>`;
  if (o.showBounds !== false) {
    for (const bx of [from, to]) {
      const y1 = fn(bx), y2 = fn2(bx);
      if (Number.isFinite(y1) && Number.isFinite(y2)) {
        const px = f.px(bx);
        svg += `<line x1="${f1(px)}" y1="${f1(clamp(f.py(y1), info.plot.y, info.plot.y + info.plot.h))}" x2="${f1(px)}" y2="${f1(clamp(f.py(y2), info.plot.y, info.plot.y + info.plot.h))}" style="fill:none;stroke:var(--sim-label-muted);stroke-width:2;stroke-dasharray:6 5"/>`;
      }
    }
  }
  return { svg, over: '', area };
}

/**
 * Closed thermodynamic P-V cyclic loop with CW / CCW directional arrows & work-sign pill.
 * pts: [{ x, y }] (or [[x, y], ...]).
 * o: { direction: 'cw' | 'ccw', showWorkSign = true, tone = 1, arrows = 4, workLabel }
 */
export function cyclicLoopSvg(f, pts = [], o = {}) {
  const list = pts.map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p)).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (list.length < 3) return { svg: '', over: '', area: 0 };

  const direction = o.direction ?? 'cw';
  // Shoelace area in data coords (positive for CCW mathematically, CW gives negative -> work W = +Area for CW)
  let signedData = 0, cx = 0, cy = 0;
  for (let i = 0; i < list.length; i++) {
    const a = list[i], b = list[(i + 1) % list.length];
    signedData += a.x * b.y - b.x * a.y;
    cx += a.x; cy += a.y;
  }
  const absArea = Math.abs(signedData) / 2;
  const workSign = direction === 'cw' ? 1 : -1;
  const area = workSign * absArea;
  cx /= list.length; cy /= list.length;

  // Order pixel points to match requested direction on screen (screen y goes downward, so CW in data is CW on screen)
  const pxPts = list.map((p) => ({ x: f.px(p.x), y: f.py(p.y) }));
  // Screen shoelace: > 0 means clockwise in screen coords (since +y is down)
  let screenArea = 0;
  for (let i = 0; i < pxPts.length; i++) {
    const a = pxPts[i], b = pxPts[(i + 1) % pxPts.length];
    screenArea += (b.x - a.x) * (b.y + a.y);
  }
  // In screen coords (y down): screenArea < 0 is CW, screenArea > 0 is CCW
  const isScreenCW = screenArea < 0;
  const ordered = (direction === 'cw') === isScreenCW ? pxPts : pxPts.slice().reverse();

  const tone = o.tone ?? (direction === 'cw' ? 'good' : 'bad');
  const c = colOf(tone);
  const clip = plotClip(f);
  const d = ordered.map((p, i) => `${i ? 'L' : 'M'}${f1(p.x)} ${f1(p.y)}`).join('') + 'Z';
  let body = `<path d="${d}" style="fill:${c};fill-opacity:0.22;stroke:${c};stroke-width:4;stroke-linejoin:round"/>`;

  // Place directional arrowheads evenly along perimeter
  const nArrows = Math.max(1, o.arrows ?? 4);
  const segLens = [];
  let perim = 0;
  for (let i = 0; i < ordered.length; i++) {
    const a = ordered[i], b = ordered[(i + 1) % ordered.length];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    segLens.push(L);
    perim += L;
  }
  for (let k = 0; k < nArrows; k++) {
    const target = ((k + 0.5) / nArrows) * perim;
    let acc = 0;
    for (let i = 0; i < ordered.length; i++) {
      if (acc + segLens[i] >= target && segLens[i] > 1e-3) {
        const a = ordered[i], b = ordered[(i + 1) % ordered.length];
        const t = (target - acc) / segLens[i];
        const mx = a.x + (b.x - a.x) * t, my = a.y + (b.y - a.y) * t;
        body += arrowHead(a.x, a.y, mx, my, c, 12);
        break;
      }
      acc += segLens[i];
    }
  }

  const svg = clip.defs + `<g clip-path="url(#${clip.id})">${body}</g>`;
  let over = '';
  if (o.showWorkSign !== false) {
    const lbl = o.workLabel ?? (direction === 'cw' ? 'W > 0 (CW)' : 'W < 0 (CCW)');
    over += chip(lbl, f.px(cx), f.py(cy), { tone, size: 'sm' });
  }
  return { svg, over, area };
}

/**
 * Conic sections: exact parametric curves clipped to the plot, with foci, directrix, and asymptotes.
 * o: { kind: 'circle' | 'parabola' | 'ellipse' | 'hyperbola', center: [h, k], a, b, orient: 'x' | 'y', showFoci, showDirectrix, showAsymptotes, tone = 1, auxTone = 6 }
 */
export function conicSvg(f, o = {}) {
  const info = frameInfo(f);
  const kind = o.kind ?? 'ellipse';
  const [h, k] = o.center ?? [0, 0];
  const a = Math.abs(o.a ?? 3) || 1;
  const b = Math.abs(o.b ?? (kind === 'circle' ? a : 2)) || 1;
  const orient = o.orient ?? 'x';
  const tone = o.tone ?? 1;
  const auxTone = o.auxTone ?? 6;
  const c = colOf(tone);
  const ac = colOf(auxTone);
  const clip = plotClip(f);
  const P = info.plot;

  let body = '', over = '';
  let eccentricity = 0;
  const foci = [];
  const directrices = [];
  const asymptotes = [];

  const polyPath = (pts, closed = false) => {
    if (pts.length < 2) return '';
    return pts.map((q, i) => `${i ? 'L' : 'M'}${f1(f.px(q.x))} ${f1(f.py(q.y))}`).join('') + (closed ? 'Z' : '');
  };

  if (kind === 'circle') {
    eccentricity = 0;
    const N = 160;
    const pts = Array.from({ length: N }, (_, i) => {
      const t = (i / N) * Math.PI * 2;
      return { x: h + a * Math.cos(t), y: k + a * Math.sin(t) };
    });
    body += `<path d="${polyPath(pts, true)}" style="fill:${c};fill-opacity:0.08;stroke:${c};stroke-width:4.5"/>`;
    foci.push({ x: h, y: k, label: 'C' });
  } else if (kind === 'ellipse') {
    const rx = orient === 'x' ? a : b;
    const ry = orient === 'x' ? b : a;
    const maj = Math.max(rx, ry), minAx = Math.min(rx, ry);
    const cf = Math.sqrt(Math.max(0, maj * maj - minAx * minAx));
    eccentricity = cf / maj;
    const N = 180;
    const pts = Array.from({ length: N }, (_, i) => {
      const t = (i / N) * Math.PI * 2;
      return { x: h + rx * Math.cos(t), y: k + ry * Math.sin(t) };
    });
    body += `<path d="${polyPath(pts, true)}" style="fill:${c};fill-opacity:0.08;stroke:${c};stroke-width:4.5"/>`;
    if (rx >= ry) {
      foci.push({ x: h - cf, y: k, label: 'F\u2081' }, { x: h + cf, y: k, label: 'F\u2082' });
      if (eccentricity > 1e-4) directrices.push({ x: h - maj / eccentricity }, { x: h + maj / eccentricity });
    } else {
      foci.push({ x: h, y: k - cf, label: 'F\u2081' }, { x: h, y: k + cf, label: 'F\u2082' });
      if (eccentricity > 1e-4) directrices.push({ y: k - maj / eccentricity }, { y: k + maj / eccentricity });
    }
  } else if (kind === 'parabola') {
    eccentricity = 1;
    const p = o.a ?? 1.5;
    const N = 180;
    const pts = [];
    if (orient === 'x') {
      const ySpan = Math.max(Math.abs(info.y0 - k), Math.abs(info.y1 - k)) * 1.2 + 2;
      for (let i = 0; i <= N; i++) {
        const y = k - ySpan + (2 * ySpan * i) / N;
        const x = h + ((y - k) * (y - k)) / (4 * p);
        pts.push({ x, y });
      }
      foci.push({ x: h + p, y: k, label: 'F' });
      directrices.push({ x: h - p });
    } else {
      const xSpan = Math.max(Math.abs(info.x0 - h), Math.abs(info.x1 - h)) * 1.2 + 2;
      for (let i = 0; i <= N; i++) {
        const x = h - xSpan + (2 * xSpan * i) / N;
        const y = k + ((x - h) * (x - h)) / (4 * p);
        pts.push({ x, y });
      }
      foci.push({ x: h, y: k + p, label: 'F' });
      directrices.push({ y: k - p });
    }
    body += `<path d="${polyPath(pts, false)}" style="fill:none;stroke:${c};stroke-width:4.5;stroke-linecap:round"/>`;
  } else if (kind === 'hyperbola') {
    const cf = Math.hypot(a, b);
    eccentricity = cf / a;
    const tMax = 2.8, N = 120;
    for (const sgn of [-1, 1]) {
      const pts = [];
      for (let i = 0; i <= N; i++) {
        const t = -tMax + (2 * tMax * i) / N;
        if (orient === 'x') {
          pts.push({ x: h + sgn * a * Math.cosh(t), y: k + b * Math.sinh(t) });
        } else {
          pts.push({ x: h + b * Math.sinh(t), y: k + sgn * a * Math.cosh(t) });
        }
      }
      body += `<path d="${polyPath(pts, false)}" style="fill:none;stroke:${c};stroke-width:4.5;stroke-linecap:round"/>`;
    }
    if (orient === 'x') {
      foci.push({ x: h - cf, y: k, label: 'F\u2081' }, { x: h + cf, y: k, label: 'F\u2082' });
      directrices.push({ x: h - a / eccentricity }, { x: h + a / eccentricity });
      const m = b / a;
      asymptotes.push({ a: m, b: k - m * h }, { a: -m, b: k + m * h });
    } else {
      foci.push({ x: h, y: k - cf, label: 'F\u2081' }, { x: h, y: k + cf, label: 'F\u2082' });
      directrices.push({ y: k - a / eccentricity }, { y: k + a / eccentricity });
      const m = a / b;
      asymptotes.push({ a: m, b: k - m * h }, { a: -m, b: k + m * h });
    }
  }

  let auxSvg = '';
  if (o.showAsymptotes && asymptotes.length) {
    for (const ln of asymptotes) {
      auxSvg += lineSvg(f, ln.a, ln.b, { tone: auxTone, width: 2.5, dash: '9 7' });
    }
  }
  if (o.showDirectrix && directrices.length) {
    for (const dir of directrices) {
      if (dir.x != null && dir.x >= info.x0 && dir.x <= info.x1) {
        const px = f.px(dir.x);
        auxSvg += `<line x1="${f1(px)}" y1="${f1(P.y)}" x2="${f1(px)}" y2="${f1(P.y + P.h)}" style="fill:none;stroke:${ac};stroke-width:2.5;stroke-dasharray:8 6;opacity:0.85"/>`;
      } else if (dir.y != null && dir.y >= info.y0 && dir.y <= info.y1) {
        const py = f.py(dir.y);
        auxSvg += `<line x1="${f1(P.x)}" y1="${f1(py)}" x2="${f1(P.x + P.w)}" y2="${f1(py)}" style="fill:none;stroke:${ac};stroke-width:2.5;stroke-dasharray:8 6;opacity:0.85"/>`;
      }
    }
  }
  let fociSvg = '';
  if (o.showFoci !== false) {
    for (const fp of foci) {
      if (fp.x >= info.x0 && fp.x <= info.x1 && fp.y >= info.y0 && fp.y <= info.y1) {
        const p = info.toPx(fp.x, fp.y);
        fociSvg += `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="6" style="fill:${ac};stroke:var(--sim-bg-surface);stroke-width:2.5"/>`;
        fociSvg += labelSvg(fp.label, p.x, p.y - 12, { col: inkOf(auxTone), size: 15 });
      }
    }
  }
  const svg = clip.defs + auxSvg + `<g clip-path="url(#${clip.id})">${body}</g>` + fociSvg;
  return { svg, over, eccentricity, foci };
}

/**
 * Phase / tail shading (normal distribution tails, P-T phase diagrams, stability regions)
 * with triple/critical/point markers.
 * regions: [{ pts: [{ x, y }], tone, opacity?, label?, labelAt?: [x, y] }]
 * o: { markers: [{ x, y, label, kind: 'triple' | 'critical' | 'point', tone? }], curves: [{ pts, tone?, dash?, width? }] }
 */
export function phaseRegionSvg(f, regions = [], o = {}) {
  const info = frameInfo(f);
  const clip = plotClip(f);
  let body = '', labels = '', over = '';

  for (const reg of regions) {
    const pts = (reg.pts ?? []).map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p));
    if (pts.length < 3) continue;
    const c = colOf(reg.tone ?? 1);
    const op = reg.opacity ?? 0.22;
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${f1(f.px(p.x))} ${f1(f.py(p.y))}`).join('') + 'Z';
    body += `<path d="${d}" style="fill:${c};fill-opacity:${op}"/>`;
    if (reg.label) {
      const cx = reg.labelAt ? reg.labelAt[0] : pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const cy = reg.labelAt ? reg.labelAt[1] : pts.reduce((s, p) => s + p.y, 0) / pts.length;
      labels += labelSvg(reg.label, f.px(cx), f.py(cy) + 5, { col: inkOf(reg.tone ?? 1), size: 16 });
    }
  }

  for (const cv of o.curves ?? []) {
    const pts = (cv.pts ?? []).map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p));
    if (pts.length < 2) continue;
    const c = colOf(cv.tone ?? 'label');
    const dash = cv.dash ? `;stroke-dasharray:${cv.dash === true ? '8 6' : cv.dash}` : '';
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${f1(f.px(p.x))} ${f1(f.py(p.y))}`).join('');
    body += `<path d="${d}" style="fill:none;stroke:${c};stroke-width:${cv.width ?? 3.5};stroke-linecap:round${dash}"/>`;
  }

  let markSvg = '';
  for (const m of o.markers ?? []) {
    if (!Number.isFinite(m.x) || !Number.isFinite(m.y)) continue;
    const p = info.toPx(m.x, m.y);
    const tone = m.tone ?? (m.kind === 'triple' ? 'accent' : m.kind === 'critical' ? 6 : 1);
    const c = colOf(tone);
    if (m.kind === 'triple' || m.kind === 'critical') {
      markSvg += `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="11" style="fill:none;stroke:${c};stroke-width:2.5;opacity:0.75"/>`;
      markSvg += `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="6" style="fill:${c};stroke:var(--sim-bg-surface);stroke-width:2"/>`;
    } else {
      markSvg += `<circle cx="${f1(p.x)}" cy="${f1(p.y)}" r="6" style="fill:${c};stroke:${shade(c, 58)};stroke-width:2"/>`;
    }
    if (m.label) {
      markSvg += labelSvg(m.label, p.x + 12, p.y - 10, { col: inkOf(tone), anchor: 'start', size: 15 });
    }
  }

  const svg = clip.defs + `<g clip-path="url(#${clip.id})">${body}</g>` + labels + markSvg;
  return { svg, over };
}

/**
 * 1st-order ODE slope / direction field dy/dx = dydxFn(x, y) + optional RK4 particular solution curve.
 * o: { nx = 14, ny = 10, solutionFrom?: [x0, y0], tone = 5, solTone = 1, segLen = 0.55, steps = 160 }
 */
export function slopeFieldSvg(f, dydxFn, o = {}) {
  if (typeof dydxFn !== 'function') return { svg: '', over: '' };
  const info = frameInfo(f);
  const nx = Math.max(4, o.nx ?? 14);
  const ny = Math.max(4, o.ny ?? 10);
  const c = colOf(o.tone ?? 5);
  const clip = plotClip(f);
  const stepX = (info.x1 - info.x0) / nx;
  const stepY = (info.y1 - info.y0) / ny;
  const halfPx = Math.min(stepX * info.ux, stepY * info.uy) * (o.segLen ?? 0.55) * 0.5;

  let ticksD = '';
  for (let i = 0; i <= nx; i++) {
    const x = info.x0 + (i + 0.5) * stepX;
    if (x > info.x1 - stepX * 0.15) continue;
    for (let j = 0; j <= ny; j++) {
      const y = info.y0 + (j + 0.5) * stepY;
      if (y > info.y1 - stepY * 0.15) continue;
      const m = dydxFn(x, y);
      if (!Number.isFinite(m)) continue;
      // Convert data slope dy/dx into pixel direction vector (dxPx, dyPx)
      const vx = info.ux, vy = -m * info.uy;
      const L = Math.hypot(vx, vy) || 1;
      const dx = (vx / L) * halfPx, dy = (vy / L) * halfPx;
      const cx = f.px(x), cy = f.py(y);
      ticksD += `M${f1(cx - dx)} ${f1(cy - dy)}L${f1(cx + dx)} ${f1(cy + dy)}`;
    }
  }
  let body = `<path d="${ticksD}" style="fill:none;stroke:${c};stroke-width:2.2;stroke-linecap:round;opacity:0.75"/>`;

  let initSvg = '';
  if (Array.isArray(o.solutionFrom) && o.solutionFrom.length >= 2) {
    const [xStart, yStart] = o.solutionFrom;
    const solTone = o.solTone ?? 1;
    const sc = colOf(solTone);
    const steps = o.steps ?? 160;
    const span = info.x1 - info.x0;
    const hStep = span / steps;
    const yMargin = (info.y1 - info.y0) * 1.5;

    const integrate = (dir) => {
      const pts = [{ x: xStart, y: yStart }];
      let x = xStart, y = yStart;
      const h = dir * hStep;
      for (let k = 0; k < steps * 1.2; k++) {
        if ((dir > 0 && x >= info.x1) || (dir < 0 && x <= info.x0)) break;
        const k1 = dydxFn(x, y);
        const k2 = dydxFn(x + h / 2, y + (h * k1) / 2);
        const k3 = dydxFn(x + h / 2, y + (h * k2) / 2);
        const k4 = dydxFn(x + h, y + h * k3);
        const dy = (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
        if (!Number.isFinite(dy)) break;
        x += h;
        y += dy;
        if (y < info.y0 - yMargin || y > info.y1 + yMargin) break;
        pts.push({ x, y });
      }
      return pts;
    };

    const left = integrate(-1).reverse();
    const right = integrate(1);
    const all = [...left, ...right.slice(1)];
    if (all.length >= 2) {
      const d = all.map((p, i) => `${i ? 'L' : 'M'}${f1(f.px(p.x))} ${f1(f.py(p.y))}`).join('');
      body += `<path d="${d}" style="fill:none;stroke:${sc};stroke-width:4.5;stroke-linecap:round;stroke-linejoin:round"/>`;
    }
    if (xStart >= info.x0 && xStart <= info.x1 && yStart >= info.y0 && yStart <= info.y1) {
      initSvg = pointSvg(f, xStart, yStart, {
        tone: solTone, r: 7, tag: o.initTag ?? `(${fmtCoord(xStart)}, ${fmtCoord(yStart)})`,
      });
    }
  }

  const svg = clip.defs + `<g clip-path="url(#${clip.id})">${body}</g>` + initSvg;
  return { svg, over: '' };
}
