import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { usedPluginDependencies } from '../src/delivery-dependency-setup.ts';
import { pendingDeliveryRuntimes, prepareDeliveryRuntimes } from '../src/delivery-runtime-setup.ts';
import { resolvePrerequisites, type DeliveryNode, type DeliveryOwner } from '../src/delivery-prerequisites.ts';
import { deliveryRuntimeDeclaration } from '../src/delivery-runtime.ts';
import { resolvePluginCatalog } from '../src/extension-catalog.ts';
import { meshRuntimeReceipt, MESH_RUNTIME_RECEIPT } from '../src/hand-mesh-runtime.ts';
import { effectiveSettings, pluginMeta, type SettingValue } from '../src/plugin-manager.ts';
import { copyContent } from '../src/package-content.ts';
import { peFixture } from './pe.fixture.ts';
import { fallbackRuntime, strictRuntime, writeConditionalRuntimePlugin } from './fixtures/conditional-runtime-plugin.ts';

const core = path.resolve(import.meta.dirname, '../../..');
// Keep this exact public revision: it is the frozen pre-API compatibility lane, not the previous PR head.
const legacyRevision = '4cc0f6616ef6d5a35dadaeb97ec332f47894248d';
const use = { hand: true, mesh: false, context: 'embedded' as const, settings: {} };
const ownerKey = 'workspace:tracker';
const notice = { id: 'notice', label: 'Tracker notices', kind: 'notice', payload: 'notices.json', redistributable: true };
const standard = { id: 'standard', label: 'Standard engine', kind: 'payload', payload: 'standard.json', when: { settings: { engine: 'standard' } }, notices: ['notice'], redistributable: true };
const accelerated = { id: 'accelerated-runtime', label: 'Accelerated runtime', kind: 'runtime', payload: 'package/strict.json', when: { settings: { engine: 'accelerated' } }, runtime: strictRuntime, notices: ['notice'], redistributable: true, to: '.' } as const;
const graph = { version: 1, nodes: [notice, standard, accelerated] };
const fallbackNotice = 'Optional fallback calibration table, version 1\n';

const preparation = `import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
export async function prepare({ node, owner, sourceRoot, userRoot, pluginApi }) {
  const { deliveryRuntimeDeclaration, meshRuntimeReceipt, MESH_RUNTIME_RECEIPT } = await import(pathToFileURL(pluginApi).href);
  const profile = { 'accelerated-v1': 'engine-strict.json', 'accelerated-with-fallback-v1': 'engine-retry.json' }[node.runtime.generation];
  const prepared = path.join(userRoot, 'plugins', node.runtime.id, node.runtime.generation);
  await fs.mkdir(prepared, { recursive: true });
  for (const [source, dest] of [[profile, node.runtime.program], ['app_tracker.dll', 'app_tracker.dll']]) {
    await fs.copyFile(path.join(sourceRoot, 'bin', source), path.join(prepared, dest));
  }
  const receipt = await meshRuntimeReceipt({ owner, sourceRoot, declaration: deliveryRuntimeDeclaration(node) }, prepared);
  await fs.writeFile(path.join(prepared, MESH_RUNTIME_RECEIPT), JSON.stringify(receipt));
}`;

async function fixture(t: TestContext) {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'runtime-compat' }));
  const workspace = path.join(root, 'workspace');
  const { plugin, manifest, write } = await writeConditionalRuntimePlugin(workspace);
  const bin = path.join(plugin, 'bin'), dependencyRoot = path.join(workspace, 'third_party'), userRoot = path.join(root, 'user');
  const writeManifest = (value: unknown = manifest) => write('xrb-plugin.json', { exports: { 'delivery-runtime-setup': './package/prepare.mjs' }, ...value as object });
  const entry = (from: string, ...include: string[]) => ({ from, include, redistributable: true });
  const payload = (files: ReturnType<typeof entry>[]) => ({ version: 2, files });
  await writeManifest();
  await write('xrb-delivery.json', graph);
  await write('package/prepare.mjs', preparation);
  await write('notices.json', payload([entry('bin', 'LICENSE.txt')]));
  await write('standard.json', payload([entry('bin', 'app_tracker.dll')]));
  const runtime = entry('runtime', 'engine.json', 'app_tracker.dll');
  await write('package/strict.json', payload([runtime]));
  await write('package/with-fallback.json', payload([runtime, entry('dependency:fallback-table', 'fallback.txt')]));
  await write('bin/LICENSE.txt', 'Permission to redistribute this example tracker fixture is granted.\n');
  await write('bin/app_tracker.dll', peFixture());
  await write('bin/engine-strict.json', { engine: 'accelerated', retry: false });
  await write('bin/engine-retry.json', { engine: 'accelerated', retry: true });
  await write('deps.json', { sources: [{ id: 'fallback-table', kind: 'file', dest: 'fallback/fallback.txt' }] });
  await write('deps.lock.json', { 'fallback/fallback.txt': createHash('sha256').update(fallbackNotice).digest('hex') });
  await fs.mkdir(path.join(dependencyRoot, 'fallback'), { recursive: true });
  await fs.writeFile(path.join(dependencyRoot, 'fallback/fallback.txt'), fallbackNotice);
  await fs.mkdir(userRoot);
  const owner = (settings: Record<string, unknown>, consumer = 'provider:tracker'): DeliveryOwner => ({ key: ownerKey, sourceRoot: plugin, dependencyRoot, bin, userRoot, consumer, settings });
  return { root, workspace, manifest, write, writeManifest, owner, userRoot, bin, plugin, dependencyRoot };
}

