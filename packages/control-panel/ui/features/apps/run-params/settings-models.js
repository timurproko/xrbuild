import { pluginsView, monitorsRequest, monitorsQuiet, pluginRequests } from '../loading.js';
import { projectSurface, runOverrides, projectRunning, refreshHandPresetStatus, currentHandPresetBadge, handPresetStatus } from '../detail.js';
import { hasProjectPublishers } from '../../../shared/models/project-workflow.ts';
import { platformChoiceOf, switchRunSettings, selectPlatform } from '../../../shared/models/platform-choice.ts';
import { state } from '../core.js';
import { appSettingTabs } from '../../../shared/models/app-setting-sections.ts';
import { activity, shownSettings, api, report, runSettingsRecovery } from '../api.js';
import { GOVERNOR_TUNING } from '../../../shared/models/frame-governor-tuning.ts';
import { renderDetail } from '../workflow.js';
import { runSettingsFeatures } from '../../../shared/models/run-page-model.ts';
import { platformCapabilities } from '../../../shared/models/platform-declarations.ts';
import { cursorChoices, loadCursorChoices, cursorScaleRange, autoCursorFor, cursorPreviewImage, cursorInk, rememberedCursorDot } from './cursor.js';
import { selectModel, projectRunView, runParameterFields, runDropdownModel, runSwitchModel, pendingGovernorFor, holdGovernorRequest, releaseGovernorRequest, governorRequestHeld } from './run-fields.js';
import { hasAppSettingSlider } from './number-sliders.js';
import { settingsView, settingsActions } from '../run-params.js';
import { renderModel } from './rendering-model.js';
import { audioInputs, askOnOpening, REFUSAL_HINTS } from './audio-inputs.ts';
import { shortDeviceNames } from '../../../shared/models/device-names.ts';
import { controllerChoice, controllerDotOn, handDotOn, POINTER_DOT_SCALE, POINTER_DOT_STYLES, POINTER_INPUT_LABELS, POINTER_INPUTS, pointerLook } from '../../../shared/models/headset-pointer.ts';
import { pointerFieldSaving } from './pointer-saves.ts';
import { dotStylePicture } from '../../../design-system/components/dot-style-picture.ts';
import { sharedRun } from './presets.js';
import { liveModeView } from '../detail/live-mode.ts';
import { liveEnvironmentView } from '../detail/live-environment.ts';
import { MR_PERCENT, savedMr } from '../../../shared/models/environment-mr.ts';

/**
 * Whether the Build tab packages this app for a WebXR platform: a platform whose packager declares the WebXR target
 * (the panel lists those as headsetPlatforms; today Headset). Such a package runs in a headset browser with no mouse
 * cursor, so Settings has no MOUSE there. Browser (WebXR without a platform), Desktop, Station, Run and Publish keep it.
 */
export function buildsForHeadset(p) {
  const m = p.manifest;
  return m?.target === 'webxr' && !!m.platform && (pluginsView()?.headsetPlatforms ?? []).includes(m.platform) && projectSurface(p) === 'build';
}

/** The app's manifest as it is on another platform choice, with that choice's own Display and Input. */
export function settingsManifestFor(m, choice) {
  if (choice === platformChoiceOf(m)) return m;
  try { return switchRunSettings(m, selectPlatform(m, choice), choice); } catch { return m; }
}

