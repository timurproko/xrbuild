// The packager contract with a fake packager plugin: discovery, fields, validation, the build job,
// and "packaging unavailable" when no plugin packages for the project's platform.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { peFixture } from './pe.fixture.ts';
import { parse, stringify } from 'yaml';
import { platformSource } from './helpers/platform-source.ts';
import { EventHub } from '../src/http.ts';
import { Panel } from '../src/panel.ts';
import { discoverPackagers, platformsFor, targetOf, validSetupStatus } from '../src/packagers.ts';
import { savePluginPrefs } from '../src/plugin-manager.ts';
import { buildTargetOf, discoverAll, ManifestConflictError, saveManifest, validateManifest } from '../src/projects.ts';
import { describeProject } from '../src/server.ts';
import { readHandsState, saveHandsState } from '../src/hands-state.ts';
import { withReceipt } from './run-settings.client.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

const FAKE_PACKAGER = `
import fs from 'node:fs/promises';
import path from 'node:path';
export const packager = {
  name: 'fake',
  artifact: {
    plan(input) { return { version: 1, paths: Object.fromEntries(Object.keys(input.built.files).filter(n => input.project.embed !== false || !n.startsWith('app/')).map(n => [n,n])) }; },
    async inspect(file, visit) {
      const container = JSON.parse(await fs.readFile(file, 'utf8'));
      for (const [name, encoded] of Object.entries(container.payload)) await visit(name, (async function* () { yield Buffer.from(encoded, 'base64'); })());
    },
  },
  identityFields: [
    { key: 'code', label: 'Code', kind: 'text', required: true },
    { key: 'version', label: 'Version', kind: 'version', required: true },
  ],
  validate(identity) {
    return identity.code ? [] : [{ field: 'code', message: 'code is required' }];
  },
  async build(o) {
    o.log('fake build ' + o.identity.code);
    await fs.mkdir(o.out, { recursive: true });
    const file = path.join(o.out, o.identity.code + '.pkg');
    const payload = Object.fromEntries(await Promise.all(Object.keys(o.stagedTree.files).filter(n => o.embed !== false || !n.startsWith('app/')).map(async name => [name, (await fs.readFile(path.join(o.stagedTree.root, name))).toString('base64')])));
    await fs.writeFile(file, JSON.stringify({ payload, identity: o.identity, plugins: o.plugins, from: path.basename(path.dirname(o.pluginDirs[o.plugins[0]])), shipped: await fs.readdir(o.pluginDirs[o.plugins[0]]), selection: o.selection, projectName: o.projectName, config: o.config, ...(o.config?.debug ? { debugFiles: await fs.readdir(path.join(o.app, path.dirname(o.config.debug.module))) } : {}), app: path.basename(o.app) }));
    return { file, sizeBytes: (await fs.stat(file)).size };
  },
};
`;

// A packager for WebXR headset apps: it gets the web app, icon and identity, never a host or plugins.
const HEADSET_PACKAGER = `
import fs from 'node:fs/promises';
import path from 'node:path';
export const packager = {
  name: 'headset',
  target: 'webxr',
  identityFields: [{ key: 'id', label: 'App id', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
  validate: () => [],
  async build(o) {
    await fs.mkdir(o.out, { recursive: true });
    const file = path.join(o.out, o.identity.id + '.app');
    await fs.writeFile(file, JSON.stringify({ identity: o.identity, runtimeDir: o.runtimeDir, plugins: o.plugins, hasPluginDirs: 'pluginDirs' in o, app: path.basename(o.app), platform: o.selection.platform, embed: o.embed, launchUrl: o.launchUrl }));
    return { file, sizeBytes: (await fs.stat(file)).size };
  },
};
`;

/** `repo`: the workspace (projects, plugins with their bin/); `core`: the host build. */
async function fixture(t: TestContext, withPackager: boolean, withPluginBuild = true) {
  // Registered with the test before any write, so an early failure still removes them (unless keep was requested).
  const repo = await temporaryDirectory(t, { prefix: 'panel-packager' });
  const core = await temporaryDirectory(t, { prefix: 'panel-packager-core' });
  const w = async (rel: string, data: string | Buffer, base = repo) => {
    await fs.mkdir(path.dirname(path.join(base, rel)), { recursive: true });
    await fs.writeFile(path.join(base, rel), data);
  };
  if (withPackager) {
    await w('plugins/platform-fake/xrb-plugin.json', JSON.stringify({ title: 'Fake Platform', type: 'platform', version: '0.1.0' }));
    await w('plugins/platform-fake/packager/package.json', JSON.stringify({ name: 'fake-packager', xrBuild: { packager: './src/packager.mjs' } }));
    await w('plugins/platform-fake/packager/src/packager.mjs', FAKE_PACKAGER);
    await w('plugins/headset/xrb-plugin.json', JSON.stringify({ title: 'Headset', type: 'platform', version: '0.1.0' }));
    await w('plugins/headset/package.json', JSON.stringify({ name: 'headset-packager', xrBuild: { packager: './packager.mjs', publisher: './publisher.mjs' } }));
    await w('plugins/headset/packager.mjs', HEADSET_PACKAGER);
    await w('plugins/headset/publisher.mjs', "export const publisher = { name: 'fixture', origin: 'https://example.test', routePrefix: 'apps', validate: () => [], status: async () => ({ state: 'unpublished' }), publish: async () => ({}), unpublish: async () => ({}) };");
  }
  const headsetApp = (target: string | undefined) => JSON.stringify({ name: 'Glasses', kind: 'app', entry: 'dist', target, platform: 'headset', plugins: { headset: { id: 'glasses', version: '0.2.0' } }, publication: { enabled: true, publisher: 'fixture', id: '11111111-1111-4111-8111-111111111111', slug: 'glasses' } });
  await w('projects/Apps/glasses/xrb-project.json', headsetApp('webxr'));
  await w('projects/Apps/glasses/dist/index.html', 'glasses');
  await w('projects/Apps/hostglasses/xrb-project.json', headsetApp(undefined));
  await w('projects/Apps/hostglasses/dist/index.html', 'glasses');
  await w('plugins/broken/xrb-plugin.json', JSON.stringify({ title: 'Broken', type: 'plugin', version: '0.1.0' }));
  await w('plugins/broken/package.json', JSON.stringify({ xrBuild: { packager: './missing.mjs' } }));
  const app = (code: string) => JSON.stringify({ name: 'Demo', kind: 'app', entry: 'dist', input: 'none', display: 'desktop', platform: 'fake', plugins: { fake: { code, version: '1.0.0' } } });
  await w('projects/Apps/demo/xrb-project.json', app('D1'));
  await w('projects/Apps/demo/dist/index.html', 'demo');
  await w('projects/Apps/nocode/xrb-project.json', app(''));
  await w('projects/Apps/nocode/dist/index.html', 'demo');
  await w('projects/Apps/solo/xrb-project.json', JSON.stringify({ name: 'Solo', kind: 'app', platform: '' }));
  await w('native/host/build/Release/app-host.exe', 'exe', core);
  if (withPluginBuild) await w('plugins/platform-fake/bin/app_platform_fake.dll', peFixture());
  const panel = new Panel(core, repo, new EventHub());
  // Stopped before the fixture folders are removed, on success, failure and cancellation alike.
  onTeardown(t, () => panel.dispose());
  // The host would report the plugin's name and DLL (`--list-plugins`); the fixture has no real host.
  panel.plugins.pluginDirs = async () => (withPluginBuild ? { fake: path.join(repo, 'plugins', 'platform-fake', 'bin') } : {});
  panel.awaitPublicationStatus = true;
  // The fixture's Headset packager stands for the bundled one, the only owner of the Headset settings.
  const loadPackagers = panel.loadPackagers.bind(panel);
  panel.loadPackagers = async () => { await loadPackagers(); for (const found of panel.packagers.found) if (found.packager.name === 'headset') Object.assign(found, { run: HEADSET_DECLARATION, plugin: { key: 'bundled:platform-headset' } }); };
  await panel.loadPackagers();
  await panel.loadPublishers();
  const projects = Object.fromEntries((await discoverAll(repo)).map((p) => [p.id, p]));
  // A Build takes its settings from the saved app, so what a test sets on the project in memory is saved first.
  const packageBuild = panel.packageBuild.bind(panel);
  panel.packageBuild = async (project, body) => {
    const file = path.join(project.dir, 'xrb-project.json'), manifest = JSON.stringify(project.manifest);
    if (await fs.access(file).then(() => true, () => false) && JSON.stringify(JSON.parse(await fs.readFile(file, 'utf8'))) !== manifest) await fs.writeFile(file, manifest);
    return packageBuild(project, body);
  };
  return { repo, core, panel, projects };
}

