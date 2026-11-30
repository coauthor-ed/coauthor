import { LitElement, html, svg, css, nothing } from 'lit';
import { EventBus } from '../../EventBus.js';

/**
 * <world-lever> - the world lever of a simulation (Q-135c S3): one tactile switch that
 * flips the scene between its counterfactual worlds (static WORLDS, SceneWorlds.js).
 * Host chrome, not scene UI: it sits with the scene's outside controls (canvas, WebGL
 * and DOM scenes alike; `compact` for a narrow bar). View only: it never touches the
 * scene. The host listens for `world-pick` and does the switch (worldTurn on its own
 * frame, then scene.setWorld(id, { source: 'lever' })), then sets `value`.
 *
 * Props:
 *   worlds   [{ id, label }]  2 or more (label: a string)
 *   value    the current world id, or null (no stop lit; the first stop takes focus)
 *   label    the group's name ('' = "Switch the world")
 *   compact  a slimmer bar (targets stay 44 px)
 *   strip    one line of host chrome joined to a scene (a phone, P-053): the glyph and the
 *            track; the name stays for screen readers and shows when there is width for it
 *   busy     true while the host turns the world (taps are ignored, aria-busy)
 * Event: `world-pick` { world, from } (bubbles, not composed: the host's own shadow root).
 *
 * Keyboard + aria: role radiogroup, one role radio per world, roving tabindex;
 * arrows/Home/End move AND pick (radio rule), Enter/Space pick the focused stop.
 * Looks (mirrored from <html data-look> onto the host; Firefox has no :host-context):
 * Quill (a rimmed track, a chunky knob with a solid lip that springs across, a lever
 * glyph that tilts toward the lit world), plain (a sober hairline switch, a flat navy
 * knob, small-caps name, a plain ease-out), comic (paper and ink, a print shadow, a
 * caption-box name, a gold knob that slams across). Reduced motion: no travel.
 */

const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const docLook = () => {
  const l = globalThis.document?.documentElement?.getAttribute('data-look');
  return l === 'plain' || l === 'comic' ? l : 'quill';
};

// The lever glyph: a base, a stick and a ball. The stick group turns by --tilt.
const leverGlyph = svg`
  <g class="lv-stick"><path class="lv-rod" d="M16 21 L16 7"></path><circle class="lv-ball" cx="16" cy="6.5" r="4.2"></circle><path class="lv-hi" d="M14 4.6 Q15 3.6 16.4 3.5"></path></g>
  <path class="lv-base" d="M6.5 27 Q6.5 20.5 16 20.5 Q25.5 20.5 25.5 27 Z"></path>`;

export class WorldLever extends LitElement {
  static properties = {
    worlds: { type: Array },
    value: { type: String },
    label: { type: String },
    compact: { type: Boolean, reflect: true },
    strip: { type: Boolean, reflect: true },
    busy: { type: Boolean, reflect: true },
    look: { type: String, state: true },
  };

