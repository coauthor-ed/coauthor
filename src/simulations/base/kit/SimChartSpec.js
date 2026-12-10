/**
 * SimChartSpec - the render-agnostic half of the chart frame: plot rect, scale
 * maps (px, py, vx, vy, band, optional py2, vy2) and tick lists. No DOM, no
 * canvas. Drawn by SimChart.js (SVG in the DOM stage) and SimChartCanvas.js
 * (2D canvas).
 * Also provides pure statistics/geography data specs: densityHistogramSpec,
 * ogiveSpec, boxplotSpec, scatterStats, piTicks, logTicks, timeAxis.
 */
const MINUS = '\u2212';
const PI_SYM = '\u03c0';

function gcdInt(a, b) {
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  while (b) { const t = a % b; a = b; b = t; }
  return a || 1;
}

export function niceTicks(min, max, want = 5) {
  const span = max - min, raw = span / want, k = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * k).find((s) => span / s <= want + 0.5) ?? 10 * k;
  const out = [];
  for (let v = Math.ceil(min / step - 1e-9) * step; v <= max + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

/** Format a multiple of pi nicely: 0, pi/2, -pi, 3pi/2, 2pi, etc. */
function fmtPiValue(v, step = Math.PI / 2) {
  if (Math.abs(v) < 1e-9) return '0';
  const ratio = v / Math.PI;
  // Detect small denominator up to 12
  let bestD = 1, bestN = Math.round(ratio), bestErr = Math.abs(ratio - bestN);
  for (const d of [1, 2, 3, 4, 6, 8, 12]) {
    const n = Math.round(ratio * d);
    const err = Math.abs(ratio - n / d);
    if (err < bestErr - 1e-7) { bestErr = err; bestN = n; bestD = d; }
  }
  if (bestErr > 1e-4) {
    const s = +Math.abs(v).toFixed(2);
    return (v < 0 ? MINUS : '') + s;
  }
  const g = gcdInt(bestN, bestD);
  const n = Math.abs(bestN) / g, d = bestD / g;
  const sign = bestN < 0 ? MINUS : '';
  const numPart = n === 1 ? PI_SYM : `${n}${PI_SYM}`;
  return d === 1 ? `${sign}${numPart}` : `${sign}${numPart}/${d}`;
}

/** Radian ticks as [{ v, text }] spaced by step (default pi/2). */
export function piTicks(min, max, step = Math.PI / 2) {
  if (!(max > min)) throw new Error('piTicks: min must be < max');
  if (!(step > 0)) throw new Error('piTicks: step must be > 0');
  const out = [];
  const k0 = Math.ceil(min / step - 1e-9);
  const k1 = Math.floor(max / step + 1e-9);
  for (let k = k0; k <= k1; k++) {
    const v = +(k * step).toFixed(10);
    out.push({ v, text: fmtPiValue(v, step) });
  }
  return out;
}

/** Logarithmic (base-10) ticks: decades plus 2 and 5 sub-ticks. Throws if min <= 0. */
export function logTicks(min, max) {
  if (!(min > 0)) throw new Error('logTicks: min must be > 0');
  if (!(max > min)) throw new Error('logTicks: min must be < max');
  const e0 = Math.floor(Math.log10(min));
  const e1 = Math.ceil(Math.log10(max));
  const decades = e1 - e0;
  const subs = decades <= 3 ? [1, 2, 5] : [1];
  const out = [];
  for (let e = e0; e <= e1; e++) {
    const base = 10 ** e;
    for (const m of subs) {
      const v = +(m * base).toFixed(10);
      if (v >= min * (1 - 1e-9) && v <= max * (1 + 1e-9)) out.push(v);
    }
  }
  return out;
}

function makeScale(ax, p0, p1) {
  const isLog = ax.scale === 'log10';
  if (isLog) {
    if (!(ax.min > 0)) throw new Error('chartFrame: log10 scale requires min > 0');
    const l0 = Math.log10(ax.min), l1 = Math.log10(ax.max), span = l1 - l0;
    return {
      toPx: (v) => p0 + ((Math.log10(Math.max(1e-300, v)) - l0) / span) * (p1 - p0),
      toVal: (p) => 10 ** (l0 + ((p - p0) / (p1 - p0)) * span),
    };
  }
  const span = ax.max - ax.min;
  return {
    toPx: (v) => p0 + ((v - ax.min) / span) * (p1 - p0),
    toVal: (p) => ax.min + ((p - p0) / (p1 - p0)) * span,
  };
}

/** Plot area inside rect, leaving room for tick labels and titles. @opts rect, x, y, y2, rightPad */
export function chartFrame(o = {}) {
  const r = o.rect ?? { x: 0, y: 0, w: 648, h: 360 };
  const rawX = o.x ?? {}, rawY = o.y ?? {}, rawY2 = o.y2 ?? null;
  if (!rawX.cats && !(rawX.max > rawX.min)) throw new Error('chartFrame: x needs min < max, or cats');
  if (!(rawY.max > rawY.min)) throw new Error('chartFrame: y needs min < max');
  if (rawY2 && !(rawY2.max > rawY2.min)) throw new Error('chartFrame: y2 needs min < max');
  const X = rawX.scale === 'pi' && !rawX.fmt ? { ...rawX, fmt: (v) => fmtPiValue(v, rawX.step ?? Math.PI / 2) } : rawX;
  const Y = rawY;
  const Y2 = rawY2;
  const left = (Y.label ? 30 : 8) + 46, bottom = (X.label ? 30 : 6) + 32;
  const defaultRight = Y2 ? (Y2.label ? 72 : 56) : 18;
  const right = o.rightPad != null ? (Y2 ? Math.max(56, o.rightPad) : o.rightPad) : defaultRight;
  const plot = { x: r.x + left, y: r.y + 18, w: r.w - left - right, h: r.h - bottom - 18 };
  const n = X.cats?.length ?? 0;

  const sx = n ? null : makeScale(X, plot.x, plot.x + plot.w);
  const sy = makeScale(Y, plot.y + plot.h, plot.y);
  const sy2 = Y2 ? makeScale(Y2, plot.y + plot.h, plot.y) : null;

  const xticks = n
    ? []
    : X.ticks ?? (X.scale === 'pi'
      ? piTicks(X.min, X.max, X.step ?? Math.PI / 2).map((t) => t.v)
      : X.scale === 'log10'
        ? logTicks(X.min, X.max)
        : niceTicks(X.min, X.max, Math.max(3, Math.floor(plot.w / 90))));
  const yticks = Y.ticks ?? (Y.scale === 'log10' ? logTicks(Y.min, Y.max) : niceTicks(Y.min, Y.max));

  const frame = {
    rect: r, plot, x: X, y: Y,
    px: (v) => (n ? plot.x + (v + 0.5) * (plot.w / n) : sx.toPx(v)),
    py: (v) => sy.toPx(v),
    vx: (x) => (n ? (x - plot.x) / (plot.w / n) - 0.5 : sx.toVal(x)),
    vy: (y) => sy.toVal(y),
    band: (i) => ({ x: plot.x + i * (plot.w / n), w: plot.w / n }),
    xticks,
    yticks,
    piTicks,
    logTicks,
  };
  if (Y2) {
    frame.y2 = Y2;
    frame.py2 = (v) => sy2.toPx(v);
    frame.vy2 = (y) => sy2.toVal(y);
    frame.y2ticks = Y2.ticks ?? (Y2.scale === 'log10' ? logTicks(Y2.min, Y2.max) : niceTicks(Y2.min, Y2.max));
  }
  return frame;
}

// -- Time axis: dates on x ---------------------------------------------------------------
// x is a day number (whole days since 1970-01-01, by the calendar date, never the clock or
// time zone), so chartFrame, histogramSvg, traceSvg and the canvas twins need nothing new.
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 86400000;

/** A date as a day number: 'YYYY-MM-DD', a Date (its local calendar date) or a day number (returned as is). */
export function dayNumber(d) {
  if (typeof d === 'number') return Math.floor(d);
  if (d instanceof Date) return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(d));
  if (!m) throw new Error(`dayNumber: "${d}" is not YYYY-MM-DD`);
  return Math.round(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS);
}

