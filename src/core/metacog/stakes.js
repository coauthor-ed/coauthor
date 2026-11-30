/**
 * stakes.js - the stake-chip model (Q-135a S4; fun spec mechanic 3). Pure.
 * Confidence is a physical stake: pebble (a guess), stone (think so),
 * boulder (sure). Plain look shows 1/2/3 pins. The chip UI is
 * src/core/components/thinking/StakeChip.js; this file is what it means.
 * Q-135b and Q-135c reuse it unchanged.
 *
 * Event written by the host (never by the chip): Calibration.record(profileId,
 * 'confidence', { subject, ref, data: stakeData(level, correct, ids) }).
 */
export const STAKES = [
  { level: 1, id: 'pebble', pins: 1, p: 0.4 },
  { level: 2, id: 'stone', pins: 2, p: 0.7 },
  { level: 3, id: 'boulder', pins: 3, p: 0.95 },
];

export const stakeOf = (level) => STAKES.find((s) => s.level === Number(level)) || null;

/** The `data` object of a 'confidence' event. correct may be null before grading. */
export function stakeData(level, correct, ids = {}) {
  const s = stakeOf(level);
  if (!s) throw new Error('stakes: level must be 1, 2 or 3');
  const d = { confidence: s.level, stake: s.id };
  if (typeof correct === 'boolean') d.correct = correct;
  for (const k of ['questionId', 'questionKey', 'blockId', 'lessonRef', 'columnId']) if (ids[k] != null) d[k] = ids[k];
  return d;
}

/** A confident miss: stone or boulder, answered wrong. */
export const isConfidentMiss = (d) => !!d && d.correct === false && Number(d.confidence) >= 2;

/** Graded stakes (those with a correct flag), oldest first, from calibrationEvents rows. */
export function gradedStakes(events) {
  return (events || [])
    .filter((e) => e && (e.kind === 'confidence' || e.kind === 'mcq') && e.data && stakeOf(e.data.confidence) && typeof e.data.correct === 'boolean')
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/* ---- "How sure?" on by default in practice and the check (C2 spec 3.2.1-2) ---- */

// Does a JSON-schema-ish object declare a `confidence` property? Looks in
// properties and in allOf/anyOf/oneOf branches; never throws.
function declaresConfidence(schema, depth = 0) {
  if (!schema || typeof schema !== 'object' || depth > 4) return false;
  const p = schema.properties;
  if (p && typeof p === 'object' && Object.prototype.hasOwnProperty.call(p, 'confidence')) return true;
  for (const k of ['allOf', 'anyOf', 'oneOf']) {
    if (Array.isArray(schema[k]) && schema[k].some((s) => declaresConfidence(s, depth + 1))) return true;
  }
  return false;
}

/** True when a plugin class's static schema declares a `confidence` property. */
export function supportsStake(PluginClass) {
  try { return declaresConfidence(PluginClass && PluginClass.schema); } catch { return false; }
}

/**
 * The question data to mount in practice / the check: a shallow copy with
 * `confidence: true` when the plugin supports the stake chip, else `data`
 * unchanged. `type` is accepted for call-site symmetry (and future use).
 */
export function withStake(type, data, PluginClass) {
  if (!data || typeof data !== 'object' || !supportsStake(PluginClass)) return data;
  return { ...data, confidence: true };
}

/**
 * The stake part of a practice / check mount ctx. `record(profileId, kind, fields)`
 * is the writer (Calibration.record). Empty (no logCalibration) in a preview,
 * without a profile, or on a second-chance try (tryNo > 1): the plugins stake
 * only when ctx.logCalibration is present, so a second chance never stakes.
 */
export function stakeCtx({ profileId, bundleId, chapterId, tryNo = 1, preview = false } = {}, record) {
  if (preview || !profileId || Number(tryNo) > 1 || typeof record !== 'function') return {};
  return {
    // A plugin's undefined field (logStake passes chapterId: ctx.chapterId) never wipes the host's.
    logCalibration: (kind, fields = {}) => record(profileId, kind, {
      bundleId: bundleId ?? null, chapterId: chapterId ?? null,
      ...Object.fromEntries(Object.entries(fields || {}).filter(([, v]) => v !== undefined)),
    }),
  };
}
