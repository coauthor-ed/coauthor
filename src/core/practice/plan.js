/**
 * Auto daily/weekly practice plan. Pure and deterministic: the same inputs
 * give the same plan; a different date, profile or kind gives a different
 * shuffle. See docs/practice-scheduling.md.
 */
import { PRNG } from '../PRNG.js';
import { isEligible } from './eligibility.js';
import { rank } from './leitner.js';
import { practiceOf, tagsFor } from './tags.js';

export const BUDGETS = {
  daily: { min: 5, max: 10, default: 8 },
  weekly: { min: 15, max: 30, default: 20 },
};
const DEFAULT_BANK_SEC = 120;
const DEFAULT_LESSON_SEC = 60;
const CHAPTER_CAP = 0.4;
/** Sort weight of a pool entry's `priority`; 'normal+' = a testing idea's re-ask (P-086). */
const PRIORITY = { high: 2, 'normal+': 1 };

/** FNV-1a 32-bit hash of a string, for seeding PRNG (no crypto: plain http). */
export function hashSeed(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function questionSeconds(q) {
  if (typeof q.estimatedTimeSec === 'number' && q.estimatedTimeSec > 0) return q.estimatedTimeSec;
  return q.source === 'lesson' ? DEFAULT_LESSON_SEC : DEFAULT_BANK_SEC;
}

export function clampMinutes(kind, minutes) {
  const b = BUDGETS[kind];
  if (typeof minutes !== 'number' || !(minutes > 0)) return b.default;
  return Math.min(b.max, Math.max(b.min, minutes));
}

/** Max items one chapter may hold in a plan of n items drawn from k chapters.
 *  3+ chapters: floor(40%). With 2 the 40% rule cannot hold, so balance. */
export function chapterCap(n, k) {
  if (k < 2) return n;
  if (k >= 3) return Math.max(1, Math.floor(n * CHAPTER_CAP));
  return Math.ceil(n / k);
}

function fill(ranked, budgetSec, perChapterMax) {
  const out = [];
  const counts = new Map();
  let elapsed = 0;
  for (const c of ranked) {
    const ch = c.q.chapterId || '__none__';
    if ((counts.get(ch) || 0) >= perChapterMax) continue;
    const t = questionSeconds(c.q);
    if (out.length > 0 && elapsed + t > budgetSec) continue;
    out.push(c);
    counts.set(ch, (counts.get(ch) || 0) + 1);
    elapsed += t;
  }
  return { out, counts, elapsed };
}

/**
 * @param {{kind:'daily'|'weekly', profileId:string, dateLocal:string,
 *   pool:object[], attempts:object[], coverage:object, minutes?:number,
 *   surpriseKeys?:Set<string>, ideaLifts?:Array<{id, priority, keys}>}} input
 *   attempts: questionAttempts rows for the profile (any questionKey).
 *   seeds (optional, P-143): Map questionKey -> answerSummaries row (the fold
 *   of the compacted older rows, core/practice/history.js); attempts are then
 *   the uncovered raw rows. Absent = attempts are the whole history.
 *   ideaLifts: misconception record lifts (core/metacog/misconceptions.js
 *   practiceLifts): per idea, the FIRST of its keys that is in the eligible
 *   pool gets that priority ('high' | 'normal+'); at most one item per idea.
 *   skillLifts (optional): Level-3 due skill lifts (core/metacog/skillMastery.js
 *   skillPracticeLifts): per due skill, the first eligible pool item tagged with
 *   that skill (preferring items not answered today, bank over lesson) gets
 *   'normal+' priority; at most one item per due skill.
 * @returns {{kind, dateLocal, items:object[], estMinutes:number, chapters:string[]}
 *   | {empty:true, reason:string}}
 */
export function buildPracticePlan({ kind, profileId, dateLocal, pool, attempts, coverage, minutes, surpriseKeys, ideaLifts, skillLifts, seeds }) {
  if (!BUDGETS[kind]) throw new Error(`Unknown practice kind "${kind}"`);
  const budgetSec = clampMinutes(kind, minutes) * 60;

  const byKey = new Map();
  for (const a of attempts || []) {
    if (!byKey.has(a.questionKey)) byKey.set(a.questionKey, []);
    byKey.get(a.questionKey).push(a);
  }

  // Eligible, de-duplicated (bank entry wins over a lesson copy of the same key).
  const seen = new Map();
  for (const q of pool || []) {
    if (!q || !q.questionKey || !isEligible(q, coverage)) continue;
    const prev = seen.get(q.questionKey);
    if (!prev || (prev.source === 'lesson' && q.source === 'bank')) seen.set(q.questionKey, q);
  }
  // Practice tags (tags.js): daily draws daily items (weekly ones only when no
  // daily item is eligible); weekly prefers weekly items, then tops up with
  // daily ones; 'test' items are never drawn. An entry without `practice`
  // (an older pool) gets the default from its difficulty and type.
  // practiceOf keeps an explicit tag, except a never-walk type (decision-problem@1) is always 'test'.
  const tagOf = (q) => practiceOf(q);
  const allowed = tagsFor(kind);
  for (const [key, q] of seen) if (!allowed.includes(tagOf(q))) seen.delete(key);
  if (!seen.size && kind === 'daily') {
    for (const q of pool || []) {
      if (q && q.questionKey && isEligible(q, coverage) && tagOf(q) === 'weekly' && !seen.has(q.questionKey)) seen.set(q.questionKey, q);
    }
  }
  if (!seen.size) {
    return { empty: true, reason: (pool || []).length ? 'no-eligible-questions' : 'empty-pool' };
  }

  // one item per held / testing idea: the first of its keys in the pool
  const lift = new Map();
  for (const l of ideaLifts || []) {
    const k = (l && Array.isArray(l.keys) ? l.keys : []).find((x) => seen.has(x) && !lift.has(x));
    if (k) lift.set(k, l);
  }
  // one item per due Level-3 skill (preferring items not attempted on dateLocal, bank over lesson)
  const skillLift = new Map();
  if (Array.isArray(skillLifts) && skillLifts.length) {
    const poolByKey = [...seen.values()].sort((a, b) =>
      ((a.source === 'bank' ? 0 : 1) - (b.source === 'bank' ? 0 : 1))
      || (a.questionKey < b.questionKey ? -1 : 1));
    const answeredToday = (qKey) => (byKey.get(qKey) || []).some((a) => {
      if (a?.localDay) return a.localDay === dateLocal;
      if (typeof a?.at === 'string') return a.at.slice(0, 10) === dateLocal;
      return false;
    });
    for (const sl of skillLifts) {
      if (!sl || typeof sl.skillId !== 'string' || !sl.skillId) continue;
      const matching = poolByKey.filter((q) =>
        Array.isArray(q.skills) && q.skills.includes(sl.skillId) && !skillLift.has(q.questionKey)
      );
      if (!matching.length) continue;
      const pick = matching.find((q) => !answeredToday(q.questionKey)) || matching[0];
      skillLift.set(pick.questionKey, sl);
    }
  }
  const prng = new PRNG(hashSeed(`${profileId}|${dateLocal}|${kind}`));
  const cands = [...seen.values()].map((q0) => {
    let q = q0;
    const r = rank(byKey.get(q.questionKey), dateLocal, seeds ? seeds.get(q.questionKey) || null : null);
    // a due surprise card (core/metacog/surprise.js) lifts its question to high priority
    if (surpriseKeys && surpriseKeys.has(q.questionKey)) q = { ...q, priority: 'high' };
    const l = lift.get(q.questionKey);
    if (l && PRIORITY[l.priority] > (PRIORITY[q.priority] || 0)) q = { ...q, priority: l.priority, idea: l.id };
    const sl = skillLift.get(q.questionKey);
    if (sl && (PRIORITY[sl.priority] || 0) > (PRIORITY[q.priority] || 0)) q = { ...q, priority: sl.priority, skill: sl.skillId };
    return { q, tier: r.tier, score: r.score, tie: 0 };
  });
  // Pre-shuffle in key order so the tie-break is stable regardless of pool order.
  cands.sort((a, b) => (a.q.questionKey < b.q.questionKey ? -1 : 1));
  prng.shuffle(cands);
  cands.forEach((c, i) => { c.tie = i; });
  // weekly: weekly-tagged items first, daily ones only top the walk up.
  const tagRank = (q) => allowed.indexOf(tagOf(q));
  cands.sort((a, b) =>
    (kind === 'weekly' ? tagRank(a.q) - tagRank(b.q) : 0) ||
    (b.tier - a.tier) ||
    ((PRIORITY[b.q.priority] || 0) - (PRIORITY[a.q.priority] || 0)) ||
    ((a.q.source === 'bank' ? 0 : 1) - (b.q.source === 'bank' ? 0 : 1)) ||
    (b.score - a.score) ||
    (a.tie - b.tie));

  const chapterSet = new Set(cands.map((c) => c.q.chapterId || '__none__'));
  const k = chapterSet.size;
  let result = fill(cands, budgetSec, Infinity);
  if (k >= 2) {
    // Largest per-chapter limit whose outcome satisfies the cap.
    for (let m = result.out.length; m >= 1; m--) {
      const r = fill(cands, budgetSec, m);
      result = r;
      if (Math.max(...r.counts.values()) <= chapterCap(r.out.length, k)) break;
    }
  }

  const items = result.out.map((c) => ({ ...c.q, tier: c.tier }));
  return {
    kind,
    dateLocal,
    items,
    estMinutes: Math.round((result.elapsed / 60) * 10) / 10,
    chapters: [...new Set(items.map((i) => i.chapterId).filter(Boolean))],
  };
}

/** Monday (local calendar) of the week holding a 'YYYY-MM-DD' date. */
export function weekStart(dateLocal) {
  const [y, m, d] = String(dateLocal).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return dateLocal;
  dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
  const p = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
}

/** Stable id so regenerating overwrites rather than duplicates: one daily
 *  plan per day (auto-daily-<date>), one weekly plan per week
 *  (auto-weekly-<Monday's date>). */
export function planId(plan) {
  const date = plan.kind === 'weekly' ? weekStart(plan.dateLocal) : plan.dateLocal;
  return `auto-${plan.kind}-${date}`;
}

/** P-142: an auto daily/weekly plan id (planId above). Only these runs get the
 *  practice thinking mode (probe + whatIf); surprise runs, parent-built
 *  practice tests, entry/exit checks and tests do not. */
export const isAutoPlanId = (id) => /^auto-(daily|weekly)-/.test(String(id ?? ''));

/**
 * Plan -> the object PracticeTestBuilder.buildDefinition() returns:
 * `{title, source, criteria, durationMinutes, questions:[{type:'fixed', ref,
 * bundleId, weight, _qtype}]}`. TestEngine runs it as `practice:<id>` once
 * saved to the `practiceTests` store as a row
 * `{profileId, practiceTestId, createdAt, updatedAt, ...definition}`. Use
 * planId(plan) as practiceTestId (ProgressStore.put) rather than
 * PracticeTestBuilder.savePracticeTest, which mints a random id.
 */
export function toPracticeTestDefinition(plan) {
  if (!plan || plan.empty) return null;
  const label = plan.kind === 'weekly' ? 'Weekly practice' : 'Daily practice';
  return {
    title: { en: `${label} ${plan.dateLocal}` },
    source: 'auto',
    criteria: { auto: true, kind: plan.kind, dateLocal: plan.dateLocal, chapterIds: plan.chapters },
    durationMinutes: Math.max(1, Math.round(plan.estMinutes)),
    questions: plan.items.map((q) => ({
      type: 'fixed',
      ref: q.ref,
      bundleId: q.bundleId,
      weight: typeof q.weight === 'number' && q.weight > 0 ? q.weight : 1,
      _qtype: q.type,
      chapterId: q.chapterId ?? null,
      topicId: q.topicId ?? null,
    })),
  };
}

/* ---- C2: the surprise run (architect-c1-c2 3.2.4) ---- */

export const SURPRISE_MAX = 5;

/**
 * A surprise run: only the due surprise cards (core/metacog/surprise.js
 * jar().due), at most `max`, oldest card first, the tapped card (`first`, a
 * cardId) at the front. Built like buildPracticePlan from the same pool (a
 * bank entry wins over a lesson copy of the same key), but filtered to the
 * due keys only: no budget, no tags, no chapter cap (the learner has already
 * met every one of these questions). A due card whose question is not in the
 * pool is left out. Pure.
 * @param {{ profileId?: string, dateLocal: string, pool: object[], due: Array<{cardId, questionKey, foundAt}>,
 *   first?: string, max?: number }} input
 * @returns {{kind:'surprise', dateLocal, items, estMinutes, chapters, cards}|{empty:true, kind:'surprise', reason}}
 *   cards: the cardIds asked, in item order.
 */
export function buildSurprisePlan({ dateLocal, pool, due, first, max = SURPRISE_MAX }) {
  const byKey = new Map();
  for (const q of pool || []) {
    if (!q || !q.questionKey) continue;
    const prev = byKey.get(q.questionKey);
    if (!prev || (prev.source === 'lesson' && q.source === 'bank')) byKey.set(q.questionKey, q);
  }
  const cards = (due || []).filter((c) => c && c.questionKey && byKey.has(c.questionKey))
    .slice().sort((a, b) => (a.cardId === first ? -1 : b.cardId === first ? 1 : String(a.foundAt).localeCompare(String(b.foundAt))));
  const seen = new Set();
  const picked = [];
  for (const c of cards) {
    if (seen.has(c.questionKey)) continue;
    seen.add(c.questionKey);
    picked.push(c);
    if (picked.length >= Math.max(1, max)) break;
  }
  if (!picked.length) return { empty: true, kind: 'surprise', reason: (due || []).length ? 'not-in-pool' : 'none-due' };
  const items = picked.map((c) => ({ ...byKey.get(c.questionKey), priority: 'high', surprise: c.cardId }));
  const sec = items.reduce((n, q) => n + questionSeconds(q), 0);
  return {
    kind: 'surprise',
    dateLocal,
    items,
    estMinutes: Math.round((sec / 60) * 10) / 10,
    chapters: [...new Set(items.map((i) => i.chapterId).filter(Boolean))],
    cards: picked.map((c) => c.cardId),
  };
}
