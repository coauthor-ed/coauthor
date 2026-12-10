/**
 * SimChromSpecSpec - Pure data and analytical chemistry spec for:
 * - Column / His-Tag Affinity Chromatography elution bands & collection vials
 * - Beer-Lambert Spectrophotometry (A = eps * c * l, %T = 100 * 10^-A)
 * - Mass Spectrometry m/z stick spectra (Ethanol, Acetone, Benzene)
 *
 * Pure ES module: zero DOM, zero canvas, zero side effects, ASCII-only.
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clamp01 = (u) => clamp(u, 0, 1);

/**
 * Column / His-Tag Ni-NTA Affinity Chromatography elution model.
 * eluteFrac: 0..1 elution progress
 * imidazole: 0 (wash 20 mM) or 250 (elute 250 mM) or boolean
 */
export function columnElutionSpec(o = {}) {
  const mode = o.mode === 'pigment' ? 'pigment' : 'histag';
  const eluteFrac = clamp01(Number(o.eluteFrac ?? 0) || 0);
  const imidVal = typeof o.imidazole === 'boolean'
    ? (o.imidazole ? 250 : 20)
    : clamp(Number(o.imidazole ?? 20) || 0, 0, 300);
  const imidazoleActive = imidVal >= 100;

  let bands;
  if (mode === 'histag') {
    // Host proteins & weak binders move during wash; His-Tag stays bound to Ni2+-NTA
    // until imidazole >= 100 mM displaces the histidine ring!
    const hostY = clamp(0.08 + eluteFrac * 2.1, 0.08, 1.35);
    const weakY = clamp(0.14 + eluteFrac * 1.38, 0.14, 1.35);
    const targetY = imidazoleActive
      ? clamp(0.16 + Math.max(0, eluteFrac - 0.12) * 1.28, 0.16, 1.35)
      : 0.16;

    bands = [
      {
        id: 'host',
        label: 'Host Proteins',
        short: 'Host',
        tone: 's2',
        yFrac: hostY,
        thickness: 0.09 + Math.min(0.05, eluteFrac * 0.06),
        inColumn: hostY < 1.03,
        elutedFrac: clamp01((hostY - 0.92) / 0.25),
        targetVial: 0,
      },
      {
        id: 'weak',
        label: 'Weak Binders',
        short: 'Weak',
        tone: 's1',
        yFrac: weakY,
        thickness: 0.08 + Math.min(0.05, eluteFrac * 0.05),
        inColumn: weakY < 1.03,
        elutedFrac: clamp01((weakY - 0.92) / 0.25),
        targetVial: 1,
      },
      {
        id: 'histag',
        label: 'His-Tag Target',
        short: 'His-Tag',
        tone: 's4',
        yFrac: targetY,
        thickness: imidazoleActive ? 0.09 + Math.min(0.04, eluteFrac * 0.04) : 0.075,
        inColumn: targetY < 1.03,
        elutedFrac: imidazoleActive ? clamp01((targetY - 0.92) / 0.25) : 0,
        bound: !imidazoleActive,
        targetVial: 2,
      },
    ];
  } else {
    const carY = clamp(0.08 + eluteFrac * 1.95, 0.08, 1.35);
    const chlY = clamp(0.12 + eluteFrac * 1.32, 0.12, 1.35);
    const xanY = clamp(0.16 + eluteFrac * 0.96, 0.16, 1.35);
    bands = [
      { id: 'carotene', label: 'Beta-Carotene', short: 'Carotene', tone: 's8', yFrac: carY, thickness: 0.08, inColumn: carY < 1.03, elutedFrac: clamp01((carY - 0.92) / 0.25), targetVial: 0 },
      { id: 'chlorophyll', label: 'Chlorophyll a', short: 'Chl-a', tone: 's3', yFrac: chlY, thickness: 0.08, inColumn: chlY < 1.03, elutedFrac: clamp01((chlY - 0.92) / 0.25), targetVial: 1 },
      { id: 'xanthophyll', label: 'Xanthophyll', short: 'Xanth.', tone: 's2', yFrac: xanY, thickness: 0.08, inColumn: xanY < 1.03, elutedFrac: clamp01((xanY - 0.92) / 0.25), targetVial: 2 },
    ];
  }

  const vials = [
    { id: 0, label: mode === 'histag' ? 'V1 Wash' : 'V1 Fast', tone: bands[0].tone, fillFrac: clamp01(bands[0].elutedFrac * 0.78), active: bands[0].yFrac >= 0.88 && bands[0].yFrac <= 1.2 },
    { id: 1, label: mode === 'histag' ? 'V2 Mid' : 'V2 Mid', tone: bands[1].tone, fillFrac: clamp01(bands[1].elutedFrac * 0.78), active: bands[1].yFrac >= 0.88 && bands[1].yFrac <= 1.2 },
    { id: 2, label: mode === 'histag' ? 'V3 Pure' : 'V3 Slow', tone: bands[2].tone, fillFrac: clamp01(bands[2].elutedFrac * 0.82), active: bands[2].yFrac >= 0.88 && bands[2].yFrac <= 1.2, pure: bands[2].elutedFrac > 0.65 },
  ];

  // Active vial currently under stopcock
  let activeVialIdx = 0;
  if (eluteFrac > 0.72) activeVialIdx = 2;
  else if (eluteFrac > 0.48) activeVialIdx = 1;

  const drippingBand = bands.find((b) => b.yFrac >= 0.85 && b.yFrac <= 1.22);
  const dripTone = drippingBand ? drippingBand.tone : 'water';
  const dripActive = eluteFrac > 0.02 && eluteFrac < 0.99;

  // Synthesize UV280 chromatogram trace along volume axis u in 0..1
  const trace = [];
  const centers = mode === 'histag'
    ? [{ u: 0.44, h: 0.78, w: 0.06, tone: 's2', on: true }, { u: 0.68, h: 0.52, w: 0.065, tone: 's1', on: true }, { u: 0.88, h: 0.96, w: 0.055, tone: 's4', on: imidazoleActive }]
    : [{ u: 0.46, h: 0.75, w: 0.06, tone: 's8', on: true }, { u: 0.70, h: 0.88, w: 0.06, tone: 's3', on: true }, { u: 0.92, h: 0.68, w: 0.06, tone: 's2', on: true }];

  for (let i = 0; i <= 60; i++) {
    const u = i / 60;
    let a280 = 0.04;
    for (const pk of centers) {
      if (!pk.on) continue;
      const d = (u - pk.u) / pk.w;
      a280 += pk.h * Math.exp(-0.5 * d * d);
    }
    trace.push({ u, a280: clamp01(a280) });
  }

  return {
    kind: 'column',
    mode,
    eluteFrac,
    imidazoleMm: imidVal,
    imidazoleActive,
    bands,
    vials,
    activeVialIdx,
    dripActive,
    dripTone,
    trace,
    pureEluted: bands[2].elutedFrac >= 0.7,
  };
}