/** A day number as short, locale-free text: '3 Mar'; { year: true } '3 Mar 2024'; { month: true } 'Mar 2024'. */
export function dayText(n, o = {}) {
  const t = new Date(Math.floor(n) * DAY_MS), y = t.getUTCFullYear(), mo = MON[t.getUTCMonth()];
  if (o.month) return `${mo} ${y}`;
  return `${t.getUTCDate()} ${mo}${o.year ? ` ${y}` : ''}`;
}

const firstOfMonth = (n) => { const t = new Date(n * DAY_MS); return Math.round(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1) / DAY_MS); };
const addMonths = (n, k) => { const t = new Date(n * DAY_MS); return Math.round(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + k, 1) / DAY_MS); };

/**
 * An x axis of dates, binned by day or week. Spread it into chartFrame's x:
 *   const T = timeAxis({ from: '2024-03-01', to: '2024-04-15', bin: 'week' });
 *   const f = chartFrame({ rect, x: { ...T, label: 'Week starting' }, y: { min: 0, max: 40, label: 'Count' } });
 *   histogramSvg(f, T.bins(dates)); traceSvg(f, rows.map((r) => ({ x: T.x(r.date), y: r.v })));
 * @opts from, to (dates as dayNumber takes), bin 'day' | 'week', weekStart (0 Sun .. 6 Sat, default 1 Mon), want (ticks, default 6)
 * Returns { min, max, ticks, fmt, bin, x(date), binOf(date), bins(dates, { tone }) }. x(date) puts a point mid-bin,
 * over its bar. Day ticks sit mid-day (under the day's bar), week ticks on the week's first day (the bar's left edge).
 * Ticks step 1, 2, 7 or 14 days (2, 4 weeks), else 1, 2, 3, 6 or 12 months on the 1st, the year on the first tick
 * and on January. Label the axis with what a tick means ('Date', 'Week starting').
 */
