/**
 * SimTopoSpec - Pure topographic contour, profile slicer & slope gradient
 * calculations for Geography (zero DOM/Canvas, Node-testable, ASCII-only).
 *
 * Exports:
 * - TOPO_LANDFORMS: 5 classic contour landforms (conical-hill, saddle-col, v-valley, escarpment, plateau)
 * - valleyStreamU(v): incised river centerline u-coordinate in v-valley
 * - elevationAt(landformId, u, v, params): analytical isotropic elevation in meters
 * - sampleProfileAB(landformId, pinA, pinB, opts): exact transect profile + VI, HE, 1 in N gradient
 * - contourMapSpec(params): marching-squares contour map + A-B profile spec
 * - slopeGradientSpec(params): steep scarp vs gentle dip spacing + curved ridge contour grid
 * - topoSpec(kind, params): unified spec builder
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const DEFAULT_ASPECT = 2.75;

export const TOPO_LANDFORMS = [
  {
    id: 'conical-hill',
    label: 'Conical Hill',
    shortLabel: 'Hill',
    summary: 'Concentric circular contours increasing evenly toward a central peak.',
    defaultA: { u: 0.14, v: 0.56 },
    defaultB: { u: 0.86, v: 0.44 },
    spotHeights: [{ u: 0.50, v: 0.50, tag: 'Summit' }],
  },
  {
    id: 'saddle-col',
    label: 'Saddle / Col',
    shortLabel: 'Saddle',
    summary: 'Twin peaks joined by a lower mountain pass (col) with hourglass contours.',
    defaultA: { u: 0.14, v: 0.56 },
    defaultB: { u: 0.86, v: 0.44 },
    spotHeights: [
      { u: 0.34, v: 0.50, tag: 'Peak W' },
      { u: 0.50, v: 0.50, tag: 'Col' },
      { u: 0.66, v: 0.50, tag: 'Peak E' },
    ],
  },
  {
    id: 'v-valley',
    label: 'V-Valley',
    shortLabel: 'V-Valley',
    summary: 'V-shaped contours bend upstream toward higher ground along a river trough.',
    defaultA: { u: 0.14, v: 0.56 },
    defaultB: { u: 0.86, v: 0.44 },
    spotHeights: [
      { u: 0.22, v: 0.20, tag: 'Spur W' },
      { u: 0.78, v: 0.20, tag: 'Spur E' },
    ],
  },
  {
    id: 'escarpment',
    label: 'Escarpment',
    shortLabel: 'Scarp',
    summary: 'Asymmetric ridge: tightly packed steep scarp slope vs wide gentle dip slope.',
    defaultA: { u: 0.14, v: 0.56 },
    defaultB: { u: 0.86, v: 0.44 },
    spotHeights: [{ u: 0.34, v: 0.50, tag: 'Crest' }],
  },
  {
    id: 'plateau',
    label: 'Plateau',
    shortLabel: 'Plateau',
    summary: 'Steep closely spaced rim contours enclosing a broad flat high tableland.',
    defaultA: { u: 0.14, v: 0.56 },
    defaultB: { u: 0.86, v: 0.44 },
    spotHeights: [{ u: 0.50, v: 0.50, tag: 'Tableland' }],
  },
];

/** Centerline u-coordinate of the incised river in the v-valley landform. */
export function valleyStreamU(v) {
  return 0.50 + 0.042 * Math.sin((v - 0.12) * Math.PI * 1.45) - 0.014 * Math.sin(v * Math.PI * 2.6);
}

/** Smoothly curved escarpment crest u-coordinate. */
function escarpmentCrestU(v, baseCrest = 0.34) {
  return baseCrest + 0.022 * Math.sin((v - 0.50) * Math.PI * 1.35);
}

/**
 * Exact analytical elevation in meters for normalized map coords u, v in [0, 1].
 * Computed in isotropic 1:1 ground scale (aspect ~ 2.75 for wide map panels)
 * with subtle deterministic harmonic ridges so landforms read like authentic terrain.
 */
