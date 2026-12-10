/**
 * GeoMap - Canvas2D map and cross-section helpers for SimScene geography scenes
 * (globe with layers, India map, plate block). Data comes from SimGeo layers
 * (vendor/geo/SOURCES.md), never from coordinates typed into a scene.
 *   loadMap(names)            { land, india, plates, quakes, volcanoes, rivers, elevation }
 *   makeView(ctx, o)          fitted projection: o.kind ('orthographic' | 'mercator' |
 *                             'equalEarth' | 'naturalEarth'), o.box, o.rotate, o.extent
 *                             [[lon0, lat0], [lon1, lat1]] (default: whole sphere).
 *                             view.at([lon, lat]) -> [x, y] | null (behind the globe),
 *                             view.setRotate(r) re-aims a globe (cheap, per frame ok)
 *   drawGlobeBase(ctx, v, c)  ocean disc, rim light, graticule
 *   drawLand(ctx, v, c, land, o)      flat land (o.fill), or o.relief = reliefImage()
 *   reliefImage(v, c, map)    elevation-shaded land+sea offscreen canvas (slow: build once
 *                             per view, not per frame)
 *   drawIndia(ctx, v, c, india, o)    India from the Survey of India layer + credit chip.
 *                             The ONLY legal way to draw India's border. o: { fill, credit }
 *   drawPlates(ctx, v, c, plates, o)  boundaries by kind; o.kinds, o.alpha, o.width
 *   drawQuakes / drawVolcanoes(ctx, v, c, fc, o)    point layers (o.alpha, o.max)
 *   drawRivers(ctx, v, c, rivers, o)  o.names: only these (e.g. ['Ganges', 'Brahmaputra'])
 *   PLATE_KEYS                colour key per boundary kind (for a legend chipRow)
 *   drawStrataBlock(ctx, c, box, o)   2.5D cutaway block: o.layers [{ key, thick }],
 *                             o.deform(x, y) in block units (x 0..1, y 0 top..1 bottom)
 *   layerCache()              cache(ctx, key, paint): paint the static layers once per key
 *                             (stage, rotation, colours) and blit them; redraw only on change
 *   streamlines(field, box, o) / drawStreamlines(ctx, lines, color, t)   wind or currents
 *                             as marching-dash lines; pure (same field -> same lines)
 */
import { SimGeo } from 'simulations/base/SimGeo.js';
import { alpha, mix, lighten, darken, pill, rr, font, inkOn, clamp, clamp01, mulberry32 } from './SimLook.js';
import { lookOf } from './lookProfile.js';
import { elevColor } from './GeoLook.js';

export const CREDIT_INDIA = 'Boundary of India: Survey of India';
export const PLATE_KEYS = { diverge: 'good', converge: 'bad', subduct: 'bad', transform: 'warning' };

export async function loadMap(names = ['land']) {
  const out = {};
  await Promise.all(names.map(async (n) => { out[n] = n === 'land' ? await SimGeo.loadWorld('land') : await SimGeo.loadLayer(n); }));
  return out;
}

/** Fitted projection in o.box: o.kind, o.rotate, o.extent [[lon0, lat0], [lon1, lat1]], o.pad. view.at(ll) -> [x, y] | null. */
export async function makeView(ctx, o = {}) {
  const d3 = await SimGeo.d3();
  // Design px: a HiDPI SimScene canvas is k x larger with a k x base transform.
  const k = ctx.getTransform?.()?.a || 1;
  const box = o.box ?? { x: 0, y: 0, w: ctx.canvas.width / k, h: ctx.canvas.height / k };
  const fn = { orthographic: 'geoOrthographic', mercator: 'geoMercator', equalEarth: 'geoEqualEarth', naturalEarth: 'geoNaturalEarth1' }[o.kind ?? 'orthographic'];
  const proj = d3[fn]();
  if (o.rotate) proj.rotate(o.rotate);
  if ((o.kind ?? 'orthographic') === 'orthographic') proj.clipAngle(90);
  const pad = o.pad ?? 0;
  const ext = [[box.x + pad, box.y + pad], [box.x + box.w - pad, box.y + box.h - pad]];
  if (o.extent) {
    const [[a, b], [c2, d]] = o.extent;
    proj.fitExtent(ext, { type: 'MultiPoint', coordinates: [[a, b], [c2, d], [a, d], [c2, b]] });
  } else proj.fitExtent(ext, { type: 'Sphere' });
  const path = d3.geoPath(proj).context(ctx);
  const graticule = d3.geoGraticule().step(o.graticule ?? [30, 30])();
  const v = {
    proj, path, box, graticule, d3,
    at(ll) {
      if (proj.clipAngle() && d3.geoDistance(ll, [-proj.rotate()[0], -proj.rotate()[1]]) > Math.PI / 2) return null;
      return proj(ll);
    },
    setRotate(r) { proj.rotate(r); },
    centre() { const t = proj.translate(); return { x: t[0], y: t[1], r: proj.scale() }; },
  };
  return v;
}

export function drawGlobeBase(ctx, v, c, o = {}) {
  const { x, y, r } = v.centre();
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r + 10, 0, Math.PI * 2);
  ctx.fillStyle = alpha(c.accent, 0.12);
  ctx.fill();
  ctx.beginPath();
  v.path.context(ctx)({ type: 'Sphere' });
  ctx.fillStyle = o.ocean ?? c.seaDeep;
  ctx.fill();
  ctx.beginPath();
  v.path.context(ctx)(v.graticule);
  ctx.strokeStyle = alpha(c.label, 0.1);
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

/** Rim light + night side: call after the layers, over the globe. */
export function drawGlobeShade(ctx, v, c) {
  const { x, y, r } = v.centre();
  ctx.save();
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, alpha(lighten(c.skyDay, 0.6), 0.16));
  g.addColorStop(0.7, alpha(c.bgDeep, 0));
  g.addColorStop(1, alpha(c.bgDeep, 0.4));
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = alpha(c.accent, 0.45);
  ctx.stroke();
  ctx.restore();
}

export function drawLand(ctx, v, c, land, o = {}) {
  ctx.save();
  if (o.relief) {
    ctx.drawImage(o.relief, v.box.x, v.box.y, v.box.w, v.box.h);
  } else {
    ctx.beginPath();
    v.path.context(ctx)(land);
    ctx.fillStyle = o.fill ?? c.elevLow;
    ctx.fill();
  }
  ctx.beginPath();
  v.path.context(ctx)(land);
  ctx.strokeStyle = o.stroke ?? alpha(darken(c.elevLow, 0.35), 0.8);
  ctx.lineWidth = o.lineWidth ?? 1;
  ctx.stroke();
  ctx.restore();
}

