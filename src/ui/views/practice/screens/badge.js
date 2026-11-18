// Badge earned: one badge at a time, shown big. Slow flat rays and a few twinkles; no burst.
import * as store from '../store.js';
import { BADGES, s as str } from '../story.js';
import { badgeMarkup } from '../../../../core/chai/badges.js';
import { mountChai } from '../../../../core/chai/chai.js';
import { landscapeMarkup, twinklesMarkup, icon } from '../../../../core/chai/art.js';
import { esc, $, go } from '../ui.js';

export default function badge(root, params) {
  const fresh = store.newBadges();
  const all = store.badges();
  // deep link with nothing new: show the latest earned one as a preview
  const b = (params.id && all.find((x) => x.id === params.id)) || fresh[0] || all.filter((x) => x.earned).sort((x, y) => (x.day < y.day ? 1 : -1))[0];
  if (!b) { go('#/practice/streak'); return null; }
  const info = BADGES[b.id];
  const left = fresh.filter((x) => x.id !== b.id).length;

  root.innerHTML = `<div class="screen badge-s sky">
    ${landscapeMarkup({ sunX: 400 })}
    <div class="badge-main">
      <div class="badge-wrap">
        <span class="rays" aria-hidden="true"></span>
        ${twinklesMarkup([[8, 20, 1.200, 0], [90, 14, 1, .6], [96, 70, 1.400, 1.200], [2, 74, 1, 1.800], [50, -4, .9, .9]])}
        <div class="badge-big">${badgeMarkup(b.id)}</div>
      </div>
      <p class="kicker badge-k">${esc(str('badge.new'))}${fresh.length > 1 ? ` · ${esc(str('common.kOfN', { k: fresh.length - left, n: fresh.length }))}` : ''}</p>
      <h1 class="badge-name">${esc(info.name)}</h1>
      <p class="badge-text">${esc(info.text)}</p>
    </div>
    <div class="badge-foot">
      <div class="badge-chai" id="chai"></div>
      <div class="bubble tail-left pop badge-say">${esc(str(b.id === 'seven-fires' ? 'badge.sayFire' : 'badge.say'))}</div>
    </div>
    <div class="badge-cta">
      <button class="btn is-gold is-lg is-wide" id="keep">${esc(str(left ? 'badge.next' : 'badge.keep'))} ${icon('right')}</button>
    </div>
  </div>`;

  const chai = mountChai($(root, '#chai'), { pose: 'proud', title: str('badge.chaiTitle') });
  const t = setTimeout(() => chai.act('hop', { then: 'proud' }), 900);
  $(root, '#keep').addEventListener('click', () => {
    store.markBadgeSeen(b.id);
    go(left ? '#/practice/badge' : '#/practice/streak');
  });
  $(root, '#keep').focus({ preventScroll: true });
  return () => clearTimeout(t);
}
