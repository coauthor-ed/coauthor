/**
 * SimAtmoOceanCanvas - Flagship full-stage Physical Geography Canvas2D worlds:
 * 1. Orographic Rain Shadow: layered ocean + wave foam, sculpted multi-ridge
 *    alpine mountain with windward pine forest vs leeward desert dunes, curved
 *    temperature-tagged adiabatic airflow ribbon, billowy sunlit/shaded storm
 *    clouds, falling rain sheets, and draggable brass peak elevation grip.
 * 2. Wind Forces (PGF + Coriolis + Friction): synoptic weather map with shaded
 *    pressure contours, curving air-parcel streamlines vs dashed straight path,
 *    precision Force-Balance Compass Dial, and corner Earth Latitude inset.
 * 3. Spring vs Neap Tides: Earth-Moon-Sun orbital rig with live combining Moon
 *    & Sun gravity vectors, dual-glow tidal bulge, AND a coupled Coastal
 *    Harbour Pier & Tide-Gauge showing water literally rising & falling!
 *
 * Strictly SimLook / SimAtom theme tokens; zero hardcoded hex/rgb; ASCII-only.
 */
import { alpha, lighten, darken, mix, font, inkOn, rr, pill, vectorArrow, clamp01 } from './SimLook.js';
import { drawBall } from './SimAtom.js';
import { atmoOceanSpec } from './SimAtmoOceanSpec.js';

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;
const lerp = (a, b, t) => a + (b - a) * t;

