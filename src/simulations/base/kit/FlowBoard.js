/**
 * FlowBoard - cause-and-effect chains, cycles, trees, pyramids, layers, flowcharts,
 * circular flows, radial hubs and org-charts as a DOM board: cards (icon, label, sub)
 * joined by SVG arrows measured from the real card boxes (resize-safe). Beyond reading,
 * the learner can put the cards in order (SimPick), predict the next card before it is
 * shown, tap nodes to inspect them (onTap), step through a flowchart trace, or run
 * circular-flow multiplier rounds.
 *
 *   class MyScene extends FlowScene { static CONFIG = { ... }; static BEAT_STEP_MAP = [...]; }
 *   const fb = mountFlow(hostEl, cfg, { onChange, onTap, announce, onLayout });
 *   fb.setStep(step); fb.setActive(id); fb.setTrace(i); fb.setRound(r); fb.check(); fb.reset(); fb.layout(); fb.destroy();
 *
 * cfg: { title?,
 *   layout: 'chain' | 'cycle' | 'tree' | 'pyramid' | 'layers' | 'flowchart' | 'circular-flow' | 'radial' | 'org-chart',
 *   nodes: [{ id, label, sub?, icon? (SimIcons name), tone? 1..8, revealAt?, parent?, parents?: string[],
 *     level?, shape?: 'card' | 'terminator' | 'process' | 'io' | 'decision' | 'connector',
 *     role?: 'sector' | 'market' | 'hub' | 'spoke', tap?: boolean }],
 *   edges?: [{ from, to, label?, badge?, revealAt?,
 *     kind?: 'solid' | 'dashed' | 'authority' | 'accountability' | 'gang-plank' | 'real' | 'money' | 'true' | 'false',
 *     curve?: 'auto' | 'arc-cw' | 'arc-ccw' | 'loop-back', side?: 'left' | 'right' }],
 *   levels?: [label per level] (pyramid, layers), pyramidDir?: 'top-down' | 'bottom-up',
 *   rounds?: { initialInjection, leakRate, unit?: 'Cr' | 'Lakh', maxRounds?: 5 },
 *   trace?: [{ nodeId, edgeIndex?, vars?: Record<string, string>, note? }],
 *   stepper?: boolean, onTap?: (nodeId, node) => void,
 *   mode: 'read' | 'order' | 'predict', modes?: [per step],
 *   decoys?: [label] (predict: wrong answers offered with the real next card) }
 * Order mode: the answer is the nodes' order. Predict mode: the first node
 * not yet revealed is hidden; the learner picks it from choices. ASCII only.
 */
import { DomSimulation } from 'simulations/base/DomSimulation.js';
import { esc } from 'simulations/base/SimUi.js';
import { SIM_LOOK_DOM_CSS, burst, applyToneInks } from './SimLookDom.js';
import { simPick } from './SimPick.js';
import { iconSvg } from './SimIcons.js';
import { tx } from './SimText.js';
import { rng, shuffle } from './shuffle.js';
import { mountEl } from './SimSvg.js';
import { lookOf } from './lookProfile.js';
import { normalizeBeatMap } from './beatMap.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const VALID_LAYOUTS = ['chain', 'cycle', 'tree', 'pyramid', 'layers', 'flowchart', 'circular-flow', 'radial', 'org-chart'];
const VALID_SHAPES = ['card', 'terminator', 'process', 'io', 'decision', 'connector'];
const toneN = (n) => ((Math.max(1, n | 0) - 1) % 8) + 1;
const TONE = (n) => `--tone:var(--sim-series-${toneN(n)});--fb-ink:var(--sim-ink-on-${toneN(n)}, var(--sim-bg-deep))`;
let FLOW_UID = 0;

