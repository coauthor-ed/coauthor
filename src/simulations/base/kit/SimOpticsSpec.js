/**
 * SimOpticsSpec - Pure paraxial & Snell ray-tracing engine adhering strictly
 * to the New Cartesian Sign Convention (light travels left -> right; pole P /
 * optical centre O is at x = elem.x; distances right = +, left = -; heights
 * above principal axis = +, below = -).
 *
 * Covers spherical concave/convex mirrors, convex/concave thin lenses, 2-lens
 * optical instruments (microscope/telescope), glass slab lateral shift,
 * prism Snell deviation & VIBGYOR dispersion, optical fibre TIR, and Human Eye
 * defects (myopia, hypermetropia, presbyopia) + corrective lenses.
 *
 * Zero DOM/Canvas; Node-testable. ASCII only.
 */

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const r3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;

export const DISPERSION_BANDS = Object.freeze([
  { id: 'red', label: 'Red', nm: 656, dn: -0.014 },
  { id: 'orange', label: 'Orange', nm: 610, dn: -0.008 },
  { id: 'yellow', label: 'Yellow', nm: 589, dn: 0.0 },
  { id: 'green', label: 'Green', nm: 532, dn: 0.009 },
  { id: 'blue', label: 'Blue', nm: 470, dn: 0.019 },
  { id: 'indigo', label: 'Indigo', nm: 435, dn: 0.026 },
  { id: 'violet', label: 'Violet', nm: 405, dn: 0.034 },
]);

/**
 * Exact New Cartesian single-element solver (mirrors & thin lenses).
 * Mirror: 1/v + 1/u = 1/f, m = -v/u   (concave f < 0, convex f > 0)
 * Lens:   1/v - 1/u = 1/f, m = +v/u   (convex f > 0, concave f < 0)
 */
export function solveParaxialElement(kind, u, fRaw, hObj = 40) {
  const isMirror = kind === 'concave-mirror' || kind === 'convex-mirror';
  const fMag = Math.max(5, Math.abs(Number(fRaw ?? 90)));
  const f = (kind === 'concave-mirror' || kind === 'concave-lens') ? -fMag : fMag;
  const uVal = Number(u); // negative when object is left of pole/O

  let invV;
  if (isMirror) {
    // 1/v = 1/f - 1/u
    invV = (1 / f) - (1 / uVal);
  } else {
    // 1/v = 1/f + 1/u
    invV = (1 / f) + (1 / uVal);
  }

  if (Math.abs(invV) < 1e-5) {
    return {
      kind,
      isMirror,
      u: r2(uVal),
      v: Infinity,
      f: r2(f),
      R: r2(2 * f),
      m: Infinity,
      hImg: Infinity,
      atInfinity: true,
      isReal: true,
      nature: 'at-infinity',
      size: 'highly-magnified',
    };
  }

  const v = 1 / invV;
  const m = isMirror ? -v / uVal : v / uVal;
  const hImg = m * hObj;
  // Real image: mirror -> v < 0 (same side as object, in front of mirror); lens -> v > 0 (right side)
  const isReal = isMirror ? v < 0 : v > 0;
  const nature = isReal
    ? (m < 0 ? 'real-inverted' : 'real-erect')
    : (m >= 0 ? 'virtual-erect' : 'virtual-inverted');
  const absM = Math.abs(m);
  const size = Math.abs(absM - 1) < 0.05 ? 'same-size' : (absM > 1 ? 'magnified' : 'diminished');

  return {
    kind,
    isMirror,
    u: r2(uVal),
    v: r2(v),
    f: r2(f),
    R: r2(2 * f),
    m: r3(m),
    hImg: r2(hImg),
    atInfinity: false,
    isReal,
    nature,
    size,
  };
}

