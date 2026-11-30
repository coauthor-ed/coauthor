import { LitElement, html, css } from 'lit';
import { ProgressStore } from '../../core/ProgressStore.js';
import { AuthService } from '../../core/AuthService.js';
import { btn3dStyles } from '../sharedStyles.js';
import { iconCheck } from '../icons/uiIcons.js';
import { loadBrandPieces } from '../components/LookSlots.js';
import { LookManager } from '../../core/LookManager.js';
import { LookMixin } from '../../core/mixins/LookMixin.js';
import { readPendingAdd, clearPendingAdd, parseAddSrc } from '../../core/shareLinks.js';
import { EventBus } from '../../core/EventBus.js';
import { tr } from '../../core/i18nProvider.js';
import '../components/QuillLoader.js';

// The look's signature is defined before this view first renders.
await loadBrandPieces('signature');

/**
 * <onboarding-flow>: profile setup, the one step left of the old first-run
 * flow. The pitch carousel and the video tour it used to open with were
 * replaced by the landing page (#/welcome) and the guides
 * (docs/sprints/completed/landing-page-and-guides.md); "Start learning" on the
 * landing page brings a first-time visitor here (#/start).
 *
 * Drawn in the landing page's night sky (--landing-* tokens), so the step from
 * the landing page to here feels like one place. Quill signs the brand name
 * above the card: the one place the full signing lockup appears.
 */
const GRADES = ['8', '9', '10', '11', '12'];
// Who the profile is for. A school student gets a class and the Quill look; a
// college student or grown-up gets no grade and the plain look. The look is
// saved on the profile (profile.look, LookManager.setProfile) and can be
// changed later in the student menu.
const LEARNERS = [
  { id: 'school', label: 'School student', look: 'quill' },
  { id: 'adult', label: 'College or adult', look: 'plain' },
  // P-141 A10: a teacher or tutor needs no learner profile; this opens Teach.
  { id: 'teach', label: 'I teach or tutor', look: 'plain' },
];

