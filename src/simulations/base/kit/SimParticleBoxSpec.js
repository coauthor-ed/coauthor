/**
 * SimParticleBoxSpec.js - pure deterministic 2D particle engine (mulberry32,
 * fixed-dt step for resume safety). Zero DOM imports; zero hardcoded hex/rgb.
 *
 * Refactors SPM crossing & particle dynamics from DiffusionScene.js /
 * OsmosisScene.js / ParticleWindowScene.js into 6 unified STEM presets:
 *   - 'ideal-gas'     : movable piston (V), thermostat (T), PV=nRT pressure & Maxwell-Boltzmann bins
 *   - 'osmosis'       : central SPM (water passes, solute blocked), osmotic head & RO back-pressure
 *   - 'drude-lattice' : positive metal ion cores + free electrons drifting under E-field
 *   - 'pn-junction'   : p-type holes + n-type electrons + depletion width vs forward/reverse bias V
 *   - 'mag-domains'   : Weiss magnetic domains aligning with external B-field
 *   - 'micelle'       : amphiphilic soap monomers self-assembling around grease above CMC
 *
 * ASCII-only JS.
 */

const TAU = Math.PI * 2;
const r2 = (v) => Math.round(v * 100) / 100;

export function mulberry32(seed = 1337) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function particleBoxSpec(cfg = {}) {
  const preset = cfg.preset ?? 'ideal-gas';
  const seed = cfg.seed ?? 42;
  const rng = mulberry32(seed);

  const state = {
    preset,
    seed,
    time: 0,
    // Shared normalized box [0..1] x [0..1]
    volumeFrac: Math.max(0.32, Math.min(1.0, Number(cfg.volumeFrac ?? 0.88))),
    tempK: Math.max(150, Math.min(600, Number(cfg.tempK ?? 300))),
    backPressureAtm: Math.max(0, Math.min(4.0, Number(cfg.backPressureAtm ?? 0))),
    osmoticPiAtm: Number(cfg.osmoticPiAtm ?? 2.0),
    eField: Number(cfg.eField ?? 1.2),
    biasV: Math.max(-1.6, Math.min(1.2, Number(cfg.biasV ?? -1.0))),
    bField: Math.max(-1, Math.min(1, Number(cfg.bField ?? 0.2))),
    aboveCmc: Boolean(cfg.aboveCmc ?? true),
    wallHits: 0,
    particles: [],
    domains: [],
    readouts: {},
  };

  if (preset === 'ideal-gas') {
    const count = cfg.count ?? 36;
    const vScale = Math.sqrt(state.tempK / 300) * 0.42;
    for (let i = 0; i < count; i++) {
      // Box-Muller approximate Maxwell-Boltzmann 2D speed spread
      const u1 = Math.max(1e-4, rng()), u2 = rng();
      const mag = Math.sqrt(-2 * Math.log(u1)) * 0.65 * vScale;
      const ang = u2 * TAU;
      state.particles.push({
        kind: 'gas',
        x: 0.05 + rng() * (state.volumeFrac - 0.1),
        y: 0.08 + rng() * 0.84,
        vx: Math.cos(ang) * mag,
        vy: Math.sin(ang) * mag,
        r: 0.016,
      });
    }
  } else if (preset === 'osmosis') {
    const nWaterL = cfg.waterLeft ?? 28;
    const nWaterR = cfg.waterRight ?? 18;
    const nSoluteR = cfg.soluteRight ?? 12;
    for (let i = 0; i < nWaterL; i++) {
      const a = rng() * TAU;
      state.particles.push({ kind: 'water', x: 0.06 + rng() * 0.39, y: 0.08 + rng() * 0.84, vx: Math.cos(a) * 0.26, vy: Math.sin(a) * 0.26, r: 0.013 });
    }
    for (let i = 0; i < nWaterR; i++) {
      const a = rng() * TAU;
      state.particles.push({ kind: 'water', x: 0.55 + rng() * 0.39, y: 0.08 + rng() * 0.84, vx: Math.cos(a) * 0.26, vy: Math.sin(a) * 0.26, r: 0.013 });
    }
    for (let i = 0; i < nSoluteR; i++) {
      const a = rng() * TAU;
      state.particles.push({ kind: 'solute', x: 0.57 + rng() * 0.35, y: 0.12 + rng() * 0.76, vx: Math.cos(a) * 0.09, vy: Math.sin(a) * 0.09, r: 0.029 });
    }
  } else if (preset === 'drude-lattice') {
    // 4x3 positive ion cores + 22 drifting electrons
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 5; col++) {
        state.particles.push({
          kind: 'ion',
          x: 0.12 + col * 0.19,
          y: 0.22 + row * 0.28,
          vx: 0, vy: 0, r: 0.032,
          phase: rng() * TAU,
        });
      }
    }
    for (let i = 0; i < 24; i++) {
      const a = rng() * TAU;
      state.particles.push({ kind: 'electron', x: 0.05 + rng() * 0.9, y: 0.08 + rng() * 0.84, vx: Math.cos(a) * 0.32, vy: Math.sin(a) * 0.32, r: 0.013 });
    }
  } else if (preset === 'pn-junction') {
    for (let i = 0; i < 16; i++) {
      const a = rng() * TAU;
      state.particles.push({ kind: 'hole', x: 0.06 + rng() * 0.34, y: 0.1 + rng() * 0.8, vx: Math.cos(a) * 0.18, vy: Math.sin(a) * 0.18, r: 0.017 });
    }
    for (let i = 0; i < 16; i++) {
      const a = rng() * TAU;
      state.particles.push({ kind: 'electron', x: 0.6 + rng() * 0.34, y: 0.1 + rng() * 0.8, vx: Math.cos(a) * 0.18, vy: Math.sin(a) * 0.18, r: 0.015 });
    }
  } else if (preset === 'mag-domains') {
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4; col++) {
        state.domains.push({
          x: 0.14 + col * 0.24,
          y: 0.2 + row * 0.3,
          baseAng: (rng() - 0.5) * TAU,
          ang: 0,
        });
      }
    }
  } else if (preset === 'micelle') {
    for (let i = 0; i < 18; i++) {
      state.particles.push({
        kind: 'surfactant',
        ang: (i / 18) * TAU,
        x: 0.12 + rng() * 0.76,
        y: 0.14 + rng() * 0.72,
        vx: (rng() - 0.5) * 0.14,
        vy: (rng() - 0.5) * 0.14,
        r: 0.018,
      });
    }
  }

  updateReadouts(state);
  return state;
}

