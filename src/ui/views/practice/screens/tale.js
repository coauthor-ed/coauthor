// Story scenes (owner D42): the PROLOGUE (#/practice/prologue, offered the first time) and the
// EPILOGUE (#/practice/epilogue, offered from the map at the Sky Station). 5 or 6 full-screen
// illustrated beats, one or two plain sentences each, a Next tap per beat and a Skip control.
//
// One mountain "world" is drawn once (SVG + the kit's lamps, Chai, Jugnu, Quill, fire). Each beat
// moves a camera over it and changes what is lit, foggy or shown. All motion is transform and
// opacity; with reduced motion every beat simply shows its end state.
import * as store from '../store.js';
import { PROLOGUE, EPILOGUE, NEW_TRAIL, s as str } from '../story.js';
import { mountChai } from '../../../../core/chai/chai.js';
import { mountJugnu } from '../../../../core/chai/jugnu.js';
import { quillMarkup } from '../../../../core/chai/quillStill.js';
import { lampMarkup, fireMarkup, twinklesMarkup, icon } from '../../../../core/chai/art.js';
import { esc, $, $$, go, reduced } from '../ui.js';

/* ---------- seen flags: per profile, in the meta store (store.js) ---------- */
const markTaleSeen = (id) => { store.markTaleSeen(id); };

/* ---------- the world: 600 x 800 units, the frame keeps that ratio ---------- */
const W = 600, H = 800;
// the trail lamps, from the trailhead (0) to the last lamp below the Sky Station (9)
const TRAIL = [[300, 778], [394, 724], [262, 668], [374, 610], [268, 552], [352, 494], [284, 436], [340, 378], [292, 322], [318, 262]];
const DOOR = [300, 192];
// the new trail, on the far mountain to the right (epilogue, last beat)
const NEWT = [[470, 540], [538, 502], [482, 462], [544, 424], [500, 386], [522, 350]];
const LAMP_W = (y) => (2.4 + (y - 250) / 530 * 2.6).toFixed(2);   // nearer lamps are bigger (cqw)

