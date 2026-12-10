/**
 * SimEnergyDiagramSpec.js - pure specifications for chemistry & physics energy
 * diagrams:
 *   - 'levels'        : Hydrogen Bohr levels (reuses SimAtom.BOHR_LEVELS / BALMER_JUMPS)
 *   - 'orbital-boxes' : Aufbau/Hund/Pauli boxes (Z=1..30, Cr/Cu anomalies, custom fill + Hund check, mu BM)
 *   - 'lcao-mo'       : Diatomic MO diagram (Z<=7 pi2p < sigma2pz mixing vs Z>=8 sigma2pz < pi2p, BO, magnetism)
 *   - 'cft-split'     : Octahedral (t2g/eg, Delta_o vs P) & Tetrahedral (e/t2, NO 'g'!, Delta_t = 4/9 Delta_o)
 *   - 'rxn-profile'   : Reactants -> [TS]# (Ea) -> Products (Delta H) + catalyst lower-Ea overlay
 *   - 'band-gap'      : Conductor / Semiconductor (intrinsic, n-type, p-type) / Insulator
 *   - 'born-haber'    : Cyclic enthalpy ladder summing to Delta_f H^0
 *   - 'emr-strip'     : Log-wavelength electromagnetic spectrum + visible 400-700 nm window
 *
 * Zero DOM imports; ASCII-only JS; zero hardcoded hex/rgb.
 */
import { BOHR_LEVELS, BALMER_JUMPS } from './SimAtom.js';

export { BOHR_LEVELS, BALMER_JUMPS };

const r2 = (v) => Math.round(v * 100) / 100;

// -- 1. Orbital Boxes (Aufbau + Hund + Cr/Cu exceptions) ---------------------

const ELEMENTS = [
  '', 'H', 'He', 'Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne',
  'Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar', 'K', 'Ca',
  'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn',
];

const SUBSHELL_ORDER = [
  { name: '1s', nBoxes: 1 }, { name: '2s', nBoxes: 1 }, { name: '2p', nBoxes: 3 },
  { name: '3s', nBoxes: 1 }, { name: '3p', nBoxes: 3 }, { name: '4s', nBoxes: 1 },
  { name: '3d', nBoxes: 5 },
];

function fillHund(nBoxes, count) {
  const boxes = Array.from({ length: nBoxes }, () => 0);
  let rem = Math.max(0, Math.min(nBoxes * 2, count));
  for (let i = 0; i < nBoxes && rem > 0; i++) { boxes[i] = 1; rem--; }
  for (let i = 0; i < nBoxes && rem > 0; i++) { boxes[i] = 2; rem--; }
  return boxes;
}

export function orbitalBoxesSpec(cfg = {}) {
  const Z = Math.max(1, Math.min(30, Math.round(cfg.Z ?? 24)));
  const symbol = ELEMENTS[Z] ?? `Z=${Z}`;
  const isException = Z === 24 || Z === 29;
  const useGroundException = cfg.applyException !== false;

  // Compute valence counts for Ar-core (Z >= 19) or full small atom
  let subshells;
  if (Z >= 19) {
    const rem = Z - 18;
    let c4s = Math.min(2, rem);
    let c3d = Math.max(0, rem - 2);
    if (isException && useGroundException) {
      c4s = 1;
      c3d = rem - 1;
    }
    const boxes4s = cfg.custom4s ? [...cfg.custom4s] : fillHund(1, c4s);
    const boxes3d = cfg.custom3d ? [...cfg.custom3d] : fillHund(5, c3d);
    subshells = [
      { name: '4s', boxes: boxes4s, count: boxes4s.reduce((a, b) => a + b, 0) },
      { name: '3d', boxes: boxes3d, count: boxes3d.reduce((a, b) => a + b, 0) },
    ];
  } else {
    let rem = Z;
    subshells = [];
    for (const sh of SUBSHELL_ORDER) {
      if (rem <= 0) break;
      const take = Math.min(sh.nBoxes * 2, rem);
      subshells.push({ name: sh.name, boxes: fillHund(sh.nBoxes, take), count: take });
      rem -= take;
    }
  }

  // Check Hund's rule: within any subshell, cannot have a box with 2 while another box has 0
  let hundViolation = false;
  let unpaired = 0;
  for (const sh of subshells) {
    const hasPair = sh.boxes.some((v) => v === 2);
    const hasEmpty = sh.boxes.some((v) => v === 0);
    if (hasPair && hasEmpty) hundViolation = true;
    for (const v of sh.boxes) if (v === 1) unpaired += 1;
  }

  const muBM = r2(Math.sqrt(unpaired * (unpaired + 2)));
  const coreLabel = Z >= 19 ? '[Ar] ' : '';
  const configStr = coreLabel + subshells.filter((s) => s.count > 0).map((s) => `${s.name}${s.count}`).join(' ');
  const isGroundCrCu = isException && Z >= 19
    && subshells[0].count === 1 && subshells[1].count === (Z === 24 ? 5 : 10) && !hundViolation;

  return {
    kind: 'orbital-boxes',
    Z, symbol, isException,
    subshells,
    coreLabel,
    configStr,
    unpaired,
    muBM,
    hundViolation,
    isGroundCrCu,
    magnetic: unpaired > 0 ? 'Paramagnetic' : 'Diamagnetic',
  };
}

