/**
 * SimGeneticsSpec.js - Pure deterministic Mendelian & Molecular Genetics specs:
 * - punnettSpec: exact 2x2 monohybrid (3:1 complete / 1:2:1 incomplete dominance)
 *   & 4x4 dihybrid (9:3:3:1 independent assortment) Punnett solver with exact
 *   genotype & phenotype counts/ratios
 * - linkageMapSpec: 3-point chromosome linkage map (1% RF = 1 cM) ordering
 *   genes A-B-C from pairwise recombination frequencies + Parental vs Recombinant %
 * - pedigreeSpec: 3-generation pedigree presets + exact Mendelian hypothesis
 *   validator (autosomal-recessive, autosomal-dominant, x-linked-recessive)
 *   with exact violating family edges & deduced genotypes
 *
 * Pure ES module, zero DOM/Canvas, zero external deps, 100% ASCII.
 */

function canonicalPair(a, b) {
  const aUp = a === a.toUpperCase();
  const bUp = b === b.toUpperCase();
  if (aUp && !bUp) return a + b;
  if (!aUp && bUp) return b + a;
  return a <= b ? a + b : b + a;
}

function gcd(a, b) {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x || 1;
}

function simplifyRatio(counts) {
  const vals = counts.filter((v) => v > 0);
  if (!vals.length) return '0';
  const g = vals.reduce((acc, v) => gcd(acc, v), vals[0]);
  return vals.map((v) => v / g).join(':');
}

function monoPhenotype(geno, mode) {
  const a0 = geno[0] || 'r';
  const a1 = geno[1] || 'r';
  const u0 = a0 === a0.toUpperCase();
  const u1 = a1 === a1.toUpperCase();
  if (mode === 'incomplete') {
    if (u0 && u1) return { name: 'Crimson (RR)', short: 'Crimson', tone: 's6', specimen: 'flower-red' };
    if (u0 !== u1) return { name: 'Pink (Rr)', short: 'Pink', tone: 's4', specimen: 'flower-pink' };
    return { name: 'White (rr)', short: 'White', tone: 'muted', specimen: 'flower-white' };
  }
  if (u0 || u1) return { name: 'Round (R_)', short: 'Round', tone: 'good', specimen: 'pea-round-green' };
  return { name: 'Wrinkled (rr)', short: 'Wrinkled', tone: 'warning', specimen: 'pea-wrinkled-amber' };
}

function dihybridPhenotype(geno) {
  const hasR = geno.slice(0, 2).includes('R');
  const hasY = geno.slice(2, 4).includes('Y');
  if (hasR && hasY) return { name: 'Round Yellow', short: 'R_Y_', tone: 'warning', specimen: 'pea-round-yellow' };
  if (hasR && !hasY) return { name: 'Round Green', short: 'R_yy', tone: 'good', specimen: 'pea-round-green' };
  if (!hasR && hasY) return { name: 'Wrinkled Yellow', short: 'rrY_', tone: 's8', specimen: 'pea-wrinkled-yellow' };
  return { name: 'Wrinkled Green', short: 'rryy', tone: 's3', specimen: 'pea-wrinkled-green' };
}

function gametesFor(parent, isDihybrid) {
  if (!isDihybrid) {
    const p = String(parent || 'Rr').padEnd(2, 'r').slice(0, 2);
    return [p[0], p[1]];
  }
  const p = String(parent || 'RrYy').padEnd(4, 'y').slice(0, 4);
  const r = [p[0], p[1]];
  const y = [p[2], p[3]];
  return [r[0] + y[0], r[0] + y[1], r[1] + y[0], r[1] + y[1]];
}

/**
 * Exact 2x2 Monohybrid / Incomplete Dominance & 4x4 Dihybrid Punnett solver.
 */
