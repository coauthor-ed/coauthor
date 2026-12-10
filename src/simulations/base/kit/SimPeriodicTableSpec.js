/**
 * SimPeriodicTableSpec - Complete 118-element IUPAC periodic table dataset,
 * Aufbau/exception electron configurations, normalized 0..1 heatmap values
 * (block, atomic radius, first ionization energy, Pauling electronegativity),
 * and Period/Group trend comparator with Be>B & N>O anomaly detection.
 *
 * Pure ES module: zero DOM, zero canvas, zero side effects, ASCII-only.
 */

// Compact tuple schema: [z, sym, name, grp, per, blk, rad_pm, ie1_kJmol, en_Pauling, cat]
const RAW_118 = [
  [1, 'H', 'Hydrogen', 1, 1, 's', 53, 1312, 2.20, 'nonmetal'],
  [2, 'He', 'Helium', 18, 1, 's', 31, 2372, null, 'noble'],
  [3, 'Li', 'Lithium', 1, 2, 's', 152, 520, 0.98, 'alkali'],
  [4, 'Be', 'Beryllium', 2, 2, 's', 112, 900, 1.57, 'alkaline'],
  [5, 'B', 'Boron', 13, 2, 'p', 85, 801, 2.04, 'metalloid'],
  [6, 'C', 'Carbon', 14, 2, 'p', 77, 1086, 2.55, 'nonmetal'],
  [7, 'N', 'Nitrogen', 15, 2, 'p', 70, 1402, 3.04, 'nonmetal'],
  [8, 'O', 'Oxygen', 16, 2, 'p', 66, 1314, 3.44, 'nonmetal'],
  [9, 'F', 'Fluorine', 17, 2, 'p', 64, 1681, 3.98, 'halogen'],
  [10, 'Ne', 'Neon', 18, 2, 'p', 69, 2081, null, 'noble'],
  [11, 'Na', 'Sodium', 1, 3, 's', 186, 496, 0.93, 'alkali'],
  [12, 'Mg', 'Magnesium', 2, 3, 's', 160, 738, 1.31, 'alkaline'],
  [13, 'Al', 'Aluminium', 13, 3, 'p', 143, 578, 1.61, 'post-transition'],
  [14, 'Si', 'Silicon', 14, 3, 'p', 118, 787, 1.90, 'metalloid'],
  [15, 'P', 'Phosphorus', 15, 3, 'p', 110, 1012, 2.19, 'nonmetal'],
  [16, 'S', 'Sulfur', 16, 3, 'p', 103, 1000, 2.58, 'nonmetal'],
  [17, 'Cl', 'Chlorine', 17, 3, 'p', 99, 1251, 3.16, 'halogen'],
  [18, 'Ar', 'Argon', 18, 3, 'p', 97, 1521, null, 'noble'],
  [19, 'K', 'Potassium', 1, 4, 's', 227, 419, 0.82, 'alkali'],
  [20, 'Ca', 'Calcium', 2, 4, 's', 197, 590, 1.00, 'alkaline'],
  [21, 'Sc', 'Scandium', 3, 4, 'd', 162, 633, 1.36, 'transition'],
  [22, 'Ti', 'Titanium', 4, 4, 'd', 147, 659, 1.54, 'transition'],
  [23, 'V', 'Vanadium', 5, 4, 'd', 134, 651, 1.63, 'transition'],
  [24, 'Cr', 'Chromium', 6, 4, 'd', 128, 653, 1.66, 'transition'],
  [25, 'Mn', 'Manganese', 7, 4, 'd', 127, 717, 1.55, 'transition'],
  [26, 'Fe', 'Iron', 8, 4, 'd', 126, 762, 1.83, 'transition'],
  [27, 'Co', 'Cobalt', 9, 4, 'd', 125, 760, 1.88, 'transition'],
  [28, 'Ni', 'Nickel', 10, 4, 'd', 124, 737, 1.91, 'transition'],
  [29, 'Cu', 'Copper', 11, 4, 'd', 128, 745, 1.90, 'transition'],
  [30, 'Zn', 'Zinc', 12, 4, 'd', 134, 906, 1.65, 'transition'],
  [31, 'Ga', 'Gallium', 13, 4, 'p', 135, 579, 1.81, 'post-transition'],
  [32, 'Ge', 'Germanium', 14, 4, 'p', 122, 762, 2.01, 'metalloid'],
  [33, 'As', 'Arsenic', 15, 4, 'p', 119, 947, 2.18, 'metalloid'],
  [34, 'Se', 'Selenium', 16, 4, 'p', 116, 941, 2.55, 'nonmetal'],
  [35, 'Br', 'Bromine', 17, 4, 'p', 114, 1140, 2.96, 'halogen'],
  [36, 'Kr', 'Krypton', 18, 4, 'p', 110, 1351, 3.00, 'noble'],
  [37, 'Rb', 'Rubidium', 1, 5, 's', 248, 403, 0.82, 'alkali'],
  [38, 'Sr', 'Strontium', 2, 5, 's', 215, 549, 0.95, 'alkaline'],
  [39, 'Y', 'Yttrium', 3, 5, 'd', 180, 600, 1.22, 'transition'],
  [40, 'Zr', 'Zirconium', 4, 5, 'd', 160, 640, 1.33, 'transition'],
  [41, 'Nb', 'Niobium', 5, 5, 'd', 146, 652, 1.60, 'transition'],
  [42, 'Mo', 'Molybdenum', 6, 5, 'd', 139, 684, 2.16, 'transition'],
  [43, 'Tc', 'Technetium', 7, 5, 'd', 136, 702, 1.90, 'transition'],
  [44, 'Ru', 'Ruthenium', 8, 5, 'd', 134, 710, 2.20, 'transition'],
  [45, 'Rh', 'Rhodium', 9, 5, 'd', 134, 720, 2.28, 'transition'],
  [46, 'Pd', 'Palladium', 10, 5, 'd', 137, 804, 2.20, 'transition'],
  [47, 'Ag', 'Silver', 11, 5, 'd', 144, 731, 1.93, 'transition'],
  [48, 'Cd', 'Cadmium', 12, 5, 'd', 151, 868, 1.69, 'transition'],
  [49, 'In', 'Indium', 13, 5, 'p', 167, 558, 1.78, 'post-transition'],
  [50, 'Sn', 'Tin', 14, 5, 'p', 140, 709, 1.96, 'post-transition'],
  [51, 'Sb', 'Antimony', 15, 5, 'p', 140, 834, 2.05, 'metalloid'],
  [52, 'Te', 'Tellurium', 16, 5, 'p', 142, 869, 2.10, 'metalloid'],
  [53, 'I', 'Iodine', 17, 5, 'p', 133, 1008, 2.66, 'halogen'],
  [54, 'Xe', 'Xenon', 18, 5, 'p', 130, 1170, 2.60, 'noble'],
  [55, 'Cs', 'Cesium', 1, 6, 's', 265, 376, 0.79, 'alkali'],
  [56, 'Ba', 'Barium', 2, 6, 's', 222, 503, 0.89, 'alkaline'],
  [57, 'La', 'Lanthanum', 3, 6, 'f', 187, 538, 1.10, 'lanthanide'],
  [58, 'Ce', 'Cerium', 3, 6, 'f', 182, 534, 1.12, 'lanthanide'],
  [59, 'Pr', 'Praseodymium', 3, 6, 'f', 182, 527, 1.13, 'lanthanide'],
  [60, 'Nd', 'Neodymium', 3, 6, 'f', 181, 533, 1.14, 'lanthanide'],
  [61, 'Pm', 'Promethium', 3, 6, 'f', 183, 540, 1.13, 'lanthanide'],
  [62, 'Sm', 'Samarium', 3, 6, 'f', 180, 545, 1.17, 'lanthanide'],
  [63, 'Eu', 'Europium', 3, 6, 'f', 199, 547, 1.20, 'lanthanide'],
  [64, 'Gd', 'Gadolinium', 3, 6, 'f', 180, 593, 1.20, 'lanthanide'],
  [65, 'Tb', 'Terbium', 3, 6, 'f', 177, 566, 1.10, 'lanthanide'],
  [66, 'Dy', 'Dysprosium', 3, 6, 'f', 178, 573, 1.22, 'lanthanide'],
  [67, 'Ho', 'Holmium', 3, 6, 'f', 176, 581, 1.23, 'lanthanide'],
  [68, 'Er', 'Erbium', 3, 6, 'f', 176, 589, 1.24, 'lanthanide'],
  [69, 'Tm', 'Thulium', 3, 6, 'f', 176, 597, 1.25, 'lanthanide'],
  [70, 'Yb', 'Ytterbium', 3, 6, 'f', 194, 603, 1.10, 'lanthanide'],
  [71, 'Lu', 'Lutetium', 3, 6, 'f', 174, 524, 1.27, 'lanthanide'],
  [72, 'Hf', 'Hafnium', 4, 6, 'd', 159, 659, 1.30, 'transition'],
  [73, 'Ta', 'Tantalum', 5, 6, 'd', 146, 761, 1.50, 'transition'],
  [74, 'W', 'Tungsten', 6, 6, 'd', 139, 770, 2.36, 'transition'],
  [75, 'Re', 'Rhenium', 7, 6, 'd', 137, 760, 1.90, 'transition'],
  [76, 'Os', 'Osmium', 8, 6, 'd', 135, 840, 2.20, 'transition'],
  [77, 'Ir', 'Iridium', 9, 6, 'd', 136, 880, 2.20, 'transition'],
  [78, 'Pt', 'Platinum', 10, 6, 'd', 139, 870, 2.28, 'transition'],
  [79, 'Au', 'Gold', 11, 6, 'd', 144, 890, 2.54, 'transition'],
  [80, 'Hg', 'Mercury', 12, 6, 'd', 151, 1007, 2.00, 'transition'],
  [81, 'Tl', 'Thallium', 13, 6, 'p', 170, 589, 1.62, 'post-transition'],
  [82, 'Pb', 'Lead', 14, 6, 'p', 175, 716, 2.33, 'post-transition'],
  [83, 'Bi', 'Bismuth', 15, 6, 'p', 156, 703, 2.02, 'post-transition'],
  [84, 'Po', 'Polonium', 16, 6, 'p', 168, 812, 2.00, 'post-transition'],
  [85, 'At', 'Astatine', 17, 6, 'p', 140, 899, 2.20, 'halogen'],
  [86, 'Rn', 'Radon', 18, 6, 'p', 145, 1037, null, 'noble'],
  [87, 'Fr', 'Francium', 1, 7, 's', 270, 380, 0.70, 'alkali'],
  [88, 'Ra', 'Radium', 2, 7, 's', 231, 509, 0.90, 'alkaline'],
  [89, 'Ac', 'Actinium', 3, 7, 'f', 188, 499, 1.10, 'actinide'],
  [90, 'Th', 'Thorium', 3, 7, 'f', 180, 587, 1.30, 'actinide'],
  [91, 'Pa', 'Protactinium', 3, 7, 'f', 161, 568, 1.50, 'actinide'],
  [92, 'U', 'Uranium', 3, 7, 'f', 156, 598, 1.38, 'actinide'],
  [93, 'Np', 'Neptunium', 3, 7, 'f', 155, 605, 1.36, 'actinide'],
  [94, 'Pu', 'Plutonium', 3, 7, 'f', 159, 585, 1.28, 'actinide'],
  [95, 'Am', 'Americium', 3, 7, 'f', 173, 578, 1.30, 'actinide'],
  [96, 'Cm', 'Curium', 3, 7, 'f', 174, 581, 1.30, 'actinide'],
  [97, 'Bk', 'Berkelium', 3, 7, 'f', 170, 601, 1.30, 'actinide'],
  [98, 'Cf', 'Californium', 3, 7, 'f', 186, 608, 1.30, 'actinide'],
  [99, 'Es', 'Einsteinium', 3, 7, 'f', 186, 619, 1.30, 'actinide'],
  [100, 'Fm', 'Fermium', 3, 7, 'f', 185, 627, 1.30, 'actinide'],
  [101, 'Md', 'Mendelevium', 3, 7, 'f', 184, 635, 1.30, 'actinide'],
  [102, 'No', 'Nobelium', 3, 7, 'f', 183, 642, 1.30, 'actinide'],
  [103, 'Lr', 'Lawrencium', 3, 7, 'f', 171, 470, 1.30, 'actinide'],
  [104, 'Rf', 'Rutherfordium', 4, 7, 'd', 157, 580, null, 'transition'],
  [105, 'Db', 'Dubnium', 5, 7, 'd', 149, 665, null, 'transition'],
  [106, 'Sg', 'Seaborgium', 6, 7, 'd', 143, 757, null, 'transition'],
  [107, 'Bh', 'Bohrium', 7, 7, 'd', 141, 740, null, 'transition'],
  [108, 'Hs', 'Hassium', 8, 7, 'd', 134, 730, null, 'transition'],
  [109, 'Mt', 'Meitnerium', 9, 7, 'd', 129, 800, null, 'transition'],
  [110, 'Ds', 'Darmstadtium', 10, 7, 'd', 128, 960, null, 'transition'],
  [111, 'Rg', 'Roentgenium', 11, 7, 'd', 121, 1020, null, 'transition'],
  [112, 'Cn', 'Copernicium', 12, 7, 'd', 122, 1155, null, 'transition'],
  [113, 'Nh', 'Nihonium', 13, 7, 'p', 136, 705, null, 'post-transition'],
  [114, 'Fl', 'Flerovium', 14, 7, 'p', 143, 824, null, 'post-transition'],
  [115, 'Mc', 'Moscovium', 15, 7, 'p', 162, 538, null, 'post-transition'],
  [116, 'Lv', 'Livermorium', 16, 7, 'p', 175, 664, null, 'post-transition'],
  [117, 'Ts', 'Tennessine', 17, 7, 'p', 165, 743, null, 'halogen'],
  [118, 'Og', 'Oganesson', 18, 7, 'p', 157, 860, null, 'noble'],
];