export class OnboardingFlow extends LookMixin(LitElement) {
  static styles = [btn3dStyles, css`
    :host {
      display: block;
      min-height: 100vh;
      font-family: var(--font-family);
      color: var(--landing-on-night);
      background:
        radial-gradient(ellipse 70% 50% at 50% 110%, var(--landing-sky-low), transparent 70%),
        linear-gradient(180deg, var(--landing-sky-top), var(--landing-sky-mid) 70%, var(--landing-sky-low));
    }
    .screen {
      min-height: 100vh;
      box-sizing: border-box;
      display: grid;
      place-items: center;
      padding: var(--space-6) var(--space-4);
    }
    .stack { display: grid; justify-items: center; gap: var(--space-4); width: min(460px, 100%); }
    app-signature > * { --signature-width: 340px; }
    .card {
      position: relative;
      width: min(460px, 100%);
      box-sizing: border-box;
      padding: var(--space-6);
      border-radius: var(--radius-xl);
      background: var(--landing-night-panel);
      border: 2px solid var(--landing-night-edge);
      box-shadow: 0 0 60px -10px var(--landing-glow);
    }
    .kicker {
      display: inline-block;
      font-family: var(--font-heading);
      font-weight: var(--fw-strong);
      font-size: var(--fs-small, 0.85rem);
      letter-spacing: 0.04em;
      padding: 4px 12px;
      border-radius: var(--radius-pill);
      background: var(--landing-explorer);
      color: var(--landing-on-cta);
    }
    h1 {
      font-family: var(--font-heading);
      font-size: clamp(1.7rem, 6vw, 2.2rem);
      line-height: 1.1;
      margin: var(--space-3) 0 var(--space-2);
    }
    .sub { margin: 0 0 var(--space-5); color: var(--landing-on-night-soft); line-height: 1.5; }
    label, .lbl { display: block; font-weight: var(--fw-heavy); margin-bottom: var(--space-2); }
    .field { margin-bottom: var(--space-4); }
    input {
      width: 100%;
      box-sizing: border-box;
      padding: 12px 14px;
      font: inherit;
      font-size: 1.05rem;
      border-radius: var(--radius-sm);
      border: 2px solid var(--landing-night-edge);
      background: var(--landing-sky-top);
      color: var(--landing-on-night);
    }
    input::placeholder { color: var(--landing-on-night-soft); opacity: 0.7; }
    input:focus-visible, .chip:focus-visible { outline: 3px solid var(--landing-display-grad-1); outline-offset: 2px; }
    .chips { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .chip {
      font: inherit;
      cursor: pointer;
      border: 2px solid var(--landing-night-edge);
      background: var(--landing-sky-top);
      color: var(--landing-on-night);
      box-shadow: 0 3px 0 var(--landing-night-edge);
      transition: transform 80ms;
    }
    .chip { font-weight: var(--fw-heavy); padding: 8px 14px; border-radius: var(--radius-pill); min-width: 48px; }
    .chip:active { transform: translateY(3px); box-shadow: none; }
    .chip[aria-pressed='true'] {
      background: var(--landing-explorer);
      border-color: var(--landing-explorer);
      color: var(--landing-on-cta);
    }
    .error { color: var(--landing-display-grad-2); font-weight: var(--fw-strong); margin: 0 0 var(--space-3); }
    .go {
      width: 100%;
      margin-top: var(--space-2);
      background: var(--landing-cta);
      color: var(--landing-on-cta);
      box-shadow: 0 4px 0 var(--landing-cta-lip);
    }
    .back {
      display: block;
      text-align: center;
      margin-top: var(--space-4);
      color: var(--landing-on-night-soft);
      font-weight: var(--fw-strong);
    }
    /* "I already use CoAuthor on another device" (Q-133). */
    .or {
      display: flex; align-items: center; gap: var(--space-3);
      margin: var(--space-4) 0 var(--space-3);
      color: var(--landing-on-night-soft);
      font-size: var(--fs-small, 0.85rem);
    }
    .or::before, .or::after { content: ''; flex: 1; height: 1px; background: var(--landing-night-edge); }
    .alt {
      width: 100%;
      margin-top: var(--space-2);
      background: transparent;
      color: var(--landing-on-night);
      border: 2px solid var(--landing-night-edge);
      box-shadow: 0 3px 0 var(--landing-night-edge);
    }
    .alt:active { transform: translateY(3px); box-shadow: none; }
    .back.linkish {
      width: 100%;
      background: none;
      border: 0;
      padding: var(--space-2) 0 0;
      font: inherit;
      font-weight: var(--fw-strong);
      cursor: pointer;
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    .steps {
      margin: 0 0 var(--space-5);
      padding-left: 1.4em;
      display: grid;
      gap: var(--space-2);
      line-height: 1.45;
    }
    .steps li::marker { font-weight: var(--fw-heavy); color: var(--landing-explorer); }
    input.code-in {
      font-family: var(--font-mono, ui-monospace, monospace);
      font-size: 1.3rem;
      letter-spacing: 0.12em;
      text-align: center;
      text-transform: uppercase;
    }
    .hint, .note { margin: var(--space-2) 0 0; font-size: var(--fs-small, 0.85rem); color: var(--landing-on-night-soft); line-height: 1.45; }
    .note { margin: var(--space-3) 0 0; }
    video { width: 100%; border-radius: var(--radius-md); margin-bottom: var(--space-3); background: var(--landing-sky-top); }
    .wait { display: grid; justify-items: center; text-align: center; gap: var(--space-2); padding: var(--space-3) 0 var(--space-2); }
    .wait-main { margin: 0; font-weight: var(--fw-heavy); font-size: 1.05rem; }
    .wait-sub { margin: 0; color: var(--landing-on-night-soft); font-size: var(--fs-small, 0.85rem); }
    .people { display: grid; gap: var(--space-2); margin-bottom: var(--space-2); }
    .person {
      display: flex; align-items: center; gap: var(--space-3);
      width: 100%;
      box-sizing: border-box;
      padding: 10px 14px;
      font: inherit;
      text-align: left;
      cursor: pointer;
      border-radius: var(--radius-md);
      border: 2px solid var(--landing-night-edge);
      background: var(--landing-sky-top);
      color: var(--landing-on-night);
      box-shadow: 0 3px 0 var(--landing-night-edge);
      transition: transform 80ms;
    }
    .person:active { transform: translateY(3px); box-shadow: none; }
    .person:focus-visible { outline: 3px solid var(--landing-display-grad-1); outline-offset: 2px; }
    .person[aria-pressed='true'] { border-color: var(--landing-explorer); box-shadow: 0 3px 0 var(--landing-explorer); }
    .face {
      flex: none;
      display: grid; place-items: center;
      width: 44px; height: 44px;
      border-radius: 50%;
      font-weight: var(--fw-heavy);
      font-size: 1.3rem;
      background: var(--landing-night-panel);
      border: 2px solid var(--landing-night-edge);
    }
    .who { flex: 1; min-width: 0; display: grid; }
    .nm { font-weight: var(--fw-heavy); font-size: 1.1rem; overflow-wrap: anywhere; }
    .ln { color: var(--landing-on-night-soft); font-size: var(--fs-small, 0.85rem); }
    .tick {
      flex: none;
      display: grid; place-items: center;
      width: 28px; height: 28px;
      border-radius: 50%;
      font-weight: var(--fw-heavy);
      border: 2px solid var(--landing-night-edge);
    }
    .tick svg { width: 16px; height: 16px; }
    .person[aria-pressed='true'] .tick { background: var(--landing-explorer); border-color: var(--landing-explorer); color: var(--landing-on-cta); }
    @media (max-width: 420px) { .card { padding: var(--space-5) var(--space-4); } }
    /* Link step: kicker and an in-page way back on one line, above the fold. */
    .topline { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); }
    .top-back {
      display: inline-flex; align-items: center; gap: 2px;
      min-height: 44px; min-width: 44px; padding: 0 var(--space-2);
      margin: -10px calc(-1 * var(--space-2)) -10px 0;
      background: none; border: 0; font: inherit; cursor: pointer;
      color: var(--landing-on-night-soft);
      font-weight: var(--fw-strong);
      text-decoration: underline; text-underline-offset: 3px;
    }
    .top-back svg { width: 18px; height: 18px; flex: none; }
    :host([data-look="plain"]) .top-back { color: var(--text-muted); font-weight: 500; }
    /* Phone landscape: the logo shrinks so the step's title fits the first view. */
    @media (max-height: 500px) {
      .screen { padding-top: var(--space-3); padding-bottom: var(--space-3); }
      .stack { gap: var(--space-2); }
      app-signature > * { --signature-width: 170px; }
    }

    /* plain: the night sky gives way to the look's own paper. A title page:
       the wordmark, a white sheet under a navy head rule, quiet controls. */
    :host([data-look="plain"]) {
      color: var(--text-main);
      background: var(--paper-wash, none), var(--bg-base);
    }
    :host([data-look="plain"]) .stack { gap: var(--space-5); }
    :host([data-look="plain"]) app-signature > * { color: var(--text-main); }
    :host([data-look="plain"]) .card {
      padding: var(--space-6) var(--space-6) var(--space-5);
      border-radius: var(--radius-lg);
      background: var(--bg-surface);
      border: 1px solid var(--border-color);
      border-top: 3px solid var(--hero-head-rule, var(--primary-color));
      box-shadow: var(--shadow-lg);
    }
    :host([data-look="plain"]) .kicker {
      padding: 0;
      border-radius: 0;
      background: none;
      font-family: var(--font-family);
      font-size: 0.72rem;
      font-weight: 600;
      letter-spacing: var(--kicker-tracking, 0.1em);
      text-transform: uppercase;
      color: var(--card-kicker, var(--text-muted));
    }
    :host([data-look="plain"]) h1 { font-size: clamp(1.7rem, 5vw, 2.1rem); letter-spacing: -0.01em; margin-top: var(--space-2); }
    :host([data-look="plain"]) .sub { color: var(--text-soft); padding-bottom: var(--space-5); border-bottom: 1px solid var(--rule-soft, var(--border-color)); }
    :host([data-look="plain"]) label, :host([data-look="plain"]) .lbl {
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--text-soft);
    }
    :host([data-look="plain"]) input {
      border: 1px solid var(--border-hover);
      background: var(--bg-surface);
      color: var(--text-main);
    }
    :host([data-look="plain"]) input::placeholder { color: var(--text-muted); }
    :host([data-look="plain"]) input:focus-visible,
    :host([data-look="plain"]) .chip:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    :host([data-look="plain"]) .chip {
      border: 1px solid var(--border-hover);
      border-radius: var(--radius-sm);
      background: var(--bg-surface);
      color: var(--text-main);
      box-shadow: none;
      font-weight: 500;
      transition: background var(--motion-fast), border-color var(--motion-fast);
    }
    :host([data-look="plain"]) .chip:hover { border-color: var(--primary-color); }
    :host([data-look="plain"]) .chip:active { transform: none; }
    :host([data-look="plain"]) .chip[aria-pressed='true'] {
      background: var(--primary-color);
      border-color: var(--primary-color);
      color: var(--on-primary);
    }
    :host([data-look="plain"]) .error { color: var(--error-text); }
    :host([data-look="plain"]) .go {
      background: var(--primary-color);
      color: var(--on-primary);
      box-shadow: none;
      border-radius: var(--radius-md);
    }
    :host([data-look="plain"]) .go:disabled { background: var(--bg-panel-2); color: var(--text-muted); opacity: 1; }
    :host([data-look="plain"]) .back { color: var(--text-muted); font-weight: 500; font-size: 0.9rem; }
    :host([data-look="plain"]) .or { color: var(--text-muted); }
    :host([data-look="plain"]) .or::before, :host([data-look="plain"]) .or::after { background: var(--border-color); }
    :host([data-look="plain"]) .alt {
      background: var(--bg-surface);
      color: var(--text-main);
      border: 1px solid var(--border-hover);
      border-radius: var(--radius-md);
      box-shadow: none;
      font-weight: 500;
    }
    :host([data-look="plain"]) .alt:hover { border-color: var(--primary-color); }
    :host([data-look="plain"]) .alt:active { transform: none; }
    :host([data-look="plain"]) .steps li::marker { color: var(--primary-color); font-weight: 600; }
    :host([data-look="plain"]) .hint, :host([data-look="plain"]) .note, :host([data-look="plain"]) .wait-sub, :host([data-look="plain"]) .ln { color: var(--text-muted); }
    :host([data-look="plain"]) video { background: var(--bg-panel-2); }
    :host([data-look="plain"]) .person {
      border: 1px solid var(--border-hover);
      border-radius: var(--radius-md);
      background: var(--bg-surface);
      color: var(--text-main);
      box-shadow: none;
    }
    :host([data-look="plain"]) .person:hover { border-color: var(--primary-color); }
    :host([data-look="plain"]) .person:active { transform: none; }
    :host([data-look="plain"]) .person:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    :host([data-look="plain"]) .person[aria-pressed='true'] { border-color: var(--primary-color); box-shadow: inset 0 0 0 1px var(--primary-color); }
    :host([data-look="plain"]) .face { background: var(--bg-panel-2); border: 1px solid var(--border-color); font-weight: 600; }
    :host([data-look="plain"]) .nm { font-weight: 600; }
    :host([data-look="plain"]) .tick { border: 1px solid var(--border-hover); font-weight: 600; }
    :host([data-look="plain"]) .person[aria-pressed='true'] .tick { background: var(--primary-color); border-color: var(--primary-color); color: var(--on-primary); }
  `];

