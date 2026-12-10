/**
 * SimElectroCellCanvas - Flagship Lab-Bench 2D Canvas renderer for Galvanic,
 * Nernst Concentration, and Electrolytic Cells:
 * - Twin 4-layer SimGlass beakers with concentration-scaled electrolyte tint
 * - Corroding/plating metallic electrodes with active dissolving/depositing ions
 * - Inverted U-tube KCl salt bridge with migrating K+ and Cl- ion beads
 * - External wire with animated electron flow, analog/digital voltmeter, and
 *   opposing E_ext variable DC supply
 *
 * Strictly SimLook / SimGlass / SimAtom tokens; zero hex/rgb; ASCII-only.
 */
import { alpha, lighten, darken, mix, luma, font, inkOn, rr, pill, drawCard, clamp, clamp01 } from './SimLook.js';
import { glassBox, drawGlass, drawGlassLiquid, drawGlassFront } from './SimGlass.js';
import { drawBall } from './SimAtom.js';

const TAU = Math.PI * 2;

function resolveTone(c, key, fallback) {
  return (key && c[key]) ? c[key] : fallback;
}

function drawBenchShelf(ctx, c, rect) {
  const { x, y, w, h } = rect;
  const benchY = y + h - 54;
  rr(ctx, x, benchY, w, y + h - benchY, 10);
  ctx.fillStyle = alpha(c.bgSurface, 0.85);
  ctx.fill();
  ctx.strokeStyle = alpha(c.stroke, 0.55);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, benchY);
  ctx.lineTo(x + w, benchY);
  ctx.stroke();
}

function drawChevron(ctx, x, y, ang, size, col) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.72, -size * 0.58);
  ctx.lineTo(-size * 0.3, 0);
  ctx.lineTo(-size * 0.72, size * 0.58);
  ctx.closePath();
  ctx.fillStyle = col;
  ctx.fill();
  ctx.restore();
}

/** Metallic electrode plate with corrosion pit / plating deposit animation. */
function drawElectrodePlate(ctx, c, o) {
  const { x, y, w, h, metalCol, wear, label, t } = o;
  ctx.save();
  const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);

  // Subtle plated growth rim or corrosion narrowing on lower submerged half
  const subY = y + h * 0.42;
  const subH = h * 0.58;
  const extraW = wear > 0 ? 3.5 + pulse * 1.6 : wear < 0 ? -(2.2 + pulse * 1.2) : 0;

  // Top terminal clamp lug
  rr(ctx, x + w * 0.2, y - 10, w * 0.6, 12, 3);
  ctx.fillStyle = c.warning;
  ctx.fill();
  ctx.strokeStyle = darken(c.warning, 0.3);
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Main upper plate
  const mg = ctx.createLinearGradient(x, y, x + w, y);
  mg.addColorStop(0, darken(metalCol, 0.2));
  mg.addColorStop(0.32, lighten(metalCol, 0.25));
  mg.addColorStop(0.7, metalCol);
  mg.addColorStop(1, darken(metalCol, 0.28));

  rr(ctx, x, y, w, h * 0.48, 4);
  ctx.fillStyle = mg;
  ctx.fill();

  // Lower submerged section (shows corrosion or plating)
  rr(ctx, x - extraW * 0.5, subY, Math.max(8, w + extraW), subH, 4);
  ctx.fillStyle = mg;
  ctx.fill();

  ctx.strokeStyle = alpha(darken(metalCol, 0.4), 0.7);
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Visual plating bumps or corrosion pits
  if (wear > 0) {
    for (let i = 0; i < 6; i++) {
      const py = subY + 10 + (i / 5) * (subH - 20);
      const px = (i % 2 === 0) ? x - extraW * 0.45 : x + w + extraW * 0.45;
      drawBall(ctx, c, px, py, 3.3, lighten(metalCol, 0.15), { sheen: true });
    }
  } else if (wear < 0) {
    ctx.fillStyle = alpha(c.bgDeep, 0.48);
    for (let i = 0; i < 4; i++) {
      const py = subY + 14 + i * 16;
      const px = (i % 2 === 0) ? x + 2 : x + w - 2;
      ctx.beginPath();
      ctx.arc(px, py, 2.6, 0, TAU);
      ctx.fill();
    }
  }

  // Crisp element stamp on upper metal face (darkened band ensures >= 4.5:1 contrast on bright metals like Ag)
  const stampBg = luma(metalCol) > 0.45 ? darken(metalCol, 0.42) : darken(metalCol, 0.18);
  rr(ctx, x + 2, y + 9, w - 4, 22, 4);
  ctx.fillStyle = alpha(stampBg, 0.85);
  ctx.fill();
  ctx.font = font(c, 900, 15, true);
  ctx.fillStyle = inkOn(c, stampBg);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w * 0.5, y + 20.5);
  ctx.restore();
}

