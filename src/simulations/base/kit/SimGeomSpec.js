/**
 * SimGeomSpec - the render-agnostic half of SimGeom: the figure (points, circles,
 * stage placement), angle and distance readings, drag handles with constraints,
 * and the area model with its self-checks. No DOM, no canvas. Drawn by
 * SimGeom.js (SVG in the DOM stage) and SimGeomCanvas.js (2D canvas).
 * Degrees: 0 = east, clockwise on screen (y down).
 */
const TAU = Math.PI * 2, RAD = Math.PI / 180;

/** Build a figure; points may be an array or a map id -> [x, y] | { onCircle, angleDeg }. @opts points, circles, place */
export function geomFigure(o = {}) {
  const P = new Map(), C = new Map();
  const pl = o.place ?? { x: 0, y: 0, s: 1 };
  const list = Array.isArray(o.points) ? o.points : Object.entries(o.points ?? {}).map(([id, v]) => (Array.isArray(v) ? { id, x: v[0], y: v[1] } : { id, ...v }));
  for (const c of o.circles ?? []) if (c.id) C.set(c.id, { ...c, radius: c.radius != null ? c.radius * pl.s : undefined });
  for (const p of list.filter((q) => !q.onCircle)) P.set(p.id, { ...p, x: pl.x + p.x * pl.s, y: pl.y + p.y * pl.s });
  const circ = (id) => {
    const c = C.get(id);
    if (!c) throw new Error(`geomFigure: no circle "${id}"`);
    const ctr = P.get(c.center);
    if (!ctr) throw new Error(`geomFigure: circle "${id}" needs a center point`);
    const r = c.radius ?? Math.hypot(P.get(c.through).x - ctr.x, P.get(c.through).y - ctr.y);
    return { x: ctr.x, y: ctr.y, r };
  };
  for (const p of list.filter((q) => q.onCircle)) {
    const cc = circ(p.onCircle);
    P.set(p.id, { ...p, x: cc.x + Math.cos(p.angleDeg * RAD) * cc.r, y: cc.y + Math.sin(p.angleDeg * RAD) * cc.r });
  }
  return {
    pts: P, circles: C,
    pt(id) { const p = P.get(id); if (!p) throw new Error(`geomFigure: no point "${id}"`); return p; },
    circle: circ,
    set(id, xy) { Object.assign(this.pt(id), xy); },
    centre() { const ps = [...P.values()]; return { x: ps.reduce((s, p) => s + p.x, 0) / ps.length, y: ps.reduce((s, p) => s + p.y, 0) / ps.length }; },
  };
}

/** Interior angle at `at` between rays to `from` and `to`, in degrees. */
export function angleAt(fig, at, from, to) {
  const o = fig.pt(at), a = fig.pt(from), b = fig.pt(to);
  const d = Math.abs(Math.atan2(a.y - o.y, a.x - o.x) - Math.atan2(b.y - o.y, b.x - o.x));
  return Math.min(d, TAU - d) / RAD;
}
export function dist(fig, a, b) { const p = fig.pt(a), q = fig.pt(b); return Math.hypot(q.x - p.x, q.y - p.y); }
/** Drag handles. constrain: { id: circleId | [a, b] }; snapDeg, min/max limit a circle angle. @opts constrain, snapDeg, min, max, r */
export function geomHandles(fig, ids, o = {}) {
  for (const id of ids) fig.pt(id).handle = true;
  return {
    hit(p) {
      let best = null, bd = o.r ?? 36;
      for (const id of ids) { const q = fig.pt(id), d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = id; } }
      return best;
    },
    move(id, p) {
      const k = o.constrain?.[id];
      if (typeof k === 'string') {
        const cc = fig.circle(k);
        let a = Math.atan2(p.y - cc.y, p.x - cc.x) / RAD;
        if (a < 0) a += 360;
        if (o.snapDeg) a = Math.round(a / o.snapDeg) * o.snapDeg;
        if (o.min != null || o.max != null) a = Math.max(o.min ?? 0, Math.min(o.max ?? 360, a));
        fig.set(id, { x: cc.x + Math.cos(a * RAD) * cc.r, y: cc.y + Math.sin(a * RAD) * cc.r, angleDeg: a });
      } else if (Array.isArray(k)) {
        const A = fig.pt(k[0]), B = fig.pt(k[1]), dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((p.x - A.x) * dx + (p.y - A.y) * dy) / L2));
        fig.set(id, { x: A.x + dx * t, y: A.y + dy * t });
      } else fig.set(id, { x: p.x, y: p.y });
    },
  };
}

