import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import { onTeardown } from '@xr-build/test-runner/temp';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { createServer } from '../src/server.ts';
import { prepareDevelopmentWorkspace } from '../src/dev-preparation.ts';
import { freePort } from '../src/host-runner.ts';
import { setupEmbeddedServices, embeddedServiceReadiness, embeddedServiceRuntime, serviceStateRoot, SERVICE_LOCK, SERVICE_RECEIPT } from '../src/service-artifacts.ts';
import { runUpdate, UpdateFailure } from '../src/update.ts';
import type { JobContext } from '../src/jobs.ts';
import { readProject } from '../src/projects.ts';
import { fixture, git } from './helpers/update-fixture.ts';
import { runSettingsClient } from './run-settings.client.ts';
import { withReceipt } from './run-settings.client.ts';

/** `reload` is the demo package's `xrBuild.reload`; `publisher` writes its module for a label (default: the plain one). */
async function components(t: TestContext, options: { reload?: string | null; publisher?: (label: string) => string; tool?: boolean } = {}) {
  const f = await fixture(t), core = f.core.checkout, user = f.workspace.checkout;
  const write = async (relative: string, value: unknown) => {
    const file = path.join(f.core.publisher, relative);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value));
  };
  await write('embedded/package.json', { private: true, packageManager: 'pnpm@9.15.9' });
  await write('embedded/pnpm-workspace.yaml', "packages:\n  - 'projects/*/*'\n  - 'plugins/*'\n");
  await write('embedded/pnpm-lock.yaml', "lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\nimporters:\n  .: {}\n  plugins/demo: {}\n");
  await write('embedded/plugins/demo/xrb-plugin.json', { title: 'Demo', type: 'publisher', version: '1.0.0', exports: { 'camera-calibration': './calibration.mjs' },
    ...(options.tool ? { panel: { tools: [{ id: 'demo-tool', label: 'Demo tool', route: '/demo-tool/', module: 'tool.mjs' }] } } : {}) });
  if (options.tool) await write('embedded/plugins/demo/tool.mjs', toolModule('before'));
  await write('embedded/plugins/demo/calibration.mjs', `export function createCalibrationTools(){return {status:()=>({available:true,reason:'fixture before'}),handle:()=>false,close(){}};}`);
  const reload = options.reload === undefined ? 'in-place' : options.reload;
  await write('embedded/plugins/demo/package.json', { name: 'demo', type: 'module', xrBuild: { publisher: './publisher.mjs', packager: './packager.mjs', ...(reload ? { reload } : {}) } });
  await write('embedded/plugins/demo/packager.mjs', `import fs from 'node:fs/promises';import path from 'node:path';export const packager={name:'demo-pack',target:'webxr',standalone:true,identityFields:[],validate:()=>[],async build(o){await fs.mkdir(o.out,{recursive:true});const file=path.join(o.out,'fixture.zip');await fs.writeFile(file,'fake-package');return {file,sizeBytes:12};}};`);
  const module = options.publisher ?? ((label: string) => `export const publisher={name:'demo',label:${JSON.stringify(label)},origin:'https://example.test',validate:()=>[],status:async()=>({state:'unpublished',selectedUrl:''}),publish:async()=>({}),unpublish:async()=>({})};`);
  await write('embedded/plugins/demo/publisher.mjs', module('before'));
  await f.core.publish();
  git(core, 'pull', '--ff-only');
  await fs.appendFile(path.join(user, '.git/info/exclude'), '\nbuild/\n.xrb/\n');
  let installs = 0, fail = false;
  const ctx: JobContext = { line() {}, async run() { installs++; if (fail) throw new Error('fake install failed'); } };
  const first = await setupEmbeddedServices(core, user, ctx);
  const server = createServer({ repo: core, workspace: user, port: await freePort() });
  onTeardown(t, () => server.close());
  await server.panel.loadInitialServices();
  server.panel.desktopSetup.isBusy = async () => false;
  server.panel.rebuildDeps.setupServices = (c, w, job, options) => setupEmbeddedServices(c, w, { ...ctx, line: job.line }, options);
  let nativeBuilds = 0, launches = 0;
  server.panel.rebuildDeps.rebuildNative = async () => { nativeBuilds++; return {} as never; };
  server.panel.desktopSetup.deps.tools = async () => ({ cmake: 'checked', generator: 'checked' } as never);
  (server.panel as unknown as { runNative: () => Promise<void> }).runNative = async () => { launches++; };
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  const request = async (route: string, method = 'POST', body?: unknown) => {
    body = await withReceipt(server.url, method, route, body as object);
    const response = await fetch(new URL(route, server.url), { method, headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json() as any };
  };
  const change = async (text = module('after')) => {
    await write('embedded/plugins/demo/publisher.mjs', text);
    const target = await f.core.publish();
    git(core, 'pull', '--ff-only');
    await server.panel.synchronizePluginServices(true);
    assert.equal(server.panel.pluginServiceStatus().pending, true);
    return target;
  };
  return { ...f, coreRepo: f.core, core, user, server, first, ctx, request, change, write,
    fail(value: boolean) { fail = value; }, counts: () => ({ installs, nativeBuilds, launches }) };
}

test('Cancel after component preparation prevents plugin refresh, native compilation and completion work', async t => {
  let release!: () => void, entered!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const preparing = new Promise<void>(resolve => { entered = resolve; });
  let f: Awaited<ReturnType<typeof components>> | undefined;
  t.after(async () => {
    release();
    if (f) { for (const job of f.server.panel.jobs.active()) f.server.panel.jobs.cancel(job.id); await Promise.all(f.server.panel.jobs.active().map(job => f!.server.panel.jobs.wait(job))); }
  });
  f = await components(t); await f.change();
  f.server.panel.rebuildDeps.setupServices = async () => { entered(); await held; };
  const response = await f.request('/api/host/rebuild'); assert.equal(response.status, 202);
  await preparing;
  const job = f.server.panel.jobs.get(response.body.id)!;
  const cancelled = await f.request(`/api/jobs/${job.id}/cancel`); assert.equal(cancelled.status, 200);
  release(); await f.server.panel.jobs.wait(job);
  assert.equal(job.state, 'cancelled'); assert.equal(f.counts().nativeBuilds, 0);
  assert.equal(f.server.panel.jobs.list().length, 1);
  assert.ok(!job.lines.includes('Application components are ready.'));
  assert.ok(!job.lines.includes('Rebuild complete.'));
});

