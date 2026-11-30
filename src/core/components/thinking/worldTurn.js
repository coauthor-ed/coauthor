// worldTurn - the transition into another sim world (Q-135c S3). Shared by the world lever
// (content-block), mcq-single@2 whatIf/probe "See that world", and predict-grid@1 column plays.
//   await worldTurn(frameEl, () => scene.setWorld(id, { source }), { look, dir })
// frameEl: an element the CALLER owns (its own sim frame), never one inside another component.
// look: 'quill' | 'plain' | 'comic' (default quill). dir: +1 turns forward (to a later world), -1 back.
// Reduced motion or no Web Animations: update() runs at once. Never throws (update errors rethrow).
// Resolves to true when it animated, false when it only ran update().
//
// The looks (P-045 S3 agent A):
//   quill  the world turns over like a card on a spindle: a quick tilt away (ease-in), the swap
//          at edge-on, then the new world swings in past square and springs back to rest.
//   plain  a sober dissolve: the frame dims and drops 6 px, swaps, and rises back (ease-out, no overshoot).
//   comic  a panel cut: the frame is knocked aside and squashed, swaps behind a flash of page tone,
//          then slams back in with a jolt.
// Only transform, opacity and filter animate (no layout), and nothing stays on the element afterwards.

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const LOOKS = {
  quill: (d) => ({
    out: { frames: [
      { transform: 'perspective(1100px) rotateY(0deg) scale(1)', filter: 'brightness(1)' },
      { transform: `perspective(1100px) rotateY(${d * 84}deg) scale(0.94)`, filter: 'brightness(0.7)' },
    ], opts: { duration: 190, easing: 'cubic-bezier(0.55, 0, 0.9, 0.45)' } },
    in: { frames: [
      { transform: `perspective(1100px) rotateY(${-d * 84}deg) scale(0.94)`, filter: 'brightness(0.7)' },
      { transform: `perspective(1100px) rotateY(${d * 9}deg) scale(1.015)`, filter: 'brightness(1.06)', offset: 0.62 },
      { transform: `perspective(1100px) rotateY(${-d * 3}deg) scale(1)`, filter: 'brightness(1)', offset: 0.84 },
      { transform: 'perspective(1100px) rotateY(0deg) scale(1)', filter: 'brightness(1)' },
    ], opts: { duration: 430, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' } },
  }),
  plain: () => ({
    out: { frames: [
      { opacity: 1, transform: 'translateY(0)' },
      { opacity: 0.08, transform: 'translateY(6px)' },
    ], opts: { duration: 150, easing: 'ease-in' } },
    in: { frames: [
      { opacity: 0.08, transform: 'translateY(6px)' },
      { opacity: 1, transform: 'translateY(0)' },
    ], opts: { duration: 220, easing: 'ease-out' } },
  }),
  comic: (d) => ({
    out: { frames: [
      { transform: 'translateX(0) rotate(0deg) scale(1)', filter: 'contrast(1) saturate(1)' },
      { transform: `translateX(${-d * 3}%) rotate(${-d * 2.5}deg) scale(0.92, 0.96)`, filter: 'contrast(1.5) saturate(0.2)' },
    ], opts: { duration: 150, easing: 'cubic-bezier(0.5, 0, 1, 0.6)' } },
    in: { frames: [
      { transform: `translateX(${d * 4}%) rotate(${d * 3}deg) scale(1.08)`, filter: 'contrast(1.5) saturate(0.2) brightness(1.4)' },
      { transform: `translateX(${-d * 0.8}%) rotate(${-d * 0.8}deg) scale(0.99)`, filter: 'contrast(1) saturate(1) brightness(1)', offset: 0.55 },
      { transform: 'translateX(0) rotate(0deg) scale(1)', filter: 'contrast(1) saturate(1) brightness(1)' },
    ], opts: { duration: 300, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.2)' } },
  }),
};

export async function worldTurn(frameEl, update, { look = 'quill', dir = 1 } = {}) {
  if (!frameEl || typeof frameEl.animate !== 'function' || reduced()) { await update(); return false; }
  const d = dir < 0 ? -1 : 1;
  const spec = (LOOKS[look] || LOOKS.quill)(d);
  const origin = frameEl.style.transformOrigin;
  frameEl.style.transformOrigin = '50% 50%';
  let held = null;
  try {
    // The turned-away pose holds (fill forwards) until the new world starts in: no flash of the old one.
    held = frameEl.animate(spec.out.frames, { ...spec.out.opts, fill: 'forwards' });
    try { await held.finished; } catch { /* cancelled: carry on */ }
    await update();
    const inAnim = frameEl.animate(spec.in.frames, spec.in.opts);
    held.cancel(); held = null;
    try { await inAnim.finished; } catch { /* cancelled: carry on */ }
  } finally {
    held?.cancel();
    frameEl.style.transformOrigin = origin;
  }
  return true;
}
