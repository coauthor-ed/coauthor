/**
 * SimVectorCanvas - Flat graph-paper 2D/3D Vector Algebra & Torque renderer
 * aligned with the lesson look (QuadCast / PolyKit / AlgoKit):
 * - Mode 'sum': Draggable 2D parallelogram & tip-to-tail resultant with 90 deg lock
 * - Mode 'dot': Scalar projection A cos(theta) with orthogonal drop-foot & zero-dot lock
 * - Mode 'cross': Rotating wrench/lever arm torque (tau = r x F) with 3D Right-Hand Rule
 *
 * Uses SimLook outlined/tinted pills, drawCard, flat fills, >= 15px typography,
 * closed palette tokens only; zero hardcoded hex/rgb; ASCII-only.
 */
import {
  alpha, lighten, darken, mix, font, rr, pill, drawCard, vectorArrow, clamp01,
} from './SimLook.js';
import { lookOf } from './lookProfile.js';

const TAU = Math.PI * 2;

/** Crisp paper-haloed label so letters never blur into grid lines. */
function haloText(ctx, c, text, x, y, o = {}) {
  const L = lookOf();
  const px = o.size ?? 18;
  const weight = o.weight ?? (L.textWeight ?? 700);
  ctx.save();
  ctx.font = font(c, weight, px, o.display ?? true);
  ctx.textAlign = o.align ?? 'center';
  ctx.textBaseline = o.baseline ?? 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = c.bgDeep;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = o.col ?? c.label;
  ctx.fillText(text, x, y);
  ctx.restore();
}

/** Small drawn check icon for pill({ icon }) verdict badges (never colour alone). */
export function checkIcon(col) {
  return (ctx, x, y, r) => {
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.92, 0, TAU);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - r * 0.42, y + r * 0.04);
    ctx.lineTo(x - r * 0.08, y + r * 0.38);
    ctx.lineTo(x + r * 0.46, y - r * 0.32);
    ctx.stroke();
    ctx.restore();
  };
}

/** Clean Cartesian axes with bold arrowheads and paper-haloed axis letters. */
function drawAxes(ctx, c, rect, ox, oy, scale) {
  const { x, y, w, h } = rect;
  const x0 = x + 16, x1 = x + w - 16;
  const y0 = y + 16, y1 = y + h - 16;

  ctx.save();
  // Integer tick marks along axes
  ctx.strokeStyle = alpha(c.label, 0.32);
  ctx.lineWidth = 2;
  for (let i = -8; i <= 10; i++) {
    if (i === 0) continue;
    const gx = ox + i * scale;
    if (gx > x0 + 18 && gx < x1 - 24) {
      ctx.beginPath();
      ctx.moveTo(gx, oy - 5);
      ctx.lineTo(gx, oy + 5);
      ctx.stroke();
    }
    const gy = oy - i * scale;
    if (gy > y0 + 24 && gy < y1 - 16) {
      ctx.beginPath();
      ctx.moveTo(ox - 5, gy);
      ctx.lineTo(ox + 5, gy);
      ctx.stroke();
    }
  }

  // Primary X and Y axis lines with arrowheads
  ctx.strokeStyle = alpha(c.label, 0.72);
  ctx.fillStyle = alpha(c.label, 0.72);
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, oy);
  ctx.lineTo(x1 - 8, oy);
  ctx.moveTo(ox, y1);
  ctx.lineTo(ox, y0 + 8);
  ctx.stroke();

  // +x arrowhead
  ctx.beginPath();
  ctx.moveTo(x1, oy);
  ctx.lineTo(x1 - 11, oy - 6);
  ctx.lineTo(x1 - 11, oy + 6);
  ctx.closePath();
  ctx.fill();

  // +y arrowhead
  ctx.beginPath();
  ctx.moveTo(ox, y0);
  ctx.lineTo(ox - 6, y0 + 11);
  ctx.lineTo(ox + 6, y0 + 11);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  haloText(ctx, c, 'x', x1 - 6, oy + 20, { size: 19, col: c.label });
  haloText(ctx, c, 'y', ox - 20, y0 + 10, { size: 19, col: c.label });
  haloText(ctx, c, 'O', ox - 16, oy + 18, { size: 17, col: c.labelMuted });
}

