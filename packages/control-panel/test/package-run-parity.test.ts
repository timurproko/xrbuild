// Build and Export package what RUN shows: one admitted copy of the app's Run settings, taken when the action is accepted.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { readProject } from '../src/projects.ts';
import { portableHostConfig } from '../src/package-content.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { barrier } from './run-operation.fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { admittedSelection, admitDelivery, deliveryInputs } from '../src/features/packaging/service.ts';
import type { PackagingDeliveryPort } from '../src/features/packaging/contracts.ts';

type Recorded = { config: any; plugins: string[]; selection: any; m: any };
const provider = (name: string, role: string) => ({ name, role, builtin: false, path: null, description: '', version: '1' });

/** A real panel whose deliveries stop at the missing host; what each one resolved to package is recorded. */
async function fixture(t: TestContext, manifest: object) {
  const workspace = await temporaryDirectory(t, { prefix: 'run-parity' }), dir = path.join(workspace, 'projects/unsorted/sample'), file = path.join(dir, 'app.json');
  await fs.mkdir(path.join(dir, 'dist'), { recursive: true }); await fs.writeFile(path.join(dir, 'dist/index.html'), '<title>sample</title>');
  const app = (value: object) => fs.writeFile(file, JSON.stringify({ name: 'sample', kind: 'app', entry: 'dist', target: 'host', ...value }));
  await app(manifest);
  const server = createServer({ repo: REPO, workspace, port: await freePort() }), panel = server.panel as any;
  const providers = [provider('stereo-panel', 'display'), provider('station', 'platform')];
  panel.nativeProviders = async () => ({ providers, error: null, rejected: [] });
  // No workspace dependencies to prepare here: each entry point goes straight to resolving what it packages.
  panel.preparationNeeded = async () => false;
  await panel.remoteUpdates.pause();
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve)); onTeardown(t, () => server.close());
  const captures: any[] = [], runtimeCalls: Array<{ manifest: any; selection: any }> = [];
  const capture = panel.runSettings.capture.bind(panel.runSettings);
  panel.runSettings.capture = async (...args: any[]) => {
    const settings = await capture(...args);
    captures.push(structuredClone(settings));
    return settings;
  };
  const runtimeConfig = panel.runtimeConfig.bind(panel);
  panel.runtimeConfig = async (manifest: any, selection: any) => {
    runtimeCalls.push(structuredClone({ manifest, selection }));
    return runtimeConfig(manifest, selection);
  };
  const delivery = (): PackagingDeliveryPort => ({
    runSettings: panel.runSettings,
    registry: panel.packagers,
    admittedSelection,
    manifestOf: project => project.manifest!,
    appControllerMapping: manifest => panel.appControllerMapping(manifest),
    requirePlatform: async () => {},
    runtimeConfig: (manifest, selection) => runtimeConfig(manifest, selection),
  });
  const recorded: Recorded[] = [], client = runSettingsClient(server.url);
  const settled = async () => { for (const job of panel.jobs.active()) await panel.jobs.wait(job); };
  const recordCaptured = async (action: 'package' | 'export-source') => {
    const project = (await readProject(dir, 'sample', 'unsorted'))!, operation = action === 'package' ? 'build' : 'export';
    const settings = captures.at(-1);
    assert.ok(settings, `${action} captured its admitted Run settings`);
    const port = delivery(), admission = await admitDelivery(port, project, operation, { settings }), result = await deliveryInputs(port, project.manifest!, admission);
    const actual = runtimeCalls.at(-1);
    assert.ok(actual, `${action} resolved its run configuration through the real route`);
    assert.deepEqual(actual.manifest, result.m, `${action} used the admitted app manifest`);
    assert.deepEqual(actual.selection, result.selection, `${action} used the admitted Run selection`);
    recorded.push(structuredClone({ config: result.config, plugins: result.plugins, selection: result.selection, m: result.m }));
    return recorded.at(-1)!;
  };
  const through = async (action: 'package' | 'export-source') => {
    recorded.length = 0; captures.length = 0; runtimeCalls.length = 0;
    await client.act('sample', action); await settled();
    return recordCaptured(action);
  };
  return { workspace, dir, file, app, server, panel, providers, recorded, client, settled, through, recordCaptured, captures, runtimeCalls, delivery };
}
const packaged = (r: Recorded) => portableHostConfig({ plugins: r.plugins, selection: r.selection, config: r.config } as any) as any;

