/**
 * Practice tags (Q-121 kit shape, engine fix 6 / Q-123): which walk may draw a question.
 *   bank index `questions[i].practice`: 'daily' | 'weekly' | 'test', optional.
 * Absent (or not one of the three): the kit default (next.mjs practiceOf) -
 * weekly for hard/olympiad, daily otherwise (easy, medium, no difficulty) -
 * except that a type too long or too heavy for the daily walk defaults to
 * weekly (Q-119 sec 2). An explicit tag always wins.
 * Walks: daily draws 'daily' (and only if none is eligible, 'weekly');
 * weekly draws 'weekly' first, then tops up with 'daily'; 'test' is never
 * drawn by either (practice tests the parent builds still can use it).
 */
export const PRACTICE_TAGS = ['daily', 'weekly', 'test'];

/** Types that never default to the daily walk: long reads, multi-part work, model grading. */
export const NOT_DAILY_TYPES = new Set([
  'math-workspace@1',
  'equation-input@1',
  'comprehension-set@1',
  'semantic-descriptive@1',
  'semantic-descriptive@2',
  'structured-descriptive@1',
  'fuzzy-descriptive@1',
]);

/**
 * Types never drawn by the daily or weekly walk, whatever the bank tag says:
 * long staged problems that belong in a lesson or a parent-built test.
 */
export const NEVER_WALK_TYPES = new Set([
  'decision-problem@1',
]);

/** The effective tag of a pool entry `{practice?, difficulty?, type?}`. */
export function practiceOf(q) {
  if (NEVER_WALK_TYPES.has(q?.type)) return 'test';
  if (PRACTICE_TAGS.includes(q?.practice)) return q.practice;
  if (/^(hard|olympiad)$/.test(q?.difficulty || '')) return 'weekly';
  if (NOT_DAILY_TYPES.has(q?.type)) return 'weekly';
  return 'daily';
}

/** The tags a walk may draw, in order of preference. */
export function tagsFor(kind) {
  return kind === 'weekly' ? ['weekly', 'daily'] : ['daily'];
}
