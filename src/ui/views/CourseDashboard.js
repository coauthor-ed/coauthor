import '../components/LookSlots.js';
import { LitElement, html, css } from 'lit';
import { ContentLoader } from '../../core/ContentLoader.js';
import { ProgressStore } from '../../core/ProgressStore.js';
import { CourseSourceManager } from '../../core/CourseSourceManager.js';
import { gradeLabel } from '../../core/gradeLabel.js';
import { LookManager } from '../../core/LookManager.js';
import '../components/NeedsUpdateNotice.js';
import { loadCourseManifest, bundleNeedsNewerEngine } from '../../core/courseManifest.js';
import { GamificationMixin } from '../../core/mixins/GamificationMixin.js';
import { LookMixin } from '../../core/mixins/LookMixin.js';
import '../components/ModuleHeroCard.js';
import { moduleLessonRefs, courseProgress } from '../../core/lessonProgressRules.js';
import { iconCheck, iconArrowRight } from '../icons/uiIcons.js';
import { MuseumService } from '../../core/MuseumService.js';
import { IdeaService } from '../../core/IdeaService.js';
import { SkillService } from '../../core/SkillService.js';
import { daysUntil } from '../../core/metacog/misconceptions.js';
import '../components/SkillSheet.js';

/**
 * <course-dashboard>: the page of a course bundle with several modules
 * (route #/course/<bundleId>). Home shows such a bundle as one card
 * (lessonProgressRules.groupShelf()); this page lists its modules, in
 * manifest order, as numbered parts that open the existing module page.
 * Everything is derived from the bundle manifest, the module JSON and
 * lessonProgress rows; nothing new is stored.
 */
