export class Router {
  constructor() {
    this.routes = {
      '/': 'home',
      '/discover': 'discover-view',
      '/parent': 'parent-dashboard',
      '/test-dashboard': 'test-dashboard',
      '/welcome': 'landing-view',
      '/start': 'onboarding-flow',
      '/guides': 'guides-index'
    };
  }

  init() {
    // Back/Forward across a fine-grained pushState/replaceState entry (see
    // LessonSession/TestSession's own `_syncUrl()`) fires `popstate`, never
    // `hashchange` — so listening for `popstate` too is required for the
    // browser Back button to work while navigating within a single lesson/
    // test. Some browsers also fire `popstate` *and* `hashchange` for the
    // same plain `location.hash = ...` traversal (still used, unchanged, for
    // module/lesson/test-root transitions) — `_scheduleHandleRoute()` below
    // coalesces same-tick double fires into one dispatch.
    //
    // Deliberately NOT a "skip if the hash equals what I last saw" guard:
    // `_syncUrl()`'s own pushState/replaceState calls change `location.hash`
    // without this class ever finding out, so any such remembered value goes
    // stale the moment a lesson/test writes its own URL — a later Back
    // landing back on that exact string would then be silently swallowed.
    // Coalescing by event tick has no such memory to go stale.
    window.addEventListener('hashchange', () => this._scheduleHandleRoute());
    window.addEventListener('popstate', () => this._scheduleHandleRoute());
    if (document.readyState === 'complete' || document.readyState === 'interactive') {
      setTimeout(() => this.handleRoute(), 0);
    } else {
      window.addEventListener('load', () => this.handleRoute());
    }
  }

  _scheduleHandleRoute() {
    if (this._routeScheduled) return;
    this._routeScheduled = true;
    queueMicrotask(() => {
      this._routeScheduled = false;
      this.handleRoute();
    });
  }

