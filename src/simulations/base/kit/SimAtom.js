// SimAtom.js - atoms, nuclei, ions and bonds, drawn from data (canvas, SimScene).
//
// One material for every particle in the kit, so an atom in one lesson and a nucleus in the next
// read as the same object under the same light (key light top left). A scene says WHAT is there
// (11 protons, shells 2,8,1, a Cl- of radius 12); this file decides how it looks. A later look
// change is then a kit edit only.
//
//   drawAtom(ctx, c, x, y, { p, n, shells: [2, 8, 1], radius: 150, focusShell: 'outer' });
//   drawNucleus(ctx, c, x, y, { p: 2, n: 2, r: 30 });
//   drawIon(ctx, c, x, y, { sym: 'Na', charge: 1, r: 40 });
//   drawMolecule(ctx, c, x, y, { ...MOLECULES.H2O, r: 90 });
//   drawSharedPair(ctx, c, x0, y0, x1, y1, { pull: 1 });
//
// The parts: drawBall (the material under everything), drawElectron, drawNucleon, drawCharge,
// drawSeat, nucleusLayout, drawNucleus, drawShell, shellPoints, atomLayout, drawAtom, drawIon,
// drawBond, drawSharedPair, MOLECULES, atomTone, drawMolecule, drawFocus, drawDepthField,
// drawLewisStruct, alphaScatterPath, drawAlphaScatter, nuclideLedgerSpec, drawNuclideLedger,
// BOHR_LEVELS, BALMER_JUMPS, wavelengthColor, drawPhotonWave, drawBohrOrbits, drawBohrLadder.
//
// Sizes: every part reads at a hero size and a small one, and simplifies below it: an atom under
// SMALL_ATOM px has a solid nucleus, no shell band and evenly spread electrons; an ion under
// ION_TEXT_R px loses its symbol and keeps a bold sign; no text is ever drawn under 14 px.
// Geometry: atomLayout and nucleusLayout are pure. drawAtom returns the same record in stage px,
// so a scene can aim a leader or a tap at a shell or an electron.
// Colours: palette keys only, one colour for one kind of particle everywhere: proton and cation
// warm, neutron neutral, electron and anion cool. No faces, ever (card rule 8).
// Motion: drawing is pure, so `phase` is the scene's job. Reduced motion: pass a fixed phase.
// Look: the rim and highlight weights come from the LookProfile (rim, gloss); a look with gloss 0
// (plain) has no highlight and no glow, and marks a focus with a clean ring. Profile: lite is flat
// with one shade; rich adds bounce light along the shaded edge and a slow drift in the depth field.

import { alpha, mix, lighten, darken, luma, contrast, font, inkOn, mulberry32, rr, ellipse, pill, paperKind, frameOf, drawBackdrop, blitLayer, profileOf, vectorArrow, clamp01, inOutSine } from './SimLook.js';
import { lookOf } from './lookProfile.js';
import { reducedMotion } from './SimAnim.js';

const TAU = Math.PI * 2;
const LIGHT = Math.PI / 4;      // the side away from the key light (canvas y runs down)
const MIN_TEXT = 14;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const isDay = (c) => luma(c.bgDeep) > 0.5;

export const SMALL_ATOM = 72;   // px: drawAtom simplifies under this radius
export const ION_TEXT_R = 16;   // px: drawIon drops its symbol under this radius
const PACK_MAX = 48;            // nucleons: above this a nucleus is one ball
const PACK_MIN_BALL = 3.2;      // px: a packed nucleon smaller than this reads as noise

/** The particle tones. Falls back through the series for a scene with its own short COLOR_MAP. */
function tones(c) {
  return {
    proton: c.proton ?? c.s6, neutron: c.neutron ?? c.labelMuted, electron: c.electron ?? c.accent,
    cation: c.cation ?? c.s8, anion: c.anion ?? c.s1,
  };
}

const glows = () => lookOf().gloss > 0;
const ground = (c) => c.bgSurface;
const faded = (c, col, dim) => (dim ? mix(col, ground(c), clamp(dim, 0, 0.92)) : col);
const rimTone = (c, col) => (isDay(c) ? darken(col, 0.3) : lighten(col, 0.18));
const rimWidth = (r) => Math.max(1.25, clamp(r * 0.09, 1.5, 3.5) * lookOf().rim);

/**
 * What the beat is about: a halo at night, a tinted shadow and a gold edge by day, a clean ring in a
 * look with no glow. k: strength 0..1. Draw it before the thing it surrounds.
 */
export function drawFocus(ctx, c, x, y, r, k = 1) {
  if (k <= 0) return;
  ctx.save();
  if (!glows()) {
    if (r >= 14) {                                          // a bead needs no ring of its own
      ctx.strokeStyle = alpha(c.accent, k);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, r + 4, 0, TAU); ctx.stroke();
    }
    ctx.restore();
    return;
  }
  const day = isDay(c), col = day ? c.gold : (c.glow ?? c.accent), R = r * 1.5 + 10;
  const g = ctx.createRadialGradient(x, y, r * 0.8, x, y, R);
  g.addColorStop(0, alpha(col, (day ? 0.34 : 0.5) * k));
  g.addColorStop(1, alpha(col, 0));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, R, 0, TAU); ctx.fill();
  if (day && r >= 14) {                                     // a small bead is tint enough
    ctx.strokeStyle = alpha(c.gold, 0.9 * k);
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(x, y, r + 3, 0, TAU); ctx.stroke();
  }
  ctx.restore();
}

/** Centred display text, leaving the context as it found it. */
function write(ctx, c, text, x, y, size, col) {
  ctx.save();
  ctx.font = font(c, 700, size, true);
  ctx.fillStyle = col;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + size * 0.04);
  ctx.restore();
}

/** The body minus the same disc moved toward the light: the crescent on the far side. */
function crescent(ctx, x, y, r, k) {
  const d = r * k, h = Math.acos(k / 2);
  const ox = x - Math.cos(LIGHT) * d, oy = y - Math.sin(LIGHT) * d;
  ctx.beginPath();
  ctx.arc(x, y, r, LIGHT - (Math.PI - h), LIGHT + (Math.PI - h));
  ctx.arc(ox, oy, r, LIGHT + h, LIGHT - h, true);
  ctx.closePath();
}

// Letters on a ball. inkOn leans dark near a tie, which leaves a saturated red ball with a dark
// O that reads as a ring; on a ball the lighter ink wins whenever it is legible.
function ballInk(c, bg) {
  const light = luma(c.label) > luma(c.bgDeep) ? c.label : c.bgDeep;
  return contrast(bg, light) >= 2.6 ? light : inkOn(c, bg);
}

/**
 * The one material: flat fill, one cushion crescent, one highlight, one rim. Everything round in
 * this file is this. o: { dim (0..1, toward the ground), focus (0..1), shade = 0.18, rimDark, profile }
 */
export function drawBall(ctx, c, x, y, r, col, o = {}) {
  if (!(r > 0.4)) return;
  if (o.focus) drawFocus(ctx, c, x, y, r, o.focus);
  const L = lookOf();
  const fill = faded(c, col, o.dim);
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = fill;
  ctx.fill();
  if (r >= 2.5) {
    crescent(ctx, x, y, r, 0.34);
    ctx.fillStyle = darken(fill, o.shade ?? 0.18);
    ctx.fill();
  }
  if (r >= 9 && profileOf(o) === 'rich') {                  // bounce light inside the shaded edge
    ctx.save();
    ctx.strokeStyle = alpha(lighten(fill, 0.3), 0.4);
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y, r * 0.8, LIGHT - 0.6, LIGHT + 0.6); ctx.stroke();
    ctx.restore();
  }
  if (r >= 3.5 && L.gloss > 0) {
    ellipse(ctx, x - r * 0.36, y - r * 0.4, r * 0.28, r * 0.17, -LIGHT);
    ctx.fillStyle = alpha(lighten(fill, 0.55), Math.min(1, 0.95 * L.gloss));
    ctx.fill();
  }
  const w = rimWidth(r);
  ctx.beginPath(); ctx.arc(x, y, Math.max(0, r - w / 2), 0, TAU);
  ctx.strokeStyle = o.rimDark ? darken(fill, 0.3) : rimTone(c, fill);
  ctx.lineWidth = w;
  ctx.stroke();
}

/** A small bright bead. o: { dim, focus, profile }. Under 3 px it is a plain dot with a rim. */
export function drawElectron(ctx, c, x, y, r, o = {}) {
  drawBall(ctx, c, x, y, r, tones(c).electron, o);
}

/**
 * An empty place for an electron: a hollow ring. A seat is not a particle, so it has no shade.
 * o: { dim, focus }
 */
export function drawSeat(ctx, c, x, y, r, o = {}) {
  if (o.focus) drawFocus(ctx, c, x, y, r, o.focus);
  ctx.beginPath(); ctx.arc(x, y, Math.max(0, r - 1.25), 0, TAU);
  ctx.fillStyle = ground(c);
  ctx.fill();
  ctx.strokeStyle = faded(c, tones(c).electron, o.dim);
  ctx.lineWidth = 2.5;
  ctx.stroke();
}

/**
 * A plus or minus of rounded bars, centred at (x, y), s across; text would fail at this size.
 * sign: +1 or -1, col: its ink.
 */
export function drawCharge(ctx, c, x, y, s, sign, col) {
  const t = Math.max(2, s * 0.26);
  ctx.fillStyle = col;
  rr(ctx, x - s / 2, y - t / 2, s, t, t / 2);
  ctx.fill();
  if (sign > 0) {
    rr(ctx, x - t / 2, y - s / 2, t, s, t / 2);
    ctx.fill();
  }
}

/** A chunky proton (warm, a plus mark from r 4.5) or neutron (neutral, plain). kind: 'proton' | 'neutron'. */
export function drawNucleon(ctx, c, x, y, r, kind = 'proton', o = {}) {
  const proton = kind === 'proton';
  const col = proton ? tones(c).proton : tones(c).neutron;
  drawBall(ctx, c, x, y, r, col, o);
  if (proton && r >= 4.5) drawCharge(ctx, c, x, y, r * 0.95, 1, inkOn(c, faded(c, col, o.dim)));
}

// Unit packings, kept per (p, n, seed): the same nucleus is the same picture on every frame.
const PACKS = new Map();

