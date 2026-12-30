import { createEmbedder } from 'core/evaluators/semanticSimilarityEvaluator.js';
import { ErrorReporter } from 'core/ErrorReporter.js';
import { EventBus } from 'core/EventBus.js';
import { appUrl } from 'core/basePath.js';
import { isOpaqueOrigin, isAllowedMiniLmPath, requestParentVendorAsset } from 'core/runtimeEnv.js';

/**
 * Lazily loads the vendored transformers.js pipeline + the on-device
 * Xenova/all-MiniLM-L6-v2 model, entirely from /vendor/ (no network - see
 * tools/vendor-setup.sh). Shared across every mounted instance of this
 * plugin on the page so the model is only fetched/parsed once; this is a
 * resource cache (like a module's own memoized singleton), not the kind of
 * cross-component *interaction* state the "no global mutable state" rule is
 * about - each plugin instance still owns its own answer/coaching state.
 *
 * Progress is ONE combined value over every file (library, ort wasm, model,
 * tokenizer), never reset per file, and every caller sees it:
 *   embedderStatus()            -> current status (data)
 *   onEmbedderStatus(fn)        -> subscribe, returns unsubscribe
 *   EventBus 'coach:model-status' with the same object (events)
 * status = { state: 'idle'|'waiting'|'downloading'|'preparing'|'ready'|'error',
 *            pct, loadedBytes, totalBytes, downloadMb, etaSec, error }
 *
 * A host page that wants the download to wait (the first screen: start only
 * once the coach card is on screen) calls holdEmbedder() before the plugin
 * mounts and startEmbedder() later. A held load reports state 'waiting'.
 * A learner action (typing, tapping Grade) also calls startEmbedder().
 */

/** Transfer size the learner pays (gzip), for the copy. Decoded sizes below drive the percent. */
export const DOWNLOAD_MB = 19;

const LIB_URL = 'vendor/transformers/transformers.web.js';
const WASM_URL = 'vendor/transformers/ort/ort-wasm-simd-threaded.wasm';
// Decoded byte sizes of the vendored files (tools/vendor-setup.sh). A real
// Content-Length / progress total replaces a guess when it is larger.
const EXPECTED = {
  lib: 1664600,
  wasm: 11133407,
  'onnx/model_quantized.onnx': 22972370,
  'tokenizer.json': 711661,
  'config.json': 650,
  'tokenizer_config.json': 366,
};

// The files that matter for "all downloaded" (the small json files may never report).
const BIG = ['lib', 'wasm', 'onnx/model_quantized.onnx', 'tokenizer.json'];

let sharedEmbedPromise = null;
let held = false;
let releaseHold = null;
let cancelWait = null;
const listeners = new Set();
let status = { state: 'idle', pct: 0, loadedBytes: 0, totalBytes: 0, downloadMb: DOWNLOAD_MB, etaSec: null, error: null };
let files = {};
let startedAt = 0;

function publish(patch) {
  status = { ...status, ...patch };
  for (const fn of [...listeners]) { try { fn(status); } catch { /* a listener's own bug */ } }
  try { EventBus.emit('coach:model-status', status); } catch { /* ignore */ }
}

export function embedderStatus() { return status; }

export function onEmbedderStatus(fn) {
  listeners.add(fn);
  try { fn(status); } catch { /* ignore */ }
  return () => listeners.delete(fn);
}

/** Ask the next load(s) to wait for startEmbedder(). No effect once a download runs. */
export function holdEmbedder() {
  if (sharedEmbedPromise && !releaseHold) return;
  held = true;
}

/** Start (or un-hold) the download. Safe to call any number of times. */
export function startEmbedder() {
  held = false;
  if (releaseHold) { const r = releaseHold; releaseHold = null; cancelWait = null; r(); }
}

/** The holding page is gone (learner left the first screen): drop the hold and a
 *  load still waiting on it, without downloading. The next loadEmbedder() starts fresh. */
export function cancelEmbedderHold() {
  held = false;
  if (cancelWait) {
    const j = cancelWait; releaseHold = null; cancelWait = null;
    const e = new Error('hold cancelled'); e.name = 'HoldCancelled'; j(e);
  }
}

