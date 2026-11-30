import { EventBus } from './EventBus.js';
import { ProgressStore } from './ProgressStore.js';
import { LookManager } from './LookManager.js';
import { CUES, emitCue } from './cues.js';

/**
 * GamificationService — the one and only caller of ProgressStore.awardXP().
 *
 * Lives in core/, not ui/, because "what is worth points" is business logic
 * (invariant 8), and it listens on the EventBus rather than being called from
 * views so nothing has to reach across a Shadow DOM boundary (invariant 4).
 *
 * Before this existed, awardXP() had ZERO call sites: XP was permanently 0 for
 * every student, and StreakBadge was listening for an event that never fired.
 *
 * Award table
 *   lesson:complete        +20   once per lesson
 *   question:graded        +5    once per question, only when correct
 *   test:complete          +2    per correct answer, once per attempt
 *   minigame:solved        +15   once per game (Phase 5)
 *   awardPractice()        first-try right x2 + second chance x1 + 5, once
 *                          per practice plan (a day, or a week; Q-94)
 *
 * Every award carries a `sourceKey`, so replaying a lesson or re-answering a
 * question that already paid out is a no-op (migration 007).
 *
 * Recording and showing are separate: everything above always happens, while
 * visible() decides whether the learner sees any of it. Its toasts below are
 * dropped when off; views follow the same switch through GamificationMixin.
 */
const AWARD = {
  LESSON: 20,
  QUESTION: 5,
  TEST_PER_CORRECT: 2,
  MINIGAME: 15,
};

class GamificationServiceImpl {
  constructor() {
    this._started = false;
    this._profileId = null;
  }

  /** @param {() => string} getProfileId resolves the active profile at award time */
  start(getProfileId) {
    if (this._started) return;
    this._started = true;
    this._getProfileId = getProfileId;

    EventBus.on('lesson:complete', (p) => this._onLessonComplete(p));
    // question:graded is emitted by LessonSession where evaluate() resolves.
    // Deliberately NOT interaction:question - that fires on selection and
    // carries no verdict, so it would pay out for merely clicking an option.
    EventBus.on('question:graded', (p) => this._onQuestionGraded(p));
    EventBus.on('test:complete', (p) => this._onTestComplete(p));
    EventBus.on('minigame:solved', (p) => this._onMinigameSolved(p));
  }

  /** Whether XP, streaks and stars show: course manifest > site.json > look. */
  visible() {
    return LookManager.gamificationVisible();
  }

  _profile(payload) {
    return payload?.profileId || (this._getProfileId && this._getProfileId()) || null;
  }

  /** Every award funnels through here so streak + toast behaviour stays uniform. */
  async _award(profileId, points, reason, sourceKey, toast) {
    if (!profileId || !points) return null;
    // Decided now: the student may have left the course by the time the
    // award is written.
    const show = this.visible();
    let event;
    try {
      event = await ProgressStore.awardXP(profileId, points, reason, sourceKey);
    } catch (e) {
      console.warn('[Gamification] award failed', e);
      return null;
    }
    if (!event) return null;   // duplicate sourceKey, already paid out

    await this._advanceStreak(profileId, show);

    if (toast && show) EventBus.emit('ui:toast', { icon: '⚡', text: `+${points} XP - ${toast}` });
    return event;
  }

  /**
   * Real activity happened, so the streak may advance. Only award and
   * activity paths call this - a render path must never mutate it (P4.4).
   * Q-94: the count is DERIVED from local-date activity days (practice/
   * derive.js, with tea flasks), and the meta row is only its cache, so
   * this runs for any practice or test, whatever it scored or paid.
   */
  async _advanceStreak(profileId, show = this.visible()) {
    if (!profileId) return null;
    try {
      const before = await ProgressStore.readStreak(profileId);
      const after = await this._refreshStreak(profileId);
      if (after.streak !== before.streak && after.streak > 1 &&
          (after.streak === 7 || after.streak === 30 || after.streak % 50 === 0)) {
        if (show) {
          EventBus.emit('ui:toast', { icon: '🔥', text: `${after.streak} day streak` });
          emitCue(CUES.STREAK_MILESTONE, { days: after.streak });
        }
        EventBus.emit('streak:milestone', { profileId, streak: after.streak });
      }
      return after;
    } catch { return null; /* streak is decorative; never let it break an award */ }
  }

