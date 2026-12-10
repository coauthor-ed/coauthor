/**
 * SimChemLab - High-school chemistry & biotechnology benchtop apparatus for Canvas2D
 * SimScene lessons. Composes on SimGlass.js and SimLook.js using the chunky rounded
 * Quill material grammar (flat fill + cushion shade + top-left gloss + dark rim).
 *
 * Heating & Mounting:
 *   drawBurner(ctx, c, x, y, o)          Bunsen burner, animated blue/yellow flame
 *   drawRetortStand(ctx, c, x, y, h, o)  base, vertical rod, bossheads, clamps, ring
 *   drawWireGauzeTripod(ctx, c, x, y, w) splayed tripod + wire gauze + ceramic centre
 *
 * Glassware & Flow:
 *   drawCorkTube(ctx, c, g, o)           rubber/cork bung + delivery tube(s) + collector
 *   drawLiebigCondenser(ctx, c, x0, y0, x1, y1, o)  outer jacket + counter-current flow(t)
 *   drawBurette(ctx, c, x, y, h, o)      graduated cylinder + meniscus + stopcock + drops(t)
 *   drawThermometer(ctx, c, x, y, h, o)  capillary bulb + mercury/alcohol column + pill
 *   drawManometer(ctx, c, x, y, o)       U-tube pressure deltaH + gas bulb
 *   drawCalorimeter(ctx, c, x, y, w, h, o) insulated jacket + copper cup + stirrer + coil
 *   drawOsmometer(ctx, c, x, y, w, h, o) beaker + thistle funnel + SPM + rising column
 *
 * Analytical, Microbiology & Bioprocess:
 *   drawTlcPlate(ctx, c, x, y, w, h, o)       chromatogram + solvent front + live Rf caliper
 *   drawChromatoColumn(ctx, c, x, y, w, h, o) gravity-fed column chromatography + stopcock + flask
 *   drawDischargeTube(ctx, c, x, y, w, h, o)  cathode/canal-ray glass discharge tube + deflection plates
 *   drawPetriDish(ctx, c, x, y, r, o)         streak / pour / spread / disc-diffusion zones
 *   drawMicroplate96(ctx, c, x, y, w, h, o) + microplateHit(x, y, w, h, px, py)  8x12 ELISA
 *   paintSpunTube(ctx, c, x, y, w, h, o)      stratified spun sample tube with meniscus & screw cap
 *   drawCentrifuge(ctx, c, x, y, r, o)        Quill centrifuge chassis/rotor + stratified spun-tube inset
 *   drawPressureFilter(ctx, c, x, y, w, h, o) MF/UF/NF/RO membrane pores + solute cutoff
 *   drawReactionState(ctx, c, g, o)           effervescence bubbles, precipitate, fumes, pH tint
 *
 * ASCII only. Zero hardcoded hex/rgb colours; deterministic mulberry32 PRNG only.
 */
import {
  alpha, mix, lighten, darken, rr, stadium, ellipse, pill, font, drawShadow,
  mulberry32, clamp, clamp01, lerp, inkOn, luma,
} from './SimLook.js';
import { lookOf } from './lookProfile.js';
import {
  glassBox, glassPath, drawGlass, drawGlassLiquid, drawGlassFront,
  drawGlassBand, drawGlassPipe, drawGlassPipeFront, wallsAt,
} from './SimGlass.js';

const TAU = Math.PI * 2;
const toneOf = (c, t, fb) => {
  if (t == null) return fb ?? c.accent;
  if (typeof t === 'number') return c['s' + (((Math.max(1, t | 0) - 1) % 8) + 1)] ?? fb ?? c.accent;
  return c[t] ?? t;
};
const metalCol = (c) => mix(c.labelMuted, c.bgSurface, 0.3);
const darkMetal = (c) => darken(metalCol(c), 0.32);
const rubberCol = (c) => darken(c.stroke, 0.42);
const corkCol = (c) => mix(c.gold, c.waste, 0.42);

/** Chunky Quill solid rect: optional lip, flat fill, cushion shade, top-left gloss, dark rim. */
function solidRect(ctx, x, y, w, h, r, col, o = {}) {
  const L = lookOf();
  const rad = r * L.radius;
  if (o.lip && L.lip > 0) {
    rr(ctx, x, y + o.lip * L.lip, w, h, rad);
    ctx.fillStyle = darken(col, 0.38);
    ctx.fill();
  }
  rr(ctx, x, y, w, h, rad);
  ctx.fillStyle = col;
  ctx.fill();
  ctx.save();
  rr(ctx, x, y, w, h, rad);
  ctx.clip();
  ctx.fillStyle = darken(col, 0.22);
  if (o.shade === 'right') ctx.fillRect(x + w * 0.68, y - 1, w * 0.35, h + 2);
  else ctx.fillRect(x - 1, y + h * 0.64, w + 2, h * 0.4);
  if (L.gloss > 0) {
    ctx.fillStyle = alpha(lighten(col, 0.48), 0.8 * L.gloss);
    if (o.shade === 'right') ctx.fillRect(x + 2, y + 2, Math.max(2, w * 0.16), h - 4);
    else ctx.fillRect(x + 2, y + 2, w - 4, Math.min(4.5, Math.max(2, h * 0.18)));
  }
  ctx.restore();
  rr(ctx, x, y, w, h, rad);
  ctx.strokeStyle = o.rim ?? darken(col, 0.36);
  ctx.lineWidth = (o.lw ?? 2.2) * L.rim;
  ctx.stroke();
}

// -- 1. Heating & Mounting -------------------------------------------------------

/**
 * Bunsen burner resting on bench at (x, y) bottom centre.
 * o: { flame = 0.75 (0..1), airHole = 'open' (blue) | 'closed' (yellow), t = 0, h = 76 }
 */
