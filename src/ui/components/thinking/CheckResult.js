import { LitElement, html, svg, css, nothing } from 'lit';
import { LookMixin } from '../../../core/mixins/LookMixin.js';
import { EventBus } from '../../../core/EventBus.js';
import { tr, trn } from '../../../core/i18nProvider.js';
import { checkReport } from '../../../core/metacog/checkRun.js';
import { KINDS } from '../../../core/metacog/check.js';
import { surpriseEggArt, surpriseEnvelopeArt, surpriseArtStyles } from '../../../core/components/thinking/SurpriseJar.js';
import { btn3dStyles } from '../../sharedStyles.js';
import '../MarkdownRenderer.js'; // the misses: stem + explanation, math and sanitising as in the questions

/**
 * <check-result> - the result screen of a 2-minute chapter check (C1, spec
 * 4.1.3), shown by TestSession when the test's criteria.kind is 'check'.
 * Order: headline + score, five chips (4 kinds, icon + colour), the jar line,
 * each miss with its explanation and lesson link, "Last time", the buttons.
 * Data: core/metacog/checkRun.js checkReport(); this file only renders it.
 * Props: profileId, practiceTestId, live ({ results } from TestEngine on submit).
 * The jar line re-reads on 'thinking:surprise-found' (stakes are written
 * just after submit, so a card can land a moment after this first renders).
 */

// One icon per kind, so colour is never the only signal.
const ICON = {
  'sure-right': svg`<path d="M5 12.5l4.5 4.5L19 7.5"></path>`,
  'sure-wrong': svg`<path d="M12 3.5c-3.6 0-6.5 4.4-6.5 9 0 3.9 2.9 7 6.5 7s6.5-3.1 6.5-7c0-4.6-2.9-9-6.5-9z"></path><path d="M12 8.5v4.5"></path><path d="M12 16.2v.3"></path>`,
  'guess-right': svg`<path d="M12 4l2.3 4.9 5.2.6-3.9 3.6 1.1 5.2L12 15.7l-4.7 2.6 1.1-5.2-3.9-3.6 5.2-.6z"></path>`,
  'guess-wrong': svg`<path d="M9 9.2a3 3 0 1 1 4.2 2.8c-.8.4-1.2 1-1.2 1.9v.6"></path><path d="M12 17.6v.3"></path>`,
};
const kindIcon = (k) => html`<svg class="ki" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON[k]}</svg>`;

export class CheckResult extends LookMixin(LitElement) {
  static properties = {
    profileId: { type: String },
    practiceTestId: { type: String },
    live: { attribute: false },
    _r: { state: true },
    _err: { state: true },
  };

