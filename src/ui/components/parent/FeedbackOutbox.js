import { LitElement, html, css } from 'lit';
import * as Feedback from '../../../core/FeedbackService.js';
import { CourseSourceManager } from '../../../core/CourseSourceManager.js';
import { loadCourseManifest } from '../../../core/courseManifest.js';
import { tr, trn } from '../../../core/i18nProvider.js';
import { showConfirm } from '../dialogs.js';
import { btn3dStyles } from '../../sharedStyles.js';
import { parentStyles } from './parentStyles.js';
import { kindLabel, openSlideFeedback } from '../SlideFeedbackSheet.js';
import { iconSend, iconCopy, iconMail, iconTrash, iconClose, iconDownload, iconShare, iconPlus, iconArrowLeft } from '../../icons/uiIcons.js';
import { ENGINE_VERSION } from '../../../core/engineVersion.js';

/**
 * <feedback-outbox .profile>: the learner's flagged slides (W4), grouped by
 * course, for a grown-up to send on. Nothing leaves the device by itself:
 *   Send on GitHub  one new-issue tab per URL chunk (FeedbackService.
 *                   buildIssueUrls), then the items are marked sent 'github'
 *   Copy as text    clipboard, then "mark as sent?" ('copy')
 *   Email           mailto: to the course author, then "mark as sent?" ('email')
 *   Send as a file  (Q-131) a feedback pack: one .html file with the notes
 *                   and their pictures (FeedbackService.buildPack). First a
 *                   check step shows every picture with a remove button,
 *                   then Share (Web Share with files, only where
 *                   navigator.canShare({files}) says yes: HTTPS) or Save
 *                   (a download; the plain-HTTP LAN path), then 'file'.
 *                   One course, or every course at once.
 * GitHub needs a route (manifest.repository.issues or a github.io source);
 * Email needs an author address. Copy and the file always work.
 * "Add a general comment" opens the flag sheet for a course-level note.
 * Pictures show as data: URLs (the app CSP has no blob: images).
 * All text renders through Lit bindings (escaped); never innerHTML.
 * Fires 'outbox-changed' {detail:{waiting}} after every load.
 */
export class FeedbackOutbox extends LitElement {
  static properties = {
    profile: { type: Object },
    _groups: { state: true },
    _showDone: { state: true },
    _busy: { state: true },
    _msg: { state: true },
    _thumbs: { state: true },
    _pack: { state: true },
  };

