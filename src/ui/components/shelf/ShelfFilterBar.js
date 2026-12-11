import { LitElement, html, css } from 'lit';
import { activeFacetCount } from '../../../core/shelfModel.js';
import { shelfIcons, subjectGlyph, toneStyle } from './ShelfArt.js';
import { btn3dStyles } from '../../sharedStyles.js';
import { LookMixin } from '../../../core/mixins/LookMixin.js';
import './ShelfCover.js';

/**
 * <shelf-filter-bar>: shared browse layout (left filter rail on desktop,
 * bottom sheet behind `Filters (N)` on <=980px, search bar with `/` shortcut,
 * primary segmented control with live counts, removable active chips, and
 * optional view/sort toggles). Used by Library and Practice tabs.
 */
export class ShelfFilterBar extends LookMixin(LitElement) {
  static properties = {
    scope: { type: String },
    facets: { type: Array },
    options: { type: Object },
    sel: { type: Object },
    query: { type: String },
    placeholder: { type: String },
    sort: { type: String },
    view: { type: String },
    showViewToggle: { type: Boolean },
    showSort: { type: Boolean },
    resultCountText: { type: String },
    sheetTitle: { type: String },
    sheetCtaText: { type: String },
    sheetOpen: { type: Boolean },
    _sheetFresh: { state: true },
  };

