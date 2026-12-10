/**
 * SimPathwaySpec.js - pure metabolic & biochemical pathway specification.
 * Computes exact cumulative energy/carbon ledgers at any activeStep 0..steps.length
 * and models enzymatic inhibition bottlenecks (rate-limiting step block).
 *
 * Presets enforce standard textbook stoichiometry:
 *   - Glycolysis (per glucose): net +2 ATP (4 made - 2 spent), +2 NADH, 2 Pyruvate (3C)
 *   - Krebs Cycle (per Acetyl-CoA turn): +1 ATP, +3 NADH, +1 FADH2, +2 CO2
 *   - Calvin Cycle (per 1 glucose = 6 turns): -18 ATP, -12 NADPH, -6 CO2 -> +1 Glucose (6C)
 *
 * Zero DOM imports; ASCII-only JS; zero hardcoded hex/rgb.
 */

export const PATHWAY_PRESETS = {
  glycolysis: {
    id: 'glycolysis',
    title: 'Glycolysis (EMP Pathway)',
    layout: 'ladder',
    compartment: { id: 'cytosol', label: 'Cytosol', kind: 'cytosol' },
    inhibitorLabel: 'PFK Inhibitor (High ATP)',
    inhibitorStep: 2,
    ledgerKeys: ['ATP', 'NADH', 'CO2'],
    nodes: [
      { id: 'glc', label: 'Glucose', carbons: 6, count: 1, tone: 's2', detail: '6-carbon hexose enters cytosol' },
      { id: 'g6p', label: 'Glucose-6-P', carbons: 6, count: 1, tone: 's2', detail: 'Trapped in cell (1 ATP spent)' },
      { id: 'fbp', label: 'Fructose-1,6-BP', carbons: 6, count: 1, tone: 's8', detail: 'Committed step by PFK (2nd ATP spent)' },
      { id: 'g3p', label: '2 x G3P (PGAL)', carbons: 3, count: 2, tone: 's1', detail: '6C cleaved into two 3C trioses' },
      { id: 'bpg', label: '2 x 1,3-BPG', carbons: 3, count: 2, tone: 's3', detail: 'Oxidation yields 2 NADH' },
      { id: 'pyr', label: '2 x Pyruvate', carbons: 3, count: 2, tone: 'good', detail: 'Substrate-level phosphorylation (+4 ATP)' },
    ],
    steps: [
      { from: 'glc', to: 'g6p', enzyme: 'Hexokinase', inputs: [{ sym: 'ATP', n: 1 }], outputs: [], reversible: false },
      { from: 'g6p', to: 'fbp', enzyme: 'PFK-1', inputs: [{ sym: 'ATP', n: 1 }], outputs: [], reversible: false, regulation: { by: 'ATP', kind: '-' } },
      { from: 'fbp', to: 'g3p', enzyme: 'Aldolase', inputs: [], outputs: [], reversible: true },
      { from: 'g3p', to: 'bpg', enzyme: 'G3P Dehydrogenase', inputs: [], outputs: [{ sym: 'NADH', n: 2 }], reversible: true },
      { from: 'bpg', to: 'pyr', enzyme: 'Pyruvate Kinase', inputs: [], outputs: [{ sym: 'ATP', n: 4 }], reversible: false },
    ],
  },

  krebs: {
    id: 'krebs',
    title: 'Krebs (Citric Acid) Cycle',
    layout: 'cycle',
    compartment: { id: 'matrix', label: 'Mitochondrial Matrix', kind: 'mito' },
    inhibitorLabel: 'No O2 (NAD+ depleted)',
    inhibitorStep: 2,
    ledgerKeys: ['ATP', 'NADH', 'FADH2', 'CO2'],
    nodes: [
      { id: 'cit', label: 'Citrate', carbons: 6, count: 1, tone: 's2', detail: 'Acetyl-CoA (2C) + OAA (4C)' },
      { id: 'akg', label: 'alpha-KG', carbons: 5, count: 1, tone: 's8', detail: '1st oxidative decarboxylation' },
      { id: 'scoa', label: 'Succinyl-CoA', carbons: 4, count: 1, tone: 's1', detail: '2nd CO2 released + NADH' },
      { id: 'suc', label: 'Succinate', carbons: 4, count: 1, tone: 's3', detail: 'Substrate-level GTP/ATP made' },
      { id: 'mal', label: 'Malate', carbons: 4, count: 1, tone: 's5', detail: 'FAD reduced to FADH2' },
      { id: 'oaa', label: 'Oxaloacetate', carbons: 4, count: 1, tone: 'good', detail: 'Regenerated to accept Acetyl-CoA' },
    ],
    steps: [
      { from: 'cit', to: 'akg', enzyme: 'Isocitrate DH', inputs: [], outputs: [{ sym: 'CO2', n: 1 }, { sym: 'NADH', n: 1 }], reversible: false },
      { from: 'akg', to: 'scoa', enzyme: 'alpha-KG DH', inputs: [], outputs: [{ sym: 'CO2', n: 1 }, { sym: 'NADH', n: 1 }], reversible: false },
      { from: 'scoa', to: 'suc', enzyme: 'Succinyl-CoA Synthetase', inputs: [], outputs: [{ sym: 'ATP', n: 1 }], reversible: true },
      { from: 'suc', to: 'mal', enzyme: 'Succinate DH', inputs: [], outputs: [{ sym: 'FADH2', n: 1 }], reversible: true },
      { from: 'mal', to: 'oaa', enzyme: 'Malate DH', inputs: [], outputs: [{ sym: 'NADH', n: 1 }], reversible: true },
      { from: 'oaa', to: 'cit', enzyme: 'Citrate Synthase (+2C)', inputs: [], outputs: [], reversible: false },
    ],
  },

  calvin: {
    id: 'calvin',
    title: 'Calvin Cycle (C3, per 1 Glucose)',
    layout: 'cycle',
    compartment: { id: 'stroma', label: 'Chloroplast Stroma', kind: 'chloro' },
    inhibitorLabel: 'Darkness (No ATP/NADPH)',
    inhibitorStep: 1,
    ledgerKeys: ['ATP', 'NADPH', 'CO2', 'Glucose'],
    nodes: [
      { id: 'rubp', label: '6 x RuBP', carbons: 5, count: 6, tone: 's3', detail: 'CO2 acceptor (30C total)' },
      { id: 'pga', label: '12 x 3-PGA', carbons: 3, count: 12, tone: 's2', detail: 'Carboxylation (+6 CO2 -> 36C)' },
      { id: 'g3p', label: '12 x G3P', carbons: 3, count: 12, tone: 's1', detail: 'Reduction (-12 ATP, -12 NADPH)' },
      { id: 'out', label: '10 G3P + 1 Glc', carbons: 6, count: 1, tone: 'good', detail: '2 G3P exit as 1 Glucose (6C)' },
    ],
    steps: [
      { from: 'rubp', to: 'pga', enzyme: 'RuBisCO (+6 CO2)', inputs: [{ sym: 'CO2', n: 6 }], outputs: [], reversible: false },
      { from: 'pga', to: 'g3p', enzyme: 'Reduction', inputs: [{ sym: 'ATP', n: 12 }, { sym: 'NADPH', n: 12 }], outputs: [], reversible: false },
      { from: 'g3p', to: 'out', enzyme: 'Hexose Export', inputs: [], outputs: [{ sym: 'Glucose', n: 1 }], reversible: false },
      { from: 'out', to: 'rubp', enzyme: 'RuBP Regeneration', inputs: [{ sym: 'ATP', n: 6 }], outputs: [], reversible: false },
    ],
  },
};

