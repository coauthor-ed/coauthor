/**
 * SimGenetics.js - Flagship Canvas2D + DOM/SVG Mendelian & Molecular Genetics Workbench:
 * - Beat 0 (drawPunnettLab): Living Pea-Seed & Snapdragon Flower Punnett Lab with
 *   4-layer shaded biological specimens (Round/Wrinkled peas, Crimson/Pink/White
 *   5-petal blossoms), animated gamete drop-in & live horizontal ratio bars
 * - Beat 1 (drawLinkageLab): Draggable Banded Homologous Chromosome Linkage Map (cM)
 *   with draggable glowing locus pins B & C, live crossing-over chiasma sparks &
 *   Parental vs Recombinant gamete gauges
 * - Beat 2 (drawPedigreeLab): Interactive 3-Generation Pedigree Detective with
 *   4-layer shaded symbols, tap-to-reveal genotypes + allele transmission arrows,
 *   and exact contradicting-edge crimson highlighting vs emerald confirmation
 *
 * Strictly SimLook / SimAtom tokens and var(--sim-*) CSS; zero hex/rgb/rgba; 100% ASCII.
 */
import {
  alpha, lighten, darken, mix, font, inkOn, rr, pill, drawCard, clamp01, outBack, sparkle, wrapText,
} from './SimLook.js';
import { drawBall } from './SimAtom.js';
import {
  punnettSpec, linkageMapSpec, pedigreeSpec, PEDIGREE_PRESETS, validatePedigreeHypothesis,
} from './SimGeneticsSpec.js';

export {
  punnettSpec, linkageMapSpec, pedigreeSpec, PEDIGREE_PRESETS, validatePedigreeHypothesis,
};

const TAU = Math.PI * 2;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));

// ============================================================================
// Canvas2D Flagship Living Biology Renderers (SimScene 680x520)
// ============================================================================

function drawBenchFrame() {
  // Full-stage flat paper canvas draws directly onto the backdrop (no double-box frame).
}

function quadPt(x0, y0, cx, cy, x1, y1, u) {
  const m = 1 - u;
  return {
    x: m * m * x0 + 2 * m * u * cx + u * u * x1,
    y: m * m * y0 + 2 * m * u * cy + u * u * y1,
  };
}

function drawArrowHead(ctx, x, y, ang, size, col) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size, -size * 0.55);
  ctx.lineTo(-size * 0.7, 0);
  ctx.lineTo(-size, size * 0.55);
  ctx.closePath();
  ctx.fillStyle = col;
  ctx.fill();
  ctx.restore();
}

/**
 * Draw a 4-layer shaded living biological specimen:
 * - 'pea-round-green', 'pea-round-yellow' (plump glossy smooth garden pea + hilum mark)
 * - 'pea-wrinkled-amber', 'pea-wrinkled-yellow', 'pea-wrinkled-green' (indented bumpy wrinkled pea + creases)
 * - 'flower-red', 'flower-pink', 'flower-white' (5-petal layered snapdragon blossom + golden stamens)
 */
function drawSpecimen(ctx, c, kind, cx, cy, r) {
  ctx.save();

  if (kind.startsWith('flower-')) {
    const petalCol = kind === 'flower-red'
      ? c.s6
      : kind === 'flower-pink'
        ? mix(c.s4, lighten(c.label, 0.45), 0.22)
        : mix(lighten(c.label, 0.5), c.warning, 0.14);
    const petalDark = darken(petalCol, kind === 'flower-white' ? 0.22 : 0.34);
    const petalHi = lighten(petalCol, 0.45);

    // Layer 1: soft ground contact shadow
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.82, r * 0.72, r * 0.24, 0, 0, TAU);
    ctx.fillStyle = alpha(darken(c.bgDeep, 0.5), 0.38);
    ctx.fill();

    // Layer 2 & 3: 5 overlapping shaded petals
    const petals = 5;
    for (let i = 0; i < petals; i++) {
      const ang = -Math.PI * 0.5 + (i * TAU) / petals;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);

      // Petal base silhouette
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-r * 0.56, -r * 0.34, -r * 0.52, -r * 1.04, 0, -r * 1.02);
      ctx.bezierCurveTo(r * 0.52, -r * 1.04, r * 0.56, -r * 0.34, 0, 0);
      ctx.closePath();
      ctx.fillStyle = petalCol;
      ctx.fill();

      // Inner shaded throat near center
      ctx.beginPath();
      ctx.ellipse(0, -r * 0.28, r * 0.22, r * 0.24, 0, 0, TAU);
      ctx.fillStyle = alpha(petalDark, 0.38);
      ctx.fill();

      // Specular petal gloss vein
      ctx.beginPath();
      ctx.ellipse(-r * 0.1, -r * 0.64, r * 0.12, r * 0.24, -0.15, 0, TAU);
      ctx.fillStyle = alpha(petalHi, 0.55);
      ctx.fill();

      // Crisp petal outline
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-r * 0.56, -r * 0.34, -r * 0.52, -r * 1.04, 0, -r * 1.02);
      ctx.bezierCurveTo(r * 0.52, -r * 1.04, r * 0.56, -r * 0.34, 0, 0);
      ctx.strokeStyle = petalDark;
      ctx.lineWidth = Math.max(1, r * 0.08);
      ctx.stroke();
      ctx.restore();
    }

    // Layer 4: warm golden stamen cluster center
    drawBall(ctx, c, cx, cy, r * 0.3, c.gold, { rimDark: true });
    for (let i = 0; i < 5; i++) {
      const a = (i * TAU) / 5 + 0.3;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r * 0.16, cy + Math.sin(a) * r * 0.16, Math.max(1, r * 0.06), 0, TAU);
      ctx.fillStyle = lighten(c.gold, 0.55);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  if (kind.startsWith('pea-wrinkled-')) {
    const baseCol = kind === 'pea-wrinkled-green'
      ? darken(c.s3, 0.18)
      : kind === 'pea-wrinkled-yellow'
        ? mix(c.warning, c.s8, 0.35)
        : c.s8;
    const darkCol = darken(baseCol, 0.42);
    const hiCol = lighten(baseCol, 0.42);

    // Contact shadow
    ctx.beginPath();
    ctx.ellipse(cx, cy + r * 0.88, r * 0.78, r * 0.24, 0, 0, TAU);
    ctx.fillStyle = alpha(darken(c.bgDeep, 0.5), 0.4);
    ctx.fill();

    // Bumpy 10-point indented organic contour
    const lobes = 10;
    const pts = [];
    for (let i = 0; i < lobes; i++) {
      const a = (i * TAU) / lobes;
      const rad = i % 2 === 0 ? r * 1.02 : r * 0.74;
      pts.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
    }
    const buildWrinklePath = () => {
      ctx.beginPath();
      const mid = (p, q) => [(p[0] + q[0]) * 0.5, (p[1] + q[1]) * 0.5];
      const m0 = mid(pts[lobes - 1], pts[0]);
      ctx.moveTo(m0[0], m0[1]);
      for (let i = 0; i < lobes; i++) {
        const p = pts[i];
        const m = mid(p, pts[(i + 1) % lobes]);
        ctx.quadraticCurveTo(p[0], p[1], m[0], m[1]);
      }
      ctx.closePath();
    };

    // Fill body
    buildWrinklePath();
    ctx.fillStyle = baseCol;
    ctx.fill();

    // Clipped cushion shade + inner dimple shadows
    ctx.save();
    buildWrinklePath();
    ctx.clip();
    ctx.beginPath();
    ctx.arc(cx + r * 0.28, cy + r * 0.32, r * 0.92, 0, TAU);
    ctx.fillStyle = alpha(darkCol, 0.44);
    ctx.fill();
    // Matte specular patch top-left
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.3, cy - r * 0.32, r * 0.28, r * 0.16, -0.55, 0, TAU);
    ctx.fillStyle = alpha(hiCol, 0.52);
    ctx.fill();
    ctx.restore();

    // Concave wrinkle crease arcs inside seed coat
    ctx.strokeStyle = alpha(darkCol, 0.78);
    ctx.lineWidth = Math.max(1.2, r * 0.11);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx - r * 0.1, cy - r * 0.05, r * 0.42, 0.3, 1.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + r * 0.16, cy - r * 0.08, r * 0.36, 2.5, 4.1);
    ctx.stroke();

    // Crisp outer rim
    buildWrinklePath();
    ctx.strokeStyle = darkCol;
    ctx.lineWidth = Math.max(1.3, r * 0.11);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Plump glossy Round Pea (green or yellow)
  const peaCol = kind === 'pea-round-yellow' ? c.gold : c.s3;
  // Contact shadow
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.88, r * 0.76, r * 0.23, 0, 0, TAU);
  ctx.fillStyle = alpha(darken(c.bgDeep, 0.5), 0.4);
  ctx.fill();

  drawBall(ctx, c, cx, cy, r, peaCol, { shade: 0.24, rimDark: true });

  // Botanical hilum eye mark on upper-right edge
  if (r >= 10) {
    ctx.beginPath();
    ctx.ellipse(cx + r * 0.32, cy - r * 0.3, r * 0.18, r * 0.09, 0.7, 0, TAU);
    ctx.fillStyle = alpha(lighten(peaCol, 0.65), 0.7);
    ctx.fill();
    ctx.strokeStyle = alpha(darken(peaCol, 0.45), 0.65);
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}

