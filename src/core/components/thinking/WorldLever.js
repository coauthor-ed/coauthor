import { LitElement, html, svg, css, nothing } from 'lit';
import { EventBus } from '../../EventBus.js';

/**
 * <world-lever> - the world lever of a simulation (Q-135c S3): one tactile switch that
 * flips the scene between its counterfactual worlds (static WORLDS, SceneWorlds.js).
 * Host chrome, not scene UI: it sits with the scene's outside controls (canvas, WebGL
 * and DOM scenes alike; `compact` for a narrow bar). View only: it never touches the
 * scene. The host listens for `world-pick` and does the switch (worldTurn on its own
 * frame, then scene.setWorld(id, { source: 'lever' })), then sets `value`.
 *
 * Props:
 *   worlds   [{ id, label }]  2 or more (label: a string)
 *   value    the current world id, or null (no stop lit; the first stop takes focus)
 *   label    the group's name ('' = "Switch the world")
 *   compact  a slimmer bar (targets stay 44 px)
 *   strip    one line of host chrome joined to a scene (a phone, P-053): the glyph and the
 *            track; the name stays for screen readers and shows when there is width for it
 *   busy     true while the host turns the world (taps are ignored, aria-busy)
 * Event: `world-pick` { world, from } (bubbles, not composed: the host's own shadow root).
 *
 * Keyboard + aria: role radiogroup, one role radio per world, roving tabindex;
 * arrows/Home/End move AND pick (radio rule), Enter/Space pick the focused stop.
 * Looks (mirrored from <html data-look> onto the host; Firefox has no :host-context):
 * Quill (a rimmed track, a chunky knob with a solid lip that springs across, a lever
 * glyph that tilts toward the lit world), plain (a sober hairline switch, a flat navy
 * knob, small-caps name, a plain ease-out), comic (paper and ink, a print shadow, a
 * caption-box name, a gold knob that slams across). Reduced motion: no travel.
 */

const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const docLook = () => {
  const l = globalThis.document?.documentElement?.getAttribute('data-look');
  return l === 'plain' || l === 'comic' ? l : 'quill';
};

// Shared offscreen canvas for fast, reflow-free label width measurement (with safe Node fallback).
let _measureCtx = null;
function measureTextPx(text, font) {
  const s = String(text ?? '');
  if (!s) return 0;
  try {
    if (!_measureCtx && typeof document !== 'undefined' && typeof document.createElement === 'function') {
      _measureCtx = document.createElement('canvas')?.getContext?.('2d') || false;
    }
    if (_measureCtx) {
      _measureCtx.font = font;
      return Math.ceil(_measureCtx.measureText(s).width);
    }
  } catch { /* fallback below */ }
  return Math.ceil(s.length * 8.2);
}

/** Longest unbroken token (word) in a label, so we never pick a column width that splits words. */
function longestWord(label) {
  let best = '';
  for (const part of String(label ?? '').split(/\s+/)) {
    if (part.length > best.length) best = part;
  }
  return best;
}

/**
 * Pure layout planner for <world-lever>. Decides between:
 *   - 'segmented': classic single-row equal-width track with sliding knob (1-line or clean 2-line)
 *   - 'rail':      single-row horizontal scrollable pill rail (keeps vertical height compact)
 *   - 'wrap':      balanced multi-column tactile chip grid (<= 2 rows on wide desktop/page bars)
 *   - 'stack':     1-column vertical radio list (narrow side columns < 250px)
 */
