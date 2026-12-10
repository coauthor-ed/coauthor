/**
 * SimFieldCanvas - Flagship Lab-Bench 2D Canvas renderer for Electric,
 * Magnetic & Current-Wire Vector Fields (matching N8 Circuit & N17 Optics
 * lab-bench craft):
 * - Mounted lab bench board with subtle coordinate dot grid & brass corner screws
 * - Volumetric radial charge-potential glow, equipotential rings & draggable
 *   test-charge force probe (F = q0 E)
 * - 4-layer SimApparatus bar magnet with closed N->S external & S->N internal
 *   loops, dense iron filings & precision N/E/S/W brass plotting compass
 * - Copper current-wire piercing test plane with 4 orbiting synced compasses
 *
 * Strictly SimLook / SimApparatus / SimAtom tokens; zero hex/rgb; ASCII-only.
 */
import { alpha, lighten, darken, font, inkOn, rr, pill, vectorArrow } from './SimLook.js';
import { drawMagnet, drawCharge } from './SimApparatus.js';
import { drawBall } from './SimAtom.js';
import { evalFieldAt } from './SimFieldSpec.js';

const TAU = Math.PI * 2;

function drawArrowChevron(ctx, x, y, ang, size, col) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.72, -size * 0.58);
  ctx.lineTo(-size * 0.32, 0);
  ctx.lineTo(-size * 0.72, size * 0.58);
  ctx.closePath();
  ctx.fillStyle = col;
  ctx.fill();
  ctx.restore();
}

/** Precision brass plotting compass with N/E/S/W dial ticks & live needle! */
function drawPrecisionCompass(ctx, c, cx, cy, angle, radius = 24, showTicks = true) {
  ctx.save();
  // Drop shadow
  ctx.beginPath(); ctx.arc(cx, cy + 3, radius + 3, 0, TAU);
  ctx.fillStyle = alpha(darken(c.bgDeep, 0.5), 0.42);
  ctx.fill();
  // Outer brass bezel
  ctx.beginPath(); ctx.arc(cx, cy, radius + 3, 0, TAU);
  ctx.fillStyle = c.warning;
  ctx.fill();
  // Inner watch dial
  ctx.beginPath(); ctx.arc(cx, cy, radius - 2, 0, TAU);
  ctx.fillStyle = c.bgSurface;
  ctx.fill();
  ctx.strokeStyle = alpha(c.stroke, 0.75);
  ctx.lineWidth = 1.4;
  ctx.stroke();

  if (showTicks) {
    for (let a = 0; a < 360; a += 45) {
      const r = (a * Math.PI) / 180;
      const inner = a % 90 === 0 ? radius - 7 : radius - 5;
      ctx.strokeStyle = alpha(c.labelMuted, 0.75);
      ctx.lineWidth = a % 90 === 0 ? 1.6 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(r) * inner, cy + Math.sin(r) * inner);
      ctx.lineTo(cx + Math.cos(r) * (radius - 2.5), cy + Math.sin(r) * (radius - 2.5));
      ctx.stroke();
    }
  }

  // Needle pointing cleanly along local B(x,y)
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(radius - 5, 0); ctx.lineTo(0, -4.8); ctx.lineTo(0, 4.8); ctx.closePath();
  ctx.fillStyle = c.s6;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-(radius - 5), 0); ctx.lineTo(0, -4.8); ctx.lineTo(0, 4.8); ctx.closePath();
  ctx.fillStyle = c.s1;
  ctx.fill();
  ctx.beginPath(); ctx.arc(0, 0, 3.2, 0, TAU);
  ctx.fillStyle = c.warning;
  ctx.fill();

  // Glass crescent specular glint
  ctx.rotate(-angle);
  ctx.beginPath();
  ctx.arc(-radius * 0.22, -radius * 0.22, radius * 0.42, Math.PI, Math.PI * 1.6);
  ctx.strokeStyle = alpha(lighten(c.bgSurface, 0.7), 0.45);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

