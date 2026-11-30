/**
 * The comic look's panels (Q-106, look pack comic): pure, no DOM, no fetch.
 * content-block@1 hands over its beats and media; this returns the panels a
 * story slide is drawn as, and which beat sits in which panel. Shared by the
 * block (src/plugins/blocks/content-block/comicLook.js), the validator
 * (tools/validation/block.js) and the unit tests.
 *
 * Beats come from the slide's own data, used as is:
 *   - a beat opening with `<!-- SAY id [mood] [shout] -->` (a cast character)
 *     is a speech bubble; mood `think` makes it a thought cloud, the shape
 *     word `shout` a shout bubble;
 *   - `> **The Lens says:** ...` is a caption with a kicker (the honesty line);
 *   - a beat that is one bold line is lettering (the key line, no box);
 *   - anything else is the narrator's caption box (Q-105 r3: in a cast course
 *     nobody speaks third-person narration).
 *
 * Panels are derived, then an optional `comic` hint on the block polishes
 * them (content-authoring-guide "Comic look"):
 *   comic: { cols?: 2..6, panels: [{ steps: [stepId | index...], span?, tone?,
 *     art?: "simulation" | { image: "focus:<stepId>" | "focus:full" }
 *          | { cast: "<who>/<cutout or mood>", at?: "left"|"center"|"right" }
 *          | { props: [src, src?], alt? } | "none",
 *     sfx?: [{ en, at?: top|bottom }], burst?, glow?, silence? }] }
 * Beats no hint panel names are grouped by the derived rules, in order.
 *
 * Derived rules: a new panel starts at a SAY by a different speaker, at a
 * caption after a SAY, at a lettering or Lens beat, at a beat with its own
 * reveal.focus rect, when the media changes (no media / image / simulation)
 * and after three beats. Art: a crop of the slide image (the first beat's
 * focus rect, else the whole image for the first image panel), else the
 * speaker's cutout or pose, else an unused detail of the image, else the
 * nearest speaker's pose; never the same crop or picture twice on a page.
 */

/**
 * Comic Focus on a phone held sideways (owner r10): the least width (px) of
 * the side column right of the panel. It holds the beat's line (one phrase,
 * so about 20 characters a line is comfortable) and, at its foot, the nav row
 * (Back, Next, More: 192 px plus its margins). The panel gets all the rest.
 */
export const comicSideW = (vw) => Math.round(Math.min(224, Math.max(210, vw * 0.25)));
/** ...and the widest the line's box grows in a column with room to spare (a scene the height limits). */
export const COMIC_SIDE_CAP_MAX = 300;

export const TONES = ['paper', 'gold', 'sage', 'sky', 'rose', 'night'];
const SAY_RE = /^\s*<!--\s*SAY\s+([A-Za-z][A-Za-z0-9_-]*)(?:\s+([A-Za-z][A-Za-z0-9_-]*))?(?:\s+([Ss][Hh][Oo][Uu][Tt]))?\s*-->[ \t]*(?:\r?\n[ \t]*)*/;
const LENS_RE = /^\s*>\s*\*\*\s*The Lens says:?\s*\*\*:?\s*/i;
const TITLE_RE = /^\s*\*\*([^*\n][^\n]*?)\*\*\s*$/;
const MAX_BEATS = 3;

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** One beat's kind and words. md is what the slide shows (marker removed). */
export function comicBeat(step, index, cast = null) {
  const raw = typeof step?.md === 'string' ? step.md : '';
  const base = { index, id: step?.id ?? null, md: raw, kind: 'cap', who: null, mood: null, shape: null };
  const m = SAY_RE.exec(raw);
  if (m) {
    const id = m[1].toLowerCase();
    let mood = m[2] ? m[2].toLowerCase() : null;
    let shape = m[3] ? m[3].toLowerCase() : null;
    if (!shape && mood === 'shout') { shape = mood; mood = null; }
    if (shape !== 'shout') shape = null;
    const rest = raw.slice(m[0].length);
    // A SAY for someone outside the cast reads as narration (sayBubbles.js too).
    if (rest.trim() && (!cast || cast.chars?.[id])) {
      return { ...base, md: rest, kind: 'say', who: id, mood, shape: mood === 'think' && !shape ? 'think' : shape };
    }
    return { ...base, md: rest };
  }
  if (LENS_RE.test(raw)) return { ...base, kind: 'lens', md: raw.replace(LENS_RE, '') };
  if (TITLE_RE.test(raw)) return { ...base, kind: 'title', md: raw.trim() };
  return base;
}

