/**
 * SimElectroCellSpec - Pure data and Nernst electrochemistry spec for
 * Galvanic / Electrolytic cells, Concentration cells, and Electrode Pairs.
 *
 * Pure ES module: zero DOM, zero canvas, zero side effects, ASCII-only.
 */

export const ELECTRODE_DB = {
  Mg: {
    id: 'Mg',
    symbol: 'Mg',
    name: 'Magnesium',
    ion: 'Mg2+',
    halfRxn: 'Mg2+ + 2e- -> Mg',
    oxRxn: 'Mg -> Mg2+ + 2e-',
    E0: -2.36,
    n: 2,
    metalTone: 'labelMuted',
    solTone: 's7',
  },
  Zn: {
    id: 'Zn',
    symbol: 'Zn',
    name: 'Zinc',
    ion: 'Zn2+',
    halfRxn: 'Zn2+ + 2e- -> Zn',
    oxRxn: 'Zn -> Zn2+ + 2e-',
    E0: -0.76,
    n: 2,
    metalTone: 'stroke',
    solTone: 's1',
  },
  Fe: {
    id: 'Fe',
    symbol: 'Fe',
    name: 'Iron',
    ion: 'Fe2+',
    halfRxn: 'Fe2+ + 2e- -> Fe',
    oxRxn: 'Fe -> Fe2+ + 2e-',
    E0: -0.44,
    n: 2,
    metalTone: 'waste',
    solTone: 's3',
  },
  Cu: {
    id: 'Cu',
    symbol: 'Cu',
    name: 'Copper',
    ion: 'Cu2+',
    halfRxn: 'Cu2+ + 2e- -> Cu',
    oxRxn: 'Cu -> Cu2+ + 2e-',
    E0: 0.34,
    n: 2,
    metalTone: 's8',
    solTone: 'water',
  },
  Ag: {
    id: 'Ag',
    symbol: 'Ag',
    name: 'Silver',
    ion: 'Ag+',
    halfRxn: 'Ag+ + e- -> Ag',
    oxRxn: 'Ag -> Ag+ + e-',
    E0: 0.80,
    n: 1,
    metalTone: 'label',
    solTone: 's5',
  },
};

export const ELECTRODE_IDS = ['Mg', 'Zn', 'Fe', 'Cu', 'Ag'];

const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
const lcm = (a, b) => Math.abs(a * b) / gcd(a, b);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * Evaluate exact standard potential, Nernst potential, reaction quotient Q,
 * Gibbs free energy, electron/ion flow directions, and Galvanic vs Electrolytic
 * operating regime for Left | Left_ion(cLeft) || Right_ion(cRight) | Right.
 */
