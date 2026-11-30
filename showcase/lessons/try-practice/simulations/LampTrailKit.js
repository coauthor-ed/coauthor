// The Lamp Trail stage for the "Practice with a story" try lesson.
// Draws the trail as Practice (#/practice) draws it: the same sky, mountains,
// lamps, fog banks and Chai, imported from core/chai and the practice styles,
// so a learner sees the real story look. Three moods share one stage:
//   story  - fog on the trail, the first lamp dim, Chai says hello
//   ask    - the same stage beside the question; it answers the Check live
//   payoff - the lamp lit and the fog pulled back, or the lamp waiting
// The verdict comes from the EventBus 'question:graded' event (no reach into
// any shadow root). Every colour is a --pr-* / --chai-* token from theme.css.
import { DomSimulation } from 'simulations/base/DomSimulation.js';
import { EventBus } from 'core/EventBus.js';
import { appUrl } from 'core/basePath.js';
import { landscapeMarkup, lampMarkup, twinklesMarkup } from 'core/chai/art.js';
import { mountChai } from 'core/chai/chai.js';
import { quillMarkup } from 'core/chai/quillStill.js';
import chaiCss from 'core/chai/chai.css.js';

const QID = 'q-l02-n01';

// Words copied from the approved app copy (practice/story.en.json, strings.en.json).
const SAY = {
  story: 'I am Chai. I keep the lamps on this trail. Will you walk with me?',
  ask: 'Answer this one, and the first lamp will shine.',
  right: 'Now it shines! The fog pulls back.',
  wrong: 'This lamp will wait. A wrong answer never puts a lamp out.',
  payRight: 'Now it shines. Each lamp you light in Practice pushes the fog back.',
  payWrong: 'This lamp will wait. Try it again in Practice, and it will shine.',
  payBoth: 'In Practice, a right answer lights the lamp. A wrong one makes it wait, still warm.',
};

/* ---------- the verdict, shared by the three scenes ---------- */
const verdict = { graded: false, right: false, subs: new Set() };
EventBus.on('question:graded', (e) => {
  if (!e || e.questionId !== QID) return;
  verdict.graded = true;
  if (e.correct) verdict.right = true;
  for (const f of verdict.subs) f();
});

/* ---------- practice CSS, scoped to this stage ---------- */
const KEEP = ['.sky', '.landscape', '.ls-', '.lamp', '.twinkles', '.bubble', '.fogbanks', '.on-sky', '.sky-panel'];
const FRAMES = 'drift|star|flick|ember|lamp-now|lamp-pop|twinkle|pop-in|fogdrift';
let practiceCss = null;

/** Top-level rules of a CSS text, as [prelude, whole rule] pairs. */
function rules(text) {
  const out = [];
  const src = text.replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0, start = 0;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        const chunk = src.slice(start, i + 1).trim();
        out.push([chunk.slice(0, chunk.indexOf('{')).trim(), chunk]);
        start = i + 1;
      }
    }
  }
  return out;
}

/** Keep only the art rules (no :host, h1, p or button rules reach the block),
 *  put each selector under .lt-scene and give keyframes their own names. */
function scope(text) {
  const keep = [];
  for (const [pre, chunk] of rules(text)) {
    if (pre.startsWith('@keyframes')) {
      if (new RegExp('^@keyframes\\s+(' + FRAMES + ')\\b').test(pre)) keep.push(chunk);
      continue;
    }
    if (pre.startsWith('@')) continue;
    const sels = pre.split(',').map((s) => s.trim());
    if (!sels.every((s) => KEEP.some((k) => s.startsWith(k)))) continue;
    keep.push(sels.map((s) => '.lt-scene ' + s).join(', ') + chunk.slice(chunk.indexOf('{')));
  }
  return keep.join('\n').replace(new RegExp('(animation:\\s*|@keyframes\\s+)(' + FRAMES + ')\\b', 'g'), '$1lt-$2');
}

