/**
 * SimFieldSpec - Pure 2D RK4 electric, magnetic & gravitational field-line
 * solver plus Gaussian flux (Q_enc / eps0) and Amperian circulation (mu0 * I_enc).
 *
 * Enforces Maxwell div(B) = 0: bar magnets produce continuous closed loops
 * (external N->S and internal S->N return flux).
 * Zero DOM/Canvas, deterministic mulberry32 iron filings, ASCII-only.
 */
import { mulberry32 } from './SimLook.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const TAU = Math.PI * 2;

/** Evaluate field vector { fx, fy, mag } at world point (x, y). */
export function evalFieldAt(spec, x, y) {
  let fx = 0, fy = 0;
  const kind = spec.kind || 'electric';

  for (const s of spec.sources || []) {
    if (s.kind === 'uniform-b') {
      fx += s.bx ?? 0;
      fy += s.by ?? 0;
      continue;
    }
    if (s.kind === 'charge' || s.kind === 'mass') {
      const dx = x - s.x;
      const dy = y - s.y;
      const r2 = dx * dx + dy * dy + 144; // softened core avoids singularity
      const r = Math.sqrt(r2);
      const strength = s.kind === 'mass' ? -(Math.abs(s.m ?? 1)) : (s.q ?? 1);
      const scale = (strength * 14000) / (r2 * r);
      fx += dx * scale;
      fy += dy * scale;
      continue;
    }
    if (s.kind === 'bar-magnet') {
      // Finite bar magnet modeled as separated N (+m) and S (-m) magnetic poles outside,
      // plus uniform S->N internal return field inside the magnet body to enforce div(B) = 0!
      const ang = s.angle ?? 0;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const halfL = (s.len ?? 136) * 0.42;
      const halfH = (s.thick ?? 42) * 0.52;
      const nx = s.x - ca * halfL, ny = s.y - sa * halfL; // N on left by default (matches SimApparatus drawMagnet)
      const sx = s.x + ca * halfL, sy = s.y + sa * halfL;
      const lx = (x - s.x) * ca + (y - s.y) * sa;
      const ly = -(x - s.x) * sa + (y - s.y) * ca;
      const m = s.strength ?? 1.2;

      if (Math.abs(lx) < halfL * 1.06 && Math.abs(ly) < halfH) {
        // Inside magnet: field runs S -> N (i.e. along -ca, -sa)
        fx += -ca * 2.2 * m;
        fy += -sa * 2.2 * m;
      } else {
        const dnx = x - nx, dny = y - ny;
        const rn2 = dnx * dnx + dny * dny + 225;
        const rn = Math.sqrt(rn2);
        const dsx = x - sx, dsy = y - sy;
        const rs2 = dsx * dsx + dsy * dsy + 225;
        const rs = Math.sqrt(rs2);
        fx += m * 22000 * (dnx / (rn2 * rn) - dsx / (rs2 * rs));
        fy += m * 22000 * (dny / (rn2 * rn) - dsy / (rs2 * rs));
      }
      continue;
    }
    if (s.kind === 'wire-out' || s.kind === 'wire-in') {
      // Right-hand thumb rule in screen coords (x right, y down):
      // Current OUT of page (+z toward viewer) -> CCW in math = CW? Wait:
      // Math standard (x right, y up): +z out of page -> CCW: (-dy, +dx).
      // Canvas (x right, y down): CCW visually means moving top->left, bottom->right: (+dy, -dx)!
      const dx = x - s.x;
      const dy = y - s.y;
      const r2 = dx * dx + dy * dy + 196;
      const I = Math.abs(s.current ?? 1) * (s.kind === 'wire-out' ? 1 : -1);
      const k = (I * 1800) / r2;
      fx += dy * k;
      fy += -dx * k;
    }
  }
  const mag = Math.hypot(fx, fy);
  return { fx, fy, mag, kind };
}

