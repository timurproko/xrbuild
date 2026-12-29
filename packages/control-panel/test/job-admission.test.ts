import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ActivityRegistry, cancellableLaunch, projectAdmissionRefusal, withRestartFileWrite, withSettingsWrite, type ProjectAdmissionJob } from '../src/platform/jobs/admission.ts';
import { JobCancelled, type JobContext } from '../src/jobs.ts';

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

test('XR2-832: cancellable launch stops the runner and rejects after cancellation', async () => {
  const abort = new AbortController();
  const context: JobContext = { signal: abort.signal, line: () => {}, run: async () => {} };
  let stopped = 0;
  await assert.rejects(cancellableLaunch(context, async () => { abort.abort(); return { url: 'http://localhost' }; }, () => { stopped += 1; }), JobCancelled);
  assert.equal(stopped, 1, 'aborting the owning job triggers the run stop exactly once');
});

test('XR2-832: restart file writes are tracked until work settles and always released', async () => {
  let tracked: AbortController | null = null;
  let released = 0;
  const result = await withRestartFileWrite(async check => { check(); return 'written'; }, (controller, done) => {
    tracked = controller;
    void done;
    return () => { tracked = null; released += 1; };
  });
  assert.equal(result, 'written');
  assert.equal(tracked, null, 'the completed write is no longer tracked');
  assert.equal(released, 1, 'the tracked write releases once');
});

test('XR2-832: settings writes keep an activity hold through the awaited write', async () => {
  const activities = new ActivityRegistry();
  let tracked = false;
  const result = await withSettingsWrite(activities, () => { tracked = true; return () => { tracked = false; }; }, async () => {
    assert.equal(activities.busy(['settingsWrites']), true, 'the write remains visible while its work runs');
    return 'saved';
  });
  assert.equal(result, 'saved');
  assert.equal(tracked, false);
  assert.equal(activities.busy(['settingsWrites']), false);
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
