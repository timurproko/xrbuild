import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { pluginContent, copyContent } from '../src/package-content.ts';

async function fixture(t: TestContext) {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'payload-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const write = async (file: string, value: unknown) => { await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true }); await fs.writeFile(path.join(root, file), typeof value === 'string' ? value : JSON.stringify(value)); };
  const context = { sourceRoot: path.join(root, 'plugin'), dependencyRoot: path.join(root, 'third_party') };
  const bin = path.join(root, 'plugin/bin');
  await write('plugin/bin/tracker.dll', 'library');
  await write('third_party/tracker/model.bin', 'model');
  await write('third_party/tracker/runtime.dll', 'runtime');
  await write('plugin/deps.json', { sources: [{ id: 'tracker-runtime', kind: 'dir', dest: 'tracker' }] });
  await write('plugin/deps.lock.json', Object.fromEntries(['model.bin', 'runtime.dll'].map(file => [`tracker/${file}`, createHash('sha256').update(file === 'model.bin' ? 'model' : 'runtime').digest('hex')])));
  const manifest = { version: 2, files: [{ from: 'bin', include: ['tracker.dll'] }, { from: 'dependency:tracker-runtime', include: ['**/*'], to: '.' }] };
  await write('plugin/bin/xrb-runtime.json', manifest);
  return { root, bin, context, write, manifest };
}

test('v2 payload copies pinned dependency runtime and nested assets without workspace metadata', async t => {
  const f = await fixture(t), content = await pluginContent(f.bin, f.context);
  assert.deepEqual(content.files.map(f => f.relative), ['model.bin', 'runtime.dll', 'tracker.dll']);
  await copyContent(content, path.join(f.root, 'output'));
  assert.deepEqual((await fs.readdir(path.join(f.root, 'output'))).sort(), ['model.bin', 'runtime.dll', 'tracker.dll']);
});

test('v2 refuses unsafe sources, destinations, missing patterns, unknown or changed dependency pins', async t => {
  const f = await fixture(t);
  for (const entry of [{ from: 'C:/author/data', include: ['*'] }, { from: '../outside', include: ['*'] }, { from: 'bin', include: ['missing.dll'] }, { from: 'bin', include: ['tracker.dll'], to: '../outside' }, { from: 'dependency:unknown', include: ['*'] }, { from: 'bin', include: ['tracker.dll'], redistributable: false }]) {
    await f.write('plugin/bin/xrb-runtime.json', { version: 2, files: [entry] });
    await assert.rejects(pluginContent(f.bin, f.context), /Plugin plugin: entry 0:/);
  }
  await f.write('plugin/bin/xrb-runtime.json', f.manifest);
  await f.write('third_party/tracker/model.bin', 'changed');
  await assert.rejects(pluginContent(f.bin, f.context), /matching pin/);
});

test('v1 inventories and literal include files remain compatible with migration warnings', async t => {
  const f = await fixture(t), warnings: string[] = [];
  await f.write('plugin/bin/xrb-runtime.json', { version: 1, files: ['tracker.dll'] });
  assert.equal((await pluginContent(f.bin, f.context, message => warnings.push(message))).files.length, 1);
  await fs.unlink(path.join(f.bin, 'xrb-runtime.json'));
  await f.write('plugin/xrb-runtime.cmake', 'set(XRB_RUNTIME_FILES "tracker.dll")');
  assert.equal((await pluginContent(f.bin, f.context, message => warnings.push(message))).files.length, 1);
  assert.equal(warnings.length, 2);
  await f.write('plugin/xrb-runtime.cmake', 'execute_process(COMMAND unsafe)');
  await assert.rejects(pluginContent(f.bin, f.context), /literal/);
});
