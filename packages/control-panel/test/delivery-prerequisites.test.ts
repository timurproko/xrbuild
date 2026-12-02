import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { deliveryDeclaration, resolvePrerequisites, type DeliveryOwner } from '../src/delivery-prerequisites.ts';
import { deliveryRuntimeDeclaration } from '../src/delivery-runtime.ts';
import { meshRuntimeReceipt, MESH_RUNTIME_RECEIPT } from '../src/hand-mesh-runtime.ts';
import { prepareDelivery } from '../src/build-pipeline.ts';
import { peFixture } from './pe.fixture.ts';

async function fixture(t: TestContext) {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'prerequisites-')); t.after(() => fs.rm(root, { force: true, recursive: true }));
  const write = async (name: string, value: unknown) => { const file = path.join(root, name); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' || Buffer.isBuffer(value) ? value : JSON.stringify(value)); return file; };
  const owner: DeliveryOwner = { key: 'workspace:tracker', sourceRoot: path.join(root, 'plugin'), dependencyRoot: path.join(root, 'deps'), bin: path.join(root, 'bin'), settings: { profile: 'current' }, userRoot: path.join(root, 'user') };
  const nodes = [
    { id: 'notice', label: 'Tracker notices', kind: 'notice', payload: 'notices.json', redistributable: true, when: { hand: true } },
    ...['library', 'models', 'configuration', 'calibration'].map(id => ({ id, label: id, kind: 'payload', payload: `${id}.json`, notices: ['notice'], redistributable: true, when: { hand: true, settings: { profile: 'current' } } })),
    { id: 'previous', label: 'Previous model', kind: 'payload', payload: 'not-installed.json', notices: ['notice'], redistributable: true, when: { settings: { profile: 'previous' } } },
    { id: 'driver', label: 'Camera driver', kind: 'external', check: 'Compatible camera driver', guidance: 'Install the supported driver', when: { hand: true } },
  ];
  const manifest = { version: 1, nodes };
  await write('plugin/xrb-delivery.json', manifest);
  for (const [id, file, content] of [['notices', 'LICENSE.txt', 'TERMS'], ['library', 'tracker.dll', peFixture()], ['models', 'models/current.bin', 'MODEL'], ['configuration', 'pipeline.json', '{}'], ['calibration', 'rig.json', '{}']] as const) {
    await write(`bin/${file}`, content); await write(`plugin/${id}.json`, { version: 2, files: [{ from: 'bin', include: [file], redistributable: true }] });
  }
  await write('app/index.html', '<html>Hand fixture</html>'); await write('host/xrb-host.exe', 'HOST');
  const selection = { input: 'tracker', inputs: ['tracker'], display: 'desktop', platform: '' };
  const options = { app: path.join(root, 'app'), runtimeDir: path.join(root, 'host'), pluginDirs: { tracker: owner.bin }, pluginPayloads: { tracker: { ...owner, owner: owner.key } }, plugins: ['tracker'], selection,
    handPolicy: 'native' as const, config: { ...selection, plugins: { tracker: owner.settings } }, projectName: 'Hand', identity: {}, out: path.join(root, 'out'), workDir: path.join(root, 'work'), log() {} };
  const use = { hand: true, mesh: false, context: 'embedded' as const, settings: {} };
  return { root, owner, write, nodes, manifest, options, use };
}
test('selected provider resolves independent models, configuration, calibration, notices and external requirements', async t => {
  const f = await fixture(t), graph = await resolvePrerequisites([f.owner], f.use);
  assert.deepEqual(graph.plans.get(f.owner.key)!.files.map(v => v.relative).sort(), ['LICENSE.txt', 'models/current.bin', 'pipeline.json', 'rig.json', 'tracker.dll']);
  assert.equal(graph.decisions.find(v => v.id.endsWith('/previous'))!.status, 'excluded');
  assert.equal(graph.decisions.find(v => v.id.endsWith('/driver'))!.status, 'external');
  await graph.verify();
  const staged = await prepareDelivery(f.options, path.join(f.root, 'staged'));
  assert.equal(await fs.readFile(path.join(staged.pluginDirs!.tracker, 'models/current.bin'), 'utf8'), 'MODEL');
});
test('No Hand excludes all conditioned hand nodes without requiring their payload files', async t => {
  const f = await fixture(t);
  await fs.rm(path.join(f.root, 'bin'), { recursive: true });
  const graph = await resolvePrerequisites([f.owner], { ...f.use, hand: false });
  assert.equal(graph.plans.size, 0); assert.ok(graph.decisions.every(v => v.status === 'excluded'));
});
test('every missing selected prerequisite blocks before target output', async t => {
  for (const file of ['tracker.dll', 'models/current.bin', 'pipeline.json', 'rig.json', 'LICENSE.txt']) {
    const f = await fixture(t); await fs.unlink(path.join(f.root, 'bin', file));
    await assert.rejects(prepareDelivery(f.options, path.join(f.root, 'fail')), /Prerequisite workspace:tracker\/.+blocked/);
    await assert.rejects(fs.access(f.options.out));
  }
});
test('schema, graph cycles, unknown owners, notice kinds, duplicate IDs and bounds are rejected', async t => {
  const f = await fixture(t);
  for (const extra of [{ version: 8 }, { nodes: Array(129).fill(f.nodes[0]) }, { nodes: [f.nodes[0], f.nodes[0]] }, { nodes: [{ ...f.nodes[0], unexpected: true }] }]) assert.throws(() => deliveryDeclaration({ ...f.manifest, ...extra }));
  for (const requires of [['notice'], ['workspace:foreign/missing']]) {
    await f.write('plugin/xrb-delivery.json', { version: 1, nodes: [{ ...f.nodes[0], requires }] });
    await assert.rejects(resolvePrerequisites([f.owner], f.use), /cyclic|unknown owner/);
  }
  await f.write('plugin/xrb-delivery.json', { version: 1, nodes: [{ ...f.nodes[1], notices: ['models'] }, f.nodes[2]] });
  await assert.rejects(resolvePrerequisites([f.owner], f.use), /notice/);
  await assert.rejects(resolvePrerequisites([f.owner, { ...f.owner, bin: path.join(f.root, 'other-bin') }], f.use), /Conflicting delivery owner/);
});
test('identical owners deduplicate and inconsistent locations or snapshots still fail without a graph', async t => {
  const f = await fixture(t);
  const graph = await resolvePrerequisites([f.owner, { ...f.owner, settings: { ...f.owner.settings } }], f.use);
  assert.equal(graph.decisions.filter(v => v.id.endsWith('/notice')).length, 1);
  await graph.verify();
  await fs.unlink(path.join(f.owner.sourceRoot, 'xrb-delivery.json'));
  for (const extra of [{ sourceRoot: path.join(f.root, 'other') }, { dependencyRoot: path.join(f.root, 'other') }, { bin: path.join(f.root, 'other') }, { userRoot: path.join(f.root, 'other') }, { settings: { profile: 'previous' } }]) {
    await assert.rejects(resolvePrerequisites([f.owner, { ...f.owner, ...extra }], f.use), /Conflicting delivery owner/);
  }
});
test('multiple providers of one catalog owner retain independent settings and staging destinations', async t => {
  const f = await fixture(t);
  // Legacy no-Hand reproduction: one plugin exports display and platform providers.
  const selection = { input: 'none', inputs: [], display: 'screen', platform: 'station' };
  const context = { sourceRoot: f.owner.sourceRoot, dependencyRoot: f.owner.dependencyRoot, owner: f.owner.key };
  const options = { ...f.options, plugins: ['screen', 'station'], selection, handPolicy: 'off' as const,
    pluginDirs: { screen: f.owner.bin, station: f.owner.bin }, pluginPayloads: { screen: context, station: context },
    config: { ...selection, plugins: { screen: { profile: 'current' }, station: { profile: 'previous' } } } };
  await fs.unlink(path.join(f.owner.sourceRoot, 'xrb-delivery.json'));
  await f.write('bin/xrb-runtime.json', { version: 2, files: [{ from: 'bin', include: ['tracker.dll'], redistributable: true }] });
  const legacy = await prepareDelivery(options, path.join(f.root, 'multi-legacy'));
  assert.notEqual(legacy.pluginDirs!.screen, legacy.pluginDirs!.station);
  for (const name of options.plugins) assert.deepEqual(await fs.readFile(path.join(legacy.pluginDirs![name], 'tracker.dll')), peFixture());
  assert.deepEqual(legacy.config!.plugins, options.config.plugins);
  // Owner graph resolves the union of complete predicates, never a merged setting dictionary.
  await f.write('bin/models/previous.bin', 'PREVIOUS');
  await f.write('plugin/previous.json', { version: 2, files: [{ from: 'bin', include: ['models/previous.bin'], redistributable: true }] });
  await f.write('plugin/xrb-delivery.json', { version: 1, nodes: [
    { ...f.nodes[0], when: undefined }, { ...f.nodes[1], when: undefined },
    { ...f.nodes[2], when: { settings: { profile: 'current' } } }, { ...f.nodes[5], payload: 'previous.json' },
    { id: 'not-used', label: 'Not used', kind: 'external', check: 'Check state', guidance: 'Set state', when: { settings: { profile: 'current', other: true } } },
  ] });
  options.config.plugins.station = { profile: 'previous', other: true } as any;
  const staged = await prepareDelivery(options, path.join(f.root, 'multi-graph'));
  for (const name of options.plugins) {
    assert.equal(await fs.readFile(path.join(staged.pluginDirs![name], 'models/current.bin'), 'utf8'), 'MODEL');
    assert.equal(await fs.readFile(path.join(staged.pluginDirs![name], 'models/previous.bin'), 'utf8'), 'PREVIOUS');
  }
  assert.deepEqual(staged.config!.plugins, options.config.plugins);
  const summary = JSON.parse(await fs.readFile(path.join(staged.runtimeDir, 'closure-summary.json'), 'utf8'));
  assert.equal(summary.decisions.find((v: any) => v.id.endsWith('/not-used')).status, 'excluded');
  assert.equal(summary.decisions.filter((v: any) => v.id.endsWith('/models')).length, 1);
});
test('redistribution, notices and prepared runtime are separate requirements', async t => {
  const f = await fixture(t);
  for (const node of [{ ...f.nodes[1], redistributable: false }, { ...f.nodes[1], notices: [] }, { ...f.nodes[1], kind: 'runtime', runtime: { id: 'surface', generation: 'g1', program: 'worker.exe' } }]) {
    await f.write('plugin/xrb-delivery.json', { version: 1, nodes: [f.nodes[0], node] });
    await assert.rejects(resolvePrerequisites([f.owner], f.use), /redistribution|notice|prepare/i);
  }
});
test('declaration, membership and bytes changes during staging cannot be adopted silently', async t => {
  const f = await fixture(t), before = JSON.stringify(f.options);
  const graph = await resolvePrerequisites([f.owner], f.use);
  await f.write('bin/models/current.bin', 'CHANGED'); await assert.rejects(graph.verify(), /changed/);
  assert.equal(JSON.stringify(f.options), before);
  const next = await resolvePrerequisites([f.owner], f.use);
  await f.write('plugin/xrb-delivery.json', { ...f.manifest, version: 2 }); await assert.rejects(next.verify(), /changed/);
});
test('a provider can resolve its own prepared generation without any mesh or integration branch', async t => {
  const f = await fixture(t);
  const raw = { id: 'prepared', label: 'Prepared model runtime', kind: 'runtime', payload: 'prepared.json', notices: ['notice'], redistributable: true, runtime: { id: 'tracker-data', generation: 'current', program: 'models.bin' } };
  await f.write('plugin/xrb-delivery.json', { version: 1, nodes: [f.nodes[0], f.nodes[1], raw] });
  await f.write('plugin/prepared.json', { version: 2, files: [{ from: 'runtime', include: ['models.bin', 'include/api.h'], redistributable: true }] });
  await f.write('user/plugins/tracker-data/current/models.bin', 'MODELS'); await f.write('user/plugins/tracker-data/current/include/api.h', 'REQUIRED HEADER');
  const node = deliveryDeclaration({ version: 1, nodes: [raw] }).nodes[0];
  const prepared = path.join(f.root, 'user/plugins/tracker-data/current');
  await f.write(`user/plugins/tracker-data/current/${MESH_RUNTIME_RECEIPT}`, await meshRuntimeReceipt({ owner: f.owner.key, sourceRoot: f.owner.sourceRoot, declaration: deliveryRuntimeDeclaration(node) }, prepared));
  const graph = await resolvePrerequisites([{ ...f.owner, userRoot: path.join(f.root, 'user') }], f.use);
  assert.ok(graph.plans.get(f.owner.key)!.files.find(file => file.relative === 'include/api.h')?.runtimeProof);
  await graph.verify();
  await f.write('user/plugins/tracker-data/current/models.bin', 'CHANGED');
  await assert.rejects(graph.verify(), /changed/);
});
test('correction is omitted and reported without refusing the package', async t => {
  const f = await fixture(t), correction = { version: 1, selected: { owner: 'core', id: 'refiner' }, settings: {} }, lines: string[] = [];
  const staged = await prepareDelivery({ ...f.options, handCorrection: correction, log: line => lines.push(line) }, path.join(f.root, 'corrector'));
  assert.ok(lines.some(line => /Correction core\/refiner is not carried into the package/.test(line)));
  assert.equal(staged.handCorrection, undefined);
  assert.equal(JSON.stringify(staged.config).includes('correction'), false);
});
