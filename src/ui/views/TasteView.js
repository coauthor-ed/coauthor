import '../components/LookSlots.js';
import '../first/LessonFragment.js';
import { LitElement, html, css } from 'lit';
import { CourseSourceManager } from '../../core/CourseSourceManager.js';
import { ContentLoader } from '../../core/ContentLoader.js';
import { LookManager } from '../../core/LookManager.js';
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

/**
 * <taste-view>: route #/taste?src=<bundle base URL>&module=<module id>[&lesson=<id>]
 * (P-150). A few real slides of a course module, played before it is added.
 * A site route: it opens before onboarding and after.
 *
 * Nothing is written. The bundle is registered ephemerally (this tab only,
 * CourseSourceManager.registerEphemeral, forgotten when the view leaves), no
 * shelf entry, no ProgressStore row, no learning_started mark. Each slide
 * mounts through the real pipeline: <lesson-fragment> (src/ui/first) ->
 * mountOrphanPreview -> registries -> mountPlugin, which also resolves
 * markdownRef/promptRef (hydrateProseRefs) and bundle-relative refs.
 * Slides load through ContentLoader, so draft content stays hidden.
 *
 * Which slides: TasteService.js. Everything from the link or the course's
 * files reaches the page only through Lit text and attribute bindings.
 */

