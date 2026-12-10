/**
 * SimMolBioCanvas.js - Flagship 4-layer Quill Canvas2D Molecular Biology renderers:
 * - drawReplicationFork: antiparallel dsDNA Y-fork with gliding Helicase wedge,
 *   continuous emerald Leading strand (5'->3') and discontinuous amber Lagging
 *   Okazaki fragments (5'->3' away from fork) with RNA primers & DNA Ligase clasps
 * - drawLacOperon: interactive E. coli lac operon track with LacI repressor block,
 *   allolactose inducer diamonds, cAMP-CAP enhancer, and gliding RNA Polymerase
 *   emitting glowing polycistronic lacZ-lacY-lacA mRNA
 * - drawSangerChromatogram: 4-colour ddNTP capillary electropherogram peaks with
 *   FASTA header and interactive clickable/draggable base-call cursor
 *
 * Strictly SimLook / SimAtom tokens; zero hardcoded hex/rgb; 100% ASCII.
 */
import {
  alpha, lighten, darken, font, inkOn, rr, drawCard,
} from './SimLook.js';
import { drawBall } from './SimAtom.js';

const TAU = Math.PI * 2;

function drawPanelFrame() {
  // Full-stage canvas draws directly onto the scene backdrop (no double-box chrome).
}

function drawChevron(ctx, x, y, ang, size, col) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.72, -size * 0.62);
  ctx.lineTo(-size * 0.3, 0);
  ctx.lineTo(-size * 0.72, size * 0.62);
  ctx.closePath();
  ctx.fillStyle = col;
  ctx.fill();
  ctx.restore();
}

function drawCushionPill(ctx, c, x, y, w, h, col, text, px = 14) {
  ctx.save();
  rr(ctx, x, y, w, h, h * 0.48);
  ctx.fillStyle = col;
  ctx.fill();
  ctx.save();
  rr(ctx, x, y, w, h, h * 0.48);
  ctx.clip();
  ctx.fillStyle = alpha(lighten(col, 0.45), 0.35);
  ctx.fillRect(x, y, w, h * 0.38);
  ctx.fillStyle = alpha(darken(col, 0.35), 0.4);
  ctx.fillRect(x, y + h * 0.68, w, h * 0.34);
  ctx.restore();
  rr(ctx, x, y, w, h, h * 0.48);
  ctx.strokeStyle = darken(col, 0.42);
  ctx.lineWidth = 1.8;
  ctx.stroke();
  if (text) {
    ctx.font = font(c, 800, px);
    ctx.fillStyle = inkOn(c, col);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + w * 0.5, y + h * 0.52);
  }
  ctx.restore();
}