const CONFIG_EXCEPTIONS = {
  24: '[Ar] 3d5 4s1',
  29: '[Ar] 3d10 4s1',
  41: '[Kr] 4d4 5s1',
  42: '[Kr] 4d5 5s1',
  44: '[Kr] 4d7 5s1',
  45: '[Kr] 4d8 5s1',
  46: '[Kr] 4d10',
  47: '[Kr] 4d10 5s1',
  57: '[Xe] 5d1 6s2',
  58: '[Xe] 4f1 5d1 6s2',
  64: '[Xe] 4f7 5d1 6s2',
  78: '[Xe] 4f14 5d9 6s1',
  79: '[Xe] 4f14 5d10 6s1',
  89: '[Rn] 6d1 7s2',
  90: '[Rn] 6d2 7s2',
  91: '[Rn] 5f2 6d1 7s2',
  92: '[Rn] 5f3 6d1 7s2',
  93: '[Rn] 5f4 6d1 7s2',
  96: '[Rn] 5f7 6d1 7s2',
  103: '[Rn] 5f14 7s2 7p1',
};

const AUFBAU = [
  ['1s', 2], ['2s', 2], ['2p', 6], ['3s', 2], ['3p', 6], ['4s', 2], ['3d', 10], ['4p', 6],
  ['5s', 2], ['4d', 10], ['5p', 6], ['6s', 2], ['4f', 14], ['5d', 10], ['6p', 6], ['7s', 2],
  ['5f', 14], ['6d', 10], ['7p', 6],
];