export function elevationAt(landformId, u, v, params = {}) {
  const x = clamp(Number(u) || 0, 0, 1);
  const y = clamp(Number(v) || 0, 0, 1);
  const aspect = clamp(Number(params.aspect ?? DEFAULT_ASPECT), 1.0, 4.0);
  const dx = (x - 0.50) * aspect;
  const dy = y - 0.50;

  if (landformId === 'saddle-col') {
    const dx1 = (x - 0.34) * aspect;
    const dx2 = (x - 0.66) * aspect;
    const a1 = Math.atan2(dy, dx1);
    const a2 = Math.atan2(dy, dx2);
    const h1 = 1 + 0.045 * Math.cos(3 * a1 + 0.5);
    const h2 = 1 + 0.045 * Math.cos(3 * a2 - 0.7);
    const r1 = Math.hypot(dx1, dy) * h1;
    const r2 = Math.hypot(dx2, dy) * h2;
    const p1 = 186 * Math.exp(-r1 * r1 * 8.4);
    const p2 = 172 * Math.exp(-r2 * r2 * 8.8);
    const bridge = 96 * Math.exp(-dy * dy * 11.5) * Math.exp(-Math.pow(dx / 0.66, 2));
    return +(94 + p1 + p2 + bridge * 0.52).toFixed(2);
  }

  if (landformId === 'v-valley') {
    const streamU = valleyStreamU(y);
    const duIso = Math.abs(x - streamU) * aspect;
    const regional = 112 + (1 - y) * 168;
    // Crisp V-notch carved deepest along the river so V-contours point sharply UPSTREAM
    const vNotch = 114 * Math.max(0, 1 - Math.hypot(duIso, 0.036) / 0.86);
    const spurLift = 18 * Math.sin(Math.min(1, duIso / 0.92) * Math.PI * 0.5);
    const micro = 4.5 * Math.sin(duIso * 5.2 + y * 4.0) * Math.min(1, duIso * 2.4);
    return +(clamp(regional - vNotch + spurLift + micro, 86, 315)).toFixed(2);
  }

  if (landformId === 'escarpment') {
    const baseCrest = clamp(Number(params.crestU ?? 0.34), 0.22, 0.48);
    const cU = escarpmentCrestU(y, baseCrest);
    const undul = 6.5 * Math.cos((y - 0.50) * Math.PI * 1.4) + 2.5 * Math.sin(y * Math.PI * 3.1);
    if (x < cU) {
      // Tightly packed cliff contours along steep west scarp face
      const s = 1 / (1 + Math.exp((cU - x - 0.075) * 38));
      return +(98 + 194 * s + undul).toFixed(2);
    }
    // Broad gentle dip slope descending eastward
    const g = (x - cU) / Math.max(0.1, 1 - cU);
    return +(292 - 172 * Math.pow(g, 0.92) + undul).toFixed(2);
  }

  if (landformId === 'plateau') {
    const theta = Math.atan2(dy, dx);
    const edgeMod = 1 + 0.042 * Math.cos(4 * theta + 0.4) + 0.022 * Math.sin(3 * theta - 0.5);
    const px = Math.abs(dx) / 0.72;
    const py = Math.abs(dy) / 0.31;
    const superR = Math.pow(Math.pow(px, 5) + Math.pow(py, 5), 0.2) * edgeMod;
    const z = 96 + 194 / (1 + Math.exp((superR - 0.94) * 16.5));
    return +z.toFixed(2);
  }

  // Default: 'conical-hill' in isotropic 1:1 ground scale with organic harmonic ridges
  const theta = Math.atan2(dy, dx);
  const harmonic = 1 + 0.052 * Math.cos(3 * theta + 0.7) + 0.026 * Math.sin(5 * theta - 0.45);
  const rIso = Math.hypot(dx, dy) * harmonic;
  const cone = 208 * Math.exp(-rIso * rIso * 6.0);
  // Subtle eastern foothill apron so default A (left base) -> B (right flank) shows clean elevation contrast
  const apron = 16 * clamp((x - 0.50) / 0.50, 0, 1) * clamp((rIso - 0.32) / 0.45, 0, 1);
  const gentleUndul = 3.2 * Math.sin(dx * 3.1 + dy * 2.4) * clamp(rIso / 0.35, 0, 1);
  return +(96 + cone + apron + gentleUndul).toFixed(2);
}

/**
 * Sample elevation profile along transect line A(u1,v1) -> B(u2,v2).
 * Computes Vertical Interval (VI), Horizontal Equivalent (HE), and Gradient (1 in N).
 */
