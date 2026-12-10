/**
 * SimDataStruct - Flagship interactive DOM + SVG CS/IP Workbench (matching
 * SimCodeTrace visual craft: cushioned Quill cards, on-stage tactile toolbar,
 * curved SVG traversal/swap/axis arrows, zero dead space, responsive 390px).
 *
 * Strictly CSS custom properties (zero hardcoded hex/rgb); ASCII-only.
 */
import { seqTapeSpec, stackQueueSpec, sortSearchSpec, numpyGridSpec } from './SimDataStructSpec.js';

export { seqTapeSpec, stackQueueSpec, sortSearchSpec, numpyGridSpec };

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));

export const DATA_STRUCT_CSS = `
.sds-wrap { display: flex; flex-direction: column; gap: 10px; padding: 12px 14px; color: var(--sim-label); font-family: var(--sim-font, 'Nunito', system-ui, sans-serif); box-sizing: border-box; width: 100%; }
.sds-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px; border-radius: calc(14px * var(--look-radius, 1)); background: var(--sim-bg-surface); border: calc(2px * var(--look-rim, 1)) solid var(--sim-stroke); box-shadow: 0 calc(3px * var(--look-lip, 1)) 0 color-mix(in oklab, var(--sim-stroke) 45%, transparent); }
.sds-btns { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.sds-btn { font-family: var(--sim-font-display, var(--sim-font, system-ui, sans-serif)); font-size: 14px; font-weight: 700; padding: 6px 12px; border-radius: calc(10px * var(--look-radius, 1)); background: var(--sim-bg-surface); color: var(--sim-label); border: calc(2px * var(--look-rim, 1)) solid var(--sim-stroke); cursor: pointer; box-shadow: 0 calc(2px * var(--look-lip, 1)) 0 color-mix(in oklab, var(--sim-stroke) 50%, transparent); transition: transform 100ms ease, background 120ms ease; }
.sds-btn:hover { border-color: var(--sim-accent); }
.sds-btn:active { transform: translateY(1px); }
.sds-btn--pri { background: var(--sim-accent); color: var(--sim-bg-deep); border-color: var(--sim-accent); }
.sds-btn--good { background: var(--sim-good); color: var(--sim-bg-deep); border-color: var(--sim-good); }
.sds-chip { font-family: var(--sim-font-mono, monospace); font-size: 14px; font-weight: 800; padding: 4px 11px; border-radius: var(--look-pill, 999px); background: color-mix(in oklab, var(--sim-series-1) 16%, var(--sim-bg-surface)); color: var(--sim-label); border: 2px solid var(--sim-series-1); }
.sds-chip--good { background: color-mix(in oklab, var(--sim-good) 16%, var(--sim-bg-surface)); color: var(--sim-label); border-color: var(--sim-good); }
.sds-chip--warn { background: color-mix(in oklab, var(--sim-warning) 16%, var(--sim-bg-surface)); color: var(--sim-label); border-color: var(--sim-warning); }
.sds-card { background: var(--sim-bg-surface); border: calc(2px * var(--look-rim, 1)) solid var(--sim-stroke); border-radius: calc(14px * var(--look-radius, 1)); padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; box-shadow: 0 calc(3px * var(--look-lip, 1)) 0 color-mix(in oklab, var(--sim-stroke) 38%, transparent); }
.sds-card-hdr { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; padding-bottom: 7px; border-bottom: 1.5px solid color-mix(in oklab, var(--sim-stroke) 55%, transparent); }
.sds-card-title { font-family: var(--sim-font-display, var(--sim-font, system-ui, sans-serif)); font-weight: 700; font-size: 16px; color: var(--sim-label); }
.sds-card-sub { font-family: var(--sim-font-mono, monospace); font-size: 14px; font-weight: 700; color: var(--sim-label-muted); }
.sds-tape-box { position: relative; padding-top: 26px; }
.sds-hops-svg { position: absolute; left: 0; top: 0; width: 100%; height: 28px; pointer-events: none; overflow: visible; }
.sds-tape { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 6px; }
.sds-cell { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px 3px; border-radius: calc(12px * var(--look-radius, 1)); background: var(--sim-bg-surface); border: 2px solid var(--sim-stroke); cursor: pointer; box-shadow: 0 calc(2px * var(--look-lip, 1)) 0 color-mix(in oklab, var(--sim-stroke) 50%, transparent); transition: transform 140ms ease, border-color 140ms ease; }
.sds-cell--pick { border-color: var(--sim-good); background: color-mix(in oklab, var(--sim-good) 16%, var(--sim-bg-surface)); transform: translateY(-4px); box-shadow: 0 calc(4px * var(--look-lip, 1)) 0 color-mix(in oklab, var(--sim-good) 40%, transparent); }
.sds-idx-pos { font-family: var(--sim-font-mono, monospace); font-size: 14px; font-weight: 800; color: var(--sim-label); padding: 1px 6px; border-radius: 6px; background: color-mix(in oklab, var(--sim-series-1) 16%, var(--sim-bg-surface)); border: 1.5px solid var(--sim-series-1); }
.sds-val { font-family: var(--sim-font-display, var(--sim-font-mono, monospace)); font-size: 22px; font-weight: 800; color: var(--sim-label); line-height: 1.1; }
.sds-idx-neg { font-family: var(--sim-font-mono, monospace); font-size: 14px; font-weight: 800; color: var(--sim-series-4-ink, var(--sim-label-muted)); }
.sds-ord { font-family: var(--sim-font-mono, monospace); font-size: 14px; font-weight: 800; padding: 1px 7px; border-radius: var(--look-pill, 999px); background: color-mix(in oklab, var(--sim-good) 16%, var(--sim-bg-surface)); border: 2px solid var(--sim-good); color: var(--sim-label); }
.sds-out-tray { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 12px; border-radius: 12px; background: var(--sim-bg-surface); border: 2px dashed var(--sim-stroke); font-size: 15px; }
.sds-out-tile { font-family: var(--sim-font-mono, monospace); font-size: 15px; font-weight: 800; padding: 4px 10px; border-radius: 9px; background: color-mix(in oklab, var(--sim-good) 16%, var(--sim-bg-surface)); border: 2px solid var(--sim-good); color: var(--sim-label); }
.sds-bars-wrap { position: relative; padding: 26px 12px 10px; background: var(--sim-bg-surface); border-radius: 12px; border: 1.5px solid var(--sim-stroke); }
.sds-swap-svg { position: absolute; left: 12px; top: 2px; width: calc(100% - 24px); height: 26px; pointer-events: none; overflow: visible; }
.sds-bars { display: flex; align-items: flex-end; justify-content: center; gap: 8px; height: 184px; }
.sds-bar-col { flex: 1 1 0; max-width: 78px; display: flex; flex-direction: column; align-items: center; gap: 5px; height: 100%; justify-content: flex-end; }
.sds-bar { width: 100%; border-radius: 10px 10px 4px 4px; background: color-mix(in oklab, var(--sim-series-1) 20%, var(--sim-bg-surface)); border: 2px solid var(--sim-series-1); display: flex; align-items: flex-start; justify-content: center; padding-top: 6px; font-family: var(--sim-font-display, var(--sim-font-mono, monospace)); font-size: 16px; font-weight: 800; color: var(--sim-label); transition: height 180ms ease; }
.sds-bar--cmp { background: color-mix(in oklab, var(--sim-warning) 22%, var(--sim-bg-surface)); border-color: var(--sim-warning); }
.sds-bar--swap { background: color-mix(in oklab, var(--sim-series-6) 22%, var(--sim-bg-surface)); border-color: var(--sim-series-6); }
.sds-bar--sorted { background: color-mix(in oklab, var(--sim-good) 22%, var(--sim-bg-surface)); border-color: var(--sim-good); }
.sds-bar--dim { opacity: 0.34; }
.sds-ptr { font-family: var(--sim-font-mono, monospace); font-size: 14px; font-weight: 800; padding: 2px 6px; border-radius: 6px; background: var(--sim-bg-surface); color: var(--sim-label-muted); border: 1.5px solid var(--sim-stroke); }
.sds-ptr--lit { background: color-mix(in oklab, var(--sim-accent) 18%, var(--sim-bg-surface)); color: var(--sim-label); border: 2px solid var(--sim-accent); }
.sds-kpis { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.sim-dom-root--portrait .sds-kpis { grid-template-columns: minmax(0, 1fr); }
.sds-kpi { padding: 7px 10px; border-radius: 10px; background: var(--sim-bg-surface); border: 1.5px solid var(--sim-stroke); display: flex; justify-content: space-between; align-items: center; font-family: var(--sim-font-mono, monospace); font-size: 14px; font-weight: 800; color: var(--sim-label); }
.sds-caption { padding: 10px 12px; border-radius: 12px; background: var(--sim-bg-surface); border: 2px solid var(--sim-stroke); font-size: 14px; font-weight: 700; line-height: 1.4; color: var(--sim-label); }
.sds-split { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; align-items: stretch; }
.sds-stack-tube { display: flex; flex-direction: column-reverse; align-items: stretch; gap: 6px; min-height: 186px; padding: 12px; border-radius: 0 0 16px 16px; border: 2.5px solid var(--sim-accent); border-top: none; background: var(--sim-bg-surface); }
.sds-stack-item { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; border-radius: 9px; font-family: var(--sim-font-mono, monospace); font-size: 15px; font-weight: 800; background: color-mix(in oklab, var(--sim-series-1) 16%, var(--sim-bg-surface)); border: 2px solid var(--sim-series-1); color: var(--sim-label); }
.sds-stack-item:last-child { background: color-mix(in oklab, var(--sim-good) 16%, var(--sim-bg-surface)); border-color: var(--sim-good); }
.sds-np-grid { display: grid; gap: 7px; justify-content: center; padding: 10px; border-radius: 12px; background: var(--sim-bg-surface); border: 1.5px solid var(--sim-stroke); }
.sds-np-cell { min-width: 52px; padding: 10px 6px; border-radius: 10px; text-align: center; font-family: var(--sim-font-mono, monospace); font-size: 16px; font-weight: 800; background: var(--sim-bg-surface); border: 1.5px solid var(--sim-stroke); color: var(--sim-label); }
.sds-np-res { background: color-mix(in oklab, var(--sim-good) 16%, var(--sim-bg-surface)); border: 2px solid var(--sim-good); color: var(--sim-label); }
`;

