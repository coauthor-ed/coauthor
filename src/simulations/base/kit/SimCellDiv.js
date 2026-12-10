/**
 * SimCellDiv.js - Full-stage 4-layer Quill Canvas2D living-cell division
 * renderer promoted from CellArt.js + CellDivisionScene.js (zero cramped
 * dashboard sidebars, real animated phase kinematics, stretching kinetochore
 * spindle fibers attached to centromeres, physical X-chiasma crossover, and
 * interactive Nondisjunction kinetochore jam!).
 *
 * Museum-grade polish: high-contrast maternal vs paternal homologues with
 * A/a + B/b allele loci, translucent double-contour membranes, smooth
 * hourglass cleavage furrow with actin ring, anastral plant spindle with
 * centrifugal Golgi cell plate, V-shaped anaphase tension and a Bezier
 * X-chiasma with recombination nodule.
 *
 * Closed resolved palette `c` only (zero hardcoded hex/rgb); ASCII-only JS.
 */
import {
  rr, alpha, darken, lighten, font, inkOn, mulberry32, lerp, clamp01, inOutSine, pill, clamp,
} from './SimLook.js';

const TAU = Math.PI * 2;

/** Pair 0: sky (maternal) vs coral (paternal); Pair 1: amber vs violet. */
export function pairColor(c, pairIdx, side = 0) {
  const pal = pairIdx === 0 ? [c.s1, c.s6] : pairIdx === 1 ? [c.s2, c.s5] : [c.s3, c.s4];
  return side === 0 ? pal[0] : pal[1];
}

/** Allele letters for Pair 0 chromatids (gene 0 = maternal A/B, gene 1 = paternal a/b). */
function allelesFor(gene, swapped) {
  if (gene === 0) return ['A', swapped ? 'b' : 'B'];
  if (gene === 1) return ['a', swapped ? 'B' : 'b'];
  return null;
}

function pillBg(ctx, c, text, x, y, bg) {
  pill(ctx, c, text, x, y, { variant: 'tint', tone: bg, size: 15, display: true });
}

/* ---------- allele locus tags (always drawn upright in device space) ---------- */
function devPt(ctx, x, y) {
  const m = typeof ctx.getTransform === 'function' ? ctx.getTransform() : null;
  if (!m || typeof ctx.setTransform !== 'function') return null;
  return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f, s: Math.hypot(m.a, m.b) || 1 };
}

function flushTags(ctx, c, tags) {
  for (const t of tags) {
    if (!t.d) continue;
    ctx.save();
    ctx.setTransform(t.d.s, 0, 0, t.d.s, t.d.x, t.d.y);
    const tr = Math.max(t.r, 9.5);
    ctx.beginPath(); ctx.arc(0, 0, tr + 1.6, 0, TAU);
    ctx.fillStyle = alpha(darken(t.col, 0.5), 0.55); ctx.fill();
    ctx.beginPath(); ctx.arc(0, 0, tr, 0, TAU);
    ctx.fillStyle = c.bgSurface; ctx.fill();
    ctx.strokeStyle = t.col; ctx.lineWidth = 2; ctx.stroke();
    ctx.font = font(c, 700, Math.max(15, Math.round(tr * 1.6)), true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t.letter, 0, 0.6);
    ctx.restore();
  }
  tags.length = 0;
}

function pushTag(ctx, tags, x, y, letter, col, r) {
  tags.push({ d: devPt(ctx, x, y), letter, col, r });
}

/** Three-pass glossy chromatin rod along an arbitrary path. */
function strokeRod(ctx, path, col, w) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  path(); ctx.strokeStyle = darken(col, 0.5); ctx.lineWidth = w + 3.2; ctx.stroke();
  path(); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke();
  ctx.translate(-w * 0.16, -w * 0.08);
  path(); ctx.strokeStyle = alpha(lighten(col, 0.55), 0.62); ctx.lineWidth = Math.max(1.8, w * 0.22); ctx.stroke();
  ctx.restore();
}

