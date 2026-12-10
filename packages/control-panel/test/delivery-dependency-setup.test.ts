import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { resolvePrerequisites, type DeliveryOwner } from '../src/delivery-prerequisites.ts';
import { checkPluginDependency, prepareDeliveryDependencies, usedPluginDependencies } from '../src/delivery-dependency-setup.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import type { JobContext } from '../src/jobs.ts';

const core = path.resolve(import.meta.dirname, '../../..');
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const MODEL = 'SURFACE MODEL';

interface Options { graph?: boolean; exported?: boolean; body?: string; mesh?: boolean }
async function fixture(t: TestContext, options: Options = {}) {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'dependency-setup-')); t.after(() => fs.rm(root, { force: true, recursive: true }));
  const workspace = path.join(root, 'workspace'), plugin = path.join(workspace, 'plugins', 'surface'), dependencyRoot = path.join(workspace, 'deps');
  const write = async (name: string, value: unknown) => { const file = path.join(plugin, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  await write('xrb-plugin.json', { title: 'Surface', type: 'input', version: '1.0.0', ...(options.exported ? { exports: { 'delivery-dependency-setup': './package/prepare-deps.mjs' } } : {}) });
  await write('deps.json', { sources: [{ id: 'surface-models', kind: 'dir', dest: 'surface/models' }, { id: 'surface-extra', kind: 'dir', dest: 'surface/extra' }] });
  await write('deps.lock.json', { 'surface/models/model.bin': sha(MODEL), 'surface/models/sub/table.txt': sha('TABLE'), 'surface/extra/extra.bin': sha('EXTRA') });
  const payload = { version: 2, files: [{ from: 'bin', include: ['surface.dll'], redistributable: true }, { from: 'dependency:surface-models', include: ['**'], to: 'models', redistributable: true }] };
  if (options.graph) {
    await write('xrb-delivery.json', { version: 1, nodes: [
      { id: 'notice', label: 'Surface notices', kind: 'notice', payload: 'notices.json', redistributable: true },
      { id: 'models', label: 'Surface models', kind: 'payload', payload: 'models.json', notices: ['notice'], redistributable: true, when: { hand: true } },
      { id: 'extra', label: 'Surface extra', kind: 'payload', payload: 'extra.json', notices: ['notice'], redistributable: true, when: { settings: { extra: true } } },
    ] });
    await write('notices.json', { version: 2, files: [{ from: 'bin', include: ['LICENSE.txt'], redistributable: true }] });
    await write('models.json', payload);
    await write('extra.json', { version: 2, files: [{ from: 'dependency:surface-extra', include: ['**'], redistributable: true }] });
  } else if (options.mesh) {
    // A mesh layer ships runtime files only; its dependency is reached through the reviewed vendor paths alone.
    await write('xrb-mesh-payload.json', { version: 2, files: [{ from: 'runtime', include: ['**/*'], redistributable: true }], vendorPathExceptions: 'LICENSES/vendor-path-reviews.json' });
    await write('LICENSES/vendor-path-reviews.json', { version: 1, files: [{ dependency: 'surface-models', dependencyPath: 'model.bin', path: 'model.bin', sha256: sha(MODEL),
      findings: { count: 1, sha256: '1'.repeat(64) }, reason: 'Reviewed supplier build metadata' }] });
  } else await write('bin/xrb-runtime.json', payload);
  await write('bin/surface.dll', 'DLL'); await write('bin/LICENSE.txt', 'TERMS');
  if (options.body !== undefined) await write('package/prepare-deps.mjs', `import fs from 'node:fs/promises'; import path from 'node:path';
export async function prepare(options) {
  const { pathToFileURL } = await import('node:url');
  if ((await import(pathToFileURL(options.pluginApi))).PLUGIN_API_VERSION !== 1) throw new Error('plugin API not importable');
  (globalThis.dependencyPreparations ??= []).push({ ...options, log: undefined, signal: undefined });
  options.log('downloading 13 B from the supplier archive');
  const dest = path.join(options.dependencyRoot, options.dependency.dest);
  ${options.body}
}`);
  const owner: DeliveryOwner = options.mesh ? { key: 'workspace:surface', sourceRoot: plugin, dependencyRoot, bin: plugin, settings: {}, consumer: 'mesh:surface' }
    : { key: 'workspace:surface', sourceRoot: plugin, dependencyRoot, bin: path.join(plugin, 'bin'), settings: {} };
  const use = { hand: true, mesh: false, context: 'embedded' as const, settings: {} };
  const place = async (files: Record<string, string> = { 'model.bin': MODEL, 'sub/table.txt': 'TABLE' }) => {
    for (const [name, value] of Object.entries(files)) { const file = path.join(dependencyRoot, 'surface/models', name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, value); }
  };
  (globalThis as any).dependencyPreparations = [];
  return { root, workspace, plugin, dependencyRoot, owner, use, place };
}
const run = (f: Awaited<ReturnType<typeof fixture>>, lines: string[] = [], use = f.use) => prepareDeliveryDependencies([f.owner], use, { core, workspace: f.workspace, log: line => lines.push(line) });

test('the dependency check reports ready, or needed with the file that is missing or differs', async t => {
  const f = await fixture(t);
  assert.deepEqual(await checkPluginDependency(f.owner, 'surface-models'), { ready: false, reason: 'surface/models/model.bin is missing' });
  await f.place({ 'model.bin': MODEL });
  assert.deepEqual(await checkPluginDependency(f.owner, 'surface-models'), { ready: false, reason: 'surface/models/sub/table.txt is missing' });
  await f.place({ 'sub/table.txt': 'CHANGED' });
  assert.deepEqual(await checkPluginDependency(f.owner, 'surface-models'), { ready: false, reason: 'surface/models/sub/table.txt differs from its pin' });
  await f.place();
  await fs.writeFile(path.join(f.dependencyRoot, 'surface/models/unpinned.txt'), 'IGNORED');
  assert.deepEqual(await checkPluginDependency(f.owner, 'surface-models'), { ready: true }, 'only pinned files are read');
  await assert.rejects(checkPluginDependency(f.owner, 'unknown'), /No unique pinned payload dependency/, 'an undeclared id is a declaration error, not a missing dependency');
});

test('Build lists only dependencies projected by payloads the app uses', async t => {
  const legacy = await fixture(t);
  assert.deepEqual((await usedPluginDependencies([legacy.owner], legacy.use)).map(used => used.dependency.id), ['surface-models'], 'a version 2 bin inventory projects its dependency');
  const graph = await fixture(t, { graph: true });
  assert.deepEqual((await usedPluginDependencies([graph.owner], graph.use)).map(used => used.dependency.id), ['surface-models']);
  assert.deepEqual((await usedPluginDependencies([graph.owner, { ...graph.owner, settings: { extra: true } }], graph.use)).map(used => used.dependency.id), ['surface-models', 'surface-extra'],
    'a node selected by any role of the plugin is used');
  assert.deepEqual(await usedPluginDependencies([graph.owner], { ...graph.use, hand: false }), [], 'an excluded node projects nothing');
  assert.deepEqual(await usedPluginDependencies([], graph.use), [], 'a plugin the app does not use is not read');
});

test('the payload of a mesh layer uses the dependencies its reviewed vendor paths name, and Build prepares them or names them', async t => {
  const f = await fixture(t, { mesh: true });
  assert.deepEqual((await usedPluginDependencies([f.owner], f.use)).map(used => [used.owner.key, used.dependency.id]), [['workspace:surface', 'surface-models']]);
  assert.deepEqual(await usedPluginDependencies([{ ...f.owner, consumer: 'provider:surface' }], f.use), [], 'a mesh payload is read only for the selected mesh layer');
  await assert.rejects(run(f), /^Error: workspace:surface: dependency surface-models is not prepared \(surface\/models\/model\.bin is missing\)/);
  const exported = await fixture(t, { mesh: true, exported: true, body: writeModels });
  await run(exported);
  assert.deepEqual((globalThis as any).dependencyPreparations.map((call: { owner: string; dependency: { id: string } }) => [call.owner, call.dependency.id]), [['workspace:surface', 'surface-models']]);
  assert.deepEqual(await checkPluginDependency(exported.owner, 'surface-models'), { ready: true });
});

test('a missing dependency without a declared preparation stops Build before resolving, naming it, its plugin and the next step', async t => {
  const f = await fixture(t);
  await assert.rejects(run(f), (error: Error) => {
    assert.equal(error.message, "workspace:surface: dependency surface-models is not prepared (surface/models/model.bin is missing); prepare it with the plugin's documented step, then Build again");
    return true;
  });
  await f.place();
  await run(f);
  const unused = await fixture(t, { graph: true });
  await run(unused, [], { ...unused.use, hand: false });
});

const noPath = (f: Awaited<ReturnType<typeof fixture>>, message: string) => {
  for (const root of [f.root, f.root.replaceAll('\\', '/')]) assert.ok(!message.includes(root), `no absolute path: ${message}`);
  return message;
};

test('an unreadable payload is left to resolution, which names the prerequisite without an absolute path', async t => {
  const f = await fixture(t, { graph: true });
  await fs.rm(path.join(f.plugin, 'models.json'));
  assert.deepEqual(await usedPluginDependencies([f.owner], f.use), [], 'a payload that cannot be read projects nothing here');
  await run(f);
  await assert.rejects(resolvePrerequisites([f.owner], f.use), (error: Error) => {
    assert.equal(noPath(f, error.message), 'Prerequisite workspace:surface/models (Surface models) blocked: declared file or prepared generation missing or unreadable. Prepare or rebuild this prerequisite and its notices before Build.');
    return true;
  });
});

test('an undeclared dependency or an unreadable deps.json names the plugin and the dependency, without an absolute path', async t => {
  const unknown = await fixture(t);
  await fs.writeFile(path.join(unknown.plugin, 'bin/xrb-runtime.json'), JSON.stringify({ version: 2, files: [{ from: 'dependency:surface-unknown', include: ['**'], redistributable: true }] }));
  await assert.rejects(run(unknown), (error: Error) => {
    assert.equal(noPath(unknown, error.message), 'workspace:surface: dependency surface-unknown: No unique pinned payload dependency');
    return true;
  });
  const undeclared = await fixture(t);
  await fs.rm(path.join(undeclared.plugin, 'deps.json'));
  await assert.rejects(run(undeclared), (error: Error) => {
    assert.equal(noPath(undeclared, error.message), 'workspace:surface: dependency surface-models: deps.json is missing or unreadable');
    return true;
  });
  const unpinned = await fixture(t);
  await fs.rm(path.join(unpinned.plugin, 'deps.lock.json'));
  await assert.rejects(run(unpinned), (error: Error) => {
    assert.equal(noPath(unpinned, error.message), 'workspace:surface: dependency surface-models: deps.json, deps.lock.json or a pinned file is unreadable');
    return true;
  });
});

test('a failing preparation names the plugin and the dependency, without an absolute path', async t => {
  const refused = await fixture(t, { exported: true, body: `throw new Error('the supplier refused the download');` });
  await assert.rejects(run(refused), (error: Error) => {
    assert.equal(error.message, 'workspace:surface: dependency surface-models: preparation failed: the supplier refused the download');
    return true;
  });
  const unwritable = await fixture(t, { exported: true, body: `await fs.readFile(path.join(dest, 'absent.bin'));` });
  await assert.rejects(run(unwritable), (error: Error) => {
    assert.equal(noPath(unwritable, error.message), 'workspace:surface: dependency surface-models: preparation failed: a file could not be read or written');
    return true;
  });
  const posix = await fixture(t, { exported: true, body: `throw new Error('cannot write /home/builder/deps/model.bin');` });
  await assert.rejects(run(posix), /: preparation failed: a file could not be read or written$/, 'a POSIX absolute path is kept out');
});

test('a preparation error that holds a URL, a program name or a one-segment word is kept verbatim', async t => {
  const kept = async (body: string, message: string) => {
    const f = await fixture(t, { exported: true, body });
    await assert.rejects(run(f), (error: Error) => {
      assert.equal(error.message, `workspace:surface: dependency surface-models: preparation failed: ${message}`);
      return true;
    });
  };
  await kept(`throw new Error('download failed: HTTP 404 from https://example.com/surface-models.zip');`, 'download failed: HTTP 404 from https://example.com/surface-models.zip');
  await kept(`throw new Error('download failed: http://example.com/a/b.zip');`, 'download failed: http://example.com/a/b.zip');
  await kept(`const { spawn } = await import('node:child_process'); await new Promise((_, reject) => spawn('xrb-missing-tool').on('error', reject));`, 'spawn xrb-missing-tool ENOENT');
  await kept(`throw new Error('the supplier refused /api');`, 'the supplier refused /api');
});

const writeModels = `await fs.mkdir(path.join(dest, 'sub'), { recursive: true }); await fs.writeFile(path.join(dest, 'model.bin'), 'SURFACE MODEL'); await fs.writeFile(path.join(dest, 'sub/table.txt'), 'TABLE');`;

test('Build prepares a missing dependency through its plugin, checks it against its pins and continues', async t => {
  const f = await fixture(t, { exported: true, body: writeModels }), lines: string[] = [];
  await run(f, lines);
  const calls = (globalThis as any).dependencyPreparations;
  assert.equal(calls.length, 1);
  assert.deepEqual({ dependency: calls[0].dependency, owner: calls[0].owner, sourceRoot: calls[0].sourceRoot, dependencyRoot: calls[0].dependencyRoot, core: calls[0].core, workspace: calls[0].workspace },
    { dependency: { id: 'surface-models', kind: 'dir', dest: 'surface/models' }, owner: 'workspace:surface', sourceRoot: f.plugin, dependencyRoot: f.dependencyRoot, core, workspace: f.workspace });
  assert.deepEqual(lines, ['preparing dependency surface-models of workspace:surface (surface/models/model.bin is missing)', 'downloading 13 B from the supplier archive', 'prepared dependency surface-models of workspace:surface']);
  assert.deepEqual(await checkPluginDependency(f.owner, 'surface-models'), { ready: true });
  await run(f);
  assert.equal(calls.length, 1, 'a dependency that matches its pins is not prepared again');
  await fs.writeFile(path.join(f.dependencyRoot, 'surface/models/model.bin'), 'STALE');
  await run(f);
  assert.equal(calls.length, 2, 'a dependency that differs from its pins is prepared again');
});

test('a preparation that writes the wrong bytes fails Build naming the first mismatching file', async t => {
  const wrong = await fixture(t, { exported: true, body: `${writeModels} await fs.writeFile(path.join(dest, 'sub/table.txt'), 'WRONG');` });
  await assert.rejects(run(wrong), /workspace:surface: dependency surface-models was prepared, but it does not match its pins: surface\/models\/sub\/table\.txt differs from its pin/);
  const empty = await fixture(t, { exported: true, body: '' });
  await assert.rejects(run(empty), /was prepared, but it does not match its pins: surface\/models\/model\.bin is missing/);
});

test('concurrent Builds share one preparation of the same dependency, and an unused dependency is never prepared', async t => {
  const f = await fixture(t, { exported: true, body: `await new Promise(resolve => setTimeout(resolve, 50)); ${writeModels}` });
  await Promise.all([run(f), run(f)]);
  assert.equal((globalThis as any).dependencyPreparations.length, 1);
  const unused = await fixture(t, { graph: true, exported: true, body: writeModels });
  await run(unused, [], { ...unused.use, hand: false });
  assert.equal((globalThis as any).dependencyPreparations.length, 0);
});

test('the preparation list reports a missing plugin dependency for Build only, and its entry prepares it through the plugin', async t => {
  const f = await fixture(t, { exported: true, body: writeModels }), lines: string[] = [];
  const server = createServer({ repo: core, workspace: f.workspace, port: await freePort() });
  t.after(() => server.close());
  const list = server.panel.preparations, build = { action: 'package' as const, delivery: { owners: [f.owner], use: f.use } };
  const pending = await list.pending(build, ['delivery-runtimes', 'plugin-dependencies']);
  assert.deepEqual(pending.map(item => [item.entry.id, item.reason]), [['plugin-dependencies', 'workspace:surface: dependency surface-models is not prepared (surface/models/model.bin is missing).']]);
  assert.equal(list.refusal(pending, build), null, 'Build prepares it in its own job');
  for (const action of ['notice', 'rebuild', 'run'] as const)
    assert.ok(!(await list.pending({ action }, ['plugin-dependencies'])).length, `${action} does not know which dependencies a package needs`);
  const ctx: JobContext = { line: line => lines.push(line), async run() { throw new Error('no process expected'); } };
  assert.equal(await list.prepare(pending, build, ctx), false);
  assert.deepEqual((globalThis as any).dependencyPreparations.map((call: { dependency: { id: string } }) => call.dependency.id), ['surface-models']);
  assert.ok(lines.includes('prepared dependency surface-models of workspace:surface'), lines.join('\n'));
  assert.deepEqual(await list.pending(build, ['plugin-dependencies']), [], 'a prepared dependency that matches its pins is ready');
});

test('Cancel during the Build check of a large pinned dependency ends the job before the hash finishes', async t => {
  const f = await fixture(t);
  const size = 64 * 1024 * 1024, chunks = size / (64 * 1024);
  // A prepared dependency that matches its pins: only the check hashes it, and nothing is left for its preparation to do.
  const bytes = Buffer.alloc(size), lock = path.join(f.plugin, 'deps.lock.json');
  await f.place({ 'sub/table.txt': 'TABLE' }); await fs.writeFile(path.join(f.dependencyRoot, 'surface/models/model.bin'), bytes);
  await fs.writeFile(lock, JSON.stringify({ ...JSON.parse(await fs.readFile(lock, 'utf8')), 'surface/models/model.bin': createHash('sha256').update(bytes).digest('hex') }));
  const server = createServer({ repo: core, workspace: f.workspace, port: await freePort() });
  t.after(() => server.close());
  const panel = server.panel as unknown as { prepareFor(ctx: JobContext, request: unknown, only?: readonly string[]): Promise<boolean>; jobs: typeof server.panel.jobs };
  const build = { action: 'package' as const, delivery: { owners: [f.owner], use: f.use } };
  let checks = 0;
  const job = panel.jobs.start('package', null, 'Package', async ctx => {
    // Each pinned-file chunk asks the job's signal; Cancel lands a few chunks into the hash of model.bin.
    const signal = ctx.signal!, own = signal.throwIfAborted.bind(signal);
    Object.defineProperty(signal, 'throwIfAborted', { value: () => { if (++checks === 8) panel.jobs.cancel(job.id); own(); } });
    await panel.prepareFor(ctx, build, ['delivery-runtimes', 'plugin-dependencies']);
    ctx.line('preparations checked');
  });
  const ended = await panel.jobs.wait(job);
  assert.equal(ended.state, 'cancelled', ended.lines.join('\n'));
  assert.ok(checks >= 8 && checks < chunks / 4, `the hash stopped at the cancel, not after all ${chunks} chunks (signal checks: ${checks})`);
  assert.ok(!ended.lines.includes('preparations checked'), ended.lines.join('\n'));
  assert.ok(!ended.lines.some(line => line.includes('dependency surface-models:')), `Cancel is not reported as a dependency error:\n${ended.lines.join('\n')}`);
});