/** Animated dissolving / plating ion particles inside a beaker solution. */
function drawSolutionIons(ctx, c, o) {
  const { beaker, electrodeX, wear, ionLabel, ionCol, conc, t } = o;
  const count = Math.max(3, Math.min(8, Math.round(3 + Math.log10(conc * 10) * 2.2)));
  const sy = beaker.floor - beaker.inner.h * 0.68;
  const sh = beaker.inner.h * 0.62;
  ctx.save();
  for (let i = 0; i < count; i++) {
    const phase = (t * (wear === 0 ? 0.12 : 0.42) + i / count) % 1;
    let px;
    let py;
    if (wear < 0) {
      // Oxidation: ions leave electrode into solution
      const dir = electrodeX < beaker.cx ? 1 : -1;
      px = electrodeX + dir * (14 + phase * (beaker.inner.w * 0.46));
      py = sy + 14 + ((i * 29) % Math.max(24, sh - 26)) + Math.sin(t * 2 + i) * 4;
    } else if (wear > 0) {
      // Reduction: ions drift toward electrode to plate out
      const dir = electrodeX < beaker.cx ? 1 : -1;
      px = electrodeX + dir * (14 + (1 - phase) * (beaker.inner.w * 0.46));
      py = sy + 14 + ((i * 29) % Math.max(24, sh - 26)) + Math.cos(t * 2 + i) * 4;
    } else {
      // Equilibrium thermal drift
      px = beaker.inner.x + 18 + ((i * 37) % Math.max(20, beaker.inner.w - 36)) + Math.sin(t * 1.4 + i) * 4;
      py = sy + 14 + ((i * 23) % Math.max(20, sh - 26)) + Math.cos(t * 1.2 + i) * 4;
    }
    const r = 8.5;
    drawBall(ctx, c, px, py, r, ionCol, { sheen: true });
    // Vector '+' cross avoids sub-radius text overflow and light-theme sheen contrast flags
    const cr = 3.6;
    ctx.strokeStyle = inkOn(c, ionCol);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px - cr, py);
    ctx.lineTo(px + cr, py);
    ctx.moveTo(px, py - cr);
    ctx.lineTo(px, py + cr);
    ctx.stroke();
  }
  ctx.restore();
}

/** Inverted U-tube KCl salt bridge with migrating K+ and Cl- beads. */
function drawSaltBridge(ctx, c, o) {
  const { xL, xR, yTop, yBot, kPlusDir, clMinusDir, t } = o;
  const tubeW = 20;
  const r = 20;

  const tracePath = () => {
    ctx.beginPath();
    ctx.moveTo(xL, yBot);
    ctx.lineTo(xL, yTop + r);
    ctx.quadraticCurveTo(xL, yTop, xL + r, yTop);
    ctx.lineTo(xR - r, yTop);
    ctx.quadraticCurveTo(xR, yTop, xR, yTop + r);
    ctx.lineTo(xR, yBot);
  };

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Outer glass rim shadow
  tracePath();
  ctx.strokeStyle = alpha(c.glass, 0.8);
  ctx.lineWidth = tubeW + 4;
  ctx.stroke();

  // Translucent agar/KCl gel body
  tracePath();
  ctx.strokeStyle = alpha(mix(c.glass, c.bgSurface, 0.55), 0.92);
  ctx.lineWidth = tubeW - 2;
  ctx.stroke();

  // Specular glass highlight streak along top ridge
  ctx.beginPath();
  ctx.moveTo(xL + r * 0.6, yTop - 4);
  ctx.lineTo(xR - r * 0.6, yTop - 4);
  ctx.strokeStyle = alpha(lighten(c.glass, 0.65), 0.6);
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Cotton plugs at both open legs
  for (const px of [xL, xR]) {
    rr(ctx, px - 8, yBot - 7, 16, 10, 4);
    ctx.fillStyle = alpha(c.labelMuted, 0.72);
    ctx.fill();
  }

  // Migrating K+ and Cl- ion beads along horizontal top bridge
  const span = (xR - r) - (xL + r);
  const midX = (xL + xR) * 0.5;
  for (let i = 0; i < 3; i++) {
    const uK = kPlusDir === 0
      ? (0.25 + i * 0.25 + Math.sin(t * 1.5 + i) * 0.03)
      : ((kPlusDir > 0 ? (t * 0.28 + i / 3) : (1 - ((t * 0.28 + i / 3) % 1))) % 1);
    const kx = (xL + r) + clamp01(uK) * span;
    drawBall(ctx, c, kx, yTop - 3, 5.5, c.warning, { sheen: true });

    const uCl = clMinusDir === 0
      ? (0.2 + i * 0.25 + Math.cos(t * 1.5 + i) * 0.03)
      : ((clMinusDir > 0 ? (t * 0.28 + i / 3 + 0.16) : (1 - ((t * 0.28 + i / 3 + 0.16) % 1))) % 1);
    const clx = (xL + r) + clamp01(uCl) * span;
    drawBall(ctx, c, clx, yTop + 6, 5.5, c.s1, { sheen: true });
  }

  // Salt bridge label pill (drawn only when clear of top meter)
  if (o.showLabel !== false) {
    pill(ctx, c, 'KCl Salt Bridge', midX, yTop - 22, { variant: 'outline', tone: c.stroke, size: 14, display: true });
  }
  ctx.restore();
}

