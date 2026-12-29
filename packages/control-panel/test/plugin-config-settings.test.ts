import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { PluginConfigConflict, PluginConfigInvalid, readUserPluginConfigState, writeUserPluginConfig } from '../src/plugin-config.ts';
import { pluginMeta, type PluginSetting } from '../src/plugin-manager.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { pluginPagesSourceSync } from './app-source.ts';

const fields: PluginSetting[] = [
  { key: 'configured', label: 'Configured', type: 'boolean', default: false },
  { key: 'origin', label: 'HTTPS origin', type: 'text', default: '' },
  { key: 'timeout', label: 'Timeout', type: 'number', default: 10, min: 1, max: 100 },
];

async function workspace(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'plugin-config' });
  return { root, file: path.join(root, 'config/plugins/publisher/config.json') };
}

test('reading state never creates the config and reports an absent revision', async t => {
  const w = await workspace(t);
  const state = await readUserPluginConfigState(w.root, 'publisher', fields);
  assert.deepEqual(state, { revision: 'absent', values: { configured: false, origin: '', timeout: 10 } });
  await assert.rejects(fs.access(path.join(w.root, 'config')));
});

test('an explicit save writes defaults plus changes and returns the new revision', async t => {
  const w = await workspace(t);
  const saved = await writeUserPluginConfig(w.root, 'publisher', fields, { configured: true, origin: 'https://site.example' }, 'absent');
  assert.deepEqual(saved.values, { configured: true, origin: 'https://site.example', timeout: 10 });
  assert.match(saved.revision, /^[a-f0-9]{64}$/);
  assert.deepEqual(JSON.parse(await fs.readFile(w.file, 'utf8')), { configured: true, origin: 'https://site.example', timeout: 10 });
  assert.deepEqual(await readUserPluginConfigState(w.root, 'publisher', fields), saved);
});

test('saves preserve unknown fields and replace only the declared values', async t => {
  const w = await workspace(t);
  await fs.mkdir(path.dirname(w.file), { recursive: true });
  await fs.writeFile(w.file, '{"origin":"https://old.example","future":{"keep":1}}\n');
  const { revision } = await readUserPluginConfigState(w.root, 'publisher', fields);
  await writeUserPluginConfig(w.root, 'publisher', fields, { origin: 'https://new.example' }, revision);
  const saved = JSON.parse(await fs.readFile(w.file, 'utf8'));
  assert.deepEqual(saved.future, { keep: 1 });
  assert.equal(saved.origin, 'https://new.example');
  assert.deepEqual((await fs.readdir(path.dirname(w.file))).sort(), ['config.json'], 'no staging leftovers');
});

test('a stale revision is refused without touching the file', async t => {
  const w = await workspace(t);
  const first = await writeUserPluginConfig(w.root, 'publisher', fields, { origin: 'https://a.example' }, 'absent');
  const bytes = '{"origin":"https://edited.example"}\n';
  await fs.writeFile(w.file, bytes);
  await assert.rejects(writeUserPluginConfig(w.root, 'publisher', fields, { origin: 'https://b.example' }, first.revision), PluginConfigConflict);
  await assert.rejects(writeUserPluginConfig(w.root, 'publisher', fields, { origin: 'https://b.example' }, 'absent'), PluginConfigConflict);
  await assert.rejects(writeUserPluginConfig(w.root, 'publisher', fields, { origin: 'https://b.example' }, undefined), PluginConfigConflict);
  assert.equal(await fs.readFile(w.file, 'utf8'), bytes);
});

test('invalid and undeclared values are refused per field', async t => {
  const w = await workspace(t);
  await assert.rejects(writeUserPluginConfig(w.root, 'publisher', fields, { timeout: 0 }, 'absent'), (error: unknown) => error instanceof PluginConfigInvalid && error.field === 'timeout' && /Timeout/.test(error.message));
  await assert.rejects(writeUserPluginConfig(w.root, 'publisher', fields, { configured: 'yes' }, 'absent'), (error: unknown) => error instanceof PluginConfigInvalid && error.field === 'configured');
  await assert.rejects(writeUserPluginConfig(w.root, 'publisher', fields, { token: 'x' }, 'absent'), (error: unknown) => error instanceof PluginConfigInvalid && error.field === 'token');
  await assert.rejects(fs.access(w.file));
});