/** Which media a beat is shown with: 'none' | 'image' | 'sim'. */
export function mediaAt(i, { hasImage, hasSim, mediaStep, simulationStep }) {
  const from = Number.isInteger(mediaStep) ? mediaStep : 0;
  if ((!hasImage && !hasSim) || i < from) return 'none';
  if (hasImage && hasSim && Number.isInteger(simulationStep)) return i >= simulationStep ? 'sim' : 'image';
  return hasImage ? 'image' : 'sim';
}

/** The tone a speaker's panels take: the narrator sage, the others gold, rose, sky. */
export function toneFor(who, cast) {
  if (!who) return 'paper';
  if (who === 'quill') return 'sky';
  if (cast?.narrator && who === cast.narrator) return 'sage';
  const others = (cast?.order || Object.keys(cast?.chars || {})).filter((id) => id !== cast?.narrator);
  const k = Math.max(0, others.indexOf(who));
  return ['gold', 'rose', 'sky'][k % 3];
}

function rectOf(r) {
  if (!isObj(r)) return null;
  const n = ['x', 'y', 'w', 'h'].map((k) => Number(r[k]));
  if (!n.every(Number.isFinite) || n[2] <= 0 || n[3] <= 0) return null;
  return { x: n[0], y: n[1], w: n[2], h: n[3] };
}

/** Cast art for a speaker: a cutout by name, else the pose of that mood, else default. */
export function castArt(cast, who, name, at) {
  const ch = cast?.chars?.[who];
  if (!ch) return null;
  const cut = name && ch.cutouts?.[name];
  const src = cut || (name && ch.poses?.[name]) || ch.poses?.default || null;
  if (!src) return null;
  return { type: 'cast', who, src, cutout: !!cut, at: at || (who === cast?.narrator ? 'left' : 'right'), label: ch.label || who };
}

function hintArt(art, { cast, focus, hasImage }) {
  if (art === 'simulation') return { type: 'sim' };
  if (!isObj(art)) return null;
  if (typeof art.image === 'string' && hasImage) {
    const key = art.image.replace(/^focus:/, '');
    if (key === 'full') return { type: 'crop', rect: null };
    const r = rectOf(focus?.[key]);
    return r ? { type: 'crop', rect: r } : null;
  }
  if (typeof art.cast === 'string') {
    const [who, name] = art.cast.split('/');
    return castArt(cast, String(who || '').toLowerCase(), name ? String(name).toLowerCase() : null, ['left', 'center', 'right'].includes(art.at) ? art.at : null);
  }
  // Props: one or two bundle-relative pictures (cutouts of things), side by side.
  if (Array.isArray(art.props)) {
    const srcs = art.props.filter((s) => typeof s === 'string' && s.trim()).slice(0, 2);
    return srcs.length ? { type: 'props', srcs, label: typeof art.alt === 'string' ? art.alt : '' } : null;
  }
  return null;
}

// Crops a page may use when a panel has no focus rect of its own: the
// image's left, right and middle, so no two panels show the same picture.
const DETAILS = [
  { x: 0, y: 0.25, w: 0.5, h: 0.75 },
  { x: 0.5, y: 0.25, w: 0.5, h: 0.75 },
  { x: 0.2, y: 0.1, w: 0.6, h: 0.6 },
];
const FULL = { x: 0, y: 0, w: 1, h: 1 };
function overlap(a, b) {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const i = w * h;
  return i / (a.w * a.h + b.w * b.h - i);
}
/** A crop not shown yet on this page (no other crop covers most of it). */
function freshCrop(ctx, r) {
  const rr = r || FULL;
  if (ctx.crops.some((c) => overlap(c, rr) > 0.55)) return null;
  ctx.crops.push(rr);
  return { type: 'crop', rect: r };
}
function freshCast(ctx, a) {
  if (!a || ctx.casts.has(a.src)) return null;
  ctx.casts.add(a.src);
  return a;
}

/**
 * Auto art for a derived panel, never repeating a crop or a cast picture on
 * the page: the panel's own focus rect, else the whole image (first image
 * panel), else the speaker's cutout or pose, else an unused detail of the
 * image, else the nearest speaker's default pose (a caption-only panel).
 */