/** Beat 0: Live DNA Replication Fork renderer. */
export function drawReplicationFork(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const hits = [];

  ctx.save();
  drawPanelFrame(ctx, c, rect);
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  const leftX = x + 46;
  const rightX = x + w - 42;
  const spanW = rightX - leftX;
  const midY = y + h * 0.52;
  const sepY = 78;
  const forkX = leftX + spanW * (0.2 + 0.68 * spec.helicasePos);
  const bpStep = spanW / Math.max(1, spec.totalBp);

  // Subtle top legend strip
  ctx.font = font(c, 800, 14, true);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = c.good;
  ctx.fillText("Leading: Continuous 5'\u21923'", x + 16, y + 22);
  ctx.fillStyle = c.warning;
  ctx.textAlign = 'right';
  ctx.fillText("Lagging: Okazaki 5'\u21923'", x + w - 16, y + 22);

  // 1. Intact parental duplex to the right of forkX (double-helix wave)
  ctx.save();
  const duplexStart = Math.max(forkX + 16, leftX);
  for (let i = 0; i < spec.totalBp; i++) {
    const bx = leftX + (i + 0.5) * bpStep;
    if (bx < duplexStart) continue;
    const phase = (bx - duplexStart) * 0.045 + t * 1.4;
    const dy = Math.sin(phase) * 20;
    const yTop = midY - Math.abs(dy) * 0.65 - 8;
    const yBot = midY + Math.abs(dy) * 0.65 + 8;
    // Hydrogen bond rung
    ctx.strokeStyle = alpha(c.labelMuted, 0.55);
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(bx, yTop);
    ctx.lineTo(bx, yBot);
    ctx.stroke();
    ctx.setLineDash([]);
    // Base pair dots
    drawBall(ctx, c, bx, yTop, 4.5, c.s1, { sheen: false });
    drawBall(ctx, c, bx, yBot, 4.5, c.s5, { sheen: false });
  }
  // Parental duplex backbone curves (right side)
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    for (let px = duplexStart; px <= rightX; px += 4) {
      const wave = Math.sin((px - duplexStart) * 0.045 + t * 1.4) * 14 * dir;
      const py = midY + dir * 16 + wave * 0.5;
      if (px === duplexStart) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = dir < 0 ? c.s1 : c.s5;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();

  // 2. Unzipped parental template arms (top 3'->5', bottom 5'->3')
  const topY = midY - sepY;
  const botY = midY + sepY;
  const drawTemplateArm = (targetY, col, endLeftLbl, endRightLbl) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(leftX, targetY);
    ctx.lineTo(forkX - 38, targetY);
    ctx.quadraticCurveTo(forkX - 8, targetY, forkX + 18, midY + (targetY < midY ? -14 : 14));
    ctx.strokeStyle = darken(col, 0.35);
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = col;
    ctx.lineWidth = 5.5;
    ctx.stroke();
    // Polarity tags
    ctx.font = font(c, 900, 14);
    ctx.fillStyle = col;
    ctx.textAlign = 'center';
    ctx.fillText(endLeftLbl, leftX - 18, targetY + 1);
    ctx.fillText(endRightLbl, rightX + 18, midY + (targetY < midY ? -18 : 18));
    ctx.restore();
  };
  drawTemplateArm(topY, c.s1, "3'", "5'");
  drawTemplateArm(botY, c.s5, "5'", "3'");

  // Base ticks along unzipped templates
  for (let i = 0; i < spec.unzippedBp; i++) {
    const bx = leftX + (i + 0.5) * bpStep;
    if (bx > forkX - 24) break;
    ctx.strokeStyle = alpha(c.s1, 0.7);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(bx, topY + 4);
    ctx.lineTo(bx, topY + 15);
    ctx.stroke();

    ctx.strokeStyle = alpha(c.s5, 0.7);
    ctx.beginPath();
    ctx.moveTo(bx, botY - 4);
    ctx.lineTo(bx, botY - 15);
    ctx.stroke();

    ctx.font = font(c, 700, 15, true);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'center';
    ctx.fillText(spec.topTemplate[i], bx, topY - 14);
    ctx.fillText(spec.bottomTemplate[i], bx, botY + 16);
  }

  // 3. Continuous Leading Strand (5' -> 3' toward fork, emerald)
  const leadEndX = Math.max(leftX + 24, forkX - 28);
  const leadY = topY + 22;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(leftX, leadY);
  ctx.lineTo(leadEndX, leadY);
  ctx.strokeStyle = darken(c.good, 0.42);
  ctx.lineWidth = 9;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = c.good;
  ctx.lineWidth = 5.5;
  ctx.stroke();
  // Animated synthesis chevrons moving right (5' -> 3')
  const leadShift = (t * 26) % 44;
  for (let ax = leftX + 22 + leadShift; ax < leadEndX - 18; ax += 44) {
    drawChevron(ctx, ax, leadY, 0, 5.5, inkOn(c, c.good));
  }
  ctx.font = font(c, 900, 14);
  ctx.fillStyle = c.good;
  ctx.textAlign = 'center';
  ctx.fillText("5'", leftX - 18, leadY + 1);
  ctx.fillText("3'", leadEndX + 34, leadY + 1);
  ctx.restore();

  // DNA Polymerase III clamp on Leading Strand
  drawCushionPill(ctx, c, leadEndX - 30, leadY - 14, 60, 28, c.good, 'Pol III', 14);

  // 4. Discontinuous Lagging Strand Okazaki Fragments (5' -> 3' AWAY from fork, amber + pink RNA primers)
  const lagY = botY - 22;
  const frags = spec.okazakiFragments || [];
  for (let f = 0; f < frags.length; f++) {
    const frag = frags[f];
    const fx0 = leftX + frag.startIdx * bpStep + 4;
    const fx1 = Math.min(forkX - 30, leftX + (frag.endIdx + 1) * bpStep - 4);
    if (fx1 - fx0 < 14) continue;
    const primerW = Math.min(18, (fx1 - fx0) * 0.28);

    ctx.save();
    // Main DNA body of Okazaki fragment (amber)
    ctx.beginPath();
    ctx.moveTo(fx0, lagY);
    ctx.lineTo(fx1 - (spec.ligaseSealed ? 0 : primerW), lagY);
    ctx.strokeStyle = darken(c.warning, 0.42);
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = c.warning;
    ctx.lineWidth = 5.5;
    ctx.stroke();

    // RNA Primer cap on 5' (right) end when not sealed/replaced
    if (!spec.ligaseSealed) {
      ctx.beginPath();
      ctx.moveTo(fx1 - primerW, lagY);
      ctx.lineTo(fx1, lagY);
      ctx.strokeStyle = darken(c.s4, 0.42);
      ctx.lineWidth = 9.5;
      ctx.stroke();
      ctx.strokeStyle = c.s4;
      ctx.lineWidth = 6;
      ctx.stroke();
    }

    // Left-pointing 5'->3' chevron (away from fork!)
    drawChevron(ctx, (fx0 + fx1) * 0.5, lagY, Math.PI, 5.2, inkOn(c, c.warning));

    // Fragment label above
    ctx.font = font(c, 700, 15, true);
    ctx.fillStyle = c.warning;
    ctx.textAlign = 'center';
    ctx.fillText(frag.id, (fx0 + fx1) * 0.5, lagY - 16);
    ctx.restore();

    // Nick or DNA Ligase seal clasp between adjacent fragments
    if (f < frags.length - 1) {
      const nextFrag = frags[f + 1];
      const nextX0 = leftX + nextFrag.startIdx * bpStep + 4;
      const gapX = (fx1 + nextX0) * 0.5;
      if (spec.ligaseSealed) {
        // Sealed phosphodiester bond + glowing emerald/violet ligase ring
        ctx.save();
        ctx.strokeStyle = c.good;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(fx1 - 3, lagY);
        ctx.lineTo(nextX0 + 3, lagY);
        ctx.stroke();
        drawBall(ctx, c, gapX, lagY, 7, c.s5, { sheen: true });
        ctx.restore();
      } else {
        // Open nick flash indicator
        ctx.save();
        ctx.strokeStyle = alpha(c.s6, 0.65 + 0.35 * Math.sin(t * 5 + f));
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(gapX, lagY - 10);
        ctx.lineTo(gapX, lagY + 10);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Lagging Pol III on newest Okazaki fragment
  if (frags.length > 0) {
    const newest = frags[frags.length - 1];
    const nx = Math.min(forkX - 38, leftX + newest.startIdx * bpStep + 18);
    drawCushionPill(ctx, c, nx - 28, lagY - 38, 58, 26, c.warning, 'Pol III', 14);
  }

  // 5. Gliding Helicase Wedge at the Replication Fork!
  const pulse = Math.sin(t * 6) * 2;
  ctx.save();
  ctx.translate(forkX + pulse, midY);
  // Soft unzip energy halo
  const halo = ctx.createRadialGradient(0, 0, 8, 0, 0, 44);
  halo.addColorStop(0, alpha(c.accent, 0.35));
  halo.addColorStop(1, alpha(c.accent, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, TAU);
  ctx.fill();

  // Cushioned triangular Helicase wedge pointing right into duplex
  ctx.beginPath();
  ctx.moveTo(36, 0);
  ctx.lineTo(-30, -30);
  ctx.quadraticCurveTo(-20, 0, -30, 30);
  ctx.closePath();
  ctx.fillStyle = c.accent;
  ctx.fill();
  ctx.strokeStyle = darken(c.accent, 0.45);
  ctx.lineWidth = 2.6;
  ctx.stroke();

  ctx.font = font(c, 900, 14);
  ctx.fillStyle = inkOn(c, c.accent);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Helicase', -2, 0);
  ctx.restore();
  hits.push({ kind: 'helicase', x: forkX, y: midY, r: 30 });

  // Bottom legend strip
  const legendY = y + h - 18;
  ctx.font = font(c, 700, 15, true);
  ctx.textAlign = 'center';
  ctx.fillStyle = spec.ligaseSealed ? c.good : c.labelMuted;
  ctx.fillText(
    spec.ligaseSealed
      ? 'DNA Ligase sealed all Okazaki nicks into a continuous strand!'
      : 'Pink caps = RNA primers  |  Red ticks = unsealed nicks',
    x + w * 0.5,
    legendY,
  );

  ctx.restore();

  return { hits };
}

/** Beat 1: Interactive E. coli lac Operon Switch renderer. */
export function drawLacOperon(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const hits = [];

  ctx.save();
  drawPanelFrame(ctx, c, rect);
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  const dnaY = y + h * 0.54;
  const padX = 28;
  const trackX = x + padX;
  const trackW = w - padX * 2;

  // DNA double backbone bar
  ctx.save();
  ctx.strokeStyle = alpha(c.stroke, 0.85);
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(trackX, dnaY);
  ctx.lineTo(trackX + trackW, dnaY);
  ctx.stroke();
  ctx.strokeStyle = alpha(c.labelMuted, 0.35);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(trackX, dnaY - 2);
  ctx.lineTo(trackX + trackW, dnaY - 2);
  ctx.stroke();
  ctx.restore();

  // Segment boxes along DNA operon
  const segs = [
    { id: 'lacI', label: 'lacI', sub: 'Reg.', frac: 0.12, col: c.s6 },
    { id: 'CAP', label: 'CAP', sub: 'Enh.', frac: 0.11, col: c.s5 },
    { id: 'P', label: 'Prom.', sub: 'P', frac: 0.15, col: c.accent },
    { id: 'O', label: 'Oper.', sub: 'O', frac: 0.15, col: c.warning },
    { id: 'lacZ', label: 'lacZ', sub: '\u03b2-gal', frac: 0.16, col: c.good },
    { id: 'lacY', label: 'lacY', sub: 'Perm.', frac: 0.16, col: c.s3 },
    { id: 'lacA', label: 'lacA', sub: 'Trans.', frac: 0.15, col: c.s7 },
  ];

  const boxes = {};
  let curX = trackX;
  for (const sg of segs) {
    const sw = trackW * sg.frac - 4;
    const bx = curX + 2;
    const by = dnaY - 20;
    const bh = 40;
    boxes[sg.id] = { x: bx, y: by, w: sw, h: bh, cx: bx + sw * 0.5, cy: dnaY };
    drawCushionPill(ctx, c, bx, by, sw, bh, sg.col, sg.label, 14);
    ctx.font = font(c, 700, 14);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'center';
    ctx.fillText(sg.sub, bx + sw * 0.5, dnaY + 34);
    curX += trackW * sg.frac;
  }

  // Clickable hit boxes for Operator (toggles lactose) and CAP (toggles glucose)
  hits.push({ kind: 'toggle-lactose', x: boxes.O.x, y: boxes.O.y - 60, w: boxes.O.w, h: 110 });
  hits.push({ kind: 'toggle-glucose', x: boxes.CAP.x, y: boxes.CAP.y - 60, w: boxes.CAP.w, h: 110 });

  // 1. cAMP-CAP complex (docks on CAP site when glucose is LOW)
  const capBox = boxes.CAP;
  const capY = spec.capBound ? capBox.y - 26 : y + 48 + Math.sin(t * 2.4) * 5;
  ctx.save();
  drawCushionPill(ctx, c, capBox.cx - 46, capY - 14, 92, 28, spec.capBound ? c.s5 : alpha(c.s5, 0.35), spec.capBound ? 'cAMP-CAP' : 'CAP idle', 14);
  if (spec.capBound) {
    // Glowing yellow cAMP dot docked inside CAP
    drawBall(ctx, c, capBox.cx - 24, capY, 6, c.warning, { sheen: true });
    // Recruitment boost arc from CAP to Promoter
    ctx.strokeStyle = c.good;
    ctx.lineWidth = 2.2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(capBox.cx + 30, capY);
    ctx.quadraticCurveTo(boxes.P.cx, capY - 22, boxes.P.cx, boxes.P.y - 28);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();

  // 2. LacI Repressor Block (red) - tightly clamped on Operator O OR detached with golden Allolactose!
  const opBox = boxes.O;
  const repX = spec.repressorBound ? opBox.cx : opBox.cx - 18 + Math.sin(t * 2.1) * 14;
  const repY = spec.repressorBound ? opBox.y - 22 : y + 54 + Math.cos(t * 2.6) * 6;
  ctx.save();
  ctx.translate(repX, repY);
  if (!spec.repressorBound) ctx.rotate(-0.22 + Math.sin(t * 2) * 0.08);
  // U-shaped notched repressor jaws
  ctx.beginPath();
  ctx.moveTo(-28, -18);
  ctx.lineTo(28, -18);
  ctx.lineTo(28, 18);
  ctx.lineTo(10, 18);
  ctx.lineTo(10, 4);
  ctx.lineTo(-10, 4);
  ctx.lineTo(-10, 18);
  ctx.lineTo(-28, 18);
  ctx.closePath();
  ctx.fillStyle = c.s6;
  ctx.fill();
  ctx.strokeStyle = darken(c.s6, 0.44);
  ctx.lineWidth = 2.4;
  ctx.stroke();

  ctx.font = font(c, 900, 14);
  ctx.fillStyle = inkOn(c, c.s6);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('LacI', 0, -6);

  // Golden Allolactose Inducer diamond bound in allosteric pocket when lactose present
  if (spec.inducerBound) {
    ctx.beginPath();
    ctx.moveTo(26, -16);
    ctx.lineTo(36, -6);
    ctx.lineTo(26, 4);
    ctx.lineTo(16, -6);
    ctx.closePath();
    ctx.fillStyle = c.warning;
    ctx.fill();
    ctx.strokeStyle = darken(c.warning, 0.45);
    ctx.lineWidth = 1.8;
    ctx.stroke();
  }
  ctx.restore();

  // Label Repressor status
  ctx.font = font(c, 700, 15, true);
  ctx.textAlign = 'center';
  ctx.fillStyle = spec.repressorBound ? c.s6 : c.warning;
  ctx.fillText(
    spec.repressorBound ? 'BLOCKED (Tap O to add Lactose)' : 'Allolactose detached LacI!',
    repX,
    repY - 28,
  );

  // 3. RNA Polymerase Holoenzyme gliding across lacZ-lacY-lacA when active, or stalled at Promoter P!
  const startPolX = boxes.P.cx;
  const endPolX = boxes.lacA.x + boxes.lacA.w - 18;
  let polX = startPolX;
  let polY = boxes.P.y - 30;
  if (spec.rnaPolActive) {
    const speed = spec.transcriptionRate >= 0.9 ? 0.32 : 0.13;
    const prog = (t * speed) % 1;
    polX = startPolX + prog * (endPolX - startPolX);
    polY = dnaY - 46;

    // Emit wavy glowing polycistronic mRNA ribbon trailing behind RNA Pol!
    const mrnaStart = boxes.lacZ.x;
    if (polX > mrnaStart + 8) {
      ctx.save();
      ctx.beginPath();
      const mrnaYBase = y + h - 72;
      for (let mx = mrnaStart; mx <= polX; mx += 4) {
        const wy = mrnaYBase + Math.sin(mx * 0.085 - t * 6) * 7;
        if (mx === mrnaStart) ctx.moveTo(mx, wy);
        else ctx.lineTo(mx, wy);
      }
      ctx.strokeStyle = alpha(c.good, 0.28);
      ctx.lineWidth = 9;
      ctx.stroke();
      ctx.strokeStyle = c.good;
      ctx.lineWidth = 3.5;
      ctx.stroke();

      // Tether line from RNA Pol to mRNA 3' growing tip
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = alpha(c.good, 0.75);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(polX, polY + 14);
      ctx.lineTo(polX, mrnaYBase);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = font(c, 700, 15, true);
      ctx.fillStyle = c.good;
      ctx.textAlign = 'left';
      ctx.fillText("5' mRNA (lacZ-lacY-lacA) \u2192 Enzymes", mrnaStart, mrnaYBase + 28);
      ctx.restore();
    }
  } else {
    // Stalled bump animation against LacI repressor
    polX = startPolX + Math.sin(t * 7) * 3;
    ctx.font = font(c, 700, 15, true);
    ctx.fillStyle = c.s6;
    ctx.textAlign = 'center';
    ctx.fillText('Transcription Halted: 0 mRNA produced', x + w * 0.56, y + h - 52);
  }

  // Draw cushioned RNA Polymerase body
  drawCushionPill(ctx, c, polX - 42, polY - 17, 84, 34, c.accent, 'RNA Pol', 14);

  // Transcription Rate meter bar at top-right
  const mX = x + w - 166;
  const mY = y + 18;
  const mW = 144;
  const mH = 18;
  rr(ctx, mX, mY, mW, mH, 9);
  ctx.fillStyle = c.bgDeep;
  ctx.fill();
  ctx.strokeStyle = c.stroke;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  if (spec.transcriptionRate > 0) {
    const fillW = Math.max(12, mW * spec.transcriptionRate);
    rr(ctx, mX, mY, fillW, mH, 9);
    ctx.fillStyle = spec.transcriptionRate >= 0.9 ? c.good : c.warning;
    ctx.fill();
  }
  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'right';
  ctx.fillText(`mRNA Rate: ${Math.round(spec.transcriptionRate * 100)}%`, mX + mW, mY + 34);

  // Top-left state readout
  ctx.textAlign = 'left';
  ctx.font = font(c, 800, 16, true);
  ctx.fillStyle = spec.transcriptionRate >= 0.9 ? c.good : spec.rnaPolActive ? c.warning : c.s6;
  ctx.fillText(spec.stateLabel, x + 16, y + 26);

  ctx.restore();

  return { hits };
}

/** Beat 2: Live Sanger 4-Colour Capillary Chromatogram renderer. */
export function drawSangerChromatogram(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const hits = [];

  ctx.save();
  drawPanelFrame(ctx, c, rect);
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  const chCol = { A: c.good, T: c.s6, G: c.warning, C: c.s1 };

  // Top FASTA header strip
  drawCard(ctx, c, x + 12, y + 10, w - 24, 34, 1, { r: 10 });

  ctx.font = font(c, 700, 15, true);
  ctx.fillStyle = c.accent;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.fastaHeader, x + 24, y + 28);

  // 4-colour ddNTP legend on right of FASTA bar
  let lx = x + w - 24;
  for (let i = spec.ddNtpLegend.length - 1; i >= 0; i--) {
    const item = spec.ddNtpLegend[i];
    const col = chCol[item.base];
    ctx.font = font(c, 900, 14);
    ctx.fillStyle = col;
    ctx.textAlign = 'right';
    ctx.fillText(item.base, lx, y + 28);
    drawBall(ctx, c, lx - 18, y + 28, 5, col, { sheen: false });
    lx -= 38;
  }

  // Plot region
  const plotX = x + 28;
  const plotY = y + 92;
  const plotW = w - 56;
  const plotH = h - 156;
  const baseY = plotY + plotH;

  // Instrument chamber card (SimLook.drawCard for Dark + Light + Plain)
  drawCard(ctx, c, plotX - 14, plotY - 38, plotW + 28, plotH + 64, 1, { r: 14 });

  // Subtle horizontal RFU fluorescence gridlines
  ctx.strokeStyle = alpha(c.stroke, 0.25);
  ctx.lineWidth = 1;
  for (let k = 1; k <= 3; k++) {
    const gy = baseY - (plotH * k) / 4;
    ctx.beginPath();
    ctx.moveTo(plotX, gy);
    ctx.lineTo(plotX + plotW, gy);
    ctx.stroke();
  }

  // Selected base highlight column
  const sel = spec.selected || spec.peaks[0];
  const selX = plotX + sel.u * plotW;
  const colW = plotW / Math.max(1, spec.lengthBp);
  ctx.fillStyle = alpha(chCol[sel.base], 0.16);
  ctx.fillRect(selX - colW * 0.48, plotY - 30, colW * 0.96, plotH + 34);

  // Draw 4 electropherogram channels (translucent fill + crisp laser trace)
  for (const base of ['A', 'T', 'G', 'C']) {
    const pts = spec.channels[base] || [];
    if (pts.length < 2) continue;
    const col = chCol[base];
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(plotX + pts[0].u * plotW, baseY);
    for (let i = 0; i < pts.length; i++) {
      ctx.lineTo(plotX + pts[i].u * plotW, baseY - pts[i].y * (plotH - 8));
    }
    ctx.lineTo(plotX + pts[pts.length - 1].u * plotW, baseY);
    ctx.closePath();
    ctx.fillStyle = alpha(col, 0.14);
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const px = plotX + pts[i].u * plotW;
      const py = baseY - pts[i].y * (plotH - 8);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // Clickable base-call strip along top of chromatogram + vertical cursor
  for (const pk of spec.peaks) {
    const px = plotX + pk.u * plotW;
    const active = pk.index === spec.cursorIndex;
    const col = chCol[pk.base];

    if (active) {
      drawCushionPill(ctx, c, px - 14, plotY - 30, 28, 26, col, pk.base, 15);
    } else {
      ctx.font = font(c, 800, 15);
      ctx.fillStyle = col;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pk.base, px, plotY - 17);
    }

    // Position numbers every 2 bases or active
    if (active || pk.position % 2 === 1) {
      ctx.font = font(c, 700, 14);
      ctx.fillStyle = active ? col : c.labelMuted;
      ctx.textAlign = 'center';
      ctx.fillText(String(pk.position), px, baseY + 15);
    }

    hits.push({
      kind: 'base',
      index: pk.index,
      x: px - colW * 0.5,
      y: plotY - 32,
      w: colW,
      h: plotH + 46,
    });
  }

  // Interactive laser cursor line & dot on active peak
  const peakTopY = baseY - sel.amp * (plotH - 8);
  ctx.save();
  ctx.setLineDash([4, 3]);
  ctx.strokeStyle = chCol[sel.base];
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(selX, plotY - 4);
  ctx.lineTo(selX, baseY);
  ctx.stroke();
  ctx.setLineDash([]);
  drawBall(ctx, c, selX, peakTopY, 6.5, chCol[sel.base], { sheen: true });
  ctx.restore();

  // Bottom readout bar
  const readY = y + h - 14;
  ctx.font = font(c, 700, 15, true);
  ctx.textAlign = 'center';
  ctx.fillStyle = c.label;
  ctx.fillText(
    `#${sel.position}: ${sel.base} (${sel.ddNTP}, ${sel.fragmentBp} nt)  \u00b7  Comp: ${sel.complement}  \u00b7  GC: ${spec.gcPercent}%`,
    x + w * 0.5,
    readY,
  );

  ctx.restore();

  return { hits, plotRect: { x: plotX, y: plotY, w: plotW, h: plotH } };
}