// ETA. Bytes are counted decoded, but a gzip file (lib, wasm) crosses the line 3 to 4 times
// smaller than it decodes, so a decoded-bytes rate ran ahead (the bar said "about 45 s" for
// 100 s on a slow line). Everything below works in wire bytes (a gzip file's Content-Length
// scales its decoded count) and the rate is the last RATE_WIN seconds, not the whole run.
const RATE_WIN = 10;
// gzip -6 sizes of the two gzip-served files: used when the browser hides a gzip Content-Length.
const EXPECTED_GZ = { lib: 287499, wasm: 2855414 };
// The session is built after the last byte (wasm compile + model init): seconds added to the ETA.
const PREP_SEC = 6;
let rateSamples = [];

function track(key, loaded, total, wire) {
  const f = files[key] || (files[key] = { loaded: 0, total: EXPECTED[key] || 0, wire: 0 });
  if (total && total > f.total) f.total = total;
  if (wire) f.wire = wire;
  f.loaded = Math.max(f.loaded, Math.min(loaded, f.total || loaded));
  let l = 0; let t = 0; let wl = 0; let wt = 0;
  for (const k of Object.keys(EXPECTED)) { if (!files[k]) { t += EXPECTED[k]; wt += EXPECTED[k]; } }
  for (const v of Object.values(files)) {
    const k = v.wire && v.total ? Math.min(1, v.wire / v.total) : 1;
    l += v.loaded; t += v.total; wl += v.loaded * k; wt += v.total * k;
  }
  // Never goes back (a file whose size arrives late must not drop the bar).
  const pct = Math.max(status.pct, Math.min(99, Math.floor((wl / Math.max(1, wt)) * 100)));
  const now = performance.now() / 1000;
  rateSamples.push([now, wl]);
  while (rateSamples.length > 2 && now - rateSamples[1][0] >= RATE_WIN) rateSamples.shift();
  const [t0, l0] = rateSamples[0];
  const span = now - t0;
  const rate = now - startedAt / 1000 > 1.5 && span > 1 && wl > l0 ? (wl - l0) / span : 0;
  const etaSec = rate ? Math.max(1, Math.round((wt - wl) / rate + PREP_SEC)) : null;
  if (status.state !== 'downloading' || pct !== status.pct || etaSec !== status.etaSec) {
    publish({ state: 'downloading', pct, loadedBytes: l, totalBytes: t, etaSec });
  }
}

/** Fetch with byte progress. keep=false only warms the HTTP cache (module import follows). */
async function fetchTracked(url, key, keep) {
  const res = await fetch(appUrl(url));
  if (!res.ok) throw new Error(url + ' ' + res.status);
  const len = Number(res.headers.get('content-length')) || 0;
  const enc = res.headers.get('content-encoding');
  const total = enc ? 0 : len; // gzip: Content-Length counts compressed bytes, chunks are decoded
  const wire = enc && enc !== 'identity' ? (len || EXPECTED_GZ[key] || 0) : 0;
  if (!res.body || !res.body.getReader) {
    const buf = await res.arrayBuffer();
    track(key, buf.byteLength, buf.byteLength, wire);
    return keep ? buf : null;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    got += value.byteLength;
    if (keep) chunks.push(value);
    track(key, got, total, wire);
  }
  const f = files[key]; if (f) { f.total = got; f.loaded = got; }
  track(key, got, got, wire);
  if (!keep) return null;
  const out = new Uint8Array(got);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}

/**
 * @param {(pct: number) => void} [onProgress]  every caller is told (not only the first)
 * @returns {Promise<(text: string) => Promise<Float32Array>>} embed function
 */
export function loadEmbedder(onProgress) {
  if (typeof onProgress === 'function') {
    const off = onEmbedderStatus((s) => { if (s.state === 'downloading') onProgress(s.pct); });
    run().finally(off).catch(() => {});
  }
  return run();
}

