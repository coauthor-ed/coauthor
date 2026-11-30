import { LitElement, html, css } from 'lit';
import { LessonModeMixin } from '../core/mixins/LessonModeMixin.js';
import { ParentAnalytics } from '../core/ParentAnalytics.js';
import { btn3dStyles } from './sharedStyles.js';
import { iconGrid, iconChart, iconClipboard, iconSliders, iconLock, iconPrint, iconGuide, iconNib, iconCompass, iconHelp, iconChevronDown } from './icons/uiIcons.js';
import './components/ParentalGateHold.js';
import './components/parent/ParentOverview.js';
import './components/parent/ParentProgress.js';
import './components/parent/ParentPractice.js';
import './components/parent/ParentSettings.js';
import './components/parent/ParentLockScreen.js';
import './components/NameStep.js';
import { ParentLock, offerFor } from '../core/parentLock.js';
import { gradeLabel } from '../core/gradeLabel.js';
import { AuthService } from '../core/AuthService.js';
import { SyncManager } from '../core/SyncManager.js';
import { EventBus } from '../core/EventBus.js';

/**
 * <parent-dashboard>: the parent area (route #/parent, reached from the
 * student menu). Behind the press-and-hold parental gate.
 *
 * Four tabs, so nothing is one long page:
 *   Overview   per-child at-a-glance cards           components/parent/ParentOverview.js
 *   Progress   one child's details (notes, 7 days,   components/parent/ParentProgress.js
 *              tests, subjects, lessons)
 *   Practice   that child's practice tests           components/parent/ParentPractice.js
 *   Settings   study goal, course sources, backup    components/parent/ParentSettings.js
 *              (each behind its own dialog)
 * Header actions: Help (a small disclosure menu with the guide links),
 * Print report (opens Progress, then window.print) and Lock (back to the
 * gate). Numbers come from src/core/ParentAnalytics.js.
 *
 * Parent-area lock (parent-device design sec 6.4, core/parentLock.js): on a
 * child's device whose parent kept the area on their own device, the gate
 * is replaced by <parent-lock-screen> (ask that device, or the recovery
 * code); a lock with no console seen for 30 days shows the gate again with
 * one line saying why. Once a console paired, the area offers the lock once.
 * On a console, "X asks to open the parent area. Allow?" is the shell's
 * own prompt (ui/components/ConsoleAskPrompt.js), shown on every route.
 *
 * On a parent's console (parent-device design sec 6.2; AuthService.
 * parentAreaMode) this is the app's home: no gate unless the parent kept it,
 * the selected child is the active one, and a merge refreshes the numbers
 * live. Every card shows when its rows last came from the child's device.
 */
const TABS = [
  { id: 'overview', label: 'Overview', icon: iconGrid },
  { id: 'progress', label: 'Progress', icon: iconChart },
  { id: 'practice', label: 'Practice', icon: iconClipboard },
  { id: 'settings', label: 'Settings', icon: iconSliders },
];

/** Shown when a child's numbers cannot be read: the empty state, never a loader forever. */
const EMPTY_SUMMARY = { started: false, lessonsDone: 0, lessonsStarted: 0, stars: 0, threeStar: 0, streak: 0, xp: 0, timeMs: 0, lastActive: null, testsTaken: 0, avgScore: null, recent: [] };
const EMPTY_DETAILS = { tests: [], subjects: [], week: [], lessons: [], notes: [], activeDays: 0, thinking: null, ideas: [], surprises: null, checks: [] };

