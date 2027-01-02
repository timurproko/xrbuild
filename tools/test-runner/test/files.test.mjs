import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { laneFor, laneRuns, NODE_ARGS } from '../files.mjs';
import { repository } from '../scratch.mjs';

// The files lane ran every named file with plain node --test, so runtime's entries.test.ts, which Node tests runs with
// tsx, stopped at load on a .tsx import (Unknown file extension ".tsx") while its own job passed it. Each file now runs
// with the runner its package's test script gives it; the files need not exist, only their packages.
test('the files lane runs each file the way its own job does', async () => {
  assert.deepEqual(laneFor('packages/runtime/test/entries.test.ts'), { kind: 'tsx', folder: 'packages/runtime', file: 'test/entries.test.ts', runnerFlags: [], testFlags: [] });
  assert.equal(laneFor('packages/react/test/a.test.tsx').kind, 'tsx');
  // ui-kit's test script runs pnpm run test:all: node --test for its .test.ts files, tsx --test for its .test.tsx files.
  assert.equal(laneFor('packages/ui-kit/test/a.test.tsx').kind, 'tsx');
  assert.equal(laneFor('packages/ui-kit/test/a.test.ts').kind, 'node');
  for (const file of ['packages/control-panel/test/a.test.ts', 'tools/pc-checks/a.test.mjs', 'embedded/plugins/debug/test/a.test.ts']) assert.equal(laneFor(file).kind, 'node', file);
  // Embedded projects build first and run with tsx in the embedded workspace, which the lane's root install leaves out.
  const refused = laneFor('embedded/projects/core/voice-assistant/test/a.test.mjs');
  assert.equal(refused.kind, 'refused');
  assert.match(refused.reason, /^embedded\/projects\/core\/voice-assistant runs its tests with tsx in a workspace of its own/);

  const { runs } = laneRuns(['packages/control-panel/test/b.test.ts', 'packages/runtime/test/entries.test.ts', 'packages/react/test/a.test.tsx', 'packages/control-panel/test/a.test.ts', 'packages/runtime/test/a.test.ts']);
  assert.deepEqual(runs.map(({ kind, folder, files }) => ({ kind, folder, files })), [
    { kind: 'node', folder: '.', files: ['packages/control-panel/test/b.test.ts', 'packages/control-panel/test/a.test.ts'] },
    { kind: 'tsx', folder: 'packages/runtime', files: ['test/entries.test.ts', 'test/a.test.ts'] },
    { kind: 'tsx', folder: 'packages/react', files: ['test/a.test.tsx'] },
  ]);
  // Every other file keeps the control-panel groups' concurrency, as the lane gave every file before.
  const workflow = (await fs.readFile(path.join(repository, '.github/workflows/ci.yml'), 'utf8')).replace(/\r\n/g, '\n');
  const groups = workflow.slice(workflow.indexOf('\n  control-panel:\n'), workflow.indexOf('\n  embedded:\n'));
  assert.deepEqual(NODE_ARGS, [groups.match(/^ +args: (--test-concurrency=\d+) /m)[1]]);
});
