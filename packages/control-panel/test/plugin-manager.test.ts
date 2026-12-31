import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { pluginBinDirs } from '../src/host-build.ts';
import { Panel } from '../src/panel.ts';
import { createServer } from '../src/server.ts';
import { effectiveSettings, pluginFolders, pluginIcon, pluginMeta, readPluginPrefs, savePluginPrefs, validateSettings, storedSettings, settingInUseText, handStatusText, type PluginSetting } from '../src/plugin-manager.ts';
import { hostSelection } from './host-selection.ts';
import { appSource, pluginPagesSourceSync } from './app-source.ts';
import { managerName, sortPlugins } from '../ui/shared/models/plugin-model.ts';

test('workspace plugins: preferences, metadata, safe icons and settings', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'xrb-plugin-manager' });
    const dir = path.join(workspace, 'plugins', 'input-tracker');
    await fs.mkdir(path.join(dir, 'bin'), { recursive: true });
    await fs.mkdir(path.join(dir, 'samples', 'demo'), { recursive: true });
    await fs.writeFile(path.join(dir, 'samples', 'demo', 'xrb-project.json'), JSON.stringify({ name: 'Tracker Demo', kind: 'test' }));
    assert.deepEqual(pluginFolders(workspace), [], 'artifact-only folders are not plugins');
    assert.deepEqual((await readPluginPrefs(workspace)).disabled, []);
    assert.deepEqual(pluginBinDirs(workspace), [], 'artifact-only binaries are not loaded');

    await fs.writeFile(path.join(dir, 'icon.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({
      title: 'Tracker', type: 'input', version: '0.1.0', name: 'Legacy tracker', icon: 'icon.png', glyph: '👋', screenName: 'Stereo Panel', displayMode: '3D',
      panel: { targets: ['webxr'], settingsDescription: 'Choose how tracker settings apply.', providerNames: { legacy: 'canonical-input' }, hiddenProviders: ['legacy'],
        samples: [{ id: 'demo', path: 'samples/demo', description: 'Editable tracker example.' }],
        settings: [
          { key: 'processor', section: 'Tracking', label: 'Processor', type: 'select', default: 'cpu', options: [{ value: 'cpu', label: 'CPU' }, { value: 'gpu', label: 'GPU' }] },
          { key: 'threshold', section: 'Tracking', label: 'Threshold', type: 'number', default: 0.5, min: 0, max: 1, step: 0.05 },
        ] },
      settings: [{ key: 'debugImages', section: 'Provider', label: 'Debug images', type: 'boolean', default: false }],
    }));
    const meta = await pluginMeta(workspace, 'input-tracker');
    assert.equal(meta.title, 'Tracker');
    assert.equal(meta.type, 'input');
    assert.equal(meta.version, '0.1.0');
    assert.deepEqual(pluginFolders(workspace), ['input-tracker']);
    assert.deepEqual(pluginBinDirs(workspace), [path.join(dir, 'bin')]);
    assert.equal(meta.name, 'Legacy tracker');
    assert.equal(meta.screenName, 'Stereo Panel');
    assert.equal(meta.displayMode, '3D');
    assert.equal(meta.glyph, '👋');
    assert.deepEqual(meta.panelTargets, ['webxr']);
    assert.equal(meta.settingsDescription, 'Choose how tracker settings apply.');
    assert.deepEqual(meta.panelProviderNames, { legacy: 'canonical-input' });
    assert.deepEqual(meta.panelHiddenProviders, ['legacy']);
    assert.deepEqual(meta.panelSamples?.map(({ id, name, kind, description }) => ({ id, name, kind, description })),
      [{ id: 'demo', name: 'Tracker Demo', kind: 'test', description: 'Editable tracker example.' }]);
    assert.equal(await pluginIcon(workspace, 'input-tracker'), await fs.realpath(path.join(dir, 'icon.png')));
    assert.deepEqual(effectiveSettings(meta.settings!, {}), { debugImages: false });
    assert.deepEqual(effectiveSettings(meta.panelSettings!, {}), { processor: 'cpu', threshold: 0.5 });
    assert.deepEqual(validateSettings(meta.settings!, { debugImages: true }), { debugImages: true });
    assert.deepEqual(validateSettings(meta.panelSettings!, { processor: 'gpu', threshold: 0.75 }), { processor: 'gpu', threshold: 0.75 });
    assert.throws(() => validateSettings(meta.settings!, { unexpected: true }), /invalid setting/);
    assert.throws(() => validateSettings(meta.settings!, { debugImages: 'yes' }), /invalid setting/);
    assert.throws(() => validateSettings(meta.panelSettings!, { processor: 'neural' }), /invalid setting/);
    assert.throws(() => validateSettings(meta.panelSettings!, { threshold: 2 }), /invalid setting/);
    await savePluginPrefs(workspace, { disabled: ['input-tracker'], settings: { 'input-tracker': { debugImages: true } }, panelSettings: { 'input-tracker': { processor: 'gpu' } } });
    const preferences = await readPluginPrefs(workspace);
    assert.deepEqual(preferences.disabled, ['input-tracker']);
    assert.deepEqual(preferences.panelSettings, { 'input-tracker': { processor: 'gpu' } });
    assert.deepEqual(pluginBinDirs(workspace, (await readPluginPrefs(workspace)).disabled), []);

    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '0.1.0', icon: '../outside.png' }));
    assert.equal(await pluginIcon(workspace, 'input-tracker'), null);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ type: 'input', version: '0.1.0' }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /requires title/);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: '', type: 'command', version: '0.1.0' }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /invalid plugin title/);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'command', version: '0.1.0' }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /invalid plugin type/);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input' }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /requires version/);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '1.0' }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /invalid plugin version/);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '0.1.0', glyph: 'two' }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /glyph must be one bounded visible character/);
    // Intent: the Agents plugin's robot keeps its inner detail (glyphDetail), a flag only a boolean may set.
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '0.1.0', glyph: '🤖', glyphDetail: 'yes' }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /glyphDetail must be boolean/);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '0.1.0', glyph: '🤖', glyphDetail: true }));
    assert.equal((await pluginMeta(workspace, 'input-tracker')).glyphDetail, true);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '0.1.0', panel: { targets: ['host'] } }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /panel.targets/);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '0.1.0', panel: { settingsDescription: '' } }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /panel.settingsDescription/);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '0.1.0', panel: { providerNames: { tracker: '../bad' } } }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /panel.providerNames/);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '0.1.0', panel: { hiddenProviders: ['bad/provider'] } }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /panel.hiddenProviders/);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '0.1.0', panel: { hiddenProviders: ['legacy', 'legacy'] } }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /panel.hiddenProviders/);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '0.1.0', panel: { settings: [{ key: 'mode', label: 'Mode', type: 'select', options: [] }] } }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /1–32 options/);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '0.1.0', settings: [{ key: 'rate', label: 'Rate', type: 'number', min: 10, max: 1 }] }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /invalid limits/);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '0.1.0', settings: [{ key: 'same', label: 'One', type: 'text' }], panel: { settings: [{ key: 'same', label: 'Two', type: 'text' }] } }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /keys must be distinct/);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '0.1.0', panel: { samples: [{ id: 'missing', path: 'samples/missing' }] } }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /does not exist/);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '0.1.0', panel: { samples: [{ id: 'demo', path: '../outside' }] } }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /sample path/);
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '0.1.0', panel: { samples: [{ id: 'demo', path: 'samples/demo' }, { id: 'demo', path: 'samples/demo' }] } }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /sample IDs/);
    await fs.mkdir(path.join(dir, 'samples', 'bad'));
    await fs.writeFile(path.join(dir, 'samples', 'bad', 'xrb-project.json'), '{}');
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '0.1.0', panel: { samples: [{ id: 'bad', path: 'samples/bad' }] } }));
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /invalid xrb-project\.json/);
    await fs.writeFile(path.join(dir, 'samples', 'bad', 'app.json'), '{}');
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /invalid app\.json/);
});

