/** SimMapSvg.js
 * SimMapSvg - the mapping (arrow) diagram for an SvgScene or a GameFrame board (added 2026-11-20,
 * relations-and-functions; generic: any relation or function between two finite sets). Book look: set A as an
 * oval on the left, set B as an oval on the right (a relation on A: both ovals tone 1), elements as large plain
 * numbers or letters, arrows from A to B with a real arrowhead ending just outside the target element.
 * Flat: light tone fill, a darker rim of the same tone, no gloss, no glow. Tokens only. All markup strings,
 * fake-DOM safe (no innerHTML reads). Add SIM_MAP_CSS to the scene css() (it includes SIM_PLANE_MOTION_CSS).
 *
 * Ids (data-narr, and the keys of every state option): oval-a, oval-b; element a-<v> / b-<v> (a minus is
 * written m: a-m1 for -1); arrow ar-<a>-<b>; all arrows of one element ars-<a>. elId(side, v), arId(a, b),
 * arsId(a) build them.
 *
 * Pure:
 *   arrowCounts(pairs) -> { out: Map, in: Map }   arrows leaving / arriving per element value.
 *   faults(A, pairs) -> { noImage: [a], manyImages: [a] }   the two ways a relation from A fails to be a function.
 *   isFunction(A, pairs) -> bool    imagesOf(a, pairs) -> [b]   preimagesOf(b, pairs) -> [a]
 *   rangeOf(pairs, B) -> [b]        each image once, in B order (pair order when B is not given).
 *   domainOf(pairs, A) -> [a]       each first element once, in A order.
 *   fmtEl(v) -> text (real minus)   elId, arId, arsId (above).
 *
 * Layout:
 *   mapLayout(A, B, o) -> L    o = { box ({ x, y, w, h }: the sub-box the diagram fills; default 680 x 420),
 *       size (element text px; default from the box: about 0.36 of the row pitch, 24..44), onA (a relation on
 *       A: both ovals tone 1, names A and A), names ([left, right] set names; default ['A', 'B']; false: none),
 *       toneA (1), toneB (2; onA: toneA), outerA, outerB (px kept free outside each oval for tags and braces;
 *       default 0), pitch (max row pitch, size * 2.5) }.
 *     L.a / L.b = { cx, cy, rx, ry, tone, name, items: [{ v, id, x, y, w }] }   L.size  L.pitch  L.box  L.el(id) -> item
 *
 * Drawing (markup):
 *   mapSvg(L, pairs, o)     ovals + names + arrows + elements + rings + tags. Element and arrow state by id:
 *       o.lit [ids] (an element: a soft accent disc behind it; an arrow: thicker), o.dim [ids], o.hidden [ids],
 *       o.ring [element ids] (a soft accent ring), o.warn [element ids] (the ring in the warning token; never a
 *       cross), o.focus [ids] (everything not named, and not inside a named ars-<a>, dims; ovals stay).
 *       Arrows: o.arrowTone ('accent'), o.width (3.5; lit 5), o.bow (0.07: curve depth as a share of length),
 *       o.drawn (Map or object id -> 0..1: static draw progress for a live tween; 0 hides), o.draw (seconds:
 *       CSS draw-in from then, one arrow after another, o.each (0.5) each, in o.fresh order (arrow ids;
 *       default every arrow in pair order); the head pops when its arrow is drawn).
 *       Tags: o.tags [{ at (element or arrow id), text (kit mathSvg source: 'f(3) = 6'), tone (label ink by
 *       default; a series number or token name), size (0.8 x size), place ('out': outside the oval, the default
 *       for elements; 'above' / 'below' an arrow, or 'top': the strip between the set names; default the
 *       clearest of the three, never over an oval), narr, draw (seconds: pops in) }].
 *       Elements: o.tap (true: each element a role=button group, data-el="a:<v>" / "b:<v>", hit circle >= 32
 *       design px radius: 44 px on screen at a phone scale of 0.7), o.ovalNarr (true: oval-a / oval-b ids),
 *       o.dimOvals. o.ns (id prefix for every data-narr: two diagrams in one beat, 'r-' gives r-a-1, r-ar-1-2).
 *       o.out (object) receives { boxes: [tag boxes] }.
 *   braceSvg(L, side, members, label, o)   a bracket outside oval side ('a' | 'b') spanning the member elements
 *       (values), a tick at each member's row, the label beside it (outer side). o = { tone ('label-muted'),
 *       lane (0: next to the oval; 1: one lane further out), whole (true: the whole set, the codomain: a dashed
 *       rim round the oval, the label beside the set name; needs no outer room),
 *       ring (true: a dashed capsule round the members inside the oval instead of a bracket), size (0.8 x
 *       L.size), narr, draw (seconds), dim }.
 *   rosterSvg(pairs, o) -> { svg, w, h, boxes }   a row of ordered-pair chips "(1, p)" between set braces with a
 *       name: "R = { (1, p), (2, q) }", wrapping onto more rows inside o.w. o = { x, y (top), w (max width), size
 *       (26), name ('R'; '' none), litFirst (true | [indices]: the first element underlined in the accent ink),
 *       lit [indices] (an accent rim), ring [indices] (a warning ring), dim [indices], draw (seconds: chips pop
 *       in o.each (0.3) apart), narr ('roster') }. Chip i carries data-narr pair-<i>.
 *   setRosterSvg(name, items, o) -> { svg, w }   "{1, 2, 5}" or "range = {1, 2, 5}" on one baseline. o = { x, y
 *       (baseline), size (26), anchor ('start' | 'middle' | 'end'), lit [indices] (accent ink), tone, narr, draw }.
 * Tokens only. ASCII only.
 */
