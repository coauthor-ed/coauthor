/**
 * SimCellDivSpec.js - pure cell division, crossing-over, aberration, and
 * plant life-cycle specification.
 *
 * Guarantees exact mathematical synchronization between drawn chromatids,
 * ploidy label ('2n' / 'n' / 'n+1' / 'n-1'), and DNA content ('2C' / '4C' / 'C')
 * so the readout can never contradict the figure.
 *
 * Zero DOM imports; ASCII-only JS; zero hardcoded hex/rgb.
 */

export const MITOSIS_PHASES = ['G1', 'S', 'P', 'M', 'A', 'T'];
export const MEIOSIS_PHASES = ['G1', 'S', 'P1', 'M1', 'A1', 'T1', 'P2', 'M2', 'A2', 'T2'];

const PHASE_META = {
  G1: { name: 'G1 (Growth)', note: 'Unreplicated chromosomes; cell grows before DNA synthesis.' },
  S:  { name: 'S Phase (DNA Replication)', note: 'DNA doubles (2C -> 4C); chromosome count (2n) stays unchanged!' },
  P:  { name: 'Prophase', note: 'Chromatin condenses into sister chromatids; nuclear envelope breaks down.' },
  M:  { name: 'Metaphase', note: 'All chromosomes align single-file on the metaphase plate.' },
  A:  { name: 'Anaphase', note: 'Centromeres split; sister chromatids move to opposite poles.' },
  T:  { name: 'Telophase & Cytokinesis', note: 'Two genetically identical 2n daughter cells form.' },
  P1: { name: 'Prophase I (Pachytene)', note: 'Homologous pairs synapse (bivalents); crossing-over swaps non-sister tips!' },
  M1: { name: 'Metaphase I', note: 'Bivalent pairs align along the equator (independent assortment).' },
  A1: { name: 'Anaphase I (Reduction)', note: 'Homologous chromosomes separate; centromeres stay INTACT.' },
  T1: { name: 'Telophase I (Dyad)', note: 'Two haploid (n) cells, each still 2C (doubled chromatids).' },
  P2: { name: 'Prophase II', note: 'Spindle reforms in both haploid cells without new DNA synthesis.' },
  M2: { name: 'Metaphase II', note: 'Haploid chromosomes align individually on each equatorial plate.' },
  A2: { name: 'Anaphase II', note: 'Centromeres finally split; sister chromatids separate.' },
  T2: { name: 'Telophase II (Tetrad)', note: 'Four haploid (n, C) gametes formed; recombinant if crossing-over occurred!' },
};

