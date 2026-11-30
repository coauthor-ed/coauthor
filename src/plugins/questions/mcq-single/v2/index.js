import { LitElement, html, css } from 'lit';
import { EventBus } from '../../../../core/EventBus.js';
import { speakable } from '../../../../core/speakable.js';
import { I18N } from '../../../../core/schemaParts.js';
import '../../../../ui/components/MarkdownRenderer.js';
import '../../../../core/components/FeedbackBanner.js';
import '../../../../core/components/QuestionExplanation.js';
import { brandCopy, brandIcon } from '../../../../ui/components/LookSlots.js';
import { blockImageLayoutStyles, companionStackStyles, renderBlockImage, blockLayoutClass, BlockImageFitController } from '../../../../core/components/blockImageLayout.js';
import {
  mountQuestionSimulation, destroyQuestionSimulation, renderSimControls, renderSimCard, setupSimFitStyles, fitSetupSimAtRest,
} from '../../../../core/components/simulationHost.js';
import { mountQuestionGraph, renderGraphCard } from '../../../../core/components/graphHost.js';
import { mountQuestionDiagram, renderDiagramCard } from '../../../../core/components/diagramHost.js';
import { btn3dStyles, choiceSurfaceStyles, feedbackAnimStyles, optionKeyStyles, optionKeyLetter, plainChoiceStyles } from '../../../../ui/sharedStyles.js';
import { LookMixin } from '../../../../core/mixins/LookMixin.js';
import { plainAnswerPanelStyles, renderPanelVerdict, renderPanelHints, renderPanelCheck, hintTexts } from '../../../../core/components/answerPanel.js';
import {
  modeOf, assessLike, features, hasThinking, initialPhase, afterFirstCheck, finalPick, whatIfFor, wantsProve, stampKind,
  scoreExtras, responseOf, reasonEvent, recallEvent, probeEvent, misconceptionOf, optionMarks, explanationOpen,
} from '../../../../core/metacog/mcqThinking.js';
import { HOLD_EVENT, HOLD_ASK } from '../../../../core/components/QuestionExplanation.js';
import { heldEvent } from '../../../../core/metacog/museum.js';
import { choiceThinkingStyles, recallGate, probeCard, whatIfCard, reasonPicker, recallAsk } from '../../../../core/components/thinking/choiceThinking.js';
import { hasWorld } from '../../../../simulations/base/SceneWorlds.js';
import { worldTurn } from '../../../../core/components/thinking/worldTurn.js';
import { matchWorld } from '../../../../core/components/thinking/simWorlds.js';

export class MCQSingle extends LookMixin(LitElement) {
  static LOOK_RENDERERS = true;
  // plain: prompt left, answer panel right (core/components/answerPanel.js).
  static PLAIN_PANEL = true;
  static schema = {
    $id: "mcq-single@2",
    type: "object",
    required: ["id", "type", "stem", "options", "correctOptionId"],
    properties: {
      id: { type: "string" },
      type: { const: "mcq-single@2" },
      stem: I18N, // { en: "..." }
      options: {
        type: "array",
        minItems: 2,
        items: {
          type: "object",
          required: ["id", "text"],
          properties: {
            id: { type: "string" },
            text: I18N, // { en: "..." }
            // Shown in the feedback banner when THIS option is picked (falls
            // back to the correct option's own feedback otherwise — see
            // static score()). Keyed by the option's own `id`, so it stays
            // correct under shuffle — unlike prose in `explanation` below,
            // this is the shuffle-safe place to say something specific to
            // one particular option.
            feedback: I18N, // { en: "..." } — optional
            // Thinking layer (Q-135c S1), all optional, all id-keyed (shuffle-safe):
            // misconception: a tag from the kit's docs/misconceptions-*.json. A
            //   wrong pick of this option puts it on score()'s result as
            //   `misconception` (a fork signal, core/branching/route.js).
            misconception: { type: "string" },
            // probe: { en, world? } a Socratic second chance (lesson only). A wrong FIRST
            //   pick of this option withholds the verdict, asks this question and
            //   offers one retry. The first pick still scores (Q-94). `world`
            //   (Q-135c S3): a world id in the companion scene's static WORLDS; the
            //   probe card offers "Try it in the sim" (needs a mounted scene, so in
            //   practice simulation.role "setup"). Logs `world` via 'probe'.
            probe: { type: "object" },
            // whatIf: { text: { en }, world? } a counterfactual, shown with the
            //   verdict of a wrong pick of this option (lesson only). `world`: a
            //   world id in the companion scene's static WORLDS (SceneWorlds
            //   hasWorld; "See that world", logs `world` via 'whatIf'). Never on
            //   an option that has a probe (probe wins).
            whatIf: { type: "object" }
          }
        }
      },
      correctOptionId: { type: "string" },
      // Generic worked-solution prose shown on reveal (QuestionExplanation).
      // shuffle (below) reorders options for DISPLAY only — this text is
      // authored once against options[] in their AUTHORED order, so it must
      // never say "option a/b/c/d" or "the first/second choice": by the time
      // a student sees it, shuffle may have put that option anywhere on
      // screen. Refer to an option by its own content/text instead, or use
      // the per-option `feedback` field above for anything genuinely
      // option-specific (that one IS shuffle-safe, since it's id-keyed).
      explanation: I18N, // { en: "..." } — optional
      explanationSlide: { type: "object" }, // optional — see QuestionExplanation.js
      hints: { type: "array" }, // optional — see getHint()/QuestionBase
      shuffle: { type: "boolean" }, // default true — display order only, see init()
      image: { type: "object" }, // { src, alt, caption?, position? } — optional
      simulation: { type: "object" }, // { src, position?, role? } — optional companion sim; role: "setup" (default "explanation") shows it immediately alongside the stem instead of gated behind reveal
      graph: { type: "object" }, // { functions?: [{expression, label?, color?}], points?: [{x,y,label?}], xDomain, yDomain, xLabel?, yLabel?, position? } — optional companion graph (mutually exclusive with simulation/image), always shown immediately, never reveal-gated
      diagram: { type: "object" }, // { points, segments?, angles?, rightAngles?, parallelMarks?, circles?, viewBox?, a11yCaption?, position? } — optional companion geometry figure (see GeometryDiagram.js), mutually exclusive with simulation/image/graph, always shown immediately, never reveal-gated
      // ---- Thinking layer (Q-135c S1; core/metacog/mcqThinking.js) ----
      // Assess (a test, or hideHints: true) keeps only confidence + reasons.
      // confidence: true -> the stake chip (A guess / Think so / Sure) before
      //   Check. Optional, never a gate; never changes the score. The response
      //   gains `confidence` (1|2|3); logged as a stake on the first try.
      confidence: { type: "boolean" },
      // recall: "commit" (lesson only) -> the options stay hidden until the
      //   learner says "I have one, show the options" (the stake chip, if any,
      //   is asked there); after the verdict, "Was yours among them?" Yes/No.
      recall: { enum: ["commit"] },
      // reasons: [{ id, text: { en }, feedback?: { en } }] + correctReasonId ->
      //   two-tier. Lesson: "Prove it" after a right final answer; the right
      //   reason earns a "proved" stamp, any other "lucky this time" (+ that
      //   reason's feedback). Assess: a second pick under the options before
      //   Check; the response gains `reasonId`. The score never changes.
      reasons: { type: "array" },
      correctReasonId: { type: "string" }
    }
  };