export function punnettSpec({
  mode = 'monohybrid',
  parent1 = null,
  parent2 = null,
  p1: p1Alias = null,
  p2: p2Alias = null,
} = {}) {
  const isDihybrid = mode === 'dihybrid';
  const p1 = parent1 || p1Alias || (isDihybrid ? 'RrYy' : 'Rr');
  const p2 = parent2 || p2Alias || (isDihybrid ? 'RrYy' : 'Rr');
  const gametes1 = gametesFor(p1, isDihybrid);
  const gametes2 = gametesFor(p2, isDihybrid);

  const genoCounts = {};
  const phenoCounts = {};
  const phenoOrder = [];
  const grid = [];

  for (let r = 0; r < gametes1.length; r++) {
    const row = [];
    for (let c = 0; c < gametes2.length; c++) {
      const g1 = gametes1[r];
      const g2 = gametes2[c];
      const genotype = isDihybrid
        ? canonicalPair(g1[0], g2[0]) + canonicalPair(g1[1], g2[1])
        : canonicalPair(g1[0], g2[0]);
      const ph = isDihybrid ? dihybridPhenotype(genotype) : monoPhenotype(genotype, mode);

      genoCounts[genotype] = (genoCounts[genotype] || 0) + 1;
      if (!phenoCounts[ph.name]) {
        phenoCounts[ph.name] = {
          name: ph.name,
          short: ph.short,
          tone: ph.tone,
          specimen: ph.specimen,
          count: 0,
        };
        phenoOrder.push(ph.name);
      }
      phenoCounts[ph.name].count += 1;

      row.push({
        row: r,
        col: c,
        gamete1: g1,
        gamete2: g2,
        genotype,
        phenotype: ph.name,
        short: ph.short,
        tone: ph.tone,
        specimen: ph.specimen,
      });
    }
    grid.push(row);
  }

  const totalCells = gametes1.length * gametes2.length;
  const phenotypeRatios = phenoOrder.map((k) => ({
    ...phenoCounts[k],
    pct: Number(((phenoCounts[k].count / totalCells) * 100).toFixed(1)),
  }));
  if (isDihybrid) phenotypeRatios.sort((a, b) => b.count - a.count);

  const genotypeRatios = Object.entries(genoCounts).map(([genotype, count]) => ({
    genotype,
    count,
    pct: Number(((count / totalCells) * 100).toFixed(1)),
  }));

  const phenoRatioStr = simplifyRatio(phenotypeRatios.map((p) => p.count));
  const genoRatioStr = simplifyRatio(genotypeRatios.map((g) => g.count));

  let lawNote = 'Mendel Law of Segregation: alleles separate cleanly into gametes.';
  if (mode === 'incomplete') {
    lawNote = 'Incomplete Dominance: heterozygote Rr expresses intermediate Pink (1:2:1 phenotype = genotype ratio!).';
  } else if (isDihybrid) {
    lawNote = 'Mendel Law of Independent Assortment: unlinked R/r and Y/y assort independently -> 9:3:3:1!';
  }

  return {
    kind: 'punnett',
    mode,
    isDihybrid,
    parent1: p1,
    parent2: p2,
    parent1Specimen: (isDihybrid ? dihybridPhenotype(p1) : monoPhenotype(p1, mode)).specimen,
    parent2Specimen: (isDihybrid ? dihybridPhenotype(p2) : monoPhenotype(p2, mode)).specimen,
    gametes1,
    gametes2,
    totalCells,
    grid,
    phenotypeRatios,
    genotypeRatios,
    phenoRatioStr,
    genoRatioStr,
    lawNote,
  };
}

/**
 * 3-point Chromosome Linkage Map specification (1% Recombination = 1 cM).
 * Orders 3 loci (A, B, C) from pairwise recombination frequencies (rfAB, rfBC, rfAC)
 * and computes exact Parental vs Recombinant gamete percentages!
 */
