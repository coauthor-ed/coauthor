// "A new version is available" offer (UpdateToast, ProfileSwitcher listen for
// 'app-update-available'). Offered only when a genuinely newer worker is waiting
// to replace the one that already controls this page:
// - never on a first visit: a page that loaded uncontrolled came straight from
//   the network, so there is nothing older to replace (the first install, and a
//   deploy that lands during that first visit, are picked up quietly; the next
//   visit offers a worker still waiting then);
// - never mid-lesson, mid-test or mid-practice (invariant 7): held until the
//   learner is back on a menu route.
export const BUSY = /^#\/(lesson|test|check|preview|practice|module|a|teach)\b/;

export const UpdateManager = {
  _waitingWorker: null,
  _offered: false,
  _held: false,

  init() {
    if (!('serviceWorker' in navigator)) return;
    const sw = navigator.serviceWorker;
    // Read once, at load: claim() during a first visit sets controller later.
    const wasControlled = !!sw.controller;
    if (!wasControlled) return;

    const offerIfWaiting = (reg) => {
      if (reg && reg.waiting && reg.active && sw.controller) this._offer(reg.waiting);
    };
    const watch = (worker, reg) => {
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed') offerIfWaiting(reg);
      });
    };

    // sw.js posts this from install when a worker is already active.
    sw.addEventListener('message', (event) => {
      if (!event.data || event.data.type !== 'update-available') return;
      sw.getRegistration().then((reg) => {
        if (!reg) return;
        if (reg.waiting) offerIfWaiting(reg);
        else watch(reg.installing, reg);
      }).catch(() => {});
    });

    sw.ready.then((reg) => {
      offerIfWaiting(reg); // a newer worker left waiting by an earlier visit
      reg.addEventListener('updatefound', () => watch(reg.installing, reg));
    }).catch(() => {});
  },

  _offer(worker) {
    this._waitingWorker = worker;
    if (this._offered) return;
    if (BUSY.test(location.hash)) {
      if (this._held) return;
      this._held = true;
      const onHash = () => {
        if (BUSY.test(location.hash)) return;
        window.removeEventListener('hashchange', onHash);
        this._held = false;
        // After the route has rendered: a toast that the route change replaces would miss the event.
        setTimeout(() => this._offer(this._waitingWorker), 1200);
      };
      window.addEventListener('hashchange', onHash);
      return;
    }
    this._offered = true;
    console.log('[UpdateManager] Update available.');
    window.dispatchEvent(new CustomEvent('app-update-available'));
  },

  applyUpdate() {
    if (this._waitingWorker) {
      this._waitingWorker.postMessage('skipWaiting');
    } else if (navigator.serviceWorker) {
      navigator.serviceWorker.getRegistration().then(reg => {
        if (reg && reg.waiting) {
          reg.waiting.postMessage('skipWaiting');
        }
      });
    }
    // Reload happens automatically when skipWaiting causes activate,
    // but we can also just force reload if preferred.
    setTimeout(() => window.location.reload(), 500);
  }
};
