import { LitElement, html, css } from 'lit';
import { subjectOf, relTime } from '../../../core/shelfModel.js';
import { shelfIcons, subjectGlyph, toneStyle, renderRing, renderTestArt, shelfArtStyles } from './ShelfArt.js';
import { GamificationMixin } from '../../../core/mixins/GamificationMixin.js';
import { LookMixin } from '../../../core/mixins/LookMixin.js';
import './ShelfCover.js';

/**
 * <shelf-tile>: one item in Study's "Jump back in" grid.
 * Desktop: cover tile with subject chip, ⋯ menu (Open course page, Share),
 * and progress ring. Phone (<=720px): compact 88px horizontal row.
 */
export class ShelfTile extends LookMixin(GamificationMixin(LitElement)) {
  static properties = {
    entry: { type: Object },
    menuOpen: { type: Boolean },
  };

  static styles = [shelfArtStyles, css`
    :host { display: flex; flex-direction: column; min-width: 0; }
    .tile {
      position: relative; flex: 1; display: flex; flex-direction: column; text-decoration: none; color: inherit;
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
      box-shadow: 0 4px 0 var(--lip-color);
      transition: transform var(--motion-fast) var(--ease-settle), box-shadow var(--motion-fast) var(--ease-settle), border-color var(--motion-fast);
    }
    .tile:hover { transform: translateY(var(--hover-lift)); box-shadow: 0 6px 0 var(--lip-color); border-color: var(--border-hover); }
    .tile:active { transform: translateY(3px); box-shadow: 0 1px 0 var(--lip-color); }
    .tile-hit { position: absolute; inset: 0; z-index: 1; border-radius: inherit; }
    .tile-hit:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
    .tile-cover { position: relative; margin: 7px 7px 0; aspect-ratio: 16 / 10; border-radius: var(--radius-md); overflow: hidden; background: var(--bg-panel); }
    .tile-cover .chip-subj { top: 8px; left: 8px; }
    .tile-cover .chip-subj svg { width: 14px; height: 14px; }
    .tile-more {
      position: absolute; z-index: 3; top: 14px; right: 14px; width: 32px; height: 32px; display: grid; place-items: center;
      border-radius: 50%; background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); cursor: pointer; color: var(--text-soft);
      opacity: 0; transition: opacity var(--motion-fast); padding: 0;
    }
    .tile-more svg { width: 18px; height: 18px; display: block; }
    .tile:hover .tile-more, .tile:focus-within .tile-more, .tile-more[aria-expanded="true"] { opacity: 1; }
    @media (hover: none) { .tile-more { opacity: 1; } }
    .menu {
      position: absolute; z-index: 6; top: 52px; right: 10px; min-width: 190px; padding: 6px;
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md); box-shadow: var(--shadow-lg);
      animation: pop var(--motion-base) var(--ease-pop) both;
    }
    .menu a, .menu button {
      display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 12px; border: 0; border-radius: var(--radius-xs);
      background: transparent; cursor: pointer; font: inherit; font-weight: var(--fw-strong); text-align: left; text-decoration: none; color: inherit; box-sizing: border-box;
    }
    .menu a:hover, .menu button:hover { background: var(--bg-panel); }
    .menu svg { width: 18px; height: 18px; color: var(--text-muted); display: block; flex: none; }
    .tile-body {
      position: relative; flex: 1; padding: 12px 14px 14px;
      display: grid; grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto 1fr; gap: 5px;
    }
    .tile-title {
      font-family: var(--font-heading); font-weight: var(--fw-medium); font-size: 1.04rem; line-height: 1.22; padding-right: 40px;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    }
    .tile-next { font-size: 13.5px; color: var(--text-soft); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tile-next b { font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 10.5px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--subj); margin-right: 4px; }
    .tile-foot { align-self: end; display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: var(--fw-strong); color: var(--text-muted); white-space: nowrap; overflow: hidden; margin-top: 4px; }
    .dot { width: 3px; height: 3px; border-radius: 50%; background: currentColor; flex: none; }
    .tile-ring { position: absolute; z-index: 2; right: 10px; top: -24px; padding: 3px; border-radius: 50%; background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); box-shadow: 0 2px 0 var(--lip-color); }
    .tile.is-test .tile-cover .chip-subj svg { color: var(--subj); }

    @keyframes pop { from { opacity: 0; scale: 0.94; } }

    @media (max-width: 720px) {
      .tile { flex-direction: row; align-items: center; min-height: 88px; border-radius: var(--radius-md); box-shadow: 0 3px 0 var(--lip-color); }
      .tile-cover { width: 72px; aspect-ratio: 1; flex: none; margin: 7px; border-radius: var(--radius-sm); }
      .tile-cover .chip-subj, .tile-more, .menu { display: none; }
      .tile-body { padding: 8px 12px 8px 4px; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto auto auto; column-gap: 10px; row-gap: 2px; align-items: center; }
      .tile-title { grid-column: 1; -webkit-line-clamp: 1; padding-right: 0; font-size: 1rem; }
      .tile-next { grid-column: 1; }
      .tile-foot { grid-column: 1; margin-top: 0; }
      .tile-ring { position: static; grid-column: 2; grid-row: 1 / span 3; padding: 0; border: 0; box-shadow: none; background: none; }
      .tile:hover { transform: none; box-shadow: 0 3px 0 var(--lip-color); }
      .tile .test-art small, .tile .ta-lines, .tile .ta-sheet.back { display: none; }
      .tile .ta-sheet { width: 74%; justify-content: center; padding: 0; }
      .tile .ta-reading { font-size: 1rem; }
    }

    :host([data-look="plain"]) .tile,
    :host([data-look="plain"]) .tile-ring { box-shadow: var(--shadow-sm); border-width: 1px; }
    :host([data-look="plain"]) .tile:hover { transform: translateY(-1px); box-shadow: var(--shadow-md); }
    :host([data-look="plain"]) .tile:active { transform: none; }
  `];

