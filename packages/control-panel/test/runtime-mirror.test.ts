import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { assertAppRuntime, copyAppRuntime } from '../src/app-runtime.ts';
import { liveRuntimeFor, mirrorRuntime } from '../src/runtime-mirror.ts';
import { assertSourceEntries } from '../src/source-entries.ts';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
async function until(check: () => Promise<boolean>, ms = 5000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await check())) { if (Date.now() > end) throw new Error('timed out'); await sleep(25); }
}
const read = (file: string) => fs.readFile(file, 'utf8').catch(() => null);

/** A fake core with packages/runtime, and a generation copy of it. */
async function fixture() {
  const parent = process.env.XRB_TEST_ROOT ?? os.tmpdir(); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'runtime-mirror-'));
  const source = path.join(root, 'core', 'packages', 'runtime'), target = path.join(root, 'gen', '.app-runtime');
  await fs.mkdir(path.join(source, 'src', 'ui'), { recursive: true });
  await fs.mkdir(path.join(source, 'test'), { recursive: true });
  await fs.writeFile(path.join(source, 'package.json'), '{"name":"@app/runtime"}');
  await fs.writeFile(path.join(source, 'README.md'), 'runtime');
  await fs.writeFile(path.join(source, 'src', 'index.ts'), 'export {};');
  await fs.writeFile(path.join(source, 'src', 'ui', 'theme.ts'), 'export const a = 1;');
  await fs.writeFile(path.join(source, 'test', 'x.test.ts'), 'test');
  await fs.mkdir(path.join(root, 'gen'), { recursive: true });
  return { root, source, target, core: path.join(root, 'core') };
}

test('mirror copies edits, additions and removals within the vendoring boundary only', async () => {
  const f = await fixture();
  await fs.mkdir(f.target, { recursive: true });
  const lines: string[] = [];
  const mirror = mirrorRuntime({ source: f.source, target: f.target, log: line => lines.push(line), debounceMs: 20 });
  try {
    await mirror.settled();
    // The first reconciliation brings the copy in line, without tests.
    assert.equal(await read(path.join(f.target, 'src', 'ui', 'theme.ts')), 'export const a = 1;');
    assert.equal(await read(path.join(f.target, 'package.json')), '{"name":"@app/runtime"}');
    assert.equal(await read(path.join(f.target, 'test', 'x.test.ts')), null);

    await fs.writeFile(path.join(f.source, 'src', 'ui', 'theme.ts'), 'export const a = 2;');
    await until(async () => (await read(path.join(f.target, 'src', 'ui', 'theme.ts'))) === 'export const a = 2;');
    await fs.writeFile(path.join(f.source, 'src', 'ui', 'glass.ts'), 'export const g = 1;');
    await until(async () => (await read(path.join(f.target, 'src', 'ui', 'glass.ts'))) === 'export const g = 1;');
    await fs.rm(path.join(f.source, 'src', 'ui', 'glass.ts'));
    await until(async () => (await read(path.join(f.target, 'src', 'ui', 'glass.ts'))) === null);
    await fs.writeFile(path.join(f.source, 'test', 'x.test.ts'), 'changed');
    await sleep(150); await mirror.settled();
    assert.equal(await read(path.join(f.target, 'test', 'x.test.ts')), null);
    assert.ok(lines.some(line => line.includes('mirrored src/ui/theme.ts')));
    assert.ok(lines.some(line => line.includes('removed src/ui/glass.ts')));
  } finally { mirror.stop(); await fs.rm(f.root, { recursive: true, force: true }); }
});

test('a mirrored generation copy still passes the runtime integrity check', async () => {
  const f = await fixture();
  try {
    await copyAppRuntime(f.core, f.root, f.target);
    const mirror = mirrorRuntime({ source: f.source, target: f.target, debounceMs: 20 });
    await fs.writeFile(path.join(f.source, 'src', 'ui', 'theme.ts'), 'export const a = 3;');
    await fs.writeFile(path.join(f.source, 'src', 'ui', 'new.ts'), 'export {};');
    await until(async () => (await read(path.join(f.target, 'src', 'ui', 'new.ts'))) === 'export {};' &&
      (await read(path.join(f.target, 'src', 'ui', 'theme.ts'))) === 'export const a = 3;');
    mirror.stop(); await mirror.settled();
    await assertAppRuntime(f.core, f.target);
  } finally { await fs.rm(f.root, { recursive: true, force: true }); }
});

test('app copies and live mirrors omit checkout-only testing exports without weakening integrity', async () => {
  const f = await fixture();
  const manifest = { name: '@app/runtime', version: '1.0.0', exports: { '.': './src/index.ts', './core': './src/index.ts', './testing': './test/x.test.ts' } };
  const sourceManifest = JSON.stringify(manifest);
  await fs.writeFile(path.join(f.source, 'package.json'), sourceManifest);
  let mirror: ReturnType<typeof mirrorRuntime> | undefined;
  try {
    const files = await copyAppRuntime(f.core, f.root, f.target);
    const copied = JSON.parse((await read(path.join(f.target, 'package.json')))!);
    assert.deepEqual(copied.exports, { '.': './src/index.ts', './core': './src/index.ts' });
    assert.equal(await read(path.join(f.source, 'package.json')), sourceManifest, 'core exports are untouched');
    assert.equal(await read(path.join(f.target, 'test/x.test.ts')), null, 'test code never ships');
    await assertSourceEntries(copied, files, f.target);
    await assertAppRuntime(f.core, f.target);
    await fs.writeFile(path.join(f.target, 'package.json'), JSON.stringify({ ...copied, version: 'tampered' }));
    await assert.rejects(assertAppRuntime(f.core, f.target), /runtime is missing or changed/);
    mirror = mirrorRuntime({ source: f.source, target: f.target, debounceMs: 20 });
    await mirror.settled();
    assert.equal(JSON.parse((await read(path.join(f.target, 'package.json')))!).exports['./testing'], undefined);
    await fs.writeFile(path.join(f.source, 'package.json'), JSON.stringify({ ...manifest, version: '1.0.1' }));
    await until(async () => JSON.parse((await read(path.join(f.target, 'package.json')))!).version === '1.0.1');
    assert.equal(JSON.parse((await read(path.join(f.target, 'package.json')))!).exports['./testing'], undefined);
    await assertAppRuntime(f.core, f.target);
  } finally { mirror?.stop(); await mirror?.settled(); await fs.rm(f.root, { recursive: true, force: true }); }
});

