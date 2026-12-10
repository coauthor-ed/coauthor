/**
 * SimRemoteSensingCanvas - Flagship 2D Canvas renderer for:
 * 1. Satellite RGB <-> Standard FCC Live Split-Wipe Mixer + Spectral Curves & NDVI
 * 2. Detailed IRS/Landsat Polar Satellite Whiskbroom vs Pushbroom Orbital Scanner
 * 3. Smoothly Animated Isometric GIS Thematic Layer Stack & Composite Map
 *
 * Strictly closed SimLook / SimAtom theme tokens; zero hex/rgb; ASCII-only.
 */
import { alpha, lighten, darken, mix, luma, font, inkOn, rr, pill, drawCard, vectorArrow, clamp01 } from './SimLook.js';
import { drawBall } from './SimAtom.js';

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const isLightTheme = (c) => luma(c.bgDeep) > 0.5;
const darkTone = (c) => (isLightTheme(c) ? c.label : c.bgDeep);
const lightTone = (c) => (isLightTheme(c) ? c.bgDeep : c.label);

function drawTag(ctx, c, x, y, text, tone, variant = 'outline', px = 14, align = 'center') {
  const box = pill(ctx, c, text, x, y, {
    variant,
    tone: tone ?? c.accent,
    size: Math.max(14, px),
    display: true,
    align,
  });
  return { w: box.w, h: box.h };
}

/** Resolve closed SimLook theme colors for each landscape feature across RGB / FCC / NDVI. */
function landscapePalette(c, mode, fccBlend) {
  const f = clamp01(fccBlend);
  if (mode === 'ndvi') {
    return {
      forest: c.good,
      forestDeep: darken(c.good, 0.34),
      forestLit: lighten(c.good, 0.22),
      crop: c.s3,
      cropShade: darken(c.s3, 0.20),
      cropRipe: mix(c.s3, c.s2, 0.38),
      water: darken(c.accent, 0.56),
      waterRim: darken(c.accent, 0.34),
      waterSheen: alpha(c.accent, 0.42),
      sandbar: darken(c.s2, 0.22),
      soil: darken(c.s2, 0.28),
      soilLight: c.s2,
      soilGully: darken(c.s2, 0.48),
      urban: darken(c.labelMuted, 0.26),
      urbanRoof: darken(c.labelMuted, 0.14),
      urbanRoad: darken(c.bgDeep, 0.22),
      plain: mix(c.bgSurface, c.s2, 0.24),
    };
  }
  const rgb = {
    forest: darken(c.s3, 0.10),
    forestDeep: darken(c.s3, 0.40),
    forestLit: lighten(c.s3, 0.16),
    crop: lighten(c.s3, 0.08),
    cropShade: mix(c.s3, c.s2, 0.30),
    cropRipe: mix(c.s2, c.s3, 0.42),
    water: darken(c.accent, 0.12),
    waterRim: lighten(c.accent, 0.16),
    waterSheen: lighten(c.accent, 0.52),
    sandbar: lighten(c.s2, 0.26),
    soil: c.s2,
    soilLight: lighten(c.s2, 0.22),
    soilGully: darken(c.s2, 0.36),
    urban: mix(c.bgSurface, c.labelMuted, 0.52),
    urbanRoof: lighten(c.labelMuted, 0.18),
    urbanRoad: darken(c.labelMuted, 0.32),
    plain: mix(c.s2, c.s3, 0.42),
  };
  const fcc = {
    forest: c.s6,
    forestDeep: darken(c.s6, 0.38),
    forestLit: lighten(c.s6, 0.18),
    crop: mix(c.s6, c.s4, 0.36),
    cropShade: mix(c.s6, c.s4, 0.58),
    cropRipe: mix(c.s4, c.s2, 0.35),
    water: darken(darkTone(c), 0.35),
    waterRim: mix(darkTone(c), c.accent, 0.20),
    waterSheen: alpha(c.s7, 0.28),
    sandbar: lighten(c.s7, 0.32),
    soil: mix(c.s2, c.bgSurface, 0.22),
    soilLight: mix(c.s2, lightTone(c), 0.34),
    soilGully: darken(c.s2, 0.34),
    urban: mix(c.s7, c.labelMuted, 0.52),
    urbanRoof: lighten(c.s7, 0.22),
    urbanRoad: darken(c.s7, 0.42),
    plain: mix(c.s6, c.s2, 0.56),
  };
  const keys = Object.keys(rgb);
  const out = {};
  for (const k of keys) out[k] = mix(rgb[k], fcc[k], f);
  return out;
}

/** Deterministic organic canopy cluster coordinates for the upper-left forest massif. */
const FOREST_CLUSTERS = [
  [0.06, 0.08, 22], [0.18, 0.06, 25], [0.32, 0.07, 23], [0.44, 0.08, 20],
  [0.05, 0.20, 24], [0.16, 0.19, 26], [0.28, 0.18, 24], [0.40, 0.19, 22], [0.49, 0.15, 17],
  [0.09, 0.31, 25], [0.21, 0.30, 27], [0.34, 0.29, 24], [0.44, 0.31, 19],
  [0.06, 0.42, 23], [0.17, 0.42, 24], [0.29, 0.41, 22], [0.39, 0.42, 18],
  [0.08, 0.52, 20], [0.20, 0.51, 21], [0.31, 0.50, 17],
  [0.13, 0.13, 16], [0.24, 0.24, 18], [0.36, 0.23, 16], [0.12, 0.36, 17],
  [0.25, 0.36, 18], [0.35, 0.36, 15], [0.14, 0.47, 15], [0.24, 0.47, 15],
];

/**
 * Paint the complete richly textured Earth-observation landscape inside satRect
 * using a given spectral palette (RGB, Standard FCC, or NDVI).
 */
