/**
 * SimChart - animated charts as SVG in the DOM (SimSvg stage). Bars grow in,
 * traces draw on, chips pop: all CSS, no frame loop. Lay out for the stage's
 * real width (portrait = its own layout); text is never scaled down. Static
 * charts with no interaction belong in the `graph` JSON field, not a scene.
 *
 *   const f = chartFrame({ rect, x: { min, max, ticks, label, cats, fmt }, y: { min, max, ticks, label, fmt } });
 *   f.px(v) f.py(v) f.vx(px) f.vy(py) f.band(i) -> { x, w }
 *   const T = timeAxis({ from, to, bin: 'day' | 'week', weekStart, want })   dates on x: chartFrame({ x: { ...T, label } })
 *   T.bins(dates) -> histogramSvg bins (empty bins kept); T.x(date) -> a trace point's x; dayNumber(d), dayText(n, { year, month })
 *   axesSvg(f, { grid, panel })                     -> { svg, over }  panel, grid, tick labels, axis titles
 *   barsSvg(f, bars, { grow, labels, width, fmt })  -> { svg, over }  bars [{ x (cat index | value), v | vs: [..], tone, tones, text }]
 *   traceSvg(f, pts, { tone, target, targetText, end, draw, width }) -> { svg, over }  pts [{ x, y }]
 *   histogramSvg(f, bins, { tone, grow })            bins [{ x0, x1, n, tone }]
 *   pieSvg(rect, parts, { donut, labels })           parts [{ v, tone, text }]
 *   hemicycleSeats(n, rect) -> [{ x, y, r }]         seat centres, left to right
 *   hemicycleSvg(rect, { seats, groups, majority, label })   groups [{ n, tone }]
 *   dotsSvg(rect, { n, hi, tone, hiTone, cols })    a population, first `hi` (or a Set) highlighted
 *   tallySvg(x, y, n, { size, tone })               tally marks in fives
 *   barsHtml(rows, { max, unit, fmt, rule }) -> html plain DOM bars for a board (rows [{ label, v, tone, key, text }]);
 *                                                    rule: thin editorial rows; tone may be a token name ('annot');
 *                                                    key -> data-bar for SimPanel setBar; text overrides the value;
 *                                                    base: bars from a baseline both ways (+ min, max, log, ticks,
 *                                                    baseLabel, ends); SimPanel setBaseBar moves one. barPos(v, o)
 *   CHART_CSS                                        overlay CSS (the hemicycle count)
 * Tones: series numbers 1..8 or 'accent' | 'good' | 'bad' | 'warning' | 'label'.
 */
import { esc } from 'simulations/base/SimUi.js';
import { fmtNum } from './SimText.js';
import { tone as T, chip, fill, stroke, shade, glossOf, cushionCircle, panelSvg } from './SimSvg.js';
import { lookOf } from './lookProfile.js';

const col = (t) => (typeof t === 'number' ? T(t) : `var(--sim-${t})`);

import {
  chartFrame, niceTicks, piTicks, logTicks, timeAxis, dayNumber, dayText,
  densityHistogramSpec, ogiveSpec, boxplotSpec, scatterStats,
} from './SimChartSpec.js';
export {
  chartFrame, niceTicks, piTicks, logTicks, timeAxis, dayNumber, dayText,
  densityHistogramSpec, ogiveSpec, boxplotSpec, scatterStats,
};

const num = (v) => fmtNum(v, { dp: Math.abs(v) < 1 && v !== 0 ? 2 : 0 });

