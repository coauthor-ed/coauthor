import '../../../../ui/components/MediaWait.js';
import { LitElement, html, css } from 'lit';
import { EventBus } from '../../../../core/EventBus.js';
import { DomSimulation } from '../../../../simulations/base/DomSimulation.js';
import {
  mountQuestionSimulation,
  destroyQuestionSimulation,
  renderSimControls,
} from '../../../../core/components/simulationHost.js';
import { btn3dStyles, feedbackAnimStyles } from '../../../../ui/sharedStyles.js';
import { CUES, emitCue } from '../../../../core/cues.js';
import '../../../../ui/components/LookSlots.js';
import { LookMixin } from '../../../../core/mixins/LookMixin.js';
import { LookManager } from '../../../../core/LookManager.js';
import { restTopChanged } from '../../../../core/components/blockImageLayout.js';
import { NarrationCover } from '../../../../core/components/narrationCover.js';
import { isBoardFocusCue, gameCoverSpec, gameFocusState } from './gameNarration.js';

/** Q-86: readability floor for a fitted DOM board (kit .btn 15 px stays >= 13 px). */
const MIN_FIT_SCALE = 0.87;
// Inside a game's board: controls that run the game's flow rather than move a piece.
const GAME_FLOW_CONTROLS = '[class*="-check"], [class*="-next"], [data-act="next"], [data-sflow-action="next"]';

/**
 * mini-game@1 — a scene with a goal.
 *
 * Hosts a challenge-mode scene (src/simulations/base/ChallengeMode.js) the same
 * way poe-observe-sim@1 hosts an ordinary one: SimulationLoader resolves `src`
 * bundle-relative through CourseSourceManager, exactly like image.src, so a
 * game stays inside its course bundle and the bundle stays copy-paste portable.
 *
 * The mount/controls plumbing is `core/components/simulationHost.js`, shared
 * with the question plugins rather than re-derived here. That module is the
 * right one: like a question companion and unlike a lesson slide, a game has no
 * markdown beats to sync to, so it mounts the scene once and lets it run free
 * on its own CONTROLS. Rendering those controls is not optional — six of the
 * seven pilot games are played THROUGH a slider or a number field (sides,
 * slices, D's position, a guessed gap), so a game with no control strip is a
 * game with no moves.
 *
 * This plugin hosts "Tier 1" Quill: he lives HERE, in the plugin's own shadow
 * root, and the look's reactor makes him react to evaluate() results through
 * the cue:game-* cues (src/core/cues.js), which hand him over as `companion`. That is what lets the five pilot games
 * that reuse existing canvas scenes work with those scenes completely
 * unmodified - only a game whose mascot must stand inside the geometry needs a
 * DomSimulation and SimMascotDom.
 *
 * Content shape:
 *   {
 *     "type": "mini-game@1",
 *     "src": "simulations/L06/FloppyFourGonGame.js",
 *     "objective": { "en": "Flex the shape to its largest possible area." },
 *     "xp": 15
 *   }
 *
 * `objective` is optional: a challenge scene declares `static OBJECTIVE` and
 * that is the authoritative wording, so the block JSON only overrides it when a
 * course wants different phrasing.
 *
 * Exercise framing (2026-11-05): a look whose registry entry says
 * "gamification": false (plain) frames the block as an exercise, not a game:
 * a quiet small-caps "Exercise" label over one ink rule, no badge, no boxed
 * card, a plain verdict ("Correct.") and a height budget that keeps the scene,
 * its label and its Check inside the slide frame. Read from the look's own
 * spec (LookManager.getLookSpec()), so Quill is untouched even in a course
 * that turns gamification off. docs/mini-games.md "Exercise, not game".
 *
 * Narration (P-014; feature-detected by LessonEngine, all no-ops otherwise):
 * - `narrationCover` ({ "<step>": spec } or { "prompt": spec }, narrationCover.js):
 *   an opening picture while the prompt is spoken. Narrated only, like a
 *   predict's (Focus never holds a card, D29n): the block holds itself
 *   (narrationCoverHold), the picture takes the card's place and the board,
 *   still mounted, waits out of sight; at the prompt's last phrase (or Pause,
 *   Read instead, an answer) the cover goes and the card fades in, so the
 *   board and Check are never under it.
 * - Focus cues ([[focus.<id>]], show., focus.all/none/rest): parts of the
 *   board tagged data-narr="<id>" are lit/dimmed/held exactly as
 *   content-block does for a scene, and a scene may draw its own through
 *   narrationFocus({ narrated, on, held }). [[show.card]] stays the pacer's
 *   card cue. The first move on the board ends the light: the board is the
 *   learner's then. A scene's onCue(id) hears every cue once a beat.
 *   Untagged, cue-free games are unchanged.
 *
 * Deliberately no timer. A countdown converts understanding into reflex, which
 * is the failure mode the whole tie taxonomy exists to avoid; retries are
 * unlimited and unpenalised.
 *
 * `static SELF_CHECKING = true` opts a scene out of the manual "Check my
 * answer" button entirely (hidden, not just disabled) - for a scene whose own
 * UI already resolves each answer immediately (a sequential one-at-a-time
 * flow, say), the button is a redundant extra click, not a real decision
 * point. Such a scene calls the callback this plugin injects onto it after
 * mount, `this.requestCheck()`, once its own UI knows the student is done -
 * that runs the exact same evaluate()/quill-reaction/EventBus pipeline the
 * button itself would have, so nothing about scoring or the solved-state
 * duplicates between scene and plugin. A scene that still benefits from a
 * deliberate "I'm done, check me" moment (most drag/sort/slider games) leaves
 * this unset and keeps the button.
 */
