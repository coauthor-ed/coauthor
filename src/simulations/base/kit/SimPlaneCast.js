/** SimPlaneCast.js
 * SimPlaneCast - generic course-cast parts for SvgScene maths scenes (promoted 2026-11-20 from
 * coordinate-geometry shared/CoordCast.js for relations-and-functions; CoordCast keeps its own copy).
 * All SVG markup strings (real text). Add SIM_PLANE_MOTION_CSS (kit/SimPlaneSvg.js) to the scene css():
 * the arrival classes spl-in / spl-pop / spl-draw live there.
 *
 *   narr(id, svg, o) -> svg        wrap markup in a data-narr group. o = { dim (opacity DIM), cls + delay (an
 *       arrival class on an inner group, --d delay in seconds, so a dim still holds) }.
 *   DIM                            0.38, the dim opacity.
 *   planeFor(st, xr, yr, o) -> f   the plane preset for the layout: landscape: rect st.W (minus o.left / o.right)
 *       by o.h (default o.stage, 396) minus o.top; portrait: full width, height from the ranges at that width
 *       (o.ph overrides). o = { text ({ side: { tick, ... }, phone: { ... } }: the course TEXT rows; default
 *       side tick 22, phone 18), tick (number or { side, phone }), top, left, right, h, ph, stage, alignX,
 *       alignY, labelEvery, fit, pad, unitRatio (both passed to planeFrame) }. Portrait with a numeric
 *       unitRatio sizes the height for it. Returns the kit frame (planeFrame) + f.text (this layout's row) and f.bottom
 *       (px under the tick numbers).
 *   workingLines(x, y, w, lines, o) -> { svg, height }   numbered working, one move a line (kit mathSvg source),
 *       a muted reason beside (under when o.stack, default w < 470). lines [{ math, why, narr }]. o = { size (26),
 *       whySize (0.82 x size, >= o.whyMin 19), shown (rows visible), fresh (rows from this index write in, 0.6 s
 *       apart, from o.delay 0.15), lit (row index: an accent bar), check ({ math, why, narr }: a row with a tick
 *       under a dashed rule, shown with the last row), checkFresh, narr (block id) }.
 *   tickIcon(x, y, r) -> svg       the good-token tick disc.
 * Tokens only. ASCII only.
 */
import { planeFrame, textWidth, mathSvg } from './SimPlaneSvg.js';
import { esc } from 'simulations/base/SimUi.js';

export const DIM = 0.38;
const n1 = (v) => (Math.round(v * 10) / 10).toString();
const MINUS = String.fromCharCode(0x2212);
const rm = (s) => String(s).replace(/-(?=[\d.])/g, MINUS);
const TEXT0 = { side: { label: 26, tick: 22, small: 22 }, phone: { label: 20, tick: 18, small: 19 } };

export function narr(id, svg, o = {}) {
  const inner = o.cls ? `<g class="${o.cls}"${o.delay != null ? ` style="--d:${o.delay}s"` : ''}>${svg}</g>` : svg;
  const at = [];
  if (id) at.push(`data-narr="${esc(id)}"`);
  if (o.dim) at.push(`style="opacity:${typeof o.dim === 'number' ? o.dim : DIM}"`);
  return at.length ? `<g ${at.join(' ')}>${inner}</g>` : (o.cls ? inner : `<g>${inner}</g>`);
}

export function planeFor(st, xr, yr, o = {}) {
  const P = st.portrait, top = o.top ?? 0, TX = o.text ?? TEXT0;
  const row = P ? TX.phone : TX.side;
  const tk = o.tick == null ? null : typeof o.tick === 'number' ? o.tick : (P ? o.tick.phone : o.tick.side);
  const T = tk ? { ...row, tick: tk } : row;
  let rect;
  if (P) {
    const pad = T.tick * 2 + 40, unit = (st.W - (o.right ?? 0) - (o.left ?? 0) - pad) / (xr[1] - xr[0]);
    const ry = o.unitRatio > 0 ? +o.unitRatio : 1;
    rect = { x: o.left ?? 0, y: top, w: st.W - (o.right ?? 0) - (o.left ?? 0), h: o.ph ?? Math.round(unit * ry * (yr[1] - yr[0]) + pad) };
  } else {
    rect = { x: o.left ?? 0, y: top, w: st.W - (o.right ?? 0) - (o.left ?? 0), h: (o.h ?? o.stage ?? 396) - top };
  }
  const f = planeFrame(rect, xr, yr, { size: T.tick, alignX: o.alignX, alignY: o.alignY, labelEvery: o.labelEvery, fit: o.fit, pad: o.pad, unitRatio: o.unitRatio });
  f.text = T;
  f.bottom = f.plot.y + f.plot.h + T.tick + 14;
  return f;
}