export const FLOW_CSS = `
.fb-host { display: flex; flex-direction: column; }
.fb--chain .fb-row, .fb--order .fb-row { flex-wrap: nowrap; }
.fb { position: relative; display: flex; flex-direction: column; gap: var(--sim-space-3); flex: 1 1 auto; min-height: 0; }
.fb-head { display: flex; align-items: center; gap: var(--sim-space-2); flex-wrap: wrap; }
.fb-title { margin: 0; font: 800 var(--sim-text-xl)/1.2 var(--sim-font-display, var(--sim-font)); }
.fb-verdict { margin-left: auto; padding: 4px 14px; border-radius: var(--look-pill); font-weight: 800; font-size: var(--sim-text-md);
  background: var(--sim-good); color: var(--sim-ink-on-good, var(--sim-bg-deep)); box-shadow: 0 calc(3px * var(--look-lip)) 0 color-mix(in oklab, var(--sim-good) 55%, black); animation: sl-pop 0.4s var(--look-spring) both; }
.fb-verdict--miss { background: var(--sim-warning); color: var(--sim-ink-on-warning, var(--sim-bg-deep)); }
.fb-stage { position: relative; flex: 1 1 auto; min-height: 240px; }
.fb--circular-flow .fb-stage, .fb--radial .fb-stage { min-height: 310px; }
.fb-svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
.fb-edge { fill: none; stroke: var(--sim-label-muted); stroke-width: 3.5; stroke-linecap: round; stroke-linejoin: round; transition: opacity 0.2s ease, stroke-width 0.2s ease; }
.fb-edge--dashed { stroke-dasharray: 8 6; }
.fb-edge--authority { stroke: var(--sim-accent); stroke-width: 3.5; }
.fb-edge--accountability { stroke: var(--sim-warning); stroke-width: 3; stroke-dasharray: 7 5; }
.fb-edge--gang-plank { stroke: var(--sim-good); stroke-width: 3.5; stroke-dasharray: 8 5; }
.fb-edge--real { stroke: var(--sim-series-3); stroke-width: 4; }
.fb-edge--money { stroke: var(--sim-series-2); stroke-width: 4; }
.fb-edge--true { stroke: var(--sim-good); stroke-width: 3.5; }
.fb-edge--false { stroke: var(--sim-bad); stroke-width: 3.5; }
.fb-edge--trace { stroke-width: 5.5; }
.fb-edge--dim { opacity: 0.25; }
.fb-edge--new { stroke-dasharray: 600; stroke-dashoffset: 600; animation: fb-draw 0.6s ease forwards; }
@keyframes fb-draw { to { stroke-dashoffset: 0; } }
.fb-head-mark { fill: var(--sim-label-muted); }
.fb-head-mark--authority { fill: var(--sim-accent); }
.fb-head-mark--accountability { fill: var(--sim-warning); }
.fb-head-mark--gang-plank, .fb-head-mark--true { fill: var(--sim-good); }
.fb-head-mark--false { fill: var(--sim-bad); }
.fb-head-mark--real { fill: var(--sim-series-3); }
.fb-head-mark--money { fill: var(--sim-series-2); }
.fb-elabel { position: absolute; transform: translate(-50%, -50%); padding: 2px 10px; border-radius: var(--look-pill); white-space: nowrap;
  background: var(--sim-bg-surface); border: calc(2px * var(--look-rim)) solid var(--sim-stroke); font-weight: 800; font-size: var(--sim-text-sm); color: var(--sim-label); z-index: 2; }
.fb-elabel--true { border-color: var(--sim-good); background: color-mix(in oklab, var(--sim-good) 20%, var(--sim-bg-surface)); color: var(--sim-label); }
.fb-elabel--false { border-color: var(--sim-bad); background: color-mix(in oklab, var(--sim-bad) 20%, var(--sim-bg-surface)); color: var(--sim-label); }
.fb-elabel--gang-plank { border-color: var(--sim-good); background: color-mix(in oklab, var(--sim-good) 18%, var(--sim-bg-surface)); color: var(--sim-label); }
.fb-elabel--real { border-color: var(--sim-series-3); background: color-mix(in oklab, var(--sim-series-3) 18%, var(--sim-bg-surface)); color: var(--sim-label); }
.fb-elabel--money { border-color: var(--sim-series-2); background: color-mix(in oklab, var(--sim-series-2) 18%, var(--sim-bg-surface)); color: var(--sim-label); }
.fb-elabel--authority { border-color: var(--sim-accent); }
.fb-elabel--accountability { border-color: var(--sim-warning); }
.fb-row { display: flex; justify-content: center; align-items: stretch; gap: 36px; flex-wrap: wrap; row-gap: 40px; }
.fb--tree .fb-row, .fb--org-chart .fb-row, .fb--pyramid .fb-row, .fb--layers .fb-row { gap: 22px; }
.fb--flowchart .fb-row { gap: 44px; align-items: center; }
.fb-rows { display: flex; flex-direction: column; gap: 46px; justify-content: center; height: 100%; }
.fb--flowchart .fb-rows { gap: 34px; padding: 6px 46px 6px 12px; }
.fb--org-chart .fb-rows { gap: 24px; height: auto; justify-content: flex-start; padding-top: 4px; }
.fb--org-chart .fb-node { min-height: 50px; padding: 6px 10px; }
.fb--pyramid .fb-rows, .fb--layers .fb-rows { gap: 12px; }
.fb--pyramid .fb-node, .fb--layers .fb-node { min-height: 56px; padding: 6px 10px; }
.fb--cycle .fb-rows, .fb--circular-flow .fb-rows, .fb--radial .fb-rows { display: block; position: relative; height: 100%; min-height: 290px; }
.fb--cycle .fb-node, .fb--circular-flow .fb-node, .fb--radial .fb-node { position: absolute; transform: translate(-50%, -50%); }
.fb-node { position: relative; z-index: 1; flex: 0 1 138px; width: 138px; min-width: 112px; min-height: 64px; padding: 10px 12px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; text-align: center;
  border-radius: var(--sim-radius-md); background: var(--sim-bg-surface); border: calc(2px * var(--look-rim)) solid color-mix(in oklab, var(--tone) 70%, var(--sim-stroke));
  box-shadow: 0 calc(4px * var(--look-lip)) 0 color-mix(in oklab, var(--tone) 55%, var(--sim-bg-deep)); animation: fb-pop 0.45s var(--look-spring) both;
  transition: transform 0.15s var(--look-spring), box-shadow 0.15s ease, border-color 0.15s ease, opacity 0.2s ease; }
.fb-node--tap { cursor: pointer; }
.fb-node--tap:hover { border-color: var(--sim-accent); }
.fb-node--tap:focus-visible { outline: 3px solid var(--sim-accent); outline-offset: 3px; }
.fb-node--active, .fb-node--trace { border-color: var(--sim-accent);
  box-shadow: 0 0 0 3px color-mix(in oklab, var(--sim-accent) 45%, transparent), 0 calc(4px * var(--look-lip)) 0 color-mix(in oklab, var(--sim-accent) 55%, var(--sim-bg-deep)); }
.fb-node--dim { opacity: 0.42; }
/* Standard flowchart shapes */
.fb-node--terminator { border-radius: var(--look-pill); min-height: 52px; padding: 8px 18px; flex-basis: 148px; width: 148px; }
.fb-node--process { border-radius: calc(4px * var(--look-radius, 1)); flex-basis: 164px; width: 164px; }
.fb-node--io, .fb-node--decision { background: transparent; border: 0; box-shadow: none; }
.fb-node--io { flex-basis: 172px; width: 172px; min-height: 62px; padding: 10px 22px; }
.fb-node--decision { flex-basis: 178px; width: 178px; min-height: 88px; padding: 18px 26px; }
.fb-node--connector { border-radius: 50%; flex: 0 0 56px; width: 56px; min-width: 56px; height: 56px; min-height: 56px; padding: 4px; }
.fb-shape-svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; z-index: -1; pointer-events: none; }
.fb-shape-lip { fill: color-mix(in oklab, var(--tone) 55%, var(--sim-bg-deep)); }
.fb-shape-fill { fill: var(--sim-bg-surface); stroke: color-mix(in oklab, var(--tone) 75%, var(--sim-stroke)); stroke-width: calc(2.4px * var(--look-rim)); stroke-linejoin: round; }
.fb-node--active .fb-shape-fill, .fb-node--trace .fb-shape-fill { stroke: var(--sim-accent); stroke-width: calc(3.5px * var(--look-rim)); }
.fb-node--hub { flex-basis: 156px; width: 156px; border-width: calc(3px * var(--look-rim)); }
.fb-node .sim-icon { width: 38px; height: 38px; }
.fb-label { font-weight: 800; font-size: var(--sim-text-md); line-height: 1.2; color: var(--sim-label); }
.fb-sub { font-weight: 700; font-size: var(--sim-text-sm); line-height: 1.2; color: var(--sim-label-muted); }
.fb-node--hidden { border-style: dashed; box-shadow: none; background: color-mix(in oklab, var(--sim-bg-surface) 55%, transparent); justify-content: center; }
.fb-node--hidden .fb-q { font: 900 30px/1 var(--sim-font-display, var(--sim-font)); color: var(--sim-label-muted); animation: fb-bob 1.4s ease-in-out infinite; }
@keyframes fb-bob { 50% { transform: translateY(-4px); } }
.fb--still .fb-node--hidden .fb-q { animation: none; }
@keyframes fb-pop { from { transform: scale(0.5); opacity: 0; } to { transform: none; opacity: 1; } }
.fb--cycle .fb-node, .fb--circular-flow .fb-node, .fb--radial .fb-node { animation-name: fb-pop-c; }
@keyframes fb-pop-c { from { transform: translate(-50%, -50%) scale(0.5); opacity: 0; } to { transform: translate(-50%, -50%); opacity: 1; } }
.fb-band { border-radius: var(--sim-radius-lg); padding: 6px 10px 10px; background: color-mix(in oklab, var(--tone) 16%, transparent);
  border: calc(2px * var(--look-rim)) solid color-mix(in oklab, var(--tone) 45%, transparent); display: flex; flex-direction: column; align-items: center; gap: 6px; }
.fb-band__label { font-weight: 800; font-size: var(--sim-text-sm); padding: 1px 10px; border-radius: var(--look-pill); background: var(--tone); color: var(--fb-ink); }
.fb-socket { flex: 0 1 138px; width: 138px; min-width: 112px; min-height: 64px; border-radius: var(--sim-radius-md); border: calc(2px * var(--look-rim)) dashed color-mix(in oklab, var(--sim-label-muted) 55%, transparent);
  background: color-mix(in oklab, var(--sim-bg-deep) 60%, transparent); display: flex; align-items: center; justify-content: center; position: relative; }
.fb-socket::before { content: attr(data-n); position: absolute; top: -12px; left: -12px; width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center;
  background: var(--sim-stroke); color: var(--sim-label); font-weight: 800; font-size: var(--sim-text-sm); }
.fb-socket .fb-node, .fb-tray .fb-node { animation: none; }
.fb-tray { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--sim-space-2); min-height: 76px; padding: var(--sim-space-2);
  border-radius: var(--sim-radius-md); border: calc(2px * var(--look-rim)) dashed var(--sim-stroke); background: color-mix(in oklab, var(--sim-bg-surface) 60%, transparent); }
.fb-tray:empty::after { content: attr(data-empty); align-self: center; font-weight: 700; font-size: var(--sim-text-sm); color: var(--sim-label-muted); }
.fb-choices { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--sim-space-2); }
.fb-choice { font: 800 var(--sim-text-md)/1.2 var(--sim-font); padding: 10px 16px; border-radius: var(--sim-radius-md); cursor: pointer;
  color: var(--sim-label); background: var(--sim-bg-surface); border: calc(2px * var(--look-rim)) solid var(--sim-accent); box-shadow: 0 calc(4px * var(--look-lip)) 0 color-mix(in oklab, var(--sim-accent) 55%, var(--sim-bg-deep)); }
.fb-choice:active { transform: translateY(calc(3px * var(--look-lip))); box-shadow: 0 calc(1px * var(--look-lip)) 0 var(--sim-accent); }
.fb-choice--no { border-color: var(--sim-bad); box-shadow: 0 calc(4px * var(--look-lip)) 0 color-mix(in oklab, var(--sim-bad) 55%, var(--sim-bg-deep)); opacity: 0.6; animation: sim-pick-no 0.35s ease; }
.fb-ask { text-align: center; margin: 0; font-weight: 800; font-size: var(--sim-text-lg); }
.fb-mark { position: absolute; top: -12px; right: -12px; width: 28px; height: 28px; border-radius: 50%; display: grid; place-items: center;
  font-weight: 900; font-size: 16px; color: var(--sim-ink-on-good, var(--sim-bg-deep)); animation: fb-pop 0.35s var(--look-spring) both; z-index: 3; }
.fb-mark--ok { background: var(--sim-good); } .fb-mark--no { background: var(--sim-bad); }
/* Trace & Multiplier & Carousel HUD bars */
.fb-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--sim-space-2); padding: 8px 12px;
  border-radius: var(--sim-radius-md); background: var(--sim-bg-surface); border: calc(2px * var(--look-rim)) solid var(--sim-stroke);
  box-shadow: 0 calc(3px * var(--look-lip)) 0 color-mix(in oklab, var(--sim-stroke) 45%, var(--sim-bg-deep)); }
.fb-bar__ctrl { display: inline-flex; align-items: center; gap: 6px; }
.fb-bar__btn { min-height: 44px; min-width: 44px; padding: 6px 12px; border-radius: var(--look-pill); cursor: pointer; font: 800 var(--sim-text-sm)/1 var(--sim-font);
  background: var(--sim-surface-raised); color: var(--sim-label); border: calc(2px * var(--look-rim)) solid var(--sim-stroke);
  box-shadow: 0 calc(2px * var(--look-lip)) 0 color-mix(in oklab, var(--sim-stroke) 50%, var(--sim-bg-deep)); }
.fb-bar__btn:hover:not(:disabled) { border-color: var(--sim-accent); }
.fb-bar__btn:disabled { opacity: 0.45; cursor: default; }
.fb-bar__step { font-weight: 800; font-size: var(--sim-text-sm); color: var(--sim-label); padding: 0 4px; font-variant-numeric: tabular-nums; }
.fb-bar__vars { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.fb-var { padding: 3px 10px; border-radius: var(--look-pill); background: var(--sim-surface-raised); border: 1.5px solid var(--sim-stroke);
  font: 700 var(--sim-text-sm)/1.2 var(--sim-font-mono, var(--sim-font)); color: var(--sim-label); font-variant-numeric: tabular-nums; }
.fb-var b { color: var(--sim-accent); }
.fb-bar__note { flex: 1 0 100%; margin: 2px 0 0; font-weight: 700; font-size: var(--sim-text-sm); color: var(--sim-label-muted); }
.fb-legend { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; font-size: var(--sim-text-sm); font-weight: 700; color: var(--sim-label-muted); }
.fb-legend__it { display: inline-flex; align-items: center; gap: 6px; }
.fb-legend__sw { width: 20px; height: 4px; border-radius: 2px; background: var(--sw, var(--sim-accent)); }
.fb-legend__sw--dash { background: repeating-linear-gradient(90deg, var(--sw, var(--sim-warning)) 0 6px, transparent 6px 10px); }
.sim-dom-root--portrait .fb-row { flex-direction: column; align-items: center; gap: 34px; }
.sim-dom-root--portrait .fb--flowchart .fb-rows { padding: 6px 34px 6px 6px; }
.sim-dom-root--portrait .fb-band { width: 100% !important; }
.sim-dom-root--portrait .fb-band .fb-row { gap: 10px; }
.sim-dom-root--portrait .fb-node, .sim-dom-root--portrait .fb-socket { flex: none; width: 250px; flex-direction: row; text-align: left; align-items: center; }
.sim-dom-root--portrait .fb-node--decision, .sim-dom-root--portrait .fb-node--io, .sim-dom-root--portrait .fb-node--terminator { flex-direction: column; text-align: center; width: 220px; }
.sim-dom-root--portrait .fb-node--connector { width: 56px; flex-direction: column; text-align: center; }
.sim-dom-root--portrait .fb-tray .fb-node { width: 100%; }
.sim-dom-root--portrait .fb-node .sim-icon { flex: none; }
.sim-dom-root--portrait .fb--cycle .fb-rows,
.sim-dom-root--portrait .fb--circular-flow .fb-rows,
.sim-dom-root--portrait .fb--radial .fb-rows { display: flex; flex-direction: column; align-items: center; gap: 34px; height: auto; min-height: 0; }
.sim-dom-root--portrait .fb--cycle .fb-node,
.sim-dom-root--portrait .fb--circular-flow .fb-node,
.sim-dom-root--portrait .fb--radial .fb-node { position: relative; transform: none; left: auto !important; top: auto !important; animation-name: fb-pop; }
`;

