import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ActivityRegistry, projectAdmissionRefusal, type ProjectAdmissionJob } from '../src/platform/jobs/admission.ts';

test('XR2-832: named activity holds remain busy until every release runs', () => {
  const activity = new ActivityRegistry();
  const releaseFirst = activity.hold('savingHands');
  const releaseSecond = activity.hold('savingHands');
  assert.equal(activity.busy(['savingHands']), true);
  releaseFirst();
  releaseFirst();
  assert.equal(activity.busy(['savingHands']), true, 'one hold cannot clear another hold');
  releaseSecond();
  assert.equal(activity.busy(['savingHands']), false);
});

test('XR2-832: project admission preserves update, runner, then project-job refusal order', () => {
  const activeJobs: ProjectAdmissionJob[] = [
    { kind: 'web-build', projectId: 'demo', title: 'Build demo', state: 'running' },
    { kind: 'update', projectId: null, title: 'Update', state: 'running' },
  ];
  const calls: string[] = [];
  let runnerProjectId: string | null = 'demo';
  const port = {
    active: () => { calls.push('active'); return activeJobs; },
    runnerProjectId: () => { calls.push('runner'); return runnerProjectId; },
  };
  assert.equal(projectAdmissionRefusal('demo', port), 'wait for the update to finish before changing projects');
  assert.deepEqual(calls, ['active'], 'an update refusal short-circuits before runner or project-job checks');

  activeJobs.splice(1);
  calls.length = 0;
  assert.equal(projectAdmissionRefusal('demo', port), 'demo is running: stop it first');
  assert.deepEqual(calls, ['active', 'runner'], 'a runner refusal precedes the project-job lookup');

  calls.length = 0;
  runnerProjectId = null;
  assert.equal(projectAdmissionRefusal('demo', port), 'Build demo is running for this project');
  assert.deepEqual(calls, ['active', 'runner', 'active'], 'project jobs are consulted last');
  assert.equal(projectAdmissionRefusal('missing', port), null);
});
