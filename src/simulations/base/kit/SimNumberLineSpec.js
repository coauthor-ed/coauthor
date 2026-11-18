/**
 * SimNumberLineSpec - the render-agnostic half of the number line: layout,
 * scale maps (x(v), v(px), snap), tick lists, fraction labels. No DOM, no
 * canvas. Two thin renderers draw it: SimNumberLine.js (SVG in the DOM stage)
 * and SimNumberLineCanvas.js (2D canvas).
 */
import { fmtNum } from './SimText.js';

const EPS = 1e-9;
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));

/** A value as a fraction part (whole numbers stay plain). */
export function fracLabel(v, den) {
  const n = Math.round(v * den);
  if (Math.abs(v * den - n) > 1e-6) return fmtNum(v, { dp: 2 });
  if (n % den === 0) return fmtNum(n / den);
  const g = gcd(Math.abs(n), den);
  return ['frac', (n < 0 ? '\u2212' : '') + Math.abs(n) / g, den / g];
}

/**
 * Layout in rect (stage px); the line sits at `at` (0.55) of rect.h.
 * @opts rect, min, max, step, minor, labels, den, snap, pad, dp, at, minorLabels
 */
export function numberLine(o = {}) {
  const r = o.rect ?? { x: 0, y: 0, w: 648, h: 300 };
  const { min, max } = o;
  const step = o.step ?? 1, minor = o.minor ?? 0;
  if (!(Number.isFinite(min) && Number.isFinite(max) && min < max)) throw new Error('numberLine: min must be below max');
  if (!(step > 0)) throw new Error('numberLine: step must be > 0');
  if ((max - min) / step > 40 + EPS) throw new Error('numberLine: more than 40 major ticks; raise step');
  const pad = o.pad ?? 34;
  const x0 = r.x + pad, x1 = r.x + r.w - pad, y = r.y + r.h * (o.at ?? 0.55);
  const x = (v) => x0 + ((v - min) / (max - min)) * (x1 - x0);
  const v = (px) => min + ((px - x0) / (x1 - x0)) * (max - min);
  const snapStep = o.snap ?? (minor ? step / minor : step);
  const snap = (px) => Math.max(min, Math.min(max, +(Math.round((v(px) - min) / snapStep) * snapStep + min).toFixed(10)));
  const den = o.den ?? Math.round(1 / (minor ? step / minor : step));
  const dp = o.dp ?? Math.max(0, -Math.floor(Math.log10(step) + EPS));
  const label = (val) => (o.labels === 'none' ? null : o.labels === 'frac' ? fracLabel(val, den) : o.labels === 'dec' ? fmtNum(val, { dp }) : fmtNum(Math.round(val)));
  const n = Math.round((max - min) / step);
  const gap = (x1 - x0) / n;
  // Thin labels on a narrow line: every k-th major keeps its number.
  const need = o.labels === 'dec' ? 18 + dp * 11 : 30;
  const every = Math.max(1, Math.ceil(need / gap));
  const ticks = [];
  for (let i = 0; i <= n; i++) {
    const val = +(min + i * step).toFixed(10);
    ticks.push({ v: val, major: true, label: i % every === 0 ? label(val) : null });
    if (minor && i < n) for (let j = 1; j < minor; j++) {
      const mv = +(val + (j * step) / minor).toFixed(10);
      const room = gap / minor >= 30 && every === 1;
      ticks.push({ v: mv, major: false, label: o.labels === 'frac' && o.minorLabels !== false && room ? label(mv) : null });
    }
  }
  return { rect: r, min, max, step, minor, x0, x1, y, x, v, snap, ticks, den, zones: null };
}

