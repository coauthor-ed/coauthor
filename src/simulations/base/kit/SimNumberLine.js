/**
 * SimNumberLine - number lines as SVG in the DOM (SimSvg stage): integers,
 * decimals, fractions, hops, spans, a zoom lens, the 0-1 chance line. Lay out
 * for the stage's real width (st.W): portrait gets a narrower line, labels thin
 * out by themselves, and text never shrinks.
 *
 *   const nl = numberLine({ rect, min, max, step, minor, labels, den, snap, at });
 *   nl.x(v) nl.v(px) nl.snap(px)          positions in stage px, snapping for drags
 *   numberLineSvg(nl, { tone, arrows })  -> { svg, over }  track, ticks, labels (fractions stacked, HTML)
 *   markerSvg(nl, v, { text, math, tone, grab, below, lift, pop }) -> { svg, over, hit }   a pin with a chip
 *   hopSvg(nl, a, b, { tone, text, lift, draw }) -> { svg, over }                            an arc with an arrowhead
 *   hopPath(nl, a, b, { lift }) -> 'M...'   the arc, for a token riding it (CSS offset-path)
 *   spanSvg(nl, a, b, { text, tone, drop }) -> { svg, over }                                 a bracket with a chip
 *   lensSvg(nl, a, b, sub, { tone }) -> { svg, over }                                        magnify a..b onto line `sub`
 *   probTrack({ rect }) -> nl with zone words (impossible .. certain)
 *   fracLabel(v, den) -> ['frac', n, d] | string
 *   join(...parts) -> { svg, over }      concatenate parts
 *   NUMBER_LINE_CSS                      overlay label CSS (add to the scene CSS)
 * Powers ruler (the times-b ruler of logarithms and orders of magnitude; spec in SimNumberLineSpec):
 *   const pr = powersRuler({ rect, base, kMin, kMax, labels: 'num' | 'pow', neg, steps, zone, labelSize });
 *   pr.x(k) pr.xOf(value) pr.stepOf(value) pr.valueAt(k)     step k sits at base^k; value at step log_b(value)
 *   powersRulerSvg(pr, { tone, lit, steps, stepWord, zoneText, zoneSub, arrows }) -> { svg, over, at }
 *       track, ticks, base^k labels (fractions / superscripts as HTML), the step row, the hatched "no place"
 *       box for 0 and negatives; at: { label: { k: { x, y } }, step: { k: { x, y } } } anchors for a flight
 *   powerMarkerSvg(pr, value, { text, math, tone, lift, below, pop, fall, slot, of }) -> { svg, over, hit, place, k, x, y }
 *       value > 0 on the ruler: a markerSvg pin at its step (place 'step' or 'between'); value <= 0: a ball
 *       resting in the no-place box, slot i of n (place 'none'; fall: true drops it in); off the ends: place 'off', nothing drawn
 *   POWERS_RULER_CSS                     NUMBER_LINE_CSS plus the fall and the box words (add to the scene CSS)
 * Tones: series numbers 1..8 or 'accent' | 'good' | 'bad' | 'warning'.
 */
import { esc } from 'simulations/base/SimUi.js';
import { fmtNum, fracHtml, supHtml } from './SimText.js';
import { tone as T, chip, fill, stroke, shade, glossOf, cushionCircle } from './SimSvg.js';

import {
  numberLine, probTrack, fracLabel, powersRuler, powerLabel,
  intervalRaySpec, signBandsSpec, dotStackSpec,
} from './SimNumberLineSpec.js';
import { lookOf } from './lookProfile.js';
export {
  numberLine, probTrack, fracLabel, powersRuler, powerLabel,
  intervalRaySpec, signBandsSpec, dotStackSpec,
};

const EPS = 1e-9;
const col = (t) => (typeof t === 'number' ? T(t) : `var(--sim-${t})`);

export function join(...parts) {
  return { svg: parts.map((p) => p?.svg ?? '').join(''), over: parts.map((p) => p?.over ?? '').join('') };
}

const labelHtml = (lab) => (Array.isArray(lab) ? fracHtml(lab[1], lab[2]) : esc(lab));

