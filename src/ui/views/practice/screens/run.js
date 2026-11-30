// The practice run: one real question at a time, mounted through mountPlugin.js and checked at
// once by the plugin itself. Right: the companion lights the lamp. Wrong: the plugin shows why,
// and the lamp waits for a second chance at the end of the walk (or the part). No hearts, no
// timer; nothing is ever taken away. Ported from the approved Q-94 prototype.
//
// Three walks share this screen:
//   daily  (#/practice/run): Chai and today's lamps, one part.
//   weekly (#/practice/fog): the Sunday fog walk with Jugnu, in 3 parts, a rest between parts,
//                            and one fog bank clears after each part.
//   plain  (#/practice/review): the calm Daily review for the plain look: the same records,
//                            no companion, no lamps art, no XP floats.
import * as store from '../store.js';
import { resumeRun, current, check, advance, summary, waitingCount, secondChances, splitParts, verdictOf } from '../../../../core/practice/run.js';
import { mountPlugin } from '../../../../core/mountPlugin.js';
import { PRNG } from '../../../../core/PRNG.js';
import { EventBus } from '../../../../core/EventBus.js';
import { ContentLoader } from '../../../../core/ContentLoader.js';
import { CourseSourceManager } from '../../../../core/CourseSourceManager.js';
import { appUrl } from '../../../../core/basePath.js';
import { ErrorReporter } from '../../../../core/ErrorReporter.js';
import { QuestionRegistry } from '../../../../registry/QuestionRegistry.js';
import { resolveTagName } from '../../../../core/resolveTagName.js';
import { withStake, stakeCtx } from '../../../../core/metacog/stakes.js';
import { Calibration } from '../../../../core/metacog/calibration.js';
import { hashSeed, isAutoPlanId } from '../../../../core/practice/plan.js';
import { LINES, FOG_LINES, s as str, sn } from '../story.js';
import { mountChai } from '../../../../core/chai/chai.js';
import { mountJugnu } from '../../../../core/chai/jugnu.js';
import { landscapeMarkup, lampMarkup, icon } from '../../../../core/chai/art.js';
import { esc, $, $$, go, wait, reduced } from '../ui.js';
import { tr } from '../../../../core/i18nProvider.js';
import { fogMarkup } from './fogMarkup.js';

export default function runScreen(root, params) { return walk(root, params, 'daily'); }
export function fogWalk(root, params) { return walk(root, params, 'weekly'); }
export function reviewWalk(root, params) { return walk(root, params, 'review'); }
/** C2: a surprise run (#/practice/surprise[?card=<cardId>]): only the due surprise cards, at most 5. */
export function surpriseWalk(root, params) { return walk(root, params, 'surprise'); }

/* ---- loading a question (same resolution TestEngine uses) ---- */
const loaded = new Map();
async function loadQuestion(item) {
  const key = item.questionKey || `${item.bundleId}::${item.ref}`;
  if (loaded.has(key)) return loaded.get(key);
  const p = (async () => {
    const ref = item.ref;
    const path = ref.startsWith('content/') ? appUrl(ref) : CourseSourceManager.resolveRef(ref, item.bundleId);
    const q = await ContentLoader.loadJSON(path.endsWith('.json') ? path : `${path}.json`);
    return { ...q, _bundleId: item.bundleId };
  })();
  loaded.set(key, p);
  p.catch(() => loaded.delete(key));
  return p;
}
const textOf = (v) => (typeof v === 'string' ? v : v?.en || '');
/** Short text for the end screen's mix-ups: the stem, and the answer when it is simple. */
function infoOf(q) {
  const stem = textOf(q.stem ?? q.prompt ?? q.title).replace(/[*_`#>$\\]/g, '').trim();
  let answer = '';
  if (Array.isArray(q.options)) {
    const right = q.options.find((o) => o.correct === true || o.isCorrect === true || (q.correctOptionId && o.id === q.correctOptionId) || (q.correctAnswer && o.id === q.correctAnswer));
    if (right) answer = textOf(right.text ?? right.label);
  } else if (typeof q.expectedValue === 'number') answer = `${q.expectedValue}${q.unit ? ` ${q.unit}` : ''}`;
  return { stem: stem.length > 220 ? `${stem.slice(0, 217)}...` : stem, answer: answer.replace(/[*_`$\\]/g, '') };
}
/** Nothing chosen yet: null, '', an empty list or an object with nothing set. */
function isEmpty(v) {
  if (v === null || v === undefined || v === '') return true;
  if (Array.isArray(v)) return v.length === 0 || v.every(isEmpty);
  if (typeof v === 'object') return Object.keys(v).length === 0 || Object.values(v).every(isEmpty);
  return false;
}

