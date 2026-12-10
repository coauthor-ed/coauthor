/**
 * SimBiotech.js - Quill Canvas2D molecular biotech apparatus (kit, N10):
 *   paintBiotechBench(ctx, c, t, o)                   the lab world (paper, bench top, motes, vignette)
 *   drawRestrictionEnzyme(ctx, c, x, y, size, o)      chunky scissor-shaped protein with molecular jaws
 *   drawLigase(ctx, c, x, y, size, o)                 C-clasp enzyme (DNA ligase / Taq polymerase)
 *   drawPlasmidMap(ctx, c, vector, digest, rect, o)   twisted double-helix plasmid ring (or a linear
 *     helix) with enzyme stations on a bench ring; a cut docks, snaps and opens the ring -> { hits }
 *   drawElectrophoresisGel(ctx, c, gel, rect, o)      submarine agarose tank in SimGlass: slab, wells,
 *     buffer, electrodes with bubbles, dye fronts, log-linear bands -> { posts, laneY }
 *   drawPowerSupply(ctx, c, rect, o)                  bench supply with a 0 V / 100 V lever -> { lever }
 *   drawStickyEndDock(ctx, c, rect, o)                draggable insert vs cut vector: A-T hydrogen-bond
 *     snap, mismatch refusal, ligase glide -> { insert, dockDx, joint }
 *   drawLivePcrChamber(ctx, c, state, rect, o)        bench-top thermal cycler: heated lid, tube block,
 *     rotary temperature knob, live dsDNA unzip / anneal / extend, DNA pool, qPCR curve -> { knob }
 *   PCR_PHASES, phaseAngle(id), knobTemp(angle)       knob geometry helpers
 * Closed resolved palette `c` only (zero hardcoded hex/rgb); ASCII-only JS.
 */
import {
  W, rr, alpha, darken, lighten, mix, font, clamp, clamp01, lerp, inkOn, outBack, pill, leader,
  chipColumn, drawShadow, drawCard, drawBadge, drawShelf, drawSpotlight, ellipse, mulberry32,
  drawBackdrop, drawFloor, drawVignette, drawMotes,
} from './SimLook.js';
import { drawBall, drawCharge } from './SimAtom.js';
import { kick, lagged, ease, spring, slamScale } from './SimAnim.js';
import { glassBox, glassPath, drawGlass, drawGlassFront, drawGlassLiquid } from './SimGlass.js';
import { flashAt } from './SimFocus.js';

const TAU = Math.PI * 2;
const PX = 15;    // label size (the kit floor is 14)
const PXS = 14;
const BASE_TILE = { A: 'good', T: 's6', G: 'gold', C: 's5' };   // base tiles: A/T green/coral, G/C gold/purple
const smooth = (u) => { u = clamp01(u); return u * u * (3 - 2 * u); };

function toneOf(c, tok) {
  if (!tok) return c.s1;
  if (tok === 'good') return c.good;
  if (tok === 'bad') return c.s6;
  if (tok === 'warning') return c.warning;
  return c[tok] ?? c.s1;
}

/** Two-tone base pair: an A-T pair (amber) or a G-C pair (green), by a fixed pattern. */
function pairCols(c, j) {
  return ((j * 5 + 2) % 7) < 3 ? [c.s3, lighten(c.s3, 0.3)] : [c.s2, lighten(c.s2, 0.3)];
}

/** 4-layer Quill cushion shape (fill -> cushion shade -> top sheen -> rim). */
function cushionPath(ctx, pathFn, bounds, col, lw = 2.4) {
  ctx.save();
  pathFn();
  ctx.fillStyle = col;
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = alpha(darken(col, 0.32), 0.72);
  ctx.fillRect(bounds.x, bounds.y + bounds.h * 0.58, bounds.w, bounds.h * 0.45);
  ctx.fillStyle = alpha(lighten(col, 0.44), 0.46);
  ctx.fillRect(bounds.x, bounds.y, bounds.w, bounds.h * 0.28);
  ctx.restore();
  ctx.save();
  pathFn();
  ctx.strokeStyle = darken(col, 0.44);
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

/** Text with a paper halo so a label reads over art in both themes. */
function label(ctx, c, text, x, y, o = {}) {
  ctx.save();
  ctx.font = font(c, o.weight ?? 700, o.px ?? 15, o.display ?? true);
  ctx.textAlign = o.align ?? 'center';
  ctx.textBaseline = 'middle';
  if (o.halo !== false) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = 4;
    ctx.strokeStyle = alpha(c.bgSurface, 0.92);
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = o.col ?? c.label;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function poly(ctx, pts) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    if (i) ctx.lineTo(pts[i][0], pts[i][1]);
    else ctx.moveTo(pts[i][0], pts[i][1]);
  }
}

