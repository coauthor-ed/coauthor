/**
 * pathMap.js - the end-screen path map of decision-problem@1 (P-125 DESIGN 9).
 * Draws decisionPath.pathMap(item, state) as a tree: a trunk through the step nodes, one branch per
 * option. The trunk and branches are an SVG behind HTML rows (labels wrap at 390 px, which SVG text
 * cannot); every leaf row has the same minimum height, so the branch ends sit at the row centres.
 * Render only: no state, no logic. Tokens only (no colour values).
 */
import { html, svg, css, nothing } from 'lit';

export const ICONS = {
  works: svg`<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4.5 10.5 8.3 14 15.5 6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  trap: svg`<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M10 2.6 18 16.6H2Z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/><path d="M10 7.6v4.2" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="10" cy="14.2" r="1.3" fill="currentColor"/></svg>`,
  dead: svg`<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="7.4" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M5.8 10h8.4" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>`,
  star: svg`<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M10 1.8 12.5 7l5.7.7-4.2 3.9 1.1 5.6L10 14.4l-5.1 2.8 1.1-5.6L1.8 7.7 7.5 7Z" fill="currentColor" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/></svg>`,
  tick: svg`<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4.5 10.5 8.3 14 15.5 6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  ring: svg`<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><circle cx="10" cy="10" r="6.4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-dasharray="3 2.6"/></svg>`,
  lock: svg`<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><rect x="4.2" y="9" width="11.6" height="8.4" rx="2" fill="currentColor"/><path d="M6.8 9V6.8a3.2 3.2 0 0 1 6.4 0V9" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>`,
  play: svg`<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M7 4.8v10.4l8.2-5.2Z" fill="currentColor"/></svg>`,
};

export const KIND_WORD = { right: 'Works', trap: 'Trap', dead: 'Dead end' };
export const KIND_ICON = { right: ICONS.works, trap: ICONS.trap, dead: ICONS.dead };

export const pathMapStyles = css`
  .pm { display: grid; gap: var(--space-3); margin: 0; padding: 0; list-style: none; }
  .pm-step { display: grid; grid-template-columns: 44px minmax(0, 1fr); column-gap: var(--space-2); position: relative; }
  .pm-node {
    grid-row: 1 / span 2; align-self: start; width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center;
    font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.1rem; color: var(--text-main);
    background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); box-shadow: var(--lip) var(--lip-color);
    position: relative; z-index: 1;
  }
  .pm-head { margin: 0 0 var(--space-1); padding-top: 8px; font-weight: var(--fw-strong); color: var(--text-soft); font-size: var(--fs-small); line-height: 1.3; }
  .pm-branch { position: relative; padding-left: 18px; }
  .pm-leaves { margin: 0; padding: 0; list-style: none; display: grid; gap: var(--space-1); }
  .pm-wire { position: absolute; left: -32px; top: 0; width: 50px; height: 100%; overflow: visible; pointer-events: none; color: var(--border-hover); }
  .pm-wire path { fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; vector-effect: non-scaling-stroke; }
  .pm-wire path.on { color: var(--primary-color); stroke: var(--primary-color); }
  .pm-leaf {
    display: flex; align-items: center; gap: var(--space-2); min-height: 44px; padding: 4px 6px 4px 10px; box-sizing: border-box;
    background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-md);
    color: var(--text-main); line-height: 1.25;
  }
  .pm-leaf.picked { background: var(--bg-panel); }
  .pm-leaf.right { border-color: var(--primary-color); }
  .pm-leaf.unseen { border-style: dashed; color: var(--text-soft); }
  .pm-ic { flex: none; width: 22px; height: 22px; display: grid; place-items: center; color: var(--text-main); }
  .pm-ic svg { width: 20px; height: 20px; }
  .pm-leaf.right .pm-ic { color: var(--accent-gold); }
  .pm-leaf.unseen .pm-ic { color: var(--text-muted); }
  .pm-label { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; font-size: 0.95rem; }
  .pm-tags { display: inline-flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }
  .pm-tag {
    display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: var(--radius-pill);
    font-size: 0.8125rem; font-weight: var(--fw-strong); color: var(--text-soft); background: var(--bg-panel-2); white-space: nowrap;
  }
  .pm-tag svg { width: 12px; height: 12px; }
  /* a phone column: the tags drop under the label, so the label keeps the row's width */
  @container (max-width: 459px) {
    .pm-leaf { flex-wrap: wrap; row-gap: 2px; padding-top: 6px; padding-bottom: 6px; }
    .pm-label { flex-basis: calc(100% - 40px); }
    .pm-tags { flex: 1 1 auto; justify-content: flex-start; padding-left: 30px; }
  }
  /* a phone column: a smaller node and wire, so the leaves get the width */
  @container (max-width: 459px) {
    .pm-step { grid-template-columns: 32px minmax(0, 1fr); column-gap: 6px; }
    .pm-node { width: 32px; height: 32px; font-size: 1rem; }
    .pm-head { padding-top: 5px; }
    .pm-branch { padding-left: 12px; }
    .pm-wire { left: -22px; width: 34px; }
  }
  .pm-try {
    flex: none; display: inline-flex; align-items: center; gap: 4px; min-height: 36px; padding: 0 12px; cursor: pointer;
    font: inherit; font-family: var(--font-ui); font-weight: var(--fw-strong); font-size: 0.85rem; color: var(--text-main);
    background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-pill); box-shadow: var(--lip) var(--lip-color);
  }
  .pm-try svg { width: 14px; height: 14px; }
  .pm-try:active { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
  .pm-try:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset, 2px); }
  .pm-key { display: flex; flex-wrap: wrap; gap: var(--space-3); margin: var(--space-3) 0 0; padding: 0; list-style: none; font-size: var(--fs-small); color: var(--text-soft); }
  .pm-key li { display: inline-flex; align-items: center; gap: 4px; }
  .pm-key svg { width: 16px; height: 16px; }
  .pm-key .k-star { color: var(--accent-gold); }
  :host([data-look="plain"]) .pm-node { box-shadow: none; border-width: 1px; font-family: var(--font-family); }
  :host([data-look="plain"]) .pm-leaf { border-width: 1px; border-radius: var(--radius-sm); }
  :host([data-look="plain"]) .pm-try { box-shadow: none; border-width: 1px; border-radius: var(--radius-sm); font-family: var(--font-family); }
  :host([data-look="plain"]) .pm-try:active { transform: none; }
  :host([data-look="plain"]) .pm-leaf.right .pm-ic, :host([data-look="plain"]) .pm-key .k-star { color: var(--text-main); }
`;