// An x tick label centred under its tick, unless that would push it past the panel edge:
// then it is anchored to the edge instead (end ticks with wide labels, e.g. dates or 1,000).
// Width is estimated at 15px bold text (generous); the anchor keeps the outer edge exact whatever the font.
const emOf = (ch) => (/[0-9]/.test(ch) ? 0.58 : /[A-Z]/.test(ch) ? 0.68 : /[a-z]/.test(ch) ? 0.54 : /[ .,:;'|!]/.test(ch) ? 0.3 : 0.6);
function xLabelAt(x, text, r, pad = 6) {
  const hw = [...text].reduce((s, ch) => s + emOf(ch), 0) * 15 / 2;
  if (x + hw > r.x + r.w - pad) return (y) => `x="${Math.min(x + hw, r.x + r.w - pad)}" y="${y}" text-anchor="end"`;
  if (x - hw < r.x + pad) return (y) => `x="${Math.max(x - hw, r.x + pad)}" y="${y}" text-anchor="start"`;
  return (y) => `x="${x}" y="${y}" text-anchor="middle"`;
}

/** Panel card, grid, tick labels, baseline, axis titles, optional y2 right axis. @opts grid, panel */
export function axesSvg(f, o = {}) {
  const p = f.plot, r = f.rect, L = lookOf();
  let svg = '';
  if (o.panel !== false) svg += panelSvg(r);
  const fy = f.y.fmt ?? num, fx = f.x.fmt ?? num;
  if (f.y.cats) {
    const ny = f.y.cats.length || 1;
    const step = p.h / ny;
    f.y.cats.forEach((cat, i) => {
      const y = p.y + (i + 0.5) * step;
      if (o.grid !== false) svg += `<rect x="${p.x}" y="${y - 1}" width="${p.w}" height="2" ${fill('var(--sim-stroke)', 'opacity:0.25')}/>`;
      svg += `<text x="${p.x - 10}" y="${y + 5}" text-anchor="end" style="fill:var(--sim-label);font-size:15px">${esc(cat)}</text>`;
    });
  } else {
    let lastY = Infinity;
    for (const v of [...f.yticks].sort((a, b) => b - a)) {
      const y = f.py(v);
      if (o.grid !== false) svg += `<rect x="${p.x}" y="${y - 1}" width="${p.w}" height="2" ${fill('var(--sim-stroke)', 'opacity:0.35')}/>`;
      if (Math.abs(lastY - y) < 18) continue;
      lastY = y;
      svg += `<text x="${p.x - 10}" y="${y + 5}" text-anchor="end" style="fill:var(--sim-label-muted);font-size:15px">${esc(fy(v))}</text>`;
    }
  }
  if (f.x.cats) f.x.cats.forEach((cat, i) => {
    const op = typeof o.xCatOpacity === 'function' ? o.xCatOpacity(i) : 1;
    svg += `<text ${xLabelAt(f.px(i), String(cat), r)(p.y + p.h + 24)} style="fill:var(--sim-label);font-size:15px${op < 1 ? `;opacity:${op}` : ''}">${esc(cat)}</text>`;
  });
  else {
    let lastX = -Infinity;
    for (const v of f.xticks) {
      const x = f.px(v);
      if (o.grid !== false) svg += `<rect x="${x - 1}" y="${p.y}" width="2" height="${p.h}" ${fill('var(--sim-stroke)', 'opacity:0.25')}/>`;
      const txt = String(fx(v));
      const hw = [...txt].reduce((s, ch) => s + emOf(ch), 0) * 15 / 2;
      if (x - hw < lastX + 6) continue;
      lastX = x + hw;
      svg += `<text ${xLabelAt(x, txt, r)(p.y + p.h + 24)} style="fill:var(--sim-label-muted);font-size:15px">${esc(txt)}</text>`;
    }
  }
  if (f.y2 && f.py2) {
    const fy2 = f.y2.fmt ?? num;
    const c2 = f.y2.tone != null ? col(f.y2.tone) : 'var(--sim-label-muted)';
    svg += `<rect x="${p.x + p.w - 1}" y="${p.y}" width="2" height="${p.h}" ${fill(c2, 'opacity:0.55')}/>`;
    let lastY2 = Infinity;
    for (const v of [...(f.y2ticks ?? [])].sort((a, b) => b - a)) {
      const y = f.py2(v);
      if (Math.abs(lastY2 - y) < 18) continue;
      lastY2 = y;
      svg += `<line x1="${p.x + p.w}" y1="${y.toFixed(1)}" x2="${p.x + p.w + 5}" y2="${y.toFixed(1)}" ${stroke(c2, 2)}/>`;
      svg += `<text x="${p.x + p.w + 9}" y="${(y + 5).toFixed(1)}" text-anchor="start" style="fill:${c2};font-size:15px">${esc(fy2(v))}</text>`;
    }
    if (f.y2.label) {
      svg += `<text transform="translate(${(r.x + r.w - 12).toFixed(1)} ${(p.y + p.h / 2).toFixed(1)}) rotate(90)" text-anchor="middle" style="fill:${c2};font-size:15px">${esc(f.y2.label)}</text>`;
    }
  }
  svg += `<rect x="${p.x - 2}" y="${p.y + p.h - 2 * L.rim}" width="${p.w + 4}" height="${5 * L.rim}" rx="${2.5 * L.rim}" ${fill('var(--sim-label)')}/>`;
  if (f.x.label) svg += `<text x="${p.x + p.w / 2}" y="${r.y + r.h - 10}" text-anchor="middle" style="fill:var(--sim-label);font-size:15px">${esc(f.x.label)}</text>`;
  if (f.y.label) svg += `<text transform="translate(${r.x + 22} ${p.y + p.h / 2}) rotate(-90)" text-anchor="middle" style="fill:var(--sim-label);font-size:15px">${esc(f.y.label)}</text>`;
  return { svg, over: '' };
}

// A bar: rounded top (or bottom when down), a cushion down its right side (look lip; flat at 0), a gloss stripe.
function bar(x, y, w, h, c, cls = '', style = '', down = false) {
  if (h <= 0.5 || w <= 0.5) return '';
  const L = lookOf();
  const r = Math.min(10 * L.radius, w / 2, h);
  const d = down
    ? `M${x} ${y}V${y + h - r}Q${x} ${y + h} ${x + r} ${y + h}H${x + w - r}Q${x + w} ${y + h} ${x + w} ${y + h - r}V${y}Z`
    : `M${x} ${y + h}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h}Z`;
  const cw = Math.max(4, w * 0.16);
  return `<g class="${cls}" style="${style}">`
    + (L.lip ? `<path d="${d}" ${fill(shade(c, 72))}/><path d="${d}" ${fill(c, `clip-path:inset(0 ${cw}px 0 0)`)}/>` : `<path d="${d}" ${fill(c)}/>`)
    + (L.gloss && w >= 12 ? `<rect x="${x + Math.max(3, w * 0.12)}" y="${y + 4}" width="${Math.max(3, w * 0.12)}" height="${Math.max(0, h - 8)}" rx="2" ${fill(glossOf(c, 45), `opacity:${0.55 * L.gloss}`)}/>` : '') + '</g>';
}

// Horizontal bar: rounded outer end (right when dir >= 0, left when dir < 0), bottom lip cushion.
function hbar(x, y, w, h, c, dir = 1, cls = '', style = '') {
  if (w <= 0.5 || h <= 0.5) return '';
  const L = lookOf();
  const r = Math.min(10 * L.radius, h / 2, w);
  const d = dir >= 0
    ? `M${x} ${y}H${x + w - r}Q${x + w} ${y} ${x + w} ${y + r}V${y + h - r}Q${x + w} ${y + h} ${x + w - r} ${y + h}H${x}Z`
    : `M${x + w} ${y}H${x + r}Q${x} ${y} ${x} ${y + r}V${y + h - r}Q${x} ${y + h} ${x + r} ${y + h}H${x + w}Z`;
  const ch = Math.max(3, h * 0.18);
  return `<g class="${cls}" style="${style}">`
    + (L.lip ? `<path d="${d}" ${fill(shade(c, 72))}/><path d="${d}" ${fill(c, `clip-path:inset(0 0 ${ch}px 0)`)}/>` : `<path d="${d}" ${fill(c)}/>`)
    + (L.gloss && h >= 12 ? `<rect x="${x + 4}" y="${y + Math.max(2, h * 0.12)}" width="${Math.max(0, w - 8)}" height="${Math.max(2, h * 0.14)}" rx="2" ${fill(glossOf(c, 45), `opacity:${0.5 * L.gloss}`)}/>` : '') + '</g>';
}

function legendSvg(f, legend) {
  if (!Array.isArray(legend) || !legend.length) return '';
  const p = f.plot;
  let x = p.x + p.w - 4;
  const y = p.y + 12;
  let svg = '';
  for (let i = legend.length - 1; i >= 0; i--) {
    const it = legend[i];
    const lbl = String(it.label ?? '');
    const tw = [...lbl].reduce((s, ch) => s + emOf(ch), 0) * 14;
    x -= tw + 22;
    svg += `<rect x="${x.toFixed(1)}" y="${(y - 10).toFixed(1)}" width="12" height="12" rx="3" ${fill(col(it.tone ?? i + 1))}/>`;
    svg += `<text x="${(x + 16).toFixed(1)}" y="${(y + 1).toFixed(1)}" text-anchor="start" style="fill:var(--sim-label);font-size:14px">${esc(lbl)}</text>`;
    x -= 10;
  }
  return svg;
}

/**
 * Bars: single, grouped, stacked or diverging; vertical or horizontal.
 * @opts mode ('single' | 'grouped' | 'stacked' | 'diverging'), orient ('vertical' | 'horizontal'), grow, labels, width, fmt, legend
 */
export function barsSvg(f, bars, o = {}) {
  const fmt = o.fmt ?? ((v) => fmtNum(v));
  const mode = o.mode ?? (bars.some((b) => Array.isArray(b.vs)) ? 'stacked' : 'single');
  const orient = o.orient ?? 'vertical';
  let svg = '', over = '';

  if (orient === 'horizontal') {
    const baseVal = mode === 'diverging' ? 0 : Math.max(f.x.min ?? 0, 0);
    const base = f.px(baseVal);
    const nRows = f.y.cats?.length ?? Math.max(1, bars.length);
    const rowH = f.plot.h / nRows;
    if (mode === 'diverging' && f.x.min < 0 && f.x.max > 0) {
      svg += `<line x1="${base.toFixed(1)}" y1="${f.plot.y}" x2="${base.toFixed(1)}" y2="${f.plot.y + f.plot.h}" ${stroke('var(--sim-label)', 2.5)}/>`;
    }
    bars.forEach((b, i) => {
      const idx = b.y ?? b.x ?? i;
      const bandY = f.plot.y + idx * rowH;
      const hTotal = rowH * (o.width ?? 0.62);
      const y0 = bandY + (rowH - hTotal) / 2;
      const vals = b.vs ?? [b.v];
      if (mode === 'grouped' && vals.length > 1) {
        const gap = Math.min(4, hTotal * 0.08);
        const subH = (hTotal - gap * (vals.length - 1)) / vals.length;
        vals.forEach((v, j) => {
          const x1 = f.px(v), xL = Math.min(base, x1), w = Math.abs(x1 - base);
          const y = y0 + j * (subH + gap);
          svg += hbar(xL, y, w, subH, col(b.tones?.[j] ?? b.tone ?? j + 1), v >= baseVal ? 1 : -1, '', '');
          if (o.labels !== false && o.labels === 'all') {
            over += chip(fmt(v), v >= baseVal ? xL + w + 22 : xL - 22, y + subH / 2, { tone: b.tones?.[j] ?? b.tone ?? j + 1, size: 'sm' });
          }
        });
      } else {
        let posX = base, negX = base;
        vals.forEach((v, j) => {
          const dv = f.px(baseVal + v) - base;
          const c = col(b.tones?.[j] ?? b.tone ?? 1);
          if (dv >= 0) {
            svg += hbar(posX, y0, dv, hTotal, c, 1, '', '');
            posX += dv;
          } else {
            svg += hbar(negX + dv, y0, -dv, hTotal, c, -1, '', '');
            negX += dv;
          }
        });
        const total = vals.reduce((s, v) => s + v, 0);
        if (o.labels !== false) {
          const lx = total >= 0 ? posX + 24 : negX - 24;
          over += chip(b.text ?? fmt(total), lx, y0 + hTotal / 2, { tone: b.tone ?? 1, size: 'sm' });
        }
      }
    });
    if (o.legend) svg += legendSvg(f, o.legend);
    return { svg, over };
  }

  // Vertical bars
  const baseVal = mode === 'diverging' ? 0 : Math.max(f.y.min, 0);
  const base = f.py(baseVal);
  if (mode === 'diverging' && f.y.min < 0 && f.y.max > 0) {
    svg += `<line x1="${f.plot.x}" y1="${base.toFixed(1)}" x2="${f.plot.x + f.plot.w}" y2="${base.toFixed(1)}" ${stroke('var(--sim-label)', 2.5)}/>`;
  }
  bars.forEach((b, i) => {
    const band = f.x.cats ? f.band(b.x) : { x: f.px(b.x) - 20, w: 40 };
    const w = band.w * (o.width ?? 0.62), x = band.x + (band.w - w) / 2;
    const vals = b.vs ?? [b.v];
    if (mode === 'grouped' && vals.length > 1) {
      const gap = Math.min(5, w * 0.08);
      const subW = (w - gap * (vals.length - 1)) / vals.length;
      vals.forEach((v, j) => {
        const yv = f.py(v), yTop = Math.min(base, yv), h = Math.abs(base - yv);
        const sx = x + j * (subW + gap);
        const t = b.tones?.[j] ?? b.tone ?? j + 1;
        svg += bar(sx, yTop, subW, h, col(t), o.grow ? 'sv-grow' : '', `--d:${(i * 0.08 + j * 0.06).toFixed(2)}s`, v < baseVal);
        if (o.labels !== false) {
          over += chip(fmt(v), sx + subW / 2, v < baseVal ? yTop + h + 16 : yTop - 16, { tone: t, size: 'sm', cls: o.grow ? 'sv-pop' : '', delay: o.grow ? 0.45 + i * 0.08 : undefined });
        }
      });
    } else {
      let topPos = base, botNeg = base;
      const opStyle = b.opacity != null && b.opacity < 1 ? `;opacity:${b.opacity}` : '';
      vals.forEach((v, j) => {
        const dh = base - f.py(baseVal + v);
        const t = b.tones?.[j] ?? b.tone ?? 1;
        if (dh >= 0) {
          svg += bar(x, topPos - dh, w, dh, col(t), o.grow ? 'sv-grow' : '', `--d:${(i * 0.08 + j * 0.2).toFixed(2)}s${opStyle}`, false);
          topPos -= dh;
        } else {
          svg += bar(x, botNeg, w, -dh, col(t), o.grow ? 'sv-grow' : '', `--d:${(i * 0.08 + j * 0.2).toFixed(2)}s${opStyle}`, true);
          botNeg -= dh;
        }
      });
      const total = vals.reduce((s, v) => s + v, 0);
      if (o.labels !== false) {
        const ly = total >= 0 ? topPos - 18 : botNeg + 18;
        over += chip(b.text ?? fmt(total), x + w / 2, ly, { tone: b.tone ?? 1, size: 'sm', cls: o.grow ? 'sv-pop' : '', delay: o.grow ? 0.45 + i * 0.08 : undefined });
      }
    }
  });
  if (o.legend) svg += legendSvg(f, o.legend);
  return { svg, over };
}

/** A line through pts (draw: animate on), end dot, optional target line + chip. @opts tone, target, targetText, end, draw, width */
export function traceSvg(f, pts, o = {}) {
  const c = col(o.tone ?? 1);
  let svg = '', over = '';
  if (o.target != null) {
    const y = f.py(o.target);
    svg += `<line x1="${f.plot.x}" y1="${y}" x2="${f.plot.x + f.plot.w}" y2="${y}" ${stroke('var(--sim-warning)', 3, 'stroke-dasharray:8 7')}/>`;
    if (o.targetText) over += chip(o.targetText, f.plot.x + f.plot.w - 8, y - 18, { tone: 'warning', size: 'sm', align: 'right' });
  }
  if (!pts.length) return { svg, over };
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${f.px(p.x).toFixed(1)} ${f.py(p.y).toFixed(1)}`).join('');
  const w = o.width ?? 6, lip = lookOf().lip;
  if (lip) svg += `<path d="${d}" transform="translate(0 ${3 * lip})" pathLength="1" class="${o.draw ? 'sv-draw' : ''}" ${stroke(shade(c, 60), w, o.draw ? '--len:1' : '')}/>`;
  svg += `<path d="${d}" pathLength="1" class="${o.draw ? 'sv-draw' : ''}" ${stroke(c, w, o.draw ? '--len:1' : '')}/>`;
  if (o.end !== false) {
    const e = pts[pts.length - 1], x = f.px(e.x), y = f.py(e.y);
    svg += `<g class="${o.draw ? 'sv-pop' : ''}" style="--d:0.7s"><circle cx="${x}" cy="${y}" r="13" ${fill(c, 'opacity:0.25')}/><circle cx="${x}" cy="${y}" r="8" ${fill(c, 'stroke:var(--sim-bg-surface);stroke-width:3')}/></g>`;
  }
  return { svg, over };
}

/** Contiguous bars for bins. @opts tone, grow */
export function histogramSvg(f, bins, o = {}) {
  const base = f.py(0);
  return { svg: bins.map((b, i) => { const x0 = f.px(b.x0) + 1.5, x1 = f.px(b.x1) - 1.5, y = f.py(b.n); return bar(x0, y, x1 - x0, base - y, col(b.tone ?? o.tone ?? lookOf().seriesDefault?.[0] ?? 5), o.grow ? 'sv-grow' : '', `--d:${i * 0.06}s`); }).join(''), over: '' };
}

/** Pie or donut from startDeg (default -90 = 12 o'clock); supports explode & showPct. @opts donut, labels, explode, startDeg, showPct */
export function pieSvg(rect, parts, o = {}) {
  const explSet = o.explode instanceof Set ? o.explode : new Set(Array.isArray(o.explode) ? o.explode : []);
  const explDist = explSet.size || parts.some((p) => p.explode) ? (o.explodeOffset ?? 12) : 0;
  const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
  const R = Math.max(20, Math.min(rect.w, rect.h) / 2 - (o.labels === false ? 4 : 44) - explDist);
  const total = parts.reduce((s, p) => s + p.v, 0) || 1;
  const lip = lookOf().lip;
  let a = ((o.startDeg ?? -90) * Math.PI) / 180;
  let svg = !explDist && lip ? `<circle cx="${cx}" cy="${cy + 6 * lip}" r="${R}" ${fill(shade('var(--sim-bg-deep)', 50), 'opacity:0.35')}/>` : '';
  let over = '';
  const pt = (ox, oy, ang, r) => `${(ox + Math.cos(ang) * r).toFixed(1)} ${(oy + Math.sin(ang) * r).toFixed(1)}`;
  parts.forEach((p, idx) => {
    const da = (p.v / total) * Math.PI * 2, a1 = a + da, mid = a + da / 2, big = da > Math.PI ? 1 : 0;
    const isExpl = explSet.has(idx) || !!p.explode;
    const off = isExpl ? (o.explodeOffset ?? 12) : 0;
    const ox = cx + Math.cos(mid) * off, oy = cy + Math.sin(mid) * off;
    const pathD = da >= Math.PI * 2 - 1e-6
      ? null
      : `M${ox.toFixed(1)} ${oy.toFixed(1)}L${pt(ox, oy, a, R)}A${R} ${R} 0 ${big} 1 ${pt(ox, oy, a1, R)}Z`;
    if (explDist && lip && pathD) {
      svg += `<path d="${pathD}" transform="translate(0 ${(5 * lip).toFixed(1)})" ${fill(shade('var(--sim-bg-deep)', 50), 'opacity:0.3')}/>`;
    }
    svg += pathD
      ? `<path d="${pathD}" ${fill(col(p.tone ?? idx + 1), 'stroke:var(--sim-bg-surface);stroke-width:3')}/>`
      : `<circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="${R}" ${fill(col(p.tone ?? idx + 1))}/>`;
    const pct = Math.round((p.v / total) * 100);
    const lbl = o.showPct ? (p.text ? `${p.text} ${pct}%` : `${pct}%`) : p.text;
    if (o.labels !== false && lbl && da > 0.12) {
      over += chip(lbl, ox + Math.cos(mid) * (R + 22), oy + Math.sin(mid) * (R + 18), { tone: p.tone ?? idx + 1, size: 'sm' });
    }
    a = a1;
  });
  if (o.donut) svg += `<circle cx="${cx}" cy="${cy}" r="${R * 0.55}" ${fill('var(--sim-bg-surface)')}/>`;
  return { svg, over };
}

/** Seat centres of a parliament hemicycle in rect, left to right. */
export function hemicycleSeats(n, rect) {
  const cx = rect.x + rect.w / 2, cy = rect.y + rect.h - 6;
  const R = Math.min(rect.w / 2, rect.h - 12), r0 = R * 0.48;
  let rows = 1, spacing = 0;
  for (; rows < 40; rows++) {
    const dr = (R - r0) / rows;
    const cap = Array.from({ length: rows }, (_, i) => Math.floor((Math.PI * (r0 + dr * (i + 0.5))) / dr));
    if (cap.reduce((s, v) => s + v, 0) >= n) { spacing = dr; break; }
  }
  const radii = Array.from({ length: rows }, (_, i) => r0 + spacing * (i + 0.5));
  const tot = radii.reduce((s, v) => s + v, 0);
  const per = radii.map((r) => Math.round((n * r) / tot));
  per[rows - 1] += n - per.reduce((s, v) => s + v, 0);
  const out = [];
  radii.forEach((r, i) => {
    for (let j = 0; j < per[i]; j++) {
      const a = Math.PI - (per[i] === 1 ? Math.PI / 2 : (j / (per[i] - 1)) * Math.PI);
      out.push({ x: cx + Math.cos(a) * r, y: cy - Math.sin(a) * r, a, r: spacing * 0.4 });
    }
  });
  return out.sort((p, q) => q.a - p.a);
}

/** Seats coloured by group, in order; majority tick and chip; the count as HTML. @opts seats, groups, majority, label */
export function hemicycleSvg(rect, o = {}) {
  const n = o.seats ?? o.groups.reduce((s, g) => s + g.n, 0);
  const seats = hemicycleSeats(n, rect), cols = [];
  for (const g of o.groups ?? []) for (let i = 0; i < g.n; i++) cols.push(col(g.tone ?? 1));
  const empty = 'color-mix(in oklab, var(--sim-stroke) 60%, var(--sim-bg-deep))';
  let svg = seats.map((s, i) => `<circle cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="${s.r.toFixed(2)}" ${fill(cols[i] ?? empty)}/>`).join(''), over = '';
  const cx = rect.x + rect.w / 2, cy = rect.y + rect.h - 6, R = Math.min(rect.w / 2, rect.h - 12);
  if (o.majority) {
    const s = seats[Math.min(n - 1, o.majority - 1)], ang = Math.atan2(cy - s.y, s.x - cx);
    svg += `<line x1="${cx + Math.cos(ang) * R * 0.44}" y1="${cy - Math.sin(ang) * R * 0.44}" x2="${cx + Math.cos(ang) * (R + 10)}" y2="${cy - Math.sin(ang) * (R + 10)}" ${stroke('var(--sim-label)', 3, 'stroke-dasharray:5 5')}/>`;
    over += chip(`${fmtNum(o.majority)} for a majority`, cx + Math.cos(ang) * (R + 26), cy - Math.sin(ang) * (R + 26), { tone: 'plain', size: 'sm' });
  }
  if (o.label !== false) over += `<span class="ch-count" style="left:${cx}px;top:${cy - R * 0.24}px;font-size:${Math.max(16, Math.min(34, R * 0.26)).toFixed(0)}px">${esc(fmtNum(n))}${o.label ? `<small>${esc(o.label)}</small>` : ''}</span>`;
  return { svg, over };
}

/** A population of n dots; the first `hi` (or a Set of indices) highlighted. @opts n, hi, tone, hiTone, cols */
export function dotsSvg(rect, o = {}) {
  const n = o.n ?? 100, cols = o.cols ?? Math.ceil(Math.sqrt((n * rect.w) / rect.h)), rows = Math.ceil(n / cols);
  const cw = rect.w / cols, ch = rect.h / rows, r = Math.min(cw, ch) * 0.36, set = o.hi instanceof Set ? o.hi : null;
  const rest = lookOf().rest === 'paper' ? 'color-mix(in oklab, var(--sim-stroke) 55%, var(--sim-bg-surface))' : 'color-mix(in oklab, var(--sim-stroke) 70%, var(--sim-label))';
  let svg = '';
  for (let i = 0; i < n; i++) {
    const x = rect.x + (i % cols + 0.5) * cw, y = rect.y + (Math.floor(i / cols) + 0.5) * ch;
    const on = set ? set.has(i) : i < (o.hi ?? 0);
    svg += cushionCircle(+x.toFixed(1), +y.toFixed(1), r, on ? col(o.hiTone ?? 2) : (o.tone ? col(o.tone) : rest), { gloss: on });
  }
  return { svg, over: '' };
}

/** Tally marks in fives from (x, y). @opts size, tone */
export function tallySvg(x, y, n, o = {}) {
  const s = o.size ?? 28, c = col(o.tone ?? 'label'), gap = s * 0.22, w = Math.max(3, s * 0.13);
  let svg = '', cx = x;
  for (let g = 0; g * 5 < n; g++) {
    const m = Math.min(5, n - g * 5);
    for (let i = 0; i < Math.min(4, m); i++) svg += `<line x1="${cx + i * gap}" y1="${y}" x2="${cx + i * gap}" y2="${y + s}" ${stroke(c, w)}/>`;
    if (m === 5) svg += `<line x1="${cx - gap * 0.6}" y1="${y + s * 0.8}" x2="${cx + gap * 3.6}" y2="${y + s * 0.15}" ${stroke(c, w)}/>`;
    cx += gap * 4 + s * 0.45;
  }
  return { svg, over: '' };
}

/** Overlay CSS (the hemicycle count). Add it to the scene CSS. */
export const CHART_CSS = `
.ch-count { position: absolute; transform: translate(-50%, -50%); text-align: center; font-weight: 800; font-family: var(--sim-font-display, var(--sim-font)); line-height: 1; }
.ch-count small { display: block; margin-top: 4px; font: 700 var(--sim-text-sm)/1 var(--sim-font); color: var(--sim-label-muted); }
`;

/**
 * Where a value sits on a baseline bar scale, 0..1: linear over [min, max], or log (o.log, all values > 0).
 * Shared by barsHtml (o.base) and SimPanel setBaseBar.
 */
export function barPos(v, o) {
  const f = o.log ? (x) => Math.log(Math.max(1e-9, x)) : (x) => x;
  const a = f(o.min), b = f(o.max);
  return b > a ? Math.max(0, Math.min(1, (f(v) - a) / (b - a))) : 0;
}

// Bars from a baseline value (o.base, e.g. 1 for an odds or risk ratio): each bar runs from the base to its
// value, left (under) or right (over). Scale row: ticks (o.ticks values, the base bold), o.baseLabel under the
// second line centred under the base, o.ends [lo, hi] direction words at the two ends of that line.
function baseBarsHtml(rows, o) {
  const vals = rows.map((r) => r.v).filter(Number.isFinite);
  const sc = { log: !!o.log, min: o.min ?? Math.min(o.base, ...vals), max: o.max ?? Math.max(o.base, ...vals) };
  const fmt = o.fmt ?? ((v) => fmtNum(v, { dp: 2 }));
  const toneOf = (t) => (typeof t === 'string' ? `var(--sim-${t})` : `var(--sim-series-${t ?? 1})`);
  const b = barPos(o.base, sc);
  const geo = (v) => { const p = barPos(v, sc); return `--a:${Math.min(p, b).toFixed(4)};--w:${Math.abs(p - b).toFixed(4)}`; };
  const ticks = (o.ticks ?? [o.min ?? sc.min, o.base, o.max ?? sc.max]).map((t) => `<span class="${t === o.base ? 'is-base' : ''}" style="left:${(barPos(t, sc) * 100).toFixed(2)}%">${esc(o.tickFmt ? o.tickFmt(t) : fmt(t))}</span>`).join('');
  const ends = (o.ends ? `<span class="sim-bars__dir sim-bars__dir--lo">${esc(o.ends[0] ?? '')}</span><span class="sim-bars__dir sim-bars__dir--hi">${esc(o.ends[1] ?? '')}</span>` : '')
    + (o.baseLabel ? `<span class="sim-bars__dir sim-bars__dir--base">${esc(o.baseLabel)}</span>` : '');
  return `<div class="sim-bars sim-bars--base${o.rule ? ' sim-bars--rule' : ''}" role="list" data-bar-min="${sc.min}" data-bar-max="${sc.max}" data-bar-base="${o.base}"${sc.log ? ' data-bar-log' : ''} style="--b:${b.toFixed(4)}"${o.label ? ` aria-label="${esc(o.label)}"` : ''}>`
    + rows.map((r) => `<div class="sim-bars__row" role="listitem"${r.key ? ` data-bar="${esc(r.key)}"` : ''}><span class="sim-bars__label">${esc(r.label)}</span>`
      + `<span class="sim-bars__track"><span class="sim-bars__fill" style="${geo(r.v)};--tone:${toneOf(r.tone)}"></span><span class="sim-bars__zero" aria-hidden="true"></span></span>`
      + `<span class="sim-bars__value">${esc(r.text ?? fmt(r.v))}</span></div>`).join('')
    + `<div class="sim-bars__row sim-bars__scale" aria-hidden="true"><span></span><span class="sim-bars__axis">${ticks}${ends}</span><span></span></div></div>`;
}

/**
 * Plain DOM bars for a board: rows [{ label, v, tone 1..8 }]. @opts max, unit, fmt, rule
 * o.base (a number): bars from that baseline both ways (odds / risk ratios from 1); with min, max, log, ticks,
 * tickFmt, baseLabel (under the base tick: 'no link'), ends ['lower', 'higher'] (words either side of the base), label.
 */
export function barsHtml(rows, o = {}) {
  if (o.base != null) return baseBarsHtml(rows, o);
  const max = o.max ?? Math.max(...rows.map((r) => r.v), 1);
  const fmt = o.fmt ?? ((v) => fmtNum(v));
  // o.rule: the editorial variant (thin square tracks, muted labels; SimPanel.js setBar patches a row by r.key).
  // r.tone: a series number, or a token name ('annot', 'accent', 'label-muted').
  const toneOf = (t) => (typeof t === 'string' ? `var(--sim-${t})` : `var(--sim-series-${t ?? 1})`);
  return `<div class="sim-bars${o.rule ? ' sim-bars--rule' : ''}" role="list">${rows.map((r) => `<div class="sim-bars__row" role="listitem"${r.key ? ` data-bar="${esc(r.key)}"` : ''}><span class="sim-bars__label">${esc(r.label)}</span>`
    + `<span class="sim-bars__track"><span class="sim-bars__fill" style="--v:${Math.max(0, Math.min(1, r.v / max))};--tone:${toneOf(r.tone)}"></span></span>`
    + `<span class="sim-bars__value">${esc(r.text ?? fmt(r.v))}${o.unit && r.text == null ? ` ${esc(o.unit)}` : ''}</span></div>`).join('')}</div>`;
}

// -- Extended Statistics & Geography SVG Charts (Phase 3 / E1) ----------------------------

function clipLineToBox(x0, x1, y0, y1, slope, intercept) {
  const pts = [];
  const add = (x, y) => {
    if (x >= x0 - 1e-6 && x <= x1 + 1e-6 && y >= y0 - 1e-6 && y <= y1 + 1e-6) {
      if (!pts.some((p) => Math.hypot(p.x - x, p.y - y) < 1e-5)) pts.push({ x, y });
    }
  };
  add(x0, slope * x0 + intercept);
  add(x1, slope * x1 + intercept);
  if (Math.abs(slope) > 1e-12) {
    add((y0 - intercept) / slope, y0);
    add((y1 - intercept) / slope, y1);
  }
  if (pts.length < 2) return null;
  pts.sort((a, b) => a.x - b.x);
  return [pts[0], pts[pts.length - 1]];
}

/**
 * Unequal-width density histogram + optional histogram mode diagonals + frequency polygon.
 * @opts tone, grow, showPolygon, showModeDiagonals, modeTag, polygonTone, modeTone
 */
export function densityHistogramSvg(f, spec, o = {}) {
  const bins = spec?.bins ?? [];
  const base = f.py(0);
  const defTone = o.tone ?? 1;
  let svg = '', over = '';
  bins.forEach((b, i) => {
    const x0 = f.px(b.x0), x1 = f.px(b.x1), y = f.py(b.height);
    const w = Math.max(1, x1 - x0 - 1.5), h = Math.max(0, base - y);
    const isModal = o.showModeDiagonals && i === spec.modalClassIndex;
    const t = b.tone ?? (isModal ? (o.modalTone ?? 2) : defTone);
    svg += bar(x0 + 0.75, y, w, h, col(t), o.grow ? 'sv-grow' : '', `--d:${(i * 0.06).toFixed(2)}s`);
  });

  if (o.showPolygon && spec?.polygonPts?.length) {
    const pc = col(o.polygonTone ?? 3);
    const vis = spec.polygonPts.map((pt) => ({
      x: Math.max(f.plot.x, Math.min(f.plot.x + f.plot.w, f.px(pt.x))),
      y: Math.max(f.plot.y, Math.min(f.plot.y + f.plot.h, f.py(pt.y))),
    }));
    const d = vis.map((pt, i) => `${i ? 'L' : 'M'}${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join('');
    svg += `<path d="${d}" ${stroke(pc, 4)}/>`;
    for (let i = 1; i < vis.length - 1; i++) {
      svg += `<circle cx="${vis[i].x.toFixed(1)}" cy="${vis[i].y.toFixed(1)}" r="5" ${fill(pc, 'stroke:var(--sim-bg-surface);stroke-width:2')}/>`;
    }
  }

  if (o.showModeDiagonals && spec?.modeDiagonals?.length && Number.isFinite(spec.modeEstimate)) {
    const mc = col(o.modeTone ?? 'accent');
    for (const [p0, p1] of spec.modeDiagonals) {
      svg += `<line x1="${f.px(p0.x).toFixed(1)}" y1="${f.py(p0.y).toFixed(1)}" x2="${f.px(p1.x).toFixed(1)}" y2="${f.py(p1.y).toFixed(1)}" ${stroke(mc, 3, 'stroke-dasharray:7 5')}/>`;
    }
    const mx = f.px(spec.modeEstimate), my = f.py(spec.modeY);
    svg += `<line x1="${mx.toFixed(1)}" y1="${my.toFixed(1)}" x2="${mx.toFixed(1)}" y2="${base.toFixed(1)}" ${stroke(mc, 3.5, 'stroke-dasharray:6 5')}/>`;
    svg += `<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="6" ${fill(mc, 'stroke:var(--sim-bg-surface);stroke-width:2.5')}/>`;
    svg += `<circle cx="${mx.toFixed(1)}" cy="${base.toFixed(1)}" r="5" ${fill(mc)}/>`;
    if (o.modeTag !== false) {
      const txt = typeof o.modeTag === 'string' ? o.modeTag : `Mode \u2248 ${fmtNum(spec.modeEstimate, { dp: 1 })}`;
      const cx = Math.max(f.plot.x + 56, Math.min(f.plot.x + f.plot.w - 56, mx));
      over += chip(txt, cx, Math.max(f.plot.y + 18, my - 24), { tone: o.modeTone ?? 'accent', size: 'sm' });
    }
  }
  return { svg, over };
}

/**
 * Less-than and/or more-than cumulative frequency ogives with median drop-line.
 * @opts lessTone, moreTone, showMedian, showQuartiles, draw, labels
 */
export function ogiveSvg(f, spec, o = {}) {
  let svg = '', over = '';
  const drawCurve = (pts, toneVal) => {
    if (!pts?.length) return;
    const c = col(toneVal);
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${f.px(p.x).toFixed(1)} ${f.py(p.y).toFixed(1)}`).join('');
    svg += `<path d="${d}" pathLength="1" class="${o.draw ? 'sv-draw' : ''}" ${stroke(c, 4.5, o.draw ? '--len:1' : '')}/>`;
    for (const p of pts) {
      svg += `<circle cx="${f.px(p.x).toFixed(1)}" cy="${f.py(p.y).toFixed(1)}" r="5" ${fill(c, 'stroke:var(--sim-bg-surface);stroke-width:2')}/>`;
    }
  };
  const kind = spec?.kind ?? 'both';
  if (kind === 'less' || kind === 'both') drawCurve(spec.lessPts, o.lessTone ?? 1);
  if (kind === 'more' || kind === 'both') drawCurve(spec.morePts, o.moreTone ?? 2);

  if (o.showQuartiles && spec?.q1 && spec?.q3) {
    for (const [q, lbl] of [[spec.q1, 'Q1'], [spec.q3, 'Q3']]) {
      if (!Number.isFinite(q.x)) continue;
      const qx = f.px(q.x), qy = f.py(q.y);
      svg += `<path d="M${f.plot.x.toFixed(1)} ${qy.toFixed(1)}H${qx.toFixed(1)}V${f.py(0).toFixed(1)}" ${stroke('var(--sim-label-muted)', 2, 'stroke-dasharray:5 5;opacity:0.75')}/>`;
      svg += `<circle cx="${qx.toFixed(1)}" cy="${qy.toFixed(1)}" r="4.5" ${fill('var(--sim-label-muted)')}/>`;
      svg += `<text x="${(qx + 4).toFixed(1)}" y="${(f.py(0) - 6).toFixed(1)}" text-anchor="start" style="fill:var(--sim-label-muted);font-size:14px">${lbl}</text>`;
    }
  }

  if (o.showMedian !== false && spec?.median && Number.isFinite(spec.median.x)) {
    const mx = f.px(spec.median.x), my = f.py(spec.median.y), mc = col(o.medianTone ?? 'accent');
    svg += `<path d="M${f.plot.x.toFixed(1)} ${my.toFixed(1)}H${mx.toFixed(1)}V${f.py(0).toFixed(1)}" ${stroke(mc, 3, 'stroke-dasharray:7 5')}/>`;
    svg += `<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="8" ${fill('var(--sim-bg-surface)', `stroke:${mc};stroke-width:3.5`)}/>`;
    svg += `<circle cx="${mx.toFixed(1)}" cy="${f.py(0).toFixed(1)}" r="5" ${fill(mc)}/>`;
    if (o.labels !== false) {
      const cx = Math.max(f.plot.x + 64, Math.min(f.plot.x + f.plot.w - 64, mx));
      over += chip(`Median ${fmtNum(spec.median.x, { dp: 1 })}`, cx, Math.max(f.plot.y + 18, my - 26), { tone: o.medianTone ?? 'accent', size: 'sm' });
    }
  }
  return { svg, over };
}

/**
 * Box-and-whisker plot for one or more groups (vertical or horizontal).
 * @opts orient ('vertical' | 'horizontal'), showOutliers, width, labels
 */
export function boxplotSvg(f, specs, o = {}) {
  const orient = o.orient ?? 'vertical';
  const list = specs ?? [];
  const showOutliers = o.showOutliers !== false;
  let svg = '', over = '';

  if (orient === 'horizontal') {
    const n = Math.max(1, f.y.cats?.length ?? list.length);
    const rowH = f.plot.h / n;
    const boxH = Math.min(44, rowH * (o.width ?? 0.46));
    list.forEach((g, i) => {
      if (!Number.isFinite(g.median)) return;
      const cy = f.plot.y + (i + 0.5) * rowH;
      const c = col(g.tone ?? (i % 8) + 1);
      const xMin = f.px(g.min), xQ1 = f.px(g.q1), xMed = f.px(g.median), xQ3 = f.px(g.q3), xMax = f.px(g.max);
      const cap = boxH * 0.36;
      svg += `<line x1="${xMin.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${xQ1.toFixed(1)}" y2="${cy.toFixed(1)}" ${stroke(c, 3)}/>`;
      svg += `<line x1="${xQ3.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${xMax.toFixed(1)}" y2="${cy.toFixed(1)}" ${stroke(c, 3)}/>`;
      svg += `<line x1="${xMin.toFixed(1)}" y1="${(cy - cap).toFixed(1)}" x2="${xMin.toFixed(1)}" y2="${(cy + cap).toFixed(1)}" ${stroke(c, 3)}/>`;
      svg += `<line x1="${xMax.toFixed(1)}" y1="${(cy - cap).toFixed(1)}" x2="${xMax.toFixed(1)}" y2="${(cy + cap).toFixed(1)}" ${stroke(c, 3)}/>`;
      svg += `<rect x="${xQ1.toFixed(1)}" y="${(cy - boxH / 2).toFixed(1)}" width="${Math.max(2, xQ3 - xQ1).toFixed(1)}" height="${boxH.toFixed(1)}" rx="6" ${fill(`color-mix(in oklab, ${c} 28%, var(--sim-bg-surface))`, `stroke:${c};stroke-width:3`)}/>`;
      svg += `<line x1="${xMed.toFixed(1)}" y1="${(cy - boxH / 2).toFixed(1)}" x2="${xMed.toFixed(1)}" y2="${(cy + boxH / 2).toFixed(1)}" ${stroke(shade(c, 55), 4.5)}/>`;
      if (showOutliers) {
        for (const v of g.outliers ?? []) {
          svg += `<circle cx="${f.px(v).toFixed(1)}" cy="${cy.toFixed(1)}" r="5" ${fill('var(--sim-bg-surface)', `stroke:${c};stroke-width:2.5`)}/>`;
        }
      }
      if (o.labels) over += chip(fmtNum(g.median, { dp: 1 }), xMed, cy - boxH / 2 - 16, { tone: g.tone ?? i + 1, size: 'sm' });
    });
    return { svg, over };
  }

  // Vertical boxplots
  const n = Math.max(1, f.x.cats?.length ?? list.length);
  const colW = f.plot.w / n;
  const boxW = Math.min(54, colW * (o.width ?? 0.44));
  list.forEach((g, i) => {
    if (!Number.isFinite(g.median)) return;
    const cx = f.x.cats ? f.px(i) : f.plot.x + (i + 0.5) * colW;
    const c = col(g.tone ?? (i % 8) + 1);
    const yMin = f.py(g.min), yQ1 = f.py(g.q1), yMed = f.py(g.median), yQ3 = f.py(g.q3), yMax = f.py(g.max);
    const cap = boxW * 0.36;
    svg += `<line x1="${cx.toFixed(1)}" y1="${yMin.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yQ1.toFixed(1)}" ${stroke(c, 3)}/>`;
    svg += `<line x1="${cx.toFixed(1)}" y1="${yQ3.toFixed(1)}" x2="${cx.toFixed(1)}" y2="${yMax.toFixed(1)}" ${stroke(c, 3)}/>`;
    svg += `<line x1="${(cx - cap).toFixed(1)}" y1="${yMin.toFixed(1)}" x2="${(cx + cap).toFixed(1)}" y2="${yMin.toFixed(1)}" ${stroke(c, 3)}/>`;
    svg += `<line x1="${(cx - cap).toFixed(1)}" y1="${yMax.toFixed(1)}" x2="${(cx + cap).toFixed(1)}" y2="${yMax.toFixed(1)}" ${stroke(c, 3)}/>`;
    svg += `<rect x="${(cx - boxW / 2).toFixed(1)}" y="${yQ3.toFixed(1)}" width="${boxW.toFixed(1)}" height="${Math.max(2, yQ1 - yQ3).toFixed(1)}" rx="6" ${fill(`color-mix(in oklab, ${c} 28%, var(--sim-bg-surface))`, `stroke:${c};stroke-width:3`)}/>`;
    svg += `<line x1="${(cx - boxW / 2).toFixed(1)}" y1="${yMed.toFixed(1)}" x2="${(cx + boxW / 2).toFixed(1)}" y2="${yMed.toFixed(1)}" ${stroke(shade(c, 55), 4.5)}/>`;
    if (showOutliers) {
      for (const v of g.outliers ?? []) {
        svg += `<circle cx="${cx.toFixed(1)}" cy="${f.py(v).toFixed(1)}" r="5" ${fill('var(--sim-bg-surface)', `stroke:${c};stroke-width:2.5`)}/>`;
      }
    }
    if (o.labels) over += chip(fmtNum(g.median, { dp: 1 }), cx, yMax - 18, { tone: g.tone ?? i + 1, size: 'sm' });
  });
  return { svg, over };
}

/**
 * Scatter cloud with optional OLS regression line, mean quadrant gates, residuals, and live r/R^2 readout.
 * @opts stats, showLine, showQuadrants, showResiduals, hitIdPrefix, tone, lineTone, r, showStats
 */
export function scatterCloudSvg(f, pts, o = {}) {
  const list = pts ?? [];
  const stats = o.stats ?? scatterStats(list);
  const ptTone = o.tone ?? 1, lineTone = o.lineTone ?? 2, r = o.r ?? 6.5;
  let svg = '', over = '';

  if (o.showQuadrants && stats.n >= 2) {
    const mx = f.px(stats.meanX), my = f.py(stats.meanY);
    svg += `<line x1="${mx.toFixed(1)}" y1="${f.plot.y}" x2="${mx.toFixed(1)}" y2="${f.plot.y + f.plot.h}" ${stroke('var(--sim-label-muted)', 2, 'stroke-dasharray:6 6;opacity:0.65')}/>`;
    svg += `<line x1="${f.plot.x}" y1="${my.toFixed(1)}" x2="${f.plot.x + f.plot.w}" y2="${my.toFixed(1)}" ${stroke('var(--sim-label-muted)', 2, 'stroke-dasharray:6 6;opacity:0.65')}/>`;
    svg += `<text x="${(f.plot.x + f.plot.w - 10).toFixed(1)}" y="${(f.plot.y + 20).toFixed(1)}" text-anchor="end" style="fill:var(--sim-label-muted);font-size:14px;opacity:0.75">Q1 (+,+)</text>`;
    svg += `<text x="${(f.plot.x + 10).toFixed(1)}" y="${(f.plot.y + 20).toFixed(1)}" text-anchor="start" style="fill:var(--sim-label-muted);font-size:14px;opacity:0.75">Q2 (\u2212,+)</text>`;
    svg += `<text x="${(f.plot.x + 10).toFixed(1)}" y="${(f.plot.y + f.plot.h - 10).toFixed(1)}" text-anchor="start" style="fill:var(--sim-label-muted);font-size:14px;opacity:0.75">Q3 (\u2212,\u2212)</text>`;
    svg += `<text x="${(f.plot.x + f.plot.w - 10).toFixed(1)}" y="${(f.plot.y + f.plot.h - 10).toFixed(1)}" text-anchor="end" style="fill:var(--sim-label-muted);font-size:14px;opacity:0.75">Q4 (+,\u2212)</text>`;
  }

  if (o.showResiduals && stats.n >= 2) {
    for (const p of list) {
      const yHat = stats.lineAt(p.x);
      const rc = p.y >= yHat ? 'var(--sim-good)' : 'var(--sim-bad)';
      svg += `<line x1="${f.px(p.x).toFixed(1)}" y1="${f.py(p.y).toFixed(1)}" x2="${f.px(p.x).toFixed(1)}" y2="${f.py(yHat).toFixed(1)}" ${stroke(rc, 2.5, 'stroke-dasharray:4 4;opacity:0.85')}/>`;
    }
  }

  if (o.showLine !== false && stats.n >= 2) {
    const seg = clipLineToBox(f.x.min, f.x.max, f.y.min, f.y.max, stats.slope, stats.intercept);
    if (seg) {
      svg += `<line x1="${f.px(seg[0].x).toFixed(1)}" y1="${f.py(seg[0].y).toFixed(1)}" x2="${f.px(seg[1].x).toFixed(1)}" y2="${f.py(seg[1].y).toFixed(1)}" ${stroke(col(lineTone), 4)}/>`;
    }
  }

  list.forEach((p, i) => {
    const cx = f.px(p.x), cy = f.py(p.y), c = col(p.tone ?? ptTone);
    const hit = o.hitIdPrefix ? ` data-hit="${esc(o.hitIdPrefix + i)}"` : '';
    svg += `<circle${hit} cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r}" ${fill(c, 'stroke:var(--sim-bg-surface);stroke-width:2.5')}/>`;
  });

  if (o.showStats !== false && stats.n >= 2) {
    const rTxt = `r = ${stats.r < 0 ? '\u2212' : ''}${Math.abs(stats.r).toFixed(2)}, R\u00b2 = ${stats.r2.toFixed(2)}`;
    over += chip(rTxt, f.plot.x + f.plot.w - 8, f.plot.y + 18, { tone: lineTone, size: 'sm', align: 'right' });
  }
  return { svg, over };
}

