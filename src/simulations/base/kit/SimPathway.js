/**
 * SimPathway.js - kit module N4: metabolic pathways as a living cell cut-away.
 *
 * One stage, three worlds, one material (SimAtom.drawBall):
 *   glycolysis  the cytosol. Glucose enters through a membrane transporter and rides a
 *               winding track past enzyme stations (soft protein lobes with an active-site
 *               cleft that close on the token as it passes). Aldolase snaps the 6C ring into
 *               two 3C tokens on forked tracks. Investment steps swallow ATP coins, payoff
 *               steps burst ATP / NADH coins toward the ledger.
 *   krebs       a mitochondrion cut-away (outer + inner membrane, cristae, matrix grain).
 *               Pyruvate arrives through a pore, acetyl-CoA docks, the metabolite token runs a
 *               ring of enzyme stations; CO2 leaves, NADH / FADH2 / ATP coins burst out.
 *   calvin      a chloroplast (double envelope, grana stacks with a light shimmer). ATP and
 *               NADPH coins arrive FROM the grana, CO2 enters, a 3C sugar leaves.
 *
 * Direct manipulation: every enzyme station is a hit target (see the returned { hits }). The
 * scene parks a wedge in a station's cleft (o.wedge = station index): tokens queue upstream
 * (o.buildup 0..1 raises a meter) and everything downstream starves (dashed, dimmed, no coins).
 *
 * Stateless: everything is a function of (spec, o). o = { t, smoothStep, wedge, dark, buildup,
 * intro, fx }. Closed resolved palette `c` only; ASCII-only JS; zero hardcoded hex/rgb.
 */
import {
  alpha, darken, lighten, mix, font, inkOn, lerp, clamp01, luma, pill,
  drawMeter, drawTwinkles, blitLayer, mulberry32, ellipse, wrapLines, MIN_PX, outBack,
} from './SimLook.js';
import { drawBall } from './SimAtom.js';
import { flashAt } from './SimFocus.js';

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
export const PATHWAY_INTRO_S = 3.4;   // the Krebs beat's arrival of pyruvate, in seconds
const LABEL_PX = 15;                  // crisp Fredoka label size matching current lesson standard
const ENZYME_R = 38;                  // station radius: the lobes, the cleft and the hit circle
const ORBIT_X = 29;                   // carbon beads orbit the "nC" badge
const ORBIT_Y = 25;
const BEAD_R = 8.5;

const smooth = (u) => { u = clamp01(u); return u * u * (3 - 2 * u); };
const isDay = (c) => luma(c.bgDeep) > 0.5;
const head = (s) => String(s ?? '').replace(/\s*\(.*\)$/, '');

const SHORT_NODE = {
  glc: 'Glucose', g6p: 'G6P', fbp: 'F-1,6-BP', g3p: 'G3P', bpg: '1,3-BPG', pyr: 'Pyruvate',
  cit: 'Citrate', akg: 'alpha-KG', scoa: 'Succinyl-\nCoA', suc: 'Succinate', mal: 'Malate', oaa: 'OAA',
  rubp: 'RuBP', pga: '3-PGA', out: 'Glucose',
};

/** Which closed-palette token each ledger metabolite is drawn in. */
export const PATHWAY_COIN_TONE = { ATP: 'gold', NADH: 's1', FADH2: 's5', NADPH: 's3', CO2: 'waste', Glucose: 's2' };
const COIN_LETTER = { ATP: 'A', NADH: 'N', FADH2: 'F', NADPH: 'P', CO2: 'C', Glucose: 'G' };
export const pathwayCoinColor = (c, key) => mix(c[PATHWAY_COIN_TONE[key] ?? 's2'], c.labelMuted, key === 'CO2' ? 0.35 : 0.08);

// ---- geometry ------------------------------------------------------------------------

/** Sampled closed outline like SimLook.blob(): quadratic arcs through the midpoints of n wobbled points. */
function blobOutline(cx, cy, rx, ry, n, wob, phase, sub = 6) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, k = 1 + wob * Math.sin(phase + i * 2.3);
    pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]);
  }
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i], m0 = mid(pts[(i - 1 + n) % n], p), m1 = mid(p, pts[(i + 1) % n]);
    for (let j = 0; j < sub; j++) {
      const u = j / sub, v = 1 - u;
      out.push([v * v * m0[0] + 2 * v * u * p[0] + u * u * m1[0], v * v * m0[1] + 2 * v * u * p[1] + u * u * m1[1]]);
    }
  }
  return out;
}

/** The polygon moved along its own normals (d > 0: outward for a clockwise loop on screen). */
function offsetPoly(pts, d) {
  const n = pts.length;
  return pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const tx = b[0] - a[0], ty = b[1] - a[1], L = Math.hypot(tx, ty) || 1;
    return [p[0] + (ty / L) * d, p[1] - (tx / L) * d];
  });
}

function tracePoly(ctx, pts, closed = true) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  if (closed) ctx.closePath();
}

/** Catmull-Rom through control points, sampled, with the arc length at every control point. */
function smoothTrack(P) {
  const k = 8, n = P.length, pts = [], cum = [0], mark = [];
  const get = (i) => P[Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n - 1; i++) {
    mark.push(cum[cum.length - 1]);
    const a = get(i - 1), b = get(i), cc = get(i + 1), d = get(i + 2);
    for (let j = 0; j < k; j++) {
      const u = j / k, u2 = u * u, u3 = u2 * u;
      const f = (q) => 0.5 * (2 * b[q] + (cc[q] - a[q]) * u + (2 * a[q] - 5 * b[q] + 4 * cc[q] - d[q]) * u2 + (3 * b[q] - a[q] - 3 * cc[q] + d[q]) * u3);
      const x = f(0), y = f(1);
      if (pts.length) cum.push(cum[cum.length - 1] + Math.hypot(x - pts[pts.length - 1][0], y - pts[pts.length - 1][1]));
      pts.push([x, y]);
    }
  }
  mark.push(cum[cum.length - 1]);
  pts.push([P[n - 1][0], P[n - 1][1]]);
  cum.push(cum[cum.length - 1] + Math.hypot(P[n - 1][0] - pts[pts.length - 2][0], P[n - 1][1] - pts[pts.length - 2][1]));
  const L = cum[cum.length - 1] || 1;
  const at = (s) => {
    s = Math.max(0, Math.min(L, s));
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const p = pts[lo], q = pts[Math.min(pts.length - 1, lo + 1)], seg = cum[lo + 1] - cum[lo] || 1, u = (s - cum[lo]) / seg;
    return { x: p[0] + (q[0] - p[0]) * u, y: p[1] + (q[1] - p[1]) * u, a: Math.atan2(q[1] - p[1], q[0] - p[0]) };
  };
  return { pts, cum, L, at, sAt: (i) => mark[i] };
}

/** Position along an anchor list [[step, arcLength], ...] for a smooth step f (piecewise, eased). */
function alongAnchors(track, anchors, f) {
  if (f <= anchors[0][0]) return track.at(anchors[0][1]);
  for (let i = 1; i < anchors.length; i++) {
    if (f <= anchors[i][0]) {
      const u = (f - anchors[i - 1][0]) / (anchors[i][0] - anchors[i - 1][0]);
      return track.at(lerp(anchors[i - 1][1], anchors[i][1], smooth(u)));
    }
  }
  return track.at(anchors[anchors.length - 1][1]);
}

const nearest = (pts, x, y) => {
  let best = 0, bd = Infinity;
  pts.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = i; } });
  return best;
};

