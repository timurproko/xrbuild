import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { HandInput } from '../src/hands.ts';
import { decodeMessage, type HandsMessage } from '../src/protocol.ts';
import { handsMessage } from './fixtures.ts';
import { HandMeshClient } from '../src/hand-mesh-client.ts';
import { MESH_CAPABILITIES, MESH_OPTIONAL_CAPABILITIES, negotiatedMeshCapabilities, validMeshCapabilities, validMeshFrame, validMeshJointFrames, unknownMeshObservations } from '../src/hand-mesh-protocol.ts';

// Intent: joint-frames-v1 carries 21 unit quaternions per hand in the keypoints' space, only when both sides negotiated it,
// and a consumer or processor that does not know it keeps working unchanged.
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const quaternions = (w = 1) => Array.from({ length: 21 }, (_, j) => { const a = j / 21, n = Math.hypot(a, 0, 0, w); return [a / n, 0, 0, w / n] as [number, number, number, number]; });
const keypoints = () => Array.from({ length: 21 }, () => [0, 0, 0]);
const frame = (jointFrames?: unknown) => ({ type: 'frame', epoch: 'epoch', sequence: 1, revision: 0, sentMs: 1, sampleMs: 2,
  hands: [{ id: 1, handedness: 'right', keypoints: keypoints(), observations: unknownMeshObservations(), ...(jointFrames === undefined ? {} : { jointFrames }) }] });

test('the wire accepts 21 unit quaternions per hand and refuses anything else', () => {
  assert.equal(validMeshFrame(frame()), true);
  assert.equal(validMeshFrame(frame(quaternions())), true);
  assert.equal(validMeshFrame(frame(quaternions().slice(1))), false, 'twenty quaternions');
  assert.equal(validMeshFrame(frame(quaternions().map(q => q.slice(0, 3)))), false, 'three components');
  assert.equal(validMeshFrame(frame(quaternions().map((q, j) => j === 4 ? [0, 0, 0, 2] : q))), false, 'not a unit quaternion');
  assert.equal(validMeshFrame(frame(quaternions().map((q, j) => j === 4 ? [NaN, 0, 0, 1] : q))), false, 'not finite');
  assert.equal(validMeshJointFrames(quaternions().map(q => q.map(n => Math.round(n * 1e7) / 1e7))), true, 'wire rounding stays inside the tolerance');
});

test('joint-frames-v1 is the only optional capability, is answered only when offered, and an older list still validates', () => {
  assert.deepEqual(MESH_OPTIONAL_CAPABILITIES, ['joint-frames-v1']);
  assert.deepEqual(negotiatedMeshCapabilities([...MESH_CAPABILITIES]), [...MESH_CAPABILITIES]);
  assert.deepEqual(negotiatedMeshCapabilities(undefined), [...MESH_CAPABILITIES]);
  assert.deepEqual(negotiatedMeshCapabilities([...MESH_CAPABILITIES, 'joint-frames-v1', 'unknown']), [...MESH_CAPABILITIES, 'joint-frames-v1']);
  assert.equal(validMeshCapabilities([...MESH_CAPABILITIES]), true);
  assert.equal(validMeshCapabilities([...MESH_CAPABILITIES, 'joint-frames-v1']), true);
  assert.equal(validMeshCapabilities([...MESH_CAPABILITIES, 'joint-frames-v1', 'joint-frames-v1']), false);
});

function setup(answered: readonly string[], thumbRestAnswered?: true) {
  const sent: any[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    sent.push(JSON.parse(init.body as string));
    return url.endsWith('/connect') ? Response.json({ protocolVersion: 2, capabilities: answered, runId: 'run', settingsGeneration: 1, thumbRestFrames: thumbRestAnswered }) : new Response(null, { status: 204 });
  }) as typeof fetch;
  const client = new HandMeshClient({ version: 1, url: 'http://127.0.0.1:12', token: 'a'.repeat(64) }, fetcher);
  const input = new HandInput(); input.push(decodeMessage(handsMessage([{ id: 1 }, { id: 2 }], 0)) as HandsMessage, 0);
  return { sent, client, hands: input.sample(1) };
}
const bothAnswered = [...MESH_CAPABILITIES, 'joint-frames-v1'];

