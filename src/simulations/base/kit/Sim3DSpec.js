/**
 * Sim3DSpec.js - pure mathematical and chemistry specifications for 3D STEM scenes.
 * Zero DOM / WebGL imports so every formula can be unit-tested directly in Node.
 *
 * Coordinate convention:
 *   Textbook 3D (textbookAxes: true): +X forward-down-left, +Y right, +Z up.
 *   Maps to Three.js right-handed world space via proper rotation (det = +1):
 *     worldX = y, worldY = z, worldZ = x.
 *
 * ASCII-only JS; zero hardcoded colors.
 */

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const r3 = (v) => Math.round(v * 1000) / 1000;

export function toDisplayXYZ(pt, o = {}) {
  const [x, y, z] = pt;
  return o.textbookAxes === false ? [x, y, z] : [y, z, x];
}

export function vecAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
export function vecSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
export function vecScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s]; }
export function vecDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
export function vecCross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
export function vecLen(a) { return Math.hypot(a[0], a[1], a[2]); }
export function vecNorm(a) {
  const l = vecLen(a);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
}

// -- 1. VSEPR Molecular Geometry Spec ----------------------------------------

const VSEPR_TABLE = {
  '2:0': { eGeom: 'Linear', shape: 'Linear', hyb: 'sp', angleDeg: 180, ex: 'BeCl2 / CO2' },
  '3:0': { eGeom: 'Trigonal planar', shape: 'Trigonal planar', hyb: 'sp2', angleDeg: 120, ex: 'BF3' },
  '3:1': { eGeom: 'Trigonal planar', shape: 'Bent (V-shaped)', hyb: 'sp2', angleDeg: 117, ex: 'SO2' },
  '4:0': { eGeom: 'Tetrahedral', shape: 'Tetrahedral', hyb: 'sp3', angleDeg: 109.5, ex: 'CH4' },
  '4:1': { eGeom: 'Tetrahedral', shape: 'Trigonal pyramidal', hyb: 'sp3', angleDeg: 107.0, ex: 'NH3' },
  '4:2': { eGeom: 'Tetrahedral', shape: 'Bent (V-shaped)', hyb: 'sp3', angleDeg: 104.5, ex: 'H2O' },
  '5:0': { eGeom: 'Trigonal bipyramidal', shape: 'Trigonal bipyramidal', hyb: 'sp3d', angleDeg: 90, eqAngleDeg: 120, ex: 'PCl5' },
  '5:1': { eGeom: 'Trigonal bipyramidal', shape: 'See-saw', hyb: 'sp3d', angleDeg: 86.5, eqAngleDeg: 101.6, ex: 'SF4' },
  '5:2': { eGeom: 'Trigonal bipyramidal', shape: 'T-shaped', hyb: 'sp3d', angleDeg: 87.5, ex: 'ClF3' },
  '5:3': { eGeom: 'Trigonal bipyramidal', shape: 'Linear', hyb: 'sp3d', angleDeg: 180, ex: 'XeF2' },
  '6:0': { eGeom: 'Octahedral', shape: 'Octahedral', hyb: 'sp3d2', angleDeg: 90, ex: 'SF6' },
  '6:1': { eGeom: 'Octahedral', shape: 'Square pyramidal', hyb: 'sp3d2', angleDeg: 84.8, ex: 'BrF5' },
  '6:2': { eGeom: 'Octahedral', shape: 'Square planar', hyb: 'sp3d2', angleDeg: 90, ex: 'XeF4' },
};

