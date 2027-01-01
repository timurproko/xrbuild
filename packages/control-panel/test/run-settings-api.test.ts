import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { saveRunLocalSettings } from '../src/run-local-settings.ts';

const key = (letter: string) => letter.repeat(64), screen = (index: number, targetKey: string | null) => ({ index, device: `\\\\.\\DISPLAY${index + 1}`, name: `Screen ${index + 1}`, primary: index === 0, width: 100, height: 100, targetKey });
async function fixture(t: TestContext) {
  const f = await componentSettingsFixture(t, { launcher: { inputs: ['mouse', 'keyboard'] } }), panel = f.server.panel, sent: Array<[string, any]> = [], hub = (panel as any).hub, send = hub.send.bind(hub);
  hub.send = (event: string, data: unknown) => { if (event === 'run-settings-changed') sent.push([event, data]); return send(event, data); };
  const world = { monitors: [screen(0, key('a')), screen(1, key('b'))] as any[] }; panel.monitors = async () => world.monitors;
  const base = '/api/projects/launcher/', ok = async (method: string, route: string, body?: unknown) => { const r = await f.request(method, route.startsWith('/') ? route : base + route, body); assert.equal(r.status, 200, JSON.stringify(r.json)); return r.json; };
  const refused = async (status: number, method: string, route: string, body?: unknown) => { const r = await f.request(method, route.startsWith('/') ? route : base + route, body); assert.equal(r.status, status, JSON.stringify(r.json)); return r.json; };
  /** The Debug overlay switch as earlier versions kept it on this computer (run-local.json), before it was a Run value. */
  const legacyOverlay = async (enabled: boolean) => saveRunLocalSettings(f.workspace, (await (panel.runSettings as any).app('launcher')).scope, enabled, (await ok('GET', 'portable-run')).localRevision);
  return { ...f, panel, sent, world, ok, refused, legacyOverlay };
}