export class ParentDashboard extends LessonModeMixin(LitElement) {
  static styles = [btn3dStyles, css`
    :host {
      display: block;
      width: 100%;
      max-width: 980px;
      margin: 0 auto;
      color: var(--text-main);
      font-family: var(--font-family);
      padding: var(--space-3) 0 var(--space-8);
      box-sizing: border-box;
    }
    * { box-sizing: border-box; }

    .gate-wrap { padding: var(--space-6) 0; }

    /* Header: title + one short line on the left; Help (a disclosure
       menu holding the guide links), Print and Lock on the right. On a
       phone the three buttons share one compact row under the title. */
    .page-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3) var(--space-4);
      flex-wrap: wrap;
      margin-bottom: var(--space-5);
    }
    .title-block { min-width: 0; }
    .sub { margin: 4px 0 0; color: var(--text-muted); font-size: 0.9rem; }
    h1 {
      margin: 0;
      font-family: var(--font-heading);
      font-weight: var(--heading-weight);
      font-size: clamp(1.5rem, 3.2vw, 2.1rem);
      line-height: var(--lh-tight);
      letter-spacing: -0.02em;
    }
    .head-actions { display: flex; align-items: center; gap: var(--space-2); }
    .head-actions .btn-3d { min-height: 44px; }

    .help { position: relative; }
    .help > summary { list-style: none; }
    .help > summary::-webkit-details-marker { display: none; }
    .help .chev { display: inline-flex; transition: transform var(--motion-fast); }
    .help[open] .chev { transform: rotate(180deg); }
    .help-menu {
      position: absolute;
      top: calc(100% + 8px);
      right: 0;
      z-index: 40;
      min-width: 220px;
      padding: 6px;
      border-radius: var(--radius-md);
      border: var(--rule-w) solid var(--border-color);
      background: var(--bg-surface);
      box-shadow: var(--shadow-lg);
      display: flex;
      flex-direction: column;
    }
    .help-menu a {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 44px;
      padding: 0 var(--space-3);
      border-radius: var(--radius-sm);
      color: var(--text-main);
      font-weight: var(--fw-heavy);
      font-size: 0.92rem;
      text-decoration: none;
      white-space: nowrap;
    }
    .help-menu a svg { width: 18px; height: 18px; color: var(--primary-text); flex: none; }
    .help-menu a:hover { background: var(--bg-panel); }
    .help-menu a:focus-visible { outline: var(--focus-ring); outline-offset: -2px; }

    /* Child picker: only when there is more than one child, and not on
       Overview (which shows every child already). One row; on a narrow
       screen it scrolls sideways instead of wrapping. */
    .kids-wrap {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: calc(-1 * var(--space-2)) 0 var(--space-6);
      min-width: 0;
    }
    .kids-label { flex: none; font-size: 0.85rem; font-weight: var(--fw-strong); color: var(--text-muted); }
    .kids {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      flex-wrap: nowrap;
      min-width: 0;
      overflow-x: auto;
      scroll-snap-type: x proximity;
      scrollbar-width: none;
      padding: 3px;
      margin: -3px;
    }
    .kids::-webkit-scrollbar { display: none; }
    .kid {
      flex: none;
      scroll-snap-align: start;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 44px;
      padding: 0 var(--space-4) 0 6px;
      border-radius: var(--radius-pill);
      border: var(--rule-w) solid var(--border-color);
      background: var(--bg-surface);
      color: var(--text-main);
      font: inherit;
      font-weight: var(--fw-heavy);
      font-size: 0.9rem;
      white-space: nowrap;
      cursor: pointer;
    }
    .kid:hover { border-color: var(--border-hover); }
    .kid:focus-visible { outline: var(--focus-ring); outline-offset: 1px; }
    .kid .av {
      display: inline-grid;
      place-items: center;
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: var(--bg-panel-2);
      font-family: var(--font-heading);
      font-weight: var(--heading-weight);
      font-size: 0.85rem;
    }
    .kid .grade { color: var(--text-muted); font-weight: var(--fw-strong); font-size: 0.8rem; }
    .kid[aria-checked="true"] { border-color: var(--primary-color); background: var(--primary-light); }
    .kid[aria-checked="true"] .av { background: var(--primary-color); color: var(--on-primary); }

    /* Tabs: a segmented control on a sunken track; the selected tab is a
       raised card with the mode's lip. */
    [role="tablist"] {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 4px;
      padding: 5px;
      margin-bottom: var(--space-6);
      border-radius: var(--radius-md);
      background: var(--bg-panel);
      border: var(--rule-w) solid var(--border-color);
    }
    [role="tab"] {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-height: 44px;
      padding: 0 var(--space-2);
      border: var(--rule-w) solid transparent;
      border-radius: var(--radius-sm);
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-weight: var(--fw-heavy);
      font-size: 0.92rem;
      cursor: pointer;
      white-space: nowrap;
      transition: background var(--motion-fast), color var(--motion-fast);
    }
    [role="tab"]:hover { color: var(--text-main); }
    [role="tab"]:focus-visible { outline: var(--focus-ring); outline-offset: 1px; }
    [role="tab"][aria-selected="true"] {
      background: var(--bg-surface);
      color: var(--text-main);
      border-color: var(--border-color);
      box-shadow: var(--lip) var(--lip-color);
    }
    [role="tab"][aria-selected="true"] svg { color: var(--primary-text); }
    :host([data-lesson-mode="story"]) [role="tab"][aria-selected="true"] { background: var(--accent-gold); color: var(--opt-key-ink); }
    :host([data-lesson-mode="story"]) [role="tab"][aria-selected="true"] svg { color: currentColor; }

    [role="tabpanel"] { animation: panel-in 220ms var(--ease-settle) both; }
    [role="tabpanel"]:focus-visible { outline: var(--focus-ring); outline-offset: 6px; border-radius: var(--radius-sm); }
    @keyframes panel-in { from { opacity: 0; transform: translateY(6px); } }

    .banner {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
      gap: var(--space-3); margin: 0 0 var(--space-5); padding: var(--space-4);
      border-radius: var(--radius-md); background: var(--info-bg); color: var(--info-text);
      font-size: 0.92rem; line-height: 1.5;
    }
    .banner b { color: inherit; }
    .banner .txt { flex: 1 1 26ch; min-width: 0; }
    .banner .acts { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .gate-note {
      max-width: 440px; margin: 0 auto var(--space-4); padding: var(--space-3) var(--space-4);
      border-radius: var(--radius-md); background: var(--warn-bg); color: var(--warn-text);
      font-size: 0.88rem; line-height: 1.5; text-align: center;
    }
    .status {
      position: fixed;
      left: 50%;
      bottom: var(--space-5);
      z-index: 50;
      transform: translateX(-50%);
      max-width: calc(100vw - 32px);
      padding: var(--space-3) var(--space-5);
      border-radius: var(--radius-pill);
      background: var(--text-main);
      color: var(--bg-base);
      font-weight: var(--fw-heavy);
      font-size: 0.92rem;
      box-shadow: var(--shadow-lg);
      animation: status-in 220ms var(--ease-settle) both;
    }
    @keyframes status-in { from { opacity: 0; transform: translate(-50%, 10px); } }

    @media (max-width: 600px) {
      :host { padding: var(--space-2) var(--space-2) var(--space-7); }
      .kids-label, .kid .grade { display: none; }
      /* Fade the right edge so a cut-off chip reads as "scroll for more". */
      .kids { -webkit-mask-image: linear-gradient(to right, black calc(100% - 28px), transparent); mask-image: linear-gradient(to right, black calc(100% - 28px), transparent); padding-right: 28px; }
      .page-head { margin-bottom: var(--space-4); }
      .head-actions { width: 100%; }
      .head-actions > * { flex: 1 1 0; min-width: 0; }
      .head-actions .btn-3d { width: 100%; padding: 8px 10px; font-size: 13.5px; gap: 6px; }
      .help-menu { right: auto; left: 0; }
      [role="tab"] { font-size: 0.85rem; padding: 0 2px; }
      [role="tab"] svg { display: none; }
    }
    @media (prefers-reduced-motion: reduce) {
      [role="tab"] { transition: none; }
      [role="tabpanel"], .status { animation: none; }
    }
    @media print {
      .head-actions, [role="tablist"], .kids-wrap, .status { display: none; }
    }
  `];

