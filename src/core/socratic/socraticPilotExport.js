/**
 * socraticPilotExport.js — Pure, browser- and Node-compatible Stage 2 pilot
 * telemetry & blind educator scoring processor for `socratic-tutor@1`.
 *
 * Ingests exported learner profile logs (`calibrationEvents` + `questionAttempts`)
 * and generates three study artifacts:
 *  1. `pilot-outcomes-summary` (.md / .csv): compares `repairMode: "socratic"` vs
 *     `"direct-baseline"` on returnCheckPassed, detour completion vs opt-out,
 *     Temporary Working Model cap-hit breakdown by cutoffReason, time-on-repair,
 *     and >= 2-day delayed standalone retention/transfer.
 *  2. `blind-teacher-scoring-sheet` (.csv / .md): randomized, anonymized written
 *     pairs/triples (Plain-Language Discovery vs Formal Explanation Builder +
 *     Delayed Independent Exam Writing) with ALL automated scores/flags stripped
 *     and teacher rating columns appended.
 *  3. `policy-calibration-audit` (.md): hint-ladder step distributions,
 *     burdenDetector trigger frequencies (flagging potential fast-learner false
 *     positives), and edge-case twist delivery vs suppression counts by reason.
 *
 * Zero Node imports, zero DOM access, zero subject-specific branches.
 */

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// ---------------------------------------------------------------- Seeded PRNG & CSV

function mulberry32(seed) {
  let a = (Number(seed) >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle(items, seed) {
  const arr = [...items];
  const rand = mulberry32(seed);
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const s = String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function toCsv(headers, rows) {
  const lines = [headers.map(csvEscape).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => csvEscape(row[h])).join(','));
  }
  return lines.join('\n') + '\n';
}

function mdEscapeCell(value) {
  if (value === null || value === undefined || value === '') return '—';
  return String(value).replace(/\|/g, '\\|').replace(/\r?\n+/g, ' ').trim();
}

function parseDayNumber(dayOrIso) {
  if (!dayOrIso) return null;
  const s = String(dayOrIso);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) {
    return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000);
  }
  const t = Date.parse(s);
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86400000);
}

function parseMs(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const t = Date.parse(String(v || ''));
  return Number.isFinite(t) ? t : 0;
}

