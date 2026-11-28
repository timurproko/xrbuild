import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { peFixture } from './pe.fixture.ts';
import { buildDelivery } from '../src/build-pipeline.ts';
import type { PackagerBuildOptions } from '../src/packagers.ts';

async function fixture(t: TestContext) {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'delivery-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const write = async (file: string, data: string | Buffer) => { await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true }); await fs.writeFile(path.join(root, file), data); };
  await write('app/index.html', '<html>App</html>');
  await write('runtime/xrb-host.exe', 'host');
  await write('plugin/tracker.dll', peFixture(['kernel32.dll']));
  const selection = { input: 'tracker', inputs: ['tracker'], display: 'desktop', platform: '' };
  const log: string[] = [];
  const options: PackagerBuildOptions = { app: path.join(root, 'app'), runtimeDir: path.join(root, 'runtime'), pluginDirs: { tracker: path.join(root, 'plugin') }, plugins: ['tracker'], selection, config: { ...selection, plugins: {} }, projectName: 'Fixture', identity: {}, out: path.join(root, 'out'), workDir: path.join(root, 'work'), log: msg => log.push(msg) };
  return { root, options, log, write };
}

test('resolve, stage, verify precede the target and provide the neutral selected closure only', async t => {
  const f = await fixture(t);
  await buildDelivery({ name: 'fixture', async build(o) {
    assert.deepEqual(f.log.filter(line => line.startsWith('pipeline:')), ['pipeline: resolve', 'pipeline: stage', 'pipeline: verify', 'pipeline: target fixture']);
    assert.deepEqual((await fs.readdir(o.stagedTree!.root)).sort(), ['app', 'config.json', 'plugins', 'runtime']);
    assert.notEqual(o.app, f.options.app);
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(o.stagedTree!.root, 'config.json'), 'utf8')), f.options.config);
    assert.deepEqual(Object.keys(o.pluginDirs!), ['tracker']);
    return { file: 'fixture.zip', sizeBytes: 0 };
  } }, f.options, path.join(f.root, 'stage'));
});

test('leak failures leave existing output unchanged and never invoke the target', async t => {
  const f = await fixture(t);
  await f.write('app/assets/main.js', 'const buildTool = "XRBuild"');
  await f.write('out/keep.txt', 'existing output');
  await assert.rejects(buildDelivery({ name: 'fixture', async build() { assert.fail('target must not run'); } }, f.options, path.join(f.root, 'stage')), /app\/assets\/main.js: build-tool marker/);
  assert.deepEqual(await fs.readdir(f.options.out), ['keep.txt']);
  assert.equal(await fs.readFile(path.join(f.options.out, 'keep.txt'), 'utf8'), 'existing output');
});

test('resolve failures never invoke a target or write output', async t => {
  const f = await fixture(t);
  await fs.unlink(path.join(f.root, 'plugin/tracker.dll'));
  await assert.rejects(buildDelivery({ name: 'fixture', async build() { assert.fail('target must not run'); } }, f.options, path.join(f.root, 'stage')), /DLL/);
  await assert.rejects(fs.access(f.options.out));
});
