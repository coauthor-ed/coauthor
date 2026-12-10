/**
 * SimMappingMatrix - Flagship Canvas2D + DOM/SVG Maths Workbench for:
 * - Beat 0: Drag-to-Wire Bijection Lab (f : A -> B, 4-layer shaded oval sets,
 *           elastic arrow dragging, collision pulse, unhit dashed rings, live badges)
 * - Beat 1: Animated g o f Two-Stage Function Machine (A -> B -> C with 2-hop
 *           gliding energy token & clean composite shortcut arc below all 3 ovals)
 * - Beat 2: Animated Matrix A x B = C Row-x-Column Sweep Machine (Row i gold,
 *           Col j magenta, paired flying product orbs into live Combiner Strip)
 *
 * Strictly SimLook / SimAtom tokens and CSS custom properties; zero hex/rgb/rgba; ASCII-only.
 */
import {
  alpha, lighten, darken, mix, font, inkOn, rr, pill, drawCard, clamp01, outBack,
} from './SimLook.js';
import { lookOf } from './lookProfile.js';
import { drawBall } from './SimAtom.js';
import { mappingSpec, compositeMappingSpec, matrixMulSpec } from './SimMappingMatrixSpec.js';

export { mappingSpec, compositeMappingSpec, matrixMulSpec };

const TAU = Math.PI * 2;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));

// ============================================================================
// Canvas2D Flagship Renderers (SimScene 680x520)
// ============================================================================

/** Crisp paper-haloed label so text never blurs into graph grid lines. */
function haloText(ctx, c, text, x, y, o = {}) {
  const L = lookOf();
  const px = o.size ?? 15;
  const weight = o.weight ?? (L.textWeight ?? 700);
  ctx.save();
  ctx.font = font(c, weight, px, o.display ?? false);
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

function cubicPt(x0, y0, cx0, cy0, cx1, cy1, x1, y1, u) {
  const m = 1 - u;
  const m2 = m * m;
  const u2 = u * u;
  return {
    x: m2 * m * x0 + 3 * m2 * u * cx0 + 3 * m * u2 * cx1 + u2 * u * x1,
    y: m2 * m * y0 + 3 * m2 * u * cy0 + 3 * m * u2 * cy1 + u2 * u * y1,
  };
}

function quadPt(x0, y0, cx, cy, x1, y1, u) {
  const m = 1 - u;
  return {
    x: m * m * x0 + 2 * m * u * cx + u * u * x1,
    y: m * m * y0 + 2 * m * u * cy + u * u * y1,
  };
}

function drawArrowHead(ctx, x, y, ang, size, col) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, -size * 0.52);
  ctx.lineTo(-size * 0.72, 0);
  ctx.lineTo(-size, size * 0.52);
  ctx.closePath();
  ctx.fillStyle = col;
  ctx.fill();
  ctx.restore();
}

/** Flat tinted oval set container (crisp on both Dark & Light graph paper). */
function drawShadedOval(ctx, c, cx, cy, rx, ry, tone, opts = {}) {
  const { glow = 0, label = '' } = opts;
  const L = lookOf();
  ctx.save();

  if (glow > 0) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx + 7, ry + 7, 0, 0, TAU);
    ctx.strokeStyle = alpha(tone, 0.24 * glow);
    ctx.lineWidth = 8;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU);
  ctx.fillStyle = mix(c.bgSurface, tone, 0.10);
  ctx.fill();
  ctx.strokeStyle = tone;
  ctx.lineWidth = Math.max(2, 2.6 * L.rim);
  ctx.stroke();
  ctx.restore();

  if (label) {
    pill(ctx, c, label, cx, cy - ry - 18, {
      variant: 'outline', tone, size: 15, display: true,
    });
  }
}

function drawStatusTile(ctx, c, x, y, w, h, title, val, ok) {
  const tone = ok ? c.good : c.warning;
  drawCard(ctx, c, x, y, w, h, 1, { accent: tone });
  ctx.save();
  ctx.font = font(c, 700, 14, false);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, x + w * 0.5, y + h * 0.34);

  ctx.font = font(c, 700, 16, true);
  ctx.fillStyle = c.label;
  ctx.fillText(val, x + w * 0.5, y + h * 0.72);
  ctx.restore();
}

function distributeY(count, topY, botY) {
  if (count <= 1) return [(topY + botY) * 0.5];
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push(topY + (i / (count - 1)) * (botY - topY));
  }
  return out;
}

/**
 * Beat 0: Drag-to-Wire Bijection Lab (f : A -> B).
 * o: { t, drag: { from, x, y, hoverTarget } | null, selectedDomain }
 */
