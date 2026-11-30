import '../LookSlots.js';
import { LitElement, html, css } from 'lit';
import { LessonModeMixin } from '../../../core/mixins/LessonModeMixin.js';
import { GamificationMixin } from '../../../core/mixins/GamificationMixin.js';
import { parentStyles, relTime, fmtDuration, scoreTone, freshLine } from './parentStyles.js';
import { LookMixin } from '../../../core/mixins/LookMixin.js';
import { iconLessonDone, iconBookOpen, iconClipboard, iconStar, iconCheck, iconInfo, iconHeart } from '../../icons/uiIcons.js';
import { tr, trn } from '../../../core/i18nProvider.js';

const PAGE = 6; // rows shown before "Show all N"

/**
 * Progress tab: the details for one child. Notes first (plain language), then
 * the last 7 days, tests with a per-subject average, and every lesson touched.
 * Data comes from ParentAnalytics.details() (full lists); this file only
 * renders it. Long lists show the first PAGE rows with a "Show all N"
 * toggle; lessons can be filtered (All / Finished / In progress) and
 * searched, tests filtered by subject. Rows hidden by any of that carry
 * the 'off' class, which print undoes, so a printed report lists all rows.
 */
export class ParentProgress extends LookMixin(GamificationMixin(LessonModeMixin(LitElement))) {
  static properties = {
    profile: { type: Object },
    details: { type: Object },
    /** ParentAnalytics.freshness() for this child, and the deviceIds connected now. */
    freshness: { type: Object },
    online: { attribute: false },
    _lessonFilter: { state: true },
    _query: { state: true },
    _lessonsAll: { state: true },
    _testsAll: { state: true },
    _subject: { state: true },
  };

  constructor() {
    super();
    this._resetView();
  }

  _resetView() {
    this._lessonFilter = 'all';
    this._query = '';
    this._lessonsAll = false;
    this._testsAll = false;
    this._subject = null;
  }

  willUpdate(changed) {
    // A different child (or a reload) starts from the default view.
    if (changed.has('profile') && changed.get('profile')?.profileId !== this.profile?.profileId) this._resetView();
  }

