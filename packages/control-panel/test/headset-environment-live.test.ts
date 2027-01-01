import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { DEFAULT_POINTER_LOOK } from '@app/runtime';

// Intent: a Color picked while a Headset VR Run plays reaches the page once, only in the Output and session it was made in and only
// for a short while; MR, a stale order, another page and a late receipt never draw or confirm it, and nothing is saved.
test('the live Environment: bound to its Output, session and lifetime; refused for MR, stale order and another page; confirmed only by a live receipt; never saved', async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  const idle = panel.runner.state(), document = '11111111-1111-4111-8111-111111111111', id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  panel.runner.s = { ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now(), headset: { frameReady: true, frameDocument: document } };
  panel.previewProjection = { route: '/preview/launcher/', token: 'token', session: 'session', projectId: 'launcher', headset: { inputs: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic', pointer: { ...DEFAULT_POINTER_LOOK } } } };
  panel.headsetStartup = { receive: () => 204 };
  const scope = '/api/headset-pointer?project=launcher&route=/preview/launcher/&token=token&session=session';
  const put = (headset: object) => f.request('PUT', '/api/projects/launcher/runtime-settings', { run: panel.runner.state().startedMs, headset });
  const output = async () => (await f.request('GET', '/api/projects/launcher/runtime-settings')).json.headset?.environmentOutput as string;
  const ask = async (n: number, color: string, extra: object = {}) => ({ environment: { requestId: id(n), document, sent: Date.now() + n, output: await output(), color, ...extra } });
  const held = () => panel.runtimeSettings('launcher').headset;
  const receipt = (n: number) => panel.headsetFrame('', { stage: `environment:${id(n)}:ok` });
  try {
    assert.equal((await put(await ask(1, '#336699'))).status, 200);
    assert.deepEqual((await f.request('GET', scope)).json.environment, { requestId: id(1), color: '#336699' });
    assert.equal(held().confirmedEnvironment, undefined, 'nothing is confirmed before a frame drew it');
    assert.equal((await put(await ask(0, '#112233', { sent: 1 }))).status, 409, 'an older choice than the one held');
    assert.equal((await put(await ask(2, '#112233', { document: '22222222-2222-4222-8222-222222222222' }))).status, 409, 'another page');
    assert.equal((await put(await ask(2, '#112233', { sent: Date.now() - 60_000 }))).status, 409, 'a pick that waited past its lifetime');
    for (const bad of [await ask(3, 'blue'), await ask(3, '#112233', { view: 'hdr' }), await ask(3, '#112233', { output: undefined })]) assert.equal((await put(bad)).status, 400);

    // A later immersive session of the same page: the earlier request is no longer served, confirmed or admitted.
    const before = await ask(4, '#445566');
    assert.equal((await put(before)).status, 200);
    panel.headsetFrame('', { stage: 'exited' });
    assert.equal((await f.request('GET', scope)).json.environment, undefined, 'a request of an ended session is not served');
    assert.equal(receipt(4), 204); assert.equal(held().confirmedEnvironment, undefined, 'and not confirmed');
    assert.equal((await put(before)).status, 409, 'nor admitted late');

    // The lifetime also ends an admitted request: no service, no receipt.
    assert.equal((await put(await ask(5, '#778899'))).status, 200);
    panel.setRuntimeSettings('launcher', { headset: { ...held(), environment: { ...held().environment, admitted: Date.now() - 60_000 } } });
    assert.equal((await f.request('GET', scope)).json.environment, undefined); receipt(5);
    assert.equal(held().confirmedEnvironment, undefined);

    assert.equal((await put(await ask(6, '#aabbcc'))).status, 200); receipt(6);
    assert.equal(held().confirmedEnvironment.color, '#aabbcc', 'the owning live request is confirmed by its frame');
    assert.equal((await put(await ask(7, '#010203'))).status, 200); receipt(6);
    assert.equal(held().confirmedEnvironment.color, '#aabbcc', 'another request id confirms nothing');

    // Output MR confirmed: exactly the MR refusal, with the confirmed color kept.
    panel.setRuntimeSettings('launcher', { headset: { ...held(), confirmedMode: { requestId: id(8), document, mode: 'mr' } } });
    const mr = await put(await ask(9, '#ff00ff'));
    assert.equal(mr.status, 409); assert.equal(mr.json.error, 'Environment is hidden while Output is MR; it was not applied');
    assert.equal(held().confirmedEnvironment.color, '#aabbcc');
    assert.equal((await f.get('launcher')).manifest.headset, undefined, 'nothing is saved');
  } finally { panel.previewProjection = null; panel.headsetStartup = undefined; panel.runner.s = idle; }
});