test('hidden implementation components do not become separate manager rows', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'ds-hidden-plugin' });
    const dir = path.join(workspace, 'plugins', 'publisher-component'); await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Internal Publisher', type: 'publisher', version: '0.1.0', hidden: true }));
    const panel = new Panel(workspace, workspace, { send() {} } as ConstructorParameters<typeof Panel>[2]);
    assert.deepEqual(await panel.managedPlugins(), []);
});

test('a Hand whose plugin is disabled is refused, and no screen of the author enters the host configuration', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'ds-disabled-fallback' });
  const id = `fallback-${path.basename(workspace)}`;
  const manifest = { name: 'Fallback', kind: 'app' as const, display: 'desktop', inputs: ['mouse', 'keyboard', 'tracker'], plugins: { desktop: { monitor: 1 } } };
    await savePluginPrefs(workspace, { disabled: ['input-tracker'], settings: {}, panelSettings: {} });
    const panel = new Panel(workspace, workspace, { send() {} } as ConstructorParameters<typeof Panel>[2]);
    await assert.rejects(hostSelection(panel, manifest), /Hand requires a provider choice/);
    const browserOnly = { ...manifest, inputs: ['mouse', 'keyboard'] };
    const args = await panel.hostArgs({ id, dir: workspace, manifest: browserOnly } as Parameters<Panel['hostArgs']>[0], browserOnly, { fullscreen: false }, await hostSelection(panel, browserOnly));
    const config = JSON.parse(await fs.readFile(args[0].slice('--config='.length), 'utf8'));
    assert.deepEqual([config.display, config.platform, config.inputs, config.plugins.desktop.monitor], ['desktop', '', ['mouse', 'keyboard'], 0]);
});

