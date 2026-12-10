/**
 * SimTopoCanvas - Flagship 2D Canvas renderer for Topographic Contours,
 * Live A-B Terrain Profile Slicer & Curved-Ridge Slope Gradient Lab.
 *
 * Strictly closed SimLook / SimAtom theme tokens; zero hex/rgb; ASCII-only.
 */
import { alpha, lighten, darken, mix, luma, font, inkOn, rr, pill, chipRow, drawCard, clamp01 } from './SimLook.js';
import { drawBall } from './SimAtom.js';
import { valleyStreamU } from './SimTopoSpec.js';

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;

const isLightTheme = (c) => luma(c.bgDeep) > 0.5;
const darkInk = (c) => (isLightTheme(c) ? c.label : c.bgDeep);
const lightInk = (c) => (isLightTheme(c) ? c.bgDeep : c.label);

/** Hypsometric elevation ramp with directional NW hillshading using closed tokens. */
function hypsometricColor(c, normZ, shade = 0) {
  const z = clamp01(normZ);
  let base;
  if (z < 0.28) {
    base = mix(darken(c.s3, 0.30), c.s3, z / 0.28);
  } else if (z < 0.56) {
    base = mix(c.s3, c.s2, (z - 0.28) / 0.28);
  } else if (z < 0.82) {
    base = mix(c.s2, c.s6, (z - 0.56) / 0.26);
  } else {
    base = mix(c.s6, lighten(c.s2, 0.45), (z - 0.82) / 0.18);
  }
  if (shade > 0) return lighten(base, Math.min(0.26, shade * 0.26));
  if (shade < 0) return darken(base, Math.min(0.30, -shade * 0.30));
  return base;
}

/** Authentic dark sepia/umber contour ink readable on hypsometric terrain in both themes. */
function contourInk(c, isIndex) {
  const umber = darken(mix(c.s6, c.s2, 0.45), 0.68);
  const ink = mix(umber, darkInk(c), 0.42);
  return alpha(ink, isIndex ? 0.94 : 0.52);
}

function drawPillTag(ctx, c, x, y, text, tone, variant = 'outline', px = 14) {
  const box = pill(ctx, c, text, x, y, {
    variant,
    tone: tone ?? c.accent,
    size: Math.max(14, px),
    display: true,
  });
  return { x: box.x0, y: box.y0, w: box.w, h: box.h };
}

/** Draw a crisp survey triangulation station symbol (outer + inner triangle + center dot). */
function drawSurveyTriangle(ctx, c, sx, sy) {
  ctx.save();
  const dk = darkInk(c);
  const lt = lightInk(c);
  ctx.beginPath();
  ctx.moveTo(sx, sy - 7.5);
  ctx.lineTo(sx - 6.8, sy + 5.2);
  ctx.lineTo(sx + 6.8, sy + 5.2);
  ctx.closePath();
  ctx.fillStyle = alpha(lt, 0.94);
  ctx.fill();
  ctx.strokeStyle = dk;
  ctx.lineWidth = 1.9;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(sx, sy + 1.2, 1.8, 0, TAU);
  ctx.fillStyle = c.s6;
  ctx.fill();
  ctx.restore();
}

