import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { HandMeshRun } from '../src/hand-mesh-run.ts';
import { handMeshDeclaration } from '../src/hand-mesh-contract.ts';
import { MESH_CAPABILITIES, MESH_OPTIONAL_CAPABILITIES, unknownMeshObservations, decodeMeshResult } from '@app/runtime/core';

// Intent: joint-frames-v1 is optional on both sides, so a processor that did not declare it, or a consumer that did not
// offer it, sees nothing new, and a frame without joint frames is still fitted.
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const quaternions = () => Array.from({ length: 21 }, () => [0, 0, 0, 1]);
async function fixture(t: any, declared: boolean, offered: readonly string[]) {
  const p = { owner: 'workspace:fixture', id: 'surface', label: 'Fixture', available: true, reason: '', program: process.execPath,
    declaration: handMeshDeclaration({ version: 2, id: 'surface', label: 'Fixture', program: 'worker.exe', args: [fileURLToPath(new URL('./fixtures/hand-mesh-sidecar.mjs', import.meta.url))], settingsVersion: 1,
      capabilities: [...MESH_CAPABILITIES, ...(declared ? MESH_OPTIONAL_CAPABILITIES : [])], settings: [] }) };
  const run = new HandMeshRun(() => ['https://app.local'], () => {}, { supervisor: process.env.XRB_TEST_MESH_SUPERVISOR }); t.after(() => run.stop());
  const d = await run.start(p); let sequence = 0;
  const post = (route: string, hands: unknown[], extra = {}) => fetch(d.url + route, { method: 'POST', headers: { origin: 'https://app.local', authorization: `Bearer ${d.token}` },
    body: JSON.stringify({ type: 'frame', epoch: 'consumer', sequence: sequence++, revision: 0, sentMs: performance.now(), sampleMs: performance.now(), hands,
      version: 2, runId: run.state().runId, settingsGeneration: run.state().requestedGeneration, ...extra }) });
  const hand = (jointFrames?: number[][]) => ({ id: 1, handedness: 'right', keypoints: Array.from({ length: 21 }, () => [0, 0, 0]), observations: unknownMeshObservations(), ...(jointFrames ? { jointFrames } : {}) });
  const connect = await post('/connect', [], { protocolVersion: 2, capabilities: offered });
  const hello = await connect.json() as { capabilities: string[] };
  for (let i = 0; i < 100 && run.state().appliedGeneration === null; i++) await wait(10);
  const topology = async (hands: unknown[]) => {
    for (let i = 0; i < 50; i++) { const r = await post('/frame', hands); if (r.status === 200) return decodeMeshResult(new Uint8Array(await r.arrayBuffer())).meshes[0].topology; await wait(5); }
    return assert.fail(run.status);
  };
  return { hello, hand, topology, run };
}
const skip = { skip: !process.env.XRB_TEST_MESH_SUPERVISOR };
const everything = [...MESH_CAPABILITIES, ...MESH_OPTIONAL_CAPABILITIES];
test('a declaring processor behind an offering consumer receives each hand\'s joint frames', skip, async t => {
  const f = await fixture(t, true, everything);
  assert.deepEqual(f.hello.capabilities, everything);
  assert.match(await f.topology([f.hand(quaternions())]), /-frames$/);
});
test('No layer supplying frames sends no joint frames, and the processor still fits the hand without a skeleton fallback', skip, async t => {
  const f = await fixture(t, true, everything);
  assert.doesNotMatch(await f.topology([f.hand()]), /-frames$/); assert.doesNotMatch(f.run.status, /fallback/);
});
test('a consumer that did not offer joint-frames-v1 is not answered it and its joint frames never reach the processor', skip, async t => {
  const f = await fixture(t, true, [...MESH_CAPABILITIES]);
  assert.deepEqual(f.hello.capabilities, [...MESH_CAPABILITIES]);
  assert.doesNotMatch(await f.topology([f.hand(quaternions())]), /-frames$/);
});
test('a processor that did not declare joint-frames-v1 is never sent them, even by an offering consumer', skip, async t => {
  const f = await fixture(t, false, everything);
  assert.doesNotMatch(await f.topology([f.hand(quaternions())]), /-frames$/);
});
