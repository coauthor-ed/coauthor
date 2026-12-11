/**
 * Shared Lit icons, subject glyphs, progress rings, lesson pips, test-sheet
 * art, search match highlighting, and token-only styles for the Home shelf.
 */
import { html, svg, css } from 'lit';
import { subjectOf } from '../../../core/shelfModel.js';

const iconSvg = (body, sw = 2.2) => html`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const shelfGlyphs = {
  science: iconSvg(svg`<path d="M9 3h6M10 3v6.2L4.6 18.4A1.7 1.7 0 0 0 6.1 21h11.8a1.7 1.7 0 0 0 1.5-2.6L14 9.2V3"/><path d="M7.2 14.5h9.6"/><circle cx="10.5" cy="17.5" r="0.9" fill="currentColor"/><circle cx="14" cy="16.6" r="0.6" fill="currentColor"/>`, 2),
  physics: iconSvg(svg`<circle cx="12" cy="12" r="1.6" fill="currentColor"/><ellipse cx="12" cy="12" rx="9.5" ry="3.8"/><ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9.5" ry="3.8" transform="rotate(120 12 12)"/>`, 2),
  chemistry: iconSvg(svg`<circle cx="7" cy="7" r="2.6"/><circle cx="17" cy="9" r="2.6"/><circle cx="10" cy="17" r="2.6"/><path d="M9.5 7.6l5 .9M8 9.3l1.3 5.3M15.5 11.1l-3.6 4.3"/>`, 2),
  biology: iconSvg(svg`<path d="M20 4C11 4 5 8.5 5 15c0 2.2.9 3.8 2 5 1.2-5.2 4.6-8.8 9-11-4 3-6.6 6.8-7.4 11.3C9.8 20.7 11 21 12.3 21 18 21 20 15 20 4z"/>`, 2),
  math: iconSvg(svg`<path d="M4 20L20 4"/><path d="M5 5h5M7.5 2.5v5"/><path d="M14 17.5h6"/><circle cx="17" cy="14.5" r="0.7" fill="currentColor"/><circle cx="17" cy="20.5" r="0.7" fill="currentColor"/>`, 2),
  globe: iconSvg(svg`<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3z"/>`, 2),
  book: iconSvg(svg`<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H19v14H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H19v-3"/>`, 2),
  test: iconSvg(svg`<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 3.5V6h6V3.5"/><path d="M8.5 11l1.5 1.5 3-3M8.5 16.5h7"/>`, 2),
};

export const subjectGlyph = (iconKey) => shelfGlyphs[iconKey] || shelfGlyphs.book;

export const shelfIcons = {
  study: iconSvg(svg`<path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H11v17H4.5A2.5 2.5 0 0 0 2 22V5.5z"/><path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H13v17h6.5a2.5 2.5 0 0 1 2.5 2V5.5z"/>`),
  library: iconSvg(svg`<rect x="3" y="4" width="4" height="16" rx="1"/><rect x="10" y="4" width="4" height="16" rx="1"/><path d="M17 4.6l3.6 14.5-3.4.9L13.6 5.5z"/>`),
  practice: iconSvg(svg`<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/>`),
  search: iconSvg(svg`<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>`, 2.6),
  filter: iconSvg(svg`<path d="M4 6h16M7 12h10M10 18h4"/>`, 2.6),
  close: iconSvg(svg`<path d="M6 6l12 12M18 6L6 18"/>`, 2.6),
  right: iconSvg(svg`<path d="M5 12h14M13 6l6 6-6 6"/>`, 2.6),
  chev: iconSvg(svg`<path d="M9 6l6 6-6 6"/>`, 2.8),
  down: iconSvg(svg`<path d="M6 9l6 6 6-6"/>`, 2.8),
  check: iconSvg(svg`<path d="M5 12.5l4.2 4.2L19 7"/>`, 3),
  more: html`<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="18.5" cy="12" r="2" fill="currentColor"/></svg>`,
  share: iconSvg(svg`<circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="M8.3 10.8l7.4-4.4M8.3 13.2l7.4 4.4"/>`),
  open: iconSvg(svg`<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H19v14H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H19v-3"/>`),
  clock: iconSvg(svg`<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`),
  pause: html`<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.4" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.4" fill="currentColor"/></svg>`,
  plus: iconSvg(svg`<path d="M12 5v14M5 12h14"/>`, 2.8),
  sort: iconSvg(svg`<path d="M7 4v16M3.5 16.5L7 20l3.5-3.5M17 20V4M13.5 7.5L17 4l3.5 3.5"/>`),
  stack: iconSvg(svg`<path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/>`),
};

export const toneStyle = (subject) => `--subj: var(--accent-${subjectOf(subject).tone});`;

/** Safe Lit template highlighting `q` inside `text` (no innerHTML). */
export function highlightMatch(text, q) {
  const t = String(text ?? '');
  const n = String(q || '').trim();
  if (!n) return t;
  const i = t.toLowerCase().indexOf(n.toLowerCase());
  if (i < 0) return t;
  return html`${t.slice(0, i)}<mark>${t.slice(i, i + n.length)}</mark>${t.slice(i + n.length)}`;
}

/** Progress ring (gamified display). */
export function renderRing(value, { size = 44, label = '', done = false } = {}) {
  const r = 15.5;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value || 0));
  return html`
    <span class="ring ${done ? 'is-done' : ''}" style="--size:${size}px" role="img" aria-label="${Math.round(v * 100)}% done">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <circle class="ring-track" cx="20" cy="20" r="${r}"/>
        <circle class="ring-fill" cx="20" cy="20" r="${r}" stroke-dasharray="${(c * v).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 20 20)"/>
      </svg>
      <span class="ring-label">${done ? shelfIcons.check : label}</span>
    </span>
  `;
}

