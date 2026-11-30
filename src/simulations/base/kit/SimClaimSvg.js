/**
 * SimClaimSvg - statement cards as SVG strings for an SvgScene: "if [X] then [Y]", the X half tinted
 * series-1, the Y half series-2 (flat light tint, ink text), "if" / "then" ink words that never move, an
 * arrow between the halves and a stamp at the right end. Generic: propositions and converses (any subject).
 * Every part is a data-narr group under o.prefix (default 'claim'): <p>-card, <p>-x, <p>-y, <p>-arrow,
 * <p>-stamp (chains: <p>-card-<i>, <p>-link-<i>; pins: <p>-pin, <p>-label). Every motion is a pure
 * function of t (0..1): the scene drives t from its clock, the helper draws one frame.
 *
 *   claimCardSvg({ x, y, w, h?, xText, yText, ifWord = 'if', thenWord = 'then', stamp: null | 'true' | 'false'
 *                  | '?' | 'proved', stampText, swapT = 0, arrow: 'xy' | 'yx' | 'both' | 'none', lit: null | 'x'
 *                  | 'y' | 'stamp', size = 26, minSize = size, layout: 'auto' | 'row' | 'stack', prefix, xTone,
 *                  yTone, cls }) -> svg
 *     Text wraps by words inside each half (0.6 em a glyph estimate, at most 3 lines; shrinks only down to
 *     minSize). 'row': if | X | then + arrow | Y | stamp. 'stack' (auto picks it when a half would need more
 *     than 2 lines in a row): X over Y, if / then in a left gutter (w >= 420) or rows of their own, the stamp in a right column (w >= 520) or a row under.
 *     swapT: the halves slide past each other (each shrinks and steps aside: X left / down, Y right / up; both stay in view), the arrow shrinks and regrows,
 *     the words stay; at 1 the card reads "if [Y] then [X]", each half in its own tint.
 *   claimCardSize(o) -> { w, h, layout, size, slots: [{ x, y, w, h }, ...], stampBox }   same options, no drawing
 *   claimSwap(t) -> { e, xAt, yAt, dip, side, k, arrowK }   the swap tween state (eased in-out); swapT uses it
 *   claimPinSvg({ x, y, w, h, inner, label = 'counterexample', size = 26, dropT = 1, prefix = 'pin', tone })
 *     -> svg   a paper tag with a pushpin at its top holding inner (svg in local coords: origin = the top
 *     left of the content box, claimPinBox(o) gives it), the label under it. dropT: falls 30 px, overshoots,
 *     settles.
 *   claimPinBox(o) -> { x, y, w, h }   the content box (stage coords) inner is drawn into
 *   claimChainSvg({ x, y, w, cards: [{ text, tint: 'x' | 'y' | 'plain' }], links: ['lit' | 'off' | '?' | 'up'],
 *                   linkWord = 'which implies', size = 26, prefix = 'chain', lit }) -> svg
 *     vertical cards joined by arrows with the link word; '?' a dashed arrow with a ?, 'up' points upward,
 *     'off' dimmed. lit: an index or [indices] of cards to keep full, the rest dimmed.
 *   claimChainSize(o) -> { h, cards: [{ x, y, w, h }], links: [{ x, y, h }] }
 *   claimPairSvg({ x, y, w, prop: { xText, yText, stamp, stampText }, conv: { stamp, stampText },
 *                  labels = ['proposition', 'converse'], labelsLeft = false, both = false, bothWord = 'imply each other',
 *                  size = 26, prefix = 'pair', lit: null | 'prop' | 'conv' }) -> svg
 *     the proposition card over its converse (the same card at swapT 1), labels on each card's top border, right end (labelsLeft:
 *     at the left); both: a double arrow between the cards with the words. Card ids <p>-prop-*, <p>-conv-*,
 *     labels <p>-label-prop / -conv, the double arrow <p>-both.
 *   claimPairSize(o) -> { h, prop: { x, y, w, h }, conv: { x, y, w, h } }
 *   claimStripSvg({ x, y, w, xText, yText, stamp, stampText, stampWord = false, swapT = 0, arrow = 'xy', words = false,
 *                   ifWord, thenWord, lit, size = 20, minSize = 18, maxLines = 2, prefix, xTone, yTone, cls }) -> svg
 *     a compact one-row strip (phone portrait, under the figure): [if] X half -> [then] Y half, stamp mark at the right
 *     end (icon only unless stampWord). Each half wraps to maxLines, shrinking to minSize before it takes more lines.
 *     Same ids as the card. Converse = the same strip at swapT 1 (halves swap places, tints kept).
 *     layout: 'stack' (opt-in, narrow stages): X over Y, each full width, a down arrow between them with
 *     'then' beside it, 'if' left of X, the stamp at the right; the swap trades the halves' places vertically at full
 *     size (Y passes in front), the words and the arrow stay.
 *   claimStripSize(o) -> { w, h, size, slots, arrowBox, stampBox, lines, layout }   same options, no drawing
 *   stampSize(stamp, stampText, size, maxW) / stampSvg(stamp, s, x, y, size)   the card's stamp, for a scene's own slot
 *   claimTextW(text, size) -> px   the 0.6 em width estimate;   wrapWords(text, maxW, size) -> [lines]
 *   CLAIM_CSS   the fonts of the card text (add it to the scene css())
 * Colours are tokens only (var(--sim-*), color-mix). Dim = opacity 0.3. ASCII only.
 */
