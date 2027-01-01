import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import syncFs from 'node:fs';
import module from 'node:module';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { fileURLToPath } from 'node:url';
import { test, type TestContext } from 'node:test';
import { runProcess, type JobContext } from '../src/jobs.ts';
import { setupEmbeddedServices, embeddedServiceReadiness, embeddedServiceRuntime, serviceStateRoot, SERVICE_RECEIPT } from '../src/service-artifacts.ts';
import { discoverPublishers } from '../src/publishers.ts';
import { resolvePluginCatalog } from '../src/extension-catalog.ts';
import { resolvePluginModule } from '../src/component-resolver.ts';
import { embeddedInputs, UPGRADE_NOTE } from '../src/embedded-inputs.ts';

/** Runs `work` with XRB_REBUILD_SCOPE set, restoring the previous value afterwards. */
async function inScope<T>(scope: 'units' | 'whole', work: () => Promise<T>): Promise<T> {
  const previous = process.env.XRB_REBUILD_SCOPE;
  process.env.XRB_REBUILD_SCOPE = scope;
  try { return await work(); } finally { if (previous === undefined) delete process.env.XRB_REBUILD_SCOPE; else process.env.XRB_REBUILD_SCOPE = previous; }
}

/** Two plugin packages (a publisher and the library it imports) and one app package whose build fails if it ever runs. */
async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'component-scope' }), core = path.join(root, 'core'), user = path.join(root, 'user'), embedded = path.join(core, 'embedded');
  const write = async (relative: string, value: unknown) => { const file = path.join(root, relative); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); return file; };
  await write('core/embedded/package.json', { name: 'scope-fixture', private: true, packageManager: 'pnpm@9.15.9' });
  await write('core/embedded/pnpm-workspace.yaml', "packages:\n  - 'projects/*/*'\n  - 'plugins/*'\n");
  await write('core/embedded/plugins/library/xrb-plugin.json', { title: 'Library', type: 'plugin', version: '1.0.0', exports: { helper: './dist/index.mjs' } });
  await write('core/embedded/plugins/library/package.json', { name: '@fixture/library', type: 'module', version: '1.0.0', exports: './dist/index.mjs', scripts: { build: 'node build.mjs' } });
  await write('core/embedded/plugins/library/build.mjs', `import fs from 'node:fs/promises';await fs.mkdir('dist');await fs.writeFile('dist/index.mjs','export const label="installed-public-dependency";');`);
  await write('core/embedded/plugins/publisher/xrb-plugin.json', { title: 'Publisher', type: 'publisher', version: '1.0.0', references: { helper: { plugin: 'bundled:library', export: 'helper' } } });
  await write('core/embedded/plugins/publisher/package.json', { name: '@fixture/publisher', type: 'module', version: '1.0.0', dependencies: { '@fixture/library': 'workspace:*' }, scripts: { build: 'node build.mjs' }, xrBuild: { publisher: './dist/publisher.mjs' } });
  const publisher = `import {label} from '@fixture/library';export const publisher={name:'fixture',label,origin:'https://example.test',validate:()=>[],status:async()=>({state:'unpublished',selectedUrl:''}),publish:async()=>({}),unpublish:async()=>({})};`;
  await write('core/embedded/plugins/publisher/build.mjs', `import fs from 'node:fs/promises';await fs.mkdir('dist');await fs.writeFile('dist/publisher.mjs',${JSON.stringify(publisher)});`);
  await write('core/embedded/projects/core/app/package.json', { name: '@fixture/app', type: 'module', version: '1.0.0', scripts: { build: 'node build.mjs' } });
  // Whole scope builds the app too; units scope must not, so the app build leaves a marker that units scope never makes.
  await write('core/embedded/projects/core/app/build.mjs', `import fs from 'node:fs/promises';await fs.mkdir('dist');await fs.writeFile('dist/index.html','<p>app</p>');`);
  await write('core/embedded/projects/core/app/src/main.mjs', 'export const app = 1;\n');
  await write('core/embedded/pnpm-lock.yaml', "lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\nimporters:\n  .: {}\n  plugins/library: {}\n  plugins/publisher:\n    dependencies:\n      '@fixture/library':\n        specifier: workspace:*\n        version: link:../library\n  projects/core/app: {}\n");
  await write('user/projects/.keep', '');
  const lines: string[] = [], ctx: JobContext = { line(line) { lines.push(line); }, async run(command, args, options) {
    const code = await runProcess(command, args, line => lines.push(line), options); assert.equal(code, 0, lines.join('\n'));
  } };
  return { root, core, user, embedded, ctx, lines, append: (relative: string) => fs.appendFile(path.join(embedded, relative), '\n// changed\n') };
}

