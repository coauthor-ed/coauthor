import { LitElement, html, css } from 'lit';
import { EventBus } from '../../core/EventBus.js';
import { hasBrandPiece } from './LookSlots.js';
import { ProgressStore } from '../../core/ProgressStore.js';
import { loadCourseManifest, chapterLabels, tidyChapterId } from '../../core/courseManifest.js';
import { tr, trn } from '../../core/i18nProvider.js';
import { btn3dStyles } from '../sharedStyles.js';
import { subjectIcons, iconArrowRight } from '../icons/uiIcons.js';
import { watchMotion } from '../views/practice/motion.js';

/**
 * <practice-today-card .profileId>: "Today's practice" on the home screen (W2).
 *
 * - Off when the parent turned practice off (meta parent_settings_<id>,
 *   `practice: false`; ParentSettings.js). Default on.
 * - Daily plan (5-10 min) from core/practice generatePlan(); on a Sunday (local
 *   date), or once today's daily plan is done, the weekly plan instead (one
 *   per week, auto-weekly-<Monday>). Sunday falls back to the daily plan when
 *   this week's is already done.
 * - Q-94 (owner D45): the card opens the practice run (#/practice/...), not
 *   the test screen. A look that fills <companion-slot kind="practice-companion">
 *   (Quill) shows the Lamp Trail card (Chai, today's lamps, the day chain; on
 *   a Sunday also the fog walk with Jugnu); a look that fills nothing there
 *   (plain) shows a calm "Daily review" card. Both read the same records.
 *   A plan finished on the old test path (#/test/practice:...) reads as done.
 * - Empty pool: one quiet line, nothing else. Never a nag.
 */
const ZERO = { state: 'loading' };

export class PracticeTodayCard extends LitElement {
  static properties = {
    profileId: { type: String },
    _s: { state: true },
    // C2: due surprise cards (core/metacog/surprise.js), for the one line under the card
    _due: { state: true },
  };

  static styles = [btn3dStyles, css`
    :host { display: block; }
    :host([hidden]) { display: none; }
    .today {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--space-3) var(--space-5);
      margin: 0 0 var(--space-6);
      padding: var(--space-4) var(--space-5);
      background: var(--surface-card);
      border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-lg);
      box-shadow: var(--raise-rest, var(--press-1) var(--lip-color));
      animation: rise var(--motion-entrance, 550ms) var(--motion-reveal-ease) 80ms both;
    }
    @keyframes rise { from { opacity: 0; transform: translateY(var(--rise-distance)); } }
    .tile {
      width: 56px;
      height: 56px;
      border-radius: var(--radius-tile, var(--radius-md));
      display: grid;
      place-items: center;
      background: var(--primary-light);
      color: var(--primary-text);
    }
    .tile svg { width: 34px; height: 34px; }
    .main { min-width: 0; }
    .kicker {
      margin: 0;
      font-family: var(--font-ui);
      font-size: var(--fs-kicker);
      font-weight: var(--fw-heavy);
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--text-muted);
    }
    h2 {
      margin: 2px 0 0;
      font-family: var(--font-heading);
      font-weight: var(--heading-weight);
      font-size: 1.25rem;
      line-height: var(--lh-tight);
      color: var(--text-main);
    }
    .chips { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: var(--space-3) 0 0; padding: 0; list-style: none; }
    .chip {
      font-family: var(--font-ui);
      font-size: 0.8rem;
      font-weight: var(--fw-strong);
      padding: 4px 12px;
      border-radius: var(--radius-pill);
      border: var(--rule-w) solid var(--border-color);
      background: var(--bg-panel);
      color: var(--text-soft);
      box-shadow: var(--lip) var(--lip-color);
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .cta { white-space: nowrap; }
    .cta svg { width: 18px; height: 18px; }
    .quiet {
      margin: 0 0 var(--space-6);
      color: var(--text-muted);
      font-size: 0.92rem;
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }
    .quiet a { color: var(--primary-text); font-weight: var(--fw-heavy); }
    .surprise-line { margin: calc(-1 * var(--space-3)) 0 var(--space-6); color: var(--text-soft); font-weight: var(--fw-strong); }
    .surprise-line .dot { flex: none; width: 10px; height: 10px; border-radius: 50%; background: var(--accent-gold); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-gold) 30%, transparent); }
    @media (max-width: 600px) {
      .today { grid-template-columns: auto minmax(0, 1fr); padding: var(--space-4); }
      .tile { width: 44px; height: 44px; }
      .tile svg { width: 28px; height: 28px; }
      .cta { grid-column: 1 / -1; width: 100%; }
    }
    .trail-host .cards { display: grid; gap: var(--space-4); margin: 0 0 var(--space-6); }
    @media (min-width: 900px) { .trail-host .cards:has(.fcard) { grid-template-columns: 1fr 1fr; align-items: start; } }
    @media (prefers-reduced-motion: reduce) { .today { animation: none; } }
  `];