test('the client offers joint-frames-v1 and sends each shown hand its frames, rounded, once the gateway answered it', async () => {
  const { sent, client, hands } = setup(bothAnswered);
  try {
    await tick(); client.update(hands, 1, 0, true, id => quaternions(id)); await tick();
    assert.ok(sent[0].capabilities.includes('joint-frames-v1'));
    const sentHands = sent[1].hands;
    assert.equal(sentHands.length, 2);
    sentHands.forEach((h: any, i: number) => {
      assert.deepEqual(h.jointFrames, quaternions(i + 1).map(q => q.map(n => Math.round(n * 1e7) / 1e7)));
      assert.equal(validMeshFrame({ ...sent[1] }), true);
    });
  } finally { client.close(); }
});

test('with no layer supplying frames, or when the gateway did not answer joint-frames-v1, a frame carries none', async () => {
  const off = setup(bothAnswered);
  try { await tick(); off.client.update(off.hands, 1, 0, true, () => undefined); await tick(); assert.equal(off.sent[1].hands[0].jointFrames, undefined); } finally { off.client.close(); }
  const old = setup([...MESH_CAPABILITIES]);
  try { await tick(); old.client.update(old.hands, 1, 0, true, () => quaternions()); await tick(); assert.equal(old.sent[1].hands[0].jointFrames, undefined); } finally { old.client.close(); }
});

test('frames that are not 21 unit quaternions are dropped rather than sent', async () => {
  const { sent, client, hands } = setup(bothAnswered);
  try {
    await tick(); client.update(hands, 1, 0, true, id => id === 1 ? quaternions().slice(1) : quaternions(2).map(() => [0, 0, 0, 3])); await tick();
    assert.equal(sent[1].hands[0].jointFrames, undefined); assert.equal(sent[1].hands[1].jointFrames, undefined);
  } finally { client.close(); }
});

const recorded = JSON.parse(readFileSync(new URL('../../../native/packaged-mesh-tests/fixtures/joint-frame-hand.json', import.meta.url), 'utf8'));

test('a two-hand frame with both thumb references stays under the 16 KiB control limit', async t => {
  const { sent, client, hands } = setup(bothAnswered, true);
  try {
    const both = hands.map((h, i) => ({ ...h, handedness: i ? 'left' as const : 'right' as const,
      keypoints: (recorded.keypoints as [number, number, number][]).map(([x, y, z]) => [i ? -x : x, y, z] as [number, number, number]) }));
    await tick(); client.update(both, 1, 0, true, () => ({ rotations: recorded.jointFrames, thumbRestFrame: recorded.thumbRestFrame })); await tick();
    assert.equal(sent[1].hands.length, 2);
    assert.ok(sent[1].hands.every((h: { thumbRestFrame?: unknown }) => h.thumbRestFrame));
    const size = new TextEncoder().encode(JSON.stringify(sent[1])).length;
    assert.ok(size < 16384);
    t.diagnostic(`Two hands with 42 joint rotations and two thumb rest quaternions: ${size} bytes`);
  } finally { client.close(); }
});

// Intent: an older gateway only acknowledges joint frames and must never receive the optional thumb reference.
for (const thumbRestAnswered of [true, undefined] as const) {
  test(`the client ${thumbRestAnswered ? 'includes' : 'omits'} a solved thumb reference when the gateway ${thumbRestAnswered ? 'acknowledges it' : 'answers only joint-frames-v1'}`, async () => {
    const { sent, client, hands } = setup(bothAnswered, thumbRestAnswered);
    try {
      await tick();
      const hand = { ...hands[0], handedness: 'right' as const, keypoints: recorded.keypoints };
      client.update([hand], 1, 0, true, () => ({ rotations: recorded.jointFrames, thumbRestFrame: recorded.thumbRestFrame }));
      await tick();
      assert.equal(sent[0].thumbRestFrames, true);
      assert.deepEqual(sent[1].hands[0].jointFrames, recorded.jointFrames);
      assert.deepEqual(sent[1].hands[0].thumbRestFrame, thumbRestAnswered ? recorded.thumbRestFrame : undefined);
    } finally { client.close(); }
  });
}

test('a rest quaternion is valid only beside joint frames on a known hand', () => {
  const good = { ...frame(), hands: [recorded] };
  assert.equal(validMeshFrame(good), true);
  for (const change of [{ jointFrames: undefined }, { handedness: 'unknown' }, { thumbRestFrame: [0, 0, 0, 2] }, { thumbRestFrame: [0, 0, NaN, 1] }, { thumbRestFrame: null }]) {
    assert.equal(validMeshFrame({ ...good, hands: [{ ...recorded, ...change }] }), false, JSON.stringify(change));
  }
});