test('Build and Export package the same run configuration from a Run preset and from Custom values', async t => {
  const f = await fixture(t, {});
  const cases = [
    { name: 'stereo-panel', named: true, app: { display: 'desktop', inputs: ['mouse', 'keyboard'], cursor: 'ring-dot', cursorScale: 2.5 }, values: { general: { display: 'provider:stereo-panel', inputs: ['mouse', 'keyboard'], perspective: true } },
      expected: { display: 'stereo-panel', cursor: 'ring-dot', cursorScale: 2.5, view: undefined, cameraProjection: undefined, displayFallback: 'desktop' }, desktop: undefined },
    { name: 'desktop, fullscreen and 2D', named: true, app: { display: 'stereo-panel', inputs: ['mouse', 'keyboard'], plugins: { desktop: { monitor: 1 } } }, values: { general: { display: 'desktop', inputs: ['mouse'], fullscreen: true, perspective: false }, mouse: { cursor: 'ring' } },
      expected: { display: 'desktop', cursor: 'ring', cursorScale: undefined, view: undefined, cameraProjection: 'orthographic', displayFallback: undefined, inputs: ['mouse'] }, desktop: { fullscreen: true } },
    { name: 'desktop, windowed', named: false, app: { inputs: ['mouse', 'keyboard'], plugins: { desktop: { fullscreen: true } } }, values: { general: { fullscreen: false, monitor: 'primary' } },
      expected: { display: 'desktop', view: undefined, cameraProjection: undefined, displayFallback: undefined, inputs: ['mouse', 'keyboard'] }, desktop: { fullscreen: false } },
    { name: 'the app\'s own values', named: false, app: { inputs: ['mouse'], plugins: { desktop: { fullscreen: true } } }, values: {}, expected: { display: 'desktop', inputs: ['mouse'] }, desktop: { fullscreen: true } },
    { name: 'stereo-panel 2D', named: false, app: { inputs: ['mouse'] }, values: { general: { display: 'provider:stereo-panel', perspective: false } },
      expected: { display: 'stereo-panel', view: '2d', cameraProjection: 'orthographic', displayFallback: 'desktop' }, desktop: undefined },
  ];
  for (const c of cases) {
    await f.app(c.app); const bytes = await fs.readFile(f.file);
    if (c.named) await f.client.addPreset('sample', 'desktop', c.name, c.values);
    await f.client.choose('sample', c.values);
    assert.equal((await f.client.view('sample')).choice.kind, c.named ? 'preset' : 'custom', c.name);
    const built = await f.through('package'), exported = await f.through('export-source'), host = packaged(built);
    assert.deepEqual(packaged(exported), host, `${c.name}: Export packages what Build packages`);
    assert.deepEqual(exported.plugins, built.plugins, c.name); assert.deepEqual(built.plugins, c.expected.display === 'desktop' ? [] : [c.expected.display]);
    for (const [key, value] of Object.entries(c.expected)) assert.deepEqual(host[key], value, `${c.name}: ${key}`);
    // Only the selected display's section ships, without a screen of this machine.
    assert.deepEqual(host.plugins.desktop, c.desktop, `${c.name}: desktop section`);
    assert.deepEqual(await fs.readFile(f.file), bytes, `${c.name}: the app is not rewritten`);
  }
});

test('a Station build or export packages Desktop\'s values, whichever platform Run is on', async t => {
  const f = await fixture(t, { target: 'webxr', platform: '', inputs: ['mouse'] });
  // Station packages Desktop's saved values, whichever platform Run is on.
  await f.client.platform('sample', 'desktop');
  await f.client.choose('sample', { general: { inputs: ['keyboard'], fullscreen: true, perspective: false, monitor: 'primary' }, mouse: { cursor: 'ring' }, render: { quality: 'low' } });
  await f.client.platform('sample', 'browser');
  for (const action of ['package', 'export-source'] as const) {
    const r = await f.through(action), host = packaged(r);
    assert.deepEqual([host.platform, host.display, host.cursor, host.cameraProjection, host.plugins.desktop.fullscreen], ['station', 'desktop', 'ring', 'orthographic', true], action);
    assert.deepEqual(host.inputs, ['keyboard'], action); assert.equal(r.m.rendering.quality, 'low');
  }
  assert.equal((await f.client.view('sample')).platform, 'browser', 'building does not choose a platform');
  assert.equal(JSON.parse(await fs.readFile(f.file, 'utf8')).target, 'webxr');
});