  static styles = [btn3dStyles, parentStyles, css`
    :host { display: block; }
    .empty { margin: 0; color: var(--text-muted); font-size: 0.92rem; line-height: 1.5; }
    .group + .group { margin-top: var(--space-5); }
    .g-head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-2) var(--space-3); flex-wrap: wrap; margin-bottom: var(--space-3); }
    .g-head h3 { overflow-wrap: anywhere; }
    .g-count { font-size: 0.82rem; color: var(--text-muted); }
    .items { list-style: none; margin: 0 0 var(--space-3); padding: 0; display: grid; gap: var(--space-2); }
    .item {
      border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-md);
      background: var(--bg-base);
      padding: var(--space-3);
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: var(--space-1) var(--space-2);
    }
    .item.done { opacity: 0.7; }
    .i-top { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; min-width: 0; }
    .kind {
      font-family: var(--font-ui);
      font-weight: var(--fw-heavy);
      font-size: 0.75rem;
      padding: 3px 10px;
      border-radius: var(--radius-pill);
      border: var(--rule-w) solid var(--border-color);
      background: var(--bg-surface);
      box-shadow: var(--lip) var(--lip-color);
      color: var(--text-main);
    }
    .where { font-size: 0.8rem; color: var(--text-muted); overflow-wrap: anywhere; min-width: 0; }
    .excerpt { grid-column: 1 / -1; margin: 0; font-size: 0.85rem; color: var(--text-soft); border-left: 3px solid var(--border-hover); padding-left: var(--space-2); overflow-wrap: anywhere; }
    .text { grid-column: 1 / -1; margin: 0; font-size: 0.92rem; line-height: 1.45; overflow-wrap: anywhere; white-space: pre-wrap; }
    .status { grid-column: 1 / -1; font-size: 0.78rem; color: var(--text-muted); }
    .i-actions { display: flex; gap: 2px; align-items: flex-start; }
    .icon-act {
      display: inline-grid;
      place-items: center;
      width: 40px;
      height: 40px;
      border: none;
      border-radius: var(--radius-sm);
      background: none;
      color: var(--text-muted);
      cursor: pointer;
    }
    .icon-act:hover { background: var(--bg-panel); color: var(--text-main); }
    .icon-act.danger:hover { color: var(--error-text); }
    .icon-act:focus-visible { outline: var(--focus-ring); outline-offset: -2px; }
    .send { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .send .btn-3d { gap: var(--space-2); }
    .route-note { margin: var(--space-2) 0 0; font-size: 0.8rem; color: var(--text-muted); line-height: 1.4; }
    .msg { margin: 0 0 var(--space-4); padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); background: var(--info-bg); color: var(--info-text); font-size: 0.86rem; }
    .toggle { margin-top: var(--space-5); background: none; border: none; padding: 8px 0; color: var(--primary-text); font: inherit; font-weight: var(--fw-heavy); font-size: 0.88rem; cursor: pointer; min-height: 44px; }
    .toggle:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    .thumbs { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: var(--space-2); margin-top: var(--space-1); }
    .thumb { position: relative; margin: 0; border-radius: var(--radius-sm); border: var(--rule-w) solid var(--border-color); background: var(--bg-panel); overflow: hidden; width: 96px; height: 72px; }
    .thumb img { display: block; width: 100%; height: 100%; object-fit: cover; }
    .check .thumb { width: min(100%, 300px); height: auto; aspect-ratio: auto; }
    .check .thumb img { height: auto; max-height: 260px; object-fit: contain; }
    .thumb .rm {
      position: absolute; top: 4px; right: 4px;
      width: 36px; height: 36px;
      display: grid; place-items: center;
      border-radius: var(--radius-pill);
      border: var(--rule-w) solid var(--border-color);
      background: var(--bg-surface);
      color: var(--text-main);
      box-shadow: var(--lip) var(--lip-color);
      cursor: pointer;
    }
    .thumb .rm:hover { color: var(--error-text); }
    .thumb .rm:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    .pic-count { font-size: 0.78rem; color: var(--text-muted); }
    .general { margin-top: var(--space-3); }
    .link-act { background: none; border: none; padding: 8px 0; min-height: 44px; display: inline-flex; align-items: center; gap: var(--space-1); color: var(--primary-text); font: inherit; font-weight: var(--fw-heavy); font-size: 0.88rem; cursor: pointer; }
    .link-act:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    .all { margin: 0 0 var(--space-4); padding: var(--space-3); border-radius: var(--radius-md); border: var(--rule-w) dashed var(--border-hover); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2); }
    .all p { margin: 0; font-size: 0.88rem; color: var(--text-soft); }
    .check h3 { margin: 0 0 var(--space-2); }
    .check h3:focus { outline: none; }
    .check .lede { margin: 0 0 var(--space-3); font-size: 0.9rem; line-height: 1.5; color: var(--text-soft); }
    .warn { margin: 0 0 var(--space-3); padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); background: var(--warn-bg); color: var(--warn-text); font-size: 0.86rem; line-height: 1.45; }
    .check-list { list-style: none; margin: 0 0 var(--space-4); padding: 0; display: grid; gap: var(--space-3); }
    .check-list > li { border-bottom: var(--rule-w) solid var(--border-color); padding-bottom: var(--space-3); }
    .check-list .where { display: block; margin-top: 2px; }
    .check-list .text { margin-top: var(--space-1); }
    .size { font-size: 0.8rem; color: var(--text-muted); margin: 0 0 var(--space-3); }
    @media (max-width: 600px) {
      .send .btn-3d { flex: 1 1 auto; }
      .check .thumb { width: 100%; }
    }
  `];