  // Teacher-made questions (assignment spec 4.1, 4.4): data only, read by core/assignment/build.js.
  static editor = {
    v: 1,
    forms: [
      {
        id: 'mcq', label: { en: 'Multiple choice' }, help: { en: 'One question with 2 to 6 choices and one right answer.' },
        fields: [
          { key: 'stem', widget: 'text', to: 'stem', label: { en: 'Question' }, lines: 3, max: 600, required: true },
          { key: 'choices', widget: 'choices', to: { list: 'options', correct: 'correctOptionId' }, label: { en: 'Choices (tick the right one)' }, min: 2, max: 6, each: 200, required: true },
          { key: 'why', widget: 'text', to: 'explanation', label: { en: 'Why (shown at the end)' }, lines: 3, max: 600 },
        ],
        fixed: { shuffle: true }, marks: { default: 1, max: 5 },
        example: { stem: 'Which is a chemical change?', choices: { list: ['Melting ice', 'Burning a candle', 'Dissolving salt', 'Cutting paper'], correct: 1 }, why: 'Burning makes new substances; the others only change shape or state.' },
      },
      {
        id: 'true-false', label: { en: 'True or false' }, help: { en: 'A statement the student marks True or False.' },
        fields: [
          { key: 'stem', widget: 'text', to: 'stem', label: { en: 'Statement' }, lines: 3, max: 600, required: true },
          { key: 'answer', widget: 'choices', to: { list: 'options', correct: 'correctOptionId' }, label: { en: 'The statement is' }, min: 2, max: 2, each: 200, preset: ['True', 'False'], locked: true, required: true },
          { key: 'why', widget: 'text', to: 'explanation', label: { en: 'Why (shown at the end)' }, lines: 3, max: 600 },
        ],
        fixed: { shuffle: false }, marks: { default: 1, max: 5 },
        example: { stem: 'Sound travels faster in air than in water.', answer: { list: ['True', 'False'], correct: 1 }, why: 'Sound is faster in water because particles are closer together.' },
      },
    ],
  };