function unitPack(p, n, seed) {
  const key = `${p}|${n}|${seed}`;
  let pk = PACKS.get(key);
  if (pk) return pk;
  const N = p + n, rnd = mulberry32(seed + p * 131 + n * 17);
  const pts = [];
  let b = 1;
  if (N > 1 && N <= 7) {                                    // a ring, with a middle ball from six up
    const mid = N >= 6 ? 1 : 0, m = N - mid;
    const s = 1.15 * Math.sin(Math.PI / m);
    b = s / (1 + s);
    const a0 = rnd() * TAU;
    for (let i = 0; i < m; i++) {
      const a = a0 + (i * TAU) / m;
      pts.push({ x: Math.cos(a) * (1 - b), y: Math.sin(a) * (1 - b) });
    }
    if (mid) pts.push({ x: 0, y: 0 });
  } else if (N > 7) {                                       // a sunflower: even, round, never random-looking
    b = 1 / (0.65 + 0.95 * Math.sqrt(N));
    const a0 = rnd() * TAU, golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const rho = Math.sqrt((N - i - 0.5) / N) * (1 - b), a = a0 + i * golden;
      pts.push({ x: Math.cos(a) * rho, y: Math.sin(a) * rho });
    }
  } else pts.push({ x: 0, y: 0 });
  // Protons and neutrons mixed evenly: each ball takes the kind its placed neighbours have least of,
  // the seed breaking ties. Worked out once per nucleus, so the same picture every frame.
  const left = { proton: p, neutron: n };
  const near = (b * 3) ** 2;
  const pack = [];
  for (const q of pts) {
    let bias = 0;
    for (const m of pack) if ((m.x - q.x) ** 2 + (m.y - q.y) ** 2 < near) bias += m.kind === 'proton' ? 1 : -1;
    const lean = bias + (rnd() - 0.5) * 0.9 + (left.neutron - left.proton) * 0.25;
    const kind = !left.neutron ? 'proton' : !left.proton ? 'neutron' : lean > 0 ? 'neutron' : 'proton';
    left[kind] -= 1;
    pack.push({ ...q, kind, sh: Math.max(0, (q.x + q.y) * 0.1) });
  }
  pk = { b, pack };
  if (PACKS.size > 300) PACKS.clear();
  PACKS.set(key, pk);
  return pk;
}

/**
 * The packed nucleus as data, r the cluster's radius: { solid, r, b (ball radius), balls: [{ x, y,
 * kind }] } with balls in draw order, the centre last. solid: too many or too small to pack.
 * Stable: the same p, n and seed give the same layout. o: { solid, seed }
 */
export function nucleusLayout(p, n, r, o = {}) {
  const N = p + n;
  const { b, pack } = unitPack(p, n, o.seed ?? 1);
  const solid = !!o.solid || N > PACK_MAX || b * r < PACK_MIN_BALL;
  return { solid, r, b: b * r, balls: solid ? [] : pack.map((q) => ({ x: q.x * r, y: q.y * r, kind: q.kind })) };
}

/**
 * A nucleus: a packed cluster of nucleons, or one large ball above the size threshold or with
 * o.solid. A solid one carries o.label (default +p) when 14 px text fits inside it.
 * o: { p, n, r, solid, label, seed, dim, focus, profile }. Returns its radius.
 */
export function drawNucleus(ctx, c, x, y, o = {}) {
  const p = o.p ?? 1, n = o.n ?? 0, r = o.r ?? 30;
  const lay = nucleusLayout(p, n, r, o);
  if (lay.solid) {
    const col = tones(c).proton;
    drawBall(ctx, c, x, y, r, col, o);
    const label = o.label ?? `+${p}`;
    const size = Math.max(MIN_TEXT, Math.round(r * 0.78));
    ctx.save();
    ctx.font = font(c, 700, size, true);
    const fits = label && ctx.measureText(label).width <= r * 1.7;
    ctx.restore();
    if (fits) write(ctx, c, label, x, y, size, ballInk(c, faded(c, col, o.dim)));
    return r;
  }
  if (o.focus) drawFocus(ctx, c, x, y, r, o.focus);
  const { pack } = unitPack(p, n, o.seed ?? 1);
  // One ball's rim is the shadow on the next: a dark rim packs tighter than a lit one.
  const b = lay.b;
  for (const q of pack) {
    drawNucleon(ctx, c, x + q.x * r, y + q.y * r, b, q.kind, { dim: o.dim, rimDark: true, shade: 0.18 + q.sh, profile: o.profile });
  }
  return r;
}

/**
 * A shell: a soft ring with a fill band. o: { active, dim, band (px, 0 for none), line, fill (share: a flat disc inside it, for mass) }.
 * active lifts the band to the electron tone and adds the focus light.
 */
export function drawShell(ctx, c, x, y, radius, o = {}) {
  if (radius <= 0) return;
  const day = isDay(c);
  const band = o.band ?? radius * 0.14 + 4;
  const line = o.line ?? clamp(radius * 0.024, 2.5, 4.5);
  const e = tones(c).electron;
  const base = mix(mix(c.label, e, 0.22), ground(c), day ? 0.55 : 0.42);
  const tone = faded(c, o.active ? mix(base, e, 0.8) : base, o.dim);
  const soft = glows();
  const keep = 1 - (o.dim ?? 0) * 0.7;
  const arc = (r, w, col) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
  };
  if (o.fill && soft) {
    ctx.beginPath(); ctx.arc(x, y, radius, 0, TAU);
    ctx.fillStyle = alpha(base, o.fill * keep);
    ctx.fill();
  }
  if (o.active && soft && band > 0) {
    if (day) arc(radius + band / 2 + 1, 2.5, alpha(c.gold, 0.85));
    else arc(radius, band * 1.7, alpha(c.glow ?? c.accent, 0.1));
  }
  if (band > 0 && soft) arc(radius, band, alpha(o.active ? e : base, (o.active ? 0.2 : 0.15) * keep));
  if (soft) arc(radius, line + 2, alpha(darken(tone, 0.3), 0.35));
  arc(radius, line, tone);
}

/**
 * Where count electrons sit on a shell, as offsets from the centre: [{ x, y, a }], the first at the
 * top. One to four spread evenly; five to eight take the four sides and then pair up, as an octet is
 * drawn; above eight they spread evenly. phase turns them all.
 * o: { even (no pairing), er (electron radius, sets the pair gap), capacity (also return the empty
 * places, marked empty: true, filling side by side so a lone electron sits beside its seat) }
 */
export function shellPoints(radius, count, phase = 0, o = {}) {
  const a0 = -Math.PI / 2 + phase;
  const gap = (Math.max(3, o.er ?? radius * 0.05) * 2.7) / Math.max(1, radius);
  const at = (a, empty) => ({ x: Math.cos(a) * radius, y: Math.sin(a) * radius, a, ...(empty ? { empty } : null) });
  const cap = o.capacity;
  if (cap === 8 && !o.even) {
    const out = [];
    for (let i = 0; i < 8; i++) {
      const side = i % 4, second = i >= 4;
      out.push(at(a0 + (side * Math.PI) / 2 + (second ? gap / 2 : -gap / 2), i >= count));
    }
    return out;
  }
  const total = cap ?? count;
  if (o.even || total <= 4 || total > 8) {
    const out = [];
    for (let i = 0; i < total; i++) out.push(at(a0 + (i * TAU) / Math.max(1, total), i >= count));
    return out;
  }
  const out = [];
  const pairs = total - 4;
  for (let s = 0; s < 4; s++) {
    const a = a0 + (s * Math.PI) / 2;
    if (s < pairs) out.push(at(a - gap / 2), at(a + gap / 2));
    else out.push(at(a));
  }
  return out;
}

const outerIndex = (o) => (o.focusShell === 'outer' || (o.dimInner && o.focusShell == null)
  ? (o.shells?.length ?? 1) - 1 : o.focusShell ?? -1);

/**
 * The atom as data, no drawing, offsets from its centre: { radius, small, nr, er, focus,
 * shells: [{ r, pts: [{ x, y, a, empty? }] }] }. Takes drawAtom's options.
 */
export function atomLayout(o = {}) {
  const radius = o.radius ?? 150;
  const small = radius < SMALL_ATOM;
  const list = o.shells ?? [];
  const nr = o.nucleusR ?? radius * 0.3;
  const er = o.er ?? Math.max(3.2, radius * 0.058);
  const k = list.length;
  const r1 = radius - er;
  const r0 = Math.min(r1, nr + er * 2.3);
  const shells = list.map((count, i) => {
    const r = k > 1 ? r0 + ((r1 - r0) * i) / (k - 1) : r1;
    const phase = (o.phase ?? 0) / (i + 1) + i * 0.42;      // inner shells turn faster, and do not line up
    const capacity = o.seats?.[i];
    return { r, pts: shellPoints(r, count, phase, { er, even: small, capacity }) };
  });
  return { radius, small, nr, er, focus: outerIndex(o), shells };
}

/**
 * The Bohr atom, radius px to the outer electrons.
 * o: { sym, z, p, n, shells: [2, 8, 1], radius, phase, focusShell (index or 'outer'), dimInner,
 *      seats (capacity per shell: shows empty places), label (a chip under the atom), solid,
 *      nucleusR, er, seed, dim, profile }
 * p defaults to z, then to the electron count; n to p. Under SMALL_ATOM the nucleus is one ball
 * carrying sym, the rings lose their band and the electrons spread evenly.
 * Returns atomLayout's record with x, y and every point in stage px.
 */
export function drawAtom(ctx, c, x, y, o = {}) {
  const lay = atomLayout(o);
  const { small, nr, er, focus } = lay;
  const p = o.p ?? o.z ?? (o.shells ?? []).reduce((a, b) => a + b, 0), n = o.n ?? p;
  const inner = (i) => (o.dimInner && focus >= 0 && i < focus ? 0.45 : 0) || o.dim || 0;
  const nDim = o.dimInner ? 0.35 : o.dim;
  const hero = focus >= 0 && !small;
  for (let i = lay.shells.length - 1; i >= 0; i--) {
    drawShell(ctx, c, x, y, lay.shells[i].r, { active: i === focus, dim: inner(i), band: small ? 0 : undefined, line: small ? 2 : undefined, fill: small ? 0 : 0.08 });
  }
  drawNucleus(ctx, c, x, y, { p, n, r: nr, solid: o.solid ?? small, label: o.sym ?? null, seed: o.seed, dim: nDim, profile: o.profile });
  lay.shells.forEach((s, i) => {
    for (const q of s.pts) {
      q.x += x; q.y += y;
      if (q.empty) drawSeat(ctx, c, q.x, q.y, er, { dim: inner(i), focus: i === focus && glows() ? 0.7 : 0 });
      else drawElectron(ctx, c, q.x, q.y, er, { dim: inner(i), focus: i === focus && hero ? 0.8 : 0, profile: o.profile });
    }
  });
  if (o.label) pill(ctx, c, o.label, x, y + lay.radius + 24, { bg: c.raised, ink: c.label, size: 15 });
  lay.x = x; lay.y = y;
  return lay;
}

