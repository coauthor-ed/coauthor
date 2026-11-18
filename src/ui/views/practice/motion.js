/**
 * Idle motion on the Lamp Trail (D56). The CSS loops (lamps, fire, Chai,
 * Jugnu, stars) play a few cycles and then settle on a still frame
 * (--idle-n in the styles). This pauses them while the page is hidden or
 * while a scene is off screen, so nothing ticks that nobody can see.
 *
 * watchMotion(root) marks each scene under `root` with [data-still] when it
 * should not move; base.css.js pauses every animation under [data-still].
 * Scenes added later (a walk renders after its plan loads) are picked up by
 * a MutationObserver. Returns a stop function.
 */
const SCENES = '.sky, .pcard, .fcard, .chai, .jugnu, .fire, .shelves, .badge-big, .bdg-sheet-art';

export function watchMotion(root) {
  if (!root || typeof IntersectionObserver !== 'function') return () => {};
  const off = new Set(); // scenes now off screen
  const paint = (el) => el.toggleAttribute('data-still', document.hidden || off.has(el));
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) off.delete(e.target); else off.add(e.target);
      paint(e.target);
    });
  });
  const seen = new WeakSet();
  const watched = new Set();
  const scan = () => {
    // drop scenes that left the DOM
    watched.forEach((el) => { if (!el.isConnected) { io.unobserve(el); watched.delete(el); off.delete(el); } });
    root.querySelectorAll(SCENES).forEach((el) => {
      if (seen.has(el)) return;
      seen.add(el);
      watched.add(el);
      io.observe(el);
    });
  };
  let queued = false;
  const mo = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; scan(); });
  });
  mo.observe(root, { childList: true, subtree: true });
  const onVis = () => watched.forEach(paint);
  document.addEventListener('visibilitychange', onVis);
  scan();
  return () => {
    mo.disconnect();
    io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    watched.forEach((el) => el.removeAttribute('data-still'));
    watched.clear();
  };
}
