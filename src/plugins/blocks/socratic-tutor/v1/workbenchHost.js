/**
 * workbenchHost.js — Dual-mode causal sandbox host for `socratic-tutor@1`.
 *
 * 1. Always renders `workbench.modelBoundaries` in a visible "Sandbox model limits" note.
 * 2. If `workbenches[workbenchId]` maps to a JS `SceneClass` module, mounts it,
 *    applies preset `params`, locks/hides controls not in `preset.interactiveControls`,
 *    and forwards `source === "learner"` observations to `onObserve` + `A11yAnnouncer`.
 * 3. If no JS `SceneClass` is mapped (or loading fails), automatically renders an
 *    accessible Declarative Sandbox Card directly from `workbenches.json` with
 *    interactive controls for `preset.interactiveControls`, locked read-only
 *    indicators for unlisted controls, and live `preset.observations[control][value]`
 *    readouts + `A11yAnnouncer` announcements.
 *
 * Domain-agnostic: zero subject-specific branches.
 */

import { html, nothing } from 'lit';
import { SimulationLoader } from '../../../../core/SimulationLoader.js';
import { A11yAnnouncer } from '../../../../core/A11yAnnouncer.js';
import { emitObservation, episodeStatesOf, applyEpisodeState } from '../../../../simulations/base/SceneWorlds.js';
import { resolveLocalized } from '../../../../core/socratic/socraticGraph.js';