  static styles = [btn3dStyles, surpriseArtStyles, css`
    :host { display: block; color: var(--text-main); font-family: var(--font-family); padding: var(--space-4) 0 var(--space-6); }
    * { box-sizing: border-box; }
    .panel {
      background: var(--bg-surface); border: var(--rule-w-fixed) solid var(--border-color);
      border-radius: var(--radius-xl); box-shadow: var(--press-2) var(--border-color);
      padding: var(--space-5); margin: 0 0 var(--space-4);
    }
    .kicker { margin: 0 0 var(--space-2); font: var(--fw-heavy) var(--fs-kicker, 0.78rem)/1.3 var(--font-ui); letter-spacing: 0.04em; text-transform: uppercase; color: var(--text-muted); }
    h2 { margin: 0 0 var(--space-2); font: var(--fw-heavy) var(--fs-h2, 1.5rem)/var(--lh-tight, 1.2) var(--font-heading); }
    .score { margin: 0; font: var(--fw-strong) 1.05rem/1.4 var(--font-heading); color: var(--text-soft, var(--text-main)); }

    /* Five chips, one per question. Kind colours from the accent tokens (no verdict colours). */
    .chips { list-style: none; margin: var(--space-4) 0 0; padding: 0; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: var(--space-2); }
    .chip {
      --k: var(--accent-blue);
      display: flex; flex-direction: column; align-items: center; gap: 4px; text-align: center;
      padding: var(--space-3) 4px; min-width: 0;
      border-radius: var(--radius-md); border: var(--rule-w-fixed) solid color-mix(in srgb, var(--k) 55%, var(--border-color));
      background: color-mix(in srgb, var(--k) 14%, var(--bg-surface));
      box-shadow: 0 var(--lip-fixed, 3px) 0 color-mix(in srgb, var(--k) 45%, var(--border-color));
    }
    .chip.sure-right, .dot.sure-right { --k: var(--accent-teal); }
    .chip.sure-wrong, .dot.sure-wrong { --k: var(--accent-violet); }
    .chip.guess-right, .dot.guess-right { --k: var(--accent-gold); }
    .chip.guess-wrong, .dot.guess-wrong { --k: var(--accent-blue); }
    .ki { width: 26px; height: 26px; fill: none; stroke: color-mix(in srgb, var(--k) 70%, var(--text-main)); stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; }
    .chip .n { font: var(--fw-heavy) 0.78rem/1 var(--font-ui); color: var(--text-muted); }
    .chip .l { font: var(--fw-strong) 0.78rem/1.2 var(--font-ui); color: var(--text-main); overflow-wrap: anywhere; }
    .key { list-style: none; margin: var(--space-4) 0 0; padding: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-2) var(--space-4); }
    .key li { display: flex; gap: var(--space-2); align-items: flex-start; font-size: var(--fs-small, 0.9rem); line-height: 1.4; }
    .dot { --k: var(--accent-blue); flex: none; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; background: color-mix(in srgb, var(--k) 16%, var(--bg-surface)); }
    .dot .ki { width: 18px; height: 18px; }
    .key b { display: block; font-weight: var(--fw-heavy); }
    .key span.t { color: var(--text-soft, var(--text-main)); }

    .jar { display: flex; gap: var(--space-4); align-items: center; padding: var(--space-3) var(--space-5); }
    .jar .slot { flex: none; width: 64px; display: grid; place-items: center; }
    .jar .egg { width: 48px; height: 54px; }
    .jar .env { width: 60px; height: 45px; }
    .jar p { margin: 0; font: var(--fw-strong) 1rem/1.45 var(--font-family); }
    .jar.none .slot { opacity: 0.55; }

    h3 { margin: var(--space-5) 0 var(--space-3); font: var(--fw-heavy) var(--fs-h3, 1.2rem)/1.25 var(--font-heading); }
    .miss { padding: var(--space-4) var(--space-5); }
    .miss .kicker { display: flex; gap: var(--space-2); align-items: center; text-transform: none; letter-spacing: 0; font-size: 0.85rem; }
    .miss .kicker .dot { width: 26px; height: 26px; }
    .miss .stem { color: var(--text-muted); font-size: var(--fs-small, 0.9rem); line-height: 1.45; margin: 0 0 var(--space-2); display: block; }
    .miss .ex { display: block; line-height: var(--lh-body, 1.55); margin: 0 0 var(--space-3); }
    .miss .go { margin-top: var(--space-1); }
    .ok { color: var(--text-soft, var(--text-main)); }
    .last { margin: var(--space-4) 0; padding: var(--space-3) var(--space-4); border-radius: var(--radius-md); background: var(--bg-panel); font-weight: var(--fw-strong); line-height: 1.45; }
    .actions { display: flex; flex-wrap: wrap; gap: var(--space-3); margin-top: var(--space-5); }
    .err { color: var(--text-muted); }
    a.btn-3d { text-decoration: none; }

    @media (max-width: 520px) {
      .panel { padding: var(--space-4); border-radius: var(--radius-lg); }
      /* Phone: one row per question, so the words never squeeze into a narrow box. */
      .chips { grid-template-columns: 1fr; gap: 6px; }
      .chip { flex-direction: row; justify-content: flex-start; text-align: left; gap: var(--space-3); padding: var(--space-2) var(--space-3); }
      .chip .n { flex: 0 0 auto; }
      .chip .l { font-size: 0.85rem; }
      .key { grid-template-columns: 1fr; }
      .jar { padding: var(--space-3) var(--space-4); }
      .actions { flex-direction: column; }
      .actions .btn-3d { width: 100%; }
    }

    /* plain: a marked sheet. Flat panels, quiet chips, no lip. */
    :host([data-look="plain"]) .panel { border-width: 1px; border-radius: var(--radius-lg); box-shadow: var(--card-shadow, none); }
    :host([data-look="plain"]) h2 { font-weight: var(--heading-weight, 600); }
    :host([data-look="plain"]) .kicker { color: var(--card-kicker, var(--text-muted)); letter-spacing: var(--kicker-tracking, 0.1em); font-weight: 600; }
    :host([data-look="plain"]) .chip { box-shadow: none; border-width: 1px; border-radius: var(--radius-sm); background: var(--bg-surface); border-top: 3px solid color-mix(in srgb, var(--k) 70%, var(--text-main)); }
    :host([data-look="plain"]) .last { background: none; border-left: 3px solid var(--primary-color); border-radius: 0; }
    :host([data-look="plain"]) .jar.panel { border-left: 3px solid var(--primary-color); }

    /* comic: ink panels with an offset shadow. */
    :host([data-look="comic"]) .panel { border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: var(--comic-offset) 0 var(--comic-shadow); background: var(--comic-paper); }
    :host([data-look="comic"]) h2, :host([data-look="comic"]) h3 { font-family: var(--comic-font-display); font-weight: 400; letter-spacing: 0.02em; }
    :host([data-look="comic"]) .chip { border: var(--comic-ink-w-thin, 2px) solid var(--comic-ink); border-radius: 4px; box-shadow: 3px 3px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .egg { --egg-rim: var(--comic-ink); --egg-rim-w: 3; }
    :host([data-look="comic"]) .last { background: var(--comic-paper); border: var(--comic-ink-w-thin, 2px) solid var(--comic-ink); border-radius: 4px; }
  `];

