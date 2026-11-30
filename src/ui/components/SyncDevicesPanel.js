import { LitElement, html, css, svg } from 'lit';
import { ProgressStore } from '../../core/ProgressStore.js';
import { EventBus } from '../../core/EventBus.js';
import { SyncManager } from '../../core/SyncManager.js';
import { SyncFileService } from '../../core/sync/SyncFileService.js';
import { appUrl } from '../../core/basePath.js';
import { showConfirm } from './dialogs.js';
import { btn3dStyles } from '../sharedStyles.js';
import { STAGGER_MS } from '../../config/syncRelays.js';
import { codeChars, formatCodeInput, CODE_LENGTH } from '../../core/sync/syncKeys.js';
import { formatRecovery } from '../../core/parentLock.js';
import { iconShare, iconCheck, iconClose, iconTrash, iconBookClosed } from '../icons/uiIcons.js';
import { TEACHER_STORES } from '../../core/migrations/015-teacher-assignments.js';

/**
 * <sync-devices-panel>: "Sync with another device" (Q-104 step 3), next to
 * the sync-file cards in Parent area > Settings > Backup and restore.
 *
 * Only shows state and passes taps on; the transport, pairing, merging and
 * deferral are in core/sync/PeerSync.js (invariant 8), loaded on first use
 * through SyncManager.peer(). States (state.phase):
 *   off       not paired: "Show a code" / "I have a code"
 *   pairing   this device shows a code + QR, waiting for the other device
 *   joining   this device typed a code, looking for the one showing it
 *   waiting   paired, looking for the other devices (progress)
 *   connected / merged   N devices, what changed
 *   choose    "which child is which" for a device seen the first time; on a
 *             parent's console (state.console) instead Follow / Not mine per
 *             child: each child is added as itself, never mapped onto another
 * Paired views also show the courses that came from the other devices
 * (D61: added by themselves, "Added from ...") and the ones still waiting
 * (an address this device cannot open, e.g. localhost on the other one).
 *   failed    nobody found (still listening): tips, code again or a sync file
 *   join-failed  the typed code found nobody: check it, try again or a file
 *   idle      paired, not running
 * Every string reaches the page through Lit bindings, never innerHTML.
 * demoState (property) replaces the live state, for screenshots only.
 */
const NAMES = [
  ['lessonProgress', 'lesson', 'lessons'], ['questionAttempts', 'answer', 'answers'], ['calibrationEvents', 'thinking note', 'thinking notes'],
  ['testAttempts', 'test or practice walk', 'tests and practice walks'], ['xpEvents', 'XP award', 'XP awards'],
  ['courseNotes', 'saved note', 'saved notes'], ['enrollments', 'course choice', 'course choices'],
  ['practiceTests', 'practice test change', 'practice test changes'],
  ['parentSettings', 'settings change', 'settings changes'],
  ['deletedAttempts', 'attempt replaced by a retake', 'attempts replaced by a retake'],
  ['answerSummaries', 'summary of older answers', 'summaries of older answers'], ['answerDays', 'day of older answers', 'days of older answers'],
  ['answersBefore', 'older-answers cutoff', 'older-answers cutoffs'],
  ['profiles', 'new child', 'new children'],
];
const QUIET = 4;
let qrModule = null;
const loadQr = () => (qrModule ||= import(appUrl('vendor/qrcode.js')).catch((e) => { qrModule = null; throw e; }));

export function countsText(counts = {}) {
  return NAMES.filter(([k]) => counts[k]).map(([k, one, many]) => `${counts[k]} ${counts[k] === 1 ? one : many}`).join(', ');
}

export class SyncDevicesPanel extends LitElement {
  static properties = {
    demoState: { attribute: false },
    _s: { state: true },
    _entering: { state: true },
    _code: { state: true },
    _err: { state: true },
    _busy: { state: true },
    _qr: { state: true },
    _scanning: { state: true },
    _choice: { state: true },
    _tick: { state: true },
    _dropped: { state: true },
    _filePending: { state: true },
  };

