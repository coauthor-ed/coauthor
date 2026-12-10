/**
 * SimPeriodicTable - Flagship Canvas2D Periodic Table & Ionization Anomaly
 * Lab renderer (+ backward-compatible thin DOM shim for unit tests):
 * - drawPeriodicTableStage: Full-stage 18-column IUPAC Periodic Table with
 *   smooth heatmap (Blocks s/p/d/f | Atomic Radius | IE1 | Electronegativity)
 *   and a LIVE morphing 4-layer SimAtom Bohr atom + readouts embedded inside
 *   the central pocket (Groups 3-12, Periods 1-3)!
 * - drawIonizationTugStage: Beat 1 Ionization Anomaly & Electron-Pull Lab
 *   with a live SimAtom + valence extraction spring/vectorArrow, 2s/2p (3s/3p)
 *   orbital subshell chambers, and interactive IE1 energy staircase flagging
 *   the glowing amber Be > B and N > O (Mg > Al, P > S) dips!
 * - mountPeriodicTable: Thin backward-compatible DOM shim preserving legacy
 *   exports for test/unit/kitWave4dSpecs.test.mjs.
 *
 * Strictly SimLook / SimAtom palette tokens; zero hex/rgb/rgba; ASCII-only.
 */
import {
  alpha,
  mix,
  font,
  inkOn,
  rr,
  drawCard,
  clamp01,
  vectorArrow,
  wrapText,
  sparkle,
} from './SimLook.js';
import { drawBall, drawAtom } from './SimAtom.js';
import { ELEMENTS_118, periodicTableSpec, elementByZ, shellsForZ } from './SimPeriodicTableSpec.js';

export { ELEMENTS_118, periodicTableSpec, elementByZ, shellsForZ };

const TAU = Math.PI * 2;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));

function drawBenchFrame() {
  // Flat paper backdrop directly beneath the periodic table (no outer double-box).
}

function heatGradientColor(c, mode, u) {
  const t = clamp01(u);
  if (mode === 'radius') {
    if (t < 0.35) return mix(c.s1, c.s3, t / 0.35);
    if (t < 0.72) return mix(c.s3, c.s2, (t - 0.35) / 0.37);
    return mix(c.s2, c.s6, (t - 0.72) / 0.28);
  }
  if (mode === 'ie') {
    if (t < 0.35) return mix(c.s7, c.accent, t / 0.35);
    if (t < 0.7) return mix(c.accent, c.s5, (t - 0.35) / 0.35);
    return mix(c.s5, c.s4, (t - 0.7) / 0.3);
  }
  // Electronegativity
  if (t < 0.35) return mix(c.s3, c.s2, t / 0.35);
  if (t < 0.7) return mix(c.s2, c.s8, (t - 0.35) / 0.35);
  return mix(c.s8, c.s6, (t - 0.7) / 0.3);
}

function blockBaseColor(c, blk) {
  if (blk === 's') return c.s6;
  if (blk === 'p') return c.s1;
  if (blk === 'd') return c.s2;
  return c.s5;
}

function cellVisual(c, el, mode) {
  if (mode === 'block') {
    const base = blockBaseColor(c, el.blk);
    return {
      fill: mix(c.bgDeep, base, 0.38),
      edge: mix(c.stroke, base, 0.72),
      accent: base,
    };
  }
  if (el.heatVal == null) {
    return {
      fill: mix(c.bgDeep, c.stroke, 0.16),
      edge: alpha(c.stroke, 0.45),
      accent: c.labelMuted,
    };
  }
  const col = heatGradientColor(c, mode, el.heatVal);
  const strength = 0.28 + el.heatVal * 0.56;
  return {
    fill: mix(c.bgDeep, col, strength),
    edge: mix(c.stroke, col, 0.72),
    accent: col,
  };
}

/** Draw crisp centered +Z label inside a SimAtom solid nucleus (>= 14px). */
function drawNucleusZ(ctx, c, x, y, z) {
  const txt = z >= 100 ? String(z) : `+${z}`;
  ctx.save();
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = inkOn(c, c.proton ?? c.s6);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(txt, x, y + 0.5);
  ctx.restore();
}

/**
 * Beat 0: Full-Stage 18-Column Periodic Table Heatmap + Morphing SimAtom Pocket.
 * rect: { x, y, w, h } (typically { x: 14, y: 52, w: 652, h: 406 }).
 * o: { t, dispRad, trendHint }
 */
