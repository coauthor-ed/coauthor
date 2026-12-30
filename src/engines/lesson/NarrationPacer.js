/**
 * NarrationPacer: narrated mode for a lesson that carries `narrationRef`
 * (PLAN.md W1, "one lesson, one cursor, two ways of moving it").
 *
 * There is no second renderer. Narrated mode is the normal lesson view plus
 * this pacer: it plays each beat's audio and, when the audio ends, moves the
 * one LessonEngine cursor on with the same `next({ auto: true })` the
 * autoplay timer uses. Switching between text and narrated mode never moves
 * the cursor and never remounts a block or a scene: it only starts or stops
 * the audio and tells the mounted block to swap its prose for captions
 * (`engine.setNarrated()`).
 *
 * - A beat with a segment plays its audio; word timings drive the captions;
 *   `cues` fire the scene's `onCue(id)` at their time (shared with the text
 *   mode's CUE anchors, so each cue fires once a beat in either mode).
 * - A beat with no segment is read on a timer (words / 3 per second), so a
 *   partly narrated lesson still flows.
 * - A question (`await: "answer"`, or any block still waiting for an answer)
 *   is one beat however its stem is staged: the prompt is spoken, its whole
 *   card is shown (a poe-predict's options appear when the prompt ends), and
 *   the pacer waits for the answer. Once graded it holds on the feedback
 *   (`waiting: 'continue'`) until the learner presses Continue; a predict
 *   with a deferred verdict has nothing to read, so it moves on after a short
 *   pause (the block's optional narrationHold(), via the engine).
 * - `await: "interact"` holds after the audio, with a "Your turn" hint.
 *   By default (exploration, Q-90) it ends ONLY on the hint's Done or Skip:
 *   no timer, and no scene signal, ever moves it on (a learner who pressed
 *   one button is not done exploring). `free: true` says the same thing
 *   explicitly. A closed task whose end the scene can detect is marked
 *   `closed: true`: then the scene's DOM `scene-interact-done` event
 *   (CustomEvent, bubbles + composed) from the block, forwarded by
 *   LessonSession to interactDone(), or the older bus signals cue:found /
 *   cue:game-solved, continues it. The scene sends it only when the learner
 *   has FINISHED the task (end of the gesture, state settled, result on
 *   screen; spec W1 Q-41). The pacer then shows "Got it" in the hint for
 *   INTERACT_ACK_MS, so the result can be read, and only then goes on (also
 *   when the task was done during the audio and the audio ends inside that
 *   time). Skip goes on at once.
 * - Headings are never spoken: a segment marked `kind: "heading"` (or
 *   `heading: true`) is passed over at once, and the timed fallback reads the
 *   beat without its heading lines (LessonEngine.narrationPosition()).
 * - A breath between slides (Q-42): when the narration itself moves on to a
 *   new slide (audio end, "Got it", a short after-answer pause), the next
 *   slide's first beat starts SLIDE_BREATH_MS after the last one ended, so
 *   a slide change is never run straight into the next words. A move the
 *   learner makes (Next, Previous, the scrubber, Continue, Skip) starts at
 *   once.
 * - Voices (Q-43): a sidecar may offer several narrator voices
 *   (narrationModel sidecarVoices / segmentForVoice). setVoice() swaps the
 *   voice in place: the beat stays, a playing or paused beat resumes at the
 *   start of the same word in the new voice (mapped by char offset), and a
 *   wait (answer, interact, continue) or the breath stays exactly as it was.
 *   Cue marks already passed do not fire again. Scenes are told time in the
 *   DEFAULT voice's clock (mapVoiceMs), so a scene that logs cue times
 *   (seek(beat, ms)) never sees a jump when the voice changes.
 * - Presenter mode (Q-90, a lecturer in a classroom): `presenter` holds at
 *   the end of every beat (`waiting: 'beat'`, visuals at the beat's end
 *   state) until Next or Play; questions, exploration and feedback waits
 *   are the same as in self-study. presenterNext() finishes a beat at once
 *   (its remaining cues fire, the scene seeks to the beat's end) and asks
 *   the caller to move on; presenterPrev() restarts the beat when more than
 *   PREV_RESTART_MS in, else asks for the previous beat. `muted` silences
 *   the clip but keeps it playing, so word highlight, captions, cues and
 *   focus stay timed exactly as when audible. Presenter off: nothing here
 *   changes self-study narration.
 * - Pause and resume; a hidden tab pauses. Audio is streamed by a plain
 *   media element, never precached (sw.js keeps a same-origin file once
 *   played, and answers its range requests from that copy).
 *
 * - Focus mode (Q-105, owner D39): the same pacer with no audio at all, for
 *   ANY lesson. `focus: true` reads each beat's own markdown on a timer at
 *   reading pace (focusSegment: FOCUS_WORDS_PER_SEC, FOCUS_RATES), holds at
 *   the end of every beat (`waiting: 'beat'`, as presenter mode does) until
 *   Next, and gives a card the learner works (a question, predict,
 *   comprehension set, game: `pos.card`) no caption: the whole card shows
 *   at once (`quiet`) and waits as usual. A show card (a full-width scene or
 *   arcade cabinet, `pos.showCard`) whose beats carry cues (E-F1) steps beat
 *   by beat instead: each beat is timed at reading pace with no caption
 *   (`captionless`, published as quiet), so its cues fire, then holds. A lesson that has a sidecar may
 *   pass it: its segments' words and cues are used (audio never played or
 *   fetched), so scene focus cues keep working.
 * - Focus pacing (pilot 2026-11-26, learner feedback): no word highlight in
 *   silent Focus (narrationWord is never lit, the caption shows a phrase
 *   whole). A beat is stepped PHRASE by phrase (`phrases`, `phrase` in the
 *   state; the view says how it splits a beat through `phrasing(seg)`, or
 *   `{ whole: true }` where it shows the whole beat, e.g. the comic look).
 *   Two pacings, chosen by the lesson's autoplay toggle (setAuto):
 *   - learner-paced (auto off, the default): a phrase shows at once; its
 *     cue timeline still runs at reading pace in the background, then holds
 *     (`waiting: 'phrase'`, or 'beat' after the last phrase). Next shows the
 *     next phrase (firing this phrase's remaining cues first, so the picture
 *     never stays stale), after the last phrase the next beat; Back goes to
 *     the previous phrase, from the first phrase to the previous beat (which
 *     opens on its last phrase).
 *   - autoplay (auto on): phrases, then beats, then slides go on by
 *     themselves at reading pace; a card the learner works or a show card
 *     still holds (and a question still waits for its answer), and a beat
 *     with no words (a picture) shows for AUTO_QUIET_MS. Off stops where it
 *     is: the running phrase ends, then holds for Next.
 * - Explore pause (owner-approved design 2026-11-28): with autoplay on, the
 *   learner working a scene (a slider, a menu, a drag: the scene host's
 *   throttled `sim:activity` on the bus, { held }) stops the phrase's clock
 *   and its cues where they are (`exploring` in the state), so autoplay
 *   never moves on, and no cue moves a slider, under the learner's finger.
 *   It resumes EXPLORE_IDLE_MS after the last activity (never while a
 *   pointer is held; each activity starts the wait again; the last
 *   EXPLORE_COUNTDOWN_MS publish `exploreCountdown` for the view's ring),
 *   or at once on resumeExplore() (the view's resume tap) or play(). The
 *   paused time counts as reading time: the cues it passed fire on resume
 *   (owner option (a): the picture matches the text, even over the
 *   learner's last change), and the phrase still shows at least
 *   EXPLORE_MIN_REMAIN_MS. Next, Back, the scrubber or a new beat end it
 *   as they would a running phrase; autoplay off ends it and holds (Next
 *   goes on); a hidden tab stops its countdown (it starts afresh when the
 *   tab shows); pause() (the Flag sheet) turns it into a plain pause.
 *   `playing` stays true meanwhile, so the view keeps its reading layout.
 * - Settle wait (2026-11-28): with autoplay on, a phrase whose time is up
 *   while the slide's scene is still moving (the host's `sim:busy`, from a
 *   kit scene's busy()) holds until it stops, then dwells SETTLE_LOOK_MS /
 *   rate so the result is seen (also when it stopped just before the phrase
 *   ended); SETTLE_MAX_MS caps the whole wait. `settling` in the state.
 *   Next, Back, a new beat, pause, explore and autoplay off end it as they
 *   would a running phrase. Learner-paced, audio and presenter: unchanged.
 * Business logic, so it lives with the engine (invariant 8): LessonSession
 * only renders the state this publishes and forwards the learner's presses.
 * Everything the browser provides arrives through `env`, so the unit tests
 * drive it with a fake clock and a fake audio element.
 */