/** Central precision voltmeter + opposing E_ext DC source indicator. */
function drawMeterAssembly(ctx, c, spec, cx, cy) {
  const bw = 216;
  const bh = 90;
  const bx = cx - bw / 2;
  const by = cy - bh / 2;
  const regimeCol = spec.regime === 'electrolytic'
    ? c.s4
    : spec.regime === 'equilibrium'
      ? c.warning
      : c.good;

  ctx.save();
  drawCard(ctx, c, bx, by, bw, bh, 1, { accent: regimeCol });

  // Analog needle arc on left half of meter
  const dialX = bx + 40;
  const dialY = by + 54;
  const dialR = 25;
  ctx.beginPath();
  ctx.arc(dialX, dialY, dialR, Math.PI * 1.12, Math.PI * 1.88);
  ctx.strokeStyle = alpha(c.stroke, 0.75);
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Deflection needle proportional to signed net flow
  const defl = spec.electronDir === 0
    ? 0
    : spec.electronDir * clamp01(spec.netVoltage / 2.2) * 0.78;
  const nAng = -Math.PI / 2 + defl;
  ctx.beginPath();
  ctx.moveTo(dialX, dialY);
  ctx.lineTo(dialX + Math.cos(nAng) * (dialR - 3), dialY + Math.sin(nAng) * (dialR - 3));
  ctx.strokeStyle = regimeCol;
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  ctx.stroke();
  drawBall(ctx, c, dialX, dialY, 3.5, c.warning, { sheen: true });

  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('V', dialX, by + 74);

  // Digital readouts on right half
  const rx = bx + 78;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = font(c, 800, 18, true);
  ctx.fillStyle = c.label;
  const sign = spec.E_cell >= 0 ? '+' : '';
  ctx.fillText(`E = ${sign}${spec.E_cell.toFixed(2)} V`, rx, by + 16);

  ctx.font = font(c, 700, 14, false);
  ctx.fillStyle = spec.E_ext > 0 ? c.s4 : c.labelMuted;
  ctx.fillText(`E_ext = ${spec.E_ext.toFixed(2)} V`, rx, by + 40);

  const regLabel = spec.regime === 'electrolytic'
    ? 'Electrolytic'
    : spec.regime === 'equilibrium'
      ? 'Equilibrium'
      : 'Galvanic';
  const regInk = luma(c.bgSurface) > 0.5 ? darken(regimeCol, 0.32) : regimeCol;
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = regInk;
  ctx.fillText(regLabel, rx, by + 62);
  ctx.restore();
}

/** Sample point along the 3-segment top wire polyline for electron bead motion. */
function sampleWire(pts, u) {
  const segs = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const len = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    segs.push({ p0: pts[i], p1: pts[i + 1], len });
    total += len;
  }
  let target = clamp01(u) * total;
  for (const s of segs) {
    if (target <= s.len || s === segs[segs.length - 1]) {
      const f = s.len > 0 ? target / s.len : 0;
      return {
        x: s.p0[0] + (s.p1[0] - s.p0[0]) * f,
        y: s.p0[1] + (s.p1[1] - s.p0[1]) * f,
        ang: Math.atan2(s.p1[1] - s.p0[1], s.p1[0] - s.p0[0]),
      };
    }
    target -= s.len;
  }
  return { x: pts[0][0], y: pts[0][1], ang: 0 };
}