function vseprDirs(steric, lp) {
  const s = Math.max(2, Math.min(6, Math.round(steric)));
  const maxLp = s <= 2 ? 0 : s === 3 ? 1 : s === 4 ? 2 : s === 5 ? 3 : 2;
  const k = Math.max(0, Math.min(maxLp, Math.round(lp)));

  if (s === 2) {
    return { bonds: [[-1, 0, 0], [1, 0, 0]], lones: [] };
  }
  if (s === 3) {
    if (k === 0) {
      return {
        bonds: [[0, 1, 0], [Math.sin(120 * DEG), Math.cos(120 * DEG), 0], [-Math.sin(120 * DEG), Math.cos(120 * DEG), 0]],
        lones: [],
      };
    }
    const half = (117 / 2) * DEG;
    return {
      bonds: [[-Math.sin(half), -Math.cos(half), 0], [Math.sin(half), -Math.cos(half), 0]],
      lones: [[0, 1, 0]],
    };
  }
  if (s === 4) {
    if (k === 0) {
      const t = 1 / Math.sqrt(3);
      return {
        bonds: [[t, t, t], [-t, -t, t], [-t, t, -t], [t, -t, -t]],
        lones: [],
      };
    }
    if (k === 1) {
      // NH3: lone pair on +Y, 3 bonds compressed to 107 deg pairwise
      // cos(theta) = cos(alpha)^2 + sin(alpha)^2 * cos(120) => sin(alpha) = sqrt((1-cos107)/1.5)
      const sinA = Math.sqrt((1 - Math.cos(107 * DEG)) / 1.5);
      const cosA = Math.sqrt(Math.max(0, 1 - sinA * sinA));
      const bonds = [0, 120, 240].map((d) => [sinA * Math.cos(d * DEG), -cosA, sinA * Math.sin(d * DEG)]);
      return { bonds, lones: [[0, 1, 0]] };
    }
    // H2O: 2 lone pairs on upper Y-Z plane, 2 bonds on lower X-Y plane at 104.5 deg
    const halfB = (104.5 / 2) * DEG;
    const halfL = (114 / 2) * DEG;
    return {
      bonds: [[-Math.sin(halfB), -Math.cos(halfB), 0], [Math.sin(halfB), -Math.cos(halfB), 0]],
      lones: [[0, Math.cos(halfL), Math.sin(halfL)], [0, Math.cos(halfL), -Math.sin(halfL)]],
    };
  }
  if (s === 5) {
    // Equatorial sites first receive lone pairs (less 90-deg repulsion)
    const eq = [0, 120, 240].map((d) => [Math.cos(d * DEG), 0, Math.sin(d * DEG)]);
    const axTilt = k === 0 ? 0 : k === 1 ? 3.5 * DEG : k === 2 ? 2.5 * DEG : 0;
    const ax = [
      [-Math.sin(axTilt), Math.cos(axTilt), 0],
      [-Math.sin(axTilt), -Math.cos(axTilt), 0],
    ];
    const lones = eq.slice(0, k);
    const bonds = [...ax, ...eq.slice(k)];
    return { bonds, lones };
  }
  // s === 6: axial sites receive lone pairs opposite each other (180 deg)
  const eqTilt = k === 1 ? -5.2 * DEG : 0;
  const eq = [0, 90, 180, 270].map((d) => [Math.cos(d * DEG) * Math.cos(eqTilt), Math.sin(eqTilt), Math.sin(d * DEG) * Math.cos(eqTilt)]);
  if (k === 0) return { bonds: [[0, 1, 0], [0, -1, 0], ...eq], lones: [] };
  if (k === 1) return { bonds: [[0, -1, 0], ...eq], lones: [[0, 1, 0]] };
  return { bonds: eq, lones: [[0, 1, 0], [0, -1, 0]] };
}

export function vseprSpec(cfg = {}) {
  const steric = Math.max(2, Math.min(6, Math.round(cfg.steric ?? 4)));
  const maxLp = steric <= 2 ? 0 : steric === 3 ? 1 : steric === 4 ? 2 : steric === 5 ? 3 : 2;
  const lonePairs = Math.max(0, Math.min(maxLp, Math.round(cfg.lonePairs ?? 0)));
  const bondPairs = steric - lonePairs;
  const meta = VSEPR_TABLE[`${steric}:${lonePairs}`];
  const { bonds, lones } = vseprDirs(steric, lonePairs);
  const bondLen = cfg.bondLen ?? 1.55;
  const loneLen = cfg.loneLen ?? 1.25;
  return {
    steric,
    bondPairs,
    lonePairs,
    maxLp,
    electronGeometry: meta.eGeom,
    molecularShape: meta.shape,
    hybridization: meta.hyb,
    angleDeg: meta.angleDeg,
    eqAngleDeg: meta.eqAngleDeg ?? null,
    example: meta.ex,
    bondLen,
    loneLen,
    bondDirs: bonds.map((v) => vecNorm(v).map(r3)),
    loneDirs: lones.map((v) => vecNorm(v).map(r3)),
    repulsionOrder: 'lp-lp > lp-bp > bp-bp',
  };
}

// -- 2. 3D Skew Lines & Shortest Distance Spec -------------------------------

