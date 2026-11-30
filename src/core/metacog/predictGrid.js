/**
 * predictGrid.js - the pure model of predict-grid@1 (Q-135c S3). No DOM, no clock.
 * The plugin (src/plugins/questions/predict-grid/v1/index.js) only draws and wires this.
 *
 * Item:
 *   { type: 'predict-grid@1', id, stem: { en },
 *     columns:  [{ id, label: { en }, world?: '<worldId>', cast?: '<SimFigure role>', note?: { en } }]   2-4
 *     rows:     [{ id, text: { en }, outcomes?: ['<outcomeId>', ...] }]                                  1-6
 *     outcomes: [{ id, text: { en } }]   2-5, shared; a row may restrict itself to a subset (>= 2)
 *     answers:  { <colId>: { <rowId>: <outcomeId> } }   what each column (a model, a rule) predicts = the key
 *     observed?: { <rowId>: <outcomeId> }              what really happens (the showdown needs every row)
 *     confidence?: true                                 one stake chip per column
 *     reveal?: 'worlds' | 'cells'    default 'worlds' when a column has a world and the item a simulation
 *     skin?: 'table' | 'showdown'    default 'table'; showdown needs observed
 *     explain?: { <colId>: { en } }, simulation?: { src, role? } }
 * Response: { cells: { <colId>: { <rowId>: <outcomeId> } }, confidence?: { <colId>: 1|2|3 } }
 * score(): { isCorrect (every cell right), score: right/total, feedback, cells: { col: { row: bool } }, right, total }
 * Cell order is row-major (row 1: every column, then row 2 ...): the tap order and the keyboard order.
 * Events (the plugin writes them through the lesson ctx; first Check only):
 *   per staked column: logStake(level, columnAllRight, { questionId, columnId })   gridStakes()
 *   one 'grid' row { questionId, right, total, columns: [{ columnId, right, total, confidence? }] }   gridEvent()
 *   'world' { questionId, world, from, via: 'grid' } per column world play                           worldEvent()
 */

export const REVEALS = ['worlds', 'cells'];
export const SKINS = ['table', 'showdown'];
export const LIMITS = { columns: [2, 4], rows: [1, 6], outcomes: [2, 5] };

const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const own = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k);
export const text = (v) => (v == null ? '' : typeof v === 'string' ? v : String(v.en ?? ''));

/** Columns, rows and outcomes with ids (entries without a string id, or a repeated id, dropped). */
function listOf(arr) {
  const seen = new Set();
  const out = [];
  for (const x of Array.isArray(arr) ? arr : []) {
    if (!isObj(x) || typeof x.id !== 'string' || !x.id || seen.has(x.id)) continue;
    seen.add(x.id);
    out.push(x);
  }
  return out;
}

/** The outcomes a row offers (its own subset when it lists >= 2 known ids, else all). */
export function rowOutcomes(item, row) {
  const all = listOf(item?.outcomes);
  const r = typeof row === 'string' ? listOf(item?.rows).find((x) => x.id === row) : row;
  if (!r || !Array.isArray(r.outcomes)) return all;
  const ids = new Set(r.outcomes);
  const sub = all.filter((o) => ids.has(o.id));
  return sub.length >= 2 ? sub : all;
}

/** Normalised view of an item: lists, the resolved reveal and skin, and the flags. */
export function normalise(item = {}) {
  const columns = listOf(item.columns);
  const rows = listOf(item.rows);
  const outcomes = listOf(item.outcomes);
  const observed = isObj(item.observed) ? item.observed : null;
  const fullObserved = !!observed && rows.length > 0 && rows.every((r) => typeof observed[r.id] === 'string');
  const anyWorld = columns.some((c) => typeof c.world === 'string' && c.world);
  const reveal = REVEALS.includes(item.reveal) ? item.reveal : (anyWorld && item.simulation?.src ? 'worlds' : 'cells');
  const skin = item.skin === 'showdown' && fullObserved ? 'showdown' : 'table';
  return {
    id: item.id ?? null, columns, rows, outcomes,
    answers: isObj(item.answers) ? item.answers : {},
    observed, fullObserved, confidence: item.confidence === true, reveal, skin,
    explain: isObj(item.explain) ? item.explain : {},
  };
}

