/**
 * SimBioreactorSpec.js - Pure deterministic industrial bioprocess & Monod kinetics specs:
 * - monodGrowthCurve: integrates Monod batch fermentation kinetics
 *   mu = mu_max * S / (K_s + S) (modulated by lag phase & dissolved O2) for
 *   biomass [X], glucose substrate [S], dissolved oxygen [O2], and product yield [P]
 *   across 0..24 h (Lag -> Exponential (Log) -> Stationary phases)
 * - bioreactorSpec: compares Stirred-Tank (flat-blade impeller RPM + baffles)
 *   vs Sparged Air-Lift (central draft-tube circulation, low shear) bioreactors,
 *   computing oxygen mass-transfer kLa, shear stress, and sampled fermentation state
 *
 * Pure ES module, zero DOM/Canvas, zero external deps, 100% ASCII.
 */

export const REACTOR_TYPES = Object.freeze({
  'stirred-tank': {
    id: 'stirred-tank',
    label: 'Stirred-Tank Bioreactor',
    mixing: 'Flat-blade Rushton impeller + 4 baffles',
    shearNote: 'High O2 transfer, higher mechanical shear',
  },
  'air-lift': {
    id: 'air-lift',
    label: 'Sparged Air-Lift Bioreactor',
    mixing: 'Central draft-tube buoyant circulation',
    shearNote: 'Gentle low-shear mixing for fragile cells',
  },
});

/**
 * Deterministic Monod batch fermentation curve integrator over 0..durationH hours.
 * Uses fine RK2/midpoint steps for smooth, accurate sigmoidal [X] and [S] curves.
 */
export function monodGrowthCurve({
  muMax = 0.42,
  Ks = 1.8,
  Yxs = 0.52,
  X0 = 0.4,
  S0 = 20.0,
  durationH = 24,
  stepH = 0.5,
  lagH = 2.5,
  kLa = 1.4,
  o2Sat = 100,
  tempFactor = 1.0,
  phFactor = 1.0,
} = {}) {
  const dt = Math.max(0.05, Math.min(0.5, Number(stepH) || 0.5));
  const subSteps = 4;
  const hSub = dt / subSteps;
  const totalSteps = Math.max(10, Math.round(durationH / dt));

  let X = Math.max(0.05, Number(X0) || 0.4);
  let S = Math.max(0.1, Number(S0) || 20.0);
  let O2 = Math.max(10, Math.min(100, Number(o2Sat) || 100));
  let P = 0;

  const envEff = Math.max(0.15, Math.min(1.0, Number(tempFactor) * Number(phFactor)));
  const effMuMax = muMax * envEff;
  const qO2 = 11.5; // oxygen uptake rate coefficient per g biomass growth

  const series = [];
  let maxBiomass = X;
  let maxProduct = 0;
  let peakTimeH = 0;

  const evalPhase = (t, muNow, sNow) => {
    if (t < lagH) return 'Lag';
    if (sNow <= 0.8 || muNow < effMuMax * 0.14) return 'Stationary';
    return 'Exponential (Log)';
  };

  for (let i = 0; i <= totalSteps; i++) {
    const t = Number((i * dt).toFixed(2));
    const lagFac = t < lagH ? 0.08 + 0.92 * Math.pow(t / Math.max(0.1, lagH), 2) : 1.0;
    const o2Fac = O2 / (12 + O2);
    const mu = effMuMax * (S / (Ks + S)) * lagFac * o2Fac;
    const phase = evalPhase(t, mu, S);

    if (X > maxBiomass) {
      maxBiomass = X;
      peakTimeH = t;
    }
    if (P > maxProduct) maxProduct = P;

    series.push({
      t,
      X: Number(X.toFixed(3)),
      S: Number(S.toFixed(3)),
      O2: Number(O2.toFixed(1)),
      P: Number(P.toFixed(3)),
      mu: Number(mu.toFixed(4)),
      phase,
    });

    if (i === totalSteps) break;

    for (let s = 0; s < subSteps; s++) {
      const ts = t + s * hSub;
      const lf = ts < lagH ? 0.08 + 0.92 * Math.pow(ts / Math.max(0.1, lagH), 2) : 1.0;
      const of = O2 / (12 + O2);
      const muS = effMuMax * (S / (Ks + S)) * lf * of;

      const dX = muS * X;
      const dS = -(1 / Yxs) * dX;
      const dO2 = kLa * (o2Sat - O2) - qO2 * dX - 0.12 * X;
      const dP = 0.28 * dX + 0.015 * X * (S > 0.2 ? 1 : 0.2);

      X = Math.max(0.05, X + dX * hSub);
      S = Math.max(0, S + dS * hSub);
      O2 = Math.max(4, Math.min(o2Sat, O2 + dO2 * hSub));
      P = Math.max(0, P + dP * hSub);
    }
  }

  // Locate phase boundary timestamps
  const logStart = series.find((p) => p.phase === 'Exponential (Log)')?.t ?? lagH;
  const statStart = series.find((p) => p.t > logStart && p.phase === 'Stationary')?.t ?? durationH;

  return {
    kind: 'monod-kinetics',
    durationH,
    muMax: Number(effMuMax.toFixed(3)),
    Ks,
    Yxs,
    S0,
    X0,
    series,
    logStartH: logStart,
    stationaryStartH: statStart,
    peakTimeH,
    maxBiomass: Number(maxBiomass.toFixed(2)),
    maxProduct: Number(maxProduct.toFixed(2)),
    finalSubstrate: series[series.length - 1]?.S ?? 0,
  };
}

