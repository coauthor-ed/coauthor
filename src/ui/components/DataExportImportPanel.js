import { LitElement, html, css } from 'lit';
import { ProgressStore } from '../../core/ProgressStore.js';
import { showConfirm } from './dialogs.js';
import { btn3dStyles } from '../sharedStyles.js';
import { iconDownload, iconUpload, iconShare, iconFork } from '../icons/uiIcons.js';
import { SyncFileService } from '../../core/sync/SyncFileService.js';
import { JOINED_IMPORT_STORES, joinAnswerRow } from '../../core/sync/mergeRules.js';
import { TEACHER_STORES } from '../../core/migrations/015-teacher-assignments.js';
import './GuideHelp.js';
import './SyncDevicesPanel.js';

/**
 * <data-export-import-panel> — export/import of a profile's own IndexedDB
 * data (cross-device-sync sprint, Stage 5). Demoted from "migration blocker"
 * to "just a good feature to have" once the deployment decision landed that
 * existing LAN-server progress doesn't need to survive the move — but still
 * worth building, because after that move a single browser profile holds
 * the only copy of a child's work, with no server backing it up.
 *
 * Deliberately plain, uncompressed JSON, download/file-picker only — no
 * automated transport, no merge logic (see the sprint doc's own staged
 * ladder, Stage 7, parked).
 *
 * `courseSources`/`courseSourceAggregators` (TRUST_GATED_STORES below) are
 * exported like everything else, but held back on import behind their own
 * explicit confirmation, separate from the "you already have data on this
 * device" one — restoring a registered remote source hands its own JS the
 * same full IndexedDB access `addSource()`'s existing trust warning already
 * gates, so an import must ask the same question, not silently grant it
 * (see CourseSourceManager.js's own trust-boundary comment, and
 * cross-device-sync-and-public-deployment.md §6.1/§4.8: "suggestion
 * requiring confirmation, never a silent write"). An earlier version of
 * this file dropped these stores entirely instead of gating them, which
 * silently broke restoring any course a parent had actually registered —
 * fixed after a real cross-browser restore surfaced it.
 *
 * Q-104 adds the manual sync route (fallback 4): "Send to another device"
 * and "Merge from another device". Restore overwrites; merge combines, by
 * the per-store rules in core/sync/mergeRules.js, and never deletes. All the
 * logic is in core/sync/SyncFileService.js (invariant 8); this panel only
 * picks files, asks the parent which child is which, and shows counts.
 * The parent area is a menu surface, never mid-lesson; the service also
 * refuses on a lesson, test or practice route.
 *
 * Q-104 step 3 puts <sync-devices-panel> (WebRTC, SyncDevicesPanel.js) above
 * the two file cards; the file route stays as the always-works fallback.
 */