/**
 * What runs in this mount. assess (a test host or hideHints): no worlds, no showdown,
 * cells + confidence only. canWorld(colWorld) (optional): false drops a column's play.
 */
export function featuresOf(item = {}, { assess = false } = {}) {
  const n = normalise(item);
  const a = assess || item.hideHints === true;
  return {
    assess: a,
    confidence: n.confidence,
    reveal: a ? 'cells' : n.reveal,
    showdown: !a && n.skin === 'showdown',
    cast: !a && n.columns.some((c) => typeof c.cast === 'string' && c.cast),
  };
}

/** Every cell, row-major: [{ col, row, i }]. */
export function cellsOf(item) {
  const { columns, rows } = normalise(item);
  const out = [];
  for (const r of rows) for (const c of columns) out.push({ col: c.id, row: r.id, i: out.length });
  return out;
}

/** The learner's pick for one cell, or null. */
export const cellValue = (cells, col, row) => (own(cells, col) && typeof cells[col]?.[row] === 'string' ? cells[col][row] : null);

/** A new cells map with one cell set (outcome null clears it). Only outcomes the row offers are kept. */
export function setCell(item, cells, col, row, outcome) {
  const out = {};
  for (const [c, m] of Object.entries(isObj(cells) ? cells : {})) out[c] = { ...(isObj(m) ? m : {}) };
  if (outcome == null) { if (out[col]) delete out[col][row]; return out; }
  if (!rowOutcomes(item, row).some((o) => o.id === outcome)) return out;
  out[col] = { ...(out[col] || {}), [row]: outcome };
  return out;
}

export const filledCount = (item, cells) => cellsOf(item).filter((x) => cellValue(cells, x.col, x.row)).length;
export const isComplete = (item, cells) => { const all = cellsOf(item); return all.length > 0 && all.every((x) => cellValue(cells, x.col, x.row)); };

/** The next empty cell after index `from` (row-major, wrapping), or null when all are filled. */
export function nextEmpty(item, cells, from = -1) {
  const all = cellsOf(item);
  for (let k = 1; k <= all.length; k++) {
    const x = all[(from + k + all.length) % all.length];
    if (!cellValue(cells, x.col, x.row)) return x;
  }
  return null;
}

/** Grid keyboard move: dir 'left'|'right'|'up'|'down'|'home'|'end' from index i. */
export function moveIndex(item, i, dir) {
  const { columns, rows } = normalise(item);
  const nc = columns.length, total = nc * rows.length;
  if (!total) return 0;
  const r = Math.floor(i / nc), c = i % nc;
  if (dir === 'right') return Math.min(total - 1, i + 1);
  if (dir === 'left') return Math.max(0, i - 1);
  if (dir === 'down') return r + 1 < rows.length ? i + nc : i;
  if (dir === 'up') return r > 0 ? i - nc : i;
  if (dir === 'home') return r * nc;
  if (dir === 'end') return r * nc + nc - 1;
  return i;
}

const level = (v) => (v === 1 || v === 2 || v === 3 ? v : (v === '1' || v === '2' || v === '3' ? Number(v) : null));

/** Response from the live state; confidence only for staked known columns. */
export function responseOf(item, cells, confidence = null) {
  const { columns } = normalise(item);
  const out = { cells: {} };
  for (const c of columns) {
    const m = {};
    for (const x of cellsOf(item)) if (x.col === c.id) { const v = cellValue(cells, c.id, x.row); if (v) m[x.row] = v; }
    if (Object.keys(m).length) out.cells[c.id] = m;
  }
  if (isObj(confidence)) {
    const conf = {};
    for (const c of columns) { const l = level(confidence[c.id]); if (l) conf[c.id] = l; }
    if (Object.keys(conf).length) out.confidence = conf;
  }
  return out;
}

