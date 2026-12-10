/**
 * SimProjection - Interactive map projections, Tissot distortion ellipses,
 * Great-Circle vs Rhumb-Line comparisons, and 24-zone UTC / IST / IDL clocks.
 * Uses vendored d3-geo via SimGeo.d3() and closed theme tokens from SimLook.
 *
 *   PROJECTION_KINDS                  ['mercator', 'cylindricalEqualArea', 'conicEqualArea',
 *                                      'azimuthalEquidistant', 'orthographic', 'naturalEarth1']
 *   PROJECTION_META                   human labels and preserved properties per kind
 *   buildProjection(d3, kind, rect, o)   sync GeoMap-compatible view { proj, path, at, box, kind }
 *   projectionSpec(kind, rect, o)        async GeoMap-compatible view using SimGeo.d3()
 *   drawTissotIndicatrix(ctx, v, c, o)   true geodesic circles showing exact area/shape distortion
 *   greatCirclePoints / rhumbPoints / compareRouteDistances   pure spherical/loxodrome math
 *   drawGreatCircleVsRhumb(ctx, v, c, fromLL, toLL, o)        draws both routes + distance diff
 *   localTimeAt(utcHours, lonDeg, offsetHours)                pure zone/solar clock math
 *   drawTimeZoneClock(ctx, v, c, rect, o)                     24 zones + IST 82.5E (+5:30) + IDL 180
 *
 * ASCII only. Colours: resolved c.* tokens only.
 */
import { SimGeo } from 'simulations/base/SimGeo.js';
import { alpha, lighten, darken, pill, rr, font, clamp } from './SimLook.js';
import { lookOf } from './lookProfile.js';

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const EARTH_KM = 6371;

export const PROJECTION_KINDS = [
  'mercator',
  'cylindricalEqualArea',
  'conicEqualArea',
  'azimuthalEquidistant',
  'orthographic',
  'naturalEarth1',
];

export const PROJECTION_META = {
  mercator: {
    label: 'Mercator',
    property: 'Conformal (shapes & angles)',
    note: 'Poles inflate dramatically; straight lines are constant-bearing rhumb lines.',
  },
  cylindricalEqualArea: {
    label: 'Cylindrical Equal-Area',
    property: 'Equal-area',
    note: 'True relative land areas, but high latitudes are compressed north-south.',
  },
  conicEqualArea: {
    label: 'Albers Conic Equal-Area',
    property: 'Equal-area (mid-latitude)',
    note: 'Low distortion along two standard parallels; ideal for India & mid-latitude regions.',
  },
  azimuthalEquidistant: {
    label: 'Azimuthal Equidistant',
    property: 'True distance from centre',
    note: 'Distances and bearings from the centre point are exact; outer rim stretches.',
  },
  orthographic: {
    label: 'Orthographic (Globe)',
    property: 'Space perspective',
    note: 'Earth as seen from infinity; foreshortens smoothly toward the limb.',
  },
  naturalEarth1: {
    label: 'Natural Earth',
    property: 'Compromise',
    note: 'Balances area and shape gently across the whole world for thematic maps.',
  },
};

function makeCylindricalEqualArea(d3, parallelDeg = 0) {
  const phi0 = clamp(parallelDeg, -60, 60) * DEG;
  const c0 = Math.cos(phi0);
  const raw = (lam, phi) => [lam * c0, Math.sin(phi) / c0];
  raw.invert = (x, y) => [x / c0, Math.asin(clamp(y * c0, -1, 1))];
  return d3.geoProjection(raw);
}

/**
 * Synchronous projection view builder (takes resolved d3 module).
 * Returns a GeoMap-compatible view: { proj, path, at, box, kind, graticule, d3, setRotate, centre }.
 */