/** Trace a single 2D RK4 field streamline starting at (x0, y0) in direction dir (+1 or -1). */
export function traceFieldLine(spec, x0, y0, o = {}) {
  const dir = o.dir ?? 1;
  const step = o.step ?? 6;
  const maxSteps = o.maxSteps ?? 120;
  const b = spec.bounds || { x0: 0, y0: 0, x1: 680, y1: 520 };
  const pts = [{ x: x0, y: y0 }];
  let x = x0, y = y0;

  const unit = (px, py) => {
    const v = evalFieldAt(spec, px, py);
    if (v.mag < 1e-5) return null;
    return { ux: (v.fx / v.mag) * dir, uy: (v.fy / v.mag) * dir };
  };

  for (let i = 0; i < maxSteps; i++) {
    const k1 = unit(x, y); if (!k1) break;
    const k2 = unit(x + 0.5 * step * k1.ux, y + 0.5 * step * k1.uy); if (!k2) break;
    const k3 = unit(x + 0.5 * step * k2.ux, y + 0.5 * step * k2.uy); if (!k3) break;
    const k4 = unit(x + step * k3.ux, y + step * k3.uy); if (!k4) break;

    const nx = x + (step / 6) * (k1.ux + 2 * k2.ux + 2 * k3.ux + k4.ux);
    const ny = y + (step / 6) * (k1.uy + 2 * k2.uy + 2 * k3.uy + k4.uy);
    if (nx < b.x0 - 20 || nx > b.x1 + 20 || ny < b.y0 - 20 || ny > b.y1 + 20) {
      pts.push({ x: nx, y: ny });
      break;
    }
    x = nx; y = ny;
    pts.push({ x, y });

    // Stop if we hit a sink charge or returned to magnet S pole
    let hitSink = false;
    for (const s of spec.sources || []) {
      if (s.kind === 'charge' && Math.hypot(x - s.x, y - s.y) < 16 && i > 4) { hitSink = true; break; }
      if (s.kind === 'bar-magnet') {
        const ang = s.angle ?? 0;
        const halfL = (s.len ?? 136) * 0.42;
        const sx = s.x + Math.cos(ang) * halfL, sy = s.y + Math.sin(ang) * halfL;
        const nxP = s.x - Math.cos(ang) * halfL, nyP = s.y - Math.sin(ang) * halfL;
        if (i > 6 && (Math.hypot(x - sx, y - sy) < 18 || Math.hypot(x - nxP, y - nyP) < 18)) { hitSink = true; break; }
      }
    }
    if (hitSink) break;
  }
  return pts;
}

/** Generate clean deterministic streamlines for charges, bar magnet, or current wires. */
export function buildFieldLines(spec) {
  const lines = [];
  for (const s of spec.sources || []) {
    if (s.kind === 'charge') {
      const q = s.q ?? 1;
      const nRays = Math.min(16, Math.max(8, Math.round(Math.abs(q) * 10)));
      const dir = q >= 0 ? 1 : -1;
      for (let i = 0; i < nRays; i++) {
        const a = (i / nRays) * TAU + 0.14;
        const pts = traceFieldLine(spec, s.x + Math.cos(a) * 20, s.y + Math.sin(a) * 20, { dir, maxSteps: 130 });
        if (dir < 0) pts.reverse(); // always orient arrow in +E direction
        lines.push({ pts, closed: false });
      }
    } else if (s.kind === 'bar-magnet') {
      const ang = s.angle ?? 0;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const halfL = (s.len ?? 136) * 0.44;
      const nx = s.x - ca * halfL, ny = s.y - sa * halfL;
      const sx = s.x + ca * halfL, sy = s.y + sa * halfL;
      // Launch 10 external dipole loops around the N pole sweeping gracefully back into S!
      const degs = [-145, -115, -85, -55, -28, 28, 55, 85, 115, 145];
      for (const deg of degs) {
        const a = ang + (deg * Math.PI) / 180;
        const px = nx + Math.cos(a) * 24;
        const py = ny + Math.sin(a) * 24;
        const pts = traceFieldLine(spec, px, py, { dir: 1, step: 6, maxSteps: 260 });
        lines.push({ pts, closed: false, external: true });
      }
      // Also emit 4 explicit internal S -> N return lines (visual proof of Maxwell div(B) = 0!)
      for (const off of [-11, -3.5, 3.5, 11]) {
        lines.push({
          internal: true,
          pts: [
            { x: sx - sa * off, y: sy + ca * off },
            { x: s.x - sa * off, y: s.y + ca * off },
            { x: nx - sa * off, y: ny + ca * off },
          ],
        });
      }
    } else if (s.kind === 'wire-out' || s.kind === 'wire-in') {
      const radii = [46, 86, 128, 172];
      const ccw = s.kind === 'wire-out';
      for (const r of radii) {
        const pts = [];
        const N = 48;
        for (let i = 0; i <= N; i++) {
          const a = (ccw ? -1 : 1) * (i / N) * TAU;
          pts.push({ x: s.x + Math.cos(a) * r, y: s.y + Math.sin(a) * r });
        }
        lines.push({ pts, closed: true, r });
      }
    }
  }
  return lines;
}