test('isolated startup prepares missing declared components through the same recipe without forcing an existing native build', async t => {
  const f = await components(t);
  await fs.rm(serviceStateRoot(f.core, f.user), { recursive: true });
  const before = f.counts();
  const lines: string[] = [];
  await prepareDevelopmentWorkspace(f.server.panel, { ...f.ctx, line: line => lines.push(line) });
  const state = await embeddedServiceReadiness(f.core, f.user);
  assert.equal(state.installed, true); assert.equal(state.needsBuild, false);
  assert.ok(f.counts().installs > before.installs);
  assert.equal(f.counts().nativeBuilds, 0, 'startup is readiness-driven, not a forced Rebuild');
  assert.equal(f.counts().launches, 0, 'startup starts no app or device');
  assert.ok(lines.some(line => line.includes('runtime is ready')));
});

test('explicit Rebuild installs missing service dependencies and refreshes idle Calibration generations', async t => {
  const f = await components(t);
  assert.equal((await f.request('/api/calibration', 'GET')).body.capture.reason, 'fixture before');
  await f.write('embedded/plugins/demo/calibration.mjs', `export function createCalibrationTools(){return {status:()=>({available:true,reason:'fixture after'}),handle:()=>false,close(){}};}`);
  await f.coreRepo.publish(); git(f.core, 'pull', '--ff-only');
  // XR2-763 part d-plugins-available: outdated components keep Calibration running from the last good generation until the rebuild replaces it.
  assert.equal((await f.request('/api/calibration', 'GET')).body.capture.reason, 'fixture before');
  const rebuild = await f.request('/api/host/rebuild');
  assert.equal((await f.server.panel.jobs.wait(f.server.panel.jobs.get(rebuild.body.id)!)).state, 'done');
  assert.equal((await f.request('/api/calibration', 'GET')).body.capture.reason, 'fixture after');
  const before = f.counts().installs;
  await fs.rm(serviceStateRoot(f.core, f.user), { recursive: true });
  const initial = await f.request('/api/host/rebuild');
  const done = await f.server.panel.jobs.wait(f.server.panel.jobs.get(initial.body.id)!);
  assert.equal(done.state, 'done', done.lines.join('\n')); assert.ok(f.counts().installs > before);
  for (const part of ['component inputs', 'component copy', 'component install', 'component output check', 'component input recheck', 'plugin services reload', 'application components'])
    assert.ok(done.lines.some(line => line.startsWith(`${part}: `) && / s$/.test(line)), `${part} duration line`);
  // The component rebuild uses the plan and inputs it computed first: no second plan step.
  assert.ok(!done.lines.some(line => line.startsWith('component plan: ')), 'no second component plan');
  // The fixture core has no native host source: the native step is current and skipped, so it writes no duration.
  assert.ok(done.lines.includes('Host and plugins are current: skipped.'));
  assert.match(done.lines.find(line => line.startsWith('Rebuild took '))!, /^Rebuild took \d+\.\d s: checks \d+\.\d s, application components \d+\.\d s$/);
  assert.equal((await f.request('/api/calibration', 'GET')).body.available, true);
});

for (const origin of ['workspace', 'bundled']) for (const action of ['rebuild', 'run', 'build', 'package', 'preview']) test(`${origin} ${action} recovers changed service inputs in its own logged job without restart`, async t => {
  const f = await components(t);
  // XR2-739: the real Rebuild panel must close its listener before the fixture removes the workspace.
  if (origin === 'workspace' && action === 'rebuild') {
    let workspaceDuringClose: boolean | undefined;
    f.server.server.once('close', () => { workspaceDuringClose = existsSync(f.user); });
    t.after(() => assert.equal(workspaceDuringClose, true, 'the workspace still exists when the panel listener closes'));
  }
  await f.change();
  assert.equal((await f.request('/api/host', 'GET')).body.componentsNeedRebuild, true);
  const project = origin === 'bundled' ? path.join(f.core, 'embedded/projects/core/demo') : path.join(f.user, 'projects/unsorted/demo');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Demo', kind: 'app', entry: 'dist', ...(action === 'package' || action === 'preview' ? { target: 'webxr' } : {}), ...(action === 'package' ? { platform: 'demo-pack' } : {}) }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<html><head></head><body>demo</body></html>');
  (f.server.panel as unknown as { preparePreview: () => Promise<string> }).preparePreview = async () => 'http://127.0.0.1/fixture';
  const launch = action === 'run' || action === 'preview' ? await runSettingsClient(f.server.url).act(origin === 'bundled' ? 'bundled:demo' : 'demo', action, { mode: 'built' }) : null;
  const response = launch ? { status: launch.status, body: launch.json } : await f.request(action === 'rebuild' ? '/api/host/rebuild' : `/api/projects/${origin === 'bundled' ? 'bundled%3Ademo' : 'demo'}/${action === 'build' ? 'build-web' : action}`, 'POST', action === 'package' ? {} : { mode: 'built' });
  assert.equal(response.status, 202, JSON.stringify(response.body));
  const done = await f.server.panel.jobs.wait(f.server.panel.jobs.get(response.body.id)!);
  assert.equal(done.state, 'done', done.lines.join('\n'));
  // Rebuild's only follow-up is the visible embedded working-copy refresh; preparation is never a separate job.
  assert.equal(f.server.panel.jobs.list().filter(job => job.kind !== 'project-refresh').length, 1);
  assert.ok(done.lines.some(line => line.includes('prepare application components')));
  assert.equal(f.server.panel.publishers.found[0]!.publisher.label, 'after');
  assert.equal(f.server.panel.pluginServiceStatus().pending, false);
  assert.notEqual((await embeddedServiceRuntime(f.core, f.user)).root, f.first.runtime);
  assert.equal((await f.request('/api/host', 'GET')).body.componentsNeedRebuild, false);
  assert.equal(f.counts().launches, action === 'run' ? 1 : 0);
  // The fixture has no native host source, so no action compiles: Rebuild skips current native output (see below).
  assert.equal(f.counts().nativeBuilds, 0);
});