  static styles = [parentStyles, css`
    .fresh-head {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2) var(--space-5);
      margin: calc(-1 * var(--space-2)) 0 var(--space-5);
      padding: var(--space-3) var(--space-4);
      border-radius: var(--radius-md);
      background: var(--bg-panel);
    }
    @media print { .fresh-head { background: none; padding: 0; } }
    .notes { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); gap: var(--space-4); }
    .note { display: flex; gap: var(--space-3); align-items: flex-start; padding: var(--space-4); }
    .note .row-icon { width: 36px; height: 36px; }
    .note.good .row-icon { background: var(--success-bg); color: var(--success-text); }
    .note.focus .row-icon { background: var(--warn-bg); color: var(--warn-text); }
    .note.info .row-icon { background: var(--info-bg); color: var(--info-text); }
    .note-title { font-weight: var(--fw-heavy); font-size: 0.95rem; line-height: 1.3; }
    .note-text { margin-top: 3px; font-size: 0.86rem; color: var(--text-muted); line-height: 1.45; }
    .idea-list { margin: 4px 0 0; padding-left: 1.2rem; font-size: 0.9rem; color: var(--text-main); line-height: 1.5; }
    .idea-list .idea-n { color: var(--text-muted); font-size: 0.82rem; }

    /* Last 7 days: one column per day, bar height = XP that day. */
    .week { display: grid; grid-template-columns: repeat(7, 1fr); gap: var(--space-2); align-items: end; height: 150px; }
    .day { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 6px; height: 100%; min-width: 0; }
    .day-xp { font-size: 0.75rem; font-weight: var(--fw-heavy); color: var(--text-muted); min-height: 1em; }
    .bar-track { flex: 1; width: 100%; max-width: 44px; display: flex; align-items: flex-end; border-radius: 10px; background: var(--bg-panel); overflow: hidden; }
    .bar { display: block; width: 100%; background: var(--primary-color); border-radius: 10px 10px 0 0; min-height: 0; }
    .day.today .bar { background: var(--accent-teal); }
    /* plain: a printed bar chart, square-ended bars on a hairline base. */
    :host([data-look="plain"]) .bar-track { border-radius: var(--radius-xs); }
    :host([data-look="plain"]) .bar { border-radius: var(--radius-xs) var(--radius-xs) 0 0; }
    .day-label { font-size: 0.78rem; font-weight: var(--fw-strong); color: var(--text-muted); }
    .day.today .day-label { color: var(--text-main); }
    .week-foot { margin-top: var(--space-4); font-size: 0.85rem; color: var(--text-muted); }
    .week-foot.surprise-foot { margin-top: var(--space-1); }

    .two { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: var(--space-5); align-items: start; }
    @media (max-width: 860px) { .two { grid-template-columns: minmax(0, 1fr); } }
    .two .section { margin-bottom: 0; }

    .subj { display: flex; flex-direction: column; gap: var(--space-4); }
    .subj-row { display: grid; grid-template-columns: 1fr auto; gap: 6px var(--space-3); align-items: center; }
    .subj-name { font-weight: var(--fw-heavy); font-size: 0.92rem; }
    .subj-val { font-weight: var(--fw-heavy); font-size: 0.92rem; }
    .subj-track { grid-column: 1 / -1; height: 10px; border-radius: var(--radius-pill); background: var(--bg-panel-2); overflow: hidden; }
    .subj-fill { display: block; height: 100%; border-radius: inherit; }
    .subj-fill.good { background: var(--accent-teal); }
    .subj-fill.ok { background: var(--accent-gold); }
    .subj-fill.low { background: var(--accent-coral); }
    .subj-count { grid-column: 1 / -1; margin-top: -2px; font-size: 0.78rem; color: var(--text-muted); }

    button.subj-row {
      width: calc(100% + 2 * var(--space-2));
      margin: calc(-1 * var(--space-2));
      padding: var(--space-2);
      border: var(--rule-w) solid transparent;
      border-radius: var(--radius-sm);
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    button.subj-row:hover { background: var(--bg-panel); }
    button.subj-row:focus-visible { outline: var(--focus-ring); outline-offset: 0; }
    button.subj-row[aria-pressed="true"] { border-color: var(--primary-color); background: var(--primary-light); }

    .stars { margin-right: 2px; flex: none; }
    .score { text-align: right; flex: none; }
    .score .row-meta { margin-top: 3px; }

    /* Row meta: each phrase stays whole; a narrow row breaks between
       phrases, never inside one. */
    .row-meta .m { white-space: nowrap; }
    .row-meta .m + .m::before { content: ' \\00b7  '; }

    /* List tools: filter chips, a segmented control, search, show all. */
    .tools { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--space-3) var(--space-4); margin-bottom: var(--space-3); }
    .tools > * { min-width: 0; }
    .tools .chips { flex: 1 1 100%; }
    .tools [role="search"] { flex: 1 1 260px; max-width: 420px; }
    .chips { display: flex; gap: var(--space-2); flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; padding: 3px; margin: -3px; }
    .chips::-webkit-scrollbar { display: none; }
    .fchip {
      flex: none;
      min-height: 36px;
      padding: 0 var(--space-3);
      border-radius: var(--radius-pill);
      border: var(--rule-w) solid var(--border-color);
      background: var(--bg-surface);
      color: var(--text-main);
      font: inherit;
      font-weight: var(--fw-heavy);
      font-size: 0.82rem;
      white-space: nowrap;
      cursor: pointer;
      position: relative;
    }
    /* 36px chip, 44px tap target. */
    .fchip::after { content: ''; position: absolute; inset: -4px 0; }
    .fchip:hover { border-color: var(--border-hover); }
    .fchip:focus-visible { outline: var(--focus-ring); outline-offset: 1px; }
    .fchip[aria-pressed="true"] { border-color: var(--primary-color); background: var(--primary-light); color: var(--primary-text); }

    .seg {
      display: inline-grid;
      grid-auto-flow: column;
      grid-auto-columns: 1fr;
      gap: 3px;
      padding: 4px;
      border-radius: var(--radius-md);
      background: var(--bg-panel);
      border: var(--rule-w) solid var(--border-color);
      max-width: 100%;
    }
    .seg button {
      min-height: 40px;
      padding: 0 var(--space-3);
      border: var(--rule-w) solid transparent;
      border-radius: var(--radius-sm);
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-weight: var(--fw-heavy);
      font-size: 0.85rem;
      white-space: nowrap;
      cursor: pointer;
    }
    .seg button:hover { color: var(--text-main); }
    .seg button:focus-visible { outline: var(--focus-ring); outline-offset: 1px; }
    .seg button[aria-pressed="true"] { background: var(--bg-surface); color: var(--text-main); border-color: var(--border-color); box-shadow: var(--lip) var(--lip-color); }
    .seg .n { margin-left: 4px; font-weight: var(--fw-strong); color: var(--text-muted); }

    .search-head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-3); margin-bottom: var(--space-2); }
    .search-label { display: block; font-weight: var(--fw-heavy); font-size: 0.9rem; }
    .search {
      width: 100%;
      min-height: 44px;
      padding: 0 var(--space-3);
      border-radius: var(--radius-sm);
      border: var(--rule-w) solid var(--border-color);
      background: var(--bg-base);
      color: var(--text-main);
      font: inherit;
      font-size: 0.95rem;
    }
    .search::placeholder { color: var(--text-muted); }
    .search:focus-visible { outline: var(--focus-ring); outline-offset: 0; }
    .count { font-size: 0.8rem; color: var(--text-muted); white-space: nowrap; }

    .off { display: none; }
    .more-row { display: flex; justify-content: center; margin-top: var(--space-3); }
    .nomatch { display: flex; flex-direction: column; align-items: center; gap: var(--space-2); overflow-wrap: anywhere; }

    @media (max-width: 600px) {
      /* nowrap matters: a wrapping column flexbox sizes its line to the
         widest item, which let the chip row push the page sideways. */
      .tools { flex-direction: column; flex-wrap: nowrap; align-items: stretch; }
      .tools .chips { flex: none; }
      .tools [role="search"] { max-width: none; flex: none; }
      .seg { display: grid; }
      .chips { -webkit-mask-image: linear-gradient(to right, black calc(100% - 28px), transparent); mask-image: linear-gradient(to right, black calc(100% - 28px), transparent); padding-right: 28px; }
      .seg button { padding: 0 var(--space-2); }
      .row { align-items: flex-start; }
      .row > .stars, .row > .chip, .row > .score { margin-top: 2px; }
    }

    /* Print: every row, whatever the filters, toggles or search say. */
    @media print {
      .row.off { display: flex !important; }
      ul.off { display: block !important; }
      .tools, .more-row, .nomatch, .hint { display: none !important; }
      button.subj-row[aria-pressed="true"] { border-color: transparent; background: none; }
    }
  `];