import {
  indexSegments, findSegment, wordIndexAt, timedSegment, dueCues, buildTimeline, timelineIndexOf, captionPhrases, focusSentences,
  sidecarVoices, pickVoice, segmentForVoice, mapVoiceMs, focusSegment, FOCUS_RATES, FOCUS_WORDS_PER_SEC, derivedStep,
} from '../../core/narration/narrationModel.js';
import { SIM_ACTIVITY, SIM_BUSY } from '../../core/components/simActivity.js';

/** A beat's step id: the authored STEP id, else its derived b<N> (Q-130), the
 *  same name findSegment and a block's narrationCover keys use. A beat with
 *  no sidecar segment (Focus without audio, an unscripted beat) keeps it. */
export const beatStepId = (pos) => pos?.stepId || derivedStep(pos?.step);

export const NARRATION_RATES = [0.85, 1, 1.15];
/** The DOM event a scene dispatches when the learner did what an
 *  `await: "interact"` beat asked (bubbles + composed; LessonSession forwards it). */
export const SCENE_INTERACT_DONE = 'scene-interact-done';
/** After a graded answer: long enough to see the verdict land. */
const AFTER_ANSWER_MS = { right: 1600, wrong: 3800 };
const TICK_MS = 120;
/** A resume within this of where the clip already is plays on without a seek (Q-90). */
const SEEK_SLACK_MS = 150;
/** After the scene reports the task finished: "Got it" shows this long, so the
 *  learner sees the outcome before the narration goes on (spec W1 Q-41). */
export const INTERACT_ACK_MS = 2000;
/** The narrator's breath between the last beat of a slide and the first of
 *  the next, when the narration moves on by itself (spec W1 Q-42, owner
 *  2026-11-10). Counted from the end of the last beat, so a slow slide load
 *  is part of it, not added to it. Not shortened under reduced motion. */
export const SLIDE_BREATH_MS = 700;
/** Presenter Previous (Q-90): further into the beat than this restarts it;
 *  nearer its start goes to the previous beat (as a media player does). */
export const PREV_RESTART_MS = 1500;
/** Focus autoplay: a beat with no words (a picture alone) shows this long (at rate 1). */
export const AUTO_QUIET_MS = 2500;
/** Explore pause (Focus autoplay): resume this long after the learner's last activity in a scene. */
export const EXPLORE_IDLE_MS = 6000;
/** ...and the phrase then shows at least this much longer (real ms). */
export const EXPLORE_MIN_REMAIN_MS = 2000;
/** ...the last this-many ms of the wait are published as a countdown (the view's ring). */
export const EXPLORE_COUNTDOWN_MS = 2000;
/** ...a pointer held this long with no activity at all counts as let go (a lost release). */
export const EXPLORE_HELD_MAX_MS = 30000;
/** The scene host's activity event (sent by core/components/simActivity.js watchSimActivity). */
export { SIM_ACTIVITY, SIM_BUSY };
/** Settle wait (Focus autoplay): a phrase whose time is up while the slide's
 *  scene is still busy holds until it stops, then the result shows this long
 *  (at rate 1; a slower pace looks longer). Also when it stopped only just now. */
export const SETTLE_LOOK_MS = 1200;
/** ...and the whole wait never runs longer than this past the phrase's own end
 *  (an always-busy scene never stalls autoplay). */
export const SETTLE_MAX_MS = 8000;

/** Cue ids that show a held question/predict card at their word (Q-90). */
export const PROMPT_SHOW_CUE = /^(?:show|focus)\.(?:[\w-]+\+)*(?:options|card)(?:\+[\w-]+)*$/;
/** Time (ms) of the earliest card-showing cue of a prompt beat, or null. */
export function promptShowCueMs(cues) {
  let best = null;
  for (const c of cues || []) {
    if (c && PROMPT_SHOW_CUE.test(String(c.id)) && Number.isFinite(c.t) && (best == null || c.t < best)) best = c.t;
  }
  return best;
}

/** One key per mounted block (linear index, or flow node). */
const blockKey = (pos) => `${pos.blockIndex ?? ''}|${pos.nodeId ?? ''}|${pos.blockId ?? ''}`;
const isPredict = (pos) => /^poe-predict@/.test(String(pos?.blockType || ''));
/** A segment that is only a heading: never spoken. */
const isHeading = (seg) => !!seg && (seg.kind === 'heading' || seg.heading === true);
/** Focus (Q-105): a card the learner works (question, predict, game). */
const isCard = (pos) => !!pos && (!!pos.card || !!pos.needsAnswer);
/** Focus (E-F1): a card only shown (a full-width scene, an arcade cabinet), not worked. */
const isShowCard = (pos) => !!pos?.showCard && !pos.needsAnswer;

function browserEnv() {
  return {
    createAudio: () => { const a = new Audio(); a.preload = 'auto'; return a; },
    setTimeout: (f, ms) => setTimeout(f, ms),
    clearTimeout: (id) => clearTimeout(id),
    setInterval: (f, ms) => setInterval(f, ms),
    clearInterval: (id) => clearInterval(id),
    now: () => performance.now(),
    doc: typeof document !== 'undefined' ? document : null,
    bus: null,
  };
}

