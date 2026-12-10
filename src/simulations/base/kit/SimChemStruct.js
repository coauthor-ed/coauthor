/**
 * SimChemStruct - Quill-grade SVG molecular renderer wrapping vendored
 * smiles-drawer SvgDrawer (overridden with bold rounded Quill strokes, Nunito
 * 800 typography, closed var(--sim-*) tokens & deterministic IDs) plus
 * procedural overlays (functional-group halos, partial charges, lone pairs,
 * curved/fishhook arrows, brackets) and Quill 4-layer cushion Newman, Fischer,
 * and Haworth projections (with optional synced Newman torsion energy curve).
 *
 * Compatible with SvgScene (depthFieldSvg) and DomSimulation.
 * Zero hardcoded hex/rgb. ASCII only.
 */
import {
  loadSmilesDrawer, getSmilesDrawer, validateSmiles,
  chemLayoutSpec, chemLayoutSpecAsync, newmanSpec, newmanPotentialKj, fischerSpec, haworthSpec,
} from './SimChemStructSpec.js';
import { cushionCircle, cushionRect, panelSvg } from './SimSvg.js';
import { drawBall, drawBond, drawElectron, drawFocus, atomTone as simAtomTone } from './SimAtom.js';
import { alpha, mix, lighten, darken, luma, contrast, inkOn, font, rr, drawCard } from './SimLook.js';
import { lookOf } from './lookProfile.js';

export {
  loadSmilesDrawer, validateSmiles,
  chemLayoutSpec, chemLayoutSpecAsync, newmanSpec, newmanPotentialKj, fischerSpec, haworthSpec,
};

/** Closed-palette element theme passed directly to smiles-drawer SvgDrawer (zero hex). */
export const CHEM_THEME = Object.freeze({
  C: 'var(--sim-label)',
  H: 'var(--sim-label-muted)',
  O: 'var(--sim-series-6)',
  N: 'var(--sim-series-1)',
  F: 'var(--sim-good)',
  CL: 'var(--sim-good)',
  BR: 'var(--sim-series-8)',
  I: 'var(--sim-series-5)',
  P: 'var(--sim-warning)',
  S: 'var(--sim-warning)',
  B: 'var(--sim-series-4)',
  SI: 'var(--sim-label-muted)',
  BACKGROUND: 'transparent',
  FOREGROUND: 'var(--sim-label)',
});

export const CHEM_STRUCT_CSS = `
.chem-mol { font-family: var(--sim-font, 'Nunito', sans-serif); }
.chem-mol text { user-select: none; font-family: var(--sim-font, 'Nunito', sans-serif) !important; font-weight: 800 !important; }
.chem-mol line, .chem-mol path { stroke-linecap: round; stroke-linejoin: round; }
.chem-hi { transition: opacity 0.18s ease; }
.chem-arrow { fill: none; stroke-linecap: round; stroke-linejoin: round; }
.chem-bracket { fill: none; stroke: var(--sim-stroke); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.chem-lbl { font: 800 15px/1 var(--sim-font, 'Nunito', sans-serif); fill: var(--sim-label); }
.chem-sub { font: 700 14px/1 var(--sim-font, 'Nunito', sans-serif); fill: var(--sim-label-muted); }
`;

const f1 = (v) => (+v).toFixed(1);
const RAD = Math.PI / 180;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));

function toneColor(tone) {
  if (!tone) return 'var(--sim-accent)';
  if (typeof tone === 'number') return `var(--sim-series-${((((tone - 1) % 8) + 8) % 8) + 1})`;
  if (String(tone).startsWith('var(')) return tone;
  return `var(--sim-${tone})`;
}

function elColor(el) {
  const key = String(el || 'C').toUpperCase();
  return CHEM_THEME[key] || CHEM_THEME.C;
}

function chemTspan(text) {
  const s = esc(text);
  let out = s.replace(/\^(\d*[+-])/g, '<tspan dy="-4" font-size="76%">$1</tspan><tspan dy="4"></tspan>');
  out = out.replace(/([A-Za-z)\]])(\d+)/g, '$1<tspan dy="3.5" font-size="76%">$2</tspan><tspan dy="-3.5"></tspan>');
  return out;
}

function namespaceSvgIds(markup, prefix) {
  const ids = new Set();
  markup.replace(/\bid="([^"]+)"/g, (_, id) => { ids.add(id); return _; });
  let out = markup;
  for (const id of ids) {
    const next = `${prefix}${id}`;
    const safe = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\bid="${safe}"`, 'g'), `id="${next}"`);
    out = out.replace(new RegExp(`url\\(#${safe}\\)`, 'g'), `url(#${next})`);
    out = out.replace(new RegExp(`(xlink:href|href)="#${safe}"`, 'g'), `$1="#${next}"`);
  }
  return out;
}

function fallbackMoleculeSvg(spec) {
  let out = '<g class="chem-fallback">';
  const byId = new Map(spec.atoms.map((a) => [a.i, a]));
  for (const b of spec.bonds) {
    const a = byId.get(b.a);
    const q = byId.get(b.b);
    if (!a || !q) continue;
    const dx = q.x - a.x;
    const dy = q.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * 3.8;
    const ny = (dx / len) * 3.8;
    const col = 'var(--sim-label)';
    if (b.order === 2) {
      out += `<line x1="${f1(a.x + nx)}" y1="${f1(a.y + ny)}" x2="${f1(q.x + nx)}" y2="${f1(q.y + ny)}" stroke="${col}" stroke-width="2.8"/>`;
      out += `<line x1="${f1(a.x - nx)}" y1="${f1(a.y - ny)}" x2="${f1(q.x - nx)}" y2="${f1(q.y - ny)}" stroke="${col}" stroke-width="2.8"/>`;
    } else if (b.order === 3) {
      out += `<line x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(q.x)}" y2="${f1(q.y)}" stroke="${col}" stroke-width="2.8"/>`;
      out += `<line x1="${f1(a.x + nx * 1.4)}" y1="${f1(a.y + ny * 1.4)}" x2="${f1(q.x + nx * 1.4)}" y2="${f1(q.y + ny * 1.4)}" stroke="${col}" stroke-width="2.4"/>`;
      out += `<line x1="${f1(a.x - nx * 1.4)}" y1="${f1(a.y - ny * 1.4)}" x2="${f1(q.x - nx * 1.4)}" y2="${f1(q.y - ny * 1.4)}" stroke="${col}" stroke-width="2.4"/>`;
    } else if (b.wedge === 'up') {
      out += `<polygon points="${f1(a.x)},${f1(a.y)} ${f1(q.x + nx * 1.7)},${f1(q.y + ny * 1.7)} ${f1(q.x - nx * 1.7)},${f1(q.y - ny * 1.7)}" fill="${col}"/>`;
    } else if (b.wedge === 'down') {
      for (let k = 1; k <= 5; k++) {
        const u = k / 5;
        const mx = a.x + dx * u;
        const my = a.y + dy * u;
        const hw = u * 1.7;
        out += `<line x1="${f1(mx + nx * hw)}" y1="${f1(my + ny * hw)}" x2="${f1(mx - nx * hw)}" y2="${f1(my - ny * hw)}" stroke="${col}" stroke-width="2.2"/>`;
      }
    } else {
      out += `<line x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(q.x)}" y2="${f1(q.y)}" stroke="${col}" stroke-width="2.8"/>`;
    }
  }
  for (const r of spec.rings) {
    if (r.aromatic) {
      out += `<circle cx="${f1(r.cx)}" cy="${f1(r.cy)}" r="${f1(r.r * 0.62)}" fill="none" stroke="var(--sim-label)" stroke-width="2" stroke-dasharray="5 4"/>`;
    }
  }
  for (const a of spec.atoms) {
    if (!a.showLabel) continue;
    out += `<circle cx="${f1(a.x)}" cy="${f1(a.y)}" r="9.5" fill="var(--sim-bg-surface)"/>`;
    const chg = a.charge > 0 ? (a.charge === 1 ? '+' : `${a.charge}+`) : a.charge < 0 ? (a.charge === -1 ? '-' : `${Math.abs(a.charge)}-`) : '';
    out += `<text x="${f1(a.x)}" y="${f1(a.y + 5)}" text-anchor="middle" style="fill:${elColor(a.el)};font:800 16px var(--sim-font, sans-serif)">${esc(a.el)}${chg ? `<tspan dy="-4" font-size="72%">${esc(chg)}</tspan>` : ''}</text>`;
  }
  out += '</g>';
  return out;
}

