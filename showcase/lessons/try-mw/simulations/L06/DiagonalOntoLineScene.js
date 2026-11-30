/**
 * DiagonalOntoLineScene - L06 s02 "The Square Root of 2" (2 beats), rebuilt on NumberLineKit.
 *   b0 d squared = 2: a small unit square with its diagonal lit (irrational tone) beside the course line 1..2;
 *      a dashed zoom box on 1.4..1.5 opens into a zoomed line 1.4..1.5 (hundredths ticks). Two chips under it:
 *      "1.4 squared = 1.96, below 2" and "1.5 squared = 2.25, above 2", each pointing at its end. Then the point
 *      root 2 (hero, irrational tone) pops in between them, at 1.41421 to scale.
 *   b1 Irrational Numbers: the line 0..2 fills with rational marks (every p/q with q up to 10, thin fraction-tone
 *      ticks, smaller q drawn taller) and root 2 lit as a point. A magnifier on 1.41..1.42 shows the marks with q
 *      up to 40 near it: the nearest, 41/29, still misses. Hero line "irrational: not p/q".
 * Drawn in a 520-wide design box scaled to the stage width; Replay / Skip in the figure. Tokens only. ASCII only.
 */
import { SvgScene, shade } from 'simulations/base/kit/SimSvg.js';
import { NUMBER_LINE_KIT_CSS, courseLine, courseLineSvg, labelAt, tokenSvg, inkOf, fillOf } from '../shared/NumberLineKit.js';

const D = 520;
const MAIN = [[{ idx: 0, dwellMs: null }], [{ idx: 1, dwellMs: null }]];
const HEIGHTS = [434, 420];
const ENDS = [2.8, 3.1];
const R2 = Math.SQRT2;
const SQ2 = '\u00b2';
const DISP = 'var(--sim-font-display, var(--sim-font))';

const CSS = NUMBER_LINE_KIT_CSS + `
.dl-btn { position: absolute; transform: translate(-50%, -50%); min-height: 44px; padding: 6px 18px; border: 2.5px solid var(--sim-stroke); cursor: pointer; white-space: nowrap;
  border-radius: calc(12px * var(--look-radius, 1)); font: 800 22px/1.1 var(--sim-font); background: var(--sim-bg-surface); color: var(--sim-label);
  box-shadow: 0 calc(3px * var(--look-lip, 1)) 0 var(--sim-stroke); }
.dl-btn:active { transform: translate(-50%, calc(-50% + 3px)); box-shadow: none; }
.dl-btn:focus-visible { outline: 3px solid var(--sim-accent); outline-offset: 3px; }
`;

const f1 = (v) => Number(v).toFixed(1);
const btn = (act, label, x, y) => `<button type="button" class="sv-hit dl-btn" data-act="${act}" style="left:${x.toFixed(1)}px;top:${y.toFixed(1)}px">${label}</button>`;
const txt = (x, y, fs, body, o = {}) => `<text x="${f1(x)}" y="${f1(y)}" text-anchor="${o.anchor ?? 'middle'}" style="fill:${o.col ?? 'var(--sim-label)'};font:${o.w ?? 800} ${fs}px ${DISP};${o.style ?? ''}">${body}</text>`;
const pop = (on, d, inner) => (on ? `<g class="nlk-pop" style="--d:${d.toFixed(2)}s">${inner}</g>` : inner);
const fade = (on, d, inner, dur = 0.4) => (on ? `<g class="nlk-fade" style="--d:${d.toFixed(2)}s;--dur:${dur}s">${inner}</g>` : inner);

