import '../components/LookSlots.js';
import { LitElement, html, css } from 'lit';
import { LookMixin } from '../../core/mixins/LookMixin.js';
import { ProgressStore } from '../../core/ProgressStore.js';
import { AuthService } from '../../core/AuthService.js';
import { CourseSourceManager } from '../../core/CourseSourceManager.js';
import { savePendingAdd, readPendingAdd, clearPendingAdd } from '../../core/shareLinks.js';
import { decode, ID_RE } from '../../core/assignment/format.js';
import { cleanWire, CAPS } from '../../core/assignment/clean.js';
import { toPracticeTestRow, triesOf } from '../../core/assignment/run.js';
import { btn3dStyles } from '../sharedStyles.js';
import { iconArrowRight } from '../icons/uiIcons.js';

// The button names where the course really comes from (u), not the title the link claims (t).
function hostOf(u) {
  try { return new URL(String(u)).host || 'the link'; } catch { return 'the link'; }
}

// 8 characters of the link-id alphabet (format.js ID_RE), from the link id and its
// built questions: the same forged link maps to the same local copy every time.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-11-28" -> "28 Nov" (this year) or "28 Nov 2025". */
function givenOn(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return String(iso || '');
  const day = `${Number(m[3])} ${MONTHS[Number(m[2]) - 1] || m[2]}`;
  return Number(m[1]) === new Date().getFullYear() ? day : `${day} ${m[1]}`;
}

/* Set when the student leaves for #/add to fetch a missing course; back on
   the same link, the intro is skipped and the name form opens (one intro). */
const RESUME_KEY = 'coauthor:asg-resume';
const RESUME_MAX_AGE_MS = 60 * 60 * 1000;
function takeResume(hash) {
  try {
    const r = JSON.parse(sessionStorage.getItem(RESUME_KEY) || 'null');
    if (!r || r.hash !== hash) return false;
    sessionStorage.removeItem(RESUME_KEY);
    return Date.now() - r.at < RESUME_MAX_AGE_MS;
  } catch { return false; }
}

const ID_ABC = '0123456789abcdefghjkmnpqrstvwxyz';
function altId(id, questions) {
  const text = String(id) + JSON.stringify(questions);
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  let out = '';
  for (let i = 0; i < 8; i++) out += ID_ABC[((i < 4 ? a >>> (i * 8) : b >>> ((i - 4) * 8)) & 31)];
  return out === id ? out.slice(1) + (out[0] === '0' ? '1' : '0') : out;
}

/**
 * <assignment-view> - a teacher's homework link (P-141 WP2, spec 6).
 * #/a?z=<payload>: decoded here, with no network; shows the title, "From
 * <by>", the question count and Start.
 *  - No profile yet: the hash is kept (savePendingAdd) and onboarding runs
 *    first; back here, it carries on past Start.
 *  - A bank course is missing: "Add it first" opens #/add?src=<u> (that view
 *    comes back here with "Back to the homework"); offline it says so.
 *  - Name + roll (prefilled from meta assignment_who_<profileId>) saves the
 *    practiceTests row asg-<id> (same id every time, so a reopen resumes) and
 *    replaces the URL with #/test/practice:asg-<id>.
 *  - Reopened after a finished try: the slip again, plus "Try again".
 * #/a?id=<id>[&again=1] reopens the saved row (again=1: straight to a new try).
 * A site route (AppShell SITE_ROUTES): it draws its own top bar.
 */
export class AssignmentView extends LookMixin(LitElement) {
  static properties = {
    z: { type: String },
    asgId: { type: String },
    again: { type: String },
    onboarded: { type: Boolean },
    _state: { state: true },
    _error: { state: true },
    _wire: { state: true },
    _row: { state: true },
    _missing: { state: true },
    _name: { state: true },
    _roll: { state: true },
    _formError: { state: true },
    _busy: { state: true },
    _dropped: { state: true },
    _inProgress: { state: true },
  };

