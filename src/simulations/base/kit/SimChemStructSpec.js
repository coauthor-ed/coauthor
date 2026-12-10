/**
 * SimChemStructSpec - pure, render-agnostic chemical structure layout,
 * validation, non-SMILES projections (Newman, Fischer, Haworth), and
 * stoichiometric equation balancing. Zero DOM/Canvas; Node-testable.
 *
 * Uses vendored vendor/smiles-drawer.js (MIT, lazy-loaded via loadSmilesDrawer).
 * ASCII only.
 */

let _sd = null;
let _sdPromise = null;

/** Lazy-load vendored smiles-drawer@2.4.2 (native ESM, zero external deps). */
export async function loadSmilesDrawer() {
  if (_sd) return _sd;
  if (!_sdPromise) {
    _sdPromise = import('../../../../vendor/smiles-drawer.js').then((m) => {
      _sd = m.default || m;
      return _sd;
    });
  }
  return _sdPromise;
}

/** Optional synchronous injection (e.g. from tests). */
export function setSmilesDrawer(sd) {
  _sd = sd;
}

/** Return already-loaded smiles-drawer module or null. */
export function getSmilesDrawer() {
  return _sd;
}

const r2 = (v) => Math.round(v * 100) / 100;
const RAD = Math.PI / 180;

// Common bare ionic formulas that fail SMILES parsing unless bracketed
const BARE_ION_RE = /^(H\+|OH-|Cl-|Br-|I-|F-|Na\+|K\+|Ag\+|Cu2?\+|Fe[23]\+|Zn2\+|Mg2\+|Ca2\+|NH4\+|H3O\+|NO3-|SO4\^?2-|CO3\^?2-|Cr2O7\^?2-|MnO4-|CN-|CH3COO-)$/;

/**
 * Validate a SMILES string upfront and throw an actionable error on common
 * authoring mistakes (such as unbracketed ions like 'H+' -> '[H+]').
 */
export function validateSmiles(smiles) {
  if (typeof smiles !== 'string' || !smiles.trim()) {
    throw new Error('SimChemStructSpec: SMILES string must be non-empty.');
  }
  const s = smiles.trim();
  if (BARE_ION_RE.test(s)) {
    const clean = s.replace('^', '');
    throw new Error(`SimChemStructSpec: Ionic SMILES "${s}" must be enclosed in brackets, e.g. "[${clean}]".`);
  }
  // Catch trailing bare +/- outside square brackets (e.g. "CC(=O)O-" or "NH4+")
  let depth = 0;
  let parens = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '[') depth++;
    else if (ch === ']') depth--;
    else if (ch === '(') parens++;
    else if (ch === ')') parens--;
    else if (depth === 0 && ch === '+') {
      throw new Error(`SimChemStructSpec: Unbracketed charge "+" in SMILES "${s}". Wrap charged atoms in square brackets, e.g. "[H+]" or "[NH4+]".`);
    }
    if (depth < 0) throw new Error(`SimChemStructSpec: Unmatched "]" in SMILES "${s}".`);
    if (parens < 0) throw new Error(`SimChemStructSpec: Unmatched ")" in SMILES "${s}".`);
  }
  if (depth !== 0) throw new Error(`SimChemStructSpec: Unclosed "[" in SMILES "${s}".`);
  if (parens !== 0) throw new Error(`SimChemStructSpec: Unclosed "(" in SMILES "${s}".`);
  // Trailing '-' outside brackets is almost always an unbracketed anion (e.g. 'OH-', 'Cl-')
  if (s.endsWith('-') && !s.endsWith(']')) {
    throw new Error(`SimChemStructSpec: Trailing "-" in SMILES "${s}" looks like an unbracketed anion; wrap it as "[${s}]".`);
  }
  return s;
}

function bondOrderOf(bondType, isAromatic) {
  if (isAromatic || bondType === ':') return 1.5;
  if (bondType === '=') return 2;
  if (bondType === '#') return 3;
  return 1;
}

function safeId(raw) {
  return String(raw || 'mol').replace(/[^a-zA-Z0-9_-]/g, '_');
}

/**
 * Compute deterministic 2D molecular layout and anchor map via smiles-drawer's
 * Parser + Preprocessor. Synchronous once `await loadSmilesDrawer()` has run.
 */
