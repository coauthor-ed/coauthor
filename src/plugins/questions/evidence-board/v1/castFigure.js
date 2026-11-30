/**
 * castFigure - draws one evidence-board council stakeholder (a SimFigure role) on a canvas
 * the plugin owns. Loaded lazily, only for a council item whose stakeholders have `cast`,
 * under the quill and comic looks (plain shows a minutes table, never people). Colours are
 * the sim palette tokens read off the host element (sim-theme.css), so both themes need no
 * code here.
 *   drawCast(canvas, hostEl, { cast, i, state })
 *   state: 'idle' (stands, speaking) | 'think' (the case wobbled: weighs it) |
 *          'oops' (the load-bearing card was struck: the motion is in doubt)
 */
import { figureFor, drawFigure, ROLE_NAMES } from '../../../../simulations/base/kit/SimFigure.js';
import { loadColors, COLOR_TOKEN_MAP } from '../../../../simulations/base/kit/SimLook.js';

export const CASTS = ROLE_NAMES;

const POSES = {
  idle: { pose: 'stand', mood: 'smile' },
  think: { pose: 'relax', mood: 'think' },
  oops: { pose: 'stand', mood: 'oops' },
};

export function drawCast(canvas, hostEl, { cast, i = 0, state = 'idle' } = {}) {
  if (!canvas || !ROLE_NAMES.includes(cast)) return false;
  const w = canvas.clientWidth || Number(canvas.getAttribute('width')) || 88;
  const h = canvas.clientHeight || Number(canvas.getAttribute('height')) || 104;
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  const c = loadColors(hostEl || canvas, COLOR_TOKEN_MAP);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const p = POSES[state] || POSES.idle;
  try {
    const spec = figureFor({ colors: c }, { role: cast, pose: p.pose, mood: p.mood, x: w / 2, y: h - 3, height: 0.92 * h, i, facing: 0 });
    drawFigure(ctx, c, spec, spec.look);
    return true;
  } catch (e) {
    console.warn('[evidence-board] cast figure', e);
    return false;
  }
}