test('optional setup status validates states, reasons and HTTPS terms', () => {
  assert.equal(validSetupStatus({ state: 'ready' }), true);
  assert.equal(validSetupStatus({ state: 'setup-required', reason: 'missing tools', termsUrl: 'https://example.test/terms' }), true);
  for (const value of [{ state: 'pending' }, { state: 'ready', termsUrl: 'https://example.test' },
    { state: 'setup-required', termsUrl: 'javascript:alert(1)' }, { state: 'setup-required', reason: 42 }]) {
    assert.equal(validSetupStatus(value), false);
  }
});

test('setup checklist steps validate ids, states, installable flags and per-step HTTPS licenses', () => {
  const step = { id: 'jdk', label: 'Java JDK', state: 'missing', installable: true, termsUrl: 'https://example.test/license', detail: 'about 190 MB' };
  assert.equal(validSetupStatus({ state: 'setup-required', steps: [step, { id: 'gradle', label: 'Gradle', state: 'ready' }] }), true);
  for (const steps of [[{ ...step, id: 'Bad Id' }], [{ ...step, state: 'installing' }], [{ ...step, installable: 'yes' }],
    [{ ...step, termsUrl: 'http://example.test/license' }], [step, step], 'jdk', Array.from({ length: 13 }, (_, i) => ({ ...step, id: `s${i}` }))]) {
    assert.equal(validSetupStatus({ state: 'setup-required', steps }), false);
  }
});

test('setup requires a read-only status hook; old packagers stay discoverable', async t => {
  const { repo, core, panel, projects } = await fixture(t, true);
  assert.deepEqual(await panel.packageSetupStatus(projects.glasses), { state: 'ready' });
  assert.equal(panel.packagingOf(projects.glasses.manifest).setupSupported, false);
  await assert.rejects(panel.packageSetup(projects.glasses, false), /does not offer setup/);
  const dir = path.join(repo, 'plugins', 'broken-setup');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Broken Setup', type: 'platform', version: '0.1.0' }));
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ xrBuild: { packager: './packager.mjs' } }));
  await fs.writeFile(path.join(dir, 'packager.mjs'), "export const packager={name:'broken-setup',identityFields:[],validate(){return []},async build(){return {}},async setup(){}};");
  const result = await discoverPackagers(core, repo);
  assert.ok(result.problems.some((problem) => problem.includes('broken-setup')));
  assert.ok(result.found.some(({ packager }) => packager.name === 'headset' && !packager.setup));
});