  static properties = {
    _authenticated: { state: true },
    _adult: { state: true },
    _profiles: { state: true },
    _selectedId: { state: true },
    _summaries: { state: true },
    _details: { state: true },
    _tab: { state: true },
    _toast: { state: true },
    _autoOpen: { state: true },
    _mode: { state: true },
    _fresh: { state: true },
    _online: { state: true },
    _offer: { state: true },
    _codeOpened: { state: true },
    _lockBusy: { state: true },
    /** D49: the device's profile is still the unnamed placeholder; ask first. */
    _needName: { state: true },
  };

  constructor() {
    super();
    this._authenticated = false;
    this._adult = false;
    this._profiles = [];
    this._selectedId = null;
    this._summaries = {};
    this._details = null;
    this._tab = 'overview';
    this._toast = '';
    this._mode = { console: false, adult: false, gate: true };
    this._fresh = {};
    this._online = new Set();
    this._onMerged = () => { if (this._authenticated) this._load(); };
    this._offer = null;
    this._codeOpened = false;
    this._lockBusy = false;
    this._needName = false;
    this._onSyncState = (st) => {
      const ids = new Set((st?.peers || []).map((p) => p.deviceId));
      if (ids.size !== this._online.size || [...ids].some((id) => !this._online.has(id))) this._online = ids;
    };
  }

