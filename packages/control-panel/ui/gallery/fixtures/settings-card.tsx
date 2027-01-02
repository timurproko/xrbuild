// The Runtime and Application cards with sample data: every section, the compact tab view, a tab that needs
// attention, the fewest sections an app shows, and (`switches`) every kind of switch the cards draw: a second library's
// switches under sub-headings, as Voice Assistant declares them, and the Debug overlay switch disabled while no preset is
// chosen. Nothing is saved; the controller map is replaced by a stand-in island.
import './memory-storage.ts';
import { installDropdowns, installIcons, installNumberSteppers, installRanges, installTabs, installTooltips } from '/design-system/design-system.js';
import { showSettingsCard } from '/features/settings/settings-card.tsx';
import { GOVERNOR_TUNING } from '/shared/models/frame-governor-tuning.ts';
import { dotStylePicture } from '/design-system/components/dot-style-picture.ts';

const select = (name: string, value: string, options: string[], labels: Record<string, string> = {}, extra: object = {}) => ({ name, value, options, labels, raw: true, ...extra });
const state = new URLSearchParams(location.search).get('state') ?? 'full';
const collapsed = state === 'compact';
const switches = state === 'switches';
localStorage.setItem('panel.appSettingsCollapsed', collapsed ? '1' : '0');
localStorage.setItem('panel.appSettingsTab', 'general');
localStorage.removeItem(`xrb.tabOrder.${location.pathname}|Settings sections`);
localStorage.setItem('panel.applicationCollapsed', collapsed ? '1' : '0');
localStorage.setItem('panel.applicationTab', 'general');
localStorage.removeItem(`xrb.tabOrder.${location.pathname}|Application sections`);

