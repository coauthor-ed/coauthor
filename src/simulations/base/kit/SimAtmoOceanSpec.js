/**
 * SimAtmoOceanSpec - Pure atmospheric, oceanic, tidal & climate calculations
 * for Physical Geography (zero DOM/Canvas, Node-testable, ASCII-only).
 *
 * Presets:
 * - 'vertical-section': standard atmosphere lapse rate + orographic rain shadow
 * - 'wind-forces': PGF + Coriolis (Ferrel right-NH / left-SH) + Friction -> wind vector
 * - 'tricellular': Hadley / Ferrel / Polar cells + seasonal ITCZ shift
 * - 'earth-sun-moon': 23.5 deg axial tilt insolation + Moon phase Spring/Neap tides
 * - 'koppen-classifier': T_min / T_max / P_annual -> Af/Am/Aw/BWh/Cwg/Dfc/ET/EF
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const RAD = Math.PI / 180;

export const ATMOSPHERE_LAYERS = [
  { id: 'troposphere', label: 'Troposphere', km0: 0, km1: 12, t0: 15, t1: -56.5, note: 'Weather & lapse rate -6.5 C/km' },
  { id: 'stratosphere', label: 'Stratosphere', km0: 12, km1: 50, t0: -56.5, t1: -2.5, note: 'Ozone layer absorbs UV' },
  { id: 'mesosphere', label: 'Mesosphere', km0: 50, km1: 85, t0: -2.5, t1: -90, note: 'Coldest layer; meteors burn' },
  { id: 'thermosphere', label: 'Thermosphere', km0: 85, km1: 120, t0: -90, t1: 120, note: 'Ionosphere & aurora' },
];

/** Exact temperature (deg C) at altitude km in simplified ISA profile. */
export function tempAtAltitudeKm(km) {
  const z = clamp(Number(km) || 0, 0, 120);
  for (const L of ATMOSPHERE_LAYERS) {
    if (z <= L.km1) {
      const f = (z - L.km0) / Math.max(1e-6, L.km1 - L.km0);
      return +(L.t0 + f * (L.t1 - L.t0)).toFixed(1);
    }
  }
  return 120;
}

/**
 * Orographic lifting + atmospheric vertical section spec.
 * Dry adiabatic lapse rate ~9.8 C/km (env ~6.5 C/km), moist lapse rate ~5 C/km;
 * leeward air descends dry at ~9.8 C/km creating a warm, arid rain shadow!
 */
export function verticalSectionSpec(params = {}) {
  const mode = params.mode || 'orographic'; // 'orographic' | 'layers'
  const peakKm = clamp(Number(params.peakKm ?? 3.2), 0.8, 5.0);
  const baseTempC = clamp(Number(params.baseTempC ?? 28), 10, 38);
  const humidityPct = clamp(Number(params.humidityPct ?? 78), 25, 98);
  // Lifting Condensation Level (Espy approximation: LCL_km ~= (100 - RH) / 40 + 0.35)
  const lclKm = +(clamp((100 - humidityPct) / 36 + 0.35, 0.4, 4.5)).toFixed(2);
  const condenses = peakKm > lclKm + 0.15;
  const rainDepthKm = Math.max(0, peakKm - lclKm);
  const windwardRainMm = condenses ? Math.round(60 + rainDepthKm * 520 * (humidityPct / 80)) : 0;
  const peakTempC = +(baseTempC - Math.min(peakKm, lclKm) * 9.8 - rainDepthKm * 5.0).toFixed(1);
  // Foehn effect: descending air warms at dry adiabatic rate (9.8 C/km)
  const leewardTempC = +(peakTempC + peakKm * 9.8).toFixed(1);
  const leewardRainMm = condenses ? Math.max(15, Math.round(windwardRainMm * 0.14)) : 0;
  const rainShadowStrong = condenses && (windwardRainMm - leewardRainMm >= 400);

  return {
    kind: 'vertical-section',
    mode,
    peakKm,
    baseTempC,
    humidityPct,
    lclKm,
    condenses,
    peakTempC,
    leewardTempC,
    windwardRainMm,
    leewardRainMm,
    rainShadowStrong,
    layers: ATMOSPHERE_LAYERS,
  };
}

/**
 * Wind force balance: PGF + Coriolis (Ferrel's Law) + Surface Friction.
 * Isobars run horizontally (High at south/bottom -> Low at north/top), so PGF points North (-90 deg canvas).
 * Latitude > 0 (NH) deflects right (clockwise -> East); Latitude < 0 (SH) deflects left (CCW -> West).
 * Zero friction -> exact Geostrophic Wind (90 deg deflection, parallel to isobars) when |lat| >= 5 deg!
 */
