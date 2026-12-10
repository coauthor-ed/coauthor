import '../components/SandboxFrame.js';
import { LitElement, html, css } from 'lit';
import { appUrl } from '../../core/basePath.js';
import { ThemeManager } from '../../core/ThemeManager.js';
import { isOpaqueOrigin } from '../../core/runtimeEnv.js';
import { LookMixin } from '../../core/mixins/LookMixin.js';
import { btn3dStyles } from '../sharedStyles.js';
import {
  MAX_FILES,
  MAX_TOTAL_BYTES,
  unzipBytes,
  base64ToBytes,
  bytesToBase64,
  extractCourseBundle,
  sanitizeRelPath,
} from '../../core/zipReader.js';
import {
  resolveExpectedPreviewSource,
  evaluatePreviewMessage,
  loadReviewNotes,
  saveReviewNotes,
  formatNotesForAI,
  buildReviewNotesJson,
} from '../../core/reviewBridge.js';

/**
 * <review-view>: route #/review[?embed=1 | ?opener=1]
 *
 * Zero-install interactive preview & review screen for draft CoAuthor courses
 * built on remote cloud computers (Gemini Tasks Canvas side panel, ChatGPT,
 * Claude) or dropped as a local .zip / folder.
 *
 * Security posture:
 * - Never auto-mounts or executes simulation JS received via cross-origin or
 *   opaque-origin postMessage (iframe embed or ?opener=1) without an explicit
 *   user click ("Start Preview") inside this origin. Only a same-origin opener
 *   pop-out (event.source === window.opener && event.origin === location.origin)
 *   auto-starts after prior in-origin user consent.
 * - Ignores postMessage bundles from any window other than the expected parent
 *   or opener window.
 * - Mounts files into an in-memory VFS inside an opaque-origin
 *   `<sandbox-frame>` (`sandbox="allow-scripts"`, `origin === 'null'`) so
 *   untrusted bundle JS can never access parent IndexedDB, localStorage,
 *   CacheStorage, Service Worker, or DOM.
 */

const CATEGORIES = ['General', 'Prose / Density', 'Visual / Simulation', 'Pedagogy / Mystery', 'Science / Fact', 'Bug'];

export class ReviewView extends LookMixin(LitElement) {
  static properties = {
    embed: { type: Boolean },
    opener: { type: Boolean },
    _stage: { state: true },      // 'idle' | 'confirm' | 'mounting' | 'ready' | 'error'
    _error: { state: true },
    _canPopout: { state: true },
    _pending: { state: true },    // { bundle, senderOrigin, zipBytes, sourceLabel }
    _bundle: { state: true },     // mounted parsed bundle
    _bundleKey: { state: true },
    _vfsEntries: { state: true },
    _allowedRefs: { state: true },
    _activeKind: { state: true }, // 'lesson' | 'test'
    _activeRef: { state: true },
    _slideIndex: { state: true },
    _beatIndex: { state: true },
    _phoneWidth: { state: true },
    _theme: { state: true },
    _lessonMode: { state: true },
    _lessonModeSwitchable: { state: true },
    _notes: { state: true },
    _composerOpen: { state: true },
    _drawerOpen: { state: true },
    _noteText: { state: true },
    _noteCategory: { state: true },
    _dragOver: { state: true },
    _toast: { state: true },
    _copiedCount: { state: true },
  };