/** Main ElectroCell Canvas Renderer. */
export function drawElectroCell(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const hits = [];

  ctx.save();
  drawBenchShelf(ctx, c, rect);

  const cx = x + w * 0.5;
  const benchY = y + h - 54;
  const compact = h < 365 || w < 520;

  // Responsive twin 4-layer SimGlass beakers & top meter clearance
  const wireTopY = y + (compact ? 42 : 54);
  const meterCy = wireTopY + 12;
  const meterBot = meterCy + 45;
  const bGap = Math.round(clamp(w * 0.2, 68, 132));
  const bW = Math.round(clamp((w - bGap - 36) * 0.5, 138, 194));
  const maxBeakerH = Math.max(106, benchY - (meterBot + (compact ? 26 : 56)));
  const bH = Math.round(clamp(maxBeakerH, 106, 184));
  const bLeftX = cx - bGap * 0.5 - bW;
  const bRightX = cx + bGap * 0.5;
  const bY = benchY - bH;

  const gL = glassBox('beaker', bLeftX, bY, bW, bH);
  const gR = glassBox('beaker', bRightX, bY, bW, bH);

  // Concentration-modulated solution opacity
  const alphaL = 0.22 + 0.5 * clamp01((Math.log10(spec.cLeft) + 2) / 3);
  const alphaR = 0.22 + 0.5 * clamp01((Math.log10(spec.cRight) + 2) / 3);
  const solColL = resolveTone(c, spec.left.solTone, c.s1);
  const solColR = resolveTone(c, spec.right.solTone, c.water);

  // Draw external wire connecting left & right electrode terminals via top voltmeter
  const elW = Math.round(clamp(bW * 0.16, 24, 30));
  const elLeftX = gL.inner.x + Math.round(clamp(bW * 0.11, 12, 22));
  const elRightX = gR.inner.x + gR.inner.w - Math.round(clamp(bW * 0.11, 12, 22)) - elW;
  const elY = bY - (compact ? 14 : 22);
  const elH = Math.round(bH * 0.9);

  const wirePts = [
    [elLeftX + elW * 0.5, elY - 10],
    [elLeftX + elW * 0.5, wireTopY],
    [elRightX + elW * 0.5, wireTopY],
    [elRightX + elW * 0.5, elY - 10],
  ];

  // Copper external wire
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(wirePts[0][0], wirePts[0][1]);
  for (let i = 1; i < wirePts.length; i++) ctx.lineTo(wirePts[i][0], wirePts[i][1]);
  ctx.strokeStyle = alpha(c.stroke, 0.9);
  ctx.lineWidth = 4.5;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = alpha(c.warning, 0.72);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Animated electron beads moving along external wire
  const eCol = spec.regime === 'electrolytic' ? c.s4 : c.electron;
  const nBeads = 9;
  for (let i = 0; i < nBeads; i++) {
    const base = i / nBeads;
    const speed = 0.16 + 0.24 * spec.currentMag;
    const u = spec.electronDir === 0
      ? base
      : spec.electronDir > 0
        ? (base + t * speed) % 1
        : (1 - ((base + t * speed) % 1));
    const pt = sampleWire(wirePts, u);
    // Keep beads outside the central voltmeter bezel
    if (Math.abs(pt.x - cx) < 112 && Math.abs(pt.y - wireTopY) < 46) continue;
    drawBall(ctx, c, pt.x, pt.y, 5.5, eCol, { sheen: true });
  }

  // Direction chevron + high-contrast e- flow pill on top wire
  const chevOff = Math.min(154, Math.max(126, (elRightX - elLeftX) * 0.34));
  if (spec.electronDir !== 0) {
    const dir = spec.electronDir;
    const eLabel = dir > 0 ? 'e\u207b \u2192' : '\u2190 e\u207b';
    drawChevron(ctx, cx - chevOff, wireTopY, dir > 0 ? 0 : Math.PI, 8, eCol);
    drawChevron(ctx, cx + chevOff, wireTopY, dir > 0 ? 0 : Math.PI, 8, eCol);
    pill(ctx, c, eLabel, cx - chevOff, wireTopY - 22, { variant: 'tint', tone: eCol, size: 14, display: true });
    pill(ctx, c, eLabel, cx + chevOff, wireTopY - 22, { variant: 'tint', tone: eCol, size: 14, display: true });
  } else {
    pill(ctx, c, 'I = 0', cx - chevOff, wireTopY - 22, { variant: 'tint', tone: c.warning, size: 14, display: true });
  }

  // Central Voltmeter & E_ext housing
  drawMeterAssembly(ctx, c, spec, cx, meterCy);

  // Back glass walls of both beakers
  drawGlass(ctx, c, gL);
  drawGlass(ctx, c, gR);

  // Electrolyte liquids inside beakers
  drawGlassLiquid(ctx, c, gL, { level: 0.72, fill: solColL, opacity: alphaL, front: false });
  drawGlassLiquid(ctx, c, gR, { level: 0.72, fill: solColR, opacity: alphaR, front: false });

  // Electrodes inside beakers
  const metalColL = resolveTone(c, spec.left.metalTone, c.stroke);
  const metalColR = resolveTone(c, spec.right.metalTone, c.s8);

  drawElectrodePlate(ctx, c, {
    x: elLeftX, y: elY, w: elW, h: elH,
    metalCol: metalColL, wear: spec.leftWear, label: spec.left.symbol, t,
  });
  drawElectrodePlate(ctx, c, {
    x: elRightX, y: elY, w: elW, h: elH,
    metalCol: metalColR, wear: spec.rightWear, label: spec.right.symbol, t,
  });
  hits.push({ kind: 'electrode', side: 'left', x: elLeftX + elW * 0.5, y: elY + elH * 0.5, r: 34 });
  hits.push({ kind: 'electrode', side: 'right', x: elRightX + elW * 0.5, y: elY + elH * 0.5, r: 34 });

  // Active ions dissolving/depositing in each beaker
  drawSolutionIons(ctx, c, {
    beaker: gL, electrodeX: elLeftX + elW * 0.5,
    wear: spec.leftWear, ionLabel: spec.left.ion, ionCol: solColL, conc: spec.cLeft, t,
  });
  drawSolutionIons(ctx, c, {
    beaker: gR, electrodeX: elRightX + elW * 0.5,
    wear: spec.rightWear, ionLabel: spec.right.ion, ionCol: solColR, conc: spec.cRight, t,
  });

  // Inverted U-tube KCl salt bridge dipping into both beakers (stays below meter)
  const bridgeTopY = Math.max(meterBot + 14, bY - (compact ? 22 : 42));
  const showBridgeLabel = (bridgeTopY - meterBot) >= 34;
  drawSaltBridge(ctx, c, {
    xL: gL.inner.x + gL.inner.w - Math.min(30, Math.round(bW * 0.16)),
    xR: gR.inner.x + Math.min(30, Math.round(bW * 0.16)),
    yTop: bridgeTopY,
    yBot: bY + bH * 0.54,
    kPlusDir: spec.kPlusDir,
    clMinusDir: spec.clMinusDir,
    showLabel: showBridgeLabel,
    t,
  });

  // Front glass specular highlights over electrodes and salt bridge legs
  drawGlassFront(ctx, c, gL);
  drawGlassFront(ctx, c, gR);

  // Concentration tags inside lower beaker corners
  const drawConcTag = (g, text, col) => {
    pill(ctx, c, text, g.cx, g.floor - 20, { variant: 'outline', tone: col, size: 14, display: true });
  };
  drawConcTag(gL, `[${spec.left.ion}] = ${spec.cLeft.toFixed(2)} M`, solColL);
  drawConcTag(gR, `[${spec.right.ion}] = ${spec.cRight.toFixed(2)} M`, solColR);

  // Half-cell bench plaques below each beaker (darkened on light paper for >= 4.5:1 contrast)
  const lightPaper = luma(c.bgSurface) > 0.5;
  const drawPlaque = (cxP, role, proc, isAnode) => {
    const rawCol = spec.electronDir === 0 ? c.warning : isAnode ? c.s6 : c.good;
    const col = lightPaper ? darken(rawCol, 0.34) : rawCol;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = font(c, 800, 15, true);
    ctx.fillStyle = col;
    ctx.fillText(role, cxP, benchY + 6);
    ctx.font = font(c, 700, 14);
    ctx.fillStyle = c.label;
    ctx.fillText(proc, cxP, benchY + 28);
  };
  const plaqueOff = compact ? 16 : 32;
  drawPlaque(gL.cx - plaqueOff, spec.leftRole, spec.leftProcess, spec.electronDir > 0);
  drawPlaque(gR.cx + plaqueOff, spec.rightRole, spec.rightProcess, spec.electronDir < 0);

  // Cell notation centered cleanly between plaques (only when bench width clears both plaques)
  if (w >= 520) {
    ctx.font = font(c, 800, 14, true);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(spec.cellNotation, cx, benchY + 6);
  }

  ctx.restore();

  return { hits };
}
