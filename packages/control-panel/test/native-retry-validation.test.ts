import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import test from 'node:test';

test('disposable native retry has one controlled first-attempt failure', (t) => {
  const snapshot = execFileSync('git', ['show', '-s', '--format=%H %P %T', 'HEAD'], { encoding: 'utf8' }).trim();
  t.diagnostic(`Tested commit, parents and tree: ${snapshot}`);
  if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
    assert.notEqual(process.env.GITHUB_RUN_ATTEMPT, '1', 'Controlled failure on the original pull request attempt');
  }
});
