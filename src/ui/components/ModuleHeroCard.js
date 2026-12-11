import { LitElement, html, css } from 'lit';
import { btn3dStyles } from '../sharedStyles.js';
import { iconArrowRight } from '../icons/uiIcons.js';
import './ProgressRing.js';
import { GamificationMixin } from '../../core/mixins/GamificationMixin.js';
import { LookMixin } from '../../core/mixins/LookMixin.js';
import './LookSlots.js';
import './shelf/ShelfCover.js';
import { subjectOf } from '../../core/shelfModel.js';
import { subjectGlyph, toneStyle, renderRing, renderPips, shelfArtStyles } from './shelf/ShelfArt.js';

// Q-46 (battery, PM decision D26c): the hero companion bobs for three cycles of
// hero-bob (4.2 s), then rests; a tap, a cue or a route change wakes him.
const HERO_IDLE_MS = 3 * 4200;

/**
 * <module-hero-card>: the Classic "continue" hero (prototype v2 a/ .hero-card).
 * One card per module: art tile with the look's companion, kicker, title, tagline, progress
 * ring with "x of y lessons done", and one big call to action naming the next
 * lesson. Used by HomeDashboard (the most recently touched module) and
 * ModuleDashboard (its own module), so a course looks the same from the shelf
 * through to its lesson list. Pure presentation: callers resolve the next
 * lesson (core/lessonProgressRules.js) and pass plain strings.
 */
export class ModuleHeroCard extends LookMixin(GamificationMixin(LitElement)) {
  static properties = {
    kicker: { type: String },
    heading: { type: String },
    tagline: { type: String },
    /** 0..1 */
    progress: { type: Number },
    done: { type: Number },
    total: { type: Number },
    ctaLabel: { type: String },
    ctaHref: { type: String },
    /** Render the heading as h1 (a page's own title) instead of h2. */
    primary: { type: Boolean },
    /** A look's course cover (<look-cover>): its seed and subject line. */
    coverSeed: { type: String },
    coverSubject: { type: String },
    /** Shelf cover-hero layout ('shelf') vs default course/module hero (''). */
    variant: { type: String, reflect: true },
    cover: { type: String },
    coverFallback: { type: String },
    subject: { type: String },
    courseHref: { type: String },
    where: { type: String },
    starter: { type: Boolean },
    recency: { type: String },
    waveOnce: { type: Boolean },
    upNextCode: { type: String },
    upNextIsNum: { type: Boolean },
    upNextLabel: { type: String },
    upNextTitle: { type: String },
    upNextDone: { type: Number },
    upNextTotal: { type: Number },
    progressDoneLabel: { type: String },
    progressUnitLabel: { type: String },
    starterMeta: { type: String },
  };