function validate(cfg) {
  const bad = (m) => { throw new Error(`flowBoard: ${m}`); };
  const L = cfg.layout ?? 'chain';
  if (!VALID_LAYOUTS.includes(L)) bad(`layout "${L}" is not ${VALID_LAYOUTS.join(' | ')}`);
  const ids = new Set();
  for (const n of cfg.nodes ?? []) {
    if (!n.id) bad('every node needs an id');
    if (ids.has(n.id)) bad(`duplicate node id "${n.id}"`);
    if (n.shape && !VALID_SHAPES.includes(n.shape)) bad(`node "${n.id}" has unknown shape "${n.shape}"`);
    ids.add(n.id);
  }
  if (!ids.size) bad('no nodes');
  for (const e of cfg.edges ?? []) if (!ids.has(e.from) || !ids.has(e.to)) bad(`edge ${e.from} -> ${e.to} names a missing node`);
  if (L === 'tree' || L === 'org-chart') {
    for (const n of cfg.nodes) {
      if (n.parent && !ids.has(n.parent)) bad(`node "${n.id}" has a missing parent "${n.parent}"`);
      for (const p of n.parents ?? []) if (!ids.has(p)) bad(`node "${n.id}" has a missing parent "${p}"`);
    }
  }
  for (const m of [cfg.mode, ...(cfg.modes ?? [])]) if (m && !['read', 'order', 'predict'].includes(m)) bad(`mode "${m}" is not read | order | predict`);
}