// ---- layout tables (stage-local px for a 664 x 394 stage) ---------------------------
// glycolysis, index into GLY_MAIN: n0=0, s0=2, n1=3, s1=5, n2=6, s2=8, n3 centre=9
const GLY_MAIN = [[34, 225], [92, 210], [124, 160], [170, 120], [198, 154], [222, 216], [260, 272], [288, 236], [304, 186], [344, 186]];
const GLY_MAIN_A = [[0, 0], [0.5, 2], [1, 3], [1.5, 5], [2, 6], [2.5, 8]];
// forked 3C tracks: s2=0, n3=2, s3=3, n4=4, s4=5, n5=6
const GLY_UP = [[304, 186], [344, 186], [344, 108], [392, 100], [438, 100], [486, 122], [530, 104]];
const GLY_LO = [[304, 186], [344, 186], [344, 274], [392, 282], [438, 282], [486, 252], [530, 258]];
const GLY_BRANCH_A = [[2.5, 0], [3, 2], [3.5, 3], [4, 4], [4.5, 5], [5, 6]];
// enzyme labels [dx, dy, align]; the hinge (the knob behind the cleft) sits on the other side
const GLY_STATION_LABEL = [
  [0, 58, 'center'], [-58, 52, 'center'], [-34, -56, 'center'],
  [[-8, -54, 'center'], [-8, 54, 'center']], [[-14, -54, 'center'], [-6, 62, 'right']],
];
const GLY_HINGE = [1, -1, 1, [1, -1], [1, -1]];             // +1: facing + 90 deg, -1: facing - 90 deg
const GLY_NODE_OFF = [
  [[0, 46, 'center']], [[0, -42, 'center']], [[0, 44, 'center']],
  [[46, -30, 'left'], null], [[-8, 44, 'center'], [-8, -48, 'center']], [null, [0, 40, 'center']],
];
const ENZYME_DISPLAY = { 'G3P Dehydrogenase': 'G3P DH' };
const CALVIN_GRANA = [[112, 104], [112, 186], [112, 268]];
const CALVIN_HINGE = ['in', 'in', 'out', 'out'];
const CALVIN_NODE_OFF = [[0, -42, 'center'], [-60, 0, 'center'], [0, 42, 'center'], [60, 0, 'center']];

/**
 * The beat's geometry in canvas px: stations, nodes, the live token placements for a smooth
 * step, and the points coins and celebrations start from. Pure: the scene and the renderer
 * read the same numbers.
 */
export function pathwayLayout(spec, rect) {
  const id = spec.id;
  const abs = (p) => ({ x: p[0] + rect.x, y: p[1] + rect.y });
  if (id === 'glycolysis') {
    const main = smoothTrack(GLY_MAIN), up = smoothTrack(GLY_UP), lo = smoothTrack(GLY_LO);
    const mainA = GLY_MAIN_A.map(([f, i]) => [f, main.sAt(i)]);
    const upA = GLY_BRANCH_A.map(([f, i]) => [f, up.sAt(i)]);
    const loA = GLY_BRANCH_A.map(([f, i]) => [f, lo.sAt(i)]);
    const stations = [
      { index: 0, p: GLY_MAIN[2], facing: main.at(main.sAt(2)).a },
      { index: 1, p: GLY_MAIN[5], facing: main.at(main.sAt(5)).a },
      { index: 2, p: GLY_MAIN[8], facing: main.at(main.sAt(8)).a },
      { index: 3, p: GLY_UP[3], facing: up.at(up.sAt(3)).a, twin: GLY_LO[3], twinFacing: lo.at(lo.sAt(3)).a },
      { index: 4, p: GLY_UP[5], facing: up.at(up.sAt(5)).a, twin: GLY_LO[5], twinFacing: lo.at(lo.sAt(5)).a },
    ].map((s) => ({ ...s, x: s.p[0] + rect.x, y: s.p[1] + rect.y, label: GLY_STATION_LABEL[s.index], hinge: GLY_HINGE[s.index] }));
    const nodes = [
      [GLY_MAIN[0]], [GLY_MAIN[3]], [GLY_MAIN[6]],
      [GLY_UP[2], GLY_LO[2]], [GLY_UP[4], GLY_LO[4]], [GLY_UP[6], GLY_LO[6]],
    ].map((pp, k) => ({ index: k, pts: pp.map(abs), off: GLY_NODE_OFF[k] }));
    nodes[0].dir = [Math.PI];                        // upstream of the channel: outside the cell
    nodes[1].dir = [main.at(mainA[2][1]).a];
    nodes[2].dir = [main.at(mainA[4][1]).a];
    nodes[3].dir = [up.at(upA[1][1]).a, lo.at(loA[1][1]).a];
    nodes[4].dir = [up.at(upA[3][1]).a, lo.at(loA[3][1]).a];
    nodes[5].dir = [up.at(upA[5][1]).a, lo.at(loA[5][1]).a];
    const tokenAt = (f) => {
      if (f < 2.5) {
        const p = alongAnchors(main, mainA, f);
        const g = gripAt(f);
        return [{ ...abs([p.x, p.y]), k: Math.min(2, Math.round(f)), sx: 1 - 0.3 * g, sy: 1 - 0.45 * g, g, scale: 1 }];
      }
      const pop = outBack(clamp01((f - 2.5) / 0.14));
      const g = gripAt(f);
      return [up, lo].map((tr, i) => {
        const p = alongAnchors(tr, i ? loA : upA, f);
        return { ...abs([p.x, p.y]), k: f < 3.5 ? 3 : f < 4.5 ? 4 : 5, twin: i, sx: 1 - 0.3 * g, sy: 1 - 0.45 * g, g, scale: pop };
      });
    };
    const spotsOf = (k) => (stations[k].twin
      ? [stations[k], { ...stations[k], x: stations[k].twin[0] + rect.x, y: stations[k].twin[1] + rect.y, facing: stations[k].twinFacing, twin: undefined, twinFacing: undefined }]
      : [stations[k]]);
    return {
      id, kind: 'cytosol', rect, stations, nodes, tokenAt, spotsOf,
      tracks: [main.pts, up.pts, lo.pts].map((pp) => pp.map(abs)),
      cell: { ...abs([330, 197]), rx: 296, ry: 176, n: 10, wob: 0.016 },   // left rim stays at x 34; the right rim pulled in so the exit pore clears the stage edge
      channel: abs([36, 225]), exit: abs([626, 197]), poreIn: null, poreOut: null, grana: null, granaHit: null,
      celebrate: abs([530, 176]),
      sOf: (k) => { const s = stations[k]; return s.twin ? { x: (s.x + s.twin[0] + rect.x) / 2, y: (s.y + s.twin[1] + rect.y) / 2 } : { x: s.x, y: s.y }; },
    };
  }
  const isCalvin = id === 'calvin';
  const N = isCalvin ? 4 : 6;
  const cx = isCalvin ? 380 : 332, cy = isCalvin ? 194 : 200, rx = isCalvin ? 146 : 140, ry = isCalvin ? 96 : 88;
  const ccw = isCalvin;                               // Calvin runs counter-clockwise so Reduction sits by the grana
  const at = (k) => { const a = -HALF + (k / N) * TAU * (ccw ? -1 : 1); return { a, x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry }; };
  const tangent = (a) => (ccw ? Math.atan2(-ry * Math.cos(a), rx * Math.sin(a)) : Math.atan2(ry * Math.cos(a), -rx * Math.sin(a)));
  const stations = Array.from({ length: N }, (_, k) => {
    const p = at(k + 0.5);
    const inward = Math.atan2(cy - p.y, cx - p.x);
    const hingeIn = isCalvin ? CALVIN_HINGE[k] === 'in' : true;
    return { index: k, ...abs([p.x, p.y]), a: p.a, facing: tangent(p.a), hinge: hingeIn ? inward : inward + Math.PI, hingeIn };
  });
  const nodes = Array.from({ length: N }, (_, k) => { const p = at(k); return { index: k, pts: [abs([p.x, p.y])], a: p.a, dir: [tangent(p.a)] }; });
  const tokenAt = (f) => {
    const a = -HALF + (f / N) * TAU * (ccw ? -1 : 1);
    const g = gripAt(f);
    return [{ ...abs([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]), a, k: Math.round(f) % N, sx: 1 - 0.3 * g, sy: 1 - 0.45 * g, g, scale: 1 }];
  };
  return {
    id, kind: isCalvin ? 'chloroplast' : 'mitochondrion', rect, stations, nodes, tokenAt, N, ccw,
    spotsOf: (k) => [stations[k]],
    ring: { ...abs([cx, cy]), rx, ry },
    cell: { ...abs([cx, cy - 3]), rx: 316, ry: isCalvin ? 180 : 176, n: 12, wob: isCalvin ? 0.012 : 0.014 },
    poreIn: isCalvin ? abs([cx, 17]) : abs([151, 50]), poreInAngle: isCalvin ? HALF : 0.96,
    dock: isCalvin ? null : abs([205, 78]), acetylVia: abs([262, 52]),
    poreOut: isCalvin ? abs([555, 324]) : null,
    grana: isCalvin ? CALVIN_GRANA.map(abs) : null,
    granaHit: isCalvin ? abs([112, 186]) : null,
    celebrate: isCalvin ? abs([555, 324]) : nodes[0].pts[0],
    sOf: (k) => stations[k],
  };
}