function toneColor(c, tone) {
  if (tone === 'good') return c.good;
  if (tone === 'warning') return c.warning;
  if (tone === 's1') return c.s1;
  if (tone === 's3') return c.s3;
  if (tone === 's4') return c.s4;
  if (tone === 's5') return c.s5;
  if (tone === 's6') return c.s6;
  if (tone === 's8') return c.s8;
  return c.labelMuted;
}

/**
 * Beat 0: Living Pea-Seed & Flower Punnett Cross Lab.
 * o: { t, dropPhase (0..1), selectedCell: { row, col } | null }
 */
export function drawPunnettLab(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const drop = clamp01(o.dropPhase ?? 1);
  const selCell = o.selectedCell ?? null;
  const hits = [];

  ctx.save();
  drawBenchFrame(ctx, c, rect);
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  // Top clickable Parent Genotype Bar
  const barY = y + 8;
  const chipW = 166;
  const chipH = 46;
  const p1X = x + 12;
  const p2X = p1X + chipW + 30;

  const drawParentChip = (cx, label, geno, specimen, accentCol, kind) => {
    rr(ctx, cx, barY, chipW, chipH, 12);
    ctx.fillStyle = c.bgSurface;
    ctx.fill();
    rr(ctx, cx, barY, chipW, chipH, 12);
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    drawSpecimen(ctx, c, specimen, cx + 22, barY + chipH * 0.5, 13);

    ctx.font = font(c, 800, 14);
    ctx.fillStyle = c.labelMuted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx + 42, barY + 14);

    ctx.font = font(c, 800, 16, true);
    ctx.fillStyle = c.label;
    ctx.fillText(geno, cx + 42, barY + 32);

    ctx.font = font(c, 700, 14);
    ctx.fillStyle = accentCol;
    ctx.textAlign = 'right';
    ctx.fillText('tap', cx + chipW - 10, barY + chipH * 0.5);

    hits.push({ kind, x: cx, y: barY, w: chipW, h: chipH });
  };

  drawParentChip(p1X, 'P1', spec.parent1, spec.parent1Specimen, c.accent, 'cycleP1');

  ctx.font = font(c, 800, 20, true);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('\u00d7', p1X + chipW + 15, barY + chipH * 0.5);

  drawParentChip(p2X, 'P2', spec.parent2, spec.parent2Specimen, c.warning, 'cycleP2');

  // Top-right Ratio Summary Pill
  const ratioBg = spec.mode === 'incomplete' ? c.s4 : spec.isDihybrid ? c.good : c.accent;
  pill(ctx, c, `Phenotype ${spec.phenoRatioStr}`, x + w - 12, barY + chipH * 0.5, {
    align: 'right', variant: 'tint', tone: ratioBg, size: 15, display: true,
  });

  // Left Zone: Living Punnett Grid
  const gridX = x + 12;
  const gridY = y + 66;
  const gridW = 362;
  const gridH = 342;
  const n = spec.isDihybrid ? 4 : 2;
  const hdrW = spec.isDihybrid ? 46 : 52;
  const hdrH = spec.isDihybrid ? 32 : 36;
  const gap = spec.isDihybrid ? 5 : 8;
  const cellW = (gridW - hdrW - gap * n) / n;
  const cellH = (gridH - hdrH - gap * n) / n;

  // Grid corner box
  rr(ctx, gridX, gridY, hdrW, hdrH, 8);
  ctx.fillStyle = c.bgSurface;
  ctx.fill();
  ctx.strokeStyle = alpha(c.stroke, 0.7);
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.font = font(c, 800, 14, true);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('P1\\P2', gridX + hdrW * 0.5, gridY + hdrH * 0.5);

  // Column gamete headers (Parent 2)
  for (let col = 0; col < n; col++) {
    const cx = gridX + hdrW + gap + col * (cellW + gap);
    const active = selCell && selCell.col === col;
    rr(ctx, cx, gridY, cellW, hdrH, 8);
    ctx.fillStyle = active ? alpha(c.warning, 0.25) : c.bgSurface;
    ctx.fill();
    ctx.strokeStyle = active ? c.warning : alpha(c.warning, 0.75);
    ctx.lineWidth = active ? 2.4 : 1.6;
    ctx.stroke();
    ctx.font = font(c, 800, spec.isDihybrid ? 14 : 16, true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.gametes2[col], cx + cellW * 0.5, gridY + hdrH * 0.5 + 1);
  }

  // Row gamete headers (Parent 1) + Living Specimen Cells
  for (let row = 0; row < n; row++) {
    const cy = gridY + hdrH + gap + row * (cellH + gap);
    const rowAct = selCell && selCell.row === row;
    rr(ctx, gridX, cy, hdrW, cellH, 8);
    ctx.fillStyle = rowAct ? alpha(c.accent, 0.25) : c.bgSurface;
    ctx.fill();
    ctx.strokeStyle = rowAct ? c.accent : alpha(c.accent, 0.75);
    ctx.lineWidth = rowAct ? 2.4 : 1.6;
    ctx.stroke();
    ctx.font = font(c, 800, spec.isDihybrid ? 14 : 16, true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.gametes1[row], gridX + hdrW * 0.5, cy + cellH * 0.5 + 1);

    for (let col = 0; col < n; col++) {
      const cell = spec.grid[row][col];
      const cx = gridX + hdrW + gap + col * (cellW + gap);
      const colTone = toneColor(c, cell.tone);
      const isSel = selCell && selCell.row === row && selCell.col === col;

      // Staggered gamete drop-in progress per cell
      const stagger = ((row + col) / Math.max(1, (n - 1) * 2)) * 0.45;
      const cellU = clamp01((drop - stagger) / 0.55);
      const popScale = cellU <= 0 ? 0.01 : outBack(cellU, 1.45);

      rr(ctx, cx, cy, cellW, cellH, spec.isDihybrid ? 9 : 13);
      ctx.fillStyle = alpha(colTone, isSel ? 0.28 : 0.14);
      ctx.fill();
      ctx.strokeStyle = isSel ? lighten(colTone, 0.3) : alpha(colTone, 0.72);
      ctx.lineWidth = isSel ? 2.5 : 1.6;
      ctx.stroke();

      // Flying gamete drop dots while cellU < 0.75
      if (cellU > 0.02 && cellU < 0.75) {
        const gu = cellU / 0.75;
        const g1x = gridX + hdrW + (cx + cellW * 0.5 - (gridX + hdrW)) * gu;
        const g1y = cy + cellH * 0.5;
        const g2x = cx + cellW * 0.5;
        const g2y = gridY + hdrH + (cy + cellH * 0.5 - (gridY + hdrH)) * gu;
        ctx.beginPath();
        ctx.arc(g1x, g1y, 4, 0, TAU);
        ctx.fillStyle = alpha(c.accent, 1 - gu * 0.6);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(g2x, g2y, 4, 0, TAU);
        ctx.fillStyle = alpha(c.warning, 1 - gu * 0.6);
        ctx.fill();
      }

      // Draw living specimen + genotype inside cell
      ctx.save();
      const midX = cx + cellW * 0.5;
      const specY = spec.isDihybrid ? cy + cellH * 0.4 : cy + cellH * 0.42;
      const specR = spec.isDihybrid ? 14.5 : 27;
      ctx.translate(midX, specY);
      ctx.scale(popScale, popScale);
      drawSpecimen(ctx, c, cell.specimen, 0, 0, specR);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = clamp01(cellU * 1.4);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (spec.isDihybrid) {
        ctx.font = font(c, 800, 14);
        ctx.fillStyle = c.label;
        ctx.fillText(cell.genotype, midX, cy + cellH - 12);
      } else {
        ctx.font = font(c, 800, 18, true);
        ctx.fillStyle = c.label;
        ctx.fillText(cell.genotype, midX, cy + cellH - 32);
        ctx.font = font(c, 700, 14);
        ctx.fillStyle = c.labelMuted;
        ctx.fillText(cell.short, midX, cy + cellH - 13);
      }
      ctx.restore();

      hits.push({ kind: 'pcell', row, col, x: cx, y: cy, w: cellW, h: cellH });
    }
  }

  // Right Zone: Live Animated Horizontal Phenotype Ratio Bars Card (SimLook.drawCard)
  const cardX = gridX + gridW + 14;
  const cardY = gridY;
  const cardW = x + w - 12 - cardX;
  const cardH = gridH;

  drawCard(ctx, c, cardX, cardY, cardW, cardH, 1, { accent: ratioBg });

  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('Phenotype Ratios', cardX + 14, cardY + 24);

  ctx.font = font(c, 800, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'right';
  ctx.fillText(spec.genoRatioStr, cardX + cardW - 14, cardY + 24);

  const rowStartY = cardY + 46;
  const rowStep = spec.phenotypeRatios.length >= 4 ? 50 : 62;
  spec.phenotypeRatios.forEach((ph, idx) => {
    const ry = rowStartY + idx * rowStep;
    const col = toneColor(c, ph.tone);
    const barW = cardW - 28;
    const fillFrac = (ph.count / Math.max(1, spec.totalCells)) * clamp01(drop * 1.15);

    drawSpecimen(ctx, c, ph.specimen, cardX + 22, ry + 11, 10.5);

    ctx.font = font(c, 800, 14);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(ph.name, cardX + 38, ry + 11);

    ctx.font = font(c, 800, 14);
    ctx.fillStyle = col;
    ctx.textAlign = 'right';
    ctx.fillText(`${ph.count}/${spec.totalCells}`, cardX + cardW - 14, ry + 11);

    // Track
    const trackY = ry + 26;
    const trackH = 12;
    rr(ctx, cardX + 12, trackY, barW, trackH, 6);
    ctx.fillStyle = alpha(c.bgSurface, 0.95);
    ctx.fill();
    ctx.strokeStyle = alpha(c.stroke, 0.45);
    ctx.lineWidth = 1;
    ctx.stroke();

    // Cushioned animated bar fill
    const fw = Math.max(6, barW * fillFrac);
    rr(ctx, cardX + 12, trackY, fw, trackH, 6);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.save();
    rr(ctx, cardX + 12, trackY, fw, trackH, 6);
    ctx.clip();
    ctx.fillStyle = alpha(lighten(col, 0.5), 0.35);
    ctx.fillRect(cardX + 12, trackY, fw, trackH * 0.42);
    ctx.restore();
  });

  // Law note callout inside right card bottom
  const noteY = cardY + cardH - 76;
  rr(ctx, cardX + 10, noteY, cardW - 20, 66, 9);
  ctx.fillStyle = alpha(c.bgDeep, 0.35);
  ctx.fill();
  ctx.strokeStyle = alpha(c.stroke, 0.45);
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  wrapText(ctx, spec.lawNote, cardX + 16, noteY + 6, cardW - 32, { lineH: 18, maxLines: 3 });

  // Bottom hint
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Tap P1 / P2 chips to mutate parents, or tap any cell', x + w * 0.5, y + h - 14);

  ctx.restore();
  return { hits };
}