function shapeOverlaySvg(shape) {
  const lip = lookOf().lip;
  if (shape === 'decision') {
    return '<svg class="fb-shape-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">'
      + (lip ? '<polygon class="fb-shape-lip" points="50,6 98,54 50,100 2,54"/>' : '')
      + '<polygon class="fb-shape-fill" points="50,3 97,50 50,97 3,50"/></svg>';
  }
  if (shape === 'io') {
    return '<svg class="fb-shape-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">'
      + (lip ? '<polygon class="fb-shape-lip" points="16,8 98,8 84,99 2,99"/>' : '')
      + '<polygon class="fb-shape-fill" points="16,3 97,3 84,95 3,95"/></svg>';
  }
  return '';
}

function nodeHtml(n, o = {}) {
  const shape = n.shape ?? 'card';
  const shapeCls = shape !== 'card' ? ` fb-node--${shape}` : '';
  const roleCls = n.role === 'hub' ? ' fb-node--hub' : '';
  const tap = !!o.tap;
  const active = !!o.active;
  const trace = !!o.trace;
  const dim = !!o.dim;
  const cls = [
    'fb-node', shapeCls, roleCls,
    tap ? 'fb-node--tap' : '',
    active ? 'fb-node--active' : '',
    trace ? 'fb-node--trace' : '',
    dim ? 'fb-node--dim' : '',
  ].filter(Boolean).join(' ');
  if (o.hidden) return `<div class="fb-node fb-node--hidden" data-node="${esc(n.id)}" style="${TONE(n.tone ?? 1)}" aria-label="hidden card"><span class="fb-q">?</span></div>`;
  const tapAttrs = tap ? ` role="button" tabindex="0" aria-pressed="${active ? 'true' : 'false'}"` : '';
  return `<div class="${cls}" data-node="${esc(n.id)}"${o.item ? ` data-item="${esc(n.id)}"` : ''}${tapAttrs} style="${TONE(n.tone ?? 1)}">`
    + shapeOverlaySvg(shape)
    + (n.icon ? iconSvg(n.icon, toneN(n.tone ?? 1)) : '')
    + `<span><span class="fb-label">${esc(tx(n.label))}</span>${n.sub ? `<br><span class="fb-sub">${esc(tx(n.sub))}</span>` : ''}</span></div>`;
}

function defaultEdges(L, nodes) {
  if (L === 'tree' || L === 'org-chart') {
    const out = [];
    const kind = L === 'org-chart' ? 'authority' : 'solid';
    for (const n of nodes) {
      const ps = n.parents?.length ? n.parents : (n.parent ? [n.parent] : []);
      for (const p of ps) out.push({ from: p, to: n.id, kind });
    }
    return out;
  }
  if (L === 'radial') {
    const hub = nodes.find((n) => n.role === 'hub') ?? nodes[0];
    return nodes.filter((n) => n.id !== hub.id).map((n) => ({ from: hub.id, to: n.id }));
  }
  if (L === 'chain' || L === 'cycle' || L === 'flowchart') {
    return nodes.slice(0, -1).map((n, i) => ({ from: n.id, to: nodes[i + 1].id }))
      .concat(L === 'cycle' ? [{ from: nodes[nodes.length - 1].id, to: nodes[0].id }] : []);
  }
  if (L === 'circular-flow' && nodes.length >= 2) {
    return [
      { from: nodes[0].id, to: nodes[1].id, kind: 'real', curve: 'arc-cw', label: 'Factor services' },
      { from: nodes[1].id, to: nodes[0].id, kind: 'real', curve: 'arc-cw', label: 'Goods & services' },
      { from: nodes[1].id, to: nodes[0].id, kind: 'money', curve: 'arc-ccw', label: 'Factor payments' },
      { from: nodes[0].id, to: nodes[1].id, kind: 'money', curve: 'arc-ccw', label: 'Consumption spending' },
    ];
  }
  return [];
}

function dagDepths(nodes, edges) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const parentsOf = new Map(nodes.map((n) => [n.id, new Set()]));
  for (const n of nodes) {
    if (n.parent) parentsOf.get(n.id)?.add(n.parent);
    for (const p of n.parents ?? []) parentsOf.get(n.id)?.add(p);
  }
  for (const e of edges) {
    if (e.curve === 'loop-back' || e.kind === 'gang-plank' || e.kind === 'accountability') continue;
    parentsOf.get(e.to)?.add(e.from);
  }
  const memo = new Map();
  const visiting = new Set();
  const depth = (id) => {
    if (memo.has(id)) return memo.get(id);
    const n = byId.get(id);
    if (!n) return 0;
    if (n.level != null) { memo.set(id, n.level); return n.level; }
    if (visiting.has(id)) return 0;
    visiting.add(id);
    let d = 0;
    for (const p of parentsOf.get(id) ?? []) {
      if (p !== id) d = Math.max(d, depth(p) + 1);
    }
    visiting.delete(id);
    memo.set(id, d);
    return d;
  };
  for (const n of nodes) depth(n.id);
  return memo;
}