/** 0..1: how far the token is into a station's cleft (1 at the grip). */
function gripAt(f) {
  const frac = f - Math.floor(f);
  return Math.max(0, 1 - Math.abs(frac - 0.5) / 0.2);
}

// ---- small drawing pieces --------------------------------------------------------------

function haloText(ctx, c, text, x, y, o = {}) {
  ctx.save();
  ctx.font = font(c, o.weight ?? 700, o.size ?? LABEL_PX, o.display ?? true);
  ctx.textAlign = o.align ?? 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const haloA = o.haloA ?? (isDay(c) ? 0.96 : 0.86);
  if (haloA > 0) {
    ctx.lineWidth = o.lw ?? 4.5;
    ctx.strokeStyle = alpha(o.halo ?? c.bgSurface, haloA);
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = o.col ?? c.label;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** A label on the art: wrapLines (at most 2 lines) or an explicit \n, halo'd so it reads on any fill. Returns its line count. */
function artLabel(ctx, c, text, x, y, o = {}) {
  let lines;
  if (String(text).includes('\n')) lines = String(text).split('\n');
  else {
    ctx.save();
    ctx.font = font(c, o.weight ?? 700, o.size ?? LABEL_PX, o.display ?? true);
    lines = wrapLines(ctx, text, o.maxW ?? 108, { maxLines: 2 });
    ctx.restore();
  }
  const lh = (o.size ?? LABEL_PX) * 1.15;
  const y0 = y - ((lines.length - 1) * lh) / 2;
  lines.forEach((ln, i) => haloText(ctx, c, ln, x, y0 + i * lh, o));
  return lines.length;
}

function dotted(ctx, pts, width, col, gap = 13) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.setLineDash([0.1, gap]);
  tracePoly(ctx, pts);
  ctx.strokeStyle = col;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

function paintGrain(g, c, tone, seed, w, h) {
  const rnd = mulberry32(seed);
  const day = isDay(c);
  for (let i = 0; i < 64; i++) {
    const x = rnd() * w, y = rnd() * h, r = 2 + rnd() * rnd() * 13;
    g.beginPath(); g.arc(x, y, r, 0, TAU);
    g.fillStyle = alpha(rnd() < 0.5 ? (day ? darken(tone, 0.22) : lighten(tone, 0.35)) : darken(tone, 0.3), 0.05 + rnd() * 0.09);
    g.fill();
  }
  g.fillStyle = alpha(day ? darken(tone, 0.4) : lighten(tone, 0.5), 0.2);
  for (let i = 0; i < 54; i++) { g.beginPath(); g.arc(rnd() * w, rnd() * h, 0.8 + rnd() * 0.9, 0, TAU); g.fill(); }
}

/**
 * An organic cushioned envelope around a lumen: a radial-tinted fill, a cached grain clipped
 * inside, a dark band and two dotted head rows (a two-tone bilayer rim) on a slowly wobbling
 * blob outline. Returns the mid-line outline (so pores, cristae and hits can sit on it).
 */
function drawEnvelope(ctx, c, o) {
  const { cx, cy, rx, ry, n, wob, phase, tone, grain, seed, rect } = o;
  const pts = blobOutline(cx, cy, rx, ry, n, wob, phase);
  const day = isDay(c);
  ctx.save();
  tracePoly(ctx, offsetPoly(pts, 10));
  ctx.translate(0, 7);
  ctx.fillStyle = alpha(darken(c.bgDeep, 0.5), day ? 0.18 : 0.42);
  ctx.fill();
  ctx.translate(0, -7);
  const g = ctx.createRadialGradient(cx - rx * 0.2, cy - ry * 0.3, 20, cx, cy, rx * 1.05);
  g.addColorStop(0, mix(c.bgSurface, tone, day ? 0.34 : 0.3));
  g.addColorStop(1, mix(c.bgSurface, tone, day ? 0.14 : 0.1));
  tracePoly(ctx, offsetPoly(pts, -10));
  ctx.fillStyle = g;
  ctx.fill();
  if (grain) {
    ctx.save();
    tracePoly(ctx, offsetPoly(pts, -10));
    ctx.clip();
    blitLayer(ctx, `pwgrain|${grain}|${tone}|${c.bgSurface}|${c.bgDeep}`, 0, 0, Math.ceil(rect.w), Math.ceil(rect.h), (gg) => paintGrain(gg, c, tone, seed, rect.w, rect.h));
    ctx.restore();
  }
  tracePoly(ctx, pts);
  ctx.strokeStyle = darken(tone, 0.45);
  ctx.lineWidth = 17;
  ctx.stroke();
  tracePoly(ctx, offsetPoly(pts, -9.5));
  ctx.strokeStyle = alpha(lighten(tone, day ? 0.6 : 0.4), 0.4);
  ctx.lineWidth = 2;
  ctx.stroke();
  dotted(ctx, offsetPoly(pts, 5.5), 7.5, lighten(tone, day ? 0.5 : 0.3));
  dotted(ctx, offsetPoly(pts, -5.5), 7.5, darken(tone, 0.12));
  tracePoly(ctx, offsetPoly(pts, 10.5));
  ctx.strokeStyle = alpha(darken(tone, 0.6), 0.75);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
  return pts;
}

/** A second, thinner membrane inside the first (the inner mitochondrial membrane / the chloroplast envelope). */
function drawInnerMembrane(ctx, c, pts, tone, inset = 16) {
  const inner2 = offsetPoly(pts, -inset);
  ctx.save();
  tracePoly(ctx, inner2);
  ctx.strokeStyle = darken(tone, 0.4);
  ctx.lineWidth = 9;
  ctx.stroke();
  dotted(ctx, offsetPoly(inner2, 2.5), 6.5, lighten(tone, isDay(c) ? 0.5 : 0.28), 12);
  ctx.restore();
  return inner2;
}

function rr2(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A pore through the envelope: two protein lobes flanking a channel that runs along the normal `angle`. */
function drawPore(ctx, c, x, y, angle, len = 44) {
  const pc = c.s4;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle + HALF);
  for (const sgn of [-1, 1]) {
    rr2(ctx, sgn * 13 - 7, -len / 2 + 2, 14, len, 7);
    ctx.fillStyle = darken(pc, 0.32);
    ctx.fill();
    rr2(ctx, sgn * 13 - 5.5, -len / 2, 11, len - 3, 5.5);
    ctx.fillStyle = pc;
    ctx.fill();
    ellipse(ctx, sgn * 13 - 1.5, -len / 2 + 7, 2.5, 5, 0);
    ctx.fillStyle = alpha(lighten(pc, 0.55), 0.75);
    ctx.fill();
  }
  rr2(ctx, -5, -len / 2 + 2, 10, len - 4, 5);
  ctx.fillStyle = alpha(darken(c.bgDeep, 0.3), 0.5);
  ctx.fill();
  ctx.restore();
}

/** Cristae: fingers of the inner membrane folding into the matrix. */
function drawCristae(ctx, c, inner2, tone, cx, cy, skip) {
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < inner2.length; i += 7) {
    const p = inner2[i];
    const a = Math.atan2(p[1] - cy, p[0] - cx);
    if (skip.some((s) => Math.abs(Math.atan2(Math.sin(a - s), Math.cos(a - s))) < 0.5)) continue;
    const qx = p[0] - Math.cos(a) * 24, qy = p[1] - Math.sin(a) * 24;
    ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(qx, qy);
    ctx.strokeStyle = darken(tone, 0.42);
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.setLineDash([0.1, 11]);
    ctx.strokeStyle = lighten(tone, isDay(c) ? 0.5 : 0.28);
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

/** A metabolite: carbon beads on an orbit round its "nC" badge. */
function drawToken(ctx, c, x, y, node, o = {}) {
  const n = Math.max(1, Math.min(6, node.carbons ?? 1));
  const col = c[node.tone] ?? c.s1;
  const s = o.scale ?? 1;
  if (s <= 0.02) return;
  const a = o.alpha ?? 1;
  const seats = n === 1 ? [[0, 0]] : n === 2 ? [[-1, 0], [1, 0]]
    : Array.from({ length: n }, (_, i) => { const t = -HALF + (i / n) * TAU; return [Math.cos(t), Math.sin(t)]; });
  const beads = seats.map(([ux, uy]) => [ux * ORBIT_X, uy * ORBIT_Y]);
  ctx.save();
  ctx.globalAlpha *= a;
  ctx.translate(x, y);
  ctx.scale(s * (o.sx ?? 1), s * (o.sy ?? 1));
  ctx.lineCap = 'round';
  ctx.strokeStyle = alpha(darken(col, 0.45), 0.9);
  ctx.lineWidth = 5;
  ctx.beginPath();
  beads.forEach((b, i) => (i ? ctx.lineTo(b[0], b[1]) : ctx.moveTo(b[0], b[1])));
  if (n >= 3) ctx.closePath();
  ctx.stroke();
  for (const b of beads) drawBall(ctx, c, b[0], b[1], BEAD_R, col, { rimDark: true });
  ctx.restore();
  if (!o.noBadge) {
    pill(ctx, c, `${n}C`, x, y, { variant: 'tint', tone: col, size: LABEL_PX, scale: s, alpha: a, display: true });
  }
}

/**
 * A soft enzyme: two kidney-shaped domains either side of the track, hinged on a knob behind
 * the channel, with a dark active-site cleft between them that closes on the token (open -> 0).
 */
function drawEnzyme(ctx, c, x, y, r, facing, hinge, open, col, o = {}) {
  const fx = Math.cos(facing), fy = Math.sin(facing);
  const px = Math.cos(facing + HALF), py = Math.sin(facing + HALF);
  const gap = r * (0.36 + 0.4 * open);
  const lobes = [
    { x: x + px * gap, y: y + py * gap, a: 0.6 * r, b: 0.37 * r },
    { x: x - px * gap * 0.96, y: y - py * gap * 0.96, a: 0.54 * r, b: 0.34 * r },
  ];
  const knob = { x: x + Math.cos(hinge) * 0.78 * r, y: y + Math.sin(hinge) * 0.78 * r, r: 0.28 * r };
  const body = (dx, dy) => {
    ctx.beginPath();
    for (const L of lobes) { ctx.moveTo(L.x + dx + L.a, L.y + dy); ctx.ellipse(L.x + dx, L.y + dy, L.a, L.b, facing, 0, TAU); }
    ctx.moveTo(knob.x + dx + knob.r, knob.y + dy);
    ctx.arc(knob.x + dx, knob.y + dy, knob.r, 0, TAU);
  };
  const strands = (w, fill, dx, dy) => {
    ctx.strokeStyle = fill; ctx.lineWidth = w; ctx.lineCap = 'round';
    for (const L of lobes) {
      const bx = L.x - fx * L.a * 0.7 + dx, by = L.y - fy * L.a * 0.7 + dy;
      ctx.beginPath(); ctx.moveTo(knob.x + dx, knob.y + dy); ctx.lineTo(bx, by); ctx.stroke();
    }
  };
  ctx.save();
  ctx.globalAlpha *= o.alpha ?? 1;
  if (o.halo > 0) {
    const R = r * 2.1;
    const g = ctx.createRadialGradient(x, y, r * 0.6, x, y, R);
    g.addColorStop(0, alpha(o.haloCol, 0.55 * o.halo));
    g.addColorStop(1, alpha(o.haloCol, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
  }
  const rim = alpha(darken(col, 0.5), o.dim ? 0.35 : 0.9);
  const lit = o.dim ? mix(col, c.bgSurface, 0.55) : col;
  strands(r * 0.2 + 3, rim, 0, 0);
  strands(r * 0.2, lit, 0, -1);
  body(0, 0); ctx.fillStyle = darken(col, o.dim ? 0.1 : 0.3); ctx.fill();
  ctx.save();
  body(0, 0); ctx.clip();
  body(-2.5, -3.5); ctx.fillStyle = lit; ctx.fill();
  body(0, 0); ctx.strokeStyle = rim; ctx.lineWidth = 5; ctx.stroke();
  ctx.restore();
  ellipse(ctx, lobes[0].x - 4, lobes[0].y - 6, 9, 4, -0.6);
  ctx.fillStyle = alpha(lighten(col, 0.6), o.dim ? 0.3 : 0.7);
  ctx.fill();
  // the cleft: a dark slot along the track, between the domains
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(facing);
  rr2(ctx, -0.5 * r, -0.13 * r, 1.3 * r, 0.26 * r, 0.13 * r);
  ctx.fillStyle = alpha(darken(col, 0.55), 0.85);
  ctx.fill();
  ctx.restore();
  ctx.restore();
}

/** The wedge a learner parks in an active site: tip in the cleft, base out of its mouth, pulsing. */
function drawWedge(ctx, c, x, y, from, r, t) {
  const L = r * 1.15, W = r * 0.5;
  const pulse = 1 + 0.05 * Math.sin(t * 6);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(from);
  ctx.scale(pulse, pulse);
  ctx.beginPath();
  ctx.moveTo(4, 0); ctx.lineTo(L, -W / 2); ctx.lineTo(L, W / 2); ctx.closePath();
  ctx.fillStyle = darken(c.bad, 0.3); ctx.fill();
  ctx.translate(-1.5, -2);
  ctx.beginPath();
  ctx.moveTo(4, 0); ctx.lineTo(L, -W / 2); ctx.lineTo(L, W / 2); ctx.closePath();
  ctx.fillStyle = c.bad; ctx.fill();
  ctx.beginPath(); ctx.arc(L - 3, 0, 7, 0, TAU);
  ctx.fillStyle = darken(c.bad, 0.3); ctx.fill();
  ctx.beginPath(); ctx.arc(L - 4.5, -1.5, 5, 0, TAU);
  ctx.fillStyle = lighten(c.bad, 0.35); ctx.fill();
  ctx.restore();
}

/** An energy coin: a ball with a rim and its metabolite's letter. */
export function drawPathwayCoin(ctx, c, x, y, r, key, o = {}) {
  const col = o.col ?? pathwayCoinColor(c, key);
  const s = o.sx ?? 1;
  ctx.save();
  ctx.globalAlpha *= o.alpha ?? 1;
  ctx.translate(x, y);
  ctx.scale(Math.max(0.08, Math.abs(s)), 1);
  drawBall(ctx, c, 0, 0, r, col, { rimDark: true });
  ctx.beginPath(); ctx.arc(0, 0, r * 0.68, 0, TAU);
  ctx.strokeStyle = alpha(darken(col, 0.35), 0.8);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.font = font(c, 800, LABEL_PX, true);
  ctx.fillStyle = inkOn(c, col);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(COIN_LETTER[key] ?? '?', 0, 1);
  ctx.restore();
}

function arrow(ctx, c, x0, y0, x1, y1, col, a) {
  ctx.save();
  ctx.strokeStyle = alpha(col, a); ctx.fillStyle = alpha(col, a); ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.setLineDash([4, 5]);
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  ctx.setLineDash([]);
  const ang = Math.atan2(y1 - y0, x1 - x0);
  ctx.beginPath(); ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - 9 * Math.cos(ang - 0.45), y1 - 9 * Math.sin(ang - 0.45));
  ctx.lineTo(x1 - 9 * Math.cos(ang + 0.45), y1 - 9 * Math.sin(ang + 0.45));
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawTrack(ctx, c, pts, col, alphaK, width, closed = false) {
  tracePoly(ctx, pts, closed);
  ctx.strokeStyle = alpha(col, alphaK);
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

// ---- the stage -------------------------------------------------------------------------

/**
 * Draw one beat: the organelle, its stations, the live tokens and the blockage state.
 * Returns { hits }: one circle per enzyme station (and the grana in Calvin) for the scene to
 * hit-test. o = { t, smoothStep, wedge, dark, buildup, intro, fx }.
 */
export function drawPathwayStage(ctx, c, spec, rect, o = {}) {
  const t = o.t ?? 0;
  const f = o.smoothStep ?? spec.effectiveStep;
  const L = pathwayLayout(spec, rect);
  const hits = [];
  const wedge = Number.isInteger(o.wedge) && o.wedge >= 0 ? o.wedge : -1;
  // the station the pathway is stuck at: a parked wedge, or the step darkness starves
  const block = spec.blocked ? spec.inhibitorStep : -1;
  const kind = spec.compartment?.kind ?? 'cytosol';
  const S = {
    t, f, rect, wedge, block, blocked: block >= 0, downstream: (k) => block >= 0 && k > block,
    tone: kind === 'mito' ? c.s8 : kind === 'chloro' ? c.s3 : c.s1,
    hits, hitR: ENZYME_R + 8, buildup: clamp01(o.buildup ?? 0), dark: !!o.dark, intro: clamp01(o.intro ?? 1),
  };
  ctx.save();
  ctx.translate(rect.x, rect.y);
  // the world outside the cell: a quiet wash of the same tone
  rr2(ctx, 0, 0, rect.w, rect.h, 18);
  ctx.fillStyle = alpha(mix(c.bgDeep, S.tone, 0.35), 0.16);
  ctx.fill();

  const cell = L.cell;
  const pts = drawEnvelope(ctx, c, {
    cx: cell.x - rect.x, cy: cell.y - rect.y, rx: cell.rx, ry: cell.ry, n: cell.n, wob: cell.wob, phase: t * 0.35, tone: S.tone,
    grain: kind, seed: kind === 'mito' ? 7 : kind === 'chloro' ? 13 : 21, rect,
  });
  drawSpecks(ctx, c, S.tone, kind, cell, rect, t);
  if (kind === 'chloro') drawCalvin(ctx, c, spec, rect, L, S, pts);
  else if (kind === 'mito') drawKrebs(ctx, c, spec, rect, L, S, pts);
  else drawGlycolysis(ctx, c, spec, rect, L, S);

  drawFx(ctx, c, o.fx, rect);
  ctx.restore();
  return { hits };
}

/** Ribosome-sized specks drifting in the lumen: the matrix / stroma / cytosol is never empty. */
function drawSpecks(ctx, c, tone, kind, cell, rect, t) {
  const rnd = mulberry32(kind === 'mito' ? 5 : kind === 'chloro' ? 9 : 3);
  const cx = cell.x - rect.x, cy = cell.y - rect.y;
  const col = isDay(c) ? darken(tone, 0.35) : lighten(tone, 0.4);
  for (let i = 0; i < 16; i++) {
    const a = rnd() * TAU, u = 0.5 + rnd() * 0.42;
    const x = cx + Math.cos(a) * cell.rx * u + Math.sin(t * 0.5 + i) * 4, y = cy + Math.sin(a) * cell.ry * u + Math.cos(t * 0.4 + i * 1.7) * 3;
    drawBall(ctx, c, x, y, 2.2 + rnd() * 2.2, col, { dim: 0.45, rimDark: true });
  }
}

function drawFx(ctx, c, fx, rect) {
  if (!fx) return;
  for (const fl of fx.flashes ?? []) flashAt(ctx, c, fl.x - rect.x, fl.y - rect.y, fl.age / 0.5, c.warning, 30, 3);
  for (const pf of fx.puffs ?? []) {
    const u = pf.age / 0.7;
    if (u >= 1) continue;
    for (let i = 0; i < 3; i++) {
      const a = pf.a + (i - 1) * 0.6;
      drawBall(ctx, c, pf.x - rect.x + Math.cos(a) * 26 * u, pf.y - rect.y + Math.sin(a) * 26 * u - 14 * u, 5 - 3 * u, pf.col ?? c.labelMuted, { rimDark: true, dim: 1 - u });
    }
  }
}

// -- shared pieces ------------------------------------------------------------------------

/** Stations with labels, halos, the wedge and the hit circles. */
function drawStations(ctx, c, spec, L, S, labelAt) {
  const { t, f, wedge, block, downstream, rect, hits, hitR } = S;
  spec.steps.forEach((st, k) => {
    L.spotsOf(k).forEach((sp, j) => {
      const x = sp.x - rect.x, y = sp.y - rect.y;
      const grip = Math.abs(f - (k + 0.5)) < 0.1 && block !== k;
      const active = block !== k && k === Math.floor(f + 1e-6) && f < spec.maxStep;
      const stuck = block === k;
      const open = grip ? 0.1 : 0.5 + 0.06 * Math.sin(t * 1.7 + k * 1.3 + j);
      const dim = downstream(k);
      const inhibited = wedge === k;
      const col = k % 2 ? c.s4 : c.s5;
      const hinge = Array.isArray(sp.hinge) ? sp.facing + sp.hinge[j] * HALF : sp.hinge;
      const lab = labelAt(k, j, sp);
      drawEnzyme(ctx, c, x, y, ENZYME_R, sp.facing, hinge, open, col, {
        dim, alpha: dim ? 0.6 : 1, halo: stuck ? 1 : active ? 0.9 : 0, haloCol: stuck ? c.bad : c.warning,
      });
      if (inhibited) {
        drawWedge(ctx, c, x, y, sp.facing, ENZYME_R, t);
        ctx.beginPath(); ctx.arc(x, y, ENZYME_R + 8 + 3 * Math.sin(t * 5), 0, TAU);
        ctx.strokeStyle = alpha(c.bad, 0.55 + 0.2 * Math.sin(t * 5));
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      hits.push({ kind: 'station', id: st.enzyme, index: k, twin: j, cx: sp.x, cy: sp.y, r: hitR, x: sp.x - hitR, y: sp.y - hitR, w: hitR * 2, h: hitR * 2 });
      if (j === 1 && !inhibited) return;              // the lower twin of a fork wears no name of its own
      const lines = artLabel(ctx, c, ENZYME_DISPLAY[st.enzyme] ?? head(st.enzyme), lab.x, lab.y, {
        align: lab.align, maxW: lab.maxW ?? 96,
        col: stuck ? c.bad : dim ? c.labelMuted : c.label, halo: c.bgDeep, haloA: isDay(c) ? 0.7 : 0.75,
      });
      if (inhibited) haloText(ctx, c, 'BLOCKED', lab.x, lab.y + (lab.y < y ? -1 : 1) * (lines * 8 + 13), { align: lab.align, col: c.bad, size: LABEL_PX, halo: c.bgDeep, haloA: 0.8 });
    });
  });
}

/** Queue of substrate tokens crowding behind a blocked station + the buildup meter. */
function drawBuildup(ctx, c, spec, L, S) {
  const node = L.nodes[S.block];
  const n = Math.round(S.buildup * 3);
  const { rect, t } = S;
  const node0 = spec.nodes[S.block];
  const spots = [];
  node.pts.forEach((p, j) => {
    if (L.ring) {
      // along the ring, back toward the station the token came from
      const a = node.a + (L.ccw ? 1 : -1) * 0.13;
      for (let i = 0; i < n; i++) {
        const aa = a + (L.ccw ? 1 : -1) * i * 0.1;
        spots.push([L.ring.x - rect.x + Math.cos(aa) * L.ring.rx, L.ring.y - rect.y + Math.sin(aa) * L.ring.ry]);
      }
    } else {
      const dir = (node.dir?.[j] ?? Math.PI) + Math.PI;
      const dx = Math.cos(dir), dy = Math.sin(dir);
      for (let i = 0; i < n; i++) {
        const d = 40 + 22 * i, side = (i % 2 ? 1 : -1) * 14;
        spots.push([p.x - rect.x + dx * d - dy * side + Math.sin(t * 6 + i * 2) * 1.2, p.y - rect.y + dy * d + dx * side + Math.cos(t * 5 + i) * 1.2]);
      }
    }
  });
  spots.forEach(([x, y]) => drawToken(ctx, c, x, y, node0, { scale: 0.62, alpha: 0.85, noBadge: true }));
  if (S.buildup > 0.02 && L.tokenAt(S.block)[0] && !L.ring) {
    // glycolysis: one fixed slot under the lower track, clear of every token and enzyme label
    // (a ring beat draws its gauge in the centre readout instead, see drawRing)
    drawMeter(ctx, c, 312, 327, 96, 10, S.buildup, { col: S.buildup > 0.7 ? c.bad : c.warning });
    haloText(ctx, c, 'buildup', 360, 348, { col: c.label, size: LABEL_PX });
  }
}

/** The live tokens on their tracks, with the name of what they are right now. */
function drawTokens(ctx, c, spec, L, S) {
  const { rect } = S;
  L.tokenAt(S.f).forEach((tk, j) => {
    const node = spec.nodes[tk.k];
    drawToken(ctx, c, tk.x - rect.x, tk.y - rect.y, node, { scale: tk.scale, sx: tk.sx, sy: tk.sy, noBadge: tk.g > 0.5 });
    if (tk.g > 0.5 || tk.scale < 0.7) return;
    const name = SHORT_NODE[node.id] ?? node.label;
    if (L.ring) {
      if (L.id === 'krebs') {
        // inward of the node, toward the ring's readout
        const r = L.ring, kx = (r.x - tk.x) * 64 / r.rx, ky = (r.y - tk.y) * 42 / r.ry;
        artLabel(ctx, c, name, tk.x - rect.x + kx, tk.y - rect.y + ky, { col: c.label });
      } else {
        const off = CALVIN_NODE_OFF[tk.k];
        artLabel(ctx, c, name, tk.x - rect.x + off[0], tk.y - rect.y + off[1], { col: c.label, align: off[2] });
      }
      return;
    }
    const off = L.nodes[tk.k].off[j];
    if (!off) return;                                // one twin of a fork carries the name for both
    artLabel(ctx, c, (node.count > 1 ? `${node.count} x ` : '') + name, tk.x - rect.x + off[0], tk.y - rect.y + off[1], { col: c.label, align: off[2] });
  });
}

/** Ring pieces: the groove, the lit arc, the seats, the centre readout. */
function drawRing(ctx, c, spec, L, S) {
  const { f, block, tone, rect, ccw } = S;
  const r = L.ring, N = L.N;
  const cx = r.x - rect.x, cy = r.y - rect.y;
  const aTok = -HALF + (f / N) * TAU * (ccw ? -1 : 1);
  ctx.save();
  ctx.beginPath(); ctx.ellipse(cx, cy, r.rx, r.ry, 0, 0, TAU);
  ctx.strokeStyle = alpha(darken(tone, 0.4), 0.5); ctx.lineWidth = 13; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(cx, cy, r.rx, r.ry, 0, 0, TAU);
  ctx.strokeStyle = alpha(lighten(tone, isDay(c) ? 0.55 : 0.3), 0.22); ctx.lineWidth = 6; ctx.stroke();
  if (f > 0.02) {
    ctx.beginPath(); ctx.ellipse(cx, cy, r.rx, r.ry, 0, -HALF, aTok, ccw);
    ctx.strokeStyle = alpha(c.accent, 0.95); ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.stroke();
  }
  if (block >= 0) {
    const aW = -HALF + ((block + 0.5) / N) * TAU * (ccw ? -1 : 1);
    ctx.setLineDash([6, 9]);
    ctx.beginPath(); ctx.ellipse(cx, cy, r.rx, r.ry, 0, aW, aW + (ccw ? -1 : 1) * TAU, ccw);
    ctx.strokeStyle = alpha(c.bad, 0.6); ctx.lineWidth = 3; ctx.stroke();
    ctx.setLineDash([]);
  }
  for (let k = 0; k < N; k++) {
    const a = -HALF + (k / N) * TAU * (ccw ? -1 : 1);
    ctx.beginPath(); ctx.arc(cx + Math.cos(a) * r.rx, cy + Math.sin(a) * r.ry, 6, 0, TAU);
    ctx.fillStyle = f >= k - 0.01 ? alpha(c.accent, 0.9) : alpha(darken(tone, 0.3), 0.55);
    ctx.fill();
    ctx.strokeStyle = alpha(c.label, 0.5); ctx.lineWidth = 1.5; ctx.stroke();
  }
  ctx.restore();
  // centre readout: how far round the ring the token has run. A blocked ring shows its buildup
  // gauge here: the one place clear of the token label (inward) and the enzyme labels (outward).
  const k = Math.min(spec.maxStep, Math.floor(f + 0.5));
  const blocked = !!spec.blocked;
  const col = blocked ? c.bad : spec.complete ? c.good : c.label;
  haloText(ctx, c, `${k}/${spec.maxStep}`, cx, cy - (blocked ? 17 : 7), { col, size: 18, display: true, haloA: 0.8 });
  if (blocked && S.buildup > 0.02) {
    const ca = Math.cos(aTok), shift = Math.abs(ca) > 0.45 ? -Math.sign(ca) * 44 : 0;
    drawMeter(ctx, c, cx + shift - 48, cy + 1, 96, 10, S.buildup, { col: S.buildup > 0.7 ? c.bad : c.warning });
    haloText(ctx, c, 'buildup', cx + shift, cy + 24, { col: c.label, size: LABEL_PX, weight: 700, haloA: 0.8 });
  } else {
    haloText(ctx, c, blocked ? 'stalled' : 'reactions', cx, cy + 13, { col: blocked ? c.label : c.labelMuted, size: LABEL_PX, weight: 700, haloA: 0.8 });
  }
}

// -- glycolysis ---------------------------------------------------------------------------

function drawGlycolysis(ctx, c, spec, rect, L, S) {
  const { f, wedge, tone } = S;
  const light = isDay(c);
  const tracks = L.tracks.map((pp) => pp.map((p) => [p.x - rect.x, p.y - rect.y]));
  tracks.forEach((pts) => {
    drawTrack(ctx, c, pts, darken(tone, 0.25), 0.5, 11);
    drawTrack(ctx, c, pts, lighten(tone, light ? 0.6 : 0.35), 0.22, 5);
  });
  // lit as far as it has run
  if (f > 0.02 && f < 2.5) {
    const tk = L.tokenAt(f)[0];
    const lit = tracks[0].slice(0, nearest(tracks[0], tk.x - rect.x, tk.y - rect.y) + 1);
    if (lit.length > 1) drawTrack(ctx, c, lit, c.accent, 0.95, 5);
  }
  if (f >= 2.5) {
    L.tokenAt(f).forEach((tk, i) => {
      const lit = tracks[i + 1].slice(0, nearest(tracks[i + 1], tk.x - rect.x, tk.y - rect.y) + 1);
      if (lit.length > 1) drawTrack(ctx, c, lit, c.accent, 0.95, 5);
    });
  }
  // beyond a wedge the track starves: dashed, red
  const { block } = S;
  if (block >= 0) {
    ctx.save(); ctx.setLineDash([6, 9]);
    if (block <= 2) {
      const s = L.stations[block];
      drawTrack(ctx, c, tracks[0].slice(nearest(tracks[0], s.x - rect.x, s.y - rect.y)), c.bad, 0.55, 3);
      if (block < 2) tracks.slice(1).forEach((pts) => drawTrack(ctx, c, pts, c.bad, 0.55, 3));
    } else {
      L.spotsOf(block).forEach((sp, i) => drawTrack(ctx, c, tracks[i + 1].slice(nearest(tracks[i + 1], sp.x - rect.x, sp.y - rect.y)), c.bad, 0.55, 3));
    }
    ctx.restore();
  }

  // the transporter glucose enters through, and the exit pore toward the mitochondrion
  drawPore(ctx, c, L.channel.x - rect.x, L.channel.y - rect.y, 0, 46);
  haloText(ctx, c, 'GLUT', L.channel.x - rect.x + 24, L.channel.y - rect.y - 44, { align: 'left', col: c.label });   // inside the rim, never on the bilayer
  drawPore(ctx, c, L.exit.x - rect.x, L.exit.y - rect.y, Math.PI, 46);
  haloText(ctx, c, 'to Krebs', L.exit.x - rect.x - 52, L.exit.y - rect.y + 55, { col: c.label });
  arrow(ctx, c, L.exit.x - rect.x - 50, L.exit.y - rect.y + 40, L.exit.x - rect.x - 14, L.exit.y - rect.y + 10, c.label, 0.6);
  // more glucose waiting outside the cell
  drawToken(ctx, c, 11, 170, spec.nodes[0], { scale: 0.5, alpha: 0.7, noBadge: true });
  drawToken(ctx, c, 9, 284, spec.nodes[0], { scale: 0.45, alpha: 0.55, noBadge: true });

  // seats: the empty places tokens come to rest on
  L.nodes.forEach((nd) => nd.pts.forEach((p) => {
    ctx.beginPath(); ctx.arc(p.x - rect.x, p.y - rect.y, 6, 0, TAU);
    ctx.fillStyle = alpha(darken(tone, 0.3), 0.5); ctx.fill();
  }));

  drawStations(ctx, c, spec, L, S, (k, j, sp) => {
    const lab = Array.isArray(sp.label[0]) ? sp.label[j] : sp.label;
    return { x: sp.x - rect.x + lab[0], y: sp.y - rect.y + lab[1], align: lab[2], maxW: 112 };
  });
  if (S.blocked) drawBuildup(ctx, c, spec, L, S);
  drawTokens(ctx, c, spec, L, S);
}

// -- krebs --------------------------------------------------------------------------------

function drawKrebs(ctx, c, spec, rect, L, S, pts) {
  const { tone } = S;
  const cell = L.cell;
  const inner2 = drawInnerMembrane(ctx, c, pts, tone, 16);
  drawCristae(ctx, c, inner2, tone, cell.x - rect.x, cell.y - rect.y, [L.poreInAngle - Math.PI]);
  // the pore pyruvate arrives through (upper left), and the dock where acetyl-CoA forms
  const px = L.poreIn.x - rect.x, py = L.poreIn.y - rect.y;
  drawPore(ctx, c, px, py, L.poreInAngle, 50);
  haloText(ctx, c, 'pyruvate in', px - 38, py - 22, { align: 'right', col: c.label });
  const dx = L.dock.x - rect.x, dy = L.dock.y - rect.y;
  ellipse(ctx, dx, dy + 5, 15, 6);
  ctx.fillStyle = alpha(darken(c.bgDeep, 0.4), 0.3); ctx.fill();
  ellipse(ctx, dx, dy, 9, 7);
  ctx.fillStyle = alpha(darken(tone, 0.25), 0.7); ctx.fill();
  ctx.strokeStyle = alpha(c.label, 0.45); ctx.lineWidth = 1.5; ctx.stroke();
  // the dock feeds the top of the ring
  const top = L.nodes[0].pts[0], via = L.acetylVia;
  ctx.save(); ctx.setLineDash([4, 6]); ctx.strokeStyle = alpha(c.labelMuted, 0.55); ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(dx, dy);
  ctx.quadraticCurveTo(via.x - rect.x, via.y - rect.y, top.x - rect.x, top.y - rect.y - 30);
  ctx.stroke();
  ctx.restore();

  drawRing(ctx, c, spec, L, S);
  drawStations(ctx, c, spec, L, S, (k, j, sp) => {
    if (k === 5) return { x: sp.x - rect.x - 68, y: sp.y - rect.y + 2, align: 'right', maxW: 96 };
    const r = L.ring, ca = Math.cos(sp.a), sa = Math.sin(sp.a);
    return {
      x: r.x - rect.x + ca * (r.rx + 60), y: r.y - rect.y + sa * (r.ry + 60),
      align: ca > 0.45 ? 'left' : ca < -0.45 ? 'right' : 'center',
    };
  });
  if (S.blocked) drawBuildup(ctx, c, spec, L, S);
  if (S.intro < 1) drawKrebsIntro(ctx, c, spec, rect, L, S.intro);
  else drawTokens(ctx, c, spec, L, S);
}

/** Pyruvate arrives, loses a CO2 at the dock as acetyl-CoA, and joins the waiting OAA: one citrate. */
function drawKrebsIntro(ctx, c, spec, rect, L, u) {
  const T = u * PATHWAY_INTRO_S;
  const top = L.nodes[0].pts[0], dock = L.dock, pore = L.poreIn, via = L.acetylVia;
  const pyr = { carbons: 3, tone: 's2', count: 1 }, ace = { carbons: 2, tone: 's2', count: 1 }, oaa = { carbons: 4, tone: 'good', count: 1 };
  const tx = top.x - rect.x, ty = top.y - rect.y, dx = dock.x - rect.x, dy = dock.y - rect.y, vx = via.x - rect.x, vy = via.y - rect.y;
  if (T > 1.8 && T < 2.95) {
    drawToken(ctx, c, tx, ty, oaa, { alpha: Math.min(0.65, (T - 1.8) * 1.6) });
    haloText(ctx, c, 'OAA waits', tx + 44, ty + 2, { align: 'left', col: c.labelMuted });
  }
  if (T < 2.9) {
    let x, y;
    if (T < 1.1) { const k = smooth(T / 1.1); x = lerp(pore.x - 40, dock.x, k); y = lerp(pore.y - 34, dock.y, k); }
    else if (T < 1.9) { x = dock.x; y = dock.y; }
    else {
      const k = smooth((T - 1.9) / 1.0), v = 1 - k;
      x = v * v * dx + 2 * v * k * vx + k * k * tx; y = v * v * dy + 2 * v * k * vy + k * k * ty;
    }
    const isAce = T >= 1.5;
    drawToken(ctx, c, x - rect.x, y - rect.y, isAce ? ace : pyr, {});
    haloText(ctx, c, isAce ? 'acetyl-CoA' : 'pyruvate', x - rect.x - 44, y - rect.y, { align: 'right', col: c.label });
    if (T > 1.3 && T < 2.1) {
      const k = (T - 1.3) / 0.8;
      drawPathwayCoin(ctx, c, dx + 14 - 34 * k, dy - 36 * k, 9, 'CO2', { alpha: 1 - k });
      haloText(ctx, c, 'CO2 out', dx + 24 - 30 * k, dy - 10 - 30 * k, { align: 'left', col: alpha(c.labelMuted, 1 - k), haloA: 0.7 * (1 - k) });
    }
  } else {
    const pop = outBack(clamp01((T - 2.9) / 0.45));
    drawToken(ctx, c, tx, ty, spec.nodes[0], { scale: pop });
    flashAt(ctx, c, tx, ty, (T - 2.9) / 0.5, c.warning, 34, 3);
  }
}

// -- calvin -------------------------------------------------------------------------------

function drawGranum(ctx, c, x, y, n, col, lit, t, i) {
  const h = (n - 1) * 13;
  for (let k = 0; k < n; k++) {
    const yy = y - h / 2 + k * 13;
    rr2(ctx, x - 28, yy - 3.5, 56, 10, 5);
    ctx.fillStyle = darken(col, 0.32); ctx.fill();
    rr2(ctx, x - 28, yy - 5, 56, 10, 5);
    ctx.fillStyle = k % 2 ? darken(col, 0.12) : col; ctx.fill();
    rr2(ctx, x - 24, yy - 3.5, 48, 2.5, 1.2);
    ctx.fillStyle = alpha(lighten(col, 0.55), 0.65); ctx.fill();
    rr2(ctx, x - 28, yy - 5, 56, 10, 5);
    ctx.strokeStyle = darken(col, 0.4); ctx.lineWidth = 1; ctx.stroke();
  }
  if (lit) {
    // the shimmer: a band of light drifting across the stack
    ctx.save();
    rr2(ctx, x - 29, y - h / 2 - 6, 58, h + 12, 6);
    ctx.clip();
    const bx = x - 60 + ((t * 38 + i * 31) % 130);
    const g = ctx.createLinearGradient(bx - 18, 0, bx + 18, 0);
    g.addColorStop(0, alpha(lighten(col, 0.7), 0));
    g.addColorStop(0.5, alpha(lighten(col, 0.7), isDay(c) ? 0.7 : 0.45));
    g.addColorStop(1, alpha(lighten(col, 0.7), 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - 30, y - h / 2 - 6, 60, h + 12);
    ctx.restore();
  }
}

function drawCalvin(ctx, c, spec, rect, L, S, pts) {
  const { t, dark, hits } = S;
  const tone = S.tone;
  drawInnerMembrane(ctx, c, pts, tone, 16);
  // grana: stacked thylakoid discs, lit or dark
  const gcol = dark ? mix(c.s3, c.labelMuted, 0.6) : c.s3;
  const G = L.grana.map((g) => ({ x: g.x - rect.x, y: g.y - rect.y }));
  ctx.save();
  ctx.strokeStyle = alpha(darken(gcol, 0.2), 0.55); ctx.lineWidth = 2.5; ctx.lineCap = 'round';
  for (const [a, b] of [[0, 1], [1, 2]]) {
    ctx.beginPath(); ctx.moveTo(G[a].x + 26, G[a].y);
    ctx.quadraticCurveTo(G[a].x + 56, (G[a].y + G[b].y) / 2, G[b].x + 26, G[b].y);
    ctx.stroke();
  }
  ctx.restore();
  G.forEach((g, i) => drawGranum(ctx, c, g.x, g.y, 6, gcol, !dark, t, i));
  if (!dark) drawTwinkles(ctx, c, t, { x: rect.x + 56, y: rect.y + 60, w: 120, h: 240 }, { n: 5, seed: 3 });
  haloText(ctx, c, 'thylakoids', 168, 158, { align: 'left', col: c.label });
  if (dark) pill(ctx, c, 'DARK', G[1].x, G[1].y, { variant: 'tint', tone: c.bad, size: LABEL_PX, display: true });
  // pores: CO2 in at the top, sugar out at the lower right
  const px = L.poreIn.x - rect.x, py = L.poreIn.y - rect.y;
  drawPore(ctx, c, px, py, HALF, 34);                  // short: the title pill sits right above it
  haloText(ctx, c, 'CO2 in', px - 54, py + 36, { align: 'right', col: c.label });
  const ox = L.poreOut.x - rect.x, oy = L.poreOut.y - rect.y;
  drawPore(ctx, c, ox, oy, Math.PI * 1.25, 50);
  haloText(ctx, c, 'sugar out', ox + 42, oy + 24, { col: c.label });
  // the ATP / NADPH stream: coins leaving the grana for the reduction step (halts in the dark)
  if (!dark) {
    const s0 = L.stations[1];
    const ax = G[2].x + 30, ay = G[2].y - 6, bx = s0.x - rect.x - 36, by = s0.y - rect.y - 24, cxp = ax + 60, cyp = ay + 30;
    for (let i = 0; i < 4; i++) {
      const u = (t * 0.35 + i / 4) % 1, v = 1 - u;
      drawPathwayCoin(ctx, c, v * v * ax + 2 * v * u * cxp + u * u * bx, v * v * ay + 2 * v * u * cyp + u * u * by, 6.5, i % 2 ? 'NADPH' : 'ATP', { alpha: 0.9 * Math.min(1, u * 4, (1 - u) * 4) });
    }
  }
  const gh = L.granaHit;
  hits.push({ kind: 'grana', id: 'grana', index: -1, twin: 0, cx: gh.x, cy: gh.y, r: 96, x: gh.x - 96, y: gh.y - 96, w: 192, h: 192 });

  drawRing(ctx, c, spec, L, S);
  drawStations(ctx, c, spec, L, S, (k, j, sp) => {
    const r = L.ring, ca = Math.cos(sp.a), sa = Math.sin(sp.a);
    if (sp.hingeIn) return { x: r.x - rect.x + ca * (r.rx + 56), y: r.y - rect.y + sa * (r.ry + 56), align: ca > 0.45 ? 'left' : ca < -0.45 ? 'right' : 'center', maxW: 110 };
    return { x: sp.x - rect.x - 40, y: sp.y - rect.y - 40 * Math.sign(sa), align: sa > 0 ? 'left' : 'right', maxW: 110 };
  });
  if (S.blocked) drawBuildup(ctx, c, spec, L, S);
  drawTokens(ctx, c, spec, L, S);
}