export function sampleProfileAB(landformId, pinA, pinB, opts = {}) {
  const samples = clamp(Math.round(Number(opts.samples ?? 72)), 12, 160);
  const mapWidthM = clamp(Number(opts.mapWidthM ?? 2000), 200, 20000);
  const aspect = clamp(Number(opts.aspect ?? DEFAULT_ASPECT), 1.0, 4.0);
  const aU = clamp(Number(pinA?.u ?? pinA?.x ?? 0.14), 0.04, 0.96);
  const aV = clamp(Number(pinA?.v ?? pinA?.y ?? 0.56), 0.06, 0.94);
  const bU = clamp(Number(pinB?.u ?? pinB?.x ?? 0.86), 0.04, 0.96);
  const bV = clamp(Number(pinB?.v ?? pinB?.y ?? 0.44), 0.06, 0.94);

  const du = bU - aU;
  const dv = (bV - aV) / aspect;
  const heM = Math.max(10, Math.round(Math.hypot(du, dv) * mapWidthM));

  const points = [];
  let minElevM = Infinity;
  let maxElevM = -Infinity;
  let peakIdx = 0;
  for (let i = 0; i <= samples; i++) {
    const f = i / samples;
    const u = aU + du * f;
    const v = aV + (bV - aV) * f;
    const elevM = elevationAt(landformId, u, v, { ...opts, aspect });
    if (elevM < minElevM) minElevM = elevM;
    if (elevM > maxElevM) {
      maxElevM = elevM;
      peakIdx = i;
    }
    points.push({
      t: +f.toFixed(4),
      u: +u.toFixed(4),
      v: +v.toFixed(4),
      distM: Math.round(f * heM),
      elevM,
    });
  }

  const startElevM = points[0].elevM;
  const endElevM = points[points.length - 1].elevM;
  const viM = Math.round(Math.abs(endElevM - startElevM));
  const reliefM = Math.round(maxElevM - minElevM);
  const effectiveVi = viM >= 1 ? viM : reliefM;
  const gradientRatio = +(effectiveVi / heM).toFixed(4);
  const gradientN = effectiveVi >= 1 ? +(heM / effectiveVi).toFixed(1) : null;
  const gradientLabel = gradientN !== null ? `1 in ${gradientN}` : 'Level';
  const slopeDeg = +(Math.atan2(effectiveVi, heM) * (180 / Math.PI)).toFixed(1);

  return {
    landformId,
    pinA: { u: aU, v: aV, elevM: Math.round(startElevM) },
    pinB: { u: bU, v: bV, elevM: Math.round(endElevM) },
    points,
    peakPoint: points[peakIdx],
    startElevM: Math.round(startElevM),
    endElevM: Math.round(endElevM),
    minElevM: Math.round(minElevM),
    maxElevM: Math.round(maxElevM),
    viM,
    reliefM,
    heM,
    gradientRatio,
    gradientN,
    gradientLabel,
    slopeDeg,
  };
}

/**
 * Marching-squares contour ring extraction at fixed elevation level.
 * Returns stitched polylines of { u, v } points in [0, 1] x [0, 1].
 */
