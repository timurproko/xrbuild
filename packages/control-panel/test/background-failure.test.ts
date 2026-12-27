import assert from 'node:assert/strict';
import { test } from 'node:test';
import { failedBackgroundJobs, failureMessage, failureTooltip } from '../ui/features/console/background-failure.js';
import { preparationStepText } from '../ui/shared/job-lines.js';

// XR2-693 part 3: a failed background job is the one thing the panel tells the person about, with a retry.
const failed = (id: number, extra = {}) => ({ id, kind: 'web-build', background: true, state: 'failed', title: 'Background: build Ascendis', projectId: 'apps/ascendis', error: 'Error: vite build failed', ...extra });

test('a failed background job is listed until a later job of the same app answers it', () => {
  assert.deepEqual(failedBackgroundJobs([failed(4)]).map(job => job.id), [4]);
  assert.deepEqual(failedBackgroundJobs([failed(4), { ...failed(5), state: 'running' }]), [], 'the keeper\'s retry running answers it');
  assert.deepEqual(failedBackgroundJobs([failed(4), failed(5)]).map(job => job.id), [4, 5], 'a second failure does not answer the first');
  assert.deepEqual(failedBackgroundJobs([failed(4), failed(5, { projectId: 'apps/other', title: 'Background: build Other' })]).map(job => job.id), [4, 5]);
  assert.deepEqual(failedBackgroundJobs([failed(4), { id: 6, kind: 'web-build', projectId: 'apps/ascendis', state: 'done', title: 'Build Ascendis' }]), [], 'a person\'s own finished build answers it');
});

test('a person\'s finished Rebuild answers every earlier failure, a cancelled job or a person\'s failure is never listed', () => {
  assert.deepEqual(failedBackgroundJobs([failed(4), { id: 9, kind: 'host-rebuild', state: 'done', title: 'Rebuild' }]), []);
  assert.deepEqual(failedBackgroundJobs([failed(4, { cancelled: true }), failed(5, { background: false })]), []);
});

test('the toast explains the failure and the tooltip only explains retry', () => {
  assert.equal(failureMessage(failed(4)), 'Something went wrong while building.');
  assert.equal(failureMessage(failed(4,{failureCode:'inputs-changed', error:'different technical detail'})), 'Files changed while building, so try again.');
  assert.equal(failureMessage(failed(4,{error:'Embedded inputs changed during operation; retry'})), 'Something went wrong while building.', 'messages are never classified by text');
  assert.equal(failureMessage(failed(4,{kind:'publication',operation:'unpublish'})), 'Something went wrong while unpublishing.');
  assert.equal(failureMessage(failed(4,{failureCode:'prerequisite-failed'})), 'An earlier step did not finish, so try again.');
  assert.equal(failureTooltip([]), '');
  assert.equal(failureTooltip([failed(4), failed(5, { title: 'Background: Native host' })]), 'Click to try again. The build runs in the background.');
});

// XR2-693 part 3: Run, Build and Publish name their preparation step in their own control instead of a dialog.
test('the preparation step is the newest step line of a running job, from its log', () => {
  assert.equal(preparationStepText({ state: 'running', lines: ['Rebuild: apps (2 in the workspace)', 'Ascendis: rebuilding (its build is not current)'] }), 'Building');
  assert.equal(preparationStepText({ state: 'queued', lines: [] }), 'Queued');
  assert.equal(preparationStepText({ state: 'running', lines: ['ready'] }), null);
  assert.equal(preparationStepText({ state: 'done', lines: ['Ascendis: rebuilding (x)'] }), null);
});
