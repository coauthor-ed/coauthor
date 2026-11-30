import { LitElement, html, css } from 'lit';
import { ShowcaseService, SHOWCASE_BUNDLE } from '../../core/ShowcaseService.js';
import { continueToLesson, landingConfig, cardData } from './firstVisit.js';
import './LessonFragment.js';

/**
 * <try-card>: the embed route #/try/<cardId> (landing revamp brief 02e item 5).
 * The org site shows one first-screen card in an iframe. Slim path: no
 * AppShell, no SW registration (src/app.js bootTry). ONE bare
 * <lesson-fragment> (mountPlugin inside) and its end panel, nothing else.
 *
 * Continue: a plain link with target _top to #/try/<cardId>?continue=1 on
 * the engine itself, so the TOP window leaves the org site for the app.
 * Opened with ?continue=1 (top window), the card adds the live course and
 * opens the lesson at once (firstVisit.continueToLesson), as the first
 * screen does; app.js then boots the full app on the lesson route.
 *
 * Attribute: card-id (an id from showcase/landing.json).
 */
const t = (v) => (v && typeof v === 'object' ? v.en ?? '' : v ?? '');

function wantsContinue() {
  const q = String(window.location.hash || '').split('?')[1] || '';
  return new URLSearchParams(q).get('continue') === '1';
}

export class TryCard extends LitElement {
  static properties = {
    cardId: { type: String, attribute: 'card-id' },
    _card: { state: true },
    _data: { state: true },
    _fail: { state: true },
    _busy: { state: true },
    _openFail: { state: true },
  };

  static styles = css`
    :host {
      display: block; box-sizing: border-box; min-height: 100vh;
      padding: 12px 16px 16px;
      background: var(--bg-base); color: var(--text-main);
      font-family: var(--font-family, sans-serif);
    }
    * { box-sizing: border-box; }
    .msg { margin: 0; padding: 16px 0; color: var(--text-muted); }
    .msg.err { color: var(--error-text); }
    .end { margin-top: 4px; padding-top: 14px; border-top: 2px dashed var(--border-color); }
    .end p { margin: 0 0 10px; color: var(--text-muted); font-size: 0.95rem; line-height: 1.4; }
    .go {
      display: flex; align-items: center; justify-content: center;
      min-height: 48px; width: 100%; padding: 6px 16px; margin-bottom: 5px;
      border-radius: var(--radius-pill, 999px);
      background: var(--landing-cta); color: var(--landing-on-cta); box-shadow: 0 4px 0 var(--landing-cta-lip);
      font-family: var(--font-heading); font-weight: var(--fw-strong, 700); font-size: 1.02rem; text-decoration: none;
    }
    .go:focus-visible { outline: 3px solid var(--focus-ring, var(--primary-color)); outline-offset: 2px; }
  `;

  constructor() {
    super();
    this.cardId = '';
    this._card = null;
    this._data = null;
    this._fail = '';
    this._busy = false;
    this._openFail = false;
    this._onHash = () => { if (wantsContinue()) this._open(); };
  }

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('hashchange', this._onHash);
    this._load();
  }

  disconnectedCallback() {
    window.removeEventListener('hashchange', this._onHash);
    super.disconnectedCallback();
  }

  async _load() {
    try {
      const cfg = await landingConfig();
      const card = (cfg.cards || []).find((c) => c?.id === this.cardId && c?.item);
      if (!card) throw new Error('no card ' + this.cardId);
      this._card = card;
      if (wantsContinue() && this._canContinue()) { this._open(); return; }
      this._data = await cardData(card.item, (it) => ShowcaseService.load(it));
    } catch (e) {
      console.warn('[try-card] not loaded:', e?.message);
      this._fail = 'This example could not load.';
    }
  }

  _canContinue() {
    return !!(this._card?.continue?.manifestUrl && this._card?.continue?.lesson);
  }

  /** Top window only: add the course and open the lesson (app.js boots the full app on the new hash). */
  async _open() {
    if (this._busy || !this._canContinue()) return;
    this._busy = true;
    this._openFail = false;
    try {
      await continueToLesson(this._card.continue);
    } catch (e) {
      console.warn('[try-card] continue failed:', e?.message);
      this._busy = false;
      this._openFail = true;
      if (!this._data) this._data = await ShowcaseService.load(this._card.item).catch(() => null);
    }
  }

  _href() {
    return `${window.location.href.split('#')[0]}#/try/${encodeURIComponent(this.cardId)}?continue=1`;
  }

  render() {
    if (this._fail) return html`<p class="msg err" role="alert">${this._fail}</p>`;
    if (this._busy) return html`<p class="msg" role="status">Opening the lesson...</p>`;
    if (!this._data) return html`<p class="msg" role="status">Loading...</p>`;
    const c = this._card;
    return html`
      <lesson-fragment .data=${this._data} .bundleId=${SHOWCASE_BUNDLE}>
        <div class="end" slot="end">
          ${this._canContinue() ? html`
            <p>From the lesson: ${t(c.continue.title)}</p>
            <a class="go" href=${this._href()} target="_top">Continue in the actual lesson</a>` : ''}
          ${this._openFail ? html`<p class="msg err" role="alert">The lesson did not open. Check your internet connection and try again.</p>` : ''}
        </div>
      </lesson-fragment>`;
  }
}

if (!customElements.get('try-card')) customElements.define('try-card', TryCard);
