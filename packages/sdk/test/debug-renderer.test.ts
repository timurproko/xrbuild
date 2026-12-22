import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { FrameTopicChannel } from '../src/debug-frame.ts';
import { RENDERER_DECLARATION, RENDERER_TOPIC, RendererTopic, type RendererInfoLike } from '../src/debug-renderer.ts';
import type { DebugData, DebugDeclaration } from '../src/protocol.ts';
import { validDebugData, validDeclaration } from '../src/protocol.ts';

function fakeChannel() {
  const listeners = new Set<(t: ReadonlySet<string>) => void>();
  const sent: Array<DebugDeclaration | DebugData> = [];
  const ch: FrameTopicChannel & { setWatched(t: string[]): void } = {
    debugWatched: new Set<string>(),
    sendDebug(op) { sent.push(op); return true; },
    onDebugWatched(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    setWatched(t) { this.debugWatched = new Set(t); for (const fn of listeners) fn(this.debugWatched); },
  };
  return { ch, sent };
}

/** A stub of three.js WebGLRenderer: render() counts like three.js does, with or without automatic reset. */
function stubRenderer(autoReset: boolean) {
  const info: RendererInfoLike = { autoReset, render: { calls: 0, triangles: 0 }, memory: { geometries: 12, textures: 5 }, programs: [{}, {}, {}] };
  return {
    info,
    render(calls: number, triangles: number) {
      if (info.autoReset) { info.render.calls = 0; info.render.triangles = 0; }
      info.render.calls += calls;
      info.render.triangles += triangles;
    },
  };
}

const data = (sent: Array<DebugDeclaration | DebugData>) => sent.filter((m): m is DebugData => m.op === 'data');

test('core.renderer: valid declaration, sent at once; unwatched, passes read nothing and nothing is sent', () => {
  assert.ok(validDeclaration(RENDERER_DECLARATION));
  const { ch, sent } = fakeChannel();
  const topic = new RendererTopic(ch, { hostNow: () => 0, info: () => { throw new Error('not read while unwatched'); }, eyeSize: () => ({ width: 1, height: 1 }) });
  assert.deepEqual(sent, [RENDERER_DECLARATION]);
  for (let i = 0; i < 100; i++) { topic.pass(); topic.frame(i * 16); }
  assert.equal(sent.length, 1);
});

for (const autoReset of [true, false]) {
  test(`core.renderer (autoReset ${autoReset}): mono and stereo frames, sums per frame, four times a second`, () => {
    const { ch, sent } = fakeChannel();
    const r = stubRenderer(autoReset);
    let stereo = true;
    const topic = new RendererTopic(ch, { hostNow: () => 99, info: () => r.info, eyeSize: () => ({ width: 1920, height: 1080 }) });
    ch.setWatched([RENDERER_TOPIC]);
    const frame = (now: number) => {
      topic.beforePass(); r.render(100, 5000); topic.pass();
      if (stereo) { topic.beforePass(); r.render(100, 5000); topic.pass(); }
      topic.frame(now);
    };
    for (let now = 0; now <= 260; now += 20) frame(now);
    let d = data(sent);
    assert.equal(d.length, 1);
    assert.equal(d[0].topic, RENDERER_TOPIC);
    assert.equal(d[0].t, 99);
    assert.deepEqual(d[0].values, { backend: null, calls: 200, triangles: 10000, geometries: 12, textures: 5, programs: 3, eyeWidth: 1920, eyeHeight: 1080, sceneWidth: 1920, sceneHeight: 1080 });
    assert.ok(validDebugData(d[0]));
    stereo = false;
    for (let now = 280; now <= 520; now += 20) frame(now);
    d = data(sent);
    assert.equal(d.length, 2);
    assert.equal(d[1].values.calls, 100);
    assert.equal(d[1].values.triangles, 5000);
    // The SDK never touches the renderer's settings.
    assert.equal(r.info.autoReset, autoReset);
  });
}

// Intent: the Debug renderer topic gains the per-eye scene size after Upscale.
test('core.renderer: reports the scene size beside the eye size once Upscale draws the scene smaller', () => {
  const { ch, sent } = fakeChannel();
  const r = stubRenderer(true);
  const topic = new RendererTopic(ch, { hostNow: () => 0, info: () => r.info, eyeSize: () => ({ width: 3840, height: 2160 }), sceneSize: () => ({ width: 1920, height: 1080 }) });
  ch.setWatched([RENDERER_TOPIC]);
  for (let now = 0; now <= 260; now += 20) { topic.beforePass(); r.render(1, 1); topic.pass(); topic.frame(now); }
  const values = data(sent)[0].values;
  assert.equal(values.eyeWidth, 3840);
  assert.equal(values.sceneWidth, 1920);
  assert.equal(values.sceneHeight, 1080);
});

test('core.renderer: an app that resets its own counters keeps them; the topic still reports per frame', () => {
  const { ch, sent } = fakeChannel();
  const r = stubRenderer(false);
  const topic = new RendererTopic(ch, { hostNow: () => 0, info: () => r.info, eyeSize: () => ({ width: 10, height: 10 }) });
  ch.setWatched([RENDERER_TOPIC]);
  for (let now = 0; now <= 260; now += 20) {
    topic.beforePass(); r.render(40, 400); topic.pass();
    topic.beforePass(); r.render(40, 400); topic.pass();
    topic.frame(now);
    if (now === 120) { r.info.render.calls = 0; r.info.render.triangles = 0; } // the app's own reset
  }
  const d = data(sent);
  assert.equal(d.length, 1);
  assert.equal(d[0].values.calls, 80);
  assert.equal(d[0].values.triangles, 800);
  // the app's cumulative counter is untouched by the topic: 7 frames since its reset
  assert.equal(r.info.render.calls, 7 * 80);
});

test('core.renderer: stops when nobody watches; watching again starts from zero', () => {
  const { ch, sent } = fakeChannel();
  const r = stubRenderer(true);
  const topic = new RendererTopic(ch, { hostNow: () => 0, info: () => r.info, eyeSize: () => ({ width: 10, height: 10 }) });
  ch.setWatched([RENDERER_TOPIC]);
  for (let now = 0; now <= 260; now += 20) { topic.beforePass(); r.render(1, 1); topic.pass(); topic.frame(now); }
  assert.equal(data(sent).length, 1);
  ch.setWatched([]);
  for (let now = 280; now <= 800; now += 20) { topic.beforePass(); r.render(1, 1); topic.pass(); topic.frame(now); }
  assert.equal(data(sent).length, 1);
  topic.dispose();
  ch.setWatched([RENDERER_TOPIC]);
  assert.equal(topic.watched, false);
});

for (const stereo of [false, true]) {
  test(`core.renderer: an app that resets its counters before every frame (${stereo ? 'stereo' : 'mono'}) reports that frame, not zero`, () => {
    const { ch, sent } = fakeChannel();
    const r = stubRenderer(false);
    const topic = new RendererTopic(ch, { hostNow: () => 0, info: () => r.info, eyeSize: () => ({ width: 100, height: 100 }) });
    ch.setWatched([RENDERER_TOPIC]);
    for (let now = 0; now <= 260; now += 20) {
      r.info.render.calls = r.info.render.triangles = 0; // the app's own reset at the start of each frame
      topic.beforePass(); r.render(40, 400); topic.pass();
      if (stereo) { topic.beforePass(); r.render(40, 400); topic.pass(); }
      topic.frame(now);
    }
    const d = data(sent);
    assert.equal(d.length, 1);
    assert.equal(d[0].values.calls, stereo ? 80 : 40);
    assert.equal(d[0].values.triangles, stereo ? 800 : 400);
    assert.equal(r.info.render.calls, stereo ? 80 : 40, 'the app counter stays untouched');
    assert.equal(r.info.autoReset, false);
  });
}

test('core.renderer: without a baseline for a pass the whole counter is that pass', () => {
  const { ch, sent } = fakeChannel();
  const r = stubRenderer(false);
  const topic = new RendererTopic(ch, { hostNow: () => 0, info: () => r.info, eyeSize: () => ({ width: 1, height: 1 }) });
  ch.setWatched([RENDERER_TOPIC]);
  for (let now = 0; now <= 260; now += 20) {
    r.info.render.calls = r.info.render.triangles = 0;
    r.render(40, 400); topic.pass();
    topic.frame(now);
  }
  assert.equal(data(sent)[0].values.calls, 40);
});
