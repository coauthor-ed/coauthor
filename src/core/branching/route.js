/**
 * route.js - the one router. Turns any graded response into a SIGNAL, and a
 * signal into a path. Pure: no DOM, no IndexedDB, no clock, no crypto.
 *
 * Signals (a fork's `on`):
 *   option      the chosen option id (mcq-style: response.selectedOptionId)
 *   value       the typed/numeric answer (response.value), compared as text
 *   correct     "true" | "false"
 *   confidence  the stake the learner put on it (result/response .confidence)
 *   mistake     a maths mistakeId (result.mistakeId)
 *   idea        a wrong-idea anchor id (result.ideaId)
 *   misconception  a science/SST misconception tag (result.misconception:
 *               the picked option's tag, Q-135c; kit docs/misconceptions-*.json)
 *   choice      a learner-chosen detour chip id (no grading involved)
 *   held        the answer's misconception / mistake id, only when the
 *               learner's misconception record (core/metacog/misconceptions.js,
 *               P-086) says it is held or being tested, counting this answer
 *               (ideaSignals adds it; a one-off suspected miss sends nothing)
 *
 * Optional fork key `unless: "retired"`: the detour fires only while the
 * signal's misconception / mistake id is NOT retired in the record from
 * before this answer (pickPath's third argument). Absent = unchanged.
 *
 * Plugins never learn about forks: LessonSession adds `signal` (the object
 * from signalsOf) to the existing `question:graded` payload; the engine
 * reads it.
 */
export const SIGNALS = ['option', 'value', 'correct', 'confidence', 'mistake', 'idea', 'misconception', 'choice', 'held'];
export const UNLESS = ['retired'];

const text = (v) => {
  if (v == null) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : null;
  if (typeof v === 'string') return v.trim() === '' ? null : v.trim();
  if (typeof v === 'boolean') return String(v);
  return null;
};

const NUM = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/;

/**
 * The typed answer of a response that is not an option pick (P-085, QUEUE
 * 1064 / 1066 / 1067): numeric-value@1 returns a plain string; math-workspace@1
 * returns { parts: { <id>: { value?, lines? } } }, read from its last part
 * that has one (an expression's value, else a chain's last typed line). A
 * chain line "N = 1320" gives its last right-hand side when that is a plain
 * number. Returns { value, latex } (value: what a fork compares; latex: the
 * line as typed, for a recall), or null.
 */
/** Simple LaTeX as plain text for a recall: N=6\times5 -> "N = 6 × 5", \frac{1}{2} -> "1/2". */
export function latexWords(latex) {
  let t = String(latex || '');
  for (let k = 0; k < 4 && /\\[dt]?frac\{/.test(t); k++) t = t.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)').replace(/\(([\w.]+)\)\/\(([\w.]+)\)/g, '$1/$2');
  return t.replace(/\\(?:times|cdot)/g, ' × ').replace(/\\div/g, ' ÷ ').replace(/\\leq?\b/g, ' ≤ ').replace(/\\geq?\b/g, ' ≥ ')
    .replace(/\\sqrt\{([^{}]*)\}/g, '√($1)').replace(/\\(?:left|right)/g, '').replace(/\\[,;! ]/g, ' ').replace(/\\([a-zA-Z]+)/g, '$1')
    .replace(/[{}]/g, '').replace(/\s*([=<>+])\s*/g, ' $1 ').replace(/\s+/g, ' ').trim();
}

export function typedAnswer(response) {
  if (typeof response === 'number') return Number.isFinite(response) ? { value: String(response), latex: null } : null;
  if (typeof response === 'string') { const t = response.trim(); return t ? { value: t, latex: null } : null; }
  const parts = response && typeof response === 'object' && response.parts && typeof response.parts === 'object' ? Object.values(response.parts) : [];
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i] || {};
    let line = typeof p.value === 'string' || typeof p.value === 'number' ? String(p.value) : null;
    if (line == null && Array.isArray(p.lines)) line = [...p.lines].reverse().find((l) => typeof l === 'string' && l.trim()) ?? null;
    if (line == null || !line.trim()) continue;
    const flat = line.replace(/\\[,;!: ]|\s+/g, '');
    if (NUM.test(flat)) return { value: flat, latex: null };
    const rhs = flat.split('=').pop();
    return { value: NUM.test(rhs) ? rhs : line.trim(), latex: line.trim() };
  }
  return null;
}

/**
 * All signals one graded response carries. Absent ones are omitted.
 * @param {{response?: object, result?: object}} graded
 * @returns {Record<string,string>}
 */
