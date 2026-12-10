/**
 * SimCircuitCanvas - Authentic Quill 4-layer apparatus circuit renderer:
 * grounded lab breadboard with brass binding posts, ceramic banded resistors,
 * sliding rheostat wiper, analog galvanometer dial bezel with scale ticks &
 * zero zone, DC bench supply pack, rotating AC Phasor Scope + live v(t)/i(t)
 * oscilloscope + Impedance Triangle, and 220 V Domestic Distribution Board
 * with analog load ammeter, glass cartridge fuse, and rocker-switch appliances.
 *
 * Full 680x520 world; lookOf() rim/lip/pill; Fredoka titles; >=14px labels;
 * closed SimTheme c.* tokens only. ASCII only.
 */
import {
  alpha, darken, lighten, mix, luma, rr, font, pill, chipRow, drawShadow,
  drawBackdrop, drawCard, inkOn, clamp,
} from './SimLook.js';
import { lookOf } from './lookProfile.js';

const TAU = Math.PI * 2;
const isDay = (c) => luma(c.bgDeep) > 0.5;

function quillRect(ctx, x, y, w, h, r, tone, opts = {}) {
  const L = lookOf();
  const rad = r * L.radius;
  ctx.save();
  rr(ctx, x, y, w, h, rad);
  ctx.fillStyle = tone;
  ctx.fill();

  ctx.save();
  rr(ctx, x, y, w, h, rad);
  ctx.clip();
  if (!opts.flat) {
    ctx.fillStyle = darken(tone, opts.shade ?? 0.18);
    ctx.fillRect(x - 1, y + h * 0.62, w + 2, h * 0.4 + 2);
  }
  if (!opts.noGloss && L.gloss > 0.05) {
    const gh = Math.min(8, Math.max(2.5, h * 0.14));
    ctx.fillStyle = alpha(lighten(tone, 0.44), 0.55 * L.gloss);
    rr(ctx, x + 5, y + Math.min(5, Math.max(2, h * 0.08)), Math.max(4, w - 10), gh, 2);
    ctx.fill();
  }
  ctx.restore();

  if (opts.lw !== 0) {
    rr(ctx, x, y, w, h, rad);
    ctx.strokeStyle = opts.rimCol ?? darken(tone, 0.4);
    ctx.lineWidth = (opts.lw ?? 2.4) * L.rim;
    ctx.stroke();
  }
  ctx.restore();
}

function quillKnob(ctx, x, y, r, tone, lw = 2) {
  const L = lookOf();
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = tone;
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.clip();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.96, 0, TAU, true);
  ctx.fillStyle = darken(tone, 0.22);
  ctx.fill('evenodd');
  ctx.restore();
  if (L.gloss > 0.05 && r > 4) {
    ctx.beginPath();
    ctx.arc(x - r * 0.28, y - r * 0.28, r * 0.26, 0, TAU);
    ctx.fillStyle = alpha(lighten(tone, 0.6), 0.72 * L.gloss);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.strokeStyle = darken(tone, 0.44);
  ctx.lineWidth = lw * L.rim;
  ctx.stroke();
  ctx.restore();
}

function brassColor(c) {
  return darken(mix(c.s2, c.gold, 0.55), isDay(c) ? 0.05 : 0.1);
}

function drawWire(ctx, c, x1, y1, x2, y2, col) {
  const wireCol = col || (isDay(c) ? darken(c.stroke, 0.25) : lighten(c.stroke, 0.35));
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = darken(wireCol, 0.4);
  ctx.lineWidth = 5.4;
  ctx.stroke();
  ctx.strokeStyle = wireCol;
  ctx.lineWidth = 3.2;
  ctx.stroke();
  ctx.restore();
}