/** Render base molecule via smiles-drawer SvgDrawer styled to chunky Quill rules (bold strokes, Nunito 800, 0 hex). */
function renderBaseMolecule(spec, o = {}) {
  const SD = getSmilesDrawer();
  const hasDom = typeof document !== 'undefined' && typeof SVGSVGElement !== 'undefined';
  if (!SD || !hasDom) {
    return fallbackMoleculeSvg(spec);
  }
  const tree = SD.Parser.parse(spec.smiles, {});
  const dr = new SD.SvgDrawer({
    width: Math.ceil(spec.box.w),
    height: Math.ceil(spec.box.h),
    bondLength: spec.bondLength,
    bondThickness: o.bondThickness ?? 3.0,
    bondSpacing: o.bondSpacing ?? 0.22 * spec.bondLength,
    fontSizeLarge: o.fontSizeLarge ?? 17,
    fontSizeSmall: o.fontSizeSmall ?? 12,
    padding: spec.padding,
    terminalCarbons: spec.showCarbons === 'terminal' || spec.showCarbons === 'all',
    explicitHydrogens: spec.explicitHydrogens,
    isomeric: spec.isomeric,
    compactDrawing: o.compactDrawing ?? spec.compactDrawing ?? false,
    themes: { coauthor: { ...CHEM_THEME, ...(o.theme || {}) } },
  });
  const svgEl = dr.draw(tree, null, 'coauthor', null, false);
  const maskWhiteRe = new RegExp('\\x23f{6}\\b', 'gi');
  const maskBlackRe = new RegExp('\\x230{6}\\b', 'gi');
  const cleanInner = svgEl.innerHTML
    .replace(maskWhiteRe, 'white')
    .replace(maskBlackRe, 'black');
  const inner = namespaceSvgIds(cleanInner, `mol-${spec.id}-`);
  const tx = -spec.rawOrigin.x;
  const ty = -spec.rawOrigin.y;
  if (spec.rotateDeg) {
    const cx = spec.box.w / 2;
    const cy = spec.box.h / 2;
    return `<g transform="rotate(${f1(spec.rotateDeg)} ${f1(cx)} ${f1(cy)}) translate(${f1(tx)} ${f1(ty)})">${inner}</g>`;
  }
  return `<g transform="translate(${f1(tx)} ${f1(ty)})">${inner}</g>`;
}

function resolveAnchor(spec, ref) {
  if (!ref) return null;
  if (typeof ref.x === 'number' && typeof ref.y === 'number') return { x: ref.x, y: ref.y };
  if (typeof ref.atom === 'number') return spec.atomAt(ref.atom);
  if (Array.isArray(ref.bond) && ref.bond.length >= 2) return spec.bondMid(ref.bond[0], ref.bond[1]);
  return null;
}

/** Bold Quill curved electron-pair or fishhook mechanism arrow. */
export function curvedArrowSvg(p1, p2, o = {}) {
  if (!p1 || !p2) return '';
  const col = toneColor(o.tone ?? 'series-6');
  const bend = o.bend ?? 30;
  const mx = (p1.x + p2.x) / 2;
  const my = (p1.y + p2.y) / 2;
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const cx = mx + nx * bend;
  const cy = my + ny * bend;

  const pad = o.pad ?? 8;
  const ux0 = (cx - p1.x) / (Math.hypot(cx - p1.x, cy - p1.y) || 1);
  const uy0 = (cy - p1.y) / (Math.hypot(cx - p1.x, cy - p1.y) || 1);
  const ux1 = (p2.x - cx) / (Math.hypot(p2.x - cx, p2.y - cy) || 1);
  const uy1 = (p2.y - cy) / (Math.hypot(p2.x - cx, p2.y - cy) || 1);
  const sx = p1.x + ux0 * pad;
  const sy = p1.y + uy0 * pad;
  const ex = p2.x - ux1 * pad;
  const ey = p2.y - uy1 * pad;

  const ang = Math.atan2(ey - cy, ex - cx);
  const hl = 10.5;
  const sp = 0.45;
  const bx1 = ex - Math.cos(ang - sp) * hl;
  const by1 = ey - Math.sin(ang - sp) * hl;
  const bx2 = ex - Math.cos(ang + sp) * hl;
  const by2 = ey - Math.sin(ang + sp) * hl;

  let head;
  if (o.kind === 'fishhook') {
    const side = bend >= 0 ? [bx1, by1] : [bx2, by2];
    head = `<path class="chem-arrow" d="M${f1(ex)} ${f1(ey)}L${f1(side[0])} ${f1(side[1])}" stroke="${col}" stroke-width="2.8"/>`;
  } else {
    head = `<path d="M${f1(ex)} ${f1(ey)}L${f1(bx1)} ${f1(by1)}L${f1(bx2)} ${f1(by2)}Z" fill="${col}"/>`;
  }
  return `<g class="chem-mech-arrow"><path class="chem-arrow" d="M${f1(sx)} ${f1(sy)}Q${f1(cx)} ${f1(cy)} ${f1(ex)} ${f1(ey)}" stroke="${col}" stroke-width="2.8"/>${head}</g>`;
}

/** Render a molecule spec as Quill-styled inline SVG `{ svg, over }`. */
export function chemStructSvg(spec, o = {}) {
  let hiLayer = '';
  for (const h of (o.highlights || [])) {
    const col = toneColor(h.tone ?? 1);
    const tap = h.tapKey ? ` data-tap="${esc(h.tapKey)}"` : '';
    let inner = '';
    const ribbonW = h.ribbonWidth ?? 16;
    for (const pair of (h.bonds || [])) {
      if (Array.isArray(pair) && pair.length >= 2) {
        const p = spec.atomAt(pair[0]);
        const q = spec.atomAt(pair[1]);
        if (p && q) {
          inner += `<line x1="${f1(p.x)}" y1="${f1(p.y)}" x2="${f1(q.x)}" y2="${f1(q.y)}" stroke="color-mix(in oklab, ${col} 14%, transparent)" stroke-width="${f1(ribbonW + 8)}" stroke-linecap="round"/>`;
          inner += `<line x1="${f1(p.x)}" y1="${f1(p.y)}" x2="${f1(q.x)}" y2="${f1(q.y)}" stroke="color-mix(in oklab, ${col} 28%, transparent)" stroke-width="${f1(ribbonW)}" stroke-linecap="round"/>`;
        }
      }
    }
    const useRing = h.ring === true || h.style === 'ring';
    for (const ai of (h.atoms || [])) {
      const atom = spec.atoms.find((a) => a.i === ai) || spec.atoms[ai];
      if (atom && atom.isDrawn) {
        const rad = h.r ?? 15;
        inner += `<circle cx="${f1(atom.x)}" cy="${f1(atom.y)}" r="${f1(rad + 5)}" fill="color-mix(in oklab, ${col} 12%, transparent)"/>`;
        inner += `<circle cx="${f1(atom.x)}" cy="${f1(atom.y)}" r="${f1(rad)}" fill="color-mix(in oklab, ${col} 24%, transparent)"${useRing ? ` stroke="${col}" stroke-width="2.2"` : ''}/>`;
      }
    }
    if (inner) hiLayer += `<g class="chem-hi"${tap}>${inner}</g>`;
  }

  const base = renderBaseMolecule(spec, o);

  let ann = '';
  for (const pc of (o.partialCharges || [])) {
    const p = spec.atomAt(pc.atom);
    if (!p) continue;
    const dx = pc.offset?.[0] ?? 0;
    const dy = pc.offset?.[1] ?? -18;
    const rawTxt = String(pc.text || '').replace(/^d\+/i, '\u03b4+').replace(/^d-/i, '\u03b4\u2212');
    const isPos = rawTxt.includes('+');
    const col = pc.tone ? toneColor(pc.tone) : (isPos ? 'var(--sim-series-6)' : 'var(--sim-accent)');
    ann += `<text x="${f1(p.x + dx)}" y="${f1(p.y + dy)}" text-anchor="middle" style="fill:${col};font:800 15px var(--sim-font, sans-serif)">${esc(rawTxt)}</text>`;
  }

  for (const lp of (o.lonePairs || [])) {
    const p = spec.atomAt(lp.atom);
    if (!p) continue;
    const ang = (lp.angleDeg ?? -90) * RAD;
    const dist = lp.dist ?? 15;
    const cx = p.x + Math.cos(ang) * dist;
    const cy = p.y + Math.sin(ang) * dist;
    const px = -Math.sin(ang) * 3.8;
    const py = Math.cos(ang) * 3.8;
    const col = toneColor(lp.tone ?? 'warning');
    if (lp.count === 1) {
      ann += `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="3.2" fill="${col}"/>`;
    } else {
      ann += `<circle cx="${f1(cx + px)}" cy="${f1(cy + py)}" r="3" fill="${col}"/>`;
      ann += `<circle cx="${f1(cx - px)}" cy="${f1(cy - py)}" r="3" fill="${col}"/>`;
    }
  }

  for (const ca of (o.curvedArrows || [])) {
    const p1 = resolveAnchor(spec, ca.from);
    const p2 = resolveAnchor(spec, ca.to);
    ann += curvedArrowSvg(p1, p2, ca);
  }

  let brk = '';
  if (o.brackets) {
    const pad = 2;
    const x0 = pad;
    const y0 = pad;
    const x1 = spec.box.w - pad;
    const y1 = spec.box.h - pad;
    const lip = 12;
    brk += `<path class="chem-bracket" d="M${f1(x0 + lip)} ${f1(y0)}H${f1(x0)}V${f1(y1)}H${f1(x0 + lip)} M${f1(x1 - lip)} ${f1(y0)}H${f1(x1)}V${f1(y1)}H${f1(x1 - lip)}"/>`;
    const lbl = o.brackets.label ?? (o.brackets.kind === 'ts' ? '\u2021' : '');
    if (lbl) {
      brk += `<text x="${f1(x1 + 6)}" y="${f1(y0 + 14)}" style="fill:var(--sim-accent);font:800 17px var(--sim-font, sans-serif)">${esc(lbl)}</text>`;
    }
  }

  const content = `<g class="chem-mol" data-mol="${esc(spec.id)}">${hiLayer}${base}${ann}${brk}</g>`;
  let svg = content;
  if (o.rect) {
    const { x = 0, y = 0, w = spec.box.w, h = spec.box.h } = o.rect;
    const sc = Math.min(w / spec.box.w, h / spec.box.h, o.maxScale ?? 1.45);
    const tx = x + (w - spec.box.w * sc) / 2;
    const ty = y + (h - spec.box.h * sc) / 2;
    svg = `<g transform="translate(${f1(tx)} ${f1(ty)}) scale(${sc.toFixed(3)})">${content}</g>`;
  } else if (o.x != null || o.y != null || o.scale != null) {
    const tx = o.x ?? 0;
    const ty = o.y ?? 0;
    const sc = o.scale ?? 1;
    svg = `<g transform="translate(${f1(tx)} ${f1(ty)}) scale(${sc.toFixed(3)})">${content}</g>`;
  }
  return { svg, over: '' };
}