export function buildProjection(d3, kind, rect, o = {}) {
  const k = PROJECTION_KINDS.includes(kind) ? kind : 'naturalEarth1';
  const box = {
    x: rect?.x ?? 0,
    y: rect?.y ?? 0,
    w: rect?.w ?? 640,
    h: rect?.h ?? 360,
  };
  const pad = o.pad ?? 8;
  const ext = [[box.x + pad, box.y + pad], [box.x + box.w - pad, box.y + box.h - pad]];
  let proj;

  if (k === 'mercator') {
    proj = d3.geoMercator();
  } else if (k === 'cylindricalEqualArea') {
    proj = makeCylindricalEqualArea(d3, o.parallels?.[0] ?? 0);
  } else if (k === 'conicEqualArea') {
    proj = d3.geoConicEqualArea().parallels(o.parallels ?? [15, 45]);
  } else if (k === 'azimuthalEquidistant') {
    proj = d3.geoAzimuthalEquidistant().clipAngle(o.clipAngle ?? 172);
  } else if (k === 'orthographic') {
    proj = d3.geoOrthographic().clipAngle(90);
  } else {
    proj = d3.geoNaturalEarth1();
  }

  if (o.rotate) proj.rotate(o.rotate);
  else if (k === 'conicEqualArea') proj.rotate([-80, 0, 0]);
  else if (k === 'orthographic' || k === 'azimuthalEquidistant') proj.rotate([-78, -20, 0]);

  if (o.center && typeof proj.center === 'function') proj.center(o.center);

  if (o.extent) {
    const [[a, b], [c2, d]] = o.extent;
    proj.fitExtent(ext, { type: 'MultiPoint', coordinates: [[a, b], [c2, d], [a, d], [c2, b]] });
  } else if (k === 'mercator') {
    // Clamp Mercator latitude to [-76, 76] so the sphere fits cleanly inside rect without pole blowup
    proj.fitExtent(ext, {
      type: 'MultiPoint',
      coordinates: [[-180, -76], [180, 76], [-180, 76], [180, -76]],
    });
    proj.clipExtent([[box.x, box.y], [box.x + box.w, box.y + box.h]]);
  } else if (k === 'conicEqualArea') {
    proj.fitExtent(ext, {
      type: 'MultiPoint',
      coordinates: [[-180, -55], [180, 78], [0, 78], [0, -55], [-90, 20], [90, 20]],
    });
    proj.clipExtent([[box.x, box.y], [box.x + box.w, box.y + box.h]]);
  } else {
    proj.fitExtent(ext, { type: 'Sphere' });
  }

  const path = d3.geoPath(proj);
  if (o.ctx) path.context(o.ctx);
  const graticule = d3.geoGraticule().step(o.graticule ?? [30, 30])();

  return {
    proj,
    path,
    box,
    kind: k,
    graticule,
    d3,
    at(ll) {
      if (!ll || !Number.isFinite(ll[0]) || !Number.isFinite(ll[1])) return null;
      const clip = typeof proj.clipAngle === 'function' ? proj.clipAngle() : null;
      if (clip && clip < 180) {
        const rot = proj.rotate();
        if (d3.geoDistance(ll, [-rot[0], -rot[1]]) > clip * DEG - 1e-4) return null;
      }
      const p = proj(ll);
      if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return null;
      if (p[0] < box.x - 4 || p[0] > box.x + box.w + 4 || p[1] < box.y - 4 || p[1] > box.y + box.h + 4) return null;
      return p;
    },
    setRotate(r) { proj.rotate(r); },
    centre() { const t = proj.translate(); return { x: t[0], y: t[1], r: proj.scale() }; },
  };
}

/**
 * Async projection spec matching GeoMap view contract: { proj, path, at, box, kind }.
 * kind: one of PROJECTION_KINDS. rect: { x, y, w, h }.
 * o: { rotate, parallels, center, extent, pad, graticule, ctx, d3 }
 */
export async function projectionSpec(kind, rect, o = {}) {
  const d3 = o.d3 ?? await SimGeo.d3();
  return buildProjection(d3, kind, rect, o);
}

/**
 * Draw Tissot's Indicatrix: identical geodesic circles (radiusDeg) placed across
 * a lat/lon grid so learners immediately see exact area vs shape distortion.
 * o: { stepDeg = 30, radiusDeg = 5, tone = c.s4, fillAlpha = 0.28, strokeWidth = 1.6, latRange = [-60, 60] }
 */