test('units scope: an app change leaves components current, a plugin change rebuilds them without building any app', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await inScope('units', async () => {
    const first = await setupEmbeddedServices(f.core, f.user, f.ctx);
    assert.ok(f.lines.includes('Building plugin packages and their dependencies: 2 of 3 packages (apps are built per app).'), f.lines.join('\n'));
    assert.ok(!f.lines.includes('Build @fixture/app'));
    await assert.rejects(fs.access(path.join(first.runtime, 'projects/core/app/dist')), 'no app is built into the service runtime');
    await fs.access(path.join(first.runtime, 'plugins/publisher/dist/publisher.mjs'));
    assert.equal((await embeddedServiceReadiness(f.core, f.user)).needsBuild, false);

    await f.append('projects/core/app/src/main.mjs');
    await f.append('projects/core/app/build.mjs');
    assert.equal((await embeddedServiceReadiness(f.core, f.user)).needsBuild, false, 'an app change asks for no Rebuild');
    assert.equal((await embeddedServiceRuntime(f.core, f.user)).root, first.runtime, 'plugin services keep their runtime');
    assert.equal((await discoverPublishers(f.user, f.core)).found[0]?.publisher.label, 'installed-public-dependency');

    await f.append('plugins/library/build.mjs');
    assert.equal((await embeddedServiceReadiness(f.core, f.user)).needsBuild, true, 'a plugin change asks for Rebuild');
    await assert.rejects(embeddedServiceRuntime(f.core, f.user), /choose Rebuild/);
    f.lines.length = 0;
    const second = await setupEmbeddedServices(f.core, f.user, f.ctx);
    assert.notEqual(second.runtime, first.runtime);
    assert.deepEqual(f.lines.filter(line => /^Build /.test(line)), ['Build @fixture/library', 'Build @fixture/publisher']);
    assert.equal((await embeddedServiceReadiness(f.core, f.user)).needsBuild, false);
    // The store is complete now: only the plugin packages are installed; the plan is computed once, and the output is
    // fingerprinted before the one input recheck.
    assert.ok(f.lines.includes('Installing only @fixture/library, @fixture/publisher and their dependencies.'), f.lines.join('\n'));
    const steps = f.lines.map(line => /^([a-z][\w @/.-]*): \d+\.\d s$/.exec(line)?.[1]).filter(Boolean);
    assert.ok(!steps.includes('component plan'), steps.join(', '));
    assert.ok(steps.indexOf('component output check') >= 0 && steps.indexOf('component output check') < steps.indexOf('component input recheck'), steps.join(', '));
  });
});

test('units scope: a change after planning fails the copy check, and a change during the build fails the rebuild', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await inScope('units', async () => {
    await setupEmbeddedServices(f.core, f.user, f.ctx);
    await f.append('plugins/library/build.mjs');
    // The plan and inputs are computed once: an edit right after them is caught by the copy check.
    const line = f.ctx.line;
    f.ctx.line = text => { line(text); if (text.startsWith('component inputs: ')) syncFs.appendFileSync(path.join(f.embedded, 'README.md'), 'edited after planning\n'); };
    await assert.rejects(setupEmbeddedServices(f.core, f.user, f.ctx), /Bundled inputs changed while copying/);
    f.ctx.line = line;
    // An edit while a package builds fails the one recheck after the output check.
    const build = path.join(f.embedded, 'plugins/library/build.mjs');
    await fs.appendFile(build, `\nawait fs.appendFile(${JSON.stringify(path.join(f.embedded, 'README.md'))}, 'edited during the build\\n');\n`);
    await assert.rejects(setupEmbeddedServices(f.core, f.user, f.ctx), /Embedded inputs changed during operation/);
    assert.equal((await embeddedServiceReadiness(f.core, f.user)).needsBuild, true, 'a failed rebuild is never current');
  });
});

test('whole scope: any embedded change asks for Rebuild and every package is built, as before', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await inScope('whole', async () => {
    const first = await setupEmbeddedServices(f.core, f.user, f.ctx);
    assert.deepEqual(f.lines.filter(line => /^Build /.test(line)), ['Build @fixture/app', 'Build @fixture/library', 'Build @fixture/publisher']);
    await fs.access(path.join(first.runtime, 'projects/core/app/dist/index.html'));
    const receipt = JSON.parse(await fs.readFile(path.join(serviceStateRoot(f.core, f.user), SERVICE_RECEIPT), 'utf8'));
    assert.equal(receipt.inputs, (await embeddedInputs(f.core, ['projects/core/app/dist'], [], 'whole')).fingerprint, 'the receipt holds the one fingerprint');
    await f.append('projects/core/app/src/main.mjs');
    assert.equal((await embeddedServiceReadiness(f.core, f.user)).needsBuild, true);
    f.lines.length = 0;
    await setupEmbeddedServices(f.core, f.user, f.ctx);
    assert.ok(f.lines.some(line => /^Installing offline from the shared package store/.test(line)), f.lines.join('\n'));
    assert.ok(!f.lines.some(line => line.startsWith('Installing only')), 'whole scope installs everything, also from a complete store');
  });
});

test('a receipt from before per-package fingerprints is rebuilt once, and the job log says so', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await inScope('whole', () => setupEmbeddedServices(f.core, f.user, f.ctx));
  await inScope('units', async () => {
    assert.equal((await embeddedServiceReadiness(f.core, f.user)).needsBuild, true);
    f.lines.length = 0;
    await setupEmbeddedServices(f.core, f.user, f.ctx);
    assert.ok(f.lines.includes(`Application components were ${UPGRADE_NOTE}`), f.lines.join('\n'));
    assert.equal((await embeddedServiceReadiness(f.core, f.user)).needsBuild, false);
    f.lines.length = 0;
    await setupEmbeddedServices(f.core, f.user, f.ctx);
    assert.ok(!f.lines.some(line => line.includes('earlier version')), 'the note appears once');
  });
});