  static styles = [btn3dStyles, feedbackAnimStyles, blockImageLayoutStyles, optionKeyStyles, css`
    :host {
      display: block;
      margin-bottom: 2rem;
      font-family: var(--font-family, 'Nunito', system-ui, sans-serif);
    }
    .question-stem {
      font-size: var(--fs-stem);
      font-weight: var(--fw-stem);
      line-height: var(--lh-stem);
      margin-bottom: 1.1rem;
      color: var(--text-main);
    }
    .options-list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .option {
      display: flex;
      align-items: center;
      padding: 13px 16px;
      border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-md);
      cursor: pointer;
      font-weight: var(--fw-strong);
      background: var(--bg-surface);
      box-shadow: var(--press-1) var(--lip-color);
      transition: transform 80ms, border-color 0.15s, background 0.15s, box-shadow 80ms;
    }
    .option:hover:not(.disabled) {
      border-color: var(--primary-color);
    }
    .option:active:not(.disabled) {
      transform: translateY(var(--option-press, 3px));
      box-shadow: none;
    }
    .option.selected {
      border-color: var(--primary-color);
      background: var(--primary-light);
      box-shadow: var(--press-1) var(--primary-color);
    }
    .option.disabled {
      cursor: default;
    }
    .option-text {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      min-width: 0;
    }
    .verdict-tag {
      flex: none;
      font-size: 0.8125rem;
      font-weight: var(--fw-heavy);
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .verdict-tag.good { color: var(--success-text); }
    .verdict-tag.bad { color: var(--error-text); }
    /* A narrow option (phone) gives the state tag its own line under the
       text, so the text keeps the full width instead of a ragged column. */
    .option { container-type: inline-size; }
    @container (max-width: 420px) {
      .option-text { flex-wrap: wrap; row-gap: var(--space-1); }
      .option-text > markdown-renderer { flex: 1 0 100%; }
    }

    @keyframes sd-option-thud {
      0%   { transform: translateY(calc(-4px * var(--bounce))); box-shadow: 0 calc(8px * var(--bounce)) 0 var(--error-text); }
      30%  { transform: translateY(calc(4px * var(--bounce))); box-shadow: 0 0 0 var(--error-text); }
      50%  { transform: translateY(calc(-1px * var(--bounce))); box-shadow: 0 calc(5px * var(--bounce)) 0 var(--error-text); }
      70%  { transform: translateY(calc(2px * var(--bounce))); box-shadow: 0 calc(2px * var(--bounce)) 0 var(--error-text); }
      100% { transform: translateY(0); box-shadow: var(--lip-fixed) var(--error-text); }
    }
    @keyframes sd-option-spring {
      0%   { transform: translateY(calc(4px * var(--bounce))); box-shadow: 0 0 0 var(--success-text); }
      50%  { transform: translateY(calc(-2px * var(--bounce))); box-shadow: 0 calc(6px * var(--bounce)) 0 var(--success-text); }
      100% { transform: translateY(0); box-shadow: var(--lip-fixed) var(--success-text); }
    }
    .shake-anim {
      animation: sd-option-thud 0.5s ease-out both;
      transition: none !important;
    }
    .pop-anim {
      animation: sd-option-spring 0.4s var(--ease-pop) both;
      transition: none !important;
    }
    .option.correct-mark,
    .option.correct-mark.selected,
    .option.correct-mark.disabled {
      border-color: var(--verdict-rule-good, var(--success-text)) !important;
      background: var(--success-bg) !important;
      color: var(--success-text) !important;
      box-shadow: var(--press-1) var(--success-text) !important;
      z-index: 2;
    }
    .option.incorrect-mark,
    .option.incorrect-mark.selected,
    .option.incorrect-mark.disabled {
      border-color: var(--verdict-rule-bad, var(--error-text)) !important;
      background: var(--error-bg) !important;
      color: var(--error-text) !important;
      box-shadow: var(--press-1) var(--error-text) !important;
    }
    /* Scales a companion simulation's canvas to this card's own width
     * instead of letting it render at its raw internal pixel size (most
     * scenes are authored at 900x600) — matches content-block.js's own
     * .sim-host-container rule. See simulationHost.js's renderSimCard()
     * doc comment for why this has to live here rather than in that shared
     * function. The max-width is the other half of that same rule, and was
     * missed on the first pass: a question can sit inside a lesson content
     * column up to 1600px wide (LessonSession.js), and "scale to 100% of
     * the container" with no cap UPSCALES a 900x600-native scene to that
     * width — larger and blurrier than its own source resolution, and tall
     * enough (900/1600 ratio) to force page scrolling even in a maximized
     * window. content-block.js's own .cb-layout-above/.cb-layout-below caps
     * its sim panel at 820px for exactly this reason; matched here. */
    .q-sim-host-container {
      width: 100%;
      max-width: 820px;
      margin: 0 auto;
      height: auto;
      border-radius: var(--radius-sm);
      overflow: hidden;
      /* Fallback deliberately kept: --sim-bg-deep lives in sim-theme.css, not
         theme.css, and a host page that mounts this question without loading
         the simulation palette would otherwise paint the sim frame with an
         empty background string. Same reasoning as readSimColors()'s per-scene
         fallbacks. */
      background: var(--sim-bg-deep, #0a0f1e);
      line-height: 0;
    }
    .q-sim-host-container canvas:not([data-sim-own-size]):not(.sim-dom-root canvas[style*="width"], .sim-dom-root canvas[style*="height"]) {
      width: 100% !important;
      height: auto !important;
      display: block;
    }
    .q-sim-host-container .sim-dom-root {
      line-height: normal;
    }
    /* Keeps the CONTROLS row (renderSimControls()'s own wrapper, which is
     * width:100% of its parent, unlike the canvas above it) the same
     * effective width as the centered, 820px-capped canvas, instead of
     * spanning the card's full (up to 60%-of-column) width and reading as
     * misaligned under a narrower, centered simulation. */
    .q-sim-controls {
      max-width: 820px;
      margin-left: auto;
      margin-right: auto;
    }
    /* A companion simulation with role:"explanation" mounts stacked below
     * the explanation box (see the layout note above) — easy to miss, and
     * a long feedback message or explanation can push it (and any hint
     * placed inline near the top of the reveal content) below the fold on
     * a short mobile viewport regardless of how early in the DOM it sits —
     * being "first" in the document still isn't "on screen" if everything
     * above it already fills the viewport. So this is a fixed badge
     * instead: pinned to the viewport, visible without any scrolling at
     * all, tappable to jump straight to the sim card, and it hides itself
     * (via _maybeObserveSimCard()'s IntersectionObserver) the moment that
     * card actually scrolls into view, so it doesn't linger over content
     * once it's served its purpose. */
    .q-sim-fab {
      position: fixed;
      left: 50%;
      bottom: 20px;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 0.9rem;
      font-weight: var(--fw-heavy);
      font-family: inherit;
      color: var(--on-primary);
      background: var(--primary-color);
      border: none;
      border-radius: var(--radius-pill);
      padding: 12px 20px;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
      z-index: 40;
      cursor: pointer;
      animation: q-sim-fab-bounce 1.6s ease-in-out infinite;
    }
    @keyframes q-sim-fab-bounce {
      0%, 100% { transform: translateX(-50%) translateY(0); }
      50% { transform: translateX(-50%) translateY(-5px); }
    }
    @media (prefers-reduced-motion: reduce) {
      .q-sim-fab { animation: none; }
    }
    /* Base card chrome — see simulationHost.js's renderSimCard() doc comment
     * for why this has to be a class here rather than an inline style (the
     * inline-style-beats-external-rule bug that made the side-by-side
     * override below silently no-op the first time this was tried). */
    .q-sim-card {
      margin-top: 1.25rem;
      padding: 16px 18px;
      background: var(--bg-surface);
      border-radius: var(--radius-md);
      border: var(--rule-w) solid var(--border-color);
      box-shadow: var(--lip-tile) var(--border-color);
    }
    /* Side-by-side sizing for a role:"setup" companion sim — reuses
     * .cb-layout-right/.cb-layout-left from blockImageLayoutStyles (already
     * imported above) the exact same way an image does, via render()
     * below. Without this, the sim card and this question's own options
     * list stack vertically and a tall card (even capped at 820px wide,
     * ~550px tall including its heading/controls) pushes the options off
     * the first screen — the same "have to scroll unnecessarily to find
     * the answer field" report QuestionBase.js's numeric/text questions
     * had. Explanation-role sims stay stacked (rendered from
     * _renderContent(), not render()) since by the time one shows, the
     * student has already answered — no field to lose. */
    .cb-layout-right .q-sim-card,
    .cb-layout-left  .q-sim-card {
      flex: 1.5 1 55%;
      max-width: 60%;
      margin-top: 0;
    }
    @media (max-width: 600px) {
      .cb-layout-right .q-sim-card,
      .cb-layout-left  .q-sim-card {
        flex: unset;
        max-width: 100%;
        /* stacked: fill the column (a shrink-to-fit card collapsed the scene to ~170px) */
        width: 100%;
        box-sizing: border-box;
      }
    }
    /* Companion graph (data.graph) — see graphHost.js's renderGraphCard()
     * doc comment for why these exact rules live here rather than there. */
    .q-graph-card {
      margin-top: 1.25rem;
      padding: 16px 18px;
      background: var(--bg-surface);
      border-radius: var(--radius-md);
      border: var(--rule-w) solid var(--border-color);
      box-shadow: var(--lip-tile) var(--border-color);
    }
    .q-graph-host-container {
      width: 100%;
      max-width: 640px;
      margin: 0 auto;
      aspect-ratio: 4 / 3;
    }
    /* See QuestionBase.js's identical rule for why this is needed — without
     * it the svg below falls back to its 150px intrinsic default height
     * regardless of width, rendering a squashed, far-too-narrow-looking plot. */
    .q-graph-host-container > div { width: 100%; height: 100%; }
    .q-graph-host-container svg { width: 100%; height: 100%; display: block; }
    .cb-layout-right .q-graph-card,
    .cb-layout-left  .q-graph-card {
      flex: 1.5 1 55%;
      max-width: 60%;
      margin-top: 0;
    }
    @media (max-width: 600px) {
      .cb-layout-right .q-graph-card,
      .cb-layout-left  .q-graph-card {
        flex: unset;
        max-width: 100%;
      }
    }
    /* Companion geometry figure (data.diagram) — same shape as .q-graph-card
     * above, sibling class names under .q-diagram-*. */
    .q-diagram-card {
      margin-top: 1.25rem;
      padding: 16px 18px;
      background: var(--bg-surface);
      border-radius: var(--radius-md);
      border: var(--rule-w) solid var(--border-color);
      box-shadow: var(--lip-tile) var(--border-color);
    }
    .q-diagram-host-container {
      width: 100%;
      margin: 0 auto;
      aspect-ratio: 4 / 3;
    }
    .q-diagram-host-container > div { width: 100%; height: 100%; }
    .q-diagram-host-container svg { width: 100%; height: 100%; display: block; }
    .cb-layout-right .q-diagram-card,
    .cb-layout-left  .q-diagram-card {
      flex: 1.5 1 55%;
      max-width: min(60%, 460px);
      margin-top: 0;
    }
    @media (max-width: 600px) {
      .cb-layout-right .q-diagram-card,
      .cb-layout-left  .q-diagram-card {
        flex: unset;
        max-width: 100%;
      }
    }
    .options-list .opt-tag { margin-left: auto; }
  `, setupSimFitStyles, plainChoiceStyles, plainAnswerPanelStyles, companionStackStyles, choiceThinkingStyles];

