import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { LiveHands } from '../src/hands-live.ts';
import { handProfile } from '@app/runtime/core';
import { HandProfileReceiver } from '@app/runtime/core';
import { HandCorrectionArtifacts } from '../src/hand-correction-artifacts.ts';
import { HandCorrectionLoader } from '@app/runtime/core';
import { registerHandCorrection } from '@app/runtime/hand-correction-modules';
import { readHandsState } from '../src/hands-state.ts';
import { readHandPreset, readHandPresetsState, mutateHandPresets } from '../src/hands-presets-state.ts';
import { correctionChoice } from '../src/hand-correction-state.ts';
import { portableHostConfig } from '../src/package-content.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
const selected = { owner: 'core', id: 'experimental-refiner' };
async function fixture(t: import('node:test').TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'correction-live' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  await fs.mkdir(core); await fs.mkdir(workspace);
  return { root, core, workspace };
}
test('correction defaults, preset copies and revision-safe API edits preserve independent state and route only to bound consumers', async t => {
  const f = await fixture(t), port = await freePort(), app = createServer({ repo: f.core, workspace: f.workspace, port }), panel = app.panel as any;
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  onTeardown(t, async () => { panel.runner.s.phase = 'idle'; await app.close(); });
  const origin = `http://127.0.0.1:${port}`;
  const request = async (method = 'GET', suffix = '', body?: object) => { const r = await fetch(origin + '/api/hands/correction' + suffix, { method, headers: { origin, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { status: r.status, data: await r.json() as any }; };
  let snapshot = (await request()).data; assert.deepEqual(snapshot.choice, { version: 2, layers: [] }); assert.equal(snapshot.plugins[0].label, 'Smoothing');
  await assert.rejects(fs.stat(path.join(f.workspace, 'config/hands/profile.json')), /ENOENT/);
  const appLive = new LiveHands(handProfile(), snapshot.revision), sessionLive = new LiveHands(handProfile(), snapshot.revision);
  panel.liveHands = appLive; panel.activeHandPresetId = 'default'; panel.runner.s.phase = 'running'; panel.nativeHandPolicy = null;
  panel.sessionHandPresetId = 'default'; Object.defineProperty(panel.handSessions, 'live', { get: () => sessionLive });
  const result = await request('PUT', '', { selected, values: {}, revision: snapshot.revision, registryRevision: snapshot.registryRevision }); assert.equal(result.status, 200);
  for (const live of [appLive, sessionLive]) {
    assert.equal(live.envelope.correction.key, 'core/experimental-refiner'); assert.equal(live.envelope.correction.layers[0].filteringPolicy, 'owns-smoothing');
    assert.equal(live.acknowledge({ runId: live.envelope.runId, sequence: live.envelope.sequence, revision: live.envelope.revision }), false, 'old SDK acknowledgement cannot claim correction applied');
    assert.equal(live.acknowledge({ runId: live.envelope.runId, sequence: live.envelope.sequence, revision: live.envelope.revision,
      correction: { version: 1, key: live.envelope.correction.key, generation: live.envelope.sequence, state: 'active', reason: '' } }), true);
  }
  // Intent: Smoothing's seven settings are declared and an edited value reaches the live Hands consumers.
  assert.equal(snapshot.plugins[0].declaration.settings.length, 7);
  const fresh = (await request()).data;
  const edited = await request('PUT', '', { selected, values: { predictionMs: 20, outlierRejection: false }, revision: fresh.revision, registryRevision: fresh.registryRevision });
  assert.equal(edited.status, 200);
  assert.equal(appLive.envelope.correction.layers[0].settings.predictionMs, 20); assert.equal(appLive.envelope.correction.layers[0].settings.outlierRejection, false);
  assert.equal((await request('PUT', '', { selected: null, revision: snapshot.revision, registryRevision: snapshot.registryRevision })).status, 409);
  const store = await readHandPresetsState(f.core, f.workspace), copied = await mutateHandPresets(f.core, f.workspace, 'add', undefined, { name: 'Copy', revision: store.revision });
  const copy = await readHandPreset(f.core, f.workspace, copied.selected); assert.deepEqual(copy.correction?.layers.map(l => l.key), [selected]);
  const oldApp = appLive.envelope, oldSession = sessionLive.envelope;
  snapshot = (await request('GET', `?presetId=${copy.id}`)).data;
  assert.equal((await request('PUT', '', { presetId: copy.id, selected: null, revision: snapshot.revision, registryRevision: snapshot.registryRevision })).status, 200);
  assert.equal(appLive.envelope, oldApp); assert.equal(sessionLive.envelope, oldSession);
  assert.deepEqual(correctionChoice((await readHandsState(f.core, f.workspace)).raw.correction).layers.map(l => l.key), [selected]);
  assert.throws(() => correctionChoice({ version: 1, selected, settings: { '../bad': {} } }));
});
test('checked plugin bundles are immutable working artifacts, retire with run and do not evaluate discovery code', async t => {
  const f = await fixture(t), plugin = path.join(f.workspace, 'plugins/example'); await fs.mkdir(path.join(plugin, 'dist'), { recursive: true });
  await fs.writeFile(path.join(plugin, 'xrb-plugin.json'), JSON.stringify({ title: 'Example', type: 'plugin', version: '1.0.0', handCorrection: { version: 1, id: 'clean', label: 'Clean', module: 'dist/main.js', filteringPolicy: 'pre-filter', settingsVersion: 1, settings: [] } }));
  await fs.writeFile(path.join(plugin, 'dist/main.js'), `import { policy } from './helper.js'; export default { filteringPolicy: policy, create(){ throw Error('not evaluated'); } };`);
  await fs.writeFile(path.join(plugin, 'dist/helper.js'), `export const policy = 'pre-filter';`);
  const artifacts = new HandCorrectionArtifacts(), choice = { version: 1, selected: { owner: 'workspace:example', id: 'clean' }, settings: {} };
  const d = (await artifacts.prepare(f.core, f.workspace, choice, 'run-one', 'core/test', 'http://127.0.0.1:5180'))!.layers[0]; assert.equal(d.problem, undefined);
  const [token, file] = new URL(d.url!).pathname.split('/').slice(-2), bytes = artifacts.read(token, file.slice(0, -3), ['run-one'])!;
  assert.equal(createHash('sha256').update(bytes).digest('hex'), d.hash); assert.ok(!bytes.toString().includes(f.root));
  bytes.fill(0); assert.notEqual(artifacts.read(token, d.hash!, ['run-one'])![0], 0, 'callers cannot mutate retained artifact bytes');
  assert.equal(artifacts.read(token, d.hash!, []), null);
  await fs.writeFile(path.join(plugin, 'dist/helper.js'), `import '/outside.js'; export const policy='pre-filter';`);
  assert.match((await artifacts.prepare(f.core, f.workspace, choice, 'run-two', 'core/test', 'http://127.0.0.1:5180'))!.layers[0].problem!, /unavailable/);
  assert.equal(await artifacts.prepare(f.core, f.workspace, { ...choice, enabled: false }, 'off', 'core/test', 'http://127.0.0.1:5180'), null);
});
test('late module loads and old configuration acknowledgements cannot activate a replacement', async () => {
  let resolve!: (m: any) => void; const module = { filteringPolicy: 'pre-filter' as const, create() { throw Error('not created by preparation'); } };
  const remove = registerHandCorrection({ owner: 'core', id: 'slow-test', label: 'Slow', filteringPolicy: 'pre-filter', load: () => new Promise(r => { resolve = r; }) });
  try {
    const loader = new HandCorrectionLoader('http://127.0.0.1:5180');
    const descriptor = { version: 1 as const, key: 'core/slow-test', provider: 'core/test', filteringPolicy: 'pre-filter' as const, settingsVersion: 1, settings: {} };
    const work = loader.load(descriptor); await loader.load(null); resolve(module); await work; assert.equal(loader.layers.length, 0);
    await loader.load({ ...descriptor, key: 'workspace:example/clean', url: 'https://other.invalid/source.js', hash: 'a'.repeat(64) }); assert.match(loader.problem, /Unsafe/);
    const live = new LiveHands(handProfile(), 'a'.repeat(64)); live.envelope.correction = { version: 2, key: descriptor.key, provider: descriptor.provider, layers: [descriptor] };
    const applied: number[] = [], acks: unknown[] = []; let prepared!: () => void;
    const receiver = new HandProfileReceiver(live.envelope.runId, (_p, _g, _drawing, e) => applied.push(e.sequence), e => acks.push(e), () => new Promise<void>(r => { prepared = r; }));
    receiver.receive(live.envelope); receiver.flush(); assert.deepEqual(applied, []);
    prepared(); await Promise.resolve(); receiver.flush(); assert.deepEqual(applied, [0]);
    assert.equal(live.acknowledge(acks[0]), false, 'skeleton-only acknowledgement is not correction evidence'); receiver.close(); loader.close(); live.close();
  } finally { remove(); }
});
test('portable profile/config boundaries do not serialize live correction selection or artifact handles', () => {
  const correction = { version: 1, selected, settings: {}, url: 'http://127.0.0.1:5180/api/hands/correction/module/private/live.js', activation: 'live-only' };
  const profile = handProfile({ correction, sizeFactor: .9 });
  const selection = { input: 'simulated', display: 'desktop', platform: '', handCorrection: correction, handProfile: profile };
  const config = { ...selection, plugins: {}, handProfileRun: { correction } };
  const portable = portableHostConfig({ plugins: [], selection, config });
  assert.equal(portable.handProfile?.sizeFactor, .9);
  assert.ok(!JSON.stringify(portable).includes('correction')); assert.ok(!JSON.stringify(portable).includes('live-only'));
});
