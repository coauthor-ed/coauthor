/**
 * SimVenn - Venn diagrams as SVG in the DOM (SimSvg stage / SvgScene): a universal-set box U, 1-3 cushioned
 * rings, region tints mixed from the ring tones, shaded regions, ring label chips (with an optional count),
 * region name tags and count chips on the overlay, and an animated shading sweep on the live layer.
 * The geometry lives in SimVennSpec.js (re-exported here): build the spec in stage px for the current
 * stage size, so portrait gets its own layout.
 *
 *   const V = vennSpec({ box: { x, y, w, h }, rings: [{ id: 'A', label: 'even' }, { id: 'B', label: 'multiple of 3' }] });
 *   vennSvg(V, o) -> { svg, over }
 *     o.shade      masks to shade: a mask, an array / Set of masks, or an expression ('A-B', "(A|B)'")
 *     o.shadeTone  colour of shaded regions (default 'gold'; a series number or a token name)
 *     o.tones      { [ringId]: series number } (default 1, 4, 3, 5 in ring order; the look's seriesDefault when it has one)
 *     o.tags       true (every region's name) | 'short' (region.short, for narrow stages) | { [mask]: text }
 *     o.counts     { [mask]: number } - count chips at the region anchors (under a tag when both)
 *     o.ringCounts { [ringId]: number } - a count badge inside the ring's label chip
 *     o.labels     false hides the ring label chips;  o.boxLabel ('U'; false hides it);  o.box false: no box
 *     o.focus      a mask: that region outlined and lifted, the others faded (tap-to-read)
 *     o.tint       0..1 strength of the resting region tints (default 0.2)
 *   ringsSvg(V, o) -> svg      just the ring lines (o.tones)
 *   regionSweepSvg(live, key, V, masks, u, o)   the shading wipe on the live layer (SvgScene.animate, this.live):
 *     the regions fill from one side at progress u (ease it first) behind a bright moving front; the ring lines
 *     are redrawn over it. o = { tone = 'gold', angle = 0 (deg; 0 left to right), hatch: false, rings: true }.
 *     Call it on every animate() pass while it should show; at u = 1 paint the shade with vennSvg instead.
 *   VENN_CSS                   overlay CSS (count badge, tags, .vn-sym: body font for set symbols, which
 *                              the display font lacks - add cls 'vn-sym' to a big chip showing them); add it to the scene CSS
 * Hit-test taps with V.regionOf(p) (p from SvgScene pointerDown) and read V.region(mask).name / .sym.
 * Colours are tokens only (var(--sim-*), tone(n), color-mix). ASCII only.
 */
import { esc } from 'simulations/base/SimUi.js';
import { chip, fill, stroke, shade, glossOf, tone as T } from './SimSvg.js';
import { lookOf } from './lookProfile.js';
import { vennSpec, VENN_UNION, VENN_INTER, VENN_MINUS, VENN_PRIME } from './SimVennSpec.js';

export { vennSpec, VENN_UNION, VENN_INTER, VENN_MINUS, VENN_PRIME };

const DEF_TONES = [1, 4, 3, 5];
const col = (t) => (typeof t === 'number' ? T(t) : `var(--sim-${t})`);
const SURF = 'var(--sim-bg-surface)';
const f1 = (v) => (Math.round(v * 10) / 10).toString();

/** The tone (series number or token name) of ring i. */
export function ringTone(V, o, i) { const r = V.rings[i], d = lookOf().seriesDefault ?? DEF_TONES; return o.tones?.[r.id] ?? r.tone ?? d[i % d.length]; }

/** CSS colour for a region: its rings' tones mixed (null for mask 0). */
export function regionColor(V, o, mask) {
  const cs = V.rings.map((r, i) => (mask & r.bit ? col(ringTone(V, o, i)) : null)).filter(Boolean);
  if (!cs.length) return null;
  let c = cs[0];
  cs.slice(1).forEach((d, k) => { c = `color-mix(in oklab, ${c} ${Math.round(100 * (k + 1) / (k + 2))}%, ${d})`; });
  return c;
}

export const VENN_CSS = `
.vn-n { display: inline-block; margin-left: 7px; padding: 0 8px; border-radius: var(--look-pill); background: var(--sim-bg-surface); color: var(--sim-label); font-family: var(--sim-font-display, var(--sim-font)); }
.vn-tag { white-space: normal; text-align: center; max-width: var(--mw, 120px); line-height: 1.1; }
.vn-sym { font-family: var(--sim-font); }
.vn-count { font-family: var(--sim-font-display, var(--sim-font)); min-width: 1.6em; text-align: center; }
`;

