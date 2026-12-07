import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { inspectZip } from '../src/artifact-zip.ts';
import { archiveVerifiedFolder, withTargetAccess } from '../src/target-access.ts';

const collect = async (file: string) => {
  const members: Record<string, string> = {};
  await inspectZip(file, async (name, bytes) => { const parts: Buffer[] = []; for await (const chunk of bytes) parts.push(chunk); members[name] = Buffer.concat(parts).toString('utf8'); });
  return members;
};

test('archives a verified tree whose files lie past Windows MAX_PATH', async t => {
  const root = await fs.mkdtemp(path.join(process.env.XRB_TEST_ROOT ?? os.tmpdir(), 'zip-long-path-'));
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5 }));
  const stage = path.join(root, 'payload');
  let deep = stage;
  while (deep.length < 250) deep = path.join(deep, 'deep-include-folder');
  const relativeDeep = path.relative(stage, deep).split(path.sep).join('/');
  const long = path.join(deep, 'a-header-file-name-that-crosses-the-limit.h'), bulk = 'compressible '.repeat(4096);
  assert.ok(long.length > 260, `fixture path is ${long.length} characters`);
  await fs.mkdir(deep, { recursive: true });
  await fs.writeFile(long, 'deep bytes');
  await fs.writeFile(path.join(stage, '.hidden'), 'hidden bytes');
  await fs.writeFile(path.join(stage, 'bulk.txt'), bulk);
  await fs.mkdir(path.join(stage, 'empty'));
  const file = path.join(root, 'out', 'package.zip'); await fs.mkdir(path.dirname(file));

  await withTargetAccess('zip-test', stage, [path.dirname(file)], () => archiveVerifiedFolder(stage, file));

  assert.deepEqual(await collect(file), {
    '.hidden': 'hidden bytes', 'bulk.txt': bulk, [`${relativeDeep}/a-header-file-name-that-crosses-the-limit.h`]: 'deep bytes',
  });
  assert.ok((await fs.stat(file)).size < bulk.length, 'members are deflated');
  if (process.platform === 'win32') {
    const listed = spawnSync(path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32/tar.exe'), ['-tf', file], { encoding: 'utf8', windowsHide: true });
    assert.equal(listed.status, 0, listed.stderr);
    assert.ok(listed.stdout.includes(`${relativeDeep}/a-header-file-name-that-crosses-the-limit.h`));
  }
  await assert.rejects(archiveVerifiedFolder(stage, file), /could not create package archive/, 'an existing archive is never overwritten');
  assert.deepEqual(Object.keys(await collect(file)).length, 3);
});
