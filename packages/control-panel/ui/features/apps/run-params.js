// Apps page script: run-params.
import { pageRunRegistry, runEditEffects, runFieldViews, runOptionSources, runParameterEdit, runPreferenceKeys, runPreferenceNames, runPreferenceRead, runSettingsFeatures, runView } from '../../shared/models/run-page-model.ts';
import { platformChoiceOf, selectPlatform, switchRunSettings } from '../../shared/models/platform-choice.ts';
import { runEntryFor } from '../../shared/models/run-model.ts';
import { toast } from '../../design-system/enhancers/toast.js';
import { runFieldValues, runGroupValues } from '../../shared/models/run-settings-state.ts';
import { saveRunChoice } from './run-params/run-edit.js';
import { runPlatformOn } from '../../shared/models/portable-run-adapter.ts';
import { mountRunPresets } from './run-presets.js';
import { matchingQuality, renderIntent, renderValues } from '../../shared/models/render-settings.ts';
import { GOVERNOR_TUNING } from '../../shared/models/frame-governor-tuning.ts';
import { fieldFocusSelector, refreshDropdown } from '../../design-system/design-system.js';
import { appSettingTabs } from '../../shared/models/app-setting-sections.ts';
import { mountControllerIsland } from '../hands/controller-mapping.js';
import { platformCapabilities } from '../../shared/models/platform-declarations.ts';
import { hideSettingsCard, showSettingsCard } from '../settings/settings-card.tsx';
import { followStartedJobInPlace, reserveJobProgress } from '../console/rebuild-dialog.ts';
import { isRestartingResponse } from '../shell/navigation.js';
import { isPanelNetworkError } from '../../shared/models/panel-availability.ts';
import { currentHandPresetBadge, handsOffered, handsRunOnPlatform, isHeadset, platformFlow, preferenceId, projectById, projectRunning, projectSurface, refreshHandPresetStatus, representProject, runOverrides, runProject, savedManifest, selected, watchStatusFields } from './detail.js';
import { loadMonitors, loadProjects, loadRun, monitorsQuiet, monitorsRequest, pluginRequests, pluginsView } from './loading.js';
import { $, state } from './core.js';
import { activity, api, busyFields, renderSettingsStatus, report, runSettingsRecovery, settingsOfShownTab, settingsWriter, shownSettings } from './api.js';
import { animateDetailHeights, cursorScaleDraftBase, editedFields, renderDetail, settingsRefreshPending } from './workflow.js';
import { renderRun } from './host-run.js';
import { restartPanel } from './header.js';
import { renderJobsSoon } from './debug.js';
import { ANTIALIAS_CHOICES, antialiasOrder } from './run-params/rendering-model.js';
import { presetsSlot, syncRunPresets } from './run-params/presets.js';

export let pendingRunValues;

export let cursorPreviewImages;

export let ANTIALIAS_MENU_CHOICES;

export let wiredSliders;

export let settingsView;

export let settingsActions;

export let previewProjectionChannel;

export let legacyPreviewProjectionChannel;

export function init() {

pendingRunValues = state.pendingRunValues;

/**
 * The cursor itself, whole, as the runtime draws it: the scene arrow, the drawn system pointer (System, and Auto where it
 * resolves to the system pointer), or the ring. A data URL and its width-to-height ratio, made once per style; null before
 * the drawing code has loaded. Its size follows the scale (cursorPreviewShare).
 */
cursorPreviewImages = new Map();

ANTIALIAS_MENU_CHOICES = ANTIALIAS_CHOICES.filter(([id]) => id !== 'on').sort(([a], [b]) => antialiasOrder(a) - antialiasOrder(b));

// Mouse Scale and App ranges: the number is the form field; the slider only mirrors and commits it (drawn by the React blocks).
wiredSliders = new WeakSet();

/**
 * The Runtime and Application cards are React (features/settings/settings-card.tsx). They draw one model, built here from the panel's
 * state: Runtime's GENERAL, MOUSE, HANDS, DEBUG and RENDER where the active Run platform applies them, and the Application
 * card's tabs, always present. `p` is the app on the tab shown, whose run lock applies; `rp` is the app as the Run tab
 * shows it.
 */
settingsView = state.settingsView;

settingsActions = {
  animateHeights: (render, card) => animateDetailHeights(render, card),
  presetsSlot,
  syncRunPresets: (slot) => syncRunPresets(slot),
  // The controller map stays imperative (controller-mapping.js): the island is filled and wired here, and undone on removal.
  // Its bindings are the Headset Run value `controllers`, so a binding edit is a Run edit the block's preset menu shows.
  mountControllers(island, hand) {
    const { p, rp } = settingsView, running = projectRunning(p), hands = hand ? [hand] : settingsView.hands;
    const saved = () => settingsView.rp?.id === rp.id ? settingsView.rp.runSettingsView?.values?.controllers ?? null : null;
    const edit = (change) => saveRunChoice(rp.id, () => shownSettings(rp.id).edit(rp.id, (view) => runGroupValues(view.values, 'controllers', change(view.values.controllers ?? null))), { name: 'controllers' });
    return mountControllerIsland(island, rp, { hands, api, report, running, saved, edit, heading: !hand });
  },
  afterRender: (card) => watchStatusFields(card),
  restartPanel: () => { void restartPanel().catch(report); },
  // A package makes its data folder on its first start, so before that the panel opens the nearest folder above it.
  openDomainFolder(folder) {
    const leaf = (path) => path.split('\\').filter(Boolean).at(-1) ?? path;
    void api('POST', '/api/packages/open-data-folder', folder).then(({ folder: wanted, opened }) => {
      if (opened !== wanted) toast({ id: 'domain-folder', title: 'Folder not created yet', message: `${leaf(wanted)} is created when the built app first starts. Opened ${leaf(opened)} instead.` });
    }).catch(report);
  },
};

previewProjectionChannel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('app-preview-projection');

legacyPreviewProjectionChannel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('xrb-preview-projection');
}

export { devMode, flatMode } from './run-params/preferences.js';
export { settleRunValues, runBlocker, headsetRunBlocker, runRowToggles } from './run-params/run-fields.js';
export { saveRunChoice, editRunParameter } from './run-params/run-edit.js';
export { runPresetMenu, runPresetSlot, runPresetFor } from './run-params/presets.js';
export { cursorScaleRange, rememberedCursorDot, rememberCursorDot } from './run-params/cursor.js';
export { settingsManifestFor, setGovernorTuningLive, pointerChoices } from './run-params/settings-models.js';
export { FOLLOW_RENDERING, appSettingRun, headsetRender, headsetRenderValues, headsetUnsavedRender, holdLayerRefresh } from './run-params/rendering-model.js';
export { wireNumberSlider, clearAppSettingError, currentNumberValue, restoreNumberSlider, discardNumberEdit, renderSettingsRollback, syncNumberSlider, restoreAppSettingsFields, hasAppSettingSlider } from './run-params/number-sliders.js';
export { settingsHost, showSettings, focusIn, giveFocusBack, settingsFocus, dropSettings, redrawSettingsCard, refreshSettings } from './run-params/settings-card.js';
export { previewTokenKey, startManagedRun, stopManagedRun, vscodeLink } from './run-params/managed-run.js';
