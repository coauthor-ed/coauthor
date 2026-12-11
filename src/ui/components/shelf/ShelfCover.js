import { LitElement, html, css } from 'lit';
import { subjectOf } from '../../../core/shelfModel.js';
import { subjectGlyph } from './ShelfArt.js';
import { LookMixin } from '../../../core/mixins/LookMixin.js';
import '../LookSlots.js';

/**
 * <shelf-cover>: course cover art for the Home shelf.
 * Uses the bundle's real `cover` (showcase.cover), falls back to `coverFallback`
 * (cover.jpg) if the primary fails or is absent, else renders a drawn Quill-look
 * stand-in tile (or <look-cover> in Plain when no real cover is available).
 */
export class ShelfCover extends LookMixin(LitElement) {
  static properties = {
    cover: { type: String },
    coverFallback: { type: String },
    subject: { type: String },
    heading: { type: String },
    seed: { type: String },
    compact: { type: Boolean, reflect: true },
    eager: { type: Boolean },
    _failedPrimary: { state: true },
    _failedFallback: { state: true },
  };

  static styles = css`
    :host {
      display: block;
      width: 100%;
      height: 100%;
      position: relative;
      overflow: hidden;
    }
    .cover-img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    look-cover {
      display: block;
      width: 100%;
      height: 100%;
    }
    look-cover > * {
      width: 100%;
      height: 100%;
    }
    /* Drawn stand-in cover: a small lit world (CARD.md 1-4). */
    .cover-art {
      position: relative;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: color-mix(in srgb, var(--subj, var(--accent-blue)) 16%, var(--bg-surface));
    }
    .ca-sun {
      position: absolute; left: 9%; top: 12%; width: 22%; aspect-ratio: 1; border-radius: 50%;
      background: color-mix(in srgb, var(--accent-gold) 55%, transparent);
    }
    .ca-dot {
      position: absolute; border-radius: 50%;
      background: color-mix(in srgb, var(--subj, var(--accent-blue)) 30%, transparent);
    }
    .ca-dot.d1 { width: 7%; aspect-ratio: 1; right: 14%; top: 16%; }
    .ca-dot.d2 { width: 4%; aspect-ratio: 1; right: 26%; top: 34%; }
    .ca-dot.d3 { width: 5%; aspect-ratio: 1; left: 30%; top: 24%; }
    .ca-floor {
      position: absolute; left: -10%; right: -10%; bottom: -30%; height: 58%; border-radius: 50%;
      background: color-mix(in srgb, var(--subj, var(--accent-blue)) 28%, var(--bg-surface));
      border-top: 3px solid color-mix(in srgb, var(--subj, var(--accent-blue)) 45%, var(--bg-surface));
    }
    .ca-hero {
      position: absolute; left: 50%; top: 50%; translate: -50% -56%; width: 36%; aspect-ratio: 1;
      display: grid; place-items: center; border-radius: 26%;
      background: var(--subj, var(--accent-blue)); color: var(--on-accent);
      border: 3px solid color-mix(in srgb, var(--subj, var(--accent-blue)) 65%, var(--text-main));
      box-shadow:
        inset 0 6px 0 color-mix(in srgb, var(--reveal-on-scrim) 22%, transparent),
        0 6px 0 color-mix(in srgb, var(--subj, var(--accent-blue)) 65%, var(--text-main));
    }
    .ca-hero svg { width: 56%; height: 56%; display: block; }

    :host([compact]) .ca-sun,
    :host([compact]) .ca-dot { display: none; }
    :host([compact]) .ca-hero { border-width: 2px; box-shadow: none; }

    :host([data-look="plain"]) .ca-hero { box-shadow: none; border-width: 1.5px; }
  `;

  constructor() {
    super();
    this.cover = '';
    this.coverFallback = '';
    this.subject = '';
    this.heading = '';
    this.seed = '';
    this.compact = false;
    this.eager = false;
    this._failedPrimary = false;
    this._failedFallback = false;
  }

  willUpdate(changed) {
    if (changed.has('cover')) this._failedPrimary = false;
    if (changed.has('coverFallback')) this._failedFallback = false;
  }

  render() {
    const primaryUrl = !this._failedPrimary && this.cover ? this.cover : '';
    const fallbackUrl = !primaryUrl && !this._failedFallback && this.coverFallback ? this.coverFallback : '';
    const imgUrl = primaryUrl || fallbackUrl;

    if (imgUrl) {
      return html`
        <img
          class="cover-img"
          src=${imgUrl}
          alt=""
          loading=${this.eager ? 'eager' : 'lazy'}
          decoding="async"
          @error=${() => {
            if (primaryUrl) this._failedPrimary = true;
            else this._failedFallback = true;
          }}
        >
      `;
    }

    const sub = subjectOf(this.subject);
    if (this.look === 'plain' && !this.compact && this.heading) {
      return html`<look-cover seed=${this.seed || this.heading} subject=${sub.label} heading=${this.heading}></look-cover>`;
    }

    return html`
      <div class="cover-art" style="--subj: var(--accent-${sub.tone});" aria-hidden="true">
        <span class="ca-sun"></span>
        <span class="ca-dot d1"></span>
        <span class="ca-dot d2"></span>
        <span class="ca-dot d3"></span>
        <span class="ca-floor"></span>
        <span class="ca-hero">${subjectGlyph(sub.icon)}</span>
      </div>
    `;
  }
}

customElements.define('shelf-cover', ShelfCover);
