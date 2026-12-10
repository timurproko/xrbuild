// Core page/server integration; owner preset/store/client/card tests run in the embedded Debug suite.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createServer } from '@xr-build/control-panel/dev';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { DebugTools } from '../src/debug-tools.ts';
import { validateRunOverrides } from '../src/project-run-settings.ts';
import { navigationItems } from '../ui/navigation.js';
const parent = process.env.XRB_TEST_ROOT ?? path.resolve(REPO, '.artifacts');
async function scratch(name: string) { await fs.mkdir(parent, { recursive: true }); return fs.mkdtemp(path.join(parent, `${name}-`)); }
async function panel(disabled: boolean, run: (base: string, root: string) => Promise<void>) {
  const root = await scratch('debug-panel'), port = await freePort();
  if (disabled) await fs.writeFile(path.join(root, 'xrb-plugins.json'), JSON.stringify({ disabled: ['debug'], settings: {} }));
  const app = createServer({ repo: REPO, workspace: root, port });
  await new Promise<void>(resolve => app.server.listen(port, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${port}`, root); } finally { await app.close(); await fs.rm(root, { recursive: true, force: true }); }
}
test('per-app run overrides validate preset identities independently of the provider', () => {
  assert.deepEqual(validateRunOverrides({ debugPreset: 'cameras' }), { debugPreset: 'cameras' });
  assert.deepEqual(validateRunOverrides({ debugPreset: 'none' }), { debugPreset: 'none' });
  assert.throws(() => validateRunOverrides({ debugPreset: 'Bad Id' }), /unsupported/);
  assert.throws(() => validateRunOverrides({ debugPreset: 3 }), /unsupported/);
});
test('Debug page, menu entry, modules and workspace presets with the plugin enabled', async () => {
  const items = navigationItems('http://127.0.0.1:5180', [{ id: 'debug', label: 'Debug', url: 'http://127.0.0.1:5180/debug/' }], 'debug');
  assert.deepEqual(items.slice(0, 3).map((i: any) => i.id), ['projects', 'hands', 'debug']);
  assert.equal(items.find((i: any) => i.id === 'debug').current, true);
  assert.equal(navigationItems('http://127.0.0.1:5180', [], 'projects').some((i: any) => i.id === 'debug'), false);
  await panel(false, async (base, root) => {
    const status = await fetch(base + '/api/debug').then(r => r.json());
    assert.equal(status.available, true, status.reason);
    assert.equal((await fetch(base + '/debug/')).status, 200);
    for (const module of [status.board, status.cards, status.client, status.presets, status.style, status.charts]) assert.equal((await fetch(base + module)).status, 200, module);
    assert.equal((await fetch(base + '/debug/tools/topic-sources.mjs')).status, 200);
    const fixture = path.join(root, 'plugins', 'topic-fixture'); await fs.mkdir(fixture, { recursive: true });
    await fs.writeFile(path.join(fixture, 'xrb-plugin.json'), JSON.stringify({ title: 'Topic fixture', type: 'plugin', version: '1.0.0',
      settings: [{ key: 'quality', label: 'Quality', type: 'number' }],
      debugTopics: [{ topic: 'counter', title: 'Counter', group: 'Fixture', kind: 'metrics', fields: [{ key: 'count' }] }, { topic: 'invalid', title: 'Invalid', group: 'Fixture', kind: 'chart', fields: [] }] }));
    const topics = await fetch(base + '/api/debug/topics'); assert.equal(topics.status, 200);
    const source = (await topics.json()).plugins.find((p: any) => p.id === 'topic-fixture');
    assert.equal(source.title, 'Topic fixture'); assert.equal(source.topics[0].topic, 'plugin.topic-fixture.counter');
    const managed = await fetch(base + '/api/plugins/manage').then(r => r.json());
    const plugin = managed.plugins.find((p: any) => p.id === 'topic-fixture');
    assert.match(plugin.warnings.join(' '), /debugTopics\[1\]/);
    assert.equal(plugin.problem, null, 'invalid topic warnings do not hide the plugin settings'); assert.equal(plugin.settings.length, 1);
    assert.equal((await fetch(base + '/debug/tools/preset-store.mjs')).status, 404, 'only browser modules are served');
    const navigation = await fetch(base + '/api/navigation').then(r => r.json()); assert.ok(navigation.tools.some((t: any) => t.id === 'debug'));
    const first = await fetch(base + '/api/debug/presets').then(r => r.json());
    await assert.rejects(fs.stat(path.join(root, 'config')), /ENOENT/, 'opening the page writes nothing');
    const document = structuredClone(first.document);
    document.presets.find((p: { id: string }) => p.id === 'performance').cards = ['core.session', 'core.frame'];
    const put = await fetch(base + '/api/debug/presets', { method: 'PUT', headers: { Origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ revision: first.revision, document }) });
    assert.equal(put.status, 200);
    const again = await fetch(base + '/api/debug/presets').then(r => r.json());
    assert.deepEqual(again.document.presets[0].cards, ['core.session', 'core.frame']);
    assert.ok(await fs.stat(path.join(root, 'config', 'plugins', 'debug', 'presets.json')));
    const stale = await fetch(base + '/api/debug/presets', { method: 'PUT', headers: { Origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ revision: first.revision, document }) }); assert.equal(stale.status, 409);
    const reset = await fetch(base + '/api/debug/presets/reset', { method: 'POST', headers: { Origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ revision: again.revision }) }).then(r => r.json());
    assert.deepEqual(reset.document.presets[0].cards, ['core.frame', 'core.renderer', 'core.session', 'core.machine']);
  });
});
test('with the Debug plugin disabled or absent there is no page module, menu entry or preset API', async () => {
  await panel(true, async base => {
    const status = await fetch(base + '/api/debug').then(r => r.json()); assert.equal(status.available, false); assert.match(status.reason, /disabled/);
    const navigation = await fetch(base + '/api/navigation').then(r => r.json()); assert.equal(navigation.tools.some((t: any) => t.id === 'debug'), false);
    for (const route of ['/api/debug/presets', '/api/debug/topics', '/debug/tools/cards.mjs']) assert.equal((await fetch(base + route)).status, 404);
    assert.equal((await fetch(base + '/charts/index.js')).status, 200, 'charts do not depend on the Debug module');
  });
  const empty = await scratch('debug-absent');
  try {
    const tools = new DebugTools(empty, empty), status = await tools.status();
    assert.equal(status.available, false); assert.match(String(status.reason), /not installed/); await tools.close();
  } finally { await fs.rm(empty, { recursive: true, force: true }); }
});
