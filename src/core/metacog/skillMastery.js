/**
 * skillMastery.js - Pure Level 0 / Level 3 / Level 4 subskill mastery projection (v0.3 §12.3).
 * Zero DOM/Lit/IndexedDB imports; runnable directly in Node and browser ESM.
 *
 * Level 0: No supported or independent evidence.
 * Level 3: At least one supported teaching-episode record OR at least one eligible standalone success,
 *          when Level 4 criteria are not currently met.
 * Level 4: Confirmed independent mastery, requiring ALL three:
 *   1. Chronologically latest eligible check is correct;
 *   2. At least two independent successes (`countsForIndependentMastery === true`) separated by >= reaskDays (2 days);
 *   3. Same-day repetitions of the same `questionKey` collapsed to earliest attempt on that localDay.
 */

import { toLocalDay } from './socraticEpisode.js';

export const DAY_MS = 86400e3;
export const DEFAULT_REASK_DAYS = 2;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Parse a bundle's `skills.json` (`skill-catalog@1`) into a Map<skillId, entry>.
 */
export function catalogFromSkillJson(raw) {
  const out = new Map();
  if (!isObj(raw) || !Array.isArray(raw.skills)) return out;
  for (const s of raw.skills) {
    if (!isObj(s) || typeof s.id !== 'string' || !s.id.trim()) continue;
    out.set(s.id, {
      id: s.id,
      title: s.title ?? { en: s.id },
      chapterId: s.chapterId ?? null,
      description: s.description ?? null,
    });
  }
  return out;
}