// Intent (XR2-1016): the Domain a package freezes is the one Desktop's Run values admit, for Desktop and Station alike.
test('Build packages the Domain of the Desktop values it admitted over the app\'s own', async t => {
  const f = await fixture(t, { domain: 'Old Company', inputs: ['mouse'] });
  const domainOf = async (values: object) => { await f.client.choose('sample', values); return (await f.through('package')).m.domain; };
  assert.equal(await domainOf({ general: { inputs: ['mouse'] } }), 'Old Company', 'values without a Domain keep the app\'s own');
  assert.equal(await domainOf({ main: { domain: 'Example Company' } }), 'Example Company');
  assert.equal(await domainOf({ main: { domain: '' } }), undefined, 'an empty Domain is no Domain');
  assert.equal(JSON.parse(await fs.readFile(f.file, 'utf8')).domain, 'Old Company', 'the app\'s own Domain is not rewritten');
});

for (const wait of ['host rebuild', 'preparation'] as const) test(`a Build waiting for a ${wait} packages the settings it was accepted with`, async t => {
  const f = await fixture(t, { inputs: ['mouse'] }), gate = barrier(), { client, panel } = f; t.after(() => gate.open());
  const values = { general: { fullscreen: false, perspective: true, inputs: ['mouse'] } }, preset = await client.addPreset('sample', 'desktop', 'Desktop work', values);
  await client.choose('sample', values);
  let rebuild: any;
  if (wait === 'host rebuild') rebuild = panel.jobs.start('host-rebuild', null, 'fixture rebuild', () => gate.opened);
  else { panel.preparationNeeded = async () => true; panel.prepareFor = () => gate.opened; }
  f.recorded.length = 0; f.captures.length = 0; f.runtimeCalls.length = 0;
  const reply = await client.act('sample', 'package');
  assert.equal(reply.status, 202, JSON.stringify(reply.json)); assert.deepEqual(f.recorded, []);
  // Everything it was made from changes while it waits.
  const { libraryRevision } = await client.view('sample');
  assert.equal((await client.request('PUT', '/api/portable-presets', { platform: 'desktop', revision: libraryRevision, edit: { action: 'delete', id: preset } })).status, 200);
  await client.choose('sample', { general: { fullscreen: true, perspective: false, inputs: ['keyboard'] }, mouse: { cursor: 'ring' } });
  await client.platform('sample', 'browser');
  gate.open(); if (rebuild) await panel.jobs.wait(rebuild);
  const job = await panel.jobs.wait(panel.jobs.get(reply.json.id)), made = await f.recordCaptured('package'), host = packaged(made);
  assert.equal(f.recorded.length, 1); assert.equal(made.selection.platform, '');
  assert.deepEqual([host.plugins.desktop.fullscreen, host.cameraProjection, host.inputs, host.cursor], [false, undefined, ['mouse'], undefined]);
  assert.equal(job.state, 'failed', 'this workspace has no host to package');
});

test('a Build or Export of other settings than the panel has is refused before anything starts, also after a confirmation', async t => {
  const f = await fixture(t, { inputs: ['mouse'] }), { client, panel } = f, { receipt } = await client.buildView('sample');
  for (const action of ['package', 'export-source']) {
    for (const body of [{}, { run: { display: 'desktop' } }, { receipt, runPreset: 'r-00000000-0000-4000-8000-000000000001' }, { receipt, run: {} }, { receipt, debugPreset: 'cameras' }]) assert.equal((await client.request('POST', `/api/projects/sample/${action}`, body)).status, 400, JSON.stringify(body));
  }
  await client.choose('sample', { general: { fullscreen: true } });
  for (const [action, body] of [['package', {}], ['package', { confirm: ['replace-version'] }], ['export-source', {}]] as const) {
    const stale = await client.request('POST', `/api/projects/sample/${action}`, { receipt, ...body });
    assert.deepEqual([stale.status, stale.json.details?.stale], [409, 'run-settings']);
  }
  assert.deepEqual(f.recorded, []); assert.equal(panel.jobs.list().length, 0);
});

