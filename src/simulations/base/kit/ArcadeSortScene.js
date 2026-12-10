/**
 * ArcadeSortScene - catch and sort: classify an item into one of 2-6 groups.
 * One item moves at a time (the next one waits in the corner); tap the bin it
 * belongs in before it gets away. A wrong bin shows why and the SAME item keeps
 * going; letting it get away costs a heart and it comes back later. Bins swap
 * places every few items, so a position is never the cue - the label is.
 * Items are drawn in one neutral colour: a colour must never give the answer.
 * Shared behaviour (pace, why card, mix-ups, boss round, HUD): ArcadeScene.
 *
 * Skins (CONFIG.skin), same rules, different world:
 *   'sky'  (default) items fall from the sky into bins standing on the grass (igloos on the ice,
 *          in the polar world: a friend at each door catches what is his)
 *   'belt' items ride a conveyor belt towards a trapdoor; crates wait below
 *
 * CONFIG = {
 *   title: 'Energy catcher',
 *   groups: [{ id: 'kinetic', label: 'Kinetic', tone?: 1-8, why?: 'energy of motion' }],
 *   items:  [{ name: 'A rolling ball', is: 'kinetic' | ['kinetic', ...], art?, why?, myth? }],
 *   skin?: 'sky', rounds?: 12, lives?: 3, relaxed?: false, fall?: 8 (seconds at the start),
 *   shuffleEvery?: 5, how?: 'one line that replaces the default how-to', boss?: true,
 * }
 * Set-piece hooks (a course's own world, ArcadeScene header): drawBin(ctx, c, o) draws one bin (o: x, y, w, h,
 * col, label, glow 0..1, mood, crate, world, lit, t, group; the base registers the tap), drawBelt(ctx, c, t) the belt.
 * why: an item's own `why` wins, else its group's. Do not give items art that
 * names their group (a "KE" badge on a kinetic item gives the answer away).
 */
import { lookOf } from './lookProfile.js';
import { ArcadeScene, itemName, shuffle, HUD_H, drawIgloo } from './ArcadeScene.js';
import { W, rr, font, mix, alpha, lighten, darken, drawFace, blob, drawFloor, clamp } from './SimLook.js';

const BIN_Y = 410, BIN_H = 96;
const SKINS = {
  sky: { land: 392, how: 'Tap the bin each falling item belongs in before it lands.', gone: 'It landed!' },
  belt: { land: W - 70, how: 'Tap the crate each item belongs in before the belt drops it.', gone: 'Off the end of the belt!' },
};
const BELT_Y = 280;

export class ArcadeSortScene extends ArcadeScene {
  static KIND = 'Catch and sort';
  static HOW = SKINS.sky.how;
  static ARIA_LABEL = 'A sorting game: items arrive one at a time; tap the group each belongs in before it gets away.';
  static DEFAULTS = { fall: 8, shuffleEvery: 5, skin: 'sky' };

  checkConfig(cfg) {
    const p = [];
    cfg.how = cfg.how || SKINS[cfg.skin]?.how;
    if (!SKINS[cfg.skin]) p.push(`CONFIG.skin must be one of ${Object.keys(SKINS).join(', ')}`);
    const groups = cfg.groups || [];
    if (groups.length < 2 || groups.length > 6) p.push('CONFIG.groups needs 2-6 groups');
    const ids = new Set();
    for (const g of groups) {
      if (!g.id || !g.label) p.push(`group ${JSON.stringify(g)} needs id and label`);
      if (ids.has(g.id)) p.push(`duplicate group id ${g.id}`);
      ids.add(g.id);
    }
    const items = cfg.items || [];
    if (items.length < 4) p.push('CONFIG.items needs at least 4 items');
    for (const it of items) {
      if (!it.name) p.push(`item ${JSON.stringify(it).slice(0, 60)} needs a name`);
      const is = [].concat(it.is || []);
      if (!is.length || is.some((g) => !ids.has(g))) p.push(`item "${it.name}": "is" must name group id(s) from CONFIG.groups (got ${JSON.stringify(it.is)})`);
    }
    for (const g of groups) if (!items.some((it) => [].concat(it.is).includes(g.id))) p.push(`group "${g.id}" has no items`);
    return p;
  }