  _meta(...parts) {
    return parts.filter(Boolean).map((t) => html`<span class="m">${t}</span>`);
  }

  _onSearchKey(e) {
    if (e.key === 'Escape' && this._query) {
      e.preventDefault();
      e.stopPropagation();
      this._query = '';
    }
  }

  _clearLessonFilters() {
    this._query = '';
    this._lessonFilter = 'all';
    this.updateComplete.then(() => this.renderRoot.querySelector('#ls-search')?.focus());
  }

  _setSubject(subj) {
    this._subject = this._subject === subj ? null : subj;
    this._testsAll = false;
  }

  _moreBtn(total, all, toggle, noun) {
    if (total <= PAGE) return '';
    return html`<div class="more-row"><button class="link-btn" aria-expanded="${all ? 'true' : 'false'}" @click="${toggle}">${all ? `Show fewer ${noun}` : `Show all ${total} ${noun}`}</button></div>`;
  }

  _tests(d) {
    const subjects = [...new Set(d.tests.map((t) => t.subject))];
    const multi = subjects.length > 1;
    const subj = multi && subjects.includes(this._subject) ? this._subject : null;
    const shown = d.tests.filter((t) => !subj || t.subject === subj);
    const limit = this._testsAll ? Infinity : PAGE;
    const visible = new Set(shown.slice(0, limit));
    return html`
      <section class="section" aria-labelledby="ts-h">
        <div class="section-head"><div><h2 id="ts-h">Tests</h2><p class="lede">Latest results first.</p></div></div>
        ${multi ? html`
          <div class="tools">
            <div class="chips" role="group" aria-label="Filter tests by subject">
              <button class="fchip" aria-pressed="${subj ? 'false' : 'true'}" @click="${() => { this._subject = null; this._testsAll = false; }}">All</button>
              ${subjects.map((x) => html`<button class="fchip" aria-pressed="${subj === x ? 'true' : 'false'}" @click="${() => this._setSubject(x)}">${x}</button>`)}
            </div>
          </div>` : ''}
        ${d.tests.length ? html`
          <ul class="card flush rows">${d.tests.map((t) => html`
            <li class="row ${visible.has(t) ? '' : 'off'}">
              <span class="row-icon test">${iconClipboard}</span>
              <div class="row-main"><div class="row-title">${t.title}</div><div class="row-meta">${this._meta(multi && !subj ? t.subject : '', relTime(t.at), t.durationMins ? `${t.durationMins} min` : '')}</div></div>
              <div class="score"><span class="chip ${scoreTone(t.pct)}">${t.pct}%</span><div class="row-meta">${t.score} of ${t.max}</div></div>
            </li>`)}
          </ul>
          ${this._moreBtn(shown.length, this._testsAll, () => { this._testsAll = !this._testsAll; }, subj ? `${subj} tests` : 'tests')}` : html`<div class="empty">No tests finished yet.</div>`}
      </section>`;
  }

