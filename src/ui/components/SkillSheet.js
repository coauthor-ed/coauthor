import { LitElement, html, css, nothing } from 'lit';
import { LookMixin } from '../../core/mixins/LookMixin.js';
import { iconClose, iconArrowRight, iconCheck } from '../icons/uiIcons.js';

function locText(v, lang = 'en') {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object') return typeof v[lang] === 'string' ? v[lang] : (typeof v.en === 'string' ? v.en : '');
  return '';
}

function targetIconSvg() {
  return html`
    <svg class="skill-icon" viewBox="0 0 48 48" aria-hidden="true">
      <circle class="ring-outer" cx="24" cy="24" r="19" fill="none" stroke-width="3"></circle>
      <circle class="ring-mid" cx="24" cy="24" r="11.5" fill="none" stroke-width="3"></circle>
      <circle class="ring-core" cx="24" cy="24" r="4.5"></circle>
    </svg>
  `;
}

/**
 * <skill-sheet>: modal / mobile bottom-sheet listing a course's Level 0 / 3 / 4
 * skill mastery progress (from SkillService.summaryForBundle()). Mirrors <museum-sheet>.
 */
export class SkillSheet extends LookMixin(LitElement) {
  static properties = {
    summary: { type: Object },
    courseTitle: { type: String },
  };