import { esc } from 'simulations/base/SimUi.js';
import { shade } from './SimSvg.js';
import { textWidth, mathSvg, SIM_PLANE_MOTION_CSS } from './SimPlaneSvg.js';

const MINUS = String.fromCharCode(0x2212);
const f1 = (v) => (+v).toFixed(1);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const colOf = (t) => (typeof t === 'number' ? `var(--sim-series-${((Math.max(1, t | 0) - 1) % 8) + 1})` : `var(--sim-${t})`);
const inkOf = (t) => (typeof t === 'number' ? `var(--sim-series-${((Math.max(1, t | 0) - 1) % 8) + 1}-ink, ${colOf(t)})` : colOf(t));
const asSet = (v) => new Set(v ?? []);
const getP = (m, k) => (m == null ? undefined : typeof m.get === 'function' ? m.get(k) : m[k]);

export const SIM_MAP_CSS = SIM_PLANE_MOTION_CSS + `
svg .sm-tap { cursor: pointer; }
svg .sm-tap:focus { outline: none; }
svg .sm-tap:focus-visible .sm-hit { stroke: var(--sim-accent); stroke-width: 3; stroke-opacity: 1; }
`;

// -- Pure ------------------------------------------------------------------------------------------

export function fmtEl(v) { return String(v).replace(/^-/, MINUS); }
const vid = (v) => String(v).replace(/^[-\u2212]/, 'm').replace(/\s+/g, '');
export function elId(side, v) { return `${side}-${vid(v)}`; }
export function arId(a, b) { return `ar-${vid(a)}-${vid(b)}`; }
export function arsId(a) { return `ars-${vid(a)}`; }
const same = (x, y) => String(x) === String(y);

