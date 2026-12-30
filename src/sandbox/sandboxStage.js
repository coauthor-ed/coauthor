/**
 * sandboxStage.js — ESM stage controller running inside `sandbox.html`.
 *
 * Supports all three playback modes:
 *   - `fragment` (#/taste): mounts `<lesson-fragment>` in-place, reporting
 *     `fragment-state` and handling `step` (`advanceStep` / `retreatStep`).
 *   - `lesson` (#/review): mounts a single reused `<lesson-session>` element
 *     (preserving `_pendingStartAtEnd` across `"Previous lesson"` navigation),
 *     renders the sticky `Autoplay` strip, and forwards `position` + `lesson-mode`.
 *   - `test` (#/review): mounts `<test-session>` with `Previous` / `Next` /
 *     `Submit` in the same sticky session strip.
 */
import { EventBus } from 'core/EventBus.js';
import { ThemeManager } from 'core/ThemeManager.js';
import { LookManager } from 'core/LookManager.js';
import { LessonModeManager } from 'core/LessonModeManager.js';
import { CourseSourceManager } from 'core/CourseSourceManager.js';
import { setParentVendorAssetRequester } from 'core/runtimeEnv.js';

const NS = 'coauthor:sandbox:v1';

const cfg = window.__coauthorBootConfig;
try { delete window.__coauthorBootConfig; } catch { window.__coauthorBootConfig = undefined; }

if (!cfg || !cfg.channelId) {
  throw new Error('[sandboxStage] Missing boot config');
}

const { channelId, initData, jsBlobMap, vfsOrigin } = cfg;
const mode = initData.mode || 'fragment';
const stageRoot = document.getElementById('stage-root');
const stripEl = document.getElementById('session-strip');
const focusBarEl = document.getElementById('focus-bar');

function post(type, payload = {}) {
  try {
    window.parent.postMessage({ ns: NS, channelId, type, ...payload }, '*');
  } catch { /* ignore */ }
}

// ── Parent CacheStorage relay for the 5 allowlisted MiniLM files ─────────────
let _vendorReqId = 1;
const _vendorPending = new Map();

setParentVendorAssetRequester((relPath) => new Promise((resolve) => {
  const reqId = _vendorReqId++;
  const timer = setTimeout(() => {
    _vendorPending.delete(reqId);
    resolve(null);
  }, 30000);
  _vendorPending.set(reqId, (res) => {
    clearTimeout(timer);
    resolve(res);
  });
  post('fetch-vendor-asset', { reqId, relPath });
}));

// ── Theme, Look, and Classic/Story mode ──────────────────────────────────────
ThemeManager.setTheme(initData.theme === 'light' ? 'light' : 'dark');
LookManager.init();
if (typeof initData.look === 'string' && initData.look) {
  LookManager.setCourseLook(initData.look);
}
LessonModeManager.init();
if (initData.lessonMode === 'classic' || initData.lessonMode === 'story') {
  LessonModeManager.setMode(initData.lessonMode);
}

function emitLessonMode(info) {
  const lessonMode = info?.mode || LessonModeManager.getMode();
  const forced = Boolean(info?.forced ?? LessonModeManager.isForced());
  const switchable = typeof info?.switchable === 'boolean'
    ? info.switchable
    : (!forced && (typeof LessonModeManager.isSwitchable === 'function' ? LessonModeManager.isSwitchable() : true));
  post('lesson-mode', { lessonMode, forced, switchable });
}

EventBus.on('lesson-mode:changed', (info) => emitLessonMode(info));

// ── Unified sticky session strip & --appbar-offset ───────────────────────────
function syncAppbarOffset() {
  const h = stripEl && stripEl.classList.contains('visible')
    ? Math.ceil(stripEl.getBoundingClientRect().height)
    : 0;
  document.documentElement.style.setProperty('--appbar-offset', `${h}px`);
  window.dispatchEvent(new Event('appbar-offset-changed'));
}

if (stripEl && typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => syncAppbarOffset()).observe(stripEl);
}

function syncFocusChromeBottom() {
  const h = focusBarEl && focusBarEl.classList.contains('visible')
    ? Math.ceil(focusBarEl.getBoundingClientRect().height)
    : 0;
  document.documentElement.style.setProperty('--lesson-chrome-bottom', `${h}px`);
  window.dispatchEvent(new Event('lesson-chrome-bottom-changed'));
}

