/**
 * Sim3DCore.js - thin Three.js STEM base extending GeoScene.
 *
 * Reuses GeoScene's WebGL lifecycle, OrbitControls, named SHOTS, theme-reactive
 * materials (mat / tint), projected DOM HUD chips (label / hud), celebrate(),
 * context-loss recovery, and low-end device budget. Adds:
 *   - Studio lab backdrop (zero starfield clutter for Maths/Chem/Physics)
 *   - Merged COLOR_TOKEN_MAP + GEO_COLOR_MAP so s1..s8 & SimLook tokens work
 *   - label3D(id, text, vec3, o): creates/updates and immediately reveals chip
 *   - clearLabels(): clears projected DOM chips cleanly between views
 *   - clearGroup(group): disposes child geometries/materials (no GPU leaks)
 *   - axes3D({ len, textbookAxes, labels }): textbook +X forward-left, +Y right, +Z up
 *   - buildFallbackSvg(): optional 2D SVG fallback if WebGL is unavailable
 *
 * ASCII-only JS; zero hardcoded hex/rgb.
 */
import { GeoScene } from './GeoScene.js';
import { GEO_COLOR_MAP } from './GeoLook.js';
import { COLOR_TOKEN_MAP } from './SimLook.js';
import { toDisplayXYZ } from './Sim3DSpec.js';

const STUDIO_CSS = `
.gs-frame.gs-studio {
  background: radial-gradient(ellipse at 50% 44%,
    color-mix(in oklab, var(--sim-surface-raised) 86%, var(--sim-accent) 14%) 0%,
    var(--sim-bg-deep) 88%);
}
.s3d-fallback {
  width: 100%; height: auto; display: block;
  background: var(--sim-bg-surface);
  border-radius: calc(14px * var(--look-radius, 1));
}
`;

export const STEM3D_COLOR_MAP = { ...GEO_COLOR_MAP, ...COLOR_TOKEN_MAP };

export class Sim3DCore extends GeoScene {
  static BACKDROP = 'studio';
  static ORBIT = true;
  static ORBIT_LIMITS = { min: 2.4, max: 22 };
  static COLOR_MAP = STEM3D_COLOR_MAP;

  async setup() {
    await super.setup();
    if (!this._k.frame.querySelector('style[data-s3d]')) {
      const st = document.createElement('style');
      st.dataset.s3d = '1';
      st.textContent = STUDIO_CSS;
      this._k.frame.appendChild(st);
    }
  }

  /**
   * Projected DOM label anchored at a world-space [x,y,z] / Vector3 / Object3D.
   * Immediately turns the chip visible (unlike GeoScene.label which starts hidden).
   */
  label(id, text, anchor, o = {}) {
    const l = super.label(id, text, anchor, o);
    this._tokenizeLabel(l, o.key);
    return l;
  }

  /**
   * GeoScene writes resolved colors into --gs-bg / --gs-ink inline props; swap
   * them for live var(--sim-*) references so chips stay token-pure and follow
   * theme switches without stale colors.
   */
  _tokenizeLabel(l, key) {
    const el = l?.el;
    if (!el?.style) return;
    const map = this.constructor.COLOR_MAP || STEM3D_COLOR_MAP;
    const cs = getComputedStyle(this._k?.frame || el);
    const norm = (v) => String(v || '').trim().toLowerCase();
    const findVar = (raw, prefer) => {
      const want = norm(raw);
      if (!want || want.startsWith('var(')) return null;
      if (prefer && map[prefer] && norm(cs.getPropertyValue(map[prefer][0])) === want) return map[prefer][0];
      for (const ent of Object.values(map)) {
        if (ent?.[0]?.startsWith('--sim-') && norm(cs.getPropertyValue(ent[0])) === want) return ent[0];
      }
      return null;
    };
    for (const prop of ['--gs-bg', '--gs-ink']) {
      const v = findVar(el.style.getPropertyValue(prop), prop === '--gs-bg' ? key : null);
      if (v) el.style.setProperty(prop, `var(${v})`);
    }
  }

  label3D(id, text, anchor, o = {}) {
    const l = this.label(id, text, anchor, o);
    if (l && o.on !== false) this.labelOn(id, true);
    return l;
  }