/** Track, arrowheads, ticks and labels. @opts tone, arrows, labelSize */
export function numberLineSvg(nl, o = {}) {
  const tr = o.tone ? col(o.tone) : 'color-mix(in oklab, var(--sim-track) 70%, var(--sim-label))';
  const y = nl.y, a0 = nl.x0 - 22, a1 = nl.x1 + 22, size = o.labelSize ?? 20;
  let svg = '', over = '';
  if (nl.zones) for (const z of nl.zones) if (z.to > z.from) {
    svg += `<rect x="${nl.x(z.from)}" y="${y - 16}" width="${nl.x(z.to) - nl.x(z.from)}" height="32" rx="16" ${fill(col(z.tone), 'opacity:0.2')}/>`;
  }
  const L = lookOf();
  svg += (L.lip ? `<rect x="${a0}" y="${y - 7 + 4 * L.lip}" width="${a1 - a0}" height="14" rx="7" ${fill(shade(tr, 55))}/>` : '')
    + (L.lip ? `<rect x="${a0}" y="${y - 7}" width="${a1 - a0}" height="14" rx="7" ${fill(tr)}/>` : `<rect x="${a0}" y="${y - 4}" width="${a1 - a0}" height="8" rx="4" ${fill(tr)}/>`)
    + (L.gloss ? `<rect x="${a0 + 10}" y="${y - 4.5}" width="${a1 - a0 - 20}" height="3.5" rx="1.75" ${fill(glossOf(tr, 50), `opacity:${0.6 * L.gloss}`)}/>` : '');
  if (o.arrows !== false) for (const s of [-1, 1]) {
    const ax = s < 0 ? a0 - 4 : a1 + 4;
    svg += `<path d="M${ax + s * 16} ${y}L${ax - s * 2} ${y - 13}Q${ax - s * 6} ${y} ${ax - s * 2} ${y + 13}Z" ${fill(tr)}/>`;
  }
  for (const tk of nl.ticks) {
    const x = nl.x(tk.v), th = tk.major ? 26 : 14, tw = tk.major ? 5 : 3.5;
    svg += `<rect x="${x - tw / 2}" y="${y - th / 2}" width="${tw}" height="${th}" rx="${tw / 2}" ${fill('var(--sim-label)', tk.major ? '' : 'opacity:0.55')}/>`;
    if (tk.label == null) continue;
    const zero = Math.abs(tk.v) < EPS && nl.min < 0;
    const colr = zero ? 'var(--sim-accent)' : tk.major ? 'var(--sim-label)' : 'var(--sim-label-muted)';
    if (Array.isArray(tk.label)) over += `<span class="nl-lab" style="left:${x}px;top:${y + 20}px;color:${colr};font-size:${tk.major ? size + 2 : size}px">${labelHtml(tk.label)}</span>`;
    else svg += `<text x="${x}" y="${y + 22 + size * 0.8}" text-anchor="middle" style="fill:${colr};font-size:${tk.major ? size : size - 2}px">${esc(tk.label)}</text>`;
  }
  if (nl.zones) {
    const tight = (nl.x1 - nl.x0) / 4 < 110;   // narrow line: stagger the words on two rows
    nl.zones.forEach((z, i) => { over += chip(z.word, nl.x((z.from + z.to) / 2), y + 88 + (tight && i % 2 ? 32 : 0), { tone: z.tone, size: 'sm' }); });
  }
  return { svg, over };
}

/** A pin at v with a chip (text, or math HTML with math: true). size: the chip's size class ('sm' | 'big'), chipCls: extra
 * chip classes (both additive, default none). @opts text, math, tone, grab, below, lift, pop, size, chipCls */
export function markerSvg(nl, v, o = {}) {
  const c = col(o.tone ?? 'accent'), x = nl.x(v), dir = o.below ? 1 : -1, lift = o.lift ?? 46, hy = nl.y + dir * lift, r = 13;
  let svg = `<g class="${o.grab ? 'sv-drag' : ''} ${o.pop != null ? 'sv-pop' : ''}" style="${o.pop != null ? `--d:${o.pop}s;` : ''}">`
    + `<line x1="${x}" y1="${nl.y}" x2="${x}" y2="${hy}" ${stroke(shade(c, 80), 5)}/>`
    + (o.grab ? `<circle cx="${x}" cy="${hy}" r="${r + 8}" class="sv-breathe" ${fill(c, 'opacity:0.22')}/>` : '')
    + cushionCircle(x, hy, r, c)
    + `<circle cx="${x}" cy="${nl.y}" r="7" ${fill(c, 'stroke:var(--sim-bg-deep);stroke-width:3')}/>`;
  svg += '</g>';
  const cy = hy + dir * (r + 24);
  const cx = Math.max(nl.rect.x + 70, Math.min(nl.rect.x + nl.rect.w - 70, x));
  const cls = [o.pop != null ? 'sv-pop' : '', o.chipCls ?? ''].filter(Boolean).join(' ');
  const over = o.text != null ? chip(o.text, cx, cy, { tone: o.tone ?? 'accent', math: o.math, delay: o.pop, cls, size: o.size }) : '';
  return { svg, over, hit: { x, y: hy, r: r + 16 } };
}