  static properties = {
    _data: { type: Object, state: true },
    _selectedOptionId: { type: String, state: true },
    _options: { type: Array, state: true },
    _revealed: { type: Boolean, state: true },
    _result: { type: Object, state: true },
    _hintLevel: { type: Number, state: true },
    // Thinking layer (Q-135c S1): the step (core/metacog/mcqThinking.js) and
    // the learner's thinking acts. Unused by an item without the fields.
    _phase: { type: String, state: true },
    _retryOptionId: { type: String, state: true },
    _finalResult: { type: Object, state: true },
    _confidence: { type: Number, state: true },
    _reasonId: { type: String, state: true },
    _reasonLocked: { type: Boolean, state: true },
    // P-136 D8: Prove it left unanswered (skip link, or Next past it): the explanation opens.
    _proveLeft: { type: Boolean, state: true },
    _recallAnswer: { type: String, state: true },
    _worldShown: { type: Boolean, state: true },
    _probeWorldShown: { type: Boolean, state: true },
    // P-136 item 5a: the lesson holds this answer for a fork retry (no right-option mark).
    _held: { type: Boolean, state: true },
    // Set by LessonSession under plain (see answerPanel.js).
    panelCheck: { type: Boolean, attribute: false },
  };

  constructor() {
    super();
    this._data = null;
    this._selectedOptionId = null;
    this._options = [];
    this._revealed = false;
    this._result = null;
    this._hintLevel = 0;
    this._phase = 'pick';
    this._retryOptionId = null;
    this._finalResult = null;
    this._confidence = null;
    this._reasonId = null;
    this._reasonLocked = false;
    this._proveLeft = false;
    this._recallAnswer = null;
    this._worldShown = false;
    this._probeWorldShown = false;
    this._held = false;
    this._onHold = (p) => {
      const was = this._held;
      this._held = !!p?.hold;
      // P-136 fix 10: the held verdict says what Next does; bring it on screen (it fell below the fold at 1280x720).
      if (this._held && !was && this._revealed) this.updateComplete.then(() => this._scrollHeld());
    };
    this._worldBusy = false;
    this._mode = 'lesson';
    this._thinking = false;
    this._probeText = '';
    this._whatIf = null;

    // Companion simulation (optional `data.simulation.src`) — mounted
    // only once revealed. Plain instance fields, not Lit `properties`: the
    // scene is a live canvas-driving object, not serializable render state.
    this._simScene = null;
    this._simSceneClass = null;
    this._simMounting = false;
    this._simFailed = false;
    this._simErrorMessage = '';

    // Companion graph (optional `data.graph`) — mounted once, immediately
    // (never reveal-gated — see graphHost.js's header comment for why).
    this._graphMounted = false;
    // Companion geometry figure (optional `data.diagram`) — same pattern.
    this._diagramMounted = false;

    // Whether the role:"explanation" companion sim card has scrolled into
    // view yet — drives the fixed "jump to it" badge. See
    // _maybeObserveSimCard().
    this._simCardVisible = false;
    this._simCardObserver = null;

    // Q-60: image height fit + fit-at-rest (blockImageLayout.js), and the
    // listeners the setup-sim fit re-measures on.
    this._mediaFit = new BlockImageFitController(this, {
      image: () => this._data?.image,
      bundleId: () => this._ctx?.bundleId,
      active: () => !this._ctx?.previewOnly && !!(this._data?.image?.src
        || (this._data?.simulation?.src && this._data.simulation.role === 'setup')),
    });
  }

  /**
   * Required plugin lifecycle method.
   * @param {object} data The question payload.
   * @param {PRNG} [prng] Deterministic random number generator — passed by
   *   TestEngine. LessonEngine instead passes a `{ poe, blockIndex }` context
   *   object in this same slot (see POEController.js) when mounting a block
   *   sequence rather than a test, so this is duck-typed rather than trusted
   *   by shape alone.
   */
  init(data, prng, ctx) {
    if (!data || !data.stem || !data.options) {
      throw new Error("MCQSingle requires 'stem' and 'options'.");
    }
    this._data = data;
    const isPrng = prng && typeof prng.shuffle === 'function';
    // As a LessonEngine block, arg2 IS the ctx (`{ poe, blockIndex, bundleId }`)
    // — see the duck-typing note above. As a TestEngine question, arg2 is the
    // PRNG and ctx (`{ bundleId }`) rides in arg3 instead (TestEngine.js).
    this._ctx = isPrng ? (ctx || null) : (prng || null);

    // Display order only — scoring (static score()) always looks options up
    // by `id` (itemData.correctOptionId / response.selectedOptionId), never
    // by position, so shuffling this copy can't affect correctness. This is
    // also why authored `explanation` text must never refer to an option by
    // letter/position ("option b", "the first choice") — see the schema
    // comment on `explanation` above.
    this._options = [...data.options];
    if (data.shuffle !== false && isPrng) {
      prng.shuffle(this._options);
    }

    // Thinking layer (Q-135c S1): a test host (PRNG) or hideHints is assess.
    this._mode = modeOf(data, { test: isPrng, practice: this._ctx?.practice === true });
    this._thinking = hasThinking(data);
    this._phase = initialPhase(data, this._mode);
    const f = features(data, this._mode);
    if (f.confidence && !this._ctx?.previewOnly) import('../../../../core/components/thinking/StakeChip.js').catch(() => {});
    if (f.twoTier && !assessLike(this._mode) && !this._ctx?.previewOnly) import('../../../../core/components/thinking/SkillStamp.js').catch(() => {});
  }

  /** The recall gate hides the options, so the shell's Check stays away
   *  until the learner commits (LessonSession _canCheck reads this). */
  get hideCheckButton() {
    return this._phase === 'recall';
  }

  /** Probe and retry withhold the verdict; everything gated on "revealed"
   *  (feedback, explanation, the explanation sim) waits for this instead. */
  /** P-142: a host with its own Check (the practice run) waits while the
   *  probe holds the verdict; 'question:verdict-final' says when it lands. */
  get verdictPending() {
    return this._revealed && (this._phase === 'probe' || this._phase === 'retry');
  }

  get _verdictShown() {
    return this._revealed && this._phase !== 'probe' && this._phase !== 'retry';
  }

  /** P-136 item 5: the explanation and its sim wait for a held retry and for "That is why". */
  get _proveOpen() {
    return !!this._thinking && wantsProve(this._data, this._mode, this._finalCorrect()) && !this._reasonLocked;
  }

  /** <question-explanation> revealed: it shows the held line itself while held. */
  get _explainRevealed() {
    return explanationOpen({ verdictShown: this._verdictShown, proveOpen: this._proveOpen, proveLeft: this._proveLeft });
  }

  get _explainShown() {
    return !this._held && this._explainRevealed;
  }

  /** The verdict on screen: the retry's, if there was one (first try scores). */
  get _shownResult() {
    return this._finalResult || this._result;
  }

  /**
   * Required state method.
   * @returns {object} The current student state.
   */
  getState() {
    if (!this._thinking) return { selectedOptionId: this._selectedOptionId };
    const st = responseOf({ selectedOptionId: this._selectedOptionId, confidence: this._confidence, reasonId: this._reasonId });
    // P-136 D8: Next pressed with Prove it open counts as leaving it; a replay (Back from a detour) then shows the explanation.
    if (this._proveLeft || (this._verdictShown && this._proveOpen)) st.proveLeft = true;
    return st;
  }

