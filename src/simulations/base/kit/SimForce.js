/**
 * SimForce - Promoted physics vectors, symplectic orbital mechanics, gravity cutaways,
 * and torque/lever apparatus for Canvas2D SimScene lessons.
 *
 * Promoted from FramesArrows.js, FramesSpace.js, and FramesTorque.js.
 *
 * Vectors & Angles:
 *   ARROW_STYLE, arrowCol, arrowInk      canonical vector colour grammar
 *   drawBadgePill(ctx, c, text, x, y, o) chunky Quill pill badge with frame clamp & avoid
 *   drawForceArrow(ctx, c, o)            rimmed physics vector (solid or dashed glowing pseudo)
 *   drawAngleArc(ctx, c, o)              sector tint + rimmed arc + right-angle square + pill
 *   placeArrowLabels(ctx, c, items, o)   zero-overlap wrapper over SimLook.placeLabels
 *   headToTailSlide(v1, v2, progress)    pure stateless vector-addition slide & resultant helper
 *
 * Orbits & Gravity:
 *   EARTH_R_KM, G_SURFACE, ESCAPE_RATIO
 *   gravityAtHeight(hKm, R, g0)          exact inverse-square g(h) = g0 * (R/(R+h))^2
 *   gravityAtDepth(dKm, R, g0)           exact shell-theorem g(d) = g0 * (1 - d/R)
 *   orbitStep(speedRatio, t, o)          symplectic Velocity-Verlet orbit stepper
 *   tangentFlyOff(cx, cy, r, ang, v, dt, ccw)  straight-line tangential release
 *   drawSpaceBackdrop, drawSun, drawEarthGlobe, drawEarthCutaway, drawMoon, drawSatellite, drawGravityProbe
 *
 * Torque & Levers:
 *   computeTorque(F, d, thetaDeg)        tau = F * d * sin(theta)
 *   doorSwingAngle, wrenchTurnStep, beamTipAngle
 *   drawTopDownDoor, drawNutAndSpanner, drawCrowbarLever, drawTorqueBeam
 *
 * ASCII only. Zero hardcoded hex/rgb colours; closed SimTheme tokens + lookOf() only.
 */
import {
  W, H, mix, alpha, lighten, darken, luma, inkOn, font, rr, ellipse,
  drawShadow, mulberry32, clamp, clamp01, lerp, placeLabels,
} from './SimLook.js';
import { lookOf } from './lookProfile.js';

const TAU = Math.PI * 2;
const D2R = Math.PI / 180;
const isDay = (c) => luma(c.bgDeep) > 0.5;
const steelOf = (c) => (isDay(c)
  ? lighten(mix(c.waste, c.glass, 0.3), 0.3)
  : lighten(mix(c.waste, c.glass, 0.3), 0.16));
const woodOf = (c) => darken(mix(c.s8, c.s2, 0.48), isDay(c) ? 0.14 : 0.3);
const wallOf = (c) => (isDay(c) ? lighten(c.waste, 0.34) : lighten(c.waste, 0.12));

export const DEFAULT_LABEL_PX = 20;

// -- 1. Chunky Rimmed Physics Arrows & Angle Arcs --------------------------------

/**
 * Canonical arrow colour grammar resolved from scene colours `c`:
 * - velocity: teal (s7)
 * - force / gravity / tension: gold; normal: emerald (s3)
 * - pseudo: coral-warn (warning + bad), dashed + soft glow (accelerating frame ONLY)
 * - displacement: accent; resultant: amber (s2)
 * - acceleration: pink (s4); drag: orange (s8)
 */
export const ARROW_STYLE = Object.freeze({
  velocity:     Object.freeze({ token: 's7',     ink: 's7ink', dashed: false, glow: false, width: 11 }),
  force:        Object.freeze({ token: 'gold',   ink: 's2ink', dashed: false, glow: false, width: 12 }),
  gravity:      Object.freeze({ token: 'gold',   ink: 's2ink', dashed: false, glow: false, width: 12 }),
  tension:      Object.freeze({ token: 'gold',   ink: 's2ink', dashed: false, glow: false, width: 11 }),
  normal:       Object.freeze({ token: 's3',     ink: 's3ink', dashed: false, glow: false, width: 11 }),
  pseudo:       Object.freeze({ token: 'pseudo', ink: 'bad',   dashed: true,  glow: true,  width: 12 }),
  displacement: Object.freeze({ token: 'accent', ink: 's1ink', dashed: false, glow: false, width: 11 }),
  resultant:    Object.freeze({ token: 's2',     ink: 's2ink', dashed: false, glow: false, width: 12 }),
  acceleration: Object.freeze({ token: 's4',     ink: 's4ink', dashed: false, glow: false, width: 10 }),
  drag:         Object.freeze({ token: 's8',     ink: 's8ink', dashed: false, glow: false, width: 10 }),
});

export function arrowCol(c, kind = 'force') {
  if (kind === 'pseudo') return mix(c.warning, c.bad, 0.55);
  const st = ARROW_STYLE[kind];
  if (!st) return c[kind] ?? c.accent;
  return c[st.token] ?? c.accent;
}

export function arrowInk(c, kind = 'force') {
  if (kind === 'pseudo') {
    return luma(c.bgSurface) > 0.5
      ? darken(mix(c.warning, c.bad, 0.65), 0.12)
      : mix(c.warning, c.bad, 0.45);
  }
  const st = ARROW_STYLE[kind];
  if (!st) return c.label;
  return c[st.ink] ?? c[st.token] ?? c.label;
}

function poly(ctx, pts) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
    else ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
}

function measurePill(ctx, c, text, size = DEFAULT_LABEL_PX, display = true) {
  const sz = Math.max(14, size);
  ctx.save();
  ctx.font = font(c, 800, sz, display);
  const tw = ctx.measureText(String(text)).width;
  ctx.restore();
  return { w: Math.ceil(tw + sz * 0.95), h: Math.ceil(sz * 1.48) };
}

/**
 * Chunky Quill pill badge with solid lip, rim, contrast-safe ink, frame clamp,
 * and automatic nudging away from `o.avoid` boxes [{ x0, y0, w, h }].
 */