export function chemLayoutSpec(smiles, o = {}) {
  const clean = validateSmiles(smiles);
  if (!_sd) {
    throw new Error('SimChemStructSpec: Call await loadSmilesDrawer() before chemLayoutSpec().');
  }
  const id = safeId(o.id || clean.slice(0, 18));
  const showCarbons = o.showCarbons ?? 'none'; // 'none' | 'terminal' | 'acyclic' | 'all'
  const explicitHydrogens = o.explicitHydrogens ?? true;
  const isomeric = o.isomeric ?? true;
  const bondLength = o.bondLength ?? 38;
  const padding = o.padding ?? 14;
  const rotateDeg = o.rotateDeg ?? 0;

  let tree;
  try {
    tree = _sd.Parser.parse(clean, {});
  } catch (err) {
    throw new Error(`SimChemStructSpec: Invalid SMILES "${clean}": ${err?.message || err}`);
  }

  const drawerOpts = {
    width: o.width ?? 360,
    height: o.height ?? 240,
    bondLength,
    bondThickness: o.bondThickness ?? 2.8,
    fontSizeLarge: o.fontSizeLarge ?? 16,
    fontSizeSmall: o.fontSizeSmall ?? 11,
    padding,
    terminalCarbons: showCarbons === 'terminal' || showCarbons === 'all',
    explicitHydrogens,
    isomeric,
    compactDrawing: o.compactDrawing ?? false,
  };

  const dr = new _sd.SvgDrawer(drawerOpts);
  dr.preprocessor.initDraw(tree, 'light', false, []);
  dr.preprocessor.processGraph();

  const verts = dr.preprocessor.graph.vertices || [];
  const edges = dr.preprocessor.graph.edges || [];
  const rawRings = dr.preprocessor.rings || [];

  // Raw bounding box of drawn vertices (mirrors SvgWrapper.determineDimensions)
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const v of verts) {
    if (!v.value?.isDrawn) continue;
    const { x, y } = v.position;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) {
    minX = 0; maxX = bondLength; minY = 0; maxY = bondLength;
  }
  // Ensure single-atom species have non-zero box
  const rawMinX = minX - padding;
  const rawMinY = minY - padding;
  const rawW = Math.max(padding * 2 + 24, (maxX - minX) + padding * 2);
  const rawH = Math.max(padding * 2 + 24, (maxY - minY) + padding * 2);

  // Optional rotation around raw box center
  const cxRaw = (minX + maxX) / 2;
  const cyRaw = (minY + maxY) / 2;
  const cosR = Math.cos(rotateDeg * RAD);
  const sinR = Math.sin(rotateDeg * RAD);
  const mapPt = (px, py) => {
    if (!rotateDeg) return { x: r2(px - rawMinX), y: r2(py - rawMinY) };
    const dx = px - cxRaw;
    const dy = py - cyRaw;
    return {
      x: r2((cxRaw + dx * cosR - dy * sinR) - rawMinX),
      y: r2((cyRaw + dx * sinR + dy * cosR) - rawMinY),
    };
  };

  const VALENCE = { C: 4, N: 3, O: 2, S: 2, P: 3, B: 3, Si: 4, F: 1, Cl: 1, Br: 1, I: 1 };
  const atoms = verts.map((v) => {
    const p = mapPt(v.position.x, v.position.y);
    const el = v.value?.element || 'C';
    const ringIds = Array.isArray(v.value?.rings) ? v.value.rings.slice() : [];
    const charge = v.value?.bracket?.charge ?? 0;
    const isTerminal = typeof v.isTerminal === 'function' ? v.isTerminal() : false;
    const baseVal = VALENCE[el] ?? 0;
    const aromExtra = v.value?.isPartOfAromaticRing ? 1 : 0;
    const bondSum = (v.value?.bondCount ?? 0) + aromExtra;
    const hydrogens = v.value?.bracket?.hcount != null
      ? v.value.bracket.hcount
      : Math.max(0, baseVal - bondSum + charge);
    const showLabel = el !== 'C'
      || showCarbons === 'all'
      || (showCarbons === 'terminal' && isTerminal)
      || (showCarbons === 'acyclic' && ringIds.length === 0)
      || charge !== 0
      || verts.length === 1;
    return {
      i: v.id,
      el,
      x: p.x,
      y: p.y,
      charge,
      hydrogens,
      isDrawn: Boolean(v.value?.isDrawn),
      isTerminal,
      showLabel,
      ringIds,
    };
  });

  const bonds = edges.map((e) => ({
    i: e.id,
    a: e.sourceId,
    b: e.targetId,
    order: bondOrderOf(e.bondType, e.isPartOfAromaticRing),
    wedge: e.wedge || '',
    aromatic: Boolean(e.isPartOfAromaticRing),
  }));

  const rings = rawRings.map((rg) => {
    const c = rg.center ? mapPt(rg.center.x, rg.center.y) : { x: rawW / 2, y: rawH / 2 };
    const members = Array.isArray(rg.members) ? rg.members.slice() : [];
    let radSum = 0, radN = 0;
    for (const mid of members) {
      const a = atoms.find((at) => at.i === mid);
      if (a) { radSum += Math.hypot(a.x - c.x, a.y - c.y); radN++; }
    }
    const aromatic = typeof dr.preprocessor.isRingAromatic === 'function'
      ? Boolean(dr.preprocessor.isRingAromatic(rg))
      : false;
    return {
      id: rg.id,
      cx: c.x,
      cy: c.y,
      r: r2(radN ? radSum / radN : bondLength),
      members,
      aromatic,
    };
  });

  const byId = new Map(atoms.map((a) => [a.i, a]));
  const atomAt = (i) => {
    const a = byId.get(i) || atoms[i];
    return a ? { x: a.x, y: a.y } : null;
  };
  const bondMid = (aIdx, bIdx) => {
    const p = atomAt(aIdx);
    const q = atomAt(bIdx);
    if (!p || !q) return null;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    return {
      x: r2((p.x + q.x) / 2),
      y: r2((p.y + q.y) / 2),
      nx: r2(-dy / len),
      ny: r2(dx / len),
    };
  };

  return {
    id,
    smiles: clean,
    box: { w: r2(rawW), h: r2(rawH) },
    rawOrigin: { x: r2(rawMinX), y: r2(rawMinY) },
    padding,
    bondLength,
    rotateDeg,
    showCarbons,
    explicitHydrogens,
    isomeric,
    compactDrawing: drawerOpts.compactDrawing,
    atoms,
    bonds,
    rings,
    atomAt,
    bondMid,
  };
}

