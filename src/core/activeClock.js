/**
 * Active time on one lesson or test, for the parent view's "time spent".
 *
 * The engines used to store `Date.now() - startTime` of the current visit,
 * which (a) replaced the time of every earlier visit, so a lesson done over
 * three sittings showed only the last one, and (b) counted a screen left
 * open or a tab in the background as study time. This clock starts from the
 * stored total and adds only the time between ticks, each gap capped at
 * idleCapMs; pause() stops counting (tab hidden) until resume().
 *
 *   const c = createActiveClock(saved.timeSpentMs);
 *   c.tick()  -> total ms so far (call on every save / interaction)
 */
export const IDLE_CAP_MS = 5 * 60e3;

export function createActiveClock(baseMs = 0, { idleCapMs = IDLE_CAP_MS, now = () => Date.now() } = {}) {
  let total = Number.isFinite(baseMs) && baseMs > 0 ? baseMs : 0;
  let last = now();
  return {
    /** Add the time since the last tick (capped) and return the total. */
    tick() {
      const t = now();
      if (last != null) total += Math.max(0, Math.min(t - last, idleCapMs));
      if (last != null) last = t;
      return Math.round(total);
    },
    pause() { this.tick(); last = null; },
    resume() { if (last == null) last = now(); },
    /** Add a stored total (a saved record loaded after the clock started). */
    addBase(ms) { total += Number.isFinite(ms) && ms > 0 ? ms : 0; },
    get ms() { return Math.round(total); },
  };
}