export function drawBadgePill(ctx, c, text, x, y, o = {}) {
  const txt = String(text ?? '');
  if (!txt) return null;
  const L = lookOf();
  const size = Math.max(14, o.size ?? DEFAULT_LABEL_PX);
  const display = o.display !== false;
  const bg = o.bg ?? c.raised;
  const ink = o.ink ?? inkOn(c, bg);
  const rim = o.rim ?? darken(bg, 0.42);
  const a = clamp01(o.alpha ?? 1);
  if (a <= 0.01) return null;

  const { w, h } = measurePill(ctx, c, txt, size, display);
  const f = o.frame ?? { x: 6, y: 6, w: W - 12, h: H - 12 };
  const pad = o.pad ?? 4;
  let cx = clamp(x, f.x + w / 2 + pad, f.x + f.w - w / 2 - pad);
  let cy = clamp(y, f.y + h / 2 + pad, f.y + f.h - h / 2 - pad);

  const avoid = o.avoid ?? [];
  const overlaps = (bx, by) => avoid.some((r) => (
    r && (bx - w / 2) < r.x0 + r.w + pad && r.x0 < (bx + w / 2) + pad
    && (by - h / 2) < r.y0 + r.h + pad && r.y0 < (by + h / 2) + pad
  ));
  if (avoid.length && overlaps(cx, cy)) {
    const stepY = h + 6;
    const stepX = w * 0.55;
    const tries = [
      [0, -stepY], [0, stepY], [stepX, 0], [-stepX, 0],
      [stepX, -stepY], [-stepX, -stepY], [stepX, stepY], [-stepX, stepY],
      [0, -stepY * 2], [0, stepY * 2],
    ];
    for (const [ox, oy] of tries) {
      const tx = clamp(cx + ox, f.x + w / 2 + pad, f.x + f.w - w / 2 - pad);
      const ty = clamp(cy + oy, f.y + h / 2 + pad, f.y + f.h - h / 2 - pad);
      if (!overlaps(tx, ty)) { cx = tx; cy = ty; break; }
    }
  }

  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  const rad = Math.min(h / 2, 13 * L.radius);
  ctx.save();
  ctx.globalAlpha *= a;
  if (L.lip > 0) {
    rr(ctx, x0, y0 + 3.2 * L.lip, w, h, rad);
    ctx.fillStyle = darken(bg, 0.44);
    ctx.fill();
  }
  rr(ctx, x0, y0, w, h, rad);
  ctx.fillStyle = bg;
  ctx.fill();
  if (L.gloss > 0) {
    ctx.save();
    rr(ctx, x0, y0, w, h, rad);
    ctx.clip();
    ctx.fillStyle = alpha(lighten(bg, 0.45), 0.3 * L.gloss);
    ctx.fillRect(x0 + 4, y0 + 2, w - 8, Math.max(3, h * 0.22));
    ctx.restore();
  }
  rr(ctx, x0, y0, w, h, rad);
  ctx.strokeStyle = rim;
  ctx.lineWidth = 2.2 * L.rim;
  ctx.stroke();

  ctx.font = font(c, 800, size, display);
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(txt, cx, cy + 0.5);
  ctx.restore();
  return { x0, y0, w, h, cx, cy };
}

/**
 * Chunky rimmed Quill physics arrow for any angle/sign.
 * Origin: (o.x, o.y). Endpoint via { x2, y2 } | { dx, dy } | { angle, length } | { angle, magnitude, scale }.
 * Options: kind, col, grow (0..1), width, dashed, glow, dot (default true),
 *   label, labelSize, labelSide (1|-1), labelAt ('mid'|'tip'|0..1), avoid, frame, alpha.
 * Returns { tail, tip, len, angle, labelBox }.
 */
export function drawForceArrow(ctx, c, o = {}) {
  const L = lookOf();
  const x = o.x ?? 100;
  const y = o.y ?? 100;
  const kind = o.kind ?? 'force';
  const st = ARROW_STYLE[kind] ?? ARROW_STYLE.force;
  const col = o.col ?? arrowCol(c, kind);
  const dashed = o.dashed ?? st.dashed;
  const hasGlow = (o.glow ?? st.glow) && L.gloss > 0;
  const grow = clamp01(o.grow ?? 1);
  const a = clamp01(o.alpha ?? 1);

  let dx = 0;
  let dy = 0;
  if (o.x2 != null && o.y2 != null) {
    dx = o.x2 - x; dy = o.y2 - y;
  } else if (o.dx != null || o.dy != null) {
    dx = o.dx ?? 0; dy = o.dy ?? 0;
  } else {
    const ang = o.angle ?? 0;
    let rawLen = o.length;
    if (rawLen == null) {
      const mag = o.magnitude ?? 0;
      rawLen = mag === 0 ? 0 : clamp(Math.abs(mag) * (o.scale ?? 10), o.minLen ?? 24, o.maxLen ?? 260);
      const sign = mag < 0 ? -1 : 1;
      dx = Math.cos(ang) * rawLen * sign;
      dy = Math.sin(ang) * rawLen * sign;
    } else {
      dx = Math.cos(ang) * rawLen;
      dy = Math.sin(ang) * rawLen;
    }
  }

  const fullLen = Math.hypot(dx, dy);
  const len = fullLen * grow;
  const ang = fullLen > 1e-6 ? Math.atan2(dy, dx) : (o.angle ?? 0);
  const ux = Math.cos(ang);
  const uy = Math.sin(ang);
  const nx = -uy;
  const ny = ux;
  const tipX = x + ux * len;
  const tipY = y + uy * len;
  const w = o.width ?? st.width;

  if (a <= 0.01) return { tail: { x, y }, tip: { x: tipX, y: tipY }, len, angle: ang, labelBox: null };

  ctx.save();
  ctx.globalAlpha *= a;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (len < 6) {
    ctx.beginPath();
    ctx.arc(x, y, Math.max(4.5, w * 0.45), 0, TAU);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.strokeStyle = darken(col, 0.45);
    ctx.lineWidth = 2.2 * L.rim;
    ctx.stroke();
    ctx.restore();
    let labelBox = null;
    if (o.label) {
      const side = o.labelSide ?? 1;
      labelBox = drawBadgePill(ctx, c, o.label, x + nx * 28 * side, y + ny * 28 * side, {
        bg: col, size: o.labelSize ?? DEFAULT_LABEL_PX, avoid: o.avoid, frame: o.frame, alpha: a,
      });
    }
    return { tail: { x, y }, tip: { x, y }, len: 0, angle: ang, labelBox };
  }

  const hl = clamp(w * 2.0, 13, Math.min(len * 0.52, 32));
  const hw = w * 1.15;
  const bx = x + ux * (len - hl);
  const by = y + uy * (len - hl);
  const rim = darken(col, 0.46);
  const lit = (nx + ny) < 0 ? alpha(lighten(col, 0.36), 0.88) : alpha(darken(col, 0.16), 0.88);
  const shade = (nx + ny) < 0 ? alpha(darken(col, 0.16), 0.88) : alpha(lighten(col, 0.36), 0.88);

  if (dashed) {
    const shaftLen = Math.max(0, len - hl);
    if (hasGlow) {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tipX, tipY);
      ctx.strokeStyle = alpha(col, 0.28); ctx.lineWidth = w + 12; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(tipX, tipY);
      ctx.strokeStyle = alpha(col, 0.42); ctx.lineWidth = w + 5; ctx.stroke();
    }
    const dashLen = 13;
    const gapLen = 7;
    const pitch = dashLen + gapLen;
    for (let s = 2; s < shaftLen - 2; s += pitch) {
      const s0 = s;
      const s1 = Math.min(shaftLen - 1, s + dashLen);
      if (s1 - s0 < 4) continue;
      const p0x = x + ux * s0;
      const p0y = y + uy * s0;
      const p1x = x + ux * s1;
      const p1y = y + uy * s1;
      const segPts = [
        [p0x + nx * w / 2, p0y + ny * w / 2],
        [p1x + nx * w / 2, p1y + ny * w / 2],
        [p1x - nx * w / 2, p1y - ny * w / 2],
        [p0x - nx * w / 2, p0y - ny * w / 2],
      ];
      poly(ctx, segPts); ctx.fillStyle = col; ctx.fill();
      poly(ctx, [segPts[0], segPts[1], [p1x, p1y], [p0x, p0y]]); ctx.fillStyle = lit; ctx.fill();
      poly(ctx, segPts); ctx.strokeStyle = rim; ctx.lineWidth = 2.2 * L.rim; ctx.stroke();
    }
    const headPts = [
      [bx + nx * hw, by + ny * hw],
      [tipX, tipY],
      [bx - nx * hw, by - ny * hw],
      [bx + ux * hl * 0.22, by + uy * hl * 0.22],
    ];
    poly(ctx, headPts); ctx.fillStyle = col; ctx.fill();
    poly(ctx, [headPts[0], headPts[1], [bx + ux * hl * 0.22, by + uy * hl * 0.22]]);
    ctx.fillStyle = lit; ctx.fill();
    poly(ctx, headPts); ctx.strokeStyle = rim; ctx.lineWidth = 2.2 * L.rim; ctx.stroke();
  } else {
    const shape = [
      [x + nx * w / 2, y + ny * w / 2],
      [bx + nx * w / 2, by + ny * w / 2],
      [bx + nx * hw, by + ny * hw],
      [tipX, tipY],
      [bx - nx * hw, by - ny * hw],
      [bx - nx * w / 2, by - ny * w / 2],
      [x - nx * w / 2, y - ny * w / 2],
    ];
    if (hasGlow) {
      poly(ctx, shape); ctx.strokeStyle = alpha(col, 0.34); ctx.lineWidth = 10; ctx.stroke();
    }
    if (L.lip > 0) {
      ctx.save();
      ctx.translate(0, 2.8 * L.lip);
      poly(ctx, shape); ctx.fillStyle = alpha(darken(col, 0.55), 0.48); ctx.fill();
      ctx.restore();
    }
    poly(ctx, shape); ctx.fillStyle = col; ctx.fill();
    poly(ctx, [shape[0], shape[1], shape[2], shape[3], [bx, by], [x, y]]);
    ctx.fillStyle = lit; ctx.fill();
    poly(ctx, [[x, y], [bx, by], shape[3], shape[4], shape[5], shape[6]]);
    ctx.fillStyle = shade; ctx.fill();
    poly(ctx, shape); ctx.strokeStyle = rim; ctx.lineWidth = 2.2 * L.rim; ctx.stroke();
  }

  if (o.dot !== false) {
    ctx.beginPath();
    ctx.arc(x, y, Math.max(4, w * 0.4), 0, TAU);
    ctx.fillStyle = darken(col, 0.25);
    ctx.fill();
    ctx.strokeStyle = rim;
    ctx.lineWidth = 1.8 * L.rim;
    ctx.stroke();
  }
  ctx.restore();

  let labelBox = null;
  if (o.label != null && o.label !== '') {
    const size = o.labelSize ?? DEFAULT_LABEL_PX;
    const side = o.labelSide === -1 ? -1 : 1;
    const m = measurePill(ctx, c, o.label, size, true);
    let lx;
    let ly;
    if (o.labelAt === 'tip') {
      const gap = Math.max(m.w * 0.52, m.h * 0.55) + 10;
      lx = tipX + ux * gap;
      ly = tipY + uy * gap;
    } else {
      const frac = typeof o.labelAt === 'number' ? o.labelAt : 0.5;
      const offset = w * 0.5 + 10 + Math.abs(nx) * m.w * 0.5 + Math.abs(ny) * m.h * 0.5;
      lx = x + ux * len * frac + nx * side * offset;
      ly = y + uy * len * frac + ny * side * offset;
    }
    labelBox = drawBadgePill(ctx, c, o.label, lx, ly, {
      bg: col, size, avoid: o.avoid, frame: o.frame, alpha: a,
    });
  }
  return { tail: { x, y }, tip: { x: tipX, y: tipY }, len, angle: ang, labelBox };
}