  _subjects(d) {
    const multi = d.subjects.length > 1;
    const row = (s) => html`
      <span class="subj-name">${s.subject}</span><span class="subj-val">${s.score}%</span>
      <span class="subj-track"><span class="subj-fill ${scoreTone(s.score)}" style="width:${s.score}%"></span></span>
      <span class="subj-count">${s.count} test${s.count === 1 ? '' : 's'}${multi ? html`<span class="hint">${this._subject === s.subject ? ' · showing in Tests' : ' · tap to show in Tests'}</span>` : ''}</span>`;
    return html`
      <section class="section" aria-labelledby="sb-h">
        <div class="section-head"><div><h2 id="sb-h">By subject</h2><p class="lede">Average test score.</p></div></div>
        ${d.subjects.length ? html`
          <div class="card subj">${d.subjects.map((s) => multi
            ? html`<button class="subj-row" aria-pressed="${this._subject === s.subject ? 'true' : 'false'}" @click="${() => this._setSubject(s.subject)}">${row(s)}</button>`
            : html`<div class="subj-row">${row(s)}</div>`)}
          </div>` : html`<div class="empty">Shows once a test is finished.</div>`}
      </section>`;
  }

  _lessons(d) {
    const all = d.lessons;
    const done = all.filter((l) => l.completed).length;
    const q = this._query.trim().toLowerCase();
    const f = this._lessonFilter;
    const shown = all.filter((l) => (f === 'all' || (f === 'done') === l.completed) && (!q || l.title.toLowerCase().includes(q)));
    const visible = new Set(shown.slice(0, this._lessonsAll ? Infinity : PAGE));
    const seg = [['all', 'All', all.length], ['done', 'Finished', done], ['open', 'In progress', all.length - done]];
    const narrowed = q || f !== 'all';
    return html`
      <section class="section" aria-labelledby="ls-h">
        <div class="section-head"><div><h2 id="ls-h">Lessons</h2><p class="lede">Most recent first.${this.look === 'plain' ? '' : ' Stars: 3 = every question right first time.'}</p></div></div>
        ${all.length ? html`
          <div class="tools">
            ${done && done < all.length ? html`
              <div class="seg" role="group" aria-label="Show lessons">
                ${seg.map(([id, label, n]) => html`<button aria-pressed="${f === id ? 'true' : 'false'}" @click="${() => { this._lessonFilter = id; this._lessonsAll = false; }}">${label}<span class="n">${n}</span></button>`)}
              </div>` : ''}
            ${all.length > 8 ? html`
              <div role="search">
                <div class="search-head"><label class="search-label" for="ls-search">Find a lesson</label><span class="count" role="status" aria-live="polite">${narrowed ? `Showing ${shown.length} of ${all.length}` : ''}</span></div>
                <input id="ls-search" class="search" type="search" autocomplete="off" spellcheck="false" placeholder="Search by lesson name"
                  .value="${this._query}" @input="${(e) => { this._query = e.target.value; this._lessonsAll = false; }}" @keydown="${this._onSearchKey}" />
              </div>` : ''}
          </div>
          ${shown.length ? '' : html`<div class="empty nomatch"><span>${q ? `No lesson matches "${this._query.trim()}"` : 'No lessons here.'}</span><button class="link-btn" @click="${this._clearLessonFilters}">Clear filters</button></div>`}
          <ul class="card flush rows ${shown.length ? '' : 'off'}">${all.map((l) => html`
            <li class="row ${visible.has(l) ? '' : 'off'}">
              <span class="row-icon ${l.completed ? 'done' : ''}">${l.completed ? iconLessonDone : iconBookOpen}</span>
              <div class="row-main"><div class="row-title">${l.title}</div><div class="row-meta">${this._meta(l.completed ? 'Finished' : 'In progress', relTime(l.at), l.timeMs ? fmtDuration(l.timeMs) : '')}</div></div>
              ${l.completed ? (l.stars && this.look !== 'plain' ? this._stars(l.stars) : '') : html`<span class="chip">Started</span>`}
            </li>`)}
          </ul>
          ${this._moreBtn(shown.length, this._lessonsAll, () => { this._lessonsAll = !this._lessonsAll; }, narrowed ? 'matching lessons' : 'lessons')}` : html`<div class="empty">No lessons started yet.</div>`}
      </section>`;
  }

