/**
 * SimVectorSpec - Pure 2D/3D vector algebra solver for parallelogram/triangle
 * addition, scalar projection & dot product, and 3D right-hand-rule cross
 * product (torque tau = r x F).
 *
 * Math coordinate convention: +x right, +y up, +z out of page toward viewer.
 * Zero DOM/Canvas dependencies, deterministic, ASCII-only.
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const RAD_TO_DEG = 180 / Math.PI;
const EPS = 1e-6;

function round2(v) {
  return Math.round(v * 100) / 100;
}

function normAngleDeg(rad) {
  let d = rad * RAD_TO_DEG;
  if (d <= -180) d += 360;
  if (d > 180) d -= 360;
  return d;
}

/**
 * Exact 2D vector addition (parallelogram & tip-to-tail triangle law).
 * a, b: { x, y } in math coordinates (+x right, +y up).
 */
export function vectorSum2D(a = { x: 3, y: 1 }, b = { x: 1, y: 3 }) {
  const ax = Number(a.x ?? 0);
  const ay = Number(a.y ?? 0);
  const bx = Number(b.x ?? 0);
  const by = Number(b.y ?? 0);

  const rx = ax + bx;
  const ry = ay + by;
  const magA = Math.hypot(ax, ay);
  const magB = Math.hypot(bx, by);
  const magR = Math.hypot(rx, ry);

  const dot = ax * bx + ay * by;
  const cosTheta = magA > EPS && magB > EPS ? clamp(dot / (magA * magB), -1, 1) : 1;
  const thetaRad = Math.acos(cosTheta);
  const thetaDeg = thetaRad * RAD_TO_DEG;

  const lawOfCosinesMag = Math.sqrt(Math.max(0, magA * magA + magB * magB + 2 * magA * magB * cosTheta));
  const pythagoreanMag = Math.hypot(magA, magB);
  const isOrthogonal = magA > 0.25 && magB > 0.25 && Math.abs(thetaDeg - 90) <= 2.5;

  const angleADeg = normAngleDeg(Math.atan2(ay, ax));
  const angleBDeg = normAngleDeg(Math.atan2(by, bx));
  const angleRDeg = normAngleDeg(Math.atan2(ry, rx));

  return {
    a: { x: round2(ax), y: round2(ay) },
    b: { x: round2(bx), y: round2(by) },
    r: { x: round2(rx), y: round2(ry) },
    magA: round2(magA),
    magB: round2(magB),
    magR: round2(magR),
    lawOfCosinesMag: round2(lawOfCosinesMag),
    pythagoreanMag: round2(pythagoreanMag),
    thetaRad,
    thetaDeg: round2(thetaDeg),
    angleADeg: round2(angleADeg),
    angleBDeg: round2(angleBDeg),
    angleRDeg: round2(angleRDeg),
    isOrthogonal,
    vertices: {
      o: { x: 0, y: 0 },
      a: { x: ax, y: ay },
      b: { x: bx, y: by },
      r: { x: rx, y: ry },
    },
  };
}

/**
 * Exact 2D dot product & scalar/vector projection of A onto B.
 * A . B = |A||B| cos(theta); scalar projection of A on B = |A| cos(theta).
 */