  static styles = [btn3dStyles, shelfArtStyles, css`
    :host { display: block; }
    .hero-card {
      display: grid;
      grid-template-columns: 220px 1fr;
      gap: var(--space-6);
      align-items: center;
      /* --hero-*: optional, unset under Quill. A look may give the hero its own
         surface; the fallbacks are the page's own tokens. */
      background: var(--hero-surface, var(--bg-surface));
      border: var(--rule-w) solid var(--hero-rule, var(--border-color));
      border-radius: var(--radius-xl);
      padding: var(--space-5);
      box-shadow: var(--card-shadow);
      animation: hero-rise var(--motion-entrance, 550ms) var(--motion-reveal-ease) both;
    }
    .hero-art {
      position: relative;
      aspect-ratio: 1;
      border-radius: var(--radius-lg);
      overflow: hidden;
      display: grid;
      place-items: center;
      background: var(--hero-art-bg);
    }
    .hero-art companion-slot > * { animation: hero-bob 4.2s ease-in-out infinite; }
    .kicker {
      font-size: 0.75rem;
      font-weight: var(--fw-heavy);
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--hero-kicker, var(--accent-coral));
    }
    h1, h2 {
      font-family: var(--font-heading);
      font-size: var(--fs-hero);
      line-height: var(--lh-tight);
      margin: 6px 0 8px;
      color: var(--hero-ink, var(--text-main));
    }
    p {
      margin: 0 0 var(--space-4);
      color: var(--hero-soft, var(--text-soft));
      max-width: 52ch;
    }
    .hero-progress {
      display: flex;
      align-items: center;
      gap: var(--space-4);
      margin-bottom: var(--space-5);
    }
    progress-ring {
      width: 64px;
      --ring-color: var(--accent-teal);
      --ring-track: var(--bg-panel-2);
      --ring-width: 5;
    }
    .pmeta {
      font-weight: var(--fw-heavy);
      font-size: 0.9rem;
      color: var(--hero-muted, var(--text-muted));
    }
    .pmeta b {
      display: block;
      font-family: var(--font-heading);
      font-size: 1.2rem;
      color: var(--hero-ink, var(--text-main));
    }
    .cta { text-align: left; }
    .hero-card .cta { background: var(--hero-cta-bg, var(--primary-color)); color: var(--hero-cta-ink, var(--on-primary)); }
    .cta .arrow { display: inline-flex; transition: transform var(--motion-base) var(--ease-settle); }
    .cta:hover .arrow { transform: translateX(4px); }

    @keyframes hero-rise { from { opacity: 0; transform: translateY(var(--rise-distance)); } }
    @keyframes hero-bob {
      0%, 100% { transform: translateY(0) rotate(-1deg); }
      50% { transform: translateY(-8px) rotate(1.5deg); }
    }
    @media (max-width: 760px) {
      .hero-card { grid-template-columns: 1fr; gap: var(--space-4); padding: var(--space-4); border-radius: var(--radius-lg); }
      .hero-art { max-width: 190px; width: 100%; margin: 0 auto; }
      .cta { width: 100%; }
    }
    @media (max-height: 540px) and (orientation: landscape) {
      .hero-card { grid-template-columns: 150px 1fr; padding: var(--space-4) var(--space-5); gap: var(--space-5); }
    }
    @media (prefers-reduced-motion: reduce) {
      .hero-card, .hero-art companion-slot > * { animation: none; }
      .cta .arrow { transition: none; }
    }
    /* A look with no companion has nothing to stand on the tile: no tile. */
    .hero-art:has(companion-slot:empty) { display: none; }
    .hero-card:has(companion-slot:empty) { grid-template-columns: minmax(0, 1fr); }

    /* plain: a book page. A navy head rule, a portrait cover beside the
       text, and a hairline meter with numerals instead of a ring. */
    :host([data-look="plain"]) .hero-card {
      border-top: 3px solid var(--hero-head-rule, var(--primary-color));
      padding: var(--space-6);
      gap: var(--space-6);
      align-items: start;
    }
    :host([data-look="plain"]) .hero-card:has(.hero-cover look-cover > *) { grid-template-columns: 168px minmax(0, 1fr); }
    :host([data-look="plain"]) .hero-cover look-cover > * {
      width: 100%;
      aspect-ratio: 3 / 4;
      border-radius: var(--radius-sm);
      box-shadow: var(--shadow-md);
    }
    :host([data-look="plain"]) .kicker { font-size: 0.72rem; letter-spacing: var(--kicker-tracking, 0.14em); }
    :host([data-look="plain"]) h1, :host([data-look="plain"]) h2 {
      font-size: var(--fs-h1);
      letter-spacing: -0.01em;
      margin: 8px 0 10px;
      text-wrap: balance;
    }
    :host([data-look="plain"]) p { font-size: 1.02rem; line-height: 1.55; margin-bottom: var(--space-5); }
    .meter { max-width: 420px; margin: 0 0 var(--space-5); }
    .meter-nums { display: flex; align-items: baseline; gap: 6px; color: var(--hero-muted, var(--text-muted)); font-size: 0.88rem; }
    .meter-nums b {
      font-family: var(--font-heading);
      font-weight: 600;
      font-size: 1.6rem;
      line-height: 1;
      color: var(--hero-ink, var(--text-main));
      font-variant-numeric: lining-nums tabular-nums;
    }
    .meter-pct { margin-left: auto; font-variant-numeric: tabular-nums; font-weight: var(--fw-strong); color: var(--hero-ink, var(--text-main)); }
    .meter-bar { position: relative; height: 3px; margin-top: 10px; border-radius: 2px; overflow: hidden; background: var(--meter-track, var(--bg-panel-2)); }
    .meter-bar i { position: absolute; inset: 0 auto 0 0; border-radius: 2px; background: var(--meter-fill, var(--primary-color)); }
    @media (max-width: 760px) {
      :host([data-look="plain"]) .hero-card { padding: var(--space-5) var(--space-4); gap: var(--space-4); }
      :host([data-look="plain"]) .hero-card:has(.hero-cover look-cover > *) { grid-template-columns: minmax(0, 1fr); }
      :host([data-look="plain"]) .hero-cover look-cover > * { aspect-ratio: auto; height: 104px; }
      :host([data-look="plain"]) h1, :host([data-look="plain"]) h2 { font-size: var(--fs-hero); }
    }

    /* ── Shelf variant (HomeDashboard Today row) ── */
    .shero {
      position: relative; display: flex; flex-direction: column; height: 100%; box-sizing: border-box;
      background: var(--hero-surface, var(--bg-surface));
      border: var(--rule-w) solid var(--hero-rule, var(--border-color)); border-radius: var(--radius-xl);
      box-shadow: 0 5px 0 var(--lip-color);
      animation: hero-rise var(--motion-slow) var(--ease-settle) both;
    }
    .shero-top { position: relative; margin: 10px 10px 0; }
    .shero-cover { display: block; position: relative; aspect-ratio: 16 / 9; text-decoration: none; color: inherit; }
    .shero-cover:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); border-radius: var(--radius-lg); }
    .shero-cover-clip { position: absolute; inset: 0; overflow: hidden; border-radius: var(--radius-lg); border: var(--rule-w) solid var(--border-color); background: var(--bg-panel); }
    .shero-cover .chip-subj { top: 12px; left: 12px; }
    .shero-where {
      bottom: 12px; left: 12px; padding: 5px 11px; border-radius: var(--radius-pill);
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color);
      font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 12px; color: var(--text-soft);
    }
    .shero-quill { position: absolute; right: 22px; bottom: -62px; z-index: 3; pointer-events: auto; }
    .shero-quill companion-slot > * { --quill-size: 92px; }
    .shero-body { flex: 1; display: flex; flex-direction: column; gap: var(--space-3); padding: var(--space-4) var(--space-5) var(--space-5); }
    .shero-kicker {
      margin: 0; font-family: var(--font-ui); font-weight: var(--fw-heavy);
      font-size: var(--fs-kicker); letter-spacing: 0.09em; text-transform: uppercase;
      color: var(--subj); padding-right: 96px;
    }
    .shero-kicker .short { display: none; }
    .shero-title {
      margin: -4px 0 0; font-family: var(--font-heading); font-weight: var(--heading-weight);
      font-size: clamp(1.45rem, 2.4vw, 1.9rem); line-height: var(--lh-tight); padding-right: 96px;
      color: var(--hero-ink, var(--text-main));
    }
    .up-next {
      display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: var(--space-3);
      padding: 12px 14px; border-radius: var(--radius-md); background: var(--bg-panel);
      box-shadow: inset 0 3px 0 var(--bg-panel-2);
    }
    .code {
      min-width: 46px; height: 46px; padding: 0 8px; display: grid; place-items: center; border-radius: var(--radius-sm);
      background: var(--subj); color: var(--on-accent); font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: 1rem;
      box-shadow: 0 3px 0 color-mix(in srgb, var(--subj) 65%, var(--text-main));
    }
    .code.is-num { font-size: 1.3rem; }
    .up-next-text { display: flex; flex-direction: column; min-width: 0; }
    .up-next-label { font-size: 12.5px; font-weight: var(--fw-strong); color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .up-next-title { font-family: var(--font-heading); font-weight: var(--fw-medium); font-size: 1.15rem; line-height: 1.25; color: var(--text-main); }
    .shero-foot { margin-top: auto; display: flex; align-items: center; justify-content: space-between; gap: var(--space-4); flex-wrap: wrap; padding-top: var(--space-2); }
    .shero-prog { display: flex; align-items: center; gap: 10px; font-size: var(--fs-small); color: var(--text-muted); }
    .shero-prog b { color: var(--text-main); }
    .pct { font-family: var(--font-heading); font-size: 1.25rem; color: var(--text-main); }

    @media (max-width: 720px) {
      .shero-top { margin: 8px 8px 0; }
      .shero-quill { right: 12px; bottom: -20px; }
      .shero-quill companion-slot > * { --quill-size: 74px; }
      .shero-body { padding: var(--space-4); gap: 10px; }
      .shero-kicker, .shero-title { padding-right: 72px; }
      .up-next { grid-template-columns: auto minmax(0, 1fr); padding: 10px 12px; }
      .up-next .pips { display: none; }
      .code { min-width: 42px; height: 42px; }
      .up-next-title { font-size: 1.05rem; }
      .shero-foot { flex-direction: column-reverse; align-items: stretch; gap: var(--space-3); }
      .shero-cta { width: 100%; }
      .shero-prog { justify-content: center; }
      .shero-where { display: none; }
      .shero-kicker .long { display: none; }
      .shero-kicker .short { display: inline; }
    }
    :host([data-look="plain"]) .shero { box-shadow: var(--shadow-sm); border-width: 1px; }
    :host([data-look="plain"]) .shero-kicker,
    :host([data-look="plain"]) .shero-title { padding-right: 0; }
    :host([data-look="plain"]) .code { box-shadow: none; }
    :host([data-look="plain"]) .shero-quill { display: none; }
  `];

