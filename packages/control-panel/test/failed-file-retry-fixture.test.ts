import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';

test('disposable retry checks out the two-parent test merge', t => {
  const { GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_SHA: dispatchSha } = process.env;
  if (event === 'pull_request') assert.fail('Controlled failure for the initial pull request run');
  assert.equal(event, 'workflow_dispatch');
  assert.equal(ref, 'refs/heads/main');
  assert.match(dispatchSha ?? '', /^[0-9a-f]{40}$/);

  const revision = execFileSync('git', ['rev-list', '--parents', '-n', '1', 'HEAD'], {
    cwd: new URL('../../../', import.meta.url),
    encoding: 'utf8',
  }).trim();
  const [checkout, base, head] = revision.split(' ');
  assert.equal(revision.split(' ').length, 3, 'Checkout must have exactly two parents');
  assert.equal(base, dispatchSha, 'First parent must be the main commit that received the dispatch');
  assert.notEqual(head, base);
  t.diagnostic(`Retry fixture checkout ${checkout}; first parent ${base}; second parent ${head}`);
});
