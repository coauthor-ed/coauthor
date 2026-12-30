/**
 * calibration.js - the ONLY read/write API for the `calibrationEvents` store
 * (migration 014). Plugins and engines emit; this file writes. Rows are
 * append-only, keyed [profileId, eventKey]. No crypto (plain-http runtime):
 * keys come from Date.now() + Math.random().
 *
 * Kinds (open list; a new kind needs no migration):
 *   poe        a predict/explain guess        { blockId, correct, text }
 *   mcq        a stake on a graded answer     { questionId, correct, confidence }
 *   ask        an `ask` beat option tapped    { blockId, askId, optionId, tag }
 *   fork       a fork taken / detour finished { forkId, signal, path, arm, rejoin }
 *   confidence a stake chip tap               { confidence, correct? }
 *   self-mark  a learner self-mark            { questionId, mark }; descriptive (Q-135c S2):
 *              { questionId, given, found, total, marks: [{ pointId, kind, mark, machine, sentenceAgree }] }
 *              or { questionId, teacher: true, given, found, total } ("Check with teacher")
 *   chain      a reasoning-chain step         { chainId, step }
 *   plan       a planning act                 { planId, choice }
 *   check      a module entry/end check       { moduleId, phase, score, guess }
 *   mistake    a wrong line/value (maths)     { itemId, partId, matched, mistakeId|null, line }
 *   reason     a two-tier reason pick (Q-135c)  { questionId|blockId, reasonId, reasonCorrect, answerCorrect }
 *   recall     recall-before-options (Q-135c)   { questionId, among: 'yes'|'no' }
 *   rate       an understanding rating (Q-135c) { questionId, phase: 'before'|'after', value: 1-5 }
 *   probe      a Socratic second chance / whatIf (Q-135c) { questionId, optionId, kind: 'probe'|'whatIf', misconception?, retryCorrect?, world? }
 *              descriptive (S2): { questionId, pointId, kind: 'ask'|'whatIf'|'contrast', source, wrongIdea?, misconception?, result? }
 *   examiner   a cast sample answer marked (Q-135c S2) { questionId, sampleId, by, agree, total }
 *   world      a sim world switched (Q-135c S3)   { blockId|questionId, world, from, via: 'lever'|'whatIf'|'grid'|'block' }
 *   break-it   a break-it goal met (Q-135c S3)    { blockId, goalId, world, moves }
 *   grid       a predict-grid answer (Q-135c S3)  { questionId, right, total, columns: [{ columnId, right, total, confidence? }] }
 *   evidence   an evidence-board answer (Q-135c S4) { questionId, right, total, skin, reasonCorrect?, pivotId?, pivotCorrect? }
 *   vote       a council vote, never scored (Q-135c S4) { questionId, phase: 'before'|'after', value: 1-5 }
 *   theory     museum of retired theories (Q-135c S4) { phase: 'held'|'retired', misconception, questionKey, questionId?, via }
 *   tested     a graded answer on an item that tests misconception / mistake ids (P-086; written by
 *              LessonEngine for tagged items only) { ids: [id], correct, picked: id|null, questionKey?, questionId?, confidence?, via }
 *   reask      a first-try practice answer on a key the misconception record knows (P-086) { questionKey, correct }
 *   whatif     a what-if grid prediction (P-085), one row per output
 *              { gridId, host: 'maths'|'sim'|'nosim', itemId?|blockId?, leverId, outputId, predicted, predictedValue?,
 *                truth, truthValue?, right, stake, score, misconception? }
 *   stepplan   a math-workspace step plan ordered (P-085)  { itemId, partId, key, right (first try), tries, fixed, mode }
 *   complete   a math-workspace completion round (P-085)  { itemId, partId, key, level, right, mode }
 *   path       a decision-problem@1 act (P-125; decisionPath.pathEvent), ref = question id
 *              { questionId, act: 'choice'|'back'|'rollback'|'explore'|'final', seq, pass: 1|2, step?, option?,
 *                kind?: 'right'|'trap'|'dead', first?, misconception?, tests?: [id], lever?, value?, other?,
 *                values?, marks?, total?, max? }; replay() rebuilds the path from these rows (sorted on data.seq)
 *   math-move  a maths thinking move          { itemId, move: 'find-error'|'estimate'|'self-check'|'knob'|'bug-hunt'|'plan'|'construct', ... }
 * Shape: { profileId, eventKey, kind, at (ISO), bundleId?, lessonId?, subject?,
 *   chapterId?, ref?, data{} }. `data` is free JSON, plain values only.
 */
// ProgressStore (and its `idb` import) loads lazily so the pure halves below
// run under plain node in unit tests.
const store = async () => (await import('../ProgressStore.js')).ProgressStore;

export const KINDS = ['poe', 'mcq', 'ask', 'fork', 'confidence', 'self-mark', 'chain', 'plan', 'check', 'mistake', 'math-move', 'reason', 'recall', 'rate', 'probe', 'examiner', 'world', 'break-it', 'grid', 'evidence', 'vote', 'theory', 'tested', 'reask', 'whatif', 'stepplan', 'complete', 'path', 'episode-misconception', 'episode-misconception-resolution', 'socratic-evidence', 'socratic-working-model', 'socratic-session-audit'];

const STORE = 'calibrationEvents';
const TOP = ['bundleId', 'lessonId', 'subject', 'chapterId', 'ref'];

/** Pure: build the row to store (also what the tests check). */
export function buildEvent(profileId, kind, fields = {}, now = new Date()) {
  if (!profileId || typeof profileId !== 'string') throw new Error('calibration: profileId required');
  if (!kind || typeof kind !== 'string') throw new Error('calibration: kind required');
  const row = {
    profileId, kind,
    eventKey: fields.eventKey || `${now.getTime()}-${Math.random().toString(36).slice(2, 10)}`,
    at: fields.at || now.toISOString(),
    data: fields.data && typeof fields.data === 'object' ? { ...fields.data } : {},
  };
  for (const k of TOP) if (fields[k] != null) row[k] = fields[k];
  return row;
}

/** Pure: filter rows by { kind, subject, bundleId, lessonId, since, until }, oldest first. */
export function filterEvents(rows, { kind, subject, bundleId, lessonId, since, until, limit } = {}) {
  let out = (rows || []).filter((r) => (
    (!kind || r.kind === kind) && (!subject || r.subject === subject)
    && (!bundleId || r.bundleId === bundleId) && (!lessonId || r.lessonId === lessonId)
    && (!since || r.at >= since) && (!until || r.at < until)
  ));
  out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.eventKey < b.eventKey ? -1 : 1));
  if (limit && out.length > limit) out = out.slice(-limit);
  return out;
}

export const Calibration = {
  /** Append one event. Never throws into the caller (a lesson must not break on a log). */
  async record(profileId, kind, fields = {}) {
    try {
      const row = buildEvent(profileId, kind, fields);
      await (await store()).put(STORE, row);
      return row;
    } catch (e) {
      console.warn('[calibration] record failed', e);
      return null;
    }
  },

  /** Events of one profile, oldest first. opts: see filterEvents. */
  async list(profileId, opts = {}) {
    if (!profileId) return [];
    const PS = await store();
    const rows = opts.kind
      ? await PS.getAllFromIndex(STORE, 'by_profile_kind', [profileId, opts.kind])
      : await PS.getAllFromIndex(STORE, 'by_profile', profileId);
    return filterEvents(rows, opts);
  },
};
