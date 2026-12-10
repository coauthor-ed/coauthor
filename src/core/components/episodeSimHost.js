/**
 * episodeSimHost.js - Dedicated simulation host for `socratic-episode@1` (WP-4).
 *
 * Unlike `mountQuestionSimulation()` (which calls `onBeatChange(MAX_SAFE_INTEGER, MAX_SAFE_INTEGER)`),
 * this host calls `await scene.setup()` and immediately applies `EPISODE_STATES[initialState]` via
 * `SceneWorlds.applyEpisodeState()`, enforces `interactiveControls` visibility/locking, and renders
 * accessible observation readouts + live `ariaLabel` announcements.
 */

import { html, css, nothing } from 'lit';
import { SimulationLoader } from '../SimulationLoader.js';
import { A11yAnnouncer } from '../A11yAnnouncer.js';
import { controlCurrent, optValue, optLabel, toControlValue } from '../../simulations/base/SimControls.js';
import { episodeStatesOf, applyEpisodeState, emitObservation } from '../../simulations/base/SceneWorlds.js';
import { companionSimStyles, setupSimFitStyles } from './simulationHost.js';
import '../../ui/components/MediaWait.js';

export { companionSimStyles, setupSimFitStyles };

function locText(v, lang = 'en') {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object') return typeof v[lang] === 'string' ? v[lang] : (typeof v.en === 'string' ? v.en : '');
  return '';
}

/**
 * Mount a companion scene for a Socratic episode without invoking freeplay `MAX_SAFE_INTEGER`.
 * @returns {Promise<{ scene: object, SceneClass: Function }>}
 */
export async function mountEpisodeSimulation(hostEl, src, bundleId, {
  initialState = null,
  onObservation = null,
  requestUiUpdate = null,
} = {}) {
  const module = await SimulationLoader.loadModule(src, bundleId);
  const SceneClass = SimulationLoader.resolveSceneClass(module);

  const isPortrait = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    && window.matchMedia('(orientation: portrait)').matches;
  await SimulationLoader.markHost(hostEl, bundleId);

  const scene = new SceneClass(hostEl, { isPortrait });
  scene.allowResume = true;
  scene.hostRole = 'episode';
  if (typeof requestUiUpdate === 'function') scene.requestUiUpdate = requestUiUpdate;
  if (typeof onObservation === 'function') scene._onObservation = onObservation;

  await scene.setup();

  if (scene.canvas && SceneClass.WIDTH && SceneClass.HEIGHT) {
    hostEl.closest('.q-sim-host-container')?.style.setProperty('--setup-sim-canvas-aspect', String(SceneClass.WIDTH / SceneClass.HEIGHT));
  }

  if (initialState && episodeStatesOf(SceneClass)?.[initialState]) {
    applyEpisodeState(scene, initialState);
  }

  if (typeof scene.start === 'function') scene.start();
  if (typeof scene.resume === 'function') scene.resume();
  return { scene, SceneClass };
}

export function destroyEpisodeSimulation(scene) {
  if (!scene) return;
  scene._onObservation = null;
  try { scene.destroy?.(); } catch { /* best-effort cleanup */ }
}

/**
 * Apply an episode state programmatically, optionally locking controls (e.g. review mode)
 * and announcing the state's `ariaLabel`.
 */
export function applyEpisodeSceneState(scene, SceneClass, stateId, { lockAll = false, announce = true } = {}) {
  if (!scene || !stateId) return null;
  const states = episodeStatesOf(SceneClass || scene);
  if (!states?.[stateId]) return null;
  const spec = applyEpisodeState(scene, stateId);
  if (lockAll) {
    scene._episodeInteractiveControls = [];
  }
  scene.animateFor?.(1600);
  if (announce) {
    const label = locText(spec.ariaLabel);
    if (label) A11yAnnouncer.announce(label);
  }
  return spec;
}

