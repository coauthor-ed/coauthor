/**
 * LessonEngine — Renders a lesson using either a linear block list or a
 * directed flow graph (per HLD §8).
 *
 * Supports:
 *  - Sequential mode: lesson.blocks[] array
 *  - Flow-graph mode: lesson.flow + lesson.flowStart
 *  - POE state (delegates to POEController via EventBus)
 *  - Progress tracking to ProgressStore (interaction-driven, debounced)
 *  - PluginErrorBoundary wrapping via mountPlugin
 */
import { ContentLoader } from '../../core/ContentLoader.js';
import { CourseSourceManager } from '../../core/CourseSourceManager.js';
import { hydrateProseRefs } from '../../core/hydrateProseRefs.js';
import { ProgressStore, streakDays } from '../../core/ProgressStore.js';
import { mountPlugin } from '../../core/mountPlugin.js';
import { BlockRegistry } from '../../registry/BlockRegistry.js';
import { QuestionRegistry } from '../../registry/QuestionRegistry.js';
import { EventBus } from '../../core/EventBus.js';
import { ErrorReporter } from '../../core/ErrorReporter.js';
import { A11yAnnouncer } from '../../core/A11yAnnouncer.js';
import { POEController } from './POEController.js';
import { Calibration } from '../../core/metacog/calibration.js';
import { LessonModeManager } from '../../core/LessonModeManager.js';
import { LookManager } from '../../core/LookManager.js';
import { lessonStars } from '../../core/lessonProgressRules.js';
import { linearEntry, flowEntry } from '../../core/lessonEntries.js';
import { pickPath, predictionSignals, ideaSignals, needsIdeas } from '../../core/branching/route.js';
import { record as ideaRecord, testedEvent, patternLine, WINDOW as IDEA_WINDOW } from '../../core/metacog/misconceptions.js';
import { assignArm } from '../../core/metacog/arms.js';
import {
  forkOf, chipsOf, isChoiceFork, isCompressedNow, detourBlocksOf, rejoinTarget, nextInDetour, holdsExplanation,
  triggeredPath, entryId,
} from '../../core/branching/spine.js';
import '../../ui/components/MediaWait.js';
import { createActiveClock } from '../../core/activeClock.js';
import { resolveRemediationConfig } from '../../core/socratic/socraticPersistence.js';

const SAVE_DEBOUNCE_MS = 500;

/**
 * "Resume at the last beat, whatever that turns out to be." Blocks clamp the
 * `initialStep` they are handed, because the content may have been edited
 * since — so a number past any real step count means the end.
 */
const LAST_STEP = Number.MAX_SAFE_INTEGER;

export class LessonEngine {
  /**
   * @param {string} profileId
   * @param {string} lessonId
   * @param {HTMLElement} container
   */
  constructor(profileId, lessonId, container) {
    this.profileId = profileId || 'default_student';
    this.lessonId = lessonId;
    this.container = container;

    this.lessonData = null;
    this._mode = 'linear';          // 'linear' | 'flow'
    this._currentIndex = 0;         // linear mode
    this._currentNodeId = null;     // flow mode
    this._mountedEl = null;
    this._remediationDrawerHost = null;
    this._remediationEl = null;
    this._destroyed = false;
    this._renderSeq = 0;
    this._saveTimer = null;
    this._startTime = Date.now();
    // Total active time on this lesson across visits (core/activeClock.js);
    // the saved total is added once the record is restored.
    this._clock = createActiveClock(0, { idleCapMs: 10 * 60e3 });
    this._advancing = false;        // re-entrancy guard around async navigation
    this._pendingStep = null;       // reveal step to hand the next mounted block
    this._blockData = null;         // the block currently mounted, for reveal.*
    // Set by the host before init(): whether its lesson head shows each
    // slide's title (a look may then hoist it out of the slide), and the
    // lesson's number in its module (figure numbers). Both ride on ctx.
    this.slideHead = false;
    this.lessonNumber = null;
    this._completed = false;        // preserved across saves — see _saveProgress
    this._stars = 0;                // best stars earned; preserved the same way
    this._completedAt = null;
    this._autoplay = false;
    this._autoTimer = null;
    this.onAutoplayChange = null;
    // Narrated mode (NarrationPacer.js): the mounted block shows captions in
    // place of its prose. Only ever true for a lesson with narrationRef.
    this._narrated = false;
    this._sceneStates = new Map(); // block index -> scene getState(), narrated only
    // Spine + bounded detours (Q-135a S2). Position is { spineIndex, detour }:
    // _currentIndex IS the spine index; _detour is null on the spine.
    this._detour = null;            // { ref, id, kind, blocks, index, forkIndex, rejoin, forkKey }
    this._backStack = [];           // [{ spineIndex, pending }] - Back from a detour's first block pops one
    this._pendingFork = null;       // { forkKey, forkIndex, path, matched, signal, rejoin } set by a graded answer
    this._forksTaken = new Set();   // fork keys already fired (a fork fires once per lesson)
    this._seenDetours = new Set();  // detour refs entered (practice eligibility)
    this._compressed = new Set();   // block ids the module check cleared (S3 fills it)
    this._expanded = new Set();     // compressed ids whose challenge was failed: the slide is back
    this._challengeFor = null;      // block id whose challenge question is mounted now
    this._pendingExpand = null;     // block id to expand on the next Next
    this._replayState = null;       // Back from a detour: the fork question's saved state, shown answered again

    // A backgrounded tab must not keep advancing slides. Also guards the
    // authoring app's full-preview iframe, which loads this same runtime.
    this._visibilityListener = () => { if (document.hidden) { this._clearAutoTimer(); this._clock.pause(); } else { this._clock.resume(); this._scheduleAuto(); } };
    document.addEventListener('visibilitychange', this._visibilityListener);
    // One per lesson session — the predict->observe/explain hand-off
    // (docs/HighLevelDesign.md §8). Flow mode has no linear blockIndex, so
    // recall() there simply never matches (see _render()'s ctx.blockIndex).
    this._poe = new POEController();

    this.onProgress = null;
    this.onComplete = null;
    // Fired every render with `{ mode, blockIndex, nodeId, step }` — lets
    // LessonSession keep the URL (`#/lesson/...?block=&beat=`/`?node=&beat=`)
    // in sync without it having to know linear-vs-flow internals itself.
    this.onPositionChange = null;
  }