export class CourseDashboard extends LookMixin(GamificationMixin(LitElement)) {
  static styles = css`
    :host {
      display: flex;
      flex-direction: column;
      max-width: 1060px;
      margin: 0 auto;
      width: 100%;
      box-sizing: border-box;
      padding: var(--space-4) var(--space-4) var(--space-7);
    }
    module-hero-card { margin-bottom: var(--space-6); }
    .section-title {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      font-family: var(--font-heading);
      font-size: 1.25rem;
      margin: 0 0 var(--space-4);
    }
    .section-title::after {
      content: '';
      flex: 1;
      height: 2px;
      border-radius: 2px;
      background: var(--border-color);
    }
    .part-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: var(--space-3);
      animation: rise 550ms var(--motion-reveal-ease) 200ms both;
    }
    .part-row {
      display: grid;
      grid-template-columns: var(--lesson-num-size) 1fr auto;
      align-items: center;
      gap: var(--space-4);
      padding: var(--space-4) 20px;
      background: var(--bg-surface);
      border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-lg);
      box-shadow: var(--raise-rest, var(--press-1) var(--lip-color));
      color: var(--text-main);
      text-decoration: none;
      transition: transform 120ms, box-shadow 120ms, border-color var(--motion-fast);
    }
    .part-row:hover {
      border-color: var(--raise-hover-rule, var(--primary-color));
      transform: translateY(var(--hover-lift));
      box-shadow: var(--raise-hover, var(--raise-rest, var(--press-1) var(--lip-color)));
    }
    .part-row:active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    .part-row:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
    .part-num {
      width: var(--lesson-num-size);
      height: var(--lesson-num-size);
      border-radius: var(--radius-tile);
      display: grid;
      place-items: center;
      font-family: var(--font-heading);
      font-weight: var(--fw-strong);
      font-size: 1.25rem;
      background: var(--bg-panel);
      border: var(--rule-w-fixed) solid var(--border-hover);
      color: var(--text-main);
    }
    .part-row.done .part-num {
      background: var(--success-bg);
      border-color: var(--accent-teal);
      color: var(--accent-teal);
    }
    .part-row.current .part-num {
      background: var(--primary-color);
      border-color: var(--primary-hover);
      color: var(--on-primary);
      box-shadow: var(--lip-tile) var(--primary-hover);
    }
    .row-text { min-width: 0; display: grid; gap: 6px; }
    .row-kicker {
      font-size: 0.72rem;
      font-weight: var(--fw-heavy);
      letter-spacing: var(--kicker-tracking, 0.12em);
      text-transform: uppercase;
      color: var(--card-kicker, var(--primary-text));
    }
    .row-text h3 {
      margin: 0;
      font-family: var(--font-heading);
      font-size: 1.1rem;
      line-height: 1.25;
    }
    .row-sub {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-3);
      font-size: 0.82rem;
      font-weight: var(--fw-strong);
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }
    .bar {
      position: relative;
      width: 120px;
      height: 6px;
      border-radius: 3px;
      background: var(--meter-track, var(--bg-panel-2));
      overflow: hidden;
    }
    .bar i { position: absolute; inset: 0 auto 0 0; border-radius: inherit; background: var(--meter-fill, var(--primary-color)); }
    .go {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-family: var(--font-heading);
      font-weight: var(--fw-medium);
      font-size: 0.85rem;
      color: var(--primary-text);
      white-space: nowrap;
    }
    .go svg { width: 16px; height: 16px; }
    @keyframes rise { from { opacity: 0; transform: translateY(var(--rise-distance)); } }

    /* plain: the contents page of a book, as on the module page. */
    :host([data-look="plain"]) module-hero-card { margin-bottom: var(--space-7, 3rem); }
    :host([data-look="plain"]) .section-title {
      align-items: baseline;
      font-size: 1.35rem;
      padding-top: var(--space-3);
      border-top: 1px solid var(--rule-strong, var(--text-main));
    }
    :host([data-look="plain"]) .section-title::after { content: none; }
    .section-count {
      margin-left: auto;
      font-family: var(--font-family);
      font-size: 0.8rem;
      font-weight: 500;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }
    :host([data-look="plain"]) .part-list {
      gap: 0;
      background: var(--bg-surface);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-lg);
      box-shadow: var(--raise-rest, none);
      overflow: hidden;
    }
    :host([data-look="plain"]) .part-list > li + li .part-row { border-top: 1px solid var(--rule-soft, var(--border-color)); }
    :host([data-look="plain"]) .part-row {
      position: relative;
      grid-template-columns: 3rem 1fr auto;
      padding: 18px 24px;
      background: none;
      border: 0;
      border-radius: 0;
      box-shadow: none;
      transition: background var(--motion-fast);
    }
    :host([data-look="plain"]) .part-row:hover { transform: none; box-shadow: none; background: var(--bg-panel); }
    :host([data-look="plain"]) .part-row:focus-visible { outline-offset: -3px; }
    :host([data-look="plain"]) .part-row.current::before {
      content: '';
      position: absolute;
      left: 0;
      top: 0;
      bottom: 0;
      width: 3px;
      background: var(--primary-color);
    }
    :host([data-look="plain"]) .part-num,
    :host([data-look="plain"]) .part-row.done .part-num,
    :host([data-look="plain"]) .part-row.current .part-num {
      width: auto;
      height: auto;
      place-items: start;
      background: none;
      border: 0;
      box-shadow: none;
      border-radius: 0;
      font-size: 1.5rem;
      font-weight: 500;
      line-height: 1;
      color: var(--accent-coral);
      font-variant-numeric: lining-nums tabular-nums;
    }
    :host([data-look="plain"]) .part-row.done .part-num { color: var(--success-text); }
    :host([data-look="plain"]) .part-row.done .part-num svg { width: 22px; height: 22px; }
    :host([data-look="plain"]) .row-kicker { font-family: var(--font-family); font-weight: 600; color: var(--text-muted); }
    :host([data-look="plain"]) .row-text h3 { font-size: 1.12rem; font-weight: 600; }
    :host([data-look="plain"]) .row-sub { font-weight: 500; font-size: 0.8rem; }
    :host([data-look="plain"]) .bar { height: 2px; border-radius: 1px; }
    :host([data-look="plain"]) .go { font-family: var(--font-family); font-weight: 600; }

    /* Museum of retired theories (Q-135c S4): a compact row that opens the shelf. */
    .museum-card {
      display: grid; grid-template-columns: 52px minmax(0, 1fr) auto; align-items: center; gap: var(--space-4);
      width: 100%; min-height: 64px; margin: 0 0 var(--space-6); padding: var(--space-3) 20px var(--space-3) var(--space-3);
      font: inherit; text-align: left; cursor: pointer; color: var(--text-main);
      background: var(--museum-wall); border: var(--rule-w) solid var(--museum-wall-rail); border-radius: var(--radius-lg);
      box-shadow: var(--raise-rest, var(--press-1) var(--lip-color));
      transition: transform 120ms, box-shadow 120ms, border-color var(--motion-fast);
    }
    .museum-card:hover { border-color: var(--raise-hover-rule, var(--primary-color)); transform: translateY(var(--hover-lift)); }
    .museum-card:active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    .museum-card:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
    .museum-card .m-title { font-family: var(--font-heading); font-size: 1.1rem; line-height: 1.25; font-weight: var(--heading-weight, 700); }
    :host([data-look="plain"]) .museum-card .m-title { font-family: var(--font-family); font-size: 1.12rem; font-weight: 600; }
    .museum-card svg.case { width: 52px; height: 56px; display: block; overflow: visible; }
    .museum-card .pl { fill: var(--museum-plinth); stroke: var(--museum-plinth-rim); stroke-width: 2; stroke-linejoin: round; }
    .museum-card .glass { fill: var(--museum-glass); stroke: var(--museum-glass-rim); stroke-width: 2; }
    .museum-card .bulb { fill: var(--museum-bulb); stroke: var(--museum-bulb-rim); stroke-width: 2; }
    .museum-card .brass { fill: var(--museum-brass); stroke: var(--museum-brass-rim); stroke-width: 1.5; }
    .museum-card .new {
      display: inline-block; margin-left: var(--space-2); padding: 2px 7px; border-radius: 3px; vertical-align: 2px;
      background: var(--museum-ribbon); color: var(--museum-ribbon-ink); border: 1px solid var(--museum-ribbon-rim);
      font-size: 0.68rem; font-weight: var(--fw-heavy); letter-spacing: 0.08em; text-transform: uppercase;
    }
    :host([data-look="plain"]) .museum-card {
      background: var(--bg-surface); border: 1px solid var(--border-color); border-radius: var(--radius-lg); box-shadow: var(--raise-rest, none);
      grid-template-columns: minmax(0, 1fr) auto; padding: var(--space-4) 24px;
    }
    :host([data-look="plain"]) .museum-card:hover { transform: none; background: var(--bg-panel); }
    :host([data-look="plain"]) .museum-card svg.case { display: none; }
    :host([data-look="plain"]) .museum-card .new { background: none; color: var(--primary-color); border: 1.5px solid currentColor; }
    :host([data-look="comic"]) .museum-card {
      background-color: var(--comic-paper); border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px;
      box-shadow: var(--comic-offset) 0 var(--comic-shadow);
    }
    :host([data-look="comic"]) .museum-card .pl, :host([data-look="comic"]) .museum-card .glass,
    :host([data-look="comic"]) .museum-card .bulb { stroke: var(--comic-ink); }

    /* Ideas I am testing (P-086): the misconception record's counts, in the
       museum card's look, beside it. Not a button: nothing to open. */
    .shelf-row {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
      gap: var(--space-4); margin: 0 0 var(--space-6);
    }
    .shelf-row .museum-card { margin: 0; height: 100%; box-sizing: border-box; }
    .museum-card.ideas-card { cursor: default; grid-template-columns: 52px minmax(0, 1fr); }
    .museum-card.ideas-card:hover { border-color: var(--museum-wall-rail); transform: none; }
    .museum-card.ideas-card:active { transform: none; box-shadow: var(--raise-rest, var(--press-1) var(--lip-color)); }
    .ideas-card .row-next { display: block; margin-top: 2px; font-size: 0.8rem; color: var(--text-muted); }
    :host([data-look="plain"]) .museum-card.ideas-card { grid-template-columns: minmax(0, 1fr); }
    :host([data-look="plain"]) .museum-card.ideas-card:hover { background: var(--bg-surface); border-color: var(--border-color); }

    @media (max-width: 640px) {
      :host { padding: var(--space-3) 0 var(--space-6); }
      .museum-card.ideas-card { grid-template-columns: 44px minmax(0, 1fr); }
      .museum-card { grid-template-columns: 44px minmax(0, 1fr); padding: 12px 15px 12px 10px; gap: var(--space-3); }
      .museum-card svg.case { width: 44px; height: 48px; }
      .museum-card .go { display: none; }
      :host([data-look="plain"]) .museum-card { grid-template-columns: minmax(0, 1fr); padding: 14px 16px; }
      .part-row { grid-template-columns: var(--lesson-num-size-sm) 1fr; padding: 13px 15px; gap: var(--space-3); }
      .part-num { width: var(--lesson-num-size-sm); height: var(--lesson-num-size-sm); border-radius: var(--radius-tile-sm); font-size: 1.05rem; }
      .go { display: none; }
      :host([data-look="plain"]) .part-row { grid-template-columns: 2.25rem 1fr; padding: 14px 16px; }
      :host([data-look="plain"]) .part-num,
      :host([data-look="plain"]) .part-row.done .part-num,
      :host([data-look="plain"]) .part-row.current .part-num { font-size: 1.3rem; }
    }
    @media (prefers-reduced-motion: reduce) {
      .part-list { animation: none; }
      .part-row, .museum-card { transition: none; }
    }
    .error-msg {
      color: var(--error-text);
      background: var(--error-bg);
      padding: var(--space-4);
      border-radius: var(--radius-md);
    }
  `;

