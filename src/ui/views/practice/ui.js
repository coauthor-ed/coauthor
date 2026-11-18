// Small DOM helpers shared by the practice screens (ported from the approved Q-94 prototype).
// Every learner-facing string reaching innerHTML goes through esc().
import { keyToDate, streak, levelInfo } from './store.js';
import { icon } from '../../../core/chai/art.js';
import { s as str } from './story.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
export const wait = (ms) => new Promise((r) => setTimeout(r, reduced() ? Math.min(ms, 60) : ms));
export const go = (hash) => { if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = hash; };
export const $ = (root, sel) => root.querySelector(sel);
export const $$ = (root, sel) => [...root.querySelectorAll(sel)];
export const fmtDay = (key) => (key ? keyToDate(key).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** Count a number up in place. */
export function countUp(el, to, { from = 0, ms = 800, fmt = (n) => String(n) } = {}) {
  if (!el) return;
  if (reduced() || ms <= 0) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const tick = (t) => {
    const k = Math.min(1, (t - t0) / ms), e = 1 - (1 - k) ** 3;
    el.textContent = fmt(Math.round(from + (to - from) * e));
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export function topbar({ title, sub = '', back = '#/', chips = true, cls = '' }) {
  const st = streak(), lv = levelInfo();
  return `<header class="topbar ${cls}">
    <a class="iconbtn" href="${back}" aria-label="${esc(str('nav.back'))}">${icon('left')}</a>
    <div class="topbar-t"><h1>${esc(title)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div>
    ${chips ? `<div class="chips">
      <a class="chip is-fire" href="#/practice/streak" aria-label="${esc(str('topbar.fire', { n: st.current }))}">${icon('flame', 16)}<b>${st.current}</b></a>
      <span class="chip lvchip" aria-label="${esc(str('level.n', { n: lv.level }))}">${icon('star', 15)}<b>${lv.level}</b></span>
    </div>` : ''}
  </header>`;
}

/* Sheets open inside the practice view's own shadow root (no reach into document.body). */
let sheetHost = null, sheetBehind = null;
/** host: where sheets open; behind: the screen under them, held still while one is open (D56). */
export const setSheetHost = (el, behind = null) => { sheetHost = el; sheetBehind = behind; };

/** A modal sheet. Returns a close function. */
export function openSheet(html, { onClose } = {}) {
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  scrim.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  // The screen under the sheet cannot be seen well: its loops hold still, and the sheet's
  // own entrance has the frames to itself ([data-still] in base.css.js, D56).
  const behind = sheetBehind;
  behind?.setAttribute('data-still', '');
  const close = () => {
    scrim.remove(); document.removeEventListener('keydown', onKey);
    if (behind && !(sheetHost || document.body).querySelector('.scrim')) behind.removeAttribute('data-still');
    onClose?.();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  scrim.addEventListener('click', (e) => { if (e.target === scrim || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', onKey);
  (sheetHost || document.body).appendChild(scrim);
  scrim.querySelector('[data-close], button')?.focus();
  return close;
}
