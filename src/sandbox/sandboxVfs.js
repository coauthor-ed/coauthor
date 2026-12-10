/**
 * sandboxVfs.js — in-memory virtual filesystem for `#/review` inside `sandbox.html`.
 *
 * Registers a custom resolver on `CourseSourceManager` and installs the 4 targeted
 * `https://coauthor-vfs.invalid/` fallbacks:
 *   1. `window.fetch` shim answering all `bundle.files` entries in memory.
 *   2. `HTMLImageElement` / `HTMLMediaElement` / `HTMLSourceElement.prototype.src` setters.
 *   3. `window.Audio` `Proxy` via `Reflect.construct` (preserving `instanceof HTMLAudioElement`).
 *   4. `Element.prototype.setAttribute` / `setAttributeNS` for `src`, `href`, `xlink:href`, `poster`.
 */
import { CourseSourceManager } from 'core/CourseSourceManager.js';
import { mimeForPath } from 'core/reviewBridge.js';

const DEFAULT_VFS_ORIGIN = 'https://coauthor-vfs.invalid';
const MEDIA_OR_FONT_RE = /\.(png|jpe?g|webp|gif|svg|avif|mp3|ogg|wav|m4a|mp4|webm|woff2|woff|ttf)$/i;
const CSS_RE = /\.css$/i;
const VFS_ATTRS = new Set(['src', 'href', 'xlink:href', 'poster']);

