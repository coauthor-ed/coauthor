import { cleanText, CAPS } from './clean.js';

/**
 * From a cleaned assignment wire to the practiceTests row TestEngine runs at
 * practice:asg-<id> (P-141 WP1, spec 3.1 "Stored on the student's phone"),
 * plus the small engine guards and the slip a finished attempt makes.
 * Pure: heavy modules (question registry, build.js) are imported only when
 * toPracticeTestRow() is not given its own buildInline().
 * Tests: test/unit/assignmentRun.test.mjs.
 */

/** The seed an assignment row carries (A4), or null for any other test. */
export function assignmentSeed(criteria) {
  const s = criteria?.kind === 'assignment' ? criteria.seed : null;
  return Number.isInteger(s) && s >= 0 && s <= 4294967295 ? s >>> 0 : null;
}

/**
 * True for a teacher's own question (A9): it lives only in the row, so it
 * writes no questionAttempts row and no calibration row.
 */
export function isInlineQuestion(q) {
  return !!q && q._inline === true;
}

/** Same shape as toDescriptor() in core/PracticeTestBuilder.js (private there; kept in step by hand). */
export function refDescriptor(ref, bundleId, weight) {
  return { type: 'fixed', ref, bundleId, weight: typeof weight === 'number' && weight > 0 ? weight : 1 };
}

/** Default plugin-class resolver: the question registry (browser). Tests inject their own. */
async function registryClass(type) {
  const [{ QuestionRegistry }, { resolveTagName }] = await Promise.all([
    import('../../registry/QuestionRegistry.js'),
    import('../resolveTagName.js'),
  ]);
  await QuestionRegistry.loadPlugin(type);
  return customElements.get(resolveTagName(type)) || null;
}

/** Default inline builder: resolveClass(type) -> class, then ./build.js build() (the one escape gate). */
async function defaultBuildInline(type, formId, values, ctx, resolveClass = registryClass) {
  const PluginClass = await resolveClass(type);
  if (!PluginClass) return { ok: false, data: null, errors: [{ field: '', msg: `Question type ${type} is not available.` }] };
  const built = await import('./build.js');
  return built.build(PluginClass, formId, values, ctx);
}

/** The row's `who` from what the student typed. */
export function cleanWho(who) {
  return { name: cleanText(who?.name, CAPS.name, { oneLine: true }), roll: cleanText(who?.roll, CAPS.roll, { oneLine: true }) };
}

/**
 * wire (from cleanWire) + who {name, roll} -> { ok, row, errors }.
 * opts.buildInline(type, formId, values, {assignmentId, n}) -> { ok, data, errors }
 *   replaces the default (tests inject a stub). It receives the plugin TYPE;
 *   the default resolves the class itself and calls build(PluginClass, formId, values, ctx).
 * opts.resolveClass(type) -> plugin class (default: question registry); tests inject real classes.
 * opts.profileId, opts.now stamp the row (a caller that saves it may stamp instead).
 * A question that does not build is named in errors; ok is false when any failed.
 */
export async function toPracticeTestRow(wire, who, opts = {}) {
  const buildInline = opts.buildInline || ((t, f, v, c) => defaultBuildInline(t, f, v, c, opts.resolveClass));
  const errors = [];
  const questions = [];
  for (let i = 0; i < wire.q.length; i++) {
    const item = wire.q[i];
    if (Array.isArray(item.r)) {
      const c = wire.c?.[item.r[0]];
      if (!c || !c.b) { errors.push({ n: i + 1, field: '', msg: `Question ${i + 1} needs a course that is missing.` }); continue; }
      questions.push(refDescriptor(item.r[1], c.b, item.w));
      continue;
    }
    let res;
    try { res = await buildInline(item.t, item.f, item.v, { assignmentId: wire.id, n: i + 1 }); } catch (e) { res = { ok: false, data: null, errors: [{ field: '', msg: String(e?.message || e) }] }; }
    if (!res?.ok || !res.data) {
      for (const e of res?.errors?.length ? res.errors : [{ field: '', msg: 'could not be built' }]) errors.push({ n: i + 1, field: e.field || '', msg: e.msg });
      continue;
    }
    const cap = Number.isFinite(res.marksMax) && res.marksMax > 0 ? res.marksMax : Infinity;
    questions.push({ ...res.data, type: res.data.type || item.t, _inline: true, bundleId: null, weight: Math.min(item.w, cap) });
  }
  if (errors.length) return { ok: false, row: null, errors };
  const courseTitles = {};
  for (const c of wire.c || []) if (c?.b && c.t) courseTitles[c.b] = c.t;
  const row = {
    practiceTestId: `asg-${wire.id}`,
    title: { en: wire.ti || 'Homework' },
    source: 'assignment',
    criteria: { kind: 'assignment', id: wire.id, seed: wire.seed, by: wire.by, date: wire.d, part: wire.part ?? null, who: cleanWho(who) },
    durationMinutes: null,
    questions,
  };
  if (Object.keys(courseTitles).length) row.courseTitles = courseTitles;
  if (opts.profileId) row.profileId = opts.profileId;
  if (opts.now != null) { row.createdAt = opts.now; row.updatedAt = opts.now; }
  return { ok: true, row, errors: [] };
}