import { esc } from 'simulations/base/SimUi.js';

const INK = 'var(--sim-label)', MUTED = 'var(--sim-label-muted)', PAPER = 'var(--sim-bg-surface)';
const GOOD = 'var(--sim-good)', BAD = 'var(--sim-bad)';
const DIM = 0.3, EM = 0.6, LH = 1.36, MAXL = 3;
const f1 = (v) => (Math.round(v * 10) / 10).toString();
const clamp01 = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u);
const tintOf = (tone, k = 18) => `color-mix(in srgb, ${tone} ${k}%, ${PAPER})`;
const toneVar = (t, d) => (t == null ? d : typeof t === 'number' ? `var(--sim-series-${t})` : /^(var|color-mix)\(/.test(t) ? t : `var(--sim-${t})`);
const ROLE = { x: 'var(--sim-series-1)', y: 'var(--sim-series-2)', plain: MUTED };

export const CLAIM_CSS = `
svg .clm-t { font-family: var(--sim-font); font-weight: 700; }
svg .clm-w { font-family: var(--sim-font); font-weight: 800; }
svg .clm-s { font-family: var(--sim-font-display, var(--sim-font)); font-weight: 700; }
`;

/** The 0.6 em width estimate of a text at size px. */
export const claimTextW = (text, size) => String(text).length * EM * size;

/** Word wrap by the estimate. A word longer than the line stays whole on its own line. */
export function wrapWords(text, maxW, size) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean), max = Math.max(1, Math.floor(maxW / (EM * size)));
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= max) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

/** Wrap at size, shrinking by 1 px down to minSize until it fits MAXL lines. */
function fitText(text, maxW, size, minSize) {
  let s = size, lines = wrapWords(text, maxW, s);
  while (lines.length > MAXL && s > minSize) { s -= 1; lines = wrapWords(text, maxW, s); }
  return { lines, size: s };
}

function textLines(lines, x, y, size, o = {}) {
  const anchor = o.anchor ?? 'start';
  return lines.map((ln, i) => `<text class="${o.cls ?? 'clm-t'}" x="${f1(x)}" y="${f1(y + size * 0.82 + i * size * LH)}" text-anchor="${anchor}" style="fill:${o.tone ?? INK};font-size:${size}px">${esc(ln)}</text>`).join('');
}

const g = (id, inner, o = {}) => `<g${id ? ` data-narr="${esc(id)}"` : ''}${o.dim ? ` style="opacity:${DIM}"` : ''}${o.transform ? ` transform="${o.transform}"` : ''}>${inner}</g>`;

/** An ink arrow from (x1, y1) to (x2, y2); k scales the head (0: a dot). @opts head 'end' | 'both', dash, width, tone */
function arrowSvg(x1, y1, x2, y2, o = {}) {
  const c = o.tone ?? INK, w = o.width ?? 4, len = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / len, uy = (y2 - y1) / len;
  const k = o.k ?? 1, hl = 14 * k, hw = 8 * k;
  const head = (px, py, dx, dy) => (k <= 0.05 ? '' : `<path d="M${f1(px - dx * hl - dy * hw)} ${f1(py - dy * hl + dx * hw)}L${f1(px)} ${f1(py)}L${f1(px - dx * hl + dy * hw)} ${f1(py - dy * hl - dx * hw)}" style="fill:none;stroke:${c};stroke-width:${w};stroke-linecap:round;stroke-linejoin:round"/>`);
  const sx = o.head === 'both' ? x1 + ux * 2 : x1, ex = x2;
  return `<path d="M${f1(sx)} ${f1(y1)}L${f1(ex)} ${f1(y2)}" style="fill:none;stroke:${c};stroke-width:${w};stroke-linecap:round${o.dash ? `;stroke-dasharray:${o.dash}` : ''}"/>`
    + head(x2, y2, ux, uy) + (o.head === 'both' ? head(x1, y1, -ux, -uy) : '');
}

// -- Stamp -------------------------------------------------------------------------------------------------

const STAMP_WORD = { true: 'true', false: 'false', '?': '', proved: 'proved' };

export function stampSize(stamp, stampText, size, maxW) {
  if (!stamp) return { w: 0, h: 0, lines: [] };
  const word = stampText ?? STAMP_WORD[stamp] ?? String(stamp), icon = size * 1.1;
  if (!word) return { w: icon + 16, h: icon + 12, lines: [], icon };
  const lines = wrapWords(word, Math.max(maxW - icon - 24, size * 3), size);
  const tw = Math.max(...lines.map((l) => claimTextW(l, size)));
  return { w: icon + tw + 26, h: Math.max(icon, lines.length * size * LH) + 14, lines, icon };
}

