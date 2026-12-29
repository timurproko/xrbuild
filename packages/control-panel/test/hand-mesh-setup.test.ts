import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { Readable } from 'node:stream';
import { meshSetupOwners, meshSetupPlan, installMeshSetup, MeshSetupUnavailable, setupProgress, formatSetupProgress, neededKind, receiveMeshSetupInput, meshSetupInputRoot } from '../src/hand-mesh-setup.ts';
import { handMeshRegistry } from '../src/hand-mesh-plugins.ts';
import { resolvePluginCatalog } from '../src/extension-catalog.ts';
import { restartBlocker } from '../src/launch-blockers.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { meshRuntimeReceipt, resolveMeshRuntime, MeshRuntimeStale, MESH_RUNTIME_RECEIPT } from '../src/hand-mesh-runtime.ts';
import { appendJobLine } from '../ui/shared/models/job-lines.ts';

const core = path.resolve(import.meta.dirname, '../../..');
const handMesh = { version: 2, id: 'surface', label: 'Fixture hand mesh', program: 'python/python.exe', args: [], runtime: { id: 'fixture-mesh', generation: 'g1' },
  capabilities: ['final-pose-observations-v1'], settingsVersion: 1, settings: [{ key: 'quality', label: 'Quality', type: 'number', min: 1, max: 3, default: 2 }] };
// A stand-in installer: it records the call instead of downloading anything.
const setupModule = `export const calls = [];
export function plan(options) { globalThis.fixturePlan = options; return { consent: 'c0ffee', destination: 'home/g1', downloadBytes: 2097152, installedBytes: 4194304, licences: ['MIT'],
  items: [{ kind: 'asset', name: 'model', version: '1', publisher: 'Example', licence: 'MIT', bytes: 2097152, url: 'https://example.invalid/m', sha256: 'x' }] }; }
export async function status(options) { globalThis.fixtureStatus = options; return { cpu: { installed: false } }; }
export async function install(options) { globalThis.fixtureInstall = options; options.onProgress({ step: 'download', done: 1048576, total: 2097152 }); options.onProgress({ step: 'self-check' }); }`;

test('post-processing plugins offer their prerequisite setup and stay selectable before it runs', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'ds-mesh-setup' }), plugin = path.join(workspace, 'plugins', 'fixture-mesh');
  try {
    await fs.mkdir(path.join(plugin, 'setup'), { recursive: true });
    await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Fixture mesh', type: 'plugin', version: '1.0.0', exports: { 'mesh-runtime-setup': './setup/runtime-setup.mjs' }, handMesh }));
    await fs.writeFile(path.join(plugin, 'setup', 'runtime-setup.mjs'), setupModule);
    const [entry] = (await handMeshRegistry(await resolvePluginCatalog(workspace, core, true), { userRoot: path.join(workspace, 'user') })).plugins;
    assert.equal(entry.available, false); assert.equal(entry.needsSetup, true, 'a missing runtime is a setup step, not an unavailable plugin');
    assert.deepEqual([...await meshSetupOwners(core, workspace)], ['workspace:fixture-mesh']);
    const plan = await meshSetupPlan(core, workspace, 'workspace:fixture-mesh');
    assert.equal(plan.pluginName, 'Fixture');
    assert.equal(entry.label, 'Fixture hand mesh', 'setup presentation leaves the declaration alone');
    assert.deepEqual({ consent: plan.consent, installed: plan.installed, items: plan.items }, { consent: 'c0ffee', installed: false,
      items: [{ name: 'model', version: '1', publisher: 'Example', licence: 'MIT', bytes: 2097152 }] }, 'the plan exposes sizes and licences, not download URLs');
    assert.equal(plan.steps, null, 'a plan that declares no steps gets no step counter');
    const { pathToFileURL } = await import('node:url');
    for (const options of [(globalThis as any).fixturePlan, (globalThis as any).fixtureStatus]) {
      assert.equal(options.core, core);
      assert.equal((await import(pathToFileURL(options.pluginApi).href)).PLUGIN_API_VERSION, 1);
    }
    const lines: string[] = [];
    await installMeshSetup(core, workspace, 'workspace:fixture-mesh', 'c0ffee', { line: text => lines.push(text), run: async () => {} });
    const options = (globalThis as any).fixtureInstall;
    assert.equal((await import(pathToFileURL(options.pluginApi).href)).PLUGIN_API_VERSION, 1);
    assert.equal(options.consent, 'c0ffee'); assert.equal(options.owner, 'workspace:fixture-mesh'); assert.equal(options.core, core); assert.equal(options.workspace, workspace);
    assert.equal(lines[0], 'Installing Fixture mesh.'); assert.deepEqual(lines.slice(1), ['download: 1.0 MB of 2.0 MB (50%)', 'self-check…', 'Fixture mesh installed.']);
    await assert.rejects(meshSetupPlan(core, workspace, 'workspace:missing'), MeshSetupUnavailable);
    const abort = new AbortController(); abort.abort();
    await assert.rejects(installMeshSetup(core, workspace, 'workspace:fixture-mesh', 'c0ffee', { line: () => {}, run: async () => {} }, abort.signal), /abort/i, 'a cancelled install is never reported as installed');
    assert.equal((globalThis as any).fixtureInstall.signal, abort.signal, 'the setup receives the cancel signal');
    assert.match(restartBlocker(['mesh-setup']) ?? '', /post-processing install/);
  } finally {
    delete (globalThis as any).fixtureInstall;
  }
});