/**
 * A finished attempt -> the slip object for slip.js (WP2 calls this).
 * row: the practiceTests row; attempt: { results: { '0': { earnedMarks, maxMarks, confidence, isCorrect,
 * answer? } }, answers? } as TestSession shows it; tryNo: 1-based; opts: { date: 'YYYY-MM-DD',
 * longAnswerOf(i, result) -> text for a question that wants marks adjusted }.
 * sureWrong: confidence 3 and not correct (the "How sure?" top stake).
 */
export function slipFromAttempt(row, attempt, tryNo, opts = {}) {
  const crit = row?.criteria || {};
  const n = (row?.questions || []).length;
  const m = [], x = [], sureWrong = [], longText = {};
  for (let i = 0; i < n; i++) {
    const r = attempt?.results?.[String(i)] || {};
    const max = typeof r.maxMarks === 'number' ? r.maxMarks : (row.questions[i].weight || 1);
    const got = typeof r.earnedMarks === 'number' ? r.earnedMarks : 0;
    m.push(Math.round(got * 100) / 100);
    x.push(Math.round(max * 100) / 100);
    if (r.confidence === 3 && !r.isCorrect && got < max) sureWrong.push(i);
    if (/^fuzzy-descriptive@/.test(row.questions[i].type || '') && typeof opts.longAnswerOf === 'function') {
      const t = cleanText(opts.longAnswerOf(i, r), CAPS.longSlip, { oneLine: true });
      if (t) longText[i] = t;
    }
  }
  return {
    a: crit.id || String(row?.practiceTestId || '').replace(/^asg-/, ''),
    title: row?.title?.en || '',
    n: crit.who?.name || '', r: crit.who?.roll || '',
    d: opts.date || '', t: Math.max(1, Math.floor(tryNo) || 1),
    m, x, sureWrong, longText,
  };
}

/* ------------------------------------------------- tries (A13, WP2) */

/**
 * The tries kept on the row: [{ t, attemptId, at, slip }], oldest first.
 * TestEngine keeps one attempt per test, so each try's slip lives here.
 */
export function triesOf(row) {
  return Array.isArray(row?.slips) ? row.slips.filter((s) => s && s.slip && Number.isInteger(s.t)) : [];
}

/** The try number a finished attempt gets: its own when already kept, else one more than the last. */
export function tryNumberFor(row, attemptId) {
  const tries = triesOf(row);
  const own = tries.find((s) => s.attemptId === attemptId);
  if (own) return own.t;
  return tries.reduce((n, s) => Math.max(n, s.t), 0) + 1;
}

/**
 * row + a finished attempt's slip -> a new row with the try kept (once per
 * attemptId; a second call for the same attempt replaces nothing). Pure.
 */
export function withTry(row, attemptId, slip, now = Date.now()) {
  const tries = triesOf(row);
  if (tries.some((s) => s.attemptId === attemptId)) return row;
  return { ...row, slips: [...tries, { t: slip.t, attemptId, at: now, slip }], updatedAt: now };
}

/** Index (into triesOf) of the best try: highest score; a tie goes to the earlier try. -1 when none. */
export function bestTryIndex(tries) {
  let best = -1, bestScore = -Infinity;
  (tries || []).forEach((s, i) => {
    const score = (s.slip?.m || []).reduce((a, b) => a + (Number(b) || 0), 0);
    if (score > bestScore) { best = i; bestScore = score; }
  });
  return best;
}