/** The MOUSE section; shown only where the platform's Run declaration shows the `mouse` feature (buildSettingsModel). */
export function mouseModel(p) {
  // While the app runs, its temporary cursor shows; the saved one is back when the run ends.
  const live = runOverrides(p)?.cursor;
  const m = live ? { ...p.manifest, cursor: live.cursor, cursorScale: live.cursorScale } : p.manifest;
  if (m?.kind !== 'app') return null;
  if (!cursorChoices) void loadCursorChoices();
  const styles = (cursorChoices?.styles ?? []).filter((style) => style.value !== 'ring-dot');
  const label = (value) => cursorChoices?.styles.find((style) => style.value === value)?.label ?? value;
  const stored = m.cursor ?? cursorChoices?.default ?? '', style = stored === 'ring-dot' ? 'ring' : stored;
  // A scale stored below the minimum (from before it was 1) shows, and is used, as the minimum.
  const range = cursorScaleRange(), scale = typeof m.cursorScale === 'number' ? Math.min(range.max, Math.max(range.min, m.cursorScale)) : range.default;
  const shown = stored === 'auto' ? autoCursorFor(p) : stored, image = cursorChoices ? cursorPreviewImage(shown) : null;
  // Ring's style, Ring or Ring with dot (the cursorDot field, off or on): an option of that cursor only, chosen from its
  // preview as the Pointer tab's dot style is. Cursor, its style and Scale stay live while the app runs: a change is saved
  // and reaches the running app at once.
  const dotOn = stored === 'ring-dot' || stored !== 'ring' && rememberedCursorDot(p), ringName = dotOn ? 'Ring with dot' : 'Ring';
  return {
    cursor: selectModel('cursor', style, { options: styles.map((entry) => entry.value), optionLabels: Object.fromEntries(styles.map((entry) => [entry.value, entry.label])), raw: true, busyLabel: cursorChoices ? null : 'Loading' }),
    preview: { shown, title: label(shown), image: image ? { src: image.src, ratio: image.ratio.toFixed(4) } : null },
    scale: { value: scale, min: range.min, max: range.max, step: range.step },
    ring: style === 'ring' ? { ...selectModel('cursorDot', dotOn ? 'on' : 'off', { options: ['off', 'on'], optionLabels: { off: 'Ring', on: 'Ring with dot' }, raw: true, title: `Style: ${ringName}` }),
      icons: { off: dotStylePicture('ring', cursorInk()), on: dotStylePicture('ring-dot', cursorInk()) }, label: `Ring style, ${ringName}` } : null,
  };
}

/** The inputs a stored Pointer choice holds, each read as the page draws it (`controllerChoice`, `handDotOn`). */
export function pointerChoices(p, rp) {
  const view = projectRunView(rp);
  if (!view) return null;
  const live = runOverrides(p)?.headset ?? {};
  const fields = runParameterFields(rp, view).filter(f => f.group === 'pointer');
  const field = id => fields.find(f => f.id === id);
  const value = id => live[id] !== undefined ? live[id] : field(id)?.value;
  // Each declared field shows only while Input has its input, so they say which inputs each Mode offers.
  const hands = !!field('handRay'), controllers = !!field('controllerModels');
  const handRay = !!value('handRay'), controller = controllerChoice(value('controllerModels') ?? 'realistic', value('controllerRay'));
  const look = pointerLook(rp.manifest?.headset?.pointer, live.pointer);
  return { hands, controllers, handRay, controller, look, handDot: handDotOn(look, handRay), controllerDot: controllerDotOn(look),
    disabled: !!(field('handRay')?.disabled || field('controllerModels')?.disabled) };
}

/**
 * The Pointer tab: the Controller switch draws the model, Ray pointer's Mode the rays and Dot's Mode the dots, each Mode
 * offering an input only while Input has it. Controller and the controller's ray come from the Run declaration, the look
 * from `headset.pointer`; while the app runs, this run's temporary choices show over the saved ones.
 */