  static styles = [btn3dStyles, css`
    :host { display: block; min-height: 100vh; background: var(--bg-base); color: var(--text-main); font-family: var(--font-family); }
    *, *::before, *::after { box-sizing: border-box; }
    .bar { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); max-width: 620px; margin: 0 auto; padding: var(--space-4) var(--space-4) 0; }
    .bar a { color: inherit; text-decoration: none; display: inline-flex; align-items: center; min-height: 44px; }
    .bar .skip { font-size: 0.875rem; font-weight: var(--fw-strong); color: var(--text-muted); }
    main { max-width: 620px; margin: 0 auto; padding: var(--space-4) var(--space-4) var(--space-7); display: grid; gap: var(--space-4); }
    .panel {
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-xl);
      box-shadow: var(--press-2) var(--lip-color), var(--shadow-lg); padding: var(--space-5);
      display: flex; flex-direction: column; gap: var(--space-4);
      animation: rise var(--motion-slow) var(--ease-spring) both;
    }
    @keyframes rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
    .kicker { margin: 0; font: var(--fw-heavy) 0.875rem/1.3 var(--font-ui); letter-spacing: var(--kicker-tracking, 0.12em); text-transform: uppercase; color: var(--primary-text); }
    h1 { margin: 0; font-family: var(--font-heading); font-size: var(--fs-h2); line-height: var(--lh-tight); overflow-wrap: anywhere; }
    .from { margin: 0; color: var(--text-muted); font-weight: var(--fw-strong); font-size: 1rem; overflow-wrap: anywhere; }
    .desc { margin: 0; line-height: var(--lh-body); font-size: 1rem; }
    .facts { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: 0; padding: 0; list-style: none; }
    .facts li { font-size: 0.875rem; font-weight: var(--fw-strong); padding: 4px 12px; border-radius: var(--radius-pill); background: var(--bg-panel); border: 1px solid var(--border-color); }
    .note { margin: 0; padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--info-bg); color: var(--info-text, var(--text-main)); font-size: 0.875rem; line-height: var(--lh-body); }
    .note ul { margin: var(--space-1) 0 0; padding-left: 1.2em; }
    .row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); }
    .row .btn-3d { display: inline-flex; align-items: center; justify-content: center; gap: var(--space-2); min-height: 48px; text-decoration: none; }
    .row .grow { flex: 1 1 200px; }
    form { display: grid; gap: var(--space-4); }
    label { display: grid; gap: var(--space-1); font: var(--fw-strong) 1rem/1.3 var(--font-ui); }
    label small { font: 0.875rem/1.3 var(--font-family); color: var(--text-muted); font-weight: normal; }
    input {
      font: 1.0625rem/1.3 var(--font-family); color: var(--text-main); background: var(--bg-base);
      border: var(--rule-w-fixed, 2px) solid var(--border-color); border-radius: var(--radius-md);
      padding: 10px 14px; min-height: 48px; width: 100%;
    }
    input:focus-visible { outline: 3px solid var(--focus-ring, var(--primary-color)); outline-offset: 2px; }
    .err { margin: 0; color: var(--danger-text, var(--text-main)); font-weight: var(--fw-strong); font-size: 0.875rem; }
    .loading { display: flex; justify-content: center; padding: var(--space-7) 0; }
    .sub { margin: 0; font-size: 0.875rem; color: var(--text-muted); line-height: var(--lh-body); }
    @media (max-width: 480px) { .panel { padding: var(--space-4); } .row .btn-3d { flex: 1 1 100%; } }
    @media (prefers-reduced-motion: reduce) { .panel { animation: none; } }

    :host([data-look="plain"]) .panel { border-width: 1px; border-radius: 12px; box-shadow: var(--shadow-lg); animation-timing-function: ease-out; }
    :host([data-look="plain"]) h1 { font-weight: 600; letter-spacing: -0.01em; }
    :host([data-look="plain"]) input { border-width: 1px; border-radius: 6px; }
    :host([data-look="plain"]) .facts li { border-radius: 4px; }
    :host([data-look="comic"]) .panel { border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: var(--comic-offset) 0 var(--comic-shadow); background: var(--comic-paper); }
  `];

  constructor() {
    super();
    this.z = '';
    this.asgId = '';
    this.again = '';
    this.onboarded = false;
    this._state = 'loading';
    this._error = '';
    this._wire = null;
    this._row = null;
    this._missing = [];
    this._name = '';
    this._roll = '';
    this._formError = '';
    this._busy = false;
    this._dropped = [];
    this._inProgress = false;
  }