function path(pts) {
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
    d += `Q${x1} ${(y0 + y1) / 2 + (y1 - y0) * 0.1} ${x1} ${y1}`;
  }
  return d;
}
const pine = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><rect x="-3" y="-8" width="6" height="12" rx="2" fill="var(--pr-wood-lo)"/><path d="M0-62l17 26h-9l14 20H-22l14-20h-9z" fill="var(--pr-pine)"/><path d="M0-62l17 26h-9l14 20H0z" fill="var(--pr-pine-lo)"/></g>`;

function worldSvg() {
  const stars = [[40, 40], [110, 90], [190, 30], [250, 110], [330, 50], [400, 96], [560, 40], [520, 150], [80, 170], [150, 230], [430, 210], [580, 250], [30, 280], [360, 150]]
    .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 === 0 ? 2.4 : 1.5}"/>`).join('');
  const trail = path([...TRAIL, DOOR]);
  const newTrail = path(NEWT);
  return `<svg class="tl-world" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <g class="ls-stars" fill="var(--pr-star)">${stars}</g>
    <circle cx="478" cy="122" r="74" fill="var(--pr-sun-halo)"/><circle cx="478" cy="122" r="38" fill="var(--pr-sun)"/>
    <g class="ls-clouds">
      <path d="M40 200a18 18 0 0 1 35-7 24 24 0 0 1 44 5 16 16 0 0 1 5 31H48a16 16 0 0 1-8-29z" fill="var(--pr-cloud)"/>
      <path d="M380 260a14 14 0 0 1 27-6 19 19 0 0 1 35 4 13 13 0 0 1 4 25h-62a12 12 0 0 1-4-23z" fill="var(--pr-cloud)" opacity=".9"/>
    </g>
    <path d="M-20 660L40 470 96 520 150 430 206 500V660Z" fill="var(--pr-peak-far)"/>
    <path d="M330 660L452 420 520 330 576 410 620 380V660Z" fill="var(--pr-peak-far)"/>
    <path d="M520 330L546 366 532 362 522 378 510 362 494 370Z" fill="var(--pr-snow)"/>
    <path d="M150 430L170 456 158 454 150 466 140 454 128 462Z" fill="var(--pr-snow)"/>
    <g class="tl-newtrail">
      <path d="${newTrail}" fill="none" stroke="var(--pr-trail-edge)" stroke-width="7" stroke-linecap="round"/>
      <path d="${newTrail}" fill="none" stroke="var(--pr-trail)" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M522 350V322" stroke="var(--pr-wood)" stroke-width="2.4" stroke-linecap="round"/><path d="M522 322l13 5-13 5z" fill="var(--pr-flag)"/>
    </g>
    <path d="M-20 720L70 560 130 610 196 540 250 640V720Z" fill="var(--pr-peak-mid)"/>
    <path d="M-20 800L60 640 120 590 160 612 178 300Q190 200 232 192L368 192Q410 200 422 300L440 612 480 590 540 640 620 800Z" fill="var(--pr-peak-near)"/>
    <path d="M178 300Q190 200 232 192L368 192Q410 200 422 300L406 330 382 312 360 338 334 314 300 342 266 314 240 338 218 312 194 330Z" fill="var(--pr-snow)"/>
    <path d="M300 192L368 192Q410 200 422 300L406 330 382 312 360 338 334 314 300 342Z" fill="var(--pr-snow-lo)" opacity=".8"/>
    <path d="M200 420l30 40M392 470l-26 44M214 560l26 30M400 380l-18 30" stroke="var(--pr-peak-mid)" stroke-width="6" stroke-linecap="round" opacity=".55"/>
    <path d="M-20 800V700Q120 664 260 702T620 690V800Z" fill="var(--pr-hill-far)"/>
    <path d="M-20 800V752Q160 722 330 754T620 742V800Z" fill="var(--pr-hill)"/>
    <path d="${trail}" fill="none" stroke="var(--pr-trail-edge)" stroke-width="15" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${trail}" fill="none" stroke="var(--pr-trail)" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
    ${[[60, 780, 1.15], [126, 796, .95], [26, 730, .85], [166, 712, .7], [528, 786, 1.2], [580, 742, .9], [462, 800, 1.05], [458, 700, .7]].map((p) => pine(...p)).join('')}
    <g class="tl-station">
      <rect x="256" y="138" width="88" height="56" rx="6" fill="var(--bdg-cream)"/>
      <path d="M318 138h26v56h-26z" fill="var(--chai-cream-lo)"/>
      <g class="tl-scope"><path d="M300 126l52-30 7 12-52 30z" fill="var(--bdg-silver)" stroke="var(--bdg-silver-lo)" stroke-width="2.4" stroke-linejoin="round"/><circle cx="356" cy="102" r="7" fill="var(--bdg-silver-lo)"/></g>
      <path d="M252 140a48 48 0 0 1 96 0z" fill="var(--pr-tent-2)"/>
      <path d="M300 92a48 48 0 0 1 48 48h-30a48 48 0 0 0-18-48z" fill="var(--pr-tent-2-lo)"/>
      <path d="M294 93h12v47h-12z" fill="var(--bdg-night)"/>
      <rect x="288" y="160" width="24" height="34" rx="4" fill="var(--pr-wood)"/>
      <rect x="266" y="154" width="13" height="13" rx="3" fill="var(--pr-lamp-lit)"/><rect x="322" y="154" width="13" height="13" rx="3" fill="var(--pr-lamp-lit)"/>
    </g>
  </svg>`;
}

const pos = (x, y) => `left:${(x / W * 100).toFixed(2)}%;top:${(y / H * 100).toFixed(2)}%`;
const FOG = [[-6, 300, 62], [40, 392, 66], [-10, 488, 70], [36, 580, 68], [-4, 664, 74], [44, 740, 60]];

/* ---------- beat staging ----------
   cam: [scale, x, y] = zoom by scale on the world point x, y. fog: 0 none, 1 night fog, 2 thick
   (Sunday). lamps: { from, to, order, step, delay } (a state, or an array of 10). show: actors on. */
