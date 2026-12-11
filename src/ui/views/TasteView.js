import '../components/LookSlots.js';
import '../components/SandboxFrame.js';
import { LitElement, html, css } from 'lit';
import { CourseSourceManager } from '../../core/CourseSourceManager.js';
import { ContentLoader } from '../../core/ContentLoader.js';
import { LookManager } from '../../core/LookManager.js';
import { ThemeManager } from '../../core/ThemeManager.js';
import { LookMixin } from '../../core/mixins/LookMixin.js';
import { A11yAnnouncer } from '../../core/A11yAnnouncer.js';
import { LINKABLE_BUNDLE_ID } from '../../core/assignment/teach.js';
import { parseAddSrc, cleanModuleId, moduleIdOf, addLink, dirOf } from '../../core/shareLinks.js';
import { readShowcase } from '../../core/showcaseMeta.js';
import {
  TASTE_RUN, TASTE_MIN, cleanId, safeRef, lessonEntries, hasSimulation, moduleLessonRefs,
  lessonIdOfRef, lessonRefFor, curatedTaste, autoPick, slideLabel,
} from '../../core/TasteService.js';
import { btn3dStyles } from '../sharedStyles.js';
import { iconArrowLeft, iconArrowRight } from '../icons/uiIcons.js';
import { iconAutoplay } from '../icons/navIcons.js';

/**
 * <taste-view>: route #/taste?src=<bundle base URL>&module=<module id>[&lesson=<id>]
 * (P-150). A few real slides of a course module, played before it is added.
 * A site route: it opens before onboarding and after.
 *
 * Nothing is written. The bundle is registered ephemerally (this tab only,
 * CourseSourceManager.registerEphemeral, forgotten when the view leaves), no
 * shelf entry, no ProgressStore row, no learning_started mark. Each slide
 * mounts through the real pipeline inside an opaque-origin <sandbox-frame>:
 * <lesson-fragment> -> mountOrphanPreview -> registries -> mountPlugin.
 * Slides load through ContentLoader, so draft content stays hidden.
 *
 * Layout (Option A — "True Lesson Feel"):
 * Viewport-locked 100dvh flex shell on all screen sizes (desktop + mobile)
 * with a single slim top bar, full-width/full-height sandbox stage (matching
 * LessonSession's min(1600px, 94vw) inside sandbox.html), and a slim bottom
 * bar with clickable progress pills + sub-beat fill. Automatically switches
 * to Focus mode whenever the viewport is constrained (including small desktop
 * browser windows), with a manual override toggle in the top bar.
 */

const SAFE_REL = /^(?!.*\.\.)[A-Za-z0-9._/-]{1,240}\.json$/;
const CONSTRAINED_W = 860;
const CONSTRAINED_H = 620;
const str = (v) => (typeof v === 'string' ? v : (v && typeof v.en === 'string' ? v.en : ''));