if (focusBarEl && typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(() => syncFocusChromeBottom()).observe(focusBarEl);
}

let _lessonNavState = { active: false, autoplay: false, narrated: false };
let _testNavState = { active: false, canGoBack: false, canGoForward: false, isLastQuestion: false };

function renderStrip() {
  if (!stripEl) return;
  stripEl.replaceChildren();
  if (_activeKind === 'lesson' && _lessonNavState.active && !_lessonNavState.narrated) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = _lessonNavState.autoplay ? 'Autoplay: On' : 'Autoplay';
    btn.setAttribute('aria-pressed', _lessonNavState.autoplay ? 'true' : 'false');
    btn.addEventListener('click', () => {
      EventBus.emit('lesson:header-action', { action: 'toggle-autoplay' });
    });
    stripEl.appendChild(btn);
    stripEl.classList.add('visible');
  } else if (_activeKind === 'test' && _testNavState.active) {
    const prev = document.createElement('button');
    prev.type = 'button';
    prev.textContent = 'Previous';
    prev.disabled = !_testNavState.canGoBack;
    prev.addEventListener('click', () => EventBus.emit('test:header-action', { action: 'prev' }));

    const next = document.createElement('button');
    next.type = 'button';
    next.textContent = 'Next';
    next.disabled = !_testNavState.canGoForward;
    next.addEventListener('click', () => EventBus.emit('test:header-action', { action: 'next' }));

    const submit = document.createElement('button');
    submit.type = 'button';
    submit.className = 'primary';
    submit.textContent = 'Submit';
    submit.addEventListener('click', () => EventBus.emit('test:header-action', { action: 'submit' }));

    stripEl.append(prev, next, submit);
    stripEl.classList.add('visible');
  } else {
    stripEl.classList.remove('visible');
  }
  syncAppbarOffset();
}

EventBus.on('lesson:header-nav', (s) => {
  if (!s) return;
  _lessonNavState = { ..._lessonNavState, ...s };
  renderStrip();
});

EventBus.on('test:header-nav', (s) => {
  if (!s) return;
  _testNavState = { ..._testNavState, ...s };
  renderStrip();
});

// ── Mode-specific state ──────────────────────────────────────────────────────
let _activeKind = mode === 'fragment' ? 'fragment' : null;
let _activeBundleId = initData.bundleId || '';
let _activeRef = '';
let _activeModuleRef = '';
let _vfs = null;
let _fragmentEl = null;
let _fragmentSeq = 0;
let _fragmentSlideData = null;
let _fragmentCanBack = false;
let _focusMode = Boolean(initData.focusMode);
let _focusAuto = false;
let _focusFull = false;
let _focusPacer = null;
let _focusCaptionsEl = null;
let _focusStripEl = null;
let _focusSyncSeq = 0;
let _lessonEl = null;
let _testEl = null;

