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
import { mutateRunPresets, readRunPresets } from '../src/run-presets-state.ts';
import { mutateControllerMappings, readControllerMappings } from '../src/controller-mappings-state.ts';
import { headsetInputs } from '@app/runtime/core';

const custom = (headset: object) => ({ display: 'desktop', monitor: 0, fullscreen: false, flat: false,
  inputs: [ ...((headset as any).hands === false ? [] : ['hand']), ...((headset as any).controllers === false ? [] : ['controller']) ], headset });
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
    publication: { enabled: true, publisher: 'fixture', id: '11111111-1111-4111-8111-111111111111', slug: 'sample' } };
  await write(path.join(dir, 'app.json'), manifest);
  await write(path.join(dir, 'dist/index.html'), '<html><head><script type="module" src="main.js"></script></head><body>sample</body></html>');
  await write(path.join(dir, 'dist/main.js'), 'export const app = true;');
  const project = async () => (await readProject(dir, 'sample', 'Apps'))!;
  await writeBuildReceipt(workspace, 'sample', (await project()).manifestMtimeMs, path.join(dir, 'dist'));
  const mappings = path.join(workspace, 'config/controllers/mappings.json');
  await write(mappings, { version: 2, schemas: [{ id: mappingId, name: 'Custom', owner: 'sample', bindings: { left: { trigger: 'fire' }, right: { squeeze: 'grab' } } }] });
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  const captures: Array<{ html: string; page: Record<string, any>; files: string[]; app: string; identity: PublicationIdentity }> = [];
  const publish = async (options: { app: string; publication: PublicationIdentity; version?: string }) => {
    const html = await fs.readFile(path.join(options.app, 'index.html'), 'utf8');
    captures.push({ html, page: globals(html), files: await fs.readdir(options.app, { recursive: true }), app: options.app, identity: options.publication });
    return { url: 'https://example.test/apps/sample/', ...(versioned ? { releaseId: 'rel-1', version: options.version } : {}) };
  };
  const publisher: any = { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [],
    status: async () => ({ state: 'published', selectedUrl: 'https://example.test/apps/sample/', deployedSlug: 'sample' }), publish, unpublish: async () => ({}),
    ...(versioned ? { releases: { catalog: async () => ({ revision: 'r1', releases: [{ releaseId: 'rel-0', version: '0.0.1', digest: 'a'.repeat(64), createdMs: 1 }], requestedReleaseId: 'rel-0', liveReleaseId: 'rel-0', legacyLive: false }),
      publish, activate: async () => ({}), delete: async () => ({}) } } : {}) };
  server.panel.publishers = { found: [{ dir: workspace, publisher }], problems: [] };
  server.panel.packagers = { found: [{ dir: workspace, run: HEADSET_DECLARATION, plugin: { key: 'bundled:platform-headset' },
    packager: { name: 'headset', label: 'Headset', target: 'webxr', content: 'published', identityFields: [], validate: () => [], build: async () => ({}) } } as any], problems: [] };
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  const request = async (body: object) => {
    assert.equal(await receiptMatchesOutput(workspace, (await project()).id, path.join(dir, 'dist')), true, `receipt for ${(await project()).id}`);
    const response = await fetch(new URL('/api/projects/sample/publish', server.url), { method: 'POST', headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' },
      body: JSON.stringify({ ...(versioned ? { version: '0.1.0', expectedRevision: 'r1' } : {}), ...body }) });
    return { status: response.status, body: await response.json() as any };
  };
  const publishPage = async (body: object) => {
    const response = await request(body);
    assert.equal(response.status, 202, JSON.stringify(response.body));
    const job = await server.panel.jobs.wait(server.panel.jobs.get(response.body.id)!);
    assert.equal(job.state, 'done', job.error);
    return { ...captures.at(-1)!, job };
  };
  return { workspace, dir, server, captures, write, project, request, publishPage, mappings };
}