/** The 0-1 chance line with zone words. @opts rect */
export function probTrack(o = {}) {
  const nl = numberLine({ ...o, min: 0, max: 1, step: 0.5, minor: 2, labels: 'frac', den: 4 });
  nl.zones = [
    { from: 0, to: 0, word: 'impossible', tone: 'bad' }, { from: 0, to: 0.5, word: 'unlikely', tone: 8 },
    { from: 0.5, to: 0.5, word: 'even chance', tone: 'warning' }, { from: 0.5, to: 1, word: 'likely', tone: 3 }, { from: 1, to: 1, word: 'certain', tone: 'good' },
  ];
  return nl;
}

/**
 * A powers label for step k of a times-base ruler: base^k as a number. k >= 0: '1', '3', '9', '1,000'
 * (indian: Indian grouping). k < 0: neg 'frac' -> ['frac', '1', '9'], 'dec' -> '0.01' (exact for base 10;
 * other bases fall back to frac past 4 decimals). mode 'pow' -> ['pow', base, k] (powersRulerSvg draws b^k).
 */
export function powerLabel(base, k, o = {}) {
  if (o.mode === 'pow') return ['pow', String(base), k];
  if (k >= 0) return fmtNum(base ** k, { indian: !!o.indian });
  const n = -k, neg = o.neg ?? (base === 10 ? 'dec' : 'frac');
  if (neg === 'dec') {
    if (base === 10) return '0.' + '0'.repeat(n - 1) + '1';
    const v = base ** k;
    for (let dp = 1; dp <= 4; dp++) if (Math.abs(+v.toFixed(dp) - v) < 1e-12) return v.toFixed(dp);
  }
  let d = 1;
  for (let i = 0; i < n; i++) d *= base;
  return ['frac', '1', fmtNum(d, { indian: !!o.indian })];
}

// Rough label width in px at a font size (for thinning; real text is measured by the browser).
function labelW(lab, size) {
  if (lab == null) return 0;
  if (Array.isArray(lab) && lab[0] === 'frac') return Math.max(String(lab[1]).length, String(lab[2]).length) * size * 0.62 + 8;
  if (Array.isArray(lab) && lab[0] === 'pow') return (String(lab[1]).length + String(lab[2]).length * 0.72) * size * 0.62 + 6;
  return String(lab).length * size * 0.6 + 4;
}

/**
 * The powers ruler ("times-b ruler"): evenly spaced integer steps k = kMin..kMax, each labelled base^k, so a
 * value sits at step log_b(value). Same shape as numberLine() in STEP space (min/max = kMin/kMax, x(k), v(px),
 * snap, ticks), so markerSvg / hopSvg / spanSvg work on it unchanged (pass a step, or nl.stepOf(value)).
 * Draw it with powersRulerSvg (SimNumberLine.js); numberLineSvg draws it too, except labels mode 'pow'.
 * Extras: base, xOf(value) (px, or null for value <= 0 or off the ends), stepOf(value) (log_b, or null),
 * valueAt(k), labelOf(k), zone ({ x0, x1, y0, y1 } the "no place" box left of the ruler for 0 and negatives,
 * kept apart from the track; null with zone: false), zoneSlot(i, n) -> { x, y } rest spot of fallen marker i
 * of n, steps ('below' | 'above' | false: the row of step numbers), every / stepEvery (thinning: a step number shows when k % stepEvery == 0; every
 * is a rough count only: labels thin greedily out from step 1, each clearing its neighbour), labelSize.
 * @opts rect, base (10, > 1), kMin, kMax, pad (34), at (0.55), labels ('num' | 'pow'), neg ('frac' | 'dec';
 * default dec for base 10, frac otherwise), indian, labelSize (20; used for thinning), steps ('below'),
 * zone (true), zoneW (15% of the width, 64..116), zoneGap (58: clear px between the box and the track's start)
 */
