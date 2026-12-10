/**
 * SimTreeSvg - deterministic tree layout spec + SVG renderer for probability trees,
 * Bayes conditional trees, taxonomic trees and parse trees on an SvgScene stage.
 * Pure layout (treeLayoutSpec) has zero DOM dependencies; treeSvg renders { svg, over }
 * using SimSvg primitives and lookOf(), with TapLight / activePath highlighting.
 *
 *   const spec = treeLayoutSpec(root, rect, { dir: 'LR' | 'TB', nodeW, nodeH, showPathProduct });
 *   const { svg, over } = treeSvg(spec, { activePath, tl, probFmt, panel });
 *
 * root: { id, label, sub?, edgeLabel?, prob?, tone?, children?: [...] }
 * Add TREE_CSS to the scene's css(). Colours are closed var(--sim-*) tokens only. ASCII only.
 */
import { esc } from 'simulations/base/SimUi.js';
import { tone as T, fill, stroke, cushionRect, panelSvg } from './SimSvg.js';
import { lookOf } from './lookProfile.js';

const f1 = (v) => (Math.round(v * 10) / 10).toString();
const toneCss = (t) => {
  if (t == null) return 'var(--sim-accent)';
  if (typeof t === 'number') return T(t);
  return `var(--sim-${t})`;
};
const inkCss = (t) => (typeof t === 'number' ? `var(--sim-series-${((Math.max(1, t | 0) - 1) % 8) + 1}-ink, ${T(t)})` : `var(--sim-${t ?? 'accent'})`);

export const TREE_CSS = `
.tr-node { position: absolute; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; justify-content: center;
  text-align: center; pointer-events: none; line-height: 1.15; transition: opacity 0.2s ease; }
.tr-node--hit { pointer-events: auto; cursor: pointer; }
.tr-node__l { font: var(--look-text-weight, 800) var(--sim-text-md, 15px)/1.15 var(--sim-font); color: var(--sim-label); white-space: nowrap; }
.tr-node__s { font: 700 var(--sim-text-sm, 14px)/1.1 var(--sim-font); color: var(--sim-label-muted); white-space: nowrap; }
.tr-elab { position: absolute; transform: translate(-50%, -50%); padding: 1px 8px; border-radius: var(--look-pill); white-space: nowrap;
  background: var(--sim-bg-surface); border: calc(1.5px * var(--look-rim)) solid var(--sim-stroke);
  font: 800 var(--sim-text-sm, 14px)/1.2 var(--sim-font); font-variant-numeric: tabular-nums; color: var(--sim-label);
  pointer-events: none; transition: opacity 0.2s ease, border-color 0.2s ease; }
.tr-elab--hi { border-color: var(--tr-c, var(--sim-accent)); color: var(--tr-ci, var(--sim-label)); }
.tr-prod { position: absolute; transform: translate(0, -50%); padding: 3px 10px; border-radius: var(--look-pill); white-space: nowrap;
  background: color-mix(in oklab, var(--tr-c, var(--sim-accent)) 18%, var(--sim-bg-surface));
  border: calc(2px * var(--look-rim)) solid var(--tr-c, var(--sim-accent));
  font: 800 var(--sim-text-sm, 14px)/1.2 var(--sim-font); font-variant-numeric: tabular-nums; color: var(--sim-label);
  pointer-events: none; transition: opacity 0.2s ease; }
.tr-prod--tb { transform: translate(-50%, 0); }
.tr-dim { opacity: 0.22; }
`;

function cubicAt(x1, y1, cx1, cy1, cx2, cy2, x2, y2, t) {
  const u = 1 - t;
  const x = u * u * u * x1 + 3 * u * u * t * cx1 + 3 * u * t * t * cx2 + t * t * t * x2;
  const y = u * u * u * y1 + 3 * u * u * t * cy1 + 3 * u * t * t * cy2 + t * t * t * y2;
  return { x, y };
}

function defaultProbFmt(p) {
  if (p == null || !Number.isFinite(p)) return '';
  const r = Math.round(p * 1000) / 1000;
  return r.toFixed(r === Math.round(r * 100) / 100 ? 2 : 3);
}