export class MiniGamePlugin extends LookMixin(LitElement) {
  static properties = {
    _status: { state: true },
    _attempts: { state: true },
    _solved: { state: true },
    _error: { state: true },
    _ready: { state: true },
    _mgHold: { state: true },
  };

  // Classes here are prefixed `mg-` (except `.sim-host`/`.q-sim-controls`,
  // which other tooling already references by name) precisely because a
  // shadow root's own <style> is NOT scoped away from a scene's own light-DOM
  // markup mounted inside it (`.sim-host`'s children included) — a scene
  // that names an element `.verdict` or `.card` silently inherits THIS
  // component's rules for that name. Found for real: a redesigned scene's
  // own `.verdict` picked up `flex:1`, stretching it to fill the card.
  static styles = [btn3dStyles, feedbackAnimStyles, css`
    :host { display: block; position: relative; margin-bottom: var(--space-6); }
    /* P-014: the narrated prompt's opening picture, in the card's place. The card
       stays mounted (the board keeps its width) but out of flow and out of sight. */
    .mg-cover { position: relative; width: min(100%, 1040px, calc((100vh - 340px) * 16 / 9)); aspect-ratio: 16 / 9; margin: 12px auto 0; }
    @media (max-width: 600px) and (orientation: portrait) { .mg-cover { width: 100%; margin-top: 4px; } }
    .mg-card.mg-held { position: absolute; left: 0; right: 0; top: 0; max-height: 100%; overflow: hidden !important; visibility: hidden !important; pointer-events: none; }
    .mg-card.mg-held-room { visibility: hidden !important; pointer-events: none; }
    :host([mg-card-in]) .mg-card { animation: mg-card-in 380ms ease-out both; }
    @keyframes mg-card-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { :host([mg-card-in]) .mg-card { animation: none; } }
    .mg-card {
      border: 3px solid var(--border-color);
      border-radius: var(--radius-lg);
      background: var(--surface-card);
      overflow: hidden;
      box-shadow: var(--press-1) var(--border-color);
    }
    .mg-head {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-4);
      border-bottom: 2px solid var(--border-color);
      flex-wrap: wrap;
    }
    .mg-badge {
      font-family: var(--font-label, var(--font-heading));
      font-weight: var(--fw-heavy);
      font-size: max(0.8rem, var(--fs-kicker));
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--on-primary);
      background: var(--primary-color);
      padding: 4px 10px;
      border-radius: var(--radius-pill);
    }
    .mg-goal { font-weight: var(--fw-strong); color: var(--text-main); flex: 1; min-width: 200px; }
    .mg-body { padding: var(--space-4); }
    /* Same sizing contract renderSimCard documents for question companions:
       cap the host, let the canvas fill it, and restore text layout for a
       DomSimulation root (the line-height:0 above collapses it). The 820px
       cap exists to avoid upscaling a CanvasSimulation past its native raster
       resolution (blurry) - it doesn't apply to a DomSimulation scene, which
       is real DOM/text scaled by CSS transform with no such ceiling, and a
       mini-game is the primary content of its own block (unlike a small
       question-companion panel sitting beside a stem), so a DomSimulation
       game gets a sim-host--fluid class (added in render() below) instead of
       the flat 820px cap.
       Widening by WIDTH alone is not enough, though: DomSimulation's scale
       wrap has aspect-ratio: W/H, so a wider box is also a taller one -
       letting width run to the full column (often 1400px+) on a normal
       laptop window made some games taller than the viewport, forcing a
       scroll past the header just to reach the Check button (a real
       regression a widescreen desktop user hit). --mg-sim-aspect (W/H, set
       inline per scene in render() below, default 1.5 for the common 900x600
       case) lets width be derived FROM a height budget instead of the other
       way around, so both dimensions stay bounded by the viewport at once -
       the same "fit within both axes" letterboxing a responsive video uses.
       The height budget is clamp(420px, 72vh, 760px), not a flat 72vh: a
       short mobile-landscape viewport (~740x400, one of the four required
       breakpoints - docs/ui-ux-design-system.md) has only ~400px of vh to
       give, and 72% of that (288px) produced a game barely half the width
       of its own container - most of a landscape phone's actual width sat
       unused for no reason, since that shape has width to spare and only
       vertical room is scarce. The 420px floor stops the budget collapsing
       that far on a short viewport while leaving the 760px ceiling (and
       ordinary desktop sizing) unchanged - width still ends up bounded by
       min(100%, ...) either way, so a genuinely narrow container (portrait
       phones) is untouched by this floor. */
    .sim-host { width: 100%; max-width: 820px; margin: 0 auto; height: auto; line-height: 0; }
    .sim-host.sim-host--fluid {
      max-width: none;
      width: min(100%, calc(clamp(420px, 72vh, 760px) * var(--mg-sim-aspect, 1.5)));
    }
    /* Q-61: fit above the action bar (desktop, game look). --mg-fit-w is the
       board width whose height ends above the bar at rest (_fitBoard: the
       board's resting top, the controls under it and the foot when it holds
       the Check button). Only ever narrows the rules above, and never below
       600 px (a DOM board under 600 px flips to its tall portrait design). */
    @media (min-width: 601px) {
      :host(:not([data-exercise])) .sim-host.sim-host--fluid {
        width: min(100%, calc(clamp(420px, 72vh, 760px) * var(--mg-sim-aspect, 1.5)),
          max(min(600px, calc(clamp(420px, 72vh, 760px) * var(--mg-sim-aspect, 1.5))), var(--mg-fit-w, 9999px)));
      }
      :host(:not([data-exercise])) .sim-host:not(.sim-host--fluid) { max-width: min(820px, max(600px, var(--mg-fit-w, 9999px))); }
    }
    .sim-host canvas:not([data-sim-own-size]):not(.sim-dom-root canvas[style*="width"], .sim-dom-root canvas[style*="height"]) { width: 100% !important; height: auto !important; display: block; }
    .sim-host .sim-dom-root { line-height: normal; }
    .q-sim-controls { max-width: 820px; margin-left: auto; margin-right: auto; }
    .mg-body:has(.sim-host--fluid) .q-sim-controls { max-width: none; }
    .mg-foot {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-4);
      border-top: 2px solid var(--border-color);
      flex-wrap: wrap;
    }
    .mg-verdict { font-weight: var(--fw-heavy); flex: 1; min-width: 160px; }
    .mg-verdict.win  { color: var(--success-text); }
    .mg-verdict.tryagain { color: var(--text-muted); }
    .mg-foot companion-slot > * { width: 64px; flex: none; }
    .mg-err { padding: var(--space-4); color: var(--error-text); }
    @media (max-width: 600px) { .mg-foot .btn-sm { min-height: 44px; } }
    @media (prefers-reduced-motion: reduce) { .mg-card { transition: none; } }

    /* Exercise framing (a look without gamification, e.g. plain): rules, not a card. */
    :host([data-exercise]) { margin-bottom: var(--space-3); }
    :host([data-exercise]) .mg-card { border: 0; border-radius: 0; background: transparent; box-shadow: none; overflow: visible; }
    :host([data-exercise]) .mg-head { gap: var(--space-2) var(--space-3); padding: var(--space-2) 0; border-top: 1px solid var(--text-main); border-bottom: 0; }
    :host([data-exercise]) .mg-label {
      font-family: var(--font-label, var(--font-body, inherit));
      font-weight: 700;
      font-size: 0.8rem;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: var(--signature, var(--primary-color));
    }
    :host([data-exercise]) .mg-goal { font-weight: var(--fw-medium, 500); flex-basis: 100%; min-width: 0; line-height: 1.45; }
    :host([data-exercise]) .mg-body { padding: var(--space-2) 0 0; }
    /* Width from a height budget: the viewport less the lesson head, footer and this block's label and verdict
       (--mg-chrome), so the Check stays above the progress bar at 1280x800 and 390x844. */
    :host([data-exercise]) .sim-host.sim-host--fluid {
      width: min(100%, calc(var(--mg-sim-w, 100vw) * 1.1), calc(clamp(280px, 100dvh - var(--mg-chrome, 380px), 760px) * var(--mg-sim-aspect, 1.5)));
    }
    /* Desktop: the lesson's real head and footer (published by LessonSession) plus this block's own
       label, gaps and verdict, so a compact head gives its height to the scene; at most 1.1x design. */
    @media (min-width: 601px) {
      :host([data-exercise]) { --mg-chrome: calc(var(--lesson-sticky-header-h, 180px) + var(--lesson-chrome-bottom, 80px) + 124px); }
      :host([data-exercise]) .mg-card:has(.mg-foot button) { --mg-chrome: calc(var(--lesson-sticky-header-h, 180px) + var(--lesson-chrome-bottom, 80px) + 176px); }
    }
    @media (max-width: 600px) { :host([data-exercise]) { --mg-chrome: 330px; } }
    :host([data-exercise]) .mg-foot { padding: var(--space-2) 0 0; border-top: 0; }
    /* No host button = a SELF_CHECKING scene that writes its own worked feedback: the host verdict stays
       for screen readers only, so the page does not grow (and scroll) by one line on a correct check. */
    :host([data-exercise]) .mg-foot:not(:has(button)) { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }
    :host([data-exercise]) .mg-verdict { font-weight: 700; }
  `];

