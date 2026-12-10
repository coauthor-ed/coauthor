/**
 * SimSolids3D.js - Three.js 3D solids: double-cone conic slicer, frustum, and
 * solid of revolution. For 2D unfolding nets, compose with SimSolidsSvg.js
 * (zero duplication).
 *
 * ASCII-only JS; zero hardcoded hex/rgb.
 */

export function doubleConeSection(scene3d, conicSpec, o = {}) {
  const T = scene3d.THREE;
  const g = new T.Group();
  const h = conicSpec.coneHeight;
  const r = conicSpec.coneRadius;
  const segs = scene3d.lowEnd ? 28 : 48;
  const alpha = Math.atan2(r, h);

  const coneMat = scene3d.mat('s1', {
    transparent: true, opacity: 0.2, side: T.DoubleSide, roughness: 0.18, metalness: 0.05, depthWrite: false,
  });
  const rimMat = scene3d.mat('s1', { transparent: true, opacity: 0.85 }, 'basic');
  const ribMat = scene3d.mat('s1', { transparent: true, opacity: 0.3, depthWrite: false }, 'basic');

  // Upper nappe (apex at origin, opens upward to +h)
  const upCone = new T.Mesh(new T.ConeGeometry(r, h, segs, 1, true), coneMat);
  upCone.rotation.x = Math.PI;
  upCone.position.y = h / 2;
  g.add(upCone);

  // Lower nappe (apex at origin, opens downward to -h)
  const loCone = new T.Mesh(new T.ConeGeometry(r, h, segs, 1, true), coneMat);
  loCone.position.y = -h / 2;
  g.add(loCone);

  // Crisp rim rings at top & bottom of double cone
  for (const y of [h, -h]) {
    const ring = new T.Mesh(new T.TorusGeometry(r, 0.022, 8, segs), rimMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    g.add(ring);
  }

  // Subtle latitude rings (depth cue for the glass volume)
  if (o.depthCues !== false) {
    for (const f of [0.33, 0.66]) {
      for (const sgn of [1, -1]) {
        const ring = new T.Mesh(new T.TorusGeometry(r * f, 0.009, 6, segs), ribMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = sgn * h * f;
        g.add(ring);
      }
    }
    // Faint generator ribs (full lines through the apex)
    const ribCount = scene3d.lowEnd ? 6 : 8;
    for (let i = 1; i < ribCount; i++) {
      const az = (i / ribCount) * Math.PI;
      const rib = coneRod(T, [r * Math.cos(az), h, r * Math.sin(az)], [-r * Math.cos(az), -h, -r * Math.sin(az)], 0.008, ribMat);
      if (rib) g.add(rib);
    }
    // Highlighted slant generator at alpha (lower nappe faces +X, clear of the cut)
    const genMat = scene3d.mat('accent', { transparent: true, opacity: 0.9 }, 'basic');
    const gen = coneRod(T, [r, -h, 0], [-r, h, 0], 0.016, genMat);
    if (gen) g.add(gen);
    // Half-apex angle arc between axis and generator (lower nappe, uncluttered)
    const arcR = Math.min(0.85, h * 0.42);
    const arcPts = [];
    for (let i = 0; i <= 16; i++) {
      const t = (i / 16) * alpha;
      arcPts.push(new T.Vector3(Math.sin(t) * arcR, -Math.cos(t) * arcR, 0));
    }
    const arcMat = scene3d.mat('accent', {}, 'basic');
    g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(arcPts), 20, 0.014, 6, false), arcMat));
    if (o.labels !== false) {
      const mid = arcPts[8];
      scene3d.label3D('conic-alpha', `\u03b1 = ${Math.round((alpha * 180) / Math.PI)}\u00b0`, [mid.x, mid.y, mid.z], {
        key: 'accent', lift: 14, side: 'right',
      });
    }
  }

  // Central axis rod
  const axisRod = new T.Mesh(
    new T.CylinderGeometry(0.014, 0.014, h * 2.2, 8),
    scene3d.mat('labelMuted', { transparent: true, opacity: 0.5 }, 'basic')
  );
  g.add(axisRod);

  // Cutting plane through (0, offsetY, 0) with normal planeNormal
  const n = new T.Vector3(...conicSpec.planeNormal).normalize();
  const planeSize = o.planeSize ?? Math.max(3.0, r * 2.3);
  const planeMat = scene3d.mat('s5', {
    transparent: true, opacity: 0.2, side: T.DoubleSide, depthWrite: false,
  }, 'basic');
  const plane = new T.Mesh(new T.PlaneGeometry(planeSize, planeSize), planeMat);
  plane.position.set(0, conicSpec.offsetY, 0);
  plane.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), n);
  g.add(plane);

  // Plane border wireframe so tilt angle reads crisply
  const edges = new T.LineSegments(
    new T.EdgesGeometry(new T.PlaneGeometry(planeSize, planeSize)),
    scene3d.mat('s5', { transparent: true, opacity: 0.8 }, 'basic')
  );
  edges.position.copy(plane.position);
  edges.quaternion.copy(plane.quaternion);
  g.add(edges);

  // Luminous conic intersection curve(s): unlit vivid core + soft halo sheath
  const curveTone = conicSpec.kind === 'parabola' ? 'good' : conicSpec.kind === 'hyperbola' ? 's6' : (o.ellipseTone ?? 's4');
  const coreMat = scene3d.mat(curveTone, {}, 'basic');
  const haloMat = scene3d.mat(curveTone, { transparent: true, opacity: 0.28, depthWrite: false }, 'basic');
  const addRuns = (runs) => {
    for (const run of runs) {
      if (run.length < 2) continue;
      const pts = run.map((p) => new T.Vector3(...p));
      const closed = pts.length > 10 && pts[0].distanceTo(pts[pts.length - 1]) < 0.28;
      const curve = new T.CatmullRomCurve3(pts, closed);
      const tubeSegs = Math.max(24, pts.length * 2);
      g.add(new T.Mesh(new T.TubeGeometry(curve, tubeSegs, 0.046, 12, closed), coreMat));
      g.add(new T.Mesh(new T.TubeGeometry(curve, tubeSegs, 0.095, 12, closed), haloMat));
    }
  };
  addRuns(conicSpec.upperRuns);
  addRuns(conicSpec.lowerRuns);

  // Apex marker
  g.add(new T.Mesh(new T.SphereGeometry(0.07, 16, 12), scene3d.mat('label', { roughness: 0.25 })));

  if (o.labels !== false && o.kindLabel === true) {
    const kindLabel = conicSpec.kind[0].toUpperCase() + conicSpec.kind.slice(1);
    scene3d.label3D('conic-kind', `${kindLabel} (e = ${conicSpec.eccentricity.toFixed(2)})`, [0, conicSpec.offsetY, 0], {
      key: curveTone, lift: 28, side: 'right',
    });
  }
  return g;
}

