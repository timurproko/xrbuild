import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ActivityRegistry, admitJob, admitLaunch, cancellableLaunch, CaptureRegistry, projectAdmissionRefusal, restartFileWriteRefusal, withRestartFileWrite, withSettingsWrite, type ActivityKind, type JobAdmissionPort, type ProjectAdmissionJob } from '../src/platform/jobs/admission.ts';
import { HttpError } from '../src/http.ts';
import { JobCancelled, JobRunner, type JobContext } from '../src/jobs.ts';

test('XR2-832: capture admission retains its owner and checks Hands before other work', () => {
  const capture = new CaptureRegistry(), calls: string[] = [];
  const release = capture.acquire('Hand mesh', () => { calls.push('hands'); return false; }, () => { calls.push('other'); return false; });
  assert.throws(() => capture.acquire('Camera', () => { calls.push('hands'); return false; }, () => { calls.push('other'); return false; }), error =>
    error instanceof HttpError && error.status === 409 && error.message === 'Hand mesh owns capture. Stop it first.');
  assert.deepEqual(calls, ['hands', 'other', 'hands'], 'a current owner refuses before later conflict checks');
  release(); release();
  assert.equal(capture.owner, null);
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
  assert.equal(restartFileWriteRefusal(true, true), 'The panel is restarting');
  assert.equal(restartFileWriteRefusal(false, true), 'Wait for the panel restart before changing runtime files');
  assert.equal(restartFileWriteRefusal(false, false), null);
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

test('XR2-832: every busy kind refuses Update with its current ordered message', () => {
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
    const jobs = new JobRunner();
    const port: JobAdmissionPort = {
      refuseCaptureConflict: () => {},
      restartPending: () => activities.busy(['restartPending']),
      refuseRestartFileWrite: () => {},
      isRuntimeFileJob: requestKind => requestKind === 'update',
      quitPending: () => false,
      runnerBusy: () => false,
      preparingNativeRun: () => activities.busy(['preparingNativeRun']),
      preparingPreview: () => activities.busy(['preparingPreview']),
      handsBusy: () => false,
      prepareFor: async () => false,
      takePluginReload: () => null,
      servicesPending: () => false,
      servicesRefusal: text => new HttpError(409, text),
      preparingRebuild: () => false,
      changingPlugins: () => activities.busy(['changingPlugins']),
      maintainingCache: () => activities.busy(['maintainingCache']),
      pluginConsumers: () => activities.count('pluginConsumers'),
      savingHands: () => activities.busy(['savingHands']),
      settingsWritesBusy: () => activities.busy(['settingsWrites']),
      jobs,
      log: () => {},
      withBundledProject: async (_id, _requestKind, work) => work(),
    };
    try {
      assert.throws(() => admitJob(port, null, undefined, ['update', null, 'Update', async () => ({})]), error =>
        error instanceof HttpError && error.status === 409 && error.message === message, `${kind} refusal`);
    } finally { release(); }
  }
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
