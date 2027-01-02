// Intent (XR2-968): a capture taken from the Debug Tests header is named in that run's report, and a capture noted with
// no run active is refused. Source: the captain's request "I want recorder is avaliable in debug test so i can take
// screenshots or video or hands during tests".
import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import fs from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import type { CheckRun, TestState } from '../ui/shared/models/debug-tests.ts';
import { resolveReport } from '@xr-build/pc-checks/reports';

test('Debug Tests names a header capture in the run report and refuses one with no run', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'test-capture' }), diagnosticsDir = path.join(workspace, 'diagnostics');
  const app = createServer({ repo: REPO, workspace, diagnosticsDir, port: await freePort(), debugTestPrerequisites: null });
  await new Promise<void>(resolve => app.server.listen(app.port, '127.0.0.1', resolve));
  t.after(() => app.close());
  const post = (route: string, body: object) => fetch(`${app.url}api/debug/tests/${route}`, { method: 'POST', headers: { origin: new URL(app.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const state = async () => (await (await fetch(app.url + 'api/debug/tests')).json()) as TestState;
  const until = async (condition: (s: TestState) => boolean) => {
    for (const deadline = Date.now() + 30000; ;) { const current = await state(); if (condition(current)) return current; if (Date.now() > deadline) assert.fail('Test did not reach the expected state'); await pause(30); }
  };
  assert.equal((await post('capture', { kind: 'photo' })).status, 409, 'no run is active to note a capture in');
  const started = await post('start', { check: 'headset-package', part: 'offline', platform: 'headset', app: 'bundled:ui-kit' });
  assert.equal(started.status, 202);
  const { id } = await started.json() as CheckRun;
  await until(s => s.active?.prompt?.recovery === true);
  assert.equal((await post('capture', { kind: 'audio' })).status, 409, 'only Photo, Video and Hands are noted');
  assert.equal((await post('capture', { kind: 'photo' })).status, 200);
  assert.equal((await post('capture', { kind: 'video' })).status, 200);
  assert.equal((await post('capture', { kind: 'hands' })).status, 200);
  assert.equal((await post('stop', { run: id })).status, 200);
  const done = (await until(s => s.history.some(r => r.id === id))).history.find(r => r.id === id)!;
  const read = (key: string) => fs.readFile(path.join(diagnosticsDir, key));
  const report = JSON.parse((await resolveReport(read, done.files.find(f => f.reference)!.reference)).toString());
  assert.deepEqual(report.observations.filter((o: { question?: string }) => o.question === 'Capture taken').map((o: { answer: string }) => o.answer), ['Photo', 'Video', 'Hands']);
  assert.equal((await post('capture', { kind: 'photo' })).status, 409, 'the run has ended');
});