export function skewLinesSpec(cfg = {}) {
  const a1 = cfg.a1 ?? [-1.4, -0.8, 0.9];
  const b1 = cfg.b1 ?? [1, 0.5, -0.35];
  const a2 = cfg.a2 ?? [-0.6, 1.1, -0.9];
  const b2 = cfg.b2 ?? [0.4, -0.9, 0.85];

  const cross = vecCross(b1, b2);
  const crossLen = vecLen(cross);
  const diff = vecSub(a2, a1);

  if (crossLen < 1e-7) {
    // Parallel lines
    const b1Len = Math.max(1e-9, vecLen(b1));
    const num = vecLen(vecCross(diff, b1));
    const distance = num / b1Len;
    const tProj = vecDot(diff, b1) / (b1Len * b1Len);
    const foot1 = vecAdd(a1, vecScale(b1, tProj));
    return {
      a1, b1, a2, b2,
      kind: distance < 1e-4 ? 'coincident' : 'parallel',
      distance: r3(distance),
      foot1: foot1.map(r3),
      foot2: a2.map(r3),
      normal: vecNorm(vecSub(a2, foot1)).map(r3),
      s1: r3(tProj),
      s2: 0,
    };
  }

  const distance = Math.abs(vecDot(diff, cross)) / crossLen;
  // Solve closest points: P1 = a1 + s*b1, P2 = a2 + t*b2
  // (P1 - P2).b1 = 0, (P1 - P2).b2 = 0
  const d11 = vecDot(b1, b1);
  const d22 = vecDot(b2, b2);
  const d12 = vecDot(b1, b2);
  const r1 = vecDot(diff, b1);
  const r2 = vecDot(diff, b2);
  const denom = d11 * d22 - d12 * d12;
  const s1 = (r1 * d22 - r2 * d12) / denom;
  const s2 = (r1 * d12 - r2 * d11) / denom;
  const foot1 = vecAdd(a1, vecScale(b1, s1));
  const foot2 = vecAdd(a2, vecScale(b2, s2));

  return {
    a1, b1, a2, b2,
    kind: distance < 0.04 ? 'intersecting' : 'skew',
    distance: r3(distance),
    foot1: foot1.map(r3),
    foot2: foot2.map(r3),
    normal: vecNorm(cross).map(r3),
    s1: r3(s1),
    s2: r3(s2),
  };
}

// -- 3. Double-Cone Conic Section Slicer Spec --------------------------------

export function conicSectionSpec(cfg = {}) {
  const halfApexDeg = Math.max(18, Math.min(55, Number(cfg.halfApexDeg ?? 35)));
  const planeDeg = Math.max(4, Math.min(90, Number(cfg.planeDeg ?? 54)));
  const coneHeight = Number(cfg.coneHeight ?? 2.2);
  const offsetY = Number(cfg.offsetY ?? 0.92);
  const samples = cfg.samples ?? 96;

  const alpha = halfApexDeg * DEG;
  const beta = planeDeg * DEG;
  const tanA = Math.tan(alpha);
  const cosA = Math.cos(alpha);
  const cosB = Math.cos(beta);
  const eccentricity = cosB / cosA;

  let kind = 'ellipse';
  if (Math.abs(planeDeg - 90) <= 1.2) kind = 'circle';
  else if (Math.abs(planeDeg - halfApexDeg) <= 1.6) kind = 'parabola';
  else if (planeDeg < halfApexDeg) kind = 'hyperbola';

  // Plane passes through (0, offsetY, 0) with normal n = (cos(beta), sin(beta), 0)
  // Equation: x * cos(beta) + (y - offsetY) * sin(beta) = 0
  // Cone: x = r*cos(t), z = r*sin(t), y = +/- r / tan(alpha)
  // For upper nappe (y = +s, r = s*tanA):
  //   s * tanA * cos(t) * cosB + (s - offsetY) * sinB = 0
  //   s = offsetY * sinB / (sinB + tanA * cosB * cos(t))
  const sinB = Math.sin(beta);
  const upperPts = [];
  const lowerPts = [];

  for (let i = 0; i <= samples; i++) {
    const t = (i / samples) * TAU;
    const ct = Math.cos(t);
    const st = Math.sin(t);

    const denomU = sinB + tanA * cosB * ct;
    if (Math.abs(denomU) > 1e-4) {
      const yU = (offsetY * sinB) / denomU;
      if (yU > 0.03 && yU <= coneHeight) {
        const r = yU * tanA;
        upperPts.push([r3(r * ct), r3(yU), r3(r * st)]);
      } else {
        upperPts.push(null);
      }
    } else {
      upperPts.push(null);
    }

    const denomL = -sinB + tanA * cosB * ct;
    if (Math.abs(denomL) > 1e-4) {
      const yL = -(offsetY * sinB) / denomL; // yL < 0 on lower nappe => s = -yL > 0
      const s = -yL;
      if (s > 0.03 && s <= coneHeight) {
        const r = s * tanA;
        lowerPts.push([r3(r * ct), r3(-s), r3(r * st)]);
      } else {
        lowerPts.push(null);
      }
    } else {
      lowerPts.push(null);
    }
  }

  return {
    halfApexDeg,
    planeDeg,
    coneHeight,
    coneRadius: r3(coneHeight * tanA),
    offsetY,
    kind,
    eccentricity: r3(eccentricity),
    planeNormal: [r3(cosB), r3(sinB), 0],
    upperRuns: splitRuns(upperPts),
    lowerRuns: splitRuns(lowerPts),
  };
}

