// skateTrack.js - the skate-park track for SkateProblemScene (P-125): geometry, the energy
// account along it, and the rail / hero-body drawing.
// Credit: sampleAt(), drawRail() and drawHeroBody() are copied from ContouredTrackScene.js
// (sampleAt, _rail, _ball) in this folder and adapted (a px-x / metre-y profile, injected
// scales, a rounded-box hero body). That file is left untouched; it does not export them.
//
// Pure geometry and maths, no DOM: the account functions here are the same rules as
// SkateProblemScene.outcome(), so the motion the scene draws IS the outcome.
import { alpha, mix, lighten, darken, rr } from 'simulations/base/kit/SimLook.js';

// -- layout (design px; heights in metres) ------------------------------------------------
export const GROUND_Y = 424;   // px, the rail at height 0
export const PPM = 38;         // px per metre of height (one scale for the whole track)
export const X_DECK = 26;      // the start deck's back edge (Riya stands here)
export const X_TOP = 108;      // the slide's lip: the trolley starts here, at rest
export const X_BOT = 222;      // the foot of the slide
export const PATCH_MID = 280;  // the rough patch is centred here
export const PXM_PATCH = 9;    // px per metre ALONG the patch (the track is drawn short; d is in the label)
export const RAMP0 = 340;      // the foot of ramp 2
export const CREST0 = 418;     // ramp 2 reaches its top here
export const CREST1 = 430;     // the short top deck
export const BACK1 = 466;      // the foot of the back side
export const X_END = 472;      // the track ends behind the energy card's edge

export const yPx = (y) => GROUND_Y - y * PPM;

// A monotone-in-x sample of the profile (ContouredTrackScene.sampleAt, as is).
export function sampleAt(pts, x) {
  if (x <= pts[0].x) return pts[0].y;
  const last = pts[pts.length - 1];
  if (x >= last.x) return last.y;
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1], b = pts[i];
    if (x <= b.x) {
      const u = b.x === a.x ? 0 : (x - a.x) / (b.x - a.x);
      return a.y + (b.y - a.y) * u;
    }
  }
  return last.y;
}

/** The track for one world: profile points { x px, y m }, the patch span and the slide's arc table. */
export function trackOf(p) {
  const h = Math.max(0, p.h), top2 = Math.max(0, p.top2), d = Math.max(0, p.d);
  const pts = [{ x: X_DECK, y: h }];
  const N = 28;
  for (let i = 0; i <= N; i += 1) {
    const u = i / N;
    // a smooth curved slide: level at the lip and the foot, steep between (its slope keeps changing)
    pts.push({ x: X_TOP + (X_BOT - X_TOP) * u, y: h * (1 + Math.cos(Math.PI * u)) / 2 });
  }
  for (let i = 0; i <= 16; i += 1) {
    const u = i / 16;
    pts.push({ x: RAMP0 + (CREST0 - RAMP0) * u, y: top2 * (1 - Math.cos(Math.PI * u)) / 2 });
  }
  for (let i = 0; i <= 12; i += 1) {
    const u = i / 12;
    pts.push({ x: CREST1 + (BACK1 - CREST1) * u, y: top2 * (1 + Math.cos(Math.PI * u)) / 2 });
  }
  pts.push({ x: X_END, y: 0 });
  // the slide's arc length in px, so slide friction is spread along the curve (fs over Ls)
  const arc = [0];
  let s = 0;
  for (let i = 1; i <= 40; i += 1) {
    const x0 = X_TOP + (X_BOT - X_TOP) * (i - 1) / 40, x1 = X_TOP + (X_BOT - X_TOP) * i / 40;
    s += Math.hypot(x1 - x0, (sampleAt(pts, x1) - sampleAt(pts, x0)) * PPM);
    arc.push(s);
  }
  const pw = d * PXM_PATCH;
  return { pts, h, top2, d, p0: PATCH_MID - pw / 2, p1: PATCH_MID + pw / 2, arc, arcLen: s };
}

export const heightAt = (T, x) => sampleAt(T.pts, x);

/** Slope of the drawn track at x, in px (dy/dx, screen y down). */
export function slopeAt(T, x) {
  const e = 0.6;
  return -(sampleAt(T.pts, x + e) - sampleAt(T.pts, x - e)) * PPM / (2 * e);
}

/** 0..1: how far along the slide's curve x is. */
export function slideFrac(T, x) {
  if (x <= X_TOP) return 0;
  if (x >= X_BOT) return 1;
  const f = ((x - X_TOP) / (X_BOT - X_TOP)) * 40;
  const i = Math.floor(f), u = f - i;
  const a = T.arc[i], b = T.arc[Math.min(40, i + 1)];
  return T.arcLen > 0 ? (a + (b - a) * u) / T.arcLen : 0;
}

/** Metres travelled into the rough patch at x (0 .. d). */
export const patchMetres = (T, x) => Math.max(0, Math.min(T.d, (x - T.p0) / PXM_PATCH));