  /**
   * @param {{startAtEnd?: boolean, blockIndex?: number, nodeId?: string,
   *   beatIndex?: number}} [opts] `startAtEnd: true` — used when arriving
   *   here by navigating *backward* out of the next lesson (see
   *   `LessonSession._handleStartPrev()`) — lands on the last beat of the
   *   last block instead of wherever saved progress or the default start
   *   would otherwise put the student, so "go to the previous lesson" reads
   *   as continuing backward through it, not restarting it. Linear mode
   *   only: a flow-mode lesson's directed graph has no well-defined "last"
   *   node to land on.
   *
   *   `blockIndex`/`nodeId`/`beatIndex` — an explicit deep-linked position
   *   (from the URL), applied *after* saved-progress restore and
   *   `startAtEnd` below, so a URL a student was actually given always wins
   *   over whatever's in IndexedDB or the "resume where you left off"
   *   default. Each is validated and silently ignored if it doesn't resolve
   *   against the loaded lesson (out-of-range index, unknown node id) —
   *   never throws on a stale/bad deep link, same spirit as `LAST_STEP`
   *   clamping below.
   *
   *   `blockRef` — an alternate, linear-mode-only way to spell `blockIndex`:
   *   a `blockRef` path (as authored on `lessonData.blocks[]`) rather than a
   *   position, so a deep link survives the lesson being reordered and lets
   *   an agent/author target a slide by the file it just edited. Resolved
   *   here (once, against the freshly-loaded `lessonData`) to whichever
   *   index currently carries that ref; ignored (falls through to
   *   `blockIndex`/resumed progress) if nothing matches — e.g. an inline
   *   block, which has no ref to match against.
   */
  async init(opts = {}) {
    // First-try grading per question, for the lesson's stars (see _complete()).
    // LessonSession broadcasts 'question:graded' on every Check; only the
    // first verdict per question counts.
    this._firstTry = new Map();
    this._gradedListener = ({ questionId, lessonId, correct, score, signal, answerText }) => {
      if (lessonId !== this.lessonId) return;
      // The answer book: kept by block id so a later slide can recall it.
      if (questionId != null) {
        this._poe.recordAnswer(questionId, { blockId: questionId, predictionText: answerText ?? null, isCorrect: !!correct, signal: signal || {} });
      }
      this._logTested(signal, !!correct);
      this._onGradedForSpine(!!correct, signal);
      this._updatePattern(signal, !!correct);
      this._emitHold();
      const key = questionId ?? `idx:${this._currentIndex}`;
      const firstTry = !this._firstTry.has(key);
      if (firstTry) this._firstTry.set(key, !!correct);
      this._recordAttempt({ correct: !!correct, score, firstTry });
      if (!correct) {
        this._maybeMountSocraticRemediation(signal);
      }
    };
    EventBus.on('question:graded', this._gradedListener);
    // A poe-predict@1 submit is never Checked, so it never emits
    // question:graded; route it to the spine fork here (P-077). Only the
    // prediction mounted on this engine's current slide counts.
    this._predictionListener = (p = {}) => {
      const data = this._mountedEl?._data;
      if (!data || p.blockId == null || data.id !== p.blockId) return;
      const sig = predictionSignals(p);
      this._logTested(sig, !!p.isCorrect);
      this._onGradedForSpine(!!p.isCorrect, sig);
      this._emitHold();
    };
    EventBus.on('poe:prediction-submitted', this._predictionListener);
    // P-085 (QUEUE 1065): an explanation box asks whether to wait.
    this._holdAskListener = () => this._emitHold();
    EventBus.on('lesson:explanation-hold?', this._holdAskListener);

    // Same detection ContentLoader.loadJSON() already uses to decide whether
    // to serve ai-draft content — reused here so a preview session (viewing
    // draft content that was never meant to count) doesn't also silently
    // advance/complete this profile's real lessonProgress record. See
    // _saveProgress()/_complete() below, the only two places this matters.
    this._isPreview = Boolean(opts?.preview) || window.location.search.includes('preview=true') || window.location.hash.includes('preview=true');
    await Promise.all([BlockRegistry.init(), QuestionRegistry.init()]);
    try {
      const basePath = this.lessonId.replace(':', '/');
      const path = basePath.startsWith('/') ? basePath : 
                   (basePath.startsWith('content/') ? `/${basePath}` : `/content/${basePath}`);
      const finalPath = path.endsWith('.json') ? path : `${path}.json`;
      // Which bundle this lesson's own blocks/simulations should resolve
      // against — threaded down to CourseSourceManager.resolveRef() so a
      // bundle-relative `simulation.src` anchors at THIS lesson's own
      // bundle, not this app's local /content/courses/ origin.
      this._bundleId = CourseSourceManager.deriveBundleId(finalPath);
      EventBus.emit('content:loading', { loading: true });
      this.lessonData = await ContentLoader.loadJSON(finalPath);
    } catch (e) {
      ErrorReporter.reportError(e, { component: 'LessonEngine', lessonId: this.lessonId });
      this._showUnavailable('lesson');
      return;
    } finally {
      EventBus.emit('content:loading', { loading: false });
    }
    if (this._destroyed) return;

    if (!this.lessonData) {
      this.container.innerHTML = '<p role="alert">Lesson data is empty.</p>';
      return;
    }

    // A linear lesson may list its blocks as bare path strings instead of
    // { blockRef } objects (personal-finances les-02 shipped that way and
    // mounted nothing). Accept both: copy so the cached JSON stays as is.
    if (Array.isArray(this.lessonData.blocks) && this.lessonData.blocks.some((b) => typeof b === 'string')) {
      this.lessonData = {
        ...this.lessonData,
        blocks: this.lessonData.blocks.map((b) => (typeof b === 'string' ? { blockRef: b } : b)),
      };
    }

    // The misconception record (P-086) is read from this profile's
    // calibrationEvents once, in the background; rows this lesson writes are
    // added as they are written (_logCalibration). Only forks with `on: held`
    // or `unless`, and the maths pattern line, read it.
    this._ideaRows = [];
    this._ideaCatalog = null;
    if (!this._isPreview && this.profileId) {
      Calibration.list(this.profileId).then((rows) => { this._ideaRows = rows.concat(this._ideaRows); }).catch(() => {});
      import('../../core/IdeaService.js').then((m) => m.IdeaService.catalog(this._bundleId)).then((c) => { this._ideaCatalog = c; }).catch(() => {});
    }

    // Non-blocking background warm-up when a lesson declares socraticRemediation
    // items or socratic-tutor@1 blocks (structured turns never wait on this).
    if (!this._isPreview && Array.isArray(this.lessonData.blocks)) {
      const hasSocratic = this.lessonData.blocks.some(
        (b) => b && (b.socraticRemediation || b.type === 'socratic-tutor@1')
      );
      if (hasSocratic) {
        import('../../core/socratic/socraticEvalService.js')
          .then((m) => m.warmupSocraticModels())
          .catch(() => {});
      }
    }

    // Determine mode
    if (this.lessonData.flow && this.lessonData.flowStart) {
      // Frozen (Q-135a): no content uses it. New lessons use spine + detours.
      if (!LessonEngine._flowWarned) {
        LessonEngine._flowWarned = true;
        console.warn('[LessonEngine] flow-graph mode is frozen and will be removed; use a linear lesson with forks and detours (docs/content-authoring-guide.md).');
      }
      this._mode = 'flow';
      this._currentNodeId = this.lessonData.flowStart;
    } else {
      this._mode = 'linear';
      this._currentIndex = 0;
    }

    // Offline (D18): OfflinePrefetcher caches the whole lesson in the
    // background, every block, question, media file, simulation and the
    // libraries they need, not only the slides visited online.
    EventBus.emit('lesson:opened', {
      lessonId: this.lessonId,
      bundleId: this._bundleId,
      entries: this._allBlockEntries(),
      narrationRef: this.lessonData.narrationRef || null,
      profileId: this.profileId,
    });

    // Restore progress
    const saved = await ProgressStore.get('lessonProgress', [this.profileId, this.lessonId]);
    if (saved) {
      // Carried so that _saveProgress()'s whole-record put cannot erase them.
      this._completed = !!saved.completed;
      this._completedAt = saved.completedAt ?? null;
      this._stars = saved.stars || 0;
      this._savedRecord = saved;
      this._clock.addBase(saved.timeSpentMs);
      // Kept across completion too: they feed practice eligibility.
      for (const k of ['seenDetours', 'compressed', 'expanded', 'forksTaken']) {
        const set = { seenDetours: this._seenDetours, compressed: this._compressed, expanded: this._expanded, forksTaken: this._forksTaken }[k];
        for (const v of (Array.isArray(saved[k]) ? saved[k] : [])) set.add(v);
      }
      if (!saved.completed) {
        if (this._mode === 'linear' && typeof saved.currentIndex === 'number') {
          this._currentIndex = saved.currentIndex;
          // currentBlockId wins when still present: inserting a slide before
          // the resume point must not shift it.
          const savedBlockIdx = saved.currentBlockId
            ? (this.lessonData.blocks || []).findIndex((b, i) => this._blockIdOf(b, i) === saved.currentBlockId)
            : -1;
          if (savedBlockIdx !== -1) this._currentIndex = savedBlockIdx;
        } else if (this._mode === 'flow' && saved.currentNodeId) {
          this._currentNodeId = saved.currentNodeId;
        }
        this._restoreSpine(saved);
        // Resume inside the block too, not just at its start. The block clamps
        // this, because the content may have been edited since it was written.
        if (typeof saved.currentStep === 'number') this._pendingStep = saved.currentStep;
      }
    }

    for (const id of (Array.isArray(opts.compress) ? opts.compress : [])) this._compressed.add(id);

    if (opts.startAtEnd && this._mode === 'linear') {
      const blocks = this.lessonData.blocks || [];
      if (blocks.length) {
        this._detour = null; this._backStack = []; this._resumeDetourRef = null;
        this._currentIndex = blocks.length - 1;
        this._pendingStep = LAST_STEP;
      }
    }

    // Explicit deep-linked position wins over everything above — see this
    // method's own doc comment.
    let deepLinkedBlockIndex = opts.blockIndex;
    if (this._mode === 'linear' && opts.blockRef && !Number.isInteger(deepLinkedBlockIndex)) {
      const resolved = this._resolveBlockRefIndex(opts.blockRef);
      if (resolved !== -1) deepLinkedBlockIndex = resolved;
    }
    if (this._mode === 'linear' && Number.isInteger(deepLinkedBlockIndex)) {
      const blocks = this.lessonData.blocks || [];
      if (deepLinkedBlockIndex >= 0 && deepLinkedBlockIndex < blocks.length) {
        // The URL names the fork's own slide while a detour is open (the shell
        // does not write detour beats to it): that is a resume, not a move.
        if (deepLinkedBlockIndex !== this._currentIndex) this._resumeDetourRef = null;
        this._currentIndex = deepLinkedBlockIndex;
        this._detour = null; this._backStack = [];
      }
    } else if (this._mode === 'flow' && opts.nodeId && this.lessonData.flow?.[opts.nodeId]) {
      this._currentNodeId = opts.nodeId;
    }
    if (Number.isInteger(opts.beatIndex) && opts.beatIndex >= 0) {
      this._pendingStep = opts.beatIndex;
    }

    if (this._resumeDetourRef) {
      const r = this._resumeDetourRef;
      this._resumeDetourRef = null;
      if (await this._resumeDetour(r)) return;
    }
    await this._render();
  }

  /** Resume inside a detour: lands at its first block; false if its file is unusable. */
  async _resumeDetour({ ref, forkIndex, rejoin, forkKey }) {
    let data = null;
    try { data = await this._loadDetour(ref); } catch (e) { ErrorReporter.reportError(e, { component: 'LessonEngine', detour: ref }); }
    const blocks = detourBlocksOf(data);
    if (!blocks.length) return false;
    this._backStack = [{ spineIndex: forkIndex, pending: { forkKey, forkIndex, path: ref, matched: 'resume', signal: {}, rejoin } }];
    this._detour = { ref, id: data.id ?? ref, kind: data.kind ?? null, blocks, index: 0, forkIndex, rejoin, forkKey };
    this._pendingStep = 0;
    await this._render();
    return true;
  }

