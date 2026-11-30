import { appUrl } from '../../core/basePath.js';

/**
 * First-screen critical chain (landing DECISIONS D26, brief 02e item 2).
 * The static import graph of the first screen and of card 1's plugin
 * (math-workspace@1 + its step-chain shape + StakeChip, as in
 * showcase/landing.json card 1), flattened so the browser fetches every
 * level at once instead of one round trip per import depth (6 deep).
 * Injected by app.js on the new-visitor path only, never on the returning
 * path (that one never needs these modules before its shelf).
 * Not heavy deps: MathLive and the math core start after the shape code.
 * A stale list only wastes or misses a preload; it never breaks a card.
 * Regenerate: follow the static imports from the four entries below, level by
 * level, and list every file reached in load order.
 */
const CHAIN = [
  'vendor/lit.js', // every module below needs it: first in the queue (02f)
  'src/plugins/questions/math-workspace/v1/index.js',
  'src/ui/first/FirstScreen.js',
  'src/core/components/thinking/StakeChip.js',
  'src/plugins/questions/math-workspace/v1/shapes/step-chain.js',
  'src/core/components/FeedbackBanner.js',
  'src/core/A11yAnnouncer.js',
  'src/plugins/questions/math-workspace/v1/lib/mathApi.js',
  'src/plugins/questions/math-workspace/v1/lib/icons.js',
  'src/core/math/estimate.js',
  'src/plugins/questions/math-workspace/v1/lib/truth.js',
  'src/ui/components/MarkdownRenderer.js',
  'src/plugins/questions/math-workspace/v1/lib/signals.js',
  'src/ui/first/firstVisit.js',
  'src/core/components/diagramHost.js',
  'src/plugins/questions/math-workspace/v1/lib/forkStep.js',
  'src/plugins/questions/math-workspace/v1/lib/visualState.js',
  'src/core/metacog/stakes.js',
  'src/plugins/questions/math-workspace/v1/lib/keypad.js',
  'src/ui/first/LessonFragment.js',
  'src/plugins/questions/math-workspace/v1/lib/scoring.js',
  'src/core/ErrorReporter.js',
  'src/plugins/questions/math-workspace/v1/lib/field.js',
  'src/plugins/questions/math-workspace/v1/lib/latexUtil.js',
  'src/core/EventBus.js',
  'src/plugins/questions/math-workspace/v1/lib/stepPlan.js',
  'src/core/components/QuestionExplanation.js',
  'src/plugins/questions/math-workspace/v1/lib/chain.js',
  'src/plugins/questions/math-workspace/v1/lib/shapeBase.js',
  'src/plugins/questions/math-workspace/v1/lib/forks.js',
  'src/core/mixins/GamificationMixin.js',
  'src/core/math/params.js',
  'src/core/metacog/whatIf.js',
  'src/plugins/questions/math-workspace/v1/lib/styles.js',
  'src/plugins/questions/math-workspace/v1/lib/chainCtl.js',
  'src/core/math/selfCheck.js',
  'src/core/metacog/toolBelt.js',
  'src/plugins/questions/math-workspace/v1/lib/rich.js',
  'src/core/basePath.js',
  'src/core/mixins/LookMixin.js',
  'src/core/ShowcaseService.js',
  'src/core/CourseSourceManager.js',
  'src/plugins/questions/math-workspace/v1/lib/bugHunt.js',
  'src/core/components/MathRenderer.js',
  'vendor/marked.esm.js',
  'src/plugins/questions/math-workspace/v1/lib/intervals.js',
  'src/core/math/rounding.js',
  'src/core/hydrateProseRefs.js',
  'src/core/speakable.js',
  'src/core/narration/narrationModel.js',
  'src/plugins/questions/math-workspace/v1/lib/explain.js',
  'src/core/preview/mountOrphanPreview.js',
  'src/core/markdown/mathMask.js',
  'src/core/markdown/mathColorize.js',
  'src/ui/components/dialogs.js',
  'src/core/branching/spine.js',
  'src/core/math/construct.js',
  'src/core/ContentLoader.js',
  'src/core/GlossaryService.js',
  'src/core/metacog/chainOrder.js',
  'src/ui/components/LookSlots.js',
  'src/core/cast/castData.js',
  'src/core/markdown/cueMarkers.js',
  'src/plugins/questions/math-workspace/v1/lib/table.js',
  'src/core/components/GeometryDiagram.js',
  'src/core/LookManager.js',
  'src/plugins/questions/math-workspace/v1/lib/digitExponent.js',
  'src/registry/QuestionRegistry.js',
  'src/core/ThemeManager.js',
  'src/looks/quill/brand.js',
  'src/config/defaultCourseSources.js',
  'src/core/ProgressStore.js',
  'src/core/mathliveConfig.js',
  'src/core/engineVersion.js',
  'src/registry/BlockRegistry.js',
  'src/core/mountPlugin.js',
  'src/core/themePref.js',
  'vendor/idb.js',
  'src/ui/components/QuillLoader.js',
  'src/core/resolveTagName.js',
  'src/ui/components/CoAuthorLogo.js',
  'src/ui/icons/uiIcons.js',
  'src/ui/components/QuillMascot.js',
  'src/core/migrations/migrationRunner.js',
  'src/core/components/PluginErrorBoundary.js',
  'src/ui/pageTurn.js',
  'src/core/migrations/009-dedup-practice-test-questions.js',
  'src/core/migrations/002-gamification.js',
  'src/ui/components/brandSvg.js',
  'src/core/migrations/001-initial.js',
  'src/core/migrations/013-feedback.js',
  'src/core/migrations/012-question-attempts.js',
  'src/core/migrations/014-calibration-events.js',
  'src/core/migrations/003-semantic-attempts.js',
  'src/core/migrations/004-course-sources.js',
  'src/core/migrations/006-default-course-source-state.js',
  'src/core/migrations/005-course-source-aggregators.js',
  'src/core/migrations/010-course-notes.js',
  'src/core/migrations/016-answer-history.js',
  'src/core/migrations/007-xp-source-key.js',
  'src/core/migrations/011-enrollments.js',
  'src/core/quill/QuillRig.js',
  'src/core/migrations/008-practice-tests.js',
  'src/core/migrations/015-teacher-assignments.js',
  'src/core/quill/quillShapes.js',
  'src/core/quill/quillActs.js',
];

export function preloadFirstScreen() {
  try {
    const have = new Set([...document.querySelectorAll('link[rel=modulepreload]')].map((l) => l.href));
    const frag = document.createDocumentFragment();
    for (const p of CHAIN) {
      const href = new URL(appUrl(p), document.baseURI).href;
      if (have.has(href)) continue;
      const l = document.createElement('link');
      l.rel = 'modulepreload';
      l.href = href;
      frag.appendChild(l);
    }
    // The registries card 1's mount asks for (plain same-origin fetch in Block/QuestionRegistry.init):
    // without this they start only after the whole chain has run, about 1.4 s later on a slow phone (02f).
    for (const p of ['registry/questions.json', 'registry/blocks.json']) {
      const l = document.createElement('link');
      l.rel = 'preload';
      l.as = 'fetch';
      l.crossOrigin = 'anonymous';
      l.href = new URL(appUrl(p), document.baseURI).href;
      frag.appendChild(l);
    }
    document.head.appendChild(frag);
  } catch (e) {
    console.warn('[first-screen] preload skipped:', e?.message);
  }
}