const SAFE_REL = /^(?!.*\.\.)[A-Za-z0-9._/-]{1,240}\.json$/;
const str = (v) => (typeof v === 'string' ? v : (v && typeof v.en === 'string' ? v.en : ''));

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
  };

  static styles = [btn3dStyles, css`
    :host {
      display: block;
      min-height: 100vh;
      background: var(--bg-base);
      color: var(--text-main);
      font-family: var(--font-family);
    }
    *, *::before, *::after { box-sizing: border-box; }
    .wrap { max-width: 980px; margin: 0 auto; padding: 0 var(--space-4); }
    .bar {
      display: flex; align-items: center; justify-content: space-between; gap: var(--space-3);
      padding: var(--space-3) 0;
    }
    .back {
      display: inline-flex; align-items: center; gap: var(--space-1);
      min-height: 44px; padding: 0 var(--space-2); margin-left: calc(-1 * var(--space-2));
      border: 0; background: none; color: var(--text-muted);
      font: inherit; font-weight: var(--fw-strong); cursor: pointer; border-radius: var(--radius-md, 10px);
    }
    .back:hover { color: var(--primary-text); }
    .back:focus-visible, .nav button:focus-visible { outline: 3px solid var(--focus-ring, var(--primary-color)); outline-offset: 2px; }
    .back svg { width: 18px; height: 18px; }
    .sample {
      display: inline-flex; align-items: center; min-height: 28px; padding: 0 var(--space-3);
      border-radius: var(--radius-pill, 999px);
      background: var(--bg-surface); border: var(--rule-w, 1px) solid var(--border-color);
      color: var(--text-muted); font-size: var(--fs-small); font-weight: var(--fw-strong);
      white-space: nowrap;
    }
    header.head { padding: var(--space-1) 0 var(--space-3); }
    .kicker { margin: 0; color: var(--text-muted); font-size: var(--fs-small); font-weight: var(--fw-strong); }
    h1 { margin: var(--space-1) 0 0; font-family: var(--font-heading); font-size: clamp(1.25rem, 4.5vw, 1.7rem); line-height: 1.2; }
    .lesson { margin: var(--space-1) 0 0; color: var(--text-muted); }
    .stage {
      background: var(--bg-surface);
      border: var(--rule-w, 1px) solid var(--border-color);
      border-radius: var(--radius-xl);
      box-shadow: var(--press-2, 0 2px 0) var(--lip-color, var(--border-color)), var(--shadow-lg, none);
      padding: var(--space-4);
      min-height: 240px;
    }
    lesson-fragment { --lf-unstick: 1; }
    .nav {
      position: sticky; bottom: 0; z-index: 2;
      display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: var(--space-3);
      margin-top: var(--space-3);
      padding: var(--space-3) 0 calc(var(--space-3) + env(safe-area-inset-bottom, 0px));
      background: var(--bg-base);
    }
    .nav .count { color: var(--text-muted); font-size: var(--fs-small); font-weight: var(--fw-strong); text-align: center; white-space: nowrap; }
    .nav .count .beat { display: block; margin-top: 2px; font-weight: var(--fw-normal, 400); }
    .nav .prev { justify-self: start; }
    .nav .next { justify-self: end; }
    .nav button svg, .end a svg { width: 18px; height: 18px; }
    .end { text-align: center; padding: var(--space-6, 32px) var(--space-3); }
    .end h2 { margin: 0 0 var(--space-2); font-family: var(--font-heading); font-size: clamp(1.2rem, 4vw, 1.5rem); }
    .end p { margin: 0 auto var(--space-5, 20px); max-width: 44ch; color: var(--text-muted); }
    .row { display: flex; flex-wrap: wrap; gap: var(--space-3); justify-content: center; }
    .msg { max-width: 560px; margin: var(--space-6, 32px) auto; text-align: center; }
    .msg h1 { margin-bottom: var(--space-2); }
    .msg p { color: var(--text-muted); margin: 0 0 var(--space-5, 20px); }
    .wait { display: flex; justify-content: center; padding: var(--space-7, 48px) 0; }
    @media (max-width: 420px) {
      .wrap { padding: 0 var(--space-3); }
      .stage { padding: var(--space-3); border-radius: var(--radius-lg, 14px); }
      .nav { gap: var(--space-2); }
      .nav .btn-label { display: none; }
    }
  `, css`
    /* ---------- P-150 look pass: a calm sample frame, progress dots, a clear end card ---------- */
    .bar { padding: var(--space-2) 0; }
    .sample { gap: 8px; min-height: 30px; background: var(--info-bg); border-color: transparent; color: var(--info-text); }
    .sample b { font-weight: var(--fw-heavy); }
    .sample-dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
    header.head { padding: var(--space-2) 0 var(--space-3); }
    .kicker { font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: var(--fs-kicker); letter-spacing: var(--kicker-tracking, 0.12em); text-transform: uppercase; color: var(--primary-text); }
    .kicker { font-size: max(var(--fs-kicker), 0.75rem); }
    .lesson { font-size: var(--fs-small); font-weight: var(--fw-strong); }
    .dots { list-style: none; display: flex; align-items: center; gap: 6px; margin: 0 0 var(--space-3); padding: 0; }
    .dots li { flex: 0 0 8px; height: 8px; border-radius: var(--radius-pill, 999px); background: var(--bg-panel-2); border: var(--rule-w-fixed, 1px) solid var(--border-color); transition: flex-basis var(--motion-base, 240ms) var(--ease-settle, ease-out), background-color var(--motion-base, 240ms); }
    .dots li.done { background: color-mix(in srgb, var(--primary-color) 45%, var(--bg-surface)); border-color: transparent; }
    .dots li.now { flex-basis: 28px; background: var(--primary-color); border-color: transparent; }
    .nav { margin-top: var(--space-4); border-top: var(--rule-w-fixed, 1px) solid var(--border-color); }
    .nav button { min-height: 44px; }
    .end { display: flex; flex-direction: column; align-items: center; gap: var(--space-3); padding: var(--space-7, 48px) var(--space-4) var(--space-6, 32px); }
    .end-mark { display: inline-flex; align-items: center; justify-content: center; width: 64px; height: 64px; border-radius: 50%; background: var(--success-bg); color: var(--success-text); animation: tv-pop var(--motion-slow, 420ms) var(--ease-overshoot, ease-out) both; }
    .end-mark svg { width: 30px; height: 30px; }
    .end h2 { margin: 0; }
    .end p { margin: 0 auto var(--space-2); }
    .end-acts { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-3); width: 100%; }
    .end-acts > * { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; text-decoration: none; }
    .end-add { flex: 0 1 300px; }
    .again { min-height: 44px; padding: 0 var(--space-3); border: 0; background: none; color: var(--primary-text); font: inherit; font-size: var(--fs-small); font-weight: var(--fw-heavy); text-decoration: underline; text-underline-offset: 3px; border-radius: var(--radius-md, 10px); cursor: pointer; }
    .again:focus-visible, .end-acts > *:focus-visible { outline: 3px solid var(--focus-ring, var(--primary-color)); outline-offset: 2px; }
    @keyframes tv-pop { from { opacity: 0; transform: scale(0.7); } to { opacity: 1; transform: none; } }
    @media (max-width: 480px) {
      .end { padding: var(--space-6, 32px) var(--space-3) var(--space-5, 24px); }
      .end-acts { flex-direction: column; }
      .end-acts > * { flex: none; width: 100%; }
    }
    @media (prefers-reduced-motion: reduce) {
      .end-mark { animation: none; }
      .dots li { transition: none; }
    }
    :host([data-look="plain"]) .stage { border-width: 1px; border-radius: 10px; box-shadow: var(--raise-rest, var(--shadow-sm)); }
    :host([data-look="plain"]) .sample { border-radius: 4px; background: none; border: 1px solid currentColor; font-family: var(--font-family); }
    :host([data-look="plain"]) .kicker { color: var(--accent-coral); }
    :host([data-look="plain"]) .dots li { height: 4px; border-radius: 2px; }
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
    this._registered = [];
    this._onKey = (e) => this._key(e);
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('keydown', this._onKey);
  }

  disconnectedCallback() {
    window.removeEventListener('keydown', this._onKey);
    this._releaseTop?.();
    this._seq = (this._seq || 0) + 1;
    this._forget();
    LookManager.setCourseLook(null);
    super.disconnectedCallback();
  }

  updated(changed) {
    if (changed.has('src') || changed.has('moduleId') || changed.has('lessonId')) this._load();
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
    this._register(bundleId, dirOf(entry.manifestUrl));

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
      moduleId: wantModule,
      bundleId,
      courseTitle: str(entry.manifest.title) || str(bundle?.manifest?.title),
      moduleTitle: str(module.title),
      lessonTitle: picked.lessonTitle,
      slides: picked.slides,
    };
    this._state = 'ready';
    this._top();
    this._syncBeat(true);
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

  get _frag() { return this.renderRoot?.querySelector('lesson-fragment') || null; }

  /** The mounted plugin, for its intra-slide beats (advanceStep / retreatStep). */
  get _plugin() { return this._frag?.pluginElement || null; }

  _next() {
    if (this._state !== 'ready' || this._end) return;
    const el = this._plugin;
    try { if (typeof el?.advanceStep === 'function' && el.advanceStep()) { this._syncBeat(); const t = el.stepText?.(); if (t) A11yAnnouncer.announce?.(t); return; } } catch { /* move on */ }
    const n = this._info.slides.length;
    if (this._index < n - 1) this._go(this._index + 1);
    else { this._end = true; this._top(); }
  }

  _prev() {
    if (this._state !== 'ready') return;
    if (this._end) { this._end = false; this._top(); return; }
    const el = this._plugin;
    try { if (typeof el?.retreatStep === 'function' && el.retreatStep()) { this._syncBeat(); return; } } catch { /* move on */ }
    if (this._index > 0) this._go(this._index - 1);
  }

  _go(i) {
    this._index = i;
    this._beat = null;
    this._top();
    this._syncBeat(true);
    A11yAnnouncer.announce?.(slideLabel(i, this._info.slides.length));
    // Look only: the new slide settles in.
    this.updateComplete.then(() => {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      this.renderRoot.querySelector('.stage')?.animate?.([{ opacity: 0.35, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'ease-out' });
    });
  }

  /**
   * A new slide (or the end card) opens at the top of the view: the sample bar,
   * the title and the dots in sight. A story slide's theatre scrolls its own
   * frame to the top about 120 ms after it mounts (StoryTheatre afterUpdate),
   * which on a phone hides the bar, so for a short while a scroll the learner
   * did not make is put back. Any touch, wheel, key or pointer press ends it.
   */
  _top() {
    this.updateComplete.then(() => {
      if (!this.isConnected) return;
      const wrap = this.renderRoot.querySelector('.wrap');
      const target = Math.max(0, Math.round(window.scrollY + (wrap?.getBoundingClientRect().top || 0)));
      window.scrollTo({ top: target, behavior: 'instant' });
      this._releaseTop?.();
      const until = Date.now() + 3000;
      const onScroll = () => {
        if (Date.now() > until) { release(); return; }
        if (Math.abs(window.scrollY - target) > 2) window.scrollTo({ top: target, behavior: 'instant' });
      };
      const USER = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
      const release = () => {
        window.removeEventListener('scroll', onScroll);
        for (const k of USER) window.removeEventListener(k, release, true);
        if (this._releaseTop === release) this._releaseTop = null;
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      for (const k of USER) window.addEventListener(k, release, { capture: true, passive: true });
      this._releaseTop = release;
    });
  }

  /** In-slide beats (reveal steps) for the counter: { step, steps } or null. */
  _syncBeat(wait = false) {
    // After a slide change the old slide's plugin is still mounted for a moment: wait for a new one.
    const old = wait ? this._plugin : null;
    const read = () => {
      const el = this._plugin;
      if (!el || el === old) { this._beat = null; return false; }
      try {
        const st = el.stepState?.();
        this._beat = st && st.steps > 1 ? { step: st.step, steps: st.steps } : null;
      } catch { this._beat = null; }
      return true;
    };
    if (read() || !wait) return;
    // The slide's plugin mounts after a dynamic import: look again for a few seconds.
    const seq = this._index;
    let tries = 0;
    const again = () => {
      if (!this.isConnected || this._index !== seq || this._end || tries++ > 30) return;
      if (!read()) setTimeout(again, 150);
    };
    setTimeout(again, 150);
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
    return html`<div class="bar">
      <button class="back" @click=${() => this._back()}>${iconArrowLeft}<span>Back</span></button>
      <span class="sample"><span class="sample-dot" aria-hidden="true"></span><b>Sample</b><span class="sample-note">nothing is saved</span></span>
    </div>`;
  }
  /** Kicker = the course (bundle) name, or "Sample" when that would repeat the title. */
  _head(info) {
    const title = info.moduleTitle || info.courseTitle || 'Sample';
    const kicker = info.courseTitle && info.courseTitle !== title ? info.courseTitle : 'Sample';
    const lesson = !this._end && info.lessonTitle && info.lessonTitle !== title ? info.lessonTitle : '';
    return html`<header class="head">
      <p class="kicker">${kicker}</p>
      <h1>${title}</h1>
      ${lesson ? html`<p class="lesson">${lesson}</p>` : ''}
    </header>`;
  }
  _dots(n, at) {
    return html`<ol class="dots" aria-hidden="true">${Array.from({ length: n }, (_, i) => html`<li class=${i < at ? 'done' : i === at ? 'now' : ''}></li>`)}</ol>`;
  }

  _renderReady() {
    const info = this._info;
    const n = info.slides.length;
    if (this._end) {
      return html`
        ${this._head(info)}
        ${this._dots(n, n)}
        <section class="stage end" aria-live="polite">
          <span class="end-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>
          <h2>That was a sample</h2>
          <p>Add the course to learn the whole of ${info.moduleTitle || 'it'}. It keeps your place and works offline.</p>
          <div class="end-acts">
            <a class="btn-3d btn-primary btn-lg end-add" href=${this._addHref(info.base)}>Add this course${iconArrowRight}</a>
            <button class="btn-3d btn-secondary btn-lg" @click=${() => this._back()}>Back</button>
          </div>
          <button class="again" @click=${() => this._restart()}>See the sample again</button>
        </section>`;
    }
    return html`
      ${this._head(info)}
      ${this._dots(n, this._index)}
      <section class="stage" aria-label=${slideLabel(this._index, n)}>
        <lesson-fragment .data=${info.slides[this._index]} .bundleId=${info.bundleId}></lesson-fragment>
      </section>
      <nav class="nav" aria-label="Sample slides" data-taste-nav>
        <button class="btn-3d btn-secondary prev" ?disabled=${this._index === 0} @click=${() => this._prev()} aria-label="Previous">${iconArrowLeft}<span class="btn-label">Previous</span></button>
        <span class="count" aria-live="polite">${slideLabel(this._index, n)}${this._beat ? html`<span class="beat">Step ${this._beat.step + 1} of ${this._beat.steps}</span>` : ''}</span>
        <button class="btn-3d btn-primary next" @click=${() => this._next()} aria-label="Next"><span class="btn-label">Next</span>${iconArrowRight}</button>
      </nav>`;
  }

  _renderError() {
    const e = this._error || {};
    return html`<div class="msg" role="alert">
      <h1>${e.title}</h1>
      <p>${e.text}</p>
      <div class="row">
        ${e.retry ? html`<button class="btn-3d btn-primary" @click=${() => this._load()}>Try again</button>` : ''}
        ${e.add ? html`<a class="btn-3d btn-primary" href=${addLink(e.add).replace(/^[^#]*/, '')}>See the course</a>` : ''}
        <button class="btn-3d btn-secondary" @click=${() => this._back()}>Back</button>
      </div>
    </div>`;
  }

  render() {
    return html`<div class="wrap">
      ${this._bar()}
      ${this._state === 'loading' ? html`<div class="wait" role="status"><app-loader size="48" label="Loading the sample..."></app-loader></div>` : ''}
      ${this._state === 'error' ? this._renderError() : ''}
      ${this._state === 'ready' ? this._renderReady() : ''}
    </div>`;
  }
}

if (!customElements.get('taste-view')) customElements.define('taste-view', TasteView);