  static styles = css`
    :host { position: fixed; inset: 0; z-index: 2000; }
    *, *::before, *::after { box-sizing: border-box; }
    dialog {
      position: fixed; inset: 0; width: 100%; height: 100%; max-width: none; max-height: none;
      margin: 0; padding: 0; border: 0; background: transparent; color: var(--text-main);
      overflow: hidden; font-family: var(--font-family);
    }
    dialog::backdrop { background: transparent; }
    .scrim { position: absolute; inset: 0; background: var(--scrim); animation: fade var(--motion-base) ease-out both; }
    .panel {
      position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
      width: min(760px, calc(100% - 2 * var(--space-5))); max-height: calc(100% - 2 * var(--space-5));
      overflow-y: auto; overscroll-behavior: contain;
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-xl);
      box-shadow: var(--press-2) var(--lip-color), var(--shadow-lg);
      padding: var(--space-5) var(--space-5) var(--space-4);
      animation: sheet-in var(--motion-slow) var(--ease-spring) both;
    }
    @keyframes sheet-in { from { opacity: 0; transform: translate(-50%, calc(-50% + 16px)) scale(0.98); } to { opacity: 1; transform: translate(-50%, -50%); } }
    @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
    .close {
      position: absolute; top: var(--space-3); right: var(--space-3); z-index: 2;
      width: 44px; height: 44px; display: inline-flex; align-items: center; justify-content: center;
      border-radius: var(--radius-pill); border: var(--rule-w) solid var(--border-color);
      background: var(--bg-surface); color: var(--text-main); box-shadow: var(--lip) var(--lip-color); cursor: pointer;
    }
    .close svg { width: 20px; height: 20px; }
    .close:active { transform: translateY(var(--press-travel-sm, 3px)); box-shadow: none; }
    .close:focus-visible { outline: var(--focus-ring); outline-offset: 2px; }
    .head { padding-right: 54px; margin-bottom: var(--space-4); }
    .kicker {
      display: block; font-size: 0.78rem; font-weight: var(--fw-strong); letter-spacing: 0.08em;
      text-transform: uppercase; color: var(--text-muted); margin-bottom: 4px;
    }
    h2 {
      margin: 0 0 6px; font-family: var(--font-heading); font-size: 1.35rem;
      line-height: 1.25; font-weight: var(--heading-weight, 700); color: var(--text-main);
    }
    .counts { font-size: 0.92rem; color: var(--text-soft); margin: 0; }
    .list {
      list-style: none; margin: 0 0 var(--space-4); padding: 0;
      display: flex; flex-direction: column; gap: var(--space-3);
    }
    .row {
      display: flex; flex-direction: column; gap: 6px;
      padding: var(--space-3) var(--space-4);
      background: var(--bg-panel); border: var(--rule-w) solid var(--border-color);
      border-radius: var(--radius-md);
    }
    .row-top {
      display: flex; align-items: flex-start; justify-content: space-between;
      flex-wrap: wrap; gap: var(--space-2);
    }
    .skill-title {
      font-size: 1rem; font-weight: var(--fw-strong); color: var(--text-main); line-height: 1.35;
      flex: 1 1 220px;
    }
    .pill {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 4px 10px; border-radius: var(--radius-pill);
      font-size: 0.82rem; font-weight: var(--fw-heavy); white-space: nowrap;
      border: 1px solid var(--border-color); background: var(--bg-surface); color: var(--text-muted);
    }
    .pill svg { width: 14px; height: 14px; }
    .pill.lvl-3 {
      background: var(--primary-light); color: var(--primary-color); border-color: var(--primary-color);
    }
    .pill.lvl-4 {
      background: var(--success-bg); color: var(--success-text); border-color: var(--success-text);
    }
    .desc { margin: 0; font-size: 0.9rem; color: var(--text-soft); line-height: 1.45; }
    .hint { margin: 0; font-size: 0.86rem; color: var(--text-muted); line-height: 1.4; }
    .lede {
      margin: 0; padding-top: var(--space-3); border-top: 1px solid var(--border-color);
      color: var(--text-muted); font-size: 0.86rem; line-height: 1.5;
    }
    @media (max-width: 600px) {
      .panel {
        left: 0; right: 0; bottom: 0; top: auto; width: 100%; max-height: calc(100% - var(--space-5)); transform: none;
        border-radius: var(--radius-xl) var(--radius-xl) 0 0; border-bottom: 0; box-shadow: var(--shadow-lg);
        padding: var(--space-5) var(--space-3) calc(var(--space-4) + env(safe-area-inset-bottom, 0px));
        animation-name: sheet-up;
      }
      @keyframes sheet-up { from { transform: translateY(40px); opacity: 0; } to { transform: none; opacity: 1; } }
    }
    @media (prefers-reduced-motion: reduce) { .panel, .scrim { animation: none; } }
    :host([data-look="plain"]) .panel { border-width: 1px; border-radius: 12px; box-shadow: var(--shadow-lg); animation-timing-function: ease-out; }
    :host([data-look="plain"]) .close { box-shadow: none; border-width: 1px; }
    :host([data-look="plain"]) h2 { font-family: var(--font-heading); font-weight: 500; }
    :host([data-look="plain"]) .row { border-width: 1px; background: var(--bg-surface); }
    @media (max-width: 600px) { :host([data-look="plain"]) .panel { border-radius: 12px 12px 0 0; } }
    :host([data-look="comic"]) .panel { border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 6px; box-shadow: var(--comic-offset) 0 var(--comic-shadow); }
    :host([data-look="comic"]) .close { border: var(--comic-ink-w-thin) solid var(--comic-ink); box-shadow: 2px 2px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .row { border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 4px; }
  `;

  constructor() {
    super();
    this.summary = null;
    this.courseTitle = '';
    this._opener = null;
  }

  connectedCallback() {
    super.connectedCallback();
    this._opener = this._opener || document.activeElement;
  }

  firstUpdated() {
    const dlg = this.renderRoot.querySelector('dialog');
    try { dlg.showModal(); } catch { dlg.setAttribute('open', ''); }
    this.renderRoot.querySelector('.close')?.focus();
  }

  _close() {
    const dlg = this.renderRoot.querySelector('dialog');
    try { dlg?.close(); } catch { /* already closed */ }
    this.dispatchEvent(new CustomEvent('close'));
    const back = this._opener;
    this.remove();
    if (back && back.isConnected) back.focus?.();
  }