  _stars(n) {
    return html`<span class="stars" aria-label="${n} of 3 stars">${[0, 1, 2].map((i) => html`<span class="${i < n ? '' : 'off'}">${iconStar(i < n)}</span>`)}</span>`;
  }

  /** With gamification off the bars just mark the active days, no XP. */
  _weekPlain(d) {
    return html`
      <section class="section" aria-labelledby="wk-h">
        <div class="section-head"><div>
          <h2 id="wk-h">The last 7 days</h2>
          <p class="lede">Days with any lesson or test activity.</p>
        </div></div>
        <div class="card">
          <div class="week" role="img" aria-label="${d.week.map((x) => `${x.label} ${x.active ? 'active' : 'no activity'}`).join(', ')}">
            ${d.week.map((x) => html`
              <div class="day ${x.today ? 'today' : ''}">
                <span class="day-xp"></span>
                <span class="bar-track"><span class="bar" style="height:${x.active ? 100 : 0}%"></span></span>
                <span class="day-label">${x.today ? 'Today' : x.label}</span>
              </div>`)}
          </div>
          <div class="week-foot">Active on ${d.activeDays} of 7 days</div>
          ${this._surpriseLine(d)}
        </div>
      </section>`;
  }

  /** C2: "This week: 3 surprises found, 1 cracked." Counts only, never the questions. */
  _surpriseLine(d) {
    const c = d.surprises;
    if (!c || !c.any) return '';
    return html`<div class="week-foot surprise-foot" title="${tr('surprise.parent.help', 'A surprise card is saved when your child felt sure of an answer and it was wrong. It cracks when they answer it right a few days later.')}">${
      trn('surprise.parent.week', c.found, 'This week: 1 surprise found, {cracked} cracked.', 'This week: {n} surprises found, {cracked} cracked.', { cracked: c.cracked })}</div>`;
  }