function paintEarthScene(ctx, c, satRect, pal, t) {
  const sx = (u) => satRect.x + u * satRect.w;
  const sy = (v) => satRect.y + v * satRect.h;
  const w = satRect.w;
  const h = satRect.h;

  // 1. Alluvial floodplain base with subtle NW directional illumination
  const bgG = ctx.createLinearGradient(satRect.x, satRect.y, satRect.x + w, satRect.y + h);
  bgG.addColorStop(0, lighten(pal.plain, 0.08));
  bgG.addColorStop(0.55, pal.plain);
  bgG.addColorStop(1, darken(pal.plain, 0.10));
  ctx.fillStyle = bgG;
  ctx.fillRect(satRect.x, satRect.y, w, h);

  // Subtle valley topographic wash lines
  ctx.save();
  ctx.strokeStyle = alpha(darken(pal.plain, 0.22), 0.22);
  ctx.lineWidth = 1;
  for (let k = 0; k < 4; k++) {
    ctx.beginPath();
    ctx.moveTo(sx(0.38 + k * 0.04), sy(0.0));
    ctx.bezierCurveTo(sx(0.45 + k * 0.05), sy(0.35), sx(0.32 + k * 0.05), sy(0.68), sx(0.36 + k * 0.04), sy(1.0));
    ctx.stroke();
  }
  ctx.restore();

  // 2. Contoured Arid Rocky Upland Ridge (upper-right) with stepped terraces & erosion gullies
  // Outer dry apron
  ctx.beginPath();
  ctx.moveTo(sx(0.57), sy(-0.02));
  ctx.lineTo(sx(1.02), sy(-0.02));
  ctx.lineTo(sx(1.02), sy(0.49));
  ctx.bezierCurveTo(sx(0.86), sy(0.47), sx(0.75), sy(0.39), sx(0.68), sy(0.28));
  ctx.bezierCurveTo(sx(0.62), sy(0.18), sx(0.58), sy(0.08), sx(0.57), sy(-0.02));
  ctx.closePath();
  ctx.fillStyle = pal.soil;
  ctx.fill();

  // Mid rocky elevation terrace
  ctx.beginPath();
  ctx.moveTo(sx(0.65), sy(-0.02));
  ctx.lineTo(sx(1.02), sy(-0.02));
  ctx.lineTo(sx(1.02), sy(0.39));
  ctx.bezierCurveTo(sx(0.88), sy(0.36), sx(0.79), sy(0.28), sx(0.73), sy(0.19));
  ctx.bezierCurveTo(sx(0.69), sy(0.11), sx(0.67), sy(0.04), sx(0.65), sy(-0.02));
  ctx.closePath();
  ctx.fillStyle = lighten(pal.soil, 0.10);
  ctx.fill();
  ctx.strokeStyle = alpha(pal.soilGully, 0.45);
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Upper sunlit ridge spine & shaded flank
  ctx.beginPath();
  ctx.moveTo(sx(0.74), sy(0.02));
  ctx.quadraticCurveTo(sx(0.86), sy(0.12), sx(0.98), sy(0.25));
  ctx.lineTo(sx(1.02), sy(0.02));
  ctx.closePath();
  ctx.fillStyle = alpha(pal.soilLight, 0.72);
  ctx.fill();

  // Crisp rocky ridge crest highlight
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(sx(0.71), sy(0.05));
  ctx.quadraticCurveTo(sx(0.84), sy(0.15), sx(0.96), sy(0.28));
  ctx.strokeStyle = alpha(pal.soilLight, 0.85);
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Branching erosion gullies carved down the arid upland slope
  const gullies = [
    [[0.75, 0.08], [0.71, 0.16], [0.65, 0.21]],
    [[0.81, 0.14], [0.76, 0.24], [0.70, 0.32]],
    [[0.88, 0.20], [0.83, 0.30], [0.78, 0.40]],
    [[0.94, 0.26], [0.90, 0.36], [0.87, 0.45]],
    [[0.77, 0.22], [0.74, 0.28]],
  ];
  ctx.strokeStyle = alpha(pal.soilGully, 0.62);
  ctx.lineWidth = 1.4;
  for (const g of gullies) {
    ctx.beginPath();
    g.forEach(([gu, gv], idx) => {
      if (idx === 0) ctx.moveTo(sx(gu), sy(gv));
      else ctx.lineTo(sx(gu), sy(gv));
    });
    ctx.stroke();
  }
  ctx.restore();

  // 3. Patchwork Agricultural Cropland Plots (lower-left alluvial plain) with furrow lines
  const plots = [
    { u: 0.03, v: 0.62, pw: 0.17, ph: 0.13, col: pal.crop, angle: 0 },
    { u: 0.21, v: 0.60, pw: 0.16, ph: 0.14, col: pal.cropRipe, angle: 1 },
    { u: 0.38, v: 0.63, pw: 0.11, ph: 0.12, col: pal.cropShade, angle: 0 },
    { u: 0.04, v: 0.77, pw: 0.18, ph: 0.14, col: pal.cropShade, angle: 1 },
    { u: 0.23, v: 0.76, pw: 0.16, ph: 0.16, col: pal.crop, angle: 0 },
    { u: 0.06, v: 0.92, pw: 0.22, ph: 0.08, col: pal.cropRipe, angle: 0 },
  ];
  for (const p of plots) {
    const px = sx(p.u);
    const py = sy(p.v);
    const pw = p.pw * w;
    const ph = p.ph * h;
    ctx.save();
    rr(ctx, px, py, pw, ph, 4);
    ctx.clip();
    ctx.fillStyle = p.col;
    ctx.fillRect(px, py, pw, ph);
    // Fine agricultural plow furrow lines
    ctx.strokeStyle = alpha(darken(p.col, 0.28), 0.42);
    ctx.lineWidth = 1;
    if (p.angle === 0) {
      for (let fy = py + 4; fy < py + ph; fy += 4.5) {
        ctx.beginPath(); ctx.moveTo(px, fy); ctx.lineTo(px + pw, fy); ctx.stroke();
      }
    } else {
      for (let fx = px + 4; fx < px + pw; fx += 5) {
        ctx.beginPath(); ctx.moveTo(fx, py); ctx.lineTo(fx, py + ph); ctx.stroke();
      }
    }
    ctx.restore();
    // Earthen field bund border
    rr(ctx, px, py, pw, ph, 4);
    ctx.strokeStyle = alpha(darken(pal.soil, 0.25), 0.55);
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }

  // 4. Organic Dense Forest Massif (left & upper-left) with layered multi-shade canopy clusters
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(sx(-0.02), sy(-0.02));
  ctx.lineTo(sx(0.52), sy(-0.02));
  ctx.bezierCurveTo(sx(0.51), sy(0.16), sx(0.48), sy(0.32), sx(0.42), sy(0.45));
  ctx.bezierCurveTo(sx(0.36), sy(0.54), sx(0.24), sy(0.56), sx(0.14), sy(0.57));
  ctx.quadraticCurveTo(sx(0.05), sy(0.58), sx(-0.02), sy(0.61));
  ctx.closePath();
  ctx.fillStyle = pal.forestDeep;
  ctx.fill();

  // Pass A: Deep SE canopy shadows
  for (const [cu, cv, cr] of FOREST_CLUSTERS) {
    ctx.beginPath();
    ctx.arc(sx(cu) + 3.2, sy(cv) + 3.5, cr * 0.92, 0, TAU);
    ctx.fillStyle = alpha(pal.forestDeep, 0.65);
    ctx.fill();
  }
  // Pass B: Mid-tone lush canopy crowns
  for (const [cu, cv, cr] of FOREST_CLUSTERS) {
    ctx.beginPath();
    ctx.arc(sx(cu), sy(cv), cr * 0.88, 0, TAU);
    ctx.fillStyle = alpha(pal.forest, 0.82);
    ctx.fill();
  }
  // Pass C: Sunlit NW foliage crowns (giving crisp 3D relief to the forest massif)
  for (const [cu, cv, cr] of FOREST_CLUSTERS) {
    ctx.beginPath();
    ctx.arc(sx(cu) - cr * 0.24, sy(cv) - cr * 0.24, cr * 0.52, 0, TAU);
    ctx.fillStyle = alpha(pal.forestLit, 0.52);
    ctx.fill();
  }
  ctx.restore();

  // 5. Winding River + Tributary Creek + Alluvial Sandbars + Animated Water Specular Sheen
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Inner meander alluvial sandbars
  ctx.fillStyle = alpha(pal.sandbar, 0.78);
  ctx.beginPath();
  ctx.ellipse(sx(0.59), sy(0.37), 12, 5.5, 0.55, 0, TAU);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(sx(0.47), sy(0.70), 11, 5, -0.45, 0, TAU);
  ctx.fill();

  // Tributary creek winding out of the forest foothills into the main river
  const tribPath = () => {
    ctx.beginPath();
    ctx.moveTo(sx(0.24), sy(0.45));
    ctx.bezierCurveTo(sx(0.33), sy(0.46), sx(0.41), sy(0.53), sx(0.54), sy(0.53));
  };
  tribPath();
  ctx.strokeStyle = alpha(pal.waterRim, 0.55);
  ctx.lineWidth = 9;
  ctx.stroke();
  tribPath();
  ctx.strokeStyle = pal.water;
  ctx.lineWidth = 5.5;
  ctx.stroke();

  // Main meandering river channel
  const riverPath = () => {
    ctx.beginPath();
    ctx.moveTo(sx(0.54), sy(-0.04));
    ctx.bezierCurveTo(sx(0.48), sy(0.20), sx(0.66), sy(0.34), sx(0.54), sy(0.54));
    ctx.bezierCurveTo(sx(0.42), sy(0.73), sx(0.54), sy(0.86), sx(0.46), sy(1.04));
  };
  riverPath();
  ctx.strokeStyle = alpha(pal.waterRim, 0.62);
  ctx.lineWidth = 26;
  ctx.stroke();
  riverPath();
  ctx.strokeStyle = pal.water;
  ctx.lineWidth = 18;
  ctx.stroke();

  // Subtle animated specular water sheen gliding downstream
  riverPath();
  ctx.setLineDash([12, 22]);
  ctx.lineDashOffset = -(t * 22);
  ctx.strokeStyle = alpha(pal.waterSheen, 0.58);
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // 6. Realistic Urban Settlement (lower-right river bend) with arterial road network & clustered blocks
  ctx.save();
  // Urban built-up apron
  ctx.beginPath();
  ctx.moveTo(sx(0.59), sy(0.54));
  ctx.quadraticCurveTo(sx(0.78), sy(0.49), sx(0.98), sy(0.55));
  ctx.lineTo(sx(0.98), sy(0.95));
  ctx.quadraticCurveTo(sx(0.76), sy(0.97), sx(0.58), sy(0.91));
  ctx.quadraticCurveTo(sx(0.55), sy(0.72), sx(0.59), sy(0.54));
  ctx.closePath();
  ctx.fillStyle = alpha(pal.urban, 0.88);
  ctx.fill();

  // Arterial highway (crossing river via bridge into town) + North-South avenue
  const crossX = sx(0.77);
  const crossY = sy(0.73);
  ctx.strokeStyle = pal.urbanRoad;
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sx(0.36), sy(0.74));
  ctx.quadraticCurveTo(sx(0.56), sy(0.72), crossX, crossY);
  ctx.lineTo(sx(1.0), sy(0.68));
  ctx.stroke();

  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.moveTo(sx(0.74), sy(0.51));
  ctx.lineTo(crossX, crossY);
  ctx.lineTo(sx(0.80), sy(0.98));
  ctx.stroke();

  // Secondary collector lanes
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(sx(0.64), sy(0.56)); ctx.lineTo(sx(0.66), sy(0.90));
  ctx.moveTo(sx(0.88), sy(0.54)); ctx.lineTo(sx(0.90), sy(0.92));
  ctx.moveTo(sx(0.59), sy(0.63)); ctx.lineTo(sx(0.96), sy(0.61));
  ctx.moveTo(sx(0.60), sy(0.83)); ctx.lineTo(sx(0.96), sy(0.82));
  ctx.stroke();

  // Clustered city blocks & rooftops with crisp SE shadows
  const blocks = [
    [0.60, 0.56, 0.05, 0.05], [0.67, 0.55, 0.06, 0.06], [0.78, 0.54, 0.08, 0.06], [0.89, 0.55, 0.06, 0.05],
    [0.60, 0.64, 0.05, 0.06], [0.68, 0.64, 0.05, 0.06], [0.79, 0.63, 0.07, 0.06], [0.90, 0.63, 0.05, 0.04],
    [0.60, 0.75, 0.05, 0.06], [0.68, 0.75, 0.06, 0.06], [0.80, 0.74, 0.07, 0.06], [0.90, 0.73, 0.06, 0.07],
    [0.62, 0.85, 0.07, 0.05], [0.71, 0.85, 0.06, 0.06], [0.81, 0.84, 0.07, 0.06], [0.91, 0.84, 0.05, 0.05],
  ];
  for (let i = 0; i < blocks.length; i++) {
    const [bu, bv, bw, bh] = blocks[i];
    const bx = sx(bu);
    const by = sy(bv);
    const rbw = bw * w;
    const rbh = bh * h;
    ctx.fillStyle = alpha(darkTone(c), 0.25);
    ctx.fillRect(bx + 2, by + 2, rbw, rbh);
    ctx.fillStyle = i % 3 === 0 ? pal.urbanRoof : lighten(pal.urban, 0.08);
    ctx.fillRect(bx, by, rbw, rbh);
    ctx.strokeStyle = alpha(pal.urbanRoad, 0.55);
    ctx.lineWidth = 0.85;
    ctx.strokeRect(bx, by, rbw, rbh);
  }

  // Crossroads roundabout & river bridge abutment
  ctx.beginPath(); ctx.arc(crossX, crossY, 4.5, 0, TAU);
  ctx.fillStyle = pal.urbanRoof;
  ctx.fill();
  ctx.strokeStyle = pal.urbanRoad;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Bridge parapet over river
  ctx.strokeStyle = pal.urbanRoof;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(sx(0.45), sy(0.71)); ctx.lineTo(sx(0.55), sy(0.70));
  ctx.moveTo(sx(0.45), sy(0.76)); ctx.lineTo(sx(0.55), sy(0.75));
  ctx.stroke();
  ctx.restore();
}