for (const [mode, preparation] of [['native', 'current'], ['native', 'services'], ['native', 'native'], ['browser', 'current'], ['browser', 'services']] as const)
test(`catalog ${mode} launch tolerates an unrelated icon build failure with ${preparation} inputs`, async t => {
  const f = await components(t);
  if (preparation === 'services') await f.change();
  if (preparation === 'native') {
    const source = path.join(f.core, 'native/host'); await fs.mkdir(source, { recursive: true });
    await fs.writeFile(path.join(source, 'CMakeLists.txt'), 'project(fixture)');
  }
  const broken = path.join(f.user, 'projects/unsorted/broken');
  await fs.mkdir(path.join(broken, 'src'), { recursive: true });
  await fs.writeFile(path.join(broken, 'xrb-project.json'), JSON.stringify({ name: 'Broken library app', kind: 'app', scripts: { build: 'build' } }));
  await fs.writeFile(path.join(broken, 'src/icon.ts'), 'export default () => {};');
  const launcher = path.join(f.user, 'projects/unsorted/launcher');
  await fs.mkdir(path.join(launcher, 'dist'), { recursive: true });
  await fs.writeFile(path.join(launcher, 'xrb-project.json'), JSON.stringify({ name: 'Launcher', kind: 'app', catalog: true, ...(mode === 'browser' ? { target: 'webxr' } : {}) }));
  await fs.writeFile(path.join(launcher, 'dist/index.html'), '<h1>Launcher</h1>');
  const p = await readProject(launcher, 'launcher', 'unsorted'); assert.ok(p);
  let iconAttempts = 0, previews = 0;
  const panel = f.server.panel as unknown as { executeBrowserBuild: () => Promise<void>; preparePreview: () => Promise<string> };
  panel.executeBrowserBuild = async () => { iconAttempts++; throw new Error('Unrelated app build failed'); };
  panel.preparePreview = async () => { previews++; return 'http://127.0.0.1/fixture'; };
  const result = mode === 'native' ? await f.server.panel.run(p, 'built')
    : await f.server.panel.preview(p, 'built', 'catalog-preview-token-1234', { clientPort: 1 });
  if (preparation !== 'current') {
    assert.ok(result && typeof result === 'object');
    const job = await f.server.panel.jobs.wait(result);
    assert.equal(job.state, 'done', job.lines.join('\n'));
    assert.match(job.lines.join('\n'), /Library icon unavailable for broken: Unrelated app build failed/);
  } else {
    const iconJob = f.server.panel.jobs.list()[0]!;
    assert.equal(iconJob.state, 'failed'); assert.match(iconJob.error!, /Unrelated app build failed/);
  }
  assert.equal(iconAttempts, 1);
  assert.equal(f.counts().launches, mode === 'native' ? 1 : 0);
  assert.equal(previews, mode === 'browser' ? 1 : 0);
  assert.equal(f.counts().nativeBuilds, preparation === 'native' ? 1 : 0);
  assert.equal(f.server.panel.jobs.list().length, 1, 'prepared launches keep the best-effort icon output in the same job');
});

test('Rebuild reloads a generation already prepared by a fresh process without installing again', async t => {
  const f = await components(t); await f.change();
  await setupEmbeddedServices(f.core, f.user, f.ctx);
  const before = f.counts().installs;
  const started = await f.request('/api/host/rebuild');
  const done = await f.server.panel.jobs.wait(f.server.panel.jobs.get(started.body.id)!);
  assert.equal(done.state, 'done', done.lines.join('\n'));
  assert.equal(f.counts().installs, before);
  assert.equal(f.server.panel.publishers.found[0]!.publisher.label, 'after');
});

test('Run rebuilds missing native output before launching in the same job', async t => {
  const f = await components(t);
  const source = path.join(f.core, 'native/host'); await fs.mkdir(source, { recursive: true });
  await fs.writeFile(path.join(source, 'CMakeLists.txt'), 'project(fixture)');
  const project = path.join(f.user, 'projects/unsorted/demo'); await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Demo', kind: 'app', entry: 'dist' }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<html><head></head><body>demo</body></html>');
  const started = await runSettingsClient(f.server.url).act('demo', 'run', { mode: 'built' }).then(reply => ({ status: reply.status, body: reply.json }));
  assert.equal(started.status, 202);
  const done = await f.server.panel.jobs.wait(f.server.panel.jobs.get(started.body.id)!);
  assert.equal(done.state, 'done', done.lines.join('\n'));
  assert.equal(f.counts().nativeBuilds, 1); assert.equal(f.counts().launches, 1);
  assert.equal(f.server.panel.jobs.list().length, 1);
  assert.ok(done.lines.some(line => line.includes('compile the host')));
});

test('failed preparation retains output and retries without deleting old generations', async t => {
  const f = await components(t); await f.change(); f.fail(true);
  const first = await f.request('/api/host/rebuild');
  const failed = await f.server.panel.jobs.wait(f.server.panel.jobs.get(first.body.id)!);
  assert.equal(failed.state, 'failed'); assert.match(failed.lines.join('\n'), /fake install failed/);
  // The failing step states how long it ran, and the job still ends with the Rebuild summary line.
  assert.ok(failed.lines.some(line => /^component install: \d+\.\d s$/.test(line)));
  assert.ok(failed.lines.some(line => /^application components: \d+\.\d s$/.test(line)));
  assert.match(failed.lines.find(line => line.startsWith('Rebuild took '))!, /^Rebuild took \d+\.\d s: checks \d+\.\d s, application components \d+\.\d s$/);
  assert.equal(f.counts().nativeBuilds, 0);
  await fs.access(f.first.runtime);
  assert.equal((await embeddedServiceReadiness(f.core, f.user)).needsBuild, true);
  f.fail(false);
  const retry = await f.request('/api/host/rebuild');
  assert.equal((await f.server.panel.jobs.wait(f.server.panel.jobs.get(retry.body.id)!)).state, 'done');
});

