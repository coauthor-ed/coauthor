/**
 * SimMolBioSpec.js - Pure deterministic molecular biology specifications:
 * - replicationForkSpec: antiparallel 5'->3' DNA synthesis (continuous leading
 *   strand 5'->3' toward fork + discontinuous lagging Okazaki fragments 5'->3'
 *   away from fork + RNA primers + DNA ligase nick sealing)
 * - lacOperonSpec: Boolean + quantitative lac operon regulation (lactose
 *   allolactose inducer detaches LacI repressor; low glucose cAMP-CAP boost)
 * - sangerTraceSpec: deterministic 4-colour ddNTP capillary electropherogram
 *   peaks reading exact DNA sequence + FASTA header
 *
 * Pure ES module, zero DOM/Canvas, zero external deps, 100% ASCII.
 */

export const COMPLEMENT_MAP = Object.freeze({ A: 'T', T: 'A', G: 'C', C: 'G' });

export const DEFAULT_FORK_TEMPLATE = 'TACGCTAGGCATGCTAGCTA';

export const LAC_GENES = Object.freeze([
  { id: 'lacZ', name: 'lacZ', product: 'Beta-galactosidase', role: 'Cleaves lactose' },
  { id: 'lacY', name: 'lacY', product: 'Permease', role: 'Imports lactose' },
  { id: 'lacA', name: 'lacA', product: 'Transacetylase', role: 'Transfers acetyl' },
]);

export const SANGER_PRESETS = Object.freeze({
  brca: {
    id: 'brca',
    label: 'BRCA1 Exon Fragment',
    header: '>BRCA1_Exon2_Read1 | length=16bp | ddNTP_Capillary',
    sequence: 'ATGGATTTATCTGCTC',
  },
  insulin: {
    id: 'insulin',
    label: 'Insulin Signal Peptide',
    header: '>INS_Signal_Read2 | length=16bp | ddNTP_Capillary',
    sequence: 'ATGGCCCTGTGGATGC',
  },
  gfp: {
    id: 'gfp',
    label: 'GFP Chromophore Motif',
    header: '>eGFP_Chromophore | length=16bp | ddNTP_Capillary',
    sequence: 'ACCACCTACGGCAAGC',
  },
});

export function complementBase(base) {
  return COMPLEMENT_MAP[String(base || 'A').toUpperCase()] || 'N';
}

export function complementStrand(seq) {
  const clean = String(seq || '').toUpperCase().replace(/[^ATGC]/g, '');
  let out = '';
  for (let i = 0; i < clean.length; i++) out += complementBase(clean[i]);
  return out;
}

/**
 * Antiparallel DNA Replication Fork specification.
 * Top template runs 3'->5' (left to right) so Leading strand grows 5'->3'
 * continuously toward the fork. Bottom template runs 5'->3' (left to right)
 * so Lagging strand grows 5'->3' in discontinuous Okazaki fragments AWAY
 * from the advancing fork, each initiated by an RNA primer and joined by
 * DNA ligase.
 */