export function windForcesSpec(params = {}) {
  const latDeg = clamp(Number(params.latDeg ?? 35), -70, 70);
  const pressureGrad = clamp(Number(params.pressureGrad ?? 1.0), 0.4, 1.8); // scaled hPa/100km
  const friction = clamp(Number(params.friction ?? 0.45), 0, 1); // 0 = upper-air geostrophic, 1 = rough land
  const coriolisParam = Math.sin(latDeg * RAD); // -1..+1
  const absCor = Math.abs(coriolisParam);
  const hemisphere = latDeg > 1 ? 'NH' : latDeg < -1 ? 'SH' : 'Equator';
  const isEquator = Math.abs(latDeg) < 2;

  // Deflection angle from PGF direction (PGF points straight North = 0 deg bearing)
  // At zero friction & non-equator: 90 deg (parallel to isobars = Geostrophic).
  // With friction k: tan(deflection) ~ |f| / (k * 0.95)
  let deflectDeg = 0;
  if (!isEquator) {
    if (friction <= 0.02) {
      deflectDeg = 90 * Math.sign(latDeg);
    } else {
      const ratio = absCor / (friction * 0.92);
      deflectDeg = Math.atan(ratio) * (180 / Math.PI) * Math.sign(latDeg);
    }
  }
  const isGeostrophic = !isEquator && Math.abs(Math.abs(deflectDeg) - 90) <= 4;
  // Wind speed slows with friction and increases with pressure gradient
  const windKt = Math.round(clamp((28 * pressureGrad) / (0.65 + friction * 0.95), 8, 65));

  // Unit vectors in math-up coordinates (x right = East, y up = North):
  const pgfVec = { x: 0, y: pressureGrad };
  const theta = deflectDeg * RAD; // clockwise from North (+x = East, +y = North)
  const windMag = windKt / 40;
  const windVec = { x: Math.sin(theta) * windMag, y: Math.cos(theta) * windMag };
  // Coriolis acts perpendicular to Wind (90 deg right in NH, 90 deg left in SH)
  const corMag = isEquator ? 0 : pressureGrad * Math.sin(Math.abs(theta));
  const corAng = theta + (latDeg >= 0 ? Math.PI / 2 : -Math.PI / 2);
  const corVec = { x: Math.sin(corAng) * corMag, y: Math.cos(corAng) * corMag };
  // Friction acts directly opposite to Wind
  const fricMag = pressureGrad * Math.cos(Math.abs(theta)) * (friction > 0.02 ? 1 : 0);
  const fricVec = { x: -Math.sin(theta) * fricMag, y: -Math.cos(theta) * fricMag };

  return {
    kind: 'wind-forces',
    latDeg,
    hemisphere,
    isEquator,
    pressureGrad,
    friction,
    coriolisParam: +coriolisParam.toFixed(3),
    deflectDeg: +deflectDeg.toFixed(1),
    isGeostrophic,
    windKt,
    pgfVec,
    windVec,
    corVec,
    fricVec,
    regimeLabel: isEquator
      ? 'Equatorial Cross-Isobar Flow (f = 0)'
      : isGeostrophic
        ? `Geostrophic Wind (${hemisphere}, parallel to isobars)`
        : `Surface Wind (${Math.abs(Math.round(deflectDeg))} deg ${latDeg > 0 ? 'Right' : 'Left'})`,
  };
}

/** Tricellular atmospheric circulation & seasonal ITCZ migration. */
export function tricellularSpec(params = {}) {
  const monthIdx = clamp(Math.round(Number(params.monthIdx ?? 6)), 0, 11); // 0=Jan..6=Jul
  const itczLat = +(Math.sin(((monthIdx - 3) / 12) * Math.PI * 2) * 18 + 3).toFixed(1);
  return {
    kind: 'tricellular',
    monthIdx,
    itczLat,
    cells: [
      { id: 'hadley-n', name: 'Hadley (NH)', lat0: itczLat, lat1: 30, belt: 'NE Trades' },
      { id: 'ferrel-n', name: 'Ferrel (NH)', lat0: 30, lat1: 60, belt: 'Westerlies' },
      { id: 'polar-n', name: 'Polar (NH)', lat0: 60, lat1: 90, belt: 'Polar Easterlies' },
      { id: 'hadley-s', name: 'Hadley (SH)', lat0: -30, lat1: itczLat, belt: 'SE Trades' },
      { id: 'ferrel-s', name: 'Ferrel (SH)', lat0: -60, lat1: -30, belt: 'Westerlies' },
      { id: 'polar-s', name: 'Polar (SH)', lat0: -90, lat1: -60, belt: 'Polar Easterlies' },
    ],
  };
}

/**
 * Earth-Sun-Moon orbital insolation (23.5 deg axial tilt) & Spring/Neap tides.
 * moonDeg = 0 (New Moon, syzygy), 90 (First Quarter, quadrature), 180 (Full Moon), 270 (Third Quarter).
 */