/** The arc from a to b (for drawing and for a token's offset-path). @opts lift, below */
export function hopPath(nl, a, b, o = {}) {
  const xa = nl.x(a), xb = nl.x(b), dir = o.below ? 1 : -1;
  const lift = o.lift ?? Math.min(120, 30 + Math.abs(xb - xa) * 0.4);
  const y = nl.y - 8 * (o.below ? -1 : 1);
  return `M${xa.toFixed(1)} ${y}Q${((xa + xb) / 2).toFixed(1)} ${(y + dir * lift * 2).toFixed(1)} ${xb.toFixed(1)} ${y}`;
}

/** A hop arc with an arrowhead and a chip at the top; draw: animate it on. @opts tone, text, lift, below, draw */
export function hopSvg(nl, a, b, o = {}) {
  const c = col(o.tone ?? 2), d = hopPath(nl, a, b, o), xa = nl.x(a), xb = nl.x(b), dir = Math.sign(b - a) || 1;
  const lift = o.lift ?? Math.min(120, 30 + Math.abs(xb - xa) * 0.4);
  const y = nl.y - 8;
  const svg = `<path d="${d}" pathLength="1" class="${o.draw ? 'sv-draw' : ''}" ${stroke(c, 5, o.draw ? '--len:1;--dur:0.6s' : 'stroke-dasharray:0.012 0.028')}/>`
    + `<path d="M${xb - dir * 2} ${y + 2}l${-dir * 12} -9l${dir * 1} 13z" class="${o.draw ? 'sv-pop' : ''}" style="fill:${c};--d:0.55s"/>`;
  const over = o.text != null ? chip(o.text, (xa + xb) / 2, y - lift - 16, { tone: o.tone ?? 2, size: 'sm', delay: o.draw ? 0.35 : undefined, cls: o.draw ? 'sv-pop' : '' }) : '';
  return { svg, over };
}

/** A bracket under the labels from a to b, with a chip. @opts text, tone, drop */
export function spanSvg(nl, a, b, o = {}) {
  const c = col(o.tone ?? 'accent'), xa = nl.x(a), xb = nl.x(b), y = nl.y + (o.drop ?? 62);
  const svg = `<path d="M${xa} ${y - 10}Q${xa} ${y} ${xa + 10} ${y}L${xb - 10} ${y}Q${xb} ${y} ${xb} ${y - 10}" ${stroke(c, 4)}/>`;
  return { svg, over: o.text != null ? chip(o.text, (xa + xb) / 2, y + 18, { tone: o.tone ?? 'accent', size: 'sm' }) : '' };
}

/** Magnifier: a window round a..b on nl and a funnel to the child line `sub`. @opts tone */
export function lensSvg(nl, a, b, sub, o = {}) {
  const c = col(o.tone ?? 5), xa = nl.x(a), xb = nl.x(b), down = sub.y > nl.y;
  const top = nl.y - 22, bot = nl.y + 22, sy = sub.y + (down ? -26 : 26);
  const svg = `<path d="M${xa} ${down ? bot : top}L${xb} ${down ? bot : top}L${sub.x1 + 22} ${sy}L${sub.x0 - 22} ${sy}Z" ${fill(c, 'opacity:0.14')}/>`
    + `<path d="M${xa} ${down ? bot : top}L${sub.x0 - 22} ${sy}M${xb} ${down ? bot : top}L${sub.x1 + 22} ${sy}" ${stroke(c, 2, 'stroke-dasharray:6 6;opacity:0.6')}/>`
    + `<rect x="${xa - 6}" y="${top}" width="${xb - xa + 12}" height="${bot - top}" rx="12" ${stroke(c, 4)}/>`;
  return { svg, over: '' };
}