export function drawTissotIndicatrix(ctx, v, c, o = {}) {
  if (!v?.d3?.geoCircle) return 0;
  const step = Math.max(10, o.stepDeg ?? 30);
  const rad = Math.max(1, o.radiusDeg ?? 5);
  const col = o.tone ?? c.s4;
  const [latMin, latMax] = o.latRange ?? [-60, 60];
  const circleGen = v.d3.geoCircle().radius(rad).precision(6);
  let count = 0;

  ctx.save();
  ctx.beginPath();
  ctx.rect(v.box.x, v.box.y, v.box.w, v.box.h);
  ctx.clip();
  ctx.fillStyle = alpha(col, o.fillAlpha ?? 0.28);
  ctx.strokeStyle = alpha(col, o.strokeAlpha ?? 0.88);
  ctx.lineWidth = o.strokeWidth ?? 1.6;

  for (let lat = latMin; lat <= latMax; lat += step) {
    for (let lon = -150; lon <= 150; lon += step) {
      const center = v.at([lon, lat]);
      if (!center) continue;
      const circle = circleGen.center([lon, lat])();
      ctx.beginPath();
      v.path.context(ctx)(circle);
      ctx.fill();
      ctx.stroke();
      count++;
    }
  }
  ctx.restore();
  return count;
}

// -- Great Circle vs Rhumb Line (Loxodrome) --------------------------------------

/** Pure geodesic spherical interpolation returning [[lon, lat], ...]. */
export function greatCirclePoints(fromLL, toLL, steps = 48) {
  const [lon1, lat1] = [fromLL[0] * DEG, fromLL[1] * DEG];
  const [lon2, lat2] = [toLL[0] * DEG, toLL[1] * DEG];
  const x1 = Math.cos(lat1) * Math.cos(lon1), y1 = Math.cos(lat1) * Math.sin(lon1), z1 = Math.sin(lat1);
  const x2 = Math.cos(lat2) * Math.cos(lon2), y2 = Math.cos(lat2) * Math.sin(lon2), z2 = Math.sin(lat2);
  const dot = clamp(x1 * x2 + y1 * y2 + z1 * z2, -1, 1);
  const omega = Math.acos(dot);
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    let x, y, z;
    if (omega < 1e-6) {
      x = x1 + (x2 - x1) * u;
      y = y1 + (y2 - y1) * u;
      z = z1 + (z2 - z1) * u;
    } else {
      const s = Math.sin(omega);
      const a = Math.sin((1 - u) * omega) / s;
      const b = Math.sin(u * omega) / s;
      x = a * x1 + b * x2;
      y = a * y1 + b * y2;
      z = a * z1 + b * z2;
    }
    const lat = Math.atan2(z, Math.hypot(x, y)) * RAD;
    const lon = Math.atan2(y, x) * RAD;
    pts.push([lon, lat]);
  }
  return pts;
}

const mercPsi = (latRad) => Math.log(Math.tan(Math.PI / 4 + clamp(latRad, -85 * DEG, 85 * DEG) / 2));

/** Pure constant-bearing rhumb line (loxodrome) returning [[lon, lat], ...]. */
export function rhumbPoints(fromLL, toLL, steps = 48) {
  const lat1 = fromLL[1] * DEG, lat2 = toLL[1] * DEG;
  const lon1 = fromLL[0] * DEG;
  let dLon = (toLL[0] - fromLL[0]) * DEG;
  if (Math.abs(dLon) > Math.PI) dLon = dLon > 0 ? dLon - Math.PI * 2 : dLon + Math.PI * 2;
  const psi1 = mercPsi(lat1);
  const dPsi = mercPsi(lat2) - psi1;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const lat = lat1 + (lat2 - lat1) * u;
    let lon;
    if (Math.abs(dPsi) > 1e-8) {
      const fracPsi = (mercPsi(lat) - psi1) / dPsi;
      lon = lon1 + dLon * fracPsi;
    } else {
      lon = lon1 + dLon * u;
    }
    let lonDeg = lon * RAD;
    lonDeg = ((lonDeg + 540) % 360) - 180;
    pts.push([lonDeg, lat * RAD]);
  }
  return pts;
}