/** The stamp, top-left at (x, y), w x h (from stampSize), a slight rubber-stamp tilt. */
export function stampSvg(stamp, s, x, y, size) {
  const c = stamp === 'true' || stamp === 'proved' ? GOOD : stamp === 'false' ? BAD : MUTED;
  const ic = s.icon, cx = x + 8 + ic / 2, cy = y + s.h / 2;
  let mark;
  if (stamp === 'false') {
    const r = ic * 0.32;
    mark = `<path d="M${f1(cx - r)} ${f1(cy - r)}L${f1(cx + r)} ${f1(cy + r)}M${f1(cx + r)} ${f1(cy - r)}L${f1(cx - r)} ${f1(cy + r)}" style="fill:none;stroke:${c};stroke-width:5;stroke-linecap:round"/>`;
  } else if (stamp === '?') {
    mark = `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(ic * 0.44)}" style="fill:none;stroke:${c};stroke-width:3.5"/>`
      + `<text class="clm-s" x="${f1(cx)}" y="${f1(cy + size * 0.36)}" text-anchor="middle" style="fill:${c};font-size:${size}px">?</text>`;
  } else {
    const r = ic * 0.36;
    mark = `<path d="M${f1(cx - r)} ${f1(cy + r * 0.05)}L${f1(cx - r * 0.25)} ${f1(cy + r * 0.75)}L${f1(cx + r)} ${f1(cy - r * 0.7)}" style="fill:none;stroke:${c};stroke-width:5;stroke-linecap:round;stroke-linejoin:round"/>`;
  }
  const words = s.lines.length ? textLines(s.lines, x + 14 + ic, cy - (s.lines.length * size * LH) / 2 - size * 0.04, size, { cls: 'clm-s', tone: c }) : '';
  const rot = `rotate(-4 ${f1(x + s.w / 2)} ${f1(cy)})`;
  return `<g transform="${rot}"><rect x="${f1(x)}" y="${f1(y)}" width="${f1(s.w)}" height="${f1(s.h)}" rx="10" style="fill:${PAPER};stroke:${c};stroke-width:3"/>${mark}${words}</g>`;
}

// -- Card --------------------------------------------------------------------------------------------------

/** The swap tween at t (0..1): eased e, where each half sits (0 = slot 1, 1 = slot 2), the dip, the arrow head scale. */
export function claimSwap(t) {
  const u = clamp01(t), e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
  const dip = Math.sin(Math.PI * e), side = Math.min(1, dip * 1.6);
  // side: how far the halves have stepped apart (0..1, full well before they cross); k: their scale while passing.
  return { e, xAt: e, yAt: 1 - e, dip, side, k: 1 - 0.52 * side, arrowK: Math.abs(1 - 2 * e) };
}

/** Layout of a card (see the header). */
export function claimCardSize(o) {
  const size0 = o.size ?? 26, minSize = o.minSize ?? size0, W = o.w, pad = 12;
  const wordW = (t) => claimTextW(t, size0);
  const ifW = wordW(o.ifWord ?? 'if'), thenW = wordW(o.thenWord ?? 'then');
  const st0 = stampSize(o.stamp, o.stampText, size0, Math.min(W * 0.34, 220));
  // Row: if | X | then + arrow | Y | stamp
  const rowFixed = pad + ifW + 10 + 10 + Math.max(thenW, 44) + 20 + (st0.w ? st0.w + 14 : 0) + pad;
  const rowHalf = (W - rowFixed) / 2;
  const fits = (txt) => rowHalf > size0 * 3 && wrapWords(txt, rowHalf - 2 * pad, size0).length <= 2;
  const layout = o.layout && o.layout !== 'auto' ? o.layout : (fits(o.xText) && fits(o.yText) ? 'row' : 'stack');
  let slots, stampBox = null, h, size, words, arrowBox;
  if (layout === 'row') {
    const fx = fitText(o.xText, rowHalf - 2 * pad, size0, minSize), fy = fitText(o.yText, rowHalf - 2 * pad, size0, minSize);
    size = Math.min(fx.size, fy.size);
    const nl = Math.max(wrapWords(o.xText, rowHalf - 2 * pad, size).length, wrapWords(o.yText, rowHalf - 2 * pad, size).length);
    const bh = nl * size * LH + 2 * pad - 4;
    h = o.h ?? Math.max(bh + 2 * pad, st0.h + 2 * pad);
    const by = o.y + (h - bh) / 2, x1 = o.x + pad + ifW + 10, x2 = x1 + rowHalf + 20 + Math.max(thenW, 44) + 10;
    slots = [{ x: x1, y: by, w: rowHalf, h: bh }, { x: x2, y: by, w: rowHalf, h: bh }];
    words = [{ x: o.x + pad, y: o.y + h / 2 - size0 * 0.62 }, { x: x1 + rowHalf + 10, y: o.y + h / 2 - size0 * 1.25 }];
    arrowBox = { x1: x1 + rowHalf + 8, x2: x2 - 8, y: o.y + h / 2 + size0 * 0.55, dir: 'h' };
    if (st0.w) stampBox = { x: o.x + W - pad - st0.w, y: o.y + (h - st0.h) / 2, w: st0.w, h: st0.h };
  } else {
    const side = st0.w && W >= 520, gut = W >= 420 ? Math.max(ifW, thenW) + 14 : 0;
    const bw = W - 2 * pad - gut - (side ? st0.w + 14 : 0);
    const fx = fitText(o.xText, bw - 2 * pad, size0, minSize), fy = fitText(o.yText, bw - 2 * pad, size0, minSize);
    size = Math.min(fx.size, fy.size);
    const nl = Math.max(wrapWords(o.xText, bw - 2 * pad, size).length, wrapWords(o.yText, bw - 2 * pad, size).length);
    const bh = nl * size * LH + 2 * pad - 4, wordH = size0 * LH, gapH = gut ? 44 : Math.max(wordH, 40) + 8;
    let yy = o.y + pad, w1, w2, ab, s1, s2;
    if (gut) {
      // Words in a left gutter beside each half; the arrow in the gap between the halves.
      s1 = { x: o.x + pad + gut, y: yy, w: bw, h: bh };
      w1 = { x: o.x + pad, y: yy + bh / 2 - wordH / 2 };
      yy += bh;
      ab = { x: s1.x + 34, y1: yy + 4, y2: yy + gapH - 4, dir: 'v' };
      yy += gapH;
      s2 = { x: o.x + pad + gut, y: yy, w: bw, h: bh };
      w2 = { x: o.x + pad, y: yy + bh / 2 - wordH / 2 };
    } else {
      w1 = { x: o.x + pad + 4, y: yy };
      yy += wordH;
      s1 = { x: o.x + pad, y: yy, w: bw, h: bh };
      yy += bh;
      ab = { x: o.x + pad + 22, y1: yy + 6, y2: yy + gapH - 6, dir: 'v' };
      w2 = { x: o.x + pad + 50, y: yy + (gapH - wordH) / 2 };
      yy += gapH;
      s2 = { x: o.x + pad, y: yy, w: bw, h: bh };
    }
    yy += bh + pad;
    slots = [s1, s2]; words = [w1, w2]; arrowBox = ab;
    if (st0.w) {
      if (side) stampBox = { x: o.x + W - pad - st0.w, y: o.y + (yy - o.y - st0.h) / 2, w: st0.w, h: st0.h };
      else { stampBox = { x: o.x + W - pad - st0.w, y: yy, w: st0.w, h: st0.h }; yy += st0.h + pad; }
    }
    h = o.h ?? yy - o.y;
  }
  return { w: W, h, layout, size, slots, stampBox, words, arrowBox, stamp: st0 };
}