/** Chunky tube along a polyline: dark rim, body, key-light streak. */
function tube(ctx, pts, col, w, o = {}) {
  if (pts.length < 2) return;
  ctx.save();
  ctx.lineCap = o.butt ? 'butt' : 'round';
  ctx.lineJoin = 'round';
  poly(ctx, pts);
  ctx.strokeStyle = darken(col, o.rim ?? 0.42);
  ctx.lineWidth = w + 2.4;
  ctx.stroke();
  poly(ctx, pts);
  ctx.strokeStyle = col;
  ctx.lineWidth = w;
  ctx.stroke();
  if (o.sheen !== false && w >= 5) {
    ctx.translate(-w * 0.14, -w * 0.16);
    poly(ctx, pts);
    ctx.strokeStyle = alpha(lighten(col, 0.5), 0.7);
    ctx.lineWidth = Math.max(1.5, w * 0.2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Copies in short form (1,024 / 1.05M). */
export function fmtCount(n) {
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  return Math.round(n).toLocaleString('en-US');
}

/**
 * A twisted double helix drawn as a ladder in depth order (back strand, rungs, front strand).
 * o: { pt(s, u) -> [x, y], depth(s, u), pos(u), uAt(pos), wrap, gaps: [{ p, delta, g }],
 *       colAt(u), pairAt(j), rungs, width, segments, minRung, toothDir(s, u) -> [x, y] }
 * gaps: strand +1 is cut at p, strand -1 at p + delta (a staggered, sticky cut); g is how far the
 * pieces have opened. Where one strand is left alone it is drawn as a single strand with base teeth.
 */
function twistedLadder(ctx, c, o) {
  const n = o.segments ?? 160;
  const w = o.width ?? 9;
  const gaps = o.gaps ?? [];
  const wrap = !!o.wrap;
  const dist = (a, b) => (wrap ? ((((a - b + Math.PI) % TAU) + TAU) % TAU) - Math.PI : a - b);
  const cut = (s, u) => gaps.some((k) => Math.abs(dist(o.pos(u), k.p + (s > 0 ? 0 : k.delta))) <= k.g / 2);
  const runs = [];
  const alone = [];
  for (const s of [1, -1]) {
    for (let i = 0; i < n; i++) {
      const u0 = i / n, u1 = (i + 1) / n, um = (u0 + u1) / 2;
      if (cut(s, um)) continue;
      const front = o.depth(s, um) >= 0;
      let col = o.colAt(um);
      if (!front) col = darken(col, 0.2);
      const list = cut(-s, um) ? alone : runs;
      const last = list[list.length - 1];
      if (last && last.s === s && last.front === front && last.col === col) last.pts.push(o.pt(s, u1));
      else list.push({ s, front, col, pts: [o.pt(s, u0), o.pt(s, u1)] });
    }
  }
  // rungs (base pairs) with nucleotide beads just outside the backbones
  const M = o.rungs ?? 36;
  for (let j = 0; j < M; j++) {
    const u = (j + 0.5) / M;
    if (cut(1, u) || cut(-1, u)) continue;
    const p1 = o.pt(1, u), p2 = o.pt(-1, u);
    const dx = p1[0] - p2[0], dy = p1[1] - p2[1];
    const len = Math.hypot(dx, dy);
    if (len < (o.minRung ?? 9)) continue;
    const ux = dx / len, uy = dy / len;
    const mx = (p1[0] + p2[0]) / 2, my = (p1[1] + p2[1]) / 2;
    const pair = o.pairAt(j);
    ctx.lineCap = 'round';
    ctx.lineWidth = 4.6;
    ctx.strokeStyle = pair[0];
    ctx.beginPath(); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(mx, my); ctx.stroke();
    ctx.strokeStyle = pair[1];
    ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(p2[0], p2[1]); ctx.stroke();
    const br = o.ballR ?? 4;
    drawBall(ctx, c, p1[0] + ux * 5.5, p1[1] + uy * 5.5, br, pair[0]);
    drawBall(ctx, c, p2[0] - ux * 5.5, p2[1] - uy * 5.5, br, pair[1]);
  }
  // exposed single strands (sticky-end overhangs) with their unpaired bases as teeth
  for (const r of alone) tube(ctx, r.pts, lighten(r.col, 0.12), w * 0.5, { sheen: false });
  if (o.toothDir) {
    ctx.lineCap = 'round';
    ctx.lineWidth = 3.4;
    for (const k of gaps) {
      if (k.g < k.delta) continue;
      for (const [s, s0] of [[-1, k.p - k.g / 2], [1, k.p + k.g / 2]]) {
        const col = lighten(o.colAt(o.uAt(s0 + k.delta / 2)), 0.12);
        ctx.strokeStyle = col;
        for (let q = 0; q < 4; q++) {
          const u = o.uAt(s0 + (q + 0.5) * (k.delta / 4));
          const p = o.pt(s, u), d = o.toothDir(s, u);
          ctx.beginPath();
          ctx.moveTo(p[0], p[1]);
          ctx.lineTo(p[0] + d[0] * 7, p[1] + d[1] * 7);
          ctx.stroke();
        }
      }
    }
  }
  for (const front of [false, true]) {
    for (const r of runs) if (r.front === front) tube(ctx, r.pts, r.col, front ? w : w * 0.86);
  }
}

/** The lab world every biotech beat stands in: riso paper, a bench top at o.benchY, motes, vignette. */
export function paintBiotechBench(ctx, c, t, o = {}) {
  drawBackdrop(ctx, c, 'plain', { setting: 'lab', k: 0.55 });
  const benchY = o.benchY ?? 440;
  if (o.floor !== false) drawFloor(ctx, c, benchY, {});
  drawMotes(ctx, c, t, { x: 0, y: 56, w: W, h: benchY - 56 }, { seed: o.seed ?? 5, n: 8 });
  drawVignette(ctx, c, 0.7);
}

/** A chunky scissor-shaped restriction enzyme: two cushioned molecular jaws on a hinge boss. */
export function drawRestrictionEnzyme(ctx, c, x, y, size = 44, o = {}) {
  const col = o.color ?? c.warning;
  const cutT = clamp01(o.cutT ?? 0.5);
  const openAng = (1 - cutT) * 0.36 + 0.1;
  const r = size * 0.46;

  ctx.save();
  ctx.translate(x, y);
  if (o.angle) ctx.rotate(o.angle);

  for (const sign of [-1, 1]) {
    ctx.save();
    ctx.translate(-r * 0.35, 0);
    ctx.rotate(sign * openAng);
    const jaw = () => {
      ctx.beginPath();
      ctx.moveTo(-r * 0.42, 0);
      ctx.lineTo(r * 0.62, sign * r * 0.1);
      ctx.lineTo(r * 0.78, sign * r * 0.36);
      ctx.lineTo(r * 1.24, sign * r * 0.22);
      ctx.quadraticCurveTo(r * 1.28, sign * r * 0.85, r * 0.45, sign * r * 0.94);
      ctx.quadraticCurveTo(-r * 0.42, sign * r * 0.88, -r * 0.42, 0);
      ctx.closePath();
    };
    cushionPath(ctx, jaw, { x: -r * 0.5, y: sign > 0 ? 0 : -r, w: r * 1.8, h: r }, col, 2);
    // handle lobe: the scissor grip behind the hinge
    ctx.beginPath();
    ctx.ellipse(-r * 0.62, sign * r * 0.5, r * 0.3, r * 0.22, sign * 0.6, 0, TAU);
    ctx.fillStyle = darken(col, 0.18);
    ctx.fill();
    ctx.restore();
  }
  drawBall(ctx, c, -r * 0.35, 0, r * 0.26, lighten(col, 0.25));
  if (cutT > 0.72) {
    const sp = (cutT - 0.72) / 0.28;
    ctx.strokeStyle = alpha(c.gold, 0.9 * sp);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    const sx = r * 0.74;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      ctx.beginPath();
      ctx.moveTo(sx + Math.cos(a) * 4, Math.sin(a) * 4);
      ctx.lineTo(sx + Math.cos(a) * (8 + 5 * sp), Math.sin(a) * (8 + 5 * sp));
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** DNA ligase / Taq polymerase: a C-clasp that closes on a strand as sealT goes 0 -> 1. */
export function drawLigase(ctx, c, x, y, size = 62, o = {}) {
  const col = o.color ?? c.s3;
  const sealT = clamp01(o.sealT ?? 0.5);
  const r = size * 0.44;
  const gap = (1 - sealT) * 0.48 + 0.08;
  const thick = r * 0.42;

  ctx.save();
  ctx.translate(x, y);
  if (o.angle) ctx.rotate(o.angle);
  const drawArm = (a0, a1) => {
    const p = () => {
      ctx.beginPath();
      ctx.arc(0, 0, r, a0, a1);
      ctx.arc(0, 0, r - thick, a1, a0, true);
      ctx.closePath();
    };
    cushionPath(ctx, p, { x: -r, y: -r, w: r * 2, h: r * 2 }, col, 2);
  };
  drawArm(gap, Math.PI - 0.12);
  drawArm(Math.PI + 0.12, TAU - gap);
  drawBall(ctx, c, -r + thick * 0.5, 0, thick * 0.56, lighten(col, 0.18));
  const midR = r - thick * 0.5;
  drawBall(ctx, c, Math.cos(gap) * midR, Math.sin(gap) * midR, thick * 0.42, c.gold);
  drawBall(ctx, c, Math.cos(-gap) * midR, Math.sin(-gap) * midR, thick * 0.42, c.gold);
  ctx.restore();
}

/**
 * A tactile DNA substrate: a twisted double-helix plasmid ring (two interwown strands with base-pair
 * rungs and nucleotide beads) with its genes as coloured arcs, or the linear form as a side-view helix.
 * Restriction enzymes wait on a bench ring (circular) or a rack shelf (linear); o.dock[name] 0..1 moves
 * one onto its recognition site, o.open[name] 0..1 opens the cut with sticky-end teeth.
 * o: { activeEnzymes, t, dock, open, hitAge, seq, benchY }  ->  { hits: [{ enzyme, x, y, w, h, cx, cy }] }
 */
export function drawPlasmidMap(ctx, c, vector, digest, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const active = new Set(o.activeEnzymes ?? digest.cuts.map((k) => k.enzyme));
  const dock = o.dock ?? {};
  const open = o.open ?? {};
  const hitAge = o.hitAge ?? {};
  const seq = o.seq ?? {};
  const hits = [];
  const disrupted = new Set(digest.disrupted.map((d) => d.marker));
  const toneFor = (u) => {
    const bp = (((u % 1) + 1) % 1) * vector.sizeBp;
    const f = vector.features.find((k) => bp >= k.start && bp <= k.end);
    if (!f) return c.s1;
    const col = toneOf(c, f.tone);
    return disrupted.has(f.label) ? mix(col, c.labelMuted, 0.5) : col;
  };
  const ph = t * 0.4;
  const lastAge = Math.min(9, ...Object.values(hitAge).map((a) => a ?? 9));
  const featureLabel = (f, lx, ly) => {
    const dis = disrupted.has(f.label);
    label(ctx, c, dis ? `${f.label} OFF` : f.label, lx, ly, { px: PXS, col: dis ? c.labelMuted : c[`${f.tone}ink`] ?? c.label });
  };
  // one enzyme station: socket -> recognition site, jaws open while travelling, snap on arrival
  const station = (name, sx, sy, dxp, dyp, face, lx, ly, size, i) => {
    const on = active.has(name);
    const k = clamp01(dock[name] ?? (on ? 1 : 0));
    const ex = lerp(sx, dxp, k), ey = lerp(sy, dyp, k);
    const age = hitAge[name] ?? 9;
    let cutT = 0.42 + 0.08 * Math.sin(t * 2.2 + i * 1.7);
    if (on) cutT = k < 0.8 ? 0.06 : 1 - (age < 0.5 ? 0.35 * kick(age, 'snappy') : 0);
    drawRestrictionEnzyme(ctx, c, ex, ey, size, { angle: face, cutT, color: on ? c.warning : mix(c.stroke, c.labelMuted, 0.45) });
    if (on && age < 0.45) {
      flashAt(ctx, ex + Math.cos(face) * size * 0.34, ey + Math.sin(face) * size * 0.34, age / 0.45, c.gold, 10, 2.4);
    }
    label(ctx, c, name, lx, ly, { col: on ? c.warning : c.label });
    if (on && seq[name]) label(ctx, c, seq[name], lx, ly + 16, { px: PXS, weight: 700, col: c.labelMuted });
    hits.push({ enzyme: name, x: ex - 30, y: ey - 30, w: 60, h: 60, cx: ex, cy: ey });
  };
  const pad = (px, py, rot, s) => {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    rr(ctx, -s / 2, -s / 2, s, s, 7);
    ctx.fillStyle = alpha(c.bgDeep, 0.22);
    ctx.fill();
    ctx.strokeStyle = alpha(c.stroke, 0.9);
    ctx.lineWidth = 2;
    ctx.stroke();
    rr(ctx, -s / 2 + 4, -s / 2 + 4, s - 8, s - 8, 4);
    ctx.strokeStyle = alpha(lighten(c.stroke, 0.3), 0.6);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  };

  if (vector.circular) {
    const cx = x + w * 0.5, cy = y + h * 0.5;
    const R = Math.min(w, h) * 0.238, A = R * 0.135, K = 9;
    const Rs = R + 64;
    drawSpotlight(ctx, c, cx, cy, R * 2.3, 0.9);
    if (o.benchY != null) drawShadow(ctx, c, cx, o.benchY, R, 6, 0.55);
    // the bench ring and its sockets
    ctx.beginPath(); ctx.arc(cx, cy, Rs, 0, TAU);
    ctx.strokeStyle = alpha(darken(c.stroke, 0.3), 0.3); ctx.lineWidth = 7; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, Rs, 0, TAU);
    ctx.strokeStyle = alpha(c.stroke, 0.7); ctx.lineWidth = 2; ctx.stroke();
    const siteA = (s) => -Math.PI / 2 + (s.bp / vector.sizeBp) * TAU;
    for (const s of vector.sites) {
      const a = siteA(s);
      pad(cx + Math.cos(a) * Rs, cy + Math.sin(a) * Rs, a + Math.PI / 4, 30);
    }
    const gaps = vector.sites
      .filter((s) => active.has(s.enzyme))
      .map((s) => ({ p: siteA(s), delta: 0.16, g: clamp01(open[s.enzyme] ?? 1) * 0.3 }));
    const sc = 1 + 0.05 * kick(lastAge, 'playful');
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(sc, sc); ctx.translate(-cx, -cy);
    twistedLadder(ctx, c, {
      wrap: true, segments: 180, width: 9, rungs: 36,
      pos: (u) => -Math.PI / 2 + u * TAU,
      uAt: (p) => (p + Math.PI / 2) / TAU,
      pt: (s, u) => {
        const a = -Math.PI / 2 + u * TAU;
        const r = R + s * A * Math.sin(K * a + ph);
        return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
      },
      depth: (s, u) => s * Math.cos(K * (-Math.PI / 2 + u * TAU) + ph),
      toothDir: (s, u) => {
        const a = -Math.PI / 2 + u * TAU;
        const sgn = s * Math.sin(K * a + ph) >= 0 ? 1 : -1;
        return [Math.cos(a) * sgn, Math.sin(a) * sgn];
      },
      colAt: toneFor, pairAt: (j) => pairCols(c, j), gaps,
    });
    ctx.restore();
    // recognition site notches
    for (const s of vector.sites) {
      const a = siteA(s), r0 = R + A + 9;
      ctx.strokeStyle = alpha(c.warning, 0.9);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * (r0 + 7), cy + Math.sin(a) * (r0 + 7));
      ctx.stroke();
    }
    for (const f of vector.features) {
      const am = -Math.PI / 2 + (((f.start + f.end) / 2) / vector.sizeBp) * TAU;
      featureLabel(f, cx + Math.cos(am) * (R - 30), cy + Math.sin(am) * (R - 30));
    }
    label(ctx, c, vector.name, cx, cy - 9, { px: 19, display: true });
    label(ctx, c, `${vector.sizeBp} bp \u00b7 circular`, cx, cy + 12, { px: PXS, weight: 700, col: c.labelMuted });
    vector.sites.forEach((s, i) => {
      const a = siteA(s);
      const Rd = R + 28;
      const lx = Math.max(x + 26, cx + Math.cos(a) * (R + 104));
      station(s.enzyme, cx + Math.cos(a) * Rs, cy + Math.sin(a) * Rs,
        cx + Math.cos(a) * Rd, cy + Math.sin(a) * Rd, a + Math.PI, lx, cy + Math.sin(a) * (R + 104), 44, i);
    });
    return { hits };
  }

  // linear dsDNA: a side-view helix on the bench, enzymes on a rack shelf below it
  const x0 = x + 34, x1 = x + w - 34, cy = y + h * 0.40, amp = 15, K = 3;
  const effBp = (s) => (s.bp === 0 ? Math.min(250, Math.round(vector.sizeBp * 0.06)) : s.bp);
  drawSpotlight(ctx, c, (x0 + x1) / 2, cy, 200, 0.8);
  label(ctx, c, `${vector.name}  \u00b7  linear dsDNA  \u00b7  ${vector.sizeBp} bp`, x + w / 2, cy - 66, { display: true });
  const gaps = vector.sites
    .filter((s) => active.has(s.enzyme))
    .map((s) => ({ p: x0 + (effBp(s) / vector.sizeBp) * (x1 - x0), delta: 20, g: clamp01(open[s.enzyme] ?? 1) * 54 }));
  twistedLadder(ctx, c, {
    segments: 150, width: 9, rungs: 22, minRung: 8,
    pos: (u) => x0 + u * (x1 - x0),
    uAt: (p) => (p - x0) / (x1 - x0),
    pt: (s, u) => { const th = K * u * TAU + ph; return [x0 + u * (x1 - x0), cy - s * amp * Math.cos(th)]; },
    depth: (s, u) => s * Math.sin(K * u * TAU + ph),
    toothDir: (s, u) => [0, -s * (Math.cos(K * u * TAU + ph) >= 0 ? 1 : -1)],
    colAt: toneFor, pairAt: (j) => pairCols(c, j), gaps,
  });
  const c0 = Math.cos(ph), c1 = Math.cos(K * TAU + ph);
  label(ctx, c, "5'", x0 - 12, cy - amp * c0, { px: PXS, col: c.labelMuted });
  label(ctx, c, "3'", x0 - 12, cy + amp * c0, { px: PXS, col: c.labelMuted });
  label(ctx, c, "3'", x1 + 12, cy - amp * c1, { px: PXS, col: c.labelMuted });
  label(ctx, c, "5'", x1 + 12, cy + amp * c1, { px: PXS, col: c.labelMuted });
  for (const f of vector.features) {
    const fx0 = x0 + (f.start / vector.sizeBp) * (x1 - x0), fx1 = x0 + (f.end / vector.sizeBp) * (x1 - x0);
    featureLabel(f, (fx0 + fx1) / 2, cy + amp + 22);
  }
  const ry = y + h * 0.80;
  drawShelf(ctx, c, x0 - 10, x1 + 10, ry + 16, {});
  vector.sites.forEach((s, i) => {
    const px = x0 + (effBp(s) / vector.sizeBp) * (x1 - x0);
    ctx.fillStyle = alpha(c.warning, 0.95);
    ctx.beginPath();
    ctx.moveTo(px, cy - amp - 6); ctx.lineTo(px - 5, cy - amp - 15); ctx.lineTo(px + 5, cy - amp - 15);
    ctx.closePath(); ctx.fill();
    const sx = x0 + ((i + 0.5) / vector.sites.length) * (x1 - x0);
    const above = i % 2 === 0;
    pad(sx, ry, 0, 28);
    station(s.enzyme, sx, ry, px, cy + (above ? -(amp + 30) : amp + 30), above ? Math.PI / 2 : -Math.PI / 2, sx, ry + 44, 36, i);
  });
  return { hits };
}

function band(ctx, bx, ly, col) {
  rr(ctx, bx - 24, ly - 8, 48, 16, 8);
  ctx.fillStyle = alpha(col, 0.2);
  ctx.fill();
  rr(ctx, bx - 19, ly - 3.5, 38, 7, 3.5);
  ctx.fillStyle = col;
  ctx.fill();
  rr(ctx, bx - 15, ly - 2, 30, 2, 1);
  ctx.fillStyle = alpha(lighten(col, 0.55), 0.8);
  ctx.fill();
}

/**
 * A submarine agarose gel tank in SimGlass, seen from the front: a translucent slab with wells at the
 * cathode end, buffer over it, a platinum wire at each end. At power the wires stream bubbles, the
 * loading-dye fronts run and the bands migrate log-linearly (bp ladder lane beside the sample lanes).
 * o: { runProgress 0..1, powerOn, t, match }  ->  { posts: { black, red }, laneY: [] }
 */
export function drawElectrophoresisGel(ctx, c, gel, rect, o = {}) {
  const { x, y, w, h } = rect;
  const prog = clamp01(o.runProgress ?? 0);
  const on = !!o.powerOn;
  const t = o.t ?? 0;
  const g = glassBox('beaker', x, y, w, h, { wall: 6, r: 14, spout: false });
  const inn = g.inner;
  const surf = inn.y + 11;
  const floor = inn.y + inn.h;
  const slabX = inn.x + 5, slabW = inn.w - 10, slabY = inn.y + 50, slabH = inn.h - 60;
  const exL = inn.x + 10, exR = inn.x + inn.w - 10;
  const posts = { black: { x: exL, y: y - 7 }, red: { x: exR, y: y - 7 } };

  drawGlass(ctx, c, g, { far: 0.08 });
  ctx.save();
  rr(ctx, inn.x, inn.y, inn.w, inn.h, 9);
  ctx.clip();

  // electrodes (platinum wires)
  ctx.lineCap = 'round';
  ctx.strokeStyle = mix(c.labelMuted, c.glass, 0.5);
  ctx.lineWidth = 3.5;
  for (const ex of [exL, exR]) {
    ctx.beginPath(); ctx.moveTo(ex, surf - 4); ctx.lineTo(ex, floor - 8); ctx.stroke();
  }
  // the gel slab
  rr(ctx, slabX, slabY, slabW, slabH, 7);
  ctx.fillStyle = alpha(mix(c.water, c.glass, 0.4), 0.22);
  ctx.fill();
  ctx.fillStyle = alpha(lighten(c.water, 0.5), 0.22);
  ctx.fillRect(slabX + 4, slabY + 1.5, slabW - 8, 5);
  ctx.fillStyle = alpha(darken(c.water, 0.35), 0.14);
  ctx.fillRect(slabX + 4, slabY + slabH - 9, slabW - 8, 7);
  rr(ctx, slabX, slabY, slabW, slabH, 7);
  ctx.strokeStyle = alpha(c.glass, 0.45);
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const lanes = gel.lanes ?? [];
  const n = Math.max(1, lanes.length);
  const laneY = (i) => slabY + slabH * ((i + 1) / (n + 1));
  const wx = inn.x + 86, runW = inn.x + inn.w - 26 - wx;
  const laneCol = (ln) => (ln.ladder ? mix(c.label, c.s5, 0.3) : ln.target ? c.good : c.s8);

  lanes.forEach((ln, i) => {
    const ly = laneY(i), col = laneCol(ln);
    label(ctx, c, ln.label, inn.x + 14, ly, { align: 'left', px: 16, col: ln.ladder ? c.labelMuted : ln.target ? c.s3ink : c.s8ink });
    rr(ctx, wx - 6, ly - 5, 12, 10, 2);
    ctx.fillStyle = alpha(c.bgDeep, 0.5);
    ctx.fill();
    ctx.strokeStyle = alpha(c.glass, 0.45);
    ctx.lineWidth = 1;
    ctx.stroke();
    if (prog > 0.02) {
      const dx = wx + 4 + 0.94 * runW * prog;
      for (let q = 0; q < 3; q++) {
        drawBall(ctx, c, dx - q * 7, ly + (q % 2 ? 1 : -1), 3.2 - q * 0.5, alpha(c.s5, ln.ladder ? 0.35 : 0.6));
      }
    }
    ln.bands.forEach((b, j) => {
      const bx = wx + 4 + b.yFrac * runW * prog;
      band(ctx, bx, ly, col);
      if (prog <= 0.2) return;
      const row = ln.ladder && j % 2 === 1 ? 32 : 16;
      label(ctx, c, String(b.bp), bx, ly - row, { px: PXS, col: ln.ladder ? c.label : c.s3ink });
    });
  });

  // electrode bubbles at power
  if (on) {
    const rnd = mulberry32(31);
    const span = floor - 8 - (surf + 4);
    for (let i = 0; i < 14; i++) {
      const side = i % 2 ? 1 : -1, ex = side > 0 ? exR : exL;
      const ph0 = rnd(), sp = 0.7 + rnd() * 0.6, r = 2 + rnd() * 1.2, ox = rnd();
      const yy = floor - 8 - ((t * 30 * sp + ph0 * span) % span);
      const k = clamp01((yy - surf - 4) / 14);
      drawBall(ctx, c, ex + side * (4 + ox * 5) + Math.sin(t * 3 + i) * 1.5, yy, r, alpha(c.glass, 0.5 + 0.5 * k));
    }
  }
  // buffer over everything
  ctx.fillStyle = alpha(c.water, 0.1);
  ctx.fillRect(inn.x, surf, inn.w, floor - surf);
  ctx.fillStyle = alpha(lighten(c.water, 0.5), 0.55);
  ctx.fillRect(inn.x, surf, inn.w, 1.5);
  label(ctx, c, 'buffer', inn.x + 14, surf + 13, { align: 'left', px: PXS, weight: 700, col: c.labelMuted });
  label(ctx, c, 'agarose slab', slabX + slabW - 10, slabY + slabH - 12, { align: 'right', px: PXS, weight: 700, col: c.labelMuted });
  if (o.match && prog > 0.9) drawBadge(ctx, c, 'check', inn.x + inn.w - 18, laneY(1), 9, c.good);
  ctx.restore();
  drawGlassFront(ctx, c, g, { shade: 0.12 });

  // terminal posts on the rim
  drawBall(ctx, c, posts.black.x, posts.black.y, 7, mix(c.bgDeep, c.label, 0.12));
  drawCharge(ctx, c, posts.black.x, posts.black.y, 7, -1, c.label);
  drawBall(ctx, c, posts.red.x, posts.red.y, 7, c.s6);
  drawCharge(ctx, c, posts.red.x, posts.red.y, 7, 1, inkOn(c, c.s6));
  label(ctx, c, 'cathode (-)', posts.black.x + 8, posts.black.y - 17, { align: 'left', px: PXS, weight: 700, col: c.label });
  label(ctx, c, 'anode (+)', posts.red.x - 8, posts.red.y - 17, { align: 'right', px: PXS, weight: 700, col: c.s6ink });
  return { posts, laneY: lanes.map((_, i) => laneY(i)) };
}

function cable(ctx, c, a, b, ctl, col) {
  ctx.lineCap = 'round';
  for (const [tone, lw] of [[darken(col, 0.45), 7.5], [col, 4.5]]) {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(ctl.x, ctl.y, b.x, b.y);
    ctx.strokeStyle = tone;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(a.x - 1, a.y - 1);
  ctx.quadraticCurveTo(ctl.x - 1, ctl.y - 1, b.x - 1, b.y - 1);
  ctx.strokeStyle = alpha(lighten(col, 0.4), 0.5);
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

/**
 * A bench power supply with a 0 V / 100 V lever, a lit display, an LED and two leads up to the tank
 * posts (o.posts: { black: {x, y}, red: {x, y} }). o: { k 0..1 (lever), on, t, posts } -> { lever }
 */
export function drawPowerSupply(ctx, c, rect, o = {}) {
  const { x, y, w, h } = rect;
  const k = clamp01(o.k ?? 0), on = !!o.on;
  const black = mix(c.bgDeep, c.label, 0.12), red = c.s6;
  const tl = { x: x + 24, y: y + 2 }, tr = { x: x + w - 24, y: y + 2 };
  if (o.posts) {
    cable(ctx, c, tl, o.posts.black, { x: x - 48, y: y - 110 }, black);
    cable(ctx, c, tr, o.posts.red, { x: x + w + 48, y: y - 110 }, red);
  }
  drawShadow(ctx, c, x + w / 2, y + h + 3, w / 2 + 4, 6);
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = c.raised;
  ctx.fill();
  rr(ctx, x, y, w, 16, 10);
  ctx.fillStyle = lighten(c.raised, 0.1);
  ctx.fill();
  ctx.fillStyle = alpha(darken(c.raised, 0.12), 0.5);
  ctx.fillRect(x + 1, y + 16, w - 2, h - 17);
  rr(ctx, x, y, w, h, 10);
  ctx.strokeStyle = darken(c.raised, 0.42);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = alpha(lighten(c.raised, 0.4), 0.7);
  ctx.fillRect(x + 10, y + 1.5, w - 20, 1.5);

  // display
  rr(ctx, x + 14, y + 24, 92, 34, 6);
  ctx.fillStyle = alpha(c.bgDeep, 0.85);
  ctx.fill();
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  label(ctx, c, on ? '100 V' : '0 V', x + 60, y + 41, { px: 20, display: true, col: on ? c.good : c.labelMuted, halo: false });

  // the lever
  const sx = x + 124, sy = y + 24, sw = 80, sh = 32;
  rr(ctx, sx, sy + 2, sw, sh, 14);
  ctx.fillStyle = alpha(c.bgDeep, 0.5);
  ctx.fill();
  rr(ctx, sx, sy, sw, sh, 14);
  ctx.fillStyle = on ? alpha(c.good, 0.35) : alpha(c.bgDeep, 0.75);
  ctx.fill();
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  drawBall(ctx, c, sx + 16 + k * (sw - 32), sy + sh / 2, 14, on ? c.accent : c.labelMuted);
  label(ctx, c, '0 V', sx + 10, sy + sh + 15, { px: PXS, weight: 700, col: c.labelMuted });
  label(ctx, c, '100 V', sx + sw - 12, sy + sh + 15, { px: PXS, weight: 700, col: c.labelMuted });

  // LED + terminals
  if (on) {
    ctx.beginPath(); ctx.arc(x + 222, y + 41, 10, 0, TAU);
    ctx.fillStyle = alpha(c.good, 0.3);
    ctx.fill();
  }
  drawBall(ctx, c, x + 222, y + 41, 5, on ? c.good : c.track);
  drawBall(ctx, c, tl.x, tl.y, 6, black);
  drawBall(ctx, c, tr.x, tr.y, 6, red);
  return { lever: { x: sx - 10, y: sy - 10, w: sw + 20, h: sh + 20 } };
}

function rungs(ctx, c, x0, x1, yTop, yBot, pitch, seed) {
  const n = Math.max(1, Math.round((x1 - x0) / pitch));
  for (let i = 0; i < n; i++) {
    const rx = x0 + (i + 0.5) * ((x1 - x0) / n);
    const pair = pairCols(c, i + seed);
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = pair[0];
    ctx.beginPath(); ctx.moveTo(rx, yTop); ctx.lineTo(rx, (yTop + yBot) / 2); ctx.stroke();
    ctx.strokeStyle = pair[1];
    ctx.beginPath(); ctx.moveTo(rx, (yTop + yBot) / 2); ctx.lineTo(rx, yBot); ctx.stroke();
  }
}

/**
 * Sticky-end ligation as one ladder: the vector (right, blue) was cut by EcoRI and carries a 5' AATT
 * overhang on its top strand; the insert (left, pink, draggable) carries the complementary 3' overhang
 * on its bottom strand. Dragged together the bases pair with hydrogen-bond bars snapping in, then DNA
 * ligase glides down the joint sealing first the top nick, then the bottom one.
 * mode: 'same' (EcoRI + EcoRI) | 'diff' (EcoRI + SalI: 0 of 4 pair, refused) | 'blunt' (SmaI:/**
 * Sticky-end ligation as one ladder: the vector (right, blue) was cut by EcoRI and carries a 5' AATT
 * overhang on its top strand; the insert (left, pink, draggable) carries the complementary 3' overhang
 * on its bottom strand. Dragged together the bases pair with hydrogen-bond bars snapping in, then DNA
 * ligase (waiting at the top left) glides down the joint sealing first the top nick, then the bottom one.
 * mode: 'same' (EcoRI + EcoRI) | 'diff' (EcoRI + SalI: 0 of 4 pair, refused) | 'blunt' (SmaI: no overhang)
 * o: { t, mode, insertX, insertY, docked, pairT, sealT, dragging, refuse }
 * -> { insert (hit box), dockDx, joint }
 */
export function drawStickyEndDock(ctx, c, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const mode = o.mode ?? 'same';
  const blunt = mode === 'blunt', diff = mode === 'diff';
  const sealT = clamp01(o.sealT ?? 0);
  const docked = !!o.docked;
  const pairT = o.pairT ?? 0;
  const refuse = clamp01(o.refuse ?? 0);
  const PITCH = 32, GAP = 96, L = 160;
  const ov = blunt ? 0 : 128;
  const cy = y + h * 0.5, yTop = cy - GAP / 2, yBot = cy + GAP / 2;
  const vx0 = x + 340, vx1 = vx0 + ov + L;          // the vector's top strand starts at its overhang
  const startIx0 = x + 20;
  const dockDx = vx0 - (startIx0 + L);                // insert tip meets the vector overhang
  const shake = refuse > 0 ? Math.sin(t * 42) * 3 * refuse : 0;
  const ix0 = startIx0 + (o.insertX ?? 0) + shake, ix1 = ix0 + L;
  const iy = o.insertY ?? 0;
  const yT = yTop + iy, yB = yBot + iy;
  const vecCol = c.s1, insCol = c.s4;
  const vBases = ['A', 'A', 'T', 'T'];
  const iBases = diff ? ['A', 'G', 'C', 'T'] : ['T', 'T', 'A', 'A'];
  const tile = (ch, px, py) => baseTile(ctx, c, ch, px, py, 29, 38, 20);
  const ligaseHome = [x + 62, y + h - 56];

  drawSpotlight(ctx, c, vx0 + 40, cy, 340, 0.9);
  // the docked footprint, while the insert is carried
  if (o.dragging && !docked) {
    ctx.save();
    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -t * 20;
    rr(ctx, startIx0 + dockDx - 14, yTop - 26, L + ov + 28, GAP + 52, 14);
    ctx.strokeStyle = alpha(c.accent, 0.45 + 0.2 * Math.sin(t * 5));
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }
  // vector: top strand runs through its overhang, bottom strand starts after it
  tube(ctx, [[vx0, yTop], [vx1, yTop]], vecCol, 12);
  tube(ctx, [[vx0 + ov, yBot], [vx1, yBot]], vecCol, 12);
  rungs(ctx, c, vx0 + ov, vx1, yTop, yBot, PITCH, 3);
  if (!blunt) for (let i = 0; i < 4; i++) tile(vBases[i], vx0 + 32 * i + 16, yTop);
  // insert: bottom strand runs through its overhang, top strand ends at the body
  tube(ctx, [[ix0, yB], [ix1 + ov, yB]], insCol, 12);
  tube(ctx, [[ix0, yT], [ix1, yT]], insCol, 12);
  rungs(ctx, c, ix0, ix1, yT, yB, PITCH, 5);
  if (!blunt) for (let i = 0; i < 4; i++) tile(iBases[i], ix1 + 32 * i + 16, yB);

  // hydrogen bonds snap in, one pair at a time (2 bars per A-T pair)
  if (docked && !blunt && !diff) {
    for (let i = 0; i < 4; i++) {
      const k = lagged(pairT, i, 4, { dur: 0.16, lag: 0.07, ease: outBack });
      if (k <= 0) continue;
      const px = vx0 + 32 * i + 16;
      ctx.save();
      ctx.translate(px, cy);
      ctx.scale(k, k);
      for (const dy of [-14, 14]) {
        rr(ctx, -9, dy - 3, 18, 6, 3);
        ctx.fillStyle = c.good;
        ctx.fill();
      }
      ctx.restore();
    }
  }
  if (refuse > 0) {
    ctx.save();
    ctx.globalAlpha *= refuse;
    ctx.strokeStyle = c.bad;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      const px = vx0 + 32 * i + 16;
      ctx.beginPath();
      ctx.moveTo(px - 8, cy - 8); ctx.lineTo(px + 8, cy + 8);
      ctx.moveTo(px + 8, cy - 8); ctx.lineTo(px - 8, cy + 8);
      ctx.stroke();
    }
    ctx.restore();
  }
  // the two nicks of the joint, and the ligase that seals them
  let joint = { x: vx0 + 48, y: cy };
  let ligaseAt = null;
  if (docked && !diff && !blunt) {
    const nicks = [{ x: vx0, y: yTop, at: 0.3 }, { x: vx0 + ov, y: yBot, at: 0.72 }];
    for (const n of nicks) {
      if (sealT < n.at) {
        ctx.strokeStyle = alpha(c.bgDeep, 0.9);
        ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(n.x, n.y - 9); ctx.lineTo(n.x, n.y + 9); ctx.stroke();
        ctx.beginPath(); ctx.arc(n.x, n.y, 11 + Math.sin(t * 6) * 2.5, 0, TAU);
        ctx.strokeStyle = c.warning;
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else {
        drawBall(ctx, c, n.x, n.y, 6, c.gold);
        flashAt(ctx, n.x, n.y, (sealT - n.at) / 0.12, c.gold, 9, 2.4);
      }
    }
    if (sealT > 0 && sealT < 1) {
      const p1 = [vx0, yTop - 24], p2 = [vx0 + ov, yBot + 24], p3 = [vx0 + ov + 90, yBot + 80];
      const seg = sealT < 0.3 ? [ligaseHome, p1, smooth(sealT / 0.3)]
        : sealT < 0.72 ? [p1, p2, smooth((sealT - 0.3) / 0.42)] : [p2, p3, smooth((sealT - 0.72) / 0.28)];
      ligaseAt = [lerp(seg[0][0], seg[1][0], seg[2]), lerp(seg[0][1], seg[1][1], seg[2])];
      const close = sealT < 0.3 ? smooth(sealT / 0.3) : sealT < 0.72 ? smooth((sealT - 0.3) / 0.42) : 1;
      drawLigase(ctx, c, ligaseAt[0], ligaseAt[1], 60, { sealT: close, color: c.good, angle: Math.atan2(seg[1][1] - seg[0][1], seg[1][0] - seg[0][0]) + Math.PI / 2 });
      joint = { x: ligaseAt[0], y: ligaseAt[1] };
    }
  }
  // the enzyme that made the cut, still hovering over the vector's overhang
  const cutName = blunt ? 'SmaI' : 'EcoRI';
  drawRestrictionEnzyme(ctx, c, vx0 + 20, yTop - 100, 44, { angle: Math.PI / 2, cutT: 0.82 + 0.06 * Math.sin(t * 2), color: c.warning });
  label(ctx, c, cutName, vx0 + 20, yTop - 140, { col: c.warning });
  // DNA ligase waits at the top left until it is run
  if (!ligaseAt) {
    drawLigase(ctx, c, ligaseHome[0], ligaseHome[1], 56, { sealT: 0.4 + 0.15 * Math.sin(t * 1.6), color: c.good });
  }
  // labels
  pill(ctx, c, 'DNA ligase', ligaseHome[0] + 70, ligaseHome[1] - 6, { variant: 'tint', tone: c.good, size: PXS, align: 'left', display: true });
  pill(ctx, c, blunt ? 'Vector: plasmid, blunt (SmaI)' : 'Vector: plasmid, EcoRI cut', vx0 + ov + 84, yTop - 54, { variant: 'outline', tone: vecCol, size: PX, display: true });
  pill(ctx, c, diff ? 'Insert: gene, SalI cut' : blunt ? 'Insert: gene, blunt' : 'Insert: gene, EcoRI cut', (ix0 + ix1) / 2, yT - 54, { variant: 'outline', tone: insCol, size: PX, display: true });
  if (!blunt) {
    pill(ctx, c, "5' AATT sticky end", vx0 + 166, yTop - 100, { variant: 'tint', tone: c.warning, size: PX, display: true });
    leader(ctx, vx0 + 120, yTop - 84, vx0 + 72, yTop - 17, c.warning, 0.9, t, { frame: rect });
  } else {
    pill(ctx, c, 'blunt end: no overhang', vx0 + 166, yTop - 100, { variant: 'outline', tone: c.stroke, size: PX, display: true });
    leader(ctx, vx0 + 120, yTop - 84, vx0 + 12, yTop - 17, c.labelMuted, 0.9, t, { frame: rect });
  }
  const lowX = clamp(ix1 + ov / 2, x + 120, x + w - 120);
  const lowerText = blunt ? 'blunt end: nothing to hold' : diff ? "3' AGCT overhang: cannot pair" : docked ? 'A-T pairs: 8 hydrogen bonds' : "3' TTAA overhang";
  const lbg = diff ? c.bad : docked && !diff ? c.good : insCol;
  pill(ctx, c, lowerText, lowX, yB + 50, { variant: 'tint', tone: lbg, size: PX, display: true });
  leader(ctx, lowX, yB + 34, ix1 + ov / 2, yB + 17, c.label, 0.75, t, { frame: rect });
  pill(ctx, c, blunt ? 'blunt cut: SmaI CCC|GGG' : 'palindrome: G|AATTC', x + 150, y + 30, { variant: 'outline', tone: c.stroke, size: PXS, display: true });
  return {
    insert: { x: ix0 - 14, y: yT - 24, w: L + ov + 28, h: yB - yT + 48 },
    dockDx,
    joint,
  };
}

function baseTile(ctx, c, ch, x, y, w, h, px) {
  const col = c[BASE_TILE[ch] ?? 's1'];
  rr(ctx, x - w / 2, y - h / 2 + 3, w, h, 6);
  ctx.fillStyle = alpha(darken(col, 0.4), 0.7);
  ctx.fill();
  rr(ctx, x - w / 2, y - h / 2, w, h, 6);
  ctx.fillStyle = col;
  ctx.fill();
  ctx.strokeStyle = darken(col, 0.4);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  label(ctx, c, ch, x, y + 1, { px, col: inkOn(c, col), halo: false });
}

/** Thermal cycler knob: three detents, each a PCR step temperature. */
export const PCR_PHASES = [
  { id: 'denature', tempC: 94, label: 'Denature', short: 'unzip', a: -2.72 },
  { id: 'anneal', tempC: 55, label: 'Anneal', short: 'anneal', a: -Math.PI / 2 },
  { id: 'extend', tempC: 72, label: 'Extend', short: 'extend', a: -0.42 },
];

export function phaseAngle(id) {
  return (PCR_PHASES.find((p) => p.id === id) ?? PCR_PHASES[0]).a;
}

/** The temperature the knob shows at angle a: between two detents it reads between their values. */
export function knobTemp(a) {
  const ps = [...PCR_PHASES].sort((p, q) => p.a - q.a);
  if (a <= ps[0].a) return ps[0].tempC;
  if (a >= ps[2].a) return ps[2].tempC;
  for (let i = 0; i < 2; i++) {
    if (a <= ps[i + 1].a) return lerp(ps[i].tempC, ps[i + 1].tempC, (a - ps[i].a) / (ps[i + 1].a - ps[i].a));
  }
  return ps[2].tempC;
}

function primerBar(ctx, c, x0, x1, y, k = 1) {
  if (k <= 0.02) return;
  ctx.save();
  ctx.translate((x0 + x1) / 2, y);
  ctx.scale(k, k);
  ctx.translate(-(x0 + x1) / 2, -y);
  tube(ctx, [[x0, y], [x1, y]], c.warning, 7, { sheen: false });
  ctx.strokeStyle = darken(c.warning, 0.4);
  ctx.lineWidth = 1.5;
  for (let i = 1; i < 3; i++) {
    const px = x0 + (i / 3) * (x1 - x0);
    ctx.beginPath(); ctx.moveTo(px, y - 3); ctx.lineTo(px, y + 3); ctx.stroke();
  }
  ctx.restore();
}

function drawPcrDna(ctx, c, o) {
  const { x0, x1, midY, sep, phase, phaseT, t, heat } = o;
  const len = x1 - x0;
  // the strands separate with a spring; the break front sweeps left -> right
  const unz = phase === 'denature' ? spring(Math.min(1, phaseT * 1.15), 'playful') : 1;
  const front = phase === 'denature' ? phaseT * (len + 60) : len + 60;
  const local = (px) => clamp01((front - (px - x0)) / 50);
  const wob = (px, s) => Math.sin(px * 0.11 + t * 4.2 + s) * 3.5 * local(px) * heat;
  const yT = (px) => midY - sep * unz * local(px) + wob(px, 1);
  const yB = (px) => midY + sep * unz * local(px) + wob(px, -1);
  // hydrogen-bond rungs break as the front passes
  const n = Math.round(len / 18);
  for (let i = 0; i < n; i++) {
    const px = x0 + (i + 0.5) * (len / n);
    const k = 1 - local(px);
    if (k <= 0.02) continue;
    const a = yT(px), b = yB(px), m = (a + b) / 2;
    const pair = pairCols(c, i + 1);
    ctx.save();
    ctx.globalAlpha *= k;
    ctx.lineCap = 'round';
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = pair[0];
    ctx.beginPath(); ctx.moveTo(px, a); ctx.lineTo(px, m); ctx.stroke();
    ctx.strokeStyle = pair[1];
    ctx.beginPath(); ctx.moveTo(px, m); ctx.lineTo(px, b); ctx.stroke();
    ctx.restore();
  }
  // template strands as smooth wavy rails
  for (const [fn, col] of [[yT, c.s1], [yB, c.s5]]) {
    const pts = [];
    for (let i = 0; i <= 24; i++) { const px = x0 + (i / 24) * len; pts.push([px, fn(px)]); }
    tube(ctx, pts, col, 8);
  }
  // primers: drifting free at 94 C, annealing at 55 C, docked at 72 C
  const pLen = 36;
  const rpT = [x1 - pLen, x1], fpT = [x0, x0 + pLen];
  let dockK = 0, ext = 0;
  if (phase === 'anneal') {
    const p = clamp01(phaseT / 0.7);
    dockK = phaseT >= 0.7 ? 1.6 - 0.6 * smooth((phaseT - 0.7) / 0.3) : 0.7 + 0.3 * p;
    const e = ease.outCubic(p);
    const jx = (1 - p) * 10, jy = (1 - p) * 10;
    // reverse primer drifts in from the upper right, forward primer from the lower left
    const rx = lerp(x1 - 60, rpT[0], e) + Math.sin(t * 5 + 1) * jx, ry = lerp(midY - 70, 0, e) + Math.cos(t * 4.3) * jy;
    const fx = lerp(x0 + 24, fpT[0], e) + Math.cos(t * 4.7 + 2) * jx, fy = lerp(midY + 70, 0, e) + Math.sin(t * 5.3) * jy;
    primerBar(ctx, c, rx, rx + pLen, yT(rx + pLen / 2) + 9 + ry * (1 - e), dockK * 0.8);
    primerBar(ctx, c, fx, fx + pLen, yB(fx + pLen / 2) - 9 + fy * (1 - e), dockK * 0.8);
    if (phaseT >= 0.7) {
      const u = (phaseT - 0.7) / 0.3;
      flashAt(ctx, rpT[0] + pLen / 2, yT(rpT[0]) + 9, u, c.warning, 7, 2);
      flashAt(ctx, fpT[0] + pLen / 2, yB(fpT[0]) - 9, u, c.warning, 7, 2);
    }
  } else if (phase === 'extend') {
    dockK = phaseT >= 0.2 ? 1 : outBack(clamp01(phaseT / 0.2));
    ext = clamp01((phaseT - 0.2) / 0.8);
  } else {
    const dx = Math.sin(t * 0.9) * 8, dy = Math.cos(t * 0.7) * 6;
    primerBar(ctx, c, x1 - 70 + dx, x1 - 34 + dx, midY - 72 + dy, 1);
    primerBar(ctx, c, x0 + 20 + dx, x0 + 56 + dx, midY + 72 - dy, 1);
  }
  if (phase === 'extend') {
    const grow = ext * (len - pLen);
    // top: the reverse primer is extended right -> left; bottom: the forward primer left -> right
    const topPts = [], botPts = [];
    for (let i = 0; i <= 20; i++) {
      const u = i / 20;
      const tx = lerp(x1 - pLen - grow, x1, u), bx = lerp(x0, x0 + pLen + grow, u);
      topPts.push([tx, yT(tx) + 9]);
      botPts.push([bx, yB(bx) - 9]);
    }
    tube(ctx, topPts, c.good, 7, { sheen: false });
    tube(ctx, botPts, c.good, 7, { sheen: false });
    primerBar(ctx, c, rpT[0], rpT[1], yT(x1 - pLen / 2) + 9, dockK);
    primerBar(ctx, c, fpT[0], fpT[1], yB(x0 + pLen / 2) - 9, dockK);
    ctx.strokeStyle = alpha(c.good, 0.7);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let px = x0 + pLen + 9; px < x0 + pLen + grow - 4; px += 12) {
      ctx.beginPath(); ctx.moveTo(px, yB(px) - 5); ctx.lineTo(px, yB(px) + 5); ctx.stroke();
    }
    for (let px = x1 - pLen - 9; px > x1 - pLen - grow + 4; px -= 12) {
      ctx.beginPath(); ctx.moveTo(px, yT(px) - 5); ctx.lineTo(px, yT(px) + 5); ctx.stroke();
    }
    // Taq polymerase clasps ride the growing 3' ends
    const txq = x1 - pLen - grow, bxq = x0 + pLen + grow;
    drawLigase(ctx, c, txq, yT(txq) + 6, 40, { sealT: 0.72, color: c.s4, angle: Math.PI });
    drawLigase(ctx, c, bxq, yB(bxq) - 6, 40, { sealT: 0.72, color: c.s4, angle: 0 });
  }
  label(ctx, c, "5'", x0 - 12, yT(x0), { px: PXS, col: c.labelMuted });
  label(ctx, c, "3'", x1 + 12, yT(x1), { px: PXS, col: c.labelMuted });
  label(ctx, c, "3'", x0 - 12, yB(x0), { px: PXS, col: c.labelMuted });
  label(ctx, c, "5'", x1 + 12, yB(x1), { px: PXS, col: c.labelMuted });
}

/**
 * A bench-top PCR thermal cycler: a body with a heated lid standing open behind a tube block, the
 * reaction tube (SimGlass) zoomed so the DNA reads, and a rotary temperature knob (94 / 55 / 72 C) on
 * the front panel. Inside the tube the double helix unzips with a spring, primers drift in and anneal,
 * Taq polymerase glides along each template laying down the new strand; finished copies join a pool at
 * the foot of the tube while a card traces the log fluorescence against the Ct threshold.
 * state: { phase, phaseT, cycles, copies, ctCycle }
 * o: { t, knobAngle, dragging, primersDocked, curve, curveK, poolAge, poolFrom }
 * -> { knob: { x, y, r } }
 */
export function drawLivePcrChamber(ctx, c, state, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const phase = state.phase ?? 'denature';
  const phaseT = clamp01(state.phaseT ?? 0);
  const cycles = state.cycles ?? 0, copies = state.copies ?? 1, ctCycle = state.ctCycle ?? 10;
  const knobA = o.knobAngle ?? phaseAngle(phase);
  const tempC = clamp(knobTemp(knobA), 50, 96);
  const benchY = y + h;
  const thermCol = tempC >= 86 ? c.s6 : tempC <= 62 ? c.s1 : c.s3;

  const bx = x + 8, bw = 452, bh = 104, by = benchY - bh;
  const tx = x + 118, ty = y + 30, tw = 230, th = 260;
  const kx = bx + bw - 78, ky = by + 60, kr = 25;

  // heated lid, hinged open behind the block
  const lidY = by - 40;
  rr(ctx, x + 56, lidY - 6, 340, 10, 4);
  ctx.fillStyle = lighten(c.raised, 0.12);
  ctx.fill();
  ctx.strokeStyle = darken(c.raised, 0.4);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  rr(ctx, x + 56, lidY, 340, 36, 8);
  ctx.fillStyle = alpha(c.bgDeep, 0.78);
  ctx.fill();
  for (let i = 0; i < 9; i++) {
    ctx.beginPath(); ctx.arc(x + 86 + i * 35, lidY + 18, 3.5, 0, TAU);
    ctx.fillStyle = c.track;
    ctx.fill();
  }
  rr(ctx, x + 66, lidY + 34, 320, 8, 4);
  ctx.fillStyle = darken(c.raised, 0.3);
  ctx.fill();
  pill(ctx, c, 'heated lid', x + 40, lidY + 18, { align: 'left', variant: 'outline', tone: c.stroke, size: PXS, display: true });

  // the cycler body
  drawShadow(ctx, c, bx + bw / 2, benchY + 3, bw / 2 + 6, 7);
  rr(ctx, bx, by, bw, bh, 12);
  ctx.fillStyle = c.raised;
  ctx.fill();
  rr(ctx, bx, by, bw, 18, 12);
  ctx.fillStyle = lighten(c.raised, 0.12);
  ctx.fill();
  ctx.fillStyle = alpha(darken(c.raised, 0.12), 0.5);
  ctx.fillRect(bx + 1, by + 18, bw - 2, bh - 19);
  rr(ctx, bx, by, bw, bh, 12);
  ctx.strokeStyle = darken(c.raised, 0.42);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = alpha(lighten(c.raised, 0.4), 0.7);
  ctx.fillRect(bx + 10, by + 1.5, bw - 20, 1.5);
  // tube block on the top face
  rr(ctx, bx + 100, by + 3, 300, 13, 4);
  ctx.fillStyle = alpha(c.bgDeep, 0.7);
  ctx.fill();
  for (let i = 0; i < 13; i++) {
    ctx.beginPath(); ctx.arc(bx + 116 + i * 22, by + 9.5, 3, 0, TAU);
    ctx.fillStyle = alpha(c.track, 0.9);
    ctx.fill();
  }
  // display window
  rr(ctx, bx + 12, by + 28, 84, 40, 6);
  ctx.fillStyle = alpha(c.bgDeep, 0.85);
  ctx.fill();
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  label(ctx, c, `${Math.round(tempC)}\u00b0C`, bx + 54, by + 48, { px: 22, display: true, col: thermCol, halo: false });
  label(ctx, c, (PCR_PHASES.find((p) => p.id === phase) ?? PCR_PHASES[0]).label, bx + 54, by + 84, { px: PXS });
  // the well the hero tube stands in
  ctx.beginPath();
  ellipse(ctx, tx + tw / 2, by + 9, tw * 0.33, 7);
  ctx.fillStyle = alpha(c.bgDeep, 0.75);
  ctx.fill();

  // the reaction tube
  const g = glassBox('tumbler', tx, ty, tw, th, { taper: 0.36, wall: 5, r: 9 });
  const inn = g.inner, floor = g.floor, surf = floor - inn.h * 0.62;
  drawGlass(ctx, c, g, { far: 0.1 });
  drawGlassLiquid(ctx, c, g, { level: 0.62, fill: thermCol, opacity: 0.2, front: false });
  ctx.save();
  glassPath(ctx, g, inn);
  ctx.clip();
  // free nucleotides always drift in the mix
  const rnd = mulberry32(21);
  for (let i = 0; i < 18; i++) {
    const h1 = rnd(), h2 = rnd(), h3 = rnd(), h4 = rnd(), h5 = rnd();
    const col = [c.s2, c.s8, c.s3, c.s1][i % 4];
    const px = inn.x + 10 + h1 * (inn.w - 20) + Math.sin(t * 0.9 + h3 * TAU) * 7;
    const py = surf + 10 + h2 * (floor - surf - 70) + Math.cos(t * 0.7 + h4 * TAU) * 7;
    drawBall(ctx, c, px, py, 2.6 + h5 * 1.4, alpha(col, 0.85));
  }
  if (tempC > 84) {
    const span = floor - 50 - (surf + 6);
    for (let i = 0; i < 6; i++) {
      const ph0 = (i * 0.37) % 1;
      const yy = floor - 50 - ((t * 26 + ph0 * span) % span);
      drawBall(ctx, c, inn.x + 30 + ((i * 53) % (inn.w - 60)) + Math.sin(t * 3 + i) * 2, yy, 2.2, alpha(c.glass, 0.7));
    }
  }
  drawPcrDna(ctx, c, { x0: inn.x + 40, x1: inn.x + inn.w - 40, midY: surf + 82, sep: 42, phase, phaseT, t, heat: (tempC - 50) / 44 });
  // the DNA pool at the foot of the tube: one more mini duplex per doubling, new ones pop in
  const count = Math.min(10, Math.max(0, copies - 1));
  for (let i = 0; i < count; i++) {
    const px = inn.x + 28 + (i % 5) * 34, py = floor - 40 + Math.floor(i / 5) * 16;
    const k = i >= (o.poolFrom ?? 99) ? slamScale((o.poolAge ?? 9) - (i - (o.poolFrom ?? 99)) * 0.07) : 1;
    if (k <= 0) continue;
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(k, k);
    ctx.lineCap = 'round';
    ctx.lineWidth = 3;
    for (const [dy, colr] of [[-2.5, c.s1], [2.5, c.good]]) {
      ctx.strokeStyle = colr;
      ctx.beginPath(); ctx.moveTo(-8, dy); ctx.lineTo(8, dy); ctx.stroke();
    }
    ctx.restore();
  }
  if (copies - 1 > 10) label(ctx, c, `+${fmtCount(copies - 11)}`, inn.x + inn.w / 2, floor - 58, { px: PXS, col: c.good });
  ctx.restore();
  drawGlassFront(ctx, c, g, { shade: 0.18 });
  pill(ctx, c, 'reaction tube', tx + tw / 2, ty - 16, { variant: 'outline', tone: c.glass, size: PXS, display: true });

  // legend, colour-coded to the molecules
  chipColumn(ctx, c, [
    { text: 'Template', bg: c.s1, ink: inkOn(c, c.s1) },
    { text: 'Primer', bg: c.warning, ink: inkOn(c, c.warning) },
    { text: 'Taq', bg: c.s4, ink: inkOn(c, c.s4) },
    { text: 'New DNA', bg: c.good, ink: inkOn(c, c.good) },
  ], x + 8, y + 4, { align: 'left', size: PXS });

  // the three-step program the knob walks through (the active step lit)
  chipColumn(ctx, c, PCR_PHASES.map((p) => {
    const on = p.id === phase;
    return { text: `${p.tempC}\u00b0 ${p.short}`, bg: on ? thermCol : c.raised, ink: on ? inkOn(c, thermCol) : c.labelMuted };
  }), x + 352, y + 48, { align: 'left', size: PXS, gap: 6 });

  // rotary temperature knob
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(kx, ky, kr + 9, PCR_PHASES[0].a, PCR_PHASES[2].a);
  ctx.strokeStyle = alpha(c.track, 0.9); ctx.lineWidth = 4; ctx.stroke();
  ctx.beginPath(); ctx.arc(kx, ky, kr + 9, PCR_PHASES[0].a, knobA);
  ctx.strokeStyle = thermCol; ctx.lineWidth = 4; ctx.stroke();
  for (const p of PCR_PHASES) {
    const on = p.id === phase;
    ctx.beginPath();
    ctx.moveTo(kx + Math.cos(p.a) * (kr + 3), ky + Math.sin(p.a) * (kr + 3));
    ctx.lineTo(kx + Math.cos(p.a) * (kr + 14), ky + Math.sin(p.a) * (kr + 14));
    ctx.strokeStyle = on ? thermCol : c.stroke;
    ctx.lineWidth = on ? 3 : 2;
    ctx.stroke();
    label(ctx, c, String(p.tempC), kx + Math.cos(p.a) * (kr + 27), ky + Math.sin(p.a) * (kr + 27), { px: PXS, col: on ? thermCol : c.labelMuted });
  }
  drawBall(ctx, c, kx, ky, kr, c.raised);
  ctx.beginPath(); ctx.arc(kx, ky, kr - 2, 0, TAU);
  ctx.strokeStyle = alpha(c.stroke, 0.5);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    ctx.beginPath();
    ctx.moveTo(kx + Math.cos(a) * (kr - 7), ky + Math.sin(a) * (kr - 7));
    ctx.lineTo(kx + Math.cos(a) * (kr - 3), ky + Math.sin(a) * (kr - 3));
    ctx.strokeStyle = alpha(darken(c.raised, 0.3), 0.6);
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(kx + Math.cos(knobA) * 6, ky + Math.sin(knobA) * 6);
  ctx.lineTo(kx + Math.cos(knobA) * (kr - 5), ky + Math.sin(knobA) * (kr - 5));
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 5;
  ctx.stroke();
  if (o.dragging) {
    ctx.beginPath(); ctx.arc(kx, ky, kr + 4, 0, TAU);
    ctx.strokeStyle = alpha(c.accent, 0.8);
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  // the qPCR card: copies and the log fluorescence curve against the Ct threshold
  const curve = o.curve ?? [];
  const crossed = cycles >= ctCycle;
  const cx = x + 468, cy = y + 28, cw = w - 472, ch = 318;
  drawCard(ctx, c, cx, cy, cw, ch, 1, { accent: crossed ? c.good : thermCol });
  label(ctx, c, 'Fluorescence (log)', cx + 12, cy + 26, { align: 'left' });
  label(ctx, c, fmtCount(copies), cx + cw / 2, cy + 62, { px: 24, display: true, col: crossed ? c.good : c.label });
  label(ctx, c, `copies after cycle ${cycles}`, cx + cw / 2, cy + 86, { px: PXS, weight: 700, col: c.labelMuted });
  const px0 = cx + 26, py0 = cy + 112, pw = cw - 40, ph = 150, maxC = 20, maxF = 6.5;
  const X = (n) => px0 + (n / maxC) * pw, Y = (f) => py0 + ph - (f / maxF) * ph;
  const fluorAt = (n) => {
    const i = clamp(Math.floor(n), 0, curve.length - 2);
    const a = curve[i]?.fluor ?? 0, b = curve[i + 1]?.fluor ?? a;
    return lerp(a, b, n - Math.floor(n));
  };
  ctx.strokeStyle = alpha(c.stroke, 0.6);
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(px0, py0); ctx.lineTo(px0, py0 + ph); ctx.lineTo(px0 + pw, py0 + ph); ctx.stroke();
  for (const n of [0, 10, 20]) label(ctx, c, String(n), X(n), py0 + ph + 12, { px: PXS, weight: 700, col: c.labelMuted });
  label(ctx, c, 'cycle', px0 + pw / 2, py0 + ph + 28, { px: PXS, weight: 700, col: c.labelMuted });
  const ctF = curve[ctCycle]?.fluor ?? 3;
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = c.warning;
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(px0, Y(ctF)); ctx.lineTo(px0 + pw, Y(ctF)); ctx.stroke();
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = alpha(c.stroke, 0.55);
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let n = 0; n <= maxC; n += 0.5) { if (n === 0) ctx.moveTo(X(n), Y(fluorAt(n))); else ctx.lineTo(X(n), Y(fluorAt(n))); }
  ctx.stroke();
  ctx.restore();
  const k = clamp(o.curveK ?? cycles, 0, maxC);
  ctx.beginPath();
  for (let n = 0; n <= k + 1e-6; n += 0.1) { if (n === 0) ctx.moveTo(X(n), Y(fluorAt(n))); else ctx.lineTo(X(n), Y(fluorAt(n))); }
  ctx.strokeStyle = crossed ? c.good : c.accent;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.stroke();
  if (k > 0) drawBall(ctx, c, X(k), Y(fluorAt(k)), 5, crossed ? c.good : c.accent);
  label(ctx, c, `Ct ${ctCycle}`, px0 + pw - 2, Y(ctF) - 10, { align: 'right', px: PXS, col: crossed ? c.good : c.warning });

  return { knob: { x: kx, y: ky, r: kr + 11 } };
}