function autoArt(p, k, all, beats, ctx) {
  const image = p.media === 'image';
  if (image) {
    for (const i of p.beats) {
      const r = rectOf(ctx.focus?.[beats[i].id]);
      const a = r && freshCrop(ctx, r);
      if (a) return a;
    }
    if (!ctx.usedFull) { ctx.usedFull = true; const a = freshCrop(ctx, null); if (a) return a; }
  }
  const say = p.beats.map((i) => beats[i]).find((b) => b.kind === 'say');
  if (say) {
    const a = freshCast(ctx, castArt(ctx.cast, say.who, say.mood, null)) || freshCast(ctx, castArt(ctx.cast, say.who, null, null));
    if (a) return a;
  }
  if (image) {
    for (const r of DETAILS) { const a = freshCrop(ctx, r); if (a) return a; }
  }
  if (p.media === 'sim') return null;
  for (let d = 1; d < all.length; d++) {
    for (const j of [k + d, k - d]) {
      const q = all[j];
      const who = q && q.beats.map((i) => beats[i]).find((b) => b.kind === 'say')?.who;
      if (!who) continue;
      const a = freshCast(ctx, castArt(ctx.cast, who, null, null)) || freshCast(ctx, castArt(ctx.cast, who, 'think', null));
      if (a) return a;
    }
  }
  return null;
}

/**
 * @param {object} o
 * @param {Array<{id, md}>} o.steps        the block's beats (splitSteps)
 * @param {boolean} [o.hasImage]
 * @param {boolean} [o.hasSim]
 * @param {number} [o.mediaStep]
 * @param {number} [o.simulationStep]
 * @param {object} [o.focus]               reveal.focus (step id -> rect)
 * @param {object} [o.hint]                the block's `comic` field
 * @param {object} [o.cast]                CourseCast.active() (chars, narrator, order)
 * @returns {{ beats, panels, panelOf: number[], cols: number|null }}
 */