  static properties = {
    bundleId: { type: String },
    _needsUpdate: { type: Boolean, state: true },
    profileId: { type: String },
    _course: { type: Object, state: true },
    _byRef: { type: Object, state: true },
    _error: { type: String, state: true },
    _museum: { type: Object, state: true },
    _ideas: { type: Object, state: true },
    _skills: { type: Object, state: true },
  };

  constructor() {
    super();
    this.bundleId = '';
    this.profileId = '';
    this._course = null;
    this._byRef = {};
    this._error = null;
    this._museum = null;
    this._ideas = null;
    this._skills = null;
  }

  updated(changed) {
    if (changed.has('bundleId') || changed.has('profileId')) {
      this._museum = null; this._ideas = null; this._skills = null;
      this._loadMuseum(); this._loadIdeas(); this._loadSkills();
    }
    if (changed.has('bundleId')) this._load();
  }

  /** The museum card's data (core/MuseumService.js); null hides the card. */
  async _loadMuseum() {
    const seq = (this._museumSeq = (this._museumSeq || 0) + 1);
    let m = null;
    try { m = this.bundleId ? await MuseumService.forBundle(this.profileId, this.bundleId) : null; } catch { m = null; }
    if (seq === this._museumSeq) this._museum = m && m.show ? m.data : null;
  }

