/**
 * SimEnergyDiagram.js - Full-stage 4-layer Quill Canvas2D quantum, MO-magnet,
 * CFT-cuvette, and animated molecular-collision kinetics apparatus.
 *
 *   orbital-boxes : layered translucent 3d probability lobes + 4s shell halo,
 *                   brushed-bezel spin-only magnetometer, Aufbau chambers.
 *   lcao-mo       : AO - MO - AO ladder with AO boxes, phase-lobe icons, s-p
 *                   mixing flag + liquid-O2 dewar pouring between N / S poles.
 *   cft-split     : d-orbital splitting with Delta gauge, pairing-energy P
 *                   threshold, clickable spectrochemical ligand ticks + glass
 *                   cuvette with absorbed / transmitted photon beams.
 *   rxn-profile   : collision hill with A-B + C clusters -> [A..B..C]++ -> A + B-C.
 *
 * Closed resolved palette `c` only (zero hardcoded hex/rgb); ASCII-only JS.
 */
import {
  rr, alpha, darken, lighten, mix, luma, font, inkOn, pill, lerp, clamp01,
} from './SimLook.js';
import { drawBall } from './SimAtom.js';

const TAU = Math.PI * 2;
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
const isDay = (c) => luma(c.bgSurface) > 0.5;

const SUP = {
  0: '\u2070', 1: '\u00b9', 2: '\u00b2', 3: '\u00b3', 4: '\u2074',
  5: '\u2075', 6: '\u2076', 7: '\u2077', 8: '\u2078', 9: '\u2079',
};
const supDigits = (s) => String(s).replace(/[0-9]/g, (d) => SUP[d]);

/** '[Ar] 4s2 3d4' -> '[Ar] 4s\u00b2 3d\u2074'; 't2g4 eg2' -> 't\u2082g\u2074 eg\u00b2'. */
export function prettyConfig(str) {
  return String(str ?? '')
    .replace(/\^(\d+)/g, (_, n) => supDigits(n))
    .replace(/(\d[spdf])(\d+)/g, (_, a, n) => a + supDigits(n))
    .replace(/t2g(\d*)/g, (_, n) => 't\u2082g' + supDigits(n))
    .replace(/\beg(\d+)/g, (_, n) => 'eg' + supDigits(n))
    .replace(/\bt2(\d*)/g, (_, n) => 't\u2082' + supDigits(n))
    .replace(/\be(\d+)/g, (_, n) => 'e' + supDigits(n));
}

/** Orbital-set label: 't2g' -> 't\u2082g', 't2' -> 't\u2082'. */
export function prettyOrb(lbl) {
  return String(lbl ?? '').replace(/t2g/g, 't\u2082g').replace(/\bt2\b/g, 't\u2082');
}

function knockText(ctx, c, txt, x, y, align, col, fnt) {
  ctx.font = fnt;
  const tw = ctx.measureText(txt).width;
  const left = align === 'right' ? x - tw : align === 'center' ? x - tw / 2 : x;
  rr(ctx, left - 3, y - 11, tw + 6, 15, 4);
  ctx.fillStyle = alpha(c.bgSurface, 0.96);
  ctx.fill();
  ctx.fillStyle = col;
  ctx.textAlign = align;
  ctx.fillText(txt, x, y);
  return tw;
}

function panel(ctx, c, x, y, w, h, rim = c.stroke) {
  rr(ctx, x, y + 3, w, h, 16);
  ctx.fillStyle = alpha(darken(c.bgDeep, 0.2), 0.45);
  ctx.fill();
  rr(ctx, x, y, w, h, 16);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, alpha(lighten(c.bgSurface, 0.04), 0.94));
  g.addColorStop(1, alpha(c.bgSurface, 0.9));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = rim;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawEnergyAxis(ctx, c, ax, yBot, yTop) {
  ctx.save();
  ctx.strokeStyle = alpha(c.label, 0.7);
  ctx.fillStyle = alpha(c.label, 0.7);
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(ax, yBot); ctx.lineTo(ax, yTop + 7); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(ax, yTop); ctx.lineTo(ax - 4.5, yTop + 9); ctx.lineTo(ax + 4.5, yTop + 9); ctx.closePath(); ctx.fill();
  ctx.translate(ax - 9, (yBot + yTop) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.fillText('Energy \u2191', 0, 0);
  ctx.restore();
}

function drawOrbitalBox(ctx, c, x, y, w, h, state = 'empty') {
  const day = isDay(c);
  const rimCol = state === 'warn' ? c.s6 : state === 'good' ? c.good : state === 'filled' ? c.accent : c.stroke;
  const fillCol = state === 'empty'
    ? (day ? mix(c.bgSurface, c.stroke, 0.08) : alpha(c.bgDeep, 0.88))
    : mix(c.bgSurface, rimCol, day ? 0.14 : 0.24);
  const rad = Math.min(9, w * 0.25, h * 0.25);

  rr(ctx, x, y + 3, w, h, rad);
  ctx.fillStyle = day ? alpha(darken(rimCol, 0.2), 0.26) : alpha(darken(rimCol, 0.52), 0.72);
  ctx.fill();
  rr(ctx, x, y, w, h, rad);
  ctx.fillStyle = fillCol;
  ctx.fill();
  ctx.strokeStyle = rimCol;
  ctx.lineWidth = state === 'empty' ? 1.6 : 2.2;
  ctx.stroke();
  ctx.fillStyle = alpha(lighten(rimCol, 0.45), day ? 0.16 : 0.24);
  ctx.fillRect(x + rad * 0.6, y + 2, w - rad * 1.2, 2.5);
}

function drawSpinArrows(ctx, c, cx, cy, count, size = 24, o = {}) {
  const day = isDay(c);
  const half = size * 0.46;
  const spread = o.spread ?? Math.max(3.5, size * 0.25);
  const headW = Math.max(2.4, size * 0.18);
  const headL = Math.max(3.6, size * 0.28);
  const lw = Math.max(1.8, size * 0.105);
  const drawOne = (x, up, rawCol) => {
    const col = day ? darken(rawCol, 0.22) : rawCol;
    const yStart = up ? cy + half : cy - half;
    const yTip = up ? cy - half : cy + half;
    const dir = up ? -1 : 1;
    ctx.save();
    const g = ctx.createRadialGradient(x, cy, 0, x, cy, half + 2);
    g.addColorStop(0, alpha(col, day ? 0.16 : 0.3));
    g.addColorStop(1, alpha(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, cy, half + 2, 0, TAU); ctx.fill();
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, yStart); ctx.lineTo(x, yTip - dir * headL * 0.6); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, yTip);
    ctx.lineTo(x - headW, yTip - dir * headL);
    ctx.lineTo(x + headW, yTip - dir * headL);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath(); ctx.arc(x, yStart, Math.max(1.6, size * 0.08), 0, TAU); ctx.fill();
    ctx.restore();
  };
  if (count >= 1) drawOne(count === 2 ? cx - spread : cx, true, c.s1);
  if (count >= 2) drawOne(cx + spread, false, c.s4);
}

/* ------------------------------------------------------------------ */
/* Beat 0: layered 3d probability lobes + magnetometer + chambers      */
/* ------------------------------------------------------------------ */

// ml order -2..+2 -> dxy, dyz, dz2, dxz, dx2-y2 (2D projections)
const D_ORBS = [
  { rot: Math.PI / 4, sx: 1, sy: 1, len: 52 },
  { rot: Math.PI / 4, sx: 0.44, sy: 1, len: 50 },
  { z2: true, len: 56 },
  { rot: Math.PI / 4, sx: 1, sy: 0.44, len: 50 },
  { rot: 0, sx: 1, sy: 1, len: 58 },
];

function lobePath(ctx, len, wid) {
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-wid, -len * 0.32, -wid * 0.95, -len, 0, -len);
  ctx.bezierCurveTo(wid * 0.95, -len, wid, -len * 0.32, 0, 0);
  ctx.closePath();
}

