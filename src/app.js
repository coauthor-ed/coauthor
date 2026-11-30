import { appUrl } from './core/basePath.js';
import { InstallPrompt } from './core/InstallPrompt.js';
import { isHomeHash, hasDatabase, isReturning, landingConfig, prefetchCard, firstWarmSettled } from './ui/first/firstVisit.js';

// Two boots (landing revamp):
// a new visitor on the home route gets <first-screen> WITHOUT AppShell (fast
// first card), and the full app boots the moment they leave home (Show me
// around, Continue in the actual lesson, any link). Everyone else (a
// returning learner, a console, a teaching phone, any deep link or preview)
// boots the full app at once, exactly as before. AppShell, Router and
// UpdateManager are dynamic imports inside bootFull() for that reason.

// preview=true is checked ahead of the SW registration below (not just by
// ContentLoader/LessonEngine/TestEngine, which each check it independently
// for their own reasons) because sw.js's own /content/ and cross-origin
// fetch handling is stale-while-revalidate BY DESIGN (see that file's own
// comment): it serves whatever's already cached immediately and only
// refreshes the cache in the background, for a real student's repeat-visit
// performance. That is exactly backwards for previewing draft content — an
// agent fixing a simulation bug and reloading the same preview URL needs
// the file that's on disk right now, not a cached copy from before the fix.
const isPreviewSession = window.location.search.includes('preview=true') || window.location.hash.includes('preview=true');

if ('serviceWorker' in navigator && isPreviewSession) {
  {
    // Deliberately does NOT call reg.unregister() here (an earlier version
    // of this file did). That relied on unregister() leaving an
    // already-loading page's SW control alone per spec — a nuance that
    // can't be verified from here and, in practice, left Full Preview's
    // iframe (a brand-new navigation created and controlled at the moment
    // this very script runs) unable to reliably load anything only
    // reachable through the SW's cache (see preview.js's
    // prewarmMediaCache() / sw.js's BRIDGE_CACHE) — the one thing
    // Full Preview actually needs from the SW. Clearing the caches below
    // (everything except the provider-bridge bucket) already gets the
    // "never serve a stale locally-edited file" guarantee this block
    // exists for — an emptied cache forces a fresh network fetch on next
    // request regardless of which SW instance serves it, so keeping the
    // registration intact costs nothing and removes the ambiguity.
    if ('caches' in window) {
      // Every coauthor-* bucket except 'coauthor-bridge-v1', not just
      // content/assets — coauthor-shell-* (sw.js's CACHE_NAME) is
      // cache-FIRST, not stale-while-revalidate, for /src/ and /vendor/,
      // which also dynamically caches any lazily-import()ed module under
      // /src/ — including a generic, engine-bundled simulation scene at
      // /src/simulations/<subject>/Foo.js (as opposed to a course-bundle-
      // owned one under /content/courses/.../simulations/, already covered
      // by coauthor-content-*). Left out of the original fix for this same
      // reason previewing was added in the first place: an agent's fix to
      // exactly that kind of scene would still never show up.
      //
      // 'coauthor-bridge-v1' is the one deliberate exception: authoring-app
      // (preview.js's prewarmMediaCache()) writes a course-bundle
      // simulation scene there — read moments earlier via the actively
      // connected provider (GitHub/registered-root/Local Files) — as the
      // *only* way that content is reachable by a same-origin fetch/import()
      // at all, since no real file exists at that same-origin path to serve
      // it from. Full Preview's iframe navigates to a `?preview=true` URL
      // right after that prewarm runs; wiping this bucket the same way as
      // the others would destroy the entry before the plugin's own
      // import() ever gets to use it, and — unlike every other bucket here —
      // there is no "fresher" version a real network fetch could produce to
      // replace it with, so preserving it can never serve genuinely stale
      // content the way preserving CONTENT_CACHE would.
      caches.keys().then((keys) => {
        keys.filter((k) => k.startsWith('coauthor-') && k !== 'coauthor-bridge-v1').forEach((k) => caches.delete(k));
      });
    }
  }
}

