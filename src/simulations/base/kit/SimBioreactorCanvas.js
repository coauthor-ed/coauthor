/**
 * SimBioreactorCanvas.js - Flagship 4-layer Quill Canvas2D Bioreactor & Fermentation renderers:
 * - drawBioreactorVessel: live cutaway Stirred-Tank (spinning flat-blade Rushton impeller
 *   + side baffles + swirling broth) vs Sparged Air-Lift (central cylindrical draft-tube
 *   buoyant loop), rising O2 sparger bubble plumes, cooling jacket, pH/temp probe rods,
 *   and mounted telemetry gauges
 * - drawMonodKinetics: dual-axis batch fermentation growth chart (0..24 h) with shaded
 *   Lag / Exponential (Log) / Stationary phase bands, sigmoidal [X] Biomass, depleting
 *   [S] Glucose, dissolved [O2] trace, and interactive draggable time scrubber
 *
 * Strictly SimLook / SimAtom tokens; zero hardcoded hex/rgb; 100% ASCII.
 */
import {
  alpha, lighten, darken, font, rr, mix, pill, drawCard,
} from './SimLook.js';
import { drawBall } from './SimAtom.js';

const TAU = Math.PI * 2;

function drawCurvedArrow(ctx, x, y, dx, dy, col) {
  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + dx, y + dy);
  ctx.stroke();
  const ang = Math.atan2(dy, dx);
  ctx.translate(x + dx, y + dy);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(5, 0);
  ctx.lineTo(-5, -4);
  ctx.lineTo(-5, 4);
  ctx.closePath();
  ctx.fillStyle = col;
  ctx.fill();
  ctx.restore();
}