/** Lightweight engine stand-in for NarrationPacer(focus: true) in #/taste fragment mode. */
function makeFragmentEngine() {
  const curEl = () => _fragmentEl?.pluginElement || null;
  return {
    lessonData: { id: 'taste-fragment', blocks: [] },
    narrationPosition() {
      const el = curEl();
      const d = _fragmentSlideData || {};
      const st = el?.stepState?.() || { step: 0, steps: 1, done: true };
      const isSocratic = /^socratic-(?:episode|tutor)@/.test(String(d.type || ''));
      const needsAnswer = isSocratic
        ? (st.done !== false && typeof el?.isAnswered === 'function' && !el.isAnswered())
        : (typeof el?.isAnswered === 'function' ? !el.isAnswered() : typeof el?.evaluate === 'function');
      const workCard = needsAnswer || typeof el?.evaluate === 'function'
        || /^(poe-predict|mini-game|reflection|socratic-episode|socratic-tutor)@/.test(String(d.type || ''));
      const showCard = !workCard && el?.focusCard?.() === true;
      return {
        blockIndex: _fragmentSeq,
        nodeId: null,
        detour: false,
        blockId: d.id ?? `taste-${_fragmentSeq}`,
        step: Number(st.step) || 0,
        steps: Math.max(1, Number(st.steps) || 1),
        stepId: typeof el?.stepId === 'function' ? el.stepId() : null,
        text: typeof el?.stepText === 'function' ? el.stepText({ headings: false }) : '',
        md: typeof el?.stepMarkdown === 'function' ? el.stepMarkdown({ headings: false }) : '',
        heading: typeof el?.stepHeading === 'function' ? el.stepHeading() : '',
        card: workCard || showCard,
        showCard,
        showCues: showCard && el?.focusCardCues?.() === true,
        needsAnswer,
        ask: typeof el?.onAskBeat === 'function' && el.onAskBeat() === true,
        blockType: d.type || null,
      };
    },
    setNarrated(on) { curEl()?.setNarrated?.(on); },
    setAutoplay() {},
    setNarrationPromptHold() {},
    setNarrationReading(on) { curEl()?.setNarrationReading?.(on); },
    narrationPhrase(seg, k) { curEl()?.narrationPhrase?.(seg, k); },
    narrationWord(seg, wi) { curEl()?.narrationWord?.(seg, wi); },
    focusRanges(seg) { return curEl()?.focusRanges?.(seg) || null; },
    fireSceneCue(id) { curEl()?.fireCue?.(id); },
    seekScene(beat, ms, opts) { curEl()?.narrationSeek?.(beat, ms, opts); },
    revealAllSteps() {
      const el = curEl();
      if (el?.onAskBeat?.() === true) return;
      el?.revealAll?.();
    },
    hasUnansweredQuestion() {
      const el = curEl();
      return typeof el?.isAnswered === 'function' ? !el.isAnswered() : false;
    },
    narrationHoldAfterAnswer() {
      const el = curEl();
      return typeof el?.narrationHold === 'function' ? el.narrationHold() !== false : true;
    },
    next() {
      const el = curEl();
      if (typeof el?.advanceStep === 'function' && el.advanceStep()) {
        _focusPacer?.onPosition(_focusPacer.engine.narrationPosition());
        post('fragment-state', { seq: _fragmentSeq, ready: true, beat: readBeat(el), done: false });
        return;
      }
      post('key-edge', { key: 'ArrowRight' });
    },
    seekTo() {},
  };
}

function fragmentStageInfo(seg) {
  const el = _fragmentEl?.pluginElement;
  if (!el) return null;
  const own = el.narrationStage?.(seg);
  if (own) return own;
  const r = el.getBoundingClientRect();
  return r.height > 0
    ? { kind: 'block', stage: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } }
    : null;
}

function syncFocusStripProps() {
  if (!_focusStripEl) return;
  const el = _fragmentEl?.pluginElement;
  const look = LookManager.getLook?.() || initData.look || 'quill';
  const compact = window.innerWidth <= 600 || window.innerHeight <= 500;
  const st = el?.stepState?.();
  _focusStripEl.canBack = _fragmentCanBack || (Number(st?.step) || 0) > 0;
  _focusStripEl.compact = compact;
  _focusStripEl.full = _focusFull;
  _focusStripEl.canFull = !el?.showsOwnWords?.();
  _focusStripEl.noFlag = true;
  _focusStripEl.focusLocked = look === 'comic';
  _focusStripEl.tools = typeof el?.sceneToolsState === 'function' ? el.sceneToolsState() : null;
  _focusStripEl.setAttribute('data-look', look);
  if (_focusCaptionsEl) {
    _focusCaptionsEl.fullText = _focusFull;
    _focusCaptionsEl.menuFull = compact;
    _focusCaptionsEl.setAttribute('data-look', look);
  }
}

