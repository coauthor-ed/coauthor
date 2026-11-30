/**
 * predict-grid@1 - "what does each model predict?" (Q-135c S3).
 *
 * A grid: columns are models or rules (Thomson atom / Rutherford atom; rule A / rule B /
 * no rule), rows are situations, every cell is one shared outcome. The learner fills
 * every cell (row-major tap order; a palette of outcomes under the grid; keyboard:
 * arrows move, 1-5 pick), then Check. The logic is pure, in core/metacog/predictGrid.js
 * (item and response shapes in its header); this file only draws and wires it.
 *
 *   reveal "worlds"  after Check, each column in turn: worldTurn on this item's own sim
 *                    frame, scene.setWorld(column.world, { source: 'grid' }), the scene's
 *                    fire button pressed through onControlChange, then that column's cells
 *                    are marked. Columns without a world the scene has are marked at once.
 *   reveal "cells"   cell by cell, row-major.
 *   skin "showdown"  then "Who called it?": one round per row, the observed outcome, the
 *                    columns that predicted it win the round, a scoreboard of wins. The
 *                    learner is the referee: their score is the accuracy of their calls.
 *                    Quill + comic: SimFigure people for columns with `cast`; plain: a
 *                    sober ledger table, all at once, no rounds and no score words.
 *   confidence       one <stake-chip> per column (as built), before Check.
 *   assess           (a test host or hideHints) cells + confidence only: no worlds, no
 *                    showdown, no figures, no animation; score unchanged.
 *
 * Events (lesson ctx only; no ctx or previewOnly: nothing is written), first Check only:
 *   confidence  logStake per staked column: correct = that column all right, ids carry columnId
 *   grid        { questionId, right, total, columns: [{ columnId, right, total, confidence? }] }
 *   world       { questionId, world, from, via: 'grid' } per column play (and per "See again")
 */
import { html, css, svg, nothing } from 'lit';
import { QuestionBase } from '../../../../core/components/QuestionBase.js';
import { EventBus } from '../../../../core/EventBus.js';
import { A11yAnnouncer } from '../../../../core/A11yAnnouncer.js';
import { hasWorld } from '../../../../simulations/base/SceneWorlds.js';
import { worldTurn } from '../../../../core/components/thinking/worldTurn.js';
import { btn3dStyles, feedbackAnimStyles } from '../../../../ui/sharedStyles.js';
import '../../../../ui/components/MarkdownRenderer.js';
import {
  normalise, featuresOf, cellsOf, rowOutcomes, setCell, cellValue, isComplete, nextEmpty, moveIndex, filledCount,
  responseOf, restoreResponse, score, showdown, tallyAfter, fireControlOf, worldPlan, gridStakes, gridEvent, worldEvent,
  columnResults, text as t, REVEALS, SKINS, showdownMode, SHOWDOWN_COPY,
} from '../../../../core/metacog/predictGrid.js';
import { tr } from '../../../../core/i18nProvider.js';

const reduced = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const key = (col, row) => `${col}|${row}`;

// Outcome markers: colour AND shape, so colour is never the only cue.
const SHAPES = [
  svg`<circle cx="8" cy="8" r="5.6"/>`,
  svg`<path d="M8 1.8 14.2 8 8 14.2 1.8 8Z"/>`,
  svg`<rect x="2.6" y="2.6" width="10.8" height="10.8" rx="2"/>`,
  svg`<path d="M8 2 14.4 13.4H1.6Z"/>`,
  svg`<path d="M4.6 2.2h6.8L14.8 8l-3.4 5.8H4.6L1.2 8Z"/>`,
];
const mark = (i) => svg`<svg class="pg-mark o${i % 5}" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${SHAPES[i % 5]}</svg>`;
const icTick = svg`<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4.5 10.5 8.3 14 15.5 6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const icCross = svg`<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M6 6l8 8M14 6l-8 8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>`;
const icPlay = svg`<svg viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M7 4.8v10.4l8.2-5.2Z" fill="currentColor"/></svg>`;

let castMod = null;
const loadCast = () => (castMod ||= import('./castFigure.js').catch((e) => { console.warn('[predict-grid] cast', e); return null; }));

export class PredictGrid extends QuestionBase {
  static properties = {
    _cells: { state: true },
    _conf: { state: true },
    _active: { state: true },
    _shown: { state: true },
    _phase: { state: true },
    _playing: { state: true },
    _round: { state: true },
  };

