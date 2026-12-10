/**
 * misconceptions.js - the misconception record (P-086). Pure: no DOM, no
 * IndexedDB, no clock except the `now` passed in.
 *
 * One belief state per learner x misconception id, across items, item types
 * and subjects, computed on read from ONE profile's calibrationEvents rows
 * (no store of its own, no migration). Ids are the kit lists' ids:
 * docs/misconceptions-science.json, -sst.json (science / SST) and
 * docs/math-mistakes.json (maths mistakeId).
 *
 *   record(events, now, { catalog? }) -> Map<id, Idea>
 *
 * Idea = { id, state, belief, evidence, counter, lastSeen, sources, items,
 *   evidenceItems, testItems, keys, testKeys, due, nextReaskAt, firstAt,
 *   retiredAt?, relapses, history, museum?, known?, subject?, label? }
 *
 * Observations (one row can give several):
 *   evidence  a wrong pick / line / prediction tagged with the id. Weight = the
 *             stake on that answer: pebble 1, stone 2, boulder 3 (no stake = 1).
 *             Sources: theory held rows (mcq, poe), `tested` rows (picked id),
 *             probe rows (mcq probe/whatIf, sd@2 tagged wrongIdea), poe rows,
 *             maths `mistake` rows (mistakeId), bug-hunt naming misses, P-085
 *             `whatif` rows (a wrong prediction on a tagged lever x output),
 *             decision-problem@1 `path` rows (a tagged trap picked first in pass 1),
 *             and a wrong practice re-ask of an item that evidenced the id.
 *   counter   a right answer on an item that tests the id (a `tested` row with
 *             correct, a right stake / poe / maths final on an item already
 *             linked to the id, a named bug hunt, a right re-ask, a right first pick in
 *             pass 1 at a decision-problem step whose options carry the id: `tests`).
 * One answer often writes several rows (theory + tested + probe + stake):
 * rows on the same id x item within WINDOW are one observation.
 *
 * States (per id, walked in time order):
 *   suspected  some evidence, not yet held
 *   held       evidence >= 2 from at least 2 different items, or one confident
 *              (stone / boulder) miss
 *   testing    answered right on an item that tests it since the last evidence,
 *              or a re-ask is due (a key it was evidenced on is >= 2 days old)
 *   retired    right on the SAME questionKey >= REASK_DAYS[0] (2) days after it
 *              was evidenced there (the museum rule; nothing else retires)
 *   A new evidence after `retired` sends the idea back to `held` (a relapse:
 *   kept in `relapses` and `history`, never hidden).
 *
 * The museum (museum.js) is a view over this record: each entry with museum
 * data carries `museum`, computed by the exact Q-135c rule, so museum output
 * is unchanged (parity test in tests/unit/misconceptions.test.js).
 */
import { REASK_DAYS } from './surprise.js';

export const DAY = 86400e3;
/** Rows of one answer arrive within this many ms of each other. */
export const WINDOW = 120e3;
export const STATES = ['suspected', 'held', 'testing', 'retired'];
export const STAKE_WEIGHT = { 1: 1, 2: 2, 3: 3 };
export const weightOf = (confidence) => STAKE_WEIGHT[Number(confidence)] || 1;

const ms = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? t : null; };
const str = (v) => (typeof v === 'string' && v ? v : null);
const byAt = (a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0);
const bundleOfKey = (k) => (typeof k === 'string' && k.includes('::') ? k.split('::')[0] : null);

// ---------------------------------------------------------------- museum pass

/**
 * The Q-135c museum rule, unchanged (it was museum.theories()). Returns the
 * theories in first-held order.
 */