test('every setup reports progress through one shape that core validates and formats', () => {
  const line = (raw: unknown) => { const event = setupProgress(raw); return event && formatSetupProgress(event); };
  assert.equal(line({ step: 'download', done: 1048576, total: 2097152, file: 'model.bin' }), 'download: 1.0 MB of 2.0 MB (50%)', 'bytes are the default unit');
  assert.equal(line({ step: 'self-check', done: 3, total: 7, unit: 'items', detail: 'torch' }), 'self-check: 3 of 7 (42%) · torch');
  assert.equal(line({ step: 'unpack' }), 'unpack…');
  for (const bad of [null, {}, { step: 'Download!' }, { step: 'x', total: -1 }, { step: 'x', total: 0 }, { step: 'x', done: 1, total: 'a' }, { step: 'x', unit: 'files', total: 2 }])
    assert.equal(setupProgress(bad), null, JSON.stringify(bad));
  assert.equal(setupProgress({ step: 'x', done: 9, total: 4, unit: 'items' })?.done, 4, 'done never passes total');
  assert.equal(setupProgress({ step: 'x', detail: 'ab'.padEnd(200, 'c') })?.detail?.length, 80, 'detail is single-line and bounded');
});

// Reported in the Install prerequisites dialog: a download appended a log line for every 0.1 MB and packages one per
// poll. Each byte count is logged once per whole percent, and the log shows one line per step that updates in place.
test('an install logs a byte count once per whole percent and its log keeps one line per step', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'ds-mesh-progress' }), plugin = path.join(workspace, 'plugins', 'fixture-mesh');
  await fs.mkdir(path.join(plugin, 'setup'), { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Fixture mesh', type: 'plugin', version: '1.0.0', exports: { 'mesh-runtime-setup': './setup/runtime-setup.mjs' }, handMesh }));
  // A 53.3 MB download in 64 KiB chunks, then a 330.5 MB package step polled from its cache and closed by its wheel
  // count, as core's shared Python reports it, then a self-check that names each module it imports.
  await fs.writeFile(path.join(plugin, 'setup', 'runtime-setup.mjs'), setupModule.replace(/export async function install[\s\S]*$/, `export async function install({ onProgress }) {
  for (let done = 0, total = 55889510; done < total;) { done = Math.min(total, done + 65536); onProgress({ step: 'download', done, total }); }
  onProgress({ step: 'unpack' });
  for (const mb of [0, 0.7, 7.4, 16.2, 29.3, 39.5, 62.0, 83.3, 105.3, 130.1, 151.9, 214.8, 290.6, 330.5]) onProgress({ step: 'packages', done: Math.round(mb * 1048576), total: 346554368 });
  onProgress({ step: 'packages', done: 12, total: 12, unit: 'items' });
  for (const [i, name] of ['numpy', 'torch', 'example_mesh'].entries()) onProgress({ step: 'self-check', done: i + 1, total: 3, unit: 'items', detail: name });
}`));
  const logged: string[] = [], shown: string[] = [];
  await installMeshSetup(core, workspace, 'workspace:fixture-mesh', 'c0ffee', { line: text => { logged.push(text); appendJobLine(shown, text); }, run: async () => {} },
    undefined, null, false, null, null, ['download', 'unpack', 'packages', 'self-check']);
  const percents = logged.filter(line => line.startsWith('download: ')).map(line => Number(/\((\d+)%\)$/.exec(line)![1]));
  assert.deepEqual(percents, Array.from({ length: 101 }, (_, i) => i), 'one download line per whole percent, from 0% to 100%');
  assert.deepEqual(shown, ['Installing Fixture mesh.', 'Step 1 of 4: download', 'download: 53.3 MB of 53.3 MB (100%)', 'Step 2 of 4: unpack', 'unpack…',
    'Step 3 of 4: packages', 'packages: 12 of 12 (100%)', 'Step 4 of 4: self-check',
    'self-check: 1 of 3 (33%) · numpy', 'self-check: 2 of 3 (66%) · torch', 'self-check: 3 of 3 (100%) · example_mesh', 'Fixture mesh installed.']);
});