  /** Remove all projected DOM labels (e.g., when switching modes/views). */
  clearLabels() {
    for (const l of this._k.labels.values()) l.el.remove();
    this._k.labels.clear();
  }

  /** Safely clear a THREE.Group and dispose owned GPU buffers. */
  clearGroup(group) {
    if (!group) return;
    while (group.children.length > 0) {
      const ch = group.children[0];
      group.remove(ch);
      ch.traverse((node) => {
        if (node.geometry && !node.userData?.sharedGeo) node.geometry.dispose();
        if (node.material && !node.userData?.sharedMat) {
          const mats = Array.isArray(node.material) ? node.material : [node.material];
          for (const m of mats) m.dispose?.();
        }
      });
    }
  }

  /**
   * Build a 3D coordinate triad with shaft rods, arrow cones, and optional
   * projected DOM axis tags. Defaults to textbook convention (+X forward-left,
   * +Y right, +Z up).
   */
  axes3D(o = {}) {
    const T = this.THREE;
    const len = o.len ?? 2.6;
    const negLen = o.negLen ?? len * 0.55;
    const textbookAxes = o.textbookAxes !== false;
    const g = new T.Group();
    const specs = [
      { id: 'ax-x', name: 'X', dir: toDisplayXYZ([1, 0, 0], { textbookAxes }), tone: 's6' },
      { id: 'ax-y', name: 'Y', dir: toDisplayXYZ([0, 1, 0], { textbookAxes }), tone: 's3' },
      { id: 'ax-z', name: 'Z', dir: toDisplayXYZ([0, 0, 1], { textbookAxes }), tone: 's1' },
    ];
    const up = new T.Vector3(0, 1, 0);

    for (const ax of specs) {
      const v = new T.Vector3(...ax.dir).normalize();
      const q = new T.Quaternion().setFromUnitVectors(up, v);
      const matPos = this.mat(ax.tone, { roughness: 0.45 });

      // Positive shaft
      const shaft = new T.Mesh(new T.CylinderGeometry(0.028, 0.028, len, 10), matPos);
      shaft.position.copy(v).multiplyScalar(len / 2);
      shaft.quaternion.copy(q);
      g.add(shaft);

      // Arrow cone
      const cone = new T.Mesh(new T.ConeGeometry(0.085, 0.24, 14), matPos);
      cone.position.copy(v).multiplyScalar(len + 0.11);
      cone.quaternion.copy(q);
      g.add(cone);

      // Faint negative axis
      if (negLen > 0) {
        const negMat = this.mat('stroke', { transparent: true, opacity: 0.42 }, 'basic');
        const neg = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, negLen, 8), negMat);
        neg.position.copy(v).multiplyScalar(-negLen / 2);
        neg.quaternion.copy(q);
        g.add(neg);
      }

      if (o.labels !== false) {
        const tip = v.clone().multiplyScalar(len + 0.34);
        this.label3D(ax.id, `+${ax.name}`, [tip.x, tip.y, tip.z], { key: ax.tone, lift: 12, side: 'up' });
      }
    }

    // Origin bead
    const orig = new T.Mesh(new T.SphereGeometry(0.065, 14, 12), this.mat('label', { roughness: 0.4 }));
    g.add(orig);
    return g;
  }

  /** Optional 2D SVG fallback for devices where WebGL context creation fails. */
  buildFallbackSvg() { return null; }

  /**
   * Re-enter the active stage after WebGL context loss so scenes that populate
   * or swap geometry in enter(stage) never come back blank after restore.
   */
  _onContextRestored() {
    if (!this.scene) return;
    this.clearLabels();
    super._onContextRestored();
    if (this.stage >= 0) {
      this.enter?.(this.stage);
      this.update?.(0);
    }
    this.renderFrame?.();
  }

  _renderFallback() {
    const svg = this.buildFallbackSvg();
    if (!svg) { super._renderFallback(); return; }
    const wrap = document.createElement('div');
    wrap.className = 's3d-fallback';
    wrap.innerHTML = svg;
    this.container.appendChild(wrap);
    this._fallbackEl = wrap;
  }
}