async function metaWith(t: TestContext, config: unknown[], settings: unknown[] = [{ key: 'production', label: 'Production', type: 'boolean', default: false }, { key: 'mode', label: 'Mode', type: 'text', default: '' }], manifest: Record<string, unknown> = {}) {
  const w = await workspace(t), dir = path.join(w.root, 'plugins', 'publisher');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Publisher', type: 'publisher', version: '0.1.0', settings, config, ...manifest }));
  return pluginMeta(w.root, 'publisher');
}

test('config fields may be shown only while one of the plugin\'s boolean settings is on', async t => {
  const meta = await metaWith(t, [{ key: 'origin', label: 'Origin', type: 'text', default: '', section: 'Production', shownWhen: 'production' }]);
  assert.equal(meta.config![0].shownWhen, 'production');
  await assert.rejects(metaWith(t, [{ key: 'origin', label: 'Origin', type: 'text', shownWhen: 'missing' }]), /shownWhen must name a boolean runtime setting/);
  await assert.rejects(metaWith(t, [{ key: 'origin', label: 'Origin', type: 'text', shownWhen: 'mode' }]), /shownWhen must name a boolean runtime setting/);
  await assert.rejects(metaWith(t, [{ key: 'origin', label: 'Origin', type: 'text', shownWhen: 'bad key' }]), /invalid shownWhen/);
  await assert.rejects(metaWith(t, [], [{ key: 'production', label: 'Production', type: 'boolean', shownWhen: 'production' }]), /invalid shownWhen/, 'the destination shorthand is config only');
});

test('a runtime visibility condition requires another runtime setting and one of its valid values', async t => {
  // Conditional plugin runtime settings: a tracker declares a fallback for one of its engine modes.
  const engine = { key: 'engine', label: 'Model engine', type: 'select', default: 'standard', options: [
    { value: 'standard', label: 'Standard' }, { value: 'accelerated', label: 'Accelerated' },
  ] };
  const fallback = { key: 'fallback', label: 'Use standard fallback', type: 'boolean', default: false };
  const shownWhen = { key: 'engine', equals: 'accelerated' };
  const meta = await metaWith(t, [], [engine, { ...fallback, shownWhen }]);
  assert.deepEqual(meta.settings?.find(field => field.key === 'fallback')?.shownWhen, shownWhen);
  await assert.rejects(metaWith(t, [], [{ ...fallback, shownWhen }], { panel: { settings: [engine] } }), /settings\.fallback shownWhen must name another runtime setting/);
  await assert.rejects(metaWith(t, [], [engine, { ...fallback, shownWhen: { key: 'fallback', equals: true } }]), /settings\.fallback shownWhen must name another runtime setting/);
  await assert.rejects(metaWith(t, [], [engine, { ...fallback, shownWhen: { key: 'engine', equals: 'Accelerated' } }]), /settings\.fallback shownWhen equals is not valid for engine/);
  await assert.rejects(metaWith(t, [], [engine, { ...fallback, shownWhen: { key: 'engine', equals: true } }]), /settings\.fallback shownWhen equals is not valid for engine/);
  await assert.rejects(metaWith(t, [], [engine, { ...fallback, shownWhen: { key: 'engine' } }]), /settings\.fallback has an invalid shownWhen/);
  await assert.rejects(metaWith(t, [{ ...fallback, shownWhen }], [engine]), /config\.fallback has an invalid shownWhen/);
  await assert.rejects(metaWith(t, [], [engine], { panel: { settings: [{ ...fallback, shownWhen }] } }), /panel\.settings\.fallback has an invalid shownWhen/);
});

