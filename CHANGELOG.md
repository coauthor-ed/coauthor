# Changelog

Notable changes to the CoAuthor web app (`coauthor-ed/coauthor`).

## 2026-12-12 (sw v453)

### Fixed
- **Full-width simulation sizing in phone landscape mode (`content-block@1`)**: Enabled `_focusFit()` for `simulation.fullWidth` stages on short-landscape viewports (with a 240 px width floor and tightened short-landscape vertical margin/gap) so full-width cold opens and games fit completely inside the viewport without scrolling.
- **Offline caching of simulation-referenced narration audio and media (`OfflinePrefetcher`)**: Extended `parseModule()` and `Run.module()` to discover bundle-relative `media|audio|narration/...` image and audio paths referenced in course simulation modules and prefetch them through the service worker so voiced character narration works offline.
- **Overlapping simulation/audio race on rapid re-renders (`LessonEngine`, `content-block@1`)**: Added `_destroyed` and `_renderSeq` guards around `LessonEngine.init()` / `_render()` / `destroy()` and pre-mount host/connection checks in `content-block._mountSimulation()` so concurrent renders can never stack two blocks or play overlapping voice tracks.

### Changed
- **Service worker**: Updated shell cache to `coauthor-shell-v453`.

## 2026-12-12 (sw v451)

### Added
- **Opt-in completion gating for `content-block@1` simulations**: Added `simulation.requireComplete` (default `false`) and a `config.onComplete()` hook that emits `contentblock:sim-complete`, reusing the existing `isAnswered()` / `hasUnansweredQuestion()` skip-confirm funnel across `LessonSession`, `NarrationPacer`, and `#/review` (`sandboxStage.js`).

### Changed
- **Activity skip-confirm dialog & sandbox keyboard guard**: Updated the skip-confirm dialog copy in `LessonSession` to read naturally for games and activities (`"Skip This Activity?"`), synced Story mode's `Skip`/`Next` aria-label, and guarded `sandboxStage.js` key forwarding while a `<dialog>` is open.
- **Service worker**: Updated shell cache to `coauthor-shell-v451`.

## 2026-12-11 (sw v450)

### Added
- **Revamped home shelf (`HomeDashboard`, `shelfModel`, `src/ui/components/shelf/*`)**: Redesigned the student home screen with structured shelf tiles, covers, artwork, filter bar, and a dedicated question-bank picker (`BankPicker`).

### Changed
- **HiDPI & full-width Canvas simulations**: Added HiDPI and full-width Canvas scaling (`CanvasSimulation`, `SimScene`), yielded game keys cleanly, and fitted `fullWidth` stages across lesson, preview, and sandbox views.
- **Comic Focus & Focus mode fixes**: Unified comic Focus behavior across `#/review`, `#/taste`, and lesson playback (`comicLook`, `content-block`, `sandboxStage`, `TasteView`), and fixed Focus mode, test session (`TestEngine`, `TestSession`), shelf/home, and loading indicator issues.
- **Service worker**: Updated shell cache to `coauthor-shell-v450` and added the new shelf modules to `SHELL_ASSETS`.

## 2026-12-10 (sw v449)

### Added
- **Socratic episode block (`socratic-episode@1`)**: Interactive multi-probe teaching episodes with misconception-targeted diagnostic feedback, exhausted-probe coaching, linked simulation hosts, numeric answer checking, and skill mastery tracking (`SkillService`, `SkillSheet`).
- **Opaque-origin sandbox for `#/taste` and `#/review`**: Dedicated `sandbox.html` entrypoint (`sandbox="allow-scripts"`) with an in-memory virtual filesystem, Acorn-based ES module rewriting (`vendor/acorn.js`), strict `postMessage` protocol validation, opaque-origin runtime/storage guards, and parent CacheStorage relay for the local semantic model.
- **Zero-install draft course review (`#/review`)**: Open local ZIP course bundles in the browser with slide-pinned review notes, trust gates, and ZIP bomb limits.
- **Simulation kit expansion**: New reusable domain-specific Canvas/SVG/3D simulation kit modules across Physics (circuits, optics, wave optics, fields, fluids/thermo, particles, energy diagrams), Chemistry (chem lab, reactions, structures, electrochemistry, chromatography/spectroscopy, periodic table, vendored `smiles-drawer`), Biology/Biotech (cell division, genetics, membranes, molecular biology, pathways, bioreactors), Maths (3D solids/space, vectors, matrices, function plots, circles, unit circle, trees), Computer Science (code trace, data structures, data tables, networks), and Earth/Geography (topography, atmosphere/ocean, remote sensing, SVG maps).

### Changed
- **Full-viewport `#/taste` experience**: Redesigned `#/taste` with a slim top bar, clickable progress pills, persistent Add Course action, auto-Focus mode on small viewports, and unified `<narration-strip>` controls inside the sandbox.
- **Layout, focus mode, and action bar fixes**: Improved focus mode / narration layout and synchronized Skip/Next action bar state for self-answering blocks and questions (`poe-predict` two-tier reasons, `semantic-descriptive` v1/v2).
- **Service worker**: Updated shell cache to `coauthor-shell-v449` and removed the legacy same-origin preview bridge cache.

## 2026-11-30 (sw v438)

- Updated student runtime, guides, simulation kit, and offline precache list for the November release.

## 2026-11-18 (sw v266)

- Added feedback pack and runtime fixes.

## 2026-11-13 (sw v237)

- Published author guides and fixed guide link resolution.
- Added smoother page turns, offline availability indicators, loading states, feedback re-post, social preview metadata, and video sizing fixes.

## 2026-11-09

- Initial public release of CoAuthor.
- Added service worker caching for course repos hosted on the same origin.
