import { ProgressStore } from './ProgressStore.js';

/**
 * SyncManager: the app's one entry point for syncing.
 *
 * 1. Device to device (Q-104 step 3, serverless-sync-options sec 15.5): the
 *    WebRTC transport lives in core/sync/PeerSync.js and is loaded only by
 *    peer() (a dynamic import), so app start pays nothing. Trystero and the
 *    crypto stand-in load later still, when a room is actually joined.
 *    If this device is paired and "connect when CoAuthor opens" is on
 *    (default), init() starts it a few seconds after launch. Merges arriving
 *    during a lesson, test or practice walk wait for a menu (mergeQueue.js).
 *
 * 2. Cloud sync: a no-op until an endpoint is explicitly configured, e.g.
 *    SyncManager.endpoint = 'https://example.org/api/v1/sync' before init().
 *    The static deployment has no backend, so no request is made by default.
 */
const PAIRING_KEY = 'sync_pairing'; // same as sync/pairingState.js (kept here so init() imports nothing heavy)
const AUTO_START_DELAY_MS = 4000;
const COURSES_KEY = 'sync_courses'; // same as sync/courseAutoAdd.js

export const SyncManager = {
  _isSyncing: false,
  endpoint: null,
  _peer: null,
  /** A pairing code from a scanned QR link (#/parent?pair=...), for the panel to pick up. */
  _pendingCode: null,

  init() {
    this._maybeAutoStartPeer();
    this._maybeRetryCourses();
    if (!this.endpoint) return;

    // Listen for the browser coming online
    window.addEventListener('online', () => this.sync());

    // Also try syncing periodically (every 5 minutes) if online
    setInterval(() => {
      if (navigator.onLine) this.sync();
    }, 5 * 60 * 1000);

    // Initial check on load; delay slightly to not block initial render
    if (navigator.onLine) setTimeout(() => this.sync(), 2000);
  },

  /** The device-to-device sync service (lazy). */
  peer() {
    return (this._peer ||= import('./sync/PeerSync.js').then(async (m) => {
      const p = m.getPeerSync();
      await p.ready();
      return p;
    }).catch((e) => { this._peer = null; throw e; }));
  },

  /** Whether the service is already loaded (the panel shows live state then). */
  get peerLoaded() { return !!this._peer; },

  /** The stored pairing, read without loading the transport. */
  async getPairing() {
    const row = await ProgressStore.get('meta', PAIRING_KEY).catch(() => null);
    return row?.value || null;
  },

  async _maybeAutoStartPeer() {
    try {
      const p = await this.getPairing();
      if (!p || p.autoStart === false) return;
      setTimeout(() => {
        this.peer().then((s) => s.startGroup()).catch((e) => console.warn('[SyncManager] auto-start failed', e));
      }, AUTO_START_DELAY_MS);
    } catch (e) {
      console.warn('[SyncManager] pairing read failed', e);
    }
  },

  /**
   * Courses from the other device that could not load here yet (D61,
   * sync/courseAutoAdd.js) are tried again a little after app open, paired
   * or not (a sync file can leave them too). The module loads only then.
   */
  async _maybeRetryCourses() {
    try {
      const row = await ProgressStore.get('meta', COURSES_KEY);
      const pending = row?.value?.pending;
      if (!pending || !Object.keys(pending).length) return;
      setTimeout(() => {
        import('./sync/courseAutoAdd.js').then((m) => m.retryPending()).catch((e) => console.warn('[SyncManager] course retry failed', e));
      }, AUTO_START_DELAY_MS + 2000);
    } catch (e) {
      console.warn('[SyncManager] course retry read failed', e);
    }
  },

  setPendingCode(code) {
    this._pendingCode = typeof code === 'string' && /^[A-Za-z0-9-]{12,20}$/.test(code) ? code : null;
  },

  takePendingCode() {
    const c = this._pendingCode;
    this._pendingCode = null;
    return c;
  },

  async sync() {
    if (!this.endpoint || this._isSyncing || !navigator.onLine) return;
    this._isSyncing = true;

    try {
      const db = await ProgressStore.getDB();
      const tx = db.transaction(['lessonProgress', 'testAttempts'], 'readonly');
      const payload = {
        timestamp: Date.now(),
        lessons: await tx.objectStore('lessonProgress').getAll(),
        tests: await tx.objectStore('testAttempts').getAll()
      };

      const response = await fetch(this.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!response.ok) throw new Error('Sync failed');
    } catch (err) {
      console.error('[SyncManager] Sync failed:', err);
    } finally {
      this._isSyncing = false;
    }
  }
};