export function electroCellSpec(o = {}) {
  const leftId = ELECTRODE_DB[o.left] ? o.left : 'Zn';
  const rightId = ELECTRODE_DB[o.right] ? o.right : 'Cu';
  const left = ELECTRODE_DB[leftId];
  const right = ELECTRODE_DB[rightId];

  const cLeft = clamp(Number(o.cLeft ?? 1.0) || 1.0, 0.001, 10.0);
  const cRight = clamp(Number(o.cRight ?? 1.0) || 1.0, 0.001, 10.0);
  const E_ext = clamp(Number(o.E_ext ?? 0) || 0, 0, 3.5);
  const tempK = clamp(Number(o.tempK ?? 298.15) || 298.15, 250, 380);
  const showExternalSource = o.showExternalSource !== false;

  const n = lcm(left.n, right.n);
  const pLeft = n / left.n;
  const pRight = n / right.n;

  // Standard potential for Left (anode) -> Right (cathode): E0_cell = E0_right - E0_left
  const E0_cell = +(right.E0 - left.E0).toFixed(4);
  const Q = Math.pow(cLeft, pLeft) / Math.pow(cRight, pRight);
  const nernstFactor = (0.0591 * (tempK / 298.15)) / n;
  const E_cell = +(E0_cell - nernstFactor * Math.log10(Q)).toFixed(4);
  const deltaG_kJ = +(-n * 96.485 * E_cell).toFixed(2);

  // Regime determination relative to opposing external voltage E_ext
  let regime;
  let electronDir; // +1 = Left -> Right, -1 = Right -> Left, 0 = none
  let netVoltage;
  let currentMag;

  if (Math.abs(E_ext - E_cell) <= 0.03) {
    regime = 'equilibrium';
    electronDir = 0;
    netVoltage = 0;
    currentMag = 0;
  } else if (E_cell >= 0) {
    if (E_ext < E_cell) {
      regime = 'galvanic';
      electronDir = 1;
      netVoltage = +(E_cell - E_ext).toFixed(3);
      currentMag = clamp(netVoltage / Math.max(0.4, Math.abs(E_cell)), 0.12, 1);
    } else {
      regime = 'electrolytic';
      electronDir = -1;
      netVoltage = +(E_ext - E_cell).toFixed(3);
      currentMag = clamp(netVoltage / 1.2, 0.15, 1);
    }
  } else {
    // Spontaneous reaction naturally drives Right -> Left when E_cell < 0
    if (E_ext === 0) {
      regime = 'galvanic';
      electronDir = -1;
      netVoltage = +Math.abs(E_cell).toFixed(3);
      currentMag = clamp(netVoltage / 1.5, 0.15, 1);
    } else {
      regime = 'electrolytic';
      electronDir = -1;
      netVoltage = +(Math.abs(E_cell) + E_ext).toFixed(3);
      currentMag = clamp(netVoltage / 1.5, 0.15, 1);
    }
  }

  // Salt bridge KCl migration: anions (Cl-) flow toward the oxidizing half-cell (anode),
  // cations (K+) flow toward the reducing half-cell (cathode).
  // electronDir = +1 -> Left is anode (oxidation), Right is cathode (reduction)
  // electronDir = -1 -> Right is anode (oxidation), Left is cathode (reduction)
  const kPlusDir = electronDir;
  const clMinusDir = -electronDir;

  const leftRole = electronDir === 0 ? 'Equilibrium' : electronDir > 0 ? 'Anode (-)' : 'Cathode (-)';
  const rightRole = electronDir === 0 ? 'Equilibrium' : electronDir > 0 ? 'Cathode (+)' : 'Anode (+)';
  const leftProcess = electronDir === 0
    ? 'No net reaction'
    : electronDir > 0
      ? `Oxidation: ${left.oxRxn}`
      : `Reduction: ${left.halfRxn}`;
  const rightProcess = electronDir === 0
    ? 'No net reaction'
    : electronDir > 0
      ? `Reduction: ${right.halfRxn}`
      : `Oxidation: ${right.oxRxn}`;

  const leftWear = electronDir === 0 ? 0 : electronDir > 0 ? -1 : 1; // -1 corrodes, +1 plates
  const rightWear = -leftWear;

  const fmtC = (v) => (v >= 1 ? v.toFixed(2) : v >= 0.1 ? v.toFixed(2) : v.toFixed(3));
  const cellNotation = `${left.symbol}(s) | ${left.ion}(${fmtC(cLeft)} M) || ${right.ion}(${fmtC(cRight)} M) | ${right.symbol}(s)`;

  return {
    left,
    right,
    cLeft,
    cRight,
    n,
    pLeft,
    pRight,
    Q: +Q.toFixed(5),
    tempK,
    E0_cell,
    E_cell,
    E_ext,
    netVoltage,
    deltaG_kJ,
    regime,
    electronDir,
    currentMag,
    kPlusDir,
    clMinusDir,
    leftRole,
    rightRole,
    leftProcess,
    rightProcess,
    leftWear,
    rightWear,
    showExternalSource,
    cellNotation,
    isMaxPair: leftId === 'Mg' && rightId === 'Ag',
    bestPair: { left: 'Mg', right: 'Ag', E0: 3.16 },
  };
}