  static properties = {
    /** A pairing code from a scanned sync QR (#/parent?pair=CODE, AppShell): opens "another device" with it. */
    pairCode: { type: String },
    /** Set by AppShell: this device already learns (a shelf) without a named profile. */
    hasShelf: { type: Boolean },
    mode: { type: String, state: true },
    _ps: { state: true },
    _code: { state: true },
    _codeHelp: { state: true },
    _linkErr: { state: true },
    _linkBusy: { state: true },
    _picked: { state: true },
    _scanning: { state: true },
    /** The parent path (parent-device design sec 6.2): this device follows children, owns no learner. */
    _console: { state: true },
    studentName: { type: String, state: true },
    studentGrade: { type: String, state: true },
    learner: { type: String, state: true },
    errorMsg: { type: String, state: true },
    isProcessing: { type: Boolean, state: true },
  };

  constructor() {
    super();
    this.studentName = '';
    this.studentGrade = '9';
    this.learner = 'school';
    this.errorMsg = '';
    this.isProcessing = false;
    this.pairCode = '';
    this.hasShelf = false;
    this.mode = 'form';
    this._ps = null;
    this._code = '';
    this._codeHelp = '';
    this._linkErr = '';
    this._linkBusy = false;
    this._picked = [];
    this._scanning = false;
    this._console = false;
    this._keys = null;
    this._autoFor = null;
    this._onSync = (st) => { this._ps = st; this._autoPick(); };
  }