test('packager-only plugin uses a short name and package metadata, without a native provider', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'ds-packager-manager' });
    const pluginDir = path.join(workspace, 'plugins', 'platform-station'), dir = path.join(pluginDir, 'packager');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(pluginDir, 'xrb-plugin.json'), JSON.stringify({ title: 'Station', type: 'platform', version: '0.1.0' }));
    await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({
      version: '0.1.0', description: 'Builds station packages', xrBuild: { packager: './packager.ts' },
    }));
    const panel = new Panel(workspace, workspace, { send() {} } as ConstructorParameters<typeof Panel>[2]);
    const [plugin] = await panel.managedPlugins();
    assert.equal(plugin.name, 'station');
    assert.equal(plugin.title, 'Station');
    assert.equal(plugin.type, 'platform');
    assert.equal(plugin.description, 'Builds station packages');
    assert.equal(plugin.version, '0.1.0');
    assert.equal(plugin.packager, true);
    assert.deepEqual(plugin.providers, []);
});

test('hand mesh is the manager type, and displayed names are short without changing declarations', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'ds-hand-mesh-type' });
    const handMesh = { version: 1, id: 'surface', label: 'Surface', program: 'runtime.exe', args: [], settingsVersion: 1, settings: [{ key: 'quality', label: 'Quality', type: 'number', min: 1, max: 3, default: 2 }] };
    for (const [id, type, title] of [['generic-mesh', 'plugin', 'MANO Hand Mesh'], ['declared-mesh', 'post-processing', 'SOMA hand mesh'], ['smoothing', 'post-processing', 'Other hand mesh']]) {
      const dir = path.join(workspace, 'plugins', id); await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title, type, version: '0.1.0', ...(id !== 'smoothing' ? { handMesh } : {}) }));
    }
    const panel = new Panel(workspace, workspace, { send() {} } as ConstructorParameters<typeof Panel>[2]);
    const presented = await panel.managedPlugins();
    assert.deepEqual(sortPlugins(presented, 'type').map(plugin => [plugin.id, plugin.title, plugin.type, managerName(plugin)]), [
      ['generic-mesh', 'MANO Hand Mesh', 'hand mesh', 'MANO'], ['declared-mesh', 'SOMA hand mesh', 'hand mesh', 'SOMA'], ['smoothing', 'Other hand mesh', 'post-processing', 'Other hand mesh'],
    ]);
    assert.equal((await pluginMeta(workspace, 'declared-mesh')).type, 'post-processing');
    assert.equal((await pluginMeta(workspace, 'declared-mesh')).title, 'SOMA hand mesh');
});

