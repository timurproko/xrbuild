import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { writeFileSync } from 'node:fs';
import { prepareSourceDelivery } from '../src/source-staging.ts';
import { platformSource } from './helpers/platform-source.ts';
const unguardedWrite = writeFileSync.bind(null);
import { test, type TestContext } from 'node:test';
import { buildDelivery } from '../src/build-pipeline.ts';
import { discoverPackagers } from '../src/packagers.ts';
import type { PackagerBuildOptions, PipelineTarget } from '../src/packagers.ts';
import { peFixture } from './pe.fixture.ts';

async function fixture(t: TestContext) {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'platform-target-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const dir of ['app', 'runtime', 'plugin']) await fs.mkdir(path.join(root, dir));
  await fs.writeFile(path.join(root, 'app/index.html'), '<html>Station</html>');
  await fs.writeFile(path.join(root, 'runtime/app-host.exe'), 'host');
  await fs.writeFile(path.join(root, 'plugin/station.dll'), peFixture(['kernel32.dll']));
  const log: string[] = [], selection = { input: 'none', display: 'desktop', platform: 'station' };
  const options: PackagerBuildOptions = { app: path.join(root, 'app'), runtimeDir: path.join(root, 'runtime'),
    pluginDirs: { station: path.join(root, 'plugin') }, plugins: ['station'], selection,
    config: { ...selection, plugins: { station: { mode: 'standard' } } }, projectName: 'Station app', identity: { id: 'station-app' },
    out: path.join(root, 'output'), workDir: path.join(root, 'work'), log: line => log.push(line) };
  return { root, options, log };
}

test('station target receives only a verified inventory, immutable metadata and one output folder', async t => {
  const f = await fixture(t);
  const target: PipelineTarget = { name: 'station', needs: { built: true }, async build(o) {
    assert.deepEqual(Object.keys(o).sort(), ['built', 'log', 'out', 'project']);
    assert.ok(o.built.fingerprint);
    assert.deepEqual(Object.keys(o.built.files).sort(), ['app/index.html', 'config.json', 'plugins/station/station.dll', 'runtime/app-host.exe', 'runtime/closure-summary.json']);
    const summary = JSON.parse(await fs.readFile(path.join(o.built.root, 'runtime/closure-summary.json'), 'utf8'));
    assert.equal(summary.version, 1); assert.equal(summary.totals.excludesSummary, true);
    assert.equal(summary.totals.payloadFiles, Object.keys(o.built.files).length - 1);
    assert.match(o.built.files['runtime/closure-summary.json'], /^[a-f0-9]{64}$/);
    assert.equal(JSON.stringify(summary).includes(f.root), false, 'the report must not expose original machine paths');
    assert.ok(Object.isFrozen(o)); assert.ok(Object.isFrozen(o.built.files));
    assert.ok(Object.isFrozen(o.project.config!.plugins.station));
    assert.throws(() => { o.project.identity.id = 'changed'; }, TypeError);
    const bytes = await fs.readFile(path.join(o.built.root, 'plugins/station/station.dll'));
    await fs.mkdir(o.out); const file = path.join(o.out, 'station.bin'); await fs.writeFile(file, bytes);
    return { file, sizeBytes: bytes.length };
  } };
  const result = await buildDelivery(target, f.options, path.join(f.root, 'staged'));
  assert.ok(result.sizeBytes > 0); assert.equal(f.options.identity.id, 'station-app');
  assert.equal(f.log.some(line => line.includes('previous packager contract')), false);
});

test('provided cancellation stays a live optional signal in target preparation and execution', async t => {
  const f = await fixture(t), controller = new AbortController();
  let prepared: AbortSignal | undefined, executed: AbortSignal | undefined;
  const target: PipelineTarget = { name: 'station', needs: { built: true },
    async prepare(o) { prepared = o.signal; assert.equal(o.signal, controller.signal); assert.ok(Object.isFrozen(o)); return {}; },
    async build(o) {
      executed = o.signal; assert.equal(o.signal, controller.signal); assert.equal(o.signal!.aborted, false);
      assert.deepEqual(Object.keys(o).sort(), ['built', 'log', 'out', 'project', 'signal', 'tools']);
      assert.throws(() => { (o as { signal?: AbortSignal }).signal = undefined; }, TypeError);
      return { file: '', sizeBytes: 0 };
    },
  };
  await buildDelivery(target, { ...f.options, signal: controller.signal }, path.join(f.root, 'staged'));
  controller.abort(); assert.equal(prepared!.aborted, true); assert.equal(executed!.aborted, true);
});

test('new targets cannot write the legacy work folder or read an original plugin folder', async t => {
  const f = await fixture(t);
  for (const [index, attempt] of [() => fs.mkdir(f.options.workDir), () => fs.readFile(path.join(f.options.pluginDirs!.station, 'station.dll'))].entries()) {
    await assert.rejects(buildDelivery({ name: 'station', needs: { built: true }, async build() {
      await attempt(); return { file: '', sizeBytes: 0 };
    } }, f.options, path.join(f.root, `staged-${index}`)), /Target station:.*refused outside permitted tree/);
  }
});

