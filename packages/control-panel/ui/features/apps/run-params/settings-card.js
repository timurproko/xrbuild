import { showSettingsCard, hideSettingsCard } from '../../settings/settings-card.tsx';
import { fieldFocusSelector } from '../../../design-system/design-system.js';
import { $ } from '../core.js';
import { selected, runProject } from '../detail.js';
import { runSettingsFeatures } from '../../../shared/models/run-page-model.ts';
import { platformCapabilities } from '../../../shared/models/platform-declarations.ts';
import { pluginsView } from '../loading.js';
import { buildSettingsModel, handsModel } from './settings-models.js';
import { runPresetMenu } from './presets.js';
import { projectRunView } from './run-fields.js';
import { pointerSavePending } from './pointer-saves.ts';
import { settingsView } from '../run-params.js';

/**
 * The persistent element React draws the Settings and App cards into (it adds no box of its own). renderDetail may
 * clear #detail's other children, so it is put back as the last child whenever it is not there.
 */
export let settingsHost = null;

export function showSettings(el, p, rp, focused, preserve = false) {
  settingsHost ??= Object.assign(document.createElement('div'), { className: 'settings-host' });
  if (el.lastElementChild !== settingsHost) el.append(settingsHost);
  const model = buildSettingsModel(p, rp);
  const sameScope = settingsHost.querySelector('#component-settings')?.dataset.dropdownScope === model.scope;
  showSettingsCard(settingsHost, model, { remount: !sameScope || (!preserve && !pointerSavePending(p.id)) });
  restoreSettingsFocus(focused);
}

/**
 * The control inside `root` that has keyboard focus, with a field's caret or selection. A redraw makes the controls
 * again, which drops focus: read it before the redraw and give it back after it with giveFocusBack.
 */
export function focusIn(root) {
  const active = document.activeElement;
  if (!root || active === root || !root.contains(active)) return null;
  const selection = typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd, active.selectionDirection] : null;
  return { selector: fieldFocusSelector(active), element: active, selection };
}

export function giveFocusBack(root, focused) {
  // A control with no id or name is found again only if the redraw kept it, as the Run presets button is moved into the new heading.
  const control = focused.selector ? root.querySelector(focused.selector) : root.contains(focused.element) ? focused.element : null;
  if (!control) return;
  control.focus({ preventScroll: true });
  if (focused.selection && typeof control.selectionStart === 'number') control.setSelectionRange(...focused.selection);
  // A number field reports no caret, so typing would land after its value: select the value, as keyboard focus does.
  else if (control.type === 'number') control.select();
}

/**
 * The focused control in the Settings or App card, so a person who clicked into a field while the panel was still
 * loading keeps typing into it, and one who tabbed to a heading button tabs on from it.
 */
export function settingsFocus() {
  const card = document.activeElement?.closest('#component-settings'), focused = focusIn(card);
  return focused && { ...focused, scope: card.dataset.dropdownScope };
}

export function restoreSettingsFocus(focused) {
  const card = $('#component-settings');
  // Another app or platform can use the same field names and ids: focus never moves to it.
  if (!focused || card?.dataset.dropdownScope !== focused.scope) return;
  giveFocusBack(card, focused);
}

/** The app has no Settings card in this view: its React tree and the menus the card held go. */
export function dropSettings() {
  hideSettingsCard();
  runPresetMenu?.close();
  settingsHost?.remove();
}

/** The card draws its field errors from the model (state.fieldErrors): draw it again, its controls left as they are. */
export function redrawSettingsCard() {
  const p = selected();
  if (!p?.manifest || p.manifest.kind !== 'app' || !settingsHost?.isConnected) return;
  showSettingsCard(settingsHost, buildSettingsModel(p, runProject(p)), { remount: false });
}

/** A status the card shows changed (a Hands readiness): drawn again from the page's state, its controls left as they are. */
export function refreshSettings() {
  const p = selected();
  if (!p?.manifest || p.manifest.kind !== 'app' || !settingsHost?.isConnected) return;
  const rp = runProject(p), features = runSettingsFeatures(projectRunView(rp), { capabilities: platformCapabilities(rp.manifest, pluginsView()) });
  if (!features.includes('hands') || JSON.stringify(handsModel(p, rp)) === settingsView.handsKey) return;
  showSettingsCard(settingsHost, buildSettingsModel(p, rp), { remount: false });
}
