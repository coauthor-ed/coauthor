/**
 * SimMembraneSpec.js - Pure deterministic membrane transport & bioenergetics specs:
 * - membraneTransportSpec: exact electrochemical/concentration gradient flux for
 *   passive simple diffusion, channel-mediated facilitated diffusion, and
 *   ATP-powered active transport against a concentration gradient
 * - naKPumpSpec: exact 6-state Post-Albers cycle enforcing 3 Na+ OUT / 2 K+ IN /
 *   1 ATP -> ADP + Pi electrogenic stoichiometry (net -1 charge inside per cycle)
 * - atpSynthaseSpec: chemiosmotic proton-motive force (Delta pH across inner
 *   mitochondrial membrane) driving F0-F1 ATP Synthase rotor speed & ATP yield
 *
 * Pure ES module, zero DOM/Canvas, zero external deps, 100% ASCII.
 */

export const TRANSPORT_MODES = Object.freeze({
  simple: {
    id: 'simple',
    label: 'Simple Diffusion',
    solute: 'O2 / CO2 (nonpolar)',
    protein: 'None (through bilayer)',
    requiresAtp: false,
    permeability: 0.45,
  },
  facilitated: {
    id: 'facilitated',
    label: 'Facilitated Channel',
    solute: 'Glucose / Polar Ions',
    protein: 'Transmembrane Channel',
    requiresAtp: false,
    permeability: 0.85,
  },
  active: {
    id: 'active',
    label: 'Active Carrier Pump',
    solute: 'Uphill Solute (Low -> High)',
    protein: 'ATP-Gated Carrier',
    requiresAtp: true,
    permeability: 0.95,
  },
});

export const NAK_CYCLE_STATES = Object.freeze([
  {
    idx: 0,
    code: 'E1-Na',
    title: '1. Bind 3 Na+ (Inside)',
    facing: 'in',
    naBound: 3,
    kBound: 0,
    phosphorylated: false,
    atpSplit: false,
    piReleased: false,
    naExported: 0,
    kImported: 0,
    note: 'E1 state opens to cytoplasm with high affinity for 3 intracellular Na+ ions.',
  },
  {
    idx: 1,
    code: 'E1-P',
    title: '2. Phosphorylate (ATP -> ADP)',
    facing: 'in',
    naBound: 3,
    kBound: 0,
    phosphorylated: true,
    atpSplit: true,
    piReleased: false,
    naExported: 0,
    kImported: 0,
    note: 'ATP hydrolysis transfers Pi to the pump, energizing the conformational change.',
  },
  {
    idx: 2,
    code: 'E2-P-out',
    title: '3. Flip & Release 3 Na+ Out',
    facing: 'out',
    naBound: 0,
    kBound: 0,
    phosphorylated: true,
    atpSplit: true,
    piReleased: false,
    naExported: 3,
    kImported: 0,
    note: 'Pump flips to E2-P facing outside; Na+ affinity drops and 3 Na+ exit!',
  },
  {
    idx: 3,
    code: 'E2-P-K',
    title: '4. Bind 2 K+ (Outside)',
    facing: 'out',
    naBound: 0,
    kBound: 2,
    phosphorylated: true,
    atpSplit: true,
    piReleased: false,
    naExported: 3,
    kImported: 0,
    note: 'Extracellular E2-P pocket binds 2 K+ ions with high affinity.',
  },
  {
    idx: 4,
    code: 'E2-deP',
    title: '5. Dephosphorylate (Release Pi)',
    facing: 'in',
    naBound: 0,
    kBound: 2,
    phosphorylated: false,
    atpSplit: true,
    piReleased: true,
    naExported: 3,
    kImported: 0,
    note: 'K+ binding triggers Pi release, flipping the pump back toward the cytoplasm.',
  },
  {
    idx: 5,
    code: 'E1-done',
    title: '6. Release 2 K+ Inside (Done!)',
    facing: 'in',
    naBound: 0,
    kBound: 0,
    phosphorylated: false,
    atpSplit: true,
    piReleased: true,
    naExported: 3,
    kImported: 2,
    note: '2 K+ enter cytoplasm! Net cycle: 3 Na+ OUT, 2 K+ IN, 1 ATP used (-1 inside).',
  },
]);

/**
 * Membrane transport flux specification across a phospholipid bilayer.
 * Positive flux = inward (Extracellular -> Cytoplasm).
 * Negative flux = outward (Cytoplasm -> Extracellular).
 * For passive modes, flux is strictly downhill proportional to (outerConc - innerConc).
 * For active mode, carrier pumps solute UPHILL from low -> high concentration ONLY when ATP is available.
 */