async function loadPracticeCss() {
  if (!practiceCss) {
    practiceCss = Promise.all([
      import(appUrl('src/ui/views/practice/styles/base.css.js')),
      import(appUrl('src/ui/views/practice/styles/fog.css.js')),
    ]).then(([b, f]) => scope(b.default) + '\n' + scope(f.default));
  }
  return practiceCss;
}

/* ---------- the stage's own layout ---------- */
const STAGE_CSS = String.raw`
.lt-scene { position: relative; width: 100%; height: 100%; overflow: hidden; border-radius: 22px; --idle-n: 3; font-family: var(--font-family); }
.lt-scene .sky { position: absolute; inset: 0; }
.lt-trail { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.lt-trail path { vector-effect: non-scaling-stroke; fill: none; stroke-linecap: round; }
.lt-trail .t-edge { stroke: var(--pr-trail-edge); stroke-width: 26px; opacity: .6; }
.lt-trail .t-ahead { stroke: var(--pr-trail-ahead); stroke-width: 12px; stroke-dasharray: 1 20; }
.lt-trail .t-walk { stroke: var(--pr-trail); stroke-width: 16px; stroke-dasharray: 100 100; stroke-dashoffset: 100; transition: stroke-dashoffset 1.4s var(--ease-settle); }
.lt-trail .t-walk-edge { stroke: var(--pr-trail-edge); stroke-width: 26px; stroke-dasharray: 100 100; stroke-dashoffset: 100; transition: stroke-dashoffset 1.4s var(--ease-settle); }
.lt-scene[data-lamp="lit"] .lt-trail .t-walk, .lt-scene[data-lamp="lit"] .lt-trail .t-walk-edge { stroke-dashoffset: 0; }
.lt-scene[data-lamp="wait"] .lt-s1 { z-index: 4; }
.lt-scene .lt-stop .lamp[data-state="wait"] .lamp-glass { fill: var(--pr-ember-bg); stroke: var(--pr-ember-rim); stroke-width: 1.6px; }
.lt-scene .lt-stop .lamp[data-state="wait"] .lamp-ember { fill: var(--pr-flame-out); r: 6px; }
.lt-scene .lt-stop .lamp[data-state="wait"] .lamp-glow { opacity: .75; scale: .62; }
.lt-scene .lt-both .lamp[data-state="wait"] .lamp-glass { fill: var(--pr-ember-bg); stroke: var(--pr-ember-rim); stroke-width: 1.6px; }
.lt-scene .lt-both .lamp[data-state="wait"] .lamp-ember { fill: var(--pr-flame-out); r: 6px; }
.lt-trail .is-p { display: none; }
.sim-dom-root--portrait .lt-trail .is-l { display: none; }
.sim-dom-root--portrait .lt-trail .is-p { display: inline; }
.lt-stop { position: absolute; translate: -50% -100%; z-index: 2; }
.lt-stop .lamp { --lamp-w: 100%; width: 100%; }
.lt-s1 { left: 55%; top: 84%; width: 72px; }
.lt-s2 { left: 76%; top: 68%; width: 44px; }
.lt-s3 { left: 90%; top: 58%; width: 34px; }
.lt-fog { position: absolute; left: 63%; right: 0; top: 18%; bottom: 0; z-index: 3; pointer-events: none; }
.lt-fog .fogbanks[data-left="1"] .fb2, .lt-fog .fogbanks[data-left="0"] .fb2 { opacity: 0; transform: translateX(60%); }
.lt-chai { position: absolute; left: 3%; bottom: 1%; width: 210px; z-index: 4; }
.lt-quill { position: absolute; left: 22%; bottom: 2%; width: 104px; z-index: 4; }
.lt-quill svg { display: block; width: 100%; height: auto; overflow: visible; }
.lt-scene .lt-say { position: absolute; left: 4%; top: 6%; max-width: 54%; z-index: 5; font-size: 25px; padding: 14px 20px; }
.lt-scene .lt-say::after { left: 70px; }
.lt-glints { position: absolute; left: 50%; top: 52%; width: 18%; height: 34%; z-index: 3; }
.lt-both { position: absolute; right: 4%; top: 8%; z-index: 5; display: flex; gap: 14px; padding: 12px 16px; }
.lt-both > div { display: grid; justify-items: center; gap: 4px; font-weight: 700; font-size: 18px; text-align: center; }
.lt-both .lamp { --lamp-w: 30px; }
.sim-dom-root--portrait .lt-s1 { left: 62%; top: 84%; width: 50px; }
.sim-dom-root--portrait .lt-s2 { left: 80%; top: 70%; width: 36px; }
.sim-dom-root--portrait .lt-s3 { left: 90%; top: 60%; width: 28px; }
.sim-dom-root--portrait .lt-scene[data-lamp="wait"] .lt-s1 { width: 64px; }
.sim-dom-root--portrait .lt-fog { left: 30%; top: 30%; }
.sim-dom-root--portrait .lt-chai { left: 1%; width: 140px; }
.sim-dom-root--portrait .lt-quill { left: 30%; width: 70px; }
.sim-dom-root--portrait .lt-scene .lt-say { left: 4%; right: 4%; max-width: none; top: 4%; font-size: 24px; padding: 12px 16px; }
.sim-dom-root--portrait .lt-scene .lt-say::after { left: 50px; }
.sim-dom-root--portrait .lt-glints { left: 50%; top: 58%; width: 26%; height: 30%; }
.sim-dom-root--portrait .lt-both { left: 4%; right: auto; top: 34%; }
.sim-dom-root--portrait .lt-both > div { font-size: 15px; }
@media (prefers-reduced-motion: reduce) {
  .lt-scene *, .lt-scene *::before, .lt-scene *::after { animation-duration: .001s !important; animation-iteration-count: 1 !important; transition-duration: .001s !important; }
}
`;