/**
 * Look up localised observation text for `(stateId, control, value)`.
 */
export function observationTextFor(SceneClass, stateId, control, value, lang = 'en') {
  const spec = episodeStatesOf(SceneClass)?.[stateId];
  const obsEntry = spec?.observations?.[control];
  if (!obsEntry) return '';
  if (typeof obsEntry === 'string' || typeof obsEntry.en === 'string') {
    return locText(obsEntry, lang).replace(/\{\{\s*value\s*\}\}/g, String(value));
  }
  const byVal = obsEntry[String(value)];
  return locText(byVal, lang);
}

export const episodeSimHostStyles = css`
  .ep-sim-card {
    margin-top: 0;
    padding: var(--space-2) var(--space-3);
    background: var(--bg-surface);
    border-radius: var(--radius-lg);
    border: var(--rule-w) solid var(--border-color);
    box-sizing: border-box;
    min-width: 0;
  }
  .ep-sim-controls {
    margin-top: var(--space-3);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-3);
    background: var(--bg-panel);
    border-radius: var(--radius-md);
    border: 1px solid var(--border-color);
  }
  .ep-sim-ctrl-group {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-2);
    max-width: 100%;
  }
  .ep-sim-ctrl-label {
    font-size: 0.92rem;
    font-weight: var(--fw-strong);
    color: var(--text-main);
  }
  .ep-sim-seg {
    display: inline-flex;
    flex-wrap: wrap;
    border-radius: var(--radius-sm);
    overflow: hidden;
    border: var(--rule-w) solid var(--border-color);
    background: var(--bg-surface);
  }
  .ep-sim-seg-btn {
    min-height: 44px;
    min-width: 48px;
    padding: 8px 16px;
    border: none;
    border-right: 1px solid var(--border-color);
    background: var(--bg-surface);
    color: var(--text-main);
    font-family: inherit;
    font-size: 0.95rem;
    font-weight: var(--fw-strong);
    cursor: pointer;
    transition: background var(--motion-fast), color var(--motion-fast);
  }
  .ep-sim-seg-btn:last-child { border-right: none; }
  .ep-sim-seg-btn[aria-pressed="true"] {
    background: var(--primary-color);
    color: var(--on-primary);
  }
  .ep-sim-seg-btn:focus-visible {
    outline: var(--focus-ring);
    outline-offset: -2px;
  }
  .ep-sim-seg-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .ep-sim-input-ctrl {
    min-height: 44px;
    padding: 8px 12px;
    border-radius: var(--radius-sm);
    border: var(--rule-w) solid var(--border-color);
    background: var(--bg-surface);
    color: var(--text-main);
    font-family: inherit;
    font-size: 0.95rem;
  }
  .ep-obs-readout {
    margin-top: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-md);
    background: var(--primary-light);
    border: 1px solid var(--primary-color);
    color: var(--text-main);
    font-size: 0.95rem;
    line-height: 1.45;
  }
  .ep-sr {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
    user-select: none;
    -webkit-user-select: none;
  }
`;

/**
 * Render ONLY the controls listed in `EPISODE_STATES[stateId].interactiveControls`
 * plus the accessible observation readout and visually-hidden `ariaLabel`.
 */