  constructor() {
    super();
    this._status = 'idle';
    this._attempts = 0;
    this._solved = false;
    this._error = '';
    this._ready = false;
    this._scene = null;
    this._SceneClass = null;
    this._mgHold = false;
  }

  init(data, ctx) {
    this._data = data || {};
    this._ctx = ctx || {};
    this._bundleId = ctx?.bundleId ?? null;
    this._mgNarrated = !!ctx?.narrated;
  }

  connectedCallback() {
    super.connectedCallback();
    this._mount();
  }

  disconnectedCallback() {
    window.removeEventListener('resize', this._onFitResize);
    this._fitWatch?.disconnect();
    this._fitWatch = null;
    clearTimeout(this._fitTimer);
    clearTimeout(this._mgInTimer);
    this._mgCover?.remove();
    this._mgCover = null;
    destroyQuestionSimulation(this._scene);
    this._scene = null;
    super.disconnectedCallback();
  }

  async _mount() {
    const src = this._data?.src;
    if (!src) { this._error = 'This game has no `src`.'; return; }
    try {
      await this.updateComplete;
      const host = this.renderRoot.querySelector('.sim-host');
      const { scene, SceneClass } = await mountQuestionSimulation(host, src, this._bundleId, {
        residents: () => [this._companion],
        beside: () => this.renderRoot.querySelectorAll('.mg-foot'),
        // A round change on a timer can show new controls (isControlHidden): re-render them (P-077).
        requestUiUpdate: () => this.requestUpdate(),
      });
      this._scene = scene;
      this._SceneClass = SceneClass;
      // Lets a scene that already gives per-answer feedback (no ambiguity
      // left to resolve with a manual Check click - see SELF_CHECKING below)
      // run the exact same evaluate()/quill-reaction/EventBus pipeline the
      // button itself uses, the moment its own UI knows the student is done,
      // rather than duplicating that logic in the scene.
      scene.requestCheck = () => this._check();
      this._ready = true;
      this._status = 'playing';
      await this.updateComplete;
      this._narrFocusAt(this._mgMs || 0);
      this._watchFit();
      this._playIntro();
    } catch (e) {
      console.error('[mini-game@1] could not load the game', e);
      this._error = `Could not load this game: ${e.message}`;
    }
  }

