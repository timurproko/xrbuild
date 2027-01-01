import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { DEFAULT_POINTER_LOOK } from '@app/runtime';

// Intent: Input (Hands, Controllers), the Controller switch, Ray pointer's and Dot's Modes and the pointer look change while a Headset Run plays: the panel keeps them for that run
// only (never saved) and the page reads them from GET /api/headset-pointer, in the same run scope as its cursor.
test('the live headset pointer route: run-scoped, a change during the run reaches the page, nothing is saved, Stop discards it', async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  const idle = panel.runner.state();
  panel.runner.s = { ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() };
  const admitted = { hands: true, controllers: true, handRay: false, controllerModels: 'realistic', pointer: { ...DEFAULT_POINTER_LOOK } };
  panel.previewProjection = { route: '/preview/launcher/', token: 'token', session: 'session', projectId: 'launcher', headset: { inputs: admitted } };
  const scope = '/api/headset-pointer?project=launcher&route=/preview/launcher/&token=token&session=session';
  const put = (body: object) => f.request('PUT', '/api/projects/launcher/runtime-settings', { run: panel.runner.state().startedMs, ...body });
  try {
    assert.equal((await f.request('GET', '/api/headset-pointer?project=launcher')).status, 404, 'a bare project id gets nothing');
    assert.deepEqual((await f.request('GET', scope)).json, { hands: true, controllers: true, controllerModels: 'realistic', controllerRay: true, handRay: false, pointer: DEFAULT_POINTER_LOOK, environmentSession: 0 }, 'unset: what the run was admitted with');
    assert.equal((await put({ headset: { controllerModels: 'off', pointer: { dotStyle: 'ring', dotScale: 2.5 } } })).status, 200);
    assert.equal((await put({ headset: { handRay: true, pointer: { rayColor: '#ff8800' } } })).status, 200, 'a later change keeps the earlier ones');
    assert.equal((await put({ headset: { hands: false } })).status, 200, 'Input is one of the live values');
    assert.equal((await put({ headset: { controllers: false } })).status, 200);
    assert.equal((await put({ headset: { controllerRay: false, pointer: { handDot: true, controllerDot: false } } })).status, 200, 'the controller ray and each dot are live values');
    assert.deepEqual((await f.request('GET', scope)).json, {
      hands: false, controllers: false, controllerModels: 'off', controllerRay: false, handRay: true,
      pointer: { ...DEFAULT_POINTER_LOOK, dotStyle: 'ring', dotScale: 2.5, rayColor: '#ff8800', handDot: true, controllerDot: false }, environmentSession: 0,
    });
    for (const headset of [{ controllerModels: 'cdn' }, { hands: 'yes' }, { controllers: 1 }, { handRay: 'yes' }, { controllerRay: 'no' }, { pointer: { dotScale: 9 } }, { pointer: { rayColor: 'red' } }, { pointer: { dotStyle: 'star' } }, { pointer: { handDot: 1 } }, { bogus: 1 }])
      assert.equal((await put({ headset })).status, 400, JSON.stringify(headset));
    assert.equal((await f.get('launcher')).manifest.headset, undefined, 'and nothing is saved');
    panel.runner.s = { ...panel.runner.state(), startedMs: panel.runner.state().startedMs! + 1 };
    assert.deepEqual((await f.request('GET', scope)).json.pointer, DEFAULT_POINTER_LOOK, 'a new run starts from its admitted values again');
  } finally { panel.previewProjection = null; panel.runner.s = idle; }
  assert.equal((await f.request('GET', scope)).status, 404, 'the run is over');
});
