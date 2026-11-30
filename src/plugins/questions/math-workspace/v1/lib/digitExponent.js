/** digitExponent.js - P-099 item 3 (T184). No imports, so node unit tests can load it. */

/**
 * MathLive's smart superscript leaps out of an exponent after one digit, so
 * x^2+1 types in one go but 2^600 lands as 2^{6} then 00 (T184). Turning it
 * off would put the +1 of every typed quadratic into the exponent. Instead: a
 * digit typed straight after a digit that ended an all-digit exponent, with
 * the cursor not moved in between, goes into that exponent, and the cursor
 * comes back out. 2^600 -> 2^{600}, x^12 -> x^{12}, 2^10+1 stays 2^{10}+1.
 * Moving the cursor first (arrow, tap) keeps the digit outside. beforeinput
 * covers both the physical and the MathLive virtual keyboard.
 */
export function extendDigitExponents(mf) {
  let lastDigitAt = -1;
  let busy = false;
  mf.addEventListener('beforeinput', (ev) => {
    if (busy) return;
    const d = ev.inputType === 'insertText' ? ev.data : '';
    const armed = lastDigitAt >= 0 && mf.position === lastDigitAt;
    lastDigitAt = -1;
    if (!/^[0-9]$/.test(d || '') || !armed) return;
    let before = '';
    try { before = mf.getValue(0, mf.position, 'latex'); } catch { return; }
    if (!/\^(?:[0-9]|\{[0-9]+\})$/.test(before)) return;
    ev.preventDefault();
    busy = true;
    try {
      mf.executeCommand('moveToPreviousChar');
      mf.insert(d);
      mf.executeCommand('moveToNextChar');
    } finally { busy = false; }
    lastDigitAt = mf.position;
    mf.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: d, bubbles: true, composed: true }));
  });
  // Space, arrows, Tab and the like say "I am done with the exponent", even
  // when the cursor cannot move (already at the end).
  mf.addEventListener('keydown', (ev) => {
    if (ev.key === ' ' || (ev.key.length > 1 && ev.key !== 'Shift')) lastDigitAt = -1;
  }, { capture: true });
  mf.addEventListener('input', (ev) => {
    if (busy) return;
    lastDigitAt = ev.inputType === 'insertText' && /^[0-9]$/.test(ev.data || '') ? mf.position : -1;
  });
}