export function arrowCounts(pairs) {
  const out = new Map(), inn = new Map();
  for (const [a, b] of pairs ?? []) { out.set(a, (out.get(a) || 0) + 1); inn.set(b, (inn.get(b) || 0) + 1); }
  return { out, in: inn };
}
export function imagesOf(a, pairs) { return (pairs ?? []).filter((p) => same(p[0], a)).map((p) => p[1]); }
export function preimagesOf(b, pairs) { return (pairs ?? []).filter((p) => same(p[1], b)).map((p) => p[0]); }
export function faults(A, pairs) {
  const noImage = [], manyImages = [];
  for (const a of A ?? []) { const n = imagesOf(a, pairs).length; if (n === 0) noImage.push(a); else if (n > 1) manyImages.push(a); }
  return { noImage, manyImages };
}
export function isFunction(A, pairs) { const f = faults(A, pairs); return !f.noImage.length && !f.manyImages.length; }
export function rangeOf(pairs, B) {
  const got = (pairs ?? []).map((p) => p[1]);
  if (B) return B.filter((b) => got.some((g) => same(g, b)));
  return got.filter((g, i) => got.findIndex((h) => same(h, g)) === i);
}
export function domainOf(pairs, A) {
  const got = (pairs ?? []).map((p) => p[0]);
  if (A) return A.filter((a) => got.some((g) => same(g, a)));
  return got.filter((g, i) => got.findIndex((h) => same(h, g)) === i);
}

// -- Layout ----------------------------------------------------------------------------------------

export function mapLayout(A, B, o = {}) {
  const box = o.box ?? { x: 0, y: 0, w: 680, h: 420 };
  const n = Math.max(A.length, B.length, 1);
  const names = o.names === false ? null : (o.names ?? (o.onA ? ['A', 'A'] : ['A', 'B']));
  const guess = clamp(Math.round(box.h / (n * 2.5 + 2.2)), 24, 44);
  const size = o.size ?? guess;
  const nameH = names ? size * 1.35 : 0;
  const innerH = box.h - nameH - 6;
  const pitch = Math.min(innerH / (n + 0.7), o.pitch ?? size * 2.5);
  const cy = box.y + nameH + 6 + innerH / 2;
  const toneA = o.toneA ?? 1, toneB = o.onA ? toneA : (o.toneB ?? 2);
  const side = (vals, tone, name, key) => {
    const ws = vals.map((v) => textWidth(fmtEl(v), size));
    const mw = Math.max(size * 0.7, ...ws);
    const ry = Math.min(innerH / 2, Math.max(pitch * 1.25, (vals.length * pitch) / 2 + pitch * 0.3));
    const rx = clamp(mw / 2 + size * 0.9, size * 1.5, (box.w - (o.outerA ?? 0) - (o.outerB ?? 0)) * 0.2);
    const items = vals.map((v, i) => ({ v, id: elId(key, v), x: 0, y: cy + (i - (vals.length - 1) / 2) * pitch, w: ws[i] }));
    return { cx: 0, cy, rx, ry, tone, name: names ? names[key === 'a' ? 0 : 1] : null, items };
  };
  const a = side(A, toneA, null, 'a'), b = side(B, toneB, null, 'b');
  const inset = size * 0.3;
  a.cx = box.x + (o.outerA ?? 0) + a.rx + inset;
  b.cx = box.x + box.w - (o.outerB ?? 0) - b.rx - inset;
  a.items.forEach((it) => { it.x = a.cx; });
  b.items.forEach((it) => { it.x = b.cx; });
  const all = new Map([...a.items, ...b.items].map((it) => [it.id, it]));
  return { box, size, pitch, a, b, onA: !!o.onA, nameH, el: (id) => all.get(id) };
}

// -- Arrows ----------------------------------------------------------------------------------------

