/* global customElements */
/**
 * sandboxBoot.js — classic (`crossorigin`) bootstrap for `sandbox.html`.
 *
 * Runs inside `<iframe sandbox="allow-scripts">` (`self.origin === 'null'`)
 * BEFORE any ES module loads so it can:
 *   1. Hook `customElements.define('math-field', ...)` to stub
 *      `window.mathVirtualKeyboard` before MathLive attempts a cross-frame
 *      `window.top.postMessage(..., 'null')` SyntaxError.
 *   2. Receive `init` from `SandboxFrame.js`, apply Layer-2 narrowing CSP,
 *      and (for `#/review` VFS bundles) rewrite all `.js`/`.mjs` files with
 *      Acorn before injecting the SINGLE `<script type="importmap">`.
 *   3. Dynamically import `sandboxStage.js` via `new URL(..., APP_BASE).href`.
 */
(function () {
  'use strict';

  var NS = 'coauthor:sandbox:v1';
  var APP_BASE = new URL('./', window.location.href).href;
  var VFS_ORIGIN = 'https://coauthor-vfs.invalid';

  // Must stay identical to src/core/importMapDef.js (enforced by test/unit/importMapSync.test.mjs).
  var ENGINE_IMPORT_MAP = {
    'lit': './vendor/lit.js',
    'idb': './vendor/idb.js',
    'core/': './src/core/',
    'registry/': './src/registry/',
    'blocks/': './src/plugins/blocks/',
    'questions/': './src/plugins/questions/',
    'simulations/base/': './src/simulations/base/',
    'vendor/': './vendor/',
  };

  var channelId = null;
  var booted = false;

  function postParent(type, payload) {
    try {
      var msg = Object.assign({ ns: NS, type: type }, payload || {});
      if (channelId) msg.channelId = channelId;
      window.parent.postMessage(msg, '*');
    } catch (_) { /* ignore */ }
  }

  // Forward uncaught runtime errors to parent once channelId is established.
  window.addEventListener('error', function (ev) {
    if (!channelId) return;
    postParent('error', {
      phase: 'runtime',
      message: String(ev.message || (ev.error && ev.error.message) || 'Unknown sandbox error').slice(0, 800),
      file: ev.filename ? String(ev.filename).slice(0, 240) : '',
    });
  });

  window.addEventListener('unhandledrejection', function (ev) {
    if (!channelId) return;
    var r = ev.reason;
    postParent('error', {
      phase: 'rejection',
      message: String((r && r.message) || r || 'Unhandled rejection').slice(0, 800),
      file: '',
    });
  });

  // Pre-define window.mathVirtualKeyboard before vendor/mathlive.js evaluates its
  // top-level module body so MathLive never installs VirtualKeyboardProxy
  // (which calls window.top.postMessage(..., 'null') and throws SyntaxError in
  // opaque origins).
  if (!('mathVirtualKeyboard' in window)) {
    try {
      Object.defineProperty(window, 'mathVirtualKeyboard', {
        configurable: true,
        writable: true,
        value: {
          visible: false,
          boundingRect: { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 },
          layouts: [],
          container: null,
          show: function () {},
          hide: function () {},
          executeCommand: function () { return false; },
          addEventListener: function () {},
          removeEventListener: function () {},
          dispatchEvent: function () { return true; },
        },
      });
    } catch (_) { /* ignore */ }
  }

  // Hook customElements.define('math-field', ...) before MathLive loads so
  // fontsDirectory and soundsDirectory are configured before any <math-field> upgrades.
  if (typeof customElements !== 'undefined' && typeof customElements.define === 'function') {
    var origDefine = customElements.define.bind(customElements);
    customElements.define = function (name, ctor, options) {
      if (name === 'math-field' && ctor) {
        try {
          ctor.fontsDirectory = new URL('vendor/fonts/', APP_BASE).href;
          ctor.soundsDirectory = null;
        } catch (_) { /* ignore */ }
      }
      return origDefine(name, ctor, options);
    };
  }

  function appendNarrowingCsp(mode, courseOrigin) {
    var content;
    if (mode === 'fragment') {
      var originToken = '';
      if (typeof courseOrigin === 'string' && /^https?:\/\/[^/\s;,'"]+$/i.test(courseOrigin)) {
        originToken = ' ' + courseOrigin;
      }
      content =
        "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'" + originToken + ';' +
        " connect-src 'self'" + originToken + ';' +
        " img-src 'self' data: https:;" +
        " media-src 'self' https:;";
    } else {
      content =
        "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:;" +
        " connect-src 'self' blob:;" +
        " img-src 'self' data: blob:;" +
        " media-src 'self' data: blob:;" +
        " style-src 'self' 'unsafe-inline' blob:;";
    }
    var meta = document.createElement('meta');
    meta.httpEquiv = 'Content-Security-Policy';
    meta.content = content;
    document.head.appendChild(meta);
  }

  // In #/taste mode, allow Canvas 2D getImageData on CORS-enabled course origins
  // while falling back cleanly if the remote host omits ACAO headers.
  function installCorsImageHook(courseOrigin) {
    if (!courseOrigin || typeof HTMLImageElement === 'undefined') return;
    var desc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (!desc || !desc.set) return;
    var prefix = courseOrigin.replace(/\/$/, '') + '/';
    Object.defineProperty(HTMLImageElement.prototype, 'src', {
      configurable: true,
      enumerable: desc.enumerable,
      get: desc.get,
      set: function (val) {
        var s = String(val == null ? '' : val);
        if (s.indexOf(prefix) === 0 && !this.crossOrigin && !this.__coauthorNoCors) {
          this.crossOrigin = 'anonymous';
          var img = this;
          img.addEventListener('error', function onErr() {
            if (img.__coauthorNoCors) return;
            img.__coauthorNoCors = true;
            img.removeAttribute('crossorigin');
            desc.set.call(img, s);
          }, { once: true });
        }
        return desc.set.call(this, val);
      },
    });
  }

  // Load vendored Acorn as a classic blob script so we never trigger an ES
  // module load before injecting the single <script type="importmap">.
  function loadAcornClassic() {
    var url = new URL('vendor/acorn.js', APP_BASE).href;
    return fetch(url).then(function (res) {
      if (!res.ok) throw new Error('Failed to fetch vendor/acorn.js: ' + res.status);
      return res.text();
    }).then(function (src) {
      var classic = '(function(){\n' + src.replace(/\nexport\s*\{[^}]*\}\s*;?\s*$/, '\nwindow.__coauthorAcornParse = parse;\n') + '\n})();';
      var blobUrl = URL.createObjectURL(new Blob([classic], { type: 'text/javascript; charset=utf-8' }));
      return new Promise(function (resolve, reject) {
        var el = document.createElement('script');
        el.src = blobUrl;
        el.onload = function () {
          URL.revokeObjectURL(blobUrl);
          el.remove();
          var parseFn = window.__coauthorAcornParse;
          try { delete window.__coauthorAcornParse; } catch (_) { window.__coauthorAcornParse = undefined; }
          if (typeof parseFn !== 'function') reject(new Error('Acorn parse function unavailable'));
          else resolve(parseFn);
        };
        el.onerror = function () {
          URL.revokeObjectURL(blobUrl);
          el.remove();
          reject(new Error('Failed to load classic Acorn parser'));
        };
        document.head.appendChild(el);
      });
    });
  }

  function rewriteCourseJs(parse, source, selfUrl) {
    var ast;
    try {
      ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true });
    } catch (_) {
      try {
        ast = parse(source, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true });
      } catch (err) {
        throw err;
      }
    }
    var edits = [];
    var selfLit = JSON.stringify(selfUrl);
    var rewriteStatic = function (node) {
      var src = node && node.source;
      if (!src || src.type !== 'Literal' || typeof src.value !== 'string') return;
      if (/^\.\.?\//.test(src.value)) {
        var resolved = new URL(src.value, selfUrl).href;
        edits.push({ start: src.start, end: src.end, text: JSON.stringify(resolved) });
      }
    };
    var seen = new Set();
    var walk = function (node) {
      if (!node || typeof node.type !== 'string' || seen.has(node)) return;
      seen.add(node);
      if (node.type === 'ImportDeclaration' || node.type === 'ExportAllDeclaration') {
        rewriteStatic(node);
      } else if (node.type === 'ExportNamedDeclaration' && node.source) {
        rewriteStatic(node);
      } else if (node.type === 'ImportExpression' && node.source) {
        edits.push({ start: node.start, end: node.source.start, text: 'globalThis.__coauthorVfsImport(' + selfLit + ',' });
      } else if (node.type === 'MetaProperty' && node.meta && node.meta.name === 'import') {
        edits.push({ start: node.start, end: node.end, text: '({url:' + selfLit + '})' });
      }
      var keys = Object.keys(node);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (k === 'type' || k === 'start' || k === 'end') continue;
        var v = node[k];
        if (Array.isArray(v)) {
          for (var j = 0; j < v.length; j++) {
            if (v[j] && typeof v[j].type === 'string') walk(v[j]);
          }
        } else if (v && typeof v.type === 'string') {
          walk(v);
        }
      }
    };
    walk(ast);
    edits.sort(function (a, b) { return b.start - a.start; });
    var out = source;
    for (var idx = 0; idx < edits.length; idx++) {
      var e = edits[idx];
      out = out.slice(0, e.start) + e.text + out.slice(e.end);
    }
    return out;
  }

  function buildEngineImports() {
    var imports = {};
    var keys = Object.keys(ENGINE_IMPORT_MAP);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      imports[k] = new URL(ENGINE_IMPORT_MAP[k], APP_BASE).href;
    }
    return imports;
  }

  async function handleInit(data) {
    if (booted) return;
    booted = true;
    channelId = data.channelId;

    var mode = data.mode || 'fragment';
    document.documentElement.dataset.theme = data.theme === 'light' ? 'light' : 'dark';
    if (document.body) document.body.dataset.mode = mode;

    appendNarrowingCsp(mode, data.courseOrigin);
    if (mode === 'fragment' && data.courseOrigin) {
      installCorsImageHook(data.courseOrigin);
    }

    var imports = buildEngineImports();
    var jsBlobMap = Object.create(null);

    var vfsFiles = Array.isArray(data.vfsFiles) ? data.vfsFiles : null;
    if (vfsFiles && data.bundleId) {
      var jsEntries = [];
      for (var i = 0; i < vfsFiles.length; i++) {
        var rel = vfsFiles[i][0];
        if (/\.(?:m?js)$/i.test(rel)) jsEntries.push(vfsFiles[i]);
      }
      if (jsEntries.length > 0) {
        var parse = await loadAcornClassic();
        var dec = new TextDecoder('utf-8');
        for (var j = 0; j < jsEntries.length; j++) {
          var relPath = jsEntries[j][0];
          var bytes = jsEntries[j][1];
          var selfUrl = VFS_ORIGIN + '/_course/' + data.bundleId + '/' + relPath;
          try {
            var code = rewriteCourseJs(parse, dec.decode(bytes), selfUrl);
            var blobUrl = URL.createObjectURL(new Blob([code], { type: 'text/javascript; charset=utf-8' }));
            imports[selfUrl] = blobUrl;
            jsBlobMap[selfUrl] = blobUrl;
          } catch (err) {
            postParent('error', {
              phase: 'rewrite',
              message: String((err && err.message) || err).slice(0, 800),
              file: String(relPath).slice(0, 240),
            });
          }
        }
      }
    }

    // Inject the single import map BEFORE the first ES module import().
    var imScript = document.createElement('script');
    imScript.type = 'importmap';
    imScript.textContent = JSON.stringify({ imports: imports });
    document.head.appendChild(imScript);

    window.__coauthorBootConfig = {
      channelId: channelId,
      initData: data,
      jsBlobMap: jsBlobMap,
      appBase: APP_BASE,
      vfsOrigin: VFS_ORIGIN,
    };

    try {
      await import(new URL('src/sandbox/sandboxStage.js', APP_BASE).href);
    } catch (err) {
      postParent('error', {
        phase: 'stage-import',
        message: String((err && err.message) || err).slice(0, 800),
        file: 'src/sandbox/sandboxStage.js',
      });
    }
  }

  window.addEventListener('message', function onBootMsg(ev) {
    if (ev.source !== window.parent) return;
    var data = ev.data;
    if (!data || data.ns !== NS) return;
    if (data.type === 'init' && typeof data.channelId === 'string' && data.channelId) {
      window.removeEventListener('message', onBootMsg);
      handleInit(data);
    }
  });

  postParent('boot-ready', { protocol: NS });
})();