export function speedHistogram(state, bins = 8) {
  const counts = Array.from({ length: bins }, () => 0);
  const maxSpd = 1.15;
  for (const p of state.particles) {
    if (p.kind !== 'gas') continue;
    const spd = Math.hypot(p.vx, p.vy);
    const idx = Math.min(bins - 1, Math.floor((spd / maxSpd) * bins));
    counts[idx] += 1;
  }
  return counts;
}

export function updateReadouts(state) {
  if (state.preset === 'ideal-gas') {
    // Normalized PV = nRT with baseline P = 1.0 atm at V = 1.0, T = 300 K
    const pressureAtm = r2((state.tempK / 300) / Math.max(0.25, state.volumeFrac));
    const vRms = Math.round(Math.sqrt((3 * 8.314 * state.tempK) / 0.028));
    state.readouts = {
      pressureAtm,
      volumePct: Math.round(state.volumeFrac * 100),
      tempK: Math.round(state.tempK),
      vRmsMs: vRms,
    };
  } else if (state.preset === 'osmosis') {
    const netPressure = r2(state.backPressureAtm - state.osmoticPiAtm);
    const mode = netPressure > 0.05 ? 'Reverse Osmosis (RO)' : netPressure < -0.05 ? 'Forward Osmosis' : 'Osmotic Equilibrium';
    let waterL = 0, waterR = 0;
    for (const p of state.particles) {
      if (p.kind !== 'water') continue;
      if (p.x < 0.5) waterL++; else waterR++;
    }
    state.readouts = {
      mode,
      osmoticPiAtm: state.osmoticPiAtm,
      backPressureAtm: r2(state.backPressureAtm),
      isRO: netPressure > 0.05,
      waterLeft: waterL,
      waterRight: waterR,
    };
  } else if (state.preset === 'drude-lattice') {
    state.readouts = {
      eField: r2(state.eField),
      driftSpeed: r2(Math.abs(state.eField) * 0.42),
    };
  } else if (state.preset === 'pn-junction') {
    // Depletion width shrinks with forward bias V > 0 and widens with reverse bias V < 0
    const barrierV = Math.max(0, r2(0.7 - state.biasV));
    const depletionFrac = r2(Math.max(0.04, Math.min(0.46, 0.18 - state.biasV * 0.16)));
    const conducting = state.biasV >= 0.7;
    const currentMa = conducting ? r2((state.biasV - 0.65) * 48) : 0;
    state.readouts = {
      biasV: r2(state.biasV),
      barrierV,
      depletionFrac,
      conducting,
      currentMa,
      regime: state.biasV > 0.65 ? 'Forward Bias (Conduction)' : state.biasV >= 0 ? 'Below Si Knee (0.7 V)' : 'Reverse Bias (Cut-off)',
    };
  } else if (state.preset === 'mag-domains') {
    const align = r2(Math.abs(state.bField) * 100);
    state.readouts = { bField: r2(state.bField), alignmentPct: align };
  } else if (state.preset === 'micelle') {
    state.readouts = { state: state.aboveCmc ? 'Micelle Formed (> CMC)' : 'Free Monomers (< CMC)' };
  }
}

