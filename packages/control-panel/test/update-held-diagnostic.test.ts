import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fastForward, WORKSPACE_MARKER } from '../src/update.ts';
import { fixture, git } from './helpers/update-fixture.ts';

test('the requested held diagnostic records the actual working-copy plan', async t => {
  const f = await fixture(t), dir = f.workspace.checkout, publisher = f.workspace.publisher;
  const file = 'projects/app/loading.ts';
  await fs.mkdir(path.join(publisher, 'projects/app'), { recursive: true });
  await fs.writeFile(path.join(publisher, file), 'const label = "original";\n');
  git(publisher, 'add', file); git(publisher, 'commit', '-qm', 'Add loading label');
  git(publisher, 'push', '-q', 'origin', 'HEAD:main'); git(dir, 'pull', '-q', '--ff-only');
  const before = f.workspace.head();
  await fs.writeFile(path.join(dir, file), 'const label = "local";\n');
  const landing = await f.workspace.publish(file, 'const label = "remote";\n');
  const result = await fastForward(dir, f.ctx, { git: f.runner, role: 'workspace', lfs: 'required', marker: WORKSPACE_MARKER });
  assert.deepEqual(result.held, [file]);
  const marker = path.resolve(dir, git(dir, 'rev-parse', '--git-path', 'xrb-update-held'));
  const saved = JSON.parse(await fs.readFile(marker, 'utf8')) as { contents: Record<string, string> };
  assert.equal(saved.contents[file], '7357bb0e7d84e829c69ceb9f8d039dea334d2f11d3f693006d81bb1fc3283290');
  assert.deepEqual(f.lines.filter(line => line.includes('held diagnostic:')), [
    `Workspace: held diagnostic: before=${before} landing=${before} behind=0 plannedLanding=${landing} plannedBehind=1 edited=["${file}"]`,
  ]);
});