/** A saved state that still fits the item (unknown cells / outcomes dropped), or null. */
export function restoreResponse(item, s) {
  if (!isObj(s) || !isObj(s.cells)) return null;
  let cells = {};
  for (const x of cellsOf(item)) { const v = cellValue(s.cells, x.col, x.row); if (v) cells = setCell(item, cells, x.col, x.row, v); }
  return responseOf(item, cells, s.confidence);
}

/** Per column: { columnId, right, total, allRight, confidence? } (key = answers). */
export function columnResults(item, response) {
  const { columns, rows, answers } = normalise(item);
  const cells = isObj(response?.cells) ? response.cells : {};
  const conf = isObj(response?.confidence) ? response.confidence : {};
  return columns.map((c) => {
    let right = 0;
    for (const r of rows) { const v = cellValue(cells, c.id, r.id); if (v && v === answers[c.id]?.[r.id]) right++; }
    const out = { columnId: c.id, right, total: rows.length, allRight: rows.length > 0 && right === rows.length };
    const l = level(conf[c.id]);
    if (l) out.confidence = l;
    return out;
  });
}

/** Static score. */
export function score(item, response) {
  const { columns, rows, answers } = normalise(item);
  const total = columns.length * rows.length;
  const got = isObj(response?.cells) ? response.cells : {};
  const cells = {};
  let right = 0;
  for (const c of columns) {
    cells[c.id] = {};
    for (const r of rows) {
      const ok = !!cellValue(got, c.id, r.id) && cellValue(got, c.id, r.id) === answers[c.id]?.[r.id];
      cells[c.id][r.id] = ok;
      if (ok) right++;
    }
  }
  const any = cellsOf(item).some((x) => cellValue(got, x.col, x.row));
  const isCorrect = total > 0 && right === total;
  const feedback = !any ? 'No answer.'
    : isCorrect ? `Every prediction right: ${right} of ${total}.`
    : `${right} of ${total} predictions right.`;
  return { isCorrect, score: total ? right / total : 0, feedback, cells, right, total };
}

/**
 * Showdown rounds, one per row (needs observed): the observed outcome, and per column the
 * key's prediction, whether it matches (wins the round), the learner's call and whether that
 * call was right (the learner is the referee: their score is the accuracy of their calls).
 * -> { rounds: [{ rowId, observed, calls: [{ columnId, predicted, wins, call, callRight }], winners }],
 *      tally: { colId: wins }, leaders: [colIds], calledRight, calls, total: rows }
 */
export function showdown(item, response = null) {
  const n = normalise(item);
  const cells = isObj(response?.cells) ? response.cells : {};
  const tally = Object.fromEntries(n.columns.map((c) => [c.id, 0]));
  let calledRight = 0, calls = 0;
  const rounds = n.rows.map((r) => {
    const obs = n.observed?.[r.id] ?? null;
    const cs = n.columns.map((c) => {
      const predicted = n.answers[c.id]?.[r.id] ?? null;
      const wins = !!obs && predicted === obs;
      if (wins) tally[c.id]++;
      const call = cellValue(cells, c.id, r.id);
      const callRight = !!call && call === predicted;
      calls++; if (callRight) calledRight++;
      return { columnId: c.id, predicted, wins, call, callRight };
    });
    return { rowId: r.id, observed: obs, calls: cs, winners: cs.filter((x) => x.wins).map((x) => x.columnId) };
  });
  const top = Math.max(0, ...Object.values(tally));
  const leaders = top > 0 ? n.columns.filter((c) => tally[c.id] === top).map((c) => c.id) : [];
  return { rounds, tally, leaders, calledRight, calls, total: n.rows.length };
}

/**
 * Showdown copy mode (P-094). 'models' (default): rival models of ONE world
 * (Thomson vs Rutherford, even when each plays in its own sim world): one real
 * result per row, the models that predicted it win. 'worlds' (opt in with
 * `showdownCopy: "worlds"`): each column is its own world with its own real
 * result (SST rule worlds); `observed` is the goal a world may reach, and no
 * column reads as the one true answer. Not inferred from reveal "worlds": the
 * rival-model showdown uses that reveal too.
 */
