import assert from 'node:assert/strict';
import { test } from 'node:test';
import { backgroundFailureReporter } from '../ui/features/console/background-failure.js';
import { jobFailureMessage, preparationStepText } from '../ui/shared/models/job-lines.ts';

const failed = (id: number, extra = {}) => ({ id, kind: 'web-build', background: true, state: 'failed', title: 'Background: build Ascendis', projectId: 'apps/ascendis', error: 'Error: vite build failed', ...extra });

test('only a real background failure gets a notice, once per diagnostic until it is fixed', () => {
  const shown: number[] = [];
  const reporter = backgroundFailureReporter(job => shown.push(job.id));
  // A page watches a job run before it fails; a failure with no earlier state ended before the page saw it.
  const report = (job: ReturnType<typeof failed>, previous: object = { ...job, state: 'running' }) => reporter(job, previous);
  const lines = ['src/scene.ts: error TS1005: Missing semicolon', 'Build took 3 seconds'];
  report(failed(1, { state: 'cancelled', superseded: true }));
  report(failed(2, { background: false }));
  report(failed(3, { failureCode: 'inputs-changed' }));
  report(failed(4, { lines }));
  report(failed(4, { lines }), failed(4));
  report(failed(5, { state: 'running' }));
  report(failed(5, { lines: [lines[0], 'Build took 5 seconds'] }));
  report(failed(6, { lines: ['src/scene.ts: error TS2304: Symbol not found'] }));
  report(failed(7, { lines }));
  assert.deepEqual(shown, [4, 6]);
  report(failed(8, { lines, projectId: 'apps/other' }));
  report(failed(9, { state: 'done' }));
  report(failed(10, { lines }));
  assert.deepEqual(shown, [4, 6, 8, 10], 'a different app or a recurrence after a successful build is a new failure');
});

test('short messages leave technical diagnostics to the job log and explicit input refusals still have their own message', () => {
  assert.equal(jobFailureMessage(failed(4)), 'Something went wrong while building.');
  assert.equal(jobFailureMessage(failed(4, { failureCode: 'inputs-changed', error: 'different technical detail' })), 'Files changed while building, so try again.');
  assert.equal(jobFailureMessage(failed(4, { error: 'Embedded inputs changed during operation; retry' })), 'Something went wrong while building.', 'messages are never classified by text');
  assert.equal(jobFailureMessage(failed(4, { kind: 'publication', operation: 'unpublish' })), 'Something went wrong while unpublishing.');
});

test('the preparation step is the newest step line of a running job, from its log', () => {
  assert.equal(preparationStepText({ state: 'running', lines: ['Rebuild: apps (2 in the workspace)', 'Ascendis: rebuilding (its build is not current)'] }), 'Building');
  assert.equal(preparationStepText({ state: 'queued', lines: [] }), 'Queued');
  assert.equal(preparationStepText({ state: 'running', lines: ['ready'] }), null);
  assert.equal(preparationStepText({ state: 'done', lines: ['Ascendis: rebuilding (x)'] }), null);
});