/** Async convenience wrapper that ensures smiles-drawer is loaded first. */
export async function chemLayoutSpecAsync(smiles, o = {}) {
  await loadSmilesDrawer();
  return chemLayoutSpec(smiles, o);
}

// ------------------------------------------------------------------ Newman projection

/**
 * Torsional potential energy E(phi) in kJ/mol for ethane (3-fold symmetric,
 * 12.5 kJ/mol barrier) or butane (syn-eclipsed 19.0, gauche 3.8, eclipsed 16.0,
 * anti 0.0 kJ/mol). Pure math helper shared by newmanSpec and newmanEnergyCurveSvg.
 */
export function newmanPotentialKj(dihedralDeg, profile = 'ethane', maxKj = null) {
  const phi = ((dihedralDeg % 360) + 360) % 360;
  const rad = phi * RAD;
  if (profile === 'butane') {
    const peak = maxKj ?? 19.0;
    const raw = 2.2667 * (1 + Math.cos(rad))
      + 0.2667 * (1 - Math.cos(2 * rad))
      + 7.2333 * (1 + Math.cos(3 * rad));
    return Math.max(0, raw * (peak / 19.0));
  }
  const peak = maxKj ?? 12.5;
  return Math.max(0, 0.5 * (1 + Math.cos(3 * rad)) * peak);
}

/**
 * Pure geometry for a Newman projection along a C-C bond.
 * front: [top, bottomRight, bottomLeft] substituents
 * back:  [top, bottomRight, bottomLeft] substituents rotated by dihedralDeg
 */