/** Mount a flow board into host; returns the controller. @opts onChange, onTap, announce, onLayout, seed */
export function mountFlow(host, cfg, o = {}) {
  validate(cfg);
  const uid = `fb${++FLOW_UID}`;
  const L = cfg.layout ?? 'chain';
  const nodes = cfg.nodes;
  const edgesAll = cfg.edges ?? defaultEdges(L, nodes);
  const tapCb = o.onTap ?? cfg.onTap ?? null;
  const hasTap = !!tapCb || nodes.some((n) => n.tap);
  const modeAt = (s) => cfg.modes?.[s] ?? cfg.mode ?? 'read';
  const st = {
    step: 0, mode: modeAt(0), placed: {}, marks: null, wrong: new Set(), seen: new Set(),
    activeId: cfg.activeId ?? null,
    traceIdx: cfg.trace?.length ? 0 : null,
    round: cfg.rounds ? 1 : null,
    page: 0,
  };
  let pick = null;

  const visible = () => nodes.filter((n) => (n.revealAt ?? 0) <= st.step);
  const hiddenNext = () => (st.mode === 'predict' ? nodes.find((n) => (n.revealAt ?? 0) > st.step && !st.solved) : null);

  const rowsOf = (list) => {
    if (L === 'tree' || L === 'org-chart' || L === 'flowchart') {
      const dm = dagDepths(nodes, edgesAll);
      const out = [];
      for (const n of list) (out[dm.get(n.id) ?? 0] ??= []).push(n);
      return out.filter((r) => r && r.length);
    }
    if (L === 'pyramid' || L === 'layers') {
      const out = [];
      for (const n of list) (out[n.level ?? 0] ??= []).push(n);
      return out.map((r) => r ?? []);
    }
    const per = list.length <= 4 ? list.length : Math.ceil(list.length / 2);
    const out = [];
    for (let i = 0; i < list.length; i += per) out.push(list.slice(i, i + per));
    return out;
  };

  const traceBarHtml = () => {
    if (!cfg.trace?.length) return '';
    const idx = Math.max(0, Math.min(cfg.trace.length - 1, st.traceIdx ?? 0));
    const cur = cfg.trace[idx];
    const vars = Object.entries(cur.vars ?? {}).map(([k, v]) => `<span class="fb-var">${esc(k)} = <b>${esc(v)}</b></span>`).join('');
    return `<div class="fb-bar" role="region" aria-label="Flowchart trace">`
      + `<div class="fb-bar__ctrl">`
      + `<button type="button" class="fb-bar__btn" data-fb-act="trace-prev"${idx <= 0 ? ' disabled' : ''}>Prev</button>`
      + `<span class="fb-bar__step">Step ${idx + 1} / ${cfg.trace.length}</span>`
      + `<button type="button" class="fb-bar__btn" data-fb-act="trace-next"${idx >= cfg.trace.length - 1 ? ' disabled' : ''}>Next</button>`
      + `</div>`
      + (vars ? `<div class="fb-bar__vars">${vars}</div>` : '')
      + (cur.note ? `<p class="fb-bar__note">${esc(tx(cur.note))}</p>` : '')
      + '</div>';
  };

  const roundsBarHtml = () => {
    if (!cfg.rounds) return '';
    const r = cfg.rounds;
    const I = Number(r.initialInjection ?? 100);
    const leak = Math.max(0.01, Math.min(0.99, Number(r.leakRate ?? 0.2)));
    const mpc = 1 - leak;
    const maxR = Math.max(1, r.maxRounds ?? 5);
    const cur = Math.max(1, Math.min(maxR, st.round ?? 1));
    const unit = r.unit ? ` ${r.unit}` : '';
    const rndVal = I * Math.pow(mpc, cur - 1);
    let cum = 0;
    for (let i = 0; i < cur; i++) cum += I * Math.pow(mpc, i);
    const mult = 1 / leak;
    const totalLimit = I * mult;
    const f = (v) => (Math.round(v * 10) / 10).toLocaleString('en-IN');
    return `<div class="fb-bar" role="region" aria-label="Multiplier rounds">`
      + `<div class="fb-bar__ctrl">`
      + `<button type="button" class="fb-bar__btn" data-fb-act="round-prev"${cur <= 1 ? ' disabled' : ''}>Prev</button>`
      + `<span class="fb-bar__step">Round ${cur} / ${maxR}</span>`
      + `<button type="button" class="fb-bar__btn" data-fb-act="round-next"${cur >= maxR ? ' disabled' : ''}>Next</button>`
      + `</div>`
      + `<div class="fb-bar__vars">`
      + `<span class="fb-var">Round ${cur}: <b>\u20b9${f(rndVal)}${esc(unit)}</b></span>`
      + `<span class="fb-var">Cumulative: <b>\u20b9${f(cum)}${esc(unit)}</b></span>`
      + `<span class="fb-var">k = ${f(mult)} \u2192 <b>\u20b9${f(totalLimit)}${esc(unit)}</b></span>`
      + `</div>`
      + `<p class="fb-bar__note">MPC = ${mpc.toFixed(2)}, MPS (leakage) = ${leak.toFixed(2)}. Each round adds ${Math.round(mpc * 100)}% of the prior round.</p>`
      + '</div>';
  };

  const legendHtml = () => {
    if (L === 'circular-flow') {
      return '<div class="fb-legend" aria-hidden="true">'
        + '<span class="fb-legend__it"><span class="fb-legend__sw" style="--sw:var(--sim-series-3)"></span>Outer: Real flow (CW)</span>'
        + '<span class="fb-legend__it"><span class="fb-legend__sw" style="--sw:var(--sim-series-2)"></span>Inner: Money flow (CCW)</span>'
        + '</div>';
    }
    if (L === 'org-chart') {
      const hasAcc = edgesAll.some((e) => e.kind === 'accountability');
      const hasGp = edgesAll.some((e) => e.kind === 'gang-plank');
      return '<div class="fb-legend" aria-hidden="true">'
        + '<span class="fb-legend__it"><span class="fb-legend__sw" style="--sw:var(--sim-accent)"></span>Authority (down)</span>'
        + (hasAcc ? '<span class="fb-legend__it"><span class="fb-legend__sw fb-legend__sw--dash" style="--sw:var(--sim-warning)"></span>Accountability (up)</span>' : '')
        + (hasGp ? '<span class="fb-legend__it"><span class="fb-legend__sw fb-legend__sw--dash" style="--sw:var(--sim-good)"></span>Gang Plank</span>' : '')
        + '</div>';
    }
    return '';
  };

  const draw = () => {
    const mode = st.mode;
    const vis = visible();
    const hid = hiddenNext();
    let shownNodes = hid ? [...vis, hid] : vis;
    const portrait = !!host.closest?.('.sim-dom-root--portrait');
    const useStepper = mode === 'read' && (cfg.stepper === true || (L === 'chain' && portrait && cfg.stepper !== false && shownNodes.length > 4));
    let stepperBar = '';
    if (useStepper && shownNodes.length > 3) {
      const win = portrait ? 3 : 4;
      const pages = Math.ceil(shownNodes.length / win);
      st.page = Math.max(0, Math.min(pages - 1, st.page));
      shownNodes = shownNodes.slice(st.page * win, (st.page + 1) * win);
      stepperBar = `<div class="fb-bar" role="region" aria-label="Sequence page"><div class="fb-bar__ctrl">`
        + `<button type="button" class="fb-bar__btn" data-fb-act="page-prev"${st.page <= 0 ? ' disabled' : ''}>Prev</button>`
        + `<span class="fb-bar__step">Steps ${st.page * win + 1}\u2013${Math.min(vis.length, (st.page + 1) * win)} of ${vis.length}</span>`
        + `<button type="button" class="fb-bar__btn" data-fb-act="page-next"${st.page >= pages - 1 ? ' disabled' : ''}>Next</button>`
        + '</div></div>';
    }

    const traceNodeId = cfg.trace?.length ? cfg.trace[Math.max(0, Math.min(cfg.trace.length - 1, st.traceIdx ?? 0))]?.nodeId : null;
    let body, tray = '', extra = '';
    if (mode === 'order') {
      const order = nodes.filter((n) => (n.revealAt ?? 0) <= st.step);
      const sockets = order.map((_, i) => {
        const id = Object.keys(st.placed).find((k) => st.placed[k] === `n${i}`);
        const n = nodes.find((q) => q.id === id);
        return `<div class="fb-socket" data-bin="n${i}" data-n="${i + 1}" data-slot="${i}" aria-label="step ${i + 1}">${n ? nodeHtml(n, { item: true }) : ''}</div>`;
      });
      const rows = rowsOf(sockets.map((h, i) => ({ h, i })));
      body = `<div class="fb-rows">${rows.map((r) => `<div class="fb-row">${r.map((q) => q.h).join('')}</div>`).join('')}</div>`;
      const loose = shuffle(order.filter((n) => !st.placed[n.id]), rng(o.seed ?? 7));
      tray = `<div class="fb-tray" data-bin="tray" data-empty="all placed" aria-label="cards to order">${loose.map((n) => nodeHtml(n, { item: true })).join('')}</div>`;
    } else {
      const html = (n) => nodeHtml(n, {
        hidden: n === hid,
        tap: hasTap && (n.tap !== false),
        active: st.activeId === n.id,
        trace: traceNodeId != null && traceNodeId === n.id,
        dim: traceNodeId != null && traceNodeId !== n.id,
      });
      const rows = rowsOf(shownNodes);
      if (L === 'pyramid' || L === 'layers') {
        const nL = Math.max(rows.length, cfg.levels?.length ?? 0);
        const bottomUp = L === 'pyramid' && cfg.pyramidDir === 'bottom-up';
        const orderIdx = Array.from({ length: nL }, (_, i) => (bottomUp ? nL - 1 - i : i));
        body = `<div class="fb-rows">${orderIdx.map((lvl, visualPos) => {
          const w = L === 'pyramid' ? 38 + (62 * visualPos) / Math.max(1, nL - 1) : 100;
          const items = rows[lvl] ?? [];
          return `<div class="fb-band" style="width:${w}%;margin:0 auto;${TONE(cfg.levelTones?.[lvl] ?? lvl + 1)}">`
            + (cfg.levels?.[lvl] ? `<span class="fb-band__label">${esc(tx(cfg.levels[lvl]))}</span>` : '')
            + `<div class="fb-row">${items.map(html).join('')}</div></div>`;
        }).join('')}</div>`;
      } else if (L === 'cycle' || L === 'circular-flow' || L === 'radial') {
        body = `<div class="fb-rows">${shownNodes.map(html).join('')}</div>`;
      } else {
        body = `<div class="fb-rows">${rows.map((r) => `<div class="fb-row">${r.map(html).join('')}</div>`).join('')}</div>`;
      }
      if (hid) {
        const choices = shuffle([hid.label, ...(cfg.decoys ?? [])].map(tx), rng((o.seed ?? 7) + st.step));
        extra = `<p class="fb-ask">What comes next?</p><div class="fb-choices">${choices.map((t) => `<button type="button" class="fb-choice${st.wrong.has(t) ? ' fb-choice--no' : ''}" data-choice="${esc(t)}">${esc(t)}</button>`).join('')}</div>`;
      }
    }
    const v = st.marks ? st.marks.filter((m) => m.ok).length : 0;
    const hud = legendHtml() + traceBarHtml() + roundsBarHtml() + stepperBar;
    host.innerHTML = `<div class="fb fb--${L} fb--${mode}${lookOf().overshoot ? '' : ' fb--still'}">`
      + ((cfg.title || st.marks) ? `<div class="fb-head">${cfg.title ? `<h3 class="fb-title">${esc(tx(cfg.title))}</h3>` : ''}`
        + (st.marks ? `<span class="fb-verdict${v < st.marks.length ? ' fb-verdict--miss' : ''}">${v} / ${st.marks.length} in place</span>` : '') + '</div>' : '')
      + `<div class="fb-stage"><svg class="fb-svg" aria-hidden="true"></svg>${body}</div>${hud}${extra}${tray}</div>`;
    if (st.marks) for (const m of st.marks) {
      const el = host.querySelector(`.fb-socket[data-slot="${m.slot}"]`);
      el?.insertAdjacentHTML('beforeend', `<span class="fb-mark fb-mark--${m.ok ? 'ok' : 'no'}">${m.ok ? '\u2713' : '\u2715'}</span>`);
    }
    layout();
  };

  const markerFor = (kind) => {
    const map = { authority: 'authority', accountability: 'accountability', 'gang-plank': 'gang-plank', real: 'real', money: 'money', true: 'true', false: 'false' };
    return `${uid}-${map[kind] ?? 'def'}`;
  };

  const layout = () => {
    applyToneInks(host);
    const stage = host.querySelector('.fb-stage'), svg = host.querySelector('.fb-svg');
    if (!stage || !svg) return;
    const portrait = !!host.closest?.('.sim-dom-root--portrait');
    const W = stage.clientWidth || 620;
    const H = Math.max(stage.clientHeight, L === 'circular-flow' || L === 'radial' ? 310 : 300);

    // Cycle: cards round an ellipse sized to the stage.
    if (L === 'cycle' && st.mode !== 'order' && !portrait) {
      const cards = [...stage.querySelectorAll('.fb-node')];
      const all = nodes.length;
      cards.forEach((el) => {
        const i = nodes.findIndex((n) => n.id === el.dataset.node);
        const a = -Math.PI / 2 + (i / all) * Math.PI * 2;
        el.style.left = `${W / 2 + Math.cos(a) * (W / 2 - 82)}px`;
        el.style.top = `${H / 2 + Math.sin(a) * (H / 2 - 46)}px`;
      });
    } else if (L === 'circular-flow' && st.mode !== 'order' && !portrait) {
      const cards = [...stage.querySelectorAll('.fb-node')];
      if (cards.length === 2) {
        cards[0].style.left = `${Math.max(88, W * 0.17)}px`;
        cards[0].style.top = `${H / 2}px`;
        cards[1].style.left = `${Math.min(W - 88, W * 0.83)}px`;
        cards[1].style.top = `${H / 2}px`;
      } else {
        const all = cards.length;
        cards.forEach((el, idx) => {
          const n = nodes.find((q) => q.id === el.dataset.node);
          let a = Math.PI + (idx / all) * Math.PI * 2;
          if (all === 4 && n?.role === 'sector') a = idx === 0 ? Math.PI : 0;
          if (all === 4 && n?.role === 'market') a = idx === 1 ? -Math.PI / 2 : Math.PI / 2;
          el.style.left = `${W / 2 + Math.cos(a) * (W / 2 - 90)}px`;
          el.style.top = `${H / 2 + Math.sin(a) * (H / 2 - 52)}px`;
        });
      }
    } else if (L === 'radial' && st.mode !== 'order' && !portrait) {
      const cards = [...stage.querySelectorAll('.fb-node')];
      const hubNode = nodes.find((n) => n.role === 'hub') ?? nodes[0];
      const spokes = cards.filter((el) => el.dataset.node !== hubNode.id);
      const hubEl = cards.find((el) => el.dataset.node === hubNode.id);
      if (hubEl) { hubEl.style.left = `${W / 2}px`; hubEl.style.top = `${H / 2}px`; }
      spokes.forEach((el, i) => {
        const a = -Math.PI / 2 + (i / Math.max(1, spokes.length)) * Math.PI * 2;
        el.style.left = `${W / 2 + Math.cos(a) * (W / 2 - 86)}px`;
        el.style.top = `${H / 2 + Math.sin(a) * (H / 2 - 48)}px`;
      });
    }

    svg.replaceChildren();
    for (const l of stage.querySelectorAll('.fb-elabel')) l.remove();
    // Transform-immune layout measurement: immune to CSS scale(0.5->1) pop animations so
    // arrows and edge badges never snap or jitter mid-transition.
    const centeredLayout = (L === 'cycle' || L === 'circular-flow' || L === 'radial') && st.mode !== 'order' && !portrait;
    const box = (el) => {
      if (centeredLayout && el.classList.contains('fb-node')) {
        const w = el.offsetWidth, h = el.offsetHeight;
        return { x: el.offsetLeft - w / 2, y: el.offsetTop - h / 2, w, h };
      }
      let x = 0, y = 0, cur = el;
      while (cur && cur !== stage) {
        x += cur.offsetLeft;
        y += cur.offsetTop;
        cur = cur.offsetParent;
      }
      return { x, y, w: el.offsetWidth, h: el.offsetHeight };
    };
    const defs = document.createElementNS(SVGNS, 'defs');
    const mk = (id, cls) => `<marker id="${id}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto-start-reverse"><path class="fb-head-mark ${cls}" d="M0 0L10 5L0 10z"/></marker>`;
    defs.innerHTML = mk(`${uid}-def`, '')
      + mk(`${uid}-authority`, 'fb-head-mark--authority')
      + mk(`${uid}-accountability`, 'fb-head-mark--accountability')
      + mk(`${uid}-gang-plank`, 'fb-head-mark--gang-plank')
      + mk(`${uid}-real`, 'fb-head-mark--real')
      + mk(`${uid}-money`, 'fb-head-mark--money')
      + mk(`${uid}-true`, 'fb-head-mark--true')
      + mk(`${uid}-false`, 'fb-head-mark--false');
    svg.appendChild(defs);

    const els = new Map([...stage.querySelectorAll(st.mode === 'order' ? '.fb-socket' : '.fb-node')].map((el) => [st.mode === 'order' ? `n${el.dataset.slot}` : el.dataset.node, el]));
    const pairs = st.mode === 'order'
      ? [...els.keys()].slice(0, -1).map((k0, i) => ({ from: k0, to: `n${i + 1}` }))
      : edgesAll.filter((e) => els.has(e.from) && els.has(e.to) && (e.revealAt ?? 0) <= st.step);

    const traceCur = cfg.trace?.length ? cfg.trace[Math.max(0, Math.min(cfg.trace.length - 1, st.traceIdx ?? 0))] : null;
    const edgePairCount = new Map();
    for (const e of pairs) {
      const pk = [e.from, e.to].sort().join('|');
      edgePairCount.set(pk, (edgePairCount.get(pk) ?? 0) + 1);
    }

    pairs.forEach((e, idx) => {
      const a = box(els.get(e.from)), b = box(els.get(e.to));
      const kind = e.kind ?? 'solid';
      const curve = e.curve ?? 'auto';
      const pk = [e.from, e.to].sort().join('|');
      const parallel = (edgePairCount.get(pk) ?? 0) > 1;
      let d, lx, ly;

      if (curve === 'loop-back') {
        const right = e.side !== 'left';
        const sx = right ? a.x + a.w + 4 : a.x - 4;
        const sy = a.y + a.h / 2;
        const tx2 = right ? b.x + b.w + 10 : b.x - 10;
        const ty2 = b.y + b.h / 2;
        const gutter = right ? Math.max(a.x + a.w, b.x + b.w) + (portrait ? 30 : 54) : Math.min(a.x, b.x) - (portrait ? 30 : 54);
        d = `M${sx},${sy} C${gutter},${sy} ${gutter},${ty2} ${tx2},${ty2}`;
        lx = gutter;
        ly = (sy + ty2) / 2;
      } else if (kind === 'gang-plank' && !portrait && Math.abs((a.y + a.h / 2) - (b.y + b.h / 2)) < 40) {
        // Arc below the row so intermediate cards (e.g. DAG fan-in Project Cell) are never occluded
        const sx = a.x + a.w / 2, sy = a.y + a.h + 5;
        const tx2 = b.x + b.w / 2, ty2 = b.y + b.h + 5;
        const mx = (sx + tx2) / 2;
        const dipY = Math.max(sy, ty2) + 46;
        d = `M${sx},${sy} Q${mx},${dipY} ${tx2},${ty2}`;
        lx = mx;
        ly = (sy + ty2) / 4 + dipY / 2;
        stage.style.paddingBottom = '44px';
      } else if (L === 'circular-flow' && !portrait && (kind === 'real' || kind === 'money')) {
        const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
        const goRight = cb.x >= ca.x;
        const outer = kind === 'real';
        const yOff = outer ? (goRight ? -1 : 1) * (H * 0.42) : (goRight ? 1 : -1) * (H * 0.2);
        const startY = ca.y + (yOff < 0 ? -(a.h / 2 + 4) : (a.h / 2 + 4));
        const endY = cb.y + (yOff < 0 ? -(b.h / 2 + 10) : (b.h / 2 + 10));
        const startX = ca.x + (outer ? (goRight ? -12 : 12) : (goRight ? 16 : -16));
        const endX = cb.x + (outer ? (goRight ? 12 : -12) : (goRight ? -16 : 16));
        const cy = H / 2 + yOff;
        const mx = (startX + endX) / 2;
        d = `M${startX},${startY} Q${mx},${cy} ${endX},${endY}`;
        lx = mx;
        ly = (startY + endY) / 4 + cy / 2;
      } else {
        const [p, q] = edgePoints(a, b);
        let px = p.x, py = p.y, qx = q.x, qy = q.y;
        if (parallel && (kind === 'authority' || kind === 'accountability')) {
          const shift = kind === 'authority' ? -10 : 10;
          px += shift; qx += shift;
        }
        const mx = (px + qx) / 2, my = (py + qy) / 2;
        let bend = 0;
        if (curve === 'arc-cw') bend = 0.24;
        else if (curve === 'arc-ccw') bend = -0.24;
        else if (L === 'cycle' && !portrait) bend = 0.18;
        else if (L === 'circular-flow' && portrait) bend = kind === 'real' ? 0.28 : -0.28;
        const cx = mx - (qy - py) * bend, cy = my + (qx - px) * bend;
        d = `M${px},${py} Q${cx},${cy} ${qx},${qy}`;
        lx = (mx + cx) / 2;
        ly = (my + cy) / 2;
      }

      const path = document.createElementNS(SVGNS, 'path');
      path.setAttribute('d', d);
      const isTraceEdge = traceCur?.edgeIndex != null && traceCur.edgeIndex === idx;
      const isDimEdge = traceCur != null && traceCur.edgeIndex != null && !isTraceEdge;
      const edgeKey = `${e.from}>${e.to}:${idx}`;
      const cls = [
        'fb-edge',
        kind !== 'solid' ? `fb-edge--${kind}` : '',
        isTraceEdge ? 'fb-edge--trace' : '',
        isDimEdge ? 'fb-edge--dim' : '',
        st.seen.has(edgeKey) || kind === 'dashed' || kind === 'accountability' || kind === 'gang-plank' ? '' : 'fb-edge--new',
      ].filter(Boolean).join(' ');
      path.setAttribute('class', cls);
      const mId = markerFor(kind);
      path.setAttribute('marker-end', `url(#${mId})`);
      if (kind === 'gang-plank') path.setAttribute('marker-start', `url(#${mId})`);
      svg.appendChild(path);
      st.seen.add(edgeKey);

      const badgeText = e.badge ?? e.label ?? (kind === 'true' ? 'T' : kind === 'false' ? 'F' : null);
      if (badgeText) {
        const lab = document.createElement('span');
        lab.className = `fb-elabel${kind !== 'solid' ? ` fb-elabel--${kind}` : ''}`;
        lab.textContent = tx(badgeText);
        lab.style.left = `${lx}px`;
        lab.style.top = `${ly}px`;
        stage.appendChild(lab);
      }
    });
    o.onLayout?.();
  };

  const onDrop = (id, bin) => {
    if (bin === 'tray') delete st.placed[id];
    else {
      const other = Object.keys(st.placed).find((kk) => st.placed[kk] === bin);
      if (other) { if (st.placed[id]) st.placed[other] = st.placed[id]; else delete st.placed[other]; }
      st.placed[id] = bin;
    }
    st.marks = null;
    draw();
    o.onChange?.(api);
  };

  const triggerTap = (id) => {
    const node = nodes.find((n) => n.id === id);
    if (!node || node.tap === false) return;
    st.activeId = st.activeId === id ? null : id;
    draw();
    tapCb?.(st.activeId, st.activeId ? node : null);
    o.onChange?.(api);
  };

  const onClick = (e) => {
    const actBtn = e.target.closest?.('[data-fb-act]');
    if (actBtn) {
      const act = actBtn.dataset.fbAct;
      if (act === 'trace-prev' && st.traceIdx > 0) { st.traceIdx -= 1; draw(); o.onChange?.(api); }
      else if (act === 'trace-next' && cfg.trace && st.traceIdx < cfg.trace.length - 1) { st.traceIdx += 1; draw(); o.onChange?.(api); }
      else if (act === 'round-prev' && st.round > 1) { st.round -= 1; draw(); o.onChange?.(api); }
      else if (act === 'round-next' && cfg.rounds && st.round < (cfg.rounds.maxRounds ?? 5)) { st.round += 1; draw(); o.onChange?.(api); }
      else if (act === 'page-prev' && st.page > 0) { st.page -= 1; draw(); o.onChange?.(api); }
      else if (act === 'page-next') { st.page += 1; draw(); o.onChange?.(api); }
      return;
    }
    const b = e.target.closest?.('.fb-choice');
    if (b) {
      const hid = hiddenNext();
      if (!hid) return;
      if (b.dataset.choice === tx(hid.label)) {
        st.solved = true;
        st.step = Math.max(st.step, hid.revealAt ?? st.step);
        draw();
        burst(host.querySelector('.fb-stage'), 0, [...host.querySelectorAll('.fb-node')].find((n) => n.dataset.node === hid.id));
        o.announce?.(`Right: ${tx(hid.label)}.`);
      } else {
        st.wrong.add(b.dataset.choice);
        draw();
        o.announce?.('Not that one. Try again.');
      }
      o.onChange?.(api);
      return;
    }
    if (hasTap && st.mode !== 'order') {
      const card = e.target.closest?.('.fb-node--tap');
      if (card && host.contains(card)) triggerTap(card.dataset.node);
    }
  };

  const onKey = (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const card = e.target.closest?.('.fb-node--tap');
    if (!card || !host.contains(card)) return;
    e.preventDefault();
    triggerTap(card.dataset.node);
  };

  host.addEventListener('click', onClick);
  host.addEventListener('keydown', onKey);
  let relay = 0;
  const onAnim = () => { cancelAnimationFrame(relay); relay = requestAnimationFrame(layout); };
  host.addEventListener('animationend', onAnim);

  const api = {
    get mode() { return st.mode; },
    get placedCount() { return Object.keys(st.placed).length; },
    get activeNode() { return st.activeId; },
    get traceIndex() { return st.traceIdx; },
    get round() { return st.round; },
    setStep(step) {
      const mode = modeAt(step);
      if (mode !== st.mode || step !== st.step) { st.placed = {}; st.marks = null; st.wrong = new Set(); st.solved = false; }
      st.step = step;
      st.mode = mode;
      draw();
    },
    setActive(nodeId) { st.activeId = nodeId ?? null; draw(); },
    setTrace(idx) {
      if (!cfg.trace?.length) return;
      st.traceIdx = Math.max(0, Math.min(cfg.trace.length - 1, Math.trunc(Number(idx) || 0)));
      draw();
    },
    setRound(r) {
      if (!cfg.rounds) return;
      st.round = Math.max(1, Math.min(cfg.rounds.maxRounds ?? 5, Math.trunc(Number(r) || 1)));
      draw();
    },
    check() {
      if (st.mode !== 'order') return [];
      const order = nodes.filter((n) => (n.revealAt ?? 0) <= st.step);
      st.marks = order.map((n, i) => {
        const id = Object.keys(st.placed).find((kk) => st.placed[kk] === `n${i}`);
        return { slot: i, id, ok: id === n.id };
      });
      draw();
      if (st.marks.every((m) => m.ok)) burst(host.querySelector('.fb-stage'));
      o.announce?.(`${st.marks.filter((m) => m.ok).length} of ${st.marks.length} in place.`);
      return st.marks;
    },
    reset() {
      st.placed = {}; st.marks = null; st.wrong = new Set(); st.solved = false;
      st.activeId = cfg.activeId ?? null;
      if (cfg.trace?.length) st.traceIdx = 0;
      if (cfg.rounds) st.round = 1;
      st.page = 0;
      draw();
    },
    layout,
    destroy() {
      pick?.destroy();
      host.removeEventListener('click', onClick);
      host.removeEventListener('keydown', onKey);
      host.removeEventListener('animationend', onAnim);
      cancelAnimationFrame(relay);
      host.innerHTML = '';
    },
  };
  pick = simPick(host, { items: '[data-item]', targets: '[data-bin]', onDrop, announce: o.announce });
  draw();
  return api;
}