export function comicPanels({ steps = [], hasImage = false, hasSim = false, mediaStep, simulationStep, focus = null, hint = null, cast = null } = {}) {
  const beats = steps.map((s, i) => comicBeat(s, i, cast));
  const media = { hasImage, hasSim, mediaStep, simulationStep };
  const ids = new Map(beats.map((b) => [b.id, b.index]).filter(([id]) => id != null));
  const ctx = { cast, focus, hasImage, usedFull: false, crops: [], casts: new Set() };

  // Hint panels: each beat at most once; unknown steps are dropped (the validator says so).
  const hinted = new Map();
  const hintPanels = [];
  for (const hp of (isObj(hint) && Array.isArray(hint.panels) ? hint.panels : [])) {
    if (!isObj(hp) || !Array.isArray(hp.steps)) continue;
    const idx = hp.steps.map((s) => (Number.isInteger(s) ? s : ids.get(s))).filter((i) => Number.isInteger(i) && i >= 0 && i < beats.length && !hinted.has(i));
    if (!idx.length) continue;
    idx.sort((a, b) => a - b);
    const p = { beats: idx, hint: hp, media: mediaAt(idx[0], media) };
    idx.forEach((i) => hinted.set(i, p));
    hintPanels.push(p);
  }

  const panels = [];
  let cur = null;
  const emitted = new Set();
  for (const b of beats) {
    const hp = hinted.get(b.index);
    if (hp) {
      if (!emitted.has(hp)) { emitted.add(hp); panels.push(hp); }
      cur = null;
      continue;
    }
    const m = mediaAt(b.index, media);
    const hasRect = m === 'image' && !!rectOf(focus?.[b.id]);
    const speaker = cur?.speaker || null;
    const fresh = !cur
      || cur.media !== m
      || cur.title || cur.lens
      || b.kind === 'title' || b.kind === 'lens'
      || cur.beats.length >= MAX_BEATS
      || (b.kind === 'say' && speaker && speaker !== b.who)
      || (b.kind !== 'say' && !!speaker)
      || (b.kind !== 'say' && hasRect);
    if (fresh) {
      cur = { beats: [], media: m, speaker: null, title: false, lens: false };
      panels.push(cur);
    }
    cur.beats.push(b.index);
    if (b.kind === 'say') cur.speaker = b.who;
    if (b.kind === 'title') cur.title = true;
    if (b.kind === 'lens') cur.lens = true;
  }

  const panelOf = new Array(beats.length).fill(-1);
  panels.forEach((p, k) => p.beats.forEach((i) => { panelOf[i] = k; }));
  // Art: hinted panels first, so derived panels pick around them.
  const arts = panels.map((p) => {
    const h = p.hint || {};
    const a = h.art !== undefined ? hintArt(h.art, ctx) : null;
    if (a?.type === 'crop') { ctx.crops.push(a.rect || FULL); if (!a.rect) ctx.usedFull = true; }
    if (a?.type === 'cast') ctx.casts.add(a.src);
    return a;
  });
  // Then panels with a speaker or a picture of their own, then words-only panels (which borrow).
  const own = (p) => p.media === 'image' || p.beats.some((i) => beats[i].kind === 'say');
  for (const first of [true, false]) {
    panels.forEach((p, k) => { if (own(p) === first && !arts[k] && p.hint?.art !== 'none') arts[k] = autoArt(p, k, panels, beats, ctx); });
  }
  let quiet = 0;
  const out = panels.map((p, k) => {
    const h = p.hint || {};
    const art = arts[k];
    const say = p.beats.map((i) => beats[i]).find((b) => b.kind === 'say');
    const title = p.beats.some((i) => beats[i].kind === 'title');
    let tone = TONES.includes(h.tone) ? h.tone : null;
    if (!tone) {
      if (art?.type === 'crop') tone = 'night';
      else if (title) tone = 'gold';
      else if (say) tone = toneFor(say.who, cast);
      else tone = (quiet++ % 2) ? 'rose' : 'paper';
    }
    const sfxIn = (Array.isArray(h.sfx) ? h.sfx : []).filter((s) => typeof (typeof s === 'string' ? s : s?.en) === 'string' && (s.en || s).trim()).slice(0, 3);
    const sfx = sfxIn.map((s) => (typeof s === 'string' ? s : s.en));
    const sfxAt = sfxIn.map((s) => (['top', 'bottom'].includes(s?.at) ? s.at : null));
    const span = Number.isInteger(h.span) && h.span >= 1 && h.span <= 6 ? h.span : null;
    return {
      id: `p${k + 1}`, beats: p.beats, media: p.media, art, tone, sfx, sfxAt, span,
      burst: !!h.burst || (!!say && say.shape === 'shout'), glow: !!h.glow, title,
      silence: !!h.silence,
      speaker: say?.who || (art?.type === 'cast' ? art.who : null),
    };
  });
  const cols = isObj(hint) && Number.isInteger(hint.cols) && hint.cols >= 1 && hint.cols <= 6 ? hint.cols : null;
  return { beats, panels: out, panelOf, cols };
}

/**
 * Spans for a page of panels on a grid of `cols` columns: rows of up to three
 * panels ([2,1,1] on four columns), a last row of two as [2,2], one alone
 * full width. A panel's own `span` wins; a row is closed once it is full.
 */
export function pageSpans(panels, cols = 4) {
  const n = panels.length;
  const out = [];
  if (panels.some((p) => p.span)) {
    let used = 0;
    for (const p of panels) {
      const s = Math.min(cols, p.span || 1);
      if (used + s > cols) used = 0;
      out.push(s);
      used = (used + s) % cols;
    }
    return out;
  }
  const rows = [];
  let left = n;
  while (left > 0) {
    const take = left === 4 ? 2 : Math.min(3, left);
    rows.push(take);
    left -= take;
  }
  // Two columns (a narrow page, r3): a full-width panel, then a pair, and so on.
  if (cols <= 3) {
    let full = true;
    for (let k = 0; k < n; k++) {
      const alone = full || k === n - 1;
      out.push(alone ? cols : Math.ceil(cols / 2));
      if (alone) full = false;
      else { out.push(Math.floor(cols / 2) || 1); k++; full = true; }
    }
    return out.slice(0, n);
  }
  for (const r of rows) {
    if (r === 1) out.push(cols);
    else if (r === 2) out.push(Math.ceil(cols / 2), Math.floor(cols / 2));
    else { const a = cols - 2 * Math.floor(cols / 4); out.push(a, Math.floor(cols / 4), Math.floor(cols / 4)); }
  }
  return out;
}

/** Rows a page of panels takes on a grid of `cols` columns. */
export function pageRows(spans, cols = 4) {
  let rows = 0;
  let used = cols;
  for (const s of spans) {
    if (used + s > cols) { rows++; used = 0; }
    used += s;
  }
  return rows;
}