/**
 * Full Bioreactor operating specification comparing Stirred-Tank vs Sparged Air-Lift,
 * coupled directly to Monod batch fermentation kinetics at timestamp `timeH`.
 */
export function bioreactorSpec({
  reactorType = 'stirred-tank',
  rpm = 300,
  aerationVvm = 1.2,
  tempC = 37,
  pH = 7.0,
  timeH = 12,
} = {}) {
  const typeObj = REACTOR_TYPES[reactorType] || REACTOR_TYPES['stirred-tank'];
  const clampedRpm = Math.max(0, Math.min(600, Number(rpm) || 0));
  const clampedVvm = Math.max(0.2, Math.min(2.5, Number(aerationVvm) || 1.0));
  const clampedTemp = Math.max(20, Math.min(48, Number(tempC) || 37));
  const clampedPh = Math.max(4.5, Math.min(9.0, Number(pH) || 7.0));
  const clampedTime = Math.max(0, Math.min(24, Number(timeH) || 0));

  // Oxygen mass transfer kLa (1/h) & shear stress index
  let kLa;
  let shearLevel;
  let impellerSpeed;
  if (typeObj.id === 'stirred-tank') {
    kLa = 0.25 + (clampedRpm / 300) * 1.15 + clampedVvm * 0.45;
    shearLevel = clampedRpm > 450 ? 'High Shear' : clampedRpm > 200 ? 'Moderate Shear' : 'Low Shear';
    impellerSpeed = clampedRpm / 120;
  } else {
    // Air-lift relies purely on sparger aeration VVM (no mechanical impeller)
    kLa = 0.35 + clampedVvm * 1.12;
    shearLevel = 'Gentle Low Shear';
    impellerSpeed = 0;
  }

  // Optimal physiological curves around 37 C and pH 7.0
  const tempFactor = Math.exp(-Math.pow((clampedTemp - 37) / 9.5, 2));
  const phFactor = Math.exp(-Math.pow((clampedPh - 7.0) / 1.9, 2));

  const kinetics = monodGrowthCurve({
    muMax: 0.44,
    Ks: 1.8,
    Yxs: 0.54,
    X0: 0.4,
    S0: 20.0,
    durationH: 24,
    stepH: 0.5,
    lagH: 2.5,
    kLa,
    o2Sat: 100,
    tempFactor,
    phFactor,
  });

  // Sample nearest point at clampedTime
  const idx = Math.min(kinetics.series.length - 1, Math.max(0, Math.round(clampedTime / 0.5)));
  const current = kinetics.series[idx];
  const atHarvestPeak = clampedTime >= Math.max(15, kinetics.stationaryStartH) && current.X >= 7.0;

  return {
    kind: 'bioreactor',
    reactorType: typeObj.id,
    label: typeObj.label,
    mixing: typeObj.mixing,
    shearNote: typeObj.shearNote,
    shearLevel,
    rpm: typeObj.id === 'stirred-tank' ? clampedRpm : 0,
    aerationVvm: Number(clampedVvm.toFixed(1)),
    tempC: Number(clampedTemp.toFixed(1)),
    pH: Number(clampedPh.toFixed(1)),
    kLa: Number(kLa.toFixed(2)),
    impellerSpeed,
    timeH: clampedTime,
    current,
    atHarvestPeak,
    kinetics,
    summary: `${typeObj.label} | t=${clampedTime.toFixed(1)}h (${current.phase}) | X=${current.X.toFixed(1)} g/L | S=${current.S.toFixed(1)} g/L | O2=${Math.round(current.O2)}%`,
  };
}