/**
 * Beer-Lambert Spectrophotometry law:
 * A = eps * c * l
 * %T = 100 * 10^(-A)
 */
export function beerLambertSpec(o = {}) {
  const eps = clamp(Number(o.eps ?? 0.85) || 0.85, 0.1, 5.0);      // L / (mmol * cm)
  const c = clamp(Number(o.c ?? 0.6) || 0.1, 0.05, 2.5);            // mmol / L (mM)
  const l = clamp(Number(o.l ?? 1.0) || 1.0, 0.5, 2.5);             // cm
  const wavelengthNm = clamp(Number(o.wavelengthNm ?? 525) || 525, 380, 700);
  const analyte = o.analyte || 'KMnO4';

  const A = +(eps * c * l).toFixed(4);
  const T = Math.pow(10, -A);
  const pctT = +(100 * T).toFixed(2);
  const absorbedPct = +(100 - pctT).toFixed(2);
  const linearRegime = A <= 1.5;

  const curve = [];
  for (let i = 0; i <= 20; i++) {
    const ci = (i / 20) * 2.0;
    curve.push({ c: +ci.toFixed(2), A: +(eps * ci * l).toFixed(3) });
  }

  return {
    kind: 'beer-lambert',
    analyte,
    wavelengthNm,
    eps,
    c,
    l,
    A,
    T: +T.toFixed(5),
    pctT,
    absorbedPct,
    linearRegime,
    curve,
  };
}

