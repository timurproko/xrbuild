// The rule under test: docs/confidentiality.md, "Commit addresses". Each case pushes for real to a bare remote whose
// pre-push hook runs the check exactly as .githooks/pre-push does.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { RULE_SINCE } from './commit-identity.mjs';
import { temporaryDirectorySync } from '../test-runner/temp.mjs';

const CHECK = fileURLToPath(new URL('./commit-identity.mjs', import.meta.url));
const PERSONAL = 'jane.doe@example.com';
const NO_REPLY = '41532519+jane-doe@users.noreply.github.com';
const DAY = 24 * 60 * 60 * 1000;
const AFTER = new Date(RULE_SINCE + DAY).toISOString();
const BEFORE = new Date(RULE_SINCE - DAY).toISOString();

function fixture(t) {
  const root = temporaryDirectorySync(t, { prefix: 'identity-test' });
  const repo = path.join(root, 'work');
  const remote = path.join(root, 'remote.git');
  const hooks = path.join(root, 'hooks');
  fs.mkdirSync(hooks);
  fs.writeFileSync(path.join(hooks, 'pre-push'), `#!/bin/sh\nnode "${CHECK.replace(/\\/g, '/')}" "$1" || exit 1\n`, { mode: 0o755 });
  const run = (cwd, args, env = {}) => spawnSync('git', args, {
    cwd, encoding: 'utf8', env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env },
  });
  const ok = (cwd, args, env) => {
    const result = run(cwd, args, env);
    assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
    return result.stdout.trim();
  };
  ok(root, ['init', '--quiet', '--bare', '-b', 'main', remote]);
  ok(root, ['init', '--quiet', '-b', 'main', repo]);
  ok(repo, ['config', 'core.hooksPath', hooks]);
  ok(repo, ['remote', 'add', 'origin', remote]);
  const commit = (message, { author = NO_REPLY, committer = author, date = AFTER, committed = date } = {}) => {
    fs.appendFileSync(path.join(repo, 'notes.txt'), `${message}\n`);
    ok(repo, ['add', 'notes.txt']);
    ok(repo, ['commit', '--quiet', '-m', message], {
      GIT_AUTHOR_NAME: 'Jane Doe', GIT_AUTHOR_EMAIL: author, GIT_AUTHOR_DATE: date,
      GIT_COMMITTER_NAME: 'Jane Doe', GIT_COMMITTER_EMAIL: committer, GIT_COMMITTER_DATE: committed,
    });
    return ok(repo, ['rev-parse', 'HEAD']);
  };
  const push = (...extra) => run(repo, ['push', ...extra, 'origin', 'HEAD:refs/heads/topic']);
  const remoteTopic = () => run(remote, ['rev-parse', '--verify', '--quiet', 'refs/heads/topic']).stdout.trim();
  return { commit, push, remoteTopic };
}

test('a push whose new commits carry a personal address is refused, naming commits and fields but no address', (t) => {
  const { commit, push, remoteTopic } = fixture(t);
  commit('base');
  const byAuthor = commit('written elsewhere', { author: PERSONAL, committer: NO_REPLY });
  const byCommitter = commit('rebased elsewhere', { author: NO_REPLY, committer: PERSONAL });
  const byTrailer = commit(`paired work\n\nCo-authored-by: Jane Doe <${PERSONAL}>`);
  const result = push();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, new RegExp(`${byAuthor.slice(0, 12)} author\\n`));
  assert.match(result.stderr, new RegExp(`${byCommitter.slice(0, 12)} committer\\n`));
  assert.match(result.stderr, new RegExp(`${byTrailer.slice(0, 12)} trailer\\n`));
  assert.equal(result.stderr.includes(PERSONAL), false);
  assert.equal(remoteTopic(), '');
});

test('a push whose new commits carry only GitHub no-reply addresses goes through', (t) => {
  const { commit, push, remoteTopic } = fixture(t);
  commit('base');
  const head = commit(`paired work\n\nCo-authored-by: Jane Doe <${NO_REPLY}>`);
  assert.equal(push().status, 0);
  assert.equal(remoteTopic(), head);
});

test('commits the remote already has, or authored before the rule began, do not hold a push', (t) => {
  const { commit, push, remoteTopic } = fixture(t);
  commit('published before the check existed', { author: PERSONAL });
  assert.equal(push('--no-verify').status, 0);
  commit('older work rebased today', { author: PERSONAL, committer: NO_REPLY, date: BEFORE, committed: AFTER });
  const head = commit('new work');
  assert.equal(push().status, 0);
  assert.equal(remoteTopic(), head);
});
