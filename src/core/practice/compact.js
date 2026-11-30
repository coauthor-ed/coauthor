/**
 * Practice record cleanup, step 2 (P-143, docs/practice-record-cleanup.md):
 * fold old questionAttempts rows into answerSummaries / answerDays (row
 * shapes: core/practice/history.js) and delete the raw rows.
 *
 * Watermark W = max(first day of the local month holding today-90, the
 * synced watermark, the largest summary.before), where a synced watermark or
 * summary.before later than local today-60 is ignored (D14 a: a peer with its
 * clock ahead must not push W past rows this device still keeps raw).
 * Monthly steps, so devices agree most days and real work happens once a
 * month; rows stay raw 60-120 days. Only rows with a questionKey and a
 * day < W are touched:
 *   - covered rows (history.isCovered: day < their OWN summary.before) are
 *     deleted WITHOUT folding; the watermark alone never covers (D14 b);
 *   - every other row below W folds into its question's summary (new or
 *     extended, before := W) and, when its day has no answerDays row yet,
 *     into a new day row; a day that already has one is delete-only;
 *   - per run with a folded row and no fact yet: [bestCombo, allLit,
 *     brightAgain] over ALL its visible rows, on one new day row, or (no new
 *     day row for it) on the existing day row of the run's earliest folded
 *     day, updated in place (D14 e).
 * Fold order (at, then attemptKey): the same rows give the same output on
 * any device and in any input order. A second run finds nothing below W and
 * writes nothing. Nothing else is ever deleted.
 *
 * Local clock (D16): a summary with before > latestBound(now) (today-60,
 * written under a clock set ahead) covers nothing and is repaired to
 * before := W (its folded rows are gone, so lowering is safe); when now is
 * more than a day earlier than the newest row's at (clock went back), the
 * run is skipped: nothing written, no daily flag.
 *
 * compactPractice: one readwrite tx (reads AND writes) over questionAttempts,
 * answerSummaries, answerDays, meta; at most once a day per profile (meta
 * practice_compact_<profileId>), from the home screen only. Never throws.
 */
import { countedFirstTries, isFirstTryRow } from './leitner.js';
import { localDay, addDays, runAnswers } from './derive.js';
import { answerDay, isCovered, watermarkKey } from './history.js';
import { latestBound } from '../sync/metaRows.js';

export const KEEP_DAYS = 90;
export const TAIL_DAYS = 8; // a plan spans at most 7 days

const msOf = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : NaN;
};
const num0 = (v) => (Number.isFinite(v) ? v : 0);
function byTime(a, b) {
  const ta = num0(msOf(a.at)), tb = num0(msOf(b.at));
  if (ta !== tb) return ta - tb;
  const sa = String(a.at ?? ''), sb = String(b.at ?? '');
  if (sa !== sb) return sa < sb ? -1 : 1;
  const ka = String(a.attemptKey ?? ''), kb = String(b.attemptKey ?? '');
  return ka < kb ? -1 : ka > kb ? 1 : 0;
}
const maxStr = (...xs) => xs.filter((x) => typeof x === 'string' && x).sort().pop() || null;
const isPracticeFirst = (r) => r.source === 'practice' && r.firstTry !== false && (r.try == null || Number(r.try) === 1);

/** Latest day a synced watermark / summary.before may hold (local clock). */
export const LIMIT_DAYS = 60;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Target watermark for a day (pure). The local clock gives the month start of
 * today-90; a synced watermark or summary.before only raises it when it is a
 * valid day no later than today-60 (a future clock elsewhere is ignored).
 */
export function targetWatermark(now, watermark = null, summaries = []) {
  const today = localDay(now);
  const base = `${addDays(today, -KEEP_DAYS).slice(0, 8)}01`;
  const limit = addDays(today, -LIMIT_DAYS);
  const ok = (v) => typeof v === 'string' && DAY_RE.test(v) && v <= limit;
  return maxStr(base, ...[watermark, ...(summaries || []).map((s) => s?.before)].filter(ok));
}

function bestCombo(rows) {
  let best = 0, cur = 0;
  rows.filter((a) => Number(a.try) === 1).sort((a, b) => a.slot - b.slot)
    .forEach((a) => { cur = a.correct ? cur + 1 : 0; best = Math.max(best, cur); });
  return best;
}
/** [bestCombo, allLit 0|1, brightAgain 0|1] of one run (same rules as derive.badges). */
export function runFacts(rows, runId) {
  const rs = [...runAnswers(rows, runId).values()];
  const first = rs.filter((a) => Number(a.try) === 1), second = rs.filter((a) => Number(a.try) === 2);
  return [bestCombo(rs), first.length && first.every((a) => a.correct) ? 1 : 0, second.length && second.every((a) => a.correct) ? 1 : 0];
}