export function showdownMode(item = {}) {
  return item?.showdownCopy === 'worlds' ? 'worlds' : 'models';
}

/**
 * English fallbacks for the showdown copy, per mode; i18n key
 * `predictGrid.showdown.<mode>.<name>`. {params} are filled by the caller.
 */
export const SHOWDOWN_COPY = Object.freeze({
  models: Object.freeze({
    title: 'Who called it?',
    sub: 'One round for each row. The real result is shown, and every model that predicted it wins the round. You are the referee: see how many of your calls were right.',
    obs: 'What really happens: ',
    pred: 'Predicted ',
    ribbon: 'Called it!',
    ribbonTop: 'Top model',
    finalTail: 'called {n} of {total}.',
    finalNone: 'No model called any round.',
    ref: 'Your calls as referee: {right} of {calls} right',
    sayWin: '{obs}. {names} called it.',
    sayNone: '{obs}. Nobody called it.',
    ledgerH: 'Which model predicted what was observed',
    ledgerSub: "Each row: the observed result, and whether each model's prediction matches it.",
    ledgerObs: 'Observed',
    ledgerYes: 'Matches',
    ledgerNo: 'Predicts {out}',
    ledgerFoot: 'Matches',
    ledgerRef: 'Your predictions for the models: {right} of {calls} right.',
  }),
  worlds: Object.freeze({
    title: 'Who called each world?',
    sub: 'One round for each row. Each world plays by its own rule and shows its own result. A world wins the round when its result is the goal. You are the referee: see how many of your calls were right.',
    obs: 'Goal: ',
    pred: 'In this world: ',
    ribbon: 'Reached it!',
    ribbonTop: 'Top world',
    finalTail: 'reached the goal in {n} of {total}.',
    finalNone: 'No world reached the goal in any round.',
    ref: 'Your calls for the worlds: {right} of {calls} right',
    sayWin: 'Goal: {obs}. {names} reached it.',
    sayNone: 'Goal: {obs}. No world reached it.',
    ledgerH: 'What happens in each world',
    ledgerSub: 'Each row: the goal, and what really happens in each world.',
    ledgerObs: 'Goal',
    ledgerYes: 'Reaches the goal',
    ledgerNo: '{out}',
    ledgerFoot: 'Reach the goal',
    ledgerRef: 'Your predictions for the worlds: {right} of {calls} right.',
  }),
});

/** Running scoreboard after `upTo` rounds (0 = none shown yet). */
export function tallyAfter(sd, upTo) {
  const t = Object.fromEntries(Object.keys(sd.tally).map((k) => [k, 0]));
  sd.rounds.slice(0, Math.max(0, upTo)).forEach((r) => r.winners.forEach((w) => { t[w]++; }));
  return t;
}

/** The scene's button that runs it (fire/run/play/start/go, else the first button), or null. Pure on CONTROLS. */
export function fireControlOf(sceneOrClass) {
  const C = typeof sceneOrClass === 'function' ? sceneOrClass : sceneOrClass?.constructor;
  const btns = (Array.isArray(C?.CONTROLS) ? C.CONTROLS : []).filter((c) => c && c.type === 'button' && typeof c.id === 'string');
  const pref = ['fire', 'run', 'play', 'start', 'go', 'launch'];
  return (btns.find((b) => pref.includes(b.id)) || btns[0])?.id ?? null;
}

/** Column world plays for the worlds reveal: [{ columnId, world|null }] (null: mark only). */
export function worldPlan(item, canWorld = () => true) {
  return normalise(item).columns.map((c) => ({
    columnId: c.id,
    world: typeof c.world === 'string' && c.world && canWorld(c.world) ? c.world : null,
  }));
}

/** logStake calls for the staked columns: [{ columnId, level, correct }]. */
export function gridStakes(item, response) {
  return columnResults(item, response).filter((c) => c.confidence).map((c) => ({ columnId: c.columnId, level: c.confidence, correct: c.allRight }));
}