function handleFocusAction(e) {
  const { action, rate } = e.detail || {};
  const p = _focusPacer;
  if (!p) return;
  const el = _fragmentEl?.pluginElement;
  if (action === 'prev') {
    const r = p.presenterPrev({ canBack: _focusStripEl?.canBack ?? _fragmentCanBack });
    if (r !== 'handled') {
      if (typeof el?.retreatStep === 'function' && el.retreatStep()) {
        p.onPosition(p.engine.narrationPosition());
        post('fragment-state', { seq: _fragmentSeq, ready: true, beat: readBeat(el), done: false });
      } else {
        post('key-edge', { key: 'ArrowLeft' });
      }
    }
  } else if (action === 'next') {
    const r = p.presenterNext();
    if (r !== 'handled') {
      if (typeof el?.advanceStep === 'function' && el.advanceStep()) {
        p.onPosition(p.engine.narrationPosition());
        post('fragment-state', { seq: _fragmentSeq, ready: true, beat: readBeat(el), done: false });
      } else {
        post('key-edge', { key: 'ArrowRight' });
      }
    }
  } else if (action === 'autoplay') {
    _focusAuto = !p.auto;
    p.setAuto(_focusAuto);
  } else if (action === 'pace' && rate) {
    p.setRate(rate);
  } else if (action === 'continue') {
    p.continueFromWait();
  } else if (action === 'explore-resume') {
    p.resumeExplore?.();
  } else if (action === 'fulltext') {
    _focusFull = !_focusFull;
    syncFocusStripProps();
    p.rephrase?.();
  } else if (action === 'tools') {
    el?.toggleSceneTools?.();
    syncFocusStripProps();
  } else if (action === 'menu') {
    syncFocusStripProps();
  } else if (action === 'read') {
    if ((LookManager.getLook?.() || initData.look) === 'comic') return;
    _focusMode = false;
    stopFragmentFocus();
    post('focus-mode', { focusMode: false });
  }
  syncFocusStripProps();
}

function stopFragmentFocus() {
  _focusSyncSeq += 1;
  if (_focusPacer) {
    try { _focusPacer.setNarrated(false); } catch { /* ignore */ }
    try { _focusPacer.destroy?.(); } catch { /* ignore */ }
    _focusPacer = null;
  }
  if (_focusCaptionsEl) {
    _focusCaptionsEl.remove();
    _focusCaptionsEl = null;
  }
  if (_focusStripEl) {
    _focusStripEl.remove();
    _focusStripEl = null;
  }
  if (focusBarEl) {
    focusBarEl.classList.remove('visible');
    syncFocusChromeBottom();
  }
  const el = _fragmentEl?.pluginElement;
  el?.setFocusMode?.(false);
  el?.setNarrated?.(false);
}

async function applyFragmentFocus() {
  const el = _fragmentEl?.pluginElement;
  if (!_focusMode || !el) {
    stopFragmentFocus();
    return;
  }
  const seq = (_focusSyncSeq += 1);
  const [{ NarrationPacer }] = await Promise.all([
    import('../engines/lesson/NarrationPacer.js'),
    import('../ui/components/NarrationUi.js'),
  ]);
  if (seq !== _focusSyncSeq || !_focusMode || _fragmentEl?.pluginElement !== el) return;

  if (!_focusPacer) {
    const engine = makeFragmentEngine();
    _focusPacer = new NarrationPacer(engine, null, {
      focus: true,
      bus: EventBus,
      auto: _focusAuto,
      phrasing: (seg) => {
        const cur = _fragmentEl?.pluginElement;
        if (_focusFull && !cur?.showsOwnWords?.()) return { whole: true };
        const ranges = cur?.focusRanges?.(seg);
        if (ranges) return { ranges };
        if ((LookManager.getLook?.() || initData.look) === 'comic') return { whole: true };
        const narrow = window.innerWidth <= 600;
        return { shortBeat: 0, longSentence: narrow ? 18 : 25, tail: 0 };
      },
    });
  }
  if (!_focusCaptionsEl) {
    _focusCaptionsEl = document.createElement('narration-captions');
    _focusCaptionsEl.stageInfo = (seg) => fragmentStageInfo(seg);
    _focusCaptionsEl.story = LessonModeManager.getMode() === 'story';
    _focusCaptionsEl.addEventListener('narration-action', handleFocusAction);
    document.body.appendChild(_focusCaptionsEl);
  }
  if (!_focusStripEl && focusBarEl) {
    _focusStripEl = document.createElement('narration-strip');
    _focusStripEl.addEventListener('narration-action', handleFocusAction);
    focusBarEl.replaceChildren(_focusStripEl);
    focusBarEl.classList.add('visible');
    syncFocusChromeBottom();
  }
  _focusCaptionsEl.pacer = _focusPacer;
  if (_focusStripEl) _focusStripEl.pacer = _focusPacer;
  syncFocusStripProps();

  el.setFocusMode?.(true);
  _focusPacer.onPosition(_focusPacer.engine.narrationPosition());
  if (!_focusPacer.narrated) _focusPacer.setNarrated(true);
}