export function chooseLeverLayout({
  count = 0,
  labelWidths = [],
  maxWordWidth = 0,
  hostWidth = 0,
  kickWidth = 0,
  strip = false,
  compact = false,
} = {}) {
  const n = Math.max(0, count | 0);
  if (n < 2) return { mode: 'segmented', inlineKick: !strip, multiline: false, cols: Math.max(1, n) };
  const maxLabelW = labelWidths.length ? Math.max(...labelWidths) : 0;
  const trackChrome = strip ? 8 : 12;
  const optPad = strip ? 14 : compact ? 18 : 22;
  const dotExtra = strip ? 0 : 14;

  // Before ResizeObserver delivers a real width, pick a safe non-cramped default.
  if (!(hostWidth > 0)) {
    if (n <= 2 && maxLabelW <= 150) return { mode: 'segmented', inlineKick: !strip, multiline: false, cols: n };
    if (strip) return { mode: n === 2 ? 'segmented' : 'rail', inlineKick: true, multiline: n === 2, cols: n };
    return { mode: 'rail', inlineKick: false, multiline: false, cols: n };
  }

  if (strip) {
    const kickHidden = hostWidth <= 250 || (n > 2 && hostWidth <= 340);
    const kickSpace = kickHidden ? 0 : (kickWidth > 0 ? kickWidth + 8 : 38);
    const slotW = (hostWidth - kickSpace - trackChrome) / n;
    // Fits on 1 crisp line in equal columns: keep the classic sliding track.
    if (slotW >= 44 && maxLabelW + optPad <= slotW) {
      return { mode: 'segmented', inlineKick: true, multiline: false, cols: n };
    }
    // Two options (even longer ones) stay side-by-side when each slot is comfortably wide (2-3 clean lines).
    if (n === 2) {
      // If hiding the glyph unlocks clean 2-column reading on narrow landscape, allow it.
      const slotNoKick = (hostWidth - trackChrome) / 2;
      if (slotW >= Math.max(120, maxWordWidth + optPad) && maxLabelW + optPad <= slotW * 2.4) {
        return { mode: 'segmented', inlineKick: true, multiline: true, cols: 2 };
      }
      if (slotNoKick >= Math.max(120, maxWordWidth + optPad) && maxLabelW + optPad <= slotNoKick * 2.4) {
        return { mode: 'segmented', inlineKick: false, multiline: true, cols: 2 };
      }
    }
    // Three short worlds (e.g. Thomson / Rutherford / Bohr) that fit in at most 2 short balanced lines.
    if (n === 3 && slotW >= Math.max(94, maxWordWidth + optPad) && maxLabelW + optPad <= slotW * 1.55) {
      return { mode: 'segmented', inlineKick: true, multiline: true, cols: 3 };
    }
    // Otherwise: single-row scrollable rail keeps vertical height tight above the scene.
    return { mode: 'rail', inlineKick: true, multiline: false, cols: n };
  }

  // Non-strip (desktop classic/story, tablet side column, floating card, page layout, showcase).
  const availInline = hostWidth - (kickWidth > 0 ? kickWidth + 12 : 168);
  const slotInline = (availInline - trackChrome) / n;
  if (availInline >= 120 && slotInline >= 44 && maxLabelW + optPad + dotExtra <= slotInline) {
    return { mode: 'segmented', inlineKick: true, multiline: false, cols: n };
  }

  // Try full host width with header stacked cleanly above the track.
  const slotFull = (hostWidth - trackChrome) / n;
  if (slotFull >= 44 && maxLabelW + optPad + dotExtra <= slotFull) {
    return { mode: 'segmented', inlineKick: false, multiline: false, cols: n };
  }

  // Narrow vertical column (e.g. tablet .th-ctrls.side 160-240px, floating .th-ctrls.out 240px): stack cleanly.
  if (hostWidth < 250) {
    return { mode: 'stack', inlineKick: false, multiline: true, cols: 1 };
  }

  // Two longer worlds side by side in a rounded-rect segmented track.
  if (n === 2 && slotFull >= Math.max(120, maxWordWidth + optPad) && maxLabelW + optPad <= slotFull * 2.4) {
    return { mode: 'segmented', inlineKick: false, multiline: true, cols: 2 };
  }

  // Three moderately short worlds on 2 crisp lines when each slot is spacious.
  if (n === 3 && slotFull >= Math.max(115, maxWordWidth + optPad) && maxLabelW + optPad <= slotFull * 1.6) {
    return { mode: 'segmented', inlineKick: false, multiline: true, cols: 3 };
  }

  // Wide bars (>= 460px): show all options at once in a balanced <= 2-row grid when they fit comfortably.
  if (hostWidth >= 460 && n <= 8) {
    const gap = 6;
    const inner = hostWidth - trackChrome;
    const cols = Math.max(2, Math.ceil(n / 2));
    const colW = (inner - gap * (cols - 1)) / cols;
    if (colW >= Math.max(150, maxWordWidth + optPad) && maxLabelW + optPad <= colW * 1.85) {
      return { mode: 'wrap', inlineKick: false, multiline: true, cols };
    }
  }

  // Medium containers (e.g. desktop theatre bar 250-459px) or many options: single-row scrollable rail
  // with header count & prev/next scroll controls so vertical height never crushes the simulation canvas.
  return { mode: 'rail', inlineKick: false, multiline: false, cols: n };
}

// The lever glyph: a base, a stick and a ball. The stick group turns by --tilt.
const leverGlyph = svg`
  <g class="lv-stick"><path class="lv-rod" d="M16 21 L16 7"></path><circle class="lv-ball" cx="16" cy="6.5" r="4.2"></circle><path class="lv-hi" d="M14 4.6 Q15 3.6 16.4 3.5"></path></g>
  <path class="lv-base" d="M6.5 27 Q6.5 20.5 16 20.5 Q25.5 20.5 25.5 27 Z"></path>`;

export class WorldLever extends LitElement {
  static properties = {
    worlds: { type: Array },
    value: { type: String },
    label: { type: String },
    compact: { type: Boolean, reflect: true },
    strip: { type: Boolean, reflect: true },
    busy: { type: Boolean, reflect: true },
    look: { type: String, state: true },
    _hostW: { type: Number, state: true },
    _canL: { type: Boolean, state: true },
    _canR: { type: Boolean, state: true },
  };

