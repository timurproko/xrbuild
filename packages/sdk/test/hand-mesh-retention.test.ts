import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { HandMeshClient } from '../src/hand-mesh-client.ts';
import { MESH_RETENTION_POLICY as policy } from '../src/hand-mesh-retention.ts';
import { encodeMeshResult, MESH_CAPABILITIES, MESH_MAX_SOURCE_AGE_MS, type MeshFrame } from '../src/hand-mesh-protocol.ts';
import { MESH_MAX_RESIDUAL_M } from '../src/hand-mesh-motion.ts';
import { poseAt } from './mesh-motion-bench.ts';
import type { Hand } from '../src/hands.ts';
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const runtime = { version: 1 as const, url: 'http://127.0.0.1:12', token: 'a'.repeat(64) };
async function fixture(t: TestContext) {
  let now = 0;
  const requests: { frame: MeshFrame; resolve: (r: Response) => void; reject: (e: Error) => void }[] = [];
  const state = { runId: 'run', phase: 'Ready', reason: null, progress: null, requestedGeneration: 1, appliedGeneration: 1, drawingGeneration: null, savedRevision: null, owner: 'workspace:fixture', id: 'surface' };
  const fetcher = (async (url: string, init: RequestInit) => {
    if (url.endsWith('/connect')) return Response.json({ protocolVersion: 2, capabilities: MESH_CAPABILITIES, runId: 'run', settingsGeneration: 1, state });
    return new Promise<Response>((resolve, reject) => requests.push({ frame: JSON.parse(init.body as string), resolve, reject }));
  }) as typeof fetch;
  const client = new HandMeshClient(runtime, fetcher, () => now);
  t.after(() => { client.close(); for (const r of requests) r.resolve(new Response(null, { status: 204 })); });
  const hand = (residual = 0) => { const p = poseAt(0, 'still'); p.keypoints[8][2] += residual; return { ...p, coasting: false } as Hand; };
  const update = (at: number, residual = 0, generation = 0) => { now = at; return client.update([hand(residual)], at, generation); };
  const reply = async (omitted = false, change: object = {}) => {
    const request = requests.at(-1)!;
    request.resolve(new Response(encodeMeshResult({ type: 'result', version: 2, runId: 'run', settingsGeneration: 1,
      epoch: request.frame.epoch, sequence: request.frame.sequence, revision: request.frame.revision,
      meshes: omitted ? [] : [{ id: 1, topology: 'triangle', positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) }], ...change }) as BodyInit,
      { headers: { 'x-app-mesh-state': JSON.stringify({ ...state, drawingGeneration: 1 }) } }));
    await tick(); await tick();
  };
  await tick(); client.observed([1]); update(0); await reply(); assert.equal(update(10).length, 1);
  return { client, requests, hand, update, reply, now: (at: number) => { now = at; } };
}
test('protocol and motion limits are aliases of the one immutable policy', () => {
  assert.ok(Object.isFrozen(policy));
  assert.deepEqual(policy, { maxAgeMs: 500, recoverAgeMs: 400, maxResidualM: .020, recoverResidualM: .015, graceMs: 75 });
  assert.equal(MESH_MAX_SOURCE_AGE_MS, policy.maxAgeMs); assert.equal(MESH_MAX_RESIDUAL_M, policy.maxResidualM);
});
test('single slightly over-soft residual stays visible, persistent excursion expires and recovers cleanly', async t => {
  const f = await fixture(t), residual = (policy.recoverResidualM + policy.maxResidualM) / 2;
  assert.equal(f.update(20, residual).length, 1);
  assert.equal(f.update(30).length, 1, 'one noisy frame never toggles visibility');
  assert.equal(f.update(40, residual).length, 1);
  assert.equal(f.update(40 + policy.graceMs - 1, residual).length, 1);
  assert.equal(f.update(40 + policy.graceMs, residual).length, 0);
  assert.equal(f.client.state?.drawingGeneration, null);
  assert.equal(f.update(50 + policy.graceMs).length, 1);
});
test('a single late source frame recovers with a newer fit without toggling', async t => {
  const f = await fixture(t);
  assert.equal(f.update(policy.recoverAgeMs + 1).length, 1);
  await f.reply(); // In-flight source at 10 ms, not response receipt time.
  const surfaces = f.update(policy.recoverAgeMs + 2);
  assert.equal(surfaces.length, 1); assert.equal(surfaces[0].sourceAgeMs, policy.recoverAgeMs - 8);
  assert.equal(f.client.state?.drawingGeneration, 1);
});
test('source age grace is finite and drawing evidence expires without renders', async t => {
  const f = await fixture(t);
  assert.equal(f.update(policy.recoverAgeMs + 1).length, 1);
  f.now(policy.recoverAgeMs + 1 + policy.graceMs);
  assert.equal(f.client.state?.drawingGeneration, null, 'paused rendering cannot extend grace evidence');
  assert.equal(f.update(policy.recoverAgeMs + policy.graceMs + 2).length, 0);
  assert.equal(f.update(policy.maxAgeMs + 1).length, 0);
});
test('drawing diagnostics use the same inclusive hard age and exclusive grace boundary as rendering', async t => {
  const f = await fixture(t);
  assert.equal(f.update(policy.maxAgeMs).length, 1);
  assert.equal(f.client.state?.drawingGeneration, 1);
  f.now(policy.maxAgeMs + .001); assert.equal(f.client.state?.drawingGeneration, null);
  assert.equal(f.update(policy.maxAgeMs + 1).length, 0);
});
test('worker omissions preserve source age and never renew grace or stale geometry', async t => {
  const f = await fixture(t); await f.reply(true);
  assert.equal(f.update(150).length, 1); await f.reply(true);
  const surfaces = f.update(policy.recoverAgeMs + 1); assert.equal(surfaces.length, 1);
  assert.equal(surfaces[0].sourceAgeMs, policy.recoverAgeMs + 1); await f.reply(true);
  assert.equal(f.update(policy.maxAgeMs + 1).length, 0);
});
for (const action of ['far', 'degenerate', 'unsupported', 'nonfinite', 'handedness', 'wrong-id', 'unknown', 'coasting', 'missing', 'revision', 'generation', 'epoch', 'malformed', 'transport', 'close'] as const) {
  test(`${action} cannot survive hysteresis or a late pre-invalidation reply`, async t => {
    const f = await fixture(t); f.update(20, .017);
    if (action === 'far') assert.equal(f.update(25, .06).length, 0);
    else if (action === 'revision') f.client.invalidate();
    else if (action === 'generation') assert.equal(f.update(25, 0, 1).length, 0);
    else if (action === 'epoch') await f.reply(false, { epoch: 'foreign-epoch' });
    else if (action === 'malformed') { f.requests.at(-1)!.resolve(new Response(new Uint8Array([0, 1, 2]))); await tick(); await tick(); }
    else if (action === 'transport') { f.requests.at(-1)!.reject(new Error('offline')); await tick(); await tick(); }
    else if (action === 'close') f.client.close();
    else {
      const h = f.hand();
      if (action === 'degenerate') h.keypoints[5] = h.keypoints[17];
      if (action === 'nonfinite') h.keypoints[5][0] = NaN;
      if (action === 'unsupported') h.observations = { confidence: Array(21).fill(null), supported: Array(21).fill(true), ageMs: Array(21).fill(null) }, h.observations.supported[5] = false;
      if (action === 'handedness') h.handedness = 'left';
      if (action === 'unknown') h.handedness = 'unknown';
      if (action === 'wrong-id') h.id = 2;
      if (action === 'coasting') h.coasting = true;
      assert.equal(f.client.update(action === 'missing' ? [] : [h], 25).length, 0);
    }
    assert.equal(f.client.state?.drawingGeneration, null);
    if (!['far', 'epoch', 'malformed', 'transport'].includes(action)) {
      await f.reply();
      assert.equal(f.update(30, 0, action === 'generation' ? 1 : 0).length, 0, 'retired reply cannot revive a surface');
    }
  });
}