/**
 * Area model as DATA: a rectangle split by column and row lengths. Everything a
 * scene prints (the tile count, the caption, the equation) comes from the same
 * numbers the drawing loops over, so a diagram and its caption cannot disagree
 * (the audit found scenes whose loop bound and caption were typed separately).
 *   const m = areaModel({ cols: [3], rows: [5], unit: 'unit tiles' });
 *   m.cells   [{ r, c, w, h, area }]   in figure units, row by row
 *   m.total   sum of all cell areas;   m.width, m.height   the outer lengths
 *   m.count   number of unit squares when every length is a whole number, else null
 *   m.caption()   '15 unit tiles (3 x 5)' - derived, never typed
 *   m.verify()    throws if the cells do not add up to width * height
 */
export function areaModel(o = {}) {
  const cols = o.cols ?? [1], rows = o.rows ?? [1];
  if (![...cols, ...rows].every((v) => Number.isFinite(v) && v > 0)) throw new Error('areaModel: every length must be a positive number');
  const cells = [];
  rows.forEach((h, r) => cols.forEach((w, c) => cells.push({ r, c, w, h, area: w * h })));
  const width = cols.reduce((s, v) => s + v, 0), height = rows.reduce((s, v) => s + v, 0);
  const total = cells.reduce((s, q) => s + q.area, 0);
  const whole = [...cols, ...rows].every(Number.isInteger);
  const m = {
    cols, rows, cells, width, height, total, unit: o.unit ?? 'unit squares',
    count: whole ? total : null,
    caption() {
      const dims = cols.length > 1 || rows.length > 1 ? `${width} x ${height}` : `${cols[0]} x ${rows[0]}`;
      return `${total} ${m.unit} (${dims})`;
    },
    verify() {
      if (Math.abs(total - width * height) > 1e-9) throw new Error(`areaModel: cells add to ${total}, not ${width} x ${height}`);
      return true;
    },
  };
  m.verify();
  return m;
}

// -- Lines and circles on plain points ({ x, y }, stage px) --------------------------------------
/** Foot of the perpendicular from P to the line AB: { x, y, t } (t = 0 at A, 1 at B; may lie outside 0..1). */
export function footOf(P, A, B) {
  const dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy || 1;
  const t = ((P.x - A.x) * dx + (P.y - A.y) * dy) / L2;
  return { x: A.x + dx * t, y: A.y + dy * t, t };
}
/** Distance from P to the infinite line AB. */
export function distToLine(P, A, B) {
  const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy) || 1;
  return Math.abs((P.x - A.x) * dy - (P.y - A.y) * dx) / L;
}
/** Distance from P to the segment AB. */
export function distToSeg(P, A, B) {
  const f = footOf(P, A, B), t = Math.max(0, Math.min(1, f.t));
  return Math.hypot(P.x - (A.x + (B.x - A.x) * t), P.y - (A.y + (B.y - A.y) * t));
}
/** The line through A and B clipped to circle c { x, y, r }: [P0, P1] (P0 on A's side), or null if it misses. */
export function lineCircle(A, B, c) {
  const dx = B.x - A.x, dy = B.y - A.y, L2 = dx * dx + dy * dy;
  if (L2 < 1e-9) return null;
  const F = footOf(c, A, B), k = c.r * c.r - ((F.x - c.x) ** 2 + (F.y - c.y) ** 2);
  if (k <= 0) return null;
  const s = Math.sqrt(k / L2);
  return [{ x: F.x - s * dx, y: F.y - s * dy }, { x: F.x + s * dx, y: F.y + s * dy }];
}