export function pointerModel(p, rp) {
  const choices = pointerChoices(p, rp);
  if (!choices) return null;
  const { hands, controllers, handRay, controller, look, handDot, controllerDot } = choices;
  const saving = name => pointerFieldSaving(p.id, name);
  const offered = POINTER_INPUTS.filter(input => input === 'hand' ? hands : controllers);
  const mode = (name, chosen, title) => selectModel(name, offered.filter(input => chosen[input]), { multiple: true, raw: true, options: offered, labels: POINTER_INPUT_LABELS,
    defaultLabel: 'None', title, disabled: choices.disabled || saving(name) });
  const ray = mode('pointerMode', { hand: handRay, controller: controller.ray }, 'Which inputs draw a ray to point at controls out of reach. None draws no ray.');
  const dot = mode('pointerDotMode', { hand: handDot, controller: controllerDot }, 'Which inputs draw a dot where they point at a control. None draws no dot.');
  const colour = (name, swatchLabel, value, off) => ({ name, swatchLabel, value, disabled: off || saving(name) });
  const dotOff = !dot.value.length, styleName = POINTER_DOT_STYLES.find(style => style.value === look.dotStyle)?.label ?? look.dotStyle;
  return {
    controller: controllers ? { label: 'Controller', checked: controller.drawn, disabled: choices.disabled || saving('pointerController'),
      attributes: { id: 'settings-pointer-controller', name: 'pointerController' } } : null,
    ray: { mode: ray, colour: colour('pointerRayColor', 'Choose ray color', look.rayColor, !ray.value.length) },
    dot: {
      mode: dot,
      style: { ...selectModel('pointerDotStyle', look.dotStyle, { disabled: dotOff || saving('pointerDotStyle'), options: POINTER_DOT_STYLES.map(style => style.value),
        optionLabels: Object.fromEntries(POINTER_DOT_STYLES.map(style => [style.value, style.label])), raw: true, title: `Style: ${styleName}` }),
        icons: Object.fromEntries(POINTER_DOT_STYLES.map(style => [style.value, dotStylePicture(style.value, look.dotColor)])), label: `Dot style, ${styleName}` },
      colour: colour('pointerDotColor', 'Choose dot color', look.dotColor, dotOff),
      scale: { name: 'pointerDotScale', disabled: dotOff || saving('pointerDotScale'), value: look.dotScale, min: POINTER_DOT_SCALE.min, max: POINTER_DOT_SCALE.max, step: POINTER_DOT_SCALE.step },
    },
    preview: { models: controllers ? controller.drawn ? 'realistic' : controller.ray ? 'simple' : 'off' : null, hands,
      handRay: hands && handRay, controllerRay: controllers && controller.ray, handDot: hands && handDot, controllerDot: controllers && controllerDot, look },
  };
}

/** Own app settings as the APP section's controls: each setting's type picks its control (settings-model data, never markup). */
/**
 * The app's own settings as APPLICATION tabs: General (the settings no section names), then the sections its app.json
 * declares in `appSettingSections` (Sound), each with its controls. Sections marked `subtab` are small tabs of the first.
 */
export function appOwnSections(rp) {
  const settings = rp.manifest?.appSettings ?? [];
  if (rp.manifest?.kind !== 'app' && !settings.length) return [];
  const values = { ...rp.manifest.appSettingValues, ...runOverrides(rp)?.appSettings };
  const control = setting => {
    const name = `appSettings.${setting.id}`, label = setting.label, value = values[setting.id] ?? setting.default;
    if (setting.type === 'enum') return { kind: 'select', select: { label, ...selectModel(name, value, { raw: true,
      options: setting.choices.map(choice => choice.id), optionLabels: Object.fromEntries(setting.choices.map(choice => [choice.id, choice.label])) }) } };
    if (setting.type === 'toggle') return { kind: 'boolean', label, name, checked: !!value };
    if (setting.type === 'text') {
      return { kind: 'text', label, name, value: value ?? '', error: state.fieldErrors[name] ?? null, maxLength: setting.maxLength, url: setting.format === 'url' };
    }
    const bounds = { min: setting.min, max: setting.max, step: setting.step };
    if (hasAppSettingSlider(setting)) return { kind: 'range', label, name, value, ...bounds, unit: setting.unit ?? '', error: state.fieldErrors[name] ?? null };
    return { kind: 'number', label, name, value, ...bounds, error: state.fieldErrors[name] ?? null };
  };
  const section = tab => ({ key: tab.key, title: tab.title, controls: tab.settings.map(control) });
  return appSettingTabs(settings, rp.manifest.appSettingSections).map(tab => tab.subtabs ? { ...section(tab), subtabs: tab.subtabs.map(section) } : section(tab));
}