  constructor() {
    super();
    this.kicker = '';
    this.heading = '';
    this.tagline = '';
    this.progress = 0;
    this.done = 0;
    this.total = 0;
    this.ctaLabel = '';
    this.ctaHref = '';
    this.primary = false;
    this.coverSeed = '';
    this.coverSubject = '';
    this.variant = '';
    this.cover = '';
    this.coverFallback = '';
    this.subject = '';
    this.courseHref = '';
    this.where = '';
    this.starter = false;
    this.recency = '';
    this.waveOnce = false;
    this.upNextCode = '';
    this.upNextIsNum = false;
    this.upNextLabel = '';
    this.upNextTitle = '';
    this.upNextDone = 0;
    this.upNextTotal = 0;
    this.progressDoneLabel = '';
    this.progressUnitLabel = '';
    this.starterMeta = '';
  }

  /** A tap anywhere on the art tile gives the companion another round of idle motion. */
  _wakeCompanion() {
    this.renderRoot?.querySelector('companion-slot')?.companion?.wake?.();
  }

  _renderShelfHero() {
    const sub = subjectOf(this.subject);
    const pct = Math.round(Math.max(0, Math.min(1, this.progress || 0)) * 100);
    return html`
      <article class="shero" style=${toneStyle(this.subject)}>
        <div class="shero-top">
          <a class="shero-cover" href=${this.courseHref || this.ctaHref || '#/'} aria-label="Open ${this.heading}">
            <span class="shero-cover-clip">
              <shelf-cover eager .cover=${this.cover || ''} .coverFallback=${this.coverFallback || ''} .subject=${this.subject} .heading=${this.heading} .seed=${this.coverSeed || this.heading}></shelf-cover>
            </span>
            <span class="chip-subj on-cover">${subjectGlyph(sub.icon)}${sub.label}</span>
            ${this.where ? html`<span class="shero-where on-cover">${this.where}</span>` : ''}
          </a>
          <div class="shero-quill" @pointerdown=${this._wakeCompanion}>
            <companion-slot size="sm" idle rest-after=${HERO_IDLE_MS} .act=${this.waveOnce ? 'wave' : ''}></companion-slot>
          </div>
        </div>
        <div class="shero-body">
          <p class="shero-kicker">
            ${this.starter
              ? 'Start here'
              : html`<span class="long">Pick up where you left off</span><span class="short">Continue</span>${this.recency ? ` · ${this.recency}` : ''}`}
          </p>
          <h2 class="shero-title">${this.heading}</h2>
          ${this.upNextTitle ? html`
            <div class="up-next">
              <span class="code ${this.upNextIsNum ? 'is-num' : ''}">${this.upNextCode}</span>
              <div class="up-next-text">
                ${this.upNextLabel ? html`<span class="up-next-label">${this.upNextLabel}</span>` : ''}
                <span class="up-next-title">${this.upNextTitle}</span>
              </div>
              ${renderPips(this.upNextDone, this.upNextTotal)}
            </div>
          ` : ''}
          <div class="shero-foot">
            ${this.ctaHref ? html`
              <a class="btn-3d btn-primary btn-lg shero-cta cta" href=${this.ctaHref}>
                <span>${this.ctaLabel || (this.starter ? 'Start lesson 1' : 'Continue')}</span>
                <span class="arrow">${iconArrowRight}</span>
              </a>
            ` : ''}
            ${this.starter ? html`
              <div class="shero-prog"><span>${this.starterMeta}</span></div>
            ` : html`
              <div class="shero-prog">
                ${this.gamified ? renderRing(this.progress, { size: 46, label: `${pct}%` }) : html`<b class="pct">${pct}%</b>`}
                <span><b>${this.progressDoneLabel}</b> ${this.progressUnitLabel}</span>
              </div>
            `}
          </div>
        </div>
      </article>
    `;
  }

