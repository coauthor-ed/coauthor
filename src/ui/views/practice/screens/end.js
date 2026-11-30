// Run end: the reward moment. Chai celebrates (no confetti), the lamps light one by one,
// then the numbers: lamps, XP and level, the day chain, the new stop on the trail, the mix-ups.
import * as store from '../store.js';
import { LINES, s as str, sn } from '../story.js';
import { mountChai } from '../../../../core/chai/chai.js';
import { landscapeMarkup, lampMarkup, fireMarkup, twinklesMarkup, icon } from '../../../../core/chai/art.js';
import { chainMarkup, surpriseEndSlot, fillSurpriseEnd } from './home.js';
import { tr } from '../../../../core/i18nProvider.js';
import { esc, $, $$, wait, countUp, go } from '../ui.js';

export default function end(root, params = {}) {
  // C2: a surprise run ends here too (#/practice/end?kind=surprise)
  const surprise = params.kind === 'surprise';
  const last = store.lastRun(surprise ? 'surprise' : 'daily');
  if (!last || !last.runId) { go('#/practice/map'); return null; }
  const s = store.runSummary(last.runId);
  const first = s.rows.filter((a) => a.try === 1), second = s.rows.filter((a) => a.try === 2);
  const lampState = first.map((a) => (a.correct ? 'lit' : second.some((b) => b.slot === a.slot && b.correct) ? 'half' : 'wait'));
  const bright = lampState.filter((x) => x !== 'wait').length;
  const gained = store.xpPaidByRun(last);          // what was really paid: 0 for a second walk on the same day
  const replay = gained === 0;
  const hard = bright === 0;
  const tiles = [
    hard ? [s.total, '', str('end.waiting')] : [bright, str('end.ofN', { n: s.total }), str('end.shining')],
    s.firstTryRight > 0 ? [s.firstTryRight, '', str('end.firstTime')] : null,
    s.bestCombo >= 2 ? [s.bestCombo, '', str('end.bestRow')] : s.secondRight > 0 ? [s.secondRight, '', str('end.fixed')] : null,
  ].filter(Boolean);
  const lvNow = store.levelInfo(), lvWas = store.levelInfo(lvNow.xp - gained);
  const levelUp = lvNow.level > lvWas.level;
  const st = store.streak();
  const place = store.placeOnTrail();
  const badgesNew = store.newBadges();
  const mix = first.filter((a) => !a.correct).map((a) => ({ q: store.questionInfo(a.questionKey), fixed: second.some((b) => b.slot === a.slot && b.correct) })).filter((m) => m.q);
  const allBright = lampState.every((x) => x === 'lit');
  const fireTier = st.current >= 7 ? 3 : st.current >= 3 ? 2 : 1;

  root.innerHTML = `<div class="screen end">
    <div class="end-layout">
      <section class="end-scene sky">
        ${landscapeMarkup({ sunX: 640 })}
        ${twinklesMarkup([[14, 30, 1, 0], [84, 22, 1.300, .7], [70, 46, .8, 1.300], [28, 54, .9, 1.900], [50, 16, 1.100, .4]])}
        <div class="end-title"><p class="kicker">${esc(str('end.kicker'))}</p><h1>${esc(surprise ? tr('surprise.run.name', 'Surprise cards') : place.atCamp ? place.stretch.camp : str('map.stopOf', { k: place.at, n: place.last }))}</h1></div>
        <div class="end-fire" style="--fire-w:74px">${fireMarkup({ tier: fireTier })}</div>
        <div class="end-chai" id="chai"></div>
        <div class="end-lamps" style="--lamp-w:30px">${lampState.map(() => lampMarkup({ state: 'off' })).join('')}</div>
      </section>

      <section class="end-body">
        <div class="bubble end-say"><p class="kicker">${esc(str('common.chai'))}</p>${esc(hard ? LINES.endHard : surprise ? tr('surprise.end.say', 'These were the questions that surprised you. Every one you crack shows how far you have come.') : place.beat)}</div>

        <div class="stats">${tiles.map(([n, of, label]) => `<div class="stat panel"><b><span data-count="${n}">0</span>${of ? `<small>${esc(of)}</small>` : ''}</b><span>${esc(label)}</span></div>`).join('')}</div>

        ${surpriseEndSlot()}

        <div class="xprow panel">
          <div class="xp-h"><span class="xp-star">${icon('star', 22)}</span><b>+<span id="n-xp">0</span> ${esc(str('common.xp'))}</b>
            <span class="chip is-combo lvup" id="lvup" hidden>${icon('check', 15)} ${esc(str('level.n', { n: lvNow.level }))}</span></div>
          <div class="bar"><i id="xpbar" style="--v:${(lvWas.into / lvWas.span).toFixed(3)}"></i></div>
          <p class="xp-l"><span id="lv-name">${esc(str('level.named', { n: lvWas.level, name: lvWas.name }))}</span><span id="lv-next">${esc(str('level.toNext', { xp: lvWas.toNext, n: lvWas.level + 1 }))}</span></p>
          ${replay ? `<p class="xp-note">${esc(str('end.replay'))}</p>` : hard ? `<p class="xp-note">${esc(str('end.hard'))}</p>` : ''}
        </div>

        <a class="streakrow panel" href="#/practice/streak">
          <div class="sr-h"><span class="sr-fire" style="--fire-w:44px">${fireMarkup({ tier: fireTier })}</span>
            <div><b>${esc(str('card.day', { n: st.current }))}</b><span>${esc(str('end.inARow', { days: sn('n.day', st.current) }))}${st.current > 1 && st.current >= st.longest ? esc(str('end.longestYet')) : ''}</span></div>${icon('right', 20)}</div>
          ${chainMarkup(st)}
        </a>

        ${mix.length ? `<details class="mix panel" ${mix.length <= 2 ? 'open' : ''}>
          <summary><b>${esc(str('end.mixups'))}</b><span>${esc(sn('n.question', mix.length))}</span></summary>
          <ul>${mix.map((m) => `<li>
            <p class="mix-q">${esc(m.q.stem)}</p>
            ${m.q.answer ? `<p class="mix-a">${icon('check', 16)} ${esc(m.q.answer)}</p>` : ''}
            <span class="chip ${m.fixed ? 'is-combo' : 'is-fire'}">${esc(str(m.fixed ? 'end.mixFixed' : 'end.mixLater'))}</span>
          </li>`).join('')}</ul>
        </details>` : `<p class="allbright">${icon('star', 18)} ${esc(LINES.endAll)}</p>`}

        <div class="end-cta">
          <a class="btn is-gold is-lg is-wide" href="${badgesNew.length ? '#/practice/badge' : '#/practice/streak'}">${esc(str(badgesNew.length ? 'end.gotBadge' : 'common.continue'))} ${icon('right')}</a>
        </div>
      </section>
    </div>
  </div>`;

  const chai = mountChai($(root, '#chai'), { pose: 'idle', title: str('end.chaiTitle') });
  let alive = true;
  fillSurpriseEnd($(root, '.pjar-end'), last, { alive: () => alive });
  (async () => {
    await wait(350);
    const lamps = $$(root, '.end-lamps .lamp');
    for (let i = 0; i < lamps.length && alive; i++) {
      lamps[i].dataset.state = lampState[i];
      if (lampState[i] !== 'wait') lamps[i].classList.add('just-lit');
      await wait(130);
    }
    if (!alive) return;
    if (hard) chai.act('lean'); else chai.act('cheer', { then: allBright ? 'cheer' : 'proud', hold: 300 });
    $$(root, '[data-count]').forEach((el) => countUp(el, +el.dataset.count, { ms: 600 }));
    await wait(500);
    countUp($(root, '#n-xp'), gained, { ms: 700 });
    const bar = $(root, '#xpbar');
    if (levelUp) {
      bar.style.setProperty('--v', 1);
      await wait(950);
      if (!alive) return;
      bar.style.transition = 'none'; bar.style.setProperty('--v', 0); void bar.offsetWidth; bar.style.transition = '';
      bar.style.setProperty('--v', (lvNow.into / lvNow.span).toFixed(3));
      $(root, '#lvup').hidden = false;
      chai.act('hop', { then: 'proud' });
    } else bar.style.setProperty('--v', (lvNow.into / lvNow.span).toFixed(3));
    $(root, '#lv-name').textContent = str('level.named', { n: lvNow.level, name: lvNow.name });
    $(root, '#lv-next').textContent = str('level.toNext', { xp: lvNow.toNext, n: lvNow.level + 1 });
    $(root, '.streakrow .day[data-today]')?.classList.add('just-done');
  })();
  return () => { alive = false; };
}