export const MASS_SPEC_DB = {
  ethanol: {
    id: 'ethanol',
    name: 'Ethanol',
    formula: 'CH3CH2OH',
    mw: 46,
    molecularIonMz: 46,
    basePeakMz: 31,
    summary: 'Alpha-cleavage loses -CH3 (15) to form stable oxonium base peak CH2=OH+ at m/z 31.',
    peaks: [
      { mz: 15, rel: 12, ion: 'CH3+', note: 'Methyl cation' },
      { mz: 27, rel: 22, ion: 'C2H3+', note: 'Vinyl fragment' },
      { mz: 29, rel: 24, ion: 'CHO+', note: 'Formyl cation' },
      { mz: 31, rel: 100, ion: 'CH2=OH+', note: 'Base Peak (100%): alpha-cleavage loss of CH3' },
      { mz: 45, rel: 35, ion: 'CH3CH=OH+', note: '[M - H]+ loss of H radical' },
      { mz: 46, rel: 18, ion: 'C2H5OH+.', note: 'Molecular Ion M+ (MW = 46 g/mol)' },
    ],
  },
  acetone: {
    id: 'acetone',
    name: 'Acetone',
    formula: 'CH3COCH3',
    mw: 58,
    molecularIonMz: 58,
    basePeakMz: 43,
    summary: 'Alpha-cleavage of a methyl group (15) yields resonance-stabilized acylium CH3C=O+ at m/z 43.',
    peaks: [
      { mz: 15, rel: 38, ion: 'CH3+', note: 'Methyl cation' },
      { mz: 27, rel: 7, ion: 'C2H3+', note: 'Minor hydrocarbon fragment' },
      { mz: 42, rel: 8, ion: 'CH2=C=O+.', note: 'Ketene radical cation' },
      { mz: 43, rel: 100, ion: 'CH3C=O+', note: 'Base Peak (100%): acylium ion [M - 15]+' },
      { mz: 58, rel: 32, ion: '(CH3)2CO+.', note: 'Molecular Ion M+ (MW = 58 g/mol)' },
      { mz: 59, rel: 3.3, ion: 'M+1 (13C)', note: 'Isotope peak (~3.3% for 3 carbons)' },
    ],
  },
  benzene: {
    id: 'benzene',
    name: 'Benzene',
    formula: 'C6H6',
    mw: 78,
    molecularIonMz: 78,
    basePeakMz: 78,
    summary: 'Aromatic pi-delocalization makes M+ at m/z 78 extraordinarily stable, so M+ IS the Base Peak!',
    peaks: [
      { mz: 39, rel: 13, ion: 'C3H3+', note: 'Cyclopropenyl cation' },
      { mz: 50, rel: 16, ion: 'C4H2+.', note: 'Ring cleavage fragment' },
      { mz: 51, rel: 18, ion: 'C4H3+', note: 'Ring cleavage fragment' },
      { mz: 52, rel: 19, ion: 'C4H4+.', note: '[M - C2H2]+ acetylene loss' },
      { mz: 77, rel: 24, ion: 'C6H5+', note: 'Phenyl cation [M - H]+' },
      { mz: 78, rel: 100, ion: 'C6H6+.', note: 'BOTH Molecular Ion M+ AND Base Peak (100%)!' },
      { mz: 79, rel: 6.6, ion: 'M+1 (13C)', note: 'Isotope peak (~6.6% for 6 carbons)' },
    ],
  },
};

export const MS_B_SCALE = 32; // B(mT) = 32 * sqrt(m/z) -> covers m/z 10..90 over 101..304 mT

export function bFieldForMz(mz) {
  return +(MS_B_SCALE * Math.sqrt(Math.max(1, Number(mz) || 1))).toFixed(1);
}

export function mzForBField(bFieldMt) {
  const b = Math.max(1, Number(bFieldMt) || MS_B_SCALE);
  return +((b / MS_B_SCALE) ** 2).toFixed(2);
}