test('the one-release shim receives staged paths, retains its work folder and warns explicitly', async t => {
  const f = await fixture(t);
  await buildDelivery({ name: 'legacy-station', async build(o) {
    assert.notEqual(o.pluginDirs!.station, f.options.pluginDirs!.station);
    assert.ok(o.stagedTree); assert.equal(o.pluginPayloads, undefined);
    await fs.mkdir(o.workDir); await fs.writeFile(path.join(o.workDir, 'legacy.txt'), 'compatibility');
    return { file: '', sizeBytes: 0 };
  } }, f.options, path.join(f.root, 'staged'));
  assert.ok(f.log.some(line => line.startsWith('warning: Target legacy-station uses the previous packager contract')));
});

test('discovery accepts both contracts and rejects malformed needs declarations', async t => {
  const f = await fixture(t), core = path.join(f.root, 'core'), workspace = path.join(f.root, 'workspace');
  await fs.mkdir(core); await fs.mkdir(workspace);
  for (const [name, needs] of Object.entries({ modern: { built: true }, legacy: undefined, invalid: { built: false }, unknown: { built: true, workspace: true } })) {
    const dir = path.join(core, 'packages', name); await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ xrBuild: { packager: './packager.mjs' } }));
    await fs.writeFile(path.join(dir, 'packager.mjs'), `export const packager = {name:${JSON.stringify(name)},needs:${JSON.stringify(needs)},identityFields:[],validate(){return []},async build(){return {file:'',sizeBytes:0}}};`);
  }
  const discovery = await discoverPackagers(core, workspace);
  assert.deepEqual(discovery.found.map(({ packager }) => packager.name).sort(), ['legacy', 'modern']);
  assert.equal(discovery.problems.length, 2);
});

test('source-requesting targets consume exactly the source-export producer inventory', async t => {
  const f = await fixture(t), source = await platformSource(f.root);
  const exported = await prepareSourceDelivery(source, path.join(f.root, 'exported'));
  await buildDelivery({ name: 'dual', needs: { built: true, source: true }, async build(o) {
    assert.deepEqual(o.source!.files, exported.files); assert.equal(o.source!.fingerprint, exported.fingerprint);
    assert.equal('sourceDir' in o.source!, false);
    assert.equal(await fs.readFile(path.join(o.source!.root, 'src/main.js'), 'utf8'), 'export const value = 42;');
    assert.equal(await fs.readFile(path.join(o.built.root, 'app/index.html'), 'utf8'), '<html>Station</html>');
    return { file: '', sizeBytes: 0 };
  } }, { ...f.options, source }, path.join(f.root, 'staged'));
});

test('both trees are read-only, original source is inaccessible, and outputs cannot alias source', async t => {
  const f = await fixture(t), source = await platformSource(f.root);
  for (const [index, attack] of ['built', 'source', 'author'].entries()) {
    await assert.rejects(buildDelivery({ name: 'dual', needs: { built: true, source: true }, async build(o) {
      if (attack === 'author') await fs.readFile(path.join(source.sourceDir, 'src/main.js'));
      else await fs.writeFile(path.join(attack === 'built' ? o.built.root : o.source!.root, attack === 'built' ? 'app/index.html' : 'src/main.js'), 'changed');
      return { file: '', sizeBytes: 0 };
    } }, { ...f.options, source }, path.join(f.root, `stage-${index}`)), /Target dual:.*refused/);
  }
  await assert.rejects(buildDelivery({ name: 'dual', needs: { built: true, source: true }, async build() { assert.fail(); } },
    { ...f.options, source, out: source.sourceDir }, path.join(f.root, 'alias')), /overlap|destination/i);
});

test('both fingerprints are checked even when the target throws after an unguarded change', async t => {
  const f = await fixture(t), source = await platformSource(f.root);
  for (const [index, tree] of ['built', 'source'].entries()) {
    await assert.rejects(buildDelivery({ name: 'dual', needs: { built: true, source: true }, async build(o) {
      unguardedWrite(path.join(tree === 'built' ? o.built.root : o.source!.root, tree === 'built' ? 'app/index.html' : 'src/main.js'), 'changed');
      throw new Error('target failure');
    } }, { ...f.options, source }, path.join(f.root, `fingerprint-${index}`)), new RegExp(`changed the verified ${tree} tree`));
  }
});

test('a missing requested source tree fails closed before the target or output is written', async t => {
  const f = await fixture(t);
  await assert.rejects(buildDelivery({ name: 'headset-fixture', needs: { built: true, source: true }, async build() {
    assert.fail('target must not run');
  } }, f.options, path.join(f.root, 'staged')), /requires a staged source tree/);
  await assert.rejects(fs.access(f.options.out));
});