/** Alias matching FramesArrows.drawArrow. */
export const drawArrow = drawForceArrow;

/**
 * Crisp angle arc between `startAngle` and `endAngle` (radians, screen sense) at (cx, cy).
 * Draws sector tint, rimmed arc (or right-angle square near 90 deg), and optional pill badge.
 */
export function drawAngleArc(ctx, c, o = {}) {
  const cx = o.cx ?? 340;
  const cy = o.cy ?? 260;
  const r = o.r ?? 44;
  const a0 = o.startAngle ?? 0;
  let delta = (o.endAngle ?? Math.PI / 2) - a0;
  if (o.shortest !== false) {
    while (delta > Math.PI) delta -= TAU;
    while (delta < -Math.PI) delta += TAU;
  }
  const a1 = a0 + delta;
  const ccw = delta < 0;
  const col = o.col ?? c.annot;
  const a = clamp01(o.alpha ?? 1);
  if (a <= 0.01 || Math.abs(delta) < 0.01) return { midAngle: a0, delta: 0, deg: 0, labelBox: null };

  const isRight = o.rightAngle ?? (Math.abs(Math.abs(delta) - Math.PI / 2) < 0.04);

  ctx.save();
  ctx.globalAlpha *= a;
  if (isRight) {
    const s = Math.min(r * 0.55, 20);
    const u0x = Math.cos(a0) * s;
    const u0y = Math.sin(a0) * s;
    const u1x = Math.cos(a1) * s;
    const u1y = Math.sin(a1) * s;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + u0x, cy + u0y);
    ctx.lineTo(cx + u0x + u1x, cy + u0y + u1y);
    ctx.lineTo(cx + u1x, cy + u1y);
    ctx.closePath();
    ctx.fillStyle = alpha(col, 0.24);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx + u0x, cy + u0y);
    ctx.lineTo(cx + u0x + u1x, cy + u0y + u1y);
    ctx.lineTo(cx + u1x, cy + u1y);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.8;
    ctx.lineJoin = 'round';
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, a0, a1, ccw);
    ctx.closePath();
    ctx.fillStyle = alpha(col, 0.22);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0, a1, ccw);
    ctx.strokeStyle = darken(col, 0.35);
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0, a1, ccw);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }
  ctx.restore();

  const mid = a0 + delta * 0.5;
  let labelBox = null;
  if (o.label != null && o.label !== '') {
    const size = o.labelSize ?? DEFAULT_LABEL_PX;
    const dist = r + (o.labelGap ?? 24);
    const lx = cx + Math.cos(mid) * dist;
    const ly = cy + Math.sin(mid) * dist;
    labelBox = drawBadgePill(ctx, c, o.label, lx, ly, {
      bg: col, size, avoid: o.avoid, frame: o.frame, alpha: a,
    });
  }
  return { midAngle: mid, delta, deg: Math.abs(delta / D2R), labelBox };
}

/**
 * Zero-overlap placement wrapper over SimLook.placeLabels for multiple arrow/arc labels.
 * items: [{ text, anchors: [[x, y], ...], size?, bg? }]
 */
export function placeArrowLabels(ctx, c, items, o = {}) {
  const sized = items.map((it) => {
    const m = measurePill(ctx, c, it.text, it.size ?? DEFAULT_LABEL_PX, true);
    return { ...it, w: m.w, h: m.h };
  });
  const boxes = placeLabels(sized, {
    frame: o.frame ?? { x: 8, y: 8, w: W - 16, h: H - 16 },
    gap: o.gap ?? 12,
    pad: o.pad ?? 6,
    avoid: o.avoid ?? [],
  });
  return boxes.map((b, i) => ({
    ...b,
    cx: b.x0 + b.w / 2,
    cy: b.y0 + b.h / 2,
    text: items[i].text,
    bg: items[i].bg,
  }));
}