/**
 * Mass Spectrometry m/z stick spectrum + 90-degree magnetic-sector deflector spec.
 * Backward-compatible with massSpecStickSpec({ molecule, selectedMz }) while
 * supporting live magnetic field sweep B (mT) -> focusedMz & beamTrajectories.
 */
export function massSpecStickSpec(o = {}) {
  const id = MASS_SPEC_DB[o.molecule] ? o.molecule : 'ethanol';
  const entry = MASS_SPEC_DB[id];
  const peaks = entry.peaks.map((p) => ({
    ...p,
    isBase: p.mz === entry.basePeakMz,
    isMolecularIon: p.mz === entry.molecularIonMz,
    neutralLoss: p.mz <= entry.mw ? entry.mw - p.mz : 0,
    bFieldMt: bFieldForMz(p.mz),
  }));

  const hasB = o.bFieldMt != null && Number.isFinite(Number(o.bFieldMt));
  const fallbackMz = o.selectedMz != null ? Number(o.selectedMz) : entry.basePeakMz;
  const bFieldMt = hasB
    ? +clamp(Number(o.bFieldMt), 95, 315).toFixed(1)
    : bFieldForMz(fallbackMz);
  const focusedMz = hasB ? mzForBField(bFieldMt) : +clamp(fallbackMz, 1, 95).toFixed(2);

  // Determine which peak (if any) passes cleanly through the Faraday Cup collector slit
  let detectedPeak = null;
  let bestDelta = 0.78;
  for (const p of peaks) {
    const d = Math.abs(p.mz - focusedMz);
    if (d <= bestDelta) {
      bestDelta = d;
      detectedPeak = p;
    }
  }

  // Smooth Gaussian detector current response (0..100%)
  let rawSignal = 0;
  for (const p of peaks) {
    const d = (focusedMz - p.mz) / 0.58;
    rawSignal += p.rel * Math.exp(-0.5 * d * d);
  }
  const detectorSignal = +clamp(rawSignal, 0, 100).toFixed(1);

  // Per-ion 90-degree magnetic-sector deflection trajectories:
  // R / R0 = sqrt(mz / focusedMz). Light ions curve tight -> inner wall;
  // heavy ions curve wide -> outer wall; focused ions hit Faraday Cup slit.
  const beamTrajectories = peaks.map((p) => {
    const radiusRatio = +Math.sqrt(p.mz / Math.max(1, focusedMz)).toFixed(4);
    const isFocused = !!(detectedPeak && detectedPeak.mz === p.mz);
    const outcome = isFocused
      ? 'detected'
      : radiusRatio < 1
        ? 'inner-wall'
        : 'outer-wall';
    return {
      mz: p.mz,
      ion: p.ion,
      rel: p.rel,
      isBase: p.isBase,
      isMolecularIon: p.isMolecularIon,
      bFieldMt: p.bFieldMt,
      radiusRatio,
      isFocused,
      outcome,
    };
  });

  const molecularIonPeak = peaks.find((p) => p.isMolecularIon);
  const basePeak = peaks.find((p) => p.isBase);

  let selectedPeak;
  if (hasB) {
    if (detectedPeak) {
      selectedPeak = detectedPeak;
    } else {
      selectedPeak = peaks.reduce(
        (best, p) => (Math.abs(p.mz - focusedMz) < Math.abs(best.mz - focusedMz) ? p : best),
        basePeak || peaks[0],
      );
    }
  } else {
    selectedPeak = peaks.find((p) => p.mz === fallbackMz) || basePeak || peaks[0];
  }

  return {
    kind: 'mass-spec',
    molecule: id,
    name: entry.name,
    formula: entry.formula,
    mw: entry.mw,
    summary: entry.summary,
    maxMz: 90,
    bFieldMin: 110,
    bFieldMax: 305,
    bFieldMt,
    focusedMz,
    detectorSignal,
    detectedPeak,
    beamTrajectories,
    peaks,
    molecularIonPeak,
    basePeak,
    selectedPeak,
  };
}
