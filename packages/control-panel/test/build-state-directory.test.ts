import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { buildStateDirectory } from '../src/embedded-inputs.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

test('build state refuses product and fetched-dependency roots, including .cache, and accepts a separate workspace', async (t) => {
  const root = await temporaryDirectory(t, { prefix: 'build-state' });
  const core = path.join(root, 'core');
  for (const name of ['.cache', '.cache/native-deps', 'third_party', 'tools']) {
    const workspace = path.join(core, name, 'ws');
    await fs.mkdir(workspace, { recursive: true });
    await assert.rejects(buildStateDirectory(core, workspace, path.join(workspace, 'build'), true), /outside product sources/, name);
    await assert.rejects(fs.access(path.join(workspace, 'build')), `${name}: nothing is created`);
  }
  const user = path.join(root, 'user');
  await fs.mkdir(user);
  assert.equal(await buildStateDirectory(core, user, path.join(user, 'build'), true), path.join(user, 'build'));
});
