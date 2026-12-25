// One plugin's settings card as the Settings page draws it with that plugin's filter: the page's own view
// (mountSettingsPage and showSettingsContent) and stylesheet, with a sample plugin. Nothing is saved.
import './memory-storage.ts';
import { installDropdowns, installIcons, installNumberSteppers, installTooltips } from '/design-system/design-system.js';
import { mountSettingsPage, showSettingsContent } from '/features/settings/settings-page.tsx';
import { notifyPluginUi, pluginConfigDrafts, settingsSaving } from '/features/plugins/plugin-ui.ts';

const quality = { key: 'quality', label: 'Quality', type: 'select', options: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }] };
const settings = [
  { key: 'sound', label: 'Sound', type: 'boolean', hint: 'Play a sound when a hand is found.' },
  quality,
  { key: 'tuning', label: 'Latency (ms)', type: 'number', min: 0, max: 100, step: 1, advanced: true },
];
const config = [{ key: 'folder', label: 'Output folder', type: 'text', default: 'captures' }];

/** One plugin as the inventory lists it. */
const sample = (extra: object = {}) => ({
  id: 'sample-tracking', key: 'sample-tracking', name: 'sample-tracking', title: 'Hand tracking', enabled: true, built: true, providers: [],
  settingsDescription: 'Settings for the tracking provider.', settings, values: { sound: true, quality: 'high', tuning: 20 }, config,
  configValues: { folder: 'captures' }, ...extra,
});

const STATES: Record<string, () => object> = {
  enabled: () => sample(),
  disabled: () => sample({ enabled: false }),
  advanced: () => sample({ settings: [settings[2], quality], values: { quality: 'low', tuning: 40 } }),
  unsaved: () => { pluginConfigDrafts.set('sample-tracking', { folder: 'recordings' }); return sample(); },
  saving: () => { settingsSaving.set('sample-tracking', 1); return sample(); },
};

try {
  const state = STATES[new URLSearchParams(location.search).get('state') ?? 'enabled'];
  if (!state) throw new Error('Unknown preview state.');
  const plugin = state();
  notifyPluginUi();
  mountSettingsPage({ nav: document.createElement('nav'), content: document.querySelector<HTMLElement>('#settings-content')! });
  showSettingsContent({
    filter: 'sample-tracking', plugins: [plugin as never], theme: window.xrbTheme.get(),
    ctx: { choice: () => undefined, busy: () => null }, onConfigSubmit: event => event.preventDefault(),
  });
  installIcons(document); installDropdowns(document); installNumberSteppers(document); installTooltips(document);
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector<HTMLElement>('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