  static styles = css`
    :host { display: block; flex: 1 1 100%; min-width: 0; color: var(--text-main); font-family: var(--font-family); }
    :host([hidden]) { display: none; }
    *, *::before, *::after { box-sizing: border-box; }
    .wl { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); min-width: 0; }
    .kick {
      display: inline-flex; align-items: center; gap: var(--space-2); flex: none; margin: 0;
      font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1rem; line-height: 1.2; color: var(--text-main);
    }
    .glyph { width: 32px; height: 32px; flex: none; overflow: visible; }
    .lv-stick { transform-box: view-box; transform-origin: 16px 21px; transform: rotate(var(--tilt, 0deg));
      transition: transform 420ms var(--ease-spring, cubic-bezier(0.34, 1.56, 0.64, 1)); }
    .lv-rod { stroke: var(--text-soft, var(--text-muted)); stroke-width: 3.2; stroke-linecap: round; fill: none; }
    .lv-ball { fill: var(--primary-color); stroke: color-mix(in srgb, var(--primary-color) 55%, var(--text-main)); stroke-width: 1.6; }
    .lv-hi { stroke: var(--on-primary); stroke-width: 1.4; stroke-linecap: round; fill: none; opacity: 0.7; }
    .lv-base { fill: var(--bg-panel); stroke: var(--border-color); stroke-width: 2; stroke-linejoin: round; }

    .track {
      position: relative; flex: 1 1 15rem; min-width: 0; display: grid;
      grid-template-columns: repeat(var(--n, 2), minmax(0, 1fr));
      padding: 4px; gap: 0; border-radius: var(--radius-pill, 999px);
      background: var(--bg-panel); border: var(--rule-w, 2px) solid var(--border-color);
      box-shadow: inset 0 3px 0 color-mix(in srgb, var(--text-main) 8%, transparent);
    }
    .knob {
      position: absolute; top: 4px; bottom: 8px; left: 4px;
      width: calc((100% - 8px) / var(--n, 2));
      transform: translateX(calc(var(--i, 0) * 100%));
      border-radius: var(--radius-pill, 999px);
      background: var(--primary-color);
      box-shadow: 0 4px 0 color-mix(in srgb, var(--primary-color) 62%, var(--text-main));
      transition: transform 420ms var(--ease-spring, cubic-bezier(0.34, 1.56, 0.64, 1));
      pointer-events: none;
    }
    .knob::after { /* one highlight along the top of the knob */
      content: ''; position: absolute; left: 24%; right: 24%; top: 3px; height: 3px; border-radius: 3px;
      background: color-mix(in srgb, var(--on-primary) 35%, transparent);
    }
    .knob.off { opacity: 0; }
    .opt {
      position: relative; z-index: 1; min-height: 44px; min-width: 0; margin: 0 0 4px; padding: 6px 10px;
      display: flex; align-items: center; justify-content: center; gap: 6px; text-align: center;
      font: inherit; font-family: var(--font-ui, inherit); font-weight: var(--fw-heavy); font-size: 0.98rem; line-height: 1.15;
      color: var(--text-muted); background: transparent; border: 0; border-radius: var(--radius-pill, 999px);
      cursor: pointer; overflow-wrap: break-word; hyphens: auto; transition: color 160ms ease-out;
    }
    .opt:hover:not([aria-checked='true']) { color: var(--text-main); }
    .opt[aria-checked='true'] { color: var(--on-primary); cursor: default; }
    .opt:focus-visible { outline: 3px solid var(--focus-ring, var(--primary-color)); outline-offset: 2px; }
    .dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: currentColor; opacity: 0.45; }
    .opt[aria-checked='true'] .dot { opacity: 1; box-shadow: 0 0 0 3px color-mix(in srgb, var(--on-primary) 30%, transparent); }
    :host([busy]) .opt { cursor: progress; }
    .pulse .knob { animation: wl-thud 420ms ease-out 180ms; }
    @keyframes wl-thud { 0%, 100% { box-shadow: 0 4px 0 color-mix(in srgb, var(--primary-color) 62%, var(--text-main)); }
      40% { box-shadow: 0 1px 0 color-mix(in srgb, var(--primary-color) 62%, var(--text-main)); } }
    :host([compact]) .kick { font-size: 0.9rem; }
    :host([compact]) .glyph { width: 26px; height: 26px; }
    :host([compact]) .track { flex-basis: 12rem; }
    :host([compact]) .opt { font-size: 0.9rem; padding: 4px 8px; }

    /* Strip: one line, so the scene it is joined to keeps its height. */
    :host([strip]) { container-type: inline-size; }
    :host([strip]) .wl { flex-wrap: nowrap; gap: var(--space-2); }
    :host([strip]) .kick { gap: 6px; font-size: 0.85rem; }
    :host([strip]) .glyph { width: 30px; height: 28px; }
    :host([strip]) .name { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
    :host([strip]) .track { flex: 1 1 0; padding: 2px; }
    :host([strip]) .knob { top: 2px; bottom: 5px; left: 2px; width: calc((100% - 4px) / var(--n, 2));
      box-shadow: 0 3px 0 color-mix(in srgb, var(--primary-color) 62%, var(--text-main)); }
    :host([strip]) .knob::after { display: none; }
    :host([strip]) .lv-base { fill: color-mix(in srgb, var(--text-main) 24%, var(--bg-panel)); stroke: var(--text-muted); }
    :host([strip]) .opt { display: block; margin: 0; padding: 2px 6px 5px; font-size: 0.875rem; hyphens: manual; }
    :host([strip]) .opt:focus-visible { outline-offset: 0; }
    :host([strip]) .dot { display: none; }
    @container (max-width: 250px) { /* a small floating window: the two stops take it all */
      :host([strip]) .kick { position: absolute; width: 1px; height: 1px; padding: 0; border: 0; overflow: hidden; clip-path: inset(50%); }
      :host([strip]) .opt, :host([strip][data-look]) .opt { padding-inline: 2px; font-size: 0.75rem; }
    }
    @container (max-width: 340px) { /* three or more worlds: whole words, not a glyph */
      :host([strip]) .wl.many .kick { position: absolute; width: 1px; height: 1px; padding: 0; border: 0; overflow: hidden; clip-path: inset(50%); }
      :host([strip]) .wl.many .opt, :host([strip][data-look]) .wl.many .opt { padding-inline: 2px; font-size: 0.8rem; }
    }
    @container (min-width: 480px) {
      :host([strip]) .name { position: static; width: auto; height: auto; overflow: visible; clip-path: none; }
    }

    /* Plain: a sober switch. Hairline track, flat navy knob, small-caps name, no lip, no spring. */
    :host([data-look='plain']) .kick {
      font-family: var(--font-ui, inherit); font-weight: 600; font-size: 0.78rem; letter-spacing: 0.12em;
      text-transform: uppercase; color: var(--text-soft, var(--text-muted));
    }
    :host([data-look='plain']) .glyph { width: 24px; height: 24px; }
    :host([data-look='plain']) .lv-ball { fill: none; stroke: currentColor; stroke-width: 2; }
    :host([data-look='plain']) .lv-rod { stroke: currentColor; stroke-width: 2; }
    :host([data-look='plain']) .lv-hi { display: none; }
    :host([data-look='plain']) .lv-base { fill: none; stroke: currentColor; stroke-width: 2; }
    :host([data-look='plain']) .lv-stick { transition: transform 200ms ease-out; }
    :host([data-look='plain']) .track {
      padding: 3px; border-radius: var(--radius-sm, 6px); border-width: 1px; box-shadow: none; background: var(--bg-surface);
    }
    :host([data-look='plain']) .knob {
      top: 3px; bottom: 3px; left: 3px; width: calc((100% - 6px) / var(--n, 2));
      border-radius: calc(var(--radius-sm, 6px) - 2px); box-shadow: none; transition: transform 200ms ease-out;
    }
    :host([data-look='plain']) .knob::after { display: none; }
    :host([data-look='plain']) .opt { margin: 0; border-radius: calc(var(--radius-sm, 6px) - 2px); font-weight: 600; }
    :host([data-look='plain']) .dot { display: none; }
    :host([data-look='plain']) .pulse .knob { animation: none; }
    :host([strip][data-look='plain']) .lv-base { fill: none; stroke: currentColor; }
    :host([strip][data-look='plain']) .glyph { width: 24px; height: 24px; }
    :host([strip][data-look='plain']) .track { padding: 2px; }
    :host([strip][data-look='plain']) .knob { top: 2px; bottom: 2px; left: 2px; box-shadow: none; }
    :host([strip][data-look='plain']) .opt { padding-block: 2px; line-height: 1.1; }

    /* Comic: paper and ink. A caption-box name, a print shadow, a gold knob that slams across. */
    :host([data-look='comic']) .kick {
      padding: 4px 10px; font-family: var(--comic-font-letter, inherit); font-weight: var(--fw-heavy); font-size: 0.85rem;
      letter-spacing: 0.06em; text-transform: uppercase;
      color: var(--comic-caption-ink); background: var(--comic-caption-fill);
      border: var(--comic-ink-w-thin, 2px) solid var(--comic-ink); border-radius: var(--radius-xs, 3px);
    }
    :host([data-look='comic']) .glyph { width: 22px; height: 22px; }
    :host([data-look='comic']) .lv-rod { stroke: var(--comic-ink); }
    :host([data-look='comic']) .lv-ball { fill: var(--comic-sfx-alt); stroke: var(--comic-ink); stroke-width: 2; }
    :host([data-look='comic']) .lv-base { fill: var(--comic-paper); stroke: var(--comic-ink); }
    :host([data-look='comic']) .lv-hi { display: none; }
    :host([data-look='comic']) .track {
      background: var(--comic-paper); border: var(--comic-ink-w, 3px) solid var(--comic-ink); border-radius: var(--radius-sm, 6px);
      box-shadow: 4px 5px 0 var(--comic-shadow);
    }
    :host([data-look='comic']) .knob {
      bottom: 4px; border-radius: 4px; background: var(--comic-sfx-fill);
      box-shadow: inset 0 0 0 var(--comic-ink-w-thin, 2px) var(--comic-ink);
      transition: transform 300ms var(--comic-spring, cubic-bezier(0.34, 1.56, 0.64, 1));
    }
    :host([data-look='comic']) .knob::after { display: none; }
    :host([data-look='comic']) .opt {
      margin: 0; border-radius: 4px; font-family: var(--comic-font-letter, inherit); text-transform: uppercase;
      font-size: 0.9rem; letter-spacing: 0; color: var(--comic-text-soft);
    }
    :host([data-look='comic']) .opt[aria-checked='true'] { color: var(--comic-caption-ink); }
    :host([data-look='comic']) .dot { display: none; }
    :host([strip][data-look='comic']) .kick { align-self: stretch; padding: 2px 6px; }
    :host([strip][data-look='comic']) .glyph { width: 24px; height: 24px; }
    :host([strip][data-look='comic']) .lv-rod, :host([strip][data-look='comic']) .lv-ball { stroke: var(--comic-caption-ink); }
    :host([strip][data-look='comic']) .lv-base { fill: var(--comic-caption-ink); stroke: var(--comic-caption-ink); }
    :host([strip][data-look='comic']) .track { border-width: var(--comic-ink-w-thin, 2px); box-shadow: 2px 2px 0 var(--comic-shadow); }
    :host([strip][data-look='comic']) .knob { bottom: 2px; box-shadow: inset 0 0 0 var(--comic-ink-w-thin, 2px) var(--comic-ink); }
    :host([strip][data-look='comic']) .opt { padding: 2px 4px; font-size: 0.84rem; }
    :host([data-look='comic']) .pulse .knob { animation: wl-slam 300ms ease-out 140ms; }
    @keyframes wl-slam { 0%, 100% { scale: 1; } 40% { scale: 1.06 0.9; } }

    @media (prefers-reduced-motion: reduce) {
      .knob, .lv-stick, :host([data-look]) .knob, :host([data-look]) .lv-stick { transition: none; }
      .pulse .knob, :host([data-look]) .pulse .knob { animation: none; }
    }
  `;

