/**
 * SimChemRxn - Procedural chemical reaction scheme composer, multi-step
 * mechanism stepper, resonance hybrid layout, and stoichiometric balance
 * checker. Auto-wraps cleanly at 390px portrait.
 *
 * Never uses smiles-drawer's ReactionDrawer; composes individual molecules
 * via SimChemStruct + crisp inline SVG reaction arrows.
 * Zero hardcoded hex/rgb. ASCII only.
 */
import { chemLayoutSpec, balanceCheckSpec, parseFormulaCounts } from './SimChemStructSpec.js';
import { chemStructSvg, CHEM_STRUCT_CSS } from './SimChemStruct.js';

export { balanceCheckSpec, parseFormulaCounts };

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));

export const CHEM_RXN_CSS = CHEM_STRUCT_CSS + `
.crxn { display: flex; flex-direction: column; gap: 10px; width: 100%; box-sizing: border-box;
  font-family: var(--sim-font, 'Nunito', sans-serif); color: var(--sim-label); }
.crxn-steps { display: flex; flex-wrap: wrap; gap: 6px; }
.crxn-step-pill { padding: 5px 12px; border-radius: 999px; font: 800 14px/1.2 var(--sim-font, sans-serif);
  background: var(--sim-bg-surface); color: var(--sim-label-muted); border: 2px solid var(--sim-stroke); cursor: pointer; }
.crxn-step-pill[aria-pressed="true"] { background: color-mix(in oklab, var(--sim-accent) 20%, var(--sim-bg-surface));
  color: var(--sim-label); border-color: var(--sim-accent); }
.crxn-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px 10px;
  padding: 12px 10px; border-radius: calc(14px * var(--look-radius, 1));
  background: var(--sim-bg-surface); border: calc(2px * var(--look-rim, 1)) solid var(--sim-stroke);
  box-shadow: 0 calc(4px * var(--look-lip, 1)) 0 color-mix(in oklab, var(--sim-stroke) 45%, var(--sim-bg-deep)); }
.crxn-sp { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 6px 8px;
  border-radius: 10px; background: color-mix(in oklab, var(--sim-bg-deep) 35%, var(--sim-bg-surface));
  border: 1.5px solid transparent; max-width: 100%; box-sizing: border-box; }
.crxn-sp--hi { border-color: var(--sim-accent); background: color-mix(in oklab, var(--sim-accent) 12%, var(--sim-bg-surface)); }
.crxn-sp__body { display: flex; align-items: center; gap: 6px; }
.crxn-sp__svg { display: block; max-width: 100%; height: auto; overflow: visible; }
.crxn-coeff { display: inline-flex; align-items: center; justify-content: center; min-width: 26px; height: 26px;
  padding: 0 6px; border-radius: 8px; font: 800 15px/1 var(--sim-font, sans-serif);
  background: color-mix(in oklab, var(--sim-accent) 22%, var(--sim-bg-surface)); color: var(--sim-accent);
  border: 1.5px solid var(--sim-accent); }
.crxn-formula { font: 800 17px/1.25 var(--sim-font, sans-serif); color: var(--sim-label); letter-spacing: 0.01em; }
.crxn-state { font: 700 14px/1 var(--sim-font, sans-serif); color: var(--sim-label-muted); margin-left: 2px; }
.crxn-sp__lbl { font: 700 14px/1.2 var(--sim-font, sans-serif); color: var(--sim-label-muted); text-align: center; }
.crxn-plus { font: 800 20px/1 var(--sim-font, sans-serif); color: var(--sim-label-muted); padding: 0 2px; }
.crxn-arrow { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
  min-width: 78px; padding: 0 4px; }
.crxn-arrow__cond { font: 700 14px/1.2 var(--sim-font, sans-serif); color: var(--sim-accent); text-align: center; white-space: nowrap; }
.crxn-arrow__cond--below { color: var(--sim-warning); }
.crxn-cap { margin: 0; font: 700 14px/1.35 var(--sim-font, sans-serif); color: var(--sim-label-muted); text-align: center; }
.crxn-bal { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 6px; }
.crxn-bal-chip { padding: 5px 12px; border-radius: 999px; font: 800 14px/1.2 var(--sim-font, sans-serif);
  border: 2px solid var(--sim-stroke); background: var(--sim-bg-surface); color: var(--sim-label); }
.crxn-bal-chip--ok { border-color: var(--sim-good); color: var(--sim-label);
  background: color-mix(in oklab, var(--sim-good) 18%, var(--sim-bg-surface)); }
.crxn-bal-chip--bad { border-color: var(--sim-error); color: var(--sim-label);
  background: color-mix(in oklab, var(--sim-error) 18%, var(--sim-bg-surface)); }
`;

