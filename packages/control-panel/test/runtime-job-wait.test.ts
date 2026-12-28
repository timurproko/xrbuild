// Follow-up to the headset runtime Install: the button stayed grey when the install job ended unseen by the page.
import assert from 'node:assert/strict';
import test from 'node:test';
import { awaitRuntimeJob } from '../ui/features/apps/runtime-job-wait.js';

const job = { id: 501, instance: 'panel-a-install', kind: 'tool-setup', title: 'Install XR Build Dev', state: 'running' };
const notFound = Object.assign(new Error('Job is no longer available'), { status: 404 });
const noSleep = async () => {};
const wait = (jobs: Map<number, any>, fetchJob: (id: number) => Promise<any>) => awaitRuntimeJob(job, { jobs, fetchJob, sleep: noSleep });

for (const state of ['done', 'failed', 'cancelled']) {
  test(`the wait ends with the job's own ${state} state`, async () => {
    const jobs = new Map([[501, job]]);
    const ended = wait(jobs, async () => assert.fail('a job the page still holds is not asked for again'));
    jobs.set(501, { ...job, state });
    assert.equal((await ended).outcome, state);
  });
}

test('a job cleared from the page before it was seen to end is read from the panel', async () => {
  // Jobs > Clear finished emptied the page's list; the panel still holds the failed job.
  const asked: number[] = [];
  const ended = await wait(new Map(), async id => { asked.push(id); return { ...job, state: 'failed', error: 'The Quest disconnected.' }; });
  assert.equal(ended.outcome, 'failed');
  assert.equal(ended.latest.error, 'The Quest disconnected.');
  assert.deepEqual(asked, [501]);
});

test('a job the panel no longer has ends the wait as gone, so the button can be used again', async () => {
  assert.equal((await wait(new Map(), async () => { throw notFound; })).outcome, 'gone');
});

test('another job holding the number after a panel restart ends the wait as restarted, from the page or from the panel', async () => {
  const other = { ...job, instance: 'panel-b-rebuild', kind: 'host-rebuild', title: 'Rebuild', state: 'done' };
  assert.equal((await wait(new Map([[501, other]]), async () => assert.fail('the page already shows the other job'))).outcome, 'restarted');
  assert.equal((await wait(new Map(), async () => other)).outcome, 'restarted');
});

test('an unreachable panel is asked again; only its own answer ends the wait', async () => {
  let asks = 0;
  const ended = await wait(new Map(), async () => {
    if (++asks < 3) throw new TypeError('Failed to fetch');
    return { ...job, state: 'done' };
  });
  assert.equal(ended.outcome, 'done');
  assert.equal(asks, 3);
});

test('a second install after a cleared failure waits for its own job', async () => {
  const first = await wait(new Map(), async () => { throw notFound; });
  assert.equal(first.outcome, 'gone');
  const retry = { ...job, id: 502, instance: 'panel-a-retry' };
  const jobs = new Map([[502, retry]]);
  const second = awaitRuntimeJob(retry, { jobs, fetchJob: async () => assert.fail('the retry is on the page'), sleep: noSleep });
  jobs.set(502, { ...retry, state: 'done' });
  assert.equal((await second).outcome, 'done');
});