export class NarrationPacer {
  /**
   * @param {object} engine  a LessonEngine (or a stand-in with the same calls:
   *   narrationPosition(), next({auto}), seekTo(pos), setNarrated(on),
   *   setAutoplay(on), revealAllSteps(), fireSceneCue(id), seekScene(beat, ms),
   *   hasUnansweredQuestion(), lessonData)
   * @param {object} sidecar  the parsed coauthor-narration@1 file
   * @param {{ audioBase?: (rel: string) => string, env?: object, bus?: object, voice?: string }} [opts]
   *   audioBase resolves a segment's `audio` (relative to the sidecar).
   *   voice: the learner's stored voice id (the sidecar's default if it is not offered).
   *   bus: the EventBus, for question:graded / minigame:solved / poe:prediction-submitted /
   *   cue:found / cue:game-solved.
   */
  constructor(engine, sidecar, { audioBase = (p) => p, env = null, bus = null, voice = null, muted = false, presenter = false, focus = false, rate = 1, auto = false, phrasing = null } = {}) {
    this.engine = engine;
    this.focus = !!focus;          // Q-105: Focus mode, no audio (see the file comment)
    this.auto = this.focus && !!auto; // Focus pacing: false = learner-paced, true = autoplay
    /** (seg) => focusSentences options ({ shortBeat, longSentence, tail }), or { whole: true }: how a Focus beat is stepped. */
    this.phrasing = typeof phrasing === 'function' ? phrasing : null;
    this._phrases = null;          // Focus: this beat's phrases as word ranges, or null (one unit)
    this._phrase = 0;              // Focus: the phrase on screen
    this._quietDone = false;       // Focus autoplay: a wordless beat has had its dwell
    this._startAtLast = false;     // Focus Back into the previous beat: open on its last phrase
    this._hidPaused = false;       // Focus: paused by a hidden tab, resumes when it shows again
    this._explore = null;          // Focus autoplay explore pause: { held, since, offset, deadline, countdown }
    this._exploreTimer = null;     // resume (or, while held, the lost-release failsafe)
    this._exploreCdTimer = null;   // the countdown's start
    this._minLeftMs = 0;           // after an explore pause: the resumed phrase runs at least this long
    this._settle = null;           // Focus autoplay settle wait: { go, until, phase: 'busy' | 'look' } (its timer is this._timer)
    this._busyBlocks = new Set();  // blocks whose scene last said busy (sim:busy; '' = no block id)
    this._busyEndAt = new Map();   // block -> env.now() its scene last stopped
    this._runEnd = null;           // beat ms the running timed read ends at (its phrase's end)
    this.sidecar = sidecar || { segments: [] };
    this.index = indexSegments(this.sidecar);
    this.voices = this.focus ? [] : sidecarVoices(this.sidecar);
    this.voice = this.focus ? null : pickVoice(this.sidecar, voice);
    this.rates = this.focus ? FOCUS_RATES : NARRATION_RATES;
    this.audioBase = audioBase;
    this.env = { ...browserEnv(), ...(env || {}) };
    this.bus = bus || this.env.bus;
    this.narrated = false;
    this.playing = false;
    this.rate = this.rates.includes(rate) ? rate : 1;
    this.muted = !!muted;         // Q-90: the clip plays silently; the timeline runs on
    this.presenter = !!presenter; // Q-90: hold at the end of every beat
    this.waiting = null;          // null | 'answer' | 'interact' | 'continue' | 'beat' (presenter hold) | 'phrase' (Focus, a held phrase)
    this.blocked = false;         // the browser refused to start audio
    this.ended = false;           // the lesson finished under narration
    this._key = null;             // `${blockIndex}:${step}` of the loaded beat
    this._pos = null;
    this._seg = null;             // segment (real or timed stand-in) of this beat, in this.voice
    this._baseSeg = null;         // the sidecar's own segment (default voice), or null
    this._breathFrom = null;      // {key, t}: the narration moved on by itself from block key at t
    this._breathUntil = 0;        // env.now() before which a new slide's first beat waits (Q-42)
    this._breathing = false;
    this._sceneFloor = 0;         // after a voice switch: scene time never steps back below this
    this._lastSceneMs = 0;
    this._offset = 0;             // media ms into this beat
    this._startedAt = 0;          // env.now() when the current run started
    this._fired = new Set();
    this._answered = false;
    this._holdAfter = false;      // answered, and the feedback wants reading
    this._interacted = false;
    this._ack = false;            // "Got it": the task was detected, dwelling before going on
    this._ackUntil = 0;           // env.now() until which a finished task still dwells
    this._ackTimer = null;
    this._promptBlock = null;     // block key of a question shown as one beat
    this._knownIds = new Map();
    this._listeners = new Set();
    this._timer = null;
    this._tick = null;
    this._afterTimer = null;
    this._audio = null;
    this._audioSrc = '';

    const doc = this.env.doc;
    this._onVisibility = () => {
      if (doc?.hidden) {
        // Exploring: the countdown stops (a lost release is forgotten); it starts afresh on return.
        if (this._explore) { this._clearExploreTimers(); this._explore.held = false; this._explore.countdown = false; this._hidPaused = true; return; }
        if (this.playing) { this.pause(); this._hidPaused = true; }
        return;
      }
      // Focus has no pause button: a tab shown again goes on by itself.
      if (this._hidPaused) {
        this._hidPaused = false;
        if (this._explore) { this._armExplore(true); return; }
        if (this.focus && this.narrated && !this.playing && !this.ended) this.play();
      }
    };
    doc?.addEventListener?.('visibilitychange', this._onVisibility);

    this._onGraded = (p = {}) => {
      if (p.lessonId && engine.lessonId && p.lessonId !== engine.lessonId) return;
      this._onAnswer(!!p.correct);
    };
    this._onPredict = (p = {}) => this._onAnswer(!!p.isCorrect);
    this._onInteract = () => this._onInteracted();
    // mini-game@1 announces a win as minigame:solved, never question:graded:
    // it answers the beat's 'answer' wait like a right answer.
    this._onGameSolved = () => this._onAnswer(true);
    this._onSimComplete = (p) => this._onSimDone(p);
    // An ask beat (Q-135a) has no right answer: a tap answers its wait.
    this._onAsk = () => this._onAnswer(true);
    this._onSimActivity = (p) => this._simActivity(p);
    this._onSimBusy = (p) => this._simBusy(p);
    if (this.bus) {
      this.bus.on(SIM_ACTIVITY, this._onSimActivity);
      this.bus.on(SIM_BUSY, this._onSimBusy);
      this.bus.on('ask:answered', this._onAsk);
      this.bus.on('question:graded', this._onGraded);
      this.bus.on('minigame:solved', this._onGameSolved);
      this.bus.on('contentblock:sim-complete', this._onSimComplete);
      this.bus.on('poe:prediction-submitted', this._onPredict);
      this.bus.on('cue:found', this._onInteract);
      this.bus.on('cue:game-solved', this._onInteract);
    }
  }

  // ── state out ──────────────────────────────────────────────────────────

  /** @param {(state: object) => void} fn  called on every change; returns an unsubscribe. */
  subscribe(fn) {
    this._listeners.add(fn);
    fn(this.state());
    return () => this._listeners.delete(fn);
  }

  state() {
    const seg = this._seg;
    const ms = this._mediaMs();
    const timeline = this.timeline();
    const pos = this._pos;
    return {
      narrated: this.narrated,
      playing: this.playing,
      waiting: this.waiting,
      ack: this._ack,
      // the "Your turn" box offers Done: every interact wait but a closed task (Q-90)
      free: !!seg && seg.await === 'interact' && !seg.closed,
      closed: !!seg?.closed,
      breathing: this._breathing,
      voice: this.voice,
      voices: this.voices,
      blocked: this.blocked,
      ended: this.ended,
      rate: this.rate,
      muted: this.muted,
      presenter: this.presenter,
      focus: this.focus,
      auto: this.auto,
      // Focus: the beat's phrases (word ranges; null = the beat is one unit) and the one on screen
      phrases: this.focus ? this._phrases : null,
      phrase: this.focus ? this._phrase : -1,
      // Explore pause (Focus autoplay): held = a pointer is down in the scene;
      // leftMs = until it resumes (null while held); countdown = its last EXPLORE_COUNTDOWN_MS.
      exploring: !!this._explore,
      exploreHeld: !!this._explore?.held,
      exploreLeftMs: this._explore && this._explore.deadline != null ? Math.max(0, this._explore.deadline - this.env.now()) : null,
      exploreCountdown: !!this._explore?.countdown,
      settling: !!this._settle,
      rates: this.rates,
      // Focus (Q-105): a card shown with no caption, and the beat's heading
      // (a show card's captionless beat counts: its cues run, no caption shows)
      quiet: !!(seg?.quiet || seg?.captionless),
      kicker: this.focus ? (seg?.heading || '') : '',
      segment: seg,
      timed: !!seg?.timed,
      ms,
      durationMs: seg ? (seg.durationMs || 0) : 0,
      wordIndex: seg ? wordIndexAt(seg.words, ms) : -1,
      timeline,
      timelineIndex: pos ? timelineIndexOf(timeline, { blockIndex: pos.blockIndex, beatIndex: pos.step }) : -1,
      // 'held' = the card is hidden while its prompt is spoken; 'shown' = a
      // prompt beat whose card is on screen (its stem carries the words).
      prompt: !this._holdBeat || this._promptDone ? null
        : (this.narrated && this.playing && !this.waiting && ms < this._holdUntil) ? 'held' : 'shown',
    };
  }

  _emit() {
    const s = this.state();
    this._applyPromptHold(s);
    // The spoken word, for a block that lights it in its own prose (a text slide).
    const hlSeg = this.narrated ? s.segment : null;
    // A captionless beat (a show card) still hands over its cues, never a lit
    // word; silent Focus never lights a word either (pilot 2026-11-26).
    const hlWi = hlSeg && !hlSeg.captionless && !this.focus ? s.wordIndex : -1;
    if (hlSeg !== this._hlSeg || hlWi !== this._hlWi) {
      this._hlSeg = hlSeg;
      this._hlWi = hlWi;
      try { this.engine.narrationWord?.(hlSeg, hlWi); } catch (e) { console.error('narration word', e); }
    }
    // Silent Focus: the step shown, for a block that shows its own words step by step (the comic Lens).
    const fSeg = this.focus && this.narrated ? s.segment : null;
    const fk = fSeg ? Math.max(0, this._phrase) : -1;
    if (fSeg !== this._fSeg || fk !== this._fk) {
      this._fSeg = fSeg;
      this._fk = fk;
      try { this.engine.narrationPhrase?.(fSeg, fk); } catch (e) { console.error('narration phrase', e); }
    }
    for (const fn of this._listeners) {
      try { fn(s); } catch (e) { console.error('narration listener', e); }
    }
  }

  /** Hold while the prompt is being spoken: playing (a breath counts), no
   *  wait yet, unanswered, before its last phrase. Pause, Read instead, the
   *  last phrase or an answer shows the card; its staged parts all show then. */
  _applyPromptHold(s) {
    const hold = s.prompt === 'held';
    if (hold === !!this._promptHeld) return;
    this._promptHeld = hold;
    try { this.engine.setNarrationPromptHold?.(hold); } catch (e) { console.error('prompt hold', e); }
    if (!hold && this.narrated && this._holdBeat && !this._promptDone) this.engine.revealAllSteps?.();
  }