// The real (non-preview) SW registration, update listener and persistent
// storage request. On a new visitor's first screen it waits until the first
// two poster cards are deep-warmed (D55), so the precache never competes
// with them and a second visit is fast and offline.
// Also called once from bootFirst() (D55), at idle after the first two deep
// warm-ups; the flag keeps a later bootFull() from registering twice.
let swRegistered = false;
function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || isPreviewSession || swRegistered) return;
  swRegistered = true;
  const run = () => {
    navigator.serviceWorker.register(appUrl('sw.js'))
      .then(registration => {
        console.log('SW registered: ', registration);
      })
      .catch(registrationError => {
        console.log('SW registration failed: ', registrationError);
      });

    // Was dead code — defined but never called anywhere in src/ (only
    // UpdateManager.applyUpdate() was, from UpdateToast.js). Without this,
    // `sw.js`'s update-available broadcast and updatefound/statechange are
    // never listened for, so a fix shipped after a student has already
    // loaded the app can never reach them (cross-device-sync sprint,
    // Stage 3 — promoted from housekeeping to blocking for exactly that
    // reason once public hosting is the point of shipping at all).
    import('./core/UpdateManager.js').then(({ UpdateManager }) => UpdateManager.init()).catch((e) => console.warn('[boot] UpdateManager:', e));

    askPersistWhenCommitted();
  };
  if (document.readyState === 'complete') run();
  else window.addEventListener('load', run, { once: true });
}

// Persistent storage (D59, 15-audit #5): not on the first screen and not in
// a try lesson. There the profile is an unnamed auto one, Firefox opens a
// permission prompt on the first tap, and a refusal toast covers slide 1.
// Ask once the visitor goes somewhere that keeps real progress: a real
// lesson (Continue), the shelf of the full app, Discover or the parent area.
const TRY_LESSON_RE = /coauthor-showcase\/lessons\/try-/;
let persistAsked = false;
function persistMomentNow() {
  const h = String(window.location.hash || '');
  if (TRY_LESSON_RE.test(h) || /^#\/try\//.test(h)) return false;
  if (isHomeHash(h)) return !firstBooted;
  return true;
}
function askPersistWhenCommitted() {
  if (persistAsked) return;
  if (persistMomentNow()) { requestPersistentStorage(); return; }
  const onHash = () => {
    if (!persistMomentNow()) return;
    window.removeEventListener('hashchange', onHash);
    requestPersistentStorage();
  };
  window.addEventListener('hashchange', onHash);
}
function requestPersistentStorage() {
  if (persistAsked) return;
  persistAsked = true;
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().then(isPersisted => {
      console.log(`Storage persisted: ${isPersisted}`);
      // A refusal used to be visible only in devtools — the difference
      // between durable storage and silent eviction under storage
      // pressure was invisible to parent and student alike.
      if (!isPersisted) {
        import('./core/EventBus.js').then(({ EventBus }) => EventBus.emit('ui:toast', {
          icon: '⚠️',
          text: 'This device may clear saved progress under low storage. Consider freeing up space.',
        }));
      }
    }).catch(() => {});
  }
}

// Preview bootstrap: ?remoteManifestUrl=<url> registers that bundle's
// baseUrl for this tab only (CourseSourceManager.registerEphemeral(), never
// persisted to IndexedDB — see its own doc comment for the tradeoffs), so
// `#/lesson/courses/<bundleId>/...` and `#/preview/courses/<bundleId>/...`
// deep links can resolve content from a bundle that was never registered
// via the Settings UI's addSource() flow — a content-repo-template checkout
// served over HTTP, a teammate's LAN box. Must finish before Router.init()
// ever dispatches a route, so it's awaited here, ahead of that call — the
// first content fetch a route triggers needs the mapping already in place.
async function bootstrapEphemeralPreviewSource() {
  const remoteManifestUrl = new URLSearchParams(window.location.search).get('remoteManifestUrl');
  if (!remoteManifestUrl) return;
  try {
    const { CourseSourceManager } = await import('./core/CourseSourceManager.js');
    await CourseSourceManager.registerEphemeralFromManifestUrl(remoteManifestUrl);
  } catch (e) {
    console.error('[preview] Could not register remote preview source:', e);
  }
}