/**
 * An ion: a chunky ball, warm for a cation and cool for an anion, with its charge. From ION_TEXT_R up
 * it carries sym and a charge badge; under it a bold sign in the middle, which is what reads in a
 * big lattice. o: { sym, charge, r, dim, focus, profile }
 */
export function drawIon(ctx, c, x, y, o = {}) {
  const r = o.r ?? 24, q = o.charge ?? 0;
  const col = q > 0 ? tones(c).cation : q < 0 ? tones(c).anion : tones(c).neutron;
  const ink = ballInk(c, faded(c, col, o.dim));
  drawBall(ctx, c, x, y, r, col, o);
  const mag = Math.abs(q);
  if (r < ION_TEXT_R || !o.sym) {
    if (!q) return;
    if (mag > 1 && r >= 11) {
      write(ctx, c, String(mag), x - 5, y, MIN_TEXT, ink);
      drawCharge(ctx, c, x + 6, y, 9, Math.sign(q), ink);
    } else drawCharge(ctx, c, x, y, r * 1.05, Math.sign(q), ink);
    return;
  }
  const size = Math.max(MIN_TEXT, Math.round(r * 0.74));
  write(ctx, c, o.sym, x, y, size, ink);
  if (!q) return;
  // The badge: flat and rimmed, sized to the ion, up and right where it never covers the symbol.
  const br = Math.max(8.5, r * 0.34), bx = x + r * 0.74, by = y - r * 0.74;
  const two = mag > 1 && br >= 11;
  const w = two ? br * 2 + br * 1.1 : br * 2;
  const bg = faded(c, c.bgSurface, o.dim), mark = faded(c, isDay(c) ? darken(col, 0.1) : col, o.dim);
  rr(ctx, bx - w / 2, by - br, w, br * 2, br);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.strokeStyle = mark;
  ctx.lineWidth = Math.max(1.5, 2.5 * lookOf().rim);
  ctx.stroke();
  if (two) {
    write(ctx, c, String(mag), bx - br * 0.42, by, Math.max(MIN_TEXT, Math.round(br * 1.25)), mark);
    drawCharge(ctx, c, bx + br * 0.62, by, br * 0.95, Math.sign(q), mark);
  } else drawCharge(ctx, c, bx, by, br * 1.15, Math.sign(q), mark);
}

/** Run fn in the bond's own frame: x along it from 0 to its length, y across it, centre 0. */
function bondFrame(ctx, x0, y0, x1, y1, fn) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 1) return;
  ctx.save();
  ctx.translate(x0, y0);
  ctx.rotate(Math.atan2(y1 - y0, x1 - x0));
  fn(len);
  ctx.restore();
}

/**
 * A stick between two atoms, (x0, y0) to (x1, y1): chunky, rounded, lit along its top. Order 2 or 3
 * draws that many sticks side by side. o: { order = 1, w, dim }
 */
export function drawBond(ctx, c, x0, y0, x1, y1, o = {}) {
  const order = clamp(o.order ?? 1, 1, 3), w = o.w ?? 9;
  const sw = order === 1 ? w : w * 0.7, step = sw * 1.5;
  const body = faded(c, mix(c.label, ground(c), 0.42), o.dim);
  const L = lookOf();
  bondFrame(ctx, x0, y0, x1, y1, (len) => {
    for (let i = 0; i < order; i++) {
      const yy = (i - (order - 1) / 2) * step - sw / 2;
      rr(ctx, 0, yy, len, sw, sw / 2);
      ctx.fillStyle = body;
      ctx.fill();
      ctx.strokeStyle = rimTone(c, body);
      ctx.lineWidth = Math.max(1.25, 2 * L.rim);
      ctx.stroke();
      if (L.gloss > 0 && sw >= 6) {
        rr(ctx, 3, yy + sw * 0.2, len - 6, Math.max(1.5, sw * 0.18), 1);
        ctx.fillStyle = alpha(lighten(body, 0.55), 0.6 * L.gloss);
        ctx.fill();
      }
    }
  });
}

/**
 * A covalent bond shown as what it is: the shared electrons sit BETWEEN the two nuclei and attract
 * both, at once. (x0, y0) and (x1, y1) are the nuclei. The electrons lie across the bond at its
 * middle in a soft shared cloud; order 2 draws a second pair beside the first.
 * o: { order = 1, r (electron radius), at = 0.5, pull (0..1: a chevron toward each nucleus), dim, focus, profile }
 * Returns the pair's centre { x, y }.
 */
export function drawSharedPair(ctx, c, x0, y0, x1, y1, o = {}) {
  const order = clamp(o.order ?? 1, 1, 3), r = o.r ?? 7, at = clamp(o.at ?? 0.5, 0.1, 0.9);
  const e = tones(c).electron;
  const mx = x0 + (x1 - x0) * at, my = y0 + (y1 - y0) * at;
  bondFrame(ctx, x0, y0, x1, y1, (len) => {
    const cx = len * at;
    if (glows()) {
      ellipse(ctx, cx, 0, Math.min(len * 0.36, r * (3.2 + order * 1.1)), r * 2.5, 0);
      ctx.fillStyle = alpha(e, (isDay(c) ? 0.16 : 0.2) * (1 - (o.dim ?? 0)));
      ctx.fill();
    }
    if (o.pull > 0) {
      const col = alpha(faded(c, e, o.dim), o.pull);
      const h = r * 1.15, d = r * (2.4 + order * 1.2);
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(2.5, r * 0.5);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const s of [-1, 1]) {
        const tip = cx + s * (d + h);
        ctx.beginPath();
        ctx.moveTo(tip - s * h, -h);
        ctx.lineTo(tip, 0);
        ctx.lineTo(tip - s * h, h);
        ctx.stroke();
      }
    }
  });
  // In stage px, so each bead keeps its light from the top left whatever the bond's angle.
  const len = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / len, uy = (y1 - y0) / len;
  for (let i = 0; i < order; i++) {
    const d = (i - (order - 1) / 2) * r * 2.5;
    for (const s of [-1, 1]) {
      drawElectron(ctx, c, mx + ux * d - uy * s * r * 1.08, my + uy * d + ux * s * r * 1.08, r, { dim: o.dim, focus: o.focus, profile: o.profile });
    }
  }
  return { x: mx, y: my };
}

// Ball-and-stick molecules, in units where a carbon has radius 0.85. Bonds are [i, j, order].
const SUGAR = (() => {
  const atoms = [], bonds = [];
  const ring = 6;
  for (let i = 0; i < ring; i++) {
    const a = -Math.PI / 2 + (i * TAU) / ring;
    atoms.push({ sym: i === 1 ? 'O' : 'C', x: Math.cos(a) * 2.5, y: Math.sin(a) * 2.5 });
  }
  for (let i = 0; i < ring; i++) bonds.push([i, (i + 1) % ring, 1]);
  for (let i = 0; i < ring; i++) {                          // an OH on each carbon, one CH2OH: schematic
    if (i === 1) continue;
    const a = -Math.PI / 2 + (i * TAU) / ring;
    const out = (d, t = 0) => ({ x: Math.cos(a + t) * d, y: Math.sin(a + t) * d });
    if (i === 0) {
      const ci = atoms.push({ sym: 'C', ...out(4.5) }) - 1;
      const oi = atoms.push({ sym: 'O', ...out(6.3, -0.28) }) - 1;
      const hi = atoms.push({ sym: 'H', ...out(7.6, -0.08) }) - 1;
      bonds.push([i, ci, 1], [ci, oi, 1], [oi, hi, 1]);
    } else {
      const oi = atoms.push({ sym: 'O', ...out(4.45) }) - 1;
      const hi = atoms.push({ sym: 'H', ...out(5.7, 0.2) }) - 1;
      bonds.push([i, oi, 1], [oi, hi, 1]);
    }
  }
  return { atoms, bonds };
})();

/** Spread into drawMolecule: { ...MOLECULES.H2O, r: 90 }. */
export const MOLECULES = {
  H2:  { atoms: [{ sym: 'H', x: -1.05, y: 0 }, { sym: 'H', x: 1.05, y: 0 }], bonds: [[0, 1, 1]] },
  Cl2: { atoms: [{ sym: 'Cl', x: -1.5, y: 0 }, { sym: 'Cl', x: 1.5, y: 0 }], bonds: [[0, 1, 1]] },
  O2:  { atoms: [{ sym: 'O', x: -1.3, y: 0 }, { sym: 'O', x: 1.3, y: 0 }], bonds: [[0, 1, 2]] },
  N2:  { atoms: [{ sym: 'N', x: -1.3, y: 0 }, { sym: 'N', x: 1.3, y: 0 }], bonds: [[0, 1, 3]] },
  HCl: { atoms: [{ sym: 'H', x: -1.55, y: 0 }, { sym: 'Cl', x: 1.05, y: 0 }], bonds: [[0, 1, 1]] },
  H2O: { atoms: [{ sym: 'O', x: 0, y: -0.55 }, { sym: 'H', x: -1.55, y: 0.65 }, { sym: 'H', x: 1.55, y: 0.65 }], bonds: [[0, 1, 1], [0, 2, 1]] },
  CO2: { atoms: [{ sym: 'C', x: 0, y: 0 }, { sym: 'O', x: -2.5, y: 0 }, { sym: 'O', x: 2.5, y: 0 }], bonds: [[0, 1, 2], [0, 2, 2]] },
  sugar: SUGAR,
};

const ATOM_R = { H: 0.62, C: 0.85, N: 0.82, O: 0.8, Na: 1.05, Mg: 1, S: 1, Cl: 1 };

/** The ball colour of an element in a molecule: one colour per element, everywhere. */
export function atomTone(c, sym) {
  switch (sym) {
    case 'H': return mix(c.label, c.bgSurface, isDay(c) ? 0.88 : 0.08);
    case 'C': return mix(c.label, c.bgSurface, isDay(c) ? 0.12 : 0.62);
    case 'O': return mix(c.s6, c.s8, 0.2);
    case 'N': return c.s1;
    case 'Cl': return mix(c.s3, c.s7, 0.3);
    case 'Na': return mix(c.s5, c.s4, 0.2);
    case 'S': return mix(c.s2, c.s3, 0.2);
    case 'Mg': return mix(c.s8, c.s2, 0.35);
    default: return tones(c).neutron;
  }
}