export function replicationForkSpec({
  templateSeq = DEFAULT_FORK_TEMPLATE,
  forkProgress = 0.55,
  ligaseSealed = false,
  fragmentSize = 4,
} = {}) {
  const topTemplate = String(templateSeq || DEFAULT_FORK_TEMPLATE)
    .toUpperCase()
    .replace(/[^ATGC]/g, '') || DEFAULT_FORK_TEMPLATE;
  const totalBp = topTemplate.length;
  const bottomTemplate = complementStrand(topTemplate);
  const clampedProg = Math.max(0.15, Math.min(1, Number(forkProgress) || 0));
  const unzippedBp = Math.max(2, Math.min(totalBp, Math.round(clampedProg * totalBp)));

  // Leading strand: synthesized 5'->3' continuously from index 0 up to unzippedBp - 1
  const leadingSeq = complementStrand(topTemplate.slice(0, unzippedBp));

  // Lagging strand: synthesized 5'->3' AWAY from the fork (right-to-left on screen)
  // in discrete Okazaki chunks of size fragmentSize.
  const fSize = Math.max(3, Math.min(6, Math.round(fragmentSize)));
  const okazakiFragments = [];
  for (let start = 0; start < unzippedBp; start += fSize) {
    const end = Math.min(unzippedBp, start + fSize);
    const len = end - start;
    if (len < 2) continue;
    // Synthesized from end-1 down to start (5' at right near fork -> 3' at left away from fork)
    const fragSlice = topTemplate.slice(start, end);
    const primerLen = Math.min(2, len);
    const isOldest = start === 0;
    const isSealedRight = Boolean(ligaseSealed) && end < unzippedBp;
    okazakiFragments.push({
      id: `OK-${okazakiFragments.length + 1}`,
      startIdx: start,
      endIdx: end - 1,
      lengthBp: len,
      seq: fragSlice,
      primerLen,
      polarity: "5'->3'",
      direction: 'away-from-fork',
      oldest: isOldest,
      sealedRight: isSealedRight,
    });
  }

  const nickCount = Math.max(0, okazakiFragments.length - 1);
  const unsealedNicks = ligaseSealed ? 0 : nickCount;
  const fullySealed = Boolean(ligaseSealed) && okazakiFragments.length >= 2 && unzippedBp >= totalBp - 2;

  return {
    kind: 'replication-fork',
    topTemplate,
    bottomTemplate,
    totalBp,
    unzippedBp,
    forkProgress: clampedProg,
    helicasePos: unzippedBp / totalBp,
    leading: {
      seq: leadingSeq,
      polarity: "5'->3'",
      direction: 'toward-fork',
      continuous: true,
    },
    okazakiFragments,
    primerCount: okazakiFragments.length,
    ligaseSealed: Boolean(ligaseSealed),
    nickCount,
    unsealedNicks,
    fullySealed,
    summary: fullySealed
      ? 'Replication complete: leading continuous + Okazaki fragments sealed by DNA ligase'
      : `Unzipped ${unzippedBp}/${totalBp} bp | ${okazakiFragments.length} Okazaki fragments (${unsealedNicks} nicks)`,
  };
}

/**
 * E. coli lac Operon Boolean + Quantitative Regulation specification.
 * - Lactose absent -> LacI repressor binds Operator (O) -> RNA Pol blocked (OFF).
 * - Lactose present + High glucose -> Repressor detached (allolactose bound),
 *   low cAMP -> basal transcription (~25%).
 * - Lactose present + Low glucose -> Repressor detached AND cAMP-CAP complex
 *   docked at CAP site -> maximal transcription (100%) of lacZ, lacY, lacA!
 */
export function lacOperonSpec({
  lactose = false,
  glucose = 'high',
} = {}) {
  const hasLactose = Boolean(lactose);
  const lowGlucose = String(glucose).toLowerCase() === 'low';
  const repressorBound = !hasLactose;
  const capBound = lowGlucose;
  const rnaPolActive = !repressorBound;
  const transcriptionRate = !rnaPolActive ? 0 : capBound ? 1.0 : 0.25;
  const mrnaGenes = rnaPolActive ? LAC_GENES.map((g) => g.id) : [];

  let stateLabel = 'OFF (Repressed)';
  let mechanismNote = 'LacI repressor blocks Operator O; RNA Polymerase cannot transcribe.';
  if (rnaPolActive && capBound) {
    stateLabel = 'MAXIMAL ON (100%)';
    mechanismNote = 'Allolactose detaches LacI AND cAMP-CAP boosts RNA Pol across lacZ-lacY-lacA!';
  } else if (rnaPolActive) {
    stateLabel = 'BASAL ON (25%)';
    mechanismNote = 'LacI detached by lactose, but high glucose keeps cAMP low (weak transcription).';
  }

  return {
    kind: 'lac-operon',
    lactose: hasLactose,
    glucose: lowGlucose ? 'low' : 'high',
    repressorBound,
    inducerBound: hasLactose,
    cAMPActive: lowGlucose,
    capBound,
    rnaPolActive,
    transcriptionRate,
    mrnaGenes,
    genes: LAC_GENES,
    regions: [
      { id: 'lacI', label: 'lacI', role: 'Repressor gene' },
      { id: 'CAP', label: 'CAP', role: 'cAMP-CAP site' },
      { id: 'P', label: 'P', role: 'Promoter' },
      { id: 'O', label: 'O', role: 'Operator' },
      { id: 'lacZ', label: 'lacZ', role: 'Beta-gal' },
      { id: 'lacY', label: 'lacY', role: 'Permease' },
      { id: 'lacA', label: 'lacA', role: 'Transacetylase' },
    ],
    stateLabel,
    mechanismNote,
  };
}