  constructor() {
    super();
    this.entry = null;
    this.menuOpen = false;
  }

  _toggleMenu(e) {
    e.preventDefault();
    e.stopPropagation();
    this.dispatchEvent(new CustomEvent('shelf-menu-toggle', {
      detail: { id: this.entry?.course?.id },
      bubbles: true,
      composed: true,
    }));
  }

  _share(e) {
    e.preventDefault();
    e.stopPropagation();
    this.dispatchEvent(new CustomEvent('shelf-share', {
      detail: { course: this.entry?.course },
      bubbles: true,
      composed: true,
    }));
  }

  render() {
    const e = this.entry;
    if (!e) return '';

    if (e.kind === 'test') {
      const t = e.test;
      const qTotal = t.questions || 1;
      const ans = t.answered ?? 0;
      return html`
        <a class="tile is-test" href=${t.href} style=${toneStyle(t.subject)}>
          <span class="tile-cover">
            ${renderTestArt(t)}
            <span class="chip-subj on-cover">${shelfIcons.pause}Paused</span>
          </span>
          <span class="tile-body">
            <span class="tile-title">${t.title}</span>
            <span class="tile-next"><b>Next</b> Question ${Math.min(ans + 1, qTotal)} of ${qTotal}</span>
            <span class="tile-foot">
              ${t.lastAccessedAt ? html`<span>${relTime(t.lastAccessedAt)}</span><span class="dot"></span>` : ''}
              <span>${t.type === 'mock' ? 'Mock exam' : 'Practice test'}</span>
            </span>
            ${this.gamified ? html`<span class="tile-ring">${renderRing(ans / qTotal, { size: 40, label: `${ans}/${qTotal}` })}</span>` : ''}
          </span>
        </a>
      `;
    }

    const c = e.course;
    const sub = subjectOf(c.subject);
    const p = c.nextPart;
    const pct = Math.round((c.progress || 0) * 100);
    const nextTitle = c.nextLesson?.title || p?.title || '';
    const lessonPos = p && c.nextLessonIdx >= 0
      ? (c.multi && p.code ? `${p.code} · lesson ${c.nextLessonIdx + 1}/${p.total}` : `Lesson ${c.nextLessonIdx + 1} of ${p.total}`)
      : '';

    return html`
      <div class="tile" style=${toneStyle(c.subject)}>
        <a class="tile-hit" href=${c.nextLessonHref} aria-label="Continue ${c.title}"></a>
        <span class="tile-cover">
          <shelf-cover .cover=${c.cover || ''} .coverFallback=${c.coverFallback || ''} .subject=${c.subject} .heading=${c.title} .seed=${c.path}></shelf-cover>
          <span class="chip-subj on-cover">${subjectGlyph(sub.icon)}${sub.label}</span>
        </span>
        <button type="button" class="tile-more" aria-expanded=${String(!!this.menuOpen)} aria-label="More for ${c.title}" @click=${this._toggleMenu}>${shelfIcons.more}</button>
        ${this.menuOpen ? html`
          <div class="menu" role="menu">
            <a role="menuitem" href=${c.href}>${shelfIcons.open}Open course page</a>
            <button type="button" role="menuitem" @click=${this._share}>${shelfIcons.share}Share</button>
          </div>
        ` : ''}
        <span class="tile-body">
          <span class="tile-title">${c.title}</span>
          ${nextTitle ? html`<span class="tile-next"><b>Next</b> ${nextTitle}</span>` : html`<span class="tile-next"></span>`}
          <span class="tile-foot">
            ${c.lastAccessedAt ? html`<span>${relTime(c.lastAccessedAt)}</span>` : ''}
            ${c.lastAccessedAt && lessonPos ? html`<span class="dot"></span>` : ''}
            ${lessonPos ? html`<span>${lessonPos}</span>` : ''}
            ${!this.gamified ? html`<span class="dot"></span><span>${pct}%</span>` : ''}
          </span>
          ${this.gamified ? html`
            <span class="tile-ring">
              ${renderRing(c.multi && p && p.total ? p.done / p.total : c.progress, {
                size: 40,
                label: c.multi && p ? `${p.done}/${p.total}` : `${pct}%`,
              })}
            </span>
          ` : ''}
        </span>
      </div>
    `;
  }
}

customElements.define('shelf-tile', ShelfTile);
