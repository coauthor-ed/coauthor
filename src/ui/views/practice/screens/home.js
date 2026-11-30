// Pieces of the practice home card (the Today card on the app's home screen) and the day
// chain the end and streak screens share. Ported from the approved Q-94 prototype home screen.
import * as store from '../store.js';
import { STOPS_PER_STRETCH, FOG_WALK, BADGES, s as str, sn } from '../story.js';
import { jugnuMarkup } from '../../../../core/chai/jugnu.js';
import { chaiMarkup } from '../../../../core/chai/chai.js';
import { landscapeMarkup, lampMarkup, fireMarkup, flaskMarkup, icon } from '../../../../core/chai/art.js';
import { badgeMarkup } from '../../../../core/chai/badges.js';
import { esc } from '../ui.js';
import { fogMarkup } from './fogMarkup.js';
import { startHref } from '../route.js';
import { tr, trn } from '../../../../core/i18nProvider.js';

const DOW = () => str('days.short').split(' ');

/** The last six days and today, as small tokens. Shared with the end and streak screens. */
export function chainMarkup(st, now = store.today()) {
  const cells = [];
  for (let i = -6; i <= 0; i++) {
    const d = store.addDays(now, i);
    const s = i === 0 ? (st.todayDone ? 'done' : 'today') : (st.state[d] || 'rest');
    const label = str(`chain.${s}`);
    cells.push(`<li class="day" data-s="${s}" ${i === 0 ? 'data-today' : ''} aria-label="${esc(`${store.keyToDate(d).toLocaleDateString('en-IN', { weekday: 'long' })}: ${label}`)}">
      <span class="day-t">${s === 'done' ? icon('flame', 18) : s === 'flask' ? flaskMarkup() : ''}</span>
      <span class="day-l">${esc(i === 0 ? str('common.today') : DOW()[store.keyToDate(d).getDay()])}</span></li>`);
  }
  return `<ol class="chain">${cells.join('')}</ol>`;
}

/**
 * The practice card. plan: today's daily plan ({items, estMinutes} or {empty}), labels: chapter
 * names. Links into #/practice/...
 */
export function practiceCardMarkup({ plan, labels = [], resume = null }) {
  const st = store.streak(), done = store.runDoneToday();
  const place = store.placeOnTrail(), T = store.trail();
  const n = plan && !plan.empty ? plan.items.length : 0;
  const dayNo = st.current + (done ? 0 : 1);
  const fireTier = st.current >= 7 ? 3 : st.current >= 3 ? 2 : st.current >= 1 ? 1 : 0;
  const stretch = done ? place.stretch : place.nextStretch;
  const mins = n ? Math.max(1, Math.round(plan.estMinutes)) : 0;
  const lampsShown = Math.max(3, Math.min(n || 6, 10));
  const body = done ? `
      <h3>${esc(str('card.doneH'))}</h3>
      <p class="pcard-meta">${esc(place.beat)}</p>
      <div class="pcard-cta"><a class="btn is-ghost is-wide" href="#/practice/map">${icon('map')} ${esc(str('card.seeTrail'))}</a></div>
      <p class="pcard-note">${esc(str('card.doneNote'))}</p>
    ` : !n ? `
      <h3>${esc(str('run.empty.trail.h'))}</h3>
      <p class="pcard-meta">${esc(str('run.empty.trail.p'))}</p>
      <div class="pcard-cta"><a class="btn is-ghost is-wide" href="#/practice/map">${icon('map')} ${esc(str('card.seeTrail'))}</a></div>
    ` : `
      <h3>${esc(str('card.lightN', { n }))}</h3>
      <p class="pcard-meta"><span>${icon('clock', 16)} ${esc(str('card.about', { mins: sn('n.minute', mins) }))}</span><span> · ${esc(sn('n.question', n))}</span>${labels.length ? `<span>· ${labels.slice(0, 3).map(esc).join(', ')}</span>` : ''}</p>
      <div class="pcard-cta">${resume ? `<a class="btn is-gold is-lg is-wide" href="${esc(resume.href || `#/test/${resume.testId}`)}" data-resume>${esc(str('card.resume'))} ${icon('right')}</a>` : `<a class="btn is-gold is-lg is-wide" href="${startHref(store.taleSeen('prologue'))}" data-start>${esc(str('card.start'))} ${icon('right')}</a>`}</div>
      <p class="pcard-note">${resume ? esc(str('card.resumeNote')) : st.flasks > 0 ? `<span class="note-flask">${flaskMarkup()}</span> ${esc(str('card.flasksReady', { flasks: sn('n.teaFlask', st.flasks) }))}` : esc(str('card.toFlask', { days: sn('n.morePracticeDay', st.toNextFlask) }))}</p>
    `;
  return `<article class="pcard panel ${done ? 'is-done' : ''}">
    <div class="pcard-scene sky">
      ${landscapeMarkup({ sunX: 668 })}
      <div class="pcard-head">
        <p class="kicker on-sky">${esc(str('card.kicker', { title: T.title }))}</p>
        <h2 class="on-sky">${esc(stretch.name)}</h2>
      </div>
      <span class="pcard-day sky-panel">${done ? `${icon('check', 16)} ${esc(str('card.dayDone', { n: st.current }))}` : esc(str('card.day', { n: dayNo }))}</span>
      <div class="pcard-ground">
        <div class="pcard-fire" style="--fire-w:64px">${fireMarkup({ tier: fireTier })}</div>
        <div class="pcard-chai">${chaiMarkup({ pose: done ? 'proud' : 'wave', title: str('card.chaiTitle') })}</div>
        <div class="pcard-lamps" style="--lamp-w:24px">${Array.from({ length: lampsShown }, () => lampMarkup({ state: done ? 'lit' : 'off' })).join('')}</div>
      </div>
    </div>
    <div class="pcard-body">
      ${chainMarkup(st)}
      ${body}
    </div>
  </article>`;
}