// ------------------------------------------------------------------ Quill 4-Layer Cushion Substituent Pill

function groupPillSvg(x, y, label, col) {
  const isBig = String(label).length > 2;
  const rx = isBig ? 24 : 15;
  const ry = 14;
  return cushionRect(x - rx, y - ry, rx * 2, ry * 2, 13, col, { stroke: 2 })
    + `<text x="${f1(x)}" y="${f1(y + 5)}" text-anchor="middle" style="fill:var(--sim-bg-deep);font:800 14px var(--sim-font, sans-serif)">${chemTspan(label)}</text>`;
}

// ------------------------------------------------------------------ Newman SVG (4-layer Quill cushion + synced energy curve)

export function newmanSvg(spec, o = {}) {
  const { cx, cy, r, frontBonds, backBonds, dihedralDeg } = spec;
  let inner = '';

  // Subtle dashed rotation guide ring when draggable
  if (o.draggable) {
    inner += `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r * 1.62)}" fill="none" stroke="color-mix(in oklab, var(--sim-accent) 32%, transparent)" stroke-width="2" stroke-dasharray="6 6"/>`;
  }

  // Clean layered back-carbon disc (no oversized circular gloss smudge)
  const backFill = 'color-mix(in oklab, var(--sim-series-5) 22%, var(--sim-bg-surface))';
  const backRim = 'color-mix(in oklab, var(--sim-series-5) 75%, var(--sim-stroke))';
  inner += cushionCircle(cx, cy, r, backFill, { gloss: false, lift: 4 });
  inner += `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" fill="none" stroke="${backRim}" stroke-width="3"/>`;
  inner += `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r - 7)}" fill="none" stroke="color-mix(in oklab, var(--sim-series-5) 24%, transparent)" stroke-width="1.5"/>`;

  // Back bonds (recessed violet-accent)
  const backCol = 'var(--sim-series-5)';
  for (const b of backBonds) {
    inner += `<line x1="${f1(b.x1)}" y1="${f1(b.y1)}" x2="${f1(b.x2)}" y2="${f1(b.y2)}" stroke="${backCol}" stroke-width="3.8" stroke-linecap="round"/>`;
    const gCol = /CH3|Me|Et/i.test(b.label) ? 'var(--sim-series-8)' : 'var(--sim-series-5)';
    inner += groupPillSvg(b.lx, b.ly, b.label, gCol);
  }

  // Dihedral angle arc + degree readout inside back-carbon rim
  if (o.showAngle !== false && dihedralDeg > 4 && dihedralDeg < 356) {
    const ar = r * 0.62;
    const a0 = -90 * RAD;
    const span = Math.min(dihedralDeg, 355);
    const a1 = (-90 + span) * RAD;
    const x0 = cx + Math.cos(a0) * ar;
    const y0 = cy + Math.sin(a0) * ar;
    const x1 = cx + Math.cos(a1) * ar;
    const y1 = cy + Math.sin(a1) * ar;
    const large = span > 180 ? 1 : 0;
    inner += `<path d="M${f1(x0)} ${f1(y0)}A${f1(ar)} ${f1(ar)} 0 ${large} 1 ${f1(x1)} ${f1(y1)}" fill="none" stroke="var(--sim-warning)" stroke-width="3" stroke-dasharray="5 4"/>`;
  }

  // Front Y-bonds (bold primary ink + cushion center hub)
  for (const f of frontBonds) {
    inner += `<line x1="${f1(f.x1)}" y1="${f1(f.y1)}" x2="${f1(f.x2)}" y2="${f1(f.y2)}" stroke="var(--sim-label)" stroke-width="4.4" stroke-linecap="round"/>`;
    const gCol = /CH3|Me|Et/i.test(f.label) ? 'var(--sim-series-2)' : 'var(--sim-series-1)';
    inner += groupPillSvg(f.lx, f.ly, f.label, gCol);
  }
  inner += cushionCircle(cx, cy, 8.5, 'var(--sim-accent)', { lift: 1.5 });

  const tx = o.x ?? 0;
  const ty = o.y ?? 0;
  const sc = o.scale ?? 1;
  const cls = o.draggable ? 'chem-mol chem-newman sv-drag' : 'chem-mol chem-newman';
  return {
    svg: `<g class="${cls}" transform="translate(${f1(tx)} ${f1(ty)}) scale(${sc.toFixed(3)})">${inner}</g>`,
    over: '',
  };
}