  static styles = css`
    :host { display: block; flex: 1 1 100%; min-width: 0; max-width: 100%; color: var(--text-main); font-family: var(--font-family); }
    :host([hidden]) { display: none; }
    *, *::before, *::after { box-sizing: border-box; }
    .wl { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); min-width: 0; }
    .wl.stacked-head { flex-direction: column; align-items: stretch; gap: var(--space-2); }
    .head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px var(--space-2); min-width: 0; }
    .wl:not(.stacked-head) .head { flex: none; }
    .kick {
      display: inline-flex; align-items: center; gap: var(--space-2); flex: none; min-width: 0; margin: 0;
      font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1rem; line-height: 1.2; color: var(--text-main);
    }
    .wl.stack .kick { font-size: 0.88rem; gap: 6px; }
    .wl.stack .glyph { width: 24px; height: 24px; }
    .count {
      font-family: var(--font-ui, inherit); font-weight: var(--fw-strong, 600); font-size: 0.78rem;
      font-variant-numeric: tabular-nums; color: var(--text-muted);
      padding: 2px 7px; border-radius: var(--radius-pill, 999px);
      background: var(--bg-panel); border: 1px solid var(--border-color);
      flex: none;
    }
    .head-tools { display: inline-flex; align-items: center; gap: 6px; flex: none; }
    .rail-nav { display: inline-flex; align-items: center; gap: 4px; flex: none; }
    .rail-btn {
      width: 30px; height: 30px; padding: 0; margin: 0; display: inline-flex; align-items: center; justify-content: center;
      font: inherit; font-weight: var(--fw-heavy); font-size: 1.1rem; line-height: 1;
      color: var(--text-main); background: var(--bg-panel);
      border: var(--rule-w, 2px) solid var(--border-color); border-radius: var(--radius-pill, 999px);
      box-shadow: 0 2px 0 color-mix(in srgb, var(--text-main) 10%, transparent);
      cursor: pointer; transition: background 140ms ease-out, color 140ms ease-out, opacity 140ms ease-out;
    }
    .rail-btn:hover:not(:disabled) { background: var(--bg-surface); color: var(--primary-color); border-color: var(--primary-color); }
    .rail-btn:active:not(:disabled) { transform: translateY(1px); box-shadow: none; }
    .rail-btn:disabled { opacity: 0.35; cursor: default; box-shadow: none; }
    .rail-btn:focus-visible { outline: 3px solid var(--focus-ring, var(--primary-color)); outline-offset: 2px; }

    .glyph { width: 32px; height: 32px; flex: none; overflow: visible; }
    .lv-stick { transform-box: view-box; transform-origin: 16px 21px; transform: rotate(var(--tilt, 0deg));
      transition: transform 420ms var(--ease-spring, cubic-bezier(0.34, 1.56, 0.64, 1)); }
    .lv-rod { stroke: var(--text-soft, var(--text-muted)); stroke-width: 3.2; stroke-linecap: round; fill: none; }
    .lv-ball { fill: var(--primary-color); stroke: color-mix(in srgb, var(--primary-color) 55%, var(--text-main)); stroke-width: 1.6; }
    .lv-hi { stroke: var(--on-primary); stroke-width: 1.4; stroke-linecap: round; fill: none; opacity: 0.7; }
    .lv-base { fill: var(--bg-panel); stroke: var(--border-color); stroke-width: 2; stroke-linejoin: round; }

    .rail-wrap {
      position: relative; flex: 1 1 0; min-width: 0; max-width: 100%;
      border-radius: var(--radius-lg, 14px);
      background: var(--bg-panel); border: var(--rule-w, 2px) solid var(--border-color);
      box-shadow: inset 0 3px 0 color-mix(in srgb, var(--text-main) 8%, transparent);
      overflow: hidden;
    }
    .wl.stacked-head .rail-wrap, :host([compact]) .wl.stacked-head .rail-wrap { flex: none; flex-basis: auto; width: 100%; }
    .track {
      position: relative; flex: 1 1 15rem; min-width: 0; max-width: 100%; display: grid;
      grid-template-columns: repeat(var(--n, 2), minmax(0, 1fr));
      padding: 4px; gap: 0; border-radius: var(--radius-pill, 999px);
      background: var(--bg-panel); border: var(--rule-w, 2px) solid var(--border-color);
      box-shadow: inset 0 3px 0 color-mix(in srgb, var(--text-main) 8%, transparent);
    }
    .wl.stacked-head .track, :host([compact]) .wl.stacked-head .track { flex: none; flex-basis: auto; width: 100%; }
    .knob {
      position: absolute; top: 4px; bottom: 8px; left: 4px;
      width: calc((100% - 8px) / var(--n, 2));
      transform: translateX(calc(var(--i, 0) * 100%));
      border-radius: var(--radius-pill, 999px);
      background: var(--primary-color);
      box-shadow: 0 4px 0 color-mix(in srgb, var(--primary-color) 62%, var(--text-main));
      transition: transform 420ms var(--ease-spring, cubic-bezier(0.34, 1.56, 0.64, 1));
      pointer-events: none;
    }
    .knob::after { /* one highlight along the top of the knob */
      content: ''; position: absolute; left: 24%; right: 24%; top: 3px; height: 3px; border-radius: 3px;
      background: color-mix(in srgb, var(--on-primary) 35%, transparent);
    }
    .knob.off { opacity: 0; }
    .opt {
      position: relative; z-index: 1; min-height: 44px; min-width: 0; margin: 0 0 4px; padding: 6px 10px;
      display: flex; align-items: center; justify-content: center; gap: 6px; text-align: center;
      font: inherit; font-family: var(--font-ui, inherit); font-weight: var(--fw-heavy); font-size: 0.95rem; line-height: 1.2;
      color: var(--text-muted); background: transparent; border: 0; border-radius: var(--radius-pill, 999px);
      cursor: pointer; overflow-wrap: break-word; hyphens: manual; transition: color 160ms ease-out, background 160ms ease-out;
    }
    .opt:hover:not([aria-checked='true']) { color: var(--text-main); }
    .opt[aria-checked='true'] { color: var(--on-primary); cursor: default; }
    .opt:focus-visible { outline: 3px solid var(--focus-ring, var(--primary-color)); outline-offset: 2px; }
    .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: currentColor; opacity: 0.45; }
    .opt[aria-checked='true'] .dot { opacity: 1; box-shadow: 0 0 0 3px color-mix(in srgb, var(--on-primary) 30%, transparent); }
    :host([busy]) .opt { cursor: progress; }
    .pulse .knob { animation: wl-thud 420ms ease-out 180ms; }
    @keyframes wl-thud { 0%, 100% { box-shadow: 0 4px 0 color-mix(in srgb, var(--primary-color) 62%, var(--text-main)); }
      40% { box-shadow: 0 1px 0 color-mix(in srgb, var(--primary-color) 62%, var(--text-main)); } }
    :host([compact]) .wl.stacked-head { gap: 4px; }
    :host([compact]) .kick { font-size: 0.88rem; gap: 6px; }
    :host([compact]) .glyph { width: 22px; height: 22px; }
    :host([compact]) .rail-btn { width: 26px; height: 26px; font-size: 1rem; }
    :host([compact]) .track { flex-basis: 12rem; }
    :host([compact]) .wl.rail .track { padding: 3px 5px; }
    :host([compact]) .wl.rail .opt { margin: 0 0 3px; padding: 5px 12px; font-size: 0.84rem; }
    :host([compact]) .wl.rail .opt[aria-checked='true'] {
      box-shadow: 0 3px 0 color-mix(in srgb, var(--primary-color) 62%, var(--text-main));
    }
    :host([compact]) .opt { font-size: 0.875rem; padding: 5px 9px; }

    /* Multiline segmented (2-3 longer labels kept side-by-side): rounded rectangle, never puffy oval. */
    .wl.multiline .track { border-radius: var(--radius-lg, 14px); }
    .wl.multiline .knob { border-radius: calc(var(--radius-lg, 14px) - 4px); }
    .wl.multiline .knob::after { display: none; }
    .wl.multiline .opt { border-radius: calc(var(--radius-lg, 14px) - 4px); padding: 6px 10px; font-size: 0.85rem; }
    .wl.multiline.segmented .opt + .opt::before {
      content: ''; position: absolute; left: 0; top: 20%; bottom: 20%; width: 1px;
      background: color-mix(in srgb, var(--border-color) 75%, transparent); pointer-events: none;
    }
    .wl.multiline.segmented .opt[aria-checked='true']::before,
    .wl.multiline.segmented .opt[aria-checked='true'] + .opt::before { opacity: 0; }
    .wl.multiline .dot { display: none; }

    /* Rail: single-row horizontal scrollable pill strip inside an unbroken .rail-wrap rim. */
    .wl.rail .knob { display: none; }
    .wl.rail .track,
    :host([compact]) .wl.rail .track {
      flex: none; flex-basis: auto; width: 100%;
      display: flex; flex-wrap: nowrap; align-items: stretch; gap: 6px;
      overflow-x: auto; overscroll-behavior-x: contain; scroll-snap-type: x proximity;
      -webkit-overflow-scrolling: touch; scrollbar-width: none;
      padding: 4px 6px; border: 0; border-radius: 0; background: transparent; box-shadow: none;
    }
    .wl.rail .track::-webkit-scrollbar { display: none; }
    .wl.rail .track[data-fade='right'] {
      -webkit-mask-image: linear-gradient(to right, currentColor calc(100% - 34px), transparent 100%);
      mask-image: linear-gradient(to right, currentColor calc(100% - 34px), transparent 100%);
    }
    .wl.rail .track[data-fade='left'] {
      -webkit-mask-image: linear-gradient(to right, transparent 0, currentColor 34px);
      mask-image: linear-gradient(to right, transparent 0, currentColor 34px);
    }
    .wl.rail .track[data-fade='both'] {
      -webkit-mask-image: linear-gradient(to right, transparent 0, currentColor 30px, currentColor calc(100% - 30px), transparent 100%);
      mask-image: linear-gradient(to right, transparent 0, currentColor 30px, currentColor calc(100% - 30px), transparent 100%);
    }
    .wl.rail .opt {
      flex: 0 0 auto; width: max-content; max-width: calc(100% - 12px);
      min-width: 44px; min-height: 44px; margin: 0 0 4px; padding: 6px 14px;
      white-space: normal; scroll-snap-align: center;
      font-size: 0.86rem; line-height: 1.2;
      border-radius: var(--radius-pill, 999px);
      background: color-mix(in srgb, var(--bg-surface) 82%, transparent);
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--border-color) 65%, transparent);
    }
    .wl.rail .opt:hover:not([aria-checked='true']) {
      background: var(--bg-surface);
      box-shadow: inset 0 0 0 1px var(--border-color);
    }
    .wl.rail .opt[aria-checked='true'] {
      background: var(--primary-color); color: var(--on-primary);
      box-shadow: 0 4px 0 color-mix(in srgb, var(--primary-color) 62%, var(--text-main));
    }
    .wl.rail .opt:focus-visible { outline-offset: -2px; }
    .wl.rail .dot { display: none; }
    .wl.rail.pulse .opt[aria-checked='true'] { animation: wl-thud 420ms ease-out 180ms; }

    /* Non-interactive scroll-cue chevrons on strip rails (never capture taps or trigger small-button checks). */
    .edge {
      position: absolute; top: 50%; transform: translateY(-50%); z-index: 2; pointer-events: none;
      width: 22px; height: 22px; display: flex; align-items: center; justify-content: center;
      font-weight: var(--fw-heavy); font-size: 0.95rem; line-height: 1;
      color: var(--text-main);
      background: color-mix(in srgb, var(--bg-surface) 92%, transparent);
      border: 1px solid var(--border-color); border-radius: var(--radius-pill, 999px);
      box-shadow: 0 1px 3px color-mix(in srgb, var(--text-main) 14%, transparent);
    }
    .edge-l { left: 4px; }
    .edge-r { right: 4px; }

    /* Wrap (wide bars <= 2 rows) and Stack (narrow vertical columns < 250px): crisp tactile radio chips. */
    .wl.wrap .knob, .wl.stack .knob { display: none; }
    .wl.wrap .track, .wl.stack .track {
      display: grid; grid-template-columns: repeat(var(--cols, 2), minmax(0, 1fr));
      gap: 6px; padding: 5px; border-radius: var(--radius-lg, 14px);
    }
    .wl.stack .track { grid-template-columns: minmax(0, 1fr); gap: 5px; }
    .wl.wrap .opt, .wl.stack .opt {
      min-height: 44px; min-width: 0; margin: 0 0 3px; padding: 7px 12px;
      font-size: 0.86rem; line-height: 1.22;
      border-radius: var(--radius-md, 10px);
      background: color-mix(in srgb, var(--bg-surface) 82%, transparent);
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--border-color) 65%, transparent);
    }
    .wl.stack .opt { justify-content: flex-start; text-align: left; padding: 8px 10px; gap: 8px; }
    .wl.wrap .dot { display: none; }
    .wl.wrap .opt:hover:not([aria-checked='true']),
    .wl.stack .opt:hover:not([aria-checked='true']) {
      background: var(--bg-surface);
      box-shadow: inset 0 0 0 1px var(--border-color);
    }
    .wl.wrap .opt[aria-checked='true'],
    .wl.stack .opt[aria-checked='true'] {
      background: var(--primary-color); color: var(--on-primary);
      box-shadow: 0 3px 0 color-mix(in srgb, var(--primary-color) 62%, var(--text-main));
    }
    .wl.wrap.pulse .opt[aria-checked='true'],
    .wl.stack.pulse .opt[aria-checked='true'] { animation: wl-thud 420ms ease-out 180ms; }

    /* Strip: one line, so the scene it is joined to keeps its height. */
    :host([strip]) { container-type: inline-size; }
    :host([strip]) .wl { flex-wrap: nowrap; flex-direction: row; align-items: center; gap: var(--space-2); }
    :host([strip]) .head { flex: none; }
    :host([strip]) .kick { gap: 6px; font-size: 0.85rem; }
    :host([strip]) .glyph { width: 30px; height: 28px; }
    :host([strip]) .name { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    :host([strip]) .wl.sr-kick .head { position: absolute; width: 1px; height: 1px; padding: 0; border: 0; overflow: hidden; clip-path: inset(50%); }
    :host([strip]) .track { flex: 1 1 0; padding: 2px; }
    :host([strip]) .knob { top: 2px; bottom: 5px; left: 2px; width: calc((100% - 4px) / var(--n, 2));
      box-shadow: 0 3px 0 color-mix(in srgb, var(--primary-color) 62%, var(--text-main)); }
    :host([strip]) .knob::after { display: none; }
    :host([strip]) .lv-base { fill: color-mix(in srgb, var(--text-main) 24%, var(--bg-panel)); stroke: var(--text-muted); }
    :host([strip]) .opt { display: flex; margin: 0; padding: 4px 8px 6px; font-size: 0.85rem; hyphens: manual; }
    :host([strip]) .opt:focus-visible { outline-offset: -2px; }
    :host([strip]) .dot { display: none; }
    :host([strip]) .rail-wrap { border-radius: var(--radius-pill, 999px); }
    :host([strip]) .wl.rail .track { padding: 3px 4px; gap: 5px; }
    :host([strip]) .wl.rail .opt {
      margin: 0 0 3px; padding: 4px 12px; font-size: 0.84rem;
      min-height: 44px; min-width: 44px;
    }
    :host([strip]) .wl.rail .opt[aria-checked='true'] {
      box-shadow: 0 3px 0 color-mix(in srgb, var(--primary-color) 62%, var(--text-main));
    }
    :host([strip]) .wl.multiline .opt { font-size: 0.8125rem; line-height: 1.18; padding: 5px 8px 7px; }
    @container (max-width: 250px) { /* a small floating window: the stops take it all */
      :host([strip]) .head { position: absolute; width: 1px; height: 1px; padding: 0; border: 0; overflow: hidden; clip-path: inset(50%); }
      :host([strip]) .wl:not(.rail) .opt, :host([strip][data-look]) .wl:not(.rail) .opt { padding-inline: 4px; font-size: 0.76rem; }
    }
    @container (max-width: 340px) { /* three or more worlds: whole words, not a glyph */
      :host([strip]) .wl.many .head { position: absolute; width: 1px; height: 1px; padding: 0; border: 0; overflow: hidden; clip-path: inset(50%); }
      :host([strip]) .wl.many:not(.rail) .opt, :host([strip][data-look]) .wl.many:not(.rail) .opt { padding-inline: 4px; font-size: 0.8rem; }
    }
    @container (min-width: 480px) {
      :host([strip]) .name { position: static; width: auto; height: auto; overflow: visible; clip-path: none; }
    }

    /* Plain: a sober switch. Hairline track, flat navy knob, small-caps name, no lip, no spring. */
    :host([data-look='plain']) .kick {
      font-family: var(--font-ui, inherit); font-weight: 600; font-size: 0.78rem; letter-spacing: 0.12em;
      text-transform: uppercase; color: var(--text-soft, var(--text-muted));
    }
    :host([data-look='plain']) .count {
      border-radius: var(--radius-sm, 6px); background: var(--bg-surface); font-size: 0.72rem;
    }
    :host([data-look='plain']) .rail-btn {
      border-width: 1px; border-radius: var(--radius-sm, 6px); background: var(--bg-surface); box-shadow: none;
    }
    :host([data-look='plain']) .glyph { width: 24px; height: 24px; }
    :host([data-look='plain']) .lv-ball { fill: none; stroke: currentColor; stroke-width: 2; }
    :host([data-look='plain']) .lv-rod { stroke: currentColor; stroke-width: 2; }
    :host([data-look='plain']) .lv-hi { display: none; }
    :host([data-look='plain']) .lv-base { fill: none; stroke: currentColor; stroke-width: 2; }
    :host([data-look='plain']) .lv-stick { transition: transform 200ms ease-out; }
    :host([data-look='plain']) .rail-wrap,
    :host([data-look='plain']) .track,
    :host([data-look='plain']) .wl.wrap .track,
    :host([data-look='plain']) .wl.stack .track,
    :host([data-look='plain']) .wl.multiline .track {
      border-radius: var(--radius-sm, 6px); border-width: 1px; box-shadow: none; background: var(--bg-surface);
    }
    :host([data-look='plain']) .track { padding: 3px; }
    :host([data-look='plain']) .wl.rail .track { padding: 3px; border: 0; border-radius: 0; background: transparent; box-shadow: none; }
    :host([data-look='plain']) .edge { border-radius: var(--radius-sm, 6px); box-shadow: none; }
    :host([data-look='plain']) .knob,
    :host([data-look='plain']) .wl.multiline .knob {
      top: 3px; bottom: 3px; left: 3px; width: calc((100% - 6px) / var(--n, 2));
      border-radius: calc(var(--radius-sm, 6px) - 2px); box-shadow: none; transition: transform 200ms ease-out;
    }
    :host([data-look='plain']) .knob::after { display: none; }
    :host([data-look='plain']) .opt { margin: 0; border-radius: calc(var(--radius-sm, 6px) - 2px); font-weight: 600; }
    :host([data-look='plain']) .wl.rail .opt,
    :host([data-look='plain']) .wl.wrap .opt,
    :host([data-look='plain']) .wl.stack .opt {
      margin: 0; border-radius: calc(var(--radius-sm, 6px) - 2px);
      background: transparent;
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--border-color) 70%, transparent);
    }
    :host([data-look='plain']) .wl.rail .opt:hover:not([aria-checked='true']),
    :host([data-look='plain']) .wl.wrap .opt:hover:not([aria-checked='true']),
    :host([data-look='plain']) .wl.stack .opt:hover:not([aria-checked='true']) {
      background: var(--bg-panel);
    }
    :host([data-look='plain']) .wl.rail .opt[aria-checked='true'],
    :host([data-look='plain']) .wl.wrap .opt[aria-checked='true'],
    :host([data-look='plain']) .wl.stack .opt[aria-checked='true'] {
      background: var(--primary-color); color: var(--on-primary); box-shadow: none;
    }
    :host([data-look='plain']) .dot { display: none; }
    :host([data-look='plain']) .pulse .knob,
    :host([data-look='plain']) .pulse .opt[aria-checked='true'] { animation: none; }
    :host([strip][data-look='plain']) .lv-base { fill: none; stroke: currentColor; }
    :host([strip][data-look='plain']) .glyph { width: 24px; height: 24px; }
    :host([strip][data-look='plain']) .rail-wrap,
    :host([strip][data-look='plain']) .track { border-radius: var(--radius-sm, 6px); }
    :host([strip][data-look='plain']) .track,
    :host([strip][data-look='plain']) .wl.rail .track { padding: 2px; }
    :host([strip][data-look='plain']) .knob { top: 2px; bottom: 2px; left: 2px; box-shadow: none; }
    :host([strip][data-look='plain']) .opt { padding-block: 4px; line-height: 1.15; }
    :host([strip][data-look='plain']) .wl.rail .opt { margin: 0; padding: 4px 10px; }

    /* Comic: paper and ink. A caption-box name, a print shadow, a gold knob that slams across. */
    :host([data-look='comic']) .kick {
      padding: 4px 10px; font-family: var(--comic-font-letter, inherit); font-weight: var(--fw-heavy); font-size: 0.85rem;
      letter-spacing: 0.06em; text-transform: uppercase;
      color: var(--comic-caption-ink); background: var(--comic-caption-fill);
      border: var(--comic-ink-w-thin, 2px) solid var(--comic-ink); border-radius: var(--radius-xs, 3px);
    }
    :host([data-look='comic']) .count {
      font-family: var(--comic-font-letter, inherit); border-radius: var(--radius-xs, 3px);
      background: var(--comic-paper); color: var(--comic-ink); border: var(--comic-ink-w-thin, 2px) solid var(--comic-ink);
    }
    :host([data-look='comic']) .rail-btn {
      border: var(--comic-ink-w-thin, 2px) solid var(--comic-ink); border-radius: var(--radius-xs, 3px);
      background: var(--comic-paper); color: var(--comic-ink); box-shadow: 2px 2px 0 var(--comic-shadow);
    }
    :host([data-look='comic']) .rail-btn:hover:not(:disabled) { background: var(--comic-sfx-fill); color: var(--comic-caption-ink); }
    :host([data-look='comic']) .glyph { width: 22px; height: 22px; }
    :host([data-look='comic']) .lv-rod { stroke: var(--comic-ink); }
    :host([data-look='comic']) .lv-ball { fill: var(--comic-sfx-alt); stroke: var(--comic-ink); stroke-width: 2; }
    :host([data-look='comic']) .lv-base { fill: var(--comic-paper); stroke: var(--comic-ink); }
    :host([data-look='comic']) .lv-hi { display: none; }
    :host([data-look='comic']) .rail-wrap,
    :host([data-look='comic']) .track,
    :host([data-look='comic']) .wl.wrap .track,
    :host([data-look='comic']) .wl.stack .track,
    :host([data-look='comic']) .wl.multiline .track {
      background: var(--comic-paper); border: var(--comic-ink-w, 3px) solid var(--comic-ink); border-radius: var(--radius-sm, 6px);
      box-shadow: 4px 5px 0 var(--comic-shadow);
    }
    :host([data-look='comic']) .wl.rail .track { border: 0; border-radius: 0; background: transparent; box-shadow: none; }
    :host([data-look='comic']) .edge {
      background: var(--comic-paper); color: var(--comic-ink);
      border: var(--comic-ink-w-thin, 2px) solid var(--comic-ink); border-radius: var(--radius-xs, 3px); box-shadow: none;
    }
    :host([data-look='comic']) .knob,
    :host([data-look='comic']) .wl.multiline .knob {
      bottom: 4px; border-radius: 4px; background: var(--comic-sfx-fill);
      box-shadow: inset 0 0 0 var(--comic-ink-w-thin, 2px) var(--comic-ink);
      transition: transform 300ms var(--comic-spring, cubic-bezier(0.34, 1.56, 0.64, 1));
    }
    :host([data-look='comic']) .knob::after { display: none; }
    :host([data-look='comic']) .opt {
      margin: 0; border-radius: 4px; font-family: var(--comic-font-letter, inherit); text-transform: uppercase;
      font-size: 0.86rem; letter-spacing: 0; color: var(--comic-text-soft);
    }
    :host([data-look='comic']) .wl.rail .opt,
    :host([data-look='comic']) .wl.wrap .opt,
    :host([data-look='comic']) .wl.stack .opt {
      margin: 0; border-radius: 4px; background: transparent;
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--comic-ink) 25%, transparent);
    }
    :host([data-look='comic']) .opt[aria-checked='true'] { color: var(--comic-caption-ink); }
    :host([data-look='comic']) .wl.rail .opt[aria-checked='true'],
    :host([data-look='comic']) .wl.wrap .opt[aria-checked='true'],
    :host([data-look='comic']) .wl.stack .opt[aria-checked='true'] {
      background: var(--comic-sfx-fill); color: var(--comic-caption-ink);
      box-shadow: inset 0 0 0 var(--comic-ink-w-thin, 2px) var(--comic-ink);
    }
    :host([data-look='comic']) .dot { display: none; }
    :host([strip][data-look='comic']) .kick { align-self: stretch; padding: 2px 6px; }
    :host([strip][data-look='comic']) .glyph { width: 24px; height: 24px; }
    :host([strip][data-look='comic']) .lv-rod, :host([strip][data-look='comic']) .lv-ball { stroke: var(--comic-caption-ink); }
    :host([strip][data-look='comic']) .lv-base { fill: var(--comic-caption-ink); stroke: var(--comic-caption-ink); }
    :host([strip][data-look='comic']) .rail-wrap,
    :host([strip][data-look='comic']) .track { border-width: var(--comic-ink-w-thin, 2px); box-shadow: 2px 2px 0 var(--comic-shadow); border-radius: var(--radius-sm, 6px); }
    :host([strip][data-look='comic']) .wl.rail .track { border: 0; box-shadow: none; border-radius: 0; }
    :host([strip][data-look='comic']) .knob { bottom: 2px; box-shadow: inset 0 0 0 var(--comic-ink-w-thin, 2px) var(--comic-ink); }
    :host([strip][data-look='comic']) .opt { padding: 4px 6px; font-size: 0.82rem; }
    :host([strip][data-look='comic']) .wl.rail .opt { margin: 0; padding: 4px 10px; }
    :host([data-look='comic']) .pulse .knob,
    :host([data-look='comic']) .pulse .opt[aria-checked='true'] { animation: wl-slam 300ms ease-out 140ms; }
    @keyframes wl-slam { 0%, 100% { scale: 1; } 40% { scale: 1.06 0.9; } }

    @media (prefers-reduced-motion: reduce) {
      .knob, .lv-stick, :host([data-look]) .knob, :host([data-look]) .lv-stick { transition: none; }
      .pulse .knob, .pulse .opt[aria-checked='true'], :host([data-look]) .pulse .knob, :host([data-look]) .pulse .opt[aria-checked='true'] { animation: none; }
    }
  `;

