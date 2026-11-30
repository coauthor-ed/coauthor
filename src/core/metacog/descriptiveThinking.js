/**
 * descriptiveThinking.js - the thinking layer of semantic-descriptive@2
 * (Q-135c S2; nonmath spec section 2, review section 2.3, fun spec section 2).
 * Pure: no DOM, no IndexedDB, no clock, no crypto. The async helpers take the
 * plugin's `embed` function (MiniLM via modelLoader) and never load a model.
 *
 * Item fields (all opt-in, additive on semantic-descriptive@2):
 *   selfMark: true                 lesson only: mark each point yourself and tap
 *                                  the sentence that earns it, then the machine
 *                                  "second marker" marks; calibration line
 *   rubric[].kind                  science: definition|cause|effect|mechanism|example|equation
 *                                  SST:     point|example|cause|consequence|perspective
 *   rubric[].wrongIdeas[]          { id, anchors: [str], probe, tag?, threshold? }
 *                                  tag = a kit misconception id (docs/misconceptions-*.json)
 *   rubric[].probes                { missing?: probe|[probe], partial?: probe|[probe] }
 *   probe                          { kind: 'ask', text }
 *                                  { kind: 'whatIf', text, expected: [str], right?, wrong? }
 *                                  { kind: 'contrast', text?, samples: [{ text, earns }] x2, why }
 *   samples[]                      examiner mode, lesson only, before writing (max 3):
 *                                  { id, by?, name?, avatar?, text, marks: { <pointId>: covered|partial|missed }, note? }
 *   formatChecks[].mustNot: true   the check PASSES when the pattern does NOT match;
 *   formatChecks[].point: <id>     ...and with `point` it is a content rule: a match caps
 *                                  that point at 'partial' (negation/direction), with an
 *                                  optional `probe` (an ask probe), and is left out of the
 *                                  format score
 *   thresholds.wrongIdea / thresholds.whatIf   per item (copy one value across a bank);
 *                                  a wrong idea also has to beat the point's own score
 * Assess (hideHints / TestEngine): none of the interactive parts; mustNot still scores.
 */
import { buildWindows, splitIntoSentences, cosineSim, classify } from '../evaluators/semanticSimilarityEvaluator.js';

export const POINT_KINDS = {
  science: ['definition', 'cause', 'effect', 'mechanism', 'example', 'equation'],
  sst: ['point', 'example', 'cause', 'consequence', 'perspective'],
};
export const ALL_POINT_KINDS = [...new Set([...POINT_KINDS.science, ...POINT_KINDS.sst])];
export const MARKS = ['covered', 'partial', 'missed'];
export const PROBE_KINDS = ['ask', 'whatIf', 'contrast'];
export const DEFAULT_WRONG_IDEA = 0.72;
export const DEFAULT_WHATIF = { high: 0.6, low: 0.45 };
export const MAX_PROBES = 2;
export const MAX_SAMPLES = 3;

const t = (v) => (v == null ? '' : typeof v === 'string' ? v : (v.en ?? ''));
const arr = (v) => (Array.isArray(v) ? v : v ? [v] : []);

/** verdict ('addressed'|'partial'|'missing') -> mark ('covered'|'partial'|'missed'). */
export function markOf(verdict) {
  return verdict === 'addressed' ? 'covered' : verdict === 'partial' ? 'partial' : 'missed';
}
const markPoints = (m) => (m === 'covered' ? 1 : m === 'partial' ? 0.5 : 0);

/** Which parts are on. `assess` = TestEngine or hideHints. */
export function features(data, { assess = false, previewOnly = false } = {}) {
  const rubric = arr(data?.rubric);
  const on = !assess && !previewOnly && rubric.length > 0;
  const f = {
    selfMark: on && data?.selfMark === true && data?.mode !== 'coach',
    probes: on && data?.mode !== 'coach' && rubric.some((r) => arr(r.wrongIdeas).length || r.probes || r.kind === 'perspective'),
    samples: on && arr(data?.samples).length > 0,
    mustNot: arr(data?.formatChecks).some((c) => c?.mustNot === true),
    kinds: rubric.some((r) => typeof r.kind === 'string'),
  };
  f.any = f.selfMark || f.probes || f.samples;
  return f;
}

/** The answer's sentences, as shown for "tap the sentence". */
export function sentencesOf(text) {
  const s = String(text || '').trim();
  return s ? splitIntoSentences(s) : [];
}

/** A best window { start, len } -> the sentence indexes it covers. */
export function windowSentences(win) {
  if (!win || !Number.isInteger(win.start)) return [];
  return Array.from({ length: Math.max(1, win.len || 1) }, (_, i) => win.start + i);
}