for (const versioned of [false, true]) test(`actual ${versioned ? 'versioned' : 'legacy'} publisher page gets selected Headset values and app mappings from a non-Headset Publish platform`, async t => {
  const f = await fixture(t, versioned), panel = f.server.panel as any;
  const original = await fs.readFile(path.join(f.dir, 'app.json'), 'utf8'), mappingBytes = await fs.readFile(f.mappings, 'utf8');
  for (const expected of [
    { hands: true, controllers: true, handRay: true, controllerModels: 'realistic' },
    { hands: false, controllers: true, handRay: true, controllerModels: 'simple' },
    { hands: true, controllers: true, handRay: false, controllerModels: 'off' },
    { hands: true, controllers: false, handRay: true, controllerModels: 'realistic' },
    { hands: false, controllers: false, handRay: false, controllerModels: 'off' },
  ]) {
    const run = custom(expected), published = await f.publishPage({ run });
    assert.equal(published.job.operation, versioned ? 'update' : 'publish');
    assert.deepEqual(published.identity, { id: '11111111-1111-4111-8111-111111111111', slug: 'sample' });
    assert.deepEqual(published.page.__APP_XR_INPUTS__, expected);
    assert.equal(published.page.__APP_HAND_POLICY__, expected.hands ? 'webxr' : 'off');
    assert.equal(headsetInputs(published.page.__APP_HAND_POLICY__, published.page.__APP_XR_INPUTS__).handRay, expected.hands && expected.handRay);
    assert.deepEqual(published.page.__APP_CONTROLLER_MAPPING__.bindings, { left: { trigger: 'fire' }, right: { squeeze: 'grab' } });
    assert.equal(published.page.__APP_CONTROLLER_SCHEMA__.id, mappingId);
    assert.match(published.page.__APP_CONTROLLER_SCHEMA__.revision, /^[a-f0-9]+$/);
    assert.ok(published.html.indexOf('__APP_XR_INPUTS__') < published.html.indexOf('type="module"'));
    if (versioned) assert.match(published.html, /0\.1\.0/);
    const build = await panel.packageRunInputs({ ...(await f.project()).manifest, target: 'webxr', platform: 'headset' }, { run });
    assert.deepEqual(build.selection.headsetInputs, expected, 'same effective declaration values as Build');
    assert.deepEqual(build.controllers.mapping.bindings, published.page.__APP_CONTROLLER_MAPPING__.bindings);
    const models = published.files.filter(file => file.startsWith('xr-controllers'));
    if (expected.controllers && expected.controllerModels === 'realistic') {
      assert.ok(models.some(file => file.endsWith('left.glb'))); assert.ok(models.some(file => file.endsWith('right.glb')));
      assert.ok(models.some(file => file.endsWith('manifest.json'))); assert.ok(models.some(file => file.endsWith('VENDORED-NOTICE.txt')));
      assert.ok(models.some(file => /licen[cs]e/i.test(file)));
    } else assert.deepEqual(models, []);
  }
  assert.equal(await fs.readFile(path.join(f.dir, 'app.json'), 'utf8'), original, 'publication never writes platform/settings');
  assert.equal(await fs.readFile(f.mappings, 'utf8'), mappingBytes);
});

test('saved preset is authoritative; missing preset falls back only to checked Custom values and reports it', async t => {
  const f = await fixture(t), registry = f.server.panel.runRegistry();
  const run = custom({ hands: true, controllers: false, handRay: true, controllerModels: 'simple' });
  const store = await readRunPresets(REPO, f.workspace, registry);
  const added = await mutateRunPresets(REPO, f.workspace, 'add', undefined, { name: 'Hands', values: run, revision: store.revision }, registry);
  const file = path.join(f.workspace, 'config/run/presets.json'), before = await fs.readFile(file, 'utf8');
  const selected = await f.publishPage({ runPreset: added.id, run: custom({ hands: false, controllers: true, handRay: false, controllerModels: 'off' }) });
  assert.deepEqual(selected.page.__APP_XR_INPUTS__, run.headset);
  assert.ok(selected.job.lines.some((line: string) => line.includes('Run preset "Hands"')));
  const fallback = await f.publishPage({ runPreset: 'r-00000000-0000-4000-8000-000000000099', run });
  assert.deepEqual(fallback.page.__APP_XR_INPUTS__, run.headset);
  assert.ok(fallback.job.lines.some((line: string) => line.includes('no longer exists')));
  const jobs = f.server.panel.jobs.list().length;
  for (const [body, status] of [
    [{ runPreset: 'r-00000000-0000-4000-8000-000000000099' }, 409],
    [{ run: { ...run, inputs: ['mouse'] } }, 400],
    [{ run: { display: 'desktop', monitor: 0, inputs: ['mouse'], fullscreen: false, flat: false } }, 400],
  ] as const) assert.equal((await f.request(body)).status, status);
  f.server.panel.packagers = { found: [], problems: [] };
  assert.equal((await f.request({ run })).status, 400, 'unavailable owner refuses unchecked records');
  assert.equal(f.server.panel.jobs.list().length, jobs, 'refused requests start no job');
  assert.equal(await fs.readFile(file, 'utf8'), before, 'reads/publications never rewrite presets');
});

test('mapping edits under the same ID publish both new binding bytes and a new revision; existing requests stay unchanged', async t => {
  const f = await fixture(t), run = custom({ hands: true, controllers: true, handRay: false, controllerModels: 'off' });
  const before = await f.publishPage({ run });
  const store = await readControllerMappings(REPO, f.workspace);
  const changed = await mutateControllerMappings(REPO, f.workspace, 'custom', undefined, { owner: 'sample', revision: store.revision, bindings: { left: { squeeze: 'grab' }, right: { trigger: 'fire' } } });
  assert.equal(changed.id, mappingId);
  const after = await f.publishPage({ run });
  assert.deepEqual(after.page.__APP_CONTROLLER_MAPPING__.bindings, { left: { squeeze: 'grab' }, right: { trigger: 'fire' } });
  assert.equal(after.page.__APP_CONTROLLER_SCHEMA__.id, before.page.__APP_CONTROLLER_SCHEMA__.id);
  assert.notEqual(after.page.__APP_CONTROLLER_SCHEMA__.revision, before.page.__APP_CONTROLLER_SCHEMA__.revision);
  assert.deepEqual(before.page.__APP_CONTROLLER_MAPPING__.bindings, { left: { trigger: 'fire' }, right: { squeeze: 'grab' } }, 'prior published input stays frozen');
  const legacy = await f.publishPage({});
  assert.equal(legacy.page.__APP_XR_INPUTS__, undefined);
  assert.equal(legacy.page.__APP_CONTROLLER_MAPPING__, undefined, 'legacy Desktop publish stays Desktop');
});
