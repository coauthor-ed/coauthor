import { LitElement, html, css } from 'lit';
import { CourseSourceManager } from '../../core/CourseSourceManager.js';
import { ProgressStore } from '../../core/ProgressStore.js';
import { showConfirm } from './dialogs.js';
import './GuideHelp.js';

/**
 * Parent-dashboard panel for managing remote course sources — bundles
 * hosted somewhere other than this app's own origin, added by pointing at
 * their manifest.json (see CourseSourceManager). This app's own built-in
 * courses need no entry here; they always just work.
 *
 * A remote source can ship its own executable simulation JS, loaded via
 * `import()` from wherever it's hosted — so adding one is a real trust
 * decision, not just "point at some data". This panel makes that explicit
 * before addSource() is ever called, and never adds silently.
 *
 * A pasted URL ending in `bundle-manifest.json` is treated as an aggregator
 * (see CourseSourceManager.previewBundleManifest()) — a curated list of many
 * manifest.json URLs, possibly at different origins, so one paste can
 * register a whole subject's worth of chapters instead of one at a time.
 * Anything else is treated as today's single-course manifest.json. Either
 * path always resolves to a review list before anything is registered —
 * the review step is what carries the trust-warning obligation for however
 * many origins ended up involved.
 *
 * Layout (2026-11-19 redesign): the add box comes first, with its review
 * panel and feedback right under it; the added courses follow, grouped by
 * the bundle source they came from (collapsible <details>), with a live
 * search once the list is long enough to need one.
 */

const SEARCH_MIN = 5; // search toolbar only when more than 4 courses
const LOOSE_KEY = '__loose__';

