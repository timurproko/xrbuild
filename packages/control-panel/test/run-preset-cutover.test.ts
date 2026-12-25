// The old Run presets are gone: nothing reads, imports or falls back to them, and the one old file is removed only when that is safe.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { mutateHandPresets, readHandPresetsState } from '../src/hands-presets-state.ts';
import { retireOldRunPresets } from '../src/portable-run-store.ts';
import { createServer } from '../src/server.ts';
import { discardRetiredRunChoices } from '../ui/shared/models/run-settings-state.js';
import { runSettingsClient, storeDebugLayouts } from './run-settings.client.ts';

const OLD = '{"version":1,"presets":[{"id":"desk","name":"Old desk","platform":"desktop","inputs":["hand"]'; // cut short: not JSON

async function workspaceWithOldData(t: TestContext) {
  const workspace = await temporaryDirectory(t, { prefix: 'cutover' }), at = (name: string) => path.join(workspace, name);
  const put = async (name: string, text: string) => { await fs.mkdir(path.dirname(at(name)), { recursive: true }); await fs.writeFile(at(name), text); };
  await put('config/run/presets.json', OLD);
  // What an app chose under the old presets: its preset, Debug layout and Hands choice, and the Headset Build slot's own record.
  await put('projects/unsorted/sample/app.json', JSON.stringify({ name: 'sample', kind: 'app', entry: 'dist', inputs: ['mouse'], runPreset: 'desk', debugPreset: 'cameras', handPreset: 'custom',
    platformSettings: { 'webxr:headset': { display: 'desktop', inputs: ['keyboard'] } } }));
  await put('projects/unsorted/sample/dist/index.html', '<title>sample</title>');
  await put('config/other.json', 'unrelated');
  await storeDebugLayouts(workspace);
  await mutateHandPresets(REPO, workspace, 'add', undefined, { name: 'Kept', revision: (await readHandPresetsState(REPO, workspace)).revision });
  return { workspace, at, put };
}
async function started(t: TestContext, workspace: string) {
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  let closed = false; const close = async () => { if (!closed) { closed = true; await server.close(); } };
  t.after(close);
  return { server, client: runSettingsClient(server.url), close };
}
const snapshot = async (root: string, skip: (name: string) => boolean) => {
  const files = (await fs.readdir(root, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile()).map(entry => path.relative(root, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/')).filter(name => !skip(name)).sort();
  return Object.fromEntries(await Promise.all(files.map(async name => [name, (await fs.readFile(path.join(root, name))).toString('base64')])));
};

test('the old Run preset file is removed unread at start; nothing is imported or used, and all else stays as it was', async t => {
  const f = await workspaceWithOldData(t);
  // Everything but the old file, and what a running panel keeps for itself.
  const own = (name: string) => name === 'config/run/presets.json' || /^(\.xrb|build|builds|logs|cache)\//.test(name) || /^config\/(projects|run)\//.test(name);
  // A preset saved in the new library before; the old file comes back as an older version would leave it.
  const first = await started(t, f.workspace), id = await first.client.addPreset('sample', 'desktop', 'New', { render: { quality: 'low' } }); await first.close();
  await f.put('config/run/presets.json', OLD);
  const library = (await fs.readdir(f.at('config/run'))).filter(name => name !== 'presets.json'), stored = await Promise.all(library.map(name => fs.readFile(f.at(`config/run/${name}`))));
  assert.ok(library.length);
  const before = await snapshot(f.workspace, own);
  const { client, close } = await started(t, f.workspace);
  const view = await client.view('sample');
  assert.equal(view.platform, 'desktop', 'the old Headset Build slot chooses nothing');
  assert.deepEqual([view.values, view.presets.map((preset: any) => preset.id)], [{}, [id]], 'nothing of the old presets or choices is imported; the new library stays');
  // Headset lists the shipped controller presets, which come with the panel and are not read from the old file.
  for (const platform of ['browser', 'headset']) { await client.platform('sample', platform); assert.deepEqual([(await client.view('sample')).values, (await client.presets('sample')).filter((preset: any) => !preset.builtIn)], [{}, []], platform); }
  await client.platform('sample', 'desktop');
  // The old routes and request fields are not answered as before.
  for (const [method, route] of [['GET', '/api/run/presets'], ['PUT', '/api/run/presets'], ['POST', '/api/run/presets']]) assert.equal((await client.request(method, route, method === 'GET' ? undefined : { presets: [] })).status, 404, `${method} ${route}`);
  const { receipt } = await client.view('sample');
  for (const body of [{ runPreset: 'desk' }, { receipt, runPreset: 'desk' }, { receipt, debugPreset: 'cameras' }, { receipt, handPreset: 'custom' }]) assert.equal((await client.request('POST', '/api/projects/sample/package', body)).status, 400, JSON.stringify(body));
  await close();
  await assert.rejects(fs.access(f.at('config/run/presets.json')), { code: 'ENOENT' });
  assert.deepEqual(await snapshot(f.workspace, own), before, 'Hands, Debug, the app and unrelated files are untouched');
  assert.deepEqual(await Promise.all(library.map(name => fs.readFile(f.at(`config/run/${name}`)))), stored, 'the new library is not rewritten');
});

test('an old file that is linked, locked, replaced by a folder or in use is left as it is, and says why', async t => {
  const f = await workspaceWithOldData(t), file = f.at('config/run/presets.json');
  await fs.link(file, f.at('config/run/elsewhere.json'));
  const linked = await retireOldRunPresets(REPO, f.workspace);
  assert.equal(linked.result, 'kept'); assert.equal(await fs.readFile(file, 'utf8'), OLD); assert.equal(await fs.readFile(f.at('config/run/elsewhere.json'), 'utf8'), OLD);
  await fs.rm(f.at('config/run/elsewhere.json'));
  await f.put('config/run/presets.json.lock', 'another writer');
  const locked = await retireOldRunPresets(REPO, f.workspace);
  assert.equal(locked.result, 'kept'); assert.equal(await fs.readFile(file, 'utf8'), OLD); assert.equal(await fs.readFile(f.at('config/run/presets.json.lock'), 'utf8'), 'another writer');
  await fs.rm(f.at('config/run/presets.json.lock'));
  if (process.platform === 'win32') {
    const held = await fs.open(file, 'r+');
    try { const busy = await retireOldRunPresets(REPO, f.workspace); assert.ok(['kept', 'retired'].includes(busy.result)); if (busy.result === 'kept') assert.equal(await fs.readFile(file, 'utf8'), OLD); }
    finally { await held.close(); }
  }
  await fs.rm(file, { force: true }); await fs.mkdir(path.join(file, 'inside'), { recursive: true });
  const folder = await retireOldRunPresets(REPO, f.workspace);
  assert.equal(folder.result, 'kept'); assert.ok((await fs.stat(path.join(file, 'inside'))).isDirectory());
  await fs.rm(file, { recursive: true });
  assert.deepEqual(await retireOldRunPresets(REPO, f.workspace), { result: 'absent' });
  await f.put('config/run/presets.json', OLD);
  assert.deepEqual(await retireOldRunPresets(REPO, f.workspace), { result: 'retired' });
  assert.equal(await fs.readFile(f.at('config/other.json'), 'utf8'), 'unrelated');
});

test('a page removes only the old preset choices it kept in the browser', () => {
  const kept = { 'panel.selected': 'sample', 'panel.devServer.sample': 'true', 'panel.runPresets': 'x', 'other.runPreset.sample': 'y', 'panel.debugPresetMenu': 'z' };
  const items = new Map<string, string>(Object.entries({ ...kept, 'panel.runPreset.sample': 'desk', 'panel.debugPreset.sample': 'cameras', 'panel.debugLastPreset.sample': 'cameras' }));
  const storage = { get length() { return items.size; }, key: (index: number) => [...items.keys()][index] ?? null, removeItem: (key: string) => { items.delete(key); } };
  discardRetiredRunChoices(storage);
  assert.deepEqual(Object.fromEntries(items), kept);
  discardRetiredRunChoices({ get length(): number { throw new Error('blocked'); }, key: () => null, removeItem: () => assert.fail('nothing is removed') });
});
