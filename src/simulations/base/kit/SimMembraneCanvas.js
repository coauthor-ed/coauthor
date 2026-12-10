/**
 * SimMembraneCanvas.js - Flagship 4-layer Quill Canvas2D Membrane & Bioenergetics renderers:
 * - drawFluidMosaic: animated Fluid-Mosaic phospholipid bilayer (bobbing glossy
 *   hydrophilic phosphate heads + wavy paired hydrophobic tails + cholesterol),
 *   transmembrane channel & ATP-gated carrier showing passive downhill vs uphill
 *   active solute flow
 * - drawNaKPump: sculpted E1/E2 Na+/K+-ATPase transporter in bilayer cycling
 *   3 Na+ OUT / 2 K+ IN / 1 ATP -> ADP + Pi with clickable 6-step bar
 * - drawAtpSynthase: inner mitochondrial membrane with high-[H+] IMS gradient
 *   streaming through spinning F0 c-ring + gamma stalk + F1 catalytic hexamer
 *   synthesizing glowing ATP bursts
 *
 * Strictly SimLook / SimAtom tokens; zero hardcoded hex/rgb; 100% ASCII.
 */
import {
  alpha, darken, font, inkOn, rr, star, drawCard,
} from './SimLook.js';
import { drawBall } from './SimAtom.js';

const TAU = Math.PI * 2;

function drawBenchCard() {
  // Full-stage canvas draws directly onto the scene backdrop (no double-box chrome).
}

/** Draw animated phospholipid bilayer spanning [x0, x1] around midY, skipping gap ranges. */
function drawBilayer(ctx, c, x0, x1, midY, t, gaps = [], headCol = null) {
  const hCol = headCol || c.warning;
  const tailCol = alpha(c.s2, 0.72);
  const step = 17;
  const halfGap = 32;

  // Hydrophobic core tint
  ctx.save();
  ctx.fillStyle = alpha(c.bgDeep, 0.34);
  ctx.fillRect(x0, midY - halfGap, x1 - x0, halfGap * 2);
  ctx.restore();

  let idx = 0;
  for (let lx = x0 + 10; lx <= x1 - 10; lx += step) {
    idx += 1;
    const inGap = gaps.some((g) => lx >= g[0] && lx <= g[1]);
    if (inGap) continue;
    const bob = Math.sin(t * 2.4 + idx * 0.55) * 2.2;
    const topY = midY - halfGap + bob;
    const botY = midY + halfGap + bob;

    // Wavy paired hydrophobic fatty-acid tails
    ctx.save();
    ctx.strokeStyle = tailCol;
    ctx.lineWidth = 1.9;
    ctx.lineCap = 'round';
    for (const off of [-3, 3]) {
      const sw = Math.sin(t * 3.1 + idx + off) * 2.2;
      // Top leaflet tail pointing inward
      ctx.beginPath();
      ctx.moveTo(lx + off, topY + 6);
      ctx.quadraticCurveTo(lx + off + sw, midY - 12, lx + off - sw * 0.6, midY - 3);
      ctx.stroke();
      // Bottom leaflet tail pointing inward
      ctx.beginPath();
      ctx.moveTo(lx + off, botY - 6);
      ctx.quadraticCurveTo(lx + off - sw, midY + 12, lx + off + sw * 0.6, midY + 3);
      ctx.stroke();
    }
    ctx.restore();

    // Hydrophilic phosphate heads
    drawBall(ctx, c, lx, topY, 6.2, hCol, { sheen: true });
    drawBall(ctx, c, lx, botY, 6.2, hCol, { sheen: true });
  }
}