  updated(changed) {
    if (changed.has('z') || changed.has('asgId') || changed.has('again') || changed.has('onboarded')) this._load();
  }

  _fail(msg) { this._error = msg; this._state = 'error'; }

  async _profileId() {
    if (!this.onboarded) return null;
    const user = await AuthService.getCurrentUser().catch(() => null);
    return user?.profileId || user?.id || null;
  }

  async _load() {
    const seq = (this._seq = (this._seq || 0) + 1);
    const stale = () => seq !== this._seq;
    this._state = 'loading';
    const pid = await this._profileId();
    if (stale()) return;
    this._pid = pid;
    if (!this.z) {
      // #/a?id=<id>: the saved row on this phone.
      const id = String(this.asgId || '');
      if (!ID_RE.test(id) || !pid) { this._fail('Open the homework link your teacher sent again.'); return; }
      const row = await ProgressStore.get('practiceTests', [pid, `asg-${id}`]).catch(() => null);
      if (stale()) return;
      if (!row) { this._fail('This homework is not on this phone. Open the link your teacher sent.'); return; }
      if (this.again === '1') { window.location.replace(`#/test/practice:asg-${id}`); return; }
      this._row = row;
      await this._showSaved(row, stale);
      return;
    }
    const dec = await decode(this.z);
    if (stale()) return;
    if (!dec.ok) { this._fail(dec.error); return; }
    const clean = cleanWire(dec.wire);
    if (!clean.ok) { this._fail(clean.errors[clean.errors.length - 1]); return; }
    this._wire = clean.wire;
    this._dropped = clean.errors;
    this._row = null;
    if (pid) {
      this._row = await ProgressStore.get('practiceTests', [pid, `asg-${clean.wire.id}`]).catch(() => null);
      if (stale()) return;
    }
    // Back from onboarding with this same link: carry on past Start.
    const pending = readPendingAdd();
    if (pending && this.onboarded && pending.hash === window.location.hash) {
      clearPendingAdd();
      await this._start();
      return;
    }
    // Back from adding a missing course: straight on to the name form.
    if (this.onboarded && takeResume(window.location.hash)) {
      await this._start();
      return;
    }
    if (this._row && await this._showSaved(this._row, stale)) return;
    if (!stale()) this._state = 'intro';
  }

  /** A saved row: in progress -> intro with Continue; a finished try -> the slip. True when shown. */
  async _showSaved(row, stale) {
    const active = await ProgressStore.get('meta', `active_${this._pid}_practice:${row.practiceTestId}`).catch(() => null);
    if (stale()) return true;
    this._inProgress = !!active?.value;
    if (!this._inProgress && triesOf(row).length) {
      await import('../components/AssignmentSlipCard.js');
      if (!stale()) this._state = 'slip';
      return true;
    }
    if (!this._wire) { this._state = 'intro'; return true; }
    return false;
  }

  _title() {
    return this._wire?.ti || this._row?.title?.en || 'Homework';
  }

  _coursesNeeded(wire) {
    const used = new Set();
    for (const q of wire.q) if (Array.isArray(q.r)) used.add(q.r[0]);
    return [...used].map((i) => wire.c[i]).filter((c) => c && c.b);
  }

  async _start() {
    if (this._busy) return;
    if (!this.onboarded) {
      savePendingAdd({ hash: window.location.hash });
      window.location.hash = '#/start';
      return;
    }
    if (this._inProgress || (this._row && !this._wire)) { this._go(); return; }
    const wire = this._wire;
    if (!wire) return;
    const needed = this._coursesNeeded(wire);
    if (needed.length) {
      const sources = await CourseSourceManager.listSources().catch(() => []);
      const have = new Set(sources.map((r) => r.bundleId));
      this._missing = needed.filter((c) => !have.has(c.b));
      if (this._missing.length) { this._state = 'course'; return; }
    }
    const who = (await ProgressStore.get('meta', `assignment_who_${this._pid}`).catch(() => null))?.value || this._row?.criteria?.who || null;
    let name = who?.name || '';
    if (!name) {
      const user = await AuthService.getCurrentUser().catch(() => null);
      name = user?.name || '';
    }
    this._name = String(name).slice(0, CAPS.name);
    this._roll = String(who?.roll || '').slice(0, CAPS.roll);
    this._formError = '';
    this._state = 'name';
  }