export const tickIcon = (x, y, r) => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" style="fill:var(--sim-good)"/>`
  + `<path d="M${n1(x - r * 0.45)} ${n1(y + r * 0.02)}L${n1(x - r * 0.1)} ${n1(y + r * 0.38)}L${n1(x + r * 0.5)} ${n1(y - r * 0.36)}" style="fill:none;stroke:var(--sim-bg-surface);stroke-width:${n1(r * 0.28)};stroke-linecap:round;stroke-linejoin:round"/>`;

export function workingLines(x, y, w, lines, o = {}) {
  const size = o.size ?? 26, ws = o.whySize ?? Math.max(o.whyMin ?? 19, Math.round(size * 0.82)), stack = o.stack ?? w < 470;
  const shown = Math.min(o.shown ?? lines.length, lines.length), numW = size * 1.3, gap = size * 0.5, d0 = o.delay ?? 0.15;
  let svg = '', cy = y, k = 0;
  const row = (r, i, isCheck, fresh) => {
    const m0 = mathSvg(0, 0, r.math, { size });
    const base = cy - m0.top;
    let g = '';
    if (isCheck) g += tickIcon(x + numW * 0.42, base - size * 0.32, size * 0.42);
    else g += `<text x="${n1(x + numW * 0.42)}" y="${n1(base)}" text-anchor="middle" style="fill:var(--sim-label-muted);font-size:${size}px">${i + 1}</text>`;
    if (o.lit === i && !isCheck) g += `<rect x="${n1(x - 8)}" y="${n1(cy)}" width="5" height="${n1(m0.h)}" rx="2.5" style="fill:var(--sim-accent)"/>`;
    const m = mathSvg(x + numW, base, r.math, { size, col: isCheck ? 'var(--sim-good)' : 'var(--sim-label)' });
    g += m.svg;
    let h = m0.h;
    if (r.why) {
      const why = rm(r.why);
      if (stack) {
        g += `<text x="${n1(x + numW)}" y="${n1(cy + m0.h + ws * 1.3)}" style="fill:var(--sim-label-muted);font-size:${ws}px;font-weight:700">${esc(why)}</text>`;
        h += ws * 1.55;
      } else {
        const wx = Math.max(x + numW + m.w + size * 0.8, x + w - textWidth(why, ws));
        g += `<text x="${n1(wx)}" y="${n1(base)}" style="fill:var(--sim-label-muted);font-size:${ws}px;font-weight:700">${esc(why)}</text>`;
      }
    }
    svg += narr(r.narr, g, { cls: fresh ? 'spl-in' : null, delay: fresh ? n1(d0 + 0.6 * k++) : null });
    cy += h + gap;
  };
  lines.slice(0, shown).forEach((r, i) => row(r, i, false, o.fresh != null && i >= o.fresh));
  if (o.check && shown === lines.length) {
    const fresh = o.checkFresh ?? (o.fresh != null);
    svg += narr(null, `<path d="M${n1(x)} ${n1(cy - gap * 0.5)}H${n1(x + w)}" style="fill:none;stroke:var(--sim-stroke);stroke-width:2;stroke-dasharray:6 6"/>`, { cls: fresh ? 'spl-in' : null, delay: fresh ? n1(d0 + 0.6 * k) : null });
    row(o.check, lines.length, true, fresh);
  }
  return { svg: narr(o.narr, svg), height: cy - gap - y };
}