function drawComponentBody(ctx, c, comp, branch, len) {
  const k = comp.kind;
  const half = Math.min(len * 0.34, 34);
  const brass = brassColor(c);
  const day = isDay(c);

  // Connecting leads up to component body
  drawWire(ctx, c, -len / 2, 0, -half + 2, 0);
  drawWire(ctx, c, half - 2, 0, len / 2, 0);

  if (k === 'resistor' || k === 'rheostat') {
    const bw = Math.min(half * 1.9, 54);
    const bh = 22;
    const ceramic = day ? lighten(mix(c.strata1 || c.s2, c.bgSurface, 0.4), 0.18) : mix(c.strata1 || c.s2, c.bgSurface, 0.48);
    // Chunky 4-layer ceramic resistor body
    quillRect(ctx, -bw / 2, -bh / 2, bw, bh, 9, ceramic, { lw: 2.2 });
    // Classic 4 color-code bands
    const bands = [c.s6, c.s8, c.s1, brass];
    bands.forEach((bcol, i) => {
      const bx = -bw * 0.34 + i * (bw * 0.22);
      ctx.fillStyle = bcol;
      ctx.fillRect(bx, -bh / 2 + 2.5, 4.5, bh - 5);
    });
    if (k === 'rheostat') {
      // Sliding wiper bar & tactile brass knob on top
      const frac = clamp((Number(comp.value ?? 30) - 10) / 50, 0, 1);
      const wx = -bw * 0.36 + frac * (bw * 0.72);
      ctx.beginPath();
      ctx.moveTo(-bw * 0.45, -bh / 2 - 8);
      ctx.lineTo(bw * 0.45, -bh / 2 - 8);
      ctx.strokeStyle = c.stroke;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.stroke();
      quillKnob(ctx, wx, -bh / 2 - 8, 6.5, c.accent, 1.8);
    }
  } else if (k === 'cell' || k === 'battery') {
    // Chunky 4-layer DC Bench Power Pack housing
    const bw = 78;
    const bh = 38;
    const bodyCol = day ? mix(c.bgSurface, c.stroke, 0.25) : mix(c.bgSurface, c.s5, 0.22);
    quillRect(ctx, -bw / 2, -bh / 2, bw, bh, 10, bodyCol, { lw: 2.6 });
    // Red '+' & Blue '-' insulated terminal collars
    quillKnob(ctx, -bw / 2 + 12, 0, 7, c.s6, 1.8);
    quillKnob(ctx, bw / 2 - 12, 0, 7, c.accent, 1.8);
    // Voltage readout screen in center (high contrast in both Dark & Light)
    rr(ctx, -21, -12, 42, 24, 5);
    ctx.fillStyle = c.bgSurface;
    ctx.fill();
    ctx.strokeStyle = c.stroke;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.font = font(c, 800, 14, true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${comp.value ?? 12}V`, 0, 1);
    ctx.font = font(c, 800, 14, false);
    ctx.fillStyle = c.s6;
    ctx.fillText('+', -bw / 2 + 12, -bh / 2 - 9);
    ctx.fillStyle = c.accent;
    ctx.fillText('\u2212', bw / 2 - 12, -bh / 2 - 9);
  } else if (k === 'galvanometer' || k === 'ammeter' || k === 'voltmeter') {
    // Drawn upright in drawCircuit so dial text & needle are never rotated sideways!
    drawWire(ctx, c, -half, 0, half, 0);
  } else if (k === 'switch') {
    const closed = comp.closed !== false;
    quillKnob(ctx, -18, 0, 5.5, brass, 1.6);
    quillKnob(ctx, 18, 0, 5.5, brass, 1.6);
    ctx.beginPath();
    ctx.moveTo(-18, 0);
    ctx.lineTo(17, closed ? 0 : -18);
    ctx.strokeStyle = closed ? c.good : c.warning;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.stroke();
  } else if (k === 'bulb') {
    const r = 18;
    const pwr = clamp((branch?.p ?? 0) / 10, 0, 1);
    if (pwr > 0.05) {
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, r + 18 * pwr);
      g.addColorStop(0, alpha(c.gold, 0.55 * pwr));
      g.addColorStop(1, alpha(c.gold, 0));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, r + 18 * pwr, 0, TAU); ctx.fill();
    }
    quillKnob(ctx, 0, 0, r, mix(c.glass, c.gold, 0.25 + pwr * 0.55), 2.4);
  } else if (k === 'capacitor') {
    quillRect(ctx, -11, -18, 6, 36, 3, c.s7, { lw: 1.8 });
    quillRect(ctx, 5, -18, 6, 36, 3, c.s7, { lw: 1.8 });
  } else if (k === 'inductor') {
    ctx.beginPath();
    for (let i = 0; i < 4; i++) ctx.arc(-24 + (i + 0.5) * 12, 0, 6, Math.PI, 0, false);
    ctx.strokeStyle = c.s8;
    ctx.lineWidth = 3.8;
    ctx.lineCap = 'round';
    ctx.stroke();
  } else {
    drawWire(ctx, c, -half, 0, half, 0);
  }
}

/** Upright chunky 4-layer Analog Meter Dial (Galvanometer / Ammeter / Voltmeter). */
function drawAnalogMeter(ctx, c, x, y, r, kind, branch) {
  const day = isDay(c);
  const bal = kind === 'galvanometer' && branch && Math.abs(branch.i) < 1e-3;
  const bezelCol = bal ? c.good : (kind === 'galvanometer' ? c.s3 : (kind === 'ammeter' ? c.s1 : c.s2));

  ctx.save();
  if (bal) {
    ctx.beginPath();
    ctx.arc(x, y, r + 10, 0, TAU);
    ctx.fillStyle = alpha(c.good, 0.24);
    ctx.fill();
  }
  drawShadow(ctx, c, x, y + r + 3, r * 0.85, 5, 0.45);
  quillKnob(ctx, x, y, r, bezelCol, 2.6);

  // Inner meter face
  ctx.beginPath();
  ctx.arc(x, y, r - 5, 0, TAU);
  ctx.fillStyle = day ? lighten(c.bgSurface, 0.2) : darken(c.bgDeep, 0.2);
  ctx.fill();
  ctx.strokeStyle = alpha(c.stroke, 0.65);
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Graduated scale arc (- to 0 to +)
  const sr = r - 10;
  ctx.beginPath();
  ctx.arc(x, y + 4, sr, Math.PI * 1.18, Math.PI * 1.82);
  ctx.strokeStyle = alpha(c.labelMuted, 0.7);
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Scale ticks (5 major)
  for (let i = -2; i <= 2; i++) {
    const a = -Math.PI / 2 + i * 0.45;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (sr - 4), y + 4 + Math.sin(a) * (sr - 4));
    ctx.lineTo(x + Math.cos(a) * (sr + 1), y + 4 + Math.sin(a) * (sr + 1));
    ctx.strokeStyle = i === 0 ? c.good : c.labelMuted;
    ctx.lineWidth = i === 0 ? 2.6 : 1.5;
    ctx.stroke();
  }

  // Live pivoting needle
  const defl = branch ? clamp(branch.i * 11, -0.95, 0.95) : 0;
  const nAng = -Math.PI / 2 + defl * 0.9;
  ctx.beginPath();
  ctx.moveTo(x, y + 6);
  ctx.lineTo(x + Math.cos(nAng) * (sr - 2), y + 6 + Math.sin(nAng) * (sr - 2));
  ctx.strokeStyle = bal ? c.good : c.s6;
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  ctx.stroke();
  quillKnob(ctx, x, y + 6, 4.2, brassColor(c), 1.4);

  // Crisp letter badge
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const ch = kind === 'galvanometer' ? 'G' : (kind === 'ammeter' ? 'A' : 'V');
  ctx.fillText(ch, x, y + r - 12);
  ctx.restore();
}

/**
 * Draw full Quill-grade 4-layer circuit board from `circuitSpec(cfg)`.
 */
export function drawCircuit(ctx, c, spec, t = 0, o = {}) {
  const rect = o.rect || { x: 26, y: 60, w: 628, h: 360 };
  const [cols, rows] = spec.grid;
  const padX = o.padX ?? 62;
  const padY = o.padY ?? 46;
  const stepX = (rect.w - padX * 2) / Math.max(1, cols - 1);
  const stepY = (rect.h - padY * 2) / Math.max(1, rows - 1);
  const toXY = (n) => ({ x: rect.x + padX + n.gx * stepX, y: rect.y + padY + n.gy * stepY });
  const nodePos = new Map(spec.nodes.map((n) => [n.id, toXY(n)]));
  const currentMode = o.currentMode || 'conventional';
  const showCurrents = o.showCurrents !== false;
  const day = isDay(c);
  const brass = brassColor(c);

  ctx.save();
  // Grounded 4-layer insulated breadboard mat with brass corner mounting screws
  drawShadow(ctx, c, rect.x + rect.w / 2, rect.y + rect.h + 8, rect.w * 0.46, 8, 0.55);
  const boardCol = day ? lighten(c.bgSurface, 0.08) : mix(c.bgSurface, c.bgDeep, 0.35);
  quillRect(ctx, rect.x, rect.y, rect.w, rect.h, 16, boardCol, { flat: true, noGloss: true, lw: 2.8 });

  // Subtle solder-pad breadboard dots
  ctx.fillStyle = alpha(c.stroke, 0.22);
  for (let gx = rect.x + 28; gx < rect.x + rect.w - 20; gx += 26) {
    for (let gy = rect.y + 28; gy < rect.y + rect.h - 20; gy += 26) {
      ctx.beginPath(); ctx.arc(gx, gy, 1.3, 0, TAU); ctx.fill();
    }
  }
  // 4 brass corner screws
  for (const [sx, sy] of [
    [rect.x + 16, rect.y + 16], [rect.x + rect.w - 16, rect.y + 16],
    [rect.x + 16, rect.y + rect.h - 16], [rect.x + rect.w - 16, rect.y + rect.h - 16],
  ]) {
    quillKnob(ctx, sx, sy, 5, brass, 1.5);
  }

  // Pass 1: Wires & rotated component bodies
  const meters = [];
  for (const comp of spec.components) {
    const p1 = nodePos.get(comp.from);
    const p2 = nodePos.get(comp.to);
    if (!p1 || !p2) continue;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) continue;
    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2;
    const ang = Math.atan2(dy, dx);
    const br = spec.dc?.branches?.[comp.id] || null;

    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(ang);
    drawComponentBody(ctx, c, comp, br, len);
    ctx.restore();

    if (comp.kind === 'galvanometer' || comp.kind === 'ammeter' || comp.kind === 'voltmeter') {
      meters.push({ comp, mx, my, br });
    }

    // Animated glowing conventional chevrons OR cyan electron drift beads
    if (showCurrents && br && Math.abs(br.i) > 1e-3 && comp.kind !== 'voltmeter') {
      const convSign = br.i >= 0 ? 1 : -1;
      const flowDir = currentMode === 'electron' ? -convSign : convSign;
      const speed = clamp(Math.abs(br.i) * 0.4, 0.28, 1.4);
      const phase = ((t * speed) % 1 + 1) % 1;
      const count = len > 150 ? 3 : 2;
      for (let k = 0; k < count; k++) {
        const uRaw = (k + phase) / count;
        const u = flowDir > 0 ? uRaw : 1 - uRaw;
        if (comp.kind !== 'wire' && Math.abs(u - 0.5) < 0.24) continue;
        const fx = p1.x + dx * u;
        const fy = p1.y + dy * u;
        if (currentMode === 'electron') {
          ctx.beginPath(); ctx.arc(fx, fy, 8, 0, TAU);
          ctx.fillStyle = alpha(c.electron || c.s1, 0.3); ctx.fill();
          quillKnob(ctx, fx, fy, 4.8, c.electron || c.s1, 1.4);
        } else {
          const a = flowDir > 0 ? ang : ang + Math.PI;
          ctx.beginPath();
          ctx.moveTo(fx + Math.cos(a) * 6.5, fy + Math.sin(a) * 6.5);
          ctx.lineTo(fx - Math.cos(a - 0.58) * 6.5, fy - Math.sin(a - 0.58) * 6.5);
          ctx.lineTo(fx - Math.cos(a + 0.58) * 6.5, fy - Math.sin(a + 0.58) * 6.5);
          ctx.closePath();
          ctx.fillStyle = c.warning;
          ctx.fill();
        }
      }
    }

    // Readable >=14px component labels
    if (o.showValues !== false && comp.label && comp.kind !== 'wire' && comp.kind !== 'galvanometer') {
      const ox = comp.labelOffset?.[0] ?? 0;
      const oy = comp.labelOffset?.[1] ?? (comp.labelSide === 'below' ? 30 : -26);
      ctx.font = font(c, 800, 14, false);
      ctx.fillStyle = c.label;
      ctx.textAlign = ox < -10 ? 'right' : (ox > 10 ? 'left' : 'center');
      ctx.textBaseline = 'middle';
      ctx.fillText(comp.label, mx + ox, my + oy);
      if (br && comp.showI) {
        ctx.font = font(c, 700, 14, false);
        ctx.fillStyle = c.accent;
        ctx.fillText(`${Math.abs(br.i).toFixed(2)} A`, mx + ox, my + oy + 17);
      }
    }
  }

  // Pass 2: Upright analog meters on top of leads
  for (const m of meters) {
    drawAnalogMeter(ctx, c, m.mx, m.my, 28, m.comp.kind, m.br);
  }

  // Pass 3: Brass binding posts at every junction node (degree >= 3)
  for (const n of spec.nodes) {
    const p = nodePos.get(n.id);
    if (!p) continue;
    if ((spec.degree[n.id] || 0) >= 3) {
      quillKnob(ctx, p.x, p.y, 6.5, brass, 1.8);
    }
    if (n.label) {
      ctx.font = font(c, 800, 14, true);
      ctx.fillStyle = c.label;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(n.label, p.x, p.y - 12);
    }
  }

  ctx.restore();
}

/**
 * Full 680x520 AC Series LCR Rotating Phasor Scope + Live v(t)/i(t) Oscilloscope + Impedance Triangle.
 */
export function drawPhasorWheel(ctx, c, acSol, rect, t = 0) {
  const { x, y, w, h } = rect;
  const day = isDay(c);
  const scopeCx = x + 168;
  const scopeCy = y + h * 0.52;
  const rad = 112;
  const st = acSol.at(t);
  const wt = st.angleRad;
  const iAng = wt - acSol.phiRad;

  ctx.save();
  // Left hero: Chunky 4-layer circular Phasor Scope Bezel
  drawShadow(ctx, c, scopeCx, scopeCy + rad + 18, rad * 0.85, 8, 0.55);
  quillKnob(ctx, scopeCx, scopeCy, rad + 14, day ? mix(c.bgSurface, c.stroke, 0.25) : mix(c.bgSurface, c.stroke, 0.4), 3);
  ctx.beginPath();
  ctx.arc(scopeCx, scopeCy, rad + 2, 0, TAU);
  ctx.fillStyle = day ? lighten(c.bgSurface, 0.16) : darken(c.bgDeep, 0.22);
  ctx.fill();

  // Concentric polar rings & crosshairs
  ctx.strokeStyle = alpha(c.stroke, 0.35);
  ctx.lineWidth = 1.4;
  for (const frac of [0.35, 0.68, 1]) {
    ctx.beginPath(); ctx.arc(scopeCx, scopeCy, rad * frac, 0, TAU); ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(scopeCx - rad, scopeCy); ctx.lineTo(scopeCx + rad, scopeCy);
  ctx.moveTo(scopeCx, scopeCy - rad); ctx.lineTo(scopeCx, scopeCy + rad);
  ctx.stroke();

  // Shaded phase angle wedge phi between I and V
  if (Math.abs(acSol.phiRad) > 0.04) {
    ctx.beginPath();
    ctx.moveTo(scopeCx, scopeCy);
    const a1 = -iAng;
    const a2 = -wt;
    ctx.arc(scopeCx, scopeCy, rad * 0.36, Math.min(a1, a2), Math.max(a1, a2));
    ctx.closePath();
    ctx.fillStyle = alpha(c.warning, 0.28);
    ctx.fill();
  }

  const drawVec = (ang, len, col, lbl) => {
    const ex = scopeCx + Math.cos(ang) * len;
    const ey = scopeCy - Math.sin(ang) * len;
    ctx.beginPath(); ctx.moveTo(scopeCx, scopeCy); ctx.lineTo(ex, ey);
    ctx.strokeStyle = alpha(col, 0.32); ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = 3.4; ctx.stroke();
    const ha = Math.atan2(ey - scopeCy, ex - scopeCx);
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - Math.cos(ha - 0.45) * 11, ey - Math.sin(ha - 0.45) * 11);
    ctx.lineTo(ex - Math.cos(ha + 0.45) * 11, ey - Math.sin(ha + 0.45) * 11);
    ctx.closePath();
    ctx.fillStyle = col; ctx.fill();
    if (lbl) {
      ctx.font = font(c, 800, 14, false);
      ctx.fillStyle = col;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lbl, ex + Math.cos(ang) * 16, ey - Math.sin(ang) * 16);
    }
  };

  const maxV = Math.max(acSol.vRms, acSol.vL, acSol.vC, 1);
  drawVec(iAng, rad * 0.68, c.good, 'I');
  drawVec(iAng + Math.PI / 2, clamp((acSol.vL / maxV) * rad * 0.86, 16, rad * 0.88), c.s8, 'V_L');
  drawVec(iAng - Math.PI / 2, clamp((acSol.vC / maxV) * rad * 0.86, 16, rad * 0.88), c.s7, 'V_C');
  drawVec(wt, (acSol.vRms / maxV) * rad * 0.9, c.s6, 'V');
  quillKnob(ctx, scopeCx, scopeCy, 5.5, brassColor(c), 1.6);

  // Top-right: Framed Oscilloscope card showing live v(t) & i(t) waveforms
  const oscX = x + 324;
  const oscY = y + 20;
  const oscW = w - 340;
  const oscH = 154;
  drawCard(ctx, c, oscX, oscY, oscW, oscH, 1, { accent: c.s1 });
  const oMid = oscY + oscH * 0.58;
  ctx.beginPath();
  ctx.moveTo(oscX + 12, oMid); ctx.lineTo(oscX + oscW - 12, oMid);
  ctx.strokeStyle = alpha(c.stroke, 0.45); ctx.lineWidth = 1.4; ctx.stroke();

  const plotWave = (phaseShift, amp, col) => {
    ctx.beginPath();
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const px = oscX + 14 + u * (oscW - 28);
      const py = oMid - Math.sin(wt + u * TAU * 1.4 - phaseShift) * amp;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.8;
    ctx.stroke();
  };
  plotWave(0, 38, c.s6);
  plotWave(acSol.phiRad, 26, c.good);

  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = c.label; ctx.textAlign = 'left';
  ctx.fillText('Live v(t) & i(t)', oscX + 14, oscY + 25);
  ctx.font = font(c, 800, 14, false);
  ctx.fillStyle = c.s6; ctx.textAlign = 'right';
  ctx.fillText('v(t)', oscX + oscW - 50, oscY + 25);
  ctx.fillStyle = c.good;
  ctx.fillText('i(t)', oscX + oscW - 14, oscY + 25);

  // Bottom-right: Impedance Triangle card
  const triY = oscY + oscH + 14;
  const triH = h - oscH - 52;
  drawCard(ctx, c, oscX, triY, oscW, triH, 1, { accent: c.s6 });

  const tx0 = oscX + 22;
  const ty0 = triY + triH * 0.62;
  const maxImp = Math.max(acSol.z, 1);
  const rLen = clamp((acSol.r / maxImp) * (oscW * 0.48), 32, oscW * 0.5);
  const xLen = clamp((acSol.xNet / maxImp) * (triH * 0.46), -triH * 0.34, triH * 0.34);

  ctx.beginPath();
  ctx.moveTo(tx0, ty0); ctx.lineTo(tx0 + rLen, ty0); ctx.lineTo(tx0 + rLen, ty0 - xLen); ctx.closePath();
  ctx.fillStyle = alpha(c.accent, 0.18); ctx.fill();
  ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.strokeStyle = c.s1; ctx.beginPath(); ctx.moveTo(tx0, ty0); ctx.lineTo(tx0 + rLen, ty0); ctx.stroke();
  ctx.strokeStyle = c.s8; ctx.beginPath(); ctx.moveTo(tx0 + rLen, ty0); ctx.lineTo(tx0 + rLen, ty0 - xLen); ctx.stroke();
  ctx.strokeStyle = c.s6; ctx.beginPath(); ctx.moveTo(tx0, ty0); ctx.lineTo(tx0 + rLen, ty0 - xLen); ctx.stroke();

  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = c.label; ctx.textAlign = 'left';
  ctx.fillText('Impedance Triangle', oscX + 14, triY + 25);
  ctx.font = font(c, 800, 14, false);
  ctx.fillStyle = c.s1; ctx.fillText(`R = ${acSol.r} \u03a9`, tx0, ty0 + 24);
  ctx.fillStyle = c.s8; ctx.fillText(`X = ${acSol.xNet.toFixed(1)} \u03a9`, tx0 + 96, ty0 + 24);
  ctx.textAlign = 'right';
  ctx.fillStyle = c.s6; ctx.fillText(`Z = ${acSol.z.toFixed(1)} \u03a9`, oscX + oscW - 14, triY + 25);
  ctx.textAlign = 'left';

  ctx.restore();
}

/**
 * Full 680x520 Class 10 220 V Domestic Distribution Board with analog load ammeter,
 * 4-layer glass cartridge fuse, L/N/E busbars, and rocker-switch appliance cards.
 */
export function drawDomesticPanel(ctx, c, domSol, rect, t = 0) {
  const { x, y, w, h } = rect;
  const day = isDay(c);
  const brass = brassColor(c);

  ctx.save();
  // Grounded 4-layer distribution panel enclosure
  drawShadow(ctx, c, x + w / 2, y + h + 8, w * 0.46, 8, 0.55);
  quillRect(ctx, x, y, w, h, 16, day ? lighten(c.bgSurface, 0.08) : mix(c.bgSurface, c.bgDeep, 0.34), {
    flat: true,
    noGloss: true,
    lw: 2.8,
    rimCol: domSol.fuseTripped ? c.s6 : darken(c.stroke, 0.25),
  });

  // Left: Analog Main Load Ammeter (0..25 A with red danger zone > 15 A)
  const dialX = x + 78;
  const dialY = y + 92;
  const dialR = 50;
  quillKnob(ctx, dialX, dialY, dialR + 6, domSol.fuseTripped ? c.s6 : c.stroke, 2.6);
  ctx.beginPath(); ctx.arc(dialX, dialY, dialR, 0, TAU);
  ctx.fillStyle = day ? lighten(c.bgSurface, 0.2) : darken(c.bgDeep, 0.24); ctx.fill();
  // Safe green arc (0..15 A) + Red overload arc (15..25 A)
  const aStart = Math.PI * 0.8;
  const aSpan = Math.PI * 1.4;
  const aLimit = aStart + (domSol.fuseRatingA / 25) * aSpan;
  ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(dialX, dialY, dialR - 10, aStart, aLimit); ctx.strokeStyle = c.good; ctx.stroke();
  ctx.beginPath(); ctx.arc(dialX, dialY, dialR - 10, aLimit, aStart + aSpan); ctx.strokeStyle = c.s6; ctx.stroke();
  // Needle
  const frac = clamp(domSol.totalI / 25, 0, 1);
  const nAng = aStart + frac * aSpan;
  ctx.beginPath(); ctx.moveTo(dialX, dialY); ctx.lineTo(dialX + Math.cos(nAng) * (dialR - 14), dialY + Math.sin(nAng) * (dialR - 14));
  ctx.strokeStyle = domSol.fuseTripped ? c.s6 : c.warning; ctx.lineWidth = 3.2; ctx.stroke();
  quillKnob(ctx, dialX, dialY, 5.5, brass, 1.4);
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = domSol.fuseTripped ? c.s6 : c.label;
  ctx.textAlign = 'center';
  ctx.fillText(`${domSol.totalI.toFixed(1)} A`, dialX, dialY + 26);

  // Three thick insulated L / N / E busbars
  const busL = x + 152;
  const busR = x + w - 26;
  const liveY = y + 54;
  const neutY = y + 96;
  const earthY = y + 138;
  for (const wr of [
    { y: liveY, col: c.s6, lbl: 'L (220 V Live)' },
    { y: neutY, col: c.accent, lbl: 'N (0 V Neutral)' },
    { y: earthY, col: c.good, lbl: 'E (Earth)' },
  ]) {
    drawWire(ctx, c, busL, wr.y, busR, wr.y, wr.col);
    ctx.font = font(c, 800, 14, false);
    ctx.fillStyle = wr.col;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(wr.lbl, busL + 4, wr.y - 6);
  }

  // 4-Layer Glass Cartridge Fuse on Live wire
  const fuseX = busL + 150;
  ctx.save();
  ctx.translate(fuseX, liveY);
  if (domSol.fuseTripped) {
    ctx.beginPath(); ctx.arc(0, 0, 26, 0, TAU);
    ctx.fillStyle = alpha(c.s6, 0.25 + 0.1 * Math.sin(t * 8)); ctx.fill();
  }
  quillRect(ctx, -30, -13, 12, 26, 4, brass, { lw: 1.8 });
  quillRect(ctx, 18, -13, 12, 26, 4, brass, { lw: 1.8 });
  rr(ctx, -18, -11, 36, 22, 5);
  ctx.fillStyle = alpha(c.glass, 0.35); ctx.fill();
  ctx.strokeStyle = domSol.fuseTripped ? c.s6 : c.glass; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.beginPath();
  if (!domSol.fuseTripped) {
    ctx.moveTo(-18, 0); ctx.bezierCurveTo(-6, -6, 6, 6, 18, 0);
    ctx.strokeStyle = c.gold;
  } else {
    ctx.moveTo(-18, 0); ctx.lineTo(-5, -5);
    ctx.moveTo(5, 5); ctx.lineTo(18, 0);
    ctx.strokeStyle = c.s6;
  }
  ctx.lineWidth = 2.8; ctx.stroke();
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = domSol.fuseTripped ? c.s6 : c.good;
  ctx.textAlign = 'center';
  ctx.fillText(domSol.fuseTripped ? 'FUSE BLOWN!' : `Fuse ${domSol.fuseRatingA}A OK`, 0, -19);
  ctx.restore();

  // 4 Chunky Quill Appliance Cards with tactile rocker switch & glowing LED
  const apps = domSol.appliances;
  const gap = (w - 44) / Math.max(1, apps.length);
  const boxY = earthY + 34;
  const boxH = 138;

  apps.forEach((ap, i) => {
    const cx = x + 22 + gap * (i + 0.5);
    const bw = gap - 14;
    const powered = ap.on && !domSol.fuseTripped;

    // Color-coded parallel drop wires + brass tap screws
    drawWire(ctx, c, cx - 18, liveY, cx - 18, boxY, c.s6);
    drawWire(ctx, c, cx + 18, neutY, cx + 18, boxY, c.accent);
    ctx.save(); ctx.setLineDash([5, 4]);
    ctx.beginPath(); ctx.moveTo(cx, earthY); ctx.lineTo(cx, boxY);
    ctx.strokeStyle = c.good; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.restore();
    quillKnob(ctx, cx - 18, liveY, 4.5, brass, 1.4);
    quillKnob(ctx, cx + 18, neutY, 4.5, brass, 1.4);

    // 4-layer appliance housing card
    const cardTone = powered ? mix(c.bgSurface, c.gold, 0.16) : mix(c.bgSurface, c.bgDeep, 0.32);
    quillRect(ctx, cx - bw / 2, boxY, bw, boxH, 12, cardTone, {
      lw: 2.4,
      rimCol: powered ? c.gold : darken(c.stroke, 0.2),
    });

    // Status LED dot
    ctx.beginPath(); ctx.arc(cx + bw / 2 - 14, boxY + 14, 5, 0, TAU);
    ctx.fillStyle = powered ? c.good : (ap.on ? c.s6 : c.stroke);
    ctx.fill();

    ctx.font = font(c, 800, 15, true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ap.name, cx, boxY + 38);

    ctx.font = font(c, 800, 14, false);
    ctx.fillStyle = powered ? c.gold : c.labelMuted;
    ctx.fillText(`${ap.powerW} W`, cx, boxY + 66);
    ctx.fillStyle = powered ? c.accent : c.labelMuted;
    ctx.fillText(ap.on ? `${ap.currentA.toFixed(1)} A` : '0.0 A', cx, boxY + 88);

    // Tactile ON / OFF rocker pill
    const rockerTone = ap.on ? (domSol.fuseTripped ? c.s6 : c.good) : c.stroke;
    quillRect(ctx, cx - 30, boxY + 102, 60, 24, 9, rockerTone, { lw: 1.8 });
    ctx.font = font(c, 800, 14, true);
    ctx.fillStyle = inkOn(c, rockerTone);
    ctx.fillText(ap.on ? 'ON' : 'OFF', cx, boxY + 115);
  });

  ctx.restore();
}
