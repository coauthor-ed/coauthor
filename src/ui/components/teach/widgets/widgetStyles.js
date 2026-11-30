import { css } from 'lit';

/**
 * Teach write-your-own widgets (spec 4.2): shared look. Adult parent-area
 * style (teachStyles), tokens only, text >= 14px, every control >= 44px.
 * Each widget renders its own label, hint, example and field error so the
 * error is tied to the control (aria-describedby works inside one root).
 */
export const widgetStyles = css`
  :host { display: block; font-size: 1rem; color: var(--text-main); }
  .w { display: grid; gap: 8px; }
  .w-label { font-weight: var(--fw-strong); font-size: 0.9375rem; }
  .w-help { margin: 0; color: var(--text-muted); font-size: 0.875rem; line-height: 1.45; }
  .w-ex { margin: 0; color: var(--text-muted); font-size: 0.875rem; line-height: 1.45; font-style: italic; overflow-wrap: anywhere; }
  .w-err { margin: 0; padding: 8px 12px; border-radius: var(--radius-sm); background: var(--error-bg); color: var(--error-text); font-size: 0.9375rem; line-height: 1.45; }
  .w-count { justify-self: end; color: var(--text-muted); font-size: 0.875rem; }
  .w-count.over { color: var(--error-text); font-weight: var(--fw-strong); }
  input[type='text'], textarea {
    font: inherit; font-size: 1rem; min-height: 44px; padding: 10px 12px; width: 100%; box-sizing: border-box;
    border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-sm);
    background: var(--bg-base); color: var(--text-main);
  }
  textarea { resize: vertical; line-height: 1.45; }
  input::placeholder, textarea::placeholder { color: var(--text-muted); opacity: 0.8; }
  [aria-invalid='true'] { border-color: var(--error-text); }
  input:focus-visible, textarea:focus-visible, button:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }
  .rows { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
  .row { display: flex; gap: 8px; align-items: center; }
  .row > input[type='text'] { flex: 1 1 auto; min-width: 0; }
  .icon-btn { flex: none; width: 44px; height: 44px; padding: 0; display: inline-grid; place-items: center; border: var(--rule-w) solid transparent; border-radius: var(--radius-sm); background: none; color: var(--text-muted); cursor: pointer; }
  .icon-btn:hover { color: var(--error-text); background: var(--bg-panel); }
  .icon-btn svg { width: 20px; height: 20px; }
  .add-btn {
    justify-self: start; min-height: 44px; padding: 0 14px; display: inline-flex; gap: 6px; align-items: center;
    border: var(--rule-w) dashed var(--border-color); border-radius: var(--radius-sm); background: none;
    color: var(--primary-text); font: inherit; font-size: 0.9375rem; font-weight: var(--fw-strong); cursor: pointer;
  }
  .add-btn svg { width: 18px; height: 18px; }
  .add-btn:hover { background: var(--bg-panel); }
  .sub { font-size: 0.875rem; color: var(--text-muted); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
`;

/** The field's own label in plain words. */
export const labelOf = (f) => (f && f.label && f.label.en ? String(f.label.en) : (f && f.key) || '');

/** Fire the one event every widget fires: 'value-change' { key, value } (not composed; the form listens on the element). */
export function emitValue(el, value) {
  el.dispatchEvent(new CustomEvent('value-change', { detail: { key: el.field && el.field.key, value } }));
}

/** Common Lit properties of every widget. */
export const widgetProps = {
  field: { attribute: false },
  value: { attribute: false },
  example: { attribute: false },
  error: { type: String },
};

let seq = 0;
/** A per-instance id prefix for label/aria wiring inside one shadow root. */
export const nextId = (p) => `${p}${++seq}`;