/** Copper current-carrying conductor cross-section with high-contrast dot / cross. */
function drawCurrentWire(ctx, c, s) {
  const r = 26;
  const isOut = s.kind === 'wire-out';
  const col = isOut ? c.s6 : c.s1;
  // Soft current magnetic aura
  const aura = ctx.createRadialGradient(s.x, s.y, r, s.x, s.y, r * 2.6);
  aura.addColorStop(0, alpha(col, 0.3));
  aura.addColorStop(1, alpha(col, 0));
  ctx.fillStyle = aura;
  ctx.beginPath(); ctx.arc(s.x, s.y, r * 2.6, 0, TAU); ctx.fill();

  // Outer copper jacket
  drawBall(ctx, c, s.x, s.y, r, c.warning, { sheen: true });
  ctx.save();
  ctx.beginPath(); ctx.arc(s.x, s.y, r - 6, 0, TAU);
  ctx.fillStyle = c.bgSurface;
  ctx.fill();
  ctx.strokeStyle = col;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  if (isOut) {
    ctx.beginPath(); ctx.arc(s.x, s.y, 6.5, 0, TAU);
    ctx.fillStyle = col;
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(s.x - 8, s.y - 8); ctx.lineTo(s.x + 8, s.y + 8);
    ctx.moveTo(s.x + 8, s.y - 8); ctx.lineTo(s.x - 8, s.y + 8);
    ctx.lineWidth = 3.6;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

/** Main flagship Field renderer. */
export function drawField(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const hits = [];

  ctx.save();
  rr(ctx, x, y, w, h, 12);
  ctx.clip();

  // Volumetric radial potential halos & dashed equipotential contours for electric charges
  if (spec.kind === 'electric') {
    for (const s of spec.sources || []) {
      if (s.kind !== 'charge') continue;
      const col = (s.q ?? 1) >= 0 ? c.s6 : c.s1;
      const g = ctx.createRadialGradient(s.x, s.y, 14, s.x, s.y, 118);
      g.addColorStop(0, alpha(col, 0.28));
      g.addColorStop(0.55, alpha(col, 0.08));
      g.addColorStop(1, alpha(col, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(s.x, s.y, 118, 0, TAU); ctx.fill();

      // Subtle dashed equipotential circles near each charge
      ctx.save();
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = alpha(col, 0.26);
      ctx.lineWidth = 1.2;
      for (const er of [44, 72]) {
        ctx.beginPath(); ctx.arc(s.x, s.y, er, 0, TAU); ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Iron filings texture (oriented tangent to B(x,y))
  if (spec.filings && spec.filings.length) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.8;
    for (const f of spec.filings) {
      const dx = Math.cos(f.ang) * f.len * 0.52;
      const dy = Math.sin(f.ang) * f.len * 0.52;
      ctx.strokeStyle = alpha(c.labelMuted, f.alpha);
      ctx.beginPath(); ctx.moveTo(f.x - dx, f.y - dy); ctx.lineTo(f.x + dx, f.y + dy); ctx.stroke();
    }
    ctx.restore();
  }

  // Glowing volumetric RK4 field lines (soft outer glow + crisp inner core!)
  const lineCol = spec.kind === 'magnetic' ? c.accent : spec.kind === 'gravitational' ? c.s3 : c.s1;
  for (const ln of spec.lines || []) {
    const pts = ln.pts;
    if (!pts || pts.length < 2) continue;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    if (ln.internal) {
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = alpha(c.warning, 0.85);
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.strokeStyle = alpha(lineCol, 0.18);
      ctx.lineWidth = 5.2;
      ctx.stroke();
      ctx.strokeStyle = alpha(lineCol, 0.82);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();

    if (ln.internal) {
      const a = Math.atan2(pts[2].y - pts[0].y, pts[2].x - pts[0].x);
      drawArrowChevron(ctx, pts[1].x, pts[1].y, a, 5.5, c.warning);
    } else if (ln.closed) {
      const nArr = 4;
      const shift = Math.floor((t * 8) % pts.length);
      for (let k = 0; k < nArr; k++) {
        const idx = (Math.floor((k / nArr) * (pts.length - 1)) + shift) % (pts.length - 1);
        const p0 = pts[idx], p1 = pts[idx + 1];
        drawArrowChevron(ctx, p0.x, p0.y, Math.atan2(p1.y - p0.y, p1.x - p0.x), 6.5, lineCol);
      }
    } else if (pts.length > 10) {
      for (const frac of [0.32, 0.68]) {
        const idx = Math.min(pts.length - 2, Math.floor(pts.length * frac));
        const p0 = pts[idx], p1 = pts[idx + 1];
        drawArrowChevron(ctx, p0.x, p0.y, Math.atan2(p1.y - p0.y, p1.x - p0.x), 5.8, lineCol);
      }
    }
  }

  // Gaussian / Amperian closed surface overlay
  if (spec.closedSurface) {
    const cs = spec.closedSurface;
    const aud = spec.surfaceAudit;
    const isZero = aud && (spec.kind === 'electric' ? Math.abs(aud.qEnc) < 0.01 : Math.abs(aud.iEnc) < 0.01);
    const surfCol = isZero ? c.good : c.warning;
    ctx.save();
    ctx.beginPath(); ctx.arc(cs.x, cs.y, cs.r, 0, TAU);
    ctx.fillStyle = alpha(surfCol, 0.11);
    ctx.fill();
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = surfCol;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.restore();

    // Clean pill caption on top of surface
    const lbl = spec.kind === 'electric'
      ? `Gaussian  \u00b7  Q_enc = ${aud.qEnc >= 0 ? '+' : ''}${aud.qEnc}q`
      : `Amperian  \u00b7  I_enc = ${aud.iEnc >= 0 ? '+' : ''}${aud.iEnc} A`;
    const ly = Math.max(y + 24, cs.y - cs.r - 18);
    pill(ctx, c, lbl, cs.x, ly, { variant: 'outline', tone: surfCol, size: 15, display: true });
    hits.push({ kind: 'surface', x: cs.x, y: cs.y, r: cs.r });
  }

  // 4 synced miniature plotting compasses around Current Wire at diagonal NE/SE/SW/NW (clear of top label!)
  for (const s of spec.sources || []) {
    if (s.kind === 'wire-out' || s.kind === 'wire-in') {
      for (const deg of [45, 135, 225, 315]) {
        const a = (deg * Math.PI) / 180;
        const cx = s.x + Math.cos(a) * 128;
        const cy = s.y + Math.sin(a) * 128;
        const v = evalFieldAt(spec, cx, cy);
        drawPrecisionCompass(ctx, c, cx, cy, Math.atan2(v.fy, v.fx), 16, false);
      }
    }
  }

  // Draw physical sources (reusing SimApparatus drawCharge & drawMagnet)
  for (const s of spec.sources || []) {
    if (s.kind === 'charge') {
      const plus = (s.q ?? 1) >= 0;
      drawCharge(ctx, c, { x: s.x, y: s.y, r: 23, sign: plus ? '+' : '-', tone: plus ? 6 : 1 });
      hits.push({ kind: 'source', id: s.id, x: s.x, y: s.y, r: 28 });
    } else if (s.kind === 'bar-magnet') {
      drawMagnet(ctx, c, { x: s.x, y: s.y, w: s.len ?? 148, h: s.thick ?? 44, angle: s.angle ?? 0 });
      for (const ln of spec.lines || []) {
        if (!ln.internal) continue;
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = alpha(lighten(c.warning, 0.2), 0.78);
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(ln.pts[0].x, ln.pts[0].y); ctx.lineTo(ln.pts[2].x, ln.pts[2].y); ctx.stroke();
        ctx.restore();
      }
      hits.push({ kind: 'source', id: s.id, x: s.x, y: s.y, r: 44 });
    } else if (s.kind === 'wire-out' || s.kind === 'wire-in') {
      drawCurrentWire(ctx, c, s);
      hits.push({ kind: 'source', id: s.id, x: s.x, y: s.y, r: 30 });
    }
  }

  // Draggable Test-Charge Force Probe (F = q0 E) in electric beat!
  if (o.testProbe && spec.kind === 'electric') {
    const tp = o.testProbe;
    const v = evalFieldAt(spec, tp.x, tp.y);
    if (v.mag > 1e-4) {
      const ang = Math.atan2(v.fy, v.fx);
      const len = Math.max(28, Math.min(72, v.mag * 32));
      vectorArrow(ctx, c, tp.x, tp.y, { angle: ang, length: len, col: c.good, width: 4, head: 12 });
      pill(ctx, c, 'F = q\u2080E', tp.x + Math.cos(ang) * (len + 36), tp.y + Math.sin(ang) * (len + 24), {
        variant: 'tint', tone: c.good, size: 14, display: true,
      });
    }
    drawBall(ctx, c, tp.x, tp.y, 14, c.good, { sheen: true });
    ctx.font = font(c, 900, 14, true);
    ctx.fillStyle = inkOn(c, c.good);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('+q', tp.x, tp.y + 0.5);
    hits.push({ kind: 'probe', x: tp.x, y: tp.y, r: 24 });
  }

  // Draggable Precision Brass Plotting Compass
  if (spec.compass) {
    drawPrecisionCompass(ctx, c, spec.compass.x, spec.compass.y, spec.compassAngle ?? 0, 24, true);
    pill(ctx, c, 'Drag Compass', spec.compass.x, spec.compass.y + 44, {
      variant: 'outline', tone: c.warning, size: 14, display: true,
    });
    hits.push({ kind: 'compass', x: spec.compass.x, y: spec.compass.y, r: 30 });
  }

  ctx.restore();

  return { hits };
}