export function drawBurner(ctx, c, x, y, o = {}) {
  const h = o.h ?? 76;
  const flame = clamp01(o.flame ?? 0.75);
  const open = (o.airHole ?? 'open') === 'open';
  const t = o.t ?? 0;
  const met = metalCol(c);
  const L = lookOf();
  const baseW = h * 0.72, baseH = Math.max(10, h * 0.16);
  const tubeW = Math.max(11, h * 0.17), tubeH = h - baseH;
  const nozzleY = y - h;

  ctx.save();
  drawShadow(ctx, c, x, y + 2, baseW * 0.56, 5);
  // Gas inlet side hose barb
  solidRect(ctx, x + tubeW * 0.4, y - baseH - 13, 18, 7, 3, darken(met, 0.12), { lw: 1.6 });
  // Vertical chimney barrel
  solidRect(ctx, x - tubeW / 2, nozzleY, tubeW, tubeH + 2, 3, met, { shade: 'right', lw: 2 });
  // Rotating air collar + air hole slot
  const colY = y - baseH - 17;
  solidRect(ctx, x - tubeW / 2 - 2.5, colY, tubeW + 5, 13, 3, darken(met, 0.14), { shade: 'right', lw: 1.8 });
  ctx.beginPath();
  ctx.arc(x, colY + 6.5, open ? 3.4 : 1.4, 0, TAU);
  ctx.fillStyle = open ? darken(c.bgDeep, 0.4) : darken(met, 0.28);
  ctx.fill();
  // Heavy stepped base
  solidRect(ctx, x - baseW * 0.34, y - baseH - 4, baseW * 0.68, 7, 3, darken(met, 0.08), { lw: 1.8 });
  solidRect(ctx, x - baseW / 2, y - baseH, baseW, baseH, 5, darken(met, 0.16), { lip: 3, lw: 2.2 });

  // Animated Bunsen flame
  let flameTipY = nozzleY;
  if (flame > 0.02) {
    const fH = (open ? 42 : 52) * (0.45 + 0.55 * flame) * (1 + 0.05 * Math.sin(t * 14));
    const fW = tubeW * (open ? 0.65 : 0.82);
    const sway = Math.sin(t * 11.3) * (open ? 1.5 : 3.2) * flame;
    flameTipY = nozzleY - fH;
    const outerCol = open ? c.s1 : c.flame;
    const innerCol = open ? lighten(c.s7, 0.38) : c.warning;
    // Soft radial light emitter halo (glow allowed for flames)
    const gg = ctx.createRadialGradient(x + sway * 0.3, nozzleY - fH * 0.45, 2, x, nozzleY - fH * 0.4, fH * 0.85);
    gg.addColorStop(0, alpha(outerCol, open ? 0.35 : 0.42));
    gg.addColorStop(1, alpha(outerCol, 0));
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.arc(x, nozzleY - fH * 0.4, fH * 0.85, 0, TAU);
    ctx.fill();
    // Outer cone
    ctx.beginPath();
    ctx.moveTo(x - fW, nozzleY);
    ctx.quadraticCurveTo(x - fW * 1.05, nozzleY - fH * 0.45, x + sway, flameTipY);
    ctx.quadraticCurveTo(x + fW * 1.05, nozzleY - fH * 0.45, x + fW, nozzleY);
    ctx.closePath();
    ctx.fillStyle = alpha(outerCol, open ? 0.78 : 0.9);
    ctx.fill();
    // Bright inner cone
    const iH = fH * (open ? 0.52 : 0.56);
    const iW = fW * 0.54;
    ctx.beginPath();
    ctx.moveTo(x - iW, nozzleY);
    ctx.quadraticCurveTo(x - iW * 0.9, nozzleY - iH * 0.45, x + sway * 0.45, nozzleY - iH);
    ctx.quadraticCurveTo(x + iW * 0.9, nozzleY - iH * 0.45, x + iW, nozzleY);
    ctx.closePath();
    ctx.fillStyle = alpha(innerCol, 0.94);
    ctx.fill();
    if (L.rim > 0) {
      ctx.strokeStyle = alpha(lighten(innerCol, 0.3), 0.5);
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
  ctx.restore();
  return { x, y, nozzleY, flameTipY };
}

/**
 * Retort stand with weighted base, vertical rod, bossheads, clamps and optional ring.
 * (x, y) is the rod foot on the bench; h is rod height upward.
 * o: { baseW = 104, dir = 1 (clamp side +1 right / -1 left), clampYs = [], clampLen = 64, ringY, ringW = 60 }
 */
export function drawRetortStand(ctx, c, x, y, h, o = {}) {
  const dir = o.dir ?? 1;
  const baseW = o.baseW ?? 104;
  const clampLen = o.clampLen ?? 64;
  const met = metalCol(c);
  const baseCol = darken(met, 0.25);
  const topY = y - h;
  const baseX = dir > 0 ? x - 18 : x - baseW + 18;

  ctx.save();
  drawShadow(ctx, c, baseX + baseW / 2, y + 3, baseW * 0.52, 5);
  // Vertical steel rod
  solidRect(ctx, x - 4, topY, 8, h - 4, 3, lighten(met, 0.1), { shade: 'right', lw: 1.8 });
  // Weighted base plate
  solidRect(ctx, baseX, y - 12, baseW, 12, 4, baseCol, { lip: 3.5, lw: 2.2 });

  const clamps = [];
  for (const cy of o.clampYs ?? []) {
    const cx = x + dir * clampLen;
    // Clamp arm rod
    const armX = dir > 0 ? x + 4 : cx;
    solidRect(ctx, armX, cy - 3.5, clampLen - 4, 7, 3, met, { lw: 1.6 });
    // Bosshead clamp block + thumbscrew
    solidRect(ctx, x - 9, cy - 9, 18, 18, 4, darken(met, 0.2), { lw: 1.8 });
    solidRect(ctx, x - dir * 15 - (dir > 0 ? 4 : -4), cy - 4, 8, 8, 3, c.accent, { lw: 1.5 });
    // Rubber-padded curved jaws around target centre cx
    ctx.strokeStyle = rubberCol(c);
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, 11, dir > 0 ? Math.PI * 0.65 : -Math.PI * 0.35, dir > 0 ? Math.PI * 1.35 : Math.PI * 0.35);
    ctx.stroke();
    clamps.push({ x: cx, y: cy });
  }

  if (o.ringY != null) {
    const ry = o.ringY;
    const rw = o.ringW ?? 60;
    const rx = x + dir * clampLen;
    const armX = dir > 0 ? x + 4 : rx - rw / 2;
    solidRect(ctx, armX, ry - 3, Math.abs(rx - x) - rw / 2 + 6, 6, 2, met, { lw: 1.5 });
    solidRect(ctx, x - 8, ry - 8, 16, 16, 3, darken(met, 0.2), { lw: 1.6 });
    solidRect(ctx, rx - rw / 2, ry - 4, rw, 8, 4, darken(met, 0.14), { lw: 1.8 });
  }
  ctx.restore();
  return { rodX: x, baseY: y, topY, clamps };
}

/**
 * Tripod stand with wire gauze mat and ceramic heat diffuser centre.
 * (x, y) is the top-centre supporting surface; w is top ring width.
 * o: { h = 84, ceramic = true }
 */
export function drawWireGauzeTripod(ctx, c, x, y, w, o = {}) {
  const h = o.h ?? 84;
  const met = darkMetal(c);
  const L = lookOf();
  const baseY = y + h;
  const spread = w * 0.62;

  ctx.save();
  drawShadow(ctx, c, x, baseY + 2, spread * 0.95, 5);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Back middle leg (slightly muted)
  ctx.strokeStyle = darken(met, 0.18);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(x, y + 6);
  ctx.lineTo(x + 4, baseY - 3);
  ctx.stroke();
  // Front left and right splayed legs
  for (const s of [-1, 1]) {
    ctx.strokeStyle = darken(met, 0.35);
    ctx.lineWidth = 7.5;
    ctx.beginPath();
    ctx.moveTo(x + s * w * 0.42, y + 5);
    ctx.lineTo(x + s * spread, baseY);
    ctx.stroke();
    ctx.strokeStyle = met;
    ctx.lineWidth = 4.2;
    ctx.stroke();
  }
  // Top metal ring bar
  solidRect(ctx, x - w / 2, y, w, 9, 4, metalCol(c), { lw: 2 });
  // Wire gauze square overhang + crosshatch mesh
  const gw = w + 14;
  solidRect(ctx, x - gw / 2, y - 5, gw, 6, 2.5, lighten(metalCol(c), 0.15), { lw: 1.6 });
  ctx.strokeStyle = alpha(darken(met, 0.25), 0.65);
  ctx.lineWidth = 1;
  for (let gx = x - gw / 2 + 5; gx < x + gw / 2 - 3; gx += 6) {
    ctx.beginPath();
    ctx.moveTo(gx, y - 4);
    ctx.lineTo(gx, y + 1);
    ctx.stroke();
  }
  // Ceramic diffuser pad in the centre
  if (o.ceramic !== false) {
    rr(ctx, x - w * 0.26, y - 6.5, w * 0.52, 4.5, 2 * L.radius);
    ctx.fillStyle = mix(c.label, c.bgSurface, 0.22);
    ctx.fill();
    ctx.strokeStyle = alpha(c.stroke, 0.7);
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
  return { topY: y - 5, baseY, supportBox: { x: x - w / 2, y: y - 5, w, h: 14 } };
}

// -- 2. Glassware & Flow Additions -----------------------------------------------

/**
 * Rubber or cork stopper fitted snugly into a SimGlass vessel neck + 1 or 2 bent delivery tubes
 * + optional gas collector jar.
 * o: { kind = 'rubber' | 'cork', tubes = 1, pathPts, tubeW = 7, collector }
 */
export function drawCorkTube(ctx, c, g, o = {}) {
  const walls = wallsAt(g, g.top + 4) ?? [g.cx - g.w * 0.2, g.cx + g.w * 0.2];
  const nw = Math.max(14, walls[1] - walls[0]);
  const ch = o.height ?? Math.min(20, Math.max(12, g.h * 0.14));
  const cy = g.y - ch * 0.45;
  const col = o.kind === 'cork' ? corkCol(c) : rubberCol(c);
  const L = lookOf();

  ctx.save();
  // Tapered trapezoidal stopper
  const topW = nw + 6, botW = nw - 2;
  ctx.beginPath();
  ctx.moveTo(g.cx - topW / 2, cy);
  ctx.lineTo(g.cx + topW / 2, cy);
  ctx.lineTo(g.cx + botW / 2, cy + ch);
  ctx.lineTo(g.cx - botW / 2, cy + ch);
  ctx.closePath();
  ctx.fillStyle = col;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = darken(col, 0.24);
  ctx.fillRect(g.cx + topW * 0.12, cy, topW * 0.45, ch);
  if (L.gloss > 0) {
    ctx.fillStyle = alpha(lighten(col, 0.4), 0.65 * L.gloss);
    ctx.fillRect(g.cx - topW * 0.36, cy + 2, Math.max(2.5, topW * 0.16), ch - 4);
  }
  ctx.restore();
  ctx.strokeStyle = darken(col, 0.4);
  ctx.lineWidth = 2 * L.rim;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Delivery glass tube(s)
  const tubeW = o.tubeW ?? 7;
  const defaultPts = [
    [g.cx, cy + ch + 10],
    [g.cx, cy - 22],
    [g.cx + 76, cy - 22],
    [g.cx + 76, cy + 26],
  ];
  const pts = Array.isArray(o.pathPts) && o.pathPts.length >= 2 ? o.pathPts : defaultPts;
  const strokeGlassTube = (poly) => {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    poly.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.strokeStyle = alpha(c.glass, 0.85);
    ctx.lineWidth = tubeW;
    ctx.stroke();
    ctx.strokeStyle = alpha(c.bgSurface, 0.72);
    ctx.lineWidth = Math.max(2, tubeW - 3.2);
    ctx.stroke();
    ctx.strokeStyle = alpha(lighten(c.glass, 0.75), 0.7);
    ctx.lineWidth = 1.4;
    ctx.stroke();
  };
  strokeGlassTube(pts);
  if ((o.tubes ?? 1) >= 2) {
    const off = nw * 0.22;
    strokeGlassTube([[g.cx - off, cy + ch + 18], [g.cx - off, cy - 30]]);
  }

  // Optional gas collector jar
  if (o.collector) {
    const cl = o.collector;
    const cg = glassBox('jar', cl.x, cl.y, cl.w ?? 58, cl.h ?? 82, { flip: !!cl.inverted });
    drawGlass(ctx, c, cg);
    if (cl.gasLevel > 0) {
      drawGlassLiquid(ctx, c, cg, {
        level: cl.gasLevel,
        fill: toneOf(c, cl.gasTone, c.s3),
        opacity: 0.42,
        meniscus: false,
      });
    }
  }
  ctx.restore();
  return {
    corkBox: { x: g.cx - topW / 2, y: cy, w: topW, h: ch },
    tip: pts[pts.length - 1],
  };
}

/**
 * Liebig condenser from (x0, y0) (vapour inlet) to (x1, y1) (distillate outlet).
 * Composes directly on SimGlass drawGlassPipe + drawGlassPipeFront with animated
 * counter-current cooling water flow (water enters at lower end, exits at upper end).
 * o: { innerW = 10, outerW = 28, t = 0, waterTone = c.water, vapourTone = c.glass, drip = true, flow = true }
 */
export function drawLiebigCondenser(ctx, c, x0, y0, x1, y1, o = {}) {
  const innerW = o.innerW ?? 10;
  const outerW = o.outerW ?? 28;
  const t = o.t ?? 0;
  const waterCol = toneOf(c, o.waterTone, c.water);
  const vapCol = toneOf(c, o.vapourTone, c.glass);
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.max(10, Math.hypot(dx, dy));
  const ang = Math.atan2(dy, dx);
  const ux = dx / len, uy = dy / len;
  const nx = -uy, ny = ux;

  // Jacket sits inset 14% from both ends of the inner vapour tube
  const j0 = 0.14, j1 = 0.86;
  const jx0 = x0 + dx * j0, jy0 = y0 + dy * j0;
  const jx1 = x0 + dx * j1, jy1 = y0 + dy * j1;

  // Water nozzles: lower end = cold water IN, upper end = warm water OUT
  const lowerIs1 = y1 >= y0;
  const inFrac = lowerIs1 ? 0.78 : 0.22;
  const outFrac = lowerIs1 ? 0.22 : 0.78;
  const stub = outerW * 0.5 + 14;
  const inlet = [x0 + dx * inFrac - nx * stub, y0 + dy * inFrac - ny * stub];
  const outlet = [x0 + dx * outFrac + nx * stub, y0 + dy * outFrac + ny * stub];

  ctx.save();
  // 1. Outer cooling jacket back wall
  drawGlassPipe(ctx, c, jx0, jy0, jx1, jy1, outerW);

  // 2. Cooling water fill + counter-current animated flow lines inside jacket
  const jFill = clamp01(o.jacketFill ?? 1);
  ctx.save();
  ctx.translate(jx0, jy0);
  ctx.rotate(ang);
  const jLen = len * (j1 - j0);
  const waterH = (outerW - 4) * Math.max(0.18, jFill);
  const yTop = outerW / 2 - 2 - waterH;
  ctx.fillStyle = alpha(waterCol, 0.36 + 0.16 * jFill);
  ctx.fillRect(1, yTop, jLen - 2, waterH);
  if (o.flow !== false) {
    ctx.strokeStyle = alpha(lighten(waterCol, 0.45), 0.8);
    ctx.lineWidth = 1.8;
    ctx.setLineDash([8, 10]);
    // Counter-current: flows from lower end toward upper end (or reversed if o.topFeed)
    const flowDir = (lowerIs1 ? 1 : -1) * (o.topFeed ? -1 : 1);
    ctx.lineDashOffset = flowDir * t * 32;
    const ys = jFill > 0.5 ? [-outerW * 0.32, outerW * 0.32] : [outerW * 0.34];
    for (const off of ys) {
      ctx.beginPath();
      ctx.moveTo(6, off);
      ctx.lineTo(jLen - 6, off);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  ctx.restore();

  // 3. Water inlet / outlet glass stubs
  const inBase = [x0 + dx * inFrac - nx * (outerW * 0.45), y0 + dy * inFrac - ny * (outerW * 0.45)];
  const outBase = [x0 + dx * outFrac + nx * (outerW * 0.45), y0 + dy * outFrac + ny * (outerW * 0.45)];
  drawGlassPipe(ctx, c, inBase[0], inBase[1], inlet[0], inlet[1], 7);
  drawGlassPipeFront(ctx, c, inBase[0], inBase[1], inlet[0], inlet[1], 7, { ends: true });
  drawGlassPipe(ctx, c, outBase[0], outBase[1], outlet[0], outlet[1], 7);
  drawGlassPipeFront(ctx, c, outBase[0], outBase[1], outlet[0], outlet[1], 7, { ends: true });

  // 4. Inner vapour-to-condensate glass tube (with condensing beads + liquid droplets)
  drawGlassPipe(ctx, c, x0, y0, x1, y1, innerW);
  ctx.save();
  ctx.translate(x0, y0);
  ctx.rotate(ang);
  const vg = ctx.createLinearGradient(0, 0, len, 0);
  vg.addColorStop(0, alpha(lighten(vapCol, 0.5), 0.55));
  vg.addColorStop(0.55, alpha(waterCol, 0.45));
  vg.addColorStop(1, alpha(waterCol, 0.85));
  ctx.fillStyle = vg;
  ctx.fillRect(0, -innerW * 0.34, len, innerW * 0.68);
  if (o.vapour !== false && (o.drip || o.vapour)) {
    const reach = 0.42 + 0.55 * (1 - jFill);
    for (let i = 0; i < 6; i++) {
      const u = (t * 0.48 + i / 6) % 1;
      const vx = u * len * reach;
      ctx.beginPath();
      ctx.arc(vx, 0, Math.max(1.5, innerW * 0.24) * (1 - 0.45 * u * jFill), 0, TAU);
      ctx.fillStyle = alpha(lighten(vapCol, 0.55), 0.85 - u * 0.45 * jFill);
      ctx.fill();
    }
    if (jFill > 0.15) {
      for (let i = 0; i < 4; i++) {
        const u = (t * 0.8 + i / 4) % 1;
        const cxDrop = len * (reach + (1 - reach) * u);
        ctx.beginPath();
        ctx.ellipse(cxDrop, innerW * 0.22, 3.2, 1.8, 0, 0, TAU);
        ctx.fillStyle = alpha(lighten(waterCol, 0.2), jFill);
        ctx.fill();
      }
    }
  }
  ctx.restore();
  drawGlassPipeFront(ctx, c, x0, y0, x1, y1, innerW, { ends: true });

  // 5. Outer cooling jacket front reflections & sealed ends
  drawGlassPipeFront(ctx, c, jx0, jy0, jx1, jy1, outerW, { ends: true });

  // 6. Optional dripping distillate droplet at lower exit
  if (o.drip) {
    const phase = (t * 1.4) % 1;
    const dropY = y1 + 4 + phase * (o.dropFall ?? 36);
    const r = 3.2 * (0.75 + 0.25 * (1 - phase));
    ctx.beginPath();
    ctx.moveTo(x1, dropY - r * 1.5);
    ctx.quadraticCurveTo(x1 + r, dropY, x1, dropY + r);
    ctx.quadraticCurveTo(x1 - r, dropY, x1, dropY - r * 1.5);
    ctx.closePath();
    ctx.fillStyle = alpha(waterCol, 0.92);
    ctx.fill();
  }
  ctx.restore();
  return { inlet, outlet, start: [x0, y0], end: [x1, y1] };
}

/**
 * Graduated titration burette: top-centre (x, y), total height h.
 * Real burette scale: 0 mL at top, maxMl (50) at bottom; meniscus drops as volMl increases.
 * o: { w = 22, volMl = 12, maxMl = 50, tapOpen = false, fill = c.water, t = 0, dropTargetY, label = true }
 */
export function drawBurette(ctx, c, x, y, h, o = {}) {
  const w = o.w ?? 22;
  const maxMl = Math.max(1, o.maxMl ?? 50);
  const volMl = clamp(o.volMl ?? 0, 0, maxMl);
  const fill = toneOf(c, o.fill, c.water);
  const tapOpen = !!o.tapOpen;
  const t = o.t ?? 0;

  const bodyH = h * 0.74;
  const stopcockY = y + bodyH + 14;
  const tipY = y + h;
  const g = glassBox('cylinder', x - w / 2, y, w, bodyH, { wall: 3, r: 4 });
  const levelFrac = clamp01(1 - volMl / maxMl);

  ctx.save();
  // Burette glass tube + liquid + meniscus
  drawGlass(ctx, c, g, { shadow: false });
  const meniscusY = drawGlassLiquid(ctx, c, g, { level: levelFrac, fill, opacity: 0.78 }) ?? g.floor;

  // Graduation scale (0 mL near top -> maxMl near bottom)
  const scaleTop = g.top + 8;
  const scaleBot = g.floor - 6;
  const scaleH = Math.max(10, scaleBot - scaleTop);
  ctx.strokeStyle = alpha(c.label, 0.72);
  ctx.lineWidth = 1.2;
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let i = 0; i <= 25; i++) {
    const u = i / 25;
    const ty = scaleTop + u * scaleH;
    const major = i % 5 === 0;
    ctx.beginPath();
    ctx.moveTo(x - w / 2 + 2.5, ty);
    ctx.lineTo(x - w / 2 + (major ? 10 : 6), ty);
    ctx.stroke();
    if (major && o.label !== false) {
      ctx.fillText(String(Math.round(u * maxMl)), x - w / 2 - 5, ty);
    }
  }

  // Tapered stem + stopcock valve
  ctx.beginPath();
  ctx.moveTo(x - w * 0.34, y + bodyH);
  ctx.lineTo(x - 3.5, stopcockY - 4);
  ctx.lineTo(x - 2.5, tipY);
  ctx.lineTo(x + 2.5, tipY);
  ctx.lineTo(x + 3.5, stopcockY - 4);
  ctx.lineTo(x + w * 0.34, y + bodyH);
  ctx.closePath();
  ctx.fillStyle = alpha(c.glass, 0.35);
  ctx.fill();
  ctx.strokeStyle = alpha(c.glass, 0.85);
  ctx.lineWidth = 2;
  ctx.stroke();

  // Stopcock plug + handle (vertical = open, horizontal = closed)
  solidRect(ctx, x - 9, stopcockY - 5, 18, 10, 3, c.bgSurface, { lw: 1.8, rim: c.stroke });
  const hCol = tapOpen ? c.good : c.bad;
  if (tapOpen) {
    solidRect(ctx, x + 9, stopcockY - 12, 7, 24, 3, hCol, { lw: 1.6 });
  } else {
    solidRect(ctx, x + 7, stopcockY - 3.5, 18, 7, 3, hCol, { lw: 1.6 });
  }

  // Falling titration drops when stopcock is open
  if (tapOpen && volMl < maxMl) {
    const targetY = o.dropTargetY ?? (tipY + 56);
    const fallSpan = Math.max(18, targetY - tipY);
    for (let k = 0; k < 2; k++) {
      const p = (t * 2.1 + k * 0.5) % 1;
      const dy = tipY + 3 + p * p * fallSpan;
      const dr = 3.2;
      ctx.beginPath();
      ctx.moveTo(x, dy - dr * 1.4);
      ctx.quadraticCurveTo(x + dr, dy, x, dy + dr);
      ctx.quadraticCurveTo(x - dr, dy, x, dy - dr * 1.4);
      ctx.closePath();
      ctx.fillStyle = alpha(fill, 0.92);
      ctx.fill();
    }
  }
  ctx.restore();
  return { tip: [x, tipY], meniscusY, stopcockY, volMl };
}

/**
 * Laboratory glass thermometer: top-centre (x, y), total height h.
 * o: { tempC = 25, minC = 0, maxC = 110, tone = c.bad, w = 12, showPill = true, pillSide = 'right' }
 */
export function drawThermometer(ctx, c, x, y, h, o = {}) {
  const w = o.w ?? 12;
  const minC = o.minC ?? 0, maxC = o.maxC ?? 110;
  const tempC = clamp(o.tempC ?? 25, minC, maxC);
  const col = toneOf(c, o.tone, c.bad);
  const bulbR = w * 0.78;
  const bulbY = y + h - bulbR;
  const stemH = h - bulbR * 1.3;
  const frac = clamp01((tempC - minC) / Math.max(1e-6, maxC - minC));
  const colTop = y + 10;
  const colBot = bulbY - bulbR * 0.6;
  const meniscusY = lerp(colBot, colTop, frac);
  const L = lookOf();

  ctx.save();
  // Glass stem casing
  rr(ctx, x - w / 2, y, w, stemH, w / 2);
  ctx.fillStyle = alpha(c.bgSurface, 0.92);
  ctx.fill();
  ctx.strokeStyle = alpha(c.glass, 0.88);
  ctx.lineWidth = 2 * L.rim;
  ctx.stroke();

  // Inner capillary + mercury/alcohol column
  const capW = Math.max(3, w * 0.34);
  ctx.fillStyle = alpha(c.stroke, 0.25);
  ctx.fillRect(x - capW / 2, colTop, capW, colBot - colTop);
  rr(ctx, x - capW / 2, meniscusY, capW, bulbY - meniscusY, capW / 2);
  ctx.fillStyle = col;
  ctx.fill();

  // Bulb reservoir with gloss highlight
  ctx.beginPath();
  ctx.arc(x, bulbY, bulbR, 0, TAU);
  ctx.fillStyle = col;
  ctx.fill();
  ctx.strokeStyle = darken(col, 0.35);
  ctx.lineWidth = 2 * L.rim;
  ctx.stroke();
  if (L.gloss > 0) {
    ellipse(ctx, x - bulbR * 0.32, bulbY - bulbR * 0.32, bulbR * 0.28, bulbR * 0.18, -0.6);
    ctx.fillStyle = alpha(lighten(col, 0.65), 0.85 * L.gloss);
    ctx.fill();
  }

  // Degree tick marks
  ctx.strokeStyle = alpha(c.label, 0.65);
  ctx.lineWidth = 1.2;
  for (let i = 0; i <= 10; i++) {
    const ty = lerp(colBot, colTop, i / 10);
    const len = i % 5 === 0 ? 6 : 3.5;
    ctx.beginPath();
    ctx.moveTo(x + w / 2 - 1, ty);
    ctx.lineTo(x + w / 2 - 1 - len, ty);
    ctx.stroke();
  }

  if (o.showPill !== false) {
    const side = o.pillSide === 'left' ? -1 : 1;
    pill(ctx, c, `${tempC.toFixed(1)} \u00b0C`, x + side * (w / 2 + 8), meniscusY, {
      align: side > 0 ? 'left' : 'right',
      variant: 'outline',
      tone: col,
      size: 14,
      display: true,
    });
  }
  ctx.restore();
  return { bulb: [x, bulbY], meniscusY, tempC };
}

/**
 * U-tube open-end manometer with pressure height shift deltaH and optional gas bulb.
 * (x, y) is top-centre of the U-tube.
 * o: { w = 68, h = 116, tubeW = 13, deltaH = 24, maxDelta = 60, liquidTone = c.s5, gasBulb = true, gasTone = c.s2, unit = 'mmHg' }
 */
export function drawManometer(ctx, c, x, y, o = {}) {
  const w = o.w ?? 68;
  const h = o.h ?? 116;
  const tw = o.tubeW ?? 13;
  const maxD = Math.max(1, o.maxDelta ?? 60);
  const deltaH = clamp(o.deltaH ?? 24, -maxD, maxD);
  const liqCol = toneOf(c, o.liquidTone, c.s5);
  const gasCol = toneOf(c, o.gasTone, c.s2);
  const lx = x - w / 2, rx = x + w / 2;
  const bendY = y + h - w / 2;
  const midY = y + h * 0.48;
  const shiftPx = (deltaH / maxD) * (h * 0.28);
  const leftY = midY + shiftPx;
  const rightY = midY - shiftPx;

  ctx.save();
  // Optional connected gas bulb on the left
  if (o.gasBulb !== false) {
    const bx = lx - 44, by = y + 26, br = 24;
    ctx.strokeStyle = alpha(c.glass, 0.85);
    ctx.lineWidth = tw * 0.72;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(bx + br - 2, by);
    ctx.lineTo(lx, by);
    ctx.lineTo(lx, y + 6);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, TAU);
    ctx.fillStyle = alpha(gasCol, 0.32);
    ctx.fill();
    ctx.strokeStyle = alpha(c.glass, 0.9);
    ctx.lineWidth = 2.5;
    ctx.stroke();
    pill(ctx, c, 'Gas', bx, by, { variant: 'outline', tone: gasCol, size: 14, display: true });
  }

  // U-tube outer glass body
  const uPath = () => {
    ctx.beginPath();
    ctx.moveTo(lx, y);
    ctx.lineTo(lx, bendY);
    ctx.arc(x, bendY, w / 2, Math.PI, 0, true);
    ctx.lineTo(rx, y);
  };
  ctx.lineCap = 'round';
  uPath();
  ctx.strokeStyle = alpha(c.glass, 0.85);
  ctx.lineWidth = tw + 4;
  ctx.stroke();
  uPath();
  ctx.strokeStyle = c.bgSurface;
  ctx.lineWidth = tw - 1;
  ctx.stroke();

  // Liquid column inside U-tube
  ctx.beginPath();
  ctx.moveTo(lx, leftY);
  ctx.lineTo(lx, bendY);
  ctx.arc(x, bendY, w / 2, Math.PI, 0, true);
  ctx.lineTo(rx, rightY);
  ctx.strokeStyle = liqCol;
  ctx.lineWidth = tw - 3;
  ctx.lineCap = 'butt';
  ctx.stroke();

  // Delta-h bracket + readout
  if (Math.abs(shiftPx) > 3) {
    const bx = rx + tw / 2 + 10;
    ctx.strokeStyle = c.warning;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(lx, leftY); ctx.lineTo(bx + 4, leftY);
    ctx.moveTo(rx, rightY); ctx.lineTo(bx + 4, rightY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(bx, leftY); ctx.lineTo(bx, rightY);
    ctx.stroke();
    pill(ctx, c, `\u0394h ${deltaH > 0 ? '+' : ''}${Math.round(deltaH)} ${o.unit ?? 'mmHg'}`, bx + 6, (leftY + rightY) / 2, {
      align: 'left', variant: 'outline', tone: c.warning, size: 14, display: true,
    });
  }
  ctx.restore();
  return { leftMeniscusY: leftY, rightMeniscusY: rightY, deltaH };
}

/**
 * Cutaway insulated calorimeter vessel with inner copper cup, stirrer, thermometer & optional heating coil.
 * (x, y, w, h) is the outer insulated casing box.
 * o: { tempC = 28, minC = 15, maxC = 85, liquidLevel = 0.65, liquidTone = c.water, coilOn = false, t = 0 }
 */
export function drawCalorimeter(ctx, c, x, y, w, h, o = {}) {
  const t = o.t ?? 0;
  const pad = Math.max(10, w * 0.12);
  const lidH = 12;
  const copperCol = mix(c.flame, c.gold, 0.42);
  const jacketCol = mix(c.gold, c.bgSurface, 0.55);
  const inner = { x: x + pad, y: y + lidH + 8, w: w - pad * 2, h: h - lidH - pad - 6 };

  ctx.save();
  drawShadow(ctx, c, x + w / 2, y + h + 3, w * 0.52, 6);
  // Outer insulated wooden/foam jacket
  solidRect(ctx, x, y + lidH, w, h - lidH, 8, jacketCol, { lip: 4, lw: 2.2 });
  // Air/wool insulation cutaway recess
  rr(ctx, x + pad * 0.5, y + lidH + 4, w - pad, h - lidH - pad * 0.6, 5);
  ctx.fillStyle = alpha(c.bgDeep, 0.55);
  ctx.fill();
  // Inner copper calorimeter cup
  solidRect(ctx, inner.x, inner.y, inner.w, inner.h, 6, copperCol, { lw: 2 });
  // Liquid inside inner vessel
  const liqH = inner.h * clamp01(o.liquidLevel ?? 0.65);
  const liqY = inner.y + inner.h - liqH;
  const liqCol = toneOf(c, o.liquidTone, c.water);
  rr(ctx, inner.x + 3, liqY, inner.w - 6, liqH - 3, 4);
  ctx.fillStyle = alpha(liqCol, 0.8);
  ctx.fill();

  // Optional heating coil submerged inside liquid
  if (o.coilOn !== undefined) {
    const cx = inner.x + inner.w * 0.52;
    ctx.strokeStyle = o.coilOn ? c.flame : darkMetal(c);
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 8, y + 2);
    ctx.lineTo(cx - 8, liqY + liqH * 0.4);
    for (let k = 0; k < 4; k++) {
      const cy = liqY + liqH * (0.45 + k * 0.11);
      ctx.lineTo(cx + (k % 2 ? -8 : 8), cy);
    }
    ctx.lineTo(cx + 8, y + 2);
    ctx.stroke();
  }

  // Animated loop stirrer on the left
  const stirX = inner.x + inner.w * 0.24;
  const bob = Math.sin(t * 4.5) * 6;
  ctx.strokeStyle = metalCol(c);
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(stirX, y - 16 + bob);
  ctx.lineTo(stirX, liqY + liqH * 0.65 + bob);
  ctx.moveTo(stirX - 10, liqY + liqH * 0.65 + bob);
  ctx.lineTo(stirX + 10, liqY + liqH * 0.65 + bob);
  ctx.stroke();

  // Insulated lid
  solidRect(ctx, x - 4, y, w + 8, lidH, 5, darken(jacketCol, 0.15), { lw: 2 });

  // Embedded thermometer on the right
  drawThermometer(ctx, c, inner.x + inner.w * 0.76, y - 34, h * 0.92, {
    tempC: o.tempC ?? 28,
    minC: o.minC ?? 15,
    maxC: o.maxC ?? 85,
    w: 10,
    showPill: o.showPill !== false,
  });
  ctx.restore();
  return { inner, tempC: o.tempC ?? 28 };
}

/**
 * Thistle-funnel osmometer standing inside a solvent beaker with semi-permeable membrane (SPM).
 * (x, y, w, h) is the outer beaker box; funnel stem extends above y.
 * o: { level = 0.62 (0..1 rise in stem), initialLevel = 0.25, soluteTone = c.s4, solventTone = c.water,
 *      showArrow = true, label = true, t = 0 }
 */
export function drawOsmometer(ctx, c, x, y, w, h, o = {}) {
  const solventCol = toneOf(c, o.solventTone, c.water);
  const soluteCol = toneOf(c, o.soluteTone, c.s4);
  const beaker = glassBox('beaker', x, y, w, h);
  const cx = beaker.cx;
  const bellW = w * 0.54;
  const bellH = h * 0.34;
  const spmY = beaker.floor - h * 0.16;
  const stemW = Math.max(12, w * 0.11);
  const stemTopY = y - h * 0.56;
  const stemBotY = spmY - bellH;
  const initY = lerp(stemBotY, stemTopY + 12, clamp01(o.initialLevel ?? 0.22));
  const curY = lerp(stemBotY, stemTopY + 12, clamp01(o.level ?? 0.65));
  const t = o.t ?? 0;

  ctx.save();
  // 1. Outer beaker + pure water solvent
  drawGlass(ctx, c, beaker);
  drawGlassLiquid(ctx, c, beaker, { level: 0.62, fill: solventCol, opacity: 0.45 });

  // 2. Inverted thistle funnel outline
  const funnelPath = () => {
    ctx.beginPath();
    ctx.moveTo(cx - stemW / 2, stemTopY);
    ctx.lineTo(cx - stemW / 2, stemBotY);
    ctx.lineTo(cx - bellW / 2, spmY);
    ctx.lineTo(cx + bellW / 2, spmY);
    ctx.lineTo(cx + stemW / 2, stemBotY);
    ctx.lineTo(cx + stemW / 2, stemTopY);
    ctx.closePath();
  };
  funnelPath();
  ctx.fillStyle = alpha(c.glass, 0.16);
  ctx.fill();

  // 3. Clipped solute solution filling the bell and rising up the stem
  ctx.save();
  funnelPath();
  ctx.clip();
  ctx.fillStyle = alpha(soluteCol, 0.8);
  ctx.fillRect(cx - bellW / 2 - 2, curY, bellW + 4, spmY - curY + 2);
  // Meniscus highlight
  ctx.fillStyle = lighten(soluteCol, 0.42);
  ctx.fillRect(cx - stemW / 2, curY - 1.5, stemW, 3);
  ctx.restore();

  // Funnel glass rim stroke
  funnelPath();
  ctx.strokeStyle = alpha(c.glass, 0.9);
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 4. Semi-permeable membrane (SPM) tied across the bell mouth
  ctx.strokeStyle = c.warning;
  ctx.lineWidth = 3.2;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(cx - bellW / 2, spmY);
  ctx.lineTo(cx + bellW / 2, spmY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Solvent entry arrows crossing SPM upward
  const pulse = (t * 0.9) % 1;
  ctx.strokeStyle = lighten(solventCol, 0.35);
  ctx.lineWidth = 2;
  for (const dx of [-bellW * 0.22, 0, bellW * 0.22]) {
    const ay = spmY + 12 - pulse * 10;
    ctx.beginPath();
    ctx.moveTo(cx + dx, ay + 6);
    ctx.lineTo(cx + dx, ay - 3);
    ctx.moveTo(cx + dx - 3, ay);
    ctx.lineTo(cx + dx, ay - 4);
    ctx.lineTo(cx + dx + 3, ay);
    ctx.stroke();
  }

  // 5. Initial vs final osmotic pressure head arrow
  if (o.showArrow !== false) {
    const ax = cx + stemW / 2 + 14;
    ctx.strokeStyle = c.labelMuted;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(cx + stemW / 2, initY); ctx.lineTo(ax + 6, initY);
    ctx.moveTo(cx + stemW / 2, curY); ctx.lineTo(ax + 6, curY);
    ctx.stroke();
    ctx.setLineDash([]);
    if (Math.abs(initY - curY) > 6) {
      ctx.strokeStyle = c.good;
      ctx.fillStyle = c.good;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(ax, initY);
      ctx.lineTo(ax, curY);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(ax, curY - 1);
      ctx.lineTo(ax - 4, curY + 7);
      ctx.lineTo(ax + 4, curY + 7);
      ctx.closePath();
      ctx.fill();
      if (o.label !== false) {
        pill(ctx, c, '\u03c0 = h\u03c1g', ax + 8, (initY + curY) / 2, {
          align: 'left', variant: 'outline', tone: c.good, size: 14, display: true,
        });
      }
    }
  }
  drawGlassFront(ctx, c, beaker, { shade: 0.15 });
  ctx.restore();
  return { spmY, stemTopY, risePx: Math.max(0, initY - curY) };
}

// -- 3. Analytical, Microbiology & Bioprocess Bench ------------------------------

/**
 * Thin-Layer Chromatography (TLC) plate with solvent front, baseline, coloured spots
 * and live Rf caliper bracket.
 * o: { solventFront = 0.82 (0..1 up plate), baseline = 0.16, spots: [{ rf, lane?, tone?, label?, r? }],
 *      showCaliper = true, activeSpot = 0 }
 */
export function drawTlcPlate(ctx, c, x, y, w, h, o = {}) {
  const L = lookOf();
  const baseFrac = clamp(o.baseline ?? 0.16, 0.08, 0.3);
  const frontFrac = clamp(o.solventFront ?? 0.82, baseFrac + 0.08, 0.94);
  const baselineY = y + h * (1 - baseFrac);
  const frontY = y + h * (1 - frontFrac);
  const travel = Math.max(1, baselineY - frontY);
  const plateBg = luma(c.bgDeep) > 0.5 ? lighten(c.bgSurface, 0.35) : mix(c.bgSurface, c.label, 0.14);

  ctx.save();
  drawShadow(ctx, c, x + w / 2, y + h + 4, w * 0.5, 5);
  // Silica-coated glass backing plate
  solidRect(ctx, x, y, w, h, 8, plateBg, { lip: 4, lw: 2.2, rim: c.stroke });
  // Subtle wetted silica sheen below solvent front
  ctx.save();
  rr(ctx, x + 2, y + 2, w - 4, h - 4, 6 * L.radius);
  ctx.clip();
  ctx.fillStyle = alpha(c.water, 0.1);
  ctx.fillRect(x, frontY, w, y + h - frontY);
  ctx.restore();

  // Solvent front wavy dashed line
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  for (let px = x + 6; px <= x + w - 6; px += 4) {
    const wy = frontY + Math.sin((px - x) * 0.14) * 1.4;
    px === x + 6 ? ctx.moveTo(px, wy) : ctx.lineTo(px, wy);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Pencil baseline
  ctx.strokeStyle = alpha(c.labelMuted, 0.8);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(x + 8, baselineY);
  ctx.lineTo(x + w - 8, baselineY);
  ctx.stroke();

  // Chromatogram spots
  const spots = Array.isArray(o.spots) && o.spots.length ? o.spots : [
    { rf: 0.28, tone: 3, label: 'Chl b' },
    { rf: 0.54, tone: 2, label: 'Xanth' },
    { rf: 0.86, tone: 8, label: 'Carot' },
  ];
  const outSpots = [];
  const n = spots.length;
  spots.forEach((sp, i) => {
    const lane = sp.lane ?? (i + 1) / (n + 1);
    const sx = x + w * clamp(lane, 0.16, 0.84);
    const rf = clamp01(sp.rf ?? 0.5);
    const sy = baselineY - rf * travel;
    const sr = sp.r ?? 9;
    const col = toneOf(c, sp.tone ?? (i + 1), c.s1);
    const active = i === (o.activeSpot ?? 0);

    // Origin tick mark on baseline
    ctx.strokeStyle = alpha(c.labelMuted, 0.85);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(sx, baselineY - 4);
    ctx.lineTo(sx, baselineY + 4);
    ctx.stroke();

    // Soft chromatographic spot + core
    ellipse(ctx, sx, sy, sr * 1.15, sr * 0.85);
    ctx.fillStyle = alpha(col, 0.28);
    ctx.fill();
    ellipse(ctx, sx, sy, sr * 0.78, sr * 0.58);
    ctx.fillStyle = alpha(col, 0.92);
    ctx.fill();
    if (active) {
      ellipse(ctx, sx, sy, sr * 1.32, sr * 1.02);
      ctx.strokeStyle = c.label;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (sp.label) {
      ctx.font = font(c, 700, 14);
      ctx.fillStyle = c.label;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(sp.label, sx, baselineY + 7);
    }
    outSpots.push({ x: sx, y: sy, r: sr, rf, label: sp.label });
  });

  // Live Rf caliper bracket on right edge for activeSpot
  if (o.showCaliper !== false && outSpots.length) {
    const idx = clamp(o.activeSpot ?? 0, 0, outSpots.length - 1);
    const sp = outSpots[idx];
    const cx1 = x + w + 10;
    const cx2 = x + w + 26;
    // Solvent distance bracket (d_s)
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(x + w + 2, frontY); ctx.lineTo(cx2, frontY);
    ctx.lineTo(cx2, baselineY); ctx.lineTo(x + w + 2, baselineY);
    ctx.stroke();
    // Spot distance bracket (d_x)
    ctx.strokeStyle = c.good;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(sp.x + sp.r + 3, sp.y); ctx.lineTo(cx1, sp.y);
    ctx.lineTo(cx1, baselineY);
    ctx.stroke();
    pill(ctx, c, `Rf = ${sp.rf.toFixed(2)}`, x + w / 2, y - 16, { variant: 'tint', tone: c.good, size: 14, display: true });
  }
  ctx.restore();
  return { baselineY, frontY, spots: outSpots };
}

/**
 * Top-down glass Petri dish: 'disc-diffusion' (antibiotic zones of inhibition),
 * 'streak' (4-quadrant isolation), 'pour', or 'spread'. Deterministic via mulberry32.
 * o: { mode = 'disc-diffusion', seed = 17, agarTone, lawnTone, discs, colonies = 48 }
 */
export function drawPetriDish(ctx, c, x, y, r, o = {}) {
  const mode = o.mode ?? 'disc-diffusion';
  const seed = o.seed ?? 17;
  const rnd = mulberry32(seed);
  const agarCol = toneOf(c, o.agarTone, mix(c.gold, c.bgSurface, 0.52));
  const lawnCol = toneOf(c, o.lawnTone, mix(c.s3, c.gold, 0.35));
  const innerR = r * 0.9;
  const L = lookOf();
  const outDiscs = [];

  ctx.save();
  drawShadow(ctx, c, x, y + r * 0.14, r * 0.98, r * 0.92);
  // Outer glass dish base + agar bed
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = alpha(c.glass, 0.25);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, innerR, 0, TAU);
  ctx.fillStyle = agarCol;
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, innerR, 0, TAU);
  ctx.clip();

  if (mode === 'disc-diffusion') {
    // Confluent microbial lawn over the agar
    ctx.fillStyle = alpha(lawnCol, 0.55);
    ctx.fillRect(x - innerR, y - innerR, innerR * 2, innerR * 2);
    // Subtle seeded lawn speckles
    ctx.fillStyle = alpha(lighten(lawnCol, 0.25), 0.32);
    for (let i = 0; i < 90; i++) {
      const a = rnd() * TAU, d = Math.sqrt(rnd()) * innerR * 0.95;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 1.4 + rnd() * 1.5, 0, TAU);
      ctx.fill();
    }
    const discs = Array.isArray(o.discs) && o.discs.length ? o.discs : [
      { angleDeg: -135, distFrac: 0.48, label: 'A', zoneR: r * 0.34, tone: 1 },
      { angleDeg: -45, distFrac: 0.48, label: 'B', zoneR: r * 0.24, tone: 2 },
      { angleDeg: 45, distFrac: 0.48, label: 'C', zoneR: r * 0.11, tone: 6 },
      { angleDeg: 135, distFrac: 0.48, label: 'D', zoneR: r * 0.29, tone: 4 },
    ];
    for (const d of discs) {
      const a = ((d.angleDeg ?? 0) * Math.PI) / 180;
      const dist = (d.distFrac ?? 0.48) * innerR;
      const dx = x + Math.cos(a) * dist;
      const dy = y + Math.sin(a) * dist;
      const zr = Math.max(8, d.zoneR ?? r * 0.25);
      // Clear zone of inhibition revealing sterile agar underneath
      ctx.beginPath();
      ctx.arc(dx, dy, zr, 0, TAU);
      ctx.fillStyle = agarCol;
      ctx.fill();
      ctx.strokeStyle = alpha(toneOf(c, d.tone, c.accent), 0.72);
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      // Filter-paper antibiotic disc
      const dr = Math.max(6, r * 0.09);
      ctx.beginPath();
      ctx.arc(dx, dy, dr, 0, TAU);
      ctx.fillStyle = lighten(c.label, 0.1);
      ctx.fill();
      ctx.strokeStyle = darken(c.stroke, 0.3);
      ctx.lineWidth = 1.4;
      ctx.stroke();
      if (d.label) {
        ctx.font = font(c, 800, 14);
        ctx.fillStyle = inkOn(c, lighten(c.label, 0.1));
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(d.label, dx, dy + 0.5);
      }
      outDiscs.push({ x: dx, y: dy, zoneR: zr, label: d.label });
    }
  } else if (mode === 'streak') {
    // 4-quadrant streak dilution with progressive isolated colonies
    const quads = [
      { a0: -2.9, a1: -1.7, lines: 7, dens: 1 },
      { a0: -1.5, a1: -0.2, lines: 6, dens: 0.7 },
      { a0: 0.0, a1: 1.3, lines: 5, dens: 0.4 },
      { a0: 1.5, a1: 2.7, lines: 4, dens: 0.18 },
    ];
    quads.forEach((q, qi) => {
      ctx.strokeStyle = alpha(lawnCol, 0.25 + q.dens * 0.55);
      ctx.lineWidth = 2.4 - qi * 0.35;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let s = 0; s <= q.lines * 2; s++) {
        const u = s / (q.lines * 2);
        const ang = lerp(q.a0, q.a1, u);
        const rad = (s % 2 === 0 ? 0.34 : 0.82) * innerR;
        const px = x + Math.cos(ang) * rad, py = y + Math.sin(ang) * rad;
        s === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.stroke();
      if (qi >= 2) {
        const iso = qi === 2 ? 12 : 9;
        for (let k = 0; k < iso; k++) {
          const ang = lerp(q.a0, q.a1, rnd());
          const rad = (0.36 + rnd() * 0.44) * innerR;
          ctx.beginPath();
          ctx.arc(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad, 2.2 + rnd() * 1.4, 0, TAU);
          ctx.fillStyle = lighten(lawnCol, 0.2);
          ctx.fill();
        }
      }
    });
  } else {
    // Pour / spread plate seeded colonies
    const count = o.colonies ?? 48;
    for (let i = 0; i < count; i++) {
      const a = rnd() * TAU;
      const d = Math.sqrt(rnd()) * innerR * 0.88;
      const cr = (mode === 'pour' ? 1.8 : 2.4) + rnd() * 2.6;
      const col = i % 3 === 0 ? c.s2 : lawnCol;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, cr, 0, TAU);
      ctx.fillStyle = alpha(col, 0.88);
      ctx.fill();
      ctx.strokeStyle = alpha(darken(col, 0.35), 0.7);
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }
  }
  ctx.restore();

  // Glass Petri rim + top-left specular crescent
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.strokeStyle = alpha(c.glass, 0.9);
  ctx.lineWidth = 3 * L.rim;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, innerR, 0, TAU);
  ctx.strokeStyle = alpha(darken(c.glass, 0.2), 0.55);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  if (L.gloss > 0) {
    ctx.beginPath();
    ctx.arc(x, y, r * 0.82, -Math.PI * 0.86, -Math.PI * 0.52);
    ctx.strokeStyle = alpha(lighten(c.glass, 0.85), 0.65 * L.gloss);
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
  return { cx: x, cy: y, r, discs: outDiscs };
}

/**
 * Pure hit-test for drawMicroplate96(x, y, w, h) at point (px, py).
 * Returns { r: 0..7, c: 0..11, well: 'A1'..'H12' } or null.
 */
export function microplateHit(x, y, w, h, px, py) {
  const padL = 22, padT = 18, padR = 10, padB = 10;
  const gx = x + padL, gy = y + padT, gw = w - padL - padR, gh = h - padT - padB;
  if (px < gx || px > gx + gw || py < gy || py > gy + gh) return null;
  const cw = gw / 12, ch = gh / 8;
  const col = Math.floor((px - gx) / cw);
  const row = Math.floor((py - gy) / ch);
  if (row < 0 || row > 7 || col < 0 || col > 11) return null;
  const wcx = gx + (col + 0.5) * cw;
  const wcy = gy + (row + 0.5) * ch;
  const rad = Math.min(cw, ch) * 0.42;
  if (Math.hypot(px - wcx, py - wcy) > rad * 1.2) return null;
  const well = String.fromCharCode(65 + row) + String(col + 1);
  return { r: row, c: col, well };
}

/**
 * 96-well ELISA / MTT microplate (8 rows A-H x 12 columns 1-12) with absorbance intensity
 * and click/hover hit testing.
 * o: { values: number[][] | ((r, col) => 0..1), tone = c.s2, lowTone = c.bgSurface, selected: { r, c }, labels = true }
 */
export function drawMicroplate96(ctx, c, x, y, w, h, o = {}) {
  const L = lookOf();
  const hiCol = toneOf(c, o.tone, c.s2);
  const loCol = toneOf(c, o.lowTone, mix(c.bgSurface, c.glass, 0.2));
  const padL = 22, padT = 18, padR = 10, padB = 10;
  const gx = x + padL, gy = y + padT, gw = w - padL - padR, gh = h - padT - padB;
  const cw = gw / 12, ch = gh / 8;
  const wellR = Math.max(3.5, Math.min(cw, ch) * 0.38);

  const valAt = (r, col) => {
    if (typeof o.values === 'function') return clamp01(o.values(r, col));
    if (Array.isArray(o.values) && Array.isArray(o.values[r])) return clamp01(o.values[r][col] ?? 0);
    return clamp01((1 - col / 11) * (0.35 + 0.65 * (1 - r / 7)));
  };

  ctx.save();
  drawShadow(ctx, c, x + w / 2, y + h + 3, w * 0.5, 5);
  // Plate chassis with notched A1 corner
  const notch = 10;
  ctx.beginPath();
  ctx.moveTo(x + notch, y);
  ctx.lineTo(x + w - 6, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + 6);
  ctx.lineTo(x + w, y + h - 6);
  ctx.quadraticCurveTo(x + w, y + h, x + w - 6, y + h);
  ctx.lineTo(x + 6, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - 6);
  ctx.lineTo(x, y + notch);
  ctx.closePath();
  ctx.fillStyle = c.bgSurface;
  ctx.fill();
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 2.2 * L.rim;
  ctx.stroke();

  // Row (A-H) and Column (1-12) headers
  if (o.labels !== false) {
    ctx.font = font(c, 800, 14);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let col = 0; col < 12; col++) {
      ctx.fillText(String(col + 1), gx + (col + 0.5) * cw, y + padT * 0.56);
    }
    for (let row = 0; row < 8; row++) {
      ctx.fillText(String.fromCharCode(65 + row), x + padL * 0.54, gy + (row + 0.5) * ch);
    }
  }

  // 96 wells
  const wells = [];
  for (let r = 0; r < 8; r++) {
    for (let col = 0; col < 12; col++) {
      const wx = gx + (col + 0.5) * cw;
      const wy = gy + (r + 0.5) * ch;
      const v = valAt(r, col);
      const fill = mix(loCol, hiCol, v);
      const sel = o.selected && o.selected.r === r && o.selected.c === col;
      ctx.beginPath();
      ctx.arc(wx, wy, wellR, 0, TAU);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = sel ? c.label : alpha(c.stroke, 0.7);
      ctx.lineWidth = sel ? 2.4 : 1.1;
      ctx.stroke();
      if (L.gloss > 0 && wellR >= 4.5) {
        ctx.beginPath();
        ctx.arc(wx - wellR * 0.28, wy - wellR * 0.28, wellR * 0.22, 0, TAU);
        ctx.fillStyle = alpha(lighten(fill, 0.65), 0.65 * L.gloss);
        ctx.fill();
      }
      wells.push({ r, c: col, x: wx, y: wy, rPx: wellR, value: v });
    }
  }
  ctx.restore();
  return {
    wellRect: { x: gx, y: gy, w: gw, h: gh },
    wells,
    hit: (px, py) => microplateHit(x, y, w, h, px, py),
  };
}

