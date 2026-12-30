import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { readProject, type Manifest } from '../src/projects.ts';
import { writeBuildReceipt, receiptMatchesOutput } from '../src/publication.ts';
import type { PublicationIdentity } from '../src/publishers.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';
import { headsetInputs } from '@app/runtime/core';
import { runSettingsClient } from './run-settings.client.ts';
import { handProfile } from '@app/runtime/core';
import { readHandPresetsState, writeHandPresetsState } from '../src/hands-presets-state.ts';
import { meshChoice } from '../src/hand-mesh-state.ts';
import { admittedSelection, admitDelivery, deliveryInputs } from '../src/features/packaging/service.ts';
import type { PackagingDeliveryPort } from '../src/features/packaging/contracts.ts';

type Headset = { hands: boolean; controllers: boolean; handRay: boolean; controllerModels: string; mode?: 'vr' | 'mr' };
const values = ({ hands, controllers, handRay, controllerModels, mode }: Headset) => ({ general: { inputs: [...(hands ? ['hand'] : []), ...(controllers ? ['controller'] : [])], handRay, controllerModels, ...(mode ? { mode } : {}) } });
const mappingId = 'c-00000000-0000-4000-8000-000000000001';
const globals = (html: string) => {
  const context: Record<string, any> = {};
  for (const script of html.matchAll(/<!--app-(?:hand-policy|controller-mapping)--><script>([\s\S]*?)<\/script>/g)) vm.runInNewContext(script[1], context);
  return JSON.parse(JSON.stringify(context));
};

