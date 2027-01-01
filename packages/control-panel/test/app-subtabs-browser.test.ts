// Intent (small tabs in the App card, drawn like Controller's Left and Right): an app groups its own settings into General
// and Audio with `subtab` sections, and a library groups its parameters with `subtab` headings. Every small tab's panel stays
// drawn, the chosen one is kept in this browser when a person picks it, and a dot shows what needs a look.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { withBrowser, sleep } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';

const appSettings = [
  { id: 'layout', label: 'Layout', type: 'enum', choices: [{ id: 'left', label: 'Left hand' }, { id: 'right', label: 'Right hand' }], default: 'right' },
  { id: 'lighting', label: 'Lighting', type: 'enum', choices: [{ id: 'amber', label: 'Amber bay' }, { id: 'north', label: 'North light' }], default: 'amber' },
  { id: 'masterVolume', label: 'Master volume', type: 'number', min: 0, max: 100, step: 1, control: 'slider', unit: '%', default: 60 },
  { id: 'music', label: 'Music', type: 'toggle', default: true },
];
const appSettingSections = [{ label: 'Audio', settings: ['masterVolume', 'music'], subtab: true }];

// A library with one setting above its small tabs, a plain sub-heading inside General and a next-start setting in Audio.
const VOICE = 'bundled:voice-tabs';
const voiceLibrary = {
  label: 'Voice',
  parameters: {
    enabled: { type: 'toggle', label: 'Voice control', default: 'on' },
    general: { type: 'heading', label: 'General', subtab: true },
    quiet: { type: 'toggle', label: 'Quiet mode', default: 'on' },
    understanding: { type: 'heading', label: 'Understanding' },
    languages: { type: 'several', label: 'Languages', options: [{ value: 'en', label: 'English' }, { value: 'ru', label: 'Russian' }], default: 'en' },
    audio: { type: 'heading', label: 'Audio', subtab: true },
    microphone: { type: 'device', label: 'Microphone', source: 'audio-input', default: 'default' },
    device: { type: 'choice', label: 'Runs on', lock: 'next-start', options: [{ value: 'gpu', label: 'Graphics card' }, { value: 'cpu', label: 'Processor' }], default: 'gpu' },
  },
};