  static styles = [btn3dStyles, feedbackAnimStyles, QuestionBase.styles, css`
    :host { --pg-gap: var(--space-2); }
    .pg-wrap { flex: 1 1 100%; min-width: 0; container-type: inline-size; }
    .pg {
      display: grid; gap: var(--pg-gap);
      grid-template-columns: minmax(8.5rem, 1.25fr) repeat(var(--pg-cols), minmax(0, 1fr));
      align-items: stretch;
    }
    .pg-row { display: contents; }
    .pg-corner { align-self: end; padding: 0 var(--space-1) var(--space-1); color: var(--text-muted); font-size: var(--fs-small); font-weight: var(--fw-strong); }
    .pg-colhead {
      display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px; min-width: 0;
      padding: var(--space-2) var(--space-1); text-align: center;
      background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
      box-shadow: var(--press-1) var(--lip-color);
    }
    .pg-colhead.playing { border-color: var(--primary-color); background: var(--primary-light); }
    .pg-colname { font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1rem; line-height: 1.2; color: var(--text-main); overflow-wrap: anywhere; }
    .pg-colnote { font-size: 0.8rem; line-height: 1.3; color: var(--text-soft); }
    .pg-colfig { width: 64px; height: 72px; display: block; }
    .pg-rowhead {
      display: flex; align-items: center; min-width: 0; padding: var(--space-2) var(--space-3);
      font-weight: var(--fw-strong); line-height: 1.35; color: var(--text-main);
      background: var(--bg-surface); border-radius: var(--radius-md); border-left: 4px solid var(--border-color);
    }
    .pg-cellwrap { min-width: 0; display: flex; }
    .pg-cell {
      position: relative; flex: 1 1 auto; min-width: 0; min-height: 64px; margin: 0; cursor: pointer;
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px;
      padding: var(--space-2) var(--space-1); font: inherit; color: var(--text-main); text-align: center;
      background: var(--bg-surface); border: 2px dashed var(--border-color); border-radius: var(--radius-md);
      transition: border-color var(--motion-fast) ease, background-color var(--motion-fast) ease, transform var(--motion-fast) ease;
      -webkit-tap-highlight-color: transparent;
    }
    .pg-cell:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset, 2px); }
    .pg-cell.filled { border-style: solid; background: var(--bg-panel); box-shadow: var(--press-1) var(--lip-color); }
    .pg-cell.active { border: 3px solid var(--primary-color); background: var(--primary-light); box-shadow: var(--press-1) var(--primary-hover); }
    .pg-cell:disabled { cursor: default; }
    .pg-empty { font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.3rem; color: var(--text-muted); line-height: 1; }
    .pg-pick-word { font-size: 0.75rem; color: var(--text-muted); }
    .pg-out { font-size: 0.85rem; line-height: 1.25; font-weight: var(--fw-strong); overflow-wrap: anywhere; }
    .pg-mark { width: 18px; height: 18px; flex: none; }
    .pg-mark.o0 { fill: var(--accent-blue); }
    .pg-mark.o1 { fill: var(--accent-violet); }
    .pg-mark.o2 { fill: var(--accent-amber); }
    .pg-mark.o3 { fill: var(--accent-teal); }
    .pg-mark.o4 { fill: var(--accent-coral); }
    /* Marked after Check */
    .pg-cell.sealed { border-style: solid; opacity: 0.75; }
    .pg-cell.right { border: 3px solid var(--success-text); background: var(--success-bg); opacity: 1; box-shadow: none; }
    .pg-cell.wrong { border: 3px solid var(--error-text); background: var(--error-bg); opacity: 1; box-shadow: none; }
    .pg-cell.right, .pg-cell.wrong { animation: pg-pop calc(var(--motion-base) * 1.6) var(--ease-spring) both; }
    .pg-verdict {
      position: absolute; top: -9px; right: -9px; width: 24px; height: 24px; border-radius: 50%;
      display: grid; place-items: center; color: var(--on-accent);
    }
    .pg-verdict svg { width: 16px; height: 16px; }
    .right .pg-verdict { background: var(--success-text); }
    .wrong .pg-verdict { background: var(--error-text); }
    .pg-key { font-size: 0.75rem; line-height: 1.25; color: var(--text-main); }
    .pg-key b { font-weight: var(--fw-heavy); }
    @keyframes pg-pop { 0% { transform: scale(0.86); } 60% { transform: scale(1.04); } 100% { transform: scale(1); } }

    /* The palette: the outcomes for the active cell */
    .pg-palette {
      margin-top: var(--space-3); padding: var(--space-3);
      background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-lg);
      box-shadow: var(--press-1) var(--lip-color);
    }
    .pg-for { margin: 0 0 var(--space-2); line-height: 1.35; color: var(--text-soft); }
    .pg-for b { color: var(--text-main); }
    .pg-chips { display: flex; flex-wrap: wrap; gap: var(--space-2); }
    .pg-chip {
      display: inline-flex; align-items: center; gap: var(--space-2); min-height: 44px; padding: 6px 14px 6px 10px; cursor: pointer;
      font: inherit; font-family: var(--font-ui); font-weight: var(--fw-strong); font-size: 0.95rem; line-height: 1.2; text-align: left;
      color: var(--text-main); background: var(--bg-surface);
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-pill); box-shadow: var(--press-1) var(--lip-color);
    }
    .pg-chip:hover:not(:disabled) { border-color: var(--border-hover); }
    .pg-chip:active:not(:disabled) { transform: translateY(var(--press-travel-sm)); box-shadow: none; }
    .pg-chip:focus-visible { outline: var(--focus-ring); outline-offset: var(--focus-ring-offset, 2px); }
    .pg-chip[aria-pressed="true"] { background: var(--primary-light); border-color: var(--primary-color); box-shadow: var(--press-1) var(--primary-hover); }
    .pg-chip:disabled { opacity: 0.4; cursor: default; }
    .pg-num { font-size: 0.75rem; color: var(--text-muted); font-weight: var(--fw-strong); }
    .pg-progress { margin: var(--space-2) 0 0; font-size: var(--fs-small); color: var(--text-muted); }
    .pg-progress.done { color: var(--text-main); font-weight: var(--fw-strong); }

    .pg-stakes { margin-top: var(--space-3); display: grid; gap: var(--space-3); }
    .pg-stakes-h { margin: 0; font-weight: var(--fw-strong); color: var(--text-main); }

    /* Worlds play: the strip above this item's own sim */
    .pg-play { margin-top: var(--space-4); }
    .pg-strip { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; margin-bottom: var(--space-2); }
    .pg-strip-h { flex: 1 1 100%; margin: 0; font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.05rem; color: var(--text-main); }
    .pg-world {
      display: inline-flex; align-items: center; gap: var(--space-2); min-height: 44px; padding: 4px 6px 4px 12px;
      background: var(--bg-panel); border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-pill);
      font-weight: var(--fw-strong); font-size: 0.9rem; color: var(--text-main);
    }
    .pg-world { flex: 1 1 15rem; justify-content: space-between; }
    .pg-wname { margin-right: auto; }
    .pg-world.now { border-color: var(--primary-color); background: var(--primary-light); }
    .pg-world .pg-state { font-weight: var(--fw-medium, 600); color: var(--text-soft); padding-right: 6px; }
    .pg-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--primary-color); animation: pg-pulse 1s ease-in-out infinite; }
    @keyframes pg-pulse { 50% { transform: scale(1.5); opacity: 0.5; } }
    .btn-3d.pg-again { min-height: 44px; padding: 0 14px; font-size: 14px; border-radius: var(--radius-pill); }
    .btn-3d.pg-again svg { width: 16px; height: 16px; }
    .btn-3d.pg-skip { min-height: 44px; padding: 0 16px; font-size: 14px; }

    /* Explain */
    .pg-why { margin-top: var(--space-3); display: grid; gap: var(--space-2); }
    .pg-why-item { padding: var(--space-2) var(--space-3); background: var(--bg-surface); border: 1px solid var(--border-color); border-left: 4px solid var(--primary-color); border-radius: var(--radius-sm); line-height: 1.45; }
    .pg-why-item b { display: block; font-family: var(--font-heading); margin-bottom: 2px; }

    /* ---- Showdown: "Who called it?" (Quill) ---------------------------- */
    .sd { margin-top: var(--space-4); container-type: inline-size; }
    .sd-stage {
      position: relative; overflow: hidden; padding: var(--space-4) var(--space-3) 0;
      border: var(--rule-w) solid var(--border-color); border-radius: var(--radius-xl, 22px);
      background:
        linear-gradient(to bottom, transparent 0 calc(100% - 64px), color-mix(in srgb, var(--primary-color) 14%, var(--bg-panel-2)) calc(100% - 64px)),
        radial-gradient(120% 80% at 18% 0%, color-mix(in srgb, var(--accent-gold) 22%, var(--bg-panel)) 0%, var(--bg-panel) 60%);
      box-shadow: var(--press-2) var(--lip-color);
    }
    .sd-title { margin: 0; text-align: center; font-family: var(--font-heading); font-weight: var(--fw-black, 800); font-size: clamp(1.35rem, 4.5cqi, 1.9rem); line-height: 1.1; color: var(--text-main); }
    .sd-sub { margin: 4px 0 var(--space-3); text-align: center; color: var(--text-soft); line-height: 1.35; }
    .sd-round { margin: 0 auto var(--space-3); max-width: 34rem; text-align: center; }
    .sd-kicker { display: inline-block; margin-bottom: 4px; padding: 2px 12px; border-radius: var(--radius-pill); background: var(--bg-surface); border: 1px solid var(--border-color); font-size: 0.8rem; font-weight: var(--fw-heavy); letter-spacing: 0.04em; text-transform: uppercase; color: var(--text-soft); }
    .sd-row { font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.15rem; line-height: 1.25; color: var(--text-main); }
    .sd-obs {
      display: inline-flex; align-items: center; gap: var(--space-2); margin-top: var(--space-2); padding: 8px 16px;
      background: var(--bg-surface); border: 3px solid var(--text-main); border-radius: var(--radius-lg);
      font-weight: var(--fw-heavy); font-size: 1.05rem; color: var(--text-main);
      box-shadow: var(--press-1) var(--lip-color);
      animation: pg-land calc(var(--motion-base) * 2.2) var(--ease-spring) both;
    }
    .sd-obs small { font-weight: var(--fw-strong); color: var(--text-soft); font-size: 0.8rem; }
    @keyframes pg-land { 0% { transform: translateY(-14px) scale(0.8); opacity: 0; } 100% { transform: none; opacity: 1; } }
    .sd-cast { display: grid; grid-template-columns: repeat(var(--pg-cols), minmax(0, 1fr)); gap: var(--space-3); align-items: end; }
    .sd-who { display: flex; flex-direction: column; align-items: center; min-width: 0; position: relative; }
    .sd-fig { width: min(100%, 150px); aspect-ratio: 150 / 168; display: block; margin-top: 14px; }
    .sd-figslot { position: relative; width: 100%; display: flex; justify-content: center; }
    .sd-ribbon {
      position: absolute; top: 0; left: 50%; transform: translateX(-50%); white-space: nowrap; z-index: 1;
      padding: 4px 12px; border-radius: var(--radius-pill); background: var(--pg-ribbon); color: var(--pg-ribbon-ink);
      font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 0.85rem; box-shadow: var(--press-1) var(--pg-ribbon-rim);
      animation: pg-ribbon calc(var(--motion-base) * 2) var(--ease-spring) both;
    }
    @keyframes pg-ribbon { 0% { transform: translateX(-50%) scale(0.4) rotate(-8deg); opacity: 0; } 100% { transform: translateX(-50%) scale(1); opacity: 1; } }
    .sd-badge {
      width: 72px; height: 72px; margin: 0 auto; border-radius: 50%; display: grid; place-items: center;
      background: var(--bg-surface); border: 3px solid var(--border-color); box-shadow: var(--press-1) var(--lip-color);
      font-family: var(--font-heading); font-weight: var(--fw-heavy); font-size: 1.6rem; color: var(--text-main);
    }
    .sd-podium {
      width: 100%; margin-top: -2px; padding: var(--space-2) var(--space-1) var(--space-3); text-align: center;
      background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); border-bottom: 0;
      border-radius: var(--radius-lg) var(--radius-lg) 0 0; box-shadow: inset 0 -6px 0 var(--lip-color);
    }
    .sd-who.won .sd-podium { border-color: var(--pg-ribbon-rim); padding-top: var(--space-4); background: color-mix(in srgb, var(--pg-ribbon) 22%, var(--bg-surface)); }
    .sd-podium { transition: padding-top var(--motion-base) var(--ease-spring); }
    .sd-name { font-family: var(--font-heading); font-weight: var(--fw-heavy); line-height: 1.15; font-size: 0.95rem; color: var(--text-main); overflow-wrap: anywhere; }
    .sd-wins { display: flex; align-items: baseline; justify-content: center; gap: 4px; margin-top: 2px; }
    .sd-wins b { font-family: var(--font-heading); font-size: 1.9rem; line-height: 1; color: var(--text-main); }
    .sd-wins span { font-size: 0.8rem; color: var(--text-soft); }
    .sd-wins.bump b { animation: pg-bump calc(var(--motion-base) * 2) var(--ease-spring); display: inline-block; }
    @keyframes pg-bump { 30% { transform: scale(1.45); } 100% { transform: scale(1); } }
    .sd-pred { margin-top: 4px; font-size: 0.78rem; line-height: 1.25; color: var(--text-soft); overflow-wrap: anywhere; }
    .sd-pred b { color: var(--text-main); }
    .sd-call { display: flex; align-items: flex-start; justify-content: center; gap: 4px; margin-top: 4px; font-size: 0.78rem; line-height: 1.25; overflow-wrap: anywhere; }
    .sd-call svg { width: 14px; height: 14px; flex: none; margin-top: 1px; }
    .sd-call.ok { color: var(--success-text); }
    .sd-call.no { color: var(--error-text); }
    .sd-bar { display: flex; flex-wrap: wrap; gap: var(--space-2); justify-content: center; padding: var(--space-3) 0 var(--space-3); }
    .sd-final { text-align: center; margin: 0 auto var(--space-3); max-width: 36rem; }
    .sd-final p { margin: 4px 0; line-height: 1.4; color: var(--text-main); }
    .sd-final .sd-ref { display: inline-block; margin-top: var(--space-2); padding: 6px 14px; border-radius: var(--radius-pill); background: var(--bg-surface); border: var(--rule-w) solid var(--border-color); font-weight: var(--fw-heavy); }
    @container (max-width: 560px) {
      .sd-stage { padding: var(--space-3) var(--space-2) 0; }
      .sd-cast { gap: var(--space-2); }
      .sd-name { font-size: 0.85rem; }
      .sd-ribbon { font-size: 0.72rem; padding: 3px 8px; }
    }

    /* ---- Narrow grid: the row label spans, the cells sit under the column heads ---- */
    @container (max-width: 560px) {
      .pg { grid-template-columns: repeat(var(--pg-cols), minmax(0, 1fr)); }
      .pg-corner { display: none; }
      .pg-rowhead { grid-column: 1 / -1; margin-top: var(--space-1); padding: var(--space-1) var(--space-2); }
      .pg-colfig { width: 52px; height: 58px; }
      .pg-colname { font-size: 0.9rem; }
      .pg-cell { min-height: 56px; }
      .pg-out { font-size: 0.8rem; }
    }

    @media (prefers-reduced-motion: reduce) {
      .pg-cell.right, .pg-cell.wrong, .sd-obs, .sd-ribbon, .sd-wins.bump b { animation: none; }
      .pg-dot { animation: none; }
    }

    /* ---- plain: a sober ledger -------------------------------------------- */
    :host([data-look="plain"]) .pg { gap: 0; border-top: 2px solid var(--text-main); }
    :host([data-look="plain"]) .pg-colhead { box-shadow: none; border: 0; border-bottom: 1px solid var(--border-color); border-radius: 0; background: transparent; align-items: flex-start; text-align: left; padding: var(--space-2); }
    :host([data-look="plain"]) .pg-colhead.playing { background: var(--primary-light); }
    :host([data-look="plain"]) .pg-colname { font-family: var(--font-family); font-weight: var(--fw-strong); font-size: 0.95rem; }
    :host([data-look="plain"]) .pg-corner { border-bottom: 1px solid var(--border-color); padding: var(--space-2); }
    :host([data-look="plain"]) .pg-rowhead { border-radius: 0; border-left: 0; background: transparent; border-bottom: 1px solid var(--border-color); padding: var(--space-2); font-weight: var(--fw-medium, 600); }
    :host([data-look="plain"]) .pg-cellwrap { padding: var(--space-1); border-bottom: 1px solid var(--border-color); }
    :host([data-look="plain"]) .pg-cell { border-radius: var(--radius-sm); border-width: 1px; box-shadow: none; min-height: 52px; align-items: flex-start; text-align: left; flex-direction: row; justify-content: flex-start; padding: var(--space-2); }
    :host([data-look="plain"]) .pg-cell.filled { box-shadow: none; background: var(--bg-surface); }
    :host([data-look="plain"]) .pg-cell.active { border-width: 2px; box-shadow: none; }
    :host([data-look="plain"]) .pg-cell.right, :host([data-look="plain"]) .pg-cell.wrong { border-width: 2px; animation: none; flex-wrap: wrap; }
    :host([data-look="plain"]) .pg-out { font-weight: var(--fw-medium, 600); flex: 1 1 0; min-width: 0; }
    :host([data-look="plain"]) .pg-key { flex-basis: 100%; }
    :host([data-look="plain"]) .pg-empty { font-family: var(--font-family); font-size: 1rem; }
    :host([data-look="plain"]) .pg-palette { box-shadow: none; border-width: 1px; border-radius: var(--radius-sm); border-left: 2px solid var(--primary-color); background: var(--bg-surface); }
    :host([data-look="plain"]) .pg-chip { border-radius: var(--radius-sm); border-width: 1px; box-shadow: none; font-family: var(--font-family); font-weight: var(--fw-medium, 600); }
    :host([data-look="plain"]) .pg-chip:active:not(:disabled) { transform: none; }
    :host([data-look="plain"]) .pg-chip[aria-pressed="true"] { box-shadow: inset 0 0 0 1px var(--primary-color); }
    :host([data-look="plain"]) .pg-world { border-radius: var(--radius-sm); border-width: 1px; }
    :host([data-look="plain"]) .btn-3d.pg-again { border-radius: var(--radius-sm); }
    :host([data-look="plain"]) .pg-strip-h { font-family: var(--font-family); font-weight: var(--fw-strong); font-size: 1rem; }
    :host([data-look="plain"]) .pg-why-item { border-left-width: 2px; }
    :host([data-look="plain"]) .pg-why-item b { font-family: var(--font-family); }
    @container (max-width: 560px) {
      :host([data-look="plain"]) .pg-rowhead { border-bottom: 0; padding-bottom: 0; }
    }
    .ledger { width: 100%; border-collapse: collapse; font-size: 0.95rem; line-height: 1.35; }
    .ledger-wrap { margin-top: var(--space-4); overflow-x: auto; }
    .ledger-h { margin: 0 0 var(--space-1); font-weight: var(--fw-strong); font-size: 1rem; color: var(--text-main); }
    .ledger-sub { margin: 0 0 var(--space-2); color: var(--text-soft); font-size: 0.9rem; }
    .ledger th, .ledger td { padding: var(--space-2); text-align: left; vertical-align: top; border-bottom: 1px solid var(--border-color); }
    .ledger thead th { border-bottom: 2px solid var(--text-main); font-weight: var(--fw-strong); }
    .ledger tbody th { font-weight: var(--fw-medium, 600); }
    .ledger td.m { color: var(--text-main); }
    .ledger td.m .y { font-weight: var(--fw-strong); color: var(--primary-text, var(--primary-color)); }
    .ledger td.m .n { color: var(--text-muted); }
    .ledger tfoot th, .ledger tfoot td { border-top: 2px solid var(--text-main); border-bottom: 0; font-weight: var(--fw-strong); }
    .ledger-ref { margin: var(--space-2) 0 0; color: var(--text-main); }

    /* ---- comic: ink panels ------------------------------------------------ */
    :host([data-look="comic"]) .pg-colhead { background: var(--comic-paper); color: var(--comic-text); border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: 4px 5px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .pg-colhead.playing { background: var(--comic-caption-fill); }
    :host([data-look="comic"]) .pg-colname { font-family: var(--comic-font-letter); color: var(--comic-text); }
    :host([data-look="comic"]) .pg-colnote { color: var(--comic-text-soft); }
    :host([data-look="comic"]) .pg-rowhead { background: var(--comic-caption-fill); color: var(--comic-caption-ink); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 3px; font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .pg-corner { color: var(--comic-text); font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .pg-cell { background: var(--comic-paper); color: var(--comic-text); border: var(--comic-ink-w-thin) dashed var(--comic-ink); border-radius: 4px; }
    :host([data-look="comic"]) .pg-cell.filled { border-style: solid; box-shadow: 3px 4px 0 var(--comic-shadow); background: var(--comic-bubble-fill); }
    :host([data-look="comic"]) .pg-cell.active { border: var(--comic-ink-w) solid var(--comic-ink); background: var(--comic-caption-fill); box-shadow: 3px 4px 0 var(--comic-shadow); }
    :host([data-look="comic"]) .pg-cell.right { border: var(--comic-ink-w) solid var(--comic-ink); background: var(--success-bg); color: var(--text-main); }
    :host([data-look="comic"]) .pg-cell.wrong { border: var(--comic-ink-w) solid var(--comic-ink); background: var(--error-bg); color: var(--text-main); }
    :host([data-look="comic"]) .pg-empty, :host([data-look="comic"]) .pg-pick-word { color: var(--comic-text-soft); }
    :host([data-look="comic"]) .pg-palette, :host([data-look="comic"]) .sd-stage {
      background: var(--comic-paper); color: var(--comic-text); border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: 5px 6px 0 var(--comic-shadow);
    }
    :host([data-look="comic"]) .sd-stage {
      background-color: var(--comic-paper);
      background-image: radial-gradient(var(--comic-tone-dot) 1.2px, transparent 1.6px);
      background-size: var(--comic-dot) var(--comic-dot);
    }
    :host([data-look="comic"]) .pg-for, :host([data-look="comic"]) .pg-for b, :host([data-look="comic"]) .pg-progress { color: var(--comic-text); }
    :host([data-look="comic"]) .pg-chip { background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: var(--comic-radius-bubble); box-shadow: 2px 3px 0 var(--comic-shadow); font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .pg-chip[aria-pressed="true"] { background: var(--comic-caption-fill); color: var(--comic-caption-ink); }
    :host([data-look="comic"]) .pg-num { color: var(--comic-text-soft); }
    :host([data-look="comic"]) .sd-title { font-family: var(--comic-font-display); color: var(--comic-text); letter-spacing: 0.02em; text-transform: uppercase; }
    :host([data-look="comic"]) .sd-sub { color: var(--comic-text-soft); font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .sd-kicker { background: var(--comic-caption-fill); color: var(--comic-caption-ink); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 3px; }
    :host([data-look="comic"]) .sd-row { color: var(--comic-text); font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .sd-obs { background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w) solid var(--comic-ink); border-radius: 4px; box-shadow: 3px 4px 0 var(--comic-shadow); font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .sd-obs small { color: var(--comic-bubble-next); }
    :host([data-look="comic"]) .sd-ribbon {
      background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w-thin) solid var(--comic-bubble-line);
      border-radius: var(--comic-radius-bubble); box-shadow: none; font-family: var(--comic-font-letter); text-transform: uppercase;
    }
    :host([data-look="comic"]) .sd-ribbon::after {
      content: ''; position: absolute; left: 50%; bottom: -8px; width: 12px; height: 8px; transform: translateX(-50%);
      background: var(--comic-bubble-line); clip-path: polygon(0 0, 100% 0, 30% 100%);
    }
    :host([data-look="comic"]) .sd-podium { background: var(--comic-caption-fill); border: var(--comic-ink-w) solid var(--comic-ink); border-bottom: 0; border-radius: 3px 3px 0 0; box-shadow: none; }
    :host([data-look="comic"]) .sd-who.won .sd-podium { background: var(--comic-sfx-fill); }
    :host([data-look="comic"]) .sd-name, :host([data-look="comic"]) .sd-wins b { color: var(--comic-caption-ink); font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .sd-wins span, :host([data-look="comic"]) .sd-pred { color: var(--comic-caption-ink); }
    :host([data-look="comic"]) .sd-pred b { color: var(--comic-caption-ink); }
    :host([data-look="comic"]) .sd-call.ok, :host([data-look="comic"]) .sd-call.no { color: var(--comic-caption-ink); }
    :host([data-look="comic"]) .sd-final p { color: var(--comic-text); font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .sd-final .sd-ref { background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: var(--comic-radius-bubble); }
    :host([data-look="comic"]) .sd-badge { background: var(--comic-bubble-fill); color: var(--comic-bubble-text); border: var(--comic-ink-w) solid var(--comic-ink); box-shadow: 3px 4px 0 var(--comic-shadow); font-family: var(--comic-font-letter); }
    :host([data-look="comic"]) .sd-stage { padding-bottom: 0; }
    :host([data-look="comic"]) .pg-world { background: var(--comic-paper); color: var(--comic-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 4px; }
    :host([data-look="comic"]) .pg-world.now { background: var(--comic-caption-fill); color: var(--comic-caption-ink); }
    :host([data-look="comic"]) .pg-world .pg-state { color: inherit; }
    :host([data-look="comic"]) .pg-strip-h { font-family: var(--comic-font-letter); color: var(--comic-text); }
    :host([data-look="comic"]) .pg-why-item { background: var(--comic-paper); color: var(--comic-text); border: var(--comic-ink-w-thin) solid var(--comic-ink); border-radius: 4px; }
    :host([data-look="comic"]) .pg-why-item b { font-family: var(--comic-font-letter); }
  `];

