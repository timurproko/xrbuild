import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { DEFAULT_POINTER_LOOK } from '@app/runtime';

// Intent: a Color picked while a Headset VR Run plays reaches the page once, is refused for MR and for a stale or foreign page, and nothing is saved.
test('the live Environment: admitted for the running VR page, refused for MR, stale order and another page, confirmed by a drawn frame, never saved', async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  const idle = panel.runner.state(), document = '11111111-1111-4111-8111-111111111111', id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  panel.runner.s = { ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now(), headset: { frameReady: true, frameDocument: document } };
  panel.previewProjection = { route: '/preview/launcher/', token: 'token', session: 'session', projectId: 'launcher', headset: { inputs: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic', pointer: { ...DEFAULT_POINTER_LOOK } } } };
  const scope = '/api/headset-pointer?project=launcher&route=/preview/launcher/&token=token&session=session';
  const put = (headset: object) => f.request('PUT', '/api/projects/launcher/runtime-settings', { run: panel.runner.state().startedMs, headset });
  const ask = (n: number, color: string, extra: object = {}) => ({ environment: { requestId: id(n), document, sent: n, color, ...extra } });
  try {
    const first = await put(ask(1, '#336699')); assert.equal(first.status, 200, JSON.stringify(first.json));
    assert.deepEqual((await f.request('GET', scope)).json.environment, { requestId: id(1), color: '#336699' });
    assert.equal((await put(ask(0, '#112233'))).status, 409, 'an older choice than the one held');
    assert.equal((await put(ask(2, '#112233', { document: '22222222-2222-4222-8222-222222222222' }))).status, 409, 'another page');
    for (const bad of [ask(3, 'blue'), ask(3, '#112233', { view: 'hdr' })]) assert.equal((await put(bad)).status, 400);
    const mr = await put({ ...ask(4, '#445566'), mode: { requestId: id(5), document, mode: 'mr', generation: id(6) } }); assert.equal(mr.status, 409); assert.match(mr.json.error, /Mode must be reconciled|hidden while Output is MR/);
    assert.equal((await f.get('launcher')).manifest.headset, undefined, 'nothing is saved');
  } finally { panel.previewProjection = null; panel.runner.s = idle; }
});