  connectedCallback() {
    super.connectedCallback();
    // Came from a shared college or adult course link (#/add): start on
    // "College or adult", the learner can still change it.
    const pending = readPendingAdd();
    if (pending && (pending.audience === 'college' || pending.audience === 'adult') && LEARNERS.some((l) => l.id === 'adult')) {
      this._setLearner('adult');
    }
    EventBus.on('sync:state', this._onSync);
    // AppShell shows this view for #/parent on a device that has not started
    // learning: after the profile is made, the parent area opens.
    this._toParent = /^#\/parent(\?|$)/.test(window.location.hash) && !this.pairCode;
    // Opened from the sync QR on a device with no profile yet: go straight to
    // "another device" with the code filled in, and join.
    if (this.pairCode) this._openLink(this.pairCode);
    // The first screen's sync door (#/start?link=1): the same step, no code yet.
    else if (/^#\/start\?/.test(window.location.hash)
      && new URLSearchParams(window.location.hash.split('?')[1] || '').get('link') === '1') this._openLink();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    EventBus.off('sync:state', this._onSync);
    this._scan?.stop();
    // Leaving without saving: the active profile decides the look again.
    if (!this.isProcessing) window.dispatchEvent(new Event('profile-changed'));
  }

  _learnerSpec() {
    return LEARNERS.find((l) => l.id === this.learner) || LEARNERS[0];
  }

  _setLearner(id) {
    this.learner = id;
    // Preview: the look this profile will get (the signature changes with it).
    LookManager.setProfile({ look: this._learnerSpec().look });
  }

  async _handleSetup(e) {
    e?.preventDefault();
    this.errorMsg = '';
    if (this.learner === 'teach') { await this._openTeach(); return; }
    if (!this.studentName.trim()) { this.errorMsg = 'Please type a name.'; return; }
    await this._finalize();
  }

  /** "I teach or tutor": no profile is made; the device opens Teach as home (AppShell). */
  async _openTeach() {
    this.isProcessing = true;
    try {
      await ProgressStore.put('meta', { key: 'teach_mode', value: true });
      // A course link accepted on the way here (#/add, consent already
      // given on its page) is added for Teach's picker; no enrolment, as
      // there is no learner profile (08 verify item 4).
      // A failed add only warns: Teach still opens, and the link can be opened again.
      await this._addPendingForTeach();
      window.location.hash = '#/teach';
    } catch (err) {
      this.errorMsg = 'Teach could not open. Please try again.';
    } finally {
      this.isProcessing = false;
    }
  }

  /** Adds the pending #/add course for a teacher. null = none waiting, true = added, false = failed. */
  async _addPendingForTeach() {
    const p = readPendingAdd();
    if (!p || !p.hash.startsWith('#/add?')) return null;
    clearPendingAdd();
    try {
      const q = new URLSearchParams(p.hash.slice(p.hash.indexOf('?') + 1));
      const parsed = parseAddSrc(q.get('src'));
      const { CourseSourceManager } = await import('../../core/CourseSourceManager.js');
      await CourseSourceManager.init();
      const have = new Set((await CourseSourceManager.listSources()).map((r) => r.bundleId));
      if (parsed.file !== 'manifest.json') {
        let bundle = null;
        try { bundle = await CourseSourceManager.previewBundleManifest(`${parsed.base}bundle-manifest.json`); } catch { bundle = null; }
        const fresh = (bundle?.entries || []).filter((e) => !e.error && !have.has(e.bundleId));
        if (bundle && fresh.length) { await CourseSourceManager.commitBundleManifest(bundle.manifestUrl, bundle.manifest, fresh); return true; }
        if (bundle) return true;
      }
      if (parsed.file === 'bundle-manifest.json') return false;
      const url = `${parsed.base}manifest.json`;
      const one = await CourseSourceManager.previewManifest(url);
      if (one.error) return false;
      if (!have.has(one.bundleId)) await CourseSourceManager.addSource(url);
      return true;
    } catch (e) {
      console.warn('[onboarding] teach: pending course not added', e);
      return false;
    }
  }