  static schema = {
    $id: 'predict-grid@1',
    type: 'object',
    required: ['id', 'type', 'stem', 'columns', 'rows', 'outcomes', 'answers'],
    properties: {
      stem: { type: 'object', minProperties: 1 },
      // The models or rules being compared. world: a WORLDS id of the companion
      // scene (played on reveal "worlds"); cast: a SimFigure role name
      // (student teacher adult elder child worker shopkeeper doctor nurse voter
      // farmer police), drawn under the quill and comic looks only.
      columns: {
        type: 'array', minItems: 2, maxItems: 4,
        items: { type: 'object', required: ['id', 'label'], properties: { id: { type: 'string' }, label: { type: 'object' }, world: { type: 'string' }, cast: { type: 'string' }, note: { type: 'object' } } },
      },
      // Situations. outcomes: an optional subset (>= 2 ids) of the shared outcomes.
      rows: {
        type: 'array', minItems: 1, maxItems: 6,
        items: { type: 'object', required: ['id', 'text'], properties: { id: { type: 'string' }, text: { type: 'object' }, outcomes: { type: 'array', items: { type: 'string' } } } },
      },
      outcomes: {
        type: 'array', minItems: 2, maxItems: 5,
        items: { type: 'object', required: ['id', 'text'], properties: { id: { type: 'string' }, text: { type: 'object' } } },
      },
      // The key: { <colId>: { <rowId>: <outcomeId> } }, what each column predicts.
      answers: { type: 'object', additionalProperties: { type: 'object', additionalProperties: { type: 'string' } } },
      // What really happens: { <rowId>: <outcomeId> }. The showdown needs every row.
      observed: { type: 'object', additionalProperties: { type: 'string' } },
      // One stake chip per column before Check; logged per column on the first Check.
      confidence: { type: 'boolean' },
      reveal: { type: 'string', enum: ['worlds', 'cells'] },
      skin: { type: 'string', enum: ['table', 'showdown'] },
      // Showdown copy (P-094): 'models' (default) = rival models of one world, 'worlds' = each
      // column its own world with its own real result (observed is then the goal).
      showdownCopy: { type: 'string', enum: ['models', 'worlds'] },
      // { <colId>: { en } } why each column predicts what it does (after Check).
      explain: { type: 'object', additionalProperties: { type: 'object' } },
      simulation: { type: 'object', required: ['src'], properties: { src: { type: 'string' }, role: { type: 'string', enum: ['setup', 'explanation'] } } },
    },
  };