  constructor() {
    super();
    this.worlds = [];
    this.value = null;
    this.label = '';
    this.compact = false;
    this.strip = false;
    this.busy = false;
    this.look = docLook();
    this._pulse = false;
    this._onLook = () => this._setLook(docLook());
  }

  connectedCallback() {
    super.connectedCallback();
    this._setLook(docLook());
    EventBus.on('look:changed', this._onLook);
  }

  disconnectedCallback() {
    EventBus.off('look:changed', this._onLook);
    super.disconnectedCallback();
  }

  _setLook(look) {
    this.look = look;
    if (this.getAttribute('data-look') !== look) this.setAttribute('data-look', look);
  }

  willUpdate(changed) {
    if (changed.has('value') && changed.get('value') != null && !reduced()) this._pulse = true;
  }

  updated() {
    if (this._pulse) { this._pulse = false; setTimeout(() => this.renderRoot?.querySelector('.wl')?.classList.remove('pulse'), 800); }
  }

  /** Focus lands on the lit stop (the group's one tab stop). */
  focus(options) { this.renderRoot?.querySelector('.opt[tabindex="0"]')?.focus(options); }

  _index() { return (this.worlds || []).findIndex((w) => w.id === this.value); }

  _pick(id, focus = false) {
    if (this.busy || !id) return;
    if (focus) this.updateComplete.then(() => this.renderRoot?.querySelector(`[data-id="${CSS.escape(id)}"]`)?.focus());
    if (id === this.value) return;
    this.dispatchEvent(new CustomEvent('world-pick', { detail: { world: id, from: this.value ?? null }, bubbles: true }));
  }