const actions = {
  animateHeights: (render: () => void) => render(),
  presetsSlot: () => document.createElement('span'),
  syncRunPresets: () => {},
  mountControllers: (island: HTMLElement, hand?: string) => { island.innerHTML = `<p class="ds-help">The ${hand ?? 'controller'} map is an imperative island, drawn by controller-mapping.js.</p>`; },
  afterRender: () => {},
  openAgentsPlugin: () => {},
  restartPanel: () => {},
  checkDomainFolder: async () => true,
  openDomainFolder: async () => true,
};
const full = state !== 'minimal';
const model = {
  ownerId: 'sample/app', scope: 'sample/app:desktop', features: full ? [...(state === 'main' ? ['main'] : []), 'mouse', 'hands', 'debug', 'controller-left', 'controller-right'] : [], recovery: null, presetsMenu: false,
  main: state === 'main' ? { kind: 'text', label: 'Domain', name: 'domain', value: 'Example Company', hint: '%LOCALAPPDATA%\\..\\LocalLow\\Example Company\\Showroom', hintAsWritten: true, error: null, maxLength: 64, url: false, folder: { domain: 'Example Company', packageId: 'Showroom' } } : null,
  general: {
    dropdowns: [
      { label: 'Display', ...select('display', 'desktop', ['desktop', 'browser'], { desktop: 'Desktop', browser: 'Browser' }) },
      { label: 'Input', ...select('input', 'mouse', ['mouse', 'hands'], { mouse: 'Mouse', hands: 'Hands' }) },
    ],
    switches: [
      { labelId: 'sample-fullscreen-label', label: 'Fullscreen', tooltip: 'Run borderless on the selected display.', checked: true, disabled: false, attributes: { id: 'sample-fullscreen' }, inverted: false, sides: null },
      { labelId: 'sample-camera-label', label: 'Camera', checked: true, disabled: false, attributes: { id: 'sample-camera' }, inverted: false, sides: { on: 'Perspective' } },
    ],
  },
  mouse: full ? {
    cursor: select('cursor', 'ring', ['auto', 'arrow', 'ring'], { auto: 'Auto', arrow: 'Arrow', ring: 'Ring' }),
    preview: { shown: 'ring', title: 'Ring', image: null }, scale: { value: 1, min: 1, max: 5, step: 0.1 },
    ring: { ...select('cursorDot', 'on', ['off', 'on'], { off: 'Ring', on: 'Ring with dot' }), icons: { off: dotStylePicture('ring', '#e3e8ef'), on: dotStylePicture('ring-dot', '#e3e8ef') }, label: 'Ring style, Ring with dot', title: 'Style: Ring with dot' },
  } : null,
  hands: full ? {
    select: select('handPreset', 'studio', ['studio', 'lab'], { studio: 'Studio', lab: 'Lab' }), presetId: 'studio',
    status: state === 'attention' ? { projectId: 'sample/app', tone: 'err', label: 'Prerequisite', tooltip: 'Install the tracking library first.' } : { projectId: 'sample/app', tone: 'ok', label: 'Ready', tooltip: 'The preset is ready.' },
    inUse: [{ text: 'Tracking 2.1', running: false }],
  } : null,
  debug: full ? { layouts: select('debugLayouts', JSON.stringify(switches ? [] : ['frames']), ['frames', 'inputs'], { frames: 'Frames', inputs: 'Inputs' }, { multiple: true }), overlay: switches ? { on: false, empty: true } : { on: true, empty: false }, closeButton: true } : null,
  render: full ? {
    selects: [{ label: 'Quality', ...select('rendering.quality', 'high', ['low', 'medium', 'high'], { low: 'Low', medium: 'Medium', high: 'High' }) }],
    syncRender: { toggle: { labelId: 'sample-sync-render-label', label: 'Sync render with tracking', checked: true, disabled: false, attributes: { id: 'sample-sync-render' }, inverted: false, sides: null },
      steppers: GOVERNOR_TUNING.map(s => ({ name: `sample-${s.key}`, label: s.label, unit: s.unit, min: s.min, max: s.max, step: s.step, value: s.default, disabled: false, tooltip: s.tooltip, attributes: {} })) },
  } : null,
  app: full
    ? { own: [
        { key: 'general', title: 'General', controls: [{ kind: 'select', select: { label: 'Layout', ...select('appSettings.layout', 'left', ['left', 'right'], { left: 'Left hand', right: 'Right hand' }) } }] },
        { key: 'own-sound', title: 'Sound', controls: [{ kind: 'boolean', label: 'Music', name: 'appSettings.music', checked: true, disabled: false, title: '' }, { kind: 'number', label: 'Volume', name: 'appSettings.volume', value: 0.5, min: 0, max: 1, step: 0.1, disabled: false, title: '' }] },
      ],
        libraries: [{ id: 'theme', title: 'Theme', fields: [{ kind: 'color', label: 'Accent colour', name: 'componentSettings.theme.accent', value: '#3366ff', error: null }] },
          ...(switches ? [{ id: 'voice-assistant', title: 'Voice Assistant', fields: [
            { kind: 'heading', label: 'Understanding', name: 'componentSettings.voice-assistant.understandingHeading' },
            { kind: 'select', select: { label: 'When unsure', ...select('componentSettings.voice-assistant.unsure', 'ask', ['ask', 'show', 'nothing'], { ask: 'Ask which one', show: 'Show what it would do', nothing: 'Do nothing' }) } },
            { kind: 'boolean', label: 'Action feedback', name: 'componentSettings.voice-assistant.feedback', checked: true, error: null },
            { kind: 'boolean', label: 'Several actions', name: 'componentSettings.voice-assistant.multi', checked: true, error: null },
            { kind: 'heading', label: 'Diagnostics', name: 'componentSettings.voice-assistant.diagnosticsHeading' },
            { kind: 'boolean', label: 'Developer view', name: 'componentSettings.voice-assistant.developer', checked: false, error: null },
            { kind: 'boolean', label: 'Keep transcripts in logs', name: 'componentSettings.voice-assistant.keepText', checked: false, error: null },
          ] }] : [])], controllers: { running: false, hands: ['left', 'right'] } }
    : { own: [], libraries: [], controllers: null },
  actions,
};

try {
  const host = Object.assign(document.createElement('div'), { className: 'settings-host' });
  document.querySelector('#settings-case')!.append(host);
  installIcons(document); installDropdowns(document); installNumberSteppers(document); installRanges(document); installTooltips(document); installTabs(document);
  showSettingsCard(host, model as never);
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector<HTMLElement>('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