/** Build principal ray polylines (solid real + dashed virtual back-extensions) for a mirror or thin lens. */
function buildPrincipalRays(elemX, axisY, objX, objH, sol, bounds) {
  const xMin = bounds.xMin;
  const xMax = bounds.xMax;
  const topY = axisY - objH;
  const imgX = sol.atInfinity ? null : elemX + sol.v;
  const imgY = sol.atInfinity ? null : axisY - sol.hImg;
  const rays = [];

  if (sol.isMirror) {
    const fX = elemX + sol.f; // concave: left of mirror; convex: right (behind mirror)
    const cX = elemX + 2 * sol.f;

    // Ray 1: Parallel to principal axis -> hits mirror at (elemX, topY) -> reflects through/from F
    const dx1 = fX - elemX;
    const dy1 = axisY - topY;
    // Outgoing reflected ray always travels LEFT (into real space x < elemX)
    const dir1 = dx1 < 0 ? 1 : -1;
    const rdx1 = dx1 * dir1;
    const rdy1 = dy1 * dir1;
    const tEnd1 = rdx1 !== 0 ? (xMin - elemX) / rdx1 : 1;
    const realEnd1 = [elemX + rdx1 * tEnd1, topY + rdy1 * tEnd1];
    rays.push({ pts: [[objX, topY], [elemX, topY], realEnd1], kind: 'real', tone: 1 });
    if (!sol.isReal && imgX != null) {
      rays.push({ pts: [[elemX, topY], [imgX, imgY]], kind: 'virtual', tone: 1 });
    }

    // Ray 2: Aimed at pole P(elemX, axisY) -> reflects symmetrically across principal axis (angle i = r)
    const pSlope = (axisY - topY) / (elemX - objX); // > 0 going down-right
    const refEndX = xMin;
    const refEndY = axisY + pSlope * (elemX - refEndX); // symmetric downward-left
    rays.push({ pts: [[objX, topY], [elemX, axisY], [refEndX, refEndY]], kind: 'real', tone: 2 });
    if (!sol.isReal && imgX != null) {
      rays.push({ pts: [[elemX, axisY], [imgX, imgY]], kind: 'virtual', tone: 2 });
    }

    // Ray 3: Along line joining tip and C -> hits mirror normally and retraces path
    if (Math.abs(cX - objX) > 6) {
      const mC = (axisY - topY) / (cX - objX);
      const yHit = topY + mC * (elemX - objX);
      if (Math.abs(yHit - axisY) < 95) {
        rays.push({ pts: [[objX, topY], [elemX, yHit]], kind: 'real', tone: 3 });
        if (!sol.isReal && imgX != null) {
          rays.push({ pts: [[elemX, yHit], [imgX, imgY]], kind: 'virtual', tone: 3 });
        }
      }
    }
  } else {
    // Thin Lens: light passes from left -> right
    const fRightX = elemX + sol.f; // convex: right of O; concave: left of O
    // Ray 1: Parallel to principal axis -> refracts through/away from F
    const dx1 = fRightX - elemX;
    const dy1 = axisY - topY;
    const dir1 = dx1 > 0 ? 1 : -1; // transmitted ray always travels RIGHT (x > elemX)
    const rdx1 = dx1 * dir1;
    const rdy1 = dy1 * dir1;
    const tEnd1 = rdx1 !== 0 ? (xMax - elemX) / rdx1 : 1;
    const realEnd1 = [elemX + rdx1 * tEnd1, topY + rdy1 * tEnd1];
    rays.push({ pts: [[objX, topY], [elemX, topY], realEnd1], kind: 'real', tone: 1 });
    if (!sol.isReal && imgX != null) {
      rays.push({ pts: [[elemX, topY], [imgX, imgY]], kind: 'virtual', tone: 1 });
    }

    // Ray 2: Through optical centre O (undeviated straight line)
    const slopeO = (axisY - topY) / (elemX - objX);
    const endY2 = topY + slopeO * (xMax - objX);
    rays.push({ pts: [[objX, topY], [elemX, axisY], [xMax, endY2]], kind: 'real', tone: 2 });
    if (!sol.isReal && imgX != null) {
      rays.push({ pts: [[elemX, axisY], [imgX, imgY]], kind: 'virtual', tone: 2 });
    }
  }

  return rays;
}