function run() {
  if (!sharedEmbedPromise && globalThis.__coauthorSemanticPipelinePromise) {
    sharedEmbedPromise = globalThis.__coauthorSemanticPipelinePromise;
  }
  if (!sharedEmbedPromise) {
    const p = (async () => {
      if (held) {
        publish({ state: 'waiting', error: null });
        await new Promise((r, j) => { releaseHold = r; cancelWait = j; });
      }
      files = {};
      rateSamples = [];
      startedAt = performance.now();
      publish({ state: 'downloading', pct: 0, loadedBytes: 0, etaSec: null, error: null });

      const opaque = isOpaqueOrigin();
      const loadWasm = async () => {
        if (opaque) {
          const hit = await requestParentVendorAsset(WASM_URL);
          if (hit?.bytes) {
            const u8 = new Uint8Array(hit.bytes);
            track('wasm', u8.byteLength, u8.byteLength, false);
            return u8;
          }
        }
        return fetchTracked(WASM_URL, 'wasm', true).catch(() => null);
      };

      // Library + ort wasm in parallel; the wasm is handed to ort directly
      // (wasmBinary) so it is counted here and fetched only once.
      const [, wasm] = await Promise.all([
        fetchTracked(LIB_URL, 'lib', false).catch(() => null),
        loadWasm(),
      ]);
      const { pipeline, env } = await import('vendor/transformers/transformers.web.js');

      env.allowRemoteModels = false;
      env.allowLocalModels = true;
      env.localModelPath = appUrl('vendor/models/');
      env.backends.onnx.wasm.wasmPaths = appUrl('vendor/transformers/ort/');
      env.backends.onnx.wasm.numThreads = 1;
      if (wasm) env.backends.onnx.wasm.wasmBinary = wasm;
      if (opaque) {
        // Crash prevention only: transformers.web.js checks `typeof caches` outside try/catch.
        env.useBrowserCache = false;
        // Relay the 5 allowlisted MiniLM files through the parent's persistent CacheStorage.
        const appRoot = appUrl('');
        env.useCustomCache = true;
        env.customCache = {
          async match(key) {
            const url = typeof key === 'string' ? key : (key?.url || '');
            if (!url.startsWith(appRoot)) return undefined;
            const relPath = url.slice(appRoot.length).split(/[?#]/)[0];
            if (!isAllowedMiniLmPath(relPath)) return undefined;
            const hit = await requestParentVendorAsset(relPath);
            if (!hit?.bytes) return undefined;
            return new Response(hit.bytes, {
              status: 200,
              headers: { 'Content-Type': hit.mime || 'application/octet-stream' },
            });
          },
          async put() {},
        };
      }

      globalThis.__coauthorSemanticModelInitCount = (globalThis.__coauthorSemanticModelInitCount || 0) + 1;
      const extractor = await pipeline('feature-extraction', 'all-minilm-l6-v2', {
        dtype: 'q8',
        progress_callback: (p) => {
          if (!p || !p.file) return;
          if (p.status === 'progress') track(p.file, p.loaded || 0, p.total || 0);
          else if (p.status === 'done') { const f = files[p.file]; track(p.file, f ? f.total : (EXPECTED[p.file] || 0), 0); }
          const all = BIG.every((k) => files[k] && files[k].loaded >= files[k].total);
          if (all && status.state === 'downloading') publish({ state: 'preparing', pct: 100, etaSec: null });
        },
      });
      // Small files may be served without progress events: still "getting ready" until the session exists.
      if (status.state === 'downloading') publish({ state: 'preparing', pct: 100, etaSec: null });

      const embed = createEmbedder(async (text) => {
        const out = await extractor(text, { pooling: 'mean', normalize: true });
        return Float32Array.from(out.data);
      });
      publish({ state: 'ready', pct: 100, etaSec: null });
      return embed;
    })().catch((err) => {
      sharedEmbedPromise = null; // allow retry (retry button, or the next mount)
      if (globalThis.__coauthorSemanticPipelinePromise === p) {
        globalThis.__coauthorSemanticPipelinePromise = null;
      }
      if (err?.name === 'HoldCancelled') { publish({ state: 'idle', error: null }); throw err; }
      publish({ state: 'error', error: err?.message || String(err), etaSec: null, pct: 0 });
      ErrorReporter.reportError(err, { source: 'semantic-descriptive@1', phase: 'model-load' });
      throw err;
    });
    sharedEmbedPromise = p;
    globalThis.__coauthorSemanticPipelinePromise = p;
  }
  return sharedEmbedPromise;
}

let confettiPromise = null;
export function loadConfetti() {
  if (!confettiPromise) {
    confettiPromise = import('vendor/confetti/confetti.module.mjs').then((m) => m.default);
  }
  return confettiPromise;
}