export function museumPass(events, now = new Date()) {
  const map = new Map();
  const rows = (events || []).filter((e) => e && e.data && typeof e.data === 'object').sort(byAt);
  const retired = [];
  for (const e of rows) {
    const d = e.data;
    const m = str(d.misconception);
    if (!m) continue;
    // decision-problem path rows (P-125): only a pass-1 first pick is a held theory (exploring is free)
    if (e.kind === 'path' && !(d.act === 'choice' && d.pass === 1 && d.first === true)) continue;
    if (e.kind === 'theory' && d.phase === 'retired') { retired.push(e); continue; }
    if (e.kind === 'theory' && d.phase !== 'held') continue;
    let t = map.get(m);
    if (!t) {
      t = { misconception: m, keys: {}, questionId: d.questionId ?? d.blockId ?? null, heldAt: e.at, via: e.kind === 'theory' ? d.via : e.kind, state: 'held' };
      map.set(m, t);
    }
    const k = str(d.questionKey);
    if (k && !t.keys[k]) t.keys[k] = e.at;
  }
  for (const e of retired) {
    const t = map.get(e.data.misconception);
    const k = str(e.data.questionKey);
    if (!t || t.state === 'retired' || !k || !t.keys[k]) continue;
    const h = ms(t.keys[k]); const r = ms(e.at);
    if (h == null || r == null || r < h + REASK_DAYS[0] * DAY) continue;
    t.state = 'retired'; t.retiredAt = e.at; t.retiredKey = k;
  }
  const n = now.getTime();
  for (const t of map.values()) {
    if (t.state === 'retired') continue;
    if (Object.values(t.keys).some((at) => (ms(at) ?? Infinity) + REASK_DAYS[0] * DAY <= n)) t.state = 'due';
  }
  return [...map.values()];
}

// ---------------------------------------------------------------- tagging

/**
 * Ids an item's authored data tests: options[].misconception, any
 * mistakes[].mistakeId (maths parts), a bug-hunt part's mistakeId, sd@2
 * rubric[].wrongIdeas[].tag, what-if lever x output `misconception`. Walks the
 * whole object (bounded depth); returns unique ids in first-seen order.
 */
export function idsTestedBy(data) {
  const out = [];
  // decision-problem@1 (P-125): its evidence comes from pass-1 `path` choice rows, per step; a generic
  // `tested` row would log every tagged id of the item as missed or passed together.
  if (data && data.type === 'decision-problem@1') return out;
  const add = (v) => { if (typeof v === 'string' && v && !out.includes(v)) out.push(v); };
  const walk = (v, depth, inWrongIdeas) => {
    if (!v || typeof v !== 'object' || depth > 8) return;
    if (Array.isArray(v)) { for (const x of v) walk(x, depth + 1, inWrongIdeas); return; }
    for (const [k, x] of Object.entries(v)) {
      if (k === 'misconception' || k === 'mistakeId') add(x);
      else if (k === 'tag' && inWrongIdeas) add(x);
      else if (x && typeof x === 'object') walk(x, depth + 1, k === 'wrongIdeas');
    }
  };
  walk(data, 0, false);
  return out;
}

/**
 * The `tested` calibration row's data for one graded answer of a tagged item,
 * or null when the item tests no id (untagged content writes nothing).
 * picked = the id the answer showed (signal misconception / mistake), if any.
 */
export function testedEvent({ data, questionKey, correct, picked, confidence, via } = {}) {
  const ids = idsTestedBy(data);
  if (!ids.length) return null;
  const d = { ids, correct: !!correct, picked: str(picked) };
  if (str(questionKey)) d.questionKey = questionKey;
  if (data && data.id != null) d.questionId = data.id;
  const c = Number(confidence);
  if (c >= 1 && c <= 3) d.confidence = c;
  if (str(via)) d.via = via;
  return d;
}

// ---------------------------------------------------------------- observations

const itemIdOf = (e) => {
  const d = e.data || {};
  return d.questionId ?? d.itemId ?? d.blockId ?? e.ref ?? null;
};

/**
 * Normalise rows into observations. Exported for tests.
 * @returns {Array<{ type: 'ev'|'ctr'|'right'|'reask', id?, item, key, t, at, stake, source, reask? }>}
 */
