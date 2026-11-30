/**
 * canvasFocus - the narration / Focus highlight for a CANVAS scene (narration.md sec 8a, 8c).
 *
 * A DOM or SVG scene tags its parts data-narr="<id>" and content-block's CSS dims and rings them.
 * A canvas has no elements, so the engine lays one veil canvas over the scene's canvas instead:
 * the picture recedes toward the scene's own paper colour, and a soft rounded window stays open
 * on the lit part with the same annotation ring a DOM part gets. The scene draws nothing for it.
 *
 * Scene contract (one optional method, read only while narrated):
 *   narrParts()  -> { '<id>': [x, y, w, h], ... }  rects in the scene's design px (WIDTH x HEIGHT),
 *                   for the frame just drawn (read every frame, so a moving part is followed).
 *   narrVeilColor() -> css colour (optional; SimScene gives its paper colour; default --sim-bg-deep)
 * Ids are written as literals so tools/focus-lint.mjs can read them.
 *
 * States (the focus contract, content-block _narrFocusAt):
 *   not narrated, no narrParts, or nothing lit  -> no veil (the canvas is untouched: text mode is
 *                                                  the same pixels by construction)
 *   lit ids this scene has                      -> veil with a window on each
 *   lit ids it does not have, or narr-rest       -> veil with no window (the narration is elsewhere)
 * Moving the light slides the window from the old part to the new one (MOVE_MS); the veil itself
 * fades in and out (FADE_MS). Reduced motion: both instant.
 */

const FADE_MS = 280;
const MOVE_MS = 340;
const DIM = 0.62;          // veil strength; --narr-canvas-dim on the host overrides
const RADIUS = 14;         // window corner, CSS px
const FEATHER = 7;         // soft edge of the window, CSS px
const RING_W = 2;          // the ring: same width as the DOM parts' outline
const RING_GAP = 3;        // and the same offset outside the window

const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : 1 - (1 - u) ** 3);
const lerp = (a, b, t) => a + (b - a) * t;
const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function roundRect(g, x, y, w, h, r) {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + k, y);
  g.arcTo(x + w, y, x + w, y + h, k);
  g.arcTo(x + w, y + h, x, y + h, k);
  g.arcTo(x, y + h, x, y, k);
  g.arcTo(x, y, x + w, y, k);
  g.closePath();
}

export class CanvasFocusVeil {
  /** host: the element the scene canvas sits in (#sim-canvas-host). */
  constructor(host) {
    this.host = host;
    this.el = null;
    this.g = null;
    this.scene = null;
    this.state = null;
    this.on = false;            // the veil wants to show
    this.alpha = 0;             // 0..1 shown amount (fades)
    this.wins = [];             // current windows, CSS px [{ x, y, w, h }]
    this.from = null;           // windows at the start of a move
    this.moveT0 = 0;
    this.litKey = '';
    this.last = 0;
    this.raf = 0;
    this.sig = '';
  }

  /** Called on every focus change (and after a remount) with the scene and the focus state. */
  update(scene, state) {
    this.scene = scene;
    this.state = state;
    const want = !!(state?.narrated && state.on?.length && typeof scene?.narrParts === 'function' && this.canvas());
    this.on = want;
    if (want) this.ensure();
    this.kick();
  }

  canvas() {
    const s = this.scene;
    const cv = s?.canvas || s?._canvas || this.host?.querySelector?.('canvas:not([data-narr-veil])');
    return cv?.isConnected ? cv : null;
  }

  ensure() {
    if (this.el?.isConnected) return;
    const el = document.createElement('canvas');
    el.setAttribute('data-narr-veil', '');
    el.setAttribute('data-sim-own-size', '');
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;z-index:4;display:block;';
    if (getComputedStyle(this.host).position === 'static') this.host.style.position = 'relative';
    this.host.appendChild(el);
    this.el = el;
    this.g = el.getContext('2d');
  }

  kick() {
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  /** The lit windows the scene reports now, in CSS px relative to the canvas; null = no window (all dim). */
  targets(cv) {
    let parts = {};
    try { parts = this.scene.narrParts() || {}; } catch (e) { console.error('narrParts', e); }
    const W = this.scene.constructor?.WIDTH || cv.width || 1;
    const s = cv.clientWidth / W;
    // Kept inside the canvas by the ring's room, so a part at the edge still shows its whole ring.
    const m = RING_GAP + RING_W, cw = cv.clientWidth, ch = cv.clientHeight;
    return (this.state.on || []).map((id) => parts[id]).filter((r) => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite))
      .map(([x, y, w, h]) => {
        const x0 = Math.max(m, x * s), y0 = Math.max(m, y * s);
        const x1 = Math.min(cw - m, (x + w) * s), y1 = Math.min(ch - m, (y + h) * s);
        return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
      }).filter((r) => r.w > 2 && r.h > 2);
  }

