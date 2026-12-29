// One plugin's settings card as the Settings page draws it with that plugin's filter: the page's own view
// (mountSettingsPage and showSettingsContent) and stylesheet, with a sample plugin. Nothing is saved.
import './memory-storage.ts';
import { createRoot } from 'react-dom/client';
import { AgentsSection } from '/features/plugins/agents/agents-section.tsx';
import { OwnerHeading } from '/features/plugins/plugin-settings.tsx';
import { PluginIcon } from '/features/plugins/plugins-page.tsx';
import { installDropdowns, installIcons, installNumberSteppers, installTabs, installTooltips } from '/design-system/design-system.js';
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
  const name = new URLSearchParams(location.search).get('state') ?? 'enabled';
  const content = document.querySelector<HTMLElement>('#settings-content')!;
  if (name === 'icons') {
    const icons = [
      ['Hands', { type:'hand mesh' }], ['Display', { type:'display' }], ['Station', { packagerName:'station' }],
      ['Headset', { packagerName:'headset' }], ['Azure', { key:'bundled:publisher-azure' }], ['WebXR', { key:'bundled:publisher-webxr' }],
      ['Recorder', { inputRecordingReader:true }], ['Unknown', {}], ['AI', { glyph:'🤖', glyphDetail:true }], ['Debug', { glyph:'〽️' }],
      ['Azure (disabled)', { key:'bundled:publisher-azure', enabled:false }], ['Custom', { type:'hand mesh', glyph:'★' }],
    ] as const;
    createRoot(content).render(<div id="plugin-nav" data-plugin-artwork-specimen="" style={{ display:'grid', gridTemplateColumns:'repeat(3, minmax(0, 1fr))', gap:'var(--ds-space-8)', padding:'var(--ds-space-8)' }}>
      {icons.map(([title, plugin]) => <div key={title} data-specimen={title}>
        <div className={`proj${'enabled' in plugin && !plugin.enabled ? ' plugin-disabled' : ''}`} style={{ display:'flex', alignItems:'center', gap:'var(--ds-space-8)' }}>
          <PluginIcon plugin={plugin} /><div className="text"><strong className="name">{title}</strong></div>
        </div>
        <div className="plugin-hero-icon" aria-hidden="true"><PluginIcon plugin={plugin} /></div>
      </div>)}
    </div>);
  } else if (name.startsWith('ai-')) {
    const owner = 'bundled:agents', workspace = 'design-example', store = { id: 'this-pc', label: 'This PC', state: 'ready' };
    const keys = name === 'ai-empty' ? [] : [
      { id: 'k1', name: 'SHOWROOM_AI', enabled: true, tokensMonth: 4421, createdAt: '2026-03-19T13:00:00Z', testedAt: '2026-03-20T13:00:00Z' },
      { id: 'k2', name: 'LOBBY_KEY', enabled: false, tokensMonth: 17, createdAt: '2026-03-20T13:00:00Z' },
    ];
    if (name === 'ai-keys') localStorage.setItem(`panel.agents.tab:${workspace}:${owner}`, 'keys');
    const original = window.fetch;
    window.fetch = async (input, init) => {
      const route = new URL(input instanceof Request ? input.url : input, location.href).pathname;
      if (route === '/api/ping') return Response.json({ workspace });
      if (route.startsWith('/api/panel-extensions/')) {
        return Response.json({ version: 1, storage: { selected: 'this-pc', state: 'ready', options: [store, { id: 'cloudflare', label: 'Cloudflare', state: 'signed-out' }] },
          catalog: [{ id: 'anthropic', label: 'Anthropic', group: 'API key' }], providers: [{ id: 'anthropic', label: 'Anthropic', keys, enabled: true,
            ready: !!keys.length, models: keys.length ? ['claude-sonnet-5'] : [], imageModels: [], defaultModel: keys.length ? 'claude-sonnet-5' : '', canImage: false, tokensMonth: 4438 }] });
      }
      return original(input, init);
    };
    createRoot(content).render(<div className="card settings-plugin-card"><AgentsSection owner={owner} enabled heading={(action, tabs, saving) => <OwnerHeading id={owner} title="Settings" action={action} tabs={tabs} saving={saving} />} /></div>);
  } else {
    const state = STATES[name];
    if (!state) throw new Error('Unknown preview state.');
    const plugin = state();
    notifyPluginUi();
    mountSettingsPage({ nav: document.createElement('nav'), content });
    showSettingsContent({
      filter: 'sample-tracking', plugins: [plugin as never], theme: window.xrbTheme.get(), appDataFolder: 'Apps',
      ctx: { choice: () => undefined, busy: () => null }, onConfigSubmit: event => event.preventDefault(),
    });
  }
  installIcons(document); installDropdowns(document); installNumberSteppers(document); installTooltips(document); installTabs(document);
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector<HTMLElement>('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
