// The Quest video probe inside the real panel: it runs only for its Debug test, and the test's normal Stop path (the hold being
// released) or a request that is given up ends it, with the probe's own recording stopped before the hold is let go.
// The capture service is a stand-in; no real Quest was used.
import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { createServer } from '@xr-build/control-panel/dev';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { StandInCapture } from './fixtures/stand-in-capture.ts';

async function fixture(t: TestContext, run: (panel: any, quest: StandInCapture, media: string[]) => Promise<void>) {
  const root = await temporaryDirectory(t, { prefix: 'video-stop' }), media = await temporaryDirectory(t, { prefix: 'video-stop-media' }), port = await freePort();
  const app = createServer({ repo: REPO, workspace: root, port });
  await new Promise<void>(resolve => app.server.listen(port, '127.0.0.1', resolve));
  const panel = app.panel as any, quest = new StandInCapture(), reserved: string[] = [];
  panel.debugMedia = async (label: string) => { reserved.push(label); return media; };
  panel.headsetShot = { link: { adb: quest.run }, serial: quest.serial };
  try { await run(panel, quest, reserved); } finally { await app.close(); }
}
const ask = (panel: any) => ({ connection: 'wifi', afterMs: 30_000, label: 'stop-path' });
const stops = (quest: StandInCapture) => quest.calls.filter(call => call.includes('STOP_INTERNAL_CAPTURE_TO_DISK')).length;
const recordingSeen = (quest: StandInCapture) => quest.calls.some(call => call.includes('START_INTERNAL_CAPTURE_TO_DISK')) && quest.recording;

test('the probe refuses a caller that is no Debug test, and only one runs at a time', async t => {
  await fixture(t, async (panel, quest) => {
    const service = panel.screenshotService;
    await assert.rejects(service.probeHeadsetVideo(ask(panel)), /only inside its Debug test/);
    assert.equal(quest.calls.length, 0);
    const release = panel.acquireTestCapture();
    try {
      const running = panel.withTestCapture(() => service.probeHeadsetVideo(ask(panel)));
      await assert.rejects(panel.withTestCapture(() => service.probeHeadsetVideo(ask(panel))), /already running/);
      release();
      await running;
    } finally { release(); }
  });
});

test('the test\'s Stop releases its hold only after the probe stopped its own recording and left the clip', async t => {
  await fixture(t, async (panel, quest) => {
    const release = panel.acquireTestCapture();
    const running = panel.withTestCapture(() => panel.screenshotService.probeHeadsetVideo(ask(panel)));
    while (!recordingSeen(quest)) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(panel.debugTestHeld, true);
    release();
    assert.equal(panel.debugTestHeld, true, 'the hold waits for the probe\'s cleanup');
    const result = await running;
    assert.equal(result.endedBy, 'aborted');
    assert.equal(stops(quest), 1);
    assert.equal(quest.recording, false, 'its own recording was stopped');
    assert.equal(quest.files.size, 1, 'the clip is left on the headset');
    assert.equal(result.files[0].pulled, false);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(panel.debugTestHeld, false, 'the hold is released once the probe has ended');
  });
});

test('a request that is given up, as the test\'s Play deadline does, ends the probe the same way', async t => {
  await fixture(t, async (panel, quest) => {
    const release = panel.acquireTestCapture(), gone = new AbortController();
    try {
      const running = panel.withTestCapture(() => panel.screenshotService.probeHeadsetVideo(ask(panel), gone.signal));
      while (!recordingSeen(quest)) await new Promise(resolve => setTimeout(resolve, 20));
      gone.abort();
      const result = await running;
      assert.equal(result.endedBy, 'aborted');
      assert.equal(stops(quest), 1);
      assert.equal(quest.recording, false);
      assert.equal(quest.calls.filter(call => call.includes('pull')).length, 0);
    } finally { release(); }
  });
});