/**
 * Deterministic Sanger ddNTP 4-colour capillary electropherogram specification.
 * Generates smooth Gaussian fluorescent peaks for A, T, G, C channels plus
 * exact base calls, complement strand, GC content, and FASTA header.
 */
export function sangerTraceSpec({
  preset = 'brca',
  sequence = null,
  cursorIndex = 0,
  samplesPerBase = 12,
} = {}) {
  const chosen = SANGER_PRESETS[preset] || SANGER_PRESETS.brca;
  const cleanSeq = String(sequence || chosen.sequence)
    .toUpperCase()
    .replace(/[^ATGC]/g, '') || chosen.sequence;
  const len = cleanSeq.length;
  const idx = Math.max(0, Math.min(len - 1, Math.round(Number(cursorIndex) || 0)));
  const spb = Math.max(6, Math.min(20, Math.round(samplesPerBase)));
  const totalSamples = len * spb;
  const bases = ['A', 'T', 'G', 'C'];

  // Peak descriptors for each nucleotide position
  const peaks = [];
  let gcCount = 0;
  for (let i = 0; i < len; i++) {
    const b = cleanSeq[i];
    if (b === 'G' || b === 'C') gcCount += 1;
    // Deterministic peak height variation (0.78..0.98) for realistic electropherogram feel
    const amp = 0.80 + 0.17 * (0.5 + 0.5 * Math.sin(i * 2.13 + b.charCodeAt(0) * 0.37));
    const u = (i + 0.5) / len;
    peaks.push({
      index: i,
      position: i + 1,
      base: b,
      complement: complementBase(b),
      ddNTP: `dd${b}TP`,
      u,
      amp: Number(amp.toFixed(3)),
      fragmentBp: 24 + i,
    });
  }

  // Generate 4-channel trace arrays sampled across u in [0, 1]
  const sigma = 0.24 / len;
  const channels = { A: [], T: [], G: [], C: [] };
  for (let s = 0; s <= totalSamples; s++) {
    const u = s / totalSamples;
    for (const ch of bases) {
      let y = 0.02 + 0.015 * Math.abs(Math.sin(s * 0.71 + ch.charCodeAt(0)));
      for (let i = 0; i < peaks.length; i++) {
        const pk = peaks[i];
        const du = (u - pk.u) / sigma;
        if (Math.abs(du) > 4.2) continue;
        const g = Math.exp(-0.5 * du * du);
        if (pk.base === ch) y += pk.amp * g;
        else y += 0.045 * g; // subtle cross-talk baseline
      }
      channels[ch].push({ u, y: Math.min(1, Number(y.toFixed(4))) });
    }
  }

  const selected = peaks[idx];
  const fastaHeader = sequence
    ? `>Custom_Sanger_Read | length=${len}bp | ddNTP_Capillary`
    : chosen.header;

  return {
    kind: 'sanger-trace',
    preset: chosen.id,
    label: chosen.label,
    fastaHeader,
    sequence: cleanSeq,
    complement: complementStrand(cleanSeq),
    lengthBp: len,
    gcPercent: Number(((gcCount / len) * 100).toFixed(1)),
    cursorIndex: idx,
    selected,
    peaks,
    channels,
    ddNtpLegend: [
      { base: 'A', label: 'ddATP', tone: 'good' },
      { base: 'T', label: 'ddTTP', tone: 's6' },
      { base: 'G', label: 'ddGTP', tone: 'warning' },
      { base: 'C', label: 'ddCTP', tone: 's1' },
    ],
  };
}
