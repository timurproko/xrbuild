import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HandMeshClient } from '../src/hand-mesh-client.ts';
import { MESH_CAPABILITIES, MESH_OPTIONAL_CAPABILITIES, validMeshState, validMeshStateCapabilities } from '../src/hand-mesh-protocol.ts';
const flush = async () => { for (let i = 0; i < 4; ++i) await new Promise(resolve => setImmediate(resolve)); };
const state = (phase: string) => ({ runId: 'host-run', phase, reason: null, progress: null,
  requestedGeneration: 1, appliedGeneration: phase === 'Ready' ? 1 : null, drawingGeneration: null, savedRevision: null, owner: 'workspace:surface', id: 'surface' });
const runtime = { version: 1 as const, url: 'http://127.0.0.1:1234', token: 'a'.repeat(64) };

test('verification is a negotiated consumer state, never an added processor capability or premature readiness', () => {
  assert.equal(MESH_CAPABILITIES.length, 3);
  assert.equal(validMeshState(state('Verifying')), false);
  assert.equal(validMeshState(state('Verifying'), true), true);
  assert.equal(validMeshState({ ...state('Verifying'), appliedGeneration: 1 }, true), false);
  assert.equal(validMeshState({ ...state('Verifying'), drawingGeneration: 1 }, true), false);
  for (const bad of [null, {}, ['unknown'], ['verification-phase-v1', 'verification-phase-v1']]) assert.equal(validMeshStateCapabilities(bad), false);
});
test('new SDK negotiates Verifying, continues empty skeleton traffic and transitions only on acknowledged ready state', async t => {
  let phase = 'Verifying', requests = 0;
  const client = new HandMeshClient(runtime, (async (url, init) => {
    const request = JSON.parse(String(init?.body));
    if (String(url).endsWith('/connect')) {
      assert.deepEqual(request.stateCapabilities, ['verification-phase-v1']);
      assert.deepEqual(request.capabilities, [...MESH_CAPABILITIES, ...MESH_OPTIONAL_CAPABILITIES]);
      return Response.json({ protocolVersion: 2, capabilities: [], stateCapabilities: ['verification-phase-v1'], runId: 'host-run', settingsGeneration: 1, state: state(phase) });
    }
    ++requests; assert.deepEqual(request.hands, []);
    return new Response(null, { status: 204, headers: { 'x-app-mesh-state': JSON.stringify(state(phase)), 'x-app-mesh-status': phase } });
  }) as typeof fetch);
  t.after(() => client.close()); await flush();
  assert.equal(client.connectError, null); assert.equal(client.state?.phase, 'Verifying');
  assert.equal(client.state?.appliedGeneration, null); assert.equal(client.state?.drawingGeneration, null);
  assert.deepEqual(client.update([], 0), []); assert.equal(client.status, 'Verifying'); await flush(); assert.equal(requests, 1);
  phase = 'Preparing'; client.update([], 1); await flush(); assert.equal(client.state?.phase, 'Preparing');
  phase = 'Ready'; client.update([], 2); await flush(); assert.equal(client.state?.phase, 'Ready');
  assert.equal(client.state?.appliedGeneration, 1); assert.equal(client.state?.drawingGeneration, null);
});
test('new SDK accepts old host vocabulary and rejects unnegotiated verification or unknown state capabilities', async t => {
  for (const [phase, caps, succeeds] of [['Preparing', undefined, true], ['Verifying', undefined, false], ['Preparing', ['unknown'], false]] as const) {
    const client = new HandMeshClient(runtime, (async () => Response.json({ protocolVersion: 2, capabilities: [],
      ...(caps ? { stateCapabilities: caps } : {}), runId: 'host-run', settingsGeneration: 1, state: state(phase) })) as typeof fetch);
    t.after(() => client.close()); await flush(); assert.equal(client.connectError === null, succeeds);
    if (succeeds) assert.equal(client.state?.phase, 'Preparing');
  }
});