/** Synced Newman Torsional Energy Curve E(phi) with Y/X ticks, gridlines, labels & live bead. */
export function newmanEnergyCurveSvg(rect, dihedralOrSpec, barrierKj = null, o = {}) {
  const isSpec = dihedralOrSpec && typeof dihedralOrSpec === 'object';
  const dihedralDeg = isSpec ? dihedralOrSpec.dihedralDeg : Number(dihedralOrSpec ?? 0);
  const profile = isSpec ? (dihedralOrSpec.profile || 'ethane') : (o.profile || 'ethane');
  const maxKj = barrierKj ?? (isSpec ? dihedralOrSpec.maxKj : (profile === 'butane' ? 19.0 : 12.5));
  const yCeiling = profile === 'butane' ? 22 : Math.ceil(maxKj * 1.18);

  const { x, y, w, h } = rect;
  const padL = 42, padR = 16, padT = 38, padB = 34;
  const pw = Math.max(60, w - padL - padR);
  const ph = Math.max(60, h - padT - padB);
  const toX = (deg) => x + padL + (deg / 360) * pw;
  const toY = (kj) => y + padT + (1 - kj / yCeiling) * ph;

  let out = o.panel === false ? '' : panelSvg(rect, 14);

  // Subtle horizontal gridlines + Y ticks
  const yTicks = profile === 'butane' ? [0, 10, 20] : [0, 6, 12];
  for (const val of yTicks) {
    const gy = toY(val);
    if (val > 0) {
      out += `<line x1="${f1(x + padL)}" y1="${f1(gy)}" x2="${f1(x + padL + pw)}" y2="${f1(gy)}" stroke="color-mix(in oklab, var(--sim-stroke) 32%, transparent)" stroke-width="1.2" stroke-dasharray="4 5"/>`;
    }
    out += `<text x="${f1(x + padL - 8)}" y="${f1(gy + 4)}" text-anchor="end" style="fill:var(--sim-label-muted);font:800 14px var(--sim-font, sans-serif)">${val}</text>`;
  }

  // Axes
  out += `<line x1="${f1(x + padL)}" y1="${f1(y + padT - 4)}" x2="${f1(x + padL)}" y2="${f1(y + padT + ph)}" stroke="var(--sim-stroke)" stroke-width="2.2" stroke-linecap="round"/>`;
  out += `<line x1="${f1(x + padL)}" y1="${f1(y + padT + ph)}" x2="${f1(x + padL + pw)}" y2="${f1(y + padT + ph)}" stroke="var(--sim-stroke)" stroke-width="2.2" stroke-linecap="round"/>`;

  // Shaded torsional potential wave
  const pts = [];
  for (let d = 0; d <= 360; d += 4) {
    const eKj = newmanPotentialKj(d, profile, maxKj);
    pts.push([toX(d), toY(eKj)]);
  }
  const dPath = pts.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${f1(px)} ${f1(py)}`).join('');
  const area = `${dPath}L${f1(toX(360))} ${f1(toY(0))}L${f1(toX(0))} ${f1(toY(0))}Z`;
  out += `<path d="${area}" fill="color-mix(in oklab, var(--sim-series-8) 18%, transparent)"/>`;
  out += `<path d="${dPath}" fill="none" stroke="var(--sim-series-8)" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>`;

  // Conformation callout labels on curve (generous vertical clearance above bead)
  if (profile === 'butane') {
    out += `<text x="${f1(toX(180))}" y="${f1(toY(0) - 18)}" text-anchor="middle" style="fill:var(--sim-good);font:800 14px var(--sim-font, sans-serif)">Anti</text>`;
    out += `<text x="${f1(toX(60))}" y="${f1(toY(3.8) - 18)}" text-anchor="middle" style="fill:var(--sim-accent);font:800 14px var(--sim-font, sans-serif)">Gauche</text>`;
    out += `<text x="${f1(toX(300))}" y="${f1(toY(3.8) - 18)}" text-anchor="middle" style="fill:var(--sim-accent);font:800 14px var(--sim-font, sans-serif)">Gauche</text>`;
    out += `<text x="${f1(toX(120))}" y="${f1(toY(16.0) - 9)}" text-anchor="middle" style="fill:var(--sim-label-muted);font:800 14px var(--sim-font, sans-serif)">Ecl.</text>`;
  }

  // X ticks
  const xTicks = w >= 280 ? [0, 60, 120, 180, 240, 300, 360] : [0, 60, 180, 300, 360];
  for (const d of xTicks) {
    const tx = toX(d);
    out += `<line x1="${f1(tx)}" y1="${f1(y + padT + ph)}" x2="${f1(tx)}" y2="${f1(y + padT + ph + 4)}" stroke="var(--sim-stroke)" stroke-width="1.8"/>`;
    out += `<text x="${f1(tx)}" y="${f1(y + padT + ph + 18)}" text-anchor="middle" style="fill:var(--sim-label-muted);font:800 14px var(--sim-font, sans-serif)">${d}\u00b0</text>`;
  }

  // Title (well above peak)
  out += `<text x="${f1(x + padL + pw / 2)}" y="${f1(y + 21)}" text-anchor="middle" style="fill:var(--sim-label);font:800 14px var(--sim-font-display, sans-serif)">Potential Energy (kJ/mol)</text>`;

  // Live glowing bead at current dihedralDeg
  const phi = ((dihedralDeg % 360) + 360) % 360;
  const eNow = newmanPotentialKj(phi, profile, maxKj);
  const eRel = maxKj > 0 ? eNow / maxKj : 0;
  const bx = toX(phi);
  const by = toY(eNow);
  const col = eRel > 0.72 ? 'var(--sim-series-6)' : (eRel < 0.25 ? 'var(--sim-good)' : 'var(--sim-warning)');
  out += `<line x1="${f1(bx)}" y1="${f1(by)}" x2="${f1(bx)}" y2="${f1(toY(0))}" stroke="${col}" stroke-width="2" stroke-dasharray="4 4"/>`;
  out += `<circle cx="${f1(bx)}" cy="${f1(by)}" r="13" fill="color-mix(in oklab, ${col} 26%, transparent)"/>`;
  out += cushionCircle(bx, by, 7.5, col, { lift: 1.5 });
  return out;
}

// ------------------------------------------------------------------ Fischer SVG

export function fischerSvg(spec, o = {}) {
  const { cx, top, bottom, topY, bottomY, backbone, rows, stereoClass } = spec;
  let inner = '';
  inner += `<line x1="${f1(backbone.x)}" y1="${f1(backbone.y1)}" x2="${f1(backbone.x)}" y2="${f1(backbone.y2)}" stroke="var(--sim-label)" stroke-width="3.2" stroke-linecap="round"/>`;
  inner += `<text x="${f1(cx)}" y="${f1(topY + 4)}" text-anchor="middle" style="fill:var(--sim-accent);font:800 16px var(--sim-font, sans-serif)">${chemTspan(top)}</text>`;
  inner += `<text x="${f1(cx)}" y="${f1(bottomY + 6)}" text-anchor="middle" style="fill:var(--sim-label);font:800 16px var(--sim-font, sans-serif)">${chemTspan(bottom)}</text>`;

  rows.forEach((row, idx) => {
    const isLast = idx === rows.length - 1;
    inner += `<line x1="${f1(row.x1)}" y1="${f1(row.y)}" x2="${f1(row.x2)}" y2="${f1(row.y)}" stroke="var(--sim-label)" stroke-width="3.2" stroke-linecap="round"/>`;
    inner += `<circle cx="${f1(cx)}" cy="${f1(row.y)}" r="4" fill="var(--sim-accent)"/>`;
    const lCol = /OH|HO/i.test(row.left) ? 'var(--sim-series-6)' : 'var(--sim-label)';
    const rCol = /OH|HO/i.test(row.right) ? 'var(--sim-series-6)' : 'var(--sim-label)';
    if (isLast && o.highlightStereo !== false && stereoClass) {
      const hx = stereoClass === 'D' ? row.rx + 14 : row.lx - 14;
      inner += `<circle cx="${f1(hx)}" cy="${f1(row.y)}" r="17" fill="color-mix(in oklab, var(--sim-good) 24%, transparent)" stroke="var(--sim-good)" stroke-width="2.2"/>`;
    }
    inner += `<text x="${f1(row.lx)}" y="${f1(row.y + 5)}" text-anchor="end" style="fill:${lCol};font:800 15px var(--sim-font, sans-serif)">${chemTspan(row.left)}</text>`;
    inner += `<text x="${f1(row.rx)}" y="${f1(row.y + 5)}" text-anchor="start" style="fill:${rCol};font:800 15px var(--sim-font, sans-serif)">${chemTspan(row.right)}</text>`;
    if (row.label) {
      inner += `<text x="${f1(cx + 7)}" y="${f1(row.y - 7)}" text-anchor="start" style="fill:var(--sim-label-muted);font:800 14px var(--sim-font, sans-serif)">${esc(row.label)}</text>`;
    }
  });

  const tx = o.x ?? 0;
  const ty = o.y ?? 0;
  const sc = o.scale ?? 1;
  return {
    svg: `<g class="chem-mol chem-fischer" transform="translate(${f1(tx)} ${f1(ty)}) scale(${sc.toFixed(3)})">${inner}</g>`,
    over: '',
  };
}

// ------------------------------------------------------------------ Haworth SVG

export function haworthSvg(spec, o = {}) {
  const { verts, frontEdgeIndices, anchors } = spec;
  const n = verts.length;
  let inner = '';

  // Subtle translucent ring plane shading so 3D perspective reads immediately
  const poly = verts.map((v) => `${f1(v.x)},${f1(v.y)}`).join(' ');
  inner += `<polygon points="${poly}" fill="color-mix(in oklab, var(--sim-series-1) 10%, transparent)"/>`;

  for (let i = 0; i < n; i++) {
    const a = verts[i];
    const b = verts[(i + 1) % n];
    const isFront = frontEdgeIndices.includes(i) && frontEdgeIndices.includes((i + 1) % n);
    if (isFront) {
      inner += `<line x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}" stroke="var(--sim-label)" stroke-width="6.5" stroke-linecap="round"/>`;
    } else if (frontEdgeIndices.includes(i) || frontEdgeIndices.includes((i + 1) % n)) {
      const frontV = frontEdgeIndices.includes(i) ? a : b;
      const sideV = frontV === a ? b : a;
      const dx = frontV.x - sideV.x;
      const dy = frontV.y - sideV.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * 3.4;
      const ny = (dx / len) * 3.4;
      inner += `<polygon points="${f1(sideV.x)},${f1(sideV.y)} ${f1(frontV.x + nx)},${f1(frontV.y + ny)} ${f1(frontV.x - nx)},${f1(frontV.y - ny)}" fill="var(--sim-label)"/>`;
    } else {
      inner += `<line x1="${f1(a.x)}" y1="${f1(a.y)}" x2="${f1(b.x)}" y2="${f1(b.y)}" stroke="var(--sim-label)" stroke-width="2.8" stroke-linecap="round"/>`;
    }
  }

  for (const a of anchors) {
    if (a.isO) {
      inner += cushionCircle(a.x, a.y, 13, 'var(--sim-series-6)', { lift: 1.5 });
      inner += `<text x="${f1(a.x)}" y="${f1(a.y + 5)}" text-anchor="middle" style="fill:var(--sim-bg-deep);font:800 15px var(--sim-font, sans-serif)">O</text>`;
      continue;
    }
    if (a.anomeric && o.highlightAnomer !== false) {
      const target = (a.up && /OH/i.test(a.up.label)) ? a.up : (a.down && /OH/i.test(a.down.label) ? a.down : null);
      if (target) {
        const hy = target === a.up ? target.ly - 6 : target.ly - 4;
        inner += `<rect x="${f1(target.x - 19)}" y="${f1(hy - 12)}" width="38" height="24" rx="12" fill="color-mix(in oklab, var(--sim-accent) 22%, transparent)" stroke="var(--sim-accent)" stroke-width="2"/>`;
      }
      inner += `<circle cx="${f1(a.x)}" cy="${f1(a.y)}" r="5" fill="var(--sim-accent)"/>`;
    }
    if (a.up) {
      const col = /OH/i.test(a.up.label) ? 'var(--sim-series-6)' : 'var(--sim-label)';
      inner += `<line x1="${f1(a.up.x)}" y1="${f1(a.up.y1)}" x2="${f1(a.up.x)}" y2="${f1(a.up.y2)}" stroke="var(--sim-label)" stroke-width="2.6" stroke-linecap="round"/>`;
      inner += `<text x="${f1(a.up.x)}" y="${f1(a.up.ly - 2)}" text-anchor="middle" style="fill:${col};font:800 14px var(--sim-font, sans-serif)">${chemTspan(a.up.label)}</text>`;
    }
    if (a.down) {
      const col = /OH/i.test(a.down.label) ? 'var(--sim-series-6)' : 'var(--sim-label)';
      inner += `<line x1="${f1(a.down.x)}" y1="${f1(a.down.y1)}" x2="${f1(a.down.x)}" y2="${f1(a.down.y2)}" stroke="var(--sim-label)" stroke-width="2.6" stroke-linecap="round"/>`;
      inner += `<text x="${f1(a.down.x)}" y="${f1(a.down.ly + 2)}" text-anchor="middle" style="fill:${col};font:800 14px var(--sim-font, sans-serif)">${chemTspan(a.down.label)}</text>`;
    }
    if (o.showNumbers !== false && a.id && /^C\d/.test(a.id)) {
      const nx = a.id === 'C1' ? a.x + 14 : a.id === 'C4' ? a.x - 15 : a.x + (a.x >= spec.cx ? 14 : -14);
      const ny = a.id === 'C1' || a.id === 'C4' ? a.y + 4 : (a.y < spec.cy ? a.y - 8 : a.y + 13);
      inner += `<text x="${f1(nx)}" y="${f1(ny)}" text-anchor="middle" style="fill:var(--sim-label-muted);font:800 14px var(--sim-font, sans-serif)">${esc(a.id)}</text>`;
    }
  }

  const tx = o.x ?? 0;
  const ty = o.y ?? 0;
  const sc = o.scale ?? 1;
  return {
    svg: `<g class="chem-mol chem-haworth" transform="translate(${f1(tx)} ${f1(ty)}) scale(${sc.toFixed(3)})">${inner}</g>`,
    over: '',
  };
}