function coneRod(T, p0, p1, radius, mat) {
  const a = new T.Vector3(...p0);
  const b = new T.Vector3(...p1);
  const d = b.clone().sub(a);
  const len = d.length();
  if (len < 1e-5) return null;
  const m = new T.Mesh(new T.CylinderGeometry(radius, radius, len, 6), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
  return m;
}

export function frustum3D(scene3d, spec, o = {}) {
  const T = scene3d.THREE;
  const g = new T.Group();
  const segs = scene3d.lowEnd ? 24 : 44;
  const hi = o.highlight ?? 'csa';
  const sideTone = hi === 'csa' || hi === 'tsa' ? 's1' : 'stroke';
  const capTone = hi === 'tsa' ? 'warning' : 's5';

  const body = new T.Mesh(
    new T.CylinderGeometry(spec.r2, spec.r1, spec.h, segs, 1, true),
    scene3d.mat(sideTone, { transparent: true, opacity: 0.72, side: T.DoubleSide, roughness: 0.38 })
  );
  g.add(body);

  const topCap = new T.Mesh(new T.CircleGeometry(spec.r2, segs), scene3d.mat(capTone, { side: T.DoubleSide, opacity: 0.65, transparent: true }));
  topCap.rotation.x = -Math.PI / 2;
  topCap.position.y = spec.h / 2;
  g.add(topCap);

  const botCap = new T.Mesh(new T.CircleGeometry(spec.r1, segs), scene3d.mat(capTone, { side: T.DoubleSide, opacity: 0.65, transparent: true }));
  botCap.rotation.x = Math.PI / 2;
  botCap.position.y = -spec.h / 2;
  g.add(botCap);

  return g;
}

export function solidOfRevolution(scene3d, profilePts, o = {}) {
  const T = scene3d.THREE;
  const pts = profilePts.map(([r, y]) => new T.Vector2(Math.max(0.001, r), y));
  const segs = o.latheSegs ?? (scene3d.lowEnd ? 24 : 44);
  const geo = new T.LatheGeometry(pts, segs);
  return new T.Mesh(geo, scene3d.mat(o.tone ?? 's3', { transparent: true, opacity: o.opacity ?? 0.76, side: T.DoubleSide, roughness: 0.36 }));
}
