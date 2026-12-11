import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { mkdirSync, readdirSync, linkSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { prepareDevSnapshot } from '../src/dev-workspace.ts';
import { prepareDelivery } from '../src/build-pipeline.ts';
import { verifyDelivery, DeliveryGateError } from '../src/delivery-gates.ts';
import { sourceInputs } from '../src/source-inputs.ts';
import { prepareSourceDelivery } from '../src/source-staging.ts';
import { platformSource } from './helpers/platform-source.ts';

const synthetic = JSON.stringify({ alias: 'mobile', password: 'SYNTHETIC-ONLY-DO-NOT-SHIP' });
async function fixture(t: TestContext, name = 'secret.json') {
  const scratch = process.env.XRB_TEST_ROOT ?? path.resolve('.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const base = await fs.mkdtemp(path.join(scratch, 'signing-hardlink-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const source = path.join(base, 'source'), core = path.join(base, 'core'), root = path.join(base, 'snapshot'), sourceUserRoot = path.join(base, 'runtimes');
  for (const dir of [source, core, sourceUserRoot]) await fs.mkdir(dir);
  const key = path.join(source, 'config/plugins/platform-headset/signing/com.example.synthetic', name);
  await fs.mkdir(path.dirname(key), { recursive: true }); await fs.writeFile(key, synthetic);
  const app = path.join(source, 'projects/unsorted/sample'); await fs.mkdir(path.join(app, 'resources'), { recursive: true });
  await fs.writeFile(path.join(app, 'app.json'), JSON.stringify({ name: 'Synthetic', kind: 'app', entry: 'dist' }));
  return { base, source, core, root, sourceUserRoot, key, app, options: { source, core, root, sourceUserRoot } };
}
async function forbidSigningReads(t: TestContext, key: string) {
  const protectedStat = await fs.lstat(key, { bigint: true }), open = fs.open.bind(fs), copy = fs.copyFile.bind(fs);
  const same = (st: { dev: bigint; ino: bigint }) => st.dev === protectedStat.dev && st.ino === protectedStat.ino;
  t.mock.method(fs, 'open', async (...args: any[]) => {
    const handle = await (open as any)(...args), stat = await handle.stat({ bigint: true });
    if (same(stat)) for (const method of ['read', 'readFile', 'createReadStream']) t.mock.method(handle, method, () => assert.fail('Unexpected content read of signing identity'));
    return handle;
  });
  t.mock.method(fs, 'copyFile', async (...args: any[]) => {
    assert.equal(same(await fs.lstat(args[0], { bigint: true })), false, 'Unexpected copy of signing identity');
    return (copy as any)(...args);
  });
}
for (const name of ['secret.json', 'android.keystore']) test(`review reproduction: neutral hardlink to ${name} cannot become an independent snapshot or delivery file`, async t => {
  const f = await fixture(t, name), alias = path.join(f.app, 'resources/metadata.dat'); await fs.link(f.key, alias);
  await forbidSigningReads(t, f.key);
  await assert.rejects(prepareDevSnapshot(f.options), /Input aliases private signing material/);
  await assert.rejects(fs.access(f.root));
  const declared = { 'metadata.dat': createHash('sha256').update(synthetic).digest('hex') };
  for (const profile of ['package', 'source'] as const) await assert.rejects(verifyDelivery(path.dirname(alias), declared, () => {}, profile), (error: unknown) => {
    assert.ok(error instanceof DeliveryGateError); assert.ok(error.findings.some(finding => /regular.*unlinked/.test(finding.reason))); return true;
  });
  await assert.rejects(prepareDelivery({ workspace: f.source, app: path.dirname(alias), runtimeDir: '', plugins: [], selection: { input: 'none', display: 'desktop', platform: '' }, projectName: 'Synthetic', identity: { id: 'synthetic' }, out: path.join(f.base, 'out'), workDir: path.join(f.base, 'work'), log() {} }, path.join(f.base, 'stage')), /regular.*unlinked/);
  assert.equal((await fs.lstat(alias)).nlink, 2);
});
test('closed installed dependency aliases still cannot authorize a private signing inode', async t => {
  const f = await fixture(t, 'index.js'), helper = path.dirname(f.key), mirror = path.join(f.source, 'node_modules/.pnpm/helper@file+signing/node_modules/helper');
  await fs.mkdir(mirror, { recursive: true }); await fs.link(f.key, path.join(mirror, 'index.js')); await forbidSigningReads(t, f.key);
  const reader = sourceInputs(f.source, f.source); await reader.registerPackage(helper, 'helper', 'file:./config');
  await assert.rejects(reader.inventory(helper, []), /Input aliases private signing material/);
});
test('runtime and installed-package aliases are checked against both explicit source owners', async t => {
  for (const runtime of [false, true]) {
    const f = await fixture(t), alias = runtime ? path.join(f.sourceUserRoot, 'plugins/synthetic/g-1/model.bin') : path.join(f.source, 'node_modules/.pnpm/helper/node_modules/helper/model.bin');
    await fs.mkdir(path.dirname(alias), { recursive: true }); await fs.link(f.key, alias);
    await assert.rejects(prepareDevSnapshot(f.options), /Input aliases private signing material/); await assert.rejects(fs.access(f.root));
  }
});
test('unknown external hardlinks refuse rather than acquiring snapshot ownership', async t => {
  const f = await fixture(t), external = path.join(f.base, 'outside.dat'); await fs.writeFile(external, 'ordinary but unaccounted');
  await fs.link(external, path.join(f.app, 'resources/unaccounted.dat'));
  await assert.rejects(prepareDevSnapshot(f.options), /hard link is not fully accounted for/);
});
test('snapshot reuse refuses a signing alias before rebasing JSON or changing old identities', async t => {
  const f = await fixture(t), snapshot = await prepareDevSnapshot(f.options);
  const key = path.join(snapshot.workspace, 'config/plugins/platform-headset/signing/com.example.dev/secret.json');
  await fs.mkdir(path.dirname(key), { recursive: true }); await fs.writeFile(key, synthetic);
  await fs.link(key, path.join(snapshot.workspace, 'projects/unsorted/sample/resources/metadata.json'));
  await forbidSigningReads(t, key);
  await assert.rejects(prepareDevSnapshot(f.options), /Input aliases private signing material/);
  assert.equal((await fs.lstat(key)).nlink, 2);
});
test('refresh refuses new source signing aliases without replacing the existing snapshot', async t => {
  const f = await fixture(t), snapshot = await prepareDevSnapshot(f.options), keep = path.join(snapshot.workspace, 'keep.txt'); await fs.writeFile(keep, 'keep old snapshot');
  await fs.link(f.key, path.join(f.app, 'resources/metadata.dat')); await forbidSigningReads(t, f.key);
  await assert.rejects(prepareDevSnapshot({ ...f.options, refresh: true }), /Input aliases private signing material/);
  assert.equal(await fs.readFile(keep, 'utf8'), 'keep old snapshot');
  assert.equal((await fs.readdir(f.base)).some(name => name.includes('.backup-') || name.includes('.preparing-')), false);
});
for (const metadata of ['projects/unsorted/sample/resources/state.json', 'node_modules/.modules.yaml']) test(`rebasing refuses an injected shared ${metadata} before any signing bytes are read`, async t => {
  const f = await fixture(t); await forbidSigningReads(t, f.key); let injected = false;
  await assert.rejects(prepareDevSnapshot({ ...f.options, progress() {
    if (injected) return; injected = true;
    const stage = path.join(f.base, readdirSync(f.base).find(name => name.startsWith('snapshot.preparing-'))!, 'workspace');
    const alias = path.join(stage, metadata); mkdirSync(path.dirname(alias), { recursive: true }); linkSync(f.key, alias);
  } }), /hard link is not fully accounted for|Input aliases private signing material/);
  assert.equal(injected, true); await assert.rejects(fs.access(f.root));
});
test('legacy independent copies are not silently certified; explicit refresh preserves the old snapshot only as a backup', async t => {
  const f = await fixture(t), snapshot = await prepareDevSnapshot(f.options), receiptFile = path.join(f.root, 'snapshot.json');
  const receipt = JSON.parse(await fs.readFile(receiptFile, 'utf8')); delete receipt.signingFileIsolation; await fs.writeFile(receiptFile, JSON.stringify(receipt));
  await fs.writeFile(path.join(snapshot.workspace, 'legacy-independent.dat'), synthetic);
  await assert.rejects(prepareDevSnapshot(f.options), /predates signing-file identity isolation/);
  const fresh = await prepareDevSnapshot({ ...f.options, refresh: true });
  await assert.rejects(fs.access(path.join(fresh.workspace, 'legacy-independent.dat')));
  assert.equal(await fs.readFile(path.join(fresh.backup!, 'workspace/legacy-independent.dat'), 'utf8'), synthetic);
});
test('source export refuses a neutral hardlink to signing storage before inventory hashing or copying', async t => {
  const f = await fixture(t), options = await platformSource(f.base), key = path.join(options.dependencyRoot!, 'config/plugins/platform-headset/signing/com.example.synthetic/secret.json'), stage = path.join(f.base, 'export-stage');
  await fs.mkdir(path.dirname(key), { recursive: true }); await fs.writeFile(key, synthetic); await fs.mkdir(path.join(options.sourceDir, 'resources')); await fs.link(key, path.join(options.sourceDir, 'resources/metadata.dat'));
  await forbidSigningReads(t, key);
  await assert.rejects(prepareSourceDelivery(options, stage), /Input aliases private signing material/);
  await assert.rejects(fs.access(stage));
});