function median(values) {
  const nums = values.filter((n) => typeof n === 'number' && Number.isFinite(n)).sort((a, b) => a - b);
  if (!nums.length) return null;
  const mid = Math.floor(nums.length / 2);
  return nums.length % 2 === 1 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

function mean(values) {
  const nums = values.filter((n) => typeof n === 'number' && Number.isFinite(n));
  if (!nums.length) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

function pct(num, den) {
  if (!den) return 'n/a';
  return `${((num / den) * 100).toFixed(1)}% (${num}/${den})`;
}

function fmtSec(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return 'n/a';
  return `${(ms / 1000).toFixed(1)}s`;
}

// ---------------------------------------------------------------- Input Normalization

/**
 * Normalizes exported learner profile logs into an array of
 * `{ profileId, calibrationEvents, questionAttempts }`.
 */
export function normalizePilotExportInput(input) {
  if (!input) return [];
  const rawList = Array.isArray(input)
    ? input
    : (Array.isArray(input.profiles)
      ? input.profiles
      : (Array.isArray(input.learners) ? input.learners : [input]));

  const byProfile = new Map();
  let anonIdx = 0;

  for (const item of rawList) {
    if (!isObj(item)) continue;
    const calEvents = Array.isArray(item.calibrationEvents) ? item.calibrationEvents : [];
    const attempts = Array.isArray(item.questionAttempts) ? item.questionAttempts : [];

    // Support flat combined exports where events carry individual profileIds
    const inferredProfile = item.profileId || item.learnerId || item.id || null;
    if (inferredProfile) {
      const pid = String(inferredProfile);
      const bucket = byProfile.get(pid) || { profileId: pid, calibrationEvents: [], questionAttempts: [] };
      bucket.calibrationEvents.push(...calEvents);
      bucket.questionAttempts.push(...attempts);
      byProfile.set(pid, bucket);
      continue;
    }

    // Group events/attempts by their own profileId if present
    let groupedAny = false;
    for (const ev of calEvents) {
      const pid = String(ev?.profileId || `learner-${anonIdx + 1}`);
      groupedAny = true;
      const bucket = byProfile.get(pid) || { profileId: pid, calibrationEvents: [], questionAttempts: [] };
      bucket.calibrationEvents.push(ev);
      byProfile.set(pid, bucket);
    }
    for (const att of attempts) {
      const pid = String(att?.profileId || `learner-${anonIdx + 1}`);
      groupedAny = true;
      const bucket = byProfile.get(pid) || { profileId: pid, calibrationEvents: [], questionAttempts: [] };
      bucket.questionAttempts.push(att);
      byProfile.set(pid, bucket);
    }
    if (!groupedAny) {
      anonIdx += 1;
      const pid = `learner-${anonIdx}`;
      byProfile.set(pid, { profileId: pid, calibrationEvents: [], questionAttempts: [] });
    }
  }

  return [...byProfile.values()];
}

function unwrapEvent(ev) {
  if (!isObj(ev)) return null;
  const data = isObj(ev.data) ? ev.data : ev;
  return {
    kind: ev.kind || data.kind || null,
    eventKey: ev.eventKey || null,
    at: ev.at || data.at || null,
    localDay: data.localDay || ev.localDay || null,
    data,
  };
}

function extractAttemptText(att) {
  if (!isObj(att)) return '';
  if (typeof att.writtenResponse === 'string' && att.writtenResponse.trim()) return att.writtenResponse.trim();
  if (typeof att.answerText === 'string' && att.answerText.trim()) return att.answerText.trim();
  if (typeof att.response === 'string' && att.response.trim()) return att.response.trim();
  if (isObj(att.response)) {
    if (typeof att.response.text === 'string' && att.response.text.trim()) return att.response.text.trim();
    if (typeof att.response.answer === 'string' && att.response.answer.trim()) return att.response.answer.trim();
  }
  return '';
}

function extractAttemptSkills(att) {
  if (!isObj(att)) return [];
  if (Array.isArray(att.skills)) return att.skills.filter((s) => typeof s === 'string' && s);
  if (typeof att.skillId === 'string' && att.skillId) return [att.skillId];
  return [];
}

// ---------------------------------------------------------------- Artifact 1: Pilot Outcomes Summary

function initArmStats(repairMode) {
  return {
    repairMode,
    sessions: 0,
    uniqueLearners: new Set(),
    returnCheckEligible: 0,
    returnCheckPassed: 0,
    detourInitiated: 0,
    detourCompleted: 0,
    optOutSessions: 0,
    optOutCounts: {},
    workingModelSessions: 0,
    workingModelEvents: 0,
    workingModelByCutoffReason: {},
    elapsedMsList: [],
    turnsList: [],
    delayedRetentionEligible: 0,
    delayedRetentionPassed: 0,
    delayedTransferEligible: 0,
    delayedTransferPassed: 0,
  };
}

function finalizeArmStats(st) {
  return {
    repairMode: st.repairMode,
    sessions: st.sessions,
    uniqueLearners: st.uniqueLearners.size,
    returnCheckEligible: st.returnCheckEligible,
    returnCheckPassed: st.returnCheckPassed,
    returnCheckPassRate: st.returnCheckEligible ? st.returnCheckPassed / st.returnCheckEligible : null,
    detourInitiated: st.detourInitiated,
    detourCompleted: st.detourCompleted,
    detourCompletionRate: st.detourInitiated ? st.detourCompleted / st.detourInitiated : null,
    optOutSessions: st.optOutSessions,
    optOutRate: st.sessions ? st.optOutSessions / st.sessions : null,
    optOutCounts: st.optOutCounts,
    workingModelSessions: st.workingModelSessions,
    workingModelEvents: st.workingModelEvents,
    workingModelRate: st.sessions ? st.workingModelSessions / st.sessions : null,
    workingModelByCutoffReason: st.workingModelByCutoffReason,
    meanTimeOnRepairMs: mean(st.elapsedMsList),
    medianTimeOnRepairMs: median(st.elapsedMsList),
    meanTurns: mean(st.turnsList),
    delayedRetentionEligible: st.delayedRetentionEligible,
    delayedRetentionPassed: st.delayedRetentionPassed,
    delayedRetentionRate: st.delayedRetentionEligible ? st.delayedRetentionPassed / st.delayedRetentionEligible : null,
    delayedTransferEligible: st.delayedTransferEligible,
    delayedTransferPassed: st.delayedTransferPassed,
    delayedTransferRate: st.delayedTransferEligible ? st.delayedTransferPassed / st.delayedTransferEligible : null,
  };
}

/**
 * Compares `repairMode: "socratic"` vs `repairMode: "direct-baseline"` across
 * Stage 2 pilot logs, including `>= 2`-day delayed standalone retention/transfer.
 */
export function computePilotOutcomes(profiles, { delayedMinDays = 2 } = {}) {
  const arms = new Map([
    ['socratic', initArmStats('socratic')],
    ['direct-baseline', initArmStats('direct-baseline')],
  ]);
  const masteryStats = {
    sessions: 0,
    uniqueLearners: new Set(),
    formalBuilderCompleted: 0,
    formalBuilderSkipped: 0,
    meanElapsedMs: null,
    _elapsed: [],
  };

  for (const prof of profiles) {
    const pid = prof.profileId;
    const events = (prof.calibrationEvents || []).map(unwrapEvent).filter(Boolean);
    const attempts = (prof.questionAttempts || []).filter(isObj);

    // Map sessionRunId -> working-model hostItemIds and cutoffReasons
    const twmByRun = new Map();
    for (const ev of events) {
      if (ev.kind !== 'socratic-working-model') continue;
      const runId = ev.data.sessionRunId || '';
      if (!twmByRun.has(runId)) twmByRun.set(runId, []);
      twmByRun.get(runId).push(ev.data);
    }

    for (const ev of events) {
      if (ev.kind !== 'socratic-session-audit') continue;
      const d = ev.data;
      const mode = d.mode || 'remediation';
      if (mode === 'mastery') {
        masteryStats.sessions += 1;
        masteryStats.uniqueLearners.add(pid);
        masteryStats.formalBuilderCompleted += Number(d.formalBuilderCompleted) || 0;
        masteryStats.formalBuilderSkipped += Number(d.formalBuilderSkipped) || 0;
        if (typeof d.elapsedMs === 'number') masteryStats._elapsed.push(d.elapsedMs);
        continue;
      }

      const repairMode = d.repairMode === 'direct-baseline' ? 'direct-baseline' : 'socratic';
      if (!arms.has(repairMode)) arms.set(repairMode, initArmStats(repairMode));
      const arm = arms.get(repairMode);

      arm.sessions += 1;
      arm.uniqueLearners.add(pid);
      if (typeof d.elapsedMs === 'number' && Number.isFinite(d.elapsedMs)) arm.elapsedMsList.push(d.elapsedMs);
      if (typeof d.turnsTaken === 'number' && Number.isFinite(d.turnsTaken)) arm.turnsList.push(d.turnsTaken);

      if (d.returnCheckPassed !== null && d.returnCheckPassed !== undefined) {
        arm.returnCheckEligible += 1;
        if (d.returnCheckPassed === true) arm.returnCheckPassed += 1;
      }

      const optOuts = Array.isArray(d.optOuts) ? d.optOuts.filter(Boolean) : [];
      const hadTakeawayOptOut = optOuts.includes('show-takeaway-and-return');
      if (optOuts.length > 0) {
        arm.optOutSessions += 1;
        for (const o of optOuts) {
          arm.optOutCounts[o] = (arm.optOutCounts[o] || 0) + 1;
        }
      }

      const detours = Array.isArray(d.detourNodesVisited) ? d.detourNodesVisited.filter(Boolean) : [];
      if (detours.length > 0) {
        arm.detourInitiated += 1;
        if (d.returnCheckPassed === true && !hadTakeawayOptOut) {
          arm.detourCompleted += 1;
        }
      }

      const twms = Array.isArray(d.workingModelsUsed) && d.workingModelsUsed.length
        ? d.workingModelsUsed
        : (twmByRun.get(d.sessionRunId || '') || []);
      if (twms.length > 0) {
        arm.workingModelSessions += 1;
        arm.workingModelEvents += twms.length;
        for (const w of twms) {
          const reason = String(w?.cutoffReason || 'unspecified');
          arm.workingModelByCutoffReason[reason] = (arm.workingModelByCutoffReason[reason] || 0) + 1;
        }
      }

      // >= 2-day delayed standalone question retention & transfer
      const sessionDay = parseDayNumber(d.localDay || ev.localDay || d.at || ev.at);
      const entrySkill = d.entrySkillId;
      const runTwms = twmByRun.get(d.sessionRunId || '') || [];
      const hostItemId = d.hostItemId || runTwms[0]?.hostItemId || null;

      if (sessionDay !== null && entrySkill) {
        const delayedMatches = attempts.filter((att) => {
          if (att.firstTry === false) return false;
          if (att.unassisted === false) return false;
          const skills = extractAttemptSkills(att);
          if (!skills.includes(entrySkill)) return false;
          const attDay = parseDayNumber(att.localDay || att.at);
          return attDay !== null && (attDay - sessionDay) >= delayedMinDays;
        });

        for (const att of delayedMatches) {
          const passed = att.correct === true || (typeof att.score === 'number' && typeof att.maxScore === 'number' && att.maxScore > 0 && att.score >= att.maxScore);
          arm.delayedRetentionEligible += 1;
          if (passed) arm.delayedRetentionPassed += 1;

          const qId = att.questionId || att.itemId || att.questionKey || null;
          const isTransfer = Boolean(att.isTransfer === true || (hostItemId && qId && !String(qId).endsWith(String(hostItemId))));
          if (isTransfer) {
            arm.delayedTransferEligible += 1;
            if (passed) arm.delayedTransferPassed += 1;
          }
        }
      }
    }
  }

  const armSummaries = [...arms.values()].map(finalizeArmStats);
  const allCutoffReasons = [...new Set(
    armSummaries.flatMap((a) => Object.keys(a.workingModelByCutoffReason)),
  )].sort();

  const csvHeaders = [
    'repair_mode',
    'sessions',
    'unique_learners',
    'return_check_passed',
    'return_check_eligible',
    'return_check_pass_rate',
    'detour_completed',
    'detour_initiated',
    'detour_completion_rate',
    'opt_out_sessions',
    'opt_out_rate',
    'working_model_sessions',
    'working_model_rate',
    'median_time_on_repair_ms',
    'mean_time_on_repair_ms',
    'delayed_retention_passed',
    'delayed_retention_eligible',
    'delayed_retention_rate',
    'delayed_transfer_passed',
    'delayed_transfer_eligible',
    'delayed_transfer_rate',
    ...allCutoffReasons.map((r) => `twm_cutoff_${r.replace(/[^a-z0-9]+/gi, '_')}`),
  ];

  const csvRows = armSummaries.map((a) => {
    const row = {
      repair_mode: a.repairMode,
      sessions: a.sessions,
      unique_learners: a.uniqueLearners,
      return_check_passed: a.returnCheckPassed,
      return_check_eligible: a.returnCheckEligible,
      return_check_pass_rate: a.returnCheckPassRate === null ? '' : a.returnCheckPassRate.toFixed(4),
      detour_completed: a.detourCompleted,
      detour_initiated: a.detourInitiated,
      detour_completion_rate: a.detourCompletionRate === null ? '' : a.detourCompletionRate.toFixed(4),
      opt_out_sessions: a.optOutSessions,
      opt_out_rate: a.optOutRate === null ? '' : a.optOutRate.toFixed(4),
      working_model_sessions: a.workingModelSessions,
      working_model_rate: a.workingModelRate === null ? '' : a.workingModelRate.toFixed(4),
      median_time_on_repair_ms: a.medianTimeOnRepairMs === null ? '' : Math.round(a.medianTimeOnRepairMs),
      mean_time_on_repair_ms: a.meanTimeOnRepairMs === null ? '' : Math.round(a.meanTimeOnRepairMs),
      delayed_retention_passed: a.delayedRetentionPassed,
      delayed_retention_eligible: a.delayedRetentionEligible,
      delayed_retention_rate: a.delayedRetentionRate === null ? '' : a.delayedRetentionRate.toFixed(4),
      delayed_transfer_passed: a.delayedTransferPassed,
      delayed_transfer_eligible: a.delayedTransferEligible,
      delayed_transfer_rate: a.delayedTransferRate === null ? '' : a.delayedTransferRate.toFixed(4),
    };
    for (const r of allCutoffReasons) {
      row[`twm_cutoff_${r.replace(/[^a-z0-9]+/gi, '_')}`] = a.workingModelByCutoffReason[r] || 0;
    }
    return row;
  });

  const mdLines = [
    '# Stage 2 Pilot Outcomes Summary (`socratic` vs. `direct-baseline`)',
    '',
    `Profiles ingested: **${profiles.length}** | Delayed retention window: **>= ${delayedMinDays} calendar days**`,
    '',
    '## Remediation Arm Comparison',
    '',
    '| Metric | `socratic` | `direct-baseline` |',
    '| --- | --- | --- |',
  ];
  const soc = armSummaries.find((a) => a.repairMode === 'socratic') || finalizeArmStats(initArmStats('socratic'));
  const base = armSummaries.find((a) => a.repairMode === 'direct-baseline') || finalizeArmStats(initArmStats('direct-baseline'));

  mdLines.push(`| Remediation sessions (unique learners) | ${soc.sessions} (${soc.uniqueLearners}) | ${base.sessions} (${base.uniqueLearners}) |`);
  mdLines.push(`| Return-to-lesson pass rate (\`returnCheckPassed\`) | ${pct(soc.returnCheckPassed, soc.returnCheckEligible)} | ${pct(base.returnCheckPassed, base.returnCheckEligible)} |`);
  mdLines.push(`| Detour completion rate | ${pct(soc.detourCompleted, soc.detourInitiated)} | ${pct(base.detourCompleted, base.detourInitiated)} |`);
  mdLines.push(`| Session opt-out rate | ${pct(soc.optOutSessions, soc.sessions)} | ${pct(base.optOutSessions, base.sessions)} |`);
  mdLines.push(`| Temporary Working Model cap-hit rate | ${pct(soc.workingModelSessions, soc.sessions)} | ${pct(base.workingModelSessions, base.sessions)} |`);
  mdLines.push(`| Time on repair (median / mean) | ${fmtSec(soc.medianTimeOnRepairMs)} / ${fmtSec(soc.meanTimeOnRepairMs)} | ${fmtSec(base.medianTimeOnRepairMs)} / ${fmtSec(base.meanTimeOnRepairMs)} |`);
  mdLines.push(`| >= ${delayedMinDays}-day delayed standalone retention | ${pct(soc.delayedRetentionPassed, soc.delayedRetentionEligible)} | ${pct(base.delayedRetentionPassed, base.delayedRetentionEligible)} |`);
  mdLines.push(`| >= ${delayedMinDays}-day delayed standalone transfer | ${pct(soc.delayedTransferPassed, soc.delayedTransferEligible)} | ${pct(base.delayedTransferPassed, base.delayedTransferEligible)} |`);

  mdLines.push('', '## Temporary Working Model Cap-Hit Breakdown by `cutoffReason`', '');
  if (allCutoffReasons.length) {
    mdLines.push('| `cutoffReason` | `socratic` | `direct-baseline` |');
    mdLines.push('| --- | --- | --- |');
    for (const r of allCutoffReasons) {
      mdLines.push(`| \`${r}\` | ${soc.workingModelByCutoffReason[r] || 0} | ${base.workingModelByCutoffReason[r] || 0} |`);
    }
  } else {
    mdLines.push('_No Temporary Working Model cutoffs recorded._');
  }

  mdLines.push('', '## Opt-Out Breakdown', '');
  const allOptOuts = [...new Set([...Object.keys(soc.optOutCounts), ...Object.keys(base.optOutCounts)])].sort();
  if (allOptOuts.length) {
    mdLines.push('| Opt-Out Action | `socratic` | `direct-baseline` |');
    mdLines.push('| --- | --- | --- |');
    for (const o of allOptOuts) {
      mdLines.push(`| \`${o}\` | ${soc.optOutCounts[o] || 0} | ${base.optOutCounts[o] || 0} |`);
    }
  } else {
    mdLines.push('_No learner opt-outs recorded._');
  }

  if (masteryStats.sessions > 0) {
    mdLines.push('', '## Mode 2 Mastery Sessions (Contextual)', '');
    mdLines.push(`- Mastery sessions: **${masteryStats.sessions}** across **${masteryStats.uniqueLearners.size}** learner(s)`);
    mdLines.push(`- Formal Explanation Builder completed: **${masteryStats.formalBuilderCompleted}** | skipped: **${masteryStats.formalBuilderSkipped}**`);
    mdLines.push(`- Mean Mastery session time: **${fmtSec(mean(masteryStats._elapsed))}**`);
  }

  return {
    data: {
      profileCount: profiles.length,
      delayedMinDays,
      arms: armSummaries,
      mastery: {
        sessions: masteryStats.sessions,
        uniqueLearners: masteryStats.uniqueLearners.size,
        formalBuilderCompleted: masteryStats.formalBuilderCompleted,
        formalBuilderSkipped: masteryStats.formalBuilderSkipped,
        meanElapsedMs: mean(masteryStats._elapsed),
      },
    },
    csv: toCsv(csvHeaders, csvRows),
    markdown: mdLines.join('\n') + '\n',
  };
}

// ---------------------------------------------------------------- Artifact 2: Blind Teacher Scoring Sheet

export const BLIND_TEACHER_SCORING_COLUMNS = Object.freeze([
  'blind_item_id',
  'anon_student_id',
  'skill_id',
  'plain_language_discovery_response',
  'formal_explanation_builder_response',
  'delayed_independent_exam_writing',
  'conceptual_accuracy_0_3',
  'exam_readiness_0_3',
  'rubric_fairness_1_5',
  'preserves_student_reasoning_bool',
  'rote_memorization_risk_bool',
]);

/**
 * Extracts randomized, anonymized student written pairs/triples for blind
 * educator grading, strictly stripping ALL automated scores, flags,
 * confidence values, misconception IDs, and experimental condition labels.
 */
export function extractBlindTeacherScoringSheet(profiles, { seed = 20261215, delayedMinDays = 2 } = {}) {
  // Deterministic anonymized student pseudonyms (never derived linearly from input order)
  const profileIds = [...new Set(profiles.map((p) => p.profileId))].sort();
  const shuffledPids = seededShuffle(profileIds, seed ^ 0x51a7b3);
  const anonIdMap = new Map(
    shuffledPids.map((pid, idx) => [pid, `S-${String(idx + 1).padStart(2, '0')}`]),
  );

  const candidates = [];

  for (const prof of profiles) {
    const pid = prof.profileId;
    const events = (prof.calibrationEvents || []).map(unwrapEvent).filter(Boolean);
    const attempts = (prof.questionAttempts || []).filter(isObj);

    // Collect delayed independent exam free-text writings indexed by skillId
    const examWritingBySkill = new Map();
    for (const att of attempts) {
      const txt = extractAttemptText(att);
      if (!txt) continue;
      if (att.unassisted === false) continue;
      const attDay = parseDayNumber(att.localDay || att.at);
      for (const sid of extractAttemptSkills(att)) {
        if (!examWritingBySkill.has(sid)) examWritingBySkill.set(sid, []);
        examWritingBySkill.get(sid).push({ text: txt, day: attDay, atMs: parseMs(att.at) });
      }
    }

    // Collect plain-language discovery + formal-builder pairs per (sessionRunId, skillId)
    const pairs = new Map();
    const upsertPair = (key, meta) => {
      const existing = pairs.get(key) || {
        profileId: pid,
        sessionRunId: meta.sessionRunId || null,
        repairMode: meta.repairMode || null,
        skillId: meta.skillId,
        day: meta.day ?? null,
        plainLanguageResponse: '',
        formalBuilderResponse: '',
      };
      if (meta.plainLanguageResponse && !existing.plainLanguageResponse) {
        existing.plainLanguageResponse = String(meta.plainLanguageResponse).trim();
      }
      if (meta.formalBuilderResponse && !existing.formalBuilderResponse) {
        existing.formalBuilderResponse = String(meta.formalBuilderResponse).trim();
      }
      if (existing.day === null && meta.day !== null) existing.day = meta.day;
      if (!existing.repairMode && meta.repairMode) existing.repairMode = meta.repairMode;
      pairs.set(key, existing);
    };

    for (const ev of events) {
      const d = ev.data;
      const day = parseDayNumber(d.localDay || ev.localDay || d.at || ev.at);
      if (ev.kind === 'socratic-written-response' && d.skillId) {
        const key = `${d.sessionRunId || ev.eventKey || 'run'}::${d.skillId}`;
        upsertPair(key, {
          sessionRunId: d.sessionRunId,
          repairMode: d.repairMode,
          skillId: d.skillId,
          day,
          plainLanguageResponse: d.plainLanguageResponse || d.plainText || '',
          formalBuilderResponse: d.formalBuilderResponse || d.formalText || '',
        });
      } else if (ev.kind === 'socratic-session-audit' && Array.isArray(d.writtenResponses)) {
        for (const wr of d.writtenResponses) {
          if (!wr?.skillId) continue;
          const key = `${d.sessionRunId || ev.eventKey || 'run'}::${wr.skillId}`;
          upsertPair(key, {
            sessionRunId: d.sessionRunId,
            repairMode: d.repairMode,
            skillId: wr.skillId,
            day,
            plainLanguageResponse: wr.plainLanguageResponse || wr.plainText || '',
            formalBuilderResponse: wr.formalBuilderResponse || wr.formalText || '',
          });
        }
      }
    }

    // Match each written pair with the learner's delayed (>= delayedMinDays) exam writing if available
    const usedDelayedSkills = new Set();
    for (const pair of pairs.values()) {
      if (!pair.plainLanguageResponse && !pair.formalBuilderResponse) continue;
      const writings = examWritingBySkill.get(pair.skillId) || [];
      const delayed = writings
        .filter((w) => pair.day === null || w.day === null || (w.day - pair.day) >= delayedMinDays)
        .sort((a, b) => a.atMs - b.atMs);
      const examText = delayed[0]?.text || '';
      if (examText) usedDelayedSkills.add(pair.skillId);

      candidates.push({
        _profileId: pid,
        _sessionRunId: pair.sessionRunId,
        _repairMode: pair.repairMode,
        anon_student_id: anonIdMap.get(pid),
        skill_id: pair.skillId,
        plain_language_discovery_response: pair.plainLanguageResponse,
        formal_explanation_builder_response: pair.formalBuilderResponse,
        delayed_independent_exam_writing: examText,
      });
    }

    // Include standalone delayed exam writings that had no formal-builder pair
    for (const [sid, writings] of examWritingBySkill.entries()) {
      if (usedDelayedSkills.has(sid) || !writings.length) continue;
      const latest = [...writings].sort((a, b) => b.atMs - a.atMs)[0];
      candidates.push({
        _profileId: pid,
        _sessionRunId: null,
        _repairMode: null,
        anon_student_id: anonIdMap.get(pid),
        skill_id: sid,
        plain_language_discovery_response: '',
        formal_explanation_builder_response: '',
        delayed_independent_exam_writing: latest.text,
      });
    }
  }

  // Deterministic sort before shuffle so output order is invariant to file load order
  candidates.sort((a, b) =>
    `${a._profileId}|${a.skill_id}|${a.plain_language_discovery_response}|${a.formal_explanation_builder_response}`
      .localeCompare(`${b._profileId}|${b.skill_id}|${b.plain_language_discovery_response}|${b.formal_explanation_builder_response}`),
  );
  const randomized = seededShuffle(candidates, seed);

  const blindRows = [];
  const keyRows = [];
  randomized.forEach((item, idx) => {
    const blindId = `BLIND-${String(idx + 1).padStart(3, '0')}`;
    blindRows.push({
      blind_item_id: blindId,
      anon_student_id: item.anon_student_id,
      skill_id: item.skill_id,
      plain_language_discovery_response: item.plain_language_discovery_response,
      formal_explanation_builder_response: item.formal_explanation_builder_response,
      delayed_independent_exam_writing: item.delayed_independent_exam_writing,
      conceptual_accuracy_0_3: '',
      exam_readiness_0_3: '',
      rubric_fairness_1_5: '',
      preserves_student_reasoning_bool: '',
      rote_memorization_risk_bool: '',
    });
    keyRows.push({
      blind_item_id: blindId,
      anon_student_id: item.anon_student_id,
      profileId: item._profileId,
      sessionRunId: item._sessionRunId,
      repairMode: item._repairMode,
      skill_id: item.skill_id,
    });
  });

  const mdLines = [
    '# Blind Educator Scoring Sheet',
    '',
    '> **Blinding notice:** All automated scores, routing decisions, confidence ratings, hint counts, misconception tags, and study arm assignments have been stripped. Items are presented in randomized order with anonymized student IDs.',
    '',
    '## Rating Rubric Columns',
    '- `conceptual_accuracy_0_3`: 0 (incorrect) to 3 (conceptually complete & accurate)',
    '- `exam_readiness_0_3`: 0 (ungradable/vague) to 3 (full exam-ready standard phrasing)',
    '- `rubric_fairness_1_5`: 1 (unfair/over-rigid) to 5 (fair & faithful to scientific/domain reasoning)',
    '- `preserves_student_reasoning_bool`: `true` if the Formal Explanation Builder output preserves the student\'s own conceptual reasoning rather than replacing it blindly',
    '- `rote_memorization_risk_bool`: `true` if delayed exam writing shows rote keyword regurgitation without causal understanding',
    '',
  ];

  if (!blindRows.length) {
    mdLines.push('_No written student responses found in the ingested logs._');
  } else {
    mdLines.push('| Item | Student | Skill | Plain-Language Discovery Response | Formal Explanation Builder Response | Delayed Independent Exam Writing | `conceptual_accuracy_0_3` | `exam_readiness_0_3` | `rubric_fairness_1_5` | `preserves_student_reasoning_bool` | `rote_memorization_risk_bool` |');
    mdLines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const r of blindRows) {
      mdLines.push(`| ${r.blind_item_id} | ${r.anon_student_id} | \`${r.skill_id}\` | ${mdEscapeCell(r.plain_language_discovery_response)} | ${mdEscapeCell(r.formal_explanation_builder_response)} | ${mdEscapeCell(r.delayed_independent_exam_writing)} |  |  |  |  |  |`);
    }
  }

  return {
    rows: blindRows,
    csv: toCsv(BLIND_TEACHER_SCORING_COLUMNS, blindRows),
    markdown: mdLines.join('\n') + '\n',
    keyRows,
  };
}

// ---------------------------------------------------------------- Artifact 3: Policy Calibration Audit

/**
 * Summarizes hint-ladder step distributions, `burdenDetector` trigger
 * frequencies (flagging potential fast-learner false positives), and edge-case
 * twist delivery vs suppression counts by reason.
 */
export function computePolicyCalibrationAudit(profiles) {
  const hintStepCounts = {
    focusCue: 0,
    concreteScaffold: 0,
    conciseExplanation: 0,
    approachableCheck: 0,
  };
  const sessionHintBuckets = { '0': 0, '1': 0, '2': 0, '3+': 0 };
  let totalHintEscalations = 0;

  const burdenCounts = {};
  const fastLearnerFalsePositives = [];

  let twistsDelivered = 0;
  let twistsSuppressed = 0;
  const twistSuppressionReasons = {};
  let totalSessionsAudited = 0;

  for (const prof of profiles) {
    const pid = prof.profileId;
    const events = (prof.calibrationEvents || []).map(unwrapEvent).filter(Boolean);
    const attempts = (prof.questionAttempts || []).filter(isObj);

    const evidenceByRun = new Map();
    for (const ev of events) {
      if (ev.kind === 'socratic-evidence') {
        const runId = ev.data.sessionRunId || '';
        if (!evidenceByRun.has(runId)) evidenceByRun.set(runId, []);
        evidenceByRun.get(runId).push(ev.data);
      }
    }

    for (const ev of events) {
      if (ev.kind !== 'socratic-session-audit') continue;
      totalSessionsAudited += 1;
      const d = ev.data;
      const auditLog = Array.isArray(d.policyAuditLog) ? d.policyAuditLog : [];

      // Hint-ladder step distribution
      const esc = Number(d.hintEscalations) || 0;
      totalHintEscalations += esc;
      if (esc === 0) sessionHintBuckets['0'] += 1;
      else if (esc === 1) sessionHintBuckets['1'] += 1;
      else if (esc === 2) sessionHintBuckets['2'] += 1;
      else sessionHintBuckets['3+'] += 1;

      let loggedHintSteps = 0;
      for (const entry of auditLog) {
        if (!isObj(entry)) continue;
        if (entry.hintType && Object.prototype.hasOwnProperty.call(hintStepCounts, entry.hintType)) {
          hintStepCounts[entry.hintType] += 1;
          loggedHintSteps += 1;
        } else if (entry.rule === 'hint-ladder' && entry.step && Object.prototype.hasOwnProperty.call(hintStepCounts, entry.step)) {
          hintStepCounts[entry.step] += 1;
          loggedHintSteps += 1;
        } else if (entry.rule === 'just-tell-me-direct-explanation') {
          hintStepCounts.conciseExplanation += 1;
          loggedHintSteps += 1;
        }
      }
      // Infer monotonic ladder steps when only aggregate hintEscalations count was logged
      if (loggedHintSteps === 0 && esc > 0) {
        if (esc >= 1) hintStepCounts.focusCue += 1;
        if (esc >= 2) hintStepCounts.concreteScaffold += 1;
        if (esc >= 3) {
          hintStepCounts.conciseExplanation += 1;
          hintStepCounts.approachableCheck += 1;
        }
      }

      // Burden triggers + fast-learner false positive detection
      const rapidEvents = [];
      const seenRapidInLog = new Set();
      for (let i = 0; i < auditLog.length; i += 1) {
        const entry = auditLog[i];
        if (!isObj(entry)) continue;
        const isBurden = entry.rule === 'burden-detector'
          || entry.rule === 'rapid-guess'
          || entry.rule === 'repeated-dont-know'
          || entry.rule === 'abrupt-brevity-drop'
          || Boolean(entry.signal);
        if (!isBurden) continue;
        const sig = entry.signal || (entry.rule !== 'burden-detector' ? entry.rule : entry.type) || 'burden';
        burdenCounts[sig] = (burdenCounts[sig] || 0) + 1;

        if (sig === 'rapid-guess' || sig === 'rapid-response') {
          seenRapidInLog.add(sig);
          rapidEvents.push({ logIndex: i, skillId: entry.skillId || d.entrySkillId || null, signal: sig });
        }
      }
      // Also account for top-level burdenSignals when auditLog didn't list individual entries
      const loggedBurdenCount = Object.values(burdenCounts).reduce((a, b) => a + b, 0);
      if (Array.isArray(d.burdenSignals) && d.burdenSignals.length > 0 && rapidEvents.length === 0 && auditLog.every((e) => !e?.signal && e?.rule !== 'rapid-guess' && e?.rule !== 'burden-detector')) {
        for (const sig of d.burdenSignals) {
          burdenCounts[sig] = (burdenCounts[sig] || 0) + 1;
          if (sig === 'rapid-guess' || sig === 'rapid-response') {
            rapidEvents.push({ logIndex: -1, skillId: d.entrySkillId || null, signal: sig });
          }
        }
      }
      void loggedBurdenCount;

      // Fast-learner false-positive heuristic: rapid-guess followed immediately by unassisted pass
      if (rapidEvents.length > 0) {
        const runEvidence = evidenceByRun.get(d.sessionRunId || '') || [];
        const hasUnassistedMasteryInRun = runEvidence.some(
          (e) => e.countsForIndependentMastery === true || e.unassistedMasteryCheck === true,
        );
        const sessionMs = parseMs(d.at || ev.at);
        const hasImmediatePassAttempt = attempts.some((att) => {
          if (att.firstTry === false || att.unassisted === false || att.correct !== true) return false;
          const skills = extractAttemptSkills(att);
          if (d.entrySkillId && skills.length && !skills.includes(d.entrySkillId)) return false;
          const attMs = parseMs(att.at);
          return !sessionMs || !attMs || (attMs >= sessionMs && (attMs - sessionMs) <= 30 * 60 * 1000);
        });
        for (const re of rapidEvents) {
          const subsequentLogPass = re.logIndex >= 0 && auditLog.slice(re.logIndex + 1).some(
            (e) => e?.rule === 'unassisted-mastery-pass'
              || e?.event === 'UNASSISTED_CHECK_PASS'
              || (e?.rule === 'edge-case-twist-gate' && (e?.fired === true || e?.reason === 'burden-recovery-active')),
          );
          if (subsequentLogPass || hasUnassistedMasteryInRun || hasImmediatePassAttempt) {
            fastLearnerFalsePositives.push({
              profileId: pid,
              sessionRunId: d.sessionRunId || null,
              skillId: re.skillId,
              signal: re.signal,
              evidence: subsequentLogPass
                ? 'immediate-unassisted-pass-in-session'
                : (hasUnassistedMasteryInRun ? 'unassisted-mastery-evidence-in-run' : 'immediate-unassisted-standalone-pass'),
            });
          }
        }
      }

      // Edge-case twist delivery vs suppression by reason
      const twistLogs = auditLog.filter((e) => e?.rule === 'edge-case-twist-gate');
      if (twistLogs.length > 0) {
        for (const t of twistLogs) {
          if (t.fired === true) {
            twistsDelivered += 1;
          } else {
            twistsSuppressed += 1;
            const reason = String(t.reason || 'unspecified');
            twistSuppressionReasons[reason] = (twistSuppressionReasons[reason] || 0) + 1;
          }
        }
      } else {
        twistsDelivered += Number(d.deliveredTwists) || 0;
        const sup = Number(d.suppressedTwists) || 0;
        if (sup > 0) {
          twistsSuppressed += sup;
          twistSuppressionReasons.unspecified = (twistSuppressionReasons.unspecified || 0) + sup;
        }
      }
    }
  }

  const totalBurdenTriggers = Object.values(burdenCounts).reduce((a, b) => a + b, 0);
  const mdLines = [
    '# Stage 2 Policy Calibration Audit',
    '',
    `Audited sessions: **${totalSessionsAudited}** across **${profiles.length}** learner profile(s)`,
    '',
    '## 1. Hint-Ladder Step Distribution',
    '',
    `Total hint escalations recorded: **${totalHintEscalations}**`,
    '',
    '| Hint Ladder Step | Count |',
    '| --- | --- |',
    `| \`focusCue\` (Step 1) | ${hintStepCounts.focusCue} |`,
    `| \`concreteScaffold\` (Step 2) | ${hintStepCounts.concreteScaffold} |`,
    `| \`conciseExplanation\` (Step 3 / opt-out) | ${hintStepCounts.conciseExplanation} |`,
    `| \`approachableCheck\` (Step 3 verification) | ${hintStepCounts.approachableCheck} |`,
    '',
    '### Per-Session Hint Escalation Buckets',
    '',
    '| Escalations per Session | Sessions |',
    '| --- | --- |',
    `| 0 escalations | ${sessionHintBuckets['0']} |`,
    `| 1 escalation | ${sessionHintBuckets['1']} |`,
    `| 2 escalations | ${sessionHintBuckets['2']} |`,
    `| 3+ escalations | ${sessionHintBuckets['3+']} |`,
    '',
    '## 2. `burdenDetector` Trigger Frequencies & Fast-Learner False-Positive Audit',
    '',
    `Total burden triggers: **${totalBurdenTriggers}** | Potential fast-learner false positives flagged: **${fastLearnerFalsePositives.length}**`,
    '',
  ];

  const burdenEntries = Object.entries(burdenCounts).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (burdenEntries.length) {
    mdLines.push('| Burden Signal | Trigger Count |');
    mdLines.push('| --- | --- |');
    for (const [sig, count] of burdenEntries) {
      mdLines.push(`| \`${sig}\` | ${count} |`);
    }
  } else {
    mdLines.push('_No `burdenDetector` triggers recorded._');
  }

  if (fastLearnerFalsePositives.length) {
    mdLines.push('', '### Flagged Potential Fast-Learner False Positives', '');
    mdLines.push('| Session Run | Skill | Signal | Follow-Up Evidence |');
    mdLines.push('| --- | --- | --- | --- |');
    for (const fp of fastLearnerFalsePositives) {
      mdLines.push(`| \`${fp.sessionRunId || 'n/a'}\` | \`${fp.skillId || 'n/a'}\` | \`${fp.signal}\` | \`${fp.evidence}\` |`);
    }
  }

  mdLines.push(
    '',
    '## 3. Edge-Case Twist Delivery vs. Suppression Breakdown',
    '',
    `- Delivered twists: **${twistsDelivered}**`,
    `- Suppressed twists: **${twistsSuppressed}**`,
    `- Delivery rate among eligible gates: **${pct(twistsDelivered, twistsDelivered + twistsSuppressed)}**`,
    '',
  );

  const supEntries = Object.entries(twistSuppressionReasons).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (supEntries.length) {
    mdLines.push('| Suppression Reason | Count |');
    mdLines.push('| --- | --- |');
    for (const [reason, count] of supEntries) {
      mdLines.push(`| \`${reason}\` | ${count} |`);
    }
  } else {
    mdLines.push('_No edge-case twists were suppressed._');
  }

  return {
    data: {
      totalSessionsAudited,
      totalHintEscalations,
      hintStepCounts,
      sessionHintBuckets,
      totalBurdenTriggers,
      burdenCounts,
      fastLearnerFalsePositives,
      twistsDelivered,
      twistsSuppressed,
      twistSuppressionReasons,
    },
    markdown: mdLines.join('\n') + '\n',
  };
}

// ---------------------------------------------------------------- Combined Export Entry Point

/**
 * Generates all three Stage 2 classroom & blind educator study artifacts from
 * exported learner profile logs (`calibrationEvents` + `questionAttempts`).
 */
export function generatePilotStudyArtifacts(input, options = {}) {
  const profiles = normalizePilotExportInput(input);
  const delayedMinDays = options.delayedMinDays ?? 2;
  const seed = options.seed ?? 20261215;

  const outcomesSummary = computePilotOutcomes(profiles, { delayedMinDays });
  const blindScoringSheet = extractBlindTeacherScoringSheet(profiles, { seed, delayedMinDays });
  const policyCalibrationAudit = computePolicyCalibrationAudit(profiles);

  return {
    profileCount: profiles.length,
    outcomesSummary,
    blindScoringSheet,
    policyCalibrationAudit,
  };
}
