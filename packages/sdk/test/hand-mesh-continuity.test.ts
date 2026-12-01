import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import * as THREE from 'three';
import { HandMeshClient, meshDiagnostics } from '../src/hand-mesh-client.ts';
import { HandVisual } from '../src/hand-visual.ts';
import { PanelFrame } from '../src/stereo.ts';
import { encodeMeshResult, MESH_CAPABILITIES, type MeshFrame } from '../src/hand-mesh-protocol.ts';
import { poseAt } from './mesh-motion-bench.ts';
import type { Hand } from '../src/hands.ts';
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const state = { runId: 'run', phase: 'Ready', reason: null, progress: null, requestedGeneration: 1, appliedGeneration: 1, drawingGeneration: 1, savedRevision: null, owner: 'workspace:fixture', id: 'surface' };
async function fixture(t: TestContext, version: 1 | 2) {
  let now = 0;
  const requests: { frame: MeshFrame; resolve: (r: Response) => void; reject: (e: Error) => void }[] = [];
  const client = new HandMeshClient({ version: 1, url: 'http://127.0.0.1:12', token: 'a'.repeat(64) }, (async (url: string, init: RequestInit) => {
    if (url.endsWith('/connect')) return version === 1 ? new Response(null, { status: 204 }) : Response.json({ protocolVersion: 2, capabilities: MESH_CAPABILITIES, runId: 'run', settingsGeneration: 1, state });
    return new Promise<Response>((resolve, reject) => requests.push({ frame: JSON.parse(init.body as string), resolve, reject }));
  }) as typeof fetch, () => now);
  const visual = new HandVisual(), panel = new PanelFrame();
  const hands = () => [1, 2].map(id => ({ ...poseAt(0, 'still', id), coasting: false } as Hand));
  const update = (at: number, input = hands(), generation = 0) => { now = at; const surfaces = client.update(input, at, generation); visual.update(input, panel); visual.updateMeshes(surfaces, panel); return surfaces; };
  const reply = async (ids = [1, 2], indices = true) => {
    const r = requests.at(-1)!;
    r.resolve(new Response(encodeMeshResult({ type: 'result', epoch: r.frame.epoch, sequence: r.frame.sequence, revision: r.frame.revision,
      ...(version === 2 ? { version: 2 as const, runId: 'run', settingsGeneration: 1 } : {}),
      meshes: ids.map(id => ({ id, topology: 'triangle', positions: new Float32Array([0, 0, 0, .01, 0, 0, 0, .01, 0]), indices: new Uint32Array(indices ? [0, 1, 2] : []) })) }) as BodyInit,
      version === 2 ? { headers: { 'x-app-mesh-state': JSON.stringify(state) } } : {}));
    await tick(); await tick();
  };
  t.after(() => { client.close(); visual.disposeMeshes(); for (const r of requests) r.resolve(new Response(null, { status: 204 })); meshDiagnostics.stop(); });
  await tick(); client.observed([1, 2]); update(0); await reply(); assert.equal(update(10).length, 2);
  return { client, requests, visual, hands, update, reply };
}
for (const version of [1, 2] as const) {
  test(`v${version}: measured residual and recovery gates never remove a tracked hand`, async t => {
    const f = await fixture(t, version), input = f.hands();
    input[0].keypoints[8][2] += .06; // Recorded failures came from the maximum post-rigid joint residual gate.
    for (const at of [20, 100, 401, 501, 5000]) {
      assert.deepEqual(f.update(at, input).map(s => s.id), [1, 2], 'old fit age and articulation cannot erase a tracked surface');
    }
  });
  test(`v${version}: intermittent, late, empty and failed exchanges retain geometry and source age`, async t => {
    const f = await fixture(t, version), first = f.update(20), positions = first[0].positions;
    await f.reply([]);
    for (const at of [40, 100, 300, 600]) {
      const surfaces = f.update(at); assert.equal(surfaces.length, 2); assert.equal(surfaces[0].positions, positions);
      assert.equal(surfaces[0].sourceAgeMs, at, 'renders and omissions cannot relabel fit time'); await f.reply([]);
    }
    f.requests.at(-1)!.resolve(new Response(null, { status: 204 })); await tick(); await tick();
    assert.equal(f.update(700).length, 2);
    f.requests.at(-1)!.reject(new Error('offline')); await tick(); await tick();
    assert.equal(f.update(800).length, 2);
    f.requests.at(-1)!.resolve(new Response(new Uint8Array([0, 1, 2]))); await tick(); await tick();
    assert.equal(f.update(900).length, 2);
    // New reply is still fresh on its original request clock and can use cached indices after failures.
    await f.reply([1, 2], false);
    assert.equal(f.update(910).length, 2);
  });
  test(`v${version}: a late newly arriving fit is rejected without erasing the retained visual`, async t => {
    const f = await fixture(t, version), first = f.update(1000);
    await f.reply(); // Request at 10 ms is now too old, not a fresh 1000-ms fit.
    const held = f.update(1010);
    assert.equal(held.length, 2); assert.equal(held[0].positions, first[0].positions);
    assert.equal(held[0].sourceAgeMs, 1010);
    await f.reply(); // Newest pending request at 1000 ms is still eligible.
    assert.equal(f.update(1020)[0].sourceAgeMs, 20);
  });
  test(`v${version}: capture omission, coasting and weak palm preserve current placement and object identity`, async t => {
    const f = await fixture(t, version), before = f.update(20), original = before[0].positions.slice();
    const group = f.visual.children.find(o => o.name === 'app-hand-mesh')!, objects = [...group.children];
    let disposals = 0; objects.forEach(o => (o as THREE.Mesh).geometry.addEventListener('dispose', () => disposals++));
    const input = f.hands();
    input[1].coasting = true;
    input[1].observations = { confidence: Array(21).fill(.1), supported: Array(21).fill(false), ageMs: Array(21).fill(100) };
    input[1].keypoints = input[1].keypoints.map(p => [p[0] + .1, p[1] + .2, p[2] + .3]);
    input[1].keypoints[5] = [...input[1].keypoints[17]]; // No usable new palm orientation.
    f.client.observed([1]);
    const surfaces = f.update(100, input); assert.deepEqual(surfaces.map(s => s.id), [1, 2]);
    const wrist = new THREE.Vector3(...f.hands()[1].keypoints[0]).applyMatrix4(new THREE.Matrix4().fromArray(surfaces[1].transform!));
    assert.ok(wrist.distanceTo(new THREE.Vector3(...input[1].keypoints[0])) < 1e-10);
    assert.deepEqual(group.children, objects); assert.equal(disposals, 0);
    assert.deepEqual(before[0].positions, original); assert.equal(group.visible, true);
    assert.deepEqual(f.update(200, [input[0]]).map(s => s.id), [1]); assert.equal(disposals, 1, 'sampled loss really removes that hand');
  });
  test(`v${version}: held orientation follows current wrist without accumulated transforms or evidence edits`, async t => {
    const f = await fixture(t, version), input = f.hands(), rotation = new THREE.Matrix4().makeRotationZ(.5);
    input[0].keypoints = input[0].keypoints.map(p => new THREE.Vector3(...p).applyMatrix4(rotation).toArray());
    const first = f.update(20, input)[0], basis = first.transform!.filter((_, i) => i < 12);
    input[0].observations = { confidence: Array(21).fill(.1), supported: Array(21).fill(false), ageMs: Array(21).fill(100) };
    const original = structuredClone(input);
    for (const at of [30, 100, 1000]) {
      const surfaces = f.update(at, input), held = surfaces[0];
      assert.equal(held.positions, first.positions); assert.equal(held.anchorHeld, true);
      assert.deepEqual(held.transform!.filter((_, i) => i < 12), basis);
      const wrist = new THREE.Vector3(...f.hands()[0].keypoints[0]).applyMatrix4(new THREE.Matrix4().fromArray(held.transform!));
      assert.ok(wrist.distanceTo(new THREE.Vector3(...input[0].keypoints[0])) < 1e-10);
      assert.deepEqual(input, original);
    }
  });
  test(`v${version}: invalid topology is rejected atomically without replacing either retained surface`, async t => {
    const f = await fixture(t, version), first = f.update(20), r = f.requests.at(-1)!;
    r.resolve(new Response(encodeMeshResult({ type: 'result', epoch: r.frame.epoch, sequence: r.frame.sequence, revision: r.frame.revision,
      ...(version === 2 ? { version: 2 as const, runId: 'run', settingsGeneration: 1 } : {}),
      meshes: [1, 2].map(id => ({ id, topology: 'triangle', positions: new Float32Array(9).fill(1), indices: new Uint32Array(id === 1 ? [0, 1, 2] : [0, 2, 1]) })) }) as BodyInit));
    await tick(); await tick();
    const held = f.update(30);
    assert.deepEqual(held.map(s => s.positions), first.map(s => s.positions));
    assert.equal(held[0].positions, first[0].positions); assert.equal(held[1].positions, first[1].positions);
  });
  test(`v${version}: pose retirement fences late replies and genuine loss clears held geometry`, async t => {
    const f = await fixture(t, version);
    f.client.invalidate(); await f.reply(); assert.equal(f.update(30).length, 0);
    await f.reply(); assert.equal(f.update(40).length, 2);
    assert.equal(f.update(50, []).length, 0);
    await f.reply(); assert.equal(f.update(60).length, 0, 'lost identities need a new current fit');
    f.client.close(); assert.equal(f.update(70).length, 0);
  });
}