  static styles = [btn3dStyles, css`
    :host {
      display: flex;
      flex-direction: column;
      min-height: 100vh;
      min-height: 100dvh;
      background: var(--bg-base);
      color: var(--text-main);
      font-family: var(--font-family);
    }
    *, *::before, *::after { box-sizing: border-box; }

    /* ---------- Top review toolbar (when playing) ---------- */
    .bar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      background: var(--bg-surface);
      border-bottom: var(--rule-w-fixed, 1px) solid var(--border-color);
      box-shadow: var(--shadow-sm, none);
    }
    .bar-title {
      font-family: var(--font-heading);
      font-weight: var(--fw-heavy, 700);
      font-size: 0.95rem;
      margin-right: 4px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 220px;
    }
    .bar select {
      min-height: 36px;
      max-width: 240px;
      padding: 4px 10px;
      border-radius: var(--radius-md, 10px);
      border: var(--rule-w-fixed, 1px) solid var(--border-color);
      background: var(--bg-panel, var(--bg-base));
      color: var(--text-main);
      font: inherit;
      font-size: 0.86rem;
      font-weight: 600;
    }
    .bar .spacer { flex: 1; min-width: 8px; }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-height: 36px;
      padding: 0 11px;
      border-radius: var(--radius-md, 10px);
      border: var(--rule-w-fixed, 1px) solid var(--border-color);
      background: var(--bg-panel, var(--bg-base));
      color: var(--text-main);
      font: inherit;
      font-size: 0.84rem;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }
    .chip:hover { border-color: var(--primary-color); color: var(--primary-text); }
    .chip.primary {
      background: var(--primary-color);
      border-color: var(--primary-color);
      color: var(--text-on-primary, var(--bg-base));
    }
    .chip.active {
      background: var(--info-bg);
      border-color: var(--primary-color);
      color: var(--info-text);
    }
    .badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 20px;
      height: 20px;
      padding: 0 6px;
      border-radius: var(--radius-pill, 999px);
      background: var(--primary-color);
      color: var(--text-on-primary, var(--bg-base));
      font-size: 0.74rem;
      font-weight: 800;
    }
    .loc-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 5px 12px;
      background: var(--bg-panel, var(--bg-surface));
      border-bottom: var(--rule-w-fixed, 1px) solid var(--border-color);
      font-size: 0.8rem;
      color: var(--text-muted);
    }
    .loc-strip code {
      font-size: 0.78rem;
      background: var(--bg-base);
      padding: 1px 6px;
      border-radius: 6px;
      border: 1px solid var(--border-color);
      color: var(--text-main);
    }

    /* ---------- Preview stage ---------- */
    .stage-wrap {
      flex: 1;
      display: flex;
      justify-content: center;
      background: var(--bg-base);
      min-height: 0;
    }
    .stage-wrap.phone {
      padding: 12px;
      background: var(--bg-panel-2, var(--bg-panel));
    }
    sandbox-frame.runtime {
      width: 100%;
      height: calc(100dvh - 86px);
      min-height: 500px;
      border: 0;
      background: var(--bg-base);
      display: block;
    }
    .stage-wrap.phone sandbox-frame.runtime {
      width: 390px;
      max-width: 100%;
      height: calc(100dvh - 110px);
      border-radius: var(--radius-xl, 18px);
      border: 2px solid var(--border-color);
      box-shadow: var(--shadow-lg, none);
      overflow: hidden;
    }

    /* ---------- Landing / Confirm / Error cards ---------- */
    .center-page {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
    }
    .card {
      width: 100%;
      max-width: 560px;
      background: var(--bg-surface);
      border: var(--rule-w-fixed, 1px) solid var(--border-color);
      border-radius: var(--radius-xl, 18px);
      box-shadow: var(--shadow-lg, none);
      padding: 24px;
    }
    .kicker {
      margin: 0 0 6px;
      font-size: 0.78rem;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--primary-text);
    }
    .card h1 {
      margin: 0 0 10px;
      font-family: var(--font-heading);
      font-size: clamp(1.25rem, 3.8vw, 1.65rem);
      line-height: 1.2;
    }
    .card p {
      margin: 0 0 14px;
      color: var(--text-muted);
      line-height: 1.5;
    }
    .stats {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 0 0 16px;
    }
    .stat-pill {
      padding: 4px 10px;
      border-radius: var(--radius-pill, 999px);
      background: var(--info-bg);
      color: var(--info-text);
      font-size: 0.82rem;
      font-weight: 700;
    }
    .trust-box {
      padding: 12px 14px;
      border-radius: var(--radius-md, 10px);
      background: var(--bg-panel, var(--bg-base));
      border: 1px solid var(--border-color);
      font-size: 0.85rem;
      color: var(--text-muted);
      margin-bottom: 18px;
      line-height: 1.45;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .dropzone {
      border: 2px dashed var(--border-color);
      border-radius: var(--radius-lg, 14px);
      padding: 28px 18px;
      text-align: center;
      background: var(--bg-panel, var(--bg-base));
      transition: border-color 140ms ease, background-color 140ms ease;
      margin-bottom: 14px;
    }
    .dropzone.over {
      border-color: var(--primary-color);
      background: var(--info-bg);
    }
    .dropzone strong { display: block; font-size: 1rem; margin-bottom: 6px; }
    .dropzone span { display: block; font-size: 0.86rem; color: var(--text-muted); margin-bottom: 14px; }
    .err-box {
      padding: 12px 14px;
      border-radius: var(--radius-md, 10px);
      background: var(--danger-bg);
      color: var(--danger-text);
      font-size: 0.88rem;
      margin-bottom: 16px;
    }

    /* ---------- Note composer & Notes drawer ---------- */
    .overlay {
      position: fixed;
      inset: 0;
      z-index: 40;
      background: color-mix(in srgb, var(--bg-base) 55%, transparent);
      display: flex;
      justify-content: flex-end;
      align-items: stretch;
    }
    .overlay.center {
      justify-content: center;
      align-items: center;
      padding: 16px;
    }
    .modal {
      width: 100%;
      max-width: 480px;
      background: var(--bg-surface);
      border: 1px solid var(--border-color);
      border-radius: var(--radius-xl, 18px);
      box-shadow: var(--shadow-lg, none);
      padding: 20px;
    }
    .drawer {
      width: 100%;
      max-width: 440px;
      background: var(--bg-surface);
      border-left: 1px solid var(--border-color);
      display: flex;
      flex-direction: column;
      max-height: 100dvh;
    }
    .drawer-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 14px 16px;
      border-bottom: 1px solid var(--border-color);
    }
    .drawer-head h2, .modal h2 {
      margin: 0;
      font-family: var(--font-heading);
      font-size: 1.08rem;
    }
    .drawer-body {
      flex: 1;
      overflow-y: auto;
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .drawer-foot {
      padding: 12px 16px;
      border-top: 1px solid var(--border-color);
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .note-card {
      padding: 11px 12px;
      border-radius: var(--radius-md, 10px);
      background: var(--bg-panel, var(--bg-base));
      border: 1px solid var(--border-color);
    }
    .note-card.resolved { opacity: 0.58; }
    .note-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      font-size: 0.78rem;
      color: var(--text-muted);
      margin-bottom: 6px;
    }
    .note-body { margin: 0 0 8px; font-size: 0.9rem; white-space: pre-wrap; }
    .note-files { font-size: 0.75rem; color: var(--text-muted); margin-bottom: 8px; word-break: break-all; }
    .note-actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .note-actions button {
      border: 1px solid var(--border-color);
      background: var(--bg-surface);
      color: var(--text-main);
      border-radius: 8px;
      padding: 4px 9px;
      font: inherit;
      font-size: 0.78rem;
      font-weight: 600;
      cursor: pointer;
    }
    textarea.note-input {
      width: 100%;
      min-height: 110px;
      padding: 10px 12px;
      border-radius: var(--radius-md, 10px);
      border: 1px solid var(--border-color);
      background: var(--bg-base);
      color: var(--text-main);
      font: inherit;
      font-size: 0.92rem;
      resize: vertical;
      margin: 10px 0 12px;
    }
    .cat-row {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 8px 0 4px;
    }
    .cat-btn {
      padding: 4px 10px;
      border-radius: var(--radius-pill, 999px);
      border: 1px solid var(--border-color);
      background: var(--bg-base);
      color: var(--text-muted);
      font: inherit;
      font-size: 0.78rem;
      font-weight: 700;
      cursor: pointer;
    }
    .cat-btn.sel {
      background: var(--info-bg);
      border-color: var(--primary-color);
      color: var(--info-text);
    }
    .toast {
      position: fixed;
      bottom: 18px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 60;
      padding: 10px 16px;
      border-radius: var(--radius-pill, 999px);
      background: var(--success-bg);
      color: var(--success-text);
      border: 1px solid var(--border-color);
      font-size: 0.88rem;
      font-weight: 700;
      box-shadow: var(--shadow-lg, none);
    }
    .copied-banner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 12px;
      background: var(--success-bg);
      color: var(--success-text);
      border-bottom: 1px solid var(--border-color);
      font-size: 0.84rem;
      font-weight: 700;
    }
    .copied-banner .actions { gap: 8px; }
    .copied-banner button {
      border: 1px solid currentColor;
      background: transparent;
      color: inherit;
      border-radius: 8px;
      padding: 4px 10px;
      font: inherit;
      font-size: 0.8rem;
      font-weight: 700;
      cursor: pointer;
    }
    .sr-input { display: none; }
  `];