function fillLobe(ctx, c, len, wid, col, a, occupied) {
  lobePath(ctx, len, wid);
  if (occupied) {
    const g = ctx.createRadialGradient(0, -len * 0.62, 1, 0, -len * 0.62, len * 0.62);
    g.addColorStop(0, alpha(lighten(col, 0.25), a));
    g.addColorStop(0.65, alpha(col, a * 0.6));
    g.addColorStop(1, alpha(col, a * 0.18));
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = alpha(col, Math.min(0.9, a + 0.3));
    ctx.lineWidth = 1.2;
  } else {
    ctx.strokeStyle = alpha(c.labelMuted, 0.26);
    ctx.lineWidth = 1;
  }
  ctx.stroke();
}

function drawDCloud(ctx, c, cx, cy, dBoxes, s4Occ, isGround, t) {
  const pos = isGround ? c.good : c.s1;
  const neg = isGround ? c.s1 : c.s5;

  // 4s spherical shell halo (dims as its electrons are promoted into 3d)
  const s4f = clamp01(s4Occ / 2);
  const haloR = 80;
  const hg = ctx.createRadialGradient(cx, cy, haloR - 9, cx, cy, haloR + 7);
  hg.addColorStop(0, alpha(c.gold, 0));
  hg.addColorStop(0.5, alpha(c.gold, 0.05 + 0.24 * s4f + 0.03 * Math.sin(t * 2.2)));
  hg.addColorStop(1, alpha(c.gold, 0));
  ctx.fillStyle = hg;
  ctx.beginPath(); ctx.arc(cx, cy, haloR + 7, 0, TAU); ctx.fill();
  ctx.save();
  ctx.setLineDash(s4f > 0 ? [] : [3, 4]);
  ctx.strokeStyle = alpha(c.gold, 0.18 + 0.5 * s4f);
  ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.arc(cx, cy, haloR, 0, TAU); ctx.stroke();
  ctx.restore();
  // 4s electrons riding the shell
  for (let i = 0; i < Math.round(s4Occ); i++) {
    const a = t * 0.9 + i * Math.PI;
    drawBall(ctx, c, cx + Math.cos(a) * haloR, cy + Math.sin(a) * haloR, 3.6, c.gold, { sheen: true });
  }
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = s4f > 0 ? c.gold : c.labelMuted;
  ctx.textAlign = 'left';
  ctx.fillText(`4s (${Math.round(s4Occ)} e\u207b)`, cx + 42, cy - haloR + 4);

  // faint radial density backdrop
  const bg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 64);
  bg.addColorStop(0, alpha(pos, 0.16));
  bg.addColorStop(1, alpha(pos, 0));
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.arc(cx, cy, 64, 0, TAU); ctx.fill();

  const sway = Math.sin(t * 0.4) * 0.07;
  const order = [0, 1, 2, 3, 4].sort((a, b) => (dBoxes[a] > 0) - (dBoxes[b] > 0));
  for (const i of order) {
    const d = D_ORBS[i];
    const occ = dBoxes[i] || 0;
    const a = occ === 0 ? 0 : (occ === 1 ? 0.34 : 0.52) + 0.06 * Math.sin(t * 2.4 + i * 1.3);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(sway);
    if (d.z2) {
      // two axial lobes + equatorial torus
      ctx.beginPath(); ctx.ellipse(0, 0, 24, 8, 0, 0, TAU);
      ctx.strokeStyle = occ ? alpha(neg, a + 0.1) : alpha(c.labelMuted, 0.24);
      ctx.lineWidth = occ ? 5 : 1;
      ctx.stroke();
      fillLobe(ctx, c, d.len, 13, pos, a, occ > 0);
      ctx.rotate(Math.PI);
      fillLobe(ctx, c, d.len, 13, pos, a, occ > 0);
    } else {
      ctx.scale(d.sx, d.sy);
      for (let k = 0; k < 4; k++) {
        ctx.save();
        ctx.rotate(d.rot + k * Math.PI / 2);
        fillLobe(ctx, c, d.len, 17, k % 2 ? neg : pos, a, occ > 0);
        ctx.restore();
      }
    }
    ctx.restore();
  }
  drawBall(ctx, c, cx, cy, 6, c.warning, { sheen: true });
}

