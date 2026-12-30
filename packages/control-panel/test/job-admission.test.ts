import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ActivityRegistry, type ActivityKind } from '../src/platform/jobs/activity.ts';
import { admitJob, admitLaunch, cancellableLaunch, CaptureRegistry, projectAdmissionRefusal, restartFileWriteRefusal, withRestartFileWrite, withSettingsWrite, type JobAdmissionPort, type ProjectAdmissionJob } from '../src/features/jobs/service.ts';
import { HttpError } from '../src/http.ts';
import { JobCancelled, JobRunner, type JobContext } from '../src/jobs.ts';

function admissionPort(activities = new ActivityRegistry()): JobAdmissionPort {
  const jobs = new JobRunner();
  return {
    activities,
    jobs,
    state: {
      refuseCaptureConflict: () => {},
      refuseRestartFileWrite: () => {},
      quitPending: () => false,
      runnerBusy: () => false,
      handsBusy: () => false,
      servicesPending: () => false,
      servicesRefusal: message => new HttpError(409, message),
      preparingRebuild: () => false,
      settingsWritesBusy: () => activities.busy(['settingsWrites']),
    },
    preparation: {
      prepareFor: async () => false,
      takePluginReload: () => null,
      withBundledProject: async (_id, _kind, work) => work(),
    },
  };
}

test('XR2-832: capture admission retains its owner and refuses a second owner', () => {
  const capture = new CaptureRegistry();
  const release = capture.acquire('Hand mesh', () => false);
  assert.throws(() => capture.acquire('Camera', () => false), error =>
    error instanceof HttpError && error.status === 409 && error.message === 'Hand mesh owns capture. Stop it first.');
  assert.equal(capture.owner?.label, 'Hand mesh');
  release(); release();
  assert.equal(capture.owner, null);
  assert.throws(() => capture.acquire('Camera', () => true), error =>
    error instanceof HttpError && error.status === 409 && error.message === 'Another app or panel operation owns acquisition. Stop it first.');
});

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

test('XR2-832: restart file refusal prioritizes an active restart over preparation', () => {
  assert.throws(() => restartFileWriteRefusal(true, true), error => error instanceof HttpError && error.status === 409 && error.message === 'The panel is restarting');
  assert.throws(() => restartFileWriteRefusal(false, true), error => error instanceof HttpError && error.status === 409 && error.message === 'Wait for the panel restart before changing runtime files');
  assert.doesNotThrow(() => restartFileWriteRefusal(false, false));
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

test('XR2-832: every busy kind refuses Update with its current message and observable precedence', () => {
  const cases: Array<[ActivityKind, string]> = [
    ['restartPending', 'The panel is restarting'],
    ['changingPlugins', 'Plugin services are changing; retry after the update'],
    ['preparingNativeRun', 'stop the running or starting host first: its exe must not overlap an update'],
    ['preparingPreview', 'stop the starting browser preview before updating'],
    ['maintainingCache', 'Wait for cache, plugin or settings work to finish before updating'],
    ['pluginConsumers', 'Wait for cache, plugin or settings work to finish before updating'],
    ['savingHands', 'Wait for cache, plugin or settings work to finish before updating'],
    ['settingsWrites', 'Wait for cache, plugin or settings work to finish before updating'],
  ];
  for (const [kind, message] of cases) {
    const activities = new ActivityRegistry(), release = activities.hold(kind);
    try {
      assert.throws(() => admitJob(admissionPort(activities), null, undefined, ['update', null, 'Update', async () => ({})]), error =>
        error instanceof HttpError && error.status === 409 && error.message === message, `${kind} refusal`);
    } finally { release(); }
  }
  const restart = new ActivityRegistry(), releaseRestart = restart.hold('restartPending'), releasePluginChange = restart.hold('changingPlugins');
  try {
    assert.throws(() => admitJob(admissionPort(restart), null, undefined, ['update', null, 'Update', async () => ({})]), error =>
      error instanceof HttpError && error.message === 'The panel is restarting');
  } finally { releaseRestart(); releasePluginChange(); }
});

test('XR2-832: launch admission preserves update, capture, plugin wait, blocker, and settings order', async () => {
  const calls: string[] = [];
  const port = {
    refuseDuringUpdate: () => { calls.push('update'); },
    refuseCaptureConflict: () => { calls.push('capture'); },
    waitForPluginChange: async () => { calls.push('plugins'); },
    refuseIfLaunchBlocked: () => { calls.push('blocker'); },
    captureRunSettings: () => { calls.push('settings'); return { inputs: ['none'] }; },
  };
  assert.deepEqual(await admitLaunch(undefined, port), { inputs: ['none'] });
  assert.deepEqual(calls, ['update', 'capture', 'plugins', 'blocker', 'settings']);
});

test('XR2-832: project admission preserves the first refusal message', () => {
  const activeJobs: ProjectAdmissionJob[] = [
    { kind: 'web-build', projectId: 'demo', title: 'Build demo', state: 'running' },
    { kind: 'update', projectId: null, title: 'Update', state: 'running' },
  ];
  let runnerProjectId: string | null = 'demo';
  const port = { active: () => activeJobs, runnerProjectId: () => runnerProjectId };
  assert.throws(() => projectAdmissionRefusal('demo', port), error =>
    error instanceof HttpError && error.status === 409 && error.message === 'wait for the update to finish before changing projects');

  activeJobs.splice(1);
  assert.throws(() => projectAdmissionRefusal('demo', port), error =>
    error instanceof HttpError && error.status === 409 && error.message === 'demo is running: stop it first');

  runnerProjectId = null;
  assert.throws(() => projectAdmissionRefusal('demo', port), error =>
    error instanceof HttpError && error.status === 409 && error.message === 'Build demo is running for this project');
  assert.doesNotThrow(() => projectAdmissionRefusal('missing', port));
});
