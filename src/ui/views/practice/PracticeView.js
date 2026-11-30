/**
 * <practice-view .profileId .screen .query>: the Lamp Trail (Q-94), routed at
 * #/practice/<screen> (Router.js 'practice-view', AppShell immersive).
 *
 * The Quill look (a look that fills <companion-slot kind="practice-companion">)
 * gets the trail: map, today's walk with Chai, the Sunday fog walk with Jugnu,
 * the fire, badges and the two story scenes. A look that fills nothing there
 * (plain) gets the calm Daily review: the same records, the same plan, no
 * companion, no XP or badges on screen.
 *
 * The screens are plain functions (root, params) -> cleanup, ported from the
 * approved prototype; this element owns the shadow root, the shared sheets,
 * the view height and the teardown between screens.
 */
import * as store from './store.js';
import { setSheetHost, esc } from './ui.js';
import { watchMotion } from './motion.js';
import { screenOfHash, trailScreen, isWalk } from './route.js';
import { s as str } from './story.js';
import { hasBrandPiece } from '../../components/LookSlots.js';
import { EventBus } from '../../../core/EventBus.js';
import { ErrorReporter } from '../../../core/ErrorReporter.js';
import baseCss from './styles/base.css.js';
import screensCss from './styles/screens.css.js';
import fogCss from './styles/fog.css.js';
import taleCss from './styles/tale.css.js';
import hostCss from './styles/host.css.js';
import chaiCss from '../../../core/chai/chai.css.js';
import jugnuCss from '../../../core/chai/jugnu.css.js';
import map from './screens/map.js';
import runScreen, { fogWalk, reviewWalk, surpriseWalk } from './screens/run.js';
import end from './screens/end.js';
import fogEnd from './screens/fogend.js';
import streak from './screens/streak.js';
import cabinet from './screens/cabinet.js';
import badge from './screens/badge.js';
import { prologue, epilogue } from './screens/tale.js';
import reviewHome, { reviewEnd } from './screens/review.js';

let SHEETS = null;
const sheets = () => {
  if (!SHEETS) {
    SHEETS = [baseCss, chaiCss, jugnuCss, screensCss, fogCss, taleCss, hostCss].map((text) => {
      const s = new CSSStyleSheet();
      s.replaceSync(text);
      return s;
    });
  }
  return SHEETS;
};

const TRAIL = { '': null, map, run: runScreen, fog: fogWalk, end, fogend: fogEnd, streak, badges: cabinet, badge, prologue, epilogue, review: reviewWalk, 'review-end': reviewEnd, surprise: surpriseWalk };
const PLAIN = { '': reviewHome, review: reviewWalk, 'review-end': reviewEnd, surprise: surpriseWalk };

class PracticeView extends HTMLElement {
  constructor() {
    super();
    this._pid = '';
    this._screen = '';
    this._query = {};
    this._cleanup = null;
    this._booted = null;
    this._seq = 0;
    const root = this.attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = sheets();
    this._stage = document.createElement('div');
    this._sheets = document.createElement('div');
    root.append(this._stage, this._sheets);
    this._onResize = () => this._measure();
    this._onLook = () => this._show();
    // D56: go() to the hash already showing (the prologue ends on its own
    // route) changes no property, so the view re-shows on that hashchange.
    this._onHash = () => { if (screenOfHash(location.hash) === this._screen && !isWalk(this._screen)) this._queue(); };
    // A merge from another device (Q-104 D55) changes the records: read them
    // again; a menu screen repaints, a walk on screen is never touched (the
    // merge waits until it ends anyway).
    this._onMerged = () => {
      this._booted = null;
      if (!['run', 'fog', 'review', 'surprise'].includes(this._screen.split('/')[0])) this._queue();
    };
  }

  set profileId(v) { if (v !== this._pid) { this._pid = v || ''; this._booted = null; this._queue(); } }
  get profileId() { return this._pid; }
  set screen(v) { if (v !== this._screen) { this._screen = v || ''; this._queue(); } }
  get screen() { return this._screen; }
  set query(v) { this._query = v || {}; }
  get query() { return this._query; }

  connectedCallback() {
    window.addEventListener('resize', this._onResize);
    EventBus.on('look:brand', this._onLook);
    EventBus.on('sync:merged', this._onMerged);
    window.addEventListener('hashchange', this._onHash);
    this._stopMotion = [watchMotion(this._stage), watchMotion(this._sheets)];
    this._booted = null; // records may have changed (a lesson finished) since the last visit
    this._measure();
    this._queue();
  }

  disconnectedCallback() {
    window.removeEventListener('resize', this._onResize);
    EventBus.off('look:brand', this._onLook);
    EventBus.off('sync:merged', this._onMerged);
    window.removeEventListener('hashchange', this._onHash);
    (this._stopMotion || []).forEach((f) => f());
    this._stopMotion = null;
    this._teardown();
  }

  /** The screens fill the viewport below the (static) app header. */
  _measure() {
    const top = this.getBoundingClientRect().top + window.scrollY;
    this.style.setProperty('--pv-h', `${Math.max(420, window.innerHeight - Math.max(0, top))}px`);
  }

  _queue() {
    if (!this.isConnected || this._pending) return;
    this._pending = true;
    queueMicrotask(() => { this._pending = false; this._show(); });
  }

  _teardown() {
    try { this._cleanup?.(); } catch { /* screen already gone */ }
    this._cleanup = null;
    this._stage.removeAttribute('data-still'); // a sheet left open by the old screen
    this._sheets.replaceChildren();
  }

  async _show() {
    if (!this.isConnected || !this._pid) return;
    const seq = ++this._seq;
    this._teardown();
    try {
      if (!this._booted) this._booted = Promise.all([store.boot(this._pid), store.primeWeeklyId()]);
      await this._booted;
    } catch (e) {
      ErrorReporter.reportError(e, { component: 'PracticeView', op: 'boot' });
    }
    if (seq !== this._seq || !this.isConnected) return;
    const trail = hasBrandPiece('practice-companion');
    let name = this._screen.split('/')[0];
    const table = trail ? TRAIL : PLAIN;
    if (!(name in table)) name = '';
    let fn = table[name], then;
    if (trail) {
      // First visit: the prologue, once, then on to where the learner was going (route.js).
      // Badges earned before the trail existed are not "new".
      const seen = store.taleSeen('prologue');
      const pick = trailScreen(name, { prologueSeen: seen, query: this._query });
      if (pick.name === 'prologue') {
        if (!seen && !store.hasPracticed()) store.markAllEarnedSeen();
        fn = prologue;
        then = pick.then;
      } else if (pick.name === 'map') fn = map;
    }
    setSheetHost(this._sheets, this._stage);
    this._measure();
    window.scrollTo(0, 0);
    try {
      this._cleanup = fn(this._stage, { ...this._query, screen: this._screen, then, trail }) || null;
    } catch (e) {
      ErrorReporter.reportError(e, { component: 'PracticeView', op: 'screen', screen: name });
      this._stage.innerHTML = `<p role="alert" style="padding:16px">${esc(str('view.error'))} <a href="#/">${esc(str('nav.backHome'))}</a></p>`;
    }
    const focusable = this._stage.querySelector('h1, [autofocus]');
    if (focusable && !focusable.hasAttribute('tabindex')) focusable.setAttribute('tabindex', '-1');
  }
}

if (!customElements.get('practice-view')) customElements.define('practice-view', PracticeView);