/** Draw an Earth-observation target reticle (pulsing corner brackets + center crosshair). */
function drawTargetReticle(ctx, c, x, y, r, pulse) {
  const rad = r + pulse * 2.5;
  const br = 6;
  ctx.save();
  ctx.strokeStyle = c.warning;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  // 4 corner brackets
  for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const cx = x + dx * rad;
    const cy = y + dy * rad;
    ctx.beginPath();
    ctx.moveTo(cx - dx * br, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy - dy * br);
    ctx.stroke();
  }
  // Subtle center crosshair dot
  ctx.beginPath(); ctx.arc(x, y, 3, 0, TAU);
  ctx.fillStyle = c.warning;
  ctx.fill();
  ctx.restore();
}

/** Beat 0: Satellite Band Mixer (Live Split-Wipe RGB | FCC <-> True Color <-> FCC <-> NDVI) + Spectral Curves. */
function drawBandCompositeWorld(ctx, c, spec, rect, t, o = {}) {
  const { x, y, w, h } = rect;
  const gap = 12;
  const satW = Math.round(w * 0.53);
  const chartW = w - satW - gap;
  const satRect = { x, y, w: satW, h };
  const chartRect = { x: x + satW + gap, y, w: chartW, h };

  const fccBlend = o.fccBlend ?? (spec.isFcc ? 1 : 0);
  const wipeFrac = clamp01(o.wipeFrac ?? spec.wipeFrac ?? 0.44);
  const wipeX = satRect.x + satRect.w * wipeFrac;

  // --- LEFT PANEL: SATELLITE IMAGERY VIEWPORT ---
  ctx.save();
  rr(ctx, satRect.x, satRect.y, satRect.w, satRect.h, 16);
  ctx.clip();

  if (spec.isSplit) {
    // Left half of curtain: True Color RGB
    ctx.save();
    ctx.beginPath();
    ctx.rect(satRect.x, satRect.y, Math.max(0, wipeX - satRect.x), satRect.h);
    ctx.clip();
    paintEarthScene(ctx, c, satRect, landscapePalette(c, 'rgb', 0), t);
    ctx.restore();

    // Right half of curtain: Standard FCC (NIR-R-G)
    ctx.save();
    ctx.beginPath();
    ctx.rect(wipeX, satRect.y, Math.max(0, satRect.x + satRect.w - wipeX), satRect.h);
    ctx.clip();
    paintEarthScene(ctx, c, satRect, landscapePalette(c, 'fcc', 1), t);
    ctx.restore();
  } else {
    paintEarthScene(ctx, c, satRect, landscapePalette(c, spec.mode, fccBlend), t);
  }

  // Clickable feature hotspots + active target reticle
  const sx = (u) => satRect.x + u * satRect.w;
  const sy = (v) => satRect.y + v * satRect.h;
  const hotspots = [
    { id: 'vegetation', label: 'Forest', x: sx(0.22), y: sy(0.28), r: 34 },
    { id: 'water', label: 'River', x: sx(0.54), y: sy(0.51), r: 28 },
    { id: 'soil', label: 'Dry Soil', x: sx(0.82), y: sy(0.20), r: 30 },
    { id: 'urban', label: 'Urban', x: sx(0.77), y: sy(0.75), r: 32 },
  ];
  const pulse = 0.5 + 0.5 * Math.sin(t * 4.5);
  const dk = darkTone(c);
  const lt = lightTone(c);
  for (const hs of hotspots) {
    const active = hs.id === spec.selectedClass;
    if (active) {
      drawTargetReticle(ctx, c, hs.x, hs.y, 15, pulse);
    }
    drawTag(
      ctx,
      c,
      hs.x,
      hs.y + (active ? 30 : 0),
      hs.label,
      active ? c.warning : c.stroke,
      active ? 'tint' : 'outline',
      14,
    );
  }

  // Gleaming draggable vertical Split-Wipe Curtain (RGB | FCC)
  let wipeHandle = null;
  if (spec.isSplit) {
    const handleY = satRect.y + satRect.h * 0.50;
    ctx.save();
    // Soft glowing vertical rail
    ctx.strokeStyle = alpha(lt, 0.35);
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(wipeX, satRect.y); ctx.lineTo(wipeX, satRect.y + satRect.h); ctx.stroke();

    ctx.strokeStyle = lt;
    ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(wipeX, satRect.y); ctx.lineTo(wipeX, satRect.y + satRect.h); ctx.stroke();

    // Flanking RGB | FCC top badges right beside the divider
    const leftBadgeX = Math.max(satRect.x + 42, wipeX - 42);
    const rightBadgeX = Math.min(satRect.x + satRect.w - 42, wipeX + 42);
    if (wipeX - satRect.x > 68) {
      drawTag(ctx, c, leftBadgeX, satRect.y + 22, 'RGB', c.s3, 'tint', 14);
    }
    if (satRect.x + satRect.w - wipeX > 68) {
      drawTag(ctx, c, rightBadgeX, satRect.y + 22, 'FCC', c.s6, 'tint', 14);
    }

    // Gleaming tactile circular wipe drag handle (< | >)
    ctx.beginPath(); ctx.arc(wipeX, handleY, 17 + pulse * 2.5, 0, TAU);
    ctx.strokeStyle = alpha(c.warning, 0.80);
    ctx.lineWidth = 2.2;
    ctx.stroke();

    rr(ctx, wipeX - 18, handleY - 13, 36, 26, 13);
    ctx.fillStyle = c.warning;
    ctx.fill();
    ctx.strokeStyle = dk;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Crisp left/right chevrons + center bar
    const hInk = inkOn(c, c.warning);
    ctx.strokeStyle = hInk;
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    // Left chevron
    ctx.moveTo(wipeX - 6, handleY - 4); ctx.lineTo(wipeX - 11, handleY); ctx.lineTo(wipeX - 6, handleY + 4);
    // Center grip line
    ctx.moveTo(wipeX, handleY - 6); ctx.lineTo(wipeX, handleY + 6);
    // Right chevron
    ctx.moveTo(wipeX + 6, handleY - 4); ctx.lineTo(wipeX + 11, handleY); ctx.lineTo(wipeX + 6, handleY + 4);
    ctx.stroke();
    ctx.restore();

    wipeHandle = {
      x: wipeX,
      y: handleY,
      r: 26,
      satRect,
    };
  } else {
    // Top channel mapping overlay banner inside satellite viewport
    const ch = spec.channels;
    const chText = spec.isNdvi
      ? 'NDVI = (NIR \u2212 R)/(NIR + R)'
      : `R:${ch.displayR}  G:${ch.displayG}  B:${ch.displayB}`;
    drawTag(
      ctx,
      c,
      satRect.x + satRect.w / 2,
      satRect.y + 22,
      chText,
      spec.isFcc ? c.s6 : spec.isNdvi ? c.good : c.accent,
      'tint',
      14,
    );
  }

  ctx.restore();
  rr(ctx, satRect.x, satRect.y, satRect.w, satRect.h, 16);
  ctx.strokeStyle = spec.isFcc ? c.s6 : spec.isSplit ? c.warning : c.stroke;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // --- RIGHT PANEL: SPECTRAL REFLECTANCE CURVES & LIVE NDVI ---
  drawCard(ctx, c, chartRect.x, chartRect.y, chartRect.w, chartRect.h, 1, { r: 16 });
  ctx.save();
  rr(ctx, chartRect.x, chartRect.y, chartRect.w, chartRect.h, 16);
  ctx.clip();

  ctx.font = font(c, 800, 16, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.fillText('Spectral Reflectance', chartRect.x + 14, chartRect.y + 26);

  const plotX = chartRect.x + 50;
  const plotY = chartRect.y + 44;
  const plotW = chartRect.w - 64;
  const plotH = Math.round(chartRect.h * 0.44);

  // Highlight NIR band zone on right side of plot
  const nirZoneX = plotX + plotW * 0.76;
  ctx.fillStyle = alpha(c.s6, 0.14);
  ctx.fillRect(nirZoneX, plotY, plotX + plotW - nirZoneX + 10, plotH);
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.s6ink ?? c.s6;
  ctx.textAlign = 'center';
  ctx.fillText('NIR', (nirZoneX + plotX + plotW + 10) * 0.5, plotY + 17);

  // Horizontal reflectance gridlines
  ctx.font = font(c, 700, 14);
  ctx.textAlign = 'right';
  for (let pct = 0; pct <= 80; pct += 40) {
    const gy = plotY + plotH - (pct / 85) * plotH;
    ctx.strokeStyle = alpha(c.stroke, 0.28);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(plotX, gy); ctx.lineTo(plotX + plotW, gy); ctx.stroke();
    ctx.fillStyle = c.labelMuted;
    ctx.fillText(`${pct}%`, plotX - 6, gy + 5);
  }

  // Band X positions (Blue, Green, Red, NIR)
  const bandXs = [
    plotX + plotW * 0.08,
    plotX + plotW * 0.36,
    plotX + plotW * 0.64,
    plotX + plotW * 0.92,
  ];
  spec.bands.forEach((b, idx) => {
    const bx = bandXs[idx];
    ctx.strokeStyle = alpha(c.stroke, 0.22);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(bx, plotY); ctx.lineTo(bx, plotY + plotH); ctx.stroke();
    ctx.font = font(c, 700, 15, true);
    ctx.fillStyle = b.id === 'nir' ? (c.s6ink ?? c.s6) : c.label;
    ctx.textAlign = 'center';
    ctx.fillText(b.short, bx, plotY + plotH + 18);
  });

  const curveCol = {
    vegetation: (spec.isFcc || spec.isSplit) ? c.s6 : c.s3,
    water: c.accent,
    soil: c.s2,
    urban: c.s7,
  };

  // Draw inactive curves first, then active curve with translucent area fill on top
  const ordered = [
    ...spec.classes.filter((cl) => cl.id !== spec.selectedClass),
    ...spec.classes.filter((cl) => cl.id === spec.selectedClass),
  ];

  for (const cl of ordered) {
    const active = cl.id === spec.selectedClass;
    const col = curveCol[cl.id] || c.label;
    const vals = [cl.bands.blue, cl.bands.green, cl.bands.red, cl.bands.nir];
    const pts = vals.map((v, idx) => ({
      x: bandXs[idx],
      y: plotY + plotH - (v / 0.85) * plotH,
    }));

    if (active) {
      const areaG = ctx.createLinearGradient(0, plotY, 0, plotY + plotH);
      areaG.addColorStop(0, alpha(col, 0.28));
      areaG.addColorStop(1, alpha(col, 0.02));
      ctx.beginPath();
      ctx.moveTo(pts[0].x, plotY + plotH);
      pts.forEach((p) => ctx.lineTo(p.x, p.y));
      ctx.lineTo(pts[pts.length - 1].x, plotY + plotH);
      ctx.closePath();
      ctx.fillStyle = areaG;
      ctx.fill();
    }

    ctx.save();
    ctx.beginPath();
    pts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.strokeStyle = active ? col : alpha(col, 0.38);
    ctx.lineWidth = active ? 3.2 : 1.6;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    if (active) {
      pts.forEach((p) => drawBall(ctx, c, p.x, p.y, 4.8, col, { sheen: true }));
    }
  }

  // Bottom NDVI & Selected Feature Readout Card inside chartRect
  const cardY = plotY + plotH + 30;
  const cardH = chartRect.y + chartRect.h - cardY - 12;
  drawCard(ctx, c, chartRect.x + 12, cardY, chartRect.w - 24, cardH, 1, {
    accent: curveCol[spec.selectedClass] || c.stroke,
    r: 12,
  });

  const sel = spec.selected;
  ctx.font = font(c, 800, 16, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.fillText(sel.shortLabel || sel.label, chartRect.x + 22, cardY + 28);

  drawTag(
    ctx,
    c,
    chartRect.x + chartRect.w - 22,
    cardY + 24,
    spec.isFcc ? sel.fccColor : spec.isSplit ? `${sel.fccColor}` : sel.rgbColor,
    curveCol[sel.id],
    'tint',
    14,
    'right',
  );

  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'left';
  ctx.fillText(
    `Red ${Math.round(sel.bands.red * 100)}%  \u00b7  NIR ${Math.round(sel.bands.nir * 100)}%`,
    chartRect.x + 22,
    cardY + 54,
  );

  // Live NDVI value & calibrated meter bar (-1 .. +1)
  const ndviCol = sel.ndvi >= 0.5 ? c.good : sel.ndvi < 0 ? c.accent : c.warning;
  ctx.font = font(c, 800, 17, true);
  ctx.fillStyle = c.label;
  ctx.fillText(`NDVI = ${sel.ndvi >= 0 ? '+' : ''}${sel.ndvi.toFixed(2)}`, chartRect.x + 22, cardY + 80);

  const barX = chartRect.x + 22;
  const barY = cardY + 92;
  const barW = chartRect.w - 44;
  rr(ctx, barX, barY, barW, 10, 5);
  ctx.fillStyle = alpha(c.stroke, 0.35);
  ctx.fill();
  ctx.strokeStyle = c.labelMuted;
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(barX + barW * 0.5, barY - 2); ctx.lineTo(barX + barW * 0.5, barY + 12); ctx.stroke();

  const frac = clamp01((sel.ndvi + 1) * 0.5);
  const fillStart = Math.min(barX + barW * 0.5, barX + barW * frac);
  const fillW = Math.max(4, Math.abs(barX + barW * frac - (barX + barW * 0.5)));
  rr(ctx, fillStart, barY, fillW, 10, 5);
  ctx.fillStyle = ndviCol;
  ctx.fill();

  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'left';
  ctx.fillText('-1 Water', barX, barY + 26);
  ctx.textAlign = 'center';
  ctx.fillText('0', barX + barW * 0.5, barY + 26);
  ctx.textAlign = 'right';
  ctx.fillText('+1 Forest', barX + barW, barY + 26);

  ctx.restore();

  return { hotspots, wipeHandle };
}

/** Paint a detailed IRS / Landsat polar satellite with gold MLI foil bus, gridded solar wings & nadir optical barrel. */
function drawPolarSatellite(ctx, c, satX, satY, isPushbroom, sweepAngle) {
  ctx.save();
  ctx.translate(satX, satY);

  // Structural truss booms connecting solar wings
  ctx.strokeStyle = lighten(c.labelMuted, 0.2);
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-98, 0); ctx.lineTo(98, 0);
  ctx.stroke();

  // Segmented gridded blue solar array wings (3 hinged panels each side)
  for (const side of [-1, 1]) {
    for (let seg = 0; seg < 3; seg++) {
      const pw = 23;
      const ph = 24;
      const gap = 3;
      const px = side < 0
        ? -(28 + (seg + 1) * pw + seg * gap)
        : (28 + seg * (pw + gap));
      const py = -ph / 2;

      rr(ctx, px, py, pw, ph, 2.5);
      const pvG = ctx.createLinearGradient(px, py, px, py + ph);
      pvG.addColorStop(0, darken(c.accent, 0.14));
      pvG.addColorStop(0.45, darken(c.accent, 0.36));
      pvG.addColorStop(1, darken(c.accent, 0.52));
      ctx.fillStyle = pvG;
      ctx.fill();
      ctx.strokeStyle = lighten(c.accent, 0.35);
      ctx.lineWidth = 1.25;
      ctx.stroke();

      // Fine photovoltaic cell gridlines
      ctx.strokeStyle = alpha(lighten(c.accent, 0.55), 0.45);
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(px + pw * 0.5, py + 1); ctx.lineTo(px + pw * 0.5, py + ph - 1);
      ctx.moveTo(px + 1, py + ph * 0.33); ctx.lineTo(px + pw - 1, py + ph * 0.33);
      ctx.moveTo(px + 1, py + ph * 0.67); ctx.lineTo(px + pw - 1, py + ph * 0.67);
      ctx.stroke();

      // Specular sun glint along upper panel edge
      ctx.strokeStyle = alpha(lighten(c.accent, 0.72), 0.55);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px + 2, py + 2); ctx.lineTo(px + pw - 2, py + 2); ctx.stroke();
    }
  }

  // Side S-band telemetry dish antenna (top-left of bus)
  ctx.strokeStyle = lighten(c.labelMuted, 0.25);
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-18, -12); ctx.lineTo(-24, -20); ctx.stroke();
  ctx.beginPath(); ctx.arc(-25, -22, 6, 0.4, Math.PI + 0.4);
  ctx.fillStyle = lighten(c.labelMuted, 0.35);
  ctx.fill();
  ctx.stroke();

  // Central Gold MLI (Multi-Layer Insulation) Foil Octagonal Spacecraft Bus
  ctx.beginPath();
  ctx.moveTo(-19, -16);
  ctx.lineTo(19, -16);
  ctx.lineTo(24, -10);
  ctx.lineTo(24, 11);
  ctx.lineTo(19, 16);
  ctx.lineTo(-19, 16);
  ctx.lineTo(-24, 11);
  ctx.lineTo(-24, -10);
  ctx.closePath();
  const foilG = ctx.createLinearGradient(-24, -16, 24, 16);
  foilG.addColorStop(0, lighten(c.warning, 0.24));
  foilG.addColorStop(0.45, c.warning);
  foilG.addColorStop(1, darken(c.warning, 0.32));
  ctx.fillStyle = foilG;
  ctx.fill();
  ctx.strokeStyle = darken(c.warning, 0.45);
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Crinkled MLI foil diagonal facet sheen lines
  ctx.strokeStyle = alpha(lighten(c.warning, 0.55), 0.52);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-16, -12); ctx.lineTo(-4, 12);
  ctx.moveTo(2, -14); ctx.lineTo(15, 10);
  ctx.stroke();

  // Dark thermal louver vent on bus face
  rr(ctx, -10, -8, 20, 14, 3);
  ctx.fillStyle = alpha(darkTone(c), 0.78);
  ctx.fill();
  ctx.strokeStyle = alpha(c.labelMuted, 0.5);
  ctx.lineWidth = 0.9;
  for (let ly = -4; ly <= 4; ly += 4) {
    ctx.beginPath(); ctx.moveTo(-8, ly); ctx.lineTo(8, ly); ctx.stroke();
  }

  // Nadir Optical Sensor Barrel & glowing active aperture
  rr(ctx, -12, 15, 24, 11, 3);
  ctx.fillStyle = darken(c.labelMuted, 0.45);
  ctx.fill();
  ctx.strokeStyle = lighten(c.labelMuted, 0.2);
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Sensor optical element: oscillating mirror line (Whiskbroom) vs linear CCD strip (Pushbroom)
  if (isPushbroom) {
    rr(ctx, -9, 21, 18, 4, 2);
    ctx.fillStyle = c.good;
    ctx.fill();
  } else {
    ctx.save();
    ctx.translate(0, 22);
    ctx.rotate(sweepAngle * 0.32);
    ctx.strokeStyle = c.warning;
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(7, 0); ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/** Beat 1: Animated Polar Satellite Whiskbroom vs Pushbroom Orbital Scanner. */
function drawScannerWorld(ctx, c, spec, rect, t) {
  const { x, y, w, h } = rect;
  ctx.save();
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  // Deep orbital space backdrop -> subtle atmospheric horizon glow
  const spaceTop = isLightTheme(c) ? darken(c.accent, 0.68) : c.bgDeep;
  const spaceMid = isLightTheme(c) ? darken(c.accent, 0.50) : mix(c.bgDeep, c.accent, 0.16);
  const bg = ctx.createLinearGradient(0, y, 0, y + h);
  bg.addColorStop(0, spaceTop);
  bg.addColorStop(0.42, spaceMid);
  bg.addColorStop(0.56, mix(c.accent, c.bgSurface, 0.55));
  bg.addColorStop(1, mix(c.bgSurface, c.s3, 0.16));
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, w, h);

  // Subtle deterministic starfield in orbital sky
  const starCol = isLightTheme(c) ? c.bgDeep : c.label;
  for (let i = 0; i < 24; i++) {
    const sx = x + ((i * 89 + 17) % Math.max(10, w - 20)) + 10;
    const sy = y + ((i * 53 + 11) % 128) + 8;
    const twinkle = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.7));
    ctx.beginPath(); ctx.arc(sx, sy, (i % 3 === 0 ? 1.4 : 0.9), 0, TAU);
    ctx.fillStyle = alpha(starCol, twinkle);
    ctx.fill();
  }

  // Curved Earth atmospheric limb arc behind swath
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x + w * 0.5, y + h + 150, w * 0.88, 255, 0, Math.PI * 1.15, Math.PI * 1.85);
  ctx.strokeStyle = alpha(c.accent, 0.36);
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.restore();

  // Subtle orbital flight path line
  const satX = x + w * 0.44;
  const satY = y + 66 + Math.sin(t * 2.1) * 1.8;
  ctx.save();
  ctx.setLineDash([7, 6]);
  ctx.strokeStyle = alpha(c.accent, 0.52);
  ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x + 22, satY); ctx.lineTo(x + w - 190, satY); ctx.stroke();
  ctx.restore();

  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = lightTone(c);
  ctx.textAlign = 'left';
  ctx.fillText(`Polar Orbit (${spec.altitudeKm} km)`, x + 18, y + 24);

  vectorArrow(ctx, c, satX + 106, satY, { angle: 0, length: 42, col: lighten(c.accent, 0.25), width: 2.6, head: 9 });
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = lightTone(c);
  ctx.textAlign = 'center';
  ctx.fillText('Flight Track', satX + 126, satY - 14);

  // --- LIVE PIXEL DWELL TIME & SNR METER (Top-Right Orbital Telemetry HUD) ---
  const hudW = 196;
  const hudH = 88;
  const hudX = x + w - hudW - 14;
  const hudY = y + 10;
  const meterCol = spec.isPushbroom ? c.good : c.warning;
  drawCard(ctx, c, hudX, hudY, hudW, hudH, 0.96, { accent: meterCol, r: 10 });

  const drawHudMeter = (my, label, valText, frac) => {
    ctx.font = font(c, 700, 14);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'left';
    ctx.fillText(label, hudX + 10, my);
    ctx.font = font(c, 700, 15, true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'right';
    ctx.fillText(valText, hudX + hudW - 10, my);

    const bx = hudX + 10;
    const bw = hudW - 20;
    rr(ctx, bx, my + 6, bw, 8, 4);
    ctx.fillStyle = alpha(c.stroke, 0.35);
    ctx.fill();
    rr(ctx, bx, my + 6, Math.max(6, bw * clamp01(frac)), 8, 4);
    ctx.fillStyle = meterCol;
    ctx.fill();
  };
  drawHudMeter(hudY + 26, 'Dwell', `${spec.dwellUs} us`, spec.dwellNorm);
  drawHudMeter(hudY + 62, 'SNR', spec.isPushbroom ? 'High CCD' : 'Low', spec.snrNorm);

  // --- PERSPECTIVE MOVING EARTH TERRAIN STRIP + SWATH PIXEL GRID ---
  const swathTopY = y + 174;
  const swathBotY = y + h - 72;
  const swathH = swathBotY - swathTopY;
  const topLeftX = x + 64;
  const topRightX = x + w - 58;
  const botLeftX = x + 22;
  const botRightX = x + w - 22;

  const cols = 16;
  const rows = 8;
  const speed = 1.35; // columns per second
  const scroll = (t * speed) % 1;
  const baseColOffset = Math.floor(t * speed);
  const scanColIdx = 8;

  // Clip continuous moving terrain + pixel grid inside perspective trapezoid
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(topLeftX, swathTopY);
  ctx.lineTo(topRightX, swathTopY);
  ctx.lineTo(botRightX, swathBotY);
  ctx.lineTo(botLeftX, swathBotY);
  ctx.closePath();
  ctx.fillStyle = mix(c.s3, c.s2, 0.38);
  ctx.fill();
  ctx.clip();

  // Helper mapping swath normalized (u in [0..1], v in [0..1]) -> perspective (px, py)
  const swathPt = (u, v) => {
    const xl = lerp(topLeftX, botLeftX, v);
    const xr = lerp(topRightX, botRightX, v);
    return { x: lerp(xl, xr, u), y: lerp(swathTopY, swathBotY, v) };
  };

  // Paint continuous scrolling Earth terrain features (hills, forests, fields, meandering river!)
  const worldShift = t * speed / cols;
  for (let tile = -1; tile <= 2; tile++) {
    const u0 = tile - (worldShift % 1);
    // Upland ochre ridge patch
    const pR1 = swathPt(u0 + 0.12, 0.08);
    const pR2 = swathPt(u0 + 0.42, 0.18);
    ctx.beginPath();
    ctx.ellipse((pR1.x + pR2.x) * 0.5, (pR1.y + pR2.y) * 0.5, 95, 28, -0.06, 0, TAU);
    ctx.fillStyle = alpha(c.s2, 0.72);
    ctx.fill();

    // Organic dense forest massif cluster
    for (let fc = 0; fc < 6; fc++) {
      const fp = swathPt(u0 + 0.46 + fc * 0.065, 0.22 + (fc % 2) * 0.14);
      ctx.beginPath();
      ctx.arc(fp.x, fp.y, 26 + (fc % 3) * 5, 0, TAU);
      ctx.fillStyle = alpha(darken(c.s3, 0.18), 0.78);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(fp.x - 5, fp.y - 4, 15, 0, TAU);
      ctx.fillStyle = alpha(lighten(c.s3, 0.12), 0.48);
      ctx.fill();
    }

    // Agricultural patchwork fields on south flank
    for (let fp = 0; fp < 4; fp++) {
      const a0 = swathPt(u0 + 0.08 + fp * 0.14, 0.64);
      const a1 = swathPt(u0 + 0.20 + fp * 0.14, 0.64);
      const a2 = swathPt(u0 + 0.20 + fp * 0.14, 0.90);
      const a3 = swathPt(u0 + 0.08 + fp * 0.14, 0.90);
      ctx.beginPath();
      ctx.moveTo(a0.x, a0.y); ctx.lineTo(a1.x, a1.y); ctx.lineTo(a2.x, a2.y); ctx.lineTo(a3.x, a3.y);
      ctx.closePath();
      ctx.fillStyle = alpha(fp % 2 === 0 ? lighten(c.s3, 0.10) : mix(c.s2, c.s3, 0.35), 0.75);
      ctx.fill();
    }
  }

  // Continuous meandering river cutting across the entire scrolling swath
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const u = i / 48;
    const worldU = u + worldShift;
    const v = 0.50 + 0.22 * Math.sin(worldU * TAU * 1.25) + 0.06 * Math.cos(worldU * TAU * 2.5);
    const pt = swathPt(u, v);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.strokeStyle = alpha(lighten(c.accent, 0.15), 0.55);
  ctx.lineWidth = 16;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = darken(c.accent, 0.08);
  ctx.lineWidth = 10;
  ctx.stroke();
  ctx.restore();

  // Perspective swath pixel grid overlay + unscanned shadow veil ahead of scan line
  const scanU = scanColIdx / cols;
  const activeSweepPhase = 0.5 + 0.5 * Math.sin(t * 4.4);
  const activeRowIdx = Math.min(rows - 1, Math.floor(activeSweepPhase * rows));

  for (let r = 0; r < rows; r++) {
    const v0 = r / rows;
    const v1 = (r + 1) / rows;
    for (let k = -1; k <= cols; k++) {
      const u0 = (k - scroll) / cols;
      const u1 = (k + 1 - scroll) / cols;
      const p0 = swathPt(u0, v0);
      const p1 = swathPt(u1, v0);
      const p2 = swathPt(u1, v1);
      const p3 = swathPt(u0, v1);

      const uMid = (u0 + u1) * 0.5;
      const aheadOfScan = uMid > scanU + 0.025;
      const isActiveCol = Math.abs(uMid - scanU) < 0.036;

      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y);
      ctx.closePath();

      if (aheadOfScan) {
        ctx.fillStyle = alpha(darkTone(c), 0.26);
        ctx.fill();
      } else if (isActiveCol && spec.isPushbroom) {
        ctx.fillStyle = alpha(c.good, 0.42);
        ctx.fill();
      } else if (isActiveCol && !spec.isPushbroom && r === activeRowIdx) {
        ctx.fillStyle = alpha(c.warning, 0.68);
        ctx.fill();
      } else if (!aheadOfScan && !isActiveCol) {
        // Subtle captured glint on recently scanned pixels
        const age = scanU - uMid;
        if (age < 0.22) {
          const glowCol = spec.isPushbroom ? c.good : c.warning;
          ctx.fillStyle = alpha(glowCol, (1 - age / 0.22) * 0.16);
          ctx.fill();
        }
      }

      // Deterministic tiny pixel grid lines
      const colParity = ((k + baseColOffset) & 1) === 0;
      ctx.strokeStyle = alpha(darkTone(c), colParity ? 0.34 : 0.24);
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }
  }

  ctx.restore();

  // Swath trapezoid crisp frame
  ctx.beginPath();
  ctx.moveTo(topLeftX, swathTopY);
  ctx.lineTo(topRightX, swathTopY);
  ctx.lineTo(botRightX, swathBotY);
  ctx.lineTo(botLeftX, swathBotY);
  ctx.closePath();
  ctx.strokeStyle = alpha(c.stroke, 0.9);
  ctx.lineWidth = 2;
  ctx.stroke();

  // --- ACTIVE SCANNING BEAM (WHISKBROOM ZIG-ZAG vs PUSHBROOM CCD CURTAIN) ---
  const lensY = satY + 24;
  const scanTopX = lerp(topLeftX, topRightX, scanU);
  const scanBotX = lerp(botLeftX, botRightX, scanU);
  const mirrorAngle = Math.cos(t * 4.4);

  if (spec.isPushbroom) {
    // PUSHBROOM: Simultaneous full-width glowing emerald optical curtain fan!
    const fanG = ctx.createLinearGradient(satX, lensY, satX, swathBotY);
    fanG.addColorStop(0, alpha(c.good, 0.56));
    fanG.addColorStop(0.55, alpha(c.good, 0.28));
    fanG.addColorStop(1, alpha(c.good, 0.14));
    ctx.beginPath();
    ctx.moveTo(satX - 8, lensY);
    ctx.lineTo(satX + 8, lensY);
    ctx.lineTo(scanBotX + 10, swathBotY);
    ctx.lineTo(scanTopX - 10, swathTopY);
    ctx.closePath();
    ctx.fillStyle = fanG;
    ctx.fill();
    ctx.strokeStyle = alpha(c.good, 0.65);
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Glowing linear CCD curtain bar across entire cross-track swath
    ctx.save();
    ctx.strokeStyle = alpha(c.good, 0.45);
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(scanTopX, swathTopY + 5); ctx.lineTo(scanBotX, swathBotY - 5); ctx.stroke();

    ctx.strokeStyle = c.good;
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(scanTopX, swathTopY + 5); ctx.lineTo(scanBotX, swathBotY - 5); ctx.stroke();

    for (let i = 0; i < rows; i++) {
      const f = (i + 0.5) / rows;
      const px = lerp(scanTopX, scanBotX, f);
      const py = lerp(swathTopY, swathBotY, f);
      drawBall(ctx, c, px, py, 4.2, lighten(c.good, 0.35), { sheen: true });
    }
    ctx.restore();
    drawTag(ctx, c, scanBotX + 82, swathTopY + swathH * 0.46, 'Full CCD Bar', c.good, 'tint', 14);
  } else {
    // WHISKBROOM: Oscillating glowing amber mirror beam painting pixels 1-by-1 in zig-zag!
    const spotX = lerp(scanTopX, scanBotX, activeSweepPhase);
    const spotY = lerp(swathTopY + 8, swathBotY - 8, activeSweepPhase);

    // Glowing historical zig-zag scan sweep trail moving left behind active spot
    ctx.save();
    ctx.strokeStyle = alpha(c.warning, 0.72);
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const trailPts = 42;
    for (let p = 0; p <= trailPts; p++) {
      const dtBack = p * 0.045;
      const uPos = scanU - (dtBack * speed) / cols;
      if (uPos < 0.02) break;
      const ph = 0.5 + 0.5 * Math.sin((t - dtBack) * 4.4);
      const pt = swathPt(uPos, clamp01(0.06 + ph * 0.88));
      if (p === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();
    ctx.restore();

    // Glowing amber IFOV optical beam cone
    const coneG = ctx.createLinearGradient(satX, lensY, spotX, spotY);
    coneG.addColorStop(0, alpha(c.warning, 0.62));
    coneG.addColorStop(1, alpha(c.warning, 0.20));
    ctx.beginPath();
    ctx.moveTo(satX - 3, lensY);
    ctx.lineTo(satX + 3, lensY);
    ctx.lineTo(spotX + 12, spotY);
    ctx.lineTo(spotX - 12, spotY);
    ctx.closePath();
    ctx.fillStyle = coneG;
    ctx.fill();
    ctx.strokeStyle = alpha(c.warning, 0.88);
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Glowing active IFOV pixel reticle on ground
    ctx.beginPath(); ctx.arc(spotX, spotY, 13, 0, TAU);
    ctx.fillStyle = alpha(c.warning, 0.36);
    ctx.fill();
    drawBall(ctx, c, spotX, spotY, 6, c.warning, { sheen: true });
    drawTag(ctx, c, Math.min(x + w - 92, spotX + 84), spotY, '1 IFOV Mirror', c.warning, 'tint', 14);
  }

  // Draw detailed IRS / Landsat polar satellite over the beam apex
  drawPolarSatellite(ctx, c, satX, satY, spec.isPushbroom, mirrorAngle);

  // Swath width indicator on far left
  vectorArrow(ctx, c, x + 18, swathTopY + 12, { angle: Math.PI / 2, length: swathH - 24, col: c.labelMuted, width: 2, head: 7 });
  drawTag(ctx, c, x + 56, swathTopY + swathH * 0.5, `${spec.swathKm} km`, c.stroke, 'outline', 14);

  // Bottom Telemetry Audit Bar
  const barY = y + h - 62;
  drawCard(ctx, c, x + 14, barY, w - 28, 52, 0.96, {
    accent: spec.isPushbroom ? c.good : c.warning,
    r: 12,
  });

  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.fillText(spec.title, x + 26, barY + 24);
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(
    `${spec.detectors}  \u00b7  Dwell ${spec.dwellUs} us  \u00b7  ${spec.missions}`,
    x + 26,
    barY + 44,
  );

  ctx.restore();
  rr(ctx, x, y, w, h, 16);
  ctx.strokeStyle = spec.isPushbroom ? c.good : c.stroke;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  return {};
}

/** Beat 2: Smoothly Animated Isometric GIS Thematic Layer Stack & Composite Suitability Map. */
function drawGisStackWorld(ctx, c, spec, rect, t, o = {}) {
  const { x, y, w, h } = rect;
  const light = isLightTheme(c);

  ctx.save();
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  ctx.fillStyle = alpha(c.bgSurface, 0.96);
  ctx.fillRect(x, y, w, h);

  const splitX = x + Math.round(w * 0.63);
  const rawCollapse = clamp01(o.collapseT ?? (spec.collapsed ? 1 : 0));
  // Smooth cubic ease for continuous Explode <-> Collapse transition
  const collapseT = rawCollapse * rawCollapse * (3 - 2 * rawCollapse);

  // Subtle blueprint dot grid in isometric viewport
  ctx.fillStyle = alpha(c.stroke, light ? 0.26 : 0.20);
  for (let gx = x + 22; gx < splitX - 10; gx += 26) {
    for (let gy = y + 22; gy < y + h - 10; gy += 26) {
      ctx.beginPath(); ctx.arc(gx, gy, 1.2, 0, TAU); ctx.fill();
    }
  }

  // Shifted slightly right of center so left-side layer tags NEVER clip the left border!
  const centerX = lerp(x + (splitX - x) * 0.56, x + (splitX - x) * 0.50, collapseT);
  const baseCenterY = lerp(y + h * 0.75, y + h * 0.55, collapseT);
  const rx = lerp(132, 156, collapseT);
  const ry = lerp(58, 70, collapseT);
  const stepZ = lerp(50, 0, collapseT);

  const iso = (u, v, zIdx) => ({
    x: centerX + (u - v) * rx * 0.5,
    y: baseCenterY + (u + v) * ry * 0.5 - zIdx * stepZ,
  });

  const layerColors = {
    dem: c.s2,
    drainage: c.accent,
    roads: c.warning,
    landcover: c.s3,
  };

  // Sleek vertical dashed registration posts connecting all 4 corners of the isometric plates
  const postAlpha = clamp01(1 - collapseT * 1.15);
  if (postAlpha > 0.03) {
    ctx.save();
    for (const [cu, cv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const pBot = iso(cu, cv, 0);
      const pTop = iso(cu, cv, 3);
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = alpha(c.accent, 0.50 * postAlpha);
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(pBot.x, pBot.y); ctx.lineTo(pTop.x, pTop.y); ctx.stroke();
      ctx.setLineDash([]);
      // Sleek registration anchor dots at top & bottom corners
      ctx.fillStyle = alpha(c.accent, 0.72 * postAlpha);
      ctx.beginPath(); ctx.arc(pBot.x, pBot.y, 2.5, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(pTop.x, pTop.y, 2.5, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // Draw each isometric thematic glass plate from bottom (0) to top (3)
  const tagAlpha = clamp01(1 - collapseT * 1.65);
  spec.layerList.forEach((layer, idx) => {
    const col = layerColors[layer.id];
    const corners = [iso(-1, -1, idx), iso(1, -1, idx), iso(1, 1, idx), iso(-1, 1, idx)];

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (let k = 1; k < 4; k++) ctx.lineTo(corners[k].x, corners[k].y);
    ctx.closePath();

    if (!layer.active) {
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = alpha(c.stroke, 0.36);
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Translucent tinted glass map plate with soft specular rim
    const fillAlpha = lerp(light ? 0.22 : 0.25, light ? 0.14 : 0.16, collapseT);
    ctx.fillStyle = alpha(col, fillAlpha);
    ctx.fill();
    ctx.strokeStyle = alpha(col, 0.92);
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // Subtle glass sheen highlight along NW bevel edge
    ctx.strokeStyle = alpha(lighten(col, 0.5), 0.55);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(corners[3].x, corners[3].y);
    ctx.lineTo(corners[0].x, corners[0].y);
    ctx.lineTo(corners[1].x, corners[1].y);
    ctx.stroke();

    // Crisp corner registration ticks on each active plate
    for (const cp of corners) {
      ctx.beginPath(); ctx.arc(cp.x, cp.y, 2.4, 0, TAU);
      ctx.fillStyle = col;
      ctx.fill();
    }

    // Thematic geospatial features drawn onto the isometric plate
    if (layer.id === 'dem') {
      // Multi-ring shaded elevation contours on western hill
      const radii = [0.62, 0.42, 0.22];
      radii.forEach((rad, ri) => {
        ctx.beginPath();
        for (let a = 0; a <= 24; a++) {
          const ang = (a / 24) * TAU;
          const pt = iso(-0.30 + Math.cos(ang) * rad, -0.14 + Math.sin(ang) * rad, idx);
          if (a === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
        }
        ctx.closePath();
        ctx.fillStyle = alpha(c.s2, 0.14 + ri * 0.08);
        ctx.fill();
        ctx.strokeStyle = alpha(c.s2, 0.9);
        ctx.lineWidth = ri === 2 ? 1.8 : 1.3;
        ctx.stroke();
      });
    } else if (layer.id === 'drainage') {
      // Winding river channel + translucent flood-buffer corridor + tributary
      const rPts = [[-0.86, -0.66], [-0.26, -0.34], [0.08, 0.10], [0.04, 0.54], [0.42, 0.90]];
      const traceR = () => {
        ctx.beginPath();
        rPts.forEach(([u, v], k) => {
          const pt = iso(u, v, idx);
          if (k === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
        });
      };
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      traceR();
      ctx.strokeStyle = alpha(c.accent, 0.24);
      ctx.lineWidth = 10;
      ctx.stroke();
      traceR();
      ctx.strokeStyle = c.accent;
      ctx.lineWidth = 3.2;
      ctx.stroke();

      // Tributary stream
      const t0 = iso(-0.66, 0.40, idx);
      const t1 = iso(0.06, 0.24, idx);
      ctx.beginPath(); ctx.moveTo(t0.x, t0.y); ctx.lineTo(t1.x, t1.y);
      ctx.lineWidth = 2.0;
      ctx.stroke();
    } else if (layer.id === 'roads') {
      // Arterial highway & cross-road with junction node
      const h0 = iso(-0.88, 0.54, idx);
      const h1 = iso(0.88, -0.44, idx);
      const r0 = iso(0.24, -0.82, idx);
      const r1 = iso(0.56, 0.78, idx);
      const jn = iso(0.40, -0.18, idx);
      ctx.strokeStyle = c.warning;
      ctx.lineWidth = 3.0;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(h0.x, h0.y); ctx.lineTo(h1.x, h1.y); ctx.stroke();
      ctx.lineWidth = 2.1;
      ctx.beginPath(); ctx.moveTo(r0.x, r0.y); ctx.lineTo(r1.x, r1.y); ctx.stroke();
      drawBall(ctx, c, jn.x, jn.y, 3.6, c.warning, { sheen: true });
    } else if (layer.id === 'landcover') {
      // Protected forest woodland polygon on west + open buildable parcel outline on east
      const poly = [[-0.84, -0.78], [-0.10, -0.72], [-0.16, 0.16], [-0.78, 0.12]];
      ctx.beginPath();
      poly.forEach(([u, v], k) => {
        const pt = iso(u, v, idx);
        if (k === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
      });
      ctx.closePath();
      ctx.fillStyle = alpha(c.s3, 0.48);
      ctx.fill();
      ctx.strokeStyle = c.s3;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Open buildable zone parcel on eastern terrace
      const buildPoly = [[0.20, -0.52], [0.76, -0.48], [0.72, 0.14], [0.22, 0.12]];
      ctx.beginPath();
      buildPoly.forEach(([u, v], k) => {
        const pt = iso(u, v, idx);
        if (k === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
      });
      ctx.closePath();
      ctx.setLineDash([4, 3]);
      ctx.fillStyle = alpha(c.good, 0.18);
      ctx.fill();
      ctx.strokeStyle = c.good;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Properly padded left-side layer tags with sleek leader line (ZERO left-border clipping!)
    if (tagAlpha > 0.04) {
      const edgePt = iso(-1, 1, idx);
      ctx.save();
      ctx.globalAlpha = tagAlpha;
      ctx.font = font(c, 800, 14, true);
      const pillW = ctx.measureText(layer.shortLabel).width + 24;
      const desiredCx = edgePt.x - pillW * 0.5 - 14;
      const safeCx = Math.max(x + pillW * 0.5 + 8, desiredCx);
      // Leader tick connecting tag right edge to plate corner
      const tagRightX = safeCx + pillW * 0.5;
      if (edgePt.x - tagRightX > 2) {
        ctx.strokeStyle = alpha(col, 0.78);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(tagRightX, edgePt.y);
        ctx.lineTo(edgePt.x - 3, edgePt.y);
        ctx.stroke();
      }
      drawTag(ctx, c, safeCx, edgePt.y, layer.shortLabel, col, 'outline', 14);
      ctx.restore();
    }
    ctx.restore();
  });

  // When all 4 layers are combined into the Composite Map, highlight the Optimal Suitability Site!
  if (spec.allActive && collapseT > 0.70) {
    const siteAlpha = clamp01((collapseT - 0.70) / 0.25);
    const site = iso(0.46, -0.18, 0);
    const pulse = 0.5 + 0.5 * Math.sin(t * 4.5);
    ctx.save();
    ctx.globalAlpha = siteAlpha;
    ctx.beginPath(); ctx.arc(site.x, site.y, 16 + pulse * 4, 0, TAU);
    ctx.fillStyle = alpha(c.good, 0.25);
    ctx.fill();
    ctx.strokeStyle = c.good;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    drawBall(ctx, c, site.x, site.y, 7, c.good, { sheen: true });
    drawTag(ctx, c, site.x, site.y - 28, 'Optimal Site', c.good, 'tint', 14);
    ctx.restore();
  }

  // Left viewport header
  drawTag(
    ctx,
    c,
    x + (splitX - x) * 0.5,
    y + 24,
    collapseT > 0.5 ? 'Composite Suitability Map' : 'Isometric GIS Stack',
    spec.isCompositeComplete ? c.good : c.accent,
    'tint',
    14,
  );

  // --- RIGHT PANEL: INTERACTIVE LAYER CHECKLIST & OVERLAY AUDIT ---
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(splitX, y); ctx.lineTo(splitX, y + h); ctx.stroke();

  const px0 = splitX + 12;
  const pw = x + w - splitX - 24;
  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.fillText('GIS Layers (Toggle)', px0, y + 26);

  const layerHits = [];
  const cardH = 66;
  const cardGap = 9;
  const reversed = [...spec.layerList].reverse();
  reversed.forEach((layer, i) => {
    const cy = y + 40 + i * (cardH + cardGap);
    const col = layerColors[layer.id];
    drawCard(ctx, c, px0, cy, pw, cardH, layer.active ? 1 : 0.72, {
      accent: layer.active ? col : null,
      r: 10,
    });

    drawBall(ctx, c, px0 + 16, cy + 28, 6.5, layer.active ? col : c.stroke, { sheen: layer.active });

    ctx.font = font(c, 700, 15, true);
    ctx.fillStyle = layer.active ? c.label : c.labelMuted;
    ctx.textAlign = 'left';
    ctx.fillText(layer.shortLabel || layer.label, px0 + 30, cy + 31);

    ctx.font = font(c, 700, 14);
    ctx.fillStyle = c.labelMuted;
    ctx.fillText(layer.dataModel.split(' ')[0], px0 + 30, cy + 52);

    drawTag(
      ctx,
      c,
      px0 + pw - 8,
      cy + 34,
      layer.active ? 'ON' : 'OFF',
      layer.active ? col : c.stroke,
      layer.active ? 'tint' : 'outline',
      14,
      'right',
    );

    layerHits.push({ id: layer.id, x: px0, y: cy, w: pw, h: cardH });
  });

  // Bottom overlay status card
  const stY = y + h - 72;
  drawCard(ctx, c, px0, stY, pw, 60, 1, {
    accent: spec.isCompositeComplete ? c.good : c.warning,
    r: 10,
  });

  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.fillText(`Active: ${spec.activeCount} / ${spec.totalLayers} Layers`, px0 + 12, stY + 26);
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText(
    spec.isCompositeComplete ? 'Suitability Map Ready' : spec.allActive ? 'Click Composite Map' : 'Toggle Land Cover ON',
    px0 + 12,
    stY + 48,
  );

  ctx.restore();
  rr(ctx, x, y, w, h, 16);
  ctx.strokeStyle = spec.isCompositeComplete ? c.good : c.stroke;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  return { layerHits };
}

/** Unified dispatcher for SimRemoteSensingCanvas. */
export function drawRemoteSensing(ctx, c, spec, rect, t = 0, o = {}) {
  if (spec.kind === 'scanner') return drawScannerWorld(ctx, c, spec, rect, t, o);
  if (spec.kind === 'gis-stack') return drawGisStackWorld(ctx, c, spec, rect, t, o);
  return drawBandCompositeWorld(ctx, c, spec, rect, t, o);
}