  /** The ideas card's data (core/IdeaService.js, P-086); null hides the card. */
  async _loadIdeas() {
    const seq = (this._ideasSeq = (this._ideasSeq || 0) + 1);
    let c = null;
    try { c = this.bundleId && this.profileId ? await IdeaService.forBundle(this.profileId, this.bundleId) : null; } catch { c = null; }
    if (seq === this._ideasSeq) this._ideas = c && c.show ? c : null;
  }

  _caseSvg(bulb = true) {
    return html`<svg class="case" viewBox="0 0 52 56" aria-hidden="true">
        <rect class="pl" x="9" y="36" width="34" height="18" rx="1.5"></rect>
        <rect class="pl" x="6" y="32" width="40" height="6" rx="2"></rect>
        <rect class="brass" x="19" y="42" width="14" height="6" rx="1"></rect>
        <rect class="glass" x="11" y="5" width="30" height="27" rx="2"></rect>
        ${bulb ? html`<path class="bulb" d="M26 10 C31 10 34 13 34 17 C34 20 32 22 31 24 L31 27 L21 27 L21 24 C20 22 18 20 18 17 C18 13 21 10 26 10 Z"></path>` : ''}
        <rect class="pl" x="9" y="2" width="34" height="4" rx="1.5"></rect>
      </svg>`;
  }

  /** "Ideas I am testing": held / testing / retired counts and the next re-ask. */
  _ideasCard() {
    const c = this._ideas;
    if (!c) return '';
    const plain = this.look === 'plain';
    const bits = [];
    if (c.held) bits.push(`${c.held} ${plain ? 'under review' : 'on trial'}`);
    if (c.testing) bits.push(`${c.testing} being tested`);
    if (c.retired) bits.push(`${c.retired} retired`);
    const sub = bits.join(' \u00b7 ');
    let next = '';
    if (c.dueNow) next = 'Next re-ask: in today\u2019s practice';
    else if (c.nextReaskAt) {
      const d = daysUntil(c.nextReaskAt);
      next = d === 0 ? 'Next re-ask: in today\u2019s practice' : `Next re-ask: in ${d} ${d === 1 ? 'day' : 'days'}`;
    }
    const name = plain ? 'Ideas under review' : 'Ideas I am testing';
    return html`<div class="museum-card ideas-card" role="group" aria-label="${name}: ${sub}${next ? `. ${next}` : ''}">
      ${this._caseSvg(false)}
      <span class="row-text">
        <span class="row-kicker">${plain ? 'Review' : 'Ideas'}</span>
        <span class="m-title">${name}</span>
        <span class="row-sub">${sub}</span>
        ${next ? html`<span class="row-next">${next}</span>` : ''}
      </span>
    </div>`;
  }