test('selected package identity reaches setup status and blocks Build before pipeline staging', async t => {
  const { repo, core, panel, projects } = await fixture(t, true);
  const found = panel.packagers.found.find(item => item.packager.name === 'fake')!;
  const identities: Array<Readonly<Record<string, string>>> = [];
  found.packager = { ...found.packager,
    identityFields: [{ key: 'id', label: 'ID', kind: 'text', required: true, hidden: true, deriveStyle: 'filename', followsTitle: true }, { key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
    validate: () => [], setup: async () => {},
    async setupStatus(options) {
      assert.ok(options); assert.ok(Object.isFrozen(options.identity));
      identities.push(options.identity);
      return { state: 'setup-required', reason: `Signing is not set up for ${options.identity.id}. Provision the existing identity manually.`,
        steps: [{ id: 'signing', label: 'App signing identity', state: 'missing', installable: false }] };
    },
    async build() { assert.fail('an incomplete identity must not reach the pipeline target'); },
  };
  const project = projects.demo;
  project.manifest = { ...project.manifest!, plugins: { fake: { id: 'stale-id', title: 'Package Title', version: '1.0.0' } } };
  const status = await panel.packageSetupStatus(project);
  assert.equal(status.state, 'setup-required');
  assert.equal(status.steps![0].id, 'signing');
  assert.deepEqual(identities[0], { id: 'Package Title', title: 'Package Title', version: '1.0.0' });
  await assert.rejects(panel.packageBuild(project, {}), /Signing is not set up for Package Title/);
  await assert.rejects(panel.packageSetup(project, false, 'signing'), /this setup step cannot be installed/);
  assert.equal(panel.jobs.list().length, 0, 'no resolve, stage, verify, target or key-install job is admitted');
  assert.deepEqual(identities.at(-1), identities[0], 'status and Build use the same derived identity');
  await assert.rejects(fs.access(path.join(repo, 'builds')));
});

test('explicit Build preparation receives frozen identity and stops failure or cancellation before staging', async t => {
  const { repo, core, panel, projects } = await fixture(t, true);
  const found = panel.packagers.found.find(item => item.packager.name === 'headset')!;
  let calls = 0;
  found.packager = { ...found.packager, async prepareBuild({ identity, log, signal }) {
    calls++; assert.ok(Object.isFrozen(identity)); assert.equal(identity.id, 'glasses'); assert.equal(identity.version, '0.2.0');
    assert.ok(signal); assert.equal(signal.aborted, false);
    await assert.rejects(fs.access(path.join(repo, 'build/package-inputs')));
    log('synthetic identity preparation'); throw Error('preserve invalid synthetic identity');
  }, async build() { assert.fail('refused preparation must not enter the target'); } };
  assert.deepEqual(await panel.packageSetupStatus(projects.glasses), { state: 'ready' }); assert.equal(calls, 0);
  const job = await panel.packageBuild(projects.glasses, {});
  const result = await finished(panel, job.id); assert.equal(result.state, 'failed'); assert.equal(calls, 1);
  assert.match(result.error!, /preserve invalid synthetic identity/);
  assert.ok(result.lines.some(line => line.includes('synthetic identity preparation')));
  await assert.rejects(fs.access(path.join(repo, 'build/package-inputs')));
  await assert.rejects(fs.access(path.join(repo, 'builds')));
  let entered!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  found.packager.prepareBuild = async ({ signal }) => {
    entered(); await new Promise<void>(resolve => { signal!.addEventListener('abort', () => resolve(), { once: true }); });
  };
  const cancelled = await panel.packageBuild(projects.glasses, {}); await started; panel.jobs.cancel(cancelled.id);
  for (let i = 0; i < 100 && !['cancelled', 'failed'].includes(panel.jobs.get(cancelled.id)!.state); i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(['cancelled', 'failed'].includes(panel.jobs.get(cancelled.id)!.state));
  await assert.rejects(fs.access(path.join(repo, 'build/package-inputs')));
});

async function finished(panel: Panel, id: number) {
  const job = panel.jobs.get(id);
  assert.ok(job, `Job ${id} is missing`);
  // Wait for the actual terminal event so slow filesystem work doesn't race fixture teardown.
  const watchdog = new AbortController();
  try {
    return await Promise.race([panel.jobs.wait(job), delay(30_000, undefined, { signal: watchdog.signal }).then(() => {
      throw new Error(`Job ${id} (${job.title}) still ${job.state} after 30 seconds\n${job.lines.slice(-12).join('\n')}`);
    })]);
  } finally { watchdog.abort(); }
}

test('discovery: packagers declared in package.json#xrBuild.packager; broken ones reported, not fatal', async t => {
  const { repo, core } = await fixture(t, true);
  const d = await discoverPackagers(core, repo);
  assert.deepEqual(d.found.map((f) => f.packager.name).sort(), ['fake', 'headset']);
  assert.equal(d.problems.length, 1);
  assert.match(d.problems[0], /plugins[\\/]broken/);
});

test('panel supplies effective source to a source-requesting platform target without exposing author paths', async t => {
  const { repo, core, panel, projects } = await fixture(t, true);
  const source = await platformSource(repo);
  await fs.rename(path.join(projects.glasses.dir, 'xrb-project.json'), path.join(projects.glasses.dir, 'app.json'));
  const project = (await discoverAll(repo)).find(item => item.id === 'glasses')!;
  await fs.cp(source.sourceDir, project.dir, { recursive: true });
  await fs.writeFile(path.join(repo, 'package.json'), JSON.stringify({ private: true, packageManager: 'pnpm@9.15.9' }));
  const lock = parse(await fs.readFile(path.join(source.dependencyRoot, 'pnpm-lock.yaml'), 'utf8'));
  const relative = path.relative(repo, project.dir).split(path.sep).join('/');
  lock.importers = Object.fromEntries(Object.entries(lock.importers).map(([key, value]) => [key === 'app' ? relative : key.startsWith('app/') ? relative + key.slice(3) : key, value]));
  await fs.writeFile(path.join(repo, 'pnpm-lock.yaml'), stringify(lock));
  // The lockfile only feeds source export here; the fixture never installs it. Build refuses stale workspace packages
  // (preparation list), so this source-export test treats them as installed, as after Rebuild.
  (panel as unknown as { workspacePackagesStale: () => Promise<boolean> }).workspacePackagesStale = async () => false;
  const found = panel.packagers.found.find(item => item.packager.name === 'headset')!;
  found.packager = { ...found.packager, needs: { built: true, source: true }, async build(o) {
    assert.equal('sourceDir' in o.source!, false); assert.equal('app' in o, false);
    assert.equal(await fs.readFile(path.join(o.source!.root, 'src/main.js'), 'utf8'), 'export const value = 42;');
    assert.ok(o.source!.files['vendor/runtime/src/index.js']); assert.ok(o.source!.files[`${o.source!.name}.cmd`] && o.source!.name !== 'app');
    await fs.mkdir(o.out, { recursive: true }); const file = path.join(o.out, 'source-requested.app');
    await fs.writeFile(file, JSON.stringify({ files: Object.keys(o.source!.files), title: o.project.projectName }));
    return { file, sizeBytes: (await fs.stat(file)).size };
  } };
  const job = await panel.packageBuild(project, {}), done = await finished(panel, job.id);
  assert.equal(done.state, 'done', JSON.stringify(done));
  const metadata = JSON.parse(await fs.readFile((done.result as { zip: string }).zip, 'utf8'));
  assert.equal(metadata.title, 'Glasses'); assert.ok(metadata.files.includes('pnpm-lock.yaml'));
});

test('the project shows the packager fields and its validation', async t => {
  const { repo, panel, projects } = await fixture(t, true);
  const demo = await describeProject(repo, projects['demo'], panel);
  assert.equal(demo.packaging.available, true);
  assert.equal(demo.packaging.packager, 'fake');
  assert.deepEqual(demo.packaging.fields.map((f) => f.key), ['code', 'version']);
  assert.deepEqual(demo.packaging.errors, []);
  assert.equal(demo.packagingChoices['host:fake'].packager, 'fake');
  assert.equal(demo.packagingChoices['webxr:headset'].packager, 'headset');
  assert.equal(demo.packagingChoices['webxr:'].available, false);
  const bad = await describeProject(repo, projects['nocode'], panel);
  assert.deepEqual(bad.packaging.errors, [{ field: 'plugins.fake.code', message: 'code is required' }]);
  await assert.rejects(panel.packageBuild(projects['nocode'], {}), /code is required/);
  // The panel itself checks only the generic part of the identity.
  assert.deepEqual(validateManifest({ name: 'X', kind: 'app', platform: 'fake', plugins: { fake: { code: 'x', version: 'v1' } } }, repo).map((e) => e.field), ['plugins.fake.version']);
});

test('the build job runs the packager with the app, identity, selection and the selected plugins', async t => {
  const { repo, panel, projects } = await fixture(t, true);
  const job = await panel.packageBuild(projects['demo'], {});
  const done = await finished(panel, job.id);
  assert.equal(done.state, 'done', done.error ?? '');
  // Each version publishes into its own folder: builds/<channel>/<version>/<file>.
  assert.equal((done.result as { zip: string }).zip, path.join(repo, 'builds', 'fake', '1.0.0', 'D1.pkg'));
  const out = JSON.parse(await fs.readFile(path.join(repo, 'builds', 'fake', '1.0.0', 'D1.pkg'), 'utf8'));
  const { payload, ...metadata } = out;
  assert.deepEqual(JSON.parse(Buffer.from(payload['config.json'], 'base64').toString()), out.config);
  assert.deepEqual(Buffer.from(payload['plugins/fake/app_platform_fake.dll'], 'base64'), peFixture());
  assert.equal(Buffer.from(payload['runtime/app-host.exe'], 'base64').toString(), 'exe');
  assert.ok(payload['app/index.html']); assert.ok(payload['runtime/closure-summary.json']);
  assert.deepEqual(metadata, {
    identity: { code: 'D1', version: '1.0.0' }, plugins: ['fake'], from: 'plugins', shipped: ['app_platform_fake.dll'],
    selection: { input: 'none', inputs: ['mouse', 'keyboard'], display: 'desktop', platform: 'fake' }, projectName: 'Demo',
    config: { handProfile: { version: 1, offsetMm: { x: 0, y: 0, z: 0 }, sizeFactor: 1, appearance: {} }, input: 'none', inputs: ['mouse', 'keyboard'], display: 'desktop', platform: 'fake', plugins: { fake: { code: 'D1', version: '1.0.0' }, desktop: { fullscreen: false } }, appVersion: '1.0.0', dataFolder: 'Apps' }, app: 'app',
  });
  const m = JSON.parse(await fs.readFile(path.join(repo, 'projects/Apps/demo/xrb-project.json'), 'utf8'));
  assert.deepEqual(m.plugins.fake, { code: 'D1', version: '1.0.1', lastPackaged: '1.0.0' }, 'version raised after the package');
});

for (const domain of [undefined, 'Example Company']) {
  test(`approved Windows package Build freezes ${domain ? 'assigned' : 'unassigned'} storage identity`, async t => {
    const { panel, projects } = await fixture(t, true);
    const fake = panel.packagers.found.find(item => item.packager.name === 'fake')!;
    fake.packager.identityFields = [
      { key: 'code', label: 'Code', kind: 'text', required: true },
      { key: 'id', label: 'Package ID', kind: 'text', required: true },
      { key: 'version', label: 'Version', kind: 'version', required: true },
    ];
    const project = projects.demo;
    project.manifest = { ...project.manifest!, ...(domain ? { domain } : {}), plugins: { fake: { code: 'D1', id: 'Showroom', version: '1.0.0' } } };
    const done = await finished(panel, (await panel.packageBuild(project, {})).id);
    assert.equal(done.state, 'done', done.error ?? '');
    const artifact = JSON.parse(await fs.readFile((done.result as { zip: string }).zip, 'utf8'));
    const config = JSON.parse(Buffer.from(artifact.payload['config.json'], 'base64').toString());
    assert.deepEqual(config.packageStorage, { version: 1, domain: domain ?? null, packageId: 'Showroom' });
    assert.equal('dataFolder' in config, false);
  });
}

test('captain decision rejects Cyrillic and overlong Windows package titles or identifiers at Build', async t => {
  const { panel, projects } = await fixture(t, true);
  const fake = panel.packagers.found.find(item => item.packager.name === 'fake')!;
  fake.packager.identityFields = [
    { key: 'code', label: 'Code', kind: 'text', required: true },
    { key: 'id', label: 'Package ID', kind: 'text', required: true },
    { key: 'title', label: 'Title', kind: 'text', required: true },
    { key: 'version', label: 'Version', kind: 'version', required: true },
  ];
  const project = projects.demo;
  for (const [title, id] of [['Шоурум', 'Showroom'], ['Showroom', 'Шоурум'], ['A'.repeat(65), 'Showroom'], ['Showroom', 'A'.repeat(65)]]) {
    project.manifest = { ...project.manifest!, plugins: { fake: { code: 'D1', id, title, version: '1.0.0' } } };
    await assert.rejects(panel.packageBuild(project, {}), (error: any) => error.status === 400 && /Package title/.test(error.message));
  }
});

test('captain decision rejects a Cyrillic Domain at package Build', async t => {
  const { panel, projects } = await fixture(t, true);
  const fake = panel.packagers.found.find(item => item.packager.name === 'fake')!;
  fake.packager.identityFields = [
    { key: 'code', label: 'Code', kind: 'text', required: true },
    { key: 'id', label: 'Package ID', kind: 'text', required: true },
    { key: 'version', label: 'Version', kind: 'version', required: true },
  ];
  const project = projects.demo;
  project.manifest = { ...project.manifest!, domain: 'Америя', plugins: { fake: { code: 'D1', id: 'Showroom', version: '1.0.0' } } };
  await assert.rejects(panel.packageBuild(project, {}), /Domain.*Cyrillic/);
});

test('a package opens fullscreen when its platform fixes it, else as chosen for that platform, windowed by default', async t => {
  const { repo, panel, projects } = await fixture(t, true);
  const fake = panel.packagers.found.find((f) => f.packager.name === 'fake')!, original = fake.packager.build;
  const configs: any[] = [];
  fake.packager = { ...fake.packager, build: async (o: any) => { configs.push(o.config); return original(o); } };
  const project = projects['demo'], file = path.join(repo, 'projects/Apps/demo/xrb-project.json');
  const build = async (settings: Record<string, string>, fixed: boolean) => {
    fake.packager.fullscreen = fixed;
    // The fixture names every build D1.pkg: each version keeps its own in its version folder, nothing is removed.
    const manifest = { ...JSON.parse(await fs.readFile(file, 'utf8')), plugins: { fake: { code: 'D1', version: `1.0.${configs.length}`, ...settings }, desktop: { monitor: 1 } } };
    await fs.writeFile(file, JSON.stringify(manifest)); project.manifest = manifest as any;
    const done = await finished(panel, (await panel.packageBuild(project, {})).id);
    assert.equal(done.state, 'done', done.error ?? '');
    return configs.at(-1).plugins.desktop;
  };
  assert.deepEqual(await build({}, false), { fullscreen: false }, 'windowed by default, without a screen of this machine');
  assert.deepEqual(await build({ fullscreen: 'true' }, false), { fullscreen: true }, 'Fullscreen chosen for the platform');
  assert.deepEqual(await build({}, true), { fullscreen: true }, 'a platform that fixes fullscreen');
  assert.equal(panel.packagingOf(project.manifest).fullscreen, true, 'the panel says the platform fixes it');
});

test('an ID that follows the title is derived from the package title at every build, not kept from an earlier one', async t => {
  const { repo, panel, projects } = await fixture(t, true);
  const built: Array<Record<string, string>> = [];
  const fake = panel.packagers.found.find((f) => f.packager.name === 'fake')!, original = fake.packager.build;
  fake.packager = { ...fake.packager, identityFields: [{ key: 'id', label: 'ID', kind: 'text', required: true, hidden: true, deriveStyle: 'filename', followsTitle: true }, { key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
    validate: () => [], build: async (o: any) => { built.push({ ...o.identity }); return original(o); } };
  const project = projects['demo'], file = path.join(repo, 'projects/Apps/demo/xrb-project.json');
  const manifest = { ...JSON.parse(await fs.readFile(file, 'utf8')), plugins: { fake: { id: 'Demo', title: 'Demo Tour', version: '1.0.0', lastPackaged: '0.9.0' } } };
  await fs.writeFile(file, JSON.stringify(manifest)); project.manifest = manifest as any;
  const done = await finished(panel, (await panel.packageBuild(project, {})).id);
  assert.equal(done.state, 'done', done.error ?? '');
  assert.equal(built[0]?.id, 'Demo Tour', 'the saved ID gives way to the package title');
});

test('a version set by hand is built, also below an earlier deleted build, counting continues from it, and other platforms keep theirs', async t => {
  const { repo, panel, projects } = await fixture(t, true);
  const project = projects['demo'], file = path.join(repo, 'projects/Apps/demo/xrb-project.json');
  // 1.0.5 was built earlier and deleted; the person set the version back to 1.0.0.
  const identity = { code: 'D1', id: 'D1', version: '1.0.0', lastPackaged: '1.0.5' }, other = { id: 'D1', version: '0.4.0', lastPackaged: '0.3.0' };
  const manifest = { ...JSON.parse(await fs.readFile(file, 'utf8')), plugins: { fake: identity, other } };
  await fs.writeFile(file, JSON.stringify(manifest)); project.manifest = manifest as any;
  let existing: string[] = [];
  panel.packages.versionsOf = async (id: string) => id === 'D1' ? existing : [];
  const done = await finished(panel, (await panel.packageBuild(project, {})).id);
  assert.equal(done.state, 'done', done.error ?? '');
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).plugins.fake, { code: 'D1', id: 'D1', version: '1.0.1', lastPackaged: '1.0.0' }, 'the next version counts from the one built');
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).plugins.other, other, 'another platform keeps its own version');
  // A package of that exact version still in the list is not overwritten unasked: the person is asked to delete it.
  existing = ['1.0.1', '1.0.2'];
  await assert.rejects(panel.packageBuild(project, { version: '1.0.1' }), (error: any) => error.status === 409 && error.details?.needsConfirm === 'replace-version' && /already packaged/.test(error.message));
  await assert.rejects(panel.packageBuild(project, { version: '1.0.1', confirm: ['version'] }), /already packaged/, 'only the delete confirmation replaces it');
});

test('a version already packaged is deleted on confirmation and the same version is built in the same job; a locked package fails it', async t => {
  const { repo, panel, projects } = await fixture(t, true);
  const project = projects['demo'], file = path.join(repo, 'projects/Apps/demo/xrb-project.json');
  const manifest = { ...JSON.parse(await fs.readFile(file, 'utf8')), plugins: { fake: { code: 'D1', id: 'D1', version: '1.0.5' } } };
  await fs.writeFile(file, JSON.stringify(manifest)); project.manifest = manifest as any;
  const old = { channel: 'fake', folder: '1.0.5', file: 'D1.zip', path: path.join(repo, 'builds/fake/1.0.5/D1.zip'), id: 'D1', title: 'Demo', version: '1.0.5', sizeBytes: 812 * 1024 * 1024, builtMs: 1, error: null };
  let listed = [old];
  const deleted: string[] = [];
  let locked = false;
  panel.packages.list = async () => listed;
  panel.packages.versionsOf = async (id: string) => listed.filter(p => p.id === id).map(p => p.version!);
  panel.packages.delete = async (channel: string, name: string, folder = '') => {
    if (locked) throw Object.assign(new Error('EBUSY: resource busy or locked'), { code: 'EBUSY' });
    deleted.push(`${channel}/${folder}/${name}`); listed = []; return true;
  };
  // Asked first: the version, the file and its size; nothing is deleted and no job starts.
  await assert.rejects(panel.packageBuild(project, {}), (error: any) => error.status === 409 && error.details?.needsConfirm === 'replace-version'
    && error.message === 'Version 1.0.5 is already packaged. Delete it and build again?' && error.details.version === '1.0.5');
  assert.deepEqual(deleted, []);
  assert.equal(panel.jobs.list().some(job => job.kind === 'package'), false, 'Cancel changes nothing: no job was started');
  // A locked package: the job fails with the reason, and the package stays.
  locked = true;
  const failed = await panel.jobs.wait(panel.jobs.get((await panel.packageBuild(project, { confirm: ['replace-version'] })).id)!);
  assert.equal(failed.state, 'failed');
  assert.equal(failed.error, 'Could not delete the existing package D1.zip: it is in use or locked by another program. Close what uses it, then build again.');
  assert.deepEqual(deleted, []);
  // Delete: the same job deletes it, then builds that same version.
  locked = false;
  const job = await panel.packageBuild(project, { confirm: ['replace-version'] });
  assert.match(job.title, / 1\.0\.5$/, 'the same version');
  const done = await panel.jobs.wait(panel.jobs.get(job.id)!);
  assert.equal(done.state, 'done', done.error ?? done.lines.join(' | '));
  assert.deepEqual(deleted, ['fake/1.0.5/D1.zip']);
  assert.ok(done.lines.indexOf('Deleting the existing package of version 1.0.5: D1.zip (812 MB)') >= 0, done.lines.join(' | '));
  assert.equal((done.result as { zip: string }).zip, path.join(repo, 'builds', 'fake', '1.0.5', 'D1.pkg'), 'built as 1.0.5');
});

test('the package job forwards the chosen debug snapshot through the verified pipeline', async t => {
  const { repo, core, panel, projects } = await fixture(t, true);
  onTeardown(t, () => panel.debugTools.close());
  const cardsDir = path.join(repo, 'overlay-cards'), chartsDir = path.join(repo, 'overlay-charts');
  await fs.mkdir(cardsDir); await fs.mkdir(chartsDir);
  await fs.writeFile(path.join(cardsDir, 'cards.mjs'), 'export const cardClass="app-debug-card";');
  await fs.writeFile(path.join(cardsDir, 'client.mjs'), 'export const client=true;');
  await fs.writeFile(path.join(cardsDir, 'topic-sources.mjs'), 'export const source=true;');
  await fs.writeFile(path.join(chartsDir, 'index.js'), 'export const chart=true;');
  const layout = { id: 'cameras', name: 'Cameras', cards: ['core.cameras'] };
  t.mock.method(panel.debugTools, 'operationState', async () => ({ owner: 'bundled:debug', libraryRevision: '0'.repeat(64), shortcutRevision: '0'.repeat(64), shortcut: 'Ctrl+KeyD', layouts: [layout], overlay: {} }));
  t.mock.method(panel.debugTools, 'portableConfig', async (_state: unknown, preset: any) => {
    assert.deepEqual(preset.cards, ['core.cameras']);
    return { config: { shortcut: 'Ctrl+KeyD', module: './xrb-debug/cards.mjs', charts: './xrb-debug/charts/index.js', preset: { id: 'cameras', name: 'Cameras', cards: ['core.cameras'] } }, cardsDir, chartsDir };
  });
  const { workingRevision: revision } = await panel.runSettings.view(projects.demo);
  await panel.runSettings.edit(projects.demo, { action: 'write', platform: 'desktop', revision, values: { debug: { layoutIds: ['cameras'] } } });
  await panel.runSettings.saveOverlay(projects.demo, { enabled: true, revision: (await panel.runSettings.view(projects.demo)).localRevision });
  const job = await panel.packageBuild(projects.demo, {});
  const done = await panel.jobs.wait(panel.jobs.get(job.id)!);
  assert.equal(done.state, 'done', done.error ?? done.lines.join('\n'));
  const out = JSON.parse(await fs.readFile((done.result as { zip: string }).zip, 'utf8'));
  assert.equal(out.config.debug.module, './app-debug/cards.mjs');
  assert.equal(out.config.debug.charts, './app-debug/charts/index.js');
  assert.deepEqual(out.config.debug.preset.cards, ['core.cameras']);
  assert.deepEqual(out.debugFiles.sort(), ['cards.mjs', 'charts', 'client.mjs', 'dom-controls.mjs', 'topic-sources.mjs'], 'the target receives the complete checked debug inventory, including portable controls');
  assert.ok(!done.lines.some(line => line.startsWith('warning: app/')), 'neutral debug assets produce no app-branding warnings');
});

test('a package resolves old multiple input names to only the global Hand source alongside the platform', async t => {
  const { repo, panel, projects } = await fixture(t, true);
  projects.demo.manifest!.inputs = ['mouse', 'tracker-a', 'simulated', 'tracker-b'];
  for (const name of ['tracker-a', 'tracker-b']) {
    const dir = path.join(repo, 'plugins', name, 'bin');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, `${name}.dll`), peFixture());
    await fs.writeFile(path.join(dir, '../xrb-plugin.json'), JSON.stringify({ title: name, type: 'input', version: '1.0.0' }));
  }
  projects.demo.manifest!.plugins = { ...projects.demo.manifest!.plugins, 'tracker-a': { gain: 1 }, 'tracker-b': { gain: 7 } };
  panel.nativeProviders = async () => ({ providers: ['tracker-a', 'tracker-b'].map(name => ({ name, role: 'input' as const, builtin: false, path: path.join(repo, 'plugins', name, 'bin', `${name}.dll`), description: '', version: '1' })), error: null, rejected: [] });
  await saveHandsState(panel.repo, repo, { owner: 'workspace:tracker-b', id: 'tracker-b' }, (await readHandsState(panel.repo, repo)).revision);
  panel.plugins.pluginDirs = async () => ({
    fake: path.join(repo, 'plugins', 'platform-fake', 'bin'),
    'tracker-a': path.join(repo, 'plugins', 'tracker-a', 'bin'),
    'tracker-b': path.join(repo, 'plugins', 'tracker-b', 'bin'),
  });
  const job = await panel.packageBuild(projects.demo, {});
  const done = await finished(panel, job.id);
  assert.equal(done.state, 'done');
  const out = JSON.parse(await fs.readFile((done.result as { zip: string }).zip, 'utf8'));
  assert.deepEqual(out.plugins, ['tracker-b', 'fake']);
  assert.deepEqual(out.selection.inputs, ['mouse', 'tracker-b']);
  assert.deepEqual(out.config.plugins['tracker-b'], { gain: 7 });
  assert.equal(out.config.plugins['tracker-a'], undefined);
  assert.deepEqual(projects.demo.manifest!.inputs, ['mouse', 'tracker-a', 'simulated', 'tracker-b'], 'resolution does not rewrite the caller manifest');
});

