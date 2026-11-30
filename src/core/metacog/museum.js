/**
 * museum.js - the Museum of Retired Theories (Q-135c S4; fun spec mechanic 2). Pure.
 *
 * A wrong pick of a misconception-tagged option puts that theory ON TRIAL
 * ("held"). It is RETIRED (the learner earns its card) only by a later RIGHT
 * re-ask of the same questionKey at least REASK_DAYS[0] (2) days after it was
 * first held there; a right answer the same day earns nothing. The re-ask runs
 * through practice (theoryKeys lifts due keys to high priority, like the
 * surprise jar), and thinkingLog.logPracticeReask writes the retired row.
 * Once retired, a card stays earned.
 *
 * Events (kind 'theory'), data:
 *   { phase: 'held', misconception, questionKey, questionId?, via: 'mcq'|'poe' }
 *   { phase: 'retired', misconception, questionKey, questionId?, via: 'practice' }
 * Any other calibration row whose data has a `misconception` string (mcq,
 * confidence, probe, poe, fork) also counts as held; without a questionKey it
 * can never fall due, so it stays on trial.
 *
 * Card data: the bundle's optional misconceptions.json (core/MuseumService.js),
 * same shape as the kit's docs/misconceptions-*.json:
 *   { ids: [{ id, en, card?: { title, killedBy, who? } }] }
 * Scientists' shelf = entries whose card has `who`, always shown.
 */
import { REASK_DAYS } from './surprise.js';
import { record } from './misconceptions.js';

const DAY = 86400e3;
const ms = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? t : null; };
const str = (v) => (typeof v === 'string' && v ? v : null);
const txt = (v) => (v == null ? '' : typeof v === 'string' ? v : (v.en ?? ''));

/** The `theory` held row's data for a wrong tagged pick, or null (no tag). */
export function heldEvent({ misconception, questionKey, questionId, via } = {}) {
  const m = str(misconception);
  if (!m) return null;
  const d = { phase: 'held', misconception: m, questionKey: str(questionKey), via: via === 'poe' ? 'poe' : 'mcq' };
  if (questionId != null) d.questionId = questionId;
  return d;
}

/** Calibration rows of one bundle (by bundleId, or by a `bundle::ref` questionKey). */
export function bundleEvents(events, bundleId) {
  if (!bundleId) return [];
  const pre = `${bundleId}::`;
  return (events || []).filter((e) => e && (e.bundleId === bundleId
    || (typeof e.data?.questionKey === 'string' && e.data.questionKey.startsWith(pre))));
}

/**
 * Theory states from events. A view over the misconception record
 * (misconceptions.js, P-086): each record entry with museum data carries it,
 * computed by the Q-135c rule above, in first-held order (output unchanged).
 * @returns {Array<{ misconception, keys: Object<string,string>, questionId, heldAt, via,
 *   state: 'held'|'due'|'retired', retiredAt?, retiredKey? }>}
 *   keys: questionKey -> ISO time first held there.
 */
export function theories(events, now = new Date()) {
  return [...record(events, now).values()].filter((r) => r.museum).map((r) => r.museum);
}

/** questionKeys of due (on trial, re-ask ready) theories: lift to high priority in practice. */
export function theoryKeys(events, now = new Date()) {
  const n = now.getTime();
  const out = new Set();
  for (const t of theories(events, now)) {
    if (t.state !== 'due') continue;
    for (const [k, at] of Object.entries(t.keys)) if ((ms(at) ?? Infinity) + REASK_DAYS[0] * DAY <= n) out.add(k);
  }
  return out;
}

/** The `theory` retired rows (data) a practice answer earns: [] unless right on a due key. */
export function retiredEvents(events, questionKey, correct, now = new Date()) {
  if (!correct || !str(questionKey)) return [];
  const n = now.getTime();
  return theories(events, now).filter((t) => t.state === 'due' && t.keys[questionKey]
    && (ms(t.keys[questionKey]) ?? Infinity) + REASK_DAYS[0] * DAY <= n)
    .map((t) => {
      const d = { phase: 'retired', misconception: t.misconception, questionKey, via: 'practice' };
      if (t.questionId != null) d.questionId = t.questionId;
      return d;
    });
}

/** The first retired row a practice answer earns, or null. */
export const retiredEvent = (events, questionKey, correct, now = new Date()) =>
  retiredEvents(events, questionKey, correct, now)[0] || null;

const titleCase = (id) => String(id).replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/** misconceptions.json -> Map id -> { id, en, title, killedBy?, who? }. */
export function catalogOf(raw) {
  const out = new Map();
  for (const e of (raw && Array.isArray(raw.ids) ? raw.ids : [])) {
    const id = str(e && e.id);
    if (!id || out.has(id)) continue;
    const c = e.card && typeof e.card === 'object' ? e.card : {};
    const en = txt(e.en);
    const entry = { id, en, title: txt(c.title) || en || titleCase(id) };
    const k = txt(c.killedBy); if (k) entry.killedBy = k;
    const w = txt(c.who); if (w) entry.who = w;
    out.set(id, entry);
  }
  return out;
}

/**
 * The shelf data.
 * @param events calibration rows of ONE bundle (see bundleEvents)
 * @param cards  catalogOf(...) Map, or the raw misconceptions.json
 * @param opts.seenAt ISO time of the last museum visit; a card retired after it is `fresh`
 *                    (null = never visited: every retired card is fresh)
 * @returns {{ shelves: { learner: Array, scientists: Array }, held: number, due: number, retired: number }}
 */
export function museum(events, cards, now = new Date(), { seenAt = null } = {}) {
  const cat = cards instanceof Map ? cards : catalogOf(cards);
  const list = theories(events, now);
  const learner = list.filter((t) => t.state === 'retired')
    .sort((a, b) => (a.retiredAt < b.retiredAt ? 1 : a.retiredAt > b.retiredAt ? -1 : 0))
    .map((t) => {
      const c = cat.get(t.misconception);
      const e = { id: t.misconception, title: c ? c.title : titleCase(t.misconception), en: c ? c.en : '', heldAt: t.heldAt, retiredAt: t.retiredAt };
      if (c && c.killedBy) e.killedBy = c.killedBy;
      e.fresh = seenAt == null || t.retiredAt > seenAt;
      return e;
    });
  const scientists = [...cat.values()].filter((c) => c.who).map((c) => {
    const e = { id: c.id, title: c.title, who: c.who };
    if (c.killedBy) e.killedBy = c.killedBy;
    return e;
  });
  const onTrial = list.filter((t) => t.state !== 'retired');
  return {
    shelves: { learner, scientists },
    held: onTrial.length,
    due: onTrial.filter((t) => t.state === 'due').length,
    retired: learner.length,
  };
}

/** Does a course page show the museum card? Only with card data and something to show. */
export const showMuseum = (m) => !!m && (m.held + m.retired > 0 || m.shelves.scientists.length > 0);