/** Overlay label CSS (fraction labels). Add it to the scene CSS. */
export const NUMBER_LINE_CSS = `
.nl-lab { position: absolute; transform: translateX(-50%); font-weight: 800; line-height: 1; }
`;

/**
 * The powers ruler (see powersRuler): track and ticks as numberLineSvg, labels base^k under the ticks (numbers,
 * stacked fractions, or b^k superscripts), the step row (pr.steps or o.steps: 'below' | 'above' | false), and the
 * hatched "no place" box left of the track's start (pr.zone). o.lit: step(s) whose label lights (an accent
 * underlay). o.stepWord: a caption at the row's left end (off by default; it shares room with the box words).
 * o.zoneText ('no place'), o.zoneSub ('0 and below'): the box words, under the box, left-aligned.
 * Returns { svg, over, at: { label: { k: { x, y } }, step: { k: { x, y } } } } (centres, for a flight).
 * @opts tone, lit, steps, stepWord, zoneText, zoneSub, arrows, labelSize
 */
/** The powers ruler's step row and step word, design px (14 px rendered at a 0.84 host scale). */
const STEP_PX = 17;

export function powersRulerSvg(pr, o = {}) {
  const size = o.labelSize ?? pr.labelSize ?? 20, y = pr.y;
  const lit = new Set([].concat(o.lit ?? []).map(Number));
  // Focus ids (data-narr, additive): o.zoneNarr on the box and its words, o.stepNarr { k: id } on step k's label + underlay.
  const nar = (n) => (n ? ` data-narr="${n}"` : '');
  const zn = nar(o.zoneNarr);
  const base = numberLineSvg({ ...pr, ticks: pr.ticks.map((t) => ({ ...t, label: null })) }, { tone: o.tone, arrows: o.arrows });
  let svg = '', over = '';
  const at = { label: {}, step: {} };
  const ly = y + 22 + size * 0.8;
  for (const tk of pr.ticks) {
    const x = pr.x(tk.v), on = lit.has(tk.v), lab = tk.label, sn = nar(o.stepNarr?.[tk.v]);
    if (lab == null) continue;
    at.label[tk.v] = { x, y: ly - size * 0.35 };
    if (on) {
      const w = Array.isArray(lab) ? (lab[0] === 'frac' ? Math.max(String(lab[1]).length, String(lab[2]).length) : String(lab[1]).length + 1) * size * 0.66 + 18 : String(lab).length * size * 0.62 + 18;
      const top = Array.isArray(lab) && lab[0] === 'frac' ? y + 16 : ly - size - 2, h = Array.isArray(lab) && lab[0] === 'frac' ? size * 2.3 + 8 : size + 12;
      svg += `<rect${sn} x="${(x - w / 2).toFixed(1)}" y="${top.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="10" ${fill('color-mix(in oklab, var(--sim-accent) 24%, transparent)', 'stroke:var(--sim-accent);stroke-width:2.5')}/>`;
    }
    const colr = 'var(--sim-label)';
    if (Array.isArray(lab) && lab[0] === 'frac') over += `<span${sn} class="nl-lab nl-pfrac" style="left:${x}px;top:${y + 20}px;color:${colr};font-size:${size + 2}px">${fracHtml(lab[1], lab[2])}</span>`;
    else if (Array.isArray(lab)) over += `<span${sn} class="nl-lab nl-pow" style="left:${x}px;top:${(ly - size * 0.95).toFixed(1)}px;color:${colr};font-size:${size + 2}px">${supHtml(lab[1], lab[2] < 0 ? '\u2212' + -lab[2] : String(lab[2]))}</span>`;
    else svg += `<text${sn} x="${x}" y="${ly}" text-anchor="middle" style="fill:${colr};font-size:${size}px">${esc(lab)}</text>`;
  }
  const rows = o.steps !== undefined ? o.steps : pr.steps;
  if (rows) {
    // Below: under the tallest label (a stacked fraction reaches about y + 20 + 2.1 size).
    const tall = pr.ticks.some((t) => Array.isArray(t.label) && t.label[0] === 'frac');
    const sy = rows === 'above' ? y - 30 : tall ? y + 20 + size * 2.1 + 22 : ly + 30;
    for (const tk of pr.ticks) {
      if (!tk.step) continue;
      const x = pr.x(tk.v);
      at.step[tk.v] = { x, y: sy - 5 };
      svg += `<text x="${x}" y="${sy}" text-anchor="middle" style="fill:var(--sim-label-muted);font-size:${STEP_PX}px">${tk.v < 0 ? '\u2212' + -tk.v : tk.v}</text>`;
    }
    if (o.stepWord) svg += `<text x="${pr.x0 - 18}" y="${sy}" text-anchor="end" style="fill:var(--sim-label-muted);font-size:${STEP_PX}px">${esc(o.stepWord)}</text>`;
  }
  if (pr.zone) {
    const z = pr.zone, bad = 'var(--sim-bad)';
    svg += `<rect${zn} x="${z.x0}" y="${z.y0}" width="${z.x1 - z.x0}" height="${z.y1 - z.y0}" rx="14" ${fill(`color-mix(in oklab, ${bad} 9%, transparent)`)}/>`;
    // Hatch: 45-degree segments computed inside the box (no pattern ids: two rulers can share a stage).
    const ix0 = z.x0 + 5, ix1 = z.x1 - 5, iy0 = z.y0 + 5, iy1 = z.y1 - 5;
    let d = '';
    for (let c = ix0 + iy0 + 14; c < ix1 + iy1; c += 14) {
      const xa = Math.max(ix0, c - iy1), xb = Math.min(ix1, c - iy0);
      if (xb - xa < 3) continue;
      d += `M${xa.toFixed(1)} ${(c - xa).toFixed(1)}L${xb.toFixed(1)} ${(c - xb).toFixed(1)}`;
    }
    svg += `<path${zn} d="${d}" ${stroke(`color-mix(in oklab, ${bad} 38%, transparent)`, 2.5)}/>`
      + `<rect${zn} x="${z.x0}" y="${z.y0}" width="${z.x1 - z.x0}" height="${z.y1 - z.y0}" rx="14" ${stroke(bad, 2.5, 'stroke-dasharray:7 6')}/>`;
    const text = o.zoneText ?? 'no place', sub = o.zoneSub ?? '0 and below';
    if (text) over += `<span${zn} class="nl-zone-word" style="left:${z.x0}px;top:${z.y1 + 8}px">${esc(text)}</span>`;
    if (sub) over += `<span${zn} class="nl-zone-sub" style="left:${z.x0}px;top:${z.y1 + 32}px">${esc(sub)}</span>`;
  }
  return { svg: base.svg + svg, over: base.over + over, at };
}

