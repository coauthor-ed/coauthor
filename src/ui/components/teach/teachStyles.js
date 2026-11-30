import { css } from 'lit';

/**
 * Teach (P-141 WP3): the adult parent-area language (ui-ux-design-system
 * 1.2-1.3, parentStyles.js), not the Quill student look: flat cards with the
 * hairline rule and lip, quiet type, no bounce. Every size here keeps text at
 * 14px or more and every control at 44px or more (phone use). Tokens only.
 * Used with btn3dStyles + parentStyles; this sheet comes last and wins.
 */
export const teachStyles = css`
  :host { font-size: 1rem; }
  .row-meta, .lede, .chip, .link-btn, .muted-note, .empty { font-size: 0.875rem; }
  .row-title { font-size: 1rem; }
  .kicker { font-size: 0.875rem; letter-spacing: 0.08em; }
  .btn-3d { min-height: 44px; }
  .btn-3d svg, .link-btn svg { width: 18px; height: 18px; flex: none; }
  .link-btn { min-width: 44px; justify-content: center; }
  .link-btn[disabled], .btn-3d[disabled] { opacity: 0.55; cursor: default; }
  .link-btn.primary { color: var(--primary-text); border-color: var(--primary-color); }

  .actions { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; }
  .actions.end { justify-content: flex-end; }
  .grow { flex: 1 1 auto; }

  label.field { display: grid; gap: 6px; font-weight: var(--fw-strong); font-size: 0.9375rem; }
  .field-note { font-weight: normal; color: var(--text-muted); font-size: 0.875rem; }
  input[type='text'], input[type='password'], input[type='number'], select, textarea {
    font: inherit;
    font-size: 1rem;
    min-height: 44px;
    padding: 10px 12px;
    border: var(--rule-w) solid var(--border-color);
    border-radius: var(--radius-sm);
    background: var(--bg-base);
    color: var(--text-main);
    width: 100%;
    box-sizing: border-box;
  }
  textarea { min-height: 120px; resize: vertical; line-height: 1.45; }
  input:focus-visible, select:focus-visible, textarea:focus-visible, button:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset); }

  .chips { display: flex; flex-wrap: wrap; gap: var(--space-2); }
  button.chip {
    min-height: 44px;
    padding: 0 14px;
    border: var(--rule-w) solid var(--border-color);
    background: var(--bg-surface);
    color: var(--text-main);
    font: inherit;
    font-size: 0.875rem;
    font-weight: var(--fw-strong);
    cursor: pointer;
  }
  button.chip[aria-pressed='true'] { background: var(--primary-light); color: var(--primary-text); border-color: var(--primary-color); }

  .chip.draft { background: var(--warn-bg); color: var(--warn-text); }
  .chip.sent { background: var(--success-bg); color: var(--success-text); }

  .error-list { margin: var(--space-3) 0 0; padding: var(--space-3) var(--space-4); border-radius: var(--radius-sm); background: var(--error-bg); color: var(--error-text); font-size: 0.9375rem; line-height: 1.45; }
  .error-list ul { margin: 0; padding-left: 1.2em; }
  .status-line { min-height: 1.4em; margin: var(--space-2) 0 0; font-size: 0.875rem; color: var(--text-muted); }

  /* Modal (view-by-default / edit-via-modal, ui-ux-design-system 4): a native
     dialog in this shadow root. A centred card on a desktop, the whole
     screen on a phone. */
  dialog.modal {
    width: min(720px, calc(100vw - 32px));
    max-height: calc(100vh - 48px);
    padding: 0;
    border: var(--rule-w) solid var(--border-color);
    border-radius: var(--radius-lg);
    background: var(--bg-surface);
    color: var(--text-main);
    box-shadow: var(--shadow-lg);
    overflow: hidden;
  }
  dialog.modal[open] { display: flex; flex-direction: column; }
  dialog.modal::backdrop { background: var(--scrim); }
  .modal-head { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-4) var(--space-5); border-bottom: 1px solid var(--border-color); }
  .modal-head h2 { flex: 1; font-size: 1.15rem; }
  .modal-body { padding: var(--space-4) var(--space-5); overflow: auto; flex: 1 1 auto; }
  .modal-foot { display: flex; flex-wrap: wrap; gap: var(--space-2); justify-content: flex-end; align-items: center; padding: var(--space-3) var(--space-5); border-top: 1px solid var(--border-color); background: var(--bg-panel); }
  .icon-only { width: 44px; height: 44px; padding: 0; display: inline-grid; place-items: center; border: var(--rule-w) solid transparent; border-radius: var(--radius-sm); background: none; color: var(--text-muted); cursor: pointer; }
  .icon-only:hover { color: var(--text-main); background: var(--bg-panel); }
  .icon-only svg { width: 20px; height: 20px; }

  @media (max-width: 600px) {
    dialog.modal { width: 100vw; max-width: 100vw; height: 100dvh; max-height: 100dvh; border-radius: 0; border: 0; margin: 0; }
    .modal-head, .modal-body, .modal-foot { padding-left: var(--space-4); padding-right: var(--space-4); }
    .modal-foot .btn-3d { flex: 1 1 auto; }
  }
`;
