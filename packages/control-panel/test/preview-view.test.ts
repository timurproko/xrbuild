import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { test } from 'node:test';
import { HostRunner } from '../src/host-runner.ts';
import { runOperationFixture } from './run-operation.fixture.ts';

test('browser camera changes publish run state across the launcher navigation session', async () => {
  const runner = new HostRunner(async () => [], async () => {});
  assert.throws(() => runner.setPreviewView(true), /no browser preview/);
  const browser = Object.assign(new EventEmitter(), { pid: 12345, exitCode: null });
  await runner.startPreview({ projectId: 'launcher', projectDir: '.', flat: false }, 'built', async () => browser as unknown as ChildProcess);
  const states: boolean[] = [];
  runner.on('state', (state) => states.push(state.flat));
  // Launcher goes 2D; the destination goes 3D; closing it must not restore the launcher's old 2D state.
  runner.setPreviewView(true);
  assert.equal(runner.state().flat, true);
  runner.setPreviewView(false);
  assert.equal(runner.state().flat, false);
  assert.equal(runner.state().projectId, 'launcher', 'navigation retains the managed preview session');
  runner.setPreviewView(false);
  assert.deepEqual(states, [true, false], 'listeners receive changes without duplicate events');
  browser.emit('close', 0);
  assert.equal(runner.state().phase, 'idle');
  assert.throws(() => runner.setPreviewView(true), /no browser preview/);
  assert.equal(runner.state().flat, false);
});

test('switching the view in an admitted page is that run\'s own; the saved Perspective is what the next one opens with', async t => {
  const f = await runOperationFixture(t); await f.client.choose('page', { general: { perspective: false } });
  f.panel.runner.startPreview = async (request: any, _mode: string, launch: (url: string | null) => Promise<void>) => { await launch(null); f.panel.runner.s = { ...f.panel.runner.s, phase: 'running', mode: 'built', projectId: request.projectId, flat: request.flat, startedMs: Date.now() }; };
  const views: boolean[] = []; f.panel.runner.setPreviewView = (flat: boolean) => { if (!f.panel.runner.busy) throw new Error('There is no browser preview to change.'); views.push(flat); };
  const open = async (token: string) => { const reply = await f.client.act('page', 'preview', { mode: 'built', token }); assert.equal(reply.status, 200, JSON.stringify(reply.json)); return new URLSearchParams([...new URL(f.opened.at(-1).url).searchParams, ...new URLSearchParams(new URL(f.opened.at(-1).url).hash.slice(1))]).get('app-camera'); };
  const route = '/preview/page/', view = (token: string, projection: string) => f.client.request('POST', '/api/preview/projection', { route, token, projection }), current = (token: string) => f.client.request('GET', `/api/preview/projection?route=${encodeURIComponent(route)}&token=${token}`);
  assert.equal(await open('first-preview-token'), 'orthographic'); assert.equal((await current('first-preview-token')).json.projection, 'orthographic');
  assert.equal((await view('another-preview-token', 'perspective')).status, 409); assert.equal((await view('first-preview-token', 'perspective')).status, 200); assert.deepEqual(views, [false]); assert.equal((await current('first-preview-token')).json.projection, 'perspective');
  assert.equal((await f.client.view('page')).values.general.perspective, false, 'the switch saves nothing');
  f.idle(); assert.equal((await view('first-preview-token', 'perspective')).status, 409); assert.equal(await open('second-preview-token'), 'orthographic'); assert.equal((await view('first-preview-token', 'perspective')).status, 409, 'the earlier page cannot switch the later one');
});