test('loading every plugin service of the service runtime opens nothing under its projects folder', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await inScope('units', async () => {
    // The second rebuild installs from the complete store, narrowed to the plugin packages: services load from it.
    await setupEmbeddedServices(f.core, f.user, f.ctx);
    await f.append('plugins/library/build.mjs');
    f.lines.length = 0;
    const { runtime } = await setupEmbeddedServices(f.core, f.user, f.ctx);
    assert.ok(f.lines.some(line => line.startsWith('Installing only ')), f.lines.join('\n'));
    const projects = path.join(runtime, 'projects'), opened: string[] = [];
    const note = (value: unknown) => {
      const file = value instanceof URL ? fileURLToPath(value) : typeof value === 'string' ? (value.startsWith('file:') ? fileURLToPath(value) : value) : null;
      if (file && path.resolve(file).toLowerCase().startsWith(`${projects.toLowerCase()}${path.sep}`)) opened.push(file);
    };
    // Every way a plugin service reads a file in this process: module loading and the fs functions that read content.
    // (The readiness check lists and stats the whole runtime to fingerprint it; it reads no file content.)
    const hooks = module.registerHooks({ resolve(specifier, context, next) { const result = next(specifier, context); note(result.url); return result; }, load(url, context, next) { note(url); return next(url, context); } });
    const restore: (() => void)[] = [];
    for (const target of [fs, syncFs] as unknown as Record<string, unknown>[]) for (const name of Object.keys(target)) {
      const original = target[name];
      if (typeof original !== 'function' || !['open', 'openSync', 'readFile', 'readFileSync', 'createReadStream', 'copyFile', 'copyFileSync', 'cp', 'cpSync'].includes(name)) continue;
      target[name] = function (this: unknown, ...args: unknown[]) { note(args[0]); return (original as (...values: unknown[]) => unknown).apply(this, args); };
      restore.push(() => { target[name] = original; });
    }
    try {
      // The recorder sees a read under projects/ (control), then starts empty.
      await fs.readFile(path.join(projects, 'core/app/package.json'));
      assert.equal(opened.length, 1); opened.length = 0;
      const publishers = await discoverPublishers(f.user, f.core);
      assert.deepEqual(publishers.problems, []); assert.equal(publishers.found[0].publisher.label, 'installed-public-dependency');
      const plugin = (await resolvePluginCatalog(f.user, f.core)).selected.find(p => p.id === 'publisher')!;
      const helper = await resolvePluginModule(plugin, plugin.sourceRoot, '#helper', f.user, f.core);
      assert.ok(helper.file.startsWith(runtime));
      assert.equal((await import(`${new URL(`file:///${helper.file.replace(/\\/g, '/')}`).href}?scope`)).label, 'installed-public-dependency');
      assert.equal((await embeddedServiceReadiness(f.core, f.user)).needsBuild, false);
    } finally { hooks.deregister(); for (const undo of restore) undo(); }
    assert.deepEqual(opened, [], 'no plugin service or readiness check opens a file under projects/ in the service runtime');
  });
});

// Intent: the captain's ask that the Update page load at once; component readiness is worked out once and shared, never
// hashed again per call, yet an edit or a finished rebuild is seen by the next ask.
test('readiness shares one hashing run, and an edited source and a finished rebuild are each seen at the next ask', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await inScope('units', async () => {
    await setupEmbeddedServices(f.core, f.user, f.ctx);
    const source = path.join(f.embedded, 'plugins/library/build.mjs'), reads: string[] = [], open = fs.open;
    const opened = () => reads.filter(file => file === source).length;
    (fs as { open: unknown }).open = async (file: string, ...rest: unknown[]) => { reads.push(String(file)); return (open as (...args: unknown[]) => Promise<unknown>)(file, ...rest); };
    t.after(() => { (fs as { open: unknown }).open = open; });
    const needs = async () => (await embeddedServiceReadiness(f.core, f.user)).needsBuild;

    await f.append('plugins/library/build.mjs');
    assert.equal(await needs(), true, 'the first edit is seen at the next ask');
    const oneRun = opened();
    assert.ok(oneRun > 0, 'the edited source was hashed');
    assert.equal(await needs(), true);
    assert.equal(opened(), oneRun, 'an ask with nothing edited hashes nothing');

    await f.append('plugins/library/build.mjs');
    assert.deepEqual(await Promise.all([1, 2, 3, 4].map(needs)), [true, true, true, true]);
    assert.equal(opened(), oneRun * 2, 'four concurrent asks after a second edit share one hashing run');

    (fs as { open: unknown }).open = open;
    await setupEmbeddedServices(f.core, f.user, f.ctx);
    assert.equal(await needs(), false, 'the finished rebuild is seen at the next ask');
  });
});