// -- 2. LCAO Molecular Orbitals (Z <= 7 mixing vs Z >= 8) --------------------

const MO_PRESETS = {
  B2:  { label: 'B2',  Z: 5, totalE: 10 },
  C2:  { label: 'C2',  Z: 6, totalE: 12 },
  N2:  { label: 'N2',  Z: 7, totalE: 14 },
  'N2+': { label: 'N2+', Z: 7, totalE: 13 },
  O2:  { label: 'O2',  Z: 8, totalE: 16 },
  'O2+': { label: 'O2+', Z: 8, totalE: 15 },
  'O2-': { label: 'O2-', Z: 8, totalE: 17 },
  F2:  { label: 'F2',  Z: 9, totalE: 18 },
  Ne2: { label: 'Ne2', Z: 10, totalE: 20 },
};

export function lcaoMoSpec(cfg = {}) {
  const key = cfg.species ?? 'O2';
  const preset = MO_PRESETS[key] ?? MO_PRESETS.O2;
  const Z = cfg.Z ?? preset.Z;
  const totalE = cfg.totalE ?? preset.totalE;
  const mixing = Z <= 7; // 2s-2p mixing flips pi2p below sigma2pz!

  // Valence MOs above 1s core (totalE - 4 electrons in 2s/2p MOs)
  const valE = Math.max(0, totalE - 4);
  const levels = mixing
    ? [
        { id: 's2s',  label: 'sigma 2s',  deg: 1, kind: 'bonding' },
        { id: 's2sa', label: 'sigma* 2s', deg: 1, kind: 'antibonding' },
        { id: 'p2p',  label: 'pi 2px, 2py', deg: 2, kind: 'bonding' },
        { id: 's2pz', label: 'sigma 2pz', deg: 1, kind: 'bonding' },
        { id: 'p2pa', label: 'pi* 2px, 2py', deg: 2, kind: 'antibonding' },
        { id: 's2pza', label: 'sigma* 2pz', deg: 1, kind: 'antibonding' },
      ]
    : [
        { id: 's2s',  label: 'sigma 2s',  deg: 1, kind: 'bonding' },
        { id: 's2sa', label: 'sigma* 2s', deg: 1, kind: 'antibonding' },
        { id: 's2pz', label: 'sigma 2pz', deg: 1, kind: 'bonding' },
        { id: 'p2p',  label: 'pi 2px, 2py', deg: 2, kind: 'bonding' },
        { id: 'p2pa', label: 'pi* 2px, 2py', deg: 2, kind: 'antibonding' },
        { id: 's2pza', label: 'sigma* 2pz', deg: 1, kind: 'antibonding' },
      ];

  let rem = valE;
  let nb = 2, na = 2; // 1s core contributes 2 bonding + 2 antibonding
  let unpaired = 0;

  const filled = levels.map((lv) => {
    const cap = lv.deg * 2;
    const take = Math.min(cap, rem);
    rem -= take;
    const boxes = fillHund(lv.deg, take);
    if (lv.kind === 'bonding') nb += take; else na += take;
    for (const b of boxes) if (b === 1) unpaired += 1;
    return { ...lv, boxes, count: take };
  });

  const bondOrder = r2((nb - na) / 2);
  return {
    kind: 'lcao-mo',
    species: preset.label,
    Z, totalE, mixing,
    orderNote: mixing ? 'Z <= 7 (2s-2p mixing): pi 2p < sigma 2pz' : 'Z >= 8 (no mixing): sigma 2pz < pi 2p',
    levels: filled,
    bondingE: nb,
    antibondingE: na,
    bondOrder,
    unpaired,
    muBM: r2(Math.sqrt(unpaired * (unpaired + 2))),
    magnetic: unpaired > 0 ? 'Paramagnetic' : 'Diamagnetic',
    stable: bondOrder > 0,
  };
}