  constructor() {
    super();
    this._r = null;
    this._err = null;
    this._onFound = () => { clearTimeout(this._t); this._t = setTimeout(() => this._load(), 250); };
  }

  connectedCallback() {
    super.connectedCallback();
    EventBus.on('thinking:surprise-found', this._onFound);
    // Stakes are written right after submit; read the jar again once they have landed.
    this._late = setTimeout(() => this._load(), 1500);
  }

  disconnectedCallback() {
    EventBus.off('thinking:surprise-found', this._onFound);
    clearTimeout(this._t);
    clearTimeout(this._late);
    super.disconnectedCallback();
  }

  updated(changed) {
    if (changed.has('practiceTestId') || changed.has('profileId')) this._load();
  }

  async _load() {
    if (!this.profileId || !this.practiceTestId) return;
    try {
      const r = await checkReport(this.profileId, this.practiceTestId, this.live);
      if (r) this._r = r; else this._err = true;
    } catch (e) {
      console.warn('[check-result]', e);
      this._err = true;
    }
  }

  _again() {
    const c = this._r?.def?.criteria;
    if (c) window.location.hash = `#/check/${encodeURIComponent(c.bundleId)}/${encodeURIComponent(c.chapterId)}`;
  }

  _done() {
    const ref = this._r?.def?.criteria?.moduleRef;
    window.location.hash = ref ? `#/module/${ref}` : '#/';
  }

  _kindLabel(k) {
    const fb = { 'sure-right': 'Sure and right', 'sure-wrong': 'Sure but wrong', 'guess-right': 'Guessed and right', 'guess-wrong': 'Guessed and wrong' };
    return tr(`check.kind.${k}`, fb[k]);
  }

  _kindHint(k) {
    const fb = { 'sure-right': 'You know it.', 'sure-wrong': 'A surprise. It goes into your jar.', 'guess-right': 'Lucky. Check it again.', 'guess-wrong': 'You knew you did not know.' };
    return tr(`check.kind_hint.${k}`, fb[k]);
  }