// Runtime settings fold too: asked for so a tracker's calibration path and interaction area sit in a last, collapsed Advanced.
test('config fields and runtime settings may be folded under Advanced; the flag is boolean', async t => {
  const meta = await metaWith(t, [{ key: 'timeout', label: 'Timeout', type: 'number', default: 1, advanced: true }, { key: 'origin', label: 'Origin', type: 'text', default: '' }]);
  assert.equal(meta.config![0].advanced, true);
  assert.equal(meta.config![1].advanced, undefined);
  await assert.rejects(metaWith(t, [{ key: 'timeout', label: 'Timeout', type: 'number', advanced: 'yes' }]), /invalid advanced flag/);
  const runtime = await metaWith(t, [], [{ key: 'calibrationPath', label: 'Calibration data path', type: 'text', default: '', advanced: true }, { key: 'mode', label: 'Mode', type: 'text', default: '' }]);
  assert.deepEqual(runtime.settings!.map(field => field.advanced), [true, undefined], 'a runtime setting keeps its advanced flag');
  await assert.rejects(metaWith(t, [], [{ key: 'calibrationPath', label: 'Calibration data path', type: 'text', advanced: 'yes' }]), /invalid advanced flag/);
  const kept = await metaWith(t, [{ key: 'ready', label: 'Ready', type: 'boolean', default: false, hidden: true }]);
  assert.equal(kept.config![0].hidden, true, 'a config field can be kept out of Settings');
  const app = pluginPagesSourceSync();
  assert.equal(app.split('.filter((setting: PluginSetting) => !setting.hidden && !debugShortcutField(plugin, setting))').length, 3, 'Settings never shows or saves a hidden field');
  const headset = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../../../embedded/plugins/platform-headset/xrb-plugin.json', import.meta.url), 'utf8'));
  assert.deepEqual(headset.config.map((f: { key: string; hidden?: boolean }) => [f.key, f.hidden]), [['toolchainConfigured', true], ['toolchainFile', true]], 'Headset setup writes its toolchain settings; Settings does not show them');
  await assert.rejects(metaWith(t, [{ key: 'ready', label: 'Ready', type: 'boolean', hidden: 'yes' }]), /invalid hidden flag/);
  await assert.rejects(metaWith(t, [], [{ key: 'production', label: 'Production', type: 'boolean', hidden: true }]), /invalid hidden flag/);
});

// Asked for so a plugin folds its runtime settings from a top-level list, which a core older than the per-setting flag
// ignores, so the plugin still loads there.
test('a top-level advancedSettings list folds the runtime settings it names, as their own advanced flag does', async t => {
  const tracker = [
    { key: 'trackingLibrary', label: 'Tracking library', type: 'text', default: '', section: 'Tracking' },
    { key: 'calibrationPath', label: 'Calibration data path', type: 'text', default: '', targetMachinePath: true },
    { key: 'interactionArea', label: 'Interaction area', type: 'text', default: '' },
    { key: 'minCameras', label: 'Minimum cameras', type: 'number', default: 0, section: 'Cameras', advanced: true },
  ];
  const meta = await metaWith(t, [], tracker, { advancedSettings: ['calibrationPath', 'interactionArea'] });
  assert.deepEqual(meta.settings!.map(field => [field.key, field.advanced]),
    [['trackingLibrary', undefined], ['calibrationPath', true], ['interactionArea', true], ['minCameras', true]], 'listed and flagged settings both fold');
  assert.deepEqual(meta.settings![1], { key: 'calibrationPath', label: 'Calibration data path', type: 'text', default: '', targetMachinePath: true, advanced: true },
    'the list changes nothing else about a setting');
  const panel = { panel: { settings: [{ key: 'theme', label: 'Theme', type: 'text', default: '' }] } };
  await assert.rejects(metaWith(t, [], tracker, { advancedSettings: ['calibrationPath', 'missing'] }), /advancedSettings names no runtime setting missing/);
  await assert.rejects(metaWith(t, [], tracker, { ...panel, advancedSettings: ['theme'] }), /advancedSettings names no runtime setting theme/, 'panel settings do not fold');
  await assert.rejects(metaWith(t, [], tracker, { advancedSettings: ['calibrationPath', 'calibrationPath'] }), /advancedSettings must be a list of distinct setting keys/);
  await assert.rejects(metaWith(t, [], tracker, { advancedSettings: 'calibrationPath' }), /advancedSettings must be a list of distinct setting keys/);
  await assert.rejects(metaWith(t, [], tracker, { advancedSettings: [1] }), /advancedSettings must be a list of distinct setting keys/);
});
