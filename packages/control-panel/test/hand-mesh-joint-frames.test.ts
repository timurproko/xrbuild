import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { HandMeshRun } from '../src/hand-mesh-run.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { MESH_CAPABILITIES, MESH_OPTIONAL_CAPABILITIES, unknownMeshObservations, decodeMeshResult } from '@app/runtime/core';

// Intent: joint-frames-v1 is optional on both sides, so a processor that did not declare it, or a consumer that did not
// offer it, sees nothing new, and a frame without joint frames is still fitted.
const recorded = JSON.parse(readFileSync(new URL('../../../native/packaged-mesh-tests/fixtures/joint-frame-hand.json', import.meta.url), 'utf8'));
async function fixture(t: TestContext, declared: boolean, offered: readonly string[], thumbOffered?: true) {
  const p = { owner: 'workspace:fixture', id: 'surface', label: 'Fixture', available: true, reason: '', program: process.execPath,
    declaration: handMeshDeclaration({ version: 2, id: 'surface', label: 'Fixture', program: 'worker.exe', args: [fileURLToPath(new URL('./fixtures/hand-mesh-sidecar.mjs', import.meta.url))], settingsVersion: 1,
      capabilities: [...MESH_CAPABILITIES, ...(declared ? MESH_OPTIONAL_CAPABILITIES : [])], settings: [] }) };
  const ready = Promise.withResolvers<void>();
  const run = new HandMeshRun(() => ['https://app.local'], status => {
    if (status === 'Ready; app mesh not started') ready.resolve();
  }, { supervisor: process.env.XRB_TEST_MESH_SUPERVISOR }); t.after(() => run.stop());
  t.signal.addEventListener('abort', () => ready.reject(t.signal.reason), { once: true });
  const d = await run.start(p); let sequence = 0;
  const post = (route: string, hands: unknown[], extra = {}) => fetch(d.url + route, { method: 'POST', signal: t.signal,
    headers: { origin: 'https://app.local', authorization: `Bearer ${d.token}` },
    body: JSON.stringify({ type: 'frame', epoch: 'consumer', sequence: sequence++, revision: 0, sentMs: performance.now(), sampleMs: performance.now(), hands,
      version: 2, runId: run.state().runId, settingsGeneration: run.state().requestedGeneration, maxAgeMs: 2000, ...extra }) });
  const hand = (includeFrames = true) => ({ id: recorded.id, handedness: recorded.handedness, keypoints: recorded.keypoints,
    observations: unknownMeshObservations(), ...(includeFrames ? { jointFrames: recorded.jointFrames } : {}) });
  const connect = await post('/connect', [], { protocolVersion: 2, capabilities: offered, thumbRestFrames: thumbOffered });
  const hello = await connect.json() as { capabilities: string[]; thumbRestFrames?: true };
  await ready.promise;
  const topology = async (hands: unknown[]) => {
    const r = await post('/frame', hands);
    assert.equal(r.status, 200, run.status);
    return decodeMeshResult(new Uint8Array(await r.arrayBuffer())).meshes[0].topology;
  };
  return { hello, hand, topology, post, run };
}
const skip = { skip: !process.env.XRB_TEST_MESH_SUPERVISOR, timeout: 15000 };
const everything = [...MESH_CAPABILITIES, ...MESH_OPTIONAL_CAPABILITIES];
test('a declaring processor behind an offering consumer receives each hand\'s joint frames', skip, async t => {
  const f = await fixture(t, true, everything);
  assert.deepEqual(f.hello.capabilities, everything);
  assert.match(await f.topology([f.hand()]), /-frames$/);
});
test('No layer supplying frames sends no joint frames, and the processor still fits the hand without a skeleton fallback', skip, async t => {
  const f = await fixture(t, true, everything);
  assert.doesNotMatch(await f.topology([f.hand(false)]), /-frames$/); assert.doesNotMatch(f.run.status, /fallback/);
});
test('a consumer that did not offer joint-frames-v1 is not answered it and its joint frames never reach the processor', skip, async t => {
  const f = await fixture(t, true, [...MESH_CAPABILITIES]);
  assert.deepEqual(f.hello.capabilities, [...MESH_CAPABILITIES]);
  assert.doesNotMatch(await f.topology([f.hand()]), /-frames$/);
});
test('a processor that did not declare joint-frames-v1 is never sent them, even by an offering consumer', skip, async t => {
  const f = await fixture(t, false, everything, true);
  assert.doesNotMatch(await f.topology([{ ...f.hand(), thumbRestFrame: recorded.thumbRestFrame }]), /-frames|-thumb-rest/);
});

// Intent: the managed gateway relays a thumb rest reference only for the matching negotiation, and does not remember it across frames.
test('the sidecar sees a negotiated thumb rest frame, then fits the legacy frame without one', skip, async t => {
  const f = await fixture(t, true, everything, true);
  assert.equal(f.hello.thumbRestFrames, true);
  const fitted = await f.topology([{ ...f.hand(), thumbRestFrame: recorded.thumbRestFrame }]);
  const legacy = await f.topology([f.hand()]);
  assert.equal(fitted, 'fixture-3-frames-thumb-rest');
  assert.equal(legacy, 'fixture-3-frames');
  const rejected = await f.post('/frame', [{ ...f.hand(), thumbRestFrame: [0, 0, 0, 2] }]);
  assert.equal(rejected.status, 400);
  t.diagnostic(`Sidecar results: ${fitted} → ${legacy}; malformed rest quaternion: HTTP ${rejected.status}`);
});

test('a page that offered only joint frames does not pass a thumb rest reference to the sidecar', skip, async t => {
  const f = await fixture(t, true, everything);
  assert.equal(f.hello.thumbRestFrames, undefined);
  assert.equal(await f.topology([{ ...f.hand(), thumbRestFrame: recorded.thumbRestFrame }]), 'fixture-3-frames');
});
