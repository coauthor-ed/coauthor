// The streak as a campfire. Gentle by rule: a rest day is never red, a missed day uses a tea
// flask when one is ready, and coming back is welcomed, not scolded.
import * as store from '../store.js';
import { chaiMarkup } from '../../../../core/chai/chai.js';
import { landscapeMarkup, fireMarkup, flaskMarkup, icon } from '../../../../core/chai/art.js';
import { chainMarkup } from './home.js';
import { topbar, esc } from '../ui.js';
import { s as str, sn } from '../story.js';

const MILESTONES = [3, 7, 14, 30, 50, 100];
// Monday first (days.short starts on Sunday, like Date.getDay())
const DOW = () => { const d = str('days.short').split(' '); return [...d.slice(1), d[0]]; };

function monthMarkup(st, now) {
  // four weeks, Monday first, ending with this week
  const d = store.keyToDate(now), mondayOffset = (d.getDay() + 6) % 7;
  const start = store.addDays(now, -mondayOffset - 21);
  const cells = [];
  for (let i = 0; i < 28; i++) {
    const k = store.addDays(start, i);
    const future = k > now, isToday = k === now;
    const s = future ? 'future' : isToday ? (st.todayDone ? 'done' : 'today') : (st.state[k] || 'none');
    const dd = store.keyToDate(k);
    const label = `${dd.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}: ${{ done: str('chain.done'), flask: str('cal.flask'), rest: str('chain.rest'), none: str('cal.none'), future: '', today: str('chain.today') }[s]}`;
    cells.push(`<li class="cal-d" data-s="${s}" ${isToday ? 'data-today' : ''} aria-label="${esc(label)}"><span>${s === 'done' ? icon('flame', 15) : s === 'flask' ? flaskMarkup() : dd.getDate()}</span></li>`);
  }
  return `<ol class="cal-h" aria-hidden="true">${DOW().map((x) => `<li>${esc(x)}</li>`).join('')}</ol><ol class="cal">${cells.join('')}</ol>`;
}

export default function streak(root) {
  const now = store.today(), st = store.streak(now);
  const tier = st.current >= 7 ? 3 : st.current >= 3 ? 2 : st.current >= 1 ? 1 : 0;
  const next = MILESTONES.find((m) => m > st.current) || MILESTONES[MILESTONES.length - 1];
  const prev = [...MILESTONES].reverse().find((m) => m <= st.current) || 0;
  const line = st.current === 0
    ? str('streak.zero')
    : st.todayDone
      ? str(st.current >= 7 ? 'streak.seven' : 'streak.done')
      : str('streak.walkToday', { n: st.current + 1 });

  root.innerHTML = `<div class="screen streak-s">
    ${topbar({ title: str('streak.title'), sub: str('streak.sub'), chips: false })}
    <main class="wrap streak-grid">
      <section class="fire-hero sky panel">
        ${landscapeMarkup({ sunX: 650 })}
        <div class="fh-num"><b>${st.current}</b><span>${esc(sn('streak.inARow', st.current))}</span></div>
        <div class="fh-fire" style="--fire-w:150px">${fireMarkup({ tier })}</div>
        <div class="fh-chai">${chaiMarkup({ pose: st.todayDone ? 'proud' : 'idle', title: str('streak.chaiTitle') })}</div>
        <p class="fh-line sky-panel">${esc(line)}</p>
      </section>

      <div class="streak-col">
        <section class="panel sp">
          <div class="sp-h"><h2>${esc(str('streak.week'))}</h2><span class="muted">${esc(str('streak.longest', { days: sn('n.day', st.longest) }))}</span></div>
          ${chainMarkup(st, now)}
        </section>

        <section class="panel sp flasks">
          <div class="sp-h"><h2>${esc(str('streak.flasks'))}</h2><span class="muted">${esc(str('streak.flasksReady', { k: st.flasks, n: store.FLASK_MAX }))}</span></div>
          <div class="flask-row">
            <div class="flask-slots" style="--flask-w:44px">${Array.from({ length: store.FLASK_MAX }, (_, i) => `<span class="flask-slot ${i < st.flasks ? 'is-full' : ''}">${flaskMarkup({ empty: i >= st.flasks })}</span>`).join('')}</div>
            <p>${esc(str('streak.flaskP'))}</p>
          </div>
          <div class="flask-next"><div class="bar is-primary"><i style="--v:${((store.FLASK_EVERY - st.toNextFlask) / store.FLASK_EVERY).toFixed(2)}"></i></div>
            <small>${esc(st.flasks >= store.FLASK_MAX ? str('streak.flasksFull') : str('streak.nextFlask', { days: sn('n.morePracticeDay', st.toNextFlask) }))}</small></div>
        </section>

        <section class="panel sp">
          <div class="sp-h"><h2>${esc(str('streak.month'))}</h2></div>
          ${monthMarkup(st, now)}
          <ul class="cal-key"><li><i class="k-done">${icon('flame', 12)}</i>${esc(str('streak.keyDone'))}</li><li><i class="k-flask">${flaskMarkup()}</i>${esc(str('streak.keyFlask'))}</li><li><i class="k-rest"></i>${esc(str('streak.keyRest'))}</li></ul>
        </section>

        <section class="panel sp">
          <div class="sp-h"><h2>${esc(str('streak.nextFire'))}</h2><span class="muted">${esc(str('streak.ofDays', { k: st.current, n: next }))}</span></div>
          <div class="miles">${MILESTONES.slice(0, 5).map((m) => `<span class="mile ${st.longest >= m ? 'is-on' : ''} ${m === next ? 'is-next' : ''}"><i>${st.longest >= m ? icon('flame', 16) : ''}</i><b>${m}</b></span>`).join('<span class="mile-gap"></span>')}</div>
          <p class="muted small">${st.current >= next ? '' : esc(str('streak.toFire', { days: sn('n.moreDay', next - st.current), n: next }))} ${prev ? esc(str('streak.reached', { n: prev })) : ''}</p>
        </section>

        <div class="streak-cta"><a class="btn is-lg is-wide" href="#/practice/badges">${esc(str('streak.cabinet'))} ${icon('right')}</a></div>
      </div>
    </main>
  </div>`;
}