test('mirror publishes complete filtered manifests by replacement, never by truncating the live file', async t => {
  const f = await fixture(), manifestFile = path.join(f.target, 'package.json');
  const manifest = { name: '@app/runtime', version: '1.0.0', exports: { '.': './src/index.ts', './testing': './test/x.test.ts' } };
  let mirror: ReturnType<typeof mirrorRuntime> | undefined;
  try {
    await fs.writeFile(path.join(f.source, 'package.json'), JSON.stringify(manifest));
    await copyAppRuntime(f.core, f.root, f.target);
    await fs.writeFile(path.join(f.source, 'package.json'), JSON.stringify({ ...manifest, version: '1.0.1' }));
    const snapshots: { live: string | null; staged: string | null }[] = [];
    const rename = fs.rename.bind(fs);
    t.mock.method(fs, 'rename', async (from, to) => {
      if (to === manifestFile) snapshots.push({ live: await read(manifestFile), staged: await read(String(from)) });
      return rename(from, to);
    });
    mirror = mirrorRuntime({ source: f.source, target: f.target, debounceMs: 20 });
    await mirror.settled();
    assert.equal(snapshots.length, 1, 'one complete file must be published through rename');
    assert.equal(JSON.parse(snapshots[0].live!).version, '1.0.0', 'old live manifest stays readable until replacement');
    const staged = JSON.parse(snapshots[0].staged!);
    assert.equal(staged.version, '1.0.1'); assert.equal(staged.exports['./testing'], undefined);
    assert.equal(JSON.parse((await read(manifestFile))!).version, '1.0.1');
    await assertAppRuntime(f.core, f.target);
    assert.ok(!(await fs.readdir(f.target)).some(name => name.includes('.mirror-')));
  } finally { mirror?.stop(); await mirror?.settled(); await fs.rm(f.root, { recursive: true, force: true }); }
});

test('failed mirror replacement preserves the previous live bytes and removes its staging file', async t => {
  const f = await fixture(), manifestFile = path.join(f.target, 'package.json');
  let mirror: ReturnType<typeof mirrorRuntime> | undefined;
  try {
    await copyAppRuntime(f.core, f.root, f.target); const original = await read(manifestFile);
    await fs.writeFile(path.join(f.source, 'package.json'), '{"name":"@app/runtime","version":"2.0.0"}');
    const rename = fs.rename.bind(fs), lines: string[] = []; let attempted = false;
    t.mock.method(fs, 'rename', async (from, to) => {
      if (to === manifestFile) { attempted = true; throw Object.assign(new Error('fixture replacement refused'), { code: 'EPERM' }); }
      return rename(from, to);
    });
    mirror = mirrorRuntime({ source: f.source, target: f.target, log: line => lines.push(line), debounceMs: 20 });
    await mirror.settled();
    assert.equal(attempted, true); assert.equal(await read(manifestFile), original);
    assert.ok(lines.some(line => line.includes('package.json not mirrored: fixture replacement refused')));
    assert.ok(!(await fs.readdir(f.target)).some(name => name.includes('.mirror-')));
    await assert.rejects(assertAppRuntime(f.core, f.target), /runtime is missing or changed/);
  } finally { mirror?.stop(); await mirror?.settled(); await fs.rm(f.root, { recursive: true, force: true }); }
});

test('a stopped mirror writes nothing', async () => {
  const f = await fixture();
  await fs.mkdir(f.target, { recursive: true });
  const mirror = mirrorRuntime({ source: f.source, target: f.target, debounceMs: 20 });
  try {
    await mirror.settled(); mirror.stop();
    await fs.writeFile(path.join(f.source, 'src', 'ui', 'theme.ts'), 'after stop');
    await sleep(200); await mirror.settled();
    assert.equal(await read(path.join(f.target, 'src', 'ui', 'theme.ts')), 'export const a = 1;');
  } finally { await fs.rm(f.root, { recursive: true, force: true }); }
});

test('only an embedded generation with a vendored runtime gets a live runtime link', async () => {
  const f = await fixture();
  try {
    const custom = path.join(f.root, 'custom-app');
    await fs.mkdir(path.join(custom, 'runtime', 'src'), { recursive: true });
    assert.equal(await liveRuntimeFor(f.core, undefined), undefined);
    assert.equal(await liveRuntimeFor(f.core, custom), undefined);
    assert.equal(await liveRuntimeFor(f.core, path.join(f.root, 'gen')), undefined);
    await fs.mkdir(f.target, { recursive: true });
    assert.deepEqual(await liveRuntimeFor(f.core, path.join(f.root, 'gen')), { source: path.join(f.core, 'packages', 'runtime'), target: f.target });
  } finally { await fs.rm(f.root, { recursive: true, force: true }); }
});
