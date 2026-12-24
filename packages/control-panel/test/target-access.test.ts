import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { Worker } from 'node:worker_threads';
import { withTargetAccess } from '../src/target-access.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'target-access-long-dir' });
  const stage = path.join(root, 'verified'); await fs.mkdir(stage);
  await fs.writeFile(path.join(stage, 'input.txt'), 'verified bytes');
  await fs.writeFile(path.join(root, 'outside.txt'), 'outside bytes');
  return { root, stage, output: path.join(root, 'output') };
}

async function windowsAlias(t: TestContext, root: string) {
  const long = await fs.realpath(root);
  const executable = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe');
  const command = `(New-Object -ComObject Scripting.FileSystemObject).GetFolder('${long.replaceAll("'", "''")}').ShortPath`;
  const short = execFileSync(executable, ['-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8', windowsHide: true }).trim();
  if (short.toLowerCase() === long.toLowerCase()) { t.skip('This filesystem does not expose an 8.3 alias'); return null; }
  assert.equal(await fs.realpath(short), long);
  return { short, long };
}

test('Windows long and 8.3 paths identify the same verified tree and not-yet-created outputs', { skip: process.platform !== 'win32' }, async t => {
  const f = await fixture(t), alias = await windowsAlias(t, f.root); if (!alias) return;
  const stage = path.join(alias.short, 'verified'), output = path.join(alias.short, 'output');
  await withTargetAccess('alias-target', stage, [output], async () => {
    for (const root of [alias.short, alias.long]) {
      assert.deepEqual(await fs.readdir(path.join(root, 'verified')), ['input.txt']);
      assert.equal(await fs.readFile(pathToFileURL(path.join(root, 'verified/input.txt')), 'utf8'), 'verified bytes');
      await fs.lstat(root); // ancestor metadata used by ordinary package path validation
    }
    await fs.mkdir(path.join(alias.long, 'output/nested'), { recursive: true });
    await fs.writeFile(path.join(output, 'nested/from-short.txt'), 'short');
    await fs.writeFile(path.join(alias.long, 'output/nested/from-long.txt'), 'long');
    assert.equal(await fs.readFile(path.join(alias.long, 'output/nested/from-short.txt'), 'utf8'), 'short');
  });
  assert.equal(await fs.readFile(path.join(f.output, 'nested/from-long.txt'), 'utf8'), 'long');
});

test('Windows path aliases do not permit verified writes, external reads or linked escapes', { skip: process.platform !== 'win32' }, async t => {
  const f = await fixture(t), alias = await windowsAlias(t, f.root); if (!alias) return;
  for (const root of [alias.short, alias.long]) {
    await assert.rejects(withTargetAccess('alias-target', path.join(alias.long, 'verified'), [f.output], () => fs.writeFile(path.join(root, 'verified/input.txt'), 'changed')), /write to verified tree/);
    await assert.rejects(withTargetAccess('alias-target', path.join(alias.short, 'verified'), [f.output], () => fs.readFile(path.join(root, 'outside.txt'))), /read refused/);
  }
  await fs.mkdir(f.output);
  await fs.symlink(f.root, path.join(f.output, 'escape'), 'junction');
  await assert.rejects(withTargetAccess('alias-target', f.stage, [f.output], () => fs.readFile(path.join(alias.short, 'output/escape/outside.txt'))), /linked or inaccessible path/);
  assert.equal(await fs.readFile(path.join(f.stage, 'input.txt'), 'utf8'), 'verified bytes');
  assert.equal(await fs.readFile(path.join(f.root, 'outside.txt'), 'utf8'), 'outside bytes');
});

// docs/packager-setup.md: worker creation stays forbidden in target builds; only core's own file workers start outside them.
test('a target cannot start a worker inside its build boundary', async t => {
  const f = await fixture(t);
  await assert.rejects(withTargetAccess('worker-target', f.stage, [f.output], async () => { new Worker('', { eval: true }); }), /worker refused/);
});