/** Compare exact Great Circle vs Rhumb Line distances (km) and constant rhumb bearing (deg). */
export function compareRouteDistances(fromLL, toLL) {
  const lat1 = fromLL[1] * DEG, lat2 = toLL[1] * DEG;
  const dLat = lat2 - lat1;
  let dLon = (toLL[0] - fromLL[0]) * DEG;
  if (Math.abs(dLon) > Math.PI) dLon = dLon > 0 ? dLon - Math.PI * 2 : dLon + Math.PI * 2;
  // Haversine great-circle distance
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  const gcKm = 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
  // Loxodrome distance & constant bearing
  const dPsi = mercPsi(lat2) - mercPsi(lat1);
  const q = Math.abs(dPsi) > 1e-10 ? dLat / dPsi : Math.cos(lat1);
  const rhumbKm = Math.hypot(dLat, q * dLon) * EARTH_KM;
  const bearingDeg = ((Math.atan2(dLon, dPsi) * RAD) + 360) % 360;
  return {
    gcKm: Math.round(gcKm),
    rhumbKm: Math.round(rhumbKm),
    diffKm: Math.max(0, Math.round(rhumbKm - gcKm)),
    bearingDeg: Math.round(bearingDeg * 10) / 10,
  };
}

/**
 * Draw Great Circle (shortest path) vs Rhumb Line (constant compass bearing) on map view v.
 * o: { gcTone = c.good, rhumbTone = c.warning, fromLabel, toLabel, steps = 56, width = 3 }
 * Returns { gcKm, rhumbKm, diffKm, bearingDeg }.
 */
export function drawGreatCircleVsRhumb(ctx, v, c, fromLL, toLL, o = {}) {
  const steps = o.steps ?? 56;
  const gcTone = o.gcTone ?? c.good;
  const rhumbTone = o.rhumbTone ?? c.warning;
  const w = o.width ?? 3;
  const gcCoords = greatCirclePoints(fromLL, toLL, steps);
  const rhCoords = rhumbPoints(fromLL, toLL, steps);
  const stats = compareRouteDistances(fromLL, toLL);

  const strokeCoords = (coords, col, dashed) => {
    ctx.beginPath();
    let drawing = false;
    let prev = null;
    for (const ll of coords) {
      const p = v.at(ll);
      if (!p) { drawing = false; prev = null; continue; }
      if (!drawing || (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) > v.box.w * 0.4)) {
        ctx.moveTo(p[0], p[1]);
        drawing = true;
      } else {
        ctx.lineTo(p[0], p[1]);
      }
      prev = p;
    }
    ctx.strokeStyle = alpha(c.bgDeep, 0.65);
    ctx.lineWidth = w + 2.4;
    ctx.setLineDash(dashed ? [8, 6] : []);
    ctx.stroke();
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.stroke();
    ctx.setLineDash([]);
  };

  ctx.save();
  ctx.beginPath();
  ctx.rect(v.box.x, v.box.y, v.box.w, v.box.h);
  ctx.clip();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  strokeCoords(rhCoords, rhumbTone, true);
  strokeCoords(gcCoords, gcTone, false);

  for (const [ll, lbl] of [[fromLL, o.fromLabel], [toLL, o.toLabel]]) {
    const p = v.at(ll);
    if (!p) continue;
    ctx.beginPath();
    ctx.arc(p[0], p[1], 5, 0, Math.PI * 2);
    ctx.fillStyle = c.label;
    ctx.fill();
    ctx.strokeStyle = c.bgDeep;
    ctx.lineWidth = 2;
    ctx.stroke();
    if (lbl) {
      ctx.font = font(c, 800, 14);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineWidth = 4;
      ctx.strokeStyle = alpha(c.bgSurface, 0.9);
      ctx.strokeText(lbl, p[0], p[1] - 8);
      ctx.fillStyle = c.label;
      ctx.fillText(lbl, p[0], p[1] - 8);
    }
  }
  ctx.restore();
  return stats;
}