/**
 * Ball and stick. atoms: [{ sym, x, y, r? }] in any units, bonds: [[i, j, order]]; MOLECULES has the
 * common ones. The whole thing fits a circle of radius r at (x, y). A ball big enough for 14 px text
 * carries its symbol. o: { atoms, bonds, r, rot, labels = true, shared (draw the bond's electron
 * pairs), dim, focus (an atom index, or true for all), profile }
 * Returns { s, atoms: [{ x, y, r, sym }] } in stage px.
 */
export function drawMolecule(ctx, c, x, y, o = {}) {
  const atoms = o.atoms ?? [], bonds = o.bonds ?? [];
  const rot = o.rot ?? 0, ca = Math.cos(rot), sa = Math.sin(rot);
  const R = (a) => a.r ?? ATOM_R[a.sym] ?? 0.9;
  let ext = 0.01;
  for (const a of atoms) ext = Math.max(ext, Math.hypot(a.x, a.y) + R(a));
  const s = (o.r ?? 80) / ext;
  const pts = atoms.map((a) => ({ x: x + (a.x * ca - a.y * sa) * s, y: y + (a.x * sa + a.y * ca) * s, r: R(a) * s, sym: a.sym }));
  const w = clamp(s * 0.34, 4, 14);
  for (const [i, j, order] of bonds) {
    const A = pts[i], B = pts[j];
    drawBond(ctx, c, A.x, A.y, B.x, B.y, { order, w, dim: o.dim });
    if (o.shared) drawSharedPair(ctx, c, A.x, A.y, B.x, B.y, { order, r: clamp(s * 0.17, 3.2, 7), dim: o.dim, profile: o.profile });
  }
  pts.forEach((p, i) => {
    const col = atomTone(c, p.sym);
    const on = o.focus === true || o.focus === i;
    drawBall(ctx, c, p.x, p.y, p.r, col, { dim: o.dim, focus: on ? 1 : 0, profile: o.profile });
    if (o.labels === false || p.r < 11) return;
    const size = Math.max(MIN_TEXT, Math.round(p.r * 0.8));
    ctx.save();
    ctx.font = font(c, 700, size, true);
    const fits = ctx.measureText(p.sym).width <= p.r * 1.8;
    ctx.restore();
    if (fits) write(ctx, c, p.sym, p.x, p.y, size, ballInk(c, faded(c, col, o.dim)));
  });
  return { s, atoms: pts };
}

/**
 * The quiet world of a microscopic subject (card rule 1): the scene's paper, a soft pool of light
 * behind the hero, the frame falling off into shade, and a few out-of-focus particles far away.
 * It replaces the backdrop and the floor. Maths paper and a flat look stay as they are.
 * o: { x, y (the hero, default the frame's centre), seed, n = 12, t (rich: slow drift), profile }
 */
export function drawDepthField(ctx, c, o = {}) {
  if (lookOf().backdrop === 'flat' || paperKind(o) === 'graph') { drawBackdrop(ctx, c, 'plain', { setting: 'none', paper: o.paper, profile: o.profile }); return; }
  const { w: FW, h: FH } = frameOf(ctx);
  const day = isDay(c), rich = profileOf(o) === 'rich', deep = c.bgDeep;
  const px = o.x ?? FW / 2, py = o.y ?? FH * 0.48, seed = o.seed ?? 7, n = o.n ?? 12;
  blitLayer(ctx, `atomfield|${px}|${py}|${deep}|${c.bgSurface}|${c.glass}`, 0, 0, FW, FH, (g) => {
    const R = Math.hypot(FW, FH) * 0.66;
    const pool = day ? lighten(deep, 0.8) : mix(mix(deep, c.bgSurface, 0.8), c.glass, 0.12);
    const edge = day ? mix(deep, c.stroke, 0.16) : darken(deep, 0.35);
    const gr = g.createRadialGradient(px, py, 30, px, py, R);
    gr.addColorStop(0, pool);
    gr.addColorStop(0.4, mix(pool, deep, 0.55));
    gr.addColorStop(0.72, deep);
    gr.addColorStop(1, edge);
    g.fillStyle = gr;
    g.fillRect(0, 0, FW, FH);
  });
  const tt = rich && o.t != null && !reducedMotion() ? o.t : 0;
  const dx = Math.sin(tt * 0.11) * 7, dy = Math.cos(tt * 0.09) * 5;
  blitLayer(ctx, `atomspecks|${seed}|${n}|${deep}|${c.glass}|${c.label}`, dx, dy, FW, FH, (g) => {
    const rnd = mulberry32(seed);
    const tone = day ? mix(deep, c.stroke, 0.3) : mix(deep, c.glass, 0.2);
    for (let i = 0; i < n; i++) {                           // far particles, out of focus
      const a = rnd() * TAU, u = 0.55 + rnd() * 0.45;
      const x = px + Math.cos(a) * u * FW * 0.52, y = py + Math.sin(a) * u * FH * 0.46;
      const r = 14 + rnd() * rnd() * 40;
      const gr = g.createRadialGradient(x, y, r * 0.5, x, y, r);
      gr.addColorStop(0, alpha(tone, day ? 0.13 : 0.3));
      gr.addColorStop(1, alpha(tone, 0));
      g.fillStyle = gr;
      g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    }
    if (day) return;
    g.fillStyle = alpha(c.label, 0.28);                     // night: a few dim specks
    for (let i = 0; i < 26; i++) {
      g.beginPath(); g.arc(rnd() * FW, rnd() * FH, 0.8 + rnd() * 0.9, 0, TAU); g.fill();
    }
  });
}

// -- Secondary Bonding, Rutherford Scattering & Nuclear Decay Ledger ----------------------------

function drawCrossMark(ctx, x, y, r, col) {
  const s = r * 0.95;
  ctx.save();
  ctx.strokeStyle = col; ctx.lineWidth = Math.max(2.2, r * 0.48); ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s);
  ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw a Lewis dot-and-cross valence structure centered at (x, y).
 * spec: {
 *   atoms: [{ sym, x, y, lonePairs?: number | number[] (angles in deg), charge?: number, mark?: 'dot' | 'cross' }],
 *   bonds: [{ from, to, order?: 1|2|3, kind?: 'covalent' | 'coordinate' }] | [[i, j, order]]
 * }
 * o: { scale (48), er (4.2), fontSize (20), showDots (true) }
 */
export function drawLewisStruct(ctx, c, x, y, spec = {}, o = {}) {
  const atoms = spec.atoms ?? [];
  const rawBonds = spec.bonds ?? [];
  const bonds = rawBonds.map((b) => (Array.isArray(b) ? { from: b[0], to: b[1], order: b[2] ?? 1, kind: 'covalent' } : b));
  const sc = o.scale ?? 50;
  const er = o.er ?? 4.2;
  const fSize = o.fontSize ?? 21;
  const dotCol = tones(c).electron;
  const crossCol = c.s2;
  const pts = atoms.map((a, idx) => ({
    ...a,
    idx,
    px: x + (a.x ?? 0) * sc,
    py: y + (a.y ?? 0) * sc,
  }));

  ctx.save();
  // Draw bonds: shared dot/cross electron pairs or coordinate arrow
  for (const b of bonds) {
    const A = pts[b.from], B = pts[b.to];
    if (!A || !B) continue;
    const dx = B.px - A.px, dy = B.py - A.py, L = Math.hypot(dx, dy) || 1;
    const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
    const order = clamp(b.order ?? 1, 1, 3);
    const mx = (A.px + B.px) / 2, my = (A.py + B.py) / 2;

    if (b.kind === 'coordinate') {
      vectorArrow(ctx, c, A.px + ux * 18, A.py + uy * 18, {
        angle: Math.atan2(dy, dx),
        length: Math.max(14, L - 36),
        width: 3, head: 9, col: dotCol,
      });
    } else if (o.showDots !== false) {
      // Soft shared-electron oval behind the pair(s)
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate(Math.atan2(dy, dx));
      ellipse(ctx, 0, 0, Math.min(L * 0.28, er * 3.4), er * (1.8 + order * 1.3), 0);
      ctx.fillStyle = alpha(dotCol, 0.14); ctx.fill();
      ctx.restore();
      const pairGap = er * 2.4, sep = er * 1.35;
      for (let k = 0; k < order; k++) {
        const off = (k - (order - 1) / 2) * pairGap;
        const p1x = mx + nx * off - ux * sep, p1y = my + ny * off - uy * sep;
        const p2x = mx + nx * off + ux * sep, p2y = my + ny * off + uy * sep;
        if (A.mark === 'cross') drawCrossMark(ctx, p1x, p1y, er, crossCol);
        else drawBall(ctx, c, p1x, p1y, er, dotCol, { rimDark: true });
        if (B.mark === 'cross' || (!A.mark && !B.mark)) drawCrossMark(ctx, p2x, p2y, er, crossCol);
        else drawBall(ctx, c, p2x, p2y, er, dotCol, { rimDark: true });
      }
    } else {
      drawBond(ctx, c, A.px + ux * 16, A.py + uy * 16, B.px - ux * 16, B.py - uy * 16, { order, w: 6 });
    }
  }

  // Draw atoms, lone pairs, and formal charge badges
  for (const a of pts) {
    const aCol = atomTone(c, a.sym);
    // Soft element badge circle
    ctx.beginPath(); ctx.arc(a.px, a.py, fSize * 0.78, 0, TAU);
    ctx.fillStyle = alpha(aCol, 0.22); ctx.fill();
    ctx.strokeStyle = alpha(aCol, 0.75); ctx.lineWidth = 2; ctx.stroke();
    write(ctx, c, a.sym, a.px, a.py, fSize, c.label);

    // Lone pairs (array of angles in deg, or count auto-placed away from bonds)
    let lpAngles = [];
    if (Array.isArray(a.lonePairs)) {
      lpAngles = a.lonePairs.map((deg) => (deg * Math.PI) / 180);
    } else if (a.lonePairs > 0) {
      // Average bond direction; place lone pairs opposite to bonds
      let bx = 0, by = 0;
      for (const b of bonds) {
        if (b.from === a.idx || b.to === a.idx) {
          const other = pts[b.from === a.idx ? b.to : b.from];
          if (other) {
            const L = Math.hypot(other.px - a.px, other.py - a.py) || 1;
            bx += (other.px - a.px) / L; by += (other.py - a.py) / L;
          }
        }
      }
      const baseAng = Math.hypot(bx, by) > 0.05 ? Math.atan2(-by, -bx) : -Math.PI / 2;
      const cnt = a.lonePairs;
      const spread = cnt === 1 ? 0 : cnt === 2 ? 0.95 : 1.15;
      for (let i = 0; i < cnt; i++) lpAngles.push(baseAng + (i - (cnt - 1) / 2) * spread);
    }
    const lpR = fSize * 1.15;
    for (const ang of lpAngles) {
      const cx = a.px + Math.cos(ang) * lpR, cy = a.py + Math.sin(ang) * lpR;
      const tx = -Math.sin(ang) * er * 1.4, ty = Math.cos(ang) * er * 1.4;
      for (const sgn of [-1, 1]) {
        if (a.mark === 'cross') drawCrossMark(ctx, cx + sgn * tx, cy + sgn * ty, er, crossCol);
        else drawBall(ctx, c, cx + sgn * tx, cy + sgn * ty, er, dotCol, { rimDark: true });
      }
    }

    // Formal charge badge
    if (a.charge) {
      const chTxt = `${Math.abs(a.charge) > 1 ? Math.abs(a.charge) : ''}${a.charge > 0 ? '+' : '\u2212'}`;
      const chCol = a.charge > 0 ? tones(c).cation : tones(c).anion;
      const bx = a.px + fSize * 0.85, by = a.py - fSize * 0.78;
      ctx.beginPath(); ctx.arc(bx, by, 10, 0, TAU);
      ctx.fillStyle = c.bgSurface; ctx.fill();
      ctx.strokeStyle = chCol; ctx.lineWidth = 2; ctx.stroke();
      write(ctx, c, chTxt, bx, by, 13, chCol);
    }
  }
  ctx.restore();
  return { atoms: pts, bonds };
}

