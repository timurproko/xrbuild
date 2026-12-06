import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { readFileSync, createReadStream, openSync, readSync, closeSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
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
  await write('runtime/app-host.exe', 'host');
  await write('plugin/tracker.dll', peFixture(['kernel32.dll']));
  const selection = { input: 'tracker', inputs: ['tracker'], display: 'desktop', platform: '' };
  const log: string[] = [];
  const options: PackagerBuildOptions = { app: path.join(root, 'app'), runtimeDir: path.join(root, 'runtime'), pluginDirs: { tracker: path.join(root, 'plugin') }, plugins: ['tracker'], selection, config: { ...selection, plugins: {} }, projectName: 'Fixture', identity: {}, out: path.join(root, 'out'), workDir: path.join(root, 'work'), log: msg => log.push(msg) };
  return { root, options, log, write };
}

test('both target contracts receive Embed and the published address', async t => {
  const f = await fixture(t), launchUrl = 'https://example.test/apps/sample/';
  for (const embed of [true, false]) {
    await buildDelivery({ name: 'new', needs: { built: true }, async build(o) {
      assert.equal(o.project.embed, embed); assert.equal(o.project.launchUrl, launchUrl);
      assert.equal(Object.isFrozen(o.project), true); return { file: '', sizeBytes: 0 };
    } }, { ...f.options, embed, launchUrl }, path.join(f.root, `new-${embed}`));
    await buildDelivery({ name: 'legacy', async build(o) {
      assert.equal(o.embed, embed); assert.equal(o.launchUrl, launchUrl); return { file: '', sizeBytes: 0 };
    } }, { ...f.options, embed, launchUrl }, path.join(f.root, `legacy-${embed}`));
  }
  await assert.rejects(buildDelivery({ name: 'never', async build() { assert.fail(); } }, { ...f.options, embed: false }, path.join(f.root, 'missing')), /Publish the app first/);
});

test('failed artifact planning identifies missing inventory lookups and the exact staged location', async t => {
  const f = await fixture(t);
  await f.write('out/keep.txt', 'existing package');
  for (const [index, lookup] of [
    (files: Readonly<Record<string, string>>) => files['runtime/retired-host.exe'],
    (files: Readonly<Record<string, string>>) => Object.hasOwn(files, 'runtime/retired-host.exe'),
    (files: Readonly<Record<string, string>>) => 'runtime/retired-host.exe' in files,
  ].entries()) {
    const folder = path.join(f.root, `missing-${index}`);
    await assert.rejects(buildDelivery({ name: 'fixture', needs: { built: true }, artifact: {
      plan(input) {
        assert.ok(Object.isFrozen(input)); assert.ok(Object.isFrozen(input.built.files));
        assert.ok(input.built.files['runtime/app-host.exe']); assert.ok(input.built.files['config.json']);
        assert.equal(!!lookup(input.built.files), false);
        throw new Error('A verified host and configuration are required');
      }, async inspect() { assert.fail('No artifact should be inspected'); },
    }, async build() { assert.fail('Target build must not run'); } }, f.options, folder), (error: Error) => {
      assert.match(error.message, /A verified host and configuration are required/);
      assert.match(error.message, /Target fixture artifact planning failed/);
      assert.match(error.message, /Unlisted built input lookup "runtime\/retired-host.exe": missing from the verified inventory/);
      assert.ok(error.message.includes(path.join(folder, 'runtime/retired-host.exe')));
      assert.match(error.message, /Available verified built inputs.*runtime\/app-host.exe, config.json/);
      assert.equal((error.cause as Error).message, 'A verified host and configuration are required');
      return true;
    });
    assert.deepEqual(await fs.readdir(f.options.out), ['keep.txt'], 'failure publishes nothing and removes quarantine');
  }
});

test('artifact-plan diagnostics bound missing names and ignore unsafe or protocol lookups', async t => {
  const f = await fixture(t);
  await assert.rejects(buildDelivery({ name: 'fixture', needs: { built: true }, artifact: {
    plan(input) {
      for (const key of ['../outside', '/absolute', 'secret\nline', 'then', 'toJSON', 'x'.repeat(241)]) void input.built.files[key];
      for (let i = 0; i < 20; i++) void input.built.files[`absent/${i}.bin`];
      throw new Error('Adapter rejected input');
    }, async inspect() { assert.fail(); },
  }, async build() { assert.fail(); } }, f.options, path.join(f.root, 'stage')), (error: Error) => {
    assert.equal((error.message.match(/Unlisted built input lookup/g) ?? []).length, 8);
    assert.doesNotMatch(error.message, /outside|absolute|secret|toJSON|absent\/8\.bin/);
    return true;
  });
});

test('artifact planning without unlisted lookups preserves the original error', async t => {
  const f = await fixture(t), original = new Error('An unrelated format validation error');
  await assert.rejects(buildDelivery({ name: 'fixture', needs: { built: true }, artifact: {
    plan(input) { assert.ok(input.built.files['config.json']); throw original; }, async inspect() { assert.fail(); },
  }, async build() { assert.fail(); } }, f.options, path.join(f.root, 'stage')), error => error === original);
});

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

