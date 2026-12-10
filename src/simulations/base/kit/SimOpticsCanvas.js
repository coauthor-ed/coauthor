/**
 * SimOpticsCanvas - Authentic Quill-grade parametric Optical Bench renderer
 * promoting the 4-layer material grammar, grounded optical rail & stands,
 * soft emitter glow, and optical glass from OpticsKit.js alongside the full
 * lamp -> slit -> prism -> dispersion fan -> spectroscope screen apparatus
 * from SpectrumApparatus.js.
 *
 * Uses full SimScene 680x520 world, lookOf() rim/lip/pill rules, Fredoka
 * display titles, Nunito >=14px labels, and closed SimTheme c.* tokens only.
 * ASCII only.
 */
import {
  mix, alpha, lighten, darken, luma, inkOn, rr, font, pill, chipRow,
  drawShadow, clamp, clamp01,
} from './SimLook.js';
import { lookOf } from './lookProfile.js';

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;

const isDay = (c) => luma(c.bgDeep) > 0.5;

// ------------------------------------------------------------------ 4-Layer Quill Primitives (promoted from OpticsKit.js)

function quillFill(ctx, drawPath, tone, rimPx = 2.4, opts = {}) {
  const L = lookOf();
  const rw = rimPx * L.rim;
  const b = opts.bounds;
  ctx.save();
  if (opts.fillAlpha != null) ctx.globalAlpha *= opts.fillAlpha;
  drawPath(ctx);
  ctx.fillStyle = tone;
  ctx.fill();

  ctx.save();
  drawPath(ctx);
  ctx.clip();
  if (b) {
    ctx.fillStyle = darken(tone, opts.shade ?? 0.18);
    if (opts.side) ctx.fillRect(b.x + b.w * 0.62, b.y, b.w * 0.4 + 2, b.h + 2);
    else ctx.fillRect(b.x - 1, b.y + b.h * 0.62, b.w + 2, b.h * 0.4 + 2);

    if (L.gloss > 0.05) {
      ctx.fillStyle = alpha(lighten(tone, opts.hi ?? 0.44), (opts.hiAlpha ?? 0.65) * L.gloss);
      if (opts.side) {
        rr(ctx, b.x + Math.max(2, b.w * 0.12), b.y + 4, Math.max(2.5, b.w * 0.16), Math.max(4, b.h - 8), 2);
      } else {
        rr(ctx, b.x + 5, b.y + Math.max(2, b.h * 0.1), Math.max(4, b.w - 10), Math.max(2.5, b.h * 0.16), 2);
      }
      ctx.fill();
    }
  }
  ctx.restore();

  if (!opts.noRim && rw > 0) {
    drawPath(ctx);
    ctx.strokeStyle = opts.rimCol ?? darken(tone, opts.rim ?? 0.42);
    ctx.lineWidth = rw;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

function quillBody(ctx, x, y, w, h, r, tone, opts = {}) {
  const rad = r * lookOf().radius;
  quillFill(ctx, (g) => rr(g, x, y, w, h, rad), tone, opts.lw ?? 2.4, {
    ...opts,
    bounds: { x, y, w, h },
  });
}

function softGlow(ctx, drawPath, col, w = 4) {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  drawPath(ctx);
  ctx.strokeStyle = alpha(col, 0.18);
  ctx.lineWidth = w + 14;
  ctx.stroke();
  drawPath(ctx);
  ctx.strokeStyle = alpha(col, 0.4);
  ctx.lineWidth = w + 6;
  ctx.stroke();
  ctx.restore();
}

function opticsPalette(c) {
  const day = isDay(c);
  return {
    day,
    glass: day ? lighten(mix(c.glass, c.s7, 0.35), 0.3) : mix(c.glass, c.s7, 0.35),
    glassRim: darken(mix(c.glass, c.s1, 0.45), day ? 0.14 : 0.2),
    metal: day ? lighten(mix(c.waste, c.bgSurface, 0.48), 0.22) : mix(c.bgSurface, c.stroke, 0.52),
    darkMetal: darken(mix(c.waste, c.stroke, 0.35), day ? 0.28 : 0.36),
    brass: darken(mix(c.s2, c.gold, 0.5), day ? 0.05 : 0.12),
    bench: darken(mix(c.s8, c.s2, 0.45), day ? 0.2 : 0.42),
  };
}

// ------------------------------------------------------------------ Promoted Spectrum Core (from SpectrumApparatus.js)

export const LAMBDA_MIN = 380; // nm (violet, bottom)
export const LAMBDA_MAX = 700; // nm (red, top)

export const SPECTRA = Object.freeze({
  white: { id: 'white', name: 'White Light', continuous: true, lampKey: 'gold', lines: [] },
  hydrogen: {
    id: 'hydrogen', name: 'Hydrogen (H)', continuous: false, lampKey: 's4',
    lines: [
      { nm: 656.5, label: '656 nm', weight: 1.0 },
      { nm: 486.3, label: '486 nm', weight: 0.95 },
      { nm: 434.2, label: '434 nm', weight: 0.85 },
      { nm: 410.3, label: '410 nm', weight: 0.78 },
    ],
  },
  sodium: {
    id: 'sodium', name: 'Sodium (Na)', continuous: false, lampKey: 's2',
    lines: [
      { nm: 589.6, label: '589.6 nm', weight: 0.95 },
      { nm: 589.0, label: '589.0 nm', weight: 1.0 },
    ],
  },
  mercury: {
    id: 'mercury', name: 'Mercury (Hg)', continuous: false, lampKey: 's7',
    lines: [
      { nm: 579.1, label: '579 nm', weight: 0.85 },
      { nm: 546.1, label: '546 nm', weight: 1.0 },
      { nm: 435.8, label: '436 nm', weight: 0.95 },
      { nm: 404.7, label: '405 nm', weight: 0.75 },
    ],
  },
});

export function lambdaToFrac(nm) {
  return clamp01((LAMBDA_MAX - nm) / (LAMBDA_MAX - LAMBDA_MIN));
}

export function wavelengthColor(c, nm) {
  const stops = [
    [700, c.s6],
    [620, c.s8],
    [582, c.s2],
    [528, c.s3],
    [486, c.s7],
    [450, c.s1],
    [380, c.s5],
  ];
  const clamped = Math.max(LAMBDA_MIN, Math.min(LAMBDA_MAX, nm));
  for (let i = 0; i < stops.length - 1; i++) {
    const [hiNm, hiCol] = stops[i];
    const [loNm, loCol] = stops[i + 1];
    if (clamped <= hiNm && clamped >= loNm) {
      return mix(hiCol, loCol, (hiNm - clamped) / (hiNm - loNm));
    }
  }
  return c.s5;
}

/** Framed dark spectroscope screen with bloom emission lines & nm wavelength ruler. */
export function drawSpectrumStrip(ctx, rect, c, opts = {}) {
  const { x, y, w, h } = rect;
  const day = isDay(c);
  const src = SPECTRA[opts.source] || SPECTRA.white;
  const vertical = (opts.orientation ?? 'vertical') === 'vertical';
  const pad = 6;
  const ix = x + pad;
  const iy = y + pad;
  const iw = Math.max(8, w - pad * 2);
  const ih = Math.max(8, h - pad * 2);
  const frameRim = darken(c.stroke, day ? 0.2 : 0.14);

  ctx.save();
  // Chunky lipped dark screen housing
  rr(ctx, x, y + 4 * lookOf().lip, w, h, 10);
  ctx.fillStyle = darken(frameRim, 0.35);
  ctx.fill();
  rr(ctx, x, y, w, h, 10);
  ctx.fillStyle = day ? darken(c.label, 0.32) : darken(c.bgDeep, 0.42);
  ctx.fill();
  ctx.strokeStyle = frameRim;
  ctx.lineWidth = 2.8 * lookOf().rim;
  ctx.stroke();

  ctx.save();
  rr(ctx, ix, iy, iw, ih, 5);
  ctx.clip();
  if (src.continuous) {
    const grad = vertical ? ctx.createLinearGradient(0, iy, 0, iy + ih) : ctx.createLinearGradient(ix, 0, ix + iw, 0);
    for (const nm of [700, 625, 585, 530, 486, 448, 380]) {
      grad.addColorStop(lambdaToFrac(nm), lighten(wavelengthColor(c, nm), 0.08));
    }
    ctx.fillStyle = grad;
    ctx.fillRect(ix, iy, iw, ih);
  } else {
    src.lines.forEach((ln, i) => {
      const f = lambdaToFrac(ln.nm);
      let pos = vertical ? iy + f * ih : ix + f * iw;
      if (src.id === 'sodium') pos += i === 0 ? -3 : 3;
      const col = lighten(wavelengthColor(c, ln.nm), 0.18);
      const thick = Math.max(2.6, (ln.weight ?? 0.9) * 3.6);
      ctx.strokeStyle = alpha(col, 0.44);
      ctx.lineWidth = thick * 3;
      ctx.beginPath();
      if (vertical) { ctx.moveTo(ix, pos); ctx.lineTo(ix + iw, pos); }
      else { ctx.moveTo(pos, iy); ctx.lineTo(pos, iy + ih); }
      ctx.stroke();
      ctx.strokeStyle = lighten(col, 0.28);
      ctx.lineWidth = thick;
      ctx.stroke();
    });
  }
  ctx.restore();

  if (opts.showWavelengths) {
    ctx.font = font(c, 700, 14, false);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const nm of [700, 600, 500, 400]) {
      const ty = iy + lambdaToFrac(nm) * ih;
      ctx.fillText(`${nm}`, x + w + 7, ty);
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------------ Grounded Optical Bench Backdrop & Rail

/** Quiet dot-grid optics world + grounded metallic optical rail with millimetre ticks. */
export function drawOpticalBackdrop(ctx, c, w = 680, h = 520, opts = {}) {
  const P = opticsPalette(c);
  const railY = opts.railY ?? 378;

  ctx.save();
  const bg = ctx.createRadialGradient(w * 0.32, h * 0.22, 24, w * 0.5, h * 0.45, Math.max(w, h) * 0.85);
  bg.addColorStop(0, P.day ? lighten(c.bgSurface, 0.26) : mix(c.bgSurface, c.s1, 0.1));
  bg.addColorStop(1, c.bgDeep);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Quiet optical bench dot grid
  ctx.fillStyle = alpha(c.stroke, P.day ? 0.16 : 0.22);
  for (let gx = 32; gx < w; gx += 32) {
    for (let gy = 32; gy < railY - 12; gy += 32) {
      ctx.beginPath();
      ctx.arc(gx, gy, 1.35, 0, TAU);
      ctx.fill();
    }
  }

  // Grounded bench table & metallic rail (clean airy surface in Light theme)
  ctx.fillStyle = P.day ? mix(c.bgSurface, c.stroke, 0.12) : darken(P.metal, 0.34);
  ctx.fillRect(0, railY, w, h - railY);
  quillBody(ctx, -6, railY, w + 12, 20, 4, P.day ? mix(c.bgSurface, c.stroke, 0.24) : P.metal, { shade: 0.18, rim: 0.32, lw: 2 });

  // Millimetre rail ruler ticks
  ctx.strokeStyle = alpha(inkOn(c, P.metal), 0.3);
  ctx.lineWidth = 1.6;
  for (let rx = 20; rx < w - 12; rx += 16) {
    const tall = rx % 80 === 0 ? 9 : 5;
    ctx.beginPath();
    ctx.moveTo(rx, railY + 2);
    ctx.lineTo(rx, railY + 2 + tall);
    ctx.stroke();
  }
  ctx.restore();
  return { railY };
}

/** Grounded optical pedestal stand clamping an optical element onto the rail. */
function drawOpticalStand(ctx, c, x, topY, railY, tone) {
  const P = opticsPalette(c);
  const col = tone || P.darkMetal;
  ctx.save();
  drawShadow(ctx, c, x, railY + 4, 24, 4, 0.55);
  // Brass vertical stem
  quillBody(ctx, x - 4, topY, 8, Math.max(12, railY - topY - 10), 3, P.brass, { side: true, lw: 1.8 });
  // Locking collar
  quillBody(ctx, x - 9, topY + 6, 18, 9, 4, col, { lw: 1.8 });
  // Rail rider saddle resting cleanly on the optical rail
  quillBody(ctx, x - 20, railY - 13, 40, 16, 6, col, { lw: 2.2 });
  // Brass thumbscrew knob on front
  ctx.beginPath();
  ctx.arc(x, railY - 5, 3.6, 0, TAU);
  ctx.fillStyle = P.brass;
  ctx.fill();
  ctx.strokeStyle = darken(P.brass, 0.45);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------------ 4-Layer Optical Elements & Rays

export function drawThinLens(ctx, c, x, y, h = 176, opts = {}) {
  const P = opticsPalette(c);
  const halfH = h / 2;
  const top = y - halfH;
  const bottom = y + halfH;
  const isConcave = opts.kind === 'concave-lens';
  const bulge = clamp(h * 0.105, 10, 17);

  const lensPath = (g) => {
    g.beginPath();
    if (isConcave) {
      const edgeW = bulge * 1.05;
      const waist = bulge * 0.28;
      g.moveTo(x - edgeW, top);
      g.lineTo(x + edgeW, top);
      g.quadraticCurveTo(x + waist, y, x + edgeW, bottom);
      g.lineTo(x - edgeW, bottom);
      g.quadraticCurveTo(x - waist, y, x - edgeW, top);
    } else {
      g.moveTo(x, top);
      g.quadraticCurveTo(x + bulge * 1.65, y, x, bottom);
      g.quadraticCurveTo(x - bulge * 1.65, y, x, top);
    }
    g.closePath();
  };

  ctx.save();
  if (opts.railY) drawOpticalStand(ctx, c, x, bottom - 4, opts.railY);
  if (opts.glow) softGlow(ctx, lensPath, c.s1, 3);

  lensPath(ctx);
  ctx.fillStyle = alpha(P.glass, P.day ? 0.58 : 0.44);
  ctx.fill();

  ctx.save();
  lensPath(ctx);
  ctx.clip();
  // Right-side optical cushion tint
  ctx.fillStyle = alpha(darken(P.glass, 0.26), 0.34);
  ctx.fillRect(x + bulge * 0.18, top, bulge * 2.2, h);
  // Crisp top-left glass specular crescent
  ctx.beginPath();
  ctx.moveTo(x - 2, top + 14);
  ctx.quadraticCurveTo(x - bulge * 1.02, y - h * 0.08, x - 2.5, y + h * 0.22);
  ctx.strokeStyle = alpha(lighten(P.glass, 0.88), 0.88);
  ctx.lineWidth = Math.max(3, bulge * 0.24);
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();

  lensPath(ctx);
  ctx.strokeStyle = P.glassRim;
  ctx.lineWidth = 2.8 * lookOf().rim;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Dashed optical plane centerline
  ctx.save();
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(x, top - 12);
  ctx.lineTo(x, bottom + 10);
  ctx.strokeStyle = alpha(P.glassRim, 0.68);
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();

  // Optical centre O dot
  ctx.beginPath();
  ctx.arc(x, y, 4.2, 0, TAU);
  ctx.fillStyle = c.accent;
  ctx.fill();
  ctx.strokeStyle = c.bgDeep;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

export function drawMirror(ctx, c, x, y, h = 176, opts = {}) {
  const P = opticsPalette(c);
  const isConvex = opts.kind === 'convex-mirror';
  const halfH = h / 2;
  const curve = isConvex ? -20 : 20;
  const thick = 11;

  ctx.save();
  if (opts.railY) drawOpticalStand(ctx, c, x + 4, y + halfH - 4, opts.railY);

  // Chunky curved glass-and-silver mirror slab (not a thin wireframe!)
  const bodyPath = (g) => {
    g.beginPath();
    g.moveTo(x - curve * 0.72, y - halfH);
    g.quadraticCurveTo(x + curve * 0.72, y, x - curve * 0.72, y + halfH);
    g.lineTo(x - curve * 0.72 + thick, y + halfH);
    g.quadraticCurveTo(x + curve * 0.72 + thick, y, x - curve * 0.72 + thick, y - halfH);
    g.closePath();
  };
  quillFill(ctx, bodyPath, P.metal, 2.4, {
    bounds: { x: x - 22, y: y - halfH, w: 48, h },
    side: true,
    rimCol: darken(P.metal, 0.4),
  });

  // Reflective optical front face (bright cyan-glass sheen)
  ctx.beginPath();
  ctx.moveTo(x - curve * 0.72, y - halfH);
  ctx.quadraticCurveTo(x + curve * 0.72, y, x - curve * 0.72, y + halfH);
  ctx.strokeStyle = lighten(P.glass, 0.35);
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Silvered non-reflecting hatches on rear face
  ctx.strokeStyle = alpha(c.labelMuted, 0.72);
  ctx.lineWidth = 1.8;
  for (let i = 1; i < 11; i++) {
    const t = i / 11;
    const mt = 1 - t;
    const bx = mt * mt * (x - curve * 0.72 + thick) + 2 * mt * t * (x + curve * 0.72 + thick) + t * t * (x - curve * 0.72 + thick);
    const by = mt * mt * (y - halfH) + 2 * mt * t * y + t * t * (y + halfH);
    ctx.beginPath();
    ctx.moveTo(bx + 1, by);
    ctx.lineTo(bx + 9, by - 5);
    ctx.stroke();
  }

  // Pole P dot
  ctx.beginPath();
  ctx.arc(x, y, 4.4, 0, TAU);
  ctx.fillStyle = c.accent;
  ctx.fill();
  ctx.restore();
}

export function drawRaySegment(ctx, c, pts, opts = {}) {
  if (!pts || pts.length < 2) return;
  const norm = pts.map((p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p));
  const col = opts.tone ?? c.s1;
  const w = opts.width ?? 3;
  const dashed = opts.style === 'dashed';
  const tracePath = (g) => {
    g.beginPath();
    norm.forEach((p, i) => (i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
  };

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (!dashed && opts.glow !== false) softGlow(ctx, tracePath, col, w * 0.6);
  if (dashed) ctx.setLineDash(opts.dash ?? [8, 6]);
  tracePath(ctx);
  ctx.strokeStyle = col;
  ctx.lineWidth = w;
  ctx.stroke();
  ctx.setLineDash([]);

  if (opts.arrow !== false && !dashed) {
    const hl = 9.5;
    for (let i = 0; i < norm.length - 1; i++) {
      const a = norm[i];
      const b = norm[i + 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 36) continue;
      const mx = a.x + (b.x - a.x) * 0.52;
      const my = a.y + (b.y - a.y) * 0.52;
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      ctx.beginPath();
      ctx.moveTo(mx, my);
      ctx.lineTo(mx - Math.cos(ang - 0.45) * hl, my - Math.sin(ang - 0.45) * hl);
      ctx.lineTo(mx - Math.cos(ang + 0.45) * hl, my - Math.sin(ang + 0.45) * hl);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawArrowObj(ctx, c, x, yBase, height, opts = {}) {
  const clampedH = clamp(height, -135, 135);
  const yTip = yBase - clampedH;
  const dir = clampedH >= 0 ? -1 : 1;
  const col = opts.tone ?? c.good;
  const w = opts.width ?? 5;
  const headLen = clamp(Math.abs(clampedH) * 0.3, 12, 20);
  const headHalfW = headLen * 0.58;

  ctx.save();
  // Grounded slider carrier on rail for draggable object
  if (opts.railY && opts.draggable) {
    drawOpticalStand(ctx, c, x, yBase + 2, opts.railY, darken(col, 0.32));
  }

  if (opts.glow) {
    softGlow(ctx, (g) => { g.beginPath(); g.moveTo(x, yBase); g.lineTo(x, yTip); }, col, 3);
  }
  if (opts.dashed) ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.moveTo(x, yBase);
  ctx.lineTo(x, yTip - dir * (headLen * 0.65));
  ctx.strokeStyle = col;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.moveTo(x, yTip);
  ctx.lineTo(x - headHalfW, yTip - dir * headLen);
  ctx.lineTo(x + headHalfW, yTip - dir * headLen);
  ctx.closePath();
  ctx.fillStyle = col;
  ctx.fill();
  ctx.strokeStyle = darken(col, 0.35);
  ctx.lineWidth = 1.6;
  ctx.stroke();

  if (opts.draggable) {
    // Breathing tactile grab halo on tip
    const pulse = opts.t != null ? 1 + Math.sin(opts.t * 3.5) * 0.1 : 1;
    ctx.beginPath();
    ctx.arc(x, yTip, 13 * pulse, 0, TAU);
    ctx.fillStyle = alpha(col, 0.22);
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  if (opts.label) {
    const lblInk = isDay(c) ? darken(col, 0.28) : col;
    ctx.font = font(c, 700, 15, true);
    ctx.fillStyle = lblInk;
    ctx.textAlign = 'center';
    ctx.textBaseline = clampedH >= 0 ? 'bottom' : 'top';
    ctx.fillText(opts.label, x, yTip + (clampedH >= 0 ? -15 : 14));
  }
  ctx.restore();
  return { x, yBase, yTip, hitR: 28 };
}

/** New Cartesian Sign Ruler integrated into the grounded optical bench. */
export function drawSignRuler(ctx, c, originX, y, xMin, xMax) {
  ctx.save();
  rr(ctx, xMin, y, xMax - xMin, 28, 8);
  ctx.fillStyle = alpha(c.bgSurface, 0.92);
  ctx.fill();
  ctx.strokeStyle = alpha(c.stroke, 0.72);
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(originX, y + 2);
  ctx.lineTo(originX, y + 26);
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  const day = isDay(c);
  ctx.font = font(c, 700, 15, true);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = day ? darken(c.s6, 0.26) : c.s6;
  ctx.fillText('\u2190 Negative (\u2212) against light', (xMin + originX) / 2, y + 14);
  ctx.fillStyle = day ? darken(c.good, 0.26) : c.good;
  ctx.fillText('Positive (+) along light \u2192', (originX + xMax) / 2, y + 14);
  ctx.restore();
}

/** Full 680x520 (or custom o.height) Quill Optical Bench for spherical mirrors & thin lenses.
 *  Options:
 *    railY         - optical rail y (default 378)
 *    height        - canvas height (default 520)
 *    draggable     - show drag halo on object arrow (default true)
 *    showHeader    - show top title & nature pills (default true)
 *    title         - custom top-left pill text
 *    showSignRuler - draw New Cartesian +/- sign ruler (default true; set false before sign convention is taught)
 *    showFormula   - draw 1/v +- 1/u = 1/f & signed u/v/f/m chips (default true; set false before formula is taught)
 *    showChips     - draw bottom apron chips at all (default true)
 *    units         - 'cm' (default) | 'f' | 'zones' (used when showFormula is false)
 *    zoneLabel     - optional qualitative zone chip when showFormula is false
 *    showScreen    - draw a grounded paper screen on a brass stand (default false)
 */
export function drawOpticsBench(ctx, c, spec, o = {}) {
  const elem = spec.elements[0];
  const { axisY, bounds, solution: sol, object: obj, image: img } = spec;
  const H = o.height ?? 520;
  const railY = o.railY ?? Math.min(378, H - 142);
  const tones = [c.s1, c.s2, c.s3];

  drawOpticalBackdrop(ctx, c, 680, H, { railY });

  ctx.save();
  // Principal axis
  ctx.beginPath();
  ctx.moveTo(bounds.xMin, axisY);
  ctx.lineTo(bounds.xMax, axisY);
  ctx.strokeStyle = alpha(c.stroke, 0.85);
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Focal & C / 2F markers (>=14px labels)
  const fMag = Math.abs(sol.f);
  const ticks = sol.isMirror
    ? [
      { x: elem.x + sol.f, lbl: 'F' },
      { x: elem.x + 2 * sol.f, lbl: 'C' },
      { x: elem.x, lbl: 'P' },
    ]
    : [
      { x: elem.x - fMag, lbl: 'F\u2081' },
      { x: elem.x - 2 * fMag, lbl: '2F\u2081' },
      { x: elem.x + fMag, lbl: 'F\u2082' },
      { x: elem.x + 2 * fMag, lbl: '2F\u2082' },
      { x: elem.x, lbl: 'O' },
    ];
  for (const tk of ticks) {
    if (tk.x < bounds.xMin + 14 || tk.x > bounds.xMax - 14) continue;
    ctx.beginPath();
    ctx.moveTo(tk.x, axisY - 6);
    ctx.lineTo(tk.x, axisY + 6);
    ctx.strokeStyle = c.label;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(tk.x, axisY, 3.8, 0, TAU);
    ctx.fillStyle = c.s1;
    ctx.fill();
    ctx.font = font(c, 700, 15, true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(tk.lbl, tk.x, axisY + 11);
  }

  // Grounded optical element on stand
  if (sol.isMirror) drawMirror(ctx, c, elem.x, axisY, elem.h ?? 186, { kind: elem.kind, railY });
  else drawThinLens(ctx, c, elem.x, axisY, elem.h ?? 186, { kind: elem.kind, railY, glow: true });

  // Optional grounded translucent paper screen (tracks real image or parks at far right)
  if (o.showScreen) {
    const scrReal = !!(sol.isReal && img && img.x >= bounds.xMin + 24 && img.x <= bounds.xMax - 24);
    const scrX = scrReal ? img.x : (sol.isMirror ? bounds.xMin + 28 : bounds.xMax - 28);
    const scrTop = Math.max(76, axisY - 82);
    const scrBot = Math.min(railY - 18, axisY + 88);
    ctx.save();
    drawOpticalStand(ctx, c, scrX, scrBot, railY, c.s5);
    rr(ctx, scrX - 6, scrTop, 12, scrBot - scrTop, 4);
    ctx.fillStyle = alpha(c.bgSurface, scrReal ? 0.92 : 0.6);
    ctx.fill();
    ctx.strokeStyle = alpha(scrReal ? c.s3 : c.stroke, 0.8);
    ctx.lineWidth = 1.8;
    ctx.stroke();
    if (scrReal && img) {
      const tipY = axisY - img.h;
      const g = ctx.createRadialGradient(scrX, (axisY + tipY) / 2, 2, scrX, (axisY + tipY) / 2, Math.max(18, Math.abs(img.h) * 0.7));
      g.addColorStop(0, alpha(c.s4, 0.35));
      g.addColorStop(1, alpha(c.s4, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(scrX, (axisY + tipY) / 2, Math.max(18, Math.abs(img.h) * 0.7), 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  // Luminous rays clipped above rail
  ctx.save();
  ctx.beginPath();
  ctx.rect(bounds.xMin, o.showHeader === false ? 12 : 60, bounds.xMax - bounds.xMin, railY - (o.showHeader === false ? 18 : 66));
  ctx.clip();
  for (const ray of spec.rays) {
    const col = tones[(ray.tone - 1) % tones.length];
    drawRaySegment(ctx, c, ray.pts, {
      tone: ray.kind === 'virtual' ? c.s8 : col,
      style: ray.kind === 'virtual' ? 'dashed' : 'solid',
      width: ray.kind === 'virtual' ? 2.4 : 3.0,
      glow: ray.kind !== 'virtual',
    });
  }
  ctx.restore();

  // Draggable grounded Object arrow + solved Image arrow
  const handle = drawArrowObj(ctx, c, obj.x, axisY, obj.h, {
    tone: c.good,
    draggable: o.draggable !== false,
    railY,
    t: o.t ?? 0,
    glow: true,
    label: o.objectLabel ?? 'Object (drag)',
  });

  if (img && img.x >= bounds.xMin + 14 && img.x <= bounds.xMax - 14) {
    drawArrowObj(ctx, c, img.x, axisY, img.h, {
      tone: sol.isReal ? c.s4 : c.s8,
      dashed: !sol.isReal,
      glow: true,
      label: sol.isReal ? 'Real Image' : 'Virtual Image',
    });
  } else if (sol.atInfinity) {
    pill(ctx, c, 'Image at infinity (\u221e)', 520, 118, { variant: 'tint', tone: c.warning, size: 15, display: true });
  }

  // Top title pill + live nature badge (outlined/tinted chips matching lesson standard)
  if (o.showHeader !== false) {
    const titleMap = {
      'convex-lens': 'Convex Lens (Converging)',
      'concave-lens': 'Concave Lens (Diverging)',
      'concave-mirror': 'Concave Mirror (Converging)',
      'convex-mirror': 'Convex Mirror (Diverging)',
    };
    pill(ctx, c, o.title || titleMap[elem.kind] || 'Optical Bench', 22, 30, { align: 'left', variant: 'outline', tone: c.stroke, size: 16, display: true });
    pill(ctx, c, sol.atInfinity ? 'At Infinity' : sol.nature.replace('-', ' & '), 658, 30, {
      align: 'right',
      variant: 'tint',
      tone: sol.isReal ? c.s3 : c.s8,
      size: 15,
      display: true,
    });
  }

  // Optional New Cartesian sign ruler + live formula / qualitative chips on bench apron
  const showRuler = o.showSignRuler !== false;
  const showFormula = o.showFormula !== false;
  if (showRuler) drawSignRuler(ctx, c, elem.x, railY + 30, bounds.xMin, bounds.xMax);
  if (o.showChips !== false) {
    const chipY = o.chipY ?? (showRuler ? Math.min(H - 26, railY + 104) : Math.min(H - 26, railY + 46));
    if (showFormula) {
      const formula = sol.isMirror ? '1/v + 1/u = 1/f' : '1/v \u2212 1/u = 1/f';
      const vStr = sol.atInfinity ? '\u221e' : sol.v.toFixed(0);
      const mStr = sol.atInfinity ? '\u221e' : `${sol.m.toFixed(2)}\u00d7`;
      chipRow(ctx, c, [
        { text: formula, variant: 'outline', tone: c.stroke },
        { text: `u = ${sol.u.toFixed(0)}`, variant: 'tint', tone: c.s6 },
        { text: `v = ${vStr}`, variant: 'tint', tone: sol.isReal ? c.s3 : c.s8 },
        { text: `f = ${sol.f > 0 ? '+' : ''}${sol.f.toFixed(0)}`, variant: 'tint', tone: c.s1 },
        { text: `m = ${mStr}`, variant: 'tint', tone: c.s5 },
      ], 340, chipY, { align: 'center', size: 15, display: true, gap: 8 });
    } else {
      const chips = [];
      if (o.zoneLabel) chips.push({ text: o.zoneLabel, variant: 'outline', tone: c.stroke });
      else if (o.units === 'f' && fMag > 0) chips.push({ text: `Object: ${(Math.abs(sol.u) / fMag).toFixed(1)}f`, variant: 'outline', tone: c.stroke });
      chips.push({
        text: sol.atInfinity ? 'Rays parallel (no screen image)' : `${sol.isReal ? 'Real & inverted' : 'Virtual & erect'} \u00b7 ${sol.size}`,
        variant: 'tint',
        tone: sol.atInfinity ? c.warning : (sol.isReal ? c.s3 : c.s8),
      });
      chipRow(ctx, c, chips, 340, chipY, { align: 'center', size: 15, display: true, gap: 8 });
    }
  }

  ctx.restore();
  return { objectHandle: handle };
}

/**
 * Full promoted SpectrumApparatus.js Quill prism bench:
 * Lamp Housing -> Collimating Slit -> 4-Layer Upright Glass Prism on Brass Stand ->
 * 14-Band Continuous VIBGYOR Fan (or Gas Emission Rays) -> Framed Dark Spectroscope Screen.
 */
export function drawPrismBench(ctx, c, prismSol, rect, opts = {}) {
  const P = opticsPalette(c);
  const { x, y, w, h } = rect;
  const srcId = opts.source || 'white';
  const src = SPECTRA[srcId] || SPECTRA.white;
  const benchY = y + h - 76;
  const midY = y + (benchY - y) * 0.54;

  drawOpticalBackdrop(ctx, c, 680, 520, { railY: benchY });

  const lampX = x + 16;
  const lampW = 78;
  const lampH = 84;
  const lampY = midY - lampH / 2;
  const slitX = lampX + lampW + 34;
  const slitW = 14;
  const slitH = 136;
  const slitY = midY - slitH / 2;
  const slitGap = 14;

  const prismCx = slitX + slitW + 132;
  const prismSize = 154;
  const apex = { x: prismCx, y: midY - prismSize * 0.58 };
  const baseL = { x: prismCx - prismSize * 0.56, y: midY + prismSize * 0.42 };
  const baseR = { x: prismCx + prismSize * 0.56, y: midY + prismSize * 0.42 };

  const screenW = 54;
  const screenH = 266;
  const screenX = x + w - screenW - 44;
  const screenY = midY - screenH / 2;

  const entryPt = {
    x: apex.x + (baseL.x - apex.x) * 0.54,
    y: apex.y + (baseL.y - apex.y) * 0.54,
  };
  const exitTopPt = {
    x: apex.x + (baseR.x - apex.x) * 0.42,
    y: apex.y + (baseR.y - apex.y) * 0.42,
  };
  const exitBotPt = {
    x: apex.x + (baseR.x - apex.x) * 0.68,
    y: apex.y + (baseR.y - apex.y) * 0.68,
  };

  // Angle tilt feedback from prism incidence slider i (25..75 deg)
  const tiltOffset = ((prismSol.i - 49) / 25) * 26;
  const beamY = entryPt.y + tiltOffset * 0.45;
  const lampCol = src.continuous ? lighten(c.gold, 0.3) : (c[src.lampKey] || c.gold);

  ctx.save();

  // 1. Incoming collimated glowing beam: Lamp -> Slit -> Prism
  const beamStartX = lampX + lampW - 2;
  ctx.strokeStyle = alpha(lampCol, P.day ? 0.3 : 0.42);
  ctx.lineWidth = 14;
  ctx.beginPath(); ctx.moveTo(beamStartX, beamY); ctx.lineTo(slitX, beamY); ctx.stroke();

  ctx.strokeStyle = alpha(lampCol, P.day ? 0.34 : 0.46);
  ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(beamStartX, beamY); ctx.lineTo(entryPt.x + 2, entryPt.y); ctx.stroke();
  ctx.strokeStyle = lighten(lampCol, 0.48);
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // 2. Refracted VIBGYOR continuous fan OR discrete atomic emission lines
  const innerTop = screenY + 6;
  const innerH = screenH - 12;
  if (src.continuous) {
    const bands = 14;
    for (let i = 0; i < bands; i++) {
      const f0 = i / bands;
      const f1 = (i + 1) / bands;
      const midNm = LAMBDA_MAX - ((f0 + f1) * 0.5) * (LAMBDA_MAX - LAMBDA_MIN);
      const bandCol = wavelengthColor(c, midNm);
      const ex0x = exitTopPt.x + (exitBotPt.x - exitTopPt.x) * f0;
      const ex0y = exitTopPt.y + (exitBotPt.y - exitTopPt.y) * f0;
      const ex1x = exitTopPt.x + (exitBotPt.x - exitTopPt.x) * f1;
      const ex1y = exitTopPt.y + (exitBotPt.y - exitTopPt.y) * f1;
      const sy0 = innerTop + f0 * innerH;
      const sy1 = innerTop + f1 * innerH;
      ctx.beginPath();
      ctx.moveTo(ex0x, ex0y);
      ctx.lineTo(screenX + 4, sy0);
      ctx.lineTo(screenX + 4, sy1);
      ctx.lineTo(ex1x, ex1y);
      ctx.closePath();
      ctx.fillStyle = alpha(bandCol, P.day ? 0.54 : 0.48);
      ctx.fill();
    }
  } else {
    src.lines.forEach((ln, i) => {
      const frac = lambdaToFrac(ln.nm);
      const exX = exitTopPt.x + (exitBotPt.x - exitTopPt.x) * frac;
      const exY = exitTopPt.y + (exitBotPt.y - exitTopPt.y) * frac;
      let sy = innerTop + frac * innerH;
      if (src.id === 'sodium') sy += i === 0 ? -3 : 3;
      const rayCol = wavelengthColor(c, ln.nm);
      ctx.strokeStyle = alpha(rayCol, 0.44);
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(exX, exY); ctx.lineTo(screenX + 4, sy); ctx.stroke();
      ctx.strokeStyle = lighten(rayCol, 0.28);
      ctx.lineWidth = 3;
      ctx.stroke();
    });
  }

  // 3. Grounded Lamp Housing + Emitter Lens (4-layer Quill)
  drawOpticalStand(ctx, c, lampX + (lampW - 8) / 2, lampY + lampH - 2, benchY);
  quillBody(ctx, lampX, lampY, lampW - 8, lampH, 12, P.metal, { shade: 0.25, lw: 2.6 });
  const emX = lampX + lampW - 12;
  const emH = lampH * 0.56;
  const emY = beamY - emH / 2;
  const gGlow = ctx.createRadialGradient(emX + 4, beamY, 2, emX + 4, beamY, emH * 0.95);
  gGlow.addColorStop(0, alpha(lighten(lampCol, 0.42), 0.85));
  gGlow.addColorStop(1, alpha(lampCol, 0));
  ctx.fillStyle = gGlow;
  ctx.beginPath(); ctx.arc(emX + 4, beamY, emH * 0.95, 0, TAU); ctx.fill();
  quillBody(ctx, emX, emY, 12, emH, 6, lighten(lampCol, 0.2), { side: true, lw: 2 });

  // 4. Grounded Collimating Slit Baffle
  drawOpticalStand(ctx, c, slitX + slitW / 2, slitY + slitH - 2, benchY);
  const upH = Math.max(12, beamY - slitGap / 2 - slitY);
  const loY = beamY + slitGap / 2;
  const loH = Math.max(12, slitY + slitH - loY);
  quillBody(ctx, slitX, slitY, slitW, upH, 4, P.darkMetal, { side: true, lw: 2.2 });
  quillBody(ctx, slitX, loY, slitW, loH, 4, P.darkMetal, { side: true, lw: 2.2 });

  // 5. Grounded Upright Glass Prism on Brass Prism Table
  drawOpticalStand(ctx, c, prismCx, baseL.y + 8, benchY);
  quillBody(ctx, baseL.x - 10, baseL.y, (baseR.x - baseL.x) + 20, 11, 4, P.brass, { lw: 2 });

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(apex.x, apex.y); ctx.lineTo(baseR.x, baseR.y); ctx.lineTo(baseL.x, baseL.y);
  ctx.closePath();
  const pGrad = ctx.createLinearGradient(baseL.x, apex.y, baseR.x, baseR.y);
  pGrad.addColorStop(0, alpha(lighten(P.glass, 0.48), P.day ? 0.52 : 0.36));
  pGrad.addColorStop(0.5, alpha(P.glass, 0.22));
  pGrad.addColorStop(1, alpha(darken(P.glass, 0.2), 0.4));
  ctx.fillStyle = pGrad;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(entryPt.x, entryPt.y); ctx.lineTo(exitTopPt.x, exitTopPt.y); ctx.lineTo(exitBotPt.x, exitBotPt.y);
  ctx.closePath();
  ctx.fillStyle = alpha(lighten(lampCol, 0.36), 0.45);
  ctx.fill();
  ctx.strokeStyle = alpha(lighten(P.glass, 0.78), 0.7);
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(apex.x - 5, apex.y + 20); ctx.lineTo(baseL.x + 16, baseL.y - 18); ctx.stroke();
  ctx.restore();

  ctx.lineJoin = 'round';
  ctx.strokeStyle = P.glassRim;
  ctx.lineWidth = 3.2;
  ctx.stroke();
  ctx.restore();

  // 6. Framed Spectroscope Screen + nm ticks
  drawOpticalStand(ctx, c, screenX + screenW / 2, screenY + screenH - 2, benchY);
  drawSpectrumStrip(ctx, { x: screenX, y: screenY, w: screenW, h: screenH }, c, {
    source: srcId,
    orientation: 'vertical',
    showWavelengths: true,
  });

  // Top title + bottom Snell/deviation chips
  pill(ctx, c, `Prism Dispersion \u2014 ${src.name}`, 22, 30, { align: 'left', variant: 'outline', tone: c.stroke, size: 16, display: true });
  if (prismSol.isMinDeviation) {
    pill(ctx, c, 'Minimum Deviation Found!', 658, 30, { align: 'right', variant: 'tint', tone: c.good, size: 15, display: true });
  }
  chipRow(ctx, c, [
    { text: `i = ${prismSol.i}\u00b0`, variant: 'tint', tone: c.s1 },
    { text: `r\u2081 = ${prismSol.r1}\u00b0`, variant: 'tint', tone: c.s5 },
    { text: prismSol.isTIR ? 'TIR at Face 2' : `e = ${prismSol.e}\u00b0`, variant: 'tint', tone: prismSol.isTIR ? c.s6 : c.s2 },
    { text: prismSol.isTIR ? '\u03b4 = N/A' : `\u03b4 = ${prismSol.delta}\u00b0`, variant: 'tint', tone: prismSol.isMinDeviation ? c.good : c.s8 },
  ], 340, 480, { align: 'center', size: 15, display: true, gap: 10 });

  ctx.restore();
}

/** Rich anatomical Quill Human Eye cross-section with cornea, iris, ciliary muscles, retina & spectacle correction. */
export function drawHumanEye(ctx, c, eyeSol, rect) {
  const P = opticsPalette(c);
  const railY = 408;
  drawOpticalBackdrop(ctx, c, 680, 520, { railY });

  const cy = 228;
  const eyeCx = 440;
  const eyeR = 112;
  const corneaCx = eyeCx - eyeR * 0.72;
  const lensX = eyeCx - eyeR * 0.56;
  const retinaX = eyeCx + eyeR * 0.94;
  const focusX = retinaX + eyeSol.focusOffset * 1.45;
  const corrX = lensX - 102;

  ctx.save();
  drawShadow(ctx, c, eyeCx, cy + eyeR + 18, eyeR * 0.85, 8, 0.55);

  // Optic nerve stalk exiting right
  const nerveCol = mix(c.s8, c.bgSurface, 0.35);
  quillBody(ctx, eyeCx + eyeR - 14, cy + 12, 68, 30, 10, nerveCol, { lw: 2.2 });

  // Sclera outer eyeball shell (4-layer cushion)
  const scleraCol = P.day ? lighten(c.bgSurface, 0.14) : mix(c.bgSurface, c.stroke, 0.28);
  ctx.beginPath();
  ctx.arc(eyeCx, cy, eyeR, 0, TAU);
  ctx.fillStyle = scleraCol;
  ctx.fill();
  // Vitreous inner depth field
  const vitGrad = ctx.createRadialGradient(eyeCx - 24, cy - 24, 14, eyeCx, cy, eyeR - 8);
  vitGrad.addColorStop(0, alpha(c.s1, P.day ? 0.14 : 0.2));
  vitGrad.addColorStop(1, alpha(c.bgDeep, P.day ? 0.18 : 0.6));
  ctx.beginPath();
  ctx.arc(eyeCx, cy, eyeR - 9, 0, TAU);
  ctx.fillStyle = vitGrad;
  ctx.fill();

  // Outer rim
  ctx.beginPath();
  ctx.arc(eyeCx, cy, eyeR, 0, TAU);
  ctx.strokeStyle = darken(c.stroke, 0.15);
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // Protruding transparent cornea dome on left
  ctx.beginPath();
  ctx.arc(corneaCx, cy, eyeR * 0.56, Math.PI * 0.62, Math.PI * 1.38);
  ctx.fillStyle = alpha(P.glass, 0.38);
  ctx.fill();
  ctx.strokeStyle = P.glassRim;
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // Glowing inner Retina cup (warm orange-amber lining)
  ctx.beginPath();
  ctx.arc(eyeCx, cy, eyeR - 8, -0.96, 0.96);
  ctx.strokeStyle = c.s8;
  ctx.lineWidth = 6.5;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Iris curtains + ciliary muscles flanking crystalline lens
  const irisCol = c.s5;
  quillBody(ctx, lensX - 18, cy - eyeR * 0.66, 10, eyeR * 0.34, 4, irisCol, { side: true, lw: 1.8 });
  quillBody(ctx, lensX - 18, cy + eyeR * 0.32, 10, eyeR * 0.34, 4, irisCol, { side: true, lw: 1.8 });

  // Crystalline lens inside eye
  drawThinLens(ctx, c, lensX, cy, eyeR * 0.94, { kind: 'convex-lens', glow: false });

  // Snap-on spectacle corrective lens mounted on rail stand
  if (eyeSol.corrected && eyeSol.lensNeeded !== 'none') {
    drawThinLens(ctx, c, corrX, cy, eyeR * 1.12, { kind: eyeSol.lensNeeded, railY, glow: true });
    pill(ctx, c, eyeSol.lensNeeded === 'concave-lens' ? `Concave (${eyeSol.powerD} D)` : `Convex (+${eyeSol.powerD} D)`,
      corrX, cy - eyeR * 0.78, { variant: 'tint', tone: c.good, size: 15, display: true });
  }

  // Luminous incoming parallel rays from distant object
  const srcX = 34;
  for (const dy of [-34, 0, 34]) {
    const y0 = cy + dy;
    let yEye = y0;
    if (eyeSol.corrected && eyeSol.lensNeeded !== 'none') {
      const bend = eyeSol.lensNeeded === 'concave-lens' ? 0.24 : -0.24;
      yEye = cy + dy * (1 + bend);
      drawRaySegment(ctx, c, [[srcX, y0], [corrX, y0], [lensX, yEye], [focusX, cy]], {
        tone: c.s1,
        width: 2.8,
        glow: true,
      });
    } else {
      drawRaySegment(ctx, c, [[srcX, y0], [lensX, y0], [focusX, cy]], {
        tone: eyeSol.focusedOnRetina ? c.good : c.warning,
        width: 2.8,
        glow: true,
      });
    }
  }

  // Focus spot with radiant emitter halo
  const fCol = eyeSol.focusedOnRetina ? c.good : c.s6;
  ctx.beginPath();
  ctx.arc(focusX, cy, 13, 0, TAU);
  ctx.fillStyle = alpha(fCol, 0.3);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(focusX, cy, 6, 0, TAU);
  ctx.fillStyle = fCol;
  ctx.fill();
  ctx.strokeStyle = c.bgDeep;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Clear anatomical callouts (>=14px)
  ctx.font = font(c, 800, 14, false);
  ctx.fillStyle = c.s8;
  ctx.textAlign = 'left';
  ctx.fillText('Retina', eyeCx + eyeR * 0.72, cy - eyeR * 0.86);
  ctx.fillStyle = c.labelMuted;
  ctx.fillText('Optic Nerve', eyeCx + eyeR + 4, cy + 56);
  ctx.textAlign = 'center';
  ctx.fillText('Cornea', corneaCx - 16, cy + eyeR * 0.78);

  // Top title + bottom diagnosis pills
  pill(ctx, c, `Human Eye \u2014 ${eyeSol.defect[0].toUpperCase() + eyeSol.defect.slice(1)}`, 22, 30, { align: 'left', variant: 'outline', tone: c.stroke, size: 16, display: true });
  pill(ctx, c, eyeSol.focusedOnRetina ? 'Sharp Focus on Retina!' : 'Image Off Retina (Blurred)', 658, 30, {
    align: 'right',
    variant: 'tint',
    tone: eyeSol.focusedOnRetina ? c.good : c.s6,
    size: 15,
    display: true,
  });
  pill(ctx, c, eyeSol.note, 340, 472, { variant: 'outline', tone: c.stroke, size: 15, display: true });
  ctx.restore();
}