  get _companion() {
    return this.renderRoot.querySelector('.mg-foot companion-slot')?.companion || null;
  }

  /** The game is ready: a game mounting with no acknowledgement at all reads
   *  as inert, so the look may greet (Quill: a wave and a line).
   *
   *  `sceneCompanion` says the scene mounted its own Tier-2 SimMascotDom
   *  (`.q-mascot`, a direct child of `.sim-host` — DomSimulation has no
   *  shadow root of its own to cross): such a scene already greets in its
   *  own `setup()` (see BoxCounterGame et al.). */
  _playIntro() {
    // Sent with or without a companion: a look without one may still answer.
    const companion = this._companion;
    const host = this.renderRoot.querySelector('.sim-host');
    emitCue(CUES.GAME_START, { companion, sceneCompanion: !!host?.querySelector('.q-mascot') });
  }

  _onControl = (id, value) => {
    this._narrPlayed();
    try {
      this._scene?.onControlChange?.(id, value);
    } catch (err) {
      console.warn('[mini-game@1] control handler failed', err);
    }
    // A move invalidates the last verdict - showing "Not yet" next to a shape
    // the student has since changed reads as a verdict on the new one.
    if (this._status === 'retry' || this._status === 'not-ready') this._status = 'playing';
  };

  // The same for a move made on the board itself. A click, not a press: a verdict
  // going on the press moves the page under a finger still on its way to Check.
  // The click that ran a check (requestCheck) just wrote the verdict, and a game's
  // own check or next-round control is not a move.
  _onBoardMove = (e) => {
    this._narrPlayed();
    if (performance.now() - this._checkedAt < 50) return;
    const path = e.composedPath();
    const inside = path.slice(0, path.indexOf(e.currentTarget));
    if (inside.some((n) => n.matches?.(GAME_FLOW_CONTROLS))) return;
    if (this._status === 'retry' || this._status === 'not-ready') this._status = 'playing';
  };