export function linkageMapSpec({
  rfAB = 12,
  rfBC = 18,
  rfAC = null,
  genes = ['A', 'B', 'C'],
} = {}) {
  const g0 = genes[0] || 'A';
  const g1 = genes[1] || 'B';
  const g2 = genes[2] || 'C';
  const ab = Math.max(2, Math.min(50, Math.round(Number(rfAB) || 12)));
  const bc = Math.max(2, Math.min(50, Math.round(Number(rfBC) || 18)));
  const rawAc = rfAC != null ? Math.max(2, Math.min(50, Math.round(Number(rfAC)))) : Math.min(50, ab + bc);

  const pairs = [
    { a: g0, b: g1, d: ab },
    { a: g1, b: g2, d: bc },
    { a: g0, b: g2, d: rawAc },
  ];
  const longest = pairs.reduce((best, p) => (p.d > best.d ? p : best), pairs[0]);
  const allGenes = [g0, g1, g2];
  const middle = allGenes.find((g) => g !== longest.a && g !== longest.b) || g1;
  const distLeft = pairs.find((p) => (p.a === longest.a && p.b === middle) || (p.b === longest.a && p.a === middle))?.d ?? ab;
  const distRight = pairs.find((p) => (p.a === middle && p.b === longest.b) || (p.b === middle && p.a === longest.b))?.d ?? bc;
  const ordered = [
    { gene: longest.a, cM: 0 },
    { gene: middle, cM: distLeft },
    { gene: longest.b, cM: distLeft + distRight },
  ];

  const recombinantPct = ab;
  const parentalPct = 100 - ab;
  let linkageClass = 'Tightly Linked';
  if (ab >= 50) linkageClass = 'Unlinked (Independent Assortment)';
  else if (ab >= 20) linkageClass = 'Moderately Linked';

  return {
    kind: 'linkage-map',
    rfAB: ab,
    rfBC: bc,
    rfAC: rawAc,
    totalMapCm: distLeft + distRight,
    order: ordered,
    orderString: ordered.map((o) => o.gene).join(' - '),
    parentalPct,
    recombinantPct,
    gametes: [
      { label: `${g0}${g1} (Parental)`, code: `${g0}${g1}`, pct: Number((parentalPct / 2).toFixed(1)), type: 'parental' },
      { label: `${g0.toLowerCase()}${g1.toLowerCase()} (Parental)`, code: `${g0.toLowerCase()}${g1.toLowerCase()}`, pct: Number((parentalPct / 2).toFixed(1)), type: 'parental' },
      { label: `${g0}${g1.toLowerCase()} (Recombinant)`, code: `${g0}${g1.toLowerCase()}`, pct: Number((recombinantPct / 2).toFixed(1)), type: 'recombinant' },
      { label: `${g0.toLowerCase()}${g1} (Recombinant)`, code: `${g0.toLowerCase()}${g1}`, pct: Number((recombinantPct / 2).toFixed(1)), type: 'recombinant' },
    ],
    linkageClass,
    ruleNote: `1% Recombination = 1 cM | Max RF is 50% (Independent Assortment). Order: ${ordered.map((o) => `${o.gene}(${o.cM} cM)`).join(' -> ')}`,
  };
}

