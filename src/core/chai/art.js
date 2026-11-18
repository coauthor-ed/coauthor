// Scene art for the Lamp Trail, drawn in code. Every colour is a token (css/tokens.css).
// Shapes follow the Quill look card: chunky, flat fill, one shade, one highlight.

let seq = 0;
const uid = (p) => `${p}${++seq}`;

/* ---------- small icons (currentColor) ---------- */
const I = {
  right: '<path d="M5 12h13M12 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  left: '<path d="M19 12H6M12 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  close: '<path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  dot: '<circle cx="12" cy="12" r="4" fill="currentColor"/>',
  flame: '<path d="M12 2.5c1 4.2 6 6 6 11.2a6 6 0 0 1-12 0c0-2.3 1.2-3.8 2.4-5 .3 1.6 1 2.5 1.9 2.9C10 8.200 10.800 5.400 12 2.500z" fill="currentColor"/>',
  lock: '<rect x="5" y="10.500" width="14" height="10" rx="3" fill="currentColor"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>',
  home: '<path d="M4 11.500L12 4.500l8 7M6.500 10v9.500h11V10" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/>',
  map: '<path d="M4 6.500l5-2 6 2 5-2v13l-5 2-6-2-5 2zM9 4.500v13M15 6.500v13" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linejoin="round"/>',
  medal: '<circle cx="12" cy="14.500" r="5.500" fill="none" stroke="currentColor" stroke-width="2.400"/><path d="M8.500 3.500l2.500 6M15.500 3.500l-2.500 6" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>',
  sun: '<circle cx="12" cy="12" r="4.200" fill="currentColor"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300L7 7M17 17l1.700 1.700M18.700 5.300L17 7M7 17l-1.700 1.700" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>',
  moon: '<path d="M19 14.500A8 8 0 0 1 9.500 5a7.500 7.500 0 1 0 9.500 9.500z" fill="currentColor"/>',
  menu: '<path d="M5 7h14M5 12h14M5 17h14" stroke="currentColor" stroke-width="2.600" stroke-linecap="round"/>',
  back: '<path d="M10 6l-6 6 6 6M5 12h9a5 5 0 0 1 5 5" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/>',
  del: '<path d="M9 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9l-6-6zM12 10l4 4M16 10l-4 4" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>',
  star: '<path d="M12 3l2.600 5.600 6 .700-4.500 4.100 1.300 6L12 16.400 6.600 19.400l1.300-6L3.400 9.300l6-.700z" fill="currentColor"/>',
  clock: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.400"/><path d="M12 7.500V12l3 2" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>',
  lamp: '<path d="M9 5.500h6l1.500 2.500h-9zM8 8h8v9a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2z" fill="currentColor"/><circle cx="12" cy="3.500" r="1.800" fill="none" stroke="currentColor" stroke-width="1.600"/>',
  reset: '<path d="M5 12a7 7 0 1 0 2.300-5.200M5 4.500v3.500h3.500" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/>',
  book: '<path d="M4 6.500C6.500 5 9.500 5 12 6.500 14.500 5 17.500 5 20 6.500v11.500c-2.500-1.500-5.500-1.500-8 0-2.500-1.500-5.500-1.500-8 0zM12 6.500V18" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linejoin="round"/>',
  paw: '<ellipse cx="12" cy="15.500" rx="4.800" ry="4" fill="currentColor"/><circle cx="6.500" cy="10.500" r="2" fill="currentColor"/><circle cx="10" cy="7.500" r="2" fill="currentColor"/><circle cx="14" cy="7.500" r="2" fill="currentColor"/><circle cx="17.500" cy="10.500" r="2" fill="currentColor"/>',
};
export const icon = (name, size = 20) => `<svg class="ico" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${I[name] || ''}</svg>`;