const ICON_FOCUS = html`<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8V5.5a2 2 0 0 1 2-2H8M16 3.5h2.5a2 2 0 0 1 2 2V8M20.5 16v2.5a2 2 0 0 1-2 2H16M8 20.5H5.5a2 2 0 0 1-2-2V16"/><path d="M8 12h8"/></svg>`;
const ICON_SUN = html`<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`;
const ICON_MOON = html`<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** The block shape mountOrphanPreview wants (LessonEngine mounts blockData.data ?? blockData). */
function mountShape(entry, loaded) {
  const merged = loaded ? { ...loaded, ...entry, type: loaded.type } : entry;
  if (merged.data && typeof merged.data === 'object' && !Array.isArray(merged.data)) {
    return { ...merged.data, type: merged.data.type || merged.type, id: merged.data.id ?? merged.id };
  }
  return merged;
}

export class TasteView extends LookMixin(LitElement) {
  static properties = {
    src: { type: String },
    moduleId: { type: String },
    lessonId: { type: String },
    onboarded: { type: Boolean },
    _state: { state: true },
    _error: { state: true },
    _info: { state: true },
    _index: { state: true },
    _end: { state: true },
    _beat: { state: true },
    _theme: { state: true },
    _focusAuto: { state: true },
    _focusManual: { state: true },
    _autoplay: { state: true },
  };

  static styles = [btn3dStyles, css`
    :host {
      display: block;
      height: 100vh;
      height: 100dvh;
      overflow: hidden;
      background: var(--bg-base);
      color: var(--text-main);
      font-family: var(--font-family);
    }
    *, *::before, *::after { box-sizing: border-box; }

    .shell {
      height: 100%;
      display: flex;
      flex-direction: column;
      min-height: 0;
    }

    /* ── Single slim top bar (54px) ── */
    .bar {
      flex: none;
      min-height: 54px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
      padding: 6px var(--space-4);
      background: var(--bg-surface);
      border-bottom: var(--rule-w-fixed, 1px) solid var(--border-color);
    }
    .bar-left {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      min-width: 0;
    }
    .bar-right {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      flex: none;
    }
    .back {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      min-height: 36px;
      padding: 0 var(--space-2);
      margin-left: calc(-1 * var(--space-2));
      border: 0;
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-weight: var(--fw-strong);
      cursor: pointer;
      border-radius: var(--radius-md, 10px);
      white-space: nowrap;
    }
    .back:hover { background: var(--bg-panel); color: var(--text-main); }
    .back svg { width: 18px; height: 18px; flex: none; }
    .sep {
      width: 1px;
      height: 20px;
      background: var(--border-color);
      flex: none;
    }
    .title-group {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      min-width: 0;
    }
    .title-main {
      margin: 0;
      font-family: var(--font-heading);
      font-size: clamp(0.95rem, 2vw, 1.08rem);
      line-height: 1.2;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .sample {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 26px;
      padding: 0 10px;
      border-radius: var(--radius-pill, 999px);
      background: var(--info-bg);
      color: var(--info-text);
      font-size: var(--fs-kicker, 0.75rem);
      font-weight: var(--fw-heavy, 700);
      white-space: nowrap;
    }
    .sample-dot {
      flex: none;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: currentColor;
    }

    .tool-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-height: 36px;
      padding: 0 10px;
      border-radius: var(--radius-md, 10px);
      border: var(--rule-w-fixed, 1px) solid var(--border-color);
      background: var(--bg-panel, var(--bg-base));
      color: var(--text-main);
      font: inherit;
      font-size: var(--fs-small);
      font-weight: var(--fw-strong);
      cursor: pointer;
      white-space: nowrap;
    }
    .tool-btn:hover { border-color: var(--primary-color); color: var(--primary-text, var(--primary-color)); }
    .tool-btn.active {
      background: var(--primary-light, var(--info-bg));
      border-color: var(--primary-color);
      color: var(--primary-text, var(--primary-color));
    }
    .auto-tag {
      font-size: 0.68rem;
      font-weight: var(--fw-heavy, 800);
      text-transform: uppercase;
      letter-spacing: 0.04em;
      padding: 1px 5px;
      border-radius: 6px;
      background: var(--primary-color);
      color: var(--on-primary, var(--bg-base));
    }
    .add-top {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 36px;
      padding: 0 14px;
      font-size: var(--fs-small);
      text-decoration: none;
    }
    .add-top svg { width: 16px; height: 16px; }

    /* Focus rings */
    .back:focus-visible,
    .tool-btn:focus-visible,
    .add-top:focus-visible,
    .pill:focus-visible,
    .nav button:focus-visible,
    .again:focus-visible,
    .end-acts > *:focus-visible {
      outline: 3px solid var(--focus-ring, var(--primary-color));
      outline-offset: 2px;
    }

    /* ── Full-bleed viewport-locked stage ── */
    .stage {
      flex: 1 1 auto;
      min-height: 0;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      background: var(--bg-base);
    }
    .stage[hidden] { display: none; }
    .stage sandbox-frame {
      display: block;
      width: 100%;
      height: 100%;
    }
    .stage.end {
      overflow-y: auto;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: var(--space-6, 32px) var(--space-4);
      gap: var(--space-3);
    }

    /* ── Slim bottom navigation bar (58px) ── */
    .nav {
      flex: none;
      min-height: 58px;
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      gap: var(--space-3);
      padding: 6px var(--space-4) calc(6px + env(safe-area-inset-bottom, 0px));
      background: var(--bg-surface);
      border-top: var(--rule-w-fixed, 1px) solid var(--border-color);
    }
    .nav .prev { justify-self: start; min-height: 40px; }
    .nav .next { justify-self: end; min-height: 40px; }
    .nav button svg, .end a svg { width: 18px; height: 18px; }
    .nav-mid {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 5px;
      min-width: 0;
    }
    .pills {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .pill {
      position: relative;
      height: 10px;
      width: 14px;
      padding: 0;
      border: 0;
      border-radius: var(--radius-pill, 999px);
      background: var(--bg-panel-2);
      cursor: pointer;
      overflow: hidden;
      transition: width var(--motion-base, 200ms) var(--ease-settle, ease-out), background-color var(--motion-base, 200ms);
    }
    .pill:hover { background: var(--border-hover, var(--border-color)); }
    .pill.done { background: color-mix(in srgb, var(--primary-color) 48%, var(--bg-surface)); }
    .pill.now { width: 40px; background: var(--bg-panel-2); }
    .pill.now .fill {
      position: absolute;
      inset: 0 auto 0 0;
      background: var(--primary-color);
      border-radius: var(--radius-pill, 999px);
      transition: width var(--motion-base, 200ms) ease-out;
    }
    .pill.has-sim::after {
      content: '';
      position: absolute;
      right: 3px;
      top: 50%;
      transform: translateY(-50%);
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: var(--accent-gold, var(--accent-amber));
    }
    .pill.now.has-sim::after { display: none; }
    .count {
      color: var(--text-muted);
      font-size: var(--fs-kicker, 0.76rem);
      font-weight: var(--fw-strong);
      text-align: center;
      white-space: nowrap;
    }

    /* ── End card ── */
    .end-mark {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 64px;
      height: 64px;
      border-radius: 50%;
      background: var(--success-bg);
      color: var(--success-text);
      animation: tv-pop var(--motion-slow, 420ms) var(--ease-overshoot, ease-out) both;
    }
    .end-mark svg { width: 30px; height: 30px; }
    .end h2 {
      margin: 0;
      font-family: var(--font-heading);
      font-size: clamp(1.3rem, 4vw, 1.7rem);
    }
    .end p {
      margin: 0 auto var(--space-1);
      max-width: 46ch;
      color: var(--text-muted);
      line-height: 1.5;
    }
    .end-stats {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: var(--space-2);
      margin: var(--space-1) 0;
    }
    .end-stat {
      padding: 5px 12px;
      border-radius: var(--radius-pill, 999px);
      background: var(--bg-surface);
      border: var(--rule-w-fixed, 1px) solid var(--border-color);
      font-size: var(--fs-small);
      font-weight: var(--fw-strong);
      color: var(--text-soft, var(--text-muted));
    }
    .end-acts {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: var(--space-3);
      width: 100%;
      margin-top: var(--space-2);
    }
    .end-acts > * {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      min-height: 48px;
      text-decoration: none;
    }
    .end-add { flex: 0 1 300px; }
    .again {
      min-height: 44px;
      padding: 0 var(--space-3);
      border: 0;
      background: none;
      color: var(--primary-text, var(--primary-color));
      font: inherit;
      font-size: var(--fs-small);
      font-weight: var(--fw-heavy);
      text-decoration: underline;
      text-underline-offset: 3px;
      border-radius: var(--radius-md, 10px);
      cursor: pointer;
    }

    /* ── Loading & Error states ── */
    .center-box {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: var(--space-6, 32px) var(--space-4);
      overflow-y: auto;
    }
    .msg { max-width: 540px; text-align: center; }
    .msg h1 {
      margin: 0 0 var(--space-2);
      font-family: var(--font-heading);
      font-size: clamp(1.25rem, 4vw, 1.6rem);
    }
    .msg p { color: var(--text-muted); margin: 0 0 var(--space-5, 20px); }
    .row { display: flex; flex-wrap: wrap; gap: var(--space-3); justify-content: center; }

    @keyframes tv-pop { from { opacity: 0; transform: scale(0.7); } to { opacity: 1; transform: none; } }

    @media (max-width: 720px) {
      .bar { padding: 6px var(--space-3); gap: var(--space-2); }
      .sample, .sep, .focus-label { display: none; }
      .nav { padding: 6px var(--space-3) calc(6px + env(safe-area-inset-bottom, 0px)); gap: var(--space-2); }
    }
    @media (max-width: 480px) {
      .back-label, .btn-label, .add-top-label { display: none; }
      .end-acts { flex-direction: column; }
      .end-acts > * { flex: none; width: 100%; }
    }
    @media (prefers-reduced-motion: reduce) {
      .end-mark { animation: none; }
      .pill, .pill .fill { transition: none; }
    }

    /* ── Plain look overrides ── */
    :host([data-look="plain"]) .sample { border-radius: 4px; background: none; border: 1px solid currentColor; font-family: var(--font-family); }
    :host([data-look="plain"]) .pill { height: 5px; border-radius: 2px; }
    :host([data-look="plain"]) .pill.now .fill { border-radius: 2px; }
    :host([data-look="plain"]) .end-mark { background: none; border: 1px solid currentColor; }
    :host([data-look="plain"]) .again { font-family: var(--font-family); font-weight: 600; }
  `];

  constructor() {
    super();
    this.src = '';
    this.moduleId = '';
    this.lessonId = '';
    this.onboarded = false;
    this._state = 'loading';
    this._error = null;
    this._info = null;
    this._index = 0;
    this._end = false;
    this._beat = null;
    this._theme = ThemeManager.getTheme() || 'dark';
    this._focusAuto = this._isConstrained();
    this._focusManual = null;
    this._autoplay = false;
    this._autoTimer = null;
    this._registered = [];
    this._fragSeq = 0;
    this._stepping = false;
    this._onKey = (e) => this._key(e);
    this._onResize = () => this._handleResize();
  }

  _isConstrained() {
    return typeof window !== 'undefined'
      && (window.innerWidth <= CONSTRAINED_W || window.innerHeight <= CONSTRAINED_H);
  }

  get _comicFocusLocked() {
    return this._info?.look === 'comic';
  }

  get _focusActive() {
    if (this._comicFocusLocked) return true;
    return this._focusManual !== null ? this._focusManual : this._focusAuto;
  }

  connectedCallback() {
    super.connectedCallback();
    this._theme = ThemeManager.getTheme() || 'dark';
    this._focusAuto = this._isConstrained();
    window.addEventListener('keydown', this._onKey);
    window.addEventListener('resize', this._onResize, { passive: true });
  }

  disconnectedCallback() {
    this._stopAutoplay();
    window.removeEventListener('keydown', this._onKey);
    window.removeEventListener('resize', this._onResize);
    this._seq = (this._seq || 0) + 1;
    this._forget();
    LookManager.setCourseLook(null);
    super.disconnectedCallback();
  }

  updated(changed) {
    if (changed.has('src') || changed.has('moduleId') || changed.has('lessonId')) this._load();
  }

  _handleResize() {
    const now = this._isConstrained();
    if (now !== this._focusAuto) {
      this._focusAuto = now;
      // Clear manual override when crossing the threshold so resizing feels responsive.
      this._focusManual = null;
      if (this._focusActive) this._stopAutoplay();
      this._frame?.setFocusMode(this._focusActive);
    }
  }

  _toggleFocus() {
    if (this._comicFocusLocked) return;
    this._focusManual = !this._focusActive;
    if (this._focusActive) this._stopAutoplay();
    this._frame?.setFocusMode(this._focusActive);
  }

  _onFocusMode(e) {
    if (this._comicFocusLocked) return;
    const on = Boolean(e.detail?.focusMode);
    this._focusManual = on;
    if (on) this._stopAutoplay();
  }

  _toggleAutoplay() {
    if (this._autoplay) {
      this._stopAutoplay();
    } else {
      this._autoplay = true;
      this._scheduleAutoplay();
      A11yAnnouncer.announce?.('Autoplay on');
    }
  }

  _stopAutoplay() {
    clearTimeout(this._autoTimer);
    this._autoTimer = null;
    this._autoplay = false;
  }

  _scheduleAutoplay() {
    clearTimeout(this._autoTimer);
    if (!this._autoplay || this._focusActive || this._end || this._state !== 'ready') return;
    this._autoTimer = setTimeout(async () => {
      if (!this._autoplay || this._focusActive || this._end || this._state !== 'ready') return;
      await this._next();
      if (this._end) this._stopAutoplay();
      else this._scheduleAutoplay();
    }, 4500);
  }

  _toggleTheme() {
    const next = this._theme === 'dark' ? 'light' : 'dark';
    this._theme = next;
    ThemeManager.setTheme(next);
    this._frame?.setTheme({ theme: next });
  }

  // ---------- loading ----------

  _fail(title, text, { retry = false, add = null } = {}) {
    this._error = { title, text, retry, add };
    this._state = 'error';
  }

  /** Ephemeral, this tab only; undone when the view leaves. */
  _register(bundleId, base) {
    if (CourseSourceManager.resolveBaseUrlSync(bundleId) === base) return;
    CourseSourceManager.registerEphemeral(bundleId, base);
    this._registered.push(bundleId);
  }

  _forget() {
    for (const id of this._registered) CourseSourceManager.unregisterEphemeral(id);
    this._registered = [];
  }

  async _load() {
    const seq = (this._seq = (this._seq || 0) + 1);
    this._state = 'loading';
    this._error = null;
    this._info = null;
    this._index = 0;
    this._end = false;
    this._beat = null;
    this._forget();

    let parsed;
    try { parsed = parseAddSrc(this.src); } catch (e) { this._fail('This link does not work', e.message); return; }
    const wantModule = cleanModuleId(this.moduleId);
    if (!wantModule) { this._fail('This link does not work', 'The link does not say which part of the course to show.', { add: parsed.base }); return; }
    const wantLesson = this.lessonId ? cleanId(this.lessonId) : null;
    if (this.lessonId && !wantLesson) { this._fail('This link does not work', 'The lesson named in this link is not written correctly.', { add: parsed.base }); return; }

    let bundle = null;
    let entries = [];
    try {
      await CourseSourceManager.init();
      if (parsed.file !== 'manifest.json') {
        try {
          bundle = await CourseSourceManager.previewBundleManifest(`${parsed.base}bundle-manifest.json`);
          entries = bundle.entries.filter((e) => !e.error);
        } catch { bundle = null; }
      }
      if (!bundle && parsed.file !== 'bundle-manifest.json') {
        const one = await CourseSourceManager.previewManifest(`${parsed.base}manifest.json`);
        if (!one.error) entries = [one];
      }
    } catch { entries = []; }
    if (seq !== this._seq) return;
    entries = entries.filter((e) => LINKABLE_BUNDLE_ID.test(String(e.bundleId || '')));
    if (!entries.length) {
      console.warn('[taste] could not load', parsed.base);
      const offline = !navigator.onLine;
      this._fail(offline ? 'You are offline' : 'We could not open this course',
        offline ? 'Connect to the internet, then try the link again.' : 'The course could not be reached, or the link is wrong. Check your connection and try again.',
        { retry: true });
      return;
    }

    const target = await this._findModule(entries, wantModule);
    if (seq !== this._seq) return;
    if (!target) { this._fail('This part was not found', 'The course is there, but the part named in this link is not in it.', { add: parsed.base }); return; }
    const { entry, json: module } = target;
    const bundleId = entry.bundleId;
    const remoteBaseUrl = dirOf(entry.manifestUrl);
    let courseOrigin = '';
    try { courseOrigin = new URL(remoteBaseUrl, window.location.href).origin; } catch { /* ignore */ }
    this._register(bundleId, remoteBaseUrl);

    const look = module.look || entry.manifest.look || null;
    if (typeof look === 'string' && look) LookManager.setCourseLook(look);

    let picked;
    try { picked = await this._pick(bundleId, module, entry.manifest, wantModule, wantLesson, seq); } catch { picked = null; }
    if (seq !== this._seq) return;
    if (!picked || !picked.slides.length) {
      this._fail('No sample to show', 'This part of the course has no slides that can be shown yet. You can still add the course.', { add: parsed.base });
      return;
    }
    this._info = {
      base: parsed.base,
      remoteBaseUrl,
      courseOrigin,
      look: typeof look === 'string' ? look : '',
      moduleId: wantModule,
      bundleId,
      courseTitle: str(entry.manifest.title) || str(bundle?.manifest?.title),
      moduleTitle: str(module.title),
      lessonTitle: picked.lessonTitle,
      lessonCount: moduleLessonRefs(module).length,
      slides: picked.slides,
    };
    this._state = 'ready';
    this.updateComplete.then(() => this._sendCurrentSlide());
    A11yAnnouncer.announce?.(`Sample of ${this._info.moduleTitle || 'the course'}. ${slideLabel(0, picked.slides.length)}.`);
  }

  async _findModule(entries, id) {
    // Cheap pass: the file name usually is the id.
    for (const entry of entries) {
      for (const rel of entry.manifest.modules || []) {
        if (moduleIdOf(null, rel) !== id || !SAFE_REL.test(String(rel))) continue;
        try {
          const json = await fetchJson(new URL(rel, entry.manifestUrl).href);
          if (moduleIdOf(json, rel) === id) return { entry, rel, json };
        } catch { /* try the full pass */ }
      }
    }
    const jobs = [];
    for (const entry of entries) {
      for (const rel of entry.manifest.modules || []) {
        if (!SAFE_REL.test(String(rel))) continue;
        jobs.push(fetchJson(new URL(rel, entry.manifestUrl).href).then((json) => ({ entry, rel, json }), () => null));
      }
    }
    const all = await Promise.all(jobs);
    return all.find((r) => r && moduleIdOf(r.json, r.rel) === id) || null;
  }

  async _loadJson(ref, bundleId) {
    const url = CourseSourceManager.resolveRef(ref, bundleId);
    // silent: a draft or missing slide is skipped, not reported as a fault.
    return ContentLoader.loadJSON(url.endsWith('.json') ? url : `${url}.json`, { silent: true });
  }

  async _loadSlide(entry, bundleId) {
    if (!entry.blockRef) return entry.type ? mountShape(entry, null) : null;
    const ref = entry.blockRef;
    try {
      const loaded = await this._loadJson(ref, bundleId);
      return loaded?.type ? mountShape(entry, loaded) : null;
    } catch { return null; }
  }

  /** The slides: { slides: [data], lessonTitle }. */
  async _pick(bundleId, module, manifest, moduleId, lessonId, seq) {
    const refs = moduleLessonRefs(module);
    // A link that names no lesson may use the course's own pick.
    if (!lessonId) {
      const curated = curatedTaste(readShowcase(manifest).taste, moduleId);
      if (curated.length) {
        const slides = (await Promise.all(curated.map((r) => this._loadSlide({ blockRef: r }, bundleId)))).filter(Boolean);
        if (slides.length) return { slides, lessonTitle: '' };
      }
    }
    let start = lessonId ? refs.indexOf(lessonRefFor(module, lessonId)) : 0;
    if (lessonId && start < 0) {
      // Not a file name: match the lessons' own ids.
      const ids = await Promise.all(refs.map((r) => this._loadJson(r, bundleId).then((l) => l?.id, () => null)));
      start = ids.indexOf(lessonId);
      if (start < 0) return null;
    }
    const slides = [];
    let lessonTitle = '';
    // Auto: the chosen lesson; a very short one is topped up from the next lessons.
    for (let li = start; li < refs.length && li < start + 3 && slides.length < TASTE_MIN; li++) {
      if (seq !== this._seq) return null;
      let lesson;
      try { lesson = await this._loadJson(refs[li], bundleId); } catch { continue; }
      if (!lesson) continue;
      if (!lessonTitle) lessonTitle = str(lesson.title) || lessonIdOfRef(refs[li]);
      const list = lessonEntries(lesson);
      const run = li === start ? TASTE_RUN : TASTE_MIN - slides.length;
      const loaded = [];
      const flags = [];
      const failed = [];
      const take = async (i) => {
        loaded[i] = await this._loadSlide(list[i], bundleId);
        failed[i] = !loaded[i];
        flags[i] = !!loaded[i] && hasSimulation(loaded[i]);
      };
      await Promise.all(list.slice(0, run).map((_, i) => take(i)));
      let p = autoPick(list.length, flags, { run, failed });
      let guard = 0;
      while (p.probe != null && guard++ < 200) {
        await take(p.probe);
        p = autoPick(list.length, flags, { run, failed });
      }
      for (const i of p.indices) slides.push(loaded[i]);
    }
    return { slides, lessonTitle };
  }

  // ---------- navigation ----------

  get _frame() { return this.renderRoot?.querySelector('sandbox-frame') || null; }

  _sendCurrentSlide() {
    const frame = this._frame;
    const info = this._info;
    if (!frame || !info || this._end) return;
    const slideData = info.slides[this._index];
    if (!slideData) return;
    this._fragSeq += 1;
    this._beat = null;
    frame.loadFragment({
      seq: this._fragSeq,
      bundleId: info.bundleId,
      baseUrl: info.remoteBaseUrl,
      slideData,
      canBack: this._index > 0,
    });
  }

  _onFragmentState(e) {
    const d = e.detail;
    if (!d || d.seq !== this._fragSeq) return;
    this._beat = d.beat || null;
  }

  _onKeyEdge(e) {
    const k = e.detail?.key;
    if (k === 'ArrowRight') this._next();
    else if (k === 'ArrowLeft') this._prev();
  }

  async _next() {
    if (this._state !== 'ready' || this._end || this._stepping) return;
    this._stepping = true;
    try {
      const frame = this._frame;
      if (frame) {
        const res = await frame.step('next');
        if (res?.consumed) {
          this._beat = res.beat || null;
          if (res.stepText) A11yAnnouncer.announce?.(res.stepText);
          return;
        }
      }
      const n = this._info.slides.length;
      if (this._index < n - 1) this._go(this._index + 1);
      else this._end = true;
    } finally {
      this._stepping = false;
    }
  }

  async _prev() {
    if (this._state !== 'ready' || this._stepping) return;
    if (this._end) { this._end = false; return; }
    this._stepping = true;
    try {
      const frame = this._frame;
      if (frame) {
        const res = await frame.step('prev');
        if (res?.consumed) {
          this._beat = res.beat || null;
          return;
        }
      }
      if (this._index > 0) this._go(this._index - 1);
    } finally {
      this._stepping = false;
    }
  }

  _go(i) {
    if (!this._info) return;
    const clamped = Math.max(0, Math.min(this._info.slides.length - 1, i));
    this._end = false;
    this._index = clamped;
    this._beat = null;
    this.updateComplete.then(() => this._sendCurrentSlide());
    A11yAnnouncer.announce?.(slideLabel(clamped, this._info.slides.length));
    this.updateComplete.then(() => {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      this.renderRoot.querySelector('.stage:not([hidden])')?.animate?.(
        [{ opacity: 0.45 }, { opacity: 1 }],
        { duration: 180, easing: 'ease-out' },
      );
    });
  }

  _restart() { this._end = false; this._go(0); }

  _back() {
    if (window.history.length > 1) window.history.back();
    else window.location.hash = '#/';
  }

  _key(e) {
    if (this._state !== 'ready' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    // Only when nothing inside a slide has the keys (a slider, a text box, a scene).
    const t = e.composedPath?.()[0] || e.target;
    const ours = t === document.body || t === document.documentElement || t === this
      || (t?.closest && !!t.closest('[data-taste-nav]') && this.renderRoot.contains(t));
    if (!ours) return;
    e.preventDefault();
    if (e.key === 'ArrowRight') this._next(); else this._prev();
  }

  // ---------- render ----------

  _addHref(base) {
    return addLink(base, this._info?.moduleId || cleanModuleId(this.moduleId)).replace(/^[^#]*/, '');
  }

  _bar() {
    const info = this._info;
    const title = info ? (info.moduleTitle || info.courseTitle || 'Sample') : 'Sample';
    const subParts = [info?.courseTitle, info?.lessonTitle].filter((s) => s && s !== title);
    const tooltip = subParts.length ? `${title} — ${subParts.join(' · ')}` : title;
    const showAutoTag = this._focusActive && this._focusManual === null && this._focusAuto;
    const isReady = this._state === 'ready' && !!info;

    return html`<header class="bar">
      <div class="bar-left">
        <button class="back" @click=${() => this._back()} aria-label="Back">${iconArrowLeft}<span class="back-label">Back</span></button>
        <span class="sep" aria-hidden="true"></span>
        <div class="title-group">
          <h1 class="title-main" title=${tooltip}>${title}</h1>
          <span class="sample"><span class="sample-dot" aria-hidden="true"></span><span>Sample · nothing saved</span></span>
        </div>
      </div>
      <div class="bar-right">
        ${isReady && !this._end && !this._focusActive ? html`
          <button
            type="button"
            class="tool-btn ${this._autoplay ? 'active' : ''}"
            aria-pressed=${String(this._autoplay)}
            title=${this._autoplay ? 'Stop autoplay' : 'Autoplay slides'}
            @click=${() => this._toggleAutoplay()}
          >
            ${iconAutoplay(this._autoplay)}
            <span class="focus-label">Autoplay</span>
          </button>
        ` : ''}
        ${isReady && !this._end && !this._comicFocusLocked ? html`
          <button
            type="button"
            class="tool-btn ${this._focusActive ? 'active' : ''}"
            aria-pressed=${String(this._focusActive)}
            title="Toggle Focus mode (auto-activates when the window is constrained)"
            @click=${() => this._toggleFocus()}
          >
            ${ICON_FOCUS}
            <span class="focus-label">Focus</span>
            ${showAutoTag ? html`<span class="auto-tag">Auto</span>` : ''}
          </button>
        ` : ''}
        <button
          type="button"
          class="tool-btn"
          aria-label=${this._theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title=${this._theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          @click=${() => this._toggleTheme()}
        >${this._theme === 'dark' ? ICON_SUN : ICON_MOON}</button>
        ${isReady ? html`
          <a class="btn-3d btn-primary add-top" href=${this._addHref(info.base)}>
            <span class="add-top-label">Add course</span>${iconArrowRight}
          </a>
        ` : ''}
      </div>
    </header>`;
  }

  _pills(slides) {
    const at = this._index;
    const beatPct = this._beat && this._beat.steps > 1
      ? Math.round(((this._beat.step + 1) / this._beat.steps) * 100)
      : 100;
    return html`<div class="pills" role="group" aria-label="Jump to sample slide">
      ${slides.map((slide, i) => {
        const sim = hasSimulation(slide);
        const cls = `pill${i < at ? ' done' : ''}${i === at ? ' now' : ''}${sim ? ' has-sim' : ''}`;
        const label = `${slideLabel(i, slides.length)}${sim ? ' (Interactive simulation)' : ''}`;
        return html`<button
          type="button"
          class=${cls}
          title=${label}
          aria-label=${`Go to ${label}`}
          aria-current=${i === at ? 'step' : 'false'}
          @click=${() => this._go(i)}
        >${i === at ? html`<span class="fill" style="width:${beatPct}%"></span>` : ''}</button>`;
      })}
    </div>`;
  }

  _renderReady() {
    const info = this._info;
    const n = info.slides.length;
    const atStart = this._index === 0 && (!this._beat || this._beat.step === 0);
    const simCount = info.slides.filter((s) => hasSimulation(s)).length;

    return html`
      <section class="stage" ?hidden=${this._end} aria-label=${slideLabel(this._index, n)}>
        <sandbox-frame
          mode="fragment"
          frameTitle=${slideLabel(this._index, n)}
          .theme=${this._theme}
          .look=${info.look}
          .focusMode=${this._focusActive}
          .bundleId=${info.bundleId}
          .bundleKey=${`${info.bundleId}:${info.remoteBaseUrl}`}
          .courseOrigin=${info.courseOrigin}
          .remoteBaseUrl=${info.remoteBaseUrl}
          @fragment-state=${(e) => this._onFragmentState(e)}
          @key-edge=${(e) => this._onKeyEdge(e)}
          @focus-mode=${(e) => this._onFocusMode(e)}
        ></sandbox-frame>
      </section>
      ${this._end ? html`
        <section class="stage end" aria-live="polite">
          <span class="end-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>
          <h2>That was a sample</h2>
          <p>Add the course to learn the whole of ${info.moduleTitle || 'it'}. It keeps your place and works offline.</p>
          <div class="end-stats">
            ${info.lessonCount > 0 ? html`<span class="end-stat">${info.lessonCount} ${info.lessonCount === 1 ? 'lesson' : 'lessons'}</span>` : ''}
            ${simCount > 0 ? html`<span class="end-stat">Interactive simulations</span>` : ''}
            <span class="end-stat">Works offline</span>
          </div>
          <div class="end-acts">
            <a class="btn-3d btn-primary btn-lg end-add" href=${this._addHref(info.base)}>Add this course${iconArrowRight}</a>
            <button class="btn-3d btn-secondary btn-lg" @click=${() => this._back()}>Back</button>
          </div>
          <button class="again" @click=${() => this._restart()}>See the sample again</button>
        </section>` : this._focusActive ? '' : html`
        <nav class="nav" aria-label="Sample slides" data-taste-nav>
          <button class="btn-3d btn-secondary prev" ?disabled=${atStart} @click=${() => this._prev()} aria-label="Previous">${iconArrowLeft}<span class="btn-label">Previous</span></button>
          <div class="nav-mid">
            ${this._pills(info.slides)}
            <span class="count" aria-live="polite">${slideLabel(this._index, n)}${this._beat ? ` · Step ${this._beat.step + 1} of ${this._beat.steps}` : ''}</span>
          </div>
          <button class="btn-3d btn-primary next" @click=${() => this._next()} aria-label="Next"><span class="btn-label">Next</span>${iconArrowRight}</button>
        </nav>`}`;
  }

  _renderError() {
    const e = this._error || {};
    return html`<div class="center-box"><div class="msg" role="alert">
      <h1>${e.title}</h1>
      <p>${e.text}</p>
      <div class="row">
        ${e.retry ? html`<button class="btn-3d btn-primary" @click=${() => this._load()}>Try again</button>` : ''}
        ${e.add ? html`<a class="btn-3d btn-primary" href=${addLink(e.add).replace(/^[^#]*/, '')}>See the course</a>` : ''}
        <button class="btn-3d btn-secondary" @click=${() => this._back()}>Back</button>
      </div>
    </div></div>`;
  }

  render() {
    return html`<div class="shell">
      ${this._bar()}
      ${this._state === 'loading' ? html`<div class="center-box" role="status"><app-loader size="48" label="Loading the sample..."></app-loader></div>` : ''}
      ${this._state === 'error' ? this._renderError() : ''}
      ${this._state === 'ready' ? this._renderReady() : ''}
    </div>`;
  }
}

if (!customElements.get('taste-view')) customElements.define('taste-view', TasteView);
