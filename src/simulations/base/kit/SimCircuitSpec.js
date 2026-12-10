/**
 * SimCircuitSpec - Pure Modified Nodal Analysis (MNA) DC solver, AC series LCR
 * phasor & resonance solver, diode rectifier waveform solver, 220 V domestic
 * parallel wiring + fuse overload solver, and Manhattan wire crossing analyzer.
 *
 * Zero DOM/Canvas; Node-testable. ASCII only.
 */

const TAU = Math.PI * 2;
const r3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
const r4 = (v) => Math.round((Number(v) || 0) * 10000) / 10000;

/** Gaussian elimination with partial pivoting for small dense systems A*x = b. */
export function solveLinearSystem(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    let best = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const v = Math.abs(M[row][col]);
      if (v > best) { best = v; pivot = row; }
    }
    if (best < 1e-12) return new Array(n).fill(0);
    if (pivot !== col) {
      const tmp = M[col];
      M[col] = M[pivot];
      M[pivot] = tmp;
    }
    const diag = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= diag;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const f = M[row][col];
      if (Math.abs(f) < 1e-15) continue;
      for (let j = col; j <= n; j++) M[row][j] -= f * M[col][j];
    }
  }
  return M.map((row) => row[n]);
}

function resistanceOf(comp) {
  const k = comp.kind;
  if (k === 'resistor' || k === 'rheostat' || k === 'bulb') {
    return Math.max(0.05, Number(comp.value ?? 10));
  }
  if (k === 'galvanometer') return Math.max(0.5, Number(comp.value ?? 20));
  if (k === 'ammeter') return Math.max(1e-4, Number(comp.value ?? 0.01));
  if (k === 'voltmeter') return Math.max(1e5, Number(comp.value ?? 1e6));
  if (k === 'switch') return comp.closed === false ? 1e8 : 1e-3;
  if (k === 'fuse') return comp.blown ? 1e8 : 1e-3;
  if (k === 'wire' || k === 'earth') return 1e-3;
  if (k === 'inductor') return Math.max(0.01, Number(comp.rDc ?? 0.05));
  if (k === 'capacitor') return 1e8; // DC steady-state open
  if (k === 'diode' || k === 'led' || k === 'zener') return comp.conducting === false ? 1e7 : Math.max(0.5, Number(comp.value ?? 2));
  return Math.max(0.1, Number(comp.value ?? 10));
}

/**
 * Pure MNA DC circuit solver.
 * Solves node voltages, branch currents (from -> to), voltage drops, power,
 * KCL residuals, and Wheatstone galvanometer balance.
 */
