// The end of the Sunday fog walk: the last fog bank drifts away, the 15 lamps light part by
// part, Jugnu cheers, and the Fog Walker badge is given. No confetti.
import * as store from '../store.js';
import { BADGES, FOG_LINES, s as str } from '../story.js';
import { badgeMarkup } from '../../../../core/chai/badges.js';
import { mountJugnu } from '../../../../core/chai/jugnu.js';
import { landscapeMarkup, lampMarkup, twinklesMarkup, icon } from '../../../../core/chai/art.js';
import { fogMarkup } from './fogMarkup.js';
import { surpriseEndSlot, fillSurpriseEnd } from './home.js';
import { esc, $, $$, wait, countUp, go, fmtDay } from '../ui.js';

export default function fogEnd(root, params) {
  const last = store.lastRun('weekly');
  if (!last || !last.runId) { go('#/practice/map'); return null; }
  const s = store.runSummary(last.runId);
  const first = s.rows.filter((a) => a.try === 1), second = s.rows.filter((a) => a.try === 2);
  const lampState = first.map((a) => (a.correct ? 'lit' : second.some((b) => b.slot === a.slot && b.correct) ? 'half' : 'wait'));
  const bright = lampState.filter((x) => x !== 'wait').length;
  const gained = store.xpPaidByRun(last);
  const hard = bright === 0, allLit = lampState.every((x) => x === 'lit');
  const badge = store.badges().find((b) => b.id === 'fog-walker');
  const info = BADGES['fog-walker'];
  const isNew = badge.isNew;
  const groups = [0, 1, 2].map((k) => `<div class="fe-group">${lampState.slice(k * 5, k * 5 + 5).map(() => lampMarkup({ state: 'off' })).join('')}</div>`).join('');

  root.innerHTML = `<div class="screen end fog-end">
    <div class="end-layout">
      <section class="end-scene sky">
        ${landscapeMarkup({ sunX: 400 })}
        ${fogMarkup(1)}
        ${twinklesMarkup([[12, 26, 1, 0], [86, 20, 1.300, .7], [72, 44, .8, 1.300], [26, 50, .9, 1.900], [52, 14, 1.100, .4]])}
        <div class="end-title"><p class="kicker">${esc(str('fogend.kicker'))}</p><h1>${esc(str('fog.gone'))}</h1></div>
        <div class="fe-jugnu" id="jugnu"></div>
        <div class="fe-lamps" style="--lamp-w:17px">${groups}</div>
      </section>

      <section class="end-body">
        <div class="bubble end-say"><p class="kicker">${esc(str('common.jugnu'))}</p>${esc(hard ? FOG_LINES.endHard : allLit ? FOG_LINES.endAll : FOG_LINES.end)}</div>

        <div class="stats">
          <div class="stat panel"><b><span data-count="${bright}">0</span><small>${esc(str('end.ofN', { n: s.total }))}</small></b><span>${esc(str('end.shining'))}</span></div>
          <div class="stat panel"><b><span data-count="${s.firstTryRight}">0</span></b><span>${esc(str('end.firstTime'))}</span></div>
          <div class="stat panel"><b><span data-count="${gained}">0</span></b><span>${esc(str('common.xp'))}${gained ? '' : esc(str('fogend.xpEarned'))}</span></div>
        </div>

        ${surpriseEndSlot()}

        <div class="fe-badge panel ${isNew ? 'is-new' : ''}">
          <div class="fe-badge-art"><span class="rays" aria-hidden="true"></span>${badgeMarkup('fog-walker')}</div>
          <div class="fe-badge-t">
            <p class="kicker">${esc(isNew ? str('badge.new') : str('fogend.earnedOn', { day: fmtDay(badge.day) }))}</p>
            <h2>${esc(info.name)}</h2>
            <p>${esc(info.text)}</p>
          </div>
        </div>

        <p class="fe-note">${icon('clock', 16)} ${esc(str('fogend.note'))}</p>

        <div class="end-cta">
          ${isNew ? `<button class="btn is-gold is-lg is-wide" id="keep">${esc(str('badge.keep'))} ${icon('right')}</button>` : `<a class="btn is-gold is-lg is-wide" href="#/practice/badges">${esc(str('streak.cabinet'))} ${icon('right')}</a>`}
          <a class="btn is-ghost is-wide fe-map" href="#/practice/map">${icon('map')} ${esc(str('fogend.back'))}</a>
        </div>
      </section>
    </div>
  </div>`;

  const j = mountJugnu($(root, '#jugnu'), { pose: 'idle', title: str('fogend.jugnuTitle') });
  $(root, '#keep')?.addEventListener('click', () => { store.markBadgeSeen('fog-walker'); go('#/practice/badges'); });
  let alive = true;
  fillSurpriseEnd($(root, '.pjar-end'), last, { alive: () => alive });
  (async () => {
    await wait(300);
    if (!alive) return;
    $(root, '.fogbanks').dataset.left = 0;          // the last fog bank drifts away
    await wait(500);
    const lamps = $$(root, '.fe-lamps .lamp');
    for (let i = 0; i < lamps.length && alive; i++) {
      lamps[i].dataset.state = lampState[i];
      if (lampState[i] !== 'wait') lamps[i].classList.add('just-lit');
      await wait(i % 5 === 4 ? 220 : 90);
    }
    if (!alive) return;
    if (hard) j.act('lean'); else j.act('cheer', { then: allLit ? 'cheer' : 'proud', hold: 300 });
    $$(root, '[data-count]').forEach((el) => countUp(el, +el.dataset.count, { ms: 600 }));
  })();
  return () => { alive = false; };
}