window.addEventListener('resize', () => {
  if (_focusMode && _focusStripEl) syncFocusStripProps();
}, { passive: true });

function readBeat(el) {
  try {
    const st = el?.stepState?.();
    return st && st.steps > 1 ? { step: Number(st.step) || 0, steps: Number(st.steps) || 0 } : null;
  } catch {
    return null;
  }
}

// ── #/taste fragment mode ────────────────────────────────────────────────────
async function handleLoadFragment(msg) {
  _fragmentSeq = Number(msg.seq) || 0;
  _fragmentSlideData = msg.slideData || null;
  _fragmentCanBack = Boolean(msg.canBack);
  if (msg.bundleId && msg.baseUrl) {
    CourseSourceManager.registerEphemeral(msg.bundleId, msg.baseUrl);
  }
  await import('../ui/first/LessonFragment.js');
  if (!_fragmentEl) {
    _fragmentEl = document.createElement('lesson-fragment');
    _fragmentEl.addEventListener('fragment-ready', () => {
      applyFragmentFocus().catch(() => {});
      post('fragment-state', {
        seq: _fragmentSeq,
        ready: true,
        beat: readBeat(_fragmentEl.pluginElement),
        done: false,
      });
    });
    _fragmentEl.addEventListener('fragment-done', () => {
      post('fragment-state', {
        seq: _fragmentSeq,
        ready: true,
        beat: readBeat(_fragmentEl.pluginElement),
        done: true,
      });
    });
    stageRoot.replaceChildren(_fragmentEl);
  }
  if (_focusPacer) {
    try { _focusPacer.setNarrated(false); } catch { /* ignore */ }
  }
  _fragmentEl.bundleId = msg.bundleId;
  _fragmentEl.data = msg.slideData;
  window.scrollTo(0, 0);
}

function handleStep(msg) {
  const reqId = msg.reqId;
  const el = _fragmentEl?.pluginElement;
  let consumed = false;
  let stepText = '';
  try {
    if (_focusMode && _focusPacer && _focusPacer.narrated) {
      if (msg.dir === 'next') {
        const r = _focusPacer.presenterNext();
        if (r === 'handled') {
          consumed = true;
        } else if (typeof el?.advanceStep === 'function' && el.advanceStep()) {
          consumed = true;
          _focusPacer.onPosition(_focusPacer.engine.narrationPosition());
        }
      } else if (msg.dir === 'prev') {
        const r = _focusPacer.presenterPrev({ canBack: true });
        if (r === 'handled') {
          consumed = true;
        } else if (typeof el?.retreatStep === 'function' && el.retreatStep()) {
          consumed = true;
          _focusPacer.onPosition(_focusPacer.engine.narrationPosition());
        }
      }
      if (consumed) {
        syncFocusStripProps();
        if (typeof el?.stepText === 'function') stepText = String(el.stepText() || '').slice(0, 400);
      }
    } else if (msg.dir === 'next' && typeof el?.advanceStep === 'function') {
      consumed = Boolean(el.advanceStep());
      if (consumed && typeof el.stepText === 'function') stepText = String(el.stepText() || '').slice(0, 400);
    } else if (msg.dir === 'prev' && typeof el?.retreatStep === 'function') {
      consumed = Boolean(el.retreatStep());
      if (consumed && typeof el.stepText === 'function') stepText = String(el.stepText() || '').slice(0, 400);
    }
  } catch { consumed = false; }
  post('step-ack', { reqId, consumed, beat: readBeat(el), stepText });
}

// ── #/review lesson & test modes ─────────────────────────────────────────────
function seedHash(kind, bundleId, ref, moduleRef, blockIndex, beatIndex, itemIndex) {
  const params = new URLSearchParams({ preview: 'true' });
  let hash;
  if (kind === 'test') {
    if (itemIndex > 0) params.set('item', String(itemIndex));
    hash = `#/test/courses/${bundleId}/${ref}?${params.toString()}`;
  } else {
    if (moduleRef) params.set('module', `courses/${bundleId}/${moduleRef}`);
    if (blockIndex > 0) params.set('block', String(blockIndex));
    if (beatIndex > 0) params.set('beat', String(beatIndex));
    hash = `#/lesson/courses/${bundleId}/${ref}?${params.toString()}`;
  }
  try { history.replaceState(null, '', hash); } catch { /* ignore */ }
}

