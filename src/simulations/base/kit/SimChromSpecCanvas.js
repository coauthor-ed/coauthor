/**
 * SimChromSpecCanvas - Flagship Lab-Bench 2D Canvas renderer for Analytical
 * Chemistry & Bioseparation:
 * 1. Vertical Glass Column / His-Tag Affinity Chromatography with separating
 *    coloured bands, animated stopcock drips into vials, and live UV280 trace
 * 2. Beer-Lambert Spectrophotometer with lamp beam I0 -> variable-width glass
 *    cuvette -> attenuated beam I -> detector & live A vs c calibration graph
 * 3. Mass Spectrometry m/z stick spectrum with clickable peaks highlighting
 *    Base Peak (100%) vs Molecular Ion M+ and fragment inspector
 *
 * Strictly SimLook / SimGlass / SimAtom tokens; zero hex/rgb; ASCII-only.
 */
import { alpha, lighten, darken, mix, font, inkOn, rr, pill, drawCard, clamp01, sparkle, wrapText } from './SimLook.js';
import { glassBox, drawGlass, drawGlassLiquid, drawGlassBand, drawGlassFront } from './SimGlass.js';
import { drawBall } from './SimAtom.js';

const TAU = Math.PI * 2;

function toneOf(c, key, fallback) {
  return (key && c[key]) ? c[key] : fallback;
}

