// The trail map and the story: where the learner is, what Chai says, and the way into today's walk.
import * as store from '../store.js';
import { STRETCHES, STOPS_PER_STRETCH, FOG_WALK, NEW_TRAIL, nextTrailName, s, sn } from '../story.js';
import { jugnuMarkup } from '../../../../core/chai/jugnu.js';
import { chaiMarkup } from '../../../../core/chai/chai.js';
import { quillMarkup } from '../../../../core/chai/quillStill.js';
import { icon, tentMarkup, stationMarkup, bridgeMarkup } from '../../../../core/chai/art.js';
import { topbar, esc, openSheet, $, $$, go } from '../ui.js';
import { fillJar, jarChipMarkup } from './home.js';

const W = 390, H = 1560, LAST = STRETCHES.length * STOPS_PER_STRETCH;
const stopXY = (k) => ({ x: 195 + 104 * Math.sin(k * 0.95 + 0.3), y: 1470 - k * 52 });
const PTS = Array.from({ length: LAST + 1 }, (_, k) => stopXY(k));

/** Smooth path through the stops from index a to b (Catmull-Rom as cubic Beziers). */
function trailPath(a, b) {
  if (b <= a) return '';
  let d = `M${PTS[a].x.toFixed(1)} ${PTS[a].y.toFixed(1)}`;
  for (let i = a; i < b; i++) {
    const p0 = PTS[Math.max(0, i - 1)], p1 = PTS[i], p2 = PTS[i + 1], p3 = PTS[Math.min(LAST, i + 2)];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 }, c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += `C${c1.x.toFixed(1)} ${c1.y.toFixed(1)} ${c2.x.toFixed(1)} ${c2.y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}
const pathXAt = (y) => { const k = (1470 - y) / 52; return 195 + 104 * Math.sin(k * 0.95 + 0.3); };
const pine = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-3" y="-8" width="6" height="12" rx="2" fill="var(--pr-wood-lo)"/><path d="M0-62l17 26h-9l14 20H-22l14-20h-9z" fill="var(--pr-pine)"/><path d="M0-62l17 26h-9l14 20H0z" fill="var(--pr-pine-lo)"/></g>`;
const wave = (y, amp = 10) => `M-10 ${y}Q50 ${y - amp} 110 ${y}T230 ${y}T350 ${y}T470 ${y}V${H + 10}H-10Z`;

function mapArt(walked) {
  // scenery that keeps clear of the path
  const clear = (x, y, gap = 46) => Math.abs(x - pathXAt(y)) > gap;
  const pines = [];
  let ps = 7; const prnd = () => { ps = (ps * 1103515245 + 12345) % 2147483648; return ps / 2147483648; };
  for (let i = 0; i < 44; i++) {
    const x = 14 + prnd() * 364, y = 1262 + prnd() * 290;
    if (clear(x, y - 20, 50)) pines.push([x, y, 0.62 + ((i * 7) % 5) * 0.09]);
  }
  pines.sort((a, b) => a[1] - b[1]);
  const riverPines = [[30, 1190, .6], [356, 1150, .7], [330, 1070, .55], [50, 1090, .6]].filter(([x, y]) => clear(x, y - 20, 50));
  const flowers = [];
  let seed = 94; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 34; i++) { const x = 14 + rnd() * 362, y = 722 + rnd() * 214; if (clear(x, y, 30)) flowers.push([x, y, i % 3]); }
  const rocks = [[40, 640], [340, 600], [70, 520], [330, 480], [300, 660], [96, 590]].filter(([x, y]) => clear(x, y, 40));
  const snow = [[60, 470, 46, 12], [320, 540, 52, 13], [80, 610, 40, 10], [300, 450, 40, 10], [190, 660, 44, 9]].filter(([x, y]) => clear(x, y, 60));
  const stars = Array.from({ length: 26 }, (_, i) => `<circle cx="${12 + ((i * 89) % 366)}" cy="${10 + ((i * 47) % 300)}" r="${i % 4 === 0 ? 2 : 1.300}"/>`).join('');
  const bridgeMid = { x: (PTS[9].x + PTS[10].x) / 2, y: (PTS[9].y + PTS[10].y) / 2 };

  return `<svg class="map-art" viewBox="0 0 ${W} ${H}" aria-hidden="true">
    <g class="ls-stars" fill="var(--pr-star)">${stars}</g>
    <circle cx="318" cy="84" r="52" fill="var(--pr-sun-halo)"/><circle cx="318" cy="84" r="26" fill="var(--pr-sun)"/>
    <path d="M-10 470L40 372 86 420 150 330 212 404 290 316 352 396 400 350V480H-10Z" fill="var(--pr-peak-far)"/>
    <path d="M-10 480L64 340 118 262 195 128 264 244 330 338 400 440V480Z" fill="var(--pr-peak-near)"/>
    <path d="M195 128L264 244 330 338 302 330 280 352 254 322 226 344 196 312 168 342 142 316 112 336 92 300 118 262Z" fill="var(--pr-snow)"/>
    <path d="M195 128L264 244 330 338 302 330 280 352 254 322 226 344 204 320Z" fill="var(--pr-snow-lo)" opacity=".75"/>
    <g class="ls-clouds"><path d="M22 250a14 14 0 0 1 27-6 19 19 0 0 1 35 4 13 13 0 0 1 4 26H28a12 12 0 0 1-6-24z" fill="var(--pr-cloud)"/></g>

    <path d="${wave(438, 12)}" fill="var(--pr-rock)"/>
    <path d="M-10 438Q50 426 110 438T230 438T350 438T470 438" fill="none" stroke="var(--pr-snow)" stroke-width="7" stroke-linecap="round" opacity=".85"/>
    ${snow.map(([x, y, rx, ry]) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="var(--pr-snow)"/><ellipse cx="${x + 6}" cy="${y + 3}" rx="${rx * 0.7}" ry="${ry * 0.5}" fill="var(--pr-snow-lo)" opacity=".7"/>`).join('')}
    ${rocks.map(([x, y]) => `<path d="M${x - 16} ${y + 8}L${x - 8} ${y - 8} ${x + 6} ${y - 12} ${x + 16} ${y + 8}Z" fill="var(--pr-rock-lo)" stroke="var(--pr-rock-lo)" stroke-width="4" stroke-linejoin="round"/><path d="M${x - 8} ${y - 8}L${x + 6} ${y - 12} ${x + 2} ${y - 2}Z" fill="var(--pr-snow)" opacity=".8"/>`).join('')}

    <path d="${wave(700, 9)}" fill="var(--pr-hill-far)"/>
    ${flowers.map(([x, y, c]) => `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})"><path d="M0 2v7" stroke="var(--pr-pine)" stroke-width="1.800" stroke-linecap="round"/><circle r="3.400" fill="var(${['--pr-lamp-lit', '--pr-flag', '--pr-snow'][c]})"/><circle r="1.200" fill="var(--pr-wood)"/></g>`).join('')}
    <g class="ls-clouds">
      <path d="M-6 742a17 17 0 0 1 33-7 23 23 0 0 1 42 5 15 15 0 0 1 5 30H2a15 15 0 0 1-8-28z" fill="var(--pr-cloud)" opacity=".92"/>
      <path d="M286 842a17 17 0 0 1 33-7 23 23 0 0 1 42 5 15 15 0 0 1 5 30h-72a15 15 0 0 1-8-28z" fill="var(--pr-cloud)" opacity=".92"/>
      <path d="M250 700a12 12 0 0 1 23-5 16 16 0 0 1 30 4 11 11 0 0 1 3 21h-51a10 10 0 0 1-5-20z" fill="var(--pr-cloud-lo)" opacity=".9"/>
    </g>

    <path d="${wave(958, 10)}" fill="var(--pr-hill)"/>
    <path d="M-10 990Q70 960 150 986T300 978T400 962" fill="none" stroke="var(--pr-water)" stroke-width="40" stroke-linecap="round"/>
    <path d="M-10 982Q70 952 150 978T300 970T400 954" fill="none" stroke="var(--pr-water-hi)" stroke-width="5" stroke-linecap="round" stroke-dasharray="26 22" opacity=".8"/>
    ${riverPines.map((p) => pine(...p)).join('')}

    <path d="${wave(1236, 11)}" fill="var(--pr-hill-lo)"/>
    <path d="M-10 1236Q50 1225 110 1236T230 1236T350 1236T470 1236" fill="none" stroke="var(--pr-hill)" stroke-width="6" stroke-linecap="round"/>

    <path d="${trailPath(0, LAST)}" fill="none" stroke="var(--pr-trail-edge)" stroke-width="22" stroke-linecap="round" opacity=".55"/>
    <path d="${trailPath(0, LAST)}" fill="none" stroke="var(--pr-trail-ahead)" stroke-width="11" stroke-linecap="round" stroke-dasharray="1 17"/>
    ${walked > 0 ? `<path d="${trailPath(0, walked)}" fill="none" stroke="var(--pr-trail-edge)" stroke-width="22" stroke-linecap="round"/><path class="trail-walked" d="${trailPath(0, walked)}" fill="none" stroke="var(--pr-trail)" stroke-width="15" stroke-linecap="round"/>` : ''}
    <g transform="translate(${bridgeMid.x.toFixed(1)} ${bridgeMid.y.toFixed(1)}) rotate(${(Math.atan2(PTS[10].y - PTS[9].y, PTS[10].x - PTS[9].x) * 180 / Math.PI + 180).toFixed(1)})"><g transform="translate(-36 -18) scale(.6)">${bridgeMarkup().replace(/<svg[^>]*>|<\/svg>/g, '')}</g></g>
    ${pines.map((p) => pine(...p)).join('')}
  </svg>`;
}

/* The fog marker starts on its stop; placeFog() below moves it and its label to where they
   cover least: measured, like the Today flag (round 3: a computed offset still covered the
   River Bridge label, a stop and Chai). */
const fogPos = (k) => pct(PTS[k]);
/* The Today flag sits above its stop unless that covers something; then beside it.
   Measured, not computed: the canvas scales with the screen but the flag does not
   (stops 4, 9, 14, 19 and 24 sit just below a camp label). The fog label is placed
   first, then the flag keeps clear of it. */
const FLAG_SIDES = ['above', 'right', 'left'];
const FLAG_AVOID = '.camp-name, .camp-art svg, .zone, .fog b, .fog-jugnu, .map-chai svg, .stop:not([data-s="today"]), .map-quill';
const FOG_SIDES = ['below', 'above', 'right', 'left'];
const FOG_AVOID = '.camp-name, .camp-art svg, .zone, .map-chai svg, .stop, .map-quill';
// the cloud itself may lie over the trail and its stops (it is fog), never over Chai, a camp or Quill
const CLOUD_AVOID = '.camp-name, .camp-art svg, .zone, .map-chai svg, .map-quill';
const overlapCost = (rects, others, box, pad = 4) => rects.reduce((sum, r) => {
  const f = { left: r.left - pad, right: r.right + pad, top: r.top - pad, bottom: r.bottom + pad };
  const outside = Math.max(0, box.left - f.left) + Math.max(0, f.right - box.right);
  return sum + outside * 1000 + others.reduce((n, b) => {
    const ox = Math.min(f.right, b.right) - Math.max(f.left, b.left), oy = Math.min(f.bottom, b.bottom) - Math.max(f.top, b.top);
    return n + (ox > 0 && oy > 0 ? ox * oy : 0);
  }, 0);
}, 0);
const rectsOf = (root, sel, skip) => [...root.querySelectorAll(sel)].filter((e) => !skip.contains(e) && !e.contains(skip)).map((e) => e.getBoundingClientRect());
/** Put `el` on the side (data-side on `holder`) where `part` covers least; off the canvas costs most. */
function bestSide(root, canvas, { holder, part, sides, avoid }) {
  const box = canvas.getBoundingClientRect(), others = rectsOf(root, avoid, holder);
  const set = (side) => { if (side === sides[0]) delete holder.dataset.side; else holder.dataset.side = side; };
  const best = sides.map((side) => { set(side); return [side, overlapCost([part.getBoundingClientRect()], others, box)]; }).reduce((a, b) => (b[1] < a[1] ? b : a));
  set(best[0]);
}
/* The fog marker (cloud, label and Jugnu) moves a little off its stop when it would cover
   Chai, a camp or a stop label; its label then takes the clearest side. Nearer is better. */
const FOG_SHIFTS = [[0, 0], [-80, 0], [80, 0], [-80, -40], [80, -40], [-80, 40], [80, 40], [0, -64], [0, 64],
  [-120, 60], [120, 60], [-120, -60], [120, -60], [0, 110], [0, -110], [-60, 100], [60, 100]];
function placeFog(root, canvas, fog) {
  const box = canvas.getBoundingClientRect(), others = rectsOf(root, FOG_AVOID, fog), near = rectsOf(root, CLOUD_AVOID, fog);
  const marks = () => [fog.querySelector('b'), fog.querySelector('.fog-jugnu')].filter(Boolean).map((e) => e.getBoundingClientRect());
  let best = null;
  for (const [dx, dy] of FOG_SHIFTS) {
    fog.style.setProperty('--fog-dx', `${dx}px`); fog.style.setProperty('--fog-dy', `${dy}px`);
    for (const side of FOG_SIDES) {
      if (side === FOG_SIDES[0]) delete fog.dataset.side; else fog.dataset.side = side;
      const c = overlapCost(marks(), others, box) + overlapCost([fog.getBoundingClientRect()], near, box, 0) + Math.hypot(dx, dy) * 2;
      if (!best || c < best.c) best = { c, dx, dy, side };
    }
  }
  fog.style.setProperty('--fog-dx', `${best.dx}px`); fog.style.setProperty('--fog-dy', `${best.dy}px`);
  if (best.side === FOG_SIDES[0]) delete fog.dataset.side; else fog.dataset.side = best.side;
}
function placeLabels(root, canvas) {
  const place = () => {
    if (!canvas.isConnected) return false;
    const fog = root.querySelector('.fog');
    if (fog) placeFog(root, canvas, fog);
    const flag = root.querySelector('.today-flag');
    if (flag) bestSide(root, canvas, { holder: flag, part: flag, sides: FLAG_SIDES, avoid: FLAG_AVOID }); // the flag bobs 4px
    return true;
  };
  requestAnimationFrame(place);
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => { if (!place()) ro.disconnect(); });
    ro.observe(canvas);
  }
}
const pct = (p) => `left:${((p.x / W) * 100).toFixed(2)}%;top:${((p.y / H) * 100).toFixed(2)}%`;

export default function map(root) {
  const steps = store.stepsWalked(), place = store.placeOnTrail(steps), done = store.runDoneToday();
  // this trail's words (the first trail, or a later one after its summit story)
  const T = store.trail(steps), { BEATS, QUILL_NOTES } = T, TS = T.STRETCHES;
  const stopKicker = (k) => `${s('map.stopN', { k })}${k % STOPS_PER_STRETCH === 0 ? ` · ${TS[k / STOPS_PER_STRETCH - 1].camp}` : ''}`;
  const st = store.streak();
  const fogToday = store.isFogDay() && !store.weeklyDone();
  const fogStop = place.at + (done || fogToday ? 0 : 1) + store.daysToFogDay();
  const todayStop = done ? null : place.nextStop;

  const stops = PTS.map((p, k) => {
    if (k === 0) return `<span class="stop is-start" style="${pct(p)}" aria-hidden="true">${icon('paw', 16)}</span>`;
    const camp = k % STOPS_PER_STRETCH === 0;
    const state = k <= place.at ? 'done' : k === todayStop ? 'today' : 'ahead';
    const label = `${s('map.stopN', { k })}${camp ? ', ' + TS[k / STOPS_PER_STRETCH - 1].camp : ''}: ${s(`map.state.${state}`)}`;
    return `<button class="stop ${camp ? 'is-camp' : ''}" data-k="${k}" data-s="${state}" style="${pct(p)}" aria-label="${esc(label)}">${state === 'done' ? icon('lamp', camp ? 20 : 16) : state === 'today' ? icon('right', 16) : camp ? icon('flame', 16) : ''}</button>`;
  }).join('');

  const camps = TS.map((st, i) => {
    const k = (i + 1) * STOPS_PER_STRETCH, p = PTS[k], side = p.x < 195 ? 1 : -1;
    const art = i === 4 ? stationMarkup() : i === 1 ? tentMarkup(true) : i === 3 ? tentMarkup(true) : tentMarkup(false);
    return `<div class="camp ${k <= place.at ? 'is-reached' : ''} ${i === 4 ? 'is-station' : ''}" style="left:${(((p.x + side * (i === 4 ? 78 : 62)) / W) * 100).toFixed(2)}%;top:${((p.y / H) * 100).toFixed(2)}%">
      <span class="camp-art">${art}</span><span class="camp-name">${esc(st.camp)}</span></div>`;
  }).join('');
  const zones = TS.map((st, i) => {
    const y = PTS[i * STOPS_PER_STRETCH + 3].y, x = PTS[i * STOPS_PER_STRETCH + 3].x < 195 ? 76 : 24;
    return `<span class="zone ${place.at >= i * STOPS_PER_STRETCH ? '' : 'is-ahead'}" style="left:${x}%;top:${((y / H) * 100).toFixed(2)}%"><small>${esc(s('common.partK', { k: i + 1 }))}</small>${esc(st.name)}</span>`;
  }).join('');

  const here = PTS[place.at];
  const beat = place.beat;
  const lampsBtn = `<button class="chip" data-open="lamps">${icon('lamp', 16)} ${esc(s('map.yourLamps'))}</button>`;
  const storyBtn = `<button class="chip" data-open="story">${icon('book', 16)} ${esc(s('map.theStory'))}</button>`;
  const premise = T.premise.map((t) => `<p class="story-p">${esc(t)}</p>`).join('');
  const lastCamp = TS[TS.length - 1].camp;

  root.innerHTML = `<div class="screen map">
    ${topbar({ title: T.title, sub: `${s('common.partOf', { k: (done ? place.stretchIdx : place.nextStretchIdx) + 1, n: TS.length })} · ${(done ? place.stretch : place.nextStretch).name}` })}
    <div class="map-layout">
      <div class="map-scroll sky" tabindex="0" aria-label="${esc(s('map.label'))}">
        <div class="map-canvas">
          ${mapArt(place.at)}
          ${zones}${camps}${stops}
          <span class="map-quill" style="left:${(((PTS[LAST].x - 84) / W) * 100).toFixed(2)}%;top:${((PTS[LAST].y / H) * 100).toFixed(2)}%">${quillMarkup({ shadow: false })}</span>
          ${!place.finished && fogStop <= LAST && (fogToday || fogStop > place.at) ? `<button class="fog ${fogToday ? 'is-today' : ''}" data-open="fog" style="${fogPos(fogStop)}" aria-label="${esc(s(fogToday ? 'map.fogTodayLabel' : 'map.fogLaterLabel'))}"><i></i><i></i>${fogToday ? `<span class="fog-jugnu">${jugnuMarkup({ pose: 'light', shadow: false })}</span>` : ''}<b>${icon(fogToday ? 'right' : 'clock', 13)} ${esc(fogToday ? s('map.fogToday') : s('map.fogLater', { when: FOG_WALK.when }))}</b></button>` : ''}
          <span class="map-chai" style="${pct(here)}">${chaiMarkup({ pose: done ? 'proud' : 'idle', title: s('map.chaiHere') })}</span>
          ${todayStop ? `<span class="today-flag" style="${pct(PTS[todayStop])}">${esc(s('common.today'))}</span>` : ''}
          <div class="stop-tip bubble" hidden></div>
        </div>
      </div>

      <aside class="map-side">
        <section class="story panel">
          <div class="story-row">
            <span class="story-chai">${chaiMarkup({ pose: done ? 'cheer' : 'wave', shadow: false })}</span>
            <div class="bubble tail-left pop"><p class="kicker">${esc(place.atCamp ? place.stretch.camp : s('map.stopN', { k: place.at }))}</p>${esc(beat)}</div>
          </div>
          ${place.note ? `<button class="note-btn" data-open="note"><span class="note-q">${quillMarkup({ shadow: false })}</span><span><b>${esc(s('map.note'))}</b><small>${esc(s('map.tapToRead'))}</small></span>${icon('right', 18)}</button>` : ''}
          ${place.finished && !T.round ? `
            <p class="story-next"><b>${esc(s('map.reachedFirst'))}</b> ${esc(s('map.allLit'))}</p>
            <div class="story-cta"><a class="btn is-gold is-lg is-wide" href="#/practice/epilogue" data-go>${esc(s('map.seeSummit'))} ${icon('right')}</a></div>
            <p class="summit-p">${esc(s('map.afterStory', { name: NEW_TRAIL.name }))}</p>
          ` : place.finished ? `
            <p class="story-next"><b>${esc(s('map.reached', { camp: lastCamp }))}</b> ${esc(s('map.allLit'))}</p>
            <div class="story-cta"><a class="btn is-wide" href="#/practice/streak">${esc(s('map.seeFire'))} ${icon('right')}</a></div>
            <p class="summit-p">${esc(s('map.nextTrail', { name: nextTrailName(T.round) }))}</p>
          ` : done ? `
            <p class="story-next"><b>${esc(s('map.doneB'))}</b> ${esc(s('map.doneT'))}</p>
            <div class="story-cta"><a class="btn is-wide" href="#/practice/streak">${esc(s('map.seeFire'))} ${icon('right')}</a></div>
          ` : `
            <p class="story-next"><b>${esc(place.inStretch === 0 ? s('map.todayNewPart', { name: place.nextStretch.name }) : s('map.todayStop', { k: place.nextStop, camp: place.nextStretch.camp }))}</b> ${esc(place.inStretch === 0 ? place.nextStretch.blurb : s('map.toCamp', { walks: sn('n.walk', STOPS_PER_STRETCH - place.inStretch) }))}</p>
            <div class="story-cta"><a class="btn is-gold is-lg is-wide" href="#/practice/run" data-go>${esc(s('map.lightToday'))} ${icon('right')}</a></div>
          `}
          ${fogToday && !place.finished ? `<div class="story-cta fog-cta"><a class="btn is-wide" href="#/practice/fog">${icon('lamp')} ${esc(s('map.fogCta'))}</a></div>` : ''}
          <div class="story-more">${lampsBtn}${storyBtn}<span class="pjar-chip-slot">${jarChipMarkup(0)}</span></div>
        </section>
        <section class="panel side-card only-wide pjar-card"><div class="pjar-host"></div></section>
        <section class="panel side-card only-wide">${lampsPanel()}</section>
        <section class="panel side-card only-wide"><p class="kicker">${esc(s('map.theStory'))}</p><h3 class="side-h">${esc(T.title)}</h3>${premise}<hr class="rule">${fogPanel(st)}</section>
      </aside>
    </div>
  </div>`;

  // start with the learner's place in view
  const scroller = $(root, '.map-scroll'), canvas = $(root, '.map-canvas');
  const centre = () => { const y = (here.y / H) * canvas.offsetHeight; scroller.scrollTop = Math.max(0, y - scroller.clientHeight * 0.58); };
  centre();
  requestAnimationFrame(centre);
  placeLabels(root, canvas);

  // C2: the surprise jar (side card when wide; a chip and a sheet on a phone).
  const jarData = store.loadJar().catch(() => null);
  jarData.then((d) => {
    if (!root.isConnected) return;
    fillJar($(root, '.pjar-card .pjar-host'), d);
    const slot = $(root, '.pjar-chip-slot');
    if (slot && d) slot.innerHTML = jarChipMarkup(d.due.length);
  });

  const tip = $(root, '.stop-tip');
  $$(root, '.stop[data-k]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const k = +b.dataset.k, p = PTS[k];
    const txt = k <= place.at ? BEATS[k] : k === todayStop ? s('map.tipToday') : s('map.tipAhead', { walks: sn('n.walk', k - place.at) });
    tip.innerHTML = `<p class="kicker">${esc(stopKicker(k))}</p>${esc(txt)}`;
    tip.style.top = `${((p.y / H) * 100).toFixed(2)}%`;
    tip.dataset.side = p.x < 195 ? 'r' : 'l';
    tip.hidden = false;
  }));
  const hideTip = () => { tip.hidden = true; };
  canvas.addEventListener('click', hideTip);

  root.addEventListener('click', (e) => {
    const o = e.target.closest('[data-open]');
    if (!o) return;
    const kind = o.dataset.open;
    if (kind === 'lamps') openSheet(`${lampsPanel()}<div class="sheet-end"><button class="btn is-ghost is-wide" data-close>${esc(s('common.close'))}</button></div>`);
    if (kind === 'story') openSheet(`<p class="kicker">${esc(s('map.theStory'))}</p><h2 class="sheet-h">${esc(T.title)}</h2>${premise}<hr class="rule">${fogPanel(st)}<div class="sheet-end"><button class="btn is-ghost is-wide" data-close>${esc(s('common.close'))}</button></div>`);
    if (kind === 'fog') {
      if (fogToday) { go('#/practice/fog'); return; }
      openSheet(`${fogPanel(st)}<p class="story-p muted">${esc(store.weeklyDone() ? s('fog.doneWeek') : s('fog.comesIn', { days: sn('n.day', store.daysToFogDay()) }))}</p><div class="sheet-end"><a class="btn is-wide" href="#/practice/fog" data-close>${icon('lamp')} ${esc(s('fog.walkNow'))}</a><button class="btn is-ghost is-wide" data-close>${esc(s('common.close'))}</button></div>`);
    }
    if (kind === 'jar') {
      openSheet(`<div class="pjar-host pjar-sheet"></div><div class="sheet-end"><button class="btn is-ghost is-wide" data-close>${esc(s('common.close'))}</button></div>`);
      const host = root.getRootNode().querySelector?.('.scrim .pjar-sheet');
      jarData.then((d) => fillJar(host, d));
    }
    if (kind === 'note') openSheet(`<div class="postcard"><span class="postcard-q">${quillMarkup({ shadow: false, joy: true })}</span><p class="kicker">${esc(s('map.noteKicker', { camp: place.stretch.camp }))}</p><p class="postcard-t">${esc(QUILL_NOTES[place.at])}</p></div><div class="sheet-end"><button class="btn is-wide" data-close>${esc(s('map.thanksQuill'))}</button></div>`);
  });
}

function lampsPanel() {
  const list = store.chapterLamps();
  const head = `<p class="kicker">${esc(s('map.yourLamps'))}</p><h3 class="side-h">${esc(s('lamps.h'))}</h3>`;
  if (!list.length) return `${head}<p class="story-p muted">${esc(s('lamps.empty'))}</p>`;
  const rows = list.map((c) => {
    const unmet = c.total - c.met;
    return `<div class="chl">
      <div class="chl-h"><b>${esc(c.short)}</b><span>${esc(s('lamps.bright', { k: c.bright, n: c.total }))}</span></div>
      <div class="chl-bar" role="img" aria-label="${esc(s('lamps.barLabel', { b: c.bright, g: c.glowing, d: c.dim, u: unmet }))}">
        <i class="b" style="flex:${c.bright}"></i><i class="g" style="flex:${c.glowing}"></i><i class="d" style="flex:${c.dim}"></i><i class="u" style="flex:${unmet}"></i></div>
    </div>`;
  }).join('');
  return `${head}${rows}
    <ul class="chl-key"><li><i class="b"></i>${esc(s('lamps.keyBright'))}</li><li><i class="g"></i>${esc(s('lamps.keyGlowing'))}</li><li><i class="d"></i>${esc(s('lamps.keyDim'))}</li></ul>`;
}
function fogPanel(st) {
  return `<p class="kicker">${esc(FOG_WALK.name)} · ${esc(FOG_WALK.when)}</p><h3 class="side-h">${esc(s('fog.panelH'))}</h3><p class="story-p">${esc(FOG_WALK.text)}</p>
    <p class="story-p muted">${esc(s('fog.panelNote'))}</p>`;
}