  frame(now) {
    this.raf = 0;
    const cv = this.canvas();
    if (!cv || !this.host?.isConnected) { this.hide(); return; }
    const dt = Math.min(64, now - this.last);
    this.last = now;
    const rm = reduced();
    this.alpha = rm ? (this.on ? 1 : 0) : Math.max(0, Math.min(1, this.alpha + (this.on ? 1 : -1) * dt / FADE_MS));
    if (!this.on && this.alpha <= 0) { this.hide(); return; }

    // Follow the canvas box (layout, resize, theatre): the veil covers exactly the scene canvas.
    const hr = this.host.getBoundingClientRect(), cr = cv.getBoundingClientRect();
    const cw = cr.width, ch = cr.height;
    if (!cw || !ch) { this.raf = requestAnimationFrame((t) => this.frame(t)); return; }
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const el = this.el;
    if (!el) return; // hidden (unmounted) while this frame was queued
    const left = cr.left - hr.left - this.host.clientLeft, top = cr.top - hr.top - this.host.clientTop;
    const bw = Math.round(cw * dpr), bh = Math.round(ch * dpr);
    if (el.width !== bw || el.height !== bh) { el.width = bw; el.height = bh; this.sig = ''; }
    el.style.left = `${left}px`; el.style.top = `${top}px`; el.style.width = `${cw}px`; el.style.height = `${ch}px`;

    // Windows: while lit, slide from the old part to the new one; while fading out, keep the last ones.
    if (this.on) {
      const tg = this.targets(cv);
      const key = (this.state.on || []).join('+');
      if (key !== this.litKey) {
        // A new part: start a move from where the window is (none yet: open straight on the part).
        this.from = this.wins.length && tg.length && this.alpha > 0.05 ? this.wins.map((w) => ({ ...w })) : null;
        this.moveT0 = now;
        this.litKey = key;
      }
      const u = rm || !this.from ? 1 : ease((now - this.moveT0) / MOVE_MS);
      this.wins = tg.map((t, i) => {
        const f = this.from?.[Math.min(i, this.from.length - 1)];
        return u >= 1 || !f ? t : { x: lerp(f.x, t.x, u), y: lerp(f.y, t.y, u), w: lerp(f.w, t.w, u), h: lerp(f.h, t.h, u) };
      });
      if (u >= 1) this.from = null;
    }

    const sig = `${this.alpha.toFixed(3)}|${this.wins.map((w) => `${w.x.toFixed(1)},${w.y.toFixed(1)},${w.w.toFixed(1)},${w.h.toFixed(1)}`).join(';')}`;
    if (sig !== this.sig) { this.sig = sig; this.paint(dpr, cw, ch); }
    // Keep following while lit (a moving part); stop once faded out.
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  colours() {
    const cs = getComputedStyle(this.host);
    let veil = '';
    try { veil = this.scene?.narrVeilColor?.() || ''; } catch { veil = ''; }
    if (!veil) veil = cs.getPropertyValue('--sim-bg-deep').trim() || cs.getPropertyValue('--bg-base').trim() || 'Canvas';
    const ring = cs.getPropertyValue('--sim-annot').trim() || 'Highlight';
    const dim = parseFloat(cs.getPropertyValue('--narr-canvas-dim')) || DIM;
    return { veil, ring, dim };
  }

  paint(dpr, cw, ch) {
    const g = this.g;
    const { veil, ring, dim } = this.colours();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.el.width, this.el.height);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const a = ease(this.alpha);
    // 1. The veil: the scene's paper colour over the whole picture.
    g.globalAlpha = dim * a;
    g.fillStyle = veil;
    g.fillRect(0, 0, cw, ch);
    g.globalAlpha = 1;
    if (!this.wins.length) return;
    // 2. Open the windows with a feathered edge: the shadow of an off-canvas shape punches a soft hole.
    const OFF = cw + ch + 200;
    g.save();
    g.globalCompositeOperation = 'destination-out';
    g.shadowColor = 'black';
    g.shadowBlur = FEATHER * dpr;
    g.shadowOffsetX = OFF * dpr;
    for (const w of this.wins) {
      const inset = FEATHER * 0.5;
      roundRect(g, w.x + inset - OFF, w.y + inset, w.w - 2 * inset, w.h - 2 * inset, RADIUS);
      g.fill();
    }
    g.restore();
    // 3. The ring, as on a DOM part: annotation colour, a soft glow, just outside the window.
    g.save();
    g.globalAlpha = a;
    g.strokeStyle = ring;
    g.lineWidth = RING_W;
    g.shadowColor = ring;
    g.shadowBlur = 6 * dpr;
    for (const w of this.wins) {
      roundRect(g, w.x - RING_GAP, w.y - RING_GAP, w.w + 2 * RING_GAP, w.h + 2 * RING_GAP, RADIUS + RING_GAP);
      g.stroke();
    }
    g.restore();
  }

  /** The lit window in viewport px (for scroll-into-view), or null. */
  litClientRect() {
    const cv = this.canvas();
    if (!this.on || !cv || !this.wins.length) return null;
    const cr = cv.getBoundingClientRect();
    const t = Math.min(...this.wins.map((w) => w.y)), b = Math.max(...this.wins.map((w) => w.y + w.h));
    return { top: cr.top + t, bottom: cr.top + b, height: b - t };
  }

  hide() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.alpha = 0;
    this.wins = [];
    this.from = null;
    this.litKey = '';
    this.sig = '';
    this.el?.remove();
    this.el = null;
    this.g = null;
  }

  destroy() { this.on = false; this.hide(); this.host = null; this.scene = null; }
}