/* ---------- a trail lamp. State is set on the wrapper: data-state="off|now|lit|wait|half" ---------- */
export function lampMarkup({ state = 'off', label = '' } = {}) {
  return `<span class="lamp" data-state="${state}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>
  <span class="lamp-glow"></span>
  <svg viewBox="0 0 40 78" overflow="visible">
    <ellipse cx="20" cy="75" rx="11" ry="3" fill="var(--chai-shadow)"/>
    <rect x="17.500" y="34" width="5" height="40" rx="2.500" fill="var(--pr-post)"/>
    <rect x="18.500" y="36" width="1.800" height="34" rx=".9" fill="var(--pr-post-hi)" opacity=".7"/>
    <rect x="12" y="70" width="16" height="5" rx="2.500" fill="var(--pr-post)"/>
    <path d="M9 12h22l4 6H5z" fill="var(--pr-post)"/>
    <circle cx="20" cy="8" r="3.400" fill="var(--pr-post)"/>
    <rect class="lamp-glass" x="8" y="18" width="24" height="18" rx="5"/>
    <ellipse class="lamp-hot" cx="20" cy="28" rx="4.400" ry="6"/>
    <circle class="lamp-ember" cx="20" cy="30" r="3"/>
    <path d="M8 22v10M32 22v10" stroke="var(--pr-post)" stroke-width="2.600" stroke-linecap="round"/>
    <rect x="6" y="34" width="28" height="4.500" rx="2.200" fill="var(--pr-post)"/>
  </svg>
</span>`;
}

/* ---------- campfire. tier 0 = warm embers, 1-3 = a bigger fire ---------- */
export function fireMarkup({ tier = 2 } = {}) {
  return `<span class="fire" data-tier="${tier}" aria-hidden="true">
  <span class="fire-glow"></span>
  <svg viewBox="0 0 120 130" overflow="visible">
    <ellipse cx="60" cy="118" rx="46" ry="7" fill="var(--chai-shadow)"/>
    <g class="fire-flames">
      <path class="f-out" d="M60 8C66 32 96 44 92 78 90 100 76 112 60 112 44 112 30 100 28 78 26 60 38 50 44 38 46 50 50 56 55 58 50 40 54 24 60 8Z" fill="var(--pr-flame-out)"/>
      <path class="f-mid" d="M61 40C64 56 82 62 79 84 78 100 70 108 60 108 50 108 41 100 41 86 41 76 47 70 50 64 52 72 55 75 58 76 56 62 58 50 61 40Z" fill="var(--pr-flame-mid)"/>
      <path class="f-core" d="M60 72C62 80 70 84 69 94 68 102 64 106 60 106 55 106 51 102 51 96 51 88 57 82 60 72Z" fill="var(--pr-flame-core)"/>
    </g>
    <g class="fire-embers" fill="var(--pr-ember)"><circle cx="46" cy="100" r="3"/><circle cx="60" cy="104" r="3.600"/><circle cx="74" cy="100" r="3"/></g>
    <g>
      <rect x="18" y="100" width="84" height="15" rx="7.500" transform="rotate(-9 60 108)" fill="var(--pr-log-lo)"/>
      <rect x="18" y="100" width="84" height="15" rx="7.500" transform="rotate(9 60 108)" fill="var(--pr-log)"/>
      <ellipse cx="100.500" cy="113.900" rx="4.600" ry="6.400" transform="rotate(9 100.500 113.900)" fill="var(--pr-log-ring)"/>
      <path d="M30 104l44 7" stroke="var(--pr-log-ring)" stroke-width="2" stroke-linecap="round" opacity=".5"/>
    </g>
    <g class="fire-sparks" fill="var(--pr-flame-mid)"><circle cx="40" cy="40" r="2.400"/><circle cx="84" cy="30" r="2"/><circle cx="72" cy="12" r="1.800"/></g>
  </svg>
</span>`;
}