export function solveDcCircuit(nodes = [], components = []) {
  const nodeIds = nodes.map((n) => n.id);
  const gndNode = nodes.find((n) => n.ground)?.id
    || components.find((c) => c.kind === 'cell' || c.kind === 'battery')?.to
    || nodeIds[0];

  const nonGnd = nodeIds.filter((id) => id !== gndNode);
  const idxOf = new Map(nonGnd.map((id, i) => [id, i]));
  const vSources = components.filter((c) => c.kind === 'cell' || c.kind === 'battery' || c.kind === 'ac-source');
  const N = nonGnd.length;
  const M = vSources.length;
  const dim = N + M;

  const A = Array.from({ length: dim }, () => new Array(dim).fill(0));
  const rhs = new Array(dim).fill(0);

  // Small shunt to ground on every node to avoid singular floating subcircuits
  for (let i = 0; i < N; i++) A[i][i] += 1e-11;

  // Stamp resistive branches
  for (const comp of components) {
    if (comp.kind === 'cell' || comp.kind === 'battery' || comp.kind === 'ac-source') continue;
    const R = resistanceOf(comp);
    const G = 1 / R;
    const a = idxOf.get(comp.from);
    const b = idxOf.get(comp.to);
    if (a != null) A[a][a] += G;
    if (b != null) A[b][b] += G;
    if (a != null && b != null) {
      A[a][b] -= G;
      A[b][a] -= G;
    }
  }

  // Stamp ideal voltage sources (V_from - V_to = value; from is '+' terminal, to is '-' terminal)
  vSources.forEach((vs, k) => {
    const row = N + k;
    const a = idxOf.get(vs.from);
    const b = idxOf.get(vs.to);
    if (a != null) { A[a][row] += 1; A[row][a] += 1; }
    if (b != null) { A[b][row] -= 1; A[row][b] -= 1; }
    rhs[row] = Number(vs.value ?? 0);
  });

  const sol = dim > 0 ? solveLinearSystem(A, rhs) : [];
  const rawVoltages = {};
  rawVoltages[gndNode] = 0;
  nonGnd.forEach((id, i) => { rawVoltages[id] = sol[i] ?? 0; });

  const nodeVoltages = {};
  for (const [id, v] of Object.entries(rawVoltages)) nodeVoltages[id] = r4(v);

  const branches = {};
  const rawCurrents = {};
  vSources.forEach((vs, k) => {
    const iSrc = sol[N + k] ?? 0;
    const dv = (rawVoltages[vs.from] ?? 0) - (rawVoltages[vs.to] ?? 0);
    rawCurrents[vs.id] = iSrc;
    branches[vs.id] = {
      id: vs.id,
      kind: vs.kind,
      i: r4(iSrc),
      dv: r4(dv),
      p: r4(Math.abs(dv * iSrc)),
      r: 0,
    };
  });

  for (const comp of components) {
    if (branches[comp.id]) continue;
    const R = resistanceOf(comp);
    const dv = (rawVoltages[comp.from] ?? 0) - (rawVoltages[comp.to] ?? 0);
    const i = dv / R;
    rawCurrents[comp.id] = i;
    branches[comp.id] = {
      id: comp.id,
      kind: comp.kind,
      i: r4(i),
      dv: r4(dv),
      p: r4(i * i * R),
      r: R,
    };
  }

  // Verify KCL at every non-ground node using unrounded branch currents
  let maxKclResidual = 0;
  for (const nid of nonGnd) {
    let sum = 0;
    for (const comp of components) {
      const i = rawCurrents[comp.id] ?? 0;
      if (comp.from === nid) sum += i;
      if (comp.to === nid) sum -= i;
    }
    maxKclResidual = Math.max(maxKclResidual, Math.abs(sum));
  }

  const galv = components.find((c) => c.kind === 'galvanometer');
  const galvI = galv ? branches[galv.id].i : null;
  const bridgeBalanced = galv ? Math.abs(galvI) < 1e-3 : null;

  return {
    groundNode: gndNode,
    nodeVoltages,
    branches,
    maxKclResidual: r4(maxKclResidual),
    kclOk: maxKclResidual < 1e-2,
    galvCurrent: galvI,
    bridgeBalanced,
  };
}

/**
 * Pure AC Series LCR Impedance, Resonance & Phasor Solver.
 * Units: vRms (V), freqHz (Hz), r (Ohm), lMh (mH), cUf (uF).
 */