/**
 * Pure stateless vector-addition slide helper (progress in 0..1):
 *   0..0.60: v2 slides smoothly to the tip of v1
 *   0.60..1.0: resultant R = v1 + v2 grows from 0 to 1 from origin to tip of slid v2.
 */
export function headToTailSlide(v1, v2, progress) {
  const p = clamp01(progress);
  const slideU = clamp01(p / 0.6);
  const s = slideU * slideU * (3 - 2 * slideU);
  const rGrow = clamp01((p - 0.6) / 0.4);
  const rEase = rGrow * rGrow * (3 - 2 * rGrow);
  const v2x = lerp(v2.x ?? v1.x, v1.x + v1.dx, s);
  const v2y = lerp(v2.y ?? v1.y, v1.y + v1.dy, s);
  return {
    v1: { x: v1.x, y: v1.y, dx: v1.dx, dy: v1.dy },
    v2: { x: v2x, y: v2y, dx: v2.dx, dy: v2.dy },
    resultant: { x: v1.x, y: v1.y, dx: v1.dx + v2.dx, dy: v1.dy + v2.dy, grow: rEase },
    slid: slideU >= 1,
    done: p >= 1,
  };
}

// -- 2. Symplectic Orbital Mechanics, Gravity & Space Cast -----------------------

export const EARTH_R_KM = 6400;
export const G_SURFACE = 9.8;
export const ESCAPE_RATIO = Math.SQRT2;

/** Exact inverse-square gravity above surface: g(h) = g0 * (R / (R + h))^2. */
export function gravityAtHeight(hKm, R = EARTH_R_KM, g0 = G_SURFACE) {
  const h = Math.max(0, hKm);
  const ratio = R / (R + h);
  return g0 * ratio * ratio;
}

/** Uniform-density shell-theorem gravity at depth d: g(d) = g0 * (1 - d / R). */
export function gravityAtDepth(dKm, R = EARTH_R_KM, g0 = G_SURFACE) {
  const d = clamp(dKm, 0, R);
  return g0 * (1 - d / R);
}

/**
 * Pure stateless symplectic Velocity-Verlet orbit stepper from periapsis (r0, 0)
 * with initial tangential speed v0 = speedRatio * v_c:
 * - speedRatio = 1.0            -> exact circle of radius r0
 * - 1.0 < speedRatio < sqrt(2)  -> closed Kepler ellipse (conserves energy, never spirals)
 * - speedRatio >= sqrt(2)       -> parabolic / hyperbolic escape trajectory
 * - speedRatio < 1.0            -> inner ellipse (marks `crashed` if r <= rBody)
 * o: { cx = 340, cy = 260, r0 = 110, rBody = 34, omega0 = 1.0, trailSteps = 60, ccw = true }
 */
export function orbitStep(speedRatio, t, o = {}) {
  const cx = o.cx ?? 340;
  const cy = o.cy ?? 260;
  const r0 = o.r0 ?? 110;
  const rBody = o.rBody ?? 34;
  const omega0 = o.omega0 ?? 1.0;
  const dir = o.ccw === false ? 1 : -1; // -1 = CCW on screen (y down)
  const mu = omega0 * omega0 * r0 * r0 * r0;
  const vc = omega0 * r0;
  const tt = Math.max(0, t);

  let x = r0;
  let y = 0;
  let vx = 0;
  let vy = dir * speedRatio * vc;
  const dt = 0.004;
  const steps = Math.min(4000, Math.round(tt / dt));
  const trailEvery = Math.max(1, Math.floor(steps / (o.trailSteps ?? 60)));
  const trail = [{ x: cx + x, y: cy + y }];
  let crashed = false;

  const accel = (px, py) => {
    const r2 = px * px + py * py;
    const r = Math.sqrt(r2);
    const invR3 = r > 1e-4 ? -mu / (r2 * r) : 0;
    return [invR3 * px, invR3 * py, r];
  };

  let [ax, ay, r] = accel(x, y);
  for (let i = 1; i <= steps; i++) {
    const nx = x + vx * dt + 0.5 * ax * dt * dt;
    const ny = y + vy * dt + 0.5 * ay * dt * dt;
    const [nax, nay, nr] = accel(nx, ny);
    vx += 0.5 * (ax + nax) * dt;
    vy += 0.5 * (ay + nay) * dt;
    x = nx;
    y = ny;
    ax = nax;
    ay = nay;
    r = nr;
    if (i % trailEvery === 0 || i === steps) trail.push({ x: cx + x, y: cy + y });
    if (r <= rBody) { crashed = true; break; }
  }

  return {
    x: cx + x,
    y: cy + y,
    vx,
    vy,
    r,
    speed: Math.hypot(vx, vy),
    escaped: speedRatio >= ESCAPE_RATIO - 1e-4,
    closed: speedRatio < ESCAPE_RATIO - 1e-4 && !crashed,
    crashed,
    trail,
  };
}

/** Exact straight-line tangential release when thread or gravity cuts. */
export function tangentFlyOff(cx, cy, r, cutAngle, speedPx, dtAfterCut, ccw = false) {
  const sx = cx + Math.cos(cutAngle) * r;
  const sy = cy + Math.sin(cutAngle) * r;
  const dir = ccw ? -1 : 1;
  const tx = -Math.sin(cutAngle) * dir;
  const ty = Math.cos(cutAngle) * dir;
  const dt = Math.max(0, dtAfterCut);
  return {
    start: { x: sx, y: sy },
    x: sx + tx * speedPx * dt,
    y: sy + ty * speedPx * dt,
    tx,
    ty,
    angle: Math.atan2(ty, tx),
  };
}

/** Context-true deep space backdrop staying deep night indigo in both light and dark themes. */
export function drawSpaceBackdrop(ctx, c, o = {}) {
  const x = o.x ?? 0;
  const y = o.y ?? 0;
  const w = o.w ?? W;
  const h = o.h ?? H;
  const deepBase = isDay(c) ? darken(mix(c.label, c.s5, 0.2), 0.32) : darken(c.bgDeep, 0.14);
  const deepMid = isDay(c) ? darken(mix(c.label, c.s1, 0.25), 0.14) : mix(c.bgDeep, c.bgSurface, 0.45);
  const starCol = isDay(c) ? c.bgDeep : (c.setStar ?? c.label);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const grad = ctx.createRadialGradient(x + w * 0.35, y + h * 0.28, 20, x + w * 0.5, y + h * 0.5, Math.max(w, h) * 0.78);
  grad.addColorStop(0, deepMid);
  grad.addColorStop(1, deepBase);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  const rnd = mulberry32(o.seed ?? 42);
  const count = o.stars ?? 48;
  for (let i = 0; i < count; i++) {
    const sx = x + rnd() * w;
    const sy = y + rnd() * h;
    const sr = 0.8 + rnd() * 1.6;
    const a = 0.3 + rnd() * 0.65;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, TAU);
    ctx.fillStyle = alpha(starCol, a);
    ctx.fill();
  }
  ctx.restore();
  return { deepBase, starCol };
}

