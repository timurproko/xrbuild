import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectorySync } from '@xr-build/test-runner/temp';
import { apiClients, bisectFiles, failureComment, failureSummary, jobLog, lastGreenNightly, logTail, mergesBetween, planTriage, prBody, scaffold, TAIL_LINES } from './nightly-triage.mjs';

// The shared delivery workflow's OpenSpec version validates the generated scaffold, the same version finalization uses.
// The shared workflow copy is XRB_WORKFLOW_HOME when set (CI), else the managed copy in ~/.workflow.
const WORKFLOW_HOME = process.env.XRB_WORKFLOW_HOME || path.join(os.homedir(), '.workflow');
const DELIVERY = path.join(WORKFLOW_HOME, 'bin', 'delivery.mjs');

test('first failure opens a PR, a repeat comments, green comments only with a PR open', () => {
  assert.equal(planTriage({ conclusion: 'failure', openPr: null }), 'open');
  assert.equal(planTriage({ conclusion: 'failure', openPr: { number: 3 } }), 'comment-failure');
  assert.equal(planTriage({ conclusion: 'success', openPr: { number: 3 } }), 'comment-green');
  assert.equal(planTriage({ conclusion: 'success', openPr: null }), 'none');
  assert.equal(planTriage({ conclusion: 'cancelled', openPr: null }), 'none');
});

test('the log tail ends at the last error, without timestamps or colours', () => {
  const log = ['2026-10-11T23:47:01.1234567Z step one', '2026-10-11T23:47:02.0Z \x1b[31mnot ok 3 - hands\x1b[0m', '2026-10-11T23:47:03.0Z ##[error]Process completed with exit code 1.', '2026-10-11T23:47:04.0Z Post job cleanup.'].join('\n');
  assert.equal(logTail(log), 'step one\nnot ok 3 - hands\n##[error]Process completed with exit code 1.');
  assert.equal(logTail(log, 1), 'not ok 3 - hands\n...\n##[error]Process completed with exit code 1.');
});

test('failing tests scrolled out of the tail by later output are listed first, once each', () => {
  const log = ['pkg-a test: ✖ throwaway fails (1ms)', 'pkg-a test: ✖ throwaway fails (1ms)', 'pkg-b test: ✔ fine', 'pkg-b test: ✔ fine too', '##[error]Process completed with exit code 1.'].join('\n');
  assert.equal(logTail(log, 2), 'pkg-a test: ✖ throwaway fails (1ms)\n...\npkg-b test: ✔ fine too\n##[error]Process completed with exit code 1.');
});

test('the log tail drops a leading byte order mark and every terminal escape, not only colours', () => {
  const log = ['﻿2026-10-11T23:47:01.0Z \x1b[36;1mnode test\x1b[0m\x1b[K', '2026-10-11T23:47:02.0Z ##[error]boom'].join('\n');
  assert.equal(logTail(log), 'node test\n##[error]boom');
});