/** Beat 0: Live Cutaway Stirred-Tank vs Sparged Air-Lift Bioreactor renderer. */
export function drawBioreactorVessel(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const hits = [];

  ctx.save();

  const isStirred = spec.reactorType === 'stirred-tank';
  const tankW = 240;
  const tankH = 294;
  const tankX = x + 104;
  const tankY = y + 66;
  const tankCx = tankX + tankW * 0.5;
  const liqTop = tankY + 48;
  const liqBot = tankY + tankH - 14;
  const liqH = liqBot - liqTop;

  // 1. Outer Thermal Cooling Jacket (left & right sleeves with flowing coolant ticks)
  ctx.save();
  for (const side of [-1, 1]) {
    const jx = side < 0 ? tankX - 20 : tankX + tankW + 2;
    rr(ctx, jx, tankY + 38, 18, tankH - 54, 8);
    ctx.fillStyle = alpha(c.water, 0.34);
    ctx.fill();
    ctx.strokeStyle = c.water;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    // Moving coolant beads inside jacket
    for (let k = 0; k < 4; k++) {
      const p = ((t * 0.65 + k * 0.25) % 1);
      const ky = side < 0 ? (tankY + tankH - 22) - p * (tankH - 72) : (tankY + 46) + p * (tankH - 72);
      drawBall(ctx, c, jx + 9, ky, 3.5, c.water, { sheen: false });
    }
  }
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.water;
  ctx.textAlign = 'center';
  ctx.fillText('Cooling', tankX - 52, tankY + 136);
  ctx.fillText('Jacket', tankX - 52, tankY + 154);
  ctx.restore();

  // 2. Borosilicate Vessel Shell & Culture Broth (turbidity shifts with Biomass [X])
  ctx.save();
  rr(ctx, tankX, tankY, tankW, tankH, 28);
  ctx.fillStyle = alpha(c.bgSurface, 0.9);
  ctx.fill();

  // Clip inside vessel for liquid broth, bubbles, impeller/draft-tube
  ctx.save();
  rr(ctx, tankX + 4, tankY + 4, tankW - 8, tankH - 8, 24);
  ctx.clip();

  const bioFrac = Math.min(1, spec.current.X / 11);
  const brothCol = mix(c.s1, c.good, 0.25 + bioFrac * 0.65);
  const brothGrad = ctx.createLinearGradient(0, liqTop, 0, liqBot);
  brothGrad.addColorStop(0, alpha(brothCol, 0.28 + bioFrac * 0.24));
  brothGrad.addColorStop(1, alpha(darken(brothCol, 0.25), 0.44 + bioFrac * 0.24));
  ctx.fillStyle = brothGrad;

  // Wavy agitated broth meniscus
  const waveAmp = isStirred ? 2.5 + (spec.rpm / 600) * 6 : 2.5 + spec.aerationVvm * 2.5;
  ctx.beginPath();
  ctx.moveTo(tankX, liqBot + 20);
  ctx.lineTo(tankX, liqTop);
  for (let wx = tankX; wx <= tankX + tankW; wx += 8) {
    const wy = liqTop + Math.sin((wx - tankX) * 0.055 + t * (isStirred ? 5 : 3.5)) * waveAmp;
    ctx.lineTo(wx, wy);
  }
  ctx.lineTo(tankX + tankW, liqBot + 20);
  ctx.closePath();
  ctx.fill();

  // 3. Internal Mixing Mechanics: Stirred-Tank vs Sparged Air-Lift!
  if (isStirred) {
    // 4 Side Baffles (2 visible cutaway walls)
    ctx.fillStyle = alpha(c.stroke, 0.85);
    ctx.fillRect(tankX + 6, liqTop + 14, 10, liqH - 28);
    ctx.fillRect(tankX + tankW - 16, liqTop + 14, 10, liqH - 28);

    // Central Stainless Impeller Shaft
    ctx.fillStyle = c.labelMuted;
    ctx.fillRect(tankCx - 4, tankY - 8, 8, tankH - 42);

    // 2 Spinning Flat-Blade Rushton Turbine Impellers!
    const spinPhase = t * Math.max(0.4, spec.impellerSpeed * 3.8);
    for (const iy of [liqTop + liqH * 0.36, liqTop + liqH * 0.72]) {
      const bladeSpan = 22 + Math.abs(Math.cos(spinPhase)) * 42;
      // Central hub
      rr(ctx, tankCx - 12, iy - 7, 24, 14, 5);
      ctx.fillStyle = c.warning;
      ctx.fill();
      // Left & right flat paddles foreshortening as they rotate
      rr(ctx, tankCx - bladeSpan - 12, iy - 12, bladeSpan, 24, 4);
      ctx.fillStyle = darken(c.labelMuted, 0.1);
      ctx.fill();
      ctx.strokeStyle = c.bgDeep;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      rr(ctx, tankCx + 12, iy - 12, bladeSpan, 24, 4);
      ctx.fillStyle = lighten(c.labelMuted, 0.1);
      ctx.fill();
      ctx.stroke();

      // Radial vortex flow arrows
      drawCurvedArrow(ctx, tankCx - 74, iy - 22, 16, -12, alpha(c.accent, 0.78));
      drawCurvedArrow(ctx, tankCx + 58, iy - 22, -16, -12, alpha(c.accent, 0.78));
    }
  } else {
    // Sparged Air-Lift Central Cylindrical Draft Tube!
    const tubeW = 92;
    const tubeX = tankCx - tubeW * 0.5;
    const tubeY = liqTop + 26;
    const tubeH = liqH - 58;
    ctx.fillStyle = alpha(c.accent, 0.14);
    ctx.fillRect(tubeX, tubeY, tubeW, tubeH);
    // Left & right draft-tube walls
    ctx.fillStyle = c.accent;
    ctx.fillRect(tubeX - 5, tubeY, 6, tubeH);
    ctx.fillRect(tubeX + tubeW - 1, tubeY, 6, tubeH);

    ctx.font = font(c, 800, 14, true);
    ctx.fillStyle = c.accent;
    ctx.textAlign = 'center';
    ctx.fillText('Riser', tankCx, tubeY + 18);
    ctx.fillText('Tube', tankCx, tubeY + 35);

    // Upward riser arrows inside draft tube & downward downcomer arrows outside!
    drawCurvedArrow(ctx, tankCx, tubeY + tubeH - 22, 0, -28, c.good);
    drawCurvedArrow(ctx, tankX + 34, tubeY + 34, 0, 34, c.warning);
    drawCurvedArrow(ctx, tankX + tankW - 34, tubeY + 34, 0, 34, c.warning);
  }

  // 4. Bottom Ring Sparger & Rising O2 Bubble Plumes!
  const spargY = liqBot - 10;
  rr(ctx, tankCx - 44, spargY - 4, 88, 8, 4);
  ctx.fillStyle = c.warning;
  ctx.fill();

  const nBubbles = Math.max(8, Math.round(spec.aerationVvm * 16));
  const bubbleSpeed = 0.25 + spec.aerationVvm * 0.28;
  for (let b = 0; b < nBubbles; b++) {
    const prog = ((t * bubbleSpeed + b / nBubbles) % 1);
    const by = spargY - prog * (liqH - 14);
    let bx;
    if (isStirred) {
      const spread = 24 + prog * 82;
      bx = tankCx + Math.sin(b * 3.7 + prog * 5 + t * 2) * spread;
    } else {
      // Confined buoyant plume rising cleanly inside central draft tube!
      bx = tankCx + Math.sin(b * 2.9 + prog * 6) * 32;
    }
    const br = 2.6 + (b % 3) * 1.1;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, TAU);
    ctx.fillStyle = alpha(c.glass, 0.72);
    ctx.fill();
    ctx.strokeStyle = alpha(c.accent, 0.85);
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // 5. Submerged pH & Temp Sensor Probes dipping from top lid
  const pHProbeX = tankX + 46;
  const tempProbeX = tankX + tankW - 46;
  ctx.strokeStyle = c.s4;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(pHProbeX, tankY);
  ctx.lineTo(pHProbeX, liqTop + 90);
  ctx.stroke();
  drawBall(ctx, c, pHProbeX, liqTop + 92, 5, c.s4, { sheen: true });

  ctx.strokeStyle = c.s6;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(tempProbeX, tankY);
  ctx.lineTo(tempProbeX, liqTop + 82);
  ctx.stroke();
  drawBall(ctx, c, tempProbeX, liqTop + 84, 5, c.s6, { sheen: true });

  ctx.restore(); // end vessel interior clip

  // Vessel outer glass rim + specular highlight
  rr(ctx, tankX, tankY, tankW, tankH, 28);
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // Top Motor Drive Head (only on Stirred-Tank) or Exhaust Vent (Air-Lift)
  if (isStirred) {
    drawCard(ctx, c, tankCx - 54, tankY - 52, 108, 48, 1, { accent: c.accent });
    ctx.font = font(c, 800, 14, true);
    ctx.fillStyle = c.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('MOTOR', tankCx, tankY - 42);
    ctx.fillStyle = c.label;
    ctx.fillText(`${spec.rpm} RPM`, tankCx, tankY - 24);
  } else {
    pill(ctx, c, 'No Impeller', tankCx, tankY - 22, { variant: 'tint', tone: c.good, size: 14, display: true });
  }

  // Bottom sterile air sparger inlet pipe
  ctx.strokeStyle = c.warning;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(tankCx, tankY + tankH);
  ctx.lineTo(tankCx, tankY + tankH + 22);
  ctx.lineTo(tankCx - 66, tankY + tankH + 22);
  ctx.stroke();
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`O\u2082 Sparger (${spec.aerationVvm} vvm)`, tankCx + 10, tankY + tankH + 22);

  // 6. Right-Side Mounted Bioprocess Control Panel Card
  const pW = 256;
  const pX = x + w - pW - 6;
  const pY = y + 10;
  const pH = h - 20;
  drawCard(ctx, c, pX, pY, pW, pH, 1, { accent: c.accent });

  ctx.font = font(c, 800, 16, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('Bioprocess Telemetry', pX + 16, pY + 18);

  const metrics = [
    { lbl: 'Dissolved O\u2082', val: `${Math.round(spec.current.O2)}%`, frac: spec.current.O2 / 100, col: spec.current.O2 >= 60 ? c.good : c.s6 },
    { lbl: 'kLa Transfer', val: `${spec.kLa} /h`, frac: Math.min(1, spec.kLa / 3.2), col: c.accent },
    { lbl: 'Biomass [X]', val: `${spec.current.X.toFixed(1)} g/L`, frac: Math.min(1, spec.current.X / 12), col: c.s3 },
    { lbl: 'Temp', val: `${spec.tempC}\u00b0C`, frac: (spec.tempC - 20) / 30, col: c.s6 },
    { lbl: 'Broth pH', val: `pH ${spec.pH}`, frac: (spec.pH - 4) / 6, col: c.s4 },
  ];

  metrics.forEach((m, i) => {
    const my = pY + 54 + i * 56;
    ctx.font = font(c, 700, 14);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(m.lbl, pX + 16, my);
    ctx.font = font(c, 800, 14, true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'right';
    ctx.fillText(m.val, pX + pW - 16, my);

    // Progress bar
    const bx = pX + 16;
    const bw = pW - 32;
    rr(ctx, bx, my + 22, bw, 11, 5);
    ctx.fillStyle = alpha(c.stroke, 0.25);
    ctx.fill();
    rr(ctx, bx, my + 22, Math.max(8, bw * Math.max(0.04, Math.min(1, m.frac))), 11, 5);
    ctx.fillStyle = m.col;
    ctx.fill();
  });

  // Shear badge at bottom of panel
  const shearCol = isStirred && spec.rpm > 450 ? c.s6 : c.good;
  pill(ctx, c, spec.shearLevel, pX + pW * 0.5, pY + pH - 28, { variant: 'tint', tone: shearCol, size: 14, display: true });

  ctx.restore();
  return { hits };
}

/** Beat 1: Coupled Monod Batch Fermentation Kinetics (0..24 h) renderer. */
export function drawMonodKinetics(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const kin = spec.kinetics;
  const series = kin.series || [];
  const hits = [];

  ctx.save();
  drawCard(ctx, c, x + 6, y + 6, w - 12, h - 12, 1, { accent: c.good });

  const plotX = x + 52;
  const plotY = y + 58;
  const plotW = w - 114;
  const plotH = h - 134;
  const baseY = plotY + plotH;

  // Map data coordinates -> canvas
  const mapX = (hr) => plotX + (hr / kin.durationH) * plotW;
  const mapYConc = (val) => baseY - (Math.min(22, val) / 22) * plotH;
  const mapYO2 = (val) => baseY - (Math.min(100, val) / 100) * plotH;

  // 1. Shaded Phase Background Zones (Lag / Exponential Log / Stationary)
  const xLagEnd = mapX(kin.logStartH);
  const xStatStart = mapX(kin.stationaryStartH);

  ctx.fillStyle = alpha(c.s5, 0.12);
  ctx.fillRect(plotX, plotY, Math.max(0, xLagEnd - plotX), plotH);
  ctx.fillStyle = alpha(c.good, 0.11);
  ctx.fillRect(xLagEnd, plotY, Math.max(0, xStatStart - xLagEnd), plotH);
  ctx.fillStyle = alpha(c.warning, 0.12);
  ctx.fillRect(xStatStart, plotY, Math.max(0, plotX + plotW - xStatStart), plotH);

  // Phase zone headers at top of plot
  ctx.font = font(c, 800, 14, true);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = c.s5;
  ctx.fillText('LAG', (plotX + xLagEnd) * 0.5, plotY + 8);
  ctx.fillStyle = c.good;
  ctx.fillText('LOG PHASE', (xLagEnd + xStatStart) * 0.5, plotY + 8);
  if (plotX + plotW - xStatStart > 64) {
    ctx.fillStyle = c.warning;
    ctx.fillText('STATIONARY', (xStatStart + plotX + plotW) * 0.5, plotY + 8);
  }

  // Horizontal gridlines + Y-axis labels (Left: g/L, Right: O2 %)
  ctx.strokeStyle = alpha(c.stroke, 0.35);
  ctx.lineWidth = 1;
  for (let g = 0; g <= 4; g++) {
    const gy = baseY - (g / 4) * plotH;
    ctx.beginPath();
    ctx.moveTo(plotX, gy);
    ctx.lineTo(plotX + plotW, gy);
    ctx.stroke();

    ctx.font = font(c, 700, 14);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round((g / 4) * 22)}`, plotX - 8, gy);
    ctx.textAlign = 'left';
    ctx.fillStyle = c.warning;
    ctx.fillText(`${g * 25}%`, plotX + plotW + 6, gy);
  }

  // X-axis hour ticks (0..24 h)
  for (let hr = 0; hr <= 24; hr += 4) {
    const hx = mapX(hr);
    ctx.font = font(c, 700, 14);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`${hr}h`, hx, baseY + 6);
  }

  // Axis frame
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 1.8;
  ctx.strokeRect(plotX, plotY, plotW, plotH);

  // Axis titles
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText('[X] Biomass, [S] Glucose (g/L)', plotX, plotY - 8);
  ctx.textAlign = 'right';
  ctx.fillStyle = c.warning;
  ctx.fillText('[O\u2082] % (dashed)', plotX + plotW, plotY - 8);

  // 2. Plot Curves: [S] Glucose (sky), [O2] (dashed amber), [X] Biomass (glowing emerald)
  const drawCurve = (getter, mapper, col, lw, dashed = false) => {
    if (series.length < 2) return;
    ctx.save();
    if (dashed) ctx.setLineDash([6, 4]);
    ctx.beginPath();
    for (let i = 0; i < series.length; i++) {
      const px = mapX(series[i].t);
      const py = mapper(getter(series[i]));
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    if (!dashed) {
      ctx.strokeStyle = alpha(col, 0.22);
      ctx.lineWidth = lw + 4;
      ctx.stroke();
    }
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  };

  drawCurve((p) => p.S, mapYConc, c.s1, 2.8, false);
  drawCurve((p) => p.O2, mapYO2, c.warning, 2.2, true);
  drawCurve((p) => p.X, mapYConc, c.good, 3.4, false);

  // 3. Interactive Vertical Time Scrubber + Live Data Beads!
  const cur = spec.current;
  const scrubX = mapX(cur.t);
  ctx.save();
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 2.2;
  ctx.setLineDash([5, 3]);
  ctx.beginPath();
  ctx.moveTo(scrubX, plotY);
  ctx.lineTo(scrubX, baseY);
  ctx.stroke();
  ctx.setLineDash([]);

  drawBall(ctx, c, scrubX, mapYConc(cur.X), 6.5, c.good, { sheen: true });
  drawBall(ctx, c, scrubX, mapYConc(cur.S), 6, c.s1, { sheen: true });
  drawBall(ctx, c, scrubX, mapYO2(cur.O2), 5.5, c.warning, { sheen: true });

  // Scrubber handle pill at top
  pill(ctx, c, `${cur.t.toFixed(1)}h`, scrubX, plotY - 18, { variant: 'tint', tone: c.accent, size: 14, display: true });
  ctx.restore();

  // Formula & Live Snapshot Footer inside panel
  ctx.font = font(c, 800, 14, true);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = spec.atHarvestPeak ? c.good : c.label;
  ctx.fillText(
    `Monod \u03bc = ${cur.mu.toFixed(2)} /h  \u00b7  ${cur.phase}  \u00b7  [P] = ${cur.P.toFixed(2)} g/L`,
    x + w * 0.5,
    y + h - 24,
  );

  hits.push({ kind: 'scrubber', x: plotX, y: plotY - 28, w: plotW, h: plotH + 34 });

  ctx.restore();
  return { hits, plotRect: { x: plotX, y: plotY, w: plotW, h: plotH } };
}