function parseMs(at) {
  if (typeof at === 'number' && Number.isFinite(at)) return at;
  const ms = Date.parse(String(at || ''));
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Project per-skill mastery levels (0, 3, or 4) from `calibrationEvents` + `questionAttempts`.
 *
 * @param {Array<object>} calibrationEvents
 * @param {Array<object>} questionAttemptRows
 * @param {{ catalog?: Map<string, object>|null, reaskDays?: number }} [opts]
 * @returns {Map<string, { skillId: string, level: 0|3|4, supportedCount: number, independentSuccesses: number, lastAt: string|null, lastCorrect: boolean|null, title?: any, chapterId?: string|null }>}
 */
export function skillProjection(calibrationEvents = [], questionAttemptRows = [], {
  catalog = null,
  reaskDays = DEFAULT_REASK_DAYS,
} = {}) {
  const bySkill = new Map();
  const ensure = (skillId) => {
    if (!bySkill.has(skillId)) bySkill.set(skillId, []);
    return bySkill.get(skillId);
  };

  if (catalog instanceof Map) {
    for (const skillId of catalog.keys()) ensure(skillId);
  }

  // 1. socratic-evidence@1 rows from calibrationEvents (ALWAYS capped at supported, never independent)
  for (const row of calibrationEvents || []) {
    if (!isObj(row)) continue;
    const d = isObj(row.data) ? row.data : row;
    const isSocraticEv = row.kind === 'socratic-evidence' || d.type === 'socratic-evidence@1';
    if (!isSocraticEv || typeof d.skillId !== 'string' || !d.skillId) continue;

    const at = d.at || row.at || null;
    const atMs = parseMs(at);
    const localDay = d.localDay || (at ? toLocalDay(at) : null);
    const visited = d.sourceNodeVisited !== false && d.sourceNodeId != null && d.performance !== 'unresolved';
    const isCorrect = d.performance === 'correct';
    const isSupported = d.masteryCredit === 'supported';
    const isIndependentMasteryCheck = d.countsForIndependentMastery === true
      && d.unassistedMasteryCheck === true
      && isCorrect;

    ensure(d.skillId).push({
      source: isIndependentMasteryCheck ? 'socratic-mastery-check' : 'episode',
      skillId: d.skillId,
      at,
      atMs,
      localDay,
      questionKey: d.questionKey ?? null,
      supported: isSupported,
      countsForIndependentMastery: isIndependentMasteryCheck,
      correct: isCorrect,
      eligibleCheck: visited,
    });
  }

  // 2. Standalone skills-tagged questionAttempts rows (v0.3 §4.3 & §12.3 #3)
  const sortedAttempts = [...(questionAttemptRows || [])]
    .filter((r) => isObj(r) && Array.isArray(r.skills) && r.skills.length > 0 && r.firstTry === true && r.unassisted !== false)
    .sort((a, b) => parseMs(a.at) - parseMs(b.at));

  // Anti-repetition guard: collapse same-day repetitions of the same questionKey to the earliest attempt
  const seenSameDay = new Set();
  for (const row of sortedAttempts) {
    const at = row.at || null;
    const atMs = parseMs(at);
    const localDay = row.localDay || (at ? toLocalDay(at) : '');
    const qKey = row.questionKey || row.questionRef || row.questionId || row.attemptKey || '';
    const dedupKey = `${qKey}::${localDay}`;
    if (qKey && localDay) {
      if (seenSameDay.has(dedupKey)) continue;
      seenSameDay.add(dedupKey);
    }

    const fullScore = row.maxScore == null || row.score == null || row.score >= row.maxScore;
    const isCorrect = row.correct === true && fullScore;

    for (const skillId of row.skills) {
      if (typeof skillId !== 'string' || !skillId) continue;
      ensure(skillId).push({
        source: 'question',
        skillId,
        at,
        atMs,
        localDay,
        questionKey: qKey || null,
        supported: false,
        countsForIndependentMastery: isCorrect,
        correct: isCorrect,
        eligibleCheck: true,
      });
    }
  }

  const minDelayMs = Math.max(0, Number(reaskDays) || DEFAULT_REASK_DAYS) * DAY_MS;
  const result = new Map();

  for (const [skillId, obs] of bySkill.entries()) {
    obs.sort((a, b) => (a.atMs !== b.atMs ? a.atMs - b.atMs : String(a.at || '').localeCompare(String(b.at || ''))));

    let supportedCount = 0;
    const independentSuccesses = [];
    const eligibleChecks = [];

    for (const o of obs) {
      if (o.supported) supportedCount++;
      if (o.countsForIndependentMastery && o.correct) independentSuccesses.push(o);
      if (o.eligibleCheck) eligibleChecks.push(o);
    }

    const lastObs = obs.length ? obs[obs.length - 1] : null;
    const lastEligible = eligibleChecks.length ? eligibleChecks[eligibleChecks.length - 1] : null;

    const latestIsCorrect = lastEligible !== null && lastEligible.correct === true;
    const hasDelayedPair = independentSuccesses.length >= 2
      && (independentSuccesses[independentSuccesses.length - 1].atMs - independentSuccesses[0].atMs) >= minDelayMs;

    let level = 0;
    if (latestIsCorrect && hasDelayedPair) {
      level = 4;
    } else if (supportedCount >= 1 || independentSuccesses.length >= 1) {
      level = 3;
    }

    const cat = catalog instanceof Map ? catalog.get(skillId) : null;
    const entry = {
      skillId,
      level,
      supportedCount,
      independentSuccesses: independentSuccesses.length,
      lastAt: lastObs?.at ?? null,
      lastCorrect: lastEligible ? lastEligible.correct : null,
    };
    if (cat) {
      entry.title = cat.title;
      entry.chapterId = cat.chapterId;
      entry.description = cat.description;
    }
    result.set(skillId, entry);
  }

  return result;
}

/**
 * Pure Daily Practice lift planner for skills needing a practice check.
 *
 * - Level 0 attempted & missed / unresolved (`lastCorrect === false || lastAt != null`):
 *   lifted immediately (`retry-check`) so an unresolved episode or "I don't know"
 *   actually gets revisited in Daily Practice. Untouched Level 0 skills are not lifted.
 * - Level 3 with `independentSuccesses === 0` (episode-only so far): lifted immediately (`first-independent`).
 * - Level 3 with `lastCorrect === false` (missed latest check): lifted (`retry-check`).
 * - Level 3 with `independentSuccesses >= 1` and `lastCorrect === true`: lifted ONLY once
 *   `now - lastAt >= reaskDays` days have elapsed (`confirm-mastery`), respecting the 2-day spacing rule.
 * - Level 4 (mastered) skills are not lifted.
 *
 * @param {Map<string, object>} projection Output of `skillProjection()`.
 * @param {{ now?: Date|string|number, reaskDays?: number }} [opts]
 * @returns {Array<{ skillId: string, priority: 'normal+', reason: 'first-independent'|'retry-check'|'confirm-mastery' }>}
 */
export function skillPracticeLifts(projection, {
  now = new Date(),
  reaskDays = DEFAULT_REASK_DAYS,
} = {}) {
  if (!(projection instanceof Map) || projection.size === 0) return [];
  const nowMs = now instanceof Date ? now.getTime() : parseMs(now);
  const minDelayMs = Math.max(0, Number(reaskDays) || DEFAULT_REASK_DAYS) * DAY_MS;
  const out = [];

  for (const entry of projection.values()) {
    if (!entry) continue;
    if (entry.level === 0) {
      if (entry.lastCorrect === false || entry.lastAt != null) {
        out.push({ skillId: entry.skillId, priority: 'normal+', reason: 'retry-check' });
      }
      continue;
    }
    if (entry.level !== 3) continue;
    if (entry.independentSuccesses === 0) {
      out.push({ skillId: entry.skillId, priority: 'normal+', reason: 'first-independent' });
      continue;
    }
    if (entry.lastCorrect === false) {
      out.push({ skillId: entry.skillId, priority: 'normal+', reason: 'retry-check' });
      continue;
    }
    const lastMs = parseMs(entry.lastAt);
    if (!lastMs || (nowMs - lastMs) >= minDelayMs) {
      out.push({ skillId: entry.skillId, priority: 'normal+', reason: 'confirm-mastery' });
    }
  }

  return out;
}

/**
 * Pure learner/parent summary model for a course's Skills card & sheet.
 *
 * @param {Map<string, object>} projection Output of `skillProjection()`.
 * @param {{ now?: Date|string|number, reaskDays?: number }} [opts]
 * @returns {{ show: boolean, total: number, mastered: number, practising: number, notStarted: number, dueNow: number, nextCheckDays: number|null, items: Array<object> }}
 */
export function skillsCardSummary(projection, {
  now = new Date(),
  reaskDays = DEFAULT_REASK_DAYS,
} = {}) {
  if (!(projection instanceof Map) || projection.size === 0) {
    return { show: false, total: 0, mastered: 0, practising: 0, notStarted: 0, dueNow: 0, nextCheckDays: null, items: [] };
  }
  const nowMs = now instanceof Date ? now.getTime() : parseMs(now);
  const minDelayMs = Math.max(0, Number(reaskDays) || DEFAULT_REASK_DAYS) * DAY_MS;

  let mastered = 0;
  let practising = 0;
  let notStarted = 0;
  let dueNow = 0;
  let nextCheckDays = null;
  const items = [];

  for (const entry of projection.values()) {
    if (!entry) continue;
    let statusLabel = 'Not started';
    let hintText = 'Not yet demonstrated in a lesson or practice check.';
    let daysUntilNextCheck = null;

    if (entry.level === 4) {
      mastered++;
      statusLabel = 'Mastered';
      hintText = 'Confirmed independently across separate days.';
    } else if (entry.level === 3) {
      practising++;
      statusLabel = 'Practising';
      if (entry.independentSuccesses === 0) {
        dueNow++;
        daysUntilNextCheck = 0;
        hintText = 'Practised with guidance — ready for an independent practice check.';
      } else if (entry.lastCorrect === false) {
        dueNow++;
        daysUntilNextCheck = 0;
        hintText = 'Last check missed — ready for a fresh check in practice.';
      } else {
        const lastMs = parseMs(entry.lastAt);
        const remMs = lastMs ? Math.max(0, (lastMs + minDelayMs) - nowMs) : 0;
        daysUntilNextCheck = remMs > 0 ? Math.ceil(remMs / DAY_MS) : 0;
        if (daysUntilNextCheck === 0) {
          dueNow++;
          hintText = 'Ready for a delayed check in today’s practice to confirm mastery.';
        } else {
          if (nextCheckDays === null || daysUntilNextCheck < nextCheckDays) nextCheckDays = daysUntilNextCheck;
          hintText = `Independent check passed — next check in ${daysUntilNextCheck} ${daysUntilNextCheck === 1 ? 'day' : 'days'} to confirm mastery.`;
        }
      }
    } else if (entry.lastCorrect === false || entry.lastAt != null) {
      practising++;
      dueNow++;
      daysUntilNextCheck = 0;
      statusLabel = 'Needs practice';
      hintText = 'Tried in a lesson — ready for a fresh check in daily practice.';
    } else {
      notStarted++;
    }

    items.push({
      ...entry,
      statusLabel,
      hintText,
      daysUntilNextCheck,
    });
  }

  return {
    show: items.length > 0,
    total: items.length,
    mastered,
    practising,
    notStarted,
    dueNow,
    nextCheckDays,
    items,
  };
}