/** formatChecks split: { format: checks scored as format, rules: { <pointId>: [check] } }. */
export function splitChecks(formatChecks) {
  const format = []; const rules = {};
  for (const c of arr(formatChecks)) {
    if (c && c.mustNot === true && typeof c.point === 'string') (rules[c.point] ||= []).push(c);
    else if (c) format.push(c);
  }
  return { format, rules };
}

function reTest(check, text) {
  try { return new RegExp(check.pattern, check.flags ?? 'i').test(text || ''); } catch { return false; }
}

/** mustNot content rules that fired: { <pointId>: [check] }. */
export function mustNotHits(text, formatChecks) {
  const { rules } = splitChecks(formatChecks);
  const out = {};
  for (const [pid, checks] of Object.entries(rules)) {
    const hit = checks.filter((c) => reTest(c, text));
    if (hit.length) out[pid] = hit;
  }
  return out;
}

/**
 * Per-point verdicts from the machine sims, with mustNot caps applied
 * (a fired rule turns 'addressed' into 'partial'). { <pointId>: verdict }.
 */
export function verdictsOf(rubric, sims, thresholds, hits = {}) {
  const out = {};
  for (const r of arr(rubric)) {
    let v = classify(sims?.[r.id] ?? -1, thresholds);
    if (v === 'addressed' && hits[r.id]?.length) v = 'partial';
    out[r.id] = v;
  }
  return out;
}

/** Best window of `text` against a list of anchor phrases. { sim, start, len } (sim -1 when empty). */
export async function bestAnchor(embed, text, anchors) {
  const sentences = sentencesOf(text);
  const list = arr(anchors).map(String).filter(Boolean);
  if (!sentences.length || !list.length) return { sim: -1, start: null, len: 0 };
  const windows = buildWindows(sentences, 3);
  let best = { sim: -1, start: null, len: 0 };
  for (const a of list) {
    const av = await embed(a);
    for (const w of windows) {
      const s = cosineSim(av, await embed(w.text));
      if (s > best.sim) best = { sim: s, start: w.start, len: w.len };
    }
  }
  return best;
}

/**
 * Wrong ideas matched above their threshold, per point, strongest first:
 * { <pointId>: [{ id, sim, start, len, tag }] }.
 * `sims` (the point's own accepted-match scores, optional): a wrong idea only
 * counts when it beats the point's right idea. MiniLM puts "ions carry the
 * current" near "electrons carry the current" (about 0.75), so a threshold
 * alone fires wrong ideas on right answers (P-045 S2 preview).
 */
export async function matchWrongIdeas(embed, text, rubric, thresholds = {}, sims = null) {
  const out = {};
  for (const r of arr(rubric)) {
    for (const wi of arr(r.wrongIdeas)) {
      if (!wi?.id) continue;
      const b = await bestAnchor(embed, text, wi.anchors);
      const th = typeof wi.threshold === 'number' ? wi.threshold : (thresholds.wrongIdea ?? DEFAULT_WRONG_IDEA);
      const right = sims && typeof sims[r.id] === 'number' ? sims[r.id] : -1;
      if (b.sim >= th && b.sim > right + 1e-6) (out[r.id] ||= []).push({ id: wi.id, sim: b.sim, start: b.start, len: b.len, tag: wi.tag ?? null });
    }
    if (out[r.id]) out[r.id].sort((a, b) => b.sim - a.sim);
  }
  return out;
}

/** First wrong-idea hit in rubric order -> the route signals { ideaId, misconception }. */
export function resultExtras(rubric, ideaHits) {
  for (const r of arr(rubric)) {
    const h = ideaHits?.[r.id]?.[0];
    if (h) return { ideaId: h.id, ...(h.tag ? { misconception: h.tag } : {}) };
  }
  return {};
}

const GENERIC = {
  perspective: { kind: 'ask', text: { en: 'Who else is affected? Name one more group and say how.' } },
  showMe: { kind: 'ask', text: { en: 'You marked this point as covered. Which sentence says it? If none does, add one.' } },
};

function pick(pool, attempt, used) {
  if (!pool.length) return null;
  const fresh = pool.filter((p) => !used.has(p.key));
  const from = fresh.length ? fresh : pool;
  return from[Math.max(0, attempt) % from.length];
}

/**
 * The probe for one point, from the four signals in review 2.3, in order:
 * (1) a wrong-idea anchor hit, (2) the machine verdict (authored probes for
 * that state; kind 'perspective' gets "Who else is affected?"), (3) self-mark
 * vs machine ("show me the sentence" / "look again at sentence N"),
 * (4) the attempt number rotates within the pool (and skips `used` keys), so a
 * retry gets a different probe. Last resort for a missed/partial point: its
 * existing hint (level1 when missed, clue when partial).
 * Returns { pointId, key, source, probe, wrongIdeaId?, misconception?, sentence? } or null.
 * `source`: idea | verdict | disagree | hint | rule.
 */
