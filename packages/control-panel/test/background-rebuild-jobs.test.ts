// Background jobs in the job queue (XR2-693 part 2): "A person's action is never refused or delayed by background work."
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JobIssue, JobRefused, JobRunner, type JobContext } from '../src/jobs.ts';

/** A body that runs until its job is cancelled. */
const untilCancelled = (ctx: JobContext) => new Promise<never>((_, reject) => ctx.signal!.addEventListener('abort', () => reject(new Error('stopped')), { once: true }));
const background = { background: true };
/** A job that never ends because the guarded behavior is broken fails the test instead of hanging the run. */
const soon = <T>(work: Promise<T>): Promise<T> => Promise.race([work, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('the job did not end in time')), 3000).unref())]);

test('a background job carries the mark in the job list', async () => {
  const runner = new JobRunner();
  const job = runner.start('web-build', 'apps/demo', 'Background: build Demo', async () => 'built', null, null, null, background);
  await soon(runner.wait(job));
  assert.equal(runner.list()[0]!.background, true);
  assert.equal(runner.start('web-build', null, 'rebuild: Demo', async () => 'built').background, undefined);
});

test('only background input churn is superseded; manual Rebuild, Build and Publish still fail with the diagnostic', async () => {
  const runner = new JobRunner(), message = 'Embedded inputs changed during operation; retry';
  const changed = async () => { throw new JobIssue(message, 'inputs-changed'); };
  const job = await soon(runner.wait(runner.start('host-rebuild', null, 'Background: application components', changed, null, null, null, background)));
  assert.deepEqual([job.state, job.superseded, job.failureCode], ['cancelled', true, undefined]);
  assert.ok(job.lines.includes(`SUPERSEDED: ${message}`));
  for (const kind of ['host-rebuild', 'web-build', 'publication'] as const) {
    const explicit = await soon(runner.wait(runner.start(kind, 'apps/demo', kind, changed)));
    assert.deepEqual([explicit.state, explicit.superseded, explicit.failureCode, explicit.error], ['failed', undefined, 'inputs-changed', message]);
  }
  const real = await soon(runner.wait(runner.start('host-rebuild', null, 'Background: application components', async () => { throw new Error(message); }, null, null, null, background)));
  assert.equal(real.state, 'failed', 'only the typed integrity refusal is superseded, never matching text');
});

test('a person\'s job stops a running background job and starts when it has ended, even one that refuses to queue', async () => {
  for (const [kind, title] of [['update', 'update'], ['run', 'prepare and run: Demo'], ['package', 'build package: Demo']] as const) {
    const runner = new JobRunner();
    const bg = runner.start('host-rebuild', null, 'Background: native', untilCancelled, null, null, null, background);
    assert.equal(bg.state, 'running');
    const person = runner.start(kind, 'apps/demo', title, async () => 'ran');
    assert.equal(person.state, 'queued', `${kind} waits for the cancelled background job to end`);
    const ended = await soon(runner.wait(person));
    assert.equal(bg.state, 'cancelled');
    assert.equal(ended.state, 'done', `${kind} runs once the background job has stopped`);
  }
});

test('a person\'s job that needs the output of a cancelled background job is not failed by it', async () => {
  const runner = new JobRunner();
  runner.start('web-build', 'apps/demo', 'Background: build Demo', untilCancelled, null, null, null, background);
  const run = runner.start('run', 'apps/demo', 'prepare and run: Demo', async () => 'ran');
  assert.equal((await soon(runner.wait(run))).state, 'done');
});

test('a queued background job is dropped at once for a person\'s job', async () => {
  const runner = new JobRunner();
  const first = runner.start('host-rebuild', null, 'Background: services', untilCancelled, null, null, null, background);
  const second = runner.start('host-rebuild', null, 'Background: native', untilCancelled, null, null, null, background);
  assert.equal(second.state, 'queued');
  const person = runner.start('web-build', 'apps/demo', 'rebuild: Demo', async () => 'built');
  assert.equal(second.state, 'cancelled');
  await soon(runner.wait(person));
  assert.equal(first.state, 'cancelled');
});

test('background work never starts beside a job a person started', async () => {
  const runner = new JobRunner();
  runner.start('web-build', 'apps/demo', 'rebuild: Demo', untilCancelled);
  assert.throws(() => runner.start('host-rebuild', null, 'Background: native', async () => 'x', null, null, null, background), JobRefused);
});

test('cancelBackground resolves when the background jobs have ended, or at its limit', async () => {
  const runner = new JobRunner();
  const bg = runner.start('host-rebuild', null, 'Background: native', untilCancelled, null, null, null, background);
  await runner.cancelBackground(5000);
  assert.equal(bg.state, 'cancelled');
  const stuck = runner.start('host-rebuild', null, 'Background: stuck', () => new Promise(() => {}), null, null, null, background);
  const started = Date.now();
  await runner.cancelBackground(50);
  assert.ok(Date.now() - started < 1000 && stuck.state === 'running', 'a job that ignores Cancel does not hold the person\'s action');
});
