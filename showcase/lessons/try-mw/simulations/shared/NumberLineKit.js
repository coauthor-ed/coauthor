/**
 * NumberLineKit - the course number line (world-of-numbers), a thin wrapper over the kit SimNumberLine
 * (numberLine layout from SimNumberLineSpec, fracLabel, hopPath). Everything is drawn in DESIGN px: the
 * scene wraps the markup in its own scale(k) group, so a 26 px label stays 26 design px.
 *
 *   const nl = courseLine({ x0, x1, y, min, max, step, cut, fs })   layout (kit numberLine) + label thinning
 *   courseLineSvg(nl, { dim, only, hide, irrational, faint })       track, arrows (not on a cut end), ticks, toned labels
 *   tokenSvg(x, y, { tone, ghost, r })  /  tokenAt(nl, v, o)        the round token (a flat disc, thin darker edge)
 *   hopArc(nl, a, b, { dashed, tone, draw, delay, dur, dim, lift }) one hop arc with an arrowhead
 *   hopRide(nl, from, to, { delay, dur, lift, tone, fadeAt })       the token riding hop by hop (rest = token at `to`)
 *   labelAt(nl, v, text, { tone, fs, cls, style })                  text where v's label sits (e.g. "?" off the end)
 *   kindOf(v) / inkOf(kind) / fillOf(kind)                           course tones
 *   NUMBER_LINE_KIT_CSS                                              add to the scene CSS
 * Tones (STORYBOARD section 0): positive series-1, zero series-2, negative series-6, fraction series-5,
 * irrational series-4 (only when the caller asks: { irrational: [values] }). Tokens only. ASCII only.
 */
import { numberLine, fracLabel } from 'simulations/base/kit/SimNumberLine.js';
import { shade } from 'simulations/base/kit/SimSvg.js';

const EPS = 1e-9;
const f1 = (v) => Number(v).toFixed(1);
export const NL_SERIES = { positive: 1, zero: 2, negative: 6, fraction: 5, irrational: 4 };
export const HOP_S = 0.5;          // one hop, seconds (0.4 - 0.6)
export const LABEL_FLOOR = 26;     // design px

/** The kind of a value: positive, zero, negative or fraction. */
export function kindOf(v) {
  if (Math.abs(v - Math.round(v)) > EPS) return 'fraction';
  return Math.abs(v) < EPS ? 'zero' : v > 0 ? 'positive' : 'negative';
}
/** Text colour of a kind on paper (the -ink twin reads on both themes). */
export const inkOf = (kind) => { const n = NL_SERIES[kind] ?? 1; return `var(--sim-series-${n}-ink, var(--sim-series-${n}))`; };
/** Fill colour of a kind (tokens, chips). */
export const fillOf = (kind) => `var(--sim-series-${NL_SERIES[kind] ?? 1})`;
const TRACK = 'color-mix(in oklab, var(--sim-label) 78%, var(--sim-track))';

/**
 * Layout. x0 / x1 = x of min / max, y = the line. cut: 'left' | 'right' | 'both' | null (a cut end has no
 * arrow and nothing beyond it). fs: label size (never below 26). Labels thin out by themselves when dense.
 */
export function courseLine(o) {
  const nl = numberLine({ rect: { x: o.x0, y: o.y, w: o.x1 - o.x0, h: 0 }, min: o.min, max: o.max, step: o.step ?? 1, pad: 0, at: 0, labels: 'none' });
  const fs = Math.max(LABEL_FLOOR, o.fs ?? LABEL_FLOOR);
  const chars = Math.max(String(Math.round(o.max)).length, String(Math.round(o.min)).length);
  const gap = (nl.x1 - nl.x0) / Math.max(1, nl.ticks.length - 1);
  nl.every = Math.max(1, Math.ceil((chars * fs * 0.62 + 14) / gap));
  nl.fs = fs;
  nl.cut = o.cut ?? null;
  nl.den = o.den ?? 1;
  return nl;
}

const cutL = (nl) => nl.cut === 'left' || nl.cut === 'both';
const cutR = (nl) => nl.cut === 'right' || nl.cut === 'both';
export const labelY = (nl) => nl.y + 24 + nl.fs * 0.8;