// The trail, in the stage's own percent space: from Chai's feet to the lamps.
const TRAIL_L = 'M8 100 C 22 90, 38 98, 55 84 S 80 64, 90 58 L 100 52';
const WALK_L = 'M8 100 C 22 90, 38 98, 55 84';
const TRAIL_P = 'M10 100 C 26 92, 46 96, 62 84 S 84 72, 90 60 L 100 52';
const WALK_P = 'M10 100 C 26 92, 46 96, 62 84';

function trailMarkup() {
  const set = (cls, trail, walk) => `
    <path class="t-edge ${cls}" d="${trail}"/>
    <path class="t-ahead ${cls}" d="${trail}"/>
    <path class="t-walk-edge ${cls}" d="${walk}" pathLength="100"/>
    <path class="t-walk ${cls}" d="${walk}" pathLength="100"/>`;
  return `<svg class="lt-trail" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${set('is-l', TRAIL_L, WALK_L)}${set('is-p', TRAIL_P, WALK_P)}</svg>`;
}

/** One stage. Subclasses set static MOOD to 'story', 'ask' or 'payoff'. */
export class LampTrailStage extends DomSimulation {
  static MOOD = 'story';
  static WIDTH = 900;
  static HEIGHT = 460;
  static PORTRAIT_WIDTH = 390;
  static PORTRAIT_HEIGHT = 470;
  static CONTINUOUS = false;
  static ARIA_LABEL = 'The Lamp Trail from Practice: Chai the red panda and Quill at the start of a mountain trail. Fog lies over the trail and the first lamp is dim.';