  render() {
    const s = this.summary || { items: [], mastered: 0, practising: 0, notStarted: 0, total: 0 };
    const bits = [];
    if (s.mastered) bits.push(`${s.mastered} mastered`);
    if (s.practising) bits.push(`${s.practising} practising`);
    if (s.notStarted) bits.push(`${s.notStarted} not started`);
    return html`
      <dialog aria-label="Skills progress" @cancel=${(e) => { e.preventDefault(); this._close(); }}>
        <div class="scrim" @click=${() => this._close()}></div>
        <section class="panel" data-testid="skill-sheet-panel">
          <button class="close" type="button" aria-label="Close" @click=${() => this._close()}>${iconClose}</button>
          <header class="head">
            <span class="kicker">${this.courseTitle || 'Course skills'}</span>
            <h2>Skills Mastery</h2>
            <p class="counts">${bits.join(' \u00b7 ') || `${s.total} skills`}</p>
          </header>
          <ul class="list">
            ${(s.items || []).map((item) => {
              const title = locText(item.title) || item.skillId;
              const desc = locText(item.description);
              return html`
                <li class="row" data-skill-id=${item.skillId} data-skill-level=${String(item.level)}>
                  <div class="row-top">
                    <span class="skill-title">${title}</span>
                    <span class="pill lvl-${item.level}">
                      ${item.level === 4 ? iconCheck : nothing}
                      ${item.statusLabel}
                    </span>
                  </div>
                  ${desc ? html`<p class="desc">${desc}</p>` : nothing}
                  <p class="hint">${item.hintText}</p>
                </li>
              `;
            })}
          </ul>
          <p class="lede">
            Finishing a guided lesson activity moves a skill to <strong>Practising</strong>.
            Answering standalone practice checks right on the first try without hints across at least two separate days confirms <strong>Mastered</strong>.
          </p>
        </section>
      </dialog>
    `;
  }
}

if (!customElements.get('skill-sheet')) customElements.define('skill-sheet', SkillSheet);

/** Opens the skills mastery sheet over the page; only one at a time. */
export function openSkillSheet({ summary, courseTitle = '', onClose, opener } = {}) {
  document.querySelector('skill-sheet')?.remove();
  const el = document.createElement('skill-sheet');
  el.summary = summary;
  el.courseTitle = courseTitle;
  if (opener) el._opener = opener;
  if (onClose) el.addEventListener('close', onClose, { once: true });
  document.body.appendChild(el);
  return el;
}

/**
 * <skill-summary-card>: reusable summary button card for CourseDashboard & ModuleDashboard.
 * Hides itself cleanly when `!summary?.show`.
 */
export class SkillSummaryCard extends LookMixin(LitElement) {
  static properties = {
    summary: { type: Object },
    courseTitle: { type: String },
  };