const TRUST_GATED_STORES = ['courseSources', 'courseSourceAggregators'];
export class DataExportImportPanel extends LitElement {
  static styles = [btn3dStyles, css`
    /* Shown inside the parent area's "Backup and restore" dialog. */
    :host { display: block; color: var(--text-main); font-family: var(--font-family); }
    .actions { display: grid; grid-template-columns: 1fr 1fr; gap: var(--space-3); }
    .sync-head { margin: var(--space-5) 0 var(--space-3); font-family: var(--font-heading); font-weight: var(--heading-weight); font-size: 1rem; }
    .or-file { margin: var(--space-4) 0 var(--space-2); font-size: 0.86rem; color: var(--text-muted); }
    .merge {
      margin-top: var(--space-3); padding: var(--space-4); display: grid; gap: var(--space-3);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md); background: var(--bg-surface);
    }
    .merge p { margin: 0; font-size: 0.88rem; line-height: 1.45; color: var(--text-muted); }
    .merge label { display: grid; gap: var(--space-1); font-size: 0.9rem; font-weight: var(--fw-strong); }
    .merge select {
      min-height: 44px; padding: 0 var(--space-3); font: inherit; font-weight: normal;
      color: var(--text-main); background: var(--bg-surface);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-sm);
    }
    .merge .counts { margin: 0; padding-left: var(--space-5); font-size: 0.88rem; color: var(--text-main); }
    .merge .row-btns { display: flex; gap: var(--space-2); justify-content: flex-end; flex-wrap: wrap; }
    .merge .row-btns .btn-3d { min-height: 44px; }
    .action {
      display: flex; flex-direction: column; gap: var(--space-3);
      padding: var(--space-4); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
      background: var(--bg-surface);
    }
    .action h3 { margin: 0; font-family: var(--font-heading); font-weight: var(--heading-weight); font-size: 1rem; }
    .action p { margin: 0; flex: 1; font-size: 0.86rem; line-height: 1.45; color: var(--text-muted); }
    .action .btn-3d { width: 100%; min-height: 44px; }
    input[type="file"] { display: none; }
    .status { margin-top: var(--space-3); font-size: 0.88rem; font-weight: var(--fw-strong); padding: var(--space-2) var(--space-3); border-radius: var(--radius-sm); }
    .status.ok { background: var(--success-bg); color: var(--success-text); }
    .status.err { background: var(--error-bg); color: var(--error-text); }
    @media (max-width: 600px) { .actions { grid-template-columns: 1fr; } }
  `];

  static properties = {
    _busy: { type: Boolean, state: true },
    _status: { type: Object, state: true },
    _merge: { type: Object, state: true },
  };

  constructor() {
    super();
    this._busy = false;
    this._status = null;
    this._merge = null;
  }

  // Every store — the trust gate on TRUST_GATED_STORES applies at import
  // time, not export; there's no reason to leave your own data out of your
  // own backup. The one exception is the meta row sync_pairing (the sync
  // group secret), dropped in _buildExportBlob below.
  // Teach's stores (P-141, A11) are teacher data, not the family's: never in
  // a backup; the teacher exports them as CSV/JSON from Teach.
  async _exportableStoreNames(db) {
    return [...db.objectStoreNames].filter((n) => !TEACHER_STORES.includes(n));
  }

  // Q-104 step 3: meta rows that belong to this device only. The sync group
  // secret never goes into a file; on restore, this device keeps its own id
  // and group (a copied deviceId would make two devices look like one, and
  // they would ignore each other's hello).
  // device_role / console_keep_gate / sync_child_seen (parent-device design
  // sec 6): what this device is for and when its children last synced here.
  // parent_area_here / parent_lock_offered / console_lock_codes (sec 6.4):
  // the parent-area lock and its recovery codes.
  static DEVICE_LOCAL_META = ['deviceId', 'sync_pairing', 'device_role', 'console_keep_gate', 'sync_child_seen',
    'parent_area_here', 'parent_lock_offered', 'console_lock_codes'];

  /** @returns {Promise<Blob>} */
  async _buildExportBlob() {
    const db = await ProgressStore.getDB();
    const stores = {};
    for (const name of await this._exportableStoreNames(db)) {
      stores[name] = await db.getAll(name);
    }
    // Teach's own meta rows (PIN, mode, last From name) are teacher data too (P-141).
    if (stores.meta) stores.meta = stores.meta.filter((r) => r?.key !== 'sync_pairing' && !String(r?.key || '').startsWith('teach_'));
    // Feedback pictures are Blobs, which JSON cannot hold: backups keep the text only.
    if (stores.feedback) stores.feedback = stores.feedback.map(({ shots, ...r }) => r);
    const payload = {
      app: 'CoAuthor',
      schemaVersion: db.version,
      exportedAt: new Date().toISOString(),
      stores,
    };
    return new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  }