/**
 * Pure Rutherford hyperbolic alpha-particle scattering trajectory for impact parameter b and kinetic energy E.
 * Exact Coulomb deflection: tan(theta/2) = r0 / (2 |b|), where r0 = k / E is head-on closest approach.
 * Incoming horizontally from -x at y = b (math coords: y up), nucleus at (0, 0).
 */
export function alphaScatterPath(b = 18, E = 1, o = {}) {
  const k = o.k ?? 28;
  const energy = Math.max(0.1, Number(E) || 1);
  const r0 = k / energy;
  const absB = Math.abs(b);
  const sgn = b < 0 ? -1 : 1;
  const xSpan = o.xSpan ?? 160;
  const steps = o.steps ?? 64;

  // Head-on collision (b ~ 0): straight in to (-r0, 0) and straight back out
  if (absB < 1e-4) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const x = u <= 0.5 ? -xSpan + (xSpan - r0) * (u * 2) : -r0 - (xSpan - r0) * ((u - 0.5) * 2);
      pts.push({ x, y: 0 });
    }
    return { b: 0, E: energy, r0, rMin: r0, thetaRad: Math.PI, thetaDeg: 180, points: pts };
  }

  const theta = 2 * Math.atan2(r0, 2 * absB);
  const aH = r0 / 2;
  const eps = Math.hypot(1, (2 * absB) / r0);
  const p = aH * (eps * eps - 1);
  const rMin = aH * (eps + 1);
  const psiMax = Math.acos(clamp(1 / eps, -1, 1));
  // Clamp psi slightly inside asymptotes so points stay within visual radius Rmax
  const rMax = Math.hypot(xSpan, absB) * 1.15;
  const cosLim = clamp((p / rMax + 1) / eps, 1 / eps + 1e-4, 1);
  const psiLim = Math.min(psiMax - 1e-3, Math.acos(cosLim));
  const ang0 = (Math.PI + theta) / 2;

  const points = [];
  for (let i = 0; i <= steps; i++) {
    const psi = psiLim - (2 * psiLim * i) / steps;
    const denom = eps * Math.cos(psi) - 1;
    if (denom <= 1e-6) continue;
    const r = p / denom;
    const ang = ang0 + psi;
    points.push({ x: r * Math.cos(ang), y: sgn * r * Math.sin(ang) });
  }
  return { b, E: energy, r0, rMin, thetaRad: theta, thetaDeg: (theta * 180) / Math.PI, points };
}

/**
 * Draw Rutherford gold-foil alpha-scattering chamber inside rect for one or more paths from alphaScatterPath.
 * o: { activeIndex (0), showGuides (true), nucleusLabel ('Au +79'), scale (1) }
 */
