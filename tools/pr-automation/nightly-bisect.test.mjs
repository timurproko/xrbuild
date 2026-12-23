// Intent: a nightly failure's test file is bisected between the last green nightly and the failing commit, one file alone,
// and the first failing merge is named or the bisect says it was inconclusive (XR2-500 part 2). Fixture: a temporary git
// repository whose commits break one test file from the third commit on.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { temporaryDirectorySync } from '@xr-build/test-runner/temp';
import { bisectFiles, parseBisectOutcome, resultLine, stepExitCode } from './nightly-bisect.mjs';

const SCRIPT = fileURLToPath(new URL('./nightly-bisect.mjs', import.meta.url));

test('the step maps a pass to 0, a fail to 1, and a commit it cannot test or a past deadline to skip', () => {
  assert.equal(stepExitCode({ status: 0, pastDeadline: false, fileExists: true }), 0);
  assert.equal(stepExitCode({ status: 1, pastDeadline: false, fileExists: true }), 1);
  assert.equal(stepExitCode({ status: null, pastDeadline: false, fileExists: true }), 1);
  assert.equal(stepExitCode({ status: 0, pastDeadline: true, fileExists: true }), 125);
  assert.equal(stepExitCode({ status: 1, pastDeadline: false, fileExists: false }), 125);
});

test('git bisect output names the first bad commit, or says why it could not', () => {
  const sha = 'a'.repeat(40);
  assert.deepEqual(parseBisectOutcome(`b1 is good\n${sha} is the first 'bad' commit\ncommit ${sha}`), { kind: 'first-bad', sha });
  assert.equal(parseBisectOutcome('There are only \'skip\'ped commits left to test.\nThe first bad commit could be any of:').kind, 'inconclusive');
  assert.match(parseBisectOutcome('nothing useful').reason, /without naming a first bad commit/);
});

test('a result line names the merge, or the reason the bisect stopped', () => {
  assert.equal(
    resultLine({ file: 'packages/x/test/a.test.ts', outcome: { kind: 'first-bad', sha: 'abcdef1234' }, subject: 'feat: add it (#42)' }),
    '- `packages/x/test/a.test.ts`: first failing merge `abcdef1` feat: add it (#42)',
  );
  assert.equal(
    resultLine({ file: 'b.test.ts', outcome: { kind: 'inconclusive', reason: 'the file passed at the failing commit (exit 0)' } }),
    '- `b.test.ts`: inconclusive, the file passed at the failing commit (exit 0)',
  );
});

test('bisecting a file between a green and a failing commit names the commit that first broke it', t => {
  const repo = temporaryDirectorySync(t, { prefix: 'bisect' });
  const runner = path.join(temporaryDirectorySync(t, { prefix: 'bisect-runner' }), 'fake-runner.mjs');
  fs.writeFileSync(runner, "import fs from 'node:fs';\nprocess.exitCode = fs.readFileSync(process.argv[2], 'utf8').includes('BROKEN') ? 1 : 0;\n");
  const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args], { encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '--quiet', '-b', 'main', repo]);
  const file = 'check.test.txt';
  const shas = [];
  for (const [index, content] of ['ok', 'ok', 'BROKEN', 'BROKEN'].entries()) {
    fs.writeFileSync(path.join(repo, file), `${content} ${index}\n`);
    git('add', file);
    git('commit', '--quiet', '-m', `change ${index}`);
    shas.push(git('rev-parse', 'HEAD'));
  }
  const [, good, , bad] = shas;
  const results = bisectFiles({ repo, files: [file], good, bad, deadline: Date.now() + 120_000, runner, runnerArgs: [], scriptPath: SCRIPT });
  assert.deepEqual(results, [{ file, outcome: { kind: 'first-bad', sha: shas[2] } }]);
  assert.equal(spawnSync('git', ['-C', repo, 'bisect', 'log'], { encoding: 'utf8' }).status !== 0, true, 'bisect is reset after the run');
});

test('a file that already passes at the failing commit is inconclusive without bisecting', t => {
  const repo = temporaryDirectorySync(t, { prefix: 'bisect-pass' });
  const runner = path.join(temporaryDirectorySync(t, { prefix: 'bisect-runner' }), 'fake-runner-pass.mjs');
  fs.writeFileSync(runner, 'process.exitCode = 0;\n');
  const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args], { encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '--quiet', '-b', 'main', repo]);
  fs.writeFileSync(path.join(repo, 'ok.test.txt'), 'ok\n');
  git('add', 'ok.test.txt');
  git('commit', '--quiet', '-m', 'only');
  const head = git('rev-parse', 'HEAD');
  const [result] = bisectFiles({ repo, files: ['ok.test.txt'], good: head, bad: head, deadline: Date.now() + 120_000, runner, runnerArgs: [], scriptPath: SCRIPT });
  assert.equal(result.outcome.kind, 'inconclusive');
  assert.match(result.outcome.reason, /passed at the failing commit \(exit 0\)/);
});
