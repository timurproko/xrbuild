import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HandMeshClient, pageMeshRuntime } from '../src/hand-mesh-client.ts';
import { encodeMeshResult } from '../src/hand-mesh-protocol.ts';
import { HandInput } from '../src/hands.ts';
import { HostChannel } from '../src/channel.ts';
import { decodeMessage, type HandsMessage } from '../src/protocol.ts';
import { handsMessage } from './fixtures.ts';
import type { HostInfo, NativeMeshReply } from '../src/host.ts';
const flush = async () => { for (let i = 0; i < 4; ++i) await new Promise(r => setImmediate(r)); };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const state = { runId: 'native-run', phase: 'Ready', reason: null, progress: null, requestedGeneration: 1, appliedGeneration: 1,
  drawingGeneration: null, savedRevision: null, owner: 'workspace:surface', id: 'surface' };
const bytes = (value: string) => new TextEncoder().encode(value).buffer;

test('native page mesh uses the existing codec and clears retained drawing immediately on admission loss', async t => {
  let alive = true, requests = 0, connections = 0;
  const host = { meshActive: () => alive, meshRequest(route, body, callback) {
    ++requests; const frame = JSON.parse(body); assert.ok(!body.includes('Bearer'));
    if (route === '/connect') { ++connections; callback({ status: 200, state: '', statusText: '', body: bytes(JSON.stringify({ protocolVersion: 2, runId: state.runId, settingsGeneration: 1, capabilities: [], stateCapabilities: [], state })) }); }
    else {
      const output = encodeMeshResult({ ...frame, type: 'result', meshes: [{ id: 1, topology: 'triangle', positions: new Float32Array([0, 0, 0, .01, 0, 0, 0, .01, 0]), indices: new Uint32Array([0, 1, 2]) }] });
      callback({ status: 200, state: JSON.stringify(state), statusText: 'Ready', body: output.buffer as ArrayBuffer });
    }
  } } satisfies Pick<HostInfo, 'meshActive' | 'meshRequest'>;
  const runtime = pageMeshRuntime(host as HostInfo); assert.ok(runtime);
  const client = new HandMeshClient(runtime, (() => { throw Error('Native mesh must not fetch'); }) as typeof fetch); t.after(() => client.close());
  await flush(); assert.equal(client.connectError, null);
  const input = new HandInput({ smoothing: false, prediction: false }); const at = performance.now();
  input.push(decodeMessage(handsMessage([{ id: 1 }], at)) as HandsMessage, at);
  const skeleton = input.sample(at); const before = structuredClone(skeleton);
  client.update(skeleton, at); await flush();
  const meshes = client.update(skeleton, at); assert.equal(meshes.length, 1); assert.equal(meshes[0].positions.length, 9);
  assert.deepEqual(skeleton, before); assert.equal(connections, 1);
  alive = false; const dispatched = requests;
  assert.deepEqual(client.update(skeleton, at), []); assert.equal(client.state, null);
  await flush(); assert.equal(requests, dispatched, 'Retired page never dispatches more pose work');
});
test('page mesh rejects malformed responses and old hosts do not advertise the capability', async t => {
  assert.equal(pageMeshRuntime(null), null); assert.equal(pageMeshRuntime({} as HostInfo), null);
  for (const response of [{ status: 200, state: '', statusText: '', body: new ArrayBuffer(2 * 1024 * 1024 + 1) }, { status: 999, state: '', statusText: '' }, { status: 200, state: 'x'.repeat(4097), statusText: '' }]) {
    const host = { meshActive: () => true, meshRequest(_route: unknown, _body: unknown, cb: (v: NativeMeshReply) => void) { cb(response); } } as HostInfo;
    const client = new HandMeshClient(pageMeshRuntime(host)!); t.after(() => client.close()); await flush(); assert.ok(client.connectError);
  }
});
test('a stalled page bridge retains the existing two-second negotiation limit without blocking skeleton work', { timeout: 5000 }, async t => {
  const host = { meshActive: () => true, meshRequest() {} } as unknown as HostInfo;
  const client = new HandMeshClient(pageMeshRuntime(host)!); t.after(() => client.close());
  const began = performance.now();
  while (client.connectError === null && performance.now() - began < 3500) { assert.deepEqual(client.update([], performance.now()), []); await wait(20); }
  assert.equal(client.connectError, 'no reply within 2 s'); assert.ok(performance.now() - began >= 1900);
});
function batch(frame: ArrayBuffer): ArrayBuffer {
  const bytes = new Uint8Array(frame.byteLength + 8); const view = new DataView(bytes.buffer);
  view.setUint32(0, 1, true); view.setUint32(4, frame.byteLength, true); bytes.set(new Uint8Array(frame), 8); return bytes.buffer;
}
test('pushed skeleton channel is independent of mesh admission and has no 60 Hz polling gate', async t => {
  let alive = true, requests = 0, unsubscribed = 0;
  let push: ((value: NativeMeshReply) => void) | undefined;
  const host = { channel: { url: '' }, hostNow: () => performance.now(), channelActive: () => alive,
    channelListen(callback) { push = callback; return 7; },
    channelUnlisten(id) { assert.equal(id, 7); ++unsubscribed; },
    channelRequest(route, body, callback) {
      assert.equal(route, '/channel'); assert.ok(JSON.parse(body).frames.length, 'only outgoing controls request a reply'); ++requests;
      callback({ status: 200, state: '', statusText: '', body: new ArrayBuffer(4) });
    } } satisfies Pick<HostInfo, 'channel' | 'hostNow' | 'channelActive' | 'channelListen' | 'channelUnlisten' | 'channelRequest'>;
  const channel = new HostChannel(host as HostInfo); t.after(() => channel.close());
  let received = 0; channel.onHands(() => ++received);
  await wait(10); assert.ok(push); assert.equal(requests, 0, 'idle push transport never polls');
  for (let i = 0; i < 120; ++i) push({ status: 200, state: '', statusText: '', body: batch(handsMessage([{ id: 1 }], performance.now())) });
  assert.equal(received, 120); assert.equal(channel.connected, true);
  channel.sendHeartbeat({ fps: 120 } as any); await wait(10); assert.ok(requests > 0);
  const before = received; alive = false;
  push({ status: 200, state: '', statusText: '', body: batch(handsMessage([{ id: 1 }], performance.now())) });
  assert.equal(channel.connected, false); assert.equal(received, before); assert.equal(unsubscribed, 1);
});