/**
 * A value on the powers ruler. value > 0 inside kMin..kMax: markerSvg at step log_b(value) (all markerSvg options;
 * place 'step' on a tick, 'between' off one). value <= 0: a ball resting in the no-place box at slot i of n (o.slot,
 * o.of), its chip (o.text, default the value) above it; o.fall: it drops in (CSS, once per paint that passes it).
 * Off the ends (or no box): place 'off', nothing drawn. Returns { svg, over, hit, place, k, x, y }.
 * size: the chip's size class (default none on a step, 'sm' in the box); either way the chip text is at least
 * 17 design px (class nl-pchip), so it reads 14 px at a 0.84 host scale.
 * @opts text, math, tone, grab, lift, below, pop, fall, slot, of, size
 */
export function powerMarkerSvg(pr, value, o = {}) {
  const k = pr.stepOf(value);
  if (k != null) {
    if (k < pr.kMin - 1e-9 || k > pr.kMax + 1e-9) return { svg: '', over: '', hit: null, place: 'off', k, x: null, y: null };
    const m = markerSvg(pr, k, { ...o, chipCls: 'nl-pchip' });
    return { ...m, place: Number.isInteger(k) ? 'step' : 'between', k, x: pr.x(k), y: pr.y };
  }
  const spot = pr.zoneSlot?.(o.slot ?? 0, o.of ?? 1);
  if (!spot) return { svg: '', over: '', hit: null, place: 'off', k: null, x: null, y: null };
  const c = col(o.tone ?? 'bad'), r = 13, drop = Math.round(spot.y - (pr.y - (o.lift ?? 46)));
  const anim = o.fall ? ` class="nl-fall" style="--fall:${drop}px;--d:${o.pop ?? 0}s"` : '';
  const svg = `<g${anim}>${cushionCircle(spot.x, spot.y, r, c)}</g>`;
  const text = o.text ?? fmtNum(value).replace('-', '\u2212');
  const over = text !== '' ? chip(text, spot.x, spot.y - r - 18, { tone: o.tone ?? 'bad', size: o.size ?? 'sm', math: o.math, cls: o.fall ? 'nl-fall nl-pchip' : 'nl-pchip', delay: o.fall ? (o.pop ?? 0) : undefined })
    .replace('style="', `style="--fall:${drop}px;`) : '';
  return { svg, over, hit: { x: spot.x, y: spot.y, r: r + 16 }, place: 'none', k: null, x: spot.x, y: spot.y };
}