  handleRoute() {
    let hash = window.location.hash.slice(1) || '/';
    const [pathPart, queryPart] = hash.split('?');
    const urlParams = new URLSearchParams(queryPart || '');

    let matchedRoute = pathPart;
    let params = {};

    // Simple dynamic route matching
    if (pathPart.startsWith('/lesson/')) {
      matchedRoute = 'lesson-session';
      params.id = pathPart.slice(8);
      params.module = urlParams.get('module');
      // Deep-link position within the lesson — see LessonSession.js/
      // LessonEngine.js for how these seed/override resumed progress.
      params.block = urlParams.get('block');
      params.beat = urlParams.get('beat');
      params.node = urlParams.get('node');
      params.blockRef = urlParams.get('blockRef');
    } else if (pathPart.startsWith('/module/')) {
      matchedRoute = 'module-dashboard';
      params.id = pathPart.slice(8);
    } else if (pathPart.startsWith('/course/')) {
      // A several-module course bundle's own page (CourseDashboard.js); id
      // is the bundle id.
      matchedRoute = 'course-dashboard';
      params.id = decodeURIComponent(pathPart.slice(8));
    } else if (pathPart.startsWith('/test/')) {
      matchedRoute = 'test-session';
      params.id = pathPart.slice(6);
      params.item = urlParams.get('item');
      params.review = urlParams.get('review');
    } else if (pathPart.startsWith('/check/')) {
      // The 2-minute chapter check (C1): #/check/<bundleId>/<chapterId>. A
      // chapterId may hold a '/' (course-local, e.g. 'x/ch1'), so everything
      // after the bundle id is the chapter. CheckView builds the check, then
      // opens it as a practice test in TestSession.
      matchedRoute = 'check-view';
      const [b, ...rest] = pathPart.slice(7).split('/');
      params.bundleId = decodeURIComponent(b || '');
      params.chapterId = decodeURIComponent(rest.join('/'));
    } else if (pathPart.startsWith('/preview/')) {
      // Standalone block/question preview — no lesson/test wrapper. `id` is
      // a bundle-relative-or-absolute content path, same convention
      // lesson/test ids already use (see ContentPreview.js), e.g.
      // "courses/<bundleId>/blocks/L01/blk-l01-s01.json".
      matchedRoute = 'content-preview';
      params.id = pathPart.slice(9);
      // Same `beat` deep-link param /lesson/ already supports (LessonEngine's
      // opts.beatIndex) — jumps a progressive-disclosure block straight to
      // that beat on mount instead of the default first-beat start.
      params.beat = urlParams.get('beat');
      // The landing page's "Two ways to read" frame: force a lesson mode for
      // this preview only (?mode=classic|story) and drop the app chrome
      // (?embed=1). The iframe is its own document, so neither leaks out.
      // ?look= is the deprecated spelling of ?mode= (a look is now the whole
      // visual identity, LookManager); still read for old links.
      params.mode = urlParams.get('mode') || urlParams.get('look');
      params.embed = urlParams.get('embed');
    } else if (pathPart.startsWith('/guides/')) {
      // One guide (docs/sprints/completed/landing-page-and-guides.md); `h` deep-
      // links to a heading inside it.
      matchedRoute = 'guide-view';
      params.slug = decodeURIComponent(pathPart.slice(8));
      params.h = urlParams.get('h');
    } else if (pathPart.startsWith('/discover/')) {
      // A Discover store page (Q-47): bundle/<id> or module/<id>.
      matchedRoute = 'discover-view';
      params.id = pathPart.slice(10);
    } else if (pathPart === '/practice' || pathPart.startsWith('/practice/')) {
      // Q-94 practice as a game (the Lamp Trail; plain: Daily review):
      // #/practice/<screen>[?k=v]. Screen names are checked by PracticeView.
      matchedRoute = 'practice-view';
      params.screen = pathPart.slice(10) || '';
      params.query = Object.fromEntries(urlParams.entries());
    } else if (pathPart === '/add') {
      // One-step add from a shared link or a course landing page (Q-53b):
      // #/add?src=<bundle base URL>[&module=<module JSON id>]. Raw strings
      // here; AddCourseView checks them before any use.
      matchedRoute = 'add-course';
      params.src = urlParams.get('src');
      params.module = urlParams.get('module');
    } else if (pathPart === '/taste') {
      // A few real slides of a module before adding it (P-150):
      // #/taste?src=<bundle base URL>&module=<module id>[&lesson=<id>]. Raw
      // strings; TasteView checks them before any use.
      matchedRoute = 'taste-view';
      params.src = urlParams.get('src');
      params.module = urlParams.get('module');
      params.lesson = urlParams.get('lesson');
    } else if (pathPart === '/review') {
      // Zero-install draft preview & review (#/review[?embed=1 | ?opener=1]):
      // accepts a Canvas postMessage bundle or a dropped .zip / folder, mounts
      // into an opaque-origin <sandbox-frame> VFS, and provides slide-pinned notes.
      matchedRoute = 'review-view';
      params.embed = urlParams.get('embed');
      params.opener = urlParams.get('opener');
    } else if (pathPart === '/a') {
      // A teacher's homework link (P-141 WP2): #/a?z=<payload> opens it,
      // #/a?id=<assignmentId>[&again=1] reopens the saved row. Raw strings;
      // AssignmentView decodes and checks them. No child profile needed to open.
      matchedRoute = 'assignment-view';
      params.z = urlParams.get('z');
      params.id = urlParams.get('id');
      params.again = urlParams.get('again');
    } else if (pathPart === '/slip') {
      // A student's result slip QR (P-141 WP2): #/slip?s=1<payload>. Raw
      // string; SlipIntakeView reads it (readSlipQr).
      matchedRoute = 'slip-intake';
      params.s = urlParams.get('s');
    } else if (pathPart === '/teach' || pathPart.startsWith('/teach/')) {
      // Teach (P-141 WP3, A10): #/teach (saved assignments), #/teach/new,
      // #/teach/edit/<assignmentId>. No child profile needed. Raw strings;
      // TeachView checks them.
      matchedRoute = 'teach-view';
      const [screen, ...rest] = pathPart.slice(7).split('/');
      params.screen = screen || '';
      params.id = decodeURIComponent(rest.join('/'));
    } else if (pathPart === '/approve') {
      // A child's "Open here" link, tapped on the parent's device
      // (parentLock.js, approval by link): #/approve?d=<device>&r=<request>&c=<challenge>.
      // Raw strings here; ApproveLinkView checks them (parseApprove).
      matchedRoute = 'approve-link';
      params.d = urlParams.get('d');
      params.r = urlParams.get('r');
      params.c = urlParams.get('c');
    } else {
      matchedRoute = this.routes[pathPart] || 'not-found';
      if (matchedRoute === 'guides-index') params.for = urlParams.get('for');
    }
    
    const searchParams = new URLSearchParams(window.location.search);
    if (searchParams.get('preview') === 'true' || urlParams.get('preview') === 'true') {
      params.preview = 'true';
    }

    // Dispatch event for AppShell to pick up
    window.dispatchEvent(new CustomEvent('route-changed', {
      detail: { route: matchedRoute, params }
    }));
  }
}
