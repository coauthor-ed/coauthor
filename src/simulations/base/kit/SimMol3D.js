/**
 * SimMol3D.js - Three.js 3D chemistry & molecular builders (VSEPR, orbitals,
 * coordination complexes, chiral mirror pairs, DNA double helix).
 * Works with Sim3DCore (uses scene3d.THREE and scene3d.mat for theme reactivity).
 *
 * ASCII-only JS; zero hardcoded hex/rgb.
 */

function bondCylinder(scene3d, p0, p1, radius, mat) {
  const T = scene3d.THREE;
  const a = new T.Vector3(...p0);
  const b = new T.Vector3(...p1);
  const d = b.clone().sub(a);
  const len = d.length();
  if (len < 1e-5) return null;
  const m = new T.Mesh(new T.CylinderGeometry(radius, radius, len, 14), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
  return m;
}

function lonePairLobe(scene3d, dir, len) {
  const T = scene3d.THREE;
  const g = new T.Group();
  // Smooth teardrop / pear lobe: tapers into the central atom, swells into a bulb.
  const R = 0.5;
  const y0 = 0.22;
  const y1 = len * 1.02;
  const prof = [];
  const N = 28;
  let peak = 0;
  const raw = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const v = Math.sin(Math.PI * t) * Math.pow(t, 0.55);
    raw.push(v);
    peak = Math.max(peak, v);
  }
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    prof.push(new T.Vector2(Math.max(0.001, (raw[i] / peak) * R), y0 + t * (y1 - y0)));
  }
  const segs = scene3d.lowEnd ? 20 : 32;
  const lobeMat = scene3d.mat('s5', {
    transparent: true, opacity: 0.4, roughness: 0.12, metalness: 0.05, side: T.DoubleSide, depthWrite: false,
  });
  g.add(new T.Mesh(new T.LatheGeometry(prof, segs), lobeMat));
  // Faint inner glow shell for glossy volume
  const glowMat = scene3d.mat('s5', { transparent: true, opacity: 0.16, depthWrite: false }, 'basic');
  const inner = new T.Mesh(new T.LatheGeometry(prof.map((q) => new T.Vector2(q.x * 0.62, q.y)), segs), glowMat);
  g.add(inner);

  // Two paired electrons nestled inside the bulb
  let bulbY = y0;
  for (let i = 0; i <= N; i++) if (raw[i] === peak) bulbY = y0 + (i / N) * (y1 - y0);
  const eMat = scene3d.mat('warning', { roughness: 0.15, metalness: 0.1 });
  for (const dx of [-0.13, 0.13]) {
    const dot = new T.Mesh(new T.SphereGeometry(0.075, 14, 12), eMat);
    dot.position.set(dx, bulbY, 0);
    g.add(dot);
  }
  const v = new T.Vector3(...dir).normalize();
  g.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v);
  return g;
}

function domainCage(scene3d, dirs, radius) {
  const T = scene3d.THREE;
  const g = new T.Group();
  if (dirs.length < 3) return g;
  const verts = dirs.map((d) => new T.Vector3(...d).normalize().multiplyScalar(radius));
  const mat = scene3d.mat('labelMuted', { transparent: true, opacity: 0.38, depthWrite: false }, 'basic');
  const cutoff = (125 * Math.PI) / 180;
  for (let i = 0; i < verts.length; i++) {
    for (let j = i + 1; j < verts.length; j++) {
      if (verts[i].angleTo(verts[j]) > cutoff) continue;
      const cyl = bondCylinder(scene3d, verts[i].toArray(), verts[j].toArray(), 0.011, mat);
      if (cyl) g.add(cyl);
    }
  }
  const dotMat = scene3d.mat('labelMuted', { transparent: true, opacity: 0.5 }, 'basic');
  for (const vtx of verts) {
    const dot = new T.Mesh(new T.SphereGeometry(0.035, 8, 6), dotMat);
    dot.position.copy(vtx);
    g.add(dot);
  }
  return g;
}