test('the Run platform is one server value for every client, saved only over the revision it was shown with', async t => {
  const f = await fixture(t), start = await f.ok('GET', 'active-run-slot');
  assert.equal(start.platform, 'desktop'); assert.equal((await f.ok('GET', 'portable-run')).slotRevision, start.revision); assert.deepEqual(f.sent, []);
  const manifest = JSON.stringify((await f.ok('GET', '')).manifest);
  const saved = await f.ok('PUT', 'active-run-slot', { platform: 'headset', revision: start.revision });
  assert.deepEqual(f.sent, [['run-settings-changed', { projectId: 'launcher' }]]);
  assert.deepEqual(await f.ok('GET', 'active-run-slot'), saved);
  await f.refused(409, 'PUT', 'active-run-slot', { platform: 'browser', revision: start.revision }); await f.refused(400, 'PUT', 'active-run-slot', { platform: 'host:', revision: saved.revision });
  await f.refused(400, 'PUT', 'active-run-slot', { platform: 'browser', revision: saved.revision, target: 'webxr' });
  assert.equal((await f.ok('GET', 'portable-run')).platform, 'headset'); assert.equal(JSON.stringify((await f.ok('GET', '')).manifest), manifest);
});
test('a preset is applied only by its id and both shown revisions, and edits never change it', async t => {
  const f = await fixture(t), view = await f.ok('GET', 'portable-run'), values = { general: { fullscreen: false, perspective: false } };
  const library = await f.ok('PUT', '/api/portable-presets', { platform: 'desktop', revision: view.libraryRevision, edit: { action: 'add', name: 'Flat', values } }), presetId = library.createdId;
  await f.refused(409, 'PUT', 'portable-run', { action: 'apply', platform: 'desktop', revision: view.workingRevision, presetId, libraryRevision: view.libraryRevision });
  await f.refused(400, 'PUT', 'portable-run', { action: 'apply', platform: 'desktop', revision: view.workingRevision, presetId, libraryRevision: library.revision, values: {} });
  await f.refused(404, 'PUT', 'portable-run', { action: 'apply', platform: 'browser', revision: view.workingRevision, presetId, libraryRevision: library.revision });
  const applied = await f.ok('PUT', 'portable-run', { action: 'apply', platform: 'desktop', revision: view.workingRevision, presetId, libraryRevision: library.revision });
  assert.deepEqual(applied.choice, { kind: 'preset', id: presetId, name: 'Flat' });
  await f.refused(409, 'PUT', 'portable-run', { action: 'apply', platform: 'desktop', revision: view.workingRevision, presetId, libraryRevision: library.revision });
  const edited = await f.ok('PUT', 'portable-run', { action: 'write', platform: 'desktop', revision: applied.workingRevision, values: { general: { fullscreen: true } } });
  assert.deepEqual(edited.choice, { kind: 'custom' }); assert.equal(edited.previousPresetId, presetId); assert.deepEqual(edited.presets[0].values, values);
  // Plugin values are stored only from the library; a request cannot bring its own.
  await f.refused(400, 'PUT', 'portable-run', { action: 'write', platform: 'desktop', revision: edited.workingRevision, values: { plugins: [{ owner: 'workspace:x', schema: 'x', schemaVersion: '1.0.0', values: { on: true } }] } });
  const cleared = await f.ok('PUT', 'portable-run', { action: 'clear', platform: 'desktop', revision: edited.workingRevision }); assert.deepEqual(cleared.values, {});
});
test('a picked screen becomes a slot of this machine; a stale, foreign or doubtful one changes nothing', async t => {
  const f = await fixture(t), list = (await f.ok('GET', '/api/monitors')).monitors;
  assert.deepEqual(list.map((item: any) => [item.index, item.name, item.slots]), [[0, 'Screen 1', []], [1, 'Screen 2', []]]); assert.equal(JSON.stringify(list).includes('DISPLAY') || JSON.stringify(list).includes(key('b')), false);
  let view = await f.ok('GET', 'portable-run'); const pick = (handle: unknown, revision = view.workingRevision) => ({ action: 'monitor', platform: 'desktop', revision, handle });
  for (const handle of ['monitor-foreign', 1, null, undefined]) await f.refused(409, 'PUT', 'portable-run', pick(handle));
  const first = view; view = await f.ok('PUT', 'portable-run', pick(list[1].handle));
  const slot = view.values.general.monitor; assert.match(slot, /^slot:m-/); assert.deepEqual(view.monitor, { slot, label: 'Screen 2' }); assert.deepEqual(view.problems, []); assert.equal(JSON.stringify(view).includes(key('b')), false);
  await f.refused(409, 'PUT', 'portable-run', pick(list[0].handle, first.workingRevision)); assert.equal((await f.ok('GET', 'portable-run')).values.general.monitor, slot);
  const admitted = await f.panel.runSettings.capture(await (f as any).panel.runSettings.app('launcher').then((x: any) => x.project), 'native-run'); assert.deepEqual(admitted.bindings.monitor, { kind: 'bound', targetKey: key('b') });
  // The same screen reuses its slot, also from another listing and for Browser.
  const again = (await f.ok('GET', '/api/monitors')).monitors; assert.deepEqual(again[1].slots, [slot]);
  assert.equal((await f.ok('PUT', 'portable-run', { ...pick(again[1].handle), platform: 'browser' })).platform, 'desktop');
  const stored = JSON.parse(await fs.readFile(path.join(f.workspace, 'config/run/local-monitors.json'), 'utf8')); 
  // The refused pick above remembered its screen, unused; each screen still has exactly one slot.
  assert.deepEqual(Object.values<any>(stored.machines)[0].map((item: any) => [item.targetKey, item.slotId === slot]), [[key('b'), true], [key('a'), false]]);
  view = await f.ok('GET', 'portable-run');
  f.world.monitors = [screen(0, key('a')), screen(1, key('c'))]; await f.refused(409, 'PUT', 'portable-run', pick(again[1].handle));
  view = await f.ok('GET', 'portable-run'); assert.equal(view.values.general.monitor, slot); assert.match(view.problems[0].message, /Screen 2 \(not available\)/);
  f.world.monitors = [screen(0, key('a')), { ...screen(1, key('b')), mirrored: true }]; assert.equal((await f.ok('GET', '/api/monitors')).monitors[1].handle, null);
  assert.equal((await f.ok('PUT', 'portable-run', pick('primary'))).values.general.monitor, 'primary');
});
test('the Debug overlay switch is a Run value, saved over the shown values only while the app is stopped', async t => {
  const f = await fixture(t), view = await f.ok('GET', 'portable-run'); assert.equal(view.debugOverlayEnabled, false);
  const on = await f.ok('PUT', 'portable-run/overlay', { enabled: true, revision: view.workingRevision }); assert.equal(on.debugOverlayEnabled, true); assert.notEqual(on.receipt.revision, view.receipt.revision);
  assert.deepEqual(on.values, { debug: { overlay: true } }, 'stored with the values a preset saves');
  await f.refused(409, 'PUT', 'portable-run/overlay', { enabled: false, revision: view.workingRevision });
  await f.refused(400, 'PUT', 'portable-run/overlay', { enabled: 'off', revision: on.workingRevision });
  const runner = f.panel.runner, busy = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(runner), 'busy')!, id = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(runner), 'projectId')!;
  Object.defineProperties(runner, { busy: { configurable: true, get: () => true }, projectId: { configurable: true, get: () => 'launcher' } });
  try { await f.refused(409, 'PUT', 'portable-run/overlay', { enabled: false, revision: on.workingRevision }); } finally { Object.defineProperties(runner, { busy: { ...busy, configurable: true }, projectId: { ...id, configurable: true } }); }
  assert.equal((await f.ok('GET', 'portable-run')).debugOverlayEnabled, true);
});
test('Reset after a replaced folder needs its confirmation and a stopped app, and never touches this folder\'s own documents', async t => {
  const f = await fixture(t), view = await f.ok('GET', 'portable-run');
  await f.ok('PUT', 'portable-run', { action: 'write', platform: 'desktop', revision: view.workingRevision, values: { general: { fullscreen: true } } });
  await f.legacyOverlay(true);
  const folder = path.join(f.workspace, 'config/projects'), snapshot = async () => {
    const names = (await fs.readdir(folder, { recursive: true })).filter(name => name.endsWith('.json')).sort();
    return Promise.all(names.map(async name => [name, await fs.readFile(path.join(folder, name), 'utf8')]));
  };
  const before = await snapshot(); assert.ok(before.length >= 2); f.sent.length = 0;
  for (const body of [{}, { confirm: true }, { confirm: 'yes' }, { confirm: 'replaced-app', force: true }]) await f.refused(400, 'POST', 'portable-run/reset', body);
  const runner = f.panel.runner, busy = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(runner), 'busy')!, id = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(runner), 'projectId')!;
  Object.defineProperties(runner, { busy: { configurable: true, get: () => true }, projectId: { configurable: true, get: () => 'launcher' } });
  try { assert.match((await f.refused(409, 'POST', 'portable-run/reset', { confirm: 'replaced-app' })).error, /running/); }
  finally { Object.defineProperties(runner, { busy: { ...busy, configurable: true }, projectId: { ...id, configurable: true } }); }
  // Every document belongs to this folder: there is nothing to reset, and nothing changes.
  assert.match((await f.refused(409, 'POST', 'portable-run/reset', { confirm: 'replaced-app' })).error, /nothing to reset/);
  assert.deepEqual(await snapshot(), before); assert.deepEqual(f.sent, []);
  const after = await f.ok('GET', 'portable-run'); assert.equal(after.values.general.fullscreen, true); assert.equal(after.debugOverlayEnabled, true);
});