/**
 * Population pyramid: age-sex back-to-back diverging horizontal bars.
 * cohorts: [{ age, left, right }] (ordered bottom-to-top, e.g. 0-4 first, 80+ last).
 * @opts leftLabel, rightLabel, leftTone, rightTone, fmt, panel, max
 */
export function pyramidBarsSvg(rect, cohorts, o = {}) {
  const list = cohorts ?? [];
  const leftLabel = o.leftLabel ?? 'Male', rightLabel = o.rightLabel ?? 'Female';
  const leftTone = o.leftTone ?? 1, rightTone = o.rightTone ?? 4;
  const fmt = o.fmt ?? ((v) => `${fmtNum(v, { dp: v < 10 && !Number.isInteger(v) ? 1 : 0 })}%`);
  const topPad = 42, botPad = 42, sidePad = 16;
  const centerW = Math.min(76, Math.max(58, rect.w * 0.16));
  const halfW = Math.max(40, (rect.w - centerW - sidePad * 2) / 2);
  const plotY = rect.y + topPad, plotH = Math.max(60, rect.h - topPad - botPad);
  const cxLeft = rect.x + sidePad + halfW;
  const cxRight = cxLeft + centerW;
  const maxVal = o.max ?? Math.max(1, ...list.flatMap((c) => [c.left ?? 0, c.right ?? 0])) * 1.12;
  const ticks = niceTicks(0, maxVal, halfW < 140 ? 2 : 3);
  const L = lookOf();

  let svg = o.panel !== false ? panelSvg(rect) : '';
  let over = '';
  // Grid & bottom ticks
  for (const t of ticks) {
    const dx = (t / maxVal) * halfW;
    const xl = cxLeft - dx, xr = cxRight + dx;
    svg += `<line x1="${xl.toFixed(1)}" y1="${plotY}" x2="${xl.toFixed(1)}" y2="${plotY + plotH}" ${stroke('var(--sim-stroke)', 1.5, 'opacity:0.3')}/>`;
    svg += `<line x1="${xr.toFixed(1)}" y1="${plotY}" x2="${xr.toFixed(1)}" y2="${plotY + plotH}" ${stroke('var(--sim-stroke)', 1.5, 'opacity:0.3')}/>`;
    svg += `<text x="${xl.toFixed(1)}" y="${(plotY + plotH + 22).toFixed(1)}" text-anchor="middle" style="fill:var(--sim-label-muted);font-size:14px">${esc(fmt(t))}</text>`;
    if (t > 0) svg += `<text x="${xr.toFixed(1)}" y="${(plotY + plotH + 22).toFixed(1)}" text-anchor="middle" style="fill:var(--sim-label-muted);font-size:14px">${esc(fmt(t))}</text>`;
  }
  // Baseline & centre spines
  svg += `<rect x="${(rect.x + sidePad).toFixed(1)}" y="${(plotY + plotH - 1.5 * L.rim).toFixed(1)}" width="${(rect.w - sidePad * 2).toFixed(1)}" height="${(3 * L.rim).toFixed(1)}" rx="1.5" ${fill('var(--sim-label)')}/>`;
  svg += `<line x1="${cxLeft.toFixed(1)}" y1="${plotY}" x2="${cxLeft.toFixed(1)}" y2="${plotY + plotH}" ${stroke('var(--sim-stroke)', 2, 'opacity:0.7')}/>`;
  svg += `<line x1="${cxRight.toFixed(1)}" y1="${plotY}" x2="${cxRight.toFixed(1)}" y2="${plotY + plotH}" ${stroke('var(--sim-stroke)', 2, 'opacity:0.7')}/>`;

  const n = Math.max(1, list.length);
  const rowH = plotH / n;
  const barH = Math.max(6, rowH * 0.72);
  list.forEach((c, i) => {
    // Bottom-to-top: index 0 sits at bottom row
    const yCenter = plotY + plotH - (i + 0.5) * rowH;
    const yTop = yCenter - barH / 2;
    const wL = Math.max(0, (c.left / maxVal) * halfW);
    const wR = Math.max(0, (c.right / maxVal) * halfW);
    svg += hbar(cxLeft - wL, yTop, wL, barH, col(leftTone), -1);
    svg += hbar(cxRight, yTop, wR, barH, col(rightTone), 1);
    svg += `<text x="${((cxLeft + cxRight) / 2).toFixed(1)}" y="${(yCenter + 5).toFixed(1)}" text-anchor="middle" style="fill:var(--sim-label);font-size:14px">${esc(c.age)}</text>`;
  });

  over += chip(leftLabel, rect.x + sidePad + halfW / 2, rect.y + 20, { tone: leftTone, size: 'sm' });
  over += chip(rightLabel, cxRight + halfW / 2, rect.y + 20, { tone: rightTone, size: 'sm' });
  return { svg, over };
}

