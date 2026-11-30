/**
 * ScreenAwake - keeps a phone's screen on while a learner is in a lesson,
 * test or practice run (Focus mode reads and narrates with no taps, so the
 * OS idle timer would blank and lock the screen mid-slide).
 *
 * Uses the Screen Wake Lock API (Chrome 84+, Firefox 126+, Safari 16.4+;
 * needs a secure context, which GH Pages is). The OS drops the lock whenever
 * the page is hidden, so it is re-requested on visibilitychange while still
 * wanted. No API (old browser, plain HTTP): a quiet no-op.
 *
 * One caller (AppShell, on route change) sets want(true|false); nothing else
 * needs to know.
 */

let _wanted = false;
let _sentinel = null;
let _pending = null;
let _listening = false;

function supported() {
  return typeof navigator !== 'undefined' && !!navigator.wakeLock && typeof navigator.wakeLock.request === 'function';
}

async function acquire() {
  if (!_wanted || _sentinel || _pending || !supported()) return;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
  _pending = navigator.wakeLock.request('screen')
    .then((s) => {
      _sentinel = s;
      s.addEventListener?.('release', () => { if (_sentinel === s) _sentinel = null; });
      // Unwanted while the request was in flight: let it go at once.
      if (!_wanted) release();
    })
    .catch(() => { /* denied (battery saver, no user gesture yet): try again on next visibility/route */ })
    .finally(() => { _pending = null; });
  await _pending;
}

function release() {
  const s = _sentinel;
  _sentinel = null;
  if (s) s.release().catch(() => {});
}

function onVisibility() {
  if (document.visibilityState === 'visible') acquire();
}

// Some browsers refuse the first request before any user gesture; retry on the
// next tap so a deep-linked lesson still gets the lock.
function onGesture() {
  if (_wanted && !_sentinel) acquire();
}

export const ScreenAwake = {
  /** true while a learner is in a session that may run without taps. */
  want(on) {
    _wanted = !!on;
    if (!supported()) return;
    if (!_listening && typeof document !== 'undefined') {
      _listening = true;
      document.addEventListener('visibilitychange', onVisibility);
      document.addEventListener('pointerdown', onGesture, { passive: true, capture: true });
    }
    if (_wanted) acquire();
    else release();
  },
  /** For tests / diagnostics. */
  get held() { return !!_sentinel; },
};