function drawPineTree(ctx, c, tx, ty, sc) {
  ctx.save();
  const foliage = darken(c.s3, 0.25);
  const rim = lighten(c.s3, 0.32);
  ctx.fillStyle = darken(c.s3, 0.5);
  ctx.fillRect(tx - 1.4 * sc, ty - 5 * sc, 2.8 * sc, 6 * sc);
  for (let i = 0; i < 3; i++) {
    const w = (9 - i * 2.2) * sc;
    const baseY = ty - (4 + i * 5.5) * sc;
    ctx.beginPath();
    ctx.moveTo(tx, baseY - 9 * sc);
    ctx.lineTo(tx - w, baseY);
    ctx.lineTo(tx + w, baseY);
    ctx.closePath();
    ctx.fillStyle = foliage;
    ctx.fill();
    // Sunlit rim on the right (sun sits upper-right)
    ctx.beginPath();
    ctx.moveTo(tx, baseY - 9 * sc);
    ctx.lineTo(tx + w, baseY);
    ctx.strokeStyle = alpha(rim, 0.85);
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
  ctx.restore();
}

function drawLayeredCloud(ctx, c, cx, cy, scale, rainy = true) {
  ctx.save();
  const puffs = [
    [-34, 6, 17], [-16, -8, 22], [6, -12, 25], [28, -2, 20], [42, 8, 15], [8, 9, 20], [-14, 10, 18],
  ];
  // Rain-heavy dark underbelly
  ctx.fillStyle = rainy ? alpha(darken(c.accent, 0.42), 0.88) : alpha(darken(c.bgSurface, 0.15), 0.72);
  for (const [dx, dy, r] of puffs) {
    ctx.beginPath();
    ctx.arc(cx + dx * scale, cy + (dy + 5) * scale, r * scale, 0, TAU);
    ctx.fill();
  }
  // Mid body
  const mid = rainy ? mix(c.bgSurface, c.accent, 0.36) : lighten(c.bgSurface, 0.32);
  ctx.fillStyle = alpha(mid, 0.96);
  for (const [dx, dy, r] of puffs) {
    ctx.beginPath();
    ctx.arc(cx + dx * scale, cy + dy * scale, r * scale, 0, TAU);
    ctx.fill();
  }
  // Bright sunlit top puffs
  const hi = lighten(mid, 0.28);
  ctx.fillStyle = alpha(hi, 0.78);
  for (const [dx, dy, r] of [[-14, -12, 14], [6, -16, 17], [24, -6, 13]]) {
    ctx.beginPath();
    ctx.arc(cx + dx * scale, cy + dy * scale, r * scale, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawBadge(ctx, c, x, y, text, tone, variant = 'outline', anchor = 'center', size = 14) {
  return pill(ctx, c, text, x, y, {
    variant,
    tone: tone ?? c.accent,
    size: Math.max(14, size),
    display: true,
    align: anchor,
  });
}

function drawCurvedRibbon(ctx, pts, col, width, dash = null, headCol = null) {
  if (pts.length < 3) return;
  ctx.save();
  if (dash) ctx.setLineDash(dash);
  ctx.strokeStyle = col;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) * 0.5;
    const my = (pts[i].y + pts[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  const last = pts[pts.length - 1];
  const prev = pts[pts.length - 2];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  // Arrowhead at end
  const ang = Math.atan2(last.y - prev.y, last.x - prev.x);
  ctx.setLineDash([]);
  ctx.translate(last.x, last.y);
  ctx.rotate(ang);
  ctx.fillStyle = headCol || col;
  ctx.beginPath();
  ctx.moveTo(8, 0); ctx.lineTo(-7, -6); ctx.lineTo(-4, 0); ctx.lineTo(-7, 6); ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Dense polyline that follows exactly the same quad-smoothed path drawCurvedRibbon strokes. */
function ribbonPolyline(pts, seg = 12) {
  const out = [{ x: pts[0].x, y: pts[0].y }];
  let cur = pts[0];
  for (let i = 1; i < pts.length - 1; i++) {
    const cp = pts[i];
    const end = { x: (pts[i].x + pts[i + 1].x) * 0.5, y: (pts[i].y + pts[i + 1].y) * 0.5 };
    for (let k = 1; k <= seg; k++) {
      const s = k / seg, m = 1 - s;
      out.push({
        x: m * m * cur.x + 2 * m * s * cp.x + s * s * end.x,
        y: m * m * cur.y + 2 * m * s * cp.y + s * s * end.y,
      });
    }
    cur = end;
  }
  const last = pts[pts.length - 1];
  out.push({ x: last.x, y: last.y });
  return out;
}

/** Point at arc-length fraction u (0..1) along a polyline. */
function pointAlong(poly, u) {
  const L = [0];
  for (let i = 1; i < poly.length; i++) {
    L.push(L[i - 1] + Math.hypot(poly[i].x - poly[i - 1].x, poly[i].y - poly[i - 1].y));
  }
  const target = clamp01(u) * L[L.length - 1];
  for (let i = 0; i < poly.length - 1; i++) {
    if (L[i + 1] >= target) {
      const f = (target - L[i]) / ((L[i + 1] - L[i]) || 1);
      return { x: lerp(poly[i].x, poly[i + 1].x, f), y: lerp(poly[i].y, poly[i + 1].y, f) };
    }
  }
  return { x: poly[poly.length - 1].x, y: poly[poly.length - 1].y };
}

function chevron(ctx, x, y, dirUp, col, s = 5) {
  ctx.beginPath();
  ctx.moveTo(x - s, y + (dirUp ? s * 0.6 : -s * 0.6));
  ctx.lineTo(x, y + (dirUp ? -s * 0.6 : s * 0.6));
  ctx.lineTo(x + s, y + (dirUp ? s * 0.6 : -s * 0.6));
  ctx.strokeStyle = col;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

/** Beat 1: Sculpted Orographic Rain Shadow Landscape. */
function drawOrographicWorld(ctx, c, spec, rect, t) {
  const { x, y, w, h } = rect;
  const groundY = y + h - 46;
  const coastX = x + w * 0.25;
  const peakX = x + w * 0.53;
  const maxPeakH = h * 0.62;
  const peakH = (spec.peakKm / 5.0) * maxPeakH;
  const peakY = groundY - peakH;
  const lclY = groundY - (spec.lclKm / 5.0) * maxPeakH;

  ctx.save();
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  // Atmospheric gradient sky (deeper upper stratosphere -> soft coastal horizon)
  const sky = ctx.createLinearGradient(0, y, 0, groundY);
  sky.addColorStop(0, mix(c.bgDeep, c.accent, 0.22));
  sky.addColorStop(0.58, mix(c.bgSurface, c.accent, 0.14));
  sky.addColorStop(1, mix(c.bgSurface, c.warning, 0.1));
  ctx.fillStyle = sky;
  ctx.fillRect(x, y, w, h);

  // Warm sun glow in upper-right leeward sky (rain-shadow sun!)
  const sunX = x + w - 58, sunY = y + 48;
  const sg = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 72);
  sg.addColorStop(0, c.warning);
  sg.addColorStop(0.35, alpha(c.warning, 0.36));
  sg.addColorStop(1, alpha(c.warning, 0));
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.arc(sunX, sunY, 72, 0, TAU); ctx.fill();
  drawBall(ctx, c, sunX, sunY, 18, c.warning, { sheen: true });

  // Subtle altitude scale lines on far left
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = alpha(c.labelMuted, 0.78);
  ctx.textAlign = 'left';
  for (let km = 1; km <= 4; km++) {
    const zy = groundY - (km / 5.0) * maxPeakH;
    ctx.strokeStyle = alpha(c.stroke, 0.18);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + 8, zy); ctx.lineTo(x + w - 8, zy); ctx.stroke();
    ctx.fillText(`${km} km`, x + 10, zy - 4);
  }

  // Distant background mountain range silhouette for real depth
  ctx.beginPath();
  ctx.moveTo(coastX - 10, groundY + 12);
  ctx.lineTo(coastX + 68, groundY - peakH * 0.45);
  ctx.lineTo(peakX - 42, groundY - peakH * 0.78);
  ctx.lineTo(peakX + 76, groundY - peakH * 0.52);
  ctx.lineTo(x + w, groundY - 18);
  ctx.lineTo(x + w, groundY + 12);
  ctx.closePath();
  ctx.fillStyle = alpha(mix(c.bgSurface, c.accent, 0.26), 0.55);
  ctx.fill();

  // Layered Ocean Basin with animated waves
  const seaG = ctx.createLinearGradient(0, groundY - 8, 0, y + h);
  seaG.addColorStop(0, c.accent);
  seaG.addColorStop(0.5, darken(c.accent, 0.25));
  seaG.addColorStop(1, darken(c.accent, 0.5));
  ctx.fillStyle = seaG;
  ctx.beginPath();
  ctx.moveTo(x, groundY);
  for (let sx = x; sx <= coastX + 18; sx += 10) {
    ctx.lineTo(sx, groundY - 3 + Math.sin(sx * 0.1 + t * 3.4) * 2.8);
  }
  ctx.lineTo(coastX + 18, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  ctx.fill();

  // Whitecap foam sheen along ocean surface
  ctx.strokeStyle = alpha(lighten(c.accent, 0.55), 0.7);
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let sx = x + 6; sx <= coastX + 6; sx += 10) {
    const wy = groundY - 3 + Math.sin(sx * 0.1 + t * 3.4) * 2.8;
    if (sx === x + 6) ctx.moveTo(sx, wy); else ctx.lineTo(sx, wy);
  }
  ctx.stroke();

  // Animated evaporation wisps rising off warm sea
  ctx.strokeStyle = alpha(lighten(c.accent, 0.4), 0.52);
  ctx.lineWidth = 1.8;
  for (let i = 0; i < 3; i++) {
    const ex = x + 36 + i * 44;
    const rise = (t * 20 + i * 16) % 34;
    ctx.beginPath();
    ctx.moveTo(ex, groundY - 8 - rise);
    ctx.quadraticCurveTo(ex + 5, groundY - 18 - rise, ex - 3, groundY - 28 - rise);
    ctx.stroke();
  }

  // ---- Sculpted alpine massif (single silhouette, no hard seam) ----
  const wRidge = [
    { x: coastX - 6, y: groundY },
    { x: lerp(coastX, peakX, 0.28), y: groundY - peakH * 0.22 },
    { x: lerp(coastX, peakX, 0.54), y: groundY - peakH * 0.48 },
    { x: lerp(coastX, peakX, 0.78), y: groundY - peakH * 0.78 },
    { x: peakX, y: peakY },
  ];
  const lRidge = [
    { x: peakX, y: peakY },
    { x: lerp(peakX, x + w, 0.22), y: groundY - peakH * 0.66 },
    { x: lerp(peakX, x + w, 0.44), y: groundY - peakH * 0.34 },
    { x: lerp(peakX, x + w, 0.72), y: groundY - peakH * 0.1 },
    { x: x + w, y: groundY - 4 },
  ];
  const groundAtW = (px) => {
    if (px <= wRidge[0].x) return groundY;
    for (let i = 0; i < wRidge.length - 1; i++) {
      const a = wRidge[i], b = wRidge[i + 1];
      if (px <= b.x) return lerp(a.y, b.y, (px - a.x) / ((b.x - a.x) || 1));
    }
    return peakY;
  };
  const ridgeXAtY = (pts, yT) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if ((yT >= a.y && yT <= b.y) || (yT <= a.y && yT >= b.y)) {
        return lerp(a.x, b.x, (yT - a.y) / ((b.y - a.y) || 1));
      }
    }
    return pts[pts.length - 1].x;
  };
  const massifPath = () => {
    ctx.beginPath();
    ctx.moveTo(wRidge[0].x, y + h);
    for (const p of wRidge) ctx.lineTo(p.x, p.y);
    for (let i = 1; i < lRidge.length; i++) ctx.lineTo(lRidge[i].x, lRidge[i].y);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  };

  const rock = mix(darken(c.s2, 0.38), c.labelMuted, 0.42);
  const pf = clamp01((peakX - wRidge[0].x) / (x + w - wRidge[0].x));
  const mg = ctx.createLinearGradient(wRidge[0].x, 0, x + w, 0);
  mg.addColorStop(0, darken(c.s3, 0.12));
  mg.addColorStop(pf * 0.55, c.s3);
  mg.addColorStop(Math.max(pf * 0.56, pf - 0.14), mix(c.s3, rock, 0.45));
  mg.addColorStop(Math.max(pf * 0.6, pf - 0.05), mix(c.s3, rock, 0.85));
  mg.addColorStop(Math.min(0.9, pf + 0.06), mix(rock, c.s2, 0.25));
  mg.addColorStop(Math.min(0.95, pf + 0.2), mix(rock, c.s2, 0.7));
  mg.addColorStop(1, lighten(c.s2, 0.06));
  massifPath();
  ctx.fillStyle = mg;
  ctx.fill();

  ctx.save();
  massifPath();
  ctx.clip();
  // Ground-level depth shading
  const vg = ctx.createLinearGradient(0, peakY, 0, y + h);
  vg.addColorStop(0, alpha(darken(rock, 0.5), 0));
  vg.addColorStop(0.7, alpha(darken(rock, 0.5), 0.08));
  vg.addColorStop(1, alpha(darken(rock, 0.5), 0.34));
  ctx.fillStyle = vg;
  ctx.fillRect(x, peakY, w, y + h - peakY);
  // Windward shadowed rock facets (sun is upper-right)
  const spurW = { x: peakX - 6, y: groundY - peakH * 0.5 };
  ctx.fillStyle = alpha(darken(rock, 0.35), 0.42);
  ctx.beginPath();
  ctx.moveTo(peakX, peakY);
  ctx.lineTo(wRidge[3].x, wRidge[3].y);
  ctx.lineTo(lerp(wRidge[2].x, peakX, 0.5), groundY - peakH * 0.32);
  ctx.lineTo(spurW.x, spurW.y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = alpha(darken(c.s3, 0.35), 0.34);
  ctx.beginPath();
  ctx.moveTo(wRidge[2].x, wRidge[2].y);
  ctx.lineTo(lerp(wRidge[2].x, peakX, 0.38), groundY - peakH * 0.14);
  ctx.lineTo(wRidge[1].x, wRidge[1].y);
  ctx.closePath();
  ctx.fill();
  // Leeward sunlit facet + dry gully
  const spurL = { x: lerp(peakX, lRidge[1].x, 0.45), y: groundY - peakH * 0.38 };
  ctx.fillStyle = alpha(lighten(c.s2, 0.3), 0.38);
  ctx.beginPath();
  ctx.moveTo(peakX, peakY);
  ctx.lineTo(lRidge[1].x, lRidge[1].y);
  ctx.lineTo(spurL.x, spurL.y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = alpha(darken(c.s2, 0.32), 0.3);
  ctx.beginPath();
  ctx.moveTo(lRidge[1].x, lRidge[1].y);
  ctx.lineTo(lRidge[2].x, lRidge[2].y);
  ctx.lineTo(lerp(peakX, lRidge[2].x, 0.62), groundY - peakH * 0.18);
  ctx.closePath();
  ctx.fill();
  // Secondary spur crests
  ctx.strokeStyle = alpha(c.stroke, 0.28);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(wRidge[3].x, wRidge[3].y);
  ctx.lineTo(lerp(wRidge[2].x, peakX, 0.5), groundY - peakH * 0.32);
  ctx.moveTo(peakX, peakY); ctx.lineTo(spurL.x, spurL.y);
  ctx.lineTo(lerp(peakX, lRidge[2].x, 0.62), groundY - peakH * 0.18);
  ctx.stroke();
  // Leeward desert dunes + wind ripples
  ctx.fillStyle = alpha(lighten(c.s2, 0.15), 0.55);
  ctx.beginPath();
  ctx.moveTo(peakX + 86, groundY + 14);
  ctx.quadraticCurveTo(peakX + 146, groundY - 14, peakX + 206, groundY + 14);
  ctx.quadraticCurveTo(peakX + 256, groundY - 10, x + w, groundY + 10);
  ctx.lineTo(x + w, groundY + 26);
  ctx.lineTo(peakX + 86, groundY + 26);
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < 7; i++) {
    const rx0 = peakX + 92 + i * 30;
    const yb = groundY + 2 + (i % 2) * 5;
    ctx.beginPath();
    ctx.moveTo(rx0, yb);
    ctx.quadraticCurveTo(rx0 + 11, yb - 4, rx0 + 22, yb);
    ctx.strokeStyle = alpha(darken(c.s2, 0.38), 0.55);
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(rx0 + 2, yb - 2);
    ctx.quadraticCurveTo(rx0 + 11, yb - 5.5, rx0 + 20, yb - 2);
    ctx.strokeStyle = alpha(lighten(c.s2, 0.35), 0.6);
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();

  // Crisp faceted snow crest when peak >= 2.8 km
  if (spec.peakKm >= 2.8) {
    const snowH = peakH * (0.1 + clamp01((spec.peakKm - 2.8) / 2.0) * 0.16);
    const sy = peakY + snowH;
    const wFromPeak = wRidge.slice().reverse();
    const lx = ridgeXAtY(wFromPeak, sy);
    const rx = ridgeXAtY(lRidge, sy);
    const snowLit = lighten(mix(c.bgSurface, c.accent, 0.06), 0.7);
    const snowShade = mix(snowLit, c.accent, 0.32);
    const midX = peakX + 2;
    // Lit (leeward) facet
    ctx.beginPath();
    ctx.moveTo(peakX, peakY);
    ctx.lineTo(rx, sy);
    ctx.lineTo(lerp(rx, midX, 0.45), sy - snowH * 0.18);
    ctx.lineTo(lerp(rx, midX, 0.75), sy + snowH * 0.12);
    ctx.lineTo(midX, sy - snowH * 0.08);
    ctx.closePath();
    ctx.fillStyle = snowLit;
    ctx.fill();
    // Shaded (windward) facet
    ctx.beginPath();
    ctx.moveTo(peakX, peakY);
    ctx.lineTo(midX, sy - snowH * 0.08);
    ctx.lineTo(lerp(lx, midX, 0.55), sy + snowH * 0.2);
    ctx.lineTo(lerp(lx, midX, 0.3), sy - snowH * 0.15);
    ctx.lineTo(lx, sy);
    ctx.closePath();
    ctx.fillStyle = snowShade;
    ctx.fill();
    ctx.strokeStyle = alpha(c.stroke, 0.4);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(peakX, peakY); ctx.lineTo(midX, sy - snowH * 0.08); ctx.stroke();
  }

  // Windward pine forest following the actual slope
  const treeCount = spec.condenses ? 7 : 4;
  const treeX0 = coastX + 10;
  const treeX1 = lerp(coastX, peakX, spec.condenses ? 0.62 : 0.5);
  for (let i = 0; i < treeCount; i++) {
    const f = treeCount === 1 ? 0 : i / (treeCount - 1);
    const tx = lerp(treeX0, treeX1, f);
    const ty = groundAtW(tx) + 4;
    drawPineTree(ctx, c, tx, ty, 0.78 + (i % 2) * 0.16);
  }

  // Crisp ridgeline outline
  ctx.beginPath();
  ctx.moveTo(wRidge[0].x, wRidge[0].y);
  for (let i = 1; i < wRidge.length; i++) ctx.lineTo(wRidge[i].x, wRidge[i].y);
  for (let i = 1; i < lRidge.length; i++) ctx.lineTo(lRidge[i].x, lRidge[i].y);
  ctx.strokeStyle = alpha(c.stroke, 0.78);
  ctx.lineWidth = 2.2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Dashed LCL Condensation Level
  ctx.save();
  ctx.setLineDash([7, 5]);
  ctx.strokeStyle = alpha(c.accent, 0.8);
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(x + 56, lclY); ctx.lineTo(peakX - 6, lclY); ctx.stroke();
  ctx.restore();
  drawBadge(ctx, c, x + 58, lclY - 18, `LCL ${spec.lclKm} km`, c.accent, 'outline', 'left', 14);

  // Flowing curved adiabatic wind ribbons (Moist rising blue -> Dry warming amber Foehn)
  const risePts = [
    { x: x + 24, y: groundY - 34 },
    { x: coastX + 18, y: groundY - 42 },
    { x: lerp(coastX, peakX, 0.48), y: lerp(groundY, peakY, 0.46) - 24 },
    { x: peakX - 24, y: peakY - 22 },
  ];
  drawCurvedRibbon(ctx, risePts, alpha(c.accent, 0.85), 4.5, null, c.accent);

  const fallPts = [
    { x: peakX + 18, y: peakY - 20 },
    { x: lerp(peakX, x + w, 0.34), y: lerp(peakY, groundY, 0.56) - 24 },
    { x: x + w - 42, y: groundY - 32 },
  ];
  drawCurvedRibbon(ctx, fallPts, alpha(c.warning, 0.88), 4.5, [9, 6], c.warning);

  // Air-parcel tracers riding exactly on the ribbons
  const risePoly = ribbonPolyline(risePts);
  const fallPoly = ribbonPolyline(fallPts);
  for (let i = 0; i < 3; i++) {
    const u = 0.03 + ((t * 0.16 + i / 3) % 1) * 0.86;
    const rp = pointAlong(risePoly, u);
    drawBall(ctx, c, rp.x, rp.y, 5.2, rp.y < lclY ? lighten(c.accent, 0.3) : c.accent, { sheen: true });
    const fp = pointAlong(fallPoly, u);
    drawBall(ctx, c, fp.x, fp.y, 5.2, c.warning, { sheen: true });
  }

  // Billowy storm clouds + rain that lands ON the windward slope
  if (spec.condenses) {
    const intensity = clamp01((spec.peakKm - spec.lclKm) / 2.2);
    const cloudCx = lerp(coastX, peakX, 0.6);
    const cloudCy = Math.min(lclY - 16, peakY + 12);

    const dropN = Math.round(14 + intensity * 20);
    ctx.save();
    ctx.strokeStyle = alpha(lighten(c.accent, 0.15), 0.8);
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = 0; i < dropN; i++) {
      const rx = cloudCx - 62 + ((i * 31) % 116);
      if (rx >= peakX - 10) continue;
      const floorY = groundAtW(rx) - 1;
      const topY = cloudCy + 14;
      if (floorY <= topY + 6) continue;
      const ph = (t * 2.1 + i * 0.17) % 1;
      const ry = lerp(topY, floorY, ph);
      const endY = Math.min(ry + 13, floorY);
      const seg = endY - ry;
      if (seg > 1) {
        ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 5 * (seg / 13), endY); ctx.stroke();
      }
      if (ry + 13 >= floorY) {
        // splash on the slope surface
        ctx.save();
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(rx - 5 * (seg / 13), floorY, 3.2, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
    drawLayeredCloud(ctx, c, cloudCx - 22, cloudCy + 4, 0.85 + intensity * 0.22, true);
    drawLayeredCloud(ctx, c, cloudCx + 18, cloudCy - 6, 0.92 + intensity * 0.25, true);
  }

  // Temperature callout pills along the air path
  drawBadge(ctx, c, x + 78, groundY + 24, `Ocean ${spec.baseTempC}\u00b0C`, c.accent, 'tint', 'center', 14);
  drawBadge(ctx, c, lerp(coastX, peakX, 0.52), groundY + 24, spec.condenses ? `Rain ${spec.windwardRainMm} mm` : 'Windward Dry', c.s3, 'tint', 'center', 14);
  drawBadge(ctx, c, x + w - 102, groundY + 24, `Leeward ${spec.leewardTempC}\u00b0C`, c.s2, 'tint', 'center', 14);

  // Tactile draggable elevation grip at peak with crisp up/down drag cue
  const pulse = 0.5 + 0.5 * Math.sin(t * 4);
  ctx.beginPath(); ctx.arc(peakX, peakY, 15 + pulse * 3, 0, TAU);
  ctx.strokeStyle = alpha(c.warning, 0.72);
  ctx.lineWidth = 2.2;
  ctx.stroke();
  drawBall(ctx, c, peakX, peakY, 9.5, c.warning, { sheen: true });
  const cueCol = inkOn(c, c.warning);
  chevron(ctx, peakX, peakY - 3.2, true, cueCol, 3.6);
  chevron(ctx, peakX, peakY + 3.2, false, cueCol, 3.6);
  // Peak label sits to the upper-right: clear of storm clouds (left) and Foehn ribbon (below)
  const pillY = Math.max(y + 24, peakY - 44);
  drawBadge(ctx, c, peakX + 16, pillY, `Peak ${spec.peakKm.toFixed(1)} km \u00b7 ${spec.peakTempC}\u00b0C`, c.warning, 'outline', 'left', 14);

  ctx.restore();
  rr(ctx, x, y, w, h, 16);
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 2;
  ctx.stroke();

  return { peakHandle: { x: peakX, y: peakY, r: 26, groundY, maxPeakH } };
}

/** Beat 2: Synoptic Pressure Map + Curving Parcel Path + Force-Balance Dial + Globe Inset. */
function drawWindForcesWorld(ctx, c, spec, rect, t) {
  const { x, y, w, h } = rect;
  const cx = x + w * 0.46;
  const cy = y + h * 0.54;
  const dialR = 114;
  const windCol = spec.isGeostrophic ? c.good : c.accent;

  ctx.save();
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  // Barometric pressure bands (Cool Low at top -> Warm High at bottom)
  const bg = ctx.createLinearGradient(0, y, 0, y + h);
  bg.addColorStop(0, alpha(c.s1, 0.28));
  bg.addColorStop(0.5, alpha(c.bgSurface, 0.94));
  bg.addColorStop(1, alpha(c.s6, 0.24));
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  // Curved synoptic isobars
  const pressures = [992, 1000, 1008, 1016, 1024];
  pressures.forEach((hpa, idx) => {
    const iy = lerp(y + 44, y + h - 42, idx / (pressures.length - 1));
    ctx.strokeStyle = alpha(idx === 0 ? c.s1 : idx === 4 ? c.s6 : c.stroke, 0.52);
    ctx.lineWidth = idx === 0 || idx === 4 ? 2.2 : 1.5;
    ctx.beginPath();
    ctx.moveTo(x + 12, iy + 6);
    ctx.quadraticCurveTo(x + w * 0.5, iy - 10, x + w - 12, iy + 6);
    ctx.stroke();
    ctx.font = font(c, 700, 15, true);
    ctx.fillStyle = idx === 0 ? (c.s1ink ?? c.s1) : idx === 4 ? (c.s6ink ?? c.s6) : c.labelMuted;
    ctx.textAlign = 'left';
    ctx.fillText(`${hpa} hPa`, x + 18, iy - 6);
  });

  // Flowing background wind streamers across map
  const wx = spec.windVec.x, wy = -spec.windVec.y;
  const wLen = Math.hypot(wx, wy) || 1;
  const ux = wx / wLen, uy = wy / wLen;
  for (let i = 0; i < 12; i++) {
    const sx = x + 64 + ((i * 97) % (w - 130));
    const sy = y + 58 + ((i * 63) % (h - 116));
    const tr = ((t * 56 + i * 29) % 110) - 55;
    const px = sx + ux * tr, py = sy + uy * tr;
    ctx.strokeStyle = alpha(windCol, 0.36);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px - ux * 16, py - uy * 16); ctx.lineTo(px + ux * 9, py + uy * 9); ctx.stroke();
  }

  // Parcel trajectory: rises from High, turns monotonically toward the isobars
  // (right in NH, left in SH) and never dips back down into the dial.
  const dir = spec.latDeg < 0 ? -1 : 1;
  const startX = dir > 0 ? x + 104 : x + w - 150;
  const startY = y + h - 60;
  const topY = y + 80;
  ctx.save();
  ctx.setLineDash([5, 5]);
  ctx.strokeStyle = alpha(c.s6, 0.5);
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(startX, startY); ctx.lineTo(startX, y + 66); ctx.stroke();
  ctx.restore();
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.s6ink ?? c.s6;
  ctx.textAlign = 'center';
  ctx.fillText('No Coriolis', startX, y + 60);

  const mag = Math.min(90, Math.abs(spec.deflectDeg || 0)) * RAD;
  const N = 28;
  const raw = [{ x: 0, y: 0 }];
  let qx = 0, qy = 0;
  for (let i = 1; i <= N; i++) {
    const u = (i - 0.5) / N;
    const th = -Math.PI / 2 + dir * mag * Math.pow(u, 1.5);
    qx += Math.cos(th) / N;
    qy += Math.sin(th) / N;
    raw.push({ x: qx, y: qy });
  }
  const rise = Math.max(1e-3, -qy);
  const horiz = Math.abs(qx);
  const hMax = dir > 0 ? (x + w * 0.62) - startX : startX - (x + w * 0.34);
  const k = Math.min((startY - topY) / rise, horiz > 1e-3 ? hMax / horiz : Infinity);
  const curvePts = raw.map((p) => ({ x: startX + p.x * k, y: startY + p.y * k }));
  drawCurvedRibbon(ctx, curvePts, windCol, 3.6);
  const parcel = pointAlong(curvePts, ((t * 0.18) % 1) * 0.94);
  drawBall(ctx, c, parcel.x, parcel.y, 5.5, windCol, { sheen: true });

  // Precision Force-Balance Instrument Compass Dial
  ctx.beginPath(); ctx.arc(cx, cy, dialR, 0, TAU);
  ctx.fillStyle = alpha(c.bgDeep, 0.8);
  ctx.fill();
  ctx.strokeStyle = spec.isGeostrophic ? c.good : c.stroke;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  for (let a = 0; a < 360; a += 30) {
    const rad = a * RAD;
    ctx.strokeStyle = alpha(c.stroke, 0.5);
    ctx.lineWidth = a % 90 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * (dialR - 8), cy + Math.sin(rad) * (dialR - 8));
    ctx.lineTo(cx + Math.cos(rad) * dialR, cy + Math.sin(rad) * dialR);
    ctx.stroke();
  }

  const vecs = [
    [spec.pgfVec, c.s6, 'PGF'],
    [spec.corVec, c.s5, 'Coriolis'],
    [spec.fricVec, c.warning, 'Friction'],
    [spec.windVec, windCol, spec.isGeostrophic ? 'GEOSTROPHIC' : 'WIND'],
  ];
  let maxMag = 0;
  for (const [v] of vecs) if (v) maxMag = Math.max(maxMag, Math.hypot(v.x, v.y));
  const sc = Math.min(70, (dialR - 20) / (maxMag || 1));
  const labels = [];
  for (const [v, col, lbl] of vecs) {
    if (!v) continue;
    const vx = v.x * sc, vy = -v.y * sc;
    const len = Math.hypot(vx, vy);
    if (len < 10) continue;
    const ang = Math.atan2(vy, vx);
    vectorArrow(ctx, c, cx, cy, { angle: ang, length: len, col, width: 4.5, head: 13 });
    labels.push({ ang, len, col, lbl });
  }
  drawBall(ctx, c, cx, cy, 8, c.label, { sheen: true });
  // Labels: offset to the left-hand side of each arrow, SimLook outlined pills
  ctx.font = font(c, 800, 14, true);
  for (const L of labels) {
    const tw = ctx.measureText(L.lbl).width + 20;
    const bh = 26;
    const ca = Math.cos(L.ang), sa = Math.sin(L.ang);
    const nx = sa, ny = -ca;
    const ext = Math.abs(nx) * tw / 2 + Math.abs(ny) * bh / 2;
    let bx = cx + ca * L.len * 0.62 + nx * (8 + ext);
    let by = cy + sa * L.len * 0.62 + ny * (8 + ext);
    const lim = dialR + 6 - Math.hypot(tw / 2, bh / 2) * 0.55;
    const d = Math.hypot(bx - cx, by - cy);
    if (d > lim) { bx = cx + (bx - cx) / d * lim; by = cy + (by - cy) / d * lim; }
    drawBadge(ctx, c, bx, by, L.lbl, L.col, 'outline', 'center', 14);
  }

  // Corner Earth Latitude Mini-Globe Inset (landmasses, poles, active parallel)
  const gx = x + w - 70, gy = y + 72, gr = 42;
  drawBall(ctx, c, gx, gy, gr, c.accent, { sheen: true });
  ctx.save();
  ctx.beginPath(); ctx.arc(gx, gy, gr - 1, 0, TAU); ctx.clip();
  ctx.fillStyle = alpha(c.s3, 0.82);
  ctx.beginPath(); ctx.ellipse(gx - 15, gy - 17, 13, 8, 0.45, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(gx + 13, gy - 8, 8, 13, -0.25, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(gx - 8, gy + 19, 7, 11, 0.3, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(gx + 20, gy + 22, 7, 5, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = alpha(c.label, 0.5);
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(gx - gr, gy); ctx.lineTo(gx + gr, gy); ctx.stroke();
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = alpha(c.label, 0.4);
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(gx, gy - gr); ctx.lineTo(gx, gy + gr); ctx.stroke();
  ctx.restore();
  const latY = gy - Math.sin(spec.latDeg * RAD) * gr;
  ctx.strokeStyle = c.warning;
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(gx - gr, latY); ctx.lineTo(gx + gr, latY); ctx.stroke();
  ctx.restore();
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = inkOn(c, c.accent);
  ctx.textAlign = 'center';
  ctx.fillText('N', gx, gy - gr + 15);
  ctx.fillText('S', gx, gy + gr - 4);
  drawBadge(ctx, c, gx, gy + gr + 20, `${Math.abs(spec.latDeg)}\u00b0 ${spec.hemisphere}`, c.warning, 'outline', 'center', 14);
  // Hemisphere deflection hint with a tiny curved arrow
  const hy = gy + gr + 48;
  const hint = spec.latDeg === 0 ? 'No turn' : dir > 0 ? 'Right (NH)' : 'Left (SH)';
  ctx.font = font(c, 700, 15, true);
  const hw = ctx.measureText(hint).width;
  const ax = gx - hw / 2 - 6;
  ctx.fillStyle = c.s5ink ?? c.s5;
  ctx.textAlign = 'left';
  ctx.fillText(hint, ax + 8, hy + 5);
  if (spec.latDeg !== 0) {
    ctx.save();
    ctx.strokeStyle = c.s5;
    ctx.fillStyle = c.s5;
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    const bx0 = dir > 0 ? ax - 6 : ax;
    const ex = bx0 + dir * 7;
    ctx.beginPath();
    ctx.moveTo(bx0, hy + 7);
    ctx.quadraticCurveTo(bx0, hy - 3, ex, hy - 3);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ex + dir * 4, hy - 3);
    ctx.lineTo(ex - dir * 1, hy - 6.5);
    ctx.lineTo(ex - dir * 1, hy + 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Synoptic badges (Low centred, clear of the 992 hPa isobar label)
  drawBadge(ctx, c, x + w * 0.5, y + 24, 'LOW PRESSURE (992)', c.s1, 'tint', 'center', 14);
  drawBadge(ctx, c, x + w - 122, y + h - 24, 'HIGH PRESSURE (1024)', c.s6, 'tint', 'center', 14);

  ctx.restore();
  rr(ctx, x, y, w, h, 16);
  ctx.strokeStyle = spec.isGeostrophic ? c.good : c.stroke;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  return {};
}

let _tideMarks = null;
function tideMarks() {
  if (!_tideMarks) {
    try {
      _tideMarks = {
        spring: atmoOceanSpec('earth-sun-moon', { moonDeg: 0 }).tidalRangeM,
        neap: atmoOceanSpec('earth-sun-moon', { moonDeg: 90 }).tidalRangeM,
      };
    } catch (e) {
      _tideMarks = { spring: null, neap: null };
    }
  }
  return _tideMarks;
}

/** Beat 3: Earth-Moon-Sun Orbital Rig + Coupled Coastal Harbour Pier Tide Gauge. */
function drawTidesWorld(ctx, c, spec, rect, t) {
  const { x, y, w, h } = rect;
  const splitX = x + w * 0.68;
  const cx = x + (splitX - x) * 0.48;
  const cy = y + h * 0.52;
  const orbitR = Math.min((splitX - x) * 0.34, h * 0.37);
  const earthR = 44;
  const bulgeCol = spec.isSpring ? c.good : c.accent;

  ctx.save();
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  // Tinted celestial viewport (reads on Dark AND Light themes)
  const space = ctx.createRadialGradient(cx, cy, 30, cx, cy, (splitX - x) * 0.85);
  space.addColorStop(0, mix(c.bgDeep, c.accent, 0.1));
  space.addColorStop(1, mix(c.bgDeep, c.s5, 0.24));
  ctx.fillStyle = space;
  ctx.fillRect(x, y, splitX - x, h);
  for (let i = 0; i < 48; i++) {
    const sx = x + 10 + ((i * 137.5) % (splitX - x - 20));
    const sy = y + 10 + ((i * 89.3) % (h - 20));
    ctx.fillStyle = alpha(mix(c.label, c.accent, 0.3), 0.16 + (i % 4) * 0.07);
    ctx.beginPath(); ctx.arc(sx, sy, i % 5 === 0 ? 1.5 : 0.9, 0, TAU); ctx.fill();
  }
  rr(ctx, x + 6, y + 6, splitX - x - 12, h - 12, 12);
  ctx.strokeStyle = alpha(c.accent, 0.24);
  ctx.lineWidth = 1;
  ctx.stroke();

  // Crisp glowing Sun limb on the right edge of the orbital viewport
  const sunR = 92;
  const sunCx = splitX + 50;
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, splitX - x, h); ctx.clip();
  const corona = ctx.createRadialGradient(sunCx, cy, sunR * 0.92, sunCx, cy, sunR + 44);
  corona.addColorStop(0, alpha(c.warning, 0.5));
  corona.addColorStop(1, alpha(c.warning, 0));
  ctx.fillStyle = corona;
  ctx.beginPath(); ctx.arc(sunCx, cy, sunR + 44, 0, TAU); ctx.fill();
  const disk = ctx.createRadialGradient(sunCx + 20, cy, 10, sunCx, cy, sunR);
  disk.addColorStop(0, lighten(c.warning, 0.4));
  disk.addColorStop(0.7, c.warning);
  disk.addColorStop(1, darken(c.warning, 0.12));
  ctx.fillStyle = disk;
  ctx.beginPath(); ctx.arc(sunCx, cy, sunR, 0, TAU); ctx.fill();
  ctx.strokeStyle = lighten(c.warning, 0.25);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = inkOn(c, c.warning);
  ctx.textAlign = 'right';
  ctx.fillText('SUN', splitX - 8, cy - 30);

  // Labelled solar rays travelling from the limb toward Earth
  const limbX = (dy) => sunCx - Math.sqrt(Math.max(0, sunR * sunR - dy * dy));
  const rayEnd = cx + earthR + 66;
  ctx.save();
  ctx.strokeStyle = alpha(c.warning, 0.5);
  ctx.fillStyle = alpha(c.warning, 0.7);
  ctx.lineWidth = 1.6;
  for (const dy of [-62, -31, 0, 31, 62]) {
    const lx0 = limbX(dy) - 6;
    ctx.setLineDash([7, 5]);
    ctx.beginPath(); ctx.moveTo(lx0, cy + dy); ctx.lineTo(rayEnd + 4, cy + dy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(rayEnd - 4, cy + dy); ctx.lineTo(rayEnd + 4, cy + dy - 4); ctx.lineTo(rayEnd + 4, cy + dy + 4); ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  drawBadge(ctx, c, splitX - 10, y + 24, 'Sun Pull \u2192', c.warning, 'outline', 'right', 14);

  // Dashed Lunar Orbit
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, orbitR, 0, TAU);
  ctx.strokeStyle = alpha(c.stroke, 0.55);
  ctx.lineWidth = 1.8;
  ctx.setLineDash([6, 5]);
  ctx.stroke();
  ctx.restore();

  // Glowing Lunar tidal bulge (aligned to the Moon)
  const moonRad = -spec.moonDeg * RAD;
  const bulgeA = earthR + 14 + spec.bulgeMajor * 24;
  const bulgeB = earthR + 8 + (1.6 - spec.bulgeMajor) * 8;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(moonRad);
  ctx.beginPath(); ctx.ellipse(0, 0, bulgeA + 7, bulgeB + 4, 0, 0, TAU);
  ctx.fillStyle = alpha(bulgeCol, 0.16);
  ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, 0, bulgeA, bulgeB, 0, 0, TAU);
  ctx.fillStyle = alpha(bulgeCol, 0.34);
  ctx.fill();
  ctx.strokeStyle = bulgeCol;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.restore();

  // Dashed amber Solar tidal ellipse (always aligned toward the Sun)
  ctx.save();
  ctx.setLineDash([6, 4]);
  ctx.beginPath(); ctx.ellipse(cx, cy, earthR + 22, earthR + 6, 0, 0, TAU);
  ctx.fillStyle = alpha(c.warning, 0.1);
  ctx.fill();
  ctx.strokeStyle = alpha(c.warning, 0.95);
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Moon-gravity & Sun-gravity pull vectors from Earth centre
  vectorArrow(ctx, c, cx, cy, { angle: 0, length: 58, col: c.warning, width: 3.2, head: 10 });
  vectorArrow(ctx, c, cx, cy, { angle: moonRad, length: 78, col: bulgeCol, width: 3.8, head: 11 });

  // Shaded Earth with landmasses + night hemisphere (Sun on the right) + 23.5 deg axis
  drawBall(ctx, c, cx, cy, earthR, c.accent, { sheen: true });
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, earthR - 1, 0, TAU); ctx.clip();
  ctx.fillStyle = alpha(c.s3, 0.85);
  ctx.beginPath(); ctx.ellipse(cx - 12, cy - 10, 17, 12, 0.35, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(cx + 10, cy + 12, 15, 10, -0.3, 0, TAU); ctx.fill();
  ctx.fillStyle = alpha(darken(c.bgDeep, 0.4), 0.44);
  ctx.fillRect(cx - earthR, cy - earthR, earthR, earthR * 2);
  ctx.restore();

  const tilt = 23.5 * RAD;
  ctx.strokeStyle = c.warning;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx - Math.sin(tilt) * (earthR + 12), cy + Math.cos(tilt) * (earthR + 12));
  ctx.lineTo(cx + Math.sin(tilt) * (earthR + 12), cy - Math.cos(tilt) * (earthR + 12));
  ctx.stroke();

  // Bulge legend (top-left)
  ctx.save();
  ctx.font = font(c, 700, 15, true);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 2.6;
  ctx.setLineDash([5, 3]);
  ctx.strokeStyle = c.warning;
  ctx.beginPath(); ctx.moveTo(x + 16, y + 22); ctx.lineTo(x + 38, y + 22); ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeStyle = bulgeCol;
  ctx.beginPath(); ctx.moveTo(x + 16, y + 44); ctx.lineTo(x + 38, y + 44); ctx.stroke();
  ctx.fillStyle = c.label;
  ctx.fillText('Solar bulge', x + 44, y + 22);
  ctx.fillText('Lunar bulge', x + 44, y + 44);
  ctx.restore();

  // Draggable Moon with sunlit right hemisphere & grab halo
  const mx = cx + Math.cos(moonRad) * orbitR;
  const my = cy + Math.sin(moonRad) * orbitR;
  const pulse = 0.5 + 0.5 * Math.sin(t * 4);
  ctx.beginPath(); ctx.arc(mx, my, 21 + pulse * 3, 0, TAU);
  ctx.strokeStyle = alpha(spec.isSpring ? c.good : c.warning, 0.78);
  ctx.lineWidth = 2.4;
  ctx.stroke();
  drawBall(ctx, c, mx, my, 15, c.labelMuted, { sheen: false });
  ctx.save();
  ctx.beginPath(); ctx.arc(mx, my, 14.5, -Math.PI / 2, Math.PI / 2); ctx.closePath();
  ctx.fillStyle = lighten(c.warning, 0.35);
  ctx.fill();
  ctx.restore();
  drawBadge(ctx, c, mx, my + 32, 'Moon (Drag)', c.warning, 'outline', 'center', 14);

  // RIGHT PANEL: COASTAL HARBOUR PIER & LIVE TIDE GAUGE
  const px0 = splitX, pw = x + w - splitX;
  const hSky = ctx.createLinearGradient(0, y, 0, y + h);
  hSky.addColorStop(0, mix(c.bgSurface, c.accent, 0.22));
  hSky.addColorStop(0.55, alpha(c.bgSurface, 0.94));
  hSky.addColorStop(1, darken(c.bgSurface, 0.2));
  ctx.fillStyle = hSky;
  ctx.fillRect(px0, y, pw, h);

  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(px0, y); ctx.lineTo(px0, y + h); ctx.stroke();

  ctx.font = font(c, 800, 16, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.fillText('Coastal Tide Gauge', px0 + pw / 2, y + 28);

  const pierY = y + 114;
  const baseWaterY = y + h - 44;
  const maxRise = h - 186;
  const tideFrac = clamp01(spec.tidalRangeM / 5.0);
  const waterY = baseWaterY - tideFrac * maxRise;
  const levelY = (m) => baseWaterY - (clamp01(m / 5)) * maxRise;

  // Seabed
  ctx.fillStyle = mix(darken(c.s2, 0.35), c.bgSurface, 0.25);
  ctx.beginPath();
  ctx.moveTo(px0, y + h - 10);
  ctx.quadraticCurveTo(px0 + pw * 0.5, y + h - 20, x + w, y + h - 14);
  ctx.lineTo(x + w, y + h); ctx.lineTo(px0, y + h); ctx.closePath();
  ctx.fill();

  // Stone quay with mortar courses, bollard & harbour light
  const qx = x + w - 46;
  const stone = mix(c.labelMuted, c.bgSurface, 0.45);
  ctx.fillStyle = stone;
  ctx.fillRect(qx, pierY - 4, x + w - qx, y + h - pierY + 4);
  ctx.strokeStyle = alpha(c.stroke, 0.4);
  ctx.lineWidth = 1;
  for (let r = 0; pierY + r * 18 < y + h; r++) {
    const ry = pierY - 4 + r * 18;
    ctx.beginPath(); ctx.moveTo(qx, ry); ctx.lineTo(x + w, ry); ctx.stroke();
    const off = r % 2 ? 12 : 26;
    ctx.beginPath(); ctx.moveTo(qx + off, ry); ctx.lineTo(qx + off, ry + 18); ctx.stroke();
  }
  rr(ctx, qx - 4, pierY - 11, x + w - qx + 8, 8, 3);
  ctx.fillStyle = lighten(stone, 0.18);
  ctx.fill();
  ctx.strokeStyle = alpha(c.stroke, 0.55);
  ctx.stroke();
  // Bollard
  rr(ctx, qx + 6, pierY - 23, 10, 12, 3);
  ctx.fillStyle = darken(c.labelMuted, 0.25);
  ctx.fill();
  ctx.beginPath(); ctx.ellipse(qx + 11, pierY - 23, 7, 2.6, 0, 0, TAU); ctx.fill();
  // Harbour light
  ctx.fillStyle = c.labelMuted;
  ctx.fillRect(qx + 28, pierY - 52, 4, 41);
  const lampY = pierY - 58;
  const lampG = ctx.createRadialGradient(qx + 30, lampY, 2, qx + 30, lampY, 22);
  lampG.addColorStop(0, alpha(c.warning, 0.7));
  lampG.addColorStop(1, alpha(c.warning, 0));
  ctx.fillStyle = lampG;
  ctx.beginPath(); ctx.arc(qx + 30, lampY, 22, 0, TAU); ctx.fill();
  rr(ctx, qx + 24, lampY - 7, 12, 13, 3);
  ctx.fillStyle = alpha(c.warning, 0.95);
  ctx.fill();
  ctx.strokeStyle = darken(c.labelMuted, 0.3);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = darken(c.labelMuted, 0.3);
  ctx.beginPath(); ctx.moveTo(qx + 22, lampY - 7); ctx.lineTo(qx + 30, lampY - 13); ctx.lineTo(qx + 38, lampY - 7); ctx.closePath(); ctx.fill();

  // Cross-braced timber pilings
  const wood = darken(c.s2, 0.35);
  const piles = [px0 + 70, px0 + 116];
  ctx.strokeStyle = darken(c.s2, 0.48);
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let lv = 0; lv < 3; lv++) {
    const y0 = pierY + 8 + lv * 72, y1 = Math.min(y + h - 16, y0 + 66);
    if (y0 >= y1) continue;
    ctx.beginPath();
    ctx.moveTo(piles[0] + 4, y0); ctx.lineTo(piles[1] + 4, y1);
    ctx.moveTo(piles[1] + 4, y0); ctx.lineTo(piles[0] + 4, y1);
    ctx.moveTo(piles[1] + 4, y0); ctx.lineTo(qx, y1);
    ctx.stroke();
  }
  for (const pxp of piles) {
    ctx.fillStyle = wood;
    ctx.fillRect(pxp, pierY, 9, y + h - pierY);
    ctx.fillStyle = alpha(lighten(c.s2, 0.2), 0.6);
    ctx.fillRect(pxp + 1, pierY, 2, y + h - pierY);
  }
  // Pier deck with plank seams
  const deckX = px0 + 10;
  rr(ctx, deckX, pierY - 10, qx - deckX + 2, 12, 3);
  ctx.fillStyle = c.s2;
  ctx.fill();
  ctx.strokeStyle = darken(c.s2, 0.4);
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.strokeStyle = alpha(darken(c.s2, 0.4), 0.6);
  ctx.lineWidth = 1;
  for (let px = deckX + 12; px < qx - 4; px += 12) {
    ctx.beginPath(); ctx.moveTo(px, pierY - 9); ctx.lineTo(px, pierY + 1); ctx.stroke();
  }

  // Translucent animated coastal water (pilings stay visible beneath)
  const wg = ctx.createLinearGradient(0, waterY, 0, y + h);
  wg.addColorStop(0, alpha(bulgeCol, 0.58));
  wg.addColorStop(1, alpha(darken(bulgeCol, 0.45), 0.84));
  ctx.fillStyle = wg;
  ctx.beginPath();
  ctx.moveTo(px0, waterY);
  for (let wx2 = px0; wx2 <= x + w; wx2 += 10) {
    ctx.lineTo(wx2, waterY + Math.sin(wx2 * 0.1 + t * 3.8) * 3);
  }
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(px0, y + h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = alpha(lighten(bulgeCol, 0.45), 0.85);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let wx2 = px0; wx2 <= x + w; wx2 += 10) {
    const yy = waterY + Math.sin(wx2 * 0.1 + t * 3.8) * 3;
    if (wx2 === px0) ctx.moveTo(wx2, yy); else ctx.lineTo(wx2, yy);
  }
  ctx.stroke();

  // Floating buoy between the pilings
  const buoyX = px0 + 94;
  const buoyY = waterY + Math.sin(buoyX * 0.1 + t * 3.8) * 3 - 4;
  drawBall(ctx, c, buoyX, buoyY, 8, c.s6, { sheen: true });

  // Neap / Spring high-water benchmarks
  const marks = tideMarks();
  const gaugeX = px0 + 16, gW = 12;
  ctx.font = font(c, 700, 15, true);
  for (const [val, col, name] of [[marks.neap, c.s5, 'Neap'], [marks.spring, c.good, 'Spring']]) {
    if (typeof val !== 'number') continue;
    const by = levelY(val);
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(gaugeX + gW + 40, by); ctx.lineTo(qx - 4, by); ctx.stroke();
    ctx.restore();
    const tw = ctx.measureText(name).width + 12;
    rr(ctx, qx - 6 - tw, by - 22, tw, 20, 6);
    ctx.fillStyle = c.bgSurface;
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = c.label;
    ctx.textAlign = 'right';
    ctx.fillText(name, qx - 12, by - 7);
  }

  // High-contrast painted tide staff IN FRONT of the water
  const staffTop = pierY + 2, staffBot = baseWaterY + 10;
  rr(ctx, gaugeX - 2, staffTop - 2, gW + 4, staffBot - staffTop + 4, 3);
  ctx.fillStyle = c.bgSurface;
  ctx.fill();
  ctx.strokeStyle = c.label;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  for (let k = 0; k < 10; k++) {
    const yA = levelY(k * 0.5), yB = levelY((k + 1) * 0.5);
    ctx.fillStyle = k % 2 === 0 ? c.bad : c.bgSurface;
    ctx.fillRect(gaugeX, yB, gW, yA - yB);
  }
  ctx.font = font(c, 700, 15, true);
  ctx.textAlign = 'left';
  for (let m = 0; m <= 5; m++) {
    const gy = levelY(m);
    ctx.strokeStyle = c.label;
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(gaugeX - 2, gy); ctx.lineTo(gaugeX + gW + 4, gy); ctx.stroke();
    const txt = `${m}m`;
    const tw = ctx.measureText(txt).width + 8;
    rr(ctx, gaugeX + gW + 5, gy - 10, tw, 20, 5);
    ctx.fillStyle = c.bgSurface;
    ctx.fill();
    ctx.strokeStyle = alpha(c.stroke, 0.6);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = c.label;
    ctx.fillText(txt, gaugeX + gW + 9, gy + 5);
  }
  // Live water-level pointer on the staff
  ctx.beginPath();
  ctx.moveTo(gaugeX - 3, waterY);
  ctx.lineTo(gaugeX - 10, waterY - 5);
  ctx.lineTo(gaugeX - 10, waterY + 5);
  ctx.closePath();
  ctx.fillStyle = bulgeCol;
  ctx.fill();
  ctx.strokeStyle = c.label;
  ctx.lineWidth = 1;
  ctx.stroke();

  drawBadge(ctx, c, px0 + pw / 2, y + h - 24, `Tide ${spec.tidalRangeM} m`, bulgeCol, 'tint', 'center', 15);

  ctx.restore();
  rr(ctx, x, y, w, h, 16);
  ctx.strokeStyle = spec.isSpring ? c.good : c.stroke;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  return { moonHandle: { x: mx, y: my, r: 26, cx, cy, orbitR } };
}

/** Unified dispatcher matching batch-4c API. */
export function drawAtmoOcean(ctx, c, spec, rect, t = 0, o = {}) {
  if (spec.kind === 'vertical-section') return drawOrographicWorld(ctx, c, spec, rect, t, o);
  if (spec.kind === 'wind-forces') return drawWindForcesWorld(ctx, c, spec, rect, t, o);
  return drawTidesWorld(ctx, c, spec, rect, t, o);
}
