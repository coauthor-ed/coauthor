import { LitElement, html, css } from 'lit';
import { AuthService } from '../../core/AuthService.js';
import { btn3dStyles } from '../sharedStyles.js';
import { LookMixin } from '../../core/mixins/LookMixin.js';

/**
 * <name-step>: "Who learns on this device?" (D49). Names the unnamed
 * placeholder profile (AuthService autoCreated) in place, through
 * AuthService.upgradeProfile, the same upgrade OnboardingFlow uses: one
 * profile, never a second, so progress made before stays with it.
 *
 * Used by the parent area (required, before the gate) and by the shelf
 * card "Add your name and class" (dismissible; the card owns the close).
 * Name is required, class is optional (tap again to clear).
 *
 * Fires 'name-saved' (bubbles, composed) with detail { profile }.
 * Student-runtime look, tokens only (ui-ux-design-system.md).
 */
const GRADES = ['8', '9', '10', '11', '12'];

export class NameStep extends LookMixin(LitElement) {
  static properties = {
    heading: { type: String },
    sub: { type: String },
    action: { type: String },
    /** 'page' (own card, parent area) or 'inline' (inside the shelf card). */
    variant: { type: String, reflect: true },
    _name: { state: true },
    _grade: { state: true },
    _busy: { state: true },
    _err: { state: true },
  };

  static styles = [btn3dStyles, css`
    :host { display: block; color: var(--text-main); font-family: var(--font-family); }
    form { display: grid; gap: var(--space-4); }
    :host([variant="page"]) form {
      width: min(460px, 100%);
      margin: 0 auto;
      box-sizing: border-box;
      padding: var(--space-6) var(--space-5);
      border: var(--rule-w, 2px) solid var(--border-color);
      border-radius: var(--radius-xl);
      background: var(--bg-surface);
      box-shadow: var(--lip) var(--lip-color);
    }
    h2 {
      margin: 0;
      font-family: var(--font-heading);
      font-size: var(--fs-h2, 1.5rem);
      line-height: 1.15;
    }
    :host([variant="inline"]) h2 { font-size: var(--fs-h3, 1.15rem); }
    .sub { margin: calc(-1 * var(--space-2)) 0 0; color: var(--text-muted); line-height: 1.5; }
    label, .lbl { display: block; font-weight: var(--fw-heavy); margin-bottom: var(--space-2); }
    .opt { font-weight: var(--fw-medium); color: var(--text-muted); }
    input {
      width: 100%;
      box-sizing: border-box;
      min-height: 48px;
      padding: 10px 14px;
      font: inherit;
      font-size: 1.05rem;
      border-radius: var(--radius-sm);
      border: var(--rule-w, 2px) solid var(--border-color);
      background: var(--bg-base);
      color: var(--text-main);
    }
    input::placeholder { color: var(--text-soft); }
    input:focus-visible, .chip:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    .chips { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .chip {
      font: inherit;
      font-weight: var(--fw-heavy);
      min-width: 48px;
      min-height: 44px;
      padding: 8px 14px;
      cursor: pointer;
      border-radius: var(--radius-pill);
      border: var(--rule-w, 2px) solid var(--border-color);
      background: var(--bg-surface);
      color: var(--text-main);
      box-shadow: var(--lip) var(--lip-color);
    }
    .chip:active { transform: translateY(2px); box-shadow: none; }
    .chip[aria-pressed='true'] {
      background: var(--primary-color);
      border-color: var(--primary-color);
      color: var(--on-primary);
    }
    .row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); }
    .note { margin: 0; font-size: var(--fs-small, 0.88rem); color: var(--text-muted); line-height: 1.45; }
    .error { margin: 0; color: var(--error-text, var(--text-main)); font-weight: var(--fw-strong); }
    :host([data-look="plain"]) .chip { box-shadow: none; font-weight: 600; }
    :host([data-look="plain"][variant="page"]) form { box-shadow: none; border-width: 1px; }
    @media (prefers-reduced-motion: reduce) { .chip:active { transform: none; } }
  `];

  constructor() {
    super();
    this.heading = 'Who learns on this device?';
    this.sub = '';
    this.action = 'Save';
    this.variant = 'page';
    this._name = '';
    this._grade = '';
    this._busy = false;
    this._err = '';
  }

  firstUpdated() {
    if (this.variant === 'page') this.renderRoot.querySelector('input')?.focus({ preventScroll: true });
  }

  async _submit(e) {
    e.preventDefault();
    const name = this._name.trim();
    if (!name || this._busy) return;
    this._busy = true;
    this._err = '';
    try {
      const fields = { name };
      // Class is optional: a chosen class makes this a school learner.
      if (this._grade) { fields.grade = parseInt(this._grade, 10); fields.learner = 'school'; }
      const profile = await AuthService.upgradeProfile(fields);
      window.dispatchEvent(new Event('profile-changed'));
      this.dispatchEvent(new CustomEvent('name-saved', { detail: { profile }, bubbles: true, composed: true }));
    } catch (err) {
      console.error('[name-step] save failed', err);
      this._err = 'The name could not be saved. Please try again.';
    } finally {
      this._busy = false;
    }
  }

  render() {
    const id = this.variant === 'inline' ? 'ns-i' : 'ns-p';
    return html`
      <form @submit=${this._submit} aria-labelledby="${id}-h">
        <h2 id="${id}-h">${this.heading}</h2>
        ${this.sub ? html`<p class="sub">${this.sub}</p>` : ''}
        <div>
          <label for="${id}-name">Name</label>
          <input id="${id}-name" type="text" autocomplete="given-name" maxlength="40" placeholder="First name"
            .value=${this._name} @input=${(e) => { this._name = e.target.value; }}>
        </div>
        <div role="group" aria-labelledby="${id}-g">
          <span class="lbl" id="${id}-g">Class <span class="opt">(optional)</span></span>
          <div class="chips">
            ${GRADES.map((g) => html`<button type="button" class="chip" aria-pressed=${this._grade === g ? 'true' : 'false'}
              aria-label="Class ${g}" @click=${() => { this._grade = this._grade === g ? '' : g; }}>${g}</button>`)}
          </div>
        </div>
        ${this._err ? html`<p class="error" role="alert">${this._err}</p>` : ''}
        <div class="row">
          <button class="btn-3d btn-primary" type="submit" ?disabled=${this._busy || !this._name.trim()}>
            ${this._busy ? 'Saving...' : this.action}</button>
          <p class="note">Stays on this device only.</p>
        </div>
      </form>`;
  }
}

customElements.define('name-step', NameStep);