/**
 * The energy account at x for world p under a rule set (the same rules as outcome()):
 *   r.slide  false: slide friction ignored (free fall)
 *   r.patch  'heat' (true) | 'none' (energy conserved) | 'gone' (heat counted, then dropped from the total)
 *   r.ramp   'true' | 'before' (climbs with the energy it had BEFORE the patch) | 'force' (height = K / f)
 * -> { K, U, heat, total } in J.
 */
export function accountAt(T, p, x, r = {}) {
  const m = p.m, g = p.g, w = m * g;
  const U0 = w * T.h;
  // slide friction is spread over the slide by the height dropped (all fs * Ls by the foot), so a
  // rough slide never stalls the trolley at the level lip while fs * Ls < U0
  const drop = x <= X_TOP ? 0 : x >= X_BOT ? 1 : (T.h > 0 ? (T.h - sampleAt(T.pts, x)) / T.h : slideFrac(T, x));
  const sh = r.slide === false ? 0 : Math.min(p.fs * p.Ls * drop, U0);
  const eBottom = U0 - (r.slide === false ? 0 : Math.min(p.fs * p.Ls, U0));
  // patch rules: 'none' (no heat: mechanical energy kept), 'force' (only f joules, the force taken away as energy,
  // spread over the patch), else the true f x distance crossed
  const pm = patchMetres(T, x);
  const ph = r.patch === 'none' ? 0
    : r.patch === 'force' ? Math.min(p.f * (T.d > 0 ? pm / T.d : 0), Math.max(0, eBottom))
      : Math.min(p.f * pm, Math.max(0, eBottom));
  const y = heightAt(T, x);
  const U = w * y;
  let K = U0 - sh - ph - U;
  let heat = sh + ph;
  const total = U0;
  if (x >= RAMP0 && r.ramp === 'before') K = eBottom - U;
  if (x >= RAMP0 && r.ramp === 'force') {
    const kAfter = Math.max(0, eBottom - Math.min(p.f * T.d, eBottom));
    const H = p.f > 0 ? kAfter / p.f : 0;
    K = H > 0 ? kAfter * (1 - Math.min(y, H) / H) : 0;
    if (y > H) K = -1;
  }
  return { K, U, heat, total };
}

// -- drawing --------------------------------------------------------------------------------

/** The rail the trolley rides: a closed band under the profile with a lit edge on top
 *  (ContouredTrackScene._rail, with the x scale and the colours passed in). */
export function drawRail(ctx, c, pts, t = 9, o = {}) {
  const x0 = o.x0 ?? -Infinity, x1 = o.x1 ?? Infinity;
  const p = pts.filter((q) => q.x >= x0 && q.x <= x1);
  if (p.length < 2) return;
  const line = (dy) => {
    ctx.beginPath();
    ctx.moveTo(p[0].x, yPx(p[0].y) + dy);
    for (let i = 1; i < p.length; i += 1) ctx.lineTo(p[i].x, yPx(p[i].y) + dy);
  };
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  line(0);
  for (let i = p.length - 1; i >= 0; i -= 1) ctx.lineTo(p[i].x, yPx(p[i].y) + t);
  ctx.closePath();
  ctx.fillStyle = o.band ?? mix(c.stroke, c.bgDeep, 0.2);
  ctx.fill();
  line(0);
  ctx.strokeStyle = o.edge ?? c.accent;
  ctx.lineWidth = o.lw ?? 3;
  ctx.stroke();
  ctx.restore();
}

/** The lit hero body (ContouredTrackScene._ball's recipe: a soft halo, the flat fill, a darker
 *  rim, one highlight clipped inside), on a rounded box centred at (x, y), in the current transform. */
export function drawHeroBody(ctx, c, x, y, w, h, col, o = {}) {
  const r = o.r ?? 9;
  if (o.halo !== false) {
    rr(ctx, x - w / 2 - 5, y - h / 2 - 5, w + 10, h + 10, r + 5);
    ctx.fillStyle = alpha(col, 0.18);
    ctx.fill();
  }
  rr(ctx, x - w / 2, y - h / 2, w, h, r);
  ctx.fillStyle = col;
  ctx.fill();
  ctx.save();
  rr(ctx, x - w / 2, y - h / 2, w, h, r);
  ctx.clip();
  ctx.fillStyle = darken(col, 0.14);                       // one cushion shade, away from the light
  ctx.fillRect(x - w / 2, y + h * 0.12, w, h);
  ctx.fillStyle = alpha(lighten(col, 0.6), 0.45);          // the highlight, top left
  rr(ctx, x - w / 2 + 5, y - h / 2 + 4, w * 0.42, h * 0.24, 4);
  ctx.fill();
  ctx.restore();
  rr(ctx, x - w / 2, y - h / 2, w, h, r);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = darken(col, 0.45);
  ctx.stroke();
}