export function drawPeriodicTableStage(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const sel = spec.selected;
  const mode = spec.heatmap;
  const hits = [];

  ctx.save();
  drawBenchFrame(ctx, c, rect);
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  // Grid metrics: 18 columns fit cleanly inside 664px width
  const gx0 = x + 22;
  const gy0 = y + 24;
  const gapX = 2;
  const gapY = 2.5;
  const cw = (w - 30 - 17 * gapX) / 18; // ~33.3 px
  const ch = 38;
  const fch = 32;
  const fy0 = gy0 + 7 * ch + 6 * gapY + 10;

  // Group numbers (1..18) along top (>= 14px)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  for (let g = 1; g <= 18; g++) {
    const cx = gx0 + (g - 1) * (cw + gapX) + cw * 0.5;
    const isCol = sel && sel.col === g && sel.row <= 7;
    ctx.font = font(c, isCol ? 900 : 700, 14);
    ctx.fillStyle = isCol ? c.accent : c.labelMuted;
    ctx.fillText(String(g), cx, gy0 - 6);
  }

  // Period numbers (1..7) along left (>= 14px)
  ctx.textAlign = 'right';
  for (let p = 1; p <= 7; p++) {
    const cy = gy0 + (p - 1) * (ch + gapY) + ch * 0.5 + 5;
    const isRow = sel && sel.per === p;
    ctx.font = font(c, isRow ? 900 : 700, 14);
    ctx.fillStyle = isRow ? c.accent : c.labelMuted;
    ctx.fillText(String(p), gx0 - 5, cy);
  }

  // Subtle crosshair guide strips for selected element's group & period
  if (sel && sel.row <= 7) {
    const scx = gx0 + (sel.col - 1) * (cw + gapX);
    const sry = gy0 + (sel.row - 1) * (ch + gapY);
    ctx.fillStyle = alpha(c.accent, 0.1);
    ctx.fillRect(scx, gy0, cw, 7 * ch + 6 * gapY);
    ctx.fillRect(gx0, sry, 18 * cw + 17 * gapX, ch);
  }

  // Placeholder slots 57-71 & 89-103 in Group 3 Periods 6 & 7
  const g3x = gx0 + 2 * (cw + gapX);
  for (const [rowIdx, lbl, accentCol] of [
    [5, '*', c.s5],
    [6, '**', c.s4],
  ]) {
    const py = gy0 + rowIdx * (ch + gapY);
    rr(ctx, g3x, py, cw, ch, 5);
    ctx.fillStyle = alpha(accentCol, 0.14);
    ctx.fill();
    ctx.save();
    ctx.setLineDash([2.5, 2]);
    ctx.strokeStyle = alpha(accentCol, 0.65);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
    ctx.font = font(c, 800, 14);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'center';
    ctx.fillText(lbl, g3x + cw * 0.5, py + ch * 0.5 + 5);
  }

  // f-block left labels (>= 14px)
  ctx.font = font(c, 800, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'right';
  const fLabelX = gx0 + 3 * (cw + gapX) - 6;
  ctx.fillText('Ln *', fLabelX, fy0 + fch * 0.5 + 5);
  ctx.fillText('Ac **', fLabelX, fy0 + fch + gapY + fch * 0.5 + 5);

  // Draw all 118 element tiles (sole micro-exception: 11-12px bold symbol in dense 18-col grid; no tiny sub-7px Z)
  let selDraw = null;
  for (const el of spec.elements) {
    const isF = el.row >= 8;
    const cx = gx0 + (el.col - 1) * (cw + gapX);
    const cy = isF
      ? fy0 + (el.row - 8) * (fch + gapY)
      : gy0 + (el.row - 1) * (ch + gapY);
    const cellH = isF ? fch : ch;
    const isSel = sel && el.z === sel.z;

    hits.push({
      kind: 'cell',
      z: el.z,
      x: cx,
      y: cy,
      w: cw,
      h: cellH,
      cx: cx + cw * 0.5,
      cy: cy + cellH * 0.5,
    });

    if (isSel) {
      selDraw = { el, cx, cy, cellH };
      continue;
    }

    const vis = cellVisual(c, el, mode);
    const txtInk = inkOn(c, vis.fill);
    rr(ctx, cx, cy, cw, cellH, 5);
    ctx.fillStyle = vis.fill;
    ctx.fill();
    ctx.strokeStyle = vis.edge;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = font(c, 900, isF ? 11 : 12);
    ctx.fillStyle = txtInk;
    ctx.fillText(el.sym, cx + cw * 0.5, cy + cellH * 0.5 + 4);
  }

  // Draw selected element tile on top with bright luminous frame
  if (selDraw) {
    const { el, cx, cy, cellH } = selDraw;
    const vis = cellVisual(c, el, mode);
    const fill = mix(vis.fill, vis.accent, 0.35);
    const txtInk = inkOn(c, fill);

    rr(ctx, cx - 1.5, cy - 1.5, cw + 3, cellH + 3, 6);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = c.label;
    ctx.lineWidth = 2.4;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = font(c, 900, 12);
    ctx.fillStyle = txtInk;
    ctx.fillText(el.sym, cx + cw * 0.5, cy + cellH * 0.5 + 4.5);
  }

  // -- CENTRAL POCKET (Groups 3-12, Periods 1-3): LIVE MORPHING SimAtom + READOUTS --
  const pkX = gx0 + 2 * (cw + gapX) + 3;
  const pkY = gy0;
  const pkW = 10 * cw + 9 * gapX - 6;
  const pkH = 3 * ch + 2 * gapY;
  const selVis = cellVisual(c, sel, mode);

  drawCard(ctx, c, pkX, pkY, pkW, pkH, 1, { accent: selVis.accent, r: 12 });

  // Left half of pocket: Live 4-layer SimAtom Bohr Atom + Nucleus (+Z)
  const atomBayW = 112;
  const ax = pkX + atomBayW * 0.5;
  const ay = pkY + pkH * 0.5 + 2;
  const dispRad = o.dispRad ?? sel.rad ?? 120;
  const radNorm = clamp01((dispRad - 31) / (270 - 31));
  const atomR = 25 + radNorm * 23;
  const nr = Math.max(13.5, Math.min(16, 12.5 + Math.sqrt(sel.z) * 0.35));
  const er = Math.max(2.4, Math.min(3.8, 4.1 - sel.shells.length * 0.25));

  // Subtle electrostatic pull glow behind atom
  const aGlow = ctx.createRadialGradient(ax, ay, nr * 0.5, ax, ay, atomR + 12);
  aGlow.addColorStop(0, alpha(selVis.accent, 0.24));
  aGlow.addColorStop(1, alpha(selVis.accent, 0));
  ctx.fillStyle = aGlow;
  ctx.beginPath();
  ctx.arc(ax, ay, atomR + 12, 0, TAU);
  ctx.fill();

  drawAtom(ctx, c, ax, ay, {
    z: sel.z,
    p: sel.z,
    n: Math.round(sel.z * 1.15),
    shells: sel.shells,
    radius: atomR,
    phase: t * 0.85,
    focusShell: 'outer',
    solid: true,
    sym: '',
    nucleusR: nr,
    er,
  });
  drawNucleusZ(ctx, c, ax, ay, sel.z);

  // Subtle vertical divider between atom bay and readouts
  ctx.strokeStyle = alpha(c.stroke, 0.4);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pkX + atomBayW, pkY + 12);
  ctx.lineTo(pkX + atomBayW, pkY + pkH - 10);
  ctx.stroke();

  // Right half of pocket: crisp element readouts (>= 14px)
  const ix = pkX + atomBayW + 10;
  const iw = pkW - atomBayW - 18;

  // Symbol + Name + Z
  ctx.textAlign = 'left';
  ctx.font = font(c, 800, 20, true);
  ctx.fillStyle = selVis.accent;
  ctx.fillText(sel.sym, ix, pkY + 29);

  const symW = ctx.measureText(sel.sym).width;
  ctx.font = font(c, 800, 15);
  ctx.fillStyle = c.label;
  ctx.fillText(`${sel.name}`, ix + symW + 6, pkY + 28, iw - symW - 58);

  // Z badge on top-right
  ctx.textAlign = 'right';
  ctx.font = font(c, 800, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(`Z=${sel.z}`, pkX + pkW - 10, pkY + 28);

  // Electron configuration
  ctx.textAlign = 'left';
  ctx.font = font(c, 800, 14);
  ctx.fillStyle = c.good;
  ctx.fillText(`${sel.config}  (${sel.blk})`, ix, pkY + 50, iw);

  // 3 clean KPI boxes (>= 14px): r pm | IE1 | EN
  const kpiW = (iw - 10) / 3;
  const kpiY = pkY + 60;
  const kpiH = 48;
  const kpis = [
    { key: 'radius', lbl: 'r (pm)', val: `${sel.rad}` },
    { key: 'ie', lbl: 'IE1', val: `${sel.ie}` },
    { key: 'en', lbl: 'EN', val: sel.en != null ? sel.en.toFixed(2) : '--' },
  ];

  kpis.forEach((k, idx) => {
    const kx = ix + idx * (kpiW + 5);
    const active = mode === k.key;
    rr(ctx, kx, kpiY, kpiW, kpiH, 8);
    ctx.fillStyle = active ? alpha(selVis.accent, 0.2) : alpha(c.bgDeep, 0.32);
    ctx.fill();
    ctx.strokeStyle = active ? selVis.accent : alpha(c.stroke, 0.55);
    ctx.lineWidth = active ? 1.8 : 1.2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.font = font(c, 700, 14);
    ctx.fillStyle = active ? selVis.accent : c.labelMuted;
    ctx.fillText(k.lbl, kx + kpiW * 0.5, kpiY + 18);
    ctx.font = font(c, 800, 15, true);
    ctx.fillStyle = c.label;
    ctx.fillText(k.val, kx + kpiW * 0.5, kpiY + 39);
  });

  // -- BOTTOM LEGEND & TREND HINT BAR -----------------------------------------
  const legY = fy0 + 2 * fch + gapY + 8;
  const legH = Math.max(30, y + h - legY - 6);
  drawCard(ctx, c, gx0, legY, w - 30, legH, 1, { r: 10 });

  const legMidY = legY + legH * 0.5 + 5;
  if (mode === 'block') {
    let lx = gx0 + 12;
    for (const [blk, label] of [
      ['s', 's-blk'],
      ['p', 'p-blk'],
      ['d', 'd-blk'],
      ['f', 'f-blk'],
    ]) {
      const bc = blockBaseColor(c, blk);
      drawBall(ctx, c, lx + 5, legY + legH * 0.5, 5, bc, { sheen: false });
      ctx.font = font(c, 800, 14);
      ctx.fillStyle = c.label;
      ctx.textAlign = 'left';
      ctx.fillText(label, lx + 14, legMidY);
      lx += 66;
    }
  } else {
    // Smooth heatmap scale bar with live marker tick
    const barX = gx0 + 12;
    const barW = 150;
    const barY = legY + legH * 0.5 - 5;
    const steps = 20;
    for (let i = 0; i < steps; i++) {
      const u = i / (steps - 1);
      ctx.fillStyle = heatGradientColor(c, mode, u);
      ctx.fillRect(barX + (i / steps) * barW, barY, barW / steps + 1, 10);
    }
    rr(ctx, barX, barY, barW, 10, 5);
    ctx.strokeStyle = alpha(c.stroke, 0.75);
    ctx.lineWidth = 1;
    ctx.stroke();

    if (sel.heatVal != null) {
      const mx = barX + sel.heatVal * barW;
      ctx.fillStyle = c.label;
      ctx.beginPath();
      ctx.moveTo(mx, barY - 3);
      ctx.lineTo(mx + 4.5, barY + 5);
      ctx.lineTo(mx, barY + 13);
      ctx.lineTo(mx - 4.5, barY + 5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.font = font(c, 800, 14);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'left';
    ctx.fillText(
      `${spec.heatmapMeta.min}\u2192${spec.heatmapMeta.max} ${spec.heatmapMeta.unit}`,
      barX + barW + 10,
      legMidY,
    );
  }

  // Right-side interactive prompt or live trend discovery message
  ctx.textAlign = 'right';
  ctx.font = font(c, 800, 14);
  ctx.fillStyle = o.trendHint ? c.good : c.accent;
  ctx.fillText(
    o.trendHint || 'Drag across Period or Group!',
    gx0 + w - 42,
    legMidY,
  );

  ctx.restore();
  return { hits, pocket: { x: pkX, y: pkY, w: pkW, h: pkH } };
}

/** Draw a crisp spin-up or spin-down electron arrow inside an orbital chamber box. */
function drawSpinArrow(ctx, c, cx, cy, up, col, highlight) {
  const halfH = 11;
  ctx.save();
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.lineWidth = highlight ? 2.8 : 2.1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const yTop = cy - halfH;
  const yBot = cy + halfH;
  ctx.beginPath();
  ctx.moveTo(cx, yBot);
  ctx.lineTo(cx, yTop);
  if (up) {
    ctx.moveTo(cx - 4.2, yTop + 5.2);
    ctx.lineTo(cx, yTop);
    ctx.lineTo(cx + 4.2, yTop + 5.2);
  } else {
    ctx.moveTo(cx - 4.2, yBot - 5.2);
    ctx.lineTo(cx, yBot);
    ctx.lineTo(cx + 4.2, yBot - 5.2);
  }
  ctx.stroke();

  if (highlight) {
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, TAU);
    ctx.strokeStyle = alpha(col, 0.45);
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Beat 1: Interactive Ionization Anomaly & Outer-Electron Extraction Lab
 * (Be > B, N > O in Period 2; Mg > Al, P > S in Period 3).
 * rect: { x, y, w, h }
 * o: { t, dispRad }
 */
export function drawIonizationTugStage(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const hits = [];

  ctx.save();
  drawBenchFrame(ctx, c, rect);
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  const items = spec.trendItems || [];
  const sel = items.find((e) => e.z === spec.selectedZ) || items[1] || items[0];
  const sub = sel?.valenceSubshells || {
    n: 2, sLabel: '2s', pLabel: '2p', sCount: 2, pCount: 0, pBoxes: [0, 0, 0],
    extractFrom: 's', extractBox: 0, filledS2: true, shieldedP1: false, halfFilledP3: false, pairedRepulsion: false,
  };
  const isDip = !!sel?.anomaly;
  const isStablePeak = !!(sub.filledS2 || sub.halfFilledP3 || sub.closedOctet);
  const rigTone = isDip ? c.warning : isStablePeak ? c.good : c.accent;

  // -- LEFT COLUMN: Atom Extraction Rig (top) + 2s/2p Orbital Chambers (bottom) --
  const lx = x + 8;
  const ly = y + 8;
  const lw = 316;
  const topH = 222;
  const botY = ly + topH + 10;
  const botH = h - topH - 26;

  // Top sub-card: Atom & Outer-Electron Extraction Rig (SimLook.drawCard)
  drawCard(ctx, c, lx, ly, lw, topH, 1, { accent: rigTone, r: 12 });

  ctx.textAlign = 'left';
  ctx.font = font(c, 800, 16, true);
  ctx.fillStyle = c.label;
  ctx.fillText(`${sel.name} (${sel.sym})`, lx + 12, ly + 26);
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(`${sel.config}`, lx + 12, ly + 46);

  // Status badge on top-right of extraction rig
  const rigBadge = isDip
    ? 'ANOMALY DIP'
    : sub.filledS2
      ? `FILLED ${sub.sLabel}2`
      : sub.halfFilledP3
        ? `HALF ${sub.pLabel}3`
        : sub.closedOctet
          ? 'OCTET'
          : 'PULL';
  ctx.font = font(c, 800, 14);
  const rbW = ctx.measureText(rigBadge).width + 16;
  rr(ctx, lx + lw - rbW - 10, ly + 12, rbW, 24, 11);
  ctx.fillStyle = alpha(rigTone, 0.22);
  ctx.fill();
  ctx.strokeStyle = rigTone;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.fillText(rigBadge, lx + lw - rbW * 0.5 - 10, ly + 29);

  // Live 4-layer SimAtom Bohr atom on left-center of rig
  const ax = lx + 76;
  const ay = ly + 130;
  const dispRad = o.dispRad ?? sel.rad ?? 100;
  const radU = clamp01((dispRad - 55) / (190 - 55));
  const atomR = 36 + radU * 20;
  const nr = 16;

  // Draw inner shells + outer shell minus the 1 extracted valence electron
  const shells = sel.shells || [2, 1];
  const drawShells = shells.slice();
  if (drawShells.length > 0 && drawShells[drawShells.length - 1] > 1) {
    drawShells[drawShells.length - 1] -= 1;
  } else if (drawShells.length > 0) {
    drawShells[drawShells.length - 1] = 0;
  }

  // Soft valence resistance aura
  const auraR = atomR + (isStablePeak ? 13 : 8);
  const ag = ctx.createRadialGradient(ax, ay, nr, ax, ay, auraR);
  ag.addColorStop(0, alpha(rigTone, isStablePeak ? 0.24 : 0.14));
  ag.addColorStop(1, alpha(rigTone, 0));
  ctx.fillStyle = ag;
  ctx.beginPath();
  ctx.arc(ax, ay, auraR, 0, TAU);
  ctx.fill();

  drawAtom(ctx, c, ax, ay, {
    z: sel.z,
    p: sel.z,
    n: Math.round(sel.z * 1.05),
    shells: drawShells,
    radius: atomR,
    phase: t * 0.55 + 0.9,
    focusShell: 'outer',
    solid: true,
    sym: '',
    nucleusR: nr,
    er: 3.8,
  });
  drawNucleusZ(ctx, c, ax, ay, sel.z);

  // Extracted valence electron at right rim, tethered by an elastic Coulomb spring
  const ieNorm = clamp01((sel.ie - 450) / (2150 - 450));
  const pullWobble = Math.sin(t * (isDip ? 4.2 : 7.5)) * (isDip ? 3.5 : 1.6);
  const springStartX = ax + atomR - 2;
  const ex = springStartX + 26 + (isDip ? 8 : 2) + pullWobble;
  const ey = ay;

  // Draw zig-zag Coulomb spring tether between valence shell and extracted electron
  const coils = isDip ? 4 : 6;
  const springSpan = Math.max(12, ex - 6 - springStartX);
  ctx.save();
  ctx.strokeStyle = isDip ? c.warning : c.s1;
  ctx.lineWidth = isDip ? 1.8 : 2.3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(springStartX, ey);
  for (let i = 1; i < coils * 2; i++) {
    const sx = springStartX + (i / (coils * 2)) * springSpan;
    const sy = ey + (i % 2 === 0 ? -5.5 : 5.5);
    ctx.lineTo(sx, sy);
  }
  ctx.lineTo(ex - 6, ey);
  ctx.stroke();
  ctx.restore();

  // Glowing outer valence electron being extracted
  drawBall(ctx, c, ex, ey, 9, c.electron ?? c.accent, { focus: 0.9, sheen: true });
  ctx.font = font(c, 900, 14);
  ctx.fillStyle = inkOn(c, c.electron ?? c.accent);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('-', ex, ey);
  ctx.textBaseline = 'alphabetic';

  if (isDip) {
    sparkle(ctx, ex + 4, ey - 15, 5.5, c.warning);
  }

  // Force pull vectorArrow pointing rightward to extractor clamp
  const arrowLen = Math.round(34 + ieNorm * 62);
  const vecEnd = vectorArrow(ctx, c, ex + 11, ey, {
    angle: 0,
    length: arrowLen,
    width: 3.8,
    head: 10,
    col: rigTone,
  });

  // Value readout above pull vector
  const vecMidX = Math.min(lx + lw - 68, (ex + 11 + vecEnd.x2) * 0.5);
  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = rigTone;
  ctx.textAlign = 'center';
  ctx.fillText(`IE1 = ${sel.ie}`, vecMidX, ey - 18);
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(isDip ? 'Lower pull!' : 'Pull force', vecMidX, ey + 24);

  // Extractor probe tip on right wall of rig
  rr(ctx, lx + lw - 16, ey - 22, 12, 44, 4);
  ctx.fillStyle = alpha(c.stroke, 0.85);
  ctx.fill();
  rr(ctx, lx + lw - 21, ey - 8, 6, 16, 2);
  ctx.fillStyle = rigTone;
  ctx.fill();

  // Bottom caption inside extraction rig
  ctx.textAlign = 'left';
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(
    `Valence e- in ${sub.extractFrom === 'p' ? sub.pLabel : sub.sLabel}  \u00b7  r = ${sel.rad} pm`,
    lx + 12,
    ly + topH - 12,
  );

  // -- BOTTOM-LEFT SUB-CARD: 2s / 2p (or 3s / 3p) Orbital Subshell Chambers --
  drawCard(ctx, c, lx, botY, lw, botH, 1, { r: 12 });

  ctx.textAlign = 'left';
  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = c.label;
  ctx.fillText(`${sub.sLabel} / ${sub.pLabel} Subshell Chambers`, lx + 12, botY + 22);

  // Vertical Energy axis on far left of chambers
  const eAxisX = lx + 20;
  ctx.strokeStyle = alpha(c.labelMuted, 0.65);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(eAxisX, botY + botH - 30);
  ctx.lineTo(eAxisX, botY + 46);
  ctx.moveTo(eAxisX - 4, botY + 53);
  ctx.lineTo(eAxisX, botY + 46);
  ctx.lineTo(eAxisX + 4, botY + 53);
  ctx.stroke();
  ctx.font = font(c, 800, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.fillText('E', eAxisX, botY + 42);

  // s-orbital chamber (lower energy)
  const boxW = 46;
  const boxH = 42;
  const sBoxX = lx + 38;
  const sBoxY = botY + 96;
  const sGlow = sub.filledS2;

  rr(ctx, sBoxX, sBoxY, boxW, boxH, 8);
  ctx.fillStyle = sGlow ? alpha(c.good, 0.16) : alpha(c.bgDeep, 0.28);
  ctx.fill();
  ctx.strokeStyle = sGlow ? c.good : c.stroke;
  ctx.lineWidth = sGlow ? 2 : 1.4;
  ctx.stroke();

  ctx.font = font(c, 800, 14);
  ctx.fillStyle = sGlow ? c.good : c.label;
  ctx.textAlign = 'center';
  ctx.fillText(sub.sLabel, sBoxX + boxW * 0.5, sBoxY + boxH + 17);

  if (sub.sCount >= 1) {
    const hi = sub.extractFrom === 's' && sub.sCount === 1;
    drawSpinArrow(ctx, c, sBoxX + (sub.sCount === 2 ? 15 : 23), sBoxY + boxH * 0.5, true, hi ? rigTone : c.accent, hi);
  }
  if (sub.sCount >= 2) {
    const hi = sub.extractFrom === 's';
    drawSpinArrow(ctx, c, sBoxX + 31, sBoxY + boxH * 0.5, false, hi ? rigTone : c.accent, hi);
  }

  // Three degenerate p-orbital chambers (higher energy!)
  const pStartX = lx + 122;
  const pBoxY = botY + 42;
  const pGap = 12;
  const pNames = [`${sub.pLabel}x`, `${sub.pLabel}y`, `${sub.pLabel}z`];

  // Shielding dashed line when B/Al has lone p1 above filled s2
  if (sub.shieldedP1) {
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = c.warning;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sBoxX + boxW + 4, sBoxY + 8);
    ctx.lineTo(pStartX + 3 * boxW + 2 * pGap, sBoxY + 8);
    ctx.stroke();
    ctx.restore();
    ctx.font = font(c, 800, 14);
    ctx.fillStyle = c.warning;
    ctx.textAlign = 'left';
    ctx.fillText(`${sub.sLabel}2 shields ${sub.pLabel}1`, pStartX, sBoxY + 26);
  }

  for (let b = 0; b < 3; b++) {
    const bx = pStartX + b * (boxW + pGap);
    const cnt = sub.pBoxes[b] || 0;
    const isRepulseBox = sub.pairedRepulsion && b === 0;
    const isHalfBox = sub.halfFilledP3;

    rr(ctx, bx, pBoxY, boxW, boxH, 8);
    ctx.fillStyle = isRepulseBox
      ? alpha(c.warning, 0.2)
      : isHalfBox
        ? alpha(c.good, 0.16)
        : alpha(c.bgDeep, 0.28);
    ctx.fill();
    ctx.strokeStyle = isRepulseBox ? c.warning : isHalfBox ? c.good : c.stroke;
    ctx.lineWidth = isRepulseBox || isHalfBox ? 2 : 1.3;
    ctx.stroke();

    ctx.font = font(c, 800, 14);
    ctx.fillStyle = isRepulseBox ? c.warning : isHalfBox ? c.good : c.labelMuted;
    ctx.textAlign = 'center';
    ctx.fillText(pNames[b], bx + boxW * 0.5, pBoxY + boxH + 17);

    if (cnt >= 1) {
      const hiUp = sub.extractFrom === 'p' && sub.extractBox === b && cnt === 1;
      drawSpinArrow(
        ctx,
        c,
        bx + (cnt === 2 ? 15 : 23),
        pBoxY + boxH * 0.5,
        true,
        hiUp ? rigTone : (isHalfBox ? c.good : c.accent),
        hiUp,
      );
    }
    if (cnt >= 2) {
      const hiDn = sub.extractFrom === 'p' && sub.extractBox === b;
      drawSpinArrow(
        ctx,
        c,
        bx + 31,
        pBoxY + boxH * 0.5,
        false,
        hiDn ? rigTone : c.s4,
        hiDn,
      );
      // Pulsing repulsion spark between paired spins on O / S
      if (isRepulseBox) {
        const pR = 3.5 + Math.sin(t * 8) * 1.4;
        sparkle(ctx, bx + 23, pBoxY + 9, pR, c.warning);
      }
    }
  }

  // Orbital reason callout along bottom of chamber card
  ctx.textAlign = 'left';
  ctx.font = font(c, 800, 14);
  let orbNote = `Hund: fill ${sub.pLabel} singly first`;
  if (sub.filledS2) orbNote = `Full ${sub.sLabel}2 = local IE1 peak`;
  else if (sub.shieldedP1) orbNote = `DIP: ${sub.pLabel}1 shielded by ${sub.sLabel}2`;
  else if (sub.halfFilledP3) orbNote = `Half-filled ${sub.pLabel}3 = extra stability`;
  else if (sub.pairedRepulsion) orbNote = `DIP: paired ${sub.pLabel}x e- repel`;
  else if (sub.closedOctet) orbNote = `Closed ${sub.sLabel}2 ${sub.pLabel}6 octet = max IE1`;
  ctx.fillStyle = isDip ? c.warning : isStablePeak ? c.good : c.labelMuted;
  ctx.fillText(orbNote, lx + 12, botY + botH - 12, lw - 24);

  // -- RIGHT COLUMN: Interactive IE1 Energy Staircase + Explanation Card ------
  const rx = lx + lw + 10;
  const ry = ly;
  const rw = w - (rx - x) - 8;
  const chartH = 290;
  const cardY = ry + chartH + 10;
  const cardH = h - chartH - 26;

  drawCard(ctx, c, rx, ry, rw, chartH, 1, { r: 12 });

  ctx.textAlign = 'left';
  ctx.font = font(c, 800, 16, true);
  ctx.fillStyle = c.label;
  ctx.fillText(`${spec.trendLabel} IE1 Staircase`, rx + 12, ry + 24);
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.warning;
  ctx.fillText('Tap or scrub bars to inspect dips', rx + 12, ry + 43);

  const axX = rx + 50;
  const axY = ry + 58;
  const axW = rw - 62;
  const axH = chartH - 94;
  const maxIe = spec.trendSet === 'period3' ? 1650 : 2250;
  const gridTicks = spec.trendSet === 'period3' ? [0, 500, 1000, 1500] : [0, 500, 1000, 1500, 2000];

  // Horizontal gridlines
  ctx.font = font(c, 700, 14);
  ctx.textAlign = 'right';
  for (const val of gridTicks) {
    const gy = axY + axH - (val / maxIe) * axH;
    ctx.strokeStyle = alpha(c.stroke, val === 0 ? 0.85 : 0.24);
    ctx.lineWidth = val === 0 ? 1.6 : 1;
    ctx.beginPath();
    ctx.moveTo(axX, gy);
    ctx.lineTo(axX + axW, gy);
    ctx.stroke();
    ctx.fillStyle = c.labelMuted;
    ctx.fillText(String(val), axX - 6, gy + 5);
  }

  // Y-axis
  ctx.strokeStyle = alpha(c.stroke, 0.85);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(axX, axY);
  ctx.lineTo(axX, axY + axH);
  ctx.stroke();

  // Compute bar coordinates
  const nBars = Math.max(1, items.length);
  const slotW = axW / nBars;
  const barW = Math.min(26, slotW - 7);
  const pts = items.map((el, idx) => {
    const cx = axX + (idx + 0.5) * slotW;
    const bh = Math.max(12, (el.ie / maxIe) * axH);
    const topY = axY + axH - bh;
    return { el, idx, cx, bx: cx - barW * 0.5, topY, bh };
  });

  // Bars
  for (const p of pts) {
    const isSelBar = p.el.z === sel.z;
    const isAnomBar = !!p.el.anomaly;
    const col = isAnomBar ? c.warning : isSelBar ? c.good : c.accent;

    rr(ctx, p.bx, p.topY, barW, p.bh, 5);
    ctx.fillStyle = isSelBar ? alpha(col, 0.88) : alpha(col, isAnomBar ? 0.62 : 0.36);
    ctx.fill();
    ctx.strokeStyle = isSelBar ? c.label : col;
    ctx.lineWidth = isSelBar ? 2.2 : 1.3;
    ctx.stroke();

    // X-axis symbol (>= 14px)
    ctx.textAlign = 'center';
    ctx.font = font(c, isSelBar ? 900 : 800, isSelBar ? 15 : 14);
    ctx.fillStyle = isSelBar ? c.label : isAnomBar ? c.warning : c.labelMuted;
    ctx.fillText(p.el.sym, p.cx, axY + axH + 19);

    // IE1 numeric value above selected bar
    if (isSelBar) {
      ctx.font = font(c, 800, 14);
      ctx.fillStyle = c.label;
      ctx.fillText(String(p.el.ie), p.cx, p.topY - 8);
    }

    hits.push({
      kind: 'ie-bar',
      idx: p.idx,
      z: p.el.z,
      x: p.bx - 3,
      y: axY,
      w: barW + 6,
      h: axH + 24,
      cx: p.cx,
      topY: p.topY,
    });
  }

  // Connected IE1 staircase trend line + glowing amber DIP tags
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const dipSeg = !!curr.el.anomaly;
    ctx.strokeStyle = dipSeg ? c.warning : alpha(c.label, 0.72);
    ctx.lineWidth = dipSeg ? 3.2 : 2;
    ctx.beginPath();
    ctx.moveTo(prev.cx, prev.topY);
    ctx.lineTo(curr.cx, curr.topY);
    ctx.stroke();

    if (dipSeg) {
      const mx = (prev.cx + curr.cx) * 0.5;
      const tagY = Math.min(prev.topY, curr.topY) - 42;
      const tagTxt = `${prev.el.sym}>${curr.el.sym}`;
      ctx.font = font(c, 800, 14);
      const tw = ctx.measureText(tagTxt).width + 12;
      const pillTop = Math.max(axY + 2, tagY);
      rr(ctx, mx - tw * 0.5, pillTop, tw, 22, 9);
      ctx.fillStyle = c.bgSurface;
      ctx.fill();
      ctx.strokeStyle = c.warning;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = c.label;
      ctx.textAlign = 'center';
      ctx.fillText(tagTxt, mx, pillTop + 16);
    }
  }

  // Nodes on staircase vertices
  for (const p of pts) {
    const isSelBar = p.el.z === sel.z;
    const isAnomBar = !!p.el.anomaly;
    drawBall(
      ctx,
      c,
      p.cx,
      p.topY,
      isSelBar ? 5 : 3.4,
      isAnomBar ? c.warning : isSelBar ? c.good : c.accent,
      { sheen: isSelBar },
    );
  }

  hits.push({ kind: 'ie-scrub', x: axX, y: axY, w: axW, h: axH + 24, count: nBars });

  // Bottom-Right Explanation Card (SimLook.drawCard)
  drawCard(ctx, c, rx, cardY, rw, cardH, 1, { accent: rigTone, r: 12 });

  ctx.textAlign = 'left';
  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = rigTone;
  const cardHdr = isDip
    ? `DIP: ${sel.anomaly.pair}`
    : `${sel.name} (${sel.sym}): ${sel.ie} kJ/mol`;
  ctx.fillText(cardHdr, rx + 12, cardY + 24);

  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.label;
  const bodyTxt = isDip
    ? `${sel.anomaly.reason}`
    : `${sel.config} \u00b7 r = ${sel.rad} pm. ${spec.trendSummary}`;
  wrapText(ctx, bodyTxt, rx + 12, cardY + 34, rw - 24, { lineH: 18, maxLines: 4 });

  ctx.restore();
  return { hits };
}

// -- Backward-compatible thin DOM shim (keeps unit tests & legacy callers green) --
export const PERIODIC_CSS = `
.spt-wrap { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; color: var(--sim-label); font-family: var(--sim-font-ui, system-ui, sans-serif); box-sizing: border-box; width: 100%; max-width: 100%; overflow-x: hidden; }
.spt-card { background: var(--sim-bg-surface); border: 1.5px solid var(--sim-stroke); border-radius: 13px; padding: 8px 9px; box-sizing: border-box; }
`;

export function renderPeriodicTableHtml(spec) {
  const s = spec.selected;
  return `<div class="spt-wrap"><div class="spt-card">${esc(s.name)} (${esc(s.sym)}, Z=${s.z}) | ${esc(s.config)}</div></div>`;
}

export function renderTrendComparatorHtml(spec) {
  return `<div class="spt-wrap"><div class="spt-card">${esc(spec.trendLabel)}: ${esc(spec.trendSummary)}</div></div>`;
}

export function mountPeriodicTable(host, mode, spec) {
  if (!host) return;
  host.innerHTML = mode === 'trend' ? renderTrendComparatorHtml(spec) : renderPeriodicTableHtml(spec);
}