// Preview only: ?reviewApi=<kit url> loads the content kit's review bar (approve / notes / live reload), served by the kit
// (content-repo-template tools/operator/preview.mjs). Never runs outside preview mode; a failure only logs.
(function loadReviewBar() {
  if (!isPreviewSession) return;
  const api = new URLSearchParams(window.location.search).get('reviewApi');
  if (!api || !/^https?:\/\//.test(api)) return;
  // The ?t= keeps sw.js's stale-while-revalidate cross-origin cache from serving a previous kit version of the bar.
  import(`${api.replace(/\/$/, '')}/review-bar.js?t=${Date.now()}`).catch((e) => console.warn('[preview] review bar not loaded:', e));
})();

// Chrome offers the install once, early: keep it for the add-course page (Q-53b).
InstallPrompt.start();
// Dynamic, not static: ShowcaseService pulls CourseSourceManager -> ProgressStore -> 16 migrations -> idb,
// six import levels that a static import made every boot path wait on before any code ran (02f).
const showcaseReady = import('./core/ShowcaseService.js').then((m) => m.registerShowcaseSource())
  .catch((e) => console.warn('[boot] showcase source not registered:', e?.message));

let fullBooted = false;
async function bootFull() {
  if (fullBooted) return;
  fullBooted = true;
  const [{ AppShell }, { Router }] = await Promise.all([import('./ui/AppShell.js'), import('./ui/Router.js')]);
  if (!customElements.get('app-shell')) customElements.define('app-shell', AppShell);
  registerServiceWorker();
  await showcaseReady;
  await bootstrapEphemeralPreviewSource();
  const router = new Router();
  router.init();
  const appContainer = document.getElementById('app');
  appContainer.replaceChildren(document.createElement('app-shell'));
}

// Leaving the first screen loads the full app shell and a heavier page
// (#/welcome, Discover, onboarding): Quill waits on screen from the tap
// until AppShell says the page is drawn ('view:shown'), capped at 20 s.
function navLoaderLabel(hash = window.location.hash) {
  if (/^#\/welcome/.test(hash)) return 'Getting the tour ready';
  if (/^#\/discover/.test(hash)) return 'Opening the course library';
  if (/^#\/(start|parent)/.test(hash)) return 'Getting set up';
  return 'Loading';
}
function showNavLoader() {
  if (document.getElementById('nav-loader')) return;
  const wrap = document.createElement('div');
  wrap.id = 'nav-loader';
  wrap.setAttribute('role', 'status');
  wrap.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:var(--bg-base);color:var(--text-muted);';
  const loader = document.createElement('quill-loader');
  loader.setAttribute('size', '96');
  loader.setAttribute('label', navLoaderLabel() + '...');
  wrap.appendChild(loader);
  document.body.appendChild(wrap);
  import('./ui/components/QuillLoader.js').catch(() => {});
  let done = false;
  const hide = () => {
    if (done) return;
    done = true;
    wrap.remove();
  };
  setTimeout(hide, 20000);
  import('./core/EventBus.js').then(({ EventBus }) => {
    const off = () => { hide(); EventBus.off('view:shown', off); };
    EventBus.on('view:shown', off);
  }).catch(hide);
}

let firstBooted = false;
async function bootFirst() {
  firstBooted = true;
  // v2 poster wall (D48): nothing heavy before a tap; FirstScreen warms the try lessons at idle.
  await Promise.all([import('./ui/first/FirstScreen.js'), showcaseReady]);
  document.getElementById('app').replaceChildren(document.createElement('first-screen'));
  firstWarmSettled().then(() => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(registerServiceWorker, { timeout: 3000 });
    else setTimeout(registerServiceWorker, 200);
  });
  const onHash = () => {
    if (isHomeHash()) return;
    window.removeEventListener('hashchange', onHash);
    showNavLoader();
    bootFull();
  };
  window.addEventListener('hashchange', onHash);
}

async function isNewVisitor() {
  if (isPreviewSession || !isHomeHash()) return false;
  if (new URLSearchParams(window.location.search).has('remoteManifestUrl')) return false;
  // A device with a database is probably returning: start fetching the shell now.
  if ((await hasDatabase()) !== false) import('./ui/AppShell.js').catch(() => {});
  try {
    return !(await isReturning());
  } catch (e) {
    console.warn('[boot] first-visit check failed, booting the full app:', e);
    return false;
  }
}

// Embed route #/try/<cardId> (org site iframe, brief 02e item 5): one first-screen card, slim
// path like the first screen (no AppShell, no SW registration) for every device.
function tryCardId(hash = window.location.hash) {
  const m = /^#\/try\/([a-z0-9-]+)(?:\?|$)/i.exec(String(hash || ''));
  return m ? m[1] : '';
}

async function bootTry(id) {
  landingConfig().then((cfg) => prefetchCard((cfg.cards || []).find((c) => c?.id === id)?.item)).catch(() => {});
  await Promise.all([import('./ui/first/TryCard.js'), showcaseReady]);
  const el = document.createElement('try-card');
  el.setAttribute('card-id', id);
  document.getElementById('app').replaceChildren(el);
  const onHash = () => {
    if (tryCardId()) return;
    window.removeEventListener('hashchange', onHash);
    bootFull();
  };
  window.addEventListener('hashchange', onHash);
}

// The full app and the first screen have no try route: arriving at one from them reloads into the slim path.
let tryBooted = false;
window.addEventListener('hashchange', () => { if (!tryBooted && tryCardId() && !isPreviewSession) window.location.reload(); });

if (tryCardId() && !isPreviewSession) { tryBooted = true; await bootTry(tryCardId()); }
else if (await isNewVisitor()) await bootFirst();
else await bootFull();