  constructor() {
    super();
    this.profileId = '';
    this._s = ZERO;
    this._due = 0;
    this._onLook = () => this._load();
  }

  connectedCallback() {
    super.connectedCallback();
    EventBus.on('look:brand', this._onLook);
    EventBus.on('sync:merged', this._onLook); // another device's walk may continue here now
    // D56: the card's scene loops pause while off screen or while the page is hidden.
    this._stopMotion = watchMotion(this.renderRoot);
    if (this.profileId) this._load();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    EventBus.off('look:brand', this._onLook);
    EventBus.off('sync:merged', this._onLook);
    this._stopMotion?.();
    this._stopMotion = null;
  }

  updated(changed) {
    if (changed.has('profileId')) this._load();
    const host = this.renderRoot.querySelector('.trail-host');
    if (host && this._s.state === 'trail' && host.dataset.paint !== String(this._s.paint)) {
      if (!this._adopted && TRAIL_SHEETS) {
        this._adopted = true;
        this.renderRoot.adoptedStyleSheets = [...this.renderRoot.adoptedStyleSheets, ...TRAIL_SHEETS];
      }
      host.dataset.paint = String(this._s.paint);
      host.innerHTML = this._s.markup;
    }
  }

  async _load() {
    const pid = this.profileId;
    if (!pid) { this._s = { state: 'off' }; return; }
    const seq = (this._seq = (this._seq || 0) + 1);
    this._loadDue(pid, seq);
    try {
      const setting = await ProgressStore.get('meta', `parent_settings_${pid}`).catch(() => null);
      if (setting?.value?.practice === false) { this._s = { state: 'off' }; return; }
      const trail = hasBrandPiece('practice-companion');
      const [store, home] = await Promise.all([
        import('../views/practice/store.js'),
        trail ? import('../views/practice/screens/home.js') : null,
        trail ? loadTrailSheets() : null,
      ]);
      await Promise.all([store.boot(pid), store.primeWeeklyId()]);
      let [daily, paused] = await Promise.all([store.loadPlan('daily'), store.pausedTest()]);
      // Q-104 D55: a walk left half way, here or on another device, is continued with its own
      // questions (the walk screen resumes it by itself; the card only says Continue).
      const [runDaily, runWeekly] = await Promise.all([
        store.resumableRun(daily.planId).catch(() => null),
        store.weeklyId() ? store.resumableRun(store.weeklyId()).catch(() => null) : null,
      ]);
      if (seq !== this._seq) return;
      if (runDaily && daily.empty) {
        const items = runDaily.run.items;
        daily = { ...daily, empty: false, items, chapters: [...new Set(items.map((i) => i.chapterId).filter(Boolean))], estMinutes: Math.max(1, items.length * 0.75) };
      }
      const done = store.runDoneToday();
      // Q-94 fixes2: a practice test left paused on the old path (TestEngine, #/test/practice:<planId>)
      // is resumed, not started again: its answers are kept and finishing it counts for today.
      const resumeDaily = runDaily ? { href: trail ? '#/practice/run' : '#/practice/review' } : (paused && paused.planId === daily.planId ? paused : null);
      const resumeWeekly = runWeekly ? { href: '#/practice/fog' } : (paused && paused.planId === store.weeklyId() ? paused : null);
      if (!trail) {
        if (done) { this._s = { state: 'review-done' }; return; }
        if (daily.empty) { this._s = { state: 'empty' }; return; }
        const labels = await this._labels(daily).catch(() => []);
        if (seq === this._seq) this._s = { state: 'review', plan: daily, labels, resume: resumeDaily };
        return;
      }
      // Owner 2026-11-19: once today's practice is done, the big trail card leaves the shelf.
      // One quiet line keeps the trail map reachable (it has no other way in). On a Sunday the
      // fog walk card stays until the weekly walk is done too.
      const fogDone = store.isFogDay() ? store.weeklyDone() : true;
      if (done && fogDone) { this._s = { state: 'trail-done' }; return; }
      const labels = daily.empty || done ? [] : await this._labels(daily).catch(() => []);
      let fog = '';
      if (!fogDone) {
        const weekly = await store.loadPlan('weekly');
        fog = home.fogCardMarkup({ weekly, fogDone, resume: resumeWeekly });
      }
      if (seq !== this._seq) return;
      const markup = `<div class="cards">${fog}${done ? '' : home.practiceCardMarkup({ plan: daily, labels, resume: resumeDaily })}</div>`;
      this._s = { state: 'trail', markup, paint: seq };
    } catch (e) {
      console.warn('[practice] Today card could not build a plan:', e);
      if (seq === this._seq) this._s = { state: 'off' };
    }
  }