  constructor() {
    super();
    this.profile = null;
    this._groups = null;
    this._showDone = false;
    this._busy = false;
    this._msg = '';
    this._thumbs = new Map(); // feedbackId -> [data: URL]
    this._pack = null;        // { key, title, rows, file, built, email }
  }

  updated(changed) {
    if (changed.has('profile')) this._load();
  }

  get _pid() { return this.profile?.profileId || null; }

  async _load() {
    if (!this._pid) { this._groups = []; return; }
    let rows = [];
    try { rows = await Feedback.list(this._pid); } catch (e) { console.error('Outbox load failed:', e); }
    rows.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    let sources = [];
    try { sources = await CourseSourceManager.listSources(); } catch { /* local only */ }
    const groups = [];
    for (const [bundleId, items] of Feedback.groupOutbox(rows)) {
      const manifest = bundleId ? await loadCourseManifest(bundleId) : null;
      const source = sources.find((s) => s.bundleId === bundleId);
      const route = Feedback.routeFor(manifest || source?.manifest, source?.sourceUrl || '');
      const t = manifest?.title || source?.manifest?.title;
      const title = (typeof t === 'string' ? t : t?.en) || bundleId || tr('outbox.other_course', 'Other');
      groups.push({ bundleId, title, route, items });
    }
    this._groups = groups;
    await this._loadThumbs(rows);
    const waiting = rows.filter((r) => r.status === 'draft').length;
    this.dispatchEvent(new CustomEvent('outbox-changed', { detail: { waiting }, bubbles: true, composed: true }));
  }

  _say(text) { this._msg = text; }

  /** Data URLs for every stored picture (rows from an old backup have none). */
  async _loadThumbs(rows) {
    const map = new Map();
    for (const r of rows) {
      const shots = Feedback.cleanShots(r.shots);
      if (!shots.length) continue;
      const urls = [];
      for (const s of shots) {
        try { urls.push({ url: await Feedback.blobToDataUrl(s.blob), w: s.w, h: s.h }); } catch (e) { console.warn('Picture unreadable:', e); }
      }
      map.set(r.feedbackId, urls);
    }
    this._thumbs = map;
  }

  async _removeShot(it, index) {
    await this._run(async () => {
      const shots = Feedback.cleanShots(it.shots).filter((_, i) => i !== index);
      await Feedback.setShots(this._pid, it.feedbackId, shots);
      await this._load();
      if (this._pack) await this._buildPack(this._pack.key);
    });
  }

  /* ---- Feedback pack (send as a file) ---- */

  _packLabels() {
    const kinds = {};
    for (const k of Feedback.KINDS) kinds[k] = kindLabel(k);
    return {
      title: tr('pack.title', 'Course feedback'),
      intro: tr('pack.intro', 'Feedback on a CoAuthor course, saved from the app. It holds no learner names. Open it in any browser.'),
      forAuthor: tr('pack.for_author', 'For the author: run tools/feedback-inbox.mjs on this file to get items.md and the pictures.'),
      course: tr('pack.course', 'Course'),
      lesson: tr('pack.lesson', 'Lesson'),
      slide: tr('outbox.slide', 'slide {n}', { n: '{n}' }),
      step: tr('outbox.step', 'step {n}', { n: '{n}' }),
      wholeLesson: tr('outbox.whole_lesson', 'whole lesson'),
      wholeCourse: tr('outbox.whole_course', 'Whole course'),
      pictures: tr('pack.pictures', 'Pictures'),
      context: tr('pack.context', 'Seen in'),
      markdown: tr('pack.markdown', 'Same feedback as Markdown (select all and copy)'),
      dropped: tr('pack.dropped', '{n} picture(s) left out to keep the file small.', { n: '{n}' }),
      noCourse: tr('outbox.other_course', 'Other'),
      kinds,
    };
  }