  _check = () => {
    if (!this._scene || typeof this._scene.evaluate !== 'function') return;
    this._checkedAt = performance.now();
    const r = this._scene.evaluate();
    // "Check again" on a solved game is a look, not a try.
    if (!this._solved) this._attempts = r.attempts ?? this._attempts + 1;

    const companion = this._companion;
    if (r.feedback === 'not-ready') {
      emitCue(CUES.GAME_RETRY, { companion, reason: 'not-ready' });
      this._status = 'not-ready';
      return;
    }

    if (r.solved && !this._solved) {
      this._solved = true;
      this._status = 'won';
      emitCue(CUES.GAME_SOLVED, { companion, attempts: r.attempts, score: r.score });
      // Awarding is GamificationService's job, never the plugin's: it owns the
      // sourceKey dedupe, so replaying a solved game pays out once (P4.2).
      // `src` is author-written and bundle-relative (see this plugin's own
      // schema/init() doc comments) — nothing stops two different course
      // bundles from each authoring a scene at the same relative path, so
      // `bundleId` rides along to keep the dedupe key from crossing bundles
      // (same reasoning as TestEngine.js's own bundle-scoping — see its
      // _computeResults() doc comment).
      EventBus.emit('minigame:solved', {
        src: this._data.src,
        bundleId: this._bundleId,
        xp: this._data.xp,
        score: r.score,
        attempts: r.attempts,
      });
    } else if (r.solved) {
      this._status = 'won';
    } else {
      this._status = 'retry';
      this._hint = typeof r.feedback === 'string' && r.feedback !== 'retry' ? r.feedback : '';
      emitCue(CUES.GAME_RETRY, { companion, reason: 'retry' });
    }
  };

  // Feature-detected by LessonEngine.hasUnansweredQuestion() — implementing it
  // is what makes the Next/ArrowRight/swipe skip-confirm funnel in
  // LessonSession._handleNext() gate an unsolved game the same way it already
  // gates an unanswered question.
  isAnswered() {
    return this._solved;
  }

  _verdict(exercise = false) {
    if (exercise) {
      switch (this._status) {
        case 'won':       return ['win', 'Correct.'];
        case 'retry':     return ['tryagain', this._hint || 'Not yet. Adjust it and check again.'];
        case 'not-ready': return ['tryagain', 'Make a change first, then check.'];
        default:          return ['tryagain', ''];
      }
    }
    switch (this._status) {
      case 'won':       return ['win', `Solved it in ${this._attempts} ${this._attempts === 1 ? 'try' : 'tries'}.`];
      case 'retry':     return ['tryagain', this._hint || 'Not yet. Adjust it and check again.'];
      case 'not-ready': return ['tryagain', 'Have a go at it first, then check.'];
      default:          return ['tryagain', ''];
    }
  }

  /** W/H of the mounted scene's own design size, for --mg-sim-aspect (see
   *  .sim-host--fluid above) - falls back to the common 900x600 ratio when a
   *  scene hasn't declared one (or hasn't mounted yet). */
  _simAspect() {
    const w = this._SceneClass?.WIDTH;
    const h = this._SceneClass?.HEIGHT;
    return w && h ? w / h : 1.5;
  }

  /** Set as one property, never through a style= binding: the mounted scene keeps its
   *  --look-* properties on this same element, and Lit rewrites the whole attribute. */
  updated() {
    const host = this.renderRoot?.querySelector('.sim-host');
    host?.style.setProperty('--mg-sim-aspect', String(this._simAspect()));
    if (this._SceneClass?.WIDTH) host?.style.setProperty('--mg-sim-w', `${this._SceneClass.WIDTH}px`);
    this._mgCoverSync();
    this._fitBoard();
  }

  // -- Narration (P-014): opening picture + focus cues. See the class comment.