test('a plugin declared off by default stays off until enabled, and is listed off', async t => {
  const { pluginEnabled } = await import('../src/extension-catalog.ts');
  const workspace = await temporaryDirectory(t, { prefix: 'ds-default-off' });
    const dir = path.join(workspace, 'plugins', 'publisher-cloud');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Cloud', type: 'publisher', version: '0.1.0', enabledByDefault: false }));
    const meta = await pluginMeta(workspace, 'publisher-cloud');
    assert.equal(meta.enabledByDefault, false);
    const plugin = { id: 'publisher-cloud', key: 'workspace:publisher-cloud', meta } as Parameters<typeof pluginEnabled>[0];
    assert.equal(pluginEnabled(plugin, { disabled: [], settings: {}, panelSettings: {} }), false, 'off with no preference');
    assert.equal(pluginEnabled(plugin, { disabled: [], enabled: ['workspace:publisher-cloud'], settings: {}, panelSettings: {} }), true, 'on once enabled');
    assert.equal(pluginEnabled(plugin, { disabled: ['publisher-cloud'], enabled: ['publisher-cloud'], settings: {}, panelSettings: {} }), false, 'disabled wins');
    const usual = { ...plugin, meta: { ...meta, enabledByDefault: undefined } };
    assert.equal(pluginEnabled(usual, { disabled: [], settings: {}, panelSettings: {} }), true, 'other plugins stay on by default');
    const panel = new Panel(workspace, workspace, { send() {} } as ConstructorParameters<typeof Panel>[2]);
    assert.equal((await panel.managedPlugins())[0].enabled, false, 'the manager lists it off');
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Cloud', type: 'publisher', version: '0.1.0', enabledByDefault: 'no' }));
    await assert.rejects(pluginMeta(workspace, 'publisher-cloud'), /enabledByDefault must be boolean/);
});

test('saved plugin settings keep only values that differ from their defaults, so a changed default reaches them', () => {
  const fields = [
    { key: 'profile', label: 'Library', type: 'select', default: '2.0.0', options: [{ value: '2.0.0', label: 'a' }, { value: 'rnd4', label: 'b' }] },
    { key: 'minCameras', label: 'Cameras', type: 'number', default: 0, min: 0, max: 8 },
    { key: 'path', label: 'Path', type: 'text', default: '' },
    { key: 'note', label: 'Note', type: 'text' },
  ] as PluginSetting[];
  assert.deepEqual(storedSettings(fields, { profile: '2.0.0', minCameras: 0, path: '', note: '' }), { note: '' }, 'a field without a default is kept as chosen');
  assert.deepEqual(storedSettings(fields, { profile: 'rnd4', minCameras: 2, path: 'C:/x' }), { profile: 'rnd4', minCameras: 2, path: 'C:/x' });
  // The plugin's default moves: a value never chosen follows it.
  const later = fields.map(f => f.key === 'profile' ? { ...f, default: 'rnd4' } : f) as PluginSetting[];
  assert.equal(effectiveSettings(later, storedSettings(fields, { profile: '2.0.0' })).profile, 'rnd4');
  assert.throws(() => storedSettings(fields, { profile: 'nope' }), /invalid setting profile/);
});

test('a runtime setting can show what the running app actually uses, read from its hand status line', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'xrb-plugin-in-use' });
    const dir = path.join(workspace, 'plugins', 'input-tracker');
    await fs.mkdir(dir, { recursive: true });
    const write = (inUse: unknown, source = 'settings') => fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Pose Input', type: 'input', version: '0.1.0',
      ...(source === 'settings' ? { settings: [{ key: 'profile', label: 'Tracking library', type: 'select', default: '2.0.0', options: [{ value: '2.0.0', label: '2.0.0' }], inUse }] }
        : { panel: { settings: [{ key: 'profile', label: 'Tracking library', type: 'select', default: '2.0.0', options: [{ value: '2.0.0', label: '2.0.0' }], inUse }] } }) }));
    await write({ pattern: 'TrackLib (\\d+\\.\\d+\\.\\d+) loaded', text: 'In use: TrackLib {1}' });
    const field = (await pluginMeta(workspace, 'input-tracker')).settings![0];
    assert.equal(settingInUseText(field, 'TrackLib 2.0.0 loaded'), 'In use: TrackLib 2.0.0');
    assert.equal(settingInUseText(field, 'Calibration loaded'), null, 'other status lines leave it unchanged');
    for (const bad of [{ pattern: '(', text: 'x {1}' }, { pattern: 'a(b)', text: 'no placeholder' }, { pattern: 'a(b)', text: 'x {1}', extra: 1 }, 'text']) {
      await write(bad); await assert.rejects(pluginMeta(workspace, 'input-tracker'), /invalid inUse/, JSON.stringify(bad));
    }
    await write({ pattern: 'a(b)', text: 'x {1}' }, 'panel');
    await assert.rejects(pluginMeta(workspace, 'input-tracker'), /invalid inUse/, 'only runtime settings report what they use');
});

