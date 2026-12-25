import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { prepareEmbeddedProject } from '../src/embedded-project-state.ts';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';
import { archiveProject, unarchiveProject } from '../src/layout.ts';
import { checkPortableRunAppScope } from '../src/portable-run-store.ts';
import { moveProject } from '../src/projects.ts';
import { runPlatformOn } from '../ui/shared/models/portable-run-adapter.js';
import { readActiveRunSlot, readRunLocalSettings, runSlotSeed, saveActiveRunSlot, saveRunLocalSettings } from '../src/run-local-settings.ts';

const status = (code: number, message?: RegExp) => (error: any) => { assert.equal(error.status, code, error.stack); if (message) assert.match(error.message, message); return true; };
const STATION = { target: 'host' as const, platform: 'station' };
async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'rs' }), core = path.join(root, 'core'), workspace = path.join(root, 'ws'), projects = path.join(root, 'apps');
  for (const dir of [path.join(core, 'embedded'), workspace, projects]) await fs.mkdir(dir, { recursive: true });
  const app = async (relative: string, extra: object = {}, base = projects) => {
    const dir = path.join(base, 'projects', relative); await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'Demo', kind: 'app', ...extra })); return dir;
  };
  const entry = async (key = 'workspace:demo', home = projects) => { const catalog = await discoverProjectCatalog(core, workspace, home), selected = catalog.projects.find(item => item.key === key); assert.ok(selected, `${key} is in the catalog`); return { catalog, selected }; };
  const scope = async (key?: string, home = projects) => { const { catalog, selected } = await entry(key, home); return checkPortableRunAppScope(core, home, selected, catalog); };
  /** As a fresh client: the app's scope and seed are found again for every call. */
  const seed = async (key?: string, home?: string) => runSlotSeed((await entry(key, home)).selected.project.manifest);
  const read = async (key?: string, home?: string) => readActiveRunSlot(workspace, await scope(key, home), await seed(key, home));
  const save = async (platform: unknown, revision: unknown, key?: string, home?: string) => saveActiveRunSlot(workspace, await scope(key, home), platform, revision, await seed(key, home));
  const documents = async () => (await fs.readdir(path.join(workspace, 'config/projects'), { recursive: true }).catch(() => [] as string[])).filter(name => /\.(json|lock|tmp)$/.test(name)).map(name => path.join(workspace, 'config/projects', name));
  return { root, core, workspace, projects, app, entry, scope, read, save, documents };
}