export function earthSunMoonSpec(params = {}) {
  const moonDeg = ((Number(params.moonDeg ?? 65) % 360) + 360) % 360;
  const seasonDeg = ((Number(params.seasonDeg ?? 0) % 360) + 360) % 360; // 0=Jun Solstice, 90=Sep Eq, 180=Dec Sol, 270=Mar Eq
  const axialTiltDeg = 23.5;
  const subsolarLat = +(axialTiltDeg * Math.cos(seasonDeg * RAD)).toFixed(1);

  // Tidal forcing: Sun adds ~0.46 of Moon's tidal amplitude; cos(2*moonDeg) gives constructive/destructive sum
  const align = Math.cos(2 * moonDeg * RAD); // +1 at 0/180 (Spring), -1 at 90/270 (Neap)
  const bulgeMajor = +(1.0 + 0.46 * align).toFixed(3); // 0.54 (Neap) .. 1.46 (Spring)
  const tidalRangeM = +(2.6 + 2.2 * align).toFixed(2); // ~0.4m Neap .. 4.8m Spring

  const isSpring = align >= 0.88;
  const isNeap = align <= -0.88;
  const tideKind = isSpring ? 'Spring Tide (Syzygy)' : isNeap ? 'Neap Tide (Quadrature)' : 'Intermediate Tide';

  const phaseNames = [
    [22.5, 'New Moon'], [67.5, 'Waxing Crescent'], [112.5, 'First Quarter'], [157.5, 'Waxing Gibbous'],
    [202.5, 'Full Moon'], [247.5, 'Waning Gibbous'], [292.5, 'Third Quarter'], [337.5, 'Waning Crescent'],
  ];
  let phaseName = 'New Moon';
  for (const [lim, name] of phaseNames) {
    if (moonDeg < lim) { phaseName = name; break; }
  }

  return {
    kind: 'earth-sun-moon',
    moonDeg,
    seasonDeg,
    axialTiltDeg,
    subsolarLat,
    align: +align.toFixed(3),
    bulgeMajor,
    tidalRangeM,
    isSpring,
    isNeap,
    tideKind,
    phaseName,
  };
}

/** Exact simplified Koeppen climate classifier for Physical Geography. */
export function koppenClassifierSpec(params = {}) {
  const tMin = clamp(Number(params.tMin ?? 19), -40, 32);
  const tMax = clamp(Number(params.tMax ?? 30), tMin, 48);
  const pAnnual = clamp(Number(params.pAnnual ?? 2200), 20, 4500);
  const pDriest = clamp(Number(params.pDriest ?? 75), 0, 350);
  const tMean = +((tMin + tMax) / 2).toFixed(1);

  let code = 'Cwg', name = 'Humid Subtropical (Monsoon Dry Winter)', group = 'C';
  if (tMax < 0) {
    code = 'EF'; name = 'Ice Cap'; group = 'E';
  } else if (tMax < 10) {
    code = 'ET'; name = 'Tundra'; group = 'E';
  } else if (pAnnual < 20 * Math.max(0, tMean) + 140) {
    code = pAnnual < 10 * Math.max(0, tMean) + 70 ? 'BWh' : 'BSh';
    name = code === 'BWh' ? 'Subtropical Hot Desert' : 'Semi-Arid Steppe';
    group = 'B';
  } else if (tMin >= 18) {
    group = 'A';
    if (pDriest >= 60) { code = 'Af'; name = 'Tropical Wet (Rainforest)'; }
    else if (pAnnual >= 1500) { code = 'Am'; name = 'Tropical Monsoon'; }
    else { code = 'Aw'; name = 'Tropical Wet & Dry (Savanna)'; }
  } else if (tMin >= -3) {
    group = 'C';
    if (pDriest < 30) { code = 'Cwg'; name = 'Monsoon with Dry Winter'; }
    else { code = 'Cfb'; name = 'Marine West Coast'; }
  } else {
    group = 'D';
    code = 'Dfc'; name = 'Cold Subarctic';
  }

  return { kind: 'koppen-classifier', tMin, tMax, tMean, pAnnual, pDriest, code, name, group };
}

/** Unified dispatcher matching batch-4c spec. */
export function atmoOceanSpec(kind, params = {}) {
  if (kind === 'vertical-section') return verticalSectionSpec(params);
  if (kind === 'wind-forces') return windForcesSpec(params);
  if (kind === 'tricellular') return tricellularSpec(params);
  if (kind === 'earth-sun-moon') return earthSunMoonSpec(params);
  if (kind === 'koppen-classifier') return koppenClassifierSpec(params);
  return verticalSectionSpec(params);
}