test('the route\'s own socket: a client that hangs up mid-recording ends the probe with its recording stopped', async t => {
  const http = await import('node:http');
  await fixture(t, async (panel, quest) => {
    const { screenshotRoutes } = await import('../src/features/screenshots/routes.ts');
    const route = screenshotRoutes(panel.screenshotService).find(item => item.path.endsWith('headset-video-probe'))!;
    const release = panel.acquireTestCapture();
    const server = http.createServer((req, res) => { void panel.withTestCapture(() => route.handle({ method: 'POST', path: route.path, req, res } as never)).catch(() => res.end()); });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const client = new AbortController();
      const sent = fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/`, { method: 'POST', body: JSON.stringify(ask(panel)), headers: { 'content-type': 'application/json' }, signal: client.signal }).catch(() => null);
      while (!recordingSeen(quest)) await new Promise(resolve => setTimeout(resolve, 20));
      client.abort(); await sent;
      for (let tries = 0; tries < 200 && quest.recording; tries++) await new Promise(resolve => setTimeout(resolve, 20));
      assert.equal(quest.recording, false, 'the hang-up stopped the recording');
      assert.equal(stops(quest), 1);
      assert.equal(quest.calls.filter(call => call.includes('pull')).length, 0);
    } finally { release(); server.closeAllConnections(); server.close(); }
  });
});

test('a probe that finishes after its test\'s result closed leaves nothing for the next test\'s result', async t => {
  await fixture(t, async (panel, quest) => {
    const first = panel.acquireTestCapture();
    const running = panel.withTestCapture(() => panel.screenshotService.probeHeadsetVideo(ask(panel)));
    while (!recordingSeen(quest)) await new Promise(resolve => setTimeout(resolve, 20));
    const late = new AbortController(); late.abort();
    assert.equal((await panel.settleVideoProbe(late.signal)).unconfirmed, true, 'cleanup ran out of time');
    first();
    await running;
    await new Promise(resolve => setImmediate(resolve));
    const next = panel.acquireTestCapture();
    try { assert.deepEqual(await panel.settleVideoProbe(new AbortController().signal), { lines: [], unconfirmed: false }); } finally { next(); }
  });
});

test('the Debug test\'s own signal, the one its Stop and Play clock fire, ends the probe and its recording', async t => {
  await fixture(t, async (panel, quest) => {
    const release = panel.acquireTestCapture(), testEnd = new AbortController();
    try {
      const running = panel.withTestCapture(() => panel.screenshotService.probeHeadsetVideo(ask(panel)), testEnd.signal);
      while (!recordingSeen(quest)) await new Promise(resolve => setTimeout(resolve, 20));
      testEnd.abort();
      const result = await running;
      assert.equal(result.endedBy, 'aborted');
      assert.match(result.fault, /the recorder read as off/);
      assert.equal(quest.recording, false);
      assert.equal(quest.calls.filter(call => call.includes('pull')).length, 0);
    } finally { release(); }
  });
});

test('settling before the result closes ends a running probe and waits for its Stop', async t => {
  await fixture(t, async (panel, quest) => {
    const release = panel.acquireTestCapture();
    try {
      const running = panel.withTestCapture(() => panel.screenshotService.probeHeadsetVideo(ask(panel)));
      while (!recordingSeen(quest)) await new Promise(resolve => setTimeout(resolve, 20));
      const settled = await panel.settleVideoProbe(new AbortController().signal);
      assert.equal(quest.recording, false, 'the recording was stopped before settle returned');
      assert.equal((await running).endedBy, 'aborted');
      assert.equal(settled.unconfirmed, false);
      assert.match(settled.lines.join('\n'), /the recorder read as off/);
      assert.match(settled.lines.join('\n'), /Video probe Stop: exit 0/);
      assert.match(settled.lines.join('\n'), /Video probe file left on the Quest: Video-2027-01-02-01\.mp4 in Oculus\/VideoShots on internal storage/);
      assert.deepEqual((await panel.settleVideoProbe(new AbortController().signal)).lines, []);
    } finally { release(); }
  });
});

test('a cleanup window the engine already used up, with settle never reached, still stops the probe from sending anything to the Quest', async t => {
  await fixture(t, async (panel, quest) => {
    const release = panel.acquireTestCapture(), testEnd = new AbortController(), cleanup = new AbortController();
    try {
      const running = panel.withTestCapture(() => panel.screenshotService.probeHeadsetVideo(ask(panel)), testEnd.signal, cleanup.signal);
      while (!recordingSeen(quest)) await new Promise(resolve => setTimeout(resolve, 20));
      cleanup.abort(); testEnd.abort();
      const sent = quest.calls.length, result = await running;
      assert.equal(quest.calls.length, sent, 'no command reaches the Quest once the cutoff has passed');
      assert.equal(stops(quest), 0);
      assert.equal(result.unresolved, true);
      assert.equal(quest.recording, true, 'the recording is left alone and named unconfirmed');
    } finally { release(); }
  });
});