/**
 * The Other tab's Domain (section key `main`): where a built Windows package keeps its data. It is a Desktop Run value, so a
 * preset saves it and Station, which builds from Desktop's values, shares it. The hint is the folder alone, written as it is,
 * and `folder` is what the Open folder button asks the panel to check and open: the Domain's own folder, or the app's
 * folder under Apps where it has no Domain.
 */
export function mainModel(p, rp) {
  if (rp.manifest?.kind !== 'app' || rp.runSettingsPlatform !== 'desktop') return null;
  const packaging = rp.manifest.target !== 'webxr' && p.packaging?.packageId ? p.packaging : p.packagingChoices?.['host:'];
  const id = packaging?.packageId, domain = rp.manifest.domain ?? '';
  const target = id && (domain ? `%LOCALAPPDATA%\\..\\LocalLow\\${domain}\\${id}` : `%LOCALAPPDATA%\\Apps\\${id}`);
  return { kind: 'text', label: 'Domain', name: 'domain', value: domain, hint: target || undefined, hintAsWritten: true, error: state.fieldErrors.domain ?? null, maxLength: 64, url: false,
    disabled: projectRunning(p), title: projectRunning(p) ? 'Stop the app to change its Domain' : undefined, folder: id ? { domain, packageId: id } : null };
}

/**
 * APPLICATION, the card under Runtime, always present: the app's own settings (General and its declared sections), then the
 * settings of each library it exposes (UI Kit's Theme), then its controller mapping where the platform has controllers, each
 * a tab. Each keeps its own storage and live behaviour; only the controller bindings are a Run value (Headset's `controllers`).
 */
export function appModel(p, rp, hands) {
  const m = rp.manifest, live = runOverrides(rp)?.componentSettings;
  const libraries = (rp.componentGroups ?? []).map(group => {
    const value = name => live?.[group.id]?.[name] ?? m.componentSettings?.[group.id]?.[name] ?? group.values[name];
    const values = Object.fromEntries(Object.keys(group.parameters).map(name => [name, value(name)]));
    // A parameter with `when` shows only while its sibling parameters have those values (Accent colour for Accent).
    const shown = Object.entries(group.parameters).filter(([, parameter]) => Object.entries(parameter.when ?? {}).every(([sibling, wanted]) => values[sibling] === wanted));
    // The app's own library is the app's settings (the App tab). Another app's library is named by that app; one named like
    // the App tab says it is a library, so the two read apart.
    const own = group.id === p.key;
    const title = !own && group.label.trim().toLowerCase() === 'app' ? `${group.label} (library)` : group.label;
    // A next-start setting is read once at the app's start: it stays drawn with its value and cannot change while the app runs.
    const running = projectRunning(p), lockedTitle = 'Stop the app to change this; it applies at the next start';
    const fields = shown.map(([name, parameter]) => {
      const full = `componentSettings.${group.id}.${name}`;
      if (parameter.type === 'heading') return { kind: 'heading', label: parameter.label, name: full, ...(parameter.subtab ? { subtab: true } : {}) };
      const disabled = parameter.lock === 'next-start' && running, hold = disabled ? lockedTitle : undefined;
      if (parameter.type === 'color') return { kind: 'color', label: parameter.label, name: full, value: values[name], error: state.fieldErrors[full] ?? null, disabled };
      if (parameter.type === 'toggle') return { kind: 'boolean', label: parameter.label, name: full, checked: values[name] === 'on', disabled, title: hold, error: state.fieldErrors[full] ?? null };
      if (parameter.type === 'device') {
        const device = deviceSelect(full, values[name], rp, disabled, hold);
        return { kind: 'select', select: { label: parameter.label, ...device.select }, ...(device.missing ? { warning: 'The chosen microphone is not connected' } : {}) };
      }
      const options = parameter.options.map(option => option.value), optionLabels = Object.fromEntries(parameter.options.map(option => [option.value, option.label]));
      const several = parameter.type === 'several';
      return { kind: 'select', select: { label: parameter.label, ...selectModel(full, several ? (values[name] ? values[name].split('|') : []) : values[name], { options, optionLabels, raw: true, multiple: several, disabled, title: hold }) } };
    });
    // A colour declared right after the dropdown it applies for (Accent's, after Theme) is that dropdown's: no label of its
    // own, its swatch follows the dropdown.
    const follows = index => {
      const on = Object.keys(shown[index][1].when ?? {}), before = fields[index - 1];
      return shown[index][1].type === 'color' && index > 0 && on.length === 1 && on[0] === shown[index - 1][0] && before.kind === 'select' && !before.select.multiple;
    };
    return { id: group.id, title, own, fields: fields.flatMap((field, index) => follows(index) ? [] : index + 1 < fields.length && follows(index + 1) ? [{ ...field, color: fields[index + 1] }] : [field]) };
  });
  return { own: appOwnSections(rp), libraries, controllers: hands.length ? { running: projectRunning(p), hands } : null };
}