/** NUMBER_LINE_CSS plus the powers ruler's parts (fall, box words, b^k labels, marker chips). Add it to the scene CSS.
 * Text floor: every powers-ruler text is at least 17 design px (labelSize too: keep it >= 18), so it reads 14 px at a
 * 0.84 host scale (content-block side panel at 1280x720). */
export const POWERS_RULER_CSS = NUMBER_LINE_CSS + `
.nl-pow { white-space: nowrap; }
.nl-pow .sim-sup { line-height: 1; vertical-align: 0.55em; font-size: max(17px, 0.68em); }
.nl-pfrac .sim-frac { font-size: max(17px, 0.82em); }
.nl-zone-word { position: absolute; font-weight: 800; font-size: 17px; color: var(--sim-label); white-space: nowrap; line-height: 1.2; }
.nl-zone-sub { position: absolute; font-weight: 700; font-size: 17px; color: var(--sim-label-muted); white-space: nowrap; line-height: 1.2; }
.sv-stage .nl-pchip:not(.sv-chip--big) { font-size: 18px; }
.sv-stage .nl-pchip.sv-chip--sm { font-size: 17px; }
.sv-stage .nl-pchip .sim-sup, .sv-stage .nl-pchip .sim-sub { font-size: max(17px, 0.72em); }
.sv-stage .nl-fall { animation: nl-fall 0.75s cubic-bezier(0.45, 0, 0.75, 0.4) both; animation-delay: var(--d, 0s); }
@keyframes nl-fall { from { translate: 0 calc(-1 * var(--fall, 80px)); opacity: 0.2; } 12% { opacity: 1; } 72% { translate: 0 0; } 86% { translate: 0 -7px; } to { translate: 0 0; } }
`;

// -- Senior-school extensions: interval rays, wavy-curve sign bands, dot plots -------------------

const f1 = (v) => (+v).toFixed(1);

/**
 * Draw a linear-inequality interval or ray on number line nl with filled (closed) / hollow (open)
 * endpoints and infinite ray arrowheads.
 * @opts tone, lift (0: on the track, or px above), width (8), r (8), text (override chip; false hides), chipLift (36)
 */
export function intervalRaySvg(nl, specOrOpts, o = {}) {
  const spec = specOrOpts && typeof specOrOpts.contains === 'function' ? specOrOpts : intervalRaySpec(specOrOpts);
  const tone = o.tone ?? spec.tone ?? 1;
  const c = col(tone);
  const y = nl.y - (o.lift ?? 0);
  const w = o.width ?? 8, r = o.r ?? 8;
  const xa = spec.infLeft ? nl.x0 - 20 : nl.x(Math.max(nl.min, Math.min(nl.max, spec.from)));
  const xb = spec.infRight ? nl.x1 + 20 : nl.x(Math.max(nl.min, Math.min(nl.max, spec.to)));
  let svg = '', over = '';

  // Drop guides when lifted above the track
  if ((o.lift ?? 0) > 6) {
    if (!spec.infLeft) svg += `<line x1="${f1(xa)}" y1="${f1(nl.y)}" x2="${f1(xa)}" y2="${f1(y)}" ${stroke(c, 2, 'stroke-dasharray:5 4;opacity:0.6')}/>`;
    if (!spec.infRight) svg += `<line x1="${f1(xb)}" y1="${f1(nl.y)}" x2="${f1(xb)}" y2="${f1(y)}" ${stroke(c, 2, 'stroke-dasharray:5 4;opacity:0.6')}/>`;
  }

  // Shaded highlight band behind ray
  svg += `<rect x="${f1(Math.min(xa, xb))}" y="${f1(y - w * 1.1)}" width="${f1(Math.max(4, Math.abs(xb - xa)))}" height="${f1(w * 2.2)}" rx="${f1(w * 1.1)}" ${fill(c, 'opacity:0.18')}/>`;
  // Solid thick ray bar
  svg += `<line x1="${f1(xa)}" y1="${f1(y)}" x2="${f1(xb)}" y2="${f1(y)}" ${stroke(c, w)}/>`;

  // Infinite ray arrowheads
  if (spec.infLeft) {
    svg += `<path d="M${f1(xa - 14)} ${f1(y)}L${f1(xa + 4)} ${f1(y - 10)}L${f1(xa + 4)} ${f1(y + 10)}Z" ${fill(c)}/>`;
  }
  if (spec.infRight) {
    svg += `<path d="M${f1(xb + 14)} ${f1(y)}L${f1(xb - 4)} ${f1(y - 10)}L${f1(xb - 4)} ${f1(y + 10)}Z" ${fill(c)}/>`;
  }

  // Open (hollow) or closed (filled) endpoint circles
  const dot = (px, open) => (open
    ? `<circle cx="${f1(px)}" cy="${f1(y)}" r="${f1(r)}" style="fill:var(--sim-bg-surface);stroke:${c};stroke-width:3.5"/>`
    : `<circle cx="${f1(px)}" cy="${f1(y)}" r="${f1(r)}" style="fill:${c};stroke:var(--sim-bg-surface);stroke-width:2.5"/>`);
  if (!spec.infLeft && spec.from >= nl.min - EPS && spec.from <= nl.max + EPS) svg += dot(xa, spec.openFrom);
  if (!spec.infRight && spec.to >= nl.min - EPS && spec.to <= nl.max + EPS) svg += dot(xb, spec.openTo);

  const label = o.text !== undefined ? o.text : (spec.label ?? spec.notation);
  if (label) {
    const mx = Math.max(nl.rect.x + 68, Math.min(nl.rect.x + nl.rect.w - 68, (xa + xb) / 2));
    over += chip(label, mx, y - (o.chipLift ?? 34), { tone, size: 'sm' });
  }
  return { svg, over };
}