export function observations(events) {
  const rows = (events || []).filter((e) => e && e.data && typeof e.data === 'object' && ms(e.at) != null).sort(byAt);
  // key <-> item: rows that carry both
  const keyToItem = new Map();
  const itemOf = (e) => {
    const d = e.data;
    const id = itemIdOf(e);
    const b = e.bundleId ?? bundleOfKey(d.questionKey) ?? '';
    if (id != null) return `${b}|${id}`;
    const k = str(d.questionKey);
    return k ? (keyToItem.get(k) || k) : null;
  };
  for (const e of rows) {
    const k = str(e.data.questionKey);
    const id = itemIdOf(e);
    if (k && id != null && !keyToItem.has(k)) keyToItem.set(k, `${e.bundleId ?? bundleOfKey(k) ?? ''}|${id}`);
  }
  const out = [];
  const push = (o) => { if (o.item || o.key) out.push(o); };
  for (const e of rows) {
    const d = e.data;
    const t = ms(e.at);
    const base = { t, at: e.at, item: itemOf(e), key: str(d.questionKey), subject: e.subject ?? null };
    const stake = Number(d.confidence) >= 1 && Number(d.confidence) <= 3 ? Number(d.confidence) : null;
    switch (e.kind) {
      case 'theory':
        if (!str(d.misconception)) break;
        if (d.phase === 'held') push({ ...base, type: 'ev', id: d.misconception, stake, source: d.via === 'poe' ? 'poe' : 'mcq' });
        else if (d.phase === 'retired') push({ ...base, type: 'ctr', id: d.misconception, stake: null, source: 'practice', reask: true });
        break;
      case 'tested': {
        const ids = Array.isArray(d.ids) ? d.ids.filter(str) : [];
        const picked = str(d.picked);
        const src = str(d.via) || 'item';
        if (picked) push({ ...base, type: 'ev', id: picked, stake, source: src });
        if (d.correct === true) for (const id of ids) if (id !== picked) push({ ...base, type: 'ctr', id, stake, source: src });
        break;
      }
      case 'reask':
        if (base.key && typeof d.correct === 'boolean') push({ ...base, type: 'reask', correct: d.correct, source: 'practice' });
        break;
      case 'mistake':
        if (str(d.mistakeId)) push({ ...base, type: 'ev', id: d.mistakeId, stake, source: 'maths' });
        break;
      case 'math-move':
        if (d.move === 'bug-hunt' && str(d.mistakeId)) {
          if (d.named === true) push({ ...base, type: 'ctr', id: d.mistakeId, stake: null, source: 'bug-hunt' });
          else if (d.named === false) push({ ...base, type: 'ev', id: d.mistakeId, stake: null, source: 'bug-hunt' });
        } else if (d.move === 'final' && typeof d.correct === 'boolean') {
          push({ ...base, type: d.correct ? 'right' : 'wrong', source: 'maths' });
        }
        break;
      case 'confidence':
      case 'mcq':
        if (typeof d.correct === 'boolean') push({ ...base, type: d.correct ? 'right' : 'wrong', stake, source: 'stake' });
        if (str(d.misconception) && d.correct !== true) push({ ...base, type: 'ev', id: d.misconception, stake, source: e.kind });
        break;
      case 'whatif': {
        const outs = Array.isArray(d.outputs) ? d.outputs : [d];
        for (const o of outs) {
          if (!o || !str(o.misconception)) continue;
          const right = o.right ?? o.correct;
          if (right === false) push({ ...base, type: 'ev', id: o.misconception, stake: Number(o.confidence ?? d.confidence) || stake, source: 'whatif' });
          else if (right === true) push({ ...base, type: 'ctr', id: o.misconception, stake: null, source: 'whatif' });
        }
        break;
      }
      case 'poe':
        if (str(d.misconception) && d.correct !== true) push({ ...base, type: 'ev', id: d.misconception, stake, source: 'poe' });
        else if (d.correct === true) push({ ...base, type: 'right', stake, source: 'poe' });
        break;
      case 'path':
        // decision-problem@1 (P-125): only the FIRST pick at a step in pass 1 is evidence. A tagged trap
        // picked first is a miss on its id; a right first pick counts right on that step's `tests` ids.
        if (d.act !== 'choice' || d.pass !== 1 || d.first !== true) break;
        if (str(d.misconception) && d.kind !== 'right') push({ ...base, type: 'ev', id: d.misconception, stake, source: 'path' });
        else if (d.kind === 'right') for (const id of (Array.isArray(d.tests) ? d.tests.filter(str) : [])) push({ ...base, type: 'ctr', id, stake: null, source: 'path' });
        break;
      case 'episode-misconception': {
        if (!str(d.id)) break;
        const epStake = d.initialObservation === 'confident-wrong' ? 3 : 1;
        const runKey = str(d.episodeRunId) ? `${d.episodeRunId}::${d.id}` : null;
        if (runKey) {
          const prev = out.find((x) => x.source === 'episode' && x.type === 'ev' && x._epRunKey === runKey);
          if (prev) {
            if (epStake > (prev.stake || 0)) prev.stake = epStake;
            break;
          }
        }
        push({ ...base, type: 'ev', id: d.id, stake: epStake, source: 'episode', episodeRunId: d.episodeRunId ?? null, _epRunKey: runKey });
        break;
      }
      case 'episode-misconception-resolution': {
        if (!str(d.id)) break;
        const res = d.resolution;
        const after = Array.isArray(res?.after) ? res.after : [];
        if (
          res
          && str(res.sourceNodeId)
          && res.performance === 'correct'
          && !res.delayed
          && !after.includes('direct-explanation')
        ) {
          push({ ...base, type: 'ctr', id: d.id, stake: null, source: 'episode', episodeResolved: true });
        }
        break;
      }
      case 'socratic-evidence':
      case 'fork':
      case 'surprise':
        break;
      default:
        // probe (mcq probe / whatIf, sd@2 tagged wrong idea) and any later kind
        // with a misconception tag on a wrong answer
        if (str(d.misconception) && d.correct !== true && d.right !== true) {
          push({ ...base, type: 'ev', id: d.misconception, stake, source: e.kind === 'probe' ? (str(d.source) ? 'descriptive' : 'probe') : e.kind });
        }
    }
  }
  return out;
}

