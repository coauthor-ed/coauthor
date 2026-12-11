import { LitElement, html, css } from 'lit';
import { ContentLoader } from '../../core/ContentLoader.js';
import { CourseSourceManager } from '../../core/CourseSourceManager.js';
import { readShowcase } from '../../core/showcaseMeta.js';
import { tr, trn } from '../../core/i18nProvider.js';
import { needsNewerEngine } from '../../core/engineVersion.js';
import { groupShelf } from '../../core/lessonProgressRules.js';
import {
  subjectOf,
  relTime,
  textOf,
  splitCode,
  buildShelfModel,
  studyModel,
  libraryModel,
  unitsOf,
  practiceModel,
  samplePoolByCount,
  LIBRARY_FACETS,
  PRACTICE_FACETS,
  activeFacetCount,
  CAP_PER_COURSE,
} from '../../core/shelfModel.js';
import { EventBus } from '../../core/EventBus.js';
import { ProgressStore } from '../../core/ProgressStore.js';
import { PracticeTestBuilder } from '../../core/PracticeTestBuilder.js';
import { btn3dStyles } from '../sharedStyles.js';
import { showConfirm } from '../components/dialogs.js';
import { GamificationMixin } from '../../core/mixins/GamificationMixin.js';
import { LookManager } from '../../core/LookManager.js';
import { LookMixin } from '../../core/mixins/LookMixin.js';
import { AuthService } from '../../core/AuthService.js';
import { iconFlag, iconBookClosed, iconClose } from '../icons/uiIcons.js';
import {
  shelfIcons,
  subjectGlyph,
  toneStyle,
  highlightMatch,
  renderPips,
  renderMeter,
  renderTestArt,
  shelfArtStyles,
} from '../components/shelf/ShelfArt.js';
import '../components/StreakBadge.js';
import '../components/ModuleHeroCard.js';
import '../components/PracticeTodayCard.js';
import '../components/LookSlots.js';
import '../components/shelf/ShelfCover.js';
import '../components/shelf/ShelfTile.js';
import '../components/shelf/ShelfFilterBar.js';
import '../components/shelf/BankPicker.js';

const NAME_CARD_KEY = 'name_card_dismissed';
const TAB_STORAGE_KEY = 'coauthor.shelf.tab';
const RETURN_TO_STUDY_KEY = 'coauthor.shelf.returnToStudy';
const VALID_TABS = new Set(['study', 'library', 'practice']);

