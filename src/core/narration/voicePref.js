/**
 * The learner's narrator voice (Q-43): one choice per device, kept next to
 * the other narration preferences in localStorage (coauthor:narrate:<profile>
 * holds narrated or text). No IndexedDB. A course that does not offer the
 * stored voice plays its own default (narrationModel.pickVoice), and the
 * stored choice stays for the next course that does.
 *
 * Shared by LessonSession (reads it when a lesson opens, writes it when the
 * learner switches) and OfflinePrefetcher (warms only that voice's clips).
 */
export const VOICE_PREF_KEY = 'coauthor:narrate-voice';

/** The stored voice id, or null (none stored, or storage blocked). */
export function getVoicePref() {
  try { return localStorage.getItem(VOICE_PREF_KEY) || null; } catch { return null; }
}

/** Stores the learner's voice id; storage blocked is not an error. */
export function setVoicePref(id) {
  try { if (id) localStorage.setItem(VOICE_PREF_KEY, String(id)); } catch { /* non-fatal */ }
}

/** Narrated or text, per profile (LessonSession owns the toggle). */
export function narrateKey(profileId) {
  return `coauthor:narrate:${profileId || 'default'}`;
}

/**
 * Narrated or text for one course (Q-90), kept only for a course whose
 * manifest sets `narration.preferredMode`: the learner's last choice there,
 * beside the profile-wide key. Other courses never write or read it.
 */
export function courseNarrateKey(profileId, bundleId) {
  return `${narrateKey(profileId)}:${bundleId}`;
}

/** '1' / '0' when this profile chose a mode in this course, else null. */
export function getCourseNarrateChoice(profileId, bundleId) {
  if (!bundleId) return null;
  try {
    const v = localStorage.getItem(courseNarrateKey(profileId, bundleId));
    return v === '1' || v === '0' ? v : null;
  } catch { return null; }
}

/**
 * True when this profile narrates (Q-35: only then are clips prefetched):
 * the course's own stored choice when there is one (Q-90), else the
 * profile-wide preference.
 */
export function getNarratePref(profileId, bundleId = null) {
  const own = getCourseNarrateChoice(profileId, bundleId);
  if (own) return own === '1';
  try { return localStorage.getItem(narrateKey(profileId)) === '1'; } catch { return false; }
}

/**
 * Presenter mode (Q-90, a lecturer presenting a narrated lesson): on or off
 * per profile, and the caption-off switch that goes with it. Mute is per tab
 * (sessionStorage): a lecturer mutes for one class, not for good.
 */
export function presenterKey(profileId) {
  return `coauthor:narr-presenter:${profileId || 'default'}`;
}
export function captionsOffKey(profileId) {
  return `coauthor:narr-nocap:${profileId || 'default'}`;
}
export const MUTED_KEY = 'coauthor:narr-muted';

/** '1' in localStorage (or sessionStorage) under key; storage blocked = false. */
export function getFlag(key, store = 'local') {
  try { return (store === 'session' ? sessionStorage : localStorage).getItem(key) === '1'; } catch { return false; }
}
export function setFlag(key, on, store = 'local') {
  try { (store === 'session' ? sessionStorage : localStorage).setItem(key, on ? '1' : '0'); } catch { /* non-fatal */ }
}

/**
 * Focus mode (Q-105, owner D39): read any lesson one phrase at a time, no
 * audio. Opt-in, on or off per profile; its pace (FOCUS_RATES) per profile;
 * and a one-time offer on a phone held upright, shown once per profile.
 * localStorage only (no IndexedDB change).
 */
export function focusKey(profileId) {
  return `coauthor:focus:${profileId || 'default'}`;
}
export function focusRateKey(profileId) {
  return `coauthor:focus-rate:${profileId || 'default'}`;
}
export function focusOfferKey(profileId) {
  return `coauthor:focus-offered:${profileId || 'default'}`;
}
export function getFocusPref(profileId) { return getFlag(focusKey(profileId)); }
export function setFocusPref(profileId, on) { setFlag(focusKey(profileId), on); }
/** The stored pace (one of `rates`), else 1. */
export function getFocusRate(profileId, rates = [1]) {
  let v = NaN;
  try { v = parseFloat(localStorage.getItem(focusRateKey(profileId))); } catch { /* storage blocked */ }
  return rates.includes(v) ? v : 1;
}
export function setFocusRate(profileId, r) {
  try { localStorage.setItem(focusRateKey(profileId), String(r)); } catch { /* non-fatal */ }
}
/**
 * Offer Focus now? Only on a phone held upright (`phonePortrait`), only to
 * a learner who has not got it on, and only once per profile.
 */
export function shouldOfferFocus(profileId, { phonePortrait = false } = {}) {
  if (!phonePortrait || getFocusPref(profileId)) return false;
  try { return localStorage.getItem(focusOfferKey(profileId)) == null; } catch { return false; }
}
export function markFocusOffered(profileId) {
  try { localStorage.setItem(focusOfferKey(profileId), '1'); } catch { /* non-fatal */ }
}