/** Exact Snell prism refraction + deviation + minimum deviation + VIBGYOR dispersion. */
export function solvePrism({ apexDeg = 60, n = 1.5, incidentDeg = 48 } = {}) {
  const A = Math.max(20, Math.min(80, Number(apexDeg)));
  const nVal = Math.max(1.1, Math.min(2.2, Number(n)));
  const iDeg = Math.max(5, Math.min(85, Number(incidentDeg)));

  const traceForN = (nCur) => {
    const sinR1 = Math.sin(iDeg * RAD) / nCur;
    const r1Deg = Math.asin(Math.max(-1, Math.min(1, sinR1))) * DEG;
    const r2Deg = A - r1Deg;
    const sinE = nCur * Math.sin(r2Deg * RAD);
    const isTIR = Math.abs(sinE) > 1;
    const e = isTIR ? null : Math.asin(sinE) * DEG;
    const delta = isTIR ? null : iDeg + e - A;
    return { n: r3(nCur), r1: r2(r1Deg), r2: r2(r2Deg), e: e == null ? null : r2(e), delta: delta == null ? null : r2(delta), isTIR };
  };

  const main = traceForN(nVal);
  const sinMin = nVal * Math.sin((A / 2) * RAD);
  const iMin = sinMin <= 1 ? Math.asin(sinMin) * DEG : null;
  const deltaMin = iMin != null ? 2 * iMin - A : null;
  const isMinDeviation = iMin != null && Math.abs(iDeg - iMin) < 2.2;

  const dispersionSpectrum = DISPERSION_BANDS.map((band) => ({
    ...band,
    ...traceForN(nVal + band.dn),
  }));

  return {
    apexDeg: r2(A),
    n: r3(nVal),
    i: r2(iDeg),
    r1: main.r1,
    r2: main.r2,
    e: main.e,
    delta: main.delta,
    isTIR: main.isTIR,
    iMin: iMin == null ? null : r2(iMin),
    deltaMin: deltaMin == null ? null : r2(deltaMin),
    isMinDeviation,
    dispersionSpectrum,
  };
}

/** Exact rectangular glass slab Snell refraction & lateral shift. */
export function solveSlab({ thickness = 60, n = 1.5, incidentDeg = 45 } = {}) {
  const t = Math.max(10, Number(thickness));
  const nVal = Math.max(1.1, Number(n));
  const iDeg = Math.max(0, Math.min(85, Number(incidentDeg)));
  const iRad = iDeg * RAD;
  const rRad = Math.asin(Math.min(1, Math.sin(iRad) / nVal));
  const rDeg = rRad * DEG;
  const lateralShift = t * Math.sin(iRad - rRad) / Math.cos(rRad);
  return {
    thickness: r2(t),
    n: r3(nVal),
    i: r2(iDeg),
    r: r2(rDeg),
    lateralShift: r2(lateralShift),
  };
}

/** Exact optical fibre critical angle & Total Internal Reflection (TIR) bounce solver. */
export function solveOpticalFibre({ nCore = 1.52, nClad = 1.4, launchDeg = 22 } = {}) {
  const nc = Math.max(1.1, Number(nCore));
  const ncl = Math.max(1.0, Math.min(nc - 0.02, Number(nClad)));
  const criticalAngleDeg = Math.asin(ncl / nc) * DEG;
  // Launch angle relative to fibre axis -> wall incidence angle = 90 - refracted internal angle
  const thetaInRad = Math.asin(Math.min(1, Math.sin(launchDeg * RAD) / nc));
  const wallIncidenceDeg = 90 - thetaInRad * DEG;
  const isTIR = wallIncidenceDeg >= criticalAngleDeg;
  const maxAcceptDeg = Math.asin(Math.min(1, Math.sqrt(nc * nc - ncl * ncl))) * DEG;

  return {
    nCore: r3(nc),
    nClad: r3(ncl),
    launchDeg: r2(launchDeg),
    wallIncidenceDeg: r2(wallIncidenceDeg),
    criticalAngleDeg: r2(criticalAngleDeg),
    maxAcceptanceDeg: r2(maxAcceptDeg),
    isTIR,
  };
}