/** Stake of the answer an evidence came from: its own, else a graded stake on the same item within WINDOW. */
function joinStakes(obs) {
  const stakes = obs.filter((o) => (o.type === 'wrong' || o.type === 'right') && o.stake != null);
  for (const o of obs) {
    if (o.type !== 'ev' || o.stake != null) continue;
    const s = stakes.find((x) => x.type === 'wrong' && x.item === o.item && Math.abs(x.t - o.t) <= WINDOW);
    if (s) o.stake = s.stake;
  }
}

/** Merge rows of one answer: same type, id and item within WINDOW of the previous kept one. */
function dedupe(obs) {
  const last = new Map();
  const out = [];
  for (const o of obs) {
    if (o.type !== 'ev' && o.type !== 'ctr') { out.push(o); continue; }
    const k = `${o.type}|${o.id}|${o.item || o.key}`;
    const prev = last.get(k);
    if (prev && o.t - prev.t <= WINDOW) {
      if ((o.stake || 0) > (prev.stake || 0)) prev.stake = o.stake;
      if (!prev.key && o.key) prev.key = o.key;
      if (o.reask) prev.reask = true;
      continue;
    }
    last.set(k, o);
    out.push(o);
  }
  return out;
}

// ---------------------------------------------------------------- record

const blank = (id, at) => ({
  id, state: null, belief: null, evidence: 0, counter: 0, lastSeen: at, firstAt: null, sources: [],
  items: 0, evidenceItems: 0, testItems: 0, keys: {}, testKeys: [], due: false, nextReaskAt: null,
  relapses: [], history: [], reasks: [],
  _ep: { ev: 0, items: new Set(), confident: false }, _items: new Set(), _evItems: new Set(), _keys: new Set(),
});

const setState = (r, s, at, why) => {
  if (r.state === s) return;
  r.state = s;
  r.history.push({ at, state: s, ...(why ? { why } : {}) });
};

/**
 * The record.
 * @param events  calibrationEvents rows of ONE profile (any bundles, any subjects)
 * @param now     Date
 * @param opts.catalog  optional Map id -> { label, subject } (ideaCatalog); sets
 *                      `known`, `subject`, `label` (unknown ids are kept, known=false)
 * @returns {Map<string, object>}
 */