const L10 = (lit) => TRAIL.map((_, i) => (i < lit ? 'lit' : 'wait'));
const STAGES = {
  // prologue
  trail: { cam: [1, 300, 420], fog: 0, lamps: { to: 'lit' }, show: [] },
  fog: { cam: [1.12, 300, 470], fog: 1, lamps: { from: 'lit', to: 'wait', order: 'down', step: 230, delay: 700 }, show: [] },
  chai: { cam: [1.85, 300, 690], fog: 1, lamps: { to: 'wait' }, show: ['chai'], chai: { pose: 'walk', enter: 'walk', then: 'wave' } },
  light: { cam: [1.85, 300, 690], fog: 1, lamps: { from: 'wait', to: L10(2), order: 'up', step: 900, delay: 500 }, show: ['chai'], chai: { pose: 'light', act: 'cheer', actAt: 2000, then: 'proud' } },
  jugnu: { cam: [1.55, 330, 480], fog: 2, lamps: { to: L10(2) }, show: ['jugnu'], jugnu: { pose: 'light', enter: 'fly' } },
  quill: { cam: [1.9, 300, 230], fog: 1, lamps: { to: L10(2) }, show: ['quill', 'twinkles'] },
  // epilogue
  arrive: { cam: [1, 300, 420], fog: 0, lamps: { from: 'wait', to: 'lit', order: 'up', step: 170, delay: 400 }, show: ['chai', 'quill', 'top', 'twinkles'], chai: { pose: 'cheer', act: 'cheer', then: 'proud' } },
  scope: { cam: [2.1, 300, 175], fog: 0, lamps: { to: 'lit' }, show: ['chai', 'quill', 'top'], chai: { pose: 'wave' }, quillJoy: true, scope: true },
  stars: { cam: [2.1, 300, 175], fog: 0, lamps: { to: 'lit' }, show: ['chai', 'quill', 'top', 'lens'], chai: { pose: 'proud' }, quillJoy: true, scope: true },
  friends: { cam: [2, 300, 190], fog: 0, lamps: { to: 'lit' }, show: ['chai', 'quill', 'top', 'fire', 'jugnu-top', 'twinkles'], chai: { pose: 'proud' }, quillJoy: true, scope: true, jugnu: { pose: 'cheer' } },
  newtrail: { cam: [1.3, 430, 330], fog: 0, lamps: { to: 'lit' }, show: ['chai', 'quill', 'top', 'newtrail'], chai: { pose: 'wave' }, scope: true, newLamps: { from: 'off', to: 'lit', order: 'up', step: 420, delay: 700 } },
};

// D56: the prologue ends where the learner was going (PracticeView passes then: the walk or the map).
export function prologue(root, params = {}) { const to = params.then || '#/practice/map'; return tale(root, { id: 'prologue', beats: PROLOGUE, done: to, doneLabel: str('tale.start'), skip: to }); }
export function epilogue(root) { return tale(root, { id: 'epilogue', beats: EPILOGUE, done: '#/practice/map', doneLabel: str('tale.newTrail'), skip: '#/practice/map' }); }