  timeline() {
    if (!this._timelineCache || this._timelineIds !== this._knownIds.size) {
      this._timelineIds = this._knownIds.size;
      this._timelineCache = buildTimeline(this.engine.lessonData?.blocks || [], this.index, this._knownIds);
    }
    return this._timelineCache;
  }

  // ── mode switch (never moves the cursor) ────────────────────────────────

  setNarrated(on) {
    on = !!on;
    if (on === this.narrated) return;
    if (on) {
      this.narrated = true;
      this.ended = false;
      this.engine.setAutoplay?.(false);
      this.engine.setNarrated?.(true);
      this._sync(this.engine.narrationPosition?.());
      // Switched on while a question was already loaded: show its whole card now.
      if (this._pos?.needsAnswer && !isPredict(this._pos)) this.engine.revealAllSteps?.();
      this.play();
    } else {
      this.pause();
      this._clearExplore();
      this.narrated = false;
      this.waiting = null;
      this._clearAfter();
      this._clearAck();
      this.engine.setNarrated?.(false);
      this._emit();
    }
  }

  // ── transport ──────────────────────────────────────────────────────────

  play() {
    if (!this.narrated) { this.setNarrated(true); return; }
    if (this.ended) return;
    if (this._explore) { this._resumeExplore(); return; }
    this.playing = true;
    this.blocked = false;
    if (!this._seg) this._sync(this.engine.narrationPosition?.());
    if (this.waiting) { this._emit(); return; }
    this._run();
  }

  pause() {
    if (!this.playing) return;
    this._offset = this._mediaMs();
    this._clearExplore(); // the Flag sheet, the blank key: a plain pause from here
    this._breathUntil = 0; // resuming speaks at once
    this.playing = false;
    this._stopRun();
    this._clearAfter();
    this._emit();
  }

  toggle() {
    if (this.waiting === 'phrase') { this._nextPhrase(); return; }
    if (this.waiting === 'interact' || this.waiting === 'continue' || this.waiting === 'beat') { this.continueFromWait(); return; }
    if (this._explore) { this._resumeExplore(); return; }
    if (this.playing) this.pause(); else this.play();
  }

  setRate(r) {
    const next = this.rates.includes(r) ? r : 1;
    if (next === this.rate) return;
    const wasRunning = this.playing && !this.waiting && !this._explore;
    if (wasRunning) { this._offset = this._mediaMs(); this._stopRun(); }
    this.rate = next;
    if (this._audio) this._audio.playbackRate = next;
    if (wasRunning) this._run();
    else this._emit();
  }

  /** Mute (Q-90): the clip keeps playing silently, so the word highlight,
   *  captions, cues and focus stay timed exactly as when audible. */
  setMuted(on) {
    on = !!on;
    if (on === this.muted) return;
    this.muted = on;
    if (this._audio) this._audio.muted = on;
    this._emit();
  }

  /** Presenter mode (Q-90). Off at a presenter hold goes on, as self-study would have. */
  setPresenter(on) {
    on = !!on;
    if (on === this.presenter) return;
    this.presenter = on;
    if (!on && this.waiting === 'beat' && this.playing) { this.continueFromWait(); return; }
    this._emit();
  }

  /**
   * Focus pacing (pilot 2026-11-26): autoplay on goes on from where the
   * learner is (a held phrase or beat moves on at once, unless it is a card);
   * off stops where it is (the running phrase ends, then holds for Next).
   */
  setAuto(on) {
    on = !!on;
    if (!this.focus || on === this.auto) return;
    this.auto = on;
    // Off while exploring: held where it is, as autoplay off holds (Next goes on).
    if (!on && this._explore) {
      this._clearExplore();
      this.waiting = this._lastPhrase() ? 'beat' : 'phrase';
    }
    // Off while waiting for the scene to settle: holds there, as learner-paced Focus does.
    if (!on && this._settle) {
      const kind = this._settle.kind;
      this._stopRun();
      if (kind === 'finish' && isHeading(this._seg)) { this._advance(); return; }
      this.waiting = kind === 'phrase' ? 'phrase' : 'beat';
      if (kind !== 'phrase') this._seekScene(this._offset);
    }
    if (on && this.narrated && !this.ended) {
      if (this.waiting === 'phrase') { this._nextPhrase(); return; }
      if (this.waiting === 'beat' && !isCard(this._pos) && !isHeading(this._seg)) { this.continueFromWait(); return; }
      if (!this.playing) { this.play(); return; }
    }
    this._emit();
  }

  /** Focus: the view's phrasing changed (Full text, a rotated phone): split
   *  the beat again, keeping the first word on screen in view. */
  rephrase() {
    if (!this.focus || !this._seg) return;
    const old = this._phrases;
    const first = old ? old[Math.min(this._phrase, old.length - 1)]?.[0] ?? 0 : 0;
    this._phrases = this._computePhrases(this._seg);
    const ph = this._phrases;
    this._phrase = ph ? Math.max(0, ph.findIndex(([a, b]) => first >= a && first <= b)) : 0;
    this._emit();
  }

  /**
   * Presenter Next (Q-90). Returns what the caller still has to do:
   * - 'navigate': the beat is finished (remaining cues fired, scene at the
   *   beat's end); move the cursor on (LessonSession's own Next, so a page
   *   turn and the end of the lesson behave as usual). Playing from there.
   * - 'handled': a wait was ended (hold, exploration Done, feedback
   *   Continue), the breath was cut short, or a question prompt was finished
   *   and now waits for its answer.
   * - 'none': a question waits for its answer; Next does nothing (the
   *   presenter answers on screen). A strip button may still skip it.
   */
  presenterNext() {
    if (!this.narrated || this.ended) return 'navigate';
    if (this.waiting === 'answer') return 'none';
    // Focus: a held phrase shows the next one.
    if (this.waiting === 'phrase') { this._nextPhrase(); return 'handled'; }
    if (this.waiting) { this.continueFromWait(); return 'handled'; }
    if (this._breathing) {
      this._stopRun();
      this._breathUntil = 0;
      this.playing = true;
      this._run();
      return 'handled';
    }
    const seg = this._seg;
    if (!seg) { this.playing = true; return 'navigate'; }
    const needAnswer = (seg.await === 'answer' || this._pos?.needsAnswer) && !this._answered
      && this.engine.hasUnansweredQuestion?.() !== false;
    // Focus: mid-beat, Next shows the next phrase (this one's cues fire first).
    if (this.focus && !needAnswer && this._nextPhrase()) return 'handled';
    this.playing = true;
    if (needAnswer) { this._finish(); return 'handled'; }
    this._completeBeat();
    return 'navigate';
  }

  /**
   * Presenter Previous (Q-90): more than PREV_RESTART_MS into the beat (a
   * hold counts as its end), or on the lesson's first beat, restarts it;
   * else 'navigate' (the caller goes to the previous beat). A question's
   * answer or feedback wait also navigates. Plays from there.
   */
  presenterPrev({ canBack = true } = {}) {
    if (!this.narrated || this.ended) return 'navigate';
    if (this.waiting === 'answer' || this.waiting === 'continue') { this.playing = true; return 'navigate'; }
    // Focus: back a phrase; from the first phrase, the previous beat (on its last phrase).
    if (this.focus) {
      if (this._prevPhrase()) return 'handled';
      if (canBack) { this._startAtLast = true; this.playing = true; return 'navigate'; }
    }
    if (this._mediaMs() > PREV_RESTART_MS || !canBack) {
      this._clearAck();
      this._clearAfter();
      this.waiting = null;
      this._interacted = false;
      this._ackUntil = 0;
      this._breathUntil = 0;
      this.playing = true;
      this.restartBeat();
      return 'handled';
    }
    this.playing = true;
    return 'navigate';
  }

  /** Ends the beat in place: its remaining cues fire, the scene is told the
   *  beat's end time, the clip stops. No wait, no advance. */
  _completeBeat() {
    const seg = this._seg;
    this._clearExplore();
    this._stopRun();
    this._breathUntil = 0;
    this._offset = seg?.durationMs || this._offset;
    for (const id of dueCues(seg?.cues, Infinity, this._fired)) {
      this._fired.add(id);
      this.engine.fireSceneCue?.(id);
    }
    this._seekScene(this._offset);
    this._emit();
  }