export function timeAxis(o = {}) {
  const span = o.bin === 'week' ? 7 : 1;
  const ws = o.weekStart ?? 1;
  // 1970-01-01 was a Thursday (weekday 4).
  const start = (n) => (span === 7 ? n - ((((n + 4 - ws) % 7) + 7) % 7) : n);
  const lo = start(dayNumber(o.from)), hi = start(dayNumber(o.to)) + span;
  if (!(hi > lo)) throw new Error('timeAxis: from must be on or before to');
  const want = o.want ?? 6, days = hi - lo;
  let ticks = [], fmt;
  const step = (span === 7 ? [7, 14, 28] : [1, 2, 7, 14]).find((s) => days / s <= want + 0.5);
  if (step) {
    // Day bins: a tick mid-day, under its bar; week bins: on each week's start, under its left edge (no tick at the
    // axis end: no week starts there).
    for (let v = lo; v < hi; v += step) ticks.push(span === 1 ? v + 0.5 : v);
    const y0 = new Date(lo * DAY_MS).getUTCFullYear();
    fmt = (v) => dayText(v, { year: new Date(Math.floor(v) * DAY_MS).getUTCFullYear() !== y0 && v === ticks.find((t) => new Date(t * DAY_MS).getUTCFullYear() !== y0) });
  } else {
    const ms = [1, 2, 3, 6, 12].find((k) => days / (30.44 * k) <= want + 0.5) ?? 12;
    let v = firstOfMonth(lo);
    if (v < lo) v = addMonths(v, 1);
    while (new Date(v * DAY_MS).getUTCMonth() % ms) v = addMonths(v, 1);
    for (; v <= hi; v = addMonths(v, ms)) ticks.push(v);
    fmt = (v) => (v === ticks[0] || new Date(Math.floor(v) * DAY_MS).getUTCMonth() === 0 ? dayText(v, { month: true }) : MON[new Date(Math.floor(v) * DAY_MS).getUTCMonth()]);
  }
  const binOf = (d) => Math.floor((start(dayNumber(d)) - lo) / span);
  return {
    min: lo, max: hi, ticks, fmt, bin: span === 7 ? 'week' : 'day', label: o.label,
    x: (d) => start(dayNumber(d)) + span / 2,
    binOf,
    /** Counts per bin, empty bins included: [{ x0, x1, n, tone }]; dates outside the axis are left out. */
    bins: (dates, b = {}) => {
      const out = Array.from({ length: days / span }, (_, i) => ({ x0: lo + i * span, x1: lo + (i + 1) * span, n: 0, ...(b.tone != null ? { tone: b.tone } : {}) }));
      for (const d of dates) { const i = binOf(d); if (i >= 0 && i < out.length) out[i].n++; }
      return out;
    },
  };
}

