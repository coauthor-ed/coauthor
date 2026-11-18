// Chai the red panda: the practice companion. Markup + a small controller.
// Same stage as Quill (viewBox 0 0 240 300, feet on y 276), so the two stand together.
// Every colour is a --chai-* token (css/tokens.css). Poses are CSS (css/chai.css) keyed on
// data-pose; acts are WAAPI timelines on transform only.

export const CHAI_VIEWBOX = '0 0 240 300';
export const CHAI_POSES = ['idle', 'wave', 'cheer', 'think', 'comfort', 'light', 'walk', 'proud'];

let seq = 0;

const HEAD = 'M120 44C166 44 200 72 200 112 200 126 196 138 188 148L197 161 176 158C160 168 141 172 120 172 99 172 80 168 64 158L43 161 52 148C44 138 40 126 40 112 40 72 74 44 120 44Z';
const TAIL = 'M100 258C74 274 34 270 18 238 6 212 14 186 34 176 50 168 67 177 67 191 67 201 80 207 100 207Z';
const BODY = 'M120 158C150 158 170 186 170 220 170 250 152 266 120 266 88 266 70 250 70 220 70 186 90 158 120 158Z';

function lantern() {
  return `
  <g class="c-lantern"><g transform="scale(.88)">
    <circle class="c-lantern-glow" cx="0" cy="33" r="44" fill="url(#NS-gGlow)"/>
    <circle cx="0" cy="7" r="7" fill="none" stroke="var(--chai-lantern-frame)" stroke-width="3.4"/>
    <path d="M-9 13h18l5 8h-28z" fill="var(--chai-lantern-frame)"/>
    <rect x="-12" y="21" width="24" height="25" rx="6" fill="var(--chai-lantern)"/>
    <ellipse class="c-lantern-hot" cx="0" cy="35" rx="5.5" ry="8" fill="var(--chai-lantern-hot)"/>
    <path d="M-12 27v14M12 27v14" stroke="var(--chai-lantern-frame)" stroke-width="3.2" stroke-linecap="round"/>
    <rect x="-14.5" y="44" width="29" height="7" rx="3" fill="var(--chai-lantern-frame)"/>
    <path d="M-7 15h9" stroke="var(--chai-lantern-frame-hi)" stroke-width="2" stroke-linecap="round"/>
  </g></g>`;
}

function cup() {
  return `
  <g class="c-cup"><g transform="translate(0 -4)">
    <path class="c-steam" d="M-6 -8q-5-6 0-12t0-12M6 -10q5-6 0-12t0-10" fill="none" stroke="var(--chai-steam)" stroke-width="3" stroke-linecap="round"/>
    <path d="M12 2q13 0 12 9t-14 8" fill="none" stroke="var(--chai-cup-lo)" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M-15-3h30l-3.5 22q-1 5-6 5h-11q-5 0-6-5z" fill="var(--chai-cup)"/>
    <path d="M9-3h6l-3.5 22q-1 5-6 5h-4q5-1 6-6z" fill="var(--chai-cup-lo)"/>
    <ellipse cx="0" cy="-3" rx="15" ry="4.5" fill="var(--chai-cup-lo)"/>
    <ellipse cx="0" cy="-2.6" rx="12" ry="3.2" fill="var(--chai-tea)"/>
  </g></g>`;
}