/** Chunky Quill Sun with soft radial emitter glow and corona rays. */
export function drawSun(ctx, c, o = {}) {
  const L = lookOf();
  const cx = o.cx ?? 340;
  const cy = o.cy ?? 260;
  const r = o.r ?? 34;
  const col = c.gold;
  ctx.save();
  if (L.gloss > 0) {
    const glowR = r * 2.4;
    const g = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, glowR);
    g.addColorStop(0, alpha(col, 0.48 * L.gloss));
    g.addColorStop(0.5, alpha(c.s8, 0.18 * L.gloss));
    g.addColorStop(1, alpha(col, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, glowR, 0, TAU);
    ctx.fill();
  }
  ctx.strokeStyle = alpha(col, 0.62);
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  const nRays = o.rays ?? 10;
  for (let i = 0; i < nRays; i++) {
    const a = (i / nRays) * TAU + (o.rot ?? 0);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r + 5), cy + Math.sin(a) * (r + 5));
    ctx.lineTo(cx + Math.cos(a) * (r + 11), cy + Math.sin(a) * (r + 11));
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fillStyle = col;
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.clip();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.arc(cx - r * 0.22, cy - r * 0.22, r * 0.96, 0, TAU, true);
  ctx.fillStyle = mix(col, c.s8, 0.45);
  ctx.fill('evenodd');
  ctx.restore();
  if (L.gloss > 0) {
    ctx.beginPath();
    ctx.arc(cx - r * 0.28, cy - r * 0.3, r * 0.24, 0, TAU);
    ctx.fillStyle = alpha(lighten(col, 0.65), 0.85 * L.gloss);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.strokeStyle = darken(c.s8, 0.35);
  ctx.lineWidth = 2.4 * L.rim;
  ctx.stroke();
  ctx.restore();
  return { cx, cy, r };
}

/** Chunky Quill Earth globe with continents, cushion shade, gloss, and optional altitude tower. */
export function drawEarthGlobe(ctx, c, o = {}) {
  const L = lookOf();
  const cx = o.cx ?? 340;
  const cy = o.cy ?? 260;
  const r = o.r ?? 64;
  const ocean = c.s1;
  const land = c.s3;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 5, 0, TAU);
  ctx.fillStyle = alpha(c.glass, 0.2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fillStyle = ocean;
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.clip();
  ctx.fillStyle = land;
  ellipse(ctx, cx - r * 0.28, cy - r * 0.18, r * 0.34, r * 0.24, -0.3); ctx.fill();
  ellipse(ctx, cx + r * 0.24, cy + r * 0.14, r * 0.32, r * 0.28, 0.4); ctx.fill();
  ellipse(ctx, cx + r * 0.16, cy - r * 0.48, r * 0.26, r * 0.15, 0.15); ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.arc(cx - r * 0.22, cy - r * 0.22, r * 0.98, 0, TAU, true);
  ctx.fillStyle = alpha(darken(ocean, 0.42), 0.55);
  ctx.fill('evenodd');
  if (L.gloss > 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.78, Math.PI * 1.08, Math.PI * 1.44);
    ctx.strokeStyle = alpha(lighten(c.glass, 0.6), 0.78 * L.gloss);
    ctx.lineWidth = Math.max(3, r * 0.08);
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.strokeStyle = darken(ocean, 0.45);
  ctx.lineWidth = 2.8 * L.rim;
  ctx.stroke();

  let towerTip = null;
  if (o.towerH > 0) {
    const th = o.towerH;
    const steel = steelOf(c);
    ctx.strokeStyle = darken(steel, 0.38); ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx, cy - r + 2); ctx.lineTo(cx, cy - r - th); ctx.stroke();
    ctx.strokeStyle = steel; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(cx, cy - r + 2); ctx.lineTo(cx, cy - r - th); ctx.stroke();
    rr(ctx, cx - 10, cy - r - th - 4, 20, 7, 3);
    ctx.fillStyle = c.gold; ctx.fill();
    ctx.strokeStyle = darken(c.gold, 0.45); ctx.lineWidth = 1.8 * L.rim; ctx.stroke();
    towerTip = { x: cx, y: cy - r - th - 4 };
  }
  ctx.restore();
  return { cx, cy, r, northPole: { x: cx, y: cy - r }, towerTip };
}

/** Layered Earth cross-section for shell-theorem depth/altitude gravity lessons. */
export function drawEarthCutaway(ctx, c, o = {}) {
  const L = lookOf();
  const cx = o.cx ?? 310;
  const cy = o.cy ?? 270;
  const R = o.r ?? 130;
  const dFrac = clamp01(o.depthFrac ?? 0.45);
  const hFrac = Math.max(0, o.heightFrac ?? 0);
  const innerR = Math.max(4, R * (1 - dFrac));
  const outerCol = mix(c.s1, c.waste, 0.45);
  const innerCol = c.s8;
  const coreCol = c.gold;

  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU);
  ctx.fillStyle = alpha(darken(outerCol, 0.22), 0.72); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.arc(cx, cy, innerR, 0, TAU, true);
  ctx.clip('evenodd');
  ctx.strokeStyle = alpha(c.labelMuted, 0.18); ctx.lineWidth = 2;
  for (let off = -R * 2; off <= R * 2; off += 14) {
    ctx.beginPath(); ctx.moveTo(cx + off, cy - R); ctx.lineTo(cx + off + R, cy + R); ctx.stroke();
  }
  ctx.restore();

  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU);
  ctx.strokeStyle = c.s1; ctx.lineWidth = 5.5; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, R + 2, 0, TAU);
  ctx.strokeStyle = darken(c.s1, 0.42); ctx.lineWidth = 2.2 * L.rim; ctx.stroke();

  if (innerR > 4) {
    ctx.beginPath(); ctx.arc(cx, cy, innerR + 6, 0, TAU);
    ctx.fillStyle = alpha(coreCol, 0.24); ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, innerR, 0, TAU);
    ctx.fillStyle = innerCol; ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, innerR, 0, TAU); ctx.clip();
    ctx.beginPath(); ctx.arc(cx, cy, innerR * 0.52, 0, TAU);
    ctx.fillStyle = coreCol; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, innerR, 0, TAU);
    ctx.arc(cx - innerR * 0.2, cy - innerR * 0.2, innerR * 0.96, 0, TAU, true);
    ctx.fillStyle = alpha(darken(innerCol, 0.32), 0.55); ctx.fill('evenodd');
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, innerR, 0, TAU);
    ctx.strokeStyle = lighten(coreCol, 0.25); ctx.lineWidth = 2.6; ctx.stroke();
  }

  const shaftW = 11;
  rr(ctx, cx - shaftW / 2, cy - R - 2, shaftW, R + 2, 4);
  ctx.fillStyle = darken(c.bgDeep, 0.1); ctx.fill();
  ctx.strokeStyle = steelOf(c); ctx.lineWidth = 1.8; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, TAU);
  ctx.fillStyle = c.label; ctx.fill();

  const towerPx = hFrac * R;
  let probePt = { x: cx, y: cy - R + dFrac * R };
  if (towerPx > 0) {
    const steel = steelOf(c);
    ctx.strokeStyle = steel; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy - R - towerPx); ctx.stroke();
    probePt = { x: cx, y: cy - R - towerPx };
  }
  ctx.restore();
  return { cx, cy, R, innerR, surface: { x: cx, y: cy - R }, centre: { x: cx, y: cy }, probeAt: probePt };
}