  /** Scrubber: jump the cursor to timeline entry i (in place inside a block). */
  seekTimeline(i) {
    const e = this.timeline()[i];
    if (!e) return;
    this.engine.seekTo?.({ blockIndex: e.blockIndex, beatIndex: e.beatIndex, inPlace: true });
  }

  /** Back to the start of the current beat. */
  restartBeat() {
    this._offset = 0;
    this._phrase = 0;
    this._fired = new Set();
    this._sceneFloor = 0;
    if (this.playing && !this.waiting) { this._stopRun(); this._run(); } else this._emit();
  }

  /**
   * The learner picked another narrator voice (Q-43). The beat stays: a
   * playing or paused beat goes on from the start of the word being spoken,
   * in the new voice; a beat already heard (a wait for an answer, an
   * interaction, Continue) keeps its wait, and the next beat speaks in the
   * new voice; during the breath the new voice simply starts after it.
   * Returns false when the id is not offered or already chosen.
   */
  setVoice(id) {
    if (!this.voices.some((v) => v.id === id) || id === this.voice) return false;
    const from = this._seg;
    const running = this.playing && !this.waiting && !this._breathing && !!from;
    const ms = this._mediaMs();
    if (running) this._stopRun();
    this.voice = id;
    if (this._baseSeg && from && !from.timed) {
      const to = segmentForVoice(this._baseSeg, id);
      const heard = !!this.waiting || this.needsWaitBeforeStart();
      this._offset = heard ? (to.durationMs || 0) : this._breathing ? 0 : mapVoiceMs(from, to, ms, { wordStart: true });
      this._sceneFloor = this._lastSceneMs;
      this._seg = to;
    }
    if (running) this._run(); else this._emit();
    return true;
  }

  // ── cursor in ──────────────────────────────────────────────────────────

  /**
   * LessonSession forwards every engine position change here (block render
   * and beat step alike). A new beat loads its segment and, while playing,
   * starts it; a repeat of the same position is ignored.
   */
  onPosition(pos) {
    this._sync(pos);
  }

  /** The lesson finished (engine onComplete): narration stops there. */
  onComplete() {
    this._breathFrom = null;
    this._startAtLast = false;
    this.ended = true;
    this.playing = false;
    this.waiting = null;
    this._clearExplore();
    this._stopRun();
    this._clearAfter();
    this._clearAck();
    this._emit();
  }

  _sync(pos) {
    if (!pos) return;
    if (pos.blockId) this._knownIds.set(pos.blockIndex, pos.blockId);
    const key = `${pos.blockIndex}:${pos.step}`;
    // Focus: a scene that turns out to be a game card once its class loads
    // (an arcade cabinet) drops its caption on the same beat.
    const becameCard = this.focus && key === this._key && isCard(pos) && this._seg && !this._seg.quiet && !this._seg.captionless;
    const sameKey = key === this._key && !becameCard;
    const samePromptBlock = !sameKey && this._promptBlock != null && this._promptBlock === blockKey(pos);
    if (sameKey || samePromptBlock) {
      const prevWait = this.waiting;
      const nextNeed = !!pos.needsAnswer;
      this._key = key;
      this._pos = pos;
      // Composite blocks (e.g. socratic-episode@1) step internally without emitting
      // `question:graded`, so their `needsAnswer` state toggles between input steps,
      // explain/ready-observe steps, and the final exit summary on the same block.
      const isSocratic = /^socratic-(?:episode|tutor)@/.test(String(pos.blockType || ''));
      if (this.narrated && isSocratic && this.waiting !== 'continue') {
        if (nextNeed) {
          this._answered = false;
          if (this.waiting !== 'answer') this.waiting = 'answer';
        } else {
          this._answered = true;
          if (this.waiting === 'answer' || this.waiting === null) {
            this.waiting = (this.presenter || (this.focus && (!this.auto || isCard(pos)))) ? 'beat' : null;
          }
        }
      }
      if (this.waiting !== prevWait) this._emit();
      return;
    }
    if (becameCard) { this._key = null; this._promptBlock = null; }
    this._key = key;
    this._pos = pos;
    this._load(pos);
    // A slide the narration moved on to by itself: a breath first (Q-42).
    const bf = this._breathFrom;
    this._breathFrom = null;
    if (bf && bf.key !== blockKey(pos)) this._breathUntil = bf.t + SLIDE_BREATH_MS;
    if (this.narrated && this.playing) this._run();
    else this._emit();
  }

  _load(pos) {
    // A new beat (Next, Back, the scrubber) while exploring: it runs as it would have.
    if (this._explore) { this._clearExplore(); this.playing = true; }
    this._minLeftMs = 0;
    this._stopRun();
    this._clearAfter();
    this.waiting = null;
    this._offset = 0;
    this._fired = new Set();
    this._answered = !pos.needsAnswer;
    this._promptDone = false;
    this._holdAfter = false;
    this._interacted = false;
    this._ackUntil = 0;
    this._clearAck();
    this._breathUntil = 0;
    this._sceneFloor = 0;
    this._lastSceneMs = 0;
    const seg = findSegment(this.index, { block: pos.blockId, stepId: pos.stepId, stepIndex: pos.step });
    this._baseSeg = seg || null;
    if (this.focus) this._seg = this._focusSeg(pos, seg);
    else if (!seg && !String(pos.text || '').trim() && pos.hasSim) {
      // A self-contained simulation/cutscene slide with no narration segment
      // and no prose: hold until the scene signals completion (or learner taps Next).
      this._seg = { block: pos.blockId, step: beatStepId(pos), text: '', words: [], cues: [], durationMs: 0, timed: true, quiet: true, awaitSim: true };
    } else this._seg = seg ? segmentForVoice(seg, this.voice) : timedSegment(pos.text || '', { block: pos.blockId, step: beatStepId(pos) });
    // Focus pacing: the beat's phrases; Back from the next beat opens on the last one.
    this._phrases = this._computePhrases(this._seg);
    this._phrase = 0;
    this._quietDone = false;
    if (this._startAtLast && this._phrases) {
      this._phrase = this._phrases.length - 1;
      this._offset = this._phraseStart(this._phrase);
    }
    this._startAtLast = false;
    // Focus: a show card whose prose or script carries cues steps beat by
    // beat like a text slide (each beat's cues on time); any other card is one beat.
    const showCues = this.focus && isShowCard(pos) && this._showCardCues(pos);
    // An ask beat (a tap question inside a slide, pos.ask) is one beat of the
    // slide, never the whole block: the slide's later beats load as usual (P-094).
    this._promptBlock = !pos.ask && (pos.needsAnswer || seg?.step === 'prompt' || (this.focus && isCard(pos) && !showCues)) ? blockKey(pos) : null;
    // Prompt hold (spec W1 D29n, Q-77): while a question, predict, exercise or
    // game prompt is spoken the card stays hidden (the caption carries the
    // phrase); it shows from the start of the prompt's last phrase.
    // Focus (Q-105) never holds a card back: it shows whole, uncaptioned.
    this._holdBeat = !this.focus && !!seg && (pos.needsAnswer || seg.await === 'answer');
    const ph = this._holdBeat ? captionPhrases(this._seg) : [];
    const lastW = ph.length ? ph[ph.length - 1][0] : -1;
    this._holdUntil = lastW >= 0 ? (this._seg.words?.[lastW]?.[0] ?? 0) : 0;
    // Q-90: a prompt that points at its card ("On the screen are four
    // claims") marks the word with [[show.options]] (or show.card): the
    // card, a predict's options included, shows from there.
    const showAt = this._holdBeat ? promptShowCueMs(this._seg.cues) : null;
    if (showAt != null && showAt < this._holdUntil) this._holdUntil = showAt;
    // A question's stem may itself be staged; narrated, its whole card shows
    // at once. A predict shows its options when the prompt has been spoken.
    if (pos.needsAnswer && this.narrated && !isPredict(pos)) this.engine.revealAllSteps?.();
    if (this.focus && isCard(pos) && !showCues && this.narrated) this.engine.revealAllSteps?.();
  }

  /** A show card that has cues anywhere: in its prose (pos.showCues, every
   *  beat's CUE anchors) or in the sidecar's segments for its block. */
  _showCardCues(pos) {
    if (pos.showCues === true) return true;
    return (this.index.byBlock.get(pos.blockId) || []).some((s) => s && s.step !== 'prompt' && s.cues?.length);
  }