// The geometry of every arrow: start just right of the A element, end just left of the B element, a gentle
// bow, fanned at either end when an element sends or receives several.
function arrowGeom(L, pairs, o) {
  const out = new Map(), inn = new Map(), outK = new Map(), inK = new Map();
  for (const [a, b] of pairs) { out.set(String(a), (out.get(String(a)) || 0) + 1); inn.set(String(b), (inn.get(String(b)) || 0) + 1); }
  const fan = Math.min(L.size * 0.34, L.pitch * 0.2), head = Math.max(11, (o.width ?? 3.5) * 3.4);
  const res = [];
  for (const [a, b] of pairs) {
    const sa = L.el(elId('a', a)), tb = L.el(elId('b', b));
    if (!sa || !tb) continue;
    const ka = outK.get(String(a)) || 0, kb = inK.get(String(b)) || 0;
    outK.set(String(a), ka + 1); inK.set(String(b), kb + 1);
    const ma = out.get(String(a)), mb = inn.get(String(b));
    const s = { x: sa.x + sa.w / 2 + L.size * 0.32, y: sa.y + (ka - (ma - 1) / 2) * fan };
    const e = { x: tb.x - tb.w / 2 - L.size * 0.3, y: tb.y + (kb - (mb - 1) / 2) * fan };
    const len = Math.hypot(e.x - s.x, e.y - s.y) || 1, nx = (e.y - s.y) / len, ny = -(e.x - s.x) / len;
    const bow = (o.bow ?? 0.07) * len * (ny <= 0 ? 1 : -1);
    const c = { x: (s.x + e.x) / 2 + nx * bow, y: (s.y + e.y) / 2 + ny * bow };
    const tl = Math.hypot(e.x - c.x, e.y - c.y) || 1, ux = (e.x - c.x) / tl, uy = (e.y - c.y) / tl;
    const pe = { x: e.x - ux * head * 0.75, y: e.y - uy * head * 0.75 };
    res.push({ a, b, id: arId(a, b), s, c, e, pe, ux, uy, head });
  }
  return res;
}
const qAt = (g, t) => ({ x: (1 - t) * (1 - t) * g.s.x + 2 * t * (1 - t) * g.c.x + t * t * g.pe.x, y: (1 - t) * (1 - t) * g.s.y + 2 * t * (1 - t) * g.c.y + t * t * g.pe.y });
const headSvg = (g, col) => {
  const s = g.head, bx = g.e.x - g.ux * s, by = g.e.y - g.uy * s;
  return `<path d="M${f1(g.e.x)} ${f1(g.e.y)}L${f1(bx - g.uy * s * 0.52)} ${f1(by + g.ux * s * 0.52)}L${f1(bx + g.uy * s * 0.52)} ${f1(by - g.ux * s * 0.52)}Z" style="fill:${col}"/>`;
};

// -- Drawing ---------------------------------------------------------------------------------------

function ovalSvg(S, o, key) {
  const c = colOf(S.tone), L = o._L;
  let g = `<ellipse cx="${f1(S.cx)}" cy="${f1(S.cy)}" rx="${f1(S.rx)}" ry="${f1(S.ry)}" style="fill:color-mix(in oklab, ${c} 20%, var(--sim-bg-surface));stroke:${shade(c, 70)};stroke-width:3"/>`;
  if (S.name) g += `<text x="${f1(S.cx)}" y="${f1(S.cy - S.ry - L.size * 0.42)}" text-anchor="middle" style="fill:${inkOf(S.tone)};font-size:${f1(L.size * 0.95)}px;font-weight:800">${esc(S.name)}</text>`;
  const id = o.ovalNarr === false ? '' : ` data-narr="oval-${key}"`;
  return `<g${id} style="opacity:${o.dimOvals ? 0.38 : 1}">${g}</g>`;
}