export function vseprGeometry(scene3d, spec, o = {}) {
  const T = scene3d.THREE;
  const g = new T.Group();

  // Central atom
  const centerMat = scene3d.mat(o.centerTone ?? 's6', { roughness: 0.22, metalness: 0.1 });
  g.add(new T.Mesh(new T.SphereGeometry(0.42, 32, 24), centerMat));

  const ligMat = scene3d.mat(o.ligandTone ?? 's1', { roughness: 0.24, metalness: 0.06 });
  const bondMat = scene3d.mat('labelMuted', { roughness: 0.3, metalness: 0.1 });

  // Faint electron-domain polyhedron through all steric vertices
  if (o.showCage !== false) {
    g.add(domainCage(scene3d, [...spec.bondDirs, ...(spec.loneDirs || [])], spec.bondLen));
  }

  const nb = spec.bondDirs.length;
  spec.bondDirs.forEach((dir, idx) => {
    const tip = dir.map((c) => c * spec.bondLen);
    const cyl = bondCylinder(scene3d, [0, 0, 0], tip, 0.09, bondMat);
    if (cyl) g.add(cyl);
    const atom = new T.Mesh(new T.SphereGeometry(0.29, 24, 18), ligMat);
    atom.position.set(...tip);
    g.add(atom);
    // Label the bond pair NOT used by the angle arc, pushed beyond the ligand atom
    const labelIdx = nb > 2 ? nb - 1 : 0;
    if (idx === labelIdx && o.labels !== false) {
      const out = dir.map((c) => c * (spec.bondLen + 0.42));
      scene3d.label3D('vsepr-bp', 'Bond pair', out, { key: 's1', lift: 10, side: out[1] < -0.2 ? 'down' : 'right' });
    }
  });

  if (o.showLonePairs !== false) {
    spec.loneDirs.forEach((dir, idx) => {
      g.add(lonePairLobe(scene3d, dir, spec.loneLen));
      if (idx === 0 && o.labels !== false) {
        const tip = dir.map((c) => c * (spec.loneLen * 1.18));
        scene3d.label3D('vsepr-lp', 'Lone pair (repels!)', tip, { key: 's5', lift: 16, side: 'up' });
      }
    });
  }

  // Bond-angle arc between first two bond pairs
  if (spec.bondDirs.length >= 2) {
    const a = new T.Vector3(...spec.bondDirs[0]).normalize();
    const b = new T.Vector3(...spec.bondDirs[1]).normalize();
    const arcPts = [];
    const arcR = spec.bondLen * 0.56;
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const v = a.clone().lerp(b, t);
      if (v.lengthSq() < 1e-4) v.set(0, 1, 0);
      v.normalize().multiplyScalar(arcR);
      arcPts.push(v);
    }
    const curve = new T.CatmullRomCurve3(arcPts);
    const arcMesh = new T.Mesh(new T.TubeGeometry(curve, 24, 0.03, 8, false), scene3d.mat('warning', {}, 'basic'));
    g.add(arcMesh);
    if (o.labels !== false) {
      const mid = arcPts[9];
      scene3d.label3D('vsepr-ang', `${spec.angleDeg}\u00b0`, [mid.x, mid.y, mid.z], { key: 'warning', lift: 18, side: 'down' });
    }
  }

  return g;
}

export function orbitalMesh(scene3d, kind = 'pz') {
  const T = scene3d.THREE;
  const g = new T.Group();
  const posMat = scene3d.mat('s1', { transparent: true, opacity: 0.78, roughness: 0.25 });
  const negMat = scene3d.mat('s6', { transparent: true, opacity: 0.78, roughness: 0.25 });

  if (kind === 's') {
    g.add(new T.Mesh(new T.SphereGeometry(1.05, 28, 22), posMat));
    return g;
  }

  const addLobe = (x, y, z, rx, ry, rz, mat, scale = [0.65, 1.05, 0.65]) => {
    const m = new T.Mesh(new T.SphereGeometry(0.62, 22, 18), mat);
    m.scale.set(...scale);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    g.add(m);
  };

  if (kind === 'px' || kind === 'py' || kind === 'pz') {
    const axis = kind === 'px' ? [1, 0, 0] : kind === 'py' ? [0, 1, 0] : [0, 0, 1];
    const sub = new T.Group();
    addLobe(0, 0.72, 0, 0, 0, 0, posMat);
    addLobe(0, -0.72, 0, 0, 0, 0, negMat);
    for (const c of [...g.children]) { g.remove(c); sub.add(c); }
    sub.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(...axis));
    g.add(sub);
    return g;
  }

  if (kind === 'dz2') {
    addLobe(0, 0.85, 0, 0, 0, 0, posMat, [0.55, 1.15, 0.55]);
    addLobe(0, -0.85, 0, 0, 0, 0, posMat, [0.55, 1.15, 0.55]);
    const donut = new T.Mesh(new T.TorusGeometry(0.65, 0.22, 16, 32), negMat);
    donut.rotation.x = Math.PI / 2;
    g.add(donut);
    return g;
  }

  // dxy / pi four-lobe clover
  const dirs = [
    [0.72, 0.72, 0, posMat, -Math.PI / 4],
    [-0.72, -0.72, 0, posMat, -Math.PI / 4],
    [-0.72, 0.72, 0, negMat, Math.PI / 4],
    [0.72, -0.72, 0, negMat, Math.PI / 4],
  ];
  for (const [x, y, z, mat, rz] of dirs) addLobe(x, y, z, 0, 0, rz, mat, [0.48, 0.9, 0.48]);
  return g;
}