function halfSvg(text, role, box, size, tone) {
  const lines = wrapWords(text, box.w - 24, size);
  const c = tone ?? ROLE[role] ?? MUTED;
  return `<rect x="${f1(box.x)}" y="${f1(box.y)}" width="${f1(box.w)}" height="${f1(box.h)}" rx="10" style="fill:${tintOf(c)};stroke:${c};stroke-width:3"/>`
    + textLines(lines, box.x + 12, box.y + 10, size);
}

/** One statement card (see the header). */
export function claimCardSvg(o) {
  const p = o.prefix ?? 'claim', L = claimCardSize(o), size = L.size, sw = claimSwap(o.swapT ?? 0);
  const dimOf = (part) => o.lit != null && o.lit !== part;
  const [s1, s2] = L.slots;
  const at = (k) => ({ x: s1.x + (s2.x - s1.x) * k, y: s1.y + (s2.y - s1.y) * k, w: s1.w, h: s1.h });
  // The halves pass side by side: each shrinks (k) and steps off its path (X to the left / down, Y to the right / up),
  // so both are fully visible at every frame (no frame where one covers the other by more than about 10 percent).
  const bx = at(sw.xAt), by = at(sw.yAt);
  const row = L.layout === 'row', span = row ? s1.h : s1.w, off = sw.side * (span * 0.25 + 3);
  const kT = (b, d) => {
    if (sw.dip < 0.001) return null;
    const cx = b.x + b.w / 2 + (row ? 0 : d), cy = b.y + b.h / 2 + (row ? -d : 0), c0x = b.x + b.w / 2, c0y = b.y + b.h / 2;
    return `translate(${f1(cx)} ${f1(cy)}) scale(${sw.k.toFixed(3)}) translate(${f1(-c0x)} ${f1(-c0y)})`;
  };
  const xT = kT(bx, -off), yT = kT(by, off);
  const xTone = toneVar(o.xTone, ROLE.x), yTone = toneVar(o.yTone, ROLE.y);
  let out = g(`${p}-card`, `<rect x="${f1(o.x)}" y="${f1(o.y)}" width="${f1(o.w)}" height="${f1(L.h)}" rx="14" style="fill:${PAPER};stroke:${INK};stroke-width:2.5"/>`);
  // The if / then words fade while the halves pass (X steps over the gutter), back at rest.
  const wordsOp = sw.side > 0.01 ? ` style="opacity:${(1 - sw.side).toFixed(3)}"` : '';
  out += `<g${wordsOp}>`;
  out += g(`${p}-if`, `<text class="clm-w" x="${f1(L.words[0].x)}" y="${f1(L.words[0].y + size * 0.82)}" style="fill:${MUTED};font-size:${size}px">${esc(o.ifWord ?? 'if')}</text>`
    + `<text class="clm-w" x="${f1(L.words[1].x)}" y="${f1(L.words[1].y + size * 0.82)}" style="fill:${MUTED};font-size:${size}px">${esc(o.thenWord ?? 'then')}</text>`, { dim: o.lit != null });
  out += '</g>';
  out += g(`${p}-x`, halfSvg(o.xText, 'x', bx, size, xTone), { dim: dimOf('x'), transform: xT });
  out += g(`${p}-y`, halfSvg(o.yText, 'y', by, size, yTone), { dim: dimOf('y'), transform: yT });
  const mode = o.arrow ?? 'xy';
  if (mode !== 'none') {
    const A = L.arrowBox, k = sw.arrowK, rev = mode === 'yx';
    let a;
    if (A.dir === 'h') {
      const mid = (A.x1 + A.x2) / 2, half = ((A.x2 - A.x1) / 2) * Math.max(0.15, k);
      a = rev ? arrowSvg(mid + half, A.y, mid - half, A.y, { k, head: mode === 'both' ? 'both' : 'end' }) : arrowSvg(mid - half, A.y, mid + half, A.y, { k, head: mode === 'both' ? 'both' : 'end' });
    } else {
      const mid = (A.y1 + A.y2) / 2, half = ((A.y2 - A.y1) / 2) * Math.max(0.15, k);
      a = rev ? arrowSvg(A.x, mid + half, A.x, mid - half, { k, head: mode === 'both' ? 'both' : 'end' }) : arrowSvg(A.x, mid - half, A.x, mid + half, { k, head: mode === 'both' ? 'both' : 'end' });
    }
    out += g(`${p}-arrow`, a, { dim: o.lit != null && o.lit !== 'arrow' });
  }
  if (L.stampBox) out += g(`${p}-stamp`, stampSvg(o.stamp, L.stamp, L.stampBox.x, L.stampBox.y, o.size ?? 26), { dim: dimOf('stamp') });
  return o.cls ? `<g class="${o.cls}">${out}</g>` : out;
}

