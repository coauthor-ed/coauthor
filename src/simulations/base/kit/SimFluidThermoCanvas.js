/**
 * SimFluidThermoCanvas - Flagship Lab-Bench Renderer for Fluids & Heat Transfer:
 * - drawVenturi: Animated Venturi tube with laminar streamlines, accelerating tracer beads,
 *   calibrated vertical glass manometer columns & live Delta P bracket + draggable throat grip
 * - drawCapillary: Capillary meniscus bath (Water concave rise vs Mercury convex depression)
 *   with mm ruler & zoomed contact-angle magnifying loupe
 * - drawHeatSlab: Composite 2-slab thermal wall (hot furnace -> Slab A + Slab B -> cold sink)
 *   with live piecewise temperature profile slope & glowing junction T_j
 *
 * Strictly SimLook / SimAtom tokens; zero hardcoded hex/rgb; ASCII-only.
 */
import { alpha, lighten, darken, mix, font, inkOn, rr, pill, drawCard, vectorArrow, clamp01 } from './SimLook.js';
import { drawBall } from './SimAtom.js';

const TAU = Math.PI * 2;

function drawTag(ctx, c, text, cx, cy, tone, variant = 'tint') {
  pill(ctx, c, text, cx, cy, { variant, tone, size: 15, display: true });
}

/** Smooth Venturi half-height profile r(u) for u in [0, 1]. */
function venturiHalfH(u, rWide, rThroat) {
  // Smooth symmetric pinch centered at u = 0.52 (inlet flat 0..0.24, throat ~0.46..0.58, outlet 0.80..1)
  const d = Math.abs(u - 0.52);
  if (d >= 0.28) return rWide;
  const k = 0.5 * (1 + Math.cos((d / 0.28) * Math.PI));
  return rWide - (rWide - rThroat) * k;
}

