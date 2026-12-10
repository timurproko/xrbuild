import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { debugTopicDeclarations, selectedPluginDebugTopics, pluginDebugLibrary } from '../src/debug-topic-contract.ts';
import { pluginMeta } from '../src/plugin-manager.ts';
import { resolvePluginCatalog } from '../src/extension-catalog.ts';
import { portableHostConfig } from '../src/package-content.ts';
const topic = { topic: 'device', title: 'Device', group: 'Input', kind: 'metrics' as const, fields: [{ key: 'hz', label: 'Rate', unit: 'Hz' }] };
const parent = process.env.XRB_TEST_ROOT ?? path.resolve('.artifacts');
test('manifest debug declarations skip invalid entries, preserve features and surface warnings', async () => {
  await fs.mkdir(parent, { recursive: true }); const workspace = await fs.mkdtemp(path.join(parent, 'plugin-topics-'));
  try {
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
  } finally { await fs.rm(workspace, { recursive: true, force: true }); }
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
// Browser library grouping is tested by the Debug owner's topic-library suite.