const textOf = (t, fallback) => (t && typeof t === 'object' ? t.en : t) || fallback;
const hostOf = (url) => { try { return new URL(url).host; } catch { return url || ''; } };
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export class CourseSourcesPanel extends LitElement {
  static styles = css`
    /* Shown inside the parent area's "Course sources" dialog. Engine tokens
       only (invariant 9), matching src/ui/components/parent/parentStyles.js. */
    :host { display: block; color: var(--text-main); font-family: var(--font-family); }
    * { box-sizing: border-box; }
    button { font: inherit; }

    /* Add box */
    .cs-add {
      padding: var(--space-4); border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-md); background: var(--bg-panel);
    }
    .cs-label { display: block; font-weight: var(--fw-heavy); font-size: 0.92rem; margin-bottom: var(--space-2); }
    .cs-add-row { display: flex; gap: var(--space-2); align-items: stretch; }
    .cs-input {
      flex: 1 1 auto; min-width: 0; min-height: 44px; padding: 0 var(--space-3); border-radius: var(--radius-sm);
      border: var(--rule-w) solid var(--border-color); background: var(--bg-surface);
      color: var(--text-main); font: inherit; font-size: 0.95rem;
    }
    .cs-input::placeholder { color: var(--text-muted); }
    .cs-input:focus-visible { outline: var(--focus-ring); outline-offset: 0; }
    .cs-hint { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-1) var(--space-3); margin-top: var(--space-2); font-size: 0.8rem; color: var(--text-muted); }
    .cs-hint guide-help { font-size: 0.8rem; }

    .cs-btn-primary {
      flex: none; min-height: 44px; min-width: 72px; padding: 0 var(--space-4); border-radius: var(--radius-sm); border: none;
      background: var(--primary-color); color: var(--on-primary); box-shadow: var(--press-1) var(--primary-hover);
      font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.95rem; cursor: pointer;
    }
    .cs-btn-primary:active:not(:disabled) { transform: translateY(var(--press-travel)); box-shadow: none; }
    .cs-btn {
      flex: none; min-height: 44px; padding: 0 var(--space-3);
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); color: var(--text-main);
      border-radius: var(--radius-sm); font-weight: var(--fw-heavy); font-size: 0.82rem; cursor: pointer; white-space: nowrap;
      box-shadow: var(--lip) var(--lip-color);
    }
    .cs-btn.danger { color: var(--error-text); }
    .cs-btn:hover:not(:disabled) { border-color: var(--border-hover); }
    .cs-btn:active:not(:disabled) { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    .cs-btn:disabled, .cs-btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
    .cs-btn:focus-visible, .cs-btn-primary:focus-visible, summary:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }

    .cs-live:empty { display: none; }
    .cs-feedback { margin-top: var(--space-3); padding: var(--space-2) var(--space-3); border-radius: var(--radius-sm); font-size: 0.88rem; font-weight: var(--fw-strong); overflow-wrap: anywhere; }
    .cs-feedback.err { background: var(--error-bg); color: var(--error-text); }
    .cs-feedback.ok { background: var(--success-bg); color: var(--success-text); }

    /* Review panel (bundle-manifest add or "check for new") */
    .cs-review {
      margin-top: var(--space-3); padding: var(--space-4); border: var(--rule-w) solid var(--warn-text);
      border-radius: var(--radius-md); background: var(--warn-bg);
    }
    .cs-review-title { font-weight: var(--fw-heavy); color: var(--warn-text); margin-bottom: 4px; overflow-wrap: anywhere; }
    .cs-review-meta { font-size: 0.85rem; color: var(--text-soft); margin-bottom: var(--space-3); line-height: 1.45; }
    .cs-review-list { display: flex; flex-direction: column; gap: 4px; margin-bottom: var(--space-3); max-height: 220px; overflow-y: auto; }
    .cs-review-row { font-size: 0.85rem; display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; overflow-wrap: anywhere; }
    .cs-review-row.ok { color: var(--text-main); }
    .cs-review-row.skip { color: var(--text-muted); }
    .cs-review-row.err { color: var(--error-text); }
    .cs-review-origin { color: var(--text-muted); font-size: 0.78rem; }
    .cs-review-actions { display: flex; gap: var(--space-2); justify-content: flex-end; flex-wrap: wrap; }

    /* Added courses */
    .cs-section { margin-top: var(--space-5); }
    .cs-heading { margin: 0 0 var(--space-3); font-size: var(--fs-kicker); font-weight: var(--fw-heavy); color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.12em; }
    .cs-toolbar { margin-bottom: var(--space-3); }
    .cs-toolbar .cs-input { width: 100%; background: var(--bg-base); }
    .cs-count { margin-top: var(--space-1); font-size: 0.8rem; color: var(--text-muted); }
    .cs-empty { color: var(--text-muted); font-size: 0.9rem; padding: var(--space-4); border: 2px dashed var(--border-hover); border-radius: var(--radius-md); text-align: center; }
    .cs-nomatch { display: flex; flex-direction: column; align-items: center; gap: var(--space-2); overflow-wrap: anywhere; }

    .cs-groups { display: flex; flex-direction: column; gap: var(--space-2); }
    details { border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md); background: var(--bg-surface); }
    summary {
      list-style: none; display: flex; align-items: center; gap: var(--space-3);
      min-height: 52px; padding: var(--space-2) var(--space-4); cursor: pointer; border-radius: var(--radius-md);
    }
    summary::-webkit-details-marker { display: none; }
    summary:hover { background: var(--bg-panel); }
    .cs-chev {
      flex: none; width: 8px; height: 8px; margin: 0 4px;
      border-right: 2px solid var(--text-muted); border-bottom: 2px solid var(--text-muted);
      transform: rotate(-45deg); transition: transform 0.15s ease;
    }
    details[open] > summary .cs-chev { transform: rotate(45deg); }
    .cs-sum-text { min-width: 0; flex: 1 1 auto; }
    .cs-group-title, .cs-group-meta { display: block; }
    .cs-group-title { font-weight: var(--fw-heavy); font-size: 0.95rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cs-group-meta { color: var(--text-muted); font-size: 0.78rem; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cs-group-body { border-top: var(--rule-w) solid var(--border-color); }
    .cs-group-actions {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--space-2);
      padding: var(--space-2) var(--space-4); background: var(--bg-panel);
    }
    .cs-group-note { margin-right: auto; font-size: 0.8rem; color: var(--text-muted); }

    ul.cs-rows { list-style: none; margin: 0; padding: 0; }
    .cs-row {
      display: flex; align-items: center; justify-content: space-between; gap: var(--space-3);
      padding: var(--space-2) var(--space-4);
    }
    .cs-row + .cs-row { border-top: var(--rule-w) solid var(--border-color); }
    .cs-row-text { min-width: 0; flex: 1 1 auto; }
    .cs-row-title { font-weight: var(--fw-heavy); font-size: 0.92rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cs-row-meta { color: var(--text-muted); font-size: 0.78rem; margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cs-group-empty { padding: var(--space-3) var(--space-4); font-size: 0.85rem; color: var(--text-muted); }

    @media (max-width: 480px) {
      .cs-add { padding: var(--space-3); }
      summary, .cs-row, .cs-group-actions { padding-left: var(--space-3); padding-right: var(--space-3); }
      .cs-group-actions .cs-btn { flex: 1 1 auto; }
      .cs-review-actions .cs-btn, .cs-review-actions .cs-btn-primary { flex: 1 1 auto; }
    }
  `;

  static properties = {
    _sources: { type: Array, state: true },
    _aggregators: { type: Array, state: true },
    _url: { type: String, state: true },
    _query: { type: String, state: true },
    _busy: { type: Boolean, state: true },
    _feedback: { type: Object, state: true }, // { text, type: 'ok'|'err' }
    _pendingReview: { type: Object, state: true }, // { manifestUrl, manifest, entries, mode: 'add'|'refresh', aggregatorId? }
  };

  constructor() {
    super();
    this._sources = [];
    this._aggregators = [];
    this._url = '';
    this._query = '';
    this._busy = false;
    this._feedback = null;
    this._pendingReview = null;
    this._groupOpen = new Map(); // group key -> bool, only once the parent toggled it
  }

  async connectedCallback() {
    super.connectedCallback();
    await this._refresh();
    await this._refreshAggregators();
  }

  async _refresh() {
    this._sources = await CourseSourceManager.listSources();
  }

  async _refreshAggregators() {
    this._aggregators = await CourseSourceManager.listAggregators();
  }

  async _handleAdd() {
    const url = this._url.trim();
    if (!url || this._busy) return;

    this._busy = true;
    this._feedback = null;
    try {
      if (/bundle-manifest\.json$/i.test(url)) {
        const preview = await CourseSourceManager.previewBundleManifest(url);
        this._pendingReview = { ...preview, mode: 'add' };
      } else {
        await this._addSingleSource(url);
      }
    } catch (e) {
      this._feedback = { text: e.message, type: 'err' };
    } finally {
      this._busy = false;
    }
  }

  async _addSingleSource(url) {
    const proceed = await showConfirm(
      `Adding this source lets it load lessons AND run its own simulation code inside this app, with the same access this app already has (including your child's saved progress data). Only add a source you trust.\n\nURL: ${url}`,
      'Add a remote course source?',
      'Add it', 'Cancel',
    );
    if (!proceed) return;

    const row = await CourseSourceManager.addSource(url);
    // Unlike Discover (bookshelf/identity-groundwork sprint), this flow has
    // always meant "visible to every child on this device" — once
    // HomeDashboard filters by enrollment, a source added here needs an
    // enrollment row for every existing profile or it would silently
    // disappear from all of them.
    await ProgressStore.enrollAllProfiles(row.bundleId, { source: 'course-sources-panel' });
    this._url = '';
    this._feedback = { text: `Added "${textOf(row.manifest?.title, row.bundleId)}".`, type: 'ok' };
    await this._refresh();
  }

  _cancelReview() {
    this._pendingReview = null;
  }

  async _confirmReview() {
    const { manifestUrl, manifest, entries } = this._pendingReview;
    this._busy = true;
    this._feedback = null;
    try {
      const results = await CourseSourceManager.commitBundleManifest(manifestUrl, manifest, entries);
      // Same "visible to every child" compatibility fix as _addSingleSource()
      // above, for each bundle this aggregator just registered.
      for (const row of results.added) {
        await ProgressStore.enrollAllProfiles(row.bundleId, { source: 'course-sources-panel' });
      }
      this._pendingReview = null;
      this._url = '';
      const failedNote = results.failed.length ? `, ${results.failed.length} failed` : '';
      this._feedback = {
        text: `Added ${plural(results.added.length, 'course')}${failedNote}.`,
        type: results.failed.length ? 'err' : 'ok',
      };
      await this._refresh();
      await this._refreshAggregators();
    } catch (e) {
      this._feedback = { text: e.message, type: 'err' };
    } finally {
      this._busy = false;
    }
  }

  async _handleCheckAggregator(agg) {
    this._busy = true;
    this._feedback = null;
    try {
      const preview = await CourseSourceManager.refreshAggregator(agg.bundleManifestId);
      if (!preview.entries.length) {
        this._feedback = { text: `No new courses found in "${textOf(agg.title, agg.bundleManifestId)}".`, type: 'ok' };
      } else {
        this._pendingReview = { ...preview, mode: 'refresh' };
      }
    } catch (e) {
      this._feedback = { text: e.message, type: 'err' };
    } finally {
      this._busy = false;
    }
    this.renderRoot.querySelector('.cs-add')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  async _handleForgetAggregator(agg) {
    const proceed = await showConfirm(
      `Stop tracking "${textOf(agg.title, agg.bundleManifestId)}" as a bundle source? Courses already added from it stay installed. Remove those one by one if you want them gone too.`,
      'Forget bundle source', 'Forget', 'Cancel',
    );
    if (!proceed) return;
    await CourseSourceManager.removeAggregator(agg.bundleManifestId);
    await this._refreshAggregators();
    await this.updateComplete;
    this._focusFallback();
  }

  async _handleRemove(source, title, nextIds) {
    const proceed = await showConfirm(
      `Remove "${title}"? Lessons already downloaded/cached may still work offline until the cache is cleared, but new content from it won't load.`,
      'Remove course source', 'Remove', 'Cancel',
    );
    if (!proceed) return;
    await CourseSourceManager.removeSource(source.bundleId);
    await this._refresh();
    await this.updateComplete;
    // Keep the parent's place: the next row in the same group, else the
    // previous one, else the search box (query is kept as typed).
    for (const id of nextIds) {
      const btn = this.renderRoot.querySelector(`button[data-remove="${CSS.escape(id)}"]`);
      if (btn) { btn.focus(); return; }
    }
    this._focusFallback();
  }

  _focusFallback() {
    (this.renderRoot.querySelector('#cs-search') || this.renderRoot.querySelector('#cs-url'))?.focus();
  }

  _onSearchKey(e) {
    if (e.key === 'Escape' && this._query) {
      // Clear the query instead of letting Esc close the whole dialog.
      e.preventDefault();
      e.stopPropagation();
      this._query = '';
    }
  }

  _clearSearch() {
    this._query = '';
    this.updateComplete.then(() => this.renderRoot.querySelector('#cs-search')?.focus());
  }

  _onToggle(key, e) {
    // Only remember what the parent did; a forced open while searching
    // must not stick once the query is cleared.
    if (!this._query.trim()) this._groupOpen.set(key, e.target.open);
  }

  /** Bundle-source groups first (alphabetical), then the one-at-a-time group. */
  _buildGroups() {
    const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' });
    const aggById = new Map(this._aggregators.map((a) => [a.bundleManifestId, a]));
    const groups = new Map();
    for (const agg of this._aggregators) {
      groups.set(agg.bundleManifestId, {
        key: agg.bundleManifestId,
        agg,
        title: textOf(agg.title, agg.bundleManifestId),
        host: hostOf(agg.url),
        rows: [],
      });
    }
    const loose = { key: LOOSE_KEY, agg: null, title: 'Added one at a time', host: '', rows: [] };
    for (const s of this._sources) {
      const viaId = s.viaAggregator?.bundleManifestId;
      const via = viaId ? aggById.get(viaId) : null;
      const row = {
        source: s,
        title: textOf(s.manifest?.title, s.bundleId),
        host: hostOf(s.baseUrl),
        viaTitle: via ? textOf(via.title, viaId) : (viaId || ''),
      };
      (via ? groups.get(viaId) : loose).rows.push(row);
    }
    const list = [...groups.values()].sort(byTitle);
    if (loose.rows.length) list.push(loose);
    for (const g of list) g.rows.sort(byTitle);
    return list;
  }

  _renderReviewPanel() {
    const { manifest, entries, mode } = this._pendingReview;
    const resolvable = entries.filter((e) => !e.error);
    const origins = new Set(resolvable.map((e) => { try { return new URL(e.manifestUrl).origin; } catch { return e.manifestUrl; } }));
    const addable = resolvable.filter((e) => !e.alreadyAdded);
    const already = resolvable.filter((e) => e.alreadyAdded);
    const failed = entries.filter((e) => e.error);
    const name = textOf(manifest.title, manifest.bundleManifestId);
    const heading = mode === 'refresh' ? `New courses in "${name}"` : `"${name}"`;

    return html`
      <div class="cs-review" role="region" aria-label="Check before adding">
        <div class="cs-review-title">Check before adding: ${heading}</div>
        <div class="cs-review-meta">
          This will register ${plural(addable.length, 'course')} from
          ${plural(origins.size, 'website')}. Each will be able to load lessons AND
          run its own code inside this app, with the same access this app already has. Only continue if
          you trust every website listed below.
        </div>
        <div class="cs-review-list">
          ${addable.map((e) => html`
            <div class="cs-review-row ok">
              <span>${textOf(e.manifest?.title, e.bundleId)}</span>
              <span class="cs-review-origin">${hostOf(e.manifestUrl)}</span>
            </div>
          `)}
          ${already.map((e) => html`
            <div class="cs-review-row skip">${textOf(e.manifest?.title, e.bundleId)} (already added)</div>
          `)}
          ${failed.map((e) => html`
            <div class="cs-review-row err">${e.manifestUrl || '(missing URL)'}: ${e.error}</div>
          `)}
        </div>
        <div class="cs-review-actions">
          <button class="cs-btn" @click=${() => this._cancelReview()}>Cancel</button>
          <button class="cs-btn-primary" ?disabled=${this._busy || !addable.length} @click=${() => this._confirmReview()}>
            ${this._busy ? 'Adding...' : `Add ${plural(addable.length, 'course')}`}
          </button>
        </div>
      </div>
    `;
  }

  _renderAddBox() {
    return html`
      <div class="cs-add">
        <label class="cs-label" for="cs-url">Add a course</label>
        <div class="cs-add-row">
          <input
            id="cs-url"
            class="cs-input"
            type="url"
            inputmode="url"
            autocomplete="off"
            spellcheck="false"
            aria-describedby="cs-url-hint"
            placeholder="https://..."
            .value=${this._url}
            @input=${(e) => { this._url = e.target.value; }}
            @keydown=${(e) => { if (e.key === 'Enter') this._handleAdd(); }}
            ?disabled=${this._busy}
          />
          <button class="cs-btn-primary" @click=${() => this._handleAdd()} ?disabled=${this._busy || !this._url.trim()}>
            ${this._busy ? 'Working...' : 'Add'}
          </button>
        </div>
        <div class="cs-hint">
          <span id="cs-url-hint">Paste a manifest.json or bundle-manifest.json link</span>
          <guide-help slug="adding-a-course-source" label="When to trust a source"></guide-help>
        </div>
        ${this._pendingReview ? this._renderReviewPanel() : ''}
        <div class="cs-live" role="status" aria-live="polite">${this._feedback
          ? html`<div class="cs-feedback ${this._feedback.type}">${this._feedback.text}</div>`
          : ''}</div>
      </div>
    `;
  }

  _renderRow(r, nextIds) {
    const s = r.source;
    return html`
      <li class="cs-row">
        <div class="cs-row-text">
          <div class="cs-row-title" title=${r.title}>${r.title}</div>
          <div class="cs-row-meta" title=${s.sourceUrl || s.baseUrl}>${r.host}</div>
        </div>
        <button class="cs-btn danger" data-remove=${s.bundleId} aria-label="Remove ${r.title}"
          @click=${() => this._handleRemove(s, r.title, nextIds)}>Remove</button>
      </li>
    `;
  }

  _renderGroup(g, rows, onlyGroup, searching) {
    const total = g.rows.length;
    let open;
    if (searching) open = true;
    else if (this._groupOpen.has(g.key)) open = this._groupOpen.get(g.key);
    else open = !g.agg && (onlyGroup || total <= 6);
    const meta = g.agg
      ? `${plural(total, 'course')} \u00b7 ${g.host}`
      : plural(total, 'course');
    return html`
      <details ?open=${open} @toggle=${(e) => this._onToggle(g.key, e)}>
        <summary>
          <span class="cs-chev" aria-hidden="true"></span>
          <span class="cs-sum-text">
            <span class="cs-group-title">${g.title}</span>
            <span class="cs-group-meta" title=${g.agg ? g.agg.url : ''}>${searching && rows.length !== total ? `${rows.length} of ${meta}` : meta}</span>
          </span>
        </summary>
        <div class="cs-group-body">
          ${g.agg ? html`
            <div class="cs-group-actions">
              <span class="cs-group-note">Bundle source</span>
              <button class="cs-btn" ?disabled=${this._busy} aria-label="Check ${g.title} for new courses" @click=${() => this._handleCheckAggregator(g.agg)}>Check for new</button>
              <button class="cs-btn" ?disabled=${this._busy} aria-label="Forget bundle source ${g.title}" @click=${() => this._handleForgetAggregator(g.agg)}>Forget</button>
            </div>
          ` : ''}
          ${rows.length ? html`
            <ul class="cs-rows">
              ${rows.map((r, i) => this._renderRow(r, [
                ...rows.slice(i + 1).map((x) => x.source.bundleId),
                ...rows.slice(0, i).reverse().map((x) => x.source.bundleId),
              ]))}
            </ul>
          ` : html`<div class="cs-group-empty">No courses left from this bundle.</div>`}
        </div>
      </details>
    `;
  }

  _renderAdded() {
    const n = this._sources.length;
    const groups = this._buildGroups();
    if (!groups.length) {
      return html`
        <section class="cs-section">
          <h3 class="cs-heading">Added courses (0)</h3>
          <div class="cs-empty">No courses from other websites yet. Built-in courses always load.</div>
        </section>
      `;
    }

    const showSearch = n >= SEARCH_MIN;
    const q = showSearch ? this._query.trim().toLowerCase() : '';
    const rowMatches = (r) => [r.title, r.source.bundleId, r.host, r.viaTitle]
      .some((f) => f && f.toLowerCase().includes(q));

    let shown = 0;
    const visible = [];
    for (const g of groups) {
      const rows = q ? g.rows.filter(rowMatches) : g.rows;
      shown += rows.length;
      // An emptied bundle source still shows (so it can be forgotten) and
      // is findable by its own title or host.
      const groupHit = !q || rows.length || (g.agg && !g.rows.length
        && [g.title, g.host].some((f) => f.toLowerCase().includes(q)));
      if (groupHit) visible.push({ g, rows });
    }

    return html`
      <section class="cs-section">
        <h3 class="cs-heading">Added courses (${n})</h3>
        ${showSearch ? html`
          <div class="cs-toolbar" role="search">
            <label class="cs-label" for="cs-search">Find a course</label>
            <input
              id="cs-search"
              class="cs-input"
              type="search"
              autocomplete="off"
              spellcheck="false"
              placeholder="Search by name or website"
              .value=${this._query}
              @input=${(e) => { this._query = e.target.value; }}
              @keydown=${(e) => this._onSearchKey(e)}
            />
            <div class="cs-count" role="status" aria-live="polite">${q ? `Showing ${shown} of ${n}` : ''}</div>
          </div>
        ` : ''}
        ${visible.length ? html`
          <div class="cs-groups">
            ${visible.map(({ g, rows }) => this._renderGroup(g, rows, groups.length === 1, !!q))}
          </div>
        ` : html`
          <div class="cs-empty cs-nomatch">
            <span>No course matches "${this._query.trim()}"</span>
            <button class="cs-btn" @click=${() => this._clearSearch()}>Clear search</button>
          </div>
        `}
      </section>
    `;
  }

  render() {
    return html`
      ${this._renderAddBox()}
      ${this._renderAdded()}
    `;
  }
}

customElements.define('course-sources-panel', CourseSourcesPanel);
