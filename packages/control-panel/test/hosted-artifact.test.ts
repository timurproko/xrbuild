import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { buildDelivery, prepareDelivery } from '../src/build-pipeline.ts';
import { artifactInventory, reconcileArtifact, publishArtifact, MAX_INSTALLED_BYTES } from '../src/hosted-artifact.ts';
import { inspectZip } from '../src/artifact-zip.ts';
import { containerArtifact, writeContainer } from './helpers/hosted-container.ts';
import { zipFixture } from '../../../embedded/plugins/platform-headset/packager/test/zip-fixture.mjs';
import type { TargetBuildOptions, PackagerBuildOptions } from '../src/packagers.ts';
const hash = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex');
async function fixture(t: TestContext) {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'hosted-artifact-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'app')); await fs.mkdir(path.join(root, 'runtime'));
  await fs.writeFile(path.join(root, 'app/index.html'), 'APP'); await fs.writeFile(path.join(root, 'runtime/app-host.exe'), 'HOST');
  const selection = { input: 'simulated', inputs: ['simulated'], display: 'desktop', platform: '' };
  const options: PackagerBuildOptions = { app: path.join(root, 'app'), runtimeDir: path.join(root, 'runtime'), plugins: [], selection,
    handPolicy: 'native', config: { ...selection, plugins: { simulated: { mode: 'precise' } } }, projectName: 'Sample', identity: {}, out: path.join(root, 'out'), workDir: path.join(root, 'work'), log() {} };
  const staged = await prepareDelivery(options, path.join(root, 'staged'));
  const input: TargetBuildOptions = { built: staged.stagedTree!, project: staged, out: options.out, log() {} };
  return { root, options, input };
}
test('artifact mapping covers every closure file, keeps hashes immutable and allows only explicit online app exclusion', async t => {
  const f = await fixture(t), plan = await containerArtifact.plan(f.input);
  assert.deepEqual(Object.keys(artifactInventory(f.input, plan)), Object.keys(f.input.built.files));
  for (const name of Object.keys(plan.paths)) {
    const paths = { ...plan.paths }; delete paths[name];
    assert.throws(() => artifactInventory(f.input, { ...plan, paths }), /drops required/);
  }
  for (const dest of ['../escape', 'C:/escape', 'dir\\escape', 'CON', '/root', 'end.', 'end ', 'a//b']) {
    assert.throws(() => artifactInventory(f.input, { ...plan, paths: { ...plan.paths, 'config.json': dest } }), /Unsafe/);
  }
  assert.throws(() => artifactInventory(f.input, { ...plan, generated: { 'config.json': 'ROLES ONLY' } }), /Conflicting/);
  assert.throws(() => artifactInventory(f.input, { ...plan, generated: { 'runtime/APP-HOST.EXE': 'DUPLICATE' } }), /Conflicting/);
  const online = { ...f.input, project: { ...f.input.project, embed: false } };
  assert.throws(() => artifactInventory(online, plan), /omit local app/);
  const paths = { ...plan.paths }; delete paths['app/index.html'];
  assert.ok(artifactInventory(online, { ...plan, paths })['config.json']);
});
test('real stored and deflated ZIP bytes reconcile, including Unicode and directories, with adversarial readback failures', async t => {
  const f = await fixture(t), file = path.join(f.root, 'actual.zip');
  const entries = [['config.json', 'FULL CONFIG'], ['runtime/api.lib', 'LIBRARY'], ['models/測定.bin', 'MODEL']] as Array<[string, string]>;
  const expected = Object.fromEntries(entries.map(([n, v]) => [n, hash(v)]));
  for (const deflate of [false, true]) {
    await fs.writeFile(file, zipFixture([['runtime/', ''], ['models/', ''], ...entries], { deflate }));
    assert.deepEqual(await reconcileArtifact(file, expected, inspectZip), { files: 3, bytes: 23 });
    for (const broken of [entries.slice(1), [...entries, entries[0]], [...entries, ['CONFIG.JSON', 'FULL CONFIG']], [...entries, ['extra', 'EXTRA']], [['config.json', 'ROLES ONLY'], ...entries.slice(1)], [['../escape', 'BAD'], ...entries]]) {
      await fs.writeFile(file, zipFixture(broken, { deflate }));
      await assert.rejects(reconcileArtifact(file, expected, inspectZip), /Missing|Duplicate|Unexpected|SHA-256|Unsafe/);
    }
  }
  const bytes = zipFixture(entries); bytes[30 + Buffer.byteLength(entries[0][0])] ^= 1;
  await fs.writeFile(file, bytes); await assert.rejects(reconcileArtifact(file, expected, inspectZip), /CRC|SHA-256/);
  const zip64 = zipFixture(entries); zip64.writeUInt16LE(0xffff, zip64.length - 12);
  await fs.writeFile(file, zip64); await assert.rejects(reconcileArtifact(file, expected, inspectZip), /directory/);
  const malformed = zipFixture(entries); malformed.writeUInt32LE(0xffffffff, malformed.length - 6);
  await fs.writeFile(file, malformed); await assert.rejects(reconcileArtifact(file, expected, inspectZip), /directory/);
  const alternate = zipFixture(entries), end = alternate.length - 22, directory = alternate.readUInt32LE(end + 16);
  const afterName = directory + 46 + alternate.readUInt16LE(directory + 28);
  alternate.writeUInt16LE(4, directory + 30); alternate.writeUInt32LE(alternate.readUInt32LE(end + 12) + 4, end + 12);
  const unicodeOverride = Buffer.concat([alternate.subarray(0, afterName), Buffer.from([0x75, 0x70, 0, 0]), alternate.subarray(afterName)]);
  await fs.writeFile(file, unicodeOverride); await assert.rejects(reconcileArtifact(file, expected, inspectZip), /extra field/);
  const gap = zipFixture(entries), originalEnd = gap.length - 22, originalDirectory = gap.readUInt32LE(originalEnd + 16);
  let cursor = originalDirectory;
  for (let i = 0; i < entries.length; ++i) {
    gap.writeUInt32LE(gap.readUInt32LE(cursor + 42) + 1, cursor + 42);
    cursor += 46 + gap.readUInt16LE(cursor + 28) + gap.readUInt16LE(cursor + 30) + gap.readUInt16LE(cursor + 32);
  }
  gap.writeUInt32LE(originalDirectory + 1, originalEnd + 16);
  await fs.writeFile(file, Buffer.concat([Buffer.from('X'), gap]));
  await assert.rejects(reconcileArtifact(file, expected, inspectZip), /unaccounted/);
});
test('hashed containers reconstruct installed paths and compare SHA-256 independently of native storage digest', async t => {
  const f = await fixture(t), file = path.join(f.root, 'container.bin');
  const expected = artifactInventory(f.input, await containerArtifact.plan(f.input));
  await writeContainer(f.input, file); assert.equal((await reconcileArtifact(file, expected, containerArtifact.inspect)).files, Object.keys(expected).length);
  for (const change of [
    (d: any) => d.records.shift(),
    (d: any) => d.records.push(d.records[0]),
    (d: any) => { d.records[0].path = '../escape'; },
    (d: any) => { const bytes = Buffer.from('MODIFIED'); const id = createHash('md5').update(bytes).digest('hex'); d.blobs[id] = bytes.toString('base64'); d.records[0].blob = id; },
  ]) {
    await writeContainer(f.input, file, change);
    await assert.rejects(reconcileArtifact(file, expected, containerArtifact.inspect), /Missing|Duplicate|Unsafe|SHA-256/);
  }
});
test('shared pipeline quarantines real output, refuses unverified Hand targets and preserves old versions on failure', async t => {
  const f = await fixture(t);
  const target = { name: 'container', artifact: containerArtifact, needs: { built: true } as const, async build(input: TargetBuildOptions) {
    const file = path.join(input.out, 'sample.bin'); await writeContainer(input, file); return { file, sizeBytes: 0 };
  } };
  const result = await buildDelivery(target, f.options, path.join(f.root, 'build'));
  assert.equal(result.file, path.join(f.options.out, 'sample.bin')); const before = await fs.readFile(result.file);
  await assert.rejects(buildDelivery(target, f.options, path.join(f.root, 'again')), /A package named "sample.bin" already exists in .*it was kept/);
  await assert.rejects(buildDelivery({ ...target, async build(input) {
    const file = path.join(input.out, 'bad.bin'); await writeContainer(input, file, d => { d.records.pop(); }); return { file, sizeBytes: 0 };
  } }, f.options, path.join(f.root, 'missing')), /Missing/);
  assert.deepEqual(await fs.readFile(result.file), before); assert.deepEqual(await fs.readdir(f.options.out), ['sample.bin']);
  await assert.rejects(buildDelivery({ ...target, artifact: { ...containerArtifact, async inspect(file, visit, signal) {
    await containerArtifact.inspect(file, visit, signal); await fs.appendFile(file, 'TAMPER');
  } } }, f.options, path.join(f.root, 'tampered')), /changed during inspection/);
  await assert.rejects(buildDelivery({ ...target, async build(input) {
    const file = path.join(input.out, '..', 'sample.bin'); return { file, sizeBytes: 0 };
  } }, f.options, path.join(f.root, 'escape')), /Unsafe installed path/);
  for (const phase of ['plan', 'inspect']) {
    await assert.rejects(buildDelivery({ ...target, artifact: { ...containerArtifact,
      ...(phase === 'plan' ? { async plan(input) { await fs.readFile(path.join(f.options.app, 'index.html')); return containerArtifact.plan(input); } }
        : { async inspect(file, visit, signal) { await fs.readFile(path.join(f.options.app, 'index.html')); await containerArtifact.inspect(file, visit, signal); } }),
    } }, f.options, path.join(f.root, `boundary-${phase}`)), /read refused outside/);
  }
  await assert.rejects(buildDelivery({ ...target, artifact: undefined, identityFields: [], async build() { assert.fail('real packager refused before execution'); } } as any, f.options, path.join(f.root, 'legacy')), /update.*reconstruction/);
  await assert.rejects(buildDelivery({ ...target, artifact: undefined }, f.options, path.join(f.root, 'unverified')), /update.*reconstruction/);
  assert.deepEqual(await fs.readdir(f.options.out), ['sample.bin']);
});
test('publication detects changed inspected bytes, cancellation and never replaces an existing version', async t => {
  const f = await fixture(t), file = path.join(f.root, 'candidate');
  await fs.writeFile(file, 'VALID'); const original = hash('VALID'); await fs.writeFile(file, 'CHANGED');
  await assert.rejects(publishArtifact(file, f.options.out, 'sample.bin', original), /changed after inspection/);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(publishArtifact(file, f.options.out, 'sample.bin', hash('CHANGED'), controller.signal), /abort/i);
  await assert.rejects(fs.access(path.join(f.options.out, 'sample.bin')));
  // A previous package under the same name (Station names packages by title alone) is kept and named in the refusal.
  await fs.mkdir(f.options.out, { recursive: true }); await fs.writeFile(path.join(f.options.out, 'sample.bin'), 'OLD VERSION');
  await assert.rejects(publishArtifact(file, f.options.out, 'sample.bin', hash('CHANGED')),
    (error: Error) => /A package named "sample.bin" already exists in .*it was kept.*Delete or move that package, then build again\./.test(error.message) && !/EEXIST/.test(error.message));
  assert.equal(await fs.readFile(path.join(f.options.out, 'sample.bin'), 'utf8'), 'OLD VERSION');
  assert.deepEqual(await fs.readdir(f.options.out), ['sample.bin']);
});
test('large installed inventories and roughly 1.2 GB streaming use exact counts, bounded chunks and cancellation', async () => {
  const expected = Object.fromEntries(Array.from({ length: 32768 }, (_, i) => [`runtime/file-${i}.lib`, hash('x')]));
  const small = async function* () { yield Buffer.from('x'); };
  const counts = await reconcileArtifact('fixture', expected, async (_, visit) => { for (const name of Object.keys(expected)) await visit(name, small()); });
  assert.equal(counts.files, 32768); assert.equal(counts.bytes, 32768);
  const chunk = Buffer.alloc(65536, 7), loops = 19661; // 1.2 GiB without a whole-runtime allocation.
  const sha = createHash('sha256'); for (let i = 0; i < loops; ++i) sha.update(chunk);
  const result = await reconcileArtifact('fixture', { 'runtime/full.bin': sha.digest('hex') }, async (_, visit) => {
    await visit('runtime/full.bin', (async function* () { for (let i = 0; i < loops; ++i) yield chunk; })());
  });
  assert.equal(result.bytes, loops * chunk.length); assert.ok(result.bytes > 1.2 * 1024 ** 3);
  const controller = new AbortController();
  await assert.rejects(reconcileArtifact('fixture', { file: hash('x') }, async (_, visit) => {
    await visit('file', (async function* () { yield Buffer.from('x'); controller.abort(); yield chunk; })());
  }, controller.signal), /abort/i);
  await assert.rejects(reconcileArtifact('fixture', { file: hash('x') }, async (_, visit) => {
    // Reject an excessive reported chunk before hashing/allocating that many bytes.
    await visit('file', (async function* () { yield { byteLength: MAX_INSTALLED_BYTES + 1 } as Uint8Array; })());
  }), /bounded size/);
});
test('a package build says its closure totals before copying and closes each silent pass with its totals and time', async t => {
  const f = await fixture(t), lines: string[] = [];
  const target = { name: 'container', artifact: containerArtifact, needs: { built: true } as const, async build(input: TargetBuildOptions) {
    const file = path.join(input.out, 'sample.bin'); await writeContainer(input, file); return { file, sizeBytes: 0 };
  } };
  await buildDelivery(target, { ...f.options, out: path.join(f.root, 'progress-out'), log: line => lines.push(line) }, path.join(f.root, 'progress'));
  const at = (pattern: RegExp) => { const index = lines.findIndex(line => pattern.test(line)); assert.ok(index >= 0, `${pattern} in\n${lines.join('\n')}`); return index; };
  const totals = at(/^closure: [\d,]+ files, [\d,]+ bytes to copy$/), firstCopy = at(/^stage: copying \[1\/[\d,]+\] +\d+% +[\d,]+ MB +[\d,]+ MB\/s +~[\d,]+ s left  \S/);
  assert.ok(totals < firstCopy, 'the totals come before the first copied file');
  const order = [/^pipeline: stage$/, /^closure: .* to copy$/, /^stage: copying done: [\d,]+ files, [\d,]+ MB in [\d.,]+ s$/, /^check prerequisites: done in [\d.,]+ s$/,
    /^stage: checking copies done: /, /^measurement: stage completed/, /^pipeline: verify$/, /^verify: scanning done: /, /^measurement: verify completed/,
    /^pipeline: target container$/, /^target: checking the staged tree done: /, /^measurement: target completed/].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'each pass closes in pipeline order');
  assert.ok(!lines.some(line => line.startsWith('verify: fingerprinting')), 'the fingerprint comes from the leak gate, not a second pass');
  assert.ok(lines.every(line => line.trim() && !line.includes('\n')), 'one line each, no blank lines');
});