// -- 3. Crystal Field Theory (Octahedral t2g/eg & Tetrahedral e/t2) ----------

export function cftSplitSpec(cfg = {}) {
  const geometry = cfg.geometry === 'tetrahedral' ? 'tetrahedral' : 'octahedral';
  const dCount = Math.max(1, Math.min(9, Math.round(cfg.dCount ?? 6)));
  // ratio = Delta_o / P (pairing energy). Low spin occurs in Oh when Delta_o > P (ratio > 1)
  const fieldRatio = Math.max(0.4, Math.min(1.8, Number(cfg.fieldRatio ?? 0.7)));
  const isLowSpin = geometry === 'octahedral' && fieldRatio > 1.0;

  // IMPORTANT convention: Tetrahedral lacks inversion center -> NO 'g' subscript!
  const lower = geometry === 'octahedral'
    ? { label: 't2g', nBoxes: 3, energyFrac: -0.4 }
    : { label: 'e',   nBoxes: 2, energyFrac: -0.6 };
  const upper = geometry === 'octahedral'
    ? { label: 'eg',  nBoxes: 2, energyFrac: +0.6 }
    : { label: 't2',  nBoxes: 3, energyFrac: +0.4 };

  let lowE = 0, highE = 0;
  if (isLowSpin) {
    lowE = Math.min(lower.nBoxes * 2, dCount);
    highE = Math.max(0, dCount - lowE);
  } else {
    // High spin: half-fill lower, then half-fill upper, then pair lower, then pair upper
    let rem = dCount;
    const l1 = Math.min(lower.nBoxes, rem); lowE += l1; rem -= l1;
    const u1 = Math.min(upper.nBoxes, rem); highE += u1; rem -= u1;
    const l2 = Math.min(lower.nBoxes, rem); lowE += l2; rem -= l2;
    const u2 = Math.min(upper.nBoxes, rem); highE += u2; rem -= u2;
  }

  const lowerBoxes = fillHund(lower.nBoxes, lowE);
  const upperBoxes = fillHund(upper.nBoxes, highE);
  let unpaired = 0;
  for (const b of [...lowerBoxes, ...upperBoxes]) if (b === 1) unpaired += 1;

  const cfseDelta = r2(lowE * lower.energyFrac + highE * upper.energyFrac);
  const splitLabel = geometry === 'octahedral' ? 'Delta_o' : 'Delta_t = (4/9) Delta_o';

  return {
    kind: 'cft-split',
    geometry,
    dCount,
    fieldRatio: r2(fieldRatio),
    spinState: isLowSpin ? 'Low Spin (Strong Field)' : 'High Spin (Weak Field)',
    isLowSpin,
    lower: { ...lower, boxes: lowerBoxes, count: lowE },
    upper: { ...upper, boxes: upperBoxes, count: highE },
    cfseDelta,
    splitLabel,
    unpaired,
    muBM: r2(Math.sqrt(unpaired * (unpaired + 2))),
    configLabel: `${lower.label}^${lowE} ${upper.label}^${highE}`,
  };
}

// -- 4. Reaction Profile (Ea + Catalyst) -------------------------------------

export function rxnProfileSpec(cfg = {}) {
  const eReact = Number(cfg.eReact ?? 40);
  const eProd = Number(cfg.eProd ?? 18);
  const eaUncat = Math.max(12, Number(cfg.eaUncat ?? 82));
  const eaCat = Math.max(8, Math.min(eaUncat - 6, Number(cfg.eaCat ?? 42)));
  const catalyzed = Boolean(cfg.catalyzed);
  const deltaH = r2(eProd - eReact);
  const activeEa = catalyzed ? eaCat : eaUncat;
  const showValues = cfg.showValues !== false;
  const showParticles = cfg.showParticles !== false;
  const showBothPaths = Boolean(cfg.showBothPaths);
  const showDragHandle = cfg.showDragHandle !== false;
  const highlightDeltaH = Boolean(cfg.highlightDeltaH);
  const reactantLabel = String(cfg.reactantLabel ?? (showValues ? 'Reactants (A-B + C)' : 'Reactants'));
  const productLabel = String(cfg.productLabel ?? (showValues ? 'Products (A + B-C)' : 'Products'));
  return {
    kind: 'rxn-profile',
    eReact, eProd,
    eaUncat, eaCat,
    activeEa,
    catalyzed,
    deltaH,
    exo: deltaH < 0,
    peakUncat: eReact + eaUncat,
    peakCat: eReact + eaCat,
    showValues,
    showParticles,
    showBothPaths,
    showDragHandle,
    highlightDeltaH,
    reactantLabel,
    productLabel,
  };
}