// -- Strip (compact one-row statement, phone portrait) --------------------------------------------------------

/** Layout of a strip (see the header). */
export function claimStripSize(o) {
  const W = o.w, pad = 8, gap = 6, size0 = o.size ?? 20, minS = Math.min(o.minSize ?? 18, size0), maxL = o.maxLines ?? 2;
  const words = !!o.words, ifW = words ? claimTextW(o.ifWord ?? 'if', size0 * 0.8) + gap : 0;
  const stampOn = !!o.stamp, sword = o.stampWord ? undefined : '';
  const st = stampOn ? stampSize(o.stamp, o.stampWord ? o.stampText : sword, size0, W * 0.3) : { w: 0, h: 0, lines: [] };
  if (o.layout === 'stack') return stripStackSize(o, { W, pad, gap, size0, minS, maxL, words, ifW, stampOn, st });
  // 'both' (imply each other) needs room for two heads and a visible shaft between them: at least 44 design px.
  const arrW = Math.max((o.arrow ?? 'xy') === 'both' ? 44 : 28, words ? claimTextW(o.thenWord ?? 'then', size0 * 0.7) + 8 : 0);
  const halfW = Math.max(40, (W - 2 * pad - ifW - arrW - 2 * gap - (stampOn ? st.w + gap : 0)) / 2);
  let size = size0, lx, ly;
  for (;;) {
    // 0.6 em is the card's safe estimate; short strip words run about 0.54 em, so wrap against a 1.1x width.
    lx = wrapWords(o.xText, (halfW - 16) * 1.1, size); ly = wrapWords(o.yText, (halfW - 16) * 1.1, size);
    if ((lx.length <= maxL && ly.length <= maxL) || size <= minS) break;
    size -= 1;
  }
  const nL = Math.max(lx.length, ly.length), hh = nL * size * LH + 16;
  const h = Math.max(hh, st.h) + 2 * pad, cy = o.y + h / 2, sy = cy - hh / 2;
  const x1 = o.x + pad + ifW, x2 = x1 + halfW + gap + arrW + gap;
  const slots = [{ x: x1, y: sy, w: halfW, h: hh }, { x: x2, y: sy, w: halfW, h: hh }];
  const arrowBox = { dir: 'h', x1: x1 + halfW + gap, x2: x1 + halfW + gap + arrW, y: cy };
  const stampBox = stampOn ? { x: o.x + W - pad - st.w, y: cy - st.h / 2, w: st.w, h: st.h } : null;
  return { w: W, h, size, slots, arrowBox, stampBox, stamp: st, lines: { x: lx, y: ly }, ifX: o.x + pad, pad, layout: 'row' };
}