/** Crisp angle arc or right-angle square bracket with optional non-colliding pill. */
function drawAngleMarker(ctx, c, ox, oy, ang1, ang2, radius, col, isRight, labelText, labelAng = null, labelR = null) {
  let diff = ang2 - ang1;
  while (diff > Math.PI) diff -= TAU;
  while (diff < -Math.PI) diff += TAU;
  const mid = labelAng ?? (ang1 + diff * 0.5);

  ctx.save();
  if (isRight) {
    const s = 18;
    const u1x = Math.cos(ang1) * s, u1y = Math.sin(ang1) * s;
    const u2x = Math.cos(ang2) * s, u2y = Math.sin(ang2) * s;
    ctx.beginPath();
    ctx.moveTo(ox + u1x, oy + u1y);
    ctx.lineTo(ox + u1x + u2x, oy + u1y + u2y);
    ctx.lineTo(ox + u2x, oy + u2y);
    ctx.fillStyle = alpha(col, 0.22);
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.8;
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.arc(ox, oy, radius, ang1, ang1 + diff, diff < 0);
    ctx.closePath();
    ctx.fillStyle = alpha(col, 0.16);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ox, oy, radius, ang1, ang1 + diff, diff < 0);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.8;
    ctx.stroke();
  }
  ctx.restore();

  if (labelText) {
    const rOut = labelR ?? (radius + 26);
    const lx = ox + Math.cos(mid) * rOut;
    const ly = oy + Math.sin(mid) * rOut;
    haloText(ctx, c, labelText, lx, ly, { size: 17, col, display: true });
  }
}

/** Clean QuadCast-style breathing drag grip (flat circle + crisp rim, no muddy gloss). */
function drawTipGrip(ctx, c, px, py, col, t, active) {
  const pulse = 1 + 0.10 * Math.sin(t * 3.8);
  ctx.save();
  ctx.beginPath();
  ctx.arc(px, py, (active ? 22 : 18) * pulse, 0, TAU);
  ctx.fillStyle = alpha(col, active ? 0.30 : 0.18);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(px, py, 8.5, 0, TAU);
  ctx.fillStyle = col;
  ctx.fill();
  ctx.strokeStyle = c.bgSurface;
  ctx.lineWidth = 2.8;
  ctx.stroke();
  ctx.restore();
}