export function signalsOf({ response, result } = {}) {
  const r = response && typeof response === 'object' ? response : {};
  const g = result && typeof result === 'object' ? result : {};
  const out = {};
  const put = (k, v) => { const t = text(v); if (t != null) out[k] = t; };
  put('option', r.selectedOptionId ?? r.optionId ?? r.selected);
  put('value', r.value ?? r.answer ?? r.numeric ?? typedAnswer(response)?.value);
  if (typeof g.isCorrect === 'boolean') out.correct = String(g.isCorrect);
  put('confidence', r.confidence ?? g.confidence);
  put('mistake', g.mistakeId ?? r.mistakeId);
  put('idea', g.ideaId ?? r.ideaId);
  put('misconception', g.misconception ?? r.misconception);
  return out;
}

/**
 * Signals of a poe-predict@1 submit (its 'poe:prediction-submitted' payload:
 * prediction, isCorrect, misconception, confidence). A prediction is never
 * Checked, so it never reaches question:graded; LessonEngine routes it here
 * so a graded fork on a POE slide still fires (P-077).
 * @param {object} payload
 * @returns {Record<string,string>}
 */
export function predictionSignals(payload = {}) {
  const p = payload && typeof payload === 'object' ? payload : {};
  return signalsOf({
    response: { selectedOptionId: p.prediction, confidence: p.confidence, misconception: p.misconception },
    result: typeof p.isCorrect === 'boolean' ? { isCorrect: p.isCorrect } : {},
  });
}

/** The misconception / mistake id a set of signals carries, or null. */
export const ideaOf = (signals) => (signals && (signals.misconception || signals.mistake)) || null;

/**
 * signals + `held: <id>` when the answer's id is held / testing in `stateOf`
 * (id -> state, the record counting this answer). Returns a new object.
 * @param {Record<string,string>} signals
 * @param {(id: string) => string|null} stateOf
 */
export function ideaSignals(signals, stateOf) {
  const out = { ...(signals || {}) };
  const id = ideaOf(out);
  const st = id && typeof stateOf === 'function' ? stateOf(id) : null;
  if (st === 'held' || st === 'testing') out.held = id;
  return out;
}

/** Does this fork need the learner's misconception record? */
export const needsIdeas = (fork) => !!fork && (fork.on === 'held' || UNLESS.includes(fork.unless));

/** A numeric-aware equality: "1320" and "1320.0" are the same value. */
function sameValue(a, b) {
  if (a === b) return true;
  const x = Number(a), y = Number(b);
  return Number.isFinite(x) && Number.isFinite(y) && x === y;
}

/**
 * Which path a fork takes. `fork = { on, paths: {<signal>: ref|null, default} }`.
 * Returns { path, matched } - path is a detour ref or null (stay on the spine);
 * matched is the signal value that hit, or 'default', or null.
 * @param {object} fork
 * @param {Record<string,string>} signals from signalsOf (or {choice})
 * @param {{stateOf: (id) => string|null}} [ideas] the record before this answer (for `unless`)
 */
export function pickPath(fork, signals, ideas = null) {
  if (!fork || typeof fork !== 'object' || !fork.paths) return { path: null, matched: null };
  // `unless: "retired"`: no detour for an idea the learner already retired
  // (state from BEFORE this answer). Without a record the fork works as before.
  if (fork.unless === 'retired' && ideas && typeof ideas.stateOf === 'function') {
    const id = (signals && signals.held) || ideaOf(signals);
    if (id && ideas.stateOf(id) === 'retired') return { path: null, matched: null, blocked: 'retired' };
  }
  const have = signals && signals[fork.on];
  const paths = fork.paths;
  if (have != null) {
    for (const k of Object.keys(paths)) {
      if (k === 'default') continue;
      if (fork.on === 'value' ? sameValue(k, have) : k === have) {
        return { path: paths[k] || null, matched: k };
      }
    }
  }
  if (Object.prototype.hasOwnProperty.call(paths, 'default')) return { path: paths.default || null, matched: 'default' };
  return { path: null, matched: null };
}

/**
 * The learner's answer as words, for a `{{recall:id}}` slot: the typed value,
 * or the text of the option they chose. null when nothing readable.
 * @param {object} data the question's authored data
 * @param {object} response what getResponse() returned
 */
export function answerTextOf(data, response) {
  const r = response && typeof response === 'object' ? response : {};
  const direct = text(r.value ?? r.answer ?? r.numeric);
  if (direct != null) return direct;
  const typed = typedAnswer(response);
  // A recall slot makes the text inert (recallSlot.js), so maths goes in as plain words, not $latex$.
  if (typed) return typed.latex ? latexWords(typed.latex) : typed.value;
  const id = r.selectedOptionId ?? r.optionId ?? r.selected;
  if (id == null) return null;
  const opt = (Array.isArray(data?.options) ? data.options : []).find((o) => o && o.id === id);
  const t = opt ? (typeof opt.text === 'object' ? opt.text?.en : opt.text) : null;
  return text(t) ?? text(id);
}
