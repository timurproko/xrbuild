import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs/promises';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { DebugSession, DEBUG_SESSION_ID } from '../src/debug-session.ts';
import { HostRunner, type RunRequest } from '../src/host-runner.ts';
import { JobRunner } from '../src/jobs.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';

function fixture(prepareHost = async () => ({ exe: process.execPath })) {
  const runner = new HostRunner(), jobs = new JobRunner(), requests: RunRequest[] = [], events: unknown[] = [];
  let held = 0, stops = 0;
  runner.start = async request => {
    requests.push(request);
    (runner as any).s = { ...runner.state(), projectId: request.projectId, phase: 'running' };
    runner.emit('state', runner.state());
  };
  runner.stop = async () => { stops++; (runner as any).s = { ...runner.state(), phase: 'idle' }; runner.emit('state', runner.state()); };
  const session = new DebugSession(REPO, path.join(REPO, '.artifacts/debug-session-unit'), 'http://127.0.0.1:5182/', {
    runner, jobs, prepareHost, platform: 'win32', publish: event => events.push(event), acquire: () => {
      assert.equal(held, 0); held++; let released = false;
      return () => { assert.equal(released, false); released = true; held--; };
    },
  });
  return { runner, jobs, requests, events, session, held: () => held, stops: () => stops };
}

test('Debug runs only its static hidden input-free app and releases startup ownership', async () => {
  const f = fixture();
  assert.equal(f.requests.length, 0, 'status and construction never launch');
  const job = f.session.start();
  assert.equal(f.session.status().state.phase, 'starting');
  assert.throws(() => f.session.start(), /Stop the existing/);
  assert.equal((await f.jobs.wait(job)).state, 'done');
  assert.equal(f.held(), 0);
  assert.equal(f.requests.length, 1);
  const request = f.requests[0];
  assert.equal(request.projectId, DEBUG_SESSION_ID);
  assert.equal(request.mode, 'built');
  assert.equal(request.entryDir, path.join(REPO, 'packages/control-panel/ui/debug-background'));
  assert.equal(request.builtUrl, 'http://127.0.0.1:5182/debug-background/index.html');
  for (const arg of ['--background=on', '--input=none', '--display=desktop', '--platform=none']) assert.ok(request.hostArgs.includes(arg));
  assert.equal(request.devScript, undefined); assert.equal(request.acquisitionHelper, undefined);
  assert.equal(f.session.status().owned, true);
  await f.session.stop();
  assert.equal(f.stops(), 1); assert.equal(f.session.status().state.phase, 'idle');
  await f.session.close();
});

test('Debug neither replaces nor stops an ordinary app, including during page shutdown', async () => {
  const f = fixture();
  (f.runner as any).s = { ...f.runner.state(), projectId: 'ordinary-app', phase: 'running' };
  assert.equal(f.session.status().blocked, true);
  assert.throws(() => f.session.start(), /Stop the existing/);
  await assert.rejects(f.session.stop(), /cannot stop an ordinary app/);
  await f.session.close();
  assert.equal(f.stops(), 0); assert.equal(f.requests.length, 0);
  assert.equal(f.runner.state().projectId, 'ordinary-app');
});

test('cancelled preparation cannot launch a late background host and drains ownership', async () => {
  let finish!: (host: { exe: string }) => void;
  const f = fixture(() => new Promise(resolve => { finish = resolve; }));
  const job = f.session.start();
  const stopped = f.session.stop();
  finish({ exe: process.execPath });
  await stopped;
  assert.equal((await f.jobs.wait(job)).state, 'failed');
  assert.equal(f.requests.length, 0); assert.equal(f.held(), 0);
  assert.equal(f.session.status().state.phase, 'idle');
  await f.session.close();
});

test('Debug session HTTP is passive, rejects app options and preserves ordinary apps', async () => {
  const artifacts = path.join(REPO, '.artifacts'); await fs.mkdir(artifacts, { recursive: true });
  const workspace = await fs.mkdtemp(path.join(artifacts, 'debug-session-http-'));
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  try {
    const request = (route: string, body: object, origin = new URL(server.url).origin) => fetch(new URL(route, server.url), {
      method: 'POST', headers: { Origin: origin, 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    assert.equal((await fetch(server.url + 'api/debug/session').then(r => r.json())).owned, false);
    for (const route of ['debug-background/index.html', 'debug-background/scene.js', 'sdk/host.js', 'sdk/channel.js', 'sdk/debug-frame.js', 'sdk/debug-renderer.js', 'sdk/hand-profile-control.js'])
      assert.equal((await fetch(server.url + route)).status, 200, route);
    assert.equal((await request('/api/debug/session/start', { projectId: 'ordinary-app' })).status, 400);
    assert.equal((await request('/api/debug/session/start', {}, 'https://other.test')).status, 403);
    assert.equal(server.panel.jobs.list().length, 0);
    assert.deepEqual(await fs.readdir(workspace), [], 'reading diagnostic assets creates no user projects, configuration or builds');
    (server.panel.runner as any).s = { ...server.panel.runner.state(), projectId: 'ordinary-app', phase: 'running' };
    assert.equal((await fetch(server.url + 'api/debug/session').then(r => r.json())).blocked, true);
    assert.equal((await request('/api/debug/session/stop', {})).status, 409);
    assert.equal(server.panel.runner.projectId, 'ordinary-app');
  } finally {
    (server.panel.runner as any).s = { ...server.panel.runner.state(), phase: 'idle' };
    await server.close(); await fs.rm(workspace, { recursive: true, force: true });
  }
});

test('failed queued admission releases Debug ownership even when preparation never runs', async () => {
  const f = fixture();
  f.jobs.beforeStart = () => Promise.reject(new Error('Admission failed'));
  const job = await f.jobs.wait(f.session.start());
  assert.equal(job.state, 'failed');
  assert.equal(f.held(), 0); assert.equal(f.requests.length, 0);
  assert.equal(f.session.status().state.phase, 'idle');
  await f.session.close();
});

test('failed host preparation reports failure without a launch or held reservation', async () => {
  const f = fixture(async () => { throw new Error('Native preparation failed'); });
  const job = await f.jobs.wait(f.session.start());
  assert.equal(job.state, 'failed'); assert.match(job.error!, /Native preparation failed/);
  assert.equal(f.requests.length, 0); assert.equal(f.held(), 0);
  await f.session.close();
});