  async connectedCallback() {
    super.connectedCallback();
    EventBus.on('sync:merged', this._onMerged);
    EventBus.on('sync:state', this._onSyncState);
    // An adult profile is its own grown-up, and a parent's console opens
    // straight away (unless the parent kept the gate): no hold gate there.
    // D49: an unnamed placeholder profile (a visitor who only tried
    // lessons) is named first ("Who learns on this device?"), then the
    // area goes on as before: gate, lock screen or straight in. Never on a
    // console or a teaching phone (AuthService.unnamedProfile).
    // Asked before the mode is ready, so the gate never flashes first.
    this._needName = !!(await AuthService.unnamedProfile().catch(() => null));
    await this._loadMode();
    if (!this._needName) await this._afterName();
    // Live state when sync is already running (never loads it).
    if (SyncManager.peerLoaded) SyncManager.peer().then((p) => this._onSyncState(p.state)).catch(() => {});
  }

  /** Where the area goes once the profile has a name (unchanged gate behaviour). */
  async _afterName() {
    if (!this._mode.gate && !this._mode.locked && !this._authenticated) await this._unlock();
  }

  async _onNameSaved() {
    this._needName = false;
    await this._loadMode();
    await this._afterName();
  }

  async _loadMode() {
    const user = await AuthService.getCurrentUser().catch(() => null);
    this._mode = { ...(await AuthService.parentAreaMode(user).catch(() => ({ console: false, adult: AuthService.isAdult(user), gate: !AuthService.isAdult(user), lock: { mode: 'gate' }, locked: false }))), ready: true };
    this._adult = this._mode.adult;
  }

  /** The one-time "Keep the parent area only on X?" (a child's device, gate mode). */
  async _loadOffer() {
    this._offer = null;
    if (this._mode.lock?.mode !== 'gate') return;
    const [pairing, offered] = await Promise.all([SyncManager.getPairing(), ParentLock.offered()]);
    this._offer = offerFor({ lock: null, pairing, offered });
  }

  async _offerAnswer(yes) {
    const c = this._offer;
    if (!c) return;
    if (!yes) { await ParentLock.markOffered(c.deviceId); this._offer = null; return; }
    this._lockBusy = true;
    this._showToast(`Connecting to ${c.name}...`);
    try {
      const res = await ParentLock.turnOn(await SyncManager.peer(), c.deviceId);
      if (res.ok) {
        this._offer = null;
        await this._loadMode();
        this._showToast(`Done. The parent area stays on ${res.consoleName}. Its recovery code is there, under this device.`);
      } else {
        this._showToast(res.reason === 'offline' ? `Open CoAuthor on ${c.name}, then try again.` : `${c.name} did not answer. Try again.`);
      }
    } finally { this._lockBusy = false; }
  }

  async _lockOff() {
    this._lockBusy = true;
    try {
      const peer = SyncManager.peerLoaded || (await SyncManager.getPairing()) ? await SyncManager.peer().catch(() => null) : null;
      await ParentLock.turnOff(peer);
      this._codeOpened = false;
      await this._loadMode();
      this._showToast('The lock is off. The hold gate is back on this device.');
    } finally { this._lockBusy = false; }
  }

  async _onLockOpened(e) {
    this._codeOpened = e.detail?.via === 'code';
    await this._loadMode();
    await this._unlock();
  }