// ================================================================== Native Quill Canvas2D Renderers (SimAtom + SimLook)

const isDayCanvas = (c) => luma(c.bgDeep) > 0.5;

function canvasBallInk(c, bg) {
  const light = luma(c.label) > luma(c.bgDeep) ? c.label : c.bgDeep;
  return contrast(bg, light) >= 2.6 ? light : inkOn(c, bg);
}

/** Unified Quill element palette extending SimAtom.atomTone for organic/inorganic SMILES. */
export function chemAtomTone(c, sym) {
  const el = String(sym || 'C');
  switch (el) {
    case 'Br': return mix(c.s8, c.s6, 0.35);
    case 'F':  return c.s3;
    case 'I':  return c.s5;
    case 'P':  return c.s2;
    case 'B':  return c.s4;
    case 'Fe': return mix(c.s6, c.s8, 0.45);
    default:   return simAtomTone(c, el);
  }
}

function drawSubLabel(ctx, c, text, x, y, size, col) {
  ctx.save();
  ctx.fillStyle = col;
  ctx.textBaseline = 'middle';
  const raw = String(text).replace(/[\u2080-\u2089]/g, (d) => String(d.charCodeAt(0) - 0x2080));
  if (!/[A-Za-z]\d/.test(raw)) {
    ctx.font = font(c, 700, size, true);
    ctx.textAlign = 'center';
    ctx.fillText(raw, x, y + size * 0.04);
    ctx.restore();
    return;
  }
  const subSz = Math.max(9, Math.round(size * 0.68));
  const tokens = [];
  const re = /([A-Za-z\u2212]+|\d+|[+-])/g;
  let m;
  let total = 0;
  while ((m = re.exec(raw)) !== null) {
    const seg = m[0];
    const isSub = /^\d+$/.test(seg);
    const isSup = /^[+-]$/.test(seg) && m.index === raw.length - 1;
    ctx.font = font(c, 700, (isSub || isSup) ? subSz : size, true);
    const w = ctx.measureText(seg).width;
    tokens.push({ seg, isSub, isSup, w });
    total += w;
  }
  let cx = x - total / 2;
  ctx.textAlign = 'left';
  for (const tk of tokens) {
    ctx.font = font(c, 700, (tk.isSub || tk.isSup) ? subSz : size, true);
    const dy = tk.isSub ? size * 0.24 : tk.isSup ? -size * 0.28 : size * 0.02;
    ctx.fillText(tk.seg, cx, y + dy);
    cx += tk.w;
  }
  ctx.restore();
}