export function record(events, now = new Date(), { catalog = null } = {}) {
  const rec = new Map();
  // Museum ids first, in museum order (museum.theories() reads this order back).
  for (const t of museumPass(events, now)) {
    const r = blank(t.misconception, t.heldAt);
    r.museum = t;
    rec.set(t.misconception, r);
  }
  let obs = observations(events);
  joinStakes(obs);
  // Link items and keys to ids, then turn generic right answers / re-asks into counters.
  const itemIds = new Map(); const keyIds = new Map(); const keyEvIds = new Map();
  const link = (m, k, id) => { if (!k) return; if (!m.has(k)) m.set(k, new Set()); m.get(k).add(id); };
  for (const o of obs) {
    if (o.type !== 'ev' && o.type !== 'ctr') continue;
    link(itemIds, o.item, o.id); link(keyIds, o.key, o.id);
    if (o.type === 'ev') link(keyEvIds, o.key, o.id);
  }
  const extra = [];
  for (const o of obs) {
    if (o.type === 'right') {
      for (const id of itemIds.get(o.item) || []) extra.push({ ...o, type: 'ctr', id });
    } else if (o.type === 'reask') {
      const ids = o.correct ? (keyIds.get(o.key) || []) : (keyEvIds.get(o.key) || []);
      for (const id of ids) extra.push({ ...o, type: o.correct ? 'ctr' : 'ev', id, reask: true, stake: null });
    }
  }
  obs = dedupe(obs.filter((o) => o.type === 'ev' || o.type === 'ctr').concat(extra).sort((a, b) => a.t - b.t || (a.type === b.type ? 0 : a.type === 'ev' ? -1 : 1)));
  // a right answer in the same moment as a wrong one on the same id x item is
  // the same attempt seen twice (e.g. a retry): the wrong one stands
  const evAt = obs.filter((o) => o.type === 'ev');
  obs = obs.filter((o) => o.type === 'ev' || o.episodeResolved === true || !evAt.some((e) => e.id === o.id && e.item === o.item && Math.abs(e.t - o.t) <= WINDOW && !o.reask));

  const delay = REASK_DAYS[0] * DAY;
  for (const o of obs) {
    let r = rec.get(o.id);
    if (!r) { r = blank(o.id, o.at); rec.set(o.id, r); }
    r.lastSeen = o.at;
    if (!r.sources.includes(o.source)) r.sources.push(o.source);
    if (o.item) r._items.add(o.item);
    if (o.key) r._keys.add(o.key);
    if (o.reask) r.reasks.push({ at: o.at, key: o.key, correct: o.type === 'ctr' });
    if (o.type === 'ev') {
      if (r.state === 'retired') {
        r.relapses.push(o.at);
        r._ep = { ev: 0, items: new Set(), confident: false };
        r.keys = {};
        r.belief = 'held';
        setState(r, 'held', o.at, 'relapse');
      }
      const w = weightOf(o.stake);
      r.evidence += w; r._ep.ev += w;
      if (o.item) { r._ep.items.add(o.item); r._evItems.add(o.item); }
      if (o.key && !r.keys[o.key]) r.keys[o.key] = o.at;
      if (Number(o.stake) >= 2) r._ep.confident = true;
      if (!r.firstAt) r.firstAt = o.at;
      const strong = r._ep.confident || (r._ep.ev >= 2 && r._ep.items.size >= 2);
      r.belief = strong || r.belief === 'held' ? 'held' : 'suspected';
      setState(r, r.belief, o.at);
    } else {
      r.counter += 1;
      if (!r.state || r.state === 'retired') continue;
      const h = o.key ? ms(r.keys[o.key]) : null;
      if (h != null && o.t >= h + delay) { r.retiredAt = o.at; r.retiredKey = o.key; setState(r, 'retired', o.at); }
      else setState(r, 'testing', o.at, 'right');
    }
  }

  const n = now.getTime();
  for (const r of rec.values()) {
    if (r.state && r.state !== 'retired') {
      const times = Object.values(r.keys).map(ms).filter((x) => x != null);
      if (times.length) r.nextReaskAt = new Date(Math.min(...times) + delay).toISOString();
      r.due = times.some((x) => x + delay <= n);
      if (r.due && r.state !== 'testing') setState(r, 'testing', now.toISOString(), 'due');
    }
    if (!r.state && r.museum) r.state = r.museum.state === 'retired' ? 'retired' : 'held';
    r.items = r._items.size; r.evidenceItems = r._evItems.size; r.testItems = r._items.size;
    r.testKeys = [...r._keys];
    if (catalog && typeof catalog.get === 'function') {
      const c = catalog.get(r.id);
      r.known = !!c;
      if (c) { if (c.subject) r.subject = c.subject; if (c.label) r.label = c.label; }
    }
    delete r._ep; delete r._items; delete r._evItems; delete r._keys;
  }
  // ids that only ever got counters (never evidenced) are not ideas the learner holds
  for (const [id, r] of rec) if (!r.state) rec.delete(id);
  return rec;
}