/** Chunky rimmed Moon with craters and cushion shading. */
export function drawMoon(ctx, c, o = {}) {
  const L = lookOf();
  const cx = o.cx ?? 480;
  const cy = o.cy ?? 180;
  const r = o.r ?? 18;
  const col = mix(c.glass, c.waste, 0.42);
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fillStyle = col; ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
  ctx.arc(cx - r * 0.22, cy - r * 0.22, r * 0.96, 0, TAU, true);
  ctx.fillStyle = darken(col, 0.25); ctx.fill('evenodd');
  ctx.fillStyle = darken(col, 0.18);
  for (const [dx, dy, cr] of [[-0.28, -0.15, 0.2], [0.24, 0.22, 0.16], [0.18, -0.3, 0.12]]) {
    ctx.beginPath(); ctx.arc(cx + dx * r, cy + dy * r, cr * r, 0, TAU); ctx.fill();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
  ctx.strokeStyle = darken(col, 0.45); ctx.lineWidth = 2.2 * L.rim; ctx.stroke();
  ctx.restore();
  return { cx, cy, r };
}

/** Chunky orbital satellite with twin solar wing arrays. */
export function drawSatellite(ctx, c, o = {}) {
  const L = lookOf();
  const cx = o.cx ?? 460;
  const cy = o.cy ?? 170;
  const s = o.scale ?? 1;
  const angle = o.angle ?? -0.25;
  const steel = steelOf(c);
  const panel = c.s1;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.scale(s, s);
  for (const sx of [-1, 1]) {
    rr(ctx, sx > 0 ? 11 : -35, -8, 24, 16, 3);
    ctx.fillStyle = panel; ctx.fill();
    ctx.strokeStyle = darken(panel, 0.45); ctx.lineWidth = 1.8 * L.rim; ctx.stroke();
    ctx.strokeStyle = alpha(lighten(panel, 0.5), 0.7); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(sx > 0 ? 11 : -35, 0); ctx.lineTo(sx > 0 ? 35 : -11, 0); ctx.stroke();
  }
  rr(ctx, -11, -10, 22, 20, 6);
  ctx.fillStyle = steel; ctx.fill();
  ctx.strokeStyle = darken(steel, 0.45); ctx.lineWidth = 2.2 * L.rim; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, -14, 3.5, 0, TAU);
  ctx.fillStyle = c.gold; ctx.fill();
  ctx.restore();
  return { cx, cy };
}

/** Chunky scientific gravity-sensor capsule with beacon light and optional tag. */
export function drawGravityProbe(ctx, c, o = {}) {
  const L = lookOf();
  const x = o.x ?? 310;
  const y = o.y ?? 110;
  const r = o.r ?? 13;
  const body = c.s7;
  const rim = darken(body, 0.45);
  ctx.save();
  ctx.strokeStyle = steelOf(c); ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x, y - r - 10); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y - r - 11, 3.8, 0, TAU);
  ctx.fillStyle = c.gold; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = body; ctx.fill();
  ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  ctx.arc(cxOffset(x, -r * 0.25), cxOffset(y, -r * 0.25), r * 0.95, 0, TAU, true);
  ctx.fillStyle = darken(body, 0.24); ctx.fill('evenodd');
  ctx.restore();
  if (L.gloss > 0) {
    ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.25, 0, TAU);
    ctx.fillStyle = alpha(lighten(body, 0.6), 0.85 * L.gloss); ctx.fill();
  }
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  ctx.strokeStyle = rim; ctx.lineWidth = 2.2 * L.rim; ctx.stroke();
  ctx.restore();
  let labelBox = null;
  if (o.label) {
    labelBox = drawBadgePill(ctx, c, o.label, x + r + 52, y, { bg: body, size: o.labelSize ?? 18 });
  }
  return { x, y, r, labelBox };
}

function cxOffset(v, dv) { return v + dv; }

// -- 3. Torque & Turning-Effect Apparatus ----------------------------------------

function cushionRect(ctx, x, y, w, h, r, col, o = {}) {
  const L = lookOf();
  const rad = r * L.radius;
  if (o.lip && L.lip > 0) {
    ctx.save();
    ctx.translate(0, o.lip * L.lip);
    rr(ctx, x, y, w, h, rad);
    ctx.fillStyle = darken(col, 0.44);
    ctx.fill();
    ctx.restore();
  }
  rr(ctx, x, y, w, h, rad);
  ctx.fillStyle = col;
  ctx.fill();
  ctx.save();
  rr(ctx, x, y, w, h, rad);
  ctx.clip();
  ctx.fillStyle = darken(col, o.shade ?? 0.18);
  ctx.fillRect(x, y + h * 0.62, w, h);
  if (L.gloss > 0) {
    ctx.fillStyle = alpha(lighten(col, 0.44), 0.72 * L.gloss);
    rr(ctx, x + 5, y + 2, Math.max(4, w - 10), Math.max(3, h * 0.16), 2);
    ctx.fill();
  }
  ctx.restore();
  rr(ctx, x, y, w, h, rad);
  ctx.strokeStyle = darken(col, 0.44);
  ctx.lineWidth = (o.lw ?? 2.4) * L.rim;
  ctx.stroke();
}

/** Exact torque magnitude tau = F * d * sin(thetaDeg). */
export function computeTorque(F, d, thetaDeg = 90) {
  return F * d * Math.sin(thetaDeg * D2R);
}

/** Pure stateless door swing angle (radians; negative swings open upward around left hinge). */
export function doorSwingAngle(tau, t, o = {}) {
  const maxRad = (o.maxDeg ?? 58) * D2R;
  const tauRef = o.tauRef ?? 20;
  if (Math.abs(tau) < 1e-4) return 0;
  const target = clamp(tau / tauRef, -1, 1) * maxRad;
  const tt = Math.max(0, t);
  const dur = o.dur ?? 0.9;
  const u = clamp01(tt / dur);
  const ease = u >= 1 ? 1 : 1 - Math.exp(-5.2 * u) * Math.cos(3.2 * u);
  return -target * ease;
}

/** Wrench turn step: effort wiggle if below threshold, smooth turn above threshold. */
export function wrenchTurnStep(tau, threshold, t, o = {}) {
  const tt = Math.max(0, t);
  const dur = o.dur ?? 1.0;
  const u = clamp01(tt / dur);
  if (Math.abs(tau) < threshold) {
    const shake = u >= 1 ? 0 : Math.sin(u * Math.PI * 4) * (1 - u) * 0.045 * Math.sign(tau || 1);
    return { angle: shake, turned: false, stuck: true };
  }
  const excess = clamp((Math.abs(tau) - threshold) / Math.max(1, threshold), 0.35, 1.4);
  const target = excess * ((o.turnDeg ?? 55) * D2R) * Math.sign(tau);
  const ease = u * u * (3 - 2 * u);
  return { angle: target * ease, turned: u >= 0.95, stuck: false };
}

/** Smooth damped balance-beam tilt (radians; + = clockwise / right side down). */
export function beamTipAngle(netTorque, t, o = {}) {
  const maxRad = (o.maxDeg ?? 18) * D2R;
  const scale = o.scale ?? 18;
  const target = maxRad * Math.tanh(netTorque / scale);
  const tt = Math.max(0, t);
  const dur = o.dur ?? 1.0;
  if (tt >= dur) return target;
  const u = tt / dur;
  const env = Math.exp(-3.8 * u) * Math.cos(5.2 * u);
  return target * (1 - env);
}