/** Draw one 4-layer shaded G-banded chromatid arm with centromere constriction. */
function drawBandedChromatid(ctx, c, x0, x1, cy, thick, col, seedOffset = 0) {
  const half = thick * 0.5;
  const centroX = x0 - 18;
  const armLeft = x0 - 40;
  const armW = x1 + 14 - armLeft;

  ctx.save();
  // Drop shadow
  rr(ctx, armLeft, cy - half + 5, armW, thick, half);
  ctx.fillStyle = alpha(darken(c.bgDeep, 0.5), 0.42);
  ctx.fill();

  // Chromatid body path with pinched centromere
  const traceChromatid = () => {
    ctx.beginPath();
    ctx.moveTo(armLeft + half, cy - half);
    ctx.lineTo(centroX - 6, cy - half);
    ctx.quadraticCurveTo(centroX, cy - half * 0.32, centroX + 6, cy - half);
    ctx.lineTo(x1 + 14 - half, cy - half);
    ctx.arc(x1 + 14 - half, cy, half, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.lineTo(centroX + 6, cy + half);
    ctx.quadraticCurveTo(centroX, cy + half * 0.32, centroX - 6, cy + half);
    ctx.lineTo(armLeft + half, cy + half);
    ctx.arc(armLeft + half, cy, half, Math.PI * 0.5, Math.PI * 1.5);
    ctx.closePath();
  };

  traceChromatid();
  ctx.fillStyle = col;
  ctx.fill();

  // Clip strictly on chromatid path for G-bands + specular highlight + lower cushion!
  ctx.save();
  traceChromatid();
  ctx.clip();

  // Cytogenetic G-bands (alternating dark chromatin bands)
  const bandStep = 22;
  for (let bx = armLeft + 8 + seedOffset; bx < x1 + 14; bx += bandStep) {
    const bw = 9 + ((Math.round(bx) * 7) % 6);
    ctx.fillStyle = alpha(darken(col, 0.48), 0.42);
    ctx.fillRect(bx, cy - half, bw, thick);
  }
  // Top cylindrical gloss highlight
  ctx.fillStyle = alpha(lighten(col, 0.58), 0.34);
  ctx.fillRect(armLeft, cy - half + 2, armW, thick * 0.3);
  // Bottom cushion shade
  ctx.fillStyle = alpha(darken(col, 0.52), 0.34);
  ctx.fillRect(armLeft, cy + half * 0.35, armW, thick * 0.35);
  ctx.restore();

  // Crisp outer rim + centromere ring
  traceChromatid();
  ctx.strokeStyle = darken(col, 0.42);
  ctx.lineWidth = 2.2;
  ctx.stroke();

  // Bright centromere bead
  drawBall(ctx, c, centroX, cy, 5.5, lighten(col, 0.35));
  ctx.restore();
}

/**
 * Beat 1: Draggable Banded Chromosome Linkage Map (cM).
 * o: { t, posB (5..50), posC (10..74), draggingPin: 'B' | 'C' | null }
 */
export function drawLinkageLab(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const posB = o.posB ?? spec.rfAB;
  const posC = o.posC ?? Math.min(72, posB + spec.rfBC);
  const draggingPin = o.draggingPin ?? null;
  const hits = [];

  ctx.save();
  drawBenchFrame(ctx, c, rect);
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  const maxCm = 75;
  const axisX0 = x + 76;
  const axisX1 = x + w - 42;
  const cmToX = (cm) => axisX0 + (clamp01(cm / maxCm)) * (axisX1 - axisX0);

  const xA = cmToX(0);
  const xB = cmToX(posB);
  const xC = cmToX(posC);
  const yTop = y + 114;
  const yBot = y + 178;
  const yMid = (yTop + yBot) * 0.5;
  const pulse = 0.5 + 0.5 * Math.sin(t * 4.6);

  // Centimorgan Ruler along top
  const rulerY = y + 36;
  ctx.save();
  ctx.strokeStyle = alpha(c.stroke, 0.72);
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(axisX0, rulerY);
  ctx.lineTo(axisX1, rulerY);
  ctx.stroke();

  for (let cm = 0; cm <= maxCm; cm += 5) {
    const tx = cmToX(cm);
    const major = cm % 10 === 0;
    ctx.beginPath();
    ctx.moveTo(tx, rulerY - (major ? 7 : 4));
    ctx.lineTo(tx, rulerY + (major ? 5 : 2));
    ctx.strokeStyle = cm === 50 ? c.warning : alpha(c.stroke, major ? 0.9 : 0.5);
    ctx.lineWidth = cm === 50 ? 2.4 : 1.4;
    ctx.stroke();
    if (major) {
      ctx.font = font(c, 800, 14);
      ctx.fillStyle = cm === 50 ? c.warning : c.labelMuted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cm === 50 ? '50 max' : `${cm}`, tx, rulerY - 16);
    }
  }
  ctx.restore();

  // Dashed interval arcs (A <-> B and B <-> C)
  const drawIntervalArc = (xa, xb, label, col) => {
    const midX = (xa + xb) * 0.5;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = alpha(col, 0.85);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xa, yTop - 22);
    ctx.quadraticCurveTo(midX, yTop - 52, xb, yTop - 22);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = font(c, 800, 14);
    ctx.fillStyle = col;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, midX, yTop - 44);
    ctx.restore();
  };
  drawIntervalArc(xA, xB, `${spec.rfAB} cM (${spec.rfAB}% RF)`, c.accent);
  if (Math.abs(xC - xB) > 26) {
    drawIntervalArc(Math.min(xB, xC), Math.max(xB, xC), `${Math.abs(posC - posB)} cM`, c.warning);
  }

  // Live animated crossing-over chiasma bridges & sparks between A and B!
  // Frequency and count scale directly with rfAB (5..50 cM).
  const spanAB = Math.max(18, xB - xA);
  const chiasmaCount = spec.rfAB >= 44 ? 4 : spec.rfAB >= 28 ? 3 : spec.rfAB >= 14 ? 2 : 1;
  const speed = 0.45 + (spec.rfAB / 50) * 1.45;
  ctx.save();
  for (let i = 0; i < chiasmaCount; i++) {
    const frac = (i + 0.5) / chiasmaCount;
    const cx = xA + spanAB * frac + Math.sin(t * 1.6 + i * 2.1) * Math.min(10, spanAB * 0.08);
    const wave = (t * speed + i * (1 / chiasmaCount)) % 1;
    const intensity = Math.sin(wave * Math.PI); // smooth flash 0 -> 1 -> 0
    if (intensity < 0.05) continue;

    // X-shaped homologous chromatid crossover filaments
    ctx.strokeStyle = alpha(c.s3, 0.35 + 0.55 * intensity);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx - 14, yTop + 10);
    ctx.lineTo(cx + 14, yBot - 10);
    ctx.stroke();

    ctx.strokeStyle = alpha(c.s5, 0.35 + 0.55 * intensity);
    ctx.beginPath();
    ctx.moveTo(cx + 14, yTop + 10);
    ctx.lineTo(cx - 14, yBot - 10);
    ctx.stroke();

    // Glowing chiasma spark at crossing point!
    const sparkR = (6 + 9 * intensity) * (0.75 + 0.4 * (spec.rfAB / 50));
    ctx.beginPath();
    ctx.arc(cx, yMid, sparkR * 1.4, 0, TAU);
    ctx.fillStyle = alpha(c.warning, 0.25 * intensity);
    ctx.fill();
    sparkle(ctx, cx, yMid, sparkR, lighten(c.warning, 0.35));
  }
  ctx.restore();

  // Draw Paired Homologous Banded Chromosomes
  drawBandedChromatid(ctx, c, axisX0, axisX1, yTop, 24, c.s3, 0);
  drawBandedChromatid(ctx, c, axisX0, axisX1, yBot, 24, c.s5, 4);

  // Chromatid end labels
  ctx.save();
  ctx.font = font(c, 800, 14);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = c.s3;
  ctx.fillText('Mat', axisX0 - 44, yTop);
  ctx.fillStyle = c.s5;
  ctx.fillText('Pat', axisX0 - 44, yBot);
  ctx.restore();

  // Draw Gene Locus Pins: A (anchored 0 cM), B (draggable!), C (draggable!)
  const drawLocusPin = (lx, upper, lower, col, draggable, isDragging, cmVal, hitKind) => {
    ctx.save();
    // Vertical locus line spanning both homologous chromatids
    ctx.strokeStyle = alpha(col, isDragging ? 1 : 0.85);
    ctx.lineWidth = isDragging ? 3.5 : 2.5;
    ctx.beginPath();
    ctx.moveTo(lx, yTop - 16);
    ctx.lineTo(lx, yBot + 16);
    ctx.stroke();

    // Allele beads on top & bottom chromatids
    drawBall(ctx, c, lx, yTop, 13.5, col, { focus: isDragging ? 1 : 0.35 });
    drawBall(ctx, c, lx, yBot, 13.5, mix(col, c.s5, 0.35), { focus: isDragging ? 0.8 : 0.2 });

    ctx.font = font(c, 800, 14, true);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = inkOn(c, col);
    ctx.fillText(upper, lx, yTop + 1);
    ctx.fillStyle = inkOn(c, mix(col, c.s5, 0.35));
    ctx.fillText(lower, lx, yBot + 1);

    // Tactile drag grip badge below bottom chromatid
    const gripY = yBot + 32;
    const gripW = draggable ? 82 : 56;
    const gripH = 26;
    if (draggable) {
      rr(ctx, lx - gripW * 0.5, gripY - gripH * 0.5, gripW, gripH, 13);
      ctx.fillStyle = isDragging ? col : c.bgSurface;
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = isDragging ? 2.4 : 2;
      ctx.stroke();
      ctx.font = font(c, 800, 14);
      ctx.fillStyle = isDragging ? inkOn(c, col) : c.label;
      ctx.fillText(`<${cmVal} cM>`, lx, gripY + 0.5);

      hits.push({
        kind: hitKind,
        cx: lx,
        cy: yMid,
        x: lx - 42,
        y: yTop - 22,
        w: 84,
        h: yBot - yTop + 72,
      });
    } else {
      rr(ctx, lx - gripW * 0.5, gripY - gripH * 0.5, gripW, gripH, 13);
      ctx.fillStyle = c.bgSurface;
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.font = font(c, 800, 14);
      ctx.fillStyle = c.label;
      ctx.fillText('0 cM', lx, gripY + 0.5);
    }
    ctx.restore();
  };

  drawLocusPin(xA, 'A', 'a', c.good, false, false, 0, 'pinA');
  drawLocusPin(xB, 'B', 'b', spec.rfAB >= 50 ? c.good : c.accent, true, draggingPin === 'B', posB, 'pinB');
  drawLocusPin(xC, 'C', 'c', c.warning, true, draggingPin === 'C', posC, 'pinC');

  // Lower Zone: Live Parental vs Recombinant Gamete Gauge Dock (SimLook.drawCard)
  const dockX = x + 14;
  const dockY = y + 244;
  const dockW = w - 28;
  const dockH = 152;

  drawCard(ctx, c, dockX, dockY, dockW, dockH, 1, { accent: spec.rfAB >= 50 ? c.good : c.stroke });

  // Header labels
  ctx.font = font(c, 800, 14, true);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = c.label;
  ctx.fillText(`Parental (AB, ab): ${spec.parentalPct}%`, dockX + 14, dockY + 24);
  ctx.textAlign = 'right';
  ctx.fillStyle = c.label;
  ctx.fillText(`Recombinant (Ab, aB): ${spec.recombinantPct}%`, dockX + dockW - 14, dockY + 24);

  // Split cushioned gauge bar
  const barX = dockX + 14;
  const barY = dockY + 34;
  const barW = dockW - 28;
  const barH = 18;
  const parW = barW * (spec.parentalPct / 100);

  rr(ctx, barX, barY, barW, barH, 9);
  ctx.fillStyle = alpha(c.bgSurface, 0.9);
  ctx.fill();

  ctx.save();
  rr(ctx, barX, barY, barW, barH, 9);
  ctx.clip();
  ctx.fillStyle = c.good;
  ctx.fillRect(barX, barY, parW, barH);
  ctx.fillStyle = c.warning;
  ctx.fillRect(barX + parW, barY, barW - parW, barH);
  // Top bar sheen
  ctx.fillStyle = alpha(lighten(c.label, 0.5), 0.22);
  ctx.fillRect(barX, barY, barW, barH * 0.42);
  ctx.restore();

  // 50% Independent Assortment centerline marker
  const midBarX = barX + barW * 0.5;
  ctx.save();
  ctx.setLineDash([3, 3]);
  ctx.strokeStyle = c.label;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(midBarX, barY - 3);
  ctx.lineTo(midBarX, barY + barH + 3);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // 4 mini gamete cards with mini solid vs crossover-chimeric chromatid strips!
  const gGap = 10;
  const gCardW = (barW - gGap * 3) / 4;
  const gCardY = dockY + 68;
  const gCardH = 68;

  spec.gametes.forEach((gm, idx) => {
    const gx = barX + idx * (gCardW + gGap);
    const isRec = gm.type === 'recombinant';
    const rimCol = isRec ? c.warning : c.good;

    rr(ctx, gx, gCardY, gCardW, gCardH, 10);
    ctx.fillStyle = alpha(c.bgSurface, 0.9);
    ctx.fill();
    ctx.strokeStyle = alpha(rimCol, 0.72);
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Mini chromatid rod (solid for parental, chimeric 2-color for recombinant!)
    const rodX = gx + 14;
    const rodY = gCardY + 11;
    const rodW = gCardW - 28;
    const rodH = 8;
    ctx.save();
    rr(ctx, rodX, rodY, rodW, rodH, 4);
    ctx.clip();
    const leftCol = idx === 0 || idx === 2 ? c.s3 : c.s5;
    const rightCol = idx === 0 || idx === 3 ? c.s3 : c.s5;
    ctx.fillStyle = leftCol;
    ctx.fillRect(rodX, rodY, rodW * 0.52, rodH);
    ctx.fillStyle = rightCol;
    ctx.fillRect(rodX + rodW * 0.48, rodY, rodW * 0.52, rodH);
    ctx.restore();

    ctx.font = font(c, 800, 16, true);
    ctx.fillStyle = c.label;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(gm.code, gx + gCardW * 0.5, gCardY + 34);

    ctx.font = font(c, 800, 14);
    ctx.fillStyle = rimCol;
    ctx.fillText(`${gm.pct}% ${isRec ? 'Rec' : 'Par'}`, gx + gCardW * 0.5, gCardY + 54);
  });

  // Bottom hint
  ctx.font = font(c, 700, 14);
  ctx.fillStyle = spec.rfAB >= 50 ? c.good : c.labelMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    spec.rfAB >= 50
      ? '50% RF Reached \u2192 Unlinked Independent Assortment (1:1:1:1)'
      : 'Drag locus pins B or C on the chromosome to change RF%',
    x + w * 0.5,
    y + h - 14,
  );

  ctx.restore();
  return { hits, axis: { x0: axisX0, x1: axisX1, maxCm } };
}