test('disabling a platform hides packaging without changing its project selection', async t => {
  const { repo, panel, projects } = await fixture(t, true);
  await savePluginPrefs(repo, { disabled: ['platform-fake', 'headset'], settings: {}, panelSettings: {} });
  await panel.loadPackagers();
  assert.equal((await describeProject(repo, projects.demo, panel)).packaging.available, false);
  assert.equal((await describeProject(repo, projects.glasses, panel)).packaging.available, false);
  await assert.rejects(panel.packageBuild(projects.demo, {}), /fake \(not available\)/);
  await assert.rejects(panel.packageBuild(projects.glasses, {}), /Headset \(not available\)/);
  assert.equal(projects.demo.manifest!.platform, 'fake');
  assert.equal(projects.glasses.manifest!.platform, 'headset');
  await savePluginPrefs(repo, { disabled: [], settings: {}, panelSettings: {} });
  await panel.loadPackagers();
  assert.equal((await describeProject(repo, projects.demo, panel)).packaging.available, true);
  assert.equal((await describeProject(repo, projects.glasses, panel)).packaging.available, true);
});

test('a selected plugin that is not built in the workspace refuses the package', async t => {
  const { panel, projects } = await fixture(t, true, false);
  await assert.rejects(panel.packageBuild(projects['demo'], {}), /plugin fake is not built in the workspace: rebuild the host first/);
});

