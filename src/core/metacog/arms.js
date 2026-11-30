/**
 * arms.js - within-learner arm assignment (Q-135a S3, lesson spec section 5).
 * For each profile, a seeded PRNG gives the detour on about half the eligible
 * forks (arm 'detour'); on the rest the learner gets plain feedback, exactly
 * today's product (arm 'control'). Deterministic per (profile, fork), so a
 * reload, a retry or a second device sees the same arm. Pure; no crypto, no
 * storage. A learner-chosen "What if...?" chip is never randomised.
 */
import { PRNG } from '../PRNG.js';

export const ARMS = ['detour', 'control'];

/** FNV-1a over a string -> uint32 seed. */
export function seedOf(str) {
  let h = 0x811c9dc5;
  const s = String(str);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/**
 * @param {string} profileId
 * @param {string} forkRef  stable fork identity, e.g. `${bundleId}|${lessonId}|${forkKey}`
 * @param {{rate?: number}} [opts] share given the detour (default 0.5)
 * @returns {'detour'|'control'}
 */
export function assignArm(profileId, forkRef, { rate = 0.5 } = {}) {
  if (!profileId) return 'detour'; // no profile (preview): never withhold help
  const r = new PRNG(seedOf(`${profileId}|arm|${forkRef}`));
  r.next(); // the first draw of a mulberry seed is weakly mixed
  return r.next() < rate ? 'detour' : 'control';
}