  static styles = [btn3dStyles, css`
    :host { display: block; }
    .browse { display: grid; grid-template-columns: 256px minmax(0, 1fr); gap: var(--space-5); align-items: start; }
    .rail {
      position: sticky; top: 92px; display: flex; flex-direction: column; gap: var(--space-2);
      max-height: calc(100vh - 110px); overflow: auto; scrollbar-width: thin;
      padding: var(--space-4); background: var(--bg-surface); border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-lg); box-shadow: 0 4px 0 var(--lip-color);
    }
    .rail-head { display: flex; align-items: center; justify-content: space-between; }
    .rail-head h3 { margin: 0; font-family: var(--font-heading); font-weight: var(--heading-weight); font-size: 1.05rem; }
    .link-btn { border: 0; background: none; padding: 4px; cursor: pointer; font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: var(--fs-small); color: var(--primary-text); }
    .flist { border: 0; margin: 0 0 var(--space-3); padding: 0; min-width: 0; }
    .flist legend { padding: 0; margin: var(--space-2) 0 6px; font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: var(--fs-kicker); letter-spacing: 0.09em; text-transform: uppercase; color: var(--text-muted); }
    .fopt {
      width: 100%; display: grid; grid-template-columns: auto auto minmax(0, 1fr) auto; align-items: center; gap: 10px;
      padding: 7px 8px; border: 0; border-radius: var(--radius-sm); background: transparent; cursor: pointer; text-align: left;
      font: inherit; font-weight: var(--fw-strong); font-size: 0.92rem; color: inherit;
    }
    .fopt.no-lead { grid-template-columns: auto minmax(0, 1fr) auto; }
    .fopt:hover { background: var(--bg-panel); }
    .fopt[aria-checked="true"] { background: color-mix(in srgb, var(--subj, var(--primary-color)) 12%, var(--bg-surface)); }
    .fbox { width: 22px; height: 22px; display: grid; place-items: center; border-radius: 7px; border: var(--rule-w) solid var(--border-hover); background: var(--bg-surface); color: transparent; flex: none; }
    .fbox svg { width: 14px; height: 14px; display: block; }
    .fopt[aria-checked="true"] > .fbox {
      background: var(--subj, var(--primary-color)); border-color: var(--subj, var(--primary-color)); color: var(--on-accent);
      box-shadow: 0 2px 0 color-mix(in srgb, var(--subj, var(--primary-color)) 65%, var(--text-main));
    }
    .fico { width: 28px; height: 28px; display: grid; place-items: center; border-radius: 9px; background: color-mix(in srgb, var(--subj) 15%, var(--bg-surface)); color: var(--subj); flex: none; }
    .fico svg { width: 17px; height: 17px; display: block; }
    .fthumb { width: 38px; height: 24px; border-radius: 6px; overflow: hidden; border: 1.5px solid var(--border-color); flex: none; }
    .flabel { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .fopt em { font-style: normal; font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 12px; color: var(--text-muted); }
    .fmore { margin: 4px 8px; font-size: 12.5px; color: var(--text-muted); }

    .browse-main { min-width: 0; }
    .main-top { display: none; }

    .searchrow { display: flex; gap: var(--space-2); }
    .search {
      flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; height: 54px; padding: 0 10px 0 16px;
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
      box-shadow: 0 3px 0 var(--lip-color); transition: border-color var(--motion-fast); box-sizing: border-box;
    }
    .search:focus-within { border-color: var(--primary-color); box-shadow: 0 3px 0 color-mix(in srgb, var(--primary-color) 45%, var(--lip-color)); }
    .search > svg { width: 20px; height: 20px; color: var(--text-muted); flex: none; display: block; }
    .search input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; color: var(--text-main); font: inherit; font-weight: var(--fw-strong); font-size: 1rem; }
    .search input::placeholder { color: var(--text-muted); font-weight: var(--fw-medium); }
    .search input::-webkit-search-cancel-button { display: none; }
    .search kbd { font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 12px; color: var(--text-muted); padding: 2px 8px; border-radius: var(--radius-kbd); border: var(--rule-w) solid var(--border-color); box-shadow: 0 2px 0 var(--border-color); }
    .search-x { width: 34px; height: 34px; display: grid; place-items: center; border: 0; border-radius: 50%; background: var(--bg-panel); cursor: pointer; color: var(--text-soft); padding: 0; }
    .search-x svg { width: 16px; height: 16px; display: block; }
    .filters-btn {
      display: none; align-items: center; gap: 8px; height: 54px; padding: 0 16px; cursor: pointer;
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md); box-shadow: 0 3px 0 var(--lip-color);
      font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 14px; color: inherit;
    }
    .filters-btn svg { width: 20px; height: 20px; display: block; }
    .filters-btn em { font-style: normal; min-width: 22px; height: 22px; padding: 0 6px; display: grid; place-items: center; border-radius: var(--radius-pill); background: var(--primary-color); color: var(--on-primary); font-size: 12px; }

    .bar2 { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); margin: var(--space-3) 0; }
    .seg {
      display: inline-flex; gap: 2px; padding: 4px; max-width: 100%; overflow-x: auto; scrollbar-width: none;
      background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
    }
    .seg::-webkit-scrollbar { display: none; }
    .seg button {
      flex: none; display: inline-flex; align-items: center; gap: 6px; padding: 8px 13px; border: 0; border-radius: var(--radius-sm); background: transparent; cursor: pointer;
      font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 0.88rem; color: var(--text-muted); white-space: nowrap;
    }
    .seg button em { font-style: normal; font-size: 0.72rem; padding: 1px 7px; border-radius: var(--radius-pill); background: var(--bg-panel-2); }
    .seg button:hover { color: var(--text-main); }
    .seg button[aria-checked="true"] { background: var(--bg-surface); color: var(--text-main); box-shadow: 0 2px 0 var(--lip-color); }
    .seg button[aria-checked="true"] em { background: var(--primary-light); color: var(--primary-text); }
    .seg button[data-zero] { opacity: 0.5; }

    .viewctl { display: flex; gap: var(--space-2); flex: none; }
    .mini-seg {
      display: inline-flex; align-items: center; gap: 6px; padding: 8px 12px; border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-sm);
      background: var(--bg-surface); cursor: pointer; font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 13px; color: var(--text-soft); box-shadow: 0 2px 0 var(--lip-color);
    }
    .mini-seg svg { width: 16px; height: 16px; display: block; }

    .achips { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin: 0 0 var(--space-3); }
    .achip {
      display: inline-flex; align-items: center; gap: 6px; padding: 5px 9px 5px 12px; cursor: pointer;
      border-radius: var(--radius-pill); border: var(--rule-w) solid color-mix(in srgb, var(--primary-color) 30%, var(--border-color));
      background: var(--primary-light); color: var(--primary-text); font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 13px;
    }
    .achip svg { width: 14px; height: 14px; display: block; }
    .achip-clear { border: 0; background: none; cursor: pointer; font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 13px; color: var(--text-muted); text-decoration: underline; text-underline-offset: 3px; }
    .result-count { margin: 0 2px var(--space-3); font-size: var(--fs-small); font-weight: var(--fw-strong); color: var(--text-muted); }

    /* Bottom sheet (mobile / tablet) */
    .scrim { position: fixed; inset: 0; z-index: 80; background: var(--scrim); animation: fade var(--motion-base) both; }
    .sheet {
      position: fixed; z-index: 81; left: 50%; bottom: 0; translate: -50% 0; width: min(560px, 100%); max-height: 86vh;
      display: flex; flex-direction: column; background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-bottom: 0;
      border-radius: var(--radius-xl) var(--radius-xl) 0 0; box-shadow: var(--shadow-lg);
      animation: up var(--motion-slow) var(--ease-overshoot) both;
    }
    .scrim.is-still, .sheet.is-still { animation: none; }
    .grab { width: 44px; height: 5px; border-radius: var(--radius-pill); background: var(--border-hover); margin: 8px auto 0; flex: none; }
    .sheet-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); padding: 10px 14px 4px 22px; }
    .sheet-head h3 { margin: 0; font-family: var(--font-heading); font-weight: var(--heading-weight); font-size: 1.2rem; }
    .icon-btn { width: 40px; height: 40px; display: grid; place-items: center; border: 0; border-radius: var(--radius-icon-btn); background: transparent; cursor: pointer; color: var(--text-soft); padding: 0; }
    .icon-btn:hover { background: var(--bg-panel); color: var(--text-main); }
    .icon-btn svg { width: 20px; height: 20px; display: block; }
    .sheet-body { overflow: auto; padding: 4px 22px 16px; }
    .sheet-body .seg { display: flex; width: 100%; }
    .sheet-body .seg button { flex: 1; justify-content: center; }
    .sheet-foot { display: flex; align-items: center; gap: var(--space-2); padding: 12px 18px calc(14px + env(safe-area-inset-bottom)); border-top: var(--rule-w) solid var(--border-color); }
    .sheet-foot .btn-3d { flex: 1; }
    .btn-ghost {
      display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 10px 16px;
      font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 14px; color: var(--text-main); text-decoration: none; white-space: nowrap;
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-sm);
      box-shadow: var(--lip) var(--lip-color); cursor: pointer;
    }
    .btn-ghost:hover { border-color: var(--border-hover); }

    @keyframes fade { from { opacity: 0; } }
    @keyframes up { from { translate: -50% 100%; } }

    @media (max-width: 980px) {
      .browse { grid-template-columns: minmax(0, 1fr); }
      .rail { display: none; }
      .filters-btn { display: inline-flex; }
      .main-top { display: block; }
    }
    @media (max-width: 720px) {
      .bar2 { margin: var(--space-2) 0; }
      .bar2 .seg { flex: 1; }
      .viewctl { display: none; }
      .search { height: 50px; }
      .filters-btn { height: 50px; padding: 0 14px; }
      .search kbd { display: none; }
      .sheet-body .seg button { padding: 8px 6px; }
      .sheet-body .seg button em { display: none; }
    }

    :host([data-look="plain"]) .rail,
    :host([data-look="plain"]) .search,
    :host([data-look="plain"]) .filters-btn,
    :host([data-look="plain"]) .btn-ghost,
    :host([data-look="plain"]) .mini-seg { box-shadow: var(--shadow-sm); border-width: 1px; }
  `];