  _key(e) {
    const ws = this.worlds || [];
    if (!ws.length) return;
    const cur = Math.max(0, ws.findIndex((w) => w.id === e.target?.dataset?.id));
    let to = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') to = (cur + 1) % ws.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') to = (cur - 1 + ws.length) % ws.length;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = ws.length - 1;
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this._pick(ws[cur].id); return; }
    if (to == null) return;
    e.preventDefault();
    this._pick(ws[to].id, true);
  }

  render() {
    const ws = Array.isArray(this.worlds) ? this.worlds : [];
    if (ws.length < 2) return nothing;
    const i = this._index();
    const n = ws.length;
    const tilt = i < 0 ? 0 : n === 1 ? 0 : -28 + (56 * i) / (n - 1);
    const name = this.label || (this.look === 'plain' ? 'Model' : this.look === 'comic' ? 'Worlds' : 'Switch the world');
    const focusIdx = i < 0 ? 0 : i;
    return html`
      <div class="wl ${this._pulse ? 'pulse' : ''} ${n > 2 ? 'many' : ''}">
        <p class="kick" id="wl-name" style="--tilt:${tilt}deg">
          <svg class="glyph" viewBox="0 0 32 30" aria-hidden="true" focusable="false">${leverGlyph}</svg><span class="name">${name}</span>
        </p>
        <div class="track" role="radiogroup" aria-labelledby="wl-name" aria-busy=${this.busy ? 'true' : 'false'}
             style="--n:${n};--i:${Math.max(0, i)}" @keydown=${(e) => this._key(e)}>
          <span class="knob ${i < 0 ? 'off' : ''}" aria-hidden="true"></span>
          ${ws.map((w, k) => html`
            <button type="button" class="opt" role="radio" data-id=${w.id}
                    aria-checked=${k === i ? 'true' : 'false'} tabindex=${k === focusIdx ? '0' : '-1'}
                    @click=${() => this._pick(w.id)}><span class="dot" aria-hidden="true"></span>${w.label}</button>`)}
        </div>
      </div>`;
  }
}

if (!customElements.get('world-lever')) customElements.define('world-lever', WorldLever);