type LegacyCore = { catalog: typeof resolvePluginCatalog; settings: typeof effectiveSettings; resolve: typeof resolvePrerequisites };
async function loadLegacy(t: TestContext): Promise<LegacyCore> {
  const scratch = await temporaryDirectory(t, { prefix: 'legacy-runtime-core' });
  // The panel CI checkout already has full history. Archive public sources only; never fetch or run a second install.
  execFileSync('git', ['archive', '--format=tar', `--output=${path.join(scratch, 'legacy.tar')}`, legacyRevision,
    'package.json', 'packages/control-panel', 'packages/app-icon', 'packages/runtime', 'tools'], { cwd: core });
  execFileSync('tar', ['-xf', 'legacy.tar'], { cwd: scratch });
  await fs.unlink(path.join(scratch, 'legacy.tar'));
  const panel = path.join(scratch, 'packages/control-panel');
  const modules = path.join(panel, 'node_modules');
  await fs.mkdir(modules);
  // These external tools have identical versions in both panel lockfiles. Do not link current core workspace packages.
  for (const name of ['acorn', 'esbuild', 'typescript', 'yaml']) {
    const installed = await fs.realpath(path.join(core, 'packages/control-panel/node_modules', name));
    await fs.symlink(installed, path.join(modules, name), 'junction');
  }
  const load = (name: string) => import(pathToFileURL(path.join(panel, 'src', name)).href);
  return { catalog: (await load('extension-catalog.ts')).resolvePluginCatalog, settings: (await load('plugin-manager.ts')).effectiveSettings,
    resolve: (await load('delivery-prerequisites.ts')).resolvePrerequisites };
}

const names = (result: Awaited<ReturnType<typeof resolvePrerequisites>>) => result.plans.get(ownerKey)?.files.map(file => file.relative).sort();

// Compatibility plan: the same addon must load and stage its strict payload on the real frozen resolver.
test('the pinned pre-API core discovers the plugin without the opt-in and resolves only the strict runtime', async t => {
  const f = await fixture(t), legacy = await loadLegacy(t);
  const installed = path.join(f.userRoot, 'plugins', strictRuntime.id, strictRuntime.generation);
  await fs.mkdir(installed, { recursive: true });
  await fs.copyFile(path.join(f.bin, 'engine-strict.json'), path.join(installed, 'engine.json'));
  await fs.copyFile(path.join(f.bin, 'app_tracker.dll'), path.join(installed, 'app_tracker.dll'));
  const declaration = deliveryRuntimeDeclaration({ ...accelerated, notices: ['notice'], requires: [] } satisfies DeliveryNode);
  await fs.writeFile(path.join(installed, MESH_RUNTIME_RECEIPT), JSON.stringify(await meshRuntimeReceipt({ owner: ownerKey, sourceRoot: f.plugin, declaration }, installed)));
  await fs.writeFile(path.join(f.workspace, 'xrb-plugins.json'), JSON.stringify({ settings: { tracker: { engine: 'accelerated', fallback: true } } }));
  const catalog = await legacy.catalog(f.workspace);
  assert.deepEqual(catalog.problems, []);
  assert.deepEqual(catalog.selected.map(plugin => plugin.key), [ownerKey]);
  const settings = legacy.settings(catalog.selected[0].meta.settings!, catalog.prefs.settings.tracker);
  assert.deepEqual(settings, { library: '2', engine: 'accelerated', calibrationPath: '', minCameras: 0 });
  const selected = await legacy.resolve([f.owner(settings)], use);
  assert.deepEqual(names(selected), ['LICENSE.txt', 'app_tracker.dll', 'engine.json']);
  assert.deepEqual(JSON.parse(await fs.readFile(selected.plans.get(ownerKey)!.files.find(item => item.relative === 'engine.json')!.source!, 'utf8')), { engine: 'accelerated', retry: false });
  await selected.verify();

  await f.write('xrb-delivery.json', { ...graph, nodes: [notice, standard, { ...accelerated, when: { settings: { engine: 'accelerated', fallback: false } } }] });
  assert.deepEqual(names(await legacy.resolve([f.owner(settings)], use)), ['LICENSE.txt'], 'the former false-only predicate dropped the default');
  await f.writeManifest({ ...f.manifest, settings: [...f.manifest.settings, ...f.manifest.conditionalSettings] });
  const incompatible = await legacy.catalog(f.workspace);
  assert.deepEqual(incompatible.selected, []);
  assert.match(incompatible.problems.join('\n'), /settings\.fallback has an invalid shownWhen/);
});

