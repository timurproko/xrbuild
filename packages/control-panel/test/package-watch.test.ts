import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { PackageList } from '../src/packages.ts';

test('the package list notices a package removed or added outside the panel', async t => {
  const repo = path.resolve(import.meta.dirname, '../../..'), scratch = process.env.XRB_TEST_ROOT ?? path.join(repo, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'package-watch-')); t.after(() => fs.rm(root, { recursive: true, force: true }));
  const builds = path.join(root, 'builds'), list = new PackageList(builds, async () => JSON.stringify({ id: 'Demo', version: '0.1.0' }));
  let changes = 0;
  const stop = list.watch(() => { changes++; }); t.after(stop);
  const until = async (expected: number, message: string) => { for (let i = 0; i < 60 && changes < expected; i++) await new Promise(r => setTimeout(r, 100)); assert.ok(changes >= expected, message); };
  await new Promise(r => setTimeout(r, 300)); // the watch is armed once the folder exists
  assert.ok((await fs.stat(builds)).isDirectory(), 'the builds folder is created to be watched');
  await fs.mkdir(path.join(builds, 'desktop'));
  await fs.writeFile(path.join(builds, 'desktop', 'Demo-0.1.0.zip'), 'zip');
  await until(1, 'a new package file is noticed');
  const seen = changes;
  await new Promise(r => setTimeout(r, 400));
  await fs.rm(path.join(builds, 'desktop', 'Demo-0.1.0.zip'));
  await until(seen + 1, 'a package deleted outside the panel is noticed');
  assert.deepEqual(await list.list(), []);
});