const HARD_STOP = 0.0006;

function pushBandEdge(stops, at, soft, before, after) {
  const half = Math.max(soft, HARD_STOP) / 2;
  stops.push({ at: at - half, col: before });
  stops.push({ at: at + half, col: after });
}

function drawScrewCap(ctx, c, x, y, w, h, col) {
  const over = Math.max(2.5, Math.min(5, w * 0.16));
  const cx = x + w / 2;
  const hw = w / 2 + over;
  const L = lookOf();
  ctx.save();
  rr(ctx, cx - hw, y, hw * 2, h, Math.min(6, h * 0.35) * L.radius);
  ctx.fillStyle = darken(col, 0.3);
  ctx.fill();
  rr(ctx, cx - hw, y, hw * 2, h * 0.54, Math.min(6, h * 0.35) * L.radius);
  ctx.fillStyle = col;
  ctx.fill();
  ctx.strokeStyle = alpha(darken(col, 0.45), 0.9);
  ctx.lineWidth = Math.max(1.2, 1.5 * L.rim);
  for (let i = 1; i <= 2; i++) {
    const gy = y + (h * i) / 3;
    ctx.beginPath();
    ctx.moveTo(cx - hw + 2.5, gy);
    ctx.lineTo(cx + hw - 2.5, gy);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Stratified spun sample tube (promoted from CentrifugeBenchKit.js):
 * glass tube + concave meniscus + two-ended settling strata (light supernatant grows down
 * from top, dense pellet packs up from bottom, mixed suspension shrinks in the middle) +
 * cylindrical glass shading + optional screw cap.
 * o: { progress = 0.7 (or u), fill = 0.84, cap = true, capTone, superTone, pelletTone,
 *      coatTone, mixed, top: [{ frac, col }], bottom: [{ frac, col }], soft = 0.08,
 *      shadow = false, wall }
 */
export function paintSpunTube(ctx, c, x, y, w, h, o = {}) {
  const u = clamp01(o.u ?? o.progress ?? 0.7);
  const wall = o.wall ?? Math.max(3, Math.min(5, Math.round(w * 0.12)));
  const g = glassBox('tube', x, y, w, h, { wall });
  const capH = o.capH ?? Math.max(9, Math.round(w * 0.48));
  const superCol = toneOf(c, o.superTone, c.s2);
  const pelletCol = toneOf(c, o.pelletTone, c.s5);
  const coatCol = toneOf(c, o.coatTone, lighten(mix(c.bgSurface, c.gold, 0.35), 0.25));
  const mixed = o.mixed ?? mix(pelletCol, superCol, 0.42);
  const soft = clamp01(o.soft ?? 0.08 * (1 - u * 0.7));

  const topBands = (o.top ?? [{ frac: 0.58, col: superCol }]).filter((b) => b.frac > 0);
  const botBands = (o.bottom ?? [
    { frac: 0.06, col: coatCol },
    { frac: 0.36, col: pelletCol },
  ]).filter((b) => b.frac > 0);

  drawGlass(ctx, c, g, { shadow: !!o.shadow, rim: o.cap === false });
  const inner = g.inner;
  const sy = g.floor - inner.h * clamp01(o.fill ?? 0.84);
  const colBox = { x: inner.x, y: sy, w: inner.w, h: g.floor - sy };
  const lift = Math.min(4.5, inner.w * 0.12);

  ctx.save();
  glassPath(ctx, g, inner);
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(inner.x, sy - lift);
  ctx.quadraticCurveTo(inner.x + inner.w / 2, sy + lift * 0.7, inner.x + inner.w, sy - lift);
  ctx.lineTo(inner.x + inner.w, g.floor + 2);
  ctx.lineTo(inner.x, g.floor + 2);
  ctx.closePath();
  ctx.clip();

  // Two-ended settling gradient: light bands grow from top, heavy bands grow from bottom
  const py = sy - lift;
  const ph = colBox.h + lift;
  ctx.fillStyle = mixed;
  ctx.fillRect(inner.x, py, inner.w, ph);
  if (u > 0) {
    const grad = ctx.createLinearGradient(0, py, 0, py + ph);
    const stops = [];
    let at = 0;
    let prev = topBands.length ? topBands[0].col : mixed;
    for (let i = 0; i < topBands.length; i++) {
      const s = topBands[i];
      if (i > 0) pushBandEdge(stops, at, Math.min(soft, s.frac * u * 0.45), prev, s.col);
      else stops.push({ at: 0, col: s.col });
      at += s.frac * u;
      prev = s.col;
    }
    const topEnd = at;
    const botH = botBands.reduce((acc, b) => acc + b.frac * u, 0);
    const botStart = 1 - botH;
    if (botStart - topEnd > 1e-4) {
      pushBandEdge(stops, topEnd, soft, prev, mixed);
      prev = mixed;
    }
    at = botStart;
    for (const s of botBands) {
      pushBandEdge(stops, at, at <= topEnd + 1e-4 ? HARD_STOP : Math.min(soft, s.frac * u * 0.45), prev, s.col);
      at += s.frac * u;
      prev = s.col;
    }
    stops.push({ at: 1, col: prev });
    if (!topBands.length) stops.unshift({ at: 0, col: mixed });
    for (const s of stops) grad.addColorStop(clamp01(s.at), s.col);
    ctx.fillStyle = grad;
    ctx.fillRect(inner.x, py, inner.w, ph);
  }

  // Lit concave meniscus rim
  const surfCol = u > 0.05 && topBands.length ? topBands[0].col : mixed;
  ctx.beginPath();
  ctx.moveTo(inner.x, sy - lift);
  ctx.quadraticCurveTo(inner.x + inner.w / 2, sy + lift * 0.7, inner.x + inner.w, sy - lift);
  ctx.strokeStyle = alpha(lighten(surfCol, 0.52), 0.9);
  ctx.lineWidth = Math.max(1.4, inner.w * 0.055);
  ctx.stroke();

  // Cylindrical round-body shade
  const sg = ctx.createLinearGradient(inner.x, 0, inner.x + inner.w, 0);
  sg.addColorStop(0, alpha(lighten(c.glass, 0.7), 0.18));
  sg.addColorStop(0.3, alpha(lighten(c.glass, 0.7), 0));
  sg.addColorStop(0.7, alpha(darken(c.bgDeep, 0.6), 0));
  sg.addColorStop(1, alpha(darken(c.bgDeep, 0.6), 0.24));
  ctx.fillStyle = sg;
  ctx.fillRect(inner.x, py, inner.w, ph);
  ctx.restore();

  drawGlassFront(ctx, c, g, { shade: 0 });
  if (o.cap !== false) {
    const capCol = toneOf(c, o.capTone, mix(c.water, c.bgDeep, 0.22));
    drawScrewCap(ctx, c, x, y - capH + Math.round(capH * 0.36), w, capH, capCol);
  }
  return { g, col: colBox };
}

/**
 * Benchtop centrifuge (upgraded with CentrifugeBenchKit.js Quill chassis + paintSpunTube).
 * (x, y) is centre, r is housing radius.
 * Supports:
 *   - Default compact rotor chassis (`style !== 'cutaway'`) with bevelled Quill shell,
 *     swept motion streaks, hub direction arrow, screw-capped tubes, and stratified paintSpunTube inset.
 *   - Front-cutaway swing-out benchtop centrifuge (`style === 'cutaway'`) with rubber feet,
 *     domed/open lid, cutaway bowl, spindle yoke, swing-out buckets holding paintSpunTube tubes,
 *     and front digital RPM readout plate.
 * o: { rpm = 3000, t = 0, tubes = 6, progress = 0.7, pelletTone = c.s5, superTone = c.s2,
 *      showInset = true, style = 'rotor' | 'cutaway', lid = 0 }
 */
export function drawCentrifuge(ctx, c, x, y, r, o = {}) {
  const rpm = Math.max(0, o.rpm ?? 3000);
  const t = o.t ?? 0;
  const nTubes = Math.max(2, Math.min(8, o.tubes ?? 6));
  const progress = clamp01(o.progress ?? 0.7);
  const pelletCol = toneOf(c, o.pelletTone, c.s5);
  const superCol = toneOf(c, o.superTone, c.s2);
  const met = metalCol(c);
  const L = lookOf();
  const omega = (rpm / 500) * 1.4;
  const omega01 = clamp01(rpm / 5000);
  const angle = t * omega;

  if (o.style === 'cutaway') {
    const W = o.w ?? r * 3.2;
    const H = o.h ?? r * 2.15;
    const base = y + H / 2;
    const x0 = x - W / 2;
    const bottom = base - 6;
    const top = bottom - H;
    const lid = clamp01(o.lid ?? 0);
    const sw = clamp01(o.swing ?? omega01);
    const phi = (Math.PI / 2) * (sw * sw * (3 - 2 * sw));
    const arm = W * 0.1;
    const bw = Math.max(18, W * 0.105);
    const bh = Math.max(46, H * 0.46);
    const ch = { x0: x0 + 10, x1: x0 + W - 10, y0: top + 8, y1: bottom - H * 0.22, r: Math.min(32, W * 0.14) };
    const hub = { x, y: ch.y0 + H * 0.18 };
    const shell = mix(c.raised, c.stroke, 0.35);
    const lidCol = mix(c.shape, c.raised, 0.18);
    const well = darken(mix(c.stroke, c.label, 0.3), 0.58);
    const steel = lighten(c.stroke, 0.38);
    const frames = [
      { x: x + arm, y: hub.y, a: -phi },
      { x: x - arm, y: hub.y, a: phi },
    ];

    ctx.save();
    drawShadow(ctx, c, x, base + 2, W * 0.48, 7);
    ctx.fillStyle = darken(shell, 0.5);
    for (const dx of [-0.4, -0.15, 0.15, 0.4]) {
      rr(ctx, x + dx * W - 8, bottom - 2, 16, 8, 3);
      ctx.fill();
    }
    // Rounded chassis shell
    rr(ctx, x0, top, W, H, 16 * L.radius);
    ctx.fillStyle = shell;
    ctx.fill();
    ctx.save();
    rr(ctx, x0, top, W, H, 16 * L.radius);
    ctx.clip();
    ctx.fillStyle = darken(shell, 0.12);
    ctx.fillRect(x0, bottom - H * 0.2, W, H * 0.2);
    if (L.gloss > 0) {
      ctx.fillStyle = alpha(lighten(shell, 0.5), 0.55 * L.gloss);
      ctx.fillRect(x0, top, W, 3);
    }
    ctx.restore();
    rr(ctx, x0, top, W, H, 16 * L.radius);
    ctx.strokeStyle = alpha(darken(shell, 0.45), 0.9);
    ctx.lineWidth = 2.4 * L.rim;
    ctx.stroke();

    // Cutaway bowl
    const bowl = () => {
      ctx.beginPath();
      ctx.moveTo(ch.x0, ch.y0);
      ctx.lineTo(ch.x1, ch.y0);
      ctx.lineTo(ch.x1, ch.y1 - ch.r);
      ctx.quadraticCurveTo(ch.x1, ch.y1, ch.x1 - ch.r, ch.y1);
      ctx.lineTo(ch.x0 + ch.r, ch.y1);
      ctx.quadraticCurveTo(ch.x0, ch.y1, ch.x0, ch.y1 - ch.r);
      ctx.closePath();
    };
    bowl();
    const bg = ctx.createLinearGradient(0, ch.y0, 0, ch.y1);
    bg.addColorStop(0, lighten(well, 0.1));
    bg.addColorStop(1, darken(well, 0.25));
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.save();
    bowl();
    ctx.clip();

    // Spindle post
    ctx.fillStyle = darken(steel, 0.2);
    rr(ctx, x - 4, hub.y, 8, ch.y1 - hub.y - 6, 3);
    ctx.fill();

    // Swept ring + buckets with paintSpunTube
    const reach = Math.max(arm + bw / 2, arm + Math.sin(phi) * bh + Math.cos(phi) * bw / 2);
    const ringY = hub.y + Math.cos(phi) * bh * 0.55;
    const ry = 8 + 9 * Math.sin(phi);
    if (omega01 > 0.02) {
      ctx.strokeStyle = alpha(steel, 0.12 + 0.16 * omega01);
      ctx.lineWidth = bw * 0.8;
      ctx.beginPath();
      ctx.ellipse(x, ringY, Math.max(8, reach - bw * 0.35), ry, 0, Math.PI, TAU);
      ctx.stroke();
    }
    for (let i = 0; i < 2; i++) {
      const f = frames[i];
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.a);
      ctx.strokeStyle = steel;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(-bw / 2 + 2, 8); ctx.lineTo(0, 0); ctx.lineTo(bw / 2 - 2, 8);
      ctx.stroke();
      const tw = bw - 8;
      paintSpunTube(ctx, c, -tw / 2, 12, tw, bh - 16, {
        progress, pelletTone: pelletCol, superTone: superCol, cap: true, wall: 2.5,
      });
      ctx.beginPath();
      ctx.moveTo(-bw / 2, 7);
      ctx.lineTo(-bw / 2, bh - bw / 2);
      ctx.arc(0, bh - bw / 2, bw / 2, Math.PI, 0, true);
      ctx.lineTo(bw / 2, 7);
      ctx.strokeStyle = steel;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
    // Rotor yoke & hub
    ctx.fillStyle = steel;
    rr(ctx, x - arm - 5, hub.y - 5, (arm + 5) * 2, 10, 5);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, hub.y, 8, 0, TAU);
    ctx.fillStyle = lighten(steel, 0.2);
    ctx.fill();
    ctx.strokeStyle = alpha(darken(steel, 0.5), 0.8);
    ctx.lineWidth = 1.4;
    ctx.stroke();

    if (omega01 > 0.02) {
      const slen = 0.25 + 0.45 * omega01;
      ctx.lineCap = 'round';
      for (let k = 0; k < 4; k++) {
        const a0 = ((angle + (k * Math.PI) / 2) % TAU + TAU) % TAU;
        if (a0 > Math.PI) continue;
        ctx.strokeStyle = alpha(lighten(steel, 0.5), 0.25 + 0.42 * omega01);
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(x, ringY, reach, ry + 3, 0, Math.max(0, a0 - slen), a0);
        ctx.stroke();
      }
    }
    ctx.restore();

    bowl();
    ctx.strokeStyle = alpha(lighten(shell, 0.35), 0.9);
    ctx.lineWidth = 3;
    ctx.stroke();

    // Closed domed lid
    if (lid <= 0.05) {
      rr(ctx, x0 + 2, top - 11, W - 4, 18, 9 * L.radius);
      ctx.fillStyle = lidCol;
      ctx.fill();
      ctx.strokeStyle = alpha(darken(lidCol, 0.45), 0.9);
      ctx.lineWidth = 2 * L.rim;
      ctx.stroke();
      rr(ctx, x - 22, top + 2, 44, 7, 3.5);
      ctx.fillStyle = darken(lidCol, 0.3);
      ctx.fill();
    }

    // Front readout bezel + LED
    const py = bottom - H * 0.18;
    const plate = darken(c.stroke, 0.68);
    rr(ctx, x0 + 16, py, W * 0.44, 22, 5);
    ctx.fillStyle = plate;
    ctx.fill();
    ctx.font = font(c, 700, 14, true);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = omega01 > 0.02 ? lighten(c.good, 0.35) : alpha(lighten(c.good, 0.35), 0.45);
    ctx.fillText(`${Math.round(rpm)} rpm`, x0 + 16 + W * 0.44 - 6, py + 11);
    ctx.beginPath();
    ctx.arc(x0 + W - 42, py + 10, 5, 0, TAU);
    ctx.fillStyle = omega01 > 0.02 ? c.good : darken(shell, 0.3);
    ctx.fill();
    ctx.restore();
    return { cx: x, cy: y, r, angle, hub, chamber: ch };
  }

  // Default compact Quill rotor chassis + stratified paintSpunTube inset
  const shell = mix(c.raised, c.stroke, 0.32);
  const well = darken(mix(c.stroke, c.label, 0.28), 0.58);
  const steel = lighten(c.stroke, 0.34);

  ctx.save();
  drawShadow(ctx, c, x, y + r * 0.14, r * 1.02, r * 0.94);

  // Chunky Quill bevelled chassis lip + outer housing ring
  if (L.lip > 0) {
    ctx.beginPath();
    ctx.arc(x, y + 4 * L.lip, r, 0, TAU);
    ctx.fillStyle = darken(shell, 0.45);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = shell;
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.clip();
  // Lower-right cushion shade & top-left gloss on chassis bezel
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.arc(x - r * 0.18, y - r * 0.18, r * 0.98, 0, TAU, true);
  ctx.fillStyle = alpha(darken(shell, 0.25), 0.65);
  ctx.fill('evenodd');
  if (L.gloss > 0) {
    ctx.beginPath();
    ctx.arc(x, y, r * 0.92, -Math.PI * 0.84, -Math.PI * 0.42);
    ctx.strokeStyle = alpha(lighten(shell, 0.55), 0.72 * L.gloss);
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.strokeStyle = darken(shell, 0.45);
  ctx.lineWidth = 3 * L.rim;
  ctx.stroke();

  // Inner cutaway rotor bowl with depth gradient
  ctx.beginPath();
  ctx.arc(x, y, r * 0.84, 0, TAU);
  const bg = ctx.createRadialGradient(x - r * 0.15, y - r * 0.15, r * 0.1, x, y, r * 0.84);
  bg.addColorStop(0, lighten(well, 0.14));
  bg.addColorStop(1, darken(well, 0.28));
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = alpha(lighten(shell, 0.32), 0.85);
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Swept motion streaks at active RPM
  if (rpm > 400) {
    const streakA = clamp01((rpm - 400) / 5000);
    ctx.lineCap = 'round';
    ctx.strokeStyle = alpha(steel, 0.12 + 0.18 * streakA);
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.62, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = alpha(lighten(c.accent, 0.3), 0.24 + 0.42 * streakA);
    ctx.lineWidth = 3;
    const sweepLen = 0.45 + 0.55 * streakA;
    for (let k = 0; k < 3; k++) {
      const a0 = angle + (k * TAU) / 3;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.68, a0, a0 + sweepLen);
      ctx.stroke();
    }
  }

  // Rotor spider arms + stratified screw-capped swing tubes
  const swing = clamp01(rpm / 4000);
  const capCol = mix(c.water, c.bgDeep, 0.22);
  for (let i = 0; i < nTubes; i++) {
    const a = angle + (i * TAU) / nTubes;
    const tx = x + Math.cos(a) * r * (0.48 + 0.13 * swing);
    const ty = y + Math.sin(a) * r * (0.48 + 0.13 * swing);
    ctx.strokeStyle = darken(steel, 0.32);
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.strokeStyle = steel;
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Swinging tube oriented radially outward (pellet packs toward outer rim!)
    ctx.save();
    ctx.translate(tx, ty);
    ctx.rotate(a);
    rr(ctx, -8, -5.5, 19, 11, 5.5);
    ctx.fillStyle = mix(pelletCol, superCol, 0.45 + 0.45 * progress);
    ctx.fill();
    if (progress > 0.08) {
      const pelW = 3 + progress * 4.5;
      rr(ctx, 10 - pelW, -4.2, pelW, 8.4, 3);
      ctx.fillStyle = pelletCol;
      ctx.fill();
    }
    rr(ctx, -8, -5.5, 19, 11, 5.5);
    ctx.strokeStyle = alpha(c.glass, 0.92);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    // Screw cap at inner mouth
    rr(ctx, -11, -5, 5, 10, 2);
    ctx.fillStyle = capCol;
    ctx.fill();
    ctx.restore();
  }

  // Central spindle hub + active indicator LED
  ctx.beginPath();
  ctx.arc(x, y, r * 0.23, 0, TAU);
  ctx.fillStyle = steel;
  ctx.fill();
  ctx.strokeStyle = darken(met, 0.42);
  ctx.lineWidth = 2.4 * L.rim;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.09, 0, TAU);
  ctx.fillStyle = rpm > 100 ? c.good : darken(met, 0.35);
  ctx.fill();

  // Digital RPM bezel plate under housing
  const plateW = Math.max(94, r * 1.45);
  const plateH = 22;
  const px = x - plateW / 2;
  const py = y + r + 5;
  rr(ctx, px, py, plateW, plateH, 6 * L.radius);
  ctx.fillStyle = darken(c.stroke, 0.68);
  ctx.fill();
  ctx.strokeStyle = darken(shell, 0.4);
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(px + 11, py + plateH / 2, 3.6, 0, TAU);
  ctx.fillStyle = rpm > 100 ? c.good : darken(shell, 0.3);
  ctx.fill();
  ctx.font = font(c, 700, 14, true);
  ctx.fillStyle = rpm > 100 ? lighten(c.good, 0.32) : alpha(c.labelMuted, 0.7);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${Math.round(rpm)} RPM`, px + plateW - 8, py + plateH / 2 + 0.5);

  // Superior stratified paintSpunTube side inset
  if (o.showInset !== false) {
    const ix = x + r + 18;
    const iy = y - r * 0.56;
    const tw = 28;
    const th = r * 1.18;
    paintSpunTube(ctx, c, ix, iy, tw, th, {
      progress,
      pelletTone: pelletCol,
      superTone: superCol,
      cap: true,
      wall: 3,
      shadow: false,
    });
    ctx.font = font(c, 700, 14);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('Pellet', ix + tw / 2, iy + th + 6);
  }
  ctx.restore();
  return { cx: x, cy: y, r, angle };
}

const FILTER_SPECS = {
  MF: { porePx: 14, cutoff: '0.1\u201310 \u00b5m (Microfiltration)', passLevel: 2 },
  UF: { porePx: 9, cutoff: '1\u2013100 nm (Ultrafiltration)', passLevel: 1 },
  NF: { porePx: 5.5, cutoff: '0.5\u20132 nm (Nanofiltration)', passLevel: 0.5 },
  RO: { porePx: 2.8, cutoff: '< 0.5 nm (Reverse Osmosis)', passLevel: 0 },
};

/**
 * Membrane pressure filtration cross-section (MF / UF / NF / RO pores vs solute sizes).
 * o: { mode = 'UF' | 'MF' | 'NF' | 'RO', pressureBar = 5, t = 0, seed = 23 }
 */
export function drawPressureFilter(ctx, c, x, y, w, h, o = {}) {
  const mode = FILTER_SPECS[o.mode] ? o.mode : 'UF';
  const spec = FILTER_SPECS[mode];
  const pBar = o.pressureBar ?? 5;
  const t = o.t ?? 0;
  const L = lookOf();
  const memX = x + w * 0.56;
  const memW = 12;

  ctx.save();
  // Outer pressure housing
  solidRect(ctx, x, y, w, h, 10, c.bgSurface, { lw: 2.2, rim: c.stroke });
  // Feed (left) and permeate (right) fluid chambers
  ctx.fillStyle = alpha(c.water, 0.24);
  ctx.fillRect(x + 4, y + 4, memX - x - 4, h - 8);
  ctx.fillStyle = alpha(lighten(c.water, 0.25), 0.14);
  ctx.fillRect(memX + memW, y + 4, x + w - memX - memW - 4, h - 8);

  // Porous membrane slab with mode-scaled pores
  const pores = Math.max(4, Math.floor((h - 20) / (spec.porePx + 10)));
  const pitch = (h - 16) / pores;
  const barH = Math.max(3, pitch - spec.porePx);
  ctx.fillStyle = c.s5;
  ctx.strokeStyle = darken(c.s5, 0.35);
  ctx.lineWidth = 1.4 * L.rim;
  for (let i = 0; i <= pores; i++) {
    const by = y + 4 + i * pitch - barH / 2;
    const bh = i === 0 || i === pores ? barH / 2 + 4 : barH;
    const top = Math.max(y + 4, by);
    const bot = Math.min(y + h - 4, by + bh);
    if (bot > top) {
      rr(ctx, memX, top, memW, bot - top, 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Deterministic seeded solutes of 3 sizes + water solvent particles
  const rnd = mulberry32(o.seed ?? 23);
  const particles = [
    { size: 7.5, level: 3, col: c.s6, count: 6 },   // bacteria / suspended solids
    { size: 4.8, level: 2, col: c.s2, count: 9 },   // proteins / macromolecules
    { size: 2.8, level: 1, col: c.s4, count: 12 },  // multivalent / salt ions
    { size: 1.9, level: 0, col: c.water, count: 16 }, // water molecules
  ];
  for (const grp of particles) {
    const passes = grp.level <= spec.passLevel;
    for (let i = 0; i < grp.count; i++) {
      const baseU = (rnd() + t * (0.18 + 0.04 * clamp(pBar / 10, 0.2, 2))) % 1;
      const py = y + 12 + rnd() * (h - 24);
      let px;
      if (passes) {
        px = x + 16 + baseU * (w - 30);
      } else {
        // Blocked solutes accumulate near the upstream membrane face
        const span = memX - x - 20 - grp.size;
        const bounce = baseU < 0.78 ? baseU / 0.78 : 1 - (baseU - 0.78) * 0.4;
        px = x + 14 + clamp01(bounce) * span;
      }
      ctx.beginPath();
      ctx.arc(px, py, grp.size, 0, TAU);
      ctx.fillStyle = alpha(grp.col, 0.9);
      ctx.fill();
      ctx.strokeStyle = darken(grp.col, 0.35);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // Transmembrane pressure arrow + mode pill
  pill(ctx, c, `${mode} \u2022 ${pBar} bar`, x + w / 2, y - 16, { variant: 'tint', tone: c.accent, size: 14, display: true });
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(spec.cutoff, x + w / 2, y + h + 6);
  ctx.restore();
  return { membraneX: memX, mode, cutoffLabel: spec.cutoff };
}

/**
 * Reaction state overlays inside any SimGlass glassBox() g:
 * effervescence bubbles, settling precipitate, vapour/fumes, and optional pH tint.
 * o: { level = 0.5, bubbles = 0, bubbleTone, precipitate = 0, precipTone = c.warning,
 *      fumes = 0, fumeTone = c.labelMuted, phColor, t = 0, seed = 9 }
 */
export function drawReactionState(ctx, c, g, o = {}) {
  const { inner } = g;
  const level = clamp01(o.level ?? 0.5);
  const sy = g.floor - inner.h * level;
  const t = o.t ?? 0;
  const rnd = mulberry32(o.seed ?? 9);

  ctx.save();
  // Optional pH indicator overlay tint inside liquid
  if (o.phColor) {
    drawGlassLiquid(ctx, c, g, { level, fill: o.phColor, opacity: o.phOpacity ?? 0.78 });
  }

  // Settling precipitate layer + granular crystals
  const precip = clamp01(o.precipitate ?? 0);
  if (precip > 0.01) {
    const pCol = toneOf(c, o.precipTone, c.warning);
    drawGlassBand(ctx, c, g, {
      from: 0,
      to: Math.min(level * 0.65, 0.04 + precip * 0.22),
      fill: pCol,
      opacity: 0.92,
      edge: precip > 0.65 ? 'sharp' : 'soft',
    });
    ctx.save();
    glassPath(ctx, g, inner);
    ctx.clip();
    const grains = Math.round(14 + precip * 24);
    for (let i = 0; i < grains; i++) {
      const gx = inner.x + 4 + rnd() * (inner.w - 8);
      const gy = lerp(sy + 4, g.floor - 3, clamp01(0.4 + precip * 0.55 + (rnd() - 0.5) * 0.45));
      ctx.beginPath();
      ctx.arc(gx, gy, 1.4 + rnd() * 1.4, 0, TAU);
      ctx.fillStyle = alpha(lighten(pCol, 0.2), 0.75);
      ctx.fill();
    }
    ctx.restore();
  }

  // Rising effervescence bubbles strictly clipped to cavity & liquid height
  const bub = clamp01(o.bubbles ?? 0);
  if (bub > 0.01 && level > 0.04) {
    const bCol = toneOf(c, o.bubbleTone, lighten(c.glass, 0.6));
    const count = Math.round(6 + bub * 26);
    ctx.save();
    glassPath(ctx, g, inner);
    ctx.clip();
    for (let i = 0; i < count; i++) {
      const phase = (rnd() + t * (0.45 + rnd() * 0.65)) % 1;
      const by = lerp(g.floor - 4, sy + 2, phase);
      const walls = wallsAt(g, by) ?? [inner.x, inner.x + inner.w];
      const pad = 5;
      const bx = lerp(walls[0] + pad, walls[1] - pad, rnd()) + Math.sin(t * 5 + i) * 2;
      const br = 1.6 + rnd() * 2.8 * (0.6 + 0.4 * bub);
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, TAU);
      ctx.fillStyle = alpha(bCol, 0.35);
      ctx.fill();
      ctx.strokeStyle = alpha(bCol, 0.85);
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Rising vapour / fumes curling out of the vessel mouth
  const fumes = clamp01(o.fumes ?? 0);
  if (fumes > 0.01) {
    const fCol = toneOf(c, o.fumeTone, c.labelMuted);
    const puffs = Math.round(3 + fumes * 5);
    for (let i = 0; i < puffs; i++) {
      const u = ((i / puffs) + t * 0.38) % 1;
      const fx = g.cx + Math.sin(u * 5 + i * 1.7) * (8 + u * 16);
      const fy = g.y - 6 - u * (38 + fumes * 32);
      const fr = (6 + u * 13) * (0.7 + 0.3 * fumes);
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0, TAU);
      ctx.fillStyle = alpha(fCol, (1 - u) * 0.32 * fumes);
      ctx.fill();
    }
  }
  ctx.restore();
}

// -- 4. Promoted Column Chromatography & Discharge Tube Apparatus ----------------

function drawFocusBox(ctx, c, x, y, w, h, r = 12) {
  const light = luma(c.bgDeep) > 0.5;
  const col = c.annot ?? c.gold ?? c.accent;
  ctx.save();
  rr(ctx, x - 4, y - 4, w + 8, h + 8, r + 3);
  ctx.fillStyle = alpha(col, light ? 0.14 : 0.18);
  ctx.fill();
  ctx.strokeStyle = alpha(col, light ? 0.85 : 0.92);
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

function drawWoolPlug(ctx, c, x, y, w, h, seed, light) {
  const base = light ? mix(c.gold, c.bgSurface, 0.62) : mix(c.gold, c.label, 0.42);
  const rim = darken(base, 0.28);
  const rnd = mulberry32(seed);
  ctx.save();
  rr(ctx, x + 1, y, w - 2, h, Math.min(6, h * 0.45));
  ctx.fillStyle = alpha(base, 0.92);
  ctx.fill();
  ctx.strokeStyle = alpha(rim, 0.55);
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.strokeStyle = alpha(lighten(base, 0.35), 0.72);
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 10; i++) {
    const sx = x + 4 + rnd() * Math.max(4, w - 12);
    const sy = y + 2 + rnd() * Math.max(2, h - 4);
    const ex = sx + (rnd() - 0.5) * 14;
    const ey = sy + (rnd() - 0.5) * 4;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(clamp(ex, x + 3, x + w - 3), clamp(ey, y + 2, y + h - 2));
    ctx.stroke();
  }
  ctx.restore();
}

function drawColumnStopcock(ctx, c, cx, y, open, light) {
  const L = lookOf();
  const body = light ? mix(c.stroke, c.bgSurface, 0.25) : mix(c.labelMuted, c.bgSurface, 0.3);
  const rim = darken(body, 0.4);
  const handleCol = open ? (c.good ?? c.s3) : (c.proton ?? c.s6);
  ctx.save();
  rr(ctx, cx - 13, y - 5.5, 26, 11, 4.5 * L.radius);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = rim;
  ctx.lineWidth = 2 * L.rim;
  ctx.stroke();
  rr(ctx, cx - 18, y - 4, 6, 8, 3);
  ctx.fillStyle = darken(body, 0.16);
  ctx.fill();
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.6 * L.rim;
  ctx.stroke();
  const hx = cx + 18;
  if (open) rr(ctx, hx - 3.8, y - 12, 7.6, 24, 3.5);
  else rr(ctx, hx - 10, y - 4.2, 20, 8.4, 3.5);
  ctx.fillStyle = handleCol;
  ctx.fill();
  ctx.strokeStyle = darken(handleCol, 0.35);
  ctx.lineWidth = 1.8 * L.rim;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(hx, y, 2.8, 0, TAU);
  ctx.fillStyle = lighten(handleCol, 0.38);
  ctx.fill();
  ctx.restore();
}

function drawColumnDrop(ctx, x, y, r, col) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x, y - r * 1.45);
  ctx.bezierCurveTo(x + r * 0.95, y - r * 0.2, x + r, y + r * 0.85, x, y + r);
  ctx.bezierCurveTo(x - r, y + r * 0.85, x - r * 0.95, y - r * 0.2, x, y - r * 1.45);
  ctx.closePath();
  ctx.fillStyle = col;
  ctx.fill();
  ctx.strokeStyle = darken(col, 0.32);
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x - r * 0.28, y + r * 0.12, r * 0.24, 0, TAU);
  ctx.fillStyle = alpha(lighten(col, 0.65), 0.85);
  ctx.fill();
  ctx.restore();
}

/**
 * Gravity-fed Column Chromatography apparatus (promoted from ChromatoColumn.js):
 * upright glass column with silica/alumina packing, fibrous glass wool plugs, separating
 * eluent bands (yFrac 0 = top -> 1 = bottom), rotatable stopcock, accelerating droplets,
 * and collecting conical flask.
 * o: { packingHeight = 'tall' | 'short' | number, eluentLevel = 0.62, solventColor,
 *      solventTone, topWool = true, bottomWool = true,
 *      bands: [{ yFrac, thickness?, color?, tone?, colorKey?, label? }],
 *      stopcockOpen = false, dropPhase = 0, dropColor, flaskFill = 0, flaskColor,
 *      flaskSwapOffset = 0, flaskLabel, showStand = true, focusId, labelSize = 15 }
 */
export function drawChromatoColumn(ctx, c, x, y, w, h, o = {}) {
  const light = luma(c.bgDeep) > 0.5;
  const L = lookOf();
  const focusId = o.focusId ?? null;
  const labelSize = o.labelSize ?? 15;
  const bands = Array.isArray(o.bands) ? o.bands.slice(0, 4) : [];
  const hasLabels = bands.some((b) => b.label);

  const colCx = x + Math.round(w * (hasLabels ? 0.37 : 0.5));
  const colW = clamp(Math.round(w * 0.24), 38, 66);
  const colTopY = y + 12;
  const barrelH = Math.round(h * 0.52);
  const taperH = Math.max(18, Math.round(h * 0.058));
  const stemH = Math.max(22, Math.round(h * 0.072));
  const barrelBotY = colTopY + barrelH;
  const stopcockY = barrelBotY + taperH + Math.round(stemH * 0.42);
  const tipY = barrelBotY + taperH + stemH;

  const flaskH = Math.max(56, Math.round(h - (tipY - y) - 22));
  const flaskW = Math.max(60, Math.round(flaskH * 0.94));
  const flaskBaseY = y + h - 8;
  const flaskY = flaskBaseY - flaskH;
  const swapPx = (o.flaskSwapOffset ?? 0) * (flaskW + 24);
  const flaskX = colCx - flaskW / 2 + swapPx;

  const wall = 4;
  const innerX = colCx - colW / 2 + wall;
  const innerW = colW - wall * 2;
  const bottomWoolH = o.bottomWool === false ? 0 : 12;
  const bottomWoolY = barrelBotY - bottomWoolH - 2;

  const packFrac = typeof o.packingHeight === 'number'
    ? clamp01(o.packingHeight)
    : (o.packingHeight === 'short' ? 0.44 : 0.68);
  const packH = Math.max(22, Math.round((barrelH - 22 - bottomWoolH) * packFrac));
  const packTopY = bottomWoolY - packH;
  const topWoolH = o.topWool === false ? 0 : 8;
  const topWoolY = packTopY - topWoolH;

  const eluentLevel = clamp01(o.eluentLevel ?? 0.62);
  const eluentMaxH = Math.max(10, topWoolY - (colTopY + 10));
  const eluentH = eluentMaxH * eluentLevel;
  const eluentTopY = topWoolY - eluentH;
  const solventCol = o.solventColor ?? toneOf(c, o.solventTone, c.water);

  const boxes = {
    column: { x: colCx - colW / 2 - 5, y: colTopY - 4, w: colW + 10, h: tipY - colTopY + 8 },
    eluent: { x: innerX - 4, y: Math.max(colTopY + 6, eluentTopY - 4), w: innerW + 8, h: Math.max(20, topWoolY - eluentTopY + 8) },
    packing: { x: innerX - 4, y: packTopY - 4, w: innerW + 8, h: packH + 8 },
    bands: { x: innerX - 4, y: packTopY, w: innerW + 8, h: packH },
    wool: { x: innerX - 4, y: bottomWoolY - 4, w: innerW + 8, h: bottomWoolH + 8 },
    stopcock: { x: colCx - 22, y: stopcockY - 15, w: 54, h: 30 },
    drops: { x: colCx - 14, y: tipY, w: 28, h: Math.max(16, flaskY - tipY + 10) },
    flask: { x: flaskX - 4, y: flaskY - 4, w: flaskW + 8, h: flaskH + 8 },
  };

  ctx.save();
  // 1. Optional retort stand + bosshead clamp
  if (o.showStand !== false) {
    const rodX = Math.max(x + 12, colCx - colW * 0.5 - 32);
    const steel = light ? mix(c.stroke, c.glass, 0.22) : mix(c.labelMuted, c.glass, 0.2);
    const steelRim = darken(steel, 0.42);
    const clampY = colTopY + Math.round(barrelH * 0.24);
    drawShadow(ctx, c, rodX + 22, flaskBaseY + 2, 36, 4);
    rr(ctx, rodX - 12, flaskBaseY - 8, 74, 8, 4);
    ctx.fillStyle = darken(steel, 0.16);
    ctx.fill();
    ctx.strokeStyle = steelRim;
    ctx.lineWidth = 1.8 * L.rim;
    ctx.stroke();
    rr(ctx, rodX - 4, colTopY - 4, 8, flaskBaseY - colTopY - 4, 3.5);
    ctx.fillStyle = steel;
    ctx.fill();
    ctx.fillStyle = alpha(lighten(steel, 0.35), 0.55);
    ctx.fillRect(rodX - 2, colTopY, 2, flaskBaseY - colTopY - 10);
    ctx.strokeStyle = steelRim;
    ctx.lineWidth = 1.8 * L.rim;
    ctx.stroke();
    rr(ctx, rodX + 2, clampY - 3.5, colCx - colW / 2 - rodX, 7, 3);
    ctx.fillStyle = darken(steel, 0.1);
    ctx.fill();
    ctx.strokeStyle = steelRim;
    ctx.lineWidth = 1.6 * L.rim;
    ctx.stroke();
    rr(ctx, rodX - 7, clampY - 8, 14, 16, 3.5);
    ctx.fillStyle = darken(steel, 0.26);
    ctx.fill();
    ctx.strokeStyle = steelRim;
    ctx.lineWidth = 1.8 * L.rim;
    ctx.stroke();
  }

  // 2. Column glass silhouette
  const colLeft = colCx - colW / 2;
  const colRight = colCx + colW / 2;
  const stemHalf = 5;
  const traceOuter = () => {
    ctx.beginPath();
    ctx.moveTo(colLeft - 4.5, colTopY);
    ctx.quadraticCurveTo(colLeft, colTopY + 5, colLeft, colTopY + 9);
    ctx.lineTo(colLeft, barrelBotY);
    ctx.lineTo(colCx - stemHalf, barrelBotY + taperH);
    ctx.lineTo(colCx - stemHalf, tipY);
    ctx.lineTo(colCx + stemHalf, tipY);
    ctx.lineTo(colCx + stemHalf, barrelBotY + taperH);
    ctx.lineTo(colRight, barrelBotY);
    ctx.lineTo(colRight, colTopY + 9);
    ctx.quadraticCurveTo(colRight, colTopY + 5, colRight + 4.5, colTopY);
    ctx.closePath();
  };
  traceOuter();
  const glassBack = ctx.createLinearGradient(colLeft, 0, colRight, 0);
  glassBack.addColorStop(0, alpha(darken(c.glass, 0.12), light ? 0.3 : 0.28));
  glassBack.addColorStop(0.2, alpha(c.glass, light ? 0.12 : 0.1));
  glassBack.addColorStop(0.8, alpha(c.glass, light ? 0.1 : 0.08));
  glassBack.addColorStop(1, alpha(darken(c.glass, 0.22), light ? 0.36 : 0.34));
  ctx.fillStyle = glassBack;
  ctx.fill();

  // 3. Column interior contents (clipped to barrel)
  ctx.save();
  ctx.beginPath();
  ctx.rect(innerX, colTopY + 5, innerW, barrelBotY - colTopY - 3);
  ctx.clip();

  // 3a. Silica/alumina stationary-phase packing
  const packFill = light ? mix(c.bgSurface, c.setParchment ?? c.gold, 0.18) : mix(c.label, c.bgSurface, 0.24);
  const packGrad = ctx.createLinearGradient(innerX, 0, innerX + innerW, 0);
  packGrad.addColorStop(0, darken(packFill, 0.06));
  packGrad.addColorStop(0.28, lighten(packFill, 0.06));
  packGrad.addColorStop(0.76, packFill);
  packGrad.addColorStop(1, darken(packFill, 0.14));
  ctx.fillStyle = packGrad;
  ctx.fillRect(innerX, packTopY, innerW, packH);

  const rnd = mulberry32(73 + Math.round(packH));
  ctx.fillStyle = alpha(darken(packFill, 0.3), 0.25);
  const dotCount = Math.min(64, Math.round((innerW * packH) / 95));
  for (let i = 0; i < dotCount; i++) {
    const dx = innerX + 3 + rnd() * Math.max(2, innerW - 6);
    const dy = packTopY + 3 + rnd() * Math.max(2, packH - 6);
    ctx.beginPath();
    ctx.arc(dx, dy, 1.1, 0, TAU);
    ctx.fill();
  }

  // 3b. Separating horizontal colour bands
  const bandPositions = [];
  for (let i = 0; i < bands.length; i++) {
    const b = bands[i];
    const yf = clamp01(b.yFrac ?? 0.2);
    const bCol = b.color ?? (b.colorKey && c[b.colorKey]) ?? toneOf(c, b.tone, c.s2);
    const bThick = Math.max(9, Math.round((b.thickness ?? 0.13) * packH));
    const bCenterY = packTopY + bThick * 0.5 + yf * Math.max(0, packH - bThick);
    bandPositions.push({ band: b, cy: bCenterY, col: bCol });

    const bGrad = ctx.createLinearGradient(0, bCenterY - bThick * 0.7, 0, bCenterY + bThick * 0.7);
    bGrad.addColorStop(0, alpha(bCol, 0));
    bGrad.addColorStop(0.24, alpha(bCol, 0.88));
    bGrad.addColorStop(0.5, bCol);
    bGrad.addColorStop(0.76, alpha(darken(bCol, 0.1), 0.88));
    bGrad.addColorStop(1, alpha(bCol, 0));
    ctx.fillStyle = bGrad;
    ctx.fillRect(innerX, bCenterY - bThick * 0.7, innerW, bThick * 1.4);
  }

  // 3c. Glass wool plugs
  if (bottomWoolH > 0) drawWoolPlug(ctx, c, innerX, bottomWoolY, innerW, bottomWoolH, 101, light);
  if (topWoolH > 0) drawWoolPlug(ctx, c, innerX, topWoolY, innerW, topWoolH, 211, light);

  // 3d. Mobile-phase eluent with concave meniscus
  if (eluentH > 2) {
    const eluGrad = ctx.createLinearGradient(innerX, eluentTopY, innerX + innerW, topWoolY);
    eluGrad.addColorStop(0, alpha(darken(solventCol, 0.12), 0.72));
    eluGrad.addColorStop(0.35, alpha(lighten(solventCol, 0.15), 0.65));
    eluGrad.addColorStop(1, alpha(darken(solventCol, 0.18), 0.78));
    ctx.fillStyle = eluGrad;
    ctx.beginPath();
    ctx.moveTo(innerX, eluentTopY - 3);
    ctx.quadraticCurveTo(colCx, eluentTopY + 4.5, innerX + innerW, eluentTopY - 3);
    ctx.lineTo(innerX + innerW, topWoolY);
    ctx.lineTo(innerX, topWoolY);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = alpha(lighten(solventCol, 0.55), 0.9);
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(innerX + 1, eluentTopY - 2.5);
    ctx.quadraticCurveTo(colCx, eluentTopY + 4, innerX + innerW - 1, eluentTopY - 2.5);
    ctx.stroke();
  }

  // 3D edge shade + specular streak
  const cylShade = ctx.createLinearGradient(innerX + innerW * 0.62, 0, innerX + innerW, 0);
  cylShade.addColorStop(0, alpha(darken(c.bgDeep, 0.35), 0));
  cylShade.addColorStop(1, alpha(darken(c.bgDeep, 0.35), light ? 0.16 : 0.3));
  ctx.fillStyle = cylShade;
  ctx.fillRect(innerX + innerW * 0.62, colTopY, innerW * 0.38, barrelH);
  if (L.gloss > 0) {
    rr(ctx, innerX + 3.5, colTopY + 12, 4.5, barrelH - 22, 2.5);
    ctx.fillStyle = alpha(lighten(c.glass, 0.72), (light ? 0.62 : 0.34) * L.gloss);
    ctx.fill();
  }
  ctx.restore();

  // Stem liquid + outer glass rim
  const dropCol = o.dropColor ?? solventCol;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(colLeft + wall, barrelBotY);
  ctx.lineTo(colCx - stemHalf + 2, barrelBotY + taperH);
  ctx.lineTo(colCx - stemHalf + 2, tipY - 2);
  ctx.lineTo(colCx + stemHalf - 2, tipY - 2);
  ctx.lineTo(colCx + stemHalf - 2, barrelBotY + taperH);
  ctx.lineTo(colRight - wall, barrelBotY);
  ctx.closePath();
  ctx.fillStyle = alpha(dropCol, o.stopcockOpen ? 0.78 : 0.42);
  ctx.fill();
  ctx.restore();

  traceOuter();
  ctx.strokeStyle = darken(c.glass, light ? 0.18 : 0.08);
  ctx.lineWidth = 2.8 * L.rim;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 4. Stopcock + falling droplets
  drawColumnStopcock(ctx, c, colCx, stopcockY, !!o.stopcockOpen, light);
  if (o.stopcockOpen) {
    const dropPhase = (((o.dropPhase ?? o.t ?? 0) % 1) + 1) % 1;
    const fallStart = tipY + 4;
    const fallEnd = flaskY + flaskH * 0.65;
    const fallSpan = Math.max(14, fallEnd - fallStart);
    for (let d = 0; d < 2; d++) {
      const du = (dropPhase + d * 0.5) % 1;
      const dy = fallStart + du * du * fallSpan;
      if (dy < flaskY + flaskH * 0.58) drawColumnDrop(ctx, colCx, dy, 4, dropCol);
    }
  }

  // 5. Collecting conical flask
  const flaskG = glassBox('flask', flaskX, flaskY, flaskW, flaskH, { wall: 3.5 });
  drawGlass(ctx, c, flaskG, { shadow: true });
  const flaskFill = clamp01(o.flaskFill ?? 0);
  if (flaskFill > 0.02) {
    drawGlassLiquid(ctx, c, flaskG, {
      level: flaskFill,
      fill: o.flaskColor ?? dropCol,
      opacity: 0.84,
      front: true,
    });
  } else {
    drawGlassFront(ctx, c, flaskG);
  }
  if (o.flaskLabel) {
    pill(ctx, c, o.flaskLabel, flaskX + flaskW / 2, flaskY + flaskH - 14, {
      variant: 'outline',
      tone: c.stroke,
      size: Math.max(14, labelSize - 1),
      display: true,
    });
  }

  // 6. De-collided side band callouts
  const labeled = bandPositions.filter((bp) => bp.band.label).sort((a, b) => a.cy - b.cy);
  if (labeled.length) {
    const fSize = Math.max(14, labelSize);
    const pillH = fSize + 7;
    const minStep = pillH + 5;
    const pillYs = labeled.map((bp) => bp.cy);
    for (let i = 1; i < pillYs.length; i++) {
      if (pillYs[i] - pillYs[i - 1] < minStep) pillYs[i] = pillYs[i - 1] + minStep;
    }
    const labelX = colRight + 14;
    for (let i = 0; i < labeled.length; i++) {
      const { band, cy, col } = labeled[i];
      const py = pillYs[i];
      ctx.font = font(c, 700, fSize, true);
      const maxPillW = Math.max(40, x + w - labelX - 4);
      const pillW = Math.min(maxPillW, ctx.measureText(band.label).width + 14);
      ctx.strokeStyle = darken(col, 0.25);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(colRight + 2, cy);
      ctx.lineTo(labelX - 3, py);
      ctx.stroke();
      if (L.lip > 0) {
        rr(ctx, labelX, py - pillH / 2 + 2 * L.lip, pillW, pillH, 7 * L.radius);
        ctx.fillStyle = darken(col, 0.35);
        ctx.fill();
      }
      rr(ctx, labelX, py - pillH / 2, pillW, pillH, 7 * L.radius);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = darken(col, 0.3);
      ctx.lineWidth = 1.8 * L.rim;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = inkOn(c, col);
      ctx.fillText(band.label, labelX + pillW / 2, py + 0.5);
    }
  }

  if (focusId && boxes[focusId]) {
    const fb = boxes[focusId];
    drawFocusBox(ctx, c, fb.x, fb.y, fb.w, fb.h, 12);
  }
  ctx.restore();
  return {
    boxes,
    bandY(yFrac) { return packTopY + clamp01(yFrac) * packH; },
    tipPos: { x: colCx, y: tipY },
    flaskCenter: { x: flaskX + flaskW / 2, y: flaskY + flaskH / 2 },
  };
}

/** Gas presets for drawDischargeTube (relative e/m deflection bendFactor). */
export const CANAL_GASES = Object.freeze({
  H2: Object.freeze({ id: 'H2', name: 'Hydrogen', ion: 'H+',  massAmu: 1,  bendFactor: 1.0,  glowKey: 's4' }),
  Ne: Object.freeze({ id: 'Ne', name: 'Neon',     ion: 'Ne+', massAmu: 20, bendFactor: 0.54, glowKey: 's8' }),
  N2: Object.freeze({ id: 'N2', name: 'Nitrogen', ion: 'N2+', massAmu: 28, bendFactor: 0.24, glowKey: 's5' }),
});

function drawPolarityBadge(ctx, c, x, y, sign, r, labelSize) {
  const isPos = sign > 0;
  const fill = isPos ? (c.proton ?? c.s6) : (c.electron ?? c.s1);
  const rim = darken(fill, 0.32);
  const L = lookOf();
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.beginPath();
  ctx.arc(x - r * 0.22, y - r * 0.25, r * 0.92, 0, TAU);
  ctx.fillStyle = alpha(lighten(fill, 0.22), 0.4);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.strokeStyle = rim;
  ctx.lineWidth = 2.2 * L.rim;
  ctx.stroke();
  ctx.font = font(c, 700, Math.max(14, Math.min(labelSize, Math.round(r * 1.45))), true);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = inkOn(c, fill);
  ctx.fillText(isPos ? '+' : '\u2212', x, y + 0.5);
  ctx.restore();
}

function drawTubeStand(ctx, c, x, tubeBottomY, baseY, light) {
  const L = lookOf();
  const steel = light ? mix(c.stroke, c.glass, 0.25) : mix(c.labelMuted, c.glass, 0.22);
  const rim = darken(steel, 0.4);
  const baseW = 42;
  const baseH = 11;
  const rodW = 9;
  ctx.save();
  drawShadow(ctx, c, x, baseY + 2, baseW * 0.62, 4);
  rr(ctx, x - rodW / 2, tubeBottomY - 4, rodW, Math.max(6, baseY - tubeBottomY + 2), 3.5);
  ctx.fillStyle = steel;
  ctx.fill();
  ctx.fillStyle = alpha(lighten(steel, 0.35), 0.55);
  ctx.fillRect(x - rodW / 2 + 2, tubeBottomY, 2.2, Math.max(3, baseY - tubeBottomY - 6));
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.8 * L.rim;
  ctx.stroke();
  rr(ctx, x - 13, tubeBottomY - 8, 26, 11, 5);
  ctx.fillStyle = darken(steel, 0.22);
  ctx.fill();
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.8 * L.rim;
  ctx.stroke();
  rr(ctx, x - baseW / 2, baseY - baseH, baseW, baseH, 5);
  ctx.fillStyle = darken(steel, 0.12);
  ctx.fill();
  ctx.fillStyle = alpha(lighten(steel, 0.3), 0.5);
  ctx.fillRect(x - baseW / 2 + 5, baseY - baseH + 2, baseW - 10, 2);
  ctx.strokeStyle = rim;
  ctx.lineWidth = 2 * L.rim;
  ctx.stroke();
  ctx.restore();
}

function tubeStreamPoint(u, startX, endX, holeY, plateX0, plateX1, signedBendPx) {
  const px = startX + (endX - startX) * u;
  if (Math.abs(signedBendPx) <= 0.01 || px <= plateX0) return { x: px, y: holeY };
  const plateLen = Math.max(1, plateX1 - plateX0);
  if (px <= plateX1) {
    const s = (px - plateX0) / plateLen;
    return { x: px, y: holeY + signedBendPx * s * s };
  }
  const slope = (2 * signedBendPx) / plateLen;
  return { x: px, y: holeY + signedBendPx + slope * (px - plateX1) };
}

/**
 * Cathode / Canal-Ray Glass Discharge Tube (promoted from DischargeTube.js):
 * left-to-right glass tube with solid anode (+), perforated cathode (-) with 3 apertures,
 * optional electric deflection plates (+ top, - bottom), parabolic ion/electron streams,
 * and glowing impact spots on the right screen.
 * o: { gas = 'H2' | 'Ne' | 'N2', mode = 'canal' | 'cathode', streamPhase = 0 (or t),
 *      platesOn = false, showPlates, deflectProgress = 1, beamAlpha = 1,
 *      showReference = false, showPumpPort = false, focusId = null,
 *      labels = true, labelSize = 18 }
 */
export function drawDischargeTube(ctx, c, x, y, w, h, o = {}) {
  const light = luma(c.bgDeep) > 0.5;
  const L = lookOf();
  const isCathode = o.mode === 'cathode';
  const gasKey = CANAL_GASES[o.gas] ? o.gas : 'H2';
  const gas = CANAL_GASES[gasKey];
  const beamCol = isCathode ? (c.electron ?? c.s7) : (c[gas.glowKey] ?? c.s4);
  const platesOn = !!o.platesOn;
  const showPlates = o.showPlates ?? platesOn;
  const deflectProgress = platesOn ? clamp01(o.deflectProgress ?? 1) : 0;
  const streamPhase = (((o.streamPhase ?? o.t ?? 0) % 1) + 1) % 1;
  const beamAlpha = clamp01(o.beamAlpha ?? 1);
  const focusId = o.focusId ?? null;
  const showLabels = o.labels !== false;
  const labelSize = o.labelSize ?? 18;

  const padX = Math.max(18, Math.round(w * 0.055));
  const tubeX = x + padX;
  const tubeW = w - padX * 2;
  const tubeH = Math.min(Math.round(h * 0.56), Math.round(tubeW * 0.34));
  const tubeY = y + Math.round((h - tubeH) * 0.44);
  const tubeCy = tubeY + tubeH / 2;
  const tubeR = tubeH / 2;
  const baseY = y + h - 8;

  const anodeX = tubeX + Math.round(tubeW * 0.13);
  const cathodeX = tubeX + Math.round(tubeW * 0.35);
  const plateX0 = tubeX + Math.round(tubeW * 0.46);
  const plateX1 = tubeX + Math.round(tubeW * 0.77);
  const screenX = tubeX + tubeW - Math.round(tubeR * 0.38);
  const innerTop = tubeY + 8;
  const innerBot = tubeY + tubeH - 8;
  const innerH = innerBot - innerTop;

  const holeSpread = innerH * 0.24;
  const holeYs = [tubeCy - holeSpread, tubeCy, tubeCy + holeSpread];
  const holeR = clamp(innerH * 0.068, 4, 7.2);

  const plateGapY = innerH * 0.37;
  const topPlateY = tubeCy - plateGapY - 5;
  const botPlateY = tubeCy + plateGapY - 2;
  const maxSafeDrop = Math.max(10, (botPlateY - (holeYs[2] + 7)) * 0.92);
  const plateLen = Math.max(1, plateX1 - plateX0);
  const exitMult = 1 + (2 * Math.max(0, screenX - plateX1)) / plateLen;
  const bendDir = isCathode ? -1 : 1; // positive canal rays bend down toward (-); electrons bend up toward (+)
  const bendMag = isCathode ? 1.0 : gas.bendFactor;
  const signedBendAtPlate = bendDir * (maxSafeDrop / exitMult) * bendMag * deflectProgress;

  const boxes = {
    tube: { x: tubeX, y: tubeY, w: tubeW, h: tubeH },
    anode: { x: anodeX - 15, y: innerTop, w: 30, h: innerH },
    cathode: { x: cathodeX - 16, y: innerTop, w: 32, h: innerH },
    holes: { x: cathodeX - 14, y: holeYs[0] - 12, w: 28, h: holeSpread * 2 + 24 },
    plates: { x: plateX0 - 6, y: topPlateY - 6, w: plateX1 - plateX0 + 12, h: botPlateY - topPlateY + 20 },
    beam: { x: cathodeX + 8, y: holeYs[0] - 10, w: screenX - cathodeX - 16, h: (botPlateY - 4) - (holeYs[0] - 10) },
    screen: { x: screenX - 18, y: tubeY + 10, w: 32, h: tubeH - 20 },
  };

  ctx.save();
  // 1. Support stands + optional vacuum stub
  drawTubeStand(ctx, c, tubeX + tubeW * 0.24, tubeY + tubeH, baseY, light);
  drawTubeStand(ctx, c, tubeX + tubeW * 0.76, tubeY + tubeH, baseY, light);
  if (o.showPumpPort) {
    const px = (anodeX + cathodeX) * 0.5;
    const pw = 12;
    const ph = clamp(baseY - (tubeY + tubeH) - 10, 12, 24);
    rr(ctx, px - pw / 2, tubeY + tubeH - 4, pw, ph, 4);
    ctx.fillStyle = alpha(c.glass, light ? 0.25 : 0.2);
    ctx.fill();
    ctx.strokeStyle = alpha(c.glass, 0.85);
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  // 2. External lead wire
  const wireCol = light ? mix(c.stroke, c.glass, 0.25) : mix(c.labelMuted, c.glass, 0.22);
  ctx.strokeStyle = darken(wireCol, 0.35);
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tubeX - 14, tubeCy);
  ctx.lineTo(anodeX, tubeCy);
  ctx.stroke();
  ctx.strokeStyle = wireCol;
  ctx.lineWidth = 2.8;
  ctx.stroke();

  // 3. Glass chamber interior (darkened so luminous beams read cleanly in day & night)
  ctx.save();
  stadium(ctx, tubeX, tubeY, tubeW, tubeH);
  const chamberCol = light ? mix(c.bgDeep, c.label, 0.16) : darken(c.bgDeep, 0.24);
  ctx.fillStyle = alpha(chamberCol, light ? 0.58 : 0.78);
  ctx.fill();
  ctx.clip();

  const cylGrad = ctx.createLinearGradient(0, tubeY, 0, tubeY + tubeH);
  cylGrad.addColorStop(0, alpha(lighten(c.glass, 0.3), light ? 0.26 : 0.16));
  cylGrad.addColorStop(0.25, alpha(c.glass, 0.04));
  cylGrad.addColorStop(0.82, alpha(darken(c.glass, 0.3), 0.14));
  cylGrad.addColorStop(1, alpha(darken(c.bgDeep, 0.45), light ? 0.22 : 0.38));
  ctx.fillStyle = cylGrad;
  ctx.fillRect(tubeX, tubeY, tubeW, tubeH);

  // Gas ionization glow between anode and cathode
  if (beamAlpha > 0.01) {
    const ionGrad = ctx.createLinearGradient(anodeX, 0, cathodeX, 0);
    ionGrad.addColorStop(0, alpha(beamCol, 0.08 * beamAlpha));
    ionGrad.addColorStop(0.55, alpha(beamCol, 0.22 * beamAlpha));
    ionGrad.addColorStop(1, alpha(beamCol, 0.32 * beamAlpha));
    ctx.fillStyle = ionGrad;
    ctx.fillRect(anodeX, innerTop, cathodeX - anodeX, innerH);
  }

  // Subtle E-field lines between charged plates
  if (showPlates && platesOn && deflectProgress > 0.05) {
    ctx.strokeStyle = alpha(c.warning ?? c.gold, 0.26 * deflectProgress);
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 4]);
    for (let i = 0; i < 4; i++) {
      const fx = plateX0 + (plateX1 - plateX0) * ((i + 0.5) / 4);
      ctx.beginPath();
      ctx.moveTo(fx, topPlateY + 12);
      ctx.lineTo(fx, botPlateY - 5);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // Straight-through reference dashed line
  if (o.showReference && deflectProgress > 0.05) {
    ctx.strokeStyle = alpha(c.label, light ? 0.35 : 0.32);
    ctx.lineWidth = 1.8;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(cathodeX + 8, tubeCy);
    ctx.lineTo(screenX, tubeCy);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // 4. Anode (+ left)
  const anodeW = 11;
  const anodeH = innerH * 0.62;
  const posCol = c.proton ?? c.s6;
  const negCol = c.electron ?? c.s1;
  rr(ctx, anodeX - anodeW / 2, tubeCy - anodeH / 2, anodeW, anodeH, 4.5);
  ctx.fillStyle = mix(wireCol, posCol, 0.28);
  ctx.fill();
  ctx.fillStyle = alpha(lighten(wireCol, 0.4), 0.55);
  ctx.fillRect(anodeX - anodeW / 2 + 2, tubeCy - anodeH / 2 + 4, 2.5, anodeH - 8);
  ctx.strokeStyle = darken(posCol, 0.35);
  ctx.lineWidth = 2.2 * L.rim;
  ctx.stroke();

  // 5. Ion drift + 3 glowing ray streams + screen spots
  const spotYs = [];
  if (beamAlpha > 0.01) {
    for (let hIdx = 0; hIdx < holeYs.length; hIdx++) {
      const hy = holeYs[hIdx];
      ctx.strokeStyle = alpha(beamCol, 0.24 * beamAlpha);
      ctx.lineWidth = 3.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(anodeX + 7, tubeCy + (hy - tubeCy) * 0.55);
      ctx.lineTo(cathodeX, hy);
      ctx.stroke();
      for (let k = 0; k < 2; k++) {
        const u = (streamPhase + k * 0.5 + hIdx * 0.17) % 1;
        const ix = anodeX + 9 + (cathodeX - anodeX - 13) * u;
        const iy = tubeCy + (hy - tubeCy) * (0.55 + 0.45 * u);
        ctx.beginPath();
        ctx.arc(ix, iy, 2.8, 0, TAU);
        ctx.fillStyle = alpha(lighten(beamCol, 0.3), 0.85 * beamAlpha);
        ctx.fill();
      }
    }

    const steps = 28;
    for (let hIdx = 0; hIdx < holeYs.length; hIdx++) {
      const hy = holeYs[hIdx];
      const pts = [];
      for (let s = 0; s <= steps; s++) {
        pts.push(tubeStreamPoint(s / steps, cathodeX + 2, screenX, hy, plateX0, plateX1, signedBendAtPlate));
      }
      const endPt = pts[pts.length - 1];
      spotYs.push(endPt.y);

      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let s = 1; s < pts.length; s++) ctx.lineTo(pts[s].x, pts[s].y);
      ctx.strokeStyle = alpha(beamCol, (light ? 0.34 : 0.42) * beamAlpha);
      ctx.lineWidth = 9.5;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.strokeStyle = alpha(lighten(beamCol, 0.22), 0.92 * beamAlpha);
      ctx.lineWidth = 3.8;
      ctx.stroke();

      for (let p = 0; p < 4; p++) {
        const u = (streamPhase + p / 4 + hIdx * 0.13) % 1;
        const pt = tubeStreamPoint(u, cathodeX + 4, screenX - 2, hy, plateX0, plateX1, signedBendAtPlate);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.6, 0, TAU);
        ctx.fillStyle = alpha(lighten(beamCol, 0.55), 0.95 * beamAlpha);
        ctx.fill();
      }

      const spotGrad = ctx.createRadialGradient(endPt.x, endPt.y, 1, endPt.x, endPt.y, 12);
      spotGrad.addColorStop(0, alpha(lighten(beamCol, 0.55), 0.95 * beamAlpha));
      spotGrad.addColorStop(0.45, alpha(beamCol, 0.6 * beamAlpha));
      spotGrad.addColorStop(1, alpha(beamCol, 0));
      ctx.fillStyle = spotGrad;
      ctx.beginPath();
      ctx.arc(endPt.x, endPt.y, 12, 0, TAU);
      ctx.fill();
    }
  }

  // 6. Perforated Cathode (- mid-left) with 3 crisp apertures
  const cathW = 13;
  const cathBody = mix(wireCol, negCol, 0.28);
  const cathRim = darken(negCol, 0.36);
  const segBounds = [
    [innerTop + 3, holeYs[0] - holeR],
    [holeYs[0] + holeR, holeYs[1] - holeR],
    [holeYs[1] + holeR, holeYs[2] - holeR],
    [holeYs[2] + holeR, innerBot - 3],
  ];
  for (const [sy0, sy1] of segBounds) {
    const sh = Math.max(2, sy1 - sy0);
    rr(ctx, cathodeX - cathW / 2, sy0, cathW, sh, 3);
    ctx.fillStyle = cathBody;
    ctx.fill();
    ctx.fillStyle = alpha(lighten(cathBody, 0.35), 0.55);
    ctx.fillRect(cathodeX - cathW / 2 + 2, sy0 + 2, 2.5, Math.max(1, sh - 4));
    ctx.strokeStyle = cathRim;
    ctx.lineWidth = 2 * L.rim;
    ctx.stroke();
  }
  for (const hy of holeYs) {
    ctx.beginPath();
    ctx.ellipse(cathodeX, hy, 4, holeR, 0, 0, TAU);
    ctx.strokeStyle = alpha(lighten(beamCol, 0.35), beamAlpha > 0.1 ? 0.85 : 0.45);
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }

  // 7. Deflection Plates (+ top, - bottom)
  if (showPlates) {
    const pThick = 8;
    const pW = plateX1 - plateX0;
    const topCol = platesOn ? posCol : wireCol;
    const botCol = platesOn ? negCol : wireCol;
    for (const [py, pCol] of [[topPlateY, topCol], [botPlateY, botCol]]) {
      rr(ctx, plateX0, py, pW, pThick, 4);
      ctx.fillStyle = mix(wireCol, pCol, platesOn ? 0.55 : 0.12);
      ctx.fill();
      ctx.fillStyle = alpha(lighten(pCol, 0.35), 0.55);
      ctx.fillRect(plateX0 + 4, py + 1.5, pW - 8, 1.8);
      ctx.strokeStyle = darken(pCol, 0.35);
      ctx.lineWidth = 2 * L.rim;
      ctx.stroke();
    }
  }

  // 8. Front glass specular highlight streak
  if (L.gloss > 0) {
    rr(ctx, tubeX + tubeR * 0.65, tubeY + 6, Math.max(16, tubeW - tubeR * 1.3), 7, 3.5);
    ctx.fillStyle = alpha(lighten(c.glass, 0.65), (light ? 0.65 : 0.34) * L.gloss);
    ctx.fill();
  }
  ctx.restore();

  // Outer chunky glass wall rim
  stadium(ctx, tubeX, tubeY, tubeW, tubeH);
  ctx.strokeStyle = darken(c.glass, light ? 0.18 : 0.1);
  ctx.lineWidth = 3.2 * L.rim;
  ctx.stroke();
  stadium(ctx, tubeX + 2.2, tubeY + 2.2, tubeW - 4.4, tubeH - 4.4);
  ctx.strokeStyle = alpha(lighten(c.glass, 0.45), light ? 0.55 : 0.35);
  ctx.lineWidth = 1.4;
  ctx.stroke();

  if (focusId && boxes[focusId]) {
    const fb = boxes[focusId];
    drawFocusBox(ctx, c, fb.x, fb.y, fb.w, fb.h, 14);
  }

  // 9. Polarity badges (+ anode, - cathode, optional + / - plates)
  if (showLabels) {
    const badgeR = clamp(Math.round(labelSize * 0.62), 10, 14);
    drawPolarityBadge(ctx, c, anodeX, tubeY - badgeR - 6, +1, badgeR, labelSize);
    drawPolarityBadge(ctx, c, cathodeX, tubeY - badgeR - 6, -1, badgeR, labelSize);
    if (showPlates) {
      const pMidX = (plateX0 + plateX1) * 0.5;
      drawPolarityBadge(ctx, c, pMidX, tubeY - badgeR - 6, +1, Math.max(9.5, badgeR - 1), labelSize - 1);
      drawPolarityBadge(ctx, c, pMidX, tubeY + tubeH + badgeR + 6, -1, Math.max(9.5, badgeR - 1), labelSize - 1);
    }
  }
  ctx.restore();
  return {
    boxes,
    spotY: spotYs.length ? spotYs[1] : tubeCy,
    spotYs,
    bendPx: signedBendAtPlate * exitMult,
    gas,
  };
}