export function powersRuler(o = {}) {
  const r = o.rect ?? { x: 0, y: 0, w: 648, h: 300 };
  const base = o.base ?? 10, kMin = o.kMin ?? -2, kMax = o.kMax ?? 3;
  if (!(base > 1)) throw new Error('powersRuler: base must be above 1');
  if (!(Number.isInteger(kMin) && Number.isInteger(kMax) && kMin < kMax)) throw new Error('powersRuler: kMin, kMax must be integers, kMin < kMax');
  if (kMax - kMin > 40) throw new Error('powersRuler: more than 40 steps');
  const pad = o.pad ?? 34, y = r.y + r.h * (o.at ?? 0.55), size = o.labelSize ?? 20;
  let zone = null, x0 = r.x + pad;
  if (o.zone !== false) {
    const zw = o.zoneW ?? Math.max(64, Math.min(116, r.w * 0.15));
    zone = { x0: r.x + 4, x1: r.x + 4 + zw, y0: y - 30, y1: y + 40 };
    x0 = zone.x1 + (o.zoneGap ?? 58);
  }
  const x1 = r.x + r.w - pad;
  const x = (k) => x0 + ((k - kMin) / (kMax - kMin)) * (x1 - x0);
  const v = (px) => kMin + ((px - x0) / (x1 - x0)) * (kMax - kMin);
  const snap = (px) => Math.max(kMin, Math.min(kMax, Math.round(v(px))));
  const lo = { mode: o.labels === 'pow' ? 'pow' : 'num', neg: o.neg, indian: o.indian };
  const labelOf = (k) => powerLabel(base, k, lo);
  const gap = (x1 - x0) / (kMax - kMin);
  // Labels thin greedily out from step 0 (1 always shows): a label keeps its place when it clears its kept
  // neighbour by 4 px (widths are generous estimates), so small numbers stay dense where long ones would collide.
  const lab = {}, half = (k) => labelW(lab[k], Array.isArray(lab[k]) ? size + 2 : size) / 2;   // as powersRulerSvg draws them
  for (let k = kMin; k <= kMax; k++) lab[k] = labelOf(k);
  const kept = new Set();
  const k0 = Math.max(kMin, Math.min(kMax, 0));
  kept.add(k0);
  for (let k = k0 + 1, last = k0; k <= kMax; k++) if (x(k) - half(k) >= x(last) + half(last) + 4) { kept.add(k); last = k; }
  for (let k = k0 - 1, last = k0; k >= kMin; k--) if (x(k) + half(k) <= x(last) - half(last) - 4) { kept.add(k); last = k; }
  const every = kept.size === kMax - kMin + 1 ? 1 : Math.ceil((kMax - kMin + 1) / kept.size);
  const stepNeed = (String(Math.max(-kMin, kMax)).length + (kMin < 0 ? 1 : 0)) * 10 + 10;   // step numbers at 16 px
  const stepEvery = Math.max(1, Math.ceil(stepNeed / gap));
  const keep = (k, n) => ((k % n) + n) % n === 0;
  const ticks = [];
  for (let k = kMin; k <= kMax; k++) ticks.push({ v: k, major: true, label: kept.has(k) ? lab[k] : null, step: keep(k, stepEvery) });
  const stepOf = (val) => {
    if (!(val > 0)) return null;
    const k = Math.log(val) / Math.log(base), rk = Math.round(k);
    return Math.abs(k - rk) < 1e-9 ? rk : k;
  };
  const xOf = (val) => { const k = stepOf(val); return k == null || k < kMin - 1e-9 || k > kMax + 1e-9 ? null : x(k); };
  const zoneSlot = (i = 0, n = 1) => (zone ? { x: zone.x0 + ((zone.x1 - zone.x0) * (i + 1)) / (n + 1), y: zone.y1 - 18 } : null);
  return {
    kind: 'powers', rect: r, base, kMin, kMax, min: kMin, max: kMax, step: 1, minor: 0, den: 1, x0, x1, y, x, v, snap, ticks, zones: null,
    zone, zoneSlot, stepOf, xOf, valueAt: (k) => base ** k, labelOf, every, stepEvery,
    steps: o.steps === undefined ? 'below' : o.steps, labelSize: size,
  };
}