export function newmanSpec({
  front = ['H', 'H', 'H'],
  back = ['H', 'H', 'H'],
  dihedralDeg = 60,
  r = 46,
  cx = 110,
  cy = 105,
  barrierKj = null,
  profile = null,
} = {}) {
  const phi = ((dihedralDeg % 360) + 360) % 360;
  const isBulky = (g) => !/^H$/i.test(String(g ?? 'H').trim());
  const autoProfile = (front.some(isBulky) && back.some(isBulky)) ? 'butane' : 'ethane';
  const useProfile = profile || autoProfile;
  const maxKj = barrierKj ?? (useProfile === 'butane' ? 19.0 : 12.5);

  // Front Y-bonds at -90 deg (top), +30 deg (bottom-right), +150 deg (bottom-left)
  const baseAngles = [-90, 30, 150];
  const armLen = r * 1.48;
  const labelDist = armLen + 19;
  const backInner = r * 1.02;

  // When near eclipsed (within 8 deg of 0, 120, 240), offset back bonds by 14 deg so labels never hide completely
  const mod120 = phi % 120;
  const nearEclipsed = mod120 < 8 || mod120 > 112;
  const visualBackShift = nearEclipsed ? (mod120 <= 60 ? 14 : -14) : 0;

  const frontBonds = baseAngles.map((deg, idx) => {
    const a = deg * RAD;
    return {
      idx,
      label: String(front[idx] ?? 'H'),
      deg,
      x1: r2(cx),
      y1: r2(cy),
      x2: r2(cx + Math.cos(a) * armLen),
      y2: r2(cy + Math.sin(a) * armLen),
      lx: r2(cx + Math.cos(a) * labelDist),
      ly: r2(cy + Math.sin(a) * labelDist),
    };
  });

  const backBonds = baseAngles.map((deg, idx) => {
    const trueDeg = deg + phi;
    const drawDeg = trueDeg + visualBackShift;
    const a = drawDeg * RAD;
    return {
      idx,
      label: String(back[idx] ?? 'H'),
      deg: r2(((trueDeg % 360) + 360) % 360),
      x1: r2(cx + Math.cos(a) * backInner),
      y1: r2(cy + Math.sin(a) * backInner),
      x2: r2(cx + Math.cos(a) * armLen),
      y2: r2(cy + Math.sin(a) * armLen),
      lx: r2(cx + Math.cos(a) * labelDist),
      ly: r2(cy + Math.sin(a) * labelDist),
    };
  });

  const energyKj = r2(newmanPotentialKj(phi, useProfile, maxKj));
  const energyRel = r2(maxKj > 0 ? energyKj / maxKj : 0);

  let conformation = 'skew';
  if (useProfile === 'butane') {
    if (phi <= 8 || phi >= 352) conformation = 'syn-eclipsed';
    else if (Math.abs(phi - 180) <= 8) conformation = 'anti (staggered)';
    else if (Math.abs(phi - 60) <= 8 || Math.abs(phi - 300) <= 8) conformation = 'gauche';
    else if (Math.abs(phi - 120) <= 8 || Math.abs(phi - 240) <= 8) conformation = 'eclipsed';
  } else {
    if (mod120 <= 8 || mod120 >= 112) conformation = 'eclipsed';
    else if (Math.abs(phi - 180) <= 8) conformation = 'staggered (anti)';
    else if (Math.abs(mod120 - 60) <= 8) conformation = 'staggered';
  }

  return {
    cx: r2(cx),
    cy: r2(cy),
    r: r2(r),
    dihedralDeg: r2(phi),
    profile: useProfile,
    maxKj: r2(maxKj),
    conformation,
    frontBonds,
    backBonds,
    energyRel,
    energyKj,
    box: { w: r2(cx * 2), h: r2(cy * 2) },
  };
}

// ------------------------------------------------------------------ Fischer projection

/**
 * Pure geometry for a Fischer cross projection (sugars, amino acids).
 * centers: [{ left, right, label? }] top-to-bottom.
 */