test('unsafe output and active setup lock fail closed in a logged job', async t => {
  const f = await components(t); await f.change();
  const root = serviceStateRoot(f.core, f.user), lock = path.join(root, SERVICE_LOCK);
  const receipt = await fs.readFile(path.join(root, SERVICE_RECEIPT), 'utf8');
  await fs.writeFile(lock, 'foreign writer');
  const before = f.counts().installs;
  const response = await f.request('/api/host/rebuild');
  assert.equal(response.status, 202);
  assert.equal((await f.server.panel.jobs.wait(f.server.panel.jobs.get(response.body.id)!)).state, 'failed');
  assert.equal(await fs.readFile(lock, 'utf8'), 'foreign writer');
  assert.equal(await fs.readFile(path.join(root, SERVICE_RECEIPT), 'utf8'), receipt);
  await fs.unlink(lock);
  await fs.writeFile(path.join(f.first.runtime, 'plugins/demo/publisher.mjs'), 'tampered');
  const retry = await f.request('/api/host/rebuild');
  assert.equal((await f.server.panel.jobs.wait(f.server.panel.jobs.get(retry.body.id)!)).state, 'failed');
  assert.equal(f.counts().installs, before);
});

type Events = { xrbSwapEvents?: string[] };
// A bundled panel tool that records its closes across generations.
const toolModule = (label: string) => `export function createWorkspaceTool(){return{handle(req,res){res.setHeader('content-type','text/html');res.end('<h1>${label}</h1>')},close(){(globalThis.xrbSwapEvents??=[]).push('tool-close:${label}')}}}`;
const events = () => ((globalThis as Events).xrbSwapEvents ??= []);
// The demo publisher records when its module loads and when an instance closes, across generations (one process).
const recording = (label: string) => `(globalThis.xrbSwapEvents??=[]).push('load:${label}');export const publisher={name:'demo',label:${JSON.stringify(label)},origin:'https://example.test',validate:()=>[],status:async()=>({state:'unpublished',selectedUrl:''}),publish:async()=>({}),unpublish:async()=>({}),close(){globalThis.xrbSwapEvents.push('close:${label}');${label === 'before-throws' ? "throw new Error('fixture close failed');" : ''}}};`;

test('Rebuild loads a changed bundled publisher in place: its new code answers from the same panel instance', async t => {
  const f = await components(t, { publisher: recording });
  t.after(() => { delete (globalThis as Events).xrbSwapEvents; });
  const project = path.join(f.user, 'projects/unsorted/demo');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Demo', kind: 'app', entry: 'dist', target: 'webxr' }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<html><body>demo</body></html>');
  const label = async () => (await f.request('/api/projects/demo', 'GET')).body.publication.publishers.find((item: { name: string }) => item.name === 'demo')?.label;
  assert.equal(await label(), 'before');
  const instance = f.server.panel.instanceId;
  events().length = 0;
  await f.change(recording('after'));
  const done = await rebuild(f);
  assert.equal(done.state, 'done', done.lines.join('\n'));
  const result = done.result as { restart?: boolean; restartRequired?: boolean; pluginsReloaded?: string[] };
  assert.deepEqual(result.pluginsReloaded, ['Demo']);
  assert.equal(result.restart, undefined); assert.equal(result.restartRequired, undefined);
  assert.ok(done.lines.includes('Plugin services reloaded in place: Demo.'), done.lines.join('\n'));
  assert.deepEqual(events(), ['close:before', 'load:after'], 'the old publisher closes once, before the new module loads');
  assert.equal(await label(), 'after', 'the changed module answers through the API');
  assert.equal(f.server.panel.instanceId, instance);
  const executed = [...(f.server.panel as unknown as { executedPluginCode: Map<string, string> }).executedPluginCode.keys()];
  assert.ok(executed.length > 0 && !executed.some(file => file.startsWith(`${f.first.runtime}${path.sep}`)), 'the previous generation leaves no executed-code entries');
  const panel = (await f.request('/api/panel', 'GET')).body;
  assert.equal(panel.outdated, false, 'a service loaded from the new generation does not ask for a restart');
  assert.equal(panel.pid, process.pid);
  // The source the generation was built from is newer than the process: the old check reported outdated here.
  assert.ok((await fs.stat(path.join(f.core, 'embedded/plugins/demo/publisher.mjs'))).mtimeMs > f.server.panel.startedMs);
});

test('a bundled panel tool started from the previous generation starts again from the new one without a restart', async t => {
  const f = await components(t, { tool: true });
  t.after(() => { delete (globalThis as Events).xrbSwapEvents; });
  const page = () => fetch(new URL('/demo-tool/', f.server.url)).then(response => response.text());
  assert.match(await page(), /before/);
  await f.write('embedded/plugins/demo/tool.mjs', toolModule('after'));
  await f.coreRepo.publish(); git(f.core, 'pull', '--ff-only');
  await f.server.panel.synchronizePluginServices(true);
  const done = await rebuild(f);
  assert.equal((done.result as { restartRequired?: boolean }).restartRequired, undefined, done.lines.join('\n'));
  assert.deepEqual(events(), ['tool-close:before']);
  assert.deepEqual(await f.request('/api/tools/demo-tool/status', 'GET').then(response => response.body), { state: 'idle', error: '' });
  assert.match(await page(), /after/, 'the next request starts the tool from the new generation');
  assert.equal((await f.request('/api/panel', 'GET')).body.outdated, false);
  // Rebuild all prepares a new generation of unchanged code: the running tool moves to it the same way.
  const all = await rebuild(f, { all: true });
  assert.equal((all.result as { restartRequired?: boolean }).restartRequired, undefined, all.lines.join('\n'));
  assert.ok(all.lines.includes('Plugin services reloaded in place: Demo.'));
  assert.deepEqual(events(), ['tool-close:before', 'tool-close:after']);
  assert.match(await page(), /after/);
});

