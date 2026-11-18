// Badge art: 12 medals drawn in code. Flat metal with a solid lip, an enamel field, one glyph.
// Colours are --bdg-* tokens (the same in light and dark, like a real enamel pin).

const C = { x: 60, y: 58 };
const poly = (n, r, rot = -90) => Array.from({ length: n }, (_, k) => {
  const a = ((rot + (360 / n) * k) * Math.PI) / 180;
  return `${(C.x + r * Math.cos(a)).toFixed(1)} ${(C.y + r * Math.sin(a)).toFixed(1)}`;
}).join('L');
const burst = (n, r1, r2) => Array.from({ length: n * 2 }, (_, k) => {
  const a = ((-90 + (180 / n) * k) * Math.PI) / 180, r = k % 2 ? r2 : r1;
  return `${(C.x + r * Math.cos(a)).toFixed(1)} ${(C.y + r * Math.sin(a)).toFixed(1)}`;
}).join('L');

// outer shape, and the same shape smaller for the enamel field
const SHAPES = {
  circle: { out: '<circle cx="60" cy="58" r="47"/>', inn: '<circle cx="60" cy="58" r="37"/>' },
  hex: { out: `<path d="M${poly(6, 47)}Z" stroke-width="9" stroke-linejoin="round"/>`, inn: `<path d="M${poly(6, 37)}Z" stroke-width="7" stroke-linejoin="round"/>`, stroke: true },
  oct: { out: `<path d="M${poly(8, 47, -67.5)}Z" stroke-width="9" stroke-linejoin="round"/>`, inn: `<path d="M${poly(8, 37, -67.5)}Z" stroke-width="7" stroke-linejoin="round"/>`, stroke: true },
  burst: { out: `<path d="M${burst(12, 51, 43)}Z" stroke-width="6" stroke-linejoin="round"/>`, inn: '<circle cx="60" cy="58" r="35"/>', stroke: true },
  shield: { out: '<path d="M60 9L104 22V58C104 86 84 100 60 108 36 100 16 86 16 58V22Z" stroke-width="6" stroke-linejoin="round"/>', inn: '<path d="M60 22L93 31V58C93 78 78 89 60 95 42 89 27 78 27 58V31Z" stroke-width="4" stroke-linejoin="round"/>', stroke: true },
};
const paint = (markup, fill, stroke) => markup.replace('/>', ` fill="${fill}"${stroke ? ` stroke="${fill}"` : ''}/>`);

const lanternGlyph = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">
  <circle cx="0" cy="-17" r="4" fill="none" stroke="var(--bdg-cream)" stroke-width="2.600"/>
  <path d="M-8-12h16l4 6h-24z" fill="var(--bdg-cream)"/>
  <rect x="-10" y="-6" width="20" height="20" rx="5" fill="var(--bdg-gold)"/>
  <ellipse cx="0" cy="5" rx="4" ry="6" fill="var(--bdg-gold-hi)"/>
  <rect x="-12" y="13" width="24" height="5" rx="2.500" fill="var(--bdg-cream)"/></g>`;
const flameGlyph = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">
  <path d="M0-26C3-12 18-6 16 10 15 22 8 28 0 28-8 28-15 22-16 10-17 2-11-3-8-9-7-3-5 0-2 1-5-8-3-17 0-26Z" fill="var(--pr-flame-out)"/>
  <path d="M0-6C2 2 10 5 9 15 8 23 4 27 0 27-5 27-9 23-9 16-9 11-6 8-5 5-4 9-2 10-1 11-2 4-1-1 0-6Z" fill="var(--pr-flame-mid)"/>
  <path d="M0 10C1 14 5 16 4 21 4 25 2 27 0 27-3 27-5 25-5 22-5 18-1 15 0 10Z" fill="var(--pr-flame-core)"/></g>`;
const num = (t, x, y, size, fill = 'var(--bdg-cream)') => `<text x="${x}" y="${y}" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="${size}" fill="${fill}">${t}</text>`;
const dotRing = (n, r, rr, fill) => Array.from({ length: n }, (_, k) => { const a = ((-90 + (360 / n) * k) * Math.PI) / 180; return `<circle cx="${(60 + r * Math.cos(a)).toFixed(1)}" cy="${(58 + r * Math.sin(a)).toFixed(1)}" r="${rr}" fill="${fill}"/>`; }).join('');

