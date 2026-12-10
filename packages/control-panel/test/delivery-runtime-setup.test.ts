import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { resolvePrerequisites, type DeliveryOwner } from '../src/delivery-prerequisites.ts';
import { pendingDeliveryRuntimes, prepareDeliveryRuntimes } from '../src/delivery-runtime-setup.ts';

const core = path.resolve(import.meta.dirname, '../../..');
const runtimeUrl = pathToFileURL(path.join(core, 'packages/control-panel/src/hand-mesh-runtime.ts')).href;
const deliveryUrl = pathToFileURL(path.join(core, 'packages/control-panel/src/delivery-runtime.ts')).href;
// A stand-in preparation: it writes the generation from a local file and binds its receipt, as a real plugin does.
const preparation = (body: string) => `import fs from 'node:fs/promises'; import path from 'node:path';
import { meshRuntimeReceipt, MESH_RUNTIME_RECEIPT } from '${runtimeUrl}';
import { deliveryRuntimeDeclaration } from '${deliveryUrl}';
import { readFileSync } from 'node:fs';
export async function prepare(options) {
  const { pathToFileURL } = await import('node:url');
  if ((await import(pathToFileURL(options.pluginApi))).PLUGIN_API_VERSION !== 1) throw new Error('plugin API not importable');
  (globalThis.preparations ??= []).push({ ...options, log: undefined, signal: undefined });
  options.log('copying the model');
  ${body}
}
export async function write(options) {
  const dest = path.join(options.userRoot, 'plugins', options.node.runtime.id, options.node.runtime.generation);
  await fs.mkdir(dest, { recursive: true });
  await fs.writeFile(path.join(dest, 'models.bin'), 'MODELS');
  const declaration = JSON.parse(readFileSync(path.join(options.sourceRoot, 'xrb-delivery.json'), 'utf8')).nodes.find(node => node.id === options.node.id);
  const receipt = await meshRuntimeReceipt({ owner: options.owner, sourceRoot: options.sourceRoot, declaration: deliveryRuntimeDeclaration({ ...declaration, requires: [], notices: [], to: '.' }) }, dest);
  await fs.writeFile(path.join(dest, MESH_RUNTIME_RECEIPT), JSON.stringify(receipt));
}`;

async function fixture(t: TestContext, body = 'await write(options);', exported = true) {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'runtime-setup-')); t.after(() => fs.rm(root, { force: true, recursive: true }));
  const workspace = path.join(root, 'workspace'), plugin = path.join(workspace, 'plugins', 'tracker');
  const write = async (name: string, value: unknown) => { const file = path.join(plugin, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  await write('xrb-plugin.json', { title: 'Tracker', type: 'input', version: '1.0.0', ...(exported ? { exports: { 'delivery-runtime-setup': './package/prepare.mjs' } } : {}) });
  await write('package/prepare.mjs', preparation(body));
  await write('xrb-delivery.json', { version: 1, nodes: [
    { id: 'notice', label: 'Tracker notices', kind: 'notice', payload: 'notices.json', redistributable: true },
    { id: 'current', label: 'Current models', kind: 'runtime', payload: 'current.json', notices: ['notice'], redistributable: true, when: { hand: true, settings: { profile: 'current' } }, runtime: { id: 'tracker-data', generation: 'current-v1', program: 'models.bin' } },
    { id: 'previous', label: 'Previous models', kind: 'runtime', payload: 'current.json', notices: ['notice'], redistributable: true, when: { hand: true, settings: { profile: 'previous' } }, runtime: { id: 'tracker-data', generation: 'previous-v1', program: 'models.bin' } },
  ] });
  await write('notices.json', { version: 2, files: [{ from: 'bin', include: ['LICENSE.txt'], redistributable: true }] });
  await write('current.json', { version: 2, files: [{ from: 'runtime', include: ['models.bin'], redistributable: true }] });
  await write('bin/LICENSE.txt', 'TERMS');
  const owner: DeliveryOwner = { key: 'workspace:tracker', sourceRoot: plugin, dependencyRoot: plugin, bin: path.join(plugin, 'bin'), settings: { profile: 'current' }, userRoot: path.join(root, 'user') };
  const use = { hand: true, mesh: false, context: 'embedded' as const, settings: {} };
  (globalThis as any).preparations = [];
  return { root, workspace, owner, use };
}

test('Build prepares a missing runtime generation through its plugin, once, and the package then resolves it', async t => {
  const f = await fixture(t), lines: string[] = [];
  await assert.rejects(resolvePrerequisites([f.owner], f.use), /current.*blocked/, 'unprepared, the prerequisite is blocked');
  assert.deepEqual(await pendingDeliveryRuntimes([f.owner], f.use, { core, workspace: f.workspace }), ['Current models (tracker-data/current-v1)'], 'the Build check names the runtime it will prepare');
  await prepareDeliveryRuntimes([f.owner], f.use, { core, workspace: f.workspace, log: line => lines.push(line) });
  assert.deepEqual(await pendingDeliveryRuntimes([f.owner], f.use, { core, workspace: f.workspace }), []);
  const [call] = (globalThis as any).preparations;
  assert.equal((globalThis as any).preparations.length, 1, 'only the runtime the app selected is prepared');
  assert.deepEqual({ node: call.node, settings: call.settings, owner: call.owner, userRoot: call.userRoot, core: call.core, workspace: call.workspace },
    { node: { id: 'current', label: 'Current models', runtime: { id: 'tracker-data', generation: 'current-v1', program: 'models.bin' } }, settings: [{ profile: 'current' }],
      owner: 'workspace:tracker', userRoot: f.owner.userRoot, core, workspace: f.workspace });
  assert.deepEqual(lines, ['preparing Current models (tracker-data/current-v1) from files on this machine', 'copying the model', 'prepared Current models (tracker-data/current-v1)']);
  const graph = await resolvePrerequisites([f.owner], f.use);
  assert.ok(graph.plans.get(f.owner.key)!.files.some(file => file.relative === 'models.bin'));
  await prepareDeliveryRuntimes([f.owner], f.use, { core, workspace: f.workspace, log: () => {} });
  assert.equal((globalThis as any).preparations.length, 1, 'a prepared generation that checks is not prepared again');
});

test('a runtime no plugin prepares stays blocked as before, and a preparation that leaves nothing usable fails the build', async t => {
  const without = await fixture(t, 'await write(options);', false);
  assert.deepEqual(await pendingDeliveryRuntimes([without.owner], without.use, { core, workspace: without.workspace }), [], 'a runtime no plugin prepares is not a preparation');
  await prepareDeliveryRuntimes([without.owner], without.use, { core, workspace: without.workspace, log: () => {} });
  assert.equal((globalThis as any).preparations.length, 0);
  await assert.rejects(resolvePrerequisites([without.owner], without.use), /blocked/);
  const empty = await fixture(t, '');
  await assert.rejects(prepareDeliveryRuntimes([empty.owner], empty.use, { core, workspace: empty.workspace, log: () => {} }), /Current models: prepared, but the result does not check/);
  const noHand = await fixture(t);
  await prepareDeliveryRuntimes([noHand.owner], { ...noHand.use, hand: false }, { core, workspace: noHand.workspace, log: () => {} });
  assert.equal((globalThis as any).preparations.length, 0, 'an app without hand input prepares nothing');
});
