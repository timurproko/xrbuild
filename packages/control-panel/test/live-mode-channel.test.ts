import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { DEFAULT_POINTER_LOOK, watchHeadsetPointer } from '@app/runtime';
import { ManualHeadsetStartup } from '../src/headset-startup.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

// The approved live Mode plan requires run-scoped requests and confirmation by the owning headset document after a frame.
test('live Mode reaches the headset and only its current document confirms the current request', async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  const idle = panel.runner.state(), run = Date.now();
  panel.runner.s = { ...idle, projectId: 'launcher', phase: 'running', startedMs: run };
  panel.previewProjection = { route: '/preview/launcher/', token: 'token', session: 'session', projectId: 'launcher', headset: { inputs: { hands: true, controllers: true, controllerModels: 'realistic', handRay: false, pointer: DEFAULT_POINTER_LOOK } } };
  const origin = 'http://localhost:4321';
  const startup = new ManualHeadsetStartup(`${origin}/app?app-headset-entry=manual`, () => {}, () => {});
  panel.headsetStartup = startup;
  const document = randomUUID(), stranger = randomUUID(), first = randomUUID(), second = randomUUID();
  const report = async (stage: string, owner = document) => fetch(new URL('/api/headset/frame', f.server.url), { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ token: startup.token, document: owner, stage }) });
  const put = (mode: unknown, runId = run) => f.request('PUT', '/api/projects/launcher/runtime-settings', { run: runId, headset: { mode } });
  const scope = '/api/headset-pointer?project=launcher&route=/preview/launcher/&token=token&session=session';
  const settings = () => f.request('GET', '/api/projects/launcher/runtime-settings');
  try {
    assert.equal((await put({ mode: 'ar', requestId: first })).status, 400);
    assert.equal((await put({ mode: 'vr', requestId: 'not-an-id' })).status, 400);
    assert.equal((await put({ mode: 'vr', requestId: first }, run + 1)).status, 409);
    assert.equal((await put({ mode: 'vr', requestId: first })).status, 200);
    assert.deepEqual((await f.request('GET', scope)).json.mode, { mode: 'vr', requestId: first });
    const href = `http://localhost:4321/app?app-panel=${encodeURIComponent(f.server.url)}&app-project=launcher&app-preview-token=token&app-preview-session=session&app-preview-route=${encodeURIComponent('/preview/launcher/')}`;
    const applied = await new Promise<unknown>(resolve => {
      const stop = watchHeadsetPointer({ href, apply: choice => { stop?.(); resolve(choice.mode); } });
      assert.ok(stop);
    });
    assert.deepEqual(applied, { mode: 'vr', requestId: first });
    assert.equal((await report(`mode:vr:${first}`)).status, 404);
    assert.equal((await report('loaded')).status, 204);
    assert.equal((await report('session')).status, 204);
    assert.equal((await report(`mode:vr:${first}`)).status, 404);
    assert.equal((await report('frame')).status, 204);
    assert.equal((await report(`mode:vr:${first}`, stranger)).status, 404);
    assert.equal((await report(`mode:mr:${first}`)).status, 204);
    assert.equal((await settings()).json.headset.confirmedMode, undefined);
    assert.equal((await report(`mode:vr:${first}`)).status, 204);
    assert.deepEqual((await settings()).json.headset.confirmedMode, { mode: 'vr', requestId: first });
    assert.equal((await put({ mode: 'mr', requestId: second })).status, 200);
    assert.equal((await report(`mode:vr:${first}`)).status, 204);
    assert.deepEqual((await settings()).json.headset.confirmedMode, { mode: 'vr', requestId: first });
    assert.equal((await report(`mode:mr:${second}`)).status, 204);
    assert.deepEqual((await settings()).json.headset.confirmedMode, { mode: 'mr', requestId: second });
    assert.equal((await f.get('launcher')).manifest.headset, undefined);
    panel.runner.s = { ...idle, projectId: null, phase: 'idle', startedMs: null };
    assert.equal((await settings()).json.headset, undefined);
    assert.equal((await put({ mode: 'vr', requestId: first })).status, 409);
  } finally {
    startup.revoke(); panel.headsetStartup = null; panel.previewProjection = null; panel.runner.s = idle;
  }
});
