/**
 * measure.js - local measurement for ParentAnalytics (Q-135a S3, lesson spec
 * section 5). Pure functions over calibrationEvents + questionAttempts rows;
 * nothing leaves the device. Three views:
 *   armAccuracy     delayed accuracy of re-asked questions, by arm
 *   entryVsEnd      module entry check vs end check
 *   calibrationGap  what the learner expected on a check vs what they got
 */
import { INTERVALS } from '../practice/leitner.js';

const DAY = 86400e3;
const MIN_DELAY_DAYS = INTERVALS[0]; // a re-ask counts as delayed from the first Leitner interval
const tms = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? t : null; };

/** Fork events that fixed an arm for a graded question: enter (detour) or skip (control). */
export function armDecisions(events) {
  const seen = new Set();
  const out = [];
  for (const e of events || []) {
    if (!e || e.kind !== 'fork' || !e.data || !e.data.questionKey) continue;
    if (e.data.arm !== 'detour' && e.data.arm !== 'control') continue;
    if (e.data.phase !== 'enter' && e.data.phase !== 'skip') continue;
    const k = `${e.profileId}|${e.data.questionKey}|${e.data.forkId}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  return out;
}

/**
 * Delayed accuracy by arm. A re-ask = a first-try row for the same
 * questionKey, source 'practice', at least one day after the decision.
 * Per question only its FIRST such re-ask counts (one vote per decision).
 * seeds (optional, P-143): Map questionKey -> answerSummaries row; its pft
 * ([ms, 0|1] practice first tries of the compacted rows) joins the rows.
 * @returns {{ detour: {n,right,rate}, control: {n,right,rate}, byConcept: Array }}
 */
/** pft of the summaries as practice first-try pseudo rows (P-143). */
export function seedFirstTries(seeds) {
  const out = [];
  for (const sd of (seeds instanceof Map ? seeds.values() : seeds || [])) {
    for (const p of sd?.pft || []) {
      if (!Array.isArray(p) || !Number.isFinite(Number(p[0]))) continue;
      out.push({ questionKey: sd.questionKey, source: 'practice', try: 1, firstTry: true, at: new Date(Number(p[0])).toISOString(), correct: !!p[1] });
    }
  }
  return out;
}

export function armAccuracy(events, attempts, seeds = null) {
  const rows = [...seedFirstTries(seeds), ...(attempts || [])].filter((r) => r && r.source === 'practice' && r.firstTry !== false && (r.try == null || Number(r.try) === 1));
  const acc = { detour: { n: 0, right: 0 }, control: { n: 0, right: 0 } };
  const concept = new Map();
  for (const d of armDecisions(events)) {
    const t0 = tms(d.at);
    if (t0 == null) continue;
    const re = rows
      .filter((r) => r.questionKey === d.data.questionKey && (tms(r.at) ?? 0) >= t0 + MIN_DELAY_DAYS * DAY)
      .sort((a, b) => (a.at < b.at ? -1 : 1))[0];
    if (!re) continue;
    const arm = d.data.arm;
    acc[arm].n++; if (re.correct) acc[arm].right++;
    const ck = d.chapterId || d.subject || 'other';
    if (!concept.has(ck)) concept.set(ck, { concept: ck, detour: { n: 0, right: 0 }, control: { n: 0, right: 0 } });
    const c = concept.get(ck)[arm]; c.n++; if (re.correct) c.right++;
  }
  const rate = (x) => ({ ...x, rate: x.n ? x.right / x.n : null });
  return {
    detour: rate(acc.detour), control: rate(acc.control),
    byConcept: [...concept.values()].map((c) => ({ concept: c.concept, detour: rate(c.detour), control: rate(c.control) })),
  };
}

/** Entry vs end check per module (newest of each). */
export function entryVsEnd(events) {
  const by = new Map();
  for (const e of events || []) {
    if (!e || e.kind !== 'check' || !e.data || !e.data.moduleId) continue;
    const m = by.get(e.data.moduleId) || { moduleId: e.data.moduleId };
    if (e.data.phase === 'entry') m.entry = { score: e.data.score, total: e.data.total, guess: e.data.guess };
    if (e.data.phase === 'end') m.end = { score: e.data.score, total: e.data.total };
    by.set(e.data.moduleId, m);
  }
  return [...by.values()].map((m) => {
    const share = (x) => (x && x.total > 0 ? x.score / x.total : null);
    const a = share(m.entry), b = share(m.end);
    return { ...m, gain: a != null && b != null ? b - a : null };
  });
}

/**
 * Calibration gap: mean of (expected - got) over end checks that carry an
 * expectation, in questions. Positive = over-confident. null with no data.
 */
export function calibrationGap(events) {
  const entry = new Map();
  for (const e of events || []) if (e && e.kind === 'check' && e.data?.phase === 'entry' && Number.isFinite(e.data.guess)) entry.set(e.data.moduleId, e.data.guess);
  const diffs = [];
  for (const e of events || []) {
    if (e && e.kind === 'check' && e.data?.phase === 'end' && entry.has(e.data.moduleId)) diffs.push(entry.get(e.data.moduleId) - e.data.score);
  }
  return diffs.length ? { n: diffs.length, meanGap: diffs.reduce((a, b) => a + b, 0) / diffs.length } : null;
}

/** Everything the parent view needs; hasData is false until there is something honest to show. */
export function thinkingSummary(events, attempts, seeds = null) {
  const arms = armAccuracy(events, attempts, seeds);
  const modules = entryVsEnd(events).filter((m) => m.entry || m.end);
  const gap = calibrationGap(events);
  const hasArms = arms.detour.n + arms.control.n > 0;
  return { hasData: hasArms || modules.length > 0 || !!gap, arms: hasArms ? arms : null, modules, gap };
}