/** Prior state of one id (the record before the answer being routed), or null. */
export const stateOf = (rec, id) => (rec && id && rec.get(id)?.state) || null;

/** Counts per state. */
export function counts(rec) {
  const c = { suspected: 0, held: 0, testing: 0, retired: 0 };
  for (const r of (rec ? rec.values() : [])) if (c[r.state] != null) c[r.state] += 1;
  return c;
}

// ---------------------------------------------------------------- practice

const localDay = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/**
 * Practice lifts from the record: at most ONE re-ask per idea per day.
 *   a due key (evidenced there >= 2 days ago: a right answer can retire it) -> 'high'
 *   held -> 'high'; testing -> 'normal+'; suspected (nothing due) and retired -> none.
 * An idea re-asked in practice today already gets nothing.
 * keys: candidates in order (due keys oldest first, then the other keys that
 * test it); plan.js lifts the first one that is in today's pool.
 * @returns {Array<{ id, priority: 'high'|'normal+', keys: string[] }>}
 */
export function practiceLifts(rec, now = new Date(), { dateLocal } = {}) {
  const today = dateLocal || localDay(now.toISOString());
  const n = now.getTime();
  const delay = REASK_DAYS[0] * DAY;
  const out = [];
  for (const r of (rec ? rec.values() : [])) {
    if (!r.state || r.state === 'retired') continue;
    if (r.reasks.some((x) => localDay(x.at) === today)) continue;
    const due = Object.entries(r.keys).filter(([, at]) => (ms(at) ?? Infinity) + delay <= n)
      .sort((a, b) => (a[1] < b[1] ? -1 : 1)).map(([k]) => k);
    const others = r.testKeys.filter((k) => !due.includes(k));
    let priority = null;
    if (due.length || r.state === 'held') priority = 'high';
    else if (r.state === 'testing') priority = 'normal+';
    if (!priority || !due.length && !others.length) continue;
    out.push({ id: r.id, priority, keys: [...due, ...others] });
  }
  return out;
}

// ---------------------------------------------------------------- learner + parent views

/**
 * The "ideas I am testing" card data for one bundle's events.
 * @returns {{ held, testing, retired, suspected, total, nextReaskAt, dueNow, show }}
 */
export function ideasCard(rec, now = new Date()) {
  const c = counts(rec);
  let next = null; let dueNow = 0;
  for (const r of (rec ? rec.values() : [])) {
    if (r.state === 'retired' || !r.state) continue;
    if (r.due) dueNow += 1;
    if (r.nextReaskAt && (!next || r.nextReaskAt < next)) next = r.nextReaskAt;
  }
  const total = c.held + c.testing + c.retired + c.suspected;
  return { ...c, total, nextReaskAt: next, dueNow, show: c.held + c.testing + c.retired > 0 };
}

/** Whole days until an ISO time (0 = today or past). */
export const daysUntil = (iso, now = new Date()) => {
  const t = ms(iso);
  return t == null ? null : Math.max(0, Math.ceil((t - now.getTime()) / DAY));
};

const plainId = (id) => String(id).replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
/** The plain-words label of an id: the catalog's, else the id as words (never the raw id). */
export const labelOf = (id, catalog) => (catalog && catalog.get?.(id)?.label) || plainId(id);

