/**
 * SimCodeTrace - Interactive Python/algorithm execution tracer (DOM + measured
 * SVG stack-to-heap id() pointer arrows, Script/REPL toggle, call stack,
 * mutability/aliasing badges, try/except/finally unwind banner, file seek/tell
 * byte-tile strip, and operator-precedence tree).
 *
 * Promotes lean DOM FLIP / step-card / byte-tile primitives from AlgoKit.js.
 * Deterministic trace only; zero hardcoded hex/rgb; responsive 390px portrait; ASCII only.
 */
import { codeTraceSpec } from './SimCodeTraceSpec.js';

export { codeTraceSpec };

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));

/** True when reduced motion is preferred. */
export function reducedMotion() {
  try { return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches; } catch { return false; }
}

/** Screen px per design px inside a scaled .sim-dom-root (promoted from AlgoKit.js). */
export function domScale(el) {
  const root = el?.closest?.('.sim-dom-root') || el;
  const r = root?.getBoundingClientRect?.();
  const w = root?.offsetWidth;
  return r && w ? (r.width / w) || 1 : 1;
}

/** Lean FLIP transition helper (promoted from AlgoKit.js). */
export function flipElements(els, mutate, ms = 360) {
  const list = (Array.isArray(els) ? els : [els]).filter((e) => e?.style);
  const before = list.map((e) => e.getBoundingClientRect?.());
  mutate?.();
  if (reducedMotion()) return;
  list.forEach((e, i) => {
    const a = before[i];
    const b = e.getBoundingClientRect?.();
    if (!a || !b) return;
    const s = domScale(e);
    const dx = (a.left - b.left) / s;
    const dy = (a.top - b.top) / s;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
    e.style.transition = 'none';
    e.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    void e.getBoundingClientRect?.();
    e.style.transition = `transform ${ms}ms cubic-bezier(.3,1.2,.5,1)`;
    e.style.transform = '';
  });
}

/** Promoted lean numbered step card from AlgoKit.js. */
export function stepCardHtml(n, text, state = 'waiting') {
  const st = ['waiting', 'running', 'done'].includes(state) ? state : 'waiting';
  return `<div class="ct-step-card" data-state="${st}"><span class="ct-step-card__n">${esc(n)}</span><span class="ct-step-card__t">${esc(text)}</span></div>`;
}

/** Promoted lean byte/value tile from AlgoKit.js (used for file seek/tell buffer & array strips). */
export function byteTileHtml(val, idx, state = 'plain') {
  return `<span class="ct-byte" data-state="${esc(state)}"><span class="ct-byte__v">${esc(val)}</span><span class="ct-byte__i">${idx}</span></span>`;
}