  /** The skills mastery card's data (core/SkillService.js); null hides the card. */
  async _loadSkills() {
    const seq = (this._skillsSeq = (this._skillsSeq || 0) + 1);
    let s = null;
    try { s = this.bundleId ? await SkillService.summaryForBundle(this.profileId, this.bundleId) : null; } catch { s = null; }
    if (seq === this._skillsSeq) this._skills = s && s.show ? s : null;
  }

  _skillsCard() {
    if (!this._skills?.show) return '';
    const title = this._course?.manifest?.title?.en || this._course?.manifest?.title || '';
    return html`<skill-summary-card .summary=${this._skills} .courseTitle=${title}></skill-summary-card>`;
  }

  /** The museum, ideas, and skills cards side by side when any show. */
  _shelfRow() {
    const m = this._museumCard();
    const i = this._ideasCard();
    const s = this._skillsCard();
    if (!m && !i && !s) return '';
    return html`<div class="shelf-row">${m}${i}${s}</div>`;
  }

  async _openMuseum(e) {
    const data = this._museum;
    const opener = e?.currentTarget;
    if (!data) return;
    const { openMuseumSheet } = await import('../components/MuseumSheet.js');
    openMuseumSheet({ data, opener, onClose: () => this._loadMuseum() });
    if (this.profileId) MuseumService.markSeen(this.profileId, this.bundleId);
  }

  _museumCard() {
    const m = this._museum;
    if (!m) return '';
    const plain = this.look === 'plain';
    const bits = [];
    if (m.retired) bits.push(`${m.retired} retired`);
    if (m.held) bits.push(`${m.held} ${plain ? 'under review' : 'on trial'}`);
    const sub = bits.length ? bits.join(' \u00b7 ') : 'See the theories scientists retired';
    const fresh = (m.shelves?.learner || []).some((c) => c.fresh);
    const name = plain ? 'Archive of retired theories' : 'Museum of retired theories';
    return html`<button class="museum-card" type="button" aria-haspopup="dialog" @click=${(e) => this._openMuseum(e)}
        aria-label="${name}: ${sub}${fresh ? ', new' : ''}">
      ${this._caseSvg(true)}
      <span class="row-text">
        <span class="row-kicker">${plain ? 'Archive' : 'Museum'}${fresh ? html`<span class="new">New</span>` : ''}</span>
        <span class="m-title">${name}</span>
        <span class="row-sub">${sub}</span>
      </span>
      <span class="go" aria-hidden="true">Open${iconArrowRight}</span>
    </button>`;
  }