test('no packager for the platform, or a standalone app: packaging unavailable, the rest works', async t => {
  const { repo, panel, projects } = await fixture(t, false);
  const demo = await describeProject(repo, projects['demo'], panel);
  assert.equal(demo.packaging.available, false);
  assert.match(demo.packaging.reason!, /no packager plugin for platform "fake"/);
  await assert.rejects(panel.packageBuild(projects['demo'], {}), /packaging unavailable/);
  assert.equal(demo.errors.length, 0, 'the project itself is fine');
  const solo = await describeProject(repo, projects['solo'], panel);
  assert.match(solo.packaging.reason!, /standalone/);
});

test('a standalone host packager packages Desktop without becoming another Platform choice', async t => {
  const { repo, panel, projects } = await fixture(t, true);
  panel.packagers.found.push({ dir: repo, packager: {
    name: 'desktop-package', target: 'host', standalone: true,
    identityFields: [{ key: 'id', label: 'ID', kind: 'text', required: true, hidden: true, deriveStyle: 'filename' }, { key: 'title', label: 'Title', kind: 'text', required: true }, { key: 'version', label: 'Version', kind: 'version', required: true }],
    validate: () => [], build: async () => ({ file: '', sizeBytes: 0 }),
  } });
  const solo = await describeProject(repo, projects.solo, panel);
  assert.equal(solo.packaging.available, true);
  assert.equal(solo.packaging.platform, 'desktop-package');
  assert.equal(solo.packaging.channel, 'desktop');
  assert.equal(solo.packaging.packager, 'desktop-package');
  assert.ok(!platformsFor(panel.packagers, 'host').includes('desktop-package'));
});

