// The plain look's calm Daily review: a start page and an end page. Same records as the
// Lamp Trail (store.js); no companion, no lamps art, no XP, no badges.
import * as store from '../store.js';
import { esc, go } from '../ui.js';
import { s as str, sn } from '../story.js';
import { icon } from '../../../../core/chai/art.js';

export default function reviewHome(root) {
  let alive = true;
  root.innerHTML = `<div class="screen review"><div class="review-in"><div class="run-loading"><app-loader size="56" label="${esc(str('review.loading'))}"></app-loader></div></div></div>`;
  (async () => {
    const plan = await store.loadPlan('daily').catch(() => ({ empty: true }));
    if (!alive) return;
    const st = store.streak(), done = store.runDoneToday();
    const n = plan.empty ? 0 : plan.items.length;
    const mins = n ? Math.max(1, Math.round(plan.estMinutes)) : 0;
    $in(root).innerHTML = `
      <a class="btn is-ghost is-sm" href="#/" style="justify-self:start">${icon('left')} ${esc(str('review.home'))}</a>
      <section class="review-card panel">
        <p class="kicker">${esc(str('run.name.review'))}</p>
        <h1>${esc(done ? str('review.doneH') : n ? str('review.toReview', { questions: sn('n.question', n) }) : str('run.empty.review.h'))}</h1>
        <p class="review-meta">${esc(done ? str('review.doneP') : n ? str('review.about', { mins: sn('n.minute', mins) }) : str('run.empty.review.p'))}</p>
        ${n ? `<a class="btn is-lg is-wide" href="#/practice/review">${esc(str(done ? 'review.again' : 'review.start'))} ${icon('right')}</a>` : ''}
      </section>
      <section class="review-facts">
        <div class="review-fact"><b>${st.current}</b><span>${esc(sn('streak.inARow', st.current))}</span></div>
        <div class="review-fact"><b>${st.longest}</b><span>${esc(str('review.longest'))}</span></div>
      </section>`;
  })();
  return () => { alive = false; };
}

export function reviewEnd(root) {
  const last = store.lastRun('daily');
  if (!last || !last.runId) { go('#/practice/'); return null; }
  const s = store.runSummary(last.runId);
  const first = s.rows.filter((a) => Number(a.try) === 1), second = s.rows.filter((a) => Number(a.try) === 2);
  const mix = first.filter((a) => !a.correct).map((a) => ({ q: store.questionInfo(a.questionKey), fixed: second.some((b) => b.slot === a.slot && b.correct) })).filter((m) => m.q);
  const st = store.streak();
  root.innerHTML = `<div class="screen review"><div class="review-in">
    <section class="review-card panel" role="status">
      <p class="kicker">${esc(str('run.name.review'))}</p>
      <h1>${esc(str('review.complete'))}</h1>
      <p class="review-meta">${esc(str('review.result', { k: s.firstTryRight, n: s.total }))}${s.secondRight ? esc(str('review.resultMore', { n: s.secondRight })) : ''}.</p>
    </section>
    <section class="review-facts">
      <div class="review-fact"><b>${st.current}</b><span>${esc(sn('streak.inARow', st.current))}</span></div>
      <div class="review-fact"><b>${s.firstTryRight}/${s.total}</b><span>${esc(str('review.firstTry'))}</span></div>
    </section>
    ${mix.length ? `<section class="review-card panel"><h2>${esc(str('review.lookAgain'))}</h2><ul class="review-list">${mix.map((m) => `<li><span>${esc(m.q.stem)}</span>${m.q.answer ? `<span class="mix-a">${esc(m.q.answer)}</span>` : ''}<small>${esc(str(m.fixed ? 'fb.fixedPlain' : 'review.later'))}</small></li>`).join('')}</ul></section>` : ''}
    <a class="btn is-lg is-wide" href="#/">${icon('home')} ${esc(str('nav.backHome'))}</a>
  </div></div>`;
  return null;
}

const $in = (root) => root.querySelector('.review-in');