export function drawAlphaScatter(ctx, c, rect, paths = [], o = {}) {
  const list = Array.isArray(paths) ? paths : [paths];
  const nx = rect.x + rect.w * (o.nucleusX ?? 0.62);
  const ny = rect.y + rect.h * 0.5;
  const sc = o.scale ?? 1;
  const activeIdx = o.activeIndex ?? 0;

  ctx.save();
  // Chamber frame
  rr(ctx, rect.x, rect.y, rect.w, rect.h, 10);
  ctx.fillStyle = alpha(c.bgSurface, 0.72); ctx.fill();
  ctx.strokeStyle = alpha(c.stroke, 0.5); ctx.lineWidth = 2; ctx.stroke();

  // Clip trajectories cleanly inside chamber
  ctx.save();
  rr(ctx, rect.x + 2, rect.y + 2, rect.w - 4, rect.h - 4, 8);
  ctx.clip();

  // Horizontal centre axis through gold nucleus
  ctx.strokeStyle = alpha(c.labelMuted, 0.4); ctx.lineWidth = 1.6; ctx.setLineDash([5, 5]);
  ctx.beginPath(); ctx.moveTo(rect.x + 12, ny); ctx.lineTo(rect.x + rect.w - 12, ny); ctx.stroke();
  ctx.setLineDash([]);

  // Draw scattering trajectories
  list.forEach((p, idx) => {
    if (!p || !p.points || p.points.length < 2) return;
    const active = idx === activeIdx;
    const col = active ? c.s2 : c.s1;
    ctx.beginPath();
    p.points.forEach((q, k) => {
      const px = nx + q.x * sc, py = ny - q.y * sc;
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = active ? col : alpha(col, 0.45);
    ctx.lineWidth = active ? 3.5 : 2;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.stroke();

    // Direction arrowhead along incoming & outgoing legs for active path
    if (active && p.points.length > 6) {
      const iOut = Math.min(p.points.length - 2, Math.floor(p.points.length * 0.82));
      const A = p.points[iOut], B = p.points[iOut + 1];
      const ang = Math.atan2(-(B.y - A.y), B.x - A.x);
      vectorArrow(ctx, c, nx + A.x * sc, ny - A.y * sc, { angle: ang, length: 16, width: 3, head: 9, col });
      // Impact parameter b bracket on the left
      if (o.showGuides !== false && Math.abs(p.b) > 4) {
        const bx = rect.x + 34, by = ny - p.b * sc;
        ctx.strokeStyle = c.accent; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(bx, ny); ctx.lineTo(bx, by); ctx.stroke();
        write(ctx, c, 'b', bx - 12, (ny + by) / 2, 14, c.accent);
      }
    }
  });

  // Gold target nucleus
  drawNucleus(ctx, c, nx, ny, { p: 79, n: 118, r: 17, solid: true, label: '+79', focus: 0.7 });
  ctx.restore();

  // Active deflection angle readout pill
  const ap = list[activeIdx];
  if (ap && o.showAngle !== false) {
    pill(ctx, c, `\u03b8 = ${ap.thetaDeg.toFixed(1)}\u00b0`, rect.x + rect.w - 12, rect.y + 20, { align: 'right', variant: 'tint', tone: c.s2, size: 15, display: true });
  }
  ctx.restore();
  return { nucleus: { x: nx, y: ny }, box: rect };
}

const ELEMENTS = [
  'n', 'H', 'He', 'Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne',
  'Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar', 'K', 'Ca',
  'Sc', 'Ti', 'V', 'Cr', 'Mn', 'Fe', 'Co', 'Ni', 'Cu', 'Zn',
  'Ga', 'Ge', 'As', 'Se', 'Br', 'Kr', 'Rb', 'Sr', 'Y', 'Zr',
  'Nb', 'Mo', 'Tc', 'Ru', 'Rh', 'Pd', 'Ag', 'Cd', 'In', 'Sn',
  'Sb', 'Te', 'I', 'Xe', 'Cs', 'Ba', 'La', 'Ce', 'Pr', 'Nd',
  'Pm', 'Sm', 'Eu', 'Gd', 'Tb', 'Dy', 'Ho', 'Er', 'Tm', 'Yb',
  'Lu', 'Hf', 'Ta', 'W', 'Re', 'Os', 'Ir', 'Pt', 'Au', 'Hg',
  'Tl', 'Pb', 'Bi', 'Po', 'At', 'Rn', 'Fr', 'Ra', 'Ac', 'Th',
  'Pa', 'U', 'Np', 'Pu', 'Am', 'Cm', 'Bk', 'Cf', 'Es', 'Fm',
];

/**
 * Pure nuclear decay conservation ledger for alpha / beta- / beta+ / gamma decays.
 * parent: { sym?, Z, A, QMeV? }; mode: 'alpha' | 'beta-' | 'beta+' | 'gamma'.
 * Verifies exact nucleon-number A and atomic-number Z conservation.
 */
export function nuclideLedgerSpec(parent = { sym: 'U', Z: 92, A: 238 }, mode = 'alpha') {
  const Z = Math.round(parent.Z ?? 92);
  const A = Math.round(parent.A ?? 238);
  const pSym = parent.sym ?? ELEMENTS[Z] ?? 'X';
  let dZ = 0, dA = 0, emitted, modeLabel, defaultQ;

  if (mode === 'alpha') {
    dZ = -2; dA = -4;
    emitted = { sym: 'He', Z: 2, A: 4, tag: '\u03b1' };
    modeLabel = '\u03b1-decay';
    defaultQ = 4.27;
  } else if (mode === 'beta-') {
    dZ = 1; dA = 0;
    emitted = { sym: 'e\u207b', Z: -1, A: 0, tag: '\u03b2\u207b + \u03bd\u0304' };
    modeLabel = '\u03b2\u207b-decay';
    defaultQ = 0.78;
  } else if (mode === 'beta+') {
    dZ = -1; dA = 0;
    emitted = { sym: 'e\u207a', Z: 1, A: 0, tag: '\u03b2\u207a + \u03bd' };
    modeLabel = '\u03b2\u207a-decay';
    defaultQ = 1.2;
  } else {
    dZ = 0; dA = 0;
    emitted = { sym: '\u03b3', Z: 0, A: 0, tag: '\u03b3 photon' };
    modeLabel = '\u03b3-decay';
    defaultQ = 1.17;
  }

  const daughterZ = Z + dZ;
  const daughterA = A + dA;
  const dSym = ELEMENTS[daughterZ] ?? 'Y';
  const parentRec = { sym: pSym, Z, A };
  const daughterRec = { sym: dSym, Z: daughterZ, A: daughterA };
  const conserved = (parentRec.A === daughterRec.A + emitted.A) && (parentRec.Z === daughterRec.Z + emitted.Z);
  const QMeV = parent.QMeV ?? defaultQ;
  const equation = `${A}/${Z} ${pSym} \u2192 ${daughterA}/${daughterZ} ${dSym} + ${emitted.tag}`;

  return {
    parent: parentRec,
    daughter: daughterRec,
    emitted,
    mode,
    modeLabel,
    QMeV,
    conserved,
    deltaA: dA,
    deltaZ: dZ,
    equation,
  };
}

/**
 * Draw a Quill nuclide decay conservation card inside rect: Parent -> Daughter + Emitted + A/Z check + Q-value pill.
 */
export function drawNuclideLedger(ctx, c, rect, ledger, o = {}) {
  const { parent, daughter, emitted, modeLabel, QMeV } = ledger;
  ctx.save();
  rr(ctx, rect.x, rect.y, rect.w, rect.h, 12);
  ctx.fillStyle = alpha(c.bgSurface, 0.72); ctx.fill();
  ctx.strokeStyle = alpha(c.stroke, 0.35); ctx.lineWidth = 1.5; ctx.stroke();

  const cy = rect.y + rect.h * 0.4;
  const drawNuclideBox = (cx, nuc, toneCol, subTag) => {
    const bw = Math.min(92, rect.w * 0.24), bh = 58;
    rr(ctx, cx - bw / 2, cy - bh / 2, bw, bh, 10);
    ctx.fillStyle = alpha(toneCol, 0.14); ctx.fill();
    ctx.strokeStyle = toneCol; ctx.lineWidth = 2.2; ctx.stroke();
    // A (top-left) and Z (bottom-left) nuclear notation (>= 14px floor)
    write(ctx, c, String(nuc.A), cx - bw * 0.25, cy - 13, 14, c.labelMuted);
    write(ctx, c, String(nuc.Z), cx - bw * 0.25, cy + 13, 14, toneCol);
    write(ctx, c, nuc.sym, cx + bw * 0.16, cy, 22, c.label);
    if (subTag) write(ctx, c, subTag, cx, cy + bh / 2 + 16, 14, c.labelMuted);
  };

  const xP = rect.x + rect.w * 0.17;
  const xD = rect.x + rect.w * 0.54;
  const xE = rect.x + rect.w * 0.85;
  drawNuclideBox(xP, parent, c.s1, 'Parent');
  vectorArrow(ctx, c, xP + Math.min(48, rect.w * 0.13), cy, { angle: 0, length: Math.max(24, rect.w * 0.11), width: 3.5, head: 9, col: c.accent });
  write(ctx, c, modeLabel, (xP + xD) / 2, cy - 22, 14, c.accent);
  drawNuclideBox(xD, daughter, c.s3, 'Daughter');
  write(ctx, c, '+', (xD + xE) / 2, cy, 20, c.label);
  drawNuclideBox(xE, emitted, c.s2, emitted.tag);

  // Conservation ledger strip & Q-value pill at bottom
  const barY = rect.y + rect.h - 22;
  const eZ = emitted.Z < 0 ? `(\u2212${Math.abs(emitted.Z)})` : String(emitted.Z);
  const checkTxt = `A: ${parent.A} = ${daughter.A} + ${emitted.A}  |  Z: ${parent.Z} = ${daughter.Z} + ${eZ}`;
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.label; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(checkTxt, rect.x + 14, barY);
  pill(ctx, c, `Q = ${QMeV.toFixed(2)} MeV`, rect.x + rect.w - 12, barY, { align: 'right', variant: 'tint', tone: c.warning, size: 15, display: true });

  ctx.restore();
  return { box: rect, ledger };
}

// -- Promoted Bohr Quantized Energy Ladder, Orbits & Photon Waves ------------------------------

/** True hydrogen Bohr energy levels: energyFrac = 1 - 1/n^2 (0 at n=1, -> 1 at ionization). */
export const BOHR_LEVELS = Object.freeze([
  Object.freeze({ n: 1, shell: 'K', energyFrac: 0,           eV: -13.60 }),
  Object.freeze({ n: 2, shell: 'L', energyFrac: 1 - 1 / 4,   eV: -3.40 }),
  Object.freeze({ n: 3, shell: 'M', energyFrac: 1 - 1 / 9,   eV: -1.51 }),
  Object.freeze({ n: 4, shell: 'N', energyFrac: 1 - 1 / 16,  eV: -0.85 }),
  Object.freeze({ n: 5, shell: 'O', energyFrac: 1 - 1 / 25,  eV: -0.54 }),
  Object.freeze({ n: 6, shell: 'P', energyFrac: 1 - 1 / 36,  eV: -0.38 }),
]);

/** Visible Hydrogen Balmer series transitions (n -> 2) computed from R_H = 109,677 cm^-1. */
export const BALMER_JUMPS = Object.freeze([
  Object.freeze({ from: 3, to: 2, nm: 656.5, label: '656 nm', series: 'H-alpha', dE: 1.89, colorKey: 's6' }),
  Object.freeze({ from: 4, to: 2, nm: 486.3, label: '486 nm', series: 'H-beta',  dE: 2.55, colorKey: 's7' }),
  Object.freeze({ from: 5, to: 2, nm: 434.2, label: '434 nm', series: 'H-gamma', dE: 2.86, colorKey: 's1' }),
  Object.freeze({ from: 6, to: 2, nm: 410.3, label: '410 nm', series: 'H-delta', dE: 3.02, colorKey: 's5' }),
]);

/**
 * Token-only spectral colour for any visible wavelength (380..700 nm), interpolating across
 * closed series tokens: s6 (red) -> s8 (orange) -> s2 (yellow) -> s3 (green) -> s7 (cyan) -> s1 (blue) -> s5 (violet).
 */
export function wavelengthColor(c, nm) {
  const stops = [
    [700, c.s6],
    [620, c.s8],
    [582, c.s2],
    [528, c.s3],
    [486, c.s7],
    [450, c.s1],
    [380, c.s5],
  ];
  const clamped = clamp(nm, 380, 700);
  for (let i = 0; i < stops.length - 1; i++) {
    const [hiNm, hiCol] = stops[i];
    const [loNm, loCol] = stops[i + 1];
    if (clamped <= hiNm && clamped >= loNm) {
      const u = (hiNm - clamped) / Math.max(1e-6, hiNm - loNm);
      return mix(hiCol, loCol, u);
    }
  }
  return c.s6;
}

function resolvePhotonColor(c, photon = {}) {
  if (photon.color) return photon.color;
  if (photon.nm != null) return wavelengthColor(c, photon.nm);
  if (photon.colorKey && c[photon.colorKey]) return c[photon.colorKey];
  if (photon.colorToken && c[photon.colorToken]) return c[photon.colorToken];
  return c.s6;
}

function drawBohrFocusHalo(ctx, c, x, y, w, h, r = 12) {
  const day = isDay(c);
  const col = c.annot ?? c.gold ?? c.accent;
  ctx.save();
  rr(ctx, x - 4, y - 4, w + 8, h + 8, r + 3);
  ctx.fillStyle = alpha(col, day ? 0.14 : 0.18);
  ctx.fill();
  ctx.strokeStyle = alpha(col, day ? 0.85 : 0.92);
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw an animated wavy sinusoidal photon packet from (x0, y0) to (x1, y1) with arrowhead & glow.
 * o: { color, colorKey, colorToken, nm, amp = 6, cycles, phase = 0, width = 3.2, alpha = 1 }
 */
export function drawPhotonWave(ctx, c, x0, y0, x1, y1, o = {}) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 6) return;

  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const col = resolvePhotonColor(c, o);
  const amp = o.amp ?? 6.2;
  const cycles = o.cycles ?? Math.max(3, Math.round(len / 18));
  const phase = o.phase ?? 0;
  const lw = o.width ?? 3.2;
  const vis = clamp01(o.alpha ?? 1);
  const arrowLen = 11;
  const waveLen = Math.max(4, len - arrowLen);
  const steps = Math.max(24, Math.round(waveLen / 2.2));
  const L = lookOf();

  ctx.save();
  ctx.globalAlpha *= vis;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const dist = u * waveLen;
    const env = Math.sin(u * Math.PI);
    const wave = Math.sin(u * cycles * TAU - phase) * amp * Math.min(1, env * 2.8);
    const px = x0 + ux * dist + nx * wave;
    const py = y0 + uy * dist + ny * wave;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.lineTo(x1 - ux * (arrowLen * 0.45), y1 - uy * (arrowLen * 0.45));

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (L.gloss > 0) {
    ctx.strokeStyle = alpha(col, 0.36 * L.gloss);
    ctx.lineWidth = lw + 5.5;
    ctx.stroke();
  }
  ctx.strokeStyle = lighten(col, 0.14);
  ctx.lineWidth = lw;
  ctx.stroke();

  const backX = x1 - ux * arrowLen;
  const backY = y1 - uy * arrowLen;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(backX + nx * 5.8, backY + ny * 5.8);
  ctx.lineTo(backX - nx * 5.8, backY - ny * 5.8);
  ctx.closePath();
  ctx.fillStyle = lighten(col, 0.16);
  ctx.fill();
  ctx.strokeStyle = darken(col, 0.3);
  ctx.lineWidth = 1.5 * L.rim;
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw quantized Bohr orbits (or classical spiral-collapse prediction) inside `rect = { x, y, w, h }`.
 * o: { mode = 'bohr' | 'spiral', maxN = 4 (1..6), radiusScale = 'schematic' | 'true',
 *      shellLabels = 'letter' | 'n' | 'both' | 'none', orbitN = 2, angle = -0.58,
 *      jumpFrom, jumpTo, jumpT = 1, photon: { dir: 'in'|'out', nm?, colorKey?, color?, t },
 *      spiralT = 0.72, focusId, labelSize = 15 }
 */
export function drawBohrOrbits(ctx, c, rect, o = {}) {
  const { x, y, w, h } = rect;
  const day = isDay(c);
  const mode = o.mode ?? 'bohr';
  const maxN = clamp(Math.round(o.maxN ?? 4), 1, BOHR_LEVELS.length);
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;
  const maxR = Math.min(w, h) * 0.43;
  const nucR = clamp(Math.round(maxR * 0.145), 13, 21);
  const elecR = clamp(Math.round(maxR * 0.072), 7, 11);
  const focusId = o.focusId ?? null;
  const labelSize = o.labelSize ?? 15;
  const angle = o.angle ?? -0.58;

  const orbitRadii = {};
  const minOrbitR = nucR + Math.max(18, maxR * 0.15);
  for (let n = 1; n <= maxN; n++) {
    if (o.radiusScale === 'true') {
      const frac = (n * n) / (maxN * maxN);
      orbitRadii[n] = nucR + 12 + (maxR - nucR - 12) * frac;
    } else {
      const u = maxN === 1 ? 1 : (n - 1) / (maxN - 1);
      orbitRadii[n] = minOrbitR + (maxR - minOrbitR) * u;
    }
  }

  ctx.save();
  let electronPos = { x: cx + (orbitRadii[1] ?? maxR * 0.4), y: cy };
  let photonBox = null;

  if (mode === 'spiral') {
    const spiralT = clamp01(o.spiralT ?? 0.72);
    const startR = maxR * 0.96;
    const endR = nucR + 6;
    const totalTurns = 3.2;
    const sampleCount = 130;

    ctx.beginPath();
    for (let i = 0; i <= sampleCount; i++) {
      const u = i / sampleCount;
      const r = startR + (endR - startR) * Math.pow(u, 0.85);
      const a = angle + u * totalTurns * TAU;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = alpha(c.stroke, day ? 0.34 : 0.28);
    ctx.lineWidth = 2.2;
    ctx.setLineDash([6, 6]);
    ctx.stroke();
    ctx.setLineDash([]);

    const activeSteps = Math.max(2, Math.round(sampleCount * spiralT));
    ctx.beginPath();
    for (let i = 0; i <= activeSteps; i++) {
      const u = i / sampleCount;
      const r = startR + (endR - startR) * Math.pow(u, 0.85);
      const a = angle + u * totalTurns * TAU;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    const spiralCol = c.s8 ?? c.warning;
    ctx.strokeStyle = alpha(spiralCol, 0.28);
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = spiralCol;
    ctx.lineWidth = 3.2;
    ctx.stroke();

    for (let rIdx = 0; rIdx < 3; rIdx++) {
      const ru = Math.min(spiralT, 0.22 + rIdx * 0.26);
      if (spiralT < ru) continue;
      const rrRad = startR + (endR - startR) * Math.pow(ru, 0.85);
      const ra = angle + ru * totalTurns * TAU;
      const rx = cx + Math.cos(ra) * rrRad;
      const ry = cy + Math.sin(ra) * rrRad;
      drawPhotonWave(ctx, c, rx, ry, rx + Math.cos(ra) * 30, ry + Math.sin(ra) * 30, {
        color: mix(c.s8, c.s2, rIdx / 3), amp: 4.2, cycles: 2.5, width: 2.2, alpha: 0.72,
      });
    }

    const curR = startR + (endR - startR) * Math.pow(spiralT, 0.85);
    const curA = angle + spiralT * totalTurns * TAU;
    electronPos = { x: cx + Math.cos(curA) * curR, y: cy + Math.sin(curA) * curR };

    drawNucleus(ctx, c, cx, cy, { p: 1, n: 0, r: nucR, solid: true, label: '+' });
    drawElectron(ctx, c, electronPos.x, electronPos.y, elecR, { focus: focusId === 'electron' ? 1 : 0 });
  } else {
    const activeN = o.jumpTo ?? o.orbitN ?? 2;
    const shellMode = o.shellLabels ?? 'letter';
    const arcAngles = [0.52, 0.78, 0.64, 0.54, 0.86, 0.70];

    for (let n = 1; n <= maxN; n++) {
      const r = orbitRadii[n];
      const isFocused = focusId === `n${n}` || focusId === 'orbits';
      const isActive = n === activeN || n === o.jumpFrom;
      drawShell(ctx, c, cx, cy, r, {
        active: isFocused || isActive,
        band: isFocused ? 9 : 5,
        line: isFocused ? 3.8 : (isActive ? 3.0 : 2.2),
      });

      if (shellMode !== 'none') {
        const info = BOHR_LEVELS[n - 1];
        const tag = shellMode === 'both' ? `${info.shell} (${n})` : (shellMode === 'n' ? `n=${n}` : info.shell);
        const tagAngle = Math.PI * (arcAngles[n - 1] ?? 0.68);
        const lx = cx + Math.cos(tagAngle) * r;
        const ly = cy + Math.sin(tagAngle) * r;
        const fSize = Math.max(MIN_TEXT, Math.round(labelSize));
        ctx.font = font(c, 700, fSize, true);
        const tw = ctx.measureText(tag).width + 8;
        const th = fSize + 4;
        rr(ctx, lx - tw / 2, ly - th / 2, tw, th, 6);
        ctx.fillStyle = alpha(c.bgSurface, 0.94);
        ctx.fill();
        ctx.strokeStyle = alpha(isFocused ? (c.annot ?? c.accent) : c.stroke, 0.7);
        ctx.lineWidth = 1.6;
        ctx.stroke();
        write(ctx, c, tag, lx, ly, fSize, isFocused ? (c.annot ?? c.accent) : c.label);
      }
    }

    if (glows()) {
      const nucGlow = ctx.createRadialGradient(cx, cy, nucR * 0.3, cx, cy, nucR * 2.1);
      nucGlow.addColorStop(0, alpha(c.proton ?? c.s6, day ? 0.3 : 0.44));
      nucGlow.addColorStop(1, alpha(c.proton ?? c.s6, 0));
      ctx.fillStyle = nucGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, nucR * 2.1, 0, TAU);
      ctx.fill();
    }
    drawNucleus(ctx, c, cx, cy, {
      p: 1, n: 0, r: nucR, solid: true, label: '+', focus: focusId === 'nucleus' ? 1 : 0,
    });

    const hasJump = o.jumpFrom != null && o.jumpTo != null && o.jumpFrom !== o.jumpTo;
    if (hasJump) {
      const r0 = orbitRadii[o.jumpFrom] ?? orbitRadii[1];
      const r1 = orbitRadii[o.jumpTo] ?? orbitRadii[maxN];
      const jt = inOutSine(clamp01(o.jumpT ?? 1));
      const startPos = { x: cx + Math.cos(angle) * r0, y: cy + Math.sin(angle) * r0 };
      const endPos = { x: cx + Math.cos(angle) * r1, y: cy + Math.sin(angle) * r1 };
      electronPos = {
        x: startPos.x + (endPos.x - startPos.x) * jt,
        y: startPos.y + (endPos.y - startPos.y) * jt,
      };
      drawSeat(ctx, c, startPos.x, startPos.y, elecR, {});

      const arrowCol = o.photon ? resolvePhotonColor(c, o.photon) : (c.annot ?? c.accent);
      const adx = endPos.x - startPos.x;
      const ady = endPos.y - startPos.y;
      const alen = Math.hypot(adx, ady);
      if (alen > elecR * 1.5) {
        const ux = adx / alen;
        const uy = ady / alen;
        const perpX = -uy * (elecR * 1.15);
        const perpY = ux * (elecR * 1.15);
        const a0x = startPos.x + perpX + ux * 2;
        const a0y = startPos.y + perpY + uy * 2;
        const a1x = endPos.x + perpX - ux * 2;
        const a1y = endPos.y + perpY - uy * 2;
        ctx.strokeStyle = arrowCol;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(a0x, a0y); ctx.lineTo(a1x, a1y); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(a1x, a1y);
        ctx.lineTo(a1x - ux * 8 - uy * 4.5, a1y - uy * 8 + ux * 4.5);
        ctx.lineTo(a1x - ux * 8 + uy * 4.5, a1y - uy * 8 - ux * 4.5);
        ctx.closePath();
        ctx.fillStyle = arrowCol;
        ctx.fill();
      }
    } else {
      const r = orbitRadii[o.orbitN ?? 2] ?? orbitRadii[1];
      electronPos = { x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r };
    }

    drawElectron(ctx, c, electronPos.x, electronPos.y, elecR, { focus: focusId === 'electron' ? 1 : 0 });

    if (o.photon) {
      const ph = o.photon;
      const pt = clamp01(ph.t ?? 0.75);
      const isIn = ph.dir === 'in';
      const phAngle = angle + (isIn ? -0.45 : 0.48);
      const anchorR = hasJump
        ? ((orbitRadii[o.jumpFrom] + orbitRadii[o.jumpTo]) * 0.5)
        : (orbitRadii[o.orbitN ?? 2] ?? orbitRadii[1]);
      const nearPt = {
        x: cx + Math.cos(phAngle) * (anchorR + 12),
        y: cy + Math.sin(phAngle) * (anchorR + 12),
      };
      const farDist = maxR + Math.max(30, Math.min(w, h) * 0.13);
      const farPt = {
        x: cx + Math.cos(phAngle) * farDist,
        y: cy + Math.sin(phAngle) * farDist,
      };
      const waveLenFrac = 0.58;
      const headU = clamp01((isIn ? 0.35 : 0.38) + pt * (isIn ? 0.65 : 0.62));
      const tailU = Math.max(0, headU - waveLenFrac);
      const fromPt = isIn ? farPt : nearPt;
      const toPt = isIn ? nearPt : farPt;
      const p0 = { x: fromPt.x + (toPt.x - fromPt.x) * tailU, y: fromPt.y + (toPt.y - fromPt.y) * tailU };
      const p1 = { x: fromPt.x + (toPt.x - fromPt.x) * headU, y: fromPt.y + (toPt.y - fromPt.y) * headU };
      drawPhotonWave(ctx, c, p0.x, p0.y, p1.x, p1.y, { ...ph, phase: pt * TAU * 1.5 });
      photonBox = {
        x: Math.min(p0.x, p1.x) - 8,
        y: Math.min(p0.y, p1.y) - 8,
        w: Math.abs(p1.x - p0.x) + 16,
        h: Math.abs(p1.y - p0.y) + 16,
      };
    }
  }

  const boxes = {
    nucleus: { x: cx - nucR - 5, y: cy - nucR - 5, w: (nucR + 5) * 2, h: (nucR + 5) * 2 },
    orbits: { x: cx - maxR, y: cy - maxR, w: maxR * 2, h: maxR * 2 },
    electron: { x: electronPos.x - elecR - 5, y: electronPos.y - elecR - 5, w: (elecR + 5) * 2, h: (elecR + 5) * 2 },
    photon: photonBox,
    spiral: { x: cx - maxR, y: cy - maxR, w: maxR * 2, h: maxR * 2 },
  };
  if (focusId === 'photon' && photonBox) drawBohrFocusHalo(ctx, c, photonBox.x, photonBox.y, photonBox.w, photonBox.h, 12);
  else if (focusId === 'spiral' && mode === 'spiral') drawBohrFocusHalo(ctx, c, boxes.spiral.x, boxes.spiral.y, boxes.spiral.w, boxes.spiral.h, 14);
  ctx.restore();
  return { cx, cy, orbitRadii, electronPos, boxes };
}

/**
 * Draw the vertical quantized Bohr energy-level ladder inside `rect = { x, y, w, h }`.
 * Rungs n = 1..maxN are placed strictly proportional to 1 - 1/n^2:
 *   n=1: 0.0000, n=2: 0.7500, n=3: 0.8889, n=4: 0.9375, n=5: 0.9600, n=6: 0.9722.
 * Labels use collision-free vertical de-crowding with short leader elbows so upper rungs never collide.
 * o: { maxN = 4 (2..6), showInfinity = false, showEv = false,
 *      jump: { from, to, progress?, nm?, badgeText?, colorKey?, colorToken?, color?, emitPhoton?, phase? } | null,
 *      focusId: 'n1'..'n6'|'jump'|'badge'|null, labelSize = 15 }
 */
export function drawBohrLadder(ctx, c, rect, o = {}) {
  const { x, y, w, h } = rect;
  const day = isDay(c);
  const L = lookOf();
  const maxN = clamp(Math.round(o.maxN ?? 4), 2, BOHR_LEVELS.length);
  const labelSize = Math.max(MIN_TEXT, o.labelSize ?? 15);
  const focusId = o.focusId ?? null;

  const padTop = Math.max(24, Math.round(labelSize * 1.45));
  const padBot = Math.max(18, Math.round(labelSize * 1.1));
  const ladderH = Math.max(80, h - padTop - padBot);
  const yOfFrac = (frac) => (y + h - padBot) - frac * ladderH;

  const labelColW = Math.max(46, Math.round(labelSize * 2.9));
  const rungX0 = x + labelColW + 6;
  const rungX1 = x + w - 8;
  const rungY = {};

  ctx.save();
  // Vertical energy axis arrow
  const axisX = rungX0;
  const arrowTipY = y + 4;
  ctx.strokeStyle = alpha(c.stroke, 0.72);
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(axisX, y + h - padBot + 4);
  ctx.lineTo(axisX, arrowTipY + 8);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(axisX, arrowTipY);
  ctx.lineTo(axisX - 4.8, arrowTipY + 9.5);
  ctx.lineTo(axisX + 4.8, arrowTipY + 9.5);
  ctx.closePath();
  ctx.fillStyle = alpha(c.stroke, 0.85);
  ctx.fill();

  // Optional ionization reference line (n = inf at frac = 1.0)
  if (o.showInfinity) {
    const infY = yOfFrac(1);
    ctx.strokeStyle = alpha(c.labelMuted, 0.52);
    ctx.lineWidth = 1.8;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(rungX0 + 4, infY);
    ctx.lineTo(rungX1, infY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = font(c, 700, MIN_TEXT);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText('0 eV (ionised)', rungX1, infY - 3);
  }

  // Compute exact 1 - 1/n^2 rung y-coordinates + collision-free label y-coordinates
  const levels = BOHR_LEVELS.slice(0, maxN);
  const labelYs = [];
  for (const lv of levels) {
    const ry = yOfFrac(lv.energyFrac);
    rungY[lv.n] = ry;
    labelYs.push({ n: lv.n, trueY: ry, drawY: ry });
  }
  const minGap = Math.max(16, Math.round(labelSize * 1.12));
  for (let i = 1; i < labelYs.length; i++) {
    const prev = labelYs[i - 1];
    const cur = labelYs[i];
    if (prev.drawY - cur.drawY < minGap) cur.drawY = prev.drawY - minGap;
  }
  const minTopY = y + Math.max(16, Math.round(labelSize * 0.9));
  if (labelYs[labelYs.length - 1].drawY < minTopY) {
    const shift = minTopY - labelYs[labelYs.length - 1].drawY;
    labelYs[labelYs.length - 1].drawY += shift;
    for (let i = labelYs.length - 2; i >= 1; i--) {
      if (labelYs[i].drawY - labelYs[i + 1].drawY < minGap) {
        labelYs[i].drawY = labelYs[i + 1].drawY + minGap;
      }
    }
  }

  // Draw rungs + labels + leader elbows
  const boxes = {};
  for (let i = 0; i < levels.length; i++) {
    const lv = levels[i];
    const ry = rungY[lv.n];
    const ly = labelYs[i].drawY;
    const isHit = focusId === `n${lv.n}` || (o.jump && (o.jump.from === lv.n || o.jump.to === lv.n));
    const rungCol = isHit ? (c.accent ?? c.s1) : mix(c.stroke, c.label, day ? 0.35 : 0.45);

    ctx.strokeStyle = rungCol;
    ctx.lineWidth = isHit ? 3.8 : 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(rungX0 + 4, ry);
    ctx.lineTo(rungX1, ry);
    ctx.stroke();

    if (Math.abs(ly - ry) > 2) {
      ctx.strokeStyle = alpha(rungCol, 0.55);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(rungX0 - 10, ly);
      ctx.lineTo(rungX0 - 5, ly);
      ctx.lineTo(rungX0 - 1, ry);
      ctx.stroke();
    }

    ctx.font = font(c, 700, labelSize, true);
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isHit ? (c.accent ?? c.label) : c.label;
    ctx.fillText(`n=${lv.n}`, rungX0 - 12, ly + 0.5);

    if (o.showEv && (lv.n <= 2 || isHit)) {
      ctx.font = font(c, 700, MIN_TEXT);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = alpha(c.labelMuted, 0.9);
      ctx.fillText(`${lv.eV.toFixed(2)} eV`, rungX1, ry - 3);
    }

    boxes[`n${lv.n}`] = { x: rungX0, y: ry - 9, w: rungX1 - rungX0, h: 18 };
  }

  // Optional transition jump arrow + emitted photon wave + wavelength badge
  if (o.jump && rungY[o.jump.from] != null && rungY[o.jump.to] != null) {
    const jp = o.jump;
    const y0 = rungY[jp.from];
    const y1 = rungY[jp.to];
    const prog = inOutSine(clamp01(jp.progress ?? 1));
    const curY = y0 + (y1 - y0) * prog;
    const col = resolvePhotonColor(c, jp);
    const arrowX = rungX0 + (rungX1 - rungX0) * 0.24;
    const dir = y1 > y0 ? 1 : -1;

    if (glows()) {
      ctx.strokeStyle = alpha(col, 0.32);
      ctx.lineWidth = 9.5;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(arrowX, y0); ctx.lineTo(arrowX, curY); ctx.stroke();
    }
    ctx.strokeStyle = col;
    ctx.lineWidth = 3.8;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(arrowX, y0); ctx.lineTo(arrowX, curY); ctx.stroke();

    if (Math.abs(curY - y0) > 7) {
      ctx.beginPath();
      ctx.moveTo(arrowX, curY);
      ctx.lineTo(arrowX - 6, curY - dir * 9.5);
      ctx.lineTo(arrowX + 6, curY - dir * 9.5);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
    }
    boxes.jump = { x: arrowX - 12, y: Math.min(y0, y1) - 6, w: 24, h: Math.abs(y1 - y0) + 12 };

    const midY = (y0 + y1) * 0.5;
    // Emitted / absorbed wavy photon packet shooting horizontally off the jump
    if (jp.emitPhoton !== false && prog > 0.25) {
      const waveSpan = Math.min(72, Math.max(36, (rungX1 - arrowX) * 0.42));
      const wStart = arrowX + 12;
      const wEnd = wStart + waveSpan * clamp01((prog - 0.2) / 0.75);
      if (dir > 0) {
        drawPhotonWave(ctx, c, wStart, midY, wEnd, midY, {
          color: col, amp: 5, cycles: 3.5, width: 2.8, phase: jp.phase ?? 0,
        });
      } else {
        drawPhotonWave(ctx, c, wEnd, midY, wStart, midY, {
          color: col, amp: 5, cycles: 3.5, width: 2.8, phase: jp.phase ?? 0,
        });
      }
    }

    const badgeText = jp.badgeText ?? (jp.nm != null ? `${Math.round(jp.nm)} nm` : null);
    if (badgeText) {
      const bFontSize = Math.max(MIN_TEXT, Math.round(labelSize));
      ctx.font = font(c, 700, bFontSize, true);
      const bw = Math.min(rungX1 - arrowX - 8, ctx.measureText(badgeText).width + 16);
      const bh = bFontSize + 9;
      const bx = Math.max(arrowX + 14, rungX1 - bw);
      const by = midY + (jp.emitPhoton !== false ? 14 : -bh / 2);
      const badgeFill = day ? darken(col, 0.14) : col;
      if (L.lip > 0) {
        rr(ctx, bx, by + 2.5 * L.lip, bw, bh, 8 * L.radius);
        ctx.fillStyle = darken(badgeFill, 0.35);
        ctx.fill();
      }
      rr(ctx, bx, by, bw, bh, 8 * L.radius);
      ctx.fillStyle = badgeFill;
      ctx.fill();
      ctx.strokeStyle = darken(badgeFill, 0.3);
      ctx.lineWidth = 1.8 * L.rim;
      ctx.stroke();
      write(ctx, c, badgeText, bx + bw / 2, by + bh / 2, bFontSize, inkOn(c, badgeFill));
      boxes.badge = { x: bx, y: by, w: bw, h: bh };
    }
  }

  if (focusId && boxes[focusId]) {
    const fb = boxes[focusId];
    drawBohrFocusHalo(ctx, c, fb.x, fb.y, fb.w, fb.h, 10);
  }
  ctx.restore();
  return { rungY, boxes };
}