test('packagers declare their target: host by default, webxr for headset apps; the platform lists follow it', async t => {
  const { repo, core } = await fixture(t, true);
  const d = await discoverPackagers(core, repo);
  assert.deepEqual(d.found.map((f) => [f.packager.name, targetOf(f.packager)]).sort(), [['fake', 'host'], ['headset', 'webxr']]);
  assert.deepEqual(platformsFor(d, 'host'), ['fake']);
  assert.deepEqual(platformsFor(d, 'webxr'), ['headset']);
});

test('a packager with an unknown target is reported, not loaded', async t => {
  const { repo, core } = await fixture(t, false);
  await fs.mkdir(path.join(repo, 'plugins', 'odd'), { recursive: true });
  await fs.writeFile(path.join(repo, 'plugins', 'odd', 'xrb-plugin.json'), JSON.stringify({ title: 'Odd', type: 'platform', version: '0.1.0' }));
  await fs.writeFile(path.join(repo, 'plugins', 'odd', 'package.json'), JSON.stringify({ xrBuild: { packager: './p.mjs' } }));
  await fs.writeFile(path.join(repo, 'plugins', 'odd', 'p.mjs'), "export const packager = { name: 'odd', target: 'phone', identityFields: [], validate: () => [], build: async () => ({}) };");
  const d = await discoverPackagers(core, repo);
  assert.ok(!d.found.some((f) => f.packager.name === 'odd'));
  assert.ok(d.problems.some((p) => /odd/.test(p) && /target host or webxr/.test(p)));
});

test('a WebXR packager that declares no content policy keeps the selectable Embed default without a host or published route', async t => {
  const { repo, core, panel, projects } = await fixture(t, true, false);
  await fs.rm(path.join(core, 'native'), { recursive: true });  // no host built at all
  const glasses = await describeProject(repo, projects['glasses'], panel);
  assert.equal(glasses.packaging.available, true, glasses.packaging.reason ?? '');
  assert.equal(glasses.publication.available, true, 'publication is independent of the selected package platform');
  assert.equal(glasses.publication.reason, null);
  assert.equal(glasses.publicationStandalone.available, true, 'standalone publication status is preloaded for an immediate tab switch');
  assert.equal(glasses.publicationStandalone.status?.state, 'unpublished');
  assert.equal(glasses.publicationDestinations.fixture.slug, 'glasses');
  assert.equal(glasses.publicationDestinations.fixture.status.state, 'unpublished', 'publisher-specific status is preloaded');
  assert.equal((await finished(panel, panel.webBuild(projects['glasses']).id)).state, 'done');
  assert.equal(projects['glasses'].manifest?.platform, 'headset');
  const job = await panel.packageBuild(projects['glasses'], {});
  const done = await finished(panel, job.id);
  assert.equal(done.state, 'done', done.error ?? '');
  const out = JSON.parse(await fs.readFile(path.join(repo, 'builds', 'headset', '0.2.0', 'glasses.app'), 'utf8'));
  assert.deepEqual(out, { identity: { id: 'glasses', version: '0.2.0' }, runtimeDir: '', plugins: [], hasPluginDirs: false, app: 'app', platform: 'headset', embed: true });
});

test('an explicitly online Headset package requires publication and gets its canonical address', async t => {
  const { repo, core, panel, projects } = await fixture(t, true, false);
  const original = projects.glasses;
  await saveManifest(original.dir, { ...original.manifest!, plugins: { headset: { ...original.manifest!.plugins?.headset, embed: 'false' } } }, original.manifestMtimeMs);
  const project = (await discoverAll(repo)).find(p => p.id === 'glasses')!;
  await assert.rejects(panel.packageBuild(project, {}), /Publish the app first/);
  panel.publishers.found[0]!.publisher.status = async identity => {
    assert.equal(identity.slug, 'glasses');
    return { state: 'published', selectedUrl: 'https://stale.test/', deployedUrl: 'https://stale.test/', deployedSlug: 'glasses' };
  };
  const done = await finished(panel, (await panel.packageBuild(project, {})).id);
  assert.equal(done.state, 'done', done.error ?? '');
  const out = JSON.parse(await fs.readFile((done.result as { zip: string }).zip, 'utf8'));
  assert.equal(out.embed, false);
  assert.equal(out.launchUrl, 'https://example.test/apps/glasses/');
  assert.equal(out.runtimeDir, '');
});