export function pickProbe({ point, verdict, selfMark = null, ideaHits = [], ruleHits = [], machineSentence = null, attempt = 0, used = new Set() }) {
  if (!point) return null;
  const pid = point.id;
  // 1. wrong ideas (strongest first), then fired mustNot rules (also a wrong idea, found by rule)
  const ideaPool = [];
  for (const h of arr(ideaHits)) {
    const wi = arr(point.wrongIdeas).find((w) => w.id === h.id);
    if (wi?.probe) ideaPool.push({ key: `idea:${wi.id}`, source: 'idea', probe: wi.probe, wrongIdeaId: wi.id, misconception: wi.tag ?? null });
  }
  for (const c of arr(ruleHits)) if (c.probe) ideaPool.push({ key: `rule:${c.id}`, source: 'rule', probe: { kind: 'ask', ...c.probe, text: c.probe.text ?? c.probe } });
  let p = pick(ideaPool, attempt, used);
  if (p) return { pointId: pid, ...p };
  const needs = verdict === 'missing' || verdict === 'partial';
  // 2. verdict pool
  if (needs) {
    const pool = arr(point.probes?.[verdict]).map((pr, i) => ({ key: `verdict:${verdict}:${i}`, source: 'verdict', probe: pr }));
    if (!pool.length && point.kind === 'perspective') pool.push({ key: 'verdict:perspective', source: 'verdict', probe: GENERIC.perspective });
    p = pick(pool, attempt, used);
    if (p) return { pointId: pid, ...p };
  }
  // 3. self-mark vs machine
  const machine = markOf(verdict);
  if (selfMark === 'covered' && machine === 'missed') return { pointId: pid, key: 'disagree:show', source: 'disagree', probe: GENERIC.showMe };
  if ((selfMark === 'missed' || selfMark === 'partial') && machine === 'covered' && Number.isInteger(machineSentence)) {
    return { pointId: pid, key: 'disagree:look', source: 'disagree', sentence: machineSentence,
      probe: { kind: 'ask', text: { en: `Look again at sentence ${machineSentence + 1}. The second marker thinks it earns this point.` } } };
  }
  // last resort: the existing hint
  if (needs) {
    const hint = verdict === 'missing' ? point.level1 : point.clue;
    if (t(hint)) return { pointId: pid, key: `hint:${verdict}`, source: 'hint', probe: { kind: 'ask', text: typeof hint === 'string' ? { en: hint } : hint } };
  }
  return null;
}

/**
 * Probes for one grading pass, at most MAX_PROBES, wrong ideas first, then
 * rubric order. `used` = keys shown on earlier attempts.
 */
export function probePlan({ rubric, verdicts, selfMarks = {}, ideaHits = {}, ruleHits = {}, machineSentences = {}, attempt = 0, used = [] }) {
  const usedSet = new Set(used);
  const all = [];
  for (const r of arr(rubric)) {
    const p = pickProbe({ point: r, verdict: verdicts?.[r.id], selfMark: selfMarks?.[r.id] ?? null,
      ideaHits: ideaHits?.[r.id], ruleHits: ruleHits?.[r.id], machineSentence: machineSentences?.[r.id] ?? null, attempt, used: usedSet });
    if (p) all.push(p);
  }
  const rank = { idea: 0, rule: 0, verdict: 1, disagree: 2, hint: 3 };
  return all.map((p, i) => ({ p, i })).sort((a, b) => (rank[a.p.source] - rank[b.p.source]) || (a.i - b.i))
    .slice(0, MAX_PROBES).map((x) => x.p);
}

/**
 * Self-mark vs second marker. selfMarks/selfSentences: { <pointId>: mark | [sentence idx] }.
 * Returns { rows: [{ pointId, kind, mark, machine, agree, sentences, machineSentences, sentenceAgree }],
 *   given, found, total, agree (count), disagree (bool) }.
 */
export function compareMarks(rubric, selfMarks = {}, verdicts = {}, { selfSentences = {}, machineWindows = {} } = {}) {
  const rows = arr(rubric).map((r) => {
    const mark = MARKS.includes(selfMarks[r.id]) ? selfMarks[r.id] : null;
    const machine = markOf(verdicts[r.id]);
    const sentences = arr(selfSentences[r.id]).filter(Number.isInteger);
    const machineSentences = machine === 'missed' ? [] : windowSentences(machineWindows[r.id]);
    const sentenceAgree = sentences.length && machineSentences.length ? sentences.some((s) => machineSentences.includes(s)) : null;
    return { pointId: r.id, kind: r.kind ?? null, mark, machine, agree: mark === machine, sentences, machineSentences, sentenceAgree };
  });
  const given = rows.reduce((s, x) => s + markPoints(x.mark), 0);
  const found = rows.reduce((s, x) => s + markPoints(x.machine), 0);
  const agree = rows.filter((x) => x.agree).length;
  return { rows, given, found, total: rows.length, agree, disagree: agree < rows.length };
}