  /**
   * Resolves a `blockRef` path (as authored on `lessonData.blocks[]`) to its
   * current index — linear mode only, shared by `init()`'s and `seekTo()`'s
   * `blockRef` handling. Normalizes a leading `/` since both root-absolute
   * and bundle-relative refs are seen in authored content (see
   * `CourseSourceManager.resolveRef()`'s own doc comment on that split).
   * @returns {number} the matching index, or -1 if nothing matches (e.g. an
   *   inline block with no ref, or a stale ref no longer in the lesson).
   */
  _resolveBlockRefIndex(ref) {
    if (this._mode !== 'linear' || !ref) return -1;
    const blocks = this.lessonData?.blocks || [];
    const normalize = (r) => String(r || '').replace(/^\//, '');
    return blocks.findIndex((b) => b?.blockRef && normalize(b.blockRef) === normalize(ref));
  }

  // ── Navigation ──────────────────────────────────────────────────────────────

  /**
   * @param {{auto?: boolean}} [opts] `auto: true` marks this as the autoplay
   *   timer's own advance. Anything else is the student taking over, and takes
   *   autoplay off — with the toggle visibly flipping, so the handover is not
   *   a surprise.
   */
  async next(opts = {}) {
    // A lesson whose file did not arrive shows its not-saved card; nothing to step.
    if (!this.lessonData) return;
    if (!opts.auto) this.setAutoplay(false);

    // Re-entrancy. `next()` is async and `LessonSession._handleNext()` does not
    // await it, so two fast clicks used to run two navigations concurrently.
    // Already latent for `blockRef` blocks, which await a fetch inside
    // `_render()`; sub-steps make it easy to hit.
    if (this._advancing) return;

    // A block that stages its own content consumes the click first. The plugin
    // returns false once it is exhausted, and only then does the lesson move
    // on. Feature-detected, so a question plugin mounted as a lesson block
    // (`_render()` below permits that) behaves exactly as it did before.
    if (this._consumeStep('advanceStep')) return;

    this._advancing = true;
    try {
      // If leaving an unanswered composite block (e.g. confirmed shell skip on socratic-episode@1),
      // let it flush its skip/misconception records before unmount.
      if (typeof this._mountedEl?.onSkip === 'function' && typeof this._mountedEl?.isAnswered === 'function' && !this._mountedEl.isAnswered()) {
        try { await this._mountedEl.onSkip(); } catch { /* never block navigation */ }
      }
      if (typeof this._remediationEl?.onSkip === 'function' && typeof this._remediationEl?.isAnswered === 'function' && !this._remediationEl.isAnswered()) {
        try { await this._remediationEl.onSkip(); } catch { /* never block navigation */ }
      }
      if (this._mode === 'linear' && this._detour) {
        await this._advanceDetour();
      } else if (this._mode === 'linear' && this._pendingExpand != null) {
        // A failed challenge: the compressed slide comes back (it is not skipped).
        this._expanded.add(this._pendingExpand);
        this._pendingExpand = null;
        this._pendingStep = 0;
        await this._saveProgress();
        await this._render();
      } else if (this._mode === 'linear' && this._pendingFork) {
        await this._enterDetour(this._pendingFork);
      } else if (this._mode === 'linear') {
        const blocks = this.lessonData.blocks || [];
        if (this._currentIndex < blocks.length - 1) {
          this._currentIndex++;
          await this._saveProgress();
          await this._render();
        } else {
          await this._complete();
        }
      }
      // Flow mode: next is handled by branch events
    } finally {
      this._advancing = false;
    }
  }

  async previous() {
    if (!this.lessonData) return;
    this.setAutoplay(false);
    if (this._advancing) return;
    if (this._consumeStep('retreatStep')) return;

    this._advancing = true;
    try {
      if (this._mode === 'linear' && this._detour) {
        await this._retreatDetour();
      } else if (this._mode === 'linear' && this._currentIndex > 0) {
        this._currentIndex--;
        // Land on the *last* beat of the block behind us, not its first: going
        // back means re-reading something already seen, and replaying five
        // clicks to get to it is not that. The plugin clamps, so "past the
        // end" resolves to the end.
        this._pendingStep = LAST_STEP;
        await this._saveProgress();
        await this._render();
      }
    } finally {
      this._advancing = false;
    }
  }

  /**
   * Jump directly to a block/node + beat already known to exist in the
   * loaded lesson — the browser Back/Forward button landing back on this
   * same lesson (see `LessonSession.updated()`'s `seekTo()` branch), or a
   * fresh `blockRef`/`blockIndex` handed to an already-mounted lesson (e.g.
   * two same-tab fragment navigations in a row, which browsers treat as an
   * in-page hash change rather than a full reload — so `lessonId` never
   * actually changes and `init()` is never re-run). Unlike `init()`, this
   * never re-fetches `lessonData` — it's already loaded, so this is a cheap
   * in-memory jump, not a network round trip.
   * @param {{blockIndex?: number, nodeId?: string, beatIndex?: number, blockRef?: string}} pos
   */
  async seekTo(pos = {}) {
    if (!this.lessonData) return;
    this.setAutoplay(false);
    if (this._advancing) return;
    // The narration scrubber (`inPlace: true`) moving within the mounted
    // block steps it in place instead of remounting it. Opt-in, so a URL
    // Back/Forward seek keeps behaving exactly as before.
    if (pos.inPlace && this._mode === 'linear' && pos.blockIndex === this._currentIndex
        && Number.isInteger(pos.beatIndex) && typeof this._mountedEl?.goToStep === 'function') {
      if (this._mountedEl.goToStep(pos.beatIndex)) {
        this._notifyProgress();
        this._notifyPosition();
        this._scheduleSave();
      }
      return;
    }

    this._advancing = true;
    try {
      let blockIndex = pos.blockIndex;
      if (this._mode === 'linear' && pos.blockRef && !Number.isInteger(blockIndex)) {
        const resolved = this._resolveBlockRefIndex(pos.blockRef);
        if (resolved !== -1) blockIndex = resolved;
      }
      if (this._mode === 'linear' && Number.isInteger(blockIndex)) {
        const blocks = this.lessonData.blocks || [];
        if (blockIndex < 0 || blockIndex >= blocks.length) return;
        this._currentIndex = blockIndex;
        this._detour = null; this._backStack = []; this._pendingFork = null; this._pendingExpand = null;
      } else if (this._mode === 'flow' && pos.nodeId) {
        if (!this.lessonData.flow?.[pos.nodeId]) return;
        this._currentNodeId = pos.nodeId;
      } else {
        return;
      }
      this._pendingStep = Number.isInteger(pos.beatIndex) && pos.beatIndex >= 0 ? pos.beatIndex : 0;
      await this._saveProgress();
      await this._render();
    } finally {
      this._advancing = false;
    }
  }

  /**
   * Try to spend a Next/Previous on an intra-block reveal step.
   * @param {'advanceStep'|'retreatStep'} method
   * @returns {boolean} true if the click was consumed by the block.
   */
  _consumeStep(method) {
    const el = this._mountedEl;
    if (typeof el?.[method] !== 'function' || !el[method]()) return false;

    // Announce what appeared, not "Block N of M" — the block did not change.
    if (method === 'advanceStep' && typeof el.stepText === 'function') {
      const text = el.stepText();
      if (text) A11yAnnouncer.announce(text);
    }
    this._notifyProgress();
    this._notifyPosition();
    // Debounced, NOT a full record write per click. `_saveProgress()` is a
    // whole-record `db.put`; five beats a block would be five times the
    // IndexedDB writes on the low-end devices this app targets.
    this._scheduleSave();
    return true;
  }

  // ── Button state (business logic belongs here, not in the shell) ─────────

  /**
   * Whether Previous would do anything. `LessonSession` used to test
   * `_currentBlockIndex <= 1` itself, which is engine business logic living in
   * a shell component (invariant 8) — and would have left Previous disabled
   * for every beat of the first block, making `retreatStep()` unreachable
   * there entirely.
   */
  canGoBack() {
    const el = this._mountedEl;
    if (typeof el?.stepState === 'function' && el.stepState().step > 0) return true;
    if (this._detour) return true; // Back from a detour's first block pops to the fork
    return this._mode === 'linear' && this._currentIndex > 0;
  }

  /** Whether Next would do anything — advance a beat, a block, or complete. */
  canGoForward() {
    return true;
  }

  /**
   * Whether the currently-mounted block is a question/prediction the
   * student has not yet answered — Next skipping past it should be
   * confirmed by the shell, not silent. `isAnswered()` is an optional
   * plugin-contract method (`QuestionBase`/`ChoiceListBase` provide a
   * default; a handful of plugins that track their own submit state
   * independently override it — see the plugins themselves); feature-detected
   * the same way `evaluate`/`advanceStep` already are, so a plugin that
   * doesn't implement it is simply never gated.
   */
  hasUnansweredQuestion() {
    // Back from a detour: the fork question was answered; Next re-enters the detour.
    if (this._forkPendingHere()) return false;
    const el = this._mountedEl;
    return typeof el?.isAnswered === 'function' && !el.isAnswered();
  }

  /**
   * Submits an answer the student picked but has not submitted yet, through
   * the mounted block's optional `commitPending()` (feature-detected, like
   * `isAnswered()`). True if that happened: the shell then stays on the block
   * so the student sees it land, and the next Next moves on.
   */
  commitPendingAnswer() {
    if (this._forkPendingHere()) return false;
    const el = this._mountedEl;
    return typeof el?.commitPending === 'function' && el.commitPending() === true;
  }

  /** Public: the learner's answer text for a {{recall:<blockId>}} slot (the plain head's title, P-085). */
  recallText(blockId) { return this._poe?.recallText?.(blockId) ?? null; }

  /** Public: Next opens a detour from this slide (the shell must not label it "Finish lesson", P-085). */
  detourPending() { return this._forkPendingHere(); }

  /** On the fork's own spine slide with its detour still pending (Back from the detour). */
  _forkPendingHere() {
    return this._mode === 'linear' && !this._detour && !!this._pendingFork
      && this._pendingFork.forkIndex === this._currentIndex;
  }

  /**
   * The mounted block's reveal position, or a single-step stand-in for a
   * plugin that does not stage. Handed to `onProgress` so the shell has one
   * changing value to re-render on.
   */
  stepState() {
    const el = this._mountedEl;
    if (typeof el?.stepState !== 'function') return { step: 0, steps: 1, done: true };
    return el.stepState();
  }

  // ── Autoplay ─────────────────────────────────────────────────────────────
  //
  // Lives in the engine, not in LessonSession: pacing is lesson business
  // logic, and invariant 8 keeps that out of the shell. Off by default —
  // clicking is the primary verb, and this is an assist, not the design.

  /** @param {boolean} on */
  setAutoplay(on) {
    const next = !!on && this._canAutoplay();
    const changed = next !== this._autoplay;
    this._autoplay = next;
    this._clearAutoTimer();
    if (next) this._scheduleAuto();
    if (changed && this.onAutoplayChange) this.onAutoplayChange(this._autoplay);
    return this._autoplay;
  }

  isAutoplaying() { return this._autoplay; }

  /**
   * A timer must never carry a student past something they were meant to
   * answer, so autoplay refuses to run on any block that asks for input —
   * anything exposing `evaluate()` — and on anything with no steps to reveal.
   */
  _canAutoplay() {
    const el = this._mountedEl;
    if (!el) return false;
    if (typeof el.evaluate === 'function') return false;
    if (typeof el.isAnswered === 'function' && !el.isAnswered()) return false;
    // Deliberately NOT gated on `prefers-reduced-motion`. It was, and the
    // result was a toggle that did nothing at all for anyone with the OS
    // setting on — no timer, no animation, no explanation. The preference is
    // about things moving across the screen, and it is honoured where that
    // actually applies (the entry animation drops to a plain cross-fade, the
    // image stops panning). Advancing a beat on a timer is pacing, the same
    // category as stepping by click, which this design has never disabled.
    return typeof el.advanceStep === 'function';
  }

  _clearAutoTimer() {
    clearTimeout(this._autoTimer);
    this._autoTimer = null;
  }

  _scheduleAuto() {
    this._clearAutoTimer();
    if (!this._autoplay || document.hidden) return;
    if (!this._canAutoplay()) { this.setAutoplay(false); return; }
    this._autoTimer = setTimeout(() => this._autoTick(), this._dwellMs());
  }

  async _autoTick() {
    if (!this._autoplay) return;
    if (this._consumeStep('advanceStep')) {
      this._scheduleAuto();
      return;
    }
    // Out of beats: cross into the next block. Continuing rather than stopping
    // at the boundary is what dissolves the slide edge — but `_render()` will
    // switch autoplay back off if what lands there wants an answer.
    await this.next({ auto: true });
    if (this._autoplay) this._scheduleAuto();
  }

  /**
   * How long to dwell on the beat now showing. The author's own
   * `reveal.autoAdvanceMs` wins; otherwise it is read at roughly 350 ms a word
   * and clamped, because one-line beats still need time to land and a long one
   * should not stall the lesson.
   */
  _dwellMs() {
    const authored = Number(this._blockData?.reveal?.autoAdvanceMs);
    if (Number.isFinite(authored) && authored > 0) return authored;

    const el = this._mountedEl;
    const text = typeof el?.stepText === 'function' ? el.stepText() : '';
    const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
    const estimate = words * 350;
    const dwell = Math.min(12000, Math.max(3500, estimate));
    // A longer beat at a block boundary, so the seam is felt as a pause rather
    // than as a slide being skipped.
    return this.stepState().done ? dwell + 1200 : dwell;
  }

  // ── Narration hooks (NarrationPacer.js) ────────────────────────────────
  //
  // All feature-detected on the mounted block, like advanceStep: a block that
  // knows nothing about narration simply keeps showing itself as it is.

  /** Prose -> captions (or back) on the mounted block; new blocks mount in the same state. */
  setNarrated(on) {
    this._narrated = !!on;
    if (!this._narrated) this._sceneStates.clear();
    if (!this._narrated) { this._narrCalm = false; this._narrReading = false; this.setNarrationPromptHold(false); }
    this._mountedEl?.setNarrated?.(this._narrated);
  }

  isNarrated() { return this._narrated; }

  /** Focus mode (Q-105): narrated with no audio. The block keeps its prose
   *  for screen readers (visually hidden, not removed), and on a phone the
   *  picture takes the room the prose leaves. Set before setNarrated(true). */
  setFocusMode(on) {
    this._focusMode = !!on;
    this._mountedEl?.setFocusMode?.(this._focusMode);
  }

  /** Where the cursor is, in the terms a narration sidecar addresses. */
  narrationPosition() {
    if (!this.lessonData) return null;
    const el = this._mountedEl;
    const { step, steps, done } = this.stepState();
    const entry = this._currentEntry();
    const ref = entry?.blockRef || '';
    const blockId = this._blockData?.id ?? entry?.id ?? (ref ? String(ref).split('/').pop().replace(/\.json$/i, '') : null);
    const isSocratic = /^socratic-(?:episode|tutor)@/.test(String(this._blockData?.type || ''));
    const needsAnswer = isSocratic
      ? (done !== false && typeof el?.isAnswered === 'function' && !el.isAnswered())
      : (typeof el?.isAnswered === 'function' ? !el.isAnswered() : typeof el?.evaluate === 'function');
    // Focus: a card the learner works, or one only shown (a full-width scene,
    // an arcade cabinet: content-block focusCard), whose prose cues still run (E-F1).
    const workCard = needsAnswer || typeof el?.evaluate === 'function'
      || /^(poe-predict|mini-game|reflection|socratic-episode|socratic-tutor)@/.test(String(this._blockData?.type || ''));
    const showCard = !workCard && el?.focusCard?.() === true;
    return {
      // A detour block has no spine index: a pacer keys on blockId, and a
      // sidecar with no segment for it falls back to the timed reading.
      blockIndex: this._mode === 'linear' ? (this._detour ? -(this._currentIndex * 10 + this._detour.index) - 1 : this._currentIndex) : null,
      nodeId: this._mode === 'flow' ? this._currentNodeId : null,
      detour: !!this._detour,
      blockId,
      step,
      steps,
      stepId: typeof el?.stepId === 'function' ? el.stepId() : null,
      // Headings are never spoken (a beat with no audio is read without them).
      text: typeof el?.stepText === 'function' ? el.stepText({ headings: false }) : '',
      // Focus mode (Q-105): the beat's markdown (captions render its math) and
      // its heading (a kicker); a card the learner works shows with no caption.
      md: typeof el?.stepMarkdown === 'function' ? el.stepMarkdown({ headings: false }) : '',
      heading: typeof el?.stepHeading === 'function' ? el.stepHeading() : '',
      card: workCard || showCard,
      showCard,
      showCues: showCard && el?.focusCardCues?.() === true,
      needsAnswer,
      // An ask beat inside a slide (content-block onAskBeat): one beat, not the block (P-094).
      ask: typeof el?.onAskBeat === 'function' && el.onAskBeat() === true,
      hasSim: !!this._blockData?.simulation?.src,
      blockType: this._blockData?.type || null,
    };
  }

  /**
   * After an answer under narration: true (the default) holds on the
   * feedback until the learner continues; a block with nothing to read after
   * its answer (a predict whose verdict is deferred) says false through its
   * optional narrationHold().
   */
  narrationHoldAfterAnswer() {
    const el = this._mountedEl;
    return typeof el?.narrationHold === 'function' ? el.narrationHold() !== false : true;
  }

  /** True when the current slide is a full-width simulation/game stage. */
  isFullWidthStage() {
    if (typeof this._mountedEl?.isFullWidthStage === 'function') {
      return this._mountedEl.isFullWidthStage() === true;
    }
    const sim = this._blockData?.simulation;
    return !!(sim?.fullWidth && sim.position !== 'right' && sim.position !== 'left');
  }

  /** True when the mounted slide (e.g. a full-width Canvas game, arcade
   *  cabinet, mini-game, or scene with `static OWNS_KEYS = true`) owns
   *  Space / Arrow keys so LessonSession does not turn the page. */
  ownsNavigationKeys(e) {
    const el = this._mountedEl;
    if (!el) return false;
    if (typeof el.ownsNavigationKeys === 'function') return !!el.ownsNavigationKeys(e);
    return /^mini-game@/.test(String(this._blockData?.type || ''));
  }

  /** Shows every staged beat of the mounted block (a question's whole card). */
  revealAllSteps() {
    const el = this._mountedEl;
    // An ask beat (Q-135a) is one beat of a slide, not a question card: showing
    // "the whole card" would jump past it to the slide's last beat.
    if (el?.onAskBeat?.() === true) return;
    if (typeof el?.revealAll === 'function' && el.revealAll()) {
      this._notifyProgress();
      this._notifyPosition();
    }
  }

  /** Narrated and only listening (spec W1 D29n): the block may let its own
   *  furniture (figure captions, scene tool buttons) step back. */
  setNarrationCalm(on) {
    this._narrCalm = !!on && this._narrated;
    this._mountedEl?.setNarrationCalm?.(this._narrCalm);
  }

  /** Narrated, playing, one phrase at a time (spec W1 D29n): a text slide
   *  holds its prose back while the caption reads it phrase by phrase. */
  setNarrationReading(on) {
    this._narrReading = !!on && this._narrated;
    this._mountedEl?.setNarrationReading?.(this._narrReading);
  }

  /** Narrated and a question/exercise/game prompt is being spoken (spec W1
   *  D29n, Q-77): its card stays out of sight, keeping its room, until the
   *  prompt's last phrase; the caption carries the words meanwhile. The
   *  engine owns the mount, so it hides the mounted block's wrapper. */
  setNarrationPromptHold(on) {
    this._narrHold = !!on && this._narrated;
    this._applyPromptHold();
  }

  _applyPromptHold() {
    // A block with an opening picture (narrationCover, Q-90) holds itself:
    // the picture shows in place of the card, so its wrapper stays visible.
    if (this._mountedEl?.narrationCoverHold?.(!!this._narrHold)) return;
    const w = this._mountedEl?.parentElement;
    if (!w || w === this.container) {
      if (this._mountedEl) this._holdStyle(this._mountedEl);
      return;
    }
    this._holdStyle(w);
  }

  _holdStyle(el) {
    const on = !!this._narrHold;
    if (!on && !el.hasAttribute('data-narr-hold')) return;
    el.toggleAttribute('data-narr-hold', on);
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.style.transition = on || calm ? '' : 'opacity 360ms ease-out';
    el.style.opacity = on ? '0' : '';
    el.style.visibility = on ? 'hidden' : '';
    if (!on && !calm) setTimeout(() => { if (!el.hasAttribute('data-narr-hold')) el.style.transition = ''; }, 400);
  }

  /** A narration cue reached its word: the mounted scene's onCue(id), once a beat. */
  fireSceneCue(id) {
    this._mountedEl?.fireCue?.(id);
  }

  /** The spoken word of the beat (segment, word index), for a block that lights it in its prose. */
  narrationWord(seg, wi) {
    this._mountedEl?.narrationWord?.(seg, wi);
  }

  /** Silent Focus: the step of the beat shown (k), for a block that shows its words step by step. */
  narrationPhrase(seg, k) {
    this._mountedEl?.narrationPhrase?.(seg, k);
  }

  /** Silent Focus: the block's own steps for this beat as word ranges, or null (NarrationPacer phrasing). */
  focusRanges(seg) {
    return this._mountedEl?.focusRanges?.(seg) || null;
  }

  /** Beat time for a SEEKABLE scene (`seek(beat, ms)`), if the block has one. */
  seekScene(beat, ms, opts) {
    this._mountedEl?.narrationSeek?.(beat, ms, opts);
  }

  // ── Spine + bounded detours (Q-135a S2) ──────────────────────────────────

  /** The entry mounted now: a detour block, else the spine entry. */
  _currentEntry() {
    if (this._mode !== 'linear') return null;
    if (this._detour) return this._detour.blocks[this._detour.index] ?? null;
    return (this.lessonData?.blocks || [])[this._currentIndex] ?? null;
  }

  /** Fork key = the spine entry's id; one fork per entry. */
  _forkKeyAt(index) {
    return entryId((this.lessonData?.blocks || [])[index]);
  }

  /**
   * A graded answer on the spine: decide the fork it triggers (taken on the
   * next Next, so the learner reads the feedback first) and, for a compressed
   * slide's challenge, whether the slide expands back.
   */
  _onGradedForSpine(correct, signal) {
    if (this._mode !== 'linear' || this._detour) return;
    if (this._challengeFor != null) {
      if (correct) {
        this._logCalibration('fork', { ref: this._challengeFor, data: { forkId: this._challengeFor, path: 'compress', phase: 'challenge', correct: true } });
      } else {
        this._pendingExpand = this._challengeFor;
        this._logCalibration('fork', { ref: this._challengeFor, data: { forkId: this._challengeFor, path: 'compress', phase: 'challenge', correct: false } });
      }
      this._notifyProgress();
      return;
    }
    const entry = (this.lessonData?.blocks || [])[this._currentIndex];
    const fork = forkOf(entry);
    const key = this._forkKeyAt(this._currentIndex);
    // Record-aware forks (P-086): `on: held` reads the record counting this
    // answer; `unless: retired` reads it from before this answer.
    let sig = signal || {};
    let pick = pickPath;
    if (fork && needsIdeas(fork)) {
      const post = this._ideaRecordNow();
      const prior = this._ideaRecordNow({ priorOnly: true });
      sig = ideaSignals(sig, (id) => post.get(id)?.state || null);
      const ideas = { stateOf: (id) => prior.get(id)?.state || null };
      pick = (f, x) => pickPath(f, x, ideas);
    }
    const hit = fork && key != null ? triggeredPath(fork, sig, this._forksTaken, key, pick) : null;
    const arm = hit ? this._armFor(key, fork) : null;
    if (hit && arm === 'control') {
      // Control arm: plain feedback, today's product. The decision is logged
      // once and the fork is marked taken so a retry cannot re-roll it.
      this._forksTaken.add(key);
      this._logCalibration('fork', { ref: key, data: {
        forkId: key, signal: hit.matched, path: hit.path, arm, rejoin: fork.rejoin, phase: 'skip',
        questionKey: this._questionKeyAt(this._currentIndex),
      } });
      this._pendingFork = null;
      this._saveProgress();
      return;
    }
    this._pendingFork = hit
      ? { forkKey: key, forkIndex: this._currentIndex, path: hit.path, matched: hit.matched, signal: signal || {}, rejoin: fork.rejoin, arm }
      : null;
  }

  /**
   * P-085 (QUEUE 1065): true while the answer on screen has a fork pending
   * that will rejoin by retry. The explanation then waits until the retry is
   * answered; Back from the detour keeps the hold (P-136 D1: the retry still
   * fires). Never in a detour. See core/branching/spine.js holdsExplanation.
   */
  explanationHeld() {
    return holdsExplanation(this._pendingFork, { detour: this._detour, currentIndex: this._currentIndex, forksTaken: this._forksTaken });
  }

  _emitHold() { EventBus.emit('lesson:explanation-hold', { hold: this.explanationHeld() }); }

  /**
   * Within-learner arm for a fork (core/metacog/arms.js): the detour on about
   * half the eligible forks, plain feedback on the rest. A preview session
   * (no real profile) always gets the detour so authors can see it.
   */
  _armFor(key) {
    if (this._isPreview) return 'detour';
    return assignArm(this.profileId, `${this._bundleId ?? ''}|${this.lessonId ?? ''}|${key}`);
  }

  /** questionAttempts key of the spine question at an index (links a fork to its later re-asks). */
  /** questionKey of the question mounted now: the same ref _recordAttempt stores. */
  _questionKeyNow() {
    const d = this.lessonData || {};
    const e = this._currentEntry();
    const ref = this._challengeFor != null ? (d.blocks || [])[this._currentIndex]?.challenge : (e?.blockRef ?? e?.ref ?? null);
    return ref == null ? null : `${this._bundleId ?? null}::${ref}`;
  }

  _questionKeyAt(index) {
    const e = (this.lessonData?.blocks || [])[index];
    const ref = e?.blockRef ?? e?.ref ?? e?.id ?? null;
    return ref == null ? null : `${this._bundleId ?? null}::${ref}`;
  }

  /** The "What if...?" chips of the mounted spine slide, once its last beat shows. */
  forkChips() {
    if (this._mode !== 'linear' || this._detour || this._challengeFor != null) return [];
    const fork = forkOf((this.lessonData?.blocks || [])[this._currentIndex]);
    if (!isChoiceFork(fork)) return [];
    if (!this.stepState().done) return [];
    return chipsOf(fork);
  }

  /** The learner picked a "What if...?" chip. */
  async takeChoice(chipId) {
    if (this._mode !== 'linear' || this._detour || this._advancing) return;
    const entry = (this.lessonData?.blocks || [])[this._currentIndex];
    const fork = forkOf(entry);
    if (!isChoiceFork(fork)) return;
    const chip = chipsOf(fork).find((c) => c.id === chipId);
    if (!chip) return;
    this.setAutoplay(false);
    this._advancing = true;
    try {
      await this._enterDetour({
        forkKey: entryId(entry), forkIndex: this._currentIndex, path: chip.path,
        matched: chipId, signal: { choice: chipId }, rejoin: fork.rejoin, arm: 'detour',
      });
    } finally { this._advancing = false; }
  }

  /** Detour info for the shell / progress bar, or null on the spine. */
  detourState() {
    const d = this._detour;
    if (!d) return null;
    return { id: d.id, kind: d.kind, index: d.index, total: d.blocks.length, forkIndex: d.forkIndex };
  }

  async _loadDetour(ref) {
    const refPath = CourseSourceManager.resolveRef(ref, this._bundleId);
    const data = await ContentLoader.loadJSON(refPath.endsWith('.json') ? refPath : `${refPath}.json`);
    return data;
  }

  async _enterDetour(take) {
    let data = null;
    try {
      EventBus.emit('content:loading', { loading: true });
      data = await this._loadDetour(take.path);
    } catch (e) {
      ErrorReporter.reportError(e, { component: 'LessonEngine', detour: take.path });
    } finally {
      EventBus.emit('content:loading', { loading: false });
    }
    if (this._destroyed) return;
    const blocks = detourBlocksOf(data);
    this._pendingFork = null;
    if (!blocks.length) {
      // A detour that did not arrive must never trap the learner: carry on along the spine.
      this._forksTaken.add(take.forkKey);
      const blocksAll = this.lessonData.blocks || [];
      if (this._currentIndex < blocksAll.length - 1) { this._currentIndex++; await this._saveProgress(); await this._render(); }
      else await this._complete();
      return;
    }
    // The fork question's own state, so Back from the detour shows it answered.
    if (take.state === undefined && !this._detour && this._mountedBlockIndex === take.forkIndex) {
      take.state = this._answeredStateOf(this._mountedEl);
    }
    const firstTime = !this._forksTaken.has(take.forkKey);
    this._forksTaken.add(take.forkKey);
    this._seenDetours.add(take.path);
    this._backStack.push({ spineIndex: take.forkIndex, pending: take });
    this._detour = {
      ref: take.path, id: data.id ?? take.path, kind: data.kind ?? null, blocks, index: 0,
      forkIndex: take.forkIndex, rejoin: take.rejoin, forkKey: take.forkKey,
    };
    if (firstTime) {
      this._logCalibration('fork', { ref: take.forkKey, data: {
        forkId: take.forkKey, signal: take.matched, path: take.path, arm: take.arm || 'detour', rejoin: take.rejoin, phase: 'enter',
        questionKey: this._questionKeyAt(take.forkIndex),
      } });
    }
    this._pendingStep = 0;
    await this._saveProgress();
    await this._render();
  }

  async _advanceDetour() {
    const d = this._detour;
    const step = nextInDetour(d.index, d.blocks.length);
    if (!step.end) {
      d.index = step.index;
      this._pendingStep = 0;
      await this._saveProgress();
      await this._render();
      return;
    }
    // Rejoin: retry returns to the fork's own slide, next carries on after it.
    this._logCalibration('fork', { ref: d.forkKey, data: { forkId: d.forkKey, path: d.ref, phase: 'rejoin', rejoin: d.rejoin } });
    const target = rejoinTarget(d.forkIndex, d.rejoin);
    this._detour = null;
    this._backStack = [];
    this._pendingFork = null;
    const blocks = this.lessonData.blocks || [];
    if (target.index >= blocks.length) { await this._complete(); return; }
    this._currentIndex = target.index;
    this._pendingStep = 0;
    await this._saveProgress();
    await this._render();
  }

  async _retreatDetour() {
    const d = this._detour;
    if (d.index > 0) {
      d.index--;
      this._pendingStep = LAST_STEP;
    } else {
      // Back from the first detour block pops to the fork; Next re-enters it.
      const top = this._backStack.pop();
      this._currentIndex = top?.spineIndex ?? d.forkIndex;
      this._pendingFork = top?.pending ?? null;
      this._replayState = this._pendingFork?.state ?? null;
      this._detour = null;
      this._pendingStep = LAST_STEP;
    }
    await this._saveProgress();
    await this._render();
  }

  /** A graded question's getState(), or null (not a question, not answered, or no state contract). */
  _answeredStateOf(el) {
    if (typeof el?.getState !== 'function' || typeof el?.setState !== 'function' || typeof el?.evaluate !== 'function') return null;
    if (typeof el.isAnswered === 'function' && !el.isAnswered()) return null;
    try {
      const st = el.getState();
      return st && typeof st === 'object' ? JSON.parse(JSON.stringify(st)) : null;
    } catch { return null; }
  }

  /**
   * Back from a detour: put the fork question's answer back and show its
   * verdict again. The replay is silent: nothing reaches question:graded (no
   * attempt row, no fork decision), and calibration rows the plugin writes
   * before the learner touches it again are echoes of the first Check, so
   * the mount's logCalibration drops them (see _render's ctx).
   */
  _replayAnswered(el, state, mount) {
    if (!el || !state) return;
    mount.muted = true;
    const wake = () => { mount.muted = false; el.removeEventListener('pointerdown', wake, true); el.removeEventListener('keydown', wake, true); };
    el.addEventListener('pointerdown', wake, true);
    el.addEventListener('keydown', wake, true);
    try {
      el.setState(state);
      const r = el.evaluate();
      if (r && typeof r.then === 'function') r.catch(() => {});
    } catch (e) {
      ErrorReporter.reportError(e, { component: 'LessonEngine', op: 'replayAnswered' });
    }
  }

  /** Put the saved detour back: resume lands at the detour's first block. */
  _restoreSpine(saved) {
    const sd = saved?.detour;
    if (!sd || typeof sd.ref !== 'string') return;
    const idx = this._currentIndex;
    const entry = (this.lessonData.blocks || [])[idx];
    const fork = forkOf(entry);
    if (!fork || !Object.values(fork.paths).includes(sd.ref)) return; // content changed: stay on the spine
    // Blocks load lazily in _resumeDetour (async); mark and let init() do it.
    this._resumeDetourRef = { ref: sd.ref, forkIndex: idx, rejoin: fork.rejoin, forkKey: entryId(entry) };
  }

  /** Supplies the module check's result (S3): block ids whose slide a passed check compresses. */
  setCompressed(ids) {
    for (const id of (Array.isArray(ids) ? ids : [])) this._compressed.add(id);
  }

  /** Flow mode: navigate to a specific node id */
  async navigateToNode(nodeId) {
    if (this._mode !== 'flow') return;
    if (!this.lessonData.flow[nodeId]) {
      await this._complete();
      return;
    }
    this._currentNodeId = nodeId;
    await this._saveProgress();
    await this._render();
  }

  // ── Rendering ────────────────────────────────────────────────────────────────

  async _render() {
    if (this._destroyed) return;
    const seq = ++this._renderSeq;
    // Narrated: a scene's control values survive leaving and coming back
    // (optional getState()/setState(), feature-detected by the block).
    if (this._narrated && this._mode === 'linear' && !this._mountedInDetour && typeof this._mountedEl?.sceneState === 'function') {
      try {
        const st = this._mountedEl.sceneState();
        if (st !== undefined && st !== null) this._sceneStates.set(this._mountedBlockIndex, st);
      } catch { /* a scene's getState() failing must not stop navigation */ }
    }
    // Teardown previous
    if (this._mountedEl && typeof this._mountedEl.disconnectedCallback === 'function') {
      // disconnectedCallback fires automatically when removed from DOM,
      // but clear our ref
    }
    this.container.innerHTML = '';
    this._mountedEl = null;
    this._remediationDrawerHost = null;
    this._remediationEl = null;

    let blockData;
    let loadError = null;
    if (this._mode === 'linear') {
      const blocks = this.lessonData.blocks || [];
      if (!this._detour && this._currentIndex >= blocks.length) { await this._complete(); return; }
      blockData = this._detour ? this._detour.blocks[this._detour.index] : blocks[this._currentIndex];
      // Compression: a slide the module check cleared shows only its challenge.
      this._challengeFor = null;
      if (!this._detour && isCompressedNow(blockData, this._compressed, this._expanded)) {
        this._challengeFor = entryId(blockData);
        blockData = { blockRef: blockData.challenge };
      }

      // Resolve external reference if it's not inline
      if (blockData && blockData.blockRef) {
        try {
          EventBus.emit('content:loading', { loading: true });
          const refPath = CourseSourceManager.resolveRef(blockData.blockRef, this._bundleId);
          const finalPath = refPath.endsWith('.json') ? refPath : `${refPath}.json`;
          const loadedBlock = await ContentLoader.loadJSON(finalPath);
          blockData = { ...loadedBlock, ...blockData, type: loadedBlock.type, _resolved: true };
        } catch (e) {
          ErrorReporter.reportError(e, { component: 'LessonEngine', blockRef: blockData.blockRef });
          blockData = null;
          loadError = e;
        } finally {
          EventBus.emit('content:loading', { loading: false });
        }
      }
    } else {
      const node = this.lessonData.flow[this._currentNodeId];
      if (!node) { await this._complete(); return; }
      // Load block by reference
      try {
        EventBus.emit('content:loading', { loading: true });
        // The compact "bundle:blocks/foo" shorthand is a distinct legacy
        // convention from bundle-relative refs (colon instead of a `/`
        // marker) — kept exactly as before. Anything else goes through the
        // same resolver as blockRef.
        const path = node.block.includes(':')
          ? (() => { const basePath = node.block.replace(':', '/'); return node.block.startsWith('/') ? node.block : `/content/${basePath}${basePath.endsWith('.json') ? '' : '.json'}`; })()
          : (() => { const r = CourseSourceManager.resolveRef(node.block, this._bundleId); return r.endsWith('.json') ? r : `${r}.json`; })();
        blockData = await ContentLoader.loadJSON(path);
      } catch (e) {
        ErrorReporter.reportError(e, { component: 'LessonEngine', nodeId: this._currentNodeId });
        blockData = null;
        loadError = e;
      } finally {
        EventBus.emit('content:loading', { loading: false });
      }
    }

    if (this._destroyed || seq !== this._renderSeq) return;
    if (!blockData) {
      // A draft-status block (see ContentLoader.js) isn't a load failure —
      // it's the review pipeline correctly withholding unpublished content.
      // Telling a reviewer/parent "could not be loaded" reads as a bug to
      // go chase, when the accurate story is "this slide hasn't been
      // approved yet" — a very different, non-alarming next step.
      if (loadError?.code === 'draft-content') {
        this.container.innerHTML = '<p role="status">This slide is still in draft and hasn\'t been published yet.</p>';
      } else {
        this._showUnavailable('slide');
      }
      // The counter and progress bar still move to this slide, so the
      // learner sees where they are and can step past it (Q-100b).
      this._notifyProgress();
      this._notifyPosition();
      return;
    }

    try {
      if (BlockRegistry._registry?.[blockData.type]) {
        await BlockRegistry.loadPlugin(blockData.type);
      } else if (QuestionRegistry._registry?.[blockData.type]) {
        await QuestionRegistry.loadPlugin(blockData.type);
      } else {
        throw new Error(`Unknown plugin type: "${blockData.type}" (not found in Block or Question registries)`);
      }
      
      // `initialStep` rides on the ctx rather than being written into
      // `blockData` — the block data is content and must not be mutated by
      // playback state.
      // Per-mount flags (a replayed fork question mutes its echo rows).
      const mount = { muted: false };
      const replay = !this._detour && this._mode === 'linear' ? this._replayState : null;
      this._replayState = null;
      const ctx = {
        poe: this._poe,
        blockIndex: this._mode === 'linear' && !this._detour ? this._currentIndex : null,
        initialStep: this._pendingStep,
        bundleId: this._bundleId,
        // reflection@1's saveResponseAs/showSavedNote need this to scope
        // ProgressStore.saveNote()/getNote() per learner.
        profileId: this.profileId,
        lessonId: this.lessonId,
        // Never set `previewOnly` here: question plugins reserve `ctx.previewOnly` for
        // bank-picker stem-only thumbnails (mountOrphanPreview). Use `isPreview` instead.
        isPreview: !!this._isPreview,
        // Blocks emit metacognitive acts (an `ask` tap, a stake); core writes
        // them (core/metacog/calibration.js). Never in a preview session.
        logCalibration: (kind, fields) => (mount.muted ? null : this._logCalibration(kind, fields)),
        // The practice/surprise-jar key of the mounted question (bundle::ref), for a stake that wants a re-ask.
        questionKey: this._questionKeyNow(),
        // 'classic' | 'story' at mount time. A plugin whose STRUCTURE differs
        // between modes reads this, then follows 'lesson-mode:changed'
        // (docs/sprints/wip/lesson-modes-plan.md); token-only styling needs
        // neither, the html[data-lesson-mode] token blocks reach it already.
        lessonMode: LessonModeManager.getMode(),
        slideHead: this.slideHead === true,
        lessonNumber: Number.isInteger(this.lessonNumber) && this.lessonNumber > 0 ? this.lessonNumber : null,
        // Narrated mode: the block mounts already showing captions, and a
        // scene gets back its own saved state (both absent otherwise).
        ...(this._narrated ? { narrated: true } : {}),
        ...(this._narrated && this._mode === 'linear' && !this._detour && this._sceneStates.has(this._currentIndex)
          ? { sceneState: this._sceneStates.get(this._currentIndex) } : {}),
      };
      this._pendingStep = null;
      // Resolves markdownRef/promptRef (docs/sprints/wip/dom-simulations-md-
      // prose-and-explanation-slides.md §6) before the synchronous
      // mountPlugin below — must happen here, not inside a plugin's own
      // init(), because ProgressiveDisclosureMixin's _initDisclosure() calls
      // splitSteps() synchronously and LessonEngine immediately drives the
      // block through the synchronous advanceStep/retreatStep/stepState
      // contract; an async init() would report steps:0 on the first frame.
      this._blockData = await hydrateProseRefs(blockData.data ?? blockData, this._bundleId, blockData.type);
      if (this._destroyed || seq !== this._renderSeq) return;
      if (!this._isPreview && (this._blockData?.socraticRemediation || this._blockData?.type === 'socratic-tutor@1')) {
        import('../../core/socratic/socraticEvalService.js')
          .then((m) => m.warmupSocraticModels())
          .catch(() => {});
      }
      // Clear again right before mount so two concurrent renders can never stack two blocks in container.
      this.container.innerHTML = '';
      const boundary = mountPlugin(blockData.type, this._blockData, this.container, ctx);
      this._mountedEl = boundary?.firstElementChild ?? null;
      if (replay) this._replayAnswered(this._mountedEl, replay, mount);
      if (this._focusMode) this._mountedEl?.setFocusMode?.(true);
      // Focus (Q-105): a block that learns late that it is a card (its scene
      // class loads async) asks for the position to be read again.
      if (this._mountedEl) {
        const el = this._mountedEl;
        el.onFocusCardChange = () => { if (this._focusMode && this._mountedEl === el) this._notifyPosition(); };
        el.onStepChange = () => { if (this._mountedEl === el) { this._notifyProgress(); this._notifyPosition(); } };
      }
      if (this._narrated && this._narrCalm) this._mountedEl?.setNarrationCalm?.(true);
      if (this._narrated && this._narrReading) this._mountedEl?.setNarrationReading?.(true);
      if (this._narrated && this._narrHold) this._applyPromptHold();
      this._mountedBlockIndex = this._mode === 'linear' ? this._currentIndex : null;
      this._mountedInDetour = !!this._detour;

      // Hook into block's onAnswer for flow branching
      if (this._mode === 'flow' && this._mountedEl?.onAnswer) {
        this._mountedEl.onAnswer(({ branchTag }) => {
          const node = this.lessonData.flow[this._currentNodeId];
          const next = node?.branches?.[branchTag] ?? node?.next;
          if (next) this.navigateToNode(next);
          else this._complete();
        });
      }

      // Auto-advance for flow mode without decision blocks
      if (this._mode === 'flow') {
        const node = this.lessonData.flow[this._currentNodeId];
        if (node?.next && !node.branches) {
          // Leaf node — advance after reportProgress says complete
          if (this._mountedEl?.reportProgress) {
            this._mountedEl.reportProgress(({ completed }) => {
              if (completed) setTimeout(() => this.navigateToNode(node.next), 400);
            });
          }
        }
      }
    } catch (e) {
      ErrorReporter.reportError(e, { component: 'LessonEngine', blockType: blockData.type });
      // Its plugin's code did not arrive (offline, not cached yet): say so
      // instead of leaving the slide blank (Q-100b).
      if (!this.container.childElementCount) this._showUnavailable('slide');
    }

    // A new block may be one autoplay must not run on — a question, or
    // anything with no steps. `setAutoplay` re-checks and switches itself off,
    // telling the shell so the toggle flips rather than lying.
    if (this._autoplay) {
      if (this._canAutoplay()) this._scheduleAuto();
      else this.setAutoplay(false);
    }

    this._notifyProgress();
    A11yAnnouncer.announce(`Block ${this._progressCurrent()} of ${this._progressTotal()}`);

    // Lets AssetPrefetcher (src/core/AssetPrefetcher.js) warm the *next*
    // block's media/simulation module while the student is still looking
    // at this one, so navigating forward doesn't visibly stall on a fetch
    // — see the matching 'test:beat-changed' in TestEngine.js. Purely
    // additive: nothing here changes behavior if no listener is attached.
    EventBus.emit('lesson:beat-changed', {
      lessonId: this.lessonId,
      current: this._blockData,
      next: this._nextBlockEntries(),
      // The next two slides (Q-45): OfflinePrefetcher fetches all they need
      // ahead of the learner, before the rest of the lesson.
      ahead: this._aheadBlockEntries(2),
    });

    this._notifyPosition();
  }

  /** See `onPositionChange`'s own doc comment — called on both a full
   *  block/node render and an intra-block beat step. */
  _notifyPosition() {
    if (this.onPositionChange) {
      this.onPositionChange({
        mode: this._mode,
        blockIndex: this._mode === 'linear' ? this._currentIndex : null,
        nodeId: this._mode === 'flow' ? this._currentNodeId : null,
        step: this.stepState().step,
        detour: this._detour ? { index: this._detour.index } : null,
      });
    }
  }

  /**
   * The block(s) that could come after the one just rendered, in the same
   * `{ data }` (already resolved, e.g. an inline block) or `{ ref }` (a
   * blockRef/flow-node path still needing a fetch) shape `_render()`
   * itself resolves from — mirrors its own blockRef/node.block resolution
   * exactly so prefetching a path always agrees with what actually loads.
   * Flow mode can have more than one reachable next node (branches), so
   * this returns an array; linear mode's array is 0 or 1 long.
   */
  _nextBlockEntries() {
    if (this._mode === 'linear') {
      const next = this._linearEntry((this.lessonData.blocks || [])[this._currentIndex + 1]);
      return next ? [next] : [];
    }
    const node = this.lessonData.flow?.[this._currentNodeId];
    if (!node) return [];
    const nextNodeIds = node.branches ? Object.values(node.branches) : (node.next ? [node.next] : []);
    return nextNodeIds
      .map((nodeId) => this.lessonData.flow?.[nodeId]?.block)
      .filter(Boolean)
      .map((blockRef) => this._flowEntry(blockRef));
  }

  /**
   * The blocks up to `depth` slides after the current one, nearest first,
   * in the same entry shape as _nextBlockEntries(). Flow mode follows every
   * branch, capped at 6 entries.
   */
  _aheadBlockEntries(depth = 2) {
    if (this._mode === 'linear') {
      const blocks = this.lessonData.blocks || [];
      const out = [];
      for (let i = 1; i <= depth; i++) {
        const e = this._linearEntry(blocks[this._currentIndex + i]);
        if (e) out.push(e);
      }
      return out;
    }
    const flow = this.lessonData.flow || {};
    const out = [];
    const seenIds = new Set([this._currentNodeId]);
    let level = [this._currentNodeId];
    for (let d = 0; d < depth && out.length < 6; d++) {
      const nextLevel = [];
      for (const id of level) {
        const node = flow[id];
        if (!node) continue;
        for (const n of node.branches ? Object.values(node.branches) : (node.next ? [node.next] : [])) {
          if (seenIds.has(n)) continue;
          seenIds.add(n);
          nextLevel.push(n);
          if (flow[n]?.block && out.length < 6) out.push(this._flowEntry(flow[n].block));
        }
      }
      level = nextLevel;
    }
    return out;
  }

  /**
   * Every block the lesson can show, in the same entry shape as
   * _nextBlockEntries(): all of lessonData.blocks in linear mode, every
   * flow node's block in flow mode. OfflinePrefetcher (via
   * 'lesson:opened') caches all of them so the lesson works offline.
   */
  _allBlockEntries() {
    if (this._mode === 'linear') {
      return (this.lessonData.blocks || []).map((b) => this._linearEntry(b)).filter(Boolean);
    }
    return Object.values(this.lessonData.flow || {})
      .map((node) => node?.block)
      .filter(Boolean)
      .map((blockRef) => this._flowEntry(blockRef));
  }

  /**
   * A lesson or slide whose files did not arrive (Q-100b): the shared
   * <media-wait> card ("not saved for offline yet" offline, "did not load"
   * online) in place of blank space. A slide retries itself on Try again and
   * when the device comes back online; a lesson asks to be opened again.
   */
  _showUnavailable(kind) {
    const card = document.createElement('media-wait');
    card.setAttribute('kind', kind);
    card.setAttribute('state', 'missing');
    card.style.cssText = 'border-radius: 16px; min-height: 260px;';
    if (kind === 'slide') {
      card.setAttribute('retryable', '');
      card.addEventListener('media-retry', () => { if (card.isConnected) this._render(); });
    }
    this.container.replaceChildren(card);
  }

  /** One linear-mode lessonData.blocks[] item as a prefetch entry. */
  _linearEntry(block) {
    // Shared with OfflineAvailability (core/lessonEntries.js), so the
    // offline marks and the prefetch agree on what a slide needs.
    return linearEntry(block, this._bundleId);
  }

  /** One flow node's block ref as a prefetch entry (same resolution as _render()). */
  _flowEntry(blockRef) {
    return flowEntry(blockRef, this._bundleId);
  }

  async _complete() {
    this.setAutoplay(false);
    const mark = LookManager.brand()?.icons?.party;
    this.container.innerHTML = `<div role="status" style="text-align:center;padding:2rem"><strong>${mark ? `${mark} ` : ''}Lesson complete!</strong></div>`;
    this._completed = true;
    this._completedAt = this._completedAt ?? Date.now();
    if (!this._isPreview) {
      // Stars keep the best result across replays; an additive field on the
      // existing record, so no migration (data-model.md section 12).
      this._stars = Math.max(this._stars || 0, lessonStars(this._firstTry?.values() || []));
      await ProgressStore.put('lessonProgress', {
        ...this._progressStamp(),
        profileId: this.profileId,
        lessonId: this.lessonId,
        stars: this._stars,
        completed: true,
        completedAt: this._completedAt,
        currentIndex: this._currentIndex,
        currentNodeId: this._currentNodeId,
        detour: null,
        ...this._spineSets(),
        timeSpentMs: this._clock.tick(),
        // Both plain additive fields on an existing record — no migration
        // needed (see _saveProgress()'s own comment on this). lastUpdated
        // was missing here even though _saveProgress() already sets it,
        // erasing it exactly when a record is marked done (cross-device-sync
        // sprint, Stage 1). lastAccessedAt feeds HomeDashboard's Continue
        // Learning rail (bookshelf sprint) — a lesson finished in the same
        // visit it was opened still needs a timestamp to sort by.
        lastUpdated: Date.now(),
        lastAccessedAt: Date.now(),
      });
    }
    EventBus.emit('lesson:complete', { profileId: this.profileId, lessonId: this.lessonId });
    if (this.onComplete) this.onComplete();
  }

  // ── Progress ─────────────────────────────────────────────────────────────────

  _blockIdOf(b) {
    return b?.id ?? b?.blockRef ?? null;
  }

  /**
   * Identity fields stamped on every lessonProgress write. The writes are
   * whole-record puts, so the previously stored record is spread first to
   * keep fields this engine does not know about.
   */
  _progressStamp() {
    const d = this.lessonData || {};
    const m = String(this.lessonId || '').match(/courses\/(.+?)\//);
    const prev = this._savedRecord || {};
    const topicIds = Array.isArray(d.topicIds) ? d.topicIds : (d.topicId ? [d.topicId] : []);
    const block = this._mode === 'linear' ? (d.blocks || [])[this._currentIndex] : null;
    return {
      ...prev,
      bundleId: this._bundleId ?? (m ? m[1] : null),
      moduleId: this.moduleId ?? prev.moduleId ?? null,
      chapterId: d.chapterId ?? null,
      topicIds,
      currentBlockId: block ? this._blockIdOf(block) : (prev.currentBlockId ?? null),
    };
  }

  /** One calibrationEvents row for a metacognitive act; never throws, never in preview. */
  _logCalibration(kind, fields = {}) {
    if (this._isPreview) return null;
    const d = this.lessonData || {};
    // Maths rows carry no questionKey of their own; add the mounted one so the
    // misconception record can schedule a re-ask (P-086). Only these kinds:
    // the museum reads questionKey on misconception rows.
    if ((kind === 'mistake' || kind === 'math-move') && fields.data && fields.data.questionKey == null) {
      const qk = this._questionKeyNow();
      if (qk) fields = { ...fields, data: { ...fields.data, questionKey: qk } };
    }
    const full = { bundleId: this._bundleId ?? null, lessonId: this.lessonId ?? null, chapterId: d.chapterId ?? null, ...fields };
    if (Array.isArray(this._ideaRows)) this._ideaRows.push({ kind, at: new Date().toISOString(), ...full, data: { ...(full.data || {}) } });
    return Calibration.record(this.profileId, kind, full);
  }

  /**
   * The misconception record from this lesson's cached rows (P-086).
   * priorOnly: leave out the rows the current answer just wrote (the mounted
   * item's ref, within the record's WINDOW): the record before this answer.
   */
  _ideaRecordNow({ priorOnly = false } = {}) {
    let rows = this._ideaRows || [];
    if (priorOnly) {
      const cut = Date.now() - IDEA_WINDOW;
      const ref = this._mountedEl?._data?.id ?? null;
      // Practice re-ask rows (reask, theory retired) never come from this answer: always keep them.
      const practice = (r) => r.kind === 'reask' || (r.kind === 'theory' && r.data?.phase === 'retired');
      rows = rows.filter((r) => practice(r) || !(Date.parse(r.at) >= cut && ref != null && (r.ref === ref || r.data?.questionId === ref || r.data?.blockId === ref || r.data?.itemId === ref)));
    }
    try { return ideaRecord(rows, new Date(), { catalog: this._ideaCatalog }); } catch { return new Map(); }
  }

  /** A `tested` row for a graded answer on a tagged item (P-086); untagged items write nothing. */
  _logTested(signal, correct) {
    if (this._isPreview) return;
    try {
      const data = this._mountedEl?._data;
      const sig = signal || {};
      const row = testedEvent({
        data, correct, questionKey: this._questionKeyNow(),
        picked: sig.misconception || sig.mistake || null,
        confidence: sig.confidence, via: data?.type,
      });
      if (row) this._logCalibration('tested', { ref: data?.id ?? null, data: row });
    } catch { /* a log never breaks a lesson */ }
  }

  /**
   * The maths pattern line (P-086): after a mistake-tagged miss whose id has
   * evidence on 3+ items, "Same slip again: <label>. That is 5 of 8 questions
   * so far." Shown under the slide until the learner moves on.
   */
  _updatePattern(signal, correct) {
    const id = signal && signal.mistake;
    if (correct || !id || this._isPreview) return;
    try {
      const line = patternLine(this._ideaRecordNow(), id, this._ideaCatalog);
      if (!line) return;
      this._pattern = { ...line, index: this._currentIndex, detour: this._detour ? this._detour.index : null };
      this._notifyProgress();
    } catch { /* never breaks a lesson */ }
  }

  /** The pattern line for the mounted slide, or null. */
  patternNote() {
    const p = this._pattern;
    if (!p || p.index !== this._currentIndex || (this._detour ? this._detour.index : null) !== p.detour) return null;
    return p.text;
  }

  /** One questionAttempts row per graded answer; never throws into the lesson. */
  async _recordAttempt({ correct, score, firstTry }) {
    if (this._isPreview) return;
    try {
      const d = this.lessonData || {};
      const q = this._mountedEl?._data || {};
      const block = this._currentEntry();
      const questionRef = this._challengeFor != null ? (d.blocks || [])[this._currentIndex]?.challenge
        : block?.blockRef ?? block?.ref ?? q.id ?? null;
      const bundleId = this._bundleId ?? null;
      const skillFields = Array.isArray(q.skills) && q.skills.length
        ? {
            skills: [...q.skills],
            localDay: streakDays(new Date()).today,
            unassisted: typeof this._mountedEl?.wasUnassisted === 'function'
              ? !!this._mountedEl.wasUnassisted()
              : !(this._mountedEl?._hintsShown > 0 || this._mountedEl?._probeShown),
          }
        : {};
      await ProgressStore.recordQuestionAttempt({
        profileId: this.profileId,
        questionKey: `${bundleId}::${questionRef ?? q.id ?? 'unknown'}`,
        bundleId,
        questionRef,
        questionId: q.id ?? null,
        chapterId: q.chapterId ?? d.chapterId ?? null,
        topicId: q.topicId ?? d.topicIds?.[0] ?? d.topicId ?? null,
        source: 'lesson',
        sourceId: this.lessonId,
        correct,
        score: typeof score === 'number' ? score : (correct ? 1 : 0),
        maxScore: 1,
        firstTry,
        ...skillFields,
      });
    } catch (e) {
      ErrorReporter.reportError(e, { component: 'LessonEngine', op: 'recordQuestionAttempt' });
    }
  }

  _progressCurrent() {
    if (this._mode === 'linear') return this._currentIndex + 1;
    return 1; // flow mode — indeterminate
  }

  _progressTotal() {
    if (this._mode === 'linear') return (this.lessonData?.blocks || []).length;
    return null;
  }

  /**
   * Progress stays *integral*. The tempting `current = blockIndex + (step+1)/steps`
   * breaks two things at once: `ProgressBar` would render
   * `aria-valuenow="0.67"` and read out "0.67 out of 12", and any
   * `index <= 1` button test leaves Previous disabled at 0.67. The reveal
   * position travels alongside as its own value instead.
   *
   * It has to be a fresh object every call: `onProgress` assigns to Lit
   * properties, and Lit only schedules an update when a value actually
   * changes — with an integer `current` an intra-block step is three no-op
   * assignments, so the buttons and `_canCheck()` would never re-evaluate.
   */
  _notifyProgress() {
    if (this.onProgress) {
      this.onProgress(this._progressCurrent(), this._progressTotal(), {
        ...this.stepState(),
        canGoBack: this.canGoBack(),
        canGoForward: this.canGoForward(),
        // Spine + detours: the bar draws a loop off the current segment.
        detour: this.detourState(),
        chips: this.forkChips(),
        pattern: this.patternNote(),
        challenge: this._challengeFor != null,
        question: !!QuestionRegistry._registry?.[this._blockData?.type],
      });
    }
  }

  /** The id sets kept on lessonProgress (empty ones omitted). */
  _spineSets() {
    const out = {};
    if (this._seenDetours.size) out.seenDetours = [...this._seenDetours];
    if (this._compressed.size) out.compressed = [...this._compressed];
    if (this._expanded.size) out.expanded = [...this._expanded];
    if (this._forksTaken.size) out.forksTaken = [...this._forksTaken];
    return out;
  }

  _scheduleSave() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this._saveProgress(), SAVE_DEBOUNCE_MS);
  }