  constructor() {
    super();
    this._cells = {};
    this._conf = {};
    this._active = 0;
    this._shown = new Set();
    this._phase = 'fill';      // fill | reveal | done
    this._playing = null;      // column id while its world plays
    this._round = 0;           // showdown rounds shown (0 = intro)
    this._runId = 0;
    this._bumped = null;
    this._themeObs = null;
  }

  init(data, prng, ctx) {
    super.init(data, prng, ctx);
    const isPrng = prng && typeof prng.shuffle === 'function';
    this._f = featuresOf(data, { assess: isPrng });
    this._n = normalise(data);
    this._cells = {};
    this._conf = {};
    this._active = 0;
    this._shown = new Set();
    this._phase = 'fill';
    this._round = 0;
    if (this._f.confidence && !this._ctx?.previewOnly) import('../../../../core/components/thinking/StakeChip.js').catch(() => {});
  }

  connectedCallback() {
    super.connectedCallback();
    if (typeof MutationObserver === 'function' && !this._themeObs) {
      this._themeObs = new MutationObserver(() => this._drawFigures(true));
      this._themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-look'] });
    }
  }

  disconnectedCallback() {
    this._runId++;
    this._themeObs?.disconnect();
    this._themeObs = null;
    super.disconnectedCallback();
  }