  constructor() {
    super();
    this.embed = false;
    this.opener = false;
    this._stage = 'idle';
    this._error = '';
    this._canPopout = false;
    this._pending = null;
    this._bundle = null;
    this._bundleKey = '';
    this._vfsEntries = null;
    this._allowedRefs = null;
    this._activeKind = 'lesson';
    this._activeRef = '';
    this._slideIndex = 0;
    this._beatIndex = 0;
    this._phoneWidth = false;
    this._theme = ThemeManager.getTheme() || 'dark';
    this._lessonMode = 'classic';
    this._lessonModeSwitchable = false;
    this._notes = [];
    this._composerOpen = false;
    this._drawerOpen = false;
    this._noteText = '';
    this._noteCategory = 'General';
    this._dragOver = false;
    this._toast = '';
    this._copiedCount = 0;
    this._onMessage = (e) => this._handleMessage(e);
    this._expectedSource = null;
    this._fromOpener = false;
    this._toastTimer = null;
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('message', this._onMessage);
    this._theme = ThemeManager.getTheme() || 'dark';

    const srcInfo = resolveExpectedPreviewSource({
      embed: this.embed,
      opener: this.opener,
      selfWin: window.self,
      topWin: window.top,
      parentWin: window.parent,
      openerWin: window.opener,
    });
    this._canPopout = srcInfo.canPopout;
    this._fromOpener = srcInfo.fromOpener;
    this._expectedSource = srcInfo.expectedSource;

    if (this._expectedSource) {
      try { this._expectedSource.postMessage({ type: 'coauthor:review-ready' }, '*'); } catch { /* ignore */ }
    }
  }

  disconnectedCallback() {
    window.removeEventListener('message', this._onMessage);
    if (this._toastTimer) clearTimeout(this._toastTimer);
    super.disconnectedCallback();
  }

