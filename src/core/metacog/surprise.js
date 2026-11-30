/**
 * surprise.js - the surprise jar (Q-135a S4; fun spec mechanic 3). Pure.
 * A confident miss (stone/boulder, wrong) drops a sealed card. A card cracks
 * only on a RIGHT re-ask at least 2 days (first ask) or 7 days (second ask)
 * after it was found; found cards are worth nothing. Re-asks run through
 * practice (plan.js `surpriseKeys`), on the dashboard, never mid-lesson.
 *
 * Events (kind 'surprise'), data:
 *   { phase: 'found', cardId, questionKey, stake, ref? }
 *   { phase: 'reask', cardId, questionKey, correct }
 * cardId = `${questionKey}@${foundAt ms}`; one open card per questionKey.
 */
export const REASK_DAYS = [2, 7];
export const JAR_MAX = 12;
const DAY = 86400e3;
const ms = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? t : null; };

/** The 'found' event to record for a graded stake, or null when it is not a surprise / is already open. */
export function foundEvent(stakeEvt, questionKey, jar, now = new Date()) {
  const d = stakeEvt && stakeEvt.data;
  if (!d || d.correct !== false || Number(d.confidence) < 2 || !questionKey) return null;
  if (jar && jar.cards.some((c) => c.questionKey === questionKey && c.state !== 'cracked')) return null;
  if (jar && jar.cards.filter((c) => c.state !== 'cracked').length >= JAR_MAX) return null;
  return { phase: 'found', cardId: `${questionKey}@${now.getTime()}`, questionKey, stake: d.stake || (d.confidence === 3 ? 'boulder' : 'stone') };
}

/**
 * Card states from events. state: 'sealed' (not yet due) | 'due' (a re-ask is
 * ready) | 'cracked' | 'kept' (both re-asks missed; stays in the jar, no more asks).
 * @returns {{ cards: Array, due: Array, cracked: number, sealed: number }}
 */
export function jar(events, now = new Date()) {
  const cards = new Map();
  const rows = (events || []).filter((e) => e && e.kind === 'surprise' && e.data && e.data.cardId)
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  for (const e of rows) {
    const d = e.data;
    if (d.phase === 'found' && !cards.has(d.cardId)) {
      cards.set(d.cardId, { cardId: d.cardId, questionKey: d.questionKey, stake: d.stake, foundAt: e.at, reasks: [], state: 'sealed' });
    } else if (d.phase === 'reask' && cards.has(d.cardId)) {
      cards.get(d.cardId).reasks.push({ at: e.at, correct: !!d.correct });
    }
  }
  const t = now.getTime();
  for (const c of cards.values()) {
    const f = ms(c.foundAt) ?? 0;
    const asks = c.reasks.filter((r) => (ms(r.at) ?? 0) >= f + REASK_DAYS[0] * DAY);   // too-early asks do not count
    if (asks.some((r) => r.correct)) { c.state = 'cracked'; continue; }
    const asked = Math.min(asks.length, REASK_DAYS.length);
    if (asked >= REASK_DAYS.length) { c.state = 'kept'; continue; }
    c.nextDay = REASK_DAYS[asked];
    c.state = t >= f + c.nextDay * DAY ? 'due' : 'sealed';
  }
  const list = [...cards.values()];
  return {
    cards: list,
    due: list.filter((c) => c.state === 'due'),
    cracked: list.filter((c) => c.state === 'cracked').length,
    sealed: list.filter((c) => c.state === 'sealed' || c.state === 'due').length,
  };
}

/** questionKeys to lift to high priority in the next practice plan. */
export const surpriseKeys = (events, now = new Date()) => new Set(jar(events, now).due.map((c) => c.questionKey));

/** The 'reask' event for a practice answer, or null when the key has no due card. */
export function reaskEvent(events, questionKey, correct, now = new Date()) {
  const c = jar(events, now).due.find((x) => x.questionKey === questionKey);
  return c ? { phase: 'reask', cardId: c.cardId, questionKey, correct: !!correct } : null;
}

/** Whole days until a sealed card's next re-ask (min 1), or null. */
export function daysLeft(card, now = new Date()) {
  const f = Date.parse(card.foundAt);
  if (!Number.isFinite(f) || !card.nextDay) return null;
  return Math.max(1, Math.ceil((f + card.nextDay * DAY - now.getTime()) / DAY));
}

/* ---- C2 surfaces: counts for the end screens and the parent line (pure) ---- */

/** When a cracked card cracked (the first right re-ask that counts), as ms, else null. */
export function crackedAt(card) {
  if (!card || card.state !== 'cracked') return null;
  const f = ms(card.foundAt) ?? 0;
  const hit = (card.reasks || []).map((r) => ({ t: ms(r.at), ok: r.correct }))
    .filter((r) => r.ok && r.t != null && r.t >= f + REASK_DAYS[0] * DAY)
    .sort((a, b) => a.t - b.t)[0];
  return hit ? hit.t : null;
}

/**
 * The parent's weekly line: cards found and cracked in the last `days` days
 * (default 7, the same window as "The last 7 days"). Counts only.
 * @returns {{ found: number, cracked: number, any: boolean }} any: the child has a jar at all.
 */
export function weekCounts(events, now = new Date(), days = 7) {
  const { cards } = jar(events, now);
  const since = now.getTime() - days * DAY;
  return {
    found: cards.filter((c) => (ms(c.foundAt) ?? -Infinity) >= since).length,
    cracked: cards.filter((c) => (crackedAt(c) ?? -Infinity) >= since).length,
    any: cards.length > 0,
  };
}

/**
 * What one practice run did to the jar, for its end screen: the cards found
 * in it (the 'thinking:surprise-found' events the run counted, `foundIds`,
 * plus any 'found' row written since `since`, so a reload loses nothing) and
 * the cards it cracked (a counting right re-ask at or after `since`), and
 * the cards it asked again but did not crack (`retried`: sealed for the
 * second try, or now 'kept').
 * @returns {{ found: Array, cracked: Array, retried: Array }} jar() cards.
 */
export function runNews(events, { since = 0, foundIds = [] } = {}, now = new Date()) {
  const { cards } = jar(events, now);
  const ids = new Set(foundIds || []);
  const t0 = Number(since) || 0;
  return {
    found: cards.filter((c) => ids.has(c.cardId) || (t0 && (ms(c.foundAt) ?? -Infinity) >= t0)),
    cracked: t0 ? cards.filter((c) => (crackedAt(c) ?? -Infinity) >= t0) : [],
    retried: t0 ? cards.filter((c) => c.state !== 'cracked' && c.reasks.some((r) => (ms(r.at) ?? -Infinity) >= t0)) : [],
  };
}