/** Stacked strip layout: X over Y, full width, a down arrow between (o.layout 'stack'). */
function stripStackSize(o, { W, pad, gap, size0, minS, maxL, words, ifW, stampOn, st }) {
  const halfW = Math.max(60, W - 2 * pad - ifW - (stampOn ? st.w + gap : 0));
  let size = size0, lx, ly;
  for (;;) {
    lx = wrapWords(o.xText, (halfW - 16) * 1.1, size); ly = wrapWords(o.yText, (halfW - 16) * 1.1, size);
    if ((lx.length <= maxL && ly.length <= maxL) || size <= minS) break;
    size -= 1;
  }
  const hh = Math.max(lx.length, ly.length) * size * LH + 16, arrH = Math.max((o.arrow ?? 'xy') === 'both' ? 44 : 30, size * 1.6);
  const inner = 2 * hh + arrH + 2 * gap, h = Math.max(inner, st.h) + 2 * pad, top = o.y + (h - inner) / 2;
  const x1 = o.x + pad + ifW, y2 = top + hh + gap + arrH + gap;
  const slots = [{ x: x1, y: top, w: halfW, h: hh }, { x: x1, y: y2, w: halfW, h: hh }];
  const ax = x1 + Math.min(28, halfW / 4);
  const arrowBox = { dir: 'v', x: ax, y1: top + hh + gap, y2: y2 - gap, y: top + hh + gap + arrH / 2 };
  const stampBox = stampOn ? { x: o.x + W - pad - st.w, y: o.y + h / 2 - st.h / 2, w: st.w, h: st.h } : null;
  return { w: W, h, size, slots, arrowBox, stampBox, stamp: st, lines: { x: lx, y: ly }, ifX: o.x + pad, pad, layout: 'stack' };
}

/** A compact statement strip (see the header). */
export function claimStripSvg(o) {
  const p = o.prefix ?? 'claim', L = claimStripSize(o), size = L.size, sw = claimSwap(o.swapT ?? 0);
  const dimOf = (part) => o.lit != null && o.lit !== part;
  const [s1, s2] = L.slots, stack = L.layout === 'stack';
  // Row: the halves pass on one line, stepping up / down, each shrinking. Stack: they trade places vertically at
  // full size: X goes down behind (a small step left, 0.94 scale), Y comes straight up in front (clear of the
  // stamp column), so the moving Y stays readable; the if / then words and the down arrow stay put under them.
  const at = (k, d) => ({ x: s1.x + (s2.x - s1.x) * k + (stack ? d : 0), y: s1.y + (s2.y - s1.y) * k + (stack ? 0 : d), w: s1.w, h: s1.h });
  const lift = sw.side * (stack ? Math.min(22, s1.w * 0.07) : s1.h * 0.3 + 3);
  const bx = at(sw.xAt, stack ? -lift : lift), by = at(sw.yAt, stack ? 0 : -lift);
  const kT = (b, back) => {
    if (sw.dip < 0.001 || (stack && !back)) return null;
    const k = stack ? 1 - 0.06 * sw.side : sw.k;
    const c0x = b.x + b.w / 2, c0y = b.y + b.h / 2;
    return `translate(${f1(c0x)} ${f1(c0y)}) scale(${k.toFixed(3)}) translate(${f1(-c0x)} ${f1(-c0y)})`;
  };
  const half = (lines, box, tone) => `<rect x="${f1(box.x)}" y="${f1(box.y)}" width="${f1(box.w)}" height="${f1(box.h)}" rx="9" style="fill:${tintOf(tone)};stroke:${tone};stroke-width:2.5"/>`
    + textLines(lines, box.x + 8, box.y + box.h / 2 - (lines.length * size * LH) / 2 + size * 0.08, size);
  const xTone = toneVar(o.xTone, ROLE.x), yTone = toneVar(o.yTone, ROLE.y);
  let out = g(`${p}-card`, `<rect x="${f1(o.x)}" y="${f1(o.y)}" width="${f1(o.w)}" height="${f1(L.h)}" rx="12" style="fill:${PAPER};stroke:${INK};stroke-width:2"/>`);
  const A = L.arrowBox, mode = o.arrow ?? 'xy';
  if (o.words) {
    const ws = size * 0.8, op = sw.side > 0.01 && !stack ? ` style="opacity:${(1 - sw.side).toFixed(3)}"` : '';
    const ifY = stack ? s1.y + s1.h / 2 : A.y;
    const then = stack
      ? `<text class="clm-w" x="${f1(A.x + 14)}" y="${f1(A.y + size * 0.7 * 0.34)}" style="fill:${MUTED};font-size:${f1(size * 0.7)}px">${esc(o.thenWord ?? 'then')}</text>`
      : `<text class="clm-w" x="${f1((A.x1 + A.x2) / 2)}" y="${f1(A.y - 10)}" text-anchor="middle" style="fill:${MUTED};font-size:${f1(size * 0.7)}px">${esc(o.thenWord ?? 'then')}</text>`;
    out += `<g${op}>` + g(`${p}-if`, `<text class="clm-w" x="${f1(L.ifX)}" y="${f1(ifY + ws * 0.34)}" style="fill:${MUTED};font-size:${f1(ws)}px">${esc(o.ifWord ?? 'if')}</text>`
      + then, { dim: o.lit != null }) + '</g>';
  }
  if (mode !== 'none' && stack) {
    // drawn before the halves: they pass over it; it keeps pointing from the top slot to the bottom one
    const hv = (A.y2 - A.y1) / 2 - 2;
    const opt = { k: 0.8, width: 3.5, head: mode === 'both' ? 'both' : 'end' };
    const a = mode === 'yx' ? arrowSvg(A.x, A.y + hv, A.x, A.y - hv, opt) : arrowSvg(A.x, A.y - hv, A.x, A.y + hv, opt);
    out += g(`${p}-arrow`, a, { dim: o.lit != null && o.lit !== 'arrow' });
  }
  out += g(`${p}-x`, half(L.lines.x, bx, xTone), { dim: dimOf('x'), transform: kT(bx, true) });
  out += g(`${p}-y`, half(L.lines.y, by, yTone), { dim: dimOf('y'), transform: kT(by, false) });
  if (mode !== 'none' && !stack) {
    const k = sw.arrowK, mid = (A.x1 + A.x2) / 2, hw = ((A.x2 - A.x1) / 2 - 3) * Math.max(0.15, k), ay = A.y + (o.words ? 6 : 0);
    const opt = { k: k * 0.8, width: 3.5, head: mode === 'both' ? 'both' : 'end' };
    const a = mode === 'yx' ? arrowSvg(mid + hw, ay, mid - hw, ay, opt) : arrowSvg(mid - hw, ay, mid + hw, ay, opt);
    out += g(`${p}-arrow`, a, { dim: o.lit != null && o.lit !== 'arrow' });
  }
  if (L.stampBox) out += g(`${p}-stamp`, stampSvg(o.stamp, L.stamp, L.stampBox.x, L.stampBox.y, size), { dim: dimOf('stamp') });
  return o.cls ? `<g class="${o.cls}">${out}</g>` : out;
}