// -- Statistics & Geography pure data specs (no DOM / no Canvas) --------------------------

/**
 * Unequal-width density histogram spec (adjusted frequency = freq * baseWidth / width).
 * classes: [{ lo, hi, freq, label?, tone? }], o: { baseWidth? }.
 * Returns { bins, baseWidth, modalClassIndex, modeEstimate, modeY, modeDiagonals, polygonPts, maxHeight }.
 */
export function densityHistogramSpec(classes, o = {}) {
  const list = (classes ?? []).filter((c) => c && c.hi > c.lo);
  if (!list.length) {
    return { bins: [], baseWidth: 1, modalClassIndex: -1, modeEstimate: NaN, modeY: 0, modeDiagonals: [], polygonPts: [], maxHeight: 0 };
  }
  const widths = list.map((c) => c.hi - c.lo);
  const baseWidth = o.baseWidth > 0 ? o.baseWidth : Math.min(...widths);
  const bins = list.map((c) => {
    const width = c.hi - c.lo;
    const freq = Math.max(0, Number(c.freq) || 0);
    const height = (freq * baseWidth) / width;
    const area = height * width;
    return {
      x0: c.lo, x1: c.hi, freq, width, height, area,
      ...(c.label != null ? { label: c.label } : {}),
      ...(c.tone != null ? { tone: c.tone } : {}),
    };
  });
  let modalClassIndex = 0;
  for (let i = 1; i < bins.length; i++) {
    if (bins[i].height > bins[modalClassIndex].height) modalClassIndex = i;
  }
  const m = bins[modalClassIndex];
  const h1 = m.height;
  const h0 = modalClassIndex > 0 ? bins[modalClassIndex - 1].height : 0;
  const h2 = modalClassIndex < bins.length - 1 ? bins[modalClassIndex + 1].height : 0;
  const denom = 2 * h1 - h0 - h2;
  const t = denom > 1e-12 ? (h1 - h0) / denom : 0.5;
  const modeEstimate = m.x0 + t * m.width;
  const modeY = h0 + t * (h1 - h0);
  const modeDiagonals = [
    [{ x: m.x0, y: h0 }, { x: m.x1, y: h1 }],
    [{ x: m.x0, y: h1 }, { x: m.x1, y: h2 }],
  ];
  const first = bins[0], last = bins[bins.length - 1];
  const polygonPts = [
    { x: first.x0 - first.width / 2, y: 0 },
    ...bins.map((b) => ({ x: (b.x0 + b.x1) / 2, y: b.height })),
    { x: last.x1 + last.width / 2, y: 0 },
  ];
  return {
    bins, baseWidth, modalClassIndex, modeEstimate, modeY, modeDiagonals, polygonPts,
    maxHeight: h1,
  };
}

/**
 * Cumulative frequency ogive spec (less-than and/or more-than).
 * classes: [{ lo, hi, freq }], o: { kind: 'less' | 'more' | 'both' }.
 * Returns { kind, lessPts, morePts, N, median: { x, y }, q1: { x, y }, q3: { x, y } }.
 */