/* ---------- tea flask: the streak-saver ---------- */
export function flaskMarkup({ empty = false } = {}) {
  const c = (tok) => (empty ? 'var(--pr-locked)' : `var(${tok})`);
  const d = (tok) => (empty ? 'var(--pr-locked-lo)' : `var(${tok})`);
  return `<svg class="flask" viewBox="0 0 48 64" aria-hidden="true">
    <rect x="15" y="3" width="18" height="11" rx="4" fill="${d('--bdg-coral-lo')}"/>
    <rect x="12" y="10" width="24" height="8" rx="3" fill="${c('--bdg-silver')}"/>
    <rect x="9" y="17" width="30" height="44" rx="9" fill="${c('--bdg-teal')}"/>
    <path d="M30 17h1a8 8 0 0 1 8 8v28a8 8 0 0 1-8 8h-1a8 8 0 0 0 4-8V25a8 8 0 0 0-4-8z" fill="${d('--bdg-teal-lo')}"/>
    <rect x="9" y="30" width="30" height="13" fill="${c('--bdg-cream')}"/>
    <path d="M34 30h5v13h-5z" fill="${d('--chai-cream-lo')}"/>
    <rect x="14" y="21" width="4" height="7" rx="2" fill="${c('--bdg-white')}" opacity=".5"/>
    ${empty ? '' : '<path d="M24 32.500c.800 1.800 3.200 2.600 3.200 5a3.200 3.200 0 0 1-6.400 0c0-2.400 2.400-3.200 3.200-5z" fill="var(--pr-flame-out)"/>'}
  </svg>`;
}

/* ---------- the mountain backdrop. The sky itself is CSS on the host (.sky). ---------- */
export function landscapeMarkup({ pines = true, variant = 'wide', sunX = 640 } = {}) {
  const stars = [[60, 40], [130, 90], [210, 30], [300, 70], [380, 24], [450, 96], [530, 46], [700, 30], [760, 84], [90, 150], [260, 130], [480, 150], [740, 150], [170, 60], [590, 110]]
    .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 === 0 ? 2.200 : 1.400}"/>`).join('');
  const pine = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-3" y="-8" width="6" height="12" rx="2" fill="var(--pr-wood-lo)"/><path d="M0-62l17 26h-9l14 20H-22l14-20h-9z" fill="var(--pr-pine)"/><path d="M0-62l17 26h-9l14 20H0z" fill="var(--pr-pine-lo)"/></g>`;
  const trees = pines ? [[40, 366, 1.050], [86, 372, .800], [128, 362, 1.200], [676, 364, 1.150], [722, 372, .850], [764, 360, 1.250], [596, 372, .700]].map((t) => pine(...t)).join('') : '';
  return `<svg class="landscape" data-variant="${variant}" viewBox="0 0 800 400" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <g class="ls-stars" fill="var(--pr-star)">${stars}</g>
    <circle cx="${sunX}" cy="92" r="66" fill="var(--pr-sun-halo)"/>
    <circle cx="${sunX}" cy="92" r="34" fill="var(--pr-sun)"/>
    <g class="ls-clouds">
      <path d="M96 120a20 20 0 0 1 38-8 26 26 0 0 1 48 6 18 18 0 0 1 6 35H104a17 17 0 0 1-8-33z" fill="var(--pr-cloud)"/>
      <path d="M470 70a15 15 0 0 1 29-6 20 20 0 0 1 37 5 14 14 0 0 1 4 27h-66a13 13 0 0 1-4-26z" fill="var(--pr-cloud)" opacity=".9"/>
    </g>
    <path d="M-20 400L150 150 240 250 330 110 470 290 560 190 700 330 820 250V400Z" fill="var(--pr-peak-far)"/>
    <path d="M330 110L372 164 348 158 334 176 318 156 296 166ZM150 150L184 188 162 184 150 198 136 182 118 196ZM560 190L590 220 568 216 558 230 544 214 528 226Z" fill="var(--pr-snow)"/>
    <path d="M330 110L372 164 348 158 334 176ZM150 150L184 188 162 184 150 198ZM560 190L590 220 568 216 558 230Z" fill="var(--pr-snow-lo)" opacity=".8"/>
    <path d="M-20 400L90 290 200 350 420 200 560 330 660 260 820 370V400Z" fill="var(--pr-peak-mid)"/>
    <path d="M420 200L470 247 440 242 424 262 404 240 376 250Z" fill="var(--pr-snow)"/>
    <path d="M420 200L470 247 440 242 424 262Z" fill="var(--pr-snow-lo)" opacity=".8"/>
    <path d="M-20 400V340Q120 296 280 336T600 330 820 318V400Z" fill="var(--pr-hill-far)"/>
    <path d="M-20 400V372Q160 330 360 366T820 352V400Z" fill="var(--pr-hill)"/>
    ${trees}
  </svg>`;
}