// -- Time Zone Clock (24 Standard Zones + IST 82.5E + IDL 180) -------------------

/**
 * Pure time-zone calculation from UTC hours (0..24) and longitude or explicit offsetHours.
 * Returns { hours, minutes, dayDelta (-1|0|+1), zoneOffset, label: 'HH:MM' }.
 */
export function localTimeAt(utcHours, lonDeg = 0, offsetHours = null) {
  const zoneOffset = offsetHours != null ? offsetHours : Math.round(lonDeg / 15);
  const raw = utcHours + zoneOffset;
  const dayDelta = raw < 0 ? -1 : raw >= 24 ? 1 : 0;
  const wrapped = ((raw % 24) + 24) % 24;
  const hours = Math.floor(wrapped);
  const minutes = Math.round((wrapped - hours) * 60) % 60;
  const pad2 = (n) => String(n).padStart(2, '0');
  return { hours, minutes, dayDelta, zoneOffset, label: `${pad2(hours)}:${pad2(minutes)}` };
}

/**
 * Draw 24 standard hourly longitude time-zone bands, Prime Meridian (0 deg UTC),
 * IST 82.5 deg E (+5:30) highlight, and International Date Line (180 deg) date-jump.
 * Accepts either (ctx, v, c, rect, o) or 4-arg (ctx, v, c, o) using v.box as rect.
 */