const CORES = [
  [86, '[Rn]', 15], [54, '[Xe]', 11], [36, '[Kr]', 8], [18, '[Ar]', 5], [10, '[Ne]', 3], [2, '[He]', 1],
];

function computeConfig(z) {
  if (CONFIG_EXCEPTIONS[z]) return CONFIG_EXCEPTIONS[z];
  let rem = z;
  let startIdx = 0;
  let prefix = '';
  for (const [cz, sym, idx] of CORES) {
    if (z > cz) {
      rem = z - cz;
      startIdx = idx;
      prefix = sym + ' ';
      break;
    }
  }
  const parts = [];
  for (let i = startIdx; i < AUFBAU.length && rem > 0; i++) {
    const [orb, cap] = AUFBAU[i];
    const take = Math.min(cap, rem);
    parts.push(`${orb}${take}`);
    rem -= take;
  }
  return prefix + parts.join(' ');
}

const CORE_SHELLS = {
  '[He]': [2],
  '[Ne]': [2, 8],
  '[Ar]': [2, 8, 8],
  '[Kr]': [2, 8, 18, 8],
  '[Xe]': [2, 8, 18, 18, 8],
  '[Rn]': [2, 8, 18, 32, 18, 8],
};

function computeShells(config) {
  const shells = [];
  for (const tok of String(config || '').split(/\s+/)) {
    if (!tok) continue;
    if (CORE_SHELLS[tok]) {
      const base = CORE_SHELLS[tok];
      for (let i = 0; i < base.length; i++) shells[i] = (shells[i] || 0) + base[i];
      continue;
    }
    const m = /^(\d+)[spdf](\d+)$/.exec(tok);
    if (m) {
      const idx = Number(m[1]) - 1;
      shells[idx] = (shells[idx] || 0) + Number(m[2]);
    }
  }
  return shells.map((v) => v || 0);
}