const num = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/**
 * The calibration line. Disagreement is the expected case, and the copy says
 * so. `teacher` = show "Check with teacher".
 */
export function calibrationLine(cmp) {
  const g = num(cmp.given); const f = num(cmp.found); const n = cmp.total;
  if (!cmp.disagree) {
    return { text: `You gave ${g}/${n}. The second marker found ${f}/${n}. You marked it the same way.`, teacher: false, handshake: true };
  }
  return {
    text: `You gave ${g}/${n}. The second marker found ${f}/${n}. Two markers often differ: that is normal, and the second marker can be wrong too.`,
    teacher: true, handshake: false,
  };
}

/** A whatIf sentence against its `expected` anchors: 'yes' | 'partly' | 'no'. */
export function whatIfVerdict(sim, thresholds = {}) {
  const th = { ...DEFAULT_WHATIF, ...(thresholds.whatIf || {}) };
  return sim >= th.high ? 'yes' : sim >= th.low ? 'partly' : 'no';
}

/** A contrast tap: index of the picked sample -> { correct, why }. */
export function checkContrast(probe, picked) {
  const s = arr(probe?.samples);
  return { correct: !!s[picked]?.earns, why: probe?.why ?? null };
}

/**
 * Examiner mode: the learner's marks on a cast character's sample answer
 * against the authored marks. { rows: [{ pointId, mark, expected, agree }], agree, total, handshake }.
 */
export function checkSample(sample, marks = {}, rubric = []) {
  const ids = arr(rubric).map((r) => r.id).filter((id) => sample?.marks?.[id]);
  const rows = ids.map((id) => ({ pointId: id, mark: marks[id] ?? null, expected: sample.marks[id], agree: marks[id] === sample.marks[id] }));
  const agree = rows.filter((r) => r.agree).length;
  return { rows, agree, total: rows.length, handshake: rows.length > 0 && agree === rows.length };
}

const KIND_WORD = {
  definition: 'the definition', cause: 'the cause', effect: "the 'effect' half of a cause-effect point",
  mechanism: 'the how (the mechanism)', example: 'the example', equation: 'the equation',
  point: 'a main point', consequence: 'the consequence', perspective: 'another side (who else is affected)',
};

/**
 * "Pattern over time" from earlier `self-mark` events (calibration rows,
 * data.marks = [{ kind, machine }]). The kind missed most often, when it was
 * missed at least `min` times and in at least half its points:
 * { kind, missed, total, text } or null.
 */
export function kindPattern(rows, { min = 3, last = 40 } = {}) {
  const tally = {};
  for (const row of arr(rows).slice(-last)) {
    for (const m of arr(row?.data?.marks)) {
      if (!m?.kind) continue;
      const k = (tally[m.kind] ||= { missed: 0, total: 0 });
      k.total++; if (m.machine === 'missed') k.missed++;
    }
  }
  let best = null;
  for (const [kind, k] of Object.entries(tally)) {
    if (k.missed >= min && k.missed / k.total >= 0.5 && (!best || k.missed / k.total > best.missed / best.total)) best = { kind, ...k };
  }
  if (!best) return null;
  return { ...best, text: `Pattern: you leave out ${KIND_WORD[best.kind] || best.kind} ${best.missed} of ${best.total} times.` };
}

/** Calibration rows the plugin logs (kind, data). */
export const eventData = {
  selfMark: (questionId, cmp) => ({ questionId, given: cmp.given, found: cmp.found, total: cmp.total,
    marks: cmp.rows.map((r) => ({ pointId: r.pointId, kind: r.kind, mark: r.mark, machine: r.machine, sentenceAgree: r.sentenceAgree })) }),
  probe: (questionId, p, extra = {}) => ({ questionId, pointId: p.pointId, kind: p.probe?.kind ?? 'ask', source: p.source,
    ...(p.wrongIdeaId ? { wrongIdea: p.wrongIdeaId } : {}), ...(p.misconception ? { misconception: p.misconception } : {}), ...extra }),
  examiner: (questionId, sample, res) => ({ questionId, sampleId: sample.id, by: sample.by ?? null, agree: res.agree, total: res.total }),
  teacher: (questionId, cmp) => ({ questionId, teacher: true, given: cmp.given, found: cmp.found, total: cmp.total }),
};