/**
 * Draw a wavy-curve +/- derivative sign strip above number line nl (Class 12 monotonicity & extrema).
 * @opts lift (52), amp (22), posTone ('good'), negTone ('bad'), showExtrema (true), showArrows (true)
 */
export function signBandsSvg(nl, spec, o = {}) {
  const posCol = col(o.posTone ?? 'good');
  const negCol = col(o.negTone ?? 'bad');
  const baseY = nl.y - (o.lift ?? 52);
  const amp = o.amp ?? 22;
  let svg = '', over = '';

  // Dashed zero baseline for f'(x)
  svg += `<line x1="${f1(nl.x0 - 12)}" y1="${f1(baseY)}" x2="${f1(nl.x1 + 12)}" y2="${f1(baseY)}" ${stroke('var(--sim-label-muted)', 1.8, 'stroke-dasharray:6 5;opacity:0.6')}/>`;

  // Shaded sign bands + wavy curve lobes
  let waveD = '';
  spec.intervals.forEach((iv, i) => {
    const x0 = iv.from === -Infinity ? nl.x0 - 12 : nl.x(Math.max(nl.min, Math.min(nl.max, iv.from)));
    const x1 = iv.to === Infinity ? nl.x1 + 12 : nl.x(Math.max(nl.min, Math.min(nl.max, iv.to)));
    if (x1 - x0 < 2) return;
    const c = iv.positive ? posCol : negCol;
    const bandY = iv.positive ? baseY - amp - 6 : baseY;
    svg += `<rect x="${f1(x0)}" y="${f1(bandY)}" width="${f1(x1 - x0)}" height="${f1(amp + 6)}" rx="4" ${fill(c, 'opacity:0.16')}/>`;
    const mx = (x0 + x1) / 2;
    const peakY = iv.positive ? baseY - amp * 1.45 : baseY + amp * 1.45;
    // Wavy quadratic lobe through interval
    const seg = i === 0
      ? `M${f1(x0)} ${f1(iv.positive ? baseY - amp * 0.7 : baseY + amp * 0.7)}Q${f1(mx)} ${f1(peakY)} ${f1(x1)} ${f1(i === spec.intervals.length - 1 ? (iv.positive ? baseY - amp * 0.7 : baseY + amp * 0.7) : baseY)}`
      : i === spec.intervals.length - 1
        ? `Q${f1(mx)} ${f1(peakY)} ${f1(x1)} ${f1(iv.positive ? baseY - amp * 0.7 : baseY + amp * 0.7)}`
        : `Q${f1(mx)} ${f1(peakY)} ${f1(x1)} ${f1(baseY)}`;
    waveD += seg;

    // Sign glyph (+ or -) and crisp SVG trend arrow (never Unicode arrows missing in Nunito)
    const sy = iv.positive ? baseY - amp * 0.45 : baseY + amp * 0.78;
    const signTxt = iv.positive ? '+' : '\u2212';
    const axOff = o.showArrows !== false ? -7 : 0;
    svg += `<text x="${f1(mx + axOff)}" y="${f1(sy)}" text-anchor="middle" style="fill:${c};font-size:16px;font-weight:800;font-family:var(--sim-font-display, var(--sim-font))">${esc(signTxt)}</text>`;
    if (o.showArrows !== false) {
      const ax0 = mx + 2, ay0 = iv.positive ? sy - 1 : sy - 9;
      const ax1 = mx + 12, ay1 = iv.positive ? sy - 10 : sy - 1;
      const h1 = iv.positive ? `M${f1(ax1 - 5)} ${f1(ay1)}H${f1(ax1)}V${f1(ay1 + 5)}` : `M${f1(ax1 - 5)} ${f1(ay1)}H${f1(ax1)}V${f1(ay1 - 5)}`;
      svg += `<path d="M${f1(ax0)} ${f1(ay0)}L${f1(ax1)} ${f1(ay1)} ${h1}" ${stroke(c, 2.2)}/>`;
    }
  });

  if (waveD) {
    svg += `<path d="${waveD}" ${stroke('var(--sim-accent)', 3.2)}/>`;
  }

  // Critical root markers + vertical drop lines + optional max/min chips
  for (const ex of spec.extrema) {
    if (ex.x < nl.min - EPS || ex.x > nl.max + EPS) continue;
    const rx = nl.x(ex.x);
    svg += `<line x1="${f1(rx)}" y1="${f1(baseY)}" x2="${f1(rx)}" y2="${f1(nl.y)}" ${stroke('var(--sim-label-muted)', 2, 'stroke-dasharray:4 4;opacity:0.65')}/>`;
    svg += `<circle cx="${f1(rx)}" cy="${f1(baseY)}" r="6" style="fill:var(--sim-accent);stroke:var(--sim-bg-surface);stroke-width:2.5"/>`;
    if (o.showExtrema !== false && ex.kind !== 'inflection') {
      const label = ex.kind === 'max' ? 'max' : 'min';
      const tone = ex.kind === 'max' ? 'good' : 'warning';
      over += chip(label, rx, baseY - amp - 22, { tone, size: 'sm' });
    }
  }
  return { svg, over };
}

