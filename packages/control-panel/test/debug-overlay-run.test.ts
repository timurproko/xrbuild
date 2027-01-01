import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { once } from 'node:events';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort, HostRunner } from '../src/host-runner.ts';
import { composeDebugLayouts } from '../src/debug-layouts.ts';
import { runSettingsClient, storeDebugLayouts } from './run-settings.client.ts';
import { reportsReady } from './host-stand-in.ts';

/** The built-in Cameras preset: the cameras card, then a second one showing the IR stream. */
const CAMERAS_CARDS = ['core.cameras', { id: 'cameras.ir', topic: 'core.cameras', camera: { device: null, mode: 'ir' } }];

test('Run carries its Debug layouts through launch preparation into host config and the runner request', async t => {
  const root = await temporaryDirectory(t, { prefix: 'overlay-run' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  const write = async (file: string, data: string) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, data); };
  await write(path.join(core, 'native/host/build/Release/app-host.exe'), 'inert fixture');
  await fs.cp(path.join(REPO, 'embedded/plugins/debug'), path.join(core, 'embedded/plugins/debug'), { recursive: true });
  await write(path.join(workspace, 'projects/unsorted/example/xrb-project.json'), JSON.stringify({ name: 'Example', kind: 'app', entry: 'dist', inputs: [], scripts: { dev: 'dev' } }));
  await write(path.join(workspace, 'projects/unsorted/example/dist/index.html'), '<html><head></head><body>Example</body></html>');
  const port = await freePort(), app = createServer({ repo: core, workspace, port }), panel = app.panel as any;
  panel.preparationNeeded = async () => false; panel.ensureDevInstalled = async () => {};
  app.panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  let request: any, config: any;
  app.panel.runner.start = async r => { request = r; config = JSON.parse(await fs.readFile(r.hostArgs.find(a => a.startsWith('--config='))!.slice(9), 'utf8')); };
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  onTeardown(t, () => app.close());
  const base = `http://127.0.0.1:${port}`;
  await write(path.join(root, 'index.html'), '<html></html>');
  await write(path.join(root, 'fake-host.mjs'), reportsReady('setTimeout(() => process.exit(0), 100);'));
  const runner = new HostRunner(async () => [], async () => {});
  const exited = once(runner, 'exit');
  await runner.start({ projectId: 'example', debugLayoutIds: [], mode: 'built', hostExe: process.execPath, projectDir: root, entryDir: root, hostArgs: [path.join(root, 'fake-host.mjs')] });
  assert.deepEqual(runner.state().debugLayoutIds, []);
  await exited;
  const client = runSettingsClient(base); await storeDebugLayouts(workspace);
  await client.choose('example', { debug: { layoutIds: ['cameras'] } });
  for (const on of [true, false]) {
    await client.overlay('example', on);
    const result = await client.act('example', 'run', { mode: 'dev' });
    assert.equal(result.status, 200, JSON.stringify(result.json));
    assert.deepEqual(request.debugLayoutIds, on ? ['cameras'] : []); assert.deepEqual((await client.view('example')).values, { debug: { layoutIds: ['cameras'], overlay: on } }, 'Off keeps the selection');
    if (!on) {
      assert.equal(config.debug.available, false, 'managed Off retains only inactive shortcut registration');
      assert.equal(config.debug.shortcut, 'Ctrl+KeyD');
      assert.deepEqual(config.debug.preset.cards, [], 'Off never enables widget subscriptions');
      assert.equal(config.debug.module, base + '/debug/tools/cards.mjs');
      assert.equal(config.debug.charts, base + '/charts/index.js');
    }
    else { assert.deepEqual(config.debug.preset.cards, CAMERAS_CARDS); assert.equal(config.debug.shortcut, 'Ctrl+KeyD'); }
  }
  // Several layouts: one read, library order, every card on its own. Deleted and disabled ones never get a stand-in.
  const cards = (count: number, name: string) => Array.from({ length: count }, (_, index) => ({ id: `${name}${index}`, topic: 'core.frame' })), layout = (id: string, count: number) => ({ id, name: id, cards: cards(count, 'w') });
  await storeDebugLayouts(workspace, [layout('left', 32), layout('right', 32), layout('more', 33), layout('bare', 0)]); await client.overlay('example', true);
  const run = () => client.act('example', 'run', { mode: 'dev' }), saved = async () => (await client.view('example')).values.debug.layoutIds, start = async (ids: string[]) => { request = config = undefined; await client.choose('example', { debug: { ...(await client.view('example')).values.debug, layoutIds: ids } }); return run(); };
  assert.equal((await start(['right', 'left'])).status, 200); assert.deepEqual(request.debugLayoutIds, ['left', 'right']);
  assert.deepEqual(config.debug.preset.cards.map((card: any) => card.id), ['left', 'right'].flatMap(id => cards(32, 'w').map(card => `${id}.${card.id}`)), '64 cards, each its own widget');
  for (const [ids, count] of [[['left', 'more'], 65], [['left', 'more', 'right'], 97]] as const) {
    const refused = await start([...ids]); assert.equal(refused.status, 409); assert.match(refused.json.error, new RegExp(`contain ${count} cards \\(limit 64\\)`)); assert.deepEqual(refused.json.details, { reason: 'debug-card-limit', count, limit: 64 });
    assert.equal(request, undefined); assert.deepEqual(await saved(), [...ids].sort(), 'the choice is not changed to fit');
  }
  await client.overlay('example', false); assert.equal((await run()).status, 200, 'turned off, it starts'); assert.deepEqual(request.debugLayoutIds, []); assert.deepEqual(await saved(), ['left', 'more', 'right']);
  await client.overlay('example', true); assert.equal((await start(['more'])).status, 200, 'fewer layouts fit'); assert.equal(config.debug.preset.cards.length, 33);
  assert.equal((await start(['bare'])).status, 200); assert.deepEqual([request.debugLayoutIds, config.debug.preset.cards, config.debug.available], [['bare'], [], undefined], 'an empty layout is on and empty, not Off');
  assert.equal((await start([])).status, 200); assert.equal(config.debug.available, false);
  assert.equal((await client.view('example')).debugOverlayEnabled, false, 'an emptied set turns the overlay Off');
  // A deleted layout is skipped; with nothing left there is no overlay, and the reference stays as it was saved.
  const library = (await client.request('GET', '/api/debug/presets')).json; await client.choose('example', { debug: { layoutIds: ['bare', 'left'] } }); await client.overlay('example', true);
  assert.equal((await client.request('PUT', '/api/debug/presets', { revision: library.revision, document: { ...library.document, presets: library.document.presets.filter((p: any) => p.id !== 'bare') } })).status, 200);
  assert.equal((await run()).status, 200); assert.deepEqual(request.debugLayoutIds, ['left']); assert.deepEqual(await saved(), ['bare', 'left']);
  await start(['bare']); assert.equal(config.debug.available, false);
  // Without the plugin the overlay cannot be shown: the run says so until it is turned off.
  await client.choose('example', { debug: { layoutIds: ['left'] } }); await client.overlay('example', true); await write(path.join(workspace, 'xrb-plugins.json'), JSON.stringify({ disabled: ['debug'], settings: {} }));
  const missing = await run(); assert.equal(missing.status, 409); assert.match(missing.json.error, /Debug plugin is missing or disabled/);
  await client.overlay('example', false); request = config = undefined; assert.equal((await run()).status, 200); assert.equal(config.debug, undefined); assert.deepEqual(await saved(), ['left']);
});