/**
 * Climograph: 12-month Rainfall bars on y1 + Temperature line on y2.
 * months: [{ m: 'Jan', rainMm, tempC }, ...].
 * @opts rainTone, tempTone, title, rainMax, tempMin, tempMax, grow, draw, lit (Array | Set of highlighted month indices; others dim to 0.3)
 */
export function climographSvg(rect, months, o = {}) {
  const list = months ?? [];
  const rainTone = o.rainTone ?? 1, tempTone = o.tempTone ?? 6;
  const maxRainData = Math.max(10, ...list.map((d) => d.rainMm ?? 0));
  const rainMax = o.rainMax ?? Math.ceil((maxRainData * 1.15) / 50) * 50;
  const temps = list.map((d) => d.tempC ?? 0);
  const tempMin = o.tempMin ?? Math.floor((Math.min(0, ...temps) - 2) / 5) * 5;
  const tempMax = o.tempMax ?? Math.ceil((Math.max(35, ...temps) + 4) / 5) * 5;
  const litSet = o.lit == null ? null : (o.lit instanceof Set ? o.lit : new Set(o.lit));
  const dimOf = (i) => (litSet && !litSet.has(i) ? 0.3 : 1);
  // Use single-letter month ticks (J F M A M J J A S O N D) unless plot has >= 40 px per month
  const estPlotW = rect.w - 132;
  const shortLabels = o.shortLabels ?? (estPlotW / Math.max(1, list.length) < 40);
  const cats = list.map((d) => (shortLabels ? String(d.m).slice(0, 1) : String(d.m)));

  const f = chartFrame({
    rect,
    x: { cats },
    y: { min: 0, max: rainMax, label: 'Rain (mm)' },
    y2: { min: tempMin, max: tempMax, label: 'Temp (\u00b0C)', tone: tempTone, fmt: (v) => `${fmtNum(v)}\u00b0` },
  });
  const ax = axesSvg(f, litSet ? { xCatOpacity: dimOf } : {});
  const br = barsSvg(
    f,
    list.map((d, i) => ({ x: i, v: d.rainMm ?? 0, tone: rainTone, opacity: litSet ? dimOf(i) : undefined })),
    { labels: false, width: 0.66, grow: o.grow },
  );

  const cT = col(tempTone);
  let tSvg = '';
  if (list.length) {
    const d = list.map((m, i) => `${i ? 'L' : 'M'}${f.px(i).toFixed(1)} ${f.py2(m.tempC).toFixed(1)}`).join('');
    tSvg += `<path d="${d}" pathLength="1" class="${o.draw ? 'sv-draw' : ''}" ${stroke(cT, 4.5, o.draw ? '--len:1' : '')}/>`;
    list.forEach((m, i) => {
      const isLit = !litSet || litSet.has(i);
      const rDot = litSet ? (isLit ? 5.5 : 3.5) : 4.5;
      const opCss = isLit ? '' : ';opacity:0.5';
      tSvg += `<circle cx="${f.px(i).toFixed(1)}" cy="${f.py2(m.tempC).toFixed(1)}" r="${rDot}" ${fill(cT, `stroke:var(--sim-bg-surface);stroke-width:2${opCss}`)}/>`;
    });
  }
  let over = ax.over + br.over;
  if (o.title) over += chip(o.title, f.plot.x + f.plot.w / 2, f.plot.y + 16, { tone: 'plain', size: 'sm' });
  return { svg: ax.svg + br.svg + tSvg, over };
}