export function renderEpisodeControls(SceneClass, scene, stateId, {
  lockAll = false,
  onLearnerChange = null,
  requestUpdate = null,
  lastObservationText = '',
} = {}) {
  if (!SceneClass) return nothing;
  const spec = episodeStatesOf(SceneClass)?.[stateId] || null;
  const ariaText = locText(spec?.ariaLabel);
  const allowed = lockAll ? [] : (spec?.interactiveControls || []);
  const controls = (SceneClass.CONTROLS || []).filter((c) => c && allowed.includes(c.id));

  const fireLearnerChange = (ctrl, rawVal) => {
    if (lockAll || !scene) return;
    const val = toControlValue(ctrl, rawVal);
    scene.onControlChange?.(ctrl.id, val);
    scene.animateFor?.(350);
    const held = scene.getControlValue?.(ctrl.id);
    const finalVal = held !== undefined ? held : val;
    emitObservation(scene, { control: ctrl.id, value: finalVal, source: 'learner' });
    onLearnerChange?.(ctrl.id, finalVal);
    requestUpdate?.();
  };

  return html`
    ${ariaText ? html`<p class="ep-sr" aria-live="polite">${ariaText}</p>` : nothing}
    ${controls.length ? html`
      <div class="ep-sim-controls">
        ${controls.map((ctrl) => {
          const cur = controlCurrent(scene, ctrl);
          if (ctrl.type === 'segmented') {
            return html`
              <div class="ep-sim-ctrl-group">
                <span class="ep-sim-ctrl-label">${ctrl.label || ctrl.id}</span>
                <div class="ep-sim-seg" role="group" aria-label=${ctrl.label || ctrl.id}>
                  ${(ctrl.options || []).map((opt) => {
                    const ov = optValue(opt);
                    const on = String(ov) === String(cur);
                    return html`
                      <button
                        type="button"
                        class="ep-sim-seg-btn"
                        aria-pressed=${on ? 'true' : 'false'}
                        data-control=${ctrl.id}
                        data-value=${String(ov)}
                        @click=${() => fireLearnerChange(ctrl, ov)}
                      >${optLabel(opt)}</button>
                    `;
                  })}
                </div>
              </div>
            `;
          }
          if (ctrl.type === 'select') {
            return html`
              <div class="ep-sim-ctrl-group">
                <label class="ep-sim-ctrl-label" for="ep-ctl-${ctrl.id}">${ctrl.label || ctrl.id}</label>
                <select
                  id="ep-ctl-${ctrl.id}"
                  class="ep-sim-input-ctrl"
                  @change=${(e) => fireLearnerChange(ctrl, e.target.value)}
                >
                  ${(ctrl.options || []).map((opt) => html`
                    <option value=${String(optValue(opt))} ?selected=${String(optValue(opt)) === String(cur)}>${optLabel(opt)}</option>
                  `)}
                </select>
              </div>
            `;
          }
          if (ctrl.type === 'slider' || ctrl.type === 'range') {
            return html`
              <div class="ep-sim-ctrl-group">
                <label class="ep-sim-ctrl-label" for="ep-ctl-${ctrl.id}">${ctrl.label || ctrl.id}</label>
                <input
                  id="ep-ctl-${ctrl.id}"
                  type="range"
                  min=${ctrl.min ?? 0}
                  max=${ctrl.max ?? 100}
                  step=${ctrl.step ?? 1}
                  .value=${String(cur ?? ctrl.value ?? 0)}
                  style="min-height: 44px; cursor: pointer;"
                  @input=${(e) => fireLearnerChange(ctrl, e.target.value)}
                />
                <span class="ep-sim-ctrl-label">${cur ?? ctrl.value ?? 0}${ctrl.suffix ?? ''}</span>
              </div>
            `;
          }
          if (ctrl.type === 'toggle' || ctrl.type === 'checkbox') {
            return html`
              <label class="ep-sim-ctrl-group" style="min-height: 44px; cursor: pointer;">
                <input
                  type="checkbox"
                  .checked=${!!cur}
                  style="width: 20px; height: 20px; accent-color: var(--primary-color);"
                  @change=${(e) => fireLearnerChange(ctrl, e.target.checked)}
                />
                <span class="ep-sim-ctrl-label">${ctrl.label || ctrl.id}</span>
              </label>
            `;
          }
          return nothing;
        })}
      </div>
    ` : nothing}
    ${lastObservationText ? html`
      <div class="ep-obs-readout" role="status" aria-live="polite" data-testid="ep-obs-readout">
        ${lastObservationText}
      </div>
    ` : nothing}
  `;
}