  /* ---- plugin contract ------------------------------------------------------ */

  getResponse() { return responseOf(this._data, this._cells, this._conf); }
  getState() { return this.getResponse(); }
  setState(s) {
    const r = restoreResponse(this._data, s);
    if (!r) return;
    this._cells = r.cells;
    this._conf = { ...(r.confidence || {}) };
    this._active = nextEmpty(this._data, this._cells, -1)?.i ?? 0;
  }

  static score(item, response) { return score(item, response); }

  /** The shell's Check waits until every cell has an outcome. */
  get hideCheckButton() { return !this._isRevealed && !isComplete(this._data, this._cells); }

  evaluate() {
    if (!this._data) return { score: 0, isCorrect: false };
    if (this._isRevealed && this._result) return this._result;
    const resp = this.getResponse();
    this._result = score(this._data, resp);
    this._isRevealed = true;
    this._logFirstCheck(resp, this._result);
    if (this._f.assess || reduced()) { this._showAll(); this._phase = 'done'; }
    else { this._phase = 'reveal'; this._runReveal(); }
    this.requestUpdate();
    return this._result;
  }

  reset() {
    this._runId++;
    this._cells = {};
    this._conf = {};
    this._active = 0;
    this._shown = new Set();
    this._phase = 'fill';
    this._round = 0;
    this._isRevealed = false;
    this._result = null;
  }

  static get supportsHints() { return false; }

  /* ---- events ---------------------------------------------------------------- */

  _calib(kind, data) {
    const ctx = this._ctx;
    if (!data || !ctx?.logCalibration || ctx.previewOnly) return;
    try { ctx.logCalibration(kind, { ref: this._data?.id ?? null, data }); } catch { /* a lesson must not break on a log */ }
  }

  async _logFirstCheck(resp, result) {
    const ctx = this._ctx;
    if (!ctx?.logCalibration || ctx.previewOnly) return;
    this._calib('grid', gridEvent(this._data, resp, result));
    const stakes = this._f.confidence ? gridStakes(this._data, resp) : [];
    if (!stakes.length || !ctx.profileId) return;
    try {
      const { logStake } = await import('../../../../core/metacog/thinkingLog.js');
      // One after another, so a surprise card is not dropped twice for one question.
      for (const s of stakes) {
        await logStake(ctx.profileId, s.level, s.correct,
          { questionId: this._data.id ?? null, columnId: s.columnId, questionKey: ctx.questionKey ?? null },
          { bundleId: ctx.bundleId, lessonId: ctx.lessonId, record: ctx.logCalibration });
      }
    } catch { /* never breaks a lesson */ }
  }

  _changed() {
    EventBus.emit('interaction:question', { questionId: this._data?.id, state: this.getState() });
    EventBus.emit('question:check-state', { questionId: this._data?.id ?? null });
  }

  /* ---- filling ---------------------------------------------------------------- */

  _cellAt(i) { return cellsOf(this._data)[i] || null; }

  _activate(i, focus = false) {
    if (this._isRevealed) return;
    this._active = i;
    if (focus) this.updateComplete.then(() => this.renderRoot.querySelector(`.pg-cell[data-i="${i}"]`)?.focus({ preventScroll: true }));
  }

  _pick(outcomeId) {
    if (this._isRevealed) return;
    const c = this._cellAt(this._active);
    if (!c) return;
    this._cells = setCell(this._data, this._cells, c.col, c.row, outcomeId);
    const o = this._n.outcomes.find((x) => x.id === outcomeId);
    const nxt = nextEmpty(this._data, this._cells, this._active);
    const col = this._n.columns.find((x) => x.id === c.col);
    const done = isComplete(this._data, this._cells);
    A11yAnnouncer.announce(`${t(col?.label)}: ${t(o?.text)}.${done ? ' Every cell is filled.' : ''}`);
    if (nxt) this._active = nxt.i;
    this._changed();
  }