/** Draw a crisp double-headed vertical VI arrow or horizontal HE bracket. */
function drawVerticalDoubleArrow(ctx, x, y0, y1, col) {
  const top = Math.min(y0, y1);
  const bot = Math.max(y0, y1);
  if (bot - top < 8) return;
  ctx.save();
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(x, top + 4);
  ctx.lineTo(x, bot - 4);
  ctx.stroke();
  // Top arrowhead
  ctx.beginPath();
  ctx.moveTo(x, top);
  ctx.lineTo(x - 4.2, top + 7);
  ctx.lineTo(x + 4.2, top + 7);
  ctx.closePath();
  ctx.fill();
  // Bottom arrowhead
  ctx.beginPath();
  ctx.moveTo(x, bot);
  ctx.lineTo(x - 4.2, bot - 7);
  ctx.lineTo(x + 4.2, bot - 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHorizontalBracket(ctx, x0, x1, y, col, tickH = 5) {
  if (x1 - x0 < 16) return;
  ctx.save();
  ctx.strokeStyle = col;
  ctx.fillStyle = col;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(x0, y - tickH);
  ctx.lineTo(x0, y);
  ctx.lineTo(x1, y);
  ctx.lineTo(x1, y - tickH);
  ctx.stroke();
  // Small inward arrowheads
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x0 + 5.5, y - 3);
  ctx.lineTo(x0 + 5.5, y + 3);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x1 - 5.5, y - 3);
  ctx.lineTo(x1 - 5.5, y + 3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Check AABB overlap with padding for zero-collision label placement. */
function boxesOverlap(a, b, pad = 4) {
  return !(
    a.x + a.w + pad < b.x ||
    b.x + b.w + pad < a.x ||
    a.y + a.h + pad < b.y ||
    b.y + b.h + pad < a.y
  );
}

/** Shortest distance from point (px, py) to segment (x1, y1)-(x2, y2). */
function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = clamp01(((px - x1) * dx + (py - y1) * dy) / lenSq);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** Draw geological strata bands clipped underneath a terrain profile polygon. */
function drawGeologicalStrata(ctx, c, plotX, plotY, plotW, plotH, curvePts) {
  if (curvePts.length < 2) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(plotX, plotY + plotH);
  for (let i = 0; i < curvePts.length; i++) {
    ctx.lineTo(curvePts[i].x, curvePts[i].y);
  }
  ctx.lineTo(plotX + plotW, plotY + plotH);
  ctx.closePath();
  ctx.clip();

  // Base gradient fill
  const baseG = ctx.createLinearGradient(0, plotY, 0, plotY + plotH);
  baseG.addColorStop(0, alpha(c.s3, 0.72));
  baseG.addColorStop(0.32, alpha(c.s2, 0.68));
  baseG.addColorStop(0.68, alpha(c.s6, 0.56));
  baseG.addColorStop(1, alpha(darken(c.s5, 0.35), 0.65));
  ctx.fillStyle = baseG;
  ctx.fillRect(plotX, plotY, plotW, plotH);

  // Layered sedimentary geological strata bands following subtle bedding planes
  const strata = [
    { yFrac: 0.24, amp: 5, freq: 1.5, phase: 0.2, col: alpha(c.s2, 0.42), line: alpha(darken(c.s2, 0.32), 0.55) },
    { yFrac: 0.48, amp: 7, freq: 1.9, phase: 1.1, col: alpha(c.s6, 0.36), line: alpha(darken(c.s6, 0.35), 0.52) },
    { yFrac: 0.74, amp: 5, freq: 1.4, phase: 2.3, col: alpha(darken(c.s5, 0.32), 0.45), line: alpha(darken(c.s5, 0.45), 0.55) },
  ];
  for (const st of strata) {
    ctx.beginPath();
    ctx.moveTo(plotX, plotY + plotH);
    for (let i = 0; i <= 32; i++) {
      const f = i / 32;
      const sx = plotX + f * plotW;
      const sy = plotY + plotH * st.yFrac + Math.sin(f * Math.PI * st.freq + st.phase) * st.amp;
      ctx.lineTo(sx, sy);
    }
    ctx.lineTo(plotX + plotW, plotY + plotH);
    ctx.closePath();
    ctx.fillStyle = st.col;
    ctx.fill();

    // Crisp bedding line
    ctx.beginPath();
    for (let i = 0; i <= 32; i++) {
      const f = i / 32;
      const sx = plotX + f * plotW;
      const sy = plotY + plotH * st.yFrac + Math.sin(f * Math.PI * st.freq + st.phase) * st.amp;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.strokeStyle = st.line;
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }

  // Fine diagonal sandstone hatch lines inside mid-band
  ctx.strokeStyle = alpha(darkInk(c), 0.14);
  ctx.lineWidth = 1;
  for (let hx = plotX - plotH; hx < plotX + plotW + plotH; hx += 18) {
    ctx.beginPath();
    ctx.moveTo(hx, plotY + plotH * 0.48);
    ctx.lineTo(hx + 16, plotY + plotH * 0.74);
    ctx.stroke();
  }

  // Thin sunlit topsoil ribbon right under the surface crest
  ctx.beginPath();
  for (let i = 0; i < curvePts.length; i++) {
    if (i === 0) ctx.moveTo(curvePts[i].x, curvePts[i].y);
    else ctx.lineTo(curvePts[i].x, curvePts[i].y);
  }
  for (let i = curvePts.length - 1; i >= 0; i--) {
    ctx.lineTo(curvePts[i].x, curvePts[i].y + 5.5);
  }
  ctx.closePath();
  ctx.fillStyle = alpha(lighten(c.s3, 0.12), 0.72);
  ctx.fill();

  ctx.restore();
}

/** Beat 0: Shaded Topographic Contour Map + Live Draggable A-B Profile Slicer. */
function drawContourMapWorld(ctx, c, spec, rect, t) {
  const { x, y, w, h } = rect;
  const gap = 10;
  const mapH = Math.round(h * 0.56);
  const profH = h - mapH - gap;
  const mapRect = { x, y, w, h: mapH };
  const profRect = { x, y: y + mapH + gap, w, h: profH };

  // --- TOP PANEL: TOPOGRAPHIC CONTOUR MAP ---
  ctx.save();
  rr(ctx, mapRect.x, mapRect.y, mapRect.w, mapRect.h, 16);
  ctx.clip();

  // Hypsometric shaded elevation cells with directional NW hillshading
  const nx = spec.gridNx;
  const ny = spec.gridNy;
  const grid = spec.grid;
  const zMin = 92;
  const zSpan = Math.max(90, 312 - zMin);
  const cw = mapRect.w / nx;
  const ch = mapRect.h / ny;

  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const z00 = grid[j * (nx + 1) + i];
      const z10 = grid[j * (nx + 1) + (i + 1)];
      const z01 = grid[(j + 1) * (nx + 1) + i];
      const z11 = grid[(j + 1) * (nx + 1) + (i + 1)];
      const zAvg = (z00 + z10 + z01 + z11) * 0.25;
      const normZ = (zAvg - zMin) / zSpan;
      const dzx = (z10 + z11 - z00 - z01) * 0.5;
      const dzy = (z01 + z11 - z00 - z10) * 0.5;
      const shade = clamp01((-(dzx * 1.15 + dzy * 0.95) / 22) * 0.5 + 0.5) * 2 - 1;
      ctx.fillStyle = hypsometricColor(c, normZ, shade * 0.72);
      ctx.fillRect(
        mapRect.x + i * cw - 0.5,
        mapRect.y + j * ch - 0.5,
        cw + 1.0,
        ch + 1.0,
      );
    }
  }

  // Fine cartographic survey gridlines
  ctx.strokeStyle = alpha(darkInk(c), 0.13);
  ctx.lineWidth = 0.9;
  for (let g = 1; g < 8; g++) {
    const gx = mapRect.x + (mapRect.w * g) / 8;
    ctx.beginPath(); ctx.moveTo(gx, mapRect.y); ctx.lineTo(gx, mapRect.y + mapRect.h); ctx.stroke();
  }
  for (let g = 1; g < 4; g++) {
    const gy = mapRect.y + (mapRect.h * g) / 4;
    ctx.beginPath(); ctx.moveTo(mapRect.x, gy); ctx.lineTo(mapRect.x + mapRect.w, gy); ctx.stroke();
  }

  // Contour polylines (intermediate 20 m + bold 100 m index contours)
  const ax = mapRect.x + spec.pinA.u * mapRect.w;
  const ay = mapRect.y + spec.pinA.v * mapRect.h;
  const bx = mapRect.x + spec.pinB.u * mapRect.w;
  const by = mapRect.y + spec.pinB.v * mapRect.h;

  for (const con of spec.contours) {
    ctx.save();
    ctx.strokeStyle = contourInk(c, con.isIndex);
    ctx.lineWidth = con.isIndex ? 2.15 : 1.05;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (const pts of con.polylines) {
      if (pts.length < 2) continue;
      ctx.beginPath();
      for (let k = 0; k < pts.length; k++) {
        const px = mapRect.x + pts[k].u * mapRect.w;
        const py = mapRect.y + pts[k].v * mapRect.h;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // Incised flowing animated blue river for V-Valley landform
  if (spec.landformId === 'v-valley') {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const traceRiver = () => {
      ctx.beginPath();
      for (let s = 0; s <= 40; s++) {
        const fv = s / 40;
        const sx = mapRect.x + valleyStreamU(fv) * mapRect.w;
        const sy = mapRect.y + fv * mapRect.h;
        if (s === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
    };
    // Soft valley wet-bank halo
    traceRiver();
    ctx.strokeStyle = alpha(c.accent, 0.32);
    ctx.lineWidth = 10.5;
    ctx.stroke();
    // Main river channel
    traceRiver();
    ctx.strokeStyle = darken(c.accent, 0.14);
    ctx.lineWidth = 5.4;
    ctx.stroke();
    // Bright water surface core
    traceRiver();
    ctx.strokeStyle = lighten(c.accent, 0.34);
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // Animated downstream flow pulses & ripples
    for (let k = 0; k < 3; k++) {
      const fv = (t * 0.22 + k / 3) % 1;
      const fx = mapRect.x + valleyStreamU(fv) * mapRect.w;
      const fy = mapRect.y + fv * mapRect.h;
      drawBall(ctx, c, fx, fy, 3.6, lighten(c.accent, 0.45), { sheen: true });
    }
    ctx.restore();
  }

  // Collision-free label placement registry
  const placedBoxes = [
    // Compass rose (top-left)
    { x: mapRect.x + 6, y: mapRect.y + 6, w: 46, h: 46 },
    // Scale bar (bottom-left)
    { x: mapRect.x + 8, y: mapRect.y + mapRect.h - 38, w: 235, h: 32 },
    // Pin A & Pin B badges
    { x: ax - 26, y: ay - 26, w: 52, h: 52 },
    { x: bx - 26, y: by - 26, w: 52, h: 52 },
  ];

  // V-Valley upstream callout neatly tucked at top-right away from spurs & river
  if (spec.landformId === 'v-valley') {
    const upBox = drawPillTag(
      ctx,
      c,
      mapRect.x + mapRect.w - 86,
      mapRect.y + 22,
      'V = Upstream',
      c.accent,
      'tint',
      14,
    );
    placedBoxes.push(upBox);
  }

  // Spot height survey triangulation triangles + cleanly offset labels
  for (const sp of spec.spotHeights) {
    const sx = mapRect.x + sp.u * mapRect.w;
    const sy = mapRect.y + sp.v * mapRect.h;
    drawSurveyTriangle(ctx, c, sx, sy);

    const text = `${sp.tag} ${sp.elevM}m`;
    ctx.save();
    ctx.font = font(c, 800, 14, true);
    const estW = ctx.measureText(text).width + 24;
    const estH = 26;
    ctx.restore();

    // Prefer above the survey triangle, fallback below/right so it NEVER hits transect or top edge
    const candidates = [
      { cx: sx, cy: sy - 26 },
      { cx: sx, cy: sy + 26 },
      { cx: sx + estW * 0.5 + 16, cy: sy - 10 },
      { cx: sx - estW * 0.5 - 16, cy: sy - 10 },
    ];
    let chosen = candidates[0];
    for (const cand of candidates) {
      const box = { x: cand.cx - estW / 2, y: cand.cy - estH / 2, w: estW, h: estH };
      const inBounds =
        box.x >= mapRect.x + 8 &&
        box.x + box.w <= mapRect.x + mapRect.w - 8 &&
        box.y >= mapRect.y + 6 &&
        box.y + box.h <= mapRect.y + mapRect.h - 6;
      const clearLine = distToSegment(cand.cx, cand.cy, ax, ay, bx, by) > 20;
      const noHit = !placedBoxes.some((b) => boxesOverlap(box, b, 4));
      if (inBounds && clearLine && noHit) {
        chosen = cand;
        break;
      }
    }
    const box = drawPillTag(ctx, c, chosen.cx, chosen.cy, text, c.stroke, 'outline', 14);
    placedBoxes.push(box);
  }

  // Index contour elevation labels (placed strictly collision-free!)
  for (const con of spec.contours) {
    if (!con.isIndex) continue;
    const label = `${con.levelM}m`;
    ctx.save();
    ctx.font = font(c, 800, 14, true);
    const estW = ctx.measureText(label).width + 22;
    const estH = 24;
    ctx.restore();

    let bestPt = null;
    let bestScore = -Infinity;
    for (const pts of con.polylines) {
      if (pts.length < 5) continue;
      const step = Math.max(1, Math.floor(pts.length / 16));
      for (let k = 1; k < pts.length - 1; k += step) {
        const pt = pts[k];
        if (pt.u < 0.10 || pt.u > 0.90 || pt.v < 0.14 || pt.v > 0.86) continue;
        const px = mapRect.x + pt.u * mapRect.w;
        const py = mapRect.y + pt.v * mapRect.h;
        const box = { x: px - estW / 2, y: py - estH / 2, w: estW, h: estH };
        if (placedBoxes.some((b) => boxesOverlap(box, b, 6))) continue;
        const dLine = distToSegment(px, py, ax, ay, bx, by);
        if (dLine < 22) continue;
        // Prefer lower-right/lower-left readable quadrant away from clutter
        const score = Math.min(dLine, 80) + (pt.v > 0.56 ? 18 : 0) - Math.abs(pt.u - 0.5) * 10;
        if (score > bestScore) {
          bestScore = score;
          bestPt = { x: px, y: py, box };
        }
      }
    }
    if (bestPt) {
      const placed = drawPillTag(ctx, c, bestPt.x, bestPt.y, label, c.stroke, 'outline', 14);
      placedBoxes.push(placed);
    }
  }

  // Miniature Compass N indicator (top-left)
  const cxN = mapRect.x + 26;
  const cyN = mapRect.y + 26;
  ctx.save();
  ctx.beginPath(); ctx.arc(cxN, cyN, 17, 0, TAU);
  ctx.fillStyle = c.bgSurface;
  ctx.fill();
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = c.s6;
  ctx.beginPath();
  ctx.moveTo(cxN, cyN - 12); ctx.lineTo(cxN - 4.5, cyN - 1); ctx.lineTo(cxN + 4.5, cyN - 1);
  ctx.closePath(); ctx.fill();
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.fillText('N', cxN, cyN + 12);
  ctx.restore();

  // Scale bar (0 - 500 m) with alternating cartographic blocks
  const sbW = (500 / spec.mapWidthM) * mapRect.w;
  const sbX = mapRect.x + 14;
  const sbY = mapRect.y + mapRect.h - 14;
  ctx.save();
  rr(ctx, sbX - 6, sbY - 18, sbW + 58, 24, 8);
  ctx.fillStyle = c.bgSurface;
  ctx.fill();
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  // Alternating scale bar ticks
  const segs = 4;
  const segW = sbW / segs;
  for (let s = 0; s < segs; s++) {
    ctx.fillStyle = s % 2 === 0 ? c.label : alpha(c.labelMuted, 0.35);
    ctx.fillRect(sbX + s * segW, sbY - 9, segW, 6);
  }
  ctx.strokeStyle = c.label;
  ctx.lineWidth = 1;
  ctx.strokeRect(sbX, sbY - 9, sbW, 6);
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.fillText('500m', sbX + sbW + 7, sbY - 1);
  ctx.restore();

  // Live draggable transect line A ---- B
  ctx.save();
  ctx.strokeStyle = alpha(darkInk(c), 0.68);
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  ctx.setLineDash([7, 5]);
  ctx.strokeStyle = c.warning;
  ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
  ctx.restore();

  // Animated elevation cursor traveling smoothly A -> B -> A
  const pr = spec.profile;
  const cursorF = 0.5 - 0.5 * Math.cos(t * 0.72);
  const curIdx = Math.min(pr.points.length - 1, Math.round(cursorF * (pr.points.length - 1)));
  const curPt = pr.points[curIdx];
  const curMapX = mapRect.x + curPt.u * mapRect.w;
  const curMapY = mapRect.y + curPt.v * mapRect.h;

  ctx.save();
  ctx.beginPath(); ctx.arc(curMapX, curMapY, 8.5, 0, TAU);
  ctx.fillStyle = alpha(c.accent, 0.34);
  ctx.fill();
  drawBall(ctx, c, curMapX, curMapY, 4.6, lighten(c.accent, 0.25), { sheen: true });
  ctx.restore();

  // Tactile draggable golden pins A and B
  const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
  const drawPin = (px, py, letter) => {
    ctx.save();
    ctx.beginPath(); ctx.arc(px, py, 15.5 + pulse * 2.5, 0, TAU);
    ctx.strokeStyle = alpha(c.warning, 0.78);
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();
    drawBall(ctx, c, px, py, 13.5, c.warning, { sheen: true });
    ctx.save();
    ctx.font = font(c, 900, 15, true);
    ctx.fillStyle = inkOn(c, c.warning);
    ctx.textAlign = 'center';
    ctx.fillText(letter, px, py + 5);
    ctx.restore();
  };
  drawPin(ax, ay, 'A');
  drawPin(bx, by, 'B');

  ctx.restore();
  rr(ctx, mapRect.x, mapRect.y, mapRect.w, mapRect.h, 16);
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 2;
  ctx.stroke();

  // --- BOTTOM PANEL: LIVE A -> B CROSS-SECTION PROFILE ---
  drawCard(ctx, c, profRect.x, profRect.y, profRect.w, profRect.h, 1, { r: 16 });
  ctx.save();
  rr(ctx, profRect.x, profRect.y, profRect.w, profRect.h, 16);
  ctx.clip();

  const padL = 58;
  const padR = 46;
  const padT = 40;
  const padB = 34;
  const plotX = profRect.x + padL;
  const plotY = profRect.y + padT;
  const plotW = profRect.w - padL - padR;
  const plotH = profRect.h - padT - padB;

  const pZMin = 80;
  const pZMax = 320;
  const elevToY = (e) => plotY + plotH - clamp01((e - pZMin) / (pZMax - pZMin)) * plotH;

  // Profile header & live VI / HE / Gradient readouts
  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.fillText('Profile (A \u2192 B)', profRect.x + 14, profRect.y + 24);

  const viLabel = pr.viM >= 4 ? `VI ${pr.viM}m` : `Relief ${pr.reliefM}m`;
  chipRow(ctx, c, [
    { text: viLabel, variant: 'outline', tone: c.s6 },
    { text: `HE ${pr.heM}m`, variant: 'outline', tone: c.accent },
    { text: `Grad ${pr.gradientLabel}`, variant: 'tint', tone: c.good },
  ], profRect.x + profRect.w - 12, profRect.y + 19, { align: 'right', size: 14, display: true, gap: 6 });

  // Horizontal elevation gridlines
  ctx.font = font(c, 700, 14);
  ctx.textAlign = 'right';
  for (const el of [100, 180, 260]) {
    const gy = elevToY(el);
    ctx.strokeStyle = alpha(c.stroke, 0.30);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(plotX, gy); ctx.lineTo(plotX + plotW, gy); ctx.stroke();
    ctx.fillStyle = c.labelMuted;
    ctx.fillText(`${el}m`, plotX - 6, gy + 5);
  }

  // Convert profile points to pixel coords
  const curvePts = pr.points.map((pt) => ({
    x: plotX + pt.t * plotW,
    y: elevToY(pt.elevM),
    elevM: pt.elevM,
  }));

  // Shaded geological strata bands under terrain curve
  drawGeologicalStrata(ctx, c, plotX, plotY, plotW, plotH, curvePts);

  // Crisp terrain surface crest line
  ctx.beginPath();
  for (let i = 0; i < curvePts.length; i++) {
    if (i === 0) ctx.moveTo(curvePts[i].x, curvePts[i].y);
    else ctx.lineTo(curvePts[i].x, curvePts[i].y);
  }
  ctx.strokeStyle = c.warning;
  ctx.lineWidth = 2.8;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Baseline axes
  ctx.strokeStyle = alpha(c.labelMuted, 0.65);
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.moveTo(plotX, plotY); ctx.lineTo(plotX, plotY + plotH); ctx.lineTo(plotX + plotW, plotY + plotH);
  ctx.stroke();

  // Crisp VI vertical red arrow (right margin, comparing either A vs B or min vs peak relief)
  const yA = elevToY(pr.startElevM);
  const yB = elevToY(pr.endElevM);
  const viTopY = pr.viM >= 14 ? Math.min(yA, yB) : elevToY(pr.maxElevM);
  const viBotY = pr.viM >= 14 ? Math.max(yA, yB) : elevToY(pr.minElevM);
  const viX = plotX + plotW + 14;

  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = alpha(c.s6, 0.6);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(plotX, viTopY); ctx.lineTo(viX + 4, viTopY);
  ctx.moveTo(plotX, viBotY); ctx.lineTo(viX + 4, viBotY);
  ctx.stroke();
  ctx.restore();

  drawVerticalDoubleArrow(ctx, viX, viTopY, viBotY, c.s6);
  ctx.save();
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.s6ink ?? c.s6;
  ctx.textAlign = 'center';
  ctx.fillText('VI', viX, Math.max(plotY + 12, (viTopY + viBotY) * 0.5 + 5));
  ctx.restore();

  // Animated elevation cursor synced with top map transect!
  const curProfX = plotX + curPt.t * plotW;
  const curProfY = elevToY(curPt.elevM);
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = alpha(c.accent, 0.65);
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(curProfX, curProfY); ctx.lineTo(curProfX, plotY + plotH); ctx.stroke();
  ctx.restore();
  drawBall(ctx, c, curProfX, curProfY, 5.2, lighten(c.accent, 0.25), { sheen: true });
  const tagY = curProfY > plotY + 28 ? curProfY - 18 : curProfY + 20;
  const tagX = Math.max(plotX + 36, Math.min(plotX + plotW - 36, curProfX));
  drawPillTag(ctx, c, tagX, tagY, `${Math.round(curPt.elevM)}m`, c.accent, 'tint', 14);

  // Endpoint markers A & B on profile
  drawBall(ctx, c, plotX, yA, 5.5, c.warning, { sheen: true });
  drawBall(ctx, c, plotX + plotW, yB, 5.5, c.warning, { sheen: true });

  // Crisp HE horizontal cyan bracket along bottom axis
  const brY = plotY + plotH + 14;
  drawHorizontalBracket(ctx, plotX, plotX + plotW, brY, c.accent, 4);

  // Axis bottom labels A (startElev), HE, B (endElev)
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.fillText(`A (${pr.startElevM}m)`, plotX + 6, profRect.y + profRect.h - 7);
  drawPillTag(ctx, c, plotX + plotW * 0.5, brY + 2, `HE = ${pr.heM} m`, c.accent, 'outline', 14);
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'right';
  ctx.fillText(`B (${pr.endElevM}m)`, plotX + plotW - 6, profRect.y + profRect.h - 7);

  ctx.restore();

  return {
    mapRect,
    pinAHandle: { x: ax, y: ay, r: 24 },
    pinBHandle: { x: bx, y: by, r: 24 },
  };
}

/** Beat 1: Slope Gradient Lab - Curved Topographic Ridge Contours + Vertical Projection Rays. */
function drawSlopeGradientWorld(ctx, c, spec, rect) {
  const { x, y, w, h } = rect;
  drawCard(ctx, c, x, y, w, h, 1, { accent: spec.isExtremeContrast ? c.good : null, r: 16 });
  ctx.save();
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  const padL = 56;
  const padR = 22;
  const planTop = y + 40;
  const planH = Math.round(h * 0.39);
  const planMidY = planTop + planH * 0.5;
  const profTop = planTop + planH + 28;
  const profBot = y + h - 54;
  const profH = profBot - profTop;

  const leftX = x + padL;
  const rightX = x + w - padR;
  const drawW = rightX - leftX;
  const totalHe = spec.scarpHeM + spec.dipHeM;
  const crestX = leftX + (spec.scarpHeM / totalHe) * drawW;

  // Header
  ctx.font = font(c, 800, 16, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.fillText(`Plan View: Curved Ridge Contours (VI = ${spec.viM} m)`, x + 16, y + 26);

  // --- TOP PANEL: REAL CURVED TOPOGRAPHIC RIDGE CONTOUR MAP ---
  ctx.save();
  rr(ctx, leftX, planTop, drawW, planH, 10);
  ctx.clip();

  // Hypsometric hillshaded elevation cells from spec.ridgeGrid
  const nx = spec.ridgeNx;
  const ny = spec.ridgeNy;
  const grid = spec.ridgeGrid;
  const zMin = 100 - spec.viM * 0.25;
  const zSpan = Math.max(50, spec.viM * 1.25);
  const cw = drawW / nx;
  const ch = planH / ny;

  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const z00 = grid[j * (nx + 1) + i];
      const z10 = grid[j * (nx + 1) + (i + 1)];
      const z01 = grid[(j + 1) * (nx + 1) + i];
      const z11 = grid[(j + 1) * (nx + 1) + (i + 1)];
      const zAvg = (z00 + z10 + z01 + z11) * 0.25;
      const normZ = (zAvg - zMin) / zSpan;
      const dzx = (z10 + z11 - z00 - z01) * 0.5;
      const dzy = (z01 + z11 - z00 - z10) * 0.5;
      const shade = clamp01((-(dzx * 1.3 + dzy * 0.8) / 18) * 0.5 + 0.5) * 2 - 1;
      ctx.fillStyle = hypsometricColor(c, normZ, shade * 0.72);
      ctx.fillRect(leftX + i * cw - 0.5, planTop + j * ch - 0.5, cw + 1.0, ch + 1.0);
    }
  }

  // Smooth curved marching-squares contours (tightly packed left scarp vs wide right dip!)
  for (const con of spec.ridgeContours) {
    ctx.save();
    ctx.strokeStyle = con.isCrest ? c.warning : contourInk(c, con.isIndex);
    ctx.lineWidth = con.isCrest ? 2.4 : con.isIndex ? 2.0 : 1.15;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    for (const pts of con.polylines) {
      if (pts.length < 2) continue;
      ctx.beginPath();
      for (let k = 0; k < pts.length; k++) {
        const px = leftX + pts[k].u * drawW;
        const py = planTop + pts[k].v * planH;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // Central horizontal transect line X --- Y cutting directly across the ridge
  ctx.save();
  ctx.strokeStyle = alpha(darkInk(c), 0.55);
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(leftX, planMidY); ctx.lineTo(rightX, planMidY); ctx.stroke();
  ctx.setLineDash([7, 5]);
  ctx.strokeStyle = c.warning;
  ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.moveTo(leftX, planMidY); ctx.lineTo(rightX, planMidY); ctx.stroke();
  ctx.restore();

  // Survey triangle on ridge crest
  drawSurveyTriangle(ctx, c, crestX, planMidY);

  // Elevation labels cleanly along the upper dip contour arc so bottom callouts never collide
  const n = spec.steps;
  let lastLblX = -Infinity;
  const topIndices = [n, Math.floor(n / 2), 0];
  for (const i of topIndices) {
    const f = i / n;
    const lvl = spec.levels[i];
    const dx = lerp(rightX, crestX, f);
    const ly = planTop + 20;
    const lx = i === n ? Math.max(leftX + 40, crestX) : Math.min(rightX - 36, Math.max(crestX + 58, dx));
    if (Math.abs(lx - lastLblX) >= 72) {
      drawPillTag(ctx, c, lx, ly, `${lvl}m`, c.stroke, 'outline', 14);
      lastLblX = lx;
    }
  }

  // Scarp & Dip side callout tags in lower corners
  if (crestX - leftX > 82) {
    drawPillTag(ctx, c, (leftX + crestX) * 0.5, planTop + planH - 20, 'CLOSE', c.s6, 'tint', 14);
  }
  drawPillTag(ctx, c, (crestX + rightX) * 0.5, planTop + planH - 20, 'WIDE DIP', c.s3, 'tint', 14);

  ctx.restore();
  rr(ctx, leftX, planTop, drawW, planH, 10);
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // --- VERTICAL PROJECTION RAYS FROM EVERY CURVED CONTOUR INTERSECTION ON TRANSECT ---
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const lvl = spec.levels[i];
    const py = profBot - f * profH;
    const sx = lerp(leftX, crestX, f);
    const dx = lerp(rightX, crestX, f);

    // Horizontal elevation gridline on hillside cross-section
    ctx.strokeStyle = alpha(c.stroke, 0.25);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(leftX, py); ctx.lineTo(rightX, py); ctx.stroke();

    // Elevation axis labels on left
    if (i === 0 || i === n || i === Math.floor(n / 2)) {
      ctx.font = font(c, 700, 14);
      ctx.fillStyle = c.labelMuted;
      ctx.textAlign = 'right';
      ctx.fillText(`${lvl}m`, leftX - 6, py + 5);
    }

    // Crisp vertical dashed projection ray from Plan View transect -> Hillside Profile!
    ctx.save();
    ctx.setLineDash([4, 3.5]);
    ctx.strokeStyle = i === n ? alpha(c.warning, 0.78) : alpha(c.s6, 0.62);
    ctx.lineWidth = i === n ? 1.8 : 1.3;
    ctx.beginPath();
    ctx.moveTo(sx, planMidY);
    ctx.lineTo(sx, py);
    ctx.stroke();

    if (i < n) {
      ctx.strokeStyle = alpha(c.s3, 0.62);
      ctx.beginPath();
      ctx.moveTo(dx, planMidY);
      ctx.lineTo(dx, py);
      ctx.stroke();
    }
    ctx.restore();

    // Small intersection dots on the Plan View transect line
    if (i < n) {
      drawBall(ctx, c, sx, planMidY, 3.2, c.s6, { sheen: false });
      drawBall(ctx, c, dx, planMidY, 3.2, c.s3, { sheen: false });
    }
  }

  // --- BOTTOM PANEL: HILLSIDE CROSS-SECTION WITH GEOLOGICAL STRATA ---
  const hillPts = [
    { x: leftX, y: profBot },
    { x: crestX, y: profTop },
    { x: rightX, y: profBot },
  ];
  drawGeologicalStrata(ctx, c, leftX, profTop, drawW, profH, hillPts);

  // Translucent scarp vs dip slope highlight tint
  ctx.beginPath();
  ctx.moveTo(leftX, profBot); ctx.lineTo(crestX, profTop); ctx.lineTo(crestX, profBot);
  ctx.closePath();
  ctx.fillStyle = alpha(c.s6, 0.24);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(crestX, profBot); ctx.lineTo(crestX, profTop); ctx.lineTo(rightX, profBot);
  ctx.closePath();
  ctx.fillStyle = alpha(c.s3, 0.20);
  ctx.fill();

  // Crisp hillside outline
  ctx.beginPath();
  ctx.moveTo(leftX, profBot);
  ctx.lineTo(crestX, profTop);
  ctx.lineTo(rightX, profBot);
  ctx.strokeStyle = c.warning;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Projection landing dots along the hillside slope!
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const py = profBot - f * profH;
    const sx = lerp(leftX, crestX, f);
    const dx = lerp(rightX, crestX, f);
    drawBall(ctx, c, sx, py, i === n ? 5 : 3.4, i === n ? c.warning : c.s6, { sheen: true });
    if (i < n) {
      drawBall(ctx, c, dx, py, 3.4, c.s3, { sheen: true });
    }
  }

  // Vertical VI double arrow at crest
  drawVerticalDoubleArrow(ctx, crestX, profTop + 4, profBot - 2, c.s6);
  drawPillTag(ctx, c, crestX, (profTop + profBot) * 0.52, `VI ${spec.viM}m`, c.s6, 'tint', 14);

  // Horizontal HE cyan brackets under scarp & dip
  const brY = profBot + 10;
  drawHorizontalBracket(ctx, leftX, crestX - 2, brY, c.accent, 4);
  drawHorizontalBracket(ctx, crestX + 2, rightX, brY, c.accent, 4);

  // Bottom readout callouts for Scarp vs Dip Gradient
  drawPillTag(
    ctx,
    c,
    Math.max(x + 132, (leftX + crestX) * 0.5),
    y + h - 22,
    `Scarp ${spec.scarpGradientLabel} (${spec.scarpAngleDeg}\u00b0)`,
    c.s6,
    'tint',
    14,
  );
  drawPillTag(
    ctx,
    c,
    Math.min(x + w - 132, (crestX + rightX) * 0.5),
    y + h - 22,
    `Dip ${spec.dipGradientLabel} (${spec.dipAngleDeg}\u00b0)`,
    c.s3,
    'tint',
    14,
  );

  ctx.restore();

  return {};
}

/** Unified dispatcher for SimTopoCanvas. */
export function drawTopo(ctx, c, spec, rect, t = 0, o = {}) {
  if (spec.kind === 'slope-gradient') return drawSlopeGradientWorld(ctx, c, spec, rect, t, o);
  return drawContourMapWorld(ctx, c, spec, rect, t, o);
}