/** Beat 0: Fluid-Mosaic Phospholipid Bilayer & Transport renderer. */
export function drawFluidMosaic(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const hits = [];

  ctx.save();
  drawBenchCard(ctx, c, rect);
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  const midY = y + h * 0.50;
  // Subtle Extracellular (top) vs Cytoplasmic (bottom) fluid wash
  ctx.fillStyle = alpha(c.s1, 0.08);
  ctx.fillRect(x, y, w, midY - y - 34);
  ctx.fillStyle = alpha(c.s3, 0.07);
  ctx.fillRect(x, midY + 34, w, y + h - (midY + 34));

  // Compartment headers + live concentration bars
  ctx.font = font(c, 800, 15, true);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = c.label;
  ctx.fillText(`Extracellular: ${spec.outerConc} mM`, x + 16, y + 22);
  ctx.fillStyle = c.label;
  ctx.fillText(`Cytoplasm: ${spec.innerConc} mM`, x + 16, y + h - 22);

  // Right-side compartment gradient indicator
  ctx.textAlign = 'right';
  ctx.fillStyle = spec.isUphill ? c.warning : c.accent;
  ctx.fillText(
    spec.isUphill ? 'UPHILL: Active (ATP)' : `DOWNHILL: \u0394C = ${Math.abs(spec.deltaC)} mM`,
    x + w - 16,
    y + 22,
  );

  // Channel protein (x = mid - 125) and Active Carrier (x = mid + 125)
  const chX = x + w * 0.34;
  const carX = x + w * 0.68;
  const gaps = [[chX - 30, chX + 30], [carX - 34, carX + 34]];
  drawBilayer(ctx, c, x + 16, x + w - 16, midY, t, gaps, c.warning);

  // 1. Transmembrane Channel Protein (highlighted in facilitated mode)
  const chActive = spec.mode === 'facilitated';
  const chCol = chActive ? c.accent : alpha(c.s1, 0.45);
  ctx.save();
  for (const side of [-1, 1]) {
    rr(ctx, chX + side * 16 - 12, midY - 46, 24, 92, 11);
    ctx.fillStyle = chCol;
    ctx.fill();
    ctx.strokeStyle = darken(chCol, 0.45);
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  // Open aqueous pore glow
  ctx.fillStyle = alpha(c.accent, chActive ? 0.25 : 0.08);
  ctx.fillRect(chX - 6, midY - 44, 12, 88);
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = chActive ? c.accent : c.labelMuted;
  ctx.textAlign = 'center';
  ctx.fillText('Channel Protein', chX, midY + 64);
  ctx.restore();
  hits.push({ kind: 'mode', value: 'facilitated', x: chX - 32, y: midY - 48, w: 64, h: 96 });

  // 2. Active Carrier Pump Protein (highlighted in active mode)
  const actActive = spec.mode === 'active';
  const carCol = actActive ? (spec.atpAvailable ? c.s5 : c.s6) : alpha(c.s5, 0.45);
  const flipPhase = actActive && spec.atpAvailable ? Math.sin(t * 3.2) : -1;
  ctx.save();
  ctx.translate(carX, midY);
  // Two sculpted rocking carrier lobes
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.rotate(side * flipPhase * 0.14);
    rr(ctx, side * 18 - 13, -46, 26, 92, 12);
    ctx.fillStyle = carCol;
    ctx.fill();
    ctx.strokeStyle = darken(carCol, 0.45);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = actActive ? c.s5 : c.labelMuted;
  ctx.textAlign = 'center';
  ctx.fillText('ATP Carrier Pump', 0, 64);
  // ATP -> ADP badge below carrier in active mode
  if (actActive) {
    const atpCol = spec.atpAvailable ? c.warning : c.s6;
    rr(ctx, -62, 76, 124, 24, 12);
    ctx.fillStyle = c.bgSurface;
    ctx.fill();
    ctx.strokeStyle = atpCol;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = font(c, 700, 15, true);
    ctx.fillStyle = c.label;
    ctx.fillText(spec.atpAvailable ? 'ATP \u2192 ADP+Pi' : 'NO ATP!', 0, 88);
  }
  ctx.restore();
  hits.push({ kind: 'mode', value: 'active', x: carX - 36, y: midY - 48, w: 72, h: 96 });

  // 3. Ambient solute molecules in Extracellular & Cytoplasm proportional to concentrations
  const outDots = Math.round(spec.outerConc / 8);
  const inDots = Math.round(spec.innerConc / 8);
  const solCol = spec.mode === 'simple' ? c.s3 : spec.mode === 'facilitated' ? c.accent : c.s4;
  for (let i = 0; i < outDots; i++) {
    const px = x + 34 + ((i * 57 + 19) % (w - 68)) + Math.sin(t * 2 + i) * 7;
    const py = y + 46 + ((i * 29 + 11) % Math.max(24, midY - y - 102)) + Math.cos(t * 2.3 + i) * 5;
    drawBall(ctx, c, px, py, 5.5, solCol, { sheen: true });
  }
  for (let i = 0; i < inDots; i++) {
    const px = x + 34 + ((i * 61 + 27) % (w - 68)) + Math.cos(t * 2.1 + i) * 7;
    const py = midY + 56 + ((i * 31 + 13) % Math.max(24, y + h - midY - 106)) + Math.sin(t * 1.9 + i) * 5;
    drawBall(ctx, c, px, py, 5.5, solCol, { sheen: true });
  }

  // 4. Streaming transported solute particles along active pathway!
  const streamX = spec.mode === 'simple' ? x + w * 0.16 : spec.mode === 'facilitated' ? chX : carX;
  if (spec.mode === 'simple') {
    ctx.font = font(c, 700, 15, true);
    ctx.fillStyle = c.good;
    ctx.textAlign = 'center';
    ctx.fillText('Direct Bilayer', streamX, midY + 64);
  }
  if (spec.speed > 0.01 && (spec.direction === 'inward' || spec.direction === 'outward')) {
    const inward = spec.direction === 'inward';
    const nStream = 4;
    for (let k = 0; k < nStream; k++) {
      const prog = ((t * (0.45 + spec.speed * 0.9) + k / nStream) % 1);
      const sy = inward
        ? (midY - 82) + prog * 164
        : (midY + 82) - prog * 164;
      const sx = streamX + Math.sin(prog * TAU + k) * (spec.mode === 'simple' ? 10 : 3);
      drawBall(ctx, c, sx, sy, 7, solCol, { sheen: true });
    }
    // Direction flux arrow beside active transport pathway
    const arrowX = streamX + (spec.mode === 'simple' ? 28 : 42);
    ctx.save();
    ctx.strokeStyle = solCol;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(arrowX, midY - 34);
    ctx.lineTo(arrowX, midY + 34);
    ctx.stroke();
    ctx.beginPath();
    if (inward) {
      ctx.moveTo(arrowX, midY + 42);
      ctx.lineTo(arrowX - 7, midY + 28);
      ctx.lineTo(arrowX + 7, midY + 28);
    } else {
      ctx.moveTo(arrowX, midY - 42);
      ctx.lineTo(arrowX - 7, midY - 28);
      ctx.lineTo(arrowX + 7, midY - 28);
    }
    ctx.closePath();
    ctx.fillStyle = solCol;
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
  return { hits };
}

/** Beat 1: Interactive 3 Na+ / 2 K+ ATPase Pump Stepper renderer. */
export function drawNaKPump(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const st = spec.state;
  const hits = [];

  ctx.save();
  drawBenchCard(ctx, c, rect);
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  // Top 6-step clickable progress strip
  const barX = x + 16;
  const barY = y + 14;
  const barW = w - 32;
  const stepW = barW / spec.totalSteps;
  for (let i = 0; i < spec.totalSteps; i++) {
    const sx = barX + i * stepW + 2;
    const sw = stepW - 4;
    const active = i === spec.stepIndex;
    const done = i < spec.stepIndex;
    const tone = active ? c.accent : done ? c.good : c.stroke;
    rr(ctx, sx, barY, sw, 28, 9);
    ctx.fillStyle = active ? alpha(c.accent, 0.24) : done ? alpha(c.good, 0.2) : c.bgSurface;
    ctx.fill();
    ctx.strokeStyle = tone;
    ctx.lineWidth = active ? 2.2 : 1.5;
    ctx.stroke();
    ctx.font = font(c, 700, 15, true);
    ctx.fillStyle = active || done ? c.label : c.labelMuted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`Step ${i + 1}`, sx + sw * 0.5, barY + 15);
    hits.push({ kind: 'pump-step', index: i, x: sx, y: barY, w: sw, h: 28 });
  }

  const midY = y + h * 0.54;
  const cx = x + w * 0.5;

  // Extracellular (High Na+, Low K+) vs Cytoplasm (Low Na+, High K+) labels
  ctx.font = font(c, 800, 14, true);
  ctx.textAlign = 'left';
  ctx.fillStyle = c.label;
  ctx.fillText('Extracellular: HIGH [Na+], LOW [K+]', x + 16, y + 60);
  ctx.fillStyle = c.label;
  ctx.fillText('Cytoplasm: LOW [Na+], HIGH [K+]', x + 16, y + h - 46);

  // Phospholipid bilayer around central Na+/K+ pump
  drawBilayer(ctx, c, x + 16, x + w - 16, midY, t, [[cx - 66, cx + 66]], c.warning);

  // Sculpted E1 (open down) vs E2 (open up) Na+/K+-ATPase protein!
  const openOut = st.facing === 'out';
  const pumpCol = st.phosphorylated ? c.s5 : c.accent;
  ctx.save();
  ctx.translate(cx, midY);

  // Left & Right sculpted transmembrane jaws tilting open toward 'out' or 'in'
  for (const side of [-1, 1]) {
    ctx.save();
    const tilt = openOut ? -side * 0.24 : side * 0.24;
    ctx.translate(side * 34, 0);
    ctx.rotate(tilt);
    rr(ctx, -22, -62, 44, 124, 18);
    ctx.fillStyle = pumpCol;
    ctx.fill();
    ctx.strokeStyle = darken(pumpCol, 0.44);
    ctx.lineWidth = 2.6;
    ctx.stroke();
    // Inner binding pocket notches
    ctx.fillStyle = alpha(c.bgDeep, 0.32);
    ctx.beginPath();
    ctx.arc(-side * 16, -14, 10, 0, TAU);
    ctx.arc(-side * 16, 16, 10, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // Phosphorylation site badge (P) on right cytoplasmic arm
  if (st.phosphorylated) {
    drawBall(ctx, c, 58, 48, 17, c.warning, { sheen: true });
    ctx.font = font(c, 900, 14);
    ctx.fillStyle = inkOn(c, c.warning);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Pi', 58, 49);
  }

  // ATP hydrolysis / Pi release visual cue
  if (spec.stepIndex === 1) {
    rr(ctx, 78, 32, 132, 28, 12);
    ctx.fillStyle = c.bgSurface;
    ctx.fill();
    ctx.strokeStyle = c.warning;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = font(c, 700, 15, true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'center';
    ctx.fillText('ATP \u2192 ADP + Pi', 144, 47);
  } else if (spec.stepIndex === 4) {
    const drift = Math.sin(t * 4) * 4;
    drawBall(ctx, c, 98 + drift, 62, 16, c.warning, { sheen: true });
    ctx.font = font(c, 900, 14);
    ctx.fillStyle = inkOn(c, c.warning);
    ctx.textAlign = 'center';
    ctx.fillText('Pi', 98 + drift, 63);
  }

  // Render 3 Na+ ions (orange-red spheres) based on current state
  const drawNaIon = (ix, iy) => {
    drawBall(ctx, c, ix, iy, 16, c.s8, { sheen: true });
    ctx.font = font(c, 900, 14);
    ctx.fillStyle = inkOn(c, c.s8);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Na+', ix, iy + 0.5);
  };
  const drawKIon = (ix, iy) => {
    drawBall(ctx, c, ix, iy, 15.5, c.s3, { sheen: true });
    ctx.font = font(c, 900, 14);
    ctx.fillStyle = inkOn(c, c.s3);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('K+', ix, iy + 0.5);
  };

  const bob = Math.sin(t * 3.5) * 3;
  if (st.naBound === 3) {
    drawNaIon(-15, 6 + bob);
    drawNaIon(15, 6 - bob);
    drawNaIon(0, 28 + bob);
  } else if (st.naExported === 3) {
    drawNaIon(-34, -84 + bob);
    drawNaIon(0, -92 - bob);
    drawNaIon(34, -84 + bob);
  }

  if (st.kBound === 2) {
    const ky = openOut ? -16 : 10;
    drawKIon(-14, ky + bob);
    drawKIon(14, ky - bob);
  } else if (st.kImported === 2) {
    drawKIon(-22, 86 + bob);
    drawKIon(22, 86 - bob);
  } else if (spec.stepIndex === 2) {
    // Waiting K+ ions outside ready to bind next
    drawKIon(-115, -72 + bob);
    drawKIon(-84, -64 - bob);
  }

  ctx.restore();

  // Bottom mechanism explanation line
  ctx.font = font(c, 700, 15, true);
  ctx.textAlign = 'center';
  ctx.fillStyle = spec.complete ? c.good : c.label;
  ctx.fillText(`${st.title}: ${st.note}`, x + w * 0.5, y + h - 18);

  ctx.restore();
  return { hits };
}

/** Beat 2: Chemiosmotic F0-F1 ATP Synthase Rotor renderer. */
export function drawAtpSynthase(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const hits = [];

  ctx.save();
  drawBenchCard(ctx, c, rect);
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  const memY = y + h * 0.36;
  const cx = x + w * 0.44;

  // Acidic Intermembrane Space (top) glow proportional to Delta pH
  const acidAlpha = 0.06 + Math.min(0.24, spec.deltaPh * 0.12);
  ctx.fillStyle = alpha(c.s6, acidAlpha);
  ctx.fillRect(x, y, w, memY - y - 30);

  // Compartment pH headers
  ctx.font = font(c, 800, 15, true);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = c.label;
  ctx.fillText(`Intermembrane Space: pH ${spec.imsPh.toFixed(1)} (High [H+])`, x + 16, y + 22);
  ctx.fillStyle = c.label;
  ctx.fillText(`Mitochondrial Matrix: pH ${spec.matrixPh.toFixed(1)} (Low [H+])`, x + 16, y + h - 18);

  // Inner mitochondrial membrane bilayer
  drawBilayer(ctx, c, x + 16, x + w - 16, memY, t, [[cx - 56, cx + 56]], c.s1);

  // High-concentration H+ proton cloud in IMS
  const nProtons = Math.max(4, Math.min(22, Math.round(4 + spec.deltaPh * 9)));
  for (let i = 0; i < nProtons; i++) {
    const px = x + 36 + ((i * 73 + 23) % (w - 72)) + Math.sin(t * 2.5 + i) * 8;
    const py = y + 44 + ((i * 23 + 7) % Math.max(18, memY - y - 84)) + Math.cos(t * 2.1 + i) * 4;
    drawBall(ctx, c, px, py, 7, c.s6, { sheen: true });
  }

  // Sculpted F0-F1 ATP Synthase Turbine!
  const spin = spec.flowing ? t * spec.spinSpeed * 2.8 : 0;
  ctx.save();
  ctx.translate(cx, memY);

  // Peripheral stator arm (b-subunit + OSCP holding F1 steady)
  ctx.strokeStyle = darken(c.stroke, 0.15);
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(46, -24);
  ctx.lineTo(54, 108);
  ctx.quadraticCurveTo(54, 134, 24, 134);
  ctx.stroke();

  // F0 c-ring membrane rotor barrel (animated vertical subunit ribs rotating!)
  rr(ctx, -40, -34, 80, 68, 12);
  ctx.fillStyle = spec.blocked ? c.s6 : c.accent;
  ctx.fill();
  ctx.strokeStyle = darken(spec.blocked ? c.s6 : c.accent, 0.45);
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Rotating c-ring ribs
  for (let r = 0; r < 6; r++) {
    const ang = spin + (r * Math.PI) / 3;
    const rx = Math.sin(ang) * 32;
    if (Math.cos(ang) > -0.2) {
      ctx.strokeStyle = alpha(inkOn(c, c.accent), 0.55);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(rx, -30);
      ctx.lineTo(rx, 30);
      ctx.stroke();
    }
  }
  ctx.font = font(c, 900, 14);
  ctx.fillStyle = inkOn(c, spec.blocked ? c.s6 : c.accent);
  ctx.textAlign = 'center';
  ctx.fillText('F0 Rotor', 0, 2);

  // Oligomycin plug if blocked
  if (spec.blocked) {
    rr(ctx, -40, -48, 80, 24, 9);
    ctx.fillStyle = c.s6;
    ctx.fill();
    ctx.strokeStyle = darken(c.s6, 0.5);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = font(c, 900, 14);
    ctx.fillStyle = inkOn(c, c.s6);
    ctx.fillText('BLOCKED', 0, -36);
  }

  // Central spinning gamma-stalk shaft
  const shaftW = 14 + Math.sin(spin * 2) * 2.5;
  rr(ctx, -shaftW * 0.5, 34, shaftW, 44, 6);
  ctx.fillStyle = c.warning;
  ctx.fill();
  ctx.strokeStyle = darken(c.warning, 0.45);
  ctx.lineWidth = 2;
  ctx.stroke();

  // F1 Catalytic Hexamer Head (alpha/beta alternating petals pulsing as gamma spins!)
  const f1Y = 114;
  for (let p = 0; p < 6; p++) {
    const pa = (p * TAU) / 6 + spin * 0.35;
    const px = Math.cos(pa) * 24;
    const py = f1Y + Math.sin(pa) * 18;
    const pCol = p % 2 === 0 ? c.s5 : c.s3;
    drawBall(ctx, c, px, py, 19, pCol, { sheen: true });
  }
  drawBall(ctx, c, 0, f1Y, 16, c.warning, { sheen: true });
  ctx.font = font(c, 900, 14);
  ctx.fillStyle = inkOn(c, c.warning);
  ctx.textAlign = 'center';
  ctx.fillText('F1', 0, f1Y + 1);

  // Streaming H+ protons pouring down through F0 channel into Matrix!
  if (spec.flowing) {
    for (let k = 0; k < 4; k++) {
      const prog = ((t * (0.65 + spec.spinSpeed * 0.45) + k * 0.25) % 1);
      const hy = -68 + prog * 136;
      const hx = -12 + Math.sin(prog * Math.PI) * 18;
      drawBall(ctx, c, hx, hy, 6.5, c.s6, { sheen: true });
    }

    // Radiating glowing ATP stars ejected from F1 catalytic head!
    for (let a = 0; a < 3; a++) {
      const prog = ((t * (0.45 + spec.spinSpeed * 0.32) + a / 3) % 1);
      const ax = 48 + prog * 124;
      const ay = f1Y - 12 + Math.sin(prog * Math.PI + a) * 22;
      const glow = ctx.createRadialGradient(ax, ay, 4, ax, ay, 24);
      glow.addColorStop(0, alpha(c.warning, 0.5 * (1 - prog * 0.6)));
      glow.addColorStop(1, alpha(c.warning, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(ax, ay, 24, 0, TAU);
      ctx.fill();

      ctx.save();
      star(ctx, ax, ay, 20, 6, 0.66, t * 2 + a);
      ctx.fillStyle = c.warning;
      ctx.fill();
      ctx.strokeStyle = darken(c.warning, 0.45);
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.font = font(c, 900, 14);
      ctx.fillStyle = inkOn(c, c.warning);
      ctx.textAlign = 'center';
      ctx.fillText('ATP', ax, ay + 1);
      ctx.restore();
    }

    // Incoming ADP + Pi pill on left of F1
    rr(ctx, -158, f1Y - 15, 98, 30, 13);
    ctx.fillStyle = c.bgSurface;
    ctx.fill();
    ctx.strokeStyle = c.accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = font(c, 700, 15, true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'center';
    ctx.fillText('ADP + Pi \u2192', -109, f1Y + 1);
  }
  ctx.restore();

  // Right-side Bioenergetics Telemetry Card (SimLook.drawCard)
  const cardX = x + w - 210;
  const cardY = memY + 52;
  const cardW = 198;
  const cardH = 132;
  drawCard(ctx, c, cardX, cardY, cardW, cardH, 1, { accent: spec.flowing ? c.good : c.stroke });

  const rows = [
    ['\u0394pH:', `${spec.deltaPh.toFixed(2)}`, c.s6],
    ['PMF:', `${spec.pmfMv} mV`, c.accent],
    ['Rotor:', `${spec.rotorRpm} RPM`, c.warning],
    ['ATP:', `${spec.atpPerSec} /s`, c.good],
  ];
  rows.forEach(([k, val, col], idx) => {
    const ry = cardY + 28 + idx * 28;
    ctx.font = font(c, 700, 14);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'left';
    ctx.fillText(k, cardX + 14, ry);
    ctx.font = font(c, 800, 15, true);
    ctx.fillStyle = col;
    ctx.textAlign = 'right';
    ctx.fillText(val, cardX + cardW - 14, ry);
  });

  ctx.restore();
  return { hits };
}
