import { cursorScaleDraftBase, editedFields, settingsRefreshPending, renderDetail } from '../workflow.js';
import { state, $ } from '../core.js';
import { runProject, selected, runOverrides } from '../detail.js';
import { refreshDropdown } from '../../../design-system/design-system.js';
import { wiredSliders } from '../run-params.js';
import { redrawSettingsCard } from './settings-card.js';
import { POINTER_DOT_SCALE } from '../../../shared/models/headset-pointer.ts';
import { savedMr } from '../../../shared/models/environment-mr.ts';
import { liveEnvironmentView } from '../detail/live-environment.ts';
import { cursorScaleRange, showCursorPreviewScale } from './cursor.js';
import { headsetRenderValues } from './rendering-model.js';

const ENVIRONMENT_PERCENTS = { environmentBrightness: 'brightness', environmentTintStrength: 'strength' };

export function wireNumberSlider(slider) {
  if (wiredSliders.has(slider)) return;
  wiredSliders.add(slider);
  const number = slider.parentElement.querySelector('input[type="number"]');
  slider.addEventListener('input', () => { number.value = slider.value; syncNumberSlider(number); });
  slider.addEventListener('change', () => number.dispatchEvent(new Event('change', { bubbles: true })));
  number.addEventListener('input', () => {
    if ((number.name === 'cursorScale' || number.name === 'pointerDotScale' || number.name in ENVIRONMENT_PERCENTS) && !cursorScaleDraftBase.has(number)) cursorScaleDraftBase.set(number, Number(number.defaultValue));
    editedFields.add(number);
    if (number.validity.valid) syncNumberSlider(number);
  });
  number.addEventListener('blur', () => {
    // Reverting the text before blur fires no change. Finish the form edit against the latest project.
    if (editedFields.has(number)) discardNumberEdit(number);
  });
  syncNumberSlider(number);
}

export function clearAppSettingError(input) {
  if (!state.fieldErrors[input.name]) return;
  delete state.fieldErrors[input.name];
  // Every field this reaches is drawn by the React card, which takes its error from the model.
  redrawSettingsCard();
}

export function currentNumberValue(number) {
  const p = runProject(selected());
  if (!p?.manifest) return;
  const live = runOverrides(p);
  if (number.name === 'cursorScale') return live?.cursor?.cursorScale ?? p.manifest.cursorScale ?? cursorScaleRange().default;
  if (number.name === 'rendering.foveation') return headsetRenderValues(p).foveation;
  if (number.name in ENVIRONMENT_PERCENTS) {
    const live = liveEnvironmentView(p), key = ENVIRONMENT_PERCENTS[number.name];
    return live?.pendingMr?.[key] ?? live?.confirmedMr?.[key] ?? savedMr(p.manifest.headset?.environment)[key];
  }
  if (number.name === 'pointerDotScale') return live?.headset?.pointer?.dotScale ?? p.manifest.headset?.pointer?.dotScale ?? POINTER_DOT_SCALE.default;
  const id = number.name.slice('appSettings.'.length);
  return live?.appSettings?.[id] ?? p.manifest.appSettingValues?.[id] ?? p.manifest.appSettings?.find(s => s.id === id)?.default;
}

export function restoreNumberSlider(number) {
  if (!number?.matches('input[type="number"]') || !number.closest('.cursor-scale-row, .app-setting-range-row')) return;
  const value = currentNumberValue(number);
  if (value === undefined) return;
  if (!editedFields.has(number) || document.activeElement !== number) number.value = String(value);
  number.defaultValue = String(value);
  syncNumberSlider(number, value);
}

export function discardNumberEdit(number) {
  editedFields.delete(number);
  cursorScaleDraftBase.delete(number);
  if (!settingsRefreshPending) return restoreNumberSlider(number);
  // A press on a different stepper can cause this blur. Give it the new value before the click runs,
  // but leave its button in place until the press (or the browser's Tab navigation) has finished.
  number.form.querySelectorAll(':is(.cursor-scale-row, .app-setting-range-row) input[type="number"]').forEach(restoreNumberSlider);
  setTimeout(() => { if (number.isConnected && settingsRefreshPending) renderDetail(); });
}

export function renderSettingsRollback(name) {
  // Focus may already be on an unrelated control. Restore the failed field before the ordinary form refresh.
  if (name) restoreNumberSlider($(`#component-settings input[type="number"][name="${CSS.escape(name)}"]`));
  renderDetail();
  for (const dropdown of document.querySelectorAll('#settings .dropdown, #component-settings .dropdown')) refreshDropdown(dropdown);
}

export function syncNumberSlider(number, value = number.value) {
  const slider = number.closest('.cursor-scale-row, .app-setting-range-row')?.querySelector('input[type="range"]');
  if (!slider) return;
  slider.value = value;
  if (slider.hasAttribute('data-cursor-scale-range')) return showCursorPreviewScale(slider.valueAsNumber);
  const unit = slider.dataset.appSettingRange;
  if (unit) slider.setAttribute('aria-valuetext', `${slider.value}${unit}`);
}

// Restore reverted controls in place, not the whole form. An input may already contain a newer, uncommitted draft.
export function restoreAppSettingsFields(previous, saved) {
  for (const setting of saved?.appSettings ?? []) {
    const name = setting.id;
    const optimistic = previous?.appSettingValues?.[name] ?? setting.default;
    const restored = saved.appSettingValues?.[name] ?? setting.default;
    if (optimistic === restored) continue;
    const input = $('#component-settings')?.querySelector(`[name="appSettings.${CSS.escape(name)}"]`);
    if (!input || input.disabled) continue;
    if (setting.type === 'toggle') {
      if (input.checked === optimistic) input.checked = restored;
    } else if (input.closest('.app-setting-range-row')) {
      restoreNumberSlider(input);
    } else if (input.value === String(optimistic)) {
      input.defaultValue = input.value = String(restored);
      const dropdown = input.closest('.dropdown');
      if (dropdown) refreshDropdown(dropdown);
    }
  }
}

export function hasAppSettingSlider(setting) {
  const { control, min, max, step } = setting;
  if (control !== 'slider' || !Number.isFinite(min) || !Number.isFinite(max) || max <= min || !Number.isFinite(step) || step <= 0) return false;
  // Use the range input's native decimal step rules rather than comparing binary floats (e.g. 0.1 + 0.2).
  const probe = document.createElement('input');
  probe.type = 'range';
  probe.min = String(min);
  probe.max = String(max);
  probe.step = String(step);
  probe.value = probe.min;
  probe.stepUp();
  return probe.valueAsNumber > min;
}