  /** key: a bundleId ('' for none) or '*' for every course. Builds the File
   *  now, before any click, so Share runs straight from the button press. */
  async _buildPack(key) {
    const groups = (this._groups || []).filter((g) => key === '*' || g.bundleId === key);
    const rows = groups.flatMap((g) => g.items.filter((i) => i.status === 'draft'));
    if (!rows.length) { this._pack = null; return; }
    const shots = {};
    for (const r of rows) {
      const t = this._thumbs.get(r.feedbackId);
      if (t?.length) shots[r.feedbackId] = t.map((x) => ({ dataUrl: x.url, w: x.w, h: x.h }));
    }
    const built = Feedback.buildPack({
      rows,
      courseTitles: Object.fromEntries(groups.map((g) => [g.bundleId, g.title])),
      shots,
      labels: this._packLabels(),
      engineVersion: ENGINE_VERSION,
    });
    const file = new File([built.html], built.filename, { type: 'text/html' });
    let canShare = false;
    try { canShare = typeof navigator.share === 'function' && !!navigator.canShare?.({ files: [file] }); } catch { canShare = false; }
    const emails = [...new Set(groups.map((g) => g.route.email).filter(Boolean))];
    this._pack = {
      key,
      title: key === '*' ? tr('outbox.all_courses', 'All courses') : groups[0]?.title || '',
      rows, file, built, canShare, email: emails.length === 1 ? emails[0] : '',
    };
  }

  _openPack(key) {
    return this._run(async () => {
      await this._buildPack(key);
      await this.updateComplete;
      this.shadowRoot.querySelector('.check h3')?.focus?.();
    });
  }

  _closePack() { this._pack = null; }

  async _sharePack() {
    const p = this._pack;
    if (!p || this._busy) return;
    this._busy = true;
    this._msg = '';
    try {
      // Called directly from the click: the File was built beforehand.
      await navigator.share({ files: [p.file], title: p.file.name });
      await Feedback.markSent(this._pid, p.rows.map((r) => r.feedbackId), 'file');
      this._pack = null;
      this._say(tr('outbox.shared', 'Shared. The notes are marked as sent.'));
      await this._load();
    } catch (e) {
      if (e?.name === 'AbortError') return; // the person closed the share sheet
      console.warn('Share failed, saving instead:', e);
      this._busy = false;
      await this._savePack();
      return;
    } finally {
      this._busy = false;
    }
  }

  async _savePack() {
    const p = this._pack;
    if (!p || this._busy) return;
    await this._run(async () => {
      const url = URL.createObjectURL(p.file);
      const a = document.createElement('a');
      a.href = url;
      a.download = p.file.name;
      a.rel = 'noopener';
      a.hidden = true;
      // Inside this component: the parent dialog makes the rest of the page inert.
      this.shadowRoot.appendChild(a);
      a.click();
      a.remove();
      // Revoking at once can cancel the download in Firefox.
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      const how = p.email
        ? tr('outbox.file_how_email', 'Saved "{file}" (in Downloads). Attach this file in WhatsApp or email to {email}.', { file: p.file.name, email: p.email })
        : tr('outbox.file_how', 'Saved "{file}" (in Downloads). Attach this file in WhatsApp or an email to the course author.', { file: p.file.name });
      this._say(how);
      const ids = p.rows.map((r) => r.feedbackId);
      const yes = await showConfirm(`${how} ${tr('outbox.mark_q', 'Mark these as sent?')}`, tr('outbox.mark_t', 'Mark as sent'), tr('outbox.mark_yes', 'Mark sent'), tr('outbox.mark_no', 'Not yet'));
      if (yes) { await Feedback.markSent(this._pid, ids, 'file'); this._pack = null; await this._load(); }
    });
  }

