/**
 * SimBiotechSpec.js - pure biotechnology & molecular genetics specifications:
 *   - plasmidSpec(): circular & linear DNA vector maps (pBR322, pUC19, linear)
 *   - digestSpec(): restriction digest calculator enforcing circular (n sites -> n
 *     fragments) vs linear (n sites -> n + 1 fragments), sticky ends & insertional
 *     inactivation detection
 *   - gelSpec(): log-linear agarose / SDS-PAGE migration + Southern/Northern/Western blot metadata
 *   - pcrSpec(): thermal cycler (94 C -> 55 C -> 72 C), 2^n copy counter & RT-qPCR Ct curve
 *
 * Zero DOM imports; ASCII-only JS; zero hardcoded hex/rgb.
 */

export const ENZYME_DB = {
  EcoRI:   { name: 'EcoRI',   seq: "5'-G|AATTC-3'", overhang: "5'-AATT (sticky)", kind: 'sticky' },
  BamHI:   { name: 'BamHI',   seq: "5'-G|GATCC-3'", overhang: "5'-GATC (sticky)", kind: 'sticky' },
  HindIII: { name: 'HindIII', seq: "5'-A|AGCTT-3'", overhang: "5'-AGCT (sticky)", kind: 'sticky' },
  SalI:    { name: 'SalI',    seq: "5'-G|TCGAC-3'", overhang: "5'-TCGA (sticky)", kind: 'sticky' },
  PstI:    { name: 'PstI',    seq: "5'-CTGCA|G-3'", overhang: "3'-TGCA (sticky)", kind: 'sticky' },
  SmaI:    { name: 'SmaI',    seq: "5'-CCC|GGG-3'", overhang: 'Blunt end', kind: 'blunt' },
};

export const PLASMID_PRESETS = {
  pBR322: {
    name: 'pBR322',
    sizeBp: 4361,
    circular: true,
    features: [
      { label: 'tetR', start: 86, end: 1276, kind: 'marker', tone: 's6' },
      { label: 'rop', start: 1915, end: 2106, kind: 'gene', tone: 's5' },
      { label: 'ori', start: 2534, end: 3122, kind: 'ori', tone: 's2' },
      { label: 'ampR', start: 3293, end: 4153, kind: 'marker', tone: 's3' },
    ],
    sites: [
      { enzyme: 'EcoRI', bp: 0 },
      { enzyme: 'BamHI', bp: 375 },
      { enzyme: 'SalI', bp: 651 },
      { enzyme: 'PstI', bp: 3607 },
    ],
  },
  pUC19: {
    name: 'pUC19',
    sizeBp: 2686,
    circular: true,
    features: [
      { label: 'lacZ MCS', start: 150, end: 640, kind: 'mcs', tone: 's1' },
      { label: 'ori', start: 860, end: 1480, kind: 'ori', tone: 's2' },
      { label: 'ampR', start: 1620, end: 2480, kind: 'marker', tone: 's3' },
    ],
    sites: [
      { enzyme: 'EcoRI', bp: 396 },
      { enzyme: 'BamHI', bp: 417 },
      { enzyme: 'HindIII', bp: 447 },
      { enzyme: 'PstI', bp: 1800 },
    ],
  },
};

export function plasmidSpec(cfg = {}) {
  const base = typeof cfg === 'string'
    ? PLASMID_PRESETS[cfg] ?? PLASMID_PRESETS.pBR322
    : (cfg.preset ? { ...PLASMID_PRESETS[cfg.preset], ...cfg } : { ...PLASMID_PRESETS.pBR322, ...cfg });
  return {
    name: base.name ?? 'Plasmid',
    sizeBp: Math.max(200, Math.round(base.sizeBp ?? 4361)),
    circular: base.circular !== false,
    features: (base.features ?? []).map((f) => ({ ...f })),
    sites: (base.sites ?? []).map((s) => ({ ...s })),
  };
}

/**
 * Restriction digest calculator:
 *   Circular DNA with n cut sites -> n fragments (sum = sizeBp)
 *   Linear DNA with n cut sites   -> n + 1 fragments (sum = sizeBp)
 *   0 cut sites                   -> [sizeBp] (1 uncut band)
 */