  get skin() { return SKINS[this.cfg.skin] || SKINS.sky; }
  menuSample() { return (this.cfg.items || []).slice(0, 3); }
  menuTint(c) { return c.accent; }

  beginRun(run) {
    const cfg = this.cfg;
    run.queue = this.balanced(cfg.items, (it) => [].concat(it.is)[0], Math.min(cfg.rounds, cfg.items.length * 2));
    const bins = cfg.groups.map((g) => ({ g, x: 0, tx: 0, flash: 0, sad: 0 }));
    this.play = { bins, cur: null, fly: null, sorted: 0, belt: 0 };
    this._layoutBins(true);
    this._next();
  }

  _layoutBins(snap) {
    const bins = this.play.bins;
    const n = bins.length, gap = 10, bw = (W - 24 - gap * (n - 1)) / n;
    bins.forEach((b, i) => { b.w = bw; b.tx = 12 + i * (bw + gap); if (snap) b.x = b.tx; });
  }

  _next() {
    const item = this.run.queue.shift();
    if (!item) { this.play.cur = null; return; }
    this.play.cur = this.cfg.skin === 'belt'
      ? { item, x: 90, y: BELT_Y - 34, age: 0 }
      : { item, x: 210 + Math.random() * 160, y: HUD_H + 36, age: 0 };   // clear of Quill at the left and the next preview at the right
  }

  _groupOf(item) { return this.cfg.groups.find((g) => [].concat(item.is).includes(g.id)); }
  _why(item) { return item.why || this._groupOf(item)?.why || ''; }

  tickPlay(d, real) {
    const pl = this.play;
    pl.belt += d * 60;
    for (const b of pl.bins) {
      b.x += (b.tx - b.x) * Math.min(1, real * 16);
      b.flash = Math.max(0, b.flash - real * 1.6);
      b.sad = Math.max(0, b.sad - real);
    }
    if (pl.fly) {
      pl.fly.t += real / 0.32;
      if (pl.fly.t >= 1) {
        pl.fly = null;
        pl.sorted += 1;
        if (this.cfg.shuffleEvery > 0 && pl.sorted % this.cfg.shuffleEvery === 0) { pl.bins = shuffle(pl.bins); this._layoutBins(false); }
        if (this.itemDone()) this._next();
      }
      return;
    }
    const cur = pl.cur;
    if (!cur) return;
    cur.age += real;
    const belt = this.cfg.skin === 'belt';
    if (belt) cur.x += ((this.skin.land - 90) / this.cfg.fall) * d;
    else cur.y += ((this.skin.land - (HUD_H + 36)) / this.cfg.fall) * d;
    if ((belt ? cur.x : cur.y + 30) >= this.skin.land) {
      const g = this._groupOf(cur.item);
      pl.cur = null;
      this.slip({ item: cur.item, title: this.skin.gone, said: 'let it get away', answer: `${itemName(cur.item)} goes in ${g.label}`, why: this._why(cur.item), x: cur.x, y: cur.y, group: g });
    }
  }

  afterWhy(w) { if (w.lostLife && !this.play.cur && !this.play.fly) this._next(); }

  onHit(id, data) {
    if (id !== 'bin') return;
    const pl = this.play;
    const cur = pl.cur;
    if (!cur || pl.fly) return;
    const b = pl.bins[data];
    const g = this._groupOf(cur.item);
    const bx = b.x + b.w / 2, by = BIN_Y + BIN_H / 2;
    if ([].concat(cur.item.is).includes(b.g.id)) {
      this.right(bx, BIN_Y - 10, cur.item);
      b.flash = 1;
      const at = cur.at ?? cur;   // where the card was last drawn (a bigger card rides its own path)
      pl.fly = { item: cur.item, x0: at.x, y0: at.y, x1: bx, y1: by, t: 0 };
      pl.cur = null;
    } else {
      b.sad = 1.2;
      this.wrongTry({ item: cur.item, said: b.g.label, answer: `${itemName(cur.item)} goes in ${g.label}`, why: this._why(cur.item), x: bx, y: by, group: g });
    }
  }