/** Lesson pips: one bead per lesson (current one pulses). */
export function renderPips(done, total, { max = 12 } = {}) {
  if (!total) return '';
  if (total > max) return html`<span class="pips-text">${done}/${total}</span>`;
  return html`
    <span class="pips" aria-label="${done} of ${total} lessons done">
      ${Array.from({ length: total }, (_, i) => html`<i class="${i < done ? 'on' : i === done ? 'cur' : ''}"></i>`)}
    </span>
  `;
}

export function renderMeter(value) {
  const pct = Math.round(Math.max(0, Math.min(1, value || 0)) * 100);
  return html`<span class="meter" aria-hidden="true"><i style="width:${pct}%"></i></span>`;
}

/** A test's "cover": a sheet with a big reading (answered/total, score, or question count). */
export function renderTestArt(t) {
  const reading = t.status === 'finished'
    ? `${t.score ?? 0}%`
    : t.status === 'paused'
      ? `${t.answered ?? 0}/${t.questions || '?'}`
      : `${t.questions || '—'}`;
  const sub = t.status === 'finished' ? 'score' : t.status === 'paused' ? 'answered' : 'questions';
  return html`
    <div class="test-art" aria-hidden="true">
      <span class="ta-sheet back"></span>
      <span class="ta-sheet">
        <span class="ta-lines"><i></i><i></i><i></i></span>
        <b class="ta-reading">${reading}</b>
        <small>${sub}</small>
      </span>
    </div>
  `;
}

export const shelfArtStyles = css`
  .chip-subj {
    display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px 4px 6px;
    border-radius: var(--radius-pill); background: var(--bg-surface); border: var(--rule-w) solid var(--border-color);
    font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 12px; color: var(--text-main); line-height: 1;
  }
  .chip-subj svg { width: 16px; height: 16px; color: var(--subj); display: block; }
  .on-cover { position: absolute; z-index: 2; box-shadow: 0 2px 0 var(--lip-color); }

  .test-art {
    position: relative; width: 100%; height: 100%; display: grid; place-items: center; overflow: hidden;
    background:
      radial-gradient(circle, color-mix(in srgb, var(--subj) 22%, transparent) 1.4px, transparent 1.6px) 0 0 / 14px 14px,
      color-mix(in srgb, var(--subj) 12%, var(--bg-surface));
  }
  .ta-sheet {
    position: relative; width: 50%; aspect-ratio: 3 / 3.6; border-radius: 10%;
    background: var(--bg-surface); border: var(--rule-w) solid var(--border-color);
    box-shadow: 0 4px 0 var(--lip-color); rotate: -4deg;
    display: flex; flex-direction: column; align-items: center; justify-content: flex-end; padding-bottom: 10%;
  }
  .ta-sheet.back { position: absolute; rotate: 7deg; translate: 8% 2%; background: color-mix(in srgb, var(--subj) 22%, var(--bg-surface)); }
  .ta-lines { position: absolute; top: 14%; left: 16%; right: 16%; display: grid; gap: 5px; }
  .ta-lines i { height: 4px; border-radius: 4px; background: var(--bg-panel-2); }
  .ta-lines i:nth-child(2) { width: 70%; }
  .ta-lines i:nth-child(3) { width: 85%; }
  .ta-reading { font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: clamp(1rem, 2.2vw, 1.55rem); color: var(--subj); line-height: 1; }
  .test-art small { font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 10px; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.06em; }

  .ring { position: relative; display: inline-grid; place-items: center; width: var(--size); height: var(--size); flex: none; }
  .ring svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .ring-track { fill: none; stroke: var(--bg-panel-2); stroke-width: 5; }
  .ring-fill { fill: none; stroke: var(--subj, var(--accent-teal)); stroke-width: 5; stroke-linecap: round; }
  .ring-label { position: relative; font-family: var(--font-heading); font-weight: var(--fw-strong); font-size: calc(var(--size) * 0.26); color: var(--text-main); }
  .ring.is-done .ring-label svg { width: calc(var(--size) * 0.42); height: calc(var(--size) * 0.42); color: var(--subj); display: block; }

  .pips { display: inline-flex; gap: 4px; align-items: center; flex: none; }
  .pips i { width: 10px; height: 10px; border-radius: 50%; background: var(--bg-panel-2); box-shadow: inset 0 0 0 2px var(--border-hover); }
  .pips i.on { background: var(--subj); box-shadow: none; }
  .pips i.cur { background: var(--bg-surface); box-shadow: inset 0 0 0 2.5px var(--subj); animation: pip 1.8s var(--ease-settle) infinite; }
  @keyframes pip { 50% { transform: scale(1.25); } }
  .pips-mini { display: none; font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 12px; color: var(--text-muted); }
  .pips-text { font-family: var(--font-ui); font-weight: var(--fw-heavy); font-size: 12px; color: var(--text-muted); }

  .meter { display: inline-block; height: 10px; width: 120px; border-radius: var(--radius-pill); background: var(--bg-panel-2); overflow: hidden; flex: none; }
  .meter i { display: block; height: 100%; border-radius: inherit; background: var(--subj, var(--accent-teal)); }

  mark { background: color-mix(in srgb, var(--accent-gold) 50%, transparent); color: inherit; border-radius: 4px; padding: 0 1px; }

  :host([data-look="plain"]) .pips i.cur { animation: none; }
  @media (prefers-reduced-motion: reduce) {
    .pips i.cur { animation: none; }
  }
`;
