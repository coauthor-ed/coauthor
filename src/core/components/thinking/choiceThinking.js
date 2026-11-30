import { html, svg, css, nothing } from 'lit';
import '../../../ui/components/MarkdownRenderer.js';

/**
 * choiceThinking.js - the thinking-layer cards of a choice item (Q-135c S1),
 * drawn inside mcq-single@2 and poe-predict@1 (their own shadow roots; these
 * are template functions + one stylesheet, not elements). What shows when is
 * core/metacog/mcqThinking.js; this file only draws.
 *
 *   recallGate   "Do you have an answer in mind?" before the options
 *   probeCard    the Socratic second chance (Quill asks / a casefile line)
 *   whatIfCard   "Suppose your answer were true..." with an optional world
 *   reasonPicker "Prove it" / "Why do you think so?" / the assess second pick
 *   recallAsk    "Was yours among them?" Yes / No
 *
 * Authored text goes through <markdown-renderer> (it sanitises). Looks key on
 * the host's data-look (LookMixin mirrors it): Quill is unprefixed, plain and
 * comic only add. Tokens only. Every control is at least 44px tall.
 */

const t = (v) => (v == null ? '' : typeof v === 'string' ? v : (v.en ?? Object.values(v)[0] ?? ''));

// Small line glyphs for the card kickers (stroke = currentColor).
const ICONS = {
  ask: svg`<path d="M7 17.5 C4 15.5 3 13 3 10.5 C3 6.4 6.8 3.5 11.5 3.5 C16.2 3.5 20 6.4 20 10.5 C20 14.6 16.2 17.5 11.5 17.5 L10 17.5 L6 20.5 Z"></path><path d="M9.3 8.6 C9.6 7.3 10.6 6.6 11.7 6.6 C13 6.6 14 7.5 14 8.6 C14 10.2 11.6 10.4 11.6 12"></path><circle cx="11.6" cy="14.6" r="0.6"></circle>`,
  whatIf: svg`<path d="M4 20 V14 C4 11 6 9.5 9 9.5 H17"></path><path d="M14 6.5 L17.5 9.5 L14 12.5"></path><path d="M4 14 C4 11 2.5 8 2.5 8" class="faint"></path><circle cx="19.5" cy="18" r="2.2"></circle>`,
  prove: svg`<circle cx="10" cy="10" r="6.2"></circle><path d="M14.6 14.6 L20.5 20.5"></path><path d="M7.4 10.2 L9.3 12.1 L12.8 8.2"></path>`,
  mind: svg`<circle cx="12" cy="11" r="7.5"></circle><path d="M9 21 H15"></path><path d="M12 7 V11 L14.6 12.6"></path>`,
  among: svg`<rect x="4" y="5" width="16" height="4" rx="1.5"></rect><rect x="4" y="11" width="16" height="4" rx="1.5"></rect><path d="M7.5 19.5 L9.5 21.2 L13 17.8"></path>`,
};
const icon = (k) => html`<svg class="tk-ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[k]}</svg>`;

