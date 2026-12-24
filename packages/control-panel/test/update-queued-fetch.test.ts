import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fetchUpdateSources } from '../src/update.ts';
import { fixture, git, snapshot } from './helpers/update-fixture.ts';

// OpenSpec (control-panel): a queued Update fetches at once and moves nothing a running app uses before it stops.
test('a queued Update fetches both clones and leaves HEAD, index, files and local work as they were', async t => {
  const f = await fixture(t), core = f.core.checkout, workspace = f.workspace.checkout;
  await fs.writeFile(path.join(workspace, 'other.txt'), 'edited while the app runs\n');
  await fs.writeFile(path.join(workspace, 'notes.txt'), 'untracked work\n');
  const before = { core: await snapshot(core), workspace: await snapshot(workspace), edit: await fs.readFile(path.join(workspace, 'other.txt'), 'utf8') };
  const coreTip = await f.core.publish('shared.txt', 'core two\n'), workspaceTip = await f.workspace.publish('shared.txt', 'workspace two\n');
  const lines: string[] = [];

  await fetchUpdateSources(workspace, line => lines.push(line), { core, git: f.runner });

  assert.equal(git(core, 'rev-parse', 'refs/remotes/origin/main'), coreTip, lines.join('\n'));
  assert.equal(git(workspace, 'rev-parse', 'refs/remotes/origin/main'), workspaceTip, lines.join('\n'));
  assert.deepEqual({ core: await snapshot(core), workspace: await snapshot(workspace), edit: await fs.readFile(path.join(workspace, 'other.txt'), 'utf8') }, before);
  assert.equal(await fs.readFile(path.join(workspace, 'notes.txt'), 'utf8'), 'untracked work\n');
  assert.deepEqual(f.calls.filter(call => !['ls-remote', 'check-ref-format', 'fetch'].includes(call.args[0]!)), []);
});