export function ringsSvg(V, o = {}) {
  let svg = '';
  V.rings.forEach((r, i) => {
    const c = col(ringTone(V, o, i));
    svg += `<circle cx="${f1(r.cx)}" cy="${f1(r.cy)}" r="${f1(r.r)}" ${stroke(c, 5 * lookOf().rim)}/>`;
  });
  return svg;
}

/** The diagram as SVG + overlay chips (see the header). */
export function vennSvg(V, o = {}) {
  const B = V.box, S = V.masks(o.shade ?? []), sc = col(o.shadeTone ?? 'gold'), tint = Math.round((o.tint ?? 0.2) * 100);
  const focus = o.focus ?? null, anyShade = S.size > 0, L = lookOf();
  let svg = '', over = '';
  if (o.box !== false) {
    if (L.lip) svg += `<rect x="${f1(B.x)}" y="${f1(B.y + 6 * L.lip)}" width="${f1(B.w)}" height="${f1(B.h)}" rx="${B.rx}" ${fill('color-mix(in oklab, var(--sim-stroke) 70%, var(--sim-bg-deep))')}/>`;
    svg += `<rect x="${f1(B.x)}" y="${f1(B.y)}" width="${f1(B.w)}" height="${f1(B.h)}" rx="${B.rx}" ${fill(SURF, `stroke:var(--sim-stroke);stroke-width:${2.5 * L.rim}`)}/>`;
  }
  for (const reg of V.regions()) {
    const m = reg.mask, rc = regionColor(V, o, m), dim = focus != null && focus !== m ? ';opacity:0.45' : '';
    let f = null;
    if (S.has(m)) f = `color-mix(in oklab, ${sc} 58%, ${SURF})`;
    else if (rc) f = `color-mix(in oklab, ${rc} ${anyShade ? Math.round(tint * 0.6) : tint}%, ${SURF})`;
    if (focus === m) f = S.has(m) ? f : `color-mix(in oklab, ${rc ?? 'var(--sim-accent)'} ${rc ? 42 : 16}%, ${SURF})`;
    if (f) svg += `<path d="${reg.path}" ${fill(f, `fill-rule:evenodd${dim}`)}/>`;
  }
  // Ring lines with a soft lip under each (look lip; none at 0).
  if (L.lip) V.rings.forEach((r, i) => {
    const c = col(ringTone(V, o, i));
    svg += `<circle cx="${f1(r.cx)}" cy="${f1(r.cy + 3 * L.lip)}" r="${f1(r.r)}" ${stroke(shade(c, 50), 5, 'opacity:0.4')}/>`;
  });
  svg += ringsSvg(V, o);
  if (focus != null && V.region(focus)) {
    const p = V.region(focus).path;
    svg += `<path d="${p}" ${stroke('var(--sim-bg-deep)', 9, 'fill-rule:evenodd;opacity:0.35')}/><path d="${p}" ${stroke('var(--sim-gold)', 5)}/>`;
  }

  if (o.box !== false && o.boxLabel !== false) over += chip(o.boxLabel ?? 'U', B.x + 26, B.y + 24, { tone: 'plain', size: 'big' });
  if (o.labels !== false) {
    V.rings.forEach((r, i) => {
      const n = o.ringCounts?.[r.id];
      over += chip(esc(r.label) + (n != null ? `<b class="vn-n">${esc(n)}</b>` : ''), r.labelAt.x, r.labelAt.y, { tone: ringTone(V, o, i), math: true });
    });
  }
  const tags = o.tags === true || o.tags === 'short' ? Object.fromEntries(V.regions().map((r) => [r.mask, o.tags === true ? r.name : r.short])) : (o.tags ?? {});
  for (const reg of V.regions()) {
    const m = reg.mask, tg = tags[m], n = o.counts?.[m];
    const a = reg.anchor, both = tg != null && n != null;
    if (tg != null) {
      const mw = Math.max(64, Math.min(150, reg.anchor.room * 2.4));
      over += chip(tg, a.x, a.y - (both ? 20 : 0), { tone: 'plain', size: 'sm', cls: 'vn-tag', math: false }).replace('style="', `style="--mw:${mw.toFixed(0)}px;`);
    }
    if (n != null) over += chip(String(n), a.x, a.y + (both ? 18 : 0), { tone: S.has(m) ? 'plain' : 'plain', size: 'big', cls: 'vn-count' });
  }
  return { svg, over };
}

const uids = new WeakMap();
let uidNext = 1;
const uidOf = (live) => { if (!uids.has(live)) uids.set(live, uidNext++); return uids.get(live); };

