/**
 * styles.js — Theme-tokenized Lit CSS styles for `socratic-tutor@1`.
 *
 * Strictly uses CSS custom properties from `src/ui/theme.css` (zero hardcoded
 * hex/rgb/rgba colors — Invariant 9). Responsive across desktop, tablet, and
 * 390px mobile viewports, with >= 44px tap targets and reduced-motion support.
 */

import { css } from 'lit';

export const socraticTutorStyles = css`
  :host {
    display: block;
    width: 100%;
    box-sizing: border-box;
    color: var(--text-main);
    font-family: var(--font-family);
    font-size: 1rem;
    line-height: 1.5;
  }

  .st-shell {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    max-width: 1080px;
    margin: 0 auto;
    padding: var(--space-4);
    background: var(--bg-panel);
    border-radius: var(--radius-lg);
    border: var(--rule-w) solid var(--border-color);
    box-sizing: border-box;
  }

  .st-shell.is-drawer {
    margin-top: var(--space-4);
    border-color: var(--primary-color);
    background: var(--bg-surface);
    box-shadow: var(--card-shadow);
  }

  /* ---- Turn Feedback Banner ---- */
  .st-feedback-card {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px 14px;
    border-radius: var(--radius-md);
    border: var(--rule-w) solid var(--border-color);
    background: var(--bg-surface);
    font-size: 0.94rem;
    line-height: 1.45;
  }

  .st-feedback-card.is-correct {
    border-color: var(--success-color, var(--accent-green, var(--primary-color)));
    background: var(--success-bg, var(--info-bg));
    color: var(--text-main);
  }

  .st-feedback-card.is-incorrect {
    border-color: var(--warning-color, var(--accent-amber, var(--primary-color)));
    background: var(--warning-bg, var(--bg-panel-2));
    color: var(--text-main);
  }

  .st-feedback-card.is-info {
    border-color: var(--accent-blue, var(--primary-color));
    background: var(--info-bg, var(--bg-surface));
    color: var(--text-main);
  }

  .st-feedback-card.is-error {
    border-color: var(--danger-color, var(--error-color, var(--border-color)));
    background: var(--danger-bg, var(--bg-panel-2));
    color: var(--text-main);
  }

  .st-feedback-title {
    margin: 0;
    font-weight: var(--fw-heavy);
    font-size: 0.95rem;
  }

  .st-feedback-body {
    margin: 0;
    color: var(--text-main);
  }

  .st-rubric-list {
    list-style: none;
    margin: 6px 0 0;
    padding: 6px 0 0;
    border-top: 1px solid color-mix(in srgb, currentColor 18%, transparent);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .st-rubric-item {
    display: flex;
    align-items: baseline;
    gap: 8px;
    font-size: var(--fs-sm);
    line-height: 1.4;
    color: var(--text-main);
  }

  .st-rubric-icon {
    flex-shrink: 0;
    font-weight: 700;
    width: 14px;
    text-align: center;
  }

  .st-rubric-item.is-addressed .st-rubric-icon {
    color: var(--success-text);
  }

  .st-rubric-item.is-partial .st-rubric-icon {
    color: var(--warn-text);
  }

  .st-rubric-item.is-missing .st-rubric-icon {
    opacity: 0.7;
  }

  .st-rubric-probe {
    opacity: 0.85;
  }

  .st-ascii-details {
    margin-top: var(--space-2);
    border-top: 1px dashed var(--border-color);
    padding-top: var(--space-2);
  }

  .st-ascii-details > summary {
    cursor: pointer;
    font-size: 0.85rem;
    font-weight: var(--fw-strong);
    color: var(--text-muted);
    user-select: none;
  }

  .st-wb-companion {
    margin-bottom: var(--space-3);
  }

  .st-workbench-card.is-companion {
    padding: var(--space-2);
    gap: var(--space-2);
  }

  .st-workbench-card .st-wb-sim-host {
    max-width: 680px;
    margin: 0 auto;
    width: 100%;
  }

  /* ---- Header & Badges ---- */
  .st-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--space-2);
    padding-bottom: var(--space-2);
    border-bottom: 1px solid var(--border-color);
  }

  .st-header-left {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
    min-width: 0;
  }

  .st-mode-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 12px;
    border-radius: var(--radius-pill);
    font-size: 0.82rem;
    font-weight: var(--fw-heavy);
    letter-spacing: 0.03em;
    text-transform: uppercase;
    background: var(--primary-light);
    color: var(--primary-text);
    border: 1px solid var(--primary-color);
  }

  .st-mode-badge.is-mastery {
    background: var(--info-bg);
    color: var(--info-text);
    border-color: var(--accent-blue);
  }

  .st-title {
    margin: 0;
    font-size: 1rem;
    font-weight: var(--fw-heavy);
    color: var(--text-main);
  }

  .st-header-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .st-pill-btn {
    min-height: 44px;
    padding: 6px 14px;
    border-radius: var(--radius-md);
    border: var(--rule-w) solid var(--border-color);
    background: var(--bg-surface);
    color: var(--text-main);
    font-family: inherit;
    font-size: 0.88rem;
    font-weight: var(--fw-strong);
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .st-pill-btn:hover:not(:disabled) {
    border-color: var(--border-hover);
    background: var(--bg-panel-2);
  }

  .st-pill-btn[aria-expanded="true"],
  .st-pill-btn[aria-pressed="true"] {
    border-color: var(--primary-color);
    background: var(--primary-light);
    color: var(--primary-text);
  }

  .st-pill-btn:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .st-pill-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .st-deferred-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border-radius: var(--radius-pill);
    background: var(--info-bg);
    color: var(--info-text);
    border: 1px solid var(--accent-teal);
    font-size: 0.84rem;
    font-weight: var(--fw-strong);
  }

  /* ---- Detour Breadcrumb ---- */
  .st-breadcrumb {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--info-bg);
    border-left: 4px solid var(--accent-teal);
    color: var(--text-main);
    font-size: 0.9rem;
    font-weight: var(--fw-strong);
  }

  /* ---- Callouts: Temporary Working Model (calm neutral/teal, NEVER red) ---- */
  .st-twm-card {
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--info-bg);
    border: var(--rule-w) solid var(--accent-teal);
    border-left: 5px solid var(--accent-teal);
    color: var(--text-main);
  }

  .st-twm-kicker {
    margin: 0 0 4px;
    font-size: 0.78rem;
    font-weight: var(--fw-heavy);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--accent-teal);
  }

  .st-twm-body {
    margin: 0;
    font-size: 0.95rem;
    line-height: 1.5;
    color: var(--text-main);
  }

  /* ---- Edge-Case Twist Positive Challenge Card ---- */
  .st-twist-card {
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--success-bg);
    border: var(--rule-w) solid var(--success-text);
    border-left: 5px solid var(--accent-teal);
    color: var(--success-text);
    font-weight: var(--fw-heavy);
    font-size: 0.96rem;
  }

  /* ---- Unwind Bridge / Hint / Feedback Banners ---- */
  .st-bridge-banner {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--primary-light);
    border-left: 4px solid var(--primary-color);
    color: var(--text-main);
    font-size: 0.94rem;
    font-weight: var(--fw-strong);
  }

  .st-hint-card {
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--warn-bg);
    border: var(--rule-w) solid var(--warn-text);
    color: var(--text-main);
    font-size: 0.94rem;
  }

  .st-hint-kicker {
    margin: 0 0 4px;
    font-size: 0.78rem;
    font-weight: var(--fw-heavy);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--warn-text);
  }

  .st-direct-card {
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--bg-surface);
    border: var(--rule-w) solid var(--primary-color);
    border-left: 5px solid var(--primary-color);
    color: var(--text-main);
  }

  .st-direct-kicker {
    margin: 0 0 6px;
    font-size: 0.78rem;
    font-weight: var(--fw-heavy);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--primary-text);
  }

  /* ---- Skill Progress Drawer (0–5) ---- */
  .st-skill-drawer {
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--bg-surface);
    border: var(--rule-w) solid var(--border-color);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .st-skill-list {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .st-skill-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    padding: var(--space-2);
    border-radius: var(--radius-sm);
    background: var(--bg-panel);
    border: 1px solid var(--border-color);
  }

  .st-skill-name {
    font-weight: var(--fw-strong);
    font-size: 0.92rem;
    color: var(--text-main);
    flex: 1 1 200px;
  }

  .st-skill-meter {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .st-pip {
    width: 16px;
    height: 10px;
    border-radius: 3px;
    background: var(--bg-panel-2);
    border: 1px solid var(--border-color);
  }

  .st-pip.filled {
    background: var(--accent-teal);
    border-color: var(--accent-teal);
  }

  .st-skill-level-text {
    font-size: 0.82rem;
    font-weight: var(--fw-strong);
    color: var(--text-muted);
    min-width: 96px;
    text-align: right;
  }

  .st-ascii-box {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--bg-sunken);
    border: 1px solid var(--border-color);
    font-family: var(--fig-font-mono);
    font-size: 0.82rem;
    line-height: 1.45;
    overflow-x: auto;
    color: var(--text-main);
  }

  .st-state-tools {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding-top: var(--space-2);
    border-top: 1px solid var(--border-color);
  }

  .st-state-row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    align-items: center;
  }

  .st-state-textarea {
    width: 100%;
    min-height: 76px;
    padding: var(--space-2);
    border-radius: var(--radius-sm);
    border: var(--rule-w) solid var(--border-color);
    background: var(--bg-surface);
    color: var(--text-main);
    font-family: var(--fig-font-mono);
    font-size: 0.82rem;
    box-sizing: border-box;
  }

  /* ---- WorkbenchHost & Declarative Sandbox Card ---- */
  .st-workbench-card {
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--bg-surface);
    border: var(--rule-w) solid var(--border-color);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .st-wb-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .st-wb-title {
    margin: 0;
    font-size: 0.92rem;
    font-weight: var(--fw-heavy);
    color: var(--text-soft);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  .st-boundaries-note {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--bg-panel);
    border: 1px solid var(--border-color);
    border-left: 4px solid var(--info-text);
    font-size: 0.86rem;
    color: var(--text-soft);
    line-height: 1.45;
  }

  .st-boundaries-label {
    font-weight: var(--fw-heavy);
    color: var(--info-text);
    margin-right: 6px;
  }

  .st-wb-controls {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .st-wb-control-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2);
    border-radius: var(--radius-sm);
    background: var(--bg-panel);
    border: 1px solid var(--border-color);
  }

  .st-wb-control-row.is-locked {
    opacity: 0.72;
    border-style: dashed;
  }

  .st-wb-ctrl-label {
    font-size: 0.9rem;
    font-weight: var(--fw-strong);
    color: var(--text-main);
    min-width: 120px;
  }

  .st-wb-locked-pill {
    font-size: 0.78rem;
    font-weight: var(--fw-strong);
    padding: 3px 8px;
    border-radius: var(--radius-pill);
    background: var(--bg-panel-2);
    color: var(--text-muted);
    border: 1px solid var(--border-color);
  }

  .st-wb-seg {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .st-wb-seg-btn {
    min-height: 44px;
    padding: 8px 14px;
    border-radius: var(--radius-sm);
    border: var(--rule-w) solid var(--border-color);
    background: var(--bg-surface);
    color: var(--text-main);
    font-family: inherit;
    font-size: 0.9rem;
    font-weight: var(--fw-strong);
    cursor: pointer;
  }

  .st-wb-seg-btn[aria-pressed="true"] {
    background: var(--primary-color);
    border-color: var(--primary-color);
    color: var(--on-primary);
  }

  .st-wb-seg-btn:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .st-wb-obs-readout {
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--primary-light);
    border: 1px solid var(--primary-color);
    color: var(--text-main);
    font-size: 0.94rem;
    line-height: 1.45;
  }

  .st-wb-reqs {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .st-wb-req-chip {
    font-size: 0.84rem;
    font-weight: var(--fw-strong);
    padding: 4px 10px;
    border-radius: var(--radius-pill);
    background: var(--bg-panel);
    color: var(--text-soft);
    border: 1px dashed var(--border-color);
  }

  .st-wb-req-chip.is-done {
    background: var(--success-bg);
    color: var(--success-text);
    border-style: solid;
    border-color: var(--success-text);
  }

  .st-wb-sim-host {
    width: 100%;
    min-height: 0;
    line-height: 0;
    border-radius: var(--radius-sm);
    overflow: hidden;
    background: transparent;
    border: 1px solid var(--border-color);
  }

  @media (max-width: 640px) {
    .st-workbench-card {
      padding: var(--space-2) 6px;
    }
    .st-workbench-card.is-companion {
      padding: 0;
      border: none;
      background: transparent;
    }
  }

  /* ---- Prompt & Turn Interactions ---- */
  .st-turn-card {
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--bg-surface);
    border: var(--rule-w) solid var(--border-color);
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
  }

  .st-prompt-text {
    margin: 0;
    font-size: var(--fs-stem);
    font-weight: var(--fw-strong);
    line-height: 1.45;
    color: var(--text-main);
  }

  .st-options {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .st-choice-btn {
    width: 100%;
    min-height: 44px;
    padding: 12px 16px;
    text-align: left;
    border-radius: var(--radius-md);
    border: var(--rule-w) solid var(--border-color);
    background: var(--bg-surface);
    color: var(--text-main);
    font-family: inherit;
    font-size: 0.96rem;
    line-height: 1.4;
    cursor: pointer;
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  .st-choice-btn:hover:not(:disabled) {
    border-color: var(--primary-color);
    background: var(--bg-panel);
  }

  .st-choice-btn.is-selected {
    border-color: var(--primary-color);
    background: var(--primary-light);
    font-weight: var(--fw-strong);
  }

  .st-choice-btn.is-dont-know {
    border-style: dashed;
    background: var(--bg-base);
    color: var(--text-soft);
  }

  .st-choice-btn:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .st-choice-key {
    flex: none;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    border: var(--rule-w) solid var(--border-color);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 0.84rem;
    font-weight: var(--fw-heavy);
    background: var(--bg-panel);
    color: var(--text-soft);
  }

  .st-choice-btn.is-selected .st-choice-key {
    background: var(--primary-color);
    border-color: var(--primary-color);
    color: var(--on-primary);
  }

  /* ---- Free-Text (semantic-socratic@1) ---- */
  .st-textarea {
    width: 100%;
    min-height: 112px;
    padding: 12px 14px;
    border-radius: var(--radius-md);
    border: var(--rule-w-bold) solid var(--border-color);
    background: var(--bg-surface);
    color: var(--text-main);
    font-family: inherit;
    font-size: 0.98rem;
    line-height: 1.5;
    resize: vertical;
    box-sizing: border-box;
  }

  .st-textarea:focus {
    outline: none;
    border-color: var(--primary-color);
  }

  .st-math-bar {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .st-checking-pill {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 6px 12px;
    border-radius: var(--radius-pill);
    background: var(--info-bg);
    color: var(--info-text);
    font-size: 0.88rem;
    font-weight: var(--fw-strong);
  }

  /* ---- Order & Numeric Inputs ---- */
  .st-order-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .st-order-row {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: 8px 12px;
    border-radius: var(--radius-md);
    border: var(--rule-w) solid var(--border-color);
    background: var(--bg-panel);
  }

  .st-order-text {
    flex: 1 1 auto;
    min-width: 0;
  }

  .st-icon-btn {
    min-width: 44px;
    min-height: 44px;
    border-radius: var(--radius-sm);
    border: var(--rule-w) solid var(--border-color);
    background: var(--bg-surface);
    color: var(--text-main);
    font-family: inherit;
    font-size: 1rem;
    font-weight: var(--fw-heavy);
    cursor: pointer;
  }

  .st-icon-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }

  .st-numeric-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .st-numeric-input {
    min-height: 44px;
    min-width: 150px;
    padding: 8px 14px;
    border-radius: var(--radius-md);
    border: var(--rule-w-bold) solid var(--border-color);
    background: var(--bg-surface);
    color: var(--text-main);
    font-family: inherit;
    font-size: 1rem;
  }

  /* ---- Formal Explanation Builder Side-by-Side Card ---- */
  .st-formal-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--bg-panel);
    border: var(--rule-w) solid var(--accent-teal);
  }

  .st-formal-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
  }

  @media (min-width: 720px) {
    .st-formal-grid {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
    }
  }

  .st-formal-col {
    padding: var(--space-3);
    border-radius: var(--radius-sm);
    background: var(--bg-surface);
    border: 1px solid var(--border-color);
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .st-formal-col-head {
    margin: 0;
    font-size: 0.85rem;
    font-weight: var(--fw-heavy);
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--text-soft);
  }

  .st-formal-quote {
    margin: 0;
    padding: var(--space-2);
    border-radius: var(--radius-xs);
    background: var(--success-bg);
    color: var(--text-main);
    border-left: 3px solid var(--success-text);
    font-size: 0.92rem;
  }

  .st-formal-check {
    color: var(--success-text);
    font-weight: var(--fw-heavy);
    margin-right: 6px;
  }

  .st-formal-point-label {
    font-size: 0.84rem;
    font-weight: var(--fw-heavy);
    color: var(--text-muted);
    margin: 0;
  }

  /* ---- Primary Actions & Zero-Shame Agency Bar ---- */
  .st-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .st-primary-btn {
    min-height: 44px;
    padding: 10px 20px;
    border-radius: var(--radius-md);
    border: var(--rule-w) solid var(--primary-color);
    background: var(--primary-color);
    color: var(--on-primary);
    font-family: inherit;
    font-size: 0.95rem;
    font-weight: var(--fw-heavy);
    cursor: pointer;
  }

  .st-primary-btn:hover:not(:disabled) {
    background: var(--primary-hover);
    border-color: var(--primary-hover);
  }

  .st-primary-btn:disabled {
    background: var(--bg-panel-2);
    border-color: var(--border-color);
    color: var(--text-muted);
    opacity: 1;
    cursor: not-allowed;
  }

  .st-primary-btn:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .st-agency-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    padding-top: var(--space-2);
    border-top: 1px solid var(--border-color);
  }

  .st-agency-btn {
    min-height: 44px;
    padding: 8px 14px;
    border-radius: var(--radius-md);
    border: var(--rule-w) dashed var(--border-color);
    background: var(--bg-surface);
    color: var(--text-soft);
    font-family: inherit;
    font-size: 0.88rem;
    font-weight: var(--fw-strong);
    cursor: pointer;
  }

  .st-agency-btn:hover:not(:disabled) {
    border-color: var(--border-hover);
    color: var(--text-main);
    background: var(--bg-panel-2);
  }

  .st-agency-btn[aria-pressed="true"] {
    border-style: solid;
    border-color: var(--primary-color);
    background: var(--primary-light);
    color: var(--primary-text);
  }

  .st-agency-btn:focus-visible {
    outline: var(--focus-ring);
    outline-offset: var(--focus-ring-offset);
  }

  .st-complete-card {
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--success-bg);
    border: var(--rule-w) solid var(--success-text);
    color: var(--text-main);
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .st-error-card {
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: var(--bg-surface);
    border: var(--rule-w) solid var(--border-color);
    color: var(--text-main);
  }

  @media (max-width: 600px) {
    .st-shell {
      padding: var(--space-3);
    }
  }
  @media (max-height: 500px) and (orientation: landscape) {
    .st-wb-sim-host canvas {
      max-height: calc(100svh - var(--lesson-sticky-header-h, 0px) - var(--lesson-chrome-bottom, 0px) - 96px);
      width: auto !important;
      max-width: 100%;
      margin: 0 auto;
    }
  }
  .st-turn-card.st-turn-split {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-3);
    align-items: start;
  }

  .st-turn-split-main {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    min-width: 0;
  }
`;