  async _finalize() {
    this.isProcessing = true;
    try {
      // AuthService.getCurrentUser() auto-creates and persists a real,
      // unnamed profile (`autoCreated: true`) the moment this device's very
      // first content interaction happens, including via a direct-content
      // route that bypasses onboarding. If this device already has one,
      // upgrade it in place with the real name/grade/avatar rather than
      // minting a second, disconnected profileId; otherwise any progress
      // written under the auto-created id would be orphaned.
      // The upgrade itself is AuthService.upgradeProfile (shared with the
      // name step, D49).
      await AuthService.upgradeProfile({
        name: this.studentName.trim(),
        grade: this.learner === 'school' ? parseInt(this.studentGrade, 10) : null,
        look: this._learnerSpec().look,
        learner: this.learner,
      });
      // The look's signature celebrates the new learner (Quill: a jump and
      // confetti) before the app reloads into home.
      await this.renderRoot.querySelector('app-signature')?.companion?.celebrate?.();
      // A shared course link waiting for this profile goes back to its own
      // page, which then adds the course without asking again.
      // replaceState, not location.hash: a hash change starts importing home,
      // and the reload aborts that import (Firefox reports a page error).
      // Asked on the way to the parent area (#/parent, D49): go on there.
      history.replaceState(null, '', readPendingAdd()?.hash || (this._toParent ? '#/parent' : '#/'));
      window.location.reload();
    } catch (err) {
      console.error(err);
      this.errorMsg = 'The profile could not be saved. Please try again.';
      this.isProcessing = false;
    }
  }

  /* ----------------------------------------------------------------
   * "I already use CoAuthor on another device" (Q-133, D68). The pairing,
   * transfer and merge are in core/sync/PeerSync.js (joinForSetup,
   * adoptForSetup, cancelSetup); this view only shows the steps and passes
   * taps on. Nothing is saved to the profiles until the other device's
   * rows have arrived, so leaving at any step leaves no half-made profile.
   * ---------------------------------------------------------------- */

  async _peer() {
    const { SyncManager } = await import('../../core/SyncManager.js');
    return SyncManager.peer();
  }

  /** "I'm a parent": the same pairing steps, ending in a console (no learner here). */
  _openParent() {
    this._console = true;
    this._openLink();
  }

  async _openLink(code = '') {
    this.mode = 'link';
    this._linkErr = '';
    this._codeHelp = '';
    this._picked = [];
    this._autoPicked = false;
    this._autoFor = null;
    try {
      // The code box and scan stay disabled until this has loaded.
      this._keys ||= await import('../../core/sync/syncKeys.js');
      this.requestUpdate();
    } catch (e) {
      this._linkErr = tr('onboarding.link.load_failed', 'This part of the app could not load. Check the internet connection and try again.');
      return;
    }
    const chars = code ? this._keys.codeChars(code).chars : '';
    this._code = this._keys.formatCodeInput(chars);
    if (chars.length === this._keys.CODE_LENGTH) this._join();
  }

  /**
   * The sync door opens this view at #/start?link=1. Once the learner leaves the
   * link step, the address must not reopen it on a reload. replaceState, not
   * location.hash: no hashchange, no new history entry (Back still leaves).
   */
  _dropLinkHash() {
    const [path, query = ''] = window.location.hash.split('?');
    if (path !== '#/start' || !query) return;
    const q = new URLSearchParams(query);
    if (!q.has('link')) return;
    q.delete('link');
    const rest = q.toString();
    try { history.replaceState(history.state, '', path + (rest ? '?' + rest : '')); } catch { /* sandboxed frame */ }
  }

  /** The link step's top Back: leave onboarding for home (the first screen, or the shelf). */
  async _backHome() {
    this._scan?.stop();
    this._scanning = false;
    try {
      const { SyncManager } = await import('../../core/SyncManager.js');
      if (SyncManager.peerLoaded) await (await SyncManager.peer()).cancelSetup();
    } catch (e) { console.warn('[onboarding] cancel setup', e); }
    window.location.hash = '#/';
  }

  async _leaveLink() {
    this._scan?.stop();
    this._scanning = false;
    this.mode = 'form';
    this._console = false;
    this._linkErr = '';
    this._ps = null;
    this._dropLinkHash();
    // Back on the normal path: the look follows the learner type again.
    LookManager.setProfile({ look: this._learnerSpec().look });
    try {
      const { SyncManager } = await import('../../core/SyncManager.js');
      if (SyncManager.peerLoaded) await (await SyncManager.peer()).cancelSetup();
    } catch (e) { console.warn('[onboarding] cancel setup', e); }
  }

  _onCodeInput(e) {
    const K = this._keys;
    const el = e.target;
    const { chars, dropped } = K.codeChars(el.value);
    const text = K.formatCodeInput(chars);
    this._code = text;
    if (el.value !== text) el.value = text;
    this._codeHelp = dropped ? tr('onboarding.link.code_bad_char', 'A code never has I, L, O, 0 or 1. Check that letter on the other device.') : '';
    this._linkErr = '';
    if (chars.length === K.CODE_LENGTH && this._autoFor !== chars) {
      this._autoFor = chars;
      this._join();
    }
  }

  async _join() {
    if (this._linkBusy) return;
    this._linkBusy = true;
    this._linkErr = '';
    try {
      const p = await this._peer();
      await p.joinForSetup(this._code, { console: this._console });
      this._ps = p.state;
    } catch (e) {
      this._linkErr = e.message;
    } finally {
      this._linkBusy = false;
    }
  }

  async _startScan() {
    this._linkErr = '';
    this._scanning = true;
    await this.updateComplete;
    try {
      const { startScan } = await import('../../core/sync/qrScan.js');
      this._scan = await startScan(this.renderRoot.querySelector('video'), (text) => {
        this._scanning = false;
        this._code = this._keys.formatCodeInput(this._keys.codeChars(text).chars);
        this._join();
      });
    } catch (e) {
      this._scanning = false;
      this._linkErr = e.message;
    }
  }