test('staging neutralizes only generated deployment metadata and leaves authored sources untouched', async t => {
  const f = await fixture(t);
  const document = '<html><head><link rel="icon" href="./xrb-app-icon.png?v=123" data-xrb-app-icon><meta name="xrb-app-card" content="custom"><meta name="description" content="App" data-xrb-description></head></html>';
  await f.write('app/index.html', document); await f.write('app/xrb-app-icon.png', 'icon');
  await buildDelivery({ name: 'fixture', async build(o) {
    const html = await fs.readFile(path.join(o.app, 'index.html'), 'utf8');
    assert.match(html, /app-icon\.png\?v=123/); assert.match(html, /name="app-card"/);
    assert.match(html, /__APP_HAND_POLICY__="native"/); assert.doesNotMatch(html, /xrb[-_]/i);
    assert.equal(await fs.readFile(path.join(o.app, 'app-icon.png'), 'utf8'), 'icon');
    return { file: '', sizeBytes: 0 };
  } }, { ...f.options, handPolicy: 'native' }, path.join(f.root, 'stage'));
  assert.equal(await fs.readFile(path.join(f.options.app, 'index.html'), 'utf8'), document);
  assert.equal(await fs.readFile(path.join(f.options.app, 'xrb-app-icon.png'), 'utf8'), 'icon');
});

test('targets cannot read workspace paths through promises, sync APIs, URLs, streams or descriptors', async t => {
  const f = await fixture(t), outside = path.join(f.options.app, 'index.html');
  await f.write('outside.mjs', 'throw new Error("outside module executed")');
  const fd = openSync(outside, 'r');
  try {
    const attempts = [() => fs.readFile(outside), () => readFileSync(outside), () => fs.readFile(new URL(`file:///${outside.replaceAll('\\\\', '/')}`)), () => createReadStream(outside), () => readSync(fd, Buffer.alloc(1), 0, 1, 0), () => import(pathToFileURL(path.join(f.root, 'outside.mjs')).href)];
    for (const [index, attempt] of attempts.entries()) {
      await assert.rejects(buildDelivery({ name: 'blocked-target', async build() { await attempt(); return { file: '', sizeBytes: 0 }; } }, f.options, path.join(f.root, `stage-${index}`)), /Target blocked-target:.*(?:read refused|unknown descriptor)/);
    }
  } finally { closeSync(fd); }
});

test('verified inputs are read-only and caught violations still fail the target', async t => {
  const f = await fixture(t);
  for (const [index, attempt] of [async (o: PackagerBuildOptions) => fs.writeFile(path.join(o.app, 'index.html'), 'changed'), async (o: PackagerBuildOptions) => { const handle = await fs.open(path.join(o.app, 'index.html'), 'r'); try { await handle.truncate(0); } finally { await handle.close(); } }, async () => { execFile(process.execPath, ['-e', 'process.exit(0)']); }, async () => { new Worker('process.exit(0)', { eval: true }); }].entries()) {
    await assert.rejects(buildDelivery({ name: 'blocked-target', async build(o) { try { await attempt(o); } catch { /* cannot swallow boundary failures */ } return { file: '', sizeBytes: 0 }; } }, f.options, path.join(f.root, `readonly-${index}`)), /Target blocked-target:/);
  }
  assert.equal(await fs.readFile(path.join(f.options.app, 'index.html'), 'utf8'), '<html>App</html>');
});

test('app branding blocks delivery before the target, without scrubbing authored code', async t => {
  const f = await fixture(t), bundle = 'const policy=globalThis.__XRB_HAND_POLICY__;const keys=["xrb-hand","xrb-mouse","xrb-cursor","xrb-camera"];';
  await f.write('app/assets/main.js', bundle);
  await assert.rejects(buildDelivery({ name: 'fixture', async build() { assert.fail('target must not run'); } }, f.options, path.join(f.root, 'stage')), /app\/assets\/main.js: build-tool marker/);
  assert.equal(await fs.readFile(path.join(f.options.app, 'assets/main.js'), 'utf8'), bundle);
  assert.ok(!f.log.some(line => line.startsWith('warning: app/')));
  await assert.rejects(fs.access(f.options.out));
});

test('app author paths and branding both block and preserve existing output', async t => {
  const f = await fixture(t);
  await f.write('app/assets/main.js', 'const buildTool="XRBuild";const source="C:/Users/author/private.js";');
  await f.write('out/keep.txt', 'existing output');
  await assert.rejects(buildDelivery({ name: 'fixture', async build() { assert.fail('target must not run'); } }, f.options, path.join(f.root, 'stage')), /app\/assets\/main.js: absolute author path/);
  assert.deepEqual(await fs.readdir(f.options.out), ['keep.txt']);
  assert.equal(await fs.readFile(path.join(f.options.out, 'keep.txt'), 'utf8'), 'existing output');
});

test('non-app build-tool markers remain blocking', async t => {
  const f = await fixture(t);
  await f.write('app/assets/main.js', 'const buildTool="XRBuild";');
  await f.write('runtime/libcef.dll', 'unreviewed XRBuild runtime');
  await assert.rejects(buildDelivery({ name: 'fixture', async build() { assert.fail('target must not run'); } }, f.options, path.join(f.root, 'stage')), /runtime\/libcef.dll: build-tool marker/);
  await assert.rejects(fs.access(f.options.out));
});

test('resolve failures never invoke a target or write output', async t => {
  const f = await fixture(t);
  await fs.unlink(path.join(f.root, 'plugin/tracker.dll'));
  await assert.rejects(buildDelivery({ name: 'fixture', async build() { assert.fail('target must not run'); } }, f.options, path.join(f.root, 'stage')), /DLL/);
  await assert.rejects(fs.access(f.options.out));
});