  async _saveProgress() {
    clearTimeout(this._saveTimer);
    if (this._isPreview) return;
    await ProgressStore.put('lessonProgress', {
      ...this._progressStamp(),
      profileId: this.profileId,
      lessonId: this.lessonId,
      currentIndex: this._currentIndex,
      currentNodeId: this._currentNodeId,
      // Plain fields on an existing record — no new store, index or keyPath,
      // so no migration is required (invariant 5 covers schema changes).
      currentStep: this.stepState().step,
      // Spine + detours (Q-135a S2): additive fields, no index, no migration.
      // Resume lands at the start of the detour; Back pops to the fork.
      spineIndex: this._currentIndex,
      detour: this._detour ? { ref: this._detour.ref, index: this._detour.index } : null,
      backStack: this._backStack.map((b) => b.spineIndex),
      ...this._spineSets(),
      // `ProgressStore.put` is a whole-record replace, so anything omitted here
      // is *deleted*. Leaving these out meant simply re-opening a finished
      // lesson silently un-completed it.
      completed: this._completed,
      completedAt: this._completedAt,
      // Best stars so far, carried for the same whole-record-replace reason.
      ...(this._stars ? { stars: this._stars } : {}),
      lastUpdated: Date.now(),
      lastAccessedAt: Date.now(),
      timeSpentMs: this._clock.tick(),
    });
  }

