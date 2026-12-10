/**
 * SimFluidThermoSpec - Pure fluid dynamics & thermal conduction physics solver:
 * - venturiSpec: Continuity (A1 v1 = A2 v2) & Bernoulli (P1 + 0.5 rho v1^2 = P2 + 0.5 rho v2^2)
 * - capillarySpec: Jurin's Law h = 2 T cos(theta) / (rho g r) (water concave rise vs mercury convex depression)
 * - heatSlabSpec: Composite 2-slab series thermal conduction Q/t & junction temperature T_j
 *
 * Zero DOM/Canvas dependencies, deterministic, ASCII-only.
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const DEG_TO_RAD = Math.PI / 180;
const G_STD = 9.81;

function round2(v) {
  return Math.round(v * 100) / 100;
}

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

/**
 * Exact Venturi tube continuity & Bernoulli solver.
 * d1, d2 in cm; v1 in m/s; rho in kg/m^3; p1Kpa gauge pressure at inlet in kPa.
 */
export function venturiSpec(cfg = {}) {
  const d1 = clamp(Number(cfg.d1 ?? 6.0), 3.0, 10.0);
  const d2 = clamp(Number(cfg.d2 ?? 4.6), 2.2, d1);
  const v1 = clamp(Number(cfg.v1 ?? 1.1), 0.4, 1.8);
  const rho = Number(cfg.rho ?? 1000);
  const g = Number(cfg.g ?? G_STD);
  const p1Kpa = Number(cfg.p1Kpa ?? 48.0);

  const r1M = (d1 * 0.5) * 1e-2;
  const r2M = (d2 * 0.5) * 1e-2;
  const a1 = Math.PI * r1M * r1M;
  const a2 = Math.PI * r2M * r2M;
  const areaRatio = a1 / a2; // (d1 / d2)^2

  // Exact Continuity: A1 * v1 = A2 * v2
  const flowRate = a1 * v1; // m^3/s
  const v2 = v1 * areaRatio;

  // Exact Bernoulli: P1 + 0.5 * rho * v1^2 = P2 + 0.5 * rho * v2^2
  const p1Pa = p1Kpa * 1000;
  const q1Pa = 0.5 * rho * v1 * v1;
  const q2Pa = 0.5 * rho * v2 * v2;
  const bernoulliConstPa = p1Pa + q1Pa;
  const p2Pa = bernoulliConstPa - q2Pa;
  const deltaPPa = p1Pa - p2Pa;

  // Hydrostatic manometer column heights h = P / (rho * g) in meters
  const h1 = p1Pa / (rho * g);
  const h2 = p2Pa / (rho * g);
  const deltaH = h1 - h2;

  return {
    d1: round2(d1),
    d2: round2(d2),
    a1,
    a2,
    areaRatio: round2(areaRatio),
    v1: round2(v1),
    v2: round2(v2),
    flowRate,
    flowRateLs: round2(flowRate * 1000),
    rho,
    g,
    p1Pa,
    p2Pa,
    p1Kpa: round2(p1Pa / 1000),
    p2Kpa: round2(p2Pa / 1000),
    deltaPPa,
    deltaPKpa: round2(deltaPPa / 1000),
    bernoulliConstPa,
    h1: round3(h1),
    h2: round3(h2),
    deltaH: round3(deltaH),
    isPinched: d2 <= d1 * 0.54,
  };
}

const LIQUID_PRESETS = {
  water: {
    name: 'Water',
    surfaceTension: 0.0728, // N/m at 20 C
    contactAngleDeg: 8,     // clean glass (< 90 deg -> concave rise)
    rho: 1000,              // kg/m^3
  },
  mercury: {
    name: 'Mercury',
    surfaceTension: 0.486,  // N/m at 20 C
    contactAngleDeg: 140,   // glass (> 90 deg -> convex depression)
    rho: 13600,             // kg/m^3
  },
};

/**
 * Exact capillary rise/depression solver: h = 2 T cos(theta) / (rho g r).
 * Positive h (concave meniscus) for theta < 90 deg; negative h (convex) for theta > 90 deg.
 */