test('a setup with install kinds needs the kind its saved settings call for', async () => {
  const kinds = [{ id: 'cpu', label: 'CPU runtime' }, { id: 'gpu', label: 'GPU runtime', requires: { setting: 'device', value: 'gpu' } }];
  const module = (installed: string[]) => ({ setupKinds: kinds, plan: () => ({}) as any, install: async () => {},
    status: async () => Object.fromEntries(kinds.map(k => [k.id, { installed: installed.includes(k.id) }])) });
  assert.equal((await neededKind(module([]), { device: 'cpu' }))?.id, 'cpu', 'the CPU runtime first');
  assert.equal(await neededKind(module(['cpu']), { device: 'cpu' }), null, 'nothing more for the CPU device');
  assert.equal((await neededKind(module(['cpu']), { device: 'gpu' }))?.id, 'gpu', 'the GPU device needs the GPU runtime');
  assert.equal(await neededKind(module(['cpu', 'gpu']), { device: 'gpu' }), null);
  assert.equal(await neededKind({ plan: () => ({}) as any, install: async () => {} }, {}), null, 'no declared kinds: the single setup');
});

test('a runtime prepared for an older plugin version needs setup, and Install re-checks it without downloading', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'ds-mesh-stale' }), plugin = path.join(workspace, 'plugins', 'fixture-mesh'), userRoot = path.join(workspace, 'user');
  const runtime = path.join(userRoot, 'plugins', 'fixture-mesh', 'g1');
  try {
    await fs.mkdir(path.join(plugin, 'setup'), { recursive: true }); await fs.mkdir(path.join(runtime, 'python'), { recursive: true });
    await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Fixture mesh', type: 'plugin', version: '1.0.0', exports: { 'mesh-runtime-setup': './setup/runtime-setup.mjs' }, handMesh }));
    await fs.writeFile(path.join(plugin, 'setup', 'runtime-setup.mjs'), setupModule.replace(`installed: false`, `installed: true`)
      + `\nexport async function refresh(options) { globalThis.fixtureRefresh = options; }`);
    await fs.writeFile(path.join(runtime, 'python', 'python.exe'), 'fake-not-executed');
    const declaration = handMeshDeclaration(handMesh), owner = { owner: 'workspace:fixture-mesh', sourceRoot: plugin, declaration };
    await fs.writeFile(path.join(runtime, MESH_RUNTIME_RECEIPT), JSON.stringify(await meshRuntimeReceipt(owner, runtime)));
    const entry = async () => (await handMeshRegistry(await resolvePluginCatalog(workspace, core, true), { userRoot })).plugins[0];
    assert.equal((await entry()).available, true, 'a current receipt is usable');
    await fs.writeFile(path.join(plugin, 'setup', 'runtime-setup.mjs'), `${await fs.readFile(path.join(plugin, 'setup', 'runtime-setup.mjs'), 'utf8')}\n// plugin update`);
    await assert.rejects(resolveMeshRuntime(owner, { userRoot, inputs: true }), MeshRuntimeStale);
    const stale = await entry();
    assert.deepEqual([stale.available, stale.needsSetup], [false, true], 'a plugin update shows as a setup step, never as Ready');
    assert.match(stale.reason, /another plugin version/);
    const plan = await meshSetupPlan(core, workspace, 'workspace:fixture-mesh');
    assert.deepEqual([plan.installed, plan.refresh], [true, true]);
    const lines: string[] = [];
    await installMeshSetup(core, workspace, 'workspace:fixture-mesh', plan.consent, { line: text => lines.push(text), run: async () => {} }, undefined, plan.kind, plan.refresh);
    assert.equal((globalThis as any).fixtureRefresh.owner, 'workspace:fixture-mesh');
    const { pathToFileURL } = await import('node:url');
    assert.equal((await import(pathToFileURL((globalThis as any).fixtureRefresh.pluginApi).href)).PLUGIN_API_VERSION, 1);
    assert.equal((globalThis as any).fixtureInstall, undefined, 'nothing is downloaded or reinstalled');
    assert.match(lines.at(-1) ?? '', /ready/);
  } finally {
    delete (globalThis as any).fixtureRefresh; delete (globalThis as any).fixtureInstall;
  }
});