  _stopScan() { this._scan?.stop(); this._scanning = false; }

  /** One learner on the other device: chosen already (still needs a tap).
   *  A parent follows every child there, so all are ticked. */
  _autoPick() {
    const list = this._ps?.setup?.profiles;
    if (!list?.length || this._autoPicked) return;
    if (this._console) { this._autoPicked = true; this._picked = list.map((p) => p.profileId); return; }
    if (list.length === 1) { this._autoPicked = true; this._pick(list[0]); }
  }

  _pick(p) {
    const on = this._picked.includes(p.profileId);
    this._picked = on ? this._picked.filter((id) => id !== p.profileId) : [...this._picked, p.profileId];
    if (this._console) return; // a parent's device keeps its own look
    // Preview the look of the first learner picked (Quill or plain).
    const first = this._ps?.setup?.profiles?.find((x) => x.profileId === this._picked[0]);
    LookManager.setProfile({ look: first?.look || (first?.learner === 'adult' ? 'plain' : 'quill') });
  }

  async _bring() {
    if (!this._picked.length || this._linkBusy) return;
    this._linkBusy = true;
    this._linkErr = '';
    try {
      const p = await this._peer();
      const localIds = await p.adoptForSetup(this._picked);
      this.isProcessing = true;
      if (this._console) {
        // Role, onboarding and the first child were written with the merge.
        history.replaceState(null, '', '#/parent');
        window.location.reload();
        return;
      }
      await ProgressStore.put('meta', { key: 'active_profile', value: localIds[0] });
      await ProgressStore.put('meta', { key: 'onboarding_complete', value: true });
      await this.renderRoot.querySelector('app-signature')?.companion?.celebrate?.();
      history.replaceState(null, '', readPendingAdd()?.hash || '#/'); // see _finalize
      window.location.reload();
    } catch (e) {
      this._linkErr = e.message;
      this._linkBusy = false;
    }
  }

  _linkStep() {
    const su = this._ps?.setup;
    if (!su) return 'enter';
    if (su.adopted) return 'done';
    if (su.bringing || this._linkBusy && this._picked.length && su.profiles) return 'bringing';
    if (!su.paired) return this._ps.phase === 'join-failed' ? 'join-failed' : 'joining';
    if (su.profiles === null) return this._ps.phase === 'failed' ? 'lost' : 'connecting';
    if (!su.profiles.length) return 'empty';
    return 'pick';
  }

  _learnerLine(p) {
    if (p.learner === 'adult') return tr('onboarding.link.learner_adult', 'College or adult');
    if (p.grade != null && p.grade !== '') return tr('onboarding.link.learner_class', 'Class {grade}', { grade: p.grade });
    return '';
  }

  _waitView(text, sub) {
    return html`
      <div class="wait" role="status">
        <quill-loader size="56"></quill-loader>
        <p class="wait-main">${text}</p>
        ${sub ? html`<p class="wait-sub">${sub}</p>` : ''}
      </div>`;
  }

  _enterView() {
    let camera = false;
    try { camera = !!(globalThis.isSecureContext && navigator.mediaDevices?.getUserMedia); } catch { camera = false; }
    const K = this._keys;
    const full = K ? K.codeChars(this._code).chars.length === K.CODE_LENGTH : false;
    return html`
      <ol class="steps">
        <li>${this._console
          ? tr('onboarding.parent.step1', 'On your child\'s device, open CoAuthor and go to Parent area, then Settings, then Backup and restore.')
          : tr('onboarding.link.step1', 'On the device you already use, open CoAuthor and go to Parent area (or Progress and settings), then Settings, then Backup and restore.')}</li>
        <li>${tr('onboarding.link.step2', 'Under "Sync with another device", tap Show a code.')}</li>
        <li>${camera
          ? tr('onboarding.link.step3_camera', 'Type that code here, or scan its QR with this device.')
          : tr('onboarding.link.step3', 'Type that code here. Or point this device\'s camera app at its QR: that opens this page with the code filled in.')}</li>
      </ol>
      <div class="field">
        <label for="code">${tr('onboarding.link.code_label', 'Code from the other device')}</label>
        <input id="code" class="code-in" type="text" inputmode="text" autocomplete="off" autocorrect="off" autocapitalize="characters"
          spellcheck="false" enterkeyhint="go" placeholder="ABCD-EFGH-JKMN" aria-describedby="code-help" .value=${this._code} ?disabled=${!K}
          @input=${this._onCodeInput} @keydown=${(e) => { if (e.key === 'Enter' && full) this._join(); }}>
        <p id="code-help" class="hint" aria-live="polite">${this._codeHelp || tr('onboarding.link.code_help', '12 letters and numbers. The dashes appear by themselves.')}</p>
      </div>
      ${this._scanning ? html`<video aria-label=${tr('onboarding.link.camera', 'Camera view')}></video>` : ''}
      ${this._linkErr ? html`<p class="error" role="alert">${this._linkErr}</p>` : ''}
      <button class="btn-3d btn-lg go" type="button" ?disabled=${!full || this._linkBusy} @click=${this._join}>
        ${tr('onboarding.link.connect', 'Connect')}
      </button>
      ${camera ? html`<button class="btn-3d alt" type="button" ?disabled=${!K} @click=${this._scanning ? this._stopScan : this._startScan}>
        ${this._scanning ? tr('onboarding.link.scan_stop', 'Stop the camera') : tr('onboarding.link.scan', 'Scan the QR instead')}
      </button>` : ''}
      <p class="note">${tr('onboarding.link.online', 'Both devices need the internet, with CoAuthor open, until this finishes.')}</p>`;
  }

