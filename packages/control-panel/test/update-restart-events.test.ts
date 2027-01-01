import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { onTeardown } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { fixture } from './helpers/update-fixture.ts';

// Captain report: after an Update the old panel listed the new Voice Assistant manifest as an error until the restart.
// This process validates manifests with the code it loaded, so it must not announce a change once an Update moved the files.
async function finishUpdate(t: TestContext, result: { restartRequired: boolean }) {
  const f = await fixture(t), port = await freePort();
  const server = createServer({ askOrigin: true, repo: f.core.checkout, workspace: f.workspace.checkout, port, developerMode: false });
  onTeardown(t, () => server.close());
  server.panel.onRestart = () => {};
  const announced: unknown[] = [];
  server.panel.events.subscribe('projects-changed', payload => announced.push(payload));
  const job = (server.panel as unknown as { startJob(kind: string, id: null, title: string, work: () => Promise<unknown>): { id: number } })
    .startJob('update', null, 'Update', async () => ({ ...result, repositories: [], steps: [], state: 'done', summary: '' }));
  const jobs = (server.panel as unknown as { jobs: { on(name: 'end', fn: (j: { id: number }) => void): void } }).jobs;
  await new Promise<void>(resolve => jobs.on('end', j => { if (j.id === job.id) resolve(); }));
  return announced;
}

test('an Update that needs a restart announces no project change before the restart', async t => {
  assert.deepEqual(await finishUpdate(t, { restartRequired: true }), []);
});

test('an Update that needs no restart still announces the project change', async t => {
  assert.equal((await finishUpdate(t, { restartRequired: false })).length, 1);
});