function extractContourPolylines(grid, nx, ny, level) {
  const segs = [];
  const interp = (va, vb) => {
    const dv = vb - va;
    if (Math.abs(dv) < 1e-6) return 0.5;
    return clamp((level - va) / dv, 0, 1);
  };

  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const v0 = grid[j * (nx + 1) + i];
      const v1 = grid[j * (nx + 1) + (i + 1)];
      const v2 = grid[(j + 1) * (nx + 1) + (i + 1)];
      const v3 = grid[(j + 1) * (nx + 1) + i];

      const mask =
        (v0 >= level ? 8 : 0) |
        (v1 >= level ? 4 : 0) |
        (v2 >= level ? 2 : 0) |
        (v3 >= level ? 1 : 0);
      if (mask === 0 || mask === 15) continue;

      const top = () => ({ u: (i + interp(v0, v1)) / nx, v: j / ny });
      const right = () => ({ u: (i + 1) / nx, v: (j + interp(v1, v2)) / ny });
      const bottom = () => ({ u: (i + interp(v3, v2)) / nx, v: (j + 1) / ny });
      const left = () => ({ u: i / nx, v: (j + interp(v0, v3)) / ny });

      switch (mask) {
        case 1: case 14: segs.push([left(), bottom()]); break;
        case 2: case 13: segs.push([bottom(), right()]); break;
        case 3: case 12: segs.push([left(), right()]); break;
        case 4: case 11: segs.push([top(), right()]); break;
        case 5: {
          const avg = (v0 + v1 + v2 + v3) * 0.25;
          if (avg >= level) { segs.push([left(), top()]); segs.push([bottom(), right()]); }
          else { segs.push([left(), bottom()]); segs.push([top(), right()]); }
          break;
        }
        case 6: case 9: segs.push([top(), bottom()]); break;
        case 7: case 8: segs.push([left(), top()]); break;
        case 10: {
          const avg = (v0 + v1 + v2 + v3) * 0.25;
          if (avg >= level) { segs.push([left(), bottom()]); segs.push([top(), right()]); }
          else { segs.push([left(), top()]); segs.push([bottom(), right()]); }
          break;
        }
        default: break;
      }
    }
  }

  const keyOf = (p) => `${Math.round(p.u * 1000)},${Math.round(p.v * 1000)}`;
  const adj = new Map();
  segs.forEach((s, idx) => {
    const k0 = keyOf(s[0]);
    const k1 = keyOf(s[1]);
    if (!adj.has(k0)) adj.set(k0, []);
    if (!adj.has(k1)) adj.set(k1, []);
    adj.get(k0).push({ idx, end: 0 });
    adj.get(k1).push({ idx, end: 1 });
  });

  const used = new Uint8Array(segs.length);
  const lines = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const pts = [segs[i][0], segs[i][1]];
    let growing = true;
    while (growing) {
      growing = false;
      const tailKey = keyOf(pts[pts.length - 1]);
      const list = adj.get(tailKey) || [];
      for (const e of list) {
        if (used[e.idx]) continue;
        used[e.idx] = 1;
        pts.push(e.end === 0 ? segs[e.idx][1] : segs[e.idx][0]);
        growing = true;
        break;
      }
    }
    growing = true;
    while (growing) {
      growing = false;
      const headKey = keyOf(pts[0]);
      const list = adj.get(headKey) || [];
      for (const e of list) {
        if (used[e.idx]) continue;
        used[e.idx] = 1;
        pts.unshift(e.end === 0 ? segs[e.idx][1] : segs[e.idx][0]);
        growing = true;
        break;
      }
    }
    if (pts.length >= 2) lines.push(pts);
  }
  return lines;
}

/** Build contour map + live A-B profile spec for Beat 0. */
export function contourMapSpec(params = {}) {
  const rawId = params.landformId ?? params.landform;
  const landformId = TOPO_LANDFORMS.some((l) => l.id === rawId)
    ? rawId
    : 'conical-hill';
  const landform = TOPO_LANDFORMS.find((l) => l.id === landformId);
  const contourIntervalM = clamp(Math.round(Number(params.contourIntervalM ?? 20)), 10, 50);
  const indexEvery = 5;
  const mapWidthM = clamp(Number(params.mapWidthM ?? 2000), 500, 10000);
  const aspect = clamp(Number(params.aspect ?? DEFAULT_ASPECT), 1.0, 4.0);

  const nx = 68;
  const ny = 34;
  const grid = new Float32Array((nx + 1) * (ny + 1));
  let minElevM = Infinity;
  let maxElevM = -Infinity;
  for (let j = 0; j <= ny; j++) {
    const v = j / ny;
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      const z = elevationAt(landformId, u, v, { ...params, aspect });
      grid[j * (nx + 1) + i] = z;
      if (z < minElevM) minElevM = z;
      if (z > maxElevM) maxElevM = z;
    }
  }

  const startLevel = Math.ceil(minElevM / contourIntervalM) * contourIntervalM;
  const endLevel = Math.floor(maxElevM / contourIntervalM) * contourIntervalM;
  const contours = [];
  for (let lvl = startLevel; lvl <= endLevel; lvl += contourIntervalM) {
    const isIndex = lvl % (contourIntervalM * indexEvery) === 0;
    const polylines = extractContourPolylines(grid, nx, ny, lvl);
    if (polylines.length) {
      contours.push({ levelM: lvl, isIndex, polylines });
    }
  }

  const spotHeights = landform.spotHeights.map((s) => ({
    ...s,
    elevM: Math.round(elevationAt(landformId, s.u, s.v, { ...params, aspect })),
  }));

  const pinA = params.pinA || (params.ax !== undefined ? { u: params.ax, v: params.ay ?? 0.5 } : landform.defaultA);
  const pinB = params.pinB || (params.bx !== undefined ? { u: params.bx, v: params.by ?? 0.5 } : landform.defaultB);
  const profile = sampleProfileAB(landformId, pinA, pinB, { mapWidthM, aspect, samples: 72 });

  return {
    kind: 'contour-map',
    landformId,
    landform,
    contourIntervalM,
    mapWidthM,
    aspect,
    gridNx: nx,
    gridNy: ny,
    grid,
    minElevM: Math.round(minElevM),
    maxElevM: Math.round(maxElevM),
    contours,
    spotHeights,
    pinA: profile.pinA,
    pinB: profile.pinB,
    profile,
  };
}