export function mapSvg(L, pairs, o = {}) {
  pairs = pairs ?? [];
  const lit = asSet(o.lit), dim = asSet(o.dim), hidden = asSet(o.hidden), ring = asSet(o.ring), warn = asSet(o.warn);
  const focus = o.focus ? asSet(o.focus) : null;
  const geom = arrowGeom(L, pairs, o).filter((g) => !hidden.has(g.id));
  const fresh = o.draw != null ? (o.fresh ?? geom.map((g) => g.id)) : [];
  const each = o.each ?? 0.5, oo = { ...o, _L: L };
  const isDim = (id, ars) => dim.has(id) || (focus && !focus.has(id) && !(ars && focus.has(ars)));
  let svg = ovalSvg(L.a, oo, 'a') + ovalSvg(L.b, oo, 'b');
  // Arrows, grouped by source element.
  const ac = colOf(o.arrowTone ?? 'accent');
  const bySrc = new Map();
  for (const g of geom) { const k = arsId(g.a); if (!bySrc.has(k)) bySrc.set(k, []); bySrc.get(k).push(g); }
  for (const [ars, gs] of bySrc) {
    let grp = '';
    for (const g of gs) {
      const p = getP(o.drawn, g.id) ?? 1;
      if (p <= 0) continue;
      const w = lit.has(g.id) ? (o.width ?? 3.5) * 1.45 : (o.width ?? 3.5);
      const fi = fresh.indexOf(g.id), anim = fi >= 0 && p >= 1;
      const dash = p < 1 ? `;stroke-dasharray:${p.toFixed(4)} 2` : '';
      const cls = anim ? ` class="spl-draw"` : '';
      const vars = anim ? `--d:${f1(o.draw + each * fi)}s;--dur:${f1(each * 0.85)}s;` : '';
      let a = `<path pathLength="1"${cls} d="M${f1(g.s.x)} ${f1(g.s.y)}Q${f1(g.c.x)} ${f1(g.c.y)} ${f1(g.pe.x)} ${f1(g.pe.y)}" style="${vars}fill:none;stroke:${ac};stroke-width:${f1(w)};stroke-linecap:round${dash}"/>`;
      if (p >= 1) a += anim ? `<g class="spl-in" style="--d:${f1(o.draw + each * (fi + 0.8))}s">${headSvg(g, ac)}</g>` : headSvg(g, ac);
      grp += `<g data-narr="${g.id}" style="opacity:${isDim(g.id, ars) ? 0.28 : 1}">${a}</g>`;
    }
    if (grp) svg += `<g data-narr="${ars}">${grp}</g>`;
  }
  // Elements.
  for (const S of [L.a, L.b]) {
    for (const it of S.items) {
      if (hidden.has(it.id)) continue;
      let g = '';
      const rr = Math.max(it.w / 2 + L.size * 0.38, L.size * 0.8);
      if (lit.has(it.id)) g += `<circle cx="${f1(it.x)}" cy="${f1(it.y)}" r="${f1(rr)}" style="fill:var(--sim-accent);opacity:0.22"/>`;
      if (ring.has(it.id) || warn.has(it.id)) g += `<circle cx="${f1(it.x)}" cy="${f1(it.y)}" r="${f1(rr + 2)}" style="fill:none;stroke:var(--sim-${warn.has(it.id) ? 'warning' : 'accent'});stroke-width:3.5"/>`;
      g += `<text x="${f1(it.x)}" y="${f1(it.y + L.size * 0.36)}" text-anchor="middle" style="fill:var(--sim-label);font-size:${f1(L.size)}px;font-weight:700">${esc(fmtEl(it.v))}</text>`;
      const side = S === L.a ? 'a' : 'b';
      const tap = o.tap ? ` class="sm-tap" role="button" tabindex="0" data-el="${side}:${esc(String(it.v))}" aria-label="${esc(fmtEl(it.v))} in ${esc(S.name ?? side.toUpperCase())}"` : '';
      if (o.tap) g = `<circle class="sm-hit" cx="${f1(it.x)}" cy="${f1(it.y)}" r="${f1(Math.max(32, rr + 4))}" style="fill:var(--sim-accent);fill-opacity:0;stroke:var(--sim-accent);stroke-opacity:0"/>` + g;
      svg += `<g data-narr="${it.id}"${tap} style="opacity:${isDim(it.id) ? 0.3 : 1}">${g}</g>`;
    }
  }
  // Tags.
  const boxes = [];
  for (const t of o.tags ?? []) {
    const size = t.size ?? Math.round(L.size * 0.8), tone = t.tone;
    const col = tone == null ? 'var(--sim-label)' : inkOf(tone);
    const m0 = mathSvg(0, 0, t.text, { size });
    let x, y, anchor = 'middle';
    const it = L.el(t.at), ga = geom.find((g) => g.id === t.at);
    if (it) {
      const S = it.id.startsWith('a-') ? L.a : L.b, left = S === L.a;
      const dyE = (it.y - S.cy) / S.ry, edge = S.rx * Math.sqrt(Math.max(0, 1 - dyE * dyE));
      if (t.place === 'above' || t.place === 'below') { x = it.x; y = it.y + (t.place === 'above' ? -L.size * 0.9 : L.size * 1.6); }
      else { x = left ? S.cx - edge - L.size * 0.35 : S.cx + edge + L.size * 0.35; y = it.y - (m0.top + m0.bottom) / 2; anchor = left ? 'end' : 'start'; }
    } else if (ga) {
      const mid = qAt(ga, 0.5), nl = Math.hypot(ga.pe.y - ga.s.y, ga.pe.x - ga.s.x) || 1;
      let nx = (ga.pe.y - ga.s.y) / nl, ny = -(ga.pe.x - ga.s.x) / nl;
      if (ny > 0) { nx = -nx; ny = -ny; }
      const off = Math.abs(nx) * m0.w / 2 + Math.abs(ny) * m0.h / 2 + 8;
      // Candidates: above / below the arrow, else 'top' (the free strip between the set names, over the gap).
      const inOval = (x, y) => [L.a, L.b].some((S) => ((x - S.cx) / (S.rx + 4)) ** 2 + ((y - S.cy) / (S.ry + 4)) ** 2 < 1);
      const topY = Math.min(L.a.cy - L.a.ry, L.b.cy - L.b.ry) - L.size * 0.42 - L.size * 0.36;
      const gapX = ((L.a.cx + L.a.rx) + (L.b.cx - L.b.rx)) / 2;
      const cand = [['above', 1], ['below', -1], ['top', 0]].map(([pl, sg]) => {
        const cx = sg ? mid.x + nx * off * sg : gapX, cy = sg ? mid.y + ny * off * sg : topY;
        const bx = { x: cx - m0.w / 2, y: cy - m0.h / 2, w: m0.w, h: m0.h };
        let hit = sg ? 0 : 3;
        for (const g of geom) for (let k = 0; k <= 12; k++) { const q = qAt(g, k / 12); if (q.x > bx.x - 4 && q.x < bx.x + bx.w + 4 && q.y > bx.y - 4 && q.y < bx.y + bx.h + 4) hit++; }
        for (const [u, v] of [[0, 0], [0.5, 0], [1, 0], [0, 0.5], [1, 0.5], [0, 1], [0.5, 1], [1, 1]]) if (inOval(bx.x + bx.w * u, bx.y + bx.h * v)) hit += 6;
        return { pl, cx, cy, hit };
      });
      const pick = t.place ? cand.find((c) => c.pl === t.place) : cand.sort((p, q) => p.hit - q.hit)[0];
      x = pick.cx; y = pick.cy - (m0.top + m0.bottom) / 2;
    } else continue;
    const m = mathSvg(x, y, t.text, { size, col, anchor, halo: true });
    boxes.push(m.box);
    const id = t.narr ? ` data-narr="${esc(t.narr)}"` : '';
    const an = t.draw != null ? ` class="spl-in" style="--d:${f1(t.draw)}s"` : '';
    svg += `<g${id}${an}>${m.svg}</g>`;
  }
  if (o.out) o.out.boxes = boxes;
  return o.ns ? svg.replace(/data-narr="/g, `data-narr="${o.ns}`) : svg;
}

export function braceSvg(L, side, members, label, o = {}) {
  const S = side === 'a' ? L.a : L.b, out = side === 'a' ? -1 : 1, size = o.size ?? Math.round(L.size * 0.8);
  const its = S.items.filter((it) => (members ?? []).some((v) => same(v, it.v)));
  const c = colOf(o.tone ?? 'label-muted'), ink = inkOf(o.tone ?? 'label-muted');
  if (!its.length && !o.whole) return '';
  const y0 = o.whole ? S.cy - S.ry * 0.86 : Math.min(...its.map((i) => i.y)) - L.size * 0.6;
  const y1 = o.whole ? S.cy + S.ry * 0.86 : Math.max(...its.map((i) => i.y)) + L.size * 0.6;
  let g = '', lx, ly = (y0 + y1) / 2 + size * 0.34;
  if (o.whole) {
    // The whole set (the codomain): the oval rim drawn again in the tone, the label beside the set name.
    g += `<ellipse cx="${f1(S.cx)}" cy="${f1(S.cy)}" rx="${f1(S.rx + 5)}" ry="${f1(S.ry + 5)}" style="fill:none;stroke:${c};stroke-width:3;stroke-dasharray:10 7"/>`;
    lx = S.cx + out * (L.size * 0.75); ly = S.cy - S.ry - L.size * 0.42;
  } else if (o.ring) {
    const mw = Math.max(...its.map((i) => i.w)) / 2 + L.size * 0.5;
    g += `<rect x="${f1(S.cx - mw)}" y="${f1(y0)}" width="${f1(mw * 2)}" height="${f1(y1 - y0)}" rx="${f1(Math.min(mw, L.size))}" style="fill:none;stroke:${c};stroke-width:3;stroke-dasharray:9 7"/>`;
    lx = out > 0 ? S.cx + S.rx + L.size * 0.4 : S.cx - S.rx - L.size * 0.4;
  } else {
    const x = S.cx + out * (S.rx + L.size * 0.45 + (o.lane ?? 0) * L.size * 3.4), tk = L.size * 0.32;
    g += `<path d="M${f1(x - out * tk)} ${f1(y0)}H${f1(x)}V${f1(y1)}H${f1(x - out * tk)}" style="fill:none;stroke:${c};stroke-width:3;stroke-linecap:round;stroke-linejoin:round"/>`;
    if (!o.whole) for (const it of its) g += `<path d="M${f1(x)} ${f1(it.y)}H${f1(x - out * tk * 0.8)}" style="fill:none;stroke:${c};stroke-width:3;stroke-linecap:round"/>`;
    lx = x + out * L.size * 0.3;
  }
  if (label) g += `<text x="${f1(lx)}" y="${f1(ly)}" text-anchor="${out > 0 ? 'start' : 'end'}" style="fill:${ink};font-size:${size}px;font-weight:700;stroke:var(--sim-bg-surface);stroke-width:5;paint-order:stroke;stroke-linejoin:round">${esc(label)}</text>`;
  const id = o.narr ? ` data-narr="${esc(o.narr)}"` : '';
  const an = o.draw != null ? ` class="spl-in" style="--d:${f1(o.draw)}s;opacity:${o.dim ? 0.38 : 1}"` : ` style="opacity:${o.dim ? 0.38 : 1}"`;
  return `<g${id}${an}>${g}</g>`;
}

const idxSet = (v) => (v === true ? true : asSet(v));
const has = (s, i) => s === true || (s && s.has(i));

export function rosterSvg(pairs, o = {}) {
  const size = o.size ?? 26, x0 = o.x ?? 0, y0 = o.y ?? 0, W = o.w ?? 640, name = o.name ?? 'R';
  const litF = idxSet(o.litFirst), lit = asSet(o.lit), ring = asSet(o.ring), dim = asSet(o.dim);
  const padX = size * 0.34, chipH = size * 1.45, gap = size * 0.42, rowH = chipH + size * 0.45;
  const pre = name ? `${name} = {` : '{', preW = textWidth(pre, size) + size * 0.2;
  let svg = `<text x="${f1(x0)}" y="${f1(y0 + chipH / 2 + size * 0.35)}" style="fill:var(--sim-label);font-size:${size}px;font-weight:700">${esc(pre)}</text>`;
  let cx = x0 + preW, cy = y0, maxX = cx;
  const boxes = [];
  pairs.forEach(([a, b], i) => {
    const t = `(${fmtEl(a)}, ${fmtEl(b)})`, cw = textWidth(t, size) + padX * 2;
    const tail = i === pairs.length - 1 ? textWidth('}', size) : textWidth(',', size) + gap;
    if (cx + cw + tail > x0 + W && cx > x0 + preW) { cx = x0 + preW; cy += rowH; }
    const bx = { x: cx, y: cy, w: cw, h: chipH };
    boxes.push(bx);
    const lt = lit.has(i), rg = ring.has(i), lf = has(litF, i);
    let g = `<rect x="${f1(bx.x)}" y="${f1(bx.y)}" width="${f1(cw)}" height="${f1(chipH)}" rx="${f1(size * 0.32)}" style="fill:${lt ? 'color-mix(in oklab, var(--sim-accent) 14%, var(--sim-bg-surface))' : 'var(--sim-bg-surface)'};stroke:${lt ? 'var(--sim-accent)' : 'var(--sim-stroke)'};stroke-width:${lt ? 3.5 : 2}"/>`;
    if (rg) g += `<rect x="${f1(bx.x - 5)}" y="${f1(bx.y - 5)}" width="${f1(cw + 10)}" height="${f1(chipH + 10)}" rx="${f1(size * 0.4)}" style="fill:none;stroke:var(--sim-warning);stroke-width:3.5"/>`;
    const first = lf ? `<tspan style="fill:var(--sim-accent);text-decoration:underline;text-decoration-thickness:3px">${esc(fmtEl(a))}</tspan>` : esc(fmtEl(a));
    g += `<text x="${f1(bx.x + cw / 2)}" y="${f1(bx.y + chipH / 2 + size * 0.35)}" text-anchor="middle" style="fill:var(--sim-label);font-size:${size}px;font-weight:700;white-space:pre">(${first}, ${esc(fmtEl(b))})</text>`;
    const an = o.draw != null ? ` class="spl-pop" style="--d:${f1(o.draw + (o.each ?? 0.3) * i)}s"` : '';
    svg += `<g data-narr="pair-${i}" style="opacity:${dim.has(i) ? 0.32 : 1}"><g${an}>${g}</g></g>`;
    cx += cw;
    const sep = i === pairs.length - 1 ? '}' : ',';
    svg += `<text x="${f1(cx + size * 0.06)}" y="${f1(cy + chipH / 2 + size * 0.35)}" style="fill:var(--sim-label);font-size:${size}px;font-weight:700">${sep}</text>`;
    cx += tail;
    maxX = Math.max(maxX, cx);
  });
  if (!pairs.length) svg += `<text x="${f1(cx)}" y="${f1(y0 + chipH / 2 + size * 0.35)}" style="fill:var(--sim-label);font-size:${size}px;font-weight:700">}</text>`;
  const h = cy - y0 + chipH;
  return { svg: `<g data-narr="${esc(o.narr ?? 'roster')}">${svg}</g>`, w: maxX - x0, h, boxes };
}

export function setRosterSvg(name, items, o = {}) {
  const size = o.size ?? 26, lit = asSet(o.lit), col = o.tone != null ? inkOf(o.tone) : 'var(--sim-label)';
  const parts = items.map((v, i) => (lit.has(i) ? `<tspan style="fill:var(--sim-accent)">${esc(fmtEl(v))}</tspan>` : esc(fmtEl(v))));
  const plain = `${name ? name + ' = ' : ''}{${items.map(fmtEl).join(', ')}}`;
  const w = textWidth(plain, size);
  const an = o.draw != null ? ` class="spl-in" style="--d:${f1(o.draw)}s"` : '';
  const id = o.narr ? ` data-narr="${esc(o.narr)}"` : '';
  const body = `${name ? esc(name) + ' = ' : ''}{${parts.join(', ')}}`;
  return { svg: `<g${id}${an}><text x="${f1(o.x ?? 0)}" y="${f1(o.y ?? 0)}" text-anchor="${o.anchor ?? 'start'}" style="fill:${col};font-size:${size}px;font-weight:700;white-space:pre;stroke:var(--sim-bg-surface);stroke-width:5;paint-order:stroke;stroke-linejoin:round">${body}</text></g>`, w };
}