/** Beat 0: Animated Venturi Tube + 2 Vertical Manometer Columns. */
export function drawVenturi(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;

  ctx.save();

  const pipeX0 = x + 34;
  const pipeX1 = x + w - 34;
  const pipeW = pipeX1 - pipeX0;
  const pipeCy = y + h * 0.73;
  const rWide = 52;
  const rThroat = Math.max(16, rWide * (spec.d2 / spec.d1));

  // Manometer tap x-positions (tap 1 at wide inlet, tap 2 at pinched throat)
  const tap1U = 0.16;
  const tap2U = 0.52;
  const tap1X = pipeX0 + tap1U * pipeW;
  const tap2X = pipeX0 + tap2U * pipeW;

  // Draw vertical glass manometer standpipes rising from pipe top wall
  const manoTopY = y + 40;
  const manoBase1 = pipeCy - venturiHalfH(tap1U, rWide, rThroat);
  const manoBase2 = pipeCy - venturiHalfH(tap2U, rWide, rThroat);
  const manoMaxH = Math.max(80, manoBase1 - manoTopY - 12);
  // Map pressure 0..55 kPa -> column fill height inside manometer
  const hScale = manoMaxH / 56;
  const surf1Y = manoBase1 - clamp01(spec.p1Kpa / 56) * manoMaxH;
  const surf2Y = Math.min(manoBase2 - 4, manoBase1 - clamp01(Math.max(0, spec.p2Kpa) / 56) * manoMaxH);

  const drawManometer = (mx, baseY, surfY, label, pKpa, col) => {
    const mw = 26;
    // Glass tube outer shell
    rr(ctx, mx - mw / 2, manoTopY, mw, baseY - manoTopY + 8, 6);
    ctx.fillStyle = alpha(c.glass, 0.14);
    ctx.fill();
    ctx.strokeStyle = alpha(c.glass, 0.72);
    ctx.lineWidth = 2;
    ctx.stroke();

    // Liquid column inside tube
    const liqH = Math.max(4, baseY - surfY + 6);
    rr(ctx, mx - mw / 2 + 3, surfY, mw - 6, liqH, 4);
    ctx.fillStyle = alpha(col, 0.78);
    ctx.fill();

    // Meniscus bright line at liquid top
    ctx.strokeStyle = lighten(col, 0.45);
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(mx - mw / 2 + 4, surfY + 1);
    ctx.quadraticCurveTo(mx, surfY + 5, mx + mw / 2 - 4, surfY + 1);
    ctx.stroke();

    // Graduated glass ticks
    ctx.strokeStyle = alpha(c.labelMuted, 0.55);
    ctx.lineWidth = 1.2;
    for (let gy = manoTopY + 14; gy < baseY - 10; gy += 16) {
      ctx.beginPath();
      ctx.moveTo(mx - mw / 2 + 2, gy);
      ctx.lineTo(mx - mw / 2 + 8, gy);
      ctx.stroke();
    }

    // Specular glass highlight
    ctx.strokeStyle = alpha(lighten(c.glass, 0.5), 0.35);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx + mw / 2 - 5, manoTopY + 8);
    ctx.lineTo(mx + mw / 2 - 5, baseY - 6);
    ctx.stroke();

    // Top pressure pill readout
    drawTag(ctx, c, `${label} = ${pKpa.toFixed(1)} kPa`, mx, manoTopY - 16, col);
  };

  drawManometer(tap1X, manoBase1, surf1Y, 'P\u2081', spec.p1Kpa, c.water);
  drawManometer(tap2X, manoBase2, surf2Y, 'P\u2082', spec.p2Kpa, spec.isPinched ? c.good : c.s7);

  // Delta P / Delta h comparison guides & dimension bracket between columns
  if (surf2Y - surf1Y > 6) {
    const midX = (tap1X + tap2X) * 0.5;
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = alpha(c.warning, 0.75);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(tap1X + 14, surf1Y);
    ctx.lineTo(tap2X - 14, surf1Y);
    ctx.moveTo(midX - 24, surf2Y);
    ctx.lineTo(tap2X - 14, surf2Y);
    ctx.stroke();
    ctx.setLineDash([]);

    // Vertical double-headed bracket at midX
    ctx.strokeStyle = c.warning;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(midX, surf1Y + 2);
    ctx.lineTo(midX, surf2Y - 2);
    ctx.stroke();
    ctx.fillStyle = c.warning;
    ctx.beginPath();
    ctx.moveTo(midX, surf1Y); ctx.lineTo(midX - 5, surf1Y + 8); ctx.lineTo(midX + 5, surf1Y + 8); ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(midX, surf2Y); ctx.lineTo(midX - 5, surf2Y - 8); ctx.lineTo(midX + 5, surf2Y - 8); ctx.closePath(); ctx.fill();
    ctx.restore();

    drawTag(ctx, c, `\u0394P = ${spec.deltaPKpa.toFixed(1)} kPa`, midX, (surf1Y + surf2Y) * 0.5, c.warning);
  }

  // Venturi Pipe fluid interior path
  const steps = 80;
  const buildPipePath = (inset = 0) => {
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const px = pipeX0 + u * pipeW;
      const py = pipeCy - (venturiHalfH(u, rWide, rThroat) - inset);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    for (let i = steps; i >= 0; i--) {
      const u = i / steps;
      const px = pipeX0 + u * pipeW;
      const py = pipeCy + (venturiHalfH(u, rWide, rThroat) - inset);
      ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  // Water gradient fill inside pipe (brighter cyan at fast throat)
  buildPipePath(2);
  const pipeGrad = ctx.createLinearGradient(pipeX0, pipeCy, pipeX1, pipeCy);
  pipeGrad.addColorStop(0, alpha(c.water, 0.55));
  pipeGrad.addColorStop(0.52, alpha(c.s7, 0.80));
  pipeGrad.addColorStop(1, alpha(c.water, 0.55));
  ctx.fillStyle = pipeGrad;
  ctx.fill();

  // Animated streamlines + accelerating tracer beads (speed scales with (rWide / r(u))^2!)
  ctx.save();
  buildPipePath(4);
  ctx.clip();
  const streamFracs = [-0.66, -0.33, 0, 0.33, 0.66];
  for (const sf of streamFracs) {
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const px = pipeX0 + u * pipeW;
      const py = pipeCy + sf * (venturiHalfH(u, rWide, rThroat) - 5);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = alpha(lighten(c.water, 0.5), sf === 0 ? 0.55 : 0.34);
    ctx.lineWidth = sf === 0 ? 1.8 : 1.3;
    ctx.stroke();
  }

  // Integrate advected tracer beads along cumulative travel-time coordinate so spacing STRETCHES in throat!
  // dt/du proportional to A(u) ~ r(u)^2 -> slower in wide pipe, faster & farther apart in throat!
  const nTable = 100;
  const cumT = [0];
  for (let i = 1; i <= nTable; i++) {
    const uMid = (i - 0.5) / nTable;
    const rRatio = venturiHalfH(uMid, rWide, rThroat) / rWide;
    cumT.push(cumT[i - 1] + rRatio * rRatio);
  }
  const totalT = cumT[nTable];
  const uFromPhase = (phi) => {
    const target = ((phi % 1) + 1) % 1 * totalT;
    let lo = 0, hi = nTable;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumT[mid] < target) lo = mid + 1;
      else hi = mid;
    }
    const i0 = Math.max(0, lo - 1);
    const span = Math.max(1e-6, cumT[lo] - cumT[i0]);
    const frac = (target - cumT[i0]) / span;
    return (i0 + frac) / nTable;
  };

  const flowSpeed = 0.24 * (spec.v1 / 1.1);
  for (let sIdx = 0; sIdx < streamFracs.length; sIdx++) {
    const sf = streamFracs[sIdx];
    const nBeads = 7;
    for (let k = 0; k < nBeads; k++) {
      const phi = (k / nBeads) + (sIdx * 0.09) + t * flowSpeed;
      const u = uFromPhase(phi);
      const px = pipeX0 + u * pipeW;
      const rh = venturiHalfH(u, rWide, rThroat);
      const py = pipeCy + sf * (rh - 5);
      const speedBoost = clamp01(((rWide / rh) - 1) / 1.5);
      const beadCol = mix(lighten(c.water, 0.35), c.warning, speedBoost);
      ctx.beginPath();
      ctx.ellipse(px, py, 4.5 + speedBoost * 5.5, 3.0, 0, 0, TAU);
      ctx.fillStyle = beadCol;
      ctx.fill();
    }
  }
  ctx.restore();

  // Crisp glass pipe outer rim & specular reflection streak
  buildPipePath(0);
  ctx.strokeStyle = lighten(c.glass, 0.25);
  ctx.lineWidth = 3;
  ctx.stroke();

  // Metallic inlet & outlet flange collars
  for (const fx of [pipeX0 - 6, pipeX1 - 6]) {
    rr(ctx, fx, pipeCy - rWide - 8, 12, (rWide + 8) * 2, 4);
    ctx.fillStyle = mix(c.stroke, c.bgDeep, 0.2);
    ctx.fill();
    ctx.strokeStyle = lighten(c.stroke, 0.3);
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  // Velocity vectors v1 and v2 inside pipe
  const v1Len = Math.max(24, Math.min(54, spec.v1 * 28));
  const v2Len = Math.max(30, Math.min(108, spec.v2 * 15));
  vectorArrow(ctx, c, tap1X - v1Len * 0.5, pipeCy, { angle: 0, length: v1Len, col: c.label, width: 3.2, head: 9 });
  vectorArrow(ctx, c, tap2X - v2Len * 0.5, pipeCy, { angle: 0, length: v2Len, col: c.warning, width: 3.8, head: 11 });

  drawTag(ctx, c, `v\u2081 = ${spec.v1.toFixed(1)} m/s`, tap1X, pipeCy + rWide + 24, c.s1, 'outline');
  drawTag(ctx, c, `v\u2082 = ${spec.v2.toFixed(2)} m/s`, tap2X, pipeCy + rThroat + 28, spec.isPinched ? c.good : c.warning);

  // Draggable brass throat pinch grip at bottom of throat
  const gripX = tap2X;
  const gripY = pipeCy + rThroat + 2;
  drawBall(ctx, c, gripX, gripY, 8, c.warning, { sheen: true });

  // Bernoulli equation legend card on top-right
  const cardW = 242, cardH = 92;
  const bx = x + w - cardW - 10, by = y + 12;
  drawCard(ctx, c, bx, by, cardW, cardH, 1, { accent: c.accent });
  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('Bernoulli + Continuity', bx + 14, by + 16);
  ctx.font = font(c, 700, 15, false);
  ctx.fillStyle = c.label;
  ctx.fillText('P + \u00bd\u03c1v\u00b2 = const', bx + 14, by + 40);
  ctx.font = font(c, 700, 14, false);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(`A\u2081/A\u2082 = ${spec.areaRatio.toFixed(2)}  \u00b7  Q = ${spec.flowRateLs.toFixed(1)} L/s`, bx + 14, by + 64);

  ctx.restore();

  return {
    pipeCy,
    rWide,
    hits: [{ kind: 'throat', x: gripX, y: gripY, r: 26 }],
  };
}