  /**
   * Focus mode's segment for a beat (Q-105). A card is quiet (no caption, no
   * timer: straight to its wait), except a show card's beat with cues (E-F1):
   * timed at reading pace so its cues fire on time, `captionless` (the card
   * keeps its own prose in sight), holding at its end. A beat the sidecar narrates keeps that
   * segment's words and cues, never its audio. Any other beat reads its own
   * markdown at reading pace; a beat with no words (a picture, a heading
   * alone) is quiet too and simply holds for Next.
   */
  _focusSeg(pos, seg) {
    const base = { block: pos.blockId, step: beatStepId(pos), heading: pos.heading || '' };
    if (isCard(pos)) {
      const show = isShowCard(pos) ? this._showSeg(pos, seg, base) : null;
      if (show) return show;
      return { ...base, text: '', words: [], cues: [], durationMs: 0, timed: true, focus: true, quiet: true };
    }
    if (seg && !isHeading(seg) && seg.step !== 'prompt') {
      const { audio, voices, ...rest } = seg; // eslint-disable-line no-unused-vars
      return { ...rest, heading: base.heading, focus: true };
    }
    const f = focusSegment(pos.md || pos.text || '', { ...base, wps: FOCUS_WORDS_PER_SEC });
    if (!f.words.length) return { ...f, durationMs: 0, quiet: true, ...(pos.hasSim ? { awaitSim: true } : {}) };
    return f;
  }

  /** A show card's beat (E-F1): the sidecar segment, else the beat's own
   *  markdown, timed with its cues and no caption; null when it has no cues.
   *  No await: it holds for Next as the quiet card did. */
  _showSeg(pos, seg, base) {
    if (seg && !isHeading(seg) && seg.step !== 'prompt') {
      if (!seg.cues?.length) return null;
      const { audio, voices, await: _a, closed, free, hint, ...rest } = seg; // eslint-disable-line no-unused-vars
      return { ...rest, heading: base.heading, timed: true, focus: true, captionless: true };
    }
    const f = focusSegment(pos.md || pos.text || '', { ...base, wps: FOCUS_WORDS_PER_SEC });
    return f.cues.length ? { ...f, captionless: true } : null;
  }

  // ── Focus phrases (pilot 2026-11-26) ───────────────────────────────────

  /** A Focus beat's phrases as word ranges, as the view shows them; null
   *  for a beat that is one unit (no words, quiet or captionless). */
  _computePhrases(seg) {
    const n = seg?.words?.length || 0;
    if (!this.focus || !n || seg.quiet || seg.captionless) return null;
    let opts;
    try { opts = this.phrasing?.(seg); } catch (e) { console.error('focus phrasing', e); }
    if (opts?.whole) return [[0, n - 1]];
    // The view's own steps (the comic Lens shows a beat paragraph by paragraph).
    if (Array.isArray(opts?.ranges) && opts.ranges.length && opts.ranges[opts.ranges.length - 1][1] === n - 1) return opts.ranges.map((r) => [r[0], r[1]]);
    // Silent Focus steps by sentence (a learner taps), not by karaoke phrase.
    const ph = focusSentences(seg, opts || undefined);
    return ph.length ? ph : [[0, n - 1]];
  }

  /** Beat time (ms) where phrase k starts (the beat's start for the first). */
  _phraseStart(k) {
    const ph = this._phrases;
    if (!ph || k <= 0) return 0;
    return this._seg?.words?.[ph[k][0]]?.[0] ?? 0;
  }

  /** Beat time (ms) where phrase k ends: the next phrase's start, or the beat's end. */
  _phraseEnd(k) {
    const ph = this._phrases;
    const d = this._seg?.durationMs || 0;
    if (!ph || k >= ph.length - 1) return d;
    return this._seg?.words?.[ph[k + 1][0]]?.[0] ?? d;
  }

  _lastPhrase() {
    return !this._phrases || this._phrase >= this._phrases.length - 1;
  }

  /** Fires every cue of this beat timed before ms that has not fired yet. */
  _fireCuesBefore(ms) {
    for (const id of dueCues(this._seg?.cues, ms - 0.5, this._fired)) {
      this._fired.add(id);
      this.engine.fireSceneCue?.(id);
    }
  }

  /** The running phrase's time is up: autoplay shows the next, else hold for Next. */
  _phraseDone() {
    const end = this._phraseEnd(this._phrase);
    this._stopRun();
    this._offset = end;
    this._fireCuesBefore(end);
    this._seekScene(Math.max(0, end - 1));
    if (this.auto && this.playing) { this._settleThen('phrase', () => this._nextPhrase()); return; }
    this.waiting = 'phrase';
    this._emit();
  }

  /** Shows the next phrase of this beat (false on the last): the current
   *  phrase's remaining cues fire at once, the next one's timeline starts. */
  _nextPhrase() {
    if (!this.focus || this._lastPhrase()) return false;
    this._stopRun();
    this._fireCuesBefore(this._phraseEnd(this._phrase));
    this._phrase++;
    this._offset = this._phraseStart(this._phrase);
    this.waiting = null;
    this._breathUntil = 0;
    this.playing = true;
    this._run();
    return true;
  }

  /** Back to the previous phrase of this beat (false on the first); its cues may play again. */
  _prevPhrase() {
    if (!this.focus || !this._phrases || this._phrase <= 0) return false;
    this._stopRun();
    this._clearAfter();
    this._phrase--;
    this._offset = this._phraseStart(this._phrase);
    for (const c of this._seg?.cues || []) if (c && Number.isFinite(c.t) && c.t >= this._offset) this._fired.delete(c.id);
    this._sceneFloor = 0;
    this.waiting = null;
    this._breathUntil = 0;
    this.playing = true;
    this._run();
    return true;
  }

  // ── running a beat ─────────────────────────────────────────────────────

  _mediaMs() {
    if (!this._seg) return 0;
    if (!this.playing || this.waiting || this._breathing || this._explore || this._settle) return this._offset;
    if (this._seg.timed || !this._audio) {
      return Math.min(this._runEnd ?? (this._seg.durationMs || 0), this._offset + (this.env.now() - this._startedAt) * this.rate);
    }
    return (this._audio.currentTime || 0) * 1000;
  }

  _run() {
    const seg = this._seg;
    if (!seg) return;
    this._clearExplore();
    this._stopRun();
    // Focus autoplay: a beat with no words (a picture) shows a while, then goes on.
    // A self-contained simulation/cutscene (awaitSim) holds until it completes.
    if (this.focus && this.auto && seg.quiet && !seg.awaitSim && !this._quietDone && !isCard(this._pos) && !isHeading(seg)) {
      this._timer = this.env.setTimeout(() => { this._timer = null; this._quietDone = true; this._finish(); }, AUTO_QUIET_MS / this.rate);
      this._emit();
      return;
    }
    if (this.needsWaitBeforeStart() || isHeading(seg) || seg.quiet) { this._finish(); return; }
    const breath = this._breathUntil - this.env.now();
    if (breath > 0 && this._offset === 0) {
      // the new slide is up; the narrator takes a breath before speaking (Q-42)
      this._breathing = true;
      this._timer = this.env.setTimeout(() => {
        this._timer = null;
        this._breathing = false;
        this._breathUntil = 0;
        this._run();
      }, breath);
      this._emit();
      return;
    }
    this._breathUntil = 0;
    // Focus: a phrase opened mid-beat (Back into a beat's last phrase) catches up on earlier cues.
    if (this.focus && this._offset > 0) this._fireCuesBefore(this._offset);
    this._seekScene(this._offset);
    if (!seg.timed && seg.audio) this._playAudio(seg);
    else this._playTimed(seg);
    this._tick = this.env.setInterval(() => this._onTick(), TICK_MS);
    this._emit();
  }

  /** Scenes keep time in the default voice's clock (Q-43), and never step
   *  back right after a voice switch (a scene reads a step back as a replay). */
  _seekScene(ms, opts) {
    const seg = this._seg;
    let t = seg?.defaultSeg ? mapVoiceMs(seg, seg.defaultSeg, ms) : ms;
    if (this._sceneFloor) { if (t < this._sceneFloor) t = this._sceneFloor; else this._sceneFloor = 0; }
    this._lastSceneMs = t;
    this.engine.seekScene?.(this._pos?.step ?? 0, t, opts);
  }