export const PEDIGREE_PRESETS = Object.freeze({
  'autosomal-recessive': {
    id: 'autosomal-recessive',
    title: 'Case A: Cystic Fibrosis Trait',
    trueMode: 'autosomal-recessive',
    nodes: [
      { id: 'I-1', gen: 1, x: 205, y: 42, sex: 'M', status: 'carrier', geno: 'Aa' },
      { id: 'I-2', gen: 1, x: 335, y: 42, sex: 'F', status: 'carrier', geno: 'Aa' },
      { id: 'II-1', gen: 2, x: 145, y: 124, sex: 'F', status: 'affected', geno: 'aa', fromDad: 'a', fromMom: 'a' },
      { id: 'II-3', gen: 2, x: 255, y: 124, sex: 'F', status: 'unaffected', geno: 'AA', fromDad: 'A', fromMom: 'A' },
      { id: 'II-2', gen: 2, x: 365, y: 124, sex: 'M', status: 'carrier', geno: 'Aa', fromDad: 'A', fromMom: 'a' },
      { id: 'II-4', gen: 2, x: 475, y: 124, sex: 'F', status: 'carrier', geno: 'Aa' },
      { id: 'III-1', gen: 3, x: 365, y: 204, sex: 'M', status: 'affected', geno: 'aa', fromDad: 'a', fromMom: 'a' },
      { id: 'III-2', gen: 3, x: 475, y: 204, sex: 'F', status: 'unaffected', geno: 'A_', fromDad: 'A', fromMom: 'a' },
    ],
    families: [
      { father: 'I-1', mother: 'I-2', children: ['II-1', 'II-3', 'II-2'] },
      { father: 'II-2', mother: 'II-4', children: ['III-1', 'III-2'] },
    ],
  },
  'autosomal-dominant': {
    id: 'autosomal-dominant',
    title: 'Case B: Polydactyly Trait',
    trueMode: 'autosomal-dominant',
    nodes: [
      { id: 'I-1', gen: 1, x: 205, y: 42, sex: 'M', status: 'affected', geno: 'Aa' },
      { id: 'I-2', gen: 1, x: 335, y: 42, sex: 'F', status: 'unaffected', geno: 'aa' },
      { id: 'II-1', gen: 2, x: 145, y: 124, sex: 'M', status: 'affected', geno: 'Aa', fromDad: 'A', fromMom: 'a' },
      { id: 'II-2', gen: 2, x: 255, y: 124, sex: 'F', status: 'unaffected', geno: 'aa', fromDad: 'a', fromMom: 'a' },
      { id: 'II-3', gen: 2, x: 365, y: 124, sex: 'F', status: 'affected', geno: 'Aa', fromDad: 'A', fromMom: 'a' },
      { id: 'II-4', gen: 2, x: 475, y: 124, sex: 'M', status: 'unaffected', geno: 'aa' },
      { id: 'III-1', gen: 3, x: 365, y: 204, sex: 'M', status: 'affected', geno: 'Aa', fromDad: 'a', fromMom: 'A' },
      { id: 'III-2', gen: 3, x: 475, y: 204, sex: 'F', status: 'unaffected', geno: 'aa', fromDad: 'a', fromMom: 'a' },
    ],
    families: [
      { father: 'I-1', mother: 'I-2', children: ['II-1', 'II-2', 'II-3'] },
      { father: 'II-4', mother: 'II-3', children: ['III-1', 'III-2'] },
    ],
  },
  'x-linked-recessive': {
    id: 'x-linked-recessive',
    title: 'Case C: Red-Green Colorblindness',
    trueMode: 'x-linked-recessive',
    nodes: [
      { id: 'I-1', gen: 1, x: 205, y: 42, sex: 'M', status: 'unaffected', geno: 'X^A Y' },
      { id: 'I-2', gen: 1, x: 335, y: 42, sex: 'F', status: 'carrier', geno: 'X^A X^a' },
      { id: 'II-1', gen: 2, x: 145, y: 124, sex: 'M', status: 'affected', geno: 'X^a Y', fromDad: 'Y', fromMom: 'X^a' },
      { id: 'II-3', gen: 2, x: 255, y: 124, sex: 'M', status: 'unaffected', geno: 'X^A Y', fromDad: 'Y', fromMom: 'X^A' },
      { id: 'II-2', gen: 2, x: 365, y: 124, sex: 'F', status: 'carrier', geno: 'X^A X^a', fromDad: 'X^A', fromMom: 'X^a' },
      { id: 'II-4', gen: 2, x: 475, y: 124, sex: 'M', status: 'unaffected', geno: 'X^A Y' },
      { id: 'III-1', gen: 3, x: 365, y: 204, sex: 'M', status: 'affected', geno: 'X^a Y', fromDad: 'Y', fromMom: 'X^a' },
      { id: 'III-2', gen: 3, x: 475, y: 204, sex: 'F', status: 'unaffected', geno: 'X^A X^_', fromDad: 'X^A', fromMom: 'X^A' },
    ],
    families: [
      { father: 'I-1', mother: 'I-2', children: ['II-1', 'II-3', 'II-2'] },
      { father: 'II-4', mother: 'II-2', children: ['III-1', 'III-2'] },
    ],
  },
});

/**
 * Validate a Mendelian inheritance hypothesis against a pedigree tree.
 */
