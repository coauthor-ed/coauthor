// Jugnu the firefly: the companion of the WEEKLY walk (the Sunday fog walk). Chai keeps the
// daily walk. When the fog is too thick to see the trail lamps, Jugnu's own light shows the way.
// Same stage as Chai and Quill (viewBox 0 0 240 300). Every colour is a --jug-* token
// (css/tokens.css). Poses are CSS (css/jugnu.css) keyed on data-pose; acts are WAAPI timelines
// on transform only, with the same names as Chai's, so a screen can use either companion.

export const JUGNU_VIEWBOX = '0 0 240 300';
export const JUGNU_POSES = ['idle', 'wave', 'cheer', 'think', 'comfort', 'light', 'proud'];

let seq = 0;

/** The whole figure. `ns` keeps gradient ids unique per instance. */
export function jugnuMarkup({ pose = 'idle', ns = `jug${++seq}`, shadow = true, title = '' } = {}) {
  const a11y = title ? `role="img" aria-label="${title}"` : 'aria-hidden="true"';
  const svg = `
<svg class="jugnu" data-pose="${pose}" viewBox="${JUGNU_VIEWBOX}" overflow="visible" ${a11y}>
  <defs>
    <radialGradient id="NS-h" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="var(--jug-glow)" stop-opacity=".6"/>
      <stop offset=".55" stop-color="var(--jug-glow)" stop-opacity=".18"/>
      <stop offset="1" stop-color="var(--jug-glow)" stop-opacity="0"/>
    </radialGradient>
  </defs>
  ${shadow ? '<ellipse class="j-shadow" cx="120" cy="286" rx="44" ry="6" fill="var(--chai-shadow)"/>' : ''}
  <g class="j-all">
    <g class="j-float">
      <circle class="j-halo" cx="120" cy="214" r="104" fill="url(#NS-h)"/>
      <g class="j-rays" stroke="var(--jug-glow)" stroke-width="6" stroke-linecap="round">
        <path d="M44 254l-16 10M196 254l16 10M120 292v14M26 206H8M214 206h18M66 282l-9 13M174 282l9 13"/>
      </g>
      <g class="j-wing j-wing-l"><ellipse cx="66" cy="146" rx="48" ry="23" transform="rotate(-28 66 146)" fill="var(--jug-wing)" stroke="var(--jug-wing-rim)" stroke-width="3"/>
        <path d="M40 150Q66 134 96 150" fill="none" stroke="var(--jug-wing-rim)" stroke-width="2" opacity=".6" stroke-linecap="round"/></g>
      <g class="j-wing j-wing-r"><ellipse cx="174" cy="146" rx="48" ry="23" transform="rotate(28 174 146)" fill="var(--jug-wing)" stroke="var(--jug-wing-rim)" stroke-width="3"/>
        <path d="M200 150Q174 134 144 150" fill="none" stroke="var(--jug-wing-rim)" stroke-width="2" opacity=".6" stroke-linecap="round"/></g>
      <g class="j-tail">
        <ellipse cx="120" cy="220" rx="41" ry="51" fill="var(--jug-glow)"/>
        <ellipse class="j-hot" cx="120" cy="228" rx="24" ry="32" fill="var(--jug-glow-hot)"/>
        <path d="M84 204Q120 218 156 204M86 236Q120 250 154 236" fill="none" stroke="var(--jug-body)" stroke-width="4" opacity=".22" stroke-linecap="round"/>
      </g>
      <ellipse cx="120" cy="168" rx="32" ry="25" fill="var(--jug-body)"/>
      <g class="j-arm j-arm-l"><path d="M95 168V200" stroke="var(--jug-body)" stroke-width="11" stroke-linecap="round"/></g>
      <g class="j-arm j-arm-r"><path d="M145 168V200" stroke="var(--jug-body)" stroke-width="11" stroke-linecap="round"/></g>
      <g class="j-orb"><circle cx="120" cy="196" r="21" fill="var(--jug-glow-halo)"/><circle cx="120" cy="196" r="12" fill="var(--jug-glow-hot)" stroke="var(--jug-glow)" stroke-width="3"/></g>
      <g class="j-head">
        <g class="j-ant j-ant-l"><path d="M100 62Q88 32 70 30" fill="none" stroke="var(--jug-body)" stroke-width="6" stroke-linecap="round"/><circle class="j-tip" cx="70" cy="30" r="9" fill="var(--jug-glow)"/></g>
        <g class="j-ant j-ant-r"><path d="M140 62Q152 32 170 30" fill="none" stroke="var(--jug-body)" stroke-width="6" stroke-linecap="round"/><circle class="j-tip" cx="170" cy="30" r="9" fill="var(--jug-glow)"/></g>
        <circle cx="120" cy="104" r="51" fill="var(--jug-body)"/>
        <path d="M86 70Q104 56 132 58 108 62 92 78Z" fill="var(--jug-body-hi)"/>
        <ellipse cx="120" cy="114" rx="38" ry="32" fill="var(--jug-face)"/>
        <ellipse class="j-cheek" cx="91" cy="125" rx="8" ry="5" fill="var(--jug-cheek)"/>
        <ellipse class="j-cheek" cx="149" cy="125" rx="8" ry="5" fill="var(--jug-cheek)"/>
        <g class="j-eyes-open">
          <g class="j-eye"><ellipse cx="104" cy="110" rx="7.8" ry="9.8" fill="var(--jug-body)"/><circle cx="101.6" cy="106.4" r="3" fill="var(--chai-glint)"/></g>
          <g class="j-eye"><ellipse cx="136" cy="110" rx="7.8" ry="9.8" fill="var(--jug-body)"/><circle cx="133.6" cy="106.4" r="3" fill="var(--chai-glint)"/></g>
        </g>
        <path class="j-eyes-joy" d="M95 114Q104 101 113 114M127 114Q136 101 145 114" fill="none" stroke="var(--jug-body)" stroke-width="5" stroke-linecap="round"/>
        <path class="j-m j-m-smile" d="M110 127Q120 136 130 127" fill="none" stroke="var(--jug-body)" stroke-width="3.2" stroke-linecap="round"/>
        <g class="j-m j-m-open"><path d="M108 126Q120 129 132 126 130 141 120 141 110 141 108 126Z" fill="var(--jug-body)"/><ellipse cx="120" cy="137" rx="6" ry="3.4" fill="var(--chai-tongue)"/></g>
        <ellipse class="j-m j-m-o" cx="123" cy="131" rx="4.4" ry="4" fill="var(--jug-body)"/>
        <path class="j-m j-m-soft" d="M112 128Q120 134 128 128" fill="none" stroke="var(--jug-body)" stroke-width="3.2" stroke-linecap="round"/>
      </g>
      <g class="j-dots" fill="var(--jug-face)" stroke="var(--jug-wing-rim)" stroke-width="2"><circle cx="194" cy="76" r="5"/><circle cx="208" cy="58" r="7.5"/><circle cx="226" cy="36" r="11"/></g>
    </g>
  </g>
</svg>`;
  return svg.replaceAll('NS-', `${ns}-`);
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Acts: [offset 0..1, transform]. Transform only. Names match Chai's acts.
const T = (x, y, r = 0, s = 1) => `translate(${x}px, ${y}px) rotate(${r}deg) scale(${s})`;
const ACTS = {
  hop: { ms: 640, pose: null, frames: [[0, T(0, 0)], [0.4, T(0, -30, -4, 1.04)], [0.75, T(0, 4, 2)], [1, T(0, 0)]] },
  nod: { ms: 520, pose: null, frames: [[0, T(0, 0)], [0.35, T(0, 5, 3)], [0.7, T(0, -2, -2)], [1, T(0, 0)]] },
  cheer: { ms: 1500, pose: 'cheer', frames: [[0, T(0, 0)], [0.2, T(-10, -40, -8, 1.05)], [0.42, T(10, -20, 8)], [0.62, T(-6, -52, -6, 1.06)], [0.84, T(0, 4, 0)], [1, T(0, 0)]] },
  lean: { ms: 900, pose: 'comfort', frames: [[0, T(0, 0)], [0.4, T(-6, 4, -6)], [1, T(0, 0)]] },
  ponder: { ms: 900, pose: 'think', frames: [[0, T(0, 0)], [0.4, T(4, -6, 5)], [1, T(0, 0)]] },
  step: { ms: 560, pose: null, frames: [[0, T(0, 0)], [0.45, T(18, -10, 8)], [1, T(0, 0)]] },
};

/** Mount Jugnu into `host` and get a controller (same shape as mountChai's). */
export function mountJugnu(host, opts = {}) {
  host.innerHTML = jugnuMarkup(opts);
  const svg = host.querySelector('svg.jugnu');
  const all = svg.querySelector('.j-all');
  let restTimer = 0;
  const api = {
    el: svg,
    /** The light a mote flies from (like Chai's lantern). */
    lightEl: svg.querySelector('.j-hot'),
    get pose() { return svg.dataset.pose; },
    setPose(p) { clearTimeout(restTimer); svg.dataset.pose = p; return api; },
    act(name, { then = null, hold = 0 } = {}) {
      const a = ACTS[name];
      if (!a) return Promise.resolve();
      clearTimeout(restTimer);
      if (a.pose) svg.dataset.pose = a.pose;
      const settle = () => { if (then) restTimer = setTimeout(() => { svg.dataset.pose = then; }, hold); };
      if (reduced() || !all.animate) { settle(); return Promise.resolve(); }
      const anim = all.animate(a.frames.map(([offset, transform]) => ({ offset, transform, easing: 'cubic-bezier(.3,.7,.4,1)' })), { duration: a.ms });
      return anim.finished.then(settle, settle);
    },
  };
  return api;
}
