import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const frame = (state: string, height = 312) => ({ src: `/gallery/fixtures/plugin-card.html?state=${state}`, height });

export default definePage({
  description: "A plugin's settings card: its switches, choices and configuration, with its state beside the name.",
  usedIn: 'Settings, Plugins',
  variants: [
    { label: 'Enabled', wide: true, frame: frame('enabled') },
    { label: 'Disabled', wide: true, frame: frame('disabled') },
    { label: 'Advanced', wide: true, frame: frame('advanced') },
    { label: 'Not saved', wide: true, frame: frame('unsaved') },
    { label: 'Saving', wide: true, frame: frame('saving') },
    { label: 'AI — no saved keys', wide: true, frame: frame('ai-empty', 430) },
    { label: 'AI — Settings', wide: true, frame: frame('ai-settings', 460) },
    { label: 'AI — Keys', wide: true, frame: frame('ai-keys') },
    { label: 'Plugin icons', wide: true, frame: frame('icons', 540) },
  ],
  usage: {
    import: "import { PluginSettingsSection } from '/features/plugins/plugin-settings.tsx';",
    code: '<PluginSettingsSection plugin={plugin} ctx={ctx} onConfigSubmit={save} />',
    live: <Text variant="help" as="p">Each tile is the Settings page's own view and stylesheet with a sample plugin, as the page shows it with that plugin's filter.</Text>,
  },
});