for (const [description, damage] of [
  ['missing fingerprint and invalid overlay', { appFingerprint: undefined, debugOverlayEnabled: 'yes' }],
  ['valid foreign fingerprint and invalid overlay', { debugOverlayEnabled: 'yes' }],
  ['invalid fingerprint and valid overlay', { appFingerprint: 'unknown' }],
  ['valid foreign fingerprint and valid overlay', null],
] as const) {
  test(`Reset after replacing the app folder: ${description}`, async t => {
    const f = await fixture(t), view = await f.ok('GET', 'portable-run');
    await f.ok('PUT', 'portable-run', { action: 'write', platform: 'desktop', revision: view.workingRevision, values: { general: { fullscreen: true } } });
    await f.legacyOverlay(true);
    const folder = path.join(f.workspace, 'config/projects');
    const localName = (await fs.readdir(folder, { recursive: true })).find(name => path.basename(name) === 'run-local.json')!;
    const local = path.join(folder, localName), relative = `config/projects/${localName.split(path.sep).join('/')}`;
    if (damage) {
      const stored = JSON.parse(await fs.readFile(local, 'utf8'));
      await fs.writeFile(local, JSON.stringify({ ...stored, ...damage }));
    }
    const bytes = await fs.readFile(local);
    // Keep the old folder outside discovery so the replacement cannot reuse its identity.
    const former = path.join(f.workspace, 'former-launcher');
    await fs.rename(f.local, former);
    await fs.cp(former, f.local, { recursive: true });

    const replaced = await f.refused(409, 'GET', 'portable-run');
    assert.equal(replaced.details.reason, 'app-replaced');
    assert.match(replaced.details.document, /\/portable-run-working\.json$/);
    const result = await f.ok('POST', 'portable-run/reset', { confirm: 'replaced-app' });
    if (damage) {
      assert.deepEqual(result.reset, [replaced.details.document]);
      assert.equal(result.kept.length, 1);
      assert.equal(result.kept[0].document, relative);
      assert.match(result.kept[0].reason, /cannot be read/);
      assert.deepEqual(await fs.readFile(local), bytes);
    } else {
      assert.deepEqual(result.reset, [replaced.details.document, relative]);
      assert.deepEqual(result.kept, []);
      await assert.rejects(fs.stat(local), { code: 'ENOENT' });
      const fresh = await f.ok('GET', 'portable-run');
      assert.deepEqual(fresh.values, {});
      assert.equal(fresh.debugOverlayEnabled, false);
    }
  });
}