// -- Secondary geometry specs (sectors, tangents, transversals, sight rays) ----------------------

const wrap360 = (d) => ((d % 360) + 360) % 360;
const ptXY = (P) => (Array.isArray(P) ? { x: P[0], y: P[1] } : { x: P.x, y: P.y });
const circOf = (c) => ({ x: c.x ?? c.cx ?? 0, y: c.y ?? c.cy ?? 0, r: c.r ?? c.radius ?? 0 });

/**
 * Pure circular sector and segment geometry for circle { x, y, r } clockwise from a0Deg to a1Deg.
 * Returns { circle, a0Deg, a1Deg, spanDeg, spanRad, major, arcLength, sectorArea, segmentArea,
 * chordLength, chord: [p0, p1], p0, p1, midDeg, midArc }.
 */
export function sectorSpec(circle, a0Deg, a1Deg) {
  const c = circOf(circle);
  if (!(c.r > 0)) throw new Error('sectorSpec: circle radius must be positive');
  const raw = a1Deg - a0Deg;
  const spanDeg = Math.abs(raw) >= 360 ? 360 : (raw === 0 ? 0 : wrap360(raw));
  const spanRad = spanDeg * RAD;
  const r = c.r;
  const p0 = { x: c.x + Math.cos(a0Deg * RAD) * r, y: c.y + Math.sin(a0Deg * RAD) * r };
  const p1 = { x: c.x + Math.cos((a0Deg + spanDeg) * RAD) * r, y: c.y + Math.sin((a0Deg + spanDeg) * RAD) * r };
  const midDeg = a0Deg + spanDeg / 2;
  const midArc = { x: c.x + Math.cos(midDeg * RAD) * r, y: c.y + Math.sin(midDeg * RAD) * r };
  const arcLength = r * spanRad;
  const sectorArea = 0.5 * r * r * spanRad;
  const segmentArea = 0.5 * r * r * (spanRad - Math.sin(spanRad));
  const chordLength = 2 * r * Math.sin(spanRad / 2);
  return {
    circle: c, a0Deg, a1Deg, spanDeg, spanRad, major: spanDeg > 180,
    arcLength, sectorArea, segmentArea, chordLength,
    chord: [p0, p1], p0, p1, midDeg, midArc,
  };
}

/**
 * Exact tangent points on circle { x, y, r } from an exterior point P { x, y }.
 * Returns null when P lies inside or on the circle.
 * Otherwise returns { circle, P, dist, tangentLength, points: [T1, T2], T1, T2, centralAngleDeg, angleBetweenDeg }.
 */
export function tangentFromPoint(circle, P) {
  const c = circOf(circle), p = ptXY(P);
  const dx = p.x - c.x, dy = p.y - c.y;
  const d2 = dx * dx + dy * dy, r2 = c.r * c.r;
  if (!(c.r > 0) || d2 <= r2 + 1e-9) return null;
  const d = Math.sqrt(d2);
  const tangentLength = Math.sqrt(d2 - r2);
  const phi = Math.atan2(dy, dx);
  const alpha = Math.acos(Math.max(-1, Math.min(1, c.r / d)));
  const mk = (a) => ({
    x: c.x + Math.cos(a) * c.r,
    y: c.y + Math.sin(a) * c.r,
    angleDeg: wrap360(a / RAD),
  });
  const T1 = mk(phi - alpha), T2 = mk(phi + alpha);
  return {
    circle: c, P: p, dist: d, tangentLength,
    points: [T1, T2], T1, T2,
    centralAngleDeg: (2 * alpha) / RAD,
    angleBetweenDeg: (Math.PI - 2 * alpha) / RAD,
  };
}