function normalizeRel(rel) {
  return String(rel || '').split(/[?#]/)[0].replace(/^\/+/, '');
}

/**
 * Installs the in-memory VFS for one course bundle inside the sandbox document.
 * @param {{
 *   bundleId: string,
 *   vfsFiles: Array<[string, Uint8Array]>,
 *   jsBlobMap?: Record<string, string>,
 *   vfsOrigin?: string,
 * }} opts
 */
export function installSandboxVfs({
  bundleId,
  vfsFiles,
  jsBlobMap = {},
  vfsOrigin = DEFAULT_VFS_ORIGIN,
}) {
  const prefix = `${vfsOrigin}/_course/${bundleId}/`;
  const files = new Map();
  for (const [rawRel, bytes] of vfsFiles || []) {
    const rel = normalizeRel(rawRel);
    if (rel && bytes) files.set(rel, bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  }

  const blobUrls = new Map(); // relPath -> blob:null/...

  function getOrMintBlob(rel) {
    const clean = normalizeRel(rel);
    if (blobUrls.has(clean)) return blobUrls.get(clean);
    const bytes = files.get(clean);
    if (!bytes) return null;

    let blob;
    if (CSS_RE.test(clean)) {
      const dec = new TextDecoder('utf-8');
      const baseVirtual = `${prefix}${clean}`;
      const rewritten = dec.decode(bytes).replace(
        /url\(\s*(['"]?)([^'")]+)\1\s*\)/g,
        (match, q, ref) => {
          if (/^(data:|blob:|https?:|#|var\()/i.test(ref)) return match;
          try {
            const resolved = new URL(ref, baseVirtual).href;
            if (resolved.startsWith(prefix)) {
              const targetRel = normalizeRel(resolved.slice(prefix.length));
              const b = getOrMintBlob(targetRel);
              if (b) return `url(${q}${b}${q})`;
            }
          } catch { /* keep original */ }
          return match;
        },
      );
      blob = new Blob([rewritten], { type: 'text/css; charset=utf-8' });
    } else {
      blob = new Blob([bytes], { type: mimeForPath(clean) });
    }
    const url = URL.createObjectURL(blob);
    blobUrls.set(clean, url);
    return url;
  }

  function resolveRel(relPath) {
    const clean = normalizeRel(relPath);
    if (!clean) return null;
    if (MEDIA_OR_FONT_RE.test(clean) || CSS_RE.test(clean)) {
      const b = getOrMintBlob(clean);
      if (b) return b;
    }
    return `${prefix}${clean}`;
  }

  function rewriteVfsUrlToBlob(val) {
    const s = String(val == null ? '' : val);
    if (!s.startsWith(prefix)) return val;
    const rel = normalizeRel(s.slice(prefix.length));
    const b = getOrMintBlob(rel);
    return b || val;
  }

  // Register CourseSourceManager custom resolver (checked before deriveBundleId)
  CourseSourceManager.registerResolver(bundleId, resolveRel);

  // Dynamic import() helper used by Acorn-rewritten course modules
  globalThis.__coauthorVfsImport = (selfUrl, spec) => {
    const s = String(spec || '');
    const target = /^\.\.?\//.test(s) ? new URL(s, selfUrl).href : s;
    const mapped = jsBlobMap[target] || target;
    return import(/* webpackIgnore: true */ mapped);
  };

  // Fallback 1: window.fetch shim for https://coauthor-vfs.invalid/_course/<bundleId>/...
  const origFetch = window.fetch.bind(window);
  window.fetch = function vfsFetch(input, init) {
    const url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
    if (typeof url === 'string' && url.startsWith(prefix)) {
      const rel = normalizeRel(url.slice(prefix.length));
      const bytes = files.get(rel);
      if (!bytes) {
        return Promise.resolve(new Response('Not found', { status: 404, statusText: 'Not Found' }));
      }
      return Promise.resolve(new Response(bytes, {
        status: 200,
        headers: { 'Content-Type': mimeForPath(rel) },
      }));
    }
    return origFetch(input, init);
  };

  // Fallback 2: HTMLImageElement / HTMLMediaElement / HTMLSourceElement .src setters
  for (const Ctor of [window.HTMLImageElement, window.HTMLMediaElement, window.HTMLSourceElement]) {
    if (!Ctor?.prototype) continue;
    const desc = Object.getOwnPropertyDescriptor(Ctor.prototype, 'src');
    if (!desc?.set) continue;
    Object.defineProperty(Ctor.prototype, 'src', {
      configurable: true,
      enumerable: desc.enumerable,
      get: desc.get,
      set(val) {
        return desc.set.call(this, rewriteVfsUrlToBlob(val));
      },
    });
  }

  // Fallback 3: window.Audio Proxy preserving `instanceof Audio` and `instanceof HTMLAudioElement`
  if (typeof window.Audio === 'function') {
    const OrigAudio = window.Audio;
    window.Audio = new Proxy(OrigAudio, {
      construct(Target, args, newTarget) {
        if (args.length > 0 && args[0] !== undefined) {
          const nextArgs = [rewriteVfsUrlToBlob(args[0]), ...args.slice(1)];
          return Reflect.construct(Target, nextArgs, newTarget);
        }
        return Reflect.construct(Target, args, newTarget);
      },
    });
  }

  // Fallback 4: Element.prototype.setAttribute / setAttributeNS for VFS URLs
  const origSetAttr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function vfsSetAttribute(name, value) {
    if (typeof name === 'string' && VFS_ATTRS.has(name.toLowerCase()) && typeof value === 'string' && value.startsWith(prefix)) {
      return origSetAttr.call(this, name, rewriteVfsUrlToBlob(value));
    }
    return origSetAttr.call(this, name, value);
  };

  const origSetAttrNS = Element.prototype.setAttributeNS;
  Element.prototype.setAttributeNS = function vfsSetAttributeNS(ns, name, value) {
    if (typeof name === 'string' && VFS_ATTRS.has(name.toLowerCase()) && typeof value === 'string' && value.startsWith(prefix)) {
      return origSetAttrNS.call(this, ns, name, rewriteVfsUrlToBlob(value));
    }
    return origSetAttrNS.call(this, ns, name, value);
  };

  return {
    hasFile(relPath) {
      return files.has(normalizeRel(relPath));
    },
    resolve: resolveRel,
    revokeAll() {
      for (const u of blobUrls.values()) {
        try { URL.revokeObjectURL(u); } catch { /* ignore */ }
      }
      blobUrls.clear();
      CourseSourceManager.unregisterResolver(bundleId);
    },
  };
}
