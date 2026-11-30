/**
 * castFigure - draws one predict-grid column's person (a SimFigure role) on a canvas the
 * plugin owns. Loaded lazily, only when a column has `cast` and the look shows people
 * (quill, comic; plain never). Colours are the sim palette tokens read off the host
 * element (sim-theme.css, inherited), so both themes need no code here.
 *   drawCast(canvas, hostEl, { cast, mood, i, state })   state: 'idle' | 'win' | 'lose' | 'top'
 */
import { figureFor, drawFigure, ROLE_NAMES } from '../../../../simulations/base/kit/SimFigure.js';
import { loadColors, COLOR_TOKEN_MAP } from '../../../../simulations/base/kit/SimLook.js';

export const CASTS = ROLE_NAMES;

const POSES = {
  idle: { pose: 'stand', mood: 'smile' },
  win: { pose: 'cheer', mood: 'happy' },
  top: { pose: 'cheer', mood: 'happy' },
  lose: { pose: 'relax', mood: 'think' },
  think: { pose: 'relax', mood: 'think' },
};

export function drawCast(canvas, hostEl, { cast, i = 0, state = 'idle' } = {}) {
  if (!canvas || !ROLE_NAMES.includes(cast)) return false;
  const w = canvas.clientWidth || Number(canvas.getAttribute('width')) || 96;
  const h = canvas.clientHeight || Number(canvas.getAttribute('height')) || 110;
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
  // Cheering arms rise above the head: leave room for them.
  const tall = (p.pose === 'cheer' ? 0.74 : 0.86) * h;
  try {
    const spec = figureFor({ colors: c }, { role: cast, pose: p.pose, mood: p.mood, x: w / 2, y: h - 5, height: tall, i, facing: 0 });
    drawFigure(ctx, c, spec, spec.look);
    return true;
  } catch (e) {
    console.warn('[predict-grid] cast figure', e);
    return false;
  }
}
