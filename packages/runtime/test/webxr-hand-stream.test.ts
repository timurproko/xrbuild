// Intent: Record Hands on supported Browser and Headset WebXR runs. The stream must keep each joint's validity, the page's
// own clock, the panel-frame epoch and explicit gaps, and must never invent confidence, a gesture or a missing joint.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { VirtualPanel, XR_JOINTS, type XrFrameLike, type XrInputSource } from '../src/webxr.ts';
import { STREAM_QUEUE, WebXrHandStream, readStreamHands } from '../src/webxr-hand-stream.ts';

const HREF = 'https://app.local/index.html?app-panel=http%3A%2F%2F127.0.0.1%3A5173%2F&app-project=demo&app-hand-profile-run=run-1';

interface Source extends XrInputSource { missing: Set<string>; radii: boolean }
function source(handedness: 'left' | 'right', x: number, missing: string[] = []): Source {
  const s = { handedness, missing: new Set(missing), radii: true, hand: { get: (name: string) => ({ source: s, name }) } } as unknown as Source;
  (s as { x?: number }).x = x;
  return s;
}
function frame(sources: Source[]): XrFrameLike {
  return {
    session: { inputSources: sources, end: async () => {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true },
    getViewerPose: () => null,
    getJointPose: (joint) => {
      const { source: s, name } = joint as { source: Source; name: string };
      if (s.missing.has(name)) return null;
      const index = XR_JOINTS.indexOf(name);
      return { transform: { position: { x: (s as unknown as { x: number }).x + index / 100, y: 1.3, z: -0.3 }, orientation: { x: 0, y: 0, z: 0, w: 1 } }, radius: 0.008, ...(name === 'wrist' ? { emulatedPosition: true } : {}) };
    },
  };
}
function anchored(): VirtualPanel {
  const panel = new VirtualPanel();
  panel.anchor(new THREE.Vector3(0, 1.6, 0), new THREE.Quaternion());
  return panel;
}

test('a joint the headset has no pose for is invalid, not dropped, and the hand keeps all 21 joints', () => {
  const hands = readStreamHands(frame([source('right', 0.1, ['index-finger-tip'])]), null, anchored());
  assert.equal(hands.length, 1);
  assert.equal(hands[0].joints.length, 21);
  const tip = XR_JOINTS.indexOf('index-finger-tip');
  assert.deepEqual(hands[0].joints[tip], { valid: false, position: null });
  assert.equal(hands[0].joints.filter(j => j.valid).length, 20);
  assert.equal(hands[0].joints[0].emulated, true, 'an emulated wrist is marked as such');
  assert.equal(hands[0].joints[1].radius, 0.008);
  assert.equal('scores' in hands[0] || 'confidence' in hands[0] || 'pinch' in hands[0], false, 'WebXR carries no confidence or gesture');
});

test('left comes before right and a held side is left out', () => {
  const frames = frame([source('right', 0.1), source('left', -0.1)]);
  assert.deepEqual(readStreamHands(frames, null, anchored()).map(h => h.handedness), ['left', 'right']);
  assert.deepEqual(readStreamHands(frames, null, anchored(), new Set(['left'])).map(h => h.handedness), ['right']);
});

interface Posted { stream: string; handsEnabled: boolean; sessionActive: boolean; latest: { sequence: number; hands: number; complete: number } | null; verifiedMs: number | null; clock?: { sentMs: number; receivedMs: number; panelMs: number }; items: Array<{ sequence?: number; frameEpoch?: number; gap?: { sequence: number; throughSequence: number; reason: string } }> }
function harness(answers: Array<{ record: boolean } | 'fail' | 404> = []) {
  let now = 1000;
  const posts: Posted[] = [];
  const queue = [...answers];
  const send = (async (_url: URL, init: { body: string }) => {
    posts.push(JSON.parse(init.body));
    const answer = queue.shift() ?? { record: false };
    if (answer === 'fail') throw new Error('offline');
    if (answer === 404) return new Response('{}', { status: 404 });
    return new Response(JSON.stringify({ record: answer.record, panelNowMs: now + 5000 }), { status: 200 });
  }) as unknown as typeof fetch;
  const stream = new WebXrHandStream(HREF, { now: () => now, fetch: send, heartbeatMs: 10_000_000, flushMs: 10_000_000 });
  const flush = () => new Promise(resolve => setImmediate(resolve));
  return { stream, posts, flush, advance: (ms: number) => { now += ms; }, get now() { return now; } };
}
async function post(h: ReturnType<typeof harness>) { (h.stream as unknown as { tick(): void; lastPost: number }).lastPost = -Infinity; (h.stream as unknown as { tick(): void }).tick(); await h.flush(); await h.flush(); }

test('samples are sent only while the panel asks for them, and every frame is numbered either way', async () => {
  const h = harness([{ record: false }, { record: true }, { record: true }]);
  const panel = anchored(), f = frame([source('left', -0.1), source('right', 0.1)]);
  h.stream.sample(f, null, panel, h.now, true);
  await post(h);
  assert.deepEqual(h.posts[0].items, [], 'nothing is queued while no take is open');
  assert.equal(h.posts[0].latest?.sequence, 1);
  assert.equal(h.posts[0].verifiedMs, 1000);
  h.advance(16); h.stream.sample(f, null, panel, h.now, true);
  await post(h);
  assert.equal(h.posts[0].clock, undefined, 'the first post has no clock yet');
  assert.deepEqual(h.posts[1].clock, { sentMs: 1000, receivedMs: 1000, panelMs: 6000 });
  h.advance(16); h.stream.sample(f, null, panel, h.now, true);
  h.advance(16); h.stream.sample(f, null, panel, h.now, true);
  await post(h);
  assert.deepEqual(h.posts[2].items.map(i => i.sequence), [3, 4], 'recording starts after the answer that asked for it and keeps the frame numbering');
  assert.deepEqual(h.posts[2].clock, { sentMs: 1016, receivedMs: 1016, panelMs: 6016 }, 'the previous round trip becomes the clock estimate');
  h.stream.dispose();
});

test('a hand with a joint missing makes the frame sampled but not verified', async () => {
  const h = harness();
  h.stream.sample(frame([source('left', -0.1, ['wrist'])]), null, anchored(), h.now, true);
  await post(h);
  assert.equal(h.posts[0].latest?.hands, 1);
  assert.equal(h.posts[0].latest?.complete, 0);
  assert.equal(h.posts[0].verifiedMs, null);
  h.stream.dispose();
});

test('hands switched off are reported as disabled and no frame is sampled', async () => {
  const h = harness();
  h.stream.sample(frame([source('left', -0.1)]), null, anchored(), h.now, false);
  await post(h);
  assert.equal(h.posts[0].handsEnabled, false);
  assert.equal(h.posts[0].latest, null);
  h.stream.dispose();
});

test('a queue that overflows loses its oldest samples as one named gap, in order', async () => {
  const h = harness([{ record: true }, { record: true }]);
  const panel = anchored(), f = frame([source('left', -0.1)]);
  h.stream.sample(f, null, panel, h.now, true);
  await post(h);
  for (let i = 0; i < STREAM_QUEUE + 10; i++) { h.advance(1); h.stream.sample(f, null, panel, h.now, true); }
  await post(h);
  const [gap, ...rest] = h.posts[1].items;
  assert.equal(gap.gap?.reason, 'page-upload-overflow');
  assert.equal(gap.gap?.sequence, 2);
  assert.equal(rest[0].sequence, gap.gap!.throughSequence + 1, 'the gap ends exactly where the kept samples begin');
  h.stream.dispose();
});

test('a post the panel did not take is retried in order, and a retired stream stays quiet', async () => {
  const h = harness([{ record: true }, 'fail', { record: true }, 404]);
  const panel = anchored(), f = frame([source('left', -0.1)]);
  h.stream.sample(f, null, panel, h.now, true);
  await post(h);
  h.advance(1); h.stream.sample(f, null, panel, h.now, true);
  await post(h);
  h.advance(1); h.stream.sample(f, null, panel, h.now, true);
  await post(h);
  assert.deepEqual(h.posts[2].items.map(i => i.sequence), [2, 3], 'the failed batch is resent first, in order');
  await post(h);
  const count = h.posts.length;
  h.stream.sample(f, null, panel, h.now, true);
  await post(h);
  assert.equal(h.posts.length, count, 'after 404 the page sends nothing more');
  h.stream.dispose();
});

test('the frame epoch changes when the virtual panel is moved', async () => {
  const h = harness([{ record: true }, { record: true }]);
  const panel = anchored(), f = frame([source('left', -0.1)]);
  h.stream.sample(f, null, panel, h.now, true);
  await post(h);
  h.stream.sample(f, null, panel, h.now, true);
  panel.anchor(new THREE.Vector3(0, 1.7, 0), new THREE.Quaternion());
  h.stream.sample(f, null, panel, h.now, true);
  await post(h);
  const epochs = h.posts[1].items.map(i => i.frameEpoch);
  assert.equal(epochs.length, 2);
  assert.ok(epochs[1]! > epochs[0]!, 're-anchoring starts a new reference frame epoch');
  h.stream.dispose();
});

test('a page with no managed panel address is inert', async () => {
  const stream = new WebXrHandStream('https://example.invalid/', { fetch: (async () => { throw new Error('must not post'); }) as unknown as typeof fetch });
  stream.sample(frame([source('left', -0.1)]), null, anchored(), 1, true);
  stream.end();
  stream.dispose();
});

test('a page without crypto.randomUUID (plain http) still gets a stream id the panel accepts', async () => {
  const original = Object.getOwnPropertyDescriptor(globalThis.crypto, 'randomUUID');
  Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true });
  try {
    const h = harness();
    h.stream.sample(frame([source('left', -0.1)]), null, anchored(), h.now, true);
    await post(h);
    assert.match(h.posts[0].stream, /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/);
    h.stream.dispose();
  } finally { if (original) Object.defineProperty(globalThis.crypto, 'randomUUID', original); }
});
