import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { debugTopicDeclarations, selectedPluginDebugTopics, pluginDebugLibrary } from '../src/debug-topic-contract.ts';
import { pluginMeta } from '../src/plugin-manager.ts';
import { resolvePluginCatalog } from '../src/extension-catalog.ts';
import { portableHostConfig } from '../src/package-content.ts';
// @ts-ignore browser module
import { libraryGroups } from '../../../embedded/plugins/debug/browser/board.mjs';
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
test('app topics group under the running app name and another app leaves preset topics unavailable', () => {
  const declaration = { ...topic, topic: 'app.example.score', group: 'Ignored app-supplied group', op: 'declare' };
  const groups = libraryGroups({ running: true, appName: 'Example game', declarations: new Map([[declaration.topic, declaration]]), cards: [declaration.topic, 'app.other.score'] });
  const own = groups.find((group: any) => group.group === 'Example game').entries[0];
  assert.equal(own.available, true); assert.equal(own.checked, true);
  const other = groups.find((group: any) => group.group === 'App').entries[0];
  assert.equal(other.topic, 'app.other.score'); assert.equal(other.available, false); assert.equal(other.checked, true);
  assert.match(other.reason, /Nothing in the running app/);
});
test('plugin library groups enabled topics with source reasons and omits disabled topics without changing presets', () => {
  const declaration = { ...topic, topic: 'plugin.tracker.device', op: 'declare' };
  const plugin = { id: 'tracker', title: 'Hand tracker', enabled: true, topics: [declaration] };
  const entry = (options: any) => libraryGroups({ plugins: [plugin], cards: [declaration.topic], ...options }).find((group: any) => group.group === 'Hand tracker').entries[0];
  assert.match(entry({}).reason, /No app/);
  assert.match(entry({ running: true }).reason, /not selected/);
  const cards = [declaration.topic];
  const disabled = libraryGroups({ plugins: [{ ...plugin, enabled: false }], cards, running: true, declarations: new Map([[declaration.topic, declaration]]) });
  assert.ok(!disabled.some((group: any) => group.group === 'Hand tracker'), 'live declarations cannot revive a disabled palette entry');
  assert.deepEqual(cards, [declaration.topic], 'source filtering preserves saved instances');
  assert.equal(entry({ cards }).checked, true, 're-enabling restores the saved selection');
  const declarations = new Map([[declaration.topic, declaration]]);
  assert.match(entry({ running: true, declarations }).reason, /not published/);
  const live = entry({ running: true, declarations, values: new Map([[declaration.topic, { hz: 60 }]]) });
  assert.equal(live.available, true); assert.equal(live.reason, null); assert.equal(live.checked, true);
});
