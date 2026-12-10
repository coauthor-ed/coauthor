/**
 * SimSpace3D.js - Three.js 3D vector, plane, octant, skew-line, and EM-wave builders.
 * Works with Sim3DCore (uses scene3d.THREE and scene3d.mat for theme reactivity).
 *
 * ASCII-only JS; zero hardcoded hex/rgb.
 */
import { toDisplayXYZ, vecAdd, vecScale } from './Sim3DSpec.js';

function rodBetween(scene3d, p0, p1, radius, mat) {
  const T = scene3d.THREE;
  const a = new T.Vector3(...p0);
  const b = new T.Vector3(...p1);
  const d = b.clone().sub(a);
  const len = d.length();
  if (len < 1e-5) return null;
  const mesh = new T.Mesh(new T.CylinderGeometry(radius, radius, len, 12), mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
  return mesh;
}

export function octants3D(scene3d, o = {}) {
  const T = scene3d.THREE;
  const s = o.size ?? 3.8;
  const g = new T.Group();
  const configs = [
    { rot: [Math.PI / 2, 0, 0], tone: 's1' },
    { rot: [0, 0, 0], tone: 's5' },
    { rot: [0, Math.PI / 2, 0], tone: 's3' },
  ];
  for (const cf of configs) {
    const m = new T.Mesh(
      new T.PlaneGeometry(s, s),
      scene3d.mat(cf.tone, { transparent: true, opacity: o.opacity ?? 0.08, side: T.DoubleSide, depthWrite: false }, 'basic')
    );
    m.rotation.set(...cf.rot);
    g.add(m);
  }
  // Faint reference grid on the horizontal XY plane (display y = 0)
  if (o.grid !== false) {
    const step = o.gridStep ?? 0.5;
    const half = s / 2;
    const n = Math.floor(half / step);
    const pos = [];
    for (let i = -n; i <= n; i++) {
      if (i === 0) continue;
      const c = i * step;
      pos.push(c, 0, -half, c, 0, half, -half, 0, c, half, 0, c);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    const gridMat = scene3d.mat('labelMuted', { transparent: true, opacity: o.gridOpacity ?? 0.2, depthWrite: false }, 'basic');
    g.add(new T.LineSegments(geo, gridMat));
    const rim = new T.LineSegments(new T.EdgesGeometry(new T.PlaneGeometry(s, s)), gridMat);
    rim.rotation.x = Math.PI / 2;
    g.add(rim);
  }
  return g;
}

export function vector3D(scene3d, from, to, o = {}) {
  const T = scene3d.THREE;
  const tb = o.textbookAxes !== false;
  const p0 = toDisplayXYZ(from, { textbookAxes: tb });
  const p1 = toDisplayXYZ(to, { textbookAxes: tb });
  const a = new T.Vector3(...p0);
  const b = new T.Vector3(...p1);
  const dir = b.clone().sub(a);
  const len = dir.length();
  const g = new T.Group();
  if (len < 1e-5) return g;

  const mat = scene3d.mat(o.tone ?? 'accent', { roughness: 0.35 });
  const headLen = Math.min(0.28, len * 0.28);
  const r = o.radius ?? 0.045;
  const shaftEnd = a.clone().addScaledVector(dir.clone().normalize(), Math.max(0.01, len - headLen));
  const shaft = rodBetween(scene3d, p0, [shaftEnd.x, shaftEnd.y, shaftEnd.z], r, mat);
  if (shaft) g.add(shaft);

  const cone = new T.Mesh(new T.ConeGeometry(r * 2.4, headLen, 14), mat);
  cone.position.copy(shaftEnd).addScaledVector(dir.clone().normalize(), headLen * 0.5);
  cone.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir.clone().normalize());
  g.add(cone);

  if (o.projDropLines) {
    const dropMat = scene3d.mat('labelMuted', { transparent: true, opacity: 0.5 }, 'basic');
    const footXY = toDisplayXYZ([to[0], to[1], 0], { textbookAxes: tb });
    const drop = rodBetween(scene3d, p1, footXY, 0.014, dropMat);
    if (drop) g.add(drop);
  }
  if (o.label) {
    scene3d.label3D(o.id ?? `vec-${o.label}`, o.label, [b.x, b.y, b.z], { key: o.tone ?? 'accent', lift: 18 });
  }
  return g;
}

export function plane3D(scene3d, o = {}) {
  const T = scene3d.THREE;
  const tb = o.textbookAxes !== false;
  const size = o.size ?? 3.6;
  const nRaw = o.normal ?? [0, 0, 1];
  const n = new T.Vector3(...toDisplayXYZ(nRaw, { textbookAxes: tb })).normalize();
  const d = o.d ?? 0;
  const g = new T.Group();

  const plane = new T.Mesh(
    new T.PlaneGeometry(size, size),
    scene3d.mat(o.tone ?? 's1', { transparent: true, opacity: o.opacity ?? 0.22, side: T.DoubleSide, depthWrite: false }, 'basic')
  );
  plane.position.copy(n).multiplyScalar(d);
  plane.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), n);
  g.add(plane);

  if (o.showNormal) {
    const origin = [nRaw[0] * d, nRaw[1] * d, nRaw[2] * d];
    const tip = [origin[0] + nRaw[0] * 1.2, origin[1] + nRaw[1] * 1.2, origin[2] + nRaw[2] * 1.2];
    g.add(vector3D(scene3d, origin, tip, { tone: 'warning', textbookAxes: tb, label: o.normalLabel }));
  }
  return g;
}