/* ---------- membranes ---------- */
function traceBody(ctx, cx, cy, rx, ry, pinch, inset = 0) {
  const depth = 0.74 * pinch;
  const a = rx - inset, b = ry - inset;
  const N = 128;
  ctx.beginPath();
  for (let i = 0; i <= N; i++) {
    const th = (i / N) * TAU;
    const ux = Math.cos(th);
    const f = 1 - depth * Math.exp(-(ux * ux) / 0.085);
    const px = cx + a * ux;
    const py = cy + b * Math.sin(th) * f;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawOrganelles(ctx, c, cx, cy, rx, ry, seed, s) {
  const rng = mulberry32(seed);
  // Rough ER arcs
  for (let i = 0; i < 4; i++) {
    const a = rng() * TAU;
    const rf = 0.7 + rng() * 0.12;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * rf, ry * rf, 0, a, a + 0.5 + rng() * 0.4);
    ctx.strokeStyle = alpha(c.s1, 0.2);
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  // Mitochondria with cristae
  for (let i = 0; i < 6; i++) {
    const a = rng() * TAU;
    const rf = 0.62 + rng() * 0.26;
    const ox = cx + Math.cos(a) * rx * rf;
    const oy = cy + Math.sin(a) * ry * rf;
    const ml = 9 * s, mw = 4.2 * s;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(a + Math.PI / 2);
    ctx.beginPath(); ctx.ellipse(0, 0, ml, mw, 0, 0, TAU);
    ctx.fillStyle = alpha(c.s8, 0.26); ctx.fill();
    ctx.strokeStyle = alpha(c.s8, 0.55); ctx.lineWidth = 1.1; ctx.stroke();
    ctx.beginPath();
    for (let k = -2; k <= 2; k++) { ctx.moveTo(k * ml * 0.32, -mw * 0.6); ctx.lineTo(k * ml * 0.32 + 1.5, mw * 0.6); }
    ctx.strokeStyle = alpha(c.s8, 0.5); ctx.lineWidth = 0.9; ctx.stroke();
    ctx.restore();
  }
  // Vesicles / ribosome specks
  for (let i = 0; i < 18; i++) {
    const a = rng() * TAU;
    const rf = 0.55 + rng() * 0.38;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * rx * rf, cy + Math.sin(a) * ry * rf, (i % 3 === 0 ? 2.6 : 1.4) * s, 0, TAU);
    ctx.fillStyle = alpha(c.s1, i % 3 === 0 ? 0.26 : 0.34);
    ctx.fill();
  }
}

/** Living microscopic cell contour (animal hourglass furrow or plant layered wall + cell plate). */
export function drawLivingCell(ctx, c, cx, cy, rx, ry, o = {}) {
  const isPlant = o.cellType === 'plant';
  const pinch = o.pinch ?? 0;
  const showLabel = o.label !== false;
  const s = clamp(Math.min(rx, ry) / 150, 0.5, 1.1);
  ctx.save();

  if (isPlant) {
    // Layered cellulose wall: outer primary wall + middle-lamella inner rim
    rr(ctx, cx - rx - 12, cy - ry - 12, rx * 2 + 24, ry * 2 + 24, 24);
    ctx.fillStyle = alpha(c.s3, 0.16);
    ctx.fill();
    ctx.strokeStyle = alpha(c.s3, 0.92);
    ctx.lineWidth = 2.6;
    ctx.stroke();
    rr(ctx, cx - rx - 6, cy - ry - 6, rx * 2 + 12, ry * 2 + 12, 19);
    ctx.strokeStyle = alpha(c.s3, 0.5);
    ctx.lineWidth = 1.2;
    ctx.stroke();

    rr(ctx, cx - rx, cy - ry, rx * 2, ry * 2, 15);
    ctx.fillStyle = alpha(c.bgSurface, 0.55);
    ctx.fill();
    const g = ctx.createRadialGradient(cx - rx * 0.3, cy - ry * 0.3, 6, cx, cy, Math.max(rx, ry) * 1.15);
    g.addColorStop(0, alpha(lighten(c.s3, 0.35), 0.18));
    g.addColorStop(1, alpha(c.s3, 0.07));
    ctx.fillStyle = g;
    ctx.fill();

    ctx.save();
    rr(ctx, cx - rx, cy - ry, rx * 2, ry * 2, 15);
    ctx.clip();
    // Soft vacuoles tucked into the corners
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.beginPath();
      ctx.ellipse(cx + sx * rx * 0.8, cy + sy * ry * 0.74, rx * 0.2, ry * 0.2, 0, 0, TAU);
      ctx.fillStyle = alpha(c.s1, 0.07);
      ctx.fill();
      ctx.strokeStyle = alpha(c.s1, 0.22);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // Chloroplasts with grana around the periphery
    const rng = mulberry32(Math.round(rx * 7 + cx));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + rng() * 0.3;
      const ox = cx + Math.cos(a) * rx * 0.88;
      const oy = cy + Math.sin(a) * ry * 0.86;
      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(a + Math.PI / 2);
      ctx.beginPath(); ctx.ellipse(0, 0, 8 * s, 4.4 * s, 0, 0, TAU);
      ctx.fillStyle = alpha(c.s3, 0.5); ctx.fill();
      ctx.strokeStyle = alpha(darken(c.s3, 0.3), 0.7); ctx.lineWidth = 1; ctx.stroke();
      for (const gx of [-3.4, 0, 3.4]) {
        ctx.beginPath(); ctx.arc(gx * s, 0, 1.3 * s, 0, TAU);
        ctx.fillStyle = alpha(darken(c.s3, 0.4), 0.75); ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();

    rr(ctx, cx - rx, cy - ry, rx * 2, ry * 2, 15);
    ctx.strokeStyle = alpha(c.s3, 0.78);
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (pinch > 0.04) {
      // Centrifugal cell plate: fused central plate + Golgi vesicles coalescing outward
      const gr = clamp01(pinch / 0.46);
      const reach = ry * (0.3 + 0.68 * gr);
      const fused = reach * (0.18 + 0.58 * gr);
      ctx.save();
      rr(ctx, cx - 3.5, cy - fused, 7, fused * 2, 3.5);
      ctx.strokeStyle = alpha(c.s3, 0.3);
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.fillStyle = c.s3;
      ctx.fill();
      ctx.strokeStyle = darken(c.s3, 0.42);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      const vr = mulberry32(11);
      for (const sg of [-1, 1]) {
        let yy = fused + 5;
        while (yy < reach) {
          const k = (yy - fused) / Math.max(1, reach - fused);
          const rad = lerp(4.4, 2.3, k);
          const jx = (vr() - 0.5) * 5 * k;
          ctx.beginPath();
          ctx.arc(cx + jx, cy + sg * yy, rad, 0, TAU);
          ctx.fillStyle = alpha(c.s3, lerp(0.95, 0.6, k));
          ctx.fill();
          ctx.strokeStyle = alpha(darken(c.s3, 0.42), 0.8);
          ctx.lineWidth = 1;
          ctx.stroke();
          yy += rad * 2 + 2.6;
        }
        // outward growth chevron
        const ty = cy + sg * (reach + 9);
        ctx.beginPath();
        ctx.moveTo(cx - 5, ty - sg * 4); ctx.lineTo(cx, ty); ctx.lineTo(cx + 5, ty - sg * 4);
        ctx.strokeStyle = alpha(c.s3, 0.85);
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
      ctx.restore();
      if (showLabel) pillBg(ctx, c, 'Cell plate grows outward (Golgi vesicles)', cx, cy + ry + 30, c.s3);
    }
  } else {
    const trace = (inset = 0) => traceBody(ctx, cx, cy, rx, ry, pinch, inset);
    // Soft outer glow
    trace();
    ctx.strokeStyle = alpha(c.s1, 0.1);
    ctx.lineWidth = 14 * s;
    ctx.stroke();
    // Translucent cytoplasm (luminous on dark and light themes)
    trace();
    ctx.fillStyle = alpha(c.bgSurface, 0.55);
    ctx.fill();
    const g = ctx.createRadialGradient(cx - rx * 0.3, cy - ry * 0.35, 4, cx, cy, Math.max(rx, ry) * 1.05);
    g.addColorStop(0, alpha(lighten(c.s1, 0.35), 0.22));
    g.addColorStop(0.65, alpha(c.s1, 0.06));
    g.addColorStop(1, alpha(c.s1, 0.2));
    ctx.fillStyle = g;
    ctx.fill();

    ctx.save();
    trace();
    ctx.clip();
    drawOrganelles(ctx, c, cx, cy, rx, ry, Math.round(rx * 13 + cy), s);
    ctx.restore();

    // Phospholipid double contour
    trace();
    ctx.strokeStyle = c.s1;
    ctx.lineWidth = Math.max(1.6, 2.5 * s);
    ctx.stroke();
    trace(4.5 * s);
    ctx.strokeStyle = alpha(c.s1, 0.4);
    ctx.lineWidth = 1.1;
    ctx.stroke();
    // Specular sheen
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx - 9 * s, ry - 9 * s, 0, Math.PI * 1.08, Math.PI * 1.36);
    ctx.strokeStyle = alpha(lighten(c.s1, 0.6), 0.4);
    ctx.lineWidth = 2.4 * s;
    ctx.lineCap = 'round';
    ctx.stroke();

    if (pinch > 0.04) {
      // Contractile actin ring wrapping the equator
      const hh = ry * (1 - 0.74 * pinch);
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy, 5 + 4 * pinch, hh - 2, 0, 0, TAU);
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = alpha(c.s6, 0.4);
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 5 + 4 * pinch, hh - 2, 0, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5);
      ctx.moveTo(cx + (5 + 4 * pinch) * Math.cos(Math.PI / 2 - 0.5), cy + (hh - 2) * Math.sin(Math.PI / 2 - 0.5));
      ctx.ellipse(cx, cy, 5 + 4 * pinch, hh - 2, 0, Math.PI / 2 - 0.5, Math.PI / 2 + 0.5);
      ctx.strokeStyle = alpha(c.s6, 0.35);
      ctx.lineWidth = 8;
      ctx.stroke();
      for (const sg of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(cx, cy + sg * (hh - 2), 7, 3.2, 0, 0, TAU);
        ctx.fillStyle = c.s6;
        ctx.fill();
        ctx.strokeStyle = darken(c.s6, 0.45);
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.restore();
      if (pinch > 0.2 && showLabel) pillBg(ctx, c, 'Cleavage furrow \u00b7 actin ring', cx, cy + ry + 24, c.s6);
    }
  }

  if (o.nucleus) {
    const nr = Math.min(rx, ry) * 0.62;
    ctx.beginPath();
    ctx.arc(cx, cy, nr, 0, TAU);
    ctx.fillStyle = alpha(c.s4, o.nuclearBreak ? 0.05 : 0.11);
    ctx.fill();
    ctx.save();
    if (o.nuclearBreak) {
      ctx.setLineDash([7, 6]);
      ctx.strokeStyle = alpha(c.s4, 0.6);
      ctx.lineWidth = 1.8;
      ctx.stroke();
    } else {
      ctx.strokeStyle = alpha(c.s4, 0.88);
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, nr - 3.4, 0, TAU);
      ctx.strokeStyle = alpha(c.s4, 0.42);
      ctx.lineWidth = 1;
      ctx.stroke();
      // Nuclear pores
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * TAU;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * (nr - 1.7), cy + Math.sin(a) * (nr - 1.7), 1.5, 0, TAU);
        ctx.fillStyle = c.bgDeep;
        ctx.fill();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Spindle with kinetochore fibers attached directly to centromeres.
 * Animal: golden centriole asters. Plant (anastral): broad acentriolar polar caps.
 */
function drawSpindleWithKinetochores(ctx, c, cx, cy, rx, ry, targets = [], o = {}) {
  const anastral = !!o.anastral;
  const px1 = cx - rx * 0.84, px2 = cx + rx * 0.84;
  const capH = ry * 0.3;
  const poleY = (ty) => (anastral ? cy + clamp((ty - cy) * 0.45, -capH, capH) : cy);
  ctx.save();
  // Polar microtubules spanning pole-to-pole (barrel-shaped when anastral)
  for (const dy of [-0.54, -0.26, 0.26, 0.54]) {
    const yy = poleY(cy + dy * ry);
    ctx.beginPath();
    ctx.moveTo(px1, yy);
    ctx.quadraticCurveTo(cx, cy + dy * ry * 1.05, px2, yy);
    ctx.strokeStyle = alpha(c.accent, 0.24);
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  for (const t of targets) {
    const poleX = t.pole < 0 ? px1 : px2;
    const py = poleY(t.y);
    if (t.jammed) {
      // Glowing syntelic fiber hauling the homologue to the wrong pole
      ctx.beginPath(); ctx.moveTo(poleX, py); ctx.lineTo(t.x, t.y);
      ctx.strokeStyle = alpha(c.s6, 0.3); ctx.lineWidth = 9; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(poleX, py); ctx.lineTo(t.x, t.y);
      ctx.strokeStyle = c.s6; ctx.lineWidth = 3; ctx.stroke();
      // Broken / slack fiber from the correct pole
      const oX = t.pole < 0 ? px2 : px1;
      const oY = poleY(t.y);
      const ex = lerp(oX, t.x, 0.55), ey = lerp(oY, t.y, 0.55);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(oX, oY);
      ctx.quadraticCurveTo((oX + ex) / 2, (oY + ey) / 2 + 22, ex, ey + 10);
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = alpha(c.labelMuted, 0.8);
      ctx.lineWidth = 1.7;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(ex - 5, ey + 5); ctx.lineTo(ex + 5, ey + 15);
      ctx.moveTo(ex + 5, ey + 5); ctx.lineTo(ex - 5, ey + 15);
      ctx.strokeStyle = c.bad;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.moveTo(poleX, py);
      ctx.lineTo(t.x, t.y);
      ctx.strokeStyle = alpha(c.accent, 0.72);
      ctx.lineWidth = 1.9;
      ctx.stroke();
    }
  }
  for (const px of [px1, px2]) {
    if (anastral) {
      ctx.beginPath();
      ctx.ellipse(px, cy, 7, capH + 7, 0, 0, TAU);
      ctx.fillStyle = alpha(c.accent, 0.14);
      ctx.fill();
      ctx.strokeStyle = alpha(c.accent, 0.5);
      ctx.lineWidth = 1.3;
      ctx.stroke();
      for (let k = -3; k <= 3; k++) {
        const yy = cy + (k / 3) * capH;
        ctx.beginPath();
        ctx.arc(px, yy, 1.8, 0, TAU);
        ctx.fillStyle = alpha(c.accent, 0.75);
        ctx.fill();
      }
    } else {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        ctx.beginPath();
        ctx.moveTo(px, cy);
        ctx.lineTo(px + Math.cos(a) * 16, cy + Math.sin(a) * 16);
        ctx.strokeStyle = alpha(c.warning, 0.58);
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(px, cy, 6.5, 0, TAU);
      ctx.fillStyle = c.warning;
      ctx.fill();
      ctx.strokeStyle = darken(c.warning, 0.45);
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawChromatidArm(ctx, c, x, y, h, col, o = {}) {
  const w = o.w ?? Math.max(9, h * 0.22);
  const rot = (o.rot ?? 0) * Math.PI / 180;
  const bend = o.bend ?? 0;
  const locusFrac = o.locusFrac ?? 0.62;
  const ink = darken(col, 0.46);
  const ownTags = !o.tags;
  const tags = o.tags || [];

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);

  const upperH = h * 0.46;
  const lowerH = h * 0.48;
  const line = (x0, y0, x1, y1) => () => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); };

  strokeRod(ctx, line(0, -3, 0, -upperH), col, w);
  const splitT = Math.max(0.25, Math.min(0.85, (locusFrac - 0.5) * 2 + 0.45));
  if (o.swapCol) {
    const sx = bend * splitT, sy = 3 + lowerH * splitT;
    strokeRod(ctx, line(0, 3, sx, sy), col, w);
    strokeRod(ctx, line(sx, sy, bend, 3 + lowerH), o.swapCol, w);
  } else {
    strokeRod(ctx, line(0, 3, bend, 3 + lowerH), col, w);
  }

  ctx.strokeStyle = alpha(ink, 0.4);
  ctx.lineWidth = 1.5;
  for (const by of [-upperH * 0.82, -upperH * 0.3, lowerH * 0.32]) {
    const bx = by > 0 ? bend * (by / lowerH) : 0;
    ctx.beginPath(); ctx.moveTo(bx - w * 0.42, by); ctx.lineTo(bx + w * 0.42, by); ctx.stroke();
  }

  if (o.centromere !== false) {
    ctx.beginPath(); ctx.arc(0, 0, w * 0.46, 0, TAU);
    ctx.fillStyle = c.warning; ctx.fill();
    ctx.strokeStyle = darken(c.warning, 0.45); ctx.lineWidth = 1.5; ctx.stroke();
  }
  if (o.alleles) {
    const r = clamp(w * 0.5, 5.4, 7.2);
    pushTag(ctx, tags, 0, -upperH * 0.58, o.alleles[0], col, r);
    const lt = o.swapCol ? (1 + splitT) / 2 + 0.04 : 0.72;
    pushTag(ctx, tags, bend * lt, 3 + lowerH * lt, o.alleles[1], o.swapCol || col, r);
  }
  ctx.restore();
  if (ownTags) flushTags(ctx, c, tags);
}

function drawDoubledX(ctx, c, x, y, h, col, o = {}) {
  const rot = (o.rot ?? 0) * Math.PI / 180;
  const w = o.w ?? Math.max(8.5, h * 0.2);
  const spread = o.spread ?? 10;
  const tags = [];
  const g = o.gene ?? null;
  // Splay lower arms outward so both ends of the X open (keeps lower allele tags apart)
  const splay = h * 0.48 * 2 * Math.tan(spread * Math.PI / 180);

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  drawChromatidArm(ctx, c, -w * 0.36, 0, h, col, {
    w, rot: -spread, centromere: false, tags,
    swapCol: o.swapSide === 'left' ? o.swapCol : null,
    locusFrac: o.locusFrac, bend: o.bendLeft ?? -splay,
    alleles: allelesFor(g, o.swapSide === 'left' && !!o.swapCol),
  });
  drawChromatidArm(ctx, c, w * 0.36, 0, h, col, {
    w, rot: spread, centromere: false, tags,
    swapCol: o.swapSide === 'right' ? o.swapCol : null,
    locusFrac: o.locusFrac, bend: o.bendRight ?? splay,
    alleles: allelesFor(g, o.swapSide === 'right' && !!o.swapCol),
  });
  ctx.beginPath(); ctx.arc(0, 0, w * 0.54, 0, TAU);
  ctx.fillStyle = o.jammed ? c.bad : c.warning; ctx.fill();
  ctx.strokeStyle = darken(o.jammed ? c.bad : c.warning, 0.48); ctx.lineWidth = 1.8; ctx.stroke();
  ctx.restore();
  flushTags(ctx, c, tags);
}

/** Single anaphase chromatid dragged by its centromere: arms trail in a V (`<` when dir=-1, `>` when dir=+1). */
function drawAnaphaseV(ctx, c, x, y, h, col, dir, o = {}) {
  const w = o.w ?? Math.max(8, h * 0.2);
  const L = h * 0.52;
  const sp = o.splay ?? 0.55;
  const tx = -dir;
  const ex = x + tx * L * Math.cos(sp);
  const dyA = L * Math.sin(sp);
  const ctrl = (sg) => [x + tx * L * Math.cos(sp) * 0.58, y + sg * dyA * 0.22];
  const tags = [];
  const quad = (sg) => () => {
    const [qx, qy] = ctrl(sg);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(qx, qy, ex, y + sg * dyA);
  };
  const qPt = (sg, t) => {
    const [qx, qy] = ctrl(sg);
    const u = 1 - t;
    return [u * u * x + 2 * u * t * qx + t * t * ex, u * u * y + 2 * u * t * qy + t * t * (y + sg * dyA)];
  };
  strokeRod(ctx, quad(-1), col, w);
  strokeRod(ctx, quad(1), col, w);
  const ts = 0.55;
  if (o.swapCol) {
    const [qx, qy] = ctrl(1);
    const [sx, sy] = qPt(1, ts);
    const scx = lerp(qx, ex, ts), scy = lerp(qy, y + dyA, ts);
    strokeRod(ctx, () => { ctx.beginPath(); ctx.moveTo(sx, sy); ctx.quadraticCurveTo(scx, scy, ex, y + dyA); }, o.swapCol, w);
  }
  ctx.beginPath(); ctx.arc(x, y, w * 0.52, 0, TAU);
  ctx.fillStyle = o.jammed ? c.bad : c.warning; ctx.fill();
  ctx.strokeStyle = darken(o.jammed ? c.bad : c.warning, 0.45); ctx.lineWidth = 1.5; ctx.stroke();
  if (o.alleles) {
    const r = clamp(w * 0.5, 5.4, 7);
    const [ux, uy] = qPt(-1, 0.66);
    const [lx, ly] = qPt(1, o.swapCol ? 0.82 : 0.66);
    pushTag(ctx, tags, ux, uy, o.alleles[0], col, r);
    pushTag(ctx, tags, lx, ly, o.alleles[1], o.swapCol || col, r);
    flushTags(ctx, c, tags);
  }
}

/** Prophase I synapsed Pair 0 with genuine Bezier X-chiasma between inner non-sister chromatids. */
function drawSynapsedPair(ctx, c, cx, bY, bH, chY, swap, colA, colB) {
  const w = 14;
  const upH = bH * 0.46;
  const lowEnd = Math.max(bY + 3 + bH * 0.48, chY + 22);
  const hA = cx - 34, hB = cx + 34, off = 9;
  const xi = { A: hA + off, B: hB - off };
  const tags = [];
  const r = 6.6;
  const straight = (xx) => () => { ctx.beginPath(); ctx.moveTo(xx, bY - upH); ctx.lineTo(xx, lowEnd); };
  // Outer sisters
  strokeRod(ctx, straight(hA - off), colA, w);
  strokeRod(ctx, straight(hB + off), colB, w);
  const upper = (xx) => () => { ctx.beginPath(); ctx.moveTo(xx, bY - upH); ctx.lineTo(xx, bY + 3); };
  const innerPath = (from, to, sgn) => () => {
    ctx.beginPath();
    ctx.moveTo(from, bY - upH);
    ctx.lineTo(from, bY + 3);
    if (swap) {
      ctx.bezierCurveTo(from, chY - 16, cx - sgn * 9, chY - 9, cx, chY);
      ctx.bezierCurveTo(cx + sgn * 9, chY + 9, to, chY + 10, to, lowEnd);
    } else {
      ctx.bezierCurveTo(from, chY - 14, cx - sgn * 8, chY - 6, cx - sgn * 8, chY);
      ctx.bezierCurveTo(cx - sgn * 8, chY + 6, from, chY + 8, from, lowEnd);
    }
  };
  strokeRod(ctx, upper(xi.B), colB, w);
  strokeRod(ctx, innerPath(xi.B, xi.A, -1), colB, w);
  strokeRod(ctx, upper(xi.A), colA, w);
  strokeRod(ctx, innerPath(xi.A, xi.B, 1), colA, w);
  // Centromeres bridging sisters
  for (const [hx, col] of [[hA, colA], [hB, colB]]) {
    rr(ctx, hx - off - 6, bY - 6, off * 2 + 12, 12, 6);
    ctx.fillStyle = c.warning; ctx.fill();
    ctx.strokeStyle = darken(c.warning, 0.45); ctx.lineWidth = 1.5; ctx.stroke();
    ctx.beginPath(); ctx.arc(hx, bY, 2.2, 0, TAU);
    ctx.fillStyle = darken(col, 0.3); ctx.fill();
  }
  const upY = bY - upH * 0.6;
  const loY = lowEnd - 8;
  pushTag(ctx, tags, hA - off, upY, 'A', colA, r);
  pushTag(ctx, tags, xi.A, upY, 'A', colA, r);
  pushTag(ctx, tags, xi.B, upY, 'a', colB, r);
  pushTag(ctx, tags, hB + off, upY, 'a', colB, r);
  pushTag(ctx, tags, hA - off, loY, 'B', colA, r);
  pushTag(ctx, tags, xi.A, loY, swap ? 'b' : 'B', swap ? colB : colA, r);
  pushTag(ctx, tags, xi.B, loY, swap ? 'B' : 'b', swap ? colA : colB, r);
  pushTag(ctx, tags, hB + off, loY, 'b', colB, r);
  flushTags(ctx, c, tags);
}

/**
 * Full-stage 640x385 living cell division renderer with smooth phase tweening
 * `animT` (0..1) so chromosomes physically glide, stretch spindles, and pinch!
 * Returns { chiasmaHandle, jamTarget }.
 */
export function drawCellDivStage(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const rx = Math.min(w * 0.43, 256);
  const ry = Math.min(h * 0.43, 162);
  const ph = spec.phase;
  const e = inOutSine(clamp01(o.animT ?? 1));
  const p0a = pairColor(c, 0, 0), p0b = pairColor(c, 0, 1);
  const p1a = pairColor(c, 1, 0), p1b = pairColor(c, 1, 1);
  const co = spec.crossingOver || { locusFrac: 0.62 };
  const pulse = 0.5 + 0.5 * Math.sin((o.t ?? 0) * 5);
  const anastral = spec.cellType === 'plant';
  let chiasmaHandle = null;
  let jamTarget = null;

  if (spec.cellCount === 1) {
    const pinch = (ph === 'A' || ph === 'A1') ? lerp(0.04, 0.48, e) : 0;
    const showNuc = ph === 'G1' || ph === 'S' || ph === 'P' || ph === 'P1';
    const nucBreak = ph === 'P' || ph === 'P1';
    drawLivingCell(ctx, c, cx, cy, rx, ry, { cellType: spec.cellType, pinch, nucleus: showNuc, nuclearBreak: nucBreak });

    if (ph === 'G1') {
      drawChromatidArm(ctx, c, cx - 54, cy - 30, 68, p0a, { rot: -14, alleles: allelesFor(0, false) });
      drawChromatidArm(ctx, c, cx + 54, cy - 26, 68, p0b, { rot: 16, alleles: allelesFor(1, false) });
      drawChromatidArm(ctx, c, cx - 38, cy + 42, 52, p1a, { rot: 18 });
      drawChromatidArm(ctx, c, cx + 42, cy + 38, 52, p1b, { rot: -16 });
    } else if (ph === 'S' || ph === 'P') {
      const sp = lerp(0, 10, e);
      drawDoubledX(ctx, c, cx - 58, cy - 30, 72, p0a, { rot: -8, spread: sp, gene: 0 });
      drawDoubledX(ctx, c, cx + 58, cy - 26, 72, p0b, { rot: 10, spread: sp, gene: 1 });
      drawDoubledX(ctx, c, cx - 42, cy + 44, 54, p1a, { rot: 12, spread: sp });
      drawDoubledX(ctx, c, cx + 46, cy + 40, 54, p1b, { rot: -12, spread: sp });
    } else if (ph === 'M') {
      const ys = [-86, -30, 30, 84];
      const cols = [p0a, p0b, p1a, p1b];
      const hs = [58, 58, 44, 44];
      const kTargets = [];
      ys.forEach((dy) => { kTargets.push({ x: cx, y: cy + dy, pole: -1 }, { x: cx, y: cy + dy, pole: 1 }); });
      drawSpindleWithKinetochores(ctx, c, cx, cy, rx, ry, kTargets, { anastral });
      ys.forEach((dy, i) => {
        const dx = lerp((i % 2 ? 34 : -34), 0, e);
        drawDoubledX(ctx, c, cx + dx, cy + dy, hs[i], cols[i], { rot: 90, spread: 12, gene: i < 2 ? i : null });
      });
    } else if (ph === 'A') {
      const ys = [-80, -28, 28, 80];
      const cols = [p0a, p0b, p1a, p1b];
      const hs = [52, 52, 40, 40];
      const pull = lerp(12, 114, e);
      const splay = lerp(0.22, 0.62, e);
      const kTargets = [];
      ys.forEach((dy) => {
        kTargets.push({ x: cx - pull, y: cy + dy, pole: -1 }, { x: cx + pull, y: cy + dy, pole: 1 });
      });
      drawSpindleWithKinetochores(ctx, c, cx, cy, rx, ry, kTargets, { anastral });
      ys.forEach((dy, i) => {
        const al = i < 2 ? allelesFor(i, false) : null;
        drawAnaphaseV(ctx, c, cx - pull, cy + dy, hs[i], cols[i], -1, { splay, alleles: al });
        drawAnaphaseV(ctx, c, cx + pull, cy + dy, hs[i], cols[i], 1, { splay, alleles: al });
      });
    } else if (ph === 'P1') {
      const bY = cy - 42;
      const bH = 108;
      const swap = spec.hasRecomb;
      const tFrac = Math.max(0.25, Math.min(0.85, (co.locusFrac - 0.5) * 2 + 0.45));
      const chY = bY + 5 + (bH * 0.48) * tFrac;
      drawSynapsedPair(ctx, c, cx, bY, bH, chY, swap, p0a, p0b);
      drawDoubledX(ctx, c, cx - 26, cy + 70, 58, p1a, { spread: 8 });
      drawDoubledX(ctx, c, cx + 26, cy + 70, 58, p1b, { spread: 8 });

      // Recombination nodule ring at the chiasma
      const nodeCol = swap ? c.good : c.warning;
      ctx.save();
      ctx.beginPath(); ctx.arc(cx, chY, 18 + 3 * pulse, 0, TAU);
      ctx.fillStyle = alpha(nodeCol, 0.2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx, chY, 12, 0, TAU);
      if (!swap) ctx.setLineDash([4, 3]);
      ctx.strokeStyle = nodeCol; ctx.lineWidth = 2.6; ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(cx, chY, 4.2, 0, TAU);
      ctx.fillStyle = nodeCol; ctx.fill();
      ctx.strokeStyle = c.bgDeep; ctx.lineWidth = 1.4; ctx.stroke();
      // Leader to cue pill
      ctx.beginPath(); ctx.moveTo(cx + 22, chY); ctx.lineTo(cx + 84, chY);
      ctx.strokeStyle = alpha(nodeCol, 0.8); ctx.lineWidth = 1.6; ctx.stroke();
      ctx.restore();
      pillBg(ctx, c, swap ? 'Chiasma swapped!' : 'Drag the chiasma \u2195', cx + 152, chY, nodeCol);
      chiasmaHandle = { x: cx, y: chY, r: 28, bY, bH };
    } else if (ph === 'M1') {
      const swap = spec.hasRecomb;
      const jammed = spec.aberration === 'nondisjunction-m1';
      const kTargets = [
        { x: cx - 28, y: cy - 46, pole: -1 },
        { x: cx + 28, y: cy - 46, pole: jammed ? -1 : 1, jammed },
        { x: cx - 26, y: cy + 50, pole: -1 },
        { x: cx + 26, y: cy + 50, pole: 1 },
      ];
      drawSpindleWithKinetochores(ctx, c, cx, cy, rx, ry, kTargets, { anastral });
      drawDoubledX(ctx, c, cx - 28, cy - 46, 72, p0a, { swapSide: swap ? 'right' : null, swapCol: p0b, locusFrac: co.locusFrac, gene: 0 });
      drawDoubledX(ctx, c, cx + 28, cy - 46, 72, p0b, { swapSide: swap ? 'left' : null, swapCol: p0a, locusFrac: co.locusFrac, jammed, gene: 1 });
      drawDoubledX(ctx, c, cx - 26, cy + 50, 54, p1a);
      drawDoubledX(ctx, c, cx + 26, cy + 50, 54, p1b);

      if (o.allowJam) {
        ctx.save();
        ctx.beginPath(); ctx.arc(cx + 28, cy - 46, 24 + 2.5 * pulse, 0, TAU);
        ctx.strokeStyle = jammed ? c.s6 : c.warning;
        ctx.lineWidth = 2.6;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
        ctx.restore();
        pillBg(ctx, c, jammed ? 'Kinetochore JAMMED to left pole!' : 'Tap homologue to jam spindle', cx, y + 20, jammed ? c.s6 : c.warning);
        jamTarget = { x: cx + 28, y: cy - 46, r: 34 };
      }
    } else if (ph === 'A1') {
      const swap = spec.hasRecomb;
      const nd1 = spec.aberration === 'nondisjunction-m1';
      const pull = lerp(28, 118, e);
      const xRightTop = nd1 ? lerp(28, -76, e) : pull;
      const kTargets = [
        { x: cx - pull, y: cy - 44, pole: -1 },
        { x: cx + xRightTop, y: cy - 44, pole: nd1 ? -1 : 1, jammed: nd1 },
        { x: cx - pull, y: cy + 48, pole: -1 },
        { x: cx + pull, y: cy + 48, pole: 1 },
      ];
      drawSpindleWithKinetochores(ctx, c, cx, cy, rx, ry, kTargets, { anastral });
      drawDoubledX(ctx, c, cx - pull, cy - 44, 68, p0a, { swapSide: swap ? 'right' : null, swapCol: p0b, locusFrac: co.locusFrac, gene: 0 });
      drawDoubledX(ctx, c, cx + xRightTop, cy - 44, 68, p0b, { swapSide: swap ? 'left' : null, swapCol: p0a, locusFrac: co.locusFrac, jammed: nd1, gene: 1 });
      drawDoubledX(ctx, c, cx - pull, cy + 48, 52, p1a);
      drawDoubledX(ctx, c, cx + pull, cy + 48, 52, p1b);
      if (nd1) pillBg(ctx, c, 'Both homologues pulled to left pole (n+1 vs n-1)', cx, y + 20, c.s6);
    }
  } else if (spec.cellCount === 2) {
    const rX = Math.min(w * 0.23, 134);
    const rY = Math.min(h * 0.39, 144);
    const sep = lerp(rX * 0.65, rX + 20, e);
    const c1x = cx - sep, c2x = cx + sep;
    const isMitT = spec.mode === 'mitosis';
    const pinch = ph === 'A2' ? lerp(0.04, 0.38, e) : 0;
    const showNuc = ph === 'T' || ph === 'T1' || ph === 'P2';
    drawLivingCell(ctx, c, c1x, cy, rX, rY, { cellType: spec.cellType, pinch, nucleus: showNuc, label: false });
    drawLivingCell(ctx, c, c2x, cy, rX, rY, { cellType: spec.cellType, pinch, nucleus: showNuc, label: false });

    if (isMitT) {
      for (const tx of [c1x, c2x]) {
        drawChromatidArm(ctx, c, tx - 30, cy - 28, 52, p0a, { alleles: allelesFor(0, false) });
        drawChromatidArm(ctx, c, tx + 30, cy - 28, 52, p0b, { alleles: allelesFor(1, false) });
        drawChromatidArm(ctx, c, tx - 22, cy + 32, 40, p1a);
        drawChromatidArm(ctx, c, tx + 22, cy + 32, 40, p1b);
      }
    } else {
      const swap = spec.hasRecomb;
      const nd1 = spec.aberration === 'nondisjunction-m1';
      if (ph === 'A2') {
        const pull = lerp(12, 48, e);
        const splay = lerp(0.22, 0.6, e);
        const nd2 = spec.aberration === 'nondisjunction-m2';
        drawSpindleWithKinetochores(ctx, c, c1x, cy, rX, rY, [
          { x: c1x - pull, y: cy - 30, pole: -1 }, { x: c1x + pull, y: cy - 30, pole: 1 },
          { x: c1x - pull, y: cy + 32, pole: -1 }, { x: c1x + pull, y: cy + 32, pole: 1 },
        ], { anastral });
        drawSpindleWithKinetochores(ctx, c, c2x, cy, rX, rY, [
          { x: c2x - pull, y: cy - 30, pole: -1 }, { x: nd2 ? c2x - pull * 0.4 : c2x + pull, y: cy - 30, pole: nd2 ? -1 : 1, jammed: nd2 },
          { x: c2x - pull, y: cy + 32, pole: -1 }, { x: c2x + pull, y: cy + 32, pole: 1 },
        ], { anastral });
        drawAnaphaseV(ctx, c, c1x - pull, cy - 30, 46, p0a, -1, { splay, alleles: allelesFor(0, false) });
        drawAnaphaseV(ctx, c, c1x + pull, cy - 30, 46, p0a, 1, { splay, swapCol: swap ? p0b : null, alleles: allelesFor(0, swap) });
        drawAnaphaseV(ctx, c, c1x - pull, cy + 32, 36, p1a, -1, { splay });
        drawAnaphaseV(ctx, c, c1x + pull, cy + 32, 36, p1a, 1, { splay });

        drawAnaphaseV(ctx, c, c2x - pull, cy - 30, 46, p0b, -1, { splay, swapCol: swap ? p0a : null, alleles: allelesFor(1, swap) });
        drawAnaphaseV(ctx, c, nd2 ? c2x - pull * 0.4 : c2x + pull, cy - 30, 46, p0b, nd2 ? -1 : 1, { splay, alleles: allelesFor(1, false), jammed: nd2 });
        drawAnaphaseV(ctx, c, c2x - pull, cy + 32, 36, p1b, -1, { splay });
        drawAnaphaseV(ctx, c, c2x + pull, cy + 32, 36, p1b, 1, { splay });
      } else {
        drawDoubledX(ctx, c, c1x - (nd1 ? 22 : 0), cy - 30, 56, p0a, { swapSide: swap ? 'right' : null, swapCol: p0b, locusFrac: co.locusFrac, gene: 0 });
        if (nd1) drawDoubledX(ctx, c, c1x + 24, cy - 30, 56, p0b, { swapSide: swap ? 'left' : null, swapCol: p0a, locusFrac: co.locusFrac, gene: 1 });
        else drawDoubledX(ctx, c, c2x, cy - 30, 56, p0b, { swapSide: swap ? 'left' : null, swapCol: p0a, locusFrac: co.locusFrac, gene: 1 });
        drawDoubledX(ctx, c, c1x, cy + 36, 44, p1a);
        drawDoubledX(ctx, c, c2x, cy + 36, 44, p1b);
      }
    }
  } else {
    // 4 haploid gametes: balanced round daughter cells with reforming nuclei + allele genotypes
    const rX = Math.min(w * 0.115, 68);
    const rY = Math.min(h * 0.2, 72);
    const gy = cy - 8;
    const xs = [cx - w * 0.36, cx - w * 0.12, cx + w * 0.12, cx + w * 0.36];
    const swap = spec.hasRecomb;
    const nd1 = spec.aberration === 'nondisjunction-m1';
    const nd2 = spec.aberration === 'nondisjunction-m2';
    const A0 = { col: p0a, sw: null, al: ['A', 'B'] };
    const A0r = { col: p0a, sw: p0b, al: ['A', 'b'] };
    const B0 = { col: p0b, sw: null, al: ['a', 'b'] };
    const B0r = { col: p0b, sw: p0a, al: ['a', 'B'] };
    const Q1 = { col: p1a, sw: null, al: null };
    const Q2 = { col: p1b, sw: null, al: null };
    const dp = spec.daughterPloidies;
    const gametes = [
      { label: dp[0], tag: 'Parental', rods: [A0, ...(nd1 ? [B0] : []), Q1] },
      { label: dp[1], tag: swap ? 'Recomb.' : 'Parental', rods: [swap ? A0r : A0, ...(nd1 ? [B0] : []), Q1] },
      { label: dp[2], tag: swap ? 'Recomb.' : 'Parental', rods: [...(nd1 ? [] : [swap ? B0r : B0]), ...(nd2 ? [B0] : []), Q2] },
      { label: dp[3], tag: 'Parental', rods: [...(nd1 || nd2 ? [] : [B0]), Q2] },
    ];

    xs.forEach((gx, idx) => {
      const gm = gametes[idx];
      const bad = gm.label !== 'n';
      drawLivingCell(ctx, c, gx, gy, rX, rY, { cellType: spec.cellType, nucleus: true, label: false });
      gm.rods.forEach((rod, rIdx) => {
        const dx = (rIdx - (gm.rods.length - 1) / 2) * 22;
        drawChromatidArm(ctx, c, gx + dx, gy - 2, 50, rod.col, {
          swapCol: rod.sw, locusFrac: co.locusFrac, alleles: rod.al, w: 11,
        });
      });
      const alRods = gm.rods.filter((r) => r.al);
      const geno = alRods.length
        ? alRods.map((r) => r.al[0]).join('') + alRods.map((r) => r.al[1]).join('')
        : 'no A/B';
      pill(ctx, c, geno, gx, gy - rY - 20, { variant: 'outline', tone: c.stroke, size: 15, display: true });
      const bg = bad ? c.s6 : gm.tag === 'Recomb.' ? c.good : c.accent;
      pillBg(ctx, c, `${gm.label} ${bad ? 'Aneuploid' : gm.tag}`, gx, gy + rY + 26, bg);
    });
  }

  return { chiasmaHandle, jamTarget };
}

/** Backwards-compatible alias kept for unit tests. */
export function drawLifeCycleRing() { return null; }