export function fischerSpec({
  top = 'CHO',
  bottom = 'CH2OH',
  centers = [
    { left: 'H', right: 'OH', label: 'C2' },
    { left: 'OH', right: 'H', label: 'C3' },
    { left: 'H', right: 'OH', label: 'C4' },
    { left: 'H', right: 'OH', label: 'C5' },
  ],
  cx = 105,
  topY = 34,
  stepY = 38,
  armW = 48,
} = {}) {
  const n = Math.max(1, centers.length);
  const firstY = topY + stepY;
  const lastY = firstY + (n - 1) * stepY;
  const bottomY = lastY + stepY;

  const rows = centers.map((c, idx) => {
    const y = r2(firstY + idx * stepY);
    return {
      idx,
      y,
      left: String(c.left ?? 'H'),
      right: String(c.right ?? 'OH'),
      label: c.label ? String(c.label) : '',
      x1: r2(cx - armW),
      x2: r2(cx + armW),
      lx: r2(cx - armW - 10),
      rx: r2(cx + armW + 10),
    };
  });

  // Standard D/L classification by bottom-most stereocenter priority group (OH or NH2)
  const last = rows[rows.length - 1];
  const isPriority = (g) => /^(OH|HO|NH2|H2N|NH3\+)$/i.test(g.trim());
  let stereoClass = null;
  if (last) {
    if (isPriority(last.right)) stereoClass = 'D';
    else if (isPriority(last.left)) stereoClass = 'L';
  }

  return {
    cx: r2(cx),
    top: String(top),
    bottom: String(bottom),
    topY: r2(topY),
    bottomY: r2(bottomY),
    backbone: { x: r2(cx), y1: r2(topY + 12), y2: r2(bottomY - 12) },
    rows,
    stereoClass,
    box: { w: r2(cx * 2), h: r2(bottomY + 28) },
  };
}

// ------------------------------------------------------------------ Haworth projection

/**
 * Pure geometry for a Haworth perspective ring (pyranose 6-ring or furanose 5-ring).
 * Default subs build D-glucopyranose (alpha or beta) or D-ribofuranose.
 */
export function haworthSpec({
  ring = 'pyranose',
  anomer = 'alpha',
  subs = null,
  cx = 135,
  cy = 115,
  rx = 72,
  ry = 44,
  bondH = 28,
} = {}) {
  const isFuranose = ring === 'furanose';
  const anomerUp = anomer === 'beta' ? 'OH' : 'H';
  const anomerDown = anomer === 'beta' ? 'H' : 'OH';

  let verts;
  let defaultSubs;
  let frontEdgeIndices;

  if (isFuranose) {
    // 5-membered ring: O at back-top (idx 0), C1 right (1), C2 front-right (2), C3 front-left (3), C4 left (4)
    verts = [
      { id: 'O', x: r2(cx), y: r2(cy - ry * 0.92), isO: true, inUp: false, inDown: false },
      { id: 'C1', x: r2(cx + rx * 0.95), y: r2(cy - ry * 0.05), inUp: false, inDown: false },
      { id: 'C2', x: r2(cx + rx * 0.58), y: r2(cy + ry * 0.88), inUp: true, inDown: false },
      { id: 'C3', x: r2(cx - rx * 0.58), y: r2(cy + ry * 0.88), inUp: true, inDown: false },
      { id: 'C4', x: r2(cx - rx * 0.95), y: r2(cy - ry * 0.05), inUp: false, inDown: false },
    ];
    frontEdgeIndices = [2, 3];
    defaultSubs = [
      null,
      { up: anomerUp, down: anomerDown, anomeric: true },
      { up: 'H', down: 'OH' },
      { up: 'H', down: 'OH' },
      { up: 'CH2OH', down: 'H' },
    ];
  } else {
    // 6-membered pyranose in true perspective: back edge (C5-O) is slightly narrower than front edge (C3-C2)
    // so vertical substituent bonds at C5/C3 and O/C2 never align or collide!
    verts = [
      { id: 'O',  x: r2(cx + rx * 0.42), y: r2(cy - ry * 0.88), isO: true, inUp: false, inDown: true },
      { id: 'C1', x: r2(cx + rx),        y: r2(cy),             inUp: false, inDown: false },
      { id: 'C2', x: r2(cx + rx * 0.56), y: r2(cy + ry * 0.88), inUp: true,  inDown: false },
      { id: 'C3', x: r2(cx - rx * 0.56), y: r2(cy + ry * 0.88), inUp: true,  inDown: false },
      { id: 'C4', x: r2(cx - rx),        y: r2(cy),             inUp: false, inDown: false },
      { id: 'C5', x: r2(cx - rx * 0.42), y: r2(cy - ry * 0.88), inUp: false, inDown: true },
    ];
    frontEdgeIndices = [2, 3];
    defaultSubs = [
      null,
      { up: anomerUp, down: anomerDown, anomeric: true },
      { up: 'H', down: 'OH' },
      { up: 'OH', down: 'H' },
      { up: 'H', down: 'OH' },
      { up: 'CH2OH', down: 'H' },
    ];
  }

  const inBondH = Math.max(14, Math.round(bondH * 0.54));
  const useSubs = Array.isArray(subs) ? subs : defaultSubs;
  const anchors = verts.map((v, idx) => {
    const s = useSubs[idx] || null;
    if (!s || v.isO) return { ...v, up: null, down: null, anomeric: false };
    const uLen = v.inUp ? inBondH : bondH;
    const dLen = v.inDown ? inBondH : bondH;
    return {
      ...v,
      anomeric: Boolean(s.anomeric || v.id === 'C1'),
      up: s.up ? { label: String(s.up), x: v.x, y1: v.y, y2: r2(v.y - uLen), ly: r2(v.y - uLen - 7) } : null,
      down: s.down ? { label: String(s.down), x: v.x, y1: v.y, y2: r2(v.y + dLen), ly: r2(v.y + dLen + 14) } : null,
    };
  });

  return {
    ring: isFuranose ? 'furanose' : 'pyranose',
    anomer: anomer === 'beta' ? 'beta' : 'alpha',
    cx: r2(cx),
    cy: r2(cy),
    verts,
    frontEdgeIndices,
    anchors,
    box: { w: r2(cx * 2), h: r2(cy * 2) },
  };
}