  _addCourse(c) {
    savePendingAdd({ hash: window.location.hash });
    try { sessionStorage.setItem(RESUME_KEY, JSON.stringify({ hash: window.location.hash, at: Date.now() })); } catch { /* storage off: the intro shows again */ }
    window.location.hash = `#/add?src=${encodeURIComponent(c.u)}`;
  }

  async _save(e) {
    e.preventDefault();
    if (this._busy) return;
    const name = this._name.trim();
    if (!name) { this._formError = 'Please type your name.'; return; }
    this._busy = true;
    this._formError = '';
    try {
      const now = Date.now();
      const res = await toPracticeTestRow(this._wire, { name, roll: this._roll }, { profileId: this._pid, now });
      if (!res.ok) {
        this._formError = res.errors.map((x) => `Question ${x.n}: ${x.msg}`).join(' ');
        return;
      }
      let row = { ...res.row };
      let prev = await ProgressStore.get('practiceTests', [this._pid, row.practiceTestId]).catch(() => null);
      // A second link with the same id but other questions never replaces the saved homework
      // (or keeps its tries): it is saved under its own local id, and the student is told.
      const clash = !!prev && JSON.stringify(prev.questions || []) !== JSON.stringify(row.questions);
      if (clash) {
        const alt = altId(this._wire.id, row.questions);
        row = { ...row, practiceTestId: `asg-${alt}`, criteria: { ...row.criteria, id: alt } };
        prev = await ProgressStore.get('practiceTests', [this._pid, row.practiceTestId]).catch(() => null);
      }
      if (prev?.slips) row.slips = prev.slips;
      if (prev?.createdAt) row.createdAt = prev.createdAt;
      await ProgressStore.put('practiceTests', row);
      await ProgressStore.put('meta', { key: `assignment_who_${this._pid}`, value: row.criteria.who });
      this._row = row;
      if (clash) this._state = 'clash';
      else this._go();
    } catch (err) {
      console.error('[assignment-view] could not save:', err);
      this._formError = 'The homework could not be saved on this phone. Please try again.';
    } finally {
      this._busy = false;
    }
  }

  _go() {
    const id = this._row?.practiceTestId || `asg-${this._wire?.id}`;
    window.location.replace(`#/test/practice:${id}`);
  }

  _tryAgain() {
    const id = this._row?.criteria?.id || String(this._row?.practiceTestId || '').replace(/^asg-/, '');
    window.location.replace(`#/test/practice:asg-${id}`);
  }

  _renderIntro() {
    const w = this._wire;
    const n = w ? w.q.length : (this._row?.questions || []).length;
    const by = w?.by || this._row?.criteria?.by || '';
    const part = w?.part;
    return html`<article class="panel">
      <p class="kicker">Homework</p>
      <h1>${this._title()}</h1>
      ${by ? html`<p class="from">From ${by}</p><p class="sub">Name as written in the link</p>` : ''}
      <ul class="facts">
        <li>${n} ${n === 1 ? 'question' : 'questions'}</li>
        ${part ? html`<li>Part ${part.n} of ${part.of}</li>` : ''}
        ${w?.d ? html`<li>Given on ${givenOn(w.d)}</li>` : ''}
      </ul>
      ${this._dropped.length ? html`<div class="note">Some of this homework could not be used:<ul>${this._dropped.map((m) => html`<li>${m}</li>`)}</ul></div>` : ''}
      <p class="desc">Answer the questions on this phone. At the end you see your marks and send a result slip to your teacher.</p>
      <div class="row">
        <button class="btn-3d btn-primary btn-lg grow" ?disabled=${this._busy} @click=${() => this._start()}>${this._inProgress ? 'Continue' : 'Start'}${iconArrowRight}</button>
      </div>
      ${this.onboarded ? '' : html`<p class="sub">First you make a profile for this phone (just a name). Then the homework opens.</p>`}
    </article>`;
  }