test('a publisher that does not close in time falls back to a restart and says why', async t => {
  const f = await components(t, { publisher: label => recording(label === 'before' ? 'before-throws' : label) });
  t.after(() => { delete (globalThis as Events).xrbSwapEvents; });
  await f.change(recording('after'));
  const done = await rebuild(f);
  assert.equal(done.state, 'done', done.lines.join('\n'));
  assert.equal((done.result as { restartRequired?: boolean }).restartRequired, true);
  assert.equal((done.result as { pluginsReloaded?: string[] }).pluginsReloaded, undefined);
  assert.ok(done.lines.some(line => /^Plugin services were not swapped in place: publisher demo \(Demo\) did not close: fixture close failed\.$/.test(line)), done.lines.join('\n'));
  assert.ok(done.lines.some(line => /restarts after the rebuild/.test(line)));
});

test('an undeclared package is not swapped: Rebuild restarts and names it', async t => {
  const f = await components(t, { reload: null });
  await f.change();
  const done = await rebuild(f);
  assert.equal(done.state, 'done', done.lines.join('\n'));
  assert.equal((done.result as { restartRequired?: boolean }).restartRequired, true);
  assert.ok(done.lines.includes('Plugin services were not swapped in place: Demo does not declare xrBuild.reload "in-place".'), done.lines.join('\n'));
});

test('a new module that fails to load falls back to a restart and names the problem', async t => {
  const f = await components(t);
  await f.change('export const publisher = {;');
  const done = await rebuild(f);
  assert.equal(done.state, 'done', done.lines.join('\n'));
  assert.equal((done.result as { restartRequired?: boolean }).restartRequired, true);
  assert.ok(done.lines.some(line => line.startsWith('Plugin services were not swapped in place: publisher demo did not load from the new generation: bundled:')), done.lines.join('\n'));
});

test('XRB_PLUGIN_RELOAD=restart restarts after a plugin services reload', async t => {
  const previous = process.env.XRB_PLUGIN_RELOAD;
  process.env.XRB_PLUGIN_RELOAD = 'restart';
  t.after(() => { if (previous === undefined) delete process.env.XRB_PLUGIN_RELOAD; else process.env.XRB_PLUGIN_RELOAD = previous; });
  const f = await components(t);
  await f.change();
  const done = await rebuild(f);
  assert.equal(done.state, 'done', done.lines.join('\n'));
  assert.equal((done.result as { restartRequired?: boolean }).restartRequired, true);
  assert.ok(done.lines.includes('XRB_PLUGIN_RELOAD=restart: the panel restarts after the rebuild to load the changed plugin code.'));
  assert.equal(f.server.panel.publishers.found[0]!.publisher.label, 'after');
});

test('a swap waits for a status read already started on the old publisher, and falls back when it does not end', async t => {
  const f = await components(t);
  await f.change();
  const panel = f.server.panel as unknown as { publicationStatuses: Map<string, { refresh: Promise<void> | null }>; statusDrainMs: number };
  panel.statusDrainMs = 50;
  // The read starts while components build, so nothing before the reload clears it.
  const setup = f.server.panel.rebuildDeps.setupServices;
  f.server.panel.rebuildDeps.setupServices = async (core, workspace, job) => {
    const built = await setup(core, workspace, job);
    panel.publicationStatuses.set('demo\nid\nslug', { refresh: new Promise<void>(() => {}) } as never);
    return built;
  };
  const done = await rebuild(f);
  assert.equal((done.result as { restartRequired?: boolean }).restartRequired, true);
  assert.ok(done.lines.includes('Plugin services were not swapped in place: a publication status read did not finish within 50 ms.'), done.lines.join('\n'));
});