export const CODE_TRACE_CSS = `
.ct-wrap { display: flex; flex-direction: column; gap: 12px; width: 100%; box-sizing: border-box;
  font-family: var(--sim-font, 'Nunito', sans-serif); color: var(--sim-label); }
.ct-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px;
  padding: 8px 12px; border-radius: calc(14px * var(--look-radius, 1));
  background: var(--sim-bg-surface); border: calc(2.5px * var(--look-rim, 1)) solid var(--sim-stroke);
  box-shadow: 0 calc(3px * var(--look-lip, 1)) 0 color-mix(in oklab, var(--sim-stroke) 45%, var(--sim-bg-deep)); }
.ct-btns { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }
.ct-btn { min-height: 38px; padding: 5px 13px; border-radius: calc(11px * var(--look-radius, 1)); cursor: pointer;
  font: 800 14px/1 var(--sim-font-display, var(--sim-font, sans-serif)); background: var(--sim-bg-surface); color: var(--sim-label);
  border: calc(2px * var(--look-rim, 1)) solid var(--sim-stroke);
  box-shadow: 0 calc(3px * var(--look-lip, 1)) 0 var(--sim-stroke); transition: transform 0.1s ease; }
.ct-btn:active { transform: translateY(2px); box-shadow: none; }
.ct-btn--go { background: var(--sim-accent); color: var(--sim-bg-deep); border-color: transparent;
  box-shadow: 0 calc(3px * var(--look-lip, 1)) 0 color-mix(in oklab, var(--sim-accent) 55%, var(--sim-stroke)); }
.ct-btn:disabled { opacity: 0.42; cursor: not-allowed; box-shadow: none; }
.ct-step-lbl { font: 800 15px/1 var(--sim-font-display, sans-serif); color: var(--sim-accent); }
.ct-main { display: grid; grid-template-columns: minmax(0, 0.96fr) minmax(0, 1.04fr); gap: 12px; align-items: start; }
.sim-dom-root--portrait .ct-main { grid-template-columns: minmax(0, 1fr); }
.ct-pane { border-radius: calc(16px * var(--look-radius, 1)); background: var(--sim-bg-surface);
  border: calc(2.5px * var(--look-rim, 1)) solid var(--sim-stroke); overflow: hidden;
  box-shadow: 0 calc(4px * var(--look-lip, 1)) 0 color-mix(in oklab, var(--sim-stroke) 48%, var(--sim-bg-deep)); }
.ct-pane__head { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px;
  font: 800 14px/1.2 var(--sim-font-display, var(--sim-font, sans-serif)); color: var(--sim-label);
  background: color-mix(in oklab, var(--sim-accent) 12%, var(--sim-bg-surface));
  border-bottom: 2px solid var(--sim-stroke); }
.ct-code { margin: 0; padding: 8px 0; font: 700 14px/1.65 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  overflow-x: auto; }
.ct-line { display: flex; gap: 10px; padding: 2px 12px; white-space: pre; border-left: 4px solid transparent; }
.ct-line--active { background: color-mix(in oklab, var(--sim-accent) 22%, transparent); border-left-color: var(--sim-accent); }
.ct-line--err { background: color-mix(in oklab, var(--sim-error) 22%, transparent); border-left-color: var(--sim-error); }
.ct-ln { min-width: 24px; text-align: right; color: var(--sim-label-muted); user-select: none; }
.ct-kw { color: var(--sim-series-5); font-weight: 800; }
.ct-str { color: var(--sim-good); }
.ct-num { color: var(--sim-warning); }
.ct-com { color: var(--sim-label-muted); font-style: italic; }
.ct-mem { position: relative; display: grid; grid-template-columns: minmax(0, 0.88fr) minmax(0, 1.12fr); gap: 22px;
  padding: 12px; min-height: 164px; }
.ct-col { display: flex; flex-direction: column; gap: 9px; min-width: 0; z-index: 2; }
.ct-col-title { font: 800 14px/1.1 var(--sim-font-display, var(--sim-font, sans-serif)); text-transform: uppercase; letter-spacing: 0.04em;
  color: var(--sim-label-muted); }
.ct-frame { border-radius: 12px; background: var(--sim-bg-surface); border: 2px solid var(--sim-stroke); padding: 8px 10px; }
.ct-frame--active { border-color: var(--sim-accent); }
.ct-frame__fn { font: 800 14px/1.2 var(--sim-font-mono, ui-monospace, monospace); color: var(--sim-label); margin-bottom: 5px; }
.ct-var { display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 4px 8px; margin-top: 4px;
  border-radius: 8px; background: color-mix(in oklab, var(--sim-series-1) 12%, var(--sim-bg-surface)); border: 1.5px solid var(--sim-stroke); font: 800 14px/1.2 var(--sim-font-mono, ui-monospace, monospace); }
.ct-dot { width: 10px; height: 10px; border-radius: 999px; background: var(--sim-accent); flex: none; }
.ct-obj { border-radius: 12px; background: var(--sim-bg-surface); border: 2px solid var(--sim-stroke); padding: 8px 10px; }
.ct-obj--changed { border-color: var(--sim-warning); background: color-mix(in oklab, var(--sim-warning) 16%, var(--sim-bg-surface)); }
.ct-obj--alias { border-color: var(--sim-series-4); }
.ct-obj__top { display: flex; justify-content: space-between; align-items: center; gap: 4px; font-size: 14px; margin-bottom: 4px; }
.ct-type { font: 800 14px/1 var(--sim-font-mono, ui-monospace, monospace); color: var(--sim-series-1-ink, var(--sim-label)); }
.ct-mut { padding: 2px 8px; border-radius: var(--look-pill, 999px); font: 800 14px/1.2 var(--sim-font, sans-serif);
  border: 2px solid var(--sim-stroke); background: var(--sim-bg-surface); color: var(--sim-label); }
.ct-mut--yes { border-color: var(--sim-warning); background: color-mix(in oklab, var(--sim-warning) 16%, var(--sim-bg-surface)); color: var(--sim-label); }
.ct-val { font: 800 15px/1.25 var(--sim-font-mono, ui-monospace, monospace); color: var(--sim-label); word-break: break-word; }
.ct-id { font: 700 14px/1.15 var(--sim-font-mono, ui-monospace, monospace); color: var(--sim-label-muted); margin-top: 3px; }
.ct-arrows { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; z-index: 3; }
.ct-exc { display: flex; align-items: center; gap: 8px; padding: 9px 12px; border-radius: 12px;
  font: 800 15px/1.3 var(--sim-font-display, var(--sim-font, sans-serif)); border: 2px solid var(--sim-error);
  background: color-mix(in oklab, var(--sim-error) 16%, var(--sim-bg-surface)); color: var(--sim-label); }
.ct-exc--finally { border-color: var(--sim-good); background: color-mix(in oklab, var(--sim-good) 16%, var(--sim-bg-surface)); }
.ct-exc--except { border-color: var(--sim-warning); background: color-mix(in oklab, var(--sim-warning) 16%, var(--sim-bg-surface)); }
.ct-out { padding: 8px 12px; font: 800 14px/1.35 var(--sim-font-mono, ui-monospace, monospace); color: var(--sim-label);
  background: color-mix(in oklab, var(--sim-good) 14%, var(--sim-bg-surface)); border-top: 2px solid var(--sim-stroke); white-space: pre-wrap; }
.ct-note { padding: 9px 12px; border-radius: 12px; background: color-mix(in oklab, var(--sim-accent) 14%, var(--sim-bg-surface));
  border: 2px solid var(--sim-stroke); font: 800 14px/1.35 var(--sim-font, sans-serif); color: var(--sim-label); }
.ct-file { padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
.ct-bytes { display: flex; flex-wrap: wrap; gap: 6px; align-items: flex-end; }
.ct-byte { display: inline-flex; flex-direction: column; align-items: center; min-width: 38px; padding: 5px 7px;
  border-radius: 9px; border: 2px solid var(--sim-stroke); background: var(--sim-bg-surface);
  box-shadow: 0 calc(2px * var(--look-lip, 1)) 0 var(--sim-stroke); }
.ct-byte[data-state="lit"] { border-color: var(--sim-accent); background: color-mix(in oklab, var(--sim-accent) 18%, var(--sim-bg-surface)); }
.ct-byte[data-state="kept"] { border-color: var(--sim-good); background: color-mix(in oklab, var(--sim-good) 16%, var(--sim-bg-surface)); }
.ct-byte__v { font: 800 15px/1.1 var(--sim-font-mono, ui-monospace, monospace); color: var(--sim-label); }
.ct-byte__i { font: 700 14px/1.1 var(--sim-font-mono, ui-monospace, monospace); color: var(--sim-label-muted); margin-top: 3px; }
.ct-step-card { display: flex; align-items: center; gap: 8px; padding: 7px 12px; border-radius: 12px;
  background: var(--sim-bg-surface); border: 2px solid var(--sim-stroke); font: 800 14px/1.25 var(--sim-font, sans-serif); }
.ct-step-card[data-state="running"] { border-color: var(--sim-accent); background: color-mix(in oklab, var(--sim-accent) 16%, var(--sim-bg-surface)); }
.ct-step-card[data-state="done"] { border-color: var(--sim-good); }
.ct-step-card__n { display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px;
  border-radius: 999px; background: var(--sim-accent); color: var(--sim-bg-deep); font: 800 14px/1 var(--sim-font-display, sans-serif); flex: none; }
`;

