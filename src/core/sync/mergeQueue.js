/**
 * Deferral rule for merges arriving from another device (Q-104 step 3).
 * Pure (no DOM); tests in test/unit/syncDeferral.test.mjs.
 *
 * Same reasoning as invariant 7: a merge rewrites the rows a lesson, test or
 * practice walk is using, so it never runs while one is open. Incoming
 * changes wait here and are applied, in arrival order, the next time the
 * learner is on a dashboard or menu (canApply() true; the caller calls
 * flush() on every route change).
 *
 * Several snapshots from one device while waiting are folded into one with
 * the merge engine (merges are joins, so folding first changes nothing).
 */
import { mergeSnapshots } from './mergeRules.js';

export function createMergeQueue({ canApply, apply, onApplied = () => {}, onError = () => {} }) {
  const waiting = new Map(); // fromDevice -> { snap, decisions }
  let running = null;

  async function flush() {
    if (running) return running;
    const run = (async () => {
      while (waiting.size && canApply()) {
        const [from, item] = waiting.entries().next().value;
        waiting.delete(from);
        try {
          // eslint-disable-next-line no-await-in-loop
          const res = await apply(item, from);
          onApplied(res, from);
        } catch (e) { onError(e, from); }
      }
    })();
    // Cleared after the assignment (a body with no await finishes at once).
    const p = run.finally(() => {
      if (running === p) running = null;
      if (waiting.size && canApply()) flush(); // pushed while the loop was ending
    });
    running = p;
    return p;
  }

  return {
    push(fromDevice, snap, decisions) {
      const cur = waiting.get(fromDevice);
      waiting.set(fromDevice, cur
        ? { snap: mergeSnapshots(cur.snap, snap), decisions: { ...cur.decisions, ...decisions } }
        : { snap, decisions });
      return flush();
    },
    flush,
    get pending() { return waiting.size; },
    clear() { waiting.clear(); },
  };
}
