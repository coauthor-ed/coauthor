/**
 * The per-child settings a parent sets (meta `parent_settings_<profileId>`):
 * study goal, eye rest, daily practice. Pure: storage and sync pass rows in.
 *
 * `updatedAt` (P-056, additive) holds the time each field was last changed,
 * { field: epoch ms }, so two devices merge per field, newest wins. A value
 * saved before that has no time: it loses to a timed one, and between two
 * untimed ones the non-default wins, because saving one field always wrote
 * the defaults of the others.
 */
import { canonical } from './practice/derive.js';

export const PARENT_SETTINGS_DEFAULTS = Object.freeze({ goalMins: 45, eyeRest: true, practice: true });
export const parentSettingsKey = (profileId) => `parent_settings_${profileId}`;

const VALID = {
  goalMins: (v) => Number.isInteger(v) && v > 0 && v <= 1440,
  eyeRest: (v) => typeof v === 'boolean',
  practice: (v) => typeof v === 'boolean',
};
const FIELDS = Object.keys(VALID);
const okTime = (t) => Number.isFinite(t) && t >= 0;

/** The part of a stored or received value that travels, or null. */
export function cleanSettings(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out = {}, at = {};
  for (const f of FIELDS) {
    if (!VALID[f](value[f])) continue;
    out[f] = value[f];
    if (okTime(value.updatedAt?.[f])) at[f] = value.updatedAt[f];
  }
  if (!Object.keys(out).length) return null;
  if (Object.keys(at).length) out.updatedAt = at;
  return out;
}

/** Newest wins per field: commutative, associative, idempotent. */
export function joinSettings(a = {}, b = {}) {
  const out = {}, at = {};
  for (const f of FIELDS) {
    const options = [a, b].filter((r) => r[f] !== undefined).map((r) => ({
      v: r[f],
      t: okTime(r.updatedAt?.[f]) ? r.updatedAt[f] : -1,
      own: r[f] === PARENT_SETTINGS_DEFAULTS[f] ? 0 : 1,
    }));
    if (!options.length) continue;
    options.sort((x, y) => (y.t - x.t) || (y.own - x.own) || (canonical(x.v) < canonical(y.v) ? 1 : canonical(x.v) > canonical(y.v) ? -1 : 0));
    out[f] = options[0].v;
    if (options[0].t >= 0) at[f] = options[0].t;
  }
  if (Object.keys(at).length) out.updatedAt = at;
  return out;
}

/**
 * The value to store when the parent saves `patch`. Only a field that
 * differs from what they were shown changes and gets a time: the rest may
 * have been changed by a sync while the dialog was open, so `stored` wins.
 */
export function editSettings(stored, shown, patch, now) {
  const out = { ...PARENT_SETTINGS_DEFAULTS, ...stored };
  const at = { ...stored?.updatedAt };
  for (const [f, v] of Object.entries(patch)) {
    if (shown?.[f] === v) continue;
    out[f] = v;
    // Never older than the value it replaces, whatever this device's clock says.
    at[f] = Math.max(now, okTime(at[f]) ? at[f] + 1 : 0);
  }
  if (Object.keys(at).length) out.updatedAt = at;
  return out;
}