/**
 * The tree. map = decisionPath.pathMap(item, state). opts: { label(stepId, optionId) -> plain words (screen reader),
 * view(stepId, optionId) -> template (shown; maths rendered), stepTitle(stepId, i) -> string, titleView(stepId, i) -> template,
 * onTry(stepId, optionId) | null, firstWord }.
 */
export function renderPathMap(map, opts = {}) {
  const label = opts.label || ((s, o) => o);
  const title = opts.stepTitle || ((s, i) => `Step ${i + 1}`);
  return html`
    <ol class="pm" aria-label="Your path">
      ${map.map((st, i) => {
        const n = st.options.length;
        // branch ends at each leaf row's centre (rows are equal height); the trunk enters from the node
        const wires = st.options.map((o, k) => {
          const y = ((k + 0.5) / n) * 100;
          return svg`<path class=${o.picked ? 'on' : ''} d="M1 0 V${y.toFixed(2)} H50"></path>`;
        });
        return html`<li class="pm-step">
          <span class="pm-node" aria-hidden="true">${i + 1}</span>
          <p class="pm-head">${opts.titleView ? opts.titleView(st.step, i) : title(st.step, i)}</p>
          <div class="pm-branch">
            <svg class="pm-wire" viewBox="0 0 50 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">${wires}</svg>
            <ul class="pm-leaves">
            ${st.options.map((o) => {
              const cls = ['pm-leaf', o.picked ? 'picked' : 'unseen', o.right ? 'right' : ''].join(' ');
              const icon = o.right ? ICONS.star : o.picked ? ICONS.tick : ICONS.ring;
              const kind = o.picked || o.right ? KIND_WORD[o.kind] : null;
              const sr = `${label(st.step, o.id)}. ${kind || 'Not tried'}${o.first ? ', your first pick' : ''}${o.picked && !o.first ? ', explored' : ''}.`;
              return html`<li class=${cls}>
                <span class="pm-ic" aria-hidden="true">${icon}</span>
                <span class="pm-label"><span class="dp-sr">${sr}</span><span aria-hidden="true">${opts.view ? opts.view(st.step, o.id) : label(st.step, o.id)}</span></span>
                <span class="pm-tags" aria-hidden="true">
                  ${kind ? html`<span class="pm-tag">${KIND_ICON[o.kind]}${kind}</span>` : nothing}
                  ${o.first ? html`<span class="pm-tag">${opts.firstWord || 'First pick'}</span>` : nothing}
                </span>
                ${o.tryIt && opts.onTry ? html`<button type="button" class="pm-try" aria-label=${`Try it: ${label(st.step, o.id)}`}
                  @click=${() => opts.onTry(st.step, o.id)}>${ICONS.play}<span>Try it</span></button>` : nothing}
              </li>`;
            })}
            </ul>
          </div>
        </li>`;
      })}
    </ol>
    <ul class="pm-key" aria-hidden="true">
      <li><span class="k-star">${ICONS.star}</span>The method that works</li>
      <li>${ICONS.tick}Tried</li>
      <li>${ICONS.ring}Not tried yet</li>
    </ul>
  `;
}