export function pathwaySpec(cfg = {}) {
  const base = typeof cfg === 'string'
    ? PATHWAY_PRESETS[cfg] ?? PATHWAY_PRESETS.glycolysis
    : (cfg.preset ? { ...PATHWAY_PRESETS[cfg.preset], ...cfg } : cfg);

  const nodes = (base.nodes ?? []).map((n, i) => ({
    id: n.id ?? `n${i}`,
    label: n.label ?? `Node ${i + 1}`,
    carbons: n.carbons ?? null,
    count: n.count ?? 1,
    tone: n.tone ?? `s${(i % 6) + 1}`,
    detail: n.detail ?? '',
    compartment: n.compartment ?? base.compartment?.id ?? null,
  }));

  const steps = (base.steps ?? []).map((st, i) => ({
    index: i,
    from: st.from,
    to: st.to,
    enzyme: st.enzyme ?? '',
    inputs: st.inputs ?? [],
    outputs: st.outputs ?? [],
    reversible: Boolean(st.reversible),
    regulation: st.regulation ?? null,
  }));

  const maxStep = steps.length;
  const requestedStep = Math.max(0, Math.min(maxStep, Math.round(cfg.activeStep ?? base.activeStep ?? 0)));
  const inhibited = Boolean(cfg.inhibited ?? base.inhibited);
  const inhibitorStep = cfg.inhibitorStep ?? base.inhibitorStep ?? 1;
  const effectiveStep = inhibited ? Math.min(requestedStep, inhibitorStep) : requestedStep;
  const blocked = inhibited && requestedStep >= inhibitorStep;

  const ledgerKeys = base.ledgerKeys ?? ['ATP', 'NADH', 'FADH2', 'NADPH', 'CO2'];
  const ledger = {};
  const spent = {};
  const made = {};
  for (const k of ledgerKeys) { ledger[k] = 0; spent[k] = 0; made[k] = 0; }

  for (let i = 0; i < effectiveStep; i++) {
    const st = steps[i];
    for (const inp of st.inputs) {
      if (!(inp.sym in ledger)) { ledger[inp.sym] = 0; spent[inp.sym] = 0; made[inp.sym] = 0; }
      ledger[inp.sym] -= inp.n;
      spent[inp.sym] += inp.n;
    }
    for (const out of st.outputs) {
      if (!(out.sym in ledger)) { ledger[out.sym] = 0; spent[out.sym] = 0; made[out.sym] = 0; }
      ledger[out.sym] += out.n;
      made[out.sym] += out.n;
    }
  }

  const activeNodeIdx = Math.min(nodes.length - 1, effectiveStep);
  const activeNode = nodes[activeNodeIdx] ?? nodes[0] ?? null;
  const totalCarbons = activeNode?.carbons ? activeNode.carbons * (activeNode.count ?? 1) : null;
  const complete = !inhibited && effectiveStep === maxStep;

  return {
    id: base.id ?? 'custom',
    title: base.title ?? 'Metabolic Pathway',
    layout: base.layout ?? 'ladder',
    compartment: base.compartment ?? null,
    inhibitorLabel: base.inhibitorLabel ?? 'Enzyme Inhibitor',
    inhibitorStep,
    inhibited,
    blocked,
    nodes,
    steps,
    activeStep: requestedStep,
    effectiveStep,
    maxStep,
    activeNode,
    totalCarbons,
    ledgerKeys,
    ledger,
    spent,
    made,
    complete,
  };
}