test('the first Run platform comes from the app manifest through the shared slot table', () => {
  const platforms: Array<[object | null, string]> = [[null, 'desktop'], [{}, 'desktop'], [{ target: 'host' }, 'desktop'], [STATION, 'browser'], [{ target: 'webxr' }, 'browser'],
    [{ target: 'webxr', platform: 'headset' }, 'headset'], [{ target: 'host', platform: 'kiosk' }, 'desktop'], [{ target: 'webxr', platform: 'visor' }, 'browser']];
  for (const [manifest, platform] of platforms) assert.equal(runSlotSeed(manifest as any).platform, platform, JSON.stringify(manifest));
  assert.equal(runPlatformOn('host:station', 'build'), 'browser'); assert.equal(runPlatformOn('host:station', 'run'), null);
  assert.equal(runPlatformOn('webxr:', 'run'), 'browser'); assert.equal(runPlatformOn('host:kiosk', 'build'), null);
});
test('reading an unsaved slot writes nothing, and a changed default makes that view stale', async t => {
  const f = await fixture(t), dir = await f.app('First/demo', STATION);
  const first = await f.read();
  assert.equal(first.platform, 'browser'); assert.deepEqual(await fs.readdir(f.workspace), []); assert.deepEqual(await f.read(), first);
  await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'Demo', kind: 'app' }));
  const next = await f.read();
  assert.equal(next.platform, 'desktop'); assert.notEqual(next.revision, first.revision);
  await assert.rejects(f.save('headset', first.revision), status(409, /reload/)); assert.deepEqual(await f.documents(), []);
});
test('a saved slot wins over the manifest for every client, and only one of two stale writers commits', async t => {
  const f = await fixture(t), dir = await f.app('First/demo', STATION), manifest = path.join(dir, 'app.json'), bytes = await fs.readFile(manifest);
  const start = await f.read(), results = await Promise.allSettled([f.save('headset', start.revision), f.save('desktop', start.revision)]);
  assert.deepEqual(results.map(result => result.status).sort(), ['fulfilled', 'rejected']);
  for (const result of results) if (result.status === 'rejected') status(409)(result.reason);
  let slot = await f.read(); assert.ok(['headset', 'desktop'].includes(slot.platform));
  slot = await f.save('headset', slot.revision); assert.deepEqual(await f.read(), slot);
  await assert.rejects(f.save('desktop', start.revision), status(409, /reload/));
  // A later Build target change does not move a saved Run platform.
  await fs.writeFile(manifest, JSON.stringify({ name: 'Demo', kind: 'app', target: 'host' })); assert.deepEqual(await f.read(), slot);
  await fs.writeFile(manifest, bytes);
  const again = await f.save('headset', slot.revision); assert.notEqual(again.revision, slot.revision, 'every save is a new revision');
  for (const platform of ['station', 'host:', '', null, undefined, ['desktop']]) await assert.rejects(f.save(platform, again.revision), status(400));
  await assert.rejects(f.save('desktop', undefined), status(400, /revision/));
  assert.deepEqual(await f.read(), again); assert.deepEqual(await fs.readFile(manifest), bytes);
  assert.deepEqual((await f.documents()).map(file => path.basename(file)), ['active-run-slot.json']);
});
test('the slot follows moves, archive and restore, and other roots and origins keep their own', async t => {
  const f = await fixture(t), other = path.join(f.root, 'apps2');
  await f.app('First/demo'); await f.app('First/demo', {}, other); await f.app('core/demo', {}, path.join(f.core, 'embedded'));
  const saved = await f.save('headset', (await f.read()).revision), project = async (key?: string) => (await f.entry(key)).selected.project;
  const bundled = await f.save('browser', (await f.read('bundled:demo')).revision, 'bundled:demo');
  assert.equal((await f.read('workspace:demo', other)).platform, 'desktop', 'another projects folder has its own app');
  await moveProject(f.projects, await project(), 'Next'); assert.deepEqual(await f.read(), saved);
  await archiveProject(f.projects, await project()); assert.deepEqual(await f.read('workspace:archive/demo'), saved);
  await unarchiveProject(f.projects, await project('workspace:archive/demo')); assert.deepEqual(await f.read(), saved);
  await prepareEmbeddedProject(f.core, f.workspace, f.projects, await project('bundled:demo'));
  assert.notEqual((await project('bundled:demo')).dir, path.join(f.core, 'embedded/projects/core/demo')); assert.deepEqual(await f.read('bundled:demo'), bundled);
});
test('a reassigned or ambiguous folder name never exposes or replaces the first app\'s slot', async t => {
  const f = await fixture(t), first = await f.app('First/demo'), saved = await f.save('headset', (await f.read()).revision), [file] = await f.documents(), bytes = await fs.readFile(file);
  const old = await f.scope(), duplicate = path.join(f.projects, 'projects/Next/demo'), target = path.join(f.root, 'target');
  await fs.mkdir(target); await fs.mkdir(duplicate, { recursive: true }); await fs.symlink(target, path.join(duplicate, 'app.json'), 'junction');
  await assert.rejects(f.read(), status(409, /More than one/), 'a rejected junction candidate still claims the name');
  await fs.unlink(path.join(duplicate, 'app.json')); await fs.rm(duplicate, { recursive: true });
  assert.deepEqual(await f.read(), saved);
  await fs.rename(first, path.join(f.root, 'aside')); await f.app('First/demo');
  const hidden = (error: any) => status(409)(error) && !error.message.includes(saved.revision) && !/headset/i.test(error.message);
  await assert.rejects(f.read(), hidden); await assert.rejects(f.save('desktop', saved.revision), hidden);
  await assert.rejects(readActiveRunSlot(f.workspace, old, runSlotSeed(null)), status(409, /reload/));
  assert.deepEqual(await fs.readFile(file), bytes);
});
test('a corrupt or obstructed slot is refused and kept', async t => {
  const f = await fixture(t); await f.app('First/demo');
  const slot = await f.save('headset', (await f.read()).revision), [file] = await f.documents(), saved = await fs.readFile(file, 'utf8');
  for (const text of ['{', saved.replace('headset', 'station'), saved.replace('{', '{"extra":1,')]) {
    await fs.writeFile(file, text); await assert.rejects(f.read(), status(409, /active-run-slot\.json/)); await assert.rejects(f.save('desktop', slot.revision), status(409)); assert.equal(await fs.readFile(file, 'utf8'), text);
  }
  await fs.rm(file); await fs.mkdir(file); await assert.rejects(f.read(), status(409)); assert.ok(existsSync(file));
});
test('the Debug overlay switch is off until saved, and is separate from the slot', async t => {
  const f = await fixture(t); await f.app('First/demo');
  const slot = await f.save('desktop', (await f.read()).revision), start = await readRunLocalSettings(f.workspace, await f.scope());
  assert.equal(start.debugOverlayEnabled, false); assert.equal((await f.documents()).length, 1);
  const on = await saveRunLocalSettings(f.workspace, await f.scope(), true, start.revision);
  assert.deepEqual(await readRunLocalSettings(f.workspace, await f.scope()), on); assert.equal(on.debugOverlayEnabled, true);
  await assert.rejects(saveRunLocalSettings(f.workspace, await f.scope(), false, start.revision), status(409)); await assert.rejects(saveRunLocalSettings(f.workspace, await f.scope(), 'yes', on.revision), status(400));
  assert.deepEqual(await f.read(), slot);
});