/** The one 'grid' calibration row's data. */
export function gridEvent(item, response, result = score(item, response)) {
  return {
    questionId: item?.id ?? null,
    right: result.right, total: result.total,
    columns: columnResults(item, response).map(({ columnId, right, total, confidence }) => ({ columnId, right, total, ...(confidence ? { confidence } : {}) })),
  };
}

/** A 'world' calibration row's data for one column play. */
export const worldEvent = (item, world, from) => ({ questionId: item?.id ?? null, world, from: from ?? null, via: 'grid' });

/**
 * Lint helper for thinking-lint. -> [{ code, level: 'fail'|'warn', where, detail }]
 * opts: { worlds: [ids the companion scene declares] | null, casts: [allowed cast names] | null }
 * Codes (fail): shape stem columns column-id column-dup column-label rows row-id row-dup row-text
 *   outcomes outcome-id outcome-dup outcome-text row-outcome answers answer-missing answer-unknown
 *   answer-outside-row observed-unknown showdown-observed showdown-copy reveal skin confidence world
 *   worlds-none worlds-sim explain-column cast
 * Codes (warn): same-columns (two columns predict the same everywhere: the grid cannot tell
 *   them apart), no-winner (a showdown round nobody wins), all-win (every column wins every
 *   round: nothing to referee)
 */
