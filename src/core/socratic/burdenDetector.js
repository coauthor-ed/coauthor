/**
 * burdenDetector.js — pure, domain-agnostic interaction-burden signal detector.
 *
 * Flags noisy burden signals:
 *  (a) `rapid-guess`: 2 consecutive responses with dwellMs < 3500 and incorrect outcome.
 *  (b) `repeated-dont-know`: 2 consecutive DONT_KNOW submissions.
 *  (c) `abrupt-brevity-drop`: free-text submission of < 4 words following an earlier
 *      free-text submission of >= 12 words.
 *
 * Hard invariant: burden signals NEVER decrement any skill's 0-5 mastery level.
 */

export const RAPID_GUESS_DWELL_MS = 3500;
export const RAPID_GUESS_STREAK = 2;
export const DONT_KNOW_STREAK = 2;
export const BREVITY_PRIOR_MIN_WORDS = 12;
export const BREVITY_CURRENT_MAX_WORDS = 4;

export function countBurdenWords(text) {
  const matches = String(text || '').trim().match(/[\p{L}\p{N}]+/gu);
  return matches ? matches.length : 0;
}

export function createBurdenTrackerState() {
  return {
    consecutiveRapidWrong: 0,
    consecutiveDontKnow: 0,
    maxPriorFreeTextWords: 0,
  };
}

/**
 * Evaluates a single learner turn for interaction-burden signals.
 *
 * @param {ReturnType<typeof createBurdenTrackerState>} prevTracker
 * @param {{
 *   turnIndex: number,
 *   dwellMs?: number | null,
 *   passed: boolean,
 *   isDontKnow?: boolean,
 *   isFreeText?: boolean,
 *   text?: string,
 *   wordCount?: number,
 * }} turnEvent
 */
export function detectBurdenSignal(prevTracker, turnEvent) {
  const tracker = {
    consecutiveRapidWrong: prevTracker?.consecutiveRapidWrong ?? 0,
    consecutiveDontKnow: prevTracker?.consecutiveDontKnow ?? 0,
    maxPriorFreeTextWords: prevTracker?.maxPriorFreeTextWords ?? 0,
  };

  const turnIndex = turnEvent?.turnIndex ?? 0;
  const dwellMs = typeof turnEvent?.dwellMs === 'number' ? turnEvent.dwellMs : null;
  const passed = Boolean(turnEvent?.passed);
  const isDontKnow = Boolean(turnEvent?.isDontKnow);
  const isFreeText = Boolean(turnEvent?.isFreeText);
  const wordCount = typeof turnEvent?.wordCount === 'number'
    ? turnEvent.wordCount
    : countBurdenWords(turnEvent?.text || '');

  // Rule (a): rapid-guess
  if (!passed && dwellMs !== null && dwellMs < RAPID_GUESS_DWELL_MS) {
    tracker.consecutiveRapidWrong += 1;
  } else {
    tracker.consecutiveRapidWrong = 0;
  }

  // Rule (b): repeated-dont-know
  if (isDontKnow) {
    tracker.consecutiveDontKnow += 1;
  } else {
    tracker.consecutiveDontKnow = 0;
  }

  // Rule (c): abrupt-brevity-drop (check against prior max before updating)
  const priorMax = tracker.maxPriorFreeTextWords;
  const brevityDrop = isFreeText
    && !isDontKnow
    && priorMax >= BREVITY_PRIOR_MIN_WORDS
    && wordCount > 0
    && wordCount < BREVITY_CURRENT_MAX_WORDS;

  if (isFreeText && wordCount > tracker.maxPriorFreeTextWords) {
    tracker.maxPriorFreeTextWords = wordCount;
  }

  let rule = null;
  let metrics = null;

  if (tracker.consecutiveRapidWrong >= RAPID_GUESS_STREAK) {
    rule = 'rapid-guess';
    metrics = {
      consecutiveRapidWrong: tracker.consecutiveRapidWrong,
      dwellMs,
      thresholdMs: RAPID_GUESS_DWELL_MS,
    };
  } else if (tracker.consecutiveDontKnow >= DONT_KNOW_STREAK) {
    rule = 'repeated-dont-know';
    metrics = {
      consecutiveDontKnow: tracker.consecutiveDontKnow,
      thresholdStreak: DONT_KNOW_STREAK,
    };
  } else if (brevityDrop) {
    rule = 'abrupt-brevity-drop';
    metrics = {
      wordCount,
      priorMaxFreeTextWords: priorMax,
      maxWordsExclusive: BREVITY_CURRENT_MAX_WORDS,
      priorMinWords: BREVITY_PRIOR_MIN_WORDS,
    };
  }

  const triggered = rule !== null;
  const actionTaken = triggered ? 'activate-burden-recovery-reduce-friction' : null;
  const auditEntry = triggered
    ? {
        rule,
        turnIndex,
        metrics,
        actionTaken,
        masteryDecremented: false,
      }
    : null;

  return {
    nextTracker: tracker,
    triggered,
    rule,
    metrics,
    auditEntry,
  };
}