  async _unlock() {
    this._authenticated = true;
    if (!this._mode.console && !this._mode.adult) this._loadOffer().catch(() => {});
    // Deep link from Home's feedback nudge: #/parent?open=outbox opens the
    // Settings tab with the outbox dialog. The param is dropped from the URL
    // once read, so Back or a reload does not reopen it.
    // Q-104: #/parent?open=backup&pair=CODE comes from the sync QR (the
    // phone's camera app opens it); the code is handed to the sync panel
    // through SyncManager and dropped from the URL like open=.
    const params = new URLSearchParams(window.location.hash.split('?')[1] || '');
    const open = params.get('open');
    if (params.get('pair')) SyncManager.setPendingCode(params.get('pair'));
    if (open === 'outbox' || open === 'backup') {
      this._tab = 'settings';
      this._autoOpen = open;
    }
    if (open || params.get('pair')) history.replaceState(null, '', '#/parent');
    await this._load();
  }

  async _load() {
    // Overlapping loads (a sync merge arriving mid-load, or several in a
    // row) must not let an older, slower one overwrite a newer result.
    const token = (this._loadToken = (this._loadToken || 0) + 1);
    try {
      let profiles = await ParentAnalytics.listProfiles();
      if (!profiles.length) profiles = [{ profileId: 'default_student', name: 'Student' }];
      if (token !== this._loadToken) return;
      this._profiles = profiles;
      if (!profiles.some((p) => p.profileId === this._selectedId)) this._selectedId = profiles[0].profileId;
      const [entries, fresh] = await Promise.all([
        Promise.all(profiles.map(async (p) => [p.profileId, await ParentAnalytics.summary(p.profileId).catch((e) => { console.error('Parent summary failed:', e); return null; })])),
        Promise.all(profiles.map(async (p) => [p.profileId, await ParentAnalytics.freshness(p).catch(() => null)])),
      ]);
      if (token !== this._loadToken) return;
      this._summaries = Object.fromEntries(entries.map(([id, s]) => [id, s || EMPTY_SUMMARY]));
      this._fresh = Object.fromEntries(fresh);
      // A refresh (sync merge) keeps the panel on screen until new numbers
      // are ready, instead of flashing the loader and losing the scroll.
      await this._loadDetails({ keep: true });
    } catch (e) {
      console.error('Error loading parent dashboard data:', e);
    }
  }

  async _loadDetails({ keep = false } = {}) {
    const p = this._selected;
    if (!p) return;
    const token = (this._detailsToken = (this._detailsToken || 0) + 1);
    if (!keep || this._detailsFor !== p.profileId) this._details = null;
    let d;
    try {
      d = await ParentAnalytics.details(p.profileId, p.name || 'Your child');
    } catch (e) {
      console.error('Error loading progress details:', e);
      d = EMPTY_DETAILS;
    }
    // Switching child while this loaded: only the newest request may land,
    // or the previous child's numbers show under this child's name.
    if (token !== this._detailsToken) return;
    this._details = d;
    this._detailsFor = p.profileId;
  }

  get _selected() {
    return this._profiles.find((p) => p.profileId === this._selectedId) || this._profiles[0] || null;
  }

  _selectChild(profileId) {
    if (profileId === this._selectedId) return;
    this._selectedId = profileId;
    // On a console the child shown is the active one (no-op elsewhere).
    AuthService.selectChild(profileId).catch(() => {});
    this._loadDetails();
  }

  async _setTab(id, focus = false) {
    this._tab = id;
    if (focus) {
      await this.updateComplete;
      this.shadowRoot.getElementById(`tab-${id}`)?.focus();
    }
  }