export function gridProblems(item, { worlds = null, casts = null } = {}) {
  const P = [];
  const add = (code, where, detail, lv = 'fail') => P.push({ code, level: lv, where, detail });
  if (!isObj(item)) { add('shape', 'item', 'is not an object'); return P; }
  if (!text(item.stem).trim()) add('stem', 'stem', 'has no stem text');
  const chk = (key, [lo, hi], idCode, dupCode, textKey, textCode) => {
    const raw = Array.isArray(item[key]) ? item[key] : [];
    if (!Array.isArray(item[key]) || raw.length < lo || raw.length > hi) add(key, key, `needs ${lo}-${hi} entries (has ${raw.length})`);
    const seen = new Set();
    raw.forEach((x, i) => {
      if (!isObj(x) || typeof x.id !== 'string' || !x.id) { add(idCode, `${key}[${i}]`, 'has no id'); return; }
      if (seen.has(x.id)) add(dupCode, `${key}[${i}]`, `repeats id "${x.id}"`);
      seen.add(x.id);
      if (!text(x[textKey]).trim()) add(textCode, `${key}.${x.id}`, `has no ${textKey} text`);
    });
  };
  chk('columns', LIMITS.columns, 'column-id', 'column-dup', 'label', 'column-label');
  chk('rows', LIMITS.rows, 'row-id', 'row-dup', 'text', 'row-text');
  chk('outcomes', LIMITS.outcomes, 'outcome-id', 'outcome-dup', 'text', 'outcome-text');
  const n = normalise(item);
  const oIds = new Set(n.outcomes.map((o) => o.id));
  for (const r of n.rows) {
    if (r.outcomes == null) continue;
    if (!Array.isArray(r.outcomes)) { add('row-outcome', `rows.${r.id}.outcomes`, 'is not a list'); continue; }
    const bad = r.outcomes.filter((o) => !oIds.has(o));
    if (bad.length) add('row-outcome', `rows.${r.id}.outcomes`, `unknown outcome(s) ${bad.join(', ')}`);
    if (r.outcomes.filter((o) => oIds.has(o)).length < 2) add('row-outcome', `rows.${r.id}.outcomes`, 'a row subset needs at least 2 known outcomes');
  }
  if (!isObj(item.answers)) add('answers', 'answers', 'is missing (the key: what each column predicts)');
  else {
    for (const k of Object.keys(item.answers)) if (!n.columns.some((c) => c.id === k)) add('answers', `answers.${k}`, 'is not a column id');
    for (const c of n.columns) for (const r of n.rows) {
      const v = item.answers[c.id]?.[r.id];
      if (typeof v !== 'string') { add('answer-missing', `answers.${c.id}.${r.id}`, 'has no predicted outcome'); continue; }
      if (!oIds.has(v)) add('answer-unknown', `answers.${c.id}.${r.id}`, `"${v}" is not an outcome id`);
      else if (!rowOutcomes(item, r).some((o) => o.id === v)) add('answer-outside-row', `answers.${c.id}.${r.id}`, `"${v}" is not one of the row's outcomes`);
    }
  }
  if (item.observed != null) {
    if (!isObj(item.observed)) add('observed-unknown', 'observed', 'is not an object map');
    else for (const [k, v] of Object.entries(item.observed)) {
      if (!n.rows.some((r) => r.id === k)) add('observed-unknown', `observed.${k}`, 'is not a row id');
      else if (!oIds.has(v)) add('observed-unknown', `observed.${k}`, `"${v}" is not an outcome id`);
    }
  }
  if (item.skin != null && !SKINS.includes(item.skin)) add('skin', 'skin', `must be one of ${SKINS.join(', ')}`);
  if (item.skin === 'showdown' && !n.fullObserved) add('showdown-observed', 'observed', 'the showdown skin needs an observed outcome for every row');
  if (item.showdownCopy != null && item.showdownCopy !== 'models' && item.showdownCopy !== 'worlds') add('showdown-copy', 'showdownCopy', 'must be models or worlds');
  if (item.reveal != null && !REVEALS.includes(item.reveal)) add('reveal', 'reveal', `must be one of ${REVEALS.join(', ')}`);
  if (item.confidence != null && typeof item.confidence !== 'boolean') add('confidence', 'confidence', 'must be true or false');
  const colWorlds = n.columns.filter((c) => c.world != null);
  for (const c of colWorlds) {
    if (typeof c.world !== 'string' || !c.world) add('world', `columns.${c.id}.world`, 'must be a world id');
    else if (Array.isArray(worlds) && !worlds.includes(c.world)) add('world', `columns.${c.id}.world`, `"${c.world}" is not in the scene's WORLDS (${worlds.join(', ') || 'none'})`);
  }
  if (item.reveal === 'worlds') {
    if (!colWorlds.length) add('worlds-none', 'reveal', 'reveal "worlds" but no column has a world');
    if (!item.simulation?.src) add('worlds-sim', 'reveal', 'reveal "worlds" needs a companion simulation');
  } else if (colWorlds.length && !item.simulation?.src) add('worlds-sim', 'simulation', 'columns have worlds but the item has no companion simulation');
  if (item.explain != null) {
    if (!isObj(item.explain)) add('explain-column', 'explain', 'is not an object map');
    else for (const k of Object.keys(item.explain)) if (!n.columns.some((c) => c.id === k)) add('explain-column', `explain.${k}`, 'is not a column id');
  }
  for (const c of n.columns) {
    if (c.cast == null) continue;
    if (typeof c.cast !== 'string' || !c.cast) add('cast', `columns.${c.id}.cast`, 'must be a figure name');
    else if (Array.isArray(casts) && !casts.includes(c.cast)) add('cast', `columns.${c.id}.cast`, `"${c.cast}" is not a figure (${casts.join(', ')})`);
  }
  // Teaching warnings.
  if (isObj(item.answers) && n.rows.length) {
    const sig = (c) => n.rows.map((r) => item.answers[c.id]?.[r.id] ?? '').join('|');
    for (let i = 0; i < n.columns.length; i++) for (let j = i + 1; j < n.columns.length; j++) {
      if (sig(n.columns[i]) === sig(n.columns[j])) add('same-columns', `columns.${n.columns[i].id}+${n.columns[j].id}`, 'predict the same outcome on every row: the grid cannot tell them apart', 'warn');
    }
  }
  if (n.skin === 'showdown') {
    const sd = showdown(item);
    sd.rounds.forEach((r) => { if (!r.winners.length) add('no-winner', `observed.${r.rowId}`, 'no column predicted what happens: a round nobody wins', 'warn'); });
    if (sd.rounds.length && sd.rounds.every((r) => r.winners.length === n.columns.length)) add('all-win', 'observed', 'every column wins every round: nothing to referee', 'warn');
  }
  return P;
}
