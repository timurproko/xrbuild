import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import test from 'node:test';
import { debugTopicDeclarations, selectedPluginDebugTopics, pluginDebugLibrary, selectedInputInUse, inUseLines } from '../src/debug-topic-contract.ts';
import { pluginMeta } from '../src/plugin-manager.ts';
import { resolvePluginCatalog } from '../src/extension-catalog.ts';
import { portableHostConfig } from '../src/package-content.ts';
import { LaunchDescription } from '../src/features/run/launch-description.ts';
const topic = { topic: 'device', title: 'Device', group: 'Input', kind: 'metrics' as const, fields: [{ key: 'hz', label: 'Rate', unit: 'Hz' }] };
test('manifest debug declarations skip invalid entries, preserve features and surface warnings', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'plugin-topics' });
  {
    const root = path.join(workspace, 'plugins', 'tracker'); await fs.mkdir(root, { recursive: true });
    const manifest = { title: 'Tracker', type: 'input', version: '1.0.0', debugTopics: [topic, { ...topic, topic: 'bad', kind: 'chart' }], settings: [{ key: 'rate', label: 'Rate', type: 'number' }] };
    await fs.writeFile(path.join(root, 'xrb-plugin.json'), JSON.stringify(manifest));
    const meta = await pluginMeta(workspace, 'tracker');
    assert.deepEqual(meta.debugTopics, [topic]); assert.equal(meta.settings?.length, 1); assert.equal(meta.debugWarnings?.length, 1);
    const catalog = await resolvePluginCatalog(workspace);
    assert.equal(catalog.selected.length, 1); assert.deepEqual(catalog.problems, [], 'debug warnings never block services or native builds');
    assert.match(catalog.selected[0].meta.debugWarnings!.join(' '), /debugTopics\[1\]/);
    const provider = { name: 'tracker-source', path: path.join(root, 'bin', 'xrb_tracker.dll') };
    const config = selectedPluginDebugTopics(catalog, [provider, { name: 'desktop', builtin: true }], new Set(['tracker-source', 'desktop']));
    assert.deepEqual(config, { 'tracker-source': { id: 'tracker', topics: [topic] } });
    assert.deepEqual(selectedPluginDebugTopics(catalog, [provider], new Set()), {});
    const selection = { input: 'tracker-source', inputs: ['tracker-source'], display: 'desktop', platform: '' };
    const portable = portableHostConfig({ plugins: ['tracker-source'], selection, config: { ...selection, plugins: {}, debugTopics: { ...config, unused: { id: 'other', topics: [topic] } } } });
    assert.deepEqual(portable.debugTopics, config, 'only selected declarations survive staging');
    catalog.prefs.disabled.push('tracker');
    assert.deepEqual(selectedPluginDebugTopics(catalog, [provider], new Set(['tracker-source'])), {});
    assert.equal(pluginDebugLibrary(catalog)[0].enabled, false);
    await fs.writeFile(path.join(root, 'xrb-plugin.json'), JSON.stringify({ ...manifest, debugTopics: undefined }));
    assert.deepEqual((await pluginMeta(workspace, 'tracker')).debugTopics, []);
  }
});
test('local topic names must be strings, never missing or coerced from other JSON types', () => {
  const { topic: _local, ...missing } = topic;
  for (const entry of [missing, ...[undefined, null, 123, true, {}, ['device']].map(value => ({ ...topic, topic: value }))]) {
    const result = debugTopicDeclarations('tracker', [entry, topic]);
    assert.deepEqual(result.debugTopics, [topic], `rejected non-string topic: ${JSON.stringify(entry)}`);
    assert.equal(result.debugWarnings.length, 1);
    assert.match(result.debugWarnings[0], /debugTopics\[0\].*invalid/);
  }
});
test('declarations reject bad fields, foreign names, duplicates, layouts and oversized payloads', () => {
  for (const entry of [{ ...topic, fields: [{ key: '1bad' }] }, { ...topic, topic: 'core.' }, { ...topic, layout: 'custom' }, { ...topic, fields: [{ key: 'hz', label: 'x'.repeat(16384) }] }]) {
    assert.equal(debugTopicDeclarations('tracker', [entry]).debugTopics.length, 0);
  }
  assert.equal(debugTopicDeclarations('tracker', [topic, topic]).debugWarnings.length, 1);
  assert.equal(debugTopicDeclarations('tracker', {}).debugWarnings.length, 1);
  assert.equal(debugTopicDeclarations('tracker', undefined).debugWarnings.length, 0);
});
// The Debug overlay shows the hand model engine that actually ran, so a fallback to CUDA is visible (the ask). The tracker's
// setting declares it as an inUse pattern of fixed choices; the host matches exact status lines, so the panel lists them.
test('a selected input setting\'s inUse choices become the exact status lines the host shows on the Debug cards', async t => {
  const temp = await temporaryDirectory(t, { prefix: 'plugin-in-use' }), core = path.join(temp, 'core'), workspace = path.join(temp, 'user');
  await fs.mkdir(core);
  const root = path.join(workspace, 'plugins', 'tracker'); await fs.mkdir(root, { recursive: true });
  await fs.writeFile(path.join(root, 'xrb-plugin.json'), JSON.stringify({ title: 'Tracker', type: 'input', version: '1.0.0', settings: [
    { key: 'profile', label: 'Tracking library', type: 'select', default: '2.0.0', options: [{ value: '2.0.0', label: '2.0.0' }],
      inUse: { pattern: '^TrackLib (\\d+\\.\\d+\\.\\d+) loaded$', text: 'TrackLib {1}' } },
    { key: 'inference', label: 'Hand model engine', type: 'select', default: 'cuda', options: [{ value: 'cuda', label: 'CUDA' }, { value: 'tensorrt', label: 'TensorRT' }],
      inUse: { pattern: '^Hand models run on (CUDA|TensorRT|TensorRT \\(partly\\))$', text: '{1}' } },
  ] }));
  const catalog = await resolvePluginCatalog(workspace);
  const provider = { name: 'tracker-source', path: path.join(root, 'bin', 'xrb_tracker.dll') };
  const engine = { label: 'Hand model engine', lines: { 'Hand models run on CUDA': 'CUDA', 'Hand models run on TensorRT': 'TensorRT', 'Hand models run on TensorRT (partly)': 'TensorRT (partly)' } };
  assert.deepEqual(selectedInputInUse(catalog, [provider, { name: 'desktop', builtin: true }], ['tracker-source', 'desktop']), { 'tracker-source': [engine] },
    'the library version pattern cannot list its lines, so only the engine shows');
  assert.deepEqual(selectedInputInUse(catalog, [provider], ['mouse']), {}, 'only selected inputs');

  const selection = { input: 'tracker-source', inputs: ['tracker-source'], display: 'desktop', platform: '' };
  const launch = new LaunchDescription({
    repo: core, workspace, projects: workspace, instanceId: 'instance', panelUrl: () => null,
    nativeProviders: async () => ({ providers: [{ ...provider, role: 'input' }], rejected: [], error: null }) as never,
  } as unknown as ConstructorParameters<typeof LaunchDescription>[0]);
  const run = await launch.runtimeConfig({ name: 'Example', kind: 'app' }, selection);
  assert.deepEqual(run.inUse, { 'tracker-source': [engine] }, 'the run configuration the host reads');
  const packaged = (inUse: unknown) => portableHostConfig({ plugins: ['tracker-source'], selection, config: { ...selection, plugins: {}, inUse: inUse as never } });
  assert.deepEqual(packaged({ 'tracker-source': [engine], other: [engine] }).inUse, { 'tracker-source': [engine] }, 'only selected inputs survive staging');
  assert.equal(packaged(undefined).inUse, undefined);
  for (const bad of [[engine, engine, engine, engine, engine, engine, engine, engine, engine], [{ ...engine, lines: {} }], [{ ...engine, label: 'x'.repeat(81) }],
    [{ ...engine, lines: { 'Hand models run on CUDA': 'x'.repeat(201) } }], [{ ...engine, extra: true }], 'Hand model engine'])
    assert.throws(() => packaged({ 'tracker-source': bad }), /Invalid packaged in-use lines/, JSON.stringify(bad).slice(0, 80));

  catalog.prefs.disabled.push('tracker');
  assert.deepEqual(selectedInputInUse(catalog, [provider], ['tracker-source']), {}, 'a disabled plugin shows nothing');
});
test('only a pattern of text around one group of fixed choices lists its status lines', () => {
  const field = (pattern: string, text = '{1}') => ({ key: 'inference', label: 'Hand model engine', type: 'select' as const, inUse: { pattern, text } });
  assert.deepEqual(inUseLines(field('^Engine: (CPU|GPU)\\.$', 'on {1}')), { 'Engine: CPU.': 'on CPU', 'Engine: GPU.': 'on GPU' });
  assert.deepEqual(inUseLines(field('^Hand models run on (CUDA|)$')), { 'Hand models run on CUDA': 'CUDA' }, 'an empty choice shows nothing in the Hands section either');
  for (const pattern of ['Hand models run on (CUDA|TensorRT)$', '^Hand models run on (CUDA|TensorRT)', '^TrackLib (\\d+\\.\\d+\\.\\d+) loaded$',
    '^Hand models run on (?:CUDA|TensorRT)$', '^(CUDA)|(TensorRT)$', '^Hand models run on (CUDA|Tensor.*)$'])
    assert.equal(inUseLines(field(pattern)), null, pattern);
});
// Browser library grouping is tested by the Debug owner's topic-library suite.