test('a published-only packager is discovered with its policy, ignores stored Embed values and gets no embed member', async t => {
  const { repo, core, panel, projects } = await fixture(t, true, false);
  const found = panel.packagers.found.find(item => item.packager.name === 'headset')!;
  assert.equal(found.packager.content, undefined, 'undeclared: Embed stays the person\'s choice');
  assert.equal(panel.packagingOf(projects.glasses.manifest).publishedOnly, undefined);
  found.packager.content = 'published';
  assert.equal(panel.packagingOf(projects.glasses.manifest).publishedOnly, true, 'the project description carries the policy');
  // The old implicit default (absent) and both old explicit spellings are ignored: Build always needs the publication.
  for (const embed of [undefined, 'true', 'false']) {
    const original = (await discoverAll(repo)).find(p => p.id === 'glasses')!;
    const settings = { ...original.manifest!.plugins?.headset }; if (embed) settings.embed = embed; else delete settings.embed;
    await saveManifest(original.dir, { ...original.manifest!, plugins: { headset: settings } }, original.manifestMtimeMs);
    const project = (await discoverAll(repo)).find(p => p.id === 'glasses')!;
    const stored = await fs.readFile(path.join(project.dir, 'xrb-project.json'), 'utf8');
    await assert.rejects(panel.packageBuild(project, {}), /Publish the app first/);
    assert.equal(await fs.readFile(path.join(project.dir, 'xrb-project.json'), 'utf8'), stored, 'refusal never rewrites the project');
  }
  panel.publishers.found[0]!.publisher.status = async () => ({ state: 'published', selectedUrl: 'https://example.test/apps/glasses/', deployedSlug: 'glasses' });
  const project = (await discoverAll(repo)).find(p => p.id === 'glasses')!;
  assert.equal(project.manifest!.plugins!.headset!.embed, 'false');
  const done = await finished(panel, (await panel.packageBuild(project, { version: '0.3.0' })).id);
  assert.equal(done.state, 'done', done.error ?? '');
  const onDisk = JSON.parse(await fs.readFile(path.join(project.dir, 'xrb-project.json'), 'utf8'));
  assert.equal(onDisk.plugins.headset.lastPackaged, '0.3.0', 'the terminal result includes the manifest write');
  const out = JSON.parse(await fs.readFile((done.result as { zip: string }).zip, 'utf8'));
  assert.equal(Object.hasOwn(out, 'embed'), false, 'the legacy target input has no Embedded member');
  assert.equal(out.launchUrl, 'https://example.test/apps/glasses/');
  // An explicit save drops only the obsolete Headset choice; other platform settings stay.
  const saved = panel.withoutObsoleteContentChoices({ ...project.manifest!, plugins: { headset: { id: 'glasses', version: '0.2.0', embed: 'false' }, fake: { embed: 'false' } } });
  assert.deepEqual(saved.plugins, { headset: { id: 'glasses', version: '0.2.0' }, fake: { embed: 'false' } });
});

test('discovery admits only the published content policy', async t => {
  const { repo, core } = await fixture(t, false);
  for (const [name, content] of [['pub', "'published'"], ['bad', "'local'"]]) {
    await fs.mkdir(path.join(repo, 'plugins', name), { recursive: true });
    await fs.writeFile(path.join(repo, 'plugins', name, 'xrb-plugin.json'), JSON.stringify({ title: name, type: 'platform', version: '0.1.0' }));
    await fs.writeFile(path.join(repo, 'plugins', name, 'package.json'), JSON.stringify({ xrBuild: { packager: './p.mjs' } }));
    await fs.writeFile(path.join(repo, 'plugins', name, 'p.mjs'), `export const packager = { name: '${name}', target: 'webxr', content: ${content}, identityFields: [], validate: () => [], build: async () => ({}) };`);
  }
  const d = await discoverPackagers(core, repo);
  assert.equal(d.found.find(f => f.packager.name === 'pub')?.packager.content, 'published');
  assert.ok(!d.found.some(f => f.packager.name === 'bad'));
  assert.ok(d.problems.some(p => /bad/.test(p)));
});

test('target and packager must match: a host app cannot use a headset packager', async t => {
  const { repo, panel, projects } = await fixture(t, true);
  const d = await describeProject(repo, projects['hostglasses'], panel);
  assert.equal(d.packaging.available, false);
  assert.match(d.packaging.reason!, /builds for the WebXR target, the app is set to Desktop/);
});

test('a WebXR headset app does not run on the host', async t => {
  const { panel, projects } = await fixture(t, true);
  await assert.rejects(panel.run(projects['glasses'], 'built'), /Run platform is Headset/);
});

test('the manifest target is host or webxr; unset means host', async t => {
  const { repo } = await fixture(t, false);
  assert.deepEqual(validateManifest({ name: 'X', kind: 'app', target: 'webxr' }, repo), []);
  assert.deepEqual(validateManifest({ name: 'X', kind: 'app', target: 'phone' }, repo).map((e) => e.field), ['target']);
  assert.equal(buildTargetOf({ name: 'X', kind: 'app' }), 'host');
  assert.equal(buildTargetOf({ name: 'X', kind: 'app', target: 'webxr' }), 'webxr');
});

test('switching the target is saved like any setting, and refused when the manifest changed on disk', async t => {
  const { projects } = await fixture(t, true);
  const demo = projects['demo'];
  const saved = await saveManifest(demo.dir, { ...demo.manifest!, target: 'webxr' }, demo.manifestMtimeMs);
  assert.deepEqual(saved.errors, []);
  assert.equal(JSON.parse(await fs.readFile(path.join(demo.dir, 'xrb-project.json'), 'utf8')).target, 'webxr');
  // stale: the file time the panel read before the save above
  await assert.rejects(saveManifest(demo.dir, { ...demo.manifest!, target: undefined }, demo.manifestMtimeMs - 1000), ManifestConflictError);
});

test('each version publishes into its own folder: versions named alike coexist, unsafe versions and failed builds leave nothing', async t => {
  const { repo, panel, projects } = await fixture(t, true);
  const project = projects['demo'];
  const first = await finished(panel, (await panel.packageBuild(project, {})).id);
  assert.equal(first.state, 'done', first.error ?? '');
  const second = await finished(panel, (await panel.packageBuild(project, { version: '1.0.1' })).id);
  assert.equal(second.state, 'done', second.error ?? '');
  // The fixture names every build D1.pkg: both versions keep theirs, side by side.
  assert.equal(JSON.parse(await fs.readFile(path.join(repo, 'builds/fake/1.0.0/D1.pkg'), 'utf8')).identity.version, '1.0.0');
  assert.equal(JSON.parse(await fs.readFile(path.join(repo, 'builds/fake/1.0.1/D1.pkg'), 'utf8')).identity.version, '1.0.1');
  for (const version of ['../1.0.2', '1.0.2/x', '..', '1.0.2\..']) await assert.rejects(panel.packageBuild(project, { version }), /version/i, version);
  const fake = panel.packagers.found.find((f) => f.packager.name === 'fake')!, original = fake.packager.build;
  fake.packager = { ...fake.packager, build: async () => { throw new Error('packager failed'); } };
  const failed = await finished(panel, (await panel.packageBuild(project, { version: '1.0.2' })).id);
  fake.packager = { ...fake.packager, build: original };
  assert.equal(failed.state, 'failed');
  await assert.rejects(fs.access(path.join(repo, 'builds/fake/1.0.2')), 'a build that publishes nothing leaves no version folder');
  assert.deepEqual((await fs.readdir(path.join(repo, 'builds/fake'))).sort(), ['1.0.0', '1.0.1']);
});