export function coordinationComplex(scene3d, spec) {
  const T = scene3d.THREE;
  const g = new T.Group();
  g.add(new T.Mesh(new T.SphereGeometry(0.38, 22, 18), scene3d.mat('warning', { roughness: 0.3, metalness: 0.2 })));
  const bondMat = scene3d.mat('labelMuted', { roughness: 0.4 });
  for (const lig of spec.ligands) {
    const cyl = bondCylinder(scene3d, [0, 0, 0], lig.pos, 0.065, bondMat);
    if (cyl) g.add(cyl);
    const sp = new T.Mesh(new T.SphereGeometry(0.25, 18, 14), scene3d.mat(lig.tone, { roughness: 0.35 }));
    sp.position.set(...lig.pos);
    g.add(sp);
  }
  return g;
}

export function chiralMirror(scene3d, o = {}) {
  const T = scene3d.THREE;
  const g = new T.Group();
  const sep = o.sep ?? 1.55;
  const bondMat = scene3d.mat('labelMuted', { roughness: 0.4 });
  const tones = ['s1', 's3', 's4', 's2'];
  const base = [[0, 0.95, 0], [0.88, -0.32, 0.45], [-0.88, -0.32, 0.45], [0, -0.32, -0.92]];

  for (const side of [-1, 1]) {
    const sub = new T.Group();
    sub.position.set(side * sep, 0, 0);
    sub.add(new T.Mesh(new T.SphereGeometry(0.28, 18, 14), scene3d.mat('label', { roughness: 0.35 })));
    base.forEach((p, idx) => {
      const pt = [side < 0 ? p[0] : -p[0], p[1], p[2]];
      const cyl = bondCylinder(scene3d, [0, 0, 0], pt, 0.06, bondMat);
      if (cyl) sub.add(cyl);
      const ball = new T.Mesh(new T.SphereGeometry(0.22, 16, 12), scene3d.mat(tones[idx], { roughness: 0.35 }));
      ball.position.set(...pt);
      sub.add(ball);
    });
    g.add(sub);
  }

  if (o.showMirror !== false) {
    const mir = new T.Mesh(
      new T.PlaneGeometry(2.6, 2.8),
      scene3d.mat('accent', { transparent: true, opacity: 0.2, side: T.DoubleSide, depthWrite: false }, 'basic')
    );
    mir.rotation.y = Math.PI / 2;
    g.add(mir);
  }
  return g;
}

export function dnaDoubleHelix3D(scene3d, o = {}) {
  const T = scene3d.THREE;
  const bp = o.bp ?? 10;
  const rad = o.radius ?? 0.85;
  const rise = o.rise ?? 0.34;
  const twist = (36 * Math.PI) / 180;
  const g = new T.Group();
  const s1 = [], s2 = [];
  const baseTones = [['s1', 's2'], ['s3', 's4']];

  for (let i = 0; i < bp; i++) {
    const y = (i - (bp - 1) / 2) * rise;
    const a = i * twist;
    const p1 = [Math.cos(a) * rad, y, Math.sin(a) * rad];
    const p2 = [Math.cos(a + Math.PI) * rad, y, Math.sin(a + Math.PI) * rad];
    s1.push(new T.Vector3(...p1));
    s2.push(new T.Vector3(...p2));
    const mid = [0, y, 0];
    const [tA, tB] = baseTones[i % 2];
    const rA = bondCylinder(scene3d, p1, mid, 0.055, scene3d.mat(tA, { roughness: 0.35 }));
    const rB = bondCylinder(scene3d, mid, p2, 0.055, scene3d.mat(tB, { roughness: 0.35 }));
    if (rA) g.add(rA);
    if (rB) g.add(rB);
  }
  const backMat1 = scene3d.mat('s5', { roughness: 0.35 });
  const backMat2 = scene3d.mat('s8', { roughness: 0.35 });
  g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(s1), 48, 0.085, 10, false), backMat1));
  g.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(s2), 48, 0.085, 10, false), backMat2));
  return g;
}