  /** A beat already fully heard (resumed at its end) goes straight to its wait/advance. */
  needsWaitBeforeStart() {
    const d = this._seg?.durationMs || 0;
    return d > 0 && this._offset >= d - 1;
  }

  _playAudio(seg) {
    if (!this._audio) {
      this._audio = this.env.createAudio();
      this._audio.addEventListener('ended', () => { if (this.playing && !this.waiting && !this._breathing) this._finish(); });
      this._audio.addEventListener('error', () => {
        // Missing or unplayable file: fall back to a timed read of the same beat.
        if (!this.playing || this._seg?.timed) return;
        const s = this._seg;
        this._seg = { ...timedSegment(s.text, { block: s.block, step: s.step }), await: s.await, closed: s.closed, free: s.free, hint: s.hint, cues: s.cues || [] };
        this._run();
      });
    }
    const a = this._audio;
    const src = this.audioBase(seg.audio);
    const fresh = this._audioSrc !== src;
    if (fresh) { a.src = src; this._audioSrc = src; }
    a.playbackRate = this.rate;
    a.muted = this.muted;
    // Resume (Q-90): a paused clip already sits at the offset, so it is not
    // sought again. A seek on a clip whose server ignores Range (no 206, so
    // not seekable) snaps it back to 0 s: the beat restarted on every resume.
    const at = fresh ? 0 : (a.currentTime || 0) * 1000;
    if (Math.abs(at - this._offset) > SEEK_SLACK_MS) {
      try { a.currentTime = this._offset / 1000; } catch { /* not seekable yet: starts at 0 */ }
    }
    const p = a.play?.();
    if (p && typeof p.catch === 'function') {
      p.catch((err) => {
        if (err?.name === 'AbortError') return; // superseded by a newer src / pause
        // Autoplay refused (no gesture yet): stay narrated, show Play.
        this.blocked = true;
        this.playing = false;
        this._offset = this._mediaMs();
        this._stopRun();
        this._emit();
      });
    }
  }

  _playTimed(seg) {
    this._startedAt = this.env.now();
    // Focus: runs to the end of the phrase on screen; the last one ends the beat.
    const mid = this.focus && !this._lastPhrase();
    const end = mid ? this._phraseEnd(this._phrase) : (seg.durationMs || 0);
    // After an explore pause the phrase shows at least EXPLORE_MIN_REMAIN_MS more.
    const left = Math.max(Math.max(0, end - this._offset) / this.rate, this._minLeftMs || 0);
    this._minLeftMs = 0;
    this._runEnd = end;
    this._timer = this.env.setTimeout(() => { this._timer = null; if (mid) this._phraseDone(); else this._finish(); }, left);
  }

  _stopRun() {
    this._settle = null; // its timer is this._timer
    this._runEnd = null;
    if (this._timer != null) { this.env.clearTimeout(this._timer); this._timer = null; }
    if (this._tick != null) { this.env.clearInterval(this._tick); this._tick = null; }
    this._breathing = false;
    if (this._audio && !this._audio.paused) this._audio.pause();
  }

  _onTick() {
    const ms = this._mediaMs();
    for (const id of dueCues(this._seg?.cues, ms, this._fired)) {
      this._fired.add(id);
      this.engine.fireSceneCue?.(id);
    }
    this._seekScene(ms, { tick: true });
    this._emit();
  }

  /** This beat's audio (or timed read) is over: wait, or move on. */
  _finish() {
    this._offset = this._seg?.durationMs || this._mediaMs();
    this._stopRun();
    for (const id of dueCues(this._seg?.cues, Infinity, this._fired)) {
      this._fired.add(id);
      this.engine.fireSceneCue?.(id);
    }
    const awaitKind = this._seg?.await;
    if ((awaitKind === 'answer' || this._pos?.needsAnswer) && !this._answered && this.engine.hasUnansweredQuestion?.() !== false) {
      // The prompt is spoken: the whole card (a predict's options) shows now.
      this.engine.revealAllSteps?.();
      this.waiting = 'answer';
    } else if (this._answered && this._holdAfter) {
      this.waiting = 'continue';
    } else if (awaitKind === 'interact' && (!this._interacted || this.env.now() < this._ackUntil)) {
      // not done yet, or done so recently that the result still wants a look
      this.waiting = 'interact';
      if (this._interacted) this._startAck(this._ackUntil - this.env.now());
    } else if (this._seg?.awaitSim || ((this.presenter || (this.focus && (!this.auto || isCard(this._pos)))) && !isHeading(this._seg))) {
      // Presenter (Q-90), Focus (Q-105), or a self-contained simulation/cutscene
      // with no narration segment: hold until sim-complete, Next, or Play.
      this.waiting = 'beat';
      this._seekScene(this._offset);
    } else {
      this.waiting = null;
      this._settleThen('finish', () => { this._emit(); this._advance(); });
      return;
    }
    this._emit();
  }

  /** @param {{breath?: boolean}} [o]  breath: the narration moves on by itself
   *  (false for a learner's press: Continue, Skip). */
  _advance({ breath = true } = {}) {
    if (!this.narrated || !this.playing) return;
    this._breathFrom = breath && this._pos ? { key: blockKey(this._pos), t: this.env.now() } : null;
    this.engine.next?.({ auto: true });
  }

  _onSimDone(p = {}) {
    if (!this.narrated) return;
    if (this._seg?.awaitSim) {
      if (p?.blockId && this._pos?.blockId && p.blockId !== this._pos.blockId) return;
      if (this.waiting !== 'beat') return;
      if (this.focus && !this.auto) return;
      this._clearAfter();
      this._afterTimer = this.env.setTimeout(() => {
        this._afterTimer = null;
        if (this.waiting !== 'beat' || !this._seg?.awaitSim) return;
        this.waiting = null;
        this._emit();
        if (this.playing) this._advance();
      }, AFTER_ANSWER_MS.right);
      return;
    }
    this._onAnswer(true);
  }

  _onAnswer(right) {
    if (!this.narrated) return;
    this._answered = true;
    this._promptDone = true;
    // Feedback or an explanation to read: hold until Continue (never jump on).
    // A block may say it has nothing to read (a predict with a deferred verdict),
    // except in learner-paced Focus (auto off) which never auto-advances slides.
    this._holdAfter = this.engine.narrationHoldAfterAnswer?.() !== false || (this.focus && !this.auto);
    if (this.waiting !== 'answer' && this.waiting !== 'continue') return;
    this._clearAfter();
    if (this._holdAfter) {
      this.waiting = 'continue';
      this._emit();
      return;
    }
    this._afterTimer = this.env.setTimeout(() => {
      this._afterTimer = null;
      if (this.waiting !== 'answer') return;
      this.waiting = null;
      this._emit();
      if (this.playing) this._advance();
    }, right ? AFTER_ANSWER_MS.right : AFTER_ANSWER_MS.wrong);
  }

  _onInteracted() {
    if (!this.narrated || this._interacted) return;
    // Q-90: only a closed task ends on the scene's word; exploration
    // (the default, or free) ends on Done or Skip alone.
    if (!this._seg?.closed || this._seg.free) return;
    this._interacted = true;
    this._ackUntil = this.env.now() + INTERACT_ACK_MS;
    if (this.waiting !== 'interact') return; // done during the audio: _finish dwells for what is left
    this._startAck(INTERACT_ACK_MS);
  }

  /** "Got it" in the hint for ms, then on (Skip / Continue still go at once). */
  _startAck(ms) {
    this._clearAck();
    this._ack = true;
    this._emit();
    this._ackTimer = this.env.setTimeout(() => {
      this._ackTimer = null;
      this._ack = false;
      if (this.waiting !== 'interact') { this._emit(); return; }
      this.waiting = null;
      this._emit();
      if (this.playing) this._advance();
    }, Math.max(0, ms));
  }

  _clearAck() {
    if (this._ackTimer != null) { this.env.clearTimeout(this._ackTimer); this._ackTimer = null; }
    this._ack = false;
  }

  /** The scene reports the learner did what the beat asked (a DOM
   *  `scene-interact-done` event, forwarded by LessonSession). */
  interactDone() { this._onInteracted(); }

