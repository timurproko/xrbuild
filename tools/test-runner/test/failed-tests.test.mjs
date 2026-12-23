// Intent: a failing job's failing tests are kept in its job file for the failed-tests artifact (XR2-500 part 4).
// Fixture: the node test runner's own failing-tests block, as the Host build log printed it (run 51273617616).
// The block is never printed by this file's own children, so the outer CI log names no failing test of its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { recordFailedTests, runInScratch } from '../run.mjs';
import { temporaryDirectory } from '../temp.mjs';

const BLOCK = [
  '✖ failing tests:',
  '',
  'test at packages\\control-panel\\test\\prerequisite-built-package.fixture.ts:92:1',
  '✖ real built Desktop and station packages provision once (2212.1196ms)',
  '  TypeError [Error]: Cannot read properties of null',
].join('\n');

function withJobFile(t, file) {
  const previous = process.env.XRB_FAILED_TESTS_FILE;
  process.env.XRB_FAILED_TESTS_FILE = file;
  t.after(() => { if (previous === undefined) delete process.env.XRB_FAILED_TESTS_FILE; else process.env.XRB_FAILED_TESTS_FILE = previous; });
}

test('a run records each failing test of its output in the job file, and writes nothing when none fails', async t => {
  const dir = await temporaryDirectory(t, { prefix: 'failed' });
  const file = path.join(dir, 'records', 'job.ndjson');
  withJobFile(t, file);
  recordFailedTests(`ℹ tests 1\n${BLOCK}`);
  recordFailedTests('ℹ fail 0');
  const lines = (await fs.readFile(file, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(lines, [{
    file: 'packages/control-panel/test/prerequisite-built-package.fixture.ts',
    line: 92,
    name: 'real built Desktop and station packages provision once',
  }]);
});

test('a child run hands its output to the capture and still reports its exit code', async t => {
  const dir = await temporaryDirectory(t, { prefix: 'failed-child' });
  withJobFile(t, path.join(dir, 'job.ndjson'));
  let captured = '';
  const status = await runInScratch(process.execPath, ['-e', "process.stdout.write('ordinary output\\n'); process.exitCode = 3;"], { onOutput: output => { captured = output; } });
  assert.equal(status, 3);
  assert.equal(captured, 'ordinary output\n');
});