  _pickView(su) {
    const many = su.profiles.length > 1;
    const initial = (n) => (String(n || '?').trim()[0] || '?').toUpperCase();
    return html`
      <div class="people" role="group" aria-label=${tr('onboarding.link.pick_label', 'Learners on the other device')}>
        ${su.profiles.map((p) => {
          const on = this._picked.includes(p.profileId);
          return html`
            <button type="button" class="person" aria-pressed=${on ? 'true' : 'false'} ?disabled=${this._linkBusy} @click=${() => this._pick(p)}>
              <span class="face" aria-hidden="true">${p.avatar || initial(p.name)}</span>
              <span class="who"><span class="nm">${p.name || tr('onboarding.link.no_name', 'No name')}</span><span class="ln">${this._learnerLine(p)}</span></span>
              <span class="tick" aria-hidden="true">${on ? iconCheck : ''}</span>
            </button>`;
        })}
      </div>
      ${this._console
        ? html`<p class="note">${tr('onboarding.parent.pick_note', 'Untick a child you do not want to follow on this device. Nobody learns on this device: it shows progress and the parent settings.')}</p>`
        : many ? html`<p class="note">${tr('onboarding.link.pick_many', 'Usually one. If this device is shared, pick each learner who will use it.')}</p>` : ''}
      ${this._linkErr ? html`<p class="error" role="alert">${this._linkErr}</p>` : ''}
      <button class="btn-3d btn-lg go" type="button" ?disabled=${!this._picked.length || this._linkBusy} @click=${this._bring}>
        ${this._console
          ? (this._picked.length > 1 ? tr('onboarding.parent.follow_many', 'Follow these children') : tr('onboarding.parent.follow', 'Follow this child'))
          : this._picked.length > 1 ? tr('onboarding.link.bring_many', 'Bring these here') : tr('onboarding.link.bring', 'This is me: continue')}
      </button>`;
  }

  _linkBody() {
    const step = this._linkStep();
    const su = this._ps?.setup;
    const host = su?.hostName || tr('onboarding.link.other_device', 'the other device');
    const retry = html`<button class="btn-3d btn-lg go" type="button" ?disabled=${this._linkBusy} @click=${this._join}>${tr('onboarding.link.try_again', 'Try again')}</button>`;
    switch (step) {
      case 'joining':
        return this._waitView(tr('onboarding.link.joining', 'Looking for the other device...'),
          tr('onboarding.link.joining_sub', 'Keep the code showing there. This can take up to a minute.'));
      case 'join-failed':
        return html`
          <p class="error" role="alert">${tr('onboarding.link.join_failed', 'The other device was not found.')}</p>
          <p class="note">${tr('onboarding.link.join_failed_sub', 'Check that it still shows the code (a code works for 10 minutes) and that both devices are online. Still listening...')}</p>
          ${retry}
          <button class="btn-3d alt" type="button" @click=${async () => { await this._leaveLink(); this._openLink(); }}>${tr('onboarding.link.new_code', 'Type a different code')}</button>`;
      case 'connecting':
        // A failed continue (the other device left) lands here: show why,
        // with no spinner, and keep listening (it comes back to the names).
        if (this._linkErr) {
          return html`
            <p class="error" role="alert">${this._linkErr}</p>
            <p class="note">${tr('onboarding.link.lost_sub', 'Open CoAuthor there and keep it open. This page keeps trying.')}</p>`;
        }
        return this._waitView(tr('onboarding.link.connecting', 'Connected to {device}. Getting the names...', { device: host }));
      case 'lost':
        return html`
          <p class="error" role="alert">${tr('onboarding.link.lost', 'Lost the connection to {device}.', { device: host })}</p>
          <p class="note">${tr('onboarding.link.lost_sub', 'Open CoAuthor there and keep it open. This page keeps trying.')}</p>`;
      case 'empty':
        if (this._console) {
          return html`
            <p class="sub">${tr('onboarding.parent.empty', '{device} has no learner profile yet. Make your child\'s profile there first, then come back.', { device: host })}</p>
            <button class="btn-3d btn-lg go" type="button" @click=${this._leaveLink}>${tr('onboarding.parent.back_start', 'Back to the start')}</button>`;
        }
        return html`
          <p class="sub">${tr('onboarding.link.empty', '{device} has no learner profile yet, so there is nothing to bring here. Make a new profile on this device instead.', { device: host })}</p>
          <button class="btn-3d btn-lg go" type="button" @click=${this._leaveLink}>${tr('onboarding.link.make_new', 'Make a new profile')}</button>`;
      case 'pick':
        return this._pickView(su);
      case 'bringing':
        if (this._console) {
          return this._waitView(tr('onboarding.parent.bringing', 'Bringing their progress and courses...'),
            tr('onboarding.link.bringing_sub', 'Keep both devices open.'));
        }
        return this._waitView(tr('onboarding.link.bringing', 'Bringing your progress and courses...'),
          tr('onboarding.link.bringing_sub', 'Keep both devices open.'));
      case 'done':
        return this._waitView(this._console ? tr('onboarding.parent.done', 'All here. Opening the parent area...') : tr('onboarding.link.done', 'All here. Opening CoAuthor...'));
      default:
        return this._enterView();
    }
  }

