/**
 * runtimeEnv.js — central opaque-origin detection and safe browser-API accessors
 * for CoAuthor's `<iframe sandbox="allow-scripts">` stage.
 *
 * Inside an opaque sandbox (`self.origin === 'null'`), even `typeof caches` or
 * `navigator.serviceWorker` throws a `SecurityError` because the getters on
 * `Window.prototype` / `Navigator.prototype` throw before the operator finishes.
 */

export function isOpaqueOrigin() {
  try {
    return typeof self !== 'undefined' && self.origin === 'null';
  } catch {
    return false;
  }
}

export const IS_OPAQUE_ORIGIN = isOpaqueOrigin();

/** Frozen allowlist of the 5 static MiniLM files relayed from parent CacheStorage. */
export const ALLOWED_MINILM_PATHS = Object.freeze([
  'vendor/transformers/ort/ort-wasm-simd-threaded.wasm',
  'vendor/models/all-minilm-l6-v2/config.json',
  'vendor/models/all-minilm-l6-v2/tokenizer_config.json',
  'vendor/models/all-minilm-l6-v2/tokenizer.json',
  'vendor/models/all-minilm-l6-v2/onnx/model_quantized.onnx',
]);

const ALLOWED_MINILM_SET = new Set(ALLOWED_MINILM_PATHS);

export function isAllowedMiniLmPath(relPath) {
  return typeof relPath === 'string' && ALLOWED_MINILM_SET.has(relPath);
}

/** Returns `navigator.serviceWorker` or `null` without throwing in opaque origins. */
export function safeServiceWorker() {
  if (IS_OPAQUE_ORIGIN || isOpaqueOrigin()) return null;
  try {
    return typeof navigator !== 'undefined' && 'serviceWorker' in navigator
      ? (navigator.serviceWorker || null)
      : null;
  } catch {
    return null;
  }
}

/** Returns `globalThis.caches` or `null` without throwing in opaque origins. */
export function safeCaches() {
  if (IS_OPAQUE_ORIGIN || isOpaqueOrigin()) return null;
  try {
    return typeof caches !== 'undefined' ? caches : null;
  } catch {
    return null;
  }
}

let _vendorAssetRequester = null;

/** Registered by `sandboxStage.js` to relay allowlisted MiniLM files from parent CacheStorage. */
export function setParentVendorAssetRequester(fn) {
  _vendorAssetRequester = typeof fn === 'function' ? fn : null;
}

/**
 * Requests one of the 5 allowlisted MiniLM vendor assets from the parent's
 * persistent `transformers-cache` when running inside an opaque sandbox.
 * Returns `{ bytes: ArrayBuffer, mime: string }` or `null`.
 */
export async function requestParentVendorAsset(relPath) {
  if (!isOpaqueOrigin() || !_vendorAssetRequester || !isAllowedMiniLmPath(relPath)) {
    return null;
  }
  try {
    return await _vendorAssetRequester(relPath);
  } catch {
    return null;
  }
}