/**
 * A `device` setting as a dropdown: the system's own device first, then the computer's devices by their short names. Only a
 * Desktop or Browser run happens on the computer whose devices this page can list; a headset has its own, so it offers the
 * system's alone. While the browser hides the names, opening the list asks for them. A chosen device that is not there stays
 * shown as not connected, and the app uses the system's meanwhile; `missing` says so.
 */
function deviceSelect(name, value, rp, disabled, title) {
  const headset = (pluginsView()?.headsetPlatforms ?? []).includes(rp.runSettingsPlatform), list = headset ? { state: 'ready', names: [], named: true, refusal: null } : audioInputs();
  const chosen = value.startsWith('device:') ? value.slice('device:'.length) : null;
  // Whether the chosen one is connected is known only once the browser shows the names.
  const missing = chosen !== null && list.state === 'ready' && list.named && !list.names.includes(chosen);
  const devices = [...new Set([...list.names, ...(chosen === null ? [] : [chosen])])], short = shortDeviceNames(devices);
  const labels = { default: 'System default', ...Object.fromEntries(devices.map(device => [`device:${device}`, missing && device === chosen ? `${short[device]} (not connected)` : short[device]])) };
  return { missing, select: { ...selectModel(name, value, { options: ['default', ...devices.map(device => `device:${device}`)], optionLabels: labels, raw: true, disabled: disabled || list.state === 'loading',
    title: headset ? 'A headset uses its own microphone' : title, busyLabel: list.state === 'loading' ? 'Refreshing' : null }),
  ...(headset ? {} : { owner: { onClick: askOnOpening, onKeyDown: askOnOpening }, hint: !list.named && list.refusal ? REFUSAL_HINTS[list.refusal] : undefined }) } };
}

/** What a Hands preset holds that a headset cannot use, as the status pill of its Hands tab says it. */
function headsetPresetBadge(presetId) {
  const provider = pluginsView()?.handAvailability?.[presetId]?.native?.provider, skipped = [], camera = provider?.transport === 'native' ? provider : null;
  if (camera) skipped.push(`${camera.label} runs on Desktop only; the headset's own hand tracking is used`);
  if (handPresetStatus.get(presetId)?.value?.meshSelected) skipped.push('the hand mesh draws on Desktop only');
  return skipped.length
    ? { tone: 'neutral', label: 'Partly applies', tip: `On a headset ${skipped.join('; ')}. The preset's appearance, drawing and correction layers apply.` }
    : { tone: 'neutral', label: 'Ready', tip: "The preset's appearance, drawing and correction layers apply to the headset's hands" };
}