function computeValenceSubshells(z, per) {
  if (per !== 2 && per !== 3) return null;
  const coreZ = per === 2 ? 2 : 10;
  const val = Math.max(1, Math.min(8, z - coreZ));
  const sCount = Math.min(2, val);
  const pCount = Math.max(0, val - 2);
  const pBoxes = [0, 0, 0];
  for (let i = 0; i < pCount; i++) pBoxes[i % 3] += 1;
  const extractFrom = pCount > 0 ? 'p' : 's';
  const extractBox = pCount === 0 ? 0 : pCount <= 3 ? pCount - 1 : pCount - 4;
  return {
    n: per,
    sLabel: `${per}s`,
    pLabel: `${per}p`,
    sCount,
    pCount,
    pBoxes,
    extractFrom,
    extractBox,
    filledS2: val === 2,
    shieldedP1: pCount === 1,
    halfFilledP3: pCount === 3,
    pairedRepulsion: pCount === 4,
    closedOctet: val === 8,
  };
}

export const ELEMENTS_118 = RAW_118.map(([z, sym, name, grp, per, blk, rad, ie, en, cat]) => {
  const isLan = z >= 57 && z <= 71;
  const isAct = z >= 89 && z <= 103;
  const row = isLan ? 8 : isAct ? 9 : per;
  const col = isLan ? 4 + (z - 57) : isAct ? 4 + (z - 89) : grp;
  const config = computeConfig(z);
  const shells = computeShells(config);
  const valenceSubshells = computeValenceSubshells(z, per);
  return {
    z,
    sym,
    name,
    grp,
    per,
    blk,
    rad,
    ie,
    en,
    cat,
    row,
    col,
    config,
    shells,
    valenceSubshells,
  };
});

