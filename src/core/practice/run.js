/**
 * A practice run (Q-94, the Lamp Trail) as a pure state machine. No DOM, no
 * storage, no clock: the view mounts each question through mountPlugin.js,
 * asks the plugin for its verdict, hands the verdict to check(), and writes
 * the row check() returns.
 *
 * Rules (owner brief D45): an answer is checked at once; a wrong answer costs
 * nothing, shows why, and the question comes back ONCE at the end of the run
 * (or of the part, for the weekly walk) as a second chance; there is no timer.
 * Only a first try moves the Leitner box (derive.js / leitner.js filter on it).
 *
 * phase: 'ask' -> 'told' -> ('ask' next | 'second-intro' -> 'ask' ...) -> 'done'
 * lamp per slot: 'off' | 'lit' (right first time) | 'wait' (still waiting)
 *                | 'half' (right at the second chance)
 */

/**
 * @param {{runId:string, planId:string, questions:Array<object>, slotBase?:number}} o
 *   slotBase: the slot number of questions[0] inside the whole run (the weekly
 *   walk runs one machine per part; slots stay unique across the parts).
 */
export function createRun({ runId, planId, questions, slotBase = 0 }) {
  return {
    runId,
    planId,
    questions,
    slotBase,
    queue: questions.map((_, slot) => ({ slot, tryNo: 1 })), // second chances go on the end
    pos: 0,
    phase: questions.length ? 'ask' : 'done',
    combo: 0,
    bestCombo: 0,
    lamp: questions.map(() => 'off'),
    results: [], // { slot, tryNo, correct }
  };
}

/**
 * A run (or one part of the weekly walk) rebuilt from the answers it already
 * has (Q-104 D55: a walk left half way, here or on another device). answers:
 * Map 'slot:try' -> { correct } over WHOLE-run slots (derive.js runAnswers).
 * Every answered question keeps its lamp and result; the walk resumes at the
 * first question with no answer, in order, then the second chances still
 * owed. A question that was skipped (no verdict, so no row) is asked again.
 * With no answers this is createRun().
 */
export function resumeRun(opts, answers = new Map()) {
  const run = createRun(opts);
  if (!answers.size) return run;
  const got = (slot, tryNo) => answers.get(`${run.slotBase + slot}:${tryNo}`);
  const done1 = [], done2 = [], open1 = [], open2 = [];
  let combo = 0;
  run.questions.forEach((_, slot) => {
    const a = got(slot, 1);
    if (!a) { open1.push({ slot, tryNo: 1 }); combo = 0; return; }
    done1.push({ slot, tryNo: 1 });
    if (a.correct) {
      run.lamp[slot] = 'lit';
      combo += 1;
      run.bestCombo = Math.max(run.bestCombo, combo);
      return;
    }
    run.lamp[slot] = 'wait';
    combo = 0;
    const b = got(slot, 2);
    if (b) { done2.push({ slot, tryNo: 2 }); run.lamp[slot] = b.correct ? 'half' : 'wait'; } else open2.push({ slot, tryNo: 2 });
  });
  run.results = [...done1, ...done2].map((q) => ({ ...q, correct: !!got(q.slot, q.tryNo).correct }));
  run.combo = combo;
  run.queue = [...done1, ...done2, ...open1, ...open2];
  run.pos = done1.length + done2.length;
  run.phase = run.pos < run.queue.length ? 'ask' : 'done';
  return run;
}

export const current = (run) => run.queue[run.pos] || null;
export const inSecondRound = (run) => (current(run)?.tryNo || 1) === 2;
export const waitingCount = (run) => run.lamp.filter((s) => s === 'wait').length;
export const secondChances = (run) => run.queue.filter((q) => q.tryNo === 2);

/**
 * Record the verdict for the current item. Returns the row to store:
 * `{ slot, tryNo, correct, question }` (slot is the whole-run slot), or null
 * when nothing is being asked.
 */
export function check(run, { correct }) {
  const item = current(run);
  if (!item || run.phase !== 'ask') return null;
  const ok = !!correct;
  run.results.push({ slot: item.slot, tryNo: item.tryNo, correct: ok });
  if (item.tryNo === 1) {
    if (ok) {
      run.lamp[item.slot] = 'lit';
      run.combo += 1;
      run.bestCombo = Math.max(run.bestCombo, run.combo);
    } else {
      run.lamp[item.slot] = 'wait';
      run.combo = 0;
      run.queue.push({ slot: item.slot, tryNo: 2 });
    }
  } else {
    run.lamp[item.slot] = ok ? 'half' : 'wait'; // a lamp that still waits comes back another day
  }
  run.phase = 'told';
  return { slot: run.slotBase + item.slot, tryNo: item.tryNo, correct: ok, question: run.questions[item.slot] };
}

/** Move on after the learner has read the feedback. Returns the new phase. */
export function advance(run) {
  if (run.phase === 'second-intro') { run.phase = 'ask'; return run.phase; }
  if (run.phase !== 'told') return run.phase;
  const was = current(run);
  run.pos += 1;
  const next = current(run);
  if (!next) run.phase = 'done';
  else if (was.tryNo === 1 && next.tryNo === 2) run.phase = 'second-intro';
  else run.phase = 'ask';
  return run.phase;
}

export function summary(run) {
  const first = run.results.filter((r) => r.tryNo === 1);
  const second = run.results.filter((r) => r.tryNo === 2);
  return {
    total: run.questions.length,
    firstTryRight: first.filter((r) => r.correct).length,
    secondTried: second.length,
    secondRight: second.filter((r) => r.correct).length,
    bestCombo: run.bestCombo,
    lamp: run.lamp.slice(),
  };
}

/**
 * A plugin's evaluate() result -> the run's verdict, or null for "no verdict"
 * (nothing is recorded; the question moves on and comes back another day).
 *
 * Shapes the question plugins really return:
 *   { isCorrect: bool, score }       mcq, numeric, equation-input (score 0|1),
 *                                    plot-function and semantic-descriptive
 *                                    (score a fraction; isCorrect only when all)
 *   { correct: null, score }         match-categorize, statement-judgment:
 *                                    partial credit, no boolean; full marks
 *                                    (score >= 0.999) counts as right
 *   null / {} / no boolean, no score a grader that could not run
 * `pending`: the plugin says its grader did not run (semantic-descriptive
 * when its model could not load): no verdict either, so a learner is never
 * marked wrong because a model failed to download.
 * The score is clamped to 0..1; undefined when the plugin gave none.
 */
export function verdictOf(res, { pending = false } = {}) {
  if (pending || !res || typeof res !== 'object') return null;
  const bool = typeof res.isCorrect === 'boolean' ? res.isCorrect : typeof res.correct === 'boolean' ? res.correct : null;
  const hasScore = typeof res.score === 'number' && Number.isFinite(res.score);
  if (bool === null && !hasScore) return null;
  return {
    correct: bool !== null ? bool : res.score >= 0.999,
    score: hasScore ? Math.max(0, Math.min(1, res.score)) : undefined,
  };
}

/** Split n questions into the weekly walk's parts (3 parts, as even as possible). */
export function splitParts(n, parts = 3) {
  const k = Math.max(1, Math.min(parts, n));
  const out = [];
  let from = 0;
  for (let i = 0; i < k; i++) {
    const size = Math.floor(n / k) + (i < n % k ? 1 : 0);
    out.push([from, from + size]);
    from += size;
  }
  return out;
}