export function membraneTransportSpec({
  mode = 'simple',
  outerConc = 80,
  innerConc = 20,
  atpAvailable = true,
} = {}) {
  const m = TRANSPORT_MODES[mode] || TRANSPORT_MODES.simple;
  const outC = Math.max(0, Math.min(100, Number(outerConc) || 0));
  const inC = Math.max(0, Math.min(100, Number(innerConc) || 0));
  const deltaC = outC - inC; // >0 means higher outside
  const hasAtp = Boolean(atpAvailable);

  let flux = 0;
  let direction = 'equilibrium';
  let isUphill = false;
  let atpConsumed = 0;
  let statusText = 'Dynamic equilibrium (Delta C = 0)';

  if (m.id === 'active') {
    isUphill = true;
    if (!hasAtp) {
      flux = 0;
      direction = 'blocked';
      statusText = 'Active pump stalled: ATP required to pump against gradient!';
    } else if (outC <= inC) {
      // Pump inward from lower outside -> higher inside
      const drive = Math.max(15, inC - outC + 20);
      flux = Number(((drive / 100) * m.permeability).toFixed(3));
      direction = 'inward';
      atpConsumed = 1;
      statusText = 'ATP hydrolyzed -> uphill inward pumping (Low -> High)!';
    } else {
      // Pump outward from lower inside -> higher outside
      const drive = Math.max(15, outC - inC + 20);
      flux = Number((-(drive / 100) * m.permeability).toFixed(3));
      direction = 'outward';
      atpConsumed = 1;
      statusText = 'ATP hydrolyzed -> uphill outward pumping (Low -> High)!';
    }
  } else {
    // Passive simple or facilitated diffusion: strictly downhill
    if (Math.abs(deltaC) < 2) {
      flux = 0;
      direction = 'equilibrium';
      statusText = 'Equilibrium reached: equal bidirectional crossing (net flux = 0).';
    } else {
      flux = Number(((deltaC / 100) * m.permeability).toFixed(3));
      direction = deltaC > 0 ? 'inward' : 'outward';
      statusText = m.id === 'simple'
        ? `Passive simple diffusion ${direction} down Delta C = ${Math.abs(deltaC)} mM (0 ATP).`
        : `Facilitated channel transport ${direction} down Delta C = ${Math.abs(deltaC)} mM (0 ATP).`;
    }
  }

  return {
    kind: 'membrane-transport',
    mode: m.id,
    label: m.label,
    solute: m.solute,
    protein: m.protein,
    outerConc: outC,
    innerConc: inC,
    deltaC,
    requiresAtp: m.requiresAtp,
    atpAvailable: hasAtp,
    atpConsumed,
    isUphill,
    direction,
    flux,
    speed: Math.min(1, Math.abs(flux)),
    statusText,
  };
}

/**
 * Electrogenic 3 Na+ / 2 K+ ATPase pump cycle specification.
 */
export function naKPumpSpec({ stepIndex = 0 } = {}) {
  const idx = Math.max(0, Math.min(NAK_CYCLE_STATES.length - 1, Math.round(Number(stepIndex) || 0)));
  const state = NAK_CYCLE_STATES[idx];
  const complete = idx === NAK_CYCLE_STATES.length - 1;
  return {
    kind: 'nak-pump',
    stepIndex: idx,
    totalSteps: NAK_CYCLE_STATES.length,
    state,
    states: NAK_CYCLE_STATES,
    complete,
    stoichiometry: {
      naOut: 3,
      kIn: 2,
      atpUsed: 1,
      netChargeDelta: -1,
    },
    summary: state.note,
  };
}

/**
 * Chemiosmotic F0-F1 ATP Synthase rotor specification.
 * IMS (Intermembrane Space) is acidic (lower pH, higher [H+]);
 * Mitochondrial Matrix is alkaline (higher pH, lower [H+]).
 * Delta pH = matrixPh - imsPh drives proton-motive force (PMF) and F0-F1 rotation!
 */
export function atpSynthaseSpec({
  imsPh = 6.8,
  matrixPh = 8.0,
  blocked = false,
} = {}) {
  const pIms = Math.max(5.5, Math.min(8.2, Number(imsPh) || 6.8));
  const pMat = Math.max(6.5, Math.min(8.5, Number(matrixPh) || 8.0));
  const deltaPh = Number(Math.max(0, pMat - pIms).toFixed(2));
  const protonRatio = Number(Math.pow(10, deltaPh).toFixed(1));
  const isBlocked = Boolean(blocked);

  // PMF in mV (approximate: 59 mV * Delta pH + electrical Delta Psi contribution when gradient exists)
  const pmfMv = deltaPh <= 0.01 ? 0 : Math.round(59 * deltaPh + Math.min(140, deltaPh * 95));
  const flowing = !isBlocked && deltaPh >= 0.1;
  const rotorRpm = flowing ? Math.round(deltaPh * 2600) : 0;
  // ~3.3 H+ per ATP -> 3 ATP per full 360-deg revolution
  const atpPerSec = flowing ? Number((rotorRpm / 20).toFixed(1)) : 0;
  const spinSpeed = flowing ? Math.min(2.6, 0.35 + deltaPh * 1.15) : 0;

  let statusText = 'No proton gradient (Delta pH = 0): F0-F1 rotor stationary.';
  if (isBlocked) {
    statusText = 'Oligomycin blocks F0 channel: H+ flow halted & ATP synthesis stops!';
  } else if (deltaPh >= 1.2) {
    statusText = `Strong PMF (${pmfMv} mV): rapid H+ flux spins F0-F1 turbine at ${rotorRpm} RPM!`;
  } else if (flowing) {
    statusText = `Protons flow IMS -> Matrix down Delta pH = ${deltaPh}, driving ADP + Pi -> ATP.`;
  }

  return {
    kind: 'atp-synthase',
    imsPh: Number(pIms.toFixed(2)),
    matrixPh: Number(pMat.toFixed(2)),
    deltaPh,
    protonRatio,
    pmfMv,
    blocked: isBlocked,
    flowing,
    rotorRpm,
    spinSpeed,
    atpPerSec,
    hPerAtp: 3,
    statusText,
  };
}