test('the panel keeps what a run reported in use and shows it right after the setting dropdown', async () => {
  const [panel, pluginService, pluginRoutes, app] = await Promise.all([fs.readFile(new URL('../src/panel.ts', import.meta.url), 'utf8'), fs.readFile(new URL('../src/features/plugins/service.ts', import.meta.url), 'utf8'), fs.readFile(new URL('../src/features/plugins/routes.ts', import.meta.url), 'utf8'), appSource()]);
  assert.match(panel, /const status = handStatusText\(String\(text\)\);\s*if \(status\) void this\.noteSettingsInUse\(status\)/);
  assert.equal(handStatusText('    4.512 [hands] Pose Input: TrackLib 2.0.0 loaded'), 'TrackLib 2.0.0 loaded', 'the host prefixes its seconds');
  assert.equal(handStatusText('[hands] tracker: TrackLib 1.2.1 loaded\r'), 'TrackLib 1.2.1 loaded');
  assert.equal(handStatusText('    4.512 [panel] host exited with code 0'), null);
  assert.match(pluginService, /inUseText: this\.host\.settingInUse\(/);
  assert.match(pluginRoutes, /sendJson\(res, 200, \{ \.\.\.available, providers, handProviders, handAvailability, handsInUse,/, 'the Hands section gets what the run used');
  const chips = await fs.readFile(new URL('../ui/features/settings/sections/hands.tsx', import.meta.url), 'utf8');
  assert.match(chips, /data-hands-preset-status=\{presetId\}[\s\S]*status-chips-more[\s\S]*\{inUse\.map\(item => \(/, 'it shows right after the preset status');
  assert.match(chips, /<Badge key=\{item\.text\} tone=\{item\.running \? 'ok' : 'neutral'\} data-hands-in-use/, 'the Ready/Running chip style: neutral when selected, green while running');
  assert.match(panel, /if \(s\.phase === 'idle' && this\.settingsInUse\.size\) \{\s*this\.settingsInUse\.clear\(\);/, 'what a run used ends with the run');
  assert.match(app, /on\('hands-in-use', \(data\) => \{/);
  assert.match(pluginPagesSourceSync(), /const after = setting\.inUseText \? <span className="muted settings-in-use" data-setting-in-use="">\{setting\.inUseText\}<\/span> : undefined;\s*return \{ kind: 'select', select: \{ label: setting\.label, hint: setting\.hint, name: setting\.key, value: value \?\? '', options, labels, disabled, after,/);
});

// The Hands section shows each selected value before any run; a backend reads as its label spells it ("TensorRT", "CUDA"), not as stored.
test('before a run, the Hands section shows the selected values, a backend in its label spelling', async t => {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'xrb-hands-in-use' }));
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace'), dir = path.join(workspace, 'plugins', 'input-tracker');
  await fs.mkdir(core); await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Pose Input', type: 'input', version: '0.1.0', settings: [
    { key: 'profile', label: 'Tracking library', type: 'select', default: '2.0.0', options: [{ value: '2.0.0', label: '2.0.0 (current)' }, { value: '1.2.1', label: '1.2.1 (old)' }],
      inUse: { pattern: '^TrackLib (\\d+\\.\\d+\\.\\d+) loaded$', text: 'TrackLib {1}' } },
    { key: 'inference', label: 'Inference', type: 'select', default: 'cuda', options: [{ value: 'cuda', label: 'CUDA (default)' }, { value: 'tensorrt', label: 'TensorRT (experimental)' }],
      inUse: { pattern: '^Hand models run on (CUDA|TensorRT|TensorRT \\(partly\\))$', text: '{1}' } },
  ] }));
  const port = await freePort(), app = createServer({ repo: core, workspace, port }), base = `http://127.0.0.1:${port}`;
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  t.after(() => app.close());
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  const chips = async () => (await fetch(`${base}/api/plugins`).then(r => r.json())).handsInUse;
  assert.deepEqual(await chips(), [{ text: 'TrackLib 2.0.0', running: false }, { text: 'CUDA', running: false }]);
  const saved = await fetch(`${base}/api/plugins/manage/input-tracker`, { method: 'PUT', headers: { Origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ settings: { inference: 'tensorrt' } }) });
  assert.equal(saved.status, 200, await saved.text());
  assert.deepEqual(await chips(), [{ text: 'TrackLib 2.0.0', running: false }, { text: 'TensorRT', running: false }]);
});