// Opt-in plan: preparation, dependency projection, and final copied bytes follow one frozen provider choice.
test('current core prepares and copies one payload and does not apply the hidden opt-in to a different engine', async t => {
  const f = await fixture(t);
  const fields = (await pluginMeta(f.workspace, 'tracker')).settings!;
  const context = { core, workspace: f.workspace, log: () => {} };
  const build = async (saved: Record<string, SettingValue>, expected: { generation?: string; deps: string[]; files: string[]; retry?: boolean }, output: string) => {
    const owner = f.owner(effectiveSettings(fields, saved));
    assert.deepEqual(await pendingDeliveryRuntimes([owner], use, context), expected.generation ? [`Accelerated runtime (tracker-runtime/${expected.generation})`] : []);
    assert.deepEqual((await usedPluginDependencies([owner], use)).map(({ dependency }) => dependency.id), expected.deps);
    await prepareDeliveryRuntimes([owner], use, context);
    const selection = await resolvePrerequisites([owner], use);
    const where = path.join(f.root, output);
    await copyContent(selection.plans.get(ownerKey)!, where);
    await selection.verify();
    assert.deepEqual((await fs.readdir(where)).sort(), expected.files);
    if (expected.retry !== undefined) assert.deepEqual(JSON.parse(await fs.readFile(path.join(where, 'engine.json'), 'utf8')), { engine: 'accelerated', retry: expected.retry });
    return selection;
  };
  await build({ engine: 'accelerated' }, { generation: 'accelerated-v1', deps: [], files: ['LICENSE.txt', 'app_tracker.dll', 'engine.json'], retry: false }, 'strict');
  const selected = await build({ engine: 'accelerated', fallback: true }, { generation: 'accelerated-with-fallback-v1', deps: ['fallback-table'], files: ['LICENSE.txt', 'app_tracker.dll', 'engine.json', 'fallback.txt'], retry: true }, 'fallback');
  await build({ fallback: true }, { deps: [], files: ['LICENSE.txt', 'app_tracker.dll'] }, 'standard');
  await fs.unlink(path.join(f.dependencyRoot, 'fallback/fallback.txt'));
  await assert.rejects(resolvePrerequisites([f.owner({ engine: 'accelerated', fallback: true })], use), /accelerated-runtime.*blocked/);
  await f.writeManifest({ ...f.manifest, deliveryVariants: undefined });
  await assert.rejects(selected.verify(), /declaration or payload changed during staging/);
});

test('invalid conditional fields and ambiguous delivery variants fail instead of guessing', async t => {
  const f = await fixture(t);
  const [field] = f.manifest.conditionalSettings;
  for (const [entry, reason] of [
    [{ ...field, shownWhen: undefined }, /conditionalSettings\.fallback requires shownWhen/],
    [{ ...field, shownWhen: { key: 'fallback', equals: true } }, /another ordinary runtime setting/],
    [{ ...field, shownWhen: { key: 'engine', equals: true } }, /equals is not valid for engine/],
    [{ ...field, section: 'Cameras' }, /section must match/],
    [{ ...field, key: 'library' }, /keys must be distinct/],
  ] as const) {
    await f.writeManifest({ ...f.manifest, conditionalSettings: [entry] });
    await assert.rejects(pluginMeta(f.workspace, 'tracker'), reason);
  }
  const [variant] = f.manifest.deliveryVariants['accelerated-runtime'];
  const enabled = f.owner({ engine: 'accelerated', fallback: true });
  for (const [variants, reason] of [
    [{ unknown: [variant] }, /needs a payload or runtime node/],
    [{ 'accelerated-runtime': [{ ...variant, runtime: undefined }] }, /missing prepared generation/],
    [{ 'accelerated-runtime': [{ ...variant, payload: '../foreign.json' }] }, /forbidden or nonportable path/],
    [{ 'accelerated-runtime': [variant, { ...variant, when: { settings: { engine: 'accelerated' } } }] }, /multiple delivery variants match/],
  ] as const) {
    await f.writeManifest({ ...f.manifest, deliveryVariants: variants });
    await assert.rejects(resolvePrerequisites([enabled], use), reason);
  }
  await f.writeManifest();
  await assert.rejects(resolvePrerequisites([enabled, f.owner({ engine: 'accelerated' }, 'provider:second')], use), /selected providers disagree/);
});