export function renderSeqTapeHtml(spec, activePreset = '') {
  const n = spec.length;
  const pickOrder = new Map();
  spec.pickedIndices.forEach((idx, ord) => pickOrder.set(idx, ord + 1));

  // Build SVG traversal hop arcs showing exact slice order (reverses on negative step!)
  let arcs = '';
  for (let k = 0; k < spec.pickedIndices.length - 1; k++) {
    const i0 = spec.pickedIndices[k], i1 = spec.pickedIndices[k + 1];
    const x0 = ((i0 + 0.5) / n) * 100;
    const x1 = ((i1 + 0.5) / n) * 100;
    const mx = (x0 + x1) * 0.5;
    arcs += `<path d="M ${x0} 24 Q ${mx} 2 ${x1} 24" fill="none" stroke="var(--sim-good)" stroke-width="2" stroke-linecap="round" marker-end="url(#sds-arr)"/>`;
  }

  const cells = spec.items.map((ch, i) => {
    const picked = pickOrder.has(i);
    const neg = i - n;
    return `<div class="sds-cell ${picked ? 'sds-cell--pick' : ''}" data-idx="${i}">
      <span class="sds-idx-pos">${i}</span>
      <span class="sds-val">${esc(ch)}</span>
      ${spec.showNegIdx ? `<span class="sds-idx-neg">${neg}</span>` : ''}
      ${picked ? `<span class="sds-ord">#${pickOrder.get(i)}</span>` : '<span style="height:22px"></span>'}
    </div>`;
  }).join('');

  const presets = [
    ['1:5:1', 's[1:5]'],
    ['0:6:2', 's[::2]'],
    ['::-1', 's[::-1] Reverse'],
    ['-4:-1:1', 's[-4:-1]'],
  ].map(([val, lbl]) => `<button type="button" class="sds-btn ${activePreset === val ? 'sds-btn--pri' : ''}" data-act="preset" data-val="${val}">${lbl}</button>`).join('');

  const outTiles = spec.result.length
    ? spec.result.map((ch) => `<span class="sds-out-tile">'${esc(ch)}'</span>`).join('')
    : '<span style="color:var(--sim-label-muted);font-weight:700">Empty slice []</span>';

  return `<div class="sds-wrap">
    <div class="sds-toolbar">
      <div class="sds-btns">${presets}</div>
      <span class="sds-chip ${spec.isReversed ? 'sds-chip--good' : ''}">s${esc(spec.expr)}</span>
    </div>
    <div class="sds-card">
      <div class="sds-card-hdr">
        <span class="sds-card-title">Python 3 Dual-Index Sequence Tape</span>
        <span class="sds-card-sub">step = ${spec.step} (${spec.step < 0 ? 'Right \u2192 Left' : 'Left \u2192 Right'})</span>
      </div>
      <div class="sds-tape-box">
        <svg class="sds-hops-svg" viewBox="0 0 100 28" preserveAspectRatio="none">
          <defs><marker id="sds-arr" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,1 L7,4 L0,7 Z" fill="var(--sim-good)"/></marker></defs>
          ${arcs}
        </svg>
        <div class="sds-tape">${cells}</div>
      </div>
      <div class="sds-out-tray">
        <strong style="font-family:var(--sim-font-mono,monospace);font-size:14px;color:var(--sim-label)">Result:</strong>
        ${outTiles}
        <span style="margin-left:auto;font-family:var(--sim-font-mono,monospace);font-size:15px;font-weight:800;color:var(--sim-label)">"${esc(spec.result.join(''))}"</span>
      </div>
    </div>
    <div class="sds-caption">${spec.isReversed ? 'Negative step (-1) reverses direction: starts at -1 (N) and walks backward to 0 (P)!' : 'Top badge = positive index (0..5), bottom = negative index (-6..-1). Tap any tile to move start, or click s[::-1]!'}</div>
  </div>`;
}

export function renderSortSearchHtml(spec, stepIdx = 0) {
  const s = spec.steps[Math.max(0, Math.min(spec.steps.length - 1, stepIdx))];
  const arr = s.arr || [];
  const maxVal = Math.max(1, ...arr);
  const isBin = spec.algo === 'binary-search';

  let swapArc = '';
  if (s.swap && s.swap.length === 2) {
    const x0 = ((s.swap[0] + 0.5) / arr.length) * 100;
    const x1 = ((s.swap[1] + 0.5) / arr.length) * 100;
    const mx = (x0 + x1) * 0.5;
    swapArc = `<path d="M ${x0} 22 Q ${mx} 2 ${x1} 22" fill="none" stroke="var(--sim-series-6)" stroke-width="2.4" stroke-dasharray="4 2"/>`;
  }

  const bars = arr.map((v, i) => {
    const hPct = Math.max(24, Math.round((v / maxVal) * 94));
    const isSorted = (s.sorted || []).includes(i);
    const isSwap = s.swap && s.swap.includes(i);
    const isCmp = (s.compare || []).includes(i);
    const isDim = isBin && s.lo != null && s.hi != null && (i < s.lo || i > s.hi) && !isSorted;
    const cls = isSorted ? 'sds-bar--sorted' : isSwap ? 'sds-bar--swap' : isCmp ? 'sds-bar--cmp' : '';
    const ptrs = [];
    if (isBin && s.lo === i) ptrs.push('L');
    if (isBin && s.mid === i) ptrs.push('M');
    if (isBin && s.hi === i) ptrs.push('H');
    return `<div class="sds-bar-col">
      <div class="sds-bar ${cls} ${isDim ? 'sds-bar--dim' : ''}" style="height:${hPct}%">${v}</div>
      <div class="sds-ptr ${ptrs.length ? 'sds-ptr--lit' : ''}">${ptrs.length ? ptrs.join('/') : `[${i}]`}</div>
    </div>`;
  }).join('');

  const algos = [
    ['bubble', 'Bubble'],
    ['insertion', 'Insertion'],
    ['binary-search', 'Binary Search (29)'],
  ].map(([val, lbl]) => `<button type="button" class="sds-btn ${spec.algo === val ? 'sds-btn--pri' : ''}" data-act="algo" data-val="${val}">${lbl}</button>`).join('');

  return `<div class="sds-wrap">
    <div class="sds-toolbar">
      <div class="sds-btns">
        <button type="button" class="sds-btn" data-act="stepPrev">\u2190 Back</button>
        <button type="button" class="sds-btn sds-btn--pri" data-act="stepNext">Step \u2192</button>
        <button type="button" class="sds-btn sds-btn--good" data-act="stepEnd">Finish</button>
        <button type="button" class="sds-btn" data-act="stepReset">Reset</button>
      </div>
      <span class="sds-chip ${s.done ? 'sds-chip--good' : 'sds-chip--warn'}">Step ${stepIdx} / ${spec.totalSteps - 1}</span>
    </div>
    <div class="sds-card">
      <div class="sds-card-hdr">
        <div class="sds-btns">${algos}</div>
        <span class="sds-card-sub">${isBin ? 'O(log n) halve interval' : 'O(n\u00b2) adjacent trace'}</span>
      </div>
      <div class="sds-bars-wrap">
        <svg class="sds-swap-svg" viewBox="0 0 100 26" preserveAspectRatio="none">${swapArc}</svg>
        <div class="sds-bars">${bars}</div>
      </div>
      <div class="sds-kpis">
        <div class="sds-kpi"><span>Pass</span><strong style="color:var(--sim-accent)">${s.pass}</strong></div>
        <div class="sds-kpi"><span>${isBin ? 'Interval' : 'Comparisons'}</span><strong style="color:var(--sim-warning)">${isBin ? `[${s.lo}..${s.hi}]` : (s.comps ?? 0)}</strong></div>
        <div class="sds-kpi"><span>${isBin ? 'Target' : 'Swaps'}</span><strong style="color:var(--sim-good)">${isBin ? s.target : (s.swaps ?? 0)}</strong></div>
      </div>
    </div>
    <div class="sds-caption">${esc(s.note)}</div>
  </div>`;
}

export function renderStackNumpyHtml(stackSpec, stackStep, npSpec) {
  const st = stackSpec.steps[Math.max(0, Math.min(stackSpec.steps.length - 1, stackStep))];
  const stackItems = st.items.length
    ? st.items.map((v, idx) => `<div class="sds-stack-item"><span>${esc(v)}</span><span style="font-size:14px;color:${idx === st.items.length - 1 ? 'var(--sim-label)' : 'var(--sim-label-muted)'}">${idx === st.items.length - 1 ? '\u2190 TOP' : `idx ${idx}`}</span></div>`).join('')
    : '<div style="margin:auto;color:var(--sim-label-muted);font-weight:700">Empty Stack (Underflow)</div>';

  const cols = npSpec.shape[1];
  const gridCols = npSpec.axis === 1 ? cols + 1 : cols;
  let cellsHtml = '';
  npSpec.matrix.forEach((row, r) => {
    row.forEach((val) => { cellsHtml += `<div class="sds-np-cell">${val}</div>`; });
    if (npSpec.axis === 1) cellsHtml += `<div class="sds-np-cell sds-np-res">\u2192 ${npSpec.result[r]}</div>`;
  });
  if (npSpec.axis === 0) {
    npSpec.result.forEach((val) => { cellsHtml += `<div class="sds-np-cell sds-np-res">\u2193 ${val}</div>`; });
  }

  return `<div class="sds-wrap">
    <div class="sds-toolbar">
      <div class="sds-btns">
        <button type="button" class="sds-btn sds-btn--pri" data-act="stackPush">+ Push</button>
        <button type="button" class="sds-btn" data-act="stackPop">- Pop Top</button>
        <button type="button" class="sds-btn ${npSpec.axis === 0 ? 'sds-btn--good' : ''}" data-act="npAxis" data-val="0">axis=0 (\u2193 Cols)</button>
        <button type="button" class="sds-btn ${npSpec.axis === 1 ? 'sds-btn--good' : ''}" data-act="npAxis" data-val="1">axis=1 (\u2192 Rows)</button>
      </div>
      <span class="sds-chip">shape=(${npSpec.shape.join(', ')})</span>
    </div>
    <div class="sds-split">
      <div class="sds-card">
        <div class="sds-card-hdr"><span class="sds-card-title">LIFO Stack Cylinder</span><span class="sds-card-sub">size = ${st.items.length}</span></div>
        <div class="sds-stack-tube">${stackItems}</div>
      </div>
      <div class="sds-card">
        <div class="sds-card-hdr"><span class="sds-card-title">2D NumPy ${esc(npSpec.expr)}</span><span class="sds-card-sub">ndim = ${npSpec.ndim}</span></div>
        <div class="sds-np-grid" style="grid-template-columns: repeat(${gridCols}, minmax(48px, 1fr))">${cellsHtml}</div>
        <div class="sds-out-tray">
          <strong style="font-family:var(--sim-font-mono,monospace);font-size:14px;color:var(--sim-label)">Output:</strong>
          <span style="font-family:var(--sim-font-mono,monospace);font-size:15px;font-weight:800;color:var(--sim-label)">[${npSpec.result.join(', ')}]</span>
        </div>
      </div>
    </div>
    <div class="sds-caption">${esc(st.note)} &nbsp;&middot;&nbsp; NumPy ${esc(npSpec.expr)} collapses ${npSpec.axis === 0 ? 'vertically down each column' : 'horizontally across each row'}.</div>
  </div>`;
}

export function mountDataStruct(host, spec, o = {}) {
  if (!host) return;
  if (spec.kind === 'seq-tape') host.innerHTML = renderSeqTapeHtml(spec, o.activePreset);
  else if (spec.kind === 'sort-search') host.innerHTML = renderSortSearchHtml(spec, o.step ?? 0);
  else if (spec.kind === 'stack-numpy') host.innerHTML = renderStackNumpyHtml(spec.stack, o.stackStep ?? 0, spec.numpy);
}
