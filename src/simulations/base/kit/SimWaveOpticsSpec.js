/**
 * SimWaveOpticsSpec - Pure Wave Optics & Polarization solver:
 * - ydseSpec: Young's Double-Slit fringe width beta = lambda D / d & I(y) = cos^2(pi d y / (lambda D))
 * - singleSlitSpec: Fraunhofer single-slit diffraction I(y) = sinc^2(pi a y / (lambda D)), central max 2 lambda D / a
 * - malusSpec: Malus's Law I = I1 cos^2(theta) with 50% unpolarized polarizer drop & 0% extinction at 90 deg
 *
 * Zero DOM/Canvas dependencies, deterministic, ASCII-only.
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const DEG_TO_RAD = Math.PI / 180;

function round2(v) {
  return Math.round(v * 100) / 100;
}

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

function round4(v) {
  return Math.round(v * 10000) / 10000;
}

/**
 * Exact Young's Double-Slit Experiment (YDSE) interference solver.
 * lambdaNm: 380..700 nm; dMm: slit separation in mm; screenM: screen distance D in m.
 */
export function ydseSpec(cfg = {}) {
  const lambdaNm = clamp(Number(cfg.lambdaNm ?? 532), 380, 700);
  const dMm = clamp(Number(cfg.dMm ?? 0.40), 0.15, 1.0);
  const screenM = clamp(Number(cfg.screenM ?? 1.2), 0.5, 3.0);
  const ySpanMm = clamp(Number(cfg.ySpanMm ?? 6.0), 2.0, 20.0);
  const samples = Math.max(41, Math.round(Number(cfg.samples ?? 161)));

  const lambdaM = lambdaNm * 1e-9;
  const dM = dMm * 1e-3;
  const betaM = (lambdaM * screenM) / dM;
  const betaMm = betaM * 1000;

  const profile = [];
  for (let i = 0; i < samples; i++) {
    const u = i / (samples - 1);
    const yMm = -ySpanMm + u * 2 * ySpanMm;
    const arg = (Math.PI * dM * (yMm * 1e-3)) / (lambdaM * screenM);
    const cosVal = Math.cos(arg);
    const intensity = cosVal * cosVal;
    profile.push({
      u: round4(u),
      yMm: round3(yMm),
      phaseRad: round3(2 * arg),
      intensity: round4(intensity),
    });
  }

  const maxima = [];
  const minima = [];
  const maxOrder = Math.floor(ySpanMm / Math.max(1e-6, betaMm));
  for (let m = -maxOrder; m <= maxOrder; m++) {
    maxima.push({ order: m, yMm: round3(m * betaMm) });
  }
  for (let m = -maxOrder - 1; m <= maxOrder; m++) {
    const ym = (m + 0.5) * betaMm;
    if (Math.abs(ym) <= ySpanMm) {
      minima.push({ order: m + 0.5, yMm: round3(ym) });
    }
  }

  return {
    lambdaNm: Math.round(lambdaNm),
    dMm: round2(dMm),
    screenM: round2(screenM),
    ySpanMm: round2(ySpanMm),
    betaM,
    betaMm: round3(betaMm),
    profile,
    maxima,
    minima,
  };
}

/**
 * Exact Fraunhofer Single-Slit Diffraction solver.
 * I(y) = sinc^2(alpha), where alpha = pi * a * y / (lambda * D).
 * Central maximum full width between first minima = 2 * lambda * D / a.
 */
export function singleSlitSpec(cfg = {}) {
  const lambdaNm = clamp(Number(cfg.lambdaNm ?? 545), 380, 700);
  const aMm = clamp(Number(cfg.aMm ?? 0.22), 0.08, 0.50);
  const screenM = clamp(Number(cfg.screenM ?? 1.2), 0.5, 3.0);
  const ySpanMm = clamp(Number(cfg.ySpanMm ?? 12.0), 4.0, 30.0);
  const samples = Math.max(61, Math.round(Number(cfg.samples ?? 181)));

  const lambdaM = lambdaNm * 1e-9;
  const aM = aMm * 1e-3;
  const y1M = (lambdaM * screenM) / aM;
  const y1Mm = y1M * 1000;
  const centralWidthMm = 2 * y1Mm;

  const profile = [];
  for (let i = 0; i < samples; i++) {
    const u = i / (samples - 1);
    const yMm = -ySpanMm + u * 2 * ySpanMm;
    const alpha = (Math.PI * aM * (yMm * 1e-3)) / (lambdaM * screenM);
    const sinc = Math.abs(alpha) < 1e-6 ? 1 : Math.sin(alpha) / alpha;
    const intensity = sinc * sinc;
    profile.push({
      u: round4(u),
      yMm: round3(yMm),
      alpha: round3(alpha),
      intensity: round4(intensity),
    });
  }

  const minima = [];
  const maxOrder = Math.floor(ySpanMm / Math.max(1e-6, y1Mm));
  for (let m = 1; m <= maxOrder; m++) {
    minima.push({ order: m, yMm: round3(m * y1Mm) });
    minima.push({ order: -m, yMm: round3(-m * y1Mm) });
  }
  minima.sort((p, q) => p.yMm - q.yMm);

  return {
    lambdaNm: Math.round(lambdaNm),
    aMm: round2(aMm),
    screenM: round2(screenM),
    ySpanMm: round2(ySpanMm),
    y1Mm: round3(y1Mm),
    centralWidthMm: round3(centralWidthMm),
    secondaryPeakRatio: 0.0472,
    profile,
    minima,
  };
}

/**
 * Exact Malus's Law solver for Unpolarized Light -> Polarizer P1 -> Analyzer P2(theta).
 * After P1: I1 = 0.5 * I0.
 * After P2: I2 = I1 * cos^2(theta); zero extinction at theta = 90 deg (crossed polaroids).
 */
export function malusSpec(cfg = {}) {
  const rawDeg = Number(cfg.angleDeg ?? 30);
  const angleDeg = clamp(rawDeg, 0, 180);
  const i0 = Math.max(0, Number(cfg.i0 ?? 100));

  const thetaRad = angleDeg * DEG_TO_RAD;
  const cosTheta = Math.cos(thetaRad);
  const transmittance = cosTheta * cosTheta;

  const i1 = 0.5 * i0;
  const i2 = i1 * transmittance;
  const pctOfPolarized = transmittance * 100;

  const norm180 = ((angleDeg % 180) + 180) % 180;
  const isCrossed = Math.abs(norm180 - 90) <= 2.5;
  const isParallel = norm180 <= 2.5 || Math.abs(norm180 - 180) <= 2.5;

  return {
    angleDeg: round2(angleDeg),
    thetaRad,
    cosTheta: round4(cosTheta),
    transmittance: round4(transmittance),
    i0: round2(i0),
    i1: round2(i1),
    i2: round2(i2),
    pctOfPolarized: round2(pctOfPolarized),
    isCrossed,
    isParallel,
  };
}