/**
 * Demographic Transition Model (DTM): Birth Rate & Death Rate curves, Natural Increase gap fill,
 * Total Population curve, and stage highlight band.
 * stages: [{ name, sub?, br, dr, pop? }].
 * @opts brTone, drTone, popTone, activeStage, maxRate
 */
export function dtmSvg(rect, stages, o = {}) {
  const list = stages ?? [];
  const n = Math.max(1, list.length);
  const brTone = o.brTone ?? 6, drTone = o.drTone ?? 1, popTone = o.popTone ?? 3;
  const maxRate = o.maxRate ?? Math.max(45, ...list.flatMap((s) => [s.br ?? 0, s.dr ?? 0]) ) + 5;
  const f = chartFrame({
    rect,
    x: { min: 0, max: n, ticks: [], label: 'Demographic Transition Stages' },
    y: { min: 0, max: maxRate, label: 'Rate (per 1,000)' },
  });
  const ax = axesSvg(f);
  const p = f.plot;
  let svg = ax.svg, over = ax.over;

  // Stage columns & dividers
  list.forEach((s, i) => {
    const x0 = f.px(i), x1 = f.px(i + 1);
    if (o.activeStage === i) {
      svg += `<rect x="${x0.toFixed(1)}" y="${p.y}" width="${(x1 - x0).toFixed(1)}" height="${p.h}" ${fill('var(--sim-accent)', 'opacity:0.12')}/>`;
    }
    if (i > 0) {
      svg += `<line x1="${x0.toFixed(1)}" y1="${p.y}" x2="${x0.toFixed(1)}" y2="${p.y + p.h}" ${stroke('var(--sim-stroke)', 2, 'stroke-dasharray:6 6;opacity:0.6')}/>`;
    }
    const label = rect.w < 430 ? `S${i + 1}` : (s.name ?? `Stage ${i + 1}`);
    svg += `<text x="${((x0 + x1) / 2).toFixed(1)}" y="${(p.y + p.h + 22).toFixed(1)}" text-anchor="middle" style="fill:${o.activeStage === i ? 'var(--sim-accent)' : 'var(--sim-label)'};font-size:14px">${esc(label)}</text>`;
  });

  // Sample points at stage centres plus edges for smooth transition curves
  const ptsOf = (key) => {
    const pts = [];
    list.forEach((s, i) => pts.push({ x: i + 0.5, y: s[key] ?? 0 }));
    if (pts.length) {
      pts.unshift({ x: 0, y: pts[0].y });
      pts.push({ x: n, y: pts[pts.length - 1].y });
    }
    return pts;
  };
  const brPts = ptsOf('br'), drPts = ptsOf('dr');

  // Natural increase / decrease gap polygons between consecutive points
  for (let i = 0; i < brPts.length - 1; i++) {
    const aB = brPts[i], bB = brPts[i + 1], aD = drPts[i], bD = drPts[i + 1];
    const avgDiff = ((aB.y - aD.y) + (bB.y - bD.y)) / 2;
    const gapCol = avgDiff >= 0 ? 'var(--sim-good)' : 'var(--sim-bad)';
    const poly = `M${f.px(aB.x).toFixed(1)} ${f.py(aB.y).toFixed(1)}L${f.px(bB.x).toFixed(1)} ${f.py(bB.y).toFixed(1)}L${f.px(bD.x).toFixed(1)} ${f.py(bD.y).toFixed(1)}L${f.px(aD.x).toFixed(1)} ${f.py(aD.y).toFixed(1)}Z`;
    svg += `<path d="${poly}" ${fill(gapCol, 'opacity:0.2')}/>`;
  }

  // Curves
  const pathStr = (pts) => pts.map((q, i) => `${i ? 'L' : 'M'}${f.px(q.x).toFixed(1)} ${f.py(q.y).toFixed(1)}`).join('');
  svg += `<path d="${pathStr(brPts)}" ${stroke(col(brTone), 4.5)}/>`;
  svg += `<path d="${pathStr(drPts)}" ${stroke(col(drTone), 4.5)}/>`;

  if (list.some((s) => s.pop != null)) {
    const maxPop = Math.max(1, ...list.map((s) => s.pop ?? 0));
    const popPts = ptsOf('pop').map((q) => ({ x: q.x, y: (q.y / maxPop) * (maxRate * 0.88) }));
    svg += `<path d="${pathStr(popPts)}" ${stroke(col(popTone), 4, 'stroke-dasharray:9 6')}/>`;
  }

  svg += legendSvg(f, [
    { label: 'Birth rate', tone: brTone },
    { label: 'Death rate', tone: drTone },
    ...(list.some((s) => s.pop != null) ? [{ label: 'Total pop.', tone: popTone }] : []),
  ]);
  return { svg, over };
}