function tale(root, { id, beats, done, doneLabel, skip }) {
  const epi = id === 'epilogue';
  // where the cast stands in this story
  const chaiAt = epi ? [232, 198] : [236, 784];
  const quillAt = [366, 198];
  const lamps = TRAIL.map(([x, y], i) => `<span class="tl-lamp" data-i="${i}" style="${pos(x, y)};--lamp-w:${LAMP_W(y)}cqw">${lampMarkup({ state: 'wait' })}</span>`).join('');
  const newLamps = NEWT.map(([x, y], i) => `<span class="tl-lamp tl-nl" data-i="${i}" style="${pos(x, y)};--lamp-w:1.5cqw">${lampMarkup({ state: 'off' })}</span>`).join('');
  const fog = FOG.map(([x, y, w], i) => `<span class="tl-fog ${i % 2 ? 'is-thick' : ''}" style="left:${x}%;top:${(y / H * 100).toFixed(2)}%;width:${w}%;--i:${i}"><i></i></span>`).join('');

  root.innerHTML = `<div class="screen tale" data-tale="${id}" data-fog="0">
    <section class="tl-stage sky" aria-hidden="true">
      <div class="tl-frame">
        <div class="tl-cam">
          ${worldSvg()}
          ${lamps}
          <div class="tl-a tl-newlamps" data-a="newtrail">${newLamps}</div>
          <div class="tl-fogs">${fog}</div>
          <span class="tl-a tl-jlight" data-a="jugnu" style="${pos(338, 470)}"></span>
          <span class="tl-a tl-fire" data-a="fire" style="${pos(300, 214)}">${fireMarkup({ tier: 2 })}</span>
          <span class="tl-a tl-quill" data-a="quill" style="${pos(...quillAt)}"><span class="tl-in" id="tl-quill"></span></span>
          <span class="tl-a tl-chai" data-a="chai" style="${pos(...chaiAt)}"><span class="tl-in" id="tl-chai"></span></span>
          <span class="tl-a tl-jugnu" data-a="jugnu" style="${pos(338, 476)}"><span class="tl-in" id="tl-jugnu"></span></span>
          <span class="tl-a tl-jugnu tl-jugnu-top" data-a="jugnu-top" style="${pos(300, 112)}"><span class="tl-in" id="tl-jugnu-top"></span></span>
        </div>
        <div class="tl-a tl-twinkles" data-a="twinkles">${twinklesMarkup([[18, 12, 1.1, 0], [80, 9, 1.3, .8], [64, 22, .8, 1.5], [30, 26, .9, 2], [90, 30, 1, .3]])}</div>
        <div class="tl-a tl-lens" data-a="lens">${lensSvg()}</div>
      </div>
      ${epi ? `<p class="tl-a tl-banner sky-panel" data-a="newtrail"><b>${esc(NEW_TRAIL.name)}</b> ${esc(NEW_TRAIL.text)}</p>` : ''}
    </section>
    <a class="tl-skip chip" href="${skip}" data-skip>${esc(str('tale.skip'))} ${icon('right', 16)}</a>
    <section class="tl-cap">
      <div class="tl-cap-in">
        <p class="kicker" id="tl-kicker"></p>
        <div class="tl-text" id="tl-text" aria-live="polite"></div>
        <div class="tl-foot">
          <ol class="tl-dots" aria-hidden="true">${beats.map(() => '<li></li>').join('')}</ol>
          <button class="btn is-gold is-lg tl-next" id="tl-next">${esc(str('tale.next'))} ${icon('right')}</button>
        </div>
      </div>
    </section>
  </div>`;

  const scr = $(root, '.tale'), cam = $(root, '.tl-cam');
  const chai = mountChai($(root, '#tl-chai'), { pose: 'idle', title: 'Chai' });
  const jugnu = mountJugnu($(root, '#tl-jugnu'), { pose: 'light', title: 'Jugnu' });
  const jugnuTop = mountJugnu($(root, '#tl-jugnu-top'), { pose: 'cheer', shadow: false });
  const quill = (joy) => { $(root, '#tl-quill').innerHTML = quillMarkup({ joy }); };
  quill(false);

  let beat = -1, timers = [];
  const later = (fn, ms) => { timers.push(setTimeout(fn, ms)); };
  const clearTimers = () => { timers.forEach(clearTimeout); timers = []; };

  function setCam([s, x, y]) {
    // put world point (x, y) at the middle of the frame, but never show past the world's edge
    const cx = x / W * 100, cy = y / H * 100;
    const tx = Math.min(0, Math.max(100 - 100 * s, 50 - s * cx));
    const ty = Math.min(0, Math.max(100 - 100 * s, 48 - s * cy));
    cam.style.transform = `translate(${tx.toFixed(2)}%, ${ty.toFixed(2)}%) scale(${s})`;
  }
  const stateAt = (spec, i) => (Array.isArray(spec) ? spec[i] : spec);
  function runLamps(sel, spec) {
    if (!spec) return;
    const els = $$(root, sel).map((el) => el.querySelector('.lamp'));
    if (spec.from) els.forEach((l, i) => { l.dataset.state = stateAt(spec.from, i); });
    if (reduced() || !spec.order) { els.forEach((l, i) => { l.dataset.state = stateAt(spec.to, i); }); return; }
    const order = els.map((_, i) => i);
    if (spec.order === 'down') order.reverse();
    order.filter((i) => els[i].dataset.state !== stateAt(spec.to, i)).forEach((i, k) => later(() => {
      const lamp = els[i];
      lamp.dataset.state = stateAt(spec.to, i);
      if (stateAt(spec.to, i) === 'lit') { lamp.classList.remove('just-lit'); void lamp.offsetWidth; lamp.classList.add('just-lit'); }
    }, (spec.delay || 0) + k * (spec.step || 200)));
  }
  function enter(el, cls) {
    el.classList.remove('enter-walk', 'enter-fly');
    if (!cls || reduced()) return;
    void el.offsetWidth;
    el.classList.add(cls);
  }

  function show(k) {
    clearTimers();
    beat = k;
    const b = beats[k], st = STAGES[b.scene];
    scr.dataset.beat = b.scene;
    scr.dataset.fog = st.fog;
    setCam(st.cam);
    $$(root, '.tl-a').forEach((a) => a.classList.toggle('is-on', st.show.includes(a.dataset.a)));
    scr.classList.toggle('scope-up', !!st.scope);
    runLamps('.tl-lamp:not(.tl-nl)', st.lamps);
    runLamps('.tl-nl', st.newLamps || { to: 'off' });
    quill(!!st.quillJoy);
    if (st.chai) {
      chai.setPose(st.chai.pose);
      enter($(root, '.tl-chai .tl-in'), st.chai.enter === 'walk' ? 'enter-walk' : null);
      if (st.chai.act) later(() => chai.act(st.chai.act, { then: st.chai.then }), reduced() ? 0 : st.chai.actAt || 900);
      else if (st.chai.then) later(() => chai.setPose(st.chai.then), reduced() ? 0 : 1700);
    }
    if (st.jugnu) {
      const j = st.show.includes('jugnu') ? jugnu : jugnuTop;
      j.setPose(st.jugnu.pose);
      if (st.show.includes('jugnu')) enter($(root, '.tl-jugnu:not(.tl-jugnu-top) .tl-in'), st.jugnu.enter === 'fly' ? 'enter-fly' : null);
      if (st.show.includes('jugnu-top')) later(() => jugnuTop.act('cheer', { then: 'cheer' }), reduced() ? 0 : 700);
    }
    // the words
    $(root, '#tl-kicker').textContent = b.kicker;
    const text = $(root, '#tl-text');
    text.innerHTML = b.text.map((t) => `<p>${esc(t)}</p>`).join('');
    text.classList.remove('is-in'); void text.offsetWidth; text.classList.add('is-in');
    $$(root, '.tl-dots li').forEach((d, i) => { d.dataset.s = i < k ? 'done' : i === k ? 'now' : ''; });
    const last = k === beats.length - 1;
    $(root, '#tl-next').innerHTML = `${esc(last ? doneLabel : str('tale.next'))} ${icon('right')}`;
    $(root, '[data-skip]').hidden = last;
  }
  function next() {
    if (beat < beats.length - 1) return show(beat + 1);
    markTaleSeen(id);
    go(done);
  }

  $(root, '#tl-next').addEventListener('click', next);
  $(root, '.tl-stage').addEventListener('click', next);        // a tap on the picture moves on too
  // a link to the hash already showing fires no hashchange: go() re-shows it (D56)
  $(root, '[data-skip]').addEventListener('click', (e) => { e.preventDefault(); markTaleSeen(id); go(skip); });
  const onKey = (e) => {
    if (e.target.closest?.('.proto-menu')) return;
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); next(); }
    if (e.key === 'ArrowLeft' && beat > 0) show(beat - 1);
    if (e.key === 'Escape') { markTaleSeen(id); go(skip); }
  };
  document.addEventListener('keydown', onKey);

  // first beat: set the camera with no transition, so the story opens on a still picture
  cam.classList.add('no-move');
  show(0);
  void cam.offsetWidth;
  cam.classList.remove('no-move');
  $(root, '#tl-next').focus({ preventScroll: true });
  return () => { clearTimers(); document.removeEventListener('keydown', onKey); };
}

