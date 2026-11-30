/**
 * thinkingLog.js - the two host-side writes the S4 components need (Q-135a).
 * Components never write; the plugin/engine host calls these.
 *   logStake(profileId, level, correct, ids, ctx)  a stake tap on a graded answer;
 *       also drops a surprise card on a confident miss (surprise.js) and, once
 *       that row is written, emits EventBus 'thinking:surprise-found'
 *       { cardId, questionKey, stake, bundleId, lessonId }.
 *   logPracticeReask(profileId, questionKey, correct)  a first-try practice
 *       answer; cracks or keeps a due surprise card, and retires a due held
 *       theory on that key when right (museum.js; theory phase 'retired').
 *       A key the misconception record knows also gets a `reask` row
 *       (misconceptions.js, P-086), right or wrong.
 * Both never throw into the caller.
 * ctx.record (optional): (kind, fields) => Promise<row|null>, a host's own
 * writer (a lesson's ctx.logCalibration: adds bundle/lesson ids and stays
 * silent in a preview). Without it rows go straight to Calibration.record.
 */
import { Calibration } from './calibration.js';
import { stakeData } from './stakes.js';
import { jar, foundEvent, reaskEvent } from './surprise.js';
import { retiredEvents } from './museum.js';
import { record } from './misconceptions.js';
import { EventBus } from '../EventBus.js';

export async function logStake(profileId, level, correct, ids = {}, ctx = {}) {
  try {
    const data = stakeData(level, correct, ids);
    const base = { bundleId: ctx.bundleId, lessonId: ctx.lessonId, subject: ctx.subject, chapterId: ctx.chapterId, ref: ids.questionId || ids.blockId };
    const rec = typeof ctx.record === 'function' ? ctx.record : (k, f) => Calibration.record(profileId, k, f);
    const row = await rec('confidence', { ...base, data });
    const key = ids.questionKey;
    if (row && key && data.correct === false && data.confidence >= 2) {
      const events = await Calibration.list(profileId, { kind: 'surprise' });
      const f = foundEvent({ data }, key, jar(events));
      // A full jar (JAR_MAX open) or an already-open card gives f = null: no row, no event.
      const srow = f ? await rec('surprise', { ...base, data: f }) : null;
      if (srow) {
        // C2: hosts (lesson drop, practice/check end screens) count or show the card.
        // cardId = `${questionKey}@${foundAt ms}` (surprise.js foundEvent).
        EventBus.emit('thinking:surprise-found', { cardId: f.cardId, questionKey: key, stake: f.stake, bundleId: ctx.bundleId ?? null, lessonId: ctx.lessonId ?? null });
      }
      return { row, surprise: f };
    }
    return { row, surprise: null };
  } catch (e) { console.warn('[thinkingLog] logStake', e); return { row: null, surprise: null }; }
}

export async function logPracticeReask(profileId, questionKey, correct) {
  let d = null;
  try {
    const events = await Calibration.list(profileId, { kind: 'surprise' });
    d = reaskEvent(events, questionKey, correct);
    if (d) await Calibration.record(profileId, 'surprise', { data: d });
  } catch (e) { console.warn('[thinkingLog] reask', e); }
  if (questionKey) {
    try {
      const all = await Calibration.list(profileId);
      const bundleId = String(questionKey).split('::')[0] || undefined;
      if (correct) {
        for (const t of retiredEvents(all, questionKey, true)) {
          await Calibration.record(profileId, 'theory', { bundleId, ref: t.questionId ?? undefined, data: t });
        }
      }
      if ([...record(all).values()].some((r) => r.testKeys.includes(questionKey))) {
        await Calibration.record(profileId, 'reask', { bundleId, data: { questionKey, correct: !!correct } });
      }
    } catch (e) { console.warn('[thinkingLog] theory', e); }
  }
  return d;
}
