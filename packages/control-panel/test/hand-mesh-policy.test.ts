import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { HandMeshClient, meshRuntime, pageMeshRuntime } from '../../runtime/src/hand-mesh-client.ts';
import { MESH_RETENTION_POLICY as policy } from '../../runtime/src/hand-mesh-retention.ts';
import { encodeMeshResult } from '../../runtime/src/hand-mesh-protocol.ts';
import { poseAt } from '../../sdk/test/mesh-motion-bench.ts';
const tick = () => new Promise(resolve => setTimeout(resolve, 0));

test('actual app and Hands construction snippets share tracked lifetime and retirement fences', async t => {
  const appSource = await readFile(new URL('../../runtime/src/index.ts', import.meta.url), 'utf8');
  const handsSource = await readFile(new URL('../ui/hands-view.js', import.meta.url), 'utf8');
  // Execute the production construction blocks, not two imports of the same policy constant.
  const appBlock = appSource.match(/    const mesh = !this.icon[\s\S]*?(?=    this.channel\?\.onHands)/)?.[0];
  const handsBlock = handsSource.match(/    setMeshRuntime\(value\) \{[\s\S]*?(?=    get meshState)/)?.[0];
  assert.ok(appBlock); assert.ok(handsBlock);
  assert.doesNotMatch(appSource + handsSource, /setDrawLimits\s*\(/, 'standard consumers must not override policy');
  const descriptor = { version: 1, url: 'http://127.0.0.1:12', token: 'a'.repeat(64) };
  let now = 0;
  const requests = new Map<HandMeshClient, { frame: any; resolve: (r: Response) => void }>();
  class Client extends HandMeshClient {
    constructor(runtime: any) {
      super(runtime, (async (url: string, init: RequestInit) => {
        if (url.endsWith('/connect')) return new Response(null, { status: 204 });
        return new Promise<Response>(resolve => requests.set(this, { frame: JSON.parse(init.body as string), resolve }));
      }) as typeof fetch, () => now);
    }
  }
  const appContext = { icon: false, handIngress: { policy: 'native' }, host: { handMeshRuntimeJson: JSON.stringify(descriptor) }, meshClient: null as HandMeshClient | null };
  const constructApp = new Function('HandMeshClient', 'meshRuntime', 'pageMeshRuntime', appBlock);
  constructApp.call(appContext, Client, meshRuntime, pageMeshRuntime);
  let pageFrames = 0;
  const pageContext = { ...appContext, meshClient: null as HandMeshClient | null, host: {
    // Include a legacy descriptor too: native admission must take precedence.
    ...appContext.host, meshActive: () => true,
    meshRequest(route: string, body: string, reply: (value: any) => void) {
      if (route === '/connect') { reply({ status: 204, state: '', statusText: '' }); return; }
      ++pageFrames;
      requests.set(pageContext.meshClient!, { frame: JSON.parse(body), resolve: response => {
        void response.arrayBuffer().then(buffer => reply({ status: response.status, state: '', statusText: '', body: buffer }));
      } });
    },
  } };
  constructApp.call(pageContext, Client, meshRuntime, pageMeshRuntime);
  const handsClient = new Function('HandMeshClient', 'meshRuntime', 'value', `let closed=false,recordedSession=false,stream={active:true},meshDescriptor=null,meshClient=null;function closeMesh(){};const view={${handsBlock}};view.setMeshRuntime(value);return meshClient;`)(Client, meshRuntime, descriptor) as HandMeshClient;
  const clients = [appContext.meshClient!, pageContext.meshClient!, handsClient];
  t.after(() => { for (const c of clients) { c.close(); requests.get(c)?.resolve(new Response(null, { status: 204 })); } });
  await tick();
  const hand = (residual: number) => { const p = poseAt(0, 'still'); p.keypoints[8][2] += residual; return { ...p, coasting: false } as any; };
  clients.forEach(c => c.update([hand(0)], now));
  assert.equal(pageFrames, 1, 'The published app construction must use its native page transport');
  assert.equal(requests.size, 3, 'Both app transports and Hands must dispatch the same initial pose');
  for (const c of clients) {
    const r = requests.get(c)!; assert.equal(r.frame.maxAgeMs, policy.maxAgeMs);
    r.resolve(new Response(encodeMeshResult({ type: 'result', epoch: r.frame.epoch, sequence: r.frame.sequence, revision: r.frame.revision,
      meshes: [{ id: 1, topology: 'triangle', positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) }] }) as BodyInit));
  }
  await tick(); await tick();
  const observations = [];
  for (const [at, residual] of [[10, 0], [20, .017], [30, 0], [40, .017], [40 + policy.graceMs, .017], [130, 0], [140, .06], [150, 0]]) {
    now = at; const surfaces = clients.map(c => c.update([hand(residual)], at));
    for (const surface of surfaces.slice(1)) assert.deepEqual(surfaces[0], surface);
    observations.push(surfaces[0].length);
  }
  assert.deepEqual(observations, [1, 1, 1, 1, 1, 1, 1, 1]);
  now = 5000;
  for (const c of clients) {
    c.observed([]);
    assert.equal(c.update([hand(.06)], now).length, 1, 'capture loss does not precede sampled skeleton loss');
    assert.equal(c.update([], now + 1).length, 0, 'real sampled loss clears retained skin');
  }
});