/** Beat 1: Capillary Meniscus Tube (Water Concave Rise vs Mercury Convex Depression). */
export function drawCapillary(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const isWater = spec.liquid === 'water';
  const liqCol = isWater ? c.water : mix(c.labelMuted, c.s5, 0.28);
  const liqHi = isWater ? lighten(c.water, 0.45) : lighten(c.label, 0.12);

  ctx.save();

  // Glass trough / beaker on left-center of bench
  const tankW = 286;
  const tankH = 122;
  const tankX = x + 76;
  const tankBot = y + h - 20;
  const tankTop = tankBot - tankH;
  const bathY = tankTop + 36;

  // Bath liquid fill
  rr(ctx, tankX + 4, bathY, tankW - 8, tankBot - bathY - 4, 8);
  const bathGrad = ctx.createLinearGradient(tankX, bathY, tankX, tankBot);
  bathGrad.addColorStop(0, alpha(liqCol, isWater ? 0.65 : 0.88));
  bathGrad.addColorStop(1, alpha(darken(liqCol, 0.25), isWater ? 0.82 : 0.96));
  ctx.fillStyle = bathGrad;
  ctx.fill();

  // Bath surface highlight
  ctx.strokeStyle = alpha(liqHi, 0.85);
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(tankX + 6, bathY);
  ctx.lineTo(tankX + tankW - 6, bathY);
  ctx.stroke();

  // Glass trough walls (open top U-shape)
  ctx.strokeStyle = lighten(c.glass, 0.25);
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(tankX, tankTop);
  ctx.lineTo(tankX, tankBot - 10);
  ctx.quadraticCurveTo(tankX, tankBot, tankX + 10, tankBot);
  ctx.lineTo(tankX + tankW - 10, tankBot);
  ctx.quadraticCurveTo(tankX + tankW, tankBot, tankX + tankW, tankBot - 10);
  ctx.lineTo(tankX + tankW, tankTop);
  ctx.stroke();

  // Vertical Capillary Glass Tube dipped into liquid bath
  const tubeCx = tankX + tankW * 0.5;
  const tubeTop = y + 32;
  const tubeBot = tankBot - 22;
  const tubeInnerW = Math.round(14 + ((spec.radiusMm - 0.3) / 1.2) * 34); // 14..48 px proportional to radius!
  const halfW = tubeInnerW * 0.5;

  // Map hMm (-25..+55 mm) -> pixels relative to bathY
  const pxPerMm = 3.1;
  const meniscusY = Math.max(tubeTop + 26, Math.min(tubeBot - 14, bathY - spec.hMm * pxPerMm));
  const curveDepth = Math.max(6, Math.min(14, halfW * 0.62));

  // Tube glass background
  ctx.fillStyle = alpha(c.bgSurface, 0.85);
  ctx.fillRect(tubeCx - halfW, tubeTop, tubeInnerW, tubeBot - tubeTop);

  // Liquid column inside capillary with exact concave or convex meniscus curve!
  ctx.save();
  ctx.beginPath();
  if (isWater) {
    // Concave meniscus (U-cup clinging higher at glass walls, lower at center)
    ctx.moveTo(tubeCx - halfW, meniscusY - curveDepth);
    ctx.quadraticCurveTo(tubeCx, meniscusY + curveDepth, tubeCx + halfW, meniscusY - curveDepth);
  } else {
    // Convex meniscus (n-dome curving higher at center, pulled down at glass walls)
    ctx.moveTo(tubeCx - halfW, meniscusY + curveDepth);
    ctx.quadraticCurveTo(tubeCx, meniscusY - curveDepth, tubeCx + halfW, meniscusY + curveDepth);
  }
  ctx.lineTo(tubeCx + halfW, tubeBot);
  ctx.lineTo(tubeCx - halfW, tubeBot);
  ctx.closePath();
  ctx.fillStyle = alpha(liqCol, isWater ? 0.80 : 0.94);
  ctx.fill();

  // Glowing meniscus rim curve
  ctx.beginPath();
  if (isWater) {
    ctx.moveTo(tubeCx - halfW, meniscusY - curveDepth);
    ctx.quadraticCurveTo(tubeCx, meniscusY + curveDepth, tubeCx + halfW, meniscusY - curveDepth);
  } else {
    ctx.moveTo(tubeCx - halfW, meniscusY + curveDepth);
    ctx.quadraticCurveTo(tubeCx, meniscusY - curveDepth, tubeCx + halfW, meniscusY + curveDepth);
  }
  ctx.strokeStyle = liqHi;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.restore();

  // Glass tube outer walls
  ctx.strokeStyle = lighten(c.glass, 0.32);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(tubeCx - halfW, tubeTop);
  ctx.lineTo(tubeCx - halfW, tubeBot);
  ctx.moveTo(tubeCx + halfW, tubeTop);
  ctx.lineTo(tubeCx + halfW, tubeBot);
  ctx.stroke();

  // Vertical mm ruler scale to the left of the capillary tube
  const rulerX = tankX - 20;
  ctx.strokeStyle = alpha(c.labelMuted, 0.7);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(rulerX, tubeTop + 10);
  ctx.lineTo(rulerX, tankBot - 8);
  ctx.stroke();

  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const mm of [-20, -10, 0, 10, 20, 30, 40, 50]) {
    const ty = bathY - mm * pxPerMm;
    if (ty < tubeTop + 12 || ty > tankBot - 10) continue;
    ctx.beginPath();
    ctx.moveTo(rulerX - 6, ty);
    ctx.lineTo(rulerX + 4, ty);
    ctx.stroke();
    ctx.fillText(`${mm > 0 ? '+' : ''}${mm}`, rulerX - 9, ty);
  }

  // Dashed reference line at 0 mm bath surface + h dimension bracket
  ctx.save();
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = alpha(c.warning, 0.65);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(rulerX + 4, bathY);
  ctx.lineTo(tubeCx + halfW + 56, bathY);
  ctx.moveTo(tubeCx + halfW + 4, meniscusY);
  ctx.lineTo(tubeCx + halfW + 56, meniscusY);
  ctx.stroke();
  ctx.setLineDash([]);

  const brX = tubeCx + halfW + 44;
  const hCol = isWater ? c.good : c.s6;
  ctx.strokeStyle = hCol;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(brX, bathY);
  ctx.lineTo(brX, meniscusY);
  ctx.stroke();
  drawBall(ctx, c, brX, meniscusY, 4, hCol, { sheen: false });
  ctx.restore();

  drawTag(
    ctx, c,
    `h = ${spec.hMm >= 0 ? '+' : ''}${spec.hMm.toFixed(1)} mm`,
    brX + 4, (bathY + meniscusY) * 0.5, hCol
  );

  // Zoomed Circular Magnifying Loupe on right showing Meniscus Curvature & Contact Angle theta!
  const loupeCx = x + w - 128;
  const loupeCy = y + h * 0.40;
  const loupeR = 76;

  // Subtle leader from capillary meniscus to loupe
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = alpha(c.accent, 0.55);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(tubeCx + halfW, meniscusY);
  ctx.lineTo(loupeCx - loupeR, loupeCy);
  ctx.stroke();
  ctx.restore();

  // Loupe interior clipped circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(loupeCx, loupeCy, loupeR, 0, TAU);
  ctx.fillStyle = c.bgSurface;
  ctx.fill();
  ctx.clip();

  const lw = 44;
  const my = loupeCy + 6;
  ctx.beginPath();
  if (isWater) {
    ctx.moveTo(loupeCx - lw, my - 26);
    ctx.quadraticCurveTo(loupeCx, my + 24, loupeCx + lw, my - 26);
  } else {
    ctx.moveTo(loupeCx - lw, my + 26);
    ctx.quadraticCurveTo(loupeCx, my - 24, loupeCx + lw, my + 26);
  }
  ctx.lineTo(loupeCx + lw, loupeCy + loupeR + 10);
  ctx.lineTo(loupeCx - lw, loupeCy + loupeR + 10);
  ctx.closePath();
  ctx.fillStyle = alpha(liqCol, 0.82);
  ctx.fill();

  // Glass walls inside loupe
  ctx.strokeStyle = lighten(c.glass, 0.35);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(loupeCx - lw, loupeCy - loupeR);
  ctx.lineTo(loupeCx - lw, loupeCy + loupeR);
  ctx.moveTo(loupeCx + lw, loupeCy - loupeR);
  ctx.lineTo(loupeCx + lw, loupeCy + loupeR);
  ctx.stroke();

  // Meniscus tangent highlight & surface tension arrows
  ctx.strokeStyle = liqHi;
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (isWater) {
    ctx.moveTo(loupeCx - lw, my - 26);
    ctx.quadraticCurveTo(loupeCx, my + 24, loupeCx + lw, my - 26);
  } else {
    ctx.moveTo(loupeCx - lw, my + 26);
    ctx.quadraticCurveTo(loupeCx, my - 24, loupeCx + lw, my + 26);
  }
  ctx.stroke();

  // Surface tension vector arrows at left wall contact point
  if (isWater) {
    vectorArrow(ctx, c, loupeCx - lw + 2, my - 24, { angle: -Math.PI * 0.42, length: 30, col: c.good, width: 2.8, head: 8 });
  } else {
    vectorArrow(ctx, c, loupeCx - lw + 2, my + 24, { angle: Math.PI * 0.30, length: 30, col: c.s6, width: 2.8, head: 8 });
  }

  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(isWater ? 'Concave (\u03b8<90\u00b0)' : 'Convex (\u03b8>90\u00b0)', loupeCx, loupeCy - loupeR + 14);
  ctx.restore();

  // Loupe brass bezel ring
  ctx.beginPath();
  ctx.arc(loupeCx, loupeCy, loupeR, 0, TAU);
  ctx.strokeStyle = c.warning;
  ctx.lineWidth = 3.6;
  ctx.stroke();

  // Formula & force caption card under loupe
  const cardW = 228, cardH = 98;
  const fx = x + w - cardW - 10, fy = loupeCy + loupeR + 16;
  drawCard(ctx, c, fx, fy, cardW, cardH, 1, { accent: isWater ? c.good : c.s6 });
  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(spec.dominantForce, fx + cardW / 2, fy + 16);
  ctx.font = font(c, 700, 15, false);
  ctx.fillStyle = c.label;
  ctx.fillText('h = 2T cos\u03b8 / (\u03c1 g r)', fx + cardW / 2, fy + 42);
  ctx.font = font(c, 700, 14, false);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(`\u03b8 = ${spec.contactAngleDeg}\u00b0  \u00b7  r = ${spec.radiusMm.toFixed(2)} mm`, fx + cardW / 2, fy + 68);

  ctx.restore();

  return { hits: [] };
}