async function handleOpenItem(msg) {
  const kind = msg.kind === 'test' ? 'test' : 'lesson';
  const bundleId = msg.bundleId || _activeBundleId;
  const ref = String(msg.ref || '');
  const moduleRef = msg.moduleRef ? String(msg.moduleRef) : '';
  const blockIndex = Math.max(0, Math.floor(Number(msg.blockIndex) || 0));
  const beatIndex = Math.max(0, Math.floor(Number(msg.beatIndex) || 0));
  const itemIndex = Math.max(0, Math.floor(Number(msg.itemIndex) || 0));

  _activeKind = kind;
  _activeBundleId = bundleId;
  _activeRef = ref;
  _activeModuleRef = moduleRef;

  seedHash(kind, bundleId, ref, moduleRef, blockIndex, beatIndex, itemIndex);

  if (kind === 'lesson') {
    _testNavState = { active: false, canGoBack: false, canGoForward: false, isLastQuestion: false };
    if (_testEl) { _testEl.remove(); _testEl = null; }
    await import('../ui/views/LessonSession.js');
    if (!_lessonEl) {
      _lessonEl = document.createElement('lesson-session');
      stageRoot.replaceChildren(_lessonEl);
    }
    _lessonEl.profileId = 'preview';
    _lessonEl.moduleId = moduleRef ? `courses/${bundleId}/${moduleRef}` : null;
    _lessonEl.blockIndex = blockIndex > 0 ? blockIndex : null;
    _lessonEl.beatIndex = beatIndex > 0 ? beatIndex : null;
    _lessonEl.nodeId = null;
    _lessonEl.lessonId = `courses/${bundleId}/${ref}`;
  } else {
    _lessonNavState = { active: false, autoplay: false, narrated: false };
    if (_lessonEl) { _lessonEl.remove(); _lessonEl = null; }
    await import('../ui/views/TestSession.js');
    if (!_testEl) {
      _testEl = document.createElement('test-session');
      stageRoot.replaceChildren(_testEl);
    }
    _testEl.profileId = 'preview';
    _testEl.itemIndex = itemIndex;
    _testEl.reviewMode = false;
    _testEl.testId = `courses/${bundleId}/${ref}`;
  }
  renderStrip();
}

// Forward session:position-changed from LessonSession / TestSession
EventBus.on('session:position-changed', (pos) => {
  if (!pos) return;
  const kind = pos.kind === 'test' ? 'test' : 'lesson';
  let ref = _activeRef;
  if (typeof pos.id === 'string' && _activeBundleId) {
    const marker = `courses/${_activeBundleId}/`;
    const idx = pos.id.indexOf(marker);
    if (idx !== -1) ref = pos.id.slice(idx + marker.length);
  }
  _activeRef = ref;
  post('position', {
    kind,
    ref,
    slideIndex: Math.max(0, Math.floor(Number(pos.slideIndex) || 0)),
    beatIndex: Math.max(0, Math.floor(Number(pos.beatIndex) || 0)),
    nodeId: pos.nodeId ?? null,
    detour: Boolean(pos.detour),
  });
});

