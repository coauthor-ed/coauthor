/**
 * Leitner scheduling from questionAttempts rows. Pure; no I/O.
 * Boxes 1-5, review intervals 1, 2, 4, 8, 16 days. A question starts in
 * box 1; a correct answer moves it up one box (max 5), a wrong one resets
 * it to box 1. The next review is due `INTERVALS[box-1]` days after the
 * last attempt, counted in LOCAL calendar days.
 */

export const INTERVALS = [1, 2, 4, 8, 16];

const pad = (n) => String(n).padStart(2, '0');

/** Local date string YYYY-MM-DD from a Date (device local time, not UTC). */
export function localDateString(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function dayNumber(dateLocal) {
  const [y, m, d] = String(dateLocal).split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

/** dateLocal + n calendar days. */
export function addDays(dateLocal, n) {
  const [y, m, d] = dateLocal.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Whole days from a to b (b - a). */
export function daysBetween(a, b) {
  return dayNumber(b) - dayNumber(a);
}

function attemptDate(row) {
  const t = new Date(row.at);
  return Number.isNaN(t.getTime()) ? null : localDateString(t);
}

/**
 * Box state for one question's rows (any order).
 * @returns {{box:number, seen:boolean, lastCorrect:boolean|null,
 *   lastDate:string|null, dueDate:string|null}}
 */
/** Only a first try moves the box (Q-94): a practice second chance carries
 *  try 2; a legacy row with no `try` counts unless firstTry === false. */
export function isFirstTryRow(r) {
  if (!r) return false;
  if (r.try != null) return Number(r.try) === 1;
  return r.firstTry !== false;
}

/**
 * The first tries that count. A practice row carries its planId; walking the
 * same plan again (a replayed daily walk) writes new try-1 rows that must not
 * count again, so per [planId, questionKey] only the earliest first try
 * counts (earliest `at`, then the smaller attemptKey: order-free, so a sync
 * merge in any order gives the same answer). Rows with no planId (lessons,
 * tests) all count.
 */
export function countedFirstTries(rows, seeds = null) {
  const out = [];
  // P-143: a seed (answerSummaries row, core/practice/history.js) lists the
  // plans whose first try was folded in its last days (tailPlans): a raw
  // try-1 row of such a plan is a replay and does not count again.
  const tailOf = (r) => {
    if (!seeds || !r.planId) return null;
    const s = seeds instanceof Map ? seeds.get(r.questionKey) : seeds;
    return s && Array.isArray(s.tailPlans) ? s.tailPlans : null;
  };
  const best = new Map();
  const earlier = (a, b) => {
    const ta = String(a.at ?? ''), tb = String(b.at ?? '');
    if (ta !== tb) return ta < tb;
    return String(a.attemptKey ?? '') < String(b.attemptKey ?? '');
  };
  for (const r of rows || []) {
    if (!isFirstTryRow(r)) continue;
    if (!r.planId) { out.push(r); continue; }
    if (tailOf(r)?.includes(r.planId)) continue;
    const k = `${r.profileId ?? ''}|${r.planId}|${r.questionKey ?? `${r.bundleId}::${r.questionRef}`}`;
    const cur = best.get(k);
    if (!cur || earlier(r, cur)) best.set(k, r);
  }
  return out.concat([...best.values()]);
}

/**
 * seed (optional): the question's answerSummaries row (P-143). The fold of
 * the older rows; the raw rows continue it (a left fold), so the state is
 * the one the full history gives. No seed = the old behaviour.
 */
export function leitnerState(rows, seed = null) {
  const sorted = countedFirstTries(rows, seed)
    .filter((r) => attemptDate(r))
    .sort((a, b) => new Date(a.at) - new Date(b.at));
  const seeded = !!(seed && seed.seen && Number.isFinite(seed.lastTryAt));
  if (!sorted.length && !seeded) return { box: 1, seen: false, lastCorrect: null, lastDate: null, dueDate: null };
  let box = seeded ? Math.min(5, Math.max(1, Number(seed.box) || 1)) : 1;
  for (const r of sorted) box = r.correct ? Math.min(5, box + 1) : 1;
  const last = sorted[sorted.length - 1];
  const lastDate = last ? attemptDate(last) : localDateString(new Date(seed.lastTryAt));
  return {
    box,
    seen: true,
    lastCorrect: last ? !!last.correct : !!seed.lastCorrect,
    lastDate,
    dueDate: addDays(lastDate, INTERVALS[box - 1]),
  };
}

/** Tiers, higher is more urgent. */
export const TIER = { DUE: 4, WRONG_LAST: 3, UNSEEN: 2, REST: 1 };

/**
 * Rank one question: `{tier, score, state}`. `score` orders within a tier
 * (more overdue first, lower box first); compare by tier, then score.
 * Tiers: due for review, then wrong last time, then never seen, then rest.
 */
export function rank(rows, today, seed = null) {
  const state = leitnerState(rows, seed);
  if (!state.seen) return { tier: TIER.UNSEEN, score: 0, state };
  const overdue = daysBetween(state.dueDate, today); // >= 0 means due
  if (overdue >= 0) return { tier: TIER.DUE, score: Math.min(overdue, 365) + (6 - state.box), state };
  if (!state.lastCorrect) return { tier: TIER.WRONG_LAST, score: 6 - state.box, state };
  return { tier: TIER.REST, score: 400 - Math.min(-overdue, 400), state }; // sooner due first
}

/** Single number: tier * 1000 + score, higher first. */
export function dueScore(rows, today, seed = null) {
  const r = rank(rows, today, seed);
  return r.tier * 1000 + r.score;
}