test('active consumers prevent replacement and changed in-place code makes Rebuild ask for a restart', async t => {
  const f = await components(t);
  const plugin = path.join(f.user, 'plugins/local');
  await fs.mkdir(plugin, { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Local', type: 'input', version: '1.0.0' }));
  await fs.writeFile(path.join(plugin, 'module.mjs'), 'export const value=1;');
  await f.server.panel.synchronizePluginServices(true);
  await f.change();
  const panel = f.server.panel as unknown as { pluginConsumers: number };
  panel.pluginConsumers = 1;
  const before = f.counts().installs;
  const blocked = await f.request('/api/host/rebuild');
  assert.equal((await f.server.panel.jobs.wait(f.server.panel.jobs.get(blocked.body.id)!)).state, 'failed');
  assert.equal(f.counts().installs, before);
  panel.pluginConsumers = 0;
  await fs.writeFile(path.join(plugin, 'module.mjs'), 'export const value=200;');
  const started = await f.request('/api/host/rebuild');
  const done = await f.server.panel.jobs.wait(f.server.panel.jobs.get(started.body.id)!);
  // Rebuild finishes and asks for the restart (its dialog then restarts the panel by itself) instead of failing.
  assert.equal(done.state, 'done', done.lines.join('\n'));
  assert.equal((done.result as { restartRequired: boolean }).restartRequired, true);
  assert.ok(done.lines.some(line => /restarts after the rebuild/.test(line)));
});

test('a Rebuild started from its route that leaves newer panel code owes its restart while a job runs, and takes it once the job ends', { timeout: 120000 }, async t => {
  const f = await components(t);
  const panel = f.server.panel as any;
  let restarts = 0, finish!: () => void;
  panel.onRestart = () => { restarts++; };
  const busy = panel.jobs.start('web-build', null, 'a person\'s running job', () => new Promise<void>(resolve => { finish = resolve; }));
  t.after(() => finish?.());
  const source = path.join(f.core, 'packages/control-panel/src');
  await fs.mkdir(source, { recursive: true });
  await fs.writeFile(path.join(source, 'newer.ts'), 'export {};');
  assert.equal(panel.panelCodeOutdated(), true, 'the panel code on disk is newer than the running panel');
  const started = await f.request('/api/host/rebuild');
  assert.equal(started.status, 202, JSON.stringify(started.body));
  const done = await panel.jobs.wait(panel.jobs.get(started.body.id)!);
  assert.equal(done.state, 'done', done.lines.join('\n'));
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(restarts, 0, 'the running job holds the restart back');
  assert.equal(panel.restartOwed, true, 'the Rebuild owes the restart');
  finish(); await panel.jobs.wait(busy);
  for (let i = 0; i < 250 && !restarts; i++) await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(restarts, 1, 'the retry takes the restart once nothing runs');
});

test('Update refreshes services after its pull and retries failed preparation at unchanged HEAD', async t => {
  const f = await components(t), lines: string[] = [];
  await f.write('embedded/plugins/demo/publisher.mjs', "export const publisher={name:'new'};");
  const target = await f.coreRepo.publish();
  f.fail(true);
  const deps = { core: f.core, git: f.runner, rebuild: async () => [], setupServices: (c: string, w: string, ctx: JobContext) => setupEmbeddedServices(c, w, { ...f.ctx, line: ctx.line }).then(() => {}) };
  const ctx = { ...f.ctx, line: (line: string) => lines.push(line) };
  await assert.rejects(runUpdate(f.user, ctx, deps), (error: unknown) => error instanceof UpdateFailure && /Application components still need Rebuild/.test(error.result.lastLine));
  assert.equal(f.coreRepo.head(), target);
  f.fail(false); lines.length = 0;
  const result = await runUpdate(f.user, ctx, deps);
  assert.equal(result.state, 'updated');
  assert.equal((await embeddedServiceReadiness(f.core, f.user)).needsBuild, false);
  assert.match(result.lastLine, /Restart required/);
});

test('Rebuild installs workspace packages that no longer match the lockfile, then restarts to load plugin packagers', async t => {
  const f = await components(t);
  let workspaceInstalls = 0;
  f.server.panel.rebuildDeps.installWorkspace = async ctx => { workspaceInstalls++; ctx.line('installed'); };
  await fs.writeFile(path.join(f.user, 'package.json'), JSON.stringify({ private: true }));
  await fs.writeFile(path.join(f.user, 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\nimporters:\n  .: {}\n");
  const host = (await f.request('/api/host', 'GET')).body;
  assert.equal(host.componentsNeedRebuild, true, 'stale workspace packages ask for Rebuild');
  assert.deepEqual(host.rebuildReasons, ['workspace packages'], 'the notice names the one entry that is not ready');
  // Build needs the packages its packager loads but cannot install them itself: it refuses before any job starts.
  const project = path.join(f.user, 'projects/unsorted/demo');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Demo', kind: 'app', entry: 'dist', target: 'webxr' }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<html><head></head><body>demo</body></html>');
  const refused = await f.request('/api/projects/demo/package', 'POST', {});
  assert.equal(refused.status, 409, JSON.stringify(refused.body));
  assert.match(refused.body.error, /workspace packages.*Press Rebuild/);
  assert.equal(f.server.panel.jobs.list().length, 0, 'no package job starts');
  const started = await f.request('/api/host/rebuild');
  const done = await f.server.panel.jobs.wait(f.server.panel.jobs.get(started.body.id)!);
  assert.equal(done.state, 'done', done.lines.join('\n'));
  assert.equal(workspaceInstalls, 1);
  assert.ok(done.lines.some(line => /install workspace packages/.test(line)), done.lines.join('\n'));
  assert.equal((done.result as { restartRequired?: boolean }).restartRequired, true, 'a restart loads packagers whose import failed before the install');
  assert.ok(done.lines.includes('Host and plugins are current: skipped.'), 'the restart follows also when the native step is skipped');
  await fs.rm(path.join(f.user, 'package.json'));
  const again = await f.request('/api/host/rebuild');
  assert.equal((await f.server.panel.jobs.wait(f.server.panel.jobs.get(again.body.id)!)).state, 'done');
  assert.equal(workspaceInstalls, 1, 'a workspace without packages installs nothing');
});

/** The native step's freshness, as nativeRebuildNeeded (the check before Run) reports it. */
function nativeFreshness(f: Awaited<ReturnType<typeof components>>, needed: boolean) {
  (f.server.panel as unknown as { nativeRebuildNeeded: () => Promise<boolean> }).nativeRebuildNeeded = async () => needed;
}
async function rebuild(f: Awaited<ReturnType<typeof components>>, body?: unknown) {
  const started = await f.request('/api/host/rebuild', 'POST', body);
  assert.equal(started.status, 202, JSON.stringify(started.body));
  const done = await f.server.panel.jobs.wait(f.server.panel.jobs.get(started.body.id)!);
  assert.equal(done.state, 'done', done.lines.join('\n'));
  return done;
}

test('Rebuild with nothing stale compiles and installs nothing and names each skipped step', async t => {
  const f = await components(t); nativeFreshness(f, false);
  const before = f.counts(), refreshed: string[] = [];
  (f.server.panel as unknown as { refreshEmbeddedWorkingCopies: (reason: string) => Promise<null> }).refreshEmbeddedWorkingCopies = async reason => { refreshed.push(reason); return null; };
  const done = await rebuild(f);
  assert.deepEqual(f.counts(), before, 'no compiler or package manager runs');
  assert.ok(done.lines.includes('Application components are current: skipped.'));
  assert.ok(done.lines.includes('Host and plugins are current: skipped.'));
  assert.ok(!done.lines.some(line => /compile the host|prepare application components/.test(line)));
  assert.match(done.lines.find(line => line.startsWith('Rebuild took '))!, /^Rebuild took \d+\.\d s: checks \d+\.\d s$/);
  assert.equal(done.title, 'Rebuild app-host');
  assert.deepEqual(refreshed, ['after Rebuild'], 'working copies are still refreshed after a Rebuild that skipped everything');
});

test('Rebuild compiles the host and plugins when they are outdated or missing', async t => {
  const f = await components(t); nativeFreshness(f, true);
  const outdated = await rebuild(f);
  assert.equal(f.counts().nativeBuilds, 1); assert.ok(!outdated.lines.includes('Host and plugins are current: skipped.'));
  assert.ok(outdated.lines.some(line => line.includes('compile the host')));
  // The real check: a host source without a built host is missing output.
  delete (f.server.panel as unknown as { nativeRebuildNeeded?: unknown }).nativeRebuildNeeded;
  await fs.mkdir(path.join(f.core, 'native/host'), { recursive: true });
  await fs.writeFile(path.join(f.core, 'native/host/CMakeLists.txt'), 'project(fixture)');
  await rebuild(f);
  assert.equal(f.counts().nativeBuilds, 2);
});

test('Rebuild after a component change rebuilds components and skips the current native step', async t => {
  const f = await components(t); nativeFreshness(f, false); await f.change();
  const before = f.counts(), done = await rebuild(f);
  assert.ok(f.counts().installs > before.installs); assert.equal(f.counts().nativeBuilds, 0);
  assert.ok(done.lines.includes('Host and plugins are current: skipped.'));
  assert.ok(!done.lines.includes('Application components are current: skipped.'));
  assert.equal(f.server.panel.publishers.found[0]!.publisher.label, 'after');
});

test('Rebuild runs a plugin contribution that is not current while the current host and plugins stay skipped', async t => {
  const f = await components(t); nativeFreshness(f, false);
  let stale = ['camera: Native bridge is not built.']; const asked: string[] = [], options: unknown[] = [];
  f.server.panel.rebuildDeps.staleContributions = async () => { asked.push('asked'); return stale; };
  f.server.panel.rebuildDeps.rebuildNative = async (_core, _workspace, _ctx, option) => { options.push(option); stale = []; return {} as never; };
  const done = await rebuild(f);
  assert.deepEqual(options, [{ cmake: 'checked', generator: 'checked', contributionsOnly: true }], 'only the contributions run, with checked tools');
  assert.ok(done.lines.includes('Host and plugins are current: skipped.'));
  assert.ok(done.lines.includes('Rebuild: prepare plugin contributions…'));
  assert.ok(!done.lines.some(line => line.includes('compile the host')));
  // Current contributions: nothing runs, the skipped line stays.
  const again = await rebuild(f);
  assert.equal(options.length, 1); assert.ok(again.lines.includes('Host and plugins are current: skipped.'));
  // A stale host is compiled whole, contributions included, without asking them first.
  nativeFreshness(f, true); stale = ['camera: Native bridge is not built.']; asked.length = 0;
  await rebuild(f);
  assert.deepEqual(options.at(-1), { cmake: 'checked', generator: 'checked' }); assert.equal(asked.length, 0);
  // Run keeps its own check: contributions are Rebuild's, never a reason for Run to compile.
  nativeFreshness(f, false);
  const project = path.join(f.user, 'projects/unsorted/demo'); await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Demo', kind: 'app', entry: 'dist' }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<html><head></head><body>demo</body></html>');
  const run = await runSettingsClient(f.server.url).act('demo', 'run', { mode: 'built' }).then(reply => ({ status: reply.status, body: reply.json }));
  assert.ok(run.status < 300, JSON.stringify(run.body));
  await Promise.all(f.server.panel.jobs.list().map(job => f.server.panel.jobs.wait(job)));
  assert.equal(asked.length, 0); assert.equal(options.length, 2, "Run compiled nothing");
});

test('Rebuild all prepares components and compiles the host and plugins although everything is current', async t => {
  const f = await components(t); nativeFreshness(f, false);
  const before = f.counts(), first = (await embeddedServiceReadiness(f.core, f.user));
  assert.equal(first.needsBuild, false);
  const done = await rebuild(f, { all: true });
  assert.ok(f.counts().installs > before.installs, 'components are built again'); assert.equal(f.counts().nativeBuilds, 1);
  assert.ok(!done.lines.some(line => /: skipped\.$/.test(line)), 'Rebuild all skips nothing');
  // Asked for: "make all jobs start from capital for consistency".
  assert.equal(done.kind, 'host-rebuild'); assert.equal(done.title, 'Rebuild');
  assert.notEqual((await embeddedServiceRuntime(f.core, f.user)).root, f.first.runtime, 'a new component generation');
  for (const body of [{ all: 'yes' }, { all: 1 }]) assert.equal((await f.request('/api/host/rebuild', 'POST', body)).status, 400);
  // Plain Rebuild after it has nothing left to do.
  const after = f.counts(); await rebuild(f, { all: false });
  assert.deepEqual(f.counts(), after);
});

// XRBU-10: a recorded complete build whose build/embedded folder was deleted showed a raw ENOENT on Install and Rebuild.
test('a recorded runtime that no longer exists needs a build instead of failing readiness', async t => {
  const f = await components(t);
  await fs.rm(path.join(f.user, 'build', 'embedded'), { recursive: true });
  const state = await embeddedServiceReadiness(f.core, f.user);
  assert.deepEqual({ installed: state.installed, needsBuild: state.needsBuild, root: state.root }, { installed: true, needsBuild: true, root: null });
});

test('Install is admitted while plugin services are pending, and Rebuild then restores a deleted runtime', async t => {
  const f = await components(t);
  await fs.rm(path.join(f.user, 'build', 'embedded'), { recursive: true });
  const restarted = createServer({ repo: f.core, workspace: f.user, port: await freePort() });
  t.after(() => restarted.close());
  await restarted.panel.loadInitialServices();
  restarted.panel.desktopSetup.isBusy = async () => false;
  restarted.panel.rebuildDeps.setupServices = (c, w, job) => setupEmbeddedServices(c, w, { ...f.ctx, line: job.line });
  restarted.panel.rebuildDeps.rebuildNative = async () => ({}) as never;
  const status = { revision: 'r1', steps: [{ action: 'native-deps', state: 'missing' }], canBuild: false, busy: false, supported: true };
  restarted.panel.desktopSetup.check = async () => status as never;
  restarted.panel.desktopSetup.install = async () => ({ restartRequired: false, status } as never);
  await new Promise<void>(resolve => restarted.server.listen(restarted.port, '127.0.0.1', resolve));
  const post = async (route: string, body?: unknown) => {
    const response = await fetch(new URL(route, restarted.url), { method: 'POST', headers: { origin: new URL(restarted.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
    return { status: response.status, body: await response.json() as any };
  };
  const install = await post('/api/host/setup', { action: 'native-deps', revision: 'r1', confirm: true });
  assert.equal(install.status, 202, JSON.stringify(install.body));
  await restarted.panel.jobs.wait(restarted.panel.jobs.get(install.body.id)!);
  const rebuild = await post('/api/host/rebuild');
  assert.equal(rebuild.status, 202, JSON.stringify(rebuild.body));
  const done = await restarted.panel.jobs.wait(restarted.panel.jobs.get(rebuild.body.id)!);
  assert.equal(done.state, 'done', done.lines.join('\n'));
  assert.equal((await embeddedServiceReadiness(f.core, f.user)).needsBuild, false);
});

test('Build, Publish and Run asked for during a held Rebuild never reach the old plugin code, and run on the new one once it commits', { timeout: 180000 }, async t => {
  const calls = () => ((globalThis as { xrbCalls?: string[] }).xrbCalls ??= []);
  t.after(() => { delete (globalThis as { xrbCalls?: string[] }).xrbCalls; });
  const note = (label: string, what: string) => `(globalThis.xrbCalls??=[]).push('${label}:${what}');`;
  const publisher = (label: string) => `${note(label, 'load')}export const publisher={name:'demo',label:${JSON.stringify(label)},origin:'https://example.test',validate:()=>[],status:async()=>({state:'unpublished',selectedUrl:''}),publish:async()=>{${note(label, 'publish')}return {};},unpublish:async()=>({})};`;
  let release!: () => void, entered!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  const preparing = new Promise<void>(resolve => { entered = resolve; });
  let f: Awaited<ReturnType<typeof components>> | undefined;
  t.after(async () => { release(); if (f) await Promise.all(f.server.panel.jobs.active().map(job => f!.server.panel.jobs.wait(job))).catch(() => {}); });
  f = await components(t, { publisher });
  const project = path.join(f.user, 'projects/unsorted/demo');
  await fs.mkdir(path.join(project, 'dist'), { recursive: true });
  await fs.writeFile(path.join(project, 'xrb-project.json'), JSON.stringify({ name: 'Demo', kind: 'app', entry: 'dist', target: 'webxr', platform: 'demo-pack', publication: { enabled: true, publisher: 'demo', id: '11111111-1111-4111-8111-111111111111', slug: 'sample' } }));
  await fs.writeFile(path.join(project, 'dist/index.html'), '<html><head></head><body>demo</body></html>');
  const plain = path.join(f.user, 'projects/unsorted/plain');
  await fs.mkdir(path.join(plain, 'dist'), { recursive: true });
  await fs.writeFile(path.join(plain, 'xrb-project.json'), JSON.stringify({ name: 'Plain', kind: 'app', entry: 'dist' }));
  await fs.writeFile(path.join(plain, 'dist/index.html'), '<html><head></head><body>plain</body></html>');
  await f.write('embedded/plugins/demo/packager.mjs', `import fs from 'node:fs/promises';import path from 'node:path';export const packager={name:'demo-pack',target:'webxr',standalone:true,identityFields:[],validate:()=>[],async build(o){${note('after', 'build')}await fs.mkdir(o.out,{recursive:true});const file=path.join(o.out,'fixture.zip');await fs.writeFile(file,'fake-package');return {file,sizeBytes:12};}};`);
  await f.change(publisher('after'));
  calls().length = 0;
  const receipt = async (route: string, id = 'demo') => (await (await fetch(new URL(`/api/projects/${id}/${route}`, f!.server.url))).json() as any).receipt;
  const runReceipt = await receipt('portable-run'), buildReceipt = await receipt('portable-run/build'), plainReceipt = await receipt('portable-run', 'plain');
  const post = async (route: string, body: object, id = 'demo') => {
    const response = await fetch(new URL(`/api/projects/${id}/${route}`, f!.server.url), { method: 'POST', headers: { origin: new URL(f!.server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, json: await response.json() as any };
  };
  // Out of date with no rebuild running: Publish refuses on the real route and nothing of either copy runs.
  // Build is not asked here, because it starts the rebuild this test needs to hold.
  const refusedPublish = await post('publish', { receipt: runReceipt });
  assert.equal(refusedPublish.status, 409);
  assert.equal(refusedPublish.json.details?.needsRebuild, true);
  assert.deepEqual(calls(), []);
  const real = f.server.panel.rebuildDeps.setupServices;
  f.server.panel.rebuildDeps.setupServices = async (...args) => { entered(); await held; return real(...args); };
  const rebuild = await f.request('/api/host/rebuild'); assert.equal(rebuild.status, 202);
  await preparing;
  const build = await post('package', { receipt: buildReceipt });
  const publish = await post('publish', { receipt: runReceipt });
  let runAnswered = false;
  const run = post('run', { receipt: plainReceipt, mode: 'built' }, 'plain').then(answer => { runAnswered = true; return answer; });
  assert.deepEqual([build.status, publish.status], [409, 409], 'Build and Publish are refused while the replacement is being prepared');
  assert.match(build.json.error, /Plugin services are changing/);
  assert.equal(publish.json.details?.needsRebuild, true);
  await new Promise(resolve => setTimeout(resolve, 1500));
  assert.equal(runAnswered, false, 'Run waits for the rebuild instead of answering from the old copy');
  assert.deepEqual(calls(), [], 'no packager, publisher or launch ran against the old or half-built copy');
  assert.equal(f.counts().launches, 0);
  release();
  const done = await f.server.panel.jobs.wait(f.server.panel.jobs.get(rebuild.body.id)!);
  assert.equal(done.state, 'done', done.lines.join('\n'));
  const ran = await run;
  assert.ok([200, 202].includes(ran.status), JSON.stringify(ran.json));
  for (const job of f.server.panel.jobs.list()) assert.equal((await f.server.panel.jobs.wait(job)).state, 'done');
  assert.equal(f.counts().launches, 1, 'the waiting Run started once, after the new copy committed');
  const client = runSettingsClient(f.server.url);
  const built = await client.act('demo', 'package', {});
  assert.equal(built.status, 202, JSON.stringify(built.json));
  assert.equal((await f.server.panel.jobs.wait(f.server.panel.jobs.get(built.json.id)!)).state, 'done');
  assert.ok(calls().includes('after:build'), 'Build ran the rebuilt packager');
  const published = await client.act('demo', 'publish', {});
  assert.equal(published.status, 202, JSON.stringify(published.json));
  assert.equal((await f.server.panel.jobs.wait(f.server.panel.jobs.get(published.json.id)!)).state, 'done');
  assert.ok(calls().includes('after:publish') && !calls().includes('before:publish'), `Publish ran only on the rebuilt copy: ${calls().join(', ')}`);
});