  setNarrated(on) {
    on = !!on;
    this._mgNarrated = on;
    if (!on) {
      if (this._mgHold) { this._mgHold = false; this.requestUpdate(); }
      this._mgSeg = null;
    }
    this._narrFocusAt(this._mgMs || 0);
  }

  /** The cover for the current beat: its step id, else "prompt"; before the
   *  beat's segment has arrived (the hold comes first), the only one there is. */
  _mgCoverSpec() {
    return gameCoverSpec(this._data?.narrationCover, this._mgSeg?.step);
  }

  /** LessonEngine's prompt hold. With a cover this block holds itself (the
   *  picture instead of the card) and the engine leaves its wrapper alone. */
  narrationCoverHold(on) {
    const c = this._data?.narrationCover;
    const has = !!c && typeof c === 'object' && Object.keys(c).length > 0;
    if (!this._mgNarrated || !has || this._ctx?.previewOnly) {
      if (this._mgHold) { this._mgHold = false; this.requestUpdate(); }
      return false;
    }
    on = !!on;
    if (on !== !!this._mgHold) {
      if (this._mgHold && !on) {
        this.setAttribute('mg-card-in', '');
        clearTimeout(this._mgInTimer);
        this._mgInTimer = setTimeout(() => this.removeAttribute('mg-card-in'), 420);
      }
      this._mgHold = on;
      this.requestUpdate();
    }
    return true;
  }

  narrationWord(seg) {
    const fseg = seg ? (seg.defaultSeg || seg) : null;
    if (fseg !== this._mgSeg) {
      this._mgSeg = fseg;
      this._mgMs = 0;
      this._mgPlayedSeg = null;
      this._firedCueIds = new Set();
      this.requestUpdate();   // the cover for this step (re-rendered held box)
      this._mgCoverSync();
      this._narrFocusAt(0);
    }
    return false;
  }

  narrationSeek(beat, ms) {
    this._mgMs = Number.isFinite(ms) ? ms : 0;
    this._mgCoverSync();
    this._narrFocusAt(this._mgMs);
  }

  /** A narration cue: focus cues re-derive the board's light; the scene's
   *  onCue(id) hears each cue once a beat. */
  fireCue(id) {
    if (!id) return;
    if (isBoardFocusCue(id)) {
      const c = (this._mgSeg?.cues || []).find((x) => x.id === id);
      this._narrFocusAt(Math.max(this._mgMs || 0, c && Number.isFinite(c.t) ? c.t : 0));
    }
    if (!this._scene) return;
    if (!this._firedCueIds) this._firedCueIds = new Set();
    if (this._firedCueIds.has(id)) return;
    this._firedCueIds.add(id);
    try { this._scene.onCue?.(id); } catch (e) { console.error('[mini-game@1] onCue', e); }
  }

  _mgCoverSync() {
    const host = this._mgHold ? this.shadowRoot?.getElementById('mg-cover') : null;
    const spec = host ? this._mgCoverSpec() : null;
    if (!spec) { this._mgCover?.remove(); this._mgCover = null; return; }
    const c = this._mgCover;
    if (!c || c.spec !== spec || c.parent !== host || !c.el?.isConnected) {
      c?.remove();
      this._mgCover = new NarrationCover(host, spec, this._bundleId);
    }
    this._mgCover.update(this._mgMs || 0, this._mgSeg?.cues);
  }

  /** While the cover holds the stage, captions keep off the picture. */
  narrationStage() {
    if (!this._mgHold) return null;
    const box = this.shadowRoot?.getElementById('mg-cover')?.getBoundingClientRect();
    if (!box || !box.height) return null;
    const r = (b) => ({ left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height });
    return { kind: 'media', stage: r(box), area: r(this.getBoundingClientRect()), free: null, proseHidden: true };
  }

  /** The learner moved a piece: the board is theirs, the light goes for this beat. */
  _narrPlayed() {
    if (!this._mgNarrated || !this._mgSeg || this._mgPlayedSeg === this._mgSeg) return;
    this._mgPlayedSeg = this._mgSeg;
    this._narrFocusAt(this._mgMs || 0);
  }

