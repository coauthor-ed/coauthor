// Badge cabinet: all 12 badges on shelves. Earned ones in colour, the rest as quiet outlines
// that say how to earn them and how far along the learner is.
import * as store from '../store.js';
import { BADGES, s as str } from '../story.js';
import { badgeMarkup } from '../../../../core/chai/badges.js';
import { chaiMarkup } from '../../../../core/chai/chai.js';
import { icon } from '../../../../core/chai/art.js';
import { topbar, esc, openSheet, fmtDay, $$ } from '../ui.js';

export default function cabinet(root) {
  const all = store.badges();
  const earned = all.filter((b) => b.earned);
  const item = (b) => {
    const info = BADGES[b.id];
    const showProg = !b.earned && b.need > 1;
    return `<button class="bdg ${b.earned ? 'is-earned' : 'is-locked'} ${b.isNew ? 'is-new' : ''}" data-id="${b.id}" aria-label="${esc(`${info.name}: ${str(b.earned ? 'cab.earned' : 'cab.notEarned')}`)}">
      <span class="bdg-art">${badgeMarkup(b.id, { locked: !b.earned })}</span>
      <span class="bdg-name">${esc(info.name)}</span>
      ${b.earned ? `<span class="bdg-sub">${esc(b.isNew ? str('cab.newToday') : fmtDay(b.day))}</span>` : showProg ? `<span class="bdg-prog"><i style="--v:${(b.have / b.need).toFixed(3)}"></i></span><span class="bdg-sub">${esc(str('common.kOfN', { k: b.have, n: b.need }))}</span>` : `<span class="bdg-sub">${esc(str('cab.notYet'))}</span>`}
    </button>`;
  };

  // D56: under the app's page turn (pageTurn.js, :root.quill-turning) the new page is captured
  // live, so every frame of the shelves rising is painted twice over. The turn is the entrance:
  // the shelves stand still, and Chai and the new-badge bob wait until the page has turned.
  const turning = document.documentElement.classList.contains('quill-turning');
  root.innerHTML = `<div class="screen cabinet${turning ? ' under-turn' : ''}"${turning ? ' data-still' : ''}>
    ${topbar({ title: str('cab.title'), sub: str('cab.count', { k: earned.length, n: all.length }), back: '#/' })}
    <main class="wrap cab-main">
      <section class="cab-head panel">
        <span class="cab-chai">${chaiMarkup({ pose: 'proud', shadow: false, title: str('common.chai') })}</span>
        <div><h2>${esc(str('cab.count', { k: earned.length, n: all.length }))}</h2><p>${esc(str('cab.p'))}</p>
          <div class="bar"><i style="--v:${(earned.length / all.length).toFixed(3)}"></i></div></div>
      </section>
      <section class="shelves">${all.map(item).join('')}</section>
      <div class="cab-cta"><a class="btn is-ghost is-wide" href="#/">${icon('home')} ${esc(str('nav.backHome'))}</a></div>
    </main>
  </div>`;

  let watch = null;
  if (turning) {
    const scr = root.querySelector('.cabinet');
    const done = () => { if (!document.documentElement.classList.contains('quill-turning')) { scr.removeAttribute('data-still'); watch?.disconnect(); watch = null; } };
    watch = new MutationObserver(done);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    done();
  }

  $$(root, '.bdg').forEach((el) => el.addEventListener('click', () => {
    const b = all.find((x) => x.id === el.dataset.id), info = BADGES[b.id];
    openSheet(`<div class="bdg-sheet">
      <div class="bdg-sheet-art">${badgeMarkup(b.id, { locked: !b.earned })}</div>
      <p class="kicker">${esc(b.earned ? str('cab.earnedOn', { day: fmtDay(b.day) }) : str('cab.notEarnedYet'))}</p>
      <h2>${esc(info.name)}</h2>
      <p class="bdg-sheet-t">${esc(b.earned ? info.text : info.how)}</p>
      ${!b.earned && b.need > 1 ? `<div class="bar is-primary"><i style="--v:${(b.have / b.need).toFixed(3)}"></i></div><p class="muted small">${esc(str('common.kOfN', { k: b.have, n: b.need }))}${b.hint ? ` · ${esc(b.hint)}` : ''}</p>` : ''}
      <div class="sheet-end"><button class="btn is-ghost is-wide" data-close>${esc(str('common.close'))}</button></div>
    </div>`);
  }));
  return () => { watch?.disconnect(); };
}