/** Mode 'sum': 2D Parallelogram & Triangle Vector Addition. */
export function drawVectorParallelogram(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const ox = x + w * 0.24;
  const oy = y + h * 0.76;
  const scale = 42;
  const toCanvas = (v) => ({ x: ox + v.x * scale, y: oy - v.y * scale });

  drawAxes(ctx, c, rect, ox, oy, scale);

  const s = spec.sum;
  const pA = toCanvas(spec.a);
  const pB = toCanvas(spec.b);
  const pR = toCanvas(s.r);
  const rCol = s.isOrthogonal ? c.good : c.s3;

  // Clean flat tinted parallelogram fill
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(pA.x, pA.y);
  ctx.lineTo(pR.x, pR.y);
  ctx.lineTo(pB.x, pB.y);
  ctx.closePath();
  ctx.fillStyle = alpha(rCol, s.isOrthogonal ? 0.16 : 0.10);
  ctx.fill();

  // Dashed completion edges
  ctx.setLineDash([7, 5]);
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = alpha(c.s8, 0.72);
  ctx.beginPath();
  ctx.moveTo(pA.x, pA.y);
  ctx.lineTo(pR.x, pR.y);
  ctx.stroke();

  if (!spec.showTriangle) {
    ctx.strokeStyle = alpha(c.s1, 0.65);
    ctx.beginPath();
    ctx.moveTo(pB.x, pB.y);
    ctx.lineTo(pR.x, pR.y);
    ctx.stroke();
  }
  ctx.restore();

  // Tip-to-tail shifted B arrow
  if (spec.showTriangle) {
    const lenB = Math.hypot(pR.x - pA.x, pR.y - pA.y);
    if (lenB > 8) {
      vectorArrow(ctx, c, pA.x, pA.y, {
        angle: Math.atan2(pR.y - pA.y, pR.x - pA.x),
        length: lenB,
        col: alpha(c.s8, 0.85),
        width: 4,
        head: 13,
      });
    }
  }

  // Angle arc between A and B -- label placed outside the diagonal R so it never collides!
  const angA = Math.atan2(pA.y - oy, pA.x - ox);
  const angB = Math.atan2(pB.y - oy, pB.x - ox);
  const angR = Math.atan2(pR.y - oy, pR.x - ox);
  if (s.magA > 0.2 && s.magB > 0.2) {
    let diff = angB - angA;
    while (diff > Math.PI) diff -= TAU;
    while (diff < -Math.PI) diff += TAU;
    // Pick the wider wedge (A..R vs R..B) for the degree label so R never cuts through text
    const midAR = angA + ((angR - angA + TAU * 1.5) % TAU - Math.PI) * 0.5;
    const midRB = angR + ((angB - angR + TAU * 1.5) % TAU - Math.PI) * 0.5;
    const spanAR = Math.abs(((angR - angA + TAU * 1.5) % TAU) - Math.PI);
    const spanRB = Math.abs(((angB - angR + TAU * 1.5) % TAU) - Math.PI);
    const lblAng = Math.abs(diff) > 0.5 ? (spanRB >= spanAR ? midRB : midAR) : (angA + diff * 0.5);
    drawAngleMarker(
      ctx, c, ox, oy, angA, angB, 42,
      s.isOrthogonal ? c.good : c.s8,
      s.isOrthogonal,
      `${Math.round(s.thetaDeg)}\u00b0`,
      lblAng,
      66
    );
  }

  // Resultant vector R = A + B (crisp flat stroke, no muddy glow)
  const lenR = Math.hypot(pR.x - ox, pR.y - oy);
  if (lenR > 8) {
    vectorArrow(ctx, c, ox, oy, { angle: angR, length: lenR, col: rCol, width: 5.2, head: 15 });
  }

  // Primary vectors A and B
  const lenA = Math.hypot(pA.x - ox, pA.y - oy);
  if (lenA > 8) {
    vectorArrow(ctx, c, ox, oy, { angle: angA, length: lenA, col: c.s1, width: 4.5, head: 13 });
  }
  const lenB = Math.hypot(pB.x - ox, pB.y - oy);
  if (lenB > 8) {
    vectorArrow(ctx, c, ox, oy, { angle: angB, length: lenB, col: c.s8, width: 4.5, head: 13 });
  }

  // Crisp origin dot + draggable tip grips
  ctx.save();
  ctx.beginPath();
  ctx.arc(ox, oy, 6, 0, TAU);
  ctx.fillStyle = c.label;
  ctx.fill();
  ctx.strokeStyle = c.bgDeep;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();

  drawTipGrip(ctx, c, pA.x, pA.y, c.s1, t, o.dragId === 'tipA');
  drawTipGrip(ctx, c, pB.x, pB.y, c.s8, t, o.dragId === 'tipB');

  // Outlined QuadCast-style vector chips (high contrast in dark + light)
  const clampChip = (px, py, padX = 56, padY = 26) => ({
    x: Math.max(x + padX, Math.min(x + w - padX, px)),
    y: Math.max(y + padY, Math.min(y + h - padY, py)),
  });
  const posA = clampChip(pA.x, pA.y + 34);
  const posB = clampChip(pB.x - 16, pB.y - 34);
  const posR = clampChip(pR.x + 26, pR.y - 26, 68, 26);

  pill(ctx, c, `A = ${s.magA.toFixed(1)}`, posA.x, posA.y, { variant: 'outline', tone: c.s1, size: 16, display: true });
  pill(ctx, c, `B = ${s.magB.toFixed(1)}`, posB.x, posB.y, { variant: 'outline', tone: c.s8, size: 16, display: true });
  if (lenR > 12) {
    pill(ctx, c, `R = ${s.magR.toFixed(2)}`, posR.x, posR.y, { variant: 'tint', tone: rCol, size: 17, display: true });
  }

  // Clean SimLook reading card in top-right (respects Quill & Plain)
  const cardW = 228, cardH = 104;
  const cx0 = x + w - cardW - 14, cy0 = y + 14;
  drawCard(ctx, c, cx0, cy0, cardW, cardH, 1, { accent: s.isOrthogonal ? c.good : c.s1 });

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = font(c, 700, 15, false);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(s.isOrthogonal ? 'Pythagorean right angle' : 'Resultant magnitude', cx0 + 16, cy0 + 18);

  ctx.font = font(c, 700, 26, true);
  ctx.fillStyle = c.label;
  ctx.fillText(`|R| = ${s.magR.toFixed(2)}`, cx0 + 16, cy0 + 40);

  ctx.font = font(c, 700, 15, false);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(
    s.isOrthogonal ? '\u221a(A\u00b2 + B\u00b2) at \u03b8 = 90\u00b0' : '\u221a(A\u00b2 + B\u00b2 + 2AB cos\u03b8)',
    cx0 + 16, cy0 + 74
  );
  ctx.restore();

  return {
    origin: { x: ox, y: oy, scale },
    hits: [
      { kind: 'tipA', x: pA.x, y: pA.y, r: 24 },
      { kind: 'tipB', x: pB.x, y: pB.y, r: 24 },
    ],
  };
}