  async setup() {
    await super.setup();
    const mood = this.constructor.MOOD;
    if (mood === 'story') { verdict.graded = false; verdict.right = false; }
    const css = await loadPracticeCss();
    this.injectStyle(chaiCss);
    this.injectStyle(css);
    this.render({
      css: STAGE_CSS,
      ui: false,
      html: `<div class="lt-scene" data-lamp="off">
  <div class="sky">${landscapeMarkup({ sunX: 660, pines: true })}</div>
  ${trailMarkup()}
  <span class="lt-glints"></span>
  <span class="lt-stop lt-s1">${lampMarkup({ state: 'off' })}</span>
  <span class="lt-stop lt-s2">${lampMarkup({ state: 'off' })}</span>
  <span class="lt-stop lt-s3">${lampMarkup({ state: 'off' })}</span>
  <div class="lt-fog"><div class="fogbanks" data-left="3" aria-hidden="true"><i class="fb1"></i><i class="fb2"></i><i class="fb3"></i></div></div>
  <div class="lt-quill">${quillMarkup({})}</div>
  <div class="lt-chai"></div>
  <p class="bubble lt-say" aria-live="polite"></p>
</div>`,
    });
    this._ltScene = this.root.querySelector('.lt-scene');
    this._ltLamp = this.root.querySelector('.lt-s1 .lamp');
    this._ltFog = this.root.querySelector('.fogbanks');
    this._ltSay = this.root.querySelector('.lt-say');
    this._ltGlints = this.root.querySelector('.lt-glints');
    this._ltChai = mountChai(this.root.querySelector('.lt-chai'), { pose: 'idle' });
    this._ltPaint(false);
    if (mood === 'ask') {
      this._ltOnGrade = () => this._ltPaint(true);
      verdict.subs.add(this._ltOnGrade);
    }
  }

  /** Draw the stage for the current mood and verdict. */
  _ltPaint(fresh) {
    const mood = this.constructor.MOOD;
    let lamp = 'now', fog = 3, pose = 'wave', say = SAY.story, both = false;
    if (mood === 'ask') {
      pose = 'think'; say = SAY.ask;
      if (verdict.graded) {
        if (verdict.right) { lamp = 'lit'; fog = 1; pose = 'cheer'; say = SAY.right; }
        else { lamp = 'wait'; fog = 3; pose = 'comfort'; say = SAY.wrong; }
      }
    } else if (mood === 'payoff') {
      if (!verdict.graded) { lamp = 'half'; fog = 2; pose = 'proud'; say = SAY.payBoth; both = true; }
      else if (verdict.right) { lamp = 'lit'; fog = 1; pose = 'proud'; say = SAY.payRight; }
      else { lamp = 'wait'; fog = 3; pose = 'comfort'; say = SAY.payWrong; }
    }
    this._ltScene.dataset.lamp = lamp;
    this._ltLamp.dataset.state = lamp === 'now' ? 'off' : lamp;
    this._ltLamp.classList.toggle('is-now', lamp === 'now' || lamp === 'wait');
    this._ltLamp.classList.toggle('just-lit', fresh && lamp === 'lit');
    this._ltFog.dataset.left = String(fog);
    this._ltChai.setPose(pose);
    this._ltSay.textContent = say;
    this._ltSay.classList.remove('pop'); void this._ltSay.offsetWidth; this._ltSay.classList.add('pop');
    this._ltGlints.innerHTML = lamp === 'lit'
      ? twinklesMarkup([[10, 20, 1.2, 0], [80, 10, 0.9, 0.5], [60, 70, 1, 1], [20, 80, 0.8, 1.4], [90, 50, 1.1, 0.8]])
      : '';
    const old = this.root.querySelector('.lt-both');
    if (old) old.remove();
    if (both) {
      const box = document.createElement('div');
      box.className = 'lt-both sky-panel';
      box.innerHTML = `<div>${lampMarkup({ state: 'lit' })}<span>Right: it shines</span></div><div>${lampMarkup({ state: 'wait' })}<span>Wrong: it waits</span></div>`;
      this._ltScene.appendChild(box);
    }
    if (lamp === 'lit') this.root.setAttribute('aria-label', 'The first lamp on the trail is lit and the fog has pulled back. Chai is proud.');
    else if (lamp === 'wait') this.root.setAttribute('aria-label', 'The first lamp on the trail waits with a warm ember, still in the fog. Chai stays kind.');
  }

  destroy() {
    if (this._ltOnGrade) verdict.subs.delete(this._ltOnGrade);
    this._ltOnGrade = null;
    super.destroy();
  }
}