const DEFS = {
  'first-lamp': { shape: 'circle', metal: 'bronze', field: '--bdg-night', ribbon: ['--bdg-coral', '--bdg-coral-lo'],
    glyph: () => `<circle cx="60" cy="60" r="24" fill="var(--bdg-night-hi)"/>${lanternGlyph(60, 60, 1.150)}` },
  'five-row': { shape: 'oct', metal: 'silver', field: '--bdg-violet', ribbon: ['--bdg-gold', '--bdg-gold-lo'],
    glyph: () => `<path d="M33 72Q60 34 87 72" fill="none" stroke="var(--bdg-violet-lo)" stroke-width="5" stroke-linecap="round"/>
      ${[[33, 72], [43, 58], [60, 51], [77, 58], [87, 72]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6.500" fill="var(--bdg-gold)" stroke="var(--bdg-cream)" stroke-width="2.400"/>`).join('')}
      ${num('5', 60, 86, 22)}` },
  'all-lit': { shape: 'hex', metal: 'gold', field: '--bdg-night', ribbon: ['--bdg-rose', '--bdg-rose-lo'],
    glyph: () => `${dotRing(6, 23, 6, 'var(--bdg-gold)')}${dotRing(6, 23, 2.600, 'var(--bdg-gold-hi)')}
      <path d="M60 44l4 9.600 10.400 1-7.900 6.800 2.400 10.200L60 66.200l-8.900 5.400 2.400-10.200-7.900-6.800 10.400-1z" fill="var(--bdg-cream)"/>` },
  'bright-again': { shape: 'oct', metal: 'silver', field: '--bdg-teal', ribbon: ['--bdg-sky', '--bdg-ribbon-lo'],
    glyph: () => `<path d="M82 52A24 24 0 1 0 84 66" fill="none" stroke="var(--bdg-cream)" stroke-width="5.500" stroke-linecap="round"/>
      <path d="M72 50l12 3 3-12" fill="none" stroke="var(--bdg-cream)" stroke-width="5.500" stroke-linecap="round" stroke-linejoin="round"/>
      ${flameGlyph(59, 61, .560)}` },
  'learned-it': { shape: 'oct', metal: 'bronze', field: '--bdg-green', ribbon: ['--bdg-gold', '--bdg-gold-lo'],
    glyph: () => `<path d="M60 84V56" stroke="var(--bdg-cream)" stroke-width="5.500" stroke-linecap="round"/>
      <path d="M60 62C46 62 38 52 38 40 52 40 60 50 60 62Z" fill="var(--bdg-cream)"/>
      <path d="M60 56C60 44 68 35 82 35 82 48 73 56 60 56Z" fill="var(--bdg-gold-hi)"/>
      <path d="M44 84h32" stroke="var(--bdg-green-lo)" stroke-width="6" stroke-linecap="round"/>` },
  'welcome-back': { shape: 'shield', metal: 'bronze', field: '--bdg-sky', ribbon: ['--bdg-teal', '--bdg-teal-lo'],
    glyph: () => `<path d="M60 34L84 76H36Z" fill="var(--bdg-coral)" stroke="var(--bdg-coral)" stroke-width="4" stroke-linejoin="round"/>
      <path d="M60 34L84 76H68Z" fill="var(--bdg-coral-lo)"/><path d="M60 50L69 76H51Z" fill="var(--bdg-ink)"/>
      <circle cx="60" cy="66" r="4" fill="var(--bdg-gold)"/>
      <g fill="var(--bdg-cream)"><ellipse cx="38" cy="86" rx="3.400" ry="2.600"/><ellipse cx="49" cy="90" rx="3.400" ry="2.600"/><ellipse cx="61" cy="88" rx="3.400" ry="2.600"/></g>` },
  'steady-week': { shape: 'hex', metal: 'silver', field: '--bdg-coral', ribbon: ['--bdg-violet', '--bdg-violet-lo'],
    glyph: () => `<rect x="33" y="40" width="54" height="40" rx="8" fill="var(--bdg-cream)"/><rect x="33" y="40" width="54" height="12" rx="6" fill="var(--bdg-ink)"/>
      <path d="M45 36v9M75 36v9" stroke="var(--bdg-silver-hi)" stroke-width="4" stroke-linecap="round"/>
      ${[0, 1, 2, 3, 4, 5, 6].map((k) => `<circle cx="${40 + (k % 4) * 13.300 + (k > 3 ? 6.600 : 0)}" cy="${k > 3 ? 72 : 61}" r="4.200" fill="var(${k < 5 ? '--pr-flame-out' : '--bdg-silver'})"/>`).join('')}` },
  'seven-fires': { shape: 'burst', metal: 'gold', field: '--bdg-night', ribbon: ['--bdg-coral', '--bdg-coral-lo'],
    glyph: () => `${flameGlyph(60, 54, 1.050)}${num('7', 60, 74, 26, 'var(--bdg-ink)')}` },
  'thirty-fires': { shape: 'burst', metal: 'gold', field: '--bdg-violet', ribbon: ['--bdg-night', '--bdg-night-hi'],
    glyph: () => `<path d="M76 30A30 30 0 1 0 90 62 24 24 0 0 1 76 30Z" fill="var(--bdg-gold-hi)" opacity=".9"/>${flameGlyph(56, 56, .960)}${num('30', 56, 75, 19, 'var(--bdg-ink)')}` },
  'hundred-lamps': { shape: 'circle', metal: 'gold', field: '--bdg-teal', ribbon: ['--bdg-gold', '--bdg-gold-lo'],
    glyph: () => `${dotRing(12, 29, 3.200, 'var(--bdg-gold-hi)')}${num('100', 60, 67, 25)}` },
  'chapter-keeper': { shape: 'shield', metal: 'gold', field: '--bdg-rose', ribbon: ['--bdg-night', '--bdg-night-hi'],
    glyph: () => `<path d="M60 58C52 52 42 51 34 54V82C42 79 52 80 60 86 68 80 78 79 86 82V54C78 51 68 52 60 58Z" fill="var(--bdg-cream)"/>
      <path d="M60 58V86" stroke="var(--bdg-rose-lo)" stroke-width="3"/><path d="M40 62q8-2 14 2M40 70q8-2 14 2M66 64q6-4 14-2M66 72q6-4 14-2" fill="none" stroke="var(--bdg-rose-lo)" stroke-width="2.400" stroke-linecap="round" opacity=".7"/>
      <path d="M60 28l3.400 7.600 8.200.800-6.200 5.400 1.900 8L60 45.600l-7.300 4.200 1.900-8-6.200-5.400 8.200-.800z" fill="var(--bdg-gold-hi)"/>` },
  'fog-walker': { shape: 'oct', metal: 'silver', field: '--bdg-night', ribbon: ['--bdg-teal', '--bdg-teal-lo'],
    glyph: () => `<circle cx="60" cy="50" r="19" fill="var(--bdg-night-hi)"/>${lanternGlyph(60, 52, .800)}
      <g stroke="var(--bdg-silver-hi)" stroke-width="6.500" stroke-linecap="round"><path d="M32 70h42"/><path d="M46 81h42"/><path d="M36 92h30" opacity=".7"/></g>` },
};
export const BADGE_ORDER = Object.keys(DEFS);

/** One medal. Locked = the same silhouette in quiet greys with a lock. */
export function badgeMarkup(id, { locked = false } = {}) {
  const D = DEFS[id];
  if (!D) return '';
  const S = SHAPES[D.shape];
  const m = (part) => (locked ? `var(--pr-locked${part === '' ? '' : '-lo'})` : `var(--bdg-${D.metal}${part})`);
  const ribbon = locked ? ['--pr-locked', '--pr-locked-lo'] : D.ribbon;
  const tail = (x, flip) => `<g transform="translate(${x} 92)${flip ? ' scale(-1 1)' : ''}"><path d="M-10 0h20v40l-10-9-10 9z" fill="var(${ribbon[0]})"/><path d="M4 0h6v40l-6-5.400z" fill="var(${ribbon[1]})"/></g>`;
  return `<svg class="badge-art${locked ? ' is-locked' : ''}" viewBox="0 0 120 136" aria-hidden="true">
    ${tail(44, false)}${tail(76, true)}
    <g transform="translate(0 5)">${paint(S.out, m('-lo'), S.stroke)}</g>
    ${paint(S.out, m(''), S.stroke)}
    ${locked ? '' : `<path d="M24 46A38 38 0 0 1 50 18" fill="none" stroke="var(--bdg-${D.metal}-hi)" stroke-width="5" stroke-linecap="round"/>`}
    ${paint(S.inn, locked ? 'var(--pr-locked-lo)' : `var(${D.field})`, S.stroke)}
    ${locked
      ? '<g transform="translate(60 59)" fill="var(--pr-locked)"><rect x="-13" y="-4" width="26" height="20" rx="5"/><path d="M-8-4v-5a8 8 0 0 1 16 0v5" fill="none" stroke="var(--pr-locked)" stroke-width="5" stroke-linecap="round"/></g>'
      : D.glyph()}
  </svg>`;
}