  constructor() {
    super();
    this.worlds = [];
    this.value = null;
    this.label = '';
    this.compact = false;
    this.strip = false;
    this.busy = false;
    this.look = docLook();
    this._hostW = 0;
    this._canL = false;
    this._canR = false;
    this._pulse = false;
    this._ro = null;
    this._lastMode = null;
    this._onLook = () => this._setLook(docLook());
  }

  connectedCallback() {
    super.connectedCallback();
    this._setLook(docLook());
    EventBus.on('look:changed', this._onLook);
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver((entries) => {
        const w = Math.round(entries[0]?.contentRect?.width || 0);
        if (w > 0 && Math.abs(w - this._hostW) >= 2) this._hostW = w;
        else if (w > 0) this._syncScroll();
      });
      this._ro.observe(this);
    }
  }

  disconnectedCallback() {
    this._ro?.disconnect();
    this._ro = null;
    EventBus.off('look:changed', this._onLook);
    super.disconnectedCallback();
  }

  _setLook(look) {
    this.look = look;
    if (this.getAttribute('data-look') !== look) this.setAttribute('data-look', look);
  }

  _labelFont() {
    const size = this.strip ? 14 : this.compact ? 14.5 : 15.5;
    let fam = 'sans-serif';
    try { fam = getComputedStyle(this).fontFamily || fam; } catch { /* node */ }
    return `700 ${size}px ${fam}`;
  }

  _computeLayout(ws, name) {
    const font = this._labelFont();
    const upper = this.look === 'comic';
    const norm = (s) => (upper ? String(s ?? '').toUpperCase() : String(s ?? ''));
    const labelWidths = ws.map((w) => measureTextPx(norm(w.label), font));
    const maxWordWidth = ws.reduce((m, w) => Math.max(m, measureTextPx(longestWord(norm(w.label)), font)), 0);
    const kickWidth = this.strip
      ? (this._hostW >= 480 ? 36 + measureTextPx(norm(name), font) : 34)
      : (38 + measureTextPx(norm(name), font) + (this.look === 'comic' ? 22 : 6));
    return chooseLeverLayout({
      count: ws.length,
      labelWidths,
      maxWordWidth,
      hostWidth: this._hostW,
      kickWidth,
      strip: this.strip,
      compact: this.compact,
    });
  }

  willUpdate(changed) {
    if (changed.has('value') && changed.get('value') != null && !reduced()) this._pulse = true;
  }

  updated(changed) {
    if (this._pulse) { this._pulse = false; setTimeout(() => this.renderRoot?.querySelector('.wl')?.classList.remove('pulse'), 800); }
    const track = this.renderRoot?.querySelector('.track');
    const isRail = !!this.renderRoot?.querySelector('.wl.rail');
    const enteredRail = isRail && this._lastMode !== 'rail';
    this._lastMode = isRail ? 'rail' : 'other';
    if (isRail && track) {
      if (changed.has('value') || changed.has('worlds') || enteredRail) {
        this._centerActive(track, !enteredRail && changed.has('value'));
      }
      this._syncScroll(track);
    } else if (this._canL || this._canR) {
      this._canL = false;
      this._canR = false;
    }
  }

  _centerActive(track, smooth = true) {
    const act = track.querySelector('.opt[aria-checked="true"]');
    if (!act || track.scrollWidth <= track.clientWidth + 1) return;
    const target = Math.max(0, Math.min(track.scrollWidth - track.clientWidth, act.offsetLeft - (track.clientWidth - act.offsetWidth) / 2));
    try {
      track.scrollTo({ left: target, behavior: smooth && !reduced() ? 'smooth' : 'auto' });
    } catch {
      track.scrollLeft = target;
    }
  }

  _syncScroll(track = this.renderRoot?.querySelector('.track')) {
    if (!track || !this.renderRoot?.querySelector('.wl.rail')) return;
    const max = track.scrollWidth - track.clientWidth;
    const l = max > 2 && track.scrollLeft > 2;
    const r = max > 2 && track.scrollLeft < max - 2;
    if (l !== this._canL) this._canL = l;
    if (r !== this._canR) this._canR = r;
  }

  _nudge(dir) {
    const track = this.renderRoot?.querySelector('.track');
    if (!track) return;
    const step = Math.max(140, Math.round(track.clientWidth * 0.72));
    try {
      track.scrollBy({ left: dir * step, behavior: reduced() ? 'auto' : 'smooth' });
    } catch {
      track.scrollLeft += dir * step;
    }
  }

  _onWheel(e) {
    const track = e.currentTarget;
    if (!track || track.scrollWidth <= track.clientWidth + 1) return;
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    const max = track.scrollWidth - track.clientWidth;
    if ((e.deltaY > 0 && track.scrollLeft < max - 1) || (e.deltaY < 0 && track.scrollLeft > 1)) {
      e.preventDefault();
      track.scrollLeft += e.deltaY;
    }
  }

  /** Focus lands on the lit stop (the group's one tab stop). */
  focus(options) { this.renderRoot?.querySelector('.opt[tabindex="0"]')?.focus(options); }

  _index() { return (this.worlds || []).findIndex((w) => w.id === this.value); }

  _pick(id, focus = false) {
    if (this.busy || !id) return;
    if (focus) this.updateComplete.then(() => this.renderRoot?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.focus());
    if (id === this.value) return;
    this.dispatchEvent(new CustomEvent('world-pick', { detail: { world: id, from: this.value ?? null }, bubbles: true }));
  }

  _key(e) {
    const ws = this.worlds || [];
    if (!ws.length) return;
    const cur = Math.max(0, ws.findIndex((w) => w.id === e.target?.dataset?.id));
    let to = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') to = (cur + 1) % ws.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') to = (cur - 1 + ws.length) % ws.length;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = ws.length - 1;
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this._pick(ws[cur].id); return; }
    if (to == null) return;
    e.preventDefault();
    this._pick(ws[to].id, true);
  }

  render() {
    const ws = Array.isArray(this.worlds) ? this.worlds : [];
    if (ws.length < 2) return nothing;
    const i = this._index();
    const n = ws.length;
    const tilt = i < 0 ? 0 : n === 1 ? 0 : -28 + (56 * i) / (n - 1);
    const name = this.label || (this.look === 'plain' ? 'Model' : this.look === 'comic' ? 'Worlds' : 'Switch the world');
    const focusIdx = i < 0 ? 0 : i;
    const lay = this._computeLayout(ws, name);
    const isRail = lay.mode === 'rail';
    const stackedHead = !this.strip && !lay.inlineKick;
    const srKick = this.strip && !lay.inlineKick;
    const fade = !isRail ? 'none' : (this._canL && this._canR ? 'both' : this._canL ? 'left' : this._canR ? 'right' : 'none');
    const showNav = isRail && !this.strip && (this._canL || this._canR);
    const showCount = !this.strip && isRail;
    const cls = [
      'wl',
      lay.mode,
      lay.multiline ? 'multiline' : '',
      stackedHead ? 'stacked-head' : '',
      srKick ? 'sr-kick' : '',
      this._pulse ? 'pulse' : '',
      n > 2 ? 'many' : '',
    ].filter(Boolean).join(' ');

    const track = html`
      <div class="track" role="radiogroup" aria-labelledby="wl-name" aria-busy=${this.busy ? 'true' : 'false'}
           data-fade=${fade}
           style="--n:${n};--i:${Math.max(0, i)};--cols:${lay.cols}"
           @keydown=${(e) => this._key(e)}
           @scroll=${isRail ? (e) => this._syncScroll(e.currentTarget) : nothing}
           @wheel=${isRail ? (e) => this._onWheel(e) : nothing}>
        <span class="knob ${i < 0 ? 'off' : ''}" aria-hidden="true"></span>
        ${ws.map((w, k) => html`
          <button type="button" class="opt" role="radio" data-id=${w.id}
                  aria-checked=${k === i ? 'true' : 'false'} tabindex=${k === focusIdx ? '0' : '-1'}
                  @click=${() => this._pick(w.id)}><span class="dot" aria-hidden="true"></span>${w.label}</button>`)}
      </div>`;

    return html`
      <div class=${cls}>
        <div class="head">
          <p class="kick" id="wl-name" style="--tilt:${tilt}deg">
            <svg class="glyph" viewBox="0 0 32 30" aria-hidden="true" focusable="false">${leverGlyph}</svg><span class="name">${name}</span>
          </p>
          ${showCount || showNav ? html`
            <div class="head-tools">
              ${showCount ? html`<span class="count" aria-hidden="true">${i >= 0 ? `${i + 1} / ${n}` : `${n}`}</span>` : nothing}
              ${showNav ? html`
                <span class="rail-nav">
                  <button type="button" class="rail-btn" aria-label="Scroll worlds left" tabindex="-1"
                          ?disabled=${!this._canL} @click=${() => this._nudge(-1)}>&#8249;</button>
                  <button type="button" class="rail-btn" aria-label="Scroll worlds right" tabindex="-1"
                          ?disabled=${!this._canR} @click=${() => this._nudge(1)}>&#8250;</button>
                </span>` : nothing}
            </div>` : nothing}
        </div>
        ${isRail ? html`
          <div class="rail-wrap">
            ${track}
            ${this.strip && this._canL ? html`<span class="edge edge-l" aria-hidden="true">&#8249;</span>` : nothing}
            ${this.strip && this._canR ? html`<span class="edge edge-r" aria-hidden="true">&#8250;</span>` : nothing}
          </div>` : track}
      </div>`;
  }
}

if (!customElements.get('world-lever')) customElements.define('world-lever', WorldLever);