  _week(d) {
    if (!this.gamified) return this._weekPlain(d);
    const max = Math.max(10, ...d.week.map((x) => x.xp));
    const total = d.week.reduce((s, x) => s + x.xp, 0);
    return html`
      <section class="section" aria-labelledby="wk-h">
        <div class="section-head"><div>
          <h2 id="wk-h">The last 7 days</h2>
          <p class="lede">XP earned each day. Every lesson step and test answer earns some.</p>
        </div></div>
        <div class="card">
          <div class="week" role="img" aria-label="${d.week.map((x) => `${x.label} ${x.xp} XP`).join(', ')}">
            ${d.week.map((x) => html`
              <div class="day ${x.today ? 'today' : ''}">
                <span class="day-xp">${x.xp || ''}</span>
                <span class="bar-track"><span class="bar" style="height:${Math.round((x.xp / max) * 100)}%"></span></span>
                <span class="day-label">${x.today ? 'Today' : x.label}</span>
              </div>`)}
          </div>
          <div class="week-foot">${total} XP this week · active on ${d.activeDays} of 7 days</div>
          ${this._surpriseLine(d)}
        </div>
      </section>`;
  }

  /** Freshness head (parent-device design sec 6.1): last activity, and when
   *  the rows last came from the child's device. Nothing when neither is known. */
  _freshHead() {
    const f = this.freshness;
    const line = freshLine(f, this.online);
    if (!f?.lastActivity && !line) return '';
    return html`
      <div class="fresh-head" role="group" aria-label="How up to date this is">
        ${f?.lastActivity ? html`<p class="fresh"><span class="dot" aria-hidden="true"></span><span>Last activity ${relTime(f.lastActivity)}.</span></p>` : ''}
        ${line ? html`<p class="fresh ${line.tone}"><span class="dot" aria-hidden="true"></span><span>${line.text}</span></p>` : ''}
      </div>`;
  }

  render() {
    const d = this.details;
    const name = this.profile?.name || 'Your child';
    if (!d) return html`<app-loader size="48" label="Loading..."></app-loader>`;
    const nothing = !d.tests.length && !d.lessons.length;
    if (nothing) {
      return html`${this._freshHead()}<div class="empty"><strong>No activity yet</strong>When ${name} starts lessons or takes a test, their progress shows up here.</div>`;
    }
    const noteIcon = { good: iconHeart, focus: iconInfo, info: iconCheck };
    return html`
      ${this._freshHead()}
      ${d.notes.length ? html`
        <section class="section" aria-labelledby="nt-h">
          <div class="section-head"><div><h2 id="nt-h">Things to notice</h2></div></div>
          <div class="notes">${d.notes.map((n) => html`
            <div class="card note ${n.tone}">
              <span class="row-icon">${noteIcon[n.tone] || iconInfo}</span>
              <div><div class="note-title">${n.title}</div>${n.text ? html`<div class="note-text">${n.text}</div>` : ''}</div>
            </div>`)}
          </div>
        </section>` : ''}

      ${this._week(d)}

      <div class="two section">
        ${this._tests(d)}
        ${this._subjects(d)}
      </div>

      ${this._checks(d)}

      ${this._thinking(d)}

      ${this._ideas(d)}

      ${this._lessons(d)}
    `;
  }

  /** C1: "Mixtures check: sure on 4, right on 2 (27 Nov)." The latest check per chapter, numbers only. */
  _checks(d) {
    const list = Array.isArray(d.checks) ? d.checks : [];
    if (!list.length) return '';
    const day = (t) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    return html`
      <section class="section" aria-labelledby="ck-h">
        <div class="section-head"><div><h2 id="ck-h">${tr('check.parent_title', 'Chapter checks')}</h2>
          <p class="lede">${tr('check.parent_lede', 'The latest 2-minute check for each chapter. Sure = they said they were sure; right = how many of those they got right.')}</p></div></div>
        <ul class="card flush rows">${list.map((c) => html`
          <li class="row">
            <span class="row-icon test">${iconCheck}</span>
            <div class="row-main"><div class="row-title">${tr('check.parent_line', '{chapter} check: sure on {sure}, right on {sureRight} ({date}).',
              { chapter: c.chapterTitle, sure: c.sure, sureRight: c.sureRight, date: day(c.at) })}</div></div>
          </li>`)}
        </ul>
      </section>`;
  }