  /** The focus contract (narration.md sec 8), as content-block applies it to a
   *  scene: lit parts ringed, other tagged parts dimmed, show.<id> parts held. */
  _narrFocusAt(ms) {
    const { tagged, ...state } = gameFocusState(this._mgSeg, ms, {
      narrated: this._mgNarrated, played: !!this._mgSeg && this._mgPlayedSeg === this._mgSeg,
    });
    const key = JSON.stringify(state);
    const scene = this._scene;
    if (key === this._mgFocusKey && scene === this._mgFocusScene) return;
    this._mgFocusKey = key;
    this._mgFocusScene = scene;
    const host = this.shadowRoot?.querySelector('.sim-host');
    if (host) {
      host.toggleAttribute('data-narr-mode', state.narrated && tagged);
      host.toggleAttribute('data-narr-focus', state.narrated && state.on.length > 0);
    }
    this._narrFocusCss(state);
    if (tagged || this._mgFocusSent) {
      this._mgFocusSent = tagged;
      try { scene?.narrationFocus?.(state); } catch (e) { console.error('[mini-game@1] narrationFocus', e); }
    }
    const lit = state.narrated ? state.on.join('+') : '';
    if (lit && lit !== 'narr-rest' && lit !== this._mgLitKey) setTimeout(() => this._narrScrollToLit(state.on), 120);
    this._mgLitKey = lit;
  }

  _narrFocusCss({ narrated, on, held }) {
    const root = this.shadowRoot;
    if (!root) return;
    let el = root.getElementById('narr-focus-dyn');
    if (!el) {
      if (!narrated || (!on.length && !held.length)) return;
      el = document.createElement('style');
      el.id = 'narr-focus-dyn';
      root.appendChild(el);
    }
    if (!narrated || (!on.length && !held.length)) { el.textContent = ''; return; }
    const sel = (ids) => ids.map((i) => `[data-narr~="${CSS.escape(i)}"]`).join(',');
    const H = '.sim-host[data-narr-mode]';
    let css = '';
    if (held.length) css += `${H} :is(${sel(held)}) { opacity: 0 !important; visibility: hidden !important; pointer-events: none !important; }\n`;
    if (on.length) {
      const lit = sel(on);
      css += `${H}[data-narr-focus] [data-narr]:not(:is(${lit})):not(:is(${lit}) *):not(:has(:is(${lit}))) { filter: opacity(var(--narr-dim, 0.26)); }\n`;
      css += `${H}[data-narr-focus] :is(${lit}):not(svg *) { outline: 2px solid var(--sim-annot); outline-offset: 3px; border-radius: 4px; }\n`;
      css += `${H}[data-narr-focus] svg :is(${lit}) { filter: drop-shadow(0 0 1.5px var(--sim-annot)) drop-shadow(0 0 5px var(--sim-annot)); }\n`;
    }
    el.textContent = css;
  }