export const choiceThinkingStyles = css`
  .tk-card {
    position: relative;
    margin-top: var(--space-4);
    padding: var(--space-3) var(--space-4) var(--space-4);
    background: var(--bg-surface);
    border: var(--rule-w) solid var(--border-color);
    border-radius: var(--radius-lg);
    box-shadow: var(--lip-tile) var(--border-color);
    color: var(--text-main);
    animation: tk-in 380ms var(--ease-spring, cubic-bezier(0.34, 1.56, 0.64, 1)) both;
  }
  @keyframes tk-in { from { opacity: 0; transform: translateY(10px) scale(0.98); } to { opacity: 1; transform: none; } }
  .tk-kick {
    display: flex; align-items: center; gap: var(--space-2);
    margin: 0 0 var(--space-2);
    font-family: var(--font-heading); font-size: 0.8125rem; font-weight: var(--fw-heavy);
    letter-spacing: 0.08em; text-transform: uppercase; color: var(--primary-text);
  }
  .tk-badge {
    width: 34px; height: 34px; flex: none; display: grid; place-items: center;
    border-radius: 50%; background: var(--primary-light); color: var(--primary-text);
    box-shadow: inset 0 -3px 0 color-mix(in srgb, var(--primary-color) 22%, transparent);
  }
  .tk-ic { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
  .tk-ic .faint { opacity: 0.45; }
  .tk-say { font-family: var(--font-heading); font-size: 1.15rem; font-weight: var(--fw-strong); line-height: 1.4; }
  .tk-lead { margin: 0 0 var(--space-1); font-weight: var(--fw-heavy); }
  .tk-note { margin: var(--space-2) 0 0; color: var(--text-muted); font-size: 0.95rem; line-height: 1.4; }
  .tk-actions { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; margin-top: var(--space-3); }
  .tk-actions .btn-3d { min-height: 44px; }
  .tk-skip { min-height: 44px; padding: 0 var(--space-2); border: 0; background: none; font: inherit; font-size: 0.9375rem; color: var(--text-muted); text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .tk-skip:hover { color: var(--text-main); }
  .tk-skip:focus-visible { outline: 2px solid var(--focus-ring); outline-offset: 2px; }

  /* The probe: Quill's speech balloon, its tail pointing up at the options. */
  .tk-probe { background: var(--bubble-fill, var(--bg-surface)); border-color: var(--primary-color); box-shadow: var(--lip-tile) var(--primary-color); margin-top: calc(var(--space-4) + 6px); }
  .tk-probe::before {
    content: ""; position: absolute; top: -9px; left: 34px; width: 16px; height: 16px;
    background: inherit; border-left: var(--rule-w) solid var(--primary-color); border-top: var(--rule-w) solid var(--primary-color);
    transform: rotate(45deg); border-radius: 3px 0 0 0;
  }
  .tk-probe .tk-badge { background: var(--primary-color); color: var(--on-primary); }
  .tk-probe.retry { animation: none; }

  /* What if: a gold-edged card, the counterfactual world. */
  .tk-whatif { border-color: var(--accent-gold); box-shadow: var(--lip-tile) var(--accent-gold); }
  .tk-whatif .tk-badge { background: color-mix(in srgb, var(--accent-gold) 28%, var(--bg-surface)); color: var(--accent-amber); }
  .tk-whatif .tk-kick { color: var(--accent-amber); }

  /* The recall gate: the options are hidden behind it. */
  .tk-gate { text-align: center; padding: var(--space-5, 24px) var(--space-4); }
  .tk-gate .tk-kick { justify-content: center; }
  .tk-gate .tk-badge { width: 52px; height: 52px; }
  .tk-gate .tk-badge .tk-ic { width: 30px; height: 30px; }
  .tk-gate .tk-say { font-size: 1.3rem; }
  .tk-gate .tk-actions { justify-content: center; }
  .tk-gate stake-chip { max-width: 28rem; margin: var(--space-3) auto 0; text-align: left; }

  /* Reasons: flat rows with a lip, one pick. */
  .tk-reasons { list-style: none; margin: var(--space-2) 0 0; padding: 0; display: grid; gap: var(--space-2); }
  .tk-reason {
    width: 100%; min-height: 44px; display: flex; align-items: center; gap: var(--space-3);
    padding: 10px 14px; text-align: left; font: inherit; font-weight: var(--fw-strong); cursor: pointer;
    color: var(--text-main); background: var(--bg-panel);
    border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
    box-shadow: var(--press-1) var(--lip-color);
    transition: transform 80ms, border-color var(--motion-fast), background var(--motion-fast);
    -webkit-tap-highlight-color: transparent;
  }
  .tk-reason:hover:not([disabled]) { border-color: var(--primary-color); }
  .tk-reason:active:not([disabled]) { transform: translateY(var(--press-travel-sm, 2px)); box-shadow: none; }
  .tk-reason:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
  .tk-reason[aria-checked="true"] { background: var(--primary-light); border-color: var(--primary-color); box-shadow: var(--press-1) var(--primary-color); }
  .tk-reason[disabled] { cursor: default; }
  .tk-reason .dot {
    width: 20px; height: 20px; flex: none; border-radius: 50%;
    border: var(--rule-w) solid var(--border-hover, var(--border-color)); background: var(--bg-surface);
  }
  .tk-reason[aria-checked="true"] .dot { border-color: var(--primary-color); box-shadow: inset 0 0 0 4px var(--bg-surface); background: var(--primary-color); }
  .tk-reason .rt { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .tk-reason.the-one { border-style: dashed; border-color: var(--primary-color); }
  .tk-reason { position: relative; }
  .tk-tag {
    position: absolute; top: -0.7em; right: 12px; padding: 0 6px; line-height: 1.3;
    font-size: 0.8125rem; font-weight: var(--fw-heavy); letter-spacing: 0.06em; text-transform: uppercase;
    color: var(--primary-text); background: var(--bg-surface); border-radius: var(--radius-xs, 3px);
  }
  .tk-reasons li:has(.the-one) { margin-top: 6px; }
  :host([data-look="comic"]) .tk-tag { background: var(--comic-paper); color: var(--comic-ink); }
  .tk-reason[disabled]:not([aria-checked="true"]):not(.the-one) { opacity: 0.6; }
  .tk-after { display: grid; gap: var(--space-3); margin-top: var(--space-3); }
  .tk-fb { padding: var(--space-2) var(--space-3); background: var(--bg-panel); border-radius: var(--radius-sm); border-left: 4px solid var(--primary-color); line-height: 1.45; }

  /* Was yours among them: two flat pills. */
  .tk-ask { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); }
  .tk-ask .tk-kick { margin: 0; flex: 1 1 12rem; text-transform: none; letter-spacing: 0; font-size: 1.05rem; color: var(--text-main); }
  .tk-pills { display: flex; gap: var(--space-2); }
  .tk-pill {
    min-width: 76px; min-height: 44px; padding: 0 18px; font: inherit; font-weight: var(--fw-heavy); cursor: pointer;
    color: var(--text-main); background: var(--bg-panel); border: var(--rule-w) solid var(--border-color);
    border-radius: var(--radius-pill); box-shadow: var(--press-1) var(--lip-color);
  }
  .tk-pill:hover:not([disabled]) { border-color: var(--primary-color); }
  .tk-pill:active:not([disabled]) { transform: translateY(var(--press-travel-sm, 2px)); box-shadow: none; }
  .tk-pill:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
  .tk-pill[aria-pressed="true"] { background: var(--primary-light); border-color: var(--primary-color); box-shadow: var(--press-1) var(--primary-color); color: var(--primary-text); }
  .tk-pill[disabled] { cursor: default; }
  .tk-pill[disabled]:not([aria-pressed="true"]) { opacity: 0.55; }
  .tk-ask .tk-note { flex-basis: 100%; margin: 0; }

  .tk-stake { margin-top: var(--space-3); }
  .opt-tag { flex: none; font-size: 0.8125rem; font-weight: var(--fw-heavy); letter-spacing: 0.05em; text-transform: uppercase; color: var(--text-muted); }

  /* ---- plain: ruled casefile notes, no lip, no bounce ---- */
  :host([data-look="plain"]) .tk-card {
    box-shadow: none; border-width: 1px; border-radius: 0; border-left: 2px solid var(--rule-strong, var(--text-main));
    background: var(--bg-surface); animation: tk-rise var(--motion-reveal, 220ms) var(--motion-reveal-ease, ease-out) both;
  }
  @keyframes tk-rise { from { opacity: 0; transform: translateY(var(--motion-reveal-rise, 6px)); } to { opacity: 1; transform: none; } }
  :host([data-look="plain"]) .tk-kick { font-family: var(--font-ui); font-size: 0.8125rem; font-weight: 600; letter-spacing: 0.12em; color: var(--text-muted); }
  :host([data-look="plain"]) .tk-badge { width: 22px; height: 22px; background: none; box-shadow: none; color: var(--text-muted); }
  :host([data-look="plain"]) .tk-ic { width: 18px; height: 18px; stroke-width: 1.5; }
  :host([data-look="plain"]) .tk-say { font-family: var(--font-ui); font-weight: 500; font-size: 1.05rem; }
  :host([data-look="plain"]) .tk-probe { border-color: var(--border-color); border-left-color: var(--primary-color); margin-top: var(--space-4); }
  :host([data-look="plain"]) .tk-probe::before { display: none; }
  :host([data-look="plain"]) .tk-probe .tk-badge { background: none; color: var(--primary-text); }
  :host([data-look="plain"]) .tk-probe .tk-kick { color: var(--primary-text); }
  :host([data-look="plain"]) .tk-whatif { border-color: var(--border-color); border-left-color: var(--accent-gold); }
  :host([data-look="plain"]) .tk-whatif .tk-badge { background: none; }
  :host([data-look="plain"]) .tk-gate { text-align: left; padding: var(--space-4); }
  :host([data-look="plain"]) .tk-gate .tk-kick, :host([data-look="plain"]) .tk-gate .tk-actions { justify-content: flex-start; }
  :host([data-look="plain"]) .tk-gate .tk-badge { width: 22px; height: 22px; }
  :host([data-look="plain"]) .tk-gate .tk-badge .tk-ic { width: 18px; height: 18px; }
  :host([data-look="plain"]) .tk-gate .tk-say { font-size: 1.15rem; }
  :host([data-look="plain"]) .tk-gate stake-chip { margin-left: 0; }
  :host([data-look="plain"]) .tk-reason, :host([data-look="plain"]) .tk-pill { box-shadow: none; border-width: 1px; border-radius: var(--radius-sm); background: var(--bg-surface); font-weight: 500; transition: none; }
  :host([data-look="plain"]) .tk-reason:active, :host([data-look="plain"]) .tk-pill:active { transform: none; }
  :host([data-look="plain"]) .tk-reason[aria-checked="true"], :host([data-look="plain"]) .tk-pill[aria-pressed="true"] { box-shadow: inset 0 0 0 1px var(--primary-color); }
  :host([data-look="plain"]) .tk-reason .dot { border-width: 1px; width: 16px; height: 16px; }
  :host([data-look="plain"]) .tk-ask .tk-kick { font-family: var(--font-ui); font-size: 1rem; font-weight: 500; letter-spacing: 0; text-transform: none; color: var(--text-main); }
  :host([data-look="plain"]) .tk-fb { border-left-width: 2px; background: var(--bg-panel); }
  :host([data-look="plain"]) .btn-3d { box-shadow: none; border-radius: var(--radius-sm); font-weight: 600; }
  :host([data-look="plain"]) .btn-3d:active:not(:disabled) { transform: none; }

  /* ---- comic: ink panels; the probe is a speech balloon ---- */
  :host([data-look="comic"]) .tk-card {
    background: var(--comic-paper); color: var(--comic-text);
    border: var(--comic-ink-w) solid var(--comic-ink); border-radius: var(--radius-sm, 6px);
    box-shadow: var(--comic-offset) 0 var(--comic-shadow);
    margin-right: 6px;
  }
  :host([data-look="comic"]) .tk-kick {
    display: inline-flex; padding: 2px var(--space-3) 2px 4px;
    font-family: var(--comic-font-letter); letter-spacing: 0.04em;
    background: var(--comic-caption-fill); color: var(--comic-caption-ink);
    border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: var(--radius-xs, 3px);
  }
  :host([data-look="comic"]) .tk-badge { width: 26px; height: 26px; background: none; box-shadow: none; color: var(--comic-ink); }
  :host([data-look="comic"]) .tk-say { font-family: var(--comic-font-letter); color: var(--comic-text); }
  :host([data-look="comic"]) .tk-probe .tk-say, :host([data-look="comic"]) .tk-probe .tk-note { color: var(--comic-bubble-text, var(--comic-text)); }
  :host([data-look="comic"]) .tk-whatif .tk-lead, :host([data-look="comic"]) .tk-whatif .tk-body { color: var(--comic-text); }
  :host([data-look="comic"]) .tk-probe { background: var(--comic-bubble-fill); border-radius: var(--comic-radius-bubble); }
  :host([data-look="comic"]) .tk-probe::before { background: var(--comic-bubble-fill); border-color: var(--comic-ink); border-width: var(--comic-ink-w); top: -11px; }
  :host([data-look="comic"]) .tk-whatif { background: var(--comic-paper); }
  :host([data-look="comic"]) .tk-whatif .tk-kick { background: var(--comic-tone-gold); }
  :host([data-look="comic"]) .tk-gate .tk-kick { display: inline-flex; }
  :host([data-look="comic"]) .tk-reason, :host([data-look="comic"]) .tk-pill {
    background: var(--comic-paper); color: var(--comic-text); border: var(--comic-ink-w-thin) solid var(--comic-ink);
    box-shadow: 3px 4px 0 var(--comic-shadow); font-family: var(--comic-font-letter);
  }
  :host([data-look="comic"]) .tk-reason[aria-checked="true"], :host([data-look="comic"]) .tk-pill[aria-pressed="true"] { background: var(--comic-tone-sky); border-color: var(--comic-ink); box-shadow: 3px 4px 0 var(--comic-shadow); color: var(--comic-text); }
  :host([data-look="comic"]) .tk-reason .dot { border-color: var(--comic-ink); }
  :host([data-look="comic"]) .tk-reason[aria-checked="true"] .dot { background: var(--comic-ink); border-color: var(--comic-ink); }
  :host([data-look="comic"]) .tk-ask .tk-kick { background: none; border: 0; padding: 0; font-size: 1.05rem; color: var(--comic-text); }
  :host([data-look="comic"]) .tk-fb { background: var(--comic-tone-sage); border-left: var(--comic-ink-w) solid var(--comic-ink); color: var(--comic-text); }
  :host([data-look="comic"]) .tk-note { color: var(--comic-text-soft); }

  @media (prefers-reduced-motion: reduce) {
    .tk-card, :host([data-look="plain"]) .tk-card { animation: none; }
    .tk-reason, .tk-pill { transition: none; }
    .tk-reason:active, .tk-pill:active { transform: none; }
  }
`;