/** 1. Vertical Glass Chromatography Column + Collection Vials + UV280 Trace */
export function drawColumnElution(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const hits = [];

  ctx.save();

  // Retort stand rod & clamp on left side
  const standX = x + 36;
  const benchY = y + h - 22;
  ctx.fillStyle = alpha(c.stroke, 0.85);
  rr(ctx, standX - 4, y + 26, 8, benchY - (y + 26), 4);
  ctx.fill();
  rr(ctx, standX - 20, benchY - 8, 174, 12, 5);
  ctx.fillStyle = darken(c.stroke, 0.25);
  ctx.fill();

  // Column geometry
  const colW = 66;
  const colH = 220;
  const colX = x + 108;
  const colY = y + 36;
  const gCol = glassBox('cylinder', colX, colY, colW, colH, { wall: 4, r: 8 });

  // Clamp arm from retort stand to column
  rr(ctx, standX + 3, colY + 56, colX - (standX + 3) + 2, 10, 4);
  ctx.fillStyle = c.labelMuted;
  ctx.fill();
  rr(ctx, colX - 4, colY + 52, colW + 8, 18, 6);
  ctx.fillStyle = alpha(c.warning, 0.85);
  ctx.fill();

  // Buffer reservoir cap above column
  const bufCol = spec.imidazoleActive ? c.s4 : c.water;
  pill(ctx, c, spec.imidazoleActive ? '250 mM Imid.' : '20 mM Wash', colX + colW * 0.5, colY - 14, {
    variant: 'tint', tone: bufCol, size: 14, display: true,
  });

  // Draw glass column back wall & resin bed
  drawGlass(ctx, c, gCol);
  drawGlassLiquid(ctx, c, gCol, { level: 0.92, fill: mix(c.glass, c.bgSurface, 0.5), opacity: 0.42, front: false });

  // Porous Ni-NTA resin bead dots inside column
  ctx.fillStyle = alpha(c.labelMuted, 0.26);
  for (let ry = gCol.top + 16; ry < gCol.floor - 10; ry += 11) {
    for (let rx = gCol.inner.x + 6; rx < gCol.inner.x + gCol.inner.w - 4; rx += 10) {
      ctx.beginPath();
      ctx.arc(rx + ((ry % 22) ? 3 : 0), ry, 2, 0, TAU);
      ctx.fill();
    }
  }

  // Coloured separating elution bands inside glass cavity
  for (const b of spec.bands) {
    if (!b.inColumn) continue;
    const from = clamp01(1 - (b.yFrac + b.thickness * 0.5));
    const to = clamp01(1 - (b.yFrac - b.thickness * 0.5));
    const bCol = toneOf(c, b.tone, c.accent);
    drawGlassBand(ctx, c, gCol, { from, to, fill: bCol, opacity: 0.9, edge: 'soft' });

    // Right-side leader label
    const midY = gCol.floor - gCol.inner.h * ((from + to) * 0.5);
    const lx = colX + colW + 14;
    ctx.strokeStyle = alpha(bCol, 0.85);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(colX + colW + 2, midY);
    ctx.lineTo(lx + 10, midY);
    ctx.stroke();

    ctx.font = font(c, 800, 14, true);
    ctx.fillStyle = bCol;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const tag = b.bound ? `${b.short} (Bound)` : b.short;
    ctx.fillText(tag, lx + 12, midY);
  }
  drawGlassFront(ctx, c, gCol);

  // Stopcock nozzle beneath column
  const tipX = colX + colW * 0.5;
  const tipY = colY + colH;
  ctx.fillStyle = alpha(c.glass, 0.85);
  ctx.beginPath();
  ctx.moveTo(tipX - 9, tipY);
  ctx.lineTo(tipX + 9, tipY);
  ctx.lineTo(tipX + 3, tipY + 26);
  ctx.lineTo(tipX - 3, tipY + 26);
  ctx.closePath();
  ctx.fill();
  // Stopcock valve knob
  rr(ctx, tipX - 14, tipY + 8, 28, 7, 3);
  ctx.fillStyle = spec.dripActive ? c.good : c.warning;
  ctx.fill();

  // Animated falling droplets from stopcock into active collection vial
  if (spec.dripActive) {
    const dropCol = toneOf(c, spec.dripTone, c.water);
    for (let d = 0; d < 2; d++) {
      const ph = (t * 1.45 + d * 0.5) % 1;
      const dy = tipY + 28 + ph * 44;
      drawBall(ctx, c, tipX, dy, 4.2, dropCol, { sheen: true });
    }
  }

  // 3 Collection Vials on a sliding fraction rack (active vial centered under tipX)
  const vW = 46;
  const vH = 82;
  const vGap = 16;
  const rackShift = (1 - spec.activeVialIdx) * (vW + vGap);
  const rackBaseY = benchY - vH - 8;

  spec.vials.forEach((v, idx) => {
    const vx = tipX - vW * 0.5 + (idx - 1) * (vW + vGap) + rackShift;
    const gV = glassBox('tube', vx, rackBaseY, vW, vH, { wall: 3 });
    const vCol = toneOf(c, v.tone, c.accent);
    drawGlass(ctx, c, gV);
    if (v.fillFrac > 0.02) {
      drawGlassLiquid(ctx, c, gV, { level: v.fillFrac, fill: vCol, opacity: 0.82 });
    }
    ctx.font = font(c, 800, 14);
    ctx.fillStyle = idx === spec.activeVialIdx ? c.accent : c.labelMuted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(v.label, vx + vW * 0.5, rackBaseY + vH + 6);
    if (v.pure) {
      pill(ctx, c, 'PURE!', vx + vW * 0.5, rackBaseY - 16, { variant: 'tint', tone: c.good, size: 14, display: true });
    }
    hits.push({ kind: 'vial', idx, x: vx + vW * 0.5, y: rackBaseY + vH * 0.5, r: 28 });
  });

  // Right-side Live UV280 Chromatogram Panel
  const pX = x + 318;
  const pY = y + 14;
  const pW = w - 328;
  const pH = h - 28;
  drawCard(ctx, c, pX, pY, pW, pH, 1, { accent: c.accent });

  ctx.font = font(c, 800, 16, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('UV280 Chromatogram', pX + 16, pY + 18);

  const gX0 = pX + 26;
  const gY0 = pY + 64;
  const gW = pW - 44;
  const gH = pH - 184;

  // Axes
  ctx.strokeStyle = alpha(c.stroke, 0.8);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(gX0, gY0);
  ctx.lineTo(gX0, gY0 + gH);
  ctx.lineTo(gX0 + gW, gY0 + gH);
  ctx.stroke();

  // Imidazole step dashed marker at u = 0.72
  const imidX = gX0 + 0.72 * gW;
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = spec.imidazoleActive ? c.s4 : alpha(c.labelMuted, 0.5);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(imidX, gY0);
  ctx.lineTo(imidX, gY0 + gH);
  ctx.stroke();
  ctx.restore();
  ctx.font = font(c, 800, 14);
  ctx.fillStyle = spec.imidazoleActive ? c.s4 : c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('Imidazole', imidX, gY0 - 4);

  // Chromatogram trace plotted up to current eluteFrac
  ctx.beginPath();
  let started = false;
  for (const pt of spec.trace) {
    if (pt.u > spec.eluteFrac + 0.015) break;
    const px = gX0 + pt.u * gW;
    const py = gY0 + gH - pt.a280 * (gH - 10);
    if (!started) { ctx.moveTo(px, py); started = true; }
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Live scanning head dot
  const curPt = spec.trace.reduce((best, p) => Math.abs(p.u - spec.eluteFrac) < Math.abs(best.u - spec.eluteFrac) ? p : best, spec.trace[0]);
  drawBall(ctx, c, gX0 + curPt.u * gW, gY0 + gH - curPt.a280 * (gH - 10), 4.8, c.good, { sheen: true });

  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('Elution Volume (mL) \u2192', gX0 + gW * 0.5, gY0 + gH + 8);

  // Legend / status rows below graph
  const legY = gY0 + gH + 34;
  spec.bands.forEach((b, idx) => {
    const by = legY + idx * 24;
    const bCol = toneOf(c, b.tone, c.accent);
    drawBall(ctx, c, pX + 20, by + 7, 5, bCol, { sheen: false });
    ctx.font = font(c, 800, 14);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    const state = b.bound ? 'Bound Ni\u00b2\u207a' : b.elutedFrac >= 0.7 ? 'Collected!' : b.inColumn ? 'Migrating' : 'Eluted';
    ctx.fillText(`${b.short}: ${state}`, pX + 32, by);
  });

  ctx.restore();
  return { hits };
}

/** 2. Beer-Lambert Optical Spectrophotometer Bench */
export function drawBeerLambert(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const hits = [];

  ctx.save();

  const beamY = y + 158;
  const lampX = x + 12;
  const lampW = 88;
  const detX = x + 342;
  const detW = 88;

  // Optical rail bar
  rr(ctx, lampX + 10, beamY + 74, detX + detW - lampX - 20, 12, 5);
  ctx.fillStyle = alpha(c.stroke, 0.72);
  ctx.fill();

  // Dynamic cuvette width proportional to path length l (0.5 cm .. 2.5 cm)
  const cuvW = Math.round(46 + spec.l * 46);
  const cuvH = 128;
  const cuvCx = (lampX + lampW + detX) * 0.5;
  const cuvX = cuvCx - cuvW * 0.5;
  const cuvY = beamY - cuvH * 0.52;

  // Incident monochromatic light beam I0 (full intensity!)
  const beamCol = c.s3;
  const beamH = 26;
  const gInc = ctx.createLinearGradient(0, beamY - beamH, 0, beamY + beamH);
  gInc.addColorStop(0, alpha(beamCol, 0));
  gInc.addColorStop(0.5, alpha(beamCol, 0.58));
  gInc.addColorStop(1, alpha(beamCol, 0));
  ctx.fillStyle = gInc;
  ctx.fillRect(lampX + lampW, beamY - beamH, cuvX - (lampX + lampW) + 4, beamH * 2);

  // Core bright incident ray with travelling photon pulses
  ctx.fillStyle = alpha(lighten(beamCol, 0.25), 0.92);
  ctx.fillRect(lampX + lampW, beamY - 4, cuvX - (lampX + lampW) + 4, 8);
  for (let i = 0; i < 3; i++) {
    const px = lampX + lampW + (((t * 75 + i * 32) % Math.max(24, cuvX - (lampX + lampW))));
    drawBall(ctx, c, px, beamY, 3.2, lighten(beamCol, 0.4), { sheen: false });
  }

  // Transmitted attenuated beam I = I0 * 10^(-A)
  const tVis = Math.max(0.05, Math.pow(spec.T, 0.65));
  const gOut = ctx.createLinearGradient(0, beamY - beamH, 0, beamY + beamH);
  gOut.addColorStop(0, alpha(beamCol, 0));
  gOut.addColorStop(0.5, alpha(beamCol, 0.55 * tVis));
  gOut.addColorStop(1, alpha(beamCol, 0));
  ctx.fillStyle = gOut;
  ctx.fillRect(cuvX + cuvW - 2, beamY - beamH, detX - (cuvX + cuvW) + 6, beamH * 2);
  ctx.fillStyle = alpha(beamCol, 0.9 * tVis);
  ctx.fillRect(cuvX + cuvW - 2, beamY - 3.5, detX - (cuvX + cuvW) + 6, 7);

  // Lamp + Monochromator box
  drawCard(ctx, c, lampX, beamY - 46, lampW, 92, 1, { accent: c.warning });
  drawBall(ctx, c, lampX + lampW - 14, beamY, 10, c.s3, { sheen: true });
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Lamp', lampX + 34, beamY - 16);
  ctx.font = font(c, 800, 14);
  ctx.fillStyle = c.s3;
  ctx.fillText(`${spec.wavelengthNm}nm`, lampX + 36, beamY + 6);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText('I\u2080 100%', lampX + 42, beamY + 28);

  // Glass Cuvette via SimGlass with concentration-deepened purple/magenta solution
  const gCuv = glassBox('jar', cuvX, cuvY, cuvW, cuvH, { wall: 4, r: 5 });
  const liqAlpha = clamp01(0.18 + (spec.c / 2.0) * 0.78);
  drawGlass(ctx, c, gCuv);
  drawGlassLiquid(ctx, c, gCuv, { level: 0.84, fill: c.s4, opacity: liqAlpha, front: false });

  // Beam attenuation gradient inside the cuvette cavity
  const gIn = ctx.createLinearGradient(gCuv.inner.x, 0, gCuv.inner.x + gCuv.inner.w, 0);
  gIn.addColorStop(0, alpha(beamCol, 0.72));
  gIn.addColorStop(1, alpha(beamCol, 0.72 * tVis));
  ctx.fillStyle = gIn;
  ctx.fillRect(gCuv.inner.x, beamY - 6, gCuv.inner.w, 12);
  drawGlassFront(ctx, c, gCuv);

  // Path-length dimension bracket under cuvette
  const dimY = cuvY + cuvH + 22;
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(cuvX, dimY - 5); ctx.lineTo(cuvX, dimY + 5);
  ctx.moveTo(cuvX, dimY); ctx.lineTo(cuvX + cuvW, dimY);
  ctx.moveTo(cuvX + cuvW, dimY - 5); ctx.lineTo(cuvX + cuvW, dimY + 5);
  ctx.stroke();
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(`l = ${spec.l.toFixed(1)} cm`, cuvCx, dimY + 10);

  // Cuvette concentration badge above
  pill(ctx, c, `${spec.analyte}: ${spec.c.toFixed(2)} mM`, cuvCx, cuvY - 22, {
    variant: 'outline', tone: c.s4, size: 14, display: true,
  });

  // Photodiode Detector Housing
  drawCard(ctx, c, detX, beamY - 46, detW, 92, 1, { accent: c.accent });
  rr(ctx, detX + 4, beamY - 14, 10, 28, 3);
  ctx.fillStyle = alpha(beamCol, Math.max(0.2, tVis));
  ctx.fill();
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Detector', detX + 48, beamY - 12);
  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = c.good;
  ctx.fillText(`${spec.pctT.toFixed(0)}%T`, detX + 48, beamY + 14);

  // Bottom Digital Readout Strip (A = eps * c * l and %T)
  const rdX = x + 12;
  const rdY = y + h - 104;
  const rdW = 418;
  const rdH = 92;
  drawCard(ctx, c, rdX, rdY, rdW, rdH, 1, { accent: c.accent });

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = font(c, 800, 20, true);
  ctx.fillStyle = c.accent;
  ctx.fillText(`A = ${spec.A.toFixed(2)}`, rdX + 16, rdY + 18);
  ctx.fillStyle = c.good;
  ctx.fillText(`%T = ${spec.pctT.toFixed(1)}%`, rdX + 146, rdY + 18);
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.s4;
  ctx.fillText(`Abs ${spec.absorbedPct.toFixed(0)}%`, rdX + 318, rdY + 23);

  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(`A = \u03b5\u00b7c\u00b7l = ${spec.eps.toFixed(2)} \u00d7 ${spec.c.toFixed(2)} \u00d7 ${spec.l.toFixed(1)} = ${spec.A.toFixed(2)}`, rdX + 16, rdY + 56);

  // Right-side Live Calibration Line (A vs c)
  const gX = x + 442;
  const gY = y + 14;
  const gW = w - 454;
  const gH = h - 26;
  drawCard(ctx, c, gX, gY, gW, gH, 1, { accent: spec.linearRegime ? c.good : c.warning });

  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('Beer-Lambert Line', gX + gW * 0.5, gY + 16);

  const px0 = gX + 34;
  const py0 = gY + 48;
  const pw = gW - 48;
  const ph = gH - 120;
  ctx.strokeStyle = alpha(c.stroke, 0.85);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(px0, py0);
  ctx.lineTo(px0, py0 + ph);
  ctx.lineTo(px0 + pw, py0 + ph);
  ctx.stroke();

  // Straight calibration line A = eps * l * c (clamped at A = 3.0)
  ctx.beginPath();
  spec.curve.forEach((pt, idx) => {
    const cxP = px0 + (pt.c / 2.0) * pw;
    const cyP = py0 + ph - clamp01(pt.A / 3.0) * ph;
    if (idx === 0) ctx.moveTo(cxP, cyP);
    else ctx.lineTo(cxP, cyP);
  });
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Current operating point
  const curX = px0 + clamp01(spec.c / 2.0) * pw;
  const curY = py0 + ph - clamp01(spec.A / 3.0) * ph;
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = alpha(c.good, 0.7);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(px0, curY); ctx.lineTo(curX, curY); ctx.lineTo(curX, py0 + ph);
  ctx.stroke();
  ctx.restore();
  drawBall(ctx, c, curX, curY, 5.5, c.good, { sheen: true });

  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('c (mM)', px0 + pw * 0.5, py0 + ph + 8);
  ctx.fillText('A', px0 - 16, py0 + 2);

  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = spec.linearRegime ? c.good : c.warning;
  ctx.fillText(spec.linearRegime ? 'Linear (A \u2264 1.5)' : 'Saturated (>1.5)', gX + gW * 0.5, gY + gH - 28);

  ctx.restore();
  return { hits };
}

/** 3. Live 90-Degree Magnetic-Sector Mass Spectrometer + Painted m/z Spectrum */
export function drawMassSpec(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const hits = [];

  ctx.save();

  const bMin = spec.bFieldMin ?? 110;
  const bMax = spec.bFieldMax ?? 305;
  const bFieldMt = spec.bFieldMt ?? 178.2;
  const focusedMz = spec.focusedMz ?? (spec.selectedPeak ? spec.selectedPeak.mz : 31);
  const bNorm = clamp01((bFieldMt - bMin) / Math.max(1, bMax - bMin));
  const detSig = spec.detectorSignal ?? 0;
  const detPeak = spec.detectedPeak || null;
  const trajs = spec.beamTrajectories || [];

  // -- TOP-LEFT: 90-Degree Magnetic-Sector Mass Spectrometer Chamber ----------
  const chamX = x + 6;
  const chamY = y + 6;
  const chamW = 352;
  const chamH = 224;
  drawCard(ctx, c, chamX, chamY, chamW, chamH, 1, { accent: c.s5 });

  // Chamber title
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('90\u00b0 Magnetic Sector', chamX + 12, chamY + 13);

  // Geometry for 90-degree magnetic sector
  const arcCx = chamX + 172;
  const arcCy = chamY + 162;
  const R0 = 96;
  const R_in = 70;
  const R_out = 122;
  const entryY = arcCy - R0;

  // Ion Source Chamber (left of magnet entrance)
  const srcX = chamX + 10;
  const srcY = entryY - 34;
  const srcW = 112;
  const srcH = 68;
  rr(ctx, srcX, srcY, srcW, srcH, 9);
  ctx.fillStyle = mix(c.bgSurface, c.stroke, 0.14);
  ctx.fill();
  ctx.strokeStyle = alpha(c.accent, 0.65);
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Sample vapor inlet tube + animated vapor wisps
  rr(ctx, srcX - 4, entryY - 9, 14, 18, 3);
  ctx.fillStyle = c.stroke;
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    const ph = (t * 0.9 + i * 0.33) % 1;
    const vx = srcX + 12 + ph * 34;
    const vy = entryY + Math.sin(ph * TAU + i) * 5;
    drawBall(ctx, c, vx, vy, 2.5, alpha(c.s3, 0.8), { sheen: false });
  }

  // Electron Beam (70 eV e- vertical filament ionizing the vapor)
  const eBeamX = srcX + 56;
  ctx.save();
  ctx.strokeStyle = alpha(c.s1, 0.8);
  ctx.lineWidth = 2.2;
  ctx.setLineDash([3, 3]);
  ctx.lineDashOffset = -t * 28;
  ctx.beginPath();
  ctx.moveTo(eBeamX, srcY + 4);
  ctx.lineTo(eBeamX, srcY + srcH - 4);
  ctx.stroke();
  ctx.restore();

  // Ionization glow cloud where e- beam hits vapor
  const ionG = ctx.createRadialGradient(eBeamX, entryY, 2, eBeamX, entryY, 18);
  ionG.addColorStop(0, alpha(c.accent, 0.55));
  ionG.addColorStop(1, alpha(c.accent, 0));
  ctx.fillStyle = ionG;
  ctx.beginPath();
  ctx.arc(eBeamX, entryY, 18, 0, TAU);
  ctx.fill();

  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(spec.formula, srcX + srcW * 0.5, srcY + srcH + 6);

  // Accelerator Plates (+V / -V slits) leading into magnet
  const accX = srcX + srcW + 6;
  for (let p = 0; p < 2; p++) {
    const px = accX + p * 12;
    ctx.fillStyle = p === 0 ? c.s6 : c.s1;
    rr(ctx, px, entryY - 22, 4, 15, 2);
    ctx.fill();
    rr(ctx, px, entryY + 7, 4, 15, 2);
    ctx.fill();
  }

  // Horizontal vacuum flight duct from ion source into magnet entrance
  ctx.fillStyle = alpha(c.bgSurface, 0.55);
  ctx.fillRect(srcX + srcW, entryY - 12, arcCx - (srcX + srcW) + 2, 24);
  ctx.strokeStyle = alpha(c.stroke, 0.65);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(srcX + srcW, entryY - 12);
  ctx.lineTo(arcCx, entryY - 12);
  ctx.moveTo(srcX + srcW, entryY + 12);
  ctx.lineTo(arcCx, entryY + 12);
  ctx.stroke();

  // Horizontal mixed ion stream entering magnet
  ctx.strokeStyle = alpha(c.accent, 0.72);
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(eBeamX + 6, entryY);
  ctx.lineTo(arcCx, entryY);
  ctx.stroke();

  // Curved 90-Degree Magnetic Sector Pole Piece (annular quadrant -PI/2 -> 0)
  const magFill = mix(c.bgSurface, c.s5, 0.2 + bNorm * 0.32);
  ctx.beginPath();
  ctx.arc(arcCx, arcCy, R_out, -Math.PI / 2, 0, false);
  ctx.arc(arcCx, arcCy, R_in, 0, -Math.PI / 2, true);
  ctx.closePath();
  ctx.fillStyle = alpha(magFill, 0.88);
  ctx.fill();
  ctx.strokeStyle = mix(c.stroke, c.s5, 0.4 + bNorm * 0.45);
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Magnetic field B markers (crosses = B field into page) scaling in brightness with B
  const crossAlpha = 0.25 + bNorm * 0.55;
  ctx.strokeStyle = alpha(c.s5, crossAlpha);
  ctx.lineWidth = 1.3;
  for (const rad of [R_in + 12, R_out - 12]) {
    for (let i = 0; i < 4; i++) {
      const ang = -Math.PI / 2 + (i + 0.5) * (Math.PI / 8);
      const bx = arcCx + Math.cos(ang) * rad;
      const by = arcCy + Math.sin(ang) * rad;
      ctx.beginPath();
      ctx.moveTo(bx - 3, by - 3); ctx.lineTo(bx + 3, by + 3);
      ctx.moveTo(bx + 3, by - 3); ctx.lineTo(bx - 3, by + 3);
      ctx.stroke();
    }
  }

  // Reference center radius R0 dashed path
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = alpha(c.labelMuted, 0.32);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(arcCx, arcCy, R0, -Math.PI / 2, 0, false);
  ctx.stroke();
  ctx.restore();

  // B-field label inside inner curve
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.s5ink || c.s5;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`B = ${bFieldMt.toFixed(0)} mT`, arcCx + 12, arcCy - 24);

  // Draw all ion beam trajectories (non-focused first, focused on top)
  const ordered = [...trajs].sort((a, b) => (a.isFocused ? 1 : 0) - (b.isFocused ? 1 : 0));
  let labeledInner = false;
  let labeledOuter = false;

  for (const tr of ordered) {
    const R = Math.max(26, Math.min(270, R0 * tr.radiusRatio));
    const cxI = arcCx;
    const cyI = arcCy - R0 + R;

    let endA = 0;
    let wallHit = false;
    if (!tr.isFocused) {
      const targetR = R < R0 ? R_in : R_out;
      const denom = 2 * R * (R - R0);
      if (Math.abs(denom) > 1e-4) {
        const sinA = (targetR * targetR - R * R - (R - R0) * (R - R0)) / denom;
        if (sinA >= -1 && sinA <= 0) {
          endA = Math.asin(sinA);
          wallHit = true;
        }
      }
    }

    const col = tr.isFocused
      ? (tr.isBase && tr.isMolecularIon ? c.good : tr.isBase ? c.accent : tr.isMolecularIon ? c.s4 : c.good)
      : (tr.outcome === 'inner-wall' ? c.s2 : c.s4);

    if (tr.isFocused) {
      // Glowing focused ion beam through center radius into Faraday Cup
      ctx.strokeStyle = alpha(col, 0.32);
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cxI, cyI, R, -Math.PI / 2, 0, false);
      ctx.lineTo(arcCx + R0, chamY + 174);
      ctx.stroke();

      ctx.strokeStyle = lighten(col, 0.2);
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(cxI, cyI, R, -Math.PI / 2, 0, false);
      ctx.lineTo(arcCx + R0, chamY + 174);
      ctx.stroke();

      // Animated ion pulses streaming along focused arc into Faraday Cup
      for (let k = 0; k < 4; k++) {
        const u = (t * 0.95 + k * 0.25) % 1;
        let px;
        let py;
        if (u < 0.78) {
          const ang = -Math.PI / 2 + (u / 0.78) * (Math.PI / 2);
          px = cxI + Math.cos(ang) * R;
          py = cyI + Math.sin(ang) * R;
        } else {
          const v = (u - 0.78) / 0.22;
          px = arcCx + R0;
          py = arcCy + v * (chamY + 174 - arcCy);
        }
        drawBall(ctx, c, px, py, 3.6, lighten(col, 0.28), { sheen: true });
      }
    } else {
      ctx.strokeStyle = alpha(col, tr.isBase || tr.isMolecularIon ? 0.52 : 0.28);
      ctx.lineWidth = tr.isBase || tr.isMolecularIon ? 2.1 : 1.3;
      ctx.beginPath();
      ctx.arc(cxI, cyI, R, -Math.PI / 2, endA, false);
      ctx.stroke();

      const hx = cxI + Math.cos(endA) * R;
      const hy = cyI + Math.sin(endA) * R;
      if (wallHit) {
        drawBall(ctx, c, hx, hy, 2.6, alpha(col, 0.85), { sheen: false });
      }
    }
  }

  // Collector Slit Baffle Plates + Faraday Cup Detector at (arcCx + R0, arcCy)
  const detCx = arcCx + R0;
  const slitY = arcCy + 2;
  ctx.fillStyle = c.stroke;
  rr(ctx, detCx - 28, slitY, 21, 5, 2);
  ctx.fill();
  rr(ctx, detCx + 7, slitY, 21, 5, 2);
  ctx.fill();

  // Faraday Cup housing
  const cupX = detCx - 17;
  const cupY = slitY + 7;
  const cupW = 34;
  const cupH = 30;
  const detCol = detPeak
    ? (detPeak.isBase && detPeak.isMolecularIon ? c.good : detPeak.isBase ? c.accent : detPeak.isMolecularIon ? c.s4 : c.good)
    : c.stroke;

  rr(ctx, cupX, cupY, cupW, cupH, 6);
  ctx.fillStyle = c.bgSurface;
  ctx.fill();
  ctx.strokeStyle = detSig > 5 ? detCol : c.stroke;
  ctx.lineWidth = detSig > 5 ? 2.4 : 1.6;
  ctx.stroke();

  // Detector plasma glow when an ion beam enters the Faraday Cup
  if (detSig > 4) {
    const glowR = 14 + (detSig / 100) * 14;
    const dg = ctx.createRadialGradient(detCx, cupY + 15, 2, detCx, cupY + 15, glowR);
    dg.addColorStop(0, alpha(lighten(detCol, 0.3), 0.85));
    dg.addColorStop(1, alpha(detCol, 0));
    ctx.fillStyle = dg;
    ctx.beginPath();
    ctx.arc(detCx, cupY + 15, glowR, 0, TAU);
    ctx.fill();
  }

  // Electric sparks when hitting the 100% Base Peak!
  if (detPeak && detPeak.isBase) {
    const pulse = 0.72 + 0.28 * Math.sin(t * 9);
    sparkle(ctx, detCx - 13, cupY + 6, 6.5 * pulse, c.warning);
    sparkle(ctx, detCx + 14, cupY + 10, 5.5 * pulse, lighten(c.accent, 0.3));
    sparkle(ctx, detCx + 4, cupY + 24, 5 * pulse, c.good);
  }

  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = detSig > 5 ? detCol : c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(detSig > 5 ? `${Math.round(detSig)}%` : '0%', detCx, cupY + 16);

  ctx.font = font(c, 800, 14);
  ctx.fillStyle = detSig > 5 ? detCol : c.labelMuted;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(detPeak ? `Hit m/z ${detPeak.mz}` : 'Faraday Cup', cupX - 8, cupY + 16);

  // -- TOP-RIGHT: Interactive Magnet Sweep Knob + Live Fragment Inspector -----
  const panX = chamX + chamW + 10;
  const panY = chamY;
  const panW = w - (panX - x) - 6;
  const knobCardH = 104;

  // Sub-card 1: Rotary Magnet Knob + Signal Gauge
  drawCard(ctx, c, panX, panY, panW, knobCardH, 1, { accent: c.s5 });

  const knobCx = panX + 46;
  const knobCy = panY + 50;
  const knobR = 26;
  const aStart = Math.PI * 0.78;
  const aSpan = Math.PI * 1.44;
  const aCur = aStart + bNorm * aSpan;

  // Track arc
  ctx.strokeStyle = alpha(c.stroke, 0.45);
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(knobCx, knobCy, knobR + 6, aStart, aStart + aSpan);
  ctx.stroke();

  // Active B-field arc
  ctx.strokeStyle = c.s5;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(knobCx, knobCy, knobR + 6, aStart, aCur);
  ctx.stroke();

  // Knob body + pointer notch
  drawBall(ctx, c, knobCx, knobCy, knobR - 3, c.bgSurface, { sheen: true });
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(knobCx + Math.cos(aCur) * 6, knobCy + Math.sin(aCur) * 6);
  ctx.lineTo(knobCx + Math.cos(aCur) * (knobR - 6), knobCy + Math.sin(aCur) * (knobR - 6));
  ctx.stroke();
  drawBall(ctx, c, knobCx, knobCy, 5, c.s5, { sheen: true });

  ctx.font = font(c, 800, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('Turn B', knobCx, panY + knobCardH - 4);
  hits.push({ kind: 'magnet-knob', x: knobCx, y: knobCy, r: 36, minB: bMin, maxB: bMax });

  // Readout numbers to the right of the knob
  const rx = panX + 90;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = font(c, 800, 18, true);
  ctx.fillStyle = c.label;
  ctx.fillText(`B = ${bFieldMt.toFixed(1)} mT`, rx, panY + 14);

  ctx.font = font(c, 800, 14);
  ctx.fillStyle = detPeak ? detCol : c.labelMuted;
  ctx.fillText(`m/z: ${focusedMz.toFixed(1)}`, rx, panY + 40);

  // Live detector current bar
  const barW = panW - 102;
  const barY = panY + 62;
  rr(ctx, rx, barY, barW, 12, 6);
  ctx.fillStyle = alpha(c.stroke, 0.35);
  ctx.fill();
  if (detSig > 1) {
    rr(ctx, rx, barY, Math.max(8, barW * (detSig / 100)), 12, 6);
    ctx.fillStyle = detCol;
    ctx.fill();
  }
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(`Signal: ${detSig.toFixed(0)}%`, rx, barY + 18);

  // Sub-card 2: Live Fragment Inspector Card
  const infY = panY + knobCardH + 8;
  const infH = chamH - knobCardH - 8;
  const spk = detPeak || spec.selectedPeak;
  const infCol = detPeak ? detCol : c.stroke;

  drawCard(ctx, c, panX, infY, panW, infH, 1, { accent: infCol });

  if (detPeak) {
    const tagTxt = detPeak.isBase && detPeak.isMolecularIon
      ? 'M+ & Base'
      : detPeak.isBase
        ? 'Base 100%'
        : detPeak.isMolecularIon
          ? 'M+ Ion'
          : `${detPeak.rel}% Peak`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = font(c, 800, 15, true);
    ctx.fillStyle = detCol;
    ctx.fillText(`m/z ${detPeak.mz} \u00b7 ${tagTxt}`, panX + 12, infY + 14);

    ctx.font = font(c, 800, 15, true);
    ctx.fillStyle = c.label;
    ctx.fillText(`${detPeak.ion}`, panX + 12, infY + 38);
    ctx.font = font(c, 700, 14);
    ctx.fillStyle = c.warning;
    ctx.textAlign = 'right';
    ctx.fillText(`-${detPeak.neutralLoss} Da`, panX + panW - 12, infY + 38);

    ctx.font = font(c, 700, 14);
    ctx.fillStyle = c.labelMuted;
    wrapText(ctx, detPeak.note, panX + 12, infY + 60, panW - 24, { lineH: 18, maxLines: 2 });
  } else {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = font(c, 800, 15, true);
    ctx.fillStyle = c.warning;
    ctx.fillText('Off-Peak (No Ion Hit)', panX + 12, infY + 16);
    ctx.font = font(c, 700, 14);
    ctx.fillStyle = c.label;
    wrapText(
      ctx,
      `Nearest: m/z ${spk.mz} (${spk.ion}) at ${spk.bFieldMt} mT.`,
      panX + 12,
      infY + 40,
      panW - 24,
      { lineH: 18, maxLines: 2 },
    );
    ctx.font = font(c, 700, 14);
    ctx.fillStyle = c.labelMuted;
    ctx.fillText(`M+ ${spec.molecularIonPeak.mz}  \u00b7  Base ${spec.basePeak.mz}`, panX + 12, infY + infH - 24);
  }

  // -- BOTTOM HALF: Live Painted m/z Stick Spectrum ---------------------------
  const pX = x + 6;
  const pY = chamY + chamH + 8;
  const pW = w - 12;
  const pH = h - (pY - y) - 4;

  drawCard(ctx, c, pX, pY, pW, pH, 1, { accent: c.accent });

  const axX = pX + 52;
  const axY = pY + 36;
  const axW = pW - 68;
  const axH = pH - 76;

  // Molecule header & drag hint
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = c.label;
  ctx.fillText(`${spec.name} (${spec.formula}) \u00b7 MW ${spec.mw}`, pX + 14, pY + 12);
  ctx.textAlign = 'right';
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText('Click or drag peaks', pX + pW - 14, pY + 13);

  // Horizontal gridlines (0, 50, 100%)
  ctx.font = font(c, 700, 14);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const pct of [0, 50, 100]) {
    const gy = axY + axH - (pct / 100) * axH;
    ctx.strokeStyle = alpha(c.stroke, pct === 0 ? 0.85 : 0.24);
    ctx.lineWidth = pct === 0 ? 1.6 : 1;
    ctx.beginPath();
    ctx.moveTo(axX, gy);
    ctx.lineTo(axX + axW, gy);
    ctx.stroke();
    ctx.fillStyle = c.labelMuted;
    ctx.fillText(`${pct}%`, axX - 6, gy);
  }

  // Y axis
  ctx.strokeStyle = alpha(c.stroke, 0.85);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(axX, axY);
  ctx.lineTo(axX, axY + axH);
  ctx.stroke();

  // X-axis m/z ticks every 10
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let mz = 10; mz <= spec.maxMz; mz += 10) {
    const tx = axX + (mz / spec.maxMz) * axW;
    ctx.strokeStyle = alpha(c.stroke, 0.6);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(tx, axY + axH);
    ctx.lineTo(tx, axY + axH + 4);
    ctx.stroke();
    ctx.fillStyle = c.labelMuted;
    ctx.fillText(String(mz), tx, axY + axH + 6);
  }
  ctx.font = font(c, 800, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText('m/z', axX + axW + 10, axY + axH + 6);

  // Live B-sweep scanner cursor line across the spectrum
  const curX = axX + clamp01(focusedMz / spec.maxMz) * axW;
  ctx.fillStyle = alpha(detPeak ? detCol : c.s5, 0.14);
  ctx.fillRect(curX - 8, axY, 16, axH);
  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = detPeak ? detCol : lighten(c.s5, 0.15);
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(curX, axY - 4);
  ctx.lineTo(curX, axY + axH);
  ctx.stroke();
  ctx.restore();

  // Stick peaks with clickable hitboxes
  spec.peaks.forEach((pk, idx) => {
    const px = axX + (pk.mz / spec.maxMz) * axW;
    const py = axY + axH - (pk.rel / 100) * axH;
    const isHit = !!(detPeak && detPeak.mz === pk.mz);
    const col = pk.isBase && pk.isMolecularIon
      ? c.good
      : pk.isBase
        ? c.accent
        : pk.isMolecularIon
          ? c.s4
          : c.s2;

    if (isHit) {
      ctx.fillStyle = alpha(col, 0.22);
      rr(ctx, px - 9, py - 6, 18, axY + axH - py + 6, 5);
      ctx.fill();
    }

    ctx.strokeStyle = isHit ? lighten(col, 0.15) : alpha(col, 0.88);
    ctx.lineWidth = isHit ? 4.8 : 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px, axY + axH);
    ctx.lineTo(px, py);
    ctx.stroke();

    drawBall(ctx, c, px, py, isHit ? 4.8 : 3.2, col, { sheen: isHit });

    // Avoid label collision for adjacent m/z pairs
    const prev = idx > 0 ? spec.peaks[idx - 1] : null;
    const next = idx < spec.peaks.length - 1 ? spec.peaks[idx + 1] : null;
    let lblDx = 0;
    let lblDy = -12;
    if (prev && pk.mz - prev.mz <= 2 && Math.abs(pk.rel - prev.rel) < 28) lblDx = 12;
    if (next && next.mz - pk.mz <= 2 && Math.abs(pk.rel - next.rel) < 28) lblDx = -12;

    const showLbl = isHit || pk.isBase || pk.isMolecularIon || pk.rel >= 22;
    if (showLbl) {
      ctx.font = font(c, 800, isHit ? 15 : 14, true);
      ctx.fillStyle = col;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      const roleTag = pk.isBase && pk.isMolecularIon
        ? `${pk.mz} M+`
        : pk.isBase
          ? `${pk.mz} Base`
          : pk.isMolecularIon
            ? `${pk.mz} M+`
            : String(pk.mz);
      ctx.fillText(roleTag, px + lblDx, Math.max(axY + 14, py + lblDy));
    }

    hits.push({
      kind: 'peak',
      mz: pk.mz,
      bFieldMt: pk.bFieldMt,
      x: px,
      y: (py + axY + axH) * 0.5,
      r: 18,
      topY: py,
      botY: axY + axH,
    });
  });

  // Full spectrum drag hitbox
  hits.push({ kind: 'spectrum-drag', x: axX, y: axY - 12, w: axW, h: axH + 28, maxMz: spec.maxMz });

  ctx.restore();
  return { hits };
}

/** Unified dispatcher */
export function drawChromSpec(ctx, c, spec, rect, o = {}) {
  if (spec.kind === 'column') return drawColumnElution(ctx, c, spec, rect, o);
  if (spec.kind === 'beer-lambert') return drawBeerLambert(ctx, c, spec, rect, o);
  return drawMassSpec(ctx, c, spec, rect, o);
}