export function stepParticleBox(state, dtSec = 1 / 60) {
  const dt = Math.max(0, Math.min(0.05, dtSec));
  state.time += dt;
  const rng = mulberry32(state.seed + Math.floor(state.time * 1000));

  if (state.preset === 'ideal-gas') {
    const maxX = Math.max(0.32, state.volumeFrac);
    const targetV = Math.sqrt(state.tempK / 300) * 0.42;
    let sumSq = 0, nGas = 0;
    for (const p of state.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x < p.r) { p.x = p.r; p.vx = Math.abs(p.vx); state.wallHits++; }
      if (p.x > maxX - p.r) { p.x = maxX - p.r; p.vx = -Math.abs(p.vx); state.wallHits++; }
      if (p.y < p.r) { p.y = p.r; p.vy = Math.abs(p.vy); state.wallHits++; }
      if (p.y > 1 - p.r) { p.y = 1 - p.r; p.vy = -Math.abs(p.vy); state.wallHits++; }
      sumSq += p.vx * p.vx + p.vy * p.vy;
      nGas++;
    }
    // Gentle thermostat rescaling so T slider smoothly updates particle speeds
    if (nGas > 0) {
      const curRms = Math.sqrt(sumSq / nGas) || 0.01;
      const scale = 1 + (targetV / curRms - 1) * Math.min(1, dt * 6);
      for (const p of state.particles) { p.vx *= scale; p.vy *= scale; }
    }
  } else if (state.preset === 'osmosis') {
    const netDrift = (state.osmoticPiAtm - state.backPressureAtm) * 0.09; // >0 => water drifts right; <0 => RO left!
    for (const p of state.particles) {
      const prevX = p.x;
      if (p.kind === 'water') p.vx += netDrift * dt;
      // Soft damping
      const spd = Math.hypot(p.vx, p.vy);
      const maxS = p.kind === 'water' ? 0.34 : 0.12;
      if (spd > maxS) { p.vx = (p.vx / spd) * maxS; p.vy = (p.vy / spd) * maxS; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.x < p.r) { p.x = p.r; p.vx = Math.abs(p.vx); }
      if (p.x > 1 - p.r) { p.x = 1 - p.r; p.vx = -Math.abs(p.vx); }
      if (p.y < p.r) { p.y = p.r; p.vy = Math.abs(p.vy); }
      if (p.y > 1 - p.r) { p.y = 1 - p.r; p.vy = -Math.abs(p.vy); }

      // Central semi-permeable membrane at x = 0.5 blocks large solute particles!
      if (p.kind === 'solute' && p.x - p.r < 0.51) {
        p.x = 0.51 + p.r;
        p.vx = Math.abs(p.vx);
      }
      // Slight osmotic bias gate for water crossing x = 0.5
      if (p.kind === 'water' && prevX >= 0.5 && p.x < 0.5 && state.backPressureAtm < state.osmoticPiAtm && rng() < 0.45) {
        p.x = 0.5 + p.r;
        p.vx = Math.abs(p.vx);
      }
    }
  } else if (state.preset === 'drude-lattice') {
    for (const p of state.particles) {
      if (p.kind === 'ion') continue;
      // Electrons drift opposite to +X E-field (toward left), with periodic wrap
      p.vx -= state.eField * 0.48 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x < 0) p.x += 1;
      if (p.x > 1) p.x -= 1;
      if (p.y < p.r) { p.y = p.r; p.vy = Math.abs(p.vy); }
      if (p.y > 1 - p.r) { p.y = 1 - p.r; p.vy = -Math.abs(p.vy); }
      // Scatter off ion cores
      for (const ion of state.particles) {
        if (ion.kind !== 'ion') continue;
        if (Math.hypot(p.x - ion.x, p.y - ion.y) < ion.r + p.r) {
          const a = rng() * TAU;
          p.vx = Math.cos(a) * 0.25;
          p.vy = Math.sin(a) * 0.25;
        }
      }
    }
  } else if (state.preset === 'pn-junction') {
    updateReadouts(state);
    const halfDep = state.readouts.depletionFrac * 0.5;
    const cond = state.readouts.conducting;
    for (const p of state.particles) {
      if (cond) {
        p.vx += (p.kind === 'hole' ? 0.45 : -0.45) * dt;
      }
      const spd = Math.hypot(p.vx, p.vy);
      if (spd > 0.34) { p.vx = (p.vx / spd) * 0.34; p.vy = (p.vy / spd) * 0.34; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.y < p.r) { p.y = p.r; p.vy = Math.abs(p.vy); }
      if (p.y > 1 - p.r) { p.y = 1 - p.r; p.vy = -Math.abs(p.vy); }
      if (cond) {
        if (p.x < 0.02) p.x = 0.98;
        if (p.x > 0.98) p.x = 0.02;
      } else {
        if (p.kind === 'hole') {
          if (p.x < p.r) { p.x = p.r; p.vx = Math.abs(p.vx); }
          if (p.x > 0.5 - halfDep - p.r) { p.x = 0.5 - halfDep - p.r; p.vx = -Math.abs(p.vx); }
        } else {
          if (p.x > 1 - p.r) { p.x = 1 - p.r; p.vx = -Math.abs(p.vx); }
          if (p.x < 0.5 + halfDep + p.r) { p.x = 0.5 + halfDep + p.r; p.vx = Math.abs(p.vx); }
        }
      }
    }
  } else if (state.preset === 'mag-domains') {
    const targetAng = state.bField >= 0 ? 0 : Math.PI;
    const k = Math.abs(state.bField);
    for (const d of state.domains) {
      d.ang = d.baseAng * (1 - k) + targetAng * k;
    }
  } else if (state.preset === 'micelle') {
    const cx = 0.5, cy = 0.5, rad = 0.24;
    for (const p of state.particles) {
      if (state.aboveCmc) {
        const tx = cx + Math.cos(p.ang + state.time * 0.25) * rad;
        const ty = cy + Math.sin(p.ang + state.time * 0.25) * rad;
        p.x += (tx - p.x) * Math.min(1, dt * 4.5);
        p.y += (ty - p.y) * Math.min(1, dt * 4.5);
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x < 0.06 || p.x > 0.94) p.vx *= -1;
        if (p.y < 0.08 || p.y > 0.92) p.vy *= -1;
      }
    }
  }

  updateReadouts(state);
  return state;
}