/** Root 2 drawn as a radical sign (a path) and the digit, baseline y, starting at x. Width about 1.15 fs. */
function rootTwo(x, y, fs, col) {
  const d = `M${f1(x)} ${f1(y - fs * 0.4)}L${f1(x + fs * 0.12)} ${f1(y - fs * 0.47)}L${f1(x + fs * 0.27)} ${f1(y - fs * 0.02)}L${f1(x + fs * 0.5)} ${f1(y - fs * 0.86)}L${f1(x + fs * 1.14)} ${f1(y - fs * 0.86)}`;
  return `<path d="${d}" style="fill:none;stroke:${col};stroke-width:${f1(Math.max(2.5, fs * 0.075))};stroke-linejoin:round;stroke-linecap:round"/>`
    + `<text x="${f1(x + fs * 0.55)}" y="${f1(y)}" style="fill:${col};font:800 ${fs}px ${DISP}">2</text>`;
}

/** Every p/q in (lo, hi) with q <= qmax that is not a whole number, in lowest terms: [{ v, q }]. */
function rationals(lo, hi, qmax) {
  const out = [], gcd = (a, b) => (b ? gcd(b, a % b) : a);
  for (let q = 2; q <= qmax; q++) {
    for (let p = Math.ceil(lo * q); p <= Math.floor(hi * q); p++) {
      const v = p / q;
      if (v > lo && v < hi && gcd(p, q) === 1) out.push({ v, q, p });
    }
  }
  return out;
}

/** A chip: flat surface card, fraction-tone edge and lip, two lines; a small pointer on top at px. */
function chip(x, y, w, h, l1, l2, px) {
  const fr = fillOf('fraction'), edge = shade(fr, 60);
  return `<rect x="${x}" y="${y + 5}" width="${w}" height="${h}" rx="14" style="fill:${edge}"/>`
    + `<path d="M${f1(px - 12)} ${y + 1}L${f1(px)} ${y - 16}L${f1(px + 12)} ${y + 1}Z" style="fill:${edge}"/>`
    + `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" style="fill:var(--sim-bg-surface);stroke:${edge};stroke-width:3"/>`
    + txt(x + w / 2, y + 40, 32, l1)
    + txt(x + w / 2, y + 76, 26, l2, { col: 'var(--sim-label-muted)', w: 700 });
}

export class DiagonalOntoLineScene extends SvgScene {
  static WIDTH = 520;
  static HEIGHT = 434;
  static PORTRAIT_WIDTH = 390;
  static PAPER = 'graph';
  static CONTINUOUS = false;
  static BEAT_STEP_MAP = MAIN;
  static CONTROLS = [];
  static ARIA_LABEL = 'The diagonal of the unit square is the square root of 2. On the number line from 1 to 2, the part from 1.4 to 1.5 is zoomed in: 1.4 squared is 1.96, below 2, and 1.5 squared is 2.25, above 2, so the square root of 2 lies between them. Then the line from 0 to 2 fills with fractions, and the square root of 2 sits between them: no fraction lands on it. It is irrational: not p over q.';

  async setup() {
    this.going = false;
    this.pend = [];
    await super.setup();
    this._onClick = (e) => {
      const b = e.target?.closest?.('[data-act]');
      if (b) this.act(b.dataset.act);
    };
    this.root.addEventListener('click', this._onClick);
  }

  destroy() {
    this.root?.removeEventListener('click', this._onClick);
    super.destroy();
  }

  css() { return CSS; }

  stageHeight(st) { return Math.round(HEIGHTS[this.stepIndex ?? 0] * st.W / D); }

  wait(s, fn) { this.pend.push(this.after(s, fn)); }

  cancel() { for (const c of this.pend) c(); this.pend = []; }

  enter() {
    this.cancel();
    this.going = false;
    this.wait(0.2, () => this.play());
  }

  play() {
    this.cancel();
    this.going = true;
    this.repaint();
    this.wait(ENDS[this.stepIndex ?? 0] ?? 1, () => { this.going = false; this.repaint(); });
  }

  act(a) {
    if (a === 'skip' && this.going) { this.cancel(); this.going = false; this.repaint(); }
    else if (a === 'again' && !this.going) this.play();
  }