/** Elevation-shaded view box (land from the coastline, height from the 1-degree grid). */
export function reliefImage(v, c, map, o = {}) {
  const step = o.step ?? 2;
  const w = Math.ceil(v.box.w / step), h = Math.ceil(v.box.h / step);
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const mask = document.createElement('canvas');
  mask.width = w; mask.height = h;
  const m = mask.getContext('2d');
  m.setTransform(1 / step, 0, 0, 1 / step, -v.box.x / step, -v.box.y / step);
  m.beginPath();
  v.d3.geoPath(v.proj).context(m)(map.land);
  m.fillStyle = c.label;
  m.fill();
  const mk = m.getImageData(0, 0, w, h)?.data;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData?.(w, h);
  if (!mk || !img?.data) return null;   // no pixel access (Node test host): callers draw flat land
  const cache = new Map();
  const rgb = (metres) => {
    const b = Math.round(metres / 40);
    let p = cache.get(b);
    if (!p) {
      const s = elevColor(c, b * 40, { top: o.top ?? 5500 });
      const mm = /rgba?\(([\d.]+),([\d.]+),([\d.]+)/.exec(s.replace(/\s/g, ''));
      p = mm ? [+mm[1], +mm[2], +mm[3]] : [0, 2, 4].map((i) => parseInt(s.slice(1 + i, 3 + i), 16) || 0);
      cache.set(b, p);
    }
    return p;
  };
  const disc = v.proj.clipAngle() ? v.centre() : null;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const px = v.box.x + (x + 0.5) * step, py = v.box.y + (y + 0.5) * step;
    if (disc && (px - disc.x) ** 2 + (py - disc.y) ** 2 > disc.r * disc.r) continue;
    const ll = v.proj.invert([px, py]);
    if (!ll || !Number.isFinite(ll[0]) || !Number.isFinite(ll[1])) continue;
    const i = (y * w + x) * 4;
    const land = mk[i + 3] > 127;
    let e = map.elevation.at(ll[0], ll[1]);
    if (land && e < 30) e = 30;
    if (!land && e > -30) e = -30;
    const p = rgb(e);
    img.data[i] = p[0]; img.data[i + 1] = p[1]; img.data[i + 2] = p[2]; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

/** India from the Survey of India layer (the only legal source of its border) + credit chip. o: { fill, stroke, lineWidth, credit }. */
export function drawIndia(ctx, v, c, india, o = {}) {
  ctx.save();
  ctx.beginPath();
  v.path.context(ctx)(india);
  if (o.fill) { ctx.fillStyle = o.fill; ctx.fill(); }
  ctx.strokeStyle = o.stroke ?? c.label;
  ctx.lineWidth = o.lineWidth ?? 1.6;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
  if (o.credit !== false) {
    const b = v.box;
    pill(ctx, c, CREDIT_INDIA, b.x + b.w - 6, b.y + b.h - 16, { align: 'right', size: 14, variant: 'outline', tone: c.stroke });
  }
}

export function drawPlates(ctx, v, c, plates, o = {}) {
  const kinds = o.kinds ?? ['diverge', 'transform', 'converge', 'subduct'];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const k of kinds) {
    const f = plates.features.find((q) => q.properties.kind === k);
    if (!f) continue;
    const col = c[PLATE_KEYS[k]];
    const w = (o.width ?? 2.2) * (k === 'subduct' ? 1.5 : 1);
    ctx.globalAlpha = o.alpha ?? 1;
    ctx.beginPath();
    v.path.context(ctx)(f);
    ctx.strokeStyle = alpha(c.bgDeep, 0.55);
    ctx.lineWidth = w + 2.5;
    ctx.stroke();
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.setLineDash(k === 'transform' ? [4, 5] : []);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}

export function drawQuakes(ctx, v, c, quakes, o = {}) {
  // Two batched paths (shallow, deep): thousands of points stay one fill each.
  const paths = [new Path2D(), new Path2D()];
  let n = 0;
  for (const f of quakes.features) {
    if (o.max && n >= o.max) break;
    const p = v.at(f.geometry.coordinates);
    if (!p) continue;
    const r = Math.max(1.5, (f.properties.mag - 5.5) * (o.scale ?? 3));
    const path = paths[f.properties.depthKm > 70 ? 1 : 0];
    path.moveTo(p[0] + r, p[1]);
    path.arc(p[0], p[1], r, 0, Math.PI * 2);
    n++;
  }
  ctx.save();
  ctx.fillStyle = alpha(c.warning, o.alpha ?? 0.55);
  ctx.fill(paths[0]);
  ctx.fillStyle = alpha(c.s5, o.alpha ?? 0.55);
  ctx.fill(paths[1]);
  ctx.restore();
}

export function drawVolcanoes(ctx, v, c, volcanoes, o = {}) {
  const path = new Path2D();
  const s = o.size ?? 4.5;
  for (const f of volcanoes.features) {
    if (o.recentOnly && !f.properties.recent) continue;
    const p = v.at(f.geometry.coordinates);
    if (!p) continue;
    path.moveTo(p[0], p[1] - s);
    path.lineTo(p[0] + s * 0.9, p[1] + s * 0.6);
    path.lineTo(p[0] - s * 0.9, p[1] + s * 0.6);
    path.closePath();
  }
  ctx.save();
  ctx.fillStyle = alpha(c.magma, o.alpha ?? 0.95);
  ctx.fill(path);
  ctx.restore();
}

export function drawRivers(ctx, v, c, rivers, o = {}) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const f of rivers.features) {
    if (o.names && !o.names.includes(f.properties.name)) continue;
    ctx.beginPath();
    v.path.context(ctx)(f);
    ctx.strokeStyle = o.color ?? c.seaShallow;
    ctx.lineWidth = o.width ?? 2;
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * const cache = layerCache();  ...  cache(ctx, [stage, rot[0], rot[1], c], (o) => { drawLand(o, ...) })
 * Re-paints when any key part changes (compared with ===), else one drawImage.
 */
export function layerCache() {
  let cv = null, key = null;
  return (ctx, k, paint) => {
    const w = ctx.canvas.width, h = ctx.canvas.height;
    const m = ctx.getTransform?.();
    const sx = m?.a || 1, sy = m?.d || 1;
    if (!cv || cv.width !== w || cv.height !== h) {
      cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      key = null;
    }
    if (!key || key.length !== k.length || k.some((x, i) => x !== key[i])) {
      const o = cv.getContext('2d');
      o.setTransform?.(1, 0, 0, 1, 0, 0);
      o.clearRect(0, 0, w, h);
      o.setTransform?.(sx, 0, 0, sy, 0, 0);
      paint(o);
      key = k.slice();
    }
    ctx.drawImage(cv, 0, 0, w / sx, h / sy);
  };
}

// -- Cross-section --------------------------------------------------------------

/**
 * A 2.5D cutaway block in box {x, y, w, h} (front face + top + right side).
 * o: { layers: [{ key, thick }] (thick in block units, sum ~1), depth (px, oblique
 * offset, default 0.18 w), deform(x, y) -> [x, y] in block units, n (samples) }.
 * Extras (all optional, all off by default):
 *   o.endLines: true   dark edge lines down both ends of the front face and along every layer boundary
 *   o.grain: n         n speckle dots per unit of layer thickness, seeded (same dots every frame)
 *   o.voids: [{ layer, x, y, rx, ry }]   holes (caves, pores): x 0..1 across, y 0..1 within the layer, rx/ry in px
 *   o.fault: { x, slip }   shear: everything right of block-x `x` drops by `slip` (block units), a fault line is drawn
 * Returns the front-face mapper f(x, y) -> [px, py] for placing labels.
 */
export function drawStrataBlock(ctx, c, box, o = {}) {
  const n = o.n ?? 48;
  const dx = o.depth ?? box.w * 0.18, dy = -dx * 0.55;
  const fw = box.w - dx, fh = box.h + dy;
  const fault = o.fault;
  const map = (x, y) => {
    let [xx, yy] = o.deform ? o.deform(x, y) : [x, y];
    if (fault && x >= fault.x) yy += fault.slip;
    return [box.x + xx * fw, box.y - dy + yy * fh];
  };
  const layers = o.layers ?? [];
  let y0 = 0;
  const bounds = [Array.from({ length: n + 1 }, (_, i) => map(i / n, 0))];
  for (const l of layers) {
    y0 += l.thick;
    bounds.push(Array.from({ length: n + 1 }, (_, i) => map(i / n, Math.min(1, y0))));
  }
  ctx.save();
  ctx.lineJoin = 'round';
  // front faces
  layers.forEach((l, i) => {
    const top = bounds[i], bot = bounds[i + 1];
    ctx.beginPath();
    top.forEach((p, j) => (j ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    for (let j = bot.length - 1; j >= 0; j--) ctx.lineTo(bot[j][0], bot[j][1]);
    ctx.closePath();
    ctx.fillStyle = c[l.key];
    ctx.fill();
    // texture: a few soft stripes inside each band
    ctx.save();
    ctx.clip();
    ctx.strokeStyle = alpha(darken(c[l.key], 0.25), 0.35);
    ctx.lineWidth = 1.2;
    for (let s = 1; s < 3; s++) {
      ctx.beginPath();
      for (let j = 0; j <= n; j++) {
        const p = top[j], q = bot[j];
        const px = p[0] + (q[0] - p[0]) * s / 3, py = p[1] + (q[1] - p[1]) * s / 3;
        j ? ctx.lineTo(px, py + Math.sin(j * 0.9 + i) * 1.2) : ctx.moveTo(px, py);
      }
      ctx.stroke();
    }
    if (o.grain) {
      const rnd = mulberry32(1000 + i * 77);
      ctx.fillStyle = alpha(darken(c[l.key], 0.35), 0.45);
      const dots = Math.round(o.grain * l.thick);
      for (let k = 0; k < dots; k++) {
        const j = Math.floor(rnd() * n), t = rnd();
        const p = top[j], q = bot[j];
        ctx.beginPath();
        ctx.arc(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, 0.9 + rnd() * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    if (o.endLines) {
      ctx.strokeStyle = alpha(darken(c[l.key], 0.5), 0.9);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(top[0][0], top[0][1]); ctx.lineTo(bot[0][0], bot[0][1]);
      ctx.moveTo(top[n][0], top[n][1]); ctx.lineTo(bot[n][0], bot[n][1]);
      bot.forEach((p, j) => (j ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.stroke();
    }
    ctx.beginPath();
    top.forEach((p, j) => (j ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.strokeStyle = alpha(darken(c[l.key], 0.4), 0.8);
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });
  for (const v of o.voids ?? []) {
    const l0 = layers.slice(0, v.layer).reduce((a, l) => a + l.thick, 0), l = layers[v.layer];
    if (!l) continue;
    const [vx, vy] = map(v.x, l0 + v.y * l.thick);
    ctx.beginPath();
    ctx.ellipse(vx, vy, v.rx, v.ry ?? v.rx * 0.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = alpha(c.bgDeep, 0.9);
    ctx.fill();
    ctx.strokeStyle = alpha(darken(c[l.key], 0.5), 0.9);
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  if (fault) {
    const a2 = map(fault.x - 1e-4, 0), b2 = map(fault.x - 1e-4, 1);
    ctx.beginPath();
    ctx.moveTo(a2[0], a2[1]); ctx.lineTo(b2[0], b2[1]);
    ctx.strokeStyle = alpha(c.bgDeep, 0.85);
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Optional anticline / stratigraphic oil & gas trap pocket on the front face
  if (o.oilGasCap) {
    const cap = o.oilGasCap;
    const cx0 = cap.x ?? 0.5;
    const cw = cap.width ?? 0.36;
    const xL = clamp01(cx0 - cw / 2);
    const xR = clamp01(cx0 + cw / 2);
    const topY = cap.topY ?? 0.34;
    const thick = cap.thick ?? 0.24;
    const gasF = clamp01(cap.gasFrac ?? 0.32);
    const oilF = clamp01(cap.oilFrac ?? 0.38);
    const steps = 28;
    const archPts = [];
    for (let j = 0; j <= steps; j++) {
      const u = j / steps;
      const bx = xL + (xR - xL) * u;
      const dome = Math.sin(u * Math.PI);
      const by = topY + thick * (1 - dome);
      archPts.push(map(bx, by));
    }
    const baseL = map(xL, topY + thick);
    const baseR = map(xR, topY + thick);
    ctx.save();
    ctx.beginPath();
    archPts.forEach((p, j) => (j ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.lineTo(baseR[0], baseR[1]);
    ctx.lineTo(baseL[0], baseL[1]);
    ctx.closePath();
    ctx.clip();
    const yTopPx = Math.min(...archPts.map((p) => p[1]));
    const yBotPx = Math.max(baseL[1], baseR[1]);
    const ph = Math.max(2, yBotPx - yTopPx);
    const yGas = yTopPx + ph * gasF;
    const yOil = yTopPx + ph * Math.min(1, gasF + oilF);
    ctx.fillStyle = alpha(cap.gasTone ?? c.warning, 0.92);
    ctx.fillRect(box.x, yTopPx - 2, box.w, yGas - yTopPx + 2);
    ctx.fillStyle = alpha(cap.oilTone ?? darken(c.strata6 ?? c.bgDeep, 0.45), 0.95);
    ctx.fillRect(box.x, yGas, box.w, yOil - yGas);
    ctx.fillStyle = alpha(cap.waterTone ?? c.seaShallow ?? c.water, 0.85);
    ctx.fillRect(box.x, yOil, box.w, yBotPx - yOil + 4);
    ctx.restore();
    // Impermeable caprock arch outline
    ctx.beginPath();
    archPts.forEach((p, j) => (j ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.strokeStyle = alpha(darken(c.stroke, 0.35), 0.9);
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // Optional water table line + saturated aquifer tint across front face
  if (o.waterTable != null) {
    const wt = typeof o.waterTable === 'number' ? { y: o.waterTable } : o.waterTable;
    const wtFn = typeof wt.y === 'function' ? wt.y : () => (wt.y ?? 0.48);
    const wtTone = wt.tone ?? c.seaShallow ?? c.water;
    const wtPts = Array.from({ length: n + 1 }, (_, i) => {
      const bx = i / n;
      return map(bx, clamp01(wtFn(bx)));
    });
    const bot = bounds[bounds.length - 1];
    ctx.save();
    ctx.beginPath();
    wtPts.forEach((p, j) => (j ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    for (let j = bot.length - 1; j >= 0; j--) ctx.lineTo(bot[j][0], bot[j][1]);
    ctx.closePath();
    ctx.fillStyle = alpha(wtTone, wt.saturatedAlpha ?? 0.24);
    ctx.fill();
    ctx.beginPath();
    wtPts.forEach((p, j) => (j ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.strokeStyle = wtTone;
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 4]);
    ctx.stroke();
    ctx.setLineDash([]);
    // Classic hydrology inverted triangle marker on the water table
    const mid = wtPts[Math.floor(n * 0.28)];
    ctx.fillStyle = wtTone;
    ctx.beginPath();
    ctx.moveTo(mid[0], mid[1]);
    ctx.lineTo(mid[0] - 6, mid[1] - 9);
    ctx.lineTo(mid[0] + 6, mid[1] - 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // top face (the top layer's surface seen from above)
  const top = bounds[0];
  if (layers[0]) {
    ctx.beginPath();
    top.forEach((p, j) => (j ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    for (let j = top.length - 1; j >= 0; j--) ctx.lineTo(top[j][0] + dx, top[j][1] + dy);
    ctx.closePath();
    ctx.fillStyle = lighten(c[layers[0].key], 0.18);
    ctx.fill();
    ctx.strokeStyle = alpha(darken(c[layers[0].key], 0.35), 0.9);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Optional surface landform overlays ('glacier' | 'delta')
    if (o.surface === 'glacier') {
      ctx.save();
      ctx.beginPath();
      const gStart = Math.floor(n * 0.12), gEnd = Math.floor(n * 0.68);
      for (let j = gStart; j <= gEnd; j++) {
        const p = top[j];
        const u = (j - gStart) / Math.max(1, gEnd - gStart);
        const bulge = Math.sin(u * Math.PI);
        const px = p[0] + dx * (0.2 + 0.35 * (1 - bulge * 0.4));
        const py = p[1] + dy * (0.2 + 0.35 * (1 - bulge * 0.4)) - 3 * bulge;
        j === gStart ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      for (let j = gEnd; j >= gStart; j--) {
        const p = top[j];
        ctx.lineTo(p[0] + dx * 0.85, p[1] + dy * 0.85);
      }
      ctx.closePath();
      ctx.fillStyle = alpha(c.ice ?? lighten(c.glass, 0.3), 0.9);
      ctx.fill();
      ctx.strokeStyle = alpha(c.seaShallow ?? c.accent, 0.75);
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    } else if (o.surface === 'delta') {
      ctx.save();
      ctx.strokeStyle = c.seaShallow ?? c.water;
      ctx.lineCap = 'round';
      const src = top[Math.floor(n * 0.2)];
      const sx = src[0] + dx * 0.8, sy = src[1] + dy * 0.8;
      for (const fEnd of [0.55, 0.72, 0.88]) {
        const dst = top[Math.floor(n * fEnd)];
        ctx.lineWidth = fEnd === 0.72 ? 3.5 : 2;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo((sx + dst[0]) / 2 + dx * 0.25, (sy + dst[1]) / 2 + dy * 0.25, dst[0] + dx * 0.15, dst[1] + dy * 0.15);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  // right side, darker
  layers.forEach((l, i) => {
    const a = bounds[i][n], b = bounds[i + 1][n];
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]); ctx.lineTo(a[0] + dx, a[1] + dy); ctx.lineTo(b[0] + dx, b[1] + dy); ctx.lineTo(b[0], b[1]);
    ctx.closePath();
    ctx.fillStyle = darken(c[l.key], 0.22);
    ctx.fill();
  });
  // Water table continuation on right side face
  if (o.waterTable != null) {
    const wt = typeof o.waterTable === 'number' ? { y: o.waterTable } : o.waterTable;
    const wtFn = typeof wt.y === 'function' ? wt.y : () => (wt.y ?? 0.48);
    const wtTone = wt.tone ?? c.seaShallow ?? c.water;
    const pR = map(1, clamp01(wtFn(1)));
    const bR = bounds[bounds.length - 1][n];
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pR[0], pR[1]); ctx.lineTo(pR[0] + dx, pR[1] + dy);
    ctx.lineTo(bR[0] + dx, bR[1] + dy); ctx.lineTo(bR[0], bR[1]);
    ctx.closePath();
    ctx.fillStyle = alpha(darken(wtTone, 0.2), wt.saturatedAlpha ?? 0.24);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(pR[0], pR[1]); ctx.lineTo(pR[0] + dx, pR[1] + dy);
    ctx.strokeStyle = wtTone;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.restore();
  }
  // Optional drilled well(s) cutting vertically from top surface down into strata
  if (o.well) {
    const wells = Array.isArray(o.well) ? o.well : [o.well];
    const wtDefault = o.waterTable == null ? null : (typeof o.waterTable === 'number' ? o.waterTable : (typeof o.waterTable.y === 'function' ? null : o.waterTable.y));
    for (const w of wells) {
      const wx = clamp01(w.x ?? 0.72);
      const depth = clamp01(w.depth ?? 0.78);
      const topPt = map(wx, 0);
      const botPt = map(wx, depth);
      const shaftW = w.width ?? 8;
      const sx = topPt[0];
      const casingCol = mix(c.labelMuted, c.bgSurface, 0.35);
      ctx.save();
      // Cased borehole shaft
      ctx.fillStyle = darken(c.bgDeep, 0.15);
      ctx.fillRect(sx - shaftW / 2, topPt[1], shaftW, botPt[1] - topPt[1]);
      // Water standing inside the well shaft
      const wyFrac = w.waterY ?? (typeof o.waterTable?.y === 'function' ? o.waterTable.y(wx) : wtDefault);
      if (wyFrac != null && wyFrac < depth) {
        const wPt = map(wx, clamp01(wyFrac));
        ctx.fillStyle = w.waterTone ?? c.seaShallow ?? c.water;
        ctx.fillRect(sx - shaftW / 2 + 1.5, wPt[1], shaftW - 3, botPt[1] - wPt[1] - 1);
      }
      ctx.strokeStyle = casingCol;
      ctx.lineWidth = 2;
      ctx.strokeRect(sx - shaftW / 2, topPt[1], shaftW, botPt[1] - topPt[1]);
      // Wellhead collar / pump silhouette sitting on the top surface
      const headY = topPt[1] - 10;
      rr(ctx, sx - shaftW - 2, topPt[1] - 4, shaftW * 2 + 4, 6, 2);
      ctx.fillStyle = casingCol;
      ctx.fill();
      ctx.strokeStyle = darken(casingCol, 0.35);
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (w.pump !== false) {
        rr(ctx, sx - 5, headY - 12, 10, 18, 3);
        ctx.fillStyle = c.bad;
        ctx.fill();
        ctx.strokeStyle = darken(c.bad, 0.35);
        ctx.stroke();
        // Spout and handle
        ctx.beginPath();
        ctx.moveTo(sx + 5, headY - 6); ctx.lineTo(sx + 14, headY - 4);
        ctx.moveTo(sx - 5, headY - 8); ctx.lineTo(sx - 14, headY - 13);
        ctx.strokeStyle = darken(casingCol, 0.25);
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  ctx.restore();
  return map;
}

// -- Flow (wind, currents) --------------------------------------------------------

/**
 * Streamlines of field(x, y) -> [vx, vy] (px units, any scale) from a seed grid in box.
 * Pure: same field, same lines (resume-safe); rebuild only when the field changes.
 * o: { step (seed spacing px, 46), len (points, 14), h (px per point, 6), skip(x, y) }
 */
export function streamlines(field, box, o = {}) {
  const step = o.step ?? 46, len = o.len ?? 14, h = o.h ?? 6;
  const lines = [];
  for (let y = box.y + step / 2; y < box.y + box.h; y += step) {
    for (let x = box.x + step / 2 + ((y / step) % 2) * step / 2; x < box.x + box.w; x += step) {
      if (o.skip?.(x, y)) continue;
      const pts = [[x, y]];
      let px = x, py = y;
      for (let i = 0; i < len; i++) {
        const [vx, vy] = field(px, py);
        const m = Math.hypot(vx, vy);
        if (m < 1e-6) break;
        px += vx / m * h; py += vy / m * h;
        if (px < box.x || px > box.x + box.w || py < box.y || py > box.y + box.h) break;
        pts.push([px, py]);
      }
      if (pts.length > 3) lines.push({ pts, speed: Math.hypot(...field(x, y)) });
    }
  }
  return lines;
}

/** Marching-dash streamlines with an arrowhead each (t = scene clock; motion freezes when parked). */
export function drawStreamlines(ctx, lines, color, t = 0, o = {}) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = o.width ?? 3;
  ctx.globalAlpha = o.alpha ?? 0.9;
  ctx.setLineDash([10, 8]);
  ctx.lineDashOffset = -t * (o.speed ?? 28);
  for (const l of lines) {
    ctx.beginPath();
    l.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const l of lines) {
    const [x1, y1] = l.pts[l.pts.length - 1], [x0, y0] = l.pts[l.pts.length - 2];
    const a = Math.atan2(y1 - y0, x1 - x0), r = (o.width ?? 3) * 2.6;
    ctx.beginPath();
    ctx.moveTo(x1 + Math.cos(a) * r, y1 + Math.sin(a) * r);
    ctx.lineTo(x1 + Math.cos(a + 2.5) * r, y1 + Math.sin(a + 2.5) * r);
    ctx.lineTo(x1 + Math.cos(a - 2.5) * r, y1 + Math.sin(a - 2.5) * r);
    ctx.fill();
  }
  ctx.restore();
}

// -- Thematic Cartography (E3) ---------------------------------------------------

function featureList(features) {
  if (!features) return [];
  if (features.type === 'FeatureCollection') return features.features ?? [];
  return Array.isArray(features) ? features : [features];
}

function lookupMapVal(mapOrObj, id) {
  if (mapOrObj == null || id == null) return undefined;
  if (mapOrObj instanceof Map) return mapOrObj.get(id);
  return mapOrObj[id];
}

function featureIdOf(f, idOf) {
  if (idOf) return idOf(f);
  return f.id ?? f.properties?.id ?? f.properties?.code ?? f.properties?.name;
}

function resolveTone(c, t, fallback) {
  if (t == null) return fallback;
  if (typeof t === 'number') return c['s' + (((Math.max(1, t | 0) - 1) % 8) + 1)] ?? fallback;
  return c[t] ?? t;
}

/** Build n theme-derived discrete ramp colours using only closed c tokens. */
function buildThemeRamp(c, n, ramp = 'sequential', tones = null) {
  const count = Math.max(1, n);
  if (Array.isArray(tones) && tones.length > 0) {
    return Array.from({ length: count }, (_, i) => {
      const idx = Math.min(tones.length - 1, Math.floor((i * tones.length) / count));
      return resolveTone(c, tones[idx], c.s1);
    });
  }
  if (ramp === 'diverging') {
    const stops = [c.s1, mix(c.s1, c.bgSurface, 0.5), c.bgSurface, mix(c.s6, c.bgSurface, 0.5), c.s6];
    return Array.from({ length: count }, (_, i) => {
      const u = count === 1 ? 0.5 : i / (count - 1);
      const pos = u * (stops.length - 1);
      const j = Math.min(stops.length - 2, Math.floor(pos));
      return mix(stops[j], stops[j + 1], pos - j);
    });
  }
  // Sequential ramp across closed theme series tokens
  const stops = [mix(c.bgSurface, c.s1, 0.35), c.s1, c.s3, c.s2, c.s8, c.s6];
  return Array.from({ length: count }, (_, i) => {
    const u = count === 1 ? 0.5 : i / (count - 1);
    const pos = u * (stops.length - 1);
    const j = Math.min(stops.length - 2, Math.floor(pos));
    return mix(stops[j], stops[j + 1], pos - j);
  });
}

function fmtCompact(v) {
  if (!Number.isFinite(v)) return '';
  if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (Math.abs(v) >= 1e3) return (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, '');
}

/**
 * Choropleth renderer with discrete quantile/custom ramp + horizontal/vertical legend bar.
 * o: { breaks, tones, ramp: 'sequential'|'diverging', unit, title, missingLabel,
 *      credit, stroke, lineWidth, highlightId, idOf, legend }
 */
export function drawChoropleth(ctx, v, c, features, valuesById, o = {}) {
  const list = featureList(features);
  const vals = [];
  for (const f of list) {
    const val = lookupMapVal(valuesById, featureIdOf(f, o.idOf));
    if (typeof val === 'number' && Number.isFinite(val)) vals.push(val);
  }
  vals.sort((a, b) => a - b);
  let breaks = Array.isArray(o.breaks) && o.breaks.length >= 2 ? o.breaks.slice() : null;
  if (!breaks) {
    const bins = o.bins ?? 5;
    if (vals.length >= 2) {
      const lo = vals[0], hi = vals[vals.length - 1];
      breaks = Array.from({ length: bins + 1 }, (_, i) => lo + ((hi - lo) * i) / bins);
    } else {
      breaks = [0, 25, 50, 75, 100];
    }
  }
  const nBins = Math.max(1, breaks.length - 1);
  const colors = buildThemeRamp(c, nBins, o.ramp ?? 'sequential', o.tones);
  const binOf = (val) => {
    for (let i = 0; i < nBins; i++) {
      if (val <= breaks[i + 1] || i === nBins - 1) return i;
    }
    return nBins - 1;
  };
  const missingCol = alpha(c.stroke, 0.28);
  const strokeCol = o.stroke ?? alpha(c.bgDeep, 0.72);
  const lw = o.lineWidth ?? 1.2;

  ctx.save();
  ctx.lineJoin = 'round';
  let hiFeature = null;
  for (const f of list) {
    const id = featureIdOf(f, o.idOf);
    const val = lookupMapVal(valuesById, id);
    const fill = typeof val === 'number' && Number.isFinite(val) ? colors[binOf(val)] : missingCol;
    ctx.beginPath();
    v.path.context(ctx)(f);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = lw;
    ctx.stroke();
    if (o.highlightId != null && id === o.highlightId) hiFeature = f;
  }
  if (hiFeature) {
    ctx.beginPath();
    v.path.context(ctx)(hiFeature);
    ctx.strokeStyle = c.label;
    ctx.lineWidth = Math.max(2.6, lw * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Legend bar (horizontal or vertical)
  let legendBox = null;
  if (o.legend !== false) {
    const lg = typeof o.legend === 'object' && o.legend ? o.legend : {};
    const orient = lg.orient ?? 'horizontal';
    const L = lookOf();
    const pad = 9;
    const titleH = o.title ? 20 : 0;
    const unit = o.unit ? ' ' + o.unit : '';
    ctx.save();
    if (orient === 'vertical') {
      const swW = 16, rowH = 22;
      const rows = nBins + (o.missingLabel ? 1 : 0);
      const w = lg.w ?? 148;
      const h = pad * 2 + titleH + rows * rowH;
      const x0 = lg.x ?? (v.box.x + 10);
      const y0 = lg.y ?? (v.box.y + v.box.h - h - 10);
      legendBox = { x: x0, y: y0, w, h };
      rr(ctx, x0, y0, w, h, 10 * L.radius);
      ctx.fillStyle = alpha(c.bgSurface, 0.94);
      ctx.fill();
      ctx.strokeStyle = alpha(c.stroke, 0.75);
      ctx.lineWidth = 1.5 * L.rim;
      ctx.stroke();
      if (o.title) {
        ctx.font = font(c, 800, 14);
        ctx.fillStyle = c.label;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(o.title, x0 + pad, y0 + pad - 1);
      }
      ctx.font = font(c, 700, 14);
      ctx.textBaseline = 'middle';
      for (let i = 0; i < nBins; i++) {
        const ry = y0 + pad + titleH + i * rowH;
        rr(ctx, x0 + pad, ry + 2, swW, rowH - 5, 3);
        ctx.fillStyle = colors[i];
        ctx.fill();
        ctx.fillStyle = c.label;
        ctx.fillText(`${fmtCompact(breaks[i])}\u2013${fmtCompact(breaks[i + 1])}${unit}`, x0 + pad + swW + 6, ry + rowH / 2);
      }
      if (o.missingLabel) {
        const ry = y0 + pad + titleH + nBins * rowH;
        rr(ctx, x0 + pad, ry + 2, swW, rowH - 5, 3);
        ctx.fillStyle = missingCol;
        ctx.fill();
        ctx.fillStyle = c.labelMuted;
        ctx.fillText(o.missingLabel, x0 + pad + swW + 6, ry + rowH / 2);
      }
    } else {
      const barW = lg.w ?? Math.min(220, Math.max(130, v.box.w * 0.42));
      const swW = barW / nBins;
      const swH = 12;
      const w = barW + pad * 2;
      const h = pad * 2 + titleH + swH + 20;
      const x0 = lg.x ?? (v.box.x + 10);
      const y0 = lg.y ?? (v.box.y + v.box.h - h - 10);
      legendBox = { x: x0, y: y0, w, h };
      rr(ctx, x0, y0, w, h, 10 * L.radius);
      ctx.fillStyle = alpha(c.bgSurface, 0.94);
      ctx.fill();
      ctx.strokeStyle = alpha(c.stroke, 0.75);
      ctx.lineWidth = 1.5 * L.rim;
      ctx.stroke();
      if (o.title) {
        ctx.font = font(c, 800, 14);
        ctx.fillStyle = c.label;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(o.title + (unit ? ` (${o.unit})` : ''), x0 + pad, y0 + pad - 1);
      }
      const by = y0 + pad + titleH;
      for (let i = 0; i < nBins; i++) {
        ctx.fillStyle = colors[i];
        ctx.fillRect(x0 + pad + i * swW, by, swW + 0.5, swH);
      }
      ctx.strokeStyle = alpha(c.stroke, 0.6);
      ctx.lineWidth = 1;
      ctx.strokeRect(x0 + pad, by, barW, swH);
      ctx.font = font(c, 700, 14);
      ctx.fillStyle = c.labelMuted;
      ctx.textBaseline = 'top';
      for (let i = 0; i <= nBins; i++) {
        if (nBins > 5 && i > 0 && i < nBins && i % 2 === 1) continue;
        const tx = x0 + pad + i * swW;
        ctx.textAlign = i === 0 ? 'left' : i === nBins ? 'right' : 'center';
        ctx.fillText(fmtCompact(breaks[i]), tx, by + swH + 3);
      }
    }
    ctx.restore();
  }
  if (typeof o.credit === 'string' && o.credit) {
    const b = v.box;
    pill(ctx, c, o.credit, b.x + b.w - 6, b.y + b.h - 16, { align: 'right', size: 14, variant: 'outline', tone: c.stroke });
  }
  return { breaks, colors, legendBox };
}

/** Hit-test projected choropleth features at canvas point (x, y). Returns matching Feature or null. */
export function choroplethHit(v, features, x, y) {
  if (!v?.proj?.invert || !v?.d3?.geoContains) return null;
  const ll = v.proj.invert([x, y]);
  if (!ll || !Number.isFinite(ll[0]) || !Number.isFinite(ll[1])) return null;
  if (v.at && !v.at(ll)) return null;
  for (const f of featureList(features)) {
    if (v.d3.geoContains(f, ll)) return f;
  }
  return null;
}

/**
 * Polygon-clipped deterministic dot-density map (mulberry32 PRNG).
 * o: { valuePerDot = 1, dotR = 2.2, tone = c.s2, seed = 42, legendText, maxDotsPerFeature = 350, idOf }
 */
export function drawDotDensity(ctx, v, c, features, countsById, o = {}) {
  const list = featureList(features);
  const valuePerDot = Math.max(1e-6, o.valuePerDot ?? 1);
  const dotR = o.dotR ?? 2.2;
  const col = resolveTone(c, o.tone, c.s2);
  const seed = o.seed ?? 42;
  const maxDots = o.maxDotsPerFeature ?? 350;
  const pathBounds = v.d3.geoPath(v.proj);
  let totalDots = 0;

  ctx.save();
  for (let fi = 0; fi < list.length; fi++) {
    const f = list[fi];
    const id = featureIdOf(f, o.idOf);
    const val = lookupMapVal(countsById, id);
    if (!(val > 0)) continue;
    const target = Math.min(maxDots, Math.max(1, Math.round(val / valuePerDot)));
    const b = pathBounds.bounds(f);
    if (!b || !Number.isFinite(b[0][0]) || !Number.isFinite(b[1][0])) continue;
    const x0 = Math.max(v.box.x, b[0][0]), y0 = Math.max(v.box.y, b[0][1]);
    const x1 = Math.min(v.box.x + v.box.w, b[1][0]), y1 = Math.min(v.box.y + v.box.h, b[1][1]);
    if (x1 - x0 < 2 || y1 - y0 < 2) continue;

    const rnd = mulberry32(seed + fi * 1013 + 17);
    const pts = [];
    const maxTries = target * 18;
    const canInvert = typeof v.proj.invert === 'function' && typeof v.d3.geoContains === 'function';
    for (let tries = 0; tries < maxTries && pts.length < target; tries++) {
      const px = x0 + rnd() * (x1 - x0);
      const py = y0 + rnd() * (y1 - y0);
      if (canInvert) {
        const ll = v.proj.invert([px, py]);
        if (!ll || !Number.isFinite(ll[0]) || !Number.isFinite(ll[1])) continue;
        if (v.at && !v.at(ll)) continue;
        if (!v.d3.geoContains(f, ll)) continue;
      }
      pts.push([px, py]);
    }

    ctx.save();
    ctx.beginPath();
    v.path.context(ctx)(f);
    ctx.clip();
    ctx.fillStyle = alpha(col, o.alpha ?? 0.88);
    ctx.strokeStyle = alpha(darken(col, 0.35), 0.7);
    ctx.lineWidth = 0.8;
    for (const [px, py] of pts) {
      ctx.beginPath();
      ctx.arc(px, py, dotR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    totalDots += pts.length;
  }
  ctx.restore();

  if (o.legendText) {
    pill(ctx, c, o.legendText, v.box.x + 10, v.box.y + v.box.h - 18, {
      align: 'left', size: 14, variant: 'outline', tone: col, display: true,
      icon: (ic, ix, iy, ir) => { ic.beginPath(); ic.arc(ix, iy, Math.min(ir, dotR + 1.5), 0, Math.PI * 2); ic.fillStyle = col; ic.fill(); },
    });
  }
  return totalDots;
}

/**
 * Proportional circles or squares scaled by sqrt(value) with clean nested legend.
 * points: [{ lon, lat, value, label?, tone?, id? }]
 * o: { shape: 'circle'|'square', minR = 4, maxR = 26, tone = c.s1, legendValues, legendPos,
 *      showLabels = false, unit = '', highlightId, legend = true }
 * Returns projected hit list [{ point, x, y, r }].
 */
export function drawPropSymbols(ctx, v, c, points, o = {}) {
  const list = Array.isArray(points) ? points.filter((p) => p && Number.isFinite(p.value) && p.value > 0) : [];
  if (!list.length) return [];
  const shape = o.shape ?? 'circle';
  const minR = o.minR ?? 4;
  const maxR = o.maxR ?? 26;
  const maxVal = o.maxValue ?? Math.max(...list.map((p) => p.value));
  const radOf = (val) => {
    const u = Math.sqrt(Math.max(0, val) / Math.max(1e-9, maxVal));
    return minR + (maxR - minR) * clamp01(u);
  };
  const L = lookOf();
  const projected = [];
  for (const pt of list) {
    const xy = v.at([pt.lon, pt.lat]);
    if (!xy) continue;
    projected.push({ point: pt, x: xy[0], y: xy[1], r: radOf(pt.value) });
  }
  // Largest drawn first so smaller symbols sit cleanly on top
  projected.sort((a, b) => b.r - a.r);

  ctx.save();
  for (const item of projected) {
    const { point, x, y, r } = item;
    const col = resolveTone(c, point.tone ?? o.tone, c.s1);
    const hi = o.highlightId != null && (point.id === o.highlightId || point.label === o.highlightId);
    if (shape === 'square') {
      const s = r * 1.75;
      rr(ctx, x - s / 2, y - s / 2, s, s, Math.min(5, s * 0.2) * L.radius);
      ctx.fillStyle = alpha(col, hi ? 0.92 : 0.72);
      ctx.fill();
      if (L.gloss > 0) {
        ctx.fillStyle = alpha(lighten(col, 0.45), 0.5 * L.gloss);
        ctx.fillRect(x - s / 2 + 2, y - s / 2 + 2, s - 4, Math.max(2, s * 0.16));
      }
      ctx.strokeStyle = hi ? c.label : darken(col, 0.35);
      ctx.lineWidth = (hi ? 2.6 : 1.8) * L.rim;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = alpha(col, hi ? 0.9 : 0.7);
      ctx.fill();
      if (L.gloss > 0 && r >= 6) {
        ctx.beginPath();
        ctx.ellipse(x - r * 0.28, y - r * 0.32, r * 0.32, r * 0.18, -0.5, 0, Math.PI * 2);
        ctx.fillStyle = alpha(lighten(col, 0.55), 0.55 * L.gloss);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.strokeStyle = hi ? c.label : darken(col, 0.35);
      ctx.lineWidth = (hi ? 2.6 : 1.8) * L.rim;
      ctx.stroke();
    }
    if (o.showLabels && point.label) {
      ctx.font = font(c, 700, 14);
      ctx.textAlign = point.labelAlign ?? 'center';
      ctx.textBaseline = 'bottom';
      const lx = x + (point.labelDx ?? 0);
      const ly = y - r - 3 + (point.labelDy ?? 0);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = alpha(c.bgSurface, 0.9);
      ctx.strokeText(point.label, lx, ly);
      ctx.fillStyle = c.label;
      ctx.fillText(point.label, lx, ly);
    }
  }

  // Nested proportional legend
  if (o.legend !== false) {
    const legVals = (o.legendValues ?? [maxVal, maxVal * 0.4, maxVal * 0.1]).filter((val) => val > 0).sort((a, b) => b - a);
    const maxLR = Math.min(24, radOf(legVals[0]));
    const pad = 9;
    const lw = maxLR * 2 + 80;
    const lh = maxLR * 2 + 34;
    const lx = o.legendPos?.x ?? (v.box.x + 10);
    const ly = o.legendPos?.y ?? (v.box.y + v.box.h - lh - 10);
    const cx = lx + pad + maxLR;
    const baseY = ly + lh - pad;
    rr(ctx, lx, ly, lw, lh, 10 * L.radius);
    ctx.fillStyle = alpha(c.bgSurface, 0.94);
    ctx.fill();
    ctx.strokeStyle = alpha(c.stroke, 0.75);
    ctx.lineWidth = 1.5 * L.rim;
    ctx.stroke();
    if (o.legendTitle) {
      ctx.font = font(c, 800, 14);
      ctx.fillStyle = c.label;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(o.legendTitle, lx + pad, ly + 5);
    }
    const legCol = resolveTone(c, o.tone, c.s1);
    ctx.font = font(c, 700, 14);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const val of legVals) {
      const r = Math.min(maxLR, radOf(val));
      const topY = baseY - r * 2;
      if (shape === 'square') {
        const s = r * 1.75;
        ctx.strokeStyle = legCol;
        ctx.lineWidth = 1.5;
        ctx.fillStyle = alpha(legCol, 0.2);
        ctx.fillRect(cx - s / 2, baseY - s, s, s);
        ctx.strokeRect(cx - s / 2, baseY - s, s, s);
      } else {
        ctx.beginPath();
        ctx.arc(cx, baseY - r, r, 0, Math.PI * 2);
        ctx.fillStyle = alpha(legCol, 0.2);
        ctx.fill();
        ctx.strokeStyle = legCol;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      const tickY = shape === 'square' ? baseY - r * 1.75 : topY;
      ctx.beginPath();
      ctx.moveTo(cx, tickY);
      ctx.lineTo(cx + maxLR + 8, tickY);
      ctx.strokeStyle = alpha(c.labelMuted, 0.7);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = c.label;
      ctx.fillText(fmtCompact(val) + (o.unit ? ' ' + o.unit : ''), cx + maxLR + 11, tickY);
    }
  }
  ctx.restore();
  return projected;
}

/**
 * Isolines (isobars / isotherms / isohyets) with optional shaded bands and inline labels.
 * contours: [{ value, coords: [[lon, lat], ...], closed?, label?, tone? }] or GeoJSON FeatureCollection/Feature[].
 * o: { levels, fillBands = false, labelInline = true, unit = '', tone, ramp = 'sequential', width = 2, dashed = false }
 */
export function drawIsolines(ctx, v, c, contours, o = {}) {
  const raw = contours?.type === 'FeatureCollection' ? contours.features : (Array.isArray(contours) ? contours : []);
  if (!raw.length) return;
  const items = raw.map((it) => {
    if (it.type === 'Feature') {
      const val = it.properties?.value ?? it.properties?.level;
      return { value: val, label: it.properties?.label, feature: it, closed: it.geometry?.type?.includes('Polygon'), tone: it.properties?.tone };
    }
    const closed = !!it.closed;
    const feature = {
      type: 'Feature',
      properties: { value: it.value },
      geometry: closed
        ? { type: 'Polygon', coordinates: [it.coords] }
        : { type: 'LineString', coordinates: it.coords },
    };
    return { value: it.value, label: it.label, feature, closed, coords: it.coords, tone: it.tone };
  });

  const vals = items.map((it) => it.value).filter((val) => Number.isFinite(val));
  const minV = vals.length ? Math.min(...vals) : 0;
  const maxV = vals.length ? Math.max(...vals) : 1;
  const ramp = buildThemeRamp(c, Math.max(3, items.length), o.ramp ?? 'sequential');
  const colFor = (it, i) => {
    if (it.tone != null) return resolveTone(c, it.tone, c.s1);
    if (o.tone != null) return resolveTone(c, o.tone, c.s1);
    if (Number.isFinite(it.value) && maxV > minV) {
      const u = clamp01((it.value - minV) / (maxV - minV));
      return ramp[Math.min(ramp.length - 1, Math.round(u * (ramp.length - 1)))];
    }
    return ramp[i % ramp.length];
  };

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (o.fillBands) {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.closed) continue;
      ctx.beginPath();
      v.path.context(ctx)(it.feature);
      ctx.fillStyle = alpha(colFor(it, i), o.bandAlpha ?? 0.22);
      ctx.fill();
    }
  }
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const col = colFor(it, i);
    ctx.beginPath();
    v.path.context(ctx)(it.feature);
    ctx.strokeStyle = col;
    ctx.lineWidth = o.width ?? 2;
    if (o.dashed) ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    if (o.labelInline !== false && (it.label != null || Number.isFinite(it.value))) {
      const pts = it.coords ?? (it.feature.geometry.type === 'LineString' ? it.feature.geometry.coordinates : it.feature.geometry.coordinates?.[0]);
      if (Array.isArray(pts) && pts.length >= 2) {
        const midIdx = Math.floor(pts.length * 0.5);
        const mp = v.at(pts[midIdx]);
        if (mp) {
          const txt = it.label ?? `${it.value}${o.unit ? ' ' + o.unit : ''}`;
          ctx.font = font(c, 800, 14);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineWidth = 4;
          ctx.strokeStyle = alpha(c.bgSurface, 0.92);
          ctx.strokeText(txt, mp[0], mp[1]);
          ctx.fillStyle = col;
          ctx.fillText(txt, mp[0], mp[1]);
        }
      }
    }
  }
  ctx.restore();
}

/**
 * Animated progressive route / pipeline / corridor tracer (t in 0..1) with directional arrowheads.
 * coords: [[lon, lat], ...]. o: { tone, dashed, arrows = true, arrowEvery = 75, width = 3.5, label, stops = true }
 * Returns { head: [x, y] | null, pts: [[x, y], ...] }.
 */
export function drawRoute(ctx, v, c, coords, t = 1, o = {}) {
  if (!Array.isArray(coords) || coords.length < 2) return { head: null, pts: [] };
  const prog = clamp01(t);
  const col = resolveTone(c, o.tone, c.warning);
  const w = o.width ?? 3.5;

  // Densify segments along great-circle arcs so curves stay true on every projection
  const dense = [];
  const segSteps = o.stepsPerSeg ?? 16;
  for (let i = 0; i < coords.length - 1; i++) {
    const interp = v.d3.geoInterpolate(coords[i], coords[i + 1]);
    for (let s = 0; s < segSteps; s++) {
      const p = v.at(interp(s / segSteps));
      if (p) dense.push(p);
    }
  }
  const lastP = v.at(coords[coords.length - 1]);
  if (lastP) dense.push(lastP);
  if (dense.length < 2) return { head: null, pts: dense };

  // Cumulative projected arc length
  const cum = [0];
  for (let i = 1; i < dense.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  }
  const totalLen = cum[cum.length - 1];
  if (totalLen < 1) return { head: dense[0], pts: dense };
  const targetLen = totalLen * prog;

  const drawn = [dense[0]];
  for (let i = 1; i < dense.length; i++) {
    if (cum[i] <= targetLen) {
      drawn.push(dense[i]);
    } else {
      const segLen = cum[i] - cum[i - 1];
      const frac = segLen > 1e-6 ? (targetLen - cum[i - 1]) / segLen : 0;
      drawn.push([
        dense[i - 1][0] + (dense[i][0] - dense[i - 1][0]) * frac,
        dense[i - 1][1] + (dense[i][1] - dense[i - 1][1]) * frac,
      ]);
      break;
    }
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Faint preview track for remaining route
  if (prog < 0.999 && o.preview !== false) {
    ctx.beginPath();
    dense.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.strokeStyle = alpha(col, 0.22);
    ctx.lineWidth = Math.max(1.5, w * 0.65);
    ctx.setLineDash([5, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // Drawn progress path with dark contrast casing
  if (drawn.length >= 2) {
    ctx.beginPath();
    drawn.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.strokeStyle = alpha(c.bgDeep, 0.65);
    ctx.lineWidth = w + 2.6;
    ctx.stroke();
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    if (o.dashed) ctx.setLineDash([9, 6]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Directional arrowheads along path
    const drawHead = (px, py, ang, sz) => {
      ctx.beginPath();
      ctx.moveTo(px + Math.cos(ang) * sz, py + Math.sin(ang) * sz);
      ctx.lineTo(px + Math.cos(ang + 2.45) * sz, py + Math.sin(ang + 2.45) * sz);
      ctx.lineTo(px + Math.cos(ang - 2.45) * sz, py + Math.sin(ang - 2.45) * sz);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = alpha(c.bgDeep, 0.65);
      ctx.lineWidth = 1.2;
      ctx.stroke();
    };
    if (o.arrows !== false) {
      const every = o.arrowEvery ?? 75;
      let nextMark = every * 0.65;
      let acc = 0;
      for (let i = 1; i < drawn.length; i++) {
        const dx = drawn[i][0] - drawn[i - 1][0], dy = drawn[i][1] - drawn[i - 1][1];
        const seg = Math.hypot(dx, dy);
        if (acc + seg >= nextMark && seg > 1) {
          const u = (nextMark - acc) / seg;
          const ax = drawn[i - 1][0] + dx * u, ay = drawn[i - 1][1] + dy * u;
          drawHead(ax, ay, Math.atan2(dy, dx), w * 2.1);
          nextMark += every;
        }
        acc += seg;
      }
      if (o.head !== false && targetLen > 8) {
        const a = drawn[drawn.length - 2], b = drawn[drawn.length - 1];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.5) {
          drawHead(b[0], b[1], Math.atan2(b[1] - a[1], b[0] - a[0]), w * 2.4);
        }
      }
    }
  }
  // Waypoint dots
  if (o.stops !== false) {
    for (let i = 0; i < coords.length; i++) {
      const p = v.at(coords[i]);
      if (!p) continue;
      ctx.beginPath();
      ctx.arc(p[0], p[1], i === 0 || i === coords.length - 1 ? 4.5 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = c.bgSurface;
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
  ctx.restore();

  const head = drawn[drawn.length - 1] ?? null;
  if (o.label && drawn.length >= 2) {
    const mid = drawn[Math.floor(drawn.length / 2)];
    pill(ctx, c, o.label, mid[0], mid[1] - 18, { size: 14, variant: 'outline', tone: col, display: true });
  }
  return { head, pts: drawn };
}

const NICE_KM = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000];
const EARTH_KM = 6371;

/**
 * Real cartographic scale bar computed live from great-circle km/px at map centre (d3.geoDistance).
 * (x, y) is the left-top anchor of the scale bar card.
 * Returns { km, px, kmPerPx } or null if projection cannot invert at centre.
 */
export function drawScaleBar(ctx, v, c, x, y, o = {}) {
  if (!v?.proj?.invert || !v?.d3?.geoDistance) return null;
  const cx = o.cx ?? (v.box.x + v.box.w / 2);
  const cy = o.cy ?? (v.box.y + v.box.h / 2);
  const span = 24;
  const llA = v.proj.invert([cx - span, cy]);
  const llB = v.proj.invert([cx + span, cy]);
  if (!llA || !llB || !Number.isFinite(llA[0]) || !Number.isFinite(llB[0])) return null;
  const distKm = v.d3.geoDistance(llA, llB) * EARTH_KM;
  if (!(distKm > 0)) return null;
  const kmPerPx = distKm / (span * 2);
  const minW = o.minW ?? 58, maxW = o.maxW ?? 128;
  let chosenKm = NICE_KM[0];
  for (const km of NICE_KM) {
    const px = km / kmPerPx;
    if (px >= minW && px <= maxW) { chosenKm = km; break; }
    if (px < minW) chosenKm = km;
  }
  const barPx = clamp(chosenKm / kmPerPx, 36, maxW + 18);
  const segs = o.segments ?? 4;
  const padX = 10, padY = 6, barH = 7;
  const cardW = barPx + padX * 2 + 14;
  const cardH = padY * 2 + barH + 22;
  const L = lookOf();

  ctx.save();
  rr(ctx, x, y, cardW, cardH, 9 * L.radius);
  ctx.fillStyle = alpha(c.bgSurface, 0.94);
  ctx.fill();
  ctx.strokeStyle = alpha(c.stroke, 0.75);
  ctx.lineWidth = 1.5 * L.rim;
  ctx.stroke();

  const bx = x + padX + 4;
  const by = y + padY + 18;
  const segW = barPx / segs;
  for (let i = 0; i < segs; i++) {
    ctx.fillStyle = i % 2 === 0 ? c.label : c.bgDeep;
    ctx.fillRect(bx + i * segW, by, segW, barH);
  }
  ctx.strokeStyle = c.label;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(bx, by, barPx, barH);

  ctx.font = font(c, 800, 14);
  ctx.fillStyle = c.label;
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'left';
  ctx.fillText('0', bx, by - 2);
  if (barPx >= 118) {
    ctx.textAlign = 'center';
    ctx.fillText(fmtCompact(chosenKm / 2), bx + barPx / 2, by - 2);
  }
  ctx.textAlign = 'right';
  ctx.fillText(`${chosenKm.toLocaleString('en-IN')} km`, bx + barPx, by - 2);
  ctx.restore();
  return { km: chosenKm, px: barPx, kmPerPx };
}

/**
 * Cartographic North arrow compass rose badge at centre (x, y).
 * o: { size = 28, angle = 0 (radians clockwise from up), showCard = true }
 */
export function drawNorthArrow(ctx, c, x, y, o = {}) {
  const sz = o.size ?? 26;
  const ang = o.angle ?? 0;
  const L = lookOf();
  ctx.save();
  if (o.showCard !== false) {
    const r = sz * 0.92;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = alpha(c.bgSurface, 0.88);
    ctx.fill();
    ctx.strokeStyle = alpha(c.stroke, 0.75);
    ctx.lineWidth = 1.8 * L.rim;
    ctx.stroke();
  }
  ctx.translate(x, y + 3);
  ctx.rotate(ang);
  const tip = -sz * 0.52, tail = sz * 0.36, notch = sz * 0.14, hw = sz * 0.28;
  // Left lit half
  ctx.beginPath();
  ctx.moveTo(0, tip);
  ctx.lineTo(-hw, tail);
  ctx.lineTo(0, notch);
  ctx.closePath();
  ctx.fillStyle = o.accent ?? c.bad;
  ctx.fill();
  // Right shaded half
  ctx.beginPath();
  ctx.moveTo(0, tip);
  ctx.lineTo(hw, tail);
  ctx.lineTo(0, notch);
  ctx.closePath();
  ctx.fillStyle = o.tone ?? c.label;
  ctx.fill();
  ctx.strokeStyle = darken(o.tone ?? c.label, 0.35);
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, tip); ctx.lineTo(hw, tail); ctx.lineTo(0, notch); ctx.lineTo(-hw, tail); ctx.closePath();
  ctx.stroke();
  // Bold N label above tip
  ctx.font = font(c, 800, Math.max(14, Math.round(sz * 0.5)), true);
  ctx.fillStyle = o.accent ?? c.bad;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('N', 0, tip - 1);
  ctx.restore();
}