  _downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Revoked after the click has had a chance to start the download —
    // revoking synchronously has been observed to race the navigation in
    // some browsers.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async _handleExport() {
    this._busy = true;
    this._status = null;
    try {
      const blob = await this._buildExportBlob();
      const stamp = new Date().toISOString().slice(0, 10);
      this._downloadBlob(blob, `coauthor-backup-${stamp}.json`);
      this._status = { type: 'ok', text: 'Backup downloaded.' };
    } catch (e) {
      this._status = { type: 'err', text: `Export failed: ${e.message}` };
    } finally {
      this._busy = false;
    }
  }

  _handlePickFile() {
    this.shadowRoot.getElementById('import-file-input').click();
  }

  async _handleFileChosen(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-choosing the same file later
    if (!file) return;
    await this._runImport(file);
  }

  async _runImport(file) {
    this._busy = true;
    this._status = null;
    try {
      const text = await file.text();
      let payload;
      try {
        payload = JSON.parse(text);
      } catch {
        throw new Error('That file is not valid JSON.');
      }
      if (!payload || payload.app !== 'CoAuthor' || typeof payload.stores !== 'object') {
        throw new Error('That file is not a CoAuthor backup.');
      }

      const db = await ProgressStore.getDB();
      if (typeof payload.schemaVersion === 'number' && payload.schemaVersion > db.version) {
        throw new Error(
          `This backup was made by a newer version of the app (schema v${payload.schemaVersion}) than this device has (v${db.version}). Update the app first, then try importing again.`,
        );
      }

      // Auto-backup: if this device already has any data, download a
      // safety copy before writing anything through, so an import a parent
      // regrets can always be undone by re-importing the backup this just
      // produced.
      const exportable = await this._exportableStoreNames(db);
      let hasExistingData = false;
      for (const name of exportable) {
        // eslint-disable-next-line no-await-in-loop
        if ((await db.count(name)) > 0) { hasExistingData = true; break; }
      }
      if (hasExistingData) {
        const proceed = await showConfirm(
          'This device already has saved progress. Importing will overwrite matching records. A safety backup of what\'s currently on this device will download first — keep it somewhere safe.',
          'Import will overwrite existing data',
          'Back up & continue',
          'Cancel',
        );
        if (!proceed) { this._busy = false; return; }
        const backupBlob = await this._buildExportBlob();
        this._downloadBlob(backupBlob, `coauthor-backup-before-import-${new Date().toISOString().slice(0, 10)}.json`);
      }

      let written = 0;
      for (const [storeName, rows] of Object.entries(payload.stores)) {
        // Trust-gated stores are handled separately below, after their own
        // confirmation. Any store name from a future/newer export this
        // device's schema doesn't have is skipped rather than thrown on, so
        // an otherwise-compatible (older-or-equal schemaVersion) backup
        // still imports everything it can.
        if (TRUST_GATED_STORES.includes(storeName) || TEACHER_STORES.includes(storeName) || !db.objectStoreNames.contains(storeName)) continue;
        if (!Array.isArray(rows)) continue;
        const tx = db.transaction(storeName, 'readwrite');
        const joined = JOINED_IMPORT_STORES.includes(storeName);
        const kp = tx.store.keyPath;
        for (const row of rows) {
          if (storeName === 'meta' && (DataExportImportPanel.DEVICE_LOCAL_META.includes(row?.key) || String(row?.key || '').startsWith('teach_'))) continue;
          let put = row;
          if (joined) {
            // P-143 D14d: answer folds + watermark are joined, never overwritten (mergeRules.joinAnswerRow).
            const key = Array.isArray(kp) ? kp.map((k) => row?.[k]) : row?.[kp];
            const ok = Array.isArray(key) ? key.every((k) => typeof k === 'string') : typeof key === 'string';
            // eslint-disable-next-line no-await-in-loop
            put = joinAnswerRow(storeName, row, ok ? (await tx.store.get(key)) ?? null : null);
            if (!put) continue;
          }
          // eslint-disable-next-line no-await-in-loop
          await tx.store.put(put);
        }
        // eslint-disable-next-line no-await-in-loop
        await tx.done;
        written += rows.length;
      }

      written += await this._maybeImportCourseSources(db, payload.stores);

      this._status = { type: 'ok', text: `Imported ${written} record${written === 1 ? '' : 's'}. Reloading…` };
      setTimeout(() => window.location.reload(), 1200);
    } catch (e) {
      this._status = { type: 'err', text: `Import failed: ${e.message}` };
    } finally {
      this._busy = false;
    }
  }

  /**
   * The trust-gate for TRUST_GATED_STORES (see this file's own doc
   * comment). A backup with no registered course sources at all — the
   * common case for a household that only ever uses the auto-seeded
   * defaults — skips this entirely, no dialog shown. Returns how many rows
   * were written (0 if declined or none present).
   */
  async _maybeImportCourseSources(db, stores) {
    const sourceRows = Array.isArray(stores.courseSources) ? stores.courseSources : [];
    const aggregatorRows = Array.isArray(stores.courseSourceAggregators) ? stores.courseSourceAggregators : [];
    if (!sourceRows.length && !aggregatorRows.length) return 0;

    const listText = sourceRows
      .map((r) => `• ${r.manifest?.title?.en || r.manifest?.title || r.bundleId} — ${r.sourceUrl || r.baseUrl || 'unknown URL'}`)
      .join('\n');
    const proceed = await showConfirm(
      `This backup includes ${sourceRows.length} registered course source${sourceRows.length === 1 ? '' : 's'}. Each one can run its own code with this app's full data access once added, the same as adding it fresh:\n\n${listText}\n\nOnly restore these if you added them yourself and trust them.`,
      'Restore registered course sources?',
      'Trust & restore',
      'Skip these',
    );
    if (!proceed) return 0;

    let written = 0;
    for (const storeName of TRUST_GATED_STORES) {
      const rows = stores[storeName];
      if (!Array.isArray(rows) || !db.objectStoreNames.contains(storeName)) continue;
      const tx = db.transaction(storeName, 'readwrite');
      for (const row of rows) {
        // eslint-disable-next-line no-await-in-loop
        await tx.store.put(row);
      }
      // eslint-disable-next-line no-await-in-loop
      await tx.done;
      written += rows.length;
    }
    return written;
  }

  // ---- Q-104: send to / merge from another device -------------------

  async _handleSyncExport() {
    this._busy = true;
    this._status = null;
    try {
      const { blob, filename } = await SyncFileService.exportFile();
      this._downloadBlob(blob, filename);
      this._status = { type: 'ok', text: 'Sync file downloaded. Open it on the other device with "Merge from another device".' };
    } catch (e) {
      this._status = { type: 'err', text: `Could not make the sync file: ${e.message}` };
    } finally {
      this._busy = false;
    }
  }

  _handlePickMerge() {
    this.shadowRoot.getElementById('merge-file-input').click();
  }

  async _handleMergeChosen(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    this._status = null;
    this._merge = null;
    if (!SyncFileService.canMergeNow()) {
      this._status = { type: 'err', text: 'Finish or leave the lesson or test first, then merge.' };
      return;
    }
    this._busy = true;
    try {
      const parsed = await SyncFileService.parse(await file.text());
      if (parsed.sameDevice) throw new Error('That file was made on this device. Open it on the other device instead.');
      if (!parsed.snap.profiles.length) throw new Error('That file has no child in it.');
      const { localProfiles, matches } = await SyncFileService.matches(parsed.snap);
      const decisions = Object.fromEntries(matches.map((m) => [m.remote.profileId, m.suggest]));
      // D61: the other device's courses this one lacks come with the merge.
      const newCourses = await SyncFileService.newCourses(parsed.courses).catch(() => []);
      this._merge = { snap: parsed.snap, courses: parsed.courses, newCourses, localProfiles, matches, decisions, preview: null, fromDevice: parsed.fromDevice || null };
      await this._refreshPreview();
    } catch (err) {
      this._status = { type: 'err', text: `Merge failed: ${err.message}` };
      this._merge = null;
    } finally {
      this._busy = false;
    }
  }

  async _refreshPreview() {
    if (!this._merge) return;
    const preview = await SyncFileService.preview(this._merge.snap, this._merge.decisions);
    this._merge = { ...this._merge, preview };
  }

  async _setDecision(remoteId, value) {
    this._status = null;
    this._merge = { ...this._merge, decisions: { ...this._merge.decisions, [remoteId]: value }, preview: null };
    try { await this._refreshPreview(); } catch (e) { this._status = { type: 'err', text: `Merge failed: ${e.message}` }; }
  }

  async _confirmMerge() {
    const m = this._merge;
    if (!m) return;
    this._busy = true;
    try {
      if (await SyncFileService.firstMerge()) {
        // First merge on this device: keep a safety copy, as restore does.
        this._downloadBlob(await this._buildExportBlob(), `coauthor-backup-before-merge-${new Date().toISOString().slice(0, 10)}.json`);
      }
      const res = await SyncFileService.apply(m.snap, m.decisions, { via: 'file', from: { deviceId: m.fromDevice } });
      // Courses after the rows (D61), before the reload: a course that cannot
      // load here waits and is tried again later (see Sync with another device).
      const cr = await SyncFileService.addCourses(m.courses || [], res.map || {}).catch(() => ({ added: [], pending: [] }));
      this._merge = null;
      const parts = [];
      if (res.total) parts.push(`Merged ${res.total} record${res.total === 1 ? '' : 's'}.`);
      if (cr.added.length) parts.push(`Added from your other device: ${cr.added.map((a) => a.title).join(', ')}.`);
      const waiting = (cr.pending || []).filter((p) => (m.newCourses || []).some((c) => c.bundleId === p.bundleId));
      if (waiting.length) parts.push(`Not reachable from here yet: ${waiting.map((p) => p.title).join(', ')}. It will be tried again later.`);
      const reload = res.total || cr.added.length;
      this._status = { type: 'ok', text: parts.length ? `${parts.join(' ')}${reload ? ' Reloading...' : ''}` : 'Nothing new: this device already had everything in that file.' };
      if (reload) setTimeout(() => window.location.reload(), waiting.length ? 4000 : 1200);
    } catch (e) {
      this._status = { type: 'err', text: `Merge failed: ${e.message}` };
    } finally {
      this._busy = false;
    }
  }

  _mergeView() {
    const m = this._merge;
    if (!m) return '';
    const label = (p) => `${p.avatar ? `${p.avatar} ` : ''}${p.name || 'Unnamed'}`;
    const c = m.preview?.counts || {};
    const names = [
      ['lessonProgress', 'lesson', 'lessons'], ['questionAttempts', 'answer', 'answers'], ['calibrationEvents', 'thinking note', 'thinking notes'],
      ['testAttempts', 'finished test or practice walk', 'finished tests and practice walks'],
      ['xpEvents', 'XP award', 'XP awards'], ['courseNotes', 'saved note', 'saved notes'],
      ['enrollments', 'course choice', 'course choices'], ['practiceTests', 'practice test change', 'practice test changes'],
      ['parentSettings', 'settings change', 'settings changes'], ['deletedAttempts', 'attempt replaced by a retake', 'attempts replaced by a retake'],
      ['answerSummaries', 'summary of older answers', 'summaries of older answers'], ['answerDays', 'day of older answers', 'days of older answers'],
      ['answersBefore', 'older-answers cutoff', 'older-answers cutoffs'],
      ['profiles', 'new child', 'new children'],
    ];
    const anyChosen = Object.values(m.decisions).some((d) => d && d !== 'skip');
    const nc = (m.newCourses || []).length;
    return html`
      <div class="merge" role="group" aria-label="Merge from another device">
        <p>Which child on this device is each child in the file? Progress is combined. A practice test deleted there, or an attempt replaced by a retake, is removed here too.</p>
        ${m.matches.map((x) => html`
          <label>
            <span>${label(x.remote)} (from the other device)</span>
            <select @change=${(e) => this._setDecision(x.remote.profileId, e.target.value)} ?disabled=${this._busy}>
              ${m.localProfiles.map((p) => html`<option value=${p.profileId} ?selected=${m.decisions[x.remote.profileId] === p.profileId}>Same child as ${label(p)}</option>`)}
              <option value="new" ?selected=${m.decisions[x.remote.profileId] === 'new'}>Add as a new child on this device</option>
              <option value="skip" ?selected=${m.decisions[x.remote.profileId] === 'skip'}>Skip this child</option>
            </select>
          </label>
        `)}
        ${m.preview ? (m.preview.total || nc ? html`
          <ul class="counts">${names.filter(([k]) => c[k]).map(([k, one, many]) => html`<li>${c[k]} ${c[k] === 1 ? one : many}</li>`)}${nc ? html`<li>${nc === 1 ? 'A course' : `${nc} courses`} this device does not have yet: ${m.newCourses.map((x) => x.title).join(', ')}</li>` : ''}</ul>
        ` : html`<p>${anyChosen ? 'Nothing new: this device already has everything in that file.' : 'No child chosen.'}</p>`) : html`<p>Checking...</p>`}
        <div class="row-btns">
          <button class="btn-3d btn-secondary btn-sm" ?disabled=${this._busy} @click=${() => { this._merge = null; }}>Cancel</button>
          <button class="btn-3d btn-primary btn-sm" ?disabled=${this._busy || !m.preview || !(m.preview.total || nc)} @click=${this._confirmMerge}>Merge</button>
        </div>
      </div>
    `;
  }

  render() {
    return html`
      <div class="actions">
        <div class="action">
          <h3>Save a backup</h3>
          <p>Downloads one file with every child's progress on this device.</p>
          <button class="btn-3d btn-primary btn-sm" ?disabled=${this._busy} @click=${this._handleExport}>${iconDownload} Export backup</button>
        </div>
        <div class="action">
          <h3>Restore a backup</h3>
          <p>Loads a backup file. If this device already has progress, a safety copy of it downloads first.</p>
          <button class="btn-3d btn-secondary btn-sm" ?disabled=${this._busy} @click=${this._handlePickFile}>${iconUpload} Import backup</button>
        </div>
        <input id="import-file-input" type="file" accept="application/json,.json" @change=${this._handleFileChosen}>
      </div>
      <h3 class="sync-head">Use on two devices</h3>
      <sync-devices-panel></sync-devices-panel>
      <p class="or-file">Or move progress with a file (works offline, any size):</p>
      <div class="actions">
        <div class="action">
          <h3>Send to another device</h3>
          <p>Downloads a small file with lessons, answers, practice tests, XP, notes and courses. Send it to the other device and merge it there.</p>
          <button class="btn-3d btn-secondary btn-sm" ?disabled=${this._busy} @click=${this._handleSyncExport}>${iconShare} Make sync file</button>
        </div>
        <div class="action">
          <h3>Merge from another device</h3>
          <p>Combines that file with this device. Works in any order, and opening the same file twice changes nothing.</p>
          <button class="btn-3d btn-secondary btn-sm" ?disabled=${this._busy} @click=${this._handlePickMerge}>${iconFork} Merge a file</button>
        </div>
        <input id="merge-file-input" type="file" accept="application/json,.json" @change=${this._handleMergeChosen}>
      </div>
      ${this._mergeView()}
      ${this._status ? html`<div class="status ${this._status.type}" role="status">${this._status.text}</div>` : ''}
      <guide-help slug="backing-up-progress" label="Backing up and moving progress"></guide-help>
    `;
  }
}

customElements.define('data-export-import-panel', DataExportImportPanel);