/**
 * Parent view: per subject, held -> retired over time and the top 3 held ideas.
 * subjectOf(idea) -> label; default: the catalog subject, else 'Other'.
 * @returns {Array<{ subject, held, testing, retired, suspected, weeks: [{ week, held, retired }], top: [{ label, evidence, items }] }>}
 */
export function parentIdeas(rec, { catalog = null, now = new Date(), weeks = 6, subjectOf = null } = {}) {
  const SUBJ = { science: 'Science', sst: 'Social Science', maths: 'Mathematics' };
  const by = new Map();
  const n = now.getTime();
  for (const r of (rec ? rec.values() : [])) {
    const s = (subjectOf && subjectOf(r)) || SUBJ[r.subject || catalog?.get?.(r.id)?.subject] || 'Other';
    if (!by.has(s)) by.set(s, { subject: s, held: 0, testing: 0, retired: 0, suspected: 0, list: [], ideas: [] });
    const g = by.get(s);
    if (g[r.state] != null) g[r.state] += 1;
    g.ideas.push(r);
    if (r.state === 'held' || (r.state === 'testing' && r.belief === 'held')) g.list.push(r);
  }
  const out = [];
  for (const g of by.values()) {
    const ws = [];
    for (let i = weeks - 1; i >= 0; i--) {
      const end = n - i * 7 * DAY;
      let held = 0; let retired = 0;
      for (const r of g.ideas) {
        let st = null;
        for (const h of r.history) { if ((ms(h.at) ?? Infinity) <= end) st = h.state; else break; }
        if (st === 'retired') retired += 1; else if (st === 'held' || st === 'testing') held += 1;
      }
      ws.push({ week: new Date(end).toISOString().slice(0, 10), held, retired });
    }
    const top = g.list.sort((a, b) => b.evidence - a.evidence || b.evidenceItems - a.evidenceItems || (a.lastSeen < b.lastSeen ? 1 : -1))
      .slice(0, 3).map((r) => ({ label: labelOf(r.id, catalog), evidence: r.evidence, items: r.evidenceItems }));
    out.push({ subject: g.subject, held: g.held, testing: g.testing, retired: g.retired, suspected: g.suspected, weeks: ws, top });
  }
  return out.filter((g) => g.held + g.testing + g.retired > 0).sort((a, b) => (a.subject < b.subject ? -1 : 1));
}

/**
 * The maths pattern line after a mistake-tagged miss, or null: shown when the
 * same id has evidence on >= 3 different items. "Same slip again: <label>.
 * That is 5 of 8 questions so far." (8 = items that tested the id).
 */
export function patternLine(rec, id, catalog = null, { min = 3 } = {}) {
  const r = rec && id ? rec.get(id) : null;
  if (!r || r.evidenceItems < min) return null;
  const label = labelOf(id, catalog).replace(/\.$/, '');
  const of = Math.max(r.testItems, r.evidenceItems);
  return { id, n: r.evidenceItems, of, text: `Same slip again: ${label}. That is ${r.evidenceItems} of ${of} questions so far.` };
}

/** Ids in the record that the catalog does not know (for lint / reports). */
export const unknownIds = (rec, catalog) => [...(rec ? rec.keys() : [])].filter((id) => !(catalog && catalog.get?.(id)));

// ---------------------------------------------------------------- catalog

/**
 * Kit / bundle lists -> Map id -> { id, label, subject, provisional? }.
 * lists: [{ subject: 'science'|'sst'|'maths'|null, raw: { ids: [{ id, en, card? }] } }];
 * the first list naming an id wins (pass kit lists before a bundle file).
 */
export function catalogFromLists(lists) {
  const out = new Map();
  for (const l of lists || []) {
    for (const e of (l && l.raw && Array.isArray(l.raw.ids) ? l.raw.ids : [])) {
      const id = str(e && e.id);
      if (!id || out.has(id)) continue;
      const en = typeof e.en === 'string' ? e.en : (e.en && e.en.en) || '';
      const c = { id, label: en || plainId(id), subject: l.subject || null };
      if (e.provisional) c.provisional = true;
      out.set(id, c);
    }
  }
  return out;
}