test('a chosen display that is gone stops Build and Export, also one that goes away while the Build waits', async t => {
  const f = await fixture(t, { inputs: ['mouse'] }), { client, panel } = f, gate = barrier(); t.after(() => gate.open());
  await client.choose('sample', { general: { display: 'provider:stereo-panel' } });
  panel.preparationNeeded = async () => true; panel.prepareFor = () => gate.opened;
  const reply = await client.act('sample', 'package'); assert.equal(reply.status, 202);
  f.providers.length = 0; gate.open();
  const job = await panel.jobs.wait(panel.jobs.get(reply.json.id));
  assert.equal(job.state, 'failed'); assert.match(job.error, /stereo-panel/);
  for (const action of ['package', 'export-source']) { const refused = await client.act('sample', action); assert.equal(refused.status, 409, action); assert.match(refused.json.error, /stereo-panel/); }
});

// What a Headset build packages carries no host configuration, so no cursor or cursor scale; a host build carries both.
test('a Headset build packages no host configuration, and the discovered owner publishes the declaration its settings use', async t => {
  const f = await fixture(t, { target: 'webxr', platform: 'headset', cursor: 'arrow', cursorScale: 3 }); await f.panel.loadPackagers();
  const plugins = (await f.client.request('GET', '/api/plugins')).json;
  assert.deepEqual(plugins.platformRuns.headset, JSON.parse(JSON.stringify(HEADSET_DECLARATION)), 'the bundled packager publishes exactly the fixture declaration');
  await f.client.choose('sample', { general: { inputs: ['controller'], controllerModels: 'simple' } });
  const own = (await readProject(f.dir, 'sample', 'unsorted'))!, port = f.delivery(), admission = await admitDelivery(port, own, 'build', {}), made = await deliveryInputs(port, own.manifest!, admission);
  assert.equal(made.config, undefined); assert.deepEqual(made.plugins, []);
  assert.deepEqual(made.selection.headsetInputs, { hands: false, controllers: true, handRay: false, controllerModels: 'simple', mode: 'mr', pointer: { rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' } }); assert.equal(made.selection.handPolicy, 'off');
});

test('a live FXAA override of a running app never reaches Build: it packages the saved MSAA of its accepted settings', async t => {
  const f = await fixture(t, { inputs: ['mouse'] });
  await f.client.choose('sample', { render: { antialias: 'msaa-2' } });
  // The running app shows FXAA, a temporary choice of its run, kept by the panel apart from the saved settings.
  const run = { ...f.panel.runner.state(), projectId: 'sample', phase: 'running', startedMs: Date.now() };
  f.panel.runner.s = run; onTeardown(t, () => { f.panel.runner.s = { ...run, phase: 'idle', projectId: null, startedMs: null }; });
  f.panel.setRuntimeSettings('sample', { rendering: { antialias: 'fxaa' } });
  assert.equal(f.panel.runtimeSettings('sample').rendering.antialias, 'fxaa');
  const saved = await f.client.view('sample');
  const built = await f.through('package');
  assert.equal(built.m.rendering?.antialias, 'msaa-2', `Build stages the saved MSAA: ${JSON.stringify(built.m.rendering)}`);
  assert.doesNotMatch(JSON.stringify({ m: built.m, config: built.config }), /fxaa/, 'and nothing of the live FXAA');
  // Export waits for Stop; the next one packages the same saved settings.
  assert.match((await f.client.act('sample', 'export-source')).json.error, /running: stop it first/);
  f.panel.runner.s = { ...run, phase: 'idle', projectId: null, startedMs: null };
  const exported = await f.through('export-source');
  assert.deepEqual([packaged(exported), exported.m.rendering], [packaged(built), built.m.rendering], 'Export after Stop packages the same');
  assert.deepEqual((await f.client.view('sample')).values, saved.values, 'the saved settings are unchanged');
});
