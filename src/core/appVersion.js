/**
 * Which app release this device runs, and whether a newer one is downloaded
 * and waiting (student menu, ProfileSwitcher). The release number is the
 * service worker's CACHE_NAME suffix ('coauthor-shell-v275' -> '275'), which
 * is bumped on every release; ENGINE_VERSION is a content-compatibility
 * number, not the release.
 *
 * Read-only: this never applies an update (invariant 7).
 * Never throws; every API is guarded (no SW support, private mode, Firefox).
 */

import { appUrl } from './basePath.js';

const SHELL_RE = /^coauthor-shell-v(\d+)$/;
const SW_SOURCE_RE = /CACHE_NAME\s*=\s*'(coauthor-shell-v\d+)'/;
const TIMEOUT_MS = 1000;

function numberOf(name) {
  const m = typeof name === 'string' ? SHELL_RE.exec(name) : null;
  return m ? m[1] : null;
}

/** Asks one worker for its CACHE_NAME over a MessageChannel; null on timeout. */
function askWorker(worker) {
  return new Promise((resolve) => {
    if (!worker || typeof MessageChannel === 'undefined') { resolve(null); return; }
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const timer = setTimeout(() => finish(null), TIMEOUT_MS);
    try {
      const ch = new MessageChannel();
      ch.port1.onmessage = (e) => {
        clearTimeout(timer);
        const d = e.data;
        finish(d && d.type === 'version' ? numberOf(d.version) : null);
        try { ch.port1.close(); } catch { /* ignore */ }
      };
      worker.postMessage({ type: 'get-version' }, [ch.port2]);
    } catch {
      clearTimeout(timer);
      finish(null);
    }
  });
}

/** Highest coauthor-shell-vN in Cache Storage (other than the waiting
 *  worker's own, which it fills while installing), or null. */
async function fromCaches(exclude) {
  try {
    if (typeof caches === 'undefined') return null;
    const nums = (await caches.keys()).map(numberOf).filter((n) => n && n !== exclude).map(Number);
    return nums.length ? String(Math.max(...nums)) : null;
  } catch {
    return null;
  }
}

/** The served sw.js's own CACHE_NAME. The only source on plain HTTP (the
 *  household LAN): no secure context means no service worker and no Cache
 *  Storage, so the two lookups above both come back empty. */
async function fromServedWorker() {
  try {
    if (typeof fetch === 'undefined') return null;
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS * 3) : null;
    const res = await fetch(appUrl('sw.js'), { cache: 'no-store', signal: ctrl?.signal });
    if (timer) clearTimeout(timer);
    if (!res.ok) return null;
    const m = SW_SOURCE_RE.exec(await res.text());
    return m ? numberOf(m[1]) : null;
  } catch {
    return null;
  }
}

/**
 * @returns {Promise<{ running: string|null, waiting: string|null, offline: boolean }>}
 *   running: the version serving this page (null: unknown); waiting: a
 *   downloaded newer version not yet in use; offline: whether this device
 *   holds an offline copy (false over plain HTTP, where browsers allow none).
 */
export async function getAppVersionInfo() {
  let running = null;
  let waiting = null;
  try {
    const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : null;
    const waitingWorker = sw
      ? sw.getRegistration().then((reg) => reg?.waiting || null).catch(() => null)
      : Promise.resolve(null);
    const [r, w] = await Promise.all([
      sw?.controller ? askWorker(sw.controller) : Promise.resolve(null),
      waitingWorker.then(askWorker),
    ]);
    running = r;
    waiting = w;
  } catch { /* fall through to the cache fallback */ }
  if (!running) running = await fromCaches(waiting);
  const offline = !!running;
  if (!running) running = await fromServedWorker();
  if (waiting && waiting === running) waiting = null;
  return { running, waiting, offline };
}