function foldQuestion(profileId, qk, rows, seed, W) {
  const s = seed || {};
  const tail = addDays(W, -TAIL_DAYS);
  const oldTail = seed && seed.before > tail ? (seed.tailPlans || []) : [];
  const skip = new Set(seed?.tailPlans || []);
  let bundleId = s.bundleId ?? null, chapterId = s.chapterId ?? null;
  let lastAt = Number.isFinite(s.lastAt) ? s.lastAt : null;
  let practiceRight = s.practiceRight || 0;
  const pft = (s.pft || []).map((p) => [p[0], p[1]]);
  const pch = new Map((s.pch || []).map((p) => [JSON.stringify(p), p]));
  for (const r of rows) {
    if (r.bundleId) bundleId = r.bundleId;
    if (r.chapterId) chapterId = r.chapterId;
    for (const t of [msOf(r.at), msOf(r.answeredAt)]) if (Number.isFinite(t) && (lastAt == null || t > lastAt)) lastAt = t;
    if (r.source === 'practice') {
      if (r.correct) practiceRight++;
      if (isPracticeFirst(r) && Number.isFinite(msOf(r.at))) pft.push([msOf(r.at), r.correct ? 1 : 0]);
      if (r.chapterId) { const p = [r.chapterId, r.bundleId ?? null]; pch.set(JSON.stringify(p), p); }
    }
  }
  // Counted first tries: a plan already counted in the seed's tail does not count again.
  const counted = countedFirstTries(rows)
    .filter((r) => !(r.planId && skip.has(r.planId)) && Number.isFinite(msOf(r.at)))
    .sort(byTime);
  let box = s.box || 1, seen = !!s.seen, lastCorrect = s.lastCorrect ?? null;
  let lastTryAt = Number.isFinite(s.lastTryAt) ? s.lastTryAt : null;
  let missDay = s.missDay || null, learnedDay = s.learnedDay || null;
  const tailPlans = new Set(oldTail);
  for (const r of counted) {
    const d = answerDay(r);
    box = r.correct ? Math.min(5, box + 1) : 1;
    seen = true;
    lastCorrect = !!r.correct;
    lastTryAt = msOf(r.at);
    if (!r.correct) { if (!missDay) missDay = d; } else if (missDay && missDay < d && !learnedDay) learnedDay = d;
    if (r.planId && d >= tail) tailPlans.add(r.planId);
  }
  pft.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return {
    profileId, questionKey: qk, before: W, n: (s.n || 0) + rows.length,
    bundleId, chapterId, box, seen, lastCorrect, lastTryAt, lastAt,
    missDay, learnedDay, practiceRight,
    tailPlans: [...tailPlans].sort(),
    pft,
    pch: [...pch.keys()].sort().map((k) => pch.get(k)),
  };
}

function foldDay(profileId, day, rows) {
  const sources = {};
  for (const r of rows) {
    if (!r.sourceId || !r.bundleId) continue;
    (sources[r.sourceId] || (sources[r.sourceId] = new Set())).add(r.bundleId);
  }
  const first = rows.filter(isFirstTryRow);
  return {
    profileId, day, n: rows.length,
    right: rows.filter((r) => r.correct).length,
    firstTries: first.length,
    firstTryRight: first.filter((r) => r.correct).length,
    runs: {},
    sources: Object.fromEntries(Object.keys(sources).sort().map((k) => [k, [...sources[k]].sort()])),
  };
}

/**
 * Pure. What one profile's compaction writes.
 * @param {{ profileId, rows, summaries?, days?, watermark?, now? }} input
 *   rows: questionAttempts; summaries/days: existing answerSummaries/answerDays;
 *   watermark: meta answers_before_<pid> value (string|null).
 * @returns {{ W, watermark: string|null (new value to write, null = unchanged),
 *   summaries: object[] (to put), days: object[] (to put), deleteKeys: string[] (attemptKey),
 *   folded: number, dropped: number }}
 */