  _onTabKey(e) {
    const i = TABS.findIndex((t) => t.id === this._tab);
    let n = null;
    if (e.key === 'ArrowRight') n = (i + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = TABS.length - 1;
    if (n != null) { e.preventDefault(); this._setTab(TABS[n].id, true); }
  }

  _onKidKey(e) {
    const ids = this._profiles.map((p) => p.profileId);
    const i = ids.indexOf(this._selectedId);
    let n = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (i + 1) % ids.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (i - 1 + ids.length) % ids.length;
    if (n != null) {
      e.preventDefault();
      this._selectChild(ids[n]);
      this.updateComplete.then(() => {
        const el = this.shadowRoot.querySelector('.kid[aria-checked="true"]');
        el?.focus();
        el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      });
    }
  }

  /** Help menu: Esc closes it and returns focus to its button; a click
   *  outside closes it too. */
  _onHelpToggle(e) {
    const det = e.target;
    if (det.open) {
      this._helpOutside = (ev) => { if (!ev.composedPath().includes(det)) det.open = false; };
      window.addEventListener('pointerdown', this._helpOutside);
    } else if (this._helpOutside) {
      window.removeEventListener('pointerdown', this._helpOutside);
      this._helpOutside = null;
    }
  }

  _onHelpKey(e) {
    if (e.key !== 'Escape') return;
    const det = e.currentTarget;
    if (!det.open) return;
    e.preventDefault();
    det.open = false;
    det.querySelector('summary')?.focus();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    EventBus.off('sync:merged', this._onMerged);
    EventBus.off('sync:state', this._onSyncState);
    if (this._helpOutside) window.removeEventListener('pointerdown', this._helpOutside);
  }

  _onOpenChild(e) {
    this._selectChild(e.detail.profileId);
    this._setTab('progress');
    window.scrollTo({ top: 0 });
  }

  _showToast(text) {
    this._toast = text;
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => { this._toast = ''; }, 3000);
  }

  async _print() {
    await this._setTab('progress');
    if (!this._details) await this._loadDetails();
    await this.updateComplete;
    setTimeout(() => window.print(), 50);
  }

  async _lock() {
    this._authenticated = false;
    this._codeOpened = false;
    this._tab = 'overview';
    if (ParentLock.sessionOpen) { ParentLock.closeSession(); await this._loadMode(); }
  }

  _panel() {
    const p = this._selected;
    switch (this._tab) {
      case 'progress': return html`<parent-progress .profile="${p}" .details="${this._details}" .freshness="${this._fresh[p?.profileId] || null}" .online="${this._online}"></parent-progress>`;
      case 'practice': return html`<parent-practice .profile="${p}"></parent-practice>`;
      case 'settings': return html`<parent-settings .profile="${p}" .autoOpen="${this._autoOpen || ''}"
        @parent-auto-opened="${() => { this._autoOpen = ''; }}"></parent-settings>`;
      default: return html`<parent-overview .profiles="${this._profiles}" .summaries="${this._summaries}" .freshness="${this._fresh}" .online="${this._online}"></parent-overview>`;
    }
  }