export function drawMappingLab(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const drag = o.drag ?? null;
  const selectedDomain = o.selectedDomain ?? null;
  const hits = [];

  ctx.save();
  const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);

  // Top 3 live classification cards
  const tileGap = 10;
  const tileW = (w - 20 - tileGap * 2) / 3;
  const tileY = y + 8;
  const tileH = 54;
  drawStatusTile(
    ctx, c, x + 10, tileY, tileW, tileH,
    'Injective (1-to-1)',
    spec.injective ? 'YES \u2014 Unique' : `Collision (${spec.collisions.join(',')})`,
    spec.injective,
  );
  drawStatusTile(
    ctx, c, x + 10 + tileW + tileGap, tileY, tileW, tileH,
    'Surjective (Onto)',
    spec.surjective ? 'YES \u2014 Full B' : `Unhit (${spec.unhit.join(',')})`,
    spec.surjective,
  );
  drawStatusTile(
    ctx, c, x + 10 + (tileW + tileGap) * 2, tileY, tileW, tileH,
    'Bijective',
    spec.bijective ? 'Invertible (f^-1)' : 'Not Yet Bijective',
    spec.bijective,
  );

  // Two clean tinted oval sets directly on graph paper
  const ovalCy = y + 244;
  const ovalRx = 76;
  const ovalRy = 114;
  const xA = x + 148;
  const xB = x + w - 154;

  drawShadedOval(ctx, c, xA, ovalCy, ovalRx, ovalRy, c.accent, {
    label: 'Domain A',
    glow: spec.bijective ? 0.55 + 0.35 * pulse : 0,
  });
  drawShadedOval(ctx, c, xB, ovalCy, ovalRx, ovalRy, spec.bijective ? c.good : c.s3, {
    label: 'Codomain B',
    glow: spec.bijective ? 0.65 + 0.35 * pulse : 0,
  });

  // Center function rule header badge
  pill(ctx, c, 'f : A \u2192 B', x + w * 0.5, ovalCy - ovalRy - 18, {
    variant: spec.bijective ? 'tint' : 'outline',
    tone: spec.bijective ? c.good : c.accent,
    size: 16,
    display: true,
  });

  const ysA = distributeY(spec.domain.length, ovalCy - 68, ovalCy + 68);
  const ysB = distributeY(spec.codomain.length, ovalCy - 68, ovalCy + 68);
  const posA = new Map(spec.domain.map((d, i) => [d, { x: xA, y: ysA[i] }]));
  const posB = new Map(spec.codomain.map((b, i) => [b, { x: xB, y: ysB[i] }]));
  const nodeR = 22;

  // Draw wired arrows
  spec.pairs.forEach(([xVal, yVal], idx) => {
    const p0 = posA.get(xVal);
    const p1 = posB.get(yVal);
    if (!p0 || !p1) return;

    const beingRewired = drag && drag.from === xVal;
    const isColl = spec.collisions.includes(yVal);
    const col = spec.bijective ? c.good : isColl ? c.warning : c.accent;

    const sx = p0.x + nodeR + 3;
    const sy = p0.y;
    const ex = p1.x - nodeR - 6;
    const ey = p1.y;
    const bend = (ex - sx) * 0.42;
    const cx0 = sx + bend;
    const cy0 = sy;
    const cx1 = ex - bend;
    const cy1 = ey;

    ctx.save();
    if (beingRewired) {
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = alpha(c.labelMuted, 0.32);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(cx0, cy0, cx1, cy1, ex, ey);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Soft outer glow
    ctx.strokeStyle = alpha(col, isColl ? 0.22 + 0.12 * pulse : 0.2);
    ctx.lineWidth = isColl ? 10 : 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.bezierCurveTo(cx0, cy0, cx1, cy1, ex, ey);
    ctx.stroke();

    // Main wire
    ctx.strokeStyle = col;
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.bezierCurveTo(cx0, cy0, cx1, cy1, ex, ey);
    ctx.stroke();

    // Specular highlight thread
    ctx.strokeStyle = alpha(lighten(col, 0.55), 0.55);
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 1);
    ctx.bezierCurveTo(cx0, cy0 - 1, cx1, cy1 - 1, ex, ey - 1);
    ctx.stroke();

    // Traveling energy bead
    const u = (t * 0.45 + idx * 0.33) % 1;
    const bp = cubicPt(sx, sy, cx0, cy0, cx1, cy1, ex, ey, u);
    ctx.beginPath();
    ctx.arc(bp.x, bp.y, 4.2, 0, TAU);
    ctx.fillStyle = lighten(col, 0.45);
    ctx.fill();

    // Arrowhead tangent at end
    const nearEnd = cubicPt(sx, sy, cx0, cy0, cx1, cy1, ex, ey, 0.94);
    const ang = Math.atan2(ey - nearEnd.y, ex - nearEnd.x);
    drawArrowHead(ctx, ex + 3, ey, ang, 11, col);
    ctx.restore();
  });

  // Draw Domain A nodes (grabbable!)
  for (const d of spec.domain) {
    const p = posA.get(d);
    const isGrabbed = (drag && drag.from === d) || selectedDomain === d;
    const col = spec.bijective ? c.good : isGrabbed ? c.warning : c.accent;

    // Tactile drag halo & right-side wire socket
    ctx.save();
    if (isGrabbed) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, nodeR + 8 + 2 * pulse, 0, TAU);
      ctx.strokeStyle = alpha(c.warning, 0.75);
      ctx.lineWidth = 2.6;
      ctx.stroke();
    } else if (!spec.bijective) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, nodeR + 5, 0, TAU);
      ctx.strokeStyle = alpha(c.accent, 0.25 + 0.15 * pulse);
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    ctx.restore();

    drawBall(ctx, c, p.x, p.y, nodeR, col, { focus: isGrabbed ? 0.9 : 0.25 });

    // Glowing wire socket peg on right edge of A node
    drawBall(ctx, c, p.x + nodeR + 2, p.y, 5.5, isGrabbed ? c.warning : lighten(col, 0.25));

    ctx.save();
    ctx.font = font(c, 800, 16, true);
    ctx.fillStyle = inkOn(c, col);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(d, p.x, p.y + 1);
    ctx.restore();

    hits.push({ kind: 'nodeA', value: d, cx: p.x, cy: p.y, r: nodeR + 12 });
  }

  // Draw Codomain B nodes (drop targets!)
  for (const b of spec.codomain) {
    const p = posB.get(b);
    const isUnhit = spec.unhit.includes(b);
    const isColl = spec.collisions.includes(b);
    const isHover = drag && drag.hoverTarget === b;

    ctx.save();
    if (isHover) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, nodeR + 10 + 2 * pulse, 0, TAU);
      ctx.fillStyle = alpha(c.good, 0.2);
      ctx.fill();
      ctx.strokeStyle = c.good;
      ctx.lineWidth = 2.8;
      ctx.stroke();
    }

    if (isUnhit) {
      // Dashed empty target ring
      ctx.beginPath();
      ctx.arc(p.x, p.y, nodeR, 0, TAU);
      ctx.fillStyle = c.bgSurface;
      ctx.fill();
      ctx.setLineDash([6, 4]);
      ctx.lineDashOffset = -t * 14;
      ctx.strokeStyle = isHover ? c.good : c.warning;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = font(c, 800, 16, true);
      ctx.fillStyle = isHover ? c.good : c.labelMuted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b, p.x, p.y + 1);

      // Readable "unhit" tag beside node
      haloText(ctx, c, 'unhit', p.x + nodeR + 8, p.y + 1, {
        align: 'left', size: 14, col: c.s2ink || c.warning, display: false,
      });
    } else if (isColl) {
      // Flashing amber collision halo
      ctx.beginPath();
      ctx.arc(p.x, p.y, nodeR + 6 + 6 * pulse, 0, TAU);
      ctx.strokeStyle = alpha(c.warning, 0.65 * (1 - pulse * 0.5));
      ctx.lineWidth = 3;
      ctx.stroke();

      drawBall(ctx, c, p.x, p.y, nodeR, c.warning, { focus: 0.6 + 0.4 * pulse });
      ctx.font = font(c, 800, 16, true);
      ctx.fillStyle = inkOn(c, c.warning);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b, p.x, p.y + 1);

      // Collision degree chip (tinted high-contrast >= 14px)
      const deg = spec.inDegree[b] || 2;
      pill(ctx, c, `${deg}x`, p.x + nodeR + 28, p.y, {
        variant: 'tint', tone: c.warning, size: 14, display: true,
      });
    } else {
      const col = spec.bijective ? c.good : c.s3;
      drawBall(ctx, c, p.x, p.y, nodeR, col, { focus: spec.bijective ? 0.85 : 0.25 });
      ctx.font = font(c, 800, 16, true);
      ctx.fillStyle = inkOn(c, col);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b, p.x, p.y + 1);
    }
    ctx.restore();

    hits.push({ kind: 'nodeB', value: b, cx: p.x, cy: p.y, r: nodeR + 14 });
  }

  // Draw live stretchy elastic drag arrow on top of everything!
  if (drag && posA.has(drag.from)) {
    const p0 = posA.get(drag.from);
    const snap = drag.hoverTarget && posB.has(drag.hoverTarget) ? posB.get(drag.hoverTarget) : null;
    const sx = p0.x + nodeR + 2;
    const sy = p0.y;
    const ex = snap ? snap.x - nodeR - 6 : drag.x;
    const ey = snap ? snap.y : drag.y;
    const dx = ex - sx;
    const dy = ey - sy;
    const dist = Math.hypot(dx, dy);
    const taut = clamp01(dist / 260);
    const sag = (1 - taut) * 28;
    const cx0 = sx + dx * 0.38;
    const cy0 = sy + sag;
    const cx1 = ex - dx * 0.38;
    const cy1 = ey + sag * 0.4;
    const wireCol = snap ? c.good : c.warning;

    ctx.save();
    ctx.strokeStyle = alpha(wireCol, 0.28);
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.bezierCurveTo(cx0, cy0, cx1, cy1, ex, ey);
    ctx.stroke();

    ctx.strokeStyle = wireCol;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.bezierCurveTo(cx0, cy0, cx1, cy1, ex, ey);
    ctx.stroke();

    ctx.setLineDash([7, 6]);
    ctx.lineDashOffset = -t * 36;
    ctx.strokeStyle = lighten(wireCol, 0.55);
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.bezierCurveTo(cx0, cy0, cx1, cy1, ex, ey);
    ctx.stroke();
    ctx.setLineDash([]);

    const nearEnd = cubicPt(sx, sy, cx0, cy0, cx1, cy1, ex, ey, 0.92);
    const ang = Math.atan2(ey - nearEnd.y, ex - nearEnd.x);
    drawArrowHead(ctx, ex + (snap ? 3 : 0), ey, ang, 13, wireCol);
    if (!snap) drawBall(ctx, c, ex, ey, 6, wireCol);
    ctx.restore();
  }

  // Bottom prompt line directly on paper
  const promptMsg = drag
    ? `Dragging ${drag.from} \u2192 drop onto Codomain B`
    : spec.bijective
      ? `Bijective! Every output hit once \u2014 f^-1 exists (${spec.ruleText})`
      : 'Drag any Domain A node onto Codomain B to rewire (try 2 \u2192 c)';
  haloText(ctx, c, promptMsg, x + w * 0.5, y + h - 18, {
    size: 15, col: spec.bijective ? c.good : c.labelMuted, display: false,
  });

  ctx.restore();
  return { hits, posA, posB };
}