/** The shading wipe on the live layer (see the header). */
export function regionSweepSvg(live, key, V, masks, u, o = {}) {
  const sw = V.regionSweep(masks, u, o);
  if (!sw.clip) return null;
  const id = `vnsw${uidOf(live)}-${String(key).replace(/[^A-Za-z0-9_-]/g, '_')}`;
  const c = col(o.tone ?? 'gold');
  const cp = live.shape(`${key}/clip`, 'clipPath', { html: `<path d="${sw.clip}" clip-rule="evenodd"/>` });
  live.attrs(cp, { id });
  const g = live.shape(key, 'g');
  live.attrs(g, { 'clip-path': `url(#${id})` });
  const fp = live.shape(`${key}/fill`, 'path', { parent: g });
  live.attrs(fp, { d: sw.poly || 'M0 0' });
  live.css(fp, { fill: `color-mix(in oklab, ${c} 58%, ${SURF})` });
  if (o.hatch) {
    const b = sw.bbox, step = 14;
    let d = '';
    for (let x = b.x - b.h; x < b.x + b.w; x += step) d += `M${f1(x)} ${f1(b.y + b.h)}L${f1(x + b.h)} ${f1(b.y)}`;
    const cp2 = live.shape(`${key}/clip2`, 'clipPath', { parent: g });
    live.attrs(cp2, { id: `${id}b` });
    const pp = live.shape(`${key}/clip2p`, 'path', { parent: cp2 });
    live.attrs(pp, { d: sw.poly || 'M0 0' });
    const hp = live.shape(`${key}/hatch`, 'path', { parent: g });
    live.attrs(hp, { d, 'clip-path': `url(#${id}b)` });
    live.css(hp, { fill: 'none', stroke: shade(c, 55), 'stroke-width': 3, opacity: 0.5 });
  }
  if (sw.edge) {
    const e = sw.edge;
    for (const [k, w, a] of lookOf().gloss ? [['glow', 16, 0.3], ['edge', 5, 1]] : [['edge', 5, 1]]) {
      const ln = live.shape(`${key}/${k}`, 'line', { parent: g });
      live.attrs(ln, { x1: f1(e.x1), y1: f1(e.y1), x2: f1(e.x2), y2: f1(e.y2) });
      live.css(ln, { stroke: glossOf(c, 50), 'stroke-width': w, 'stroke-linecap': 'round', opacity: a });
    }
  }
  if (o.rings !== false) live.shape(`${key}/rings`, 'g', { html: ringsSvg(V, o) });
  return g;
}

/**
 * Bayes' Theorem partitioned sample space S = E1 U E2 U ... U En intersected by conditional event A.
 * Each vertical column Ei has width proportional to prior P(Ei), and its shaded event-A block has
 * height proportional to P(A | Ei), so each shaded area is EXACTLY proportional to P(Ei and A)
 * and its share of total shaded area equals the posterior P(Ei | A).
 *
 * events: [{ id?, label, p (prior), pGiven (or pA: conditional P(A|Ei)), tone? }]
 * o: { eventLabel ('A'), eventTone ('gold'), focus (index or id), showPosterior (true), boxLabel ('S') }
 * Returns { svg, over, totalPA, slices: [{ id, label, prior, likelihood, joint, posterior, box }] }.
 */