function walk(root, params, kind) {
  const surprise = kind === 'surprise';
  // a surprise run takes the look's walk: the trail's (Quill, comic) or the calm review (plain)
  const weekly = kind === 'weekly', plain = kind === 'review' || (surprise && params?.trail === false);
  const runKind = weekly ? 'weekly' : surprise ? 'surprise' : 'daily';
  const L = weekly ? FOG_LINES : LINES;
  let alive = true;
  let teardown = [];
  const cleanup = () => { alive = false; teardown.forEach((f) => { try { f(); } catch { /* gone */ } }); teardown = []; };

  root.innerHTML = `<div class="screen run ${weekly ? 'is-fog' : ''} ${plain ? 'is-plain' : ''}"><div class="run-loading"><app-loader size="72" label="${esc(str('run.loading'))}"></app-loader></div></div>`;

  (async () => {
    let plan;
    try { plan = await (surprise ? store.loadSurprisePlan(params?.card) : store.loadPlan(weekly ? 'weekly' : 'daily')); }
    catch (e) { ErrorReporter.reportError(e, { component: 'PracticeRun', op: 'loadPlan' }); plan = { empty: true }; }
    if (!alive) return;
    // A walk of this plan left half way, here or on another device (Q-104
    // D55): resume it with its own questions and the answers kept.
    let resume = null;
    try { resume = await store.resumableRun(plan.planId); } catch (e) { ErrorReporter.reportError(e, { component: 'PracticeRun', op: 'resume' }); }
    if (!alive) return;
    if (resume) { start(plan, resume); return; }
    if (plan.empty) { emptyState(); return; }
    start(plan);
  })();

  function emptyState() {
    root.innerHTML = `<div class="screen run-empty"><div class="wrap empty-in panel">
      <h1>${esc(surprise ? tr('surprise.run.emptyH', 'No surprise cards are ready yet') : str(plain ? 'run.empty.review.h' : 'run.empty.trail.h'))}</h1>
      <p>${esc(surprise ? tr('surprise.run.emptyP', 'A card opens 2 days after you find it. Come back then and try it again.') : str(plain ? 'run.empty.review.p' : 'run.empty.trail.p'))}</p>
      <a class="btn is-wide" href="#/">${icon('home')} ${esc(str('nav.backHome'))}</a></div></div>`;
  }

  function start(plan, resume = null) {
    const items = resume ? resume.run.items.map((it) => ({ ...it })) : plan.items;
    const answers = resume ? resume.answers : new Map();
    const ranges = weekly ? splitParts(items.length, 3) : [[0, items.length]];
    const partsN = ranges.length;
    const runId = resume ? resume.run.runId : store.newRunId();
    const startedAt = resume ? (Number(resume.run.startedAt) || Date.now()) : Date.now();
    const title = (resume && resume.run.title) || (surprise ? tr('surprise.run.title', 'Surprise cards {date}', { date: plan.dateLocal }) : str(weekly ? 'run.title.weekly' : 'run.title.daily', { date: plan.dateLocal }));
    let part = 0;
    const partQs = (k) => items.slice(ranges[k][0], ranges[k][1]);
    const machine = (k) => resumeRun({ runId, planId: plan.planId, questions: partQs(k), slotBase: ranges[k][0] }, answers);
    let run = machine(0);
    const done = [];
    // Resumed: the parts already walked are behind us.
    while (run.phase === 'done' && part + 1 < partsN) { done.push({ ...summary(run) }); part += 1; run = machine(part); }
    let n = run.questions.length;
    let busy = false, plugin = null, tries = 0;
    // display only: the award itself is paid once per plan, in core
    const wasPaid = weekly ? store.weeklyDone() : surprise ? store.planDone(plan.planId) : store.runDoneToday();
    const lineIdx = { right: 0, wrong: 0, nudge: 0, secondRight: 0 };
    const nextLine = (k) => { const arr = L[k]; const s = arr[lineIdx[k] % arr.length]; lineIdx[k]++; return s; };
    const walkName = surprise ? tr('surprise.run.name', 'Surprise cards') : str(plain ? 'run.name.review' : weekly ? 'run.name.fog' : 'run.name.daily');
    // C2: cards found in this walk ('thinking:surprise-found' from a practice stake, no lessonId), for the end screen
    const onFound = (e) => { if (e && !e.lessonId) store.noteFound(runId, e); };
    EventBus.on('thinking:surprise-found', onFound);
    teardown.push(() => EventBus.off('thinking:surprise-found', onFound));
    const partOf = () => (weekly ? `${str('common.partOf', { k: part + 1, n: partsN })} · ` : '');

    root.innerHTML = `<div class="screen run ${weekly ? 'is-fog' : ''} ${plain ? 'is-plain' : ''}">
      <header class="run-top">
        <a class="iconbtn" href="${plain ? '#/' : '#/practice/map'}" aria-label="${esc(str('run.stop'))}">${icon('close')}</a>
        <div class="run-prog"><b id="run-count"></b><span id="run-sub"></span></div>
        ${weekly ? `<span class="partpips" aria-hidden="true">${Array.from({ length: partsN }, (_, k) => `<i data-k="${k}"></i>`).join('')}</span>` : ''}
        ${plain ? '' : `<span class="chip is-combo combo" id="combo" hidden>${icon('flame', 16)}<b>0</b> ${esc(str('run.inARow'))}</span>`}
      </header>
      ${plain ? '<div class="review-bar" aria-hidden="true"><i id="review-bar"></i></div>' : ''}
      <div class="run-layout" id="layout">
        ${plain ? '' : `<section class="stage sky" aria-hidden="true">
          ${landscapeMarkup({ sunX: 150, pines: false })}
          ${weekly ? fogMarkup(3) : ''}
          <div class="stage-bubble bubble" id="say"></div>
          <div class="stage-row" id="lamprow"></div>
          <div class="stage-chai ${weekly ? 'is-jugnu' : ''}" id="buddy"></div>
        </section>`}
        <section class="qpane">
          <div class="qscroll" id="qscroll"></div>
          <div class="qfoot" id="qfoot"></div>
        </section>
      </div>
      ${weekly ? '<section class="rest sky" id="rest" hidden></section>' : ''}
      <div class="sr" aria-live="polite" id="live"></div>
    </div>`;

    const noBuddy = { setPose() {}, act() {}, pose: 'idle', lightEl: null, el: null };
    const buddy = plain ? noBuddy : weekly
      ? mountJugnu($(root, '#buddy'), { pose: 'idle', title: str('run.jugnuTitle') })
      : mountChai($(root, '#buddy'), { pose: 'idle' });
    const say = $(root, '#say'), qscroll = $(root, '#qscroll'), qfoot = $(root, '#qfoot');
    const lampEl = (i) => $(root, `.slot[data-i="${i}"] .lamp`);
    const speak = (text) => { if (!say) return; say.textContent = text; say.classList.remove('pop'); void say.offsetWidth; say.classList.add('pop'); };
    const announce = (t) => { $(root, '#live').textContent = t; };
    const setFog = (left) => { const f = $(root, '#layout .fogbanks'); if (f) f.dataset.left = left; };

    function paintLampRow() {
      const row = $(root, '#lamprow');
      if (!row) return;
      row.style.setProperty('--n', n);
      row.innerHTML = run.questions.map((_, i) => `<span class="slot" data-i="${i}">${lampMarkup({ state: 'off' })}</span>`).join('');
    }
    function syncParts() {
      if (!weekly) return;
      $$(root, '.partpips i').forEach((p) => { const k = +p.dataset.k; p.dataset.s = k < part ? 'done' : k === part ? 'now' : 'ahead'; });
    }
    function syncLamps() {
      run.lamp.forEach((s, i) => { const el = lampEl(i); if (!el) return; el.dataset.state = s; el.classList.toggle('is-now', current(run)?.slot === i && run.phase === 'ask'); });
      const bar = $(root, '#review-bar');
      if (bar) bar.style.setProperty('--v', (run.results.filter((r) => r.tryNo === 1).length / Math.max(1, n)).toFixed(3));
    }
    function syncTop() {
      const item = current(run);
      const second = secondChances(run);
      const where = partOf();
      if (item && item.tryNo === 2) {
        $(root, '#run-count').textContent = str('run.secondCount', { k: second.indexOf(item) + 1, n: second.length });
        $(root, '#run-sub').textContent = `${where}${str('run.secondSub')}`;
      } else if (item) {
        $(root, '#run-count').textContent = str(plain ? 'run.count.review' : 'run.count.trail', { k: item.slot + 1, n });
        $(root, '#run-sub').textContent = `${where}${walkName}`;
      }
      const combo = $(root, '#combo');
      if (combo) {
        if (run.combo >= 2) { combo.hidden = false; combo.querySelector('b').textContent = run.combo; combo.classList.remove('bump'); void combo.offsetWidth; combo.classList.add('bump'); } else combo.hidden = true;
      }
      syncParts();
    }
    // a small light flies from the companion's light to the lamp (transform only)
    function flyMote(slot) {
      const stage = $(root, '.stage'), from = buddy.lightEl, to = lampEl(slot)?.querySelector('.lamp-glass');
      if (reduced() || !stage || !from || !to || !stage.animate) return Promise.resolve();
      const s = stage.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      const x0 = a.left + a.width / 2 - s.left, y0 = a.top + a.height / 2 - s.top, x1 = b.left + b.width / 2 - s.left, y1 = b.top + b.height / 2 - s.top;
      const m = document.createElement('i');
      m.className = `mote ${weekly ? 'is-jugnu' : ''}`;
      stage.appendChild(m);
      const lift = Math.min(70, 26 + Math.abs(x1 - x0) * 0.25);
      const anim = m.animate([
        { transform: `translate(${x0}px, ${y0}px) scale(.5)`, opacity: 0.2 },
        { transform: `translate(${(x0 + x1) / 2}px, ${Math.min(y0, y1) - lift}px) scale(1.15)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${x1}px, ${y1}px) scale(.8)`, opacity: 1 },
      ], { duration: 460, easing: 'cubic-bezier(.4,.1,.5,1)' });
      return anim.finished.then(() => m.remove(), () => m.remove());
    }

    /* ----- painting the question: a real plugin through mountPlugin ----- */
    async function paintQuestion({ instant = false } = {}) {
      const item = current(run), q = run.questions[item.slot];
      const myTurn = ++tries;
      plugin = null;
      qscroll.innerHTML = `<article class="qcard panel ${instant ? '' : 'slide-in'}">
        <div class="q-meta">${q._label ? `<span class="chip is-quiet">${esc(q._label)}</span>` : ''}${item.tryNo === 2 ? `<span class="chip is-fire">${plain ? '' : icon('lamp', 15)} ${esc(str('run.secondChance'))}</span>` : ''}</div>
        <div class="qhost" id="qhost"><app-loader size="48" label="${esc(str('run.loadingQ'))}"></app-loader></div></article>`;
      qfoot.innerHTML = `<div class="actionbar"><p class="pick-first" id="pick" hidden>${esc(str('run.pickFirst'))}</p><button class="btn is-lg is-wide" id="check" disabled>${esc(str('run.check'))}</button></div>`;
      qscroll.scrollTop = 0;
      syncLamps(); syncTop();
      try {
        const data = await loadQuestion(q);
        if (!alive || myTurn !== tries) return;
        store.rememberQuestion(q.questionKey, infoOf(data));
        await QuestionRegistry.loadPlugin(data.type);
        if (!alive || myTurn !== tries) return;
        const host = $(root, '#qhost');
        host.innerHTML = '';
        // A new seed for the second chance, so a shuffled question shows a new order.
        const seed = hashSeed(`${runId}|${item.slot}|${item.tryNo}`);
        // C2: "How sure?" on wherever the plugin's schema allows it; the stake is
        // saved on the first try only (stakeCtx gives no logCalibration on a second chance).
        const Plugin = customElements.get(resolveTagName(data.type));
        const pid = store.profileId();
        const boundary = mountPlugin(data.type, withStake(data.type, { ...data, hideHints: true }, Plugin), host, new PRNG(seed), {
          bundleId: q.bundleId,
          // P-050: a parameterised item (math-workspace) draws a fresh instance per profile + item + round,
          // so a surprise re-ask (or a second chance) is never the same numbers as the first ask.
          profileId: pid,
          questionKey: q.questionKey,
          round: `practice|${runId}|${item.slot}|${item.tryNo}`,
          // P-142: mcq-single@2 probe + whatIf run in the auto daily/weekly walk (not surprise runs)
          practice: !surprise && isAutoPlanId(plan.planId),
          ...stakeCtx({ profileId: pid, bundleId: q.bundleId, chapterId: q.chapterId ?? data.chapterId, tryNo: item.tryNo }, (p, k, f) => Calibration.record(p, k, f)),
        });
        await boundary.pluginReady;
        if (!alive || myTurn !== tries) return;
        plugin = boundary.firstElementChild;
        if (plugin && plain) plugin.panelCheck = false;
      } catch (e) {
        ErrorReporter.reportError(e, { component: 'PracticeRun', op: 'mount', ref: q.ref });
        if (!alive || myTurn !== tries) return;
        $(root, '#qhost').innerHTML = `<p class="q-fail" role="alert">${esc(str('run.qFail'))}</p>`;
        qfoot.innerHTML = `<div class="actionbar"><button class="btn is-lg is-wide" id="skip">${esc(str('run.skipIt'))} ${icon('right')}</button></div>`;
      }
    }
    const enableCheck = () => { const b = $(root, '#check'); if (b && run.phase === 'ask') b.disabled = false; };
    const onInteract = () => enableCheck();
    EventBus.on('question:interaction', onInteract);
    EventBus.on('interaction:question', onInteract);
    teardown.push(() => { EventBus.off('question:interaction', onInteract); EventBus.off('interaction:question', onInteract); });
    // a tap or a key inside the question also counts (plugins that emit nothing)
    const onAny = (e) => { if (e.composedPath().some((n) => n.id === 'qhost')) enableCheck(); };
    root.addEventListener('input', onAny, true);
    root.addEventListener('change', onAny, true);
    root.addEventListener('pointerup', onAny, true);

    /* ----- checking ----- */
    async function doCheck() {
      if (busy || run.phase !== 'ask' || !plugin || typeof plugin.evaluate !== 'function') return;
      const resp = typeof plugin.getResponse === 'function' ? plugin.getResponse() : null;
      if (isEmpty(resp)) {
        // after a refused Check, offer a way past a question that cannot be answered here
        const p = $(root, '#pick');
        if (p && !p.hidden && !$(root, '#skip')) $(root, '.actionbar').insertAdjacentHTML('beforeend', `<button class="btn is-ghost is-wide" id="skip" style="margin-top:8px">${esc(str('run.skipThis'))} ${icon('right')}</button>`);
        if (p) p.hidden = false;
        return;
      }
      busy = true;
      let res;
      try { res = await plugin.evaluate(); } catch (e) { ErrorReporter.reportError(e, { component: 'PracticeRun', op: 'evaluate' }); res = { isCorrect: false, score: 0 }; }
      if (!alive) return;
      // core verdictOf(): right / wrong / no verdict. No verdict (a grader that did not run, e.g.
      // semantic-descriptive's model failed to load: plugin.gradingPending) records nothing; the
      // question moves on and comes back another day. Partial credit counts as right only at full marks.
      const verdict = verdictOf(res, { pending: plugin.gradingPending === true });
      if (!verdict) {
        busy = false;
        return skipCurrent();
      }
      const row = check(run, { correct: verdict.correct });
      const second = row.tryNo === 2;
      try {
        await store.recordCheck({ runId, planId: plan.planId, slot: row.slot, tryNo: row.tryNo, item: row.question, correct: row.correct, score: verdict.score });
        await saveProgress();
      } catch (e) { ErrorReporter.reportError(e, { component: 'PracticeRun', op: 'recordCheck' }); }
      if (!alive) return;
      // P-142: a probe holds the verdict (mcq-single@2 verdictPending). The first pick is
      // already scored and saved above; the trail's feedback waits for the retry's verdict.
      if (plugin?.verdictPending === true) {
        qfoot.innerHTML = '';
        requestAnimationFrame(() => qscroll.scrollTo({ top: qscroll.scrollHeight, behavior: reduced() ? 'auto' : 'smooth' }));
        await untilVerdict(plugin);
        if (!alive) return;
      }
      $(root, '.qcard')?.classList.add('is-told');

      const local = row.slot - run.slotBase;
      const lamp = lampEl(local);
      lamp?.classList.remove('is-now');
      let kindOf, line = '', xp = 0;
      // A wrong answer the item's author foresaw (numeric-value wrongValues: res.mistake):
      // the plugin shows the authored note under the answer; the companion points to it.
      const nudge = !row.correct && !second && res?.mistake === true && Array.isArray(L.nudge) && L.nudge.length > 0;
      if (row.correct) {
        kindOf = second ? 'fixed' : 'right'; xp = !wasPaid && !plain ? (second ? 1 : 2) : 0;
        line = second ? nextLine('secondRight') : run.combo === 5 ? L.combo5 : run.combo === 3 ? L.combo3 : nextLine('right');
        buddy.setPose('light');
        if (!plain) { await wait(240); await flyMote(local); }
        if (lamp) { lamp.dataset.state = run.lamp[local]; lamp.classList.add('just-lit'); }
        if (xp) floatXp(local, xp);
        speak(line);
        if (run.combo === 3 || run.combo === 5 || second) buddy.act('cheer', { then: 'idle', hold: 500 }); else buddy.act('hop', { then: 'idle', hold: 700 });
      } else {
        kindOf = second ? 'later' : 'wrong';
        line = second ? L.secondWrong[0] : nudge ? nextLine('nudge') : nextLine('wrong');
        if (lamp) lamp.dataset.state = run.lamp[local];
        speak(line);
        buddy.act('lean');
        // the plugin shows why under the question: bring it into view
        requestAnimationFrame(() => qscroll.scrollTo({ top: qscroll.scrollHeight, behavior: reduced() ? 'auto' : 'smooth' }));
      }
      syncTop(); syncLamps();
      announce(row.correct ? str('run.saidRight', { line: plain ? '' : line }) : str('run.saidWrong'));

      const head = str(plain
        ? { right: 'fb.right', fixed: 'fb.fixedPlain', wrong: 'fb.wrong', later: 'fb.wrong' }[kindOf]
        : { right: 'fb.right', fixed: 'fb.fixed', wrong: 'fb.wrong', later: 'fb.later' }[kindOf]);
      const noteKey = plain
        ? { right: '', fixed: '', wrong: weekly ? 'fb.wrongPlain.part' : 'fb.wrongPlain.review', later: 'fb.laterPlain' }[kindOf]
        : nudge ? (weekly ? 'fb.nudgeNote.part' : 'fb.nudgeNote.walk')
        : { right: '', fixed: 'fb.fixedNote', wrong: weekly ? 'fb.wrongNote.part' : 'fb.wrongNote.walk', later: 'fb.laterNote' }[kindOf];
      const note = noteKey ? str(noteKey) : '';
      qfoot.innerHTML = `<div class="fb up" data-kind="${kindOf}" role="status">
        <div class="fb-h"><span class="fb-ico">${row.correct ? icon('check', 22) : plain ? icon('dot', 16) : lampMarkup({ state: 'wait' })}</span><b>${esc(head)}</b>${xp ? `<span class="chip is-combo xpchip">${esc(str('common.plusXp', { n: xp }))}</span>` : ''}</div>
        ${note ? `<p class="fb-n">${esc(note)}</p>` : ''}
        <button class="btn is-lg is-wide ${row.correct ? 'is-ok' : ''}" id="next">${esc(str(row.correct ? 'common.continue' : 'run.gotIt'))} ${icon('right')}</button>
      </div>`;
      $(root, '#next').focus({ preventScroll: true });
      busy = false;
    }

    /** Resolves when `p` shows its final verdict, or the walk is left. */
    function untilVerdict(p) {
      return new Promise((resolve) => {
        const done = () => { EventBus.off('question:verdict-final', on); resolve(); };
        const on = () => { if (!alive || plugin !== p || p.verdictPending !== true) done(); };
        EventBus.on('question:verdict-final', on);
        teardown.push(done);
      });
    }

    function floatXp(slot, xp) {
      const host = $(root, `.slot[data-i="${slot}"]`);
      if (!host) return;
      const el = document.createElement('span');
      el.className = 'xpfloat'; el.textContent = str('common.plusXp', { n: xp });
      host.appendChild(el);
      setTimeout(() => el.remove(), 1300);
    }

    /* ----- moving on ----- */
    async function doNext() {
      if (busy) return;
      busy = true;
      const phase = advance(run);
      if (phase === 'done') { busy = false; return finishPart(); }
      if (phase === 'second-intro') {
        const w = waitingCount(run);
        qscroll.innerHTML = `<article class="qcard panel second-card slide-in">
          ${plain ? '' : `<div class="second-lamps" style="--lamp-w:34px">${run.lamp.map((s) => lampMarkup({ state: s })).join('')}</div>`}
          <p class="kicker">${esc(str('run.secondChance'))}</p>
          <h2 class="stem">${esc(sn(plain ? 'second.questionsH' : 'second.lampsH', w))}</h2>
          <p class="second-p">${esc(sn('second.p', w))}</p>
        </article>`;
        qfoot.innerHTML = `<div class="actionbar"><button class="btn is-lg is-wide" id="go2">${esc(str('run.tryAgain'))} ${icon('right')}</button></div>`;
        $(root, '#run-count').textContent = str('run.secondChance');
        $(root, '#run-sub').textContent = `${partOf()}${sn(plain ? 'second.subQuestions' : 'second.subLamps', w)}`;
        const combo = $(root, '#combo'); if (combo) combo.hidden = true;
        syncLamps();
        buddy.setPose('think'); speak(L.secondIntro(w));
        $(root, '#go2').focus({ preventScroll: true });
        busy = false;
        return;
      }
      buddy.setPose('idle');
      buddy.act('nod');
      busy = false;
      await paintQuestion();
    }

    /* ----- the end of a part: rest (weekly) or the end of the walk ----- */
    /** The run so far, as a record (core records.js recordRunProgress): written after each check,
     *  so a walk that is left half way still leaves an honest, unfinished record. */
    async function saveProgress() {
      const parts = [...done, summary(run)];
      const answered = parts.reduce((a, x) => a + x.lamp.filter((l) => l !== 'off').length, 0);
      const sum = (k) => parts.reduce((a, x) => a + x[k], 0);
      await store.recordRunProgress({ runId, planId: plan.planId, kind: runKind, total: items.length, answered, firstTryRight: sum('firstTryRight'), secondRight: sum('secondRight'), startedAt, title, items });
    }

    async function finishPart() {
      done.push({ ...summary(run) });
      if (part + 1 < partsN) return showRest();
      const all = done.reduce((a, x) => ({ total: a.total + x.total, firstTryRight: a.firstTryRight + x.firstTryRight, secondRight: a.secondRight + x.secondRight }), { total: 0, firstTryRight: 0, secondRight: 0 });
      qfoot.innerHTML = '';
      qscroll.innerHTML = `<div class="run-loading"><app-loader size="64" label="${esc(str('run.saving'))}"></app-loader></div>`;
      try {
        await store.recordRunComplete({ runId, planId: plan.planId, kind: runKind, ...all, startedAt, title });
      } catch (e) { ErrorReporter.reportError(e, { component: 'PracticeRun', op: 'recordRunComplete' }); }
      if (!alive) return;
      const after = surprise ? '?kind=surprise' : '';
      go(plain ? `#/practice/review-end${after}` : weekly ? '#/practice/fogend' : `#/practice/end${after}`);
    }

    function showRest() {
      const left = partsN - (part + 1);
      const rest = $(root, '#rest');
      // all parts' lamps share one row of about 280px: smaller lamps for a long walk
      const lampW = Math.max(9, Math.min(20, Math.floor(250 / Math.max(1, items.length))));
      const groups = Array.from({ length: partsN }, (_, k) => {
        const lamps = k < done.length ? done[k].lamp : Array.from({ length: ranges[k][1] - ranges[k][0] }, () => 'off');
        return `<div class="rest-part ${k < done.length ? 'is-done' : ''}"><span class="kicker">${esc(str('common.partK', { k: k + 1 }))}</span><div class="rest-lamps" style="--lamp-w:${lampW}px">${lamps.map((s) => lampMarkup({ state: s })).join('')}</div></div>`;
      }).join('');
      const s = done[done.length - 1];
      const shining = s.lamp.filter((x) => x !== 'wait').length;
      rest.innerHTML = `
        ${landscapeMarkup({ sunX: 620 })}
        ${fogMarkup(left + 1)}
        <div class="rest-in">
          <div class="rest-head"><p class="kicker on-sky">${esc(str('rest.kicker'))}</p><h1 class="on-sky">${esc(str('rest.done', { k: part + 1 }))}</h1></div>
          <div class="rest-jugnu" id="rest-jugnu"></div>
          <div class="rest-card panel">
            <p class="rest-say"><b>${esc(str('rest.jugnu'))}</b> ${esc(L.rest(part + 1))}</p>
            <p class="rest-breathe">${icon('dot', 14)} ${esc(L.breathe)}</p>
            <div class="rest-parts">${groups}</div>
            <p class="rest-meta">${esc(str('rest.meta', { lamps: sn('n.lamp', shining), n: s.total }))}</p>
            <button class="btn is-gold is-lg is-wide" id="go-part">${esc(str('rest.start', { k: part + 2 }))} ${icon('right')}</button>
          </div>
        </div>`;
      $(root, '#layout').hidden = true;
      $(root, '.run-top').classList.add('is-resting');
      $(root, '#run-count').textContent = str('rest.top');
      $(root, '#run-sub').textContent = str('rest.sub', { parts: sn('n.part', part + 1), n: partsN });
      const combo = $(root, '#combo'); if (combo) combo.hidden = true;
      rest.hidden = false;
      const banks = $(rest, '.fogbanks');
      if (reduced()) banks.dataset.left = left; else requestAnimationFrame(() => requestAnimationFrame(() => { banks.dataset.left = left; }));
      const j = mountJugnu($(rest, '#rest-jugnu'), { pose: 'comfort', title: str('rest.jugnuTitle') });
      j.el?.classList.add('is-breathing');
      $$(root, '.partpips i').forEach((p) => { const k = +p.dataset.k; p.dataset.s = k <= part ? 'done' : 'ahead'; });
      announce(`${str('rest.done', { k: part + 1 })}. ${L.rest(part + 1)}`);
      $(rest, '#go-part').focus({ preventScroll: true });
    }

    function startPart(k) {
      part = k;
      run = machine(k);
      n = run.questions.length;
      $(root, '#rest').hidden = true;
      $(root, '#layout').hidden = false;
      $(root, '.run-top').classList.remove('is-resting');
      setFog(partsN - k);
      paintLampRow();
      paintQuestion();
      buddy.setPose('wave');
      speak(L.partStart(k));
      setTimeout(() => alive && buddy.pose === 'wave' && buddy.setPose('idle'), 1600);
    }

    /** Move past the current question without a verdict: no row is written, the lamp waits. */
    function skipCurrent() {
      const item = current(run);
      if (!item || busy) return undefined;
      run.lamp[item.slot] = 'wait';
      run.combo = 0;
      run.phase = 'told';
      return doNext();
    }

    /* ----- events ----- */
    const onClick = (e) => {
      if (e.target.closest('#check')) return doCheck();
      if (e.target.closest('#next') || e.target.closest('#go2')) return doNext();
      if (e.target.closest('#skip')) return skipCurrent();
      if (e.target.closest('#go-part')) return startPart(part + 1);
      return undefined;
    };
    const resting = () => weekly && !$(root, '#rest').hidden;
    const onKey = (e) => {
      if (e.key !== 'Enter' || e.defaultPrevented) return;
      // Enter inside a question's own field belongs to the question
      const path = e.composedPath();
      if (path.some((el) => el.id === 'qhost')) return;
      if (path.some((el) => el.matches?.('a, .iconbtn, button'))) return;
      e.preventDefault();
      if (resting()) startPart(part + 1);
      else if (run.phase === 'ask') doCheck(); else doNext();
    };
    root.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    teardown.push(() => { document.removeEventListener('keydown', onKey); root.removeEventListener('click', onClick); root.removeEventListener('input', onAny, true); root.removeEventListener('change', onAny, true); root.removeEventListener('pointerup', onAny, true); });

    // chapter labels on the question card
    store.chapterLabels(items).then((m) => { items.forEach((it) => { it._label = m.get(it.chapterId) || ''; }); const meta = $(root, '.q-meta'); if (meta && !meta.firstElementChild?.classList.contains('is-quiet')) { const lab = run.questions[current(run)?.slot]?._label; if (lab) meta.insertAdjacentHTML('afterbegin', `<span class="chip is-quiet">${esc(lab)}</span>`); } }).catch(() => {});

    setFog(partsN - part);
    paintLampRow();
    // Every question already answered (the walk was left on its last
    // feedback): finish it now; it counts once, as any finished walk.
    if (run.phase === 'done') { syncParts(); finishPart(); return; }
    paintQuestion({ instant: true });
    syncParts();
    if (resume) { speak(str('card.resumeNote')); announce(str('card.resumeNote')); } else speak(typeof L.start === 'function' ? L.start(n) : L.start);
    buddy.setPose('wave');
    setTimeout(() => alive && buddy.pose === 'wave' && buddy.setPose('idle'), 1600);
  }

  return cleanup;
}