/**
 * Beat 1: Side-by-side Slope Gradient Lab (Steep Escarpment vs Gentle Dip Slope).
 * Builds a genuine 2D curved topographic ridge contour field whose central
 * transect (v = 0.5) intersects every elevation contour at the exact scarp &
 * dip horizontal equivalent distances.
 */
export function slopeGradientSpec(params = {}) {
  const viM = clamp(Math.round(Number(params.viM ?? 100)), 40, 200);
  const contourIntervalM = 20;
  const steps = Math.max(2, Math.round(viM / contourIntervalM));
  const steepness = clamp(Number(params.steepness ?? 0.55), 0.15, 1.0);

  const scarpHeM = Math.round(460 - steepness * 320);
  const dipHeM = Math.round(680 + steepness * 480);

  const scarpGradientN = +(scarpHeM / viM).toFixed(1);
  const dipGradientN = +(dipHeM / viM).toFixed(1);
  const scarpAngleDeg = +(Math.atan2(viM, scarpHeM) * (180 / Math.PI)).toFixed(1);
  const dipAngleDeg = +(Math.atan2(viM, dipHeM) * (180 / Math.PI)).toFixed(1);

  const levels = [];
  for (let i = 0; i <= steps; i++) {
    levels.push(100 + i * contourIntervalM);
  }

  // Curved asymmetric topographic ridge field for Plan View (exact along v = 0.5)
  const uCrest = scarpHeM / (scarpHeM + dipHeM);
  const nx = 64;
  const ny = 24;
  const ridgeGrid = new Float32Array((nx + 1) * (ny + 1));

  for (let j = 0; j <= ny; j++) {
    const v = j / ny;
    const vRel = (v - 0.5) * 2; // -1..+1, zero at central transect v = 0.5
    const uSpine = clamp(
      uCrest + 0.036 * Math.sin(vRel * Math.PI * 0.65) + 0.028 * vRel * vRel,
      0.08,
      0.86,
    );
    const plunge = 0.24 * vRel * vRel;
    for (let i = 0; i <= nx; i++) {
      const u = i / nx;
      let frac;
      if (u <= uSpine) {
        frac = 1 - (uSpine - u) / Math.max(0.04, uSpine);
      } else {
        frac = 1 - (u - uSpine) / Math.max(0.04, 1 - uSpine);
      }
      // Subtle crest cap right at the peak so the summit contour closes gracefully
      const z = 100 + (frac - plunge) * viM;
      ridgeGrid[j * (nx + 1) + i] = z;
    }
  }

  const ridgeContours = [];
  for (let i = 0; i <= steps; i++) {
    const lvl = levels[i];
    const queryLvl = i === steps ? lvl - 2.5 : lvl;
    const polylines = extractContourPolylines(ridgeGrid, nx, ny, queryLvl);
    if (polylines.length) {
      ridgeContours.push({
        levelM: lvl,
        isIndex: i === 0 || i === steps || lvl % 40 === 0,
        isCrest: i === steps,
        polylines,
      });
    }
  }

  return {
    kind: 'slope-gradient',
    viM,
    contourIntervalM,
    steps,
    steepness,
    levels,
    uCrest,
    scarpHeM,
    dipHeM,
    scarpGradientN,
    dipGradientN,
    scarpGradientLabel: `1 in ${scarpGradientN}`,
    dipGradientLabel: `1 in ${dipGradientN}`,
    scarpAngleDeg,
    dipAngleDeg,
    isExtremeContrast: scarpGradientN <= 2.4 && dipGradientN >= 9.0,
    ridgeNx: nx,
    ridgeNy: ny,
    ridgeGrid,
    ridgeContours,
  };
}

/** Unified dispatcher. */
export function topoSpec(kind, params = {}) {
  if (kind === 'slope-gradient') return slopeGradientSpec(params);
  if (TOPO_LANDFORMS.some((l) => l.id === kind)) {
    return contourMapSpec({ ...params, landformId: kind });
  }
  return contourMapSpec(params);
}