/** Level, trail and badge tiles under the card. */
export function sideTilesMarkup() {
  const lv = store.levelInfo(), place = store.placeOnTrail(), T = store.trail();
  const bs = store.badges(), earned = bs.filter((b) => b.earned);
  const latest = earned.slice().sort((a, b) => (a.day < b.day ? 1 : -1)).slice(0, 3);
  return `<a class="tile panel t-level" href="#/practice/streak">
      <span class="lvring" style="--v:${(lv.into / lv.span).toFixed(3)}"><b>${lv.level}</b></span>
      <span class="tile-t"><span class="kicker">${esc(str('level.n', { n: lv.level }))}</span><b>${esc(lv.name)}</b>
        <span class="bar"><i style="--v:${(lv.into / lv.span).toFixed(3)}"></i></span>
        <small>${esc(str('level.toNext', { xp: lv.toNext, n: lv.level + 1 }))}</small></span>
    </a>
    <a class="tile panel t-trail" href="#/practice/map">
      <span class="tile-ico">${icon('map', 26)}</span>
      <span class="tile-t"><span class="kicker">${esc(T.title)}</span><b>${esc(str('map.stopOf', { k: place.at, n: place.last }))}</b>
        <span class="pips">${T.STRETCHES.map((s, i) => `<i class="${place.at >= (i + 1) * STOPS_PER_STRETCH ? 'on' : place.at > i * STOPS_PER_STRETCH ? 'part' : ''}"></i>`).join('')}</span>
        <small>${esc(place.atCamp ? str('tile.at', { camp: place.stretch.camp }) : str('tile.onWay', { camp: place.nextStretch.camp }))}</small></span>
    </a>
    <a class="tile panel t-badges" href="#/practice/badges">
      <span class="tile-t"><span class="kicker">${esc(str('tile.badges'))}</span><b>${esc(str('common.kOfN', { k: earned.length, n: bs.length }))}</b>
        <small>${esc(str('tile.latest', { name: latest.length ? BADGES[latest[0].id].name : str('tile.noneYet') }))}</small></span>
      <span class="tile-badges">${latest.map((b) => `<span>${badgeMarkup(b.id)}</span>`).join('')}</span>
    </a>`;
}