/**
 * Pure deterministic tree layout spec (zero DOM).
 * @param {object} root { id, label, sub?, edgeLabel?, prob?, tone?, children?: [...] }
 * @param {object} rect { x, y, w, h }
 * @param {object} o { dir: 'LR' | 'TB', nodeW, nodeH, showPathProduct, productW, pad }
 */
export function treeLayoutSpec(root, rect = { x: 0, y: 0, w: 620, h: 360 }, o = {}) {
  if (!root || typeof root !== 'object') throw new Error('treeLayoutSpec: root node is required');
  const dir = o.dir === 'TB' ? 'TB' : 'LR';
  const showPathProduct = !!o.showPathProduct;
  const pad = o.pad ?? 10;
  const productW = o.productW ?? (showPathProduct ? (dir === 'LR' ? 92 : 34) : 0);

  let autoId = 0;
  let leafSlot = 0;
  let maxDepth = 0;
  let hasAnyProb = false;
  const flat = [];

  function walk(raw, depth, parentId, pathIds, accProb, parentTone) {
    const id = String(raw.id ?? `n${++autoId}`);
    const tone = raw.tone ?? parentTone ?? ((depth % 8) + 1);
    const hasProb = typeof raw.prob === 'number' && Number.isFinite(raw.prob);
    if (hasProb) hasAnyProb = true;
    const pathProb = hasProb ? (accProb ?? 1) * raw.prob : (depth === 0 ? (hasProb ? raw.prob : 1) : accProb);
    const nextPath = [...pathIds, id];
    maxDepth = Math.max(maxDepth, depth);
    const kids = Array.isArray(raw.children) ? raw.children : [];
    const rec = {
      id,
      label: String(raw.label ?? ''),
      sub: raw.sub != null ? String(raw.sub) : '',
      edgeLabel: raw.edgeLabel != null ? String(raw.edgeLabel) : null,
      prob: hasProb ? raw.prob : null,
      pathProb,
      tone,
      depth,
      parentId,
      pathIds: nextPath,
      isLeaf: kids.length === 0,
      slot: 0,
      childIds: [],
    };
    flat.push(rec);
    if (!kids.length) {
      rec.slot = leafSlot++;
      return rec;
    }
    const childRecs = kids.map((k) => walk(k, depth + 1, id, nextPath, pathProb, raw.tone ?? null));
    rec.childIds = childRecs.map((c) => c.id);
    rec.slot = (childRecs[0].slot + childRecs[childRecs.length - 1].slot) / 2;
    return rec;
  }

  walk(root, 0, null, [], 1, root.tone ?? 1);
  if (!hasAnyProb) for (const n of flat) n.pathProb = null;

  const leafCount = Math.max(1, leafSlot);
  const rx = rect.x + pad;
  const ry = rect.y + pad;
  const rw = Math.max(120, rect.w - pad * 2 - (dir === 'LR' ? productW : 0));
  const rh = Math.max(120, rect.h - pad * 2 - (dir === 'TB' ? productW : 0));

  const nodeW = o.nodeW ?? (dir === 'LR'
    ? Math.min(118, Math.max(74, Math.floor(rw / (maxDepth + 1) - 44)))
    : Math.min(126, Math.max(76, Math.floor(rw / leafCount - 10))));
  const nodeH = o.nodeH ?? (dir === 'LR'
    ? Math.min(48, Math.max(34, Math.floor(rh / leafCount - 12)))
    : Math.min(48, Math.max(34, Math.floor(rh / (maxDepth + 1) - 34))));

  const nodes = flat.map((n) => {
    let x, y;
    if (dir === 'LR') {
      x = rx + (maxDepth === 0 ? (rw - nodeW) / 2 : (n.depth / maxDepth) * (rw - nodeW));
      y = ry + (leafCount === 1 ? (rh - nodeH) / 2 : (n.slot / (leafCount - 1)) * (rh - nodeH));
    } else {
      x = rx + (leafCount === 1 ? (rw - nodeW) / 2 : (n.slot / (leafCount - 1)) * (rw - nodeW));
      y = ry + (maxDepth === 0 ? (rh - nodeH) / 2 : (n.depth / maxDepth) * (rh - nodeH));
    }
    return {
      ...n,
      x, y, w: nodeW, h: nodeH,
      cx: x + nodeW / 2,
      cy: y + nodeH / 2,
    };
  });

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const edges = [];
  for (const b of nodes) {
    if (!b.parentId) continue;
    const a = byId.get(b.parentId);
    if (!a) continue;
    let x1, y1, cx1, cy1, cx2, cy2, x2, y2;
    if (dir === 'LR') {
      x1 = a.x + a.w; y1 = a.cy;
      x2 = b.x; y2 = b.cy;
      const mx = (x1 + x2) / 2;
      cx1 = mx; cy1 = y1; cx2 = mx; cy2 = y2;
    } else {
      x1 = a.cx; y1 = a.y + a.h;
      x2 = b.cx; y2 = b.y;
      const my = (y1 + y2) / 2;
      cx1 = x1; cy1 = my; cx2 = x2; cy2 = my;
    }
    const mid = cubicAt(x1, y1, cx1, cy1, cx2, cy2, x2, y2, 0.56);
    const d = `M${f1(x1)},${f1(y1)} C${f1(cx1)},${f1(cy1)} ${f1(cx2)},${f1(cy2)} ${f1(x2)},${f1(y2)}`;
    edges.push({
      id: `${a.id}>${b.id}`,
      from: a.id,
      to: b.id,
      label: b.edgeLabel,
      prob: b.prob,
      tone: b.tone,
      pathIds: b.pathIds,
      x1, y1, x2, y2,
      mx: mid.x, my: mid.y,
      path: d,
    });
  }

  const leaves = nodes.filter((n) => n.isLeaf);
  const nodeById = (id) => byId.get(id) ?? null;
  const pathTo = (id) => {
    const n = byId.get(id);
    if (!n) return { nodes: [], edges: [] };
    const eIds = [];
    for (let i = 0; i < n.pathIds.length - 1; i++) eIds.push(`${n.pathIds[i]}>${n.pathIds[i + 1]}`);
    return { nodes: [...n.pathIds], edges: eIds };
  };
  const nodeAt = (p) => {
    if (!p) return null;
    for (const n of nodes) {
      if (p.x >= n.x && p.x <= n.x + n.w && p.y >= n.y && p.y <= n.y + n.h) return n;
    }
    return null;
  };

  return {
    rect, dir, maxDepth, leafCount, showPathProduct,
    nodes, edges, leaves,
    nodeById, pathTo, nodeAt,
  };
}