/* ---------- camp pieces used on the map and cards ---------- */
export const tentMarkup = (alt = false) => `<svg class="tent" viewBox="0 0 80 60" aria-hidden="true">
  <path d="M40 6L74 54H6Z" fill="var(${alt ? '--pr-tent-2' : '--pr-tent'})" stroke="var(${alt ? '--pr-tent-2' : '--pr-tent'})" stroke-width="5" stroke-linejoin="round"/>
  <path d="M40 6L74 54H50Z" fill="var(${alt ? '--pr-tent-2-lo' : '--pr-tent-lo'})"/>
  <path d="M40 24L52 54H28Z" fill="var(--chai-dark)"/>
  <path d="M40 6V-6" stroke="var(--pr-wood)" stroke-width="3" stroke-linecap="round"/>
  <path d="M40-6l14 5-14 5z" fill="var(--pr-flag)"/>
</svg>`;

export const stationMarkup = () => `<svg class="station" viewBox="0 0 110 90" aria-hidden="true">
  <rect x="22" y="48" width="66" height="38" rx="5" fill="var(--bdg-cream)"/>
  <path d="M70 48h18v38H70z" fill="var(--chai-cream-lo)"/>
  <path d="M20 50a35 35 0 0 1 70 0z" fill="var(--pr-tent-2)"/>
  <path d="M55 15a35 35 0 0 1 35 35H66a35 35 0 0 0-11-35z" fill="var(--pr-tent-2-lo)"/>
  <path d="M50 16h10v34H50z" fill="var(--bdg-night)"/>
  <path d="M55 30l30-22 7 9-31 20z" fill="var(--bdg-silver)" stroke="var(--bdg-silver-lo)" stroke-width="2" stroke-linejoin="round"/>
  <rect x="46" y="62" width="18" height="24" rx="3" fill="var(--pr-wood)"/>
  <rect x="28" y="58" width="11" height="11" rx="2.500" fill="var(--pr-lamp-lit)"/><rect x="72" y="58" width="11" height="11" rx="2.500" fill="var(--pr-lamp-lit)"/>
</svg>`;

export const bridgeMarkup = () => `<svg class="bridge" viewBox="0 0 120 50" aria-hidden="true">
  <path d="M6 14Q60 36 114 14" fill="none" stroke="var(--pr-wood-lo)" stroke-width="3" stroke-linecap="round"/>
  <path d="M6 26Q60 48 114 26" fill="none" stroke="var(--pr-wood)" stroke-width="9" stroke-linecap="round"/>
  <path d="M22 19v11M40 24v11M60 26v11M80 24v11M98 19v11" stroke="var(--pr-wood-lo)" stroke-width="2.600" stroke-linecap="round"/>
  <rect x="1" y="6" width="7" height="30" rx="3" fill="var(--pr-wood-lo)"/><rect x="112" y="6" width="7" height="30" rx="3" fill="var(--pr-wood-lo)"/>
</svg>`;

/* ---------- twinkles: small four-point stars that glow in place (not a burst) ---------- */
export const twinklesMarkup = (pts) => `<span class="twinkles" aria-hidden="true">${pts.map(([x, y, s, d]) => `<i style="left:${x}%;top:${y}%;--s:${s};--d:${d}s"></i>`).join('')}</span>`;

export { uid };