const PY_KW_RE = /\b(def|return|if|elif|else|for|while|in|try|except|finally|raise|with|as|import|from|class|True|False|None|and|or|not|pass|break|continue|open)\b/g;

function highlightPyLine(line) {
  const hashIdx = line.indexOf('#');
  const codePart = hashIdx >= 0 ? line.slice(0, hashIdx) : line;
  const comPart = hashIdx >= 0 ? line.slice(hashIdx) : '';
  // Split string literals first so keywords inside strings stay green
  const segs = codePart.split(/('[^']*'|"[^"]*")/g);
  let out = segs.map((seg, i) => {
    if (i % 2 === 1) return `<span class="ct-str">${esc(seg)}</span>`;
    let s = esc(seg);
    s = s.replace(PY_KW_RE, '<span class="ct-kw">$1</span>');
    s = s.replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="ct-num">$1</span>');
    return s;
  }).join('');
  if (comPart) out += `<span class="ct-com">${esc(comPart)}</span>`;
  return out || '&nbsp;';
}

function fmtVal(v) {
  if (v === null || v === undefined) return 'None';
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v) || typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

/** Render an optional small operator-precedence tree as inline SVG. */
export function exprTreeSvg(tree, o = {}) {
  if (!tree) return '';
  const w = o.w ?? 320;
  const h = o.h ?? 172;
  let edges = '';
  let nodes = '';
  function walk(node, x, y, span) {
    if (!node) return;
    const isLeaf = !node.left && !node.right;
    if (node.left) {
      const lx = x - span;
      const ly = y + 40;
      edges += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${lx.toFixed(1)}" y2="${ly.toFixed(1)}" stroke="var(--sim-stroke)" stroke-width="2"/>`;
      walk(node.left, lx, ly, span * 0.54);
    }
    if (node.right) {
      const rx = x + span;
      const ry = y + 40;
      edges += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${rx.toFixed(1)}" y2="${ry.toFixed(1)}" stroke="var(--sim-stroke)" stroke-width="2"/>`;
      walk(node.right, rx, ry, span * 0.54);
    }
    const fillCol = isLeaf ? 'var(--sim-bg-surface)' : 'color-mix(in oklab, var(--sim-accent) 18%, var(--sim-bg-surface))';
    const rimCol = isLeaf ? 'var(--sim-stroke)' : 'var(--sim-accent)';
    nodes += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="16" fill="${fillCol}" stroke="${rimCol}" stroke-width="2"/>`;
    nodes += `<text x="${x.toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="middle" style="fill:var(--sim-label);font:800 14px var(--sim-font-mono, ui-monospace, monospace)">${esc(node.op ?? node.value)}</text>`;
    if (!isLeaf && node.value != null) {
      nodes += `<text x="${(x + 21).toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="start" style="fill:var(--sim-label);font:800 14px var(--sim-font, sans-serif)">= ${esc(node.value)}</text>`;
    }
  }
  walk(tree, w / 2 - 14, 24, w * 0.23);
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Expression precedence tree">${edges}${nodes}</svg>`;
}

/** Measure stack local dots and heap object cards and draw crisp SVG bezier arrows. */
function drawRefArrows(memEl) {
  const svg = memEl?.querySelector?.('.ct-arrows');
  if (!svg) return;
  const hostRect = memEl.getBoundingClientRect();
  if (!hostRect.width || !hostRect.height) return;
  const scale = hostRect.width / (memEl.offsetWidth || hostRect.width) || 1;
  const w = memEl.offsetWidth || hostRect.width;
  const h = memEl.offsetHeight || hostRect.height;
  svg.setAttribute('viewBox', `0 0 ${w.toFixed(1)} ${h.toFixed(1)}`);

  const dots = memEl.querySelectorAll('[data-ct-ref]');
  let out = '';
  dots.forEach((dotEl) => {
    const id = dotEl.getAttribute('data-ct-ref');
    const isAlias = dotEl.getAttribute('data-ct-alias') === '1';
    const target = memEl.querySelector(`[data-ct-obj="${id}"]`);
    if (!target) return;
    const sr = dotEl.getBoundingClientRect();
    const tr = target.getBoundingClientRect();
    const x1 = (sr.left + sr.width / 2 - hostRect.left) / scale;
    const y1 = (sr.top + sr.height / 2 - hostRect.top) / scale;
    const x2 = (tr.left - hostRect.left) / scale - 2;
    const y2 = (tr.top + Math.min(20, tr.height / 2) - hostRect.top) / scale;
    const mx = (x1 + x2) / 2;
    const col = isAlias ? 'var(--sim-series-4)' : 'var(--sim-accent)';
    out += `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)}C${mx.toFixed(1)} ${y1.toFixed(1)} ${mx.toFixed(1)} ${y2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linecap="round"/>`;
    out += `<polygon points="${x2.toFixed(1)},${y2.toFixed(1)} ${(x2 - 8).toFixed(1)},${(y2 - 4.5).toFixed(1)} ${(x2 - 8).toFixed(1)},${(y2 + 4.5).toFixed(1)}" fill="${col}"/>`;
  });
  svg.innerHTML = out;
}

/**
 * Mount an interactive SimCodeTrace widget inside `host`.
 * Returns { stepTo(i), setMode(m), togglePlay(), destroy() }.
 */
export function mountCodeTrace(host, rawSpec, o = {}) {
  const spec = rawSpec.aliasGroupsAt ? rawSpec : codeTraceSpec(rawSpec);
  if (!host) return { stepTo() {}, setMode() {}, togglePlay() {}, destroy() {} };

  const state = {
    step: Math.max(0, Math.min(spec.stepCount - 1, o.step ?? 0)),
    mode: o.mode || spec.mode || 'script',
    playing: false,
    timer: null,
  };

  function stopTimer() {
    if (state.timer) {
      clearInterval(state.timer);
      state.timer = null;
    }
    state.playing = false;
  }

  function render() {
    const st = spec.steps[state.step];
    const aliases = new Set(spec.aliasGroupsAt(state.step).map((a) => a.id));

    // Toolbar
    const bar = `<div class="ct-bar">`
      + `<div class="ct-btns">`
      + `<button type="button" class="ct-btn" data-ct-act="prev" ${state.step <= 0 ? 'disabled' : ''}>\u2190 Back</button>`
      + `<button type="button" class="ct-btn ct-btn--go" data-ct-act="next" ${state.step >= spec.stepCount - 1 ? 'disabled' : ''}>Step \u2192</button>`
      + `<button type="button" class="ct-btn" data-ct-act="play">${state.playing ? 'Pause' : 'Play'}</button>`
      + `<button type="button" class="ct-btn" data-ct-act="reset">Reset</button>`
      + `<button type="button" class="ct-btn" data-ct-act="mode">${state.mode === 'repl' ? 'Mode: REPL >>>' : 'Mode: Script'}</button>`
      + `</div>`
      + `<span class="ct-step-lbl">Step ${state.step + 1} / ${spec.stepCount}</span>`
      + `</div>`;

    // Code pane (clicking any traced line jumps straight to that step)
    const codeLines = spec.code.map((ln, idx) => {
      const n = idx + 1;
      const isCur = n === st.line;
      const isErr = isCur && st.exc && st.exc.phase === 'raise';
      const stepForLine = spec.steps.findIndex((s) => s.line === n);
      const cls = isErr ? 'ct-line ct-line--err' : (isCur ? 'ct-line ct-line--active' : 'ct-line');
      const gutter = state.mode === 'repl' ? '&gt;&gt;&gt;' : String(n);
      const jumpAttr = stepForLine >= 0 ? ` data-ct-jump="${stepForLine}" style="cursor:pointer"` : '';
      return `<div class="${cls}"${jumpAttr}><span class="ct-ln">${gutter}</span><span>${highlightPyLine(ln)}</span></div>`;
    }).join('');
    const stdoutHtml = st.stdout ? `<div class="ct-out">stdout: ${esc(st.stdout)}</div>` : '';
    const codePane = `<div class="ct-pane"><div class="ct-pane__head"><span>${esc(spec.title || 'Python 3 Trace')}</span><span>Line ${st.line}</span></div><div class="ct-code">${codeLines}</div>${stdoutHtml}</div>`;

    // Stack & Heap pane
    const stackHtml = st.stack.map((fr) => {
      const vars = Object.entries(fr.locals).map(([k, id]) => {
        const isAlias = aliases.has(id);
        return `<div class="ct-var"><span>${esc(k)}</span><span class="ct-dot" data-ct-ref="${esc(id)}" data-ct-alias="${isAlias ? '1' : '0'}"></span></div>`;
      }).join('');
      return `<div class="ct-frame${fr.active ? ' ct-frame--active' : ''}"><div class="ct-frame__fn">${esc(fr.fn)}</div>${vars || '<span class="ct-id">(no locals)</span>'}</div>`;
    }).join('');

    const heapHtml = st.heap.map((obj) => {
      const isAlias = aliases.has(obj.id);
      const cls = `ct-obj${obj.changed ? ' ct-obj--changed' : ''}${isAlias ? ' ct-obj--alias' : ''}`;
      return `<div class="${cls}" data-ct-obj="${esc(obj.id)}">`
        + `<div class="ct-obj__top"><span class="ct-type">${esc(obj.type)}</span>`
        + `<span class="ct-mut${obj.mutable ? ' ct-mut--yes' : ''}">${isAlias ? 'aliased \u00b7 ' : ''}${obj.mutable ? 'mutable' : 'immutable'}</span></div>`
        + `<div class="ct-val">${esc(fmtVal(obj.value))}</div>`
        + `<div class="ct-id">id: ${esc(obj.id)} (${esc(obj.addr)})</div>`
        + `</div>`;
    }).join('');

    const memPane = `<div class="ct-pane"><div class="ct-pane__head"><span>Call Stack &amp; Heap Objects</span><span>${aliases.size ? `${aliases.size} shared id()` : 'LIFO frames'}</span></div>`
      + `<div class="ct-mem" data-ct-mem>`
      + `<div class="ct-col"><div class="ct-col-title">Stack Frames</div>${stackHtml}</div>`
      + `<div class="ct-col"><div class="ct-col-title">Heap (Objects)</div>${heapHtml}</div>`
      + `<svg class="ct-arrows" aria-hidden="true"></svg>`
      + `</div></div>`;

    // Exception unwind banner
    let excHtml = '';
    if (st.exc) {
      const cls = st.exc.phase === 'finally' ? ' ct-exc--finally' : (st.exc.phase === 'except' ? ' ct-exc--except' : '');
      excHtml = `<div class="ct-exc${cls}"><span>[${esc(st.exc.phase.toUpperCase())}] ${esc(st.exc.type)}: ${esc(st.exc.msg)}</span></div>`;
    }

    // Optional file seek/tell cursor strip
    let fileHtml = '';
    if (st.fileBuf) {
      const fb = st.fileBuf;
      const tiles = fb.bytes.map((b, bi) => {
        const tileState = bi === fb.cursor ? 'lit' : (bi < fb.cursor ? 'kept' : 'plain');
        return byteTileHtml(b, bi, tileState);
      }).join('');
      fileHtml = `<div class="ct-pane"><div class="ct-pane__head"><span>File Buffer: ${esc(fb.name)} (mode='${esc(fb.mode)}')</span><span>tell() = ${fb.cursor} ${fb.lastOp ? '\u00b7 ' + esc(fb.lastOp) : ''}</span></div>`
        + `<div class="ct-file"><div class="ct-bytes">${tiles}</div></div></div>`;
    }

    const noteHtml = st.note ? `<div class="ct-note">${esc(st.note)}</div>` : '';
    const treeHtml = spec.exprTree ? `<div class="ct-pane"><div class="ct-pane__head"><span>Operator Precedence Tree</span><span>AST</span></div><div style="display:flex;justify-content:center;padding:6px">${exprTreeSvg(spec.exprTree)}</div></div>` : '';

    host.innerHTML = `<div class="ct-wrap">${bar}<div class="ct-main">${codePane}${memPane}</div>${excHtml}${fileHtml}${treeHtml}${noteHtml}</div>`;
    const memEl = host.querySelector('[data-ct-mem]');
    if (memEl && typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => drawRefArrows(memEl));
    }
    o.onStep?.(state.step, st);
  }

  function onClick(ev) {
    const jumpEl = ev.target?.closest?.('[data-ct-jump]');
    if (jumpEl) {
      const target = Number(jumpEl.getAttribute('data-ct-jump'));
      if (Number.isFinite(target) && target >= 0 && target < spec.stepCount) {
        stopTimer();
        state.step = target;
        render();
      }
      return;
    }
    const btn = ev.target?.closest?.('[data-ct-act]');
    if (!btn) return;
    const act = btn.getAttribute('data-ct-act');
    if (act === 'prev' && state.step > 0) {
      stopTimer();
      state.step--;
      render();
    } else if (act === 'next' && state.step < spec.stepCount - 1) {
      stopTimer();
      state.step++;
      render();
    } else if (act === 'reset') {
      stopTimer();
      state.step = 0;
      render();
    } else if (act === 'mode') {
      state.mode = state.mode === 'repl' ? 'script' : 'repl';
      render();
    } else if (act === 'play') {
      if (state.playing) {
        stopTimer();
        render();
      } else {
        if (state.step >= spec.stepCount - 1) state.step = 0;
        state.playing = true;
        render();
        state.timer = setInterval(() => {
          if (state.step < spec.stepCount - 1) {
            state.step++;
            render();
          } else {
            stopTimer();
            render();
          }
        }, o.playMs ?? 1200);
      }
    }
  }

  host.addEventListener('click', onClick);
  render();

  return {
    stepTo(i) {
      stopTimer();
      state.step = Math.max(0, Math.min(spec.stepCount - 1, i));
      render();
    },
    setMode(m) {
      state.mode = m === 'repl' ? 'repl' : 'script';
      render();
    },
    redrawArrows() {
      const memEl = host.querySelector('[data-ct-mem]');
      if (memEl) drawRefArrows(memEl);
    },
    destroy() {
      stopTimer();
      host.removeEventListener('click', onClick);
      host.innerHTML = '';
    },
  };
}
