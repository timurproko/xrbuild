import { PluginSettingsSection } from '/features/plugins/plugin-settings.tsx';
import { notifyPluginUi, pluginConfigDrafts, settingsSaving } from '/features/plugins/plugin-ui.ts';
import type { Plugin } from '/shared/models/plugin-model.js';
import type { PluginContext } from '/state/models/plugin-view-models.ts';
import { definePage } from '../library.ts';

const ctx: PluginContext = { choice: () => undefined, busy: () => null };
const quality = { key: 'quality', label: 'Quality', type: 'select', options: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }] };
const settings = [
  { key: 'sound', label: 'Sound', type: 'boolean', hint: 'Play a sound when a hand is found.' },
  quality,
  { key: 'tuning', label: 'Latency (ms)', type: 'number', min: 0, max: 100, step: 1, advanced: true },
];
const config = [{ key: 'folder', label: 'Output folder', type: 'text', default: 'captures' }];

/** One plugin as the inventory lists it; only the id and what a tile shows differ. */
const sample = (id: string, extra: object = {}) => ({
  id, name: id, title: 'Hand tracking', enabled: true, built: true, providers: [], settingsDescription: 'Settings for the tracking provider.',
  settings, values: { sound: true, quality: 'high', tuning: 20 }, config, configValues: { folder: 'captures' }, ...extra,
}) as unknown as Plugin;

const card = (plugin: Plugin) => <PluginSettingsSection plugin={plugin} ctx={ctx} onConfigSubmit={event => event.preventDefault()} />;

// The label and the spinner follow these maps; they are set for this page's sample plugins only.
pluginConfigDrafts.set('sample-unsaved', { folder: 'recordings' });
settingsSaving.set('sample-saving', 1);
notifyPluginUi();

const enabled = sample('sample-enabled');

export default definePage({
  description: "A plugin's settings card: its switches, choices and configuration, with its state beside the name.",
  usedIn: 'Plugins, Settings',
  variants: [
    { label: 'Enabled', wide: true, node: card(enabled) },
    { label: 'Disabled', wide: true, node: card(sample('sample-disabled', { enabled: false })) },
    { label: 'Advanced', wide: true, node: card(sample('sample-advanced', { settings: [settings[2], quality], values: { quality: 'low', tuning: 40 } })) },
    { label: 'Not saved', wide: true, node: card(sample('sample-unsaved')) },
    { label: 'Saving', wide: true, node: card(sample('sample-saving')) },
  ],
  usage: {
    import: "import { PluginSettingsSection } from '/features/plugins/plugin-settings.tsx';",
    code: '<PluginSettingsSection plugin={plugin} ctx={ctx} onConfigSubmit={save} />',
    live: card(sample('sample-usage', { settings: [settings[0]], values: { sound: false }, config: [] })),
  },
});
