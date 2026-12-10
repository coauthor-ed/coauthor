import { LitElement, html, css } from 'lit';
import { appUrl } from '../../core/basePath.js';
import { safeCaches } from '../../core/runtimeEnv.js';
import { SANDBOX_NS, RATE_LIMIT_PER_SEC, validateSandboxMessage } from '../../sandbox/sandboxProtocol.js';

export { SANDBOX_NS, validateSandboxMessage };

function makeChannelId() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch { /* fallback */ }
  return `ch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export class SandboxFrame extends LitElement {
  static properties = {
    mode: { type: String },        // 'fragment' | 'lesson' | 'test'
    preview: { type: Boolean },
    frameTitle: { type: String },
    theme: { type: String },
    lessonMode: { type: String },
    look: { type: String },
    focusMode: { type: Boolean },
    bundleId: { type: String },
    bundleKey: { type: String },   // change this to intentionally recreate the iframe
    courseOrigin: { type: String },
    remoteBaseUrl: { type: String },
    vfsFiles: { attribute: false },
    allowedRefs: { attribute: false },
    _showFrame: { state: true },
    _navLost: { state: true },
  };

  static styles = css`
    :host {
      display: block;
      position: relative;
      width: 100%;
      height: 100%;
    }
    iframe {
      width: 100%;
      height: 100%;
      border: 0;
      display: block;
      background: var(--bg-base);
    }
    .lost {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 20px;
      text-align: center;
      background: var(--bg-surface);
      color: var(--text-main);
    }
    .lost button {
      min-height: 40px;
      padding: 0 16px;
      border-radius: var(--radius-pill, 999px);
      border: 0;
      background: var(--primary-color);
      color: var(--on-primary, var(--bg-base));
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }
  `;

  constructor() {
    super();
    this.mode = 'fragment';
    this.preview = false;
    this.frameTitle = 'CoAuthor Course Stage';
    this.theme = 'dark';
    this.lessonMode = '';
    this.look = '';
    this.focusMode = false;
    this.bundleId = '';
    this.bundleKey = '';
    this.courseOrigin = '';
    this.remoteBaseUrl = '';
    this.vfsFiles = null;
    this.allowedRefs = null;
    this._showFrame = true;
    this._navLost = false;
    this._channelId = makeChannelId();
    this._bootReady = false;
    this._stageReady = false;
    this._initialLoadDone = false;
    this._queue = [];
    this._lastContentCmd = null;
    this._stepPending = new Map();
    this._stepReqId = 1;
    this._fetchedMiniLm = new Set();
    this._rateState = { tokens: RATE_LIMIT_PER_SEC, lastRefill: Date.now() };
    this._onMessage = (ev) => this._handleMessage(ev);
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('message', this._onMessage);
  }

  disconnectedCallback() {
    window.removeEventListener('message', this._onMessage);
    this._rejectPendingSteps();
    super.disconnectedCallback();
  }

  updated(changed) {
    if (changed.has('bundleKey') && changed.get('bundleKey') !== undefined) {
      this._lastContentCmd = null;
      this.reset({ replayLast: false });
    }
  }

  get _iframe() {
    return this.renderRoot?.querySelector('iframe') || null;
  }

  get _frameSrc() {
    return appUrl(this.preview ? 'sandbox.html?preview=true' : 'sandbox.html');
  }

  _rejectPendingSteps() {
    for (const [, fn] of this._stepPending) fn({ consumed: false, beat: null, stepText: '' });
    this._stepPending.clear();
  }

  reset({ replayLast = true } = {}) {
    this._rejectPendingSteps();
    this._channelId = makeChannelId();
    this._bootReady = false;
    this._stageReady = false;
    this._initialLoadDone = false;
    this._navLost = false;
    this._fetchedMiniLm.clear();
    this._rateState = { tokens: RATE_LIMIT_PER_SEC, lastRefill: Date.now() };
    this._queue = [];
    if (replayLast && this._lastContentCmd) {
      this._queue.push(this._lastContentCmd);
    }
    this._showFrame = false;
    this.updateComplete.then(() => {
      if (this.isConnected) this._showFrame = true;
    });
  }

  _post(type, payload = {}, transfer = undefined) {
    const win = this._iframe?.contentWindow;
    if (!win) return false;
    const msg = { ns: SANDBOX_NS, channelId: this._channelId, type, ...payload };
    if (transfer && transfer.length) win.postMessage(msg, '*', transfer);
    else win.postMessage(msg, '*');
    return true;
  }

  _sendOrQueue(type, payload) {
    if (this._stageReady) {
      this._post(type, payload);
    } else {
      // Coalesce latest load-fragment / open-item / set-theme while booting
      if (type === 'load-fragment' || type === 'open-item' || type === 'set-theme') {
        this._queue = this._queue.filter((m) => m.type !== type);
      }
      this._queue.push({ type, payload });
    }
  }

  loadFragment({ seq, bundleId, baseUrl, slideData, initialStep = 0, canBack = false }) {
    const payload = { seq, bundleId, baseUrl, slideData, initialStep, canBack: Boolean(canBack) };
    this._lastContentCmd = { type: 'load-fragment', payload };
    this._sendOrQueue('load-fragment', payload);
  }

  openItem({ seq = 0, kind, bundleId, ref, moduleRef = '', blockIndex = 0, beatIndex = 0, itemIndex = 0 }) {
    const payload = { seq, kind, bundleId, ref, moduleRef, blockIndex, beatIndex, itemIndex };
    this._lastContentCmd = { type: 'open-item', payload };
    this._sendOrQueue('open-item', payload);
  }

  setTheme({ theme, lessonMode, look, focusMode } = {}) {
    if (theme) this.theme = theme;
    if (lessonMode) this.lessonMode = lessonMode;
    if (look !== undefined) this.look = look;
    if (typeof focusMode === 'boolean') this.focusMode = focusMode;
    this._sendOrQueue('set-theme', {
      theme: this.theme,
      lessonMode: this.lessonMode || undefined,
      look: this.look || undefined,
      focusMode: typeof focusMode === 'boolean' ? focusMode : undefined,
    });
  }

  setFocusMode(on) {
    this.setTheme({ focusMode: Boolean(on) });
  }

  step(dir) {
    if (!this._stageReady) return Promise.resolve({ consumed: false, beat: null, stepText: '' });
    return new Promise((resolve) => {
      const reqId = this._stepReqId++;
      const timer = setTimeout(() => {
        this._stepPending.delete(reqId);
        resolve({ consumed: false, beat: null, stepText: '' });
      }, 1500);
      this._stepPending.set(reqId, (res) => {
        clearTimeout(timer);
        resolve(res);
      });
      this._post('step', { reqId, dir: dir === 'prev' ? 'prev' : 'next' });
    });
  }

  _sendInit() {
    // Structured-clone vfsFiles (NEVER transfer) so ReviewView keeps its ArrayBuffers intact.
    this._post('init', {
      mode: this.mode || 'fragment',
      theme: this.theme === 'light' ? 'light' : 'dark',
      lessonMode: this.lessonMode || undefined,
      look: this.look || undefined,
      focusMode: Boolean(this.focusMode),
      bundleId: this.bundleId || '',
      courseOrigin: this.courseOrigin || undefined,
      remoteBaseUrl: this.remoteBaseUrl || undefined,
      vfsFiles: this.vfsFiles || undefined,
    });
  }

  async _handleVendorAsset({ reqId, relPath }) {
    if (this._fetchedMiniLm.has(relPath)) {
      this._post('vendor-asset', { reqId, ok: false, error: 'already-fetched' });
      return;
    }
    this._fetchedMiniLm.add(relPath);
    try {
      const url = new URL(appUrl(relPath), window.location.href).href;
      const cacheApi = safeCaches();
      const cache = cacheApi ? await cacheApi.open('transformers-cache').catch(() => null) : null;
      let res = cache ? await cache.match(url).catch(() => null) : null;
      if (!res) {
        const fetched = await fetch(url);
        if (!fetched.ok) throw new Error(`HTTP ${fetched.status}`);
        if (cache) await cache.put(url, fetched.clone()).catch(() => {});
        res = fetched;
      }
      const mime = res.headers.get('Content-Type') || 'application/octet-stream';
      const buf = await res.arrayBuffer();
      this._post('vendor-asset', { reqId, ok: true, bytes: buf, mime }, [buf]);
    } catch (err) {
      this._post('vendor-asset', { reqId, ok: false, error: String(err?.message || err).slice(0, 200) });
    }
  }

  _onFrameLoad() {
    if (!this._initialLoadDone) {
      this._initialLoadDone = true;
      return;
    }
    // A second load event without reset() means untrusted JS navigated the iframe away.
    this._navLost = true;
    this._stageReady = false;
  }

  _handleMessage(ev) {
    const win = this._iframe?.contentWindow;
    const res = validateSandboxMessage(ev, {
      expectedWindow: win,
      expectedChannelId: this._channelId,
      allowedRefs: this.allowedRefs instanceof Set ? this.allowedRefs : null,
      rateState: this._rateState,
    });
    if (!res.ok) return;

    const { type, payload } = res;
    if (type === 'boot-ready') {
      if (this._bootReady) return;
      this._bootReady = true;
      this._navLost = false;
      this._sendInit();
      return;
    }

    if (type === 'stage-ready') {
      this._stageReady = true;
      const pending = this._queue.splice(0);
      for (const m of pending) this._post(m.type, m.payload);
      this.dispatchEvent(new CustomEvent('stage-ready', { bubbles: true, composed: true }));
      return;
    }

    if (type === 'fetch-vendor-asset') {
      this._handleVendorAsset(payload);
      return;
    }

    if (type === 'step-ack') {
      const fn = this._stepPending.get(payload.reqId);
      if (fn) {
        this._stepPending.delete(payload.reqId);
        fn(payload);
      }
      return;
    }

    if (type === 'fragment-state') {
      this.dispatchEvent(new CustomEvent('fragment-state', { bubbles: true, composed: true, detail: payload }));
      return;
    }

    if (type === 'position') {
      this.dispatchEvent(new CustomEvent('stage-position', { bubbles: true, composed: true, detail: payload }));
      return;
    }

    if (type === 'lesson-mode') {
      this.dispatchEvent(new CustomEvent('lesson-mode', { bubbles: true, composed: true, detail: payload }));
      return;
    }

    if (type === 'key-edge') {
      this.dispatchEvent(new CustomEvent('key-edge', { bubbles: true, composed: true, detail: payload }));
      return;
    }

    if (type === 'focus-mode') {
      this.dispatchEvent(new CustomEvent('focus-mode', { bubbles: true, composed: true, detail: payload }));
      return;
    }

    if (type === 'error') {
      this.dispatchEvent(new CustomEvent('stage-error', { bubbles: true, composed: true, detail: payload }));
    }
  }

  render() {
    return html`
      ${this._showFrame ? html`
        <iframe
          sandbox="allow-scripts"
          src=${this._frameSrc}
          title=${this.frameTitle}
          @load=${() => this._onFrameLoad()}
        ></iframe>
      ` : ''}
      ${this._navLost ? html`
        <div class="lost" role="alert">
          <p>The sandboxed preview navigated away or stopped responding.</p>
          <button type="button" @click=${() => this.reset()}>Reset preview</button>
        </div>
      ` : ''}
    `;
  }
}

if (!customElements.get('sandbox-frame')) customElements.define('sandbox-frame', SandboxFrame);