test('a setup can ask for a local file: the plan names it, the copy stays private and reaches install as from', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'ds-mesh-input' }), plugin = path.join(workspace, 'plugins', 'fixture-mesh'), userRoot = path.join(workspace, 'user');
  try {
    await fs.mkdir(path.join(plugin, 'setup'), { recursive: true });
    await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Fixture mesh', type: 'plugin', version: '1.0.0', exports: { 'mesh-runtime-setup': './setup/runtime-setup.mjs' }, handMesh }));
    await fs.writeFile(path.join(plugin, 'setup', 'runtime-setup.mjs'), setupModule.replace(`licences: ['MIT'],`, `licences: ['MIT'], input: { label: 'Licensed archive (model.zip)', accept: '.ZIP' },`)
      .replace('globalThis.fixtureInstall = options;', 'globalThis.fixtureInstall = { ...options, content: (await import("node:fs/promises")).readFile(options.from, "utf8") };'));
    const plan = await meshSetupPlan(core, workspace, 'workspace:fixture-mesh');
    assert.deepEqual(plan.input, { label: 'Licensed archive (model.zip)', accept: '.zip' });
    const received = await receiveMeshSetupInput(Readable.from([Buffer.from('licensed bytes')]), '.zip', userRoot);
    assert.equal(path.dirname(received.file), meshSetupInputRoot(userRoot), 'copies live in the private user folder, never in a workspace or repository');
    await installMeshSetup(core, workspace, 'workspace:fixture-mesh', plan.consent, { line: () => {}, run: async () => {} }, undefined, plan.kind, false, received.file);
    assert.equal((globalThis as any).fixtureInstall.from, received.file);
    assert.equal(await (globalThis as any).fixtureInstall.content, 'licensed bytes');
    await assert.rejects(receiveMeshSetupInput(Readable.from([]), '.zip', userRoot), /empty/);
    await assert.rejects(receiveMeshSetupInput(Readable.from([Buffer.from('x')]), '.exe/..', userRoot), /Unsupported/);
    assert.deepEqual(await fs.readdir(meshSetupInputRoot(userRoot)), [path.basename(received.file)], 'a rejected copy leaves nothing behind');
  } finally {
    delete (globalThis as any).fixtureInstall;
  }
});

test('an install counts the steps its plan declares, never backwards and never past the total', async () => {
  const { setupSteps, stepCounter } = await import('../src/hand-mesh-setup.ts');
  assert.deepEqual(setupSteps(['download', 'python', 'packages']), ['download', 'python', 'packages']);
  for (const invalid of [undefined, [], ['Download'], ['a', 'a'], Array.from({ length: 17 }, (_, i) => `s${i}`), 'download']) assert.equal(setupSteps(invalid), null, JSON.stringify(invalid));
  const lines: string[] = [], count = stepCounter(['download', 'unpack', 'python', 'packages'], text => lines.push(text));
  for (const step of ['download', 'download', 'unpack', 'download', 'python', 'self-check', 'packages', 'python']) count(step);
  assert.deepEqual(lines, ['Step 1 of 4: download', 'Step 2 of 4: unpack', 'Step 3 of 4: python', 'Step 4 of 4: packages'],
    'a step reported again (the uv download after unpack) keeps the count; an undeclared step changes nothing');
  const none: string[] = []; const uncounted = stepCounter(null, text => none.push(text)); uncounted('download');
  assert.deepEqual(none, [], 'without declared steps nothing is counted, so the title shows no counter');
});