  _jarLine(r) {
    const n = r.found.length;
    const plain = this.look === 'plain';
    const art = plain ? surpriseEnvelopeArt('sealed') : surpriseEggArt('sealed');
    let text;
    if (n) text = trn('check.jar', n, '1 surprise went into your jar. It comes back in 2 days.', '{n} surprises went into your jar. They come back in 2 days.');
    else if (r.summary.sureWrong) text = tr('check.jar_open', 'These surprises are already in your jar. They come back soon.');
    else text = tr('check.jar_none', 'No new surprises for your jar this time.');
    const boulder = r.found.some((c) => c.stake === 'boulder');
    return html`<div class="panel jar ${n ? '' : 'none'} ${boulder ? 'boulder' : ''}" role="status">
      <div class="slot">${art}</div><p>${text}</p></div>`;
  }

  render() {
    if (this._err) return html`<p class="err">${tr('check.none', 'This chapter does not have enough quick questions for a check yet.')}</p>`;
    const r = this._r;
    if (!r) return html`<app-loader size="48" label=${tr('check.building', 'Getting your check ready...')}></app-loader>`;
    const s = r.summary;
    const present = KINDS.filter((k) => s.counts[k]);
    const misses = r.items.map((it, i) => ({ ...it, n: i + 1 })).filter((it) => !it.correct);
    const last = r.last;
    return html`
      <section class="panel head" aria-labelledby="ck-h">
        <p class="kicker">${tr('check.kicker', '{chapter} - 2-minute check', { chapter: r.chapterTitle })}</p>
        <h2 id="ck-h">${s.sure
          ? tr('check.headline', 'You were sure on {sure}. You got {sureRight} of those right.', { sure: s.sure, sureRight: s.sureRight })
          : tr('check.headline_none', 'You were not sure on any of these. That is fine: now you know where to look.')}</h2>
        <p class="score">${tr('check.score', '{right} of {total} right.', { right: s.right, total: s.total })}</p>
        <ol class="chips" aria-label=${tr('check.chips_label', 'Your 5 answers')}>
          ${r.items.map((it, i) => html`<li class="chip ${it.kind}">
            ${kindIcon(it.kind)}<span class="n">${tr('check.chip', 'Question {n}', { n: i + 1 })}</span><span class="l">${this._kindLabel(it.kind)}</span></li>`)}
        </ol>
        <ul class="key">
          ${present.map((k) => html`<li><span class="dot ${k}">${kindIcon(k)}</span><span><b>${this._kindLabel(k)}</b><span class="t">${this._kindHint(k)}</span></span></li>`)}
        </ul>
      </section>

      ${this._jarLine(r)}

      ${misses.length ? html`
        <h3>${tr('check.misses_title', 'Look at these again')}</h3>
        ${misses.map((m) => html`
          <article class="panel miss">
            <p class="kicker"><span class="dot ${m.kind}">${kindIcon(m.kind)}</span>${tr('check.miss_kicker', 'Question {n} - {kind}', { n: m.n, kind: this._kindLabel(m.kind) })}</p>
            ${m.stem ? html`<markdown-renderer class="stem" .content=${m.stem}></markdown-renderer>` : nothing}
            ${m.explanation
              ? html`<markdown-renderer class="ex" .content=${m.explanation}></markdown-renderer>`
              : html`<p class="ex">${tr('check.no_explanation', 'Open the lesson to see this idea again.')}</p>`}
            ${m.lessonHref ? html`<a class="btn-3d btn-secondary btn-sm go" href=${m.lessonHref}>${tr('check.go_lesson', 'Go to the lesson')}</a>` : nothing}
          </article>`)}
      ` : html`<p class="ok">${tr('check.all_right', 'Every answer was right. Nothing to look at again.')}</p>`}

      ${last ? html`<p class="last">${tr('check.last', 'Last time: sure on {psure}, right on {pright}. Today: sure on {sure}, right on {right}.',
        { psure: last.prev.sure, pright: last.prev.sureRight, sure: last.now.sure, right: last.now.sureRight })}</p>` : nothing}

      <div class="actions">
        <button class="btn-3d btn-primary" @click=${this._again}>${tr('check.again', 'Try another check')}</button>
        <button class="btn-3d btn-secondary" @click=${this._done}>${tr('check.done', 'Done')}</button>
      </div>
    `;
  }
}
customElements.define('check-result', CheckResult);