/** Format an ASCII chemical formula (e.g. 'H2SO4', 'Cr2O7^2-', 'OH-') into clean HTML sub/sup. */
export function chemFormulaHtml(raw) {
  let s = esc(raw);
  // Trailing caret charge: ^2-, ^3+, ^+, ^-
  s = s.replace(/\^(\d*[+-])/g, '<sup>$1</sup>');
  // Subscripts after element symbols or closing parens
  s = s.replace(/([A-Za-z)\]])(\d+)/g, '$1<sub>$2</sub>');
  // Bare trailing + or - (not already inside sup)
  s = s.replace(/([^>])([+-])$/, '$1<sup>$2</sup>');
  return s;
}

function rxnArrowSvg(kind = 'forward', w = 78) {
  const h = 22;
  const col = 'var(--sim-label)';
  let body = '';
  if (kind === 'reversible') {
    // Classic equilibrium double half-harpoons
    body = `<path d="M6 8H${w - 8}L${w - 16} 3" fill="none" stroke="${col}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<path d="M${w - 6} 14H8L16 19" fill="none" stroke="${col}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
  } else if (kind === 'resonance') {
    body = `<line x1="12" y1="11" x2="${w - 12}" y2="11" stroke="${col}" stroke-width="2.4" stroke-linecap="round"/>`
      + `<path d="M16 5L6 11L16 17" fill="none" stroke="${col}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<path d="M${w - 16} 5L${w - 6} 11L${w - 16} 17" fill="none" stroke="${col}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
  } else if (kind === 'retro') {
    body = `<line x1="6" y1="8" x2="${w - 16}" y2="8" stroke="${col}" stroke-width="2.2" stroke-linecap="round"/>`
      + `<line x1="6" y1="14" x2="${w - 16}" y2="14" stroke="${col}" stroke-width="2.2" stroke-linecap="round"/>`
      + `<path d="M${w - 20} 4L${w - 6} 11L${w - 20} 18" fill="none" stroke="${col}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
  } else {
    body = `<line x1="6" y1="11" x2="${w - 12}" y2="11" stroke="${col}" stroke-width="2.4" stroke-linecap="round"/>`
      + `<path d="M${w - 16} 5L${w - 6} 11L${w - 16} 17Z" fill="${col}"/>`;
  }
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${body}</svg>`;
}

function renderSpeciesHtml(sp, idx, prefix, o = {}) {
  const coeffHtml = sp.coeff != null && sp.coeff !== 1
    ? `<span class="crxn-coeff">${esc(sp.coeff)}</span>`
    : (sp.showCoeff ? `<span class="crxn-coeff">${esc(sp.coeff ?? 1)}</span>` : '');
  const stateHtml = sp.state ? `<span class="crxn-state">${esc(sp.state)}</span>` : '';

  let bodyHtml = '';
  if (sp.smiles) {
    const spec = sp.spec || chemLayoutSpec(sp.smiles, {
      id: `${prefix}_${idx}`,
      bondLength: o.bondLength ?? 32,
      padding: o.padding ?? 14,
      showCarbons: sp.showCarbons ?? o.showCarbons ?? 'terminal',
      compactDrawing: sp.compactDrawing ?? o.compactDrawing ?? false,
      rotateDeg: sp.rotateDeg ?? 0,
    });
    const maxW = sp.maxW ?? o.maxMolW ?? 148;
    const maxH = sp.maxH ?? o.maxMolH ?? 108;
    const sc = Math.min(1, maxW / spec.box.w, maxH / spec.box.h);
    const dw = Math.round(spec.box.w * sc);
    const dh = Math.round(spec.box.h * sc);
    const drawn = chemStructSvg(spec, {
      highlights: sp.highlights,
      partialCharges: sp.partialCharges,
      lonePairs: sp.lonePairs,
      curvedArrows: sp.curvedArrows,
      brackets: sp.brackets,
    });
    bodyHtml = `<svg class="crxn-sp__svg" width="${dw}" height="${dh}" viewBox="0 0 ${spec.box.w} ${spec.box.h}" role="img" aria-label="${esc(sp.label || sp.smiles)}">${drawn.svg}</svg>${stateHtml}`;
  } else {
    bodyHtml = `<span class="crxn-formula">${chemFormulaHtml(sp.formula || '')}</span>${stateHtml}`;
  }

  const hiCls = sp.highlight ? ' crxn-sp--hi' : '';
  const lblHtml = sp.label ? `<span class="crxn-sp__lbl">${esc(sp.label)}</span>` : '';
  return `<div class="crxn-sp${hiCls}"><div class="crxn-sp__body">${coeffHtml}${bodyHtml}</div>${lblHtml}</div>`;
}

/**
 * Render a full reaction scheme (or selected step of a multi-step mechanism) as responsive HTML.
 * cfg: {
 *   reactants: [{ smiles? | formula?, coeff?, label?, state?, highlight?, curvedArrows?, partialCharges?, lonePairs?, brackets? }],
 *   arrow: { kind: 'forward' | 'reversible' | 'resonance' | 'retro', above?: string[], below?: string[] },
 *   products: [...],
 *   caption?: string,
 *   steps?: [{ title, reactants, arrow, products, caption }]
 * }
 */
export function chemRxnHtml(cfg, o = {}) {
  const prefix = String(o.idPrefix || 'rxn');
  let active = cfg;
  let stepsBar = '';

  if (Array.isArray(cfg.steps) && cfg.steps.length > 0) {
    const idx = Math.max(0, Math.min(cfg.steps.length - 1, o.stepIndex ?? 0));
    active = cfg.steps[idx];
    stepsBar = `<div class="crxn-steps" role="tablist">${cfg.steps.map((st, i) => (
      `<button type="button" class="crxn-step-pill" data-sflow-action="${esc(o.stepAction || 'rxn-step')}" data-sflow-value="${i}" aria-pressed="${i === idx ? 'true' : 'false'}">${i + 1}. ${esc(st.title || `Step ${i + 1}`)}</button>`
    )).join('')}</div>`;
  }

  const reactants = active.reactants || [];
  const products = active.products || [];
  const arrow = active.arrow || { kind: 'forward' };
  const sep = arrow.kind === 'resonance' ? '' : '<span class="crxn-plus" aria-hidden="true">+</span>';

  const lhsHtml = reactants.map((sp, i) => renderSpeciesHtml(sp, `L${i}`, prefix, o)).join(sep);
  const rhsHtml = products.map((sp, i) => renderSpeciesHtml(sp, `R${i}`, prefix, o)).join(sep);

  const above = (arrow.above || []).map((t) => `<span class="crxn-arrow__cond">${chemFormulaHtml(t)}</span>`).join('');
  const below = (arrow.below || []).map((t) => `<span class="crxn-arrow__cond crxn-arrow__cond--below">${chemFormulaHtml(t)}</span>`).join('');
  const arrowHtml = `<div class="crxn-arrow">${above}${rxnArrowSvg(arrow.kind, arrow.width ?? 78)}${below}</div>`;
  const capHtml = active.caption ? `<p class="crxn-cap">${esc(active.caption)}</p>` : '';

  return `<div class="crxn">${stepsBar}<div class="crxn-row">${lhsHtml}${arrowHtml}${rhsHtml}</div>${capHtml}</div>`;
}

/** Render compact element-by-element balance verification badges from balanceCheckSpec(). */
export function balanceAuditHtml(check) {
  if (!check) return '';
  const elChips = check.elementCounts.map((e) => (
    `<span class="crxn-bal-chip ${e.ok ? 'crxn-bal-chip--ok' : 'crxn-bal-chip--bad'}">${esc(e.el)}: ${e.lhs} ${e.ok ? '=' : '\u2260'} ${e.rhs}</span>`
  )).join('');
  const showCharge = check.chargeLhs !== 0 || check.chargeRhs !== 0;
  const chgChip = showCharge
    ? `<span class="crxn-bal-chip ${check.chargeOk ? 'crxn-bal-chip--ok' : 'crxn-bal-chip--bad'}">Charge: ${check.chargeLhs >= 0 ? '+' : ''}${check.chargeLhs} ${check.chargeOk ? '=' : '\u2260'} ${check.chargeRhs >= 0 ? '+' : ''}${check.chargeRhs}</span>`
    : '';
  const statusChip = `<span class="crxn-bal-chip ${check.balanced ? 'crxn-bal-chip--ok' : 'crxn-bal-chip--bad'}">${check.balanced ? 'Balanced' : 'Unbalanced'}</span>`;
  return `<div class="crxn-bal">${elChips}${chgChip}${statusChip}</div>`;
}
