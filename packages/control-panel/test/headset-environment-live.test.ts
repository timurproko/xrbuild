import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { DEFAULT_POINTER_LOOK } from '@app/runtime';

// Intent: a Color picked while a Headset VR Run plays reaches the page once, only in the Output and session it was made in and only
// for a short while; MR, a stale order, another page and a late receipt never draw or confirm it, and nothing is saved.
test('the live Environment: bound to its Output, session and lifetime; refused for MR, stale order and another page; confirmed only by a live receipt; never saved', async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  const idle = panel.runner.state(), page = '44444444-4444-4444-8444-444444444444', document = '11111111-1111-4111-8111-111111111111', id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  panel.runner.s = { ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now(), headset: { frameReady: true, frameDocument: document, environmentSession: 1, environmentPage: page } };
  panel.previewProjection = { route: '/preview/launcher/', token: 'token', session: 'session', projectId: 'launcher', headset: { inputs: { hands: true, controllers: true, handRay: false, controllerModels: 'realistic', pointer: { ...DEFAULT_POINTER_LOOK } } } };
  panel.headsetStartup = { receive: () => 204 };
  const scope = '/api/headset-pointer?project=launcher&route=/preview/launcher/&token=token&session=session&page=' + page;
  const put = (headset: object) => f.request('PUT', '/api/projects/launcher/runtime-settings', { run: panel.runner.state().startedMs, headset });
  const output = async () => (await f.request('GET', '/api/projects/launcher/runtime-settings')).json.headset?.environmentOutput as string;
  const ask = async (n: number, color: string, extra: object = {}) => ({ environment: { requestId: id(n), document, sent: Date.now() + n, output: await output(), color, ...extra } });
  const held = () => panel.runtimeSettings('launcher').headset;
  const receipt = (n: number) => panel.headsetFrame('', { stage: `environment:${id(n)}:ok` });
  // The one deadline runs on a clock the test moves: Date.now() is read by the service and the panel alike.
  let skew = 0; const real = Date.now; t.mock.method(Date, 'now', () => real() + skew);
  // The real startup counts session starts and exits once each (headset-startup-session.test.ts); this test moves that count in the run state, so it covers how the route uses it, not the startup-to-Run transition.
  const bump = () => { panel.runner.s = { ...panel.runner.s, headset: { ...panel.runner.s.headset, environmentSession: panel.runner.s.headset.environmentSession + 1 } }; };
  const reply = async () => (await f.request('GET', scope)).json;
  try {
    assert.equal((await put(await ask(1, '#336699'))).status, 200);
    const served = await reply(), session = served.environmentSession;
    assert.deepEqual({ ...served.environment, remainingMs: undefined }, { requestId: id(1), color: '#336699', remainingMs: undefined });
    assert.ok(served.environment.remainingMs > 0 && served.environment.remainingMs <= 8000, 'it serves the time left of its one deadline');
    assert.equal(held().confirmedEnvironment, undefined, 'nothing is confirmed before a frame drew it');
    // Only the page the host accepted is answered about the Environment: a page it replaced, one that has not claimed yet and one that names none get neither a pick nor a count.
    const foreignReply = async () => { for (const other of ['55555555-5555-4555-8555-555555555555', '']) {
      const foreign = (await f.request('GET', scope.replace(/page=.*$/, `page=${other}`))).json;
      assert.equal(foreign.environment, undefined); assert.equal(foreign.environmentSession, undefined); assert.equal(foreign.environmentConfirmed, undefined);
    } };
    await foreignReply();
    const older = await put(await ask(0, '#112233', { sent: Date.now() - 1000 }));
    assert.equal(older.status, 409, 'an older but still live choice than the one held'); assert.match(older.json.error, /newer Environment choice is already held/);
    assert.equal((await put(await ask(2, '#112233', { document: '22222222-2222-4222-8222-222222222222' }))).status, 409, 'another page');
    const late = await put(await ask(2, '#112233', { sent: Date.now() - 9000 }));
    assert.equal(late.status, 409, 'a pick that waited past its deadline'); assert.match(late.json.error, /waited too long/);
    for (const bad of [await ask(3, 'blue'), await ask(3, '#112233', { view: 'hdr' }), await ask(3, '#112233', { output: undefined })]) assert.equal((await put(bad)).status, 400);

    // A later immersive session of the same page: the earlier request is no longer served, confirmed or admitted.
    const before = await ask(4, '#445566');
    assert.equal((await put(before)).status, 200);
    bump();
    const after = await reply();
    assert.equal(after.environment, undefined, 'a request of an ended session is not served'); assert.ok(after.environmentSession > session, 'and every reply says which session it serves');
    assert.equal(receipt(4), 205, 'its report is answered as refused, so the page learns without a poll'); assert.equal(held().confirmedEnvironment, undefined, 'and not confirmed');
    assert.equal((await put(before)).status, 409, 'nor admitted late');
    assert.equal((await f.request('GET', '/api/projects/launcher/runtime-settings')).json.headset.environment, undefined, 'a panel opened now never adopts it');

    // One deadline from the pick also ends an admitted request, whichever step comes late: no service, no receipt, no adoption.
    assert.equal((await put(await ask(5, '#778899'))).status, 200);
    skew = 9000;
    assert.equal((await reply()).environment, undefined); assert.equal(receipt(5), 205);
    assert.equal(held().confirmedEnvironment, undefined);
    assert.equal((await f.request('GET', '/api/projects/launcher/runtime-settings')).json.headset.environment, undefined);
    skew = 0;

    assert.equal((await put(await ask(6, '#aabbcc'))).status, 200); assert.equal(receipt(6), 204);
    assert.equal(held().confirmedEnvironment.color, '#aabbcc', 'the owning live request is confirmed by its frame');
    await foreignReply(); // a receipt now exists, and still another page is given none of it
    assert.deepEqual((await reply()).environmentConfirmed, { requestId: id(6), color: '#aabbcc' }, 'and every reply says so, so the page can tell a refused receipt from a counted one');
    assert.equal((await put(await ask(7, '#010203'))).status, 200);
    assert.equal(receipt(6), 204, 'a retry of a counted report keeps its answer although a newer pick was admitted since');
    skew = 9000; assert.equal(receipt(6), 204, 'and after its deadline'); skew = 0;
    assert.equal(receipt(99), 205, 'while a report that did not count stays refused');
    assert.equal(held().confirmedEnvironment.color, '#aabbcc', 'another request id confirms nothing');

    // An MR look is for Output MR alone, and a request names a Color or a well-formed look.
    const look = { brightness: 40, tint: '#ff9a4a', strength: 25 };
    const askLook = async (n: number, mr: unknown) => ({ environment: { requestId: id(n), document, sent: Date.now() + n, output: await output(), mr } });
    const notMr = await put(await askLook(30, look));
    assert.equal(notMr.status, 409); assert.match(notMr.json.error, /only while Output is MR/);

    // Output MR confirmed: exactly the MR refusal, with the confirmed color kept.
    panel.setRuntimeSettings('launcher', { headset: { ...held(), confirmedMode: { requestId: id(8), document, mode: 'mr' } } });
    const mr = await put(await ask(9, '#ff00ff'));
    assert.equal(mr.status, 409); assert.equal(mr.json.error, 'A Color shows only while Output is VR; it was not applied');
    assert.equal(held().confirmedEnvironment.color, '#aabbcc');
    assert.equal((await f.get('launcher')).manifest.headset, undefined, 'nothing is saved');
    for (const bad of [{ ...look, brightness: 101 }, { ...look, tint: 'red' }, { ...look, strength: -1 }, { brightness: 10 }, {}, { ...look, extra: 1 }]) assert.equal((await put(await askLook(31, bad))).status, 400, JSON.stringify(bad));
    assert.equal((await put(await askLook(32, look))).status, 200, 'Output MR takes the look');
    assert.deepEqual({ ...(await reply()).environment, remainingMs: undefined }, { requestId: id(32), mr: look, remainingMs: undefined });
    assert.equal(receipt(32), 204);
    assert.deepEqual([held().confirmedEnvironment.mr, held().confirmedEnvironment.color], [look, '#aabbcc'], 'its frame confirms the look and keeps the confirmed Color');
    assert.deepEqual((await reply()).environmentConfirmed, { requestId: id(32), color: '#aabbcc', mr: look });
    assert.equal((await f.get('launcher')).manifest.headset, undefined, 'and nothing is saved');

    // Native VR recovered on the same page after an unacknowledged temporary Mode request: a fresh pick is taken, not refused as "changing".
    panel.setRuntimeSettings('launcher', { headset: { ...held(), mode: { requestId: id(10), document, mode: 'mr', generation: '33333333-3333-4333-8333-333333333333' } } });
    assert.equal((await put(await ask(11, '#0a0b0c'))).status, 409, 'while the Mode request is pending, Output is changing');
    panel.runner.s = { ...panel.runner.s, headset: { frameReady: true, frameDocument: document, modeAvailable: false, modeUnavailableReason: 'recovery', environmentSession: panel.runner.s.headset.environmentSession, environmentPage: page } };
    panel.setRuntimeSettings('launcher', { headset: { ...held(), confirmedMode: undefined } });
    assert.equal((await put(await ask(12, '#0a0b0c'))).status, 200, 'a native session owns the frame; the ended Mode request no longer blocks it');

    // The page reloaded within this Run: the earlier page's confirmed Color is not carried to the new page's receipt.
    const reloaded = '22222222-2222-4222-8222-222222222222';
    panel.runner.s = { ...panel.runner.s, headset: { ...panel.runner.s.headset, frameDocument: reloaded } };
    panel.runner.s = { ...panel.runner.s, headset: { frameReady: true, frameDocument: reloaded, environmentSession: panel.runner.s.headset.environmentSession, environmentPage: page } };
    panel.setRuntimeSettings('launcher', { headset: { ...held(), mode: undefined, confirmedMode: { requestId: id(13), document: reloaded, mode: 'mr' } } });
    const again = await put({ environment: { requestId: id(33), document: reloaded, sent: Date.now() + 33, output: await output(), mr: look } });
    assert.equal(again.status, 200, again.json.error);
    assert.equal(receipt(33), 204);
    assert.deepEqual([held().confirmedEnvironment.mr, held().confirmedEnvironment.color], [look, undefined], 'the new page starts from its own receipt');
  } finally { panel.previewProjection = null; panel.headsetStartup = undefined; panel.runner.s = idle; }
});
