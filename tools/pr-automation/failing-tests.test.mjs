// Intent: nightly triage names every failing test file and test name per job, and the failed-tests artifact carries them
// (XR2-500 part 2 and 4). Fixture: the Host build log lines of nightly run 51273617616 (2026-12-23).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { temporaryDirectorySync } from '../test-runner/temp.mjs';
import { failedTestRecords, failedTestsFile, parseFailingTests, readRunnerTests } from './failing-tests.mjs';

const HOST_BUILD_LOG = [
  '2026-12-23T07:31:22.1778119Z ✖ real built Desktop and station packages provision once, activate and recover in both Embed modes (2212.1196ms)',
  '2026-12-23T07:31:22.1988367Z ℹ tests 1',
  '2026-12-23T07:31:22.1995283Z ✖ failing tests:',
  '2026-12-23T07:31:22.1995513Z ',
  '2026-12-23T07:31:22.1996007Z test at packages\\control-panel\\test\\prerequisite-built-package.fixture.ts:92:1',
  '2026-12-23T07:31:22.1996949Z ✖ real built Desktop and station packages provision once, activate and recover in both Embed modes (2212.1196ms)',
  '2026-12-23T07:31:22.1997653Z   TypeError [Error]: Cannot read properties of null (reading \'1\')',
].join('\n');

test('the failing tests block names the file, line and test of each failure, with forward slashes', () => {
  assert.deepEqual(parseFailingTests(HOST_BUILD_LOG), [{
    file: 'packages/control-panel/test/prerequisite-built-package.fixture.ts',
    line: 92,
    name: 'real built Desktop and station packages provision once, activate and recover in both Embed modes',
  }]);
});

test('a failure named twice is listed once, and a log without a failing tests block names none', () => {
  const twice = `${HOST_BUILD_LOG}\n${HOST_BUILD_LOG}`;
  assert.equal(parseFailingTests(twice).length, 1);
  assert.deepEqual(parseFailingTests('ℹ tests 3\nℹ fail 0\n✔ passes (4ms)'), []);
});

test('a job with no named test records one entry naming the job, so the artifact is never empty', () => {
  assert.deepEqual(failedTestRecords({ job: 'Embedded public boundaries', tests: [] }), [
    { job: 'Embedded public boundaries', file: null, line: null, name: null, note: 'no node test failed; see the job log' },
  ]);
  assert.deepEqual(failedTestRecords({ job: 'Node tests', tests: [{ file: 'a.test.ts', line: 3, name: 'b' }] }), [
    { job: 'Node tests', file: 'a.test.ts', line: 3, name: 'b' },
  ]);
});

test('the runner records each failing-tests block, and the job reads back each named test once', t => {
  const dir = temporaryDirectorySync(t, { prefix: 'failing-tests' });
  const file = path.join(dir, 'job.ndjson');
  const block = HOST_BUILD_LOG.split('\n').slice(2).join('\n');
  fs.writeFileSync(file, `${JSON.stringify({ block })}\n${JSON.stringify({ block })}\n`);
  assert.deepEqual(readRunnerTests(file), [{
    file: 'packages/control-panel/test/prerequisite-built-package.fixture.ts',
    line: 92,
    name: 'real built Desktop and station packages provision once, activate and recover in both Embed modes',
  }]);
});

// The shared nightly triage bisects only the files a failed-tests.json lists, so the file must list every failing file.
test('the failed-tests file lists each failing file once for the nightly bisect, with its records beside the list', () => {
  const tests = [
    { file: 'a.test.ts', line: 3, name: 'first' },
    { file: 'a.test.ts', line: 9, name: 'second' },
    { file: 'b.test.ts', line: 1, name: 'third' },
  ];
  assert.deepEqual(failedTestsFile({ job: 'Node tests', tests }), {
    job: 'Node tests',
    files: ['a.test.ts', 'b.test.ts'],
    records: tests.map(test => ({ job: 'Node tests', ...test })),
  });
  assert.deepEqual(failedTestsFile({ job: 'Embedded public boundaries', tests: [] }).files, []);
});