  static styles = [btn3dStyles, css`
    :host { display: block; color: var(--text-main); font-family: var(--font-family); }
    .card {
      display: grid; gap: var(--space-3); padding: var(--space-4);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
      background: var(--bg-surface);
    }
    h3 { margin: 0; font-family: var(--font-heading); font-weight: var(--heading-weight); font-size: 1rem; }
    p { margin: 0; font-size: 0.88rem; line-height: 1.45; color: var(--text-muted); }
    p.main { color: var(--text-main); font-weight: var(--fw-strong); font-size: 0.95rem; }
    .btns { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .btns .btn-3d { min-height: 44px; }
    .btns.end { justify-content: flex-end; }
    .grow { flex: 1 1 160px; }

    /* Pairing code: big, spaced, one chip with a lip */
    .code {
      justify-self: start; padding: var(--space-2) var(--space-4);
      font-family: var(--font-ui, inherit); font-weight: var(--fw-heavy); font-size: 1.5rem; letter-spacing: 0.08em;
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-sm);
      background: var(--bg-base); box-shadow: var(--lip) var(--lip-color); user-select: all;
    }
    .show { display: grid; grid-template-columns: auto 1fr; gap: var(--space-4); align-items: center; }
    .qr {
      width: 168px; aspect-ratio: 1; background: var(--qr-light);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
      box-shadow: var(--lip) var(--lip-color); overflow: hidden;
      display: flex; align-items: center; justify-content: center;
    }
    .qr svg { display: block; width: 100%; height: 100%; }
    .qr .field { fill: var(--qr-light); }
    .qr .mods { fill: var(--qr-dark); }
    .stack { display: grid; gap: var(--space-2); }
    .steps { margin: 0; padding-left: var(--space-5); font-size: 0.88rem; line-height: 1.5; color: var(--text-main); }

    /* Code entry (D55): big, centred, the dashes put in by the input itself */
    .code-entry { display: grid; gap: var(--space-2); }
    .code-entry label { font-size: 0.95rem; font-weight: var(--fw-strong); color: var(--text-main); }
    input.code-in {
      min-height: 64px; width: 100%; min-width: 0; box-sizing: border-box; padding: 0 var(--space-2);
      font-family: var(--font-ui, inherit); font-size: clamp(1.3rem, 6.4vw, 1.9rem); font-weight: var(--fw-heavy);
      letter-spacing: 0.1em; text-align: center; text-transform: uppercase;
      color: var(--text-main); background: var(--bg-base); caret-color: var(--primary-color);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
      box-shadow: var(--lip) var(--lip-color);
    }
    input.code-in::placeholder { color: var(--text-muted); opacity: 0.45; }
    input.code-in:focus-visible { outline: 3px solid var(--focus-ring); outline-offset: 2px; border-color: var(--primary-color); }
    input.code-in.full { border-color: var(--success-text); }
    .code-help { display: flex; align-items: center; gap: var(--space-2); font-size: 0.85rem; color: var(--text-muted); }
    .code-help .count { margin-left: auto; flex: none; white-space: nowrap; font-weight: var(--fw-strong); font-variant-numeric: tabular-nums; }
    .code-help.bad { color: var(--warn-text); }

    /* Courses still waiting to come across (D61): calm, not an alarm */
    .waiting { display: grid; gap: var(--space-2); }
    .waiting > p.main { font-size: 0.9rem; }
    ul.courses { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); }
    ul.courses li {
      display: flex; align-items: flex-start; gap: var(--space-3); min-height: 48px; padding: var(--space-2) var(--space-3);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-sm); background: var(--bg-surface);
      box-shadow: var(--lip) var(--lip-color);
    }
    ul.courses li svg { width: 22px; height: 22px; flex: none; color: var(--primary-text); }
    .c-text { display: grid; min-width: 0; }
    .c-title { font-size: 0.92rem; font-weight: var(--fw-strong); overflow-wrap: anywhere; }
    .c-host { font-size: 0.8rem; line-height: 1.45; color: var(--text-muted); overflow-wrap: anywhere; }
    .c-host code { font-family: ui-monospace, monospace; font-size: 0.78rem; color: var(--text-main); }
    ul.courses li svg { margin-top: 2px; }
    video { width: 100%; max-width: 320px; aspect-ratio: 1; object-fit: cover; border-radius: var(--radius-md); background: var(--bg-base); }

    /* Progress while looking */
    .progress { display: grid; gap: var(--space-2); }
    .bar { height: 8px; border-radius: var(--radius-pill); background: var(--bg-base); border: var(--rule-w) solid var(--border-color); overflow: hidden; }
    .bar > span { display: block; height: 100%; background: var(--primary-color); border-radius: var(--radius-pill); transition: width var(--motion-base, 300ms) linear; }
    .points { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .pt {
      display: inline-flex; align-items: center; gap: var(--space-1); min-height: 28px; padding: 0 var(--space-3);
      font-size: 0.8rem; font-weight: var(--fw-strong); border-radius: var(--radius-pill);
      border: var(--rule-w) solid var(--border-color); background: var(--bg-surface); color: var(--text-muted);
      box-shadow: var(--lip) var(--lip-color);
    }
    .pt.on { color: var(--text-main); border-color: var(--primary-color); }
    .pt.bad { color: var(--error-text); }
    .pt.met { background: var(--success-bg); color: var(--success-text); border-color: var(--success-text); }
    .pt .dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }

    /* Devices */
    ul.devices { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); }
    ul.devices li {
      display: flex; align-items: center; gap: var(--space-2); min-height: 44px; padding: 0 var(--space-1) 0 var(--space-3);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-sm); background: var(--bg-base);
    }
    .dev-name { flex: 1; min-width: 0; font-size: 0.9rem; font-weight: var(--fw-strong); overflow-wrap: anywhere; }
    .dev-meta { font-size: 0.78rem; color: var(--text-muted); font-weight: normal; display: block; }
    .live { width: 10px; height: 10px; border-radius: 50%; flex: none; background: var(--border-hover); }
    .live.on { background: var(--success-text); }
    .icon-btn {
      min-width: 44px; min-height: 44px; display: inline-flex; align-items: center; justify-content: center;
      border: 0; background: transparent; color: var(--text-muted); border-radius: var(--radius-sm); cursor: pointer;
    }
    .icon-btn:hover { color: var(--error-text); }
    .icon-btn:focus-visible { outline: 3px solid var(--focus-ring); }
    .icon-btn svg { width: 18px; height: 18px; }

    .banner { padding: var(--space-3); border-radius: var(--radius-sm); font-size: 0.9rem; font-weight: var(--fw-strong); line-height: 1.4; }
    .banner.ok { background: var(--success-bg); color: var(--success-text); }
    .banner.err { background: var(--error-bg); color: var(--error-text); }
    .banner.info { background: var(--info-bg); color: var(--info-text); }
    .banner.warn { background: var(--warn-bg); color: var(--warn-text); }

    label.pick { display: grid; gap: var(--space-1); font-size: 0.9rem; font-weight: var(--fw-strong); }
    .dev-code b { font-family: var(--font-mono, monospace); letter-spacing: 0.08em; color: var(--text-main); }
    ul.follow { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); }
    ul.follow li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-3); padding: var(--space-2) 0; border-top: 1px solid var(--border-color); }
    ul.follow li:first-child { border-top: 0; }
    ul.follow .f-name { font-weight: var(--fw-heavy); overflow-wrap: anywhere; min-width: 0; }
    ul.follow .btns { margin: 0; }
    select {
      min-height: 44px; padding: 0 var(--space-3); font: inherit; font-weight: normal;
      color: var(--text-main); background: var(--bg-surface);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-sm);
    }
    .switch-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); font-size: 0.88rem; }
    .switch-row input { width: 22px; height: 22px; accent-color: var(--primary-color); flex: none; }
    .link-btn { border: 0; background: none; padding: var(--space-2) 0; font: inherit; font-size: 0.85rem; color: var(--primary-text); text-decoration: underline; cursor: pointer; justify-self: start; }
    hr { border: 0; border-top: var(--rule-w) solid var(--border-color); margin: var(--space-1) 0; width: 100%; }

    @media (max-width: 520px) {
      .show { grid-template-columns: 1fr; justify-items: start; }
      .qr { width: min(220px, 64vw); }
      .code { font-size: 1.3rem; }
    }
  `];