/** Hands settings belong to apps that take hand input where the platform runs the preset's hands; its readiness shows beside it. */
export function handsModel(p, rp) {
  const m = rp.manifest, presets = (rp.handPresets ?? []).filter(preset => preset.id !== 'default');
  // An unset choice follows the list's first preset; a chosen one that was deleted stays chosen and says so.
  // `default` and `custom`, which an app may still hold from before, are no preset of the list: they read as unset.
  const chosenPreset = ['default', 'custom'].includes(m.handPreset) ? undefined : m.handPreset;
  const missingPreset = !!chosenPreset && !presets.some(preset => preset.id === chosenPreset);
  const appPreset = chosenPreset ?? presets[0]?.id ?? '', presetId = missingPreset ? '' : appPreset;
  if (presetId) refreshHandPresetStatus(presetId);
  // A headset's hands come from WebXR, so the preset's tracker and its hand mesh do not apply there; the rest does.
  const headset = projectRunView(rp)?.entry.declaration.platform === 'headset';
  const badge = presetId ? headset ? headsetPresetBadge(presetId) : currentHandPresetBadge(presetId, rp.id) : null;
  return {
    select: selectModel('handPreset', appPreset, { options: presets.map(preset => preset.id), raw: true, defaultLabel: 'No presets', disabled: projectRunning(p) || !presets.length,
      optionLabels: { ...Object.fromEntries(presets.map(preset => [preset.id, preset.name])), ...(missingPreset ? { [appPreset]: 'Deleted preset (not available)' } : {}) } }),
    presetId,
    status: badge ? { projectId: rp.id, tone: badge.tone ?? 'neutral', label: badge.label ?? '', tooltip: badge.tip ?? '' } : null,
    // What hand plugins use (e.g. the tracking library version), after the preset's status.
    inUse: headset ? [] : (state.plugins?.handsInUse ?? []).filter(item => item?.text).map(item => ({ text: item.text, running: !!item.running })),
  };
}

/** DEBUG: the Overlay switch and the Close button, saved for the app's next runs. */
export function debugModel(rp) {
  // Presets: any of the Debug library's, in its order; a deleted one is silently gone. The overlay needs at least one.
  const layouts = activity.debug.layouts(), chosen = activity.debug.selection(rp);
  return {
    layouts: selectModel('debugLayouts', chosen, { options: layouts.map(layout => layout.id), optionLabels: Object.fromEntries(layouts.map(layout => [layout.id, layout.name])),
      raw: true, multiple: true, defaultLabel: layouts.length ? 'None' : 'No presets', disabled: !layouts.length }),
    overlay: { on: activity.debug.overlayOn(rp), empty: !chosen.length },
    closeButton: rp.manifest?.closeButton === true,
  };
}

/**
 * The Environment group under Output: VR has the Color swatch, MR has Brightness and Tint (a swatch and its Strength), each keeping the other Output's choice.
 * While the app runs, the last value the headset confirmed shows, and a control waiting for the headset is disabled and says Refreshing.
 */
export function environmentModel(p, rp, output) {
  if ((output !== 'vr' && output !== 'mr') || rp.manifest?.kind !== 'app') return null;
  const live = projectSurface(rp) === 'display' ? liveEnvironmentView(rp) : null;
  // Saved MR on a native VR session (the fallback, or recovery) is MR intent: a VR Environment is hidden, as for MR, though Output reads VR; that session has no room to draw over either.
  if (live?.mrFallback || (live?.native && (output === 'mr' || rp.manifest?.headset?.mode === 'mr'))) return null;
  const waiting = !!live && (live.waiting || !live.ready);
  if (output === 'mr') {
    const saved = savedMr(rp.manifest?.headset?.environment), confirmed = { ...saved, ...(live?.confirmedMr ?? {}) }, shown = { ...confirmed, ...(live?.pendingMr ?? {}) };
    // Only a control whose value waits for the headset is disabled; the others stay usable and a newer edit replaces the request.
    const off = (key, name) => (!!live?.pendingMr && live.pendingMr[key] !== confirmed[key]) || (!!live && (!live.ready || !live.eligible)) || pointerFieldSaving(p.id, name);
    return {
      mr: {
        brightness: { name: 'environmentBrightness', value: shown.brightness, ...MR_PERCENT, disabled: off('brightness', 'environmentBrightness') },
        tint: { name: 'environmentTint', swatchLabel: 'Choose tint color', value: shown.tint, disabled: off('tint', 'environmentTint') },
        strength: { name: 'environmentTintStrength', value: shown.strength, ...MR_PERCENT, disabled: off('strength', 'environmentTintStrength') },
      },
      status: waiting ? 'Refreshing' : '', warning: live?.warning ?? null,
    };
  }
  return {
    colour: { name: 'environmentColor', swatchLabel: 'Choose environment color', value: live?.confirmed ?? rp.manifest?.headset?.environment?.color ?? '', disabled: waiting || (!!live && !live.eligible) || pointerFieldSaving(p.id, 'environmentColor') },
    status: waiting ? 'Refreshing' : '', warning: live?.warning ?? null,
  };
}