// -- 5. Semiconductor Band Gap -----------------------------------------------

export function bandGapSpec(cfg = {}) {
  const mode = cfg.mode ?? 'n-type'; // 'conductor' | 'intrinsic' | 'n-type' | 'p-type' | 'insulator'
  const map = {
    conductor: { label: 'Metal (Conductor)', egEv: 0, fermiFrac: 0.5, dopant: null },
    intrinsic: { label: 'Intrinsic Si', egEv: 1.1, fermiFrac: 0.5, dopant: null },
    'n-type':  { label: 'n-type Si (P doped)', egEv: 1.1, fermiFrac: 0.82, dopant: { label: 'Donor level (Ed)', frac: 0.9, tone: 's1' } },
    'p-type':  { label: 'p-type Si (B doped)', egEv: 1.1, fermiFrac: 0.18, dopant: { label: 'Acceptor level (Ea)', frac: 0.12, tone: 's6' } },
    insulator: { label: 'Insulator (Diamond)', egEv: 5.5, fermiFrac: 0.5, dopant: null },
  };
  return { kind: 'band-gap', mode, ...(map[mode] ?? map['n-type']) };
}

// -- 6. Born-Haber & Bohr Levels & EMR Strip ---------------------------------

export function bohrTransitionSpec(cfg = {}) {
  const nHigh = Math.max(2, Math.min(6, Math.round(cfg.nHigh ?? 3)));
  const nLow = Math.max(1, Math.min(nHigh - 1, Math.round(cfg.nLow ?? 2)));
  const eHigh = -13.6 / (nHigh * nHigh);
  const eLow = -13.6 / (nLow * nLow);
  const deltaEv = r2(eHigh - eLow);
  const lambdaNm = Math.round(1240 / Math.max(0.01, deltaEv));
  const series = nLow === 1 ? 'Lyman (UV)' : nLow === 2 ? 'Balmer (Visible)' : 'Paschen (IR)';
  return { kind: 'levels', nHigh, nLow, eHigh: r2(eHigh), eLow: r2(eLow), deltaEv, lambdaNm, series, levels: BOHR_LEVELS };
}

export function bornHaberSpec(cfg = {}) {
  const steps = cfg.steps ?? [
    { label: 'Sublimation (+108)', kj: 108 },
    { label: 'Ionisation (+496)', kj: 496 },
    { label: '1/2 Cl2 Dissoc (+121)', kj: 121 },
    { label: 'Electron Affinity (-349)', kj: -349 },
    { label: 'Lattice U (-787)', kj: -787 },
  ];
  const deltaHf = steps.reduce((acc, s) => acc + s.kj, 0);
  return { kind: 'born-haber', title: cfg.title ?? 'NaCl Born-Haber Cycle', steps, deltaHf };
}

export function emrStripSpec(cfg = {}) {
  const logLambdaM = Math.max(-12, Math.min(3, Number(cfg.logLambdaM ?? -6.25)));
  const bands = [
    { name: 'Gamma', lo: -12, hi: -10.5, tone: 's5' },
    { name: 'X-ray', lo: -10.5, hi: -8, tone: 's4' },
    { name: 'UV', lo: -8, hi: -6.4, tone: 's1' },
    { name: 'Vis', lo: -6.4, hi: -6.15, tone: 'good' },
    { name: 'IR', lo: -6.15, hi: -3, tone: 's8' },
    { name: 'Micro', lo: -3, hi: -1, tone: 's2' },
    { name: 'Radio', lo: -1, hi: 3, tone: 's3' },
  ];
  const activeBand = bands.find((b) => logLambdaM >= b.lo && logLambdaM <= b.hi) ?? bands[3];
  return { kind: 'emr-strip', logLambdaM: r2(logLambdaM), bands, activeBand };
}

export function energyDiagramSpec(cfg = {}) {
  const k = cfg.kind ?? 'orbital-boxes';
  if (k === 'orbital-boxes') return orbitalBoxesSpec(cfg);
  if (k === 'lcao-mo') return lcaoMoSpec(cfg);
  if (k === 'cft-split') return cftSplitSpec(cfg);
  if (k === 'rxn-profile') return rxnProfileSpec(cfg);
  if (k === 'band-gap') return bandGapSpec(cfg);
  if (k === 'born-haber') return bornHaberSpec(cfg);
  if (k === 'emr-strip') return emrStripSpec(cfg);
  return bohrTransitionSpec(cfg);
}