async function fixture(t: test.TestContext, versioned = false) {
  const workspace = await fs.realpath(await temporaryDirectory(t, { prefix: 'hp' })), dir = path.join(workspace, 'projects/Apps/sample');
  const write = async (file: string, value: unknown) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  const manifest: Manifest = { name: 'Sample', kind: 'app', entry: 'dist', display: 'desktop', inputs: ['mouse'],
    // Publish is on Desktop; the selected Headset slot's saved input projection differs.
    platformSettings: { 'webxr:headset': { display: 'desktop', inputs: ['keyboard'] } },
    headset: { hands: false, controllers: false, controllerModels: 'off' }, controllerMapping: mappingId,
    controllerActions: [{ id: 'fire', label: 'Fire', kind: 'button' }],
    plugins: { headset: { embed: 'false' } }, publication: { enabled: true, publisher: 'fixture', id: '11111111-1111-4111-8111-111111111111', slug: 'sample' } };
  await write(path.join(dir, 'app.json'), manifest);
  await write(path.join(dir, 'dist/index.html'), '<html><head><script type="module" src="main.js"></script></head><body>sample</body></html>');
  await write(path.join(dir, 'dist/main.js'), 'export const app = true;');
  const project = async () => (await readProject(dir, 'sample', 'Apps'))!;
  await writeBuildReceipt(workspace, 'sample', (await project()).manifestMtimeMs, path.join(dir, 'dist'));
  const mappings = path.join(workspace, 'config/controllers/mappings.json');
  await write(mappings, { version: 2, schemas: [{ id: mappingId, name: 'Custom', owner: 'sample', bindings: { left: { trigger: 'fire' }, right: { squeeze: 'grab' } } }] });
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const captures: Array<{ html: string; page: Record<string, any>; files: string[]; texts: Record<string, string>; app: string; identity: PublicationIdentity }> = [];
  const publish = async (options: { app: string; publication: PublicationIdentity; version?: string }) => {
    const html = await fs.readFile(path.join(options.app, 'index.html'), 'utf8');
    const texts: Record<string, string> = {}, files = await fs.readdir(options.app, { recursive: true });
    for (const file of files) if ((await fs.stat(path.join(options.app, file))).isFile()) texts[file] = await fs.readFile(path.join(options.app, file), 'latin1');
    captures.push({ html, page: globals(html), files, texts, app: options.app, identity: options.publication });
    return { url: 'https://example.test/apps/sample/', ...(versioned ? { releaseId: 'rel-1', version: options.version } : {}) };
  };
  const publisher: any = { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'published', selectedUrl: 'https://example.test/apps/sample/', deployedSlug: 'sample' }), publish, unpublish: async () => ({}),
    ...(versioned ? { releases: { catalog: async () => ({ revision: 'r1', releases: [{ releaseId: 'rel-0', version: '0.0.1', digest: 'a'.repeat(64), createdMs: 1 }], requestedReleaseId: 'rel-0', liveReleaseId: 'rel-0', legacyLive: false }),
      publish, activate: async () => ({}), delete: async () => ({}) } } : {}) };
  server.panel.publishers = { found: [{ dir: workspace, publisher }], problems: [] };
  server.panel.packagers = { found: [{ dir: workspace, run: HEADSET_DECLARATION, plugin: { key: 'bundled:platform-headset' },
    packager: { name: 'headset', label: 'Headset', target: 'webxr', identityFields: [], validate: () => [], build: async () => ({}) } } as any], problems: [] };
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  const client = runSettingsClient(server.url);
  const request = async (body: object) => {
    assert.equal(await receiptMatchesOutput(workspace, (await project()).id, path.join(dir, 'dist')), true, `receipt for ${(await project()).id}`);
    const { status, json } = await client.act('sample', 'publish', { ...(versioned ? { version: '0.1.0', expectedRevision: 'r1' } : {}), ...body });
    return { status, body: json };
  };
  const publishPage = async (body: object = {}) => {
    const response = await request(body);
    assert.equal(response.status, 202, JSON.stringify(response.body));
    const job = await server.panel.jobs.wait(server.panel.jobs.get(response.body.id)!);
    assert.equal(job.state, 'done', job.error);
    return { ...captures.at(-1)!, job };
  };
  const delivery: PackagingDeliveryPort = {
    runSettings: server.panel.runSettings,
    registry: server.panel.packagers,
    admittedSelection,
    manifestOf: project => project.manifest!,
    appControllerMapping: manifest => server.panel.appControllerMapping(manifest),
    requirePlatform: async () => {},
    runtimeConfig: async () => ({ input: 'none', inputs: [], display: 'desktop', platform: '', plugins: {} }),
  };
  const deliveryInputsFor = async (project: Awaited<ReturnType<typeof project>>) => deliveryInputs(delivery, project.manifest!, await admitDelivery(delivery, project, 'build', {}));
  return { workspace, dir, server, client, captures, write, project, request, publishPage, mappings, deliveryInputs: deliveryInputsFor };
}

