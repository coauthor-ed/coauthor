import '../LookSlots.js';
import { LitElement, html, css } from 'lit';
import { LessonModeMixin } from '../../../core/mixins/LessonModeMixin.js';
import { GamificationMixin } from '../../../core/mixins/GamificationMixin.js';
import { btn3dStyles } from '../../sharedStyles.js';
import { parentStyles, relTime, scoreTone, freshLine } from './parentStyles.js';
import { iconLessonDone, iconStar, iconFlame, iconClock, iconClipboard, iconArrowRight, iconBookOpen } from '../../icons/uiIcons.js';
import { gradeLabel } from '../../../core/gradeLabel.js';
import { LookMixin } from '../../../core/mixins/LookMixin.js';

/**
 * Overview tab: one compact at-a-glance card per child on this device (a
 * stat strip of lessons done, stars, streak and time, then the latest three
 * things they did). The card head opens the Progress tab for that child
 * ('parent-open-child'). Profiles with no activity at all share one small
 * "Not started yet" card instead of a card full of zeros. Under each head,
 * when the child's rows come from another device, the freshness line
 * ("Last synced with ... Open CoAuthor on it to update.").
 */
export class ParentOverview extends LookMixin(GamificationMixin(LessonModeMixin(LitElement))) {
  static properties = {
    profiles: { type: Array },
    summaries: { type: Object },
    /** { profileId: ParentAnalytics.freshness() } */
    freshness: { type: Object },
    /** Set of deviceIds connected right now (for "Connected to ... now"). */
    online: { attribute: false },
  };

  static styles = [btn3dStyles, parentStyles, css`
    .kids { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr)); gap: var(--space-4); }
    .kid { display: flex; flex-direction: column; gap: var(--space-4); padding: var(--space-4); }

    /* The head is the card's one action: it opens Progress for this child. */
    .kid-head {
      position: relative;
      display: flex;
      align-items: center;
      gap: var(--space-3);
      min-height: 52px;
      margin: calc(-1 * var(--space-2));
      padding: var(--space-2);
      border-radius: var(--radius-md);
      cursor: pointer;
    }
    .kid-head:hover { background: var(--bg-panel); }
    .kid-head:focus-within { outline: var(--focus-ring); outline-offset: 0; }
    /* The name is the real button; its ::after stretches over the whole
       head so the avatar and the arrow are part of the tap target. */
    .open {
      padding: 0;
      border: none;
      background: none;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
      overflow-wrap: anywhere;
    }
    .open::after { content: ''; position: absolute; inset: 0; border-radius: inherit; }
    .open:focus-visible { outline: none; }
    .kid-id { flex: 1; min-width: 0; }
    .avatar {
      display: inline-grid;
      place-items: center;
      flex: none;
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: var(--primary-color);
      color: var(--on-primary);
      font-family: var(--font-heading);
      font-weight: var(--heading-weight);
      font-size: 1.15rem;
      box-shadow: var(--lip) var(--lip-color);
    }
    :host([data-lesson-mode="story"]) .avatar { background: var(--accent-gold); color: var(--opt-key-ink); border: var(--rule-w) solid var(--border-color); }
    .kid-name { font-size: 1.15rem; overflow-wrap: anywhere; }
    .kid-meta { margin-top: 2px; font-size: 0.82rem; color: var(--text-muted); }
    .go {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      flex: none;
      font-size: 0.85rem;
      font-weight: var(--fw-heavy);
      color: var(--primary-text);
      white-space: nowrap;
    }
    .go svg { width: 16px; height: 16px; }

    /* Stat strip: one compact row of inline stats. */
    .strip {
      list-style: none;
      margin: 0;
      padding: var(--space-2) var(--space-3);
      display: flex;
      flex-wrap: wrap;
      gap: 6px var(--space-4);
      border-radius: var(--radius-md);
      background: var(--bg-panel);
    }
    .strip li { display: inline-flex; align-items: center; gap: 6px; font-size: 0.85rem; color: var(--text-muted); white-space: nowrap; }
    .strip b { font-family: var(--font-heading); font-weight: var(--heading-weight); font-size: 1.05rem; color: var(--text-main); }
    .strip li.nil b { color: var(--text-muted); }
    .si { display: inline-flex; }
    .si svg { width: 16px; height: 16px; }
    .si.star { color: var(--accent-gold); }
    .si.flame { color: var(--accent-coral); }
    .si.lesson { color: var(--accent-teal); }
    .si.time { color: var(--accent-blue); }
    .strip li.nil .si { color: var(--text-muted); }

    .recent { display: flex; flex-direction: column; gap: var(--space-2); min-width: 0; }
    .recent .rows { border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md); overflow: hidden; }
    .recent .row { padding: var(--space-2) var(--space-3); min-height: 52px; gap: var(--space-3); }
    .recent .row-icon { width: 32px; height: 32px; border-radius: 10px; }
    .recent .row-icon svg { width: 18px; height: 18px; }
    .recent .row-title { font-size: 0.9rem; }
    .recent .row-meta { font-size: 0.78rem; }
    .quiet { margin: 0; font-size: 0.88rem; color: var(--text-muted); }

    /* One child: use the width. Head and stats on the left, recent on the
       right, instead of a lonely half-width card. */
    @media (min-width: 760px) {
      .kids.solo { grid-template-columns: 1fr; }
      .kids.solo .kid { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: var(--space-4) var(--space-6); align-items: start; }
      .kids.solo .kid-main { display: flex; flex-direction: column; gap: var(--space-4); }
      .kids.solo .strip { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3) var(--space-4); padding: var(--space-3) var(--space-4); }
    }
    .kid-main { display: contents; }

    /* Profiles with nothing yet: one compact card for all of them. */
    .idle { margin-top: var(--space-4); display: flex; align-items: center; gap: var(--space-3) var(--space-4); flex-wrap: wrap; padding: var(--space-3) var(--space-4); }
    .idle-avs { display: flex; flex: none; }
    .idle-avs .avatar { width: 34px; height: 34px; font-size: 0.9rem; background: var(--bg-panel-2); color: var(--text-soft); box-shadow: none; border: 2px solid var(--bg-surface); }
    .idle-avs .avatar + .avatar { margin-left: -8px; }
    .idle-text { flex: 1 1 220px; min-width: 0; }
    .idle-title { font-weight: var(--fw-heavy); font-size: 0.95rem; overflow-wrap: anywhere; }
    .idle-sub { margin-top: 2px; font-size: 0.82rem; color: var(--text-muted); line-height: 1.4; }
    .idle-text .fresh { margin-top: var(--space-2); }
    .kid .fresh { margin-top: calc(-1 * var(--space-2)); }
    .kids:empty { display: none; }
    .kids:empty + .idle { margin-top: 0; }

    @media (max-width: 600px) {
      .go span { display: none; }
      .strip { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
  `];