  static styles = css`
    :host { display: block; }
    *, *::before, *::after { box-sizing: border-box; }
    .card {
      display: grid; grid-template-columns: 48px minmax(0, 1fr) auto; align-items: center; gap: var(--space-4);
      width: 100%; min-height: 64px; margin: 0; padding: var(--space-3) 20px var(--space-3) var(--space-3);
      font: inherit; text-align: left; cursor: pointer; color: var(--text-main);
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
      box-shadow: var(--raise-rest, var(--press-1) var(--lip-color));
      transition: transform 120ms, box-shadow 120ms, border-color var(--motion-fast);
    }
    .card:hover { border-color: var(--raise-hover-rule, var(--primary-color)); transform: translateY(var(--hover-lift, -1px)); }
    .card:active { transform: translateY(var(--press-travel-sm, 2px)); box-shadow: none; }
    .card:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
    .skill-icon { width: 44px; height: 44px; display: block; }
    .ring-outer { stroke: var(--border-color); }
    .ring-mid { stroke: var(--primary-color); }
    .ring-core { fill: var(--success-text); }
    .text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .kicker {
      font-size: 0.74rem; font-weight: var(--fw-strong); letter-spacing: 0.08em;
      text-transform: uppercase; color: var(--text-muted);
    }
    .title {
      font-family: var(--font-heading); font-size: 1.08rem; line-height: 1.25;
      font-weight: var(--heading-weight, 700); color: var(--text-main);
    }
    .sub { font-size: 0.86rem; color: var(--text-soft); }
    .next { font-size: 0.8rem; color: var(--text-muted); margin-top: 1px; }
    .go {
      display: inline-flex; align-items: center; gap: 4px;
      font-size: 0.9rem; font-weight: var(--fw-strong); color: var(--primary-color); white-space: nowrap;
    }
    .go svg { width: 16px; height: 16px; }
    :host([data-look="plain"]) .card {
      grid-template-columns: minmax(0, 1fr) auto; padding: var(--space-4) 24px;
      border-width: 1px; box-shadow: none;
    }
    :host([data-look="plain"]) .card:hover { transform: none; background: var(--bg-panel); }
    :host([data-look="plain"]) .skill-icon { display: none; }
    :host([data-look="plain"]) .title { font-family: var(--font-family); font-size: 1.1rem; font-weight: 600; }
    :host([data-look="comic"]) .card {
      background-color: var(--comic-paper); border: var(--comic-ink-w) solid var(--comic-ink);
      border-radius: 4px; box-shadow: var(--comic-offset) 0 var(--comic-shadow);
    }
    @media (max-width: 640px) {
      .card { grid-template-columns: 40px minmax(0, 1fr); padding: 12px 15px 12px 12px; gap: var(--space-3); }
      .skill-icon { width: 38px; height: 38px; }
      .go { display: none; }
      :host([data-look="plain"]) .card { grid-template-columns: minmax(0, 1fr); padding: 14px 16px; }
    }
    @media (prefers-reduced-motion: reduce) { .card { transition: none; } }
  `;

  constructor() {
    super();
    this.summary = null;
    this.courseTitle = '';
  }

  _open(e) {
    if (!this.summary?.show) return;
    openSkillSheet({
      summary: this.summary,
      courseTitle: this.courseTitle,
      opener: e?.currentTarget || this,
    });
  }

  render() {
    const s = this.summary;
    if (!s || !s.show) return nothing;
    const bits = [];
    if (s.mastered) bits.push(`${s.mastered} mastered`);
    if (s.practising) bits.push(`${s.practising} practising`);
    if (s.notStarted && !s.mastered && !s.practising) bits.push(`${s.total} skills to practise`);
    else if (s.notStarted) bits.push(`${s.notStarted} not started`);
    const sub = bits.join(' \u00b7 ');
    let next = '';
    if (s.dueNow > 0) next = 'Next check: ready in daily practice';
    else if (s.nextCheckDays != null && s.nextCheckDays > 0) {
      next = `Next mastery check: in ${s.nextCheckDays} ${s.nextCheckDays === 1 ? 'day' : 'days'}`;
    } else if (s.mastered === s.total && s.total > 0) {
      next = 'All listed skills confirmed independently';
    }
    return html`
      <button
        type="button"
        class="card"
        data-testid="skill-summary-card"
        aria-label=${`Skills progress: ${sub}${next ? `. ${next}` : ''}. Open details`}
        @click=${(e) => this._open(e)}
      >
        ${targetIconSvg()}
        <span class="text">
          <span class="kicker">Skills</span>
          <span class="title">Skills mastery</span>
          <span class="sub">${sub}</span>
          ${next ? html`<span class="next">${next}</span>` : nothing}
        </span>
        <span class="go" aria-hidden="true">View ${iconArrowRight}</span>
      </button>
    `;
  }
}

if (!customElements.get('skill-summary-card')) customElements.define('skill-summary-card', SkillSummaryCard);