export function capillarySpec(cfg = {}) {
  const liquid = cfg.liquid === 'mercury' ? 'mercury' : 'water';
  const preset = LIQUID_PRESETS[liquid];
  const radiusMm = clamp(Number(cfg.radiusMm ?? 0.8), 0.3, 1.5);
  const surfaceTension = Number(cfg.surfaceTension ?? preset.surfaceTension);
  const contactAngleDeg = Number(cfg.contactAngleDeg ?? preset.contactAngleDeg);
  const rho = Number(cfg.rho ?? preset.rho);
  const g = Number(cfg.g ?? G_STD);

  const rM = radiusMm * 1e-3;
  const thetaRad = contactAngleDeg * DEG_TO_RAD;
  const cosTheta = Math.cos(thetaRad);
  const hMeters = (2 * surfaceTension * cosTheta) / (rho * g * rM);
  const hMm = hMeters * 1000;

  const meniscus = contactAngleDeg < 90 ? 'concave' : (contactAngleDeg > 90 ? 'convex' : 'flat');
  const effect = hMm > 0.05 ? 'rise' : (hMm < -0.05 ? 'depression' : 'none');
  const dominantForce = contactAngleDeg < 90 ? 'Adhesion > Cohesion' : 'Cohesion > Adhesion';

  return {
    liquid,
    name: preset.name,
    radiusMm: round2(radiusMm),
    surfaceTension,
    contactAngleDeg: round2(contactAngleDeg),
    cosTheta: round3(cosTheta),
    rho,
    g,
    hMeters,
    hMm: round2(hMm),
    meniscus,
    effect,
    dominantForce,
  };
}

/**
 * Exact 2-slab series composite thermal conduction solver:
 * Q/t = (T_H - T_C) / (R1 + R2), where R_i = L_i / (k_i * A)
 * T_j = T_H - (Q/t) * R1 = (k1/L1 * T_H + k2/L2 * T_C) / (k1/L1 + k2/L2)
 */
export function heatSlabSpec(cfg = {}) {
  const tHot = clamp(Number(cfg.tHot ?? 100), 40, 300);
  const tCold = clamp(Number(cfg.tCold ?? 20), -20, tHot - 10);
  const k1 = clamp(Number(cfg.k1 ?? 200), 20, 400);
  const k2 = clamp(Number(cfg.k2 ?? 200), 20, 400);
  const l1 = clamp(Number(cfg.l1 ?? 0.10), 0.02, 0.50);
  const l2 = clamp(Number(cfg.l2 ?? 0.10), 0.02, 0.50);
  const area = clamp(Number(cfg.area ?? 0.01), 0.001, 1.0);

  const r1 = l1 / (k1 * area);
  const r2 = l2 / (k2 * area);
  const rTotal = r1 + r2;

  const heatFlowW = (tHot - tCold) / rTotal;
  const tJunction = tHot - heatFlowW * r1;

  const grad1 = (tJunction - tHot) / l1; // degC / m (negative)
  const grad2 = (tCold - tJunction) / l2; // degC / m (negative)
  const lTotal = l1 + l2;
  const junctionFrac = l1 / lTotal;
  const midpointT = (tHot + tCold) * 0.5;

  return {
    tHot: round2(tHot),
    tCold: round2(tCold),
    k1: round2(k1),
    k2: round2(k2),
    l1: round3(l1),
    l2: round3(l2),
    area: round3(area),
    r1: round3(r1),
    r2: round3(r2),
    rTotal: round3(rTotal),
    heatFlowW: round2(heatFlowW),
    tJunction: round2(tJunction),
    midpointT: round2(midpointT),
    grad1: round2(grad1),
    grad2: round2(grad2),
    junctionFrac: round3(junctionFrac),
    profile: [
      { u: 0, T: round2(tHot) },
      { u: round3(junctionFrac), T: round2(tJunction) },
      { u: 1, T: round2(tCold) },
    ],
  };
}
