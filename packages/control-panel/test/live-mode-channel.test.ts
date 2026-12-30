import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { DEFAULT_POINTER_LOOK, watchHeadsetPointer } from '@app/runtime';
import { ManualHeadsetStartup } from '../src/headset-startup.ts';
import { componentSettingsFixture } from './component-settings.fixture.ts';

// A timeout must expire the old request before the current document reports its drawn appearance.
test('live Mode expires old work and reconciles the owning document', async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  const idle = panel.runner.state(), run = Date.now();
  panel.runner.s = { ...idle, projectId: 'launcher', phase: 'running', startedMs: run };
  panel.previewProjection = { route: '/preview/launcher/', token: 'token', session: 'session', projectId: 'launcher', headset: { inputs: { hands: true, controllers: true, controllerModels: 'realistic', handRay: false, pointer: DEFAULT_POINTER_LOOK } } };
  const origin = 'http://localhost:4321';
  const startup = new ManualHeadsetStartup(`${origin}/app?app-headset-entry=manual`, status => { panel.runner.s.headset = status; }, () => {});
  panel.headsetStartup = startup;
  const document = randomUUID(), stranger = randomUUID(), first = randomUUID(), second = randomUUID(), probe = randomUUID(), initial = randomUUID();
  const report = async (stage: string, owner = document) => fetch(new URL('/api/headset/frame', f.server.url), { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ token: startup.token, document: owner, stage }) });
  const receipt = () => panel.runner.state().headset?.frameDocument;
  const put = (mode: unknown, runId = run) => f.request('PUT', '/api/projects/launcher/runtime-settings', { run: runId, headset: { mode } });
  const scope = '/api/headset-pointer?project=launcher&route=/preview/launcher/&token=token&session=session';
  const settings = () => f.request('GET', '/api/projects/launcher/runtime-settings');
  try {
    assert.equal((await put({ mode: 'ar', requestId: first, document: randomUUID() })).status, 400);
    assert.equal((await put({ mode: 'vr', requestId: 'not-an-id', document: randomUUID() })).status, 400);
    assert.equal((await put({ mode: 'vr', requestId: first, document: randomUUID() }, run + 1)).status, 409);
    assert.equal((await report(`mode:vr:${first}`)).status, 404);
    assert.equal((await report('loaded')).status, 204);
    assert.equal((await report('session')).status, 204);
    assert.equal((await report(`mode:vr:${first}`)).status, 404);
    assert.equal((await report('frame')).status, 204);
    const owned = receipt();
    assert.equal((await f.request('PUT', '/api/projects/launcher/runtime-settings', { run, headset: { modeProbe: { requestId: initial, document: owned } } })).status, 200);
    assert.equal((await report(`mode:mr:${initial}`)).status, 204);
    assert.equal((await put({ mode: 'vr', requestId: first, document: randomUUID(), generation: initial })).status, 409);
    assert.equal((await put({ mode: 'vr', requestId: first, document: owned, generation: initial })).status, 200);
    assert.deepEqual((await f.request('GET', scope)).json.mode, { mode: 'vr', requestId: first });
    const href = `http://localhost:4321/app?app-panel=${encodeURIComponent(f.server.url)}&app-project=launcher&app-preview-token=token&app-preview-session=session&app-preview-route=${encodeURIComponent('/preview/launcher/')}`;
    const applied = await new Promise<unknown>(resolve => {
      const stop = watchHeadsetPointer({ href, apply: choice => { stop?.(); resolve(choice.mode); } });
      assert.ok(stop);
    });
    assert.deepEqual(applied, { mode: 'vr', requestId: first });
    assert.equal((await report(`mode:vr:${first}`, stranger)).status, 404);
    assert.equal((await report(`mode:mr:${first}`)).status, 204);
    assert.deepEqual((await settings()).json.headset.confirmedMode, { mode: 'mr', requestId: initial, document: owned });
    assert.equal((await report(`mode:vr:${first}`)).status, 204);
    assert.deepEqual((await settings()).json.headset.confirmedMode, { mode: 'vr', requestId: first, document: owned });
    assert.equal((await put({ mode: 'mr', requestId: second, document: owned, generation: initial })).status, 200);
    assert.equal((await put({ mode: 'vr', requestId: randomUUID(), document: owned, generation: initial })).status, 409);
    assert.equal((await f.request('PUT', '/api/projects/launcher/runtime-settings', { run, headset: { modeProbe: { requestId: probe, document: owned } } })).status, 409);
    assert.equal((await f.request('PUT', '/api/projects/launcher/runtime-settings', { run, headset: { modeProbe: { requestId: probe, document: owned, supersedes: second } } })).status, 200);
    assert.equal((await f.request('GET', scope)).json.mode, undefined);
    assert.equal((await put({ mode: 'mr', requestId: second, document: owned, generation: initial })).status, 409);
    assert.deepEqual((await f.request('GET', scope)).json.modeProbe, { requestId: probe });
    assert.equal((await report(`mode:mr:${second}`)).status, 204);
    assert.deepEqual((await settings()).json.headset.confirmedMode, { mode: 'vr', requestId: first, document: owned });
    assert.equal((await report(`mode:mr:${probe}`)).status, 204);
    assert.deepEqual((await settings()).json.headset.confirmedMode, { mode: 'mr', requestId: probe, document: owned });
    assert.equal((await f.get('launcher')).manifest.headset, undefined);
    assert.equal((await put({ mode: 'vr', requestId: first, document: owned, generation: probe })).status, 200);
    panel.runner.s = { ...panel.runner.s, phase: 'stopping' };
    assert.equal((await report(`mode:vr:${first}`)).status, 204);
    assert.deepEqual((await settings()).json.headset.confirmedMode, { mode: 'mr', requestId: probe, document: owned });
    assert.equal((await put({ mode: 'vr', requestId: first, document: owned, generation: probe })).status, 409);
    assert.equal((await f.request('GET', scope)).json.mode, undefined);
    panel.runner.s = { ...idle, projectId: null, phase: 'idle', startedMs: null };
    assert.equal((await settings()).json.headset, undefined);
    assert.equal((await put({ mode: 'vr', requestId: first, document: owned })).status, 409);
  } finally {
    startup.revoke(); panel.headsetStartup = null; panel.previewProjection = null; panel.runner.s = idle;
  }
});