  destroy() {
    this._destroyed = true;
    this._renderSeq++;
    if (this._gradedListener) EventBus.off('question:graded', this._gradedListener);
    if (this._predictionListener) EventBus.off('poe:prediction-submitted', this._predictionListener);
    if (this._holdAskListener) { EventBus.off('lesson:explanation-hold?', this._holdAskListener); EventBus.emit('lesson:explanation-hold', { hold: false }); }
    clearTimeout(this._saveTimer);
    this._clearAutoTimer();
    document.removeEventListener('visibilitychange', this._visibilityListener);
    this.container.innerHTML = '';
    this._mountedEl = null;
    this._remediationDrawerHost = null;
    this._remediationEl = null;
  }

  /**
   * Additive Mistake-Help drawer hook (`socraticRemediation`) — LessonEngine only
   * (never runs in TestEngine exam mode). Preserves the initial `questionAttempts`
   * record written by `_recordAttempt()` untouched, maps the selected option or
   * wrong value to `initialMisconceptionId`, resolves `repairMode` (`"socratic"`
   * vs `"direct-baseline"`), and mounts `socratic-tutor@1` via `mountPlugin()`.
   */
  async _maybeMountSocraticRemediation(signal) {
    const q = this._mountedEl?._data || this._blockData;
    const remCfg = resolveRemediationConfig(q, this.lessonData, signal);
    if (!remCfg) return;

    const seq = this._renderSeq;
    try {
      await BlockRegistry.loadPlugin('socratic-tutor@1');
      if (this._destroyed || seq !== this._renderSeq) return;

      if (this._remediationDrawerHost?.parentNode) {
        this._remediationDrawerHost.remove();
      }
      const host = document.createElement('div');
      host.className = 'st-remediation-drawer-host';
      host.setAttribute('data-testid', 'socratic-remediation-drawer');
      this.container.appendChild(host);
      this._remediationDrawerHost = host;

      const drawerData = {
        id: `${q?.id || 'item'}-remediation`,
        type: 'socratic-tutor@1',
        drawer: true,
        mode: 'remediation',
        repairMode: remCfg.repairMode,
        packRef: remCfg.packRef,
        targetSkillId: remCfg.targetSkillId,
        initialMisconceptionId: remCfg.initialMisconceptionId,
        returnCheckCellId: remCfg.returnCheckCellId,
        learnerFidelityTier: remCfg.learnerFidelityTier,
        budgetOverrides: remCfg.budgetOverrides,
        workbenches: remCfg.workbenches,
        hostItemId: remCfg.hostItemId,
        initialConfidence: signal?.confidence ?? null,
      };
      const drawerCtx = {
        bundleId: this._bundleId,
        profileId: this.profileId,
        lessonId: this.lessonId,
        chapterId: this.lessonData?.chapterId ?? null,
        isPreview: !!this._isPreview,
        questionKey: this._questionKeyNow(),
        logCalibration: (kind, fields) => this._logCalibration(kind, fields),
      };

      const boundary = mountPlugin('socratic-tutor@1', drawerData, host, drawerCtx);
      this._remediationEl = boundary?.firstElementChild ?? null;
    } catch (err) {
      ErrorReporter.reportError(err, { component: 'LessonEngine', op: 'mountSocraticRemediation' });
    }
  }
}