  /** While the why card is up, the right bin shines through the dimming. */
  whyHint(ctx, c, w) {
    const i = this.play.bins.findIndex((b) => b.g === w.group);
    if (i >= 0) this._drawBin(ctx, c, this.play.bins[i], i, this.clock, true);
  }

  floeY() { return BIN_Y + 30; }

  /** The streak / speed sign sits between the HUD and the belt's top rim, never over a riding card (P-095), and
   *  left of the "next" preview card in the top right corner (P-100). */
  signZone() {
    if (this.cfg.skin !== 'belt') return null;
    return { y0: HUD_H + 2, y1: BELT_Y - 34 - 52, x0: 20, x1: W - 100 - 172 / 2 - 14 };
  }

  drawPlay(ctx, c, t) {
    const pl = this.play;
    if (this.cfg.skin === 'belt') this.drawBelt(ctx, c, t);
    else this._drawSkySet(ctx, c, t);
    // Quill waits behind the first bin, watching what falls
    this.drawMascot(ctx, c, t, { x: 58, y: BIN_Y + 34, h: 124, lookAt: pl.cur ? { x: (pl.cur.at ?? pl.cur).x, y: (pl.cur.at ?? pl.cur).y } : null });
    pl.bins.forEach((b, i) => this._drawBin(ctx, c, b, i, t));
    const nextItem = this.run.queue[0];
    if (nextItem && this.phase !== 'end') {
      ctx.font = font(c, 700, Math.max(13, this.cssPx(14)));
      ctx.fillStyle = c.label;
      ctx.textAlign = 'right';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = c.bgDeep;   // a page-colour halo: the word reads over any sky (P-108)
      ctx.lineWidth = 4;
      ctx.strokeText('next', W - 16, HUD_H + 16);
      ctx.fillText('next', W - 16, HUD_H + 16);
      ctx.textAlign = 'left';
      // the waiting card shows its words only when they fit whole on one line at the 14 px floor; else face down (P-108)
      const peek = this._peekFit(ctx, c, nextItem);
      this.drawToken(ctx, c, nextItem, W - 100, HUD_H + 46, 172, 44, { alpha: 0.75, t, tint: c.accent, maxLines: 1, ...(peek ? { fit: peek } : { label: '' }) });
    }
    if (pl.cur) {
      const cur = pl.cur;
      const belt = this.cfg.skin === 'belt';
      const sway = belt ? Math.sin(cur.age * 9) * 0.015 : Math.sin(cur.age * 2.2) * 0.05;
      const pop = Math.min(1, cur.age / 0.25);
      const k = this.sortCard(ctx, c, cur.item), at = this._cardAt(cur, k);
      cur.at = at;
      this.drawToken(ctx, c, cur.item, at.x, at.y, k.w, k.h, { glow: true, t, tilt: sway, scale: 0.6 + 0.4 * pop, tint: c.accent, fit: k.fit });
    }
    if (pl.fly) {
      const f = pl.fly, u = f.t, e = u * u;
      const x = f.x0 + (f.x1 - f.x0) * e, y = f.y0 + (f.y1 - f.y0) * e - Math.sin(u * Math.PI) * 40;
      const k = this.sortCard(ctx, c, f.item);
      this.drawToken(ctx, c, f.item, x, y, k.w, k.h, { scale: 1 - 0.55 * u, t, tint: c.accent, mood: 'happy', fit: k.fit });
    }
  }