// -- Pin ---------------------------------------------------------------------------------------------------

/** The content box of a pin tag (stage coords). */
export function claimPinBox(o) {
  const size = o.size ?? 26, lab = o.label === '' ? 0 : size * LH + 8;
  return { x: o.x + 10, y: o.y + 20, w: o.w - 20, h: o.h - 28 - lab };
}

/** A paper tag pinned at its top holding inner svg, the label under it (see the header). */
export function claimPinSvg(o) {
  const p = o.prefix ?? 'pin', size = o.size ?? 26, u = clamp01(o.dropT ?? 1), c = toneVar(o.tone, BAD);
  // Fall 30 px with a small overshoot (easeOutBack), fade in over the first fifth.
  const s = 1.7, v = u - 1, back = 1 + (s + 1) * v * v * v + s * v * v, dy = -30 * (1 - back), alpha = Math.min(1, u * 5);
  const B = claimPinBox(o), label = o.label ?? 'counterexample';
  let tag = `<rect x="${f1(o.x)}" y="${f1(o.y)}" width="${f1(o.w)}" height="${f1(o.h)}" rx="12" style="fill:${PAPER};stroke:${INK};stroke-width:2.5"/>`
    + `<g transform="translate(${f1(B.x)} ${f1(B.y)})">${o.inner ?? ''}</g>`;
  if (label) tag += g(`${p}-label`, `<text class="clm-w" x="${f1(o.x + o.w / 2)}" y="${f1(o.y + o.h - 12)}" text-anchor="middle" style="fill:${c};font-size:${size}px">${esc(label)}</text>`);
  const hx = o.x + o.w / 2, hy = o.y + 2;
  const pin = `<path d="M${f1(hx)} ${f1(hy)}L${f1(hx)} ${f1(hy + 16)}" style="fill:none;stroke:${INK};stroke-width:3;stroke-linecap:round"/>`
    + `<circle cx="${f1(hx)}" cy="${f1(hy - 6)}" r="11" style="fill:${c};stroke:${INK};stroke-width:2.5"/>`
    + `<circle cx="${f1(hx - 3.5)}" cy="${f1(hy - 9.5)}" r="3" style="fill:${tintOf(c, 30)}"/>`;
  return `<g data-narr="${esc(p)}-pin" transform="translate(0 ${f1(dy)})" style="opacity:${alpha.toFixed(3)}">${tag}${pin}</g>`;
}

// -- Chain -------------------------------------------------------------------------------------------------

/** Layout of a chain (see the header). */
export function claimChainSize(o) {
  const size = o.size ?? 26, pad = 12, linkH = Math.max(size * LH, 40) + 26;
  const cards = [], links = [];
  let yy = o.y;
  o.cards.forEach((c, i) => {
    const n = wrapWords(c.text, o.w - 2 * pad - 8, size).length, h = n * size * LH + 2 * pad;
    cards.push({ x: o.x, y: yy, w: o.w, h });
    yy += h;
    if (i < o.cards.length - 1) { links.push({ x: o.x, y: yy, h: linkH }); yy += linkH; }
  });
  return { h: yy - o.y, cards, links };
}