/** Options hidden: "Do you have an answer in mind?" (+ the stake chip, if any). */
export function recallGate({ look, stakeTpl = nothing, onCommit }) {
  const plain = look === 'plain';
  return html`
    <div class="tk-card tk-gate" role="group" aria-label="Think of an answer first">
      <p class="tk-kick"><span class="tk-badge">${icon('mind')}</span>${plain ? 'Before the options' : 'Think first'}</p>
      <div class="tk-say">Do you have an answer in mind?</div>
      <p class="tk-note">Think of your own answer first. Then look at the options.</p>
      ${stakeTpl}
      <div class="tk-actions">
        <button type="button" class="btn-3d btn-primary tk-commit" @click=${onCommit}>I have one, show the options</button>
      </div>
    </div>`;
}

/**
 * The Socratic second chance. phase 'probe': the question and "Try again";
 * phase 'retry': the question stays, "Pick again" + the plugin's own Check.
 * canWorld (Q-135c S3, option probe.world): a "Try it in the sim" button (onWorld) in both phases.
 */
export function probeCard({ look, text, phase, canCheck, onTry, onCheck, canWorld = false, worldShown = false, onWorld = null }) {
  const plain = look === 'plain';
  const who = plain ? 'A question first' : 'Quill asks';
  return html`
    <div class="tk-card tk-probe ${phase === 'retry' ? 'retry' : ''}" role="status">
      <p class="tk-kick"><span class="tk-badge">${icon('ask')}</span>${who}</p>
      <div class="tk-say"><markdown-renderer .content=${t(text)}></markdown-renderer></div>
      ${phase === 'probe' ? html`
        <p class="tk-note">${plain ? 'Consider it, then answer again. Your first answer is the one that counts for the score.' : 'Think it through, then have another go. Your first try is the one that counts.'}</p>
        <div class="tk-actions"><button type="button" class="btn-3d btn-primary tk-try" @click=${onTry}>Try again</button>
          ${canWorld ? html`<button type="button" class="btn-3d btn-secondary tk-world tk-probe-world" aria-pressed=${worldShown ? 'true' : 'false'} @click=${onWorld}>${worldShown ? 'Showing it in the sim' : 'Try it in the sim'}</button>` : nothing}</div>
      ` : html`
        <p class="tk-note">Pick again, then check.</p>
        <div class="tk-actions"><button type="button" class="btn-3d btn-success tk-check-again" ?disabled=${!canCheck} @click=${onCheck}>Check again</button>
          ${canWorld ? html`<button type="button" class="btn-3d btn-secondary tk-world tk-probe-world" aria-pressed=${worldShown ? 'true' : 'false'} @click=${onWorld}>${worldShown ? 'Showing it in the sim' : 'Try it in the sim'}</button>` : nothing}</div>
      `}
    </div>`;
}