test('native host channel keeps its wire decoder and independent mesh traffic, including bounded malformed batches', async t => {
  let alive = true, polls = 0;
  const incoming: string[] = [];
  const host = { channel: { url: '' }, hostNow: () => performance.now(), meshActive: () => alive,
    channelRequest(route, body, cb) {
      assert.equal(route, '/channel'); ++polls;
      const request = JSON.parse(body); incoming.push(...request.frames);
      cb({ status: 200, state: '', statusText: '', body: batch(handsMessage([{ id: 1 }], performance.now())) });
    } } satisfies Pick<HostInfo, 'channel' | 'hostNow' | 'meshActive' | 'channelRequest'>;
  const channel = new HostChannel(host as HostInfo); t.after(() => channel.close());
  await wait(35); assert.equal(channel.connected, true); assert.equal(channel.hands?.hands.length, 1); assert.ok(polls >= 1);
  channel.sendHeartbeat({ fps: 60 } as any); await wait(35);
  assert.ok(incoming.length); assert.ok(Buffer.from(incoming.at(-1)!, 'base64').length >= 16);
  alive = false; await wait(35); assert.equal(channel.connected, false); channel.close();
  const bad = new HostChannel({ ...host, meshActive: () => true, channelRequest(_r, _b, cb) { cb({ status: 200, state: '', statusText: '', body: new ArrayBuffer(3) }); } } as HostInfo);
  t.after(() => bad.close()); await wait(20); assert.equal(bad.connected, false);
});