/**
 * Render a treeLayoutSpec to { svg, over } for SvgScene / svgStage.
 * @opts activePath (nodeId | string[] | Set<string>), tl (TapLight instance),
 *       dim (fn(id) => boolean), panel (boolean), showPathProduct (boolean),
 *       probFmt (fn(p) => string), pathProductFmt (fn(node) => string), hit (boolean)
 */
export function treeSvg(spec, o = {}) {
  const L = lookOf();
  const probFmt = o.probFmt ?? defaultProbFmt;
  const showProd = o.showPathProduct ?? spec.showPathProduct;
  let activeNodes = null;
  let activeEdges = null;

  if (o.activePath) {
    if (typeof o.activePath === 'string') {
      const p = spec.pathTo(o.activePath);
      if (p.nodes.length) {
        activeNodes = new Set(p.nodes);
        activeEdges = new Set(p.edges);
      }
    } else {
      const list = o.activePath instanceof Set ? [...o.activePath] : [...o.activePath];
      if (list.length) {
        activeNodes = new Set();
        activeEdges = new Set();
        for (const id of list) {
          const p = spec.pathTo(id);
          if (p.nodes.length) {
            for (const nid of p.nodes) activeNodes.add(nid);
            for (const eid of p.edges) activeEdges.add(eid);
          } else {
            activeNodes.add(id);
          }
        }
      }
    }
  }

  const tl = o.tl ?? null;
  const hasTl = !!(tl && typeof tl.any === 'function' && tl.any());
  let tlNodes = null;
  let tlEdges = null;
  if (hasTl) {
    tlNodes = new Set();
    tlEdges = new Set();
    for (const n of spec.nodes) {
      if (tl.has(n.id)) {
        const p = spec.pathTo(n.id);
        for (const nid of p.nodes) tlNodes.add(nid);
        for (const eid of p.edges) tlEdges.add(eid);
      }
    }
    for (const e of spec.edges) {
      if (tl.has(e.id)) {
        tlEdges.add(e.id);
        tlNodes.add(e.from);
        tlNodes.add(e.to);
      }
    }
  }

  const hasFilter = !!(activeNodes || hasTl || o.dim);
  const isNodeLit = (n) => {
    if (o.dim) return !o.dim(n.id);
    if (activeNodes) return activeNodes.has(n.id);
    if (tlNodes) return tlNodes.has(n.id);
    return true;
  };
  const isEdgeLit = (e) => {
    if (o.dim) return !o.dim(e.id) && !o.dim(e.to);
    if (activeEdges) return activeEdges.has(e.id);
    if (tlEdges) return tlEdges.has(e.id);
    return true;
  };

  let svg = '';
  let over = '';
  if (o.panel) svg += panelSvg(spec.rect, 14);

  // Edges first (dimmed edges underneath lit edges)
  const sortedEdges = [...spec.edges].sort((a, b) => Number(isEdgeLit(a)) - Number(isEdgeLit(b)));
  for (const e of sortedEdges) {
    const lit = isEdgeLit(e);
    const dim = hasFilter && !lit;
    const c = toneCss(e.tone);
    const w = hasFilter && lit ? 4 : 2.8;
    const col = hasFilter && lit ? c : 'var(--sim-stroke)';
    svg += `<path d="${e.path}" ${stroke(col, w, dim ? 'opacity:0.22' : '')}/>`;
    const elab = e.label ?? (e.prob != null ? probFmt(e.prob) : null);
    if (elab) {
      over += `<span class="tr-elab${hasFilter && lit ? ' tr-elab--hi' : ''}${dim ? ' tr-dim' : ''}"`
        + ` style="left:${f1(e.mx)}px;top:${f1(e.my)}px;--tr-c:${c};--tr-ci:${inkCss(e.tone)}">${esc(elab)}</span>`;
    }
  }

  // Nodes
  for (const n of spec.nodes) {
    const lit = isNodeLit(n);
    const dim = hasFilter && !lit;
    const c = toneCss(n.tone);
    const rx = 10 * L.radius;
    const op = dim ? 'opacity:0.22' : '';
    const fillCol = hasFilter && lit
      ? `color-mix(in oklab, ${c} 22%, var(--sim-bg-surface))`
      : 'var(--sim-bg-surface)';
    svg += `<g${op ? ` style="${op}"` : ''}>`
      + cushionRect(+f1(n.x), +f1(n.y), +f1(n.w), +f1(n.h), 10, fillCol, { gloss: false, lift: 3.5 })
      + `<rect x="${f1(n.x)}" y="${f1(n.y)}" width="${f1(n.w)}" height="${f1(n.h)}" rx="${f1(rx)}"`
      + ` style="fill:none;stroke:${hasFilter && lit ? c : `color-mix(in oklab, ${c} 70%, var(--sim-stroke))`};stroke-width:${f1((hasFilter && lit ? 3.2 : 2) * L.rim)}"/>`
      + '</g>';
    over += `<div class="tr-node${o.hit ? ' tr-node--hit' : ''}${dim ? ' tr-dim' : ''}"`
      + `${o.hit ? ` data-tree-node="${esc(n.id)}"` : ''}`
      + ` style="left:${f1(n.cx)}px;top:${f1(n.cy)}px;width:${f1(n.w - 8)}px">`
      + `<span class="tr-node__l">${esc(n.label)}</span>`
      + (n.sub ? `<span class="tr-node__s">${esc(n.sub)}</span>` : '')
      + '</div>';

    if (showProd && n.isLeaf && n.pathProb != null) {
      const txt = o.pathProductFmt ? o.pathProductFmt(n) : probFmt(n.pathProb);
      if (spec.dir === 'LR') {
        over += `<span class="tr-prod${dim ? ' tr-dim' : ''}" style="left:${f1(n.x + n.w + 8)}px;top:${f1(n.cy)}px;--tr-c:${c}">${esc(txt)}</span>`;
      } else {
        over += `<span class="tr-prod tr-prod--tb${dim ? ' tr-dim' : ''}" style="left:${f1(n.cx)}px;top:${f1(n.y + n.h + 8)}px;--tr-c:${c}">${esc(txt)}</span>`;
      }
    }
  }

  return { svg, over };
}