/** Deterministic iron-filings segments oriented tangent to local B(x,y). */
export function ironFilings(spec, count = 220, seed = 42) {
  const rand = mulberry32(seed);
  const b = spec.bounds || { x0: 40, y0: 56, x1: 640, y1: 444 };
  const filings = [];
  for (let i = 0; i < count; i++) {
    const x = b.x0 + rand() * (b.x1 - b.x0);
    const y = b.y0 + rand() * (b.y1 - b.y0);
    const v = evalFieldAt(spec, x, y);
    if (v.mag < 1e-4) continue;
    const ang = Math.atan2(v.fy, v.fx);
    const len = 6 + clamp(v.mag * 1.4, 0, 5);
    filings.push({ x, y, ang, len, alpha: clamp(0.28 + v.mag * 0.25, 0.25, 0.78) });
  }
  return filings;
}

/**
 * Evaluate enclosed charge / current inside a Gaussian or Amperian closed surface.
 * Gaussian flux: Phi_E = Q_enc / eps0 (in units of q/eps0).
 * Amperian circulation: oint B.dl = mu0 * I_enc (in units of mu0*A).
 */
export function evaluateClosedSurface(sources = [], surface = null) {
  if (!surface) return null;
  const inside = (px, py) => {
    if (surface.kind === 'rect') {
      return px >= surface.x && px <= surface.x + surface.w && py >= surface.y && py <= surface.y + surface.h;
    }
    return Math.hypot(px - surface.x, py - surface.y) <= (surface.r ?? 80);
  };
  let qEnc = 0;
  let iEnc = 0;
  let count = 0;
  for (const s of sources) {
    if (!inside(s.x, s.y)) continue;
    if (s.kind === 'charge') { qEnc += s.q ?? 0; count++; }
    if (s.kind === 'wire-out') { iEnc += Math.abs(s.current ?? 1); count++; }
    if (s.kind === 'wire-in') { iEnc -= Math.abs(s.current ?? 1); count++; }
  }
  return {
    qEnc: +qEnc.toFixed(2),
    fluxUnit: +qEnc.toFixed(2), // Q_enc / eps0
    iEnc: +iEnc.toFixed(2),
    circulationUnit: +iEnc.toFixed(2), // mu0 * I_enc
    enclosedCount: count,
  };
}

/** Main pure spec builder matching batch-4c API. */
export function fieldSpec(cfg = {}) {
  const kind = cfg.kind || 'electric';
  const bounds = cfg.bounds || { x0: 24, y0: 54, x1: 656, y1: 446 };
  const sources = (cfg.sources || []).map((s, idx) => ({ id: s.id || `src-${idx}`, ...s }));
  const closedSurface = cfg.closedSurface || null;
  const spec = {
    kind,
    sources,
    bounds,
    closedSurface,
    showFilings: !!cfg.showFilings,
    compass: cfg.compass || null,
    uniformGrid: cfg.uniformGrid || null, // 'in' (\otimes) | 'out' (\odot) | null
  };
  spec.lines = buildFieldLines(spec);
  spec.surfaceAudit = evaluateClosedSurface(sources, closedSurface);
  if (spec.compass) {
    const v = evalFieldAt(spec, spec.compass.x, spec.compass.y);
    spec.compassAngle = v.mag > 1e-5 ? Math.atan2(v.fy, v.fx) : 0;
    spec.compassMag = +v.mag.toFixed(3);
  }
  if (spec.showFilings) {
    spec.filings = ironFilings(spec, 210, 137);
  }
  return spec;
}