/** The whole figure. `ns` keeps gradient and clip ids unique per instance. */
export function chaiMarkup({ pose = 'idle', ns = `chai${++seq}`, lantern: withLantern = true, shadow = true, title = '' } = {}) {
  const a11y = title ? `role="img" aria-label="${title}"` : 'aria-hidden="true"';
  const svg = `
<svg class="chai" data-pose="${pose}" viewBox="${CHAI_VIEWBOX}" overflow="visible" ${a11y}>
  <defs>
    <radialGradient id="NS-gGlow" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="var(--chai-lantern)" stop-opacity=".62"/>
      <stop offset=".55" stop-color="var(--chai-lantern)" stop-opacity=".2"/>
      <stop offset="1" stop-color="var(--chai-lantern)" stop-opacity="0"/>
    </radialGradient>
    <clipPath id="NS-cHead"><path d="${HEAD}"/></clipPath>
    <clipPath id="NS-cTail"><path d="${TAIL}"/></clipPath>
    <clipPath id="NS-cLow"><path d="M0 118h78v70h-78zM162 118h78v70h-78z"/></clipPath>
    <clipPath id="NS-cBody"><path d="${BODY}"/></clipPath>
  </defs>
  ${shadow ? '<ellipse class="c-shadow" cx="112" cy="279" rx="72" ry="7.5" fill="var(--chai-shadow)"/>' : ''}
  <g class="c-all">
    <g class="c-tail">
      <path d="${TAIL}" fill="var(--chai-fur)"/>
      <g clip-path="url(#NS-cTail)">
        <path d="M36 160l40 26" stroke="var(--chai-dark)" stroke-width="36" stroke-linecap="round"/>
        <path d="M6 208l60 2M16 252l46-30M70 274l8-46" stroke="var(--chai-ring)" stroke-width="12" stroke-linecap="round"/>
        <path d="M100 257C74 273 34 269 18 237" fill="none" stroke="var(--chai-fur-lo)" stroke-width="9" opacity=".55"/>
      </g>
    </g>

    <g class="c-feet">
      <ellipse cx="96" cy="267" rx="22" ry="10.5" fill="var(--chai-dark)"/>
      <ellipse cx="144" cy="267" rx="22" ry="10.5" fill="var(--chai-dark)"/>
      <path d="M82 265q5-5 11-4M149 261q6-1 11 4" fill="none" stroke="var(--chai-dark-hi)" stroke-width="3" stroke-linecap="round"/>
    </g>

    <g class="c-torso">
      <path d="${BODY}" fill="var(--chai-fur)"/>
      <g clip-path="url(#NS-cBody)">
        <ellipse cx="150" cy="232" rx="34" ry="52" fill="var(--chai-fur-lo)" opacity=".5"/>
        <ellipse cx="92" cy="196" rx="16" ry="30" fill="var(--chai-fur-hi)" opacity=".55"/>
        <ellipse cx="120" cy="228" rx="32" ry="35" fill="var(--chai-dark)"/>
        <ellipse cx="109" cy="214" rx="8" ry="13" fill="var(--chai-dark-hi)" opacity=".7"/>
      </g>
      <g class="c-scarf">
        <path d="M80 161Q120 181 160 161L166 176Q120 200 74 176Z" fill="var(--chai-scarf)"/>
        <path d="M104 182L138 180 124 212Z" fill="var(--chai-scarf)" stroke="var(--chai-scarf)" stroke-width="5" stroke-linejoin="round"/>
        <path d="M112 186L134 185 124 206Z" fill="var(--chai-scarf-lo)" opacity=".55"/>
        <circle cx="121" cy="184" r="5.5" fill="var(--chai-lantern)"/>
        <circle cx="121" cy="184" r="2.2" fill="var(--chai-scarf-lo)"/>
        <path d="M80 163Q120 183 160 163" fill="none" stroke="var(--chai-scarf-dot)" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="1 8" opacity=".9"/>
      </g>
    </g>

    <g class="c-head">
      <g class="c-ear c-ear-l">
        <path d="M58 84C38 60 40 30 61 23 82 18 99 37 105 58Z" fill="var(--chai-fur-lo)"/>
        <path d="M64 73C52 56 54 39 65 35 78 32 89 45 93 58Z" fill="var(--chai-cream)"/>
        <path d="M70 68C63 57 64 47 70 44 77 43 83 50 86 58Z" fill="var(--chai-cream-lo)"/>
      </g>
      <g class="c-ear c-ear-r">
        <path d="M182 84C202 60 200 30 179 23 158 18 141 37 135 58Z" fill="var(--chai-fur-lo)"/>
        <path d="M176 73C188 56 186 39 175 35 162 32 151 45 147 58Z" fill="var(--chai-cream)"/>
        <path d="M170 68C177 57 176 47 170 44 163 43 157 50 154 58Z" fill="var(--chai-cream-lo)"/>
      </g>
      <path d="${HEAD}" fill="var(--chai-fur)"/>
      <g clip-path="url(#NS-cHead)">
        <path d="M66 70C84 52 116 46 144 50 118 52 92 60 74 78Z" fill="var(--chai-fur-hi)" opacity=".8"/>
        <ellipse cx="50" cy="138" rx="27" ry="27" fill="var(--chai-cream)"/>
        <ellipse cx="190" cy="138" rx="27" ry="27" fill="var(--chai-cream)"/>
        <path d="M95 120Q90 142 78 166M145 120Q150 142 162 166" fill="none" stroke="var(--chai-fur-lo)" stroke-width="11" stroke-linecap="round"/>
        <path d="${HEAD}" fill="none" stroke="var(--chai-cream-lo)" stroke-width="9" clip-path="url(#NS-cLow)"/>
        <ellipse cx="120" cy="142" rx="29" ry="25" fill="var(--chai-cream)"/>
        <ellipse cx="120" cy="170" rx="50" ry="10" fill="var(--chai-cream-lo)" opacity=".7"/>
      </g>
      <ellipse class="c-cheek" cx="70" cy="137" rx="10.5" ry="6.5" fill="var(--chai-cheek)"/>
      <ellipse class="c-cheek" cx="170" cy="137" rx="10.5" ry="6.5" fill="var(--chai-cheek)"/>

      <g class="c-brow c-brow-l"><ellipse cx="92" cy="87" rx="10.5" ry="6.6" transform="rotate(-16 92 87)" fill="var(--chai-cream)"/></g>
      <g class="c-brow c-brow-r"><ellipse cx="148" cy="87" rx="10.5" ry="6.6" transform="rotate(16 148 87)" fill="var(--chai-cream)"/></g>

      <g class="c-eyes">
        <g class="c-eyes-open">
          <g class="c-eye"><ellipse cx="95" cy="111" rx="9.2" ry="10.8" fill="var(--chai-eye)"/><circle cx="92" cy="107" r="3.4" fill="var(--chai-glint)"/><circle cx="98.5" cy="115" r="1.6" fill="var(--chai-glint)" opacity=".8"/></g>
          <g class="c-eye"><ellipse cx="145" cy="111" rx="9.2" ry="10.8" fill="var(--chai-eye)"/><circle cx="142" cy="107" r="3.4" fill="var(--chai-glint)"/><circle cx="148.5" cy="115" r="1.6" fill="var(--chai-glint)" opacity=".8"/></g>
        </g>
        <path class="c-eyes-joy" d="M85 115Q95 100 105 115M135 115Q145 100 155 115" fill="none" stroke="var(--chai-eye)" stroke-width="5.6" stroke-linecap="round"/>
      </g>

      <path d="M111 125Q120 120 129 125 128 134 120 136 112 134 111 125Z" fill="var(--chai-nose)"/>
      <path d="M115 125q4-2 8 0" fill="none" stroke="var(--chai-dark-hi)" stroke-width="1.8" stroke-linecap="round"/>
      <g class="c-mouth">
        <path class="c-m-smile" d="M120 136v5M109 141Q114.5 149 120 141 125.5 149 131 141" fill="none" stroke="var(--chai-nose)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        <g class="c-m-open">
          <path d="M120 136v4" stroke="var(--chai-nose)" stroke-width="3" stroke-linecap="round"/>
          <path d="M107 140Q120 143 133 140 132 158 120 158 108 158 107 140Z" fill="var(--chai-nose)"/>
          <ellipse cx="120" cy="153" rx="7" ry="4.2" fill="var(--chai-tongue)"/>
        </g>
        <g class="c-m-soft">
          <path d="M120 136v4M111 142Q120 150 129 142" fill="none" stroke="var(--chai-nose)" stroke-width="3" stroke-linecap="round"/>
        </g>
        <g class="c-m-hmm">
          <path d="M120 136v4" stroke="var(--chai-nose)" stroke-width="3" stroke-linecap="round"/>
          <ellipse cx="124" cy="146" rx="4.6" ry="4" fill="var(--chai-nose)"/>
        </g>
      </g>
    </g>

    <g class="c-arm c-arm-l">
      <path d="M85 187V231" stroke="var(--chai-dark)" stroke-width="23" stroke-linecap="round"/>
      <path d="M79 233q3 5 9 4" fill="none" stroke="var(--chai-dark-hi)" stroke-width="3" stroke-linecap="round"/>
      <g class="c-hold c-hold-l" transform="translate(85 232)">${cup()}</g>
    </g>
    <g class="c-arm c-arm-r">
      <g class="c-hold c-hold-r" transform="translate(155 233)">${withLantern ? lantern() : ''}</g>
      <path d="M155 187V231" stroke="var(--chai-dark)" stroke-width="23" stroke-linecap="round"/>
      <path d="M161 233q-3 5-9 4" fill="none" stroke="var(--chai-dark-hi)" stroke-width="3" stroke-linecap="round"/>
    </g>

    <g class="c-dots">
      <circle cx="207" cy="62" r="5" fill="var(--chai-cream)" stroke="var(--chai-cream-lo)" stroke-width="2"/>
      <circle cx="221" cy="44" r="7.5" fill="var(--chai-cream)" stroke="var(--chai-cream-lo)" stroke-width="2"/>
      <circle cx="238" cy="20" r="11" fill="var(--chai-cream)" stroke="var(--chai-cream-lo)" stroke-width="2"/>
    </g>
  </g>
</svg>`;
  return svg.replaceAll('NS-', `${ns}-`);
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Acts: [offset 0..1, translateY, scaleX, scaleY, rotate]. Transform only.
const B = (y, sx = 1, sy = 1, r = 0) => `translateY(${y}px) scale(${sx},${sy}) rotate(${r}deg)`;
const ACTS = {
  hop: { ms: 620, pose: null, frames: [[0, B(0)], [0.16, B(4, 1.07, 0.92)], [0.45, B(-34, 0.95, 1.07)], [0.72, B(0, 1.09, 0.9)], [0.86, B(-5, 0.98, 1.03)], [1, B(0)]] },
  nod: { ms: 520, pose: null, frames: [[0, B(0)], [0.3, B(5, 1.03, 0.96, 2)], [0.55, B(-3, 0.99, 1.02, -1)], [0.8, B(3, 1.02, 0.98, 1)], [1, B(0)]] },
  cheer: { ms: 1500, pose: 'cheer', frames: [[0, B(0)], [0.08, B(6, 1.08, 0.9)], [0.24, B(-46, 0.94, 1.08, -3)], [0.4, B(0, 1.1, 0.88)], [0.5, B(4, 1.06, 0.93)], [0.66, B(-58, 0.93, 1.09, 3)], [0.84, B(0, 1.12, 0.86)], [0.93, B(-6, 0.98, 1.03)], [1, B(0)]] },
  lean: { ms: 900, pose: 'comfort', frames: [[0, B(0)], [0.35, B(2, 1.02, 0.98, -3)], [0.7, B(0, 1, 1, 1.5)], [1, B(0)]] },
  ponder: { ms: 900, pose: 'think', frames: [[0, B(0)], [0.4, B(-3, 0.99, 1.02, 2)], [1, B(0)]] },
  step: { ms: 460, pose: null, frames: [[0, B(0)], [0.2, B(3, 1.05, 0.94)], [0.55, B(-20, 0.97, 1.05, 4)], [0.85, B(0, 1.06, 0.93)], [1, B(0)]] },
};

/** Mount Chai into `host` and get a controller. */
export function mountChai(host, opts = {}) {
  host.innerHTML = chaiMarkup(opts);
  const svg = host.querySelector('svg.chai');
  const all = svg.querySelector('.c-all');
  let restTimer = 0;
  const api = {
    el: svg,
    /** The light a mote flies from (the lantern). */
    lightEl: svg.querySelector('.c-lantern-hot'),
    get pose() { return svg.dataset.pose; },
    setPose(p) { clearTimeout(restTimer); svg.dataset.pose = p; return api; },
    /** Play an act; resolves when it ends. `then`: the pose to rest in afterwards. */
    act(name, { then = null, hold = 0 } = {}) {
      const a = ACTS[name];
      if (!a) return Promise.resolve();
      clearTimeout(restTimer);
      if (a.pose) svg.dataset.pose = a.pose;
      const settle = () => { if (then) restTimer = setTimeout(() => { svg.dataset.pose = then; }, hold); };
      if (reduced() || !all.animate) { settle(); return Promise.resolve(); }
      const kf = a.frames.map(([offset, transform]) => ({ offset, transform, easing: 'cubic-bezier(.3,.7,.4,1)' }));
      const anim = all.animate(kf, { duration: a.ms });
      return anim.finished.then(settle, settle);
    },
  };
  return api;
}