// Where an arrow leaves box a and enters box b (on their edges, toward each other).
function edgePoints(a, b) {
  const ca = { x: a.x + a.w / 2, y: a.y + a.h / 2 }, cb = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const exit = (bx, from, to, pad) => {
    const dx = to.x - from.x, dy = to.y - from.y;
    const sx = dx ? (bx.w / 2 + pad) / Math.abs(dx) : Infinity, sy = dy ? (bx.h / 2 + pad) / Math.abs(dy) : Infinity;
    const s = Math.min(sx, sy);
    return { x: from.x + dx * s, y: from.y + dy * s };
  };
  return [exit(a, ca, cb, 4), exit(b, cb, ca, 10)];
}

/** A scene that is only a flow board: static CONFIG, BEAT_STEP_MAP, ARIA_LABEL. */
export class FlowScene extends DomSimulation {
  static WIDTH = 680;
  static HEIGHT = 520;
  static PORTRAIT_WIDTH = 380;
  static PORTRAIT_HEIGHT = 900;
  static LAYOUT = 'frame';
  static CONFIG = null;
  static CONTROLS = [
    { type: 'button', id: 'check', label: 'Check' },
    { type: 'button', id: 'again', label: 'Again' },
  ];

  async setup() {
    await super.setup();
    this.render({ css: SIM_LOOK_DOM_CSS + FLOW_CSS, rootClass: 'sl-backdrop' });
    const host = mountEl(this.root, 'sim-scroll fb-host');
    const cfg = this.constructor.CONFIG;
    if (!cfg) throw new Error('FlowScene: set static CONFIG');
    this.fb = mountFlow(host, cfg, { onChange: () => this.requestUiUpdate?.(), onLayout: () => this.relayout() });
    this._ro = new ResizeObserver(() => this.fb?.layout());
    this._ro.observe(this.root);
  }

  onBeatChange(beat) {
    const map = normalizeBeatMap(this.constructor.BEAT_STEP_MAP ?? [[{ idx: 0 }]], this.constructor.name);
    const b = Math.max(0, Math.min(map.length - 1, Math.trunc(Number.isFinite(beat) ? beat : 0)));
    this.stepIndex = map[b][0].idx;
    this.root.dataset.step = String(this.stepIndex);
    this.fb.setStep(this.stepIndex);
    this.requestUiUpdate?.();
  }

  refreshTheme() { this.fb?.layout(); }
  isControlHidden() { return !this.fb || this.fb.mode !== 'order'; }
  isControlDisabled(id) { return id === 'check' && this.fb?.placedCount === 0; }
  onControlChange(id) {
    if (this.isControlHidden(id)) return;
    if (id === 'check') this.fb.check();
    if (id === 'again') this.fb.reset();
    this.requestUiUpdate?.();
  }

  destroy() {
    this._ro?.disconnect();
    this.fb?.destroy();
    super.destroy();
  }
}