  async _addGeneral(bundleId) {
    if (this._busy) return;
    const courses = (this._groups || []).filter((g) => g.bundleId).map((g) => ({ bundleId: g.bundleId, title: g.title }));
    try {
      const { CourseSourceManager: CSM } = await import('../../../core/CourseSourceManager.js');
      for (const s of await CSM.listSources()) {
        if (s.bundleId && !courses.some((c) => c.bundleId === s.bundleId)) {
          const t = s.manifest?.title;
          courses.push({ bundleId: s.bundleId, title: (typeof t === 'string' ? t : t?.en) || s.bundleId });
        }
      }
    } catch { /* local only */ }
    const row = await openSlideFeedback({ profileId: this._pid, general: true, bundleId: bundleId || courses[0]?.bundleId || null, courses: bundleId ? [] : courses });
    if (row) { this._say(tr('outbox.general_saved', 'Comment saved.')); await this._load(); }
  }

  async _sendGithub(g, drafts) {
    const chunks = Feedback.buildIssueUrls(g.route.github, drafts);
    const sentIds = [];
    let blocked = 0;
    for (const c of chunks) {
      const w = window.open(c.url, '_blank');
      if (!w) { blocked++; continue; }
      try { w.opener = null; } catch { /* cross-origin */ }
      sentIds.push(...c.items.map((i) => i.feedbackId));
    }
    if (sentIds.length) await Feedback.markSent(this._pid, sentIds, 'github');
    this._say(blocked
      ? trn('outbox.blocked', blocked, 'Your browser blocked 1 tab. Press Send again for the rest.', 'Your browser blocked {n} tabs. Press Send again for the rest.')
      : trn('outbox.opened', chunks.length, 'Opened a GitHub page. Check it and press Submit there.', 'Opened {n} GitHub pages. Check each one and press Submit there.'));
    await this._load();
  }