/**
 * Top-down door hinged at the left (hingeX, hingeY), opening upward (negative openAngle).
 * Includes wall jambs, hinge pin, wooden door slab, brass handles, swing arc, and optional
 * force arrow + live theta angle arc.
 */
export function drawTopDownDoor(ctx, c, o = {}) {
  const hx = o.hingeX ?? 160;
  const hy = o.hingeY ?? 300;
  const len = o.width ?? 260;
  const th = o.thick ?? 20;
  const ang = o.openAngle ?? 0;
  const wood = woodOf(c);
  const wall = wallOf(c);
  const steel = steelOf(c);
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const pushAt = (frac) => ({ x: hx + ca * len * frac, y: hy + sa * len * frac });

  ctx.save();
  if (o.showSwingArc !== false) {
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = alpha(c.labelMuted, 0.45);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(hx, hy, len, -Math.PI * 0.42, 0);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (o.showWall !== false) {
    cushionRect(ctx, hx - 76, hy - th * 0.7, 72, th * 1.4, 5, wall);
    cushionRect(ctx, hx + len + 8, hy - th * 0.7, 72, th * 1.4, 5, wall);
  }
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(ang);
  cushionRect(ctx, 0, -th / 2, len, th, 6, wood, { lip: 3, shade: 0.2 });
  ctx.strokeStyle = alpha(darken(wood, 0.35), 0.55);
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(18, 0); ctx.lineTo(len - 18, 0); ctx.stroke();
  const hPos = len * 0.88;
  for (const sy of [-1, 1]) {
    rr(ctx, hPos - 14, sy * (th / 2 + 1) - (sy > 0 ? 0 : 7), 28, 7, 3.5);
    ctx.fillStyle = c.gold; ctx.fill();
    ctx.strokeStyle = darken(c.gold, 0.45); ctx.lineWidth = 2; ctx.stroke();
  }
  ctx.restore();

  ctx.beginPath(); ctx.arc(hx, hy, th * 0.58, 0, TAU);
  ctx.fillStyle = steel; ctx.fill();
  ctx.strokeStyle = darken(steel, 0.48); ctx.lineWidth = 2.8; ctx.stroke();
  ctx.beginPath(); ctx.arc(hx, hy, th * 0.22, 0, TAU);
  ctx.fillStyle = darken(steel, 0.45); ctx.fill();

  if (Array.isArray(o.markers)) {
    for (const frac of o.markers) {
      const mp = pushAt(frac);
      const isAct = o.activeFrac != null && Math.abs(o.activeFrac - frac) < 0.03;
      ctx.beginPath(); ctx.arc(mp.x, mp.y, isAct ? 8 : 6, 0, TAU);
      ctx.fillStyle = isAct ? c.annot : c.s1; ctx.fill();
      ctx.strokeStyle = darken(isAct ? c.annot : c.s1, 0.45); ctx.lineWidth = 2.2; ctx.stroke();
    }
  }
  ctx.restore();

  let forceArrow = null;
  let angleArc = null;
  if (o.force) {
    const frac = clamp01(o.force.frac ?? 0.88);
    const pt = pushAt(frac);
    const thDeg = o.force.angleDeg ?? 90;
    const fRad = ang - thDeg * D2R;
    const fLen = o.force.length ?? clamp((o.force.forceN ?? 20) * (o.force.scale ?? 4.2), 36, 130);
    forceArrow = drawForceArrow(ctx, c, {
      x: pt.x, y: pt.y, angle: fRad, length: fLen, kind: o.force.kind ?? 'force',
      label: o.force.label, labelAt: 'tip', labelSize: o.force.labelSize ?? 18,
    });
    if (o.force.showAngle && thDeg > 1 && thDeg < 179) {
      angleArc = drawAngleArc(ctx, c, {
        cx: pt.x, cy: pt.y, r: 32, startAngle: ang, endAngle: fRad,
        label: o.force.angleLabel ?? `${Math.round(thDeg)}\u00b0`, labelSize: 18,
      });
    }
  }
  return {
    hinge: { x: hx, y: hy },
    handle: pushAt(0.88),
    tip: pushAt(1),
    pushAt,
    forceArrow,
    angleArc,
    box: { x0: hx - 76, y0: hy - len * 0.6, w: len + 160, h: len * 0.6 + th * 2 },
  };
}

/** Hexagonal nut & bolt at (cx, cy) with chunky steel spanner rotated by `angle` (rad). */
export function drawNutAndSpanner(ctx, c, o = {}) {
  const L = lookOf();
  const cx = o.cx ?? 210;
  const cy = o.cy ?? 260;
  const len = o.len ?? 180;
  const nutR = o.nutR ?? 20;
  const ang = o.angle ?? -0.18;
  const steel = steelOf(c);
  const rim = darken(steel, 0.45);
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const gripAt = (frac) => ({ x: cx + ca * len * frac, y: cy + sa * len * frac });

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(ang);
  cushionRect(ctx, nutR * 0.65, -nutR * 0.52, len - nutR * 0.65, nutR * 1.04, nutR * 0.48, steel, { lip: 2.5 });
  rr(ctx, nutR * 1.4, -nutR * 0.22, Math.max(8, len - nutR * 2.2), nutR * 0.44, nutR * 0.22);
  ctx.fillStyle = darken(steel, 0.16);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, nutR * 1.52, 0.45, TAU - 0.45);
  ctx.lineTo(nutR * 0.4, -nutR * 0.72);
  ctx.lineTo(-nutR * 0.75, -nutR * 0.72);
  ctx.lineTo(-nutR * 0.75, nutR * 0.72);
  ctx.lineTo(nutR * 0.4, nutR * 0.72);
  ctx.closePath();
  ctx.fillStyle = steel;
  ctx.fill();
  ctx.strokeStyle = rim;
  ctx.lineWidth = 2.2 * L.rim;
  ctx.lineJoin = 'round';
  ctx.stroke();

  const nutCol = c.gold;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * TAU) / 6;
    const vx = Math.cos(a) * nutR;
    const vy = Math.sin(a) * nutR;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
  ctx.fillStyle = nutCol;
  ctx.fill();
  ctx.strokeStyle = darken(nutCol, 0.45);
  ctx.lineWidth = 2.2 * L.rim;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, nutR * 0.48, 0, TAU);
  ctx.fillStyle = darken(steel, 0.25);
  ctx.fill();
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.8 * L.rim;
  ctx.stroke();
  ctx.restore();

  return { nut: { x: cx, y: cy, r: nutR }, gripAt, handleEnd: gripAt(0.9) };
}