  _onCellKey(e, i) {
    const dirs = { ArrowRight: 'right', ArrowLeft: 'left', ArrowDown: 'down', ArrowUp: 'up', Home: 'home', End: 'end' };
    if (dirs[e.key]) {
      e.preventDefault();
      this._activate(moveIndex(this._data, i, dirs[e.key]), true);
      return;
    }
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && !this._isRevealed) {
      const c = this._cellAt(i);
      const list = c ? rowOutcomes(this._data, c.row) : [];
      if (list[n - 1]) {
        e.preventDefault();
        this._active = i;
        this._pick(list[n - 1].id);
        this.updateComplete.then(() => this.renderRoot.querySelector(`.pg-cell[data-i="${this._active}"]`)?.focus({ preventScroll: true }));
      }
    }
  }

  _onStake(colId, level) {
    if (this._isRevealed) return;
    this._conf = { ...this._conf, [colId]: level };
    this._changed();
  }

  /* ---- reveal ----------------------------------------------------------------- */

  _showAll() {
    this._shown = new Set(cellsOf(this._data).map((c) => key(c.col, c.row)));
    this._playing = null;
  }

  _showCells(list) {
    const s = new Set(this._shown);
    for (const c of list) s.add(key(c.col, c.row));
    this._shown = s;
  }

  _simFrame() {
    return this.renderRoot?.querySelector('.q-sim-card .q-sim-host-container') || this.renderRoot?.querySelector('.q-sim-card') || null;
  }

  /** The companion scene once it is mounted (null if none, failed, or not in time). */
  async _scene(timeout = 8000) {
    if (!this._data?.simulation?.src) return null;
    const t0 = Date.now();
    while (!this._simScene && !this._simFailed && Date.now() - t0 < timeout) await wait(100);
    return this._simScene || null;
  }

  async _runReveal() {
    const run = ++this._runId;
    const live = () => run === this._runId && this.isConnected;
    const cells = cellsOf(this._data);
    if (this._f.reveal === 'worlds') {
      const scene = await this._scene();
      if (!live()) return;
      const plan = worldPlan(this._data, (w) => hasWorld(scene, w));
      for (let k = 0; k < plan.length; k++) {
        const p = plan[k];
        if (p.world && scene) {
          this._playing = p.columnId;
          await this.updateComplete;
          this._simFrame()?.closest('.pg-play')?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
          await this._playWorld(scene, p.world, k);
          if (!live()) return;
          await this._watch(scene);
          if (!live()) return;
        }
        for (const c of cells.filter((x) => x.col === p.columnId)) {
          this._showCells([c]);
          await wait(140);
          if (!live()) return;
        }
        const res = columnResults(this._data, this.getResponse()).find((x) => x.columnId === p.columnId);
        A11yAnnouncer.announce(`${t(this._n.columns.find((c) => c.id === p.columnId)?.label)}: ${res?.right ?? 0} of ${res?.total ?? 0} right.`);
        await wait(p.world ? 500 : 250);
        if (!live()) return;
      }
      this._playing = null;
    } else {
      for (const c of cells) {
        this._showCells([c]);
        await wait(130);
        if (!live()) return;
      }
    }
    this._showAll();
    this._phase = 'done';
  }

  async _playWorld(scene, world, dir = 1) {
    if (!hasWorld(scene, world)) return false;
    const from = scene.currentWorld?.() ?? null;
    let ok = false;
    try {
      await worldTurn(this._simFrame(), () => { ok = scene.setWorld(world, { source: 'grid' }) !== false; }, { look: this.look, dir: dir % 2 ? -1 : 1 });
    } catch (e) { console.warn('[predict-grid] world', e); return false; }
    if (!ok) return false;
    this._calib('world', worldEvent(this._data, world, from));
    const fire = fireControlOf(scene);
    if (fire && !scene.isControlDisabled?.(fire)) { try { scene.onControlChange?.(fire, true); } catch (e) { console.warn('[predict-grid] fire', e); } }
    this.requestUpdate();
    return true;
  }

  /** Let the world run: until the scene is idle (busy() false), 1.8 s at least, 6 s at most. */
  async _watch(scene) {
    const t0 = Date.now();
    await wait(1800);
    while (typeof scene?.busy === 'function' && Date.now() - t0 < 6000) {
      let b = false;
      try { b = !!scene.busy(); } catch { b = false; }
      if (!b) break;
      await wait(150);
    }
  }

  _skip() {
    this._runId++;
    this._showAll();
    this._phase = 'done';
  }

  async _again(colId) {
    const col = this._n.columns.find((c) => c.id === colId);
    const scene = this._simScene;
    if (!col?.world || !hasWorld(scene, col.world)) return;
    this._playing = colId;
    await this._playWorld(scene, col.world, 1);
    await this._watch(scene);
    if (this._playing === colId) this._playing = null;
  }

  /* ---- figures ------------------------------------------------------------------ */

  _castOn() { return this._f?.cast && this.look !== 'plain'; }

  async _drawFigures(force = false) {
    if (!this._castOn()) return;
    const canvases = [...(this.renderRoot?.querySelectorAll('canvas[data-cast]') || [])];
    if (!canvases.length) return;
    const mod = await loadCast();
    if (!mod) return;
    for (const cv of canvases) {
      const sig = `${cv.dataset.state}|${cv.clientWidth}x${cv.clientHeight}`;
      if (!force && cv.__pgSig === sig) continue;
      cv.__pgSig = sig;
      mod.drawCast(cv, this, { cast: cv.dataset.cast, i: Number(cv.dataset.i) || 0, state: cv.dataset.state });
    }
  }

  updated(changed) {
    super.updated(changed);
    this._drawFigures();
  }

  /* ---- render ------------------------------------------------------------------- */

  _outText(id) { return t(this._n.outcomes.find((o) => o.id === id)?.text) || id || ''; }
  _outIdx(id) { return Math.max(0, this._n.outcomes.findIndex((o) => o.id === id)); }
  /** Showdown copy for this item's mode, through i18n with the English fallback (P-094). */
  _sdc(name, params = {}) {
    const mode = showdownMode(this._data || {});
    return tr(`predictGrid.showdown.${mode}.${name}`, SHOWDOWN_COPY[mode][name], params);
  }

  _colLabel(id) { return t(this._n.columns.find((c) => c.id === id)?.label) || id; }

  _renderPreviewOnly() {
    const n = this._n || normalise(this._data);
    return html`<div class="stem">${this._previewStemText()}</div>
      <p class="pg-for">Columns: ${n.columns.map((c) => t(c.label)).join(', ')}. Rows: ${n.rows.map((r) => t(r.text)).join('; ')}.</p>`;
  }

  _renderColHead(c, i) {
    const fig = this._castOn() && c.cast;
    const won = this._phase === 'done' && columnResults(this._data, this.getResponse())[i]?.allRight;
    return html`<div class="pg-colhead ${this._playing === c.id ? 'playing' : ''}" role="columnheader">
      ${fig ? html`<canvas class="pg-colfig" data-cast=${c.cast} data-i=${i} data-state=${won && this._isRevealed ? 'win' : 'idle'} aria-hidden="true"></canvas>` : nothing}
      <span class="pg-colname"><markdown-renderer inline .content=${t(c.label)}></markdown-renderer></span>
      ${c.note ? html`<span class="pg-colnote"><markdown-renderer inline .content=${t(c.note)}></markdown-renderer></span>` : nothing}
    </div>`;
  }

  _renderCell(c, r, i) {
    const v = cellValue(this._cells, c.id, r.id);
    const rev = this._isRevealed;
    const shown = rev && this._shown.has(key(c.id, r.id));
    const keyOut = this._n.answers[c.id]?.[r.id];
    const ok = shown && v === keyOut;
    const cls = [
      'pg-cell',
      v ? 'filled' : '',
      !rev && this._active === i ? 'active' : '',
      rev ? (shown ? (ok ? 'right' : 'wrong') : 'sealed') : '',
    ].join(' ');
    const label = `${t(c.label)}, ${t(r.text)}: ${v ? this._outText(v) : 'empty'}${shown ? (ok ? ', right' : `, not right; predicts ${this._outText(keyOut)}`) : ''}`;
    return html`<div class="pg-cellwrap" role="gridcell">
      <button type="button" class=${cls} data-i=${i} aria-label=${label}
        aria-current=${!rev && this._active === i ? 'true' : 'false'} ?disabled=${rev && !shown}
        tabindex=${(!rev && this._active === i) || (rev && i === 0) ? '0' : '-1'}
        @click=${() => this._activate(i)} @keydown=${(e) => this._onCellKey(e, i)}>
        ${shown ? html`<span class="pg-verdict">${ok ? icTick : icCross}</span>` : nothing}
        ${v
          ? html`${mark(this._outIdx(v))}<span class="pg-out"><markdown-renderer inline .content=${this._outText(v)}></markdown-renderer></span>`
          : html`<span class="pg-empty" aria-hidden="true">?</span>${!rev && this._active === i ? html`<span class="pg-pick-word">Pick below</span>` : nothing}`}
        ${shown && !ok ? html`<span class="pg-key">Predicts <b>${this._outText(keyOut)}</b></span>` : nothing}
      </button>
    </div>`;
  }

  _renderGrid() {
    const n = this._n;
    let i = 0;
    return html`<div class="pg" role="grid" aria-label="Prediction grid" style="--pg-cols: ${n.columns.length}">
      <div class="pg-row" role="row">
        <span class="pg-corner" role="columnheader">${this.look === 'plain' ? 'Situation' : nothing}</span>
        ${n.columns.map((c, k) => this._renderColHead(c, k))}
      </div>
      ${n.rows.map((r) => html`<div class="pg-row" role="row">
        <div class="pg-rowhead" role="rowheader"><markdown-renderer inline .content=${t(r.text)}></markdown-renderer></div>
        ${n.columns.map((c) => this._renderCell(c, r, i++))}
      </div>`)}
    </div>`;
  }

  _renderPalette() {
    if (this._isRevealed) return nothing;
    const c = this._cellAt(this._active);
    if (!c) return nothing;
    const list = rowOutcomes(this._data, c.row);
    const cur = cellValue(this._cells, c.col, c.row);
    const row = this._n.rows.find((r) => r.id === c.row);
    const filled = filledCount(this._data, this._cells);
    const total = cellsOf(this._data).length;
    const done = filled === total;
    return html`<div class="pg-palette" role="group" aria-label="Outcomes">
      <p class="pg-for">What does <b>${this._colLabel(c.col)}</b> predict for <b>${t(row?.text)}</b>?</p>
      <div class="pg-chips">
        ${list.map((o, k) => html`<button type="button" class="pg-chip" data-o=${o.id} aria-pressed=${cur === o.id ? 'true' : 'false'}
          @click=${() => this._pick(o.id)}>${mark(this._outIdx(o.id))}<span><markdown-renderer inline .content=${t(o.text)}></markdown-renderer></span><span class="pg-num" aria-hidden="true">${k + 1}</span></button>`)}
      </div>
      <p class="pg-progress ${done ? 'done' : ''}" aria-live="polite">${done ? 'Every cell is filled. Change any cell by tapping it, then check.' : `${filled} of ${total} cells filled. Tap a cell to change it.`}</p>
    </div>`;
  }

  _renderStakes() {
    if (!this._f.confidence || this._ctx?.previewOnly) return nothing;
    if (this._isRevealed && !Object.keys(this._conf).length) return nothing;
    return html`<div class="pg-stakes">
      <p class="pg-stakes-h">How sure are you of each column?</p>
      ${this._n.columns.map((c) => html`<stake-chip compact .label=${this._colLabel(c.id)} .value=${this._conf[c.id] ?? null}
        ?disabled=${this._isRevealed} @stake-chosen=${(e) => this._onStake(c.id, e.detail.level)}></stake-chip>`)}
    </div>`;
  }

  _renderPlay() {
    if (!this._isRevealed || this._f.reveal !== 'worlds' || !this._data.simulation?.src || this._data.simulation.role === 'setup') {
      return this._isRevealed && this._f.reveal === 'worlds' && this._phase !== 'done' ? this._renderStrip() : nothing;
    }
    return html`<div class="pg-play">${this._renderStrip()}${this._renderCompanionSimulation('explanation')}</div>`;
  }

  _renderStrip() {
    const scene = this._simScene;
    const res = columnResults(this._data, this.getResponse());
    const plain = this.look === 'plain';
    return html`<div class="pg-strip" aria-live="polite">
      <p class="pg-strip-h">${this._phase === 'done' ? (plain ? 'Each model in the simulation' : 'See each world again') : (plain ? 'Running each model' : 'Each model, in its own world')}</p>
      ${this._n.columns.map((c, k) => {
        const r = res[k];
        const marked = this._n.rows.every((row) => this._shown.has(key(c.id, row.id)));
        const now = this._playing === c.id;
        const can = c.world && hasWorld(scene, c.world);
        return html`<span class="pg-world ${now ? 'now' : ''}">
          ${now ? html`<span class="pg-dot" aria-hidden="true"></span>` : nothing}
          <span class="pg-wname">${t(c.label)}</span>
          <span class="pg-state">${now ? 'running' : marked ? `${r.right} of ${r.total} right` : 'waiting'}</span>
          ${this._phase === 'done' && can ? html`<button type="button" class="btn-3d btn-secondary pg-again" aria-label="See ${t(c.label)} again"
            @click=${() => this._again(c.id)}>${icPlay}<span>See again</span></button>` : nothing}
        </span>`;
      })}
      ${this._phase === 'reveal' ? html`<button type="button" class="btn-3d btn-secondary pg-skip" @click=${() => this._skip()}>Show all now</button>` : nothing}
    </div>`;
  }

  _renderWhy() {
    if (this._phase !== 'done') return nothing;
    const ex = this._n.explain;
    const cols = this._n.columns.filter((c) => t(ex[c.id]));
    if (!cols.length) return nothing;
    return html`<div class="pg-why">${cols.map((c) => html`<div class="pg-why-item"><b>${t(c.label)}</b><markdown-renderer .content=${t(ex[c.id])}></markdown-renderer></div>`)}</div>`;
  }

  /* ---- showdown -------------------------------------------------------------------- */

  _nextRound() {
    const sd = showdown(this._data, this.getResponse());
    if (this._round >= sd.rounds.length) return;
    this._round++;
    const r = sd.rounds[this._round - 1];
    this._bumped = new Set(r.winners);
    const names = r.winners.map((w) => this._colLabel(w));
    const obs = this._outText(r.observed);
    A11yAnnouncer.announce(names.length ? this._sdc('sayWin', { obs, names: names.join(' and ') }) : this._sdc('sayNone', { obs }));
    this.updateComplete.then(() => this.renderRoot.querySelector('.sd-next')?.focus({ preventScroll: true }));
  }

  _renderShowdown() {
    if (!this._f.showdown || this._phase !== 'done') return nothing;
    const sd = showdown(this._data, this.getResponse());
    if (this.look === 'plain') return this._renderLedger(sd);
    const n = this._n;
    const R = this._round;
    const total = sd.rounds.length;
    const final = R >= total;
    const cur = R > 0 && !final ? sd.rounds[R - 1] : null;
    const last = R > 0 ? sd.rounds[Math.min(R, total) - 1] : null;
    const tally = tallyAfter(sd, R);
    const comic = this.look === 'comic';
    const stateOf = (colId) => {
      if (final) return sd.leaders.includes(colId) ? 'top' : 'think';
      if (!cur) return 'idle';
      return cur.winners.includes(colId) ? 'win' : 'lose';
    };
    const showRound = cur || (final ? last : null);
    return html`<section class="sd" aria-label=${this._sdc('title')}>
      <div class="sd-stage" style="--pg-cols: ${n.columns.length}">
        <h3 class="sd-title">${final ? (comic ? 'Final score!' : 'Final score') : this._sdc('title')}</h3>
        ${R === 0 ? html`<p class="sd-sub">${this._sdc('sub')}</p>` : nothing}
        ${cur ? html`<div class="sd-round" aria-live="polite">
          <span class="sd-kicker">Round ${R} of ${total}</span>
          <div class="sd-row"><markdown-renderer inline .content=${t(n.rows.find((r) => r.id === cur.rowId)?.text)}></markdown-renderer></div>
          <div class="sd-obs">${mark(this._outIdx(cur.observed))}<span><small>${this._sdc('obs')}</small>${this._outText(cur.observed)}</span></div>
        </div>` : nothing}
        ${final ? html`<div class="sd-final" aria-live="polite">
          <p>${sd.leaders.length ? html`<b>${sd.leaders.map((l) => this._colLabel(l)).join(' and ')}</b> ${this._sdc('finalTail', { n: sd.tally[sd.leaders[0]], total })}` : this._sdc('finalNone')}</p>
          <p class="sd-ref">${this._sdc('ref', { right: sd.calledRight, calls: sd.calls })}</p>
        </div>` : nothing}
        <div class="sd-cast">
          ${n.columns.map((c, k) => {
            const call = cur?.calls.find((x) => x.columnId === c.id);
            const st = stateOf(c.id);
            const won = (cur && cur.winners.includes(c.id)) || (final && sd.leaders.includes(c.id));
            const bump = !!(cur && this._bumped?.has(c.id));
            return html`<div class="sd-who ${won ? 'won' : ''}">
              <div class="sd-figslot">
                ${won ? html`<span class="sd-ribbon">${final ? this._sdc('ribbonTop') : this._sdc('ribbon')}</span>` : nothing}
                ${this._castOn() && c.cast
                  ? html`<canvas class="sd-fig" data-cast=${c.cast} data-i=${k} data-state=${st} aria-hidden="true"></canvas>`
                  : html`<div class="sd-badge" aria-hidden="true" style="margin-top: 28px; margin-bottom: 8px;">${String.fromCharCode(65 + k)}</div>`}
              </div>
              <div class="sd-podium">
                <div class="sd-name">${t(c.label)}</div>
                <div class="sd-wins ${bump ? 'bump' : ''}"><b>${tally[c.id]}</b><span>${tally[c.id] === 1 ? 'win' : 'wins'}</span></div>
                ${call ? html`<div class="sd-pred">${this._sdc('pred')}<b>${this._outText(call.predicted)}</b></div>
                  <div class="sd-call ${call.callRight ? 'ok' : 'no'}">${call.callRight ? icTick : icCross}<span>${call.callRight ? 'Your call was right' : `You said ${this._outText(call.call) || 'nothing'}`}</span></div>` : nothing}
              </div>
            </div>`;
          })}
        </div>
      </div>
      <div class="sd-bar">
        ${!final ? html`<button type="button" class="btn-3d btn-primary sd-next" @click=${() => this._nextRound()}>${R === 0 ? 'Play round 1' : R === total ? 'See the final score' : `Next: round ${R + 1}`}</button>` : nothing}
        ${final ? html`<button type="button" class="btn-3d btn-secondary sd-replay" @click=${() => { this._round = 0; this._bumped = null; }}>Watch the rounds again</button>` : nothing}
      </div>
    </section>`;
  }

  /** Plain: the same comparison as a ledger table, all rows at once, no rounds. */
  _renderLedger(sd) {
    const n = this._n;
    return html`<div class="ledger-wrap">
      <p class="ledger-h">${this._sdc('ledgerH')}</p>
      <p class="ledger-sub">${this._sdc('ledgerSub')}</p>
      <table class="ledger">
        <thead><tr><th scope="col">Situation</th><th scope="col">${this._sdc('ledgerObs')}</th>${n.columns.map((c) => html`<th scope="col">${t(c.label)}</th>`)}</tr></thead>
        <tbody>${sd.rounds.map((r) => html`<tr>
          <th scope="row"><markdown-renderer inline .content=${t(n.rows.find((x) => x.id === r.rowId)?.text)}></markdown-renderer></th>
          <td>${this._outText(r.observed)}</td>
          ${r.calls.map((c) => html`<td class="m">${c.wins ? html`<span class="y">${this._sdc('ledgerYes')}</span>` : html`<span class="n">${this._sdc('ledgerNo', { out: this._outText(c.predicted) })}</span>`}</td>`)}
        </tr>`)}</tbody>
        <tfoot><tr><th scope="row">${this._sdc('ledgerFoot')}</th><td></td>${n.columns.map((c) => html`<td>${sd.tally[c.id]} of ${sd.total}</td>`)}</tr></tfoot>
      </table>
      <p class="ledger-ref">${this._sdc('ledgerRef', { right: sd.calledRight, calls: sd.calls })}</p>
    </div>`;
  }

  renderInput() {
    if (!this._data) return html``;
    return html`<div class="pg-wrap">
      ${this._renderGrid()}
      ${this._renderPalette()}
      ${this._renderStakes()}
      ${this._renderPlay()}
      ${this._renderShowdown()}
      ${this._renderWhy()}
    </div>`;
  }

  /** Worlds mode scrolls to its own sim while playing: no floating "See it happen" badge. */
  _renderSimFab() {
    if (this._f?.reveal === 'worlds') return '';
    return super._renderSimFab();
  }

  /** The verdict waits for the reveal; the explanation sim moves into the play strip in worlds mode. */
  _renderContent() {
    const result = this._isRevealed && this._result && this._phase === 'done' ? this._result : null;
    const stemText = t(this._data.stem);
    const playOwnsSim = this._f.reveal === 'worlds' && this._data.simulation?.src && this._data.simulation.role !== 'setup';
    return html`
      <div class="stem">${stemText ? html`<markdown-renderer .content=${stemText}></markdown-renderer>` : ''}</div>
      <div class="input-row">${this.renderInput()}</div>
      ${result ? html`
        <div style="overflow-x: hidden; padding-bottom: 4px;">
          <feedback-banner .type=${result.isCorrect ? 'correct' : (result.score > 0 ? 'partial' : 'incorrect')} .message=${result.feedback || ''}></feedback-banner>
        </div>
        <question-explanation .explanation=${this._data.explanation} .explanationSlide=${this._data.explanationSlide}
          .bundleId=${this._ctx?.bundleId} ?revealed=${this._isRevealed}></question-explanation>
      ` : ''}
      ${!playOwnsSim && result ? this._renderCompanionSimulation('explanation') : ''}
    `;
  }
}

// The enums the kit exporter reads must stay literal in the schema above; keep them in step with the core.
if (REVEALS.join() !== 'worlds,cells' || SKINS.join() !== 'table,showdown') console.warn('[predict-grid] schema enums out of step with predictGrid.js');

customElements.define('predict-grid-v1', PredictGrid);