/** Chunky Quill curved electron-pushing arrow (pair or fishhook) on Canvas2D. */
export function drawCurvedArrow(ctx, c, p1, p2, o = {}) {
  if (!p1 || !p2) return;
  const col = o.color || c.s6;
  const bend = o.bend ?? 28;
  const mx = (p1.x + p2.x) / 2;
  const my = (p1.y + p2.y) / 2;
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const cx = mx + nx * bend;
  const cy = my + ny * bend;

  const pad = o.pad ?? 8;
  const d0 = Math.hypot(cx - p1.x, cy - p1.y) || 1;
  const d1 = Math.hypot(p2.x - cx, p2.y - cy) || 1;
  const sx = p1.x + ((cx - p1.x) / d0) * pad;
  const sy = p1.y + ((cy - p1.y) / d0) * pad;
  const ex = p2.x - ((p2.x - cx) / d1) * pad;
  const ey = p2.y - ((p2.y - cy) / d1) * pad;

  const ang = Math.atan2(ey - cy, ex - cx);
  const hl = o.headLen ?? 11;
  const sp = 0.46;
  const bx1 = ex - Math.cos(ang - sp) * hl;
  const by1 = ey - Math.sin(ang - sp) * hl;
  const bx2 = ex - Math.cos(ang + sp) * hl;
  const by2 = ey - Math.sin(ang + sp) * hl;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Subtle glow behind mechanism arrow on night theme
  if (!isDayCanvas(c) && lookOf().gloss > 0) {
    ctx.strokeStyle = alpha(col, 0.28);
    ctx.lineWidth = (o.width ?? 3.4) + 5;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(cx, cy, ex, ey);
    ctx.stroke();
  }
  ctx.strokeStyle = col;
  ctx.lineWidth = o.width ?? 3.4;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.quadraticCurveTo(cx, cy, ex, ey);
  ctx.stroke();

  if (o.kind === 'fishhook') {
    const side = bend >= 0 ? [bx1, by1] : [bx2, by2];
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(side[0], side[1]);
    ctx.stroke();
  } else {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(bx1, by1);
    ctx.lineTo(bx2, by2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Render any chemLayoutSpec(smiles) on Canvas2D using SimAtom's unified tactile Quill
 * material (drawBond + drawBall + drawFocus + atomTone) in either:
 *   style: 'quill'     - chunky lit skeletal framework + SimAtom spheres on heteroatoms & terminal groups + ivory H satellites
 *   style: 'ballStick' - full SimAtom Ball-and-Stick spheres on every heavy atom + bonded H satellites
 *
 * Returns { scale, tx, ty, atomPt(idx), bondMidPt(a, b) } in canvas design coordinates.
 */
export function drawSmilesMolecule(ctx, c, spec, rect, o = {}) {
  const style = o.style || 'quill';
  const pad = o.pad ?? 28;
  const availW = Math.max(40, rect.w - pad * 2);
  const availH = Math.max(40, rect.h - pad * 2);
  const sc = Math.min(availW / spec.box.w, availH / spec.box.h, o.maxScale ?? 2.2);
  const tx = rect.x + (rect.w - spec.box.w * sc) / 2;
  const ty = rect.y + (rect.h - spec.box.h * sc) / 2;

  const byId = new Map(spec.atoms.map((a) => [a.i, a]));
  const mapPt = (a) => ({ x: tx + a.x * sc, y: ty + a.y * sc });
  const atomPt = (idx) => {
    const a = byId.get(idx) || spec.atoms[idx];
    return a ? mapPt(a) : null;
  };
  const bondMidPt = (ia, ib) => {
    const p = atomPt(ia);
    const q = atomPt(ib);
    if (!p || !q) return null;
    return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  };

  // Neighbour map for orienting bonded H satellite spheres naturally away from parent bonds
  const nbrs = new Map();
  for (const a of spec.atoms) nbrs.set(a.i, []);
  for (const b of spec.bonds) {
    if (nbrs.has(b.a)) nbrs.get(b.a).push(b.b);
    if (nbrs.has(b.b)) nbrs.get(b.b).push(b.a);
  }

  const bondW = Math.max(4.5, Math.min(9.5, sc * 5.2));
  const ballR = (el) => {
    const base = style === 'ballStick'
      ? (el === 'C' ? 14.5 : el === 'O' || el === 'N' ? 15.5 : 16.5)
      : (el === 'C' ? 15.5 : 16.5);
    return Math.max(10.5, Math.min(20, base * Math.sqrt(sc / 1.45)));
  };

  ctx.save();

  // 1. Functional-group atmospheric highlight ribbons & focus halos
  for (const h of (o.highlights || [])) {
    const col = h.color || c.accent;
    const rw = h.width ?? bondW * 3.2;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const pair of (h.bonds || [])) {
      const p = atomPt(pair[0]);
      const q = atomPt(pair[1]);
      if (!p || !q) continue;
      ctx.strokeStyle = alpha(col, 0.10);
      ctx.lineWidth = rw + 6;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
      ctx.strokeStyle = alpha(col, isDayCanvas(c) ? 0.30 : 0.26);
      ctx.lineWidth = rw * 0.82;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
    for (const ai of (h.atoms || [])) {
      const p = atomPt(ai);
      if (p) drawFocus(ctx, c, p.x, p.y, ballR('O') * 1.05, 0.9);
    }
    ctx.restore();
  }

  // 2. Chunky SimAtom.drawBond sticks (single, double, triple, aromatic, wedge/dash)
  for (const b of spec.bonds) {
    const a = byId.get(b.a);
    const q = byId.get(b.b);
    if (!a || !q || !a.isDrawn || !q.isDrawn) continue;
    const p = mapPt(a);
    const r = mapPt(q);
    if (b.wedge === 'up') {
      const dx = r.x - p.x, dy = r.y - p.y, len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * (bondW * 0.95), ny = (dx / len) * (bondW * 0.95);
      ctx.fillStyle = mix(c.label, c.bgSurface, 0.35);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(r.x + nx, r.y + ny);
      ctx.lineTo(r.x - nx, r.y - ny);
      ctx.closePath();
      ctx.fill();
    } else if (b.wedge === 'down') {
      const dx = r.x - p.x, dy = r.y - p.y, len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      ctx.strokeStyle = mix(c.label, c.bgSurface, 0.35);
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      for (let k = 1; k <= 5; k++) {
        const u = k / 5;
        const hw = u * bondW * 0.95;
        const mx = p.x + dx * u, my = p.y + dy * u;
        ctx.beginPath();
        ctx.moveTo(mx + nx * hw, my + ny * hw);
        ctx.lineTo(mx - nx * hw, my - ny * hw);
        ctx.stroke();
      }
    } else {
      const ord = b.order === 1.5 ? 1 : Math.round(b.order);
      // Ring C=C: classic skeletal style - full outer stick + shorter inner line toward ring centre
      const ring = ord === 2 ? spec.rings.find((rg) => {
        const rcx = tx + rg.cx * sc, rcy = ty + rg.cy * sc, rr0 = rg.r * sc;
        const d1 = Math.hypot(p.x - rcx, p.y - rcy), d2 = Math.hypot(r.x - rcx, r.y - rcy);
        return Math.abs(d1 - rr0) < rr0 * 0.2 && Math.abs(d2 - rr0) < rr0 * 0.2;
      }) : null;
      if (ring) {
        const rcx = tx + ring.cx * sc, rcy = ty + ring.cy * sc;
        drawBond(ctx, c, p.x, p.y, r.x, r.y, { order: 1, w: bondW });
        const mx = (p.x + r.x) / 2, my = (p.y + r.y) / 2;
        const vx = rcx - mx, vy = rcy - my, vd = Math.hypot(vx, vy) || 1;
        const off = bondW * 1.7;
        const ix = (vx / vd) * off, iy = (vy / vd) * off;
        const k = 0.2;
        drawBond(ctx, c,
          p.x + (r.x - p.x) * k + ix, p.y + (r.y - p.y) * k + iy,
          r.x + (p.x - r.x) * k + ix, r.y + (p.y - r.y) * k + iy,
          { order: 1, w: bondW * 0.7 });
      } else {
        drawBond(ctx, c, p.x, p.y, r.x, r.y, { order: ord, w: bondW });
      }
    }
  }

  // Smooth rounded joint caps on bare skeletal carbon vertices (style === 'quill')
  if (style === 'quill') {
    const jointCol = mix(c.label, c.bgSurface, 0.42);
    for (const a of spec.atoms) {
      if (!a.isDrawn || a.el !== 'C' || (a.isTerminal && o.showTerminal !== false)) continue;
      const p = mapPt(a);
      ctx.beginPath();
      ctx.arc(p.x, p.y, bondW * 0.52, 0, Math.PI * 2);
      ctx.fillStyle = jointCol;
      ctx.fill();
    }
  }

  // Aromatic ring inner delocalised pi ring (chunky lit Quill ring!)
  for (const rg of spec.rings) {
    if (!rg.aromatic) continue;
    const rcx = tx + rg.cx * sc;
    const rcy = ty + rg.cy * sc;
    const rad = rg.r * sc * 0.62;
    if (o.glowAromatic) drawFocus(ctx, c, rcx, rcy, rad * 0.95, 0.7);
    ctx.save();
    ctx.beginPath();
    ctx.arc(rcx, rcy, rad, 0, Math.PI * 2);
    ctx.strokeStyle = o.glowAromatic ? alpha(c.s5, 0.9) : mix(c.label, c.bgSurface, 0.36);
    ctx.lineWidth = Math.max(3, bondW * 0.62);
    if (o.dashedAromatic) ctx.setLineDash([7, 5]);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Bonded ivory H satellites on heteroatoms (OH, NH) matching SimAtom sugar style!
  const hSatellites = o.hSatellites !== false;
  const hNodes = [];
  if (hSatellites) {
    for (const a of spec.atoms) {
      if (!a.isDrawn || a.el === 'C' || !a.hydrogens) continue;
      const p = mapPt(a);
      const ns = (nbrs.get(a.i) || []).map((id) => atomPt(id)).filter(Boolean);
      let vx = 0, vy = 0;
      for (const n of ns) {
        const dx = p.x - n.x, dy = p.y - n.y, d = Math.hypot(dx, dy) || 1;
        vx += dx / d; vy += dy / d;
      }
      if (Math.hypot(vx, vy) < 0.01) { vx = 0; vy = -1; }
      const baseAng = Math.atan2(vy, vx);
      const rA = ballR(a.el);
      const rH = Math.max(9.5, rA * 0.66);
      const dist = rA + rH + bondW * 0.95;
      const hCnt = Math.min(2, a.hydrogens);
      for (let k = 0; k < hCnt; k++) {
        const ang = hCnt === 1 ? baseAng : baseAng + (k === 0 ? -0.58 : 0.58);
        const hx = p.x + Math.cos(ang) * dist;
        const hy = p.y + Math.sin(ang) * dist;
        drawBond(ctx, c, p.x, p.y, hx, hy, { order: 1, w: bondW * 0.78 });
        hNodes.push({ x: hx, y: hy, r: rH });
      }
    }
  }

  // 4. Tactile SimAtom.drawBall spheres on atoms
  for (const a of spec.atoms) {
    if (!a.isDrawn) continue;
    const isBareCarbon = a.el === 'C' && (!a.isTerminal || o.showTerminal === false) && a.charge === 0;
    if (style === 'quill' && isBareCarbon) continue;
    const p = mapPt(a);
    const isTermMe = a.el === 'C' && a.isTerminal && a.hydrogens === 3 && o.showTerminal !== false;
    const r = isTermMe ? Math.max(15, ballR('C') * 1.16) : ballR(a.el);
    const col = chemAtomTone(c, a.el);
    drawBall(ctx, c, p.x, p.y, r, col, { profile: 'rich' });
    const lbl = isTermMe ? 'CH3'
      : (!hSatellites && a.el !== 'C' && a.hydrogens > 0) ? `${a.el}${a.hydrogens === 1 ? 'H' : `H${a.hydrogens}`}`
      : a.el;
    const fSize = Math.max(11, Math.round(r * (lbl.length > 2 ? 0.64 : lbl.length === 2 ? 0.76 : 0.96)));
    drawSubLabel(ctx, c, lbl, p.x, p.y, fSize, canvasBallInk(c, col));
  }

  // Draw H satellite spheres on top of their bonds
  for (const hn of hNodes) {
    const col = chemAtomTone(c, 'H');
    drawBall(ctx, c, hn.x, hn.y, hn.r, col, { profile: 'rich' });
    drawSubLabel(ctx, c, 'H', hn.x, hn.y, Math.max(10, Math.round(hn.r * 0.96)), canvasBallInk(c, col));
  }

  // 5. Optional curved mechanism arrows, lone pairs, partial charges & square brackets
  let ctrX = 0, ctrY = 0, ctrN = 0;
  for (const a of spec.atoms) { if (a.isDrawn) { const q = mapPt(a); ctrX += q.x; ctrY += q.y; ctrN++; } }
  if (ctrN) { ctrX /= ctrN; ctrY /= ctrN; }
  for (const lp of (o.lonePairs || [])) {
    const p = atomPt(lp.atom);
    if (!p) continue;
    const ang = (lp.angleDeg ?? -90) * RAD;
    const dist = lp.dist ?? (ballR('O') + 8);
    const cx = p.x + Math.cos(ang) * dist;
    const cy = p.y + Math.sin(ang) * dist;
    const px = -Math.sin(ang) * 4.5, py = Math.cos(ang) * 4.5;
    drawBall(ctx, c, cx + px, cy + py, 3.6, c.s2);
    drawBall(ctx, c, cx - px, cy - py, 3.6, c.s2);
  }

  for (const pc of (o.partialCharges || [])) {
    const p = atomPt(pc.atom);
    if (!p) continue;
    const dx = pc.offset?.[0] ?? 0;
    const dy = pc.offset?.[1] ?? -(ballR('C') + 14);
    const txt = String(pc.text || '').replace(/^d\+/i, '\u03b4+').replace(/^d-/i, '\u03b4\u2212');
    const col = txt.includes('+') ? c.s6 : c.accent;
    drawSubLabel(ctx, c, txt, p.x + dx, p.y + dy, 15, col);
  }

  for (const ca of (o.curvedArrows || [])) {
    const p1 = ca.from?.bond ? bondMidPt(ca.from.bond[0], ca.from.bond[1]) : (typeof ca.from?.atom === 'number' ? atomPt(ca.from.atom) : ca.from);
    const p2 = ca.to?.bond ? bondMidPt(ca.to.bond[0], ca.to.bond[1]) : (typeof ca.to?.atom === 'number' ? atomPt(ca.to.atom) : ca.to);
    let bend = ca.bend ?? 22;
    let a1 = p1, a2 = p2;
    if (ca.outward && p1 && p2 && ctrN) {
      const mx = (p1.x + p2.x) / 2 - ctrX, my = (p1.y + p2.y) / 2 - ctrY;
      const dx = p2.x - p1.x, dy = p2.y - p1.y;
      bend = Math.sign((-dy) * mx + dx * my || 1) * Math.abs(bend);
      // Lift start/end just outside the ring edge so arrows never crowd the bonds
      const lift = ca.lift ?? bondW * 1.2;
      const off = (q) => { const vx = q.x - ctrX, vy = q.y - ctrY, d = Math.hypot(vx, vy) || 1; return { x: q.x + (vx / d) * lift, y: q.y + (vy / d) * lift }; };
      a1 = off(p1); a2 = off(p2);
    }
    drawCurvedArrow(ctx, c, a1, a2, { bend, color: ca.color || c.s6, pad: ca.pad ?? 6, kind: ca.kind, width: ca.width, headLen: ca.headLen });
  }

  if (o.brackets) {
    let minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
    for (const a of spec.atoms) {
      if (!a.isDrawn) continue;
      const q = mapPt(a);
      minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y);
      minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x);
    }
    const hug = o.brackets.pad ?? 18;
    const bx0 = Math.max(rect.x + 4, minX - hug - 6), bx1 = Math.min(rect.x + rect.w - 4, maxX + hug + 6);
    const by0 = minY - hug, by1 = maxY + hug;
    const lip = 10;
    ctx.save();
    ctx.strokeStyle = alpha(c.labelMuted, 0.85);
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(bx0 + lip, by0); ctx.lineTo(bx0, by0); ctx.lineTo(bx0, by1); ctx.lineTo(bx0 + lip, by1);
    ctx.moveTo(bx1 - lip, by0); ctx.lineTo(bx1, by0); ctx.lineTo(bx1, by1); ctx.lineTo(bx1 - lip, by1);
    ctx.stroke();
    const lbl = o.brackets.label ?? (o.brackets.kind === 'ts' ? '\u2021' : '');
    if (lbl) drawSubLabel(ctx, c, lbl, bx1 + 11, by0 + 10, 18, c.accent);
    ctx.restore();
  }

  ctx.restore();
  return { scale: sc, tx, ty, atomPt, bondMidPt };
}

/** Tactile SimAtom-styled Newman projection on Canvas2D (no grey gloss smudge!). */
export function drawNewman(ctx, c, spec, o = {}) {
  const ox = o.x ?? 0;
  const oy = o.y ?? 0;
  const cx = ox + spec.cx;
  const cy = oy + spec.cy;
  const { r, frontBonds, backBonds, dihedralDeg } = spec;

  ctx.save();
  // Subtle dashed rotation guide ring
  if (o.draggable) {
    ctx.save();
    ctx.strokeStyle = alpha(c.accent, 0.34);
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.66, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Back bonds (behind back carbon disc rim)
  for (const b of backBonds) {
    drawBond(ctx, c, ox + b.x1, oy + b.y1, ox + b.lx, oy + b.ly, { order: 1, w: 6.5, dim: 0.2 });
  }

  // Warm steric-clash glow when the two CH3 groups approach syn-eclipsed (0 deg)
  const phiN = ((dihedralDeg % 360) + 360) % 360;
  const synD = Math.min(phiN, 360 - phiN);
  const fMe = frontBonds.find((f) => /CH3|Me|Et/i.test(f.label));
  const bMe = backBonds.find((b) => /CH3|Me|Et/i.test(b.label));
  if (synD < 50 && fMe && bMe) {
    const k = 1 - synD / 50;
    const gx = ox + (fMe.lx + bMe.lx) / 2, gy = oy + (fMe.ly + bMe.ly) / 2;
    const gr = 46 + 14 * k;
    ctx.save();
    const g = ctx.createRadialGradient(gx, gy, 4, gx, gy, gr);
    g.addColorStop(0, alpha(c.s6, 0.55 * k));
    g.addColorStop(1, alpha(c.s6, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(gx, gy, gr, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Back carbon sphere - genuine SimAtom drawBall (slate-violet, subtle depth)
  const backCol = mix(c.s5, c.bgSurface, isDayCanvas(c) ? 0.55 : 0.42);
  drawBall(ctx, c, cx, cy, r, backCol, { profile: 'rich' });

  // Back substituent balls
  for (const b of backBonds) {
    const isMe = /CH3|Me|Et/i.test(b.label);
    const col = isMe ? c.s8 : mix(c.s5, c.label, 0.35);
    const br = isMe ? 23 : 17;
    if (isMe && o.draggable && o.dragHalo !== false) {
      drawFocus(ctx, c, ox + b.lx, oy + b.ly, br + 6, o.dragging ? 1 : 0.7);
      ctx.save();
      ctx.strokeStyle = alpha(c.accent, o.dragging ? 0.95 : 0.7);
      ctx.lineWidth = 2.4;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.arc(ox + b.lx, oy + b.ly, br + 7, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    drawBall(ctx, c, ox + b.lx, oy + b.ly, br, col, { profile: 'rich' });
    drawSubLabel(ctx, c, b.label, ox + b.lx, oy + b.ly, isMe ? 13 : 14, canvasBallInk(c, col));
  }

  // Dihedral angle arc inside back carbon
  if (o.showAngle !== false && dihedralDeg > 4 && dihedralDeg < 356) {
    ctx.save();
    ctx.strokeStyle = c.s2;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.62, -Math.PI / 2, (-90 + Math.min(dihedralDeg, 355)) * RAD);
    ctx.stroke();
    ctx.restore();
  }

  // Front Y-bonds + tactile front substituent balls + front carbon hub
  for (const f of frontBonds) {
    drawBond(ctx, c, ox + f.x1, oy + f.y1, ox + f.lx, oy + f.ly, { order: 1, w: 7.5 });
  }
  for (const f of frontBonds) {
    const isMe = /CH3|Me|Et/i.test(f.label);
    const col = isMe ? c.s2 : chemAtomTone(c, 'H');
    const br = isMe ? 24 : 18;
    drawBall(ctx, c, ox + f.lx, oy + f.ly, br, col, { profile: 'rich' });
    drawSubLabel(ctx, c, f.label, ox + f.lx, oy + f.ly, isMe ? 14 : 14, canvasBallInk(c, col));
  }
  drawBall(ctx, c, cx, cy, 10, c.accent, { profile: 'rich' });

  // Crisp dihedral arc on the guide ring + readout tag at its midpoint
  if (o.showAngle !== false && o.draggable && phiN > 4 && phiN < 356) {
    const ra = r * 1.66;
    const a0 = -Math.PI / 2, a1 = (-90 + phiN) * RAD;
    ctx.save();
    ctx.strokeStyle = c.s2;
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx, cy, ra, a0, a1); ctx.stroke();
    const am = (a0 + a1) / 2;
    const tx = cx + Math.cos(am) * (ra + 44), ty = cy + Math.sin(am) * (ra + 44);
    const txt = `\u03c6 ${Math.round(phiN)}\u00b0`;
    ctx.font = font(c, 800, 14, true);
    const tw = ctx.measureText(txt).width + 16;
    rr(ctx, tx - tw / 2, ty - 12, tw, 24, 12);
    ctx.fillStyle = c.bgSurface;
    ctx.fill();
    ctx.strokeStyle = alpha(c.s2, 0.85);
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = c.label;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, tx, ty + 0.5);
    ctx.restore();
  }
  ctx.restore();
}

/** Clean translucent Quill panel plotting Newman torsional energy E(phi) (ethane or butane). */
export function drawNewmanEnergyCurve(ctx, c, rect, spec) {
  const { x, y, w, h } = rect;
  const profile = spec.profile || 'butane';
  const maxKj = spec.maxKj || (profile === 'butane' ? 19.0 : 12.5);
  const yCeil = profile === 'butane' ? 22 : Math.ceil(maxKj * 1.18);

  drawCard(ctx, c, x, y, w, h, 0.94, { r: 16 });

  const padL = 42, padR = 16, padT = 42, padB = 34;
  const pw = w - padL - padR;
  const ph = h - padT - padB;
  const toX = (deg) => x + padL + (deg / 360) * pw;
  const toY = (kj) => y + padT + (1 - kj / yCeil) * ph;

  ctx.save();
  // Panel title (Fredoka)
  ctx.font = font(c, 700, 16, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Potential Energy (kJ/mol)', x + w / 2, y + 21);

  // Horizontal dashed gridlines & Y ticks
  const yTicks = profile === 'butane' ? [0, 10, 20] : [0, 6, 12];
  ctx.font = font(c, 700, 14);
  ctx.textAlign = 'right';
  for (const v of yTicks) {
    const gy = toY(v);
    if (v > 0) {
      ctx.save();
      ctx.strokeStyle = alpha(c.stroke, 0.45);
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 5]);
      ctx.beginPath(); ctx.moveTo(x + padL, gy); ctx.lineTo(x + padL + pw, gy); ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = c.labelMuted;
    ctx.fillText(String(v), x + padL - 8, gy);
  }

  // Axes
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + padL, y + padT - 4);
  ctx.lineTo(x + padL, y + padT + ph);
  ctx.lineTo(x + padL + pw, y + padT + ph);
  ctx.stroke();

  // Filled area + smooth bold curve
  ctx.beginPath();
  for (let d = 0; d <= 360; d += 4) {
    const px = toX(d), py = toY(newmanPotentialKj(d, profile, maxKj));
    if (d === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.save();
  ctx.lineTo(toX(360), toY(0));
  ctx.lineTo(toX(0), toY(0));
  ctx.closePath();
  ctx.fillStyle = alpha(c.s8, 0.16);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = c.s8;
  ctx.lineWidth = 3.4;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Conformation markers
  if (profile === 'butane') {
    const tag = (txt, tx, ty, col, align = 'center') => {
      ctx.save();
      ctx.font = font(c, 800, 14);
      const tw = ctx.measureText(txt).width + 12;
      const x0 = align === 'left' ? tx : align === 'right' ? tx - tw : tx - tw / 2;
      rr(ctx, x0, ty - 11, tw, 22, 11);
      ctx.fillStyle = c.bgSurface;
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = c.label;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, x0 + tw / 2, ty + 0.5);
      ctx.restore();
    };
    // Minima labels sit inside the shaded well, below the curve
    tag('Anti', toX(180), toY(8), c.good);
    tag('Gauche', toX(60), toY(3.8) + 17, c.accent);
    tag('Gauche', toX(300), toY(3.8) + 17, c.accent);
    // Peak labels sit cleanly above the maxima
    tag('Ecl. (16.0)', toX(120), toY(16.0) - 14, c.labelMuted);
    tag('Ecl. (16.0)', toX(240), toY(16.0) - 14, c.labelMuted);
    tag('Syn (19.0)', toX(0) + 6, toY(19.0) - 13, c.s6, 'left');
  }

  // X ticks
  ctx.font = font(c, 700, 14);
  ctx.textAlign = 'center';
  ctx.fillStyle = c.labelMuted;
  for (const d of [0, 60, 120, 180, 240, 300, 360]) {
    const tx = toX(d);
    ctx.fillText(`${d}\u00b0`, tx, y + padT + ph + 17);
  }

  // Live glowing SimAtom bead on curve
  const phi = ((spec.dihedralDeg % 360) + 360) % 360;
  const eNow = newmanPotentialKj(phi, profile, maxKj);
  const bx = toX(phi);
  const by = toY(eNow);
  const bCol = spec.energyRel > 0.72 ? c.s6 : (spec.energyRel < 0.25 ? c.good : c.s2);
  ctx.save();
  ctx.strokeStyle = alpha(bCol, 0.75);
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 4]);
  ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, toY(0)); ctx.stroke();
  ctx.restore();
  drawBall(ctx, c, bx, by, 8.5, bCol, { focus: 0.9, profile: 'rich' });
  ctx.restore();
}

/** Tactile Quill Fischer cross projection on Canvas2D. */
export function drawFischer(ctx, c, spec, o = {}) {
  const ox = o.x ?? 0;
  const oy = o.y ?? 0;
  const { cx, top, bottom, topY, bottomY, backbone, rows, stereoClass } = spec;
  ctx.save();
  drawBond(ctx, c, ox + backbone.x, oy + backbone.y1, ox + backbone.x, oy + backbone.y2, { order: 1, w: 6 });
  for (const row of rows) {
    drawBond(ctx, c, ox + row.x1, oy + row.y, ox + row.x2, oy + row.y, { order: 1, w: 5.5 });
  }
  // Top CHO & bottom CH2OH
  drawSubLabel(ctx, c, top, ox + cx, oy + topY, 17, c.accent);
  drawSubLabel(ctx, c, bottom, ox + cx, oy + bottomY + 4, 16, c.label);

  rows.forEach((row, idx) => {
    const isLast = idx === rows.length - 1;
    drawBall(ctx, c, ox + cx, oy + row.y, 6.5, c.accent, { profile: 'rich' });
    const lCol = /OH|HO/i.test(row.left) ? c.s6 : c.label;
    const rCol = /OH|HO/i.test(row.right) ? c.s6 : c.label;
    if (isLast && stereoClass) {
      const hx = stereoClass === 'D' ? ox + row.rx + 14 : ox + row.lx - 14;
      drawFocus(ctx, c, hx, oy + row.y, 18, 0.95);
      ctx.strokeStyle = c.good;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(hx, oy + row.y, 19, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.font = font(c, 800, 16, true);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.fillStyle = lCol;
    ctx.fillText(row.left, ox + row.lx, oy + row.y);
    ctx.textAlign = 'left';
    ctx.fillStyle = rCol;
    ctx.fillText(row.right, ox + row.rx, oy + row.y);
    if (row.label) {
      ctx.font = font(c, 700, 14);
      ctx.fillStyle = c.labelMuted;
      ctx.fillText(row.label, ox + cx + 9, oy + row.y - 12);
    }
  });
  ctx.restore();
}

/** Tactile Quill perspective Haworth ring on Canvas2D (zero overlaps, SimAtom ring O + anomer glow). */
export function drawHaworth(ctx, c, spec, o = {}) {
  const ox = o.x ?? 0;
  const oy = o.y ?? 0;
  const { verts, frontEdgeIndices, anchors } = spec;
  const n = verts.length;
  let anomerHit = null;

  ctx.save();
  // Translucent ring plane fill
  ctx.beginPath();
  verts.forEach((v, i) => { if (i === 0) ctx.moveTo(ox + v.x, oy + v.y); else ctx.lineTo(ox + v.x, oy + v.y); });
  ctx.closePath();
  ctx.fillStyle = alpha(c.s1, isDayCanvas(c) ? 0.12 : 0.10);
  ctx.fill();

  // Back & side edges first, bold perspective front edge on top
  for (let i = 0; i < n; i++) {
    const a = verts[i], b = verts[(i + 1) % n];
    const isFront = frontEdgeIndices.includes(i) && frontEdgeIndices.includes((i + 1) % n);
    if (isFront) {
      drawBond(ctx, c, ox + a.x, oy + a.y, ox + b.x, oy + b.y, { order: 1, w: 9.5 });
    } else if (frontEdgeIndices.includes(i) || frontEdgeIndices.includes((i + 1) % n)) {
      const fV = frontEdgeIndices.includes(i) ? a : b;
      const sV = fV === a ? b : a;
      const dx = fV.x - sV.x, dy = fV.y - sV.y, len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * 4.5, ny = (dx / len) * 4.5;
      ctx.fillStyle = mix(c.label, c.bgSurface, 0.32);
      ctx.beginPath();
      ctx.moveTo(ox + sV.x, oy + sV.y);
      ctx.lineTo(ox + fV.x + nx, oy + fV.y + ny);
      ctx.lineTo(ox + fV.x - nx, oy + fV.y - ny);
      ctx.closePath();
      ctx.fill();
    } else {
      drawBond(ctx, c, ox + a.x, oy + a.y, ox + b.x, oy + b.y, { order: 1, w: 5.5 });
    }
  }

  for (const a of anchors) {
    if (a.isO) {
      const col = chemAtomTone(c, 'O');
      drawBall(ctx, c, ox + a.x, oy + a.y, 16, col, { profile: 'rich' });
      drawSubLabel(ctx, c, 'O', ox + a.x, oy + a.y, 16, canvasBallInk(c, col));
      continue;
    }
    if (a.up) {
      drawBond(ctx, c, ox + a.up.x, oy + a.up.y1, ox + a.up.x, oy + a.up.y2, { order: 1, w: 4.5 });
    }
    if (a.down) {
      drawBond(ctx, c, ox + a.down.x, oy + a.down.y1, ox + a.down.x, oy + a.down.y2, { order: 1, w: 4.5 });
    }
    if (a.anomeric) {
      const target = (a.up && /OH/i.test(a.up.label)) ? a.up : (a.down && /OH/i.test(a.down.label) ? a.down : null);
      if (target) {
        const hy = oy + (target === a.up ? target.ly - 4 : target.ly);
        anomerHit = { x: ox + target.x, y: hy, r: 24 };
        drawFocus(ctx, c, ox + target.x, hy, 18, 0.95);
        rr(ctx, ox + target.x - 21, hy - 13, 42, 26, 13);
        ctx.fillStyle = alpha(c.accent, 0.2);
        ctx.fill();
        ctx.strokeStyle = c.accent;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
      drawBall(ctx, c, ox + a.x, oy + a.y, 6.5, c.accent, { profile: 'rich' });
    }
    if (a.up) {
      const col = /OH/i.test(a.up.label) ? c.s6 : c.label;
      drawSubLabel(ctx, c, a.up.label, ox + a.up.x, oy + a.up.ly - 4, 15, col);
    }
    if (a.down) {
      const col = /OH/i.test(a.down.label) ? c.s6 : c.label;
      drawSubLabel(ctx, c, a.down.label, ox + a.down.x, oy + a.down.ly, 15, col);
    }
    if (o.showNumbers !== false && a.id && /^C\d/.test(a.id)) {
      const isC5 = a.id === 'C5';
      const nx = ox + (a.id === 'C1' ? a.x + 17 : a.id === 'C4' ? a.x - 18 : isC5 ? a.x - 22 : a.x + (a.x >= spec.cx ? 16 : -16));
      const ny = oy + (a.id === 'C1' || a.id === 'C4' ? a.y : isC5 ? a.y - 15 : (a.y < spec.cy ? a.y - 10 : a.y + 15));
      ctx.font = font(c, 700, 14);
      ctx.fillStyle = c.labelMuted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(a.id, nx, ny);
    }
  }
  ctx.restore();
  return { anomerHit };
}