/**
 * Beat 1: Animated g o f Two-Stage Function Machine (A -> B -> C).
 * o: { t, tracePhase (0..1) }
 */
export function drawCompositeMachine(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const phase = clamp01(o.tracePhase ?? 1);
  const hits = [];

  ctx.save();
  const pulse = 0.5 + 0.5 * Math.sin(t * 4.5);
  const xA = x + 112;
  const xB = x + w * 0.5;
  const xC = x + w - 112;
  const ovalCy = y + 186;
  const ovalRx = 58;
  const ovalRy = 104;
  const ovalBot = ovalCy + ovalRy;

  // Stage headers & stage function badges
  drawShadedOval(ctx, c, xA, ovalCy, ovalRx, ovalRy, c.accent, { label: 'Set A' });
  drawShadedOval(ctx, c, xB, ovalCy, ovalRx, ovalRy, c.gold, { label: 'Set B' });
  drawShadedOval(ctx, c, xC, ovalCy, ovalRx, ovalRy, c.good, { label: 'Set C' });

  pill(ctx, c, 'f(x)', (xA + xB) * 0.5, ovalCy - ovalRy - 18, {
    variant: 'tint', tone: c.gold, size: 16, display: true,
  });
  pill(ctx, c, 'g(y)', (xB + xC) * 0.5, ovalCy - ovalRy - 18, {
    variant: 'tint', tone: c.good, size: 16, display: true,
  });

  const ysA = distributeY(spec.setA.length, ovalCy - 58, ovalCy + 58);
  const ysB = distributeY(spec.setB.length, ovalCy - 58, ovalCy + 58);
  const ysC = distributeY(spec.setC.length, ovalCy - 58, ovalCy + 58);
  const posA = new Map(spec.setA.map((v, i) => [v, { x: xA, y: ysA[i] }]));
  const posB = new Map(spec.setB.map((v, i) => [v, { x: xB, y: ysB[i] }]));
  const posC = new Map(spec.setC.map((v, i) => [v, { x: xC, y: ysC[i] }]));
  const ac = spec.activeChain;
  const nodeR = 19;

  // Helper to draw a cubic arrow between two sets
  const drawHopArrow = (p0, p1, lit, col) => {
    const sx = p0.x + nodeR + 2;
    const sy = p0.y;
    const ex = p1.x - nodeR - 5;
    const ey = p1.y;
    const cx0 = sx + (ex - sx) * 0.44;
    const cx1 = ex - (ex - sx) * 0.44;

    ctx.save();
    if (lit) {
      ctx.strokeStyle = alpha(col, 0.25);
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(cx0, sy, cx1, ey, ex, ey);
      ctx.stroke();
    }
    ctx.strokeStyle = lit ? col : alpha(c.stroke, 0.45);
    ctx.lineWidth = lit ? 3.8 : 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.bezierCurveTo(cx0, sy, cx1, ey, ex, ey);
    ctx.stroke();

    const nearEnd = cubicPt(sx, sy, cx0, sy, cx1, ey, ex, ey, 0.92);
    const ang = Math.atan2(ey - nearEnd.y, ex - nearEnd.x);
    drawArrowHead(ctx, ex + 3, ey, ang, lit ? 10 : 7.5, lit ? col : alpha(c.stroke, 0.65));
    ctx.restore();
    return { sx, sy, cx0, cy0: sy, cx1, cy1: ey, ex, ey };
  };

  // Background inactive arrows first, then active chain arrows on top
  let activeF = null;
  let activeG = null;
  for (const [a, b] of spec.fPairs) {
    if (a !== ac.a) drawHopArrow(posA.get(a), posB.get(b), false, c.gold);
  }
  for (const [b, cc] of spec.gPairs) {
    if (b !== ac.b) drawHopArrow(posB.get(b), posC.get(cc), false, c.good);
  }
  activeF = drawHopArrow(posA.get(ac.a), posB.get(ac.b), true, c.gold);
  activeG = drawHopArrow(posB.get(ac.b), posC.get(ac.c), phase >= 0.45, c.good);

  // Clean smooth composite shortcut arc (g o f)(x) sweeping BELOW all 3 ovals!
  // Never intersects any oval or node (starts at Set A bottom rim, sweeps cleanly beneath Set B to Set C bottom rim).
  const arcY0 = ovalBot + 8;
  const arcDeepY = ovalBot + 72;
  const arcS = { x: xA, y: arcY0 };
  const arcE = { x: xC, y: arcY0 };
  const arcC0 = { x: xA + 44, y: arcDeepY };
  const arcC1 = { x: xC - 44, y: arcDeepY };
  const arcActive = phase >= 0.92;

  ctx.save();
  ctx.strokeStyle = alpha(c.accent, arcActive ? 0.28 : 0.14);
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(arcS.x, arcS.y);
  ctx.bezierCurveTo(arcC0.x, arcC0.y, arcC1.x, arcC1.y, arcE.x, arcE.y);
  ctx.stroke();

  ctx.setLineDash([8, 6]);
  ctx.lineDashOffset = -t * 28;
  ctx.strokeStyle = arcActive ? c.accent : alpha(c.accent, 0.72);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(arcS.x, arcS.y);
  ctx.bezierCurveTo(arcC0.x, arcC0.y, arcC1.x, arcC1.y, arcE.x, arcE.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Shortcut arrowhead pointing up cleanly toward Set C bottom rim
  const nearArcEnd = cubicPt(arcS.x, arcS.y, arcC0.x, arcC0.y, arcC1.x, arcC1.y, arcE.x, arcE.y, 0.95);
  drawArrowHead(ctx, arcE.x, arcE.y - 2, Math.atan2(arcE.y - nearArcEnd.y, arcE.x - nearArcEnd.x), 11, c.accent);

  // Traveling shimmer bead along composite shortcut arc
  const su = (t * 0.38) % 1;
  const sPt = cubicPt(arcS.x, arcS.y, arcC0.x, arcC0.y, arcC1.x, arcC1.y, arcE.x, arcE.y, su);
  ctx.beginPath();
  ctx.arc(sPt.x, sPt.y, 4.2, 0, TAU);
  ctx.fillStyle = lighten(c.accent, 0.45);
  ctx.fill();

  // Centered pill directly on bottom arc valley
  const midArc = cubicPt(arcS.x, arcS.y, arcC0.x, arcC0.y, arcC1.x, arcC1.y, arcE.x, arcE.y, 0.5);
  pill(ctx, c, `(g o f)(${ac.a}) = g(${ac.b}) = ${ac.c}`, midArc.x, midArc.y, {
    variant: arcActive ? 'tint' : 'outline',
    tone: c.accent,
    size: 16,
    display: true,
  });
  ctx.restore();

  // Draw nodes for Sets A, B, C
  const drawNodes = (items, posMap, activeVal, tone, clickable, activeNow) => {
    for (const v of items) {
      const p = posMap.get(v);
      const isLit = v === activeVal && activeNow;
      if (clickable) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(p.x, p.y, nodeR + (isLit ? 7 : 4), 0, TAU);
        ctx.strokeStyle = alpha(tone, isLit ? 0.85 : 0.28 + 0.16 * pulse);
        ctx.lineWidth = isLit ? 2.6 : 1.6;
        ctx.stroke();
        ctx.restore();
      }
      const ballCol = isLit ? tone : mix(c.bgSurface, tone, 0.22);
      drawBall(ctx, c, p.x, p.y, nodeR, ballCol, { focus: isLit ? 0.85 : 0 });
      ctx.save();
      ctx.font = font(c, 800, 16, true);
      ctx.fillStyle = isLit ? inkOn(c, ballCol) : c.label;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(v, p.x, p.y + 1);
      ctx.restore();
      if (clickable) {
        hits.push({ kind: 'compA', value: v, cx: p.x, cy: p.y, r: nodeR + 12 });
      }
    }
  };

  drawNodes(spec.setA, posA, ac.a, c.accent, true, true);
  drawNodes(spec.setB, posB, ac.b, c.gold, false, phase >= 0.42);
  drawNodes(spec.setC, posC, ac.c, c.good, false, phase >= 0.94);

  // Animated 2-hop energy token!
  if (activeF && activeG) {
    ctx.save();
    if (phase < 0.42) {
      // Hop 1: A -> B along f(x)
      const u = phase / 0.42;
      for (let k = 3; k >= 1; k--) {
        const tu = Math.max(0, u - k * 0.045);
        const tp = cubicPt(activeF.sx, activeF.sy, activeF.cx0, activeF.cy0, activeF.cx1, activeF.cy1, activeF.ex, activeF.ey, tu);
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, 7 - k * 1.4, 0, TAU);
        ctx.fillStyle = alpha(c.gold, 0.35 - k * 0.08);
        ctx.fill();
      }
      const pt = cubicPt(activeF.sx, activeF.sy, activeF.cx0, activeF.cy0, activeF.cx1, activeF.cy1, activeF.ex, activeF.ey, u);
      drawBall(ctx, c, pt.x, pt.y, 9.5, c.gold, { focus: 1 });
    } else if (phase < 0.56) {
      // Pulse at intermediate f(x) in Set B
      const u = (phase - 0.42) / 0.14;
      const bp = posB.get(ac.b);
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, nodeR + 4 + u * 22, 0, TAU);
      ctx.strokeStyle = alpha(c.gold, 1 - u);
      ctx.lineWidth = 3.5;
      ctx.stroke();
      drawBall(ctx, c, bp.x, bp.y, 9.5 + Math.sin(u * Math.PI) * 3, lighten(c.gold, 0.25), { focus: 1 });
    } else if (phase < 0.98) {
      // Hop 2: B -> C along g(y)
      const u = (phase - 0.56) / 0.42;
      for (let k = 3; k >= 1; k--) {
        const tu = Math.max(0, u - k * 0.045);
        const tp = cubicPt(activeG.sx, activeG.sy, activeG.cx0, activeG.cy0, activeG.cx1, activeG.cy1, activeG.ex, activeG.ey, tu);
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, 7 - k * 1.4, 0, TAU);
        ctx.fillStyle = alpha(c.good, 0.35 - k * 0.08);
        ctx.fill();
      }
      const pt = cubicPt(activeG.sx, activeG.sy, activeG.cx0, activeG.cy0, activeG.cx1, activeG.cy1, activeG.ex, activeG.ey, u);
      drawBall(ctx, c, pt.x, pt.y, 9.5, c.good, { focus: 1 });
    } else {
      // Arrival glow at C
      const cp = posC.get(ac.c);
      ctx.beginPath();
      ctx.arc(cp.x, cp.y, nodeR + 6 + 4 * pulse, 0, TAU);
      ctx.strokeStyle = alpha(c.good, 0.55);
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Bottom hint
  haloText(ctx, c, 'Tap node 1, 2, or 3 in Set A to trace f then g', x + w * 0.5, y + h - 18, {
    size: 15, col: c.labelMuted, display: false,
  });

  ctx.restore();
  return { hits, posC };
}