// ------------------------------------------------------------------ Equation balancer / checker

/**
 * Parse a chemical formula with optional parentheses, hydrates (dot), and ionic charge.
 * Examples: 'H2O', 'Ca(OH)2', 'Fe2(SO4)3', 'Cr2O7^2-', 'MnO4-', 'Fe2+', 'H+', 'e-'
 * Returns { elements: Record<string, number>, charge: number }.
 */
export function parseFormulaCounts(raw) {
  let s = String(raw || '').trim();
  if (!s) return { elements: {}, charge: 0 };
  // Strip physical state tags like (s), (l), (g), (aq)
  s = s.replace(/\s*\((s|l|g|aq)\)\s*$/i, '').trim();

  // Extract trailing charge: e.g. '^2-', '^3+', '2-', '2+', '+', '-'
  let charge = 0;
  if (s === 'e-' || s === 'e^-') {
    return { elements: {}, charge: -1 };
  }
  const caretM = s.match(/\^(\d*)([+-])$/);
  if (caretM) {
    const mag = caretM[1] ? Number(caretM[1]) : 1;
    charge = caretM[2] === '+' ? mag : -mag;
    s = s.slice(0, caretM.index);
  } else {
    const tailM = s.match(/([+-])$/);
    if (tailM) {
      // Check for digits right before +/- ONLY when preceded by letter/paren/digit cleanly (e.g. Fe2+, SO42- needs caret or bracket)
      const sign = tailM[1] === '+' ? 1 : -1;
      const before = s.slice(0, -1);
      const ionNumM = before.match(/([A-Za-z)\]])(\d+)$/);
      // Heuristic: single element + digit + sign like Fe2+, Fe3+, Cu2+, O2- -> charge magnitude;
      // multi-atom polyatomic without caret like MnO4-, NH4+ -> digit belongs to element, charge = +/-1.
      const isMonoAtom = /^[A-Z][a-z]?\d+$/.test(before);
      if (isMonoAtom && ionNumM) {
        charge = sign * Number(ionNumM[2]);
        s = before.slice(0, -ionNumM[2].length);
      } else {
        charge = sign;
        s = before;
      }
    }
  }

  // Recursive descent parser for elements & parentheses
  const stack = [{}];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '(' || ch === '[') {
      stack.push({});
      i++;
    } else if (ch === ')' || ch === ']') {
      i++;
      let numStr = '';
      while (i < s.length && /\d/.test(s[i])) numStr += s[i++];
      const mult = numStr ? Number(numStr) : 1;
      const top = stack.pop() || {};
      const parent = stack[stack.length - 1] || {};
      for (const [el, cnt] of Object.entries(top)) {
        parent[el] = (parent[el] || 0) + cnt * mult;
      }
    } else if (/[A-Z]/.test(ch)) {
      let el = ch;
      i++;
      while (i < s.length && /[a-z]/.test(s[i])) el += s[i++];
      let numStr = '';
      while (i < s.length && /\d/.test(s[i])) numStr += s[i++];
      const cnt = numStr ? Number(numStr) : 1;
      const cur = stack[stack.length - 1];
      cur[el] = (cur[el] || 0) + cnt;
    } else {
      i++;
    }
  }

  return { elements: stack[0] || {}, charge };
}