function drawMagnetometer(ctx, c, gx, gy, mu, muLabel, active, t) {
  const R = 62;
  const hx = gx - R - 15, hy = gy - R - 15, hw = 2 * R + 30, hh = R + 15 + 38;
  // brushed bezel housing
  rr(ctx, hx, hy + 3, hw, hh, 18);
  ctx.fillStyle = alpha(darken(c.bgDeep, 0.3), 0.6);
  ctx.fill();
  rr(ctx, hx, hy, hw, hh, 18);
  const bg = ctx.createLinearGradient(0, hy, 0, hy + hh);
  bg.addColorStop(0, lighten(c.raised, 0.14));
  bg.addColorStop(0.5, c.raised);
  bg.addColorStop(1, darken(c.raised, 0.18));
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.save();
  rr(ctx, hx, hy, hw, hh, 18);
  ctx.clip();
  for (let yy = hy + 2; yy < hy + hh; yy += 2) {
    ctx.fillStyle = alpha(c.label, (yy / 2) % 2 ? 0.025 : 0.05);
    ctx.fillRect(hx, yy, hw, 1);
  }
  ctx.restore();
  rr(ctx, hx, hy, hw, hh, 18);
  ctx.strokeStyle = active ? c.s5 : c.stroke;
  ctx.lineWidth = 2;
  ctx.stroke();

  // recessed dial face
  ctx.beginPath();
  ctx.arc(gx, gy, R, Math.PI, TAU);
  ctx.lineTo(gx + R, gy + 6);
  ctx.lineTo(gx - R, gy + 6);
  ctx.closePath();
  const fg = ctx.createRadialGradient(gx, gy, 6, gx, gy, R);
  fg.addColorStop(0, alpha(c.bgSurface, 0.98));
  fg.addColorStop(1, alpha(c.bgDeep, 0.98));
  ctx.fillStyle = fg;
  ctx.fill();
  ctx.strokeStyle = alpha(c.stroke, 0.9);
  ctx.lineWidth = 1.4;
  ctx.stroke();

  const a0 = Math.PI * 1.08, a1 = Math.PI * 1.92;
  const angOf = (v) => a0 + (clampN(v, 0, 7) / 7) * (a1 - a0);
  // coloured scale band
  ctx.lineWidth = 4;
  ctx.strokeStyle = alpha(c.s5, 0.35);
  ctx.beginPath(); ctx.arc(gx, gy, R - 6, a0, a1); ctx.stroke();
  for (let i = 0; i <= 14; i++) {
    const v = i / 2;
    const a = angOf(v);
    const major = i % 2 === 0;
    ctx.strokeStyle = major ? alpha(c.label, 0.85) : alpha(c.labelMuted, 0.55);
    ctx.lineWidth = major ? 1.6 : 1;
    const rIn = major ? R - 15 : R - 11;
    ctx.beginPath();
    ctx.moveTo(gx + Math.cos(a) * rIn, gy + Math.sin(a) * rIn);
    ctx.lineTo(gx + Math.cos(a) * (R - 3), gy + Math.sin(a) * (R - 3));
    ctx.stroke();
  }
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  for (const v of [0, 3, 6]) {
    const a = angOf(v);
    ctx.fillText(String(v), gx + Math.cos(a) * (R - 25), gy + Math.sin(a) * (R - 25) + 4);
  }

  // damped needle (upper half only, never reaches the readout)
  const na = angOf(mu + Math.sin(t * 7) * 0.025);
  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(na);
  ctx.fillStyle = alpha(darken(c.bgDeep, 0.3), 0.35);
  ctx.beginPath(); ctx.moveTo(R - 12, 2.5); ctx.lineTo(0, -1); ctx.lineTo(0, 6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = c.bad;
  ctx.beginPath(); ctx.moveTo(R - 12, 0); ctx.lineTo(0, -3.5); ctx.lineTo(0, 3.5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = c.labelMuted;
  ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(0, -3); ctx.lineTo(0, 3); ctx.closePath(); ctx.fill();
  ctx.restore();
  drawBall(ctx, c, gx, gy, 5.5, c.gold, { sheen: true });

  // LCD readout below the pivot
  rr(ctx, gx - 56, gy + 10, 112, 24, 7);
  ctx.fillStyle = c.bgSurface;
  ctx.fill();
  ctx.strokeStyle = c.s5;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.fillText(`\u03bc = ${muLabel} BM`, gx, gy + 27);
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText('Spin Magnetometer', gx, hy + hh + 16);
}

function drawOrbitalBench(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const hits = [];

  const leftW = 228;
  const lx = x + leftW / 2;
  const dSh = spec.subshells.find((s) => s.name === '3d');
  const sSh = spec.subshells.find((s) => s.name === '4s');
  const dBoxes = dSh ? dSh.boxes : [0, 0, 0, 0, 0];
  const s4 = sSh ? sSh.boxes.reduce((a, b) => a + b, 0) : 0;
  const activeCount = dBoxes.filter((v) => v > 0).length;

  const orbY = y + 104;
  drawDCloud(ctx, c, lx, orbY, dBoxes, o.s4Display ?? s4, spec.isGroundCrCu, t);
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = spec.isGroundCrCu ? c.good : c.label;
  ctx.textAlign = 'center';
  ctx.fillText(`3d: ${activeCount}/5${activeCount === 5 && spec.isGroundCrCu ? ' (half-filled)' : ' occupied'}`, lx, orbY + 100);

  drawMagnetometer(ctx, c, lx, y + h - 60, o.muDisplay ?? spec.muBM, spec.muBM, spec.unpaired > 0, t);

  // Right: calibrated orbital energy chambers
  const rx = x + leftW + 18, rw = w - leftW - 18;
  panel(ctx, c, rx, y + 6, rw, h - 12);

  // Exchange-energy meter: label above, recessed bar below (no text on the bar)
  const exPairs = (() => {
    let up = 0, dn = 0;
    for (const v of dBoxes) { if (v >= 1) up++; if (v === 2) dn++; }
    return (up * (up - 1)) / 2 + (dn * (dn - 1)) / 2;
  })();
  const barCol = spec.isGroundCrCu ? c.good : c.s5;
  const day = isDay(c);
  const bx0 = rx + 18, barW = rw - 36, by0 = y + 42;
  ctx.font = font(c, 700, 15, true);
  ctx.textAlign = 'left';
  ctx.fillStyle = c.label;
  ctx.fillText('3d Exchange Pairs', bx0, y + 30);
  if (spec.isGroundCrCu) {
    const lw0 = ctx.measureText('3d Exchange Pairs').width;
    ctx.font = font(c, 700, 15, true);
    ctx.fillStyle = day ? darken(c.good, 0.24) : c.good;
    ctx.fillText('\u00b7 peak', bx0 + lw0 + 8, y + 30);
  }
  const valTxt = `${Math.min(10, exPairs)} / 10`;
  pill(ctx, c, valTxt, bx0 + barW, y + 25, { align: 'right', variant: 'tint', tone: barCol, size: 15, display: true });

  rr(ctx, bx0, by0, barW, 14, 7);
  ctx.fillStyle = day ? mix(c.bgSurface, c.stroke, 0.14) : alpha(c.bgDeep, 0.95);
  ctx.fill();
  ctx.strokeStyle = alpha(c.stroke, 0.72);
  ctx.lineWidth = 1.2;
  ctx.stroke();
  const fillW = Math.max(10, (Math.min(10, exPairs) / 10) * (barW - 4));
  rr(ctx, bx0 + 2, by0 + 2, fillW, 10, 5);
  const fg = ctx.createLinearGradient(0, by0, 0, by0 + 14);
  fg.addColorStop(0, lighten(barCol, 0.25));
  fg.addColorStop(1, darken(barCol, 0.15));
  ctx.fillStyle = fg;
  ctx.fill();
  ctx.strokeStyle = alpha(c.bgDeep, 0.6);
  ctx.lineWidth = 1;
  for (let i = 1; i < 10; i++) {
    const tx = bx0 + 2 + (i / 10) * (barW - 4);
    ctx.beginPath(); ctx.moveTo(tx, by0 + 3); ctx.lineTo(tx, by0 + 11); ctx.stroke();
  }

  const boxS = 50, boxGap = 10;
  const baseY = y + h * 0.66;
  const rowGap = 108;

  if (spec.coreLabel) {
    rr(ctx, rx + 40, baseY + 52, rw - 58, 28, 10);
    ctx.fillStyle = alpha(c.bgDeep, 0.82);
    ctx.fill();
    ctx.strokeStyle = alpha(c.stroke, 0.6);
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.font = font(c, 700, 14);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'center';
    ctx.fillText('[Ar] Closed Core (18 e\u207b)', rx + 40 + (rw - 58) / 2, baseY + 71);
  }

  const topRowY = baseY - (spec.subshells.length - 1) * rowGap;
  drawEnergyAxis(ctx, c, rx + 24, baseY + 78, topRowY - 34);

  const mlLabels = ['-2', '-1', '0', '+1', '+2'];
  spec.subshells.forEach((sh, rIdx) => {
    const ry = baseY - rIdx * rowGap;
    const totalW = sh.boxes.length * (boxS + boxGap) - boxGap;
    const startX = rx + 52 + Math.max(0, (rw - 64 - totalW) / 2);

    ctx.font = font(c, 800, 16, true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'right';
    ctx.fillText(sh.name, startX - 12, ry + 5);

    let rowWarn = false;
    sh.boxes.forEach((cnt, bIdx) => {
      const bx = startX + bIdx * (boxS + boxGap);
      const by = ry - boxS / 2;
      const st = spec.hundViolation && cnt === 2 ? 'warn' : spec.isGroundCrCu && sh.name === '3d' ? 'good' : cnt > 0 ? 'filled' : 'empty';
      if (st === 'warn') {
        rowWarn = true;
        rr(ctx, bx - 4, by - 4, boxS + 8, boxS + 8, 12);
        ctx.strokeStyle = alpha(c.bad, 0.45 + 0.35 * Math.sin(t * 5));
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
      drawOrbitalBox(ctx, c, bx, by, boxS, boxS, st);
      drawSpinArrows(ctx, c, bx + boxS / 2, ry, cnt, 28);
      ctx.font = font(c, 700, 14);
      ctx.fillStyle = c.labelMuted;
      ctx.textAlign = 'center';
      ctx.fillText(sh.name === '3d' ? mlLabels[bIdx] : '0', bx + boxS / 2, by + boxS + 16);
      hits.push({ kind: 'box', subshell: sh.name, boxIdx: bIdx, x: bx, y: by, w: boxS, h: boxS });
    });
    if (rowWarn) {
      ctx.font = font(c, 700, 15, true);
      ctx.fillStyle = c.bad;
      ctx.textAlign = 'left';
      ctx.fillText('Hund: fill singly before pairing', startX, ry - boxS / 2 - 9);
    }
  });

  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.fillText('Tap any box to cycle empty \u2192 \u2191 \u2192 \u2191\u2193', rx + rw / 2, y + h - 15);
  return { hits };
}

/* ------------------------------------------------------------------ */
/* Beat 1: LCAO MO ladder + liquid-O2 magnet rig                       */
/* ------------------------------------------------------------------ */

const VALENCE = { Li: 1, Be: 2, B: 3, C: 4, N: 5, O: 6, F: 7, Ne: 8 };

function drawMoIcon(ctx, c, cx, cy, isPi, anti) {
  const pos = alpha(c.s1, 0.8), neg = alpha(c.s6, 0.8);
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = alpha(c.label, 0.5);
  if (!isPi) {
    if (!anti) {
      ctx.beginPath(); ctx.ellipse(cx, cy, 11, 5.5, 0, 0, TAU);
      ctx.fillStyle = pos; ctx.fill(); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.ellipse(cx - 6.5, cy, 5, 4.5, 0, 0, TAU);
      ctx.fillStyle = pos; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(cx + 6.5, cy, 5, 4.5, 0, 0, TAU);
      ctx.fillStyle = neg; ctx.fill(); ctx.stroke();
    }
  } else {
    for (const side of [-1, 1]) {
      const sx = cx + side * (anti ? 6 : 3.5);
      const topCol = anti && side > 0 ? neg : pos;
      const botCol = anti && side > 0 ? pos : neg;
      ctx.beginPath(); ctx.ellipse(sx, cy - 4, 3.4, 4.2, 0, 0, TAU);
      ctx.fillStyle = topCol; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(sx, cy + 4, 3.4, 4.2, 0, 0, TAU);
      ctx.fillStyle = botCol; ctx.fill(); ctx.stroke();
    }
  }
  if (anti) {
    ctx.setLineDash([2, 2]);
    ctx.strokeStyle = alpha(c.label, 0.75);
    ctx.beginPath(); ctx.moveTo(cx, cy - 9); ctx.lineTo(cx, cy + 9); ctx.stroke();
  }
  ctx.restore();
}

function drawAoGroup(ctx, c, cx, cy, n, eCount) {
  const bw = 16, bh = 18, gap = 2;
  const span = n * bw + (n - 1) * gap;
  const boxes = new Array(n).fill(0);
  for (let e = 0; e < eCount; e++) boxes[e % n] = Math.min(2, boxes[e % n] + 1);
  boxes.forEach((cnt, i) => {
    const bx = cx - span / 2 + i * (bw + gap);
    drawOrbitalBox(ctx, c, bx, cy - bh / 2, bw, bh, cnt > 0 ? 'filled' : 'empty');
    drawSpinArrows(ctx, c, bx + bw / 2, cy, cnt, 13, { spread: 3.6 });
  });
  return span / 2;
}

function drawPole(ctx, c, col, label, backX, tipX, cy, dir) {
  // dir = +1 for left pole (tip on the right), -1 for right pole
  const backH = 92, tipH = 42, backW = 30;
  const bOuter = backX, bInner = backX + dir * backW;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(bOuter, cy - backH / 2);
  ctx.lineTo(bInner, cy - backH / 2);
  ctx.lineTo(tipX, cy - tipH / 2);
  ctx.lineTo(tipX, cy + tipH / 2);
  ctx.lineTo(bInner, cy + backH / 2);
  ctx.lineTo(bOuter, cy + backH / 2);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, cy - backH / 2, 0, cy + backH / 2);
  g.addColorStop(0, lighten(col, 0.3));
  g.addColorStop(0.45, col);
  g.addColorStop(1, darken(col, 0.35));
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = darken(col, 0.4);
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // bevel highlight on the upper face
  ctx.strokeStyle = alpha(lighten(col, 0.6), 0.7);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(bOuter + dir * 2, cy - backH / 2 + 2);
  ctx.lineTo(bInner, cy - backH / 2 + 2);
  ctx.lineTo(tipX - dir * 2, cy - tipH / 2 + 2);
  ctx.stroke();
  // copper electromagnet windings on the back block
  for (let k = 0; k < 4; k++) {
    const wx = Math.min(bOuter, bInner) + 3 + k * 7;
    rr(ctx, wx, cy - backH / 2 - 4, 5, backH + 8, 2.5);
    const wg = ctx.createLinearGradient(wx, 0, wx + 5, 0);
    wg.addColorStop(0, darken(c.gold, 0.3));
    wg.addColorStop(0.5, lighten(c.gold, 0.3));
    wg.addColorStop(1, darken(c.gold, 0.35));
    ctx.fillStyle = wg;
    ctx.fill();
  }
  ctx.font = font(c, 800, 16, true);
  ctx.fillStyle = inkOn(c, col);
  ctx.textAlign = 'center';
  ctx.fillText(label, (bInner + tipX) / 2, cy + 6);
  ctx.restore();
}

function drawLcaoMagnetBench(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const moW = Math.round(w * 0.66);

  panel(ctx, c, x, y + 4, moW, h - 8);

  // s-p mixing flag
  const mixTxt = spec.mixing
    ? 's-p mixing (Z \u2264 7): \u03c02p < \u03c32p'
    : 'No s-p mixing (Z \u2265 8): \u03c32p < \u03c02p';
  ctx.font = font(c, 700, 15, true);
  const mw0 = ctx.measureText(mixTxt).width + 22;
  rr(ctx, x + moW / 2 - mw0 / 2, y + 12, mw0, 24, 12);
  ctx.fillStyle = alpha(c.gold, 0.16);
  ctx.fill();
  ctx.strokeStyle = alpha(c.gold, 0.85);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.fillText(mixTxt, x + moW / 2, y + 29);

  const n = spec.levels.length;
  const cx = x + moW / 2 - 8;
  const topY = y + 64, botY = y + h - 34;
  const stepY = (botY - topY) / Math.max(1, n - 1);
  const lyOf = (i) => botY - i * stepY;
  const ao2sY = n > 1 ? (lyOf(0) + lyOf(1)) / 2 : botY;
  const ao2pY = n > 3 ? (lyOf(2) + lyOf(n - 1)) / 2 : topY;
  const aoLX = x + 62, aoRX = x + moW - 50;

  drawEnergyAxis(ctx, c, x + 24, botY + 10, topY - 6);

  const atom = (String(spec.species).match(/^[A-Z][a-z]?/) || ['O'])[0];
  const val = VALENCE[atom] ?? 6;
  const ao = [
    { y: ao2sY, n: 1, e: Math.min(2, val), lbl: '2s' },
    { y: ao2pY, n: 3, e: Math.max(0, val - 2), lbl: '2p' },
  ];

  const bw = 38, bh = 28, gap = 8;
  const geo = spec.levels.map((lv, i) => {
    const ly = lyOf(i);
    const span = lv.deg * bw + (lv.deg - 1) * gap;
    const x0 = cx - span / 2;
    const pretty = lv.label.replace('sigma*', '\u03c3*').replace('sigma', '\u03c3').replace('pi*', '\u03c0*').replace('pi', '\u03c0');
    ctx.font = font(c, 700, 15, true);
    const lblW = ctx.measureText(pretty).width;
    return { lv, i, ly, span, x0, pretty, lblW };
  });

  // s-p flip highlight (sigma2p vs pi2p bonding pair)
  const iS = geo.findIndex((g) => g.lv.kind !== 'antibonding' && /sigma/.test(g.lv.label) && /2p/.test(g.lv.label));
  const iP = geo.findIndex((g) => g.lv.kind !== 'antibonding' && /pi/.test(g.lv.label) && !/\*/.test(g.lv.label));
  if (iS >= 0 && iP >= 0) {
    const yA = Math.min(geo[iS].ly, geo[iP].ly) - bh / 2 - 6;
    const yB = Math.max(geo[iS].ly, geo[iP].ly) + bh / 2 + 6;
    ctx.save();
    ctx.setLineDash([5, 4]);
    rr(ctx, cx - 76, yA, 152, yB - yA, 10);
    ctx.fillStyle = alpha(c.gold, 0.06);
    ctx.fill();
    ctx.strokeStyle = alpha(c.gold, 0.75);
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.restore();
  }

  // Pass 1: dashed correlation lines (drawn first, never over text)
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = alpha(c.stroke, 0.55);
  ctx.lineWidth = 1.3;
  for (const g of geo) {
    const a = g.i < 2 ? ao[0] : ao[1];
    const half = a.n === 1 ? 9 : 26;
    ctx.beginPath();
    ctx.moveTo(aoLX + half + 3, a.y); ctx.lineTo(g.x0 - 33, g.ly);
    ctx.moveTo(aoRX - half - 3, a.y); ctx.lineTo(g.x0 + g.span + 10 + g.lblW, g.ly);
    ctx.stroke();
  }
  ctx.restore();

  // AO columns
  for (const ax of [aoLX, aoRX]) {
    for (const a of ao) {
      drawAoGroup(ctx, c, ax, a.y, a.n, a.e);
      ctx.font = font(c, 700, 15, true);
      ctx.fillStyle = c.labelMuted;
      ctx.textAlign = 'center';
      ctx.fillText(a.lbl, ax, a.y + 24);
    }
    ctx.font = font(c, 800, 14, true);
    ctx.fillStyle = c.label;
    ctx.fillText(`${atom} atom`, ax, ao2sY + 42);
  }
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.fillText(`${spec.species} MOs`, cx, botY + 29);

  // Pass 2: MO boxes + phase icons + knocked-out labels
  for (const g of geo) {
    const { lv, ly, span, x0 } = g;
    lv.boxes.forEach((cnt, j) => {
      const bx = x0 + j * (bw + gap);
      const st = lv.kind === 'antibonding' && cnt > 0 ? 'warn' : cnt > 0 ? 'filled' : 'empty';
      drawOrbitalBox(ctx, c, bx, ly - bh / 2, bw, bh, st);
      drawSpinArrows(ctx, c, bx + bw / 2, ly, cnt, 18);
    });
    drawMoIcon(ctx, c, x0 - 18, ly, /pi/.test(lv.label), lv.kind === 'antibonding');
    knockText(ctx, c, g.pretty, x0 + span + 7, ly + 5, 'left', lv.kind === 'antibonding' ? c.s6 : c.label, font(c, 700, 15, true));
  }

  // Right: physical liquid-oxygen magnet rig
  const mx = x + moW + 14, mw = w - moW - 14;
  const isPara = spec.unpaired > 0;
  panel(ctx, c, mx, y + 4, mw, h - 8, isPara ? c.warning : c.stroke);
  const mCx = mx + mw / 2;

  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.fillText('Magnet Pole Test', mCx, y + 28);

  // Dewar flask + pouring nozzle
  const dwY = y + 40;
  rr(ctx, mCx - 34, dwY, 68, 34, 9);
  const dg = ctx.createLinearGradient(mCx - 34, 0, mCx + 34, 0);
  dg.addColorStop(0, darken(c.raised, 0.2));
  dg.addColorStop(0.35, lighten(c.raised, 0.35));
  dg.addColorStop(1, darken(c.raised, 0.25));
  ctx.fillStyle = dg;
  ctx.fill();
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = alpha(c.label, 0.12);
  ctx.fillRect(mCx - 28, dwY + 10, 56, 2);
  ctx.fillRect(mCx - 28, dwY + 22, 56, 2);
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.label;
  ctx.fillText(`liq. ${spec.species}`, mCx, dwY + 22);
  ctx.beginPath();
  ctx.moveTo(mCx - 8, dwY + 34); ctx.lineTo(mCx + 8, dwY + 34);
  ctx.lineTo(mCx + 3, dwY + 46); ctx.lineTo(mCx - 3, dwY + 46);
  ctx.closePath();
  ctx.fillStyle = darken(c.raised, 0.1);
  ctx.fill();
  ctx.stroke();
  const spoutY = dwY + 46;

  // Electromagnet poles
  const poleY = y + 172;
  const gapHalf = 22;
  drawPole(ctx, c, c.s6, 'N', mx + 8, mCx - gapHalf, poleY, 1);
  drawPole(ctx, c, c.s1, 'S', mx + mw - 8, mCx + gapHalf, poleY, -1);

  // Curved flux lines (animated)
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.lineDashOffset = -t * 18;
  ctx.strokeStyle = alpha(c.accent, 0.55);
  ctx.lineWidth = 1.3;
  for (const k of [-2, -1, 0, 1, 2]) {
    ctx.beginPath();
    ctx.moveTo(mCx - gapHalf, poleY + k * 8);
    ctx.quadraticCurveTo(mCx, poleY + k * 22, mCx + gapHalf, poleY + k * 8);
    ctx.stroke();
  }
  ctx.restore();

  // Catch beaker
  const bkW = 58, bkH = 50, bkY = y + h - 116, bkX = mCx - bkW / 2;
  const liqLvl = isPara ? 0.22 : 0.5 + 0.04 * Math.sin(t * 2);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(bkX, bkY); ctx.lineTo(bkX + 3, bkY + bkH - 5);
  ctx.quadraticCurveTo(bkX + 4, bkY + bkH, bkX + 9, bkY + bkH);
  ctx.lineTo(bkX + bkW - 9, bkY + bkH);
  ctx.quadraticCurveTo(bkX + bkW - 4, bkY + bkH, bkX + bkW - 3, bkY + bkH - 5);
  ctx.lineTo(bkX + bkW, bkY);
  const ly0 = bkY + bkH * (1 - liqLvl);
  ctx.fillStyle = alpha(c.label, 0.05);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = alpha(c.s1, 0.45);
  ctx.fillRect(bkX, ly0, bkW, bkH);
  ctx.restore();
  ctx.strokeStyle = alpha(c.label, 0.7);
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = alpha(c.label, 0.16);
  ctx.fillRect(bkX + 7, bkY + 6, 3, bkH - 14);
  ctx.restore();

  if (isPara) {
    // stream feeds a quivering liquid bridge held between the poles
    for (let i = 0; i < 4; i++) {
      const ph = (t * 0.9 + i / 4) % 1;
      drawBall(ctx, c, mCx, lerp(spoutY + 4, poleY - 14, ph), 3.6, c.s1, { sheen: true });
    }
    const q = Math.sin(t * 6) * 1.5;
    const hg = ctx.createRadialGradient(mCx, poleY, 4, mCx, poleY, 34);
    hg.addColorStop(0, alpha(c.warning, 0.32));
    hg.addColorStop(1, alpha(c.warning, 0));
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(mCx, poleY, 34, 0, TAU); ctx.fill();
    ctx.beginPath();
    ctx.ellipse(mCx, poleY + q * 0.5, gapHalf + 1, 13 + q, 0, 0, TAU);
    const lg = ctx.createLinearGradient(0, poleY - 14, 0, poleY + 14);
    lg.addColorStop(0, alpha(lighten(c.s1, 0.4), 0.85));
    lg.addColorStop(1, alpha(darken(c.s1, 0.2), 0.8));
    ctx.fillStyle = lg;
    ctx.fill();
    ctx.strokeStyle = alpha(lighten(c.s1, 0.5), 0.9);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = alpha(lighten(c.s1, 0.7), 0.5 + 0.3 * Math.sin(t * 4));
    ctx.beginPath(); ctx.ellipse(mCx - 6, poleY - 6, 7, 2.5, -0.2, 0, TAU); ctx.fill();
    for (let i = 0; i < 4; i++) {
      const a = t * 3 + i * 1.6;
      drawBall(ctx, c, mCx + Math.cos(a) * 12, poleY + Math.sin(a * 1.3) * 7, 3.2, c.s1, { sheen: true });
    }
  } else {
    // falls straight through the gap into the beaker
    ctx.strokeStyle = alpha(c.s1, 0.55);
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(mCx, spoutY); ctx.lineTo(mCx, ly0); ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const ph = (t * 1.1 + i / 6) % 1;
      drawBall(ctx, c, mCx, lerp(spoutY + 4, ly0 - 4, ph), 3.6, c.s1, { sheen: true });
    }
    ctx.strokeStyle = alpha(c.s1, 0.6);
    ctx.lineWidth = 1.2;
    const rp = (t * 1.5) % 1;
    ctx.beginPath(); ctx.ellipse(mCx, ly0, 6 + rp * 16, 2 + rp * 2, 0, 0, TAU); ctx.stroke();
  }

  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = isPara ? c.warning : c.good;
  ctx.textAlign = 'center';
  ctx.fillText(isPara ? 'HELD IN POLES!' : 'FALLS THROUGH', mCx, y + h - 38);
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(isPara ? `${spec.unpaired} unpaired e\u207b` : 'All e\u207b paired', mCx, y + h - 18);

  return { hits: [] };
}

/* ------------------------------------------------------------------ */
/* Beat 2: CFT splitting + Delta vs P gauge + spectroscopy cuvette      */
/* ------------------------------------------------------------------ */

const LIGANDS = [
  { txt: 'I\u207b/H\u2082O', r: 0.7 },
  { txt: 'NH\u2083', r: 1.2 },
  { txt: 'CN\u207b', r: 1.5 },
];

function drawCftCuvetteBench(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const leftW = Math.round(w * 0.67);
  const hits = [];
  const isOh = spec.geometry === 'octahedral';
  const dSym = isOh ? '\u0394o' : '\u0394t';
  const accentCol = spec.isLowSpin ? c.good : c.warning;

  panel(ctx, c, x, y + 4, leftW, h - 8);

  const geomK = isOh ? 1 : 0.45;
  const S0 = 80, S1 = 150;
  const splitAt = (r) => (S0 + ((clampN(r, 0.5, 1.6) - 0.5) / 1.1) * S1) * geomK;
  const splitPx = splitAt(spec.fieldRatio);
  const uF = Math.abs(spec.upper.energyFrac) || 0.6;
  const lF = Math.abs(spec.lower.energyFrac) || 0.4;
  const cy = y + h * 0.6;
  const upY = cy - splitPx * uF;
  const loY = cy + splitPx * lF;
  const gX = x + leftW - 72;
  const setX = x + leftW * 0.47;

  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'left';
  ctx.fillText(`Free ion \u2192 ${isOh ? 'Octahedral' : 'Tetrahedral'} field`, x + 16, y + 28);

  // Free-ion d6: 5 degenerate mini chambers
  const freeX = x + 14, fbw = 20, fbh = 24, fgap = 2;
  const freeBoxes = [2, 1, 1, 1, 1];
  freeBoxes.forEach((cnt, i) => {
    const bx = freeX + i * (fbw + fgap);
    drawOrbitalBox(ctx, c, bx, cy - fbh / 2, fbw, fbh, 'filled');
    drawSpinArrows(ctx, c, bx + fbw / 2, cy, cnt, 16, { spread: 4.5 });
  });
  const freeR = freeX + 5 * fbw + 4 * fgap;
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.fillText('Free d\u2076', (freeX + freeR) / 2 + 4, cy + 32);

  // Barycentre
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = alpha(c.stroke, 0.55);
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(freeR + 6, cy); ctx.lineTo(gX - 14, cy); ctx.stroke();
  ctx.restore();

  const drawSet = (grp, gy) => {
    const bw = 40, bh = 34, gap = 7;
    const span = grp.nBoxes * bw + (grp.nBoxes - 1) * gap;
    const x0 = setX - span / 2;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = alpha(c.stroke, 0.6);
    ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(freeR + 6, cy); ctx.lineTo(x0 - 8, gy); ctx.stroke();
    ctx.strokeStyle = alpha(accentCol, 0.35);
    ctx.beginPath(); ctx.moveTo(x0 + span + 4, gy); ctx.lineTo(gX - 8, gy); ctx.stroke();
    ctx.restore();
    grp.boxes.forEach((cnt, i) => {
      const bx = x0 + i * (bw + gap);
      const st = spec.isLowSpin && grp === spec.lower ? 'good' : cnt > 0 ? 'filled' : 'empty';
      drawOrbitalBox(ctx, c, bx, gy - bh / 2, bw, bh, st);
      drawSpinArrows(ctx, c, bx + bw / 2, gy, cnt, 22);
    });
    const sign = grp.energyFrac > 0 ? `+${grp.energyFrac}` : String(grp.energyFrac);
    knockText(ctx, c, prettyOrb(grp.label), x0 + span + 10, gy - 1, 'left', c.label, font(c, 800, 14, true));
    knockText(ctx, c, `${sign} ${dSym}`, x0 + span + 10, gy + 16, 'left', c.labelMuted, font(c, 700, 14));
  };
  drawSet(spec.upper, upY);
  drawSet(spec.lower, loY);

  // Delta gauge with P threshold and spectrochemical ticks
  const trackTop = loY - splitAt(1.6);
  rr(ctx, gX - 5, trackTop, 10, loY - trackTop, 5);
  ctx.fillStyle = alpha(c.bgDeep, 0.95);
  ctx.fill();
  ctx.strokeStyle = alpha(c.stroke, 0.8);
  ctx.lineWidth = 1.2;
  ctx.stroke();
  rr(ctx, gX - 3, upY, 6, loY - upY, 3);
  const gg = ctx.createLinearGradient(0, upY, 0, loY);
  gg.addColorStop(0, lighten(accentCol, 0.2));
  gg.addColorStop(1, darken(accentCol, 0.2));
  ctx.fillStyle = gg;
  ctx.fill();

  const pY = loY - splitAt(1.0);
  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = c.bad;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(gX - 20, pY); ctx.lineTo(gX + 9, pY); ctx.stroke();
  ctx.restore();
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.bad;
  ctx.textAlign = 'right';
  ctx.fillText('P', gX - 23, pY + 5);

  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.fillText('strong \u2191', gX + 20, trackTop - 8);
  ctx.fillText('P = pairing', gX, loY + 32);

  for (const lig of LIGANDS) {
    const ty = loY - splitAt(lig.r);
    const on = Math.abs(spec.fieldRatio - lig.r) < 0.06;
    ctx.strokeStyle = on ? accentCol : alpha(c.label, 0.6);
    ctx.lineWidth = on ? 2.2 : 1.4;
    ctx.beginPath(); ctx.moveTo(gX + 5, ty); ctx.lineTo(gX + 10, ty); ctx.stroke();
    ctx.font = font(c, on ? 800 : 700, 14);
    const tw = ctx.measureText(lig.txt).width;
    rr(ctx, gX + 11, ty - 10, tw + 10, 20, 9);
    ctx.fillStyle = on ? accentCol : c.bgSurface;
    ctx.fill();
    ctx.strokeStyle = on ? accentCol : c.stroke;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = on ? inkOn(c, accentCol) : c.label;
    ctx.textAlign = 'left';
    ctx.fillText(lig.txt, gX + 16, ty + 5);
    hits.push({ kind: 'ligand', ratio: lig.r, x: gX + 6, y: ty - 12, w: tw + 18, h: 24 });
  }

  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = accentCol;
  ctx.textAlign = 'right';
  ctx.fillText(dSym, gX - 12, (upY + loY) / 2 + 5);

  const pulse = 1 + 0.12 * Math.sin(t * 4);
  ctx.strokeStyle = alpha(accentCol, 0.45);
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(gX, upY, 12 * pulse, 0, TAU); ctx.stroke();
  drawBall(ctx, c, gX, upY, 8, accentCol, { sheen: true });

  // Right: spectroscopy cuvette with absorbed / transmitted beams
  const cxR = x + leftW + 14, cw = w - leftW - 14;
  panel(ctx, c, cxR, y + 4, cw, h - 8, spec.isLowSpin ? c.good : c.stroke);
  const cuvCx = cxR + cw / 2;
  const cuvW = 64, cuvH = 150, cuvY = y + 70;
  const solCol = spec.geometry === 'tetrahedral' ? c.s1 : spec.fieldRatio > 1.2 ? c.s2 : spec.fieldRatio > 0.95 ? c.s3 : c.s5;
  const absCol = spec.geometry === 'tetrahedral' ? c.s8 : spec.fieldRatio > 1.2 ? c.s5 : spec.fieldRatio > 0.95 ? c.s6 : c.s2;

  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.fillText('Complex Solution', cuvCx, y + 28);

  const wy = cuvY + cuvH * 0.58;
  const wallL = cuvCx - cuvW / 2, wallR = cuvCx + cuvW / 2;

  // incident absorbed-wavelength photon
  ctx.save();
  ctx.strokeStyle = absCol;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  const inX0 = cxR + 10, inX1 = wallL - 9;
  for (let i = 0; i <= 28; i++) {
    const px = lerp(inX0, inX1, i / 28);
    const py = wy + Math.sin(i * 0.85 - t * 8) * 5;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.fillStyle = absCol;
  ctx.beginPath(); ctx.moveTo(wallL - 2, wy); ctx.lineTo(wallL - 10, wy - 5); ctx.lineTo(wallL - 10, wy + 5); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.fillText('\u03bb abs', (inX0 + inX1) / 2, wy - 14);

  // glass base slab
  rr(ctx, wallL - 7, cuvY + cuvH - 2, cuvW + 14, 10, 3);
  ctx.fillStyle = alpha(c.label, 0.16);
  ctx.fill();
  ctx.strokeStyle = alpha(c.label, 0.45);
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // liquid column + meniscus
  const liqTop = cuvY + 26, liqBot = cuvY + cuvH - 5;
  rr(ctx, wallL + 4, liqTop, cuvW - 8, liqBot - liqTop, 4);
  const lg = ctx.createLinearGradient(wallL, 0, wallR, 0);
  lg.addColorStop(0, alpha(lighten(solCol, 0.2), 0.78));
  lg.addColorStop(0.5, alpha(solCol, 0.82));
  lg.addColorStop(1, alpha(darken(solCol, 0.25), 0.86));
  ctx.fillStyle = lg;
  ctx.fill();
  // absorbed beam fades inside the liquid
  const ab = ctx.createLinearGradient(wallL, 0, wallR, 0);
  ab.addColorStop(0, alpha(absCol, 0.75));
  ab.addColorStop(1, alpha(absCol, 0));
  ctx.fillStyle = ab;
  ctx.fillRect(wallL + 4, wy - 3, cuvW - 8, 6);
  ctx.beginPath();
  ctx.ellipse(cuvCx, liqTop, cuvW / 2 - 4, 4, 0, 0, TAU);
  ctx.fillStyle = alpha(lighten(solCol, 0.45), 0.85);
  ctx.fill();
  ctx.strokeStyle = alpha(darken(solCol, 0.2), 0.6);
  ctx.lineWidth = 1;
  ctx.stroke();

  // glass walls, sheen and lip
  rr(ctx, wallL, cuvY, cuvW, cuvH, 6);
  ctx.fillStyle = alpha(c.label, 0.04);
  ctx.fill();
  ctx.strokeStyle = alpha(c.label, 0.75);
  ctx.lineWidth = 2;
  ctx.stroke();
  rr(ctx, wallL + 3.5, cuvY + 3, cuvW - 7, cuvH - 6, 4);
  ctx.strokeStyle = alpha(c.label, 0.22);
  ctx.lineWidth = 1;
  ctx.stroke();
  const sh = ctx.createLinearGradient(wallL + 6, 0, wallL + 14, 0);
  sh.addColorStop(0, alpha(lighten(c.label, 0.3), 0.32));
  sh.addColorStop(1, alpha(lighten(c.label, 0.3), 0));
  ctx.fillStyle = sh;
  ctx.fillRect(wallL + 6, cuvY + 8, 8, cuvH - 18);
  ctx.fillStyle = alpha(lighten(c.label, 0.3), 0.2);
  ctx.fillRect(wallR - 9, cuvY + 12, 2, cuvH - 26);
  rr(ctx, wallL - 3, cuvY - 3, cuvW + 6, 6, 3);
  ctx.strokeStyle = alpha(c.label, 0.6);
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // transmitted complementary beam
  const outX0 = wallR + 3, outX1 = cxR + cw - 12;
  const tb = ctx.createLinearGradient(outX0, 0, outX1, 0);
  tb.addColorStop(0, alpha(solCol, 0.9));
  tb.addColorStop(1, alpha(solCol, 0.35));
  rr(ctx, outX0, wy - 4, outX1 - outX0 - 8, 8, 4);
  ctx.fillStyle = tb;
  ctx.fill();
  ctx.fillStyle = alpha(solCol, 0.85);
  ctx.beginPath(); ctx.moveTo(outX1, wy); ctx.lineTo(outX1 - 10, wy - 7); ctx.lineTo(outX1 - 10, wy + 7); ctx.closePath(); ctx.fill();
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.fillText('seen', (outX0 + outX1) / 2, wy - 14);

  const ty0 = cuvY + cuvH + 36;
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.label;
  ctx.fillText(spec.isLowSpin ? `Strong Field (${dSym})` : `Weak Field (${dSym})`, cuvCx, ty0);
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(`h\u03bd=${dSym} \u00b7 ${spec.spinState.split(' ')[0]}`, cuvCx, ty0 + 20);

  const swY = ty0 + 46;
  for (const [lbl, col, sx] of [['absorbs', absCol, cuvCx - 46], ['appears', solCol, cuvCx + 46]]) {
    ctx.font = font(c, 700, 14);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'center';
    ctx.fillText(lbl, sx, swY);
    rr(ctx, sx - 16, swY + 6, 32, 14, 5);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = alpha(c.label, 0.5);
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  const ratioAt = (py) => {
    const split = (cy - py) / uF / geomK;
    return 0.5 + ((split - S0) / S1) * 1.1;
  };
  hits.unshift({ kind: 'cft', x: gX, y: upY, r: 24, cy, ratioAt });
  return { hits };
}

/* ------------------------------------------------------------------ */
/* Beat 3: molecular collision hill                                    */
/* ------------------------------------------------------------------ */

function drawCluster(ctx, c, mx, my, ang, phase, k) {
  // phase: 'react' (k = approach 0..1), 'ts', 'prod' (k = separation 0..1)
  const r = 4.6;
  const A = c.s1, B = c.warning, C = c.s6;
  ctx.save();
  ctx.translate(mx, my);
  ctx.rotate(ang);
  const bond = (x0, x1, dotted) => {
    ctx.save();
    if (dotted) ctx.setLineDash([2, 2]);
    ctx.strokeStyle = alpha(c.label, dotted ? 0.85 : 0.7);
    ctx.lineWidth = dotted ? 1.4 : 2.4;
    ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x1, 0); ctx.stroke();
    ctx.restore();
  };
  if (phase === 'react') {
    const cX = 8 + 11 * (1 - k);
    bond(-14, -4, false);
    drawBall(ctx, c, -14, 0, r, A, { sheen: true });
    drawBall(ctx, c, -4, 0, r, B, { sheen: true });
    drawBall(ctx, c, cX, 0, r, C, { sheen: true });
  } else if (phase === 'ts') {
    bond(-11, 11, true);
    drawBall(ctx, c, -11, 0, r, A, { sheen: true });
    drawBall(ctx, c, 0, 0, r, B, { sheen: true });
    drawBall(ctx, c, 11, 0, r, C, { sheen: true });
  } else {
    const ax = -10 - 12 * k;
    bond(0, 10, false);
    drawBall(ctx, c, ax, 0, r, A, { sheen: true });
    drawBall(ctx, c, 0, 0, r, c.good, { sheen: true });
    drawBall(ctx, c, 10, 0, r, c.good, { sheen: true });
  }
  ctx.restore();
}

function drawCollisionHillBench(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const x0 = x + 56, x1 = x + w - 26;
  const y0 = y + h - 42, y1 = y + 26;
  const maxE = 150;
  const py = (e) => y0 - (Math.max(0, Math.min(maxE, e)) / maxE) * (y0 - y1);

  const rY = py(spec.eReact), pY = py(spec.eProd);
  const pkU = py(spec.peakUncat), pkC = py(spec.peakCat);
  const midX = (x0 + x1) * 0.5;

  const hillYAt = (u, peakY) => {
    if (u < 0.14) return rY;
    if (u > 0.86) return pY;
    if (u <= 0.5) {
      const s = (u - 0.14) / 0.36;
      const e = 0.5 - 0.5 * Math.cos(Math.PI * s);
      return lerp(rY, peakY, e);
    }
    const s = (u - 0.5) / 0.36;
    const e = 0.5 - 0.5 * Math.cos(Math.PI * s);
    return lerp(peakY, pY, e);
  };

  const showValues = spec.showValues !== false && o.showValues !== false;
  const showParticles = spec.showParticles !== false && o.showParticles !== false;
  const showBothPaths = Boolean(spec.showBothPaths || o.showBothPaths);
  const showDragHandle = spec.showDragHandle !== false && o.showDragHandle !== false;
  const highlightDeltaH = Boolean(spec.highlightDeltaH || o.highlightDeltaH);

  panel(ctx, c, x, y + 4, w, h - 8);

  // Gridlines + y ticks (numeric ticks omitted when showValues === false)
  ctx.font = font(c, 700, 14);
  ctx.textAlign = 'right';
  for (const e of [0, 50, 100, 150]) {
    const gy = py(e);
    if (e > 0) {
      ctx.save();
      ctx.setLineDash([2, 5]);
      ctx.strokeStyle = alpha(c.stroke, 0.35);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x0, gy); ctx.lineTo(x1, gy); ctx.stroke();
      ctx.restore();
    }
    if (showValues) {
      ctx.strokeStyle = c.stroke;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x0 - 5, gy); ctx.lineTo(x0, gy); ctx.stroke();
      ctx.fillStyle = c.labelMuted;
      ctx.fillText(String(e), x0 - 8, gy + 3.5);
    }
  }
  ctx.save();
  ctx.translate(x + (showValues ? 16 : 26), (y0 + y1) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.fillText(showValues ? 'Potential Energy (kJ/mol)' : 'Potential Energy', 0, 0);
  ctx.restore();

  // Axes
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x0, y1); ctx.lineTo(x0, y0); ctx.lineTo(x1, y0); ctx.stroke();

  const trace = (peakY) => {
    ctx.beginPath();
    for (let i = 0; i <= 60; i++) {
      const u = i / 60;
      const px = lerp(x0 + 8, x1 - 8, u);
      const hy = hillYAt(u, peakY);
      if (i === 0) ctx.moveTo(px, hy); else ctx.lineTo(px, hy);
    }
  };
  const activePk = spec.catalyzed ? pkC : pkU;
  trace(activePk);
  ctx.lineTo(x1 - 8, y0); ctx.lineTo(x0 + 8, y0); ctx.closePath();
  ctx.fillStyle = alpha(spec.catalyzed ? c.good : c.s1, 0.1);
  ctx.fill();

  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = alpha(c.stroke, 0.65);
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(x0 + 60, rY); ctx.lineTo(x1 - 24, rY); ctx.stroke();
  ctx.restore();

  if (spec.catalyzed || showBothPaths) {
    if (spec.catalyzed) {
      ctx.save();
      ctx.setLineDash([6, 5]);
      trace(pkU);
      ctx.strokeStyle = alpha(c.s1, showBothPaths ? 0.55 : 0.4);
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
      trace(pkC);
      ctx.strokeStyle = alpha(c.good, 0.25);
      ctx.lineWidth = 10;
      ctx.stroke();
      trace(pkC);
      ctx.strokeStyle = c.good;
      ctx.lineWidth = 3.4;
      ctx.stroke();
      drawBall(ctx, c, midX, pkU, 4.5, c.s1, { sheen: false });
    } else {
      trace(pkU);
      ctx.strokeStyle = alpha(c.s1, 0.22);
      ctx.lineWidth = 9;
      ctx.stroke();
      trace(pkU);
      ctx.strokeStyle = c.s1;
      ctx.lineWidth = 3.6;
      ctx.stroke();
      ctx.save();
      ctx.setLineDash([6, 5]);
      trace(pkC);
      ctx.strokeStyle = alpha(c.good, 0.72);
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.restore();
    }
    // legend
    const lgX = x1 - 170, lgY = y1 + 8;
    ctx.font = font(c, 700, 14);
    ctx.textAlign = 'left';
    ctx.save();
    if (spec.catalyzed) ctx.setLineDash([5, 4]);
    ctx.strokeStyle = spec.catalyzed ? alpha(c.s1, 0.6) : c.s1;
    ctx.lineWidth = spec.catalyzed ? 2.4 : 3.2;
    ctx.beginPath(); ctx.moveTo(lgX, lgY); ctx.lineTo(lgX + 22, lgY); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = spec.catalyzed ? c.labelMuted : c.label;
    ctx.fillText('uncatalyzed', lgX + 28, lgY + 4);
    ctx.save();
    if (!spec.catalyzed) ctx.setLineDash([5, 4]);
    ctx.strokeStyle = c.good;
    ctx.lineWidth = spec.catalyzed ? 3.4 : 2.6;
    ctx.beginPath(); ctx.moveTo(lgX, lgY + 18); ctx.lineTo(lgX + 22, lgY + 18); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = spec.catalyzed ? c.label : c.labelMuted;
    ctx.fillText('catalyzed path', lgX + 28, lgY + 22);
  } else {
    trace(pkU);
    ctx.strokeStyle = c.s1;
    ctx.lineWidth = 3.6;
    ctx.stroke();
  }

  // Plateau labels tucked beneath the plateau lines
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.fillText(spec.reactantLabel || (showValues ? 'Reactants (A-B + C)' : 'Reactants'), x0 + 74, Math.min(rY + 20, y0 - 6));
  ctx.fillText(spec.productLabel || (showValues ? 'Products (A + B-C)' : 'Products'), x1 - 110, Math.min(pY + 20, y0 - 6));

  // Ea & Delta H brackets
  const eaCol = spec.catalyzed ? c.good : c.warning;
  ctx.strokeStyle = eaCol;
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(midX, rY); ctx.lineTo(midX, activePk + 12); ctx.stroke();

  const dhX = x1 - 36;
  if (highlightDeltaH) {
    ctx.strokeStyle = alpha(c.s4, 0.35);
    ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(dhX, rY); ctx.lineTo(dhX, pY); ctx.stroke();
  }
  ctx.strokeStyle = c.s4;
  ctx.lineWidth = highlightDeltaH ? 3.2 : 2.4;
  ctx.beginPath(); ctx.moveTo(dhX, rY); ctx.lineTo(dhX, pY); ctx.stroke();
  knockText(
    ctx, c,
    showValues ? `\u0394H = ${spec.deltaH} kJ (fixed)` : '\u0394H (unchanged)',
    dhX - 6, rY - 8, 'right', c.s4, font(c, 700, 15, true),
  );

  // Reacting triatomic clusters (omitted when showParticles === false)
  if (showParticles) {
    const molKEs = [50, 62, 74, 90, 56];
    const span = x1 - x0 - 16;
    molKEs.forEach((ke, i) => {
      const ph = (t * 0.42 + i / molKEs.length) % 1;
      const succeeds = ke >= spec.activeEa;
      let u, phase, k;
      if (succeeds) {
        u = ph;
        if (u < 0.45) { phase = 'react'; k = clamp01((u - 0.12) / 0.33); }
        else if (u <= 0.55) { phase = 'ts'; k = 0; }
        else { phase = 'prod'; k = clamp01((u - 0.55) / 0.3); }
      } else {
        const maxU = 0.14 + 0.34 * clamp01(ke / Math.max(10, spec.activeEa));
        u = ph < 0.5 ? lerp(0.05, maxU, ph * 2) : lerp(maxU, 0.05, (ph - 0.5) * 2);
        phase = 'react';
        k = ph < 0.5 ? ph * 2 : clamp01(1 - (ph - 0.5) * 3);
      }
      const mx = lerp(x0 + 8, x1 - 8, u);
      const dy = hillYAt(Math.min(1, u + 0.01), activePk) - hillYAt(Math.max(0, u - 0.01), activePk);
      const ang = Math.atan2(dy, span * 0.02);
      const my = hillYAt(u, activePk) - 9;
      drawCluster(ctx, c, mx, my, ang, phase, k);
      if (phase === 'ts') {
        ctx.font = font(c, 700, 15, true);
        ctx.fillStyle = c.label;
        ctx.textAlign = 'center';
        ctx.fillText('[A\u00b7\u00b7B\u00b7\u00b7C]\u2021', mx, my - 12);
      }
    });
  }

  const eaLbl = showValues
    ? `Ea = ${spec.activeEa} kJ/mol`
    : (spec.catalyzed ? 'Ea (catalyzed, lower)' : 'Ea (uncatalyzed)');
  const eaY = Math.min(rY - 18, (rY + activePk) / 2 + 4);
  ctx.font = font(c, 700, 15, true);
  const ew = ctx.measureText(eaLbl).width + 18;
  rr(ctx, midX - ew / 2, eaY - 14, ew, 24, 10);
  ctx.fillStyle = c.bgSurface;
  ctx.fill();
  ctx.strokeStyle = eaCol;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.fillText(eaLbl, midX, eaY + 3);

  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(
    showDragHandle
      ? 'Reaction Coordinate  \u00b7  Drag [TS]\u2021 peak down to lower barrier'
      : 'Reaction Coordinate',
    (x0 + x1) / 2, y0 + 25,
  );

  if (showDragHandle) {
    const pulse = 1 + 0.15 * Math.sin(t * 4);
    ctx.strokeStyle = alpha(eaCol, 0.45);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(midX, activePk, 16 * pulse, 0, TAU); ctx.stroke();
    drawBall(ctx, c, midX, activePk, 11, eaCol, { sheen: true });
    ctx.font = font(c, 700, 15, true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'left';
    ctx.fillText('[TS]\u2021', midX + 20, activePk - 6);
    return { hits: [{ kind: 'peak', x: midX, y: activePk, r: 28, y0, y1, maxE, eReact: spec.eReact }] };
  }
  drawBall(ctx, c, midX, activePk, 6, eaCol, { sheen: false });
  return { hits: [] };
}

export function drawEnergyDiagram(ctx, c, spec, rect, o = {}) {
  ctx.save();
  ctx.textBaseline = 'alphabetic';
  let out;
  if (spec.kind === 'orbital-boxes') out = drawOrbitalBench(ctx, c, spec, rect, o);
  else if (spec.kind === 'lcao-mo') out = drawLcaoMagnetBench(ctx, c, spec, rect, o);
  else if (spec.kind === 'cft-split') out = drawCftCuvetteBench(ctx, c, spec, rect, o);
  else out = drawCollisionHillBench(ctx, c, spec, rect, o);
  ctx.restore();
  return out;
}