export function solveAcLcr({ vRms = 220, freqHz = 50, r = 40, lMh = 200, cUf = 50 } = {}) {
  const V = Math.max(0.1, Number(vRms));
  const f = Math.max(1, Number(freqHz));
  const R = Math.max(0.5, Number(r));
  const L = Math.max(1e-6, Number(lMh) * 1e-3);
  const C = Math.max(1e-9, Number(cUf) * 1e-6);

  const omega = TAU * f;
  const xL = omega * L;
  const xC = 1 / (omega * C);
  const xNet = xL - xC;
  const Z = Math.hypot(R, xNet);
  const iRms = V / Z;
  const phiRad = Math.atan2(xNet, R); // positive = inductive (V leads I)
  const phiDeg = (phiRad * 180) / Math.PI;
  const powerFactor = Math.cos(phiRad);
  const avgPower = V * iRms * powerFactor;
  const f0 = 1 / (TAU * Math.sqrt(L * C));
  const qFactor = (1 / R) * Math.sqrt(L / C);
  const isResonant = Math.abs(f - f0) / f0 < 0.03;

  const vR = iRms * R;
  const vL = iRms * xL;
  const vC = iRms * xC;
  const vPeak = V * Math.SQRT2;
  const iPeak = iRms * Math.SQRT2;

  return {
    vRms: r3(V),
    freqHz: r3(f),
    omega: r3(omega),
    r: r3(R),
    lMh: r3(lMh),
    cUf: r3(cUf),
    xL: r3(xL),
    xC: r3(xC),
    xNet: r3(xNet),
    z: r3(Z),
    iRms: r4(iRms),
    phiRad: r4(phiRad),
    phiDeg: r3(phiDeg),
    powerFactor: r4(powerFactor),
    avgPower: r3(avgPower),
    f0: r3(f0),
    qFactor: r3(qFactor),
    isResonant,
    nature: isResonant ? 'resistive (resonant)' : (xNet > 0 ? 'inductive (V leads I)' : 'capacitive (I leads V)'),
    vR: r3(vR),
    vL: r3(vL),
    vC: r3(vC),
    at(tSec) {
      const ang = TAU * 0.5 * tSec; // visual angular rate for smooth animation
      return {
        angleRad: ang,
        vInst: r3(vPeak * Math.sin(ang)),
        iInst: r4(iPeak * Math.sin(ang - phiRad)),
      };
    },
  };
}

/** Pure Diode Rectifier (half-wave / full-wave / bridge) + RC ripple filter solver. */
export function solveRectifier({ kind = 'full-wave', vPeak = 12, freqHz = 50, rLoad = 1000, cFilterUf = 0 } = {}) {
  const Vp = Math.max(1, Number(vPeak));
  const f = Math.max(1, Number(freqHz));
  const R = Math.max(10, Number(rLoad));
  const C = Math.max(0, Number(cFilterUf) * 1e-6);
  const isHalf = kind === 'half-wave';
  const rippleFactor = C > 0
    ? Math.min(0.95, 1 / (Math.max(1, (isHalf ? 1 : 2) * f * R * C * 2)))
    : (isHalf ? 1.21 : 0.482);

  function sampleAt(phaseRad) {
    const s = Math.sin(phaseRad);
    const vIn = Vp * s;
    const rawOut = isHalf ? Math.max(0, vIn) : Math.abs(vIn);
    const vOut = C > 0
      ? Vp * (1 - rippleFactor * 0.5 * (1 - Math.abs(s)))
      : rawOut;
    const activeDiodes = isHalf
      ? (s >= 0 ? ['D1'] : [])
      : (s >= 0 ? ['D1', 'D3'] : ['D2', 'D4']);
    return { vIn: r3(vIn), vOut: r3(vOut), activeDiodes };
  }

  return { kind, vPeak: Vp, freqHz: f, rLoad: R, cFilterUf: Number(cFilterUf) || 0, rippleFactor: r3(rippleFactor), sampleAt };
}

/** Class 10 220 V Domestic Parallel Wiring & Main Fuse Overload Solver. */
export function solveDomestic220v({
  vRms = 220,
  fuseRatingA = 15,
  appliances = [
    { id: 'lamp', name: 'LED Lamp', powerW: 60, on: true },
    { id: 'fan', name: 'Ceiling Fan', powerW: 110, on: true },
    { id: 'iron', name: 'Electric Iron', powerW: 1100, on: true },
    { id: 'geyser', name: 'Water Geyser', powerW: 2200, on: false },
  ],
} = {}) {
  const V = Math.max(100, Number(vRms));
  const rated = Math.max(1, Number(fuseRatingA));
  let totalI = 0;
  let totalW = 0;
  const items = appliances.map((ap) => {
    const on = Boolean(ap.on);
    const p = Math.max(0, Number(ap.powerW) || 0);
    const i = on ? p / V : 0;
    totalI += i;
    totalW += on ? p : 0;
    return { ...ap, on, powerW: p, currentA: r3(i) };
  });
  const fuseTripped = totalI > rated;
  return {
    vRms: V,
    fuseRatingA: rated,
    totalI: r3(totalI),
    totalW: Math.round(totalW),
    fuseTripped,
    effectiveI: fuseTripped ? 0 : r3(totalI),
    loadRatio: r3(totalI / rated),
    appliances: items,
  };
}