test('an app\'s subtab sections and a library\'s subtab headings draw small tabs that keep every panel, remember a pick and show a dot', { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 60000 }, async t => {
  const f = await componentSettingsFixture(t, {
    libraries: { 'voice-tabs': voiceLibrary },
    launcher: { name: 'Sample', inputs: ['mouse', 'keyboard'], appSettings, appSettingSections, componentLibraries: {
      'bundled:ui-kit': { props: { theme: 'theme' }, defaults: { theme: 'accent' } },
      [VOICE]: { props: {}, defaults: {} },
    }, componentSettings: { [VOICE]: { microphone: 'device:Old headset' } } },
  });
  f.server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
    const until = async (expression: string, message: string) => {
      for (let i = 0; i < 160; i++) { if (await evaluate(expression)) return; await sleep(50); }
      assert.fail(message);
    };
    const capture = async (name: string) => {
      const proof = process.env.XRB_PROOF_DIR;
      if (!proof) return;
      // The App card alone, whole, wherever it sits on the page.
      const clip = await evaluate(`(async () => { await document.fonts.ready; const r = document.querySelector('.app-settings-card').getBoundingClientRect();
        return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height, scale: 1 }; })()`);
      const { data } = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
      await fs.mkdir(proof, { recursive: true });
      await fs.writeFile(path.join(proof, `app-subtabs-${name}.png`), Buffer.from(data, 'base64'));
    };
    // What a strip shows: each small tab's label, whether it is chosen, its dot, and whether its panel is drawn and shown.
    const strip = (section: string) => evaluate(`[...document.querySelectorAll('#app-section-${section} > .ds-secondary-tabs [role="tab"]')].map(tab => {
      const panel = document.getElementById(tab.getAttribute('aria-controls'));
      return [tab.textContent, tab.getAttribute('aria-selected') === 'true', tab.dataset.dot ?? null, !!panel, !!panel && !panel.hidden];
    })`);
    const voice = 'library-bundled-voice-tabs';
    await navigate(`${f.server.url}?project=launcher`, `!!document.querySelector('#component-settings')`);
    // The microphone chosen for this app is not among those the browser lists. A kept pick that no longer exists shows the first tab.
    await evaluate(`localStorage.removeItem('panel.applicationCollapsed'); localStorage.removeItem('panel.appSubtab.own'); localStorage.setItem('panel.appSubtab.${VOICE}', 'gone');
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: Object.assign(new EventTarget(), {
        enumerateDevices: async () => [['default', 'Default - Desk USB'], ['a', 'Desk USB']].map(([deviceId, label]) => ({ kind: 'audioinput', deviceId, label })),
        getUserMedia: async () => ({ getTracks: () => [] }) }) })`);
    await evaluate(`document.querySelector('button.proj[data-id="launcher"]').click()`);
    await until(`!!document.querySelector('[name="appSettings.music"]') && !!document.querySelector('[name="componentSettings.${VOICE}.device"]') && !!document.querySelector('#app-subtab-${voice}-audio[data-dot]')`, 'both strips drawn, with the missing microphone known');

    // Expanded: the App section starts with General and Audio; Audio's settings are drawn in its hidden panel.
    assert.deepEqual(await strip('general'), [['General', true, null, true, true], ['Audio', false, null, true, false]]);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#app-subpanel-general-general [name^="appSettings."], #app-subpanel-general-own-audio [name^="appSettings."]')].map(i => [i.closest('[role="tabpanel"]').dataset.appSubtab, i.name.slice(12)])`),
      [['general', 'layout'], ['general', 'lighting'], ['own-audio', 'masterVolume'], ['own-audio', 'music']]);
    // The library keeps Voice control above its small tabs; Understanding stays a sub-heading inside General; Audio has the dot.
    assert.deepEqual(await strip(voice), [['General', true, null, true, true], ['Audio', false, 'warning', true, false]]);
    assert.deepEqual(await evaluate(`[...document.querySelector('#app-section-${voice}').children].map(e => e.matches('[role="tablist"]') ? 'tabs' : e.matches('[role="tabpanel"]') ? 'panel:' + e.dataset.appSubtab
      : e.matches('h3') ? 'heading' : [...e.querySelectorAll('[name]')].map(i => i.name.split('.').pop()).join())`), ['heading', 'enabled', 'tabs', 'panel:general', 'panel:audio']);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('#app-subpanel-${voice}-general [data-settings-heading]')].map(h => h.textContent)`), ['Understanding']);
    assert.equal(await evaluate(`document.querySelector('#app-subtab-${voice}-audio').getAttribute('aria-description')`), 'The chosen microphone is not connected');
    assert.equal(await evaluate(`localStorage.getItem('panel.appSubtab.${VOICE}')`), 'gone', 'a kept pick that is gone is not overwritten');
    assert.equal(await evaluate(`localStorage.getItem('panel.appSubtab.own')`), null, 'nothing is kept until a person picks');
    await capture('expanded');

    // A pick shows its panel, is kept in this browser, and its settings save as any app setting.
    await evaluate(`document.querySelector('#app-subtab-general-own-audio').click()`);
    await until(`!document.querySelector('#app-subpanel-general-own-audio').hidden && document.querySelector('#app-subpanel-general-general').hidden`, 'Audio shown');
    assert.equal(await evaluate(`localStorage.getItem('panel.appSubtab.own')`), 'own-audio');
    await evaluate(`document.querySelector('[name="appSettings.music"]').click()`);
    for (let i = 0; i < 100 && (await f.get()).manifest.appSettingValues?.music !== false; i++) await sleep(30);
    assert.deepEqual((await f.get()).manifest.appSettingValues, { music: false });
    assert.deepEqual((await f.get()).manifest.appSettingSections, appSettingSections, 'saving keeps the sections');

    // While the app runs, a next-start setting in a hidden small tab is locked too, and unlocks at Stop.
    const runner = f.server.panel.runner as any, idle = runner.state();
    const runState = (state: object) => { runner.s = state; f.server.hub.send('run', state); };
    const locked = `!!document.querySelector('[name="componentSettings.${VOICE}.device"]').closest('.dropdown')?.querySelector('.dropdown-btn:disabled')`;
    try {
      runState({ ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() });
      await until(locked, 'Runs on locks while its small tab is hidden');
      assert.equal(await evaluate(`document.querySelector('#app-subpanel-${voice}-audio').hidden`), true);
    } finally { runState(idle); }
    await until(`!${locked}`, 'Runs on unlocks at Stop');

    // Folded: App and Voice are tabs of the card; each keeps its small tabs at its top, and Voice's tab shows the dot too.
    await evaluate(`document.querySelector('[data-collapse="app"]').click()`);
    await until(`document.querySelector('.app-settings-card').hasAttribute('data-collapsed')`, 'App folds');
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('.app-section-tabs [role="tab"]')].map(tab => [tab.textContent, tab.dataset.dot ?? null])`),
      [['App', null], ['UI Kit', null], ['Voice', 'warning'], ['AI', null]]);
    assert.equal(await evaluate(`document.querySelector('#app-tab-${voice}').getAttribute('aria-description')`), 'Audio: The chosen microphone is not connected');
    await evaluate(`document.querySelector('#app-tab-general').click()`);
    await until(`!document.querySelector('#app-section-general').hidden`, 'App shown');
    assert.deepEqual(await strip('general'), [['General', false, null, true, false], ['Audio', true, null, true, true]], 'the pick is kept folded');
    await capture('folded-app');
    await evaluate(`document.querySelector('#app-tab-${voice}').click()`);
    await until(`!document.querySelector('#app-section-${voice}').hidden`, 'Voice shown');
    await evaluate(`document.querySelector('#app-subtab-${voice}-audio').click()`);
    await until(`!document.querySelector('#app-subpanel-${voice}-audio').hidden`, 'Voice Audio shown');
    assert.equal(await evaluate(`localStorage.getItem('panel.appSubtab.${VOICE}')`), 'audio');
    await capture('folded-voice');
  });
});