export function cellDivSpec(cfg = {}) {
  const mode = cfg.mode ?? 'meiosis';
  const ploidy2n = cfg.ploidy2n === 6 ? 6 : 4;
  const nPairs = ploidy2n / 2;
  const cellType = cfg.cellType === 'plant' ? 'plant' : 'animal';
  const phases = mode === 'mitosis' ? MITOSIS_PHASES : MEIOSIS_PHASES;
  const rawPhase = cfg.phase ?? (mode === 'mitosis' ? 'P' : 'P1');
  const phase = phases.includes(rawPhase) ? rawPhase : phases[0];
  const phaseIdx = phases.indexOf(phase);
  const aberration = cfg.aberration ?? 'none';

  const coRaw = cfg.crossingOver ?? {};
  const crossingOver = {
    active: Boolean(coRaw.active),
    pair: coRaw.pair ?? 0,
    locusFrac: Math.max(0.3, Math.min(0.85, Number(coRaw.locusFrac ?? 0.62))),
  };
  // Crossing-over becomes visible in chromatids from P1 onward in meiosis
  const hasRecomb = mode !== 'mitosis' && crossingOver.active && phaseIdx >= MEIOSIS_PHASES.indexOf('P1');

  let cellCount = 1;
  let ploidyLabel = `2n = ${ploidy2n}`;
  let dnaLabel = '2C';
  let chromatidsPerCell = ploidy2n;
  let chromosomesPerCell = ploidy2n;
  let daughterPloidies = null;

  if (mode === 'mitosis') {
    if (phase === 'G1') {
      cellCount = 1; ploidyLabel = `2n = ${ploidy2n}`; dnaLabel = '2C';
      chromosomesPerCell = ploidy2n; chromatidsPerCell = ploidy2n;
    } else if (phase === 'S' || phase === 'P' || phase === 'M') {
      cellCount = 1; ploidyLabel = `2n = ${ploidy2n}`; dnaLabel = '4C';
      chromosomesPerCell = ploidy2n; chromatidsPerCell = ploidy2n * 2;
    } else if (phase === 'A') {
      cellCount = 1; ploidyLabel = `2n -> 2n (splitting)`; dnaLabel = '4C';
      chromosomesPerCell = ploidy2n * 2; chromatidsPerCell = ploidy2n * 2;
    } else {
      cellCount = 2; ploidyLabel = `2n = ${ploidy2n} each`; dnaLabel = '2C each';
      chromosomesPerCell = ploidy2n; chromatidsPerCell = ploidy2n;
      daughterPloidies = ['2n', '2n'];
    }
  } else {
    if (phase === 'G1') {
      cellCount = 1; ploidyLabel = `2n = ${ploidy2n}`; dnaLabel = '2C';
      chromosomesPerCell = ploidy2n; chromatidsPerCell = ploidy2n;
    } else if (phase === 'S' || phase === 'P1' || phase === 'M1' || phase === 'A1') {
      cellCount = 1; ploidyLabel = `2n = ${ploidy2n}`; dnaLabel = '4C';
      chromosomesPerCell = ploidy2n; chromatidsPerCell = ploidy2n * 2;
    } else if (phase === 'T1' || phase === 'P2' || phase === 'M2' || phase === 'A2') {
      cellCount = 2;
      if (aberration === 'nondisjunction-m1') {
        ploidyLabel = `n+1 & n-1`;
        daughterPloidies = ['n+1', 'n-1'];
      } else {
        ploidyLabel = `n = ${nPairs} each`;
        daughterPloidies = ['n', 'n'];
      }
      dnaLabel = '2C each';
      chromosomesPerCell = nPairs; chromatidsPerCell = ploidy2n;
    } else {
      cellCount = 4;
      dnaLabel = 'C each';
      chromosomesPerCell = nPairs; chromatidsPerCell = nPairs;
      if (aberration === 'nondisjunction-m1') {
        ploidyLabel = '2x(n+1), 2x(n-1)';
        daughterPloidies = ['n+1', 'n+1', 'n-1', 'n-1'];
      } else if (aberration === 'nondisjunction-m2') {
        ploidyLabel = '2x(n), n+1, n-1';
        daughterPloidies = ['n', 'n', 'n+1', 'n-1'];
      } else {
        ploidyLabel = `n = ${nPairs} each`;
        daughterPloidies = ['n', 'n', 'n', 'n'];
      }
    }
  }

  const meta = PHASE_META[phase] ?? { name: phase, note: '' };
  return {
    mode,
    ploidy2n,
    nPairs,
    cellType,
    phase,
    phaseIdx,
    phases,
    phaseName: meta.name,
    phaseNote: meta.note,
    crossingOver,
    hasRecomb,
    aberration,
    cellCount,
    ploidyLabel,
    dnaLabel,
    chromosomesPerCell,
    chromatidsPerCell,
    daughterPloidies,
  };
}

export function lifeCycleSpec(kind = 'haplo-diplontic') {
  const presets = {
    haplontic: {
      kind: 'haplontic',
      title: 'Haplontic Life Cycle',
      haploidFrac: 0.78,
      examples: 'Volvox, Spirogyra, Chlamydomonas',
      note: 'Dominant free-living gametophyte (n); zygote (2n) undergoes zygotic meiosis immediately.',
    },
    diplontic: {
      kind: 'diplontic',
      title: 'Diplontic Life Cycle',
      haploidFrac: 0.22,
      examples: 'Fucus, Gymnosperms, Angiosperms, Animals',
      note: 'Dominant diploid sporophyte (2n); only gametes are haploid (n).',
    },
    'haplo-diplontic': {
      kind: 'haplo-diplontic',
      title: 'Haplo-Diplontic Life Cycle',
      haploidFrac: 0.5,
      examples: 'Bryophytes, Pteridophytes, Ectocarpus',
      note: 'Both multicellular gametophyte (n) and sporophyte (2n) phases alternate.',
    },
  };
  return presets[kind] ?? presets['haplo-diplontic'];
}