/**
 * Beat 2: Interactive 3-Generation Pedigree Detective.
 * o: { t, revealedIds: Set<string>, selectedId: string | null }
 */
export function drawPedigreeLab(ctx, c, spec, rect, o = {}) {
  const { x, y, w, h } = rect;
  const t = o.t ?? 0;
  const revealedIds = o.revealedIds instanceof Set ? o.revealedIds : new Set();
  const selectedId = o.selectedId ?? null;
  const hits = [];

  ctx.save();
  drawBenchFrame(ctx, c, rect);
  rr(ctx, x, y, w, h, 16);
  ctx.clip();

  const pulse = 0.5 + 0.5 * Math.sin(t * 5.2);

  // Top Header + Compact Visual Legend
  ctx.font = font(c, 800, 16, true);
  ctx.fillStyle = c.label;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.title, x + 14, y + 20);

  // Mini legend icons on top right
  const legY = y + 22;
  const drawMiniLegend = (lx, kind, lbl, col) => {
    ctx.save();
    if (kind === 'M') {
      rr(ctx, lx - 6, legY - 6, 12, 12, 2);
      ctx.fillStyle = c.bgDeep;
      ctx.fill();
      ctx.strokeStyle = c.label;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (kind === 'F') {
      ctx.beginPath();
      ctx.arc(lx, legY, 6, 0, TAU);
      ctx.fillStyle = c.bgDeep;
      ctx.fill();
      ctx.strokeStyle = c.label;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else if (kind === 'C') {
      ctx.beginPath();
      ctx.arc(lx, legY, 6, 0, TAU);
      ctx.fillStyle = c.bgDeep;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(lx, legY, 6, Math.PI * 0.5, Math.PI * 1.5);
      ctx.fillStyle = c.warning;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(lx, legY, 6, 0, TAU);
      ctx.strokeStyle = c.warning;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(lx, legY, 6, 0, TAU);
      ctx.fillStyle = c.s6;
      ctx.fill();
    }
    ctx.font = font(c, 700, 14);
    ctx.fillStyle = col;
    ctx.textAlign = 'left';
    ctx.fillText(lbl, lx + 10, legY + 0.5);
    ctx.restore();
  };
  drawMiniLegend(x + w - 332, 'M', 'Male', c.labelMuted);
  drawMiniLegend(x + w - 264, 'F', 'Female', c.labelMuted);
  drawMiniLegend(x + w - 180, 'C', 'Carrier', c.warning);
  drawMiniLegend(x + w - 92, 'A', 'Affected', c.s6);

  // Map preset tree coords into spacious canvas coordinates
  const genY = { 1: y + 86, 2: y + 194, 3: y + 302 };
  const mapX = (px) => x + 76 + ((px - 120) / 380) * (w - 134);
  const posMap = new Map();
  for (const n of spec.nodes) {
    posMap.set(n.id, { ...n, cx: mapX(n.x), cy: genY[n.gen] ?? (y + 180) });
  }

  // Subtle horizontal generation guide lanes + Roman numerals I, II, III
  for (const [gNum, rom] of [[1, 'I'], [2, 'II'], [3, 'III']]) {
    const gy = genY[gNum];
    ctx.save();
    rr(ctx, x + 16, gy - 32, w - 32, 64, 12);
    ctx.fillStyle = alpha(c.bgDeep, gNum % 2 === 1 ? 0.34 : 0.18);
    ctx.fill();
    ctx.font = font(c, 800, 15, true);
    ctx.fillStyle = c.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(rom, x + 36, gy);
    ctx.restore();
  }

  // Determine violating edges lookup
  const violatingSet = new Set();
  const primaryViol = spec.violatingEdges?.[0] || null;
  for (const ve of (spec.violatingEdges || [])) {
    violatingSet.add(`${ve.father}|${ve.mother}|${ve.child}`);
  }
  let violatingPoint = null;

  // Draw orthogonal family connectors
  const baseLineCol = spec.isConsistent ? c.good : alpha(c.label, 0.72);
  for (const fam of spec.families) {
    const f = posMap.get(fam.father);
    const m = posMap.get(fam.mother);
    if (!f || !m) continue;
    const midX = (f.x < m.x ? (f.cx + m.cx) : (m.cx + f.cx)) * 0.5;
    const midY = f.cy;
    const kids = fam.children.map((cid) => posMap.get(cid)).filter(Boolean);
    const famHasViol = fam.children.some((cid) => violatingSet.has(`${fam.father}|${fam.mother}|${cid}`));

    ctx.save();
    // Mating horizontal bar
    ctx.strokeStyle = famHasViol ? c.bad : baseLineCol;
    ctx.lineWidth = famHasViol ? 3.8 : spec.isConsistent ? 3.2 : 2.5;
    ctx.lineCap = 'round';
    if (famHasViol || spec.isConsistent) {
      ctx.save();
      ctx.strokeStyle = alpha(famHasViol ? c.bad : c.good, 0.25 + 0.14 * pulse);
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(f.cx, f.cy);
      ctx.lineTo(m.cx, m.cy);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.moveTo(f.cx, f.cy);
    ctx.lineTo(m.cx, m.cy);
    ctx.stroke();

    if (kids.length) {
      const sibY = kids[0].cy - 44;
      const minX = Math.min(...kids.map((k) => k.cx));
      const maxX = Math.max(...kids.map((k) => k.cx));

      // Vertical drop from mating line to sibling bar
      ctx.strokeStyle = famHasViol ? c.bad : baseLineCol;
      ctx.lineWidth = famHasViol ? 3.6 : spec.isConsistent ? 3 : 2.4;
      ctx.beginPath();
      ctx.moveTo(midX, midY);
      ctx.lineTo(midX, sibY);
      ctx.stroke();

      // Sibling horizontal bar
      ctx.strokeStyle = baseLineCol;
      ctx.lineWidth = spec.isConsistent ? 3 : 2.4;
      ctx.beginPath();
      ctx.moveTo(minX, sibY);
      ctx.lineTo(maxX, sibY);
      ctx.stroke();

      // Child drop stems (highlight exact contradicting child edge in crimson!)
      for (const k of kids) {
        const isEdgeViol = violatingSet.has(`${fam.father}|${fam.mother}|${k.id}`);
        if (isEdgeViol) {
          // Highlight horizontal segment from midX -> k.cx + drop stem in pulsing crimson!
          ctx.save();
          ctx.strokeStyle = alpha(c.bad, 0.28 + 0.16 * pulse);
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.moveTo(midX, sibY);
          ctx.lineTo(k.cx, sibY);
          ctx.lineTo(k.cx, k.cy - 20);
          ctx.stroke();

          ctx.strokeStyle = c.bad;
          ctx.lineWidth = 3.8;
          ctx.beginPath();
          ctx.moveTo(midX, sibY);
          ctx.lineTo(k.cx, sibY);
          ctx.lineTo(k.cx, k.cy - 20);
          ctx.stroke();
          ctx.restore();

          if (!violatingPoint) {
            violatingPoint = { x: (midX + k.cx) * 0.5, y: sibY };
          }
        } else {
          ctx.strokeStyle = baseLineCol;
          ctx.lineWidth = spec.isConsistent ? 3 : 2.4;
          ctx.beginPath();
          ctx.moveTo(k.cx, sibY);
          ctx.lineTo(k.cx, k.cy - 20);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  // Floating contradiction badge right on the exact violating edge!
  if (!spec.isConsistent && primaryViol && violatingPoint) {
    const badgeX = Math.max(x + 150, Math.min(x + w - 150, violatingPoint.x));
    pill(ctx, c, `! ${primaryViol.tag}`, badgeX, violatingPoint.y - 16, {
      variant: 'tint', tone: c.bad, size: 14, display: true,
    });
  }

  // Glowing parent-to-child allele transmission arrows when a person is tapped!
  if (selectedId && posMap.has(selectedId)) {
    const sel = posMap.get(selectedId);
    const drawAlleleArc = (fromNode, toNode, alleleTxt, col, sideSign) => {
      const mx = (fromNode.cx + toNode.cx) * 0.5 + sideSign * 28;
      const my = (fromNode.cy + toNode.cy) * 0.5;
      ctx.save();
      ctx.strokeStyle = alpha(col, 0.3);
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(fromNode.cx, fromNode.cy + 16);
      ctx.quadraticCurveTo(mx, my, toNode.cx, toNode.cy - 22);
      ctx.stroke();

      ctx.setLineDash([6, 4]);
      ctx.lineDashOffset = -t * 24;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(fromNode.cx, fromNode.cy + 16);
      ctx.quadraticCurveTo(mx, my, toNode.cx, toNode.cy - 22);
      ctx.stroke();
      ctx.setLineDash([]);

      const near = quadPt(fromNode.cx, fromNode.cy + 16, mx, my, toNode.cx, toNode.cy - 22, 0.92);
      drawArrowHead(ctx, toNode.cx, toNode.cy - 22, Math.atan2(toNode.cy - 22 - near.y, toNode.cx - near.x), 9, col);

      const midP = quadPt(fromNode.cx, fromNode.cy + 16, mx, my, toNode.cx, toNode.cy - 22, 0.5);
      rr(ctx, midP.x - 22, midP.y - 12, 44, 24, 9);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.font = font(c, 800, 14);
      ctx.fillStyle = inkOn(c, col);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(alleleTxt, midP.x, midP.y + 0.5);
      ctx.restore();
    };

    // Case 1: tapped individual is a child -> trace alleles from both parents!
    for (const fam of spec.families) {
      if (fam.children.includes(selectedId)) {
        const dad = posMap.get(fam.father);
        const mom = posMap.get(fam.mother);
        if (dad && sel.fromDad) drawAlleleArc(dad, sel, sel.fromDad, c.accent, -1);
        if (mom && sel.fromMom) drawAlleleArc(mom, sel, sel.fromMom, c.warning, 1);
      }
      // Case 2: tapped individual is a parent -> trace alleles down to their children!
      if (fam.father === selectedId || fam.mother === selectedId) {
        const isDad = fam.father === selectedId;
        for (const cid of fam.children) {
          const ch = posMap.get(cid);
          const al = isDad ? ch?.fromDad : ch?.fromMom;
          if (ch && al) drawAlleleArc(sel, ch, al, isDad ? c.accent : c.warning, isDad ? -1 : 1);
        }
      }
    }
  }

  // Draw 4-layer shaded pedigree individuals (Square = Male, Circle = Female)
  const symR = 22;
  for (const n of spec.nodes) {
    const p = posMap.get(n.id);
    const isAff = n.status === 'affected';
    const isCar = n.status === 'carrier';
    const isSel = selectedId === n.id;
    const isRev = revealedIds.has(n.id);

    const baseFill = isAff ? c.s6 : c.bgDeep;
    const rimCol = isSel ? c.accent : isAff ? lighten(c.s6, 0.25) : isCar ? c.warning : c.label;

    ctx.save();
    // Selection / interactive ring
    if (isSel) {
      ctx.beginPath();
      ctx.arc(p.cx, p.cy, symR + 8 + 2 * pulse, 0, TAU);
      ctx.strokeStyle = alpha(c.accent, 0.85);
      ctx.lineWidth = 2.6;
      ctx.stroke();
    }

    const traceShape = () => {
      if (n.sex === 'M') rr(ctx, p.cx - symR, p.cy - symR, symR * 2, symR * 2, 5);
      else {
        ctx.beginPath();
        ctx.arc(p.cx, p.cy, symR, 0, TAU);
      }
    };

    // Layer 1: drop shadow
    ctx.save();
    ctx.translate(0, 4);
    traceShape();
    ctx.fillStyle = alpha(darken(c.bgDeep, 0.5), 0.48);
    ctx.fill();
    ctx.restore();

    // Layer 2: base fill
    traceShape();
    ctx.fillStyle = baseFill;
    ctx.fill();

    // Layer 3: clipped carrier half-fill + 4-layer gloss & bottom cushion!
    ctx.save();
    traceShape();
    ctx.clip();
    if (isCar) {
      ctx.fillStyle = c.warning;
      ctx.fillRect(p.cx - symR, p.cy - symR, symR, symR * 2);
    }
    // Specular highlight top-left
    ctx.beginPath();
    ctx.ellipse(p.cx - symR * 0.32, p.cy - symR * 0.42, symR * 0.5, symR * 0.26, -0.45, 0, TAU);
    ctx.fillStyle = alpha(lighten(isAff ? c.s6 : isCar ? c.warning : c.label, 0.6), isAff || isCar ? 0.36 : 0.14);
    ctx.fill();
    // Bottom cushion shadow
    ctx.fillStyle = alpha(darken(baseFill, 0.55), 0.32);
    ctx.fillRect(p.cx - symR, p.cy + symR * 0.45, symR * 2, symR * 0.6);
    ctx.restore();

    // Layer 4: crisp outer rim
    traceShape();
    ctx.strokeStyle = rimCol;
    ctx.lineWidth = isSel ? 3.2 : 2.5;
    ctx.stroke();

    // Person ID inside symbol (high-contrast pill on half-filled carrier shapes)
    ctx.font = font(c, 800, 14);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (isCar) {
      const idW = Math.max(30, ctx.measureText(n.id).width + 8);
      rr(ctx, p.cx - idW * 0.5, p.cy - 9, idW, 18, 6);
      ctx.fillStyle = c.bgSurface;
      ctx.fill();
    }
    ctx.fillStyle = isAff ? inkOn(c, c.s6) : c.label;
    ctx.fillText(n.id, p.cx, p.cy + 0.5);

    // Deduced Genotype Pill below symbol if tapped/revealed
    if (isRev && n.geno) {
      const gCol = isAff ? c.s6 : isCar ? c.warning : c.accent;
      const gw = Math.max(46, n.geno.length * 9 + 18);
      const gy = p.cy + symR + 15;
      rr(ctx, p.cx - gw * 0.5, gy - 12, gw, 24, 9);
      ctx.fillStyle = isSel ? gCol : c.bgSurface;
      ctx.fill();
      ctx.strokeStyle = gCol;
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.font = font(c, 800, 14);
      ctx.fillStyle = isSel ? inkOn(c, gCol) : c.label;
      ctx.fillText(n.geno, p.cx, gy + 0.5);
    }
    ctx.restore();

    hits.push({ kind: 'person', id: n.id, cx: p.cx, cy: p.cy, r: symR + 10 });
  }

  // Bottom Verdict / Evidence Card (SimLook.drawCard)
  const vX = x + 14;
  const vY = y + h - 64;
  const vW = w - 28;
  const vH = 56;
  const vCol = spec.isConsistent ? c.good : c.bad;

  drawCard(ctx, c, vX, vY, vW, vH, 1, { accent: vCol });

  ctx.font = font(c, 800, 15, true);
  ctx.fillStyle = vCol;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.isConsistent ? 'CONFIRMED' : 'CONTRADICTION', vX + 14, vY + 22);

  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.label;
  ctx.fillText(spec.verdict, vX + 14, vY + 42, vW - 28);

  ctx.font = font(c, 700, 14);
  ctx.fillStyle = c.labelMuted;
  ctx.textAlign = 'right';
  ctx.fillText('Tap person \u2192 genotype', vX + vW - 14, vY + 22);

  ctx.restore();
  return { hits, violatingPoint };
}

// ============================================================================
// Backward-Compatible DOM + SVG Renderer Exports (kept for kitWave4dSpecs tests)
// ============================================================================

export const GENETICS_CSS = `
.sgen-wrap { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; color: var(--sim-label); font-family: var(--sim-font, system-ui, sans-serif); box-sizing: border-box; width: 100%; max-width: 100%; overflow-x: hidden; }
.sgen-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; padding: 7px 10px; border-radius: 13px; background: var(--sim-bg-surface); border: 1.5px solid var(--sim-stroke); box-shadow: 0 3px 0 color-mix(in oklab, var(--sim-stroke) 40%, transparent); }
.sgen-btns { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
.sgen-btn { font-family: var(--sim-font, system-ui, sans-serif); font-size: 14px; font-weight: 800; padding: 5px 10px; border-radius: 9px; background: var(--sim-bg-deep); color: var(--sim-label); border: 1.5px solid var(--sim-stroke); cursor: pointer; }
.sgen-pill { font-size: 14px; font-weight: 800; padding: 4px 10px; border-radius: 999px; background: color-mix(in oklab, var(--sim-good) 18%, var(--sim-bg-surface)); border: 1.5px solid var(--sim-good); color: var(--sim-label); white-space: nowrap; }
.sgen-card { background: var(--sim-bg-surface); border: 1.5px solid var(--sim-stroke); border-radius: 13px; padding: 9px 11px; display: flex; flex-direction: column; gap: 7px; }
.sgen-caption { padding: 7px 10px; border-radius: 11px; background: var(--sim-bg-surface); border: 1.5px solid var(--sim-stroke); font-size: 14px; font-weight: 700; color: var(--sim-label); }
`;

export function renderPunnettHtml(spec) {
  return `<div class="sgen-wrap"><div class="sgen-card"><strong>${esc(spec.parent1)} x ${esc(spec.parent2)} (${esc(spec.phenoRatioStr)})</strong></div><div class="sgen-caption">${esc(spec.lawNote)}</div></div>`;
}

export function renderLinkageMapHtml(spec) {
  return `<div class="sgen-wrap"><div class="sgen-card"><strong>Order: ${esc(spec.orderString)} | RF = ${spec.rfAB} cM</strong></div><div class="sgen-caption">${esc(spec.ruleNote)}</div></div>`;
}

export function renderPedigreeHtml(spec) {
  return `<div class="sgen-wrap"><div class="sgen-card"><strong>${esc(spec.title)}</strong></div><div class="sgen-caption">${esc(spec.verdict)}</div></div>`;
}

export function mountGenetics(host, spec) {
  if (!host || !spec) return;
  if (spec.kind === 'punnett') host.innerHTML = renderPunnettHtml(spec);
  else if (spec.kind === 'linkage-map') host.innerHTML = renderLinkageMapHtml(spec);
  else host.innerHTML = renderPedigreeHtml(spec);
}