  /** The lit part must be on screen (a tall board on a phone). */
  _narrScrollToLit(on) {
    const host = this.shadowRoot?.querySelector('.sim-host');
    if (!host || !this._mgNarrated || this._mgHold) return;
    const el = host.querySelector(on.map((i) => `[data-narr~="${CSS.escape(i)}"]`).join(','));
    const r = el?.getBoundingClientRect();
    if (!r || !r.height) return;
    const cs = getComputedStyle(document.documentElement);
    const top = (parseFloat(cs.getPropertyValue('--lesson-sticky-header-h')) || 0) + 8;
    const bottom = window.innerHeight - (parseFloat(cs.getPropertyValue('--lesson-chrome-bottom')) || 0) - 12;
    if (r.top >= top && r.bottom <= bottom) return;
    const smooth = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ block: r.height > (bottom - top) * 0.7 ? 'start' : 'center', behavior: smooth ? 'smooth' : 'auto' });
  }

  /** Q-61: refit on a resize, when the card changes size (the goal line
   *  wraps, a font loads, the board grows) and once after the slide has
   *  settled (a slide transition can move the card while it is measured). */
  _watchFit() {
    window.addEventListener('resize', this._onFitResize);
    const card = this.renderRoot?.querySelector('.mg-card');
    if (card && typeof ResizeObserver === 'function') {
      this._fitWatch = new ResizeObserver(() => this._fitBoard());
      this._fitWatch.observe(card);
    }
    this._fitTimer = setTimeout(() => this._fitBoard(), 700);
    this._fitBoard();
  }

  _onFitResize = () => this._fitBoard();

  /**
   * Q-61: sizes the board so it ends above the lesson's action bar when the
   * slide opens (scrolled to the top), the way content-block fits a side
   * scene (Q-55/Q-57). Lanes used to size boards by hand, and a board 1165 px
   * wide at 1280x720 put its last row and its Check under the bar.
   * Measured: the board's resting top in page coordinates, the controls
   * under it, and the foot when it holds the host's Check button (a
   * SELF_CHECKING game has its own Check on the board, and its verdict is
   * scrolled into view). The board's own aspect comes from its rendered box.
   * None of these depend on the board's width, and sub-3 px changes are
   * ignored, so this cannot loop. Phones and the exercise framing (plain,
   * which has its own --mg-chrome budget) are left as they were.
   */
  _fitBoard() {
    const host = this.renderRoot?.querySelector('.sim-host');
    if (!host || !this._scene || typeof window === 'undefined') return;
    if (this.hasAttribute('data-exercise') || window.matchMedia('(max-width: 600px)').matches) {
      if (this._fitW != null) { this._fitW = null; host.style.removeProperty('--mg-fit-w'); }
      return;
    }
    const box = host.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const body = host.closest('.mg-body');
    const foot = this.renderRoot.querySelector('.mg-foot');
    const below = (body ? body.getBoundingClientRect().bottom - box.bottom : 0)
      + (foot?.querySelector('button') ? foot.getBoundingClientRect().height : 0);
    const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--lesson-chrome-bottom')) || 0;
    const top = box.top + (document.scrollingElement?.scrollTop || 0);
    const fitH = window.innerHeight - bar - top - below - 8;   // 8 px air above the bar
    let next = Math.max(0, Math.round(fitH * (box.width / box.height)));
    // Q-86: a DOM board is never fitted below MIN_FIT_SCALE of its design
    // width (or the scene's own MIN_SCALE): at 1280x720 the fit scaled boards
    // to 0.81, the kit's 15 px buttons to 12.2 px. The board may then end a
    // little lower; the page scrolls as it did before the fit.
    const W = this._SceneClass?.WIDTH;
    if (W && this._scene instanceof DomSimulation) {
      next = Math.max(next, Math.round(W * Math.max(MIN_FIT_SCALE, this._SceneClass.MIN_SCALE || 0)));
    }
    if (!restTopChanged(this._fitW ?? null, next)) return;
    this._fitW = next;
    host.style.setProperty('--mg-fit-w', `${next}px`);
  }

  _goalText() {
    const authored = this._data?.objective;
    if (typeof authored === 'string') return authored;
    if (authored?.en) return authored.en;
    const declared = this._SceneClass?.OBJECTIVE?.prompt;
    if (typeof declared === 'string') return declared;
    if (declared?.en) return declared.en;
    return this._isExercise() ? 'Complete the exercise.' : 'Solve the challenge.';
  }

  /** An exercise, not a game: the active look's own registry entry turns gamification off (plain). */
  _isExercise() {
    return LookManager.getLookSpec()?.gamification === false;
  }

  willUpdate(changed) {
    super.willUpdate?.(changed);
    this.toggleAttribute('data-exercise', this._isExercise());
  }

  render() {
    // Q-100b: a game whose files did not arrive says so in the look, not as raw error text.
    if (this._error) return html`<div class="mg-card"><media-wait kind="simulation" state="missing" style="border-radius: 16px;"></media-wait></div>`;
    const exercise = this._isExercise();
    const [cls, text] = this._verdict(exercise);
    const cover = this._mgHold && !!this._mgCoverSpec();
    const held = this._mgHold ? (cover ? 'mg-held' : 'mg-held-room') : '';
    return html`
      ${cover ? html`<div class="mg-cover" id="mg-cover"></div>` : ''}
      <div class="mg-card ${held}" ?inert=${this._mgHold} aria-hidden=${this._mgHold ? 'true' : 'false'}>
        <div class="mg-head">
          ${exercise ? html`<span class="mg-label">Exercise</span>` : html`<span class="mg-badge">Challenge</span>`}
          <span class="mg-goal">${this._goalText()}</span>
        </div>
        <div class="mg-body">
          <div class="sim-host ${this._scene instanceof DomSimulation ? 'sim-host--fluid' : ''}" @click=${this._onBoardMove}></div>
          ${this._ready ? '' : html`<media-wait kind="simulation" follow style="border-radius: 16px;"></media-wait>`}
          ${this._ready
            ? renderSimControls(this._SceneClass, this._scene, this._onControl, () => this.requestUpdate())
            : ''}
        </div>
        <div class="mg-foot">
          <companion-slot size="mini" expression="happy"></companion-slot>
          <span class="mg-verdict ${cls}" role="status">${text}</span>
          ${this._SceneClass?.SELF_CHECKING ? '' : html`
            <button class="btn-3d ${this._solved ? 'btn-secondary' : 'btn-primary'} btn-sm"
                    ?disabled=${!this._ready}
                    @click=${this._check}>
              ${this._solved ? 'Check again' : exercise ? 'Check' : 'Check my answer'}
            </button>
          `}
        </div>
      </div>
    `;
  }
}

customElements.define('mini-game-v1', MiniGamePlugin);