  async _load() {
    const seq = (this._loadSeq = (this._loadSeq || 0) + 1);
    this._course = null;
    this._byRef = {};
    this._error = null;
    this._needsUpdate = false;
    try {
      if (!this.bundleId) throw new Error('No course id provided.');
      const manifest = await loadCourseManifest(this.bundleId);
      if (!manifest) throw new Error(`Course "${this.bundleId}" was not found.`);
      if (await bundleNeedsNewerEngine(this.bundleId)) { if (seq === this._loadSeq) this._needsUpdate = true; return; }
      const paths = (manifest.modules || []).map((rel) => `content/courses/${this.bundleId}/${String(rel).replace(/^\//, '')}`);
      const modules = await Promise.all(paths.map(async (path) => {
        try { return { ...(await ContentLoader.loadJSON('/' + path)), path }; } catch { return null; }
      }));
      if (seq !== this._loadSeq) return;
      const parts = modules.filter(Boolean);
      // The course look and accent, as on the module page.
      LookManager.setCourse(parts[0] || null);
      LookManager.followBundle(this.bundleId, loadCourseManifest);
      const byRef = {};
      if (this.profileId) {
        const rows = await ProgressStore.getAllFromIndex('lessonProgress', 'by_profile', this.profileId);
        for (const r of rows) byRef[String(r.lessonId).replace(/^\//, '')] = r;
      }
      if (seq !== this._loadSeq) return;
      this._byRef = byRef;
      this._course = { manifest, parts };
    } catch (err) {
      if (seq !== this._loadSeq) return;
      LookManager.setCourse(null);
      this._error = err.message;
    }
  }

  render() {
    if (this._needsUpdate) return html`<needs-update-notice></needs-update-notice>`;
    if (this._error) return html`<div class="error-msg">Error loading course: ${this._error}</div>`;
    if (!this._course) return html`<app-loader label="Loading course..."></app-loader>`;

    const { manifest, parts } = this._course;
    const expand = CourseSourceManager.expandRef.bind(CourseSourceManager);
    const partRefs = parts.map((m) => moduleLessonRefs(m, this.bundleId, expand));
    const { done, total, next } = courseProgress(partRefs, this._byRef);
    const at = next || { moduleIndex: 0, lessonIndex: 0 };
    const atPart = parts[at.moduleIndex];
    const atRef = partRefs[at.moduleIndex]?.[at.lessonIndex];
    const lessonTitle = atPart?.lessons?.[at.lessonIndex]?.title?.en || `Lesson ${at.lessonIndex + 1}`;
    const verb = !next ? 'Review' : (this._byRef[atRef]?.currentIndex > 0 ? 'Continue' : 'Start');
    const title = manifest.title?.en || manifest.title || this.bundleId;
    const subject = manifest.subject ? String(manifest.subject).charAt(0).toUpperCase() + String(manifest.subject).slice(1) : '';
    const plain = this.look === 'plain';
    const kicker = [subject, gradeLabel(manifest.grade), `${parts.length} parts`].filter(Boolean).join(' \u00b7 ');

    return html`
      <module-hero-card
        primary
        .kicker=${kicker}
        .heading=${title}
        .tagline=${manifest.description?.en || (typeof manifest.description === 'string' ? manifest.description : '')}
        .progress=${total ? done / total : 0}
        .done=${done}
        .total=${total}
        .ctaLabel=${atRef ? `${verb}: ${lessonTitle}` : ''}
        .ctaHref=${atRef ? `#/lesson/${atRef}?module=${encodeURIComponent(atPart.path)}` : ''}
        .coverSeed=${`course:${this.bundleId}`}
        .coverSubject=${subject}
      ></module-hero-card>

      ${this._shelfRow()}
      <h2 class="section-title">${plain ? 'Contents' : 'Parts'}${plain ? html`<span class="section-count">${parts.length} parts</span>` : ''}</h2>
      <ol class="part-list">
        ${parts.map((m, index) => {
          const refs = partRefs[index];
          const n = refs.length;
          const partDone = refs.filter((r) => this._byRef[r]?.completed).length;
          const complete = n > 0 && partDone === n;
          const current = !!next && index === at.moduleIndex;
          const started = partDone > 0 || refs.some((r) => this._byRef[r]);
          const status = complete ? 'Completed' : current ? 'Up next' : started ? 'In progress' : 'Not started';
          const go = complete ? 'Review' : started ? 'Resume' : 'Open';
          const partTitle = m.title?.en || m.title || `Part ${index + 1}`;
          const pct = n ? Math.round((partDone / n) * 100) : 0;
          return html`
            <li>
              <a href="#/module/${m.path}"
                 class="part-row ${complete ? 'done' : ''} ${current ? 'current' : ''}"
                 aria-label="Part ${index + 1}: ${partTitle}, ${partDone} of ${n} lessons done, ${status}">
                <span class="part-num" aria-hidden="true">${complete ? iconCheck : plain ? String(index + 1).padStart(2, '0') : index + 1}</span>
                <span class="row-text">
                  <span class="row-kicker">Part ${index + 1} \u00b7 ${status}</span>
                  <h3>${partTitle}</h3>
                  <span class="row-sub">
                    <span>${partDone ? `${partDone} of ${n} lessons done` : `${n} ${n === 1 ? 'lesson' : 'lessons'}`}</span>
                    ${partDone ? html`<span class="bar" aria-hidden="true"><i style="width: ${pct}%"></i></span>` : ''}
                  </span>
                </span>
                <span class="go" aria-hidden="true">${go}${iconArrowRight}</span>
              </a>
            </li>
          `;
        })}
      </ol>
      ${!parts.length ? html`<p>No parts found in this course.</p>` : ''}
    `;
  }
}

customElements.define('course-dashboard', CourseDashboard);