export function shellsForZ(z) {
  const el = elementByZ(z);
  return el ? el.shells : [];
}

const BY_Z = new Map(ELEMENTS_118.map((el) => [el.z, el]));

export function elementByZ(z) {
  return BY_Z.get(Number(z)) || null;
}

const HEATMAP_META = {
  block: { id: 'block', label: 'Blocks (s / p / d / f)', unit: '', min: 0, max: 1 },
  radius: { id: 'radius', label: 'Atomic Radius', unit: 'pm', min: 31, max: 270 },
  ie: { id: 'ie', label: '1st Ionization Energy', unit: 'kJ/mol', min: 376, max: 2372 },
  en: { id: 'en', label: 'Electronegativity', unit: 'Pauling', min: 0.70, max: 3.98 },
};

const TREND_SERIES = {
  period2: {
    id: 'period2',
    label: 'Period 2 (Li -> Ne)',
    zs: [3, 4, 5, 6, 7, 8, 9, 10],
    summary: 'Radius shrinks across Period 2 (higher Z_eff). IE rises overall with two orbital-stability dips: Be > B and N > O!',
    anomalies: {
      5: { pair: 'Be (900) > B (801)', reason: 'B loses a higher-energy 2p1 electron shielded by the filled 2s2 subshell.' },
      8: { pair: 'N (1402) > O (1314)', reason: 'N has a stable half-filled 2p3 shell; O has paired 2p4 electrons with inter-electron repulsion.' },
    },
  },
  period3: {
    id: 'period3',
    label: 'Period 3 (Na -> Ar)',
    zs: [11, 12, 13, 14, 15, 16, 17, 18],
    summary: 'Same orbital pattern repeats in Period 3: Mg (738) > Al (578) for filled 3s2, and P (1012) > S (1000) for half-filled 3p3.',
    anomalies: {
      13: { pair: 'Mg (738) > Al (578)', reason: 'Al removes a single 3p1 electron shielded by the filled 3s2 subshell.' },
      16: { pair: 'P (1012) > S (1000)', reason: 'P has a stable half-filled 3p3 shell; S has spin-paired repulsion in 3p4.' },
    },
  },
  group1: {
    id: 'group1',
    label: 'Group 1 (Alkali Metals)',
    zs: [3, 11, 19, 37, 55],
    summary: 'Down Group 1, each period adds a new principal shell (n = 2..6): radius swells 152 -> 265 pm while IE drops 520 -> 376 kJ/mol.',
    anomalies: {},
  },
  group17: {
    id: 'group17',
    label: 'Group 17 (Halogens)',
    zs: [9, 17, 35, 53, 85],
    summary: 'Down Group 17, valence electrons sit farther from the nucleus: radius grows 64 -> 140 pm and EN drops from F (3.98) to At (2.20).',
    anomalies: {},
  },
};

