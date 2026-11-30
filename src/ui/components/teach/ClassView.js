import { LitElement, html, css } from 'lit';
import { btn3dStyles } from '../../sharedStyles.js';
import { parentStyles } from '../parent/parentStyles.js';
import { teachStyles } from './teachStyles.js';
import { ProgressStore } from '../../../core/ProgressStore.js';
import { parseSlips, readSlipQr } from '../../../core/assignment/slip.js';
import { decode } from '../../../core/assignment/format.js';
import {
  OWNER, intake, summaryMessage, table, mostMissed, toCsv, merge, applyAdjust, resolveConflict, baseKey, scoreOf, maxOf,
} from '../../../core/assignment/classRoll.js';
import { canScan, startScan } from '../../../core/sync/qrScan.js';
import { PENDING_SLIP_KEY } from '../../views/SlipIntakeView.js';
import { iconDownload, iconPrint, iconClose, iconClipboard, iconArrowLeft } from '../../icons/uiIcons.js';

/**
 * <teach-results .assignmentId>: the class view (P-141 WP4, spec 7, 8.1, D10).
 * Teach > an assignment > Results. Paste any number of result slips (or scan
 * their QR on HTTPS; on plain HTTP the phone camera opens #/slip, which
 * SlipIntakeView keeps in sessionStorage and this view adds on open). Then:
 * de-duplication flags, Merge with..., teacher marks for long answers (the
 * pasted text beside them, labelled as not covered by the check code),
 * best/latest switch, the students x questions table, the 5 most-missed
 * questions, CSV download and a black-on-white print sheet.
 * All logic is in core/assignment/classRoll.js; this file only stores rows
 * (classSlips) and draws them. Names and long answers are untrusted: Lit text
 * bindings only (the print sheet uses textContent).
 */

