/**
 * Learner activity in a mounted scene, for Focus autoplay's explore pause
 * (NarrationPacer). No imports, so unit tests can load it under Node;
 * scene hosts take it from simulationHost.js.
 */
/** The EventBus event a scene host sends while the learner works a scene
 *  (payload { held, blockId }); NarrationPacer pauses Focus autoplay on it. */
export const SIM_ACTIVITY = 'sim:activity';
/** At most one SIM_ACTIVITY a host per this many ms (a pointer press or
 *  release always goes at once). */
export const SIM_ACTIVITY_THROTTLE_MS = 250;
const ACTIVITY_EVENTS = ['input', 'change', 'keydown', 'wheel'];
/** The EventBus event a scene host sends when its scene starts or stops
 *  moving (payload { busy, blockId }); Focus autoplay waits for the scene to
 *  settle before moving on (NarrationPacer). */
export const SIM_BUSY = 'sim:busy';
/** The DOM event a scene dispatches (bubbles + composed) when its busy()
 *  changes, detail { busy } (kit SimScene). */
export const SCENE_BUSY_EVENT = 'sim-busy';

/**
 * Learner activity in a mounted scene, for Focus autoplay (it pauses while
 * the learner explores). Listens on `root` (the host's own shadow root or
 * container; never inside another element's shadow DOM) for composed
 * pointer, input, key and wheel events, and emits SIM_ACTIVITY on `bus`:
 * throttled while the learner works, at once with `held: true` on a press
 * and `held: false` on its release (the release is caught on the window,
 * so a drag that ends off the scene still ends). `within(event)` says
 * whether an event came from the scene or its controls (default: all).
 * Also relays a scene's SCENE_BUSY_EVENT as SIM_BUSY { busy, blockId }
 * (a stop while busy sends busy: false).
 * `blockId()` names the block, so a pacer can ignore a scene not on the
 * current slide. Returns a stop function. No scene is ever touched.
 */
export function watchSimActivity(root, { bus, within = null, blockId = () => null, win = (typeof window !== 'undefined' ? window : null), now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) } = {}) {
  if (!root?.addEventListener || !bus?.emit) return () => {};
  let held = false;
  let last = -Infinity;
  const ok = (e) => { try { return !within || within(e); } catch { return false; } };
  const send = () => {
    last = now();
    bus.emit(SIM_ACTIVITY, { held, blockId: blockId?.() ?? null });
  };
  const onAny = (e) => { if (ok(e) && now() - last >= SIM_ACTIVITY_THROTTLE_MS) send(); };
  const onUp = () => {
    if (!held) return;
    held = false;
    unhook();
    send();
  };
  const hook = () => { for (const t of ['pointerup', 'pointercancel']) win?.addEventListener?.(t, onUp, true); };
  const unhook = () => { for (const t of ['pointerup', 'pointercancel']) win?.removeEventListener?.(t, onUp, true); };
  const onDown = (e) => {
    if (!ok(e)) return;
    if (!held) { held = true; hook(); }
    send();
  };
  // A scene's busy() transitions (SCENE_BUSY_EVENT) go out as SIM_BUSY. A host
  // may hold more than one scene (what-if worlds): busy while any one is.
  const busyBy = new Set();
  const onBusy = (e) => {
    const was = busyBy.size > 0;
    const src = e?.target ?? root;
    if (e?.detail?.busy) busyBy.add(src); else busyBy.delete(src);
    const now = busyBy.size > 0;
    if (now !== was) bus.emit(SIM_BUSY, { busy: now, blockId: blockId?.() ?? null });
  };
  root.addEventListener('pointerdown', onDown, true);
  root.addEventListener(SCENE_BUSY_EVENT, onBusy);
  for (const t of ACTIVITY_EVENTS) root.addEventListener(t, onAny, { capture: true, passive: true });
  return () => {
    root.removeEventListener('pointerdown', onDown, true);
    root.removeEventListener(SCENE_BUSY_EVENT, onBusy);
    for (const t of ACTIVITY_EVENTS) root.removeEventListener(t, onAny, { capture: true, passive: true });
    unhook();
    held = false; // no last event: the slide that had this scene is gone
    if (busyBy.size) { busyBy.clear(); bus.emit(SIM_BUSY, { busy: false, blockId: blockId?.() ?? null }); }
  };
}

/** True when an event's path passes through an element matching `sel`. */
export function eventWithin(e, sel) {
  for (const n of e?.composedPath?.() || []) {
    if (n?.nodeType === 1 && n.matches?.(sel)) return true;
  }
  return false;
}
