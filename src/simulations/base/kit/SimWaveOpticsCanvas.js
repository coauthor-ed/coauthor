/**
 * SimWaveOpticsCanvas - Flagship Wave Optics & Polarization Lab-Bench Renderer:
 * - drawYdse: Young's Double-Slit ripple tank with animated circular interfering crests from S1 & S2,
 *   luminous spectral fringe screen, synced cos^2 intensity plot & fringe width beta bracket
 * - drawSingleSlit: Single-slit aperture diffraction fan with 2 lambda D / a wide central maximum
 *   and sinc^2 intensity envelope vs secondary maxima
 * - drawMalusBench: Optical polaroid rail bench (Unpolarized Lamp -> Polarizer P1 -> rotatable
 *   Analyzer Disc P2 with draggable brass handle -> live Photodiode Detector & cos^2 graph)
 *
 * Uses wavelengthColor(c, nm) from SimAtom.js; zero hardcoded hex/rgb; ASCII-only.
 */
import { alpha, lighten, darken, mix, luma, font, rr, pill, drawCard, vectorArrow, clamp01 } from './SimLook.js';
import { drawBall, wavelengthColor } from './SimAtom.js';

const TAU = Math.PI * 2;
const DEG_TO_RAD = Math.PI / 180;
const darkInkBg = (c) => (luma(c.bgDeep) > 0.5 ? darken(c.label, 0.1) : c.bgDeep);

function drawTag(ctx, c, text, cx, cy, tone, variant = 'tint') {
  pill(ctx, c, text, cx, cy, { variant, tone, size: 15, display: true });
}

/** Shared laser emitter barrel on left edge of optical bench. */
function drawLaserBarrel(ctx, c, lx, cy, waveCol) {
  const bw = 42, bh = 28;
  rr(ctx, lx, cy - bh / 2, bw, bh, 6);
  ctx.fillStyle = mix(c.stroke, c.bgDeep, 0.35);
  ctx.fill();
  ctx.strokeStyle = lighten(c.stroke, 0.25);
  ctx.lineWidth = 1.8;
  ctx.stroke();
  // Glowing aperture tip
  rr(ctx, lx + bw - 5, cy - 7, 7, 14, 3);
  ctx.fillStyle = waveCol;
  ctx.fill();
  // Label
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('Laser', lx + bw / 2, cy + bh / 2 + 6);
}

/** Shared vertical luminous fringe strip + synced horizontal intensity curve on right side of stage. */
function drawFringeScreenAndPlot(ctx, c, profile, ySpanMm, waveCol, screenX, plotX, plotW, topY, botY) {
  const spanH = botY - topY;
  const screenW = 24;

  // Dark screen housing (always high-contrast dark chamber so fringes pop in Light & Dark)
  rr(ctx, screenX - 2, topY - 4, screenW + 4, spanH + 8, 6);
  ctx.fillStyle = darkInkBg(c);
  ctx.fill();
  ctx.strokeStyle = alpha(c.stroke, 0.8);
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Horizontal luminous fringe bands mapped directly from profile[i].intensity
  const n = profile.length;
  const bandH = spanH / Math.max(1, n - 1);
  for (let i = 0; i < n; i++) {
    const p = profile[i];
    const py = botY - (i / (n - 1)) * spanH;
    const inten = clamp01(p.intensity);
    if (inten > 0.01) {
      const glow = Math.pow(inten, 0.65);
      ctx.fillStyle = alpha(mix(waveCol, lighten(waveCol, 0.5), inten * 0.45), glow);
      ctx.fillRect(screenX, py - bandH * 0.6, screenW, bandH + 1.2);
    }
  }

  // Intensity plot panel directly right of screen
  drawCard(ctx, c, plotX, topY - 4, plotW, spanH + 8, 1, { accent: waveCol });

  // Zero-intensity baseline + center optical axis line
  const midY = (topY + botY) * 0.5;
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = alpha(c.stroke, 0.45);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(plotX + 6, midY);
  ctx.lineTo(plotX + plotW - 6, midY);
  ctx.stroke();
  ctx.restore();

  // Filled area under I(y) curve
  const padX = 8;
  const maxBar = plotW - padX * 2 - 4;
  ctx.beginPath();
  ctx.moveTo(plotX + padX, botY);
  for (let i = 0; i < n; i++) {
    const py = botY - (i / (n - 1)) * spanH;
    const px = plotX + padX + profile[i].intensity * maxBar;
    ctx.lineTo(px, py);
  }
  ctx.lineTo(plotX + padX, topY);
  ctx.closePath();
  ctx.fillStyle = alpha(waveCol, 0.24);
  ctx.fill();

  // Crisp glowing I(y) curve stroke
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const py = botY - (i / (n - 1)) * spanH;
    const px = plotX + padX + profile[i].intensity * maxBar;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = lighten(waveCol, 0.15);
  ctx.lineWidth = 2.6;
  ctx.stroke();

  // Axis caption
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('Screen', screenX + screenW / 2, botY + 10);
  ctx.fillText('Intensity I(y)', plotX + plotW / 2, botY + 10);

  return {
    yOfMm: (mm) => midY - (mm / ySpanMm) * (spanH * 0.5),
  };
}

