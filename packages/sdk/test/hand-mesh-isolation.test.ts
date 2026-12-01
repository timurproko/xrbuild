import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { HandMeshClient } from '../src/hand-mesh-client.ts';
import { encodeMeshResult, type MeshFrame } from '../src/hand-mesh-protocol.ts';
import { MESH_RETENTION_POLICY } from '../src/hand-mesh-retention.ts';
import { poseAt } from './mesh-motion-bench.ts';
import type { Hand } from '../src/hands.ts';
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const surface = (id: number, indices = true) => ({ id, topology: 'triangle', positions: new Float32Array(9), indices: new Uint32Array(indices ? [0, 1, 2] : []) });
async function fixture(t: TestContext) {
  let now = 0;
  const requests: { frame: MeshFrame; resolve: (r: Response) => void }[] = [];
  const topologyRevisions = new Map<number, number>();
  const fetcher = (async (url: string, init: RequestInit) => {
    if (url.endsWith('/connect')) return new Response(null, { status: 204 });
    return new Promise<Response>(resolve => requests.push({ frame: JSON.parse(init.body as string), resolve }));
  }) as typeof fetch;
  const client = new HandMeshClient({ version: 1, url: 'http://127.0.0.1:12', token: 'a'.repeat(64) }, fetcher, () => now);
  t.after(() => { client.close(); for (const r of requests) r.resolve(new Response(null, { status: 204 })); });
  const hands = () => [1, 2].map(id => ({ ...poseAt(0, 'still', id), coasting: false } as Hand));
  const update = (at: number, values = hands()) => { now = at; return client.update(values, at); };
  const reply = async (retiredTopology = false) => {
    const r = requests.at(-1)!;
    r.resolve(new Response(encodeMeshResult({ type: 'result', epoch: r.frame.epoch, sequence: r.frame.sequence, revision: r.frame.revision,
      meshes: r.frame.hands.map(h => {
        // A real processor may reuse indices until the client changes wire revision.
        const indices = topologyRevisions.get(h.id) !== r.frame.revision && !(retiredTopology && h.id === 2);
        topologyRevisions.set(h.id, r.frame.revision); return surface(h.id, indices);
      }) }) as BodyInit));
    await tick(); await tick();
  };
  await tick(); client.observed([1, 2]); update(0); await reply();
  const seeded = update(10); assert.deepEqual(seeded.map(s => s.id), [1, 2]);
  return { client, hands, update, reply, seeded, requests };
}
for (const action of ['unsupported', 'coasting', 'degenerate', 'handedness', 'observed-loss', 'replacement-id'] as const) {
  test(`${action} on one hand preserves the other's mesh and fences only the retired hand`, async t => {
    const f = await fixture(t), input = f.hands();
    if (action === 'unsupported') input[1].observations = { confidence: Array(21).fill(null), supported: Array(21).fill(true), ageMs: Array(21).fill(null) }, input[1].observations.supported[5] = false;
    if (action === 'coasting') input[1].coasting = true;
    if (action === 'degenerate') input[1].keypoints[5] = input[1].keypoints[17];
    if (action === 'handedness') input[1].handedness = 'right';
    if (action === 'observed-loss') f.client.observed([1]);
    if (action === 'replacement-id') { input[1].id = 3; f.client.observed([1, 3]); }
    const first = f.update(20, input);
    assert.deepEqual(first.map(s => s.id), [1]); assert.equal(first[0].positions, f.seeded[0].positions);
    f.client.observed([1, 2]);
    const restored = f.update(30);
    assert.deepEqual(restored.map(s => s.id), [1], 'restored hand needs a new, nonretired fit');
    assert.equal(restored[0].positions, first[0].positions, 'healthy companion never toggles or loses held geometry');
    const oldRevision = f.requests.at(-1)!.frame.revision;
    await f.reply(true); // Includes a retired hand with index reuse after its topology was cleared.
    assert.ok(f.requests.at(-1)!.frame.revision > oldRevision, 'new requests ask the processor to resend retired topology');
    assert.deepEqual(f.update(40).map(s => s.id), [1], 'late reply can refresh the healthy hand but cannot resurrect its retired companion');
    await f.reply();
    assert.deepEqual(f.update(50).map(s => s.id), [1, 2], 'a new association can recover independently');
  });
}
test('another hand becoming unsafe does not renew or erase the healthy hand grace window', async t => {
  const f = await fixture(t), input = f.hands(); input[0].keypoints[8][2] += .017;
  assert.deepEqual(f.update(20, input).map(s => s.id), [1, 2]);
  input[1].coasting = true;
  assert.deepEqual(f.update(30, input).map(s => s.id), [1]);
  assert.deepEqual(f.update(20 + MESH_RETENTION_POLICY.graceMs - 1, input).map(s => s.id), [1]);
  assert.deepEqual(f.update(20 + MESH_RETENTION_POLICY.graceMs, input).map(s => s.id), [], 'only its own persistent residual ends healthy-hand grace');
});
