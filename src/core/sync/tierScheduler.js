/**
 * Tier scheduler for meeting points (Q-104 step 3; sec 15.6 "add tiers,
 * never drop them"). Pure: timers are injected, so tests use fake ones
 * (test/unit/syncTiers.test.mjs).
 *
 *   start()          adds the first tier now (the sticky one, if this
 *                    pairing has one), then one more every staggerMs while
 *                    nobody has said hello. Earlier tiers stay open.
 *   connected()      a peer said hello: stop adding tiers, cancel give-up.
 *   allLeft()        every peer left (screen lock, sleep): resume adding the
 *                    tiers not yet reached. No give-up after a first success.
 *   stop()           clears every timer.
 *   status()         { added, pending, nextAt, startedAt, connected, gaveUp }
 *                    for the progress line.
 */
export function tierPlan(order, sticky) {
  return sticky && order.includes(sticky) ? [sticky, ...order.filter((t) => t !== sticky)] : [...order];
}

export function createTierScheduler({
  order, sticky = null, staggerMs, giveUpMs = 0,
  timers = globalThis, onAddTier, onGiveUp = () => {},
}) {
  const plan = tierPlan(order, sticky);
  const now = timers.now ? () => timers.now() : () => Date.now();
  let added = [];
  let nextTimer = null;
  let giveTimer = null;
  let nextAt = null;
  let startedAt = null;
  let isConnected = false;
  let everConnected = false;
  let gaveUp = false;
  let stopped = false;

  const clearNext = () => { if (nextTimer != null) timers.clearTimeout(nextTimer); nextTimer = null; nextAt = null; };
  const clearGive = () => { if (giveTimer != null) timers.clearTimeout(giveTimer); giveTimer = null; };

  function addNext() {
    nextTimer = null; nextAt = null;
    if (stopped || isConnected) return;
    const name = plan[added.length];
    if (!name) return;
    added = [...added, name];
    onAddTier(name, added.length - 1);
    scheduleNext();
  }
  function scheduleNext() {
    if (stopped || isConnected || added.length >= plan.length) return;
    nextAt = now() + staggerMs;
    nextTimer = timers.setTimeout(addNext, staggerMs);
  }

  return {
    plan,
    start() {
      if (startedAt != null) return;
      startedAt = now();
      if (giveUpMs > 0) {
        giveTimer = timers.setTimeout(() => {
          giveTimer = null;
          if (!everConnected && !stopped) { gaveUp = true; clearNext(); onGiveUp(); }
        }, giveUpMs);
      }
      addNext();
    },
    connected() {
      isConnected = true; everConnected = true;
      clearNext(); clearGive();
    },
    allLeft() {
      if (stopped || !isConnected) return;
      isConnected = false;
      scheduleNext();
    },
    stop() { stopped = true; clearNext(); clearGive(); },
    status() {
      return {
        added: [...added], pending: plan.slice(added.length), nextAt,
        startedAt, connected: isConnected, gaveUp,
      };
    },
  };
}