/** Crowbar beam on triangular fulcrum lifting a boulder on its short arm. */
export function drawCrowbarLever(ctx, c, o = {}) {
  const L = lookOf();
  const px = o.pivotX ?? 430;
  const gy = o.groundY ?? 390;
  const shortArm = o.shortArm ?? 72;
  const longArm = o.longArm ?? 185;
  const ang = o.tiltAngle ?? -0.14;
  const fulH = o.fulcrumH ?? 48;
  const pivY = gy - fulH;
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const effortPt = { x: px - ca * longArm, y: pivY - sa * longArm };
  const rockTip = { x: px + ca * shortArm, y: pivY + sa * shortArm };
  const rockLift = Math.max(0, (gy - 22) - rockTip.y);

  ctx.save();
  drawShadow(ctx, c, px, gy + 2, 150, 6);
  const rx = px + shortArm + 22;
  const ry = gy - 32 - rockLift * 0.65;
  const rockCol = darken(mix(c.waste, c.s8, 0.25), isDay(c) ? 0.16 : 0.26);
  ctx.beginPath();
  ctx.moveTo(rx - 44, ry + 30);
  ctx.quadraticCurveTo(rx - 48, ry - 18, rx - 10, ry - 34);
  ctx.quadraticCurveTo(rx + 36, ry - 36, rx + 46, ry + 4);
  ctx.quadraticCurveTo(rx + 48, ry + 32, rx + 18, ry + 34);
  ctx.closePath();
  ctx.fillStyle = rockCol;
  ctx.fill();
  ctx.strokeStyle = darken(rockCol, 0.45);
  ctx.lineWidth = 2.4 * L.rim;
  ctx.stroke();

  ctx.save();
  ctx.translate(px, pivY);
  ctx.rotate(ang);
  cushionRect(ctx, -longArm, -10, longArm + shortArm, 16, 6, woodOf(c), { lip: 2 });
  ctx.restore();

  const fCol = c.s8;
  ctx.beginPath();
  ctx.moveTo(px, pivY);
  ctx.lineTo(px + 28, gy);
  ctx.lineTo(px - 28, gy);
  ctx.closePath();
  ctx.fillStyle = fCol;
  ctx.fill();
  ctx.strokeStyle = darken(fCol, 0.45);
  ctx.lineWidth = 2.4 * L.rim;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px, pivY + 2, 5, 0, TAU);
  ctx.fillStyle = steelOf(c);
  ctx.fill();
  ctx.restore();

  return { pivot: { x: px, y: pivY }, effortPoint: effortPt, rockPoint: rockTip, rockLift };
}

/**
 * Slotted balance / torque beam on a triangular A-frame fulcrum with marked equal-distance
 * slots (-slots..+slots), hanging weights, and optional angled pull rope + theta arc.
 * o: { cx = 340, pivotY = 290, groundY = 408, halfLen = 220, slots = 4, angle = 0 (rad, + CW),
 *      weights: [{ slot, forceN, label, tone }],
 *      pull: null | { slot, forceN, angleDeg, label, showAngle, angleLabel } }
 */
export function drawTorqueBeam(ctx, c, o = {}) {
  const L = lookOf();
  const cx = o.cx ?? 340;
  const py = o.pivotY ?? 290;
  const gy = o.groundY ?? 408;
  const halfLen = o.halfLen ?? 220;
  const slots = o.slots ?? 4;
  const ang = o.angle ?? 0;
  const wood = woodOf(c);
  const steel = steelOf(c);
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const slotStep = (halfLen - 22) / slots;
  const slotAt = (s) => ({ x: cx + ca * (s * slotStep), y: py + sa * (s * slotStep) });

  ctx.save();
  drawShadow(ctx, c, cx, gy + 3, 118, 7);
  const baseHalf = 46;
  const frameCol = darken(wood, 0.16);
  ctx.beginPath();
  ctx.moveTo(cx, py);
  ctx.lineTo(cx + baseHalf, gy);
  ctx.lineTo(cx - baseHalf, gy);
  ctx.closePath();
  ctx.fillStyle = frameCol;
  ctx.fill();
  ctx.strokeStyle = darken(frameCol, 0.45);
  ctx.lineWidth = 2.8 * L.rim;
  ctx.lineJoin = 'round';
  ctx.stroke();
  cushionRect(ctx, cx - baseHalf - 16, gy - 10, (baseHalf + 16) * 2, 14, 6, steel);

  ctx.save();
  ctx.translate(cx, py);
  ctx.rotate(ang);
  cushionRect(ctx, -halfLen, -11, halfLen * 2, 22, 8, wood, { lip: 3 });
  for (let s = -slots; s <= slots; s++) {
    const sx = s * slotStep;
    ctx.beginPath();
    ctx.arc(sx, 0, s === 0 ? 5.5 : 4, 0, TAU);
    ctx.fillStyle = s === 0 ? c.gold : darken(wood, 0.42);
    ctx.fill();
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(cx, py, 9.5, 0, TAU);
  ctx.fillStyle = steel;
  ctx.fill();
  ctx.strokeStyle = darken(steel, 0.45);
  ctx.lineWidth = 2.4 * L.rim;
  ctx.stroke();
  ctx.restore();

  let netTorque = 0;
  for (const wt of o.weights ?? []) {
    const pt = slotAt(wt.slot);
    const fN = wt.forceN ?? 10;
    netTorque += wt.slot * fN;
    const cordLen = wt.cordLen ?? 38;
    const wCol = wt.tone != null
      ? (typeof wt.tone === 'number' ? c['s' + wt.tone] : c[wt.tone])
      : c.s1;
    const lbl = wt.label ?? `${fN} N`;
    const bw = Math.max(52, lbl.length * 11 + 14, clamp(34 + fN * 1.1, 46, 72));
    const bh = clamp(28 + fN * 0.85, 32, 46);
    ctx.save();
    ctx.strokeStyle = darken(steel, 0.4);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y + 8);
    ctx.lineTo(pt.x, pt.y + cordLen);
    ctx.stroke();
    cushionRect(ctx, pt.x - bw / 2, pt.y + cordLen, bw, bh, 7, wCol, { lip: 3 });
    ctx.font = font(c, 800, 18, true);
    ctx.fillStyle = inkOn(c, wCol);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lbl, pt.x, pt.y + cordLen + bh / 2 + 0.5);
    ctx.restore();
  }

  let pullInfo = null;
  if (o.pull) {
    const pSlot = o.pull.slot ?? 3;
    const pt = slotAt(pSlot);
    const thDeg = o.pull.angleDeg ?? 30;
    const fN = o.pull.forceN ?? 20;
    const dirSign = pSlot >= 0 ? 1 : -1;
    const armAng = ang + (dirSign > 0 ? 0 : Math.PI);
    const pullAng = armAng + dirSign * thDeg * D2R;
    netTorque += pSlot * fN * Math.sin(thDeg * D2R);
    const len = o.pull.length ?? clamp(fN * 4.0, 44, 118);
    const arrow = drawForceArrow(ctx, c, {
      x: pt.x, y: pt.y, angle: pullAng, length: len, kind: 'force',
      label: o.pull.label ?? `${fN} N`, labelAt: 'tip', labelSize: o.pull.labelSize ?? 18,
    });
    let arc = null;
    if (o.pull.showAngle !== false) {
      arc = drawAngleArc(ctx, c, {
        cx: pt.x, cy: pt.y, r: 32, startAngle: armAng, endAngle: pullAng,
        label: o.pull.angleLabel ?? `${Math.round(thDeg)}\u00b0`, labelSize: 18,
      });
    }
    pullInfo = { pt, arrow, arc };
  }

  return { pivot: { x: cx, y: py }, slotAt, angle: ang, netTorque, pull: pullInfo };
}