  /** C2: how many surprise cards are due now (counts only). */
  async _loadDue(pid, seq) {
    try {
      const [{ Calibration }, { jar }] = await Promise.all([import('../../core/metacog/calibration.js'), import('../../core/metacog/surprise.js')]);
      const events = await Calibration.list(pid, { kind: 'surprise' });
      if (seq === this._seq) this._due = jar(events).due.length;
    } catch { if (seq === this._seq) this._due = 0; }
  }

  /** "2 surprises are ready to open." under the card; opens the jar on the practice home. */
  _surpriseLine() {
    const n = this._due || 0;
    if (!n) return '';
    return html`<p class="quiet surprise-line"><span class="dot" aria-hidden="true"></span>
      <span>${trn('surprise.today', n, '1 surprise is ready to open.', '{n} surprises are ready to open.')}</span>
      <a href="#/practice/">${tr('surprise.today.open', 'Open the jar')}</a></p>`;
  }

  /** Chapter names (core courseManifest.js chapterLabels: curriculum.json,
   *  else the course's module title, never a bare "Ch1"); with no chapter
   *  ids at all, the course titles the questions come from. */
  async _labels(plan) {
    if (plan.chapters.length) {
      const bundleIds = [...new Set(plan.items.map((i) => i.bundleId).filter(Boolean))];
      const names = await chapterLabels(plan.chapters, bundleIds);
      return plan.chapters.map((c) => names.get(c) || tidyChapterId(c));
    }
    const bundles = [...new Set(plan.items.map((i) => i.bundleId).filter(Boolean))];
    const titles = await Promise.all(bundles.map(async (b) => {
      const m = await loadCourseManifest(b);
      const t = m?.title;
      return (typeof t === 'string' ? t : t?.en) || tidyChapterId(b);
    }));
    return titles;
  }

  render() {
    const s = this._s;
    if (s.state === 'loading' || s.state === 'off') return '';
    return html`${this._renderCard()}${this._surpriseLine()}`;
  }

  _renderCard() {
    const s = this._s;
    if (s.state === 'trail') return html`<div class="trail-host"></div>`;
    if (s.state === 'empty') {
      return html`<p class="quiet">${tr('practice.empty', 'Finish a lesson to unlock practice.')}</p>`;
    }
    if (s.state === 'trail-done') {
      return html`<p class="quiet">${tr('practice.trail_done', "Today's practice is done.")}
        <a href="#/practice/map">${tr('practice.see_trail', 'See the trail')}</a></p>`;
    }
    if (s.state === 'review-done') {
      return html`<p class="quiet">${tr('practice.review_done', "Today's review is done.")}
        <a href="#/practice/">${tr('practice.review', 'See how it went')}</a></p>`;
    }
    const n = s.plan.items.length;
    const mins = Math.max(1, Math.round(s.plan.estMinutes));
    const shown = s.labels.slice(0, 3);
    const more = s.labels.length - shown.length;
    return html`
      <section class="today" aria-labelledby="pt-h">
        <div class="tile" aria-hidden="true">${subjectIcons.target}</div>
        <div class="main">
          <p class="kicker">${tr('practice.review_kicker', 'Daily review')}</p>
          <h2 id="pt-h">${trn('practice.summary', n, 'About {mins} min · 1 question', 'About {mins} min · {n} questions', { mins })}</h2>
          ${shown.length ? html`
            <ul class="chips" aria-label="${tr('practice.covers', 'Covers')}">
              ${shown.map((l) => html`<li class="chip" title="${l}">${l}</li>`)}
              ${more > 0 ? html`<li class="chip">${tr('practice.more', '+{n} more', { n: more })}</li>` : ''}
            </ul>` : ''}
        </div>
        ${s.resume
          ? html`<a class="btn-3d btn-primary cta" href="${s.resume.href || `#/test/${s.resume.testId}`}">${tr('practice.resume', 'Continue')} ${iconArrowRight}</a>`
          : html`<a class="btn-3d btn-primary cta" href="#/practice/review">${tr('practice.start', 'Start')} ${iconArrowRight}</a>`}
      </section>
    `;
  }
}

/** The Lamp Trail card's sheets (shared with the practice view), adopted next to Lit's own. */
let TRAIL_SHEETS = null;
async function loadTrailSheets() {
  if (TRAIL_SHEETS) return TRAIL_SHEETS;
  const mods = await Promise.all([
    import('../views/practice/styles/base.css.js'),
    import('../../core/chai/chai.css.js'),
    import('../../core/chai/jugnu.css.js'),
    import('../views/practice/styles/screens.css.js'),
    import('../views/practice/styles/fog.css.js'),
  ]);
  TRAIL_SHEETS = mods.map((m) => { const s = new CSSStyleSheet(); s.replaceSync(m.default); return s; });
  return TRAIL_SHEETS;
}
customElements.define('practice-today-card', PracticeTodayCard);