export function ogiveSpec(classes, o = {}) {
  const list = (classes ?? []).filter((c) => c && c.hi > c.lo);
  const kind = o.kind ?? 'both';
  if (!list.length) {
    return { kind, lessPts: [], morePts: [], N: 0, median: { x: NaN, y: 0 }, q1: { x: NaN, y: 0 }, q3: { x: NaN, y: 0 } };
  }
  const N = list.reduce((s, c) => s + Math.max(0, Number(c.freq) || 0), 0);
  const lessPts = [{ x: list[0].lo, y: 0 }];
  let cum = 0;
  for (const c of list) {
    cum += Math.max(0, Number(c.freq) || 0);
    lessPts.push({ x: c.hi, y: cum });
  }
  const morePts = [];
  let rem = N;
  for (const c of list) {
    morePts.push({ x: c.lo, y: rem });
    rem -= Math.max(0, Number(c.freq) || 0);
  }
  morePts.push({ x: list[list.length - 1].hi, y: 0 });

  const quantileAt = (p) => {
    const target = p * N;
    if (N <= 0) return { x: list[0].lo, y: 0 };
    for (let i = 1; i < lessPts.length; i++) {
      const a = lessPts[i - 1], b = lessPts[i];
      if (target <= b.y + 1e-12) {
        const dy = b.y - a.y;
        const t = dy > 1e-12 ? (target - a.y) / dy : 0;
        return { x: a.x + t * (b.x - a.x), y: target };
      }
    }
    return { x: lessPts[lessPts.length - 1].x, y: target };
  };

  return {
    kind,
    lessPts,
    morePts,
    N,
    median: quantileAt(0.5),
    q1: quantileAt(0.25),
    q3: quantileAt(0.75),
  };
}

function sortedQuantile(sorted, p) {
  const n = sorted.length;
  if (!n) return NaN;
  if (n === 1) return sorted[0];
  const idx = p * (n - 1);
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

/**
 * Five-number summary + Tukey 1.5*IQR outlier spec for one or more groups.
 * groups: [{ label, values: number[], tone? }].
 * Returns [{ label, min, q1, median, q3, max, iqr, outliers, tone }].
 */
export function boxplotSpec(groups) {
  return (groups ?? []).map((g, i) => {
    const s = (g.values ?? []).filter((v) => Number.isFinite(v)).slice().sort((a, b) => a - b);
    if (!s.length) {
      return { label: g.label ?? `Group ${i + 1}`, min: NaN, q1: NaN, median: NaN, q3: NaN, max: NaN, iqr: 0, outliers: [], tone: g.tone ?? (i % 8) + 1 };
    }
    const q1 = sortedQuantile(s, 0.25);
    const median = sortedQuantile(s, 0.5);
    const q3 = sortedQuantile(s, 0.75);
    const iqr = q3 - q1;
    const loFence = q1 - 1.5 * iqr;
    const hiFence = q3 + 1.5 * iqr;
    const outliers = [];
    const inliers = [];
    for (const v of s) {
      if (v < loFence || v > hiFence) outliers.push(v);
      else inliers.push(v);
    }
    const min = inliers.length ? inliers[0] : s[0];
    const max = inliers.length ? inliers[inliers.length - 1] : s[s.length - 1];
    return {
      label: g.label ?? `Group ${i + 1}`,
      min, q1, median, q3, max, iqr, outliers,
      tone: g.tone ?? (i % 8) + 1,
    };
  });
}

/**
 * OLS linear regression and Pearson correlation statistics for scatter points.
 * pts: [{ x, y, label?, tone? }].
 * Returns { n, meanX, meanY, r, r2, slope, intercept, lineAt(x), residuals }.
 */
export function scatterStats(pts) {
  const list = (pts ?? []).filter((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
  const n = list.length;
  if (!n) {
    return { n: 0, meanX: 0, meanY: 0, r: 0, r2: 0, slope: 0, intercept: 0, lineAt: () => 0, residuals: [] };
  }
  const meanX = list.reduce((s, p) => s + p.x, 0) / n;
  const meanY = list.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of list) {
    const dx = p.x - meanX, dy = p.y - meanY;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const slope = sxx > 1e-12 ? sxy / sxx : 0;
  const intercept = meanY - slope * meanX;
  const r = sxx > 1e-12 && syy > 1e-12 ? sxy / Math.sqrt(sxx * syy) : 0;
  const r2 = r * r;
  const lineAt = (x) => slope * x + intercept;
  const residuals = list.map((p) => p.y - lineAt(p.x));
  return { n, meanX, meanY, r, r2, slope, intercept, lineAt, residuals };
}