  constructor() {
    super();
    this.scope = 'lib';
    this.facets = [];
    this.options = {};
    this.sel = {};
    this.query = '';
    this.placeholder = 'Search';
    this.sort = 'recent';
    this.view = 'course';
    this.showViewToggle = false;
    this.showSort = false;
    this.resultCountText = '';
    this.sheetTitle = 'Filter';
    this.sheetCtaText = 'Done';
    this.sheetOpen = false;
    this._sheetFresh = false;
    this._onKeyDown = (e) => {
      if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = document.activeElement?.tagName;
        const innerTag = this.shadowRoot?.activeElement?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || innerTag === 'INPUT' || innerTag === 'TEXTAREA') return;
        e.preventDefault();
        this.focusSearch();
      } else if (e.key === 'Escape' && this.sheetOpen) {
        this._emit('shelf-sheet-toggle', { open: false });
      }
    };
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('keydown', this._onKeyDown);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('keydown', this._onKeyDown);
  }

  willUpdate(changed) {
    if (changed.has('sheetOpen')) {
      this._sheetFresh = !!this.sheetOpen && !changed.get('sheetOpen');
    } else if (this.sheetOpen) {
      this._sheetFresh = false;
    }
  }

  focusSearch() {
    this.shadowRoot?.querySelector('input[type="search"]')?.focus();
  }

  _emit(name, detail = {}) {
    this.dispatchEvent(new CustomEvent(name, { detail: { scope: this.scope, ...detail }, bubbles: true, composed: true }));
  }

  _renderPrimarySeg(facet) {
    const opts = this.options?.[facet.id] || [];
    const cur = this.sel?.[facet.id] || '';
    return html`
      <div class="seg" role="radiogroup" aria-label=${facet.label}>
        ${opts.map((o) => html`
          <button
            type="button"
            role="radio"
            aria-checked=${String(cur === o.id)}
            ?data-zero=${o.count === 0 && !!o.id}
            @click=${() => this._emit('shelf-facet', { facetId: facet.id, value: o.id })}
          >${o.label}<em>${o.count}</em></button>
        `)}
      </div>
    `;
  }

  _renderFacetList(facet, limit = 99) {
    const opts = this.options?.[facet.id] || [];
    const vals = this.sel?.[facet.id] || [];
    const shown = opts.filter((o) => o.count > 0 || vals.includes(o.id));
    if (!shown.length) return '';
    return html`
      <fieldset class="flist">
        <legend>${facet.label}</legend>
        ${shown.slice(0, limit).map((o) => {
          const hasLead = !!(o.icon || (o.id && facet.id === 'course'));
          const st = o.tone ? `--subj: var(--accent-${o.tone});` : (o.subject ? toneStyle(o.subject) : '');
          return html`
            <button
              type="button"
              class="fopt ${hasLead ? '' : 'no-lead'}"
              role="checkbox"
              aria-checked=${String(vals.includes(o.id))}
              style=${st}
              @click=${() => this._emit('shelf-facet', { facetId: facet.id, value: o.id })}
            >
              <span class="fbox">${shelfIcons.check}</span>
              ${o.icon ? html`<span class="fico">${subjectGlyph(o.icon)}</span>`
                : (o.id && facet.id === 'course' ? html`<span class="fthumb"><shelf-cover compact .cover=${o.cover || ''} .coverFallback=${o.coverFallback || ''} .subject=${o.subject}></shelf-cover></span>` : '')}
              <span class="flabel">${o.label}</span>
              <em>${o.count}</em>
            </button>
          `;
        })}
        ${shown.length > limit ? html`<p class="fmore">+ ${shown.length - limit} more in search</p>` : ''}
      </fieldset>
    `;
  }

  _renderActiveChips() {
    const chips = [];
    for (const f of this.facets || []) {
      if (f.primary) continue;
      const opts = this.options?.[f.id] || [];
      for (const v of this.sel?.[f.id] || []) {
        const o = opts.find((x) => x.id === v);
        chips.push({ facetId: f.id, value: v, label: o?.label || v });
      }
    }
    if (!chips.length) return '';
    return html`
      <div class="achips">
        ${chips.map((c) => html`
          <button type="button" class="achip" @click=${() => this._emit('shelf-facet', { facetId: c.facetId, value: c.value })}>
            ${c.label}${shelfIcons.close}
          </button>
        `)}
        <button type="button" class="achip-clear" @click=${() => this._emit('shelf-clear')}>Clear</button>
      </div>
    `;
  }

  render() {
    const primaryFacet = (this.facets || []).find((f) => f.primary);
    const railFacets = (this.facets || []).filter((f) => !f.primary);
    const nF = activeFacetCount(this.facets || [], this.sel || {});
    const q = this.query || '';

    return html`
      <div class="browse">
        <aside class="rail" aria-label="Filters">
          <slot name="rail-top"></slot>
          <div class="rail-head">
            <h3>Filter</h3>
            ${nF ? html`<button type="button" class="link-btn" @click=${() => this._emit('shelf-clear')}>Clear</button>` : ''}
          </div>
          ${railFacets.map((f) => this._renderFacetList(f, f.id === 'course' ? 8 : 99))}
        </aside>

        <div class="browse-main">
          <div class="main-top"><slot name="main-top"></slot></div>

          <div class="searchrow">
            <label class="search">
              ${shelfIcons.search}
              <input
                type="search"
                .value=${q}
                placeholder=${this.placeholder}
                autocomplete="off"
                aria-label="Search"
                @input=${(e) => this._emit('shelf-query', { value: e.target.value })}
              >
              ${q
                ? html`<button type="button" class="search-x" aria-label="Clear search" @click=${() => { this._emit('shelf-query', { value: '' }); this.focusSearch(); }}>${shelfIcons.close}</button>`
                : html`<kbd>/</kbd>`}
            </label>
            <button type="button" class="filters-btn" aria-label="Filters" @click=${() => this._emit('shelf-sheet-toggle', { open: true })}>
              ${shelfIcons.filter}<span>Filters</span>${nF ? html`<em>${nF}</em>` : ''}
            </button>
          </div>

          <div class="bar2">
            ${primaryFacet ? this._renderPrimarySeg(primaryFacet) : ''}
            ${this.showViewToggle || this.showSort ? html`
              <div class="viewctl">
                ${this.showViewToggle && !q.trim() ? html`
                  <button type="button" class="mini-seg" aria-label="Group by" @click=${() => this._emit('shelf-view', { value: this.view === 'course' ? 'flat' : 'course' })}>
                    ${this.view === 'course' ? html`${shelfIcons.stack}<span>By course</span>` : html`${shelfIcons.library}<span>All parts</span>`}
                  </button>
                ` : ''}
                ${this.showSort ? html`
                  <button type="button" class="mini-seg" aria-label="Sort" @click=${() => this._emit('shelf-sort', { value: this.sort === 'az' ? 'recent' : 'az' })}>
                    ${shelfIcons.sort}<span>${this.sort === 'az' ? 'A–Z' : 'Recent'}</span>
                  </button>
                ` : ''}
              </div>
            ` : ''}
          </div>

          ${this._renderActiveChips()}
          ${this.resultCountText ? html`<p class="result-count">${this.resultCountText}</p>` : ''}
          <slot></slot>
        </div>
      </div>

      ${this.sheetOpen ? html`
        <div class="scrim ${this._sheetFresh ? '' : 'is-still'}" @click=${() => this._emit('shelf-sheet-toggle', { open: false })}></div>
        <section class="sheet ${this._sheetFresh ? '' : 'is-still'}" role="dialog" aria-modal="true" aria-label=${this.sheetTitle}>
          <span class="grab" aria-hidden="true"></span>
          <header class="sheet-head">
            <h3>${this.sheetTitle}</h3>
            <button type="button" class="icon-btn" aria-label="Close" @click=${() => this._emit('shelf-sheet-toggle', { open: false })}>${shelfIcons.close}</button>
          </header>
          <div class="sheet-body">
            ${primaryFacet ? html`<fieldset class="flist"><legend>${primaryFacet.label}</legend>${this._renderPrimarySeg(primaryFacet)}</fieldset>` : ''}
            ${railFacets.map((f) => this._renderFacetList(f, 99))}
            ${this.showViewToggle ? html`
              <fieldset class="flist"><legend>Show</legend>
                <div class="seg">
                  <button type="button" role="radio" aria-checked=${String(this.view === 'course')} @click=${() => this._emit('shelf-view', { value: 'course' })}>By course</button>
                  <button type="button" role="radio" aria-checked=${String(this.view === 'flat')} @click=${() => this._emit('shelf-view', { value: 'flat' })}>All parts</button>
                </div>
              </fieldset>
            ` : ''}
            ${this.showSort ? html`
              <fieldset class="flist"><legend>Sort</legend>
                <div class="seg">
                  <button type="button" role="radio" aria-checked=${String(this.sort === 'recent')} @click=${() => this._emit('shelf-sort', { value: 'recent' })}>Recent</button>
                  <button type="button" role="radio" aria-checked=${String(this.sort === 'az')} @click=${() => this._emit('shelf-sort', { value: 'az' })}>A–Z</button>
                </div>
              </fieldset>
            ` : ''}
          </div>
          <footer class="sheet-foot">
            <button type="button" class="btn-ghost" @click=${() => this._emit('shelf-clear')}>Clear all</button>
            <button type="button" class="btn-3d btn-primary" @click=${() => this._emit('shelf-sheet-toggle', { open: false })}>${this.sheetCtaText}</button>
          </footer>
        </section>
      ` : ''}
    `;
  }
}

customElements.define('shelf-filter-bar', ShelfFilterBar);