function drawMatrixBrackets(ctx, c, x, y, w, h, col) {
  const hook = 10;
  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Left bracket
  ctx.beginPath();
  ctx.moveTo(x + hook, y);
  ctx.lineTo(x, y);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + hook, y + h);
  ctx.stroke();
  // Right bracket
  ctx.beginPath();
  ctx.moveTo(x + w - hook, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w - hook, y + h);
  ctx.stroke();
  ctx.restore();
}

/**
 * Beat 2: Animated Matrix A x B = C Row-x-Column Sweep Machine.
 * o: { t, sweepPhase (0..1), visited: Set<string> }
 */
export function drawMatrixSweep(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const sweep = clamp01(o.sweepPhase ?? 1);
  const visited = o.visited instanceof Set ? o.visited : new Set();
  const hits = [];

  ctx.save();

  const ar = spec.activeRow;
  const ac = spec.activeCol;
  const bd = spec.activeBreakdown;
  const cellW = 46;
  const cellH = 42;
  const gap = 7;
  const padX = 12;
  const padY = 10;

  const matSize = (rows, cols) => ({
    rows,
    cols,
    w: cols * cellW + (cols - 1) * gap + padX * 2,
    h: rows * cellH + (rows - 1) * gap + padY * 2,
  });

  const sA = matSize(spec.m, spec.k);
  const sB = matSize(spec.k, spec.n);
  const sC = matSize(spec.m, spec.n);
  const opW = 36;
  const totalW = sA.w + opW + sB.w + opW + sC.w;
  const startX = x + (w - totalW) * 0.5;
  const midMatY = y + 150;

  const boxA = { x: startX, y: midMatY - sA.h * 0.5, ...sA };
  const boxB = { x: boxA.x + boxA.w + opW, y: midMatY - sB.h * 0.5, ...sB };
  const boxC = { x: boxB.x + boxB.w + opW, y: midMatY - sC.h * 0.5, ...sC };

  // Outlined high-contrast headers above each matrix
  const labelY = Math.min(boxA.y, boxB.y, boxC.y) - 26;
  pill(ctx, c, `A (${spec.m}x${spec.k}) R${ar + 1}`, boxA.x + boxA.w * 0.5, labelY, {
    variant: 'outline', tone: c.gold, size: 15, display: true,
  });
  pill(ctx, c, `B (${spec.k}x${spec.n}) C${ac + 1}`, boxB.x + boxB.w * 0.5, labelY, {
    variant: 'outline', tone: c.s4, size: 15, display: true,
  });
  pill(ctx, c, `C (${spec.m}x${spec.n})`, boxC.x + boxC.w * 0.5, labelY, {
    variant: 'outline', tone: c.good, size: 15, display: true,
  });

  // Operators 'x' and '='
  haloText(ctx, c, '\u00d7', boxA.x + boxA.w + opW * 0.5, midMatY, { size: 24, col: c.accent, display: true });
  haloText(ctx, c, '=', boxB.x + boxB.w + opW * 0.5, midMatY, { size: 24, col: c.accent, display: true });

  const cellCentersA = [];
  const cellCentersB = [];
  let activeCCenter = null;

  const drawMatrix = (M, box, kind) => {
    // Clean flat paper card inside brackets
    rr(ctx, box.x + 2, box.y + 2, box.w - 4, box.h - 4, 10);
    ctx.fillStyle = c.bgSurface;
    ctx.fill();

    // Row highlight strip in A (gold)
    if (kind === 'A') {
      const ry = box.y + padY + ar * (cellH + gap) - 3;
      rr(ctx, box.x + 6, ry, box.w - 12, cellH + 6, 9);
      ctx.fillStyle = alpha(c.gold, 0.16);
      ctx.fill();
      ctx.strokeStyle = c.gold;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // Col highlight strip in B (magenta)
    if (kind === 'B') {
      const cx = box.x + padX + ac * (cellW + gap) - 3;
      rr(ctx, cx, box.y + 6, cellW + 6, box.h - 12, 9);
      ctx.fillStyle = alpha(c.s4, 0.16);
      ctx.fill();
      ctx.strokeStyle = c.s4;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    for (let i = 0; i < box.rows; i++) {
      for (let j = 0; j < box.cols; j++) {
        const cx = box.x + padX + j * (cellW + gap);
        const cy = box.y + padY + i * (cellH + gap);
        const midX = cx + cellW * 0.5;
        const midY = cy + cellH * 0.5;

        const isRowA = kind === 'A' && i === ar;
        const isColB = kind === 'B' && j === ac;
        const isActC = kind === 'C' && i === ar && j === ac;
        const isVisC = kind === 'C' && visited.has(`${i},${j}`);

        if (isRowA) cellCentersA.push({ x: midX, y: midY, val: M[i][j], k: j });
        if (isColB) cellCentersB.push({ x: midX, y: midY, val: M[i][j], k: i });
        if (isActC) activeCCenter = { x: midX, y: midY };

        let bg = c.bgSurface;
        let rim = alpha(c.stroke, 0.55);
        let ink = c.label;
        let sc = 1;

        if (isRowA) {
          bg = mix(c.bgSurface, c.gold, 0.22);
          rim = c.gold;
          ink = c.label;
        } else if (isColB) {
          bg = mix(c.bgSurface, c.s4, 0.22);
          rim = c.s4;
          ink = c.label;
        } else if (isActC) {
          const popU = clamp01((sweep - 0.72) / 0.28);
          sc = popU > 0 ? 0.94 + 0.12 * outBack(popU, 1.8) : 1;
          bg = mix(c.bgSurface, c.good, sweep >= 0.72 ? 0.28 : 0.14);
          rim = c.good;
          ink = c.label;
        } else if (isVisC) {
          bg = mix(c.bgSurface, c.good, 0.12);
          rim = alpha(c.good, 0.65);
          ink = c.label;
        }

        ctx.save();
        ctx.translate(midX, midY);
        ctx.scale(sc, sc);
        rr(ctx, -cellW * 0.5, -cellH * 0.5, cellW, cellH, 8);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.strokeStyle = rim;
        ctx.lineWidth = isActC || isRowA || isColB ? 2.4 : 1.5;
        ctx.stroke();

        ctx.font = font(c, 800, 17, true);
        ctx.fillStyle = ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const showVal = (isActC && sweep < 0.72) ? '?' : String(M[i][j]);
        ctx.fillText(showVal, 0, 1);

        if (isVisC && !isActC) {
          ctx.beginPath();
          ctx.arc(cellW * 0.5 - 6, -cellH * 0.5 + 6, 3.2, 0, TAU);
          ctx.fillStyle = c.good;
          ctx.fill();
        }
        ctx.restore();

        if (kind === 'C') {
          hits.push({ kind: 'cellC', row: i, col: j, x: cx - 2, y: cy - 2, w: cellW + 4, h: cellH + 4 });
        }
      }
    }

    drawMatrixBrackets(ctx, c, box.x, box.y, box.w, box.h, kind === 'A' ? c.gold : kind === 'B' ? c.s4 : c.good);
  };

  drawMatrix(spec.A, boxA, 'A');
  drawMatrix(spec.B, boxB, 'B');
  drawMatrix(spec.C, boxC, 'C');

  // Live Combiner Card below matrices (SimLook.drawCard)
  const stripX = x + 16;
  const stripY = y + 286;
  const stripW = w - 32;
  const stripH = 112;

  ctx.save();
  drawCard(ctx, c, stripX, stripY, stripW, stripH, 1, { accent: sweep >= 0.75 ? c.good : c.accent });

  // Strip header (>= 15px, crisp in Dark + Light)
  ctx.font = font(c, 700, 15, false);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`C[${ar + 1}, ${ac + 1}] = Row ${ar + 1}(A) \u00b7 Col ${ac + 1}(B)`, stripX + 16, stripY + 26);

  const totalCells = spec.m * spec.n;
  ctx.font = font(c, 700, 14, false);
  ctx.fillStyle = visited.size >= totalCells ? c.good : c.labelMuted;
  ctx.textAlign = 'right';
  ctx.fillText(`Cells Swept: ${visited.size}/${totalCells}`, stripX + stripW - 16, stripY + 26);

  // Term capsules + live product orb flight!
  if (bd) {
    const k = bd.terms.length;
    const capW = Math.min(124, (stripW - 156) / Math.max(1, k) - 18);
    const capH = 44;
    const plusW = 22;
    const eqW = 98;
    const rowW = k * capW + (k - 1) * plusW + eqW;
    let curX = stripX + (stripW - rowW) * 0.5;
    const capY = stripY + 50;
    const capMidY = capY + capH * 0.5;

    const termTargets = [];
    for (let idx = 0; idx < k; idx++) {
      const tm = bd.terms[idx];
      const launchStart = (idx / k) * 0.42;
      const launchEnd = launchStart + 0.36;
      const landed = sweep >= launchEnd;
      const flightU = clamp01((sweep - launchStart) / (launchEnd - launchStart));

      const tCx = curX + capW * 0.5;
      termTargets.push({ x: tCx, y: capMidY, flightU, landed, tm });

      rr(ctx, curX, capY, capW, capH, 10);
      ctx.fillStyle = landed ? c.bgSurface : alpha(c.bgSurface, 0.55);
      ctx.fill();
      ctx.strokeStyle = landed ? c.accent : alpha(c.stroke, 0.55);
      ctx.lineWidth = landed ? 2.2 : 1.4;
      ctx.stroke();

      if (landed) {
        ctx.font = font(c, 800, 16, true);
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'right';
        ctx.fillStyle = c.s2ink || c.gold;
        ctx.fillText(String(tm.aVal), tCx - 10, capMidY + 1);
        ctx.textAlign = 'center';
        ctx.fillStyle = c.labelMuted;
        ctx.fillText('\u00d7', tCx, capMidY + 1);
        ctx.textAlign = 'left';
        ctx.fillStyle = c.s4ink || c.s4;
        ctx.fillText(String(tm.bVal), tCx + 10, capMidY + 1);
      } else {
        ctx.font = font(c, 700, 15, false);
        ctx.textAlign = 'center';
        ctx.fillStyle = c.labelMuted;
        ctx.fillText('...', tCx, capMidY + 1);
      }

      if (idx < k - 1) {
        ctx.font = font(c, 800, 18, true);
        ctx.fillStyle = c.labelMuted;
        ctx.textAlign = 'center';
        ctx.fillText('+', curX + capW + plusW * 0.5, capMidY + 1);
      }
      curX += capW + plusW;
    }

    // Final '= sum' tinted emerald pill
    const eqDone = sweep >= 0.76;
    ctx.font = font(c, 800, 18, true);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'center';
    ctx.fillText('=', curX + 10, capMidY + 1);

    const resX = curX + 24;
    const resW = 72;
    rr(ctx, resX, capY, resW, capH, 11);
    ctx.fillStyle = mix(c.bgSurface, c.good, eqDone ? 0.26 : 0.12);
    ctx.fill();
    ctx.strokeStyle = c.good;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.font = font(c, 800, 18, true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'center';
    ctx.fillText(eqDone ? String(bd.sum) : '?', resX + resW * 0.5, capMidY + 1);

    // Draw flying paired product orbs from A[i, k] (gold) and B[k, j] (magenta) into Combiner Strip!
    for (let idx = 0; idx < k; idx++) {
      const tt = termTargets[idx];
      const srcA = cellCentersA[idx];
      const srcB = cellCentersB[idx];
      if (!srcA || !srcB) continue;

      if (tt.flightU > 0.01 && tt.flightU < 0.99) {
        const u = tt.flightU;
        const pA = quadPt(srcA.x, srcA.y, (srcA.x + tt.x) * 0.5 - 26, (srcA.y + tt.y) * 0.5, tt.x - 10, tt.y, u);
        const pB = quadPt(srcB.x, srcB.y, (srcB.x + tt.x) * 0.5 + 26, (srcB.y + tt.y) * 0.5, tt.x + 10, tt.y, u);

        ctx.strokeStyle = alpha(c.gold, 0.35);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(srcA.x, srcA.y);
        ctx.quadraticCurveTo((srcA.x + tt.x) * 0.5 - 26, (srcA.y + tt.y) * 0.5, tt.x - 10, tt.y);
        ctx.stroke();

        ctx.strokeStyle = alpha(c.s4, 0.35);
        ctx.beginPath();
        ctx.moveTo(srcB.x, srcB.y);
        ctx.quadraticCurveTo((srcB.x + tt.x) * 0.5 + 26, (srcB.y + tt.y) * 0.5, tt.x + 10, tt.y);
        ctx.stroke();

        drawBall(ctx, c, pA.x, pA.y, 14, c.gold, { focus: 0.9 });
        ctx.font = font(c, 800, 14, true);
        ctx.fillStyle = inkOn(c, c.gold);
        ctx.textAlign = 'center';
        ctx.fillText(String(srcA.val), pA.x, pA.y + 1);

        drawBall(ctx, c, pB.x, pB.y, 14, c.s4, { focus: 0.9 });
        ctx.fillStyle = inkOn(c, c.s4);
        ctx.fillText(String(srcB.val), pB.x, pB.y + 1);
      } else if (tt.flightU >= 0.99 && sweep < 0.85) {
        ctx.beginPath();
        ctx.arc(tt.x, tt.y, 16 + Math.sin(t * 10) * 2, 0, TAU);
        ctx.strokeStyle = alpha(c.accent, 0.45);
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    // Return emerald pulse from combiner result up into active C[i, j] cell!
    if (activeCCenter && sweep > 0.68 && sweep < 0.96) {
      const ru = clamp01((sweep - 0.68) / 0.24);
      const rPt = quadPt(resX + resW * 0.5, capY, activeCCenter.x + 28, (capY + activeCCenter.y) * 0.5, activeCCenter.x, activeCCenter.y, ru);
      drawBall(ctx, c, rPt.x, rPt.y, 8, c.good, { focus: 1 });
    }
  }
  ctx.restore();

  // Bottom hint
  haloText(ctx, c, 'Tap any cell in C or press Step Cell / Auto Sweep', x + w * 0.5, y + h - 18, {
    size: 15, col: c.labelMuted, display: false,
  });

  ctx.restore();
  return { hits, activeCCenter };
}

// ============================================================================
// Backward-Compatible DOM + SVG Renderer Exports (kept for kitWave4dSpecs tests)
// ============================================================================

export const MAPPING_MATRIX_CSS = `
.smm-wrap { display: flex; flex-direction: column; gap: 10px; padding: 10px 12px; color: var(--sim-label); font-family: var(--sim-font, 'Nunito', system-ui, sans-serif); box-sizing: border-box; width: 100%; max-width: 100%; overflow-x: hidden; }
.smm-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px; border-radius: calc(13px * var(--look-radius, 1)); background: var(--sim-bg-surface); border: calc(2px * var(--look-rim, 1)) solid var(--sim-stroke); box-shadow: 0 calc(3px * var(--look-lip, 1)) 0 color-mix(in oklab, var(--sim-stroke) 40%, transparent); }
.smm-btns { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.smm-btn { font-family: var(--sim-font-display, var(--sim-font, system-ui, sans-serif)); font-size: 14px; font-weight: 700; padding: 6px 12px; border-radius: calc(10px * var(--look-radius, 1)); background: var(--sim-bg-surface); color: var(--sim-label); border: calc(2px * var(--look-rim, 1)) solid var(--sim-stroke); cursor: pointer; }
.smm-btn:hover { border-color: var(--sim-accent); }
.smm-btn--act { background: var(--sim-accent); color: var(--sim-bg-deep); border-color: var(--sim-accent); }
.smm-btn--good { background: var(--sim-good); color: var(--sim-bg-deep); border-color: var(--sim-good); }
.smm-chip { font-family: var(--sim-font-mono, monospace); font-size: 14px; font-weight: 800; padding: 4px 10px; border-radius: var(--look-pill, 999px); border: 2px solid var(--sim-stroke); background: var(--sim-bg-surface); color: var(--sim-label); }
.smm-chip--good { border-color: var(--sim-good); background: color-mix(in oklab, var(--sim-good) 16%, var(--sim-bg-surface)); color: var(--sim-label); }
.smm-chip--warn { border-color: var(--sim-warning); background: color-mix(in oklab, var(--sim-warning) 16%, var(--sim-bg-surface)); color: var(--sim-label); }
.smm-chip--acc { border-color: var(--sim-accent); background: color-mix(in oklab, var(--sim-accent) 16%, var(--sim-bg-surface)); color: var(--sim-label); }
.smm-card { background: var(--sim-bg-surface); border: calc(2px * var(--look-rim, 1)) solid var(--sim-stroke); border-radius: calc(14px * var(--look-radius, 1)); padding: 10px 12px; box-shadow: 0 calc(3px * var(--look-lip, 1)) 0 color-mix(in oklab, var(--sim-stroke) 38%, transparent); box-sizing: border-box; width: 100%; max-width: 100%; }
.smm-svg { width: 100%; height: auto; display: block; overflow: visible; }
.smm-node { cursor: pointer; }
.smm-badges { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.smm-badge { padding: 8px 10px; border-radius: 10px; background: var(--sim-bg-surface); border: 2px solid var(--sim-stroke); text-align: center; display: flex; flex-direction: column; gap: 3px; }
.smm-badge--ok { border-color: var(--sim-good); background: color-mix(in oklab, var(--sim-good) 16%, var(--sim-bg-surface)); }
.smm-badge--no { border-color: var(--sim-warning); background: color-mix(in oklab, var(--sim-warning) 16%, var(--sim-bg-surface)); }
.smm-badge-k { font-size: 14px; font-weight: 700; color: var(--sim-label-muted); }
.smm-badge-v { font-family: var(--sim-font-display, var(--sim-font, sans-serif)); font-size: 15px; font-weight: 800; color: var(--sim-label); }
.smm-chain { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; padding: 10px 12px; border-radius: 12px; background: var(--sim-bg-surface); border: 2px solid var(--sim-accent); font-family: var(--sim-font-mono, monospace); font-size: 15px; font-weight: 800; color: var(--sim-label); }
.smm-pill { padding: 4px 10px; border-radius: 9px; border: 2px solid var(--sim-stroke); color: var(--sim-label); }
.smm-pill--a { border-color: var(--sim-series-1); background: color-mix(in oklab, var(--sim-series-1) 16%, var(--sim-bg-surface)); }
.smm-pill--b { border-color: var(--sim-series-2); background: color-mix(in oklab, var(--sim-series-2) 16%, var(--sim-bg-surface)); }
.smm-pill--c { border-color: var(--sim-series-3); background: color-mix(in oklab, var(--sim-series-3) 16%, var(--sim-bg-surface)); }
.smm-mat-stage { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 10px; padding: 8px 4px; }
.smm-mat-box { display: flex; flex-direction: column; align-items: center; gap: 5px; }
.smm-mat-lbl { font-family: var(--sim-font-display, var(--sim-font, sans-serif)); font-size: 14px; font-weight: 800; color: var(--sim-label-muted); }
.smm-mat-frame { display: grid; gap: 5px; padding: 7px 9px; border-left: 3px solid var(--sim-label); border-right: 3px solid var(--sim-label); border-radius: 8px; background: var(--sim-bg-surface); }
.smm-mcell { min-width: 38px; height: 34px; display: flex; align-items: center; justify-content: center; border-radius: 7px; font-family: var(--sim-font-mono, monospace); font-size: 15px; font-weight: 800; background: var(--sim-bg-surface); border: 1.5px solid color-mix(in oklab, var(--sim-stroke) 65%, transparent); color: var(--sim-label); box-sizing: border-box; }
.smm-mcell--row { background: color-mix(in oklab, var(--sim-series-2) 16%, var(--sim-bg-surface)); border-color: var(--sim-series-2); color: var(--sim-label); }
.smm-mcell--col { background: color-mix(in oklab, var(--sim-series-4) 16%, var(--sim-bg-surface)); border-color: var(--sim-series-4); color: var(--sim-label); }
.smm-mcell--out { cursor: pointer; }
.smm-mcell--out:hover { border-color: var(--sim-good); }
.smm-mcell--act { background: var(--sim-good); border-color: var(--sim-label); color: var(--sim-bg-deep); transform: scale(1.06); }
.smm-op { font-family: var(--sim-font-display, var(--sim-font, sans-serif)); font-size: 22px; font-weight: 800; color: var(--sim-accent); padding: 0 2px; }
.smm-dot-card { display: flex; flex-direction: column; gap: 7px; padding: 10px 12px; border-radius: 12px; background: var(--sim-bg-surface); border: 2px solid var(--sim-good); }
.smm-dot-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 6px; font-family: var(--sim-font-mono, monospace); font-size: 15px; font-weight: 800; color: var(--sim-label); }
.smm-dot-terms { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px; font-family: var(--sim-font-mono, monospace); font-size: 15px; font-weight: 800; }
.smm-term { display: inline-flex; align-items: center; gap: 4px; padding: 4px 9px; border-radius: 8px; background: var(--sim-bg-surface); border: 1.5px solid var(--sim-stroke); }
.smm-ta { color: var(--sim-series-2-ink, var(--sim-label)); }
.smm-tb { color: var(--sim-series-4-ink, var(--sim-label)); }
.smm-caption { padding: 9px 12px; border-radius: 11px; background: var(--sim-bg-surface); border: 2px solid var(--sim-stroke); font-size: 14px; font-weight: 700; color: var(--sim-label); }
`;

function nodeY(idx, count, topY = 56, botY = 178) {
  if (count <= 1) return (topY + botY) * 0.5;
  return topY + (idx / (count - 1)) * (botY - topY);
}

export function renderMappingHtml(spec, o = {}) {
  const selectedDomain = o.selectedDomain ?? null;
  const activePreset = o.activePreset ?? '';
  const presets = [
    ['many-one-into', 'Many-One & Into'],
    ['one-one-into', 'One-One & Into'],
    ['many-one-onto', 'Many-One & Onto'],
    ['bijective', 'Bijective'],
  ].map(([val, lbl]) =>
    `<button type="button" class="smm-btn ${activePreset === val ? (val === 'bijective' ? 'smm-btn--good' : 'smm-btn--act') : ''}" data-act="preset" data-val="${val}">${lbl}</button>`
  ).join('');

  const xA = 132;
  const xB = 428;
  const yPosA = new Map(spec.domain.map((d, i) => [d, nodeY(i, spec.domain.length, 62, 174)]));
  const yPosB = new Map(spec.codomain.map((c, i) => [c, nodeY(i, spec.codomain.length, 62, 174)]));

  let arrowsSvg = '';
  for (const [xVal, yVal] of spec.pairs) {
    const y0 = yPosA.get(xVal);
    const y1 = yPosB.get(yVal);
    const isCollision = spec.collisions.includes(yVal);
    const col = spec.bijective ? 'var(--sim-good)' : isCollision ? 'var(--sim-warning)' : 'var(--sim-accent)';
    const marker = spec.bijective ? 'smm-arr-g' : isCollision ? 'smm-arr-w' : 'smm-arr-a';
    const x0 = xA + 22;
    const x1 = xB - 24;
    arrowsSvg += `<path d="M ${x0} ${y0} C ${x0 + 95} ${y0}, ${x1 - 95} ${y1}, ${x1} ${y1}" fill="none" stroke="${col}" stroke-width="3" stroke-linecap="round" marker-end="url(#${marker})"/>`;
  }

  const nodesA = spec.domain.map((d) => {
    const cy = yPosA.get(d);
    const isSel = selectedDomain === d;
    return `<g class="smm-node" data-act="pickA" data-val="${esc(d)}">
      <circle cx="${xA}" cy="${cy}" r="18" fill="${isSel ? 'var(--sim-accent)' : 'var(--sim-bg-deep)'}" stroke="${isSel ? 'var(--sim-label)' : 'var(--sim-accent)'}" stroke-width="${isSel ? 3 : 2}"/>
      <text x="${xA}" y="${cy + 5}" text-anchor="middle" font-size="14" font-weight="900" fill="${isSel ? 'var(--sim-bg-deep)' : 'var(--sim-label)'}">${esc(d)}</text>
    </g>`;
  }).join('');

  const nodesB = spec.codomain.map((c) => {
    const cy = yPosB.get(c);
    const isUnhit = spec.unhit.includes(c);
    const isColl = spec.collisions.includes(c);
    const strokeCol = isColl ? 'var(--sim-warning)' : isUnhit ? 'var(--sim-stroke)' : 'var(--sim-good)';
    return `<g class="smm-node" data-act="pickB" data-val="${esc(c)}">
      <circle cx="${xB}" cy="${cy}" r="18" fill="var(--sim-bg-deep)" stroke="${strokeCol}" stroke-width="2.4" ${isUnhit ? 'stroke-dasharray="4 3"' : ''}/>
      <text x="${xB}" y="${cy + 5}" text-anchor="middle" font-size="14" font-weight="900" fill="${isUnhit ? 'var(--sim-label-muted)' : 'var(--sim-label)'}">${esc(c)}</text>
    </g>`;
  }).join('');

  return `<div class="smm-wrap">
    <div class="smm-bar"><div class="smm-btns">${presets}</div><span class="smm-chip ${spec.bijective ? 'smm-chip--good' : 'smm-chip--acc'}">${esc(spec.classification)}</span></div>
    <div class="smm-card"><svg class="smm-svg" viewBox="0 0 560 216" role="img" aria-label="Function mapping between domain A and codomain B">
      <defs>
        <marker id="smm-arr-a" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L7,4 L0,7 Z" fill="var(--sim-accent)"/></marker>
        <marker id="smm-arr-g" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L7,4 L0,7 Z" fill="var(--sim-good)"/></marker>
        <marker id="smm-arr-w" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,1 L7,4 L0,7 Z" fill="var(--sim-warning)"/></marker>
      </defs>
      <ellipse cx="${xA}" cy="118" rx="68" ry="86" fill="color-mix(in oklab, var(--sim-accent) 10%, var(--sim-bg-deep))" stroke="var(--sim-accent)" stroke-width="2.2"/>
      <ellipse cx="${xB}" cy="118" rx="68" ry="86" fill="color-mix(in oklab, var(--sim-good) 10%, var(--sim-bg-deep))" stroke="var(--sim-good)" stroke-width="2.2"/>
      ${arrowsSvg}${nodesA}${nodesB}
    </svg></div>
  </div>`;
}

export function renderCompositeHtml(spec, o = {}) {
  const gVariant = o.gVariant || 'perm1';
  const ac = spec.activeChain;
  return `<div class="smm-wrap">
    <div class="smm-bar">
      <div class="smm-btns">${spec.setA.map((a) => `<button type="button" class="smm-btn ${spec.activeInput === a ? 'smm-btn--act' : ''}" data-act="compIn" data-val="${esc(a)}">Trace x = ${esc(a)}</button>`).join('')}</div>
      <button type="button" class="smm-btn" data-act="swapG" data-val="${gVariant === 'perm1' ? 'perm2' : 'perm1'}">Swap Rule g</button>
    </div>
    <div class="smm-chain">
      <span class="smm-pill smm-pill--a">x = ${esc(ac.a)}</span>
      <span>--f--&gt;</span>
      <span class="smm-pill smm-pill--b">f(${esc(ac.a)}) = ${esc(ac.b)}</span>
      <span>--g--&gt;</span>
      <span class="smm-pill smm-pill--c">g(${esc(ac.b)}) = ${esc(ac.c)}</span>
    </div>
  </div>`;
}

export function renderMatrixMulHtml(spec) {
  const ar = spec.activeRow;
  const ac = spec.activeCol;
  const bd = spec.activeBreakdown;
  return `<div class="smm-wrap">
    ${bd ? `<div class="smm-dot-card"><div class="smm-dot-head"><span>C[${ar + 1}, ${ac + 1}] = ${esc(bd.expanded)}</span></div></div>` : ''}
  </div>`;
}

export function mountMappingMatrix(host, mode, spec, o = {}) {
  if (!host) return;
  if (mode === 'composite') host.innerHTML = renderCompositeHtml(spec, o);
  else if (mode === 'matrix') host.innerHTML = renderMatrixMulHtml(spec, o);
  else host.innerHTML = renderMappingHtml(spec, o);
}