// Reuse the live <lesson-session> element in-place on "Start next lesson" / "Previous lesson"
// so LessonSession._pendingStartAtEnd is preserved natively.
window.addEventListener('hashchange', () => {
  if (_activeKind !== 'lesson' || !_lessonEl || !_activeBundleId) return;
  const raw = window.location.hash || '';
  const [pathPart, queryPart] = raw.replace(/^#/, '').split('?');
  const re = new RegExp(`^/lesson/(?:content/)?courses/${_activeBundleId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/(.+)$`);
  const m = pathPart.match(re);
  if (m) {
    const targetRef = m[1];
    if (_vfs && !_vfs.hasFile(targetRef) && !_vfs.hasFile(`${targetRef}.json`)) {
      seedHash('lesson', _activeBundleId, _activeRef, _activeModuleRef, 0, 0, 0);
      return;
    }
    const params = new URLSearchParams(queryPart || '');
    const modParam = params.get('module');
    if (modParam) {
      const marker = `courses/${_activeBundleId}/`;
      const idx = modParam.indexOf(marker);
      _activeModuleRef = idx !== -1 ? modParam.slice(idx + marker.length) : _activeModuleRef;
    }
    _activeRef = targetRef;
    _lessonEl.moduleId = _activeModuleRef ? `courses/${_activeBundleId}/${_activeModuleRef}` : _lessonEl.moduleId;
    _lessonEl.blockIndex = null;
    _lessonEl.beatIndex = null;
    _lessonEl.nodeId = null;
    _lessonEl.lessonId = `courses/${_activeBundleId}/${targetRef}`;
    return;
  }
  // Completion exit buttons (#/module/... or #/): keep the sandbox pinned to current lesson.
  if (pathPart.startsWith('/module/') || pathPart === '/' || pathPart === '') {
    seedHash('lesson', _activeBundleId, _activeRef, _activeModuleRef, 0, 0, 0);
  }
});

// ── Unhandled navigation key bubbling ────────────────────────────────────────
window.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  if (document.querySelector('dialog[open]')) return;
  const isSpace = e.key === ' ' && _focusMode && !_lessonEl && !_testEl;
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Escape' && !isSpace) return;
  const t = e.composedPath?.()[0] || e.target;
  const tag = (t?.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'math-field' || tag === 'canvas' || t?.isContentEditable) return;
  if (isSpace && tag === 'button') return;
  if (_fragmentEl?.pluginElement?.ownsNavigationKeys?.(e)) return;
  if (isSpace) { e.preventDefault(); post('key-edge', { key: 'ArrowRight' }); return; }
  post('key-edge', { key: e.key });
});

// ── Parent message dispatch ──────────────────────────────────────────────────
window.addEventListener('message', (ev) => {
  if (ev.source !== window.parent) return;
  const data = ev.data;
  if (!data || data.ns !== NS || data.channelId !== channelId) return;

  switch (data.type) {
    case 'load-fragment':
      handleLoadFragment(data).catch((err) => post('error', { phase: 'load-fragment', message: String(err?.message || err).slice(0, 800) }));
      break;
    case 'step':
      handleStep(data);
      break;
    case 'open-item':
      handleOpenItem(data).catch((err) => post('error', { phase: 'open-item', message: String(err?.message || err).slice(0, 800) }));
      break;
    case 'set-theme':
      if (data.theme === 'light' || data.theme === 'dark') ThemeManager.setTheme(data.theme);
      if (data.lessonMode === 'classic' || data.lessonMode === 'story') {
        LessonModeManager.setMode(data.lessonMode);
        if (_focusCaptionsEl) _focusCaptionsEl.story = data.lessonMode === 'story';
      }
      if (typeof data.look === 'string' && data.look) {
        LookManager.setCourseLook(data.look);
        if (_focusCaptionsEl) _focusCaptionsEl.setAttribute('data-look', data.look);
      }
      if (typeof data.focusMode === 'boolean') {
        _focusMode = data.focusMode;
        if (_activeKind === 'fragment') applyFragmentFocus().catch(() => {});
      }
      break;
    case 'vendor-asset': {
      const fn = _vendorPending.get(data.reqId);
      if (fn) {
        _vendorPending.delete(data.reqId);
        fn(data.ok && data.bytes ? { bytes: data.bytes, mime: data.mime || 'application/octet-stream' } : null);
      }
      break;
    }
    default:
      break;
  }
});

// ── Boot sequence ────────────────────────────────────────────────────────────
async function start() {
  if (mode === 'fragment') {
    if (initData.bundleId && initData.remoteBaseUrl) {
      CourseSourceManager.registerEphemeral(initData.bundleId, initData.remoteBaseUrl);
    }
    document.documentElement.style.setProperty('--appbar-offset', '0px');
  } else if (Array.isArray(initData.vfsFiles) && initData.bundleId) {
    const { installSandboxVfs } = await import('./sandboxVfs.js');
    _vfs = installSandboxVfs({
      bundleId: initData.bundleId,
      vfsFiles: initData.vfsFiles,
      jsBlobMap: jsBlobMap || {},
      vfsOrigin,
    });
  }
  emitLessonMode();
  post('stage-ready', {});
}

start().catch((err) => {
  post('error', { phase: 'stage-init', message: String(err?.message || err).slice(0, 800) });
});