  /**
   * The moving card's size and words (P-108): every word shows, never cut, at 14 CSS px or more on this screen.
   * The card starts 224 x 66 (the old card, same text for short names) and grows wider, then taller, for a
   * longer sentence. -> { w, h, fit: { lines, size } }. Cached per name and text floor.
   */
  sortCard(ctx, c, item) {
    const name = itemName(item), min = Math.max(12, this.cssPx(14));
    const key = `${name}|${min}|${c.bgDeep}`;
    this._sortCards ??= new Map();
    let k = this._sortCards.get(key);
    if (k) return k;
    const top = Math.max(18, min), gap = 2, pad = 12;
    const textW = (w, h) => w - (8 + 2 * Math.min(h * 0.36, 26) + 8) - 10;   // drawToken's text column beside the art disc
    for (const lines of [2, 3, 4]) {
      for (let w = 224; w <= 560; w += 28) {
        const f = this.fitText(ctx, c, name, textW(w, 66), top, min, 800, false, lines);
        if (f.size < min || f.lines.some((l) => l.endsWith('...'))) continue;
        const h = Math.max(66, f.lines.length * (f.size + gap) + 2 * pad);
        const f2 = this.fitText(ctx, c, name, textW(w, h), top, min, 800, false, lines);
        if (f2.size < min || f2.lines.some((l) => l.endsWith('...'))) continue;
        k = { w, h: Math.max(66, f2.lines.length * (f2.size + gap) + 2 * pad), fit: f2 };
        break;
      }
      if (k) break;
    }
    if (!k) {   // still too long: every word, as many lines as it takes, at the floor
      ctx.font = font(c, 800, min);
      const lines = [];
      let cur = '';
      for (const wd of name.split(/\s+/).filter(Boolean)) {
        const nx = cur ? `${cur} ${wd}` : wd;
        if (ctx.measureText(nx).width <= textW(560, 120) || !cur) cur = nx; else { lines.push(cur); cur = wd; }
      }
      if (cur) lines.push(cur);
      k = { w: 560, h: lines.length * (min + gap) + 2 * pad, fit: { lines, size: min } };
    }
    this._sortCards.set(key, k);
    return k;
  }

  /** Where the moving card is drawn: its run (cur.x / cur.y) mapped so a bigger card keeps the old card's start and end edges. */
  _cardAt(cur, k) {
    if (this.cfg.skin === 'belt') {
      const a = 90 + (k.w - 224) / 2, b = this.skin.land - (k.w - 224) / 2;
      const u = (cur.x - 90) / (this.skin.land - 90);
      return { x: k.w > 224 ? a + (b - a) * u : cur.x, y: cur.y };
    }
    const y0 = HUD_H + 36, y1 = this.skin.land - 30;
    const a = y0 + (k.h - 66) / 2, b = y1 - (k.h - 66) / 2;
    const u = (cur.y - y0) / (y1 - y0);
    const x = clamp(cur.x, k.w / 2 + 8, W - k.w / 2 - 8);
    return { x, y: k.h > 66 ? a + (b - a) * u : cur.y };
  }

  /** The "next" card's words when they fit whole on one line at the floor, else null (drawn face down). */
  _peekFit(ctx, c, item) {
    const min = Math.max(12, this.cssPx(14));
    const f = this.fitText(ctx, c, itemName(item), 172 - (8 + 2 * Math.min(44 * 0.36, 26) + 8) - 10, Math.max(Math.min(18, 44 * 0.36), min), min, 800, false, 1);
    return f.lines.length === 1 && f.size >= min && !f.lines[0].endsWith('...') ? f : null;
  }

  _drawSkySet(ctx, c, t) {
    if (lookOf().backdrop === 'flat') {                     // a plain field: the drop line and the bins are the whole set
      drawFloor(ctx, c, BIN_Y + 30, { seams: false });
      ctx.strokeStyle = alpha(c.bad, 0.45);
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, this.skin.land); ctx.lineTo(W, this.skin.land); ctx.stroke();
      ctx.setLineDash([]);
      return;
    }
    if (this.arcadeWorld()) {                               // the polar world is the set: only the drop line
      ctx.strokeStyle = alpha(c.bad, 0.45);
      ctx.setLineDash([10, 8]);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(0, this.skin.land); ctx.lineTo(W, this.skin.land); ctx.stroke();
      ctx.setLineDash([]);
      return;
    }
    // flat clouds drifting behind, a sun, and grass the bins stand on
    // the sun is literal light: a warm disc with a lighter core, rays that turn slowly
    const sx = 70, sy = HUD_H + 110;
    ctx.fillStyle = mix(c.bgDeep, c.warning, 0.18);
    for (let k = 0; k < 10; k++) {
      const a = t * 0.2 + (k * Math.PI) / 5;
      ctx.beginPath(); ctx.moveTo(sx, sy);
      ctx.arc(sx, sy, 70, a - 0.12, a + 0.12); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = mix(c.bgDeep, c.warning, 0.7);
    ctx.beginPath(); ctx.arc(sx, sy, 28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = mix(c.warning, c.label, 0.4);
    ctx.beginPath(); ctx.arc(sx - 7, sy - 7, 10, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 4; i++) {
      const x = ((i * 190 + t * (8 + i * 3)) % (W + 200)) - 100;
      const y = HUD_H + 70 + (i % 2) * 120 + i * 18;
      blob(ctx, x, y, 62 - i * 6, 20, 7, 0.12, i);
      ctx.fillStyle = mix(c.bgDeep, c.label, 0.14 + (i % 2) * 0.05);
      ctx.fill();
    }
    drawFloor(ctx, c, BIN_Y + 30, { col: mix(c.bgSurface, c.s3, 0.25), seams: false });
    ctx.strokeStyle = alpha(c.bad, 0.45);
    ctx.setLineDash([10, 8]);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, this.skin.land); ctx.lineTo(W, this.skin.land); ctx.stroke();
    ctx.setLineDash([]);
  }