  render() {
    // Until the device's mode is known, neither the gate nor the area (a
    // console would flash the gate it does not have).
    if (!this._mode.ready) return html`<div class="gate-wrap"></div>`;
    if (this._needName) {
      return html`<div class="gate-wrap"><name-step variant="page" action="Continue"
        sub="Add the name of the child who learns here. Their progress so far stays with them."
        @name-saved="${this._onNameSaved}"></name-step></div>`;
    }
    if (!this._authenticated) {
      const lk = this._mode.lock || {};
      if (this._mode.locked) {
        return html`<div class="gate-wrap"><parent-lock-screen .consoleName="${lk.consoleName}" @parent-lock-opened="${this._onLockOpened}"></parent-lock-screen></div>`;
      }
      return html`<div class="gate-wrap">
        ${lk.mode === 'fallback' ? html`<p class="gate-note" role="note" data-lock-fallback>${lk.reason === 'unpaired'
          ? `The parent area was kept on ${lk.consoleName}, but this device no longer syncs with it, so the hold gate is back.`
          : `The parent area was kept on ${lk.consoleName}, but it has not synced with this device for 30 days, so the hold gate is back.`}</p>` : ''}
        <parental-gate-hold @parental-gate-unlocked="${this._unlock}"></parental-gate-hold></div>`;
    }
    const lockedHere = this._mode.lock?.mode === 'elsewhere';
    const showKids = this._profiles.length > 1 && this._tab !== 'overview';
    return html`
      <div class="page-head">
        <div class="title-block">
          <h1>${this._adult ? 'Progress and settings' : 'Parent area'}</h1>
          ${this._mode.console
            ? html`<p class="sub">${this._profiles.length > 1 ? 'Your children\'s progress' : 'Your child\'s progress'}, brought from their device${this._profiles.length > 1 ? 's' : ''} when both are open.</p>`
            : this._adult ? '' : html`<p class="sub">Lock it again before you hand the device back.</p>`}
        </div>
        <div class="head-actions">
          <details class="help" @toggle="${this._onHelpToggle}" @keydown="${this._onHelpKey}">
            <summary class="btn-3d btn-secondary btn-sm" aria-label="Help for grown-ups">${iconHelp}<span>Help</span><span class="chev" aria-hidden="true">${iconChevronDown}</span></summary>
            <nav class="help-menu" aria-label="Help for grown-ups">
              ${this._adult ? '' : html`<a href="#/guides?for=parent">${iconGuide} Parent guides</a>`}
              <a href="#/guides?for=author">${iconNib} Author guides</a>
              <a href="#/welcome">${iconCompass} About CoAuthor</a>
            </nav>
          </details>
          <button class="btn-3d btn-secondary btn-sm" @click="${this._print}" aria-label="Print report">${iconPrint}<span>Print</span></button>
          ${this._mode.gate || lockedHere ? html`<button class="btn-3d btn-secondary btn-sm" @click="${this._lock}" title="Lock the parent area">${iconLock}<span>Lock</span></button>` : ''}
        </div>
      </div>

      ${this._codeOpened && lockedHere ? html`
        <div class="banner" data-code-opened>
          <span class="txt">Opened with the recovery code. Keep the parent area on ${this._mode.lock.consoleName}, or turn the lock off?</span>
          <span class="acts">
            <button class="btn-3d btn-primary btn-sm" ?disabled="${this._lockBusy}" @click="${this._lockOff}">Turn the lock off</button>
            <button class="btn-3d btn-secondary btn-sm" @click="${() => { this._codeOpened = false; }}">Keep it</button>
          </span>
        </div>` : ''}
      ${this._offer ? html`
        <div class="banner" data-lock-offer>
          <span class="txt"><b>Keep the parent area only on ${this._offer.name}?</b> It keeps the parent area out of the way on this device: it opens when ${this._offer.name} allows it, or with a recovery code shown there. It is not a lock a determined child cannot get past. You can turn it off in Settings.</span>
          <span class="acts">
            <button class="btn-3d btn-primary btn-sm" ?disabled="${this._lockBusy}" @click="${() => this._offerAnswer(true)}">Keep it on ${this._offer.name}</button>
            <button class="btn-3d btn-secondary btn-sm" ?disabled="${this._lockBusy}" @click="${() => this._offerAnswer(false)}">Not now</button>
          </span>
        </div>` : ''}

      <div role="tablist" aria-label="${this._adult ? 'Progress and settings sections' : 'Parent area sections'}" data-parent-tabs @keydown="${this._onTabKey}">
        ${TABS.map((t) => html`
          <button role="tab" id="tab-${t.id}" aria-controls="panel" aria-selected="${this._tab === t.id ? 'true' : 'false'}"
            tabindex="${this._tab === t.id ? '0' : '-1'}" @click="${() => this._setTab(t.id)}">${t.icon}<span>${t.label}</span></button>
        `)}
      </div>

      ${showKids ? html`
        <div class="kids-wrap">
          <span class="kids-label" aria-hidden="true">Showing</span>
          <div class="kids" role="radiogroup" aria-label="Child to show" @keydown="${this._onKidKey}">
            ${this._profiles.map((p) => html`
              <button class="kid" role="radio" aria-checked="${p.profileId === this._selectedId ? 'true' : 'false'}"
                tabindex="${p.profileId === this._selectedId ? '0' : '-1'}" @click="${(e) => { this._selectChild(p.profileId); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' }); }}">
                <span class="av" aria-hidden="true">${(p.name || 'S').trim()[0]?.toUpperCase()}</span>${p.name || 'Student'}${gradeLabel(p.grade) ? html`<span class="grade">${gradeLabel(p.grade)}</span>` : ''}
              </button>`)}
          </div>
        </div>` : ''}

      <div role="tabpanel" id="panel" aria-labelledby="tab-${this._tab}" tabindex="0"
        @parent-open-child="${this._onOpenChild}" @parent-toast="${(e) => this._showToast(e.detail.text)}">
        ${this._panel()}
      </div>

      <div role="status" aria-live="polite">${this._toast ? html`<div class="status">${this._toast}</div>` : ''}</div>
    `;
  }
}
customElements.define('parent-dashboard', ParentDashboard);