/** Mode 'dot': Scalar Projection & Dot Product A . B = |A||B| cos(theta). */
export function drawVectorDotStage(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const ox = x + w * 0.44;
  const oy = y + h * 0.72;
  const scale = 46;
  const toCanvas = (v) => ({ x: ox + v.x * scale, y: oy - v.y * scale });

  drawAxes(ctx, c, rect, ox, oy, scale);

  const dp = spec.dot;
  const pA = toCanvas(spec.a);
  const pB = toCanvas(spec.b);
  const pProj = toCanvas(dp.projVecAonB);

  const angA = Math.atan2(pA.y - oy, pA.x - ox);
  const angB = Math.atan2(pB.y - oy, pB.x - ox);

  // Extended dashed line along B
  if (dp.magB > 0.1) {
    const ux = Math.cos(angB), uy = Math.sin(angB);
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = alpha(c.s8, 0.35);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ox - ux * 240, oy - uy * 240);
    ctx.lineTo(ox + ux * 260, oy + uy * 260);
    ctx.stroke();
    ctx.restore();
  }

  // Orthogonal drop-foot line from A tip down to projection foot on B
  const projCol = dp.isPerpendicular ? c.good : (dp.dot >= 0 ? c.s3 : c.s6);
  ctx.save();
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = projCol;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(pA.x, pA.y);
  ctx.lineTo(pProj.x, pProj.y);
  ctx.stroke();
  ctx.restore();

  // Right-angle square marker at the drop foot
  const dropLen = Math.hypot(pA.x - pProj.x, pA.y - pProj.y);
  if (dropLen > 16 && dp.magB > 0.2) {
    const fx = (pA.x - pProj.x) / dropLen;
    const fy = (pA.y - pProj.y) / dropLen;
    const bx = Math.cos(angB), by = Math.sin(angB);
    const dirSign = dp.scalarProjAonB >= 0 ? -1 : 1;
    const sq = 14;
    ctx.save();
    ctx.fillStyle = alpha(projCol, 0.18);
    ctx.strokeStyle = projCol;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(pProj.x, pProj.y);
    ctx.lineTo(pProj.x + fx * sq, pProj.y + fy * sq);
    ctx.lineTo(pProj.x + fx * sq + bx * dirSign * sq, pProj.y + fy * sq + by * dirSign * sq);
    ctx.lineTo(pProj.x + bx * dirSign * sq, pProj.y + by * dirSign * sq);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(pProj.x + fx * sq, pProj.y + fy * sq);
    ctx.lineTo(pProj.x + fx * sq + bx * dirSign * sq, pProj.y + fy * sq + by * dirSign * sq);
    ctx.lineTo(pProj.x + bx * dirSign * sq, pProj.y + by * dirSign * sq);
    ctx.stroke();
    ctx.restore();
  }

  // Highlighted projection bar along B representing A cos(theta)
  const projPx = Math.hypot(pProj.x - ox, pProj.y - oy);
  if (dp.isPerpendicular) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(ox, oy, 20 + Math.sin(t * 4) * 3, 0, TAU);
    ctx.fillStyle = alpha(c.good, 0.22);
    ctx.fill();
    ctx.restore();
  } else if (projPx > 4) {
    ctx.save();
    ctx.strokeStyle = alpha(projCol, 0.28);
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(pProj.x, pProj.y);
    ctx.stroke();
    ctx.strokeStyle = projCol;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.lineTo(pProj.x, pProj.y);
    ctx.stroke();
    ctx.restore();
  }

  // Angle arc between A and B
  if (dp.magA > 0.2 && dp.magB > 0.2) {
    drawAngleMarker(
      ctx, c, ox, oy, angB, angA, 42,
      dp.isPerpendicular ? c.good : c.s8,
      dp.isPerpendicular,
      `${Math.round(dp.thetaDeg)}\u00b0`,
      null,
      68
    );
  }

  // Draw vector B and vector A
  const lenB = Math.hypot(pB.x - ox, pB.y - oy);
  if (lenB > 8) vectorArrow(ctx, c, ox, oy, { angle: angB, length: lenB, col: c.s8, width: 4.8, head: 14 });
  const lenA = Math.hypot(pA.x - ox, pA.y - oy);
  if (lenA > 8) vectorArrow(ctx, c, ox, oy, { angle: angA, length: lenA, col: c.s1, width: 4.8, head: 14 });

  // Foot dot, origin dot & drag grip
  ctx.save();
  ctx.beginPath(); ctx.arc(pProj.x, pProj.y, 6.5, 0, TAU);
  ctx.fillStyle = projCol; ctx.fill();
  ctx.strokeStyle = c.bgSurface; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.beginPath(); ctx.arc(ox, oy, 6, 0, TAU);
  ctx.fillStyle = c.label; ctx.fill();
  ctx.strokeStyle = c.bgDeep; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.restore();

  drawTipGrip(ctx, c, pA.x, pA.y, c.s1, t, o.dragId === 'tipA');

  // Outlined vector & projection chips (all >= 16px, zero contrast issues)
  pill(ctx, c, `A = ${dp.magA.toFixed(1)}`, pA.x, Math.max(y + 28, pA.y - 34), {
    variant: 'outline', tone: c.s1, size: 16, display: true,
  });
  pill(ctx, c, `B = ${dp.magB.toFixed(1)}`, Math.min(x + w - 58, pB.x + 12), pB.y + 36, {
    variant: 'outline', tone: c.s8, size: 16, display: true,
  });

  const projMidX = Math.max(x + 102, Math.min(x + w - 102, (ox + pProj.x) * 0.5));
  const projMidY = Math.min(y + h - 24, oy + 36);
  pill(
    ctx, c,
    dp.isPerpendicular ? 'A cos 90\u00b0 = 0' : `A cos \u03b8 = ${dp.scalarProjAonB.toFixed(2)}`,
    projMidX, projMidY,
    { variant: 'tint', tone: projCol, size: 16, display: true }
  );

  // Clean SimLook reading card top-left
  const cardW = 248, cardH = 104;
  const cx0 = x + 14, cy0 = y + 14;
  drawCard(ctx, c, cx0, cy0, cardW, cardH, 1, { accent: projCol });

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = font(c, 700, 15, false);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(dp.isPerpendicular ? 'Perpendicular (zero shadow)' : 'Dot product  |A||B| cos\u03b8', cx0 + 16, cy0 + 18);

  ctx.font = font(c, 700, 26, true);
  ctx.fillStyle = c.label;
  ctx.fillText(`A \u00b7 B = ${dp.dot.toFixed(2)}`, cx0 + 16, cy0 + 40);

  ctx.font = font(c, 700, 15, false);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(
    dp.dot > 0.08 ? 'Acute \u2014 positive projection' : dp.dot < -0.08 ? 'Obtuse \u2014 opposite direction' : 'Exact 90\u00b0 orthogonal!',
    cx0 + 16, cy0 + 74
  );
  ctx.restore();

  return {
    origin: { x: ox, y: oy, scale },
    hits: [
      { kind: 'tipA', x: pA.x, y: pA.y, r: 26 },
    ],
  };
}