export function compactAnswers({ profileId, rows = [], summaries = [], days = [], watermark = null, now = Date.now() }) {
  const W = targetWatermark(now, watermark, summaries);
  const seeds = new Map((summaries || []).filter((s) => s && s.questionKey).map((s) => [s.questionKey, s]));
  const haveDay = new Set((days || []).map((d) => d?.day).filter(Boolean));
  const haveFact = new Set((days || []).flatMap((d) => Object.keys(d?.runs || {})));
  const all = (rows || []).filter((r) => r && (r.profileId == null || r.profileId === profileId));
  const empty = (skipped) => ({ W, watermark: null, summaries: [], days: [], deleteKeys: [], folded: 0, dropped: 0, ...(skipped ? { skipped: true } : {}) });
  // Clock went back (now more than a day before the newest row): touch nothing (D16).
  const newest = all.reduce((m, r) => { const t = msOf(r.at); return Number.isFinite(t) && t > m ? t : m; }, -Infinity);
  if (now < newest - 86400e3) return empty(true);
  const lim = latestBound(now);
  const bad = [...seeds.values()].filter((s) => typeof s.before === 'string' && s.before > lim);
  const visible = [], fold = [], drop = [];
  for (const r of all) {
    if (isCovered(r, seeds, null, now)) { drop.push(r); continue; }
    visible.push(r);
    const d = r.questionKey ? answerDay(r) : null;
    if (d && d < W) fold.push(r);
  }
  fold.sort(byTime);
  const out = { ...empty(false), folded: fold.length, dropped: drop.length };
  // A stored watermark later than local today-60 (clock ahead somewhere) is repaired down to W.
  const badWm = typeof watermark === 'string' && watermark > addDays(localDay(now), -LIMIT_DAYS);
  // Summaries with a bound past today-60 are repaired down to W (spread: put is a whole replace).
  const repair = (list) => {
    const have = new Set(list.map((s) => s.questionKey));
    return [...list, ...bad.filter((s) => !have.has(s.questionKey)).map((s) => ({ ...s, before: W }))]
      .sort((a, b) => (a.questionKey < b.questionKey ? -1 : a.questionKey > b.questionKey ? 1 : 0));
  };
  if (!fold.length && !drop.length) { if (badWm) out.watermark = W; out.summaries = repair([]); return out; }

  const byQ = new Map(), byDay = new Map();
  for (const r of fold) {
    (byQ.get(r.questionKey) || byQ.set(r.questionKey, []).get(r.questionKey)).push(r);
    const d = answerDay(r);
    if (!haveDay.has(d)) (byDay.get(d) || byDay.set(d, []).get(d)).push(r);
  }
  out.summaries = repair([...byQ.keys()].sort().map((qk) => foldQuestion(profileId, qk, byQ.get(qk), seeds.get(qk), W)));
  const newDays = new Map([...byDay.keys()].sort().map((d) => [d, foldDay(profileId, d, byDay.get(d))]));

  // Run facts, once per runId, over every visible row of the run.
  const runDays = new Map();
  for (const r of fold) {
    if (!r.runId || haveFact.has(r.runId)) continue;
    const d = answerDay(r);
    if (!runDays.has(r.runId) || d < runDays.get(r.runId)) runDays.set(r.runId, d);
  }
  const firstNew = [...newDays.keys()][0];
  const oldDays = new Map((days || []).filter((d) => d?.day).map((d) => [d.day, d]));
  const touched = new Map(); // existing day rows that take a fact (spread: put is a whole replace)
  for (const runId of [...runDays.keys()].sort()) {
    const d = newDays.has(runDays.get(runId)) ? runDays.get(runId)
      : [...newDays.keys()].find((k) => byDay.get(k).some((r) => r.runId === runId)) || firstNew;
    const facts = runFacts(visible, runId);
    if (d) { newDays.get(d).runs[runId] = facts; continue; }
    // No new day row in this run: the run's earliest folded day already has a row.
    const e = runDays.get(runId);
    const base = touched.get(e) || (oldDays.has(e) ? { ...oldDays.get(e), runs: { ...(oldDays.get(e).runs || {}) } } : null);
    if (!base) continue;
    base.runs[runId] = facts;
    touched.set(e, base);
  }
  for (const day of [...newDays.values(), ...touched.values()]) day.runs = Object.fromEntries(Object.keys(day.runs).sort().map((k) => [k, day.runs[k]]));
  out.days = [...newDays.values(), ...touched.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  out.deleteKeys = [...fold, ...drop].map((r) => r.attemptKey).filter((k) => k != null).sort();
  if (!watermark || W > watermark || badWm) out.watermark = W;
  return out;
}

/** Today's compaction for one profile. Returns how many raw rows went, or 0. */
export async function compactPractice(profileId, { now = Date.now(), store } = {}) {
  if (!profileId) return 0;
  try {
    const S = store || (await import('../ProgressStore.js')).ProgressStore;
    const flagKey = `practice_compact_${profileId}`;
    const today = localDay(now);
    if ((await S.get('meta', flagKey).catch(() => null))?.value === today) return 0;
    // ONE readwrite tx for the reads and the writes (D14 c): a sync merge can
    // not land in between. Only IDB requests are awaited inside it. A missing
    // store (DB not yet at v16) throws here, to the catch: the flag stays unset.
    const db = await S.getDB();
    const tx = db.transaction(['questionAttempts', 'answerSummaries', 'answerDays', 'meta'], 'readwrite');
    const [rows, summaries, days, wm] = await Promise.all([
      tx.objectStore('questionAttempts').index('by_profile').getAll(profileId),
      tx.objectStore('answerSummaries').index('by_profile').getAll(profileId),
      tx.objectStore('answerDays').index('by_profile').getAll(profileId),
      tx.objectStore('meta').get(watermarkKey(profileId)),
    ]);
    const watermark = typeof wm?.value === 'string' ? wm.value : null;
    const res = compactAnswers({ profileId, rows, summaries, days, watermark, now });
    if (res.skipped) { await tx.done; return 0; }
    await Promise.all([
      ...res.summaries.map((s) => tx.objectStore('answerSummaries').put(s)),
      ...res.days.map((d) => tx.objectStore('answerDays').put(d)),
      ...res.deleteKeys.map((k) => tx.objectStore('questionAttempts').delete([profileId, k])),
      ...(res.watermark ? [tx.objectStore('meta').put({ key: watermarkKey(profileId), value: res.watermark })] : []),
      tx.objectStore('meta').put({ key: flagKey, value: today }),
      tx.done,
    ]);
    return res.deleteKeys.length;
  } catch (e) {
    console.warn('[practice compact] skipped:', e);
    return 0;
  }
}