  _renderCourse() {
    const offline = !navigator.onLine;
    return html`<article class="panel">
      <p class="kicker">Homework</p>
      <h1>${this._title()}</h1>
      ${this._missing.map((c) => html`
        <p class="desc">${offline
          ? `Connect to the internet once to add ${c.t || 'the course this homework uses'}.`
          : `This homework uses questions from ${c.t || 'a course'}. Add it first.`}</p>
        ${offline ? '' : html`<div class="row"><button class="btn-3d btn-primary btn-lg grow" @click=${() => this._addCourse(c)}>Add the course from ${hostOf(c.u)}${iconArrowRight}</button></div>`}`)}
      ${offline ? html`<div class="row"><button class="btn-3d btn-secondary grow" @click=${() => this._start()}>Try again</button></div>` : ''}
    </article>`;
  }

  _renderName() {
    return html`<article class="panel">
      <p class="kicker">Homework</p>
      <h1>${this._title()}</h1>
      <form @submit=${(e) => this._save(e)} novalidate>
        <label>Your name, as your teacher knows you
          <input name="name" autocomplete="name" maxlength=${CAPS.name} required .value=${this._name}
            @input=${(e) => { this._name = e.target.value; }}>
        </label>
        <label>Roll number <small>(optional)</small>
          <input name="roll" inputmode="text" maxlength=${CAPS.roll} .value=${this._roll}
            @input=${(e) => { this._roll = e.target.value; }}>
        </label>
        ${this._formError ? html`<p class="err" role="alert">${this._formError}</p>` : ''}
        <div class="row">
          <button type="submit" class="btn-3d btn-primary btn-lg grow" ?disabled=${this._busy}>${this._busy ? 'Opening...' : 'Start the questions'}${iconArrowRight}</button>
        </div>
        <p class="sub">Your name goes on the result slip. Nothing is sent until you tap Send.</p>
      </form>
    </article>`;
  }

  _renderClash() {
    return html`<article class="panel" role="alert">
      <p class="kicker">Homework</p>
      <h1>${this._title()}</h1>
      <p class="desc">This phone already has a homework with the number ${this._wire?.id || ''}, with different questions. This link is kept as a separate homework, number ${this._row?.criteria?.id || ''}. If your teacher did not send it, ask them before you answer.</p>
      <div class="row"><button class="btn-3d btn-primary btn-lg grow" @click=${() => this._go()}>Start the questions${iconArrowRight}</button></div>
    </article>`;
  }

  _renderSlip() {
    const row = this._row;
    const id = row.practiceTestId;
    return html`
      <article class="panel">
        <p class="kicker">Homework done</p>
        <h1>${this._title()}</h1>
        <p class="desc">Here is your result slip again. Send it to your teacher, or try the homework again.</p>
        <div class="row"><a class="btn-3d btn-secondary grow" href=${`#/test/practice:${id}?review=1`}>See my answers</a></div>
      </article>
      <assignment-slip-card .tries=${triesOf(row)} .seed=${row.criteria?.seed} @try-again=${() => this._tryAgain()}></assignment-slip-card>`;
  }

  _renderError() {
    return html`<article class="panel" role="alert">
      <p class="kicker">Homework</p>
      <h1>This homework did not open</h1>
      <p class="desc">${this._error}</p>
      <div class="row"><a class="btn-3d btn-secondary grow" href=${this.onboarded ? '#/' : '#/welcome'}>${this.onboarded ? 'Go home' : 'About CoAuthor'}</a></div>
    </article>`;
  }

  render() {
    let body;
    if (this._state === 'loading') body = html`<div class="loading"><app-loader label="Opening the homework..."></app-loader></div>`;
    else if (this._state === 'error') body = this._renderError();
    else if (this._state === 'course') body = this._renderCourse();
    else if (this._state === 'name') body = this._renderName();
    else if (this._state === 'slip') body = this._renderSlip();
    else if (this._state === 'clash') body = this._renderClash();
    else body = this._renderIntro();
    return html`
      <header class="bar">
        <a href=${this.onboarded ? '#/' : '#/welcome'} aria-label="CoAuthor home"><app-logo></app-logo></a>
        <a class="skip" href=${this.onboarded ? '#/' : '#/welcome'}>Not now</a>
      </header>
      <main>${body}</main>`;
  }
}

if (!customElements.get('assignment-view')) customElements.define('assignment-view', AssignmentView);