/* ---------- the view through the telescope: always a night sky ---------- */
function lensSvg() {
  let s = 41;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  const dust = Array.from({ length: 46 }, (_, i) => `<circle class="tl-star" cx="${(6 + rnd() * 88).toFixed(1)}" cy="${(6 + rnd() * 88).toFixed(1)}" r="${(0.25 + rnd() * 0.55).toFixed(2)}" style="--d:${(i % 7) * 0.4}s"/>`).join('');
  // Saptarishi (the Big Dipper): seven stars and the lines between them
  const sap = [[24, 40], [36, 36], [46, 42], [57, 46], [62, 60], [77, 62], [79, 47]];
  const lines = `M${sap.slice(0, 5).map((p) => p.join(' ')).join('L')}L${sap[5].join(' ')}L${sap[6].join(' ')}L${sap[3].join(' ')}`;
  return `<svg viewBox="0 0 100 100" aria-hidden="true">
    <defs><radialGradient id="tl-lens-g" cx=".5" cy=".42" r=".6"><stop offset="0" stop-color="var(--tale-night-low)"/><stop offset="1" stop-color="var(--tale-night-top)"/></radialGradient>
      <clipPath id="tl-lens-c"><circle cx="50" cy="50" r="46"/></clipPath></defs>
    <circle cx="50" cy="50" r="49" fill="var(--bdg-silver-lo)"/>
    <circle cx="50" cy="50" r="47.5" fill="var(--bdg-silver)"/>
    <g clip-path="url(#tl-lens-c)">
      <rect width="100" height="100" fill="url(#tl-lens-g)"/>
      <g fill="var(--tale-star)">${dust}</g>
      <path class="tl-sap-l" d="${lines}" fill="none" stroke="var(--tale-line)" stroke-width=".7" stroke-linecap="round" stroke-linejoin="round"/>
      <g class="tl-sap" fill="var(--tale-star-big)">${sap.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="1.7" style="--d:${0.5 + i * 0.18}s"/>`).join('')}</g>
      <text x="50" y="80" text-anchor="middle" class="tl-sap-t" fill="var(--tale-line)">Saptarishi</text>
    </g>
  </svg>`;
}