  /** Ideas being worked on (P-086): wrong ideas the record holds, per subject, in plain words. */
  _ideas(d) {
    const list = Array.isArray(d.ideas) ? d.ideas : [];
    if (!list.length) return '';
    const n = (x, one, many) => `${x} ${x === 1 ? one : many}`;
    const shortDay = (iso) => { const t = new Date(`${iso}T12:00:00`); return Number.isNaN(t.getTime()) ? iso : t.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); };
    return html`
      <section class="section" aria-labelledby="id-h">
        <div class="section-head"><div><h2 id="id-h">Ideas being worked on</h2></div></div>
        <div class="notes">${list.map((g) => {
          const first = g.weeks.find((w) => w.held + w.retired > 0) || g.weeks[g.weeks.length - 1];
          const last = g.weeks[g.weeks.length - 1];
          const trend = first && last && first !== last
            ? `Week of ${shortDay(first.week)}: ${first.held} held, ${first.retired} retired. Now: ${last.held} held, ${last.retired} retired.`
            : '';
          return html`
          <div class="card note info"><div>
            <div class="note-title">${g.subject}</div>
            <div class="note-text">${[g.held ? n(g.held, 'wrong idea still held', 'wrong ideas still held') : '',
              g.testing ? `${g.testing} being tested again` : '',
              g.retired ? `${g.retired} given up after a later right answer` : ''].filter(Boolean).join('; ')}.
              ${trend}</div>
            ${g.top.length ? html`
              <div class="note-text">Most often:</div>
              <ul class="idea-list">${g.top.map((t) => html`<li>${t.label} <span class="idea-n">(${n(t.items, 'question', 'questions')})</span></li>`)}</ul>` : ''}
          </div></div>`;
        })}</div>
      </section>`;
  }

  /** Thinking-layer measurement (Q-135a S3). Local data only; plain words, small samples said plainly. */
  _thinking(d) {
    const t = d.thinking;
    if (!t || !t.hasData) return '';
    const pctOf = (x) => (x.n ? `${Math.round((x.right / x.n) * 100)}% of ${x.n}` : 'none yet');
    const enough = t.arms && t.arms.detour.n >= 5 && t.arms.control.n >= 5;
    return html`
      <section class="section" aria-labelledby="th-h">
        <div class="section-head"><div><h2 id="th-h">How the thinking prompts are working</h2></div></div>
        <div class="card note info"><div>
          ${t.arms ? html`
            <div class="note-title">Questions asked again days later</div>
            <div class="note-text">With a side trip after a miss: ${pctOf(t.arms.detour)} right. Without one: ${pctOf(t.arms.control)} right.
              ${enough ? '' : ' Too few so far to say which helps.'}</div>` : ''}
          ${t.modules.map((m) => html`
            <div class="note-title">${m.title ? `Module check: ${m.title}` : 'Module check'}</div>
            <div class="note-text">${m.entry ? `First: ${m.entry.score} of ${m.entry.total}.` : ''} ${m.end ? `Last: ${m.end.score} of ${m.end.total}.` : 'Last check not taken yet.'}</div>`)}
          ${t.gap ? html`
            <div class="note-title">Guess against result</div>
            <div class="note-text">${Math.abs(t.gap.meanGap) < 0.5 ? 'Their guesses matched their results.'
              : t.gap.meanGap > 0 ? 'They tended to expect more than they got.' : 'They tended to get more than they expected.'}</div>` : ''}
        </div></div>
      </section>`;
  }
}
customElements.define('parent-progress', ParentProgress);