// Source: the request to hide items of a widget's card per template; an app showing two layouts that both hold Machine,
// one hiding its history graph, keeps each card's own choice (layouts arrive with each card's `hide`).
test('several layouts keep the items each card leaves out', () => {
  const overlay = { position: 'top', size: 'small', opacity: .5 } as any;
  const hiding = { id: 'a', name: 'A', cards: [{ id: 'core.machine', topic: 'core.machine', hide: ['history'] }] }, showing = { id: 'b', name: 'B', cards: ['core.machine'] };
  assert.deepEqual(composeDebugLayouts([hiding, showing], overlay)!.cards, [{ id: 'a.core.machine', topic: 'core.machine', hide: ['history'] }, { id: 'b.core.machine', topic: 'core.machine' }]);
});

test('several layouts keep every card and its camera; one layout stays exactly as it is', () => {
  const overlay = { position: 'top', size: 'small', opacity: .5 } as any, frames = (count: number) => Array.from({ length: count }, (_, index) => ({ id: `w${index}`, topic: 'core.frame' }));
  const rgb = { device: 'one', mode: 'rgb' } as any, ir = { device: 'two', mode: 'ir' } as any, own = { device: null, mode: 'depth' } as any;
  const a = { id: 'a', name: 'A', cards: ['core.cameras', { id: 'own', topic: 'core.cameras', camera: own }], camera: rgb } as any, b = { id: 'b', name: 'B', cards: ['core.cameras', 'core.frame'], camera: ir } as any;
  assert.deepEqual(composeDebugLayouts([a, b], overlay), { overlay, cards: [{ id: 'a.core.cameras', topic: 'core.cameras', camera: rgb }, { id: 'a.own', topic: 'core.cameras', camera: own }, { id: 'b.core.cameras', topic: 'core.cameras', camera: ir }, { id: 'b.core.frame', topic: 'core.frame' }] });
  assert.deepEqual(composeDebugLayouts([a], overlay), { ...a, overlay }); assert.equal(composeDebugLayouts([], overlay), null);
  const long = 'x'.repeat(96), ids = composeDebugLayouts([{ id: 'a', name: 'A', cards: [{ id: long, topic: 'core.frame' }] }, { id: 'b', name: 'B', cards: [{ id: long, topic: 'core.frame' }] }] as any, overlay)!.cards.map((card: any) => card.id);
  assert.equal(new Set(ids).size, 2); for (const id of ids) assert.ok(id.length <= 96);
  const sized = (...counts: number[]) => counts.map((count, index) => ({ id: `l${index}`, name: 'L', cards: frames(count) })) as any;
  assert.equal(composeDebugLayouts(sized(32, 32), overlay)!.cards.length, 64);
  for (const [counts, count] of [[[32, 33], 65], [[33, 33], 66], [[65], 65]] as const) assert.throws(() => composeDebugLayouts(sized(...counts), overlay), (error: any) => error.status === 409 && error.details.count === count && error.details.limit === 64);
});
