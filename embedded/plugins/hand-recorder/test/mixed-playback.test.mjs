// Synthetic registered-policy tests; no hardware or native delivery claims.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { playbackNormalizer, playbackPolicies } from '../playback-normalize.mjs';
import { track, event } from './storage-fixtures.mjs';
const apiFile = process.env.XRB_PLUGIN_API;
const h = () => ({ ...track(), capture: { stage: 'provider-publication', fidelity: 'provider-published' } });
const m = () => ({ ...track('mouse'), capture: { stage: 'accepted-app-input', fidelity: 'app-delivered' }, bounds: { eventBytes: 8192, stateItems: 256, textBytes: 0 } });
const target = { inputFrontiers: 1, stateRecords: 1, supported: [
  { kind: 'hands', schema: 'provider-hands-v1', mode: 'raw', enabled: true, available: true },
  { kind: 'mouse', schema: 'app-mouse-v1', mode: 'default', enabled: true, available: true },
] };
test('all representable supported kinds adopt together with per-track reconstruction policies and timing projection', { skip: !apiFile }, async () => {
  const api = await import(pathToFileURL(apiFile).href), hands = h(), mouse = m();
  const bridge = playbackNormalizer(api, { tracks: [hands, mouse, track('keyboard')] }, target);
  assert.deepEqual(bridge.admitted, ['hands','mouse']); assert.deepEqual(bridge.unsupported, ['keyboard']);
  assert.deepEqual(bridge.frontiers({ hands: 16, mouse: 2 }), { hands: 16, mouse: 2 });
  assert.equal(bridge.plans.get('hands').windowMs, 1000); assert.equal(bridge.plans.get('mouse').windowMs, null);
  assert.equal(bridge.plans.get('mouse').checkpoint, 'strict-before');
  assert.equal(bridge.event(event(hands)).data.type, 'hands'); assert.equal(bridge.event(event(mouse)).data.type, 'pointer');
  assert.throws(() => bridge.frontiers({ keyboard: 4 }), /Unadmitted/);
  for (const kind of ['mouse','hands']) for (const flag of ['enabled','available']) {
    assert.throws(() => playbackNormalizer(api, { tracks: [hands, mouse] }, { ...target, supported: target.supported.map(s => s.kind === kind ? { ...s, [flag]: false } : s) }), /mode is unavailable/);
  }
  assert.throws(() => playbackNormalizer(api, { tracks: [hands, { ...mouse, schema: { id: 'app-mouse-v1', version: 2 } }] }, target), /no lossless/);
});
test('a future kind registers normalization and history without changing orchestration or enabling deferred keyboard', { skip: !apiFile }, async () => {
  const api = await import(pathToFileURL(apiFile).href);
  class Codecs extends api.RecordedInputCodecs {
    constructor() { super(); this.register({ kind: 'fixture-kind', schema: 'fixture-v1', maxBytes: 8192, validate: d => d.type === 'fixture' && d.value === 7 }); }
  }
  const policy = { kind: 'fixture-kind', schema: 'fixture-v1', version: 1, mode: 'default', budget: 'mouse', maxTracks: 1, trackLimit: 'fixture limit',
    prepare() {}, units: t => t.units, normalize: data => ({ type: 'fixture', value: data.value }),
    history: { checkpoint: 'strict-before', windowMs: null, maxRecords: 3, counts: () => true, error: 'fixture history' } };
  const fixture = { ...m(), trackId: 'future', kind: 'fixture-kind', schema: { id: 'fixture-v1', version: 1 } };
  const reader = { tracks: [h(), fixture, track('keyboard')] };
  const tgt = { ...target, supported: [...target.supported, { kind: 'fixture-kind', schema: 'fixture-v1', mode: 'default', enabled: true, available: true }] };
  const bridge = playbackNormalizer({ ...api, RecordedInputCodecs: Codecs }, reader, tgt, [...playbackPolicies, policy]);
  assert.deepEqual(bridge.admitted, ['hands','future']); assert.deepEqual(bridge.unsupported, ['keyboard']);
  assert.equal(bridge.plans.get('future'), policy.history);
  const normalized = bridge.event({ ...event(h()), trackId: 'future', data: { value: 7 } });
  assert.deepEqual(normalized.data, { type: 'fixture', value: 7 });
  assert.deepEqual(bridge.frontiers({ hands: 16, future: 4 }), { hands: 16, 'fixture-kind': 4 });
});