/**
 * Pure geometry for two horizontal parallel lines (y1, y2) cut by a transversal through
 * (xMid, (y1 + y2) / 2) inclined at angleDeg from +x going upward (standard math angle, 15..165 deg).
 * Angles 1..4 sit around upper intersection I1 (1: NW, 2: NE, 3: SW, 4: SE);
 * angles 5..8 sit around lower intersection I2 (5: NW, 6: NE, 7: SW, 8: SE).
 */
export function parallelTransversalSpec(y1, y2, xMid, angleDeg, o = {}) {
  const topY = Math.min(y1, y2), botY = Math.max(y1, y2);
  const ang = Math.max(15, Math.min(165, angleDeg));
  const rad = ang * RAD;
  const cot = Math.cos(rad) / Math.sin(rad);
  const yMid = (topY + botY) / 2;
  const I1 = { x: xMid + (yMid - topY) * cot, y: topY };
  const I2 = { x: xMid + (yMid - botY) * cot, y: botY };
  const halfSpan = (o.span ?? 260) / 2;
  const xMin = Math.min(I1.x, I2.x) - halfSpan * 0.65;
  const xMax = Math.max(I1.x, I2.x) + halfSpan * 0.65;
  const ext = o.ext ?? 56;
  const ux = Math.cos(rad), uy = -Math.sin(rad);
  const T0 = { x: I2.x - ux * ext, y: I2.y - uy * ext };
  const T1 = { x: I1.x + ux * ext, y: I1.y + uy * ext };
  const acute = ang, obtuse = 180 - ang;
  // Angle sectors in screen degrees (0 = east, clockwise):
  // East = 0, West = 180, Up-right along transversal = -ang, Down-left along transversal = 180 - ang.
  const tUp = wrap360(-ang), tDn = wrap360(180 - ang);
  const makeFour = (I, base) => [
    { id: base + 1, at: I, startDeg: 180, endDeg: tUp, deg: obtuse, label: 'obtuse' },
    { id: base + 2, at: I, startDeg: tUp, endDeg: 0, deg: acute, label: 'acute' },
    { id: base + 3, at: I, startDeg: tDn, endDeg: 180, deg: acute, label: 'acute' },
    { id: base + 4, at: I, startDeg: 0, endDeg: tDn, deg: obtuse, label: 'obtuse' },
  ];
  const angles = [...makeFour(I1, 0), ...makeFour(I2, 4)];
  return {
    y1: topY, y2: botY, xMid, angleDeg: ang, acute, obtuse,
    I1, I2,
    line1: [{ x: xMin, y: topY }, { x: xMax, y: topY }],
    line2: [{ x: xMin, y: botY }, { x: xMax, y: botY }],
    transversal: [T0, T1],
    angles,
    pairs: {
      corresponding: [[1, 5], [2, 6], [3, 7], [4, 8]],
      alternateInterior: [[3, 6], [4, 5]],
      alternateExterior: [[1, 8], [2, 7]],
      coInterior: [[3, 5], [4, 6]],
      verticallyOpposite: [[1, 4], [2, 3], [5, 8], [6, 7]],
    },
  };
}

/**
 * Pure Heights & Distances sight-ray geometry.
 * o: { eye: { x, y }, target: { x, y }, kind?: 'elevation' | 'depression' }
 */
export function sightRaySpec(o = {}) {
  const eye = ptXY(o.eye ?? { x: 0, y: 0 });
  const target = ptXY(o.target ?? { x: 100, y: -60 });
  const dx = target.x - eye.x;
  const dyUp = eye.y - target.y; // positive when target is above eye (screen y down)
  const kind = o.kind ?? (dyUp >= 0 ? 'elevation' : 'depression');
  const horizDist = Math.abs(dx);
  const vertDist = Math.abs(dyUp);
  const sightDist = Math.hypot(dx, dyUp);
  const angleRad = Math.atan2(vertDist, horizDist || 1e-9);
  const angleDeg = angleRad / RAD;
  const horizPoint = { x: target.x, y: eye.y };
  const dir = dx >= 0 ? 1 : -1;
  return {
    eye, target, horizPoint, kind, dir,
    horizDist, vertDist, sightDist, angleRad, angleDeg,
  };
}