  /** The belt skin's set: the conveyor, the drop at its end (a course may override it). */
  drawBelt(ctx, c, t) {
    const pl = this.play;
    // the field-guide conveyor: a framed belt with sliding diagonal treads and two roller holes
    const x0 = 14, x1 = W - 70, bh = 104, y = BELT_Y - 34 - bh / 2, r = 14;
    ctx.fillStyle = c.track;
    rr(ctx, x0, y, x1 - x0, bh, r); ctx.fill();
    ctx.save();
    rr(ctx, x0, y, x1 - x0, bh, r); ctx.clip();
    ctx.fillStyle = alpha(c.stroke, 0.4);
    for (let k = x0 - bh - 40 + (pl.belt % 40); k < x1; k += 40) {
      ctx.beginPath();
      ctx.moveTo(k, y); ctx.lineTo(k + 20, y); ctx.lineTo(k + 20 + bh, y + bh); ctx.lineTo(k + bh, y + bh);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = c.stroke;
    ctx.lineWidth = 3;
    rr(ctx, x0 + 1.5, y + 1.5, x1 - x0 - 3, bh - 3, r - 1); ctx.stroke();
    for (const rx of [x0 + 18, x1 - 18]) {
      ctx.beginPath(); ctx.arc(rx, y + bh / 2, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = c.bgDeep; ctx.fill();
      ctx.strokeStyle = c.stroke; ctx.lineWidth = 3; ctx.stroke();
    }
    // the drop at the end: a hatched gap, a notch of danger
    const tx = x1 + 8, tw = W - 10 - tx;
    ctx.fillStyle = alpha(c.bad, 0.18);
    rr(ctx, tx, y, tw, bh, r); ctx.fill();
    ctx.save();
    rr(ctx, tx, y, tw, bh, r); ctx.clip();
    ctx.fillStyle = alpha(c.bad, 0.55);
    for (let k = tx - bh; k < tx + tw; k += 22) {
      ctx.beginPath();
      ctx.moveTo(k, y); ctx.lineTo(k + 10, y); ctx.lineTo(k + 10 + bh, y + bh); ctx.lineTo(k + bh, y + bh);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = c.bad;
    ctx.lineWidth = 3;
    rr(ctx, tx + 1.5, y + 1.5, tw - 3, bh - 3, r - 1); ctx.stroke();
    if (!this.arcadeWorld()) drawFloor(ctx, c, BIN_Y + 30, { col: mix(c.bgSurface, c.stroke, 0.35), seams: true });
  }

  _drawBin(ctx, c, b, i, t, lit = false) {
    const g = b.g;
    const col = this.tone(g.tone ?? g.id);
    const crate = this.cfg.skin === 'belt';
    const x = b.x, y = BIN_Y + (b.flash > 0 ? -10 * Math.sin(Math.min(1, b.flash) * Math.PI) : 0), w = b.w, h = BIN_H;
    if (lit) {
      ctx.fillStyle = alpha(c.good, 0.35 + 0.2 * Math.sin(t * 8));
      rr(ctx, x - 8, y - 8, w + 16, h + 16, 22); ctx.fill();
    }
    const mood = b.flash > 0.2 ? 'happy' : b.sad > 0 ? 'oops' : 'smile';
    this.drawBin(ctx, c, { x, y, w, h, col, label: g.label, glow: Math.min(1, b.flash), mood, crate, world: this.arcadeWorld(), lit, t: t + i, group: g, bin: b });
    if (!lit) this.hit('bin', { x, y: y - 6, w, h: h + 12 }, i);
  }

  /**
   * One bin (a crate on the belt skin): o = { x, y, w, h, col, label, glow, mood, crate, world, lit, t, group, bin }.
   * Default: an igloo in the arcade world, else the field-guide bin. A course's world draws its own.
   */
  drawBin(ctx, c, o) {
    const { x, y, w, h, col, mood, crate } = o;
    if (!crate && o.world) { this._drawIgloo(ctx, c, o.bin, x, y, w, col, mood, o.t); return; }
    const { bin: b, group: g, t } = o;
    // the field-guide bin button: flat deep fill, tone rim, solid tone lip
    const rad = crate ? 10 : 18;
    ctx.fillStyle = col;
    if (lookOf().lip > 0) { rr(ctx, x, y + 5, w, h, rad); ctx.fill(); }
    ctx.fillStyle = mix(mix(c.bgDeep, col, 0.1), c.good, Math.min(1, b.flash) * 0.45);
    rr(ctx, x, y, w, h, rad); ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.5;
    rr(ctx, x + 1.25, y + 1.25, w - 2.5, h - 2.5, rad - 1); ctx.stroke();
    if (!crate && lookOf().lip > 0) {
      ctx.fillStyle = darken(col, 0.55);
      rr(ctx, x + 8, y - 4, w - 16, 12, 6); ctx.fill();
    }
    const fc = lighten(col, 0.3);
    ctx.fillStyle = fc;
    ctx.beginPath(); ctx.arc(x + w / 2, y + 30, 19, 0, Math.PI * 2); ctx.fill();
    drawFace(ctx, x + w / 2, y + 31, 17, { col: fc, c, mood, t });
    const f = this.fitText(ctx, c, g.label, w - 14, 18, 13, 800, true);
    ctx.font = font(c, 800, f.size, true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    f.lines.forEach((l, k) => ctx.fillText(l, x + w / 2, y + 68 + (k - (f.lines.length - 1) / 2) * (f.size + 2)));
    ctx.textAlign = 'left';
  }

  /** The bin as an igloo: the group's sign across the dome, a friend peeking from the tunnel (his face is the bin's mood). */
  _drawIgloo(ctx, c, b, x, y, w, col, mood, t) {
    const g = b.g;
    const ih = clamp(w * 0.75, 60, 84), base = y + BIN_H - 6, cx = x + w / 2, iw = Math.min(w - 8, 240);
    drawIgloo(ctx, c, { x: cx, base, w: iw, h: ih, col, glow: Math.min(1, b.flash), mood, t });
    const sw = Math.min(w - 4, iw + 2);
    const f = this.fitText(ctx, c, g.label, sw - 10, 17, 13, 800, true);
    const sh = f.lines.length * (f.size + 2) + 12, sy = base - ih * 0.6 + 13 - sh;
    ctx.fillStyle = darken(col, 0.45);
    rr(ctx, cx - sw / 2, sy + 3, sw, sh, 8); ctx.fill();
    ctx.fillStyle = mix(mix(c.bgSurface, col, 0.35), c.good, Math.min(1, b.flash) * 0.45);
    rr(ctx, cx - sw / 2, sy, sw, sh, 8); ctx.fill();
    // the sign's own rim in the group's tone, inside its box (card rule 7: panels have a rim)
    ctx.strokeStyle = mix(col, c.bgDeep, 0.15);
    ctx.lineWidth = 2.5;
    rr(ctx, cx - sw / 2 + 1.25, sy + 1.25, sw - 2.5, sh - 2.5, 7); ctx.stroke();
    ctx.font = font(c, 800, f.size, true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    f.lines.forEach((l, k) => ctx.fillText(l, cx, sy + 6 + f.size / 2 + 1 + k * (f.size + 2)));
    ctx.textAlign = 'left';
  }
}

export { SKINS as SORT_SKINS };
