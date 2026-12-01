import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { HandMeshClient } from '../src/hand-mesh-client.ts';
import { encodeMeshResult, MESH_CAPABILITIES, type MeshFrame } from '../src/hand-mesh-protocol.ts';
import { poseAt } from './mesh-motion-bench.ts';
import type { Hand } from '../src/hands.ts';
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const runtime = { version: 1 as const, url: 'http://127.0.0.1:12', token: 'a'.repeat(64) };
const state = { runId: 'run', phase: 'Ready', reason: null, progress: null, requestedGeneration: 1, appliedGeneration: 1, drawingGeneration: 1, savedRevision: null, owner: 'workspace:fixture', id: 'surface' };
const hello = (version: 1 | 2) => version === 1 ? new Response(null, { status: 204 }) : Response.json({ protocolVersion: 2, capabilities: MESH_CAPABILITIES, runId: 'run', settingsGeneration: 1, state });
function result(version: 1 | 2, frame: MeshFrame, topology: string, full = true) {
  return new Response(encodeMeshResult({ type: 'result', epoch: frame.epoch, sequence: frame.sequence, revision: frame.revision,
    ...(version === 2 ? { version: 2 as const, runId: 'run', settingsGeneration: 1 } : {}),
    meshes: [{ id: 1, topology, positions: new Float32Array(frame.hands[0].keypoints.flat()), indices: new Uint32Array(full ? [0, 5, 17] : []) }] }) as BodyInit,
  version === 2 ? { headers: { 'x-app-mesh-state': JSON.stringify(state) } } : {});
}
const hand = (angle = 0) => ({ ...poseAt(0, 'still', 1), coasting: false,
  keypoints: poseAt(0, 'still', 1).keypoints.map(p => new THREE.Vector3(...p).applyMatrix4(new THREE.Matrix4().makeRotationZ(angle)).toArray()) } as Hand);

for (const version of [1, 2] as const) {
  for (const seeded of [false, true]) for (const failure of ['transport', 'malformed', 'empty-http'] as const) {
    test(`v${version}: ${failure} loss ${seeded ? 'during topology replacement' : 'before first topology'} resynchronizes queued work without dropping skin`, async t => {
      let now = 0, calls = 0, workerRevision = -1, workerTopology = '';
      const requests: MeshFrame[] = [];
      const client = new HandMeshClient(runtime, (async (url: string, init: RequestInit) => {
        if (url.endsWith('/connect')) return hello(version);
        const frame: MeshFrame = JSON.parse(init.body as string); requests.push(frame); calls++;
        const topology = seeded && calls >= 3 ? 'b' : 'a';
        const full = workerRevision !== frame.revision || workerTopology !== topology;
        // A conforming worker considers the full topology sent, even when transport loses its reply.
        workerRevision = frame.revision; workerTopology = topology;
        if (calls === (seeded ? 3 : 1)) {
          if (failure === 'transport') throw new Error('one lost response');
          return failure === 'malformed' ? new Response(new Uint8Array([0, 1, 2])) : new Response(null, { status: 204 });
        }
        return result(version, frame, topology, full);
      }) as typeof fetch, () => now);
      t.after(() => client.close()); await tick();
      const surfaces = [];
      for (let i = 0; i < 6; i++) {
        now = i * 20; surfaces.push(client.update([hand()], now));
        now++; client.update([hand()], now); // Pending snapshot exists before the failed exchange settles.
        await tick(); await tick();
      }
      const lost = seeded ? 2 : 0;
      assert.ok(requests[lost + 1].revision > requests[lost].revision, 'the already-pending request must ask for full topology');
      assert.equal(requests[lost + 1].sampleMs, seeded ? 21 : 1, 'resynchronization does not refresh the original pending sample time');
      assert.equal(surfaces.at(-1)![0]?.topology, seeded ? 'b' : 'a');
      if (seeded) for (const row of surfaces.slice(1)) assert.equal(row.length, 1, 'lost replacement must not erase the previously validated visual');
    });
  }
  test(`v${version}: client-side late result discard requests topology again`, async t => {
    let now = 0;
    const requests: { frame: MeshFrame; resolve: (response: Response) => void }[] = [];
    const client = new HandMeshClient(runtime, (async (url: string, init: RequestInit) => {
      if (url.endsWith('/connect')) return hello(version);
      return new Promise<Response>(resolve => requests.push({ frame: JSON.parse(init.body as string), resolve }));
    }) as typeof fetch, () => now);
    t.after(() => { client.close(); for (const r of requests) r.resolve(new Response(null, { status: 204 })); });
    await tick(); client.update([hand()], 0);
    now = 600; client.update([hand()], 600); // A newer pending pose exists when the old full topology is discarded.
    requests[0].resolve(result(version, requests[0].frame, 'a')); await tick(); await tick();
    assert.ok(requests[1].frame.revision > requests[0].frame.revision);
    assert.equal(requests[1].frame.sampleMs, 600);
    requests[1].resolve(result(version, requests[1].frame, 'a')); await tick(); await tick();
    assert.equal(client.update([hand()], 600).length, 1);
  });
  for (const nextAngle of [0, .2, -.3]) test(`v${version}: reply fitted at ${nextAngle} radians preserves held current orientation across replacement`, async t => {
    let now = 0;
    const requests: { frame: MeshFrame; resolve: (response: Response) => void }[] = [];
    const client = new HandMeshClient(runtime, (async (url: string, init: RequestInit) => {
      if (url.endsWith('/connect')) return hello(version);
      return new Promise<Response>(resolve => requests.push({ frame: JSON.parse(init.body as string), resolve }));
    }) as typeof fetch, () => now);
    t.after(() => { client.close(); for (const r of requests) r.resolve(new Response(null, { status: 204 })); });
    const reply = async (index: number) => { const r = requests[index]; r.resolve(result(version, r.frame, 'a')); await tick(); await tick(); };
    await tick(); client.update([hand()], 0); await reply(0);
    now = 10; client.update([hand(nextAngle)], now); // Fit for a different source orientation remains in flight.
    now = 20; const before = client.update([hand(.5)], now)[0]; assert.ok(before);
    const weak = hand(.5);
    weak.keypoints = weak.keypoints.map(p => [p[0] + .1, p[1] - .2, p[2] + .3]);
    weak.observations = { confidence: Array(21).fill(.1), supported: Array(21).fill(false), ageMs: Array(21).fill(100) };
    const untouched = structuredClone(weak);
    now = 30; assert.equal(client.update([weak], now)[0].anchorHeld, true);
    await reply(1);
    now = 40; const after = client.update([weak], now)[0]; assert.ok(after); assert.equal(after.anchorHeld, true);
    const delta = new THREE.Matrix4().fromArray(after.transform!);
    const sourceOrientation = new THREE.Matrix4().makeRotationZ(nextAngle);
    const world = delta.clone().multiply(sourceOrientation);
    assert.ok(Math.abs(Math.atan2(world.elements[1], world.elements[0]) - .5) < 1e-10, 'new source orientation must be rebased, not reset or copied as the old relative transform');
    const wrist = new THREE.Vector3(...hand(nextAngle).keypoints[0]).applyMatrix4(delta);
    assert.ok(wrist.distanceTo(new THREE.Vector3(...weak.keypoints[0])) < 1e-10);
    assert.equal(after.sourceAgeMs, 30); assert.deepEqual(weak, untouched);
  });
}