/** Human Eye accommodation & refractive defect solver (normal, myopia, hypermetropia, presbyopia). */
export function solveHumanEye({ defect = 'normal', corrected = false } = {}) {
  const d = ['normal', 'myopia', 'hypermetropia', 'presbyopia'].includes(defect) ? defect : 'normal';
  const map = {
    normal: { focusOffset: 0, lensNeeded: 'none', powerD: 0, note: 'Parallel rays focus sharply on the retina.' },
    myopia: { focusOffset: -24, lensNeeded: 'concave-lens', powerD: -2.0, note: 'Myopia: image forms in front of retina; concave lens diverges rays onto retina.' },
    hypermetropia: { focusOffset: 24, lensNeeded: 'convex-lens', powerD: +2.0, note: 'Hypermetropia: image forms behind retina; convex lens converges rays onto retina.' },
    presbyopia: { focusOffset: 18, lensNeeded: 'convex-lens', powerD: +1.5, note: 'Presbyopia: weakened ciliary accommodation; convex/bifocal lens restores near focus.' },
  };
  const base = map[d];
  const effectiveOffset = corrected ? 0 : base.focusOffset;
  return {
    defect: d,
    corrected: Boolean(corrected),
    lensNeeded: base.lensNeeded,
    powerD: base.powerD,
    focusOffset: effectiveOffset,
    focusedOnRetina: Math.abs(effectiveOffset) < 1,
    note: base.note,
  };
}

/**
 * Unified parametric optical bench specification factory.
 */
export function opticsBenchSpec(cfg = {}) {
  const elements = Array.isArray(cfg.elements) && cfg.elements.length
    ? cfg.elements
    : [{ id: 'L1', kind: 'convex-lens', x: 340, f: 90 }];
  const axisY = cfg.axisY ?? 205;
  const bounds = cfg.bounds || { xMin: 36, xMax: 644 };
  const first = elements[0];

  if (first.kind === 'prism') {
    return {
      mode: 'prism',
      elements,
      axisY,
      bounds,
      prism: solvePrism({ apexDeg: first.apexDeg ?? 60, n: first.n ?? 1.5, incidentDeg: cfg.incidentDeg ?? 48 }),
    };
  }
  if (first.kind === 'slab') {
    return {
      mode: 'slab',
      elements,
      axisY,
      bounds,
      slab: solveSlab({ thickness: first.thickness ?? 60, n: first.n ?? 1.5, incidentDeg: cfg.incidentDeg ?? 45 }),
    };
  }
  if (first.kind === 'fibre') {
    return {
      mode: 'fibre',
      elements,
      axisY,
      bounds,
      fibre: solveOpticalFibre({ nCore: first.n ?? 1.52, nClad: first.nClad ?? 1.4, launchDeg: cfg.launchDeg ?? 22 }),
    };
  }
  if (first.kind === 'eye' || cfg.eyeDefect) {
    return {
      mode: 'eye',
      elements,
      axisY,
      bounds,
      eye: solveHumanEye({ defect: cfg.eyeDefect || 'normal', corrected: Boolean(cfg.corrected) }),
    };
  }

  // Paraxial mirror / thin lens (single or 2-lens compound instrument)
  const obj = cfg.object || { x: first.x - 160, h: 48 };
  const u1 = obj.x - first.x;
  const sol1 = solveParaxialElement(first.kind, u1, first.f ?? 90, obj.h);
  const rays = buildPrincipalRays(first.x, axisY, obj.x, obj.h, sol1, bounds);

  let compound = null;
  if (elements.length >= 2 && !sol1.atInfinity) {
    const second = elements[1];
    const img1X = first.x + sol1.v;
    const u2 = img1X - second.x;
    const sol2 = solveParaxialElement(second.kind, u2, second.f ?? 70, sol1.hImg);
    const totalM = sol2.atInfinity ? Infinity : r3(sol1.m * sol2.m);
    compound = {
      intermediate: { x: r2(img1X), h: sol1.hImg },
      eyepiece: sol2,
      totalMagnification: totalM,
    };
  }

  return {
    mode: 'bench',
    elements,
    axisY,
    bounds,
    object: { x: r2(obj.x), h: r2(obj.h) },
    solution: sol1,
    image: sol1.atInfinity ? null : { x: r2(first.x + sol1.v), h: sol1.hImg, nature: sol1.nature },
    rays,
    compound,
  };
}