/** Beat 2: Composite 2-Slab Thermal Conduction Wall + Live Temperature Profile Slope. */
export function drawHeatSlab(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;

  ctx.save();

  // Layout: Upper synchronized Temperature Graph T(x) + Lower Composite Thermal Wall
  const wallX0 = x + 98;
  const wallX1 = x + w - 98;
  const wallW = wallX1 - wallX0;
  const juncX = wallX0 + wallW * spec.junctionFrac;

  const graphY0 = y + 14;
  const graphH = 152;
  const graphY1 = graphY0 + graphH;

  const wallY0 = graphY1 + 22;
  const wallH = h - (wallY0 - y) - 42;

  // 1) Synchronized Temperature Profile Plot T(x) directly above the two slabs
  drawCard(ctx, c, wallX0 - 10, graphY0, wallW + 20, graphH, 1, { accent: c.warning });

  const tMin = spec.tCold - 10;
  const tMax = spec.tHot + 10;
  const yOfT = (temp) => graphY1 - 16 - ((temp - tMin) / Math.max(1, tMax - tMin)) * (graphH - 32);

  // Horizontal dashed reference lines for T_H, T_j, T_C
  const yHot = yOfT(spec.tHot);
  const yJunc = yOfT(spec.tJunction);
  const yCold = yOfT(spec.tCold);

  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = alpha(c.stroke, 0.42);
  ctx.lineWidth = 1.2;
  for (const gy of [yHot, yCold]) {
    ctx.beginPath(); ctx.moveTo(wallX0, gy); ctx.lineTo(wallX1, gy); ctx.stroke();
  }
  // Vertical dashed junction guide linking graph to slab seam!
  ctx.strokeStyle = alpha(c.warning, 0.72);
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(juncX, graphY0 + 8);
  ctx.lineTo(juncX, wallY0 + wallH + 6);
  ctx.stroke();
  ctx.restore();

  // Reference straight line (equal k1 = k2 baseline) for slope contrast
  ctx.save();
  ctx.setLineDash([3, 5]);
  ctx.strokeStyle = alpha(c.labelMuted, 0.42);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(wallX0, yHot);
  ctx.lineTo(wallX1, yCold);
  ctx.stroke();
  ctx.restore();

  // Live Piecewise Linear Temperature Profile T(x) across Slab A & Slab B
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Slab A segment
  ctx.strokeStyle = c.s8;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(wallX0, yHot);
  ctx.lineTo(juncX, yJunc);
  ctx.stroke();
  // Slab B segment
  ctx.strokeStyle = c.s7;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(juncX, yJunc);
  ctx.lineTo(wallX1, yCold);
  ctx.stroke();
  ctx.restore();

  // Profile node dots (T_H, glowing T_j, T_C)
  drawBall(ctx, c, wallX0, yHot, 5.5, c.s6, { sheen: true });
  drawBall(ctx, c, wallX1, yCold, 5.5, c.s1, { sheen: true });

  // Glowing pulse halo around Junction Point (x_j, T_j)
  const pulse = 1 + 0.14 * Math.sin(t * 4.5);
  const jGlow = ctx.createRadialGradient(juncX, yJunc, 3, juncX, yJunc, 18 * pulse);
  jGlow.addColorStop(0, alpha(c.warning, 0.55));
  jGlow.addColorStop(1, alpha(c.warning, 0));
  ctx.fillStyle = jGlow;
  ctx.beginPath(); ctx.arc(juncX, yJunc, 18 * pulse, 0, TAU); ctx.fill();
  drawBall(ctx, c, juncX, yJunc, 7, c.warning, { sheen: true });

  // Temperature graph labels
  ctx.font = font(c, 800, 14, true);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.fillStyle = c.s6;
  ctx.fillText(`${spec.tHot}\u00b0C`, wallX0 - 16, yHot);
  ctx.textAlign = 'left';
  ctx.fillStyle = c.s1;
  ctx.fillText(`${spec.tCold}\u00b0C`, wallX1 + 16, yCold);

  drawTag(ctx, c, `T_j = ${spec.tJunction.toFixed(1)}\u00b0C`, juncX, Math.max(graphY0 + 28, yJunc - 24), c.warning);

  // Slope insight labels on left/right of graph
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(spec.k1 < spec.k2 ? 'Steeper (low k\u2081)' : spec.k1 > spec.k2 ? 'Gentler (high k\u2081)' : 'Equal slope', (wallX0 + juncX) * 0.5, graphY1 - 6);
  ctx.fillText(spec.k2 < spec.k1 ? 'Steeper (low k\u2082)' : spec.k2 > spec.k1 ? 'Gentler (high k\u2082)' : 'Equal slope', (juncX + wallX1) * 0.5, graphY1 - 6);

  // 2) Physical Apparatus: Hot Red Furnace -> Slab A + Slab B -> Cold Cyan Sink
  const furnW = 70;
  const furnX = wallX0 - furnW;
  const sinkX = wallX1;

  // Hot Furnace Reservoir (Left)
  rr(ctx, furnX, wallY0 - 6, furnW, wallH + 12, 12);
  const fGrad = ctx.createLinearGradient(furnX, wallY0, wallX0, wallY0);
  fGrad.addColorStop(0, darken(c.s6, 0.15));
  fGrad.addColorStop(1, c.flame);
  ctx.fillStyle = fGrad;
  ctx.fill();
  ctx.strokeStyle = lighten(c.s6, 0.25);
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Animated furnace glow waves
  ctx.save();
  ctx.strokeStyle = alpha(c.warning, 0.55);
  ctx.lineWidth = 2;
  for (let i = 0; i < 3; i++) {
    const wy = wallY0 + 26 + i * ((wallH - 52) / 2);
    ctx.beginPath();
    for (let dx = 0; dx <= 40; dx += 4) {
      const py = wy + Math.sin(dx * 0.25 - t * 5 + i) * 3.5;
      if (dx === 0) ctx.moveTo(furnX + 14 + dx, py);
      else ctx.lineTo(furnX + 14 + dx, py);
    }
    ctx.stroke();
  }
  ctx.restore();

  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = inkOn(c, c.s6);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('HOT', furnX + furnW / 2, wallY0 + wallH * 0.36);
  ctx.fillText(`${spec.tHot}\u00b0C`, furnX + furnW / 2, wallY0 + wallH * 0.58);

  // Cold Heat Sink (Right)
  rr(ctx, sinkX, wallY0 - 6, furnW, wallH + 12, 12);
  const sGrad = ctx.createLinearGradient(sinkX, wallY0, sinkX + furnW, wallY0);
  sGrad.addColorStop(0, c.s7);
  sGrad.addColorStop(1, darken(c.s1, 0.12));
  ctx.fillStyle = sGrad;
  ctx.fill();
  ctx.strokeStyle = lighten(c.s7, 0.3);
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Cooling fin ribs on right edge of cold sink
  ctx.strokeStyle = alpha(lighten(c.s7, 0.5), 0.45);
  ctx.lineWidth = 2;
  for (let fy = wallY0 + 14; fy < wallY0 + wallH - 10; fy += 18) {
    ctx.beginPath();
    ctx.moveTo(sinkX + furnW - 14, fy);
    ctx.lineTo(sinkX + furnW - 3, fy);
    ctx.stroke();
  }
  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = inkOn(c, c.s7);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('COLD', sinkX + furnW / 2, wallY0 + wallH * 0.36);
  ctx.fillText(`${spec.tCold}\u00b0C`, sinkX + furnW / 2, wallY0 + wallH * 0.58);

  // Color helper mapping temperature T_C..T_H -> cold cyan -> warm amber -> hot red
  const tempColor = (temp) => {
    const u = clamp01((temp - spec.tCold) / Math.max(1, spec.tHot - spec.tCold));
    return u < 0.5 ? mix(c.s7, c.warning, u * 2) : mix(c.warning, c.s6, (u - 0.5) * 2);
  };
  const colHot = tempColor(spec.tHot);
  const colJunc = tempColor(spec.tJunction);
  const colCold = tempColor(spec.tCold);

  // Slab A (wallX0 .. juncX)
  const gA = ctx.createLinearGradient(wallX0, wallY0, juncX, wallY0);
  gA.addColorStop(0, alpha(colHot, 0.82));
  gA.addColorStop(1, alpha(colJunc, 0.82));
  ctx.fillStyle = gA;
  ctx.fillRect(wallX0, wallY0, juncX - wallX0, wallH);
  ctx.strokeStyle = alpha(c.label, 0.55);
  ctx.lineWidth = 2;
  ctx.strokeRect(wallX0, wallY0, juncX - wallX0, wallH);

  // Slab B (juncX .. wallX1)
  const gB = ctx.createLinearGradient(juncX, wallY0, wallX1, wallY0);
  gB.addColorStop(0, alpha(colJunc, 0.82));
  gB.addColorStop(1, alpha(colCold, 0.82));
  ctx.fillStyle = gB;
  ctx.fillRect(juncX, wallY0, wallX1 - juncX, wallH);
  ctx.strokeStyle = alpha(c.label, 0.55);
  ctx.lineWidth = 2;
  ctx.strokeRect(juncX, wallY0, wallX1 - juncX, wallH);

  // Glowing Junction Seam between Slab A and Slab B
  ctx.save();
  ctx.strokeStyle = alpha(c.warning, 0.45);
  ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(juncX, wallY0); ctx.lineTo(juncX, wallY0 + wallH); ctx.stroke();
  ctx.strokeStyle = c.warning;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(juncX, wallY0); ctx.lineTo(juncX, wallY0 + wallH); ctx.stroke();
  ctx.restore();

  // Animated continuous heat flux arrows (Q/t) marching smoothly left -> right through both slabs!
  const fluxRate = clamp01(spec.heatFlowW / 1800) * 0.45 + 0.14;
  const rows = [0.28, 0.52, 0.76];
  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const ay = wallY0 + wallH * rows[rIdx];
    for (let k = 0; k < 4; k++) {
      const u = ((k / 4) + t * fluxRate + rIdx * 0.08) % 1;
      const ax = wallX0 + 14 + u * (wallW - 44);
      const aCol = alpha(c.label, 0.82);
      vectorArrow(ctx, c, ax, ay, { angle: 0, length: 24, col: aCol, width: 2.6, head: 7 });
    }
  }

  // Slab A & Slab B conductivity captions below wall
  drawTag(ctx, c, `A: k\u2081 = ${spec.k1} W/m\u00b7K`, (wallX0 + juncX) * 0.5, wallY0 + wallH + 22, c.s8, 'outline');
  drawTag(ctx, c, `B: k\u2082 = ${spec.k2} W/m\u00b7K`, (juncX + wallX1) * 0.5, wallY0 + wallH + 22, c.s7, 'outline');

  ctx.restore();

  return { hits: [] };
}