  constructor() {
    super();
    this._s = { phase: 'off' };
    this._entering = false;
    this._code = '';
    this._err = null;
    this._busy = false;
    this._qr = null;
    this._scanning = false;
    this._choice = {};
    this._tick = 0;
    this._dropped = 0;
    this._autoFor = null;
    this._onState = (s) => { this._s = s; this._syncQr(); };
  }

  async connectedCallback() {
    super.connectedCallback();
    EventBus.on('sync:state', this._onState);
    this._timer = setInterval(() => { if (this._looking) this._tick++; }, 1000);
    if (this.demoState) return;
    const pending = SyncManager.takePendingCode();
    const pairing = await SyncManager.getPairing();
    if (pending) {
      this._entering = true;
      this._code = formatCodeInput(codeChars(pending).chars);
      this._join();
      return;
    }
    if (pairing || SyncManager.peerLoaded) {
      const p = await SyncManager.peer();
      this._s = p.state;
    } else {
      // Not paired: courses a merged sync file left waiting still show (D61).
      try { this._filePending = await (await import('../../core/sync/courseAutoAdd.js')).pendingCourses(); } catch { this._filePending = []; }
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    EventBus.off('sync:state', this._onState);
    clearInterval(this._timer);
    this._scan?.stop();
  }

  get _state() { return this.demoState || this._s; }
  get _looking() { return ['pairing', 'joining', 'join-failed', 'waiting', 'failed'].includes(this._state.phase); }

  async _syncQr() {
    const link = this._state.pairLink;
    if (!link || this._qr?.link === link) { if (!link) this._qr = null; return; }
    try {
      const { encodeQR } = await loadQr();
      const q = encodeQR(link, { ecl: 'M' });
      let d = '';
      for (let y = 0; y < q.size; y++) {
        let x = 0;
        while (x < q.size) {
          if (!q.modules[y][x]) { x++; continue; }
          let w = 1;
          while (x + w < q.size && q.modules[y][x + w]) w++;
          d += `M${x + QUIET} ${y + QUIET}h${w}v1h-${w}z`;
          x += w;
        }
      }
      this._qr = { link, n: q.size + QUIET * 2, d };
    } catch (e) {
      console.warn('[sync-devices-panel] QR not drawn', e);
      this._qr = null;
    }
  }

  updated(changed) {
    if (changed.has('demoState') && this.demoState) this._syncQr();
  }

  /* ------------------------------------------------------- actions */

  async _run(fn) {
    this._busy = true;
    this._err = null;
    try { await fn(await SyncManager.peer()); } catch (e) { this._err = e.message || String(e); } finally { this._busy = false; }
  }

  /** First sync on this device: keep a full backup first, as restore does. */
  async _backupIfFirst() {
    if (!(await SyncFileService.firstMerge())) return;
    const db = await ProgressStore.getDB();
    const stores = {};
    // Teach's stores are teacher data, never in a family backup (P-141, A11).
    for (const name of db.objectStoreNames) if (!TEACHER_STORES.includes(name)) stores[name] = await db.getAll(name);
    // The group secret never goes into a file (as in the Backup export).
    if (stores.meta) stores.meta = stores.meta.filter((r) => r?.key !== 'sync_pairing');
    const blob = new Blob([JSON.stringify({ app: 'CoAuthor', schemaVersion: db.version, exportedAt: new Date().toISOString(), stores })], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `coauthor-backup-before-sync-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  _show() { return this._run(async (p) => { await this._backupIfFirst(); await p.showCode(); }); }

  _join() {
    if (this._busy) return undefined; // one join at a time (Enter, auto-join and the button)
    return this._run(async (p) => {
      if (this._s.paired && this._s.members?.length > 1) {
        const ok = await showConfirm('This device is already synced with other devices. Joining with this code moves it to the new group.', 'Join another group?', 'Join', 'Cancel');
        if (!ok) return;
      }
      await this._backupIfFirst();
      await p.joinWithCode(this._code);
      this._entering = false;
    });
  }

  async _forget(m) {
    const ok = await showConfirm(
      `${m.name} will stop syncing with this group. Its progress so far stays on it. The other devices get a new key; any that are switched off now must be paired again.`,
      `Forget ${m.name}?`, 'Forget', 'Cancel',
    );
    if (ok) this._run((p) => p.forget(m.deviceId));
  }

  async _unpair() {
    const ok = await showConfirm('This device stops syncing. Progress on it stays. To sync again, pair it with a code.', 'Stop syncing this device?', 'Stop syncing', 'Cancel');
    if (ok) this._run((p) => p.unpair());
  }

  async _startScan() {
    this._err = null;
    this._scanning = true;
    await this.updateComplete;
    try {
      const { startScan } = await import('../../core/sync/qrScan.js');
      this._scan = await startScan(this.renderRoot.querySelector('video'), (text) => {
        this._scanning = false;
        this._code = formatCodeInput(codeChars(text).chars);
        this._join();
      });
    } catch (e) {
      this._scanning = false;
      this._err = e.message;
    }
  }

  _stopScan() { this._scan?.stop(); this._scanning = false; }

  /**
   * Typing or pasting the code (D55): any case, with or without dashes or
   * spaces, or the whole link. The input shows the code in groups of four
   * with the dashes put in; the caret stays after the same character. A
   * deleted dash takes the character before it with it, so Backspace never
   * sticks. Twelve good characters join by themselves (input only, once per
   * code), so nothing else needs a tap.
   */
  _onCodeInput(e) {
    const el = e.target;
    const raw = el.value;
    const sel = el.selectionStart ?? raw.length;
    let { chars, dropped } = codeChars(raw);
    let before = codeChars(raw.slice(0, sel)).chars.length;
    const prev = codeChars(this._code).chars;
    if (chars === prev && e.inputType === 'deleteContentBackward' && before > 0) {
      chars = chars.slice(0, before - 1) + chars.slice(before);
      before -= 1;
    } else if (chars === prev && e.inputType === 'deleteContentForward') {
      chars = chars.slice(0, before) + chars.slice(before + 1);
    }
    const text = formatCodeInput(chars);
    this._code = text;
    this._dropped = dropped;
    this._err = null;
    if (el.value !== text) el.value = text;
    const at = before ? (before - 1) + Math.floor((before - 1) / 4) + 1 : 0;
    try { if (this.renderRoot.activeElement === el) el.setSelectionRange(at, at); } catch { /* not focused */ }
    if (chars.length === CODE_LENGTH && this._autoFor !== chars && !this._busy) {
      this._autoFor = chars;
      this._join();
    }
  }

  async _choose() {
    const c = this._state.choose;
    const decisions = Object.fromEntries(c.matches.map((m) => [m.remote.profileId, this._choice[m.remote.profileId] || this._suggest(m, c)]));
    if (new Set(Object.values(decisions).filter((d) => d !== 'new' && d !== 'skip')).size
      < Object.values(decisions).filter((d) => d !== 'new' && d !== 'skip').length) {
      this._err = 'Two children are set to the same child here. Choose a different child, or add one as a new child.';
      return;
    }
    this._run((p) => p.choose(decisions));
  }

  _suggest(m, c) {
    if (c.matches.length === 1 && c.localProfiles.length === 1) return c.localProfiles[0].profileId;
    return c.localProfiles.length ? 'skip' : 'new';
  }

  /* ------------------------------------------------------- views */

  _progress(s) {
    const pr = s.progress;
    if (!pr) return '';
    void this._tick;
    const now = Date.now();
    const secs = pr.startedAt ? Math.max(0, Math.round((now - pr.startedAt) / 1000)) : 0;
    const total = pr.plan?.length || 3;
    const added = pr.tiers.length;
    const pct = Math.min(100, Math.round(((added - 1) / total + Math.min(1, pr.nextAt ? 1 - (pr.nextAt - now) / STAGGER_MS : 1) / total) * 100));
    const label = (n) => ({ nostr: 'Meeting point 1', torrent: 'Meeting point 2', mqtt: 'Meeting point 3' }[n] || n);
    return html`
      <div class="progress" aria-live="off">
        <div class="bar" role="progressbar" aria-label="Looking for the other device" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${pct}><span style="width:${pct}%"></span></div>
        <div class="points">
          ${pr.plan.map((n) => {
            const t = pr.tiers.find((x) => x.name === n);
            const met = s.peers?.some((p) => p.tier === n);
            const cls = met ? 'met' : t ? (t.state === 'error' ? 'bad' : 'on') : '';
            return html`<span class="pt ${cls}"><span class="dot"></span>${label(n)}${t ? '' : html`&nbsp;(soon)`}</span>`;
          })}
        </div>
        <p>${s.phase === 'failed' ? 'Still listening.' : 'Looking for the other device.'} ${secs} s. The first connection can take up to a minute; later ones are quicker.</p>
      </div>`;
  }

  _devices(s) {
    const members = s.members || [];
    if (members.length < 2) return '';
    return html`
      <ul class="devices" aria-label="Synced devices">
        ${members.map((m) => html`
          <li>
            <span class="live ${m.online ? 'on' : ''}" aria-hidden="true"></span>
            <span class="dev-name">${m.name}${members.filter((o) => o.name === m.name).length > 1 ? ` (${m.deviceId.slice(-4)})` : ''}${m.console ? ' (parent)' : ''}${m.self ? ' (this device)' : ''}
              <span class="dev-meta">${m.self ? 'Here' : m.online ? 'Connected now' : m.lastSeen ? `Last seen ${new Date(m.lastSeen).toLocaleDateString()}` : 'Not seen yet'}</span>
              ${m.lockCode ? html`<span class="dev-meta dev-code" data-lock-code>Parent area recovery code: <b>${formatRecovery(m.lockCode)}</b></span>` : ''}</span>
            ${m.self ? '' : html`<button class="icon-btn" aria-label="Forget ${m.name}" title="Forget this device" ?disabled=${this._busy} @click=${() => this._forget(m)}>${iconTrash}</button>`}
          </li>`)}
      </ul>`;
  }

  _offView() {
    if (this._entering) return this._enterView();
    return html`
      <p>Link this device with a phone, tablet or laptop at home. Lessons, answers, XP and notes then stay the same on both. Both need CoAuthor open and the internet on at the same time.</p>
      <p>Linked devices also share their courses: a course you add on one appears on the other by itself.</p>
      ${this._coursesView({ courses: { added: [], pending: this._filePending || [] } })}
      <div class="btns">
        <button class="btn-3d btn-primary btn-sm grow" ?disabled=${this._busy} @click=${this._show}>${iconShare} Show a code</button>
        <button class="btn-3d btn-secondary btn-sm grow" ?disabled=${this._busy} @click=${() => { this._entering = true; this._err = null; this._code = ''; this._dropped = 0; this._autoFor = null; }}>I have a code</button>
      </div>`;
  }

  _enterView() {
    let camera = false;
    try { camera = !!(globalThis.isSecureContext && navigator.mediaDevices?.getUserMedia); } catch { camera = false; }
    const n = codeChars(this._code).chars.length;
    const full = n === CODE_LENGTH;
    let help = 'Letters and numbers only. The dashes appear by themselves.';
    if (this._dropped) help = 'A code never has I, L, O, 0 or 1. Check that character on the other device.';
    else if (full) help = this._busy ? 'Joining...' : 'Complete.';
    return html`
      <div class="code-entry">
        <label for="code-in">Type the code shown on the other device</label>
        <input id="code-in" class="code-in ${full ? 'full' : ''}" type="text" inputmode="text" autocomplete="off" autocorrect="off"
          autocapitalize="characters" spellcheck="false" enterkeyhint="go" placeholder="ABCD-EFGH-JKMN"
          aria-describedby="code-help" .value=${this._code}
          @input=${this._onCodeInput} @keydown=${(e) => { if (e.key === 'Enter' && full) this._join(); }}>
        <p id="code-help" class="code-help ${this._dropped ? 'bad' : ''}" aria-live="polite"><span>${help}</span><span class="count">${n} / ${CODE_LENGTH}</span></p>
      </div>
      ${this._scanning ? html`<video aria-label="Camera view"></video>` : ''}
      <div class="btns">
        <button class="btn-3d btn-primary btn-sm grow" ?disabled=${this._busy || !full} @click=${this._join}>Join</button>
        ${camera ? (this._scanning
          ? html`<button class="btn-3d btn-secondary btn-sm" @click=${this._stopScan}>Stop camera</button>`
          : html`<button class="btn-3d btn-secondary btn-sm" ?disabled=${this._busy} @click=${this._startScan}>Scan the QR</button>`) : ''}
        <button class="btn-3d btn-secondary btn-sm" @click=${() => { this._stopScan(); this._entering = false; this._err = null; }}>Cancel</button>
      </div>
      ${camera ? '' : html`<p>Or point this phone's camera app at the QR on the other device: it opens this page with the code filled in.</p>`}`;
  }

  _pairingView(s) {
    const local = /^(localhost|127\.|\[::1\])/.test(globalThis.location?.hostname || '');
    const mins = s.pairExpiresAt ? Math.max(1, Math.ceil((s.pairExpiresAt - Date.now()) / 60000)) : 10;
    return html`
      <div class="show">
        ${local ? '' : html`<div class="qr" aria-label="QR code with the pairing link" role="img">
          ${this._qr ? html`<svg viewBox="0 0 ${this._qr.n} ${this._qr.n}" shape-rendering="crispEdges" aria-hidden="true">${svg`<rect class="field" width=${this._qr.n} height=${this._qr.n}></rect><path class="mods" d=${this._qr.d}></path>`}</svg>` : ''}
        </div>`}
        <div class="stack">
          <p class="main">On the other device</p>
          <ol class="steps">
            ${local ? '' : html`<li>Point its camera at the QR, or</li>`}
            <li>Open Parent area, Settings, Backup and restore, "I have a code" and type:</li>
          </ol>
          <span class="code" aria-label="Pairing code">${s.code}</span>
          <p>Works for ${mins} more minute${mins === 1 ? '' : 's'}. Only for your own devices: they will share progress and courses.</p>
        </div>
      </div>
      ${local ? html`<div class="banner warn">This page is open as "localhost", which the other device cannot reach. Type the code there, opening CoAuthor at this computer's network address.</div>` : ''}
      ${this._progress(s)}
      <div class="btns end"><button class="btn-3d btn-secondary btn-sm" @click=${() => this._run((p) => p.cancelPairing())}>Cancel</button></div>`;
  }

  _joiningView(s) {
    return html`
      <p class="main">Joining the device that shows the code</p>
      ${this._progress(s)}
      <div class="btns end"><button class="btn-3d btn-secondary btn-sm" @click=${() => this._run((p) => p.cancelPairing())}>Cancel</button></div>`;
  }

  /** One child at a time on a console: Follow adds it as itself, Not mine stores skip. */
  _followView(s) {
    const c = s.choose;
    const label = (p) => `${p.avatar ? `${p.avatar} ` : ''}${p.name || 'Unnamed'}`;
    return html`
      <p class="main">New on ${c.deviceName}</p>
      <p>Follow a child to see their progress here. "Not mine" is remembered, and nothing of that child comes to this device.</p>
      <ul class="follow">
        ${c.matches.map((m) => html`
          <li>
            <span class="f-name">${label(m.remote)}</span>
            <span class="btns">
              <button class="btn-3d btn-primary btn-sm" ?disabled=${this._busy} @click=${() => this._run((p) => p.choose({ [m.remote.profileId]: 'new' }))}>${iconCheck} Follow</button>
              <button class="btn-3d btn-secondary btn-sm" ?disabled=${this._busy} @click=${() => this._run((p) => p.choose({ [m.remote.profileId]: 'skip' }))}>Not mine</button>
            </span>
          </li>`)}
      </ul>`;
  }

  _chooseView(s) {
    if (s.console) return this._followView(s);
    const c = s.choose;
    const label = (p) => `${p.avatar ? `${p.avatar} ` : ''}${p.name || 'Unnamed'}`;
    return html`
      <p class="main">Which child is which?</p>
      <p>Asked once for ${c.deviceName}. Answer on either device. Progress is combined; nothing is removed.</p>
      ${c.matches.map((m) => {
        const cur = this._choice[m.remote.profileId] || this._suggest(m, c);
        return html`
          <label class="pick"><span>${label(m.remote)} (on ${c.deviceName})</span>
            <select @change=${(e) => { this._choice = { ...this._choice, [m.remote.profileId]: e.target.value }; }} ?disabled=${this._busy}>
              ${c.localProfiles.map((p) => html`<option value=${p.profileId} ?selected=${cur === p.profileId}>Same child as ${label(p)}</option>`)}
              <option value="new" ?selected=${cur === 'new'}>Add as a new child here</option>
              <option value="skip" ?selected=${cur === 'skip'}>Do not sync this child</option>
            </select>
          </label>`;
      })}
      <div class="btns end"><button class="btn-3d btn-primary btn-sm" ?disabled=${this._busy} @click=${this._choose}>${iconCheck} Save and sync</button></div>`;
  }

  /**
   * Courses from the other devices (D61): added by themselves (pairing is
   * the parent's approval), so only news here, and the ones still waiting.
   */
  _coursesView(s) {
    const c = s.courses || {};
    const added = c.added || [];
    const pending = c.pending || [];
    const byFrom = new Map();
    added.forEach((a) => byFrom.set(a.from, [...(byFrom.get(a.from) || []), a.title]));
    const why = (p) => {
      const from = p.from || 'the other device';
      if (p.reason === 'local') {
        return html`It was added on ${from}, with an address only that device can open (<code>${p.sourceUrl}</code>). On ${from}, open CoAuthor by its Wi-Fi address (like http://192.168.1.5:9040/) instead of localhost, add the course there again, then press Sync now.`;
      }
      if (p.reason === 'newer') return html`It needs a newer CoAuthor on this device. Reload the app, then sync again.`;
      if (p.reason === 'different') return html`Its address (<code>${p.sourceUrl}</code>) now holds a different course. Add it again on ${from}.`;
      return html`This device could not open <code>${p.sourceUrl}</code> yet. It tries again by itself.`;
    };
    return html`
      ${[...byFrom.entries()].map(([from, titles]) => html`<div class="banner ok" role="status">Added from ${from}: ${titles.join(', ')}.</div>`)}
      ${pending.length ? html`
        <div class="waiting" role="group" aria-label="Courses not here yet">
          <p class="main">Not here yet</p>
          <ul class="courses">
            ${pending.map((p) => html`<li>${iconBookClosed}<span class="c-text"><span class="c-title">${p.title}</span><span class="c-host">${why(p)}</span></span></li>`)}
          </ul>
        </div>` : ''}`;
  }

  _pairedView(s) {
    const others = (s.members || []).filter((m) => !m.self).length;
    let top = '';
    if (s.phase === 'connected') {
      top = html`<div class="banner info" role="status">Connected: ${s.devices} devices. Comparing...</div>`;
    } else if (s.phase === 'merged') {
      const t = s.mergedTotal ? countsText(s.mergedCounts) : '';
      top = html`<div class="banner ok" role="status">${s.devices} devices connected. ${t ? `Brought in: ${t}.` : 'Already up to date.'}</div>`;
    } else if (s.phase === 'waiting') {
      top = html`<p class="main">Looking for your other device${others === 1 ? '' : 's'}</p>${this._progress(s)}`;
    } else if (s.phase === 'failed') {
      top = html`
        <div class="banner warn" role="status">No other device found yet.</div>
        <ul class="steps">
          <li>Open CoAuthor on the other device and leave it on this screen.</li>
          <li>Both on the same home Wi-Fi works best.</li>
          <li>Still stuck: "Add a device" and type the code again, or use a sync file below.</li>
        </ul>
        ${this._progress(s)}`;
    } else if (s.phase === 'idle') {
      top = html`<p>Synced with ${others} other device${others === 1 ? '' : 's'}. Not connected right now.</p>`;
    }
    return html`
      ${top}
      ${s.pending ? html`<div class="banner info">Changes from the other device wait until the lesson, test or practice walk here ends.</div>` : ''}
      ${this._coursesView(s)}
      ${this._devices(s)}
      <div class="btns">
        ${s.running ? html`<button class="btn-3d btn-primary btn-sm grow" ?disabled=${this._busy} @click=${() => this._run((p) => p.syncNow())}>Sync now</button>`
          : html`<button class="btn-3d btn-primary btn-sm grow" ?disabled=${this._busy} @click=${() => this._run((p) => p.startGroup())}>Connect</button>`}
        <button class="btn-3d btn-secondary btn-sm grow" ?disabled=${this._busy} @click=${this._show}>${iconShare} Add a device</button>
      </div>
      ${this._entering ? this._enterView() : ''}
      <hr>
      <label class="switch-row"><span>Connect when CoAuthor opens on this device</span>
        <input type="checkbox" .checked=${s.autoStart !== false} @change=${(e) => this._run((p) => p.setAutoStart(e.target.checked))}></label>
      <div class="btns">
        ${s.running ? html`<button class="link-btn" @click=${() => this._run((p) => p.stopGroup())}>Disconnect for now</button>` : ''}
        <button class="link-btn" @click=${this._unpair}>Stop syncing this device</button>
      </div>`;
  }

  render() {
    const s = this._state;
    let body;
    switch (s.phase) {
      case 'pairing': body = this._pairingView(s); break;
      case 'joining': body = this._joiningView(s); break;
      case 'choose': body = this._chooseView(s); break;
      case 'off': body = this._offView(); break;
      case 'join-failed':
        body = html`
          <div class="banner warn" role="status">Could not find the device showing that code.</div>
          <ul class="steps"><li>Check the code, and that the other device still shows it.</li><li>Both on the same home Wi-Fi works best.</li><li>Or use a sync file below: it always works.</li></ul>
          <div class="btns"><button class="btn-3d btn-primary btn-sm" @click=${() => this._run(async (p) => { await p.cancelPairing(); this._entering = true; this._autoFor = null; })}>Try the code again</button></div>`;
        break;
      default: body = this._pairedView(s);
    }
    return html`
      <div class="card" role="group" aria-label="Sync with another device">
        <h3>Sync with another device</h3>
        ${s.notice ? html`<div class="banner ${s.notice.kind === 'paired' ? 'ok' : 'info'}" role="status">${s.notice.text}</div>` : ''}
        ${body}
        ${s.error || this._err ? html`<div class="banner err" role="alert">${s.error || this._err}
          <button class="icon-btn" aria-label="Dismiss" @click=${() => { this._err = null; if (!this.demoState) SyncManager.peer().then((p) => p.clearNotice()); }}>${iconClose}</button></div>` : ''}
      </div>`;
  }
}

customElements.define('sync-devices-panel', SyncDevicesPanel);