export function dotProduct(a = { x: 3, y: 2.5 }, b = { x: 4, y: 0 }) {
  const ax = Number(a.x ?? 0);
  const ay = Number(a.y ?? 0);
  const bx = Number(b.x ?? 0);
  const by = Number(b.y ?? 0);

  const magA = Math.hypot(ax, ay);
  const magB = Math.hypot(bx, by);
  const dot = ax * bx + ay * by;

  const cosTheta = magA > EPS && magB > EPS ? clamp(dot / (magA * magB), -1, 1) : 0;
  const thetaRad = Math.acos(cosTheta);
  const thetaDeg = thetaRad * RAD_TO_DEG;

  const scalarProjAonB = magB > EPS ? dot / magB : 0;
  const scalarProjBonA = magA > EPS ? dot / magA : 0;

  const bHatX = magB > EPS ? bx / magB : 1;
  const bHatY = magB > EPS ? by / magB : 0;
  const projVecAonB = {
    x: round2(bHatX * scalarProjAonB),
    y: round2(bHatY * scalarProjAonB),
  };

  const isPerpendicular = magA > 0.25 && magB > 0.25 && Math.abs(thetaDeg - 90) <= 2.5;
  const sign = isPerpendicular || Math.abs(dot) < 0.08 ? 'zero' : (dot > 0 ? 'positive' : 'negative');

  return {
    a: { x: round2(ax), y: round2(ay) },
    b: { x: round2(bx), y: round2(by) },
    magA: round2(magA),
    magB: round2(magB),
    dot: round2(dot),
    cosTheta: round2(cosTheta),
    thetaRad,
    thetaDeg: round2(thetaDeg),
    scalarProjAonB: round2(scalarProjAonB),
    scalarProjBonA: round2(scalarProjBonA),
    projVecAonB,
    isPerpendicular,
    sign,
  };
}

/**
 * Exact 3D cross product A x B (or torque r x F).
 * For in-plane vectors (z = 0), magnitude = |A||B| sin(theta) along +z (out of page, CCW)
 * or -z (into page, CW) by the Right-Hand Rule.
 */
export function crossProduct3D(a = { x: 4, y: 0, z: 0 }, b = { x: 1.5, y: 3, z: 0 }) {
  const ax = Number(a.x ?? 0);
  const ay = Number(a.y ?? 0);
  const az = Number(a.z ?? 0);
  const bx = Number(b.x ?? 0);
  const by = Number(b.y ?? 0);
  const bz = Number(b.z ?? 0);

  const cx = ay * bz - az * by;
  const cy = az * bx - ax * bz;
  const cz = ax * by - ay * bx;

  const magA = Math.hypot(ax, ay, az);
  const magB = Math.hypot(bx, by, bz);
  const mag = Math.hypot(cx, cy, cz);

  const sinTheta = magA > EPS && magB > EPS ? clamp(mag / (magA * magB), 0, 1) : 0;
  const signedAngleRad = Math.atan2(ax * by - ay * bx, ax * bx + ay * by);
  const signedAngleDeg = signedAngleRad * RAD_TO_DEG;
  const thetaDeg = Math.abs(signedAngleDeg);
  const leverArmPerp = magA * sinTheta;

  const isZero = Math.abs(cz) < 0.08 && mag < 0.08;
  const direction = isZero ? 'zero' : (cz >= 0 ? '+z out' : '-z into');
  const rotation = isZero ? 'none' : (cz >= 0 ? 'CCW' : 'CW');
  const isMaxTorque = magA > 0.25 && magB > 0.25 && Math.abs(thetaDeg - 90) <= 3.0;

  return {
    a: { x: round2(ax), y: round2(ay), z: round2(az) },
    b: { x: round2(bx), y: round2(by), z: round2(bz) },
    cross: { x: round2(cx), y: round2(cy), z: round2(cz) },
    cz: round2(cz),
    mag: round2(mag),
    magA: round2(magA),
    magB: round2(magB),
    sinTheta: round2(sinTheta),
    thetaDeg: round2(thetaDeg),
    signedAngleDeg: round2(signedAngleDeg),
    leverArmPerp: round2(leverArmPerp),
    direction,
    rotation,
    isZero,
    isMaxTorque,
  };
}

/** Unified pure spec builder for SimVectorCanvas. */
export function vectorSpec(cfg = {}) {
  const mode = cfg.mode || 'sum';
  const a = cfg.a || { x: 4, y: 1 };
  const b = cfg.b || { x: 1.5, y: 3.5 };
  const showTriangle = !!cfg.showTriangle;

  const sum = vectorSum2D(a, b);
  const dot = dotProduct(a, b);
  const cross = crossProduct3D(a, b);

  return {
    mode,
    a: { x: Number(a.x ?? 0), y: Number(a.y ?? 0), z: Number(a.z ?? 0) },
    b: { x: Number(b.x ?? 0), y: Number(b.y ?? 0), z: Number(b.z ?? 0) },
    showTriangle,
    sum,
    dot,
    cross,
  };
}
