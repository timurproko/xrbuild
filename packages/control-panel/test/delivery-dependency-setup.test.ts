import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import type { DeliveryOwner } from '../src/delivery-prerequisites.ts';
import { checkPluginDependency, prepareDeliveryDependencies, usedPluginDependencies } from '../src/delivery-dependency-setup.ts';

const core = path.resolve(import.meta.dirname, '../../..');
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const MODEL = 'SURFACE MODEL';

interface Options { graph?: boolean; exported?: boolean; body?: string }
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
  } else await write('bin/xrb-runtime.json', payload);
  await write('bin/surface.dll', 'DLL'); await write('bin/LICENSE.txt', 'TERMS');
  if (options.body !== undefined) await write('package/prepare-deps.mjs', `import fs from 'node:fs/promises'; import path from 'node:path';
export async function prepare(options) {
  (globalThis.dependencyPreparations ??= []).push({ ...options, log: undefined, signal: undefined });
  options.log('downloading 13 B from the supplier archive');
  const dest = path.join(options.dependencyRoot, options.dependency.dest);
  ${options.body}
}`);
  const owner: DeliveryOwner = { key: 'workspace:surface', sourceRoot: plugin, dependencyRoot, bin: path.join(plugin, 'bin'), settings: {} };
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