/** Track, arrows, ticks, labels. @opts dim [values], only [values with labels], hide [values], irrational [values], faint (whole line at 0.45) */
export function courseLineSvg(nl, o = {}) {
  const y = nl.y, a0 = cutL(nl) ? nl.x0 : nl.x0 - 26, a1 = cutR(nl) ? nl.x1 : nl.x1 + 26;
  const has = (arr, v) => Array.isArray(arr) && arr.some((w) => Math.abs(w - v) < EPS);
  let s = `<line x1="${f1(a0)}" y1="${y}" x2="${f1(a1)}" y2="${y}" style="stroke:${TRACK};stroke-width:6;stroke-linecap:round"/>`;
  if (!cutL(nl)) s += `<path d="M${f1(a0 - 14)} ${y}L${f1(a0 + 4)} ${y - 11}L${f1(a0 + 4)} ${y + 11}Z" style="fill:${TRACK}"/>`;
  if (!cutR(nl)) s += `<path d="M${f1(a1 + 14)} ${y}L${f1(a1 - 4)} ${y - 11}L${f1(a1 - 4)} ${y + 11}Z" style="fill:${TRACK}"/>`;
  nl.ticks.forEach((tk, i) => {
    const x = nl.x(tk.v), dim = has(o.dim, tk.v) ? 'opacity:0.45;' : '';
    s += `<rect x="${f1(x - 2.5)}" y="${y - 13}" width="5" height="26" rx="2.5" style="fill:var(--sim-label);${dim}"/>`;
    const show = o.only ? has(o.only, tk.v) : i % nl.every === 0 && !has(o.hide, tk.v);
    if (!show) return;
    s += labelAt(nl, tk.v, null, { style: dim, kind: has(o.irrational, tk.v) ? 'irrational' : undefined });
  });
  return o.faint ? `<g style="opacity:0.45">${s}</g>` : s;
}

/** A label at v (default text: v itself in its kind's tone; fractions stacked). @opts tone (kind), fs, cls, style, kind */
export function labelAt(nl, v, text, o = {}) {
  const x = nl.x(v), fs = Math.max(LABEL_FLOOR, o.fs ?? nl.fs), kind = o.kind ?? o.tone ?? kindOf(v);
  const col = kind === 'muted' ? 'var(--sim-label-muted)' : kind === 'ink' ? 'var(--sim-label)' : inkOf(kind);
  const st = `fill:${col};font:800 ${fs}px var(--sim-font-display, var(--sim-font));${o.style ?? ''}`;
  const cls = o.cls ? ` class="${o.cls}"` : '';
  const lab = text ?? fracLabel(v, nl.den);
  if (Array.isArray(lab)) {
    const ty = nl.y + 22, sf = Math.max(LABEL_FLOOR, fs * 0.9);
    return `<g${cls} style="${o.style ?? ''}"><text x="${f1(x)}" y="${f1(ty + sf * 0.8)}" text-anchor="middle" style="${st}font-size:${sf}px">${lab[1]}</text>`
      + `<rect x="${f1(x - sf * 0.5)}" y="${f1(ty + sf * 0.98)}" width="${f1(sf)}" height="3" style="fill:${col}"/>`
      + `<text x="${f1(x)}" y="${f1(ty + sf * 1.95)}" text-anchor="middle" style="${st}font-size:${sf}px">${lab[2]}</text></g>`;
  }
  const t = String(lab).replace('-', '\u2212');
  return `<text${cls} x="${f1(x)}" y="${f1(labelY(nl))}" text-anchor="middle" style="${st}">${t}</text>`;
}

/** The round token: a flat disc with a thin darker edge (ghost: a dashed empty ring). (x, y) = centre. */
export function tokenSvg(x, y, o = {}) {
  const r = o.r ?? 17, col = o.tone ? fillOf(o.tone) : 'var(--sim-accent)';
  if (o.ghost) return `<circle cx="${f1(x)}" cy="${f1(y)}" r="${r}" style="fill:none;stroke:var(--sim-label-muted);stroke-width:3;stroke-dasharray:6 5"/>`;
  return `<circle cx="${f1(x)}" cy="${f1(y + 3)}" r="${r}" style="fill:${shade(col)}"/>`
    + `<circle cx="${f1(x)}" cy="${f1(y)}" r="${r}" style="fill:${col};stroke:${shade(col, 60)};stroke-width:2"/>`;
}
/** The token resting on the line at v (it sits on the track). */
export const tokenY = (nl, o = {}) => nl.y - (o.r ?? 17) - 5;
export const tokenAt = (nl, v, o = {}) => tokenSvg(nl.x(v), tokenY(nl, o), o);