  _linkCard() {
    const step = this._linkStep();
    const su = this._ps?.setup;
    const host = su?.hostName || tr('onboarding.link.other_device', 'the other device');
    const titles = this._console ? {
      pick: [tr('onboarding.parent.pick_title', 'Which children do you follow?'), tr('onboarding.parent.pick_sub', 'Learners on {device}. Their progress and courses show on this device, and stay up to date when both are open.', { device: host })],
    } : {
      pick: [tr('onboarding.link.pick_title', 'Who are you?'), tr('onboarding.link.pick_sub', 'Learners on {device}. Your name, class, look, courses and progress come with you.', { device: host })],
    };
    const [title, sub] = titles[step] || (this._console
      ? [tr('onboarding.parent.title', 'Follow your children here'),
        tr('onboarding.parent.sub', 'Pair this device with your child\'s device. You see their progress here without taking their device.')]
      : [tr('onboarding.link.title', 'Use your profile from another device'),
        tr('onboarding.link.sub', 'Your name, class, courses and progress come from the device you already use. Nothing to type again.')]);
    return html`
      <div class="card">
        <div class="topline">
          <span class="kicker">${this._console ? tr('onboarding.parent.kicker', 'Parent device') : tr('onboarding.link.kicker', 'Another device')}</span>
          ${step === 'bringing' || step === 'done' ? '' : html`<button type="button" class="top-back" @click=${this._backHome}
            aria-label=${this.hasShelf ? tr('onboarding.back_shelf', 'Back to my shelf') : tr('onboarding.link.back_start', 'Back to the first screen')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"></path></svg>${tr('onboarding.link.back_short', 'Back')}</button>`}
        </div>
        <h1>${title}</h1>
        ${step === 'empty' ? '' : html`<p class="sub">${sub}</p>`}
        ${this._linkBody()}
        ${step === 'bringing' || step === 'done' ? '' : html`<button type="button" class="back linkish" @click=${this._leaveLink}>
          ${this._console ? tr('onboarding.parent.back', 'Back') : tr('onboarding.link.back', 'Back: make a new profile instead')}</button>`}
      </div>`;
  }

  render() {
    if (this.mode === 'link') {
      return html`<div class="screen"><div class="stack"><app-signature></app-signature>${this._linkCard()}</div></div>`;
    }
    return html`
      <div class="screen"><div class="stack">
        <app-signature></app-signature>
        <form class="card" @submit=${this._handleSetup}>
          <span class="kicker">Last step</span>
          <h1>${this.learner === 'teach' ? 'Teach a class' : 'Who is learning?'}</h1>
          <p class="sub">${this.learner === 'teach' ? 'Make homework from the courses on this phone and send it as a link. Class lists stay on this phone only.' : 'Make a profile for this device. Your name and progress stay here, on this device only.'}</p>

          ${this.learner === 'teach' ? '' : html`<div class="field">
            <label for="name">Name</label>
            <input id="name" type="text" autocomplete="given-name" .value=${this.studentName}
              @input=${(e) => { this.studentName = e.target.value; }} placeholder="First name">
          </div>`}
          <div class="field" role="group" aria-labelledby="learner-l">
            <span class="lbl" id="learner-l">${this.learner === 'teach' ? 'This phone is for' : 'Learner'}</span>
            <div class="chips">
              ${LEARNERS.map((l) => html`<button type="button" class="chip" aria-pressed=${this.learner === l.id ? 'true' : 'false'}
                @click=${() => this._setLearner(l.id)}>${l.label}</button>`)}
            </div>
          </div>
          ${this.learner === 'school' ? html`
            <div class="field" role="group" aria-labelledby="grade-l">
              <span class="lbl" id="grade-l">Class</span>
              <div class="chips">
                ${GRADES.map((g) => html`<button type="button" class="chip" aria-pressed=${this.studentGrade === g ? 'true' : 'false'}
                  @click=${() => { this.studentGrade = g; }}>${g}</button>`)}
              </div>
            </div>
          ` : ''}

          ${this.learner === 'teach' ? html`<p class="note teach-note">No learner profile is needed. Teach opens next: pick questions from a course, then send your class one link. A child's profile can be added later on this phone too.</p>` : ''}
          ${this.errorMsg ? html`<p class="error" role="alert">${this.errorMsg}</p>` : ''}
          <button class="btn-3d btn-lg go" type="submit" ?disabled=${this.isProcessing || (this.learner !== 'teach' && !this.studentName.trim())}>
            ${this.isProcessing ? 'Setting up...' : this.learner === 'teach' ? 'Open Teach' : 'Start learning'}
          </button>
          <div class="or" aria-hidden="true"><span>${tr('onboarding.or', 'or')}</span></div>
          <button class="btn-3d alt" type="button" ?disabled=${this.isProcessing} @click=${() => this._openLink()}>
            ${tr('onboarding.link.open', 'I already use CoAuthor on another device')}
          </button>
          <button class="btn-3d alt" type="button" ?disabled=${this.isProcessing} @click=${() => this._openParent()}>
            ${tr('onboarding.parent.open', "I'm a parent: follow my children's progress on this device")}
          </button>
          ${this.hasShelf
            ? html`<a class="back" href="#/">${tr('onboarding.back_shelf', 'Back to my shelf')}</a>`
            : html`<a class="back" href="#/welcome">Back to the welcome page</a>`}
        </form>
      </div></div>
    `;
  }
}

customElements.define('onboarding-flow', OnboardingFlow);