export function drawTimeZoneClock(ctx, v, c, rectOrOpts, maybeOpts) {
  const hasRect = rectOrOpts && typeof rectOrOpts.w === 'number';
  const rect = hasRect ? rectOrOpts : (v?.box ?? { x: 20, y: 76, w: 640, h: 320 });
  const o = (hasRect ? maybeOpts : rectOrOpts) ?? {};
  const utcHours = ((Number(o.utcHours ?? 12) % 24) + 24) % 24;
  const highlightZone = o.highlightZone ?? 5.5; // IST UTC+5:30 at 82.5 E
  const showIDL = o.showIDL !== false;
  const L = lookOf();

  const xOfLon = (lon) => {
    if (v?.proj) {
      const p = v.proj([lon, 0]);
      if (p && Number.isFinite(p[0])) return p[0];
    }
    return rect.x + ((lon + 180) / 360) * rect.w;
  };

  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();

  // 24 standard time-zone strips (-12..+12, each 15 degrees wide)
  const topY = rect.y;
  const botY = rect.y + rect.h;
  for (let z = -12; z <= 11; z++) {
    const lonL = Math.max(-180, z * 15 - 7.5);
    const lonR = Math.min(180, z * 15 + 7.5);
    const xL = xOfLon(lonL);
    const xR = xOfLon(lonR);
    if (xR <= xL) continue;
    // Day/night shading hint based on local solar hour
    const lt = localTimeAt(utcHours, z * 15, z);
    const isNight = lt.hours < 6 || lt.hours >= 19;
    ctx.fillStyle = isNight
      ? alpha(c.bgDeep, 0.24)
      : alpha(z % 2 === 0 ? c.s1 : c.bgSurface, 0.08);
    ctx.fillRect(xL, topY, xR - xL, rect.h);
    ctx.strokeStyle = alpha(c.labelMuted, 0.2);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(xL, topY);
    ctx.lineTo(xL, botY);
    ctx.stroke();
  }

  // Prime Meridian (0 deg UTC / GMT)
  const x0 = xOfLon(0);
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 2.2;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  ctx.moveTo(x0, topY);
  ctx.lineTo(x0, botY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Highlighted Standard Meridian (default IST 82.5 deg E = UTC+5:30)
  const hiLon = highlightZone * 15; // 5.5 * 15 = 82.5 deg E
  const xHi = xOfLon(hiLon);
  const bandHalf = Math.max(8, (xOfLon(hiLon + 7.5) - xOfLon(hiLon - 7.5)) / 2);
  ctx.fillStyle = alpha(c.warning, 0.16);
  ctx.fillRect(xHi - bandHalf, topY, bandHalf * 2, rect.h);
  ctx.strokeStyle = c.warning;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(xHi, topY);
  ctx.lineTo(xHi, botY);
  ctx.stroke();

  // International Date Line (180 deg E / W)
  if (showIDL) {
    for (const idlLon of [-179.5, 179.5]) {
      const xi = xOfLon(idlLon);
      ctx.strokeStyle = c.bad;
      ctx.lineWidth = 2.6;
      ctx.setLineDash([7, 4]);
      ctx.beginPath();
      ctx.moveTo(xi, topY);
      ctx.lineTo(xi, botY);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Probe longitude meridian (if user clicked/dragged a point)
  let probeTime = null;
  if (Number.isFinite(o.probeLon)) {
    const xp = xOfLon(o.probeLon);
    ctx.strokeStyle = c.good;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(xp, topY);
    ctx.lineTo(xp, botY);
    ctx.stroke();
    probeTime = localTimeAt(utcHours, o.probeLon);
  }
  ctx.restore();

  // Bottom UTC offset ruler (-12 to +12 every 3 hours)
  ctx.save();
  ctx.font = font(c, 800, 14);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let z = -12; z <= 12; z += 3) {
    const lx = xOfLon(clamp(z * 15, -178, 178));
    const tag = z === 0 ? 'UTC' : z > 0 ? `+${z}` : `\u2212${Math.abs(z)}`;
    ctx.fillStyle = z === 0 ? (c.s1ink ?? c.accent) : c.labelMuted;
    ctx.fillText(tag, lx, botY + 4);
  }

  // Key meridian badges (UTC, IST 82.5E, IDL)
  const utcT = localTimeAt(utcHours, 0, 0);
  const istT = localTimeAt(utcHours, hiLon, highlightZone);
  const istDay = istT.dayDelta > 0 ? ' (+1d)' : istT.dayDelta < 0 ? ' (\u22121d)' : '';
  pill(ctx, c, `UTC ${utcT.label}`, x0, topY + 18, { size: 14, variant: 'outline', tone: c.accent, display: true });
  const istLabel = highlightZone === 5.5
    ? `IST 82.5\u00b0E ${istT.label}${istDay}`
    : `UTC+${highlightZone} ${istT.label}${istDay}`;
  pill(ctx, c, istLabel, clamp(xHi, rect.x + 100, rect.x + rect.w - 100), topY + 50, {
    size: 14, variant: 'tint', tone: c.warning, display: true,
  });
  if (showIDL) {
    pill(ctx, c, 'IDL 180\u00b0 (+1d \u2190|\u2192 \u22121d)', rect.x + rect.w - 8, botY - 20, {
      align: 'right', size: 14, variant: 'tint', tone: c.bad, display: true,
    });
  }

  // Optional compact clock summary strip when probeLon is active
  if (probeTime) {
    const ew = o.probeLon >= 0 ? `${Math.abs(o.probeLon).toFixed(1)}\u00b0E` : `${Math.abs(o.probeLon).toFixed(1)}\u00b0W`;
    const sign = probeTime.zoneOffset >= 0 ? `+${probeTime.zoneOffset}` : `\u2212${Math.abs(probeTime.zoneOffset)}`;
    const dTag = probeTime.dayDelta > 0 ? ' (+1d)' : probeTime.dayDelta < 0 ? ' (\u22121d)' : '';
    const txt = `${ew} (UTC${sign}): ${probeTime.label}${dTag}`;
    const px = clamp(xOfLon(o.probeLon), rect.x + 128, rect.x + rect.w - 128);
    pill(ctx, c, txt, px, botY - 24, { size: 14, variant: 'outline', tone: c.good, display: true });
  }
  ctx.restore();

  return { utc: utcT, highlight: istT, probe: probeTime };
}