export function partitionSvg(rect, events = [], o = {}) {
  const L = lookOf();
  const list = events.filter((e) => e && e.p > 0);
  if (!list.length) return { svg: '', over: '', totalPA: 0, slices: [] };
  const sumP = list.reduce((s, e) => s + e.p, 0) || 1;
  const padT = o.padTop ?? 36, padB = o.padBottom ?? 36, padX = o.padX ?? 10;
  const bx = rect.x + padX, by = rect.y + padT;
  const bw = Math.max(80, rect.w - 2 * padX), bh = Math.max(80, rect.h - padT - padB);
  const rx = Math.round(12 * L.radius);

  const rawSlices = list.map((e, i) => {
    const prior = e.p / sumP;
    const likelihood = Math.max(0, Math.min(1, e.pGiven ?? e.pA ?? 0));
    const joint = prior * likelihood;
    return {
      id: e.id ?? `E${i + 1}`,
      label: e.label ?? `E${i + 1}`,
      tone: e.tone ?? DEF_TONES[i % DEF_TONES.length],
      prior,
      likelihood,
      joint,
    };
  });
  const totalPA = rawSlices.reduce((s, q) => s + q.joint, 0);
  let svg = '', over = '';

  // Outer sample space card
  if (L.lip) {
    svg += `<rect x="${f1(bx)}" y="${f1(by + 5 * L.lip)}" width="${f1(bw)}" height="${f1(bh)}" rx="${rx}" ${fill('color-mix(in oklab, var(--sim-stroke) 65%, var(--sim-bg-deep))')}/>`;
  }
  svg += `<rect x="${f1(bx)}" y="${f1(by)}" width="${f1(bw)}" height="${f1(bh)}" rx="${rx}" ${fill(SURF, `stroke:var(--sim-stroke);stroke-width:${f1(2.5 * L.rim)}`)}/>`;

  const evCol = col(o.eventTone ?? 'gold');
  const focus = o.focus ?? null;
  const slices = [];
  let curX = bx;
  let polyTop = '', polyBot = '';

  rawSlices.forEach((s, i) => {
    const w = bw * s.prior;
    const posterior = totalPA > 1e-12 ? s.joint / totalPA : 0;
    const isFocus = focus != null && (focus === i || focus === s.id);
    const dim = focus != null && !isFocus ? 0.45 : 1;
    const sc = col(s.tone);

    // Partition column tint
    svg += `<rect x="${f1(curX + 1)}" y="${f1(by + 1)}" width="${f1(Math.max(1, w - 2))}" height="${f1(bh - 2)}" rx="4" style="fill:color-mix(in oklab, ${sc} ${isFocus ? 28 : 16}%, ${SURF});opacity:${dim}"/>`;

    // Vertical divider between partitions
    if (i > 0) {
      svg += `<line x1="${f1(curX)}" y1="${f1(by)}" x2="${f1(curX)}" y2="${f1(by + bh)}" ${stroke('var(--sim-stroke)', 2.5, 'stroke-dasharray:6 5')}/>`;
    }

    // Proportional event A band centered vertically in this column: height = bh * P(A | Ei)
    const ah = bh * s.likelihood;
    const ay0 = by + (bh - ah) / 2;
    const ay1 = ay0 + ah;
    if (ah > 1) {
      const fillMix = isFocus
        ? `color-mix(in oklab, ${evCol} 65%, ${sc})`
        : `color-mix(in oklab, ${evCol} 48%, ${sc})`;
      svg += `<rect x="${f1(curX + 2)}" y="${f1(ay0)}" width="${f1(Math.max(1, w - 4))}" height="${f1(ah)}" rx="4" style="fill:${fillMix};stroke:${isFocus ? 'var(--sim-label)' : evCol};stroke-width:${isFocus ? 3 : 2};opacity:${dim}"/>`;
      polyTop += `${i === 0 ? 'M' : 'L'}${f1(curX)} ${f1(ay0)}L${f1(curX + w)} ${f1(ay0)}`;
      polyBot = `L${f1(curX + w)} ${f1(ay1)}L${f1(curX)} ${f1(ay1)}` + polyBot;
    }

    // Top prior label: Ei (p)
    const cx = curX + w / 2;
    if (w >= 46) {
      svg += `<text x="${f1(cx)}" y="${f1(by - 10)}" text-anchor="middle" style="fill:${sc};font-size:15px;font-weight:800">${esc(`${s.label} (${Math.round(s.prior * 100)}%)`)}</text>`;
    } else {
      svg += `<text x="${f1(cx)}" y="${f1(by - 10)}" text-anchor="middle" style="fill:${sc};font-size:14px;font-weight:800">${esc(s.label)}</text>`;
    }

    // Inside event-A block: show P(A|Ei) if room
    if (w >= 48 && ah >= 26) {
      svg += `<text x="${f1(cx)}" y="${f1((ay0 + ay1) / 2 + 5)}" text-anchor="middle" style="fill:var(--sim-label);font-size:14px;font-weight:800;paint-order:stroke;stroke:${SURF};stroke-width:4px;stroke-linejoin:round">${esc(`${Math.round(s.likelihood * 100)}%`)}</text>`;
    }

    // Bottom posterior share badge
    if (o.showPosterior !== false && w >= 44) {
      const pPct = `${(posterior * 100).toFixed(1)}%`;
      svg += `<text x="${f1(cx)}" y="${f1(by + bh + 22)}" text-anchor="middle" style="fill:${isFocus ? 'var(--sim-accent)' : 'var(--sim-label-muted)'};font-size:14px;font-weight:800">${esc(pPct)}</text>`;
    }

    slices.push({
      id: s.id, label: s.label, prior: s.prior, likelihood: s.likelihood,
      joint: s.joint, posterior,
      box: { x: curX, y: by, w, h: bh, eventY: ay0, eventH: ah },
    });
    curX += w;
  });

  // Outer event A contour stroke
  if (polyTop && polyBot) {
    svg += `<path d="${polyTop}${polyBot}Z" ${stroke(evCol, 3, 'stroke-linejoin:round;opacity:0.9')}/>`;
  }
  if (o.boxLabel !== false) {
    over += chip(o.boxLabel ?? 'S', bx + 18, by + 18, { tone: 'plain', size: 'sm' });
  }
  if (o.eventLabel !== false) {
    const evName = o.eventLabel ?? 'A';
    over += chip(`Event ${evName}: P(${evName}) = ${(totalPA * 100).toFixed(1)}%`, bx + bw / 2, by + 18, { tone: o.eventTone ?? 'gold', size: 'sm' });
  }

  return { svg, over, totalPA, slices };
}