function initialTab() {
  try {
    if (sessionStorage.getItem(RETURN_TO_STUDY_KEY) === '1') {
      sessionStorage.removeItem(RETURN_TO_STUDY_KEY);
      sessionStorage.setItem(TAB_STORAGE_KEY, 'study');
      if (window.location.hash && window.location.hash !== '#/' && window.location.hash !== '#/?tab=study') {
        history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/?tab=study`);
      }
      return 'study';
    }
  } catch { /* ignore */ }
  const m = /[?&]tab=(study|library|practice)\b/.exec(window.location.hash || '');
  if (m && VALID_TABS.has(m[1])) return m[1];
  try {
    const saved = sessionStorage.getItem(TAB_STORAGE_KEY);
    if (saved && VALID_TABS.has(saved)) return saved;
  } catch { /* ignore */ }
  return 'study';
}

function resolveHttpUrl(rel, base) {
  if (typeof rel !== 'string' || !rel.trim() || !base) return null;
  try {
    const u = new URL(rel, base);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch { return null; }
}

export class HomeDashboard extends LookMixin(GamificationMixin(LitElement)) {
  static styles = [btn3dStyles, shelfArtStyles, css`
    :host {
      display: flex;
      flex-direction: column;
      max-width: 1060px;
      margin: 0 auto;
      width: 100%;
      box-sizing: border-box;
      padding: 0 var(--space-4) var(--space-8);
    }

    /* ── Greeting ── */
    .greet {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: var(--space-4);
      flex-wrap: wrap;
      margin: var(--space-5) 0 var(--space-4);
      animation: rise var(--motion-entrance, 550ms) var(--motion-reveal-ease) both;
    }
    .dateline, .kicker {
      margin: 0;
      font-family: var(--font-ui);
      font-weight: var(--fw-heavy);
      font-size: var(--fs-kicker);
      letter-spacing: 0.09em;
      text-transform: uppercase;
      color: var(--text-muted);
    }
    .greet h1 {
      margin: 2px 0 0;
      font-family: var(--font-heading);
      font-size: var(--fs-greeting);
      line-height: var(--lh-tight);
      font-weight: var(--heading-weight);
    }

    /* ── Tabs: chunky segmented switch, sticky under app bar ── */
    .tabs {
      position: sticky;
      top: 8px;
      z-index: 30;
      align-self: flex-start;
      display: inline-flex;
      gap: 4px;
      padding: 5px;
      background: var(--bg-panel);
      border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-lg);
      box-shadow: var(--shadow-md);
      margin-bottom: var(--space-5);
    }
    .tab {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 18px 10px 14px;
      border: var(--rule-w) solid transparent;
      border-radius: var(--radius-md);
      background: transparent;
      cursor: pointer;
      font-family: var(--font-ui);
      font-weight: var(--fw-heavy);
      font-size: 0.98rem;
      color: var(--text-muted);
      transition: background var(--motion-fast), color var(--motion-fast);
    }
    .tab svg { width: 20px; height: 20px; display: block; }
    .tab em {
      font-style: normal;
      font-size: 0.72rem;
      padding: 1px 7px;
      border-radius: var(--radius-pill);
      background: var(--bg-panel-2);
      color: var(--text-muted);
    }
    .tab:hover { color: var(--text-main); }
    .tab[aria-selected="true"] {
      background: var(--bg-surface);
      color: var(--text-main);
      border-color: var(--border-color);
      box-shadow: 0 3px 0 var(--lip-color);
    }
    .tab[aria-selected="true"] svg { color: var(--primary-text); }
    .tab[aria-selected="true"] em { background: var(--primary-light); color: var(--primary-text); }

    /* ── Notices stack (quiet, above Today row on Study) ── */
    .notices { display: flex; flex-direction: column; gap: var(--space-3); margin-bottom: var(--space-4); }
    .sync-note {
      display: flex; align-items: center; gap: var(--space-3);
      padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4); min-height: 52px; box-sizing: border-box;
      border: var(--rule-w, 2px) solid var(--border-color); border-radius: var(--radius-md);
      background: var(--bg-surface); box-shadow: var(--lip) var(--lip-color); color: var(--text-main); font-size: 0.92rem; line-height: 1.4;
    }
    .sync-note > svg { flex: none; width: 22px; height: 22px; color: var(--primary-text); }
    .sync-note-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .sync-note-text b { font-weight: var(--fw-strong); }
    .sync-note-from { color: var(--text-muted); }
    .sync-note-x {
      flex: none; display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px;
      border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--text-muted); cursor: pointer;
    }
    .sync-note-x:hover { color: var(--text-main); background: var(--bg-base); }
    .sync-note-x svg { width: 18px; height: 18px; }
    .name-card {
      position: relative; padding: var(--space-4) var(--space-5);
      border: var(--rule-w, 2px) solid var(--border-color); border-radius: var(--radius-lg);
      background: var(--bg-surface); box-shadow: var(--lip) var(--lip-color);
    }
    .name-card-h { margin: 0 40px var(--space-2) 0; font-family: var(--font-heading); font-size: 1.15rem; color: var(--text-main); }
    .name-card-sub { margin: 0 40px var(--space-3) 0; max-width: 560px; color: var(--text-muted); line-height: 1.5; font-size: 0.92rem; }
    .name-card-go { display: inline-flex; align-items: center; min-height: 44px; text-decoration: none; }
    .name-card-x { position: absolute; top: var(--space-2); right: var(--space-2); }
    .flag-nudge {
      align-self: flex-start; display: inline-flex; align-items: center; gap: var(--space-2);
      padding: 4px 2px; min-height: 40px; color: var(--text-muted); font-size: 0.88rem; line-height: 1.35;
      text-decoration: underline; text-decoration-color: var(--border-hover); text-underline-offset: 3px;
    }
    .flag-nudge:hover { color: var(--text-main); text-decoration-color: currentColor; }
    .flag-nudge svg { flex: none; width: 16px; height: 16px; }

    /* ── Study: Today row ── */
    .today {
      display: grid;
      grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
      gap: var(--space-5);
      align-items: stretch;
    }
    .today.single-col,
    .today:has(practice-today-card[hidden]) { grid-template-columns: minmax(0, 1fr); }
    .lamp-wrap { display: flex; flex-direction: column; min-width: 0; }
    .lamp-wrap:has(practice-today-card[hidden]) { display: none; }
    .lamp-wrap practice-today-card { flex: 1; }

    /* ── Sections ── */
    .sect { margin-top: var(--space-7); }
    .sect.tight { margin-top: var(--space-5); }
    .sect-head { display: flex; align-items: baseline; gap: var(--space-3); margin-bottom: var(--space-3); }
    .sect-head h2 { margin: 0; font-family: var(--font-heading); font-weight: var(--heading-weight); font-size: 1.35rem; }
    .sect.tight .sect-head h2 { font-size: 1.12rem; }
    .sect-count { font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 12.5px; color: var(--text-muted); }
    .sect-link {
      margin-left: auto; display: inline-flex; align-items: center; gap: 6px; border: 0; background: none; padding: 4px 0; cursor: pointer;
      font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: var(--fs-small); color: var(--primary-text); text-decoration: none;
    }
    .sect-link svg { width: 16px; height: 16px; display: block; transition: transform var(--motion-base) var(--ease-spring); }
    .sect-link:hover svg { transform: translateX(3px); }

    /* ── Jump back in tiles ── */
    .tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--space-4); }

    /* ── Waiting on your shelf: ledge ── */
    .ledge { position: relative; padding-bottom: 18px; }
    .ledge::after {
      content: ''; position: absolute; left: -6px; right: -6px; bottom: 0; height: 16px; border-radius: var(--radius-sm);
      background: var(--bg-panel-2); border: var(--rule-w) solid var(--border-hover); box-shadow: 0 4px 0 var(--lip-color);
    }
    .ledge-row {
      position: relative; z-index: 1; display: grid; grid-auto-flow: column;
      grid-auto-columns: calc((100% - 5 * var(--space-4)) / 6);
      gap: var(--space-4); overflow-x: auto; scroll-snap-type: x mandatory; padding: 6px 2px 10px; scrollbar-width: none;
    }
    .ledge-row::-webkit-scrollbar { display: none; }
    .book {
      scroll-snap-align: start; display: flex; flex-direction: column; gap: 6px; text-decoration: none; color: inherit;
      transition: transform var(--motion-base) var(--ease-spring);
    }
    .book:hover { transform: translateY(-4px) rotate(-1.2deg); }
    .book-cover {
      aspect-ratio: 16 / 10; border-radius: var(--radius-sm); overflow: hidden;
      border: var(--rule-w) solid var(--border-color); box-shadow: 0 4px 0 var(--lip-color); background: var(--bg-panel);
    }
    .book-title {
      font-family: var(--font-heading); font-weight: var(--fw-medium); font-size: 0.93rem; line-height: 1.2;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    }
    .book-meta { display: flex; align-items: center; gap: 4px; font-size: 12px; font-weight: var(--fw-strong); color: var(--text-muted); }
    .book-meta svg { width: 14px; height: 14px; color: var(--subj); display: block; flex: none; }

    /* ── Empty shelf (onboarding) ── */
    .shelf-empty {
      display: flex; align-items: center; gap: var(--space-5);
      padding: var(--space-6) var(--space-5); margin: var(--space-4) 0 var(--space-6);
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
      box-shadow: 0 4px 0 var(--lip-color);
    }
    .shelf-empty-q { flex: none; }
    .shelf-empty-text { display: flex; flex-direction: column; align-items: flex-start; gap: var(--space-2); min-width: 0; }
    .shelf-empty h3 { margin: 0; font-family: var(--font-heading); font-size: var(--fs-h3, 1.25rem); color: var(--text-main); }
    .shelf-empty p { margin: 0 0 var(--space-2); color: var(--text-muted); }
    .shelf-empty-actions { display: flex; flex-wrap: wrap; gap: var(--space-3); align-items: center; }

    /* ── Buttons ── */
    .btn-3d svg { width: 18px; height: 18px; flex: none; display: block; }
    .btn-ghost {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 10px 16px;
      font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 14px; color: var(--text-main); text-decoration: none; white-space: nowrap;
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-sm);
      box-shadow: var(--lip) var(--lip-color); cursor: pointer; transition: transform 0.08s;
    }
    .btn-ghost svg { width: 16px; height: 16px; display: block; transition: transform var(--motion-base) var(--ease-spring); }
    .btn-ghost[aria-expanded="true"] svg { transform: rotate(180deg); }
    .btn-ghost:hover { border-color: var(--border-hover); }
    .btn-ghost:active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    .btn-ghost.btn-sm { padding: 8px 14px; font-size: 13.5px; }
    .btn-xs { padding: 4px 10px; font-size: 12.5px; border-radius: var(--radius-xs); }
    .link-btn { border: 0; background: none; padding: 4px; cursor: pointer; font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: var(--fs-small); color: var(--primary-text); }

    /* ── Library: course blocks & rows ── */
    .lib-sect + .lib-sect { margin-top: var(--space-5); }
    .lib-sect .sect-head h2 { font-size: 1.05rem; }
    .cblock {
      margin-bottom: var(--space-3); background: var(--bg-surface); border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-lg); box-shadow: 0 4px 0 var(--lip-color); overflow: hidden;
      animation: rise var(--motion-base) var(--ease-settle) both;
    }
    .cb-head { display: grid; grid-template-columns: 112px minmax(0, 1fr) auto auto; align-items: center; gap: var(--space-4); padding: 10px 14px 10px 10px; text-decoration: none; color: inherit; }
    a.cb-head:hover { background: color-mix(in srgb, var(--bg-panel) 55%, var(--bg-surface)); }
    .cblock.is-multi .cb-head { grid-template-columns: 112px minmax(0, 1fr) auto; }
    .cb-thumb { aspect-ratio: 16 / 10; border-radius: var(--radius-sm); overflow: hidden; border: var(--rule-w) solid var(--border-color); background: var(--bg-panel); }
    .cb-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .cb-title { font-family: var(--font-heading); font-weight: var(--fw-medium); font-size: 1.08rem; line-height: 1.25; }
    .cb-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; font-size: 13px; font-weight: var(--fw-strong); color: var(--text-muted); }
    .cb-meta svg { width: 15px; height: 15px; color: var(--subj); display: block; flex: none; }
    .nextline { color: var(--text-soft); }
    .cb-prog { display: flex; align-items: center; gap: 10px; font-size: 12.5px; font-weight: var(--fw-strong); color: var(--text-muted); margin-top: 3px; }
    .cb-side { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
    .cb-actions { display: flex; align-items: center; gap: var(--space-2); }
    .chev { width: 22px; height: 22px; color: var(--text-muted); transition: transform var(--motion-base) var(--ease-spring); flex: none; }
    .chev svg { width: 100%; height: 100%; display: block; }
    a:hover > .chev { transform: translateX(3px); color: var(--text-main); }
    .cb-body { border-top: var(--rule-w) solid var(--border-color); background: color-mix(in srgb, var(--bg-panel) 45%, var(--bg-surface)); padding: 6px 10px 10px; }

    .unit-strip { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; margin-top: 6px; }
    .us-label { font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 12px; color: var(--subj); margin-right: 2px; }
    .us-chip {
      display: inline-flex; align-items: center; gap: 4px; padding: 2px 4px 2px 8px; cursor: pointer;
      border-radius: var(--radius-pill); border: var(--rule-w) solid var(--border-color); background: var(--bg-surface);
      box-shadow: 0 2px 0 var(--lip-color); font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: 12px; color: var(--subj);
    }
    .us-chip em { font-style: normal; font-family: var(--font-ui); font-size: 11px; color: var(--text-muted); background: var(--bg-panel); border-radius: var(--radius-pill); padding: 0 6px; }
    .us-chip:hover { border-color: var(--subj); }

    .unit { border-radius: var(--radius-md); }
    .unit-head {
      width: 100%; display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; align-items: center; gap: var(--space-3);
      padding: 8px; border: 0; border-radius: var(--radius-sm); background: transparent; cursor: pointer; text-align: left; font: inherit; color: inherit;
    }
    .unit-head:hover { background: var(--bg-panel); }
    .unit-code {
      min-width: 36px; height: 34px; padding: 0 6px; display: grid; place-items: center; border-radius: 10px;
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); box-shadow: 0 2px 0 var(--lip-color);
      font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: 0.85rem; color: var(--subj);
    }
    .unit-code.is-done { background: var(--subj); border-color: var(--subj); color: var(--on-accent); box-shadow: 0 2px 0 color-mix(in srgb, var(--subj) 65%, var(--text-main)); }
    .unit-code svg { width: 16px; height: 16px; display: block; }
    .unit-name { font-size: 0.95rem; color: var(--text-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .unit-name b { font-family: var(--font-heading); font-weight: var(--fw-medium); color: var(--text-main); margin-right: 4px; }
    .unit-count { font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 12.5px; color: var(--text-muted); }
    .unit-head .chev { width: 18px; height: 18px; }
    .unit.is-open .unit-head .chev { transform: rotate(90deg); }

    .rows { display: flex; flex-direction: column; gap: 6px; padding: 2px 0 8px 52px; }
    .card-list.rows, .cb-body > .rows, .sgroup .rows { padding-left: 0; }
    .row {
      display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: var(--space-3);
      padding: 9px 12px 9px 9px; background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-sm);
      box-shadow: 0 2px 0 var(--lip-color); text-decoration: none; color: inherit;
      transition: transform var(--motion-fast) var(--ease-settle), border-color var(--motion-fast);
    }
    .row:hover { transform: translateY(-1px); border-color: var(--border-hover); }
    .row:active { transform: translateY(2px); box-shadow: none; }
    .row-code {
      min-width: 44px; height: 32px; padding: 0 6px; display: grid; place-items: center; border-radius: 9px;
      font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: 0.85rem;
      background: var(--bg-panel); color: var(--text-soft);
    }
    .row-code.s-in_progress { background: color-mix(in srgb, var(--subj) 14%, var(--bg-surface)); color: var(--subj); box-shadow: inset 0 0 0 2px var(--subj); }
    .row-code.s-finished { background: var(--subj); color: var(--on-accent); }
    .row-thumb { width: 64px; aspect-ratio: 16 / 10; border-radius: 9px; overflow: hidden; border: 1.5px solid var(--border-color); flex: none; }
    .row-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
    .row-title { font-weight: var(--fw-heavy); font-size: 0.96rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .row-sub { font-size: 12.5px; font-weight: var(--fw-strong); color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .row-code-inline { display: inline-block; margin-right: 8px; padding: 0 6px; border-radius: 6px; font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: 0.8rem; color: var(--subj); background: color-mix(in srgb, var(--subj) 12%, var(--bg-surface)); }
    .reason { font-size: 12.5px; color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .row-side { display: flex; align-items: center; gap: var(--space-3); }
    .tag { display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px; border-radius: var(--radius-pill); font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 11.5px; white-space: nowrap; }
    .tag svg { width: 13px; height: 13px; display: block; }
    .tag.is-going { background: color-mix(in srgb, var(--subj) 14%, var(--bg-surface)); color: var(--subj); }
    .tag.is-done { background: var(--success-bg); color: var(--success-text); }
    .tag.is-new { background: var(--bg-panel); color: var(--text-muted); }
    .tag.is-warn { background: var(--warn-bg); color: var(--warn-text); }

    /* Search tiers + per-course caps */
    .tier .sect-head h2 { font-size: 1.05rem; }
    .tier + .tier { margin-top: var(--space-5); }
    .tier > .rows + .rows, .tier > .rows + .sgroup, .tier > .sgroup + .rows, .tier > .sgroup + .sgroup { margin-top: 6px; }
    .sgroup { padding: 8px 10px 4px; border-radius: var(--radius-md); background: color-mix(in srgb, var(--bg-panel) 45%, var(--bg-surface)); border: var(--rule-w) solid var(--border-color); }
    .sgroup-head { display: flex; align-items: center; gap: 10px; padding: 2px 2px 8px; }
    .sgroup-head .row-thumb { width: 48px; }
    .sgroup-head b { font-family: var(--font-heading); font-weight: var(--fw-medium); font-size: 0.98rem; }
    .sgroup-head em { margin-left: auto; font-style: normal; font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 12px; color: var(--text-muted); }
    .more-row {
      display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; padding: 9px 12px; cursor: pointer;
      border: var(--rule-w) dashed var(--border-hover); border-radius: var(--radius-sm); background: transparent;
      font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 13px; color: var(--primary-text);
    }
    .more-row svg { width: 16px; height: 16px; display: block; }
    .more-row:hover { background: var(--bg-panel); }

    .empty {
      display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; padding: var(--space-6) var(--space-4);
      border: var(--rule-w) dashed var(--border-hover); border-radius: var(--radius-lg); background: var(--bg-surface);
    }
    .empty companion-slot > * { --quill-size: 96px; margin-bottom: 4px; }
    .empty h3 { margin: 0; font-family: var(--font-heading); font-weight: var(--heading-weight); font-size: 1.2rem; }
    .empty p { margin: 0 0 var(--space-3); color: var(--text-soft); }

    .shelf-loading {
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-3);
      padding: var(--space-7) var(--space-4); min-height: 220px; text-align: center;
      color: var(--text-muted); font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: var(--fs-small);
    }

    /* ── Practice ── */
    .builder {
      display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4); margin-bottom: var(--space-3);
      border-radius: var(--radius-lg); background: color-mix(in srgb, var(--primary-color) 9%, var(--bg-surface));
      border: var(--rule-w) solid color-mix(in srgb, var(--primary-color) 28%, var(--border-color));
    }
    .builder-art { position: relative; height: 112px; display: flex; align-items: flex-end; justify-content: center; }
    .builder-art companion-slot > * { --quill-size: 84px; position: relative; z-index: 2; translate: -26px 0; }
    .qcards { position: absolute; left: 50%; bottom: 10px; translate: 6px 0; width: 80px; height: 70px; }
    .qcards i {
      position: absolute; bottom: 0; left: 0; width: 46px; height: 60px; border-radius: 9px;
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); box-shadow: 0 3px 0 var(--lip-color);
      display: grid; place-items: center; font-style: normal; font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: 1.2rem; color: var(--primary-text);
    }
    .qcards i::after { content: '?'; }
    .qcards i:nth-child(1) { rotate: -12deg; translate: 0 0; }
    .qcards i:nth-child(2) { rotate: 4deg; translate: 18px -6px; color: var(--accent-coral); }
    .qcards i:nth-child(3) { rotate: 16deg; translate: 36px 0; color: var(--accent-teal); }
    .qcards i:nth-child(2)::after { content: 'A'; }
    .qcards i:nth-child(3)::after { content: '✓'; }
    .builder h3 { margin: 0 0 2px; font-family: var(--font-heading); font-weight: var(--heading-weight); font-size: 1.1rem; }
    .builder p { margin: 0; font-size: 13.5px; color: var(--text-soft); }
    .builder-cta { align-self: stretch; }
    .builder.is-inline { flex-direction: row; align-items: center; }
    .builder.is-inline .builder-art { width: 120px; height: 86px; flex: none; }
    .builder.is-inline .builder-art companion-slot > * { --quill-size: 64px; translate: -18px 0; }
    .builder.is-inline .qcards { scale: 0.75; transform-origin: bottom left; translate: -2px 0; }
    .builder.is-inline .builder-text { flex: 1; }
    .builder.is-inline .builder-cta { align-self: center; }

    .tests { display: flex; flex-direction: column; gap: var(--space-2); }
    .tcard {
      display: grid; grid-template-columns: 84px minmax(0, 1fr) auto; align-items: center; gap: var(--space-4);
      padding: 8px 14px 8px 8px; background: var(--bg-surface); border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-md); box-shadow: 0 3px 0 var(--lip-color);
      animation: rise var(--motion-base) var(--ease-settle) both;
    }
    .tcard-art { width: 84px; aspect-ratio: 1; border-radius: var(--radius-sm); overflow: hidden; }
    .tcard-art .ta-sheet { width: 74%; rotate: -3deg; justify-content: center; padding: 0; }
    .tcard-art .ta-sheet.back, .tcard-art .ta-lines { display: none; }
    .tcard-art .ta-reading { font-size: 1.1rem; }
    .tcard-art small { font-size: 8px; }
    .tcard-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .tcard .kicker { display: flex; align-items: center; gap: 5px; color: var(--subj); }
    .tcard .kicker svg { width: 14px; height: 14px; display: block; flex: none; }
    .tcard-title { font-family: var(--font-heading); font-weight: var(--fw-medium); font-size: 1.04rem; line-height: 1.25; }
    .tcard-meta { font-size: 12.5px; font-weight: var(--fw-strong); color: var(--text-muted); }
    .tstat { display: flex; align-items: center; gap: 8px; margin-top: 3px; font-size: 13px; font-weight: var(--fw-strong); color: var(--text-soft); }
    .tstat .meter { width: 90px; height: 8px; }
    .tstat svg { width: 15px; height: 15px; display: inline; vertical-align: -3px; }
    .needs-course { font-size: 0.8rem; font-weight: var(--fw-medium); color: var(--warn-text); max-width: 200px; text-align: right; }
    .tcard-cta { display: flex; gap: var(--space-2); align-items: center; }

    .pools { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-3); }
    .pool { background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md); box-shadow: 0 3px 0 var(--lip-color); overflow: hidden; align-self: start; }
    .pool-head { width: 100%; display: grid; grid-template-columns: 92px minmax(0, 1fr) auto; align-items: center; gap: var(--space-3); padding: 8px 12px 8px 8px; border: 0; background: transparent; cursor: pointer; text-align: left; font: inherit; color: inherit; }
    .pool-head:hover { background: color-mix(in srgb, var(--bg-panel) 55%, var(--bg-surface)); }
    .pool-head:hover .chev { transform: translateX(3px); color: var(--text-main); }
    .pool-thumb { aspect-ratio: 16 / 10; border-radius: var(--radius-xs); overflow: hidden; border: 1.5px solid var(--border-color); }
    .pool-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .pool-title { font-family: var(--font-heading); font-weight: var(--fw-medium); font-size: 0.98rem; line-height: 1.22; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .pool-meta { display: flex; align-items: center; gap: 5px; font-size: 12.5px; font-weight: var(--fw-strong); color: var(--text-muted); }
    .pool-meta svg { width: 14px; height: 14px; color: var(--subj); display: block; flex: none; }
    .pool-hits { list-style: none; margin: 0; padding: 6px 10px 10px; border-top: var(--rule-w) dashed var(--border-color); }
    .pool-hits li { display: flex; align-items: center; gap: 4px; padding: 5px 2px; font-size: 13.5px; font-weight: var(--fw-strong); }
    .pool-hits li em { margin-left: auto; font-style: normal; font-size: 12px; color: var(--text-muted); padding-right: 6px; white-space: nowrap; }
    .show-all { margin-top: var(--space-3); width: 100%; }

    @keyframes rise { from { opacity: 0; transform: translateY(var(--rise-distance)); } }

    /* ── Tablet ── */
    @media (max-width: 980px) {
      .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .ledge-row { grid-auto-columns: 168px; }
    }
    @media (max-width: 900px) {
      .today { grid-template-columns: minmax(0, 1fr); }
    }

    /* ── Phone ── */
    @media (max-width: 720px) {
      :host { padding: 0 12px 96px; }
      .greet { margin: var(--space-4) 2px var(--space-3); }
      .greet h1 { font-size: 1.6rem; }
      .tabs { display: flex; width: 100%; }
      .tab { flex: 1; justify-content: center; padding: 10px 6px; gap: 6px; font-size: 0.92rem; }
      .tab em { display: none; }
      .today { gap: var(--space-4); }
      .sect { margin-top: var(--space-6); }
      .sect-head .sect-count { display: none; }
      .tiles { grid-template-columns: minmax(0, 1fr); gap: var(--space-2); }
      .ledge-row { grid-auto-columns: 148px; gap: var(--space-3); }

      .cb-head, .cblock.is-multi .cb-head { grid-template-columns: 76px minmax(0, 1fr) auto; gap: var(--space-3); }
      .cblock.is-single .cb-side { grid-column: 2; grid-row: 2; flex-direction: row; align-items: center; justify-content: flex-start; }
      .cblock.is-single .chev { grid-column: 3; grid-row: 1 / span 2; }
      .cblock.is-single .cb-thumb { grid-row: 1 / span 2; }
      .cb-actions { grid-column: 1 / -1; }
      .cb-actions > * { flex: 1; }
      .cb-prog .meter { width: 80px; }
      .rows { padding-left: 0; }
      .row-side .tag { display: none; }
      .row-side .pips { display: none; }
      .row-side .pips-mini { display: inline; }
      .unit-name { white-space: normal; }

      .builder.is-inline { padding: var(--space-3); gap: var(--space-2); }
      .builder.is-inline .builder-art { width: 78px; }
      .builder.is-inline .qcards { display: none; }
      .builder.is-inline .builder-art companion-slot > * { translate: 0 0; }
      .builder.is-inline p { display: none; }
      .tcard { grid-template-columns: 64px minmax(0, 1fr) auto; gap: var(--space-3); padding: 8px 10px 8px 8px; }
      .tcard-art { width: 64px; }
      .tcard-cta { flex-direction: column; }
      .tstat .meter { display: none; }
      .k-sub { display: none; }
      .pools { grid-template-columns: minmax(0, 1fr); }
      .shelf-empty { flex-direction: column; text-align: center; padding: var(--space-5) var(--space-4); }
      .shelf-empty-text { align-items: center; }
      .shelf-empty-actions { flex-direction: column; align-items: stretch; width: 100%; }
    }

    /* ── Plain look ── */
    :host([data-look="plain"]) .cblock,
    :host([data-look="plain"]) .row,
    :host([data-look="plain"]) .tcard,
    :host([data-look="plain"]) .pool,
    :host([data-look="plain"]) .btn-ghost,
    :host([data-look="plain"]) .book-cover,
    :host([data-look="plain"]) .sync-note,
    :host([data-look="plain"]) .name-card,
    :host([data-look="plain"]) .shelf-empty { box-shadow: var(--shadow-sm); border-width: 1px; }
    :host([data-look="plain"]) .tabs,
    :host([data-look="plain"]) .tab[aria-selected="true"],
    :host([data-look="plain"]) .unit-code { box-shadow: none; }
    :host([data-look="plain"]) .builder-art { display: none; }
    :host([data-look="plain"]) .book:hover,
    :host([data-look="plain"]) .row:active { transform: none; }
    :host([data-look="plain"]) .greet h1 { font-size: var(--fs-display, 2rem); letter-spacing: -0.015em; }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { animation-duration: 1ms !important; transition-duration: 1ms !important; }
    }
  `];

  static properties = {
    userName: { type: String },
    adult: { type: Boolean },
    profileId: { type: String },
    _tab: { state: true },
    _catalog: { state: true },
    _coversByBundle: { state: true },
    _unitsByBundle: { state: true },
    _bankStubsByBundle: { state: true },
    _banksLoaded: { state: true },
    _lessonRows: { state: true },
    _practiceTests: { state: true },
    _practiceMissing: { state: true },
    _completedAttempts: { state: true },
    _pausedAttempts: { state: true },
    _flagWaiting: { state: true },
    _syncNote: { state: true },
    _nameCard: { state: true },
    _tried: { state: true },
    _triedBusy: { state: true },
    _isPhone: { state: true },
    _menuId: { state: true },
    _libQ: { state: true },
    _libSel: { state: true },
    _libSort: { state: true },
    _libView: { state: true },
    _libOpen: { state: true },
    _libUnits: { state: true },
    _libMore: { state: true },
    _libSheet: { state: true },
    _pracQ: { state: true },
    _pracSel: { state: true },
    _pracSheet: { state: true },
    _pracAllPools: { state: true },
    _practiceLoading: { state: true },
    _pickerBundleId: { state: true },
    _pickerLoading: { state: true },
    _pickerBusy: { state: true },
    _wizardReady: { state: true },
  };

  constructor() {
    super();
    this.userName = 'Student';
    this.adult = false;
    this.profileId = '';
    this._tab = initialTab();
    this._catalog = null;
    this._coversByBundle = {};
    this._unitsByBundle = {};
    this._bankStubsByBundle = {};
    this._banksLoaded = new Set();
    this._lessonRows = [];
    this._practiceTests = [];
    this._practiceMissing = new Map();
    this._completedAttempts = {};
    this._pausedAttempts = {};
    this._flagWaiting = 0;
    this._syncNote = [];
    this._nameCard = false;
    this._tried = null;
    this._triedBusy = false;
    this._triedLessonId = null;
    this._quillWaved = false;
    this._menuId = null;

    this._libQ = '';
    this._libSel = { status: '', subject: [], course: [] };
    this._libSort = 'recent';
    this._libView = 'course';
    this._libOpen = new Set();
    this._libUnits = new Set();
    this._libMore = new Set();
    this._libSheet = false;

    this._pracQ = '';
    this._pracSel = { type: '', subject: [] };
    this._pracSheet = false;
    this._pracAllPools = false;
    this._practiceLoading = true;

    this._pickerBundleId = null;
    this._pickerLoading = false;
    this._pickerBusy = false;
    this._wizardReady = false;

    this._mq = typeof matchMedia === 'function' ? matchMedia('(max-width: 720px)') : null;
    this._isPhone = !!this._mq?.matches;
    this._onMqChange = () => { this._isPhone = !!this._mq?.matches; };
    this._onDocClick = () => { if (this._menuId) this._menuId = null; };
    this._onSyncCourses = (r) => {
      if (!r || (!(r.added && r.added.length) && !r.enrolled)) return;
      if (this.hasUpdated) this.firstUpdated();
    };
    this._onSyncMerged = (r) => { if (r && r.total && this.hasUpdated) this.firstUpdated(); };
    this._onManifestsRefreshed = () => { if (this.hasUpdated) this.firstUpdated(); };
  }

  connectedCallback() {
    super.connectedCallback();
    EventBus.on('sync:courses', this._onSyncCourses);
    EventBus.on('sync:merged', this._onSyncMerged);
    EventBus.on('courses:manifests-refreshed', this._onManifestsRefreshed);
    this._mq?.addEventListener?.('change', this._onMqChange);
    window.addEventListener('click', this._onDocClick);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    EventBus.off('sync:courses', this._onSyncCourses);
    EventBus.off('sync:merged', this._onSyncMerged);
    EventBus.off('courses:manifests-refreshed', this._onManifestsRefreshed);
    this._mq?.removeEventListener?.('change', this._onMqChange);
    window.removeEventListener('click', this._onDocClick);
  }

  async firstUpdated() {
    this._loadFlagWaiting();
    this._loadNameCard();
    await this._loadCatalog();
    if (this._tab === 'practice') this._ensureAllBanksLoaded();
  }

  /* ── Data loading ───────────────────────────────────────────────────── */
  _bundleOf(item) {
    if (item?.bundleId) return item.bundleId;
    return CourseSourceManager.deriveBundleId('/' + String(item?.path || '').replace(/^\//, ''));
  }

  async _loadCatalog() {
    try {
      this._triedLessonId = (await ProgressStore.get('meta', 'tried_lesson'))?.value?.lessonId || null;
    } catch { this._triedLessonId = null; }

    let items = [];
    let sources = [];
    try {
      [items, sources] = await Promise.all([
        CourseSourceManager.listCatalogItems(),
        CourseSourceManager.listSources(),
      ]);
    } catch { /* best-effort */ }

    const covers = {};
    const units = {};
    const needShowcaseCover = [];
    for (const s of sources || []) {
      const m = s.manifest || {};
      const base = s.baseUrl || s.sourceUrl || '';
      const sc = readShowcase(m);
      const inlineCover = resolveHttpUrl(sc.cover, base);
      // Only use this course's own cover (never borrow a parent bundle's cover.jpg
      // or sibling module's art); courses without a cover render the subject placeholder.
      covers[s.bundleId] = { cover: inlineCover, coverFallback: null };
      if (!inlineCover && typeof m.showcase === 'string' && m.showcase.trim() && base) {
        needShowcaseCover.push(s);
      }
      if (Array.isArray(m.units) && m.units.length) units[s.bundleId] = m.units;
    }
    this._coversByBundle = covers;
    this._unitsByBundle = units;
    if (needShowcaseCover.length) this._resolveShowcaseCovers(needShowcaseCover);

    if (!items.length) {
      this._loadTried();
      this._catalog = [];
      this._bankStubsByBundle = {};
      this._loadPracticeTests();
      this._loadCompletedAttempts();
      return;
    }

    items = await this._applyEnrollmentFilter(items);
    if (!items.length) this._loadTried();

    // Performance (§3.4): never eagerly fetch bank JSONs here. Only fetch
    // modules and tests; keep bank catalog stubs for lazy loading in Practice.
    const nonBanks = items.filter((i) => i.type !== 'bank');
    const bankItems = items.filter((i) => i.type === 'bank');

    const loadedNonBanks = new Array(nonBanks.length);
    let modCursor = 0;
    await Promise.all([0, 1, 2, 3, 4, 5].map(async () => {
      while (modCursor < nonBanks.length) {
        const i = modCursor++;
        const item = nonBanks[i];
        try {
          const res = await ContentLoader.loadJSON(`/${item.path}`);
          loadedNonBanks[i] = { ...res, ...item };
        } catch {
          loadedNonBanks[i] = item;
        }
      }
    }));

    // Group lightweight bank stubs by bundleId
    const stubs = {};
    for (const b of bankItems) {
      const bid = this._bundleOf(b) || b._remoteSource || b.path;
      if (!stubs[bid]) {
        stubs[bid] = {
          bundleId: bid,
          title: b._remoteTitle || bid,
          subject: b.subject || '',
          count: 0,
          questions: null,
          items: [],
          chapters: [],
          loaded: false,
        };
      }
      stubs[bid].count += 1;
      stubs[bid].items.push(b);
    }
    this._bankStubsByBundle = stubs;
    this._banksLoaded = new Set();

    this._catalog = [...loadedNonBanks, ...bankItems];
    LookManager.warmLooks(loadedNonBanks.map((item) => item.look));
    this._loadSyncNote();
    await this._loadProgress();
    this._loadPracticeTests();
    this._loadCompletedAttempts();

    // Pre-open the current unit of the hero course in Library
    const { courses } = this._deriveShelf();
    const st = studyModel(courses, this._deriveTests());
    if (st.hero?.multi && st.hero.nextPart?.unit && !this._libUnits.size) {
      this._libUnits = new Set([`${st.hero.id}/${st.hero.nextPart.unit}`]);
    }
  }

  /**
   * Fire-and-forget cover lookup for courses whose manifest points to a sidecar
   * showcase.json (e.g. "showcase": "showcase.json"). Never reads parent bundle
   * manifests so sibling modules without their own cover keep the subject placeholder.
   */
  async _resolveShowcaseCovers(sources) {
    const updates = {};
    await Promise.all(sources.map(async (s) => {
      const m = s.manifest || {};
      const base = s.baseUrl || s.sourceUrl || '';
      const url = resolveHttpUrl(m.showcase.trim(), base);
      if (!url) return;
      try {
        const res = await fetch(url);
        if (!res.ok) return;
        const doc = await res.json();
        const sc = readShowcase(doc);
        const resolved = resolveHttpUrl(sc.cover, url) || resolveHttpUrl(sc.cover, base);
        if (resolved) {
          updates[s.bundleId] = { cover: resolved, coverFallback: null };
        }
      } catch { /* optional */ }
    }));
    if (Object.keys(updates).length) {
      this._coversByBundle = { ...this._coversByBundle, ...updates };
    }
  }

  async _ensureBankLoaded(bundleId) {
    if (!bundleId || this._banksLoaded.has(bundleId)) return;
    const stub = this._bankStubsByBundle[bundleId];
    if (!stub || !stub.items?.length) return;
    const nextLoaded = new Set(this._banksLoaded);
    nextLoaded.add(bundleId);
    this._banksLoaded = nextLoaded;

    const { courses } = this._deriveShelf();
    const course = courses.find((c) => c.id === bundleId);
    const parts = course?.parts || [];

    const chapters = new Array(stub.items.length);
    let cursor = 0;
    await Promise.all([0, 1, 2, 3].map(async () => {
      while (cursor < stub.items.length) {
        const idx = cursor++;
        const item = stub.items[idx];
        try {
          const data = await ContentLoader.loadJSON(`/${item.path}`);
          const rawTitle = textOf(data?.title) || item.path.split('/').pop().replace(/\.json$/i, '');
          const { code: parsedCode, title: parsedTitle } = splitCode(rawTitle);
          const qCount = Array.isArray(data?.questions) ? data.questions.length : 0;
          const matchedPart = parts.find((p) => p.moduleId === data?.moduleId || (parsedCode && p.code === parsedCode)) || parts[idx] || null;
          chapters[idx] = {
            id: data?.id || matchedPart?.moduleId || item.path,
            path: item.path,
            bundleId,
            code: matchedPart?.code || parsedCode || '',
            title: matchedPart?.title || parsedTitle || rawTitle,
            unit: matchedPart?.unit || (parsedCode ? parsedCode.split('.')[0] : ''),
            q: qCount,
            status: matchedPart?.status || 'not_started',
          };
        } catch {
          chapters[idx] = {
            id: item.path,
            path: item.path,
            bundleId,
            code: '',
            title: item.path.split('/').pop().replace(/\.json$/i, ''),
            unit: '',
            q: 0,
            status: 'not_started',
          };
        }
      }
    }));

    const totalQ = chapters.reduce((a, ch) => a + (ch.q || 0), 0);
    this._bankStubsByBundle = {
      ...this._bankStubsByBundle,
      [bundleId]: { ...stub, loaded: true, questions: totalQ, chapters },
    };
  }

  async _ensureAllBanksLoaded() {
    const ids = Object.keys(this._bankStubsByBundle || {});
    await Promise.all(ids.map((id) => this._ensureBankLoaded(id)));
  }

  async _applyEnrollmentFilter(items) {
    if (!this.profileId) return items;
    try {
      const enrollments = await ProgressStore.listEnrollments(this.profileId);
      if (!enrollments.length) {
        const landing = new Set((await ProgressStore.get('meta', 'landing_sources').catch(() => null))?.value || []);
        if (landing.size) {
          items = items.filter((item) => !landing.has(this._bundleOf(item)));
        }
        this._backfillEnrollments(items);
        return items;
      }
      const enrolledIds = new Set(enrollments.map((e) => e.courseId));
      return items.filter((item) => {
        const bundleId = this._bundleOf(item);
        return !bundleId || enrolledIds.has(bundleId);
      });
    } catch { return items; }
  }

  async _backfillEnrollments(items) {
    if (!this.profileId) return;
    const flagKey = `enrollments_backfilled_${this.profileId}`;
    try {
      const flag = await ProgressStore.get('meta', flagKey);
      if (flag?.value) return;
      const bundleIds = new Set(items.map((i) => this._bundleOf(i)).filter(Boolean));
      for (const bundleId of bundleIds) {
        await ProgressStore.enroll(this.profileId, bundleId, { source: 'backfill' });
      }
      await ProgressStore.put('meta', { key: flagKey, value: true });
    } catch { /* best-effort */ }
  }

  async _loadProgress() {
    if (!this.profileId) return;
    try {
      this._lessonRows = await ProgressStore.getAllFromIndex('lessonProgress', 'by_profile', this.profileId);
    } catch { this._lessonRows = []; }
  }

  async _loadPracticeTests() {
    if (!this.profileId) { this._practiceLoading = false; return; }
    if (this._tidiedFor !== this.profileId) {
      this._tidiedFor = this.profileId;
      const pid = this.profileId;
      import('../../core/practice/cleanup.js')
        .then(({ cleanupPractice }) => cleanupPractice(pid))
        .then((n) => import('../../core/practice/compact.js')
          .then(({ compactPractice }) => compactPractice(pid))
          .catch(() => 0)
          .then((m) => n + m))
        .then((n) => { if (n && this.profileId === pid) { this._loadPracticeTests(); this._loadCompletedAttempts(); } })
        .catch(() => {});
    }
    try {
      const rows = await PracticeTestBuilder.listPracticeTests(this.profileId);
      this._practiceTests = rows.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      this._practiceMissing = await PracticeTestBuilder.missingCourses(rows);
    } catch { /* best-effort */ } finally {
      this._practiceLoading = false;
    }
  }

  async _loadCompletedAttempts() {
    if (!this.profileId) return;
    try {
      const rows = await ProgressStore.getAllFromIndex('testAttempts', 'by_profile', this.profileId);
      const completed = {};
      const paused = {};
      for (const row of rows) {
        if (row.completedAt) {
          if (!completed[row.testId] || row.completedAt > completed[row.testId].completedAt) {
            completed[row.testId] = row;
          }
        } else if (row.lastAccessedAt && (!paused[row.testId] || row.lastAccessedAt > paused[row.testId].lastAccessedAt)) {
          paused[row.testId] = row;
        }
      }
      this._completedAttempts = completed;
      this._pausedAttempts = paused;
    } catch { /* best-effort */ }
  }

  async _loadSyncNote() {
    if (!this.profileId || !Array.isArray(this._catalog)) return;
    try {
      const visible = new Set(this._catalog.map((i) => i._remoteSource).filter(Boolean));
      if (!visible.size) { this._syncNote = []; return; }
      const { homeNote } = await import('../../core/sync/courseAutoAdd.js');
      this._syncNote = await homeNote(this.profileId, visible);
    } catch { this._syncNote = []; }
  }

  async _dismissSyncNote() {
    this._syncNote = [];
    try {
      const { dismissHomeNote } = await import('../../core/sync/courseAutoAdd.js');
      await dismissHomeNote(this.profileId);
    } catch { /* best-effort */ }
  }

  async _loadNameCard() {
    if (!this.profileId) return;
    try {
      const unnamed = await AuthService.unnamedProfile();
      if (!unnamed || unnamed.profileId !== this.profileId) { this._nameCard = false; return; }
      if ((await ProgressStore.get('meta', NAME_CARD_KEY))?.value) { this._nameCard = false; return; }
      const rows = await ProgressStore.getAllFromIndex('lessonProgress', 'by_profile', this.profileId);
      this._nameCard = rows.some((r) => r && r.completed && !String(r.lessonId || '').includes('coauthor-showcase/'));
    } catch { this._nameCard = false; }
  }

  async _dismissNameCard() {
    this._nameCard = false;
    try { await ProgressStore.put('meta', { key: NAME_CARD_KEY, value: Date.now() }); } catch { /* best-effort */ }
  }

  async _loadFlagWaiting() {
    if (!this.profileId) return;
    try {
      const { list } = await import('../../core/FeedbackService.js');
      this._flagWaiting = (await list(this.profileId, { status: 'draft' })).length;
    } catch { this._flagWaiting = 0; }
  }

  async _loadTried() {
    this._tried = null;
    if (!this.profileId) return;
    try {
      if ((await ProgressStore.listEnrollments(this.profileId)).length) return;
      const row = await ProgressStore.get('meta', 'tried_lesson');
      const v = row?.value;
      if (!v?.bundleId || !v.courseTitle) return;
      const sources = await CourseSourceManager.listSources();
      if (sources.some((r) => r.bundleId === v.bundleId)) this._tried = v;
    } catch { /* best-effort */ }
  }

  async _addTried() {
    const v = this._tried;
    if (!v || !this.profileId || this._triedBusy) return;
    this._triedBusy = true;
    try {
      await ProgressStore.enroll(this.profileId, v.bundleId, { source: 'landing' });
      const row = await ProgressStore.get('meta', 'landing_sources').catch(() => null);
      const list = Array.isArray(row?.value) ? row.value : [];
      if (list.includes(v.bundleId)) {
        await ProgressStore.put('meta', { key: 'landing_sources', value: list.filter((b) => b !== v.bundleId) });
      }
      this._tried = null;
      await this._loadCatalog();
    } catch (e) {
      console.warn('[home] add tried course failed:', e?.message);
    } finally {
      this._triedBusy = false;
    }
  }

  /* ── Derived models ─────────────────────────────────────────────────── */
  _deriveShelf() {
    const modules = (this._catalog || []).filter((i) => i.type === 'module');
    const grouped = groupShelf(modules, (m) => this._bundleOf(m));
    const progressByRef = {};
    for (const r of this._lessonRows || []) {
      progressByRef[String(r.lessonId).replace(/^\//, '')] = r;
    }
    return buildShelfModel(grouped, {
      progressByRef,
      bundleOf: (m) => this._bundleOf(m),
      expandRef: CourseSourceManager.expandRef.bind(CourseSourceManager),
      coversByBundle: this._coversByBundle,
      banksByBundle: this._bankStubsByBundle,
      unitsByBundle: this._unitsByBundle,
      triedLessonId: this._triedLessonId,
      needsUpdate: (item) => !!(item?._needsUpdate || needsNewerEngine(item)),
    });
  }

  _deriveTests() {
    const out = [];
    // Practice tests (IDB)
    for (const pt of this._practiceTests || []) {
      const testId = `practice:${pt.practiceTestId}`;
      const paused = this._pausedAttempts[testId];
      const done = this._completedAttempts[testId];
      const missing = this._practiceMissing.get(pt.practiceTestId) || null;
      const questions = pt.questions?.length || 0;
      const answered = paused?.responses ? Object.keys(paused.responses).length : 0;
      const score = done && done.maxScore > 0 ? Math.round((done.totalScore / done.maxScore) * 100) : 0;
      const status = paused ? 'paused' : (done ? 'finished' : 'ready');
      out.push({
        id: testId,
        practiceTestId: pt.practiceTestId,
        type: 'practice',
        title: textOf(pt.title) || 'Practice Test',
        subject: pt.criteria?.subject || 'science',
        questions,
        answered,
        mins: pt.durationMinutes || Math.max(5, Math.round(questions * 1.5)),
        status,
        score,
        attempts: done ? 1 : 0,
        lastAccessedAt: paused?.lastAccessedAt || 0,
        completedAt: done?.completedAt || 0,
        updatedAt: pt.updatedAt || pt.createdAt || 0,
        isCheck: pt.criteria?.kind === 'check',
        autoPlan: pt.source === 'auto' && !!pt.criteria?.auto,
        missingCourse: missing,
        href: `#/test/${testId}`,
      });
    }
    // Catalog mock exams / tests
    for (const item of (this._catalog || []).filter((i) => i.type === 'test')) {
      const testId = item.path.replace(/^content\//, '');
      const paused = this._pausedAttempts[testId];
      const done = this._completedAttempts[testId];
      const questions = item.questions?.length || 0;
      const answered = paused?.responses ? Object.keys(paused.responses).length : 0;
      const score = done && done.maxScore > 0 ? Math.round((done.totalScore / done.maxScore) * 100) : 0;
      const status = paused ? 'paused' : (done ? 'finished' : 'ready');
      out.push({
        id: testId,
        type: 'mock',
        title: textOf(item.title) || item.path.split('/').pop().replace(/\.json$/i, ''),
        subject: item.subject || 'science',
        questions,
        answered,
        mins: item.durationMinutes || Math.max(10, Math.round(questions * 1.5)),
        status,
        score,
        attempts: done ? 1 : 0,
        lastAccessedAt: paused?.lastAccessedAt || 0,
        completedAt: done?.completedAt || 0,
        updatedAt: 0,
        isCheck: false,
        autoPlan: false,
        missingCourse: null,
        href: `#/test/${testId}`,
      });
    }
    return out;
  }

  _derivePools(courses) {
    const pools = [];
    for (const [bundleId, stub] of Object.entries(this._bankStubsByBundle || {})) {
      if (!stub.count) continue;
      const course = courses.find((c) => c.id === bundleId) || null;
      const coverInfo = this._coversByBundle[bundleId] || {};
      pools.push({
        id: `pool:${bundleId}`,
        bundleId,
        title: course?.title || stub.title || bundleId,
        subject: course?.subject || stub.subject || 'science',
        cover: course?.cover || coverInfo.cover || null,
        coverFallback: course?.coverFallback || coverInfo.coverFallback || null,
        status: course?.status || 'not_started',
        lastAccessedAt: course?.lastAccessedAt || 0,
        units: course?.units || [],
        bankCount: stub.count,
        questions: stub.questions,
        loaded: !!stub.loaded,
        chapters: stub.chapters || [],
      });
    }
    return pools;
  }

  /* ── Interactions ───────────────────────────────────────────────────── */
  _setTab(tab) {
    if (!VALID_TABS.has(tab)) return;
    this._tab = tab;
    this._menuId = null;
    this._libSheet = false;
    this._pracSheet = false;
    try { sessionStorage.setItem(TAB_STORAGE_KEY, tab); } catch { /* ignore */ }
    history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/?tab=${tab}`);
    window.scrollTo({ top: 0 });
    if (tab === 'practice') this._ensureAllBanksLoaded();
  }

  async _shareCourse(course) {
    this._menuId = null;
    if (!course) return;
    const first = course.parts?.[0];
    const { shareCourse } = await import('../components/ShareSheet.js');
    shareCourse({
      bundleId: course.id,
      moduleId: first?.moduleId || null,
      title: course.title || '',
    });
  }

  async _openWizard() {
    if (!this._wizardReady) {
      await import('../components/PracticeTestWizard.js');
      this._wizardReady = true;
      await this.updateComplete;
    }
    this.shadowRoot?.getElementById('practiceTestWizard')?.openWizard?.();
  }

  async _openPool(bundleId) {
    this._pickerBundleId = bundleId;
    if (!this._banksLoaded.has(bundleId)) {
      this._pickerLoading = true;
      await this._ensureBankLoaded(bundleId);
      this._pickerLoading = false;
    }
  }

  async _startBankPractice(pool, chapters, count = 10) {
    if (!this.profileId || !chapters?.length || this._pickerBusy) return;
    this._pickerBusy = true;
    try {
      const bankItems = chapters.map((ch) => ({
        path: ch.path,
        bundleId: ch.bundleId || pool.bundleId,
        subject: pool.subject,
        title: { en: ch.title },
      }));
      const qPool = await PracticeTestBuilder.loadQuestionPool(bankItems);
      const chosen = samplePoolByCount(qPool, count);
      if (!chosen.length) { this._pickerBusy = false; return; }
      const titleText = chapters.length === 1
        ? `${chapters[0].title} Practice`
        : `${pool.title} (${chapters.length} chapters)`;
      const def = PracticeTestBuilder.buildDefinition({
        title: { en: titleText },
        source: 'manual',
        criteria: { subject: pool.subject, kind: 'bank-pick' },
        durationMinutes: Math.max(5, Math.round(chosen.length * 1.5)),
        chosenEntries: chosen,
      });
      const row = await PracticeTestBuilder.savePracticeTest(this.profileId, def);
      this._pickerBundleId = null;
      await this._loadPracticeTests();
      window.location.hash = `#/test/practice:${row.practiceTestId}`;
    } catch (e) {
      console.warn('[home] bank practice start failed:', e?.message);
    } finally {
      this._pickerBusy = false;
    }
  }

  _onRetake(e, testId) {
    e.preventDefault();
    showConfirm(
      'You already completed this test. Retaking it will replace your previous result.',
      'Test already attempted',
      'Retake Test',
      'Review Results',
    ).then((retake) => {
      window.location.hash = retake ? `#/test/${testId}` : `#/test/${testId}?review=1`;
    });
  }

  _onFilterEvent(e) {
    const { scope, facetId, value, open } = e.detail || {};
    const isLib = scope === 'lib';
    if (e.type === 'shelf-query') {
      if (isLib) this._libQ = value; else this._pracQ = value;
    } else if (e.type === 'shelf-facet') {
      const facets = isLib ? LIBRARY_FACETS : PRACTICE_FACETS;
      const f = facets.find((x) => x.id === facetId);
      if (!f) return;
      const cur = isLib ? { ...this._libSel } : { ...this._pracSel };
      if (f.single) {
        cur[facetId] = cur[facetId] === value ? '' : value;
      } else {
        const arr = cur[facetId] || [];
        cur[facetId] = arr.includes(value) ? arr.filter((x) => x !== value) : [...arr, value];
      }
      if (isLib) this._libSel = cur; else this._pracSel = cur;
    } else if (e.type === 'shelf-clear') {
      if (isLib) this._libSel = { status: this._libSel.status, subject: [], course: [] };
      else this._pracSel = { type: this._pracSel.type, subject: [] };
    } else if (e.type === 'shelf-view') {
      this._libView = value;
    } else if (e.type === 'shelf-sort') {
      this._libSort = value;
    } else if (e.type === 'shelf-sheet-toggle') {
      if (isLib) this._libSheet = !!open; else this._pracSheet = !!open;
    }
  }

  /* ── Render helpers: notices & empty shelf ──────────────────────────── */
  _renderSyncNote() {
    const list = this._syncNote || [];
    if (!list.length) return '';
    const titles = list.map((a) => a.title).join(', ');
    const from = [...new Set(list.map((a) => a.from).filter(Boolean))].join(', ');
    return html`
      <div class="sync-note" role="status">
        ${iconBookClosed}
        <span class="sync-note-text">${tr('home.sync_added_lead', 'New on your shelf:')} <b>${titles}</b>.
          ${from ? html`<span class="sync-note-from">${tr('home.sync_added_from', 'Added from {from}.', { from })}</span>` : ''}</span>
        <button type="button" class="sync-note-x" aria-label=${tr('home.sync_added_close', 'Close this note')} @click=${this._dismissSyncNote}>${iconClose}</button>
      </div>
    `;
  }

  _renderNameCard() {
    if (!this._nameCard) return '';
    return html`
      <section class="name-card" aria-label="Add your name and class">
        <button type="button" class="sync-note-x name-card-x" aria-label="Not now" title="Not now" @click=${this._dismissNameCard}>${iconClose}</button>
        <h3 class="name-card-h">Add your name and class</h3>
        <p class="name-card-sub">Nice work on your first lesson. Add your name so your progress is yours. Already use CoAuthor on another device? You can link it there too.</p>
        <a class="btn-3d btn-primary name-card-go" href="#/start">Add my name</a>
      </section>
    `;
  }

  _renderFlagNudge() {
    const n = this._flagWaiting;
    if (!n) return '';
    const text = this.adult
      ? trn('home.flag_nudge_adult', n, '1 flagged slide is waiting to send.', '{n} flagged slides are waiting to send.')
      : trn('home.flag_nudge', n, '1 flagged slide is waiting for a grown-up to send.', '{n} flagged slides are waiting for a grown-up to send.');
    return html`<a class="flag-nudge" href="#/parent?open=outbox">${iconFlag}<span>${text}</span></a>`;
  }

  _renderEmptyShelf() {
    const tried = this._tried?.courseTitle ? this._tried : null;
    return html`
      <section class="shelf-empty" aria-labelledby="shelf-empty-h">
        ${this.look !== 'plain' ? html`<companion-slot class="shelf-empty-q" size="sm" expression="happy" .act=${'point'} rest-after="6000"></companion-slot>` : ''}
        <div class="shelf-empty-text">
          <h3 id="shelf-empty-h">${tr('home.empty_title', 'Your shelf is empty.')}</h3>
          <p>${tr('home.empty_body', 'Find a course to start.')}</p>
          <div class="shelf-empty-actions">
            ${tried ? html`<button type="button" class="btn-3d btn-primary" ?disabled=${this._triedBusy}
              @click=${this._addTried}>${tr('home.empty_add', 'Add {course} to your shelf', { course: tried.courseTitle })}</button>` : ''}
            <a class="btn-3d ${tried ? 'btn-secondary' : 'btn-primary'}" href="#/discover">${tr('home.empty_cta', 'Find a course')}</a>
          </div>
        </div>
      </section>
    `;
  }

  /* ── Study tab ──────────────────────────────────────────────────────── */
  _renderLoading(label = 'Loading your shelf…') {
    return html`
      <div class="shelf-loading" role="status" aria-live="polite">
        <app-loader size="64" label=${label}></app-loader>
      </div>
    `;
  }

  _renderStudy(m) {
    if (this._catalog === null) return this._renderLoading('Loading your shelf…');
    const notices = [this._renderSyncNote(), this._renderNameCard(), this._renderFlagNudge()].filter(Boolean);
    const isEmptyCatalog = Array.isArray(this._catalog) && !this._catalog.length;
    if (isEmptyCatalog) {
      return html`
        ${notices.length ? html`<div class="notices">${notices}</div>` : ''}
        ${this._renderEmptyShelf()}
        <practice-today-card .profileId=${this.profileId}></practice-today-card>
      `;
    }

    const hero = m.hero;
    let heroEl = '';
    if (hero) {
      const p = hero.nextPart;
      const li = hero.nextLessonIdx >= 0 ? hero.nextLessonIdx : 0;
      const unit = hero.units.find((u) => u.code === p?.unit);
      const where = hero.multi && p
        ? `${unit ? `${unit.label} · ` : ''}Part ${p.index + 1} of ${hero.partsTotal}`
        : `${hero.lessonsTotal} ${hero.lessonsTotal === 1 ? 'lesson' : 'lessons'}`;
      const wave = m.heroIsStarter && !this._quillWaved;
      if (wave) this._quillWaved = true;
      heroEl = html`
        <module-hero-card
          variant="shelf"
          .heading=${hero.title}
          .subject=${hero.subject}
          .cover=${hero.cover || ''}
          .coverFallback=${hero.coverFallback || ''}
          .coverSeed=${hero.path}
          .courseHref=${hero.href}
          .where=${where}
          .starter=${m.heroIsStarter}
          .waveOnce=${wave}
          .recency=${relTime(hero.lastAccessedAt)}
          .upNextCode=${hero.multi && p?.code ? p.code : String(li + 1)}
          .upNextIsNum=${!(hero.multi && p?.code)}
          .upNextLabel=${p ? `${hero.multi ? p.title : 'Up next'} · Lesson ${li + 1} of ${p.total}` : ''}
          .upNextTitle=${hero.nextLesson?.title || ''}
          .upNextDone=${p?.done || 0}
          .upNextTotal=${p?.total || 0}
          .progress=${hero.progress}
          .ctaLabel=${m.heroIsStarter ? 'Start lesson 1' : hero.continueVerb}
          .ctaHref=${hero.nextLessonHref}
          .progressDoneLabel=${hero.multi ? `${hero.partsDone} of ${hero.partsTotal}` : `${hero.lessonsDone} of ${hero.lessonsTotal}`}
          .progressUnitLabel=${hero.multi ? 'parts done' : 'lessons done'}
          .starterMeta=${hero.multi ? `${hero.partsTotal} parts · ${hero.lessonsTotal} lessons` : `${hero.lessonsTotal} lessons`}
        ></module-hero-card>
      `;
    }

    return html`
      ${notices.length ? html`<div class="notices">${notices}</div>` : ''}
      <div class="today ${heroEl ? '' : 'single-col'}">
        ${heroEl}
        <div class="lamp-wrap">
          <practice-today-card .profileId=${this.profileId}></practice-today-card>
        </div>
      </div>

      ${m.recent.length ? html`
        <section class="sect">
          <header class="sect-head">
            <h2>Jump back in</h2>
            ${m.recentTotal > m.recent.length ? html`
              <button type="button" class="sect-link" @click=${() => { this._libSel = { ...this._libSel, status: 'in_progress' }; this._setTab('library'); }}>
                See all ${m.recentTotal} ${shelfIcons.right}
              </button>
            ` : ''}
          </header>
          <div class="tiles"
            @shelf-menu-toggle=${(e) => { this._menuId = this._menuId === e.detail.id ? null : e.detail.id; }}
            @shelf-share=${(e) => this._shareCourse(e.detail.course)}
          >
            ${m.recent.map((entry) => html`
              <shelf-tile .entry=${entry} .menuOpen=${entry.kind === 'course' && this._menuId === entry.course.id}></shelf-tile>
            `)}
          </div>
        </section>
      ` : ''}

      ${m.waiting.length ? html`
        <section class="sect">
          <header class="sect-head">
            <h2>Waiting on your shelf</h2>
            <span class="sect-count">${m.waiting.length} not started</span>
            <button type="button" class="sect-link" @click=${() => { this._libSel = { ...this._libSel, status: 'not_started' }; this._setTab('library'); }}>
              Library ${shelfIcons.right}
            </button>
          </header>
          <div class="ledge">
            <div class="ledge-row">
              ${m.waiting.map((c) => {
                const sub = subjectOf(c.subject);
                return html`
                  <a class="book" href=${c.href} style=${toneStyle(c.subject)}>
                    <span class="book-cover">
                      <shelf-cover compact .cover=${c.cover || ''} .coverFallback=${c.coverFallback || ''} .subject=${c.subject} .heading=${c.title} .seed=${c.path}></shelf-cover>
                    </span>
                    <span class="book-title">${c.title}</span>
                    <span class="book-meta">${subjectGlyph(sub.icon)} ${c.multi ? `${c.partsTotal} parts` : `${c.lessonsTotal} lessons`}</span>
                  </a>
                `;
              })}
            </div>
          </div>
        </section>
      ` : ''}
    `;
  }

  /* ── Library tab ────────────────────────────────────────────────────── */
  _renderLibrary(parts, courses) {
    if (this._catalog === null) return this._renderLoading('Loading your library…');
    const m = libraryModel(parts, courses, {
      query: this._libQ,
      sel: this._libSel,
      sort: this._libSort,
      view: this._libView,
    });
    const nF = activeFacetCount(LIBRARY_FACETS, this._libSel);
    const q = this._libQ.trim();
    const filtering = !!q || nF > 0 || !!this._libSel.status;
    const courseN = new Set(m.rows.map((r) => r.part.courseId)).size;
    const resultText = filtering
      ? `${m.rows.length} ${m.rows.length === 1 ? 'part' : 'parts'}${courseN > 1 ? ` in ${courseN} courses` : ''}${q ? ` for “${q}”` : ''}`
      : '';

    return html`
      <shelf-filter-bar
        scope="lib"
        .facets=${LIBRARY_FACETS}
        .options=${m.options}
        .sel=${this._libSel}
        .query=${this._libQ}
        placeholder="Search titles, lessons or codes like V.6"
        .sort=${this._libSort}
        .view=${this._libView}
        showViewToggle
        showSort
        .resultCountText=${resultText}
        sheetTitle="Filter your library"
        sheetCtaText="Show ${m.rows.length} parts"
        .sheetOpen=${this._libSheet}
        @shelf-query=${this._onFilterEvent}
        @shelf-facet=${this._onFilterEvent}
        @shelf-clear=${this._onFilterEvent}
        @shelf-view=${this._onFilterEvent}
        @shelf-sort=${this._onFilterEvent}
        @shelf-sheet-toggle=${this._onFilterEvent}
      >
        ${!m.rows.length
          ? this._renderEmptySearch('lib')
          : q
            ? m.tiers.map((t) => this._renderSearchTier(t))
            : this._libView === 'flat'
              ? html`<div class="rows card-list">${this._renderCappedFlat(m.flat)}</div>`
              : this._renderLibraryGroups(m.groups, filtering)}
      </shelf-filter-bar>
    `;
  }

  _renderEmptySearch(scope) {
    const q = (scope === 'lib' ? this._libQ : this._pracQ).trim();
    return html`
      <div class="empty">
        ${this.look !== 'plain' ? html`<companion-slot size="sm" expression="surprised" idle rest-after="8400"></companion-slot>` : ''}
        <h3>${q ? `Nothing called “${q}” here` : 'Nothing matches these filters'}</h3>
        <p>${scope === 'lib'
          ? html`Try a lesson name, a word from a title, or a code like <b>V.6</b>.`
          : 'Try a chapter name, or clear the filters.'}</p>
        <button type="button" class="btn-ghost" @click=${() => {
          if (scope === 'lib') { this._libQ = ''; this._libSel = { status: '', subject: [], course: [] }; }
          else { this._pracQ = ''; this._pracSel = { type: '', subject: [] }; }
        }}>Clear search and filters</button>
      </div>
    `;
  }

  _renderMoreBtn(key, hidden, courseTitle) {
    return html`
      <button type="button" class="more-row" @click=${() => {
        const next = new Set(this._libMore); next.add(key); this._libMore = next;
      }}>${shelfIcons.down}Show ${hidden} more from ${courseTitle}</button>
    `;
  }

  _renderSearchTier(t) {
    const total = t.groups.reduce((a, g) => a + g.rows.length, 0);
    return html`
      <section class="lib-sect tier">
        <header class="sect-head"><h2>${t.title}</h2><span class="sect-count">${total}</span></header>
        ${t.groups.map((g) => {
          const c = g.course;
          if (!c.multi) return html`<div class="rows card-list">${this._renderPartRow(g.rows[0], true)}</div>`;
          const key = `${t.id}:${c.id}`;
          const open = this._libMore.has(key);
          const shown = open ? g.rows : g.rows.slice(0, CAP_PER_COURSE);
          return html`
            <div class="sgroup" style=${toneStyle(c.subject)}>
              <div class="sgroup-head">
                <span class="row-thumb"><shelf-cover compact .cover=${c.cover || ''} .coverFallback=${c.coverFallback || ''} .subject=${c.subject}></shelf-cover></span>
                <b>${highlightMatch(c.title, this._libQ)}</b>
                <em>${g.rows.length} ${g.rows.length === 1 ? 'match' : 'matches'}</em>
              </div>
              <div class="rows">
                ${shown.map((r) => this._renderPartRow(r, false))}
                ${g.rows.length > shown.length ? this._renderMoreBtn(key, g.rows.length - shown.length, c.title) : ''}
              </div>
            </div>
          `;
        })}
      </section>
    `;
  }

  _renderCappedFlat(flat) {
    const seen = new Map();
    const total = new Map();
    for (const r of flat) total.set(r.part.courseId, (total.get(r.part.courseId) || 0) + 1);
    const out = [];
    for (const r of flat) {
      const id = r.part.courseId;
      const n = (seen.get(id) || 0) + 1;
      seen.set(id, n);
      const key = `flat:${id}`;
      if (n > CAP_PER_COURSE && !this._libMore.has(key)) continue;
      out.push(this._renderPartRow(r, true));
      if (n === CAP_PER_COURSE && total.get(id) > CAP_PER_COURSE && !this._libMore.has(key)) {
        out.push(this._renderMoreBtn(key, total.get(id) - CAP_PER_COURSE, r.part.courseTitle));
      }
    }
    return out;
  }

  _renderLibraryGroups(groups, filtering) {
    if (filtering || this._libSort === 'az') {
      return groups.map((g) => this._renderCourseBlock(g, filtering));
    }
    const labels = { in_progress: 'In progress', not_started: 'Not started yet', finished: 'Finished' };
    return ['in_progress', 'not_started', 'finished'].map((st) => {
      const gs = groups.filter((g) => g.course.status === st);
      if (!gs.length) return '';
      return html`
        <section class="lib-sect">
          <header class="sect-head">
            <h2>${labels[st]}</h2>
            <span class="sect-count">${gs.length} ${gs.length === 1 ? 'course' : 'courses'}</span>
          </header>
          ${gs.map((g) => this._renderCourseBlock(g, false))}
        </section>
      `;
    });
  }

  _renderCourseBlock(g, filtering) {
    const c = g.course;
    const sub = subjectOf(c.subject);
    const q = this._libQ;

    if (!c.multi) {
      const r = g.rows[0];
      const p = r.part;
      return html`
        <article class="cblock is-single" style=${toneStyle(c.subject)}>
          <a class="cb-head" href=${c.href}>
            <span class="cb-thumb">
              <shelf-cover compact .cover=${c.cover || ''} .coverFallback=${c.coverFallback || ''} .subject=${c.subject} .heading=${c.title} .seed=${c.path}></shelf-cover>
            </span>
            <span class="cb-text">
              <span class="cb-title">${highlightMatch(c.title, q)}</span>
              <span class="cb-meta">
                ${subjectGlyph(sub.icon)} ${sub.label} · ${c.lessonsTotal} ${c.lessonsTotal === 1 ? 'lesson' : 'lessons'}
                ${p.status === 'in_progress' && p.nextLesson ? html` · <span class="nextline">Next: ${p.nextLesson.title}</span>` : ''}
                ${c.needsUpdate ? html`<span class="tag is-warn">${tr('course.needs_update_badge', 'Needs update')}</span>` : ''}
              </span>
              ${this._renderMatchReason(r.match, q)}
            </span>
            <span class="cb-side">
              ${p.status === 'not_started' ? '' : html`${renderPips(p.done, p.total)}${this._renderStatusTag(p, false)}`}
            </span>
            <span class="chev">${shelfIcons.chev}</span>
          </a>
        </article>
      `;
    }

    const open = this._libOpen.has(c.id);
    const units = unitsOf(c, g.rows);
    const statusWord = { in_progress: 'in progress', not_started: 'not started', finished: 'finished' }[this._libSel.status] || 'matching';
    const pct = Math.round((c.progress || 0) * 100);

    return html`
      <article class="cblock is-multi ${open ? 'is-open' : ''}" style=${toneStyle(c.subject)}>
        <div class="cb-head">
          <a class="cb-thumb" href=${c.href} aria-label="Open ${c.title}">
            <shelf-cover compact .cover=${c.cover || ''} .coverFallback=${c.coverFallback || ''} .subject=${c.subject} .heading=${c.title} .seed=${c.path}></shelf-cover>
          </a>
          <span class="cb-text">
            <a class="cb-title" href=${c.href} style="text-decoration:none;color:inherit;">${highlightMatch(c.title, q)}</a>
            <span class="cb-meta">
              ${subjectGlyph(sub.icon)} ${sub.label} · ${c.partsTotal} parts · ${c.lessonsTotal} lessons
              ${c.needsUpdate ? html`<span class="tag is-warn">${tr('course.needs_update_badge', 'Needs update')}</span>` : ''}
            </span>
            <span class="cb-prog">
              ${renderMeter(c.progress)}
              <span>${c.partsDone} of ${c.partsTotal} parts${this.gamified ? '' : ` · ${pct}%`}</span>
            </span>
            ${filtering && !open && units.some((u) => u.unit) ? html`
              <span class="unit-strip">
                <span class="us-label">${g.rows.length} ${statusWord}:</span>
                ${units.map((u) => u.unit ? html`
                  <button type="button" class="us-chip" title="${u.unit.label}${u.unit.title ? `: ${u.unit.title}` : ''}"
                    @click=${() => {
                      const nextOpen = new Set(this._libOpen); nextOpen.add(c.id); this._libOpen = nextOpen;
                      const nextUnits = new Set(this._libUnits); nextUnits.add(`${c.id}/${u.unit.code}`); this._libUnits = nextUnits;
                    }}>
                    ${u.unit.code}<em>${u.rows.length}</em>
                  </button>
                ` : '')}
              </span>
            ` : ''}
          </span>
          <span class="cb-actions">
            ${c.nextPart && c.status !== 'not_started' ? html`
              <a class="btn-3d btn-primary btn-sm" href=${c.nextLessonHref}>Continue${c.nextPart.code ? ` ${c.nextPart.code}` : ''}</a>
            ` : ''}
            <button type="button" class="btn-ghost btn-sm" aria-expanded=${String(open)} @click=${() => {
              const next = new Set(this._libOpen);
              if (next.has(c.id)) next.delete(c.id); else next.add(c.id);
              this._libOpen = next;
            }}>
              ${open ? 'Hide parts' : (filtering ? `Show ${g.rows.length}` : `Show ${c.partsTotal} parts`)}
              ${shelfIcons.down}
            </button>
          </span>
        </div>
        ${open ? html`
          <div class="cb-body">
            ${units.map((u) => this._renderUnitGroup(c, u, filtering))}
          </div>
        ` : ''}
      </article>
    `;
  }

  _renderUnitGroup(c, u, filtering) {
    if (!u.unit) return html`<div class="rows">${u.rows.map((r) => this._renderPartRow(r, false))}</div>`;
    const key = `${c.id}/${u.unit.code}`;
    const open = this._libUnits.has(key);
    const done = u.total > 0 && u.done === u.total;
    return html`
      <section class="unit ${open ? 'is-open' : ''}">
        <button type="button" class="unit-head" aria-expanded=${String(open)} @click=${() => {
          const next = new Set(this._libUnits);
          if (next.has(key)) next.delete(key); else next.add(key);
          this._libUnits = next;
        }}>
          <span class="unit-code ${done ? 'is-done' : ''}">${done ? shelfIcons.check : u.unit.code}</span>
          <span class="unit-name"><b>${u.unit.label}</b> ${u.unit.title}</span>
          <span class="unit-count">${filtering ? `${u.rows.length} of ${u.total}` : `${u.done}/${u.total}`}</span>
          <span class="chev">${shelfIcons.chev}</span>
        </button>
        ${open ? html`<div class="rows">${u.rows.map((r) => this._renderPartRow(r, false))}</div>` : ''}
      </section>
    `;
  }

  _renderPartRow(r, flat) {
    const p = r.part;
    const q = this._libQ;
    return html`
      <a class="row s-${p.status}" href=${p.href} style=${toneStyle(p.subject)}>
        ${flat
          ? html`<span class="row-thumb"><shelf-cover compact .cover=${p.cover || ''} .coverFallback=${p.coverFallback || ''} .subject=${p.subject}></shelf-cover></span>`
          : html`<span class="row-code s-${p.status}">${p.code || p.index + 1}</span>`}
        <span class="row-text">
          <span class="row-title">${flat && p.code ? html`<span class="row-code-inline">${p.code}</span>` : ''}${highlightMatch(p.title, q)}</span>
          ${flat
            ? html`<span class="row-sub">${p.multi ? p.courseTitle : `${subjectOf(p.subject).label} · ${p.total} lessons`}${p.lastAccessedAt ? ` · ${relTime(p.lastAccessedAt)}` : ''}</span>`
            : (p.status === 'in_progress' && p.nextLesson ? html`<span class="row-sub nextline">Next: ${p.nextLesson.title}</span>` : '')}
          ${this._renderMatchReason(r.match, q)}
        </span>
        <span class="row-side">
          ${renderPips(p.done, p.total)}
          <span class="pips-mini">${p.done}/${p.total}</span>
          ${this._renderStatusTag(p, true)}
        </span>
      </a>
    `;
  }

  _renderMatchReason(match, q) {
    if (!match?.field || !String(q || '').trim() || match.field === 'title') return '';
    const label = { lesson: 'Lesson', code: 'Code', course: 'Course', id: 'ID' }[match.field] || match.field;
    return html`<span class="reason">${label}: ${highlightMatch(match.text, q)}</span>`;
  }

  _renderStatusTag(p, compact) {
    if (p.status === 'finished') return html`<span class="tag is-done">${shelfIcons.check}${compact ? '' : 'Finished'}</span>`;
    if (p.status === 'in_progress') return html`<span class="tag is-going">In progress</span>`;
    return compact ? '' : html`<span class="tag is-new">New</span>`;
  }

  /* ── Practice tab ───────────────────────────────────────────────────── */
  _renderBuilderCard(inline = false) {
    return html`
      <div class="builder ${inline ? 'is-inline' : ''}">
        <div class="builder-art">
          ${this.look !== 'plain' ? html`<companion-slot size="sm" idle rest-after="8400"></companion-slot>` : ''}
          <span class="qcards" aria-hidden="true"><i></i><i></i><i></i></span>
        </div>
        <div class="builder-text">
          <h3>Make a practice test</h3>
          <p>Pick chapters and how long you have. Questions come from your banks.</p>
        </div>
        <button type="button" class="btn-3d btn-primary btn-sm builder-cta" @click=${this._openWizard}>
          ${shelfIcons.plus} New test
        </button>
      </div>
    `;
  }

  _renderPractice(tests, pools) {
    if (this._catalog === null || (this._practiceLoading && !tests.length && !pools.length)) {
      return this._renderLoading('Loading practice…');
    }
    const m = practiceModel(tests, pools, { query: this._pracQ, sel: this._pracSel });
    const nF = activeFacetCount(PRACTICE_FACETS, this._pracSel);
    const totalResults = m.paused.length + m.ready.length + m.finished.length + m.pools.length;
    const totalBankQ = m.pools.reduce((a, x) => a + (x.questions || 0), 0);
    const showPools = this._pracAllPools || this._pracQ.trim() || nF ? m.pools : m.pools.slice(0, 6);

    const sect = (title, items) => (items.length ? html`
      <section class="sect tight">
        <header class="sect-head"><h2>${title}</h2><span class="sect-count">${items.length}</span></header>
        <div class="tests">${items.map((t) => this._renderTestCard(t))}</div>
      </section>
    ` : '');

    return html`
      <shelf-filter-bar
        scope="prac"
        .facets=${PRACTICE_FACETS}
        .options=${m.options}
        .sel=${this._pracSel}
        .query=${this._pracQ}
        placeholder="Search tests and question bank chapters"
        sheetTitle="Filter practice"
        sheetCtaText="Show ${totalResults} results"
        .sheetOpen=${this._pracSheet}
        @shelf-query=${this._onFilterEvent}
        @shelf-facet=${this._onFilterEvent}
        @shelf-clear=${this._onFilterEvent}
        @shelf-sheet-toggle=${this._onFilterEvent}
      >
        <div slot="rail-top">${this._renderBuilderCard(false)}</div>
        <div slot="main-top">${this._renderBuilderCard(true)}</div>

        ${m.empty ? this._renderEmptySearch('prac') : ''}
        ${sect('Paused', m.paused)}
        ${sect('Ready to take', m.ready)}
        ${sect('Finished', m.finished)}

        ${m.pools.length ? html`
          <section class="sect tight">
            <header class="sect-head">
              <h2>Question banks</h2>
              <span class="sect-count">${totalBankQ > 0 ? `${totalBankQ.toLocaleString('en-IN')} questions` : `${m.pools.length} ${m.pools.length === 1 ? 'course' : 'courses'}`}</span>
            </header>
            <div class="pools">${showPools.map((x) => this._renderPoolCard(x))}</div>
            ${!this._pracAllPools && !this._pracQ.trim() && !nF && m.pools.length > 6 ? html`
              <button type="button" class="btn-ghost show-all" @click=${() => { this._pracAllPools = true; }}>
                Show all ${m.pools.length} banks ${shelfIcons.down}
              </button>
            ` : ''}
          </section>
        ` : ''}
      </shelf-filter-bar>
    `;
  }

  _renderTestCard(t) {
    const sub = subjectOf(t.subject);
    const q = this._pracQ;
    const kind = t.type === 'mock' ? 'Mock exam' : 'Practice test';
    const statusLine = t.status === 'paused'
      ? html`<span class="tstat">${renderMeter(t.questions ? t.answered / t.questions : 0)}<span>${t.answered} of ${t.questions} answered${t.lastAccessedAt ? ` · paused ${relTime(t.lastAccessedAt).toLowerCase()}` : ''}</span></span>`
      : t.status === 'finished'
        ? html`<span class="tstat"><span>Last attempt ${relTime(t.completedAt || t.updatedAt).toLowerCase() || 'completed'}</span></span>`
        : html`<span class="tstat"><span>${shelfIcons.clock} About ${t.mins} min</span></span>`;

    let cta;
    if (t.missingCourse) {
      cta = html`<span class="needs-course" aria-disabled="true">${PracticeTestBuilder.needsCourseText(t.missingCourse, this.adult)}</span>`;
    } else if (t.status === 'paused') {
      cta = html`<a class="btn-3d btn-primary btn-sm" href=${t.href}>Resume</a>`;
    } else if (t.status === 'finished') {
      cta = html`
        <a class="btn-ghost btn-sm" href="${t.href}?review=1">Review</a>
        <a class="btn-ghost btn-sm" href=${t.href} @click=${(e) => this._onRetake(e, t.id)}>Retake</a>
      `;
    } else {
      cta = html`<a class="btn-3d btn-primary btn-sm" href=${t.href}>Start</a>`;
    }

    return html`
      <article class="tcard s-${t.status}" style=${toneStyle(t.subject)}>
        <span class="tcard-art">${renderTestArt(t)}</span>
        <span class="tcard-text">
          <span class="kicker">${subjectGlyph(sub.icon)} ${kind}<span class="k-sub"> · ${sub.label}</span></span>
          <span class="tcard-title">${highlightMatch(t.title, q)}</span>
          <span class="tcard-meta">${t.questions} question${t.questions === 1 ? '' : 's'}${t.status !== 'ready' ? ` · ${t.mins} min` : ''}</span>
          ${statusLine}
        </span>
        <span class="tcard-cta">${cta}</span>
      </article>
    `;
  }

  _renderPoolCard(x) {
    const sub = subjectOf(x.subject);
    const q = this._pracQ;
    const chLabel = x.bankCount > 1 ? `${x.bankCount} chapters` : '1 chapter';
    const qLabel = x.questions > 0 ? ` · ${x.questions.toLocaleString('en-IN')} questions` : '';
    return html`
      <article class="pool" style=${toneStyle(x.subject)}>
        <button type="button" class="pool-head" @click=${() => this._openPool(x.bundleId)}>
          <span class="pool-thumb">
            <shelf-cover compact .cover=${x.cover || ''} .coverFallback=${x.coverFallback || ''} .subject=${x.subject} .heading=${x.title} .seed=${x.id}></shelf-cover>
          </span>
          <span class="pool-text">
            <span class="pool-title">${highlightMatch(x.title, q)}</span>
            <span class="pool-meta">${subjectGlyph(sub.icon)} ${chLabel}${qLabel}</span>
          </span>
          <span class="chev">${shelfIcons.chev}</span>
        </button>
        ${x.hits?.length ? html`
          <ul class="pool-hits">
            ${x.hits.slice(0, 4).map((h) => html`
              <li>
                ${h.code ? html`<span class="row-code-inline">${h.code}</span>` : ''}
                ${highlightMatch(h.title, q)}
                ${h.q ? html`<em>${h.q} q</em>` : ''}
                <button type="button" class="btn-ghost btn-xs" @click=${() => this._startBankPractice(x, [h], 10)}>Practice</button>
              </li>
            `)}
            ${x.hits.length > 4 ? html`
              <li><button type="button" class="link-btn" @click=${() => this._openPool(x.bundleId)}>See all ${x.hits.length} matching chapters</button></li>
            ` : ''}
          </ul>
        ` : ''}
      </article>
    `;
  }

  getGreeting() {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }

  render() {
    const { parts, courses } = this._deriveShelf();
    const tests = this._deriveTests();
    const pools = this._derivePools(courses);
    const stud = studyModel(courses, tests, { cap: this._isPhone ? 3 : 4 });
    const pracSummary = practiceModel(tests, pools, { query: '', sel: {} });
    const pracCount = pracSummary.paused.length + pracSummary.ready.length + pracSummary.finished.length + pracSummary.pools.length;
    const activePool = this._pickerBundleId ? pools.find((p) => p.bundleId === this._pickerBundleId) || null : null;

    return html`
      <section class="greet">
        <div>
          <p class="dateline">${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1>${this.getGreeting()}, ${this.userName}</h1>
        </div>
        ${this.gamified ? html`<streak-badge></streak-badge>` : ''}
      </section>

      <nav class="tabs" role="tablist" aria-label="Shelf">
        <button type="button" class="tab" role="tab" aria-selected=${String(this._tab === 'study')} @click=${() => this._setTab('study')}>
          ${shelfIcons.study}<span>Study</span>
        </button>
        <button type="button" class="tab" role="tab" aria-selected=${String(this._tab === 'library')} @click=${() => this._setTab('library')}>
          ${shelfIcons.library}<span>Library</span>${parts.length ? html`<em>${parts.length}</em>` : ''}
        </button>
        <button type="button" class="tab" role="tab" aria-selected=${String(this._tab === 'practice')} @click=${() => this._setTab('practice')}>
          ${shelfIcons.practice}<span>Practice</span>${pracCount ? html`<em>${pracCount}</em>` : ''}
        </button>
      </nav>

      <div class="tab-panel" role="tabpanel">
        ${this._tab === 'study'
          ? this._renderStudy(stud)
          : this._tab === 'library'
            ? this._renderLibrary(parts, courses)
            : this._renderPractice(tests, pools)}
      </div>

      <bank-picker
        .open=${!!this._pickerBundleId}
        .pool=${activePool}
        .loading=${this._pickerLoading}
        .busy=${this._pickerBusy}
        @bank-picker-close=${() => { this._pickerBundleId = null; }}
        @bank-picker-start=${(e) => this._startBankPractice(e.detail.pool, e.detail.chapters, e.detail.count)}
      ></bank-picker>

      ${this._wizardReady ? html`
        <practice-test-wizard
          id="practiceTestWizard"
          .profileId=${this.profileId}
          @practice-test-created=${() => this._loadPracticeTests()}
        ></practice-test-wizard>
      ` : ''}
    `;
  }
}

customElements.define('home-dashboard', HomeDashboard);
