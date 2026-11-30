import '../components/LookSlots.js';
import { LitElement, html, css } from 'lit';
import { LookMixin } from '../../core/mixins/LookMixin.js';
import { readSlipQr } from '../../core/assignment/slip.js';
import { btn3dStyles } from '../sharedStyles.js';
import { holdTeachLook, releaseTeachLook } from '../components/teach/teachLook.js';

/**
 * <slip-intake-view> - #/slip?s=1<payload>, what a student's slip QR opens
 * on the teacher's phone camera (P-141 WP2). Thin: reads the slip
 * (readSlipQr), shows who and what, and keeps the slip payload (as ?s=...) in sessionStorage
 * ('coauthor:pending-slip') for Teach's class view (WP4) to pick up.
 * The score is not verified here; the class view checks the code.
 */
export const PENDING_SLIP_KEY = 'coauthor:pending-slip';

const sum = (a) => Math.round((a || []).reduce((s, v) => s + (Number(v) || 0), 0) * 100) / 100;

export class SlipIntakeView extends LookMixin(LitElement) {
  static properties = {
    s: { type: String },
    _res: { state: true },
  };

  static styles = [btn3dStyles, css`
    :host { display: block; min-height: 100vh; background: var(--bg-base); color: var(--text-main); font-family: var(--font-family); }
    *, *::before, *::after { box-sizing: border-box; }
    .bar { max-width: 620px; margin: 0 auto; padding: var(--space-4) var(--space-4) 0; }
    .bar a { color: inherit; text-decoration: none; display: inline-flex; align-items: center; min-height: 44px; }
    main { max-width: 620px; margin: 0 auto; padding: var(--space-4) var(--space-4) var(--space-7); }
    .panel { background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-xl);
      box-shadow: var(--press-2) var(--lip-color), var(--shadow-lg); padding: var(--space-5); display: flex; flex-direction: column; gap: var(--space-4); }
    .kicker { margin: 0; font: var(--fw-heavy) 0.875rem/1.3 var(--font-ui); letter-spacing: var(--kicker-tracking, 0.12em); text-transform: uppercase; color: var(--primary-text); }
    h1 { margin: 0; font-family: var(--font-heading); font-size: var(--fs-h2); line-height: var(--lh-tight); overflow-wrap: anywhere; }
    p { margin: 0; font-size: 1rem; line-height: var(--lh-body); }
    dl { margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-2) var(--space-4); }
    dt { font: var(--fw-strong) 0.875rem/1.3 var(--font-ui); color: var(--text-muted); }
    dd { margin: 0; font: var(--fw-heavy) 1rem/1.35 var(--font-family); overflow-wrap: anywhere; }
    .row { display: flex; flex-wrap: wrap; gap: var(--space-3); }
    .row .btn-3d { display: inline-flex; align-items: center; justify-content: center; min-height: 48px; text-decoration: none; flex: 1 1 200px; }
    :host([data-look="plain"]) .panel { border-width: 1px; border-radius: 12px; box-shadow: var(--shadow-lg); }
  `];

  constructor() {
    super();
    this.s = '';
    this._res = null;
  }

  connectedCallback() {
    super.connectedCallback();
    holdTeachLook();
  }

  disconnectedCallback() {
    releaseTeachLook();
    super.disconnectedCallback();
  }

  willUpdate(changed) {
    if (changed.has('s')) {
      this._res = readSlipQr(`?s=${this.s || ''}`);
      if (this._res.ok) {
        // Store the slip payload itself, never window.location.hash: willUpdate
        // can run again after "Open Teach" navigates, and the hash is then
        // #/teach/results/<id> with no s= (08 verify item 1).
        try { sessionStorage.setItem(PENDING_SLIP_KEY, JSON.stringify({ hash: `?s=${this.s}`, at: Date.now() })); } catch { /* storage off */ }
      }
    }
  }

  render() {
    const r = this._res;
    let body;
    if (!r?.ok) {
      body = html`<article class="panel" role="alert">
        <p class="kicker">Result slip</p>
        <h1>This slip did not open</h1>
        <p>${r?.error || 'This is not a CoAuthor result slip.'}</p>
        <div class="row"><a class="btn-3d btn-secondary" href="#/teach">Open Teach</a></div>
      </article>`;
    } else {
      const sl = r.slip;
      body = html`<article class="panel">
        <p class="kicker">Result slip</p>
        <h1>${sl.n}</h1>
        <dl>
          <div><dt>Roll</dt><dd>${sl.r || '-'}</dd></div>
          <div><dt>Try</dt><dd>${sl.t}</dd></div>
          <div><dt>Score</dt><dd>${sum(sl.m)} / ${sum(sl.x)}</dd></div>
          <div><dt>Check code</dt><dd>${r.code ? `${r.code.slice(0, 3)}-${r.code.slice(3)}` : '-'}</dd></div>
        </dl>
        <p>Open Teach to add this slip to the class results.</p>
        <div class="row"><a class="btn-3d btn-primary" data-act="open-teach" href="#/teach/results/${encodeURIComponent(sl.a)}">Open Teach to add this slip</a></div>
      </article>`;
    }
    return html`<header class="bar"><a href="#/" aria-label="CoAuthor home"><app-logo></app-logo></a></header><main>${body}</main>`;
  }
}

if (!customElements.get('slip-intake-view')) customElements.define('slip-intake-view', SlipIntakeView);