  render() {
    if (this.variant === 'shelf') return this._renderShelfHero();
    const pct = Math.round(Math.max(0, Math.min(1, this.progress || 0)) * 100);
    const title = this.primary ? html`<h1>${this.heading}</h1>` : html`<h2>${this.heading}</h2>`;
    return html`
      <section class="hero-card">
        <div class="hero-art" aria-hidden="true" @pointerdown=${this._wakeCompanion}>
          <companion-slot size="sm" expression="happy" rest-after=${HERO_IDLE_MS}></companion-slot>
        </div>
        ${this.look === 'plain' ? html`
          <div class="hero-cover">
            <look-cover seed=${this.coverSeed || this.heading} subject=${this.coverSubject} heading=${this.heading}></look-cover>
          </div>
        ` : ''}
        <div class="hero-body">
          ${this.kicker ? html`<div class="kicker">${this.kicker}</div>` : ''}
          ${title}
          ${this.tagline ? html`<p>${this.tagline}</p>` : ''}
          ${this.total && this.look === 'plain' && !this.gamified ? html`
            <div class="meter">
              <div class="meter-nums"><b>${this.done}</b><span>of ${this.total} ${this.total === 1 ? 'lesson' : 'lessons'} done</span><span class="meter-pct">${pct}%</span></div>
              <div class="meter-bar" role="progressbar" aria-label="Course progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow=${pct}><i style="width: ${pct}%"></i></div>
            </div>
          ` : this.total ? html`
            <div class="hero-progress">
              ${this.gamified ? html`<progress-ring .value=${this.progress || 0} label="${pct}% complete"></progress-ring>` : ''}
              <div class="pmeta"><b>${pct}% complete</b>${this.done} of ${this.total} lessons done</div>
            </div>
          ` : ''}
          ${this.ctaHref ? html`
            <a class="btn-3d btn-primary btn-lg cta" href="${this.ctaHref}">
              <span>${this.ctaLabel}</span><span class="arrow">${iconArrowRight}</span>
            </a>
          ` : ''}
        </div>
      </section>
    `;
  }
}

customElements.define('module-hero-card', ModuleHeroCard);
