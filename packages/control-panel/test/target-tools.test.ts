import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { bindTargetTools, withTargetAccess, type TargetTools } from '../src/target-access.ts';

async function fixture(t: { after(fn: () => Promise<void>): void }) {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'target-tools-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const input = path.join(root, 'verified'), out = path.join(root, 'out'), resource = path.join(root, 'key'), lock = path.join(root, 'operation.lock');
  await fs.mkdir(input); await fs.mkdir(out); await fs.writeFile(path.join(input, 'app.txt'), 'verified'); await fs.writeFile(resource, 'test-key');
  const scope = (tools: TargetTools, run: () => Promise<unknown>) => withTargetAccess('station', input, [out], run, tools);
  return { root, input, out, resource, lock, scope };
}

test('reviewed signing/device operations are pre-bound, zero-argument and confined to declared resources', async t => {
  const f = await fixture(t);
  const tools = bindTargetTools('station', { sign: { reads: [f.resource], locks: [f.lock], subprocesses: true, async run() {
    assert.equal(await fs.readFile(f.resource, 'utf8'), 'test-key');
    await fs.writeFile(f.lock, 'lease', { flag: 'wx' });
    try {
      await new Promise<void>((resolve, reject) => execFile(process.execPath, ['-e', 'process.exit(0)'], { cwd: f.out, windowsHide: true }, error => error ? reject(error) : resolve()));
      return 'signed';
    } finally { await fs.unlink(f.lock); }
  } } });
  await f.scope(tools, async () => { assert.equal(await tools.sign(), 'signed'); });
  await assert.rejects(tools.sign(), /outside its target invocation/);
  await assert.rejects(withTargetAccess('other', f.input, [f.out], () => tools.sign(), tools), /outside its target invocation/);
  const foreign = bindTargetTools('station', {});
  await assert.rejects(f.scope(foreign, () => tools.sign()), /outside its target invocation/);
  await assert.rejects(f.scope(tools, async () => { await (tools.sign as any)('command'); }), /tool arguments/);
  await assert.rejects(f.scope(tools, async () => { bindTargetTools('station', {}); }), /Cannot register/);
  await assert.rejects(f.scope(tools, async () => { await withTargetAccess('escape', f.root, [f.out], async () => {}); }), /nested target boundary/);
  await assert.rejects(f.scope(tools, async () => { await tools.sign(); execFile(process.execPath, ['-e', 'process.exit(0)']); }), /subprocess/);
  await assert.rejects(f.scope(tools, async () => { await tools.sign(); await fs.readFile(f.resource); }), /read refused/);
});

test('tool grants cannot mutate inputs/resources, read undeclared machine files or swallow violations', async t => {
  const f = await fixture(t), outside = path.join(f.root, 'other'); await fs.writeFile(outside, 'unrelated');
  for (const attack of [() => fs.writeFile(path.join(f.input, 'app.txt'), 'changed'), () => fs.writeFile(f.resource, 'changed'), () => fs.readFile(outside), () => fs.writeFile(path.join(f.root, 'other.lock'), 'changed')]) {
    const tools = bindTargetTools('station', { sign: { reads: [f.resource], locks: [f.lock], subprocesses: true, async run() { try { await attack(); } catch {} } } });
    await assert.rejects(f.scope(tools, () => tools.sign()), /Target station:.*refused/);
  }
  const overlap = bindTargetTools('station', { sign: { reads: [f.root], async run() { assert.fail(); } } });
  await assert.rejects(f.scope(overlap, () => overlap.sign()), /overlaps target trees/);
  assert.equal(await fs.readFile(f.resource, 'utf8'), 'test-key');
});