/**
 * The GENERAL section's dropdowns and the switches under them, from the Run declaration; null when it declares none.
 * Switches placed in Render (Sync render with tracking) join them only where the app has no RENDER section (`renderShown` false).
 */
export function generalModel(p, rp, { renderShown = true } = {}) {
  const view = projectRunView(rp);
  if (!view) return null;
  const fields = runParameterFields(rp, view);
  const core = view.entry.runPlatform.startsWith('core:');
  const displayWaiting = (monitorsRequest && !monitorsQuiet) || !state.monitorsLoaded || pluginRequests > 0 || !state.pluginsLoaded || (!rp.runSettingsView && !shownSettings(rp.id).problem(rp.id));
  const mode = projectSurface(rp) === 'display' ? liveModeView(rp) : null;
  const dropdowns = fields.filter(f => f.group === 'dropdowns').map(f => {
    const field = runDropdownModel(core && f.id === 'display' && displayWaiting ? { ...f, refreshing: true } : f);
    if (f.id !== 'mode') return field;
    if (!mode) return { ...field, controlled: true };
    return { ...field, controlled: true, disabled: field.disabled || mode.disabled, ...(mode.hint ? { title: mode.hint } : {}), modeStatus: mode.refreshing ? 'Refreshing' : '', modeAnnouncement: mode.announcement ?? '',
      busyDetail: mode.refreshing ? 'Refreshing' : null,
      attributes: { ...field.attributes, 'data-mode-run': String(mode.startedMs), 'data-mode-document': mode.document ?? '' } };
  });
  // A platform preview can paint projection, but only the active view admits an idle edit.
  // Live edits use the running app's reported projection instead.
  const projectionWaiting = core && !view.facts.running && (!rp.runShown || shownSettings(rp.id).view(rp.id)?.platform !== rp.runSettingsPlatform);
  const switches = fields.filter(f => f.group === 'switches' || (f.group === 'render' && !renderShown)).map(f =>
    runSwitchModel(projectionWaiting && f.id === 'flat' ? { ...f, disabled: true } : f, core));
  const output = fields.find(f => f.id === 'mode');
  const environment = output ? environmentModel(p, rp, mode?.confirmed ?? output.value) : null;
  return dropdowns.length || switches.length ? { dropdowns, switches, modeWarning: mode?.warning ?? null, environment } : null;
}

/**
 * The Run declaration's switches placed in the RENDER section, under its dropdowns. Sync render with tracking takes its
 * own cell with its steppers under it.
 */
export function renderSwitchModels(rp) {
  const view = projectRunView(rp);
  if (!view) return { switches: [], syncRender: null };
  const core = view.entry.runPlatform.startsWith('core:');
  const fields = runParameterFields(rp, view).filter(f => f.group === 'render'), governor = fields.find(f => f.id === 'frameGovernor');
  return { switches: fields.filter(f => f !== governor).map(f => runSwitchModel(f, core)),
    syncRender: governor ? { toggle: runSwitchModel(governor, core), steppers: governorStepperModels(rp) } : null };
}

/**
 * Sync render with tracking's steppers under its switch, for a desktop app: the saved values, or while the app runs the
 * values that run uses. They follow the switch: off, or locked as it is, they are disabled too.
 */
