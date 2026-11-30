/**
 * The kinds of meta row that travel in sync (P-056). Pure.
 *
 * In a snapshot they look like stores, so the key, join, digest and remap
 * code treats them like any other; on the device they are meta rows, so
 * there is no schema change. A device on an older app drops these names
 * (they are not in its SYNC_STORES).
 *
 *   parentSettings   meta parent_settings_<pid>; row { profileId, goalMins,
 *                    eyeRest, practice, updatedAt: { field: ms } }
 *   deletedAttempts  meta deleted_attempt:<pid>:<attemptId>; row { profileId,
 *                    attemptId, testId, completedAt, deletedAt }: a finished
 *                    attempt that a retake removed. Kept.
 *
 *   answersBefore    meta answers_before_<pid>; value 'YYYY-MM-DD' (no
 *                    profileId field: the pid comes from the key); row
 *                    { profileId, before }: the answer-history watermark
 *                    (P-143, practice/history.js). Join: the max day.
 *
 * The tombstone is not a testAttempts row on purpose: an older app would
 * take one without completedAt for an attempt in progress and resume it.
 */
import { cleanSettings, parentSettingsKey } from '../parentSettings.js';
import { watermarkKey } from '../practice/history.js';
import { localDay, addDays } from '../practice/derive.js';
import { LIMIT_DAYS } from '../practice/compact.js';

export const META_STORES = ['parentSettings', 'deletedAttempts', 'answersBefore'];
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const GONE_PREFIX = 'deleted_attempt:';
const str = (v) => typeof v === 'string' && v.length > 0 && v.length <= 512;

/**
 * Clock guard (P-143 D14a). A local watermark is at most month start of
 * (today - 90), so a real one is never later than today - 60. An incoming
 * watermark, summary.before or answerDays.day later than that came from a
 * clock set ahead (or a tampered file): max-join would spread it to every
 * device and hide every newer answer. Such values are rejected as input.
 * `now` is passed by tests; default the local clock.
 */
export const latestBound = (now = Date.now()) => addDays(localDay(now), -LIMIT_DAYS);
/** A 'YYYY-MM-DD' day no later than latestBound(now). */
export const okBound = (v, now = Date.now()) => typeof v === 'string' && DAY_RE.test(v) && v <= latestBound(now);

export function cleanMetaRow(store, row, now = Date.now()) {
  if (!row || !str(row.profileId)) return null;
  if (store === 'parentSettings') {
    const value = cleanSettings(row);
    return value && { profileId: row.profileId, ...value };
  }
  if (store === 'answersBefore') return okBound(row.before, now) ? { profileId: row.profileId, before: row.before } : null;
  if (!str(row.attemptId) || !str(row.testId) || !(Number.isFinite(row.deletedAt) && row.deletedAt > 0)) return null;
  const out = { profileId: row.profileId, attemptId: row.attemptId, testId: row.testId, deletedAt: row.deletedAt };
  if (Number.isFinite(row.completedAt)) out.completedAt = row.completedAt;
  return out;
}

/** { parentSettings, deletedAttempts, answersBefore } of these children, from all meta rows. */
export function metaToRows(metaRows, profileIds, now = Date.now()) {
  const byKey = new Map(profileIds.map((pid) => [parentSettingsKey(pid), pid]));
  const byMark = new Map(profileIds.map((pid) => [watermarkKey(pid), pid]));
  const mine = new Set(profileIds);
  const out = { parentSettings: [], deletedAttempts: [], answersBefore: [] };
  for (const m of metaRows) {
    if (typeof m?.key !== 'string' || !m.value) continue;
    if (byMark.has(m.key)) {
      const row = cleanMetaRow('answersBefore', { profileId: byMark.get(m.key), before: m.value }, now);
      if (row) out.answersBefore.push(row);
    } else if (byKey.has(m.key)) {
      const row = cleanMetaRow('parentSettings', { ...m.value, profileId: byKey.get(m.key) });
      if (row) out.parentSettings.push(row);
    } else if (m.key.startsWith(GONE_PREFIX) && mine.has(m.value.profileId)) {
      const row = cleanMetaRow('deletedAttempts', m.value);
      if (row) out.deletedAttempts.push(row);
    }
  }
  return out;
}

/** The meta row to put for a merged row. `existing` keeps fields that do not travel. */
export function rowToMeta(store, row, existing = null) {
  if (store === 'deletedAttempts') return { key: `${GONE_PREFIX}${row.profileId}:${row.attemptId}`, value: row };
  if (store === 'answersBefore') return { key: watermarkKey(row.profileId), value: row.before };
  const { profileId, ...value } = row;
  return { key: parentSettingsKey(profileId), value: { ...existing, ...value } };
}

/** The meta row TestEngine writes when a retake deletes `attempt`. */
export function attemptTombstone(attempt, now) {
  const { profileId, attemptId, testId, completedAt } = attempt;
  return rowToMeta('deletedAttempts', { profileId, attemptId, testId, completedAt, deletedAt: now });
}