  constructor() {
    super();
    this.profiles = [];
    this.summaries = {};
    this.freshness = {};
    this.online = null;
  }

  _fresh(p, prefix = '') {
    const f = freshLine(this.freshness?.[p.profileId], this.online);
    if (!f) return '';
    return html`<p class="fresh ${f.tone}"><span class="dot" aria-hidden="true"></span><span>${prefix}${f.text}</span></p>`;
  }

  _open(profileId) {
    this.dispatchEvent(new CustomEvent('parent-open-child', { detail: { profileId }, bubbles: true, composed: true }));
  }

  /** Compact time for the stat strip: 39 min / 1.5 h. */
  _time(ms) {
    const m = Math.round((ms || 0) / 60e3);
    return m < 60 ? html`<b>${m}</b> min` : html`<b>${(m / 60).toFixed(m < 600 ? 1 : 0)}</b> h`;
  }

  _stars(n) {
    return html`<span class="stars" aria-label="${n} of 3 stars">${[0, 1, 2].map((i) => html`<span class="${i < n ? '' : 'off'}">${iconStar(i < n)}</span>`)}</span>`;
  }

  _recentRow(r) {
    if (r.kind === 'test') {
      return html`<li class="row">
        <span class="row-icon test">${iconClipboard}</span>
        <div class="row-main"><div class="row-title">${r.title}</div><div class="row-meta">Test · ${relTime(r.at)}</div></div>
        <span class="chip ${scoreTone(r.pct)}">${r.score}/${r.max}</span>
      </li>`;
    }
    return html`<li class="row">
      <span class="row-icon ${r.completed ? 'done' : ''}">${r.completed ? iconLessonDone : iconBookOpen}</span>
      <div class="row-main"><div class="row-title">${r.title}</div><div class="row-meta">${r.completed ? 'Finished' : 'In progress'} · ${relTime(r.at)}</div></div>
      ${r.completed && r.stars && this.look !== 'plain' ? this._stars(r.stars) : ''}
    </li>`;
  }