  /**
   * Required state method.
   * @param {object} state The state to restore.
   */
  setState(state) {
    if (state && state.selectedOptionId) {
      this._selectedOptionId = state.selectedOptionId;
    }
    if (state?.confidence >= 1 && state.confidence <= 3) this._confidence = state.confidence;
    if (state?.reasonId) this._reasonId = state.reasonId;
    if (state?.proveLeft) this._proveLeft = true;
  }

  /** This plugin doesn't extend ChoiceListBase (its own from-scratch
   *  reimplementation) — `_revealed` (flipped inside evaluate() below) is
   *  its own answered-state signal. */
  isAnswered() { return this._revealed; }

  /**
   * Required response method — a nested composite type (e.g.
   * comprehension-set@1) resolves this plugin's own registered class and
   * calls `static score(itemData, response)` directly, never going through
   * a live instance; without this, that path had nothing to pass in and
   * silently scored every mcq-single@2 as 0 regardless of the answer.
   */
  getResponse() {
    // The FIRST pick (Q-94: first try scores), plus confidence / reasonId
    // once chosen (core/metacog/mcqThinking.js responseOf).
    if (!this._thinking) return { selectedOptionId: this._selectedOptionId };
    return responseOf({ selectedOptionId: this._selectedOptionId, confidence: this._confidence, reasonId: this._reasonId });
  }

  /**
   * Pure, DOM-independent scoring — the actual answer-key check lives here
   * (not duplicated in evaluate() below) so a composite type's headless
   * `Ctor.score(itemData, response)` call produces the identical verdict a
   * live instance's own evaluate() would.
   *
   * The authored answer key is `itemData.correctOptionId` (top-level,
   * required by static schema) — every real question in the content tree
   * uses this shape, never a per-option `isCorrect` flag. Looking for
   * `o.isCorrect` here instead was a real bug: it always found `undefined`,
   * so this question type never scored a single real answer as correct.
   */
  static score(itemData, response) {
    if (!itemData) return { score: 0, isCorrect: false };
    const selectedOptionId = response?.selectedOptionId;
    const correctOption = itemData.options.find(o => o.id === itemData.correctOptionId);
    const selectedOption = itemData.options.find(o => o.id === selectedOptionId);
    const isCorrect = !!(correctOption && selectedOptionId === correctOption.id);
    const rawFeedback = selectedOption ? selectedOption.feedback : (correctOption ? correctOption.feedback : null);
    let feedbackStr = typeof rawFeedback === 'object' && rawFeedback !== null ? (rawFeedback.en || '') : (rawFeedback || '');

    if (!selectedOptionId) {
      feedbackStr = 'Unattempted (Incorrect).';
    } else if (!feedbackStr) {
      feedbackStr = isCorrect ? 'Correct!' : 'Incorrect.';
    }

    // Thinking layer: a wrong pick's `misconception` tag rides on the result
    // (route.js signalsOf). Nothing is added for an untagged item.
    return { score: isCorrect ? 1 : 0, isCorrect, feedback: feedbackStr, ...scoreExtras(itemData, response) };
  }

  /**
   * Required evaluation method.
   * @returns {object} Score and feedback.
   */
  evaluate() {
    if (!this._data) {
      return { score: 0, isCorrect: false };
    }
    if (this._thinking && this._revealed && this._result) return this._result;
    this._result = this.constructor.score(this._data, this.getResponse());
    const first = !this._revealed;
    this._revealed = true;
    if (first && this._thinking) this._afterFirstCheck(this._result);
    this.requestUpdate();
    return this._result;
  }

  // ---- thinking layer (Q-135c S1) ----------------------------------------

  /** One calibration row through the lesson's hook; silent without one. */
  _calib(kind, data) {
    const ctx = this._ctx;
    if (!ctx?.logCalibration || ctx.previewOnly) return;
    try { ctx.logCalibration(kind, { ref: this._data?.id ?? null, data }); } catch { /* never breaks a lesson */ }
  }

  _afterFirstCheck(result) {
    const d = this._data;
    const ctx = this._ctx;
    // The stake, on the first (scored) try only.
    if (this._confidence && ctx?.logCalibration && ctx.profileId && !ctx.previewOnly) {
      import('../../../../core/metacog/thinkingLog.js').then((m) => m.logStake(
        ctx.profileId, this._confidence, !!result.isCorrect,
        { questionId: d.id ?? null, questionKey: ctx.questionKey ?? null },
        { bundleId: ctx.bundleId, lessonId: ctx.lessonId, record: ctx.logCalibration },
      )).catch(() => {});
    }
    // Assess: the reason was picked before Check.
    if (assessLike(this._mode) && this._reasonId && features(d, this._mode).reasons) {
      this._calib('reason', reasonEvent(d, this._reasonId, !!result.isCorrect));
    }
    // Museum (Q-135c S4): a first-try tagged wrong pick puts the theory on trial, once per mount.
    if (!assessLike(this._mode) && !this._theoryHeld) {
      const held = heldEvent({ misconception: misconceptionOf(d, this._selectedOptionId), questionKey: ctx?.questionKey, questionId: d.id ?? null, via: 'mcq' });
      if (held) { this._theoryHeld = true; this._calib('theory', held); }
    }
    const step = afterFirstCheck(d, this._mode, this._selectedOptionId);
    this._phase = step.phase;
    this._probeText = step.probe || '';
    if (step.phase === 'final') this._enterFinal();
    else if (step.phase === 'probe') this.updateComplete.then(() => this._scrollProbe());
  }