  /**
   * The streak from the records (local days, tea flasks), written to the
   * meta cache that readStreak() and the older views read. Returns
   * { streak, lastActive, keepUntil, ... } like touchStreak() did.
   */
  async _refreshStreak(profileId) {
    const info = await this.streakInfo(profileId);
    const value = { streak: info.current, lastActive: info.lastActive, keepUntil: info.keepUntil };
    const prev = (await ProgressStore.get('meta', `streak_${profileId}`).catch(() => null))?.value;
    if (!prev || prev.streak !== value.streak || prev.lastActive !== value.lastActive || prev.keepUntil !== value.keepUntil) {
      await ProgressStore.put('meta', { key: `streak_${profileId}`, value });
      EventBus.emit('streak:changed', { profileId, ...value });
    }
    return value;
  }

  /** Rebuild the streak cache after rows arrived from elsewhere (sync merge, Q-104). */
  refreshStreak(profileId) {
    return this._refreshStreak(profileId);
  }

  /** Derived streak for a profile (read only): practice/derive.js streak(). */
  async streakInfo(profileId) {
    const [{ loadRecords }, D] = await Promise.all([import('./practice/records.js'), import('./practice/derive.js')]);
    const rec = await loadRecords(profileId);
    return D.streak(rec, D.localDay(new Date()));
  }

  /**
   * A finished practice run (Q-94). Paid once per plan whichever device or
   * run finishes it first; returns the xpEvent, or null when already paid.
   */
  async awardPractice(profileId, points, planId) {
    const event = await this._award(profileId, points, 'practice-run', `practice:${profileId}:${planId}`, null);
    // Practising keeps the day chain whatever it paid: 0 points, or a
    // second walk the same day (the award is once per plan).
    if (!event) await this._advanceStreak(profileId);
    return event;
  }

  _onLessonComplete(payload) {
    const id = payload?.lessonId;
    if (!id) return;
    // A first-screen example (showcase try lesson) is not a lesson finished.
    if (String(id).includes('coauthor-showcase/')) return;
    return this._award(this._profile(payload), AWARD.LESSON, 'lesson',
      `lesson:${id}`, 'lesson finished');
  }

  _onQuestionGraded(payload) {
    if (!payload?.correct) return;          // wrong answers cost nothing, and earn nothing
    const qid = payload.questionId;
    if (!qid) return;                        // no stable id -> cannot dedupe -> do not pay
    return this._award(this._profile(payload), AWARD.QUESTION, 'question',
      `q:${payload.lessonId || ''}:${qid}`, null);
  }

  _onTestComplete(payload) {
    const { attemptId, totalScore } = payload || {};
    if (!attemptId) return;
    // A test or practice that scored 0 pays nothing but still counts as a
    // day of practice for the streak (its questionAttempts rows are written).
    if (!totalScore) return this._advanceStreak(this._profile(payload));
    // totalScore sums per-question `score` (partial-credit types like
    // match-categorize@1/statement-judgment@1 report a fraction, e.g. 0.5),
    // so this product is a fraction too - round it, or XP shows up as
    // "5.6666666666 XP" (awardXP() also rounds defensively, but the intent
    // is decided here).
    const points = Math.round(totalScore * AWARD.TEST_PER_CORRECT);
    if (!points) return this._advanceStreak(this._profile(payload));
    return this._award(this._profile(payload), points,
      'test', `test:${attemptId}`,
      payload.kind === 'check' ? 'check done' : 'test submitted');
  }

  _onMinigameSolved(payload) {
    const src = payload?.src;
    if (!src) return;
    // `src` is bundle-relative (an author-written scene path) — not unique
    // across course bundles on its own, same reasoning as _onQuestionGraded's
    // `lessonId` scoping below. See mini-game/v1/index.js's emit site.
    return this._award(this._profile(payload), payload.xp || AWARD.MINIGAME,
      'minigame', `game:${payload.bundleId || ''}:${src}`, 'challenge solved');
  }
}

export const GamificationService = new GamificationServiceImpl();