function splitRuns(pts) {
  const runs = [];
  let cur = [];
  for (const p of pts) {
    if (p) cur.push(p);
    else if (cur.length >= 2) { runs.push(cur); cur = []; }
    else cur = [];
  }
  if (cur.length >= 2) runs.push(cur);
  return runs;
}

// -- 4. Frustum & Solid-of-Revolution Spec -----------------------------------

export function frustumSpec(cfg = {}) {
  const r1 = Math.max(0.2, Number(cfg.r1 ?? 1.4));
  const r2 = Math.max(0.1, Number(cfg.r2 ?? 0.75));
  const h = Math.max(0.3, Number(cfg.h ?? 1.8));
  const l = Math.hypot(h, r1 - r2);
  const csa = Math.PI * (r1 + r2) * l;
  const tsa = csa + Math.PI * (r1 * r1 + r2 * r2);
  const vol = (Math.PI * h / 3) * (r1 * r1 + r1 * r2 + r2 * r2);
  return {
    r1: r3(r1), r2: r3(r2), h: r3(h),
    slantHeight: r3(l),
    csa: r3(csa),
    tsa: r3(tsa),
    volume: r3(vol),
  };
}

// -- 5. Coordination Complex & EM Wave Specs ---------------------------------

export function coordinationSpec(cfg = {}) {
  const shape = cfg.shape ?? 'octahedral';
  const isomer = cfg.isomer ?? 'cis';
  const r = cfg.bondLen ?? 1.5;

  if (shape === 'tetrahedral') {
    const t = r / Math.sqrt(3);
    const coords = [[t, t, t], [-t, -t, t], [-t, t, -t], [t, -t, -t]];
    const labels = cfg.ligands ?? ['A', 'B', 'C', 'D'];
    return {
      shape, isomer,
      ligands: coords.map((pos, i) => ({
        pos: pos.map(r3),
        label: labels[i] ?? `L${i + 1}`,
        tone: `s${(i % 6) + 1}`,
      })),
    };
  }

  // Octahedral sites: 0:+Y, 1:-Y, 2:+X, 3:+Z, 4:-X, 5:-Z
  const pts = [[0, r, 0], [0, -r, 0], [r, 0, 0], [0, 0, r], [-r, 0, 0], [0, 0, -r]];
  const isSpecial = (i) => {
    if (isomer === 'cis') return i === 0 || i === 2;
    if (isomer === 'trans') return i === 0 || i === 1;
    if (isomer === 'fac') return i === 0 || i === 2 || i === 3;
    if (isomer === 'mer') return i === 0 || i === 1 || i === 2;
    return false;
  };
  return {
    shape: 'octahedral',
    isomer,
    ligands: pts.map((pos, i) => ({
      pos: pos.map(r3),
      label: isSpecial(i) ? (cfg.labelA ?? 'Cl') : (cfg.labelB ?? 'NH3'),
      tone: isSpecial(i) ? 's3' : 's1',
    })),
  };
}

export function emWaveSpec(cfg = {}) {
  const amp = Number(cfg.amp ?? 0.9);
  const lambda = Number(cfg.lambda ?? 2.2);
  const len = Number(cfg.len ?? 4.8);
  const phase = Number(cfg.phase ?? 0);
  const samples = cfg.samples ?? 48;
  const ePts = [];
  const bPts = [];
  for (let i = 0; i <= samples; i++) {
    const x = -len / 2 + (i / samples) * len;
    const s = Math.sin((TAU * x) / lambda - phase);
    ePts.push([r3(x), r3(amp * s), 0]);
    bPts.push([r3(x), 0, r3(amp * s)]);
  }
  return { amp, lambda, len, phase, ePts, bPts };
}