export function governorStepperModels(rp) {
  const view = projectRunView(rp);
  if (view?.entry.runPlatform !== 'core:desktop') return [];
  const governor = runParameterFields(rp, view).find(f => f.id === 'frameGovernor');
  if (!governor) return [];
  const running = view.facts.running, status = state.run?.status, epoch = state.run?.capture?.epoch;
  // A host that does not report the values cannot take them live either.
  const liveReady = GOVERNOR_TUNING.every(setting => typeof status?.[setting.key] === 'number');
  const saved = rp.runSettingsView?.values.general ?? {};
  const disabled = !!governor.disabled || !governor.value || (running && !liveReady);
  const reason = governor.disabled ? governor.reason ?? governor.tooltip : !governor.value ? 'Turn on Sync render with tracking to change this.'
    : running && !liveReady ? 'This run cannot change it. Stop the app to change it.' : null;
  return GOVERNOR_TUNING.map(setting => ({
    name: setting.key, label: setting.label, unit: setting.unit, min: setting.min, max: setting.max, step: setting.step,
    value: (running ? pendingGovernorFor(setting.key) ?? status?.[setting.key] : saved[setting.key]) ?? setting.default,
    disabled, tooltip: reason ?? setting.tooltip, attributes: running ? { 'data-governor-run': epoch ?? '' } : {},
  }));
}

/** A stepper changed during a run: that run takes every stepper's value, and the saved ones stay as they are. */
export async function setGovernorTuningLive(p, input, key, value) {
  const runEpoch = input?.dataset.governorRun, status = state.run?.status;
  if (!runEpoch || runEpoch !== state.run?.capture?.epoch || !GOVERNOR_TUNING.every(setting => typeof status?.[setting.key] === 'number') || governorRequestHeld()) {
    renderDetail(true); return;
  }
  const tuning = { ...Object.fromEntries(GOVERNOR_TUNING.map(setting => [setting.key, status[setting.key]])), [key]: value };
  const request = holdGovernorRequest({ projectId: p.id, runEpoch, tuning });
  renderDetail(true);
  try {
    const applied = await api('POST', '/api/run/frame-governor', request);
    if (state.run?.capture?.epoch === runEpoch && projectRunning(p)) state.run.status = applied;
  } catch (error) {
    if (state.run?.capture?.epoch === runEpoch && projectRunning(p)) report(error);
  } finally {
    releaseGovernorRequest(request);
    if (state.run?.capture?.epoch === runEpoch) renderDetail(true);
  }
}

export function buildSettingsModel(p, rp) {
  const features = runSettingsFeatures(projectRunView(rp), { capabilities: platformCapabilities(rp.manifest, pluginsView()) });
  const hands = ['left', 'right'].filter((hand) => features.includes(`controller-${hand}`));
  const usesHands = features.includes('hands');
  Object.assign(settingsView, { p, rp, hands });
  const handsPart = usesHands ? handsModel(p, rp) : null;
  settingsView.handsKey = JSON.stringify(handsPart);
  const render = renderModel(rp);
  return {
    ownerId: rp.id, scope: `${rp.id}:${platformChoiceOf(rp.manifest)}`, features, recovery: runSettingsRecovery(p), presetsMenu: sharedRun(p),
    main: features.includes('main') ? mainModel(p, rp) : null,
    general: generalModel(p, rp, { renderShown: !!render }), mouse: features.includes('mouse') ? mouseModel(rp) : null, pointer: features.includes('pointer') ? pointerModel(p, rp) : null, hands: handsPart,
    debug: features.includes('debug') ? debugModel(rp) : null,
    // The App card's AI tab draws with the card's other sections, run entry or not. If it waited for the entry (a Headset app before
    // its plugin declaration arrives), another App tab would win the tab selection meanwhile and overwrite a saved AI tab.
    ai: { projectId: p.id, agentsEnabled: state.plugins?.agentsEnabled ?? pluginsView()?.agentsEnabled,
      packageable: p.manifest?.kind === 'app' && !p.archived && (!!p.packaging?.available || Object.values(p.packagingChoices ?? {}).some(choice => choice.available) || hasProjectPublishers(p)),
      locked: projectRunning(p) || [...state.jobs.values()].some(job => ['host-rebuild','update'].includes(job.kind) && ['queued','running'].includes(job.state)) }, render: render && { ...render, ...renderSwitchModels(rp) }, app: appModel(p, rp, hands), actions: settingsActions,
  };
}