const SLUG = (s) => String(s || 'results').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'results';
const fmtDate = (ms) => {
  try { return new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); } catch { return ''; }
};
const num = (v) => String(Math.round(Number(v) * 100) / 100);
const isLongQ = (q) => !!q && (q.f === 'long' || /^fuzzy-descriptive@/.test(String(q.t || '')));

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export class TeachResults extends LitElement {
  static properties = {
    assignmentId: { type: String },
    _row: { state: true },
    _wires: { state: true },
    _part: { state: true },
    _slips: { state: true },
    _mode: { state: true },
    _paste: { state: true },
    _msg: { state: true },
    _err: { state: true },
    _scan: { state: true },
    _mergeFrom: { state: true },
    _adding: { state: true },
    _loaded: { state: true },
  };

  static styles = [btn3dStyles, parentStyles, teachStyles, css`
    :host { display: block; }
    .crumbs { display: flex; flex-wrap: wrap; gap: var(--space-2); margin-bottom: var(--space-4); }
    h2 { margin: 0; font-size: 1.25rem; line-height: 1.3; overflow-wrap: anywhere; }
    .lede { font-size: 0.9375rem; }
    .card { margin-bottom: var(--space-5); }
    .intake textarea { min-height: 140px; font-size: 0.9375rem; }
    .msg { margin: var(--space-3) 0 0; padding: var(--space-3) var(--space-4); border-radius: var(--radius-sm); background: var(--info-bg); color: var(--info-text); font-size: 0.9375rem; line-height: 1.45; }
    .hint { margin: var(--space-3) 0 0; color: var(--text-muted); font-size: 0.875rem; line-height: 1.45; }
    .bar { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-3); align-items: center; justify-content: space-between; margin-bottom: var(--space-3); }
    .chips[role='group'] button.chip { border-radius: var(--radius-sm); }
    .tbl-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md); background: var(--bg-surface); }
    table { border-collapse: collapse; width: 100%; font-size: 0.9375rem; }
    th, td { padding: 8px 10px; text-align: center; border-bottom: 1px solid var(--border-color); white-space: nowrap; }
    th { font-size: 0.875rem; color: var(--text-muted); font-weight: var(--fw-strong); background: var(--bg-panel); position: sticky; top: 0; }
    th.who, td.who { text-align: left; position: sticky; left: 0; background: var(--bg-surface); z-index: 1; min-width: 150px; max-width: 220px; white-space: normal; overflow-wrap: anywhere; }
    th.who { background: var(--bg-panel); z-index: 2; }
    tr:last-child td { border-bottom: 0; }
    td.c-full { color: var(--success-text); font-weight: var(--fw-heavy); }
    td.c-zero { color: var(--error-text); font-weight: var(--fw-heavy); }
    td.c-part { color: var(--warn-text); font-weight: var(--fw-heavy); }
    td.adj { text-decoration: underline dotted; }
    .name { font-weight: var(--fw-heavy); display: block; }
    .flags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
    .flag { display: inline-block; font-size: 0.875rem; line-height: 1.3; padding: 2px 8px; border-radius: var(--radius-sm); background: var(--bg-panel); color: var(--text-main); }
    .flag.bad { background: var(--error-bg); color: var(--error-text); }
    .flag.warn { background: var(--warn-bg); color: var(--warn-text); }
    .flag.info { background: var(--info-bg); color: var(--info-text); }
    td .link-btn { min-height: 44px; }
    .flags .merge { padding: 0 var(--space-2); font-size: 0.875rem; }
    .summary { display: flex; flex-wrap: wrap; gap: var(--space-3); align-items: center; justify-content: space-between; margin-bottom: var(--space-4); }
    .summary .stats { margin: 0; font-size: 1rem; line-height: 1.45; color: var(--text-main); }
    .summary .stats strong { font-weight: var(--fw-heavy); }
    .modal .intake-body textarea { min-height: 160px; font-size: 0.9375rem; width: 100%; }
    .missed { margin: 0; padding-left: 1.4em; display: grid; gap: var(--space-2); font-size: 0.9375rem; line-height: 1.45; }
    .missed .pct { font-weight: var(--fw-heavy); }
    .missed .qt { color: var(--text-muted); overflow-wrap: anywhere; }
    .longs { display: grid; gap: var(--space-3); }
    .long { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--space-3); align-items: start; padding: var(--space-3); border: 1px solid var(--border-color); border-radius: var(--radius-sm); background: var(--bg-base); }
    .long .who { font-weight: var(--fw-heavy); font-size: 0.9375rem; }
    .long blockquote { margin: 6px 0 0; padding: 0 0 0 var(--space-3); border-left: 3px solid var(--border-hover); font-size: 0.9375rem; line-height: 1.45; overflow-wrap: anywhere; white-space: pre-wrap; }
    .long .none { color: var(--text-muted); font-size: 0.875rem; }
    .mark { display: grid; gap: 4px; justify-items: end; font-size: 0.875rem; color: var(--text-muted); }
    .mark input { width: 96px; text-align: center; }
    .conflict { padding: var(--space-3) var(--space-4); border-radius: var(--radius-sm); background: var(--warn-bg); color: var(--warn-text); margin-bottom: var(--space-3); font-size: 0.9375rem; }
    .conflict ul { list-style: none; margin: var(--space-2) 0 0; padding: 0; display: grid; gap: var(--space-2); }
    .conflict li { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-3); align-items: center; color: var(--text-main); }
    .scan-box { display: grid; gap: var(--space-3); justify-items: center; }
    .scan-box video { width: 100%; max-width: 420px; border-radius: var(--radius-md); background: var(--bg-panel); }
    .merge-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); }
    .merge-list button { width: 100%; text-align: left; justify-content: flex-start; }
    @media (max-width: 600px) {
      .long { grid-template-columns: minmax(0, 1fr); }
      .mark { justify-items: start; }
      .bar .actions { width: 100%; }
    }
  `];

  constructor() {
    super();
    this.assignmentId = '';
    this._row = null;
    this._wires = [];
    this._part = 0;
    this._slips = [];
    this._mode = 'best';
    this._paste = '';
    this._msg = '';
    this._err = '';
    this._scan = null;
    this._mergeFrom = null;
    this._adding = false;
    this._loaded = false;
    this._wireMap = {};
  }

  willUpdate(changed) {
    if (changed.has('assignmentId') && this.assignmentId) this._load().catch((e) => { console.warn('[teach] results load failed:', e); this._err = 'The results could not be read.'; this._loaded = true; });
  }

  updated() {
    for (const d of this.renderRoot.querySelectorAll('dialog.modal')) {
      if (!d.open) { try { d.showModal(); } catch { d.setAttribute('open', ''); } }
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._stopScan();
  }

  /* ------------------------------------------------------------- data */

  get _ids() { return this._wires.length ? this._wires.map((w) => w.id) : [this.assignmentId]; }

  get _wire() {
    return this._wires[this._part] || { id: this.assignmentId, ti: this._slips[0]?.title || '', q: [] };
  }

  async _load() {
    const id = this.assignmentId;
    const all = await ProgressStore.listTeacherAssignments();
    let row = await ProgressStore.getTeacherAssignment(id);
    if (!row) row = all.find((r) => r.wire?.id === id || (Array.isArray(r.parts) && r.parts.some((p) => p.id === id))) || null;
    const map = {};
    for (const r of all) if (r.wire?.id) map[r.wire.id] = r.wire;
    let wires = [];
    if (row) {
      if (Array.isArray(row.parts) && row.parts.length > 1) {
        for (const p of row.parts) {
          // eslint-disable-next-line no-await-in-loop
          const d = p.link ? await decode(p.link) : { ok: false };
          if (d.ok) wires.push(d.wire);
        }
      }
      if (!wires.length && row.wire) wires = [row.wire];
    }
    for (const w of wires) map[w.id] = w;
    this._wireMap = map;
    this._row = row;
    this._wires = wires;
    const pi = wires.findIndex((w) => w.id === id);
    this._part = pi >= 0 ? pi : 0;
    await this._reload();
    this._loaded = true;
    await this._takePending();
  }

  async _reload() {
    const lists = await Promise.all(this._ids.map((a) => ProgressStore.listClassSlips(a)));
    this._slips = lists.flat();
  }

  /** Rows in -> stored; rows left out of `next` (of the ones in `prev`) are deleted. */
  async _commit(prev, next) {
    const keep = new Set(next.map((r) => r.slipKey));
    for (const r of prev) if (!keep.has(r.slipKey)) await ProgressStore.delete('classSlips', [OWNER, r.slipKey]);
    const before = new Set(prev);
    for (const r of next) if (!before.has(r)) await ProgressStore.putClassSlip(r);
    await this._reload();
  }

  async _intake(parsed, via, { text, dropped = 0 } = {}) {
    const ids = new Set(this._ids);
    const extra = [...new Set(parsed.map((p) => p.a).filter((a) => a && !ids.has(a)))];
    const others = (await Promise.all(extra.map((a) => ProgressStore.listClassSlips(a)))).flat();
    const res = intake(this._slips.concat(others), parsed, via, { wires: (a) => this._wireMap[a] || null, now: Date.now(), text });
    res.dropped += dropped;
    for (const r of res.added.concat(res.conflicts)) await ProgressStore.putClassSlip(r);
    await this._reload();
    let msg = summaryMessage(res);
    const away = res.added.concat(res.conflicts).filter((r) => !ids.has(r.assignmentId));
    if (away.length) {
      const names = [...new Set(away.map((r) => {
        const w = this._wireMap[r.assignmentId];
        return w ? `"${w.ti}"` : `"${r.title || r.assignmentId}" (not on this phone)`;
      }))];
      msg += ` ${away.length} of them ${away.length === 1 ? 'is' : 'are'} for another assignment, ${names.join(', ')}, and ${away.length === 1 ? 'was' : 'were'} kept under it.`;
    }
    return msg;
  }

  async _takePending() {
    let raw = null;
    try { raw = sessionStorage.getItem(PENDING_SLIP_KEY); } catch { raw = null; }
    if (!raw) return;
    try { sessionStorage.removeItem(PENDING_SLIP_KEY); } catch { /* storage off */ }
    let hash = '';
    try { hash = JSON.parse(raw)?.hash || ''; } catch { hash = ''; }
    const r = readSlipQr(hash);
    if (!r.ok) { this._msg = `The slip from the camera did not open: ${r.error}`; return; }
    const msg = await this._intake([{ ...r.slip, code: r.code }], 'link');
    this._msg = `Slip from the phone camera (${r.slip.n}): ${msg}`;
  }

  async _onPaste() {
    const text = this._paste;
    if (!text.trim()) return;
    const { slips, dropped } = parseSlips(text);
    if (!slips.length) { this._msg = 'No result slips found. Each slip starts with the line "CoAuthor result slip".'; return; }
    this._msg = await this._intake(slips, 'paste', { text, dropped });
    this._paste = '';
    this._adding = false;
  }

  /* -------------------------------------------------------------- scan */

  async _startScan() {
    this._scan = { status: 'Point the camera at a slip QR.', count: 0 };
    await this.updateComplete;
    this._scanNext();
  }

  async _scanNext() {
    const video = this.renderRoot.querySelector('video.scan');
    if (!video || !this._scan) return;
    try {
      this._scanCtl = await startScan(video, async (text) => {
        this._scanCtl = null;
        const r = readSlipQr(text);
        if (!r.ok) { this._scan = { ...this._scan, status: r.error }; }
        else {
          const msg = await this._intake([{ ...r.slip, code: r.code }], 'scan');
          this._scan = { status: `${r.slip.n}: ${msg} Next slip, or Stop.`, count: this._scan.count + 1 };
        }
        if (this._scan) setTimeout(() => this._scanNext(), 900);
      });
    } catch (e) {
      this._scan = { ...this._scan, status: e.message || 'The camera did not start.', failed: true };
    }
  }

  _stopScan() {
    try { this._scanCtl?.stop(); } catch { /* stopped */ }
    this._scanCtl = null;
    if (this._scan) {
      const n = this._scan.count;
      this._scan = null;
      if (n) this._msg = `Scanned ${n} slip${n === 1 ? '' : 's'}.`;
    }
  }

  /* ----------------------------------------------------------- actions */

  async _adjust(row, q, value, input = null) {
    const v = String(value).trim();
    const next = applyAdjust(row, q, v === '' ? null : Number(v));
    // Show the clamped mark at once: Lit skips the write when the bound value did not change.
    if (input) input.value = typeof next.adjusted[q] === 'number' ? num(next.adjusted[q]) : '';
    const prev = this._slips;
    await this._commit(prev, prev.map((r) => (r === row ? next : r)));
  }

  async _keep(slipKey) {
    const prev = this._slips;
    await this._commit(prev, resolveConflict(prev, slipKey));
    this._msg = 'Kept one slip; the other was removed.';
  }

  async _merge(fromLine, toLine) {
    const prev = this._slips;
    await this._commit(prev, merge(prev, fromLine.row.normName, toLine.row.normName));
    this._mergeFrom = null;
    this._msg = `Merged "${fromLine.name}" into "${toLine.name}".`;
  }

  _csv() {
    const w = this._wire;
    const part = this._wires.length > 1 ? `-part-${this._part + 1}` : '';
    download(`${SLUG(w.ti)}${part}-results.csv`, toCsv(this._slips, w), 'text/csv;charset=utf-8');
  }

  /** Question text for the most-missed list: inline stems from the wire, else the builder list. */
  _qText(q, text) {
    if (text) return text;
    let off = 0;
    for (let i = 0; i < this._part; i++) off += (this._wires[i]?.q || []).length;
    const it = Array.isArray(this._row?.items) ? this._row.items[off + q] : null;
    return it?.text || `Question ${q + 1} (from a course)`;
  }

  _print() {
    const w = this._wire;
    const lines = table(this._slips, w, { mode: this._mode });
    const missed = mostMissed(this._slips, w, 5);
    const n = lines.reduce((a, l) => Math.max(a, l.cells.length), 0);
    const cs = getComputedStyle(document.documentElement);
    const tok = (k, d) => (cs.getPropertyValue(k) || '').trim() || d;
    const ink = tok('--print-ink', 'black'), paper = tok('--print-paper', 'white'), rule = tok('--print-rule', 'gray'), muted = tok('--print-muted', 'black');
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.title = 'Print sheet';
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    const el = (tag, text, parent) => { const e = doc.createElement(tag); if (text != null) e.textContent = String(text); if (parent) parent.appendChild(e); return e; };
    doc.title = `${w.ti || 'Results'} - results`;
    const st = el('style', `
      @page { margin: 14mm; }
      html, body { background: ${paper}; color: ${ink}; }
      body { font: 11pt/1.35 system-ui, sans-serif; margin: 0; }
      h1 { font-size: 16pt; margin: 0 0 2pt; }
      p.sub { margin: 0 0 10pt; color: ${muted}; }
      table { border-collapse: collapse; width: 100%; font-size: 10pt; }
      th, td { border: 0.6pt solid ${rule}; padding: 3pt 5pt; text-align: center; }
      th { font-weight: 700; }
      td.who, th.who { text-align: left; }
      tr { break-inside: avoid; }
      h2 { font-size: 12pt; margin: 14pt 0 4pt; }
      ol { margin: 0; padding-left: 16pt; }
    `, doc.head);
    st.media = 'all';
    const part = this._wires.length > 1 ? ` (part ${this._part + 1} of ${this._wires.length})` : '';
    el('h1', `${w.ti || 'Results'}${part}`, doc.body);
    el('p', `Results printed ${fmtDate(Date.now())}. ${lines.length} student${lines.length === 1 ? '' : 's'}. ${this._mode === 'latest' ? 'Latest try' : 'Best try'} shown. Checked on the students' phones: treat like notebook homework.`, doc.body).className = 'sub';
    const t = el('table', null, doc.body);
    const hr = el('tr', null, el('thead', null, t));
    el('th', 'Name', hr).className = 'who';
    ['Roll', 'Score', '%', 'Try'].forEach((h) => el('th', h, hr));
    for (let q = 0; q < n; q++) el('th', `Q${q + 1}`, hr);
    const tb = el('tbody', null, t);
    for (const l of lines) {
      const tr = el('tr', null, tb);
      el('td', l.name, tr).className = 'who';
      el('td', l.roll || '-', tr);
      el('td', `${num(l.score)} / ${num(l.max)}`, tr);
      el('td', num(l.percent), tr);
      el('td', l.tries > 1 ? `${l.row.try} of ${l.tries}` : String(l.row.try), tr);
      for (let q = 0; q < n; q++) el('td', l.cells[q] ? l.cells[q].text : '', tr);
    }
    if (missed.length) {
      el('h2', 'Most missed', doc.body);
      const ol = el('ol', null, doc.body);
      for (const m of missed) el('li', `Q${m.n}: ${num(m.percent)}% did not get full marks (${m.missed} of ${m.total}). ${this._qText(m.q, m.text)}`, ol);
    }
    const done = () => setTimeout(() => frame.remove(), 1000);
    frame.contentWindow.addEventListener('afterprint', done);
    frame.contentWindow.focus();
    frame.contentWindow.print();
    if (!('onafterprint' in frame.contentWindow)) done();
  }

  /* ------------------------------------------------------------ render */

  /** The paste/scan form: inline while there are no slips, else in the "Add more slips" modal. */
  _renderIntake() {
    const scan = canScan();
    return html`<section class="card intake" aria-labelledby="in-h">${this._intakeBody(scan, false)}</section>`;
  }

  _intakeBody(scan, inModal) {
    return html`
      ${inModal ? '' : html`<h3 id="in-h" class="row-title">Add result slips</h3>`}
      <p class="lede">Paste the slips your students sent, any number at once: a whole WhatsApp chat export works. Slips already here are skipped.</p>
      <textarea data-f="slips" aria-label="Pasted result slips" .value=${this._paste} @input=${(e) => { this._paste = e.target.value; }} placeholder="CoAuthor result slip 1&#10;Assignment: ...&#10;Student: ..."></textarea>
      <div class="actions" style="margin-top: var(--space-3)">
        <button class="btn-3d btn-primary btn-sm" data-act="add-slips" ?disabled=${!this._paste.trim()} @click=${() => this._onPaste()}>${iconClipboard}<span>Add slips</span></button>
        ${scan ? html`<button class="btn-3d btn-secondary btn-sm" data-act="scan" @click=${() => { this._adding = false; this._startScan(); }}>Scan slip QR codes</button>` : ''}
      </div>
      ${scan ? '' : html`<p class="hint" data-hint="camera">To scan in class, open the phone's own camera app and point it at the slip's QR code: the slip opens in CoAuthor and is added here.</p>`}
      ${this._msg ? html`<p class="msg" role="status" data-msg>${this._msg}</p>` : ''}`;
  }

  _renderAddModal() {
    if (!this._adding) return '';
    return html`<dialog class="modal" aria-labelledby="add-h" @cancel=${(e) => { e.preventDefault(); this._adding = false; }}>
      <div class="modal-head"><h2 id="add-h">Add more slips</h2>
        <button class="icon-only" aria-label="Close" @click=${() => { this._adding = false; }}>${iconClose}</button></div>
      <div class="modal-body intake-body">${this._intakeBody(canScan(), true)}</div>
      <div class="modal-foot"><button class="btn-3d btn-secondary btn-sm" @click=${() => { this._adding = false; }}>Cancel</button></div>
    </dialog>`;
  }

  /** One line over the table: how many, class average, what needs a look. */
  _summary(lines) {
    const avg = lines.length ? Math.round(lines.reduce((a, l) => a + (Number(l.percent) || 0), 0) / lines.length) : 0;
    const flagged = lines.filter((l) => l.conflict || l.codeOk === false).length;
    return html`<div class="summary" data-s="summary">
      <p class="stats"><strong>${lines.length} student${lines.length === 1 ? '' : 's'}</strong>, class average <strong>${avg}%</strong>${flagged ? html`, <strong>${flagged}</strong> to check` : ''}.</p>
      <button class="btn-3d btn-primary btn-sm" data-act="add-more" @click=${() => { this._msg = ''; this._adding = true; }}>${iconClipboard}<span>Add more slips</span></button>
    </div>
    ${this._msg && !this._adding ? html`<p class="msg" role="status" data-msg style="margin: 0 0 var(--space-4)">${this._msg}</p>` : ''}`;
  }

  _renderConflicts(mine) {
    const groups = new Map();
    for (const r of mine) {
      const k = baseKey(r);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
    const bad = [...groups.values()].filter((g) => g.length > 1);
    if (!bad.length) return '';
    return bad.map((g) => html`<div class="conflict" role="alert" data-conflict>
      <strong>Two different slips for ${g[0].name}, try ${g[0].try}.</strong> Keep one.
      <ul>${g.map((r) => html`<li>
        <span>${num(scoreOf(r))} / ${num(maxOf(r))}, code ${r.code || '-'}${r.codeOk === false ? ' (does not match)' : ''}, received ${fmtDate(r.receivedAt)}</span>
        <button class="link-btn" data-act="keep" @click=${() => this._keep(r.slipKey)}>Keep this one</button>
      </li>`)}</ul>
    </div>`);
  }

  _renderTable(lines, n) {
    if (!lines.length) {
      return html`<div class="empty"><strong>No slips yet</strong>
        When students finish, they tap "Send on WhatsApp" (or Copy) and send you a result slip. Paste the slips above.</div>`;
    }
    return html`<div class="tbl-wrap"><table data-t="roll">
      <thead><tr>
        <th class="who" scope="col">Name</th><th scope="col">Roll</th><th scope="col">Score</th><th scope="col">%</th><th scope="col">Try</th>
        ${Array.from({ length: n }, (_, q) => html`<th scope="col">Q${q + 1}</th>`)}
      </tr></thead>
      <tbody>${lines.map((l) => html`<tr data-key=${l.key}>
        <td class="who"><span class="name">${l.name}</span>
          <span class="flags">
            ${l.tries > 1 ? html`<span class="flag info" data-flag="tries">${l.tries} tries</span>` : ''}
            ${l.conflict ? html`<span class="flag warn" data-flag="conflict">two different slips</span>` : ''}
            ${l.codeOk === false ? html`<span class="flag bad" data-flag="code">check code does not match: mistyped or changed</span>` : ''}
            <button class="link-btn merge" data-act="merge" aria-label="Merge ${l.name} with another student" @click=${() => { this._mergeFrom = l; }}>Merge...</button>
          </span></td>
        <td>${l.roll || '-'}</td>
        <td>${num(l.score)} / ${num(l.max)}</td>
        <td>${num(l.percent)}</td>
        <td>${l.row.try}</td>
        ${Array.from({ length: n }, (_, q) => {
          const c = l.cells[q];
          if (!c) return html`<td></td>`;
          const label = `Q${q + 1}: ${num(c.m)} of ${num(c.x)}${c.adjusted ? `, your mark (auto ${num(c.auto)})` : ''}`;
          return html`<td class="c-${c.state} ${c.adjusted ? 'adj' : ''}" title=${label} aria-label=${label}>${c.text}</td>`;
        })}
      </tr>`)}</tbody>
    </table></div>`;
  }

  _renderLongs(lines, wire) {
    const qs = (wire.q || []).map((q, i) => (isLongQ(q) ? i : -1)).filter((i) => i >= 0);
    for (const l of lines) for (const k of Object.keys(l.row.longText || {})) { const i = Number(k); if (Number.isInteger(i) && !qs.includes(i) && i < l.cells.length) qs.push(i); }
    if (!qs.length || !lines.length) return '';
    qs.sort((a, b) => a - b);
    return html`<section class="card" aria-labelledby="long-h" data-s="longs">
      <h3 id="long-h" class="row-title">Long answers: your marks</h3>
      <p class="lede">The phone marked these by key points. Change a mark if you disagree (0 to the maximum, steps of 0.5; empty = the phone's mark). The answer text comes from the slip's Details part: the check code does not cover it.</p>
      ${qs.map((q) => html`<h4 class="row-title" style="margin: var(--space-4) 0 var(--space-2)">Q${q + 1}</h4>
        <div class="longs">${lines.filter((l) => l.cells[q]).map((l) => {
          const c = l.cells[q];
          const text = (l.row.longText || {})[q];
          return html`<div class="long" data-long="${l.key}|${q}">
            <div><span class="who">${l.name}${l.roll ? ` (roll ${l.roll})` : ''}</span>
              ${text ? html`<blockquote>${text}</blockquote>` : html`<p class="none">No answer text on this slip.</p>`}</div>
            <label class="mark">
              <span>Phone: ${num(c.auto)} / ${num(c.x)}</span>
              <input type="number" min="0" max=${c.x} step="0.5" inputmode="decimal" aria-label="Your mark for ${l.name}, Q${q + 1}, out of ${num(c.x)}"
                .value=${c.adjusted ? num(c.m) : ''} placeholder=${num(c.auto)}
                @change=${(e) => this._adjust(l.row, q, e.target.value, e.target)}>
              <span>${c.adjusted ? 'your mark, ' : ''}0 to ${num(c.x)}</span>
            </label>
          </div>`;
        })}</div>`)}
    </section>`;
  }

  _renderMissed(wire) {
    const missed = mostMissed(this._slips, wire, 5);
    if (!missed.length) return '';
    return html`<section class="card" aria-labelledby="miss-h" data-s="missed">
      <h3 id="miss-h" class="row-title">Most missed</h3>
      <ol class="missed">${missed.map((m) => html`<li>
        <span class="pct">Q${m.n}: ${num(m.percent)}% did not get full marks</span> (${m.missed} of ${m.total}).
        <span class="qt">${this._qText(m.q, m.text)}</span></li>`)}</ol>
    </section>`;
  }

  _renderMergeModal(lines) {
    const from = this._mergeFrom;
    if (!from) return '';
    const others = lines.filter((l) => l.key !== from.key);
    return html`<dialog class="modal" aria-labelledby="mg-h" @cancel=${(e) => { e.preventDefault(); this._mergeFrom = null; }}>
      <div class="modal-head"><h2 id="mg-h">Merge "${from.name}" with...</h2>
        <button class="icon-only" aria-label="Close" @click=${() => { this._mergeFrom = null; }}>${iconClose}</button></div>
      <div class="modal-body">
        <p class="lede">Pick the same student under another spelling. Their slips join; the name you pick is kept.</p>
        ${others.length ? html`<ul class="merge-list">${others.map((o) => html`<li>
          <button class="link-btn" data-act="merge-to" @click=${() => this._merge(from, o)}>${o.name}${o.roll ? ` (roll ${o.roll})` : ''}</button></li>`)}</ul>`
          : html`<p class="muted-note">There is no other student to merge with.</p>`}
      </div>
      <div class="modal-foot"><button class="btn-3d btn-secondary btn-sm" @click=${() => { this._mergeFrom = null; }}>Cancel</button></div>
    </dialog>`;
  }

  _renderScanModal() {
    if (!this._scan) return '';
    return html`<dialog class="modal" aria-labelledby="sc-h" @cancel=${(e) => { e.preventDefault(); this._stopScan(); }}>
      <div class="modal-head"><h2 id="sc-h">Scan slip QR codes</h2>
        <button class="icon-only" aria-label="Stop" @click=${() => this._stopScan()}>${iconClose}</button></div>
      <div class="modal-body scan-box">
        <video class="scan" playsinline muted></video>
        <p class="msg" role="status">${this._scan.status}</p>
      </div>
      <div class="modal-foot"><button class="btn-3d btn-primary btn-sm" data-act="stop-scan" @click=${() => this._stopScan()}>Stop</button></div>
    </dialog>`;
  }

  render() {
    const back = html`<nav class="crumbs">
      <a class="link-btn" href="#/teach">${iconArrowLeft}<span>All assignments</span></a>
      ${this._row ? html`<a class="link-btn" href="#/teach/edit/${encodeURIComponent(this._row.assignmentId)}">Open the assignment</a>` : ''}
    </nav>`;
    if (!this._loaded) return html`${back}<p class="muted-note">Reading the results...</p>`;
    const w = this._wire;
    const lines = table(this._slips, w, { mode: this._mode });
    const mine = this._slips.filter((r) => r.assignmentId === w.id);
    const n = Math.max((w.q || []).length, lines.reduce((a, l) => Math.max(a, l.cells.length), 0));
    const title = w.ti || this._row?.title || 'Assignment';
    return html`
      ${back}
      <section class="section">
        <div class="section-head"><div>
          <p class="kicker">Results</p>
          <h2>${title}</h2>
          <p class="lede">${this._row ? `${n} question${n === 1 ? '' : 's'}${w.by ? `, from ${w.by}` : ''}. ` : 'This assignment is not on this phone; its slips are kept under its own id. '}${lines.length} student${lines.length === 1 ? '' : 's'} so far.</p>
        </div></div>
        ${this._err ? html`<div class="error-list" role="alert">${this._err}</div>` : ''}
        ${mine.length ? this._summary(lines) : this._renderIntake()}
        ${this._wires.length > 1 ? html`<div class="chips" role="group" aria-label="Part" style="margin-bottom: var(--space-3)">
          ${this._wires.map((pw, i) => html`<button class="chip" aria-pressed=${String(i === this._part)} @click=${() => { this._part = i; }}>Part ${i + 1}</button>`)}</div>` : ''}
        ${this._renderConflicts(mine)}
        ${this._renderMissed(w)}
        <div class="bar">
          <div class="chips" role="group" aria-label="Which try to show">
            <button class="chip" data-mode="best" aria-pressed=${String(this._mode === 'best')} @click=${() => { this._mode = 'best'; }}>Best try</button>
            <button class="chip" data-mode="latest" aria-pressed=${String(this._mode === 'latest')} @click=${() => { this._mode = 'latest'; }}>Latest try</button>
          </div>
          <div class="actions">
            <button class="link-btn" data-act="csv" ?disabled=${!mine.length} @click=${() => this._csv()}>${iconDownload}<span>Download CSV</span></button>
            <button class="link-btn" data-act="print" ?disabled=${!lines.length} @click=${() => this._print()}>${iconPrint}<span>Print</span></button>
          </div>
        </div>
        ${this._renderTable(lines, n)}
      </section>
      ${this._renderLongs(lines, w)}
      ${this._renderMergeModal(lines)}
      ${this._renderAddModal()}
      ${this._renderScanModal()}
    `;
  }
}

if (!customElements.get('teach-results')) customElements.define('teach-results', TeachResults);