  async _copyText(text) {
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
    } catch { /* fall back below: plain-http LAN has no clipboard API */ }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    // Inside the open modal so the copy is not blocked by inertness.
    this.shadowRoot.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }

  async _askMarkSent(ids, via, lead) {
    const yes = await showConfirm(`${lead} ${tr('outbox.mark_q', 'Mark these as sent?')}`, tr('outbox.mark_t', 'Mark as sent'), tr('outbox.mark_yes', 'Mark sent'), tr('outbox.mark_no', 'Not yet'));
    if (yes) { await Feedback.markSent(this._pid, ids, via); await this._load(); }
  }

  async _copy(g, drafts) {
    const ok = await this._copyText(`${g.title}\n\n${Feedback.buildPlainText(drafts)}`);
    if (!ok) { this._say(tr('outbox.copy_fail', 'Could not copy on this browser.')); return; }
    await this._askMarkSent(drafts.map((i) => i.feedbackId), 'copy', tr('outbox.copied', 'Copied.'));
  }

  async _email(g, drafts) {
    const url = Feedback.buildMailto(g.route.email, drafts);
    if (!url) return;
    window.location.href = url;
    await this._askMarkSent(drafts.map((i) => i.feedbackId), 'email', tr('outbox.mailed', 'Your mail app should have opened.'));
  }

  async _run(fn) {
    if (this._busy) return;
    this._busy = true;
    this._msg = '';
    try { await fn(); } catch (e) { console.error('Outbox action failed:', e); this._say(tr('outbox.error', 'Something went wrong. Please try again.')); }
    finally { this._busy = false; }
  }

  async _dismiss(it) { await this._run(async () => { await Feedback.dismiss(this._pid, it.feedbackId); await this._load(); }); }

  async _delete(it) {
    const yes = await showConfirm(tr('outbox.delete_q', 'Delete this note for good?'), tr('outbox.delete_t', 'Delete'), tr('outbox.delete_yes', 'Delete'), tr('outbox.delete_no', 'Keep'));
    if (yes) await this._run(async () => { await Feedback.remove(this._pid, it.feedbackId); await this._load(); });
  }

  /** "<lesson title> \u00b7 slide N \u00b7 step M". Rows saved before
   *  lessonTitle/slideNumber existed fall back to the raw ids; the ids
   *  always stay in the issue body for the author. */
  _where(it) {
    const scope = Feedback.scopeOf(it);
    if (scope === 'course') return tr('outbox.whole_course', 'Whole course');
    if (scope === 'lesson') {
      const l = it.lessonTitle || String(it.lessonId || '').replace(/^lessons\//, '').replace(/\.json$/, '');
      return [l, tr('outbox.whole_lesson', 'whole lesson')].filter(Boolean).join(' \u00b7 ');
    }
    const lesson = it.lessonTitle || String(it.lessonId || '').replace(/^lessons\//, '').replace(/\.json$/, '');
    const slide = Number.isInteger(it.slideNumber)
      ? tr('outbox.slide', 'slide {n}', { n: it.slideNumber })
      : it.blockId || String(it.blockRef || '').split('/').pop()?.replace(/\.json$/, '') || '';
    const beat = Number.isInteger(it.beatIndex) ? tr('outbox.step', 'step {n}', { n: it.beatIndex + 1 }) : '';
    return [lesson, slide, beat].filter(Boolean).join(' \u00b7 ');
  }

  _date(iso) {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }

  /** Re-post one note through the same route the group's Send buttons use:
   *  GitHub when the course has an issues page, else email, else copy. */
  _repost(g, it) {
    if (g.route.github) return this._run(() => this._sendGithub(g, [it]));
    if (g.route.email) return this._run(() => this._email(g, [it]));
    return this._run(() => this._copy(g, [it]));
  }

  _item(g, it) {
    const done = it.status !== 'draft';
    const via = { github: 'GitHub', email: tr('outbox.via_email', 'email'), copy: tr('outbox.via_copy', 'copied text'), file: tr('outbox.via_file', 'feedback file') }[it.sentVia] || '';
    const pics = this._thumbs.get(it.feedbackId) || [];
    return html`
      <li class="item ${done ? 'done' : ''}">
        <div class="i-top">
          <span class="kind">${kindLabel(it.kind)}</span>
          <span class="where">${this._where(it)}</span>
        </div>
        <div class="i-actions">
          ${done ? '' : html`<button class="icon-act" title="${tr('outbox.dismiss', 'Dismiss')}" aria-label="${tr('outbox.dismiss', 'Dismiss')}" ?disabled="${this._busy}" @click="${() => this._dismiss(it)}">${iconClose}</button>`}
          <button class="icon-act" title="${tr('outbox.repost', 'Post again')}" aria-label="${tr('outbox.repost', 'Post again')}" ?disabled="${this._busy}" @click="${() => this._repost(g, it)}">${iconSend}</button>
          <button class="icon-act danger" title="${tr('outbox.delete', 'Delete')}" aria-label="${tr('outbox.delete', 'Delete')}" ?disabled="${this._busy}" @click="${() => this._delete(it)}">${iconTrash}</button>
        </div>
        ${it.beatExcerpt ? html`<p class="excerpt">${it.beatExcerpt}${it.beatExcerpt.length >= Feedback.MAX_EXCERPT ? '...' : ''}</p>` : ''}
        ${it.text ? html`<p class="text">${it.text}</p>` : ''}
        ${pics.length ? this._thumbRow(it, pics, done) : ''}
        <div class="status">${it.status === 'sent'
          ? tr('outbox.sent_on', 'Sent {date} by {via}', { date: this._date(it.sentAt), via })
          : it.status === 'dismissed'
            ? tr('outbox.dismissed', 'Dismissed')
            : tr('outbox.flagged_on', 'Flagged {date}', { date: this._date(it.createdAt) })}</div>
      </li>`;
  }

  /** Every picture with a remove button: the privacy check (F6). */
  _thumbRow(it, pics, readOnly = false) {
    return html`<div class="thumbs" role="group" aria-label="${tr('outbox.pictures', 'Pictures')}">
      ${pics.map((p, i) => html`<figure class="thumb">
        <img src="${p.url}" alt="${tr('feedback.sheet.picture_n', 'Picture {n}', { n: i + 1 })}" width="${p.w || 96}" height="${p.h || 72}">
        ${readOnly ? '' : html`<button class="rm" title="${tr('outbox.remove_picture', 'Remove picture')}" aria-label="${tr('feedback.sheet.remove_picture', 'Remove picture {n}', { n: i + 1 })}" ?disabled="${this._busy}" @click="${() => this._removeShot(it, i)}">${iconClose}</button>`}
      </figure>`)}
    </div>`;
  }

  /** The check step before a pack leaves: what, where, every picture. */
  _check() {
    const p = this._pack;
    const n = p.rows.length;
    const pics = p.built.data.shots.length;
    const kb = Math.max(1, Math.round(p.file.size / 1024));
    return html`
      <section class="check" aria-labelledby="pk-h">
        <button class="link-act" @click="${() => this._closePack()}">${iconArrowLeft} ${tr('outbox.back', 'Back to the list')}</button>
        <h3 id="pk-h" tabindex="-1">${tr('outbox.check_title', 'Check before sending: {course}', { course: p.title })}</h3>
        <p class="lede">${trn('outbox.check_lede', n, 'One note goes into one file that opens in any browser. Send it in WhatsApp, email or any app.', '{n} notes go into one file that opens in any browser. Send it in WhatsApp, email or any app.')}</p>
        ${pics ? html`<p class="warn" role="note">${tr('outbox.check_pictures', 'Check your pictures: a screenshot can show a name or other private things. Remove any you do not want to send.')}</p>` : ''}
        <ul class="check-list">${p.rows.map((it) => {
          const t = this._thumbs.get(it.feedbackId) || [];
          return html`<li>
            <span class="kind">${kindLabel(it.kind)}</span>
            <span class="where">${this._where(it)}</span>
            ${it.text ? html`<p class="text">${it.text}</p>` : ''}
            ${t.length ? this._thumbRow(it, t) : ''}
          </li>`;
        })}</ul>
        <p class="size">${tr('outbox.file_size', '{name}, {kb} KB, {pics} pictures. No learner names.', { name: p.file.name, kb, pics })}
          ${p.built.dropped ? tr('outbox.file_dropped', '{n} picture(s) left out to keep the file small.', { n: p.built.dropped }) : ''}</p>
        <div class="send">
          ${p.canShare ? html`<button class="btn-3d btn-primary btn-sm" ?disabled="${this._busy}" @click="${() => this._sharePack()}">${iconShare} ${tr('outbox.share_file', 'Share file')}</button>` : ''}
          <button class="btn-3d ${p.canShare ? 'btn-secondary' : 'btn-primary'} btn-sm" ?disabled="${this._busy}" @click="${() => this._savePack()}">${iconDownload} ${tr('outbox.save_file', 'Save file')}</button>
        </div>
        <p class="route-note">${p.canShare
          ? tr('outbox.share_note', 'Share opens your apps (WhatsApp, Gmail, Drive). Save keeps the file in Downloads.')
          : tr('outbox.save_note', 'Save keeps the file in Downloads. Then attach it in WhatsApp or an email.')}</p>
      </section>`;
  }

  _group(g) {
    const drafts = g.items.filter((i) => i.status === 'draft');
    const shown = this._showDone ? g.items : drafts;
    if (!shown.length) return '';
    return html`
      <section class="group" aria-label="${g.title}">
        <div class="g-head">
          <h3>${g.title}</h3>
          <span class="g-count">${tr('outbox.waiting', '{n} waiting', { n: drafts.length })}</span>
        </div>
        <ul class="items">${shown.map((it) => this._item(g, it))}</ul>
        ${drafts.length ? html`
          <div class="send">
            <button class="btn-3d ${g.route.github ? 'btn-secondary' : 'btn-primary'} btn-sm" ?disabled="${this._busy}" @click="${() => this._openPack(g.bundleId)}">${iconDownload} ${tr('outbox.send_file', 'Send as a file')}</button>
            ${g.route.github ? html`<button class="btn-3d btn-primary btn-sm" ?disabled="${this._busy}" @click="${() => this._run(() => this._sendGithub(g, drafts))}">${iconSend} ${tr('outbox.send_github', 'Send on GitHub')}</button>` : ''}
            <button class="btn-3d btn-secondary btn-sm" ?disabled="${this._busy}" @click="${() => this._run(() => this._copy(g, drafts))}">${iconCopy} ${tr('outbox.copy', 'Copy as text')}</button>
            ${g.route.email ? html`<button class="btn-3d btn-secondary btn-sm" ?disabled="${this._busy}" @click="${() => this._run(() => this._email(g, drafts))}">${iconMail} ${tr('outbox.email', 'Email')}</button>` : ''}
          </div>
          ${g.route.github ? html`<p class="route-note">${tr('outbox.github_note', 'Opens the course page on GitHub with the notes filled in. You need a GitHub account to post.')}</p>`
            : html`<p class="route-note">${g.route.email
              ? tr('outbox.email_note', 'This course has no GitHub page. Email the author, or copy the text and send it your own way.')
              : tr('outbox.copy_note', 'This course lists no GitHub page or email. Copy the text and send it your own way.')}</p>`}
          ${g.route.email && drafts.some((d) => (this._thumbs.get(d.feedbackId) || []).length) ? html`<p class="route-note">${tr('outbox.email_no_pics', 'Email sends the text only, without pictures. Send as a file to include them.')}</p>` : ''}
        ` : ''}
        <div class="general"><button class="link-act" ?disabled="${this._busy}" @click="${() => this._addGeneral(g.bundleId)}">${iconPlus} ${tr('outbox.add_general', 'Add a general comment')}</button></div>
      </section>`;
  }

  render() {
    if (!this._groups) return html`<p class="empty">${tr('outbox.loading', 'Loading...')}</p>`;
    const all = this._groups.flatMap((g) => g.items);
    const waiting = all.filter((i) => i.status === 'draft').length;
    const done = all.length - waiting;
    const waitingGroups = this._groups.filter((g) => g.items.some((i) => i.status === 'draft')).length;
    if (this._pack) {
      return html`${this._msg ? html`<p class="msg" role="status">${this._msg}</p>` : ''}${this._check()}`;
    }
    return html`
      ${this._msg ? html`<p class="msg" role="status">${this._msg}</p>` : ''}
      ${!waiting && !this._showDone ? html`<p class="empty">${tr('outbox.empty', 'Nothing waiting. When a learner flags a slide, it shows up here for you to send to the course author.')}</p>
        <div class="general"><button class="link-act" ?disabled="${this._busy}" @click="${() => this._addGeneral(null)}">${iconPlus} ${tr('outbox.add_general', 'Add a general comment')}</button></div>` : ''}
      ${waitingGroups > 1 ? html`<div class="all"><p>${tr('outbox.all_lede', 'Notes for {n} courses. Send them all in one file?', { n: waitingGroups })}</p>
        <button class="btn-3d btn-secondary btn-sm" ?disabled="${this._busy}" @click="${() => this._openPack('*')}">${iconDownload} ${tr('outbox.send_all_file', 'One file for all')}</button></div>` : ''}
      ${this._groups.map((g) => this._group(g))}
      ${done ? html`<button class="toggle" aria-expanded="${this._showDone ? 'true' : 'false'}" @click="${() => { this._showDone = !this._showDone; }}">
        ${this._showDone ? tr('outbox.hide_done', 'Hide sent and dismissed') : tr('outbox.show_done', 'Show sent and dismissed ({n})', { n: done })}</button>` : ''}
    `;
  }
}
customElements.define('feedback-outbox', FeedbackOutbox);
