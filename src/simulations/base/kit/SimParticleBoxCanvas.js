/**
 * SimParticleBoxCanvas.js - Quill 4-layer Canvas2D renderer for
 * SimParticleBoxSpec (ideal-gas piston + Maxwell-Boltzmann inset, osmosis/RO
 * semi-permeable membrane, Drude ion lattice, p-n junction depletion wall,
 * magnetic Weiss domains, soap micelle).
 *
 * Reuses SimAtom.drawBall + SimLook helpers; closed resolved palette `c` only
 * (zero hardcoded hex/rgb); ASCII-only JS.
 */
import { drawBall } from './SimAtom.js';
import { rr, alpha, darken, lighten, font, pill, drawCard, inkOn } from './SimLook.js';
import { speedHistogram } from './SimParticleBoxSpec.js';

export function drawParticleBox(ctx, c, state, rect, o = {}) {
  const { x, y, w, h } = rect;
  ctx.save();

  // Chamber backdrop with crisp Quill rim & cushion shadow
  rr(ctx, x, y, w, h, 16);
  ctx.fillStyle = alpha(c.bgSurface, 0.92);
  ctx.fill();
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 2.6;
  ctx.stroke();

  const pad = 12;
  const bx = x + pad, by = y + pad, bw = w - pad * 2, bh = h - pad * 2;
  const px = (nx) => bx + nx * bw;
  const py = (ny) => by + ny * bh;
  const meta = { pistonRect: null };

  // Preset-specific chamber interiors
  if (state.preset === 'osmosis') {
    // Left hypotonic tint, right hypertonic tint, central dashed SPM membrane
    ctx.fillStyle = alpha(c.s1, 0.08);
    ctx.fillRect(bx, by, bw * 0.5, bh);
    ctx.fillStyle = alpha(c.s4, 0.1);
    ctx.fillRect(bx + bw * 0.5, by, bw * 0.5, bh);

    // Semi-permeable membrane (SPM)
    const mx = px(0.5);
    ctx.save();
    ctx.strokeStyle = c.warning;
    ctx.lineWidth = 4;
    ctx.setLineDash([8, 7]);
    ctx.beginPath();
    ctx.moveTo(mx, by + 4);
    ctx.lineTo(mx, by + bh - 4);
    ctx.stroke();
    ctx.restore();

    // Direction arrow showing water flow (Forward vs RO)
    const isRO = state.readouts.isRO;
    const flowY = by + 22;
    ctx.save();
    ctx.strokeStyle = isRO ? c.good : c.accent;
    ctx.fillStyle = isRO ? c.good : c.accent;
    ctx.lineWidth = 3;
    const xA = isRO ? mx + 44 : mx - 44;
    const xB = isRO ? mx - 44 : mx + 44;
    ctx.beginPath();
    ctx.moveTo(xA, flowY);
    ctx.lineTo(xB, flowY);
    ctx.stroke();
    const dir = isRO ? -1 : 1;
    ctx.beginPath();
    ctx.moveTo(xB, flowY);
    ctx.lineTo(xB - dir * 10, flowY - 6);
    ctx.lineTo(xB - dir * 10, flowY + 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Back-pressure indicator piston bar on top-right
    const pBarW = 86;
    const pBarX = bx + bw - pBarW - 10;
    const pBarY = by + 6 + (state.backPressureAtm / 4) * 26;
    rr(ctx, pBarX, pBarY, pBarW, 14, 6);
    ctx.fillStyle = isRO ? c.good : c.s8;
    ctx.fill();
    ctx.strokeStyle = darken(isRO ? c.good : c.s8, 0.35);
    ctx.lineWidth = 2;
    ctx.stroke();
    meta.pistonRect = { x: pBarX, y: pBarY - 12, w: pBarW, h: 38 };
  } else if (state.preset === 'pn-junction') {
    const dep = state.readouts.depletionFrac;
    const xL = px(0.5 - dep / 2);
    const xR = px(0.5 + dep / 2);
    ctx.fillStyle = alpha(c.s4, 0.1);
    ctx.fillRect(bx, by, xL - bx, bh);
    ctx.fillStyle = alpha(c.s1, 0.1);
    ctx.fillRect(xR, by, bx + bw - xR, bh);
    // Depletion zone band
    ctx.fillStyle = alpha(state.readouts.conducting ? c.good : c.warning, 0.16);
    ctx.fillRect(xL, by, xR - xL, bh);
    ctx.strokeStyle = state.readouts.conducting ? c.good : c.warning;
    ctx.lineWidth = 2;
    ctx.strokeRect(xL, by, xR - xL, bh);

    ctx.font = font(c, 800, 14, true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'center';
    ctx.fillText('p-type', bx + (xL - bx) * 0.5, by + 22);
    ctx.fillText('n-type', xR + (bx + bw - xR) * 0.5, by + 22);
    ctx.fillStyle = state.readouts.conducting ? c.good : c.warning;
    ctx.fillText(state.readouts.conducting ? 'Barrier Collapsed!' : 'Depletion Zone', px(0.5), by + bh - 12);
  } else if (state.preset === 'micelle') {
    // Central grease droplet
    const gx = px(0.5), gy = py(0.5), gr = Math.min(bw, bh) * 0.15;
    drawBall(ctx, c, gx, gy, gr, c.s2, { sheen: true });
    ctx.font = font(c, 800, 14, true);
    ctx.fillStyle = inkOn(c, c.s2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Grease', gx, gy + 1);
  }

  // Draw particles using Quill 4-layer SimAtom.drawBall
  const radScale = Math.min(bw, bh);
  for (const p of state.particles) {
    const cxp = px(p.x), cyp = py(p.y);
    const rp = Math.max(4.5, p.r * radScale);
    if (p.kind === 'gas') {
      const spd = Math.hypot(p.vx, p.vy);
      const col = spd > 0.65 ? c.s6 : spd > 0.38 ? c.warning : c.s1;
      drawBall(ctx, c, cxp, cyp, rp, col, { sheen: true });
    } else if (p.kind === 'water') {
      drawBall(ctx, c, cxp, cyp, rp, c.s1, { sheen: true });
    } else if (p.kind === 'solute') {
      drawBall(ctx, c, cxp, cyp, rp, c.s4, { sheen: true });
    } else if (p.kind === 'ion') {
      const jx = Math.sin(state.time * 9 + p.phase) * 2.5;
      const jy = Math.cos(state.time * 8 + p.phase) * 2.5;
      drawBall(ctx, c, cxp + jx, cyp + jy, rp, c.s8, { sheen: true });
      ctx.font = font(c, 800, 14, true);
      ctx.fillStyle = inkOn(c, c.s8);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('+', cxp + jx, cyp + jy + 0.5);
    } else if (p.kind === 'electron') {
      drawBall(ctx, c, cxp, cyp, rp, c.accent, { sheen: true });
    } else if (p.kind === 'hole') {
      ctx.beginPath();
      ctx.arc(cxp, cyp, rp, 0, Math.PI * 2);
      ctx.fillStyle = alpha(c.s4, 0.25);
      ctx.fill();
      ctx.strokeStyle = c.s4;
      ctx.lineWidth = 2.6;
      ctx.stroke();
    } else if (p.kind === 'surfactant') {
      const ang = Math.atan2(py(0.5) - cyp, px(0.5) - cxp);
      // Hydrophobic tail pointing inward toward grease
      ctx.strokeStyle = c.warning;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cxp, cyp);
      ctx.lineTo(cxp + Math.cos(ang) * 20, cyp + Math.sin(ang) * 20);
      ctx.stroke();
      // Hydrophilic polar head
      drawBall(ctx, c, cxp, cyp, rp, c.s1, { sheen: true });
    }
  }

  // Magnetic domains
  if (state.preset === 'mag-domains') {
    for (const d of state.domains) {
      const dx = px(d.x), dy = py(d.y);
      rr(ctx, dx - 34, dy - 26, 68, 52, 10);
      ctx.fillStyle = alpha(c.s5, 0.16);
      ctx.fill();
      ctx.strokeStyle = c.stroke;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(d.ang);
      ctx.strokeStyle = c.accent;
      ctx.fillStyle = c.accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-18, 0);
      ctx.lineTo(14, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(20, 0);
      ctx.lineTo(8, -7);
      ctx.lineTo(8, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Draggable metallic piston for ideal-gas
  if (state.preset === 'ideal-gas') {
    const pX = px(state.volumeFrac);
    // Dead space behind piston
    if (state.volumeFrac < 0.99) {
      ctx.fillStyle = alpha(c.stroke, 0.16);
      ctx.fillRect(pX, by, bx + bw - pX, bh);
    }
    // Piston head with 4-layer metallic Quill shading
    const headW = 20;
    rr(ctx, pX - 4, by, headW, bh, 8);
    ctx.fillStyle = c.stroke;
    ctx.fill();
    rr(ctx, pX - 1, by + 4, headW - 8, bh - 8, 5);
    ctx.fillStyle = lighten(c.stroke, 0.28);
    ctx.fill();
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 2.4;
    rr(ctx, pX - 4, by, headW, bh, 8);
    ctx.stroke();

    // Grip bars in center of piston
    const gy = by + bh / 2;
    ctx.strokeStyle = c.bgDeep;
    ctx.lineWidth = 2.4;
    for (const dy of [-10, 0, 10]) {
      ctx.beginPath();
      ctx.moveTo(pX + 2, gy + dy);
      ctx.lineTo(pX + 10, gy + dy);
      ctx.stroke();
    }
    // Drag pill hint
    pill(ctx, c, 'Drag V', pX + 6, by + 24, { variant: 'tint', tone: c.accent, size: 14, display: true });
    meta.pistonRect = { x: pX - 18, y: by, w: 46, h: bh, bx, bw };

    // Maxwell-Boltzmann live speed histogram inset (bottom-left)
    if (o.showHistogram !== false) {
      const bins = speedHistogram(state, 8);
      const maxB = Math.max(6, ...bins);
      const hw = 176, hh = 78, hx = bx + 10, hy = by + bh - hh - 10;
      drawCard(ctx, c, hx, hy, hw, hh, 1, { accent: c.s1 });
      const barW = (hw - 20) / bins.length;
      bins.forEach((cnt, idx) => {
        const bhBar = (cnt / maxB) * (hh - 36);
        ctx.fillStyle = idx >= 5 ? c.s6 : idx >= 3 ? c.warning : c.s1;
        ctx.fillRect(hx + 10 + idx * barW + 1, hy + hh - 24 - bhBar, barW - 3, bhBar);
      });
      ctx.font = font(c, 800, 14);
      ctx.fillStyle = c.labelMuted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('M-B Speeds', hx + hw / 2, hy + hh - 4);
    }
  }

  ctx.restore();
  return meta;
}