  _strip(s) {
    const streak = s.streak || 0;
    return html`
      <ul class="strip" aria-label="At a glance">
        <li><span class="si lesson" aria-hidden="true">${iconLessonDone}</span><b>${s.lessonsDone}</b> lesson${s.lessonsDone === 1 ? '' : 's'} done</li>
        ${this.look === 'plain' ? '' : html`<li><span class="si star" aria-hidden="true">${iconStar(true)}</span><b>${s.stars}</b> star${s.stars === 1 ? '' : 's'}</li>`}
        ${!this.gamified ? '' : streak > 0
          ? html`<li><span class="si flame" aria-hidden="true">${iconFlame}</span><b>${streak}</b> day streak</li>`
          : html`<li class="nil"><span class="si flame" aria-hidden="true">${iconFlame}</span><b aria-hidden="true">-</b> no streak</li>`}
        <li><span class="si time" aria-hidden="true">${iconClock}</span>${this._time(s.timeMs)}</li>
      </ul>`;
  }

  _kid(p, solo) {
    const s = this.summaries?.[p.profileId];
    const name = p.name || 'Student';
    const initial = (name.trim()[0] || 'S').toUpperCase();
    const recent = (s?.recent || []).slice(0, 3);
    const last = Math.max(s?.lastActive || 0, this.freshness?.[p.profileId]?.lastActivity || 0);
    return html`
      <article class="card kid" aria-label="${name}">
        <div class="kid-main">
          <div class="kid-head">
            <span class="avatar" aria-hidden="true">${initial}</span>
            <div class="kid-id">
              <h3 class="kid-name"><button class="open" @click="${() => this._open(p.profileId)}" aria-describedby="go-${p.profileId}">${name}</button></h3>
              <div class="kid-meta">${gradeLabel(p.grade) ? `${gradeLabel(p.grade)} · ` : ''}${last ? `Last activity ${relTime(last)}` : 'Not started yet'}</div>
            </div>
            <span class="go" id="go-${p.profileId}"><span>See progress</span>${iconArrowRight}</span>
          </div>
          ${this._fresh(p)}
          ${s ? this._strip(s) : ''}
        </div>
        ${s ? html`
          <div class="recent">
            <span class="kicker">Recently</span>
            ${recent.length ? html`<ul class="rows">${recent.map((r) => this._recentRow(r))}</ul>`
              : html`<p class="quiet">Nothing finished yet. Lessons and tests ${name} finishes will show up here.</p>`}
          </div>
        ` : html`<app-loader size="48" label="Loading..."></app-loader>`}
      </article>
    `;
  }

  _idle(list) {
    const names = list.map((p) => p.name || 'Student');
    const joined = names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
    const only = list.length === this.profiles.length;
    return html`
      <div class="card idle" role="group" aria-label="Not started yet">
        <span class="idle-avs" aria-hidden="true">${names.slice(0, 4).map((n) => html`<span class="avatar">${(n.trim()[0] || 'S').toUpperCase()}</span>`)}</span>
        <div class="idle-text">
          <div class="idle-title">${only && list.length === 1 ? `${joined} has not started yet` : `Not started yet: ${joined}`}</div>
          <div class="idle-sub">${only
            ? 'No lessons or tests so far. Once one is opened, a summary shows up here.'
            : `No lessons or tests so far. ${list.length === 1 ? 'A card appears' : 'Cards appear'} here after the first lesson.`}</div>
          ${list.map((p) => this._fresh(p, list.length > 1 ? `${p.name || 'Student'}: ` : ''))}
        </div>
      </div>`;
  }

  render() {
    // A summary that has not loaded yet counts as active (its card shows a
    // loader); only a loaded summary with no activity folds into the idle row.
    const idle = this.profiles.filter((p) => this.summaries?.[p.profileId]?.started === false);
    const active = this.profiles.filter((p) => !idle.includes(p));
    return html`
      <section class="section" aria-labelledby="ov-h">
        <div class="section-head"><div>
          <h2 id="ov-h">At a glance</h2>
          <p class="lede">${this.profiles.length > 1 ? 'How each child has been doing lately.' : 'How things have been going lately.'} Tap a name for details.</p>
        </div></div>
        <div class="kids ${active.length === 1 ? 'solo' : ''}">${active.map((p) => this._kid(p, active.length === 1))}</div>
        ${idle.length ? this._idle(idle) : ''}
      </section>
    `;
  }
}
customElements.define('parent-overview', ParentOverview);