  busy() { return this.going; }

  paint(st) {
    const k = st.W / D, step = this.stepIndex ?? 0, go = this.going;
    const irr = fillOf('irrational'), irrInk = inkOf('irrational'), fr = inkOf('fraction');
    let svg = '', over = '';
    const ctl = (x, y) => (go ? btn('skip', 'Skip', x * k, y * k) : btn('again', 'Replay', x * k, y * k));
    if (step === 0) {
      // The unit square, its diagonal lit.
      const sx = 22, sy = 22, s = 84;
      svg += `<rect x="${sx}" y="${sy}" width="${s}" height="${s}" style="fill:var(--sim-bg-surface);stroke:var(--sim-label-muted);stroke-width:3"/>`;
      svg += `<line x1="${sx}" y1="${sy + s}" x2="${sx + s}" y2="${sy}" style="stroke:${irr};stroke-width:8;stroke-linecap:round"/>`;
      svg += txt(sx + s / 2, sy + s + 34, 26, 'd', { col: irrInk, style: 'font-style:italic' });
      // The line 1..2 with tenths; a small root-2 token and the zoom box on 1.4..1.5.
      const up = courseLine({ x0: 170, x1: 470, y: 68, min: 1, max: 2, step: 0.1, fs: 28 });
      svg += courseLineSvg(up, { only: [1, 2] });
      svg += tokenSvg(up.x(R2), up.y - 17, { tone: 'irrational', r: 10 });
      const bx0 = up.x(1.4), bx1 = up.x(1.5);
      svg += fade(go, 0.2, `<rect x="${f1(bx0 - 4)}" y="${up.y - 34}" width="${f1(bx1 - bx0 + 8)}" height="54" rx="6" style="fill:none;stroke:var(--sim-accent);stroke-width:3.5;stroke-dasharray:7 5"/>`);
      // The zoomed line 1.4..1.5 (hundredths), with guides from the box.
      const zl = courseLine({ x0: 50, x1: 470, y: 256, min: 1.4, max: 1.5, step: 0.01, fs: 30 });
      const guides = `<line x1="${f1(bx0 - 4)}" y1="${up.y + 20}" x2="${zl.x0}" y2="${zl.y - 18}" style="stroke:var(--sim-label-muted);stroke-width:2.5;stroke-dasharray:6 6"/>`
        + `<line x1="${f1(bx1 + 4)}" y1="${up.y + 20}" x2="${zl.x1}" y2="${zl.y - 18}" style="stroke:var(--sim-label-muted);stroke-width:2.5;stroke-dasharray:6 6"/>`;
      svg += fade(go, 0.4, guides);
      svg += fade(go, 0.7, courseLineSvg(zl, { only: [] })
        + labelAt(zl, 1.4, '1.4', { kind: 'fraction', fs: 30 }) + labelAt(zl, 1.5, '1.5', { kind: 'fraction', fs: 30 }));
      // The two chips: 1.4 squared below 2, 1.5 squared above 2.
      svg += pop(go, 1.1, chip(14, 330, 240, 92, `1.4${SQ2} = 1.96`, 'below 2', zl.x(1.4)));
      svg += pop(go, 1.5, chip(266, 330, 240, 92, `1.5${SQ2} = 2.25`, 'above 2', zl.x(1.5)));
      // Root 2 between them (hero).
      const rx = zl.x(R2);
      svg += pop(go, 2.0, tokenSvg(rx, zl.y - 22, { tone: 'irrational', r: 18 }) + rootTwo(rx + 46, zl.y - 40, 60, irrInk));
      over += ctl(335, 196);
    } else {
      // Hero line.
      svg += pop(go, 2.5, txt(24, 52, 38, `irrational: not <tspan style="font-style:italic">p</tspan>/<tspan style="font-style:italic">q</tspan>`, { anchor: 'start', col: irrInk }));
      // The line 0..2 full of rational marks (q up to 10), smaller q taller.
      const nl = courseLine({ x0: 50, x1: 470, y: 168, min: 0, max: 2, step: 1, fs: 30 });
      svg += courseLineSvg(nl, {});
      const by = {};
      for (const r of rationals(0, 2, 10)) (by[r.q] ??= []).push(r);
      for (let q = 2; q <= 10; q++) {
        const hh = 34 - q * 2;
        const ticks = (by[q] ?? []).map((r) => `<rect x="${f1(nl.x(r.v) - 1)}" y="${f1(nl.y - hh)}" width="2" height="${f1(hh * 2)}" style="fill:${fr}"/>`).join('');
        svg += fade(go, 0.2 + (q - 2) * 0.1, ticks, 0.3);
      }
      // Root 2 lit: a token above the line and its label.
      const rx = nl.x(R2);
      svg += pop(go, 1.3, `<line x1="${f1(rx)}" y1="${nl.y - 50}" x2="${f1(rx)}" y2="${nl.y + 2}" style="stroke:${irr};stroke-width:4"/>`
        + tokenSvg(rx, nl.y - 62, { tone: 'irrational', r: 14 }) + rootTwo(rx + 22, nl.y - 66, 40, irrInk));
      // The magnifier: 1.41..1.42, marks with q up to 40; root 2 misses every one.
      const mx = { x: 24, y: 262, w: 472, h: 148 };
      const zl = courseLine({ x0: 60, x1: 460, y: 344, min: 1.41, max: 1.42, step: 0.01, fs: 28 });
      const box = `<rect x="${f1(rx - 9)}" y="${nl.y - 22}" width="18" height="44" rx="5" style="fill:none;stroke:var(--sim-accent);stroke-width:3"/>`
        + `<line x1="${f1(rx - 9)}" y1="${nl.y + 22}" x2="${mx.x + 150}" y2="${mx.y}" style="stroke:var(--sim-label-muted);stroke-width:2.5;stroke-dasharray:6 6"/>`
        + `<line x1="${f1(rx + 9)}" y1="${nl.y + 22}" x2="${mx.x + mx.w - 40}" y2="${mx.y}" style="stroke:var(--sim-label-muted);stroke-width:2.5;stroke-dasharray:6 6"/>`;
      let mag = `<rect x="${mx.x}" y="${mx.y}" width="${mx.w}" height="${mx.h}" rx="16" style="fill:var(--sim-bg-surface);stroke:var(--sim-accent);stroke-width:3"/>`;
      mag += courseLineSvg(zl, { only: [] });
      mag += labelAt(zl, 1.41, '1.41', { kind: 'fraction', fs: 28 }) + labelAt(zl, 1.42, '1.42', { kind: 'fraction', fs: 28 });
      for (const r of rationals(1.41, 1.42, 40)) {
        const hh = r.q <= 12 ? 26 : r.q <= 25 ? 20 : 15;
        mag += `<rect x="${f1(zl.x(r.v) - 1.5)}" y="${f1(zl.y - hh)}" width="3" height="${f1(hh * 2)}" style="fill:${fr}"/>`;
      }
      mag += labelAt(zl, 41 / 29, '41/29', { kind: 'fraction', fs: 26 });
      const zx = zl.x(R2);
      mag += `<line x1="${f1(zx)}" y1="${zl.y - 30}" x2="${f1(zx)}" y2="${zl.y + 2}" style="stroke:${irr};stroke-width:4"/>`
        + tokenSvg(zx, zl.y - 42, { tone: 'irrational', r: 13 }) + rootTwo(zx + 20, zl.y - 46, 34, irrInk);
      svg += fade(go, 1.8, box + mag, 0.5);
      over += ctl(452, 36);
    }
    return { svg: `<g transform="scale(${k.toFixed(4)})">${svg}</g>`, over };
  }

  testState() { return { step: this.stepIndex, going: this.going }; }
}