for (const versioned of [false, true]) test(`the ${versioned ? 'versioned' : 'legacy'} publisher's page is the Headset one while the app runs on Headset, whatever platform Publish shows`, async t => {
  const f = await fixture(t, versioned);
  const original = await fs.readFile(path.join(f.dir, 'app.json'), 'utf8'), mappingBytes = await fs.readFile(f.mappings, 'utf8');
  // Chosen in one page; every publication below is another client that only reads what the panel has saved.
  await f.client.platform('sample', 'headset');
  const slot = (await f.client.view('sample')).slotRevision;
  for (const expected of [
    { hands: true, controllers: true, handRay: true, controllerModels: 'realistic' },
    { hands: false, controllers: true, handRay: true, controllerModels: 'simple', mode: 'vr' },
    { hands: true, controllers: true, handRay: false, controllerModels: 'off' },
    { hands: true, controllers: false, handRay: true, controllerModels: 'realistic' },
    { hands: false, controllers: false, handRay: false, controllerModels: 'off' },
  ]) {
    await f.client.choose('sample', values(expected));
    // A choice whose input is off has no effect, so it is not declared.
    const declared = { ...expected, handRay: expected.hands && expected.handRay, controllerModels: expected.controllers ? expected.controllerModels : 'realistic', mode: expected.mode ?? 'mr', pointer: { rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' } };
    const published = await f.publishPage();
    assert.equal(published.job.operation, versioned ? 'update' : 'publish');
    assert.deepEqual(published.identity, { id: '11111111-1111-4111-8111-111111111111', slug: 'sample' });
    assert.deepEqual(published.page.__APP_XR_INPUTS__, declared);
    assert.equal(published.page.__APP_HAND_POLICY__, expected.hands ? 'webxr' : 'off');
    assert.equal(headsetInputs(published.page.__APP_HAND_POLICY__, published.page.__APP_XR_INPUTS__).handRay, declared.handRay);
    assert.deepEqual(published.page.__APP_CONTROLLER_MAPPING__.bindings, { left: { trigger: 'fire' }, right: { squeeze: 'grab' } });
    assert.equal(published.page.__APP_CONTROLLER_SCHEMA__.id, mappingId);
    assert.match(published.page.__APP_CONTROLLER_SCHEMA__.revision, /^[a-f0-9]+$/);
    assert.ok(published.html.indexOf('__APP_XR_INPUTS__') < published.html.indexOf('type="module"'));
    if (versioned) assert.match(published.html, /0\.1\.0/);
    // Build packages its own platform's values: with Headset chosen as the build target, the same ones Publish staged.
    await f.write(path.join(f.dir, 'app.json'), { ...JSON.parse(original), target: 'webxr', platform: 'headset' });
    const own = await f.project(), build = await f.deliveryInputs(own);
    await f.write(path.join(f.dir, 'app.json'), original);
    assert.deepEqual(build.selection.headsetInputs, declared, 'Build stages the same values');
    assert.deepEqual(build.controllers.mapping.bindings, published.page.__APP_CONTROLLER_MAPPING__.bindings);
    const models = published.files.filter(file => file.startsWith('xr-controllers'));
    if (expected.controllers && expected.controllerModels === 'realistic') {
      assert.ok(models.some(file => file.endsWith('left.glb'))); assert.ok(models.some(file => file.endsWith('right.glb')));
      assert.ok(models.some(file => file.endsWith('manifest.json'))); assert.ok(models.some(file => file.endsWith('VENDORED-NOTICE.txt')));
      assert.ok(models.some(file => /licen[cs]e/i.test(file)));
    } else assert.deepEqual(models, []);
    // Nothing of this panel or workspace goes live.
    assert.doesNotMatch(published.html, /slot:|targetKey|managedMonitor|receipt|presetId/); assert.equal(published.html.includes(f.workspace), false);
  }
  assert.equal(await fs.readFile(path.join(f.dir, 'app.json'), 'utf8'), original, 'publication never writes platform or settings');
  assert.equal(await fs.readFile(f.mappings, 'utf8'), mappingBytes);
  const after = await f.client.view('sample'); assert.deepEqual([after.platform, after.slotRevision], ['headset', slot]);
});

test('a preset and Custom values publish alike; old request fields, stale settings and a missing owner start nothing', async t => {
  const f = await fixture(t), jobs = f.server.panel.jobs;
  await f.client.platform('sample', 'headset');
  const hands = { hands: true, controllers: false, handRay: true, controllerModels: 'realistic' };
  const id = await f.client.addPreset('sample', 'headset', 'Hands', values(hands));
  const before = await f.client.view('sample');
  await f.client.request('PUT', '/api/projects/sample/portable-run', { action: 'apply', platform: 'headset', revision: before.workingRevision, libraryRevision: before.libraryRevision, presetId: id });
  const named = await f.publishPage();
  assert.deepEqual(named.page.__APP_XR_INPUTS__, { ...hands, mode: 'mr', pointer: { rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' } }); assert.ok(named.job.lines.some((line: string) => line === 'Run settings: Headset, preset "Hands"'));
  await f.client.choose('sample', { general: { ...values(hands).general, handRay: false } });
  const custom = await f.publishPage();
  assert.equal(custom.page.__APP_XR_INPUTS__.handRay, false); assert.ok(custom.job.lines.some((line: string) => line === 'Run settings: Headset, Custom'));
  // A preset saved before Mode existed means MR: applying it takes an earlier VR choice away.
  await f.client.choose('sample', values({ ...hands, mode: 'vr' }));
  assert.equal((await f.publishPage()).page.__APP_XR_INPUTS__.mode, 'vr');
  const older = await f.client.view('sample');
  await f.client.request('PUT', '/api/projects/sample/portable-run', { action: 'apply', platform: 'headset', revision: older.workingRevision, libraryRevision: older.libraryRevision, presetId: id });
  assert.equal((await f.client.view('sample')).values.general?.mode, undefined);
  assert.equal((await f.publishPage()).page.__APP_XR_INPUTS__.mode, 'mr');
  const { receipt } = await f.client.view('sample'), count = jobs.list().length, post = (body: object) => f.client.request('POST', '/api/projects/sample/publish', body);
  for (const body of [{}, { runPreset: id }, { receipt, runPreset: id }, { receipt, run: { headset: hands } }, { receipt: { ...receipt, platform: 'other' } }]) assert.equal((await post(body)).status, 400, JSON.stringify(body));
  await f.client.choose('sample', values(hands));
  const stale = await post({ receipt }); assert.deepEqual([stale.status, stale.json.details?.stale], [409, 'run-settings']);
  f.server.panel.packagers = { found: [], problems: [] };
  const refused = await f.request({}); assert.equal(refused.status, 409); assert.match(refused.body.error, /not available/);
  assert.equal(jobs.list().length, count, 'refused requests start no job');
});

// Asked for: "headset gets hands tab with presets that other platforms get". Publish and Build carry the chosen preset's profile
// into the headset page, whatever tracker the preset names; with Hands off the page keeps the base profile.
test('Publish and Build carry the Hands preset chosen for the Headset into its page', async t => {
  const f = await fixture(t);
  const original = await fs.readFile(path.join(f.dir, 'app.json'), 'utf8');
  const library = await readHandPresetsState(REPO, f.workspace);
  await writeHandPresetsState(REPO, f.workspace, library.revision, next => {
    next.presets.push({ id: 'p-big', name: 'Big hands', provider: { owner: 'workspace:trackers', id: 'camera' }, profile: handProfile({ sizeFactor: 1.25 }), postprocessing: meshChoice(undefined) } as any);
  });
  await f.client.platform('sample', 'headset');
  await f.client.choose('sample', { ...values({ hands: true, controllers: false, handRay: false, controllerModels: 'off' }), hands: { presetId: 'p-big' } });
  const published = await f.publishPage();
  assert.equal(published.page.__APP_HAND_POLICY__, 'webxr');
  assert.equal(published.page.__APP_HAND_PROFILE__.sizeFactor, 1.25);
  await f.write(path.join(f.dir, 'app.json'), { ...JSON.parse(original), target: 'webxr', platform: 'headset' });
  const own = await f.project(), build = await f.deliveryInputs(own);
  await f.write(path.join(f.dir, 'app.json'), original);
  assert.equal(build.selection.handProfile.sizeFactor, 1.25, 'Build stages the same profile');
  await f.client.choose('sample', { ...values({ hands: false, controllers: true, handRay: false, controllerModels: 'off' }), hands: { presetId: 'p-big' } });
  assert.equal((await f.publishPage()).page.__APP_HAND_PROFILE__.sizeFactor, 1, 'with Hands off the preset is not read: the page keeps the base profile');
});

// Intent: Headset's whole first settings block, Controllers included, is one Run preset system, so Publish on Headset
// takes the controller bindings its Run settings carry.
test('controller bindings in Headset Run settings publish as the mapping, named after their preset or Custom', async t => {
  const f = await fixture(t); await f.client.platform('sample', 'headset');
  const own = await f.publishPage();
  assert.equal(own.page.__APP_CONTROLLER_SCHEMA__.id, mappingId, 'without saved bindings the app\'s own mapping publishes');
  const mirror = { left: { squeeze: 'grab' }, right: { trigger: 'press', 'button-a': 'fire' } };
  const id = await f.client.addPreset('sample', 'headset', 'Mirror', { controllers: mirror });
  const before = await f.client.view('sample');
  await f.client.request('PUT', '/api/projects/sample/portable-run', { action: 'apply', platform: 'headset', revision: before.workingRevision, libraryRevision: before.libraryRevision, presetId: id });
  const named = await f.publishPage();
  assert.deepEqual(named.page.__APP_CONTROLLER_MAPPING__.bindings, mirror);
  assert.deepEqual([named.page.__APP_CONTROLLER_SCHEMA__.id, named.page.__APP_CONTROLLER_SCHEMA__.name], [id, 'Mirror']);
  assert.ok(named.job.lines.some((line: string) => line.startsWith(`controller mapping: Mirror (${id}), revision `)), named.job.lines.join('\n'));
  const custom = { left: {}, right: { trigger: 'fire' } };
  await f.client.choose('sample', { controllers: custom });
  const edited = await f.publishPage();
  assert.deepEqual(edited.page.__APP_CONTROLLER_MAPPING__.bindings, custom);
  assert.deepEqual([edited.page.__APP_CONTROLLER_SCHEMA__.id, edited.page.__APP_CONTROLLER_SCHEMA__.name], ['custom', 'Custom']);
});

test('an app on Desktop or Browser publishes an ordinary page, though its Headset settings are filled in', async t => {
  const f = await fixture(t);
  await f.client.platform('sample', 'headset'); await f.client.choose('sample', values({ hands: true, controllers: true, handRay: true, controllerModels: 'realistic' }));
  for (const platform of ['browser', 'desktop']) {
    await f.client.platform('sample', platform); await f.client.choose('sample', { render: { quality: 'low' }, ...(platform === 'desktop' ? { general: { monitor: 'primary', display: 'desktop' } } : {}) });
    const page = await f.publishPage();
    assert.equal(page.page.__APP_XR_INPUTS__, undefined, platform); assert.equal(page.page.__APP_HAND_POLICY__, 'off');
    assert.equal(page.page.__APP_CONTROLLER_MAPPING__, undefined); assert.deepEqual(page.files.filter(file => file.startsWith('xr-controllers')), []);
    assert.match(page.html, /__APP_RENDERING__[^<]*"quality":"low"/);
  }
});

test('mapping edits under the same ID publish both new binding bytes and a new revision; an accepted publication keeps the old ones', async t => {
  const f = await fixture(t); await f.client.platform('sample', 'headset');
  const before = await f.publishPage();
  // Waits behind a rebuild of another app while the mapping changes.
  let open!: () => void; const gate = new Promise<void>(resolve => { open = resolve; }), held = f.server.panel.jobs.start('web-build', 'other', 'held', () => gate);
  const panel = f.server.panel as any, ensure = panel.ensureBrowserBuild.bind(panel); panel.ensureBrowserBuild = async (...args: unknown[]) => { await gate; return ensure(...args); };
  const waiting = await f.request({}); assert.equal(waiting.status, 202, JSON.stringify(waiting.body));
  await fs.writeFile(path.join(f.workspace, 'config/controllers/mappings.json'), JSON.stringify({ version: 2, schemas: [{ id: mappingId, name: 'Custom', owner: 'sample', bindings: { left: { squeeze: 'grab' }, right: { trigger: 'fire' } } }] }));
  await f.client.choose('sample', values({ hands: false, controllers: false, handRay: false, controllerModels: 'off' }));
  open(); await panel.jobs.wait(held); const job = await panel.jobs.wait(panel.jobs.get(waiting.body.id)); assert.equal(job.state, 'done', job.error);
  const kept = f.captures.at(-1)!;
  assert.deepEqual(kept.page.__APP_CONTROLLER_MAPPING__, before.page.__APP_CONTROLLER_MAPPING__); assert.deepEqual(kept.page.__APP_XR_INPUTS__, before.page.__APP_XR_INPUTS__);
  assert.deepEqual(kept.page.__APP_CONTROLLER_SCHEMA__, before.page.__APP_CONTROLLER_SCHEMA__);
  const after = await f.publishPage();
  assert.deepEqual(after.page.__APP_CONTROLLER_MAPPING__.bindings, { left: { squeeze: 'grab' }, right: { trigger: 'fire' } });
  assert.equal(after.page.__APP_CONTROLLER_SCHEMA__.id, mappingId); assert.notEqual(after.page.__APP_CONTROLLER_SCHEMA__.revision, before.page.__APP_CONTROLLER_SCHEMA__.revision);
  assert.equal(after.page.__APP_XR_INPUTS__.controllers, false);
});

test('a published page carries nothing of the screen chosen for Run, its picker or this panel', async t => {
  for (const versioned of [false, true]) {
    const f = await fixture(t, versioned), target = 'b'.repeat(64), panel = f.server.panel as any;
    panel.monitors = async () => ['a'.repeat(64), target].map((targetKey, index) => ({ index, device: `\\\\.\\DISPLAY${index + 1}`, name: `Screen ${index + 1}`, primary: !index, width: 100, height: 100, targetKey }));
    for (const platform of ['desktop', 'browser']) {
      await f.client.platform('sample', platform);
      const view = await f.client.view('sample'), { handle } = (await f.client.request('GET', '/api/monitors')).json.monitors[1];
      assert.equal((await f.client.request('PUT', '/api/projects/sample/portable-run', { action: 'monitor', platform, revision: view.workingRevision, handle })).status, 200);
      const { values, receipt } = await f.client.view('sample'); assert.match(values.general.monitor, /^slot:/);
      const published = await f.publishPage();
      assert.ok(Object.keys(published.texts).length > 1);
      for (const [file, text] of Object.entries(published.texts)) for (const secret of [target, values.general.monitor, handle, receipt.revision, 'managedMonitor', 'DISPLAY2', f.workspace, f.workspace.replaceAll('\\', '/')]) assert.equal(text.includes(secret), false, `${platform} ${file}: ${secret}`);
      assert.equal(published.files.some(file => /portable-run|active-run-slot|run-local|presets\.json/.test(file)), false);
    }
  }
});

// Intent: the Pointer tab's saved look (ray colour, ray dot, dot style, scale, dot colour) reaches the published page and the Build.
test('a saved Pointer look is stamped into the published page and the Build', async t => {
  const f = await fixture(t, false);
  const original = await fs.readFile(path.join(f.dir, 'app.json'), 'utf8');
  await f.client.platform('sample', 'headset');
  const pointer = { rayColor: '#ff8800', rayDot: false, dotStyle: 'ring-dot', dotScale: 2.7, dotColor: '#112233' };
  await f.client.choose('sample', { ...values({ hands: true, controllers: true, handRay: false, controllerModels: 'simple' }), pointer });
  const published = await f.publishPage();
  assert.deepEqual(published.page.__APP_XR_INPUTS__.pointer, pointer);
  await f.write(path.join(f.dir, 'app.json'), { ...JSON.parse(original), target: 'webxr', platform: 'headset' });
  const own = await f.project(), build = await f.deliveryInputs(own);
  await f.write(path.join(f.dir, 'app.json'), original);
  assert.deepEqual(build.selection.headsetInputs.pointer, pointer);
});