test('an earlier package in the flat layout still counts for the same-version refusal', { skip: process.platform !== 'win32' }, async t => {
  const { execFileSync } = await import('node:child_process');
  const { repo, panel, projects } = await fixture(t, true);
  const glasses = projects['glasses'];
  const flat = path.join(repo, 'builds', 'headset'), staging = await temporaryDirectory(t, { prefix: 'flat-package' });
  await fs.mkdir(flat, { recursive: true });
  await fs.writeFile(path.join(staging, 'package.json'), JSON.stringify({ id: 'glasses', title: 'Glasses', version: '0.2.0' }));
  execFileSync(path.join(process.env.SystemRoot ?? 'C:\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', path.join(flat, 'glasses.zip'), '-C', staging, 'package.json'], { windowsHide: true });
  assert.deepEqual((await panel.packages.list()).map(p => `${p.channel}/${p.folder}/${p.file}:${p.version}`), ['headset//glasses.zip:0.2.0']);
  await assert.rejects(panel.packageBuild(glasses, {}), /Version 0\.2\.0 is already packaged\. Delete it and build again\?$/);
  assert.equal(panel.jobs.list().some(job => job.kind === 'package'), false, 'nothing starts');
});

// A Build pressed while a host Rebuild runs, or while one waits in the queue, waits behind it instead of a 409 or a
// "Rebuild the host first?" question, and packages the host that Rebuild made: the host and plugin inputs are read when
// the Build starts, not when it was pressed.
test('a Build during a running or queued host Rebuild waits for it and packages the host it made, over HTTP', async t => {
  const { repo, core } = await fixture(t, true);
  const { createServer } = await import('../src/server.ts'), { freePort } = await import('../src/host-runner.ts'), { once } = await import('node:events');
  const port = await freePort(), server = createServer({ repo: core, workspace: repo, port }), panel = server.panel as any;
  panel.plugins.pluginDirs = async t => ({ fake: path.join(repo, 'plugins', 'platform-fake', 'bin') });
  panel.awaitPublicationStatus = true;
  await panel.loadPackagers(); await panel.loadPublishers();
  server.server.listen(port, '127.0.0.1'); await once(server.server, 'listening'); t.after(() => server.close());
  const origin = `http://127.0.0.1:${port}`, exe = path.join(core, 'native/host/build/Release/app-host.exe');
  const build = async () => { const r = await fetch(`${origin}/api/projects/demo/package`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(await withReceipt(origin, 'POST', '/api/projects/demo/package')) }); return { status: r.status, json: await r.json() as any }; };
  const shipped = async (version: string) => JSON.parse(await fs.readFile(path.join(repo, 'builds', 'fake', version, 'D1.pkg'), 'utf8')).payload['runtime/app-host.exe'];
  // A Rebuild that is replacing the host: the old one is gone until it ends, and it holds Rebuild's preparation lock.
  const rebuild = (content: string, gate: Promise<void>) => panel.jobs.start('host-rebuild', null, 'rebuild the host', async () => {
    panel.preparingRebuild = true;
    try { await gate; await fs.writeFile(exe, content); } finally { panel.preparingRebuild = false; }
  });

  // 1. The Rebuild is running.
  let release!: () => void;
  const running = rebuild('exe-new', new Promise<void>(r => (release = r)));
  await fs.rm(exe);
  for (let i = 0; i < 100 && !panel.preparingRebuild; i++) await new Promise(r => setTimeout(r, 10));
  const first = await build();
  assert.equal(first.status, 202, `queued, not refused: ${JSON.stringify(first.json)}`);
  assert.equal(first.json.state, 'queued');
  release(); await panel.jobs.wait(running);
  const one = await finished(panel, first.json.id);
  assert.equal(one.state, 'done', one.error ?? '');
  assert.equal(Buffer.from(await shipped('1.0.0'), 'base64').toString(), 'exe-new', 'the package carries the host the Rebuild made');

  // 2. The Rebuild waits in the queue behind another job; the host is missing until it runs.
  let releaseOther!: () => void;
  const other = panel.jobs.start('package', 'glasses', 'build package: Glasses', () => new Promise<void>(r => (releaseOther = r)));
  let releaseQueued!: () => void;
  const queued = rebuild('exe-newer', new Promise<void>(r => (releaseQueued = r)));
  assert.equal(queued.state, 'queued', 'the Rebuild waits behind the running job');
  await fs.rm(exe);
  const second = await build();
  assert.equal(second.status, 202, `no "Rebuild the host first?" while a Rebuild is queued: ${JSON.stringify(second.json)}`);
  const started = async (ready: () => unknown) => { for (let i = 0; i < 500 && !ready(); i++) await new Promise(r => setTimeout(r, 10)); };
  const queuedPackage = finished(panel, second.json.id);
  await started(() => releaseOther); releaseOther(); await panel.jobs.wait(other);
  await started(() => releaseQueued); releaseQueued(); await panel.jobs.wait(queued);
  const two = await queuedPackage;
  assert.equal(two.state, 'done', two.error ?? '');
  assert.equal(Buffer.from(await shipped('1.0.1'), 'base64').toString(), 'exe-newer', 'the queued Build packages the host the queued Rebuild made');
});

test('a packager may declare its Run parameters: a valid declaration is admitted, an invalid one is reported and ignored', async t => {
  const { repo, core } = await fixture(t, false);
  const declare = async (name: string, run: unknown, extra = '') => {
    await fs.mkdir(path.join(repo, 'plugins', name), { recursive: true });
    await fs.writeFile(path.join(repo, 'plugins', name, 'xrb-plugin.json'), JSON.stringify({ title: name, type: 'platform', version: '0.1.0' }));
    await fs.writeFile(path.join(repo, 'plugins', name, 'package.json'), JSON.stringify({ xrBuild: { packager: './p.mjs' } }));
    await fs.writeFile(path.join(repo, 'plugins', name, 'p.mjs'), `export const packager = { name: ${JSON.stringify(name)}, ${run === undefined ? '' : `run: ${JSON.stringify(run)},`} ${extra} identityFields: [], validate: () => [], build: async () => ({}) };`);
  };
  const run = (platform: string, parameters: unknown[]) => ({ version: 1, platform, presets: { kind: platform }, parameters });
  await declare('visor', run('visor', [{ id: 'lowPower', label: 'Low power', control: 'switch' }]));
  await declare('kiosk', run('kiosk', [{ id: 'a', label: 'A', control: 'switch' }, { id: 'a', label: 'A again', control: 'switch' }]));
  await declare('mirror', run('other', []));
  await declare('escape', run('escape', [{ id: 'x', label: 'X', control: 'switch', binding: { path: 'headset.handRay' } }]));
  await declare('plain', undefined, 'capabilities: { debugOverlay: false },');
  const d = await discoverPackagers(core, repo);
  const by = (name: string) => d.found.find(f => f.packager.name === name);
  assert.deepEqual(d.found.map(f => f.packager.name).sort(), ['escape', 'kiosk', 'mirror', 'plain', 'visor'], 'a refused declaration never makes its packager unavailable');
  assert.equal(by('visor')!.run!.parameters[0].default, false);
  assert.ok(Object.isFrozen(by('visor')!.run));
  for (const name of ['kiosk', 'mirror', 'escape', 'plain']) assert.equal(by(name)!.run, undefined, name);
  const runProblems = d.problems.filter(p => /Run declaration/.test(p));
  assert.equal(runProblems.length, 3);
  assert.ok(runProblems.some(p => /kiosk/.test(p) && /duplicate parameter a/.test(p)));
  assert.ok(runProblems.some(p => /mirror/.test(p) && /names platform "other"/.test(p)));
  assert.ok(runProblems.some(p => /escape/.test(p) && /outside this owner's admitted bindings/.test(p)), 'a workspace plugin cannot claim the Headset namespace');
});