  /** The probe card (and its Try again) brought on screen above the lesson nav bar, so it is not missed below the fold (P-144). */
  _scrollProbe() {
    const el = this.shadowRoot?.querySelector('.tk-probe');
    if (!el?.isConnected) return;
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => {
      const r = el.getBoundingClientRect();
      const room = window.innerHeight - 120; // the lesson nav bar sits over the bottom
      if (r.top >= 0 && r.bottom <= room) return;
      el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
    }, 350);
  }

  _enterFinal() {
    this._phase = 'final';
    const id = finalPick(this._selectedOptionId, this._retryOptionId);
    this._whatIf = whatIfFor(this._data, this._mode, id, { probed: !!this._retryOptionId });
    if (this._whatIf) this._calib('probe', probeEvent(this._data, id, 'whatIf', { world: this._whatIf.world }));
  }

  _finalCorrect() {
    return !!this._shownResult?.isCorrect;
  }

  _onCommit() {
    this._phase = 'pick';
    // The shell's Check was hidden by hideCheckButton; ask it to look again.
    EventBus.emit('question:check-state', { questionId: this._data?.id ?? null });
    this.updateComplete.then(() => this.shadowRoot?.querySelector('.option')?.focus?.());
  }

  _onStake(level) {
    if (this._revealed) return;
    this._confidence = level;
    EventBus.emit('interaction:question', { questionId: this._data.id, state: this.getState() });
  }

  _onTry() {
    this._phase = 'retry';
    this._retryOptionId = null;
  }

  _onCheckAgain() {
    if (this._phase !== 'retry' || !this._retryOptionId) return;
    this._finalResult = this.constructor.score(this._data, { selectedOptionId: this._retryOptionId });
    this._calib('probe', probeEvent(this._data, this._selectedOptionId, 'probe', { retryCorrect: !!this._finalResult.isCorrect }));
    this._enterFinal();
    EventBus.emit('question:verdict-final', { questionId: this._data?.id ?? null });
  }

  _onReasonPick(id) {
    if (this._reasonLocked) return;
    if (assessLike(this._mode) && this._revealed) return;
    this._reasonId = id;
    if (assessLike(this._mode)) EventBus.emit('interaction:question', { questionId: this._data.id, state: this.getState() });
  }

  _onReasonConfirm() {
    if (!this._reasonId || this._reasonLocked) return;
    this._reasonLocked = true;
    const ev = reasonEvent(this._data, this._reasonId, this._finalCorrect());
    if (this._retryOptionId) ev.retried = true;
    this._calib('reason', ev);
  }

  _onRecall(answer) {
    if (this._recallAnswer) return;
    this._recallAnswer = answer;
    this._calib('recall', recallEvent(this._data, answer === 'yes'));
  }

  /** The world the probe of the current first pick names (option probe.world), if any. */
  _probeWorld() {
    const opt = (this._data?.options || []).find((o) => o?.id === this._selectedOptionId);
    const w = opt?.probe && typeof opt.probe === 'object' ? opt.probe.world : null;
    return typeof w === 'string' && w ? w : null;
  }

  /** Turn the question's own sim to `world` (worldTurn on its frame), then log `world`. */
  async _turnWorld(world, via) {
    const scene = this._simScene;
    if (!world || !hasWorld(scene, world) || this._worldBusy) return false;
    const from = matchWorld(scene);
    const frame = this.shadowRoot?.querySelector('.q-sim-host-container') || this.shadowRoot?.getElementById('q-sim-host');
    this._worldBusy = true;
    let ok = false;
    this._scrollToSimCard();
    try {
      await worldTurn(frame, () => { ok = scene.setWorld(world, { source: via }) !== false; }, { look: this.look || 'quill' });
    } catch (err) { console.warn('setWorld failed', err); }
    this._worldBusy = false;
    if (ok) this._calib('world', { questionId: this._data?.id ?? null, world, from, via });
    return ok;
  }

  async _onWorld() {
    const w = this._whatIf;
    if (await this._turnWorld(w?.world, 'whatIf')) this._worldShown = true;
  }

  async _onProbeWorld() {
    if (await this._turnWorld(this._probeWorld(), 'probe')) this._probeWorldShown = true;
  }

  _stakeTpl({ compact = true, label } = {}) {
    if (!this._data?.confidence || this._ctx?.previewOnly) return '';
    const locked = this._revealed || (this._data.recall === 'commit' && !assessLike(this._mode) && this._phase !== 'recall');
    return html`<stake-chip class="tk-stake" ?compact=${compact} .label=${label || 'How sure are you?'} .value=${this._confidence ?? null}
      ?disabled=${locked} @stake-chosen=${(e) => this._onStake(e.detail.level)}></stake-chip>`;
  }

  /** Before Check: the assess reason pick and the stake chip (in that order). */
  _renderPreCheck() {
    if (!this._thinking || this._phase === 'recall') return '';
    const d = this._data;
    const f = features(d, this._mode);
    const assessReasons = assessLike(this._mode) && f.reasons;
    if (this._revealed && !assessReasons && !d.confidence) return '';
    return html`
      ${assessReasons ? reasonPicker({
        look: this.look, mode: 'assess', reasons: f.reasons, selected: this._reasonId, locked: this._revealed,
        name: d.id, onPick: (id) => this._onReasonPick(id),
      }) : ''}
      ${this._stakeTpl()}
    `;
  }

  /** Probe / retry card (verdict withheld). */
  _renderProbe() {
    if (this._phase !== 'probe' && this._phase !== 'retry') return '';
    return probeCard({
      look: this.look, text: this._probeText, phase: this._phase, canCheck: !!this._retryOptionId,
      onTry: () => this._onTry(), onCheck: () => this._onCheckAgain(),
      canWorld: hasWorld(this._simScene, this._probeWorld()), worldShown: this._probeWorldShown,
      onWorld: () => this._onProbeWorld(),
    });
  }

  /** With the final verdict: whatIf, Prove it, Was yours among them. */
  _renderAfterVerdict() {
    if (!this._thinking || !this._verdictShown) return '';
    const d = this._data;
    const w = this._whatIf;
    const prove = wantsProve(d, this._mode, this._finalCorrect());
    const kind = this._reasonLocked ? stampKind(d, this._reasonId) : null;
    const picked = (d.reasons || []).find((r) => r.id === this._reasonId);
    return html`
      ${w ? whatIfCard({
        text: w.text, canWorld: hasWorld(this._simScene, w.world),
        worldShown: this._worldShown, onWorld: () => this._onWorld(),
      }) : ''}
      ${prove ? reasonPicker({
        look: this.look, mode: 'prove', reasons: d.reasons, selected: this._reasonId, locked: this._reasonLocked,
        theOne: kind === 'lucky' ? d.correctReasonId : null, name: d.id,
        onPick: (id) => this._onReasonPick(id), onConfirm: () => this._onReasonConfirm(),
        onSkip: () => { this._proveLeft = true; }, skipped: this._proveLeft,
        stampTpl: kind ? html`<skill-stamp kind=${kind}></skill-stamp>` : '',
        feedback: this._reasonLocked ? picked?.feedback : '',
      }) : ''}
      ${features(d, this._mode).recall ? recallAsk({ answer: this._recallAnswer, onAnswer: (a) => this._onRecall(a) }) : ''}
    `;
  }

  _handleSelect(id) {
    if (this._phase === 'retry') { this._retryOptionId = id; return; }
    this._selectedOptionId = id;

    // Broadcast interaction to the TestEngine for analytics or enabling 'Next' button
    EventBus.emit('interaction:question', {
      questionId: this._data.id,
      state: this.getState()
    });
  }

  /** Mounts the optional companion simulation once its role's gate is
   *  satisfied and the sim-host `<div>` `_renderContent()` renders actually
   *  exists in the DOM. `role: "setup"` mounts immediately; `role:
   *  "explanation"` (default) waits for `_revealed`, same as before `role`
   *  existed. Not beat-synced — see simulationHost.js's header comment. */
  updated(changedProperties) {
    super.updated?.(changedProperties);
    if (!this._ctx?.previewOnly) fitSetupSimAtRest(this.shadowRoot);
    this._maybeMountGraph();
    this._maybeMountDiagram();
    const sim = this._data?.simulation;
    if (!sim?.src) return;
    const isSetup = sim.role === 'setup';
    if (!isSetup) this._maybeObserveSimCard();
    if (!isSetup && !this._explainShown) return;
    if (this._simScene || this._simMounting || this._simFailed) return;
    const host = this.shadowRoot?.getElementById('q-sim-host');
    if (!host) return;
    this._simMounting = true;
    mountQuestionSimulation(host, this._data.simulation.src, this._ctx?.bundleId, {}, sim.role || 'explanation')
      .then(({ scene, SceneClass }) => {
        this._simScene = scene;
        this._simSceneClass = SceneClass;
        this._simMounting = false;
        this.requestUpdate();
      })
      .catch((err) => {
        console.error('Failed to load companion simulation', err);
        this._simFailed = true;
        this._simMounting = false;
        this._simErrorMessage = err?.message || '';
        this.requestUpdate();
      });
  }

  connectedCallback() {
    super.connectedCallback?.();
    EventBus.on(HOLD_EVENT, this._onHold);
    EventBus.emit(HOLD_ASK, {});
  }

  disconnectedCallback() {
    super.disconnectedCallback?.();
    EventBus.off(HOLD_EVENT, this._onHold);
    destroyQuestionSimulation(this._simScene);
    this._simScene = null;
    this._simCardObserver?.disconnect();
    this._simCardObserver = null;
    this._graphCleanup?.();
    this._graphCleanup = null;
    this._diagramCleanup?.();
    this._diagramCleanup = null;
  }

  /** Mounts the optional companion graph (`data.graph`) once its host
   *  `<div>` exists — mirrors QuestionBase.js's identical helper. */
  _maybeMountGraph() {
    if (this._graphMounted || !this._data?.graph) return;
    const host = this.shadowRoot?.getElementById('q-graph-host');
    if (!host) return;
    this._graphMounted = true;
    mountQuestionGraph(host, this._data.graph)
      .then(({ destroy }) => { this._graphCleanup = destroy; })
      .catch((err) => {
        console.error('Failed to load companion graph', err);
      });
  }

  /** Mounts the optional companion geometry figure (`data.diagram`) once
   *  its host `<div>` exists — mirrors _maybeMountGraph() above. */
  _maybeMountDiagram() {
    if (this._diagramMounted || !this._data?.diagram) return;
    const host = this.shadowRoot?.getElementById('q-diagram-host');
    if (!host) return;
    this._diagramMounted = true;
    mountQuestionDiagram(host, this._data.diagram)
      .then(({ destroy }) => { this._diagramCleanup = destroy; })
      .catch((err) => {
        console.error('Failed to load companion diagram', err);
      });
  }

  /** Watches the role:"explanation" `.q-sim-card` (once it exists, after
   *  reveal) so the fixed FAB badge can hide itself once the student has
   *  actually scrolled the simulation into view — mirrors QuestionBase.js's
   *  identical helper (see its comment for why this has to be a fixed,
   *  scroll-position-independent badge rather than an inline hint). */
  _maybeObserveSimCard() {
    if (this._simCardObserver || this._simCardVisible || !this._explainShown) return;
    const card = this.shadowRoot?.querySelector('.q-sim-card');
    if (!card) return;
    this._simCardObserver = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) {
        this._simCardVisible = true;
        this._simCardObserver?.disconnect();
        this._simCardObserver = null;
        this.requestUpdate();
      }
    }, { threshold: 0.15 });
    this._simCardObserver.observe(card);
  }

  /** The verdict and the held line, brought on screen (nothing moves when they already show). */
  _scrollHeld() {
    const box = this.shadowRoot?.querySelector('question-explanation');
    if (!box?.isConnected) return;
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    // After the verdict settles (banner, Prove it, held line), so the measure is final.
    setTimeout(() => {
      const el = box.shadowRoot?.querySelector('.qx-held') || box;
      const r = el.getBoundingClientRect();
      const room = window.innerHeight - 120; // the lesson nav bar sits over the bottom
      if (r.top >= 0 && r.bottom <= room) return;
      el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' });
    }, 350);
  }

  _scrollToSimCard() {
    this.shadowRoot?.querySelector('.q-sim-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /** A fixed, always-on-screen badge pointing at the role:"explanation"
   *  sim card — mirrors QuestionBase.js's identical helper. */
  _renderSimFab() {
    const sim = this._data?.simulation;
    if (!sim?.src || sim.role === 'setup' || !this._explainShown || this._simCardVisible) return '';
    return html`
      <button type="button" class="q-sim-fab" @click=${() => this._scrollToSimCard()}>
        <span style="font-size: 1.1rem;">${brandIcon('scene')}</span> See it happen <span aria-hidden="true">↓</span>
      </button>
    `;
  }

  /** Renders the companion simulation card for the given slot, or nothing
   *  if this question has no `data.simulation` or its role doesn't match
   *  this slot. `'setup'` is called from `render()` (side-by-side with the
   *  rest of the content, via `.q-sim-card` — see the CSS above for why);
   *  `'explanation'` is called from `_renderContent()`, after the
   *  explanation box, gated on `_revealed`. Exactly one of the two ever
   *  actually renders, since `simulation.role` is a single value, never
   *  both. The reveal gate on `'explanation'` is what keeps it from ever
   *  acting as an accidental spoiler. */
  _renderCompanionSimulation(slot) {
    const sim = this._data?.simulation;
    if (!sim?.src) return html``;
    const role = sim.role === 'setup' ? 'setup' : 'explanation';
    if (role !== slot) return html``;
    if (role === 'explanation' && !this._explainShown) return html``;
    const controlsTemplate = this._simSceneClass
      ? renderSimControls(
          this._simSceneClass,
          this._simScene,
          (id, value) => this._simScene?.onControlChange?.(id, value),
          () => this.requestUpdate(),
        )
      : html``;
    return renderSimCard({
      canvasHostId: 'q-sim-host',
      controlsTemplate,
      failed: this._simFailed,
      errorMessage: this._simErrorMessage,
      role,
    });
  }

  render() {
    if (!this._data) return html``;
    // Bank-preview: just the stem (or assertion-reason@1's overridden
    // _renderStem()) — no options, selection state, or companion sim/graph.
    if (this._ctx?.previewOnly) return this._renderStem();
    const content = this._renderContent();
    const image = this._data.image;
    const sim = this._data.simulation;
    const graph = this._data.graph;
    const diagram = this._data.diagram;
    const hasSetupSim = !!(sim?.src && sim.role === 'setup');
    const simFab = this._renderSimFab();

    // A `role: "setup"` sim gets the side-by-side treatment (see the
    // .q-sim-card CSS above for why) — takes priority over `graph`/`image`
    // since no question in practice authors more than one companion visual,
    // and setup-sim visibility is the one with a reported bug to fix.
    if (hasSetupSim) {
      return html`
        <div class="${blockLayoutClass(null, sim)} q-companion">
          <div class="cb-text">${content}</div>
          ${this._renderCompanionSimulation('setup')}
        </div>
        ${simFab}
      `;
    }
    // `graph` is never reveal-gated (see graphHost.js) — e.g. "which
    // equation matches this graph?" needs it visible from the start, same
    // immediate side-by-side treatment as a setup sim.
    if (graph) {
      return html`
        <div class="${blockLayoutClass(null, graph)} q-companion">
          <div class="cb-text">${content}</div>
          ${renderGraphCard({ hostId: 'q-graph-host' })}
        </div>
        ${simFab}
      `;
    }
    // `diagram` gets the same immediate treatment as `graph` above.
    if (diagram) {
      return html`
        <div class="${blockLayoutClass(null, diagram)} q-companion">
          <div class="cb-text">${content}</div>
          ${renderDiagramCard({ hostId: 'q-diagram-host' })}
        </div>
        ${simFab}
      `;
    }
    if (!image?.src) return html`${content}${simFab}`;
    const fit = this._mediaFit.resolve();
    return html`
      <div class="${fit ? `cb-layout-${fit.layout}` : blockLayoutClass(image, null)}">
        <div class="cb-text">${content}</div>
        ${renderBlockImage(image, { capped: fit?.capped, zoomAffordance: fit?.zoomAffordance, widthPx: fit?.widthPx, bundleId: this._ctx?.bundleId })}
      </div>
      ${simFab}
    `;
  }

  /** Renders the lead-in content above the options list — just the stem by
   *  default. Overridden by assertion-reason@1 (which subclasses this
   *  component) to show labeled Assertion/Reason blocks instead. */
  _renderStem() {
    return html`
      <div class="question-stem">
        <markdown-renderer .content="${this._data.stem?.en || this._data.stem}"></markdown-renderer>
      </div>
    `;
  }

  /** plain + a shell that asked for the panel: the editorial spread. */
  _usesPlainPanel() {
    return this.look === 'plain' && this.panelCheck && this.constructor.PLAIN_PANEL && !this._ctx?.previewOnly;
  }

  _renderPlainPanel() {
    const d = this._data;
    const result = this._verdictShown && this._shownResult ? this._shownResult : null;
    const gate = this._phase === 'recall';
    const stack = !!(d.image?.src || d.graph || d.diagram || (d.simulation?.src && d.simulation.role === 'setup'));
    return html`
      <div class="qp-layout ${stack ? 'qp-stack' : ''}">
        <div class="qp-prompt">
          <p class="qp-kicker">Question</p>
          ${this._renderStem()}
        </div>
        <section class="qp-panel" aria-label="Your answer">
          <p class="qp-panel-head">Choose one</p>
          ${gate ? this._renderGate() : this._renderOptions()}
          ${this._renderPreCheck()}
          ${!this._revealed && !gate ? renderPanelCheck(d.id, !!this._selectedOptionId) : ''}
          ${this._renderProbe()}
          ${renderPanelVerdict(result)}
          ${this._renderAfterVerdict()}
          ${renderPanelHints(hintTexts(d), this._hintLevel, this._revealed, () => { this._hintLevel++; })}
        </section>
        <div class="qp-explain">${result ? html`
          <question-explanation
            .explanation=${d.explanation}
            .explanationSlide=${d.explanationSlide}
            .bundleId=${this._ctx?.bundleId}
            ?revealed=${this._explainRevealed}
          ></question-explanation>
          ${this._renderCompanionSimulation('explanation')}
        ` : ''}</div>
      </div>
    `;
  }

  /** The options list (shared by the stacked and plain layouts). */
  _renderOptions() {
    return html`
      <ul class="options-list" role="radiogroup" aria-labelledby="stem">
        ${this._options.map((opt, i) => {
          // Thinking layer: in a retry the learner's new pick is the selection
          // and the options open again; the verdict marks wait for the final
          // check and land on the final pick. Without the fields every value
          // below is what it always was (_phase stays 'pick').
          const retry = this._phase === 'retry';
          const finalId = finalPick(this._selectedOptionId, this._retryOptionId);
          const shownId = retry ? this._retryOptionId : (this._verdictShown ? finalId : this._selectedOptionId);
          const verdict = this._verdictShown;
          const isSelected = shownId === opt.id;
          const disabled = this._revealed && !retry;
          const isActualCorrect = opt.id === this._data.correctOptionId;
          const marks = optionMarks({ verdict, held: this._held, selected: isSelected, isCorrect: isActualCorrect });
          const isCorrectMark = marks.correct;
          const isIncorrectMark = marks.wrong;
          const isDim = marks.dim;
          const firstTag = this._thinking && this._revealed && opt.id === this._selectedOptionId
            && (this._phase === 'probe' ? 'Your pick' : retry || (this._retryOptionId && finalId !== opt.id) ? 'First pick' : '');
          
          return html`
            <li 
              class="option ${isSelected ? 'selected' : ''} ${disabled ? 'disabled' : ''} ${isCorrectMark ? 'correct-mark pop-anim' : ''} ${isIncorrectMark ? 'incorrect-mark shake-anim' : ''} ${isDim ? 'dim' : ''}" 
              @click="${() => !disabled && this._handleSelect(opt.id)}"
            >
              <input 
                type="radio" 
                class="opt-radio"
                id="${opt.id}"
                name="mcq-${this._data.id}"
                .checked="${isSelected}"
                ?disabled="${disabled}"
                @change="${() => this._handleSelect(opt.id)}"
                aria-label="${speakable(opt.text?.en || opt.text)}"
              />
              <span class="opt-key" aria-hidden="true">${optionKeyLetter(i)}</span>
              <div class="option-text">
                <markdown-renderer ?inline=${this._usesPlainPanel()} .content="${opt.text?.en || opt.text}"></markdown-renderer>
                ${isCorrectMark ? html`<span class="verdict-tag good">Correct answer</span>` : ''}
                ${isIncorrectMark ? html`<span class="verdict-tag bad">${brandCopy('wrongTag', 'Incorrect')}</span>` : ''}
                ${firstTag && !isIncorrectMark ? html`<span class="opt-tag">${firstTag}</span>` : ''}
              </div>
            </li>
          `;
        })}
      </ul>
    `;
  }

  /** The recall gate in place of the options (recall: "commit"). */
  _renderGate() {
    return recallGate({
      look: this.look,
      stakeTpl: this._data.confidence ? this._stakeTpl({ compact: false, label: 'How sure are you of it?' }) : '',
      onCommit: () => this._onCommit(),
    });
  }

  _renderContent() {
    if (this._usesPlainPanel()) return this._renderPlainPanel();
    const shown = this._verdictShown ? this._shownResult : null;
    return html`
      ${this._renderStem()}
      ${this._phase === 'recall' ? this._renderGate() : this._renderOptions()}
      ${this._renderPreCheck()}
      ${this._renderProbe()}
      ${shown ? html`
        <feedback-banner
          .type="${shown.isCorrect ? 'correct' : 'incorrect'}"
          .message="${shown.feedback || ''}"
        ></feedback-banner>
        ${this._renderAfterVerdict()}
        <question-explanation
          .explanation=${this._data.explanation}
          .explanationSlide=${this._data.explanationSlide}
          .bundleId=${this._ctx?.bundleId}
          ?revealed=${this._explainRevealed}
        ></question-explanation>
        ${this._renderCompanionSimulation('explanation')}
      ` : ''}
    `;
  }
}

customElements.define('mcq-single-v2', MCQSingle);