test('the summary names the run, the failed jobs and steps, with their log tails', () => {
  const s = failureSummary({ runUrl: 'https://example.invalid/run/1', sha: 'abcdef1234', jobs: [{ name: 'Node tests', steps: ['Run pnpm test'], tests: [], tail: 'not ok 3' }] });
  assert.match(s, /failed at abcdef1: https:\/\/example.invalid\/run\/1/);
  assert.match(s, /## Node tests\n\nJob log: https:\/\/example.invalid\/run\/1\n\nFailed step: Run pnpm test\n\n<details>[\s\S]*```text\nnot ok 3\n```/);
});

test('Actions and Issues operations stay on the workflow token while PR creation uses the App', () => {
  const seen = [];
  const execute = (_file, args, options) => {
    seen.push({ path: args[3], token: options.env.GH_TOKEN });
    return '{}';
  };
  const clients = apiClients({ repositoryToken: 'app-token', workflowToken: 'workflow-token', execute });
  clients.actions('repos/example/project/actions/runs/1');
  clients.workflow('repos/example/project/issues?labels=nightly-failure');
  clients.workflow('repos/example/project/issues/4/comments', 'POST', { body: 'evidence' });
  clients.repository('repos/example/project/pulls', 'POST', { title: 'repair' });
  assert.deepEqual(seen, [
    { path: 'repos/example/project/actions/runs/1', token: 'workflow-token' },
    { path: 'repos/example/project/issues?labels=nightly-failure', token: 'workflow-token' },
    { path: 'repos/example/project/issues/4/comments', token: 'workflow-token' },
    { path: 'repos/example/project/pulls', token: 'app-token' },
  ]);
});

test('job logs use the read-only Actions credential', async () => {
  let authorization;
  const text = await jobLog('example/project', 9, 'read-token', async (_url, options) => {
    authorization = options.headers.authorization;
    return { ok: true, text: async () => 'failure log' };
  });
  assert.equal(authorization, 'Bearer read-token');
  assert.equal(text, 'failure log');
});

test('the scaffold is valid, preserves evidence, and the PR body is promotion-compatible but incomplete', t => {
  const repo = temporaryDirectorySync(t, { prefix: 'triage' });
  fs.mkdirSync(path.join(repo, 'openspec', 'specs'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'openspec', 'config.yaml'), 'schema: spec-driven\n');
  const input = {
    change: 'fix-nightly-2026-10-11', date: '2026-10-11', runUrl: 'https://example.invalid/run/1',
    sha: 'abcdef1234', jobs: [{ name: 'Node tests' }], summary: 'Nightly CI failed in Node tests at step Run tests.\n\n```text\nnot ok 3\n```',
  };
  const files = scaffold(input);
  for (const [file, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
    fs.writeFileSync(path.join(repo, file), text);
  }
  assert.ok(fs.existsSync(DELIVERY), `the shared workflow is missing at ${WORKFLOW_HOME}: set XRB_WORKFLOW_HOME or install it with `
    + 'git clone https://github.com/timurproko/MyWorkflows.git ~/.workflow && node ~/.workflow/bin/delivery.mjs install');
  execFileSync(process.execPath, [DELIVERY, 'openspec', 'validate', '--all', '--strict', '--no-interactive'], { cwd: repo, stdio: 'pipe', env: { ...process.env, CI: '1' } });
  const tasks = files['openspec/changes/fix-nightly-2026-10-11/tasks.md'];
  const body = prBody(input);
  assert.match(tasks, /- \[ \] 1\.1/);
  assert.match(files['openspec/changes/fix-nightly-2026-10-11/design.md'], /Run tests[\s\S]*not ok 3/);
  assert.match(body, /```openspec-implementation\n\{"version":3,"change":"fix-nightly-2026-10-11"\}\n```/);
  // The generated draft is incomplete until the fixer ticks its outcomes; the shared delivery bot promotes it then.
  assert.match(body, /## Implementation\n\n- \[ \] /);
  assert.doesNotMatch(body, /- \[x\] /);
  assert.match(failureComment({ summary: input.summary }), /opened this repair[\s\S]*Run tests[\s\S]*not ok 3/);
  assert.match(failureComment({ summary: input.summary, repeated: true }), /another failure/);
});

// Intent: nightly triage names every failing test and the last 40 log lines per job, and the PR carries them (XR2-500 part 2
// and the captain's note that each nightly failure PR must carry the failing names and log lines).
test('a failing job keeps its last 40 log lines, and the PR body carries the failing tests and those lines', () => {
  const log = Array.from({ length: 100 }, (_, i) => `line ${i + 1}`).join('\n');
  const tail = logTail(log);
  assert.equal(TAIL_LINES, 40);
  assert.equal(tail.split('\n').length, 40);
  assert.equal(tail.split('\n')[39], 'line 100');
  const jobs = [{ name: 'Host build and tests', url: 'https://example.invalid/job/1', steps: ['Run native'], tests: [{ file: 'packages/control-panel/test/x.fixture.ts', line: 92, name: 'provisions once' }], tail }];
  const summary = failureSummary({ runUrl: 'https://example.invalid/run/9', sha: 'abcdef1234', jobs, merges: [{ sha: 'c0ffee1', subject: 'fix: a (#7)' }] });
  const body = prBody({ change: 'fix-nightly-2026-12-23', date: '2026-12-23', runUrl: 'https://example.invalid/run/9', sha: 'abcdef1234', jobs, summary });
  assert.match(body, /- `packages\/control-panel\/test\/x.fixture.ts` line 92: provisions once \(Host build and tests\)/);
  assert.match(body, /Job log: https:\/\/example.invalid\/job\/1/);
  assert.match(body, /- c0ffee1 fix: a \(#7\)/);
  assert.ok(body.includes('line 100'));
  assert.match(body, /## Implementation\n\n- \[ \] /);
});

test('bisect takes at most five distinct failing files, in order', () => {
  const tests = ['a', 'b', 'a', 'c', 'd', 'e', 'f', 'g'].map(file => ({ file: `${file}.test.ts`, line: 1, name: file }));
  const files = bisectFiles([{ name: 'Node tests', url: '', steps: [], tests, tail: '' }]);
  assert.deepEqual(files, ['a.test.ts', 'b.test.ts', 'c.test.ts', 'd.test.ts', 'e.test.ts']);
});

test('the last green nightly is the newest successful scheduled run that started before the failing one', () => {
  const run = { id: 9, created_at: '2026-12-23T07:13:08Z' };
  const runs = [
    { id: 9, conclusion: 'success', created_at: '2026-12-23T07:13:08Z' },
    { id: 8, conclusion: 'failure', created_at: '2026-12-22T07:31:08Z' },
    { id: 7, conclusion: 'success', created_at: '2026-12-21T07:31:08Z' },
    { id: 6, conclusion: 'success', created_at: '2026-12-22T07:31:08Z' },
  ];
  assert.equal(lastGreenNightly(runs, run).id, 6);
  assert.equal(lastGreenNightly([], run), null);
});

test('merges since the green commit are listed first-parent, newest first, and say nothing when none landed', () => {
  const git = () => 'c3\tfeat: third (#3)\nc2\tfix: second (#2)';
  assert.deepEqual(mergesBetween(git, 'g', 'b'), [{ sha: 'c3', subject: 'feat: third (#3)' }, { sha: 'c2', subject: 'fix: second (#2)' }]);
  assert.deepEqual(mergesBetween(() => '', 'g', 'b'), []);
  assert.match(failureSummary({ runUrl: 'u', sha: 'abcdef1', jobs: [], merges: null }), /No earlier green nightly was found/);
});