function humanizeControlName(id) {
  return String(id || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[-_]+/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}

function humanizeValue(val) {
  return String(val ?? '')
    .replace(/[-_]+/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}

function getSceneControlDef(sceneInstance, controlId) {
  const list = sceneInstance?.constructor?.CONTROLS;
  if (!Array.isArray(list)) return null;
  return list.find((c) => c && c.id === controlId) || null;
}

function labelForControlName(sceneInstance, controlId) {
  const def = getSceneControlDef(sceneInstance, controlId);
  if (def && typeof def.label === 'string' && def.label.trim()) return def.label.trim();
  return humanizeControlName(controlId);
}

function labelForControlValue(sceneInstance, controlId, val) {
  const def = getSceneControlDef(sceneInstance, controlId);
  if (def && Array.isArray(def.options)) {
    const match = def.options.find((o) => o && String(o.value) === String(val));
    if (match && typeof match.label === 'string' && match.label.trim()) return match.label.trim();
  }
  return humanizeValue(val);
}

/**
 * Looks up the localized observation readout text for `(preset, controlId, value)`.
 */
export function lookupPresetObservation(preset, controlId, value, locale = 'en') {
  const obsMap = preset?.observations?.[controlId];
  if (!obsMap) return '';
  if (typeof obsMap === 'string' || typeof obsMap.en === 'string') {
    return resolveLocalized(obsMap, locale).replace(/\{\{\s*value\s*\}\}/g, String(value));
  }
  const entry = obsMap[String(value)];
  return entry ? resolveLocalized(entry, locale) : '';
}

/**
 * Mounts an optional JS `SceneClass` workbench module when configured in
 * `blockData.workbenches[workbenchId]`.
 */
export async function mountWorkbenchScene(hostEl, src, bundleId, {
  preset = null,
  presetId = null,
  onLearnerObservation = null,
  requestUiUpdate = null,
} = {}) {
  const mod = await SimulationLoader.loadModule(src, bundleId);
  const SceneClass = SimulationLoader.resolveSceneClass(mod);
  const isPortrait = typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(orientation: portrait)').matches;

  await SimulationLoader.markHost(hostEl, bundleId);
  const scene = new SceneClass(hostEl, { isPortrait });
  scene.allowResume = true;
  scene.hostRole = 'socratic-workbench';
  if (typeof requestUiUpdate === 'function') scene.requestUiUpdate = requestUiUpdate;
  scene._onObservation = (detail) => {
    if (!detail || detail.source !== 'learner') return;
    onLearnerObservation?.(detail.control, detail.value);
  };

  await scene.setup();
  applyWorkbenchPresetToScene(scene, preset, presetId);
  if (hostEl && preset?.onInteractObserve && typeof hostEl.addEventListener === 'function') {
    const onPtr = () => {
      if (scene._workbenchReadOnly || scene._applyingEpisodeState) return;
      const obs = scene._wbOnInteractObserve;
      if (obs && obs.control && obs.value !== undefined) {
        onLearnerObservation?.(obs.control, obs.value);
      }
    };
    hostEl.addEventListener('pointerup', onPtr);
    scene._wbPtrCleanup = () => hostEl.removeEventListener('pointerup', onPtr);
  }
  if (typeof scene.start === 'function') scene.start();
  if (typeof scene.resume === 'function') scene.resume();
  return { scene, SceneClass };
}

/**
 * Applies preset params and locks controls outside `preset.interactiveControls`
 * on a mounted `SceneClass` instance without emitting learner observations.
 */
export function applyWorkbenchPresetToScene(scene, preset, presetId = null) {
  if (!scene || !preset) return;
  const interactive = Array.isArray(preset.interactiveControls)
    ? [...preset.interactiveControls]
    : [];
  scene._applyingEpisodeState = true;
  scene._episodeInteractiveControls = interactive;
  scene._workbenchReadOnly = Boolean(preset.readOnly);
  scene._wbOnInteractObserve = preset.onInteractObserve || null;
  try {
    if (typeof scene.setInteractiveControls === 'function') {
      scene.setInteractiveControls(interactive);
    }
    if (preset.episodeState && episodeStatesOf(scene)?.[preset.episodeState]) {
      applyEpisodeState(scene, preset.episodeState);
    } else if (typeof preset.beat === 'number' && typeof scene.onBeatChange === 'function') {
      scene.onBeatChange(preset.beat, preset.beatCount ?? Math.max(1, preset.beat + 1));
    }
    if (preset.world && typeof scene.setWorld === 'function') {
      scene.setWorld(preset.world);
    }
    if (typeof scene.applyPreset === 'function') {
      scene.applyPreset(presetId, preset);
    } else if (preset.params && typeof preset.params === 'object') {
      if (typeof scene.applyPresetParams === 'function') {
        scene.applyPresetParams(preset.params, interactive, presetId);
      } else if (typeof scene.onControlChange === 'function') {
        for (const [k, v] of Object.entries(preset.params)) {
          scene.onControlChange(k, v);
        }
      }
    }
    scene.requestUiUpdate?.();
  } finally {
    scene._applyingEpisodeState = false;
  }
  scene.animateFor?.(900);
}

export function destroyWorkbenchScene(scene) {
  if (!scene) return;
  try { scene._wbPtrCleanup?.(); } catch { /* best-effort cleanup */ }
  scene._wbPtrCleanup = null;
  scene._wbOnInteractObserve = null;
  scene._onObservation = null;
  scene._workbenchReadOnly = false;
  try { scene.destroy?.(); } catch { /* best-effort cleanup */ }
}

/**
 * Renders the WorkbenchHost card (either mounting a mapped `SceneClass` or
 * automatically rendering the accessible Declarative Sandbox Card directly
 * from `workbenches.json`).
 */
export function renderWorkbenchHost({
  workbench,
  presetId,
  hasMappedScene = false,
  sceneInstance = null,
  sceneFailed = false,
  readOnly = false,
  isCompanion = false,
  controlValues = {},
  requiredObservations = [],
  observedControls = {},
  lastObservationText = '',
  locale = 'en',
  onControlInteract = null,
}) {
  if (!workbench) return nothing;
  const preset = workbench.presets?.[presetId] || null;
  const hideExternalChrome = Boolean(readOnly || (isCompanion && hasMappedScene && !sceneFailed));
  const interactiveSet = readOnly
    ? new Set()
    : new Set(Array.isArray(preset?.interactiveControls) ? preset.interactiveControls : []);
  const boundariesText = resolveLocalized(workbench.modelBoundaries, locale);
  const sceneNativeControls = (!hideExternalChrome && hasMappedScene && !sceneFailed && preset?.sceneSrc && Array.isArray(sceneInstance?.constructor?.CONTROLS))
    ? sceneInstance.constructor.CONTROLS.filter((c) => c && c.id)
    : [];
  const controlsDef = workbench.controls || {};
  const controlIds = (hideExternalChrome || sceneNativeControls.length > 0) ? [] : Object.keys(controlsDef);
  const useDeclarative = !hasMappedScene || sceneFailed;

  const fireSceneControl = (controlId, value) => {
    if (readOnly || !sceneInstance) return;
    if (typeof sceneInstance.onControlChange === 'function') {
      sceneInstance.onControlChange(controlId, value);
      sceneInstance.animateFor?.(600);
      sceneInstance.requestUiUpdate?.();
    }
    const obs = preset?.onInteractObserve;
    if (obs && obs.control && obs.value !== undefined) {
      emitObservation(sceneInstance, { control: obs.control, value: obs.value, source: 'learner' });
    } else {
      emitObservation(sceneInstance, { control: controlId, value, source: 'learner' });
    }
  };

  const fireControl = (controlId, value) => {
    if (!interactiveSet.has(controlId)) return;
    if (sceneInstance && typeof sceneInstance.onControlChange === 'function') {
      sceneInstance.onControlChange(controlId, value);
      sceneInstance.animateFor?.(350);
      emitObservation(sceneInstance, { control: controlId, value, source: 'learner' });
      return;
    }
    const obsText = lookupPresetObservation(preset, controlId, value, locale);
    if (obsText) {
      A11yAnnouncer.announce(obsText);
    }
    onControlInteract?.(controlId, value, obsText);
  };

  // Compute current readout: prefer latest learner interaction, else current preset baseline readout
  let activeReadout = hideExternalChrome ? '' : lastObservationText;
  if (!hideExternalChrome && !activeReadout && preset) {
    for (const cid of interactiveSet) {
      const val = controlValues[cid] ?? preset.params?.[cid];
      if (val !== undefined) {
        const text = lookupPresetObservation(preset, cid, val, locale);
        if (text) {
          activeReadout = text;
          break;
        }
      }
    }
  }

  return html`
    <section
      class="st-workbench-card ${hideExternalChrome ? 'is-companion' : ''}"
      aria-label="Interactive sandbox: ${workbench.id}"
      data-testid=${useDeclarative ? 'st-declarative-sandbox' : 'st-scene-sandbox'}
      data-workbench-id=${workbench.id}
      data-preset-id=${presetId || ''}
    >
      ${!hideExternalChrome ? html`
        <div class="st-wb-header">
          <h3 class="st-wb-title">Sandbox: ${humanizeControlName(workbench.id)}</h3>
          ${presetId ? html`<span class="st-wb-locked-pill">Preset: ${humanizeValue(presetId)}</span>` : nothing}
        </div>
      ` : nothing}

      ${!useDeclarative ? html`
        <div id="st-wb-sim-host" class="st-wb-sim-host"></div>
      ` : nothing}

      ${boundariesText ? (hideExternalChrome ? html`
        <details class="st-boundaries-note" data-testid="st-model-boundaries">
          <summary class="st-boundaries-label">Sandbox model limits:</summary>
          <span>${boundariesText}</span>
        </details>
      ` : html`
        <div class="st-boundaries-note" data-testid="st-model-boundaries">
          <span class="st-boundaries-label">Sandbox model limits:</span>
          <span>${boundariesText}</span>
        </div>
      `) : nothing}

      ${sceneNativeControls.length ? html`
        <div class="st-wb-controls" role="group" aria-label="Simulation controls">
          ${sceneNativeControls.map((ctrl) => {
            const cid = ctrl.id;
            const curVal = (typeof sceneInstance?.getControlValue === 'function' ? sceneInstance.getControlValue(cid) : undefined)
              ?? controlValues[cid]
              ?? ctrl.value
              ?? '';
            if ((ctrl.type === 'segmented' || ctrl.type === 'select') && Array.isArray(ctrl.options)) {
              return html`
                <div class="st-wb-control-row" data-interactive-control=${cid}>
                  <span class="st-wb-ctrl-label">${ctrl.label || humanizeControlName(cid)}</span>
                  <div class="st-wb-seg" role="group" aria-label=${ctrl.label || humanizeControlName(cid)}>
                    ${ctrl.options.map((opt) => {
                      const val = typeof opt === 'object' ? opt.value : opt;
                      const lbl = typeof opt === 'object' ? (opt.label ?? String(val)) : String(opt);
                      const active = String(curVal) === String(val);
                      return html`
                        <button
                          type="button"
                          class="st-wb-seg-btn"
                          aria-pressed=${active ? 'true' : 'false'}
                          data-control-id=${cid}
                          data-control-value=${String(val)}
                          @click=${() => fireSceneControl(cid, val)}
                        >${lbl}</button>
                      `;
                    })}
                  </div>
                </div>
              `;
            }
            if (ctrl.type === 'slider' || ctrl.type === 'range') {
              return html`
                <div class="st-wb-control-row" data-interactive-control=${cid}>
                  <label class="st-wb-ctrl-label" for="st-sctl-${cid}">${ctrl.label || humanizeControlName(cid)}</label>
                  <input
                    id="st-sctl-${cid}"
                    type="range"
                    min=${ctrl.min ?? 0}
                    max=${ctrl.max ?? 100}
                    step=${ctrl.step ?? 1}
                    .value=${String(curVal)}
                    @input=${(e) => fireSceneControl(cid, Number(e.target.value))}
                  />
                  <span>${curVal}${ctrl.unit ? ` ${ctrl.unit}` : ''}</span>
                </div>
              `;
            }
            if (ctrl.type === 'toggle' || ctrl.type === 'checkbox') {
              return html`
                <label class="st-wb-control-row" data-interactive-control=${cid}>
                  <input
                    type="checkbox"
                    .checked=${Boolean(curVal)}
                    @change=${(e) => fireSceneControl(cid, e.target.checked)}
                  />
                  <span class="st-wb-ctrl-label">${ctrl.label || humanizeControlName(cid)}</span>
                </label>
              `;
            }
            return nothing;
          })}
        </div>
      ` : nothing}

      ${controlIds.length ? html`
        <div class="st-wb-controls" role="group" aria-label="Sandbox controls">
          ${controlIds.map((cid) => {
            const spec = controlsDef[cid] || {};
            const isInteractive = interactiveSet.has(cid);
            const currentVal = controlValues[cid] ?? preset?.params?.[cid] ?? spec.values?.[0] ?? spec.min ?? '';

            if (!isInteractive) {
              return html`
                <div class="st-wb-control-row is-locked" aria-disabled="true" data-locked-control=${cid}>
                  <span class="st-wb-ctrl-label">${humanizeControlName(cid)}</span>
                  <span class="st-wb-locked-pill">${humanizeValue(currentVal)} (locked)</span>
                </div>
              `;
            }

            if (spec.type === 'enum' && Array.isArray(spec.values)) {
              const quickVals = sceneInstance?.constructor?.WORKBENCH_PRESETS?.[presetId]?.quickActions;
              const visibleVals = Array.isArray(quickVals) && quickVals.length
                ? spec.values.filter((v) => quickVals.includes(v))
                : spec.values;
              return html`
                <div class="st-wb-control-row" data-interactive-control=${cid}>
                  <span class="st-wb-ctrl-label">${labelForControlName(sceneInstance, cid)}</span>
                  <div class="st-wb-seg" role="group" aria-label=${labelForControlName(sceneInstance, cid)}>
                    ${visibleVals.map((val) => {
                      const active = String(currentVal) === String(val);
                      return html`
                        <button
                          type="button"
                          class="st-wb-seg-btn"
                          aria-pressed=${active ? 'true' : 'false'}
                          data-control-id=${cid}
                          data-control-value=${String(val)}
                          @click=${() => fireControl(cid, val)}
                        >${labelForControlValue(sceneInstance, cid, val)}</button>
                      `;
                    })}
                  </div>
                </div>
              `;
            }

            if (spec.type === 'boolean') {
              return html`
                <label class="st-wb-control-row" data-interactive-control=${cid}>
                  <input
                    type="checkbox"
                    .checked=${Boolean(currentVal)}
                    @change=${(e) => fireControl(cid, e.target.checked)}
                  />
                  <span class="st-wb-ctrl-label">${humanizeControlName(cid)}</span>
                </label>
              `;
            }

            if (spec.type === 'number' || spec.type === 'range') {
              return html`
                <div class="st-wb-control-row" data-interactive-control=${cid}>
                  <label class="st-wb-ctrl-label" for="st-ctl-${cid}">${humanizeControlName(cid)}</label>
                  <input
                    id="st-ctl-${cid}"
                    type="range"
                    min=${spec.min ?? 0}
                    max=${spec.max ?? 100}
                    step=${spec.step ?? 1}
                    .value=${String(currentVal)}
                    @input=${(e) => fireControl(cid, Number(e.target.value))}
                  />
                  <span>${currentVal}</span>
                </div>
              `;
            }

            return nothing;
          })}
        </div>
      ` : nothing}

      ${requiredObservations.length ? html`
        <div class="st-wb-reqs" aria-label="Observations to test">
          ${requiredObservations.map((req) => {
            const seen = Array.isArray(observedControls[req.controlId])
              && observedControls[req.controlId].includes(String(req.value));
            const rawLbl = String(labelForControlValue(sceneInstance, req.controlId, req.value) || '');
            const chipLbl = /^test\b/i.test(rawLbl) ? rawLbl : `Test ${rawLbl}`;
            return html`
              <span class="st-wb-req-chip ${seen ? 'is-done' : ''}" data-req-obs="${req.controlId}:${req.value}">
                ${seen ? '✓' : '○'} ${chipLbl}
              </span>
            `;
          })}
        </div>
      ` : nothing}

      ${activeReadout ? html`
        <div class="st-wb-obs-readout" role="status" aria-live="polite" data-testid="st-obs-readout">
          ${activeReadout}
        </div>
      ` : nothing}
    </section>
  `;
}