/** Vertical cards joined by "which implies" arrows (see the header). */
export function claimChainSvg(o) {
  const p = o.prefix ?? 'chain', size = o.size ?? 26, L = claimChainSize(o);
  const keep = o.lit == null ? null : [].concat(o.lit);
  let out = '';
  o.cards.forEach((c, i) => {
    const b = L.cards[i], tone = ROLE[c.tint ?? 'plain'] ?? MUTED;
    const fillC = c.tint === 'plain' || !c.tint ? PAPER : tintOf(tone);
    const lines = wrapWords(c.text, b.w - 32, size);
    out += g(`${p}-card-${i}`, `<rect x="${f1(b.x)}" y="${f1(b.y)}" width="${f1(b.w)}" height="${f1(b.h)}" rx="12" style="fill:${fillC};stroke:${c.tint && c.tint !== 'plain' ? tone : INK};stroke-width:3"/>`
      + textLines(lines, b.x + 16, b.y + 12, size), { dim: keep != null && !keep.includes(i) });
  });
  L.links.forEach((k, i) => {
    const st = (o.links ?? [])[i] ?? 'lit', ax = k.x + 34, y1 = k.y + 8, y2 = k.y + k.h - 8;
    const up = st === 'up', q = st === '?';
    let a = up ? arrowSvg(ax, y2, ax, y1) : arrowSvg(ax, y1, ax, y2, { dash: q ? '8 8' : null, tone: q ? MUTED : INK });
    const word = q ? `${o.linkWord ?? 'which implies'} ?` : (o.linkWord ?? 'which implies');
    a += `<text class="clm-w" x="${f1(ax + 26)}" y="${f1(k.y + k.h / 2 + size * 0.36)}" style="fill:${q ? MUTED : INK};font-size:${size}px">${esc(word)}</text>`;
    out += g(`${p}-link-${i}`, a, { dim: st === 'off' });
  });
  return out;
}

// -- Pair --------------------------------------------------------------------------------------------------

function pairGeom(o) {
  const size = o.size ?? 26, side = !!o.labelsLeft, labW = side ? Math.max(...(o.labels ?? ['proposition', 'converse']).map((l) => claimTextW(l, size))) + 16 : 0;
  const bothW = o.both ? 56 : 0, cw = o.w - labW - bothW, labH = side ? 0 : size * 0.5, gap = o.both ? 34 : size * 0.5 + 12;
  const base = { xText: o.prop.xText, yText: o.prop.yText, w: cw, size, layout: o.layout };
  const A = claimCardSize({ ...base, x: o.x + labW, y: o.y + labH, stamp: o.prop.stamp, stampText: o.prop.stampText });
  const yB = o.y + labH + A.h + gap;
  const Bc = claimCardSize({ ...base, x: o.x + labW, y: yB, stamp: o.conv?.stamp, stampText: o.conv?.stampText, swapT: 1 });
  return { size, side, labW, labH, cw, base, A, Bc, yA: o.y + labH, yB, h: yB + Bc.h - o.y };
}

export function claimPairSize(o) {
  const G = pairGeom(o);
  return { h: G.h, prop: { x: o.x + G.labW, y: G.yA, w: G.cw, h: G.A.h }, conv: { x: o.x + G.labW, y: G.yB, w: G.cw, h: G.Bc.h } };
}

/** A proposition card over its converse (see the header). */
export function claimPairSvg(o) {
  const p = o.prefix ?? 'pair', G = pairGeom(o), labels = o.labels ?? ['proposition', 'converse'];
  const dimP = o.lit != null && o.lit !== 'prop', dimC = o.lit != null && o.lit !== 'conv';
  let out = claimCardSvg({ ...G.base, x: o.x + G.labW, y: G.yA, stamp: o.prop.stamp, stampText: o.prop.stampText, arrow: 'xy', prefix: `${p}-prop`, lit: dimP ? 'none' : null });
  out += claimCardSvg({ ...G.base, x: o.x + G.labW, y: G.yB, stamp: o.conv?.stamp, stampText: o.conv?.stampText, swapT: 1, arrow: 'xy', prefix: `${p}-conv`, lit: dimC ? 'none' : null });
  const lab = (txt, x, y, id) => g(id, `<text class="clm-w" x="${f1(x)}" y="${f1(y)}" style="fill:${MUTED};font-size:${G.size}px">${esc(txt)}</text>`);
  if (G.side) {
    out += lab(labels[0], o.x, G.yA + G.A.h / 2 + G.size * 0.36, `${p}-label-prop`);
    out += lab(labels[1], o.x, G.yB + G.Bc.h / 2 + G.size * 0.36, `${p}-label-conv`);
  } else {
    // Legend style: on the card's top border, right end, haloed by the paper.
    const leg = (txt, y, id) => g(id, `<text class="clm-w" x="${f1(o.x + G.cw - 24)}" y="${f1(y + G.size * 0.36)}" text-anchor="end" style="fill:${MUTED};font-size:${G.size}px;paint-order:stroke;stroke:${PAPER};stroke-width:10px;stroke-linejoin:round">${esc(txt)}</text>`);
    out += leg(labels[0], G.yA, `${p}-label-prop`);
    out += leg(labels[1], G.yB, `${p}-label-conv`);
  }
  if (o.both) {
    const ax = o.x + o.w - 24, y1 = G.yA + G.A.h * 0.5, y2 = G.yB + G.Bc.h * 0.5;
    let b = arrowSvg(ax, y1 + 4, ax, y2 - 4, { head: 'both', tone: GOOD, width: 4.5 });
    const word = o.bothWord ?? 'imply each other', ty = G.yA + G.A.h + 15 + G.size * 0.36;
    b += `<text class="clm-w" x="${f1(ax - 14)}" y="${f1(ty)}" text-anchor="end" style="fill:${GOOD};font-size:${G.size}px;paint-order:stroke;stroke:${PAPER};stroke-width:6px">${esc(word)}</text>`;
    out += g(`${p}-both`, b);
  }
  return out;
}