export function digestSpec(vector, activeEnzymes = []) {
  const activeSet = new Set(activeEnzymes);
  const cuts = vector.sites
    .filter((s) => activeSet.has(s.enzyme))
    .map((s) => ({ ...s, bp: ((s.bp % vector.sizeBp) + vector.sizeBp) % vector.sizeBp }))
    .sort((a, b) => a.bp - b.bp);

  // Deduplicate exact same cut coordinate
  const uniqueCuts = [];
  for (const c of cuts) {
    if (!uniqueCuts.length || uniqueCuts[uniqueCuts.length - 1].bp !== c.bp) uniqueCuts.push(c);
  }

  let fragmentsBp;
  if (uniqueCuts.length === 0) {
    fragmentsBp = [vector.sizeBp];
  } else if (vector.circular) {
    fragmentsBp = [];
    for (let i = 0; i < uniqueCuts.length; i++) {
      const cur = uniqueCuts[i].bp;
      const next = i + 1 < uniqueCuts.length ? uniqueCuts[i + 1].bp : uniqueCuts[0].bp + vector.sizeBp;
      fragmentsBp.push(next - cur);
    }
  } else {
    // Linear DNA: cut at bp=0 is nudged inside (e.g. 250 bp) if caller flips circular preset to linear
    const linPts = uniqueCuts.map((c) => (c.bp === 0 ? Math.min(250, Math.round(vector.sizeBp * 0.06)) : c.bp)).sort((a, b) => a - b);
    fragmentsBp = [];
    let prev = 0;
    for (const p of linPts) {
      if (p > prev && p < vector.sizeBp) {
        fragmentsBp.push(p - prev);
        prev = p;
      }
    }
    fragmentsBp.push(vector.sizeBp - prev);
  }

  // Sort fragments descending (largest near top of gel)
  fragmentsBp.sort((a, b) => b - a);

  // Detect insertional inactivation (cut inside a marker gene)
  const disrupted = [];
  for (const cut of uniqueCuts) {
    for (const feat of vector.features) {
      if (feat.kind === 'marker' && cut.bp >= feat.start && cut.bp <= feat.end) {
        disrupted.push({ enzyme: cut.enzyme, marker: feat.label });
      }
    }
  }

  const stickyEnds = [...activeSet]
    .map((name) => ENZYME_DB[name])
    .filter(Boolean);

  return {
    circular: vector.circular,
    cutCount: uniqueCuts.length,
    fragmentCount: fragmentsBp.length,
    expectedRule: uniqueCuts.length === 0
      ? 'Uncut (1 band)'
      : vector.circular
        ? `Circular: ${uniqueCuts.length} cuts -> ${uniqueCuts.length} fragments (n)`
        : `Linear: ${uniqueCuts.length} cuts -> ${uniqueCuts.length + 1} fragments (n + 1)`,
    fragmentsBp,
    cuts: uniqueCuts,
    disrupted,
    stickyEnds,
  };
}

export const BLOT_META = {
  southern: {
    kind: 'southern', title: 'Southern Blot', target: 'DNA fragments',
    gel: 'Agarose gel', membrane: 'Nylon / Nitrocellulose', probe: 'Labelled ssDNA probe',
    use: 'DNA fingerprinting (VNTR) & gene copy detection',
  },
  northern: {
    kind: 'northern', title: 'Northern Blot', target: 'mRNA transcripts',
    gel: 'Denaturing agarose gel', membrane: 'Nylon membrane', probe: 'Labelled cDNA / RNA probe',
    use: 'Gene expression & transcript size measurement',
  },
  western: {
    kind: 'western', title: 'Western Blot', target: 'Proteins (kDa)',
    gel: 'SDS-PAGE gel', membrane: 'PVDF / Nitrocellulose', probe: 'Primary + HRP Secondary Antibody',
    use: 'Specific protein & HIV/ELISA confirmation',
  },
};

export function gelSpec(cfg = {}) {
  const voltageV = Math.max(40, Math.min(180, Number(cfg.voltageV ?? 100)));
  const timeMin = Math.max(10, Math.min(90, Number(cfg.timeMin ?? 45)));
  const runScale = Math.min(1.2, (voltageV / 100) * (timeMin / 45));
  const minLog = Math.log10(200);   // 2.30
  const maxLog = Math.log10(10000); // 4.00

  const migrateFrac = (bp) => {
    const lg = Math.log10(Math.max(150, Math.min(12000, bp)));
    // Smaller bp -> higher migration fraction toward (+) anode!
    const raw = (maxLog - lg) / (maxLog - minLog);
    const scaled = 0.1 + raw * 0.78 * runScale;
    return Math.round(Math.max(0.08, Math.min(0.92, scaled)) * 1000) / 1000;
  };

  const lanes = (cfg.lanes ?? []).map((lane) => ({
    label: lane.label ?? 'Lane',
    ladder: Boolean(lane.ladder),
    target: Boolean(lane.target),
    bands: (lane.bandsBp ?? []).map((bp) => ({ bp, yFrac: migrateFrac(bp) })),
  }));

  return {
    voltageV,
    timeMin,
    lanes,
    blot: cfg.blotKind ? (BLOT_META[cfg.blotKind] ?? BLOT_META.southern) : null,
  };
}

export function pcrSpec(cfg = {}) {
  const cycles = Math.max(0, Math.min(35, Math.round(cfg.cycles ?? 1)));
  const templateCopies = Math.max(1, Math.round(cfg.templateCopies ?? 1));
  const thresholdCopies = Math.max(16, Math.round(cfg.thresholdCopies ?? 1024));
  const copies = templateCopies * Math.pow(2, cycles);
  const ctCycle = Math.max(1, Math.ceil(Math.log2(thresholdCopies / templateCopies)));
  const crossedCt = cycles >= ctCycle;

  const curve = [];
  for (let n = 0; n <= 35; n++) {
    // Log10 normalized fluorescence with plateau around 10^9 copies
    const raw = templateCopies * Math.pow(2, n);
    const sat = raw / (1 + raw / 1e8);
    curve.push({ cycle: n, copies: raw, fluor: Math.round(Math.log10(1 + sat) * 100) / 100 });
  }

  return {
    cycles,
    templateCopies,
    thresholdCopies,
    copies,
    ctCycle,
    crossedCt,
    stages: [
      { name: 'Denaturation', tempC: 94, note: 'dsDNA melts to ssDNA' },
      { name: 'Annealing', tempC: 55, note: 'Primers bind 3\' ends' },
      { name: 'Extension (Taq)', tempC: 72, note: '5\'->3\' synthesis doubles DNA' },
    ],
    curve,
  };
}