const BLOCK_VAL = { s: 0.15, p: 0.45, d: 0.72, f: 0.95 };

/**
 * Build normalized heatmap table + Trend Comparator spec.
 */
export function periodicTableSpec(o = {}) {
  const rawMode = o.heatmap || o.mode;
  const heatmap = HEATMAP_META[rawMode] ? rawMode : 'block';
  const meta = HEATMAP_META[heatmap];
  const selectedZ = BY_Z.has(Number(o.selectedZ)) ? Number(o.selectedZ) : 7;
  const trendSet = TREND_SERIES[o.trendSet] ? o.trendSet : 'period2';

  const elements = ELEMENTS_118.map((el) => {
    let raw = null;
    let heat = null;
    if (heatmap === 'block') {
      raw = el.blk;
      heat = BLOCK_VAL[el.blk] ?? 0.5;
    } else if (heatmap === 'radius') {
      raw = el.rad;
      heat = raw == null ? null : Math.max(0, Math.min(1, (raw - meta.min) / (meta.max - meta.min)));
    } else if (heatmap === 'ie') {
      raw = el.ie;
      heat = raw == null ? null : Math.max(0, Math.min(1, (raw - meta.min) / (meta.max - meta.min)));
    } else if (heatmap === 'en') {
      raw = el.en;
      heat = raw == null ? null : Math.max(0, Math.min(1, (raw - meta.min) / (meta.max - meta.min)));
    }
    const level = heat == null ? 0 : Math.max(1, Math.min(5, Math.ceil(heat * 5)));
    return {
      ...el,
      heatVal: heat == null ? null : +heat.toFixed(3),
      heatLevel: level,
      rawHeat: raw,
    };
  });

  const selected = elements.find((e) => e.z === selectedZ) || elements[6];

  const tConf = TREND_SERIES[trendSet];
  const trendItems = tConf.zs.map((z, idx) => {
    const el = elementByZ(z);
    const prev = idx > 0 ? elementByZ(tConf.zs[idx - 1]) : null;
    const anom = tConf.anomalies[z] || null;
    return {
      ...el,
      ieDip: !!(prev && el.ie < prev.ie && (trendSet === 'period2' || trendSet === 'period3')),
      anomaly: anom,
    };
  });

  return {
    heatmap,
    heatmapMeta: meta,
    selectedZ,
    selected,
    elements,
    trendSet,
    trendLabel: tConf.label,
    trendSummary: tConf.summary,
    trendItems,
  };
}