  _flash(msg) {
    this._toast = msg;
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => { this._toast = ''; }, 2600);
  }

  // ---------- Inbound sources: postMessage, ZIP drop, folder pick ----------

  async _handleMessage(event) {
    const data = event.data;
    if (!data || data.type !== 'coauthor:preview-bundle') return;
    const gate = evaluatePreviewMessage({
      eventSource: event.source,
      eventOrigin: event.origin,
      expectedSource: this._expectedSource,
      fromOpener: this._fromOpener,
      appOrigin: window.location.origin,
    });
    if (!gate.accepted) return;

    try {
      let entries;
      let zipBytes = null;
      if (data.zipBuffer instanceof ArrayBuffer || ArrayBuffer.isView(data.zipBuffer)) {
        zipBytes = data.zipBuffer instanceof Uint8Array
          ? data.zipBuffer
          : new Uint8Array(data.zipBuffer.buffer || data.zipBuffer, data.zipBuffer.byteOffset || 0, data.zipBuffer.byteLength);
        entries = await unzipBytes(zipBytes);
      } else if (typeof data.zipBase64 === 'string' && data.zipBase64.trim()) {
        if (data.zipBase64.length > MAX_TOTAL_BYTES * 2) {
          throw new Error('Preview archive exceeds the 150 MB preview limit.');
        }
        zipBytes = base64ToBytes(data.zipBase64);
        entries = await unzipBytes(zipBytes);
      } else if (data.files && typeof data.files === 'object') {
        const te = new TextEncoder();
        const pairs = Object.entries(data.files);
        if (pairs.length > MAX_FILES) {
          throw new Error(`Preview bundle has too many files (${pairs.length}, max ${MAX_FILES}).`);
        }
        entries = [];
        let totalBytes = 0;
        for (const [rawPath, content] of pairs) {
          const clean = sanitizeRelPath(rawPath);
          if (!clean) continue;
          const bytes = content instanceof Uint8Array
            ? content
            : (typeof content === 'string' ? te.encode(content) : null);
          if (bytes) {
            totalBytes += bytes.byteLength;
            if (totalBytes > MAX_TOTAL_BYTES) {
              throw new Error('Preview bundle exceeds the 150 MB preview limit.');
            }
            entries.push({ path: clean, bytes });
          }
        }
      } else {
        return;
      }

      const bundle = extractCourseBundle(entries, { fallbackName: data.meta?.bundleId || data.bundleId });
      // Never display untrusted cross-origin data.meta.source in the trust card;
      // always use the browser-verified label derived from event.origin.
      this._pending = {
        bundle,
        zipBytes,
        senderOrigin: gate.originDisplay,
        sourceLabel: gate.sourceLabel,
        autoStartFromOpener: gate.autoStart,
      };
      this._error = '';
      // Auto-start ONLY for a verified same-origin opener pop-out; every
      // cross-origin or opaque-origin postMessage (iframe or ?opener=1)
      // must stop at the explicit Start Preview confirmation card.
      if (gate.autoStart) {
        await this._startPending();
      } else {
        this._stage = 'confirm';
      }
    } catch (err) {
      this._error = `Could not read preview bundle: ${err.message}`;
      this._stage = 'error';
    }
  }

  async _handleZipFile(file) {
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const zipBytes = new Uint8Array(buf);
      const entries = await unzipBytes(zipBytes);
      const fallbackName = file.name.replace(/\.zip$/i, '');
      const bundle = extractCourseBundle(entries, { fallbackName });
      this._pending = {
        bundle,
        zipBytes,
        senderOrigin: 'local file',
        sourceLabel: file.name,
      };
      this._error = '';
      await this._startPending();
    } catch (err) {
      this._error = `Could not open "${file.name}": ${err.message}`;
      this._stage = 'error';
    }
  }

  async _handleFolderFiles(fileList) {
    const list = Array.from(fileList || []);
    if (!list.length) return;
    try {
      const entries = [];
      for (const f of list) {
        const clean = sanitizeRelPath(f.webkitRelativePath || f.name);
        if (!clean) continue;
        // eslint-disable-next-line no-await-in-loop
        const bytes = new Uint8Array(await f.arrayBuffer());
        entries.push({ path: clean, bytes });
      }
      const bundle = extractCourseBundle(entries, { fallbackName: 'local-folder' });
      this._pending = {
        bundle,
        zipBytes: null,
        senderOrigin: 'local folder',
        sourceLabel: 'Local folder',
      };
      this._error = '';
      await this._startPending();
    } catch (err) {
      this._error = `Could not open folder: ${err.message}`;
      this._stage = 'error';
    }
  }

  _onDrop(e) {
    e.preventDefault();
    this._dragOver = false;
    const files = Array.from(e.dataTransfer?.files || []);
    const zip = files.find((f) => /\.zip$/i.test(f.name)) || files[0];
    if (zip) this._handleZipFile(zip);
  }

  // ---------- Mounting & playback ----------

  get _sandbox() {
    return this.renderRoot?.querySelector('sandbox-frame.runtime') || null;
  }

  async _startPending() {
    if (!this._pending?.bundle) return;
    const { bundle } = this._pending;
    this._stage = 'mounting';
    this._error = '';
    try {
      if (!bundle.lessons.length && !bundle.tests.length) {
        throw new Error('This bundle contains no lessons or tests to preview.');
      }
      this._bundle = bundle;
      this._vfsEntries = [...bundle.files.entries()];
      this._allowedRefs = new Set([
        ...bundle.lessons.map((l) => l.ref),
        ...bundle.tests.map((t) => t.ref),
      ]);
      this._bundleKey = `${bundle.bundleId}:${Date.now()}`;
      this._notes = loadReviewNotes(bundle.originalBundleId);
      this._lessonModeSwitchable = false;

      const initialKind = bundle.lessons.length ? 'lesson' : 'test';
      const initialRef = bundle.lessons.length ? bundle.lessons[0].ref : bundle.tests[0].ref;
      this._activeKind = initialKind;
      this._activeRef = initialRef;
      this._slideIndex = 0;
      this._beatIndex = 0;
      this._stage = 'ready';

      await this.updateComplete;
      await this._sandbox?.updateComplete;
      this._openItem(initialKind, initialRef, 0, 0);
    } catch (err) {
      this._error = err.message || String(err);
      this._stage = 'error';
    }
  }

  _openItem(kind, ref, blockIdx = 0, beatIdx = 0) {
    if (!this._bundle) return;
    this._activeKind = kind;
    this._activeRef = ref;
    this._slideIndex = blockIdx;
    this._beatIndex = beatIdx;
    const les = kind === 'lesson' ? this._bundle.lessons.find((l) => l.ref === ref) : null;
    this._sandbox?.openItem({
      kind,
      bundleId: this._bundle.bundleId,
      ref,
      moduleRef: les?.moduleRef || '',
      blockIndex: blockIdx,
      beatIndex: beatIdx,
      itemIndex: blockIdx,
    });
  }

  _onSelectItem(e) {
    const val = e.target.value;
    if (!val) return;
    const [kind, ...rest] = val.split(':');
    this._openItem(kind, rest.join(':'), 0, 0);
  }

  _onStagePosition(e) {
    const pos = e.detail;
    if (!pos || !this._bundle) return;
    if (pos.ref && this._allowedRefs?.has(pos.ref)) {
      this._activeKind = pos.kind === 'test' ? 'test' : 'lesson';
      this._activeRef = pos.ref;
    }
    if (Number.isInteger(pos.slideIndex) && pos.slideIndex >= 0) {
      this._slideIndex = pos.slideIndex;
    }
    if (Number.isInteger(pos.beatIndex) && pos.beatIndex >= 0) {
      this._beatIndex = pos.beatIndex;
    }
  }

  _onLessonMode(e) {
    const d = e.detail;
    if (!d) return;
    if (d.lessonMode === 'classic' || d.lessonMode === 'story') {
      this._lessonMode = d.lessonMode;
    }
    this._lessonModeSwitchable = Boolean(d.switchable);
  }

  _toggleLessonMode() {
    const next = this._lessonMode === 'story' ? 'classic' : 'story';
    this._lessonMode = next;
    this._sandbox?.setTheme({ theme: this._theme, lessonMode: next });
  }

  _toggleTheme() {
    ThemeManager.toggle();
    this._theme = ThemeManager.getTheme() || 'dark';
    this._sandbox?.setTheme({ theme: this._theme });
  }

  _popOutTab() {
    if (window.parent !== window) {
      try {
        window.parent.postMessage({ type: 'coauthor:open-tab' }, '*');
        return;
      } catch { /* fallback below */ }
    }
    // If opened standalone (Drop-a-ZIP), open a fresh review tab and hand off the ZIP
    if (this._pending?.zipBytes && !isOpaqueOrigin()) {
      const win = window.open(appUrl('#/review?opener=1'), '_blank');
      if (!win) return;
      const b64 = bytesToBase64(this._pending.zipBytes);
      const relay = (ev) => {
        if (
          ev.source === win &&
          ev.origin === window.location.origin &&
          ev.data?.type === 'coauthor:review-ready'
        ) {
          win.postMessage({
            type: 'coauthor:preview-bundle',
            zipBase64: b64,
            meta: { bundleId: this._bundle?.originalBundleId, source: 'CoAuthor Preview' },
          }, window.location.origin);
          clearTimeout(cleanupTimer);
          window.removeEventListener('message', relay);
        }
      };
      const cleanupTimer = setTimeout(() => {
        window.removeEventListener('message', relay);
      }, 30000);
      window.addEventListener('message', relay);
    }
  }

  async _clearAndReset() {
    this._bundle = null;
    this._bundleKey = '';
    this._vfsEntries = null;
    this._allowedRefs = null;
    this._pending = null;
    this._lessonModeSwitchable = false;
    this._stage = 'idle';
  }

  // ---------- Current location + Review Notes ----------

  _currentLesson() {
    if (!this._bundle || this._activeKind !== 'lesson') return null;
    return this._bundle.lessons.find((l) => l.ref === this._activeRef) || null;
  }

  _currentSlide() {
    const les = this._currentLesson();
    if (!les) return null;
    return les.slides[this._slideIndex] || null;
  }

  _openComposer() {
    this._noteText = '';
    this._noteCategory = 'General';
    this._composerOpen = true;
  }

  _saveNote() {
    const text = this._noteText.trim();
    if (!text || !this._bundle) return;
    const les = this._currentLesson();
    const slide = this._currentSlide();
    const note = {
      id: `n${Date.now().toString(36)}`,
      createdAt: new Date().toISOString(),
      resolved: false,
      category: this._noteCategory,
      text,
      lessonCode: les?.code || (this._activeKind === 'test' ? 'Bank/Test' : ''),
      lessonRef: this._activeRef,
      lessonTitle: les?.title || this._activeRef,
      slideIndex: les ? this._slideIndex : null,
      slideCount: les ? les.slides.length : null,
      beat: les ? this._beatIndex : null,
      blockRef: slide?.blockRef || '',
      markdownRef: slide?.markdownRef || '',
      simSrc: slide?.simSrc || '',
    };
    this._notes = [...this._notes, note];
    saveReviewNotes(this._bundle.originalBundleId, this._notes);
    this._noteText = '';
    this._composerOpen = false;
    this._copiedCount = 0;
    this._flash('Note saved for this slide');
  }

  _markAllOpenSent() {
    if (!this._bundle) return;
    this._notes = this._notes.map((n) => ({ ...n, resolved: true }));
    saveReviewNotes(this._bundle.originalBundleId, this._notes);
    this._copiedCount = 0;
    this._flash('Marked notes as sent — ready for next review round');
  }

  _clearResolved() {
    if (!this._bundle) return;
    this._notes = this._notes.filter((n) => !n.resolved);
    saveReviewNotes(this._bundle.originalBundleId, this._notes);
  }

  _toggleResolved(id) {
    this._notes = this._notes.map((n) => (n.id === id ? { ...n, resolved: !n.resolved } : n));
    saveReviewNotes(this._bundle.originalBundleId, this._notes);
  }

  _deleteNote(id) {
    this._notes = this._notes.filter((n) => n.id !== id);
    saveReviewNotes(this._bundle.originalBundleId, this._notes);
  }

  _jumpToNote(note) {
    if (!note.lessonRef) return;
    const kind = this._bundle?.tests.some((t) => t.ref === note.lessonRef) ? 'test' : 'lesson';
    this._openItem(kind, note.lessonRef, note.slideIndex || 0, note.beat || 0);
    this._drawerOpen = false;
  }

  async _copyFeedback() {
    if (!this._bundle) return;
    const text = formatNotesForAI(this._bundle.title, this._bundle.originalBundleId, this._notes);
    if (!text) {
      this._flash('Add at least one open note first');
      return;
    }
    const openCount = this._notes.filter((n) => !n.resolved).length;
    try {
      await navigator.clipboard.writeText(text);
      this._copiedCount = openCount;
      this._flash('Copied feedback — paste into Gemini chat!');
    } catch {
      // Fallback copy via temporary textarea
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      this._copiedCount = openCount;
      this._flash('Copied feedback — paste into Gemini chat!');
    }
  }

  _downloadNotesJson() {
    if (!this._bundle) return;
    const json = buildReviewNotesJson(this._bundle.originalBundleId, this._notes);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'review-notes.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------- Render helpers ----------

  _renderIdle() {
    return html`
      <div class="center-page">
        <section class="card">
          <p class="kicker">CoAuthor Draft Preview</p>
          <h1>Preview &amp; Review a Course</h1>
          <p>
            Drop a course <strong>.zip</strong> (or pick an unzipped course folder) generated by Gemini Tasks, ChatGPT, Claude, or CoAuthor Kit.
            Everything runs privately inside your browser — nothing is uploaded anywhere.
          </p>
          <div
            class="dropzone ${this._dragOver ? 'over' : ''}"
            @dragover=${(e) => { e.preventDefault(); this._dragOver = true; }}
            @dragleave=${() => { this._dragOver = false; }}
            @drop=${(e) => this._onDrop(e)}
          >
            <strong>Drop your course .zip here</strong>
            <span>Runs the real CoAuthor engine with simulations, mini-games, and slide-pinned review notes.</span>
            <div class="actions" style="justify-content:center">
              <button class="btn-3d btn-primary" @click=${() => this.renderRoot.querySelector('#zip-input')?.click()}>Choose .zip file</button>
              <button class="btn-3d btn-secondary" @click=${() => this.renderRoot.querySelector('#dir-input')?.click()}>Choose folder</button>
            </div>
          </div>
          <div class="trust-box">
            <strong>Heads up:</strong> Interactive course simulations execute JavaScript in your browser. Only preview course archives that you generated or trust.
          </div>
          <input id="zip-input" class="sr-input" type="file" accept=".zip,application/zip" @change=${(e) => { this._handleZipFile(e.target.files?.[0]); e.target.value = ''; }}>
          <input id="dir-input" class="sr-input" type="file" webkitdirectory multiple @change=${(e) => { this._handleFolderFiles(e.target.files); e.target.value = ''; }}>
        </section>
      </div>
    `;
  }

  _renderConfirm() {
    const b = this._pending?.bundle;
    if (!b) return this._renderIdle();
    const s = b.stats;
    return html`
      <div class="center-page">
        <section class="card">
          <p class="kicker">${this._pending.sourceLabel}</p>
          <h1>${b.title}</h1>
          <div class="stats">
            <span class="stat-pill">${s.lessonCount} lesson${s.lessonCount === 1 ? '' : 's'}</span>
            <span class="stat-pill">${s.simCount} simulation${s.simCount === 1 ? '' : 's'}</span>
            ${s.testCount ? html`<span class="stat-pill">${s.testCount} practice bank/test</span>` : ''}
            <span class="stat-pill">${s.fileCount} files</span>
          </div>
          <div class="trust-box">
            <div style="margin-bottom:6px"><strong>Sender origin:</strong> <code>${this._pending.senderOrigin}</code></div>
            This draft will play privately in your browser using the real CoAuthor engine (no student progress is saved).
            Simulations run JavaScript locally — only open courses you created or trust.
          </div>
          <div class="actions">
            <button class="btn-3d btn-primary btn-lg" @click=${() => this._startPending()}>Start Preview</button>
            ${this._canPopout ? html`<button class="btn-3d btn-secondary btn-lg" @click=${() => this._popOutTab()}>Open Full Screen</button>` : ''}
          </div>
        </section>
      </div>
    `;
  }

  _renderError() {
    return html`
      <div class="center-page">
        <section class="card">
          <p class="kicker">Preview Unavailable Here</p>
          <h1>Could not start embedded preview</h1>
          <div class="err-box">${this._error}</div>
          <div class="actions">
            ${this._canPopout ? html`<button class="btn-3d btn-primary" @click=${() => this._popOutTab()}>Open Full Screen</button>` : ''}
            <button class="btn-3d btn-secondary" @click=${() => { this._stage = 'idle'; this._error = ''; }}>Drop a .zip instead</button>
          </div>
        </section>
      </div>
    `;
  }

  _renderReady() {
    const b = this._bundle;
    const les = this._currentLesson();
    const slide = this._currentSlide();
    const openCount = this._notes.filter((n) => !n.resolved).length;
    const currentVal = `${this._activeKind}:${this._activeRef}`;

    return html`
      <header class="bar" role="toolbar" aria-label="Course preview controls">
        <span class="bar-title" title=${b.title}>${b.title}</span>
        <select aria-label="Jump to lesson or test" .value=${currentVal} @change=${(e) => this._onSelectItem(e)}>
          ${b.lessons.map((l) => html`<option value=${`lesson:${l.ref}`} ?selected=${currentVal === `lesson:${l.ref}`}>${l.code}: ${l.title}</option>`)}
          ${b.tests.map((t) => html`<option value=${`test:${t.ref}`} ?selected=${currentVal === `test:${t.ref}`}>${t.kind === 'bank' ? 'Bank' : 'Test'}: ${t.title}</option>`)}
        </select>

        <button class="chip primary" @click=${() => this._openComposer()}>+ Note</button>
        <button class="chip ${this._drawerOpen ? 'active' : ''}" @click=${() => { this._drawerOpen = !this._drawerOpen; }}>
          Notes ${openCount ? html`<span class="badge">${openCount}</span>` : ''}
        </button>
        ${openCount ? html`<button class="chip" @click=${() => this._copyFeedback()} title="Copy all open notes formatted for Gemini / AI">Copy for AI</button>` : ''}

        <span class="spacer"></span>

        ${this._activeKind === 'lesson' && this._lessonModeSwitchable ? html`
          <button class="chip ${this._lessonMode === 'story' ? 'active' : ''}" @click=${() => this._toggleLessonMode()} title="Switch Classic / Story lesson mode">
            ${this._lessonMode === 'story' ? 'Story' : 'Classic'}
          </button>
        ` : ''}
        <button class="chip ${this._phoneWidth ? 'active' : ''}" @click=${() => { this._phoneWidth = !this._phoneWidth; }} title="Toggle 390px phone preview">
          ${this._phoneWidth ? 'Phone (390px)' : 'Desktop'}
        </button>
        <button class="chip" @click=${() => this._toggleTheme()} title="Switch Light / Dark theme">
          ${this._theme === 'dark' ? 'Light theme' : 'Dark theme'}
        </button>
        ${this._canPopout ? html`<button class="chip" @click=${() => this._popOutTab()} title="Open in a full browser tab">New tab</button>` : ''}
        <button class="chip" @click=${() => this.renderRoot.querySelector('#reload-zip')?.click()} title="Load an updated .zip">Load .zip</button>
        <input id="reload-zip" class="sr-input" type="file" accept=".zip,application/zip" @change=${(e) => { this._handleZipFile(e.target.files?.[0]); e.target.value = ''; }}>
      </header>

      ${this._copiedCount ? html`
        <div class="copied-banner" role="status">
          <span>Copied ${this._copiedCount} note${this._copiedCount === 1 ? '' : 's'} — paste into Gemini chat, then clear them for the next round:</span>
          <div class="actions">
            <button @click=${() => this._markAllOpenSent()}>Mark ${this._copiedCount} as sent</button>
            <button @click=${() => { this._copiedCount = 0; }}>Keep open</button>
          </div>
        </div>
      ` : ''}

      <div class="loc-strip">
        <span>
          ${les
            ? html`<strong>${les.code}</strong> · Slide ${this._slideIndex + 1} of ${Math.max(1, les.slides.length)}${this._beatIndex > 0 ? ` · Beat ${this._beatIndex + 1}` : ''}`
            : html`<strong>${this._activeRef}</strong>`}
        </span>
        <span>
          ${slide?.blockRef ? html`<code>${slide.blockRef}</code> ` : ''}
          ${slide?.simSrc ? html`<code>${slide.simSrc}</code>` : ''}
        </span>
      </div>

      <div class="stage-wrap ${this._phoneWidth ? 'phone' : ''}">
        <sandbox-frame
          class="runtime"
          mode=${this._activeKind === 'test' ? 'test' : 'lesson'}
          preview
          frameTitle="CoAuthor Live Course Preview"
          .theme=${this._theme}
          .lessonMode=${this._lessonMode}
          .bundleId=${b.bundleId}
          .bundleKey=${this._bundleKey}
          .vfsFiles=${this._vfsEntries}
          .allowedRefs=${this._allowedRefs}
          @stage-position=${(e) => this._onStagePosition(e)}
          @lesson-mode=${(e) => this._onLessonMode(e)}
        ></sandbox-frame>
      </div>

      ${this._composerOpen ? this._renderComposer(les, slide) : ''}
      ${this._drawerOpen ? this._renderDrawer() : ''}
    `;
  }

  _renderComposer(les, slide) {
    return html`
      <div class="overlay center" @click=${(e) => { if (e.target === e.currentTarget) this._composerOpen = false; }}>
        <div class="modal" role="dialog" aria-label="Add review note">
          <h2>Add note for ${les ? `${les.code} · Slide ${this._slideIndex + 1}` : this._activeRef}</h2>
          <p class="note-files" style="margin:6px 0 0">
            ${[slide?.blockRef, slide?.markdownRef, slide?.simSrc].filter(Boolean).join(' · ') || 'Current view'}
          </p>
          <div class="cat-row">
            ${CATEGORIES.map((c) => html`
              <button class="cat-btn ${this._noteCategory === c ? 'sel' : ''}" @click=${() => { this._noteCategory = c; }}>${c}</button>
            `)}
          </div>
          <textarea
            class="note-input"
            placeholder="Describe what feels dense, unclear, visually off, or scientifically wrong..."
            .value=${this._noteText}
            @input=${(e) => { this._noteText = e.target.value; }}
          ></textarea>
          <div class="actions" style="justify-content:flex-end">
            <button class="btn-3d btn-secondary" @click=${() => { this._composerOpen = false; }}>Cancel</button>
            <button class="btn-3d btn-primary" ?disabled=${!this._noteText.trim()} @click=${() => this._saveNote()}>Save Note</button>
          </div>
        </div>
      </div>
    `;
  }

  _renderDrawer() {
    const openCount = this._notes.filter((n) => !n.resolved).length;
    return html`
      <div class="overlay" @click=${(e) => { if (e.target === e.currentTarget) this._drawerOpen = false; }}>
        <aside class="drawer" role="dialog" aria-label="Review notes">
          <div class="drawer-head">
            <h2>Review Notes (${openCount} open)</h2>
            <button class="chip" @click=${() => { this._drawerOpen = false; }}>Close</button>
          </div>
          <div class="drawer-body">
            ${!this._notes.length
              ? html`<p style="color:var(--text-muted);font-size:0.9rem">No notes yet. Click <strong>+ Note</strong> while viewing any slide — CoAuthor automatically tags the lesson, slide, and simulation file.</p>`
              : this._notes.map((n) => html`
                <article class="note-card ${n.resolved ? 'resolved' : ''}">
                  <div class="note-meta">
                    <strong>${n.lessonCode}${n.slideIndex != null ? ` · Slide ${n.slideIndex + 1}` : ''}</strong>
                    <span>${n.category}</span>
                  </div>
                  <p class="note-body">${n.text}</p>
                  ${(n.blockRef || n.simSrc) ? html`<div class="note-files">${[n.blockRef, n.markdownRef, n.simSrc].filter(Boolean).join(' · ')}</div>` : ''}
                  <div class="note-actions">
                    <button @click=${() => this._jumpToNote(n)}>Jump here</button>
                    <button @click=${() => this._toggleResolved(n.id)}>${n.resolved ? 'Reopen' : 'Mark fixed'}</button>
                    <button @click=${() => this._deleteNote(n.id)}>Delete</button>
                  </div>
                </article>
              `)}
          </div>
          <div class="drawer-foot">
            <button class="btn-3d btn-primary" ?disabled=${!openCount} @click=${() => this._copyFeedback()}>Copy feedback for AI</button>
            ${openCount ? html`<button class="btn-3d btn-secondary" @click=${() => this._markAllOpenSent()}>Mark all sent</button>` : ''}
            ${this._notes.some((n) => n.resolved) ? html`<button class="btn-3d btn-secondary" @click=${() => this._clearResolved()}>Clear sent</button>` : ''}
            <button class="btn-3d btn-secondary" ?disabled=${!this._notes.length} @click=${() => this._downloadNotesJson()}>Download JSON</button>
            <button class="btn-3d btn-secondary" @click=${() => this._clearAndReset()}>Close Preview</button>
          </div>
        </aside>
      </div>
    `;
  }

  render() {
    let body;
    if (this._stage === 'confirm') body = this._renderConfirm();
    else if (this._stage === 'mounting') {
      body = html`<div class="center-page"><section class="card"><p class="kicker">Preparing preview</p><h1>Unpacking course into browser memory...</h1><p>One moment while simulations and slides get ready.</p></section></div>`;
    } else if (this._stage === 'ready') body = this._renderReady();
    else if (this._stage === 'error') body = this._renderError();
    else body = this._renderIdle();

    return html`
      ${body}
      ${this._toast ? html`<div class="toast" role="status">${this._toast}</div>` : ''}
    `;
  }
}

if (!customElements.get('review-view')) customElements.define('review-view', ReviewView);
