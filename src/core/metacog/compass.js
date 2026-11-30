/**
 * compass.js - the calibration compass (Q-135a S4; fun spec mechanic 3).
 * Pure; derived from calibrationEvents, profile view only, no XP.
 * Brier score over the last WINDOW graded stakes, compared with always
 * saying the base rate: a learner who taps the same stake every time cannot
 * beat that, so the needle keeps wobbling and hedging does not pay.
 *   bias > 0  over-confident (stakes bigger than results)
 *   bias < 0  under-confident
 */
import { STAKES, gradedStakes } from './stakes.js';

export const WINDOW = 20;
export const MIN_SETTLE = 8;

const pOf = (level) => STAKES.find((s) => s.level === Number(level)).p;

/**
 * @returns {{ n, brier, skill, bias, needle, settled, wobble, empty }}
 *   needle: -1 (under) .. 0 (centre) .. +1 (over); wobble: 0 (still) .. 1 (loose).
 */
export function compass(events, window = WINDOW) {
  const rows = gradedStakes(events).slice(-window);
  const n = rows.length;
  if (!n) return { n: 0, brier: null, skill: null, bias: 0, needle: 0, settled: false, wobble: 1, empty: true };
  let sq = 0, hit = 0, ps = 0;
  for (const r of rows) {
    const p = pOf(r.data.confidence), y = r.data.correct ? 1 : 0;
    sq += (p - y) ** 2; hit += y; ps += p;
  }
  const brier = sq / n, base = hit / n;
  const ref = base * (1 - base);                       // Brier of always saying the base rate
  const skill = ref > 0 ? 1 - brier / ref : (brier < 0.05 ? 1 : 0);
  const bias = ps / n - base;
  const needle = Math.max(-1, Math.min(1, bias * 2));
  const settled = n >= MIN_SETTLE && skill > 0 && Math.abs(bias) <= 0.15;
  // few samples or no skill = loose needle; the amount shrinks as evidence grows
  const sampleLoose = Math.max(0, 1 - n / MIN_SETTLE);
  const skillLoose = skill > 0 ? 0 : 0.6;
  const wobble = settled ? 0 : Math.min(1, Math.max(sampleLoose, skillLoose, Math.min(1, Math.abs(bias) * 2)));
  return { n, brier, skill, bias, needle, settled, wobble, empty: false };
}