export function skewLines3D(scene3d, spec, o = {}) {
  const T = scene3d.THREE;
  const tb = o.textbookAxes !== false;
  const span = o.span ?? 2.3;
  const g = new T.Group();

  const lineDirs = [];
  const drawLine = (a, b, tone, id, label, labelAt) => {
    const pNeg = toDisplayXYZ(vecAdd(a, vecScale(b, -span)), { textbookAxes: tb });
    const pPos = toDisplayXYZ(vecAdd(a, vecScale(b, span)), { textbookAxes: tb });
    const mat = scene3d.mat(tone, { roughness: 0.22, metalness: 0.08 });
    const vNeg = new T.Vector3(...pNeg);
    const vPos = new T.Vector3(...pPos);
    const u = vPos.clone().sub(vNeg).normalize();
    lineDirs.push(u);
    const headLen = 0.26;
    const shaftEnd = vPos.clone().addScaledVector(u, -headLen);
    const rod = rodBetween(scene3d, pNeg, shaftEnd.toArray(), 0.042, mat);
    if (rod) g.add(rod);
    // Directional arrow cone at the positive end
    const cone = new T.Mesh(new T.ConeGeometry(0.1, headLen, 16), mat);
    cone.position.copy(shaftEnd).addScaledVector(u, headLen * 0.5);
    cone.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), u);
    g.add(cone);
    const tip = toDisplayXYZ(vecAdd(a, vecScale(b, span * (labelAt ?? 0.78))), { textbookAxes: tb });
    if (label) scene3d.label3D(id, label, tip, { key: tone, lift: 18, side: 'up' });
  };

  drawLine(spec.a1, spec.b1, 's1', 'sk-l1', 'Line L1', o.l1LabelAt);
  drawLine(spec.a2, spec.b2, 's4', 'sk-l2', 'Line L2', o.l2LabelAt);

  const f1 = toDisplayXYZ(spec.foot1, { textbookAxes: tb });
  const f2 = toDisplayXYZ(spec.foot2, { textbookAxes: tb });
  const perpTone = spec.kind === 'intersecting' ? 'good' : 'warning';
  const footMat = scene3d.mat(perpTone, { roughness: 0.3 });

  const s1 = new T.Mesh(new T.SphereGeometry(0.095, 16, 14), footMat);
  s1.position.set(...f1);
  g.add(s1);

  const s2 = new T.Mesh(new T.SphereGeometry(0.095, 16, 14), footMat);
  s2.position.set(...f2);
  g.add(s2);

  if (spec.distance >= 0.04) {
    const perpRod = rodBetween(scene3d, f1, f2, 0.055, footMat);
    if (perpRod) g.add(perpRod);
    // Right-angle brackets: P1P2 \u22a5 L1 at foot1, P1P2 \u22a5 L2 at foot2
    const v1 = new T.Vector3(...f1);
    const v2 = new T.Vector3(...f2);
    const w = v2.clone().sub(v1).normalize();
    const sq = Math.min(0.2, spec.distance * 0.3);
    const brMat = scene3d.mat(perpTone, {}, 'basic');
    const bracket = (foot, along, toward) => {
      const a = foot.clone().addScaledVector(along, sq);
      const c = foot.clone().addScaledVector(toward, sq);
      const b = a.clone().addScaledVector(toward, sq);
      for (const [p, q] of [[a, b], [b, c]]) {
        const seg = rodBetween(scene3d, p.toArray(), q.toArray(), 0.014, brMat);
        if (seg) g.add(seg);
      }
    };
    bracket(v1, lineDirs[0], w);
    bracket(v2, lineDirs[1], w.clone().negate());
    const mid = [(f1[0] + f2[0]) / 2, (f1[1] + f2[1]) / 2, (f1[2] + f2[2]) / 2];
    scene3d.label3D('sk-dist', `d = ${spec.distance.toFixed(2)}`, mid, { key: 'warning', lift: 24, side: 'right' });
  } else {
    scene3d.label3D('sk-dist', 'Intersect! d = 0', f1, { key: 'good', lift: 26, side: 'up' });
  }

  return g;
}

export function emWave3D(scene3d, spec) {
  const T = scene3d.THREE;
  const g = new T.Group();
  const buildCurve = (pts, tone) => {
    const v = pts.map((p) => new T.Vector3(...p));
    const curve = new T.CatmullRomCurve3(v);
    const tube = new T.Mesh(new T.TubeGeometry(curve, 64, 0.035, 8, false), scene3d.mat(tone, { roughness: 0.35 }));
    g.add(tube);
    // Vertical field rungs every 4th sample
    const rungMat = scene3d.mat(tone, { transparent: true, opacity: 0.65 }, 'basic');
    for (let i = 2; i < pts.length - 1; i += 4) {
      const p = pts[i];
      const rung = rodBetween(scene3d, [p[0], 0, 0], p, 0.016, rungMat);
      if (rung) g.add(rung);
    }
  };
  buildCurve(spec.ePts, 's6');
  buildCurve(spec.bPts, 's1');
  const kAxis = rodBetween(scene3d, [-spec.len / 2, 0, 0], [spec.len / 2 + 0.3, 0, 0], 0.022, scene3d.mat('labelMuted', {}, 'basic'));
  if (kAxis) g.add(kAxis);
  return g;
}