/** The counterfactual, shown with the verdict of a wrong pick. */
export function whatIfCard({ text, canWorld, worldShown, onWorld }) {
  return html`
    <div class="tk-card tk-whatif">
      <p class="tk-kick"><span class="tk-badge">${icon('whatIf')}</span>What if?</p>
      <p class="tk-lead">Suppose your answer were true.</p>
      <div class="tk-body"><markdown-renderer .content=${t(text)}></markdown-renderer></div>
      ${canWorld ? html`<div class="tk-actions">
        <button type="button" class="btn-3d btn-secondary tk-world" aria-pressed=${worldShown ? 'true' : 'false'} @click=${onWorld}>${worldShown ? 'Showing that world' : 'See that world'}</button>
      </div>` : nothing}
    </div>`;
}

/**
 * The reason tier. mode 'prove' (lesson, after a right answer: pick, then
 * "That is why"), 'why' (poe-predict after Submit), 'assess' (a second pick
 * under the options, no confirm, no stamp).
 * locked: the pick is final; theOne: the correct reason id to mark once locked
 * (null = do not mark). stampTpl / feedback: shown under it once locked.
 */
export function reasonPicker({ look, mode, reasons, selected, locked, theOne = null, onPick, onConfirm, onSkip = null, skipped = false, stampTpl = nothing, feedback = '', name = 'r' }) {
  const plain = look === 'plain';
  const head = mode === 'prove' ? (plain ? 'Your reason' : 'Prove it') : mode === 'why' ? 'Your reason' : 'And why?';
  const ask = mode === 'prove' ? 'Why is that the right answer?' : 'Why do you think so?';
  const id = `tk-q-${name}`;
  return html`
    <div class="tk-card tk-prove ${mode}" role="group" aria-labelledby=${id}>
      <p class="tk-kick"><span class="tk-badge">${icon('prove')}</span>${head}</p>
      <div class="tk-say" id=${id}>${ask}</div>
      <ul class="tk-reasons" role="radiogroup" aria-labelledby=${id}>
        ${reasons.map((r) => {
          const on = selected === r.id;
          const one = locked && theOne && r.id === theOne && !on;
          return html`<li><button type="button" role="radio" class="tk-reason ${one ? 'the-one' : ''}" aria-checked=${on ? 'true' : 'false'}
            ?disabled=${locked} @click=${() => onPick(r.id)}>
            <span class="dot" aria-hidden="true"></span>
            <span class="rt"><markdown-renderer inline .content=${t(r.text)}></markdown-renderer></span>
            ${one ? html`<span class="tk-tag">The reason</span>` : nothing}
          </button></li>`;
        })}
      </ul>
      ${mode !== 'assess' && !locked ? html`<div class="tk-actions">
        <button type="button" class="btn-3d btn-primary tk-confirm" ?disabled=${!selected} @click=${onConfirm}>That is why</button>
        ${onSkip && !skipped ? html`<button type="button" class="tk-skip" @click=${onSkip}>Skip, show the explanation</button>` : nothing}
      </div>` : nothing}
      ${locked && (stampTpl !== nothing || feedback) ? html`<div class="tk-after">
        ${stampTpl}
        ${feedback ? html`<div class="tk-fb"><markdown-renderer .content=${t(feedback)}></markdown-renderer></div>` : nothing}
      </div>` : nothing}
    </div>`;
}

/** "Was yours among them?" after the final verdict of a recall item. */
export function recallAsk({ answer, onAnswer }) {
  const done = answer === 'yes' || answer === 'no';
  return html`
    <div class="tk-card tk-ask" role="group" aria-label="Was your answer among the options?">
      <p class="tk-kick"><span class="tk-badge">${icon('among')}</span>Was yours among them?</p>
      <div class="tk-pills">
        <button type="button" class="tk-pill" aria-pressed=${answer === 'yes' ? 'true' : 'false'} ?disabled=${done} @click=${() => onAnswer('yes')}>Yes</button>
        <button type="button" class="tk-pill" aria-pressed=${answer === 'no' ? 'true' : 'false'} ?disabled=${done} @click=${() => onAnswer('no')}>No</button>
      </div>
      ${done ? html`<p class="tk-note">${answer === 'yes' ? 'Thinking of it first helps it stick.' : 'Thinking of one first still helps you learn.'}</p>` : nothing}
    </div>`;
}