export function validatePedigreeHypothesis(nodes, families, hypothesis) {
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const violations = [];
  const supports = [];
  const violatingEdges = [];

  let unaffectedParentsWithAffectedChild = 0;
  let fatherToSonAffected = 0;
  let unaffectedParentsAffectedDaughter = 0;
  let affectedMales = 0;
  let affectedFemales = 0;

  const skipEdges = [];
  const dadSonEdges = [];
  const affDaughterEdges = [];
  const verticalEdges = [];

  for (const n of nodes) {
    if (n.status === 'affected') {
      if (n.sex === 'M') affectedMales += 1;
      else affectedFemales += 1;
    }
  }

  for (const fam of families) {
    const dad = byId[fam.father];
    const mom = byId[fam.mother];
    for (const cid of fam.children) {
      const ch = byId[cid];
      if (!ch || !dad || !mom) continue;
      const dadAff = dad.status === 'affected';
      const momAff = mom.status === 'affected';
      const chAff = ch.status === 'affected';

      if (chAff && !dadAff && !momAff) {
        unaffectedParentsWithAffectedChild += 1;
        skipEdges.push({ father: fam.father, mother: fam.mother, child: cid, tag: 'Skipped gen: 2 unaffected -> affected!' });
        if (ch.sex === 'F') {
          unaffectedParentsAffectedDaughter += 1;
          affDaughterEdges.push({ father: fam.father, mother: fam.mother, child: cid, tag: 'Unaffected dad -> affected daughter!' });
        }
      }
      if (dadAff && !momAff && chAff && ch.sex === 'M') {
        fatherToSonAffected += 1;
        dadSonEdges.push({ father: fam.father, mother: fam.mother, child: cid, tag: 'Father -> Son rules out X-linked!' });
      }
      if ((dadAff || momAff) && chAff) {
        verticalEdges.push({ father: fam.father, mother: fam.mother, child: cid, tag: 'Vertical parent -> child (Dominant fit)' });
      }
    }
  }

  if (hypothesis === 'autosomal-dominant') {
    if (unaffectedParentsWithAffectedChild > 0) {
      violations.push('Ruled out: two unaffected parents produced an affected child (trait skipped a generation!).');
      violatingEdges.push(...skipEdges);
    } else {
      supports.push('Every affected individual has an affected parent (vertical transmission).');
    }
    if (fatherToSonAffected > 0) {
      supports.push('Father-to-son transmission confirms autosomal (not X-linked) locus.');
    }
  } else if (hypothesis === 'x-linked-recessive') {
    if (fatherToSonAffected > 0) {
      violations.push('Ruled out: Father-to-son transmission is impossible for X-linked traits (father gives Y to sons!).');
      violatingEdges.push(...dadSonEdges);
    }
    if (unaffectedParentsAffectedDaughter > 0) {
      violations.push('Ruled out: Affected daughter (X^a X^a) MUST have an affected father (X^a Y), but father is unaffected!');
      violatingEdges.push(...affDaughterEdges);
    }
    if (violations.length === 0) {
      if (affectedMales > affectedFemales && unaffectedParentsWithAffectedChild > 0) {
        supports.push('Skips generations via carrier mothers; predominantly affects males with zero father-to-son transmission!');
      } else {
        violations.push('Unlikely: vertical transmission in every generation without male bias.');
        violatingEdges.push(...verticalEdges);
      }
    }
  } else {
    // autosomal-recessive
    if (unaffectedParentsWithAffectedChild > 0) {
      supports.push('Two unaffected carrier parents produced an affected child (classic recessive skip!).');
      if (unaffectedParentsAffectedDaughter > 0) {
        supports.push('Unaffected father has an affected daughter -> strictly autosomal (rules out X-linked recessive!).');
      }
    } else {
      violations.push('Every generation shows affected parents -> fits dominant vertical transmission rather than recessive skip.');
      violatingEdges.push(...verticalEdges);
    }
  }

  return {
    hypothesis,
    isConsistent: violations.length === 0,
    violations,
    supports,
    violatingEdges,
  };
}

/**
 * Pedigree inheritance analyzer specification.
 */
export function pedigreeSpec({
  preset = 'autosomal-recessive',
  hypothesis = 'autosomal-recessive',
} = {}) {
  const chosen = PEDIGREE_PRESETS[preset] || PEDIGREE_PRESETS['autosomal-recessive'];
  const check = validatePedigreeHypothesis(chosen.nodes, chosen.families, hypothesis);
  const matchesTrue = hypothesis === chosen.trueMode;
  const isConsistent = check.isConsistent && matchesTrue;

  // If check had no hard violation (e.g. Case C tested as Autosomal Recessive), flag carrier-male bias edge
  const violatingEdges = [...check.violatingEdges];
  if (!isConsistent && violatingEdges.length === 0 && chosen.trueMode === 'x-linked-recessive') {
    violatingEdges.push({
      father: 'I-1',
      mother: 'I-2',
      child: 'II-1',
      tag: 'Only males affected via carrier mom -> X-Linked!',
    });
  }

  return {
    kind: 'pedigree',
    preset: chosen.id,
    title: chosen.title,
    trueMode: chosen.trueMode,
    hypothesis,
    matchesTrue,
    isConsistent,
    verdict: isConsistent
      ? `Confirmed! Consistent with ${hypothesis.replace(/-/g, ' ')} inheritance.`
      : check.violations[0] || `Carrier mother -> affected sons only: test X-Linked Recessive!`,
    evidence: isConsistent ? check.supports : (check.violations.length ? check.violations : check.supports),
    violatingEdges,
    nodes: chosen.nodes,
    families: chosen.families,
  };
}