/** Sunday only: the weekly fog walk, led by Jugnu. weekly: this week's plan. */
export function fogCardMarkup({ weekly, fogDone, resume = null }) {
  const n = weekly && !weekly.empty ? weekly.items.length : 0;
  if (!fogDone && !n) return '';
  return `<article class="fcard panel ${fogDone ? 'is-done' : ''}">
    <div class="fcard-scene sky">
      ${landscapeMarkup({ sunX: 160, pines: false })}
      ${fogMarkup(fogDone ? 0 : 3)}
      <div class="fcard-head">
        <p class="kicker on-sky">${esc(str('fogcard.kicker', { name: FOG_WALK.name }))}</p>
        <h2 class="on-sky">${esc(str(fogDone ? 'fog.gone' : 'fogcard.h'))}</h2>
      </div>
      <span class="fcard-jugnu">${jugnuMarkup({ pose: fogDone ? 'cheer' : 'light', title: str('run.jugnuTitle') })}</span>
    </div>
    <div class="fcard-body">
      ${fogDone ? `<p>${esc(str('fogcard.doneP'))}</p>
        <a class="btn is-ghost is-wide" href="#/practice/badges">${icon('star')} ${esc(str('fogcard.seeBadges'))}</a>` : `
        <p>${esc(str('fogcard.p', { questions: sn('n.question', n) }))}</p>
        <div class="fcard-parts">${[1, 2, 3].map((k) => `<span><span class="row">${lampMarkup({ state: 'off' }).repeat(5)}</span>${esc(str('common.partK', { k }))}</span>`).join('')}</div>
        ${resume ? `<a class="btn is-wide" href="${esc(resume.href || `#/test/${resume.testId}`)}" data-resume>${icon('lamp')} ${esc(str('fogcard.resume'))}</a>` : `<a class="btn is-wide" href="#/practice/fog" data-fog>${icon('lamp')} ${esc(str('fogcard.cta'))}</a>`}`}
    </div>
  </article>`;
}

/* ---- C2: the surprise jar on the practice home (spec 3.1.2) ---- */

/** Load <surprise-jar> once (it defines itself). */
export const loadJarView = () => import('../../../../core/components/thinking/SurpriseJar.js');

/** Where a due card leads: a surprise run that starts with that card. */
export const surpriseHref = (cardId) => `#/practice/surprise${cardId ? `?card=${encodeURIComponent(cardId)}` : ''}`;

/** The one line an empty jar shows (never an empty box). */
export const jarEmptyLine = () => tr('surprise.jar.empty', 'Your jar is empty. When you feel sure of an answer and it turns out wrong, a surprise card lands here.');

/**
 * Fill `host` with the jar: the cards (sealed say "opens in N days", due ones
 * can be tapped), or the one-line help when there are none. `data` is
 * store.loadJar(). A tap on a due card goes to the surprise run.
 */
export async function fillJar(host, data) {
  if (!host) return;
  if (!data || !data.cards.length) {
    host.innerHTML = `<p class="pjar-empty">${esc(jarEmptyLine())}</p>`;
    return;
  }
  await loadJarView();
  host.innerHTML = '';
  const el = document.createElement('surprise-jar');
  el.cards = data.cards;
  el.titles = data.titles || {};
  el.now = new Date();
  el.addEventListener('surprise-open', (e) => { location.hash = surpriseHref(e.detail?.cardId); });
  host.appendChild(el);
}

/** "Surprise jar · 2 ready": the chip that opens the jar sheet on a phone. */
export function jarChipMarkup(due = 0) {
  const label = due ? trn('surprise.jar.chipReady', due, 'Surprise jar: 1 ready', 'Surprise jar: {n} ready') : tr('surprise.jar.chip', 'Surprise jar');
  return `<button class="chip pjar-chip ${due ? 'is-ready' : ''}" data-open="jar">${icon('star', 16)} ${esc(label)}</button>`;
}

/* ---- C2: the end screens' jar news (spec 3.1.3) ---- */

/** An empty, hidden slot; fillSurpriseEnd() fills it when the run touched the jar. */
export const surpriseEndSlot = () => '<section class="pjar-end panel" hidden aria-live="polite"></section>';

/**
 * "You cracked 1 surprise" (the crack plays on that card), "2 new surprises
 * went into your jar" (the cards found in this run), and any card asked again
 * but not cracked. Nothing at all when the run did not touch the jar.
 * run: the finished run row (store.lastRun()).
 */
export async function fillSurpriseEnd(sec, run, { alive = () => true } = {}) {
  if (!sec || !run) return;
  const news = await store.runSurprises(run).catch(() => null);
  if (!news || !alive() || !sec.isConnected) return;
  const { found, cracked, retried } = news;
  if (!found.length && !cracked.length && !retried.length) return;
  const kept = retried.filter((c) => c.state === 'kept').length, again = retried.length - kept;
  const lines = [
    cracked.length ? trn('surprise.end.cracked', cracked.length, 'You cracked 1 surprise.', 'You cracked {n} surprises.') : '',
    found.length ? trn('surprise.end.found', found.length, '1 new surprise went into your jar. It comes back in 2 days.', '{n} new surprises went into your jar. They come back in 2 days.') : '',
    again ? trn('surprise.end.again', again, '1 card did not crack this time. You get one more try in a few days.', '{n} cards did not crack this time. You get one more try in a few days.') : '',
    kept ? trn('surprise.end.kept', kept, '1 card stays in your jar as a puzzle to think about.', '{n} cards stay in your jar as puzzles to think about.') : '',
  ].filter(Boolean);
  await loadJarView();
  if (!alive() || !sec.isConnected) return;
  sec.innerHTML = `<h2 class="pjar-end-h">${esc(lines[0])}</h2>${lines.slice(1).map((l) => `<p class="pjar-end-p">${esc(l)}</p>`).join('')}`;
  const el = document.createElement('surprise-jar');
  el.cards = [...cracked, ...found.filter((c) => !cracked.includes(c)), ...retried];
  el.titles = news.titles || {};
  el.now = new Date();
  sec.appendChild(el);
  sec.hidden = false;
  await el.updateComplete;
  await new Promise((r) => setTimeout(r, 700)); // the screen settles first
  for (const c of cracked) {
    if (!alive()) return;
    await el.crack(c.cardId);
    await new Promise((r) => setTimeout(r, 400));
  }
}