  /** The learner pressed Continue (or Skip on the "Your turn" hint) while a
   *  wait is showing: a wait for an interaction may be skipped this way, and
   *  the hold on an answer's feedback ends. A question still unanswered must
   *  be answered (or skipped with the lesson's own Next). */
  continueFromWait() {
    if (this.waiting === 'phrase') { this._nextPhrase(); return; }
    if (this.waiting === 'interact') this._interacted = true;
    else if (this.waiting !== 'continue' && this.waiting !== 'beat') return;
    this._clearAfter();
    this._clearAck();
    this.waiting = null;
    this.playing = true;
    this._emit();
    this._advance({ breath: false });
  }

  _clearAfter() {
    if (this._afterTimer != null) { this.env.clearTimeout(this._afterTimer); this._afterTimer = null; }
  }

  // ── settle wait (Focus autoplay: the scene's result gets a look) ───────

  _blockKeyOf(id) { return id || ''; }

  /** The current slide's scene is moving (its last sim:busy said so). */
  _sceneBusy() {
    const b = this._busyBlocks;
    return b.has('') || (!!this._pos?.blockId && b.has(this._pos.blockId));
  }

  /** env.now() the current slide's scene last stopped moving, or -Infinity. */
  _sceneStoppedAt() {
    const m = this._busyEndAt;
    const id = this._pos?.blockId;
    return Math.max(m.get('') ?? -Infinity, (id ? m.get(id) : undefined) ?? -Infinity);
  }

  _settleLookMs() { return SETTLE_LOOK_MS / (this.rate || 1); }

  /**
   * A phrase's time is up and autoplay would move on (go). Focus autoplay
   * only: while the slide's scene is still busy, hold until it stops, then
   * let the result show SETTLE_LOOK_MS (a scene that stopped just now gets
   * what is left of that look); never more than SETTLE_MAX_MS in all. Any
   * other mode, or a scene at rest, goes on at once as before.
   */
  _settleThen(kind, go) {
    if (!this.focus || !this.auto || this.presenter || !this.narrated || !this.playing || this._explore) { go(); return; }
    const now = this.env.now();
    const busy = this._sceneBusy();
    const lookLeft = this._sceneStoppedAt() + this._settleLookMs() - now;
    if (!busy && !(lookLeft > 0)) { go(); return; }
    this._settle = { kind, go, until: now + SETTLE_MAX_MS, phase: busy ? 'busy' : 'look' };
    this._armSettle(busy ? SETTLE_MAX_MS : lookLeft);
    this._emit();
  }

  _armSettle(ms) {
    const s = this._settle;
    if (this._timer != null) { this.env.clearTimeout(this._timer); this._timer = null; }
    const left = Math.max(0, Math.min(ms, s.until - this.env.now()));
    this._timer = this.env.setTimeout(() => {
      this._timer = null;
      if (this._settle !== s) return;
      this._settle = null;
      if (!this.playing || !this.auto || this.waiting || this._explore) { this._emit(); return; }
      s.go();
    }, left);
  }

  /** The scene host relays its scene's busy() changes ({ busy, blockId }). */
  _simBusy(p = {}) {
    const key = this._blockKeyOf(p?.blockId);
    const busy = !!p?.busy;
    if (busy) this._busyBlocks.add(key);
    else if (this._busyBlocks.delete(key)) this._busyEndAt.set(key, this.env.now());
    const s = this._settle;
    if (!s) return;
    if (p?.blockId && this._pos?.blockId && p.blockId !== this._pos.blockId) return; // a scene not on this slide
    const nowBusy = this._sceneBusy();
    if (s.phase === 'busy' && !nowBusy) { s.phase = 'look'; this._armSettle(this._settleLookMs()); }
    else if (s.phase === 'look' && nowBusy) { s.phase = 'busy'; this._armSettle(SETTLE_MAX_MS); }
  }

  // ── explore pause (Focus autoplay; see the file comment) ───────────────

  /** The scene host saw the learner working the scene ({ held, blockId }). */
  _simActivity(p = {}) {
    if (p?.blockId && this._pos?.blockId && p.blockId !== this._pos.blockId) return; // a scene not on this slide
    const held = !!p?.held;
    if (this._explore) {
      const was = this._explore.held;
      this._explore.held = held;
      this._armExplore(was !== held);
      return;
    }
    // Only a running autoplay phrase (Focus) or playing audio narration pauses
    // (a wait already holds; learner-paced Focus never moves on).
    if ((this.focus && !this.auto) || !this.narrated || this.ended || !this.playing || this.waiting || this._hidPaused) return;
    this._offset = this._mediaMs();
    this._stopRun();
    this._breathUntil = 0;
    this._explore = { held, since: this.env.now(), offset: this._offset, deadline: null, countdown: false };
    this._armExplore(true);
  }

  /** (Re)starts the wait to resume: EXPLORE_IDLE_MS from now, none while held. */
  _armExplore(emit = false) {
    const x = this._explore;
    if (!x) return;
    this._clearExploreTimers();
    const cd = x.countdown;
    x.countdown = false;
    if (x.held) {
      x.deadline = null;
      // a release that never arrived: counts as let go after a long still hold
      this._exploreTimer = this.env.setTimeout(() => {
        this._exploreTimer = null;
        if (this._explore !== x || !x.held) return;
        x.held = false;
        this._armExplore(true);
      }, EXPLORE_HELD_MAX_MS);
    } else {
      x.deadline = this.env.now() + EXPLORE_IDLE_MS;
      this._exploreCdTimer = this.env.setTimeout(() => {
        this._exploreCdTimer = null;
        if (this._explore !== x) return;
        x.countdown = true;
        this._emit();
      }, EXPLORE_IDLE_MS - EXPLORE_COUNTDOWN_MS);
      this._exploreTimer = this.env.setTimeout(() => {
        this._exploreTimer = null;
        if (this._explore === x) this._resumeExplore();
      }, EXPLORE_IDLE_MS);
    }
    if (emit || cd !== x.countdown) this._emit();
  }

  /** The view's resume tap: go on at once (also while a pointer is held). */
  resumeExplore() { this._resumeExplore(); }

  /** Ends the explore pause: in silent Focus the paused time counts as reading
   *  time (its cues fire now) and the phrase shows at least EXPLORE_MIN_REMAIN_MS
   *  more; in audio narration the voice resumes from where it paused. */
  _resumeExplore() {
    const x = this._explore;
    if (!x) return;
    this._clearExplore();
    if (!this.narrated || !this.playing || this.waiting || this.ended) { this._emit(); return; }
    if (this.focus) {
      const seg = this._seg;
      const end = !this._lastPhrase() ? this._phraseEnd(this._phrase) : (seg?.durationMs || 0);
      const read = Math.max(0, this.env.now() - x.since) * this.rate;
      const cap = Math.max(x.offset, end - EXPLORE_MIN_REMAIN_MS * this.rate);
      this._offset = Math.min(x.offset + read, cap);
      this._minLeftMs = seg && !seg.quiet ? EXPLORE_MIN_REMAIN_MS : 0;
    } else {
      this._offset = x.offset;
      this._minLeftMs = 0;
    }
    this._run(); // fires the cues before the new offset first (Focus catch-up)
  }

  _clearExploreTimers() {
    if (this._exploreTimer != null) { this.env.clearTimeout(this._exploreTimer); this._exploreTimer = null; }
    if (this._exploreCdTimer != null) { this.env.clearTimeout(this._exploreCdTimer); this._exploreCdTimer = null; }
  }

  _clearExplore() {
    this._clearExploreTimers();
    this._explore = null;
  }

  destroy() {
    try { this.engine.narrationWord?.(null, -1); } catch { /* ignore */ }
    this._stopRun();
    this._clearAfter();
    this._clearAck();
    this._clearExplore();
    this.env.doc?.removeEventListener?.('visibilitychange', this._onVisibility);
    if (this.bus) {
      this.bus.off(SIM_ACTIVITY, this._onSimActivity);
      this.bus.off(SIM_BUSY, this._onSimBusy);
      this.bus.off('question:graded', this._onGraded);
      this.bus.off('minigame:solved', this._onGameSolved);
      this.bus.off('contentblock:sim-complete', this._onSimComplete);
      this.bus.off('poe:prediction-submitted', this._onPredict);
      this.bus.off('ask:answered', this._onAsk);
      this.bus.off('cue:found', this._onInteract);
      this.bus.off('cue:game-solved', this._onInteract);
    }
    if (this._audio) { try { this._audio.removeAttribute?.('src'); this._audio.load?.(); } catch { /* ignore */ } }
    this._audio = null;
    this._listeners.clear();
  }
}