/** Detect non-node orthogonal crossings between horizontal and vertical component segments. */
function findGridCrossings(nodes, components) {
  const pos = new Map(nodes.map((n) => [n.id, { gx: n.gx, gy: n.gy }]));
  const segs = [];
  for (const c of components) {
    const a = pos.get(c.from);
    const b = pos.get(c.to);
    if (!a || !b) continue;
    segs.push({ id: c.id, from: c.from, to: c.to, x1: a.gx, y1: a.gy, x2: b.gx, y2: b.gy });
  }
  const crossings = [];
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const s = segs[i];
      const t = segs[j];
      if (s.from === t.from || s.from === t.to || s.to === t.from || s.to === t.to) continue;
      // Horizontal vs Vertical strict interior intersection
      const sHoriz = s.y1 === s.y2 && s.x1 !== s.x2;
      const tVert = t.x1 === t.x2 && t.y1 !== t.y2;
      const sVert = s.x1 === s.x2 && s.y1 !== s.y2;
      const tHoriz = t.y1 === t.y2 && t.x1 !== t.x2;
      if (sHoriz && tVert) {
        const minX = Math.min(s.x1, s.x2), maxX = Math.max(s.x1, s.x2);
        const minY = Math.min(t.y1, t.y2), maxY = Math.max(t.y1, t.y2);
        if (t.x1 > minX && t.x1 < maxX && s.y1 > minY && s.y1 < maxY) {
          crossings.push({ gx: t.x1, gy: s.y1, horizId: s.id, vertId: t.id });
        }
      } else if (sVert && tHoriz) {
        const minX = Math.min(t.x1, t.x2), maxX = Math.max(t.x1, t.x2);
        const minY = Math.min(s.y1, s.y2), maxY = Math.max(s.y1, s.y2);
        if (s.x1 > minX && s.x1 < maxX && t.y1 > minY && t.y1 < maxY) {
          crossings.push({ gx: s.x1, gy: t.y1, horizId: t.id, vertId: s.id });
        }
      }
    }
  }
  return crossings;
}

/**
 * Main circuit specification factory covering DC, AC-phasor, Rectifier, and Domestic-220V modes.
 */
export function circuitSpec(cfg = {}) {
  const mode = cfg.mode || 'dc';
  const grid = Array.isArray(cfg.grid) && cfg.grid.length === 2 ? cfg.grid : [4, 3];
  const nodes = Array.isArray(cfg.nodes) ? cfg.nodes : [];
  const components = Array.isArray(cfg.components) ? cfg.components : [];

  const dc = nodes.length && components.length ? solveDcCircuit(nodes, components) : null;
  const ac = mode === 'ac-phasor' || cfg.ac ? solveAcLcr(cfg.ac || {}) : null;
  const rectifier = mode === 'rectifier' || cfg.rectifier ? solveRectifier(cfg.rectifier || {}) : null;
  const domestic = mode === 'domestic-220v' || cfg.domestic ? solveDomestic220v(cfg.domestic || {}) : null;
  const crossings = findGridCrossings(nodes, components);

  // Count node degrees so renderer draws filled junction dots where degree >= 3
  const degree = {};
  for (const c of components) {
    degree[c.from] = (degree[c.from] || 0) + 1;
    degree[c.to] = (degree[c.to] || 0) + 1;
  }

  return {
    mode,
    grid,
    nodes,
    components,
    degree,
    crossings,
    dc,
    ac,
    rectifier,
    domestic,
  };
}
