/**
 * SquareDiagonalHuntScene - the setup scene of the predict blk-l06-s01 (hostRole setup), rebuilt for the course.
 * One picture for ANY beat: a unit square (two sides labelled 1, natural-number tone; a right-angle mark), its
 * diagonal d lit in the irrational tone (the hero, corner to corner), and beside it the theorem written out:
 * d squared = 1 squared + 1 squared = 2. A muted credit "Baudhayana, Shulbasutra" at the foot. No fraction, no
 * decimal, nothing that hints at an option. Drawn in a 520-wide design box scaled to the stage width. Tokens only.
 */
import { SvgScene, shade } from 'simulations/base/kit/SimSvg.js';
import { inkOf, fillOf } from '../shared/NumberLineKit.js';

const D = 520;
const H = 384;
const ONE = [[{ idx: 0, dwellMs: null }]];
const SQ2 = '\u00b2';
const DISP = 'var(--sim-font-display, var(--sim-font))';
const f1 = (v) => Number(v).toFixed(1);
const txt = (x, y, fs, body, o = {}) => `<text x="${f1(x)}" y="${f1(y)}" text-anchor="${o.anchor ?? 'middle'}" style="fill:${o.col ?? 'var(--sim-label)'};font:${o.w ?? 800} ${fs}px ${DISP};${o.style ?? ''}">${body}</text>`;
const span = (body, col) => `<tspan style="fill:${col}">${body}</tspan>`;

export class SquareDiagonalHuntScene extends SvgScene {
  static WIDTH = 520;
  static HEIGHT = H;
  static PORTRAIT_WIDTH = 390;
  static PAPER = 'graph';
  static CONTINUOUS = false;
  static BEAT_STEP_MAP = ONE;
  static BEAT_MAPS = { [Number.MAX_SAFE_INTEGER]: ONE };
  static CONTROLS = [];
  static ARIA_LABEL = 'A square with sides of 1 unit. Its diagonal d runs from corner to corner. Beside it: d squared equals 1 squared plus 1 squared, which equals 2. Credit: Baudhayana, Shulbasutra.';

  stageHeight(st) { return Math.round(H * st.W / D); }

  paint(st) {
    const k = st.W / D;
    const x0 = 62, y0 = 28, s = 250, x1 = x0 + s, y1 = y0 + s;
    const one = inkOf('positive'), irr = fillOf('irrational'), irrInk = inkOf('irrational');
    let svg = '';
    // The unit square: flat paper fill, ink edge; the two labelled sides in the natural-number tone.
    svg += `<rect x="${x0}" y="${y0}" width="${s}" height="${s}" style="fill:var(--sim-bg-surface);stroke:var(--sim-label);stroke-width:4;stroke-linejoin:round"/>`;
    svg += `<line x1="${x0}" y1="${y1}" x2="${x1}" y2="${y1}" style="stroke:${fillOf('positive')};stroke-width:7;stroke-linecap:round"/>`;
    svg += `<line x1="${x0}" y1="${y0}" x2="${x0}" y2="${y1}" style="stroke:${fillOf('positive')};stroke-width:7;stroke-linecap:round"/>`;
    svg += `<path d="M${x0} ${y1 - 26}H${x0 + 26}V${y1}" style="fill:none;stroke:var(--sim-label-muted);stroke-width:3"/>`;
    svg += txt(x0 - 26, (y0 + y1) / 2 + 15, 42, '1', { col: one });
    svg += txt((x0 + x1) / 2, y1 + 46, 42, '1', { col: one });
    // The diagonal d (hero): corner to corner, irrational tone, thin darker edge under it.
    svg += `<line x1="${x0}" y1="${y1}" x2="${x1}" y2="${y0}" style="stroke:${shade(irr, 60)};stroke-width:13;stroke-linecap:round"/>`;
    svg += `<line x1="${x0}" y1="${y1}" x2="${x1}" y2="${y0}" style="stroke:${irr};stroke-width:9;stroke-linecap:round"/>`;
    for (const [x, y] of [[x0, y1], [x1, y0]]) svg += `<circle cx="${x}" cy="${y}" r="9" style="fill:${irr};stroke:${shade(irr, 60)};stroke-width:2.5"/>`;
    svg += txt(x0 + s * 0.36, y0 + s * 0.42, 64, 'd', { col: irrInk, style: 'font-style:italic' });
    // The theorem, written out down the right side.
    const ex = 340;
    svg += txt(ex, 96, 60, `${span('d', irrInk)}${SQ2}`, { anchor: 'start', style: 'font-style:italic' });
    svg += txt(ex, 166, 38, `= ${span(`1${SQ2}`, one)} + ${span(`1${SQ2}`, one)}`, { anchor: 'start' });
    svg += txt(ex, 236, 52, '= 2', { anchor: 'start' });
    // Credit, muted.
    svg += txt(D - 20, H - 14, 26, 'Baudh\u0101yana, \u015ahulbas\u016btra', { anchor: 'end', w: 700, col: 'var(--sim-label-muted)' });
    return { svg: `<g transform="scale(${k.toFixed(4)})">${svg}</g>`, over: '' };
  }

  testState() { return { square: 1, role: this.hostRole ?? null }; }
}