/** One hop arc a -> b (b may lie past a cut end: x() extends the scale). @opts dashed, tone (kind), draw, delay, dur, dim, lift */
export function hopArc(nl, a, b, o = {}) {
  const xa = nl.x(a), xb = nl.x(b), y = nl.y - 10, lift = o.lift ?? 34;
  const col = o.tone === 'muted' ? 'var(--sim-label-muted)' : o.tone ? inkOf(o.tone) : 'var(--sim-label)';
  const cy = y - lift * 2, d = `M${f1(xa)} ${y}Q${f1((xa + xb) / 2)} ${f1(cy)} ${f1(xb)} ${y}`;
  // Arrowhead along the end tangent (control point -> end).
  const tx = xb - (xa + xb) / 2, ty = y - cy, tl = Math.hypot(tx, ty) || 1, ux = tx / tl, uy = ty / tl;
  const hx = xb - ux * 3, hy = y - uy * 3, L = 13, W = 7;
  const head = `M${f1(hx)} ${f1(hy)}L${f1(hx - ux * L - uy * W)} ${f1(hy - uy * L + ux * W)}L${f1(hx - ux * L + uy * W)} ${f1(hy - uy * L - ux * W)}Z`;
  const t = `--d:${(o.delay ?? 0).toFixed(2)}s;--dur:${(o.dur ?? HOP_S).toFixed(2)}s;`;
  const dim = o.dim ? 'opacity:0.45;' : '';
  const line = o.dashed
    ? `<path d="${d}" class="${o.draw ? 'nlk-fade' : ''}" style="${t}fill:none;stroke:${col};stroke-width:4;stroke-linecap:round;stroke-dasharray:8 7;${dim}"/>`
    : `<path d="${d}" pathLength="1" class="${o.draw ? 'nlk-draw' : ''}" style="${t}fill:none;stroke:${col};stroke-width:4.5;stroke-linecap:round;${dim}"/>`;
  return line + `<path d="${head}" class="${o.draw ? 'nlk-pop' : ''}" style="--d:${((o.delay ?? 0) + (o.dur ?? HOP_S) * 0.85).toFixed(2)}s;fill:${col};${dim}"/>`;
}

/**
 * The token riding from `from` to `to` in whole-step hops (dur s each, after delay s). The markup rests at `to`,
 * so reduced motion and a repaint show the end. fadeAt: seconds after the start when it fades to a ghost tone.
 */
export function hopRide(nl, from, to, o = {}) {
  const n = Math.round(Math.abs(to - from) / (nl.step || 1)), dur = o.dur ?? HOP_S, lift = (o.lift ?? 34) * 0.95;
  const fx = nl.x(from) - nl.x(to), dl = o.delay ?? 0;
  const fade = o.fadeAt != null ? `,nlk-out 0.3s ease ${(dl + o.fadeAt).toFixed(2)}s both` : '';
  return `<g class="nlk-ride" style="--fx:${f1(fx)}px;animation:nlk-x ${(n * dur).toFixed(2)}s linear ${dl.toFixed(2)}s both${fade}">`
    + `<g class="nlk-hop" style="--lift:${f1(-lift)}px;animation:nlk-hop ${dur.toFixed(2)}s ${dl.toFixed(2)}s ${n} both">${tokenAt(nl, to, o)}</g></g>`;
}

export const NUMBER_LINE_KIT_CSS = `
@keyframes nlk-x { from { transform: translate(var(--fx), 0px); } to { transform: none; } }
@keyframes nlk-hop { 0% { transform: none; animation-timing-function: ease-out; } 50% { transform: translate(0px, var(--lift)); animation-timing-function: ease-in; } 100% { transform: none; } }
@keyframes nlk-out { to { opacity: 0.35; } }
svg .nlk-draw { stroke-dasharray: 1; stroke-dashoffset: 1; animation: nlk-draw var(--dur, 0.5s) ease-in-out var(--d, 0s) forwards; }
@keyframes nlk-draw { to { stroke-dashoffset: 0; } }
svg .nlk-fade { animation: nlk-fade var(--dur, 0.5s) ease-out var(--d, 0s) both; }
@keyframes nlk-fade { from { opacity: 0; } }
svg .nlk-pop { transform-box: fill-box; transform-origin: center; animation: nlk-pop 0.3s ease-out var(--d, 0s) both; }
@keyframes nlk-pop { from { transform: scale(0.2); opacity: 0; } to { transform: none; opacity: 1; } }
@media (prefers-reduced-motion: reduce) { svg .nlk-ride, svg .nlk-hop, svg .nlk-draw, svg .nlk-fade, svg .nlk-pop { animation: none !important; stroke-dashoffset: 0; } }
`;
