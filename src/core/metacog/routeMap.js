/**
 * routeMap.js - route map, scout/shortcut gates, replay (Q-135a S4; fun spec
 * mechanic 7). Pure, over the S3 module check and compression.
 *   scout    = the module entry check (3 questions)
 *   shortcut = a lesson whose slides were compressed by a passed scout
 *   gate     = the challenge question on a compressed slide; a miss re-opens the long road
 * Everything is read from calibrationEvents ('check', 'fork', 'surprise', 'chain', 'plan'),
 * plus the module's lesson list. Nothing is stored.
 */
import { jar } from './surprise.js';
import { compass } from './compass.js';

/**
 * The map: one stop per lesson, in order, with a road type.
 * @param {Array<{id, title?}>} lessons
 * @param {{ compress?: object, expanded?: string[] }} state compress = {lessonRef:[blockIds]}, expanded = block ids a failed gate re-opened
 * @returns {Array<{ id, title, road: 'long'|'shortcut', gates: number, reopened: number }>}
 */
export function routeMap(lessons, state = {}) {
  const compress = state.compress || {};
  const reopened = new Set(state.expanded || []);
  return (lessons || []).map((l) => {
    const key = Object.keys(compress).find((k) => k === l.id || l.id.endsWith(k) || k.endsWith(l.id));
    const ids = key ? compress[key] : [];
    const re = ids.filter((b) => reopened.has(b)).length;
    return { id: l.id, title: l.title, road: ids.length && re < ids.length ? 'shortcut' : 'long', gates: ids.length, reopened: re };
  });
}

/**
 * The replay: the learner's actual path through one module, in time order.
 * @returns {null | { steps: Array<{type, at, ...}>, compassStart, compassEnd, scout, end }}
 *   null when there is no entry or end check (nothing honest to show).
 */
export function replay(events, moduleId, now = new Date()) {
  const rows = (events || []).filter(Boolean);
  const checks = rows.filter((e) => e.kind === 'check' && e.data && e.data.moduleId === moduleId)
    .sort((a, b) => (a.at < b.at ? -1 : 1));
  const entry = [...checks].reverse().find((e) => e.data.phase === 'entry');
  const end = [...checks].reverse().find((e) => e.data.phase === 'end');
  if (!entry && !end) return null;
  const from = entry ? entry.at : '';
  const to = end ? end.at : now.toISOString();
  const within = (e) => e.at >= from && e.at <= to;
  const steps = [];
  if (entry) steps.push({ type: 'scout', at: entry.at, score: entry.data.score, total: entry.data.total, guess: entry.data.guess ?? null, shortcuts: Object.keys(entry.data.compress || {}).length });
  for (const e of rows.filter(within).sort((a, b) => (a.at < b.at ? -1 : 1))) {
    const d = e.data || {};
    if (e.kind === 'fork' && d.phase === 'enter') steps.push({ type: 'detour', at: e.at, forkId: d.forkId });
    else if (e.kind === 'fork' && d.phase === 'challenge') steps.push({ type: 'gate', at: e.at, passed: d.correct !== false });
    else if (e.kind === 'surprise' && d.phase === 'found') steps.push({ type: 'surprise', at: e.at, cardId: d.cardId });
    else if (e.kind === 'surprise' && d.phase === 'reask' && d.correct) steps.push({ type: 'crack', at: e.at, cardId: d.cardId });
    else if (e.kind === 'chain' && d.step === 'retake' && d.passed === d.total) steps.push({ type: 'taught', at: e.at, chainId: d.chainId });
  }
  if (end) steps.push({ type: 'end', at: end.at, score: end.data.score, total: end.data.total });
  const upTo = (t) => rows.filter((e) => e.at <= t);
  return {
    steps, scout: entry ? entry.data : null, end: end ? end.data : null,
    compassStart: entry ? compass(upTo(entry.at)) : null,
    compassEnd: end ? compass(upTo(end.at)) : compass(rows),
    jar: jar(rows, now),
  };
}
