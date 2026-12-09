import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { hostCachePaths, rebuildHost, resolvedHostPaths } from '../src/host-build.ts';
import { REPO } from '../src/env.ts';
import type { JobContext } from '../src/jobs.ts';

// A host rebuild with a fake compiler: `--build` writes `output` into the cache's Release folder, as MSBuild would.
async function fixture(t: TestContext) {
  const parent = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'host-reuse-')), core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  await fs.mkdir(path.join(core, 'native/host/src'), { recursive: true });
  await fs.writeFile(path.join(core, 'native/host/CMakeLists.txt'), 'fixture, never compiled\n');
  await fs.writeFile(path.join(core, 'native/host/src/main.cpp'), 'int main() { return 0; }\n');
  const hp = hostCachePaths(core, workspace);
  let output = 'host bytes v1', lines: string[] = [];
  const ctx: JobContext = { line: text => { lines.push(text); }, async run(_cmd, args) {
    if (!args.includes('--build')) return;
    await fs.mkdir(hp.releaseDir, { recursive: true });
    await fs.writeFile(path.join(hp.releaseDir, 'app-host.exe'), output);
    await fs.writeFile(path.join(hp.releaseDir, 'helper.dll'), 'helper bytes');
    await fs.writeFile(path.join(hp.releaseDir, 'dxcompiler.dll'), 'supplier bytes');
  } };
  const rebuild = async () => { lines = []; await rebuildHost(core, workspace, ctx, { cmake: process.execPath, generator: 'Fixture', coreOnly: true }); return lines; };
  const runtimes = async () => (await fs.readdir(hp.stateRoot)).filter(name => /^r-/.test(name)).sort();
  const receipt = async () => JSON.parse(await fs.readFile(path.join(hp.stateRoot, '.app-host-build.json'), 'utf8'));
  const writeReceipt = async (value: object) => fs.writeFile(path.join(hp.stateRoot, '.app-host-build.json'), JSON.stringify(value));
  return { core, workspace, hp, rebuild, runtimes, receipt, writeReceipt, setOutput(value: string) { output = value; } };
}

test('a host rebuild whose output equals the published runtime keeps it and records the new sources', async t => {
  const f = await fixture(t);
  const first = await f.rebuild();
  const [published] = await f.runtimes(), before = await f.receipt();
  assert.ok(published); assert.ok(first.some(line => line.startsWith('host portable verification: ')));
  // A comment-only source change: the compiled files are byte-identical.
  await fs.appendFile(path.join(f.core, 'native/host/src/main.cpp'), '// comment\n');
  assert.match((await resolvedHostPaths(f.core, f.workspace)).problem ?? '', /source/);
  const second = await f.rebuild();
  assert.ok(second.includes(`Host output is unchanged: keeping runtime ${published}.`), second.join('\n'));
  assert.ok(!second.some(line => line.startsWith('host portable verification: ')), 'the kept runtime is not verified again');
  assert.deepEqual(await f.runtimes(), [published], 'no new runtime folder');
  const after = await f.receipt();
  assert.equal(after.status, 'complete'); assert.equal(after.runtime, published);
  assert.equal(after.output, before.output); assert.equal(after.portableOutput, before.portableOutput);
  assert.notEqual(after.inputs, before.inputs, 'the receipt records the new sources');
  const resolved = await resolvedHostPaths(f.core, f.workspace);
  assert.equal(resolved.problem, null); assert.equal(path.basename(resolved.releaseDir), published);
});

test('changed host output publishes and verifies a new runtime', async t => {
  const f = await fixture(t);
  await f.rebuild(); const [first] = await f.runtimes();
  f.setOutput('host bytes v2');
  const lines = await f.rebuild();
  assert.ok(!lines.some(line => line.startsWith('Host output is unchanged')));
  assert.ok(lines.some(line => line.startsWith('host portable verification: ')));
  const runtimes = await f.runtimes(), current = (await f.receipt()).runtime;
  assert.equal(runtimes.length, 2); assert.notEqual(current, first);
  assert.equal(await fs.readFile(path.join(f.hp.stateRoot, current, 'app-host.exe'), 'utf8'), 'host bytes v2');
  assert.equal((await resolvedHostPaths(f.core, f.workspace)).problem, null);
});

test('a published runtime that no longer matches its receipt is replaced by a new verified runtime', async t => {
  const f = await fixture(t);
  await f.rebuild(); const [first] = await f.runtimes();
  await fs.writeFile(path.join(f.hp.stateRoot, first, 'helper.dll'), 'damaged helper');
  assert.match((await resolvedHostPaths(f.core, f.workspace)).problem ?? '', /output is missing, changed or unsafe/);
  const lines = await f.rebuild();
  assert.ok(!lines.some(line => line.startsWith('Host output is unchanged')), 'the damaged runtime is never kept');
  assert.ok(lines.some(line => line.startsWith('host portable verification: ')));
  assert.ok(lines.includes('Portable verification scanned 2 native files.'), 'nothing of a damaged runtime is reused');
  const current = (await f.receipt()).runtime;
  assert.notEqual(current, first);
  assert.equal(await fs.readFile(path.join(f.hp.stateRoot, current, 'helper.dll'), 'utf8'), 'helper bytes');
  assert.equal((await resolvedHostPaths(f.core, f.workspace)).problem, null);
});

test('a new runtime scans only the files the previous runtime did not verify with the same roots and rules', async t => {
  const f = await fixture(t);
  const first = await f.rebuild();
  assert.ok(first.includes('Portable verification scanned 2 native files.'), first.join('\n'));
  const recorded = await f.receipt();
  assert.match(recorded.portableCheck, /^[a-f0-9]{64}$/, 'the receipt records the verification key');
  const [published] = await f.runtimes();
  f.setOutput('host bytes v2');
  const second = await f.rebuild();
  assert.ok(second.includes(`Portable verification scanned 1 native files and reused 1 verified in runtime ${published}.`), second.join('\n'));
  assert.equal((await f.receipt()).portableCheck, recorded.portableCheck);
  assert.equal((await resolvedHostPaths(f.core, f.workspace)).problem, null);
});

test('a runtime without a recorded verification is neither kept nor reused', async t => {
  const f = await fixture(t);
  await f.rebuild(); const [first] = await f.runtimes();
  const { portableCheck: _dropped, ...older } = await f.receipt();
  await f.writeReceipt(older);
  assert.equal((await resolvedHostPaths(f.core, f.workspace)).problem, null, 'an older receipt stays valid for running');
  const lines = await f.rebuild();
  assert.ok(lines.includes(`Host output is unchanged, but runtime ${first} was not verified with the current roots and rules: publishing a new runtime.`), lines.join('\n'));
  assert.ok(lines.includes('Portable verification scanned 2 native files.'), 'every file is scanned');
  const current = (await f.receipt()).runtime;
  assert.notEqual(current, first);
  assert.match((await f.receipt()).portableCheck, /^[a-f0-9]{64}$/);
  // A key the current roots and rules do not produce: the same.
  await f.writeReceipt({ ...(await f.receipt()), portableCheck: 'f'.repeat(64) });
  const again = await f.rebuild();
  assert.ok(again.some(line => line.startsWith('Host output is unchanged, but runtime')), again.join('\n'));
  assert.ok(again.includes('Portable verification scanned 2 native files.'));
});