/** Beat 0: Young's Double-Slit Ripple Tank + Screen Fringe Pattern. */
export function drawYdse(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const waveCol = wavelengthColor(c, spec.lambdaNm);

  ctx.save();

  const cy = y + h * 0.48;
  const topY = y + 18;
  const botY = y + h - 34;
  const barrierX = x + 152;
  const screenX = x + w - 188;
  const plotX = screenX + 34;
  const plotW = x + w - plotX - 10;

  // Laser source + planar wavefronts approaching barrier
  drawLaserBarrel(ctx, c, x + 14, cy, waveCol);

  const lambdaPx = 16 + ((spec.lambdaNm - 380) / 320) * 14; // visual crest spacing 16..30 px
  const phasePx = ((t * 28) % lambdaPx);

  ctx.save();
  ctx.strokeStyle = alpha(waveCol, 0.52);
  ctx.lineWidth = 2.2;
  for (let wx = x + 68 + phasePx; wx < barrierX - 4; wx += lambdaPx) {
    ctx.beginPath();
    ctx.moveTo(wx, cy - 72);
    ctx.lineTo(wx, cy + 72);
    ctx.stroke();
  }
  ctx.restore();

  // Slit vertical positions S1 & S2 proportional to dMm (0.20..0.80 mm -> separation 28..88 px)
  const sepPx = 24 + ((spec.dMm - 0.15) / 0.85) * 76;
  const s1Y = cy - sepPx * 0.5;
  const s2Y = cy + sepPx * 0.5;

  // Clipped Ripple Tank region between barrierX and screenX
  ctx.save();
  ctx.beginPath();
  ctx.rect(barrierX, topY - 4, screenX - barrierX, (botY - topY) + 8);
  ctx.clip();

  // Subtle dark ripple tank water/chamber floor
  ctx.fillStyle = alpha(darkInkBg(c), luma(c.bgDeep) > 0.5 ? 0.14 : 0.55);
  ctx.fillRect(barrierX, topY - 4, screenX - barrierX, (botY - topY) + 8);

  // Expanding circular interfering wave crests from S1 and S2!
  const maxR = Math.hypot(screenX - barrierX, (botY - topY) * 0.65) + lambdaPx;
  ctx.lineWidth = 2;
  for (let r = phasePx; r < maxR; r += lambdaPx) {
    const fade = 1 - (r / maxR) * 0.65;
    ctx.strokeStyle = alpha(waveCol, 0.52 * fade);
    ctx.beginPath();
    ctx.arc(barrierX, s1Y, r, -Math.PI * 0.48, Math.PI * 0.48);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(barrierX, s2Y, r, -Math.PI * 0.48, Math.PI * 0.48);
    ctx.stroke();

    // Troughs as faint dashed mid-arcs for rich wave-tank feel
    if (r + lambdaPx * 0.5 < maxR) {
      ctx.save();
      ctx.setLineDash([3, 5]);
      ctx.strokeStyle = alpha(waveCol, 0.18 * fade);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(barrierX, s1Y, r + lambdaPx * 0.5, -Math.PI * 0.46, Math.PI * 0.46);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(barrierX, s2Y, r + lambdaPx * 0.5, -Math.PI * 0.46, Math.PI * 0.46);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Subtle constructive-interference rays for m = 0, +1, -1 from midpoint to screen
  const { yOfMm } = drawFringeScreenAndPlot(ctx, c, spec.profile, spec.ySpanMm, waveCol, screenX, plotX, plotW, topY, botY);
  ctx.save();
  ctx.setLineDash([4, 5]);
  ctx.strokeStyle = alpha(c.warning, 0.35);
  ctx.lineWidth = 1.4;
  for (const m of [-1, 0, 1]) {
    const ty = yOfMm(m * spec.betaMm);
    if (ty > topY && ty < botY) {
      ctx.beginPath();
      ctx.moveTo(barrierX, cy);
      ctx.lineTo(screenX, ty);
      ctx.stroke();
    }
  }
  ctx.restore();
  ctx.restore();

  // Re-draw screen & plot cleanly above ripple clip
  drawFringeScreenAndPlot(ctx, c, spec.profile, spec.ySpanMm, waveCol, screenX, plotX, plotW, topY, botY);

  // Double-slit opaque barrier plate with two glowing openings S1 & S2
  const slitGap = 8;
  ctx.fillStyle = mix(c.stroke, c.bgDeep, 0.3);
  ctx.fillRect(barrierX - 5, topY - 4, 10, (s1Y - slitGap / 2) - (topY - 4));
  ctx.fillRect(barrierX - 5, s1Y + slitGap / 2, 10, (s2Y - slitGap / 2) - (s1Y + slitGap / 2));
  ctx.fillRect(barrierX - 5, s2Y + slitGap / 2, 10, (botY + 4) - (s2Y + slitGap / 2));

  // Glowing slit aperture dots
  drawBall(ctx, c, barrierX, s1Y, 4.5, waveCol, { sheen: false });
  drawBall(ctx, c, barrierX, s2Y, 4.5, waveCol, { sheen: false });

  // S1, S2 & d labels
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('S\u2081', barrierX - 10, s1Y);
  ctx.fillText('S\u2082', barrierX - 10, s2Y);
  ctx.fillStyle = c.label;
  ctx.fillText(`d=${spec.dMm.toFixed(2)}`, barrierX - 10, cy);

  // Fringe width beta bracket between m = 0 and m = +1 on screen
  const y0 = yOfMm(0);
  const y1 = yOfMm(spec.betaMm);
  if (y0 - y1 > 12 && y1 > topY + 8) {
    const bx = screenX - 12;
    ctx.strokeStyle = c.warning;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(bx, y0);
    ctx.lineTo(bx, y1);
    ctx.moveTo(bx - 4, y0); ctx.lineTo(bx + 4, y0);
    ctx.moveTo(bx - 4, y1); ctx.lineTo(bx + 4, y1);
    ctx.stroke();
    drawTag(ctx, c, `\u03b2 = ${spec.betaMm.toFixed(2)} mm`, bx - 68, (y0 + y1) * 0.5, c.warning);
  }

  // Formula pill top-left inside tank
  drawTag(ctx, c, `\u03b2 = \u03bbD/d  \u00b7  \u03bb = ${spec.lambdaNm} nm`, barrierX + 124, topY + 20, c.accent, 'outline');

  ctx.restore();

  return { hits: [] };
}

/** Beat 1: Single-Slit Fraunhofer Diffraction (2 lambda D / a wide central maximum vs secondary peaks). */
export function drawSingleSlit(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const waveCol = wavelengthColor(c, spec.lambdaNm);

  ctx.save();

  const cy = y + h * 0.48;
  const topY = y + 18;
  const botY = y + h - 34;
  const barrierX = x + 152;
  const screenX = x + w - 188;
  const plotX = screenX + 34;
  const plotW = x + w - plotX - 10;

  // Laser source + planar wavefronts
  drawLaserBarrel(ctx, c, x + 14, cy, waveCol);
  const lambdaPx = 16 + ((spec.lambdaNm - 380) / 320) * 14;
  const phasePx = ((t * 28) % lambdaPx);
  ctx.save();
  ctx.strokeStyle = alpha(waveCol, 0.52);
  ctx.lineWidth = 2.2;
  for (let wx = x + 68 + phasePx; wx < barrierX - 4; wx += lambdaPx) {
    ctx.beginPath();
    ctx.moveTo(wx, cy - 64);
    ctx.lineTo(wx, cy + 64);
    ctx.stroke();
  }
  ctx.restore();

  // Variable slit opening height proportional to aMm (0.10..0.40 mm -> 14..58 px)
  const slitPx = 12 + ((spec.aMm - 0.08) / 0.42) * 52;

  // Clipped diffraction chamber between barrierX and screenX
  ctx.save();
  ctx.beginPath();
  ctx.rect(barrierX, topY - 4, screenX - barrierX, (botY - topY) + 8);
  ctx.clip();

  ctx.fillStyle = alpha(darkInkBg(c), luma(c.bgDeep) > 0.5 ? 0.14 : 0.55);
  ctx.fillRect(barrierX, topY - 4, screenX - barrierX, (botY - topY) + 8);

  // Central lobe shaded fan pointing toward +- first minima (y1Mm)
  const spanH = botY - topY;
  const yOfMm = (mm) => cy - (mm / spec.ySpanMm) * (spanH * 0.5);
  const yMinTop = Math.max(topY, yOfMm(spec.y1Mm));
  const yMinBot = Math.min(botY, yOfMm(-spec.y1Mm));

  // Translucent diffraction cone showing central maximum spread (widens when slit narrows!)
  ctx.beginPath();
  ctx.moveTo(barrierX, cy - slitPx * 0.5);
  ctx.lineTo(screenX, yMinTop);
  ctx.lineTo(screenX, yMinBot);
  ctx.lineTo(barrierX, cy + slitPx * 0.5);
  ctx.closePath();
  const fanGrad = ctx.createLinearGradient(barrierX, cy, screenX, cy);
  fanGrad.addColorStop(0, alpha(waveCol, 0.28));
  fanGrad.addColorStop(1, alpha(waveCol, 0.08));
  ctx.fillStyle = fanGrad;
  ctx.fill();

  // Diffracting Huygens wave arcs spreading inside the diffraction angle!
  const spreadAng = Math.min(Math.PI * 0.44, Math.atan2(Math.abs(yMinTop - cy), screenX - barrierX) * 1.15);
  const maxR = Math.hypot(screenX - barrierX, (botY - topY) * 0.55) + lambdaPx;
  ctx.lineWidth = 2.2;
  for (let r = phasePx; r < maxR; r += lambdaPx) {
    const fade = 1 - (r / maxR) * 0.55;
    ctx.strokeStyle = alpha(waveCol, 0.62 * fade);
    ctx.beginPath();
    ctx.arc(barrierX, cy, r, -spreadAng, spreadAng);
    ctx.stroke();
  }

  // Dashed rays to first dark minima m = +1 and m = -1
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = alpha(c.warning, 0.72);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(barrierX, cy); ctx.lineTo(screenX, yMinTop);
  ctx.moveTo(barrierX, cy); ctx.lineTo(screenX, yMinBot);
  ctx.stroke();
  ctx.restore();

  // Screen & sinc^2 intensity envelope plot
  drawFringeScreenAndPlot(ctx, c, spec.profile, spec.ySpanMm, waveCol, screenX, plotX, plotW, topY, botY);

  // Single-slit opaque jaws
  ctx.fillStyle = mix(c.stroke, c.bgDeep, 0.25);
  ctx.fillRect(barrierX - 6, topY - 4, 12, (cy - slitPx * 0.5) - (topY - 4));
  ctx.fillRect(barrierX - 6, cy + slitPx * 0.5, 12, (botY + 4) - (cy + slitPx * 0.5));
  ctx.strokeStyle = lighten(c.stroke, 0.3);
  ctx.lineWidth = 1.6;
  ctx.strokeRect(barrierX - 6, topY - 4, 12, (cy - slitPx * 0.5) - (topY - 4));
  ctx.strokeRect(barrierX - 6, cy + slitPx * 0.5, 12, (botY + 4) - (cy + slitPx * 0.5));

  // Slit width label
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(`a=${spec.aMm.toFixed(2)}`, barrierX - 10, cy);

  // Central maximum width bracket (2 lambda D / a) right beside screen!
  const brX = screenX - 14;
  ctx.strokeStyle = c.good;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(brX, yMinTop);
  ctx.lineTo(brX, yMinBot);
  ctx.moveTo(brX - 5, yMinTop); ctx.lineTo(brX + 5, yMinTop);
  ctx.moveTo(brX - 5, yMinBot); ctx.lineTo(brX + 5, yMinBot);
  ctx.stroke();

  drawTag(ctx, c, `Central = ${spec.centralWidthMm.toFixed(1)} mm`, brX - 96, cy, c.good);
  drawTag(ctx, c, 'sinc\u00b2(\u03b1)  \u00b7  2\u03bbD/a', barrierX + 106, topY + 20, c.accent, 'outline');

  ctx.restore();

  return { hits: [] };
}

/** Beat 2: Interactive Malus's Law Polaroid Bench (Unpolarized -> Polarizer -> Analyzer -> Detector). */
export function drawMalusBench(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;

  ctx.save();

  const beamY = y + h * 0.50;
  const lampX = x + 64;
  const polX = x + 204;
  const anaX = x + 380;
  const detX = x + w - 76;
  const railY = y + h - 46;

  // Grounded metallic optical rail bench across bottom
  rr(ctx, x + 28, railY, w - 56, 14, 7);
  ctx.fillStyle = mix(c.stroke, c.bgDeep, 0.32);
  ctx.fill();
  ctx.strokeStyle = lighten(c.stroke, 0.25);
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Vertical bench mounts for Lamp, Polarizer P1, Analyzer P2, Detector
  for (const mx of [lampX, polX, anaX, detX]) {
    ctx.strokeStyle = alpha(c.stroke, 0.85);
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(mx, beamY + 46);
    ctx.lineTo(mx, railY + 2);
    ctx.stroke();
    rr(ctx, mx - 14, railY - 4, 28, 10, 4);
    ctx.fillStyle = c.warning;
    ctx.fill();
  }

  // 1) Beam segment 1: Unpolarized light (Lamp -> Polarizer P1)
  ctx.save();
  ctx.strokeStyle = alpha(c.warning, 0.34);
  ctx.lineWidth = 16;
  ctx.beginPath(); ctx.moveTo(lampX + 18, beamY); ctx.lineTo(polX - 10, beamY); ctx.stroke();
  ctx.strokeStyle = c.warning;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(lampX + 18, beamY); ctx.lineTo(polX - 10, beamY); ctx.stroke();

  // Multi-orientation E-field crossbars showing unpolarized oscillations
  for (let bx = lampX + 42; bx <= polX - 30; bx += 32) {
    const wob = Math.sin(t * 5 - bx * 0.08);
    for (const ang of [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4]) {
      const len = 14 * Math.abs(Math.cos(ang + t * 2));
      ctx.strokeStyle = alpha(lighten(c.warning, 0.3), 0.72);
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(bx - Math.cos(ang) * len, beamY - Math.sin(ang) * len + wob * 1.5);
      ctx.lineTo(bx + Math.cos(ang) * len, beamY + Math.sin(ang) * len + wob * 1.5);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 2) Beam segment 2: Vertically Polarized Light (P1 -> Analyzer P2, I1 = I0 / 2)
  ctx.save();
  ctx.strokeStyle = alpha(c.accent, 0.28);
  ctx.lineWidth = 12;
  ctx.beginPath(); ctx.moveTo(polX + 10, beamY); ctx.lineTo(anaX - 42, beamY); ctx.stroke();
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  for (let bx = polX + 14; bx <= anaX - 44; bx += 3) {
    const sy = beamY - Math.sin((bx - polX) * 0.14 - t * 6) * 20;
    if (bx === polX + 14) ctx.moveTo(bx, sy);
    else ctx.lineTo(bx, sy);
  }
  ctx.stroke();
  ctx.restore();

  // 3) Beam segment 3: Transmitted Beam after Analyzer P2 -> Photodiode Detector (amplitude ~ cos(theta), intensity ~ cos^2(theta)!)
  const trans = spec.transmittance;
  const ampScale = Math.abs(spec.cosTheta);
  const beamCol = spec.isCrossed ? c.s6 : c.good;
  if (trans > 0.008) {
    ctx.save();
    ctx.strokeStyle = alpha(beamCol, 0.34 * trans);
    ctx.lineWidth = 4 + 12 * trans;
    ctx.beginPath(); ctx.moveTo(anaX + 42, beamY); ctx.lineTo(detX - 24, beamY); ctx.stroke();
    ctx.strokeStyle = alpha(beamCol, 0.25 + 0.75 * ampScale);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    for (let bx = anaX + 44; bx <= detX - 24; bx += 3) {
      const sy = beamY - Math.sin((bx - anaX) * 0.14 - t * 6) * (20 * ampScale);
      if (bx === anaX + 44) ctx.moveTo(bx, sy);
      else ctx.lineTo(bx, sy);
    }
    ctx.stroke();
    ctx.restore();
  } else {
    // Dashed dark extinction guide at 90 deg crossed polaroids!
    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = alpha(c.s6, 0.55);
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(anaX + 44, beamY); ctx.lineTo(detX - 24, beamY); ctx.stroke();
    ctx.restore();
    drawTag(ctx, c, 'EXTINCTION (0%)', (anaX + detX) * 0.5 + 8, beamY - 22, c.s6);
  }

  // Unpolarized Lamp Emitter
  const lampGlow = ctx.createRadialGradient(lampX, beamY, 4, lampX, beamY, 34);
  lampGlow.addColorStop(0, alpha(c.warning, 0.75));
  lampGlow.addColorStop(1, alpha(c.warning, 0));
  ctx.fillStyle = lampGlow;
  ctx.beginPath(); ctx.arc(lampX, beamY, 34, 0, TAU); ctx.fill();
  drawBall(ctx, c, lampX, beamY, 18, c.warning, { sheen: true });
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('Unpolarized', lampX, railY + 18);

  // Fixed Vertical Polarizer P1 (0 deg)
  const p1R = 46;
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(polX, beamY, 16, p1R, 0, 0, TAU);
  ctx.fillStyle = alpha(c.glass, 0.24);
  ctx.fill();
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 2.8;
  ctx.stroke();
  // Vertical transmission slits inside P1
  ctx.beginPath();
  ctx.ellipse(polX, beamY, 14, p1R - 2, 0, 0, TAU);
  ctx.clip();
  ctx.strokeStyle = alpha(c.accent, 0.72);
  ctx.lineWidth = 1.6;
  for (let gx = polX - 10; gx <= polX + 10; gx += 5) {
    ctx.beginPath(); ctx.moveTo(gx, beamY - p1R); ctx.lineTo(gx, beamY + p1R); ctx.stroke();
  }
  ctx.restore();
  drawTag(ctx, c, 'P\u2081 (0\u00b0)', polX, beamY - p1R - 22, c.accent, 'outline');
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('I\u2081 = 50% I\u2080', polX, railY + 18);

  // Interactive Rotatable Analyzer Disc P2 (shown face-angled circular dial so user sees exact rotation!)
  const anaR = 54;
  const thetaRad = spec.angleDeg * DEG_TO_RAD;
  const anaBorder = spec.isCrossed ? c.s6 : c.warning;

  // Outer brass protractor bezel
  ctx.save();
  ctx.beginPath();
  ctx.arc(anaX, beamY, anaR + 5, 0, TAU);
  ctx.fillStyle = alpha(anaBorder, 0.22);
  ctx.fill();
  ctx.strokeStyle = anaBorder;
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // Inner polaroid glass disc with rotating parallel transmission grid lines
  ctx.beginPath();
  ctx.arc(anaX, beamY, anaR, 0, TAU);
  ctx.fillStyle = alpha(c.bgSurface, 0.88);
  ctx.fill();
  ctx.clip();

  ctx.save();
  ctx.translate(anaX, beamY);
  // 0 deg = vertical axis (matching P1); 90 deg = horizontal axis (crossed!)
  ctx.rotate(thetaRad);
  ctx.strokeStyle = alpha(lighten(c.glass, 0.2), 0.55);
  ctx.lineWidth = 1.6;
  for (let gx = -anaR; gx <= anaR; gx += 10) {
    ctx.beginPath(); ctx.moveTo(gx, -anaR); ctx.lineTo(gx, anaR); ctx.stroke();
  }
  // Bold center transmission-axis double arrow
  vectorArrow(ctx, c, 0, 0, { angle: -Math.PI / 2, length: anaR - 10, col: anaBorder, width: 3.4, head: 9 });
  vectorArrow(ctx, c, 0, 0, { angle: Math.PI / 2, length: anaR - 10, col: anaBorder, width: 3.4, head: 9 });
  ctx.restore();
  ctx.restore();

  // Draggable brass handle knob on rim of Analyzer disc (at angle -90 deg + theta)
  const hAng = -Math.PI / 2 + thetaRad;
  const handleX = anaX + Math.cos(hAng) * (anaR + 6);
  const handleY = beamY + Math.sin(hAng) * (anaR + 6);
  const pulse = 1 + 0.12 * Math.sin(t * 4);
  ctx.save();
  ctx.beginPath();
  ctx.arc(handleX, handleY, 13 * pulse, 0, TAU);
  ctx.fillStyle = alpha(anaBorder, 0.28);
  ctx.fill();
  ctx.restore();
  drawBall(ctx, c, handleX, handleY, 8.5, anaBorder, { sheen: true });

  drawTag(ctx, c, `Analyzer \u03b8 = ${Math.round(spec.angleDeg)}\u00b0`, anaX, beamY - anaR - 26, anaBorder);
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('Drag knob', anaX, railY + 18);

  // 4) Photodiode Light Detector & Live Meter Gauge on right
  const detW = 54, detH = 92;
  drawCard(ctx, c, detX - detW / 2, beamY - detH / 2, detW, detH, 1, { accent: spec.isCrossed ? c.s6 : c.good });

  // Sensor lens window facing beam
  rr(ctx, detX - detW / 2 - 4, beamY - 22, 8, 44, 4);
  ctx.fillStyle = trans > 0.02 ? alpha(beamCol, 0.4 + 0.6 * trans) : c.bgSurface;
  ctx.fill();
  ctx.strokeStyle = lighten(c.stroke, 0.2);
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Vertical bar gauge inside detector
  const barX = detX - 10, barY = beamY - 24, barW = 20, barH = 54;
  rr(ctx, barX, barY, barW, barH, 5);
  ctx.fillStyle = alpha(c.stroke, 0.28);
  ctx.fill();
  const fillH = Math.max(0, barH * trans);
  if (fillH > 1) {
    rr(ctx, barX + 2, barY + barH - fillH, barW - 4, fillH, 4);
    ctx.fillStyle = beamCol;
    ctx.fill();
  }
  drawTag(ctx, c, `${Math.round(spec.pctOfPolarized)}%`, detX, beamY - detH / 2 - 20, beamCol);
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('Detector', detX, railY + 18);

  // Mini Malus cos^2(theta) Curve Card in top-right corner
  const mw = 216, mh = 84;
  const mx = x + w - mw - 10, my = y + 10;
  drawCard(ctx, c, mx, my, mw, mh, 1, { accent: c.accent });

  const gx0 = mx + 14, gx1 = mx + mw - 14;
  const gy0 = my + 34, gy1 = my + mh - 12;
  ctx.beginPath();
  for (let deg = 0; deg <= 180; deg += 4) {
    const px = gx0 + (deg / 180) * (gx1 - gx0);
    const val = Math.cos(deg * DEG_TO_RAD) ** 2;
    const py = gy1 - val * (gy1 - gy0);
    if (deg === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Live point dot on cos^2 curve
  const dotX = gx0 + (spec.angleDeg / 180) * (gx1 - gx0);
  const dotY = gy1 - spec.transmittance * (gy1 - gy0);
  drawBall(ctx, c, dotX, dotY, 4.5, anaBorder, { sheen: true });

  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('Malus: I = I\u2081 cos\u00b2(\u03b8)', mx + mw / 2, my + 12);

  ctx.restore();

  return {
    analyzer: { cx: anaX, cy: beamY, r: anaR },
    hits: [
      { kind: 'analyzer', x: handleX, y: handleY, r: 28 },
      { kind: 'analyzerDisc', x: anaX, y: beamY, r: anaR + 10 },
    ],
  };
}