/**
 * Draw a dot-plot stack above number line nl from dotStackSpec (or raw values array).
 * @opts tone (1), r (6.5), gap (16), baseLift (22), showMean (false)
 */
export function dotStackSvg(nl, specOrValues, o = {}) {
  const spec = Array.isArray(specOrValues) ? dotStackSpec(specOrValues) : specOrValues;
  const c = col(o.tone ?? 1);
  const r = o.r ?? 6.5, gap = o.gap ?? (r * 2 + 3.5), baseLift = o.baseLift ?? 22;
  const L = lookOf();
  let svg = '', over = '';

  for (const st of spec.stacks) {
    if (st.v < nl.min - EPS || st.v > nl.max + EPS) continue;
    const px = nl.x(st.v);
    for (let k = 0; k < st.count; k++) {
      const py = nl.y - baseLift - k * gap;
      svg += L.lip
        ? cushionCircle(px, py, r, c)
        : `<circle cx="${f1(px)}" cy="${f1(py)}" r="${f1(r)}" style="fill:${c};stroke:var(--sim-bg-surface);stroke-width:2"/>`;
    }
  }

  if (o.showMean && spec.mean != null && spec.mean >= nl.min - EPS && spec.mean <= nl.max + EPS) {
    const mx = nl.x(spec.mean), topY = nl.y - baseLift - spec.maxCount * gap - 10;
    svg += `<line x1="${f1(mx)}" y1="${f1(topY)}" x2="${f1(mx)}" y2="${f1(nl.y)}" ${stroke('var(--sim-accent)', 2.5, 'stroke-dasharray:5 4')}/>`;
    over += chip(`mean = ${fmtNum(spec.mean, { dp: 2 })}`, mx, topY - 12, { tone: 'accent', size: 'sm' });
  }
  return { svg, over, spec };
}