/**
 * Check stoichiometric atom & charge balance for a chemical equation.
 * reactants/products: string[] or [{ formula, coeff? }]
 * userCoeffs: optional flat number[] (length reactants.length + products.length)
 *             or { lhs: number[], rhs: number[] }.
 */
export function balanceCheckSpec(reactants = [], products = [], userCoeffs = null) {
  const normList = (arr) => arr.map((item) => (typeof item === 'string'
    ? { formula: item, coeff: 1 }
    : { formula: String(item.formula || item.smiles || ''), coeff: item.coeff ?? 1 }));

  const lhsList = normList(reactants);
  const rhsList = normList(products);

  let lhsCoeffs = lhsList.map((x) => x.coeff);
  let rhsCoeffs = rhsList.map((x) => x.coeff);
  if (Array.isArray(userCoeffs)) {
    lhsCoeffs = lhsList.map((_, i) => Number(userCoeffs[i] ?? lhsCoeffs[i]));
    rhsCoeffs = rhsList.map((_, i) => Number(userCoeffs[lhsList.length + i] ?? rhsCoeffs[i]));
  } else if (userCoeffs && typeof userCoeffs === 'object') {
    if (Array.isArray(userCoeffs.lhs)) lhsCoeffs = lhsList.map((_, i) => Number(userCoeffs.lhs[i] ?? lhsCoeffs[i]));
    if (Array.isArray(userCoeffs.rhs)) rhsCoeffs = rhsList.map((_, i) => Number(userCoeffs.rhs[i] ?? rhsCoeffs[i]));
  }

  const lhsTotals = {};
  const rhsTotals = {};
  let chargeLhs = 0;
  let chargeRhs = 0;

  lhsList.forEach((sp, i) => {
    const k = Math.max(0, Number(lhsCoeffs[i]) || 0);
    const parsed = parseFormulaCounts(sp.formula);
    chargeLhs += parsed.charge * k;
    for (const [el, cnt] of Object.entries(parsed.elements)) {
      lhsTotals[el] = (lhsTotals[el] || 0) + cnt * k;
    }
  });
  rhsList.forEach((sp, i) => {
    const k = Math.max(0, Number(rhsCoeffs[i]) || 0);
    const parsed = parseFormulaCounts(sp.formula);
    chargeRhs += parsed.charge * k;
    for (const [el, cnt] of Object.entries(parsed.elements)) {
      rhsTotals[el] = (rhsTotals[el] || 0) + cnt * k;
    }
  });

  const allEls = Array.from(new Set([...Object.keys(lhsTotals), ...Object.keys(rhsTotals)]));
  const elementCounts = allEls.map((el) => {
    const lhs = lhsTotals[el] || 0;
    const rhs = rhsTotals[el] || 0;
    return { el, lhs, rhs, ok: lhs === rhs && lhs > 0 };
  });

  const allPos = [...lhsCoeffs, ...rhsCoeffs].every((c) => Number.isFinite(c) && c > 0);
  const chargeOk = chargeLhs === chargeRhs;
  const balanced = allPos && chargeOk && elementCounts.length > 0 && elementCounts.every((e) => e.ok);

  return {
    balanced,
    elementCounts,
    chargeLhs,
    chargeRhs,
    chargeOk,
    coeffs: { lhs: lhsCoeffs, rhs: rhsCoeffs },
  };
}