/** Mode 'cross': 3D Right-Hand Rule Torque / Cross Product tau = r x F on a rotating wrench. */
export function drawVectorCrossStage(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const cr = spec.cross;
  const L = lookOf();

  // Pivot center of bolt on left-center
  const px = x + w * 0.25;
  const py = y + h * 0.52;
  const scale = 44;

  // Lever arm vector r from pivot to wrench handle grip
  const rEnd = { x: px + spec.a.x * scale, y: py - spec.a.y * scale };
  const fTip = { x: rEnd.x + spec.b.x * scale * 0.72, y: rEnd.y - spec.b.y * scale * 0.72 };

  const angR = Math.atan2(rEnd.y - py, rEnd.x - px);
  const lenR = Math.hypot(rEnd.x - px, rEnd.y - py);
  const angF = Math.atan2(fTip.y - rEnd.y, fTip.x - rEnd.x);
  const lenF = Math.hypot(fTip.x - rEnd.x, fTip.y - rEnd.y);

  const isOut = cr.cz > 0.08;
  const isIn = cr.cz < -0.08;
  const zCol = cr.isZero ? c.labelMuted : (isOut ? c.good : c.s6);

  // Concentric rotation guide & animated twist arrows around pivot bolt
  const orbitR = 58;
  ctx.save();
  ctx.strokeStyle = alpha(zCol, cr.isZero ? 0.25 : 0.48);
  ctx.lineWidth = 2.6;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.arc(px, py, orbitR, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);

  if (!cr.isZero) {
    const spinDir = isOut ? -1 : 1;
    const spinSpeed = clamp01(Math.abs(cr.cz) / 16) * 1.3 + 0.4;
    for (let k = 0; k < 2; k++) {
      const baseA = k * Math.PI + t * spinSpeed * spinDir;
      const arcSpan = 0.75 * spinDir;
      ctx.beginPath();
      ctx.arc(px, py, orbitR, baseA, baseA + arcSpan, spinDir < 0);
      ctx.strokeStyle = zCol;
      ctx.lineWidth = 3.5;
      ctx.stroke();

      const endA = baseA + arcSpan;
      const ax = px + Math.cos(endA) * orbitR;
      const ay = py + Math.sin(endA) * orbitR;
      const tang = endA + (spinDir > 0 ? Math.PI / 2 : -Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(ax + Math.cos(tang) * 8, ay + Math.sin(tang) * 8);
      ctx.lineTo(ax + Math.cos(tang + 2.4) * 8, ay + Math.sin(tang + 2.4) * 8);
      ctx.lineTo(ax + Math.cos(tang - 2.4) * 8, ay + Math.sin(tang - 2.4) * 8);
      ctx.closePath();
      ctx.fillStyle = zCol;
      ctx.fill();
    }
  }
  ctx.restore();

  // Flat-layered Quill wrench body (flat fill + cushion + crisp rim)
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(angR);

  const shaftW = Math.max(44, lenR + 20);
  rr(ctx, -6, -14, shaftW, 28, 14);
  ctx.fillStyle = mix(c.bgSurface, c.stroke, 0.45);
  ctx.fill();
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 2.6 * L.rim;
  ctx.stroke();

  if (L.gloss > 0) {
    rr(ctx, 20, -8, Math.max(16, shaftW - 40), 4, 2);
    ctx.fillStyle = alpha(lighten(c.stroke, 0.45), 0.35);
    ctx.fill();
  }

  ctx.beginPath();
  ctx.arc(0, 0, 28, 0, TAU);
  ctx.fillStyle = mix(c.bgSurface, c.stroke, 0.62);
  ctx.fill();
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 2.8 * L.rim;
  ctx.stroke();
  ctx.restore();

  // Hexagonal brass bolt at pivot center
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + (isOut ? -t * 0.5 : isIn ? t * 0.5 : 0);
    const bx = px + Math.cos(a) * 18;
    const by = py + Math.sin(a) * 18;
    if (i === 0) ctx.moveTo(bx, by);
    else ctx.lineTo(bx, by);
  }
  ctx.closePath();
  ctx.fillStyle = c.warning;
  ctx.fill();
  ctx.strokeStyle = darken(c.warning, 0.35);
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Center +z Dot or -z Cross directly on the bolt head
  ctx.beginPath();
  ctx.arc(px, py, 10.5, 0, TAU);
  ctx.fillStyle = c.bgSurface;
  ctx.fill();
  ctx.strokeStyle = zCol;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  if (isOut) {
    ctx.beginPath();
    ctx.arc(px, py, 4.5, 0, TAU);
    ctx.fillStyle = zCol;
    ctx.fill();
  } else if (isIn) {
    ctx.beginPath();
    ctx.moveTo(px - 5, py - 5);
    ctx.lineTo(px + 5, py + 5);
    ctx.moveTo(px + 5, py - 5);
    ctx.lineTo(px - 5, py + 5);
    ctx.strokeStyle = zCol;
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();

  // Dashed extension of r past wrench handle to show angle theta
  const rExtX = rEnd.x + Math.cos(angR) * 62;
  const rExtY = rEnd.y + Math.sin(angR) * 62;
  ctx.save();
  ctx.setLineDash([6, 5]);
  ctx.strokeStyle = alpha(c.s1, 0.65);
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(rEnd.x, rEnd.y);
  ctx.lineTo(rExtX, rExtY);
  ctx.stroke();
  ctx.restore();

  // Angle arc between extended r and F
  if (lenF > 10) {
    drawAngleMarker(
      ctx, c, rEnd.x, rEnd.y, angR, angF, 34,
      cr.isMaxTorque ? c.good : c.s8,
      cr.isMaxTorque,
      `${Math.round(cr.thetaDeg)}\u00b0`,
      null,
      58
    );
  }

  // Vector r (along wrench) and Vector F (at handle end)
  vectorArrow(ctx, c, px, py, { angle: angR, length: lenR, col: c.s1, width: 4.5, head: 13 });
  if (lenF > 8) {
    vectorArrow(ctx, c, rEnd.x, rEnd.y, { angle: angF, length: lenF, col: c.s8, width: 5, head: 14 });
  }
  drawTipGrip(ctx, c, fTip.x, fTip.y, c.s8, t, o.dragId === 'tipF');

  // Outlined vector chips (legible on both Dark & Light!)
  pill(ctx, c, `r = ${cr.magA.toFixed(1)} m`, (px + rEnd.x) * 0.5, (py + rEnd.y) * 0.5 + 36, {
    variant: 'outline', tone: c.s1, size: 16, display: true,
  });
  const fLblX = Math.max(x + 68, Math.min(x + w - 282, fTip.x - 4));
  const fLblY = Math.max(y + 28, Math.min(y + h - 28, fTip.y + (fTip.y < py ? -34 : 34)));
  pill(ctx, c, `F = ${cr.magB.toFixed(1)} N`, fLblX, fLblY, {
    variant: 'outline', tone: c.s8, size: 16, display: true,
  });

  // Right-Hand Rule Inspector Card using SimLook.drawCard (no dark-only box!)
  const cardW = 218, cardH = 264;
  const cx0 = x + w - cardW - 14;
  const cy0 = y + (h - cardH) * 0.5;
  drawCard(ctx, c, cx0, cy0, cardW, cardH, 1, { accent: zCol });

  const symX = cx0 + cardW / 2;
  ctx.save();
  ctx.font = font(c, 700, 16, true);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('Right-Hand Rule (r \u00d7 F)', symX, cy0 + 18);

  // Crisp 3D symbol: Dot (+z Out) vs Cross (-z Into) -- flat, no neon blur
  const symY = cy0 + 96;
  const symR = 36;
  ctx.beginPath();
  ctx.arc(symX, symY, symR + 8, 0, TAU);
  ctx.fillStyle = alpha(zCol, 0.14);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(symX, symY, symR, 0, TAU);
  ctx.fillStyle = c.bgSurface;
  ctx.fill();
  ctx.strokeStyle = zCol;
  ctx.lineWidth = 3.6;
  ctx.stroke();

  if (isOut) {
    ctx.beginPath();
    ctx.arc(symX, symY, 11, 0, TAU);
    ctx.fillStyle = zCol;
    ctx.fill();
  } else if (isIn) {
    ctx.beginPath();
    ctx.moveTo(symX - 15, symY - 15);
    ctx.lineTo(symX + 15, symY + 15);
    ctx.moveTo(symX + 15, symY - 15);
    ctx.lineTo(symX - 15, symY + 15);
    ctx.strokeStyle = zCol;
    ctx.lineWidth = 4.8;
    ctx.lineCap = 'round';
    ctx.stroke();
  } else {
    ctx.font = font(c, 700, 24, true);
    ctx.fillStyle = c.labelMuted;
    ctx.textBaseline = 'middle';
    ctx.fillText('0', symX, symY + 1);
  }
  ctx.restore();

  // Direction chip (tinted paper + coloured rim + c.label ink -> crisp in Dark & Light!)
  const dirLabel = isOut ? '+z Out (CCW)' : isIn ? '-z Into (CW)' : 'Zero Torque';
  pill(ctx, c, dirLabel, symX, cy0 + 162, {
    variant: 'tint', tone: zCol, size: 16, display: true,
  });

  // Big Fredoka primary reading
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = font(c, 700, 24, true);
  ctx.fillStyle = c.label;
  ctx.fillText(`\u03c4 = ${cr.cz >= 0 ? '+' : ''}${cr.cz.toFixed(1)} N\u00b7m`, symX, cy0 + 190);

  ctx.font = font(c, 700, 15, false);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(`|r||F| sin ${Math.round(cr.thetaDeg)}\u00b0`, symX, cy0 + 226);
  ctx.restore();

  return {
    pivot: { x: px, y: py },
    rEnd,
    scale: scale * 0.72,
    hits: [
      { kind: 'tipF', x: fTip.x, y: fTip.y, r: 28 },
    ],
  };
}

/** Main unified SimVector stage renderer (draws directly onto the scene's paper -- no double-box). */
export function drawVectorStage(ctx, c, spec, rect, o = {}) {
  ctx.save();
  if (spec.mode === 'dot') {
    const res = drawVectorDotStage(ctx, c, spec, rect, o);
    ctx.restore();
    return res;
  }
  if (spec.mode === 'cross') {
    const res = drawVectorCrossStage(ctx, c, spec, rect, o);
    ctx.restore();
    return res;
  }
  const res = drawVectorParallelogram(ctx, c, spec, rect, o);
  ctx.restore();
  return res;
}
