/**
 * spine.js - pure rules for the lesson spine + bounded detours (Q-135a S2).
 * No DOM, no IndexedDB, no clock, no crypto. LessonEngine owns the state and
 * the loading; this file owns the decisions, so node tests can pin them.
 *
 * Spine entry (a lesson.blocks[] item) may carry, all optional and additive:
 *   fork        { on, paths: {<signal>: <detourRef>|null, default}, rejoin, labels? }
 *                 on = route.js SIGNALS; rejoin = "retry" | "next" (default next)
 *                 on "choice" the paths keys are chip ids, labels[id] = {en}
 *   compressible  true: a module-start check that passed may swap the slide
 *                 for its `challenge`
 *   challenge   bundle-relative ref of one question file
 *   core        true: never compressed
 * Detour file: { id, type: "detour@1", kind, blocks: [<= 4 entries] }; no
 * forks inside a detour (the path count is a sum, not a product).
 */

export const MAX_FORKS_PER_LESSON = 2;
export const MAX_DETOUR_BLOCKS = 4;
export const DETOUR_KINDS = ['refute', 'whatif', 'deepen', 'remedy'];
export const REJOIN = ['retry', 'next'];

/** The stable id of a spine entry (matches LessonEngine._blockIdOf). */
export function entryId(entry) {
  return entry?.id ?? entry?.blockRef ?? null;
}

/** A well-formed fork of a spine entry, or null. */
export function forkOf(entry) {
  const f = entry && entry.fork;
  if (!f || typeof f !== 'object' || !f.paths || typeof f.paths !== 'object') return null;
  return {
    on: f.on,
    paths: f.paths,
    labels: f.labels && typeof f.labels === 'object' ? f.labels : {},
    rejoin: REJOIN.includes(f.rejoin) ? f.rejoin : 'next',
    // P-086: kept for pickPath (route.js); only `retired` is acted on there.
    ...(typeof f.unless === 'string' ? { unless: f.unless } : {}),
  };
}

/** Is this fork a learner-chosen "What if...?" one (no grading involved)? */
export function isChoiceFork(fork) {
  return !!fork && fork.on === 'choice';
}

/**
 * Chips for a choice fork: [{ id, label, path }]. A key whose path is empty
 * (or "default") is not a chip. Label falls back to the id.
 */
export function chipsOf(fork) {
  if (!isChoiceFork(fork)) return [];
  const out = [];
  for (const [id, path] of Object.entries(fork.paths)) {
    if (id === 'default' || !path) continue;
    const l = fork.labels?.[id];
    const label = (l && typeof l === 'object' ? l.en : l) || id;
    out.push({ id, label: String(label), path });
  }
  return out;
}

/**
 * Should the slide be replaced by its challenge question right now?
 * @param {object} entry spine entry
 * @param {Set<string>|string[]} compressed block ids the module check cleared
 * @param {Set<string>|string[]} expanded ids whose challenge was failed
 */
export function isCompressedNow(entry, compressed, expanded) {
  if (!entry || entry.core === true || entry.compressible !== true || !entry.challenge) return false;
  const id = entryId(entry);
  if (id == null) return false;
  const has = (c, k) => (c instanceof Set ? c.has(k) : Array.isArray(c) && c.includes(k));
  return has(compressed, id) && !has(expanded, id);
}

/** A detour file's blocks, capped. [] when the file is unusable. */
export function detourBlocksOf(data) {
  const raw = data && Array.isArray(data.blocks) ? data.blocks : [];
  return raw
    .map((b) => (typeof b === 'string' ? { blockRef: b } : b))
    .filter((b) => b && typeof b === 'object')
    .slice(0, MAX_DETOUR_BLOCKS);
}

/** Where the spine goes when a detour ends. `{ index, retry }`; index past the end = complete. */
export function rejoinTarget(forkIndex, rejoin) {
  return rejoin === 'retry' ? { index: forkIndex, retry: true } : { index: forkIndex + 1, retry: false };
}

/**
 * P-085 (QUEUE 1065), P-136 item 5a: does the answer on screen hold its
 * explanation and the right option? True while a fork that rejoins by retry
 * is pending on this slide: on the first wrong pick, and again after Back
 * from the detour (Next re-enters it and the retry still fires). Never inside
 * a detour. After the rejoin the pending fork is gone, so the retry's answer
 * shows everything. `forksTaken` is accepted and ignored (old callers).
 * @param {object|null} pending  the engine's pending fork { forkKey, forkIndex, path, rejoin }
 * @param {{ detour?: object|null, currentIndex: number }} at
 */
export function holdsExplanation(pending, { detour = null, currentIndex } = {}) {
  return !!(pending && pending.rejoin === 'retry' && pending.path && !detour
    && pending.forkIndex === currentIndex);
}

/** P-136 item 5b: the held answer's line; it says what Next does (opens the side trip). */
export const HELD_NOTE = 'Press Next for a short side trip. Then you try this question again, and the explanation comes after that.';

/**
 * The next position inside a detour. `{ index }` or `{ end: true }`.
 * @param {number} index current detour block index
 * @param {number} total detour block count
 */
export function nextInDetour(index, total) {
  return index + 1 < total ? { index: index + 1 } : { end: true };
}

/**
 * The fork a graded response triggers, or null. A fork fires at most once
 * per session (`taken`), and never for a choice fork (chips are the learner's).
 * @returns {{path:string, matched:string}|null}
 */
export function triggeredPath(fork, signals, taken, key, pickPath) {
  if (!fork || isChoiceFork(fork)) return null;
  if (taken && taken.has(key)) return null;
  const { path, matched } = pickPath(fork, signals);
  return path ? { path, matched } : null;
}
