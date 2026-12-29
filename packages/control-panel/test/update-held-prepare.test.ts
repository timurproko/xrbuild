import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { saveHeldBackupFromMarker } from '../src/update-backup.ts';
import { fastForward, WORKSPACE_MARKER } from '../src/update.ts';
import { fixture, git } from './helpers/update-fixture.ts';

async function heldFixture(t: Parameters<typeof fixture>[0]) {
  const f = await fixture(t), dir = f.workspace.checkout, publisher = f.workspace.publisher;
  const file = 'projects/app/loading.ts';
  await fs.mkdir(path.join(publisher, 'projects/app'), { recursive: true });
  await fs.writeFile(path.join(publisher, file), 'const label = "original";\n');
  git(publisher, 'add', file); git(publisher, 'commit', '-qm', 'Add loading label');
  git(publisher, 'push', '-q', 'origin', 'HEAD:main'); git(dir, 'pull', '-q', '--ff-only');
  const before = f.workspace.head();
  await fs.writeFile(path.join(dir, file), 'const label = "local";\n');
  const target = await f.workspace.publish(file, 'const label = "remote";\n');
  const result = await fastForward(dir, f.ctx, { git: f.runner, role: 'workspace', lfs: 'required', marker: WORKSPACE_MARKER });
  assert.deepEqual(result.held, [file]);
  return { f, dir, file, before, target, marker: path.resolve(dir, git(dir, 'rev-parse', '--git-path', 'xrb-update-held')) };
}

test('the requested backup prepares from the held marker without moving or changing the workspace', async t => {
  const { f, dir, file, before, target, marker } = await heldFixture(t);
  const backup = await saveHeldBackupFromMarker(dir, f.runner, marker);
  assert.equal(backup.before, before);
  assert.equal(backup.target, target);
  assert.deepEqual(backup.files, [file]);
  assert.equal(backup.contents[file], '7357bb0e7d84e829c69ceb9f8d039dea334d2f11d3f693006d81bb1fc3283290');
  assert.equal(git(dir, 'show', `${backup.ref}:${file}`), 'const label = "local";');
  assert.equal(f.workspace.head(), before);
  assert.equal(await fs.readFile(path.join(dir, file), 'utf8'), 'const label = "local";\n');
});

test('the requested backup refuses a file edited after the held result', async t => {
  const { f, dir, file, marker } = await heldFixture(t);
  await fs.writeFile(path.join(dir, file), 'const label = "new local";\n');
  await assert.rejects(saveHeldBackupFromMarker(dir, f.runner, marker), /Held files changed/);
  assert.equal(git(dir, 'for-each-ref', '--format=%(refname)', 'refs/xrb-update/backup/'), '');
  assert.equal(await fs.readFile(path.join(dir, file), 'utf8'), 'const label = "new local";\n');
});
