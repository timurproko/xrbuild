import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { rebuildPresentation } from '../ui/features/console/rebuild-dialog.js';
import { queuedJobText } from '../ui/shared/models/job-lines.ts';
import { runSettingsClient } from './run-settings.client.ts';

// The person's case: the app's Rebuild (a web build) is running and they press Run again. The Run waits in the queue
// (202, queued, naming the job it waits for) instead of a 409 'a web-build job is already running' and its error modal.
test('Run while the app\'s rebuild runs: queued, not refused; pressing Run again attaches; Cancel removes it', async t => {
  const f = await componentSettingsFixture(t, { launcher: { inputs: ['mouse', 'keyboard'] } }), panel = f.server.panel as any;
  let release!: () => void;
  const gate = new Promise<void>(resolve => (release = resolve));
  const rebuild = panel.jobs.start('web-build', 'launcher', 'rebuild: launcher', () => gate);
  try {
    const first = await runSettingsClient(f.server.url).act('launcher', 'run', { mode: 'built' });
    assert.equal(first.status, 202, `queued, not refused (${JSON.stringify(first.json)})`);
    assert.equal(first.json.state, 'queued');
    assert.equal(first.json.waitingFor, 'rebuild: launcher');
    const again = await runSettingsClient(f.server.url).act('launcher', 'run', { mode: 'built' });
    assert.equal(again.status, 202);
    assert.equal(again.json.id, first.json.id, 'the same Run attaches to the queued job');
    const listed = (await f.request('GET', '/api/jobs')).json.jobs;
    assert.equal(listed.filter((job: any) => job.kind === 'run' && job.state === 'queued').length, 1, 'one queued Run in Jobs');
    const cancelled = await f.request('POST', `/api/jobs/${first.json.id}/cancel`);
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.json.state, 'cancelled', 'a queued job is cancelled at once');
    assert.equal(rebuild.state, 'running', 'the job it waited for is untouched');
  } finally { release(); await panel.jobs.wait(rebuild); }
});

test('the job dialogs show a queued job as Queued, naming what it waits for, with Cancel', () => {
  const job = { id: 4, kind: 'run', state: 'queued', waitingFor: 'rebuild: Launcher', lines: ['Queued: waiting for rebuild: Launcher.'], cancellable: true };
  assert.equal(queuedJobText(job), 'Queued: waiting for “rebuild: Launcher” to finish. It starts by itself.');
  const view = rebuildPresentation(job);
  assert.equal(view.title, 'Queued');
  assert.equal(view.message, queuedJobText(job));
  assert.equal(view.running, true, 'it offers Cancel, like a running job');
  assert.equal(queuedJobText({ ...job, state: 'running' }), null);
});
