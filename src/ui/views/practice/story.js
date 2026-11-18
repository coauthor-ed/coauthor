/**
 * The Lamp Trail's words, read from story.en.json (every learner-facing
 * string is { "en": ... }, as in content JSON) and shaped for the screens.
 * {n} placeholders are filled here.
 *
 * The screens' own words (buttons, labels, counts) are in strings.en.json and
 * go through s(key, params) / sn(key, n, params): core i18nProvider tr()/trn()
 * with the key practice.trail.<key>, so a locale's strings.json can override
 * any of them and this English is the fallback.
 */
import { tr, trn } from '../../../core/i18nProvider.js';

const [J, STR] = await Promise.all(['./story.en.json', './strings.en.json'].map(async (f) => (await fetch(new URL(f, import.meta.url))).json()));

const t = (v) => (v && typeof v === 'object' && 'en' in v ? v.en : v);
const deep = (v) => (Array.isArray(v) ? v.map(deep) : v && typeof v === 'object' && !('en' in v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)])) : t(v));
const fill = (s, n) => String(s).replace(/\{n\}/g, String(n));

/* ---- screen strings ---- */
const KEY = (k) => `practice.trail.${k}`;
/** One screen string, {name} placeholders filled from params. */
export function s(key, params) {
  const v = STR[key];
  return tr(KEY(key), v && typeof v === 'object' && 'en' in v ? v.en : key, params);
}
/** A counted string: a number and its word ("3 lamps"), or a sentence chosen by n. {n} is n. */
export function sn(key, n, params = {}) {
  const v = STR[key] || {};
  return trn(KEY(key), n, t(v.one) ?? key, t(v.other) ?? key, { n, ...params });
}

export const STORY = { ...deep(J.STORY), STRETCHES: deep(J.STRETCHES), STOPS_PER_STRETCH: J.STOPS_PER_STRETCH, BEATS: deep(J.BEATS), QUILL_NOTES: deep(J.QUILL_NOTES) };
export const { STRETCHES, STOPS_PER_STRETCH, BEATS, QUILL_NOTES } = STORY;
export const FOG_WALK = deep(J.FOG_WALK);
export const PROLOGUE = deep(J.PROLOGUE);
export const EPILOGUE = deep(J.EPILOGUE);
export const NEW_TRAIL = deep(J.NEW_TRAIL);
export const BADGES = deep(J.BADGES);
export const LEVELS = deep(J.LEVELS || []);

/* The trails after the first one (story.en.json TRAILS). Each has the same
   five-part mountain as the map art, so only the words change. */
const TRAILS = deep(J.TRAILS || []).map((x) => ({ ...x, STOPS_PER_STRETCH: J.STOPS_PER_STRETCH }));
export const TRAIL_COUNT = TRAILS.length;
/**
 * The story of trail `round` (0 = the Lamp Trail). After the last written
 * trail they come round again, with the round in the title, so a learner who
 * walks for years still sees a new title each time.
 */
export function trailFor(round = 0) {
  if (!(round > 0) || !TRAILS.length) return { ...STORY, round: 0 };
  const T = TRAILS[(round - 1) % TRAILS.length];
  const lap = Math.floor((round - 1) / TRAILS.length);
  return { ...T, round, title: lap ? s('map.againTitle', { title: T.title, n: lap + 1 }) : T.title };
}
/** The trail that opens after trail `round` (its name for "tomorrow, ... opens"). */
export const nextTrailName = (round = 0) => trailFor(round + 1).title;

function lines(raw) {
  const L = deep(raw);
  const intro = L.secondIntro;
  L.secondIntro = (n) => fill(n === 1 ? intro.one : intro.many, n);
  return L;
}
const daily = lines(J.LINES);
const startLine = daily.start[0];
daily.start = (n) => fill(startLine, n);
export const LINES = daily;

const fog = lines(J.FOG_LINES);
const parts = fog.partStart, rests = fog.rest;
fog.partStart = (k) => parts[k] || '';
fog.rest = (k) => rests[Math.min(rests.length, Math.max(1, k)) - 1] || '';
export const FOG_LINES = fog;
